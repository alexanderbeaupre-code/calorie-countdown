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
