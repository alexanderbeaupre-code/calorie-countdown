/**
 * Meal tabs for the Eat section: your meal plan's meals in time order (set the usual ones in Settings, Your meals).
 * Today only: × removes a meal (it's skipped, its calories go where "Ate less" says), + adds a meal with no
 * planned size (what you eat there counts as over) or brings a removed one back. Tomorrow starts from Settings.
 * Press, hold and drag to change today's order: the meals trade time slots for today only.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { allMeals, mealId, todayKey, type Meal } from '@/core/clock';
import { mealPills, mealPlanOf, planList } from '@/core/mealplan';
import { useStore } from '@/data/store';

import { Button } from './Button';
import { useFlow } from './Flow';
import { PillTabs } from './PillTabs';
import { C, fmt, hov, s } from './theme';

export function MealTabs({ value, onChange, totals }: { value: Meal; onChange: (m: Meal) => void; totals: Record<Meal, number> }) {
  const { rawProfile, meals, setPrefs } = useStore();
  const f = useFlow();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const day = rawProfile ? todayKey(rawProfile) : undefined;
  const plan = mealPlanOf(rawProfile, meals, day);
  const hidden = f?.hidden ?? [];
  const list = mealPills(plan, totals, hidden);
  const shown = list.map((m) => m.key);
  const back = planList(plan).filter((m) => !shown.includes(m.key) && (m.kcal > 0 || m.today));
  const dayItems = day && rawProfile?.dayMeals?.day === day ? rawProfile.dayMeals.items : [];

  const remove = (k: string) => {
    if (!day || !f) return;
    if (plan[k]?.today) setPrefs({ dayMeals: { day, items: dayItems.filter((x) => x.key !== k) } });
    else f.skip(k);
    if (value === k) { const rest = list.filter((m) => m.key !== k); if (rest[0]) onChange(rest[0].key); }
  };
  const bring = (k: string) => {
    if (!f) return;
    // a meal emptied by an overage comes back by settling that overage another way (spread), else by unskipping
    const by = f.c.meals.find((m) => m.emptied?.includes(k) && !m.chosen);
    if (by && !rawProfile?.skipped?.items.some((x) => x.key === k)) f.choose(by.key, 'spread');
    else f.unskip(k);
    setAdding(false); onChange(k);
  };
  const add = () => {
    const label = name.trim();
    if (!label || !day) return;
    const key = mealId(label, [...allMeals(meals), ...Object.keys(plan).map((k) => ({ value: k, label: k })), ...dayItems.map((x) => ({ value: x.key, label: x.label }))]);
    const now = new Date();
    setPrefs({ dayMeals: { day, items: [...dayItems, { key, label, at: now.getHours() * 60 + now.getMinutes() }] } });
    setName(''); setAdding(false); onChange(key);
  };

  return (
    <View style={{ gap: 8 }}>
      <PillTabs
        pills={list.map((m) => ({ key: m.key, label: m.label, sub: totals[m.key] ? `+${fmt(totals[m.key])}` : '—' }))}
        value={value} onChange={onChange} color={C.coral} soft={C.coralSoft}
        removable={day ? shown : []} onRemove={remove}
        onReorder={day ? (keys) => setPrefs({ dayOrder: { day, keys } }) : undefined}
        onAdd={() => setAdding(!adding)} adding={adding} addLabel="Add a meal for today" />
      {adding && (
        <View style={[s.card, { gap: 10, backgroundColor: C.field }]}>
          {back.length > 0 && (
            <View style={[s.row, { gap: 6, flexWrap: 'wrap' }]}>
              {back.map((m) => (
                <Pressable key={m.key} onPress={() => bring(m.key)} accessibilityRole="button" accessibilityLabel={`Bring back ${m.label}`}
                  style={(st) => ({ paddingHorizontal: 12, minHeight: 36, justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: hov(st) ? C.coral : C.line })}>
                  <Text style={{ color: C.ink, fontSize: 14, fontWeight: '600' }}>+ {m.label}</Text>
                </Pressable>
              ))}
            </View>
          )}
          <TextInput value={name} onChangeText={setName} onSubmitEditing={add} placeholder="New meal for today" placeholderTextColor={C.dim}
            accessibilityLabel="New meal for today" style={s.input} />
          <Button label="Add for today" primary tone="food" onPress={add} disabled={!name.trim()} />
          <Pressable onPress={() => router.navigate({ pathname: '/settings', params: { page: 'config', t: String(Date.now()) } })} accessibilityRole="link" hitSlop={8}>
            {(st) => <Text style={{ color: hov(st) ? C.ink : C.dim, fontSize: 13, textDecorationLine: 'underline' }}>Change your usual meals in Settings</Text>}
          </Pressable>
        </View>
      )}
    </View>
  );
}
