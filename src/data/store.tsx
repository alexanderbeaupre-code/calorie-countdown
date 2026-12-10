/**
 * App state: profile, daily logs and clock mode.
 *
 * Local-first: everything is saved on the device immediately, so the app works offline
 * and without an account. When Supabase is configured and the user is signed in, every
 * change is also written to the database, and on sign-in the device and server are merged.
 */
import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { mealForTime, mealId, MEALS, todayKey, type Days, type Entry, type Favorite, type Meal, type MealDef, type Profile, type Recipe } from '@/core/clock';
import { addNutrients, cleanNutrients, type Nutrients } from '@/core/nutrients';
import { customFood, recordUse, type Food, type UsedFood } from '@/data/foods';
import { storage } from '@/lib/local-storage';
import { supabase } from '@/lib/supabase';
import type { ThemeMode } from '@/ui/theme';

export type ClockMode = 'today' | 'overall';
type Saved = {
  v: 1; profile: Profile | null; days: Days; mode: ClockMode;
  favorites: Favorite[]; recipes: Recipe[]; history: UsedFood[];
  meals: MealDef[]; // the user's own meal categories, after the built-in four
  theme: ThemeMode; // this device only
};

const KEY = 'calorie-countdown:v1';
const OLD_KEY = 'countdown-calorie:v1'; // name before the rename; read once and migrated
const empty: Saved = { v: 1, profile: null, days: {}, mode: 'today', favorites: [], recipes: [], history: [], meals: [], theme: 'dark' };
const MEAL_NAMES = new Set(['breakfast', 'lunch', 'dinner', 'snack', 'food', 'workout']);

function parse(raw: string | null | undefined): Saved | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Saved;
    return s.v === 1 ? { ...empty, ...s } : null;
  } catch {
    return null;
  }
}

function load(): Saved {
  const cur = parse(storage?.getItem(KEY));
  if (cur?.profile) return cur;
  // Data saved before the rename lives under the old key
  return parse(storage?.getItem(OLD_KEY)) ?? cur ?? empty;
}

const sameItem = (a: { kind: string; label: string; kcal: number }, b: { kind: string; label: string; kcal: number }) =>
  a.kind === b.kind && a.label === b.label && a.kcal === b.kcal;

const uid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

/* ---------- server mapping ---------- */

type ProfileRow = {
  user_id: string; weight_lb: number; goal_lb: number; height_in: number; age: number; sex: 'm' | 'f';
  activity: number; deficit_target: number; burn_override: number | null; clock_mode: ClockMode;
  day_start_hour?: number; kitchen_close?: number | null;
  favorites?: Favorite[]; recipes?: Recipe[]; history?: UsedFood[]; meals?: MealDef[];
};
const toRow = (userId: string, p: Profile, mode: ClockMode): ProfileRow => ({
  user_id: userId, weight_lb: p.weightLb, goal_lb: p.goalLb, height_in: p.heightIn, age: p.age, sex: p.sex,
  activity: p.activity, deficit_target: p.deficitTarget, burn_override: p.burnOverride, clock_mode: mode,
  day_start_hour: p.dayStartHour ?? 0, kitchen_close: p.kitchenClose ?? null,
});
const fromRow = (r: ProfileRow): Profile => ({
  weightLb: Number(r.weight_lb), goalLb: Number(r.goal_lb), heightIn: Number(r.height_in), age: r.age, sex: r.sex,
  activity: Number(r.activity), deficitTarget: r.deficit_target, burnOverride: r.burn_override,
  dayStartHour: r.day_start_hour ?? 0, kitchenClose: r.kitchen_close ?? null,
});

async function pull(userId: string): Promise<Saved | null> {
  if (!supabase) return null;
  const [p, e, w] = await Promise.all([
    supabase.from('profiles').select('*').eq('user_id', userId).maybeSingle(),
    supabase.from('entries').select('id,day,kind,kcal,label,logged_at,meal,nutrients').eq('user_id', userId),
    supabase.from('weigh_ins').select('day,weight_lb').eq('user_id', userId),
  ]);
  if (p.error || e.error || w.error) throw p.error ?? e.error ?? w.error;
  if (!p.data) return null;
  const days: Days = {};
  const day = (k: string) => (days[k] ??= { entries: [] });
  for (const r of e.data ?? []) {
    day(r.day).entries.push({ id: r.id, kind: r.kind, kcal: r.kcal, label: r.label, at: new Date(r.logged_at).getTime(), meal: r.meal ?? undefined, nutrients: cleanNutrients(r.nutrients) });
  }
  for (const r of w.data ?? []) day(r.day).weightLb = Number(r.weight_lb);
  const row = p.data as ProfileRow;
  return {
    v: 1, profile: fromRow(row), days, mode: row.clock_mode,
    favorites: Array.isArray(row.favorites) ? row.favorites : [],
    recipes: Array.isArray(row.recipes) ? row.recipes : [],
    history: Array.isArray(row.history) ? row.history : [],
    meals: Array.isArray(row.meals) ? row.meals : [],
    theme: 'dark',
  };
}

