import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dropEntry, dropSpot, dropTime } from '../src/core/dragdrop.ts';
import type { Entry } from '../src/core/clock.ts';

const H = 3_600_000;
const food = (id: string, meal: string, at: number): Entry => ({ id, kind: 'food', kcal: 100, label: id, at, meal });
const day: Entry[] = [
  food('eggs', 'breakfast', 8 * H), food('toast', 'breakfast', 8.5 * H),
  food('bowl', 'lunch', 12 * H), food('apple', 'lunch', 12.5 * H),
  { id: 'run', kind: 'exercise', kcal: 300, label: 'Run', at: 10 * H },
];

test('a drop lands on the card under the pointer, at the slot between rows', () => {
  const cards = [{ key: 'breakfast', r: { y: 0, h: 100 } }, { key: 'lunch', r: { y: 110, h: 100 } }];
  const rows = [{ id: 'toast', card: 'breakfast', r: { y: 30, h: 30 } }, { id: 'eggs', card: 'breakfast', r: { y: 60, h: 30 } },
    { id: 'apple', card: 'lunch', r: { y: 140, h: 30 } }, { id: 'bowl', card: 'lunch', r: { y: 170, h: 30 } }];
  assert.deepEqual(dropSpot(160, cards, rows, 'eggs'), { card: 'lunch', index: 1 });
  assert.deepEqual(dropSpot(20, cards, rows, 'eggs'), { card: 'breakfast', index: 0 });
  assert.deepEqual(dropSpot(500, cards, rows, 'eggs'), { card: 'lunch', index: 2 }); // past the end: nearest card
});

test('dropping food on another meal moves it there, between its new neighbours', () => {
  // eggs onto lunch between apple (12:30, newest) and bowl (12:00)
  const p = dropEntry(day, 'eggs', 'lunch', 1);
  assert.deepEqual(p, { at: 12.25 * H, meal: 'lunch' });
  assert.deepEqual(dropEntry(day, 'eggs', 'lunch', 0), { at: 12.5 * H + 60_000, meal: 'lunch' });
});

test('reordering inside a meal changes only the time; dropping in place does nothing', () => {
  assert.deepEqual(dropEntry(day, 'eggs', 'breakfast', 0), { at: 8.5 * H + 60_000 });
  assert.equal(dropEntry(day, 'eggs', 'breakfast', 1), null);
});

test('food and workouts stay in their own kind of card', () => {
  assert.equal(dropEntry(day, 'run', 'lunch', 0), null);
  assert.equal(dropEntry(day, 'eggs', 'exercise', 0), null);
  assert.equal(dropTime(5, 4, 0), 4);
});
