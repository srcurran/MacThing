#!/usr/bin/env node
// Car Thing bridge: macOS Now Playing, volume, weather, calendar and Claude/ChatGPT usage ⇄ the Car Thing's screen,
// knob and buttons. Also serves the Mac-side settings page.
//   npm start          run the bridge
//   npm run dev        …and redeploy the device UI whenever ui/ changes

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { APP_VOLUME, AppVolume } from './audio/app-volume.js';
import { Volume } from './audio/volume.js';
import { config, flags, paths } from './config.js';
import { listCarThings, listDevices, onUsbBus, restartServer, trackDevices } from './device/adb.js';
import { DeviceLink } from './device/link.js';
import { log } from './log.js';
import { AppInfo, kindOf } from './nowplaying/apps.js';
import { ArtworkCache } from './nowplaying/artwork.js';
import { browserArtKey, largerBrowserArt } from './nowplaying/browser-art.js';
import { MediaRemoteSource, normalize } from './nowplaying/mediaremote.js';
import { appCommand, canCommand, PlayerList, PlayerSelection } from './nowplaying/players.js';
import { browserCommand, canControlBrowser } from './nowplaying/browser-control.js';
import { MacAppearance } from './mac/appearance.js';
import { MacHelper } from './mac/helper.js';
import { MacPower } from './mac/power.js';
import { Reminders, AWAY_MS } from './widgets/reminders.js';
import { ALL_VIEWS, settings } from './settings.js';
import { startSettingsPage } from './settings-page/server.js';
import { Calendar } from './widgets/calendar.js';
import { PerpetualCover } from './widgets/perpetual.js';
import { ClaudeUsage } from './widgets/usage.js';
import { CodexUsage } from './widgets/codex-usage.js';
import { macEmoji } from './widgets/emoji.js';
import { Weather } from './widgets/weather.js';
import { SkipDetector } from './nowplaying/skips.js';
import { Updater } from './update.js';

const source = new MediaRemoteSource(paths.bin);
// Every app with media, when there's more than one; `selection` is the one the device shows.
const players = new PlayerList(paths.bin);
const selection = new PlayerSelection();
let skips = new SkipDetector();
// A press on the device already shows its own flash, so a skip seen this soon after one is that press.
const OWN_PRESS_MS = 3000;
let lastDeviceCommand = 0;
const volume = new Volume(paths.bin);
const appVolume = new AppVolume();
const apps = new AppInfo(paths.bin);
const artwork = new ArtworkCache(path.join(paths.bin, 'artwork'), { blur: config.ambientBlurOnMac });
const helper = new MacHelper(paths.bin);
const weather = new Weather(helper, settings);
const calendar = new Calendar(helper, settings);
const perpetual = new PerpetualCover(path.join(paths.bin, 'artwork'), { blur: config.ambientBlurOnMac });
// Settings → Usage: only the providers it names are read (none: no Keychain or Codex logs at all).
const wantsUsage = (provider) => [provider, 'both'].includes(settings.get().usageSource);
const usage = new ClaudeUsage({ enabled: () => wantsUsage('claude') });
const chatgptUsage = new CodexUsage({ enabled: () => wantsUsage('chatgpt') });
const appearance = new MacAppearance();
// Checks GitHub for a newer release; "Update now" on the settings page installs it, and the bridge
// then exits so the login agent starts the new version.
const updater = new Updater({ dev: process.argv.includes('--watch'), onUpdated: () => shutdown() });
const updateMessage = () => ({ type: 'update', update: { available: updater.state.available, latest: updater.state.latest, current: updater.state.current } });
const power = new MacPower(paths.bin);
// You're at the Mac: awake, unlocked, display on, and some input in the last few minutes.
const reminders = new Reminders({
  settings,
  presence: async () =>
    !systemAsleep && !power.locked && !power.displayAsleep && ((await power.idleMs()) ?? 0) < AWAY_MS,
});

/** @type {DeviceLink|null} */
let link = null;
// The Mac's Apple emoji for the usage labels (🔥, 💀 at the limit, 🕶️ before a session starts), once drawn.
let emoji = {};
let connecting = false;

// ---- Now Playing ----------------------------------------------------------

// Latest snapshot with its artwork and app info resolved (both async, both cached).
let current = { np: source.snapshot, art: null, app: null };
let resolveSeq = 0;
let lastLogged = '';
const largerArt = new Map(); // source + video + artwork identity -> upgraded art (null: none found)

// The apps seen playing since the bridge started, for the settings page's Ignored apps list.
const seenApps = new Map(); // bundle id -> name
const isIgnored = (bundleId) => settings.get().ignoredApps.some((a) => a.id === bundleId);
// The last track from an app that isn't ignored, to fall back on while an ignored one plays.
let lastShown = null;
/**
 * The snapshot as the device sees it. While an ignored app is the Mac's Now Playing, the device
 * keeps the last other track, paused where it was (or nothing playing if there wasn't one).
 */
function visible(snapshot) {
  if (!snapshot.active) return (lastShown = null, snapshot);
  if (!isIgnored(snapshot.bundleId)) return (lastShown = snapshot, snapshot);
  if (!lastShown || isIgnored(lastShown.bundleId)) return normalize({});
  if (lastShown.playing) {
    const now = Date.now();
    const elapsed = lastShown.elapsed == null ? null
      : lastShown.elapsed + ((now - lastShown.elapsedAt) / 1000) * lastShown.rate;
    const capped = elapsed != null && lastShown.duration ? Math.min(elapsed, lastShown.duration) : elapsed;
    lastShown = { ...lastShown, playing: false, rate: 0, elapsed: capped, elapsedAt: now };
  }
  return lastShown;
}

