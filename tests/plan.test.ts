import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dailyBurn, type Profile } from '../src/core/clock.ts';
import { activePlan, checkCut, cutProgress, dailyCap, daysInclusive, planTargets } from '../src/core/plan.ts';

const base: Profile = { weightLb: 165, goalLb: 150, heightIn: 70, age: 37, sex: 'm', activity: 1.55, deficitTarget: 500, burnOverride: 2600 };
const food = (kcal: number) => ({ id: String(Math.random()), kind: 'food' as const, kcal, label: '', at: 0 });

test('plans by day: cut inside its dates, maintenance around it', () => {
  const p: Profile = { ...base, plan: 'cut', phase: { start: '2026-12-15', end: '2027-03-14', lbs: 12, startWeightLb: 165 } };
  assert.equal(activePlan(p, '2026-12-14'), 'maintain');
  assert.equal(activePlan(p, '2026-12-15'), 'cut');
  assert.equal(activePlan(p, '2027-03-14'), 'cut');
  assert.equal(activePlan(p, '2027-03-15'), 'maintain'); // switches to maintenance after the end
  assert.equal(activePlan({ ...base, plan: 'maintain' }, '2026-12-15'), 'maintain');
  assert.equal(activePlan(base, '2026-12-15'), 'goal');
  assert.equal(daysInclusive('2026-12-15', '2027-03-14'), 90);
});

test('checkCut respects the safety cap', () => {
  assert.equal(dailyCap(base), Math.round(Math.min(165 * 35 / 7, 2600 - 1200))); // 825
  const ok = checkCut(base, 12, '2026-12-15', '2027-03-14');
  assert.ok(ok.ok && ok.perDay === 467);
  const tooFast = checkCut(base, 20, '2026-12-15', '2027-01-14');
  assert.equal(tooFast.ok, false);
  assert.match(!tooFast.ok ? tooFast.reason : '', /at least 13 weeks/);
});

test('cut: a short day spreads over the rest of the phase', () => {
  const p: Profile = { ...base, plan: 'cut', phase: { start: '2026-12-01', end: '2026-12-10', lbs: 1, startWeightLb: 165 } }; // 3,500 over 10 days
  const burn = dailyBurn(p); // 2600
  const days = {
    '2026-12-01': { entries: [food(burn - 350)] }, // on target: 350 deficit
    '2026-12-02': { entries: [food(burn)] }, // maintenance day: 0 deficit
  };
  const noon = new Date(2026, 11, 3, 12, 0);
  const r = cutProgress(p, days, '2026-12-03', noon)!;
  assert.equal(r.targets['2026-12-01'], 350);
  assert.equal(r.targets['2026-12-02'], Math.round((3500 - 350) / 9)); // 350
  assert.equal(r.targets['2026-12-03'], Math.round((3500 - 350) / 8)); // 394: the missed day is spread out
  assert.equal(r.progress.day, 3);
  assert.equal(r.progress.days, 10);
  // Nothing eaten yet today: half a day of burn is banked so far
  assert.ok(Math.abs(r.progress.achieved - (350 + burn / 2)) < 1);
  assert.equal(r.progress.expected, 700); // even pace through 2 finished days
  assert.equal(r.progress.ahead, 350 - 700);
  const t = planTargets(p, days, '2026-12-03', noon);
  assert.equal(t.targetOn('2026-12-02'), 350);
  assert.equal(t.targetOn('2026-11-30'), 0); // before the cut: maintenance
});

test('bulk: banks surplus, negative daily targets, and its own cap', async () => {
  const { bulkCap, checkPhase, phaseProgress } = await import('../src/core/plan.ts');
  const p: Profile = { ...base, plan: 'bulk', phase: { kind: 'bulk', start: '2026-12-01', end: '2026-12-10', lbs: 1, startWeightLb: 165 } };
  assert.equal(bulkCap(base), 413); // 0.5% of 165 lb a week
  assert.equal(checkPhase(base, 'bulk', 1, '2026-12-01', '2026-12-10').ok, true); // 350 a day
  assert.equal(checkPhase(base, 'bulk', 10, '2026-12-01', '2027-01-31').ok, false); // 565 a day
  assert.equal(checkPhase(base, 'cut', 5, '2026-12-01', 'bad').ok, false);
  const burn = dailyBurn(p);
  const days = { '2026-12-01': { entries: [food(burn + 350)] }, '2026-12-02': { entries: [food(burn - 100)] } };
  const r = phaseProgress(p, days, '2026-12-03', new Date(2026, 11, 3, 23, 59))!;
  assert.equal(r.targets['2026-12-01'], -350);
  assert.equal(r.targets['2026-12-03'], -Math.round((3500 - 250) / 8)); // the deficit day is made up later
  assert.equal(activePlan(p, '2026-12-11'), 'maintain');
  assert.equal(activePlan({ ...p, plan: 'cut' }, '2026-12-05'), 'maintain'); // a bulk phase doesn't count as a cut
  assert.equal(r.progress.kind, 'bulk');
});

