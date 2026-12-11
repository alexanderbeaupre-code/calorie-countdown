import { test } from 'node:test';
import assert from 'node:assert/strict';
import { burnModel, burnSeries } from '../src/core/burn.ts';
import { addDays, type Days, type Profile } from '../src/core/clock.ts';

const p: Profile = { weightLb: 200, goalLb: 180, heightIn: 70, age: 35, sex: 'm', activity: 1.375, deficitTarget: 500, burnOverride: null };
const start = '2026-11-01';
function log(n: number, skipWeigh: number[] = []): Days {
  const days: Days = {};
  for (let i = 0; i < n; i++) {
    days[addDays(start, i)] = { entries: [{ id: String(i), kind: 'food', kcal: 2000, label: 'x', at: 0 }], ...(skipWeigh.includes(i) ? {} : { weightLb: 200 - i * 0.1 }) };
  }
  return days;
}

test('trend weight and the measured burn unlock after two weeks of weighing in and logging', () => {
  assert.equal(burnSeries(log(14), p, addDays(start, 12))[addDays(start, 12)].ready, false); // 13 days
  assert.equal(burnSeries(log(14), p, addDays(start, 13))[addDays(start, 13)].ready, true); // 14 days
});

test('fewer than 10 weigh-ins in the last 14 days keeps it locked', () => {
  const days = log(14, [1, 3, 5, 7, 9]); // 9 weigh-ins
  assert.equal(burnSeries(days, p, addDays(start, 13))[addDays(start, 13)].ready, false);
});

test('once unlocked it stays on, and the model reports progress', () => {
  const days = log(20);
  const m = burnModel(p, days, addDays(start, 30)); // ten days with nothing since
  assert.equal(m.unlocked, true);
  const early = burnModel(p, log(5), addDays(start, 5));
  assert.equal(early.unlocked, false);
  assert.deepEqual(early.progress, { weighed: 5, logged: 5 });
});