// The player the device shows: the one selected from the list, read from MediaRemoteSource's
// stream when it's also the player macOS elected (that stream answers fastest), else from the list.
// With no list (no library, or nothing in it yet) it's the elected player, as it always was.
let electedNp = source.snapshot;
let shownPid = null;
let shownPlayers = { index: 0, count: 0 };
let shownList = []; // the players, in the order the device pages through them
// Each player's card for the device's paging: {pid, np, art, app}, resolved with the shown one.
let playerCards = [];

function selectPlayer() {
  const list = players.players.filter((p) => !isIgnored(p.bundleId));
  const elected = visible(electedNp);
  const pid = selection.update(list, elected.active ? elected.pid : null);
  const chosen = list.find((p) => p.pid === pid);
  const np = !chosen ? elected : elected.active && elected.pid === chosen.pid ? elected : chosen;
  shownPlayers = list.length > 1 ? selection.position() : { index: 0, count: list.length };
  shownList = selection.order.map((p) => list.find((x) => x.pid === p)).filter(Boolean);
  return np;
}

function showPlayer() {
  const np = selectPlayer();
  if (np.pid !== shownPid) {
    // Another player's track isn't a skip of this one's.
    if (shownPid != null && np.active) log.info(`[players] showing ${np.bundleId} (${shownPlayers.index + 1} of ${shownPlayers.count})`);
    shownPid = np.active ? np.pid : null;
    skips = new SkipDetector();
  }
  // Skips made on the Mac show on the device the same way as its own.
  const skip = skips.observe(np);
  if (skip && Date.now() - lastDeviceCommand > OWN_PRESS_MS) {
    log.info(`[now playing] skipped: ${skip}`);
    link?.send({ type: 'skip', action: skip });
  }
  onNowPlaying(np).catch((err) => log.warn('[now playing]', err.message));
}

/** The device paged to another player: {pid} the one it landed on, or {steps} through them. */
function pickPlayer(msg) {
  if (shownPlayers.count < 2) return;
  if (msg.pid != null) selection.select(Number(msg.pid));
  else selection.step(Number(msg.steps) > 0 ? 1 : -1);
  showPlayer();
}

/** Every player's card, for the device to page between them (only with two or more). */
async function resolveCards(np, art, app) {
  if (shownList.length < 2) return [];
  return Promise.all(shownList.map(async (p) => {
    if (p.pid === np.pid) return { pid: p.pid, np, art, app };
    const [a, info] = await Promise.all([p.artwork ? artwork.get(p.artwork).catch(() => null) : null, apps.get(p.bundleId)]);
    return { pid: p.pid, np: p, art: a, app: info };
  }));
}

async function onNowPlaying(snapshot) {
  const seq = ++resolveSeq;
  const [art, app] = await Promise.all([
    snapshot.artwork ? artwork.get(snapshot.artwork) : null,
    snapshot.bundleId ? apps.get(snapshot.bundleId) : null,
  ]);
  if (snapshot.bundleId && app?.name) seenApps.set(snapshot.bundleId, app.name);
  if (seq !== resolveSeq) return; // superseded by a newer update
  const key = browserArtKey(snapshot);
  const shownArt = (key && largerArt.get(key)) || art;
  const cards = await resolveCards(snapshot, shownArt, app);
  if (seq !== resolveSeq) return;
  current = { np: snapshot, art: shownArt, app };
  playerCards = cards;

  const summary = snapshot.active
    ? `${snapshot.playing ? '▶' : '❚❚'} ${snapshot.artist || '—'} · ${snapshot.title} [${app?.name || snapshot.bundleId}]`
    : 'nothing playing';
  if (summary !== lastLogged) log.info(`[now playing] ${(lastLogged = summary)}`);

  if (link) pushNowPlaying(link);
  refreshKnobTarget(); // under 'auto', the playing app decides what the knob turns
  checkFavorite();

  // Browser video art is often a small thumbnail. Look for a bigger one once per cover.
  if (!art || largerArt.has(key) || Math.min(art.width, art.height) >= 360) return;
  if (largerArt.size > 20) largerArt.delete(largerArt.keys().next().value);
  largerArt.set(key, null);
  const bigger = await largerBrowserArt(snapshot.bundleId, snapshot.title).catch(() => null);
  if (!bigger) return;
  const mime = bigger.buf[0] === 0x89 ? 'image/png' : 'image/jpeg';
  const hi = await artwork.get({ key: `${key}-hi`, mime, base64: bigger.buf.toString('base64') });
  if (Math.min(hi.width, hi.height) < 360) return;
  largerArt.set(key, hi);
  log.info(`[artwork] ${hi.width}×${hi.height} from the playing tab`);
  if (browserArtKey(current.np) !== key) return; // moved on to another video meanwhile
  current = { ...current, art: hi };
  if (link) pushNowPlaying(link);
}

/** Where a snapshot's playback has got to now, in seconds (null: unknown). */
function elapsedNow(np) {
  if (np.elapsed == null) return null;
  const at = np.elapsed + ((Date.now() - np.elapsedAt) / 1000) * np.rate;
  return Math.max(0, np.duration ? Math.min(at, np.duration) : at);
}

const sourceOf = (np, app) => ({
  bundleId: np.bundleId,
  name: app?.name || '',
  icon: config.unbadgedApps.includes(np.bundleId) ? null : app?.icon || null,
});

