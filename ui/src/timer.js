import { reactive, computed, ref } from 'vue';
import { state, CT } from './state.js';
import { meetingsOnDeck, OVERRUN_MS } from './meeting-timers.js';

// The timers on the clock screen, as cards in a row (ClockScreen.vue, TimerDeck.vue). Any number
// run at once: each preset you tap starts another. Beside them, a card for each meeting going on
// (counting to its end, then on past it while nothing else is counting: see meeting-timers.js),
// one for the next meeting today (counting to its start), and, always, one that starts the last
// length used again (30 minutes until you've used one).
// Each timer keeps its end time on the Mac's clock rather than counting seconds, so it stays right
// while another screen is up or the backlight is off, and they're kept across page reloads.
export const PRESETS = [5, 10, 15, 30, 45, 60]; // minutes
const STORE = 'ct-timers', LAST_STORE = 'ct-timer-last';
const DEFAULT_MINUTES = 30;

function load(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value == null ? fallback : value;
  } catch (e) { return fallback; }
}
const validTimer = t => t && typeof t.id === 'string' && t.minutes > 0 && /^(running|paused|done)$/.test(t.status);
/** Timers you've started, in the order you started them: { id, minutes, status, endsAt, left }.
 *  status: running | paused | done. left is the time left when it was paused. */
export const timers = reactive([].concat(load(STORE, [])).filter(validTimer));
const lastMinutes = ref(PRESETS.includes(load(LAST_STORE, 0)) ? load(LAST_STORE, 0) : DEFAULT_MINUTES);
function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify(timers));
    localStorage.setItem(LAST_STORE, JSON.stringify(lastMinutes.value));
  } catch (e) {}
}
/** The card you're on while the timer's up (ClockScreen.vue keeps this): it doesn't run its
 *  course and go by itself, however long it's been over, until you move off it. */
export const heldCard = ref(null);
/** The timer is up on the clock screen (ClockScreen.vue keeps this). */
export const timerOnScreen = ref(false);
/** Something on the timer wants watching: a timer running, paused or just finished, or the timer
 *  up on screen (a meeting's countdown, say), so smart switching and When idle leave it be. */
export const timerBusy = computed(() => timers.length > 0 || timerOnScreen.value);

