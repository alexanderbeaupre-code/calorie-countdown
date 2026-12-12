/**
 * A day’s entries, grouped by meal (and exercise). Tap a row or ⋯ for Edit and Remove; ☆ saves a favorite.
 */
import { createElement, useEffect, useState } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';

import { allMeals, mealLabel, mealOf, type Entry, type Meal } from '@/core/clock';
import { useStore } from '@/data/store';

import { Button } from './Button';
import { Notice } from './Notice';
import { Grip, useDrag } from './DragSort';
import { WorkoutFlow } from './Flow';
import Svg, { Circle, Path } from 'react-native-svg';

import { C, fmt, hov, s } from './theme';


export const hhmm = (at: number) => { const d = new Date(at); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
/** The same day as `at`, at the clock time "HH:MM". */
export function withTime(at: number, t: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(t.trim());
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  const d = new Date(at);
  d.setHours(+m[1], +m[2], 0, 0);
  return d.getTime();
}

/** A mark by an item's time: a clock when it's the time it was logged, a person when you set it yourself. */
export function TimeMark({ set }: { set: boolean }) {
  const c = C.dim;
  return (
    <View accessible accessibilityLabel={set ? 'time set by you' : 'time it was logged'}>
      <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        {set ? (
          <>
            <Circle cx={12} cy={8} r={4} />
            <Path d="M4 21 c0 -4.4 3.6 -7 8 -7 s8 2.6 8 7" />
          </>
        ) : (
          <>
            <Circle cx={12} cy={12} r={9} />
            <Path d="M12 7 V12 L15.5 14" />
          </>
        )}
      </Svg>
    </View>
  );
}

export function TimeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  if (Platform.OS === 'web') {
    return createElement('input', {
      type: 'time', value, 'aria-label': 'Time',
      onChange: (e: { target: { value: string } }) => onChange(e.target.value),
      style: { minHeight: 40, borderRadius: 10, border: `1px solid ${C.line}`, background: C.panel, color: C.ink, padding: '0 8px', fontSize: 15,
        fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', colorScheme: C.bg.toLowerCase() < '#808080' ? 'dark' : 'light', width: 120, boxSizing: 'border-box' },
    });
  }
  return <TextInput value={value} onChangeText={onChange} placeholder="HH:MM" placeholderTextColor={C.dim} accessibilityLabel="Time" style={[s.input, { flexGrow: 0, flexBasis: 90, width: 90 }]} />;
}

/** Change a logged item's name, calories, time or meal. */
function EntryEditor({ day, entry, onDone }: { day: string; entry: Entry; onDone: () => void }) {
  const { updateEntry, meals } = useStore();
  const [label, setLabel] = useState(entry.label);
  const [kcal, setKcal] = useState(String(entry.kcal));
  const [meal, setMeal] = useState<Meal>(entry.kind === 'food' ? mealOf(entry) : 'snack');
  const [time, setTime] = useState(hhmm(entry.at));
  const food = entry.kind === 'food';
  const n = Math.round(Number(kcal));
  const ok = food ? n >= 0 && n <= 10000 : n > 0 && n <= 10000;
  const save = () => {
    if (!ok) return;
    const at = withTime(entry.at, time);
    updateEntry(day, entry.id, { label: label.trim().slice(0, 120), kcal: n, ...(food ? { meal } : {}), ...(at != null && at !== entry.at ? { at, timeSet: true } : {}) });
    onDone();
  };
  return (
    <View style={{ backgroundColor: C.field, borderRadius: 12, padding: 10, gap: 8, marginBottom: 8 }}>
      <View style={s.row}>
        <TextInput value={label} onChangeText={setLabel} placeholder={food ? 'Food' : 'Workout'} placeholderTextColor={C.dim} style={s.input} accessibilityLabel="Name" maxLength={120} />
        <TextInput value={kcal} onChangeText={setKcal} keyboardType="number-pad" style={[s.input, { flexGrow: 0, flexShrink: 0, flexBasis: 84, width: 84 }]} accessibilityLabel="Calories" onSubmitEditing={save} />
      </View>
      <View style={[s.row, { gap: 8 }]}>
        <Text style={s.dim}>Time</Text>
        <TimeInput value={time} onChange={setTime} />
        <TimeMark set={!!entry.timeSet || time !== hhmm(entry.at)} />
      </View>
      {food && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {allMeals(meals).map((m) => {
            const on = m.value === meal;
            return (
              <Pressable key={m.value} onPress={() => setMeal(m.value)} accessibilityRole="radio" accessibilityState={{ selected: on }}
                style={{ paddingHorizontal: 10, minHeight: 36, justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: on ? C.coral : C.line, backgroundColor: on ? C.coralSoft : 'transparent' }}>
                <Text style={{ color: on ? C.coral : C.ink, fontSize: 14 }}>{m.label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <View style={s.row}>
        <Button label="Save" primary tone={food ? 'food' : 'move'} disabled={!ok} onPress={save} style={{ flex: 1 }} />
        <Button label="Cancel" onPress={onDone} />
      </View>
    </View>
  );
}

/**
 * One logged row: name, time with its mark, amount and a ⋯ button. Tapping the row or ⋯ opens a
 * plain menu under it (Edit, Favorite, Remove). `below` shows editors under the row.
 */
/** A plain star button: ☆ off, ★ on. Used for favorites and, on Report meal cards, saving the meal as a recipe. */
export function StarButton({ on, onPress, label, icon }: { on: boolean; onPress: () => void; label: string; icon?: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={label} hitSlop={6}
      style={(st) => ({ width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: hov(st) ? C.track : 'transparent' })}>
      {icon ?? <Text style={{ color: on ? C.ink : C.dim, fontSize: 17, lineHeight: 20 }}>{on ? '★' : '☆'}</Text>}
    </Pressable>
  );
}

function RowBase({ title, at, timeSet, value, valueColor, inset, left, actions, below, lifted, rowRef, label, star, detail }: {
  title: string; at?: number | null; timeSet?: boolean; value: string; valueColor: string; inset?: boolean; left?: React.ReactNode;
  actions: { label: string; onPress: () => void }[]; below?: React.ReactNode; lifted?: { dy: number } | null; rowRef?: (r: unknown) => void; label: string;
  star?: { on: boolean; onPress: () => void }; detail?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View ref={rowRef as never} style={lifted ? { transform: [{ translateY: lifted.dy }], zIndex: 5, opacity: 0.9 } : undefined}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${label}, ${value}`}
        style={(st) => [s.row, { justifyContent: 'space-between', paddingVertical: 8, paddingHorizontal: inset ? 12 : 0, borderBottomWidth: 1, borderBottomColor: C.line,
          backgroundColor: lifted || hov(st) ? C.track : 'transparent' }]}>
        {left}
        <View style={{ flex: 1 }}>
          <Text style={s.body} numberOfLines={2}>{title}</Text>
          {at ? (
            <View style={[s.row, { gap: 4 }]}>
              <Text style={s.dim}>{new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</Text>
              <TimeMark set={!!timeSet} />
            </View>
          ) : null}
          {detail ? <Text style={[s.dim, { color: C.ink, marginTop: 2 }]}>{detail}</Text> : null}
        </View>
        <Text style={{ color: valueColor, fontSize: 16, fontVariant: ['tabular-nums'], flexShrink: 1, textAlign: 'right', marginLeft: 8 }} numberOfLines={2}>{value}</Text>
        {star && <StarButton on={star.on} onPress={star.onPress} label={star.on ? `Unfavorite ${label}` : `Favorite ${label}`} />}
        <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityLabel={open ? 'Hide actions' : 'More actions'} hitSlop={6}
          style={(st) => ({ width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: hov(st) ? C.track : 'transparent' })}>
          <Text style={{ color: C.dim, fontSize: 18, lineHeight: 20 }}>⋯</Text>
        </Pressable>
      </Pressable>
      {open && (
        <View style={[s.row, { justifyContent: 'flex-end', gap: 4, paddingVertical: 4, paddingHorizontal: inset ? 8 : 0, borderBottomWidth: 1, borderBottomColor: C.line }]}>
          {actions.map((a) => (
            <Pressable key={a.label} onPress={() => { setOpen(false); a.onPress(); }} accessibilityRole="button" accessibilityLabel={a.label}
              style={(st) => ({ paddingHorizontal: 12, minHeight: 34, justifyContent: 'center', borderRadius: 8, backgroundColor: hov(st) ? C.track : 'transparent' })}>
              <Text style={{ color: C.ink, fontSize: 14 }}>{a.label}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {below}
    </View>
  );
}

/** A logged food or workout. */
/** `noFlow` hides the workout Next · Spread · Bank chips (they belong to the Clock, not the Report log). */
export function EntryRow({ day, entry, card, inset, noFlow }: { day: string; entry: Entry; card?: string; inset?: boolean; noFlow?: boolean }) {
  const { removeEntry, toggleFavorite, isFavorite } = useStore();
  const dz = useDrag();
  const lifted = dz?.drag?.id === entry.id ? { dy: dz.drag.dy } : null;
  const [editOpen, setEditOpen] = useState(false);
  const [note, setNote] = useState('');
  const fav = isFavorite(entry);
  const food = entry.kind === 'food';
  return (
    <RowBase
      title={entry.label || (food ? 'Food' : 'Workout')} label={entry.label || (food ? 'Food' : 'Workout')}
      at={entry.at} timeSet={entry.timeSet} value={`${food ? '+' : '−'}${fmt(entry.kcal)}`} valueColor={food ? C.coral : C.glow} inset={inset}
      rowRef={(r) => { if (dz && card) dz.row(entry.id, card, r as never); }} lifted={lifted}
      star={{ on: fav, onPress: () => { toggleFavorite(entry); setNote(fav ? 'Removed from favorites.' : 'Saved to favorites.'); } }}
      left={dz && card && food ? <Grip id={entry.id} label={entry.label || 'entry'} /> : undefined}
      actions={[
        { label: 'Edit', onPress: () => { setEditOpen(true); setNote(''); } },
        { label: 'Remove', onPress: () => removeEntry(day, entry.id) },
      ]}
      below={<>
        {!food && !noFlow && <WorkoutFlow id={entry.id} label={entry.label || 'Workout'} />}
        {editOpen && <View style={{ padding: inset ? 8 : 0 }}><EntryEditor day={day} entry={entry} onDone={() => setEditOpen(false)} /></View>}
        {!!note && <View style={{ paddingHorizontal: inset ? 12 : 0, paddingBottom: 6 }}><Notice text={note} color={C.dim} onClear={() => setNote('')} /></View>}
      </>}
    />
  );
}

type GroupKey = 'food' | 'exercise' | 'all';

/** The rounded black block every log list sits in (Clock, Report, Biometrics, Notes). */
export const BLOCK = { backgroundColor: C.bg, borderRadius: 12, overflow: 'hidden' as const, marginTop: 8 };
/** The same block on the Clock, where the page itself is black: a panel with a hairline border. */
export const PAGE_BLOCK = { ...BLOCK, backgroundColor: C.panel, borderWidth: 1, borderColor: C.line };

/** Entries for one day, grouped. `show` limits to foods (by meal) or exercise. */
export function LogList({ day, entries, show = 'all', meal, empty }: { day: string; entries: Entry[]; show?: GroupKey; meal?: Meal; empty?: string }) {
  const { meals } = useStore();
  const dz = useDrag();
  const items = [...entries].sort((a, b) => a.at - b.at);
  if (meal) {
    const mine = items.filter((e) => e.kind === 'food' && mealOf(e) === meal);
    if (!mine.length) return empty ? <Text style={[s.dim, { marginTop: 10 }]}>{empty}</Text> : null;
    return (
      <View ref={(r) => dz?.card(meal, r as never)} style={PAGE_BLOCK}>
        {mine.map((e) => <EntryRow key={e.id} day={day} entry={e} card={meal} inset />)}
      </View>
    );
  }
  // Built-in and custom meals, plus any meal id an entry uses that is no longer in the list
  const mealIds = [...allMeals(meals).map((m) => m.value)];
  for (const e of items) if (e.kind === 'food' && !mealIds.includes(mealOf(e))) mealIds.push(mealOf(e));
  const groups = [
    ...(show !== 'exercise' ? mealIds.map((m) => ({ key: m, title: mealLabel(m, meals), sign: '+', items: items.filter((e) => e.kind === 'food' && mealOf(e) === m) })) : []),
    ...(show !== 'food' ? [{ key: 'exercise', title: 'Exercise', sign: '−', items: items.filter((e) => e.kind === 'exercise') }] : []),
  ].filter((g) => g.items.length);
  if (!groups.length) return null;
  return (
    <View>
      {groups.map((g) => (
        <View key={g.key} ref={(r) => dz?.card(g.key, r as never)} style={{ marginTop: show === 'all' ? 12 : 0 }}>
          {show === 'all' && <View style={[s.row, { justifyContent: 'space-between' }]}>
            <Text style={[s.dim, { fontWeight: '700', color: C.ink }]}>{g.title}</Text>
            <Text style={[s.dim, { fontVariant: ['tabular-nums'] }]}>{g.sign}{fmt(g.items.reduce((a, e) => a + e.kcal, 0))}</Text>
          </View>}
          <View style={PAGE_BLOCK}>{g.items.map((e) => <EntryRow key={e.id} day={day} entry={e} card={g.key} inset />)}</View>
        </View>
      ))}
    </View>
  );
}

/** A logged weigh-in, reading or note, laid out like a food row. `editor` shows under it while editing. */
export function SwipeRow({ title, at, timeSet, value, color, inset, onRemove, editor, label, detail }: {
  title: string; detail?: string; at?: number | null; timeSet?: boolean; value: string; color: string; inset?: boolean; onRemove: () => void;
  editor: (done: () => void) => React.ReactNode; label: string;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <RowBase title={title} label={label} at={at} timeSet={timeSet} value={value} valueColor={color} inset={inset} detail={detail}
      actions={[{ label: 'Edit', onPress: () => setEditing(true) }, { label: 'Remove', onPress: onRemove }]}
      below={editing ? <View style={{ padding: inset ? 8 : 0 }}>{editor(() => setEditing(false))}</View> : undefined} />
  );
}