/** {index, count, list}: with two or more players, each one's card, for paging between them. */
function playersMessage(np) {
  if (playerCards.length < 2) return { index: 0, count: shownPlayers.count, list: [] };
  // The shown player's cover is the one on screen (a playing tab's bigger cover can come later).
  const list = playerCards.map(({ pid, np: p, art, app }) => ({
    pid,
    playing: p.playing,
    title: p.title,
    artist: p.artist,
    album: p.album,
    duration: p.duration,
    elapsed: elapsedNow(p),
    kind: kindOf(p.bundleId),
    source: sourceOf(p, app),
    artworkKey: (pid === np.pid ? current.art : art)?.key || null,
  }));
  return { index: Math.max(0, list.findIndex((c) => c.pid === np.pid)), count: list.length, list };
}

function nowPlayingMessage() {
  const { np, art, app } = current;
  if (!np.active) return { type: 'nowPlaying', np: { active: false } };
  return {
    type: 'nowPlaying',
    np: {
      active: true,
      playing: np.playing,
      title: np.title,
      artist: np.artist,
      album: np.album,
      duration: np.duration,
      elapsed: elapsedNow(np),
      rate: np.rate,
      kind: kindOf(np.bundleId),
      source: sourceOf(np, app),
      artworkKey: art?.key || null,
      pid: np.pid,
      players: playersMessage(np), // with two or more apps with media, the device pages between them
      favorited: favorite.key != null && favorite.key === favoriteKey(np) && favorite.value,
    },
  };
}

// The device keeps the last ART_KEPT_ON_DEVICE covers it was sent (state.js); the bridge counts on
// fewer than that, so a cover it thinks is there always is.
const ART_SENT_REMEMBERED = 8;
function sendArt(target, art) {
  if (!art) return;
  const sent = (target.sentArts ||= []);
  const i = sent.indexOf(art.key);
  if (i >= 0) return void sent.push(...sent.splice(i, 1)); // most recent last
  target.send({ type: 'artwork', key: art.key, dataUrl: art.dataUrl, blurUrl: art.blurUrl, tint: art.tint, width: art.width, height: art.height });
  sent.push(art.key);
  if (sent.length > ART_SENT_REMEMBERED) sent.shift();
}

// Whether the playing Apple Music track is a favorite, for the star on Now Playing. MediaRemote
// doesn't carry it, so Music is asked (musicctl favorited) when the track changes, and again on
// later updates for the same track at most every FAVORITE_RECHECK_MS, which picks up a favorite
// made on the Mac by the next pause or seek.
const FAVORITE_RECHECK_MS = 10000;
let favorite = { key: null, value: false, at: 0 };
let favoriteChecking = false;
let favoriteUnsupported = false; // an older musicctl without the favorited command
const favoriteKey = (np) =>
  np.active && np.bundleId === 'com.apple.Music' ? JSON.stringify([np.title, np.artist, np.album]) : null;

async function checkFavorite() {
  const key = favoriteKey(current.np);
  if (!key || favoriteChecking || favoriteUnsupported) return;
  if (favorite.key === key && Date.now() - favorite.at < FAVORITE_RECHECK_MS) return;
  favoriteChecking = true;
  const r = await musicctl('favorited');
  favoriteChecking = false;
  if (!r.ok) {
    if (/usage/.test(r.error || '')) {
      favoriteUnsupported = true;
      log.info('[favorite] musicctl can’t read favorites yet (rebuild it with ./native/build.sh)');
    } else log.debug('[favorite] read failed:', r.error);
    return;
  }
  if (favoriteKey(current.np) !== key) return checkFavorite(); // the track changed meanwhile
  const changed = favorite.key !== key || favorite.value !== r.favorited;
  favorite = { key, value: r.favorited, at: Date.now() };
  if (changed && link) pushNowPlaying(link);
}

function pushNowPlaying(target) {
  // The other players' covers first, so the shown one's is the most recent.
  for (const card of playerCards) if (card.pid !== current.np.pid) sendArt(target, card.art);
  sendArt(target, current.art);
  target.send(nowPlayingMessage());
}

const tickMessage = () => ({ type: 'tick', now: Date.now(), tzMinutes: -new Date().getTimezoneOffset() });

function pushAll(target) {
  target.sentArts = []; // page (re)loaded: it has no artwork cached
  target.send({
    type: 'config',
    config: {
      buttons: config.buttons,
      knobClicks: config.knobClicks,
      buttonClicks: config.buttonClicks,
      multiClickMs: config.multiClickMs,
      buttonHolds: config.buttonHolds,
      holdMs: config.holdMs,
      offlineSleepMs: config.deviceSleepSeconds * 1000,
      volumeStep: config.volumeStep,
      knobDirection: config.knobDirection,
      debug: Boolean(process.env.DEBUG), // page reports raw key/wheel events to the log
      logEvents: flags.logEvents, // page logs why its screen moved by itself (flags.json)
    },
  });
  target.send(tickMessage());
  target.send({ type: 'settings', settings: settings.get() });
  target.send({ type: 'appearance', dark: appearance.dark });
  const vol = volumeMessage();
  if (vol) target.send({ type: 'volume', volume: vol });
  pushNowPlaying(target);
  target.send({ type: 'weather', weather: weather.state });
  target.send({ type: 'calendar', calendar: calendar.state });
  target.send({ type: 'perpetual', perpetual: perpetual.state });
  target.send({ type: 'emoji', emoji });
  target.send({ type: 'usage', usage: usage.state });
  target.send({ type: 'chatgptUsage', usage: chatgptUsage.state });
  target.send(updateMessage());
  target.send({ type: 'screen', on: screenOn !== false }); // the page may have gone dark by itself
  pushLock(target);
  // Last: the page keeps "Waiting for your Mac" up until this, so it never shows a screen without
  // the Mac's time or what's playing (the device's own clock says 1970).
  target.send({ type: 'synced' });
}

