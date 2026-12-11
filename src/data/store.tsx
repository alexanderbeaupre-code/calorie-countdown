/**
 * App state: profile, daily logs and clock mode.
 *
 * Local-first: everything is saved on the device immediately, so the app works offline
 * and without an account. When Supabase is configured and the user is signed in, every
 * change is also written to the database, and on sign-in the device and server are merged.
 */
import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { mealForTime, mealId, MEALS, todayKey, type Days, type DayStatus, type Entry, type Favorite, type Meal, type MealDef, type Profile, type Recipe } from '@/core/clock';
import { addNutrients, cleanNutrients, type Nutrients } from '@/core/nutrients';
import type { CronometerImport } from '@/core/cronometer';
import type { Phase, Plan } from '@/core/plan';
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
  plan?: Plan; phase?: Phase | null; goal_date?: string | null;
  favorites?: Favorite[]; recipes?: Recipe[]; history?: UsedFood[]; meals?: MealDef[];
};
const toRow = (userId: string, p: Profile, mode: ClockMode): ProfileRow => ({
  user_id: userId, weight_lb: p.weightLb, goal_lb: p.goalLb, height_in: p.heightIn, age: p.age, sex: p.sex,
  activity: p.activity, deficit_target: p.deficitTarget, burn_override: p.burnOverride, clock_mode: mode,
  day_start_hour: p.dayStartHour ?? 0, kitchen_close: p.kitchenClose ?? null,
  plan: p.plan ?? 'goal', phase: p.phase ?? null, goal_date: p.goalDate ?? null,
});
const fromRow = (r: ProfileRow): Profile => ({
  weightLb: Number(r.weight_lb), goalLb: Number(r.goal_lb), heightIn: Number(r.height_in), age: r.age, sex: r.sex,
  activity: Number(r.activity), deficitTarget: r.deficit_target, burnOverride: r.burn_override,
  dayStartHour: r.day_start_hour ?? 0, kitchenClose: r.kitchen_close ?? null,
  plan: r.plan ?? 'goal', phase: r.phase ?? null, goalDate: r.goal_date ?? null,
});

const PAGE = 1000;

/** Run a ranged query page by page until a short page comes back. */
async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const data: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const r = await page(from, from + PAGE - 1);
    if (r.error) return { data: null, error: r.error };
    data.push(...(r.data ?? []));
    if (!r.data || r.data.length < PAGE) return { data, error: null };
  }
}

