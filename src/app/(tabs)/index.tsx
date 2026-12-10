import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  dailyBurn, dayGrade, dayStart, netVsBurn, kitchen, mealForTime, mealLabel, mealTotals, overallClock, todayClock, todayKey,
  type Days, type Meal, type Profile,
} from '@/core/clock';
import { useStore } from '@/data/store';
import { Button, Segmented } from '@/ui/Button';
import { FoodSearch } from '@/ui/FoodSearch';
import { LogList } from '@/ui/LogList';
import { MealTabs } from '@/ui/MealTabs';
import { C, F, fmt, hov, s, useThemeMode } from '@/ui/theme';

/** Re-renders `fps` times a second so the digits tick. Kept in a small component so the rest of the screen doesn't. */
function useNow(fps: number) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000 / fps);
    return () => clearInterval(t);
  }, [fps]);
  return now;
}

function Digits({ value, color }: { value: number; color: string }) {
  const neg = value < 0;
  const [i, d] = Math.abs(value).toFixed(2).split('.');
  return (
    <Text
      accessibilityLabel={`${neg ? 'minus ' : ''}${Number(i).toLocaleString('en-US')}`}
      adjustsFontSizeToFit
      numberOfLines={1}
      style={{ fontFamily: F.digits, color, fontSize: 76, lineHeight: 84, textAlign: 'center', fontVariant: ['tabular-nums'], textShadowColor: color, textShadowRadius: C.glowRadius }}>
      {neg ? '−' : ''}
      {Number(i).toLocaleString('en-US')}
      <Text style={{ fontSize: 38 }}>.{d}</Text>
    </Text>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: C.segBg, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 6, alignItems: 'center' }}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: F.digits, color: C.ink, fontSize: 19 }}>
        {value}
      </Text>
      <Text style={{ color: C.dim, fontSize: 13, textAlign: 'center' }}>{label}</Text>
    </View>
  );
}

