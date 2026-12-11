import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  addDays, dailyBurn, dayGrade, dayStart, eaten, endOfDayLogged, exercised, hasFood, kitchen, mealForTime, mealLabel, mealTotals, netVsBurn,
  overallClock, parseKey, todayClock, todayKey, trendWeights, type DayLog, type Days, type Meal, type Profile,
} from '@/core/clock';
import { activePlan, planTargets, type PhaseProgress } from '@/core/plan';
import { closedOn, mealPlanOf, nextMeal, planMealAt, waitingOn, type PlannedMeal } from '@/core/mealplan';
import type { BurnModel } from '@/core/burn';
import type { ClockMode } from '@/data/store';
import { useStore } from '@/data/store';
import { Button, Segmented } from '@/ui/Button';
import { Biometrics } from '@/ui/Biometrics';
import { Notes } from '@/ui/Notes';
import { ExerciseSearch } from '@/ui/ExerciseSearch';
import { FoodSearch } from '@/ui/FoodSearch';
import { DragZone, dropEntry } from '@/ui/DragSort';
import { LogList } from '@/ui/LogList';
import { useScrollLock } from '@/ui/scrollLock';
import { notifySupported, useNotifySetting, useReadyNotice } from '@/ui/notify';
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
const burnLabel = (b: BurnModel | null) => !b ? 'daily burn' : b.mode === 'formula' ? 'formula burn' : b.mode === 'manual' ? 'your set burn' : b.measured?.ready ? 'measured burn' : 'burn (formula for now)';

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
    const e = nextMeal(mealPlanOf(profile, custom), profile, days[todayK], new Date(sec * 1000), closedOn(profile, todayK), waitingOn(profile, todayK));
    return { key: e.next?.key ?? null, ready: !!e.next && !e.waiting && e.left > 0 && e.value <= 0, body: e.next ? `${e.next.label} is ready: eat about ${fmt(e.full)}.` : '' };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sec, days, custom, profile.mealPlan, profile.closedMeals, profile.waitMeal]);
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

/** Next meal: calories until the next meal is earned, counting down live like the day clock. */
/** Close a meal: what's left of it (or what went over) moves to the meals still ahead today. */
function CloseMeal({ meals, profile, day, todayK, now }: { meals: PlannedMeal[]; profile: Profile; day: DayLog | undefined; todayK: string; now: Date }) {
  const { rawProfile, setPrefs, meals: custom } = useStore();
  const closed = rawProfile ? closedOn(rawProfile, todayK) : [];
  const t = now.getTime();
  // the latest meal whose time has come or that has food logged
  const due = meals.filter((m) => !m.closed && (m.logged > 0 || t >= m.t));
  const cand = due[due.length - 1] ?? null;
  const last = [...meals].reverse().find((m) => m.closed) ?? null;
  const setClosed = (keys: string[]) => setPrefs({ closedMeals: keys.length ? { day: todayK, keys } : null });
  if (!cand && !last) return null;
  let note = '';
  if (cand) {
    const diff = Math.round(cand.kcal - cand.logged);
    const ahead = meals.filter((m) => !m.closed && m.t > cand.t).map((m) => m.label.toLowerCase());
    const names = ahead.length > 1 ? `${ahead.slice(0, -1).join(', ')} and ${ahead[ahead.length - 1]}` : ahead[0];
    note = !ahead.length
      ? `Done with ${cand.label.toLowerCase()}? Closing it settles it at ${fmt(cand.logged)}.`
      : Math.abs(diff) < 10
        ? `Done with ${cand.label.toLowerCase()}? It’s right on plan, so ${names} stay the same.`
        : diff > 0
          ? `Done with ${cand.label.toLowerCase()}? The ${fmt(diff)} you didn’t eat moves to ${names}.`
          : `Done with ${cand.label.toLowerCase()}? You went ${fmt(-diff)} over, so ${names} get smaller to match.`;
    // what the next meal becomes once this one is closed
    const pv = nextMeal(mealPlanOf(profile, custom), profile, day, now, [...closed, cand.key]);
    if (pv.next && ahead.length && Math.abs(diff) >= 10) {
      const soon = pv.value <= 0 ? 'ready now' : pv.ready ? `ready at ${clockTime(new Date(pv.ready))}` : '';
      note += pv.full - pv.want >= 10
        ? ` ${pv.next.label}: ${fmt(pv.want)} ${soon}, growing to about ${fmt(pv.full)} by ${clockTime(new Date(pv.next.t))}.`
        : ` ${pv.next.label} becomes about ${fmt(pv.full)}${soon ? `, ${soon}` : ''}.`;
    }
  }
  return (
    <View style={{ marginTop: 14, gap: 8 }}>
      {cand && (
        <>
          <Text style={[s.dim, { textAlign: 'center' }]}>{note}</Text>
          <Button label={`Close ${cand.label.toLowerCase()}`} onPress={() => setClosed([...closed, cand.key])} style={{ alignSelf: 'center' }} />
        </>
      )}
      {last && (
        <Pressable onPress={() => setClosed(closed.filter((k) => k !== last.key))} accessibilityRole="button" style={{ alignSelf: 'center', minHeight: 36, justifyContent: 'center' }}>
          <Text style={[s.dim, { color: C.teal }]}>{last.label} closed at {fmt(last.logged)} · Reopen</Text>
        </Pressable>
      )}
    </View>
  );
}

