/**
 * Meal-ready notifications while the app is open in a browser tab. Turned on per device (the
 * browser asks for permission). Real push, which works with the app closed, is a later step.
 */
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

const KEY = 'calorie-countdown:notify';
const N = (): typeof Notification | null => (Platform.OS === 'web' && typeof window !== 'undefined' && 'Notification' in window ? window.Notification : null);

export const notifySupported = () => !!N();
const isOn = () => !!N() && N()!.permission === 'granted' && window.localStorage?.getItem(KEY) === '1';

export function useNotifySetting() {
  const [on, setOn] = useState(isOn);
  const enable = async () => {
    const n = N();
    if (!n) return;
    const p = n.permission === 'granted' ? 'granted' : await n.requestPermission();
    if (p === 'granted') window.localStorage?.setItem(KEY, '1');
    setOn(p === 'granted');
  };
  const disable = () => { window.localStorage?.removeItem(KEY); setOn(false); };
  const denied = N()?.permission === 'denied';
  return { on, enable, disable, denied };
}

/** Notify once when `ready` turns true for a meal (`key`), e.g. "Snack is ready". */
export function useReadyNotice(key: string | null, ready: boolean, body: string) {
  const was = useRef<{ key: string | null; ready: boolean } | null>(null);
  useEffect(() => {
    const prev = was.current;
    was.current = { key, ready };
    if (!prev || !key || !ready || (prev.key === key && prev.ready) || !isOn()) return;
    try {
      new (N()!)(`${body.split(':')[0]}`, { body, tag: `meal-${key}`, icon: '/favicon.ico' });
    } catch {
      // some browsers only allow notifications from a service worker; skip quietly
    }
  }, [key, ready, body]);
}
