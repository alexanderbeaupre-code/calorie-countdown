import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanEstimate, wildTotal } from '../src/core/wild.ts';

test('cleanEstimate keeps named items and fixes the range', () => {
  const e = cleanEstimate({ items: [{ label: ' Ribeye ', kcal: 900.4 }, { label: '', kcal: 50 }, { label: 'Beer', kcal: -3 }, { label: 'Fries', kcal: 450 }], low: 0, high: 10 });
  assert.ok(e);
  assert.deepEqual(e.items, [{ label: 'Ribeye', kcal: 900 }, { label: 'Fries', kcal: 450 }]);
  assert.equal(wildTotal(e.items), 1350);
  assert.ok(e.low <= 1350 && e.high >= 1350);
});

test('cleanEstimate rejects junk and caps sizes', () => {
  assert.equal(cleanEstimate(null), null);
  assert.equal(cleanEstimate({ items: [] }), null);
  const e = cleanEstimate({ items: Array.from({ length: 40 }, () => ({ label: 'Shot', kcal: 99999 })) });
  assert.ok(e);
  assert.equal(e.items.length, 30);
  assert.equal(e.items[0].kcal, 5000);
});

test('missed days: the empty run before today, only if you were tracking', async () => {
  const { missedDays } = await import('../src/core/wild.ts');
  const { addDays } = await import('../src/core/clock.ts');
  const f = { entries: [{ kind: 'food' }] };
  const days = { '2026-12-05': f, '2026-12-08': { entries: [{ kind: 'exercise' }] }, '2026-12-11': f };
  assert.deepEqual(missedDays(days, '2026-12-11', null, addDays), ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10']);
  assert.deepEqual(missedDays(days, '2026-12-11', '2026-12-10', addDays), []);
  assert.deepEqual(missedDays({ '2026-12-10': f }, '2026-12-11', null, addDays), []);
  assert.deepEqual(missedDays({ '2026-12-09': { entries: [], status: 'fast' } }, '2026-12-11', null, addDays), ['2026-12-10']);
  assert.deepEqual(missedDays({}, '2026-12-11', null, addDays), []);
});

test('multi-day estimates keep each line on a valid day', async () => {
  const { cleanEstimate } = await import('../src/core/wild.ts');
  const e = cleanEstimate({ items: [{ label: 'A', kcal: 100, day: 2 }, { label: 'B', kcal: 100, day: 9 }, { label: 'C', kcal: 100 }], low: 0, high: 0, note: '' }, 3)!;
  assert.deepEqual(e.items.map((x) => x.day), [2, 2, 0]);
});
