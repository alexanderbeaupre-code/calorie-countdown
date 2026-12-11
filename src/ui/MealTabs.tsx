/**
 * Meal tabs for the Eat section: your meal plan's meals in time order (set them in Settings, Your meals).
 * A meal set to 0 is left out unless food is logged there.
 */
import { router } from 'expo-router';
import { Pressable, ScrollView, Text } from 'react-native';

import type { Meal } from '@/core/clock';
import { mealPills, mealPlanOf } from '@/core/mealplan';
import { useStore } from '@/data/store';

import { C, fmt, hov } from './theme';

export function MealTabs({ value, onChange, totals }: { value: Meal; onChange: (m: Meal) => void; totals: Record<Meal, number> }) {
  const { rawProfile, meals } = useStore();
  const list = mealPills(mealPlanOf(rawProfile, meals), totals);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 4 }}>
      {list.map((m) => {
        const on = m.key === value;
        const kcal = totals[m.key] ?? 0;
        return (
          <Pressable key={m.key} onPress={() => onChange(m.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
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
      <Pressable onPress={() => router.navigate({ pathname: '/settings', params: { page: 'config', t: String(Date.now()) } })} accessibilityRole="button" accessibilityLabel="Change your meals in Settings"
        style={(st) => ({ width: 44, minHeight: 52, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: hov(st) ? C.coral : C.line, alignItems: 'center', justifyContent: 'center' })}>
        <Text style={{ color: C.coral, fontSize: 22, lineHeight: 26 }}>+</Text>
      </Pressable>
    </ScrollView>
  );
}
