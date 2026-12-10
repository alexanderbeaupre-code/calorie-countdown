import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';

import type { Meal } from '@/core/clock';
import { kcalFor, searchPackaged, searchUsda, type Food } from '@/data/foods';
import { useStore } from '@/data/store';

import { Button } from './Button';
import { C, fmt, s } from './theme';

const QTY = [0.5, 1, 1.5, 2, 3];
const MEAL_NAMES = new Set(['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Food']);

/** Recent foods: distinct labelled food entries, newest first. */
function useRecents() {
  const { days } = useStore();
  return useMemo(() => {
    const seen = new Set<string>();
    const out: { label: string; kcal: number }[] = [];
    const all = Object.values(days).flatMap((d) => d.entries).filter((e) => e.kind === 'food' && e.label && !MEAL_NAMES.has(e.label));
    all.sort((a, b) => b.at - a.at);
    for (const e of all) {
      const k = `${e.label}|${e.kcal}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ label: e.label, kcal: e.kcal });
      if (out.length >= 8) break;
    }
    return out;
  }, [days]);
}

function Picker({ food, meal, onDone }: { food: Food; meal: Meal; onDone: () => void }) {
  const { addEntry } = useStore();
  const [pi, setPi] = useState(0);
  const [qty, setQty] = useState(1);
  const [grams, setGrams] = useState('');
  const g = Number(grams);
  const byGrams = grams.trim() !== '' && g > 0 && g <= 5000;
  const portion = food.portions[pi];
  const kcal = byGrams ? Math.round((food.kcal100g * g) / 100) : kcalFor(food, portion, qty);
  const label = byGrams ? `${food.name}, ${Math.round(g)} g` : `${food.name}${qty === 1 ? '' : ` ×${qty}`}, ${portion.label}`;
  const chip = (on: boolean) => ({ paddingHorizontal: 10, minHeight: 36, justifyContent: 'center' as const, borderRadius: 10, borderWidth: 1, borderColor: on ? C.glow : C.line });
  return (
    <View style={{ backgroundColor: '#0B1510', borderRadius: 12, padding: 10, gap: 8, marginTop: 6 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, opacity: byGrams ? 0.4 : 1 }}>
        {food.portions.map((p, i) => (
          <Pressable key={p.label + i} onPress={() => { setPi(i); setGrams(''); }} accessibilityRole="button" accessibilityState={{ selected: !byGrams && i === pi }} style={chip(!byGrams && i === pi)}>
            <Text style={{ color: !byGrams && i === pi ? C.glow : C.ink, fontSize: 14 }}>{p.label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center', opacity: byGrams ? 0.4 : 1 }}>
        {QTY.map((q) => (
          <Pressable key={q} onPress={() => { setQty(q); setGrams(''); }} accessibilityRole="button" accessibilityState={{ selected: !byGrams && q === qty }} style={[chip(!byGrams && q === qty), { width: 48, alignItems: 'center' }]}>
            <Text style={{ color: !byGrams && q === qty ? C.glow : C.ink, fontSize: 14 }}>×{q}</Text>
          </Pressable>
        ))}
      </View>
      <View style={[s.row]}>
        <Text style={s.dim}>or</Text>
        <TextInput value={grams} onChangeText={setGrams} placeholder="grams" placeholderTextColor={C.dim} keyboardType="decimal-pad" accessibilityLabel="Grams"
          style={[s.input, { flexGrow: 0, flexShrink: 0, flexBasis: 110, width: 110, borderColor: byGrams ? C.glow : C.line }]} />
        <Text style={s.dim}>g</Text>
      </View>
      <Button
        label={`Add ${fmt(kcal)} kcal`}
        primary
        onPress={() => {
          addEntry('food', kcal, label.slice(0, 120), meal);
          onDone();
        }}
      />
    </View>
  );
}

function Row({ food, meal, open, onToggle, onDone }: { food: Food; meal: Meal; open: boolean; onToggle: () => void; onDone: () => void }) {
  const p = food.portions[0];
  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: C.line, paddingVertical: 8 }}>
      <Pressable onPress={onToggle} accessibilityRole="button" style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Text style={s.body} numberOfLines={2}>{food.name}</Text>
          <Text style={s.dim} numberOfLines={1}>
            {[food.detail, `${fmt(kcalFor(food, p, 1))} kcal per ${p.label}`].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <Text style={{ color: C.coral, fontSize: 22 }}>{open ? '−' : '+'}</Text>
      </Pressable>
      {open && <Picker food={food} meal={meal} onDone={onDone} />}
    </View>
  );
}

export function FoodSearch({ meal }: { meal: Meal }) {
  const { addEntry } = useStore();
  const recents = useRecents();
  const [q, setQ] = useState('');
  const [usda, setUsda] = useState<Food[]>([]);
  const [packaged, setPackaged] = useState<Food[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [added, setAdded] = useState('');
  const ctl = useRef<AbortController | null>(null);

  useEffect(() => {
    const term = q.trim();
    ctl.current?.abort();
    if (term.length < 2) {
      setUsda([]); setPackaged([]); setBusy(false); setErr('');
      return;
    }
    const c = new AbortController();
    ctl.current = c;
    const t = setTimeout(async () => {
      setBusy(true); setErr('');
      const [a, b] = await Promise.allSettled([searchUsda(term, c.signal), searchPackaged(term, c.signal)]);
      if (c.signal.aborted) return;
      setUsda(a.status === 'fulfilled' ? a.value : []);
      setPackaged(b.status === 'fulfilled' ? b.value : []);
      if (a.status === 'rejected' && b.status === 'rejected') setErr('Search isn’t reachable right now. You can still add calories directly below.');
      setBusy(false);
    }, 300);
    return () => { clearTimeout(t); c.abort(); };
  }, [q]);

  const done = (label?: string) => {
    setOpen(null);
    setQ('');
    setAdded(label ? `Added ${label}.` : 'Added.');
  };
  const nothing = q.trim().length >= 2 && !busy && !usda.length && !packaged.length && !err;

  return (
    <View style={{ gap: 6 }}>
      <View style={[s.row]}>
        <TextInput value={q} onChangeText={(v) => { setQ(v); setAdded(''); }} placeholder="Search foods (e.g. greek yogurt)" placeholderTextColor={C.dim}
          style={s.input} autoCorrect={false} returnKeyType="search" accessibilityLabel="Search foods" />
        {busy && <ActivityIndicator color={C.glow} />}
      </View>
      {!!added && !q && <Text style={[s.dim, { color: C.glow }]}>{added}</Text>}
      {!!err && <Text style={[s.dim, { color: C.coral }]}>{err}</Text>}
      {nothing && <Text style={s.dim}>No matches. Try fewer words, like “chicken breast” instead of “grilled chicken breast with skin”.</Text>}

      {!q && recents.length > 0 && (
        <View style={{ gap: 6 }}>
          <Text style={s.dim}>Recent</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {recents.map((r) => (
              <Pressable key={r.label + r.kcal} onPress={() => { addEntry('food', r.kcal, r.label, meal); done(r.label); }} accessibilityRole="button"
                style={{ borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, maxWidth: '100%' }}>
                <Text style={{ color: C.ink, fontSize: 14 }} numberOfLines={1}>{r.label}</Text>
                <Text style={{ color: C.coral, fontSize: 13 }}>+{fmt(r.kcal)}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      {usda.length > 0 && <Text style={[s.dim, { marginTop: 4 }]}>Foods (USDA)</Text>}
      {usda.map((f) => (
        <Row key={f.key} food={f} meal={meal} open={open === f.key} onToggle={() => setOpen(open === f.key ? null : f.key)} onDone={() => done(f.name)} />
      ))}
      {packaged.length > 0 && <Text style={[s.dim, { marginTop: 8 }]}>Packaged foods (Open Food Facts, crowdsourced)</Text>}
      {packaged.map((f) => (
        <Row key={f.key} food={f} meal={meal} open={open === f.key} onToggle={() => setOpen(open === f.key ? null : f.key)} onDone={() => done(f.name)} />
      ))}
    </View>
  );
}
