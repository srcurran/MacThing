import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toState } from '../bridge/widgets/codex-usage.js';

const HOUR = 3600000;
const T0 = Date.UTC(2026, 11, 27, 12);
const win = (usedPercent, windowDurationMins, left) => ({ usedPercent, windowDurationMins, resetsAt: (T0 + left) / 1000 });

test('a plan with both limits reads session and week, whichever comes first', () => {
  const session = win(28, 300, 2 * HOUR), week = win(42, 10080, 50 * HOUR);
  const expected = { status: 'ok', session: { percent: 28, resetsAt: T0 + 2 * HOUR }, week: { percent: 42, resetsAt: T0 + 50 * HOUR }, updatedAt: T0 };
  assert.deepEqual(toState({ primary: session, secondary: week }, T0), expected);
  assert.deepEqual(toState({ primary: week, secondary: session }, T0), expected);
});

test('a plan with only a weekly limit has no session', () => {
  const state = toState({ primary: win(42, 10080, 50 * HOUR), secondary: null }, T0);
  assert.deepEqual(state, { status: 'ok', session: null, week: { percent: 42, resetsAt: T0 + 50 * HOUR }, updatedAt: T0 });
});

test('a lone week that has not started has no reset time', () => {
  assert.deepEqual(toState({ primary: win(0, 10080, 168 * HOUR), secondary: null }, T0).week, { percent: 0, resetsAt: null });
});

test('a lone window that is not the week is not passed off as one', () => {
  assert.throws(() => toState({ primary: win(10, 300, HOUR), secondary: null }, T0), /no weekly limit/);
});
