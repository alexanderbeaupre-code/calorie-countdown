/**
 * App state: profile, daily logs and clock mode.
 *
 * Local-first: everything is saved on the device immediately, so the app works offline
 * and without an account. When Supabase is configured and the user is signed in, every
 * change is also written to the database, and on sign-in the device and server are merged.
 */
import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { mealForTime, mealId, MEALS, parseKey, todayKey, type Days, type DayStatus, type Entry, type Favorite, type Meal, type MealDef, type Profile, type Recipe } from '@/core/clock';
import { addNutrients, cleanNutrients, type Nutrients } from '@/core/nutrients';
import { stableId, type CronometerImport } from '@/core/cronometer';
import { mealPlanOf } from '@/core/mealplan';
import { findEntry, mergePending, noPending, type Pending } from '@/core/sync';
import type { BioKind, Reading } from '@/core/biometrics';
import type { Note } from '@/core/notes';
import { phaseKind, type Phase, type Plan } from '@/core/plan';
import { burnModel, type BurnModel } from '@/core/burn';
import { customFood, recordUse, type Food, type UsedFood } from '@/data/foods';
import { storage } from '@/lib/local-storage';
import { supabase } from '@/lib/supabase';
import type { ThemeMode } from '@/ui/theme';

export type ClockMode = 'meal' | 'today' | 'overall';
type Saved = {
  v: 1; profile: Profile | null; days: Days; mode: ClockMode;
  favorites: Favorite[]; recipes: Recipe[]; history: UsedFood[];
  meals: MealDef[]; // the user's own meal categories, after the built-in four
  theme: ThemeMode; // this device only
  /**
   * Changes not yet confirmed by the server (made signed out, offline, or when a request failed).
   * Loading the account merges these on top instead of losing them, then sends them.
   */
  pending: Pending;
  device: string; // random id for this install, used to make imported ids unique before sign-in
  owner?: string | null; // the account this copy belongs to; another account signing in starts from its own data
};


