/**
 * A day's entries, grouped by meal (and exercise). Swipe a row left for Favorite, Recipe and Remove.
 */
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';

import { allMeals, mealLabel, mealOf, type Entry, type Meal } from '@/core/clock';
import { useStore } from '@/data/store';

import { Button } from './Button';
import { C, fmt, s } from './theme';

function Action({ label, color, onPress }: { label: string; color: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ width: 76, alignItems: 'center', justifyContent: 'center', backgroundColor: color, opacity: pressed ? 0.75 : 1 })}>
      <Text style={{ color: C.onAccent, fontWeight: '700', fontSize: 13 }}>{label}</Text>
    </Pressable>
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

export function EntryRow({ day, entry }: { day: string; entry: Entry }) {
  const { removeEntry, toggleFavorite, isFavorite } = useStore();
  const ref = useRef<SwipeableMethods>(null);
  const [recipeOpen, setRecipeOpen] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(''), 3000);
    return () => clearTimeout(t);
  }, [note]);
  const fav = isFavorite(entry);
  const food = entry.kind === 'food';
  return (
    <View>
      <Swipeable
        ref={ref}
        friction={1.5}
        rightThreshold={40}
        overshootRight={false}
        renderRightActions={() => (
          <View style={{ flexDirection: 'row' }}>
            <Action label={fav ? 'Unfavorite' : 'Favorite'} color={C.gold} onPress={() => { toggleFavorite(entry); setNote(fav ? 'Removed from favorites.' : 'Saved to favorites.'); ref.current?.close(); }} />
            {food && <Action label="Recipe" color={C.coral} onPress={() => { setRecipeOpen(true); setNote(''); ref.current?.close(); }} />}
            <Action label="Remove" color={C.missLine} onPress={() => removeEntry(day, entry.id)} />
          </View>
        )}>
        <View style={[s.row, { justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line, backgroundColor: C.bg }]}>
          <View style={{ flex: 1 }}>
            <Text style={s.body} numberOfLines={2}>{fav ? '★ ' : ''}{entry.label || (food ? 'Food' : 'Workout')}</Text>
            <Text style={s.dim}>{new Date(entry.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</Text>
          </View>
          <Text style={{ color: food ? C.coral : C.glow, fontSize: 16, fontVariant: ['tabular-nums'] }}>
            {food ? '+' : '−'}{fmt(entry.kcal)}
          </Text>
        </View>
      </Swipeable>
      {recipeOpen && <RecipePicker entry={entry} onDone={(m) => { setRecipeOpen(false); setNote(m); }} />}
      {!!note && <Text style={[s.dim, { color: food ? C.coral : C.glow, marginTop: 4 }]}>{note}</Text>}
    </View>
  );
}

type GroupKey = 'food' | 'exercise' | 'all';

/** Entries for one day, grouped. `show` limits to foods (by meal) or exercise. */
export function LogList({ day, entries, show = 'all', meal, hint, empty }: { day: string; entries: Entry[]; show?: GroupKey; meal?: Meal; hint?: boolean; empty?: string }) {
  const { meals } = useStore();
  const items = [...entries].sort((a, b) => b.at - a.at);
  if (meal) {
    const mine = items.filter((e) => e.kind === 'food' && mealOf(e) === meal);
    if (!mine.length) return empty ? <Text style={[s.dim, { marginTop: 10 }]}>{empty}</Text> : null;
    return (
      <View style={{ marginTop: 8 }}>
        {mine.map((e) => <EntryRow key={e.id} day={day} entry={e} />)}
        {hint && <Text style={[s.dim, { marginTop: 6, fontSize: 13 }]}>Swipe an item left to favorite it, add it to a recipe or remove it.</Text>}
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
        <View key={g.key} style={{ marginTop: 12 }}>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Text style={[s.dim, { fontWeight: '700', color: C.ink }]}>{g.title}</Text>
            <Text style={[s.dim, { fontVariant: ['tabular-nums'] }]}>{g.sign}{fmt(g.items.reduce((a, e) => a + e.kcal, 0))}</Text>
          </View>
          {g.items.map((e) => <EntryRow key={e.id} day={day} entry={e} />)}
        </View>
      ))}
      {hint && <Text style={[s.dim, { marginTop: 6, fontSize: 13 }]}>Swipe an item left to favorite it, add it to a recipe or remove it.</Text>}
    </View>
  );
}
