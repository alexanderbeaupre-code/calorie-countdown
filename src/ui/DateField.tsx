/**
 * A date input (value "YYYY-MM-DD"). On the web this is the browser's own date picker
 * (a calendar on desktop, the wheel/calendar sheet on iPhone); elsewhere a text field.
 */
import { createElement } from 'react';
import { Platform, Text, TextInput, View } from 'react-native';

import { C, s } from './theme';

type Props = { label: string; value: string; onChange: (v: string) => void; min?: string; max?: string };

export function DateField({ label, value, onChange, min, max }: Props) {
  return (
    <View style={{ flex: 1, gap: 4, minWidth: 140 }}>
      <Text style={s.dim}>{label}</Text>
      {Platform.OS === 'web' ? (
        createElement('input', {
          type: 'date',
          value,
          min,
          max,
          'aria-label': label,
          onChange: (e: { target: { value: string } }) => onChange(e.target.value),
          style: {
            minHeight: 46, borderRadius: 12, border: `1px solid ${C.line}`, background: C.field, color: C.ink,
            padding: '0 12px', fontSize: 16, fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', colorScheme: C.bg.toLowerCase() < '#808080' ? 'dark' : 'light',
            width: '100%', boxSizing: 'border-box',
          },
        })
      ) : (
        <TextInput value={value} onChangeText={onChange} placeholder="YYYY-MM-DD" placeholderTextColor={C.dim} autoCapitalize="none" accessibilityLabel={label} style={s.input} />
      )}
    </View>
  );
}