async function pushAll(userId: string, s: Saved) {
  if (!supabase || !s.profile) return;
  await supabase.from('profiles').upsert({ ...toRow(userId, s.profile, s.mode), favorites: s.favorites, recipes: s.recipes, history: s.history, meals: s.meals });
  const entries = Object.entries(s.days).flatMap(([day, d]) =>
    d.entries.map((e) => ({ id: e.id, user_id: userId, day, kind: e.kind, kcal: e.kcal, label: e.label, logged_at: new Date(e.at).toISOString(), meal: e.meal ?? null, nutrients: e.nutrients ?? null })),
  );
  if (entries.length) await supabase.from('entries').upsert(entries);
  const weighs = Object.entries(s.days)
    .filter(([, d]) => d.weightLb)
    .map(([day, d]) => ({ user_id: userId, day, weight_lb: d.weightLb! }));
  if (weighs.length) await supabase.from('weigh_ins').upsert(weighs);
}

/* ---------- context ---------- */

type Store = Saved & {
  session: Session | null;
  syncError: string | null;
  saveProfile: (p: Profile) => void;
  setMode: (m: ClockMode) => void;
  /** Log calories. Pass `food` when it came from search or history so it is remembered. */
  addEntry: (kind: Entry['kind'], kcal: number, label?: string, meal?: Meal, extra?: { nutrients?: Nutrients; food?: Food }) => void;
  removeEntry: (day: string, id: string) => void;
  toggleFavorite: (e: Entry) => void;
  isFavorite: (e: Entry) => boolean;
  removeFavorite: (id: string) => void;
  logFavorite: (f: Favorite, meal: Meal) => void;
  addToRecipe: (e: Entry, recipe: { id?: string; name?: string }) => void;
  removeRecipe: (id: string) => void;
  logRecipe: (r: Recipe, meal: Meal) => void;
  addMeal: (label: string) => Meal | null;
  removeMeal: (id: Meal) => void;
  setTheme: (t: ThemeMode) => void;
  /** Change when the day starts and when the kitchen closes (saved immediately). */
  setSchedule: (patch: { dayStartHour?: number; kitchenClose?: number | null }) => void;
  setWeight: (lb: number) => void;
  applyBurn: (kcal: number | null) => void;
  signOut: () => Promise<void>;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Saved>(load);
  const [session, setSession] = useState<Session | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    try {
      storage?.setItem(KEY, JSON.stringify(state));
    } catch {
      /* storage full or unavailable: keep running in memory */
    }
  }, [state]);

  // Auth: on sign-in, take the server's copy if it has one, otherwise upload this device's.
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  const userId = session?.user.id ?? null;
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      try {
        const server = await pull(userId);
        if (cancelled) return;
        if (server) setState({ ...server, theme: stateRef.current.theme });
        else await pushAll(userId, stateRef.current);
        setSyncError(null);
      } catch (e) {
        if (!cancelled) setSyncError(e instanceof Error ? e.message : 'Sync failed');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const remote = useCallback(
    (fn: (id: string) => PromiseLike<{ error: { message: string } | null }>) => {
      if (!supabase || !userId) return;
      fn(userId).then(
        (r) => setSyncError(r.error ? r.error.message : null),
        (e: unknown) => setSyncError(e instanceof Error ? e.message : 'Sync failed'),
      );
    },
    [userId],
  );

  const setLists = useCallback(
    (patch: Partial<Pick<Saved, 'favorites' | 'recipes' | 'meals'>>) => {
      setState((s) => ({ ...s, ...patch }));
      remote((id) => supabase!.from('profiles').update(patch).eq('user_id', id));
    },
    [remote],
  );

  const store = useMemo<Store>(() => {
    const today = () => todayKey(stateRef.current.profile);
    const api: Store = {
      ...state,
      session,
      syncError,
      saveProfile: (p) => {
        const k = today();
        setState((s) => {
          const d = s.days[k] ?? { entries: [] };
          return { ...s, profile: p, days: { ...s.days, [k]: { ...d, weightLb: p.weightLb } } };
        });
        remote((id) => supabase!.from('profiles').upsert(toRow(id, p, stateRef.current.mode)));
        remote((id) => supabase!.from('weigh_ins').upsert({ user_id: id, day: k, weight_lb: p.weightLb }));
      },
      setMode: (mode) => {
        setState((s) => ({ ...s, mode }));
        remote((id) => supabase!.from('profiles').update({ clock_mode: mode }).eq('user_id', id));
      },
      addEntry: (kind, kcal, label = '', meal, extra) => {
        // Zero-calorie foods (diet soda, black coffee) are fine; a workout needs calories
        if (!(kcal >= 0) || (kind === 'exercise' && !(kcal > 0))) return;
        const k = today();
        const e: Entry = { id: uid(), kind, kcal: Math.round(kcal), label: label.trim().slice(0, 120), at: Date.now() };
        if (kind === 'food') e.meal = meal ?? mealForTime(new Date());
        if (extra?.nutrients) e.nutrients = extra.nutrients;
        // Remember foods for search: picked foods as-is, typed foods (with a real name) as a one-portion custom food
        const used = kind !== 'food' ? null : extra?.food ?? (e.label && !MEAL_NAMES.has(e.label.toLowerCase()) ? customFood(e.label, e.kcal, e.nutrients) : null);
        const history = used ? recordUse(stateRef.current.history, used, e.at) : null;
        setState((s) => {
          const d = s.days[k] ?? { entries: [] };
          return { ...s, ...(history && { history }), days: { ...s.days, [k]: { ...d, entries: [...d.entries, e] } } };
        });
        remote((id) =>
          supabase!.from('entries').insert({
            id: e.id, user_id: id, day: k, kind, kcal: e.kcal, label: e.label, logged_at: new Date(e.at).toISOString(),
            meal: e.meal ?? null, nutrients: e.nutrients ?? null,
          }),
        );
        if (history) remote((id) => supabase!.from('profiles').update({ history }).eq('user_id', id));
      },
      removeEntry: (day, entryId) => {
        setState((s) => {
          const d = s.days[day];
          if (!d) return s;
          return { ...s, days: { ...s.days, [day]: { ...d, entries: d.entries.filter((e) => e.id !== entryId) } } };
        });
        remote(() => supabase!.from('entries').delete().eq('id', entryId));
      },
      isFavorite: (e) => stateRef.current.favorites.some((f) => sameItem(f, e)),
      toggleFavorite: (e) => {
        const cur = stateRef.current.favorites;
        const favorites = cur.some((f) => sameItem(f, e))
          ? cur.filter((f) => !sameItem(f, e))
          : [{ id: uid(), kind: e.kind, label: e.label || (e.kind === 'food' ? 'Food' : 'Workout'), kcal: e.kcal, nutrients: e.nutrients }, ...cur].slice(0, 50);
        setLists({ favorites });
      },
      removeFavorite: (fid) => setLists({ favorites: stateRef.current.favorites.filter((f) => f.id !== fid) }),
      logFavorite: (f, meal) => api.addEntry(f.kind, f.kcal, f.label, meal, { nutrients: f.nutrients }),
      addToRecipe: (e, target) => {
        if (e.kind !== 'food') return;
        const item = { label: e.label || 'Food', kcal: e.kcal, nutrients: e.nutrients };
        const cur = stateRef.current.recipes;
        const name = target.name?.trim().slice(0, 60);
        const recipes = target.id
          ? cur.map((r) => (r.id === target.id ? { ...r, items: [...r.items, item] } : r))
          : name
            ? [...cur, { id: uid(), name, items: [item] }]
            : cur;
        setLists({ recipes });
      },
      addMeal: (label) => {
        const name = label.trim().slice(0, 24);
        if (!name) return null;
        const cur = stateRef.current.meals;
        const existing = [...MEALS, ...cur].find((m) => m.label.toLowerCase() === name.toLowerCase());
        if (existing) return existing.value;
        const value = mealId(name, [...MEALS, ...cur]);
        setLists({ meals: [...cur, { value, label: name }].slice(0, 12) });
        return value;
      },
      removeMeal: (mid) => setLists({ meals: stateRef.current.meals.filter((m) => m.value !== mid) }),
      setSchedule: (patch) => {
        if (!stateRef.current.profile) return;
        setState((s) => ({ ...s, profile: s.profile && { ...s.profile, ...patch } }));
        const row: Record<string, number | null> = {};
        if (patch.dayStartHour !== undefined) row.day_start_hour = patch.dayStartHour;
        if (patch.kitchenClose !== undefined) row.kitchen_close = patch.kitchenClose;
        remote((id) => supabase!.from('profiles').update(row).eq('user_id', id));
      },
      setTheme: (theme) => setState((s) => ({ ...s, theme })),
      removeRecipe: (rid) => setLists({ recipes: stateRef.current.recipes.filter((r) => r.id !== rid) }),
      logRecipe: (r, meal) => {
        const kcal = r.items.reduce((a, i) => a + i.kcal, 0);
        const nutrients = r.items.reduce<Nutrients | undefined>((a, i) => addNutrients(a, i.nutrients), undefined);
        api.addEntry('food', kcal, r.name, meal, { nutrients });
      },
      setWeight: (lb) => {
        if (!(lb > 50 && lb < 1000)) return;
        const w = Math.round(lb * 10) / 10;
        const k = today();
        setState((s) => {
          const d = s.days[k] ?? { entries: [] };
          return { ...s, profile: s.profile && { ...s.profile, weightLb: w }, days: { ...s.days, [k]: { ...d, weightLb: w } } };
        });
        remote((id) => supabase!.from('weigh_ins').upsert({ user_id: id, day: k, weight_lb: w }));
        remote((id) => supabase!.from('profiles').update({ weight_lb: w }).eq('user_id', id));
      },
      applyBurn: (kcal) => {
        setState((s) => ({ ...s, profile: s.profile && { ...s.profile, burnOverride: kcal } }));
        remote((id) => supabase!.from('profiles').update({ burn_override: kcal }).eq('user_id', id));
      },
      signOut: async () => {
        await supabase?.auth.signOut();
      },
    };
    return api;
  }, [state, session, syncError, remote, setLists]);

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore must be used inside StoreProvider');
  return s;
}
