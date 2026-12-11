import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { BIOMETRICS, bioDef, DEFAULT_BIO_PILLS, formatReading, searchBiometrics, validReading, type BioDef } from '@/core/biometrics';
import type { DayLog } from '@/core/clock';
import { pillList } from '@/core/pills';
import { useStore } from '@/data/store';

import { Button } from './Button';
import { PillTabs } from './PillTabs';
import { C, F, hov, s } from './theme';

const clock = (t: number) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/** Biometrics on the Clock: pick weight, body fat, blood pressure and so on, then log today's reading. */
export function Biometrics({ day, today, compact }: { day: string; today: DayLog | undefined; compact?: boolean }) {
  const { rawProfile, setPrefs, setWeight, addReading } = useStore();
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<BioDef['kind']>('weight');
  // nothing is picked until you tap a pill or a search result, like Move
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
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
      setWeight(n, day);
      setNote(compact ? `Saved ${n} lb.` : `Saved ${n} lb. Weigh in most mornings to build your trend.`);
    } else {
      addReading(kind, n, def.second ? n2 : undefined, day);
      setNote(kind === 'body_fat' && !compact ? `Saved ${n}%. Your formula burn now uses your lean mass.` : `Saved ${formatReading({ kind, value: n, value2: n2 })}.`);
    }
    setV('');
    setV2('');
  };

  const readings = [...(today?.bio ?? [])].sort((a, b) => b.at - a.at);
  const choose = (k: BioDef['kind']) => { setKind(k); setOpen(true); setNote(''); setV(''); setV2(''); setQ(''); };
  const results = q.trim() ? searchBiometrics(q.trim()) : [];
  // favorite pills: weight, body fat and sleep, plus any you add
  const keys = pillList(rawProfile?.pills?.bio, DEFAULT_BIO_PILLS, rawProfile?.bioPills ?? [], (k) => BIOMETRICS.some((b) => b.kind === k));
  const setPills = (bio: string[]) => setPrefs({ pills: { ...(rawProfile?.pills ?? {}), bio } });
  const others = BIOMETRICS.filter((b) => !keys.includes(b.kind));
  const latest = (k: string) => {
    if (k === 'weight') return today?.weightLb ? `${today.weightLb} lb` : '—';
    const r = readings.find((x) => x.kind === k);
    return r ? formatReading(r).replace(' hours', ' h') : '—';
  };
  const pills = keys.map((k) => ({ key: k, label: bioDef(k as BioDef['kind']).label, sub: latest(k) }));
  return (
    <>
      {!compact && (
        <View style={[s.row, { alignItems: 'baseline', marginTop: 24, marginBottom: 10 }]}>
          <Text style={[s.h2, { color: C.blue, marginTop: 0, marginBottom: 0 }]}>Biometrics</Text>
          <Text style={s.dim}>weight, body fat and more</Text>
        </View>
      )}
      <PillTabs pills={pills} value={open ? kind : null} onChange={(k) => { if (open && k === kind) setOpen(false); else choose(k as BioDef['kind']); setAdding(false); }} color={C.blue} soft={C.blueSoft}
        onAdd={others.length ? () => setAdding(!adding) : undefined} adding={adding}
        removable={keys} onRemove={(k) => setPills(keys.filter((x) => x !== k))} onReorder={setPills} />
      {adding && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, backgroundColor: C.field, borderRadius: 12, padding: 10, marginTop: 8 }}>
          {others.map((b) => (
            <Pressable key={b.kind} onPress={() => { setPills([...keys, b.kind]); choose(b.kind); setAdding(false); }} accessibilityRole="button" accessibilityLabel={`Add ${b.label} to favorites`}
              style={(st) => ({ borderWidth: 1, borderColor: hov(st) ? C.blue : C.line, borderRadius: 10, paddingHorizontal: 10, minHeight: 36, justifyContent: 'center' })}>
              <Text style={{ color: C.ink, fontSize: 14 }}>+ {b.label}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <View style={[s.row, { marginTop: 8 }]}>
        <TextInput value={q} onChangeText={setQ} placeholder="Search biometrics (e.g. blood pressure)" placeholderTextColor={C.dim}
          style={s.input} autoCorrect={false} accessibilityLabel="Search biometrics" />
      </View>
      {results.map((b) => (
        <Pressable key={b.kind} onPress={() => choose(b.kind)} accessibilityRole="button"
          style={(st) => ({ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line, backgroundColor: hov(st) ? C.blueSoft : 'transparent' })}>
          <Text style={[s.body, { flex: 1 }]}>{b.label}</Text>
          <Text style={s.dim}>{b.unit}</Text>
        </Pressable>
      ))}
      {open && <>
      <Text style={[s.dim, { marginTop: 10, marginBottom: 4, color: C.blue, fontWeight: '600' }]}>{def.label}</Text>
      <View style={s.row}>
        <TextInput value={v} onChangeText={setV} keyboardType="decimal-pad" onSubmitEditing={save} placeholderTextColor={C.dim}
          placeholder={def.second ? 'Systolic' : kind === 'weight' ? 'Today’s weight' : def.label} accessibilityLabel={def.second ? 'Systolic' : def.label} style={s.input} />
        {def.second && (
          <TextInput value={v2} onChangeText={setV2} keyboardType="number-pad" onSubmitEditing={save} placeholder="Diastolic" placeholderTextColor={C.dim} accessibilityLabel="Diastolic" style={s.input} />
        )}
        <Text style={[s.dim, { minWidth: 36 }]}>{def.unit}</Text>
        <Button label="Save" onPress={save} style={{ borderColor: C.blue }} textStyle={{ color: C.blue }} />
      </View>
      </>}
      {!!note && <Text style={[s.dim, { marginTop: 6 }]}>{note}</Text>}

      {!compact && <BioRows day={day} log={today} />}
    </>
  );
}

/** The day's weigh-in and readings, each with a remove button. */
export function BioRows({ day, log }: { day: string; log: DayLog | undefined }) {
  const { removeReading, removeWeight } = useStore();
  const today = log;
  const readings = [...(log?.bio ?? [])].sort((a, b) => b.at - a.at);
  return (
    <>
    {(today?.weightLb || readings.length > 0) && (
      <View style={{ marginTop: 10 }}>
        {today?.weightLb ? (
          <View style={[s.row, { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.line }]}>
            <View style={{ flex: 1 }}>
              <Text style={s.body}>Weight</Text>
              {today.weighedAt ? <Text style={[s.dim, { fontSize: 12 }]}>{clock(today.weighedAt)}</Text> : null}
            </View>
            <Text style={{ fontFamily: F.digits, fontSize: 16, color: C.blue }}>{today.weightLb} lb</Text>
            <Pressable onPress={() => removeWeight(day)} accessibilityRole="button" accessibilityLabel="Remove weigh-in"
              style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: C.dim, fontSize: 18 }}>×</Text>
            </Pressable>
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
