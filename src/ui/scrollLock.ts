/** While something is being dragged, the screen stops scrolling so the drag follows your finger. */
import { useSyncExternalStore } from 'react';

let locked = false;
const subs = new Set<() => void>();

export function setScrollLock(on: boolean) {
  if (locked === on) return;
  locked = on;
  subs.forEach((f) => f());
}

export const useScrollLock = () =>
  useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => locked, () => false);