// From 90 minutes up, a time reads in whole hours, rounded up: 21 hr for 20:37:28. Under that
// it's minutes and seconds, 89:59.
const HOURS_FROM_MS = 90 * 60000;
/** 35:23 — whole seconds, rounded down; from 90 minutes, "21 hr". */
export function timerText(ms) {
  if (ms >= HOURS_FROM_MS) return Math.ceil(ms / 3600000) + ' hr';
  const s = Math.floor(Math.max(0, ms) / 1000);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
/** A length in whole minutes, as the meeting alert offers it: "30 min", or from 90 minutes "21 hr". */
export function minutesText(minutes) {
  return minutes * 60000 >= HOURS_FROM_MS ? Math.ceil(minutes / 60) + ' hr' : minutes + ' min';
}
// Counting down, it drops a second straight away (5:00 → 4:59) so you can see it going, and reads
// 0:00 through its last second.
const countdownText = ms => timerText(Math.max(0, Math.ceil(ms / 1000) * 1000 - 1000));
const lengthLabel = minutes => (minutes === 60 ? '1 hour timer' : minutes + ' minute timer');

const keyOf = e => (e.calendarId || '') + '|' + e.start + '|' + (e.title || '');
/** The card for a meeting going on: its id, for the meeting alert to bring it up. */
export const meetingCardId = e => 'end|' + keyOf(e);
const timed = computed(() => (state.calendar.status === 'ok' ? state.calendar.events.filter(e => !e.allDay) : []));
// Meeting cards you've removed (swiped up, Remove), each until the card would have gone by
// itself: card id → when. Kept across page reloads.
const HIDDEN_STORE = 'ct-timer-hidden';
const hidden = reactive(load(HIDDEN_STORE, {}));
const shown = (id, until) => !(hidden[id] >= until);
/** A timer of yours is counting down. */
const timerRunning = computed(() => timers.some(t => t.status === 'running'));
/** The meetings with a card: those going on now, and one just over (see meeting-timers.js). */
const meetings = computed(() => meetingsOnDeck(timed.value, state.now, timerRunning.value, (e, until) => shown(meetingCardId(e), until)));
/** The next timed event still to start today, or null. */
const nextMeeting = computed(() => {
  const today = CT.dayNumber(state.now);
  const later = timed.value.filter(e => e.start > state.now && CT.dayNumber(e.start) === today);
  return later.length ? later.reduce((a, b) => (b.start < a.start ? b : a)) : null;
});
// Counting to the next meeting's start, the dial's full turn is the time there was when its card
// first came up (so it empties as the meeting nears), an hour at least.
const nextSeen = {};

function timerCard(t) {
  const now = state.now, total = t.minutes * 60000;
  const remaining = t.status === 'running' ? Math.max(0, t.endsAt - now) : t.status === 'paused' ? t.left : 0;
  const name = lengthLabel(t.minutes);
  return {
    id: t.id, kind: 'timer', status: t.status, remaining, total,
    // A paused one says so with the pause badge on its dial, so the label is only its name.
    label: t.status === 'done' ? "Time's up" : name,
    // Once the time is up it counts on past it, 1:23+, until it's put away.
    title: t.status === 'done' ? timerText(now - t.endsAt) + '+' : t.status === 'paused' ? countdownText(t.left) : countdownText(remaining)
  };
}
/** Every card, left to right: your timers (newest first), the meetings, then the last length used.
 *  Timers go first so a new one's card goes in right by the presets it grows out of, and doesn't
 *  fly across a meeting's card to get to its place. */
export const cards = computed(() => {
  const now = state.now, list = timers.map(timerCard);
  meetings.value.going.forEach(e => list.push({
    id: meetingCardId(e), kind: 'meeting', status: 'running', remaining: e.end - now, total: e.end - e.start,
    until: e.end + OVERRUN_MS, label: e.title || 'Meeting ends in', title: countdownText(e.end - now)
  }));
  // Just over, it counts on past its end, 1:23+, as a timer of yours does. The one you're on
  // stays, even once it would have gone (another countdown started, or ten minutes passed).
  const over = meetings.value.over.slice(), held = heldCard.value;
  if (held && held.indexOf('end|') === 0 && !list.some(c => c.id === held) && !over.some(e => meetingCardId(e) === held)) {
    const e = timed.value.find(e => meetingCardId(e) === held && e.end <= now);
    if (e) over.push(e);
  }
  over.forEach(e => list.push({
    id: meetingCardId(e), kind: 'meeting', status: 'done', remaining: 0, total: e.end - e.start,
    until: e.end + OVERRUN_MS, label: e.title || "Time's up", title: timerText(now - e.end) + '+'
  }));
  const next = nextMeeting.value;
  if (next && shown('start|' + keyOf(next), next.start)) {
    const id = 'start|' + keyOf(next);
    nextSeen[id] = nextSeen[id] || now;
    list.push({
      id, kind: 'meeting', status: 'running', remaining: next.start - now, total: Math.max(3600000, next.start - nextSeen[id]), until: next.start,
      label: 'Next meeting in', title: countdownText(next.start - now)
    });
  }
  const minutes = lastMinutes.value;
  list.push({ id: 'last', kind: 'last', status: 'set', remaining: minutes * 60000, total: minutes * 60000,
    label: lengthLabel(minutes), title: timerText(minutes * 60000) });
  return list;
});

// Meeting countdowns you asked for (the meeting alert's Queue timer or Show timer): card id → the
// meeting's end. Smart switching brings these up before they end, as it does your own timers.
// Kept across page reloads.
const ASKED_STORE = 'ct-timer-asked';
const asked = reactive(load(ASKED_STORE, {}));
function saveAsked() {
  Object.keys(asked).forEach(id => { if (asked[id] < state.now) delete asked[id]; });
  try { localStorage.setItem(ASKED_STORE, JSON.stringify(asked)); } catch (e) {}
}
/** A meeting's countdown (to its end) was asked for, or (with on false) no longer is. */
export function askForMeeting(e, on = true) {
  if (on) asked[meetingCardId(e)] = e.end;
  else delete asked[meetingCardId(e)];
  saveAsked();
}
/** The countdowns you started that are running, { id, endsAt }: your timers, and the meeting
 *  countdowns you asked for while their card is up. */
export function startedCountdowns() {
  const list = timers.filter(t => t.status === 'running').map(t => ({ id: t.id, endsAt: t.endsAt }));
  cards.value.forEach(c => { if (c.kind === 'meeting' && c.status === 'running' && asked[c.id]) list.push({ id: c.id, endsAt: state.now + c.remaining }); });
  return list;
}

/** Starts a new timer of that many minutes, ahead of any already going, so its card goes in by
 *  the presets and the deck only has to move one step to it. Returns its card's id. */
export function startTimer(minutes) {
  state.now = CT.now();
  const id = 't' + state.now.toString(36) + Math.floor(Math.random() * 1e4).toString(36);
  timers.unshift({ id, minutes, status: 'running', endsAt: endOnHalfSecond(state.now + minutes * 60000), left: 0 });
  lastMinutes.value = minutes;
  save();
  return id;
}
/** The knob on a timer: pause it, start it again, or put a finished one away. */
export function toggleTimer(id) {
  const t = timers.find(t => t.id === id);
  if (!t) return;
  state.now = CT.now();
  if (t.status === 'running') {
    t.left = Math.max(0, t.endsAt - state.now);
    t.status = 'paused';
  } else if (t.status === 'paused') {
    t.endsAt = endOnHalfSecond(state.now + t.left);
    t.status = 'running';
  } else return removeTimer(id);
  save();
}
/** Reset (the back button, or the corner's "reset"): the same timer back to its whole length,
 *  counting down again. */
export function resetTimer(id) {
  const t = timers.find(t => t.id === id);
  if (!t) return;
  state.now = CT.now();
  t.status = 'running';
  t.endsAt = endOnHalfSecond(state.now + t.minutes * 60000);
  t.left = 0;
  save();
}
export function removeTimer(id) {
  const i = timers.findIndex(t => t.id === id);
  if (i >= 0) timers.splice(i, 1);
  save();
}
/** A card can be swiped aside and removed: not the last length used (there's always one to
 *  start), and not a meeting that's over, which stays while you're on it and goes as you move
 *  off it. Those give a little and slide back. */
export const removable = c => !!c && c.kind !== 'last' && !(c.kind === 'meeting' && c.status === 'done');
/** Removes a card (swiped up, Remove): a timer is put away, a meeting's countdown hidden until
 *  it would have ended. The last length used always stays. */
export function removeCard(card) {
  if (removable(card)) putAwayCard(card);
}
/** Puts a card away, whether or not it's one you can remove: a timer of yours goes, a meeting's
 *  countdown is hidden until it would have gone by itself. Moving off a finished card does this
 *  (ClockScreen.vue). */
export function putAwayCard(card) {
  if (card.kind === 'timer') return removeTimer(card.id);
  if (card.kind !== 'meeting') return;
  hidden[card.id] = card.until;
  Object.keys(hidden).forEach(id => { if (hidden[id] < state.now) delete hidden[id]; });
  try { localStorage.setItem(HIDDEN_STORE, JSON.stringify(hidden)); } catch (e) {}
}
/** The card was a countdown that has run its course and gone by itself: a meeting that's over
 *  (counted on past its end, or gave way to another countdown), or a timer of yours that counted
 *  on past its end as long as it does. Not one you removed. */
export function cardRanOut(id) {
  if (expired.has(id)) return true;
  if (id.indexOf('end|') !== 0 || hidden[id] > state.now) return false;
  return timed.value.some(e => meetingCardId(e) === id && e.end <= state.now);
}
const expired = new Set(); // timers of yours that put themselves away
/** Puts away every timer that's finished (leaving the timer does this). */
export function removeDoneTimers() {
  timers.filter(t => t.status === 'done').forEach(t => removeTimer(t.id));
}
// The display only redraws on the shared tick, just after each of the Mac's whole seconds. If the
// timer's own seconds rolled over near that moment, the tick's jitter would decide which side it
// read — some seconds would show twice and others not at all. So the end is pulled back (never
// forward, so it still reads 4:59 the moment it starts) to half a second off the tick.
function endOnHalfSecond(ms) {
  return ms - ((ms - 505) % 1000 + 1000) % 1000;
}
CT.onSecond(now => {
  let changed = false;
  timers.slice().forEach(t => {
    if (t.status === 'running' && now >= t.endsAt) { t.status = 'done'; t.left = 0; changed = true; }
    if (t.status === 'done' && now - t.endsAt >= OVERRUN_MS && t.id !== heldCard.value) { expired.add(t.id); removeTimer(t.id); changed = true; }
  });
  if (changed) save();
});