async function pull(userId: string): Promise<Saved | null> {
  if (!supabase) return null;
  const sb = supabase;
  const [p, e, w, st] = await Promise.all([
    sb.from('profiles').select('*').eq('user_id', userId).maybeSingle(),
    // The API returns at most 1,000 rows per request, so page through everything
    fetchAll((from, to) => sb.from('entries').select('id,day,kind,kcal,label,logged_at,meal,nutrients,source').eq('user_id', userId).order('id').range(from, to)),
    fetchAll((from, to) => sb.from('weigh_ins').select('day,weight_lb').eq('user_id', userId).order('day').range(from, to)),
    fetchAll((from, to) => sb.from('day_status').select('day,status').eq('user_id', userId).order('day').range(from, to)),
  ]);
  if (p.error || e.error || w.error || st.error) throw p.error ?? e.error ?? w.error ?? st.error;
  if (!p.data) return null;
  const days: Days = {};
  const day = (k: string) => (days[k] ??= { entries: [] });
  for (const r of e.data ?? []) {
    day(r.day).entries.push({ id: r.id, kind: r.kind, kcal: r.kcal, label: r.label, at: new Date(r.logged_at).getTime(), meal: r.meal ?? undefined, nutrients: cleanNutrients(r.nutrients), ...(r.source === 'cronometer' ? { source: 'cronometer' as const } : {}) });
  }
  for (const r of w.data ?? []) day(r.day).weightLb = Number(r.weight_lb);
  for (const r of st.data ?? []) if (r.status === 'fast' || r.status === 'skip') day(r.day).status = r.status;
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
    d.entries.map((e) => ({ id: e.id, user_id: userId, day, kind: e.kind, kcal: e.kcal, label: e.label, logged_at: new Date(e.at).toISOString(), meal: e.meal ?? null, nutrients: e.nutrients ?? null, source: e.source ?? 'manual' })),
  );
  for (let i = 0; i < entries.length; i += 500) {
    const { error } = await supabase.from('entries').upsert(entries.slice(i, i + 500));
    if (error) throw error;
  }
  const weighs = Object.entries(s.days)
    .filter(([, d]) => d.weightLb)
    .map(([day, d]) => ({ user_id: userId, day, weight_lb: d.weightLb! }));
  for (let i = 0; i < weighs.length; i += 500) {
    const { error } = await supabase.from('weigh_ins').upsert(weighs.slice(i, i + 500));
    if (error) throw error;
  }  const statuses = Object.entries(s.days).filter(([, d]) => d.status).map(([day, d]) => ({ user_id: userId, day, status: d.status! }));
  if (statuses.length) {
    const { error } = await supabase.from('day_status').upsert(statuses);
    if (error) throw error;
  }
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
  /** Merge a Cronometer import. Returns what was added. */
  importCronometer: (data: CronometerImport, opts: { skipLoggedDays: boolean }) => Promise<ImportResult>;
  /** Remove every entry that came from a Cronometer import. */
  removeImported: () => void;
  /** Mark a day with no food logged: 'fast', 'skip', or null to count it as maintenance. */
  setDayStatus: (day: string, status: DayStatus | null) => void;
  /** Switch plan: open-ended goal, maintenance, or a cut phase. */
  setPlan: (plan: Plan, phase?: Phase | null) => void;
  /** Goal mode: goal weight and date; the daily deficit is worked out from them. */
  setGoal: (goalLb: number, goalDate: string, deficitTarget: number) => void;
  /** Replace this device's copy with what's saved in the account. */
  reloadFromAccount: () => Promise<boolean>;
  setSchedule: (patch: { dayStartHour?: number; kitchenClose?: number | null }) => void;
  setWeight: (lb: number) => void;
  applyBurn: (kcal: number | null) => void;
  signOut: () => Promise<void>;
};

