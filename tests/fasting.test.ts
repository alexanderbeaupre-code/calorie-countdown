import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fastBrokenOn, fastingNow, fastLabel } from '../src/core/fasting.ts';

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const food = (id: string, t: number) => ({ id, kind: 'food' as const, kcal: 300, label: 'x', at: t });

test('fast runs from last food of the previous day to the first food of the day', () => {
  const days = {
    '2026-12-09': { entries: [food('a', at(9, 8)), food('b', at(9, 19, 30))] },
    '2026-12-10': { entries: [food('c', at(10, 12)), food('d', at(10, 11, 30)), { id: 'r', kind: 'exercise' as const, kcal: 100, label: 'run', at: at(10, 6) }] },
  };
  assert.equal(fastBrokenOn(days, '2026-12-10'), 16 * 3_600_000);
  assert.equal(fastBrokenOn(days, '2026-12-09'), null);
  assert.equal(fastLabel(16 * 3_600_000), '16h 00m');
});

test('a fast across an empty day belongs to the day it is broken', () => {
  const days = { '2026-12-08': { entries: [food('a', at(8, 20))] }, '2026-12-10': { entries: [food('b', at(10, 12))] } };
  assert.equal(fastBrokenOn(days, '2026-12-10'), 40 * 3_600_000);
  assert.equal(fastBrokenOn(days, '2026-12-09'), null);
  assert.equal(fastLabel(50 * 3_600_000), '2d 2h');
});

test('fasting now counts from the last food', () => {
  const days = { '2026-12-10': { entries: [food('a', at(10, 20))] } };
  assert.equal(fastingNow(days, '2026-12-11', at(11, 10, 15)), 14.25 * 3_600_000);
  assert.equal(fastingNow({}, '2026-12-11', at(11, 10)), null);
});
