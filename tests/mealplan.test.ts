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

test('a workout grows the meals still ahead, in proportion to their sizes', async () => {
  const { shareWorkouts } = await import('../src/core/mealplan.ts');
  // at 10:00 breakfast (8:00) is logged; lunch 550, snack 200, dinner 650 are ahead (1400); 280 from a run
  const ms = plan({}).map((m) => (m.key === 'breakfast' ? { ...m, logged: 400 } : m));
  const out = shareWorkouts(ms, 280, 600 * 60_000);
  assert.deepEqual(sizes(out), [400, 660, 240, 780]);
  assert.equal(Math.round(out[1].boost!), 110);
});

test('your own meals join the plan in time order, and skipped meals are not pills', async () => {
  const { mealPlanOf, mealPills, planMealAt } = await import('../src/core/mealplan.ts');
  const plan = mealPlanOf({ mealPlan: { snack: { at: 930, kcal: 0 }, dessert: { at: 1230, kcal: 200 } } }, [{ value: 'dessert', label: 'Dessert' }]);
  assert.deepEqual(mealPills(plan).map((m) => m.key), ['breakfast', 'lunch', 'dinner', 'dessert']);
  assert.deepEqual(mealPills(plan, { snack: 120 }).map((m) => m.key), ['breakfast', 'lunch', 'snack', 'dinner', 'dessert']);
  assert.equal(planMealAt(plan, new Date(2026, 11, 11, 12, 0)), 'lunch');
  assert.equal(planMealAt(plan, new Date(2026, 11, 11, 6, 0)), 'breakfast');
});

