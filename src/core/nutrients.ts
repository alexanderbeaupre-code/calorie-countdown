/**
 * Nutrients: keys, units, daily targets and totals.
 *
 * Amounts per 100 g come from USDA FoodData Central (and Open Food Facts for packaged foods).
 * Targets are the US Dietary Reference Intakes (RDA or AI) for adults, by sex and age;
 * sodium and saturated fat are upper limits rather than goals.
 */
import type { Entry, Profile } from './clock';

export type NutrientKey =
  | 'protein' | 'fat' | 'carbs' | 'fiber' | 'sugar' | 'satfat' | 'chol'
  | 'sodium' | 'potassium' | 'calcium' | 'iron' | 'magnesium' | 'phosphorus' | 'zinc' | 'copper' | 'selenium'
  | 'vitA' | 'vitC' | 'vitD' | 'vitE' | 'vitK' | 'b1' | 'b2' | 'b3' | 'b6' | 'folate' | 'b12';

export type Nutrients = Partial<Record<NutrientKey, number>>;
export type Group = 'General' | 'Vitamins' | 'Minerals';

type Def = { key: NutrientKey; label: string; unit: string; group: Group; limit?: boolean };

export const NUTRIENTS: Def[] = [
  { key: 'protein', label: 'Protein', unit: 'g', group: 'General' },
  { key: 'carbs', label: 'Carbs', unit: 'g', group: 'General' },
  { key: 'fat', label: 'Fat', unit: 'g', group: 'General' },
  { key: 'fiber', label: 'Fiber', unit: 'g', group: 'General' },
  { key: 'sugar', label: 'Sugars', unit: 'g', group: 'General' },
  { key: 'satfat', label: 'Saturated fat', unit: 'g', group: 'General', limit: true },
  { key: 'chol', label: 'Cholesterol', unit: 'mg', group: 'General' },
  { key: 'vitA', label: 'Vitamin A', unit: 'µg', group: 'Vitamins' },
  { key: 'vitC', label: 'Vitamin C', unit: 'mg', group: 'Vitamins' },
  { key: 'vitD', label: 'Vitamin D', unit: 'µg', group: 'Vitamins' },
  { key: 'vitE', label: 'Vitamin E', unit: 'mg', group: 'Vitamins' },
  { key: 'vitK', label: 'Vitamin K', unit: 'µg', group: 'Vitamins' },
  { key: 'b1', label: 'B1 (thiamin)', unit: 'mg', group: 'Vitamins' },
  { key: 'b2', label: 'B2 (riboflavin)', unit: 'mg', group: 'Vitamins' },
  { key: 'b3', label: 'B3 (niacin)', unit: 'mg', group: 'Vitamins' },
  { key: 'b6', label: 'B6', unit: 'mg', group: 'Vitamins' },
  { key: 'folate', label: 'Folate', unit: 'µg', group: 'Vitamins' },
  { key: 'b12', label: 'B12', unit: 'µg', group: 'Vitamins' },
  { key: 'calcium', label: 'Calcium', unit: 'mg', group: 'Minerals' },
  { key: 'iron', label: 'Iron', unit: 'mg', group: 'Minerals' },
  { key: 'magnesium', label: 'Magnesium', unit: 'mg', group: 'Minerals' },
  { key: 'phosphorus', label: 'Phosphorus', unit: 'mg', group: 'Minerals' },
  { key: 'potassium', label: 'Potassium', unit: 'mg', group: 'Minerals' },
  { key: 'sodium', label: 'Sodium', unit: 'mg', group: 'Minerals', limit: true },
  { key: 'zinc', label: 'Zinc', unit: 'mg', group: 'Minerals' },
  { key: 'copper', label: 'Copper', unit: 'mg', group: 'Minerals' },
  { key: 'selenium', label: 'Selenium', unit: 'µg', group: 'Minerals' },
];

const KEYS = new Set<string>(NUTRIENTS.map((n) => n.key));

