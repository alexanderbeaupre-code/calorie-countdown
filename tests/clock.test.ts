import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, calibrateBurn, checkProfile, dayKey, endOfDayLogged, endOfDayScale, formulaBurn,
  overallClock, todayClock, trendWeights, type Days, type Profile,
} from '../src/core/clock.ts';

const P: Profile = { weightLb: 165, goalLb: 155, heightIn: 67, age: 37, sex: 'm', activity: 1.2, deficitTarget: 300, burnOverride: null };
const food = (kcal: number) => ({ id: String(Math.random()), kind: 'food' as const, kcal, label: '', at: 0 });
const ex = (kcal: number) => ({ id: String(Math.random()), kind: 'exercise' as const, kcal, label: '', at: 0 });

test('formula burn matches Mifflin–St Jeor', () => {
  assert.equal(formulaBurn(P), 1958);
});

test('safety rules', () => {
  assert.equal(checkProfile(P).ok, true);
  assert.equal(checkProfile({ ...P, goalLb: 170 }).ok, false);
  assert.equal(checkProfile({ ...P, deficitTarget: 900 }).ok, false); // > 1%/week
  assert.equal(checkProfile({ ...P, deficitTarget: 500, activity: 1.2, weightLb: 130, heightIn: 60, goalLb: 120 }).ok, false); // man: under 1,200
  // A 5'0" woman: burn about 1,532, so a 500 deficit (about 1,030 a day) is allowed, with a note
  const small = { ...P, sex: 'f' as const, age: 30, heightIn: 60, weightLb: 140, goalLb: 120, activity: 1.2, deficitTarget: 500 };
  const ok = checkProfile(small);
  assert.equal(ok.ok, true);
  assert.ok(ok.ok && ok.note);
  assert.equal(checkProfile({ ...small, deficitTarget: 600 }).ok, false); // would be under 1,000
  assert.equal(checkProfile({ ...small, goalLb: 90 }).ok, false); // goal BMI under 18.5
  assert.equal(checkProfile({ ...P, age: 16 }).ok, false);
});

test('daily clock: midnight starts at target, food adds, exercise subtracts', () => {
  const mid = new Date(2026, 11, 10, 0, 0, 0);
  assert.equal(Math.round(todayClock(P, undefined, mid).value), 300);
  const noon = new Date(2026, 11, 10, 12, 0, 0);
  const t = todayClock(P, { entries: [food(800), ex(100)] }, noon);
  assert.equal(Math.round(t.value), Math.round(300 - 1958 / 2 + 800 - 100));
  // eat exactly roomToEat more → finish at zero
  assert.equal(Math.round(t.value + t.roomToEat - t.burnLeft), 0);
});

test('end of day as logged', () => {
  assert.equal(endOfDayLogged(P, { entries: [] }), null);
  assert.equal(endOfDayLogged(P, { entries: [food(1658)] }), 0); // ate burn − target → exactly zero
});

test('trend spreads weigh-ins across gaps and damps swings', () => {
  const days: Days = { '2026-12-01': { entries: [], weightLb: 170 }, '2026-12-03': { entries: [], weightLb: 165 } };
  const t = trendWeights(days);
  assert.equal(t['2026-12-01'], 170);
  assert.equal(t['2026-12-03'], 169.5); // moved 10% of the 5 lb drop
  assert.equal(t['2026-12-02'], 169.75); // halfway between
  assert.equal(t['2026-12-04'], undefined); // no trend after the last weigh-in
  assert.equal(Math.round(endOfDayScale(P, t, '2026-12-02')!), Math.round(300 - 0.25 * 3500));
});

test('overall: single weigh-in today → (weight − goal) × 3500 minus today so far', () => {
  const now = new Date(2026, 11, 10, 0, 0, 1);
  const days: Days = { [dayKey(now)]: { entries: [], weightLb: 165 } };
  const o = overallClock(P, days, now);
  assert.ok(Math.abs(o.remaining - 35000) < 1);
  assert.equal(o.paceFromScale, false);
});

test('calibration recovers a real burn lower than the formula', () => {
  const today = '2026-12-31';
  const days: Days = {};
  let w = 170;
  // 60 days: the 10% trend takes a few weeks to settle onto a steady loss
  for (let i = 60; i >= 1; i--) {
    const k = addDays(today, -i);
    w -= (2300 - 1900) / 3500; // real burn 2,300, eating 1,900
    days[k] = { entries: [food(1900)], weightLb: w };
  }
  const c = calibrateBurn(days, today)!;
  assert.ok(c, 'calibration available');
  assert.ok(Math.abs(c.realBurn - 2300) <= 60, `got ${c.realBurn}`);
});