test('goal mode: daily deficit worked out from goal weight and date', async () => {
  const { checkGoal, goalDeficit, impliedGoalDate } = await import('../src/core/plan.ts');
  const p: Profile = { ...base, goalLb: 155, goalDate: '2027-03-09' }; // 10 lb, 90 days from Dec 10
  assert.equal(goalDeficit(p, {}, '2026-12-10'), Math.round((10 * 3500) / 90)); // 389, from the profile weight
  const w = (lb: number) => ({ entries: [], weightLb: lb });
  assert.equal(goalDeficit(p, { '2025-09-18': w(176.2), '2026-12-20': w(160) }, '2026-12-21'), Math.round((5 * 3500) / 79)); // latest weigh-in wins
  assert.equal(goalDeficit(p, { '2026-12-20': w(154) }, '2026-12-21'), 0); // already there
  assert.equal(goalDeficit({ ...base, goalDate: null }, {}, '2026-12-10'), 500); // older profiles keep their fixed deficit
  assert.equal(checkGoal(base, 155, '2027-03-09', 165, '2026-12-10').ok, true);
  const fast = checkGoal(base, 150, '2027-01-01', 165, '2026-12-10');
  assert.equal(fast.ok, false);
  assert.equal(!fast.ok && 'earliest' in fast ? fast.earliest : '', '2027-02-11'); // 52,500 / 825 a day = 64 days
  assert.equal(impliedGoalDate({ ...base, deficitTarget: 500 }, 165, '2026-12-10'), '2027-03-24'); // 15 lb at 500/day = 105 days
});

test('sync: unsent changes survive loading the account', async () => {
  const { mergePending } = await import('../src/core/sync.ts');
  const e = (id: string) => ({ id, kind: 'food' as const, kcal: 100, label: id, at: 0 });
  const server = { days: { '2026-12-01': { entries: [e('a'), e('gone')] } }, pending: { upsert: [], del: [], weights: [] } };
  const local = {
    days: { '2026-12-01': { entries: [e('a'), e('new')] }, '2026-12-02': { entries: [e('imp')], weightLb: 160 } },
    pending: { upsert: ['new', 'imp'], del: ['gone'], weights: ['2026-12-02'] },
  };
  const m = mergePending(server, local);
  assert.deepEqual(m.days['2026-12-01'].entries.map((x) => x.id).sort(), ['a', 'new']);
  assert.deepEqual(m.days['2026-12-02'].entries.map((x) => x.id), ['imp']);
  assert.equal(m.days['2026-12-02'].weightLb, 160);
  assert.equal(mergePending(server, { days: {}, pending: { upsert: [], del: [], weights: [] } }), server); // nothing pending: server as is
});

test('goal mode grades past days against today’s daily deficit', () => {
  // A 5'1" woman, 170 lb today, goal 155 by Apr 1; an older weigh-in of 172.6 must not raise past targets
  const p: Profile = { weightLb: 170, goalLb: 155, heightIn: 61, age: 34, sex: 'f', activity: 1.2, deficitTarget: 465, burnOverride: null, plan: 'goal', goalDate: '2027-04-01' };
  const days = { '2026-10-18': { entries: [], weightLb: 172.6 }, '2026-12-10': { entries: [], weightLb: 170 } };
  const t = planTargets(p, days, '2026-12-10', new Date(2026, 11, 10, 21, 0));
  assert.equal(t.targetOn('2026-12-10'), 465);
  assert.equal(t.targetOn('2026-12-08'), 465); // not 536 from the October weigh-in
});
