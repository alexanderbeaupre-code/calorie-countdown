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
 * Apply a drop: the entry takes a time between its new neighbours (lists show newest first), and
 * food dropped on another meal moves to that meal. Food only goes to meals, workouts only to Exercise.
 */
export function dropEntry(entries: Entry[], id: string, card: string, index: number): Partial<Pick<Entry, 'at' | 'meal'>> | null {
  const e = entries.find((x) => x.id === id);
  if (!e) return null;
  const toExercise = card === 'exercise';
  if (toExercise !== (e.kind === 'exercise')) return null;
  const list = entries
    .filter((x) => x.id !== id && (toExercise ? x.kind === 'exercise' : x.kind === 'food' && mealOf(x) === card))
    .sort((a, b) => b.at - a.at);
  const moved = !toExercise && mealOf(e) !== card;
  // dropped back where it was
  if (!moved && index === list.filter((x) => x.at > e.at).length) return null;
  const at = dropTime(list[index - 1]?.at, list[index]?.at, e.at);
  return { at, ...(moved ? { meal: card } : {}) };
}