test('meal suggestions follow the last logged day, else split the planned intake', async () => {
  const { suggestedMeals, mealForTime } = await import('../src/core/clock.ts');
  const today = '2026-12-10';
  const fresh = suggestedMeals(P, {}, today);
  assert.deepEqual(fresh.map((m) => m.kcal), [400, 600, 150, 500]); // intake 1,658 split 25/35/10/30 (breakfast, lunch, snack, dinner), rounded to 50
  const days: Days = { '2026-12-09': { entries: [
    { id: 'a', kind: 'food', kcal: 420, label: 'Eggs', at: 0, meal: 'breakfast' },
    { id: 'b', kind: 'food', kcal: 300, label: 'Wrap', at: 0, meal: 'lunch' },
    { id: 'c', kind: 'food', kcal: 350, label: 'Salad', at: 0, meal: 'lunch' },
  ] } };
  const s = suggestedMeals(P, days, today);
  assert.equal(s[0].kcal, 420);
  assert.equal(s[1].kcal, 650); // lunch totals add up
  assert.equal(s[2].fromHistory, false); // no snack yesterday → default
  assert.equal(mealForTime(new Date(2026, 11, 10, 8)), 'breakfast');
  assert.equal(mealForTime(new Date(2026, 11, 10, 22)), 'snack');
});

test('day start hour: before it, the previous day continues', async () => {
  const { dayFraction, kitchen, logicalDayKey, todayClock } = await import('../src/core/clock.ts');
  const lateNight = new Date(2026, 11, 11, 1, 30); // Dec 11, 1:30am
  assert.equal(logicalDayKey(lateNight, 0), '2026-12-11');
  assert.equal(logicalDayKey(lateNight, 4), '2026-12-10');
  assert.equal(logicalDayKey(new Date(2026, 11, 11, 4, 0), 4), '2026-12-11');
  // 1:30am with a 4am start is 21.5 hours into a 24-hour day
  assert.ok(Math.abs(dayFraction(lateNight, 4) - 21.5 / 24) < 1e-9);
  const p = { ...P, dayStartHour: 4 };
  assert.ok(Math.abs(todayClock(p, undefined, lateNight).frac - 21.5 / 24) < 1e-9);
  // Kitchen closing at 8pm, day starting at 4am
  const k = kitchen({ dayStartHour: 4, kitchenClose: 20 * 60 }, new Date(2026, 11, 10, 18, 0))!;
  assert.equal(k.open, true);
  assert.equal(k.msLeft, 2 * 3600e3);
  assert.equal(k.closeAt.getHours(), 20);
  const after = kitchen({ dayStartHour: 4, kitchenClose: 20 * 60 }, lateNight)!;
  assert.equal(after.open, false);
  assert.equal(after.nextStart.getHours(), 4);
  assert.equal(kitchen({ dayStartHour: 0, kitchenClose: null }, lateNight), null);
});

test('end-of-day projection if nothing more is eaten', () => {
  const noon = new Date(2026, 11, 10, 12, 0);
  const t = todayClock(P, { entries: [food(800)] }, noon);
  // start 300, burn 1958/day, ate 800: end = 300 - 1958 + 800
  assert.ok(Math.abs(t.endIfDone - (300 - 1958 + 800)) < 1e-6);
});

test('day grade: goal, still a deficit, or surplus', async () => {
  const { dayGrade, netVsBurn } = await import('../src/core/clock.ts');
  assert.equal(dayGrade(-10, 500), 'goal');
  assert.equal(dayGrade(0, 500), 'goal');
  assert.equal(dayGrade(202, 500), 'partial');
  assert.equal(dayGrade(500, 500), 'partial'); // ate exactly the burn
  assert.equal(dayGrade(1000, 500), 'miss');
  // Bulk: target −300 (a 300 surplus)
  assert.equal(dayGrade(20, -300), 'goal');
  assert.equal(dayGrade(-100, -300), 'partial'); // a 200 surplus: above maintenance, short of 300
  assert.equal(dayGrade(-400, -300), 'miss'); // a 100 deficit
  assert.equal(dayGrade(0, 0), 'goal'); // maintenance: at or under burn
  assert.equal(netVsBurn(202, 500), -298);
});

test('unlogged days count as maintenance; fasts and skips override', async () => {
  const { endOfDayAssumed, endOfDayLogged, dailyBurn } = await import('../src/core/clock.ts');
  const burn = dailyBurn(P);
  assert.deepEqual(endOfDayAssumed(P, undefined), { value: 300, assumed: true }); // maintenance: ends at the target
  assert.deepEqual(endOfDayAssumed(P, { entries: [], status: 'skip' }), null);
  assert.equal(endOfDayLogged(P, { entries: [], status: 'fast' }), 300 - burn); // ate nothing
  assert.deepEqual(endOfDayAssumed(P, { entries: [{ id: 'w', kind: 'exercise', kcal: 200, label: '', at: 0 }] }), { value: 100, assumed: true });
});
