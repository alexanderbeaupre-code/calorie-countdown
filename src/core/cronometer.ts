/**
 * Cronometer import: turns Cronometer's CSV exports into Calorie Countdown days.
 *
 * Cronometer → More → Your Account → Export Data gives separate CSV files:
 *   - Daily Nutrition: Date, (Group,) Energy (kcal), nutrients… — calories and nutrients per day or per diary group
 *   - Food & Recipe Entries ("servings"): Day, (Time,) Group, Food Name, Amount, (Energy (kcal), nutrients…)
 *     Recent Cronometer exports leave out calories here, so food names label the Daily Nutrition totals.
 *   - Exercises: Day, Time, Group, Exercise, Minutes, Calories Burned
 *   - Biometrics: Day, Time, Group, Metric, Unit, Amount
 * Any of them can be imported on its own. Pure functions only.
 */
import { mealId, MEALS, type DayLog, type Days, type Entry, type MealDef } from './clock.ts';
import type { NutrientKey, Nutrients } from './nutrients';

export type CronometerKind = 'servings' | 'daily' | 'exercises' | 'biometrics';

/** RFC 4180-ish CSV: quoted fields, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

export function detectKind(header: string[]): CronometerKind | null {
  const h = new Set(header.map((x) => x.trim()));
  const hasEnergy = [...h].some((x) => /^(Energy|Calories)/.test(x));
  // Food & Recipe Entries: one row per food. Some exports carry no calories (names and amounts only).
  if (h.has('Food Name') || h.has('Food')) return 'servings';
  if (h.has('Exercise') && h.has('Calories Burned')) return 'exercises';
  if (h.has('Metric') && h.has('Amount')) return 'biometrics';
  // Daily Nutrition: one row per day, or per diary group with "Include diary group rows"
  if ((h.has('Date') || h.has('Day')) && hasEnergy) return 'daily';
  return null;
}

/** Column name ("Vitamin D (IU)") → our nutrient key and a multiplier to our unit. */
const NUTRIENT_COLUMNS: [RegExp, NutrientKey, number][] = [
  [/^Protein \(g\)$/, 'protein', 1],
  [/^Carbs \(g\)$/, 'carbs', 1],
  [/^Fat \(g\)$/, 'fat', 1],
  [/^Fiber \(g\)$/, 'fiber', 1],
  [/^Sugars \(g\)$/, 'sugar', 1],
  [/^Saturated \(g\)$/, 'satfat', 1],
  [/^Cholesterol \(mg\)$/, 'chol', 1],
  [/^Sodium \(mg\)$/, 'sodium', 1],
  [/^Potassium \(mg\)$/, 'potassium', 1],
  [/^Calcium \(mg\)$/, 'calcium', 1],
  [/^Iron \(mg\)$/, 'iron', 1],
  [/^Magnesium \(mg\)$/, 'magnesium', 1],
  [/^Phosphorus \(mg\)$/, 'phosphorus', 1],
  [/^Zinc \(mg\)$/, 'zinc', 1],
  [/^Copper \(mg\)$/, 'copper', 1],
  [/^Selenium \((µg|ug|mcg)\)$/, 'selenium', 1],
  [/^Vitamin A \((µg|ug|mcg)\)$/, 'vitA', 1],
  [/^Vitamin C \(mg\)$/, 'vitC', 1],
  [/^Vitamin D \(IU\)$/, 'vitD', 1 / 40],
  [/^Vitamin D \((µg|ug|mcg)\)$/, 'vitD', 1],
  [/^Vitamin E \(mg\)$/, 'vitE', 1],
  [/^Vitamin K \((µg|ug|mcg)\)$/, 'vitK', 1],
  [/^B1 .*\(mg\)$/, 'b1', 1],
  [/^B2 .*\(mg\)$/, 'b2', 1],
  [/^B3 .*\(mg\)$/, 'b3', 1],
  [/^B6 .*\(mg\)$/, 'b6', 1],
  [/^Folate \((µg|ug|mcg)\)$/, 'folate', 1],
  [/^B12 .*\((µg|ug|mcg)\)$/, 'b12', 1],
];

