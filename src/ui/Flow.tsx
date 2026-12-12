/**
 * Where calories flow after a meal or workout: Next (the next meal), Spread (over the meals ahead, by size)
 * or Bank (eat anytime). Each meal's summary row and each workout row carry the choice; Settings holds the
 * defaults. Today's taps are saved in prefs.dayUse.
 */
import { createElement, useState } from 'react';
import { Modal, Platform, Pressable, Text, View } from 'react-native';

import { todayKey, type Meal } from '@/core/clock';
import { DEFAULT_FLOW, mealClock, mealPlanOf, type Overflow, type SkipHow } from '@/core/mealplan';
import { useStore } from '@/data/store';

import { Button } from './Button';
import { useNow } from './useNow';
import { C, F, fmt, hov, s } from './theme';

const OPTIONS: { value: SkipHow; label: string }[] = [
  { value: 'next', label: 'Next' },
  { value: 'spread', label: 'Spread' },
  { value: 'bank', label: 'Bank' },
];

/** Today's Next meal clock plus setters for today's choices. */
export function useFlow() {
  const { profile, rawProfile, days, meals, setPrefs } = useStore();
  const now = useNow(1 / 30);
  if (!profile || !rawProfile) return null;
  const todayK = todayKey(profile, now);
  const c = mealClock(mealPlanOf(profile, meals, todayK), profile, days[todayK], now);
  const items = rawProfile.dayUse?.day === todayK ? rawProfile.dayUse.items : {};
  const skips = rawProfile.skipped?.day === todayK ? rawProfile.skipped.items : [];
  return {
    c, todayK,
    choose: (key: string, how: SkipHow) => setPrefs({ dayUse: { day: todayK, items: { ...items, [key]: how } } }),
    skip: (key: string) => setPrefs({ skipped: { day: todayK, items: [...skips.filter((x) => x.key !== key), { key, how: rawProfile.flow?.under ?? DEFAULT_FLOW.under }] } }),
    unskip: (key: string) => setPrefs({ skipped: { day: todayK, items: skips.filter((x) => x.key !== key) } }),
    /** Settle `key`'s overage with `how`; with `skip`, also skip those meals for today. */
    overflow: (key: string, how: SkipHow, skip: string[] = []) => setPrefs({
      dayUse: { day: todayK, items: { ...items, [key]: how, [`${key}!`]: how } },
      ...(skip.length ? { skipped: { day: todayK, items: [...skips.filter((x) => !skip.includes(x.key)), ...skip.map((k) => ({ key: k, how: 'next' as SkipHow }))] } } : {}),
    }),
    /** Overflow popups already answered today (marked `<meal>!` in dayUse). */
    answered: (key: string) => !!items[`${key}!`],
    /** Today's removed meals: skipped with nothing logged, plus meals an overage emptied when the default is Skip. */
    hidden: [
      ...skips.map((x) => x.key),
      ...((rawProfile.flow?.overflow ?? DEFAULT_FLOW.overflow) === 'skip' ? c.meals.filter((m) => m.closed && !m.chosen && m.how === 'next').flatMap((m) => m.emptied ?? []) : []),
    ],
  };
}

