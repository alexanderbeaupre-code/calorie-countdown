/**
 * The meal plan: a time and a calorie size for breakfast, lunch, snack and dinner. The Next meal
 * clock counts down to each one: a meal's calories build up between the meal before it and its own
 * time (the first meal builds overnight from last night's final meal). Eating adds calories back,
 * logged exercise counts as earned right away and is shared out over the meals still ahead.
 * Your own meals (e.g. "Dessert") can join the plan with their own time and size.
 */
import { dailyBurn, dayStart, eaten, exercised, mealOf, mealTotals, todayKey, type DayLog, type MealDef, type Profile } from './clock.ts';

export type PlanMeal = string; // breakfast, lunch, snack, dinner, or one of your own meals
export type MealSlot = { at: number; kcal: number; label?: string; today?: boolean }; // at = minutes after midnight; today = added on the Clock for one day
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

/** A new meal of your own starts at 9 PM with 150 kcal until you set it. */
export const NEW_MEAL_SLOT: MealSlot = { at: 1260, kcal: 150 };

/** The saved plan with defaults filled in, plus your own meals (`custom`) with their labels. */
export function mealPlanOf(
  p: { mealPlan?: Partial<MealPlan> | null; dayOrder?: { day: string; keys: string[] } | null; dayMeals?: { day: string; items: { key: string; label: string; at: number }[] } | null } | null | undefined,
  custom: MealDef[] = [], day?: string,
): MealPlan {
  const out = {} as MealPlan;
  for (const { key, label } of PLAN_MEALS) out[key] = { ...DEFAULT_PLAN[key], ...(p?.mealPlan?.[key] ?? {}), label };
  for (const m of custom) if (!out[m.value]) out[m.value] = { ...NEW_MEAL_SLOT, ...(p?.mealPlan?.[m.value] ?? {}), label: m.label };
  // meals added on the Clock for one day: no planned size, so what you eat there counts as over
  if (day && p?.dayMeals?.day === day) for (const m of p.dayMeals.items) if (!out[m.key]) out[m.key] = { at: m.at, kcal: 0, label: m.label, today: true };
  return day && p?.dayOrder?.day === day ? reorderTimes(out, p.dayOrder.keys) : out;
}

/**
 * Put meals in a new order by trading their time slots: the meals named in `order` take those meals' own
 * times, earliest first, in that order. Sizes stay with each meal; meals not named keep their times.
 */
export function reorderTimes(plan: MealPlan, order: string[]): MealPlan {
  const keys = order.filter((k, i) => plan[k] && order.indexOf(k) === i);
  const times = keys.map((k) => plan[k].at).sort((a, b) => a - b);
  const out = { ...plan };
  keys.forEach((k, i) => { out[k] = { ...plan[k], at: times[i] }; });
  return out;
}

/** The plan as a list in time order. */
export function planList(plan: MealPlan): { key: PlanMeal; label: string; at: number; kcal: number; today?: boolean }[] {
  return Object.entries(plan)
    .map(([key, m]) => ({ key, label: m.label ?? PLAN_MEALS.find((x) => x.key === key)?.label ?? key, at: m.at, kcal: m.kcal, today: m.today }))
    .sort((a, b) => a.at - b.at);
}

/** The food pills: the plan's meals (skipped ones left out unless something is logged there), in time order. */
export function mealPills(plan: MealPlan, logged: Record<string, number> = {}, hidden: string[] = []) {
  return planList(plan).filter((m) => (logged[m.key] ?? 0) > 0 || ((m.kcal > 0 || m.today) && !hidden.includes(m.key)));
}

/** The meal to log to at a time: the latest planned meal whose time is within the next hour, else the first. */
export function planMealAt(plan: MealPlan, now: Date): PlanMeal {
  const list = mealPills(plan);
  if (!list.length) return 'snack';
  const min = now.getHours() * 60 + now.getMinutes() + 60;
  return [...list].reverse().find((m) => m.at <= min)?.key ?? list[0].key;
}