const KEY = 'calorie-countdown:v1';
const OLD_KEY = 'countdown-calorie:v1'; // name before the rename; read once and migrated
const empty: Saved = { v: 1, profile: null, days: {}, mode: 'today', favorites: [], recipes: [], history: [], meals: [], theme: 'dark', pending: noPending, device: '' };
/** Typical hour of each meal, for entries added to a past day. */
const MEAL_HOUR: Record<string, number> = { breakfast: 8, lunch: 12.5, snack: 15.5, dinner: 18.5 };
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
  // Data saved before the rename lives under the old key
  const s = cur?.profile ? cur : parse(storage?.getItem(OLD_KEY)) ?? cur ?? empty;
  return { ...s, pending: s.pending ?? noPending, device: s.device || uid() };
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
  prefs?: Prefs | null;
};
/** Settings kept in the profiles.prefs jsonb column. */
type Prefs = Pick<Profile, 'burnMode' | 'manualBurn' | 'bodyFat' | 'mealPlan' | 'pastPhases' | 'closedMeals' | 'movePills' | 'bioPills' | 'notePills' | 'pills' | 'waitMeal' | 'wentWild' | 'missedAsked' | 'dayOrder' | 'skipped' | 'flow' | 'dayUse' | 'dayMeals'>;
const prefsOf = (p: Profile): Prefs => ({ burnMode: p.burnMode, manualBurn: p.manualBurn ?? null, bodyFat: p.bodyFat ?? null, mealPlan: p.mealPlan ?? null, pastPhases: p.pastPhases ?? [], closedMeals: p.closedMeals ?? null, movePills: p.movePills ?? [], bioPills: p.bioPills ?? [], notePills: p.notePills ?? [], pills: p.pills ?? null, waitMeal: p.waitMeal ?? null, wentWild: p.wentWild ?? true, missedAsked: p.missedAsked ?? null, dayOrder: p.dayOrder ?? null, skipped: p.skipped ?? null, flow: p.flow ?? null, dayUse: p.dayUse ?? null, dayMeals: p.dayMeals ?? null });
const toRow = (userId: string, p: Profile, mode: ClockMode): ProfileRow => ({
  user_id: userId, weight_lb: p.weightLb, goal_lb: p.goalLb, height_in: p.heightIn, age: p.age, sex: p.sex,
  activity: p.activity, deficit_target: p.deficitTarget, burn_override: p.burnOverride, clock_mode: mode,
  day_start_hour: p.dayStartHour ?? 0, kitchen_close: p.kitchenClose ?? null,
  plan: p.plan ?? 'goal', phase: p.phase ?? null, goal_date: p.goalDate ?? null,
  prefs: prefsOf(p),
});
const fromRow = (r: ProfileRow): Profile => ({
  weightLb: Number(r.weight_lb), goalLb: Number(r.goal_lb), heightIn: Number(r.height_in), age: r.age, sex: r.sex,
  activity: Number(r.activity), deficitTarget: r.deficit_target, burnOverride: r.burn_override,
  dayStartHour: r.day_start_hour ?? 0, kitchenClose: r.kitchen_close ?? null,
  plan: r.plan ?? 'goal', phase: r.phase ?? null, goalDate: r.goal_date ?? null,
  ...(r.prefs?.burnMode ? { burnMode: r.prefs.burnMode } : {}),
  manualBurn: r.prefs?.manualBurn ?? null, bodyFat: r.prefs?.bodyFat ?? null, mealPlan: r.prefs?.mealPlan ?? null,
  pastPhases: Array.isArray(r.prefs?.pastPhases) ? r.prefs!.pastPhases : [],
  closedMeals: r.prefs?.closedMeals ?? null,
  movePills: Array.isArray(r.prefs?.movePills) ? r.prefs!.movePills : [],
  bioPills: Array.isArray(r.prefs?.bioPills) ? r.prefs!.bioPills : [],
  notePills: Array.isArray(r.prefs?.notePills) ? r.prefs!.notePills : [],
  pills: r.prefs?.pills && typeof r.prefs.pills === 'object' ? r.prefs.pills : null,
  waitMeal: r.prefs?.waitMeal ?? null,
  wentWild: r.prefs?.wentWild !== false,
  missedAsked: typeof r.prefs?.missedAsked === 'string' ? r.prefs.missedAsked : null,
  dayOrder: r.prefs?.dayOrder && Array.isArray(r.prefs.dayOrder.keys) ? r.prefs.dayOrder : null,
  skipped: r.prefs?.skipped && Array.isArray(r.prefs.skipped.items) ? r.prefs.skipped : null,
  flow: r.prefs?.flow && typeof r.prefs.flow.under === 'string' ? r.prefs.flow : null,
  dayUse: r.prefs?.dayUse && typeof r.prefs.dayUse.items === 'object' ? r.prefs.dayUse : null,
  dayMeals: r.prefs?.dayMeals && Array.isArray(r.prefs.dayMeals.items) ? r.prefs.dayMeals : null,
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
  const [p, e, w, st, bio, nt] = await Promise.all([
    sb.from('profiles').select('*').eq('user_id', userId).maybeSingle(),
    // The API returns at most 1,000 rows per request, so page through everything
    fetchAll((from, to) => sb.from('entries').select('id,day,kind,kcal,label,logged_at,meal,nutrients,source,time_set,planned').eq('user_id', userId).order('id').range(from, to)),
    fetchAll((from, to) => sb.from('weigh_ins').select('day,weight_lb,weighed_at,time_set').eq('user_id', userId).order('day').range(from, to)),
    fetchAll((from, to) => sb.from('day_status').select('day,status').eq('user_id', userId).order('day').range(from, to)),
    fetchAll((from, to) => sb.from('biometrics').select('id,day,kind,value,value2,measured_at,source,time_set').eq('user_id', userId).order('id').range(from, to)),
    fetchAll((from, to) => sb.from('notes').select('id,day,kind,rating,text,noted_at,time_set').eq('user_id', userId).order('id').range(from, to)),
  ]);
  if (p.error || e.error || w.error || st.error || bio.error || nt.error) throw p.error ?? e.error ?? w.error ?? st.error ?? bio.error ?? nt.error;
  if (!p.data) return null;
  const days: Days = {};
  const day = (k: string) => (days[k] ??= { entries: [] });
  for (const r of e.data ?? []) {
    const d = day(r.day);
    (r.planned ? (d.planned ??= []) : d.entries).push({ ...(r.planned ? { planned: true } : {}), id: r.id, kind: r.kind, kcal: r.kcal, label: r.label, at: new Date(r.logged_at).getTime(), meal: r.meal ?? undefined, nutrients: cleanNutrients(r.nutrients), ...(r.source === 'cronometer' ? { source: 'cronometer' as const } : {}), ...(r.time_set ? { timeSet: true } : {}) });
  }
  for (const r of w.data ?? []) {
    day(r.day).weightLb = Number(r.weight_lb);
    if (r.weighed_at) day(r.day).weighedAt = new Date(r.weighed_at).getTime();
    if (r.time_set) day(r.day).weighTimeSet = true;
  }
  for (const r of st.data ?? []) if (r.status === 'fast' || r.status === 'skip') day(r.day).status = r.status;
  for (const r of bio.data ?? []) {
    const d = day(r.day);
    (d.bio ??= []).push({ id: r.id, kind: r.kind, value: Number(r.value), value2: r.value2 == null ? null : Number(r.value2), at: new Date(r.measured_at).getTime(), source: r.source, ...(r.time_set ? { timeSet: true } : {}) });
  }
  for (const r of nt.data ?? []) {
    (day(r.day).notes ??= []).push({ id: r.id, kind: r.kind, rating: r.rating ?? null, text: r.text ?? '', at: new Date(r.noted_at).getTime(), ...(r.time_set ? { timeSet: true } : {}) });
  }
  const row = p.data as ProfileRow;
  return {
    v: 1, profile: fromRow(row), days, mode: row.clock_mode,
    favorites: Array.isArray(row.favorites) ? row.favorites : [],
    recipes: Array.isArray(row.recipes) ? row.recipes : [],
    history: Array.isArray(row.history) ? row.history : [],
    meals: Array.isArray(row.meals) ? row.meals : [],
    theme: 'dark', pending: noPending, device: '',
  };
}

const entryRow = (userId: string, day: string, e: Entry) => ({
  id: e.id, user_id: userId, day, kind: e.kind, kcal: e.kcal, label: e.label, logged_at: new Date(e.at).toISOString(),
  meal: e.meal ?? null, nutrients: e.nutrients ?? null, source: e.source ?? 'manual', time_set: !!e.timeSet, planned: !!e.planned,
});

const bioRow = (userId: string, day: string, r: Reading) => ({
  id: r.id, user_id: userId, day, kind: r.kind, value: r.value, value2: r.value2 ?? null, measured_at: new Date(r.at).toISOString(), source: r.source ?? 'manual', time_set: !!r.timeSet,
});

const weighRow = (userId: string, day: string, d: { weightLb?: number; weighedAt?: number | null; weighTimeSet?: boolean }) => ({
  user_id: userId, day, weight_lb: d.weightLb!, ...(d.weighedAt ? { weighed_at: new Date(d.weighedAt).toISOString() } : {}), time_set: !!d.weighTimeSet,
});

const noteRow = (userId: string, day: string, n: Note) => ({
  id: n.id, user_id: userId, day, kind: n.kind, rating: n.rating ?? null, text: n.text, noted_at: new Date(n.at).toISOString(), time_set: !!n.timeSet,
});

/** Send unsent changes. Returns what's still pending (empty when everything went through). */
async function flushPending(userId: string, s: Saved): Promise<Pending> {
  const p = s.pending ?? noPending;
  if (!supabase || (!p.upsert.length && !p.del.length && !p.weights.length)) return p;
  const rows = p.upsert.map((id) => findEntry(s.days, id)).filter((x): x is [string, Entry] => !!x).map(([k, e]) => entryRow(userId, k, e));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase.from('entries').upsert(rows.slice(i, i + 500));
    if (error) throw error;
  }
  for (let i = 0; i < p.del.length; i += 200) {
    const { error } = await supabase.from('entries').delete().in('id', p.del.slice(i, i + 200));
    if (error) throw error;
  }
  const weighs = p.weights.filter((k) => s.days[k]?.weightLb != null).map((k) => weighRow(userId, k, s.days[k]));
  if (weighs.length) {
    const { error } = await supabase.from('weigh_ins').upsert(weighs);
    if (error) throw error;
  }
  return noPending;
}

