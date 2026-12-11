import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Favorite, Recipe } from '@/core/clock';
import { useStore } from '@/data/store';
import { Button } from '@/ui/Button';
import { C, F, fmt, s, useThemeMode } from '@/ui/theme';
import { SoupIcon } from '@/ui/SoupIcon';

const linkBtn = { minHeight: 36, paddingHorizontal: 10, justifyContent: 'center' as const };

function FavoriteRow({ f }: { f: Favorite }) {
  const { updateFavorite, removeFavorite } = useStore();
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(f.label);
  const [kcal, setKcal] = useState(String(f.kcal));
  const color = f.kind === 'food' ? C.coral : C.glow;
  if (editing) {
    const n = Math.round(Number(kcal));
    const ok = label.trim().length > 0 && n > 0 && n <= 10000;
    return (
      <View style={[s.card, { gap: 8, marginBottom: 8 }]}>
        <View style={s.row}>
          <TextInput value={label} onChangeText={setLabel} maxLength={120} style={s.input} accessibilityLabel="Name" />
          <TextInput value={kcal} onChangeText={setKcal} keyboardType="number-pad" style={[s.input, { flexGrow: 0, flexShrink: 0, flexBasis: 96, width: 96 }]} accessibilityLabel="Calories" />
        </View>
        <View style={s.row}>
          <Button label="Save" primary tone={f.kind === 'food' ? 'food' : 'move'} disabled={!ok} onPress={() => { updateFavorite(f.id, { label: label.trim(), kcal: n }); setEditing(false); }} />
          <Button label="Cancel" onPress={() => { setLabel(f.label); setKcal(String(f.kcal)); setEditing(false); }} />
        </View>
      </View>
    );
  }
  return (
    <View style={[s.row, { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line }]}>
      <View style={{ flex: 1 }}>
        <Text style={s.body} numberOfLines={2}>★ {f.label}</Text>
        <Text style={[s.dim, { color }]}>{f.kind === 'food' ? '+' : '−'}{fmt(f.kcal)}</Text>
      </View>
      <Pressable onPress={() => setEditing(true)} accessibilityRole="button" accessibilityLabel={`Edit ${f.label}`} style={linkBtn}>
        <Text style={{ color: C.teal, fontWeight: '600' }}>Edit</Text>
      </Pressable>
      <Pressable onPress={() => removeFavorite(f.id)} accessibilityRole="button" accessibilityLabel={`Delete ${f.label}`} style={linkBtn}>
        <Text style={{ color: C.coral, fontWeight: '600' }}>Delete</Text>
      </Pressable>
    </View>
  );
}

function RecipeCard({ r }: { r: Recipe }) {
  const { renameRecipe, removeRecipe, removeRecipeItem } = useStore();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(r.name);
  return (
    <View style={[s.card, { marginBottom: 8, gap: 4 }]}>
      {editing ? (
        <View style={s.row}>
          <TextInput value={name} onChangeText={setName} maxLength={60} style={s.input} accessibilityLabel="Recipe name" />
          <Button label="Save" primary tone="food" disabled={!name.trim()} onPress={() => { renameRecipe(r.id, name.trim()); setEditing(false); }} />
        </View>
      ) : (
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <View style={[s.row, { flex: 1, gap: 8 }]}><SoupIcon on /><Text style={{ fontFamily: F.digits, fontSize: 17, color: C.ink, flex: 1 }}>{r.name}</Text></View>
          <Text style={[s.dim, { color: C.coral }]}>+{fmt(r.items.reduce((a, i) => a + i.kcal, 0))}</Text>
        </View>
      )}
      {r.items.length ? (
        r.items.map((it, i) => (
          <View key={`${i}-${it.label}`} style={[s.row, { paddingVertical: 4 }]}>
            <Text style={[s.body, { flex: 1 }]} numberOfLines={2}>{it.label}</Text>
            <Text style={s.dim}>+{fmt(it.kcal)}</Text>
            <Pressable onPress={() => removeRecipeItem(r.id, i)} accessibilityRole="button" accessibilityLabel={`Remove ${it.label}`} style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: C.dim, fontSize: 18 }}>×</Text>
            </Pressable>
          </View>
        ))
      ) : (
        <Text style={[s.dim, { marginTop: 6 }]}>No foods in it yet.</Text>
      )}
      <View style={[s.row, { marginTop: 8 }]}>
        {!editing && <Button label="Rename" onPress={() => setEditing(true)} />}
        <Button label="Delete recipe" onPress={() => removeRecipe(r.id)} textStyle={{ color: C.coral }} />
      </View>
    </View>
  );
}

/** My foods: manage favorites and recipes (they show under ★ Saved next to food search). */
export default function FoodsScreen() {
  useThemeMode(); // re-render on light/dark switch
  const { favorites, recipes } = useStore();
  const foods = favorites.filter((f) => f.kind === 'food');
  const moves = favorites.filter((f) => f.kind === 'exercise');
  const back = () => (router.canGoBack() ? router.back() : router.navigate('/settings'));
  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <View style={[s.row, { marginBottom: 4 }]}>
          <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="Back" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: C.ink, fontSize: 26 }}>‹</Text>
          </Pressable>
          <Text style={s.h1}>My foods</Text>
        </View>
        <Text style={s.dim}>Favorites and recipes show under ★ Saved next to food search. Tap ☆ on a logged item to favorite it, or the bowl on a Report meal to save it as a recipe.</Text>
        <Text style={s.h2}>Favorite foods</Text>
        {foods.length ? foods.map((f) => <FavoriteRow key={f.id} f={f} />) : <Text style={s.dim}>None yet.</Text>}
        <Text style={s.h2}>Recipes</Text>
        {recipes.length ? recipes.map((r) => <RecipeCard key={r.id} r={r} />) : <Text style={s.dim}>None yet.</Text>}
        <Text style={s.h2}>Favorite workouts</Text>
        {moves.length ? moves.map((f) => <FavoriteRow key={f.id} f={f} />) : <Text style={s.dim}>None yet.</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}
