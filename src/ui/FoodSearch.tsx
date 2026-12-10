import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';

import type { Meal } from '@/core/clock';
import { kcalFor, matchUsed, nutrientsFor, searchPackaged, searchUsda, type Food } from '@/data/foods';
import { useStore } from '@/data/store';

import { Button } from './Button';
import { C, fmt, s, hov } from './theme';

function Picker({ food, meal, onDone }: { food: Food; meal: Meal; onDone: () => void }) {
  const { addEntry } = useStore();
  const [pi, setPi] = useState(0);
  const [qtyText, setQtyText] = useState('1');
  const qn = Number(qtyText);
  const qty = qtyText.trim() !== '' && qn > 0 && qn <= 100 ? qn : 1;
  const [grams, setGrams] = useState('');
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
      <Button
        label={`Add ${fmt(kcal)} kcal`}
        primary
        tone="food"
        onPress={() => {
          addEntry('food', kcal, label.slice(0, 120), meal, { nutrients: nutrientsFor(food, usedGrams), food });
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
      <Pressable onPress={onToggle} accessibilityRole="button"
        style={(st) => ({ flexDirection: 'row', gap: 10, alignItems: 'center', borderRadius: 8, backgroundColor: hov(st) ? C.coralSoft : 'transparent' })}>
        <View style={{ flex: 1 }}>
          <Text style={s.body} numberOfLines={2}>{food.name}</Text>
          <Text style={s.dim} numberOfLines={1}>
            {food.source === 'custom'
              ? `${fmt(food.kcal100g)} kcal · your entry`
              : [food.detail, `${fmt(kcalFor(food, p, 1))} kcal per ${p.label}`].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <Text style={{ color: C.coral, fontSize: 22 }}>{open ? '−' : '+'}</Text>
      </Pressable>
      {open && <Picker food={food} meal={meal} onDone={onDone} />}
    </View>
  );
}

function QuickChip({ title, kcal, editing, onPress }: { title: string; kcal: number; editing: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={editing ? `Remove ${title}` : `Add ${title}, ${kcal} calories`}
      style={(st) => ({ borderWidth: 1, borderColor: editing || hov(st) ? C.coral : C.line, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, maxWidth: '100%' })}>
      <Text style={{ color: C.ink, fontSize: 14 }} numberOfLines={1}>{editing ? '× ' : ''}{title}</Text>
      <Text style={{ color: C.coral, fontSize: 13 }}>+{fmt(kcal)}</Text>
    </Pressable>
  );
}

export function FoodSearch({ meal }: { meal: Meal }) {
  const { history, favorites, recipes, logFavorite, logRecipe, removeFavorite, removeRecipe } = useStore();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(false);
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

  const done = (label?: string) => {
    setOpen(null);
    setQ('');
    setAdded(label ? `Added ${label}.` : 'Added.');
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
        <TextInput value={q} onChangeText={(v) => { setQ(v); setAdded(''); }} placeholder="Search foods (e.g. greek yogurt)" placeholderTextColor={C.dim}
          style={s.input} autoCorrect={false} returnKeyType="search" accessibilityLabel="Search foods" />
        {busy && <ActivityIndicator color={C.coral} />}
      </View>
      {!!added && !q && <Text style={[s.dim, { color: C.coral }]}>{added}</Text>}
      {!!err && <Text style={[s.dim, { color: C.coral }]}>{err}</Text>}
      {nothing && <Text style={s.dim}>No matches. Try fewer words, like “chicken breast” instead of “grilled chicken breast with skin”.</Text>}

      {!q && (favs.length > 0 || recipes.length > 0) && (
        <View style={{ gap: 6 }}>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Text style={s.dim}>Favorites and recipes</Text>
            <Pressable onPress={() => setEditing(!editing)} accessibilityRole="button" style={{ minHeight: 32, justifyContent: 'center', paddingHorizontal: 4 }}>
              <Text style={[s.dim, { color: editing ? C.coral : C.dim }]}>{editing ? 'Done' : 'Edit'}</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {favs.map((f) => (
              <QuickChip key={f.id} title={`★ ${f.label}`} kcal={f.kcal} editing={editing}
                onPress={() => (editing ? removeFavorite(f.id) : (logFavorite(f, meal), setAdded(`Added ${f.label}.`)))} />
            ))}
            {recipes.map((r) => (
              <QuickChip key={r.id} title={`${r.name} (${r.items.length})`} kcal={r.items.reduce((a, i) => a + i.kcal, 0)} editing={editing}
                onPress={() => (editing ? removeRecipe(r.id) : (logRecipe(r, meal), setAdded(`Added ${r.name}.`)))} />
            ))}
          </View>
        </View>
      )}

      {used.length > 0 && <Text style={[s.dim, { marginTop: 4 }]}>Used before</Text>}
      {used.map((f) => (
        <Row key={f.key} food={f} meal={meal} open={open === f.key} onToggle={() => setOpen(open === f.key ? null : f.key)} onDone={() => done(f.name)} />
      ))}
      {usdaNew.length > 0 && <Text style={[s.dim, { marginTop: 8 }]}>Foods (USDA)</Text>}
      {usdaNew.map((f) => (
        <Row key={f.key} food={f} meal={meal} open={open === f.key} onToggle={() => setOpen(open === f.key ? null : f.key)} onDone={() => done(f.name)} />
      ))}
      {packagedNew.length > 0 && <Text style={[s.dim, { marginTop: 8 }]}>Packaged foods (Open Food Facts, crowdsourced)</Text>}
      {packagedNew.map((f) => (
        <Row key={f.key} food={f} meal={meal} open={open === f.key} onToggle={() => setOpen(open === f.key ? null : f.key)} onDone={() => done(f.name)} />
      ))}
    </View>
  );
}