const DEFAULT_TIME: Record<string, [number, number]> = { breakfast: [8, 0], lunch: [12, 30], dinner: [18, 30], snack: [15, 0] };

/** "8:15 AM", "20:05" → [h, m] */
function parseTime(t: string | undefined): [number, number] | null {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?$/.exec((t ?? '').trim());
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  if (m[3]) h = (h % 12) + (/p/i.test(m[3]) ? 12 : 0);
  return h < 24 && min < 60 ? [h, min] : null;
}

const validDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
const at = (day: string, hm: [number, number]) => {
  const [y, mo, d] = day.split('-').map(Number);
  return new Date(y, mo - 1, d, hm[0], hm[1]).getTime();
};
const num = (v: string | undefined) => {
  const n = Number(String(v ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
};

/** Stable UUID-shaped id from a string, so importing the same file twice doesn't duplicate entries. */
export function stableId(input: string): string {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < input.length; i++) {
    const k = input.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  const hex = [h1 ^ h2 ^ h3 ^ h4, h2 ^ h1, h3 ^ h1, h4 ^ h1].map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${'89ab'[parseInt(hex[16], 16) & 3]}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export type ImportedFood = { label: string; kcal: number; nutrients?: Nutrients; count: number; lastUsed: number };

export type CronometerImport = {
  days: Days; // entries tagged source 'cronometer'; weightLb from biometrics
  meals: MealDef[]; // diary groups that aren't one of our built-in meals
  foods: ImportedFood[]; // distinct foods, most logged first (for "used before" in search)
  counts: { foodDays: number; servings: number; workouts: number; weighIns: number; namesWithoutCalories?: number };
  range: { from: string; to: string } | null;
};

export type ImportOptions = {
  /** Days on or after this keep every food with its nutrients; earlier days keep one total per meal. */
  detailFrom?: string;
};

/** Read one or more Cronometer CSV exports. Unknown files are reported, not fatal. */
export function readCronometer(files: { name: string; text: string }[], opts: ImportOptions = {}) {
  const out: CronometerImport = { days: {}, meals: [], foods: [], counts: { foodDays: 0, servings: 0, workouts: 0, weighIns: 0 }, range: null };
  const unknown: string[] = [];
  /** What each file held, so the preview can say e.g. "servings.csv: no rows in this range". */
  const perFile: { name: string; kind: CronometerKind | null; rows: number }[] = [];
  const day = (k: string): DayLog => (out.days[k] ??= { entries: [] });
  const foods = new Map<string, ImportedFood>();
  const foodDays = new Set<string>();
  const daily = new Map<string, { group: string; kcal: number; nutrients?: Nutrients }[]>();
  const names = new Map<string, string[]>(); // "day|meal" → food names, from a servings file without calories
  let nameOnly = 0;

  const mealFor = (group: string): string => {
    const g = group.trim();
    const low = g.toLowerCase();
    if (!g || low === 'uncategorized') return '';
    if (low === 'snacks' || low === 'snack') return 'snack';
    const builtIn = MEALS.find((m) => m.value === low);
    if (builtIn) return builtIn.value;
    const existing = out.meals.find((m) => m.label.toLowerCase() === low);
    if (existing) return existing.value;
    const value = mealId(g, [...MEALS, ...out.meals]);
    out.meals.push({ value, label: g.slice(0, 24) });
    return value;
  };

  for (const f of files) {
    const rows = parseCsv(f.text);
    if (!rows.length) continue;
    const header = rows[0].map((h) => h.trim());
    const kind = detectKind(header);
    perFile.push({ name: f.name, kind, rows: Math.max(0, rows.length - 1) });
    if (!kind) {
      unknown.push(f.name);
      continue;
    }
    const col = (name: string) => header.indexOf(name);
    const iDay = col('Day');
    const iTime = col('Time');
    const iGroup = col('Group');

    const iKcal = header.findIndex((h) => /^(Energy|Calories)( \(kcal\))?$/.test(h));
    const nutCols = header
      .map((h, i) => {
        const m = NUTRIENT_COLUMNS.find(([re]) => re.test(h));
        return m ? ([i, m[1], m[2]] as const) : null;
      })
      .filter((x): x is readonly [number, NutrientKey, number] => !!x);
    const nutrientsOf = (r: string[]) => {
      const out: Nutrients = {};
      for (const [i, key, mult] of nutCols) {
        const v = num(r[i]) * mult;
        if (v > 0) out[key] = Math.round(v * 1000) / 1000;
      }
      return Object.keys(out).length ? out : undefined;
    };

    if (kind === 'daily') {
      const iDate = col('Date') >= 0 ? col('Date') : iDay;
      for (const r of rows.slice(1)) {
        const d = (r[iDate] ?? '').trim();
        if (!validDay(d)) continue;
        const group = iGroup >= 0 ? (r[iGroup] ?? '').trim() : '';
        const list = daily.get(d) ?? [];
        list.push({ group, kcal: Math.max(0, Math.round(num(r[iKcal]))), nutrients: nutrientsOf(r) });
        daily.set(d, list);
      }
      continue;
    }

    if (kind === 'servings') {
      const iName = col('Food Name') >= 0 ? col('Food Name') : col('Food');
      const iAmount = col('Amount');
      rows.slice(1).forEach((r, n) => {
        const d = (r[iDay] ?? '').trim();
        const name = (r[iName] ?? '').trim();
        if (!validDay(d) || !name) return;
        if (iKcal < 0) {
          // No calories in this export: keep the names to label the Daily Nutrition totals
          const meal = mealFor(r[iGroup] ?? '');
          const k = `${d}|${meal}`;
          names.set(k, [...(names.get(k) ?? []), name]);
          nameOnly++;
          return;
        }
        const kcal = Math.max(0, Math.round(num(r[iKcal])));
        const meal = mealFor(r[iGroup] ?? '');
        const hm = parseTime(r[iTime]) ?? DEFAULT_TIME[meal || 'snack'] ?? [12, 0];
        const nutrients = nutrientsOf(r) ?? {};
        const amount = (r[iAmount] ?? '').trim();
        const label = (amount ? `${name}, ${amount}` : name).slice(0, 120);
        const e: Entry = {
          id: stableId(`cronometer|food|${d}|${n}|${label}|${kcal}`),
          kind: 'food', kcal, label, at: at(d, hm), meal: meal || undefined, source: 'cronometer',
          ...(Object.keys(nutrients).length ? { nutrients } : {}),
        };
        day(d).entries.push(e);
        foodDays.add(d);
        out.counts.servings++;
        const key = `${label}|${kcal}`;
        const prev = foods.get(key);
        foods.set(key, { label, kcal, nutrients: e.nutrients, count: (prev?.count ?? 0) + 1, lastUsed: Math.max(prev?.lastUsed ?? 0, e.at) });
      });
    } else if (kind === 'exercises') {
      const iEx = col('Exercise');
      const iMin = col('Minutes');
      const iCal = col('Calories Burned');
      rows.slice(1).forEach((r, n) => {
        const d = (r[iDay] ?? '').trim();
        const kcal = Math.round(Math.abs(num(r[iCal])));
        if (!validDay(d) || kcal < 1) return;
        const name = (r[iEx] ?? 'Workout').trim() || 'Workout';
        const mins = Math.round(num(r[iMin]));
        const label = (mins ? `${name}, ${mins} min` : name).slice(0, 120);
        day(d).entries.push({
          id: stableId(`cronometer|exercise|${d}|${n}|${label}|${kcal}`),
          kind: 'exercise', kcal, label, at: at(d, parseTime(r[iTime]) ?? [17, 0]), source: 'cronometer',
        });
        out.counts.workouts++;
      });
    } else {
      const iMetric = col('Metric');
      const iUnit = col('Unit');
      const iAmt = col('Amount');
      for (const r of rows.slice(1)) {
        const d = (r[iDay] ?? '').trim();
        if (!validDay(d) || !/^weight$/i.test((r[iMetric] ?? '').trim())) continue;
        const unit = (r[iUnit] ?? '').trim().toLowerCase();
        let lb = num(r[iAmt]);
        if (unit.startsWith('kg')) lb *= 2.20462;
        if (!(lb > 50 && lb < 1000)) continue;
        const had = out.days[d]?.weightLb != null;
        day(d).weightLb = Math.round(lb * 10) / 10; // last reading of the day wins
        if (!had) out.counts.weighIns++;
      }
    }
  }

  // Daily Nutrition totals: one entry per diary group (or one per day), labelled with the foods when known
  for (const [d, list] of daily) {
    if (foodDays.has(d)) continue; // food-by-food rows with calories already cover this day
    const grouped = list.filter((x) => x.group && !/^(total|daily total|all)$/i.test(x.group));
    const use = grouped.length ? grouped : list.filter((x) => !x.group).slice(0, 1);
    use.forEach((x, n) => {
      const meal = mealFor(x.group);
      const foodsHere = names.get(`${d}|${meal}`) ?? (grouped.length ? [] : [...names.entries()].filter(([k]) => k.startsWith(`${d}|`)).flatMap(([, v]) => v));
      const label = foodsHere.length ? foodsHere.join(', ') : grouped.length ? `${x.group} (Cronometer)` : 'Day total (Cronometer)';
      if (x.kcal === 0 && !x.nutrients) return;
      day(d).entries.push({
        id: stableId(`cronometer|daily|${d}|${x.group}|${n}`),
        kind: 'food', kcal: x.kcal, label: label.length > 120 ? `${label.slice(0, 117)}…` : label,
        at: at(d, DEFAULT_TIME[meal || 'snack'] ?? [12, 0]), meal: meal || undefined, source: 'cronometer',
        ...(x.nutrients ? { nutrients: x.nutrients } : {}),
      });
      foodDays.add(d);
      out.counts.servings++;
    });
  }
  if (nameOnly && !daily.size) out.counts.namesWithoutCalories = nameOnly;

  // Older days: one entry per meal (calories only) to keep storage small
  if (opts.detailFrom) {
    for (const [k, d] of Object.entries(out.days)) {
      if (k >= opts.detailFrom) continue;
      const byMeal = new Map<string, Entry[]>();
      for (const e of d.entries.filter((x) => x.kind === 'food')) {
        const m = e.meal ?? '';
        byMeal.set(m, [...(byMeal.get(m) ?? []), e]);
      }
      const merged: Entry[] = [...byMeal.entries()].map(([m, es]) => ({
        id: stableId(`cronometer|meal|${k}|${m}`),
        kind: 'food', kcal: es.reduce((a, e) => a + e.kcal, 0),
        label: es.length === 1 ? es[0].label : `${es.length} items from Cronometer`,
        at: Math.min(...es.map((e) => e.at)), meal: m || undefined, source: 'cronometer',
      }));
      d.entries = [...merged, ...d.entries.filter((x) => x.kind === 'exercise')];
    }
  }

  out.counts.foodDays = foodDays.size;
  out.foods = [...foods.values()].sort((a, b) => b.count - a.count || b.lastUsed - a.lastUsed);
  const keys = Object.keys(out.days).sort();
  out.range = keys.length ? { from: keys[0], to: keys[keys.length - 1] } : null;
  return { data: out, unknown, perFile };
}
