/**
 * Calorie Countdown — core math.
 *
 * Pure functions only: no React, no storage, no network. Everything the app shows
 * (the live clock, the calendar, the scale check) is computed here so it can be
 * unit-tested and later reused by a widget or a server job.
 *
 * Units: pounds, inches, kcal. 1 lb of body weight ≈ 3,500 kcal.
 */

import type { Nutrients } from './nutrients';
import type { Phase, Plan } from './plan';

import type { Reading } from './biometrics';
import type { Note } from './notes';

export const KCAL_PER_LB = 3500;
const DAY_MS = 86_400_000;

export type Sex = 'm' | 'f';

export type Profile = {
  weightLb: number; // weight when the profile was last saved
  goalLb: number;
  heightIn: number;
  age: number;
  sex: Sex;
  activity: number; // multiplier, 1.2–1.725
  deficitTarget: number; // kcal per day the daily clock starts at
  burnOverride: number | null; // calibrated daily burn, replaces the formula when set
  dayStartHour?: number; // the clock resets at this hour (0 = midnight, up to 6am)
  kitchenClose?: number | null; // stop-eating time, minutes after midnight; null = off
  plan?: Plan; // what the clock aims for; default 'goal'
  goalDate?: string | null; // goal mode: reach goalLb by this day; the daily deficit is worked out from it
  phase?: Phase | null; // the current or last cut
  /** Where the daily burn comes from: measured from the scale and log (default), the formula, or a number you set. */
  burnMode?: BurnMode;
  manualBurn?: number | null; // burnMode 'manual'
  bodyFat?: number | null; // body-fat %, optional: the formula then works from lean mass
  /** Meal times (minutes after midnight) and sizes for the Next meal clock; see mealplan.ts. */
  mealPlan?: Partial<Record<string, { at: number; kcal: number; label?: string }>> | null;
  /** Finished or replaced cuts and bulks, for the Cut and Bulk reports. */
  pastPhases?: Phase[];
  /** Meals closed on `day` (Next meal clock): their leftover or overage moves to the meals still ahead. */
  closedMeals?: { day: string; keys: string[] } | null;
  /** Today's meal order when you dragged the Clock pills (meals trade time slots for that day only). */
  dayOrder?: { day: string; keys: string[] } | null;
  /** Meals you marked skipped today, and where their calories went. */
  skipped?: { day: string; items: { key: string; how: 'spread' | 'next' | 'bank' }[] } | null;
  /** Defaults for where a meal's leftover / overage and workout calories go (Settings › Your meals). */
  flow?: { under: 'spread' | 'next' | 'bank'; over: 'spread' | 'next' | 'bank'; move: 'spread' | 'next' | 'bank'; overflow?: 'ask' | 'skip' | 'spread' | 'bank' } | null;
  /** Meals added on the Clock for one day (no planned size). */
  dayMeals?: { day: string; items: { key: string; label: string; at: number }[] } | null;
  /** Today's choices that differ from the defaults, by meal key or workout entry id. */
  dayUse?: { day: string; items: Record<string, 'spread' | 'next' | 'bank'> } | null;
  /** A meal you chose to wait for until its planned time (Next meal clock), today only. */
  waitMeal?: { day: string; key: string } | null;
  /** Show the Went wild button on Calendar and Report days (default on). */
  wentWild?: boolean;
  /** Last day already answered in the "nothing logged" popup. */
  missedAsked?: string | null;
  /** Quick-pick pills added to Move and Biometrics (the defaults always show). */
  movePills?: string[];
  bioPills?: string[];
  /** Pills added to Notes (Note, Hunger, Energy and Mood always show). */
  notePills?: string[];
  /** Full pill lists in your order (Move, Biometrics, Notes); replaces the extras-only lists above. */
  pills?: import('./pills').PillLists | null;
};
export type BurnMode = 'measured' | 'formula' | 'manual';

