/**
 * Food history: foods the user has logged before, shown first in search.
 */
import type { Food, UsedFood } from '@/data/foods';

import type { Nutrients } from './nutrients';

/** A manually typed food (name + calories) as a reusable food: one "as logged" portion. */
export function customFood(label: string, kcal: number, nutrients?: Nutrients): Food {
  return {
    key: `custom-${label.toLowerCase()}|${kcal}`,
    name: label,
    detail: 'Your entry',
    kcal100g: kcal,
    portions: [{ label: 'as logged', grams: 100 }],
    source: 'custom',
    nutrients, // amounts for the logged portion, which counts as 100 g
  };
}

/** Past foods whose name contains every word of the query (all of them when the query is empty), most used first. */
export function matchUsed(history: UsedFood[], q: string, limit = 8): UsedFood[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return history
    .filter((f) => words.every((w) => f.name.toLowerCase().includes(w)))
    .sort((a, b) => b.count - a.count || b.lastUsed - a.lastUsed)
    .slice(0, limit);
}

/** Record a use of a food in the history (newest kept, capped). */
export function recordUse(history: UsedFood[], f: Food & { last?: UsedFood['last'] }, at: number, cap = 300): UsedFood[] {
  const prev = history.find((h) => h.key === f.key);
  const { count: _c, lastUsed: _l, ...food } = f as UsedFood;
  const next: UsedFood = { ...food, last: f.last ?? prev?.last, count: (prev?.count ?? 0) + 1, lastUsed: at };
  return [next, ...history.filter((h) => h.key !== f.key)].sort((a, b) => b.lastUsed - a.lastUsed).slice(0, cap);
}

