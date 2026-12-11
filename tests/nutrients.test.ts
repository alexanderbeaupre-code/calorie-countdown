import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addNutrients, cleanNutrients, dayNutrition, macroSplit, scaleNutrients, targets } from '../src/core/nutrients.ts';
import { customFood, matchUsed, recordUse } from '../src/core/history.ts';

test('scales per-100 g values to a portion and adds them up', () => {
  const half = scaleNutrients({ protein: 20, iron: 2 }, 50)!;
  assert.deepEqual(half, { protein: 10, iron: 1 });
  assert.deepEqual(addNutrients(half, { protein: 5, vitC: 9 }), { protein: 15, iron: 1, vitC: 9 });
  assert.equal(scaleNutrients(undefined, 50), undefined);
});

test('cleanNutrients drops unknown keys and bad numbers', () => {
  assert.deepEqual(cleanNutrients({ protein: '3.5', junk: 4, iron: -1, fat: 'x' }), { protein: 3.5 });
  assert.equal(cleanNutrients(null), undefined);
});

test('day nutrition reports how many calories carry nutrient data', () => {
  const e = (kcal: number, nutrients?: Record<string, number>) => ({ id: String(kcal), kind: 'food' as const, kcal, label: 'x', at: 0, nutrients });
  const d = dayNutrition([e(300, { protein: 30 }), e(200), { id: 'w', kind: 'exercise', kcal: 100, label: '', at: 0 }]);
  assert.equal(d.foodKcal, 500);
  assert.equal(d.coveredKcal, 300);
  assert.equal(d.totals.protein, 30);
});

test('targets follow sex and age', () => {
  const m = targets({ sex: 'm', age: 37, weightLb: 165 }, 1650);
  const f = targets({ sex: 'f', age: 55, weightLb: 140 }, 1400);
  assert.equal(m.iron, 8);
  assert.equal(f.iron, 8);
  assert.equal(targets({ sex: 'f', age: 30, weightLb: 140 }, 1400).iron, 18);
  assert.equal(m.protein, 60);
  assert.equal(f.calcium, 1200);
  assert.equal(m.satfat, 18);
});

test('macro split by calories', () => {
  const s = macroSplit({ protein: 25, carbs: 25, fat: 0 })!;
  assert.equal(s.protein, 0.5);
  assert.equal(macroSplit({}), null);
});

test('history: most-used first, matched by every word', () => {
  const egg = customFood('Eggs, scrambled', 180);
  const toast = customFood('Toast', 90);
  let h = recordUse([], egg, 1);
  h = recordUse(h, toast, 2);
  h = recordUse(h, egg, 3);
  assert.equal(h.length, 2);
  assert.equal(h.find((x) => x.key === egg.key)!.count, 2);
  assert.deepEqual(matchUsed(h, '').map((x) => x.name), ['Eggs, scrambled', 'Toast']);
  assert.deepEqual(matchUsed(h, 'scram egg').map((x) => x.name), ['Eggs, scrambled']);
  assert.deepEqual(matchUsed(h, 'bagel'), []);
});

test('custom meal categories get unique ids and fall back to a readable label', async () => {
  const { allMeals, mealId, mealLabel, MEALS } = await import('../src/core/clock.ts');
  const custom = [{ value: 'dessert', label: 'Dessert' }];
  assert.equal(mealId('Dessert', [...MEALS, ...custom]), 'dessert-2');
  assert.equal(mealId('Snack', MEALS), 'snack-2');
  assert.equal(mealId('Late night!', MEALS), 'late-night');
  assert.deepEqual(allMeals(custom).map((m) => m.value), ['breakfast', 'lunch', 'snack', 'dinner', 'dessert']);
  assert.equal(mealLabel('dessert', custom), 'Dessert');
  assert.equal(mealLabel('brunch'), 'Brunch');
});

test('history remembers the amount you logged last, and keeps it when a food is logged without one', () => {
  const moz = { key: 'usda-1', name: 'Mozzarella', detail: 'Cheese', kcal100g: 300, portions: [{ label: '1 slice', grams: 28 }, { label: '100 g', grams: 100 }], source: 'usda' as const };
  let h = recordUse([], { ...moz, last: { portion: '1 slice', qty: 1, grams: 17 } }, 1);
  assert.deepEqual(h[0].last, { portion: '1 slice', qty: 1, grams: 17 });
  h = recordUse(h, moz, 2);
  assert.equal(h[0].last?.grams, 17);
  h = recordUse(h, { ...h[0], last: { portion: '1 slice', qty: 2 } }, 3);
  assert.deepEqual(h[0].last, { portion: '1 slice', qty: 2 });
  assert.equal(h[0].count, 3);
});