/** Built-in meals are breakfast, lunch, snack and dinner (the meal rhythm's order); users can add their own (e.g. "dessert"). */
export type Meal = string;
export type MealDef = { value: Meal; label: string };
export const MEALS: MealDef[] = [
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'lunch', label: 'Lunch' },
  { value: 'snack', label: 'Snack' },
  { value: 'dinner', label: 'Dinner' },
];
/** Built-in meals followed by the user's own. */
export const allMeals = (custom: MealDef[] = []): MealDef[] => [...MEALS, ...custom.filter((c) => !MEALS.some((m) => m.value === c.value))];
export const mealLabel = (m: Meal, custom: MealDef[] = []) =>
  allMeals(custom).find((x) => x.value === m)?.label ?? (m === 'wild' ? 'Went wild' : (m.charAt(0).toUpperCase() + m.slice(1)).replace(/-/g, ' '));
/** A stable id for a new meal name, unique among existing ones. */
export function mealId(label: string, existing: MealDef[]): Meal {
  const base = label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'meal';
  let id = base;
  for (let i = 2; existing.some((m) => m.value === id); i++) id = `${base}-${i}`;
  return id;
}

export type Entry = {
  id: string;
  kind: 'food' | 'exercise';
  kcal: number;
  label: string;
  at: number; // epoch ms
  meal?: Meal; // food only
  nutrients?: Nutrients; // amounts for this entry, when the food came from search
  source?: 'cronometer'; // set for entries imported from another app
  timeSet?: boolean; // the person changed the time by hand (else it's when it was logged)
  planned?: boolean; // logged ahead of time: kept in DayLog.planned, counts as eaten only after "Ate it"
};

/** A saved entry the user can log again with one tap. */
export type Favorite = { id: string; kind: Entry['kind']; label: string; kcal: number; nutrients?: Nutrients };

/** A named group of foods logged together as one entry. */
export type RecipeItem = { label: string; kcal: number; nutrients?: Nutrients };
export type Recipe = { id: string; name: string; items: RecipeItem[] };

export type DayLog = {
  entries: Entry[];
  /** Food logged ahead of time. Not eaten yet, so no total counts it; on the Next meal clock it sets its meal's size. */
  planned?: Entry[];
  weightLb?: number; // weigh-in for that day, if any
  weighedAt?: number | null; // when it was taken (older weigh-ins have none)
  weighTimeSet?: boolean; // the weigh-in time was set by hand
  /** For a day with no food logged: 'fast' = really ate nothing; 'skip' = leave it out instead of assuming maintenance. */
  status?: DayStatus;
  /** Biometric readings that day other than weight (body fat, blood pressure, ...). */
  bio?: Reading[];
  notes?: Note[];
};
export type DayStatus = 'fast' | 'skip';

/** Map of local date key (YYYY-MM-DD) to that day's log. */
export type Days = Record<string, DayLog>;

/* ---------------- dates (local time) ---------------- */

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseKey = (k: string) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (k: string, n: number) => {
  const d = parseKey(k);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};
export const daysBetween = (a: string, b: string) => Math.round((parseKey(b).getTime() - parseKey(a).getTime()) / DAY_MS);

/** When the clock's day containing `now` began, for a day that starts at `startHour` (local time). */
export function dayStart(now: Date, startHour = 0): Date {
  const start = new Date(now);
  start.setHours(startHour, 0, 0, 0);
  if (start.getTime() > now.getTime()) start.setDate(start.getDate() - 1);
  return start;
}

/** The day (YYYY-MM-DD) that `now` belongs to: before the start hour still counts as the previous date. */
export const logicalDayKey = (now: Date, startHour = 0) => dayKey(dayStart(now, startHour));

/** Today's key for this profile's day start. */
export const todayKey = (p: Pick<Profile, 'dayStartHour'> | null | undefined, now = new Date()) => logicalDayKey(now, p?.dayStartHour ?? 0);

/** Fraction of the clock's day that has passed at `now` (0–1). */
export function dayFraction(now: Date, startHour = 0): number {
  const start = dayStart(now, startHour);
  const next = new Date(start);
  next.setDate(next.getDate() + 1); // handles 23/25-hour DST days
  return (now.getTime() - start.getTime()) / (next.getTime() - start.getTime());
}

