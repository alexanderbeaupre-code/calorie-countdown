import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settleClosed, type PlannedMeal } from '../src/core/mealplan.ts';

const meal = (key: PlannedMeal['key'], at: number, kcal: number, logged = 0, closed = false): PlannedMeal =>
  ({ key, label: key, at, kcal, planned: kcal, t: at * 60_000, logged, closed });
const plan = (closed: Record<string, number>) => [
  meal('breakfast', 480, 400, closed.breakfast ?? 0, 'breakfast' in closed),
  meal('lunch', 750, 550, closed.lunch ?? 0, 'lunch' in closed),
  meal('snack', 930, 200, closed.snack ?? 0, 'snack' in closed),
  meal('dinner', 1110, 650, closed.dinner ?? 0, 'dinner' in closed),
];
const sizes = (ms: PlannedMeal[]) => ms.map((m) => Math.round(m.kcal));

test('closing a meal under plan moves the leftover to later meals by size', () => {
  // breakfast 400 planned, 250 eaten: 150 spread over 550/200/650 (1400)
  assert.deepEqual(sizes(settleClosed(plan({ breakfast: 250 }))), [250, 609, 221, 720]);
});

test('closing a meal over plan shrinks later meals by size', () => {
  // lunch 550 planned, 830 eaten: 280 over, taken from snack 200 and dinner 650 (850)
  assert.deepEqual(sizes(settleClosed(plan({ lunch: 830 }))), [400, 830, 134, 436]);
});

test('the day total stays the same, and nothing goes below zero', () => {
  const ms = settleClosed(plan({ breakfast: 300, lunch: 700 }));
  assert.equal(Math.round(ms.reduce((a, m) => a + m.kcal, 0)), 1800);
  const big = settleClosed(plan({ breakfast: 3000 }));
  assert.ok(big.every((m) => m.kcal >= 0));
});

test('closing the last meal only settles it', () => {
  assert.deepEqual(sizes(settleClosed(plan({ dinner: 500 }))), [400, 550, 200, 500]);
});

test('after closing breakfast under plan, lunch is ready early at its planned size and grows by its time', async () => {
  const { nextMeal, DEFAULT_PLAN } = await import('../src/core/mealplan.ts');
  const p = { weightLb: 200, goalLb: 180, heightIn: 70, age: 35, sex: 'm' as const, activity: 1.375, deficitTarget: 0, burnOverride: 1800, dayStartHour: 0 };
  const at8 = new Date(2026, 11, 11, 8, 0).getTime();
  const d = { entries: [{ id: 'b', kind: 'food' as const, kcal: 250, label: 'Toast', at: at8, meal: 'breakfast' }] };
  const e = nextMeal(DEFAULT_PLAN, p, d, new Date(2026, 11, 11, 11, 0), ['breakfast']);
  assert.equal(e.next?.key, 'lunch');
  // the planned 550 is affordable before 12:30 (the leftover makes it come sooner), and it grows to 609 by 12:30
  assert.equal(Math.round(e.want), 550);
  assert.equal(Math.round(e.full), 609);
  const readyMin = new Date(e.ready!).getHours() * 60 + new Date(e.ready!).getMinutes();
  assert.ok(readyMin > 480 && readyMin < 750, `ready at ${readyMin}`);
});
