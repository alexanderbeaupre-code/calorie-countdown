/**
 * Food search: USDA foods from our Supabase table, plus packaged foods from Open Food Facts.
 */
import { supabase } from '@/lib/supabase';

export type Portion = { label: string; grams: number };
export type Food = {
  key: string;
  name: string;
  detail: string; // brand or category
  kcal100g: number;
  portions: Portion[]; // first is the default; "100 g" is always available
  source: 'usda' | 'off';
};

type FoodRow = { id: number; name: string; source: string; category: string; kcal_100g: number; portions: Portion[] };

const withGrams = (portions: Portion[]): Portion[] => {
  const list = portions.filter((p) => p.grams > 0 && p.label).slice(0, 8);
  if (!list.some((p) => p.label === '100 g')) list.push({ label: '100 g', grams: 100 });
  return list;
};

export async function searchUsda(q: string, signal?: AbortSignal): Promise<Food[]> {
  if (!supabase || q.trim().length < 2) return [];
  let req = supabase.rpc('search_foods', { q, lim: 25 });
  if (signal) req = req.abortSignal(signal);
  const { data, error } = await req;
  if (error) throw error;
  return ((data ?? []) as FoodRow[]).map((r) => ({
    key: `usda-${r.id}`,
    name: r.name,
    detail: r.category,
    kcal100g: Number(r.kcal_100g),
    portions: withGrams(r.portions ?? []),
    source: 'usda',
  }));
}

type OffHit = {
  code?: string;
  product_name?: string;
  brands?: string | string[];
  serving_size?: string;
  serving_quantity?: number | string;
  nutriments?: Record<string, number | string | undefined>;
};

/** Latin-script text only (drops Japanese, Chinese, Cyrillic, Arabic… entries from the crowdsourced data). */
const LATIN = /^[\p{Script=Latin}\p{N}\p{P}\p{Zs}\p{S}]+$/u;
export const isEnglishish = (t: string) => LATIN.test(t);

const brandOf = (b: OffHit['brands']) => {
  const first = Array.isArray(b) ? b[0] : (b ?? '').split(',')[0];
  return (first ?? '').replace(/^[a-z]{2}:/, '').trim();
};

/** Packaged foods from Open Food Facts' search service (crowdsourced; entries without calories are skipped). */
export async function searchPackaged(q: string, signal?: AbortSignal): Promise<Food[]> {
  if (q.trim().length < 3) return [];
  const url =
    'https://search.openfoodfacts.org/search?page_size=24&langs=en' +
    '&fields=code,product_name,brands,serving_size,serving_quantity,nutriments&q=' +
    encodeURIComponent(q.trim());
  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const body = (await res.json()) as { hits?: OffHit[] };
  const out: Food[] = [];
  const seen = new Set<string>();
  for (const p of body.hits ?? []) {
    const kcal = Number(p.nutriments?.['energy-kcal_100g']);
    const name = typeof p.product_name === 'string' ? p.product_name.trim() : '';
    if (!name || Number.isNaN(kcal) || kcal < 0 || kcal > 950 || !isEnglishish(name)) continue;
    const brand = brandOf(p.brands);
    if (brand && !isEnglishish(brand)) continue;
    const dedupe = `${name}|${brand}`.toLowerCase();
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    const sq = Number(p.serving_quantity);
    const portions: Portion[] = sq > 0 ? [{ label: p.serving_size ? p.serving_size.slice(0, 40) : `1 serving (${sq} g)`, grams: sq }] : [];
    out.push({
      key: `off-${p.code ?? dedupe}`,
      name,
      detail: brand,
      kcal100g: kcal,
      portions: withGrams(portions),
      source: 'off',
    });
  }
  return out;
}

export const kcalFor = (f: Food, p: Portion, qty: number) => Math.round((f.kcal100g * p.grams * qty) / 100);
