/**
 * Plans: what the clock is aiming for.
 *
 * - goal: the original open-ended mode, a fixed daily deficit toward a goal weight.
 * - maintain: daily target 0; the clock is simply your balance against your burn.
 * - cut: a phase with start/end dates and pounds to lose. Its calories (lb × 3,500) form one bank;
 *   each day's target is what's left in the bank divided by the days left, within the safety caps,
 *   so an off day spreads over the rest of the phase instead of "failing". After the end date the
 *   plan switches to maintenance by itself.
 */
import {
  addDays, dailyBurn, endOfDayLogged, KCAL_PER_LB, maxDeficit, minIntake, parseKey, todayClock,
  type Days, type Profile,
} from './clock.ts';

export type Plan = 'goal' | 'maintain' | 'cut';
export type Phase = { start: string; end: string; lbs: number; startWeightLb: number };

/** Days from a to b inclusive. */
export const daysInclusive = (a: string, b: string) => Math.round((parseKey(b).getTime() - parseKey(a).getTime()) / 86400000) + 1;

/** Which plan applies on day `k`. A cut before its start or after its end counts as maintenance. */
export function activePlan(p: Profile, k: string): Plan {
  if (p.plan === 'maintain') return 'maintain';
  if (p.plan === 'cut' && p.phase) return k >= p.phase.start && k <= p.phase.end ? 'cut' : 'maintain';
  return 'goal';
}

/** Largest daily deficit the safety rules allow for this profile. */
export const dailyCap = (p: Profile) => Math.max(0, Math.round(Math.min(maxDeficit(p.weightLb), dailyBurn(p) - minIntake(p.sex))));

/** Check a proposed cut before saving it. */
export function checkCut(p: Profile, lbs: number, start: string, end: string) {
  const n = daysInclusive(start, end);
  if (!(lbs > 0) || !(n >= 7)) return { ok: false as const, reason: 'Pick at least a week and some pounds to lose.' };
  const total = lbs * KCAL_PER_LB;
  const perDay = Math.round(total / n);
  const cap = dailyCap(p);
  if (perDay > cap) {
    const weeks = Math.ceil(total / Math.max(cap, 1) / 7);
    return {
      ok: false as const,
      reason: `That needs about ${perDay.toLocaleString('en-US')} a day, more than the ${cap.toLocaleString('en-US')} a day the safety limits allow for you. Give it at least ${weeks} weeks, or lose less.`,
    };
  }
  return { ok: true as const, total, perDay, days: n };
}

export type PhaseProgress = {
  total: number; // calories in the bank at the start
  achieved: number; // deficit banked so far, including today up to now
  remaining: number; // total − achieved (live)
  expected: number; // where an even pace would be at the end of yesterday
  ahead: number; // banked on finished days − an even pace through yesterday (positive = ahead)
  day: number; // 1-based day of the phase
  days: number; // length of the phase
  todayTarget: number;
  done: boolean; // past the end date
};

/**
 * Daily targets for every day of the cut up to `todayK`, plus live progress.
 * Past days count their logged deficit (days with no food logged count as 0).
 */
export function cutProgress(p: Profile, days: Days, todayK: string, now: Date): { targets: Record<string, number>; progress: PhaseProgress } | null {
  const ph = p.phase;
  if (p.plan !== 'cut' || !ph) return null;
  const total = ph.lbs * KCAL_PER_LB;
  const n = daysInclusive(ph.start, ph.end);
  const cap = dailyCap(p);
  const targets: Record<string, number> = {};
  let banked = 0;
  const last = todayK < ph.end ? todayK : ph.end;
  for (let k = ph.start, i = 0; k <= last; k = addDays(k, 1), i++) {
    const left = n - i;
    targets[k] = Math.max(0, Math.min(cap, Math.round((total - banked) / left)));
    if (k < todayK) {
      const v = endOfDayLogged({ ...p, deficitTarget: 0 }, days[k]);
      if (v != null) banked += -v; // value with target 0 is −(deficit)
    }
  }
  const inPhase = todayK >= ph.start && todayK <= ph.end;
  const todayTarget = inPhase ? targets[todayK] : 0;
  let achieved = banked;
  if (inPhase) achieved += -todayClock({ ...p, deficitTarget: 0 }, days[todayK], now).value; // deficit so far today
  // Pace is judged on finished days only: mid-day you've burned calories you haven't eaten yet,
  // which would always look "ahead".
  const finished = todayK < ph.start ? 0 : todayK > ph.end ? n : daysInclusive(ph.start, todayK) - 1;
  const expected = (total * finished) / n;
  return {
    targets,
    progress: {
      total, achieved, remaining: total - achieved, expected, ahead: banked - expected,
      day: Math.min(n, Math.max(1, daysInclusive(ph.start, todayK))), days: n, todayTarget, done: todayK > ph.end,
    },
  };
}

/** The deficit target in force on day `k`. */
export function targetOn(p: Profile, k: string, cutTargets: Record<string, number> | null): number {
  const plan = activePlan(p, k);
  if (plan === 'maintain') return 0;
  if (plan === 'cut') return cutTargets?.[k] ?? 0;
  return p.deficitTarget;
}

/** Targets for any day, computed once per render. */
export function planTargets(p: Profile, days: Days, todayK: string, now: Date) {
  const cut = cutProgress(p, days, todayK, now);
  return { cut, targetOn: (k: string) => targetOn(p, k, cut?.targets ?? null), profileOn: (k: string) => ({ ...p, deficitTarget: targetOn(p, k, cut?.targets ?? null) }) };
}
