/**
 * Went wild: a day (or night) you couldn't track. You describe what happened, AI turns it into an
 * itemized calorie estimate, and the lines are logged as food under the "Went wild" category.
 */
export const WILD = 'wild';
export const WILD_LABEL = 'Went wild';
export const WILD_MAX_TEXT = 2000;
/** Went wild covers at most a week at a time: nobody remembers more than that. */
export const WILD_MAX_DAYS = 7;

/** day: index into the days estimated (0 when there is one day). */
export type WildItem = { label: string; kcal: number; day?: number };
export type WildEstimate = { items: WildItem[]; low: number; high: number; note: string };

const dayIndex = (n: unknown, nDays: number) => (typeof n === 'number' && Number.isInteger(n) ? Math.max(0, Math.min(nDays - 1, n)) : 0);
const clampKcal = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(5000, Math.round(n))) : 0);

/** Tidy an estimate from the server or the model: at most 30 named items, 0–5,000 kcal each, a sane range. */
export function cleanEstimate(raw: unknown, nDays = 1): WildEstimate | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const items = (Array.isArray(r.items) ? r.items : [])
    .map((x) => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {}))
    .map((x) => ({ label: String(x.label ?? '').trim().slice(0, 120), kcal: clampKcal(x.kcal), ...(nDays > 1 ? { day: dayIndex(x.day, nDays) } : {}) }))
    .filter((x) => x.label && x.kcal > 0)
    .slice(0, 30 * Math.max(1, Math.min(nDays, WILD_MAX_DAYS)));
  if (!items.length) return null;
  const total = wildTotal(items);
  let low = clampKcal(r.low), high = clampKcal(r.high);
  if (!(low > 0 && low <= total)) low = Math.round(total * 0.85);
  if (!(high >= total)) high = Math.round(total * 1.2);
  return { items, low, high, note: String(r.note ?? '').trim().slice(0, 300) };
}

export const wildTotal = (items: WildItem[]) => items.reduce((a, x) => a + x.kcal, 0);

/**
 * Days with nothing logged since you last tracked: every day from the day after your last logged (or answered)
 * day through yesterday that has no food and no Fasted/Don't count mark. Empty unless at least one whole day
 * is missing and you were tracking within the last 30 days.
 */
export function missedDays(
  days: Record<string, { entries: { kind: string }[]; status?: string } | undefined>,
  todayK: string, answered: string | null | undefined, addDays: (k: string, n: number) => string,
): string[] {
  const out: string[] = [];
  for (let k = addDays(todayK, -1), i = 0; i < 30; k = addDays(k, -1), i++) {
    if (answered && k <= answered) return [];
    const d = days[k];
    if (d && (d.status || d.entries.some((e) => e.kind === 'food'))) return out.reverse();
    out.push(k);
  }
  return [];
}
