# Changelog

What changed in each MacThing release. From 1.1.0 on, each release on GitHub (https://github.com/srcurran/MacThing/releases) takes its notes from its section here, and the settings page's update banner links to them. Each entry is one line, since release notes on GitHub turn every line break into a break on the page.

## 1.2.0 — 2026-12-09

### Timers

- The timer opens full size on the top card: the next meeting's countdown, or the last length you used, ready to start. Swipe up for the cards below, down for the presets. (#132)
- Pulling down to the presets follows your finger: the card shrinks into place as you drag and finishes from wherever you let go. (#132)
- The card you're on stays: a finished meeting or timer keeps counting on until you move off it, and the timer no longer sends you back to the previous screen. (#132)

### Now Playing and the rail

- With nothing playing, the rail reads the day, the date and the time, the date as large as fits. (#130)
- One spacing rule for the rail's text on every screen, and Now Playing's title drops a size instead of running into the progress bar. (#130)
- Startup keeps "Waiting for your Mac" up until the Mac has sent everything, so screens don't flash half-filled. (#130)

### Updates and settings

- The update notice reads "New version available", in plain text in the bottom-left corner, under any meeting or reminder alert. (#129)
- The device's Settings screen shows the version MacThing is running at the bottom of its rail. (#135)
- Sign up for email updates from the Updates page of the Mac settings page. (#134)

### For developers

- The device UI's design tokens moved to `ui/css/tokens.css`, with dead and duplicate CSS removed. (#128)
- Visual checks have no accepted list: visual changes in a pull request wait for the owner, who approves them by merging, and the evidence shows only the screens that changed. (#131)
- The device test moves through the timer deck up and down, as the deck does since 1.1.0. (#133)

## 1.1.0 — 2026-12-08

### Updates

- MacThing tells you when a new version is out: the settings page shows a banner with an **Update now** button, and the device's Settings screen shows **Update available**. Update now moves your copy to the new release, rebuilds and restarts the bridge, and goes back to the version you had if a step fails. (#98)

### Now Playing

- Every app with media shows up, not only the one macOS picked. Swipe up or down to page between them; sideways still skips tracks. Play and pause reach Music and Spotify directly, and a browser tab by playing or pausing its media (the browser needs "Allow JavaScript from Apple Events"); for any other app, the device says to use the Mac. (#118)
- A heart in the corner when the playing Music track is a favorite. (#116)
- Track time: show the track's length or the time left beside the progress bar, set on the Mac's settings page. (#125)
- Ignored apps: choose apps Now Playing should never show. While one plays, the last track from another app stays on screen, paused, instead of the screen going blank. (#99, #117)
- A track with no art shows today's calendar cover as its art and background. With nothing playing, tap the cover for a different one. (#99, #104)
- Tap the art to play or pause; swipe to skip. Skips made on the Mac flash on the device too. (#104, #109, #88)
- Better artwork from browsers: the full-size YouTube thumbnail in Dia, larger video art in Ardia and more Chromium browsers. (#119, #108)
- Fixed: Now Playing could get stuck showing paused over playing audio. (#84, thanks @JackWangCA)

### Timers

- Timers are a deck of cards: run several at once, page between full-size timers with your finger, tap one to pause it, and reset it for real. (#96, #105, #109)
- When a meeting's countdown ends it counts on past the end, or moves to the next countdown if one is running. Once the overrun is over, the screen goes back to where it was. (#114)
- Meetings of 90 minutes or more read in hours, and an overlapping meeting's alert can no longer replace a timer that's running. (#97)
- Fixed: a timer's seconds didn't count down evenly. (#83, thanks @JackWangCA)

### Screen and settings

- Brightness: five notches, from Dimmest to Brightest, on the device and the Mac page. They shift auto-brightness up or down; the room still sets the level. To make room for it, Sleep is now set on the Mac page only. (#91, thanks @JackWangCA)
- Screen-off is now three settings: **Sleep**, **Taps while off**, and **When Mac is locked**, where you pick which views stay up while the Mac is locked. Your old choices carry over. (#115)
- When idle: switch to any view from a dropdown, or don't switch at all. (#111)
- Smart switching brings up a timer you started a minute before it ends, says why the screen moved, tells you about a limit once, and doesn't re-alert while usage stays hot. (#110, #102, #103)
- Alert sheets slide up from the bottom and back down. (#106)
- Digital clock: hours over a colon and the minutes. (#95)
- The settings page's Appearance applies to the page itself, not just the device. (#92, thanks @JackWangCA)
- The settings page says how to sign Claude usage back in when it's signed out. (#113)

### Claude-o-meter

- The 🔥 say whether you'd be locked out at your current pace, and the session's follow how fast you're using it right now, not the session's average. 💀 at the limit, 🕶️ before a session starts, all drawn in the Mac's own Apple emoji. (#93, #100)

### Weather

- The place name arrives in time: geocoding goes through MapKit. (#89, thanks @JackWangCA)
- Fixed: the Weather screen fell back to "Current location" for a place it had already named. (#85, thanks @JackWangCA)

### Heads-up

- macOS may ask once whether MacThing can control Music (for the favorite heart) or Dia (for its artwork). (#116, #119)

### For developers

- Visual checks with ohsee on every UI pull request, locally and in CI. (#122)
- GitHub Actions moved to v7 (Node 24). (#123)
- The marketing site redeploys when a release changes, or by hand. (#120, #121)
- A local flag logs why the screen moved by itself. (#112)

## 1.0.0 — 2026-10-21

The first 1.0 release. See its notes on GitHub for what came before.
