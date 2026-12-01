### Ohsee visual check: `screens`

🟡 **5 intended change(s) awaiting your approval.** Accepted by the agent in `ohsee.accepted.json`; remove an entry (or ask for a revision) to reject it.

#### Intended (needs your approval)

- **`nowplaying-remaining`** the “Moderation” section — Text changed from “4:10” to “–3:08” _(800)_
  - Reason: The new Track time setting set to Remaining: Now Playing shows the time left in the track (–3:08) in place of its total length (4:10). Prod has no such setting, so it still shows 4:10.
  - key: `#screen-nowplaying > div:nth-of-type(1) > div:nth-of-type(2) > div > span::content::textContent`

  ![prod | dev | diff](https://github.com/srcurran/MacThing/blob/claude/time-remaining-settings-7c07fb/.ohsee/evidence/nowplaying-remaining-800-3.png?raw=true)

- **`settings`** the “Settings” section — Added element containing “Track time”, “Total” _(800)_
  - Reason: The new Track time row (Total / Remaining) goes in under Album art background, moving the rows below it down one. With six rows the list is full, so More settings on Mac loses the gap above it, as SettingsScreen.vue intends once the list fills.
  - key: `#screen-settings > div:nth-of-type(2) > div > div > div:nth-of-type(3)::structural::element`

  ![prod | dev | diff](https://github.com/srcurran/MacThing/blob/claude/time-remaining-settings-7c07fb/.ohsee/evidence/settings-800-12.png?raw=true)

- **`settings`** the “Settings” section — Text changed from “Off” to “Total” _(800)_
  - Reason: The new Track time row (Total / Remaining) goes in under Album art background, moving the rows below it down one. With six rows the list is full, so More settings on Mac loses the gap above it, as SettingsScreen.vue intends once the list fills.
  - key: `#screen-settings > div:nth-of-type(2) > div > div > div:nth-of-type(3) > span:nth-of-type(2) > span::content::textContent`

  ![prod | dev | diff](https://github.com/srcurran/MacThing/blob/claude/time-remaining-settings-7c07fb/.ohsee/evidence/settings-800-13.png?raw=true)

- **`settings`** the “Settings” section — margin-top changed from 64px to 0px _(800)_
  - Reason: The new Track time row (Total / Remaining) goes in under Album art background, moving the rows below it down one. With six rows the list is full, so More settings on Mac loses the gap above it, as SettingsScreen.vue intends once the list fills.
  - key: `#screen-settings > div:nth-of-type(2) > div > div > div:nth-of-type(5)::spacing::margin-top`

  ![prod | dev | diff](https://github.com/srcurran/MacThing/blob/claude/time-remaining-settings-7c07fb/.ohsee/evidence/settings-800-14.png?raw=true)

- **`settings`** the “Settings” section — Added element _(800)_
  - Reason: The new Track time row (Total / Remaining) goes in under Album art background, moving the rows below it down one. With six rows the list is full, so More settings on Mac loses the gap above it, as SettingsScreen.vue intends once the list fills.
  - key: `#screen-settings > div:nth-of-type(2) > div > div > div:nth-of-type(6) > span:nth-of-type(2)::structural::element`

  ![prod | dev | diff](https://github.com/srcurran/MacThing/blob/claude/time-remaining-settings-7c07fb/.ohsee/evidence/settings-800-15.png?raw=true)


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

<sub>Report `32feeda5-1149-4612-9852-e4da44f6e63a` · open locally with `npx ohsee-qa open 32feeda5-1149-4612-9852-e4da44f6e63a`</sub>