/** Today's clock time T (minutes after midnight) as epoch ms, inside the app day that contains `now`. */
export function atMinute(p: Pick<Profile, 'dayStartHour'>, now: Date, T: number) {
  const sh = p.dayStartHour ?? 0;
  const a = new Date(dayStart(now, sh));
  a.setMinutes(a.getMinutes() + ((T - sh * 60 + 1440) % 1440));
  return a.getTime();
}

export type PlannedMeal = { key: PlanMeal; label: string; at: number; kcal: number; planned: number; t: number; logged: number; closed: boolean; boost?: number };

/**
 * Closing a meal settles it at what was logged for it. The difference from its size moves to the
 * meals still open after it, in proportion to their sizes: calories left over make them bigger,
 * going over makes them smaller (never below zero). Meals are settled in time order.
 */
export function settleClosed(meals: PlannedMeal[]): PlannedMeal[] {
  const out = meals.map((m) => ({ ...m }));
  out.forEach((m, i) => {
    if (!m.closed) return;
    let carry = m.kcal - m.logged;
    m.kcal = m.logged;
    const ahead = out.slice(i + 1).filter((x) => !x.closed);
    if (!ahead.length || !carry) return;
    const base = ahead.reduce((a, x) => a + x.kcal, 0);
    ahead.forEach((x, j) => {
      const share = base > 0 ? (carry * x.kcal) / base : carry / ahead.length;
      x.kcal = Math.max(0, x.kcal + share);
      if (j === ahead.length - 1) carry = 0;
    });
  });
  return out;
}

/** Whether a meal is still ahead: nothing logged, not closed, and not more than 90 minutes past its time. */
export const isOpen = (m: PlannedMeal, t: number) => !m.logged && !m.closed && m.kcal > 0 && t < m.t + 90 * 60_000;

/**
 * Workouts add to the meals still ahead, in proportion to their sizes (`boost`), so the rest of the
 * day grows to match. With no meal ahead, the calories stay as left over for the day.
 */
export function shareWorkouts(meals: PlannedMeal[], moved: number, t: number): PlannedMeal[] {
  const ahead = meals.filter((m) => isOpen(m, t));
  const base = ahead.reduce((a, m) => a + m.kcal, 0);
  if (!(moved > 0) || !ahead.length) return meals;
  return meals.map((m) => {
    if (!ahead.includes(m)) return m;
    const boost = base > 0 ? (moved * m.kcal) / base : moved / ahead.length;
    return { ...m, kcal: m.kcal + boost, boost };
  });
}

/** The meal you chose to wait for today, if any. */
export const waitingOn = (p: Pick<Profile, 'waitMeal'>, day: string): string | null => (p.waitMeal?.day === day ? p.waitMeal.key : null);

/** The keys of today's closed meals. */
export const closedOn = (p: Pick<Profile, 'closedMeals'>, day: string): string[] => (p.closedMeals?.day === day ? p.closedMeals.keys : []);

/** The plan's meals in time order (0-calorie meals skipped), with today's times and what's logged. */
export function plannedMeals(plan: MealPlan, p: Profile, d: DayLog | undefined, now: Date, closed: string[] = []) {
  const logged = mealTotals(d);
  const meals = shareWorkouts(settleClosed(
    planList(plan).map(({ key, label, at, kcal }) => ({ key, label, at, kcal, planned: kcal, t: atMinute(p, now, at), logged: logged[key] ?? 0, closed: closed.includes(key) }))
      .filter((m) => m.kcal > 0),
  ), exercised(d), now.getTime());
  const total = meals.reduce((a, m) => a + m.kcal, 0);
  // The first meal starts building from last night's final meal
  const start = meals.length ? Math.min(meals[meals.length - 1].t - 86_400_000, meals[0].t - 3_600_000) : 0;
  return { meals, total, start };
}

/** Daily target to eat: burn minus the deficit target (logged exercise adds to it). */
export const dailyEatTarget = (p: Profile) => dailyBurn(p) - p.deficitTarget;