export type ImportResult = { days: number; entries: number; weighIns: number; skippedDays: number; synced: boolean; error?: string };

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
      importCronometer: async (data, { skipLoggedDays }) => {
        const cur = stateRef.current;
        const days: Days = { ...cur.days };
        const changed: string[] = [];
        let entries = 0, weighIns = 0, skippedDays = 0;
        for (const [k, inc] of Object.entries(data.days)) {
          const have = days[k] ?? { entries: [] };
          const own = have.entries.filter((e) => e.source !== 'cronometer');
          const skip = skipLoggedDays && own.length > 0 && inc.entries.length > 0;
          if (skip) skippedDays++;
          const next = {
            ...have,
            // Re-importing replaces earlier imported entries for that day; the user's own entries stay
            entries: skip ? have.entries : [...own, ...inc.entries],
            weightLb: have.weightLb ?? inc.weightLb,
          };
          if (!skip) entries += inc.entries.length;
          if (have.weightLb == null && inc.weightLb != null) weighIns++;
          if (!skip || next.weightLb !== have.weightLb) {
            days[k] = next;
            changed.push(k);
          }
        }
        // Cronometer foods become "used before" in search, most-logged first
        let history = cur.history;
        for (const f of [...data.foods].slice(0, 200).reverse()) {
          const food = customFood(f.label, f.kcal, f.nutrients);
          const prev = history.find((h) => h.key === food.key);
          history = [{ ...food, count: (prev?.count ?? 0) + f.count, lastUsed: Math.max(prev?.lastUsed ?? 0, f.lastUsed) }, ...history.filter((h) => h.key !== food.key)];
        }
        history = history.sort((a, b) => b.lastUsed - a.lastUsed).slice(0, 300);
        const meals = [...cur.meals, ...data.meals.filter((m) => !cur.meals.some((x) => x.value === m.value))].slice(0, 12);
        setState((s) => ({ ...s, days, history, meals }));

        const result: ImportResult = { days: changed.length, entries, weighIns, skippedDays, synced: false };
        if (!supabase || !userId) return result;
        try {
          const rows = changed.flatMap((k) =>
            days[k].entries.filter((e) => e.source === 'cronometer').map((e) => ({
              id: e.id, user_id: userId, day: k, kind: e.kind, kcal: e.kcal, label: e.label, logged_at: new Date(e.at).toISOString(),
              meal: e.meal ?? null, nutrients: e.nutrients ?? null, source: 'cronometer',
            })),
          );
          for (let i = 0; i < rows.length; i += 500) {
            const { error } = await supabase.from('entries').upsert(rows.slice(i, i + 500));
            if (error) throw error;
          }
          // Drop imported rows a re-import no longer has (same day, different file)
          const keep = new Set(rows.map((r) => r.id));
          const sb = supabase;
          const { data: old, error: oldErr } = await fetchAll<{ id: string; day: string }>((from, to) => sb.from('entries').select('id,day').eq('user_id', userId).eq('source', 'cronometer').order('id').range(from, to));
          if (oldErr) throw oldErr;
          const stale = (old ?? []).filter((r) => changed.includes(r.day) && !keep.has(r.id)).map((r) => r.id);
          for (let i = 0; i < stale.length; i += 200) {
            const { error } = await supabase.from('entries').delete().in('id', stale.slice(i, i + 200));
            if (error) throw error;
          }
          const weighs = changed.filter((k) => days[k].weightLb != null).map((k) => ({ user_id: userId, day: k, weight_lb: days[k].weightLb! }));
          for (let i = 0; i < weighs.length; i += 500) {
            const { error } = await supabase.from('weigh_ins').upsert(weighs.slice(i, i + 500));
            if (error) throw error;
          }
          const { error } = await supabase.from('profiles').update({ history, meals }).eq('user_id', userId);
          if (error) throw error;
          setSyncError(null);
          return { ...result, synced: true };
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'Sync failed';
          setSyncError(msg);
          return { ...result, error: msg };
        }
      },
      removeImported: () => {
        setState((s) => ({
          ...s,
          days: Object.fromEntries(Object.entries(s.days).map(([k, d]) => [k, { ...d, entries: d.entries.filter((e) => e.source !== 'cronometer') }])),
        }));
        remote((id) => supabase!.from('entries').delete().eq('user_id', id).eq('source', 'cronometer'));
      },
      setPlan: (plan, phase) => {
        if (!stateRef.current.profile) return;
        const next = { plan, ...(phase !== undefined ? { phase } : {}) };
        setState((s) => ({ ...s, profile: s.profile && { ...s.profile, ...next } }));
        remote((id) => supabase!.from('profiles').update(next).eq('user_id', id));
      },
      setDayStatus: (k, status) => {
        setState((s) => {
          const d = s.days[k] ?? { entries: [] };
          const next = { ...d };
          if (status) next.status = status;
          else delete next.status;
          return { ...s, days: { ...s.days, [k]: next } };
        });
        remote((id) =>
          status
            ? supabase!.from('day_status').upsert({ user_id: id, day: k, status })
            : supabase!.from('day_status').delete().eq('user_id', id).eq('day', k),
        );
      },
      setGoal: (goalLb, goalDate, deficitTarget) => {
        if (!stateRef.current.profile) return;
        setState((s) => ({ ...s, profile: s.profile && { ...s.profile, goalLb, goalDate, deficitTarget } }));
        remote((id) => supabase!.from('profiles').update({ goal_lb: goalLb, goal_date: goalDate, deficit_target: deficitTarget }).eq('user_id', id));
      },
      reloadFromAccount: async () => {
        if (!userId) return false;
        try {
          const server = await pull(userId);
          if (!server) return false;
          setState({ ...server, theme: stateRef.current.theme });
          setSyncError(null);
          return true;
        } catch (e) {
          setSyncError(e instanceof Error ? e.message : 'Sync failed');
          return false;
        }
      },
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
