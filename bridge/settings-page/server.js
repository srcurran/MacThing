import fs from 'node:fs';
import http from 'node:http';
import { log } from '../log.js';
import { searchPlaces } from '../widgets/weather.js';

const page = fs.readFileSync(new URL('./page.html', import.meta.url));

/**
 * The MacThing site's email signup (Buttondown, through the site's API, which holds the key). Its
 * answer is { result }: done, exists, invalid, or redirect when Buttondown wants to check the person
 * itself; the page then opens Buttondown's own signup page.
 */
const SUBSCRIBE_URL = 'https://srcurran.com/macthing/api/subscribe/';
const RESULTS = ['done', 'exists', 'invalid', 'redirect'];

async function subscribe(email) {
  if (typeof email !== 'string' || !email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'invalid';
  try {
    const res = await fetch(SUBSCRIBE_URL, {
      method: 'POST',
      body: new URLSearchParams({ email, embed: '1' }),
      signal: AbortSignal.timeout(15000),
    });
    const { result } = await res.json();
    return RESULTS.includes(result) ? result : 'redirect';
  } catch (err) {
    log.warn('[settings page] signup:', err.message);
    return 'redirect';
  }
}

/**
 * Settings page on http://127.0.0.1:<port> — for things that need typing (weather location),
 * plus the same toggles as the device's settings screen. Loopback only; requests must carry a
 * loopback Host (DNS-rebinding guard), and writes must be same-origin JSON (CSRF guard).
 *
 * @param {{port: number, settings: import('../settings.js').settings, status: () => Promise<object>, reminders?: import('../widgets/reminders.js').Reminders, updater?: import('../update.js').Updater, dev?: boolean}} opts
 *   dev: a dev run (`npm run dev`); the page then shows testing buttons such as Show now.
 */
export function startSettingsPage({ port, settings, status, reminders, updater, dev = false }) {
  const origins = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];

  const server = http.createServer(async (req, res) => {
    const json = (code, body) => {
      res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    if (!origins.includes(`http://${req.headers.host}`)) return json(403, { error: 'forbidden' });
    const url = new URL(req.url, origins[0]);

    try {
      if (req.method === 'GET' && url.pathname === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(page);
      }
      if (req.method === 'GET' && url.pathname === '/api/state') {
        return json(200, { settings: settings.get(), ...(await status()), update: updater?.state ?? null, dev });
      }
      if (req.method === 'GET' && url.pathname === '/api/places') {
        const q = (url.searchParams.get('q') || '').trim();
        return json(200, { places: q.length < 2 ? [] : await searchPlaces(q) });
      }
      const isPost = req.method === 'POST' && ['/api/settings', '/api/reminders/test', '/api/update', '/api/update/check', '/api/subscribe'].includes(url.pathname);
      if (isPost && (!origins.includes(req.headers.origin) || !req.headers['content-type']?.startsWith('application/json'))) {
        return json(403, { error: 'forbidden' });
      }
      if (isPost && url.pathname === '/api/update/check') {
        if (!updater) return json(404, { error: 'not found' });
        await updater.check();
        return json(200, { update: updater.state });
      }
      if (isPost && url.pathname === '/api/update') {
        if (!updater) return json(404, { error: 'not found' });
        updater.install(); // runs in the background; the page follows it through /api/state
        return json(200, { update: updater.state });
      }
      if (isPost && url.pathname === '/api/subscribe') {
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 1000) return json(413, { error: 'too large' });
        }
        return json(200, { result: await subscribe(String(JSON.parse(body).email ?? '').trim()) });
      }
      if (isPost && url.pathname === '/api/reminders/test') {
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 1000) return json(413, { error: 'too large' });
        }
        return json(200, { ok: !!reminders?.fire(JSON.parse(body).id) });
      }
      if (req.method === 'POST' && url.pathname === '/api/settings') {
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 10000) return json(413, { error: 'too large' });
        }
        settings.update(JSON.parse(body));
        return json(200, { settings: settings.get() });
      }
      json(404, { error: 'not found' });
    } catch (err) {
      log.warn('[settings page]', err.message);
      json(500, { error: err.message });
    }
  });

  server.on('error', (err) => log.warn(`[settings page] not available on port ${port}:`, err.message));
  server.listen(port, '127.0.0.1', () => log.info(`[settings page] http://127.0.0.1:${port}`));
  return server;
}