function MealView({ profile, days, todayK, now }: { profile: Profile; days: Days; todayK: string; now: Date }) {
  const { meals: custom, setPrefs } = useStore();
  const e = nextMeal(mealPlanOf(profile, custom), profile, days[todayK], now, closedOn(profile, todayK), waitingOn(profile, todayK));
  if (!e.meals.length) {
    return (
      <>
        <Text style={[s.dim, { textAlign: 'center' }]}>next meal</Text>
        <Text style={[s.body, { textAlign: 'center', marginTop: 10 }]}>Set your meals in Settings, Configuration, and this clock counts down to each one.</Text>
      </>
    );
  }
  if (e.left <= 0 || !e.next) {
    return (
      <>
        <Text style={[s.dim, { textAlign: 'center' }]}>next meal</Text>
        <Digits value={0} color={C.dim} />
        <Text style={[s.body, { textAlign: 'center', fontWeight: '600' }]}>
          {e.left <= 0 ? 'Today’s budget is used up. The Today clock shows where you’ll finish.' : `Planned meals done. ${fmt(e.left)} left today if you want more.`}
        </Text>
        <CloseMeal meals={e.meals} profile={profile} day={days[todayK]} todayK={todayK} now={now} />
      </>
    );
  }
  const n = e.next.label;
  const isReady = !e.waiting && e.value <= 0;
  const color = isReady ? C.glow : C.ink;
  const grows = e.full - e.want >= 10;
  const growTo = grows ? `, grows to ${fmt(e.full)} by ${clockTime(new Date(e.next.t))}` : '';
  // compare the ready time with the meal's planned time, not with today's pace so far
  const late = e.ready != null && e.ready > e.next.t + 60_000;
  const early = e.ready != null && e.ready < e.next.t - 5 * 60_000;
  const saved = e.meals.filter((m) => m.closed && m.logged < m.planned).map((m) => m.label.toLowerCase());
  const savedAt = saved.length > 1 ? `${saved.slice(0, -1).join(', ')} and ${saved[saved.length - 1]}` : saved[0];
  const why = late
    ? e.avail <= -25 ? ` You’re ${fmt(-e.avail)} ahead of pace, so it’s later than planned.` : ' That’s later than planned.'
    : early && savedAt ? ` Earlier than planned, thanks to what you saved at ${savedAt}.` : '';
  const planned = clockTime(new Date(e.next.t));
  const plannedNote = Math.abs(now.getTime() - e.next.t) > 5 * 60_000 ? ` (planned ${planned})` : '';
  // workouts add to the meals still ahead: say how much went to this meal and to the rest of the day
  const boost = Math.round(e.next.boost ?? 0);
  const others = e.boosted.filter((m) => m.key !== e.next!.key);
  const parts = [...(boost >= 1 ? [`${fmt(boost)} here`] : []), ...others.map((m) => `${fmt(m.boost ?? 0)} to ${m.label.toLowerCase()}`)];
  const workout = e.moved > 0 && parts.length
    ? ` Your workout added ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0]}.`
    : '';
  const text = e.waiting
    ? `Waiting for ${n.toLowerCase()} at ${planned}: about ${fmt(e.full)} by then.${workout}`
    : isReady
    ? e.avail >= e.full
      ? `${n} is ready${plannedNote}: eat about ${fmt(e.full)}${e.avail - e.full >= 25 ? `, plus ${fmt(e.avail - e.full)} banked` : ''}.${workout}`
      : `${n} is ready${plannedNote}: ${fmt(e.avail)} now${growTo}.${workout}`
    : e.ready
      ? `${n} ready at ${clockTime(new Date(e.ready))}${e.ready < e.next.t - 5 * 60_000 || e.ready > e.next.t + 60_000 ? `, planned ${planned}` : ''} (${fmt(e.want)})${growTo}.${why}${workout}`
      : `${n} won’t be fully earned today. You have ${fmt(Math.max(0, e.avail))} earned to eat now.`;
  return (
    <>
      <Text style={[s.dim, { textAlign: 'center' }]}>calories until {n.toLowerCase()}</Text>
      <Digits value={Math.max(0, e.value)} color={color} />
      <Text style={[s.body, { textAlign: 'center', fontWeight: '600', color }]}>{text}</Text>
      <View style={[s.row, { marginTop: 14 }]}>
        <Stat value={fmt(e.full)} label={`${n.toLowerCase()} size`} />
        <Stat value={isReady ? 'now' : e.ready ? clockTime(new Date(e.ready)) : '—'} label="ready at" />
        <Stat value={e.after ? clockTime(new Date(e.after.t)) : 'last meal'} label={e.after ? `${e.after.label.toLowerCase()} next` : 'after this'} />
      </View>
      <Bar frac={e.waiting ? Math.max(0, 1 - e.value / Math.max(1, e.full)) : e.want > 0 ? Math.max(0, e.avail) / e.want : 1} color={color} />
      {isReady && now.getTime() < e.next.t - 5 * 60_000 && (
        <Button label={`Wait until ${planned}`} onPress={() => setPrefs({ waitMeal: { day: todayK, key: e.next!.key } })} style={{ alignSelf: 'center', marginTop: 14 }} />
      )}
      <NotifyToggle />
      {e.waiting && (
        <Pressable onPress={() => setPrefs({ waitMeal: null })} accessibilityRole="button" style={{ alignSelf: 'center', minHeight: 36, justifyContent: 'center', marginTop: 8 }}>
          <Text style={[s.dim, { color: C.teal }]}>Eat now instead</Text>
        </Pressable>
      )}
      <CloseMeal meals={e.meals} profile={profile} day={days[todayK]} todayK={todayK} now={now} />
    </>
  );
}

/** Turn meal-ready notifications on for this browser. */
function NotifyToggle() {
  const n = useNotifySetting();
  if (!notifySupported()) return null;
  return (
    <Pressable onPress={n.on ? n.disable : n.enable} disabled={n.denied} accessibilityRole="switch" accessibilityState={{ checked: n.on }}
      style={{ alignSelf: 'center', minHeight: 32, justifyContent: 'center', marginTop: 6 }}>
      <Text style={[s.dim, { fontSize: 13 }]}>
        {n.denied ? 'Notifications are blocked in your browser settings.' : n.on ? '🔔 Notifying you when a meal is ready (while the app is open) · Turn off' : '🔔 Notify me when a meal is ready'}
      </Text>
    </Pressable>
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

export default function ClockScreen() {
  useThemeMode(); // re-render on light/dark switch
  const { profile, rawProfile, days, mode, setMode, meals, setDayStatus, burn, updateEntry } = useStore();
  const locked = useScrollLock();
  const [meal, setMeal] = useState<Meal>(() => planMealAt(mealPlanOf(rawProfile, meals), new Date()));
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
        <FoodSearch meal={meal} />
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
