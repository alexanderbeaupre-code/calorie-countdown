import { Pressable, Text, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { s } from './theme';

type Props = {
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
};

export function Button({ label, onPress, primary, disabled, style, textStyle, accessibilityLabel }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.btn, primary && s.primary, { opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }, style]}>
      <Text style={[primary ? s.primaryText : s.btnText, textStyle]}>{label}</Text>
    </Pressable>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <Pressable accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.3)', borderRadius: 12, padding: 3, alignSelf: 'center' }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={{ paddingHorizontal: 14, minHeight: 38, justifyContent: 'center', borderRadius: 10, backgroundColor: on ? '#1A3A28' : 'transparent' }}>
            <Text style={{ color: on ? '#6DFFA0' : '#8AA596', fontSize: 14, fontWeight: '600' }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </Pressable>
  );
}