// ---- Screen sleep ---------------------------------------------------------

let systemAsleep = false;
let wakeUntil = 0; // a wake from the device (a Peek) keeps the screen on until then
let manualSleep = false; // held down the sleep button; any input clears it
let screenOn = null; // unknown until applied to the current device link

let macIdleMs = 0; // kept up to date while the Sleep setting is a number of minutes

// Sleep, Taps while off and When Mac is locked: three settings.
// - Sleep: when the screen turns off. With Mac: while the Mac's display sleeps or it's locked. A number of
//   minutes: once the Mac has gone that long without input, like a screen saver, or while it
//   sleeps. Never: always on, unless the sleep button is held.
// - Taps while off: Peek wakes it for config.peekMs on any input; Lock ignores taps (the device
//   doesn't send them) and a button or knob wakes it for config.screenWakeMs.
// - When Mac is locked: with no screens checked the screen stays off and nothing wakes it (what's
//   on it is the locked-away Mac's business); otherwise it's left to Sleep (see lockedViews()).
function screenShouldBeOn() {
  if (manualSleep) return false;
  const s = settings.get();
  if (power.locked && !s.whenLocked.length) return false;
  if (s.screenSleep === 'never') return true;
  if (systemAsleep) return false;
  const idle = s.screenSleep === 'mac' ? power.displayAsleep || power.locked : macIdleMs >= s.screenSleep * 60 * 1000;
  return !idle || Date.now() < wakeUntil;
}

// Input on the device: with the screen off, it starts a wake (a Peek), and while one is going,
// keeps it going. Input with the screen on otherwise starts nothing: a Peek only begins once the
// screen has gone off.
function deviceInput() {
  if (screenOn !== false && Date.now() >= wakeUntil) return;
  wakeUntil = Date.now() + (settings.get().offTaps === 'peek' ? config.peekMs : config.screenWakeMs);
}

// When Mac is locked: the views the device is kept to while the Mac is locked, or null for all of them.
function lockedViews() {
  const { whenLocked } = settings.get();
  return power.locked && whenLocked.length && whenLocked.length < ALL_VIEWS.length ? whenLocked : null;
}
let sentLock;
/** Tells the device which views it's kept to; only on a change unless `target` is a fresh page. */
function pushLock(target) {
  const views = lockedViews();
  if (!target && JSON.stringify(views) === sentLock) return;
  sentLock = JSON.stringify(views);
  (target || link)?.send({ type: 'lock', views });
}

async function applyScreen() {
  pushLock();
  const on = screenShouldBeOn();
  if (!link || on === screenOn) return;
  screenOn = on;
  log.info(`[screen] ${on ? 'on' : 'off'}`);
  await link.setScreen(on).catch((err) => {
    screenOn = null;
    log.warn('[screen]', err.message);
  });
  heartbeat(); // tell the device's watchdog what the screen is doing now, not in ten seconds
}

// The Mac says "still here" every few seconds. When it stops — the Mac was shut down, or the
// cable now only carries power — the device puts itself to sleep. See device/sleepd.sh.
//
// Only once a state has been applied to this link: the first beat after a reconnect is what the
// watchdog hands the screen back with, so it must say what we just set, not what the last link had.
function heartbeat() {
  if (screenOn === null) return;
  link?.heartbeat(screenOn).catch((err) => log.debug('[heartbeat]', err.message));
}

async function macStatus() {
  const s = await helper.status().catch(() => ({}));
  // The list is for the settings page's calendar checkboxes; it's empty until access is granted.
  const cals = await helper.calendars().catch(() => ({}));
  return {
    location: { status: s.location || 'unknown', name: weather.auto?.name || null },
    calendar: { status: s.calendar || 'unknown', list: cals.ok ? cals.calendars : [] },
    apps: [...seenApps].map(([id, name]) => ({ id, name })),
  };
}

function openSettingsPage(section) {
  const hash = /^[a-z]+$/.test(section || '') ? `#${section}` : '';
  execFile('/usr/bin/open', [`http://127.0.0.1:${config.settingsPort}/${hash}`]);
}

// ---- Input from the device ------------------------------------------------

/** Apple Music actions via native/bin/musicctl (macOS asks once to let "musicctl" control Music). */
function musicctl(command) {
  return new Promise((resolve) =>
    // Long timeout: the first run waits on the Automation permission prompt.
    execFile(path.join(paths.bin, 'musicctl'), [command], { timeout: 60000 }, (err, stdout) => {
      try {
        resolve(JSON.parse(stdout));
      } catch {
        resolve({ ok: false, error: err?.message || 'musicctl failed' });
      }
    }),
  );
}

async function runCommand(action) {
  log.info(`[input] ${action}`);
  lastDeviceCommand = Date.now();
  if (action === 'favorite' || action === 'unfavorite') return setFavorite(action);
  try {
    if (!current.np.active && (action === 'playpause' || action === 'play')) {
      const r = await musicctl('play'); // nothing playing: start Apple Music
      if (!r.ok) log.warn('[input] starting Music failed:', r.error);
    } else {
      await commandShown(action);
    }
  } catch (err) {
    log.warn(`[input] ${action} failed:`, err.message);
  }
}

