/**
 * A day’s entries, grouped by meal (and exercise). Swipe a row left for Favorite, Recipe and Remove.
 */
import { createElement, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance } from 'react-native';

import { allMeals, mealLabel, mealOf, type Entry, type Meal } from '@/core/clock';
import { useStore } from '@/data/store';

import { Button } from './Button';
import { Grip, useDrag } from './DragSort';
import { C, fmt, hov, s } from './theme';

function Action({ label, color, onPress, light }: { label: string; color: string; onPress: () => void; light?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ width: ACTION_W, alignItems: 'center', justifyContent: 'center', backgroundColor: color, opacity: pressed ? 0.75 : 1 })}>
      <Text style={{ color: light ? '#FFFFFF' : '#1A1A1A', fontWeight: '700', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

const hhmm = (at: number) => { const d = new Date(at); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
/** The same day as `at`, at the clock time "HH:MM". */
function withTime(at: number, t: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(t.trim());
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  const d = new Date(at);
  d.setHours(+m[1], +m[2], 0, 0);
  return d.getTime();
}

/** A tiny mark by an item's time: a clock when it's the time it was logged, a pencil when you changed it. */
export function TimeMark({ set }: { set: boolean }) {
  return (
    <Text style={{ color: C.dim, fontSize: 10, opacity: 0.8 }} accessibilityLabel={set ? 'time set by you' : 'time it was logged'}>
      {set ? '✎' : '◷'}
    </Text>
  );
}

function TimeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  if (Platform.OS === 'web') {
    return createElement('input', {
      type: 'time', value, 'aria-label': 'Time',
      onChange: (e: { target: { value: string } }) => onChange(e.target.value),
      style: { minHeight: 40, borderRadius: 10, border: `1px solid ${C.line}`, background: C.panel, color: C.ink, padding: '0 8px', fontSize: 15,
        fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', colorScheme: C.bg.toLowerCase() < '#808080' ? 'dark' : 'light', width: 120, boxSizing: 'border-box' },
    });
  }
  return <TextInput value={value} onChangeText={onChange} placeholder="HH:MM" placeholderTextColor={C.dim} accessibilityLabel="Time" style={[s.input, { flexGrow: 0, flexBasis: 90, width: 90 }]} />;
}

/** Change a logged item's name, calories, time or meal. */
function EntryEditor({ day, entry, onDone }: { day: string; entry: Entry; onDone: () => void }) {
  const { updateEntry, meals } = useStore();
  const [label, setLabel] = useState(entry.label);
  const [kcal, setKcal] = useState(String(entry.kcal));
  const [meal, setMeal] = useState<Meal>(entry.kind === 'food' ? mealOf(entry) : 'snack');
  const [time, setTime] = useState(hhmm(entry.at));
  const food = entry.kind === 'food';
  const n = Math.round(Number(kcal));
  const ok = food ? n >= 0 && n <= 10000 : n > 0 && n <= 10000;
  const save = () => {
    if (!ok) return;
    const at = withTime(entry.at, time);
    updateEntry(day, entry.id, { label: label.trim().slice(0, 120), kcal: n, ...(food ? { meal } : {}), ...(at != null && at !== entry.at ? { at, timeSet: true } : {}) });
    onDone();
  };
  return (
    <View style={{ backgroundColor: C.field, borderRadius: 12, padding: 10, gap: 8, marginBottom: 8 }}>
      <View style={s.row}>
        <TextInput value={label} onChangeText={setLabel} placeholder={food ? 'Food' : 'Workout'} placeholderTextColor={C.dim} style={s.input} accessibilityLabel="Name" maxLength={120} />
        <TextInput value={kcal} onChangeText={setKcal} keyboardType="number-pad" style={[s.input, { flexGrow: 0, flexShrink: 0, flexBasis: 84, width: 84 }]} accessibilityLabel="Calories" onSubmitEditing={save} />
      </View>
      <View style={[s.row, { gap: 8 }]}>
        <Text style={s.dim}>Time</Text>
        <TimeInput value={time} onChange={setTime} />
        <TimeMark set={!!entry.timeSet || time !== hhmm(entry.at)} />
      </View>
      {food && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {allMeals(meals).map((m) => {
            const on = m.value === meal;
            return (
              <Pressable key={m.value} onPress={() => setMeal(m.value)} accessibilityRole="radio" accessibilityState={{ selected: on }}
                style={{ paddingHorizontal: 10, minHeight: 36, justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: on ? C.coral : C.line, backgroundColor: on ? C.coralSoft : 'transparent' }}>
                <Text style={{ color: on ? C.coral : C.ink, fontSize: 14 }}>{m.label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <View style={s.row}>
        <Button label="Save" primary tone={food ? 'food' : 'move'} disabled={!ok} onPress={save} />
        <Button label="Cancel" onPress={onDone} />
      </View>
    </View>
  );
}

function RecipePicker({ entry, onDone }: { entry: Entry; onDone: (msg: string) => void }) {
  const { recipes, addToRecipe } = useStore();
  const [name, setName] = useState('');
  const create = () => {
    const n = name.trim();
    if (!n) return;
    addToRecipe(entry, { name: n });
    onDone(`Added to new recipe “${n}”.`);
  };
  return (
    <View style={{ backgroundColor: C.field, borderRadius: 12, padding: 10, gap: 8, marginBottom: 8 }}>
      <Text style={s.dim}>Add to a recipe</Text>
      {recipes.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {recipes.map((r) => (
            <Pressable
              key={r.id}
              onPress={() => { addToRecipe(entry, { id: r.id }); onDone(`Added to “${r.name}”.`); }}
              accessibilityRole="button"
              style={{ borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 10, minHeight: 36, justifyContent: 'center' }}>
              <Text style={{ color: C.ink, fontSize: 14 }}>{r.name}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <View style={s.row}>
        <TextInput value={name} onChangeText={setName} placeholder="New recipe name" placeholderTextColor={C.dim} style={s.input} onSubmitEditing={create} accessibilityLabel="New recipe name" />
        <Button label="Create" tone="food" primary onPress={create} disabled={!name.trim()} />
      </View>
      <Pressable onPress={() => onDone('')} accessibilityRole="button" style={{ alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' }}>
        <Text style={s.dim}>Cancel</Text>
      </Pressable>
    </View>
  );
}

const ACTION_W = 76;
/** A mouse can't swipe, so desktop browsers get a ⋯ button that slides the actions open. */
const MOUSE = Platform.OS === 'web' && typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;

/**
 * A logged item. Swiping left reveals the actions. This is a plain horizontal scroll that snaps
 * open or closed, so the browser (or OS) decides the direction: vertical drags always scroll the page.
 */
export function EntryRow({ day, entry, card, inset }: { day: string; entry: Entry; card?: string; inset?: boolean }) {
  const { removeEntry, toggleFavorite, isFavorite } = useStore();
  const dz = useDrag();
  const lifted = dz?.drag?.id === entry.id;
  const ref = useRef<ScrollViewInstance>(null);
  const [width, setWidth] = useState(0);
  const [recipeOpen, setRecipeOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(''), 3000);
    return () => clearTimeout(t);
  }, [note]);
  const fav = isFavorite(entry);
  const food = entry.kind === 'food';
  const actionsW = ACTION_W * (food ? 4 : 3);
  const [open, setOpen] = useState(false);
  const close = () => { ref.current?.scrollTo({ x: 0, animated: true }); setOpen(false); };
  const toggle = () => { ref.current?.scrollTo({ x: open ? 0 : actionsW, animated: true }); setOpen(!open); };
  const snap = (Platform.OS === 'web' ? { scrollSnapType: 'x mandatory', overscrollBehaviorX: 'contain' } : {}) as object;
  const snapItem = (align: 'start' | 'end') => (Platform.OS === 'web' ? { scrollSnapAlign: align } : {}) as object;

  return (
    <View ref={(r) => { if (dz && card) dz.row(entry.id, card, r as never); }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={lifted ? { transform: [{ translateY: dz!.drag!.dy }], zIndex: 5, opacity: 0.9, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 8 } : undefined}>
      <ScrollView
        ref={ref}
        horizontal
        showsHorizontalScrollIndicator={false}
        bounces={false}
        decelerationRate="fast"
        snapToOffsets={[0, actionsW]}
        snapToEnd={false}
        style={snap}>
        <View style={[s.row, snapItem('start'), { width: width || '100%', justifyContent: 'space-between', paddingVertical: 8, paddingHorizontal: inset ? 12 : 0, borderBottomWidth: 1, borderBottomColor: C.line, backgroundColor: lifted ? C.panel : C.bg }]}>
          {dz && card && food && <Grip id={entry.id} label={entry.label || 'entry'} />}
          <View style={{ flex: 1 }}>
            <Text style={s.body} numberOfLines={2}>{fav ? '★ ' : ''}{entry.label || (food ? 'Food' : 'Workout')}</Text>
            <View style={[s.row, { gap: 4 }]}>
              <Text style={s.dim}>{new Date(entry.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</Text>
              <TimeMark set={!!entry.timeSet} />
            </View>
          </View>
          <Text style={{ color: food ? C.coral : C.glow, fontSize: 16, fontVariant: ['tabular-nums'] }}>
            {food ? '+' : '−'}{fmt(entry.kcal)}
          </Text>
          {MOUSE && (
            <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel={open ? 'Hide actions' : 'More actions'}
              style={(st) => ({ width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: hov(st) ? C.panel : 'transparent' })}>
              <Text style={{ color: C.dim, fontSize: 18, lineHeight: 20 }}>⋯</Text>
            </Pressable>
          )}
        </View>
        <View style={[{ flexDirection: 'row', width: actionsW }, snapItem('end')]}>
          <Action label="Edit" color={C.teal} onPress={() => { setEditOpen(true); setRecipeOpen(false); setNote(''); close(); }} />
          <Action label={fav ? 'Unfavorite' : 'Favorite'} color={C.gold} onPress={() => { toggleFavorite(entry); setNote(fav ? 'Removed from favorites.' : 'Saved to favorites.'); close(); }} />
          {food && <Action label="Recipe" color={C.coral} onPress={() => { setRecipeOpen(true); setNote(''); close(); }} />}
          <Action label="Remove" light color="#B8352A" onPress={() => removeEntry(day, entry.id)} />
        </View>
      </ScrollView>
      {editOpen && <EntryEditor day={day} entry={entry} onDone={() => setEditOpen(false)} />}
      {recipeOpen && <RecipePicker entry={entry} onDone={(m) => { setRecipeOpen(false); setNote(m); }} />}
      {!!note && <Text style={[s.dim, { color: food ? C.coral : C.glow, marginTop: 4 }]}>{note}</Text>}
    </View>
  );
}

type GroupKey = 'food' | 'exercise' | 'all';

/** Entries for one day, grouped. `show` limits to foods (by meal) or exercise. */
export function LogList({ day, entries, show = 'all', meal, empty }: { day: string; entries: Entry[]; show?: GroupKey; meal?: Meal; empty?: string }) {
  const { meals } = useStore();
  const dz = useDrag();
  const items = [...entries].sort((a, b) => b.at - a.at);
  if (meal) {
    const mine = items.filter((e) => e.kind === 'food' && mealOf(e) === meal);
    if (!mine.length) return empty ? <Text style={[s.dim, { marginTop: 10 }]}>{empty}</Text> : null;
    return (
      <View ref={(r) => dz?.card(meal, r as never)} style={{ marginTop: 8 }}>
        {mine.map((e) => <EntryRow key={e.id} day={day} entry={e} card={meal} />)}
      </View>
    );
  }
  // Built-in and custom meals, plus any meal id an entry uses that is no longer in the list
  const mealIds = [...allMeals(meals).map((m) => m.value)];
  for (const e of items) if (e.kind === 'food' && !mealIds.includes(mealOf(e))) mealIds.push(mealOf(e));
  const groups = [
    ...(show !== 'exercise' ? mealIds.map((m) => ({ key: m, title: mealLabel(m, meals), sign: '+', items: items.filter((e) => e.kind === 'food' && mealOf(e) === m) })) : []),
    ...(show !== 'food' ? [{ key: 'exercise', title: 'Exercise', sign: '−', items: items.filter((e) => e.kind === 'exercise') }] : []),
  ].filter((g) => g.items.length);
  if (!groups.length) return null;
  return (
    <View>
      {groups.map((g) => (
        <View key={g.key} ref={(r) => dz?.card(g.key, r as never)} style={{ marginTop: 12 }}>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Text style={[s.dim, { fontWeight: '700', color: C.ink }]}>{g.title}</Text>
            <Text style={[s.dim, { fontVariant: ['tabular-nums'] }]}>{g.sign}{fmt(g.items.reduce((a, e) => a + e.kcal, 0))}</Text>
          </View>
          {g.items.map((e) => <EntryRow key={e.id} day={day} entry={e} card={g.key} />)}
        </View>
      ))}
    </View>
  );
}
