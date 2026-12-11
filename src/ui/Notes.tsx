import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import type { DayLog } from '@/core/clock';
import { pillList } from '@/core/pills';
import { cleanNoteKind, DEFAULT_NOTE_PILLS, formatNote, NOTE_IDEAS, NOTE_KINDS, noteDef, ratingWord, validNote } from '@/core/notes';
import { useStore } from '@/data/store';

import { Button } from './Button';
import { Notice } from './Notice';
import { BLOCK, hhmm, PAGE_BLOCK, SwipeRow, TimeInput, TimeMark, withTime } from './LogList';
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
  const [done, setDone] = useState('');
  const def = noteDef(kind);

  const keys = pillList(rawProfile?.pills?.note, DEFAULT_NOTE_PILLS, rawProfile?.notePills ?? []);
  const setPills = (note: string[]) => setPrefs({ pills: { ...(rawProfile?.pills ?? {}), note } });
  const notes = [...(log?.notes ?? [])].sort((a, b) => a.at - b.at);
  const latest = (k: string) => {
    const n = notes.find((x) => x.kind === k);
    if (!n) return '—';
    return n.rating ? `${n.rating}/5` : clock(n.at);
  };
  const pills = keys.map((k) => ({ key: k, label: noteDef(k).label, sub: latest(k) }));
  const choose = (k: string) => { setKind(k); setOpen(true); setRating(null); setText(''); setMsg(''); setDone(''); setAdding(false); };
  const addPill = (raw: string) => {
    const typed = cleanNoteKind(raw);
    if (!typed) return;
    // a built-in (Note, Hunger, Energy, Mood) comes back as itself, not as a new rated pill
    const k = NOTE_KINDS.find((d) => d.label.toLowerCase() === typed.toLowerCase())?.kind ?? typed;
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
    setMsg('');
    setDone(def.rating ? `Logged ${def.label.toLowerCase()}, ${rating}/5.` : 'Logged note.');
    setRating(null);
    setText('');
    setOpen(false);
  };
  const ideas = [...NOTE_KINDS.map((d) => d.label), ...NOTE_IDEAS].filter((i) => !keys.some((k) => noteDef(k).label.toLowerCase() === i.toLowerCase()));

  return (
    <>
      {!compact && (
        <View style={[s.row, { alignItems: 'baseline', marginTop: 24, marginBottom: 10 }]}>
          <Text style={[s.h2, { color: C.yellow, marginTop: 0, marginBottom: 0 }]}>Notes</Text>
          <Text style={s.dim}>how you feel, and anything else</Text>
        </View>
      )}
      <PillTabs pills={pills} value={open ? kind : null} onChange={(k) => (open && k === kind ? (setOpen(false), setAdding(false)) : choose(k))} color={C.yellow} soft={C.yellowSoft} onAdd={() => setAdding(!adding)} adding={adding}
        removable={keys} onRemove={(k) => { setPills(keys.filter((x) => x !== k)); if (k === kind) setOpen(false); }} onReorder={setPills} />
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

      {open && <View style={{ backgroundColor: C.field, borderRadius: 12, padding: 10, gap: 8, marginTop: 10 }}>
      <Text style={[s.dim, { color: C.yellow, fontWeight: '600' }]}>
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
      <View style={s.row}>
        <TextInput value={text} onChangeText={setText} maxLength={2000} multiline={!def.rating} placeholderTextColor={C.dim}
          placeholder={def.rating ? 'Add a short note (optional)' : 'What’s on your mind? e.g. Skipped snack, long meeting'}
          accessibilityLabel={def.rating ? `${def.label} note` : 'Note'} style={[s.input, !def.rating && { minHeight: 64, textAlignVertical: 'top', paddingTop: 10 }]}
          onSubmitEditing={def.rating ? save : undefined} />
      </View>
      <Button label={def.rating ? `Save ${def.label.toLowerCase()}` : 'Save note'} primary tone="note" disabled={def.rating ? !rating : !text.trim()} onPress={save} />
      </View>}
      {!!msg && open && <Text style={[s.dim, { marginTop: 6 }]}>{msg}</Text>}
      <Notice text={done} color={C.yellow} onClear={() => setDone('')} />

      {!compact && <NoteRows day={day} log={log} onPage />}
    </>
  );
}

