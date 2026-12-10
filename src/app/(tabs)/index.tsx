import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  dailyBurn, dayKey, MEALS, mealForTime, mealLabel, mealOf, overallClock, todayClock,
  type Days, type Entry, type Meal, type Profile,
} from '@/core/clock';
import { useStore } from '@/data/store';
import { Button, Segmented } from '@/ui/Button';
import { FoodSearch } from '@/ui/FoodSearch';
import { C, F, fmt, s } from '@/ui/theme';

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
      style={{ fontFamily: F.digits, color, fontSize: 76, lineHeight: 84, textAlign: 'center', fontVariant: ['tabular-nums'], textShadowColor: color, textShadowRadius: 16 }}>
      {neg ? '−' : ''}
      {Number(i).toLocaleString('en-US')}
      <Text style={{ fontSize: 38 }}>.{d}</Text>
    </Text>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.25)', borderRadius: 12, paddingVertical: 10, paddingHorizontal: 6, alignItems: 'center' }}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: F.digits, color: C.ink, fontSize: 19 }}>
        {value}
      </Text>
      <Text style={{ color: C.dim, fontSize: 13, textAlign: 'center' }}>{label}</Text>
    </View>
  );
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
  const t = todayClock(profile, days[dayKey(now)], now);
  const beyond = t.value <= 0;
  const room = t.roomToEat;
  return (
    <>
      <Text style={[s.dim, { textAlign: 'center' }]}>today’s deficit countdown</Text>
      <Digits value={t.value} color={beyond ? C.gold : C.glow} />
      <Text style={[s.body, { textAlign: 'center', fontWeight: '600', color: room > 0 ? (beyond ? C.gold : C.ink) : C.coral }]}>
        {room > 0
          ? `Eat ${fmt(room)} or less for the rest of today and you finish at zero or beyond.`
          : `Even eating nothing more, you’d finish ${fmt(-room)} short of zero tonight.`}
      </Text>
      <View style={[s.row, { marginTop: 14 }]}>
        <Stat value={room > 0 ? fmt(room) : '0'} label="you can still eat" />
        <Stat value={fmt(profile.deficitTarget)} label="deficit target" />
        <Stat value={fmt(dailyBurn(profile))} label="daily burn" />
      </View>
      <Bar frac={t.frac} color={C.dim} />
    </>
  );
}

function Bar({ frac, color }: { frac: number; color: string }) {
  return (
    <View style={{ height: 6, borderRadius: 6, backgroundColor: '#05100A', marginTop: 14, overflow: 'hidden' }}>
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
      <Button label={buttonLabel} onPress={submit} textStyle={{ color }} />
    </View>
  );
}

function LogGroup({ title, sign, total, items }: { title: string; sign: string; total: number; items: Entry[] }) {
  return (
    <View style={{ marginTop: 12 }}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Text style={[s.dim, { fontWeight: '700', color: C.ink }]}>{title}</Text>
        <Text style={[s.dim, { fontVariant: ['tabular-nums'] }]}>{sign}{fmt(total)}</Text>
      </View>
      {items.map((e) => (
        <View key={e.id} style={[s.row, { justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line }]}>
          <View style={{ flex: 1 }}>
            <Text style={s.body} numberOfLines={2}>{e.label || (e.kind === 'food' ? 'Food' : 'Workout')}</Text>
            <Text style={s.dim}>{new Date(e.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</Text>
          </View>
          <Text style={{ color: e.kind === 'food' ? C.coral : C.glow, fontSize: 16, fontVariant: ['tabular-nums'] }}>
            {sign}{fmt(e.kcal)}
          </Text>
        </View>
      ))}
    </View>
  );
}

export default function ClockScreen() {
  const { profile, days, mode, setMode, setWeight, undoLast, addEntry } = useStore();
  const [w, setW] = useState('');
  const [note, setNote] = useState('');
  const [meal, setMeal] = useState<Meal>(() => mealForTime(new Date()));
  const todayK = dayKey(new Date());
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

  const items = [...(today?.entries ?? [])].sort((a, b) => b.at - a.at);
  const groups = [
    ...MEALS.map((m) => ({ key: m.value, title: m.label, sign: '+', items: items.filter((e) => e.kind === 'food' && mealOf(e) === m.value) })),
    { key: 'exercise', title: 'Exercise', sign: '−', items: items.filter((e) => e.kind === 'exercise') },
  ]
    .filter((g) => g.items.length)
    .map((g) => ({ ...g, total: g.items.reduce((a, e) => a + e.kcal, 0) }));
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

        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={s.h2}>Eat (adds to the clock)</Text>
          {items.length > 0 && <Button label="Undo last" onPress={undoLast} style={{ minHeight: 36, marginTop: 14 }} />}
        </View>
        <View style={[s.row, { marginBottom: 8, flexWrap: 'wrap' }]}>
          <Text style={s.dim}>Adding to</Text>
          <Segmented value={meal} onChange={setMeal} options={MEALS} />
        </View>
        <FoodSearch meal={meal} />
        <CustomRow placeholder="What (optional)" color={C.coral} buttonLabel="Add" onSubmit={(k, l) => addEntry('food', k, l || mealLabel(meal), meal)} />
        {groups.filter((g) => g.key !== 'exercise').map((g) => <LogGroup key={g.key} title={g.title} sign={g.sign} total={g.total} items={g.items} />)}

        <Text style={s.h2}>Move (burns it down)</Text>
        <CustomRow placeholder="Workout (optional)" color={C.glow} buttonLabel="Log" onSubmit={(k, l) => addEntry('exercise', k, l || 'Workout')} />
        {groups.filter((g) => g.key === 'exercise').map((g) => <LogGroup key={g.key} title={g.title} sign={g.sign} total={g.total} items={g.items} />)}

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