/** Stop-eating time for the day containing `now`, or null when not set. */
export function kitchen(p: Pick<Profile, 'dayStartHour' | 'kitchenClose'>, now: Date) {
  if (p.kitchenClose == null) return null;
  const startHour = p.dayStartHour ?? 0;
  const start = dayStart(now, startHour);
  const closeAt = new Date(start);
  closeAt.setMinutes(closeAt.getMinutes() + ((p.kitchenClose - startHour * 60 + 1440) % 1440));
  const next = new Date(start);
  next.setDate(next.getDate() + 1);
  return { closeAt, nextStart: next, open: now.getTime() < closeAt.getTime(), msLeft: Math.max(0, closeAt.getTime() - now.getTime()) };
}

/* ---------------- energy ---------------- */

type FormulaInput = Pick<Profile, 'weightLb' | 'heightIn' | 'age' | 'sex' | 'activity'> & { bodyFat?: number | null };

/**
 * Resting burn × activity multiplier. With a body-fat %, Katch–McArdle (from lean mass), which is
 * usually closer for people who know it; otherwise Mifflin–St Jeor.
 */
export function formulaParts(p: FormulaInput) {
  const kg = p.weightLb * 0.453592;
  const bf = Number(p.bodyFat);
  const lean = bf >= 3 && bf <= 60;
  const bmr = lean ? 370 + 21.6 * kg * (1 - bf / 100) : 10 * kg + 6.25 * p.heightIn * 2.54 - 5 * p.age + (p.sex === 'm' ? 5 : -161);
  return { bmr: Math.round(bmr), burn: Math.round(bmr * p.activity), method: lean ? ('katch' as const) : ('mifflin' as const) };
}
export const formulaBurn = (p: FormulaInput): number => formulaParts(p).burn;

export const dailyBurn = (p: Profile) => p.burnOverride ?? formulaBurn(p);

/**
 * Lowest daily intake the app will plan for: 1,000 (women) / 1,200 (men), the low end of the
 * NIH low-calorie diet range (1,000–1,200 for women, 1,200–1,600 for men).
 */
export const minIntake = (sex: Sex) => (sex === 'm' ? 1200 : 1000);
/** Below this, protein and nutrients get harder to cover; shown as a note, not a limit. */
export const lowIntake = (sex: Sex) => (sex === 'm' ? 1500 : 1200);

/** Max daily deficit: about 1% of body weight per week. */
export const maxDeficit = (weightLb: number) => Math.round((weightLb * 0.01 * KCAL_PER_LB) / 7);

/** Weight at a BMI of 18.5 for a height, the lowest goal we accept. */
export const minGoalLb = (heightIn: number) => Math.ceil((18.5 * heightIn * heightIn) / 703);

const fmtK = (n: number) => Math.round(n).toLocaleString('en-US');

export type ProfileCheck =
  | { ok: true; burn: number; note?: string }
  | { ok: false; burn: number; reason: string };

/** Body stats only (used when the goal is set separately, in Settings > Mode). */
export function checkStats(p: Pick<Profile, 'weightLb' | 'heightIn' | 'age'>) {
  if (!(p.weightLb > 50 && p.weightLb < 1000 && p.heightIn > 36 && p.heightIn < 108 && p.age >= 18 && p.age <= 120)) {
    return { ok: false as const, reason: 'Fill in every field. Calorie Countdown is for adults 18 and over.' };
  }
  return { ok: true as const };
}