/** Where the Next meal clock stands. `p` is today's profile (burn and target in force). */
export function nextMeal(plan: MealPlan, p: Profile, d: DayLog | undefined, now: Date, closed: string[] = [], wait: string | null = null) {
  const { meals, start } = plannedMeals(plan, p, d, now, closed);
  const budget = dailyEatTarget(p) + exercised(d);
  const ate = eaten(d);
  const moved = exercised(d);
  const left = budget - ate;
  const t = now.getTime();
  // Calories build on the plan's own sizes and times; closing a meal only changes how they are shared out
  const earnedAt = (x: number) => {
    let c = 0;
    for (let i = 0; i < meals.length; i++) {
      const m = meals[i];
      const from = i ? meals[i - 1].t : start;
      if (x >= m.t) c += m.planned;
      else {
        if (x > from) c += (m.planned * (x - from)) / (m.t - from);
        break;
      }
    }
    return c;
  };
  const open = (m: PlannedMeal) => isOpen(m, t);
  const next = meals.find(open) ?? null;
  // what closing earlier meals and workouts moved onto the meals after the next one is held back for them
  const reserved = next ? meals.filter((m) => !m.closed && m.t > next.t).reduce((a, m) => a + m.kcal - m.planned, 0) : 0;
  const avail = earnedAt(t) - ate + moved - reserved;
  // Ready as soon as the planned size is affordable; calories moved onto it by closing earlier
  // meals keep building until its time (`full`). A meal made smaller by closing is ready at its new size.
  const full = next ? Math.max(0, Math.min(next.kcal, left)) : 0;
  const want = next ? Math.min(full, next.planned + (next.boost ?? 0)) : 0;
  let ready: number | null = null;
  if (next && avail < want && meals.length) {
    for (let x = t; x <= meals[meals.length - 1].t; x += 60_000) {
      if (earnedAt(x) - ate + moved - reserved >= want) {
        ready = x;
        break;
      }
    }
  }
  const after = next ? meals.filter((m) => open(m) && m.t > next.t)[0] ?? null : null;
  const boosted = meals.filter((m) => (m.boost ?? 0) >= 1);
  // Waiting for the planned time: the clock counts down what is still to be earned by then
  if (next && wait === next.key && t < next.t) {
    return { meals, next, after, left, avail, want, full, value: Math.max(1, earnedAt(next.t) - earnedAt(t)), ready: next.t, moved, boosted, waiting: true };
  }
  return { meals, next, after, left, avail, want, full, value: want - avail, ready, moved, boosted, waiting: false };
}

export type SkipHow = 'spread' | 'next' | 'bank';
export type Skipped = { day: string; items: { key: string; how: SkipHow }[] } | null | undefined;

/** Where a meal's leftover or overage, or a workout's calories, go: the next meal, spread over the meals ahead, or the bank. */
export type Flow = { under: SkipHow; over: SkipHow; move: SkipHow; overflow?: Overflow };
/** When an overage set to Next would empty the next meal: ask, skip that meal (roll on), spread, or bank. */
export type Overflow = 'ask' | 'skip' | 'spread' | 'bank';
export const DEFAULT_FLOW: Flow = { under: 'next', over: 'spread', move: 'bank', overflow: 'ask' };
/** Today's choices that differ from the defaults, by meal key or workout entry id. */
export type DayUse = { day: string; items: Record<string, SkipHow> } | null | undefined;

/**
 * The Next meal clock. Each meal happens at its set time and settles on its own: you log food to it (at once),
 * or you mark it skipped. Nothing skips on its own: a meal whose time has passed with nothing logged stays
 * `pending`, its calories held for it, until you log it or skip it.
 * A settled meal's leftover (or its whole size, when skipped) or overage goes where its row says: onto the
 * next meal, spread over the meals ahead by size, or into the bank ("eat anytime"; an overage set to Bank is
 * paid from it, and the bank can go below zero). Each workout does the same. Defaults come from `p.flow`;
 * today's taps are in `p.dayUse`. The clock counts down the calories still building until the next meal's time.
 */
