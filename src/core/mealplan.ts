/**
 * The meal plan: a time and a calorie size for breakfast, lunch, snack and dinner. The Next meal
 * clock counts down to each one: a meal's calories build up between the meal before it and its own
 * time (the first meal builds overnight from last night's final meal). Eating adds calories back,
 * logged exercise counts as earned right away.
 */
import { dailyBurn, dayStart, eaten, exercised, mealTotals, type DayLog, type Profile } from './clock.ts';

export type PlanMeal = 'breakfast' | 'lunch' | 'snack' | 'dinner';
export type MealSlot = { at: number; kcal: number }; // at = minutes after midnight
export type MealPlan = Record<PlanMeal, MealSlot>;

export const PLAN_MEALS: { key: PlanMeal; label: string }[] = [
  { key: 'breakfast', label: 'Breakfast' },
  { key: 'lunch', label: 'Lunch' },
  { key: 'snack', label: 'Snack' },
  { key: 'dinner', label: 'Dinner' },
];
export const DEFAULT_PLAN: MealPlan = {
  breakfast: { at: 480, kcal: 400 },
  lunch: { at: 750, kcal: 550 },
  snack: { at: 930, kcal: 200 },
  dinner: { at: 1110, kcal: 650 },
};

/** The saved plan with defaults filled in. */
export function mealPlanOf(p: { mealPlan?: Partial<MealPlan> | null } | null | undefined): MealPlan {
  const out = {} as MealPlan;
  for (const { key } of PLAN_MEALS) out[key] = { ...DEFAULT_PLAN[key], ...(p?.mealPlan?.[key] ?? {}) };
  return out;
}

/** Today's clock time T (minutes after midnight) as epoch ms, inside the app day that contains `now`. */
export function atMinute(p: Pick<Profile, 'dayStartHour'>, now: Date, T: number) {
  const sh = p.dayStartHour ?? 0;
  const a = new Date(dayStart(now, sh));
  a.setMinutes(a.getMinutes() + ((T - sh * 60 + 1440) % 1440));
  return a.getTime();
}

export type PlannedMeal = { key: PlanMeal; label: string; at: number; kcal: number; t: number; logged: number };

/** The plan's meals in time order (0-calorie meals skipped), with today's times and what's logged. */
export function plannedMeals(plan: MealPlan, p: Profile, d: DayLog | undefined, now: Date) {
  const logged = mealTotals(d);
  const meals: PlannedMeal[] = PLAN_MEALS.map(({ key, label }) => ({ key, label, ...plan[key], t: atMinute(p, now, plan[key].at), logged: logged[key] ?? 0 }))
    .filter((m) => m.kcal > 0)
    .sort((a, b) => a.at - b.at);
  const total = meals.reduce((a, m) => a + m.kcal, 0);
  // The first meal starts building from last night's final meal
  const start = meals.length ? Math.min(meals[meals.length - 1].t - 86_400_000, meals[0].t - 3_600_000) : 0;
  return { meals, total, start };
}

/** Daily target to eat: burn minus the deficit target (logged exercise adds to it). */
export const dailyEatTarget = (p: Profile) => dailyBurn(p) - p.deficitTarget;

/** Where the Next meal clock stands. `p` is today's profile (burn and target in force). */
export function nextMeal(plan: MealPlan, p: Profile, d: DayLog | undefined, now: Date) {
  const { meals, start } = plannedMeals(plan, p, d, now);
  const budget = dailyEatTarget(p) + exercised(d);
  const ate = eaten(d);
  const moved = exercised(d);
  const left = budget - ate;
  const t = now.getTime();
  const earnedAt = (x: number) => {
    let c = 0;
    for (let i = 0; i < meals.length; i++) {
      const m = meals[i];
      const from = i ? meals[i - 1].t : start;
      if (x >= m.t) c += m.kcal;
      else {
        if (x > from) c += (m.kcal * (x - from)) / (m.t - from);
        break;
      }
    }
    return c;
  };
  const next = meals.find((m) => !m.logged && t < m.t + 90 * 60_000) ?? null;
  const avail = earnedAt(t) - ate + moved;
  const want = next ? Math.max(0, Math.min(next.kcal, left)) : 0;
  let ready: number | null = null;
  if (next && avail < want && meals.length) {
    for (let x = t; x <= meals[meals.length - 1].t; x += 60_000) {
      if (earnedAt(x) - ate + moved >= want) {
        ready = x;
        break;
      }
    }
  }
  const after = next ? meals.filter((m) => !m.logged && m.t > next.t && t < m.t + 90 * 60_000)[0] ?? null : null;
  return { meals, next, after, left, avail, want, value: want - avail, ready, moved };
}
