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

type OffProduct = {
  code?: string;
  product_name?: string;
  brands?: string;
  serving_size?: string;
  serving_quantity?: number | string;
  nutriments?: Record<string, number | string | undefined>;
};

/** Packaged foods from Open Food Facts (crowdsourced; entries without calories are skipped). */
export async function searchPackaged(q: string, signal?: AbortSignal): Promise<Food[]> {
  if (q.trim().length < 3) return [];
  const url =
    'https://world.openfoodfacts.org/cgi/search.pl?json=1&page_size=12&search_simple=1&action=process' +
    '&fields=code,product_name,brands,serving_size,serving_quantity,nutriments&search_terms=' +
    encodeURIComponent(q.trim());
  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const body = (await res.json()) as { products?: OffProduct[] };
  const out: Food[] = [];
  for (const p of body.products ?? []) {
    const kcal = Number(p.nutriments?.['energy-kcal_100g']);
    if (!p.product_name || !(kcal >= 0) || Number.isNaN(kcal)) continue;
    const sq = Number(p.serving_quantity);
    const portions: Portion[] = sq > 0 ? [{ label: p.serving_size ? `1 serving (${p.serving_size})` : `1 serving (${sq} g)`, grams: sq }] : [];
    out.push({
      key: `off-${p.code ?? p.product_name}`,
      name: p.product_name.trim(),
      detail: (p.brands ?? '').split(',')[0].trim(),
      kcal100g: kcal,
      portions: withGrams(portions),
      source: 'off',
    });
  }
  return out;
}

export const kcalFor = (f: Food, p: Portion, qty: number) => Math.round((f.kcal100g * p.grams * qty) / 100);