/** Safety rules for a profile. The app refuses to save one that fails. */
export function checkProfile(p: Profile): ProfileCheck {
  const burn = dailyBurn(p);
  if (!(p.weightLb > 50 && p.goalLb > 50 && p.heightIn > 36 && p.age >= 18 && p.deficitTarget > 0)) {
    return { ok: false, burn, reason: 'Fill in every field. Calorie Countdown is for adults 18 and over.' };
  }
  if (p.goalLb >= p.weightLb) return { ok: false, burn, reason: 'Goal must be below your current weight.' };
  const floor = minGoalLb(p.heightIn);
  if (p.goalLb < floor) {
    return { ok: false, burn, reason: `For your height, a goal under ${floor} lb would be underweight (BMI below 18.5). Set ${floor} lb or more.` };
  }
  const max = maxDeficit(p.weightLb);
  if (p.deficitTarget > max) {
    return { ok: false, burn, reason: `That's faster than about 1% of body weight a week. Keep the deficit at ${max} or less.` };
  }
  const intake = burn - p.deficitTarget;
  const lowest = Math.round(burn - minIntake(p.sex));
  if (intake < minIntake(p.sex)) {
    return {
      ok: false, burn,
      reason: lowest > 0
        ? `That would mean eating about ${Math.round(intake)} a day. The lowest the app plans for is ${fmtK(minIntake(p.sex))}, so with a burn of about ${fmtK(burn)} the deficit can go up to ${lowest}. Logging exercise adds room on top.`
        : `With a burn of about ${fmtK(burn)}, the app can’t plan a food deficit without going under ${fmtK(minIntake(p.sex))} a day. Logged exercise creates the deficit instead.`,
    };
  }
  const note = intake < lowIntake(p.sex)
    ? `Below ${fmtK(lowIntake(p.sex))} a day, protein and nutrients get harder to hit, so keep an eye on the Report tab.`
    : undefined;
  return { ok: true, burn, note };
}

const sum = (xs: Entry[], kind: Entry['kind']) => xs.reduce((a, e) => (e.kind === kind ? a + e.kcal : a), 0);
export const eaten = (d?: DayLog) => (d ? sum(d.entries, 'food') : 0);
export const exercised = (d?: DayLog) => (d ? sum(d.entries, 'exercise') : 0);
export const hasFood = (d?: DayLog) => !!d && d.entries.some((e) => e.kind === 'food');

/**
 * How a day went, from the clock's value (kcal still to go to the day's target):
 * 'goal' = reached the target; 'partial' = the right side of maintenance but short of the target;
 * 'miss' = the wrong side of maintenance. For a cut or goal weight (target ≥ 0) that means
 * green = hit the deficit, teal = still a deficit, red = surplus. For a bulk (target < 0, a surplus
 * goal) it flips: green = hit the surplus, teal = ate at least maintenance, red = a deficit.
 */
export type DayGrade = 'goal' | 'partial' | 'miss';
export function dayGrade(value: number, target: number): DayGrade {
  if (target < 0) return value >= 0 ? 'goal' : value >= target ? 'partial' : 'miss';
  return value <= 0 ? 'goal' : value <= target ? 'partial' : 'miss';
}
/** The real deficit (negative) or surplus (positive) against burn, from the clock's value. */
export const netVsBurn = (value: number, target: number) => value - target;

/**
 * A finished day's final clock value for display: what was logged, or, for a day with nothing
 * logged, maintenance (eating exactly your burn, so the clock ends at the target). `assumed` marks
 * the guess. Days marked 'skip' stay empty.
 */
export function endOfDayAssumed(p: Profile, d: DayLog | undefined): { value: number; assumed: boolean } | null {
  const v = endOfDayLogged(p, d);
  if (v != null) return { value: v, assumed: false };
  if (d?.status === 'skip') return null;
  return { value: p.deficitTarget - exercised(d), assumed: true };
}

/* ---------------- the daily clock ---------------- */

/**
 * The daily clock starts each midnight at the deficit target and ticks down at the
 * burn rate. Food adds to it, exercise takes it off. Ending the day at ≤ 0 means the
 * deficit was made.
 */
export function todayClock(p: Profile, today: DayLog | undefined, now: Date) {
  const burn = dailyBurn(p);
  const frac = dayFraction(now, p.dayStartHour ?? 0);
  const value = p.deficitTarget - burn * frac + eaten(today) - exercised(today);
  const burnLeft = burn * (1 - frac);
  /** How much more can be eaten today and still finish at zero. */
  const roomToEat = burnLeft - value;
  /** Where the clock ends the day if nothing more is eaten or logged. */
  const endIfDone = value - burnLeft;
  return { value, frac, burnLeft, roomToEat, endIfDone, perSecond: burn / 86400 };
}

/** Final clock number of a finished day, from what was logged. Null if no food was logged. */
export function endOfDayLogged(p: Profile, d: DayLog | undefined): number | null {
  if (!hasFood(d) && d?.status !== 'fast') return null; // a fast counts as a logged day with nothing eaten
  return p.deficitTarget - (dailyBurn(p) + exercised(d) - eaten(d));
}