/** Next · Spread · Bank. Selected is neutral; hover shows the section colour. */
export function FlowChips({ value, onPick, color, label }: { value: SkipHow; onPick: (h: SkipHow) => void; color: string; label: string }) {
  return (
    <View style={[s.row, { gap: 4 }]} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {OPTIONS.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onPick(o.value)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${label}: ${o.label}`}
            style={(st) => ({ paddingHorizontal: 9, minHeight: 30, justifyContent: 'center', borderRadius: 8, borderWidth: 1,
              borderColor: hov(st) ? color : on ? C.line : 'transparent', backgroundColor: on ? C.line : 'transparent' })}>
            <Text style={{ color: on ? C.ink : C.dim, fontSize: 13, fontWeight: '600' }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const LONG: Record<SkipHow, string> = { next: 'Next meal', spread: 'Spread over meals ahead', bank: 'Bank (eat anytime)' };

/** A dropdown for the Settings defaults: a native select on the web, a tap-to-cycle button elsewhere. */
export function Select<T extends string>({ value, options, onPick, label }: { value: T; options: { value: T; label: string }[]; onPick: (v: T) => void; label: string }) {
  const cur = options.find((o) => o.value === value) ?? options[0];
  if (Platform.OS === 'web') {
    return createElement('select', {
      value: cur.value, 'aria-label': label,
      onChange: (e: { target: { value: string } }) => onPick(e.target.value as T),
      style: { minHeight: 38, borderRadius: 10, border: `1px solid ${C.line}`, background: C.panel, color: C.ink, padding: '0 10px', fontSize: 15, cursor: 'pointer' },
    }, options.map((o) => createElement('option', { key: o.value, value: o.value }, o.label)));
  }
  const i = options.indexOf(cur);
  return (
    <Pressable onPress={() => onPick(options[(i + 1) % options.length].value)} accessibilityRole="button" accessibilityLabel={`${label}: ${cur.label}`}
      style={(st) => ({ minHeight: 38, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: hov(st) ? C.dim : C.line, justifyContent: 'center' })}>
      <Text style={{ color: C.ink, fontSize: 15 }}>{cur.label} ▾</Text>
    </Pressable>
  );
}

export function FlowSelect({ value, onPick, label }: { value: SkipHow; onPick: (h: SkipHow) => void; label: string }) {
  return <Select value={value} onPick={onPick} label={label} options={OPTIONS.map((o) => ({ value: o.value, label: LONG[o.value] }))} />;
}

const OVERFLOW: { value: Overflow; label: string }[] = [
  { value: 'ask', label: 'Ask me' },
  { value: 'skip', label: 'Skip that meal' },
  { value: 'spread', label: 'Spread over meals ahead' },
  { value: 'bank', label: 'Bank (eat anytime)' },
];
export function OverflowSelect({ value, onPick, label }: { value: Overflow; onPick: (h: Overflow) => void; label: string }) {
  return <Select value={value} onPick={onPick} label={label} options={OVERFLOW} />;
}

const link = (text: string, onPress: () => void, a11y: string) => (
  <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y} hitSlop={8}>
    {(st) => <Text style={{ color: hov(st) ? C.ink : C.dim, fontSize: 13, fontWeight: '600', textDecorationLine: 'underline' }}>{text}</Text>}
  </Pressable>
);

/** The row under a meal (today): how it came out against its size and where the difference goes, or Skip. */
export function MealSummary({ meal }: { meal: Meal }) {
  const f = useFlow();
  if (!f) return null;
  const m = f.c.meals.find((x) => x.key === meal);
  if (!m) return null;
  const due = !m.closed && m.planned > 0 && (m.pending || Date.now() >= m.t);
  let text: string | null = null;
  if (m.skipped) text = `Skipped · ${fmt(m.planned)}`;
  else if (m.closed) {
    const target = m.logged + m.diff; // the meal's size when it settled
    text = `${fmt(m.logged)}/${fmt(target)} · ${Math.abs(m.diff) < 1 ? 'on plan' : `${fmt(Math.abs(m.diff))} ${m.diff > 0 ? 'under' : 'over'}`}`;
  }
  if (!text && !due) return null;
  return (
    <View style={[s.row, { justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginTop: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, borderWidth: 1, borderColor: C.line, borderStyle: 'dashed' }]}>
      {due ? (
        <>
          <Text style={[s.dim, { color: C.ink }]}>Not logged</Text>
          {link('Skip', () => f.skip(meal), `Skip ${m.label}`)}
        </>
      ) : (
        <>
          <View style={[s.row, { gap: 8 }]}>
            <Text style={[s.dim, { color: C.ink, fontVariant: ['tabular-nums'] }]}>{text}</Text>
            {m.skipped && link('Undo', () => f.unskip(meal), `Undo skipping ${m.label}`)}
          </View>
          {Math.abs(m.diff) >= 1 && m.how && <FlowChips value={m.how} onPick={(h) => f.choose(meal, h)} color={C.coral} label={`${m.label} ${m.diff > 0 ? 'leftover' : 'overage'}`} />}
        </>
      )}
    </View>
  );
}

/** Chips on a workout row (today): where its calories go. */
export function WorkoutFlow({ id, label }: { id: string; label: string }) {
  const f = useFlow();
  const w = f?.c.workouts.find((x) => x.id === id);
  if (!f || !w) return null;
  return (
    <View style={[s.row, { justifyContent: 'flex-end', paddingHorizontal: 12, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: C.line }]}>
      <FlowChips value={w.how} onPick={(h) => f.choose(id, h)} color={C.glow} label={`${label} calories`} />
    </View>
  );
}

/** The one line under the clock: banked calories to eat anytime (below zero when overages were banked). */
export function BankLine() {
  const f = useFlow();
  if (!f || Math.round(f.c.bank) === 0) return null;
  const b = f.c.bank;
  return (
    <Text style={{ color: b > 0 ? C.glow : C.coral, fontWeight: '700', fontSize: 15, textAlign: 'center' }}>
      Banked {b > 0 ? '+' : '−'}{fmt(Math.abs(b))} <Text style={{ color: C.dim, fontWeight: '400' }}>· {b > 0 ? 'eat anytime' : 'over so far'}</Text>
    </Text>
  );
}

const and = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/**
 * Asks once when a meal ran over by more than the next meal holds (default "Ask me"):
 * skip the meal(s) it emptied today, spread it over the meals ahead, or bank it.
 */
export function OverflowPopup() {
  const f = useFlow();
  const { rawProfile } = useStore();
  const [later, setLater] = useState<string[]>([]);
  if (!f || (rawProfile?.flow?.overflow ?? DEFAULT_FLOW.overflow) !== 'ask') return null;
  const m = f.c.meals.find((x) => x.closed && !x.skipped && !f.answered(x.key) && x.diff < -0.5 && x.how === 'next' && (x.emptied?.length ?? 0) > 0 && !later.includes(x.key));
  if (!m) return null;
  const gone = f.c.meals.filter((x) => m.emptied!.includes(x.key));
  const names = and(gone.map((x) => x.label.toLowerCase()));
  const first = gone[0];
  const close = () => setLater([...later, m.key]);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <Pressable onPress={close} accessibilityLabel="Not now" style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <Pressable onPress={() => {}} accessibilityRole="alert"
          style={{ width: '100%', maxWidth: 420, backgroundColor: C.panel, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 18, gap: 10 }}>
          <Text style={{ fontFamily: F.digits, fontSize: 18, color: C.ink }}>{m.label} ran {fmt(-m.diff)} over</Text>
          <Text style={[s.dim, { color: C.ink, lineHeight: 20 }]}>
            That’s more than your {fmt(first.planned)} {first.label.toLowerCase()}{gone.length > 1 ? ` (and ${and(gone.slice(1).map((x) => x.label.toLowerCase()))})` : ''}.
          </Text>
          <Button label={`Skip ${names} today`} primary tone="food" onPress={() => f.overflow(m.key, 'next', m.emptied!)} />
          <Button label="Spread it over the rest of the day" onPress={() => f.overflow(m.key, 'spread')} />
          <Button label="Bank it" onPress={() => f.overflow(m.key, 'bank')} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}