/**
 * A media command for the player on the device. MediaRemote only delivers ours to the player macOS
 * elected, so another one is reached over AppleScript: Music and Spotify directly, a browser by
 * playing or pausing the media in its tab (no skips). Anything else, the device says so, rather than
 * the command landing on the elected player instead.
 */
async function commandShown(action) {
  const { np, app } = current;
  const elected = visible(electedNp);
  const route = (how) => log.info(`[input] ${action} → ${np.bundleId} (pid ${np.pid}) by ${how}; macOS follows ${elected.active ? `${elected.bundleId} (pid ${elected.pid})` : 'nothing'}`);
  if (!np.active || np.pid == null || (elected.active && elected.pid === np.pid)) {
    route('MediaRemote');
    return source.command(action);
  }
  const name = app?.name || 'this app';
  if (canCommand(np.bundleId)) {
    route('AppleScript');
    const r = await appCommand(np.bundleId, action);
    if (!r.ok) throw new Error(r.error);
    return;
  }
  if (canControlBrowser(np.bundleId) && ['play', 'pause', 'playpause'].includes(action)) {
    route('the page');
    const t0 = Date.now();
    const r = await browserCommand(np.bundleId, np.title, action);
    if (r.ok) return void log.info(`[input] the page did ${r.did} (${Date.now() - t0}ms)`);
    if (r.reason === 'javascriptOff') {
      log.warn(`[input] ${name} won't run the play/pause script: turn on Allow JavaScript from Apple Events (${r.error})`);
      return link?.send({ type: 'toast', text: `In ${name}, allow JavaScript from Apple Events` });
    }
    log.info(`[input] ${action} in ${name}: ${r.reason || r.error}`);
  } else {
    log.info(`[input] ${action}: ${np.bundleId} isn't the player macOS is following, and can't be reached otherwise`);
  }
  link?.send({ type: 'toast', text: `Control ${name} on your Mac` });
}

async function setFavorite(command) {
  const { np } = current;
  if (np.active && !np.playing) return; // paused: the back button does nothing
  if (np.bundleId !== 'com.apple.Music') {
    return link?.send({ type: 'toast', text: np.active ? 'Favorites work with Apple Music' : 'Nothing playing' });
  }
  const r = await musicctl(command);
  if (r.ok) {
    log.info(`[favorite] ${np.title}: ${r.favorited ? 'added' : 'removed'}`);
    favorite = { key: favoriteKey(np), value: r.favorited, at: Date.now() };
    link?.send({ type: 'favorite', favorited: r.favorited });
    if (link) pushNowPlaying(link);
  } else {
    log.warn('[favorite]', r.error);
    // -1743: the user said no to "musicctl wants to control Music".
    link?.send({ type: 'toast', text: r.code === -1743 ? 'Allow musicctl to control Music' : 'Couldn’t favorite this song' });
  }
}

// Pressing the volume keys is what makes macOS show its volume indicator, but macOS applies
// presses one at a time, about 100ms apart however fast they arrive. Every press sent is time
// the Mac spends behind the knob, and a spin that goes up and back down was played out both ways.
// So the presses are kept few:
//
//   - A plain press is 1/16, the same as a knob detent, so a detent is one press. (Option+Shift
//     presses are 1/64: four per detent, four times the wait.)
//   - Only one press is out at a time. Knob turns add up in keyBacklog while the Mac applies it,
//     and when the Mac reports the new volume the next press goes out toward the total. Turning up
//     and back down cancels in the backlog and is never pressed at all.
//   - A backlog more than MAX_PRESSES away is set directly. That skips macOS's indicator for that
//     change, but the Car Thing draws its own bar.
//
// Based on JackWangCA's fork (github.com/JackWangCA/MacThing), which found the four-presses-per-
// detent cost and netted out bursts.
const KEY_STEP = 1 / 16; // one plain volume-key press
const FINE_KEY_STEP = 1 / 64; // one Option+Shift press, only for remainders smaller than a detent
const MAX_PRESSES = 3;
const PRESS_TIMEOUT_MS = 300; // stop waiting for the Mac's report after this

let keyBacklog = 0;
let pressInFlight = null; // timer while a press is out and the Mac hasn't reported it yet

function changeVolume(delta) {
  if (!Number.isFinite(delta) || delta === 0) return;
  const app = knobApp();
  if (app) return changeAppVolume(app, delta);
  askForKeyAccess();
  if (!(config.macVolumeIndicator && volume.state?.keys)) return volume.delta(delta);
  keyBacklog += delta;
  pressNext();
}

/** The Mac reported a volume: the press it was applying is done. */
function pressLanded() {
  if (!pressInFlight) return;
  clearTimeout(pressInFlight);
  pressInFlight = null;
  pressNext();
}

function pressNext() {
  if (pressInFlight) return;
  const size = Math.abs(keyBacklog);
  if (size < FINE_KEY_STEP / 2) return (keyBacklog = 0);
  const up = keyBacklog > 0;
  if (size > MAX_PRESSES * KEY_STEP + 1e-9) {
    volume.delta(keyBacklog);
    keyBacklog = 0;
  } else {
    // The page's deltas are clamped at 0 and 1, so they don't always land on a detent; a bit
    // under a detent goes out as Option+Shift presses.
    const step = size >= KEY_STEP - 1e-9 ? KEY_STEP : FINE_KEY_STEP;
    volume.pressKey(up, { fine: step === FINE_KEY_STEP });
    keyBacklog -= up ? step : -step;
  }
  pressInFlight = setTimeout(pressLanded, PRESS_TIMEOUT_MS);
}