/* ---------------- weight trend ---------------- */

/** How far each weigh-in moves the trend toward the reading. */
export const TREND_ALPHA = 0.1;

/**
 * Smoothed "trend weight" per day. Each weigh-in moves the trend 10% of the way toward
 * the reading (so a 3 lb water swing moves it 0.3 lb), and the change between weigh-ins
 * is spread evenly across the days in between. Days before the first or after the last
 * weigh-in have no trend.
 */
export function trendWeights(days: Days): Record<string, number> {
  const keys = Object.keys(days)
    .filter((k) => days[k].weightLb)
    .sort();
  const out: Record<string, number> = {};
  if (!keys.length) return out;
  let t = days[keys[0]].weightLb!;
  const pts = keys.map((k, i) => {
    if (i) t = t + TREND_ALPHA * (days[k].weightLb! - t);
    return [k, t] as const;
  });
  out[pts[0][0]] = pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [k0, t0] = pts[i - 1];
    const [k1, t1] = pts[i];
    const n = daysBetween(k0, k1);
    for (let j = 1; j <= n; j++) out[addDays(k0, j)] = t0 + ((t1 - t0) * j) / n;
  }
  return out;
}

/** Final clock number of a day as the scale saw it: target minus the deficit the trend shows. */
export function endOfDayScale(p: Profile, trend: Record<string, number>, k: string): number | null {
  const prev = trend[addDays(k, -1)];
  const cur = trend[k];
  if (prev == null || cur == null) return null;
  return p.deficitTarget - (prev - cur) * KCAL_PER_LB;
}

/**
 * Real daily burn implied by the scale: average logged intake (net of exercise) plus the
 * deficit the trend weight shows, over the last `window` days. Needs 10+ days with food
 * logged and a trend across them.
 */
export function calibrateBurn(days: Days, todayKey: string, window = 28) {
  const trend = trendWeights(days);
  const ks: string[] = [];
  for (let i = window; i >= 1; i--) {
    const k = addDays(todayKey, -i);
    if (trend[k] != null && trend[addDays(k, -1)] != null) ks.push(k);
  }
  const logged = ks.filter((k) => hasFood(days[k]));
  if (logged.length < 10) return null;
  const lostLb = trend[addDays(ks[0], -1)] - trend[ks[ks.length - 1]];
  const deficitPerDay = (lostLb * KCAL_PER_LB) / ks.length;
  const intake = logged.reduce((a, k) => a + eaten(days[k]) - exercised(days[k]), 0) / logged.length;
  return { realBurn: Math.round((intake + deficitPerDay) / 10) * 10, days: ks.length, lostLb, deficitPerDay };
}

/* ---------------- the overall clock ---------------- */

/**
 * Calories left to the goal weight, live. Starts from the latest trend weight, then
 * subtracts each day's deficit since that weigh-in (logged if food was logged, the
 * target otherwise) and today's deficit so far.
 */
/** The most recent weigh-in on or before day `k` (falls back to the profile weight). */
export function latestWeight(p: Pick<Profile, 'weightLb'>, days: Days, k: string): { lb: number; day: string | null } {
  let best: string | null = null;
  for (const d of Object.keys(days)) if (d <= k && days[d].weightLb && (!best || d > best)) best = d;
  return best ? { lb: days[best].weightLb!, day: best } : { lb: p.weightLb, day: null };
}

