/**
 * Drag logged entries by their grip (⋮⋮) to reorder them, or onto another card to move them
 * (Report: food between meals). Cards and rows register themselves; on drop the zone works out
 * which card the pointer is over and where in that card's list, and calls `onDrop`.
 */
import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { PanResponder, Text, View } from 'react-native';

import { dropSpot } from '@/core/dragdrop';

import { setScrollLock } from './scrollLock';
import { C } from './theme';

type Rect = { y: number; h: number };
type Measurable = { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void } | null;
type Drag = { id: string; dy: number; over: string | null };

type Ctx = {
  drag: Drag | null;
  card: (key: string, ref: Measurable) => void;
  row: (id: string, card: string, ref: Measurable) => void;
  grip: (id: string) => ReturnType<typeof PanResponder.create>['panHandlers'];
};
const DragCtx = createContext<Ctx | null>(null);
export const useDrag = () => useContext(DragCtx);


export function DragZone({ children, onDrop }: { children: ReactNode; onDrop: (id: string, card: string, index: number) => void }) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const cards = useRef(new Map<string, Measurable>());
  const rows = useRef(new Map<string, { card: string; ref: Measurable }>());
  const rects = useRef<{ cards: { key: string; r: Rect }[]; rows: { id: string; card: string; r: Rect }[] }>({ cards: [], rows: [] });
  const start = useRef(0);
  const dropRef = useRef(onDrop);
  dropRef.current = onDrop;
  const handlers = useRef(new Map<string, ReturnType<typeof PanResponder.create>['panHandlers']>());

  const measure = () => {
    const out: typeof rects.current = { cards: [], rows: [] };
    cards.current.forEach((ref, key) => ref?.measureInWindow((_x, y, _w, h) => out.cards.push({ key, r: { y, h } })));
    rows.current.forEach((v, id) => v.ref?.measureInWindow((_x, y, _w, h) => out.rows.push({ id, card: v.card, r: { y, h } })));
    rects.current = out;
  };

  const ctx = useMemo<Ctx>(() => ({
    drag,
    card: (key, ref) => { if (ref) cards.current.set(key, ref); else cards.current.delete(key); },
    row: (id, card, ref) => { if (ref) rows.current.set(id, { card, ref }); else rows.current.delete(id); },
    grip: (id) => {
      const have = handlers.current.get(id);
      if (have) return have;
      const spot = (y: number) => dropSpot(y, rects.current.cards, rects.current.rows, id);
      const h = PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponderCapture: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => { setScrollLock(true); measure(); start.current = e.nativeEvent.pageY; setDrag({ id, dy: 0, over: null }); },
        onPanResponderMove: (_e, g) => setDrag({ id, dy: g.dy, over: spot(start.current + g.dy)?.card ?? null }),
        onPanResponderRelease: (_e, g) => {
          const s = Math.abs(g.dy) > 6 ? spot(start.current + g.dy) : null;
          setDrag(null);
          setScrollLock(false);
          if (s) dropRef.current(id, s.card, s.index);
        },
        onPanResponderTerminate: () => { setDrag(null); setScrollLock(false); },
      }).panHandlers;
      handlers.current.set(id, h);
      return h;
    },
  }), [drag]);

  // no text selection while dragging with a mouse
  return <DragCtx.Provider value={ctx}><View style={{ userSelect: 'none' } as object}>{children}</View></DragCtx.Provider>;
}

/** The ⋮⋮ grip at the start of a row. */
export function Grip({ id, label, width = 26 }: { id: string; label: string; width?: number }) {
  const d = useDrag();
  if (!d) return null;
  return (
    <View {...d.grip(id)} accessibilityLabel={`Drag ${label}`} accessibilityHint="Drag to reorder or move to another meal"
      style={{ width, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', cursor: 'grab', touchAction: 'none' } as object}>
      <Text style={{ color: C.dim, fontSize: 14, letterSpacing: -2 }}>⋮⋮</Text>
    </View>
  );
}



export { dropEntry } from '@/core/dragdrop';
