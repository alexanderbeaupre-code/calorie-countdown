import { fastingNow, fastLabel } from '@/core/fasting';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  addDays, dailyBurn, dayGrade, dayStart, eaten, endOfDayLogged, exercised, hasFood, kitchen, mealForTime, mealLabel, mealOf, mealTotals, netVsBurn,
  overallClock, parseKey, todayClock, todayKey, trendWeights, type DayLog, type Days, type Meal, type Profile,
} from '@/core/clock';
import { activePlan, planTargets, type PhaseProgress } from '@/core/plan';
import { mealClock, mealPlanOf, planMealAt } from '@/core/mealplan';
import type { BurnModel } from '@/core/burn';
import type { ClockMode } from '@/data/store';
import { useStore } from '@/data/store';
import { Button, Segmented } from '@/ui/Button';
import { Biometrics } from '@/ui/Biometrics';
import { Notes } from '@/ui/Notes';
import { ExerciseSearch } from '@/ui/ExerciseSearch';
import { FoodSearch } from '@/ui/FoodSearch';
import { PlannedRows } from '@/ui/Planned';
import { DragZone, dropEntry } from '@/ui/DragSort';
import { LogList } from '@/ui/LogList';
import { useScrollLock } from '@/ui/scrollLock';
import { useReadyNotice } from '@/ui/notify';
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

/** Label for the burn stat: where today's burn comes from. */
const burnLabel = (b: BurnModel | null) => !b ? 'daily burn' : b.mode === 'formula' ? 'formula burn' : b.mode === 'manual' ? 'your set burn' : b.measured?.ready ? 'measured burn' : 'formula burn · measured locked';

