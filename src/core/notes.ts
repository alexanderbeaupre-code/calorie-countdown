/**
 * Notes: a plain text note, or a quick 1–5 rating (Hunger, Energy, Mood, or a kind the person adds,
 * like Cravings or Stress) with an optional short note. Kept per day, like biometric readings.
 */
export type Note = { id: string; kind: string; rating?: number | null; text: string; at: number; timeSet?: boolean };

export type NoteDef = { kind: string; label: string; rating: boolean; low: string; high: string; words?: string[] };

const SCALE = ['Very low', 'Low', 'Okay', 'High', 'Very high'];

export const NOTE_KINDS: NoteDef[] = [
  { kind: 'note', label: 'Note', rating: false, low: '', high: '' },
  { kind: 'hunger', label: 'Hunger', rating: true, low: 'Not hungry', high: 'Starving', words: ['Not hungry', 'A little', 'Hungry', 'Very hungry', 'Starving'] },
  { kind: 'energy', label: 'Energy', rating: true, low: 'Drained', high: 'Great', words: ['Drained', 'Tired', 'Okay', 'Good', 'Great'] },
  { kind: 'mood', label: 'Mood', rating: true, low: 'Low', high: 'Great', words: ['Low', 'Meh', 'Okay', 'Good', 'Great'] },
];

export const DEFAULT_NOTE_PILLS = NOTE_KINDS.map((n) => n.kind);

/** Ideas offered when adding your own pill. */
export const NOTE_IDEAS = ['Cravings', 'Stress', 'Digestion', 'Focus', 'Soreness', 'Bloating'];

/** A built-in kind, or a rating kind the person named themselves (its kind is its name). */
export function noteDef(kind: string): NoteDef {
  return NOTE_KINDS.find((n) => n.kind === kind) ?? { kind, label: kind, rating: true, low: SCALE[0], high: SCALE[4] };
}

/** Tidy a name typed for a new pill: trimmed, single spaces, first letter capital, at most 24 characters. */
export function cleanNoteKind(name: string): string {
  const t = name.trim().replace(/\s+/g, ' ').slice(0, 24);
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}

/** The word for a rating, e.g. Hunger 4 → "Very hungry". */
export function ratingWord(kind: string, rating: number): string {
  const d = noteDef(kind);
  return (d.words ?? SCALE)[Math.min(5, Math.max(1, Math.round(rating))) - 1];
}

/** "4/5 · Very hungry · before lunch", or the note's text. */
export function formatNote(n: Pick<Note, 'kind' | 'rating' | 'text'>): string {
  const parts = n.rating ? [`${n.rating}/5`, ratingWord(n.kind, n.rating)] : [];
  if (n.text.trim()) parts.push(n.text.trim());
  return parts.join(' · ');
}

/** Whether a note can be saved: a rating kind needs 1–5, a plain note needs text. */
export function validNote(kind: string, rating: number | null | undefined, text: string): boolean {
  if (text.length > 2000) return false;
  if (noteDef(kind).rating) return rating != null && Number.isInteger(rating) && rating >= 1 && rating <= 5;
  return text.trim().length > 0;
}
