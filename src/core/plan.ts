/**
 * Modes: what the clock is aiming for.
 *
 * - goal: the original open-ended mode, a fixed daily deficit toward a goal weight.
 * - maintain: daily target 0; the clock is simply your balance against your burn.
 * - cut / bulk: a phase with start and end dates and pounds to lose or gain. Its calories
 *   (lb × 3,500) form one bank; each day's target is what's left in the bank divided by the days
 *   left, within safety caps, so an off day spreads over the rest of the phase instead of
 *   "failing". Outside its dates (and after it ends) the clock runs as maintenance.
 *
 * The phase is stored separately from the mode, so switching modes never ends a phase.
 */
import {
  addDays, dailyBurn, endOfDayAssumed, KCAL_PER_LB, maxDeficit, minGoalLb, minIntake, parseKey, todayClock, trendWeights,
  type Days, type Profile,
} from './clock.ts';

export type Plan = 'goal' | 'maintain' | 'cut' | 'bulk';
export type PhaseKind = 'cut' | 'bulk';
export type Phase = { kind?: PhaseKind; start: string; end: string; lbs: number; startWeightLb: number };

export const phaseKind = (ph: Phase | null | undefined): PhaseKind => ph?.kind ?? 'cut';

/** Days from a to b inclusive. */
export const daysInclusive = (a: string, b: string) => Math.round((parseKey(b).getTime() - parseKey(a).getTime()) / 86400000) + 1;

/** Is there a phase of this kind covering day `k`? */
export const phaseOn = (p: Profile, kind: PhaseKind, k: string) =>
  !!p.phase && phaseKind(p.phase) === kind && k >= p.phase.start && k <= p.phase.end;

/** Which mode applies on day `k`. Cut or bulk outside its phase dates counts as maintenance. */
export function activePlan(p: Profile, k: string): Plan {
  const plan = p.plan ?? 'goal';
  if (plan === 'cut' || plan === 'bulk') return phaseOn(p, plan, k) ? plan : 'maintain';
  return plan;
}

/** Largest daily deficit the safety rules allow for this profile. */
export const dailyCap = (p: Profile) => Math.max(0, Math.round(Math.min(maxDeficit(p.weightLb), dailyBurn(p) - minIntake(p.sex))));
/** Largest daily surplus for a bulk: about 0.5% of body weight a week, at most 500 a day. */
export const bulkCap = (p: Profile) => Math.round(Math.min((p.weightLb * 0.005 * KCAL_PER_LB) / 7, 500));
const capFor = (p: Profile, kind: PhaseKind) => (kind === 'bulk' ? bulkCap(p) : dailyCap(p));

const K = (n: number) => Math.round(n).toLocaleString('en-US');
const validKey = (k: string) => /^\d{4}-\d{2}-\d{2}$/.test(k) && !isNaN(parseKey(k).getTime());

/** Check a proposed cut or bulk before saving it. */
export function checkPhase(p: Profile, kind: PhaseKind, lbs: number, start: string, end: string) {
  if (!validKey(start) || !validKey(end)) return { ok: false as const, reason: 'Enter dates as YYYY-MM-DD.' };
  const n = daysInclusive(start, end);
  if (!(lbs > 0)) return { ok: false as const, reason: `Enter how many pounds to ${kind === 'bulk' ? 'gain' : 'lose'}.` };
  if (!(n >= 7)) return { ok: false as const, reason: 'Make it at least a week long.' };
  if (n > 730) return { ok: false as const, reason: 'Keep it under two years.' };
  const total = lbs * KCAL_PER_LB;
  const perDay = Math.round(total / n);
  const cap = capFor(p, kind);
  if (perDay > cap) {
    const weeks = Math.ceil(total / Math.max(cap, 1) / 7);
    return {
      ok: false as const,
      reason:
        kind === 'bulk'
          ? `That needs a ${K(perDay)} surplus a day. To gain mostly muscle, keep it to about ${K(cap)} a day: give it at least ${weeks} weeks, or gain less.`
          : `That needs about ${K(perDay)} a day, more than the ${K(cap)} a day the safety limits allow for you. Give it at least ${weeks} weeks, or lose less.`,
    };
  }
  return { ok: true as const, total, perDay, days: n };
}
export const checkCut = (p: Profile, lbs: number, start: string, end: string) => checkPhase(p, 'cut', lbs, start, end);

export type PhaseProgress = {
  kind: PhaseKind;
  total: number; // calories in the bank at the start (deficit for a cut, surplus for a bulk)
  achieved: number; // banked so far, including today up to now
  remaining: number; // total − achieved (live)
  expected: number; // where an even pace would be at the end of yesterday
  ahead: number; // banked on finished days − an even pace through yesterday (positive = ahead)
  day: number; // 1-based day of the phase
  days: number; // length of the phase
  todayTarget: number; // today's deficit (cut) or surplus (bulk), positive
  done: boolean; // past the end date
};

/**
 * Daily targets (signed deficit targets: positive for a cut, negative for a bulk) for every day of
 * the phase up to `todayK`, plus live progress. Past days count what was logged; days with nothing
 * logged count as maintenance, and fast days as a full day's burn.
 */
