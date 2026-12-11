/** "Count it as" chips, shared by the Calendar day and the nothing-logged popup so both look the same. */
import { Pressable, Text, View } from 'react-native';

import { C, hov } from './theme';

export type CountChoice = 'logged' | 'skip' | 'maint' | 'fast' | 'wild';
export const COUNT_LABEL: Record<CountChoice, string> = { logged: 'As logged', skip: 'Don’t count', maint: 'Maintenance', fast: 'Fasted', wild: 'Went wild' };
export const COUNT_ORDER: CountChoice[] = ['logged', 'skip', 'maint', 'fast', 'wild'];

export function CountChips({ choices, current, disabled = [], onPick }: { choices: CountChoice[]; current?: CountChoice | null; disabled?: CountChoice[]; onPick: (c: CountChoice) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {COUNT_ORDER.filter((c) => choices.includes(c)).map((c) => {
        const on = c === current;
        const off = disabled.includes(c);
        return (
          <Pressable key={c} disabled={off} onPress={() => onPick(c)} accessibilityRole="radio" accessibilityState={{ selected: on, disabled: off }}
            style={(st) => ({ paddingHorizontal: 12, minHeight: 38, justifyContent: 'center', borderRadius: 10, borderWidth: 1, opacity: off && !on ? 0.4 : 1,
              borderColor: on ? C.ink : hov(st) ? (c === 'fast' ? C.glow : c === 'wild' ? C.coral : C.dim) : C.line,
              backgroundColor: on ? C.line : 'transparent' })}>
            <Text style={{ color: C.ink, fontSize: 14, fontWeight: '600' }}>{COUNT_LABEL[c]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
