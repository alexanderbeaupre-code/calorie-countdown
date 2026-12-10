/**
 * App state: profile, daily logs and clock mode.
 *
 * Local-first: everything is saved on the device immediately, so the app works offline
 * and without an account. When Supabase is configured and the user is signed in, every
 * change is also written to the database, and on sign-in the device and server are merged.
 */
import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { dayKey, mealForTime, type Days, type Entry, type Meal, type Profile } from '@/core/clock';
import { storage } from '@/lib/local-storage';
import { supabase } from '@/lib/supabase';

export type ClockMode = 'today' | 'overall';
type Saved = { v: 1; profile: Profile | null; days: Days; mode: ClockMode };

const KEY = 'calorie-countdown:v1';
const OLD_KEY = 'countdown-calorie:v1'; // name before the rename; read once and migrated
const empty: Saved = { v: 1, profile: null, days: {}, mode: 'today' };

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

const uid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

/* ---------- server mapping ---------- */

type ProfileRow = {
  user_id: string; weight_lb: number; goal_lb: number; height_in: number; age: number; sex: 'm' | 'f';
  activity: number; deficit_target: number; burn_override: number | null; clock_mode: ClockMode;
};
const toRow = (userId: string, p: Profile, mode: ClockMode): ProfileRow => ({
  user_id: userId, weight_lb: p.weightLb, goal_lb: p.goalLb, height_in: p.heightIn, age: p.age, sex: p.sex,
  activity: p.activity, deficit_target: p.deficitTarget, burn_override: p.burnOverride, clock_mode: mode,
});
const fromRow = (r: ProfileRow): Profile => ({
  weightLb: Number(r.weight_lb), goalLb: Number(r.goal_lb), heightIn: Number(r.height_in), age: r.age, sex: r.sex,
  activity: Number(r.activity), deficitTarget: r.deficit_target, burnOverride: r.burn_override,
});

async function pull(userId: string): Promise<Saved | null> {
  if (!supabase) return null;
  const [p, e, w] = await Promise.all([
    supabase.from('profiles').select('*').eq('user_id', userId).maybeSingle(),
    supabase.from('entries').select('id,day,kind,kcal,label,logged_at,meal').eq('user_id', userId),
    supabase.from('weigh_ins').select('day,weight_lb').eq('user_id', userId),
  ]);
  if (p.error || e.error || w.error) throw p.error ?? e.error ?? w.error;
  if (!p.data) return null;
  const days: Days = {};
  const day = (k: string) => (days[k] ??= { entries: [] });
  for (const r of e.data ?? []) {
    day(r.day).entries.push({ id: r.id, kind: r.kind, kcal: r.kcal, label: r.label, at: new Date(r.logged_at).getTime(), meal: r.meal ?? undefined });
  }
  for (const r of w.data ?? []) day(r.day).weightLb = Number(r.weight_lb);
  return { v: 1, profile: fromRow(p.data as ProfileRow), days, mode: (p.data as ProfileRow).clock_mode };
}

async function pushAll(userId: string, s: Saved) {
  if (!supabase || !s.profile) return;
  await supabase.from('profiles').upsert(toRow(userId, s.profile, s.mode));
  const entries = Object.entries(s.days).flatMap(([day, d]) =>
    d.entries.map((e) => ({ id: e.id, user_id: userId, day, kind: e.kind, kcal: e.kcal, label: e.label, logged_at: new Date(e.at).toISOString(), meal: e.meal ?? null })),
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
  addEntry: (kind: Entry['kind'], kcal: number, label?: string, meal?: Meal) => void;
  undoLast: () => void;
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
        if (server) setState(server);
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

  const store = useMemo<Store>(() => {
    const today = () => dayKey(new Date());
    return {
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
      addEntry: (kind, kcal, label = '', meal) => {
        if (!(kcal > 0)) return;
        const k = today();
        const e: Entry = { id: uid(), kind, kcal: Math.round(kcal), label: label.trim().slice(0, 120), at: Date.now() };
        if (kind === 'food') e.meal = meal ?? mealForTime(new Date());
        setState((s) => {
          const d = s.days[k] ?? { entries: [] };
          return { ...s, days: { ...s.days, [k]: { ...d, entries: [...d.entries, e] } } };
        });
        remote((id) =>
          supabase!.from('entries').insert({ id: e.id, user_id: id, day: k, kind, kcal: e.kcal, label: e.label, logged_at: new Date(e.at).toISOString(), meal: e.meal ?? null }),
        );
      },
      undoLast: () => {
        const k = today();
        const d = stateRef.current.days[k];
        if (!d?.entries.length) return;
        const last = [...d.entries].sort((a, b) => b.at - a.at)[0];
        setState((s) => ({ ...s, days: { ...s.days, [k]: { ...d, entries: d.entries.filter((e) => e.id !== last.id) } } }));
        remote(() => supabase!.from('entries').delete().eq('id', last.id));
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
  }, [state, session, syncError, remote]);

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore must be used inside StoreProvider');
  return s;
}
