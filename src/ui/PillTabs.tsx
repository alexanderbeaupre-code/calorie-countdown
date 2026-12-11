import { useRef, useState } from 'react';
import { PanResponder, Platform, Pressable, ScrollView, Text, View, type LayoutRectangle } from 'react-native';

import { movePill } from '@/core/pills';

import { RemoveBadge } from './RemoveBadge';
import { setScrollLock } from './scrollLock';
import { C, hov } from './theme';

export type Pill = { key: string; label: string; sub: string };

// with a mouse there is no scroll-by-drag, so a pill can be dragged straight away (no press-and-hold)
const web = Platform.OS === 'web' && typeof window !== 'undefined';
let lastPointer = 'touch';
if (web) window.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; }, true);
const usingMouse = () => web && lastPointer === 'mouse';

/**
 * Quick-pick pills, styled like the meal tabs: a name with today's amount under it.
 * Press and hold a pill, then drag it sideways to reorder (when `onReorder` is given).
 */
export function PillTabs({ pills, value, onChange, color, soft, onAdd, addLabel = 'Add a favorite', adding, removable = [], onRemove, onReorder }: {
  pills: Pill[]; value: string | null; onChange: (k: string) => void; color: string; soft: string; onAdd?: () => void; addLabel?: string; adding?: boolean;
  removable?: string[]; onRemove?: (k: string) => void; onReorder?: (keys: string[]) => void;
}) {
  const [drag, setDrag] = useState<{ from: number; dx: number } | null>(null);
  const dragRef = useRef<{ from: number; dx: number } | null>(null);
  const boxes = useRef<LayoutRectangle[]>([]);
  const keysRef = useRef<string[]>([]);
  keysRef.current = pills.map((p) => p.key);
  const pressed = useRef<number | null>(null);
  const reorderRef = useRef(onReorder);
  reorderRef.current = onReorder;

  const set = (d: { from: number; dx: number } | null) => { dragRef.current = d; setDrag(d); setScrollLock(!!d); };
  // the new index: how many of the other pills sit left of the dragged pill's middle
  const target = (d: { from: number; dx: number }) => {
    const b = boxes.current[d.from];
    if (!b) return d.from;
    const mid = b.x + b.width / 2 + d.dx;
    return boxes.current.filter((x, i) => x && i !== d.from && i < keysRef.current.length && x.x + x.width / 2 < mid).length;
  };
  // while dragging, the other pills slide over to open a gap where the pill will land
  const shiftFor = (i: number) => {
    const d = dragRef.current;
    const b = d && boxes.current[d.from];
    if (!d || !b) return 0;
    const to = target(d);
    if (d.from < to && i > d.from && i <= to) return -(b.width + 6);
    if (to < d.from && i >= to && i < d.from) return b.width + 6;
    return 0;
  };
  const finish = () => {
    const d = dragRef.current;
    if (d && reorderRef.current) {
      const to = target(d);
      if (to !== d.from) reorderRef.current(movePill(keysRef.current, d.from, to));
    }
    set(null);
  };
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponderCapture: () => dragRef.current != null,
    onMoveShouldSetPanResponderCapture: (_e, g) => {
      if (dragRef.current) return true;
      if (usingMouse() && reorderRef.current && pressed.current != null && Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy)) {
        set({ from: pressed.current, dx: g.dx });
        return true;
      }
      return false;
    },
    onPanResponderMove: (_e, g) => { if (dragRef.current) set({ ...dragRef.current, dx: g.dx }); },
    onPanResponderRelease: finish,
    onPanResponderTerminate: finish,
    onPanResponderTerminationRequest: () => false,
  })).current;

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} scrollEnabled={!drag} contentContainerStyle={{ gap: 6, paddingRight: 4 }}>
      <View style={{ flexDirection: 'row', gap: 6 }} {...pan.panHandlers}>
        {pills.map((p, i) => {
          const on = p.key === value;
          // only a pill with nothing logged today can be removed; logged items are removed from the log first
          const x = onRemove && removable.includes(p.key) && p.sub === '—';
          const lifted = drag?.from === i;
          const shift = drag && !lifted ? shiftFor(i) : 0;
          return (
            <Pressable key={p.key} onPress={() => onChange(p.key)} onLongPress={onReorder ? () => set({ from: i, dx: 0 }) : undefined} delayLongPress={300}
              onPressIn={() => { pressed.current = i; }} onPressOut={() => { pressed.current = null; }}
              onLayout={(e) => { boxes.current[i] = e.nativeEvent.layout; }}
              accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`${p.label}, ${p.sub}`}
              accessibilityHint={onReorder ? 'Press and hold, then drag to reorder' : undefined}
              style={(st) => ({
                minWidth: 76, minHeight: 52, paddingLeft: 12, paddingRight: x ? 20 : 12, borderRadius: 12, borderWidth: 1,
                borderColor: on || hov(st) || lifted ? color : C.line, backgroundColor: on || lifted ? soft : C.panel, alignItems: 'center', justifyContent: 'center',
                ...(onReorder && web ? { cursor: lifted ? 'grabbing' : 'pointer' } as object : {}),
                ...(lifted ? { transform: [{ translateX: drag!.dx }, { scale: 1.06 }], zIndex: 2, opacity: 0.95 }
                  : { transform: [{ translateX: shift }], ...(web ? { transition: 'transform 140ms ease' } : {}) }),
              })}>
              <Text style={{ color: on ? color : C.ink, fontSize: 14, fontWeight: '600' }} numberOfLines={1}>{p.label}</Text>
              <Text style={{ color: on ? color : C.dim, fontSize: 13, fontVariant: ['tabular-nums'] }} numberOfLines={1}>{p.sub}</Text>
              {x && !drag && <RemoveBadge label={p.label} onPress={() => onRemove!(p.key)} />}
            </Pressable>
          );
        })}
      </View>
      {onAdd && (
        <Pressable onPress={onAdd} accessibilityRole="button" accessibilityLabel={addLabel}
          style={(st) => ({ width: 44, minHeight: 52, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: hov(st) || adding ? color : C.line, alignItems: 'center', justifyContent: 'center' })}>
          <Text style={{ color, fontSize: 22, lineHeight: 26 }}>{adding ? '×' : '+'}</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}
