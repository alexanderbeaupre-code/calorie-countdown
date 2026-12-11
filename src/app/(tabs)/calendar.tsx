import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  addDays, calibrateBurn, dailyBurn, endOfDayAssumed, dayGrade, netVsBurn, dayKey, todayKey, eaten, endOfDayLogged, endOfDayScale, exercised, hasFood, allMeals, mealTotals, parseKey,
  todayClock, trendWeights, type Days, type Profile,
} from '@/core/clock';
import { activePlan, planTargets } from '@/core/plan';
import { useStore } from '@/data/store';
import { Button, Segmented } from '@/ui/Button';
import { C, F, fmt, s, signed, useThemeMode } from '@/ui/theme';

type View_ = 'logged' | 'scale';

function finalValue(p: Profile, days: Days, trend: Record<string, number>, k: string, view: View_, todayK: string, now: Date) {
  if (k > todayK) return null;
  if (k === todayK) return todayClock(p, days[k], now).value;
  if (view === 'scale') {
    const v = endOfDayScale(p, trend, k);
    if (v != null) return v;
  }
  return endOfDayAssumed(p, days[k])?.value ?? null;
}

/** A finished day with nothing logged, counted as maintenance. */
const isAssumed = (days: Days, k: string, todayK: string) => k < todayK && !hasFood(days[k]) && !days[k]?.status;

const short = (v: number) => {
  const a = Math.abs(v);
  return `${v < 0 ? '−' : v > 0 ? '+' : ''}${a >= 1000 ? (a / 1000).toFixed(1) + 'k' : Math.round(a)}`;
};

function tone(v: number | null, target: number) {
  if (v == null) return { bg: C.field, line: C.line, fg: C.dim };
  const g = dayGrade(v, target);
  if (g === 'goal') return { bg: C.hitBg, line: C.hitLine, fg: C.glow };
  if (g === 'partial') return { bg: C.shortBg, line: C.shortLine, fg: C.teal };
  return { bg: C.missBg, line: C.missLine, fg: C.coral };
}

