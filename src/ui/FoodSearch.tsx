import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';

import type { Meal } from '@/core/clock';
import { kcalFor, matchUsed, nutrientsFor, searchPackaged, searchUsda, type Food, type UsedFood } from '@/data/foods';
import { useStore } from '@/data/store';

import { Button } from './Button';
import { Notice } from './Notice';
import { C, fmt, s, hov } from './theme';

/** 'can': add now or plan it for later; 'only': planning only (a day ahead). */
export type PlanMode = 'can' | 'only' | undefined;

function Picker({ food, meal, day, plan, onDone }: { food: Food; meal: Meal; day?: string; plan?: PlanMode; onDone: (planned?: boolean) => void }) {
  const { addEntry } = useStore();
  // opens with the amount you logged last time
  const last = (food as UsedFood).last;
  const [pi, setPi] = useState(() => Math.max(0, food.portions.findIndex((p) => p.label === last?.portion)));
  const [qtyText, setQtyText] = useState(last?.qty ? String(last.qty) : '1');
  const qn = Number(qtyText);
  const qty = qtyText.trim() !== '' && qn > 0 && qn <= 100 ? qn : 1;
  const [grams, setGrams] = useState(last?.grams ? String(last.grams) : '');
  const g = Number(grams);
  const byGrams = grams.trim() !== '' && g > 0 && g <= 5000;
  const portion = food.portions[pi];
  const kcal = byGrams ? Math.round((food.kcal100g * g) / 100) : kcalFor(food, portion, qty);
  const custom = food.source === 'custom';
  const usedGrams = byGrams ? g : portion.grams * qty;
  const label = byGrams
    ? `${food.name}, ${Math.round(g)} g`
    : custom
      ? `${food.name}${qty === 1 ? '' : ` ×${qty}`}`
      : `${food.name}${qty === 1 ? '' : ` ×${qty}`}, ${portion.label}`;
  const chip = (on: boolean) => ({ paddingHorizontal: 10, minHeight: 36, justifyContent: 'center' as const, borderRadius: 10, borderWidth: 1, borderColor: on ? C.coral : C.line, backgroundColor: on ? C.coralSoft : 'transparent' });
  return (
    <View style={{ backgroundColor: C.field, borderRadius: 12, padding: 10, gap: 8, marginTop: 6 }}>
      {!custom && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, opacity: byGrams ? 0.4 : 1 }}>
        {food.portions.map((p, i) => (
          <Pressable key={p.label + i} onPress={() => { setPi(i); setGrams(''); }} accessibilityRole="button" accessibilityState={{ selected: !byGrams && i === pi }} style={chip(!byGrams && i === pi)}>
            <Text style={{ color: !byGrams && i === pi ? C.coral : C.ink, fontSize: 14 }}>{p.label}</Text>
          </Pressable>
        ))}
      </View>}
      <View style={[s.row, { opacity: byGrams ? 0.4 : 1 }]}>
        <Text style={s.dim}>Quantity</Text>
        <TextInput value={qtyText} onChangeText={(t) => { setQtyText(t); setGrams(''); }} selectTextOnFocus placeholder="1" placeholderTextColor={C.dim} keyboardType="decimal-pad" accessibilityLabel="Quantity"
          style={[s.input, { flexGrow: 0, flexShrink: 0, flexBasis: 80, width: 80 }]} />
      </View>
      {!custom && <View style={[s.row]}>
        <Text style={s.dim}>or</Text>
        <TextInput value={grams} onChangeText={setGrams} placeholder="grams" placeholderTextColor={C.dim} keyboardType="decimal-pad" accessibilityLabel="Grams"
          style={[s.input, { flexGrow: 0, flexShrink: 0, flexBasis: 110, width: 110, borderColor: byGrams ? C.coral : C.line }]} />
        <Text style={s.dim}>g</Text>
      </View>}
      {(() => {
        const add = (planned: boolean) => {
          const amount = byGrams ? { portion: portion.label, qty: 1, grams: g } : { portion: portion.label, qty };
          addEntry('food', kcal, label.slice(0, 120), meal, { nutrients: nutrientsFor(food, usedGrams), food: { ...food, last: amount } as Food, planned }, day);
          onDone(planned);
        };
        return (
          <>
            {plan !== 'only' && <Button label={`Add ${fmt(kcal)} kcal`} primary tone="food" onPress={() => add(false)} />}
            {plan && <Button label={`Plan ${fmt(kcal)} kcal for later`} primary={plan === 'only'} tone="food" onPress={() => add(true)} />}
          </>
        );
      })()}
    </View>
  );
}

