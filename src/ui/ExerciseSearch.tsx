import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { todayKey } from '@/core/clock';
import { DEFAULT_EXERCISE_PILLS, EXERCISES, exerciseKcal, exerciseOf, searchExercises, type Exercise } from '@/core/exercises';
import { useStore } from '@/data/store';

import { Button } from './Button';
import { PillTabs } from './PillTabs';
import { C, fmt, hov, s } from './theme';

/** Pick intensity and minutes (or type calories) for an exercise, like the food picker. */
function ExercisePicker({ ex, custom, day, onDone }: { ex: Exercise | null; custom?: string; day?: string; onDone: (label: string) => void }) {
  const { addEntry, profile } = useStore();
  const [li, setLi] = useState(0);
  const [mins, setMins] = useState('30');
  const [kcalText, setKcalText] = useState('');
  const m = Number(mins);
  const k = Number(kcalText);
  const byKcal = kcalText.trim() !== '' && k > 0 && k <= 10000;
  const level = ex?.levels[Math.min(li, (ex?.levels.length ?? 1) - 1)];
  const est = ex && level && m > 0 && m <= 1440 ? exerciseKcal(level.met, m, profile?.weightLb ?? 170) : 0;
  const kcal = byKcal ? Math.round(k) : est;
  const label = ex
    ? [ex.name, ex.levels.length > 1 ? level?.label : null, m > 0 ? `${Math.round(m)} min` : null].filter(Boolean).join(', ')
    : (custom || 'Workout');
  const chip = (on: boolean) => ({ paddingHorizontal: 10, minHeight: 36, justifyContent: 'center' as const, borderRadius: 10, borderWidth: 1, borderColor: on ? C.glow : C.line, backgroundColor: on ? C.glowSoft : 'transparent' });
  return (
    <View style={{ backgroundColor: C.field, borderRadius: 12, padding: 10, gap: 8, marginTop: 6 }}>
      {ex && ex.levels.length > 1 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, opacity: byKcal ? 0.4 : 1 }}>
          {ex.levels.map((l, i) => (
            <Pressable key={l.label} onPress={() => { setLi(i); setKcalText(''); }} accessibilityRole="button" accessibilityState={{ selected: !byKcal && i === li }} style={chip(!byKcal && i === li)}>
              <Text style={{ color: !byKcal && i === li ? C.glow : C.ink, fontSize: 14 }}>{l.label}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {ex && (
        <View style={[s.row, { opacity: byKcal ? 0.4 : 1 }]}>
          <Text style={s.dim}>Minutes</Text>
          <TextInput value={mins} onChangeText={(t) => { setMins(t); setKcalText(''); }} selectTextOnFocus keyboardType="number-pad" accessibilityLabel="Minutes"
            style={[s.input, { flexGrow: 0, flexShrink: 0, flexBasis: 80, width: 80 }]} />
        </View>
      )}
      <View style={s.row}>
        <Text style={s.dim}>{ex ? 'or' : 'Calories'}</Text>
        <TextInput value={kcalText} onChangeText={setKcalText} placeholder="kcal" placeholderTextColor={C.dim} keyboardType="number-pad" accessibilityLabel="Calories burned"
          style={[s.input, { flexGrow: 0, flexShrink: 0, flexBasis: 110, width: 110, borderColor: byKcal ? C.glow : C.line }]} />
        <Text style={s.dim}>kcal</Text>
      </View>
      {ex && !byKcal && <Text style={[s.dim, { fontSize: 12 }]}>Estimated for your weight, on top of your resting burn.</Text>}
      <Button label={`Log ${fmt(kcal)} kcal`} primary tone="move" disabled={!(kcal > 0)}
        onPress={() => { addEntry('exercise', kcal, label.slice(0, 120), undefined, undefined, day); onDone(label); }} />
    </View>
  );
}

/** Move: favorite pills (Walk, Run, Cycle, plus any you add), search, and ★ Saved workouts. */
export function ExerciseSearch({ day }: { day?: string }) {
  const { days, profile, rawProfile, favorites, logFavorite, setPrefs } = useStore();
  const [adding, setAdding] = useState(false);
  const [aq, setAq] = useState('');
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [added, setAdded] = useState('');
  const k = day ?? todayKey(profile);
  const mine = (rawProfile?.movePills ?? []).filter((x) => EXERCISES.some((e) => e.key === x) && !DEFAULT_EXERCISE_PILLS.includes(x));
  const pillKeys = [...DEFAULT_EXERCISE_PILLS, ...mine];
  const addPill = (key: string) => { if (!pillKeys.includes(key)) setPrefs({ movePills: [...mine, key] }); setPick(key); setAdding(false); setAq(''); };
  const addResults = adding ? (aq.trim() ? searchExercises(aq.trim()) : EXERCISES).filter((e) => !pillKeys.includes(e.key)).slice(0, 12) : [];
  const onDay = days[k]?.entries.filter((e) => e.kind === 'exercise') ?? [];
  const pills = pillKeys.map((key) => {
    const ex = EXERCISES.find((e) => e.key === key)!;
    const total = onDay.filter((e) => exerciseOf(e.label)?.key === key).reduce((a, e) => a + e.kcal, 0);
    return { key, label: ex.name, sub: total ? `−${fmt(total)}` : '—' };
  });
  const results = q.trim().length >= 1 ? searchExercises(q.trim()) : [];
  const done = (label: string) => { setOpen(null); setPick(null); setQ(''); setAdded(`Logged ${label}.`); };
  const workouts = favorites.filter((f) => f.kind === 'exercise');
  const pickEx = pick ? EXERCISES.find((e) => e.key === pick) ?? null : null;

  return (
    <View style={{ gap: 8 }}>
      <PillTabs pills={pills} value={pick} onChange={(key) => { setPick(pick === key ? null : key); setOpen(null); setQ(''); setAdded(''); setAdding(false); }} color={C.glow} soft={C.glowSoft}
        onAdd={() => { setAdding(!adding); setPick(null); }} adding={adding} />
      {adding && (
        <View style={{ gap: 6, backgroundColor: C.field, borderRadius: 12, padding: 10 }}>
          <TextInput value={aq} onChangeText={setAq} placeholder="Add a favorite (e.g. swim)" placeholderTextColor={C.dim} style={[s.input, { flex: 0 }]} autoFocus accessibilityLabel="Find an exercise to add" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {addResults.map((e) => (
              <Pressable key={e.key} onPress={() => addPill(e.key)} accessibilityRole="button" accessibilityLabel={`Add ${e.name} to favorites`}
                style={(st) => ({ borderWidth: 1, borderColor: hov(st) ? C.glow : C.line, borderRadius: 10, paddingHorizontal: 10, minHeight: 36, justifyContent: 'center' })}>
                <Text style={{ color: C.ink, fontSize: 14 }}>+ {e.name}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
      {pick && mine.includes(pick) && (
        <Pressable onPress={() => { setPrefs({ movePills: mine.filter((x) => x !== pick) }); setPick(null); }} accessibilityRole="button" style={{ alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' }}>
          <Text style={s.dim}>Remove “{pickEx?.name}” from favorites</Text>
        </Pressable>
      )}
      {pickEx && <ExercisePicker key={pickEx.key} ex={pickEx} day={day} onDone={done} />}
      <View style={s.row}>
        <TextInput value={q} onChangeText={(v) => { setQ(v); setAdded(''); setPick(null); setSaved(false); }} placeholder="Search exercises (e.g. swim)" placeholderTextColor={C.dim}
          style={s.input} autoCorrect={false} returnKeyType="search" accessibilityLabel="Search exercises" />
        <Button label="★ Saved" onPress={() => { setSaved(!saved); setQ(''); setOpen(null); setPick(null); }} tone="move"
          style={saved ? { borderColor: C.glow, backgroundColor: C.glowSoft } : undefined} textStyle={{ color: saved ? C.glow : C.ink }} />
      </View>
      {!!added && !q && <Text style={[s.dim, { color: C.glow }]}>{added}</Text>}
      {saved && !q && (
        <View style={{ gap: 6, backgroundColor: C.field, borderRadius: 12, padding: 10 }}>
          {!workouts.length && <Text style={s.dim}>No saved workouts yet. Swipe a logged workout left (or click ⋯) to favorite it.</Text>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {workouts.map((f) => (
              <Pressable key={f.id} onPress={() => { logFavorite(f, 'snack', day); setAdded(`Logged ${f.label}.`); }} accessibilityRole="button" accessibilityLabel={`Log ${f.label}, ${f.kcal} calories`}
                style={(st) => ({ borderWidth: 1, borderColor: hov(st) ? C.glow : C.line, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 })}>
                <Text style={{ color: C.ink, fontSize: 14 }} numberOfLines={1}>★ {f.label}</Text>
                <Text style={{ color: C.glow, fontSize: 13 }}>−{fmt(f.kcal)}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
      {results.map((ex) => (
        <View key={ex.key} style={{ borderBottomWidth: 1, borderBottomColor: C.line, paddingVertical: 8 }}>
          <Pressable onPress={() => setOpen(open === ex.key ? null : ex.key)} accessibilityRole="button"
            style={(st) => ({ flexDirection: 'row', gap: 10, alignItems: 'center', borderRadius: 8, backgroundColor: hov(st) ? C.glowSoft : 'transparent' })}>
            <View style={{ flex: 1 }}>
              <Text style={s.body}>{ex.name}</Text>
              <Text style={s.dim} numberOfLines={1}>about {fmt(exerciseKcal(ex.levels[0].met, 30, profile?.weightLb ?? 170))} kcal per 30 min{ex.levels.length > 1 ? ` (${ex.levels[0].label.toLowerCase()})` : ''}</Text>
            </View>
            <Text style={{ color: C.glow, fontSize: 22 }}>{open === ex.key ? '−' : '+'}</Text>
          </Pressable>
          {open === ex.key && <ExercisePicker ex={ex} day={day} onDone={done} />}
        </View>
      ))}
      {q.trim().length >= 2 && (
        <View style={{ borderBottomWidth: 1, borderBottomColor: C.line, paddingVertical: 8 }}>
          <Pressable onPress={() => setOpen(open === '__custom' ? null : '__custom')} accessibilityRole="button"
            style={(st) => ({ flexDirection: 'row', gap: 10, alignItems: 'center', borderRadius: 8, backgroundColor: hov(st) ? C.glowSoft : 'transparent' })}>
            <View style={{ flex: 1 }}>
              <Text style={s.body} numberOfLines={1}>“{q.trim()}”</Text>
              <Text style={s.dim}>Log it with your own calories</Text>
            </View>
            <Text style={{ color: C.glow, fontSize: 22 }}>{open === '__custom' ? '−' : '+'}</Text>
          </Pressable>
          {open === '__custom' && <ExercisePicker ex={null} custom={q.trim()} day={day} onDone={done} />}
        </View>
      )}
    </View>
  );
}
