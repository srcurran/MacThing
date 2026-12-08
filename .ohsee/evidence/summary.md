### Ohsee visual check: `screens`

🟡 **1 intended change(s) awaiting your approval.** Accepted by the agent in `ohsee.accepted.json`; remove an entry (or ask for a revision) to reject it.

#### Intended (needs your approval)

- **`nowplaying-remaining`** the “Moderation” section — Text changed from “4:10” to “–3:08” _(800)_
  - Reason: The new Track time setting set to Remaining: Now Playing shows the time left in the track (–3:08) in place of its total length (4:10). Prod has no such setting, so it still shows 4:10.
  - key: `#screen-nowplaying > div:nth-of-type(1) > div:nth-of-type(2) > div > span::content::textContent`

  ![prod | dev | diff](https://github.com/srcurran/MacThing/blob/claude/time-remaining-settings-7c07fb/.ohsee/evidence/nowplaying-remaining-800-3.png?raw=true)


#### Unchanged pages

- `nowplaying` — ![dev](https://github.com/srcurran/MacThing/blob/claude/time-remaining-settings-7c07fb/.ohsee/evidence/nowplaying-800-dev.png?raw=true)
- `nowplaying-light` — ![dev](https://github.com/srcurran/MacThing/blob/claude/time-remaining-settings-7c07fb/.ohsee/evidence/nowplaying-light-800-dev.png?raw=true)
- `nowplaying-long-title` — ![dev](https://github.com/srcurran/MacThing/blob/claude/time-remaining-settings-7c07fb/.ohsee/evidence/nowplaying-long-title-800-dev.png?raw=true)
- `idle` — ![dev](https://github.com/srcurran/MacThing/blob/claude/time-remaining-settings-7c07fb/.ohsee/evidence/idle-800-dev.png?raw=true)
- `weather` — ![dev](https://github.com/srcurran/MacThing/blob/claude/time-remaining-settings-7c07fb/.ohsee/evidence/weather-800-dev.png?raw=true)
- `weather-today` — ![dev](https://github.com/srcurran/MacThing/blob/claude/time-remaining-settings-7c07fb/.ohsee/evidence/weather-today-800-dev.png?raw=true)
- `weather-week` — ![dev](https://github.com/srcurran/MacThing/blob/claude/time-remaining-settings-7c07fb/.ohsee/evidence/weather-week-800-dev.png?raw=true)
- `calendar` — ![dev](https://github.com/srcurran/MacThing/blob/claude/time-remaining-settings-7c07fb/.ohsee/evidence/calendar-800-dev.png?raw=true)
- `calendar-month` — ![dev](https://github.com/srcurran/MacThing/blob/claude/time-remaining-settings-7c07fb/.ohsee/evidence/calendar-month-800-dev.png?raw=true)
- `clock` — ![dev](https://github.com/srcurran/MacThing/blob/claude/time-remaining-settings-7c07fb/.ohsee/evidence/clock-800-dev.png?raw=true)
- `settings` — ![dev](https://github.com/srcurran/MacThing/blob/claude/time-remaining-settings-7c07fb/.ohsee/evidence/settings-800-dev.png?raw=true)

<sub>Report `3b06c853-6aa1-46f3-b177-2531418c4ef8` · open locally with `npx ohsee-qa open 3b06c853-6aa1-46f3-b177-2531418c4ef8`</sub>