async function pushAll(userId: string, s: Saved) {
  if (!supabase || !s.profile) return;
  await supabase.from('profiles').upsert({ ...toRow(userId, s.profile, s.mode), favorites: s.favorites, recipes: s.recipes, history: s.history, meals: s.meals });
  const entries = Object.entries(s.days).flatMap(([day, d]) =>
    [...d.entries, ...(d.planned ?? [])].map((e) => entryRow(userId, day, e)),
  );
  for (let i = 0; i < entries.length; i += 500) {
    const { error } = await supabase.from('entries').upsert(entries.slice(i, i + 500));
    if (error) throw error;
  }
  const weighs = Object.entries(s.days)
    .filter(([, d]) => d.weightLb)
    .map(([day, d]) => weighRow(userId, day, d));
  for (let i = 0; i < weighs.length; i += 500) {
    const { error } = await supabase.from('weigh_ins').upsert(weighs.slice(i, i + 500));
    if (error) throw error;
  }  const readings = Object.entries(s.days).flatMap(([day, d]) => (d.bio ?? []).map((r) => bioRow(userId, day, r)));
  for (let i = 0; i < readings.length; i += 500) {
    const { error } = await supabase.from('biometrics').upsert(readings.slice(i, i + 500));
    if (error) throw error;
  }
  const notes = Object.entries(s.days).flatMap(([day, d]) => (d.notes ?? []).map((n) => noteRow(userId, day, n)));
  for (let i = 0; i < notes.length; i += 500) {
    const { error } = await supabase.from('notes').upsert(notes.slice(i, i + 500));
    if (error) throw error;
  }
  const statuses = Object.entries(s.days).filter(([, d]) => d.status).map(([day, d]) => ({ user_id: userId, day, status: d.status! }));
  if (statuses.length) {
    const { error } = await supabase.from('day_status').upsert(statuses);
    if (error) throw error;
  }
}