/** Keep only known keys with finite, non-negative values. */
export function cleanNutrients(raw: unknown): Nutrients | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Nutrients = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = Number(v);
    if (KEYS.has(k) && Number.isFinite(n) && n >= 0) out[k as NutrientKey] = n;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Amounts for `grams` of a food, from its per-100 g values. */
export function scaleNutrients(per100: Nutrients | undefined, grams: number): Nutrients | undefined {
  if (!per100 || !(grams > 0)) return undefined;
  const out: Nutrients = {};
  for (const [k, v] of Object.entries(per100)) out[k as NutrientKey] = round((v * grams) / 100);
  return out;
}

export function addNutrients(a: Nutrients | undefined, b: Nutrients | undefined): Nutrients | undefined {
  if (!a) return b && { ...b };
  if (!b) return { ...a };
  const out: Nutrients = { ...a };
  for (const [k, v] of Object.entries(b)) out[k as NutrientKey] = round((out[k as NutrientKey] ?? 0) + v);
  return out;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Daily targets (RDA/AI; limits for sodium and saturated fat). `kcalBudget` sets the saturated-fat limit. */
export function targets(p: Pick<Profile, 'sex' | 'age' | 'weightLb'>, kcalBudget: number): Nutrients {
  const m = p.sex === 'm';
  const a = p.age;
  return {
    protein: Math.round(0.8 * p.weightLb * 0.4536), // RDA: 0.8 g per kg body weight (a minimum)
    fiber: m ? (a > 50 ? 30 : 38) : a > 50 ? 21 : 25,
    satfat: Math.round((Math.max(kcalBudget, 1200) * 0.1) / 9),
    vitA: m ? 900 : 700,
    vitC: m ? 90 : 75,
    vitD: a > 70 ? 20 : 15,
    vitE: 15,
    vitK: m ? 120 : 90,
    b1: m ? 1.2 : 1.1,
    b2: m ? 1.3 : 1.1,
    b3: m ? 16 : 14,
    b6: a > 50 ? (m ? 1.7 : 1.5) : 1.3,
    folate: 400,
    b12: 2.4,
    calcium: (m ? a > 70 : a > 50) ? 1200 : 1000,
    iron: m || a > 50 ? 8 : 18,
    magnesium: m ? (a > 30 ? 420 : 400) : a > 30 ? 320 : 310,
    phosphorus: 700,
    potassium: m ? 3400 : 2600,
    sodium: 2300,
    zinc: m ? 11 : 8,
    copper: 0.9,
    selenium: 55,
  };
}

export type DayNutrition = {
  totals: Nutrients;
  foodKcal: number;
  coveredKcal: number; // calories from entries that carry nutrient data
};

export function dayNutrition(entries: Entry[]): DayNutrition {
  let totals: Nutrients = {};
  let foodKcal = 0;
  let coveredKcal = 0;
  for (const e of entries) {
    if (e.kind !== 'food') continue;
    foodKcal += e.kcal;
    if (e.nutrients && Object.keys(e.nutrients).length) {
      coveredKcal += e.kcal;
      totals = addNutrients(totals, e.nutrients) ?? totals;
    }
  }
  return { totals, foodKcal, coveredKcal };
}

/** Share of calories from protein, carbs and fat (by 4/4/9 kcal per gram). */
export function macroSplit(t: Nutrients) {
  const p = (t.protein ?? 0) * 4;
  const c = (t.carbs ?? 0) * 4;
  const f = (t.fat ?? 0) * 9;
  const sum = p + c + f;
  if (!sum) return null;
  return { protein: p / sum, carbs: c / sum, fat: f / sum };
}

export function fmtAmount(n: number): string {
  if (n >= 100) return String(Math.round(n));
  if (n >= 10) return n.toFixed(1).replace(/\.0$/, '');
  return n.toFixed(2).replace(/0$/, '').replace(/\.0$/, '');
}
