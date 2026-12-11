/**
 * Went wild: a day (or night) you couldn't track. You describe what happened, AI turns it into an
 * itemized calorie estimate, and the lines are logged as food under the "Went wild" category.
 */
export const WILD = 'wild';
export const WILD_LABEL = 'Went wild';
export const WILD_MAX_TEXT = 2000;

export type WildItem = { label: string; kcal: number };
export type WildEstimate = { items: WildItem[]; low: number; high: number; note: string };

const clampKcal = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(5000, Math.round(n))) : 0);

/** Tidy an estimate from the server or the model: at most 30 named items, 0–5,000 kcal each, a sane range. */
export function cleanEstimate(raw: unknown): WildEstimate | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const items = (Array.isArray(r.items) ? r.items : [])
    .map((x) => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {}))
    .map((x) => ({ label: String(x.label ?? '').trim().slice(0, 120), kcal: clampKcal(x.kcal) }))
    .filter((x) => x.label && x.kcal > 0)
    .slice(0, 30);
  if (!items.length) return null;
  const total = wildTotal(items);
  let low = clampKcal(r.low), high = clampKcal(r.high);
  if (!(low > 0 && low <= total)) low = Math.round(total * 0.85);
  if (!(high >= total)) high = Math.round(total * 1.2);
  return { items, low, high, note: String(r.note ?? '').trim().slice(0, 300) };
}

export const wildTotal = (items: WildItem[]) => items.reduce((a, x) => a + x.kcal, 0);
