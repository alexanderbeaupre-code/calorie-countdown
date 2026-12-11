import { Pressable, Text, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { C, hov, s } from './theme';

/** Food actions are red, biometrics blue, notes yellow, exercise (and everything else) green. */
export type Tone = 'food' | 'move' | 'bio' | 'note';
const accent = (tone?: Tone) => (tone === 'food' ? C.coral : tone === 'bio' ? C.blue : tone === 'note' ? C.yellow : C.glow);
const soft = (tone?: Tone) => (tone === 'food' ? C.coralSoft : tone === 'bio' ? C.blueSoft : tone === 'note' ? C.yellowSoft : C.glowSoft);

type Props = {
  label: string;
  onPress: () => void;
  primary?: boolean;
  tone?: Tone;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
};

export function Button({ label, onPress, primary, tone, disabled, style, textStyle, accessibilityLabel }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={(st) => [
        s.btn,
        primary && { backgroundColor: accent(tone), borderColor: accent(tone) },
        !primary && hov(st) && { borderColor: tone ? accent(tone) : C.dim },
        { opacity: disabled ? 0.4 : st.pressed ? 0.7 : hov(st) ? 0.9 : 1 },
        style,
      ]}>
      <Text style={[primary ? s.primaryText : s.btnText, textStyle]}>{label}</Text>
    </Pressable>
  );
}

export function Segmented<T extends string>({ value, options, onChange, tone }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; tone?: Tone }) {
  return (
    <Pressable accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: C.segBg, borderRadius: 12, padding: 3, alignSelf: 'center' }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={{ paddingHorizontal: 14, minHeight: 38, justifyContent: 'center', borderRadius: 10, backgroundColor: on ? (tone ? soft(tone) : C.line) : 'transparent' }}>
            <Text style={{ color: on ? (tone ? accent(tone) : C.ink) : C.dim, fontSize: 14, fontWeight: '600' }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </Pressable>
  );
}