/** "Last time 17 g · 50 kcal" for a food you've logged with an amount before. */
function lastText(food: Food): string | null {
  const last = (food as UsedFood).last;
  if (!last || food.source === 'custom') return null;
  if (last.grams) return `Last time ${fmt(last.grams)} g · ${fmt(Math.round((food.kcal100g * last.grams) / 100))} kcal`;
  const p = food.portions.find((x) => x.label === last.portion);
  if (!p) return null;
  return `Last time ${last.qty === 1 ? '' : `${last.qty} × `}${p.label} · ${fmt(kcalFor(food, p, last.qty))} kcal`;
}

function Row({ food, meal, day, plan, open, onToggle, onDone }: { food: Food; meal: Meal; day?: string; plan?: PlanMode; open: boolean; onToggle: () => void; onDone: (planned?: boolean) => void }) {
  const p = food.portions[0];
  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: C.line, paddingVertical: 8 }}>
      <Pressable onPress={onToggle} accessibilityRole="button"
        style={(st) => ({ flexDirection: 'row', gap: 10, alignItems: 'center', borderRadius: 8, backgroundColor: hov(st) ? C.coralSoft : 'transparent' })}>
        <View style={{ flex: 1 }}>
          <Text style={s.body} numberOfLines={2}>{food.name}</Text>
          <Text style={s.dim} numberOfLines={1}>
            {lastText(food) ?? (food.source === 'custom'
              ? `${fmt(food.kcal100g)} kcal · your entry`
              : [food.detail, `${fmt(kcalFor(food, p, 1))} kcal per ${p.label}`].filter(Boolean).join(' · '))}
          </Text>
        </View>
        <Text style={{ color: C.coral, fontSize: 22 }}>{open ? '−' : '+'}</Text>
      </Pressable>
      {open && <Picker food={food} meal={meal} day={day} plan={plan} onDone={onDone} />}
    </View>
  );
}

