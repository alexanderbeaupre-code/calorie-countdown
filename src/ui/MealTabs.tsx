/**
 * Meal tabs for the Eat section: pick a meal to see its foods and add to it.
 * A small + adds the user's own category (e.g. "Dessert").
 */
import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { allMeals, type Meal } from '@/core/clock';
import { useStore } from '@/data/store';

import { Button } from './Button';
import { C, fmt, s, hov } from './theme';

export function MealTabs({ value, onChange, totals }: { value: Meal; onChange: (m: Meal) => void; totals: Record<Meal, number> }) {
  const { meals, addMeal, removeMeal } = useStore();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const list = allMeals(meals);
  const custom = meals.find((m) => m.value === value);

  const create = () => {
    const id = addMeal(name);
    if (id) {
      onChange(id);
      setName('');
      setAdding(false);
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 4 }}>
        {list.map((m) => {
          const on = m.value === value;
          const kcal = totals[m.value] ?? 0;
          return (
            <Pressable
              key={m.value}
              onPress={() => onChange(m.value)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${m.label}${kcal ? `, ${kcal} calories` : ''}`}
              style={(st) => ({
                minWidth: 76, minHeight: 52, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1,
                borderColor: on || hov(st) ? C.coral : C.line, backgroundColor: on ? C.coralSoft : C.panel,
                alignItems: 'center', justifyContent: 'center',
              })}>
              <Text style={{ color: on ? C.coral : C.ink, fontSize: 14, fontWeight: '600' }} numberOfLines={1}>{m.label}</Text>
              <Text style={{ color: on ? C.coral : C.dim, fontSize: 13, fontVariant: ['tabular-nums'] }}>{kcal ? `+${fmt(kcal)}` : '—'}</Text>
            </Pressable>
          );
        })}
        <Pressable
          onPress={() => setAdding(!adding)}
          accessibilityRole="button"
          accessibilityLabel="Add a meal category"
          style={(st) => ({
            width: 44, minHeight: 52, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed',
            borderColor: hov(st) || adding ? C.coral : C.line, alignItems: 'center', justifyContent: 'center',
          })}>
          <Text style={{ color: C.coral, fontSize: 22, lineHeight: 26 }}>{adding ? '×' : '+'}</Text>
        </Pressable>
      </ScrollView>

      {adding && (
        <View style={s.row}>
          <TextInput value={name} onChangeText={setName} placeholder="New category, e.g. Dessert" placeholderTextColor={C.dim} style={s.input}
            autoFocus onSubmitEditing={create} accessibilityLabel="New meal category name" maxLength={24} />
          <Button label="Add" tone="food" primary onPress={create} disabled={!name.trim()} />
        </View>
      )}
      {custom && !adding && !(totals[custom.value] > 0) && (
        <Pressable onPress={() => { removeMeal(custom.value); onChange('snack'); }} accessibilityRole="button" style={{ alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' }}>
          <Text style={s.dim}>Remove “{custom.label}” category</Text>
        </Pressable>
      )}
    </View>
  );
}