// ---- Knob volume: the Mac's output or an app's own ----------------------------------------
// settings.knobVolume picks what the knob turns: 'system' (the Mac's output), 'spotify' or
// 'music' (that app's own volume slider, over AppleScript), or 'auto' — the output, unless it
// has no volume of its own (an HDMI monitor), then the playing app's if it's Spotify or Music.
// An app's volume is first read on a knob turn, so macOS only asks for the Automation
// permission ("node wants to control Spotify") when someone actually uses it.

const KNOB_APPS = { spotify: 'com.spotify.client', music: 'com.apple.Music' };

let appVol = null; // {bundleId, level: 0–100, fractional} once the knob has read that app's volume
let appVolTouched = 0; // last knob turn: a background read mustn't undo what the knob just did
let appVolReading = false;
let appVolError = ''; // last failure logged, so the same one isn't logged on every turn
let appVolToastAt = 0;
const APP_VOL_QUIET_MS = 2000;

/** The bundle id whose volume the knob turns, or null for the Mac's output volume. */
function knobApp() {
  const mode = settings.get().knobVolume;
  if (KNOB_APPS[mode]) return KNOB_APPS[mode];
  if (mode !== 'auto' || !volume.state || volume.state.supported) return null;
  const { np } = current;
  return np.active && AppVolume.supports(np.bundleId) ? np.bundleId : null;
}

/** What the device shows: {volume, muted, supported, device, app?: the app the knob turns}. */
function volumeMessage() {
  const v = volume.state;
  const app = knobApp();
  if (!app) {
    // Under 'auto' on an output with no volume (an HDMI monitor), playing Spotify or Music would
    // give the knob something to turn, so say that rather than blaming the output.
    if (v && !v.supported && settings.get().knobVolume === 'auto' && !current.np.active) return { ...v, note: 'No music playing' };
    return v;
  }
  const base = { device: v?.device || '', keys: v?.keys };
  if (appVol?.bundleId === app) return { ...base, volume: appVol.level / 100, muted: false, supported: true, app: APP_VOLUME[app].name, appId: app };
  // Not read yet, or the app isn't running: the page sends the turn anyway and the read answers it.
  return { ...base, volume: null, muted: false, supported: false, app: APP_VOLUME[app].name, appId: app };
}

let lastVolumeSent = '';
function pushVolume({ force = false } = {}) {
  const v = volumeMessage();
  const json = JSON.stringify(v);
  if (!v || (!force && json === lastVolumeSent)) return;
  lastVolumeSent = json;
  link?.send({ type: 'volume', volume: v });
}

/** Forgets the app's volume when the knob no longer turns that app (setting, source or output changed). */
function refreshKnobTarget() {
  if (appVol && knobApp() !== appVol.bundleId) appVol = null;
  pushVolume();
}

function appVolFailed(r, bundleId, { toast = false } = {}) {
  appVol = null;
  pushVolume();
  const { name } = APP_VOLUME[bundleId];
  if (!r.notRunning) {
    const text = `${r.code || ''} ${r.error || ''}`;
    if (text !== appVolError) log.warn(`[volume] ${name}'s volume:`, r.error);
    appVolError = text;
  }
  if (!toast || Date.now() - appVolToastAt < 2500) return;
  appVolToastAt = Date.now();
  // -1743: the user said no to "node wants to control …" (System Settings → Privacy & Security → Automation).
  const text = r.notRunning ? `${name} isn’t running`
    : r.code === -1743 ? `Allow control of ${name} in Automation`
    : r.timedOut ? `Allow control of ${name} on your Mac`
    : `Couldn’t change ${name}’s volume`;
  link?.send({ type: 'toast', text });
}

async function readAppVolume(bundleId) {
  appVolReading = true;
  try {
    return await appVolume.read(bundleId);
  } finally {
    appVolReading = false;
  }
}

async function changeAppVolume(bundleId, delta) {
  appVolTouched = Date.now();
  if (appVol?.bundleId !== bundleId) {
    if (appVolReading) return; // the first turn is still reading it (or waiting on the permission prompt)
    const r = await readAppVolume(bundleId);
    if (!r.ok) return appVolFailed(r, bundleId, { toast: true });
    if (knobApp() !== bundleId) return;
    appVol = { bundleId, level: r.volume };
    appVolError = '';
    log.info(`[volume] the knob turns ${APP_VOLUME[bundleId].name}'s volume (${r.volume})`);
  }
  appVol.level = Math.min(100, Math.max(0, appVol.level + delta * 100));
  const r = await appVolume.set(bundleId, appVol.level);
  appVolTouched = Date.now();
  if (r && !r.ok) return appVolFailed(r, bundleId, { toast: true });
  pushVolume();
}

/** Every few seconds while the knob turns an app: follow its own slider, and notice it quitting. */
async function syncAppVolume() {
  refreshKnobTarget();
  if (!appVol || appVolReading || appVolume.running || Date.now() - appVolTouched < APP_VOL_QUIET_MS) return;
  const { bundleId } = appVol;
  const r = await readAppVolume(bundleId);
  if (Date.now() - appVolTouched < APP_VOL_QUIET_MS || appVolume.running || appVol?.bundleId !== bundleId) return;
  if (!r.ok) return appVolFailed(r, bundleId);
  // Keep the knob's fractional level unless the app really moved.
  if (Math.round(appVol.level) !== r.volume) appVol.level = r.volume;
  pushVolume();
}

