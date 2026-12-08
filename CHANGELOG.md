# Changelog

What changed in each MacThing release. From 1.1.0 on, each release on GitHub
(https://github.com/srcurran/MacThing/releases) takes its notes from its section here, and the
settings page's update banner links to them.

## 1.1.0 — 2026-12-08

### Updates

- MacThing tells you when a new version is out: the settings page shows a banner with an
  **Update now** button, and the device's Settings screen shows **Update available**. Update now
  moves your copy to the new release, rebuilds and restarts the bridge, and goes back to the
  version you had if a step fails. (#98)

### Now Playing

- Every app with media shows up, not only the one macOS picked. Swipe up or down to page between
  them; sideways still skips tracks. Music and Spotify are controlled directly, browser tabs by
  playing or pausing the page's media. (#118)
- A heart in the corner when the playing Music track is a favorite. (#116)
- Track time: show the track's length or the time left beside the progress bar, set on the Mac's
  settings page. (#125)
- Ignored apps: choose apps Now Playing should never show. While one plays, the last track from
  another app stays on screen, paused, instead of the screen going blank. (#99, #117)
- A track with no art gets a calendar cover instead of an empty square. (#99)
- Tap the art to play or pause; swipe to skip. Skips made on the Mac flash on the device too.
  (#104, #109, #88)
- Better artwork from browsers: the full-size YouTube thumbnail in Dia, larger video art in Ardia
  and more Chromium browsers. (#119, #108)
- Fixed: Now Playing could get stuck showing paused over playing audio. (#84, thanks
  @JackWangCA)

### Timers

- Timers are a deck of cards: run several at once, page between full-size timers with your
  finger, tap one to pause it, and reset it for real. (#96, #105, #109)
- Meeting timers count past the end of a meeting, or move on to the next countdown. Long meetings
  show hours, and overlapping meetings no longer take over the screen. (#114, #97)
- Fixed: a timer's seconds didn't count down evenly. (#83, thanks @JackWangCA)

### Screen and settings

- Brightness: five notches, from Dimmest to Brightest, on the device and the Mac page. They shift
  auto-brightness up or down; the room still sets the level. (#91, thanks @JackWangCA)
- Screen-off is now three settings: **Sleep**, **Taps while off**, and **When Mac is locked**,
  where you pick which views stay up while the Mac is locked. Your old choices carry over. (#115)
- When idle: switch to any view from a dropdown, or don't switch at all. (#111)
- Smart switching brings up a timer you started a minute before it ends, says why the screen
  moved, tells you about a limit once, and doesn't re-alert while usage stays hot.
  (#110, #102, #103)
- Alert sheets slide up from the bottom and back down. (#106)
- Digital clock: hours over a colon and the minutes. (#95)
- The settings page's Appearance applies to the page itself, not just the device. (#92, thanks
  @JackWangCA)
- The settings page says how to sign Claude usage back in when it's signed out. (#113)

### Claude-o-meter

- Shows lockouts as they happen and how fast you're burning right now, with 💀 and the Mac's
  own Apple emoji; 🕶️ before a session starts. (#93, #100)

### Weather

- The place name arrives in time: geocoding goes through MapKit. (#89, thanks @JackWangCA)
- Fixed: the Weather screen fell back to "Current location" for a place it had already named.
  (#85, thanks @JackWangCA)

### For developers

- Visual checks with ohsee on every UI pull request, locally and in CI. (#122)
- GitHub Actions moved to v7 (Node 24). (#123)
- The marketing site redeploys when a release changes, or by hand. (#120, #121)
- A local flag logs why the screen moved by itself. (#112)

## 1.0.0 — 2026-10-21

The first 1.0 release. See its notes on GitHub for what came before.
