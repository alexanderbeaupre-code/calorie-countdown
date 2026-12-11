/**
 * Meal tabs for the Eat section: your meal plan's meals in time order (set them in Settings, Your meals).
 * A meal set to 0 is left out unless food is logged there. Press, hold and drag to change today's order:
 * the meals trade time slots for today only (Settings keeps the default).
 */
import { router } from 'expo-router';

import { todayKey, type Meal } from '@/core/clock';
import { mealPills, mealPlanOf } from '@/core/mealplan';
import { useStore } from '@/data/store';

import { PillTabs } from './PillTabs';
import { C, fmt } from './theme';

export function MealTabs({ value, onChange, totals }: { value: Meal; onChange: (m: Meal) => void; totals: Record<Meal, number> }) {
  const { rawProfile, meals, setPrefs } = useStore();
  const day = rawProfile ? todayKey(rawProfile) : undefined;
  const list = mealPills(mealPlanOf(rawProfile, meals, day), totals);
  return (
    <PillTabs
      pills={list.map((m) => ({ key: m.key, label: m.label, sub: totals[m.key] ? `+${fmt(totals[m.key])}` : '—' }))}
      value={value} onChange={onChange} color={C.coral} soft={C.coralSoft}
      onReorder={day ? (keys) => setPrefs({ dayOrder: { day, keys } }) : undefined}
      onAdd={() => router.navigate({ pathname: '/settings', params: { page: 'config', t: String(Date.now()) } })} addLabel="Change your meals in Settings" />
  );
}