/** `useScale` false (trend weight still locked) paces the goal date on the target deficit. */
export function overallClock(p: Profile, days: Days, now: Date, useScale = true) {
  const tk = todayKey(p, now);
  const trend = trendWeights(days);
  const weighKeys = Object.keys(days)
    .filter((k) => days[k].weightLb)
    .sort();
  const last = weighKeys[weighKeys.length - 1];
  // Start from the latest actual weigh-in (today's entry wins), not the smoothed trend
  const fromLb = last ? days[last].weightLb! : p.weightLb;
  let since = 0;
  if (last) {
    for (let k = addDays(last, 1); k < tk; k = addDays(k, 1)) {
      const d = days[k];
      since += hasFood(d) ? dailyBurn(p) + exercised(d) - eaten(d) : p.deficitTarget;
    }
  }
  const t = todayClock(p, days[tk], now);
  const todaySoFar = p.deficitTarget - t.value; // deficit achieved so far today
  const remaining = Math.max(0, (fromLb - p.goalLb) * KCAL_PER_LB - since - todaySoFar);

  const startLb = weighKeys.length ? days[weighKeys[0]].weightLb! : p.weightLb;
  const lbToGo = remaining / KCAL_PER_LB;
  const progress = Math.min(1, Math.max(0, (startLb - p.goalLb - lbToGo) / Math.max(0.1, startLb - p.goalLb)));

  const cal = useScale ? calibrateBurn(days, tk) : null;
  const pacePerDay = cal ? Math.max(50, cal.deficitPerDay) : p.deficitTarget;
  const goalDate = new Date(now.getTime() + (remaining / pacePerDay) * DAY_MS);
  return { remaining, lbToGo, progress, pacePerDay, paceFromScale: !!cal, goalDate, trendLb: fromLb };
}

/* ---------------- meals and quick adds ---------------- */

/** Meal that fits a time of day: breakfast before 11, lunch before 4pm, dinner before 9pm, snack otherwise. */
export function mealForTime(d: Date): Meal {
  const h = d.getHours();
  if (h >= 4 && h < 11) return 'breakfast';
  if (h >= 11 && h < 16) return 'lunch';
  if (h >= 16 && h < 21) return 'dinner';
  return 'snack';
}

/** Meal of a food entry; older entries without one are placed by the time they were logged. */
export const mealOf = (e: Entry): Meal => e.meal ?? mealForTime(new Date(e.at));

export function mealTotals(d?: DayLog): Record<Meal, number> {
  const t: Record<Meal, number> = { breakfast: 0, lunch: 0, dinner: 0, snack: 0 };
  for (const e of d?.entries ?? []) if (e.kind === 'food') t[mealOf(e)] = (t[mealOf(e)] ?? 0) + e.kcal;
  return t;
}

const SPLIT: Record<Meal, number> = { breakfast: 0.25, lunch: 0.35, dinner: 0.3, snack: 0.1 };
const round50 = (n: number) => Math.max(50, Math.round(n / 50) * 50);

/**
 * One quick-add per meal: what was eaten at that meal on the most recent day with food logged
 * (usually yesterday); otherwise a share of the planned daily intake.
 */
export function suggestedMeals(p: Profile, days: Days, todayKey: string) {
  let ref: DayLog | undefined;
  let refKey: string | null = null;
  for (let i = 1; i <= 7; i++) {
    const k = addDays(todayKey, -i);
    if (hasFood(days[k])) {
      ref = days[k];
      refKey = k;
      break;
    }
  }
  const totals = mealTotals(ref);
  const intake = Math.max(0, dailyBurn(p) - p.deficitTarget);
  return MEALS.map(({ value, label }) => {
    const past = totals[value];
    return past > 0
      ? { meal: value, label, kcal: past, fromHistory: true, refKey }
      : { meal: value, label, kcal: round50(intake * (SPLIT[value] ?? 0)), fromHistory: false, refKey };
  });
}

/** Workouts from the most recent day with any logged, else sensible defaults. */
export function suggestedWorkouts(days: Days, todayKey: string) {
  for (let i = 1; i <= 7; i++) {
    const d = days[addDays(todayKey, -i)];
    const ex = (d?.entries ?? []).filter((e) => e.kind === 'exercise');
    if (ex.length) {
      const seen = new Set<string>();
      return ex
        .map((e) => ({ label: e.label || 'Workout', kcal: e.kcal }))
        .filter((w) => (seen.has(`${w.label}|${w.kcal}`) ? false : (seen.add(`${w.label}|${w.kcal}`), true)))
        .slice(0, 4)
        .map((w) => ({ ...w, fromHistory: true }));
    }
  }
  return [
    { label: 'Walk 30m', kcal: 120, fromHistory: false },
    { label: 'Run 30m', kcal: 300, fromHistory: false },
    { label: 'Lift', kcal: 200, fromHistory: false },
  ];
}