/** "8pm", "8:30pm" */
function clockTime(d: Date) {
  const h = d.getHours();
  const m = d.getMinutes();
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`;
}
/** "2h 14m", "45m" */
function hm(ms: number) {
  const mins = Math.ceil(ms / 60000);
  const h = Math.floor(mins / 60);
  return h ? `${h}h ${mins % 60}m` : `${mins}m`;
}
/** When the next day starts (the reset), for messages. */
function dayStartAt(p: Profile, now: Date) {
  const next = dayStart(now, p.dayStartHour ?? 0);
  next.setDate(next.getDate() + 1);
  return next;
}

function Clock({ profile, days, mode }: { profile: Profile; days: Days; mode: 'today' | 'overall' }) {
  const now = useNow(20);
  if (mode === 'overall') {
    const o = overallClock(profile, days, now);
    const sameYear = o.goalDate.getFullYear() === now.getFullYear();
    const when = o.goalDate.toLocaleDateString('en-US', sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', year: 'numeric' });
    return (
      <>
        <Text style={[s.dim, { textAlign: 'center' }]}>calories to goal weight</Text>
        <Digits value={o.remaining} color={C.glow} />
        <Text style={[s.body, { textAlign: 'center', fontWeight: '600' }]}>
          {o.remaining <= 0
            ? 'Goal reached.'
            : `At ${o.paceFromScale ? 'your real pace' : 'your target pace'} of about ${fmt(o.pacePerDay)} a day, you reach ${profile.goalLb} lb around ${o.goalDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}.`}
        </Text>
        <View style={[s.row, { marginTop: 14 }]}>
          <Stat value={o.lbToGo.toFixed(1)} label="lb to go" />
          <Stat value={when} label="goal date" />
          <Stat value={`${(o.progress * 100).toFixed(1)}%`} label="of the way" />
        </View>
        <Bar frac={o.progress} color={C.glow} />
      </>
    );
  }
  const t = todayClock(profile, days[todayKey(profile, now)], now);
  const beyond = t.value <= 0;
  const room = t.roomToEat;
  const k = kitchen(profile, now);
  // Green: goal reached. Teal: still under your burn. Red: over it.
  const gradeColor = (v: number) => ({ goal: C.glow, deficit: C.teal, surplus: C.coral })[dayGrade(v, profile.deficitTarget)];
  const closed = !!k && !k.open;
  return (
    <>
      <Text style={[s.dim, { textAlign: 'center' }]}>today’s deficit countdown</Text>
      <Digits value={t.value} color={gradeColor(t.value)} />
      {(() => {
        // Where the day ends if nothing more is eaten: past the goal, still a deficit, or a surplus
        const endNet = netVsBurn(t.endIfDone, profile.deficitTarget);
        const by = profile.dayStartHour || closed ? `by ${clockTime(k?.nextStart ?? dayStartAt(profile, now))}` : 'tonight';
        const text = closed
          ? t.endIfDone <= 0
            ? `Kitchen closed. You’ll finish ${fmt(-t.endIfDone)} past your goal ${by}.`
            : endNet <= 0
              ? `Kitchen closed. You’ll finish with a ${fmt(-endNet)} deficit ${by}, ${fmt(t.endIfDone)} from your goal.`
              : `Kitchen closed. You’ll finish with a ${fmt(endNet)} surplus ${by}.`
          : room > 0
            ? `Eat ${fmt(room)} or less ${k ? `before ${clockTime(k.closeAt)}` : 'for the rest of today'} and you finish at zero or beyond.`
            : endNet <= 0
              ? `You’ll miss the goal by ${fmt(-room)}, but eating nothing more still ends the day with a ${fmt(-endNet)} deficit.`
              : `Even eating nothing more, you’d finish with a ${fmt(endNet)} surplus ${by}.`;
        const color = closed || room <= 0 ? gradeColor(t.endIfDone) : beyond ? C.glow : C.ink;
        return <Text style={[s.body, { textAlign: 'center', fontWeight: '600', color }]}>{text}</Text>;
      })()}
      {k && !closed && (
        <Text style={[s.dim, { textAlign: 'center', color: C.coral, marginTop: 4, fontVariant: ['tabular-nums'] }]}>
          Kitchen closes in {hm(k.msLeft)}
        </Text>
      )}
      <View style={[s.row, { marginTop: 14 }]}>
        <Stat value={closed ? 'closed' : room > 0 ? fmt(room) : '0'} label={closed ? 'kitchen' : 'you can still eat'} />
        <Stat value={fmt(profile.deficitTarget)} label="deficit target" />
        <Stat value={fmt(dailyBurn(profile))} label="daily burn" />
      </View>
      <Bar frac={t.frac} color={C.dim} />
    </>
  );
}

function Bar({ frac, color }: { frac: number; color: string }) {
  return (
    <View style={{ height: 6, borderRadius: 6, backgroundColor: C.track, marginTop: 14, overflow: 'hidden' }}>
      <View style={{ width: `${Math.min(100, frac * 100)}%`, height: '100%', backgroundColor: color, opacity: 0.7 }} />
    </View>
  );
}

function CustomRow({ placeholder, color, buttonLabel, onSubmit }: { placeholder: string; color: string; buttonLabel: string; onSubmit: (kcal: number, label: string) => void }) {
  const [label, setLabel] = useState('');
  const [kcal, setKcal] = useState('');
  const submit = () => {
    const n = Math.round(Number(kcal));
    if (n > 0 && n <= 10000) {
      onSubmit(n, label);
      setKcal('');
      setLabel('');
    }
  };
  return (
    <View style={[s.row, { marginTop: 10 }]}>
      <TextInput value={label} onChangeText={setLabel} placeholder={placeholder} placeholderTextColor={C.dim} style={s.input} onSubmitEditing={submit} />
      <TextInput value={kcal} onChangeText={setKcal} placeholder="kcal" placeholderTextColor={C.dim} keyboardType="number-pad" style={[s.input, { flexGrow: 0, flexShrink: 0, flexBasis: 84, width: 84 }]} onSubmitEditing={submit} />
      <Button label={buttonLabel} onPress={submit} tone="move" textStyle={{ color }} />
    </View>
  );
}

export default function ClockScreen() {
  useThemeMode(); // re-render on light/dark switch
  const { profile, days, mode, setMode, setWeight, addEntry, favorites, logFavorite, meals } = useStore();
  const [w, setW] = useState('');
  const [note, setNote] = useState('');
  const [meal, setMeal] = useState<Meal>(() => mealForTime(new Date()));
  const todayK = todayKey(profile);
  const today = days[todayK];

  if (!profile) {
    return (
      <SafeAreaView style={s.screen}>
        <ScrollView contentContainerStyle={s.scroll}>
          <Text style={s.h1}>Calorie Countdown</Text>
          <View style={[s.card, { marginTop: 16, gap: 10 }]}>
            <Text style={s.body}>Turn your goal weight into a live calorie countdown. Set up your stats to start the clock.</Text>
            <Button label="Set up my clock" primary onPress={() => router.navigate('/settings')} />
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const entries = today?.entries ?? [];
  const workoutFavs = favorites.filter((f) => f.kind === 'exercise');
  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <View style={[s.row, { justifyContent: 'space-between', marginBottom: 12 }]}>
          <Text style={s.h1}>Calorie Countdown</Text>
          <Text style={s.dim}>{new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</Text>
        </View>
        <View style={{ backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 22, padding: 16, gap: 6 }}>
          <Segmented value={mode} onChange={setMode} options={[{ value: 'today', label: 'Today' }, { value: 'overall', label: 'Overall goal' }]} />
          <Clock profile={profile} days={days} mode={mode} />
        </View>

        <View style={[s.row, { alignItems: 'baseline', marginTop: 24, marginBottom: 10 }]}>
          <Text style={[s.h2, { color: C.coral, marginTop: 0, marginBottom: 0 }]}>Eat</Text>
          <Text style={s.dim}>adds to the clock</Text>
        </View>
        <MealTabs value={meal} onChange={setMeal} totals={mealTotals(today)} />
        <View style={{ height: 8 }} />
        <FoodSearch meal={meal} />
        <LogList day={todayK} entries={entries} meal={meal} hint empty={`Nothing in ${mealLabel(meal, meals)} yet today. Search above to add food.`} />

        <View style={[s.row, { alignItems: 'baseline', marginTop: 24, marginBottom: 10 }]}>
          <Text style={[s.h2, { color: C.glow, marginTop: 0, marginBottom: 0 }]}>Move</Text>
          <Text style={s.dim}>burns it down</Text>
        </View>
        <CustomRow placeholder="Workout (optional)" color={C.glow} buttonLabel="Log" onSubmit={(k, l) => addEntry('exercise', k, l || 'Workout')} />
        {workoutFavs.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
            {workoutFavs.map((f) => (
              <Pressable key={f.id} onPress={() => logFavorite(f, 'snack')} accessibilityRole="button" accessibilityLabel={`Log ${f.label}, ${f.kcal} calories`}
                style={(st) => ({ borderWidth: 1, borderColor: hov(st) ? C.glow : C.line, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 })}>
                <Text style={{ color: C.ink, fontSize: 14 }} numberOfLines={1}>★ {f.label}</Text>
                <Text style={{ color: C.glow, fontSize: 13 }}>−{fmt(f.kcal)}</Text>
              </Pressable>
            ))}
          </View>
        )}
        <LogList day={todayK} entries={entries} show="exercise" />

        <Text style={s.h2}>Weigh in</Text>
        <View style={s.row}>
          <TextInput value={w} onChangeText={setW} placeholder="Today’s weight (lb)" placeholderTextColor={C.dim} keyboardType="decimal-pad" style={s.input} />
          <Button
            label="Save"
            onPress={() => {
              const n = Number(w);
              if (n > 50 && n < 1000) {
                setWeight(n);
                setW('');
                setNote(`Saved ${n} lb. Weigh in most mornings to build your trend.`);
              }
            }}
          />
        </View>
        {!!note && <Text style={[s.dim, { marginTop: 6 }]}>{note}</Text>}

        {today?.weightLb ? <Text style={[s.dim, { marginTop: 8 }]}>Weigh-in today: {today.weightLb} lb</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}
