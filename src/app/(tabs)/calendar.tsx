import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  dailyBurn, endOfDayAssumed, dayGrade, netVsBurn, dayKey, todayKey, eaten, endOfDayLogged, exercised, hasFood, allMeals, mealTotals, parseKey,
  todayClock, trendWeights, type Days, type Profile,
} from '@/core/clock';
import { activePlan, planTargets } from '@/core/plan';
import { bioDef, formatReading } from '@/core/biometrics';
import { formatNote, noteDef } from '@/core/notes';
import { useStore } from '@/data/store';
import { Button, Segmented } from '@/ui/Button';
import { Notice } from '@/ui/Notice';
import { WentWild } from '@/ui/WentWild';
import { WILD, WILD_LABEL } from '@/core/wild';
import { C, F, fmt, s, signed, useThemeMode } from '@/ui/theme';

function finalValue(p: Profile, days: Days, k: string, todayK: string, now: Date) {
  if (k > todayK) return null;
  if (k === todayK) return todayClock(p, days[k], now).value;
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
  const { profile, rawProfile, days, burn, meals, setDayStatus } = useStore();
  const [wild, setWild] = useState(false);
  const [wildMsg, setWildMsg] = useState('');
  const now = new Date();
  const todayK = todayKey(profile, now);
  const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [sel, setSel] = useState(todayK);
  const trend = useMemo(() => trendWeights(days), [days]);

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
  // the deficit target in force each day (cut targets adjust daily; maintenance is 0), against that day's burn
  const pOn = (k: string): Profile => {
    const pk = plans.profileOn(k);
    return burn ? { ...pk, burnOverride: burn.on(k) } : pk;
  };

  // Selected day detail
  const d = days[sel];
  const isToday = sel === todayK;
  const pSel = pOn(sel);
  const lv = isToday ? todayClock(pSel, d, now).value : endOfDayLogged(pSel, d);
  // [label, value, value colour]; a null row is a thin gap between groups
  type Row = [string, string, string] | null;
  const rows: Row[] = [
    [
      activePlan(profile, sel) === 'cut' ? 'Cut target that day' : activePlan(profile, sel) === 'bulk' ? 'Surplus target that day' : 'Deficit target',
      pSel.deficitTarget ? fmt(Math.abs(pSel.deficitTarget)) : 'maintain', C.ink,
    ],
    [isToday ? 'Burn' : 'Burn that day', fmt(dailyBurn(pSel)), C.ink],
    null,
    ...(hasFood(d)
      ? [...allMeals(meals), { value: WILD, label: WILD_LABEL }]
          .map((m) => [m.label, mealTotals(d)[m.value] ?? 0] as const)
          .filter(([, v]) => v > 0)
          .map(([l, v]): Row => [l, `+${fmt(v)}`, C.coral])
      : []),
    ['Eaten', hasFood(d) ? `+${fmt(eaten(d))}` : 'not logged', hasFood(d) ? C.coral : C.dim],
    ['Exercise', exercised(d) ? `−${fmt(exercised(d))}` : '0', C.glow],
  ];
  const tgt = pSel.deficitTarget;
  const describe = (v: number) => {
    const n = netVsBurn(v, tgt);
    const vsGoal = tgt > 0 ? (v <= 0 ? `${fmt(-v)} past goal` : `${fmt(v)} from goal`) : tgt < 0 ? (v >= 0 ? `${fmt(v)} past goal` : `${fmt(-v)} short of goal`) : '';
    return `${n <= 0 ? `${fmt(-n)} deficit` : `${fmt(n)} surplus`}${vsGoal ? ` · ${vsGoal}` : ''}`;
  };
  if (lv != null) rows.push([isToday ? 'So far today' : 'As logged', describe(lv), tone(lv, tgt).fg]);
  const body: Row[] = [];
  if (d?.weightLb) body.push(['Weight', `${d.weightLb} lb`, C.blue]);
  for (const r of [...(d?.bio ?? [])].sort((x, y) => x.at - y.at)) body.push([bioDef(r.kind).label, formatReading(r), C.blue]);
  if (burn?.unlocked && trend[sel] != null) body.push(['Trend weight', `${trend[sel].toFixed(1)} lb`, C.blue]);
  if (body.length) rows.push(null, ...body);
  const notesRows: Row[] = [...(d?.notes ?? [])].sort((x, y) => x.at - y.at).map((n) => [noteDef(n.kind).label, formatNote(n), C.yellow]);
  if (notesRows.length) rows.push(null, ...notesRows);
  let note = '';
  if (!isToday && sel < todayK && !hasFood(d))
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
        <View style={{ height: 12 }} />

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
              const v = finalValue(pk, days, k, todayK, now);
              const guess = isAssumed(days, k, todayK);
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
          {`Top number: your deficit (−) or surplus (+) against that day’s burn. Small number: distance from your goal. Green hit the goal, teal was still a deficit, red was a surplus. A dot marks a weigh-in${profile.plan === 'cut' || profile.plan === 'bulk' ? `; a short bar marks days in your ${profile.plan}` : ''}.`}
        </Text>

        <View style={[s.card, { marginTop: 12 }]}>
          <Text style={{ fontFamily: F.digits, color: C.ink, fontSize: 18 }}>{parseKey(sel).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}</Text>
          {sel > todayK ? (
            <Text style={s.dim}>Not here yet.</Text>
          ) : !d || (!d.entries.length && !d.weightLb && !d.bio?.length && !d.notes?.length) ? (
            <>
              <Text style={s.dim}>{note || 'Nothing logged this day.'}</Text>
              {dayChoice}
            </>
          ) : (
            <>
              {rows.map((row, i) => row == null ? <View key={`gap${i}`} style={{ height: 10 }} /> : (
                <View key={`${row[0]}${i}`} style={[s.row, { justifyContent: 'space-between', paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: C.line }]}>
                  <Text style={s.body}>{row[0]}</Text>
                  <Text style={[s.body, { color: row[2], fontVariant: ['tabular-nums'], flexShrink: 1, textAlign: 'right', marginLeft: 12 }]}>{row[1]}</Text>
                </View>
              ))}
              {!!note && <Text style={[s.dim, { marginTop: 8 }]}>{note}</Text>}
              {dayChoice}
            </>
          )}
          {sel <= todayK && (
            <View style={{ marginTop: 10 }}>
              <Button label="Open in Report" primary onPress={() => router.navigate({ pathname: '/report', params: { day: sel, t: String(Date.now()) } })}
                accessibilityLabel={`Open ${sel} in Report`} />
            </View>
          )}
          {sel <= todayK && rawProfile?.wentWild !== false && (
            <View style={{ marginTop: 10 }}>
              <Button label={wild ? 'Close' : 'Went wild'} tone="food" onPress={() => setWild(!wild)} accessibilityLabel={wild ? 'Close Went wild' : 'Went wild: estimate a day you couldn’t track'} />
              {wild && <WentWild key={sel} day={sel} onDone={(m) => { setWild(false); setWildMsg(m); }} />}
              <Notice text={wildMsg} color={C.coral} onClear={() => setWildMsg('')} />
            </View>
          )}
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}
