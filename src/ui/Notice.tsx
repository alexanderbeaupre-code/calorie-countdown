/** The short "Logged …" line under Eat, Move, Biometrics and Notes. Stays 4 seconds, fades over 1, then clears. */
import { useEffect, useRef } from 'react';
import { Animated } from 'react-native';

import { s } from './theme';

export function Notice({ text, color, onClear }: { text: string; color: string; onClear: () => void }) {
  const fade = useRef(new Animated.Value(1)).current;
  const clear = useRef(onClear);
  clear.current = onClear;
  useEffect(() => {
    if (!text) return;
    fade.setValue(1);
    const a = Animated.sequence([Animated.delay(4000), Animated.timing(fade, { toValue: 0, duration: 1000, useNativeDriver: false })]);
    a.start(({ finished }) => { if (finished) clear.current(); });
    return () => a.stop();
  }, [text, fade]);
  if (!text) return null;
  return <Animated.Text accessibilityLiveRegion="polite" style={[s.dim, { color, marginTop: 6, opacity: fade }]}>{text}</Animated.Text>;
}