export function phaseProgress(p: Profile, days: Days, todayK: string, now: Date): { targets: Record<string, number>; progress: PhaseProgress } | null {
  const ph = p.phase;
  const plan = p.plan ?? 'goal';
  if (!ph || (plan !== 'cut' && plan !== 'bulk') || phaseKind(ph) !== plan) return null;
  const kind = phaseKind(ph);
  const sign = kind === 'bulk' ? -1 : 1; // a bulk banks surplus: the deficit with the sign flipped
  const total = ph.lbs * KCAL_PER_LB;
  const n = daysInclusive(ph.start, ph.end);
  const cap = capFor(p, kind);
  const targets: Record<string, number> = {};
  let banked = 0;
  const last = todayK < ph.end ? todayK : ph.end;
  for (let k = ph.start, i = 0; k <= last; k = addDays(k, 1), i++) {
    const left = n - i;
    targets[k] = sign * Math.max(0, Math.min(cap, Math.round((total - banked) / left)));
    if (k < todayK) {
      // Unlogged days count as maintenance (plus any logged exercise); 'skip' days count as 0
      const v = endOfDayAssumed({ ...p, deficitTarget: 0 }, days[k]);
      if (v != null) banked += sign * -v.value; // value with target 0 is −(deficit)
    }
  }
  const inPhase = todayK >= ph.start && todayK <= ph.end;
  const todayTarget = inPhase ? Math.abs(targets[todayK]) : 0;
  let achieved = banked;
  if (inPhase) {
    // A cut ticks down live as you burn. A bulk only counts today's surplus once you've eaten past
    // your burn so far; otherwise every morning would show the bank growing.
    const live = sign * -todayClock({ ...p, deficitTarget: 0 }, days[todayK], now).value;
    achieved += kind === 'bulk' ? Math.max(0, live) : live;
  }
  // Pace is judged on finished days only: mid-day you've burned calories you haven't eaten yet.
  const finished = todayK < ph.start ? 0 : todayK > ph.end ? n : daysInclusive(ph.start, todayK) - 1;
  const expected = (total * finished) / n;
  return {
    targets,
    progress: {
      kind, total, achieved, remaining: total - achieved, expected, ahead: banked - expected,
      day: Math.min(n, Math.max(1, daysInclusive(ph.start, todayK))), days: n, todayTarget, done: todayK > ph.end,
    },
  };
}
export const cutProgress = phaseProgress;

/** Trend weight on or before day `k` (falls back to the profile weight). */
function weightOn(p: Profile, trend: Record<string, number>, k: string) {
  let best: string | null = null;
  for (const d of Object.keys(trend)) if (d <= k && (!best || d > best)) best = d;
  return best ? trend[best] : p.weightLb;
}

/**
 * Goal mode's daily deficit on day `k`: what's left to the goal weight (from the trend weight that
 * day) spread over the days left to the goal date, within the safety cap. Without a goal date it
 * falls back to the fixed deficit from older versions.
 */
export function goalDeficit(p: Profile, trend: Record<string, number>, k: string): number {
  if (!p.goalDate || !validKey(p.goalDate)) return p.deficitTarget;
  const left = daysInclusive(k, p.goalDate);
  const lb = weightOn(p, trend, k) - p.goalLb;
  if (left < 1 || lb <= 0) return 0;
  return Math.max(0, Math.min(dailyCap(p), Math.round((lb * KCAL_PER_LB) / left)));
}

/** Check a goal weight and date: the pace it needs must be within the safety cap. */
export function checkGoal(p: Profile, goalLb: number, goalDate: string, fromWeightLb: number, todayK: string) {
  if (!validKey(goalDate)) return { ok: false as const, reason: 'Pick a goal date.' };
  if (!(goalLb > 0) || goalLb >= fromWeightLb) return { ok: false as const, reason: 'Set a goal weight below your current weight.' };
  const floor = minGoalLb(p.heightIn);
  if (goalLb < floor) return { ok: false as const, reason: `For your height, a goal under ${floor} lb would be underweight (BMI below 18.5).` };
  const left = daysInclusive(todayK, goalDate);
  if (left < 7) return { ok: false as const, reason: 'Pick a goal date at least a week away.' };
  const perDay = Math.round(((fromWeightLb - goalLb) * KCAL_PER_LB) / left);
  const cap = dailyCap({ ...p, goalLb });
  if (perDay > cap) {
    const earliest = addDays(todayK, Math.ceil(((fromWeightLb - goalLb) * KCAL_PER_LB) / Math.max(cap, 1)) - 1);
    return { ok: false as const, reason: `That needs about ${K(perDay)} a day, more than the ${K(cap)} a day the safety limits allow. The earliest safe date is ${earliest}.`, earliest };
  }
  return { ok: true as const, perDay, days: left };
}

/** A goal date that matches an older fixed deficit, for profiles saved before goal dates existed. */
export function impliedGoalDate(p: Profile, fromWeightLb: number, todayK: string) {
  const lb = fromWeightLb - p.goalLb;
  if (lb <= 0 || !(p.deficitTarget > 0)) return addDays(todayK, 84);
  return addDays(todayK, Math.max(7, Math.ceil((lb * KCAL_PER_LB) / p.deficitTarget)) - 1);
}

/** The deficit target in force on day `k` (negative = a surplus target). */
export function targetOn(p: Profile, k: string, phaseTargets: Record<string, number> | null, trend: Record<string, number> = {}): number {
  const plan = activePlan(p, k);
  if (plan === 'maintain') return 0;
  if (plan === 'cut' || plan === 'bulk') return phaseTargets?.[k] ?? 0;
  return goalDeficit(p, trend, k);
}

/** Targets for any day, computed once per render. */
export function planTargets(p: Profile, days: Days, todayK: string, now: Date) {
  const phase = phaseProgress(p, days, todayK, now);
  const t = phase?.targets ?? null;
  const trend = trendWeights(days);
  const on = (k: string) => targetOn(p, k, t, trend);
  return { cut: phase, phase, trend, targetOn: on, profileOn: (k: string) => ({ ...p, deficitTarget: on(k) }) };
}