export function mealClock(plan: MealPlan, p: Profile, d: DayLog | undefined, now: Date, opts: { skipped?: Skipped; use?: DayUse; flow?: Flow } = {}) {
  const t = now.getTime();
  const day = todayKey(p, now);
  const skipped = 'skipped' in opts ? opts.skipped : p.skipped;
  const useRec = 'use' in opts ? opts.use : p.dayUse;
  const flow = { ...DEFAULT_FLOW, ...(p.flow ?? {}), ...(opts.flow ?? {}) };
  const skips = skipped?.day === day ? skipped.items : [];
  const chosen = useRec?.day === day ? useRec.items : {};
  const logged = mealTotals(d);
  const list = planList(plan).filter((m) => m.kcal > 0 || m.today || (logged[m.key] ?? 0) > 0);
  const base = list.map(({ key, label, at, kcal }) => {
    const lg = logged[key] ?? 0;
    const skip = lg > 0 ? undefined : skips.find((x) => x.key === key);
    return {
      key, label, at, kcal, planned: kcal, t: atMinute(p, now, at), logged: lg, skipped: !!skip, closed: lg > 0 || !!skip,
      pending: false, prelogged: 0, diff: 0, how: undefined as SkipHow | undefined, chosen: false, emptied: [] as string[], adds: {} as Record<string, number>,
    };
  });
  // food logged ahead of time sets its meal's size; the difference is shared over the other open meals by size
  let carry = 0;
  for (const e of d?.planned ?? []) {
    const m = base.find((x) => x.key === mealOf(e));
    if (m && !m.closed) m.prelogged += e.kcal;
  }
  for (const m of base) if (m.prelogged > 0) { carry += m.kcal - m.prelogged; m.kcal = m.prelogged; }
  // a meal is pending once a later meal's time has come and it still has nothing logged and no skip
  base.forEach((m, i) => { m.pending = !m.closed && base.slice(i + 1).some((x) => t >= x.t); });
  const openAll = base.filter((m) => !m.closed && !m.pending);
  const flex0 = openAll.some((m) => !m.prelogged) ? openAll.filter((m) => !m.prelogged) : openAll;
  const flex0Kcal = flex0.reduce((a, m) => a + m.kcal, 0);
  if (carry && flex0.length) for (const m of flex0) m.kcal = Math.max(0, m.kcal + (flex0Kcal > 0 ? (carry * m.kcal) / flex0Kcal : carry / flex0.length));

  let bank = 0;
  // send `amount` (negative = take away) to the meals in `rest`; what can't land goes to the bank
  // Next rolls forward: an overage empties the next meal, then takes from the one after, and so on.
  // Returns the meals it emptied. What can't land anywhere goes to the bank.
  // `src` names where the calories came from, so a meal can show what changed its size
  const send = (amount: number, how: SkipHow, rest: typeof base, src = ''): string[] => {
    const emptied: string[] = [];
    const note = (m: (typeof base)[number], delta: number) => { if (src && Math.abs(delta) >= 0.5) m.adds[src] = (m.adds[src] ?? 0) + delta; };
    const live = rest.filter((m) => m.kcal > 0.5 || amount > 0);
    if (how === 'bank' || !live.length) { bank += amount; return emptied; }
    if (how === 'next') {
      if (amount >= 0) { live[0].kcal += amount; note(live[0], amount); return emptied; }
      let a = amount;
      for (const m of live) {
        const take = Math.min(m.kcal, -a);
        m.kcal -= take;
        note(m, -take);
        a += take;
        if (m.kcal < 0.5) { m.kcal = 0; emptied.push(m.key); }
        if (a > -0.5) break;
      }
      if (a < -0.5) bank += a;
      return emptied;
    }
    const total = live.reduce((x, m) => x + m.kcal, 0);
    for (const m of live) {
      const share = total > 0 ? (amount * m.kcal) / total : amount / live.length;
      const nextKcal = m.kcal + share;
      if (nextKcal < 0.5) { bank += Math.min(0, nextKcal); note(m, -m.kcal); m.kcal = 0; emptied.push(m.key); } else { note(m, share); m.kcal = nextKcal; }
    }
    return emptied;
  };
  // A leftover goes forward to later meals that haven't settled yet, even ones already logged, so a meal
  // you pushed calories into settles against its new size. Workouts land on meals not yet eaten when the
  // workout was logged. Overages settle last, against meals still open.
  const settled = new Set<string>();
  const firstFood: Record<string, number> = {};
  for (const e of d?.entries ?? []) if (e.kind === 'food') { const k = mealOf(e); firstFood[k] = Math.min(firstFood[k] ?? Infinity, e.at); }
  const settle = (m: (typeof base)[number], i: number) => {
    const diff = m.kcal - m.logged; // + under, − over (a skipped meal is all under)
    const pick = chosen[m.key] ?? skips.find((x) => x.key === m.key && m.skipped)?.how;
    m.how = pick ?? (diff >= 0 ? flow.under : flow.over);
    m.chosen = !!chosen[m.key];
    // an overage too big for the next meal follows the overflow default unless you chose for this meal
    if (!pick && m.how === 'next' && diff < 0 && (flow.overflow === 'spread' || flow.overflow === 'bank')) {
      const first = base.slice(i + 1).find((x) => !x.closed && !x.pending && x.kcal > 0.5);
      if (first && first.kcal < -diff) m.how = flow.overflow;
    }
    m.diff = diff;
    m.kcal = m.logged;
    settled.add(m.key);
    const rest = base.slice(i + 1).filter((x) => !x.pending && (diff >= 0 ? !settled.has(x.key) : !x.closed));
    if (Math.abs(diff) >= 0.5) m.emptied = send(diff, m.how, rest, m.label.toLowerCase());
  };
  base.forEach((m, i) => { if (m.closed && m.kcal - m.logged >= 0) settle(m, i); });
  // each workout goes where its row says (the bank by default)
  const workouts = (d?.entries ?? []).filter((e) => e.kind === 'exercise').map((e) => ({ id: e.id, at: e.at, kcal: e.kcal, label: (e.label || 'workout').split(',')[0].trim().toLowerCase(), how: chosen[e.id] ?? flow.move }));
  for (const w of workouts) {
    send(w.kcal, w.how, base.filter((m) => !m.pending && !settled.has(m.key) && (!m.closed || (firstFood[m.key] ?? Infinity) > w.at) && (m.kcal >= 0.5 || m.prelogged > 0 || m.closed)), w.label);
  }
  base.forEach((m, i) => { if (m.closed && !settled.has(m.key)) settle(m, i); });
  const open = base.filter((m) => !m.closed && !m.pending && (m.kcal >= 0.5 || m.prelogged > 0));
  const moved = exercised(d);
  const meals = base;
  const left = dailyEatTarget(p) + moved - eaten(d);
  const next = open[0] ?? null;
  const i = next ? meals.indexOf(next) : -1;
  // calories build evenly from the previous meal's time (last night's final meal for the first)
  // a meal eaten before its time starts the next build when it was eaten, so the clock never sits still
  const ateAt = (key: string) => Math.max(0, ...(d?.entries ?? []).filter((e) => e.kind === 'food' && mealOf(e) === key).map((e) => e.at));
  // the previous meal is the last one eaten or skipped before it; meals emptied to 0 don't count
  const prev = i > 0 ? [...meals.slice(0, i)].reverse().find((m) => m.closed) : undefined;
  const from = prev ? Math.min(prev.t, ateAt(prev.key) || Infinity) : next ? Math.min(meals[meals.length - 1].t - 86_400_000, next.t - 3_600_000) : t;
  const span = next ? Math.max(1, next.t - from) : 1;
  const frac = next ? Math.min(1, Math.max(0, (t - from) / span)) : 1;
  const size = next ? Math.max(0, Math.min(next.kcal, left)) : 0;
  const toGo = next ? size * (1 - frac) : 0;
  return {
    meals, next, size, bank: Math.round(Math.min(bank, Math.max(0, left))), toGo, frac, due: !!next && t >= next.t, left, workouts, flow,
    pending: meals.filter((m) => m.pending), skipped: meals.filter((m) => m.skipped),
  };
}