function Clock({ profile: base, days, mode, burn }: { profile: Profile; days: Days; mode: ClockMode; burn: BurnModel | null }) {
  const now = useNow(20);
  const todayK = todayKey(base, now);
  const plans = planTargets(base, days, todayK, now);
  const plan = activePlan(base, todayK);
  const profile = plans.profileOn(todayK); // today's target in force (cut: adjusted daily; maintain: 0)
  // meal-ready notification, whichever clock is showing (checked once a second)
  const { meals: custom } = useStore();
  const sec = Math.floor(now.getTime() / 1000);
  const ready = useMemo(() => {
    const c = mealClock(mealPlanOf(profile, custom, todayK), profile, days[todayK], new Date(sec * 1000));
    return { key: c.next?.key ?? null, ready: !!c.next && c.due && c.left > 0, body: c.next ? `${c.next.label} time: ${fmt(c.size)} kcal.` : '' };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sec, days, custom, profile.mealPlan]);
  useReadyNotice(ready.key, ready.ready, ready.body);

  if (mode === 'meal') return <MealView profile={profile} days={days} todayK={todayK} now={now} />;
  if (mode === 'overall') {
    if ((plan === 'cut' || plan === 'bulk') && plans.phase) return <PhaseView profile={base} c={plans.phase.progress} />;
    if (plan === 'maintain') return <MaintainView profile={base} days={days} todayK={todayK} now={now} unlocked={burn?.unlocked} />;
    const o = overallClock(profile, days, now, !!burn?.unlocked);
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

  const target = profile.deficitTarget;
  const maintain = target === 0;
  const t = todayClock(profile, days[todayK], now);
  const beyond = t.value <= 0;
  const room = t.roomToEat;
  const k = kitchen(profile, now);
  // Green: goal reached (maintenance: under your burn). Teal: under your burn but short of the goal. Red: over your burn.
  const gradeColor = (v: number) => ({ goal: C.glow, partial: C.teal, miss: C.coral })[dayGrade(v, target)];
  const closed = !!k && !k.open;
  const endNet = netVsBurn(t.endIfDone, target);
  const by = profile.dayStartHour || closed ? `by ${clockTime(k?.nextStart ?? dayStartAt(profile, now))}` : 'tonight';
  const goalWord = maintain ? 'maintenance' : 'zero or beyond';
  const bulk = target < 0;
  const text = bulk
    ? closed
      ? t.endIfDone >= 0
        ? `Kitchen closed. You hit today’s surplus.`
        : endNet >= 0
          ? `Kitchen closed. You’ll finish with a ${fmt(endNet)} surplus, ${fmt(-t.endIfDone)} short of today’s target.`
          : `Kitchen closed. You’ll finish with a ${fmt(-endNet)} deficit ${by}.`
      : room > 0
        ? `Eat at least ${fmt(room)} more ${k ? `before ${clockTime(k.closeAt)}` : 'today'} to hit your surplus.`
        : `Surplus hit${room < 0 ? `, ${fmt(-room)} over today’s target` : ''}.`
    : closed
    ? endNet > 0
      ? `Kitchen closed. You’ll finish with a ${fmt(endNet)} surplus ${by}.`
      : maintain || t.endIfDone > 0
        ? `Kitchen closed. You’ll finish with a ${fmt(-endNet)} deficit ${by}${maintain ? '' : `, ${fmt(t.endIfDone)} from your goal`}.`
        : `Kitchen closed. You’ll finish ${fmt(-t.endIfDone)} past your goal ${by}.`
    : room > 0
      ? `Eat ${fmt(room)} or less ${k ? `before ${clockTime(k.closeAt)}` : 'for the rest of today'} and you finish at ${goalWord}.`
      : endNet <= 0
        ? `You’ll miss the goal by ${fmt(-room)}, but eating nothing more still ends the day with a ${fmt(-endNet)} deficit.`
        : `Even eating nothing more, you’d finish with a ${fmt(endNet)} surplus ${by}.`;
  const color = bulk ? (closed || room <= 0 ? gradeColor(t.endIfDone) : C.ink) : closed || room <= 0 ? gradeColor(t.endIfDone) : beyond ? C.glow : C.ink;
  return (
    <>
      <Text style={[s.dim, { textAlign: 'center' }]}>{plan === 'maintain' ? 'today’s balance vs your burn' : plan === 'cut' ? 'today’s cut countdown' : plan === 'bulk' ? 'today’s bulk countdown' : 'today’s deficit countdown'}</Text>
      <Digits value={t.value} color={bulk && t.value < 0 ? C.ink : gradeColor(t.value)} />
      <Text style={[s.body, { textAlign: 'center', fontWeight: '600', color }]}>{text}</Text>
      {k && !closed && (
        <Text style={[s.dim, { textAlign: 'center', color: C.coral, marginTop: 4, fontVariant: ['tabular-nums'] }]}>
          Kitchen closes in {hm(k.msLeft)}
        </Text>
      )}
      <View style={[s.row, { marginTop: 14 }]}>
        <Stat value={closed ? 'closed' : room > 0 ? fmt(room) : '0'} label={closed ? 'kitchen' : bulk ? 'still to eat' : 'you can still eat'} />
        <Stat value={maintain ? 'maintain' : fmt(Math.abs(target))} label={plan === 'cut' ? 'today’s cut target' : bulk ? 'today’s surplus target' : maintain ? 'today’s plan' : 'deficit target'} />
        <Stat value={fmt(dailyBurn(profile))} label={burnLabel(burn)} />
      </View>
      <Bar frac={t.frac} color={C.dim} />
    </>
  );
}

/** Next meal: calories still building until the next meal's set time, then its size (+ what workouts added). */
function MealView({ profile, days, todayK, now }: { profile: Profile; days: Days; todayK: string; now: Date }) {
  const { meals: custom } = useStore();
  const c = mealClock(mealPlanOf(profile, custom, todayK), profile, days[todayK], now);
  if (!c.meals.length) {
    return (
      <>
        <Text style={[s.dim, { textAlign: 'center' }]}>next meal</Text>
        <Text style={[s.body, { textAlign: 'center', marginTop: 10 }]}>Set your meals in Settings, Configuration, and this clock counts down to each one.</Text>
      </>
    );
  }
  if (!c.next || c.left <= 0) {
    return (
      <>
        <Text style={[s.dim, { textAlign: 'center' }]}>next meal</Text>
        <Digits value={0} color={C.dim} />
        <Text style={[s.body, { textAlign: 'center', fontWeight: '600' }]}>
          {c.left <= 0 ? 'Today’s budget is used up.' : `Meals done for today · ${fmt(c.left)} left`}
        </Text>
      </>
    );
  }
  const n = c.next.label;
  const color = c.due ? C.glow : C.ink;
  return (
    <>
      <Text style={[s.dim, { textAlign: 'center' }]}>calories until {n.toLowerCase()}</Text>
      <Digits value={c.toGo} color={color} />
      <View style={[s.row, { justifyContent: 'center', alignItems: 'baseline', gap: 6 }]}>
        <Text style={[s.body, { fontWeight: '600', color }]}>
          {c.due ? `${n} time` : `${n} at ${clockTime(new Date(c.next.t))}`} · {fmt(c.size)} kcal
        </Text>
      </View>
      <Bar frac={c.frac} color={color} />
      <WorkoutLine c={c} todayK={todayK} />
      <SkipLines c={c} todayK={todayK} />
    </>
  );
}

type MealClockResult = ReturnType<typeof mealClock>;

/** A meal time (minutes after midnight) that hasn't come yet today. */
const laterToday = (at?: number) => { const d = new Date(); return at != null && at > d.getHours() * 60 + d.getMinutes(); };

type How = 'spread' | 'next' | 'bank';

/** The same three choices for a skipped meal and for workout calories. */
function WhereTo({ visible, title, question, ahead, bankLabel, onPick, onClose, tone }: {
  tone: 'food' | 'move'; visible: boolean; title: string; question: string; ahead: string[]; bankLabel: string; onPick: (how: How) => void; onClose: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <Pressable onPress={() => {}} accessibilityRole="alert" style={{ width: '100%', maxWidth: 420, backgroundColor: C.panel, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 18, gap: 10 }}>
          <Text style={{ fontFamily: F.digits, fontSize: 18, color: C.ink }}>{title}</Text>
          <Text style={[s.dim, { color: C.ink }]}>{question}</Text>
          {ahead.length > 1 && <Button label="Spread over the rest of the day" tone={tone} onPress={() => onPick('spread')} />}
          {ahead.length > 0 && <Button label={`Add it to ${ahead[0].toLowerCase()}`} tone={tone} onPress={() => onPick('next')} />}
          <Button label={bankLabel} tone={tone} onPress={() => onPick('bank')} />
          <Button label="Cancel" onPress={onClose} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const linkStyle = (st: unknown) => ({ color: hov(st as never) ? C.ink : C.dim, fontSize: 14, fontWeight: '600' as const, textDecorationLine: 'underline' as const });

/** "Earned +277 · eat anytime · Change", or "+277 workout added to dinner · Change". */
function WorkoutLine({ c, todayK }: { c: MealClockResult; todayK: string }) {
  const { setPrefs } = useStore();
  const [open, setOpen] = useState(false);
  const ahead = c.meals.filter((x) => !x.closed && !x.pending).map((x) => x.label);
  const pick = (how: How) => { setPrefs({ workoutUse: { day: todayK, how } }); setOpen(false); };
  const shown = c.workout > 0 || c.bonus > 0;
  if (!shown) return null;
  const change = c.moved > 0 && ahead.length > 0;
  return (
    <View style={[s.row, { gap: 6, justifyContent: 'center', flexWrap: 'wrap' }]}>
      {c.workout > 0 ? (
        <Text style={{ color: C.glow, fontWeight: '700', fontSize: 15 }}>
          Workout +{fmt(c.workout)} <Text style={{ color: C.dim, fontWeight: '400' }}>· {c.workoutHow === 'next' ? `added to ${c.next?.label.toLowerCase() ?? 'next meal'}` : 'spread over your meals'}{change ? ' ·' : ''}</Text>
        </Text>
      ) : (
        <Text style={{ color: C.glow, fontWeight: '700', fontSize: 15 }}>
          Earned +{fmt(c.bonus)} <Text style={{ color: C.dim, fontWeight: '400' }}>· eat anytime{change ? ' ·' : ''}</Text>
        </Text>
      )}
      {change && (
        <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="Change where workout calories go" hitSlop={8}>
          {(st) => <Text style={linkStyle(st)}>Change</Text>}
        </Pressable>
      )}
      {c.workout > 0 && c.bonus > 0 && <Text style={{ color: C.glow, fontWeight: '700', fontSize: 15 }}>Earned +{fmt(c.bonus)} <Text style={{ color: C.dim, fontWeight: '400' }}>· eat anytime</Text></Text>}
      <WhereTo
        visible={open} title="Your workout calories" tone="move"
        question={`Where should +${fmt(c.workout > 0 ? c.workout : Math.min(c.bonus, c.moved))} kcal go?`}
        ahead={ahead} bankLabel="Keep it to eat anytime" onPick={pick} onClose={() => setOpen(false)}
      />
    </View>
  );
}

/** "Lunch not logged · Skip" for meals you haven't settled, "Lunch skipped · Undo" for ones you skipped. */
function SkipLines({ c, todayK }: { c: MealClockResult; todayK: string }) {
  const { rawProfile, setPrefs, days, removeEntry } = useStore();
  const [ask, setAsk] = useState<string | null>(null);
  const items = rawProfile?.skipped?.day === todayK ? rawProfile.skipped.items : [];
  const save = (next: typeof items) => setPrefs({ skipped: { day: todayK, items: next } });
  const unsettled = [...c.pending, ...(c.next && c.due && !c.next.logged ? [c.next] : [])];
  const m = ask ? c.meals.find((x) => x.key === ask) : null;
  const i = m ? c.meals.indexOf(m) : -1;
  const after = m ? c.meals.slice(i + 1).filter((x) => !x.closed && !x.pending) : [];
  const pick = (how: How) => {
    if (m) {
      save([...items.filter((x) => x.key !== m.key), { key: m.key, how }]);
      for (const e of days[todayK]?.planned ?? []) if (mealOf(e) === m.key) removeEntry(todayK, e.id);
    }
    setAsk(null);
  };
  const link = (label: string, onPress: () => void, a11y: string) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y} hitSlop={8}>
      {(st) => <Text style={{ color: hov(st) ? C.ink : C.dim, fontSize: 14, fontWeight: '600', textDecorationLine: 'underline' }}>{label}</Text>}
    </Pressable>
  );
  if (!unsettled.length && !c.skipped.length) return null;
  return (
    <View style={{ gap: 4, alignItems: 'center', marginTop: 2 }}>
      {unsettled.map((x) => (
        <View key={x.key} style={[s.row, { gap: 6 }]}>
          <Text style={[s.dim, { fontSize: 14 }]}>{x.label} {x.pending ? 'not logged' : 'not logged yet'} ·</Text>
          {link('Skip', () => setAsk(x.key), `Skip ${x.label}`)}
        </View>
      ))}
      {c.skipped.map((x) => (
        <View key={x.key} style={[s.row, { gap: 6 }]}>
          <Text style={[s.dim, { fontSize: 14 }]}>{x.label} skipped ·</Text>
          {link('Undo', () => save(items.filter((y) => y.key !== x.key)), `Undo skipping ${x.label}`)}
        </View>
      ))}
      <WhereTo
        visible={!!m} title={`Skip ${m?.label.toLowerCase()}?`} question={`Where should its ${fmt(m?.planned ?? 0)} kcal go?`}
        tone="food" ahead={after.map((x) => x.label)} bankLabel="Save it to eat anytime" onPick={pick} onClose={() => setAsk(null)}
      />
    </View>
  );
}

const shortDate = (k: string) => parseKey(k).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** Cut or bulk phase: the whole phase's calorie bank, counting down live. */
function PhaseView({ profile, c }: { profile: Profile; c: PhaseProgress }) {
  const ph = profile.phase!;
  const ahead = c.ahead >= 0;
  const word = c.kind === 'bulk' ? 'bulk' : 'cut';
  return (
    <>
      <Text style={[s.dim, { textAlign: 'center' }]}>calories left in this {word}</Text>
      <Digits value={c.remaining} color={ahead ? C.glow : C.teal} />
      <Text style={[s.body, { textAlign: 'center', fontWeight: '600', color: ahead ? C.glow : C.teal }]}>
        Day {c.day} of {c.days} · {Math.abs(c.ahead) < 50 ? 'on pace' : `${fmt(Math.abs(c.ahead))} ${ahead ? 'ahead of' : 'behind'} pace`}. Today’s {c.kind === 'bulk' ? 'surplus' : 'deficit'} target is {fmt(c.todayTarget)}.
      </Text>
      <View style={[s.row, { marginTop: 14 }]}>
        <Stat value={Math.max(0, Math.min(ph.lbs, c.remaining / 3500)).toFixed(1)} label={`of ${ph.lbs} lb to ${c.kind === 'bulk' ? 'gain' : 'lose'}`} />
        <Stat value={shortDate(ph.end)} label={`${word} ends`} />
        <Stat value={`${Math.max(0, Math.min(100, (c.achieved / c.total) * 100)).toFixed(1)}%`} label="banked" />
      </View>
      <Bar frac={c.achieved / c.total} color={ahead ? C.glow : C.teal} />
    </>
  );
}

/** Maintenance: last 7 days' balance against your burn, plus the weight trend. */
function MaintainView({ profile, days, todayK, now, unlocked }: { profile: Profile; days: Days; todayK: string; now: Date; unlocked?: boolean }) {
  const p0 = { ...profile, deficitTarget: 0 };
  let net = 0;
  let logged = 0;
  for (let i = 0; i < 7; i++) {
    const k = addDays(todayK, -i);
    const v = i === 0 ? todayClock(p0, days[k], now).value : endOfDayLogged(p0, days[k]);
    if (v != null && (i === 0 || hasFood(days[k]))) {
      net += v;
      logged++;
    }
  }
  const trend = trendWeights(days);
  const tKeys = Object.keys(trend).filter((k) => k <= todayK).sort();
  const latest = tKeys.length ? trend[tKeys[tKeys.length - 1]] : null;
  const twoWeeks = tKeys.filter((k) => k <= addDays(todayK, -14));
  const before = twoWeeks.length ? trend[twoWeeks[twoWeeks.length - 1]] : null;
  const change = latest != null && before != null ? latest - before : null;
  const cutEnded = profile.plan === 'cut' && profile.phase && todayK > profile.phase.end;
  const showTrend = !!unlocked;
  return (
    <>
      <Text style={[s.dim, { textAlign: 'center' }]}>7-day balance vs your burn</Text>
      <Digits value={net} color={net <= 0 ? C.glow : C.coral} />
      <Text style={[s.body, { textAlign: 'center', fontWeight: '600' }]}>
        {cutEnded ? `Your cut ended ${shortDate(profile.phase!.end)}. You’re in maintenance. ` : ''}
        {net <= 0 ? `${fmt(-net)} under your burn this week.` : `${fmt(net)} over your burn this week.`}
        {showTrend && change != null ? ` Trend weight ${change <= 0 ? 'down' : 'up'} ${Math.abs(change).toFixed(1)} lb in 2 weeks.` : ''}
      </Text>
      <View style={[s.row, { marginTop: 14 }]}>
        <Stat value={logged ? `${net / logged > 0 ? '+' : net < 0 ? '−' : ''}${fmt(Math.abs(net / logged))}` : '—'} label="average a day" />
        <Stat value={showTrend ? (latest != null ? latest.toFixed(1) : '—') : 'locked'} label={showTrend ? 'trend weight' : 'trend (2 weeks)'} />
        <Stat value={`${logged} of 7`} label="days logged" />
      </View>
    </>
  );
}

function Bar({ frac, color }: { frac: number; color: string }) {
  return (
    <View style={{ height: 6, borderRadius: 6, backgroundColor: C.track, marginTop: 14, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(0, Math.min(100, frac * 100))}%`, height: '100%', backgroundColor: color, opacity: 0.7 }} />
    </View>
  );
}

/** "Fasting 14h 20m", once it has been 12 hours since the last food. */
function FastingLine({ days, profile }: { days: Days; profile: Profile }) {
  const now = useNow(1 / 30);
  const ms = fastingNow(days, todayKey(profile, now), now.getTime());
  if (ms == null || ms < 12 * 3_600_000) return null;
  return <Text style={[s.dim, { textAlign: 'center' }]}>Fasting {fastLabel(ms)}</Text>;
}

export default function ClockScreen() {
  useThemeMode(); // re-render on light/dark switch
  const { profile, rawProfile, days, mode, setMode, meals, setDayStatus, burn, updateEntry } = useStore();
  const locked = useScrollLock();
  // Eat opens on the next meal still to come (else the one closest to now)
  const [meal, setMeal] = useState<Meal>(() => {
    const plan = mealPlanOf(rawProfile, meals, rawProfile ? todayKey(rawProfile) : undefined);
    const p = rawProfile;
    return (p && mealClock(plan, p, days[todayKey(p)], new Date()).next?.key) || planMealAt(plan, new Date());
  });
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
  const plan = activePlan(profile, todayK);
  const overallLabel = plan === 'cut' ? 'Cut' : plan === 'bulk' ? 'Bulk' : plan === 'maintain' ? 'Maintenance' : 'Overall goal';
  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" scrollEnabled={!locked}>
        <View style={[s.row, { justifyContent: 'space-between', marginBottom: 12 }]}>
          <Text style={s.h1}>Calorie Countdown</Text>
          <Text style={s.dim}>{new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</Text>
        </View>
        <View style={{ backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 22, padding: 16, gap: 6 }}>
          <Segmented value={mode} onChange={setMode} options={[{ value: 'meal', label: 'Next meal' }, { value: 'today', label: 'Today' }, { value: 'overall', label: overallLabel }]} />
          <Clock profile={profile} days={days} mode={mode} burn={burn} />
          <FastingLine days={days} profile={profile} />
        </View>

        <View style={[s.row, { alignItems: 'baseline', marginTop: 24, marginBottom: 10 }]}>
          <Text style={[s.h2, { color: C.coral, marginTop: 0, marginBottom: 0 }]}>Eat</Text>
          <Text style={[s.dim, { flex: 1 }]}>adds to the clock</Text>
          <Text style={{ fontFamily: F.digits, fontSize: 19, color: C.coral, fontVariant: ['tabular-nums'] }} accessibilityLabel={`${fmt(eaten(today))} calories eaten today`}>
            {eaten(today) ? `+${fmt(eaten(today))}` : '0'}
          </Text>
        </View>
        {!hasFood(today) && (
          <Pressable
            onPress={() => setDayStatus(todayK, today?.status === 'fast' ? null : 'fast')}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: today?.status === 'fast' }}
            style={(st) => [s.row, { alignSelf: 'flex-start', minHeight: 36, marginBottom: 8, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1,
              borderColor: today?.status === 'fast' || hov(st) ? C.coral : C.line, backgroundColor: today?.status === 'fast' ? C.coralSoft : 'transparent' }]}>
            <Text style={{ color: today?.status === 'fast' ? C.coral : C.dim, fontSize: 14 }}>
              {today?.status === 'fast' ? '✓ Fasting today. The whole day’s burn counts.' : 'Fasting today?'}
            </Text>
          </Pressable>
        )}
        <MealTabs value={meal} onChange={setMeal} totals={mealTotals(today)} />
        <View style={{ height: 8 }} />
        <FoodSearch meal={meal} plan={laterToday(mealPlanOf(rawProfile, meals, todayK)[meal]?.at) ? 'can' : undefined} />
        <PlannedRows day={todayK} meal={meal} />
        <DragZone onDrop={(id, card, i) => { const p = dropEntry(entries, id, card, i); if (p) updateEntry(todayK, id, p); }}>
          <LogList day={todayK} entries={entries} meal={meal} empty={`Nothing in ${mealLabel(meal, meals)} yet today. Search above to add food.`} />
        </DragZone>

        <View style={[s.row, { alignItems: 'baseline', marginTop: 24, marginBottom: 10 }]}>
          <Text style={[s.h2, { color: C.glow, marginTop: 0, marginBottom: 0 }]}>Move</Text>
          <Text style={[s.dim, { flex: 1 }]}>burns it down</Text>
          <Text style={{ fontFamily: F.digits, fontSize: 19, color: C.glow, fontVariant: ['tabular-nums'] }} accessibilityLabel={`${fmt(exercised(today))} calories of exercise today`}>
            {exercised(today) ? `−${fmt(exercised(today))}` : '0'}
          </Text>
        </View>
        <ExerciseSearch />
        <DragZone onDrop={(id, card, i) => { const p = dropEntry(entries, id, card, i); if (p) updateEntry(todayK, id, p); }}>
          <LogList day={todayK} entries={entries} show="exercise" />
        </DragZone>

        <Biometrics day={todayK} today={today} />
        <Notes day={todayK} log={today} />
      </ScrollView>
    </SafeAreaView>
  );
}
