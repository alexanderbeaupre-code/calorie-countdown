/**
 * Keeping this device's unsent changes when the account's copy loads.
 */
import type { Days, Entry } from './clock.ts';

/** Entry ids to send or delete, and days whose weigh-in to send. */
export type Pending = { upsert: string[]; del: string[]; weights: string[] };
export const noPending: Pending = { upsert: [], del: [], weights: [] };

type Copy = { days: Days; pending?: Pending };

/** Find an entry and its day by id. */
export function findEntry(days: Days, id: string): [string, Entry] | null {
  for (const [k, d] of Object.entries(days)) {
    const e = d.entries.find((x) => x.id === id) ?? d.planned?.find((x) => x.id === id);
    if (e) return [k, e];
  }
  return null;
}

/** Server copy with this device's unsent changes applied on top. */
export function mergePending<T extends Copy>(server: T, local: Copy): T {
  const p = local.pending ?? noPending;
  if (!p.upsert.length && !p.del.length && !p.weights.length) return server;
  const days: Days = { ...server.days };
  const drop = new Set([...p.del, ...p.upsert]);
  for (const [k, d] of Object.entries(days)) {
    if (d.entries.some((e) => drop.has(e.id)) || d.planned?.some((e) => drop.has(e.id))) {
      days[k] = { ...d, entries: d.entries.filter((e) => !drop.has(e.id)), ...(d.planned && { planned: d.planned.filter((e) => !drop.has(e.id)) }) };
    }
  }
  for (const id of p.upsert) {
    const hit = findEntry(local.days, id);
    if (!hit) continue;
    const [k, e] = hit;
    const d = days[k] ?? { entries: [] };
    days[k] = e.planned ? { ...d, planned: [...(d.planned ?? []), e] } : { ...d, entries: [...d.entries, e] };
  }
  for (const k of p.weights) {
    const w = local.days[k]?.weightLb;
    if (w != null) days[k] = { ...(days[k] ?? { entries: [] }), weightLb: w };
  }
  return { ...server, days, pending: p };
}