// Asked on a knob turn rather than at startup: macOS's prompt only stays up briefly, so it
// should appear while someone is turning the knob and looking, with the device saying why.
// Its button opens System Settings, where MacThingVolume is already listed, switched off.
// A helper process keeps the first answer it got, so after asking, a fresh one is started every
// few seconds until the permission shows up — allowing it then needs no restart.
let askedForKeyAccess = false;
const KEY_RECHECK_MS = 3000;
const KEY_RECHECK_FOR_MS = 3 * 60 * 1000;
function askForKeyAccess() {
  if (!config.macVolumeIndicator || !volume.state || volume.state.keys || askedForKeyAccess) return;
  askedForKeyAccess = true;
  log.warn(
    '[volume] to show the macOS volume indicator, allow "MacThingVolume" in System Settings → ' +
      'Privacy & Security → Accessibility. Until then the knob sets the volume silently.',
  );
  volume.requestKeyAccess();
  link?.send({ type: 'toast', text: 'Allow MacThingVolume on your Mac' });
  const until = Date.now() + KEY_RECHECK_FOR_MS;
  const timer = setInterval(() => {
    if (volume.state?.keys || Date.now() > until) {
      clearInterval(timer);
      if (volume.state?.keys) log.info('[volume] MacThingVolume allowed: the knob shows the macOS volume indicator');
      return;
    }
    volume.recheck();
  }, KEY_RECHECK_MS);
}

function onDeviceMessage(msg) {
  if (msg.type === 'command' || msg.type === 'volume' || msg.type === 'wake') {
    deviceInput();
    manualSleep = false;
    applyScreen();
  }
  switch (msg.type) {
    case 'sleep':
      log.info('[screen] sleep requested from the device');
      manualSleep = true;
      return applyScreen();
    case 'command':
      return runCommand(msg.action);
    case 'player':
      return pickPlayer(msg);
    case 'volume':
      return changeVolume(Number(msg.delta));
    case 'setting':
      return settings.update({ [msg.key]: msg.value });
    case 'openSettingsPage':
      return openSettingsPage(msg.section);
    case 'retryWeather':
      return retryWeather(msg.quiet);
    case 'rerollCover':
      return perpetual.reroll();
    case 'refreshUsage':
      return Promise.allSettled([chatgptUsage.ask(), usage.ask()]).then(() => {
        if (msg.ack) link?.send({ type: 'usageRefreshed' });
      });
    case 'log':
      return log.info('[device]', msg.message);
  }
}

/** The weather button on an unavailable forecast: try again, or say how long until it can. */
async function retryWeather(quiet) {
  const r = await weather.retry();
  if (typeof r === 'number' && !quiet) link?.send({ type: 'toast', text: `Try again in ${r}s` });
}

// ---- Device lifecycle -----------------------------------------------------

// After the Mac sleeps, adb's server can keep an empty device list while the Car Thing is sitting
// on the USB bus perfectly happy — `ioreg -p IOUSB` shows it, `adb devices` doesn't, and no
// track-devices event ever arrives to say otherwise. Restarting the server fixes it at once, so
// treat a device-shaped silence as a stale server rather than an absent device.
let lastSeen = Date.now();
let lastServerRestart = 0;

async function refreshDevices() {
  let all;
  try {
    all = await listDevices();
  } catch (err) {
    return log.warn('[adb]', err.message);
  }
  let devices = all.filter((d) => d.carThing).map(({ serial }) => ({ serial }));

  if (!devices.length && !connecting && !all.length && Date.now() - lastServerRestart > config.adbRestartMs) {
    // Only when the server lists nothing at all AND the hardware is really on the bus. Anything
    // else on the list means the list isn't stale, and kill-server would drop someone else's
    // session; nothing on the bus means the device is unplugged and there's nothing to fix.
    if (await onUsbBus()) {
      lastServerRestart = Date.now();
      log.info('[adb] the Car Thing is on the USB bus but adb cannot see it — restarting the adb server');
      await restartServer();
      devices = await listCarThings().catch(() => []);
      if (devices.length) log.info('[adb] the server had gone stale; the device was there all along');
    }
  }
  if (devices.length) lastSeen = Date.now();

  if (link && !devices.some((d) => d.serial === link.serial)) link.close();
  if (!link && !connecting && devices.length) await connect(devices[0].serial);
}

async function connect(serial) {
  connecting = true;
  const l = new DeviceLink(serial);
  l.on('ready', () => pushAll(l));
  l.on('message', onDeviceMessage);
  screenOn = null; // whatever it was belonged to the last link
  l.on('close', () => {
    if (link !== l) return;
    link = null;
    log.info('[device] disconnected');
    setTimeout(refreshDevices, 1500);
  });
  link = l;
  try {
    log.info(`[device] connecting to ${serial}…`);
    await l.connect();
    log.info('[device] connected');
    screenOn = null;
    manualSleep = false;
    await applyScreen();
    heartbeat();
  } catch (err) {
    log.warn('[device] connect failed:', err.message);
    if (link === l) link = null;
    l.close();
    setTimeout(refreshDevices, 3000);
  } finally {
    connecting = false;
  }
}

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

// ---- Start ----------------------------------------------------------------