/** The day's notes, newest first, each with a remove button. */
export function NoteRows({ day, log, onPage }: { day: string; log: DayLog | undefined; onPage?: boolean }) {
  const { removeNote, editNote } = useStore();
  const notes = [...(log?.notes ?? [])].sort((a, b) => a.at - b.at);
  if (!notes.length) return null;
  return (
    <View style={onPage ? PAGE_BLOCK : BLOCK}>
      {notes.map((n) => {
        const d = noteDef(n.kind);
        const words = [n.rating ? ratingWord(n.kind, n.rating) : '', n.text.trim()].filter(Boolean).join(' · ');
        return (
          <SwipeRow key={n.id} title={d.label} label={`${d.label} note`} at={n.at} timeSet={n.timeSet} inset
            value={n.rating ? `${n.rating}/5` : ''} color={C.yellow} detail={words || undefined}
            onRemove={() => removeNote(day, n.id)}
            editor={(done) => <NoteEditor kind={n.kind} rating={n.rating ?? null} text={n.text} at={n.at} timeSet={!!n.timeSet} onCancel={done}
              onSave={(p) => { editNote(day, n.id, p); done(); }} />} />
        );
      })}
    </View>
  );
}

/** Change a note's rating, text or time. */
function NoteEditor({ kind, rating, text, at, timeSet, onSave, onCancel }: {
  kind: string; rating: number | null; text: string; at: number; timeSet: boolean;
  onSave: (p: { rating?: number | null; text: string; at?: number }) => void; onCancel: () => void;
}) {
  const d = noteDef(kind);
  const [r, setR] = useState<number | null>(rating);
  const [t, setT] = useState(text);
  const [time, setTime] = useState(hhmm(at));
  const ok = validNote(kind, r, t);
  const save = () => { if (!ok) return; const nat = withTime(at, time); onSave({ ...(d.rating ? { rating: r } : {}), text: t, ...(nat != null ? { at: nat } : {}) }); };
  return (
    <View style={{ backgroundColor: C.field, borderRadius: 12, padding: 10, gap: 8, marginBottom: 8 }}>
      {d.rating && (
        <View style={[s.row, { gap: 6 }]}>
          {[1, 2, 3, 4, 5].map((i) => (
            <Pressable key={i} onPress={() => setR(i)} accessibilityRole="radio" accessibilityState={{ selected: r === i }} accessibilityLabel={`${i}, ${ratingWord(kind, i)}`}
              style={(st) => ({ width: 40, height: 36, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center',
                borderColor: r === i || hov(st) ? C.ink : C.line, backgroundColor: r === i ? C.panel : 'transparent' })}>
              <Text style={{ color: C.ink, fontSize: 15 }}>{i}</Text>
            </Pressable>
          ))}
          {r ? <Text style={s.dim}>{ratingWord(kind, r)}</Text> : null}
        </View>
      )}
      <TextInput value={t} onChangeText={setT} placeholder={d.rating ? 'Add a note (optional)' : 'Note'} placeholderTextColor={C.dim} multiline maxLength={2000}
        style={[s.input, { minHeight: 60, textAlignVertical: 'top' }]} accessibilityLabel="Note text" />
      <View style={[s.row, { gap: 8 }]}>
        <Text style={s.dim}>Time</Text>
        <TimeInput value={time} onChange={setTime} />
        <TimeMark set={timeSet || time !== hhmm(at)} />
      </View>
      <View style={s.row}>
        <Button label="Save" primary tone="note" disabled={!ok} onPress={save} style={{ flex: 1 }} />
        <Button label="Cancel" onPress={onCancel} />
      </View>
    </View>
  );
}
