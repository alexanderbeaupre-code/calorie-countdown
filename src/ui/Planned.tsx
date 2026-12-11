/**
 * Food logged ahead of time for one meal: dimmed rows tagged "Planned", each with Ate it (logs it for real)
 * and × (removes it). Planned food counts as eaten only after Ate it.
 */
import { Pressable, Text, View } from 'react-native';

import { mealOf, todayKey, type Meal } from '@/core/clock';
import { useStore } from '@/data/store';

import { C, fmt, hov, s } from './theme';

export function PlannedRows({ day, meal }: { day: string; meal: Meal }) {
  const { days, rawProfile, eatPlanned, removeEntry } = useStore();
  const items = (days[day]?.planned ?? []).filter((e) => mealOf(e) === meal).sort((a, b) => a.at - b.at);
  if (!items.length) return null;
  const canEat = !rawProfile || day <= todayKey(rawProfile);
  return (
    <View style={{ borderWidth: 1, borderStyle: 'dashed', borderColor: C.line, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, marginTop: 8 }}>
      {items.map((e, i) => (
        <View key={e.id} style={[s.row, { minHeight: 44, gap: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }]}>
          <View style={{ flex: 1 }}>
            <Text style={[s.body, { opacity: 0.75 }]} numberOfLines={1}>{e.label || 'Food'}</Text>
            <Text style={[s.dim, { fontSize: 12 }]}>Planned</Text>
          </View>
          <Text style={{ color: C.coral, opacity: 0.7, fontVariant: ['tabular-nums'] }}>+{fmt(e.kcal)}</Text>
          {canEat && (
            <Pressable onPress={() => eatPlanned(day, e.id)} accessibilityRole="button" accessibilityLabel={`Ate ${e.label || 'it'}`}
              style={(st) => ({ minHeight: 32, paddingHorizontal: 10, borderRadius: 9, borderWidth: 1, borderColor: hov(st) ? C.coral : C.line, justifyContent: 'center' })}>
              <Text style={{ color: C.coral, fontSize: 13, fontWeight: '600' }}>Ate it</Text>
            </Pressable>
          )}
          <Pressable onPress={() => removeEntry(day, e.id)} accessibilityRole="button" accessibilityLabel={`Remove planned ${e.label || 'food'}`} hitSlop={6}
            style={(st) => ({ width: 32, minHeight: 32, borderRadius: 9, borderWidth: 1, borderColor: hov(st) ? C.dim : 'transparent', alignItems: 'center', justifyContent: 'center' })}>
            <Text style={{ color: C.dim, fontSize: 16 }}>×</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}
