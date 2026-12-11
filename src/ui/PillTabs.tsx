import { Pressable, ScrollView, Text } from 'react-native';

import { RemoveBadge } from './RemoveBadge';

import { C, hov } from './theme';

export type Pill = { key: string; label: string; sub: string };

/** Quick-pick pills, styled like the meal tabs: a name with today's amount under it. */
export function PillTabs({ pills, value, onChange, color, soft, onAdd, adding, removable = [], onRemove }: { pills: Pill[]; value: string | null; onChange: (k: string) => void; color: string; soft: string; onAdd?: () => void; adding?: boolean; removable?: string[]; onRemove?: (k: string) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 4 }}>
      {pills.map((p) => {
        const on = p.key === value;
        return (
          <Pressable key={p.key} onPress={() => onChange(p.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`${p.label}, ${p.sub}`}
            style={(st) => ({
              minWidth: 76, minHeight: 52, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1,
              borderColor: on || hov(st) ? color : C.line, backgroundColor: on ? soft : C.panel, alignItems: 'center', justifyContent: 'center',
            })}>
            <Text style={{ color: on ? color : C.ink, fontSize: 14, fontWeight: '600' }} numberOfLines={1}>{p.label}</Text>
            <Text style={{ color: on ? color : C.dim, fontSize: 13, fontVariant: ['tabular-nums'] }} numberOfLines={1}>{p.sub}</Text>
            {onRemove && removable.includes(p.key) && <RemoveBadge label={p.label} onPress={() => onRemove(p.key)} />}
          </Pressable>
        );
      })}
      {onAdd && (
        <Pressable onPress={onAdd} accessibilityRole="button" accessibilityLabel="Add a favorite"
          style={(st) => ({ width: 44, minHeight: 52, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: hov(st) || adding ? color : C.line, alignItems: 'center', justifyContent: 'center' })}>
          <Text style={{ color, fontSize: 22, lineHeight: 26 }}>{adding ? '×' : '+'}</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}
