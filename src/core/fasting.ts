/**
 * Fasting, worked out from the log: a fast runs from the last food logged to the next food logged.
 * It belongs to the day it is broken on. Nothing to start or stop.
 */
import { addDays, type Days } from './clock.ts';

const LOOK_BACK = 14; // days searched for the meal before a fast

const foodTimes = (days: Days, k: string) => (days[k]?.entries ?? []).filter((e) => e.kind === 'food').map((e) => e.at);

/** The last food logged before `before` (ms), looking back from day k. */
export function lastFoodBefore(days: Days, k: string, before: number): number | null {
  for (let i = 0; i <= LOOK_BACK; i++) {
    const ts = foodTimes(days, addDays(k, -i)).filter((t) => t < before);
    if (ts.length) return Math.max(...ts);
  }
  return null;
}

/** The fast broken on day k: from the last food before it to the day's first food, in ms; null if there is none to measure. */
export function fastBrokenOn(days: Days, k: string): number | null {
  const ts = foodTimes(days, k);
  if (!ts.length) return null;
  const first = Math.min(...ts);
  const last = lastFoodBefore(days, addDays(k, -1), Infinity);
  return last == null || last >= first ? null : first - last;
}

/** How long since the last food, as of now (ms); null if nothing logged recently. */
export function fastingNow(days: Days, todayK: string, now: number): number | null {
  const last = lastFoodBefore(days, todayK, now);
  return last == null ? null : now - last;
}

/** "16h 20m" */
export function fastLabel(ms: number): string {
  const m = Math.floor(ms / 60_000);
  const h = Math.floor(m / 60);
  return h >= 48 ? `${Math.floor(h / 24)}d ${h % 24}h` : `${h}h ${String(m % 60).padStart(2, '0')}m`;
}
