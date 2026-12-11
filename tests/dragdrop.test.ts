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

test('dropping food on another meal moves it there and keeps its time', () => {
  assert.deepEqual(dropEntry(day, 'eggs', 'lunch', 1), { meal: 'lunch' });
});

test('dropping in its own meal, or moving workouts, does nothing', () => {
  assert.equal(dropEntry(day, 'eggs', 'breakfast', 0), null);
  assert.equal(dropEntry(day, 'run', 'lunch', 0), null);
  assert.equal(dropEntry(day, 'eggs', 'exercise', 0), null);
  assert.equal(dropTime(5, 4, 0), 4);
});
