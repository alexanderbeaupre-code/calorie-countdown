/**
 * True maintenance: the daily burn measured from the scale and the food log.
 *
 * Over the last 28 days, average logged intake (food minus logged exercise) plus the deficit the
 * trend weight shows is what you really burn. It starts at the formula, leans on real data as
 * logged days build up, and moves at most 50 kcal a day so water swings can't yank it around.
 * It unlocks (with trend weight everywhere in the app) after two weeks with 10+ weigh-ins and
 * 10+ days of food logged in the last 14 days, then stays on.
 */
import { addDays, daysBetween, eaten, exercised, formulaBurn, hasFood, KCAL_PER_LB, trendWeights, type BurnMode, type DayLog, type Days, type Profile } from './clock.ts';

const WINDOW = 28;
const MAX_STEP = 50;
const PRIOR_DAYS = 5;
/** The unlock rule for trend weight and the measured burn (Alex: the same for both). */
export const UNLOCK = { days: 14, weighIns: 10, logged: 10 };

const isLogged = (d?: DayLog) => hasFood(d) || d?.status === 'fast';
const span = (a: string, b: string) => daysBetween(a, b) + 1;

export type Maintenance = { burn: number | null; intake: number; deficit: number; lostLb: number; logged: number; weighIns: number; span: number };

/** Maintenance implied by days [start..end]: average logged intake + the trend's deficit a day. */
export function maintenanceOver(days: Days, trend: Record<string, number>, start: string, end: string): Maintenance {
  const n = span(start, end);
  let logged = 0, intake = 0, weighIns = 0;
  for (let k = start; k <= end; k = addDays(k, 1)) {
    const d = days[k];
    if (d?.weightLb) weighIns++;
    if (isLogged(d)) {
      logged++;
      intake += eaten(d) - exercised(d);
    }
  }
  const t0 = trend[addDays(start, -1)] ?? trend[start];
  const t1 = trend[end];
  if (!logged || t0 == null || t1 == null) return { burn: null, intake: 0, deficit: 0, lostLb: 0, logged, weighIns, span: n };
  const deficit = ((t0 - t1) * KCAL_PER_LB) / n;
  return { burn: intake / logged + deficit, intake: intake / logged, deficit, lostLb: t0 - t1, logged, weighIns, span: n };
}

export type BurnPoint = { burn: number; logged: number; weighIns: number; recentWeighIns: number; recentLogged: number; ready: boolean };

/** The measured burn for every day from the first weigh-in to `upTo`, smoothed and capped. */
export function burnSeries(days: Days, p: Profile, upTo: string): Record<string, BurnPoint> {
  const trend = trendWeights(days);
  const prior = formulaBurn(p);
  const first = Object.keys(trend).sort()[0];
  const out: Record<string, BurnPoint> = {};
  if (!first) return out;
  let prev = prior;
  let unlocked = false;
  for (let k = addDays(first, 1); k <= upTo; k = addDays(k, 1)) {
    let recentWeighIns = 0, recentLogged = 0;
    for (let i = 0; i < UNLOCK.days; i++) {
      const d = days[addDays(k, -i)];
      if (d?.weightLb) recentWeighIns++;
      if (isLogged(d)) recentLogged++;
    }
    if (!unlocked && span(first, k) >= UNLOCK.days && recentWeighIns >= UNLOCK.weighIns && recentLogged >= UNLOCK.logged) unlocked = true;
    const from = addDays(k, -(WINDOW - 1)) < first ? addDays(first, 1) : addDays(k, -(WINDOW - 1));
    const m = maintenanceOver(days, trend, from, k);
    const raw = m.burn == null ? prior : (prior * PRIOR_DAYS + m.burn * m.logged) / (PRIOR_DAYS + m.logged);
    prev = Math.max(prev - MAX_STEP, Math.min(prev + MAX_STEP, raw));
    out[k] = { burn: prev, logged: m.logged, weighIns: m.weighIns, recentWeighIns, recentLogged, ready: unlocked };
  }
  return out;
}

export const burnModeOf = (p: Profile | null | undefined): BurnMode => p?.burnMode ?? 'measured';
const round10 = (n: number) => Math.round(n / 10) * 10;

/**
 * Everything the app needs to know about the burn, worked out once per data change:
 * the burn in force today, the measured estimate (as of yesterday), and the burn that
 * counted on any past day (in Measured mode, the measured burn as it stood that day).
 */
export function burnModel(p: Profile, days: Days, todayK: string) {
  const mode = burnModeOf(p);
  const formula = formulaBurn(p);
  const yesterday = addDays(todayK, -1);
  const series = burnSeries(days, p, yesterday);
  const measured = series[yesterday] ?? null;
  const today =
    mode === 'formula' ? formula
      : mode === 'manual' ? p.manualBurn ?? p.burnOverride ?? formula
        : measured?.ready ? round10(measured.burn) : formula;
  const on = (k: string): number => {
    if (mode !== 'measured' || k > yesterday) return today;
    const m = series[k];
    return m?.ready ? round10(m.burn) : formula;
  };
  // trend weight and the measured burn unlock together; progress counts the last 14 days up to today
  let weighed = 0, logged = 0;
  for (let i = 0; i < UNLOCK.days; i++) {
    const d = days[addDays(todayK, -i)];
    if (d?.weightLb) weighed++;
    if (isLogged(d)) logged++;
  }
  const unlocked = !!measured?.ready;
  return { mode, formula, measured, today, on, series, unlocked, progress: { weighed, logged } };
}
export type BurnModel = ReturnType<typeof burnModel>;

/** What the locked trend weight and measured burn say until they unlock. */
export const unlockNote = (b: Pick<BurnModel, 'progress'> | null) =>
  `Unlocks after two weeks of weighing in and logging food, at least ${UNLOCK.weighIns} of the last ${UNLOCK.days} days each.` +
  (b ? ` So far: ${b.progress.weighed} weigh-ins and ${b.progress.logged} days logged.` : '');
