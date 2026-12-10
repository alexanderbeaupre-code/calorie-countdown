import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, readCronometer, stableId } from '../src/core/cronometer.ts';

const servings = [
  '"Day","Time","Group","Food Name","Amount","Energy (kcal)","Protein (g)","Carbs (g)","Fat (g)","Vitamin D (IU)","Sodium (mg)","B12 (Cobalamin) (µg)","Category"',
  '"2026-12-09","8:15 AM","Breakfast","Eggs, Scrambled","2.00 large","182.0","12.2","2.0","13.4","80","342","0.9","Eggs"',
  '"2026-12-09","","Snacks","Coca-Cola, Diet","355.00 ml","0.0","0","0","0","","40","","Beverages"',
  '"2026-12-09","6:40 PM","Pre-Workout","Banana","1 medium","105","1.3","27","0.4","","1","",""',
  '"2025-01-02","12:00 PM","Lunch","Rice, ""white""","1 cup","205","4.3","45","0.4","","2","",""',
  '"2025-01-02","12:00 PM","Lunch","Chicken","4 oz","187","35","0","4","","80","",""',
].join('\n');
const exercises = 'Day,Time,Group,Exercise,Minutes,Calories Burned\n2026-12-09,,Uncategorized,"Walking, incline",60,-412.5\n';
const bio = 'Day,Time,Group,Metric,Unit,Amount\n2026-12-09,7:00 AM,Uncategorized,Weight,lbs,162.4\n2025-01-02,,Uncategorized,Weight,kg,80\n2025-01-03,,Uncategorized,Body Fat,%,20\n';

test('parses quoted CSV', () => {
  assert.deepEqual(parseCsv('a,"b, c","d ""e"""\r\n1,2,3\n'), [['a', 'b, c', 'd "e"'], ['1', '2', '3']]);
});

test('reads Cronometer servings, exercises and biometrics', () => {
  const { data, unknown } = readCronometer([
    { name: 'servings.csv', text: servings },
    { name: 'exercises.csv', text: exercises },
    { name: 'biometrics.csv', text: bio },
    { name: 'notes.csv', text: 'Day,Note\n2026-12-09,hi' },
  ], { detailFrom: '2026-01-01' });
  assert.deepEqual(unknown, ['notes.csv']);
  assert.deepEqual(data.counts, { foodDays: 2, servings: 5, workouts: 1, weighIns: 2 });
  assert.deepEqual(data.range, { from: '2025-01-02', to: '2026-12-09' });
  const recent = data.days['2026-12-09'];
  const eggs = recent.entries.find((e) => e.label === 'Eggs, Scrambled, 2.00 large')!;
  assert.equal(eggs.kcal, 182);
  assert.equal(eggs.meal, 'breakfast');
  assert.equal(new Date(eggs.at).getHours(), 8);
  assert.equal(eggs.nutrients!.vitD, 2); // 80 IU → 2 µg
  assert.equal(eggs.nutrients!.b12, 0.9);
  assert.equal(eggs.source, 'cronometer');
  const coke = recent.entries.find((e) => e.label.startsWith('Coca-Cola'))!;
  assert.equal(coke.kcal, 0);
  assert.equal(coke.meal, 'snack');
  assert.deepEqual(data.meals, [{ value: 'pre-workout', label: 'Pre-Workout' }]);
  const walk = recent.entries.find((e) => e.kind === 'exercise')!;
  assert.equal(walk.kcal, 413);
  assert.equal(walk.label, 'Walking, incline, 60 min');
  assert.equal(recent.weightLb, 162.4);
  // Older day: one total per meal, no per-food nutrients
  const old = data.days['2025-01-02'];
  assert.equal(old.entries.length, 1);
  assert.equal(old.entries[0].kcal, 392);
  assert.equal(old.entries[0].label, '2 items from Cronometer');
  assert.equal(old.weightLb, 176.4);
  assert.equal(data.foods.length, 5);
});

test('import ids are stable, so re-importing replaces instead of duplicating', () => {
  const a = readCronometer([{ name: 's.csv', text: servings }]).data;
  const b = readCronometer([{ name: 's.csv', text: servings }]).data;
  assert.deepEqual(a.days['2026-12-09'].entries.map((e) => e.id), b.days['2026-12-09'].entries.map((e) => e.id));
  assert.match(stableId('x'), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(stableId('x'), stableId('y'));
});

test('Daily Nutrition with group rows, labelled by a food file without calories', () => {
  const daily = [
    'Date,Group,Energy (kcal),Protein (g),Carbs (g),Fat (g),Sodium (mg)',
    '2026-12-09,Breakfast,420,30,40,12,500',
    '2026-12-09,Snacks,150,2,30,1,10',
    '2026-12-09,,570,32,70,13,510', // day total row is ignored when group rows exist
    '2026-12-08,,1900,150,180,60,2400', // a day with only a total
  ].join('\n');
  const names = 'Day,Group,Food Name,Amount,Category\n2026-12-09,"Breakfast","Oatmeal","1 cup","Grains"\n2026-12-09,"Breakfast","Eggs","2 large","Eggs"\n2026-12-08,"Dinner","Steak","8 oz","Beef"\n';
  const { data } = readCronometer([{ name: 'dailysummary.csv', text: daily }, { name: 'servings.csv', text: names }]);
  const d9 = data.days['2026-12-09'].entries;
  assert.equal(d9.length, 2);
  const b = d9.find((e) => e.meal === 'breakfast')!;
  assert.equal(b.kcal, 420);
  assert.equal(b.label, 'Oatmeal, Eggs');
  assert.equal(b.nutrients!.protein, 30);
  assert.equal(d9.find((e) => e.meal === 'snack')!.label, 'Snacks (Cronometer)');
  const d8 = data.days['2026-12-08'].entries;
  assert.equal(d8.length, 1);
  assert.equal(d8[0].kcal, 1900);
  assert.equal(d8[0].label, 'Steak');
  assert.equal(data.counts.foodDays, 2);
  assert.equal(data.counts.namesWithoutCalories, undefined);
  // The names-only file alone imports nothing, and says why
  const alone = readCronometer([{ name: 'servings.csv', text: names }]).data;
  assert.equal(alone.counts.servings, 0);
  assert.equal(alone.counts.namesWithoutCalories, 3);
});
