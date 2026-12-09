# Notes for coding agents

## New settings go on the Mac settings page, not the device

A new setting goes only on the settings page in the browser on the Mac
(`bridge/settings-page/page.html`, at http://127.0.0.1:4747). Don't add it to the device's Settings
screen (`ui/src/screens/SettingsScreen.vue`) unless the owner says the device: "add it to
settings" means the Mac page. The device screen has room for a handful of rows, and the owner
decides which settings earn one.

- The setting still needs its default and validation in `bridge/settings.js` and its default in
  `ui/src/state.js` if the device reads it.
- In the README, list it with the settings under **More settings on Mac**.
- A setting moves to the device only when the owner asks for that one by name ("promote X to the
  device"). Then it gets a row in `SettingsScreen.vue` and stays on the Mac page too.

## Performance: keep the CPU, GPU and memory work down wherever you can

The Car Thing is slow: a low-power ARM chip, a small GPU and little memory, running Chromium 69.
What feels instant on a Mac can stutter there, so make the cheaper choice whenever there is one,
in the UI (`ui/`) above all, and in the bridge too (it shares the Mac with everything else).

- Animate only `transform` and `opacity`, on elements with `will-change` set, so the GPU moves
  them without redrawing. Changing anything else every frame (`border-radius`, colours, sizes,
  `box-shadow`, `filter`, a CSS variable that an animated property reads) makes the device repaint
  the whole layer, dial and text included, in software on every frame. Something that must fade
  mid-animation gets an element of its own to fade, not a pseudo-element or a colour change.
- In code that runs every frame (`requestAnimationFrame`, drags), touch as little reactive state
  as you can: each change re-renders every component that reads it.
- Keep per-second and per-tick work small: it runs on the device all day, and a long tick is a
  hitch in whatever animation is playing.
- No polling where an event exists, no timers left running for screens that aren't up, and free
  what you no longer need (listeners, intervals, big arrays, images).
- When something feels slow on the device, measure it rather than guess: a Chrome DevTools
  Protocol trace of the kiosk page (`Tracing.start` through `bridge/device/cdp.js`, read-only)
  says whether the time goes to script, style, paint or raster. Ask first, as with any device
  test, if it needs someone to use the device while it records.

## Device visual test: once per PR, not per change

`node scripts/verify-device-ui.js` takes over the Car Thing: it cycles through every screen with
fixture data and then reloads the page. People usually use the device while they work, so:

- Don't run it after each tweak. While iterating, `npm run dev` redeploys to the device on every
  save, and it reopens the screen and view you were on, so check the change there.
- Run it once, just before opening or updating a PR.
- Ask before running it ("Is now a good time for the device test?") and wait for a yes. It
  interrupts whatever is on the screen.

`npm run mock-screens` (the README screenshots) and `scripts/util/art-compare.js` also drive the device, so ask
before running them too.

## Visual checks with ohsee: as often as you like

ohsee compares every screen of the UI as it is on `origin/main` ("prod") with this checkout
("dev"), at the device's 800×480, and says what changed: text, colors, spacing, layout. It runs in
its own headless Chromium with fixture data (`ohsee/screens.js`), never on the Car Thing, so unlike
the device test it needs no one's permission and can run after every change.

Setup, once per session:

1. Start the servers in the background: `npm run ohsee:serve`. It builds main's UI once (cached
   in `.ohsee/baseline/`) on :4861 and rebuilds this checkout's UI on every save on :4862.
   Another worktree's servers may already hold those ports; check with `lsof -i :4861 -i :4862`.
2. The `ohsee` MCP server comes from `.mcp.json`. Its tools are `ohsee_run`, `ohsee_get_report`,
   `ohsee_get_screenshot`, `ohsee_mark_intended` and `ohsee_save_evidence`.

While working on anything that touches `ui/`:

- After each meaningful edit, call `ohsee_run` (about 25 s for all 11 screens). Fix every change
  the task didn't ask for, and look at suspicious ones with `ohsee_get_screenshot` (side `diff`).
- Mark changes the task asked for with `ohsee_mark_intended`, with a reason a reviewer can check
  against the task, so later runs show only what's new. These are your working notes: they live
  in ohsee's local data folder, not in the repo, and they approve nothing. Never mark a change
  just to make a run come out clean.
- A new screen or state that `ohsee/screens.js` doesn't reach isn't checked. Add it there (the
  snapshot order must stay the same on prod and dev).

There is no list of accepted changes in the repo (`ohsee.accepted.json` is gone; don't recreate
it). Every visual change in a PR waits for the owner, who approves it by merging the PR.

Before opening or updating a PR that changes how the UI looks:

1. Run `ohsee_run` once more, then `ohsee_save_evidence` with
   `imageBaseUrl: "https://github.com/srcurran/MacThing/blob/<branch>/.ohsee/evidence"`. It writes
   a prod | dev | diff image for each changed spot only, plus `summary.md`; unchanged screens get
   no image.
2. Commit `.ohsee/evidence/` and put `.ohsee/evidence/summary.md` in the PR description.
3. If the verdict is `needs-review`, say so at the top of the PR: the visual changes are waiting
   for the owner to approve them, and the PR shouldn't be merged before that. If it is
   `needs-fixes`, fix the unexpected changes (or mark the intended ones) first.
4. Then the device test above, once, with permission.

A PR that changes nothing visible should come out `clean`, and its evidence is just `summary.md`
saying so.

CI runs the same check on every PR that touches the UI (`.github/workflows/visual.yml`). Visual
changes don't fail it: it comments the list of changes on the PR, marked as waiting for the
owner's approval, and uploads the full report as an artifact. It fails only when the run itself
does (a broken screen script, a server that won't start). To reproduce a CI run locally, run
`npm run ohsee:serve` and then `npm run ohsee`.
