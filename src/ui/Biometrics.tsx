import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { BIOMETRICS, bioDef, formatReading, validReading, type BioDef } from '@/core/biometrics';
import type { DayLog } from '@/core/clock';
import { useStore } from '@/data/store';

import { Button } from './Button';
import { C, F, hov, s } from './theme';

const clock = (t: number) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/** Biometrics on the Clock: pick weight, body fat, blood pressure and so on, then log today's reading. */
export function Biometrics({ day, today }: { day: string; today: DayLog | undefined }) {
  const { setWeight, addReading, removeReading } = useStore();
  const [kind, setKind] = useState<BioDef['kind']>('weight');
  const [v, setV] = useState('');
  const [v2, setV2] = useState('');
  const [note, setNote] = useState('');
  const def = bioDef(kind);
  const n = Number(v), n2 = Number(v2);
  const ok = v.trim() !== '' && validReading(kind, n, def.second ? n2 : undefined);

  const save = () => {
    if (!ok) {
      setNote(def.second ? `Enter both numbers, systolic ${def.min}–${def.max} over diastolic ${def.second.min}–${def.second.max}.` : `Enter ${def.label.toLowerCase()} between ${def.min} and ${def.max} ${def.unit}.`);
      return;
    }
    if (kind === 'weight') {
      setWeight(n);
      setNote(`Saved ${n} lb. Weigh in most mornings to build your trend.`);
    } else {
      addReading(kind, n, def.second ? n2 : undefined);
      setNote(kind === 'body_fat' ? `Saved ${n}%. Your formula burn now uses your lean mass.` : `Saved ${formatReading({ kind, value: n, value2: n2 })}.`);
    }
    setV('');
    setV2('');
  };

  const readings = [...(today?.bio ?? [])].sort((a, b) => b.at - a.at);
  return (
    <>
      <View style={[s.row, { alignItems: 'baseline', marginTop: 24, marginBottom: 10 }]}>
        <Text style={[s.h2, { color: C.blue, marginTop: 0, marginBottom: 0 }]}>Biometrics</Text>
        <Text style={s.dim}>weight, body fat and more</Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
        {BIOMETRICS.map((b) => {
          const on = b.kind === kind;
          return (
            <Pressable key={b.kind} onPress={() => { setKind(b.kind); setNote(''); setV(''); setV2(''); }} accessibilityRole="radio" accessibilityState={{ checked: on }}
              style={(st) => ({ minHeight: 36, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, justifyContent: 'center',
                borderColor: on || hov(st) ? C.blue : C.line, backgroundColor: on ? C.blueSoft : C.panel })}>
              <Text style={{ color: on ? C.blue : C.ink, fontSize: 14, fontWeight: on ? '600' : '400' }}>{b.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={s.row}>
        <TextInput value={v} onChangeText={setV} keyboardType="decimal-pad" onSubmitEditing={save} placeholderTextColor={C.dim}
          placeholder={def.second ? 'Systolic' : kind === 'weight' ? 'Today’s weight' : def.label} accessibilityLabel={def.second ? 'Systolic' : def.label} style={s.input} />
        {def.second && (
          <TextInput value={v2} onChangeText={setV2} keyboardType="number-pad" onSubmitEditing={save} placeholder="Diastolic" placeholderTextColor={C.dim} accessibilityLabel="Diastolic" style={s.input} />
        )}
        <Text style={[s.dim, { minWidth: 36 }]}>{def.unit}</Text>
        <Button label="Save" onPress={save} style={{ borderColor: C.blue }} textStyle={{ color: C.blue }} />
      </View>
      {!!note && <Text style={[s.dim, { marginTop: 6 }]}>{note}</Text>}

      {(today?.weightLb || readings.length > 0) && (
        <View style={{ marginTop: 10 }}>
          {today?.weightLb ? (
            <View style={[s.row, { justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line }]}>
              <Text style={s.body}>Weight</Text>
              <Text style={{ fontFamily: F.digits, fontSize: 16, color: C.blue }}>{today.weightLb} lb</Text>
            </View>
          ) : null}
          {readings.map((r) => (
            <View key={r.id} style={[s.row, { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.line }]}>
              <View style={{ flex: 1 }}>
                <Text style={s.body}>{bioDef(r.kind).label}</Text>
                <Text style={[s.dim, { fontSize: 12 }]}>{clock(r.at)}{r.source === 'apple_health' ? ' · Apple Health' : ''}</Text>
              </View>
              <Text style={{ fontFamily: F.digits, fontSize: 16, color: C.blue }}>{formatReading(r)}</Text>
              <Pressable onPress={() => removeReading(day, r.id)} accessibilityRole="button" accessibilityLabel={`Remove ${bioDef(r.kind).label} reading`}
                style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: C.dim, fontSize: 18 }}>×</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}
    </>
  );
}