test('pill lists keep your order, and start from the defaults plus older extras', async () => {
  const { pillList, movePill } = await import('../src/core/pills.ts');
  assert.deepEqual(pillList(undefined, ['walk', 'run', 'cycle'], ['swim']), ['walk', 'run', 'cycle', 'swim']);
  assert.deepEqual(pillList(['run'], ['walk', 'run', 'cycle'], ['swim']), ['run']);
  assert.deepEqual(pillList([], ['walk']), []);
  assert.deepEqual(movePill(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(movePill(['a', 'b', 'c', 'd'], 3, 0), ['d', 'a', 'b', 'c']);
});

test('a later meal keeps its workout share; waiting counts down to the planned time', async () => {
  const { nextMeal, DEFAULT_PLAN } = await import('../src/core/mealplan.ts');
  const p = { weightLb: 200, goalLb: 180, heightIn: 70, age: 35, sex: 'm' as const, activity: 1.375, deficitTarget: 0, burnOverride: 1800, dayStartHour: 0 };
  const day = (h: number) => new Date(2026, 11, 11, h, 0).getTime();
  const d = { entries: [
    { id: 'b', kind: 'food' as const, kcal: 400, label: 'Eggs', at: day(8), meal: 'breakfast' },
    { id: 'l', kind: 'food' as const, kcal: 550, label: 'Bowl', at: day(12), meal: 'lunch' },
    { id: 'r', kind: 'exercise' as const, kcal: 850, label: 'Run', at: day(13) },
  ] };
  const now = new Date(2026, 11, 11, 14, 0);
  const e = nextMeal(DEFAULT_PLAN, p, d, now);
  // snack 200 and dinner 650 share the 850 run: +200 and +650
  assert.equal(e.next?.key, 'snack');
  assert.equal(Math.round(e.full), 400);
  // only the snack's own share is available now, not dinner's
  assert.equal(Math.round(e.avail), 300); // earned 1,050 by 2 PM − 950 eaten + 850 run − 650 held for dinner
  const w = nextMeal(DEFAULT_PLAN, p, d, now, [], 'snack');
  assert.equal(w.waiting, true);
  assert.equal(w.ready, new Date(2026, 11, 11, 15, 30).getTime());
  assert.ok(w.value > 0);
});

test('simple clock: logging closes a meal, leftovers and workouts grow the next one at its set time', async () => {
  const { mealClock, DEFAULT_PLAN } = await import('../src/core/mealplan.ts');
  const p = { weightLb: 200, goalLb: 180, heightIn: 70, age: 35, sex: 'm' as const, activity: 1.375, deficitTarget: 0, burnOverride: 1800, dayStartHour: 0 };
  const at = (h: number) => new Date(2026, 11, 11, h, 0).getTime();
  // plan 400/550/200/650 at 8:00, 12:30, 15:30, 18:30; ate 300 breakfast, 550 lunch, ran 170
  const d = { entries: [
    { id: 'b', kind: 'food' as const, kcal: 300, label: 'Eggs', at: at(8), meal: 'breakfast' },
    { id: 'l', kind: 'food' as const, kcal: 550, label: 'Bowl', at: at(12), meal: 'lunch' },
    { id: 'r', kind: 'exercise' as const, kcal: 170, label: 'Run', at: at(13) },
  ] };
  const c = mealClock(DEFAULT_PLAN, p, d, new Date(2026, 11, 11, 14, 0));
  assert.equal(c.next?.key, 'snack');
  // default flow: breakfast's 100 leftover goes to the next open meal (snack); the run goes to the bank
  assert.equal(Math.round(c.size), 300);
  assert.equal(c.bank, 170);
  assert.equal(c.due, false);
  assert.ok(c.toGo > 0 && c.toGo < c.size);
  // at 3:30 it's snack time and nothing is left to build
  const s = mealClock(DEFAULT_PLAN, p, d, new Date(2026, 11, 11, 15, 30));
  assert.equal(s.due, true);
  assert.equal(Math.round(s.toGo), 0);
  // logging the snack moves the clock on to dinner
  const e = mealClock(DEFAULT_PLAN, p, { entries: [...d.entries, { id: 's', kind: 'food' as const, kcal: 150, label: 'Apple', at: at(15), meal: 'snack' }] }, new Date(2026, 11, 11, 15, 0));
  assert.equal(e.next?.key, 'dinner');
  // snack eaten at 3:00, before its 3:30 time: dinner starts building at 3:00, so by 3:15 the clock has moved
  const e2 = mealClock(DEFAULT_PLAN, p, { entries: [...d.entries, { id: 's', kind: 'food' as const, kcal: 150, label: 'Apple', at: at(15), meal: 'snack' }] }, new Date(2026, 11, 11, 15, 15));
  assert.ok(e2.frac > 0 && e2.toGo < e2.size);
});

test('reordering meals trades their time slots; a day order only applies to its day', async () => {
  const { mealPlanOf, reorderTimes, planList, DEFAULT_PLAN } = await import('../src/core/mealplan.ts');
  const r = reorderTimes(DEFAULT_PLAN, ['breakfast', 'snack', 'lunch', 'dinner']);
  assert.deepEqual(planList(r).map((m) => m.key), ['breakfast', 'snack', 'lunch', 'dinner']);
  assert.equal(r.snack.at, DEFAULT_PLAN.lunch.at);
  assert.equal(r.snack.kcal, DEFAULT_PLAN.snack.kcal);
  const p = { mealPlan: DEFAULT_PLAN, dayOrder: { day: '2026-12-11', keys: ['snack', 'lunch'] } };
  assert.equal(mealPlanOf(p, [], '2026-12-11').snack.at, DEFAULT_PLAN.lunch.at);
  assert.equal(mealPlanOf(p, [], '2026-12-12').snack.at, DEFAULT_PLAN.snack.at);
  assert.equal(mealPlanOf(p).snack.at, DEFAULT_PLAN.snack.at);
});

test('each meal settles on its own choice: next, spread, or bank (the bank can go below zero)', async () => {
  const { mealClock } = await import('../src/core/mealplan.ts');
  const plan = { breakfast: { at: 480, kcal: 330 }, lunch: { at: 750, kcal: 460 }, snack: { at: 930, kcal: 160 }, dinner: { at: 1110, kcal: 540 } };
  const p = { weightLb: 166, goalLb: 150, heightIn: 67, age: 37, sex: 'm' as const, activity: 1.375, deficitTarget: 0, burnOverride: 2400, dayStartHour: 0 };
  const at = (h: number) => new Date(2026, 11, 11, h, 0).getTime();
  const d = { entries: [
    { id: 'b', kind: 'food' as const, kcal: 130, label: 'b', at: at(8), meal: 'breakfast' },
    { id: 'r', kind: 'exercise' as const, kcal: 300, label: 'run', at: at(10) },
    { id: 'l', kind: 'food' as const, kcal: 760, label: 'l', at: at(12), meal: 'lunch' },
  ] };
  const now = new Date(2026, 11, 11, 14, 0);
  const day = '2026-12-11';
  // defaults: breakfast 200 under → next (lunch, even though it's logged: 460 + 200 = 660); lunch then 100 over
  // → spread over snack + dinner by size; run → bank
  const c = mealClock(plan as never, p, d, now);
  const b = c.meals.find((m) => m.key === 'breakfast')!;
  assert.equal(b.how, 'next');
  assert.equal(Math.round(b.diff), 200);
  const l = c.meals.find((m) => m.key === 'lunch')!;
  assert.equal(l.how, 'spread');
  assert.equal(Math.round(l.diff), -100);
  // snack 160 − 100 × 160/700 ≈ 137, dinner 540 − 77 ≈ 463
  assert.equal(Math.round(c.size), 137);
  assert.equal(Math.round(c.meals.find((m) => m.key === 'dinner')!.kcal), 463);
  assert.equal(c.bank, 300);
  // tap Bank on lunch's overage: paid from the run, meals stay
  const c2 = mealClock(plan as never, p, d, now, { use: { day, items: { lunch: 'bank' } } });
  assert.equal(c2.bank, 200);
  assert.equal(Math.round(c2.size), 160);
  assert.equal(Math.round(c2.meals.find((m) => m.key === 'dinner')!.kcal), 540);
  // the run (before lunch was eaten) sent to Next lands on lunch: 960, so lunch comes in 200 under
  const c3 = mealClock(plan as never, p, d, now, { use: { day, items: { lunch: 'bank', r: 'next' } } });
  assert.equal(Math.round(c3.meals.find((m) => m.key === 'lunch')!.diff), 200);
  assert.equal(c3.bank, 200);
  // a workout after lunch was eaten skips it
  const d2 = { entries: [...d.entries.filter((e) => e.id !== 'r'), { id: 'r', kind: 'exercise' as const, kcal: 300, label: 'run', at: at(13) }] };
  const c4 = mealClock(plan as never, p, d2, now, { use: { day, items: { lunch: 'bank', r: 'next' } } });
  assert.equal(Math.round(c4.size), 460);
  assert.equal(c4.bank, -100);
  // another day's choices do nothing
  assert.equal(mealClock(plan as never, p, d, now, { use: { day: '2026-12-10', items: { lunch: 'bank' } } }).bank, 300);
  // Settings defaults apply
  assert.equal(mealClock(plan as never, p, d, now, { flow: { under: 'bank', over: 'bank', move: 'bank' } }).bank, 200);
});

test('nothing skips on its own; a skipped meal follows its row like a leftover', async () => {
  const { mealClock } = await import('../src/core/mealplan.ts');
  const plan = { breakfast: { at: 480, kcal: 300 }, lunch: { at: 750, kcal: 500 }, snack: { at: 930, kcal: 200 }, dinner: { at: 1110, kcal: 600 } };
  const p = { weightLb: 166, goalLb: 150, heightIn: 67, age: 37, sex: 'm' as const, activity: 1.375, deficitTarget: 0, burnOverride: 1600, dayStartHour: 0 };
  const d = { entries: [{ id: 'b', kind: 'food' as const, kcal: 300, label: 'b', at: new Date(2026, 11, 11, 8).getTime(), meal: 'breakfast' }] };
  const now = new Date(2026, 11, 11, 16, 0); // snack time has come; lunch never logged
  const c = mealClock(plan as never, p, d, now);
  assert.deepEqual(c.pending.map((m) => m.key), ['lunch']);
  assert.equal(c.next?.key, 'snack');
  assert.equal(Math.round(c.size), 200); // lunch's 500 is held for lunch
  const skipped = { day: '2026-12-11', items: [{ key: 'lunch', how: 'next' as const }] };
  const sk = (how: 'spread' | 'next' | 'bank') => mealClock(plan as never, p, d, now, { skipped, use: { day: '2026-12-11', items: { lunch: how } } });
  assert.equal(Math.round(sk('next').size), 700);
  // spread by size: 500 × 200/800 = 125 to snack, 375 to dinner
  assert.equal(Math.round(sk('spread').size), 325);
  assert.equal(Math.round(sk('spread').meals.find((m) => m.key === 'dinner')!.kcal), 975);
  assert.equal(sk('bank').bank, 500);
  assert.equal(sk('bank').pending.length, 0);
  // a skip set on another day does nothing
  assert.equal(mealClock(plan as never, p, d, now, { skipped: { day: '2026-12-10', items: [{ key: 'lunch', how: 'bank' }] } }).pending.length, 1);
});

test('food logged ahead of time sets its meal size without counting as eaten', async () => {
  const { mealClock } = await import('../src/core/mealplan.ts');
  const { eaten } = await import('../src/core/clock.ts');
  const plan = { breakfast: { at: 480, kcal: 300 }, lunch: { at: 750, kcal: 500 }, snack: { at: 930, kcal: 200 }, dinner: { at: 1110, kcal: 600 } };
  const p = { weightLb: 166, goalLb: 150, heightIn: 67, age: 37, sex: 'm' as const, activity: 1.375, deficitTarget: 0, burnOverride: 1600, dayStartHour: 0 };
  const at = (h: number) => new Date(2026, 11, 11, h).getTime();
  const d = {
    entries: [{ id: 'b', kind: 'food' as const, kcal: 300, label: 'b', at: at(8), meal: 'breakfast' }],
    planned: [{ id: 'p', kind: 'food' as const, kcal: 800, label: 'Steak', at: at(18), meal: 'dinner', planned: true }],
  };
  const c = mealClock(plan as never, p, d, new Date(2026, 11, 11, 10, 0), { skipped: null, use: null });
  assert.equal(eaten(d), 300);
  assert.equal(Math.round(c.meals.find((m) => m.key === 'dinner')!.kcal), 800);
  // the 200 extra comes out of lunch and snack by size: 500 → 357, 200 → 143
  assert.equal(Math.round(c.size), 357);
  assert.equal(Math.round(c.meals.find((m) => m.key === 'snack')!.kcal), 143);
});

test('Next rolls an overage forward past a meal it empties; day meals have no size', async () => {
  const { mealClock, mealPlanOf, mealPills } = await import('../src/core/mealplan.ts');
  const plan = { breakfast: { at: 480, kcal: 330 }, lunch: { at: 750, kcal: 460 }, snack: { at: 960, kcal: 160 }, dinner: { at: 1110, kcal: 540 } };
  const p = { weightLb: 166, goalLb: 150, heightIn: 67, age: 37, sex: 'm' as const, activity: 1.375, deficitTarget: 0, burnOverride: 2400, dayStartHour: 0 };
  const at = (h: number) => new Date(2026, 11, 12, h, 0).getTime();
  const d = { entries: [
    { id: 'b', kind: 'food' as const, kcal: 330, label: 'b', at: at(8), meal: 'breakfast' },
    { id: 'l', kind: 'food' as const, kcal: 900, label: 'l', at: at(12), meal: 'lunch' },
  ] };
  const c = mealClock(plan as never, p, d, new Date(2026, 11, 12, 13, 0), { use: { day: '2026-12-12', items: { lunch: 'next' } } });
  const lunch = c.meals.find((m) => m.key === 'lunch')!;
  assert.deepEqual(lunch.emptied, ['snack']);
  // 440 over: snack's 160, then 280 from dinner; the clock skips the empty snack
  assert.equal(c.next?.key, 'dinner');
  assert.equal(Math.round(c.size), 260);
  assert.equal(c.bank, 0);
  // a meal added for one day shows as a pill with no planned size
  const dp = mealPlanOf({ mealPlan: plan, dayMeals: { day: '2026-12-12', items: [{ key: 'late-snack', label: 'Late snack', at: 1320 }] } }, [], '2026-12-12');
  assert.equal(dp['late-snack'].kcal, 0);
  assert.ok(mealPills(dp).some((m) => m.key === 'late-snack'));
  assert.ok(!mealPills(dp, {}, ['snack']).some((m) => m.key === 'snack'));
  assert.ok(!mealPlanOf({ mealPlan: plan, dayMeals: { day: '2026-12-11', items: [{ key: 'x', label: 'X', at: 1 }] } }, [], '2026-12-12').x);
});

test('the overflow default settles an overage bigger than the next meal', async () => {
  const { mealClock } = await import('../src/core/mealplan.ts');
  const plan = { breakfast: { at: 480, kcal: 330 }, lunch: { at: 750, kcal: 460 }, snack: { at: 960, kcal: 160 }, dinner: { at: 1110, kcal: 540 } };
  const p = { weightLb: 166, goalLb: 150, heightIn: 67, age: 37, sex: 'm' as const, activity: 1.375, deficitTarget: 0, burnOverride: 2400, dayStartHour: 0 };
  const at = (h: number) => new Date(2026, 11, 12, h, 0).getTime();
  const d = { entries: [
    { id: 'b', kind: 'food' as const, kcal: 330, label: 'b', at: at(8), meal: 'breakfast' },
    { id: 'l', kind: 'food' as const, kcal: 900, label: 'l', at: at(12), meal: 'lunch' },
  ] };
  const now = new Date(2026, 11, 12, 13, 0);
  const flow = (overflow: 'ask' | 'bank' | 'spread') => ({ under: 'next' as const, over: 'next' as const, move: 'bank' as const, overflow });
  const ask = mealClock(plan as never, p, d, now, { flow: flow('ask'), use: null });
  assert.deepEqual(ask.meals.find((m) => m.key === 'lunch')!.emptied, ['snack']);
  const bank = mealClock(plan as never, p, d, now, { flow: flow('bank'), use: null });
  assert.equal(bank.meals.find((m) => m.key === 'lunch')!.how, 'bank');
  assert.equal(bank.next?.key, 'snack');
  // a choice made for that meal wins over the default
  const picked = mealClock(plan as never, p, d, now, { flow: flow('bank'), use: { day: '2026-12-12', items: { lunch: 'next' } } });
  assert.equal(picked.next?.key, 'dinner');
});