function QuickChip({ title, kcal, onPress }: { title: string; kcal: number; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Add ${title}, ${kcal} calories`}
      style={(st) => ({ borderWidth: 1, borderColor: hov(st) ? C.coral : C.line, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, maxWidth: '100%' })}>
      <Text style={{ color: C.ink, fontSize: 14 }} numberOfLines={1}>{title}</Text>
      <Text style={{ color: C.coral, fontSize: 13 }}>+{fmt(kcal)}</Text>
    </Pressable>
  );
}

/** Food search with a ★ Saved panel for favorites and recipes. `day` adds to a past day. */
export function FoodSearch({ meal, day, plan }: { meal: Meal; day?: string; plan?: PlanMode }) {
  const { history, favorites, recipes, logFavorite, logRecipe } = useStore();
  const [q, setQ] = useState('');
  const [saved, setSaved] = useState(false);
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
      if (a.status === 'rejected' && b.status === 'rejected') setErr('Search isn’t reachable right now. Check your connection and try again.');
      setBusy(false);
    }, 300);
    return () => { clearTimeout(t); c.abort(); };
  }, [q]);

  const done = (label?: string, planned?: boolean) => {
    setOpen(null);
    setQ('');
    setAdded(`${planned ? 'Planned' : 'Logged'} ${label ?? 'it'}.`);
  };
  const used = q.trim().length >= 1 ? matchUsed(history, q.trim()) : [];
  const usedKeys = new Set(used.map((f) => f.key));
  const usdaNew = usda.filter((f) => !usedKeys.has(f.key));
  const packagedNew = packaged.filter((f) => !usedKeys.has(f.key));
  const nothing = q.trim().length >= 2 && !busy && !used.length && !usda.length && !packaged.length && !err;
  const favs = favorites.filter((f) => f.kind === 'food');

  return (
    <View style={{ gap: 6 }}>
      <View style={[s.row]}>
        <TextInput value={q} onChangeText={(v) => { setQ(v); setAdded(''); setSaved(false); }} placeholder="Search foods (e.g. greek yogurt)" placeholderTextColor={C.dim}
          style={s.input} autoCorrect={false} returnKeyType="search" accessibilityLabel="Search foods" />
        {busy && <ActivityIndicator color={C.coral} />}
        <Button label="★ Saved" onPress={() => { setSaved(!saved); setQ(''); setOpen(null); }} tone="food" style={saved ? { borderColor: C.coral, backgroundColor: C.coralSoft } : undefined} textStyle={{ color: saved ? C.coral : C.ink }} />
      </View>
      {!q && <Notice text={added} color={C.coral} onClear={() => setAdded('')} />}
      {!!err && <Text style={[s.dim, { color: C.coral }]}>{err}</Text>}
      {nothing && <Text style={s.dim}>No matches. Try fewer words, like “chicken breast” instead of “grilled chicken breast with skin”.</Text>}

      {saved && !q && (
        <View style={{ gap: 6, backgroundColor: C.field, borderRadius: 12, padding: 10 }}>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Text style={s.dim}>Favorites and recipes</Text>
            <Pressable onPress={() => router.push('/foods')} accessibilityRole="link" style={{ minHeight: 32, justifyContent: 'center', paddingHorizontal: 4 }}>
              <Text style={[s.dim, { color: C.coral }]}>Manage</Text>
            </Pressable>
          </View>
          {!favs.length && !recipes.length && <Text style={s.dim}>Nothing saved yet. Tap ☆ on a logged food to favorite it, or the bowl on a Report meal to save a recipe.</Text>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {favs.map((f) => (
              <QuickChip key={f.id} title={`★ ${f.label}`} kcal={f.kcal}
                onPress={() => { logFavorite(f, meal, day, plan === 'only'); setAdded(`${plan === 'only' ? 'Planned' : 'Logged'} ${f.label}.`); }} />
            ))}
            {recipes.map((r) => (
              <QuickChip key={r.id} title={`${r.name} (${r.items.length})`} kcal={r.items.reduce((a, i) => a + i.kcal, 0)}
                onPress={() => { logRecipe(r, meal, day, plan === 'only'); setAdded(`${plan === 'only' ? 'Planned' : 'Logged'} ${r.name}.`); }} />
            ))}
          </View>
        </View>
      )}

      {used.length > 0 && <Text style={[s.dim, { marginTop: 4 }]}>Used before</Text>}
      {used.map((f) => (
        <Row key={f.key} food={f} meal={meal} day={day} open={open === f.key} onToggle={() => setOpen(open === f.key ? null : f.key)} onDone={(pl) => done(f.name, pl)} plan={plan} />
      ))}
      {usdaNew.length > 0 && <Text style={[s.dim, { marginTop: 8 }]}>Foods (USDA)</Text>}
      {usdaNew.map((f) => (
        <Row key={f.key} food={f} meal={meal} day={day} open={open === f.key} onToggle={() => setOpen(open === f.key ? null : f.key)} onDone={(pl) => done(f.name, pl)} plan={plan} />
      ))}
      {packagedNew.length > 0 && <Text style={[s.dim, { marginTop: 8 }]}>Packaged foods (Open Food Facts, crowdsourced)</Text>}
      {packagedNew.map((f) => (
        <Row key={f.key} food={f} meal={meal} day={day} open={open === f.key} onToggle={() => setOpen(open === f.key ? null : f.key)} onDone={(pl) => done(f.name, pl)} plan={plan} />
      ))}
    </View>
  );
}
