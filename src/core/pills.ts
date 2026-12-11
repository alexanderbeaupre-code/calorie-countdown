/**
 * Quick-pick pills for Move, Biometrics and Notes: one saved list per section, in your order.
 * Every pill can be removed, defaults included. Before a list is saved, it is the defaults plus
 * any pills added under the older "extras only" setting.
 */
export type PillLists = { move?: string[]; bio?: string[]; note?: string[] };

export function pillList(saved: string[] | null | undefined, defaults: string[], extras: string[] = [], valid: (k: string) => boolean = () => true): string[] {
  const base = Array.isArray(saved) ? saved : [...defaults, ...extras.filter((k) => !defaults.includes(k))];
  return base.filter((k, i) => valid(k) && base.indexOf(k) === i);
}

/** Move the pill at `from` to position `to`. */
export function movePill<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length) return list;
  const out = [...list];
  const [x] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, x);
  return out;
}