export default function CalendarScreen() {
  useThemeMode(); // re-render on light/dark switch
  const { profile, days, applyBurn, meals, setDayStatus } = useStore();
  const now = new Date();
  const todayK = todayKey(profile, now);
  const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [view, setView] = useState<View_>('logged');
  const [sel, setSel] = useState(todayK);
  const trend = useMemo(() => trendWeights(days), [days]);
  const cal = useMemo(() => calibrateBurn(days, todayK), [days, todayK]);

  if (!profile) {
    return (
      <SafeAreaView style={s.screen}>
        <ScrollView contentContainerStyle={s.scroll}>
          <Text style={s.h1}>Calendar</Text>
          <Text style={[s.dim, { marginTop: 8 }]}>Set up your stats in Settings first.</Text>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const y = month.getFullYear();
  const m = month.getMonth();
  const lead = new Date(y, m, 1).getDay();
  const count = new Date(y, m + 1, 0).getDate();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => dayKey(new Date(y, m, i + 1)))];
  while (cells.length % 7) cells.push(null);

  const plans = planTargets(profile, days, todayK, now);
  const pOn = plans.profileOn; // the deficit target in force each day (cut targets adjust daily; maintenance is 0)

  // Week summary (last 7 finished days)
  let loggedDef = 0, loggedN = 0, hits = 0, scaleDef = 0, scaleN = 0;
  for (let i = 1; i <= 7; i++) {
    const k = addDays(todayK, -i);
    const pk = pOn(k);
    const lv = endOfDayLogged(pk, days[k]);
    if (lv != null) { loggedDef += pk.deficitTarget - lv; loggedN++; if (lv <= 0) hits++; }
    const sv = endOfDayScale(pk, trend, k);
    if (sv != null) { scaleDef += pk.deficitTarget - sv; scaleN++; }
  }

  // Selected day detail
  const d = days[sel];
  const isToday = sel === todayK;
  const pSel = pOn(sel);
  const lv = isToday ? todayClock(pSel, d, now).value : endOfDayLogged(pSel, d);
  const sv = isToday ? null : endOfDayScale(pSel, trend, sel);
  const rows: [string, string][] = [
    [
      activePlan(profile, sel) === 'cut' ? 'Cut target that day' : activePlan(profile, sel) === 'bulk' ? 'Surplus target that day' : 'Deficit target',
      pSel.deficitTarget ? fmt(Math.abs(pSel.deficitTarget)) : 'maintain',
    ],
    ['Burn estimate', fmt(dailyBurn(profile))],
    ...(hasFood(d)
      ? (allMeals(meals).map((m) => [m.label, mealTotals(d)[m.value] ?? 0]).filter(([, v]) => (v as number) > 0).map(([l, v]) => [l as string, fmt(v as number)]) as [string, string][])
      : []),
    ['Eaten', hasFood(d) ? fmt(eaten(d)) : 'not logged'],
    ['Exercise', fmt(exercised(d))],
  ];
  const tgt = pSel.deficitTarget;
  const describe = (v: number) => {
    const n = netVsBurn(v, tgt);
    const vsGoal = tgt > 0 ? (v <= 0 ? `${fmt(-v)} past goal` : `${fmt(v)} from goal`) : tgt < 0 ? (v >= 0 ? `${fmt(v)} past goal` : `${fmt(-v)} short of goal`) : '';
    return `${n <= 0 ? `${fmt(-n)} deficit` : `${fmt(n)} surplus`}${vsGoal ? ` · ${vsGoal}` : ''}`;
  };
  if (lv != null) rows.push([isToday ? 'So far today' : 'As logged', describe(lv)]);
  if (sv != null) rows.push(['Scale-adjusted', describe(sv)]);
  if (d?.weightLb) rows.push(['Weigh-in', `${d.weightLb} lb`]);
  if (trend[sel] != null) rows.push(['Trend weight', `${trend[sel].toFixed(1)} lb`]);
  let note = '';
  if (lv != null && sv != null) {
    const g = sv - lv;
    note = Math.abs(g) < 150 ? 'The scale agrees with what you logged.' : g > 0 ? `The scale says this day went ${fmt(g)} worse than logged. Some food may have been missed, or your burn is lower than estimated.` : `The scale says this day went ${fmt(-g)} better than logged.`;
  } else if (!isToday && sel < todayK && !hasFood(d))
    note = d?.status === 'fast' ? 'Marked as a fast: nothing eaten, so the whole day’s burn counts.' : d?.status === 'skip' ? 'Left out: this day isn’t counted.' : 'Nothing logged, so this day counts as maintenance. Mark it below if that’s not right.';

  // For a day with no food: maintenance (the default guess), a fast, or left out
  const dayChoice = sel <= todayK && !hasFood(d) ? (
    <View style={{ marginTop: 10, gap: 6 }}>
      <Text style={s.dim}>{isToday ? 'Nothing eaten yet today' : 'No food logged'}. Count it as:</Text>
      <Segmented
        value={d?.status ?? 'maint'}
        onChange={(v) => setDayStatus(sel, v === 'maint' ? null : v)}
        options={[{ value: 'maint', label: 'Maintenance' }, { value: 'fast', label: 'Fasted' }, { value: 'skip', label: 'Don’t count' }]}
      />
    </View>
  ) : null;

  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <ScrollView contentContainerStyle={s.scroll}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={s.h1}>{month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</Text>
          <View style={s.row}>
            <Button label="‹" accessibilityLabel="Previous month" onPress={() => setMonth(new Date(y, m - 1, 1))} style={{ width: 44, paddingHorizontal: 0 }} />
            <Button label="›" accessibilityLabel="Next month" onPress={() => setMonth(new Date(y, m + 1, 1))} style={{ width: 44, paddingHorizontal: 0 }} />
          </View>
        </View>
        <View style={{ marginVertical: 12 }}>
          <Segmented value={view} onChange={setView} options={[{ value: 'logged', label: 'As logged' }, { value: 'scale', label: 'Scale-adjusted' }]} />
        </View>

        <View style={{ flexDirection: 'row' }}>
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((x, i) => (
            <Text key={i} style={{ flex: 1, textAlign: 'center', color: C.dim, fontSize: 12 }}>{x}</Text>
          ))}
        </View>
        {Array.from({ length: cells.length / 7 }, (_, r) => (
          <View key={r} style={{ flexDirection: 'row', gap: 4, marginTop: 4 }}>
            {cells.slice(r * 7, r * 7 + 7).map((k, i) => {
              if (!k) return <View key={i} style={{ flex: 1 }} />;
              const pk = pOn(k);
              const v = finalValue(pk, days, trend, k, view, todayK, now);
              const guess = view === 'logged' && isAssumed(days, k, todayK);
              const t = guess ? { bg: C.field, line: C.line, fg: C.dim } : tone(v, pk.deficitTarget);
              const fast = days[k]?.status === 'fast';
              const net = v != null ? netVsBurn(v, pk.deficitTarget) : null;
              const cutDay = ['cut', 'bulk'].includes(activePlan(profile, k)) && k <= todayK;
              const on = k === sel;
              return (
                <Pressable
                  key={k}
                  accessibilityLabel={`${parseKey(k).toDateString()}${net != null && v != null ? `, ${net <= 0 ? `deficit ${fmt(-net)}` : `surplus ${fmt(net)}`}, ${v <= 0 ? `${fmt(-v)} past goal` : `${fmt(v)} from goal`}` : ''}`}
                  onPress={() => setSel(k)}
                  style={{ flex: 1, aspectRatio: 0.95, borderRadius: 10, borderWidth: on || k === todayK ? 2 : 1, borderColor: on ? C.ink : k === todayK ? C.glow : t.line, backgroundColor: t.bg, padding: 3, justifyContent: 'space-between', alignItems: 'center', opacity: (v == null || guess) && k <= todayK ? 0.6 : 1 }}>
                  {cutDay && <View style={{ position: 'absolute', top: 2, right: 6, width: 14, height: 3, borderRadius: 2, backgroundColor: C.glow, opacity: 0.8 }} />}
                  <Text style={{ color: C.dim, fontSize: 11, alignSelf: 'flex-start' }}>{parseKey(k).getDate()}</Text>
                  <View style={{ alignItems: 'center' }}>
                    <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: F.digits, color: t.fg, fontSize: 13 }}>{net != null ? short(net) : ''}</Text>
                    <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: C.dim, fontSize: 10, fontVariant: ['tabular-nums'] }}>{guess ? 'maint.' : fast ? 'fast' : v != null && pk.deficitTarget ? short(v) : ''}</Text>
                  </View>
                  <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: days[k]?.weightLb ? C.ink : 'transparent' }} />
                </Pressable>
              );
            })}
          </View>
        ))}
        <Text style={[s.dim, { marginTop: 10 }]}>
          {view === 'scale'
            ? 'Scale-adjusted: each finished day uses the deficit your trend weight says really happened. Days without enough weigh-ins fall back to what you logged.'
            : `Top number: your real deficit (−) or surplus (+) against your burn. Small number: distance from your goal. Green hit the goal, teal was still a deficit, red was a surplus. A dot marks a weigh-in${profile.plan === 'cut' || profile.plan === 'bulk' ? `; a short bar marks days in your ${profile.plan}` : ''}.`}
        </Text>

        <View style={[s.card, { marginTop: 12 }]}>
          <Text style={{ fontFamily: F.digits, color: C.ink, fontSize: 18 }}>{parseKey(sel).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}</Text>
          {sel > todayK ? (
            <Text style={s.dim}>Not here yet.</Text>
          ) : !d || (!d.entries.length && !d.weightLb) ? (
            <>
              <Text style={s.dim}>{note || 'Nothing logged this day.'}</Text>
              {dayChoice}
            </>
          ) : (
            <>
              {rows.map(([a, b]) => (
                <View key={a} style={[s.row, { justifyContent: 'space-between', paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: C.line }]}>
                  <Text style={s.body}>{a}</Text>
                  <Text style={[s.body, { fontVariant: ['tabular-nums'] }]}>{b}</Text>
                </View>
              ))}
              {!!note && <Text style={[s.dim, { marginTop: 8 }]}>{note}</Text>}
              {dayChoice}
            </>
          )}
        </View>

        <View style={[s.row, { marginTop: 12, flexWrap: 'wrap' }]}>
          <Summary value={`${hits} of ${loggedN}`} label="logged days hit zero this week" />
          <Summary value={loggedN ? (loggedDef >= 0 ? fmt(loggedDef) : `${fmt(-loggedDef)} over`) : '—'} label="deficit logged, last 7 days" />
          {scaleN > 0 && <Summary value={fmt(scaleDef)} label={`deficit the scale saw, last ${scaleN} days`} />}
          {scaleN > 0 && <Summary value={`${(scaleDef / 3500).toFixed(1)} lb`} label="trend change" />}
        </View>

        <Text style={s.h2}>Scale check</Text>
        <View style={[s.card, { borderColor: C.hitLine, gap: 8 }]}>
          {cal ? (
            <>
              <Text style={s.body}>
                Over the last {cal.days} days your trend weight dropped {cal.lostLb.toFixed(1)} lb. Given what you logged, your real burn looks like{' '}
                <Text style={{ fontWeight: '700' }}>{fmt(cal.realBurn)}</Text> a day, versus the {fmt(dailyBurn(profile))} you’re using now.
              </Text>
              {Math.abs(cal.realBurn - dailyBurn(profile)) >= 50 ? (
                <Button label={`Use ${fmt(cal.realBurn)} as my daily burn`} primary onPress={() => applyBurn(cal.realBurn)} />
              ) : (
                <Text style={s.dim}>Your estimate is right on. No change needed.</Text>
              )}
            </>
          ) : (
            <Text style={s.body}>Weigh in most mornings and log food for about two weeks, and this will calibrate your real daily burn from the scale.</Text>
          )}
          {profile.burnOverride != null && <Button label="Go back to the formula estimate" onPress={() => applyBurn(null)} />}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Summary({ value, label }: { value: string; label: string }) {
  return (
    <View style={[s.card, { flexBasis: '48%', flexGrow: 1, padding: 12 }]}>
      <Text style={{ fontFamily: F.digits, color: C.ink, fontSize: 20 }}>{value}</Text>
      <Text style={s.dim}>{label}</Text>
    </View>
  );
}
