import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import type { DayLog } from '@/core/clock';
import { pillList } from '@/core/pills';
import { cleanNoteKind, DEFAULT_NOTE_PILLS, formatNote, NOTE_IDEAS, noteDef, ratingWord, validNote } from '@/core/notes';
import { useStore } from '@/data/store';

import { Button } from './Button';
import { PillTabs } from './PillTabs';
import { C, hov, s } from './theme';

const clock = (t: number) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/** Yellow Notes: a plain note, or a 1–5 rating for Hunger, Energy, Mood or a kind you add. `day` logs to another day (Report). */
export function Notes({ day, log, compact }: { day: string; log: DayLog | undefined; compact?: boolean }) {
  const { rawProfile, setPrefs, addNote } = useStore();
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState('note');
  // nothing is picked until you tap a pill, like Move
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const def = noteDef(kind);

  const keys = pillList(rawProfile?.pills?.note, DEFAULT_NOTE_PILLS, rawProfile?.notePills ?? []);
  const setPills = (note: string[]) => setPrefs({ pills: { ...(rawProfile?.pills ?? {}), note } });
  const notes = [...(log?.notes ?? [])].sort((a, b) => b.at - a.at);
  const latest = (k: string) => {
    const n = notes.find((x) => x.kind === k);
    if (!n) return '—';
    return n.rating ? `${n.rating}/5` : clock(n.at);
  };
  const pills = keys.map((k) => ({ key: k, label: noteDef(k).label, sub: latest(k) }));
  const choose = (k: string) => { setKind(k); setOpen(true); setRating(null); setText(''); setMsg(''); setAdding(false); };
  const addPill = (raw: string) => {
    const k = cleanNoteKind(raw);
    if (!k) return;
    const same = keys.find((x) => noteDef(x).label.toLowerCase() === k.toLowerCase());
    if (!same) setPills([...keys, k]);
    setName('');
    choose(same ?? k);
  };
  const save = () => {
    if (!validNote(kind, rating, text)) {
      setMsg(def.rating ? 'Tap a number from 1 to 5 first.' : 'Write something first.');
      return;
    }
    addNote(kind, def.rating ? rating : null, text, day);
    setMsg(def.rating ? `Saved ${def.label.toLowerCase()} ${rating}/5.` : 'Saved your note.');
    setRating(null);
    setText('');
  };
  const ideas = NOTE_IDEAS.filter((i) => !keys.some((k) => noteDef(k).label.toLowerCase() === i.toLowerCase()));

  return (
    <>
      {!compact && (
        <View style={[s.row, { alignItems: 'baseline', marginTop: 24, marginBottom: 10 }]}>
          <Text style={[s.h2, { color: C.yellow, marginTop: 0, marginBottom: 0 }]}>Notes</Text>
          <Text style={s.dim}>how you feel, and anything else</Text>
        </View>
      )}
      <PillTabs pills={pills} value={open ? kind : null} onChange={(k) => (open && k === kind ? (setOpen(false), setAdding(false)) : choose(k))} color={C.yellow} soft={C.yellowSoft} onAdd={() => setAdding(!adding)} adding={adding}
        removable={keys} onRemove={(k) => setPills(keys.filter((x) => x !== k))} onReorder={setPills} />
      {adding && (
        <View style={{ backgroundColor: C.field, borderRadius: 12, padding: 10, marginTop: 8, gap: 8 }}>
          <View style={s.row}>
            <TextInput value={name} onChangeText={setName} maxLength={24} placeholder="Name it, e.g. Cravings" placeholderTextColor={C.dim}
              style={s.input} onSubmitEditing={() => addPill(name)} accessibilityLabel="New note pill name" />
            <Button label="Add" onPress={() => addPill(name)} style={{ borderColor: C.yellow }} textStyle={{ color: C.yellow }} />
          </View>
          {ideas.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {ideas.map((i) => (
                <Pressable key={i} onPress={() => addPill(i)} accessibilityRole="button" accessibilityLabel={`Add ${i} to favorites`}
                  style={(st) => ({ borderWidth: 1, borderColor: hov(st) ? C.yellow : C.line, borderRadius: 10, paddingHorizontal: 10, minHeight: 36, justifyContent: 'center' })}>
                  <Text style={{ color: C.ink, fontSize: 14 }}>+ {i}</Text>
                </Pressable>
              ))}
            </View>
          )}
          <Text style={[s.dim, { fontSize: 12 }]}>Your own pills are rated 1 to 5, with an optional note.</Text>
        </View>
      )}

      {open && <>
      <Text style={[s.dim, { marginTop: 10, marginBottom: 6, color: C.yellow, fontWeight: '600' }]}>
        {def.label}{def.rating && rating ? ` · ${ratingWord(kind, rating)}` : ''}
      </Text>
      {def.rating && (
        <>
          <View style={{ flexDirection: 'row', gap: 6 }} accessibilityRole="radiogroup" accessibilityLabel={`${def.label}, 1 to 5`}>
            {[1, 2, 3, 4, 5].map((n) => {
              const on = rating === n;
              return (
                <Pressable key={n} onPress={() => { setRating(n); setMsg(''); }} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${n}, ${ratingWord(kind, n)}`}
                  style={(st) => ({ flex: 1, minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: on || hov(st) ? C.yellow : C.line, backgroundColor: on ? C.yellowSoft : C.panel, alignItems: 'center', justifyContent: 'center' })}>
                  <Text style={{ color: on ? C.yellow : C.ink, fontSize: 17, fontWeight: '600' }}>{n}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={[s.row, { justifyContent: 'space-between', marginTop: 4 }]}>
            <Text style={[s.dim, { fontSize: 12 }]}>{def.low}</Text>
            <Text style={[s.dim, { fontSize: 12 }]}>{def.high}</Text>
          </View>
        </>
      )}
      <View style={[s.row, { marginTop: 8, alignItems: 'flex-end' }]}>
        <TextInput value={text} onChangeText={setText} maxLength={2000} multiline={!def.rating} placeholderTextColor={C.dim}
          placeholder={def.rating ? 'Add a short note (optional)' : 'What’s on your mind? e.g. Skipped snack, long meeting'}
          accessibilityLabel={def.rating ? `${def.label} note` : 'Note'} style={[s.input, !def.rating && { minHeight: 64, textAlignVertical: 'top', paddingTop: 10 }]}
          onSubmitEditing={def.rating ? save : undefined} />
        <Button label="Save" onPress={save} style={{ borderColor: C.yellow }} textStyle={{ color: C.yellow }} />
      </View>
      </>}
      {!!msg && <Text style={[s.dim, { marginTop: 6 }]}>{msg}</Text>}

      {!compact && <NoteRows day={day} log={log} />}
    </>
  );
}

/** The day's notes, newest first, each with a remove button. */
export function NoteRows({ day, log }: { day: string; log: DayLog | undefined }) {
  const { removeNote } = useStore();
  const notes = [...(log?.notes ?? [])].sort((a, b) => b.at - a.at);
  return (
    <>
    {notes.length > 0 && (
      <View style={{ marginTop: 10 }}>
        {notes.map((n) => (
          <View key={n.id} style={[s.row, { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.line, alignItems: 'flex-start' }]}>
            <View style={{ flex: 1 }}>
              <Text style={s.body}>{noteDef(n.kind).label}<Text style={[s.dim, { fontSize: 12 }]}>  {clock(n.at)}</Text></Text>
              <Text style={[s.body, { color: n.rating ? C.yellow : C.ink }]}>{formatNote(n)}</Text>
            </View>
            <Pressable onPress={() => removeNote(day, n.id)} accessibilityRole="button" accessibilityLabel={`Remove ${noteDef(n.kind).label} note`}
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
