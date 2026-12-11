import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { BIOMETRICS, bioDef, DEFAULT_BIO_PILLS, formatReading, searchBiometrics, validReading, type BioDef } from '@/core/biometrics';
import type { DayLog } from '@/core/clock';
import { pillList } from '@/core/pills';
import { useStore } from '@/data/store';

import { Button } from './Button';
import { Notice } from './Notice';
import { BLOCK, hhmm, PAGE_BLOCK, SwipeRow, TimeInput, TimeMark, withTime } from './LogList';
import { PillTabs } from './PillTabs';
import { C, hov, s } from './theme';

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
  const [done, setDone] = useState('');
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
      setDone(`Logged weight, ${n} lb.`);
    } else {
      addReading(kind, n, def.second ? n2 : undefined, day);
      setDone(`Logged ${def.label.toLowerCase()}, ${formatReading({ kind, value: n, value2: n2 })}.`);
    }
    setNote('');
    setV('');
    setV2('');
    setOpen(false);
  };

  const readings = [...(today?.bio ?? [])].sort((a, b) => a.at - b.at);
  const choose = (k: BioDef['kind']) => { setKind(k); setOpen(true); setNote(''); setDone(''); setV(''); setV2(''); setQ(''); };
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
        removable={keys} onRemove={(k) => { setPills(keys.filter((x) => x !== k)); if (k === kind) setOpen(false); }} onReorder={setPills} />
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
      {open && <View style={{ backgroundColor: C.field, borderRadius: 12, padding: 10, gap: 8, marginTop: 10 }}>
      <Text style={[s.dim, { color: C.blue, fontWeight: '600' }]}>{def.label}</Text>
      <View style={s.row}>
        <TextInput value={v} onChangeText={setV} keyboardType="decimal-pad" onSubmitEditing={save} placeholderTextColor={C.dim}
          placeholder={def.second ? 'Systolic' : kind === 'weight' ? 'Today’s weight' : def.label} accessibilityLabel={def.second ? 'Systolic' : def.label} style={s.input} />
        {def.second && (
          <TextInput value={v2} onChangeText={setV2} keyboardType="number-pad" onSubmitEditing={save} placeholder="Diastolic" placeholderTextColor={C.dim} accessibilityLabel="Diastolic" style={s.input} />
        )}
        <Text style={[s.dim, { minWidth: 36 }]}>{def.unit}</Text>
      </View>
      <Button label={v.trim() ? `Save ${v.trim()}${def.second && v2.trim() ? `/${v2.trim()}` : ''}${def.unit === '%' ? '%' : ` ${def.unit}`}` : 'Save'} primary tone="bio" disabled={!v.trim()} onPress={save} />
      </View>}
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
      {!!note && open && <Text style={[s.dim, { marginTop: 6 }]}>{note}</Text>}
      <Notice text={done} color={C.blue} onClear={() => setDone('')} />

      {!compact && <BioRows day={day} log={today} onPage />}
    </>
  );
}

/** The day's weigh-in and readings, each with a remove button. */
export function BioRows({ day, log, onPage }: { day: string; log: DayLog | undefined; onPage?: boolean }) {
  const { removeReading, removeWeight, editWeight, editReading } = useStore();
  const readings = [...(log?.bio ?? [])].sort((a, b) => a.at - b.at);
  if (!log?.weightLb && !readings.length) return null;
  return (
    <View style={onPage ? PAGE_BLOCK : BLOCK}>
      {log?.weightLb ? (
        <SwipeRow title="Weight" label="Weight" at={log.weighedAt} timeSet={log.weighTimeSet} value={`${log.weightLb} lb`} color={C.blue} inset
          onRemove={() => removeWeight(day)}
          editor={(done) => (
            <ValueEditor first={String(log.weightLb)} unit="lb" at={log.weighedAt ?? null} timeSet={!!log.weighTimeSet} onCancel={done}
              valid={(v) => v > 50 && v < 1000}
              onSave={(v, _v2, at) => { editWeight(day, { lb: v, ...(at != null ? { at } : {}) }); done(); }} />
          )} />
      ) : null}
      {readings.map((r) => {
        const d = bioDef(r.kind);
        return (
          <SwipeRow key={r.id} title={d.label} label={d.label} at={r.at} timeSet={r.timeSet} value={formatReading(r)} color={C.blue} inset
            detail={r.source === 'apple_health' ? 'Apple Health' : undefined}
            onRemove={() => removeReading(day, r.id)}
            editor={(done) => (
              <ValueEditor first={String(r.value)} second={d.second ? String(r.value2 ?? '') : undefined} unit={d.unit} at={r.at} timeSet={!!r.timeSet} onCancel={done}
                valid={(v, v2) => validReading(r.kind, v, v2)}
                onSave={(v, v2, at) => { editReading(day, r.id, { value: v, ...(d.second ? { value2: v2 ?? null } : {}), ...(at != null ? { at } : {}) }); done(); }} />
            )} />
        );
      })}
    </View>
  );
}

/** Edit a number (two for blood pressure) and its time. */
function ValueEditor({ first, second, unit, at, timeSet, valid, onSave, onCancel }: {
  first: string; second?: string; unit: string; at: number | null; timeSet: boolean;
  valid: (v: number, v2?: number) => boolean; onSave: (v: number, v2: number | undefined, at: number | null) => void; onCancel: () => void;
}) {
  const [a, setA] = useState(first);
  const [b, setB] = useState(second ?? '');
  const base = at ?? Date.now();
  const [time, setTime] = useState(at ? hhmm(at) : '');
  const v = Number(a), v2 = second != null ? Number(b) : undefined;
  const ok = a.trim() !== '' && valid(v, v2);
  const save = () => { if (ok) onSave(v, v2, time ? withTime(base, time) : null); };
  return (
    <View style={{ backgroundColor: C.field, borderRadius: 12, padding: 10, gap: 8, marginBottom: 8 }}>
      <View style={[s.row, { gap: 8 }]}>
        <TextInput value={a} onChangeText={setA} keyboardType="decimal-pad" style={[s.input, { flexGrow: 0, flexBasis: 90, width: 90 }]} accessibilityLabel="Value" onSubmitEditing={save} />
        {second != null && <><Text style={s.dim}>/</Text><TextInput value={b} onChangeText={setB} keyboardType="decimal-pad" style={[s.input, { flexGrow: 0, flexBasis: 90, width: 90 }]} accessibilityLabel="Second value" onSubmitEditing={save} /></>}
        <Text style={s.dim}>{unit}</Text>
      </View>
      <View style={[s.row, { gap: 8 }]}>
        <Text style={s.dim}>Time</Text>
        <TimeInput value={time} onChange={setTime} />
        <TimeMark set={timeSet || (!!at && time !== hhmm(at))} />
      </View>
      <View style={s.row}>
        <Button label="Save" primary tone="bio" disabled={!ok} onPress={save} style={{ flex: 1 }} />
        <Button label="Cancel" onPress={onCancel} />
      </View>
    </View>
  );
}