log.info('Car Thing bridge starting');
source.on('change', (s) => {
  electedNp = s;
  showPlayer();
});
players.on('change', (list) => {
  for (const p of list) if (!seenApps.has(p.bundleId)) apps.get(p.bundleId).then((a) => a.name && seenApps.set(p.bundleId, a.name));
  showPlayer();
});
volume.on('change', (v) => {
  pressLanded();
  if (appVol && knobApp() !== appVol.bundleId) appVol = null;
  pushVolume({ force: true });
});
settings.on('change', (values, changed) => {
  link?.send({ type: 'settings', settings: values });
  if (changed.includes('knobVolume')) refreshKnobTarget();
  if (changed.includes('ignoredApps')) showPlayer();
  if (['screenSleep', 'offTaps', 'whenLocked'].some((k) => changed.includes(k))) refreshIdle();
  // The backlight is the device's own business: the level lives in dimmer.conf, which the
  // auto-brightness daemon re-reads as it runs.
  if (changed.includes('brightness')) link?.syncDimmer({ restart: false });
});
settings.on('change', (_, changed) => {
  if (!changed.includes('usageSource')) return;
  usage.refresh();
  chatgptUsage.refresh();
});
weather.on('change', (state) => link?.send({ type: 'weather', weather: state }));
calendar.on('change', (state) => link?.send({ type: 'calendar', calendar: state }));
perpetual.on('change', (state) => link?.send({ type: 'perpetual', perpetual: state }));
usage.on('change', (state) => link?.send({ type: 'usage', usage: state }));
chatgptUsage.on('change', (state) => link?.send({ type: 'chatgptUsage', usage: state }));
appearance.on('change', (dark) => link?.send({ type: 'appearance', dark }));
updater.on('change', () => link?.send(updateMessage()));
reminders.on('due', (reminder) => {
  log.info(`[reminders] ${reminder.text}`);
  link?.send({ type: 'reminder', reminder });
});
// Locking the Mac, or its display going to sleep, ends a wake from the device (a Peek): the screen
// goes off with the Mac even if it was tapped a moment ago.
power.on('display', (asleep) => {
  if (asleep) wakeUntil = 0;
  applyScreen();
});
power.on('lock', (locked) => {
  log.info(`[screen] Mac ${locked ? 'locked' : 'unlocked'}`);
  if (locked) wakeUntil = 0;
  applyScreen();
});
power.on('willSleep', async () => {
  systemAsleep = true;
  await Promise.race([applyScreen(), new Promise((r) => setTimeout(r, 2500))]);
  power.ack(); // let the Mac go to sleep
});
power.on('didWake', () => {
  systemAsleep = false;
  applyScreen();
  // Waking is exactly when adb's list goes stale, so look now and again once USB has settled,
  // instead of waiting out the timer that exists for ordinary unplugs.
  refreshDevices();
  setTimeout(refreshDevices, 8000);
});
source.start();
players.start();
volume.start();
helper.start();
weather.start();
calendar.start();
perpetual.start();
macEmoji(['🔥', '💀', '🕶️']).then((drawn) => { emoji = drawn; link?.send({ type: 'emoji', emoji }); });
usage.start();
chatgptUsage.start();
appearance.start();
power.start();
reminders.start();
updater.start();
startSettingsPage({ port: config.settingsPort, settings, status: macStatus, reminders, updater, dev: process.argv.includes('--watch') });

trackDevices(debounce(refreshDevices, 400));
setInterval(refreshDevices, 30 * 1000); // a stale adb server sends no events; look anyway
refreshDevices();

setInterval(() => link?.send(tickMessage()), 2000);
// Lets the post-input wake window expire, and reads the Mac's idle time for a timed Sleep setting.
async function refreshIdle() {
  if (typeof settings.get().screenSleep === 'number') macIdleMs = (await power.idleMs()) ?? 0;
  applyScreen();
}
setInterval(refreshIdle, 5000);
setInterval(() => syncAppVolume(), 10 * 1000); // follows the app's own volume slider while the knob turns it
setInterval(heartbeat, config.heartbeatMs);
setInterval(() => link?.send(nowPlayingMessage()), 15000); // re-anchor the device's progress clock

if (process.argv.includes('--watch')) {
  log.info(`[dev] watching Vue source in ${paths.uiSource}`);
  let building = false;
  let pending = false;
  const rebuild = async () => {
    if (building) { pending = true; return; }
    building = true;
    try {
      do {
        pending = false;
        await new Promise((resolve, reject) => {
          execFile(process.execPath, [path.join(paths.root, 'node_modules/vite/bin/vite.js'), 'build'],
            { cwd: paths.root }, (err, stdout, stderr) => err ? reject(new Error(stderr || stdout || err.message)) : resolve());
        });
      } while (pending);
      await link?.redeploy();
    } catch (err) { log.warn('[dev] build/deploy failed:', err.message); }
    finally {
      building = false;
      if (pending) { pending = false; rebuild(); }
    }
  };
  const redeploy = debounce(rebuild, 300);
  fs.watch(paths.uiSource, { recursive: true }, redeploy);
  fs.watch(path.join(paths.root, 'vite.config.js'), redeploy);
}

async function shutdown() {
  log.info('shutting down');
  // Don't leave the Car Thing dark with nothing to wake it — unless its own watchdog is there,
  // which wakes the screen on any button or knob press and would only turn it off again anyway.
  if (link && screenOn === false && !link.sleepd) {
    await Promise.race([link.setScreen(true).catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
  }
  link?.send({ type: 'bye' });
  source.stop();
  players.stop();
  volume.stop();
  helper.stop();
  power.stop();
  reminders.stop();
  setTimeout(() => process.exit(0), 300);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