/* ---------- context ---------- */

type Store = Omit<Saved, 'profile'> & {
  /** The profile with the burn in force today (measured, formula or manual) as burnOverride. */
  profile: Profile | null;
  /** The saved profile as stored. */
  rawProfile: Profile | null;
  /** Burn model: today's burn, the measured estimate, and the burn that counted on any past day. */
  burn: BurnModel | null;
  /** Change burn mode, manual burn, body fat or the meal plan (saved immediately). */
  setPrefs: (patch: Partial<Prefs>) => void;
  /** Change an entry's calories, label or meal. */
  updateEntry: (day: string, id: string, patch: Partial<Pick<Entry, 'kcal' | 'label' | 'meal' | 'at' | 'timeSet'>>) => void;
  updateFavorite: (id: string, patch: Partial<Pick<Favorite, 'label' | 'kcal'>>) => void;
  renameRecipe: (id: string, name: string) => void;
  removeRecipeItem: (id: string, index: number) => void;
  session: Session | null;
  syncError: string | null;
  saveProfile: (p: Profile) => void;
  setMode: (m: ClockMode) => void;
  /** Log calories. Pass `food` when it came from search or history so it is remembered. */
  /** `day` logs to a past day (defaults to today). */
  addEntry: (kind: Entry['kind'], kcal: number, label?: string, meal?: Meal, extra?: { nutrients?: Nutrients; food?: Food; planned?: boolean }, day?: string) => void;
  /** Planned food you ate: it moves into the log (at the current time when it's today). */
  eatPlanned: (day: string, id: string) => void;
  removeEntry: (day: string, id: string) => void;
  toggleFavorite: (e: Entry) => void;
  isFavorite: (e: Entry) => boolean;
  removeFavorite: (id: string) => void;
  logFavorite: (f: Favorite, meal: Meal, day?: string, planned?: boolean) => void;
  addToRecipe: (e: Entry, recipe: { id?: string; name?: string }) => void;
  removeRecipe: (id: string) => void;
  /** Save a whole meal's foods as one recipe; returns its id. */
  saveMealRecipe: (name: string, entries: Entry[]) => string | null;
  logRecipe: (r: Recipe, meal: Meal, day?: string, planned?: boolean) => void;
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
  /** Weigh-in for today, or another day (Report). */
  setWeight: (lb: number, day?: string) => void;
  removeWeight: (day: string) => void;
  /** Change a day's weigh-in: weight and/or time (a changed time is marked as set by hand). */
  editWeight: (day: string, patch: { lb?: number; at?: number }) => void;
  editReading: (day: string, id: string, patch: { value?: number; value2?: number | null; at?: number }) => void;
  editNote: (day: string, id: string, patch: { rating?: number | null; text?: string; at?: number }) => void;
  /** Log a biometric reading for today, or another day (Report). Body fat also updates the formula's body fat. */
  addReading: (kind: BioKind, value: number, value2?: number, day?: string) => void;
  removeReading: (day: string, id: string) => void;
  /** Add a note or rating for today (or another day, from the Report). */
  addNote: (kind: string, rating: number | null, text: string, day?: string) => void;
  removeNote: (day: string, id: string) => void;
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
        const local = stateRef.current;
        const mine = !local.owner || local.owner === userId; // data on this device is this account's (or from before sign-in)
        if (server) {
          const merged = { ...(mine ? mergePending(server, local) : server), theme: local.theme, device: local.device, owner: userId };
          setState(merged);
          const left = await flushPending(userId, merged);
          if (!cancelled) setState((s) => ({ ...s, pending: left }));
        } else if (mine) {
          await pushAll(userId, local);
          if (!cancelled) setState((s) => ({ ...s, pending: noPending, owner: userId }));
        } else {
          // A new account on a device that held someone else's data: start fresh
          setState({ ...empty, theme: local.theme, device: local.device, owner: userId });
        }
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
    (fn: (id: string) => PromiseLike<{ error: { message: string } | null }>, onOk?: () => void) => {
      if (!supabase || !userId) return;
      fn(userId).then(
        (r) => {
          setSyncError(r.error ? r.error.message : null);
          if (!r.error) onOk?.();
        },
        (e: unknown) => setSyncError(e instanceof Error ? e.message : 'Sync failed'),
      );
    },
    [userId],
  );

  /** Mark entry/weight changes as unsent; clear them once the server confirms. */
  const mark = useCallback((add: Partial<Pending>) => {
    setState((s) => {
      const p = s.pending ?? noPending;
      const del = new Set([...p.del, ...(add.del ?? [])]);
      const upsert = new Set([...p.upsert, ...(add.upsert ?? [])].filter((id) => !(add.del ?? []).includes(id)));
      for (const id of add.upsert ?? []) del.delete(id);
      return { ...s, pending: { upsert: [...upsert], del: [...del], weights: [...new Set([...p.weights, ...(add.weights ?? [])])] } };
    });
  }, []);
  const settle = useCallback((done: Partial<Pending>) => {
    setState((s) => {
      const p = s.pending ?? noPending;
      const rm = (xs: string[], ys: string[] = []) => xs.filter((x) => !ys.includes(x));
      return { ...s, pending: { upsert: rm(p.upsert, done.upsert), del: rm(p.del, done.del), weights: rm(p.weights, done.weights) } };
    });
  }, []);

  const setLists = useCallback(
    (patch: Partial<Pick<Saved, 'favorites' | 'recipes' | 'meals'>>) => {
      setState((s) => ({ ...s, ...patch }));
      remote((id) => supabase!.from('profiles').update(patch).eq('user_id', id));
    },
    [remote],
  );

  const store = useMemo<Store>(() => {
    const today = () => todayKey(stateRef.current.profile);
    const raw = state.profile;
    const tk = today();
    const burn = raw ? burnModel(raw, state.days, tk) : null;
    // Kitchen closes was removed from the design: the clock ignores any saved value
    const profile = raw && burn ? { ...raw, burnOverride: burn.today, kitchenClose: null } : null;
    const savePrefs = (next: Profile) => remote((id) => supabase!.from('profiles').update({ prefs: prefsOf(next) }).eq('user_id', id));
    const api: Store = {
      ...state,
      profile,
      rawProfile: raw,
      burn,
      setPrefs: (patch) => {
        const cur = stateRef.current.profile;
        if (!cur) return;
        const next = { ...cur, ...patch };
        setState((s) => ({ ...s, profile: s.profile && { ...s.profile, ...patch } }));
        savePrefs(next);
      },
      updateEntry: (day, entryId, patch) => {
        setState((s) => {
          const d = s.days[day];
          if (!d) return s;
          const up = (e: Entry) => (e.id === entryId ? { ...e, ...patch } : e);
          return { ...s, days: { ...s.days, [day]: { ...d, entries: d.entries.map(up), ...(d.planned && { planned: d.planned.map(up) }) } } };
        });
        const cur = stateRef.current.days[day];
        const e = cur?.entries.find((x) => x.id === entryId) ?? cur?.planned?.find((x) => x.id === entryId);
        if (!e) return;
        const next = { ...e, ...patch };
        mark({ upsert: [entryId] });
        remote((id) => supabase!.from('entries').upsert(entryRow(id, day, next)), () => settle({ upsert: [entryId] }));
      },
      updateFavorite: (fid, patch) => setLists({ favorites: stateRef.current.favorites.map((f) => (f.id === fid ? { ...f, ...patch } : f)) }),
      renameRecipe: (rid, name) => {
        const n = name.trim().slice(0, 60);
        if (n) setLists({ recipes: stateRef.current.recipes.map((r) => (r.id === rid ? { ...r, name: n } : r)) });
      },
      removeRecipeItem: (rid, i) => setLists({ recipes: stateRef.current.recipes.map((r) => (r.id === rid ? { ...r, items: r.items.filter((_, j) => j !== i) } : r)) }),
      session,
      syncError,
      saveProfile: (draft) => {
        const k = today();
        const cur = stateRef.current.profile;
        // Keep settings the stats form doesn't edit
        const p: Profile = {
          ...draft,
          burnMode: cur?.burnMode ?? draft.burnMode, manualBurn: cur?.manualBurn ?? draft.manualBurn ?? null, mealPlan: cur?.mealPlan ?? draft.mealPlan ?? null,
          pastPhases: cur?.pastPhases ?? draft.pastPhases ?? [], bodyFat: draft.bodyFat ?? null, closedMeals: cur?.closedMeals ?? null, movePills: cur?.movePills ?? [], bioPills: cur?.bioPills ?? [], notePills: cur?.notePills ?? [], pills: cur?.pills ?? null, waitMeal: cur?.waitMeal ?? null, wentWild: cur?.wentWild ?? true, missedAsked: cur?.missedAsked ?? null, dayOrder: cur?.dayOrder ?? null, skipped: cur?.skipped ?? null, flow: cur?.flow ?? null, dayUse: cur?.dayUse ?? null, dayMeals: cur?.dayMeals ?? null,
        };
        setState((s) => {
          const d = s.days[k] ?? { entries: [] };
          return { ...s, profile: p, days: { ...s.days, [k]: { ...d, weightLb: p.weightLb, weighedAt: Date.now() } } };
        });
        remote((id) => supabase!.from('profiles').upsert(toRow(id, p, stateRef.current.mode)));
        mark({ weights: [k] });
        remote((id) => supabase!.from('weigh_ins').upsert(weighRow(id, k, { weightLb: p.weightLb, weighedAt: Date.now() })), () => settle({ weights: [k] }));
      },
      setMode: (mode) => {
        setState((s) => ({ ...s, mode }));
        remote((id) => supabase!.from('profiles').update({ clock_mode: mode }).eq('user_id', id));
      },
      addEntry: (kind, kcal, label = '', meal, extra, dayK) => {
        // Zero-calorie foods (diet soda, black coffee) are fine; a workout needs calories
        if (!(kcal >= 0) || (kind === 'exercise' && !(kcal > 0))) return;
        const k = dayK ?? today();
        const planned = kind === 'food' && !!extra?.planned;
        // food planned ahead sits at its meal's planned time
        const slot = planned && meal ? mealPlanOf(stateRef.current.profile, stateRef.current.meals, k)[meal] : undefined;
        // A past day gets a time that fits its meal, so it sorts and groups sensibly
        const at = slot ? parseKey(k).getTime() + slot.at * 60_000
          : k === today() && !planned ? Date.now() : parseKey(k).getTime() + (MEAL_HOUR[kind === 'food' ? meal ?? '' : ''] ?? 12) * 3_600_000;
        const e: Entry = { id: uid(), kind, kcal: Math.round(kcal), label: label.trim().slice(0, 120), at };
        if (kind === 'food') e.meal = meal ?? mealForTime(new Date(at));
        if (extra?.nutrients) e.nutrients = extra.nutrients;
        if (planned) e.planned = true;
        // Remember foods for search: picked foods as-is, typed foods (with a real name) as a one-portion custom food
        const used = kind !== 'food' ? null : extra?.food ?? (e.label && !MEAL_NAMES.has(e.label.toLowerCase()) ? customFood(e.label, e.kcal, e.nutrients) : null);
        const history = used ? recordUse(stateRef.current.history, used, e.at) : null;
        setState((s) => {
          const d = s.days[k] ?? { entries: [] };
          return { ...s, ...(history && { history }), days: { ...s.days, [k]: planned ? { ...d, planned: [...(d.planned ?? []), e] } : { ...d, entries: [...d.entries, e] } } };
        });
        mark({ upsert: [e.id] });
        remote((id) => supabase!.from('entries').upsert(entryRow(id, k, e)), () => settle({ upsert: [e.id] }));
        if (history) remote((id) => supabase!.from('profiles').update({ history }).eq('user_id', id));
      },
      removeEntry: (day, entryId) => {
        setState((s) => {
          const d = s.days[day];
          if (!d) return s;
          return { ...s, days: { ...s.days, [day]: { ...d, entries: d.entries.filter((e) => e.id !== entryId), ...(d.planned && { planned: d.planned.filter((e) => e.id !== entryId) }) } } };
        });
        mark({ del: [entryId] });
        remote(() => supabase!.from('entries').delete().eq('id', entryId), () => settle({ del: [entryId] }));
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
      logFavorite: (f, meal, dayK, planned) => api.addEntry(f.kind, f.kcal, f.label, meal, { nutrients: f.nutrients, planned }, dayK),
      eatPlanned: (day, entryId) => {
        const e = stateRef.current.days[day]?.planned?.find((x) => x.id === entryId);
        if (!e) return;
        const next: Entry = { ...e, at: day === today() && !e.timeSet ? Date.now() : e.at };
        delete next.planned;
        setState((s) => {
          const d = s.days[day];
          if (!d) return s;
          return { ...s, days: { ...s.days, [day]: { ...d, entries: [...d.entries, next], planned: (d.planned ?? []).filter((x) => x.id !== entryId) } } };
        });
        mark({ upsert: [entryId] });
        remote((id) => supabase!.from('entries').upsert(entryRow(id, day, next)), () => settle({ upsert: [entryId] }));
      },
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
      saveMealRecipe: (name, entries) => {
        const items = entries.filter((e) => e.kind === 'food').map((e) => ({ label: e.label || 'Food', kcal: e.kcal, nutrients: e.nutrients }));
        const n = name.trim().slice(0, 60);
        if (!items.length || !n) return null;
        const id = uid();
        setLists({ recipes: [...stateRef.current.recipes, { id, name: n, items }] });
        return id;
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
        const added: string[] = [];
        const replaced: string[] = [];
        const weighDays: string[] = [];
        let entries = 0, weighIns = 0, skippedDays = 0;
        // Ids are stable per file row; mixing in the account (or this device) keeps them unique between people
        const salt = userId ?? cur.device;
        for (const [k, raw] of Object.entries(data.days)) {
          const inc = { ...raw, entries: raw.entries.map((e) => ({ ...e, id: stableId(`${salt}|${e.id}`) })) };
          const have = days[k] ?? { entries: [] };
          const own = have.entries.filter((e) => e.source !== 'cronometer');
          const skip = skipLoggedDays && own.length > 0 && inc.entries.length > 0;
          if (skip) skippedDays++;
          if (!skip) {
            added.push(...inc.entries.map((e) => e.id));
            const keepIds = new Set(inc.entries.map((e) => e.id));
            replaced.push(...have.entries.filter((e) => e.source === 'cronometer' && !keepIds.has(e.id)).map((e) => e.id));
          }
          if (have.weightLb == null && inc.weightLb != null) weighDays.push(k);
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
        mark({ upsert: added, del: replaced, weights: weighDays });

        const result: ImportResult = { days: changed.length, entries, weighIns, skippedDays, synced: false };
        if (!supabase || !userId) return result;
        try {
          const rows = changed.flatMap((k) => days[k].entries.filter((e) => e.source === 'cronometer').map((e) => entryRow(userId, k, e)));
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
          settle({ upsert: added, del: replaced, weights: weighDays });
          setSyncError(null);
          return { ...result, synced: true };
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'Sync failed';
          setSyncError(msg);
          return { ...result, error: msg };
        }
      },
      removeImported: () => {
        const ids = Object.values(stateRef.current.days).flatMap((d) => d.entries.filter((e) => e.source === 'cronometer').map((e) => e.id));
        mark({ del: ids });
        setState((s) => ({
          ...s,
          days: Object.fromEntries(Object.entries(s.days).map(([k, d]) => [k, { ...d, entries: d.entries.filter((e) => e.source !== 'cronometer') }])),
        }));
        remote((id) => supabase!.from('entries').delete().eq('user_id', id).eq('source', 'cronometer'), () => settle({ del: ids }));
      },
      setPlan: (plan, phase) => {
        const cur = stateRef.current.profile;
        if (!cur) return;
        const old = cur.phase;
        const tk = today();
        // A started cut or bulk that is replaced, ended or moved is kept for the Cut and Bulk reports
        const keep = phase !== undefined && old && old.start <= tk && (!phase || phaseKind(old) !== phaseKind(phase) || tk > old.end || phase.start !== old.start);
        const pastPhases = keep
          ? [...(cur.pastPhases ?? []).filter((x) => x.start !== old!.start || phaseKind(x) !== phaseKind(old)), old!]
          : cur.pastPhases ?? [];
        const next = { plan, ...(phase !== undefined ? { phase } : {}) };
        setState((s) => ({ ...s, profile: s.profile && { ...s.profile, ...next, pastPhases } }));
        remote((id) => supabase!.from('profiles').update({ ...next, prefs: prefsOf({ ...cur, ...next, pastPhases }) }).eq('user_id', id));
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
          const local = stateRef.current;
          const merged = { ...mergePending(server, local), theme: local.theme, device: local.device, owner: userId };
          setState(merged);
          const left = await flushPending(userId, merged);
          setState((s) => ({ ...s, pending: left }));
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
      logRecipe: (r, meal, dayK, planned) => {
        const kcal = r.items.reduce((a, i) => a + i.kcal, 0);
        const nutrients = r.items.reduce<Nutrients | undefined>((a, i) => addNutrients(a, i.nutrients), undefined);
        api.addEntry('food', kcal, r.name, meal, { nutrients, planned }, dayK);
      },
      setWeight: (lb, day) => {
        if (!(lb > 50 && lb < 1000)) return;
        const w = Math.round(lb * 10) / 10;
        const k = day ?? today();
        const isToday = k === today();
        const at = isToday ? Date.now() : parseKey(k).getTime() + 8 * 3_600_000;
        setState((s) => {
          const d = s.days[k] ?? { entries: [] };
          return { ...s, profile: s.profile && (isToday ? { ...s.profile, weightLb: w } : s.profile), days: { ...s.days, [k]: { ...d, weightLb: w, weighedAt: at } } };
        });
        mark({ weights: [k] });
        remote((id) => supabase!.from('weigh_ins').upsert(weighRow(id, k, { weightLb: w, weighedAt: at })), () => settle({ weights: [k] }));
        if (isToday) remote((id) => supabase!.from('profiles').update({ weight_lb: w }).eq('user_id', id));
      },
      editWeight: (k, patch) => {
        const d0 = stateRef.current.days[k];
        if (!d0 || d0.weightLb == null) return;
        const lb = patch.lb != null && patch.lb > 50 && patch.lb < 1000 ? Math.round(patch.lb * 10) / 10 : d0.weightLb;
        const next = { ...d0, weightLb: lb, ...(patch.at != null && patch.at !== d0.weighedAt ? { weighedAt: patch.at, weighTimeSet: true } : {}) };
        const isToday = k === today();
        setState((s) => ({ ...s, profile: s.profile && isToday ? { ...s.profile, weightLb: lb } : s.profile, days: { ...s.days, [k]: next } }));
        mark({ weights: [k] });
        remote((id) => supabase!.from('weigh_ins').upsert(weighRow(id, k, next)), () => settle({ weights: [k] }));
        if (isToday && lb !== d0.weightLb) remote((id) => supabase!.from('profiles').update({ weight_lb: lb }).eq('user_id', id));
      },
      editReading: (k, rid, patch) => {
        const r0 = stateRef.current.days[k]?.bio?.find((r) => r.id === rid);
        if (!r0) return;
        const r: Reading = { ...r0, ...(patch.value != null ? { value: patch.value } : {}), ...('value2' in patch ? { value2: patch.value2 ?? null } : {}),
          ...(patch.at != null && patch.at !== r0.at ? { at: patch.at, timeSet: true } : {}) };
        setState((s) => {
          const d = s.days[k];
          return d?.bio ? { ...s, days: { ...s.days, [k]: { ...d, bio: d.bio.map((x) => (x.id === rid ? r : x)) } } } : s;
        });
        remote((id) => supabase!.from('biometrics').upsert(bioRow(id, k, r)));
      },
      editNote: (k, nid, patch) => {
        const n0 = stateRef.current.days[k]?.notes?.find((n) => n.id === nid);
        if (!n0) return;
        const n: Note = { ...n0, ...('rating' in patch ? { rating: patch.rating ?? null } : {}), ...(patch.text != null ? { text: patch.text.trim().slice(0, 2000) } : {}),
          ...(patch.at != null && patch.at !== n0.at ? { at: patch.at, timeSet: true } : {}) };
        setState((s) => {
          const d = s.days[k];
          return d?.notes ? { ...s, days: { ...s.days, [k]: { ...d, notes: d.notes.map((x) => (x.id === nid ? n : x)) } } } : s;
        });
        remote((id) => supabase!.from('notes').upsert(noteRow(id, k, n)));
      },
      removeWeight: (k) => {
        setState((s) => {
          const d = s.days[k];
          if (!d || d.weightLb == null) return s;
          const { weightLb: _w, weighedAt: _a, weighTimeSet: _t, ...rest } = d;
          return { ...s, days: { ...s.days, [k]: rest } };
        });
        remote((id) => supabase!.from('weigh_ins').delete().eq('user_id', id).eq('day', k));
      },
      addReading: (kind, value, value2, day) => {
        const k = day ?? today();
        const isToday = k === today();
        const r: Reading = { id: uid(), kind, value, value2: value2 ?? null, at: isToday ? Date.now() : parseKey(k).getTime() + 8 * 3_600_000, source: 'manual' };
        setState((s) => {
          const d = s.days[k] ?? { entries: [] };
          return { ...s, days: { ...s.days, [k]: { ...d, bio: [...(d.bio ?? []), r] } } };
        });
        remote((id) => supabase!.from('biometrics').upsert(bioRow(id, k, r)));
        const cur = stateRef.current.profile;
        if (kind === 'body_fat' && isToday && cur && value >= 3 && value <= 60) {
          const next = { ...cur, bodyFat: Math.round(value * 10) / 10 };
          setState((s) => ({ ...s, profile: s.profile && { ...s.profile, bodyFat: next.bodyFat } }));
          savePrefs(next);
        }
      },
      removeReading: (k, rid) => {
        setState((s) => {
          const d = s.days[k];
          if (!d?.bio) return s;
          return { ...s, days: { ...s.days, [k]: { ...d, bio: d.bio.filter((r) => r.id !== rid) } } };
        });
        remote(() => supabase!.from('biometrics').delete().eq('id', rid));
      },
      addNote: (kind, rating, text, day) => {
        const k = day ?? today();
        // a note on a past day sits at noon of that day
        const at = k === today() ? Date.now() : parseKey(k).getTime() + 12 * 3_600_000;
        const n: Note = { id: uid(), kind, rating: rating ?? null, text: text.trim().slice(0, 2000), at };
        setState((s) => {
          const d = s.days[k] ?? { entries: [] };
          return { ...s, days: { ...s.days, [k]: { ...d, notes: [...(d.notes ?? []), n] } } };
        });
        remote((id) => supabase!.from('notes').upsert(noteRow(id, k, n)));
      },
      removeNote: (k, nid) => {
        setState((s) => {
          const d = s.days[k];
          if (!d?.notes) return s;
          return { ...s, days: { ...s.days, [k]: { ...d, notes: d.notes.filter((n) => n.id !== nid) } } };
        });
        remote(() => supabase!.from('notes').delete().eq('id', nid));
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
  }, [state, session, syncError, remote, setLists, mark, settle]);


  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore must be used inside StoreProvider');
  return s;
}
