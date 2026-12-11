/** Pure helpers for dragging logged entries (see src/ui/DragSort.tsx). */
import { mealOf, type Entry } from './clock.ts';

type Rect = { y: number; h: number };

/** Where `id` should land: the card under the pointer and its index among that card's other rows. */
export function dropSpot(y: number, cards: { key: string; r: Rect }[], rows: { id: string; card: string; r: Rect }[], id: string) {
  const hit = cards.find((c) => y >= c.r.y && y <= c.r.y + c.r.h)
    ?? [...cards].sort((a, b) => Math.abs(a.r.y + a.r.h / 2 - y) - Math.abs(b.r.y + b.r.h / 2 - y))[0];
  if (!hit) return null;
  const index = rows.filter((x) => x.card === hit.key && x.id !== id && x.r.y + x.r.h / 2 < y).length;
  return { card: hit.key, index };
}

/** Where to put an entry dropped between `above` and `below` (lists show newest first). */
export function dropTime(above: number | undefined, below: number | undefined, own: number) {
  if (above != null && below != null) return above - below >= 2 ? Math.round((above + below) / 2) : above - 1;
  if (above != null) return above - 60_000;
  if (below != null) return below + 60_000;
  return own;
}

/**
 * Apply a drop: food dropped on another meal moves to that meal. The log stays in time order,
 * so the time doesn't change (edit it instead). Workouts aren't dragged.
 */
export function dropEntry(entries: Entry[], id: string, card: string, _index: number): Partial<Pick<Entry, 'meal'>> | null {
  const e = entries.find((x) => x.id === id);
  if (!e || e.kind !== 'food' || card === 'exercise' || mealOf(e) === card) return null;
  return { meal: card };
}
