import { fastBrokenOn, fastLabel } from '@/core/fasting';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { maintenanceOver, burnSeries, unlockNote, type BurnModel } from '@/core/burn';
import {
  addDays, allMeals, dailyBurn, mealTotals, dayGrade, eaten, endOfDayAssumed, endOfDayLogged, exercised, formulaBurn, hasFood, KCAL_PER_LB,
  mealLabel, mealOf, netVsBurn, parseKey, todayClock, todayKey, trendWeights, type DayLog, type Entry, type Meal, type Profile,
} from '@/core/clock';
import { dayNutrition, macroSplit, targets, type Nutrients } from '@/core/nutrients';
import { daysInclusive, phaseKind as kindOf, phaseProgress, planTargets, type Phase, type PhaseKind } from '@/core/plan';
import { useStore } from '@/data/store';
import { Button, Segmented } from '@/ui/Button';
import { BurnChart, NetChart, type NetBar } from '@/ui/Charts';
import { DateField } from '@/ui/DateField';
import { mealPills, mealPlanOf, planList } from '@/core/mealplan';
import { DragZone, dropEntry, useDrag } from '@/ui/DragSort';
import { ExerciseSearch } from '@/ui/ExerciseSearch';
import { useScrollLock } from '@/ui/scrollLock';
import { BioRows, Biometrics } from '@/ui/Biometrics';
import { NoteRows, Notes } from '@/ui/Notes';
import { FoodSearch } from '@/ui/FoodSearch';
import { BLOCK, EntryRow, StarButton } from '@/ui/LogList';
import { SoupIcon } from '@/ui/SoupIcon';
import { PlannedRows } from '@/ui/Planned';
import { Notice } from '@/ui/Notice';
import { WentWild } from '@/ui/WentWild';
import { WILD } from '@/core/wild';
import { NutrientBlock } from '@/ui/NutrientBlock';
import { TrendExplainer } from '@/ui/TrendExplainer';
import { C, F, fmt, hov, s, useThemeMode } from '@/ui/theme';

type Range = 'day' | 'week' | 'month' | 'year' | 'cut' | 'bulk' | 'custom';
const RANGES: { value: Range; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
  { value: 'cut', label: 'Cut' },
  { value: 'bulk', label: 'Bulk' },
  { value: 'custom', label: 'Custom' },
];
const isKey = (k: string) => /^\d{4}-\d{2}-\d{2}$/.test(k);
const isLogged = (d?: DayLog) => hasFood(d) || d?.status === 'fast';
const shortDate = (k: string) => parseKey(k).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const longDate = (k: string) => parseKey(k).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const gradeColor = (g: string | null) => (g === 'goal' ? C.glow : g === 'partial' ? C.teal : g === 'miss' ? C.coral : C.dim);
const withBurn = (p: Profile, burn: BurnModel | null, k: string): Profile => (burn ? { ...p, burnOverride: burn.on(k) } : p);

/** The day's log as meal cards, each with its own + Add. */
function DayLogCards({ day }: { day: string }) {
  const { days, meals, rawProfile, recipes, saveMealRecipe, removeRecipe, setPrefs } = useStore();
  const todayK = rawProfile ? todayKey(rawProfile) : day;
  const ahead = day > todayK;
  const planAt = mealPlanOf(rawProfile, meals, day);
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const planMode = (k: string) => (ahead ? 'only' as const : day === todayK && (planAt[k]?.at ?? -1) > nowMin ? 'can' as const : undefined);
  const skips = rawProfile?.skipped?.day === day ? rawProfile.skipped.items : [];
  const [open, setOpen] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ key: string; msg: string } | null>(null);
  // a recipe holding exactly this meal's foods, so the star shows filled and a second tap undoes it
  const sig = (xs: { label: string; kcal: number }[]) => xs.map((x) => `${x.label}|${x.kcal}`).sort().join('~');
  const recipeFor = (es: Entry[]) => { const k = sig(es.map((e) => ({ label: e.label || 'Food', kcal: e.kcal }))); return recipes.find((r) => sig(r.items) === k); };
  const dz = useDrag();
  const items = [...(days[day]?.entries ?? [])].sort((a, b) => a.at - b.at);
  // the meal plan's meals in time order (set in Settings, Your meals), plus any other meal with food that day
  const ids = mealPills(mealPlanOf(rawProfile, meals, day), mealTotals(days[day])).map((m) => m.key);
  for (const e of items) if (e.kind === 'food' && !ids.includes(mealOf(e)) && mealOf(e) !== WILD) ids.push(mealOf(e));
  // meals shown only when picked from + Add meal (skipped meals, Went wild) or when they hold food
  const [extra, setExtra] = useState<{ day: string; keys: string[] }>({ day, keys: [] });
  const [picking, setPicking] = useState(false);
  const extraKeys = extra.day === day ? extra.keys : [];
  const hidden = planList(mealPlanOf(rawProfile, meals, day)).filter((m) => !ids.includes(m.key) && !extraKeys.includes(m.key));
  for (const m of planList(mealPlanOf(rawProfile, meals, day))) if (extraKeys.includes(m.key) && !ids.includes(m.key)) ids.push(m.key);
  const hasWild = items.some((e) => e.kind === 'food' && mealOf(e) === WILD);
  if (hasWild || extraKeys.includes(WILD)) ids.push(WILD);
  const addable = [...hidden.map((m) => ({ key: m.key as string, label: m.label })),
    ...(rawProfile?.wentWild !== false && !ahead && !ids.includes(WILD) ? [{ key: WILD, label: 'Went wild' }] : [])];
  const pick = (k: string) => { setExtra({ day, keys: [...extraKeys, k] }); setPicking(false); setOpen(k); };
  const groups = [
    ...ids.map((m) => ({ key: m, title: mealLabel(m, meals), sign: '+', color: C.coral, items: items.filter((e) => e.kind === 'food' && mealOf(e) === m) })),
    ...(ahead ? [] : [{ key: 'exercise', title: 'Exercise', sign: '−', color: C.glow, items: items.filter((e) => e.kind === 'exercise') }]),
  ];
  const addCat = (
    <View style={{ marginBottom: 10 }}>
      <Pressable onPress={() => setPicking(!picking)} accessibilityRole="button" accessibilityState={{ expanded: picking }}
        style={(st) => ({ borderWidth: 1, borderStyle: 'dashed', borderColor: picking || hov(st) ? C.coral : C.line, borderRadius: 14, minHeight: 44, alignItems: 'center', justifyContent: 'center' })}>
        <Text style={{ color: picking ? C.coral : C.dim, fontSize: 15, fontWeight: '600' }}>{picking ? 'Done' : '+ Add meal'}</Text>
      </Pressable>
      {picking && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {addable.map((c) => (
            <Pressable key={c.key} onPress={() => pick(c.key)} accessibilityRole="button" accessibilityLabel={`Add ${c.label}`}
              style={(st) => ({ paddingHorizontal: 12, minHeight: 38, justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: hov(st) ? C.coral : C.line })}>
              <Text style={{ color: C.ink, fontSize: 14, fontWeight: '600' }}>{c.label}</Text>
            </Pressable>
          ))}
          <Pressable onPress={() => router.navigate('/settings')} accessibilityRole="link"
            style={(st) => ({ paddingHorizontal: 12, minHeight: 38, justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: hov(st) ? C.coral : C.line })}>
            <Text style={{ color: C.dim, fontSize: 14, fontWeight: '600' }}>+ New meal in Settings</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
  return (
    <View>
      {groups.map((g) => {
        const on = open === g.key;
        const total = g.items.reduce((a, e) => a + e.kcal, 0);
        return (
          <View key={g.key}>
            {g.key === 'exercise' && addCat}
            <View ref={(r) => dz?.card(g.key, r as never)} style={{ backgroundColor: C.panel, borderColor: dz?.drag?.over === g.key ? C.ink : C.line, borderWidth: 1, borderRadius: 14, padding: 12, marginBottom: 10 }}>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Text style={{ fontFamily: F.digits, fontSize: 17, color: C.ink }}>{g.title}</Text>
                <View style={[s.row, { gap: 10 }]}>
                  {g.items.length > 0 && <Text style={{ fontFamily: F.digits, fontSize: 16, color: g.color }}>{g.sign}{fmt(total)}</Text>}
                  {g.items.length === 0 && skips.some((x) => x.key === g.key) && (
                    <View style={[s.row, { gap: 6 }]}>
                      <Text style={[s.dim, { fontSize: 14 }]}>Skipped ·</Text>
                      <Pressable onPress={() => setPrefs({ skipped: { day, items: skips.filter((x) => x.key !== g.key) } })} accessibilityRole="button" accessibilityLabel={`Undo skipping ${g.title}`} hitSlop={8}>
                        {(st) => <Text style={{ color: hov(st) ? C.ink : C.dim, fontSize: 14, fontWeight: '600', textDecorationLine: 'underline' }}>Undo</Text>}
                      </Pressable>
                    </View>
                  )}
                  {g.key !== 'exercise' && g.key !== WILD && g.items.length > 0 && (() => {
                    const r = recipeFor(g.items);
                    return <StarButton on={!!r} icon={<SoupIcon on={!!r} />} label={r ? `Remove ${g.title} recipe` : `Save ${g.title} as a recipe`}
                      onPress={() => {
                        if (r) { removeRecipe(r.id); setSaved({ key: g.key, msg: `Removed recipe “${r.name}”.` }); return; }
                        const name = `${g.title}, ${shortDate(day)}`;
                        if (saveMealRecipe(name, g.items)) setSaved({ key: g.key, msg: `Saved as recipe “${name}”. Rename it in My foods.` });
                      }} />;
                  })()}
                  <Pressable onPress={() => setOpen(on ? null : g.key)} accessibilityRole="button" accessibilityState={{ expanded: on }} accessibilityLabel={on ? 'Done' : `Add to ${g.title}`}
                    style={(st) => ({ minHeight: 36, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: on || hov(st) ? g.color : C.line, justifyContent: 'center' })}>
                    <Text style={{ color: g.color, fontWeight: '600', fontSize: 14 }}>{on ? 'Done' : '+ Add'}</Text>
                  </Pressable>
                </View>
              </View>
              {saved?.key === g.key && <Notice text={saved.msg} color={g.key === WILD ? C.coral : C.dim} onClear={() => setSaved(null)} />}
              {on && g.key === WILD && <WentWild day={day} onDone={(m) => { setOpen(null); setSaved({ key: WILD, msg: m }); }} />}
              {on && g.key !== WILD && (g.key === 'exercise' ? <View style={{ marginTop: 8 }}><ExerciseSearch day={day} /></View> : <View style={{ marginTop: 8 }}><FoodSearch meal={g.key as Meal} day={day} plan={planMode(g.key)} /></View>)}
              {g.key !== 'exercise' && g.key !== WILD && <PlannedRows day={day} meal={g.key as Meal} />}
              {g.items.length > 0 && (
                <View style={BLOCK}>
                  {g.items.map((e) => <EntryRow key={e.id} day={day} entry={e} card={g.key} inset />)}
                </View>
              )}
            </View>
          </View>
        );
      })}
      {!ahead && <>
      <SideCard title="Biometrics" color={C.blue} open={open === 'bio'} toggle={() => setOpen(open === 'bio' ? null : 'bio')}
        form={<Biometrics day={day} today={days[day]} compact />} rows={<BioRows day={day} log={days[day]} />} />
      <SideCard title="Notes" color={C.yellow} open={open === 'notes'} toggle={() => setOpen(open === 'notes' ? null : 'notes')}
        form={<Notes day={day} log={days[day]} compact />} rows={<NoteRows day={day} log={days[day]} />} />
      </>}
    </View>
  );
}

/** A Report log card for Biometrics or Notes: same look as the meal and exercise cards. */
function SideCard({ title, color, open, toggle, form, rows }: { title: string; color: string; open: boolean; toggle: () => void; form: React.ReactNode; rows: React.ReactNode }) {
  return (
    <View style={{ backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 14, padding: 12, marginBottom: 10 }}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Text style={{ fontFamily: F.digits, fontSize: 17, color: C.ink }}>{title}</Text>
        <Pressable onPress={toggle} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={open ? 'Done' : `Add to ${title}`}
          style={(st) => ({ minHeight: 36, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: open || hov(st) ? color : C.line, justifyContent: 'center' })}>
          <Text style={{ color, fontWeight: '600', fontSize: 14 }}>{open ? 'Done' : '+ Add'}</Text>
        </Pressable>
      </View>
      {open && <View style={{ marginTop: 8 }}>{form}</View>}
      {rows}
    </View>
  );
}

function DayReport({ day, setDay, todayK }: { day: string; setDay: (k: string) => void; todayK: string }) {
  const { profile, days, burn, updateEntry } = useStore();
  if (!profile) return null;
  const log = days[day];
  const entries = log?.entries ?? [];
  const food = eaten(log);
  const moved = exercised(log);
  const budget = dailyBurn(withBurn(profile, burn, day)) - planTargets(profile, days, todayK, new Date()).targetOn(day);
  const goal = targets(profile, budget);
  const { totals, foodKcal, coveredKcal } = dayNutrition(entries);
  const coverage = foodKcal ? coveredKcal / foodKcal : 0;
  const split = macroSplit(totals);
  const title = day === todayK ? 'Today' : day === addDays(todayK, -1) ? 'Yesterday' : day === addDays(todayK, 1) ? 'Tomorrow' : longDate(day);
  const ahead = day > todayK;
  const nav = (label: string, to: string, disabled = false) => (
    <Pressable onPress={() => setDay(to)} disabled={disabled} accessibilityRole="button" accessibilityLabel={label}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : 1 }}>
      <Text style={{ color: C.ink, fontSize: 24 }}>{label === 'Previous day' ? '‹' : '›'}</Text>
    </Pressable>
  );
  return (
    <>
      <View style={[s.row, { justifyContent: 'space-between', marginBottom: 8 }]}>
        {nav('Previous day', addDays(day, -1))}
        <Text style={s.h1}>{title}</Text>
        {nav('Next day', addDays(day, 1), day > todayK)}
      </View>
      {ahead && <Text style={[s.dim, { textAlign: 'center' }]}>Plan food ahead. It counts once you tap Ate it.</Text>}
      {!ahead && <View style={[s.card, { flexDirection: 'row', justifyContent: 'space-around' }]}>
        {[
          { label: 'Eaten', value: food ? `+${fmt(food)}` : '0', color: C.coral },
          { label: 'Burned (exercise)', value: moved ? `−${fmt(moved)}` : '0', color: C.glow },
          { label: 'Net', value: fmt(food - moved), color: C.ink },
        ].map((x) => (
          <View key={x.label} style={{ alignItems: 'center' }}>
            <Text style={{ fontFamily: F.digits, fontSize: 22, color: x.color, fontVariant: ['tabular-nums'] }}>{x.value}</Text>
            <Text style={s.dim}>{x.label}</Text>
          </View>
        ))}
      </View>}
      {fastBrokenOn(days, day) != null && <Text style={[s.dim, { marginTop: 8, textAlign: 'center' }]}>Fasted {fastLabel(fastBrokenOn(days, day)!)} before the first food</Text>}
      <Text style={s.h2}>Log</Text>
      <DragZone onDrop={(id, card, i) => { const p = dropEntry(log?.entries ?? [], id, card, i); if (p) updateEntry(day, id, p); }}>
        <DayLogCards key={day} day={day} />
      </DragZone>
      {!ahead && <Text style={s.h2}>Nutrients</Text>}
      {!ahead && foodKcal > 0 && (
        <Text style={[s.dim, { marginBottom: 6 }]}>
          {coverage >= 0.995
            ? 'Every food this day has nutrient data.'
            : `Nutrient data covers ${Math.round(coverage * 100)}% of this day’s calories. Foods you type in by hand count toward calories only, so the real totals are higher.`}
        </Text>
      )}
      {ahead ? null : foodKcal > 0 ? <NutrientBlock totals={totals} goal={goal} split={split} kcal={food} /> : <Text style={s.dim}>Log foods from search to see protein, vitamins and minerals.</Text>}
    </>
  );
}

function phasesOf(p: Profile, kind: PhaseKind, todayK: string): Phase[] {
  const all = [...(p.pastPhases ?? []), p.phase].filter((ph): ph is Phase => !!ph && kindOf(ph) === kind && ph.start <= todayK);
  const seen = new Set<string>();
  return all.filter((ph) => (seen.has(ph.start) ? false : (seen.add(ph.start), true))).sort((a, b) => (a.start < b.start ? 1 : -1));
}

function Sum({ value, label }: { value: string; label: string }) {
  return (
    <View style={[s.card, { flexGrow: 1, flexBasis: '45%', minWidth: 140, paddingVertical: 10 }]}>
      <Text style={{ fontFamily: F.digits, fontSize: 20, color: C.ink }}>{value}</Text>
      <Text style={s.dim}>{label}</Text>
    </View>
  );
}

function RangeReport({ range, todayK, openDay }: { range: Exclude<Range, 'day'>; todayK: string; openDay: (k: string) => void }) {
  const { profile: p, days, burn } = useStore();
  const [phaseSel, setPhaseSel] = useState(0);
  const [cStart, setCStart] = useState(addDays(todayK, -14));
  const [cEnd, setCEnd] = useState(addDays(todayK, -1));
  const [showAll, setShowAll] = useState(false);
  if (!p) return null;
  const now = new Date();
  const yesterday = addDays(todayK, -1);
  const kind: PhaseKind | null = range === 'cut' || range === 'bulk' ? range : null;
  let phaseCard: React.ReactNode = null;
  let pp: ReturnType<typeof phaseProgress> = null;
  let start: string, end: string;

  if (kind) {
    const list = phasesOf(p, kind, todayK);
    if (!list.length) {
      return (
        <View style={[s.card, { marginTop: 12, gap: 10 }]}>
          <Text style={s.body}>No {kind}s yet. Start one under Settings, Configuration, and its days show here.</Text>
          <Button label="Go to Settings" onPress={() => router.navigate('/settings')} />
        </View>
      );
    }
    const ph = list[Math.min(phaseSel, list.length - 1)];
    pp = phaseProgress({ ...p, plan: kind, phase: ph }, days, todayK, now);
    // re-bank finished days against the burn in effect each day, so the card agrees with the stats below
    let adj = 0;
    const sg = kind === 'bulk' ? -1 : 1;
    for (let k = ph.start; k <= ph.end && k < todayK; k = addDays(k, 1)) {
      const a1 = endOfDayAssumed({ ...p, deficitTarget: 0 }, days[k]);
      const a2 = endOfDayAssumed({ ...withBurn(p, burn, k), deficitTarget: 0 }, days[k]);
      if (a1 && a2) adj += sg * (a1.value - a2.value);
    }
    if (pp) {
      const c = { ...pp.progress, achieved: pp.progress.achieved + adj, ahead: pp.progress.ahead + adj };
      const pct = Math.max(0, Math.min(100, (c.achieved / c.total) * 100));
      const color = c.done ? (c.achieved >= c.total ? C.glow : C.teal) : c.ahead >= 0 ? C.glow : C.teal;
      phaseCard = (
        <>
          {list.length > 1 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
              {list.map((x, i) => {
                const on = x === ph;
                return (
                  <Pressable key={x.start} onPress={() => setPhaseSel(i)} accessibilityRole="radio" accessibilityState={{ checked: on }}
                    style={{ borderWidth: 1, borderColor: on ? C.ink : C.line, backgroundColor: on ? C.line : 'transparent', borderRadius: 12, paddingHorizontal: 12, minHeight: 36, justifyContent: 'center' }}>
                    <Text style={{ color: C.ink, fontSize: 14 }}>{shortDate(x.start)} – {shortDate(x.end)}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
          <View style={[s.card, { marginTop: 12, gap: 6 }]}>
            <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'baseline' }]}>
              <Text style={{ fontFamily: F.digits, fontSize: 18, color: C.ink }}>{kind === 'cut' ? 'Cut' : 'Bulk'}: {kind === 'bulk' ? 'gain' : 'lose'} {ph.lbs} lb</Text>
              <Text style={s.dim}>{c.done ? 'Finished' : todayK < ph.start ? 'Starts soon' : `Day ${c.day} of ${c.days}`}</Text>
            </View>
            <Text style={s.body}>
              {fmt(c.achieved)} of {fmt(c.total)} calories banked ({pct.toFixed(0)}%), about {(Math.max(0, c.achieved) / KCAL_PER_LB).toFixed(1)} of {ph.lbs} lb.
              {c.done ? '' : ` ${Math.abs(c.ahead) < 50 ? 'On pace.' : `${fmt(Math.abs(c.ahead))} ${c.ahead >= 0 ? 'ahead of' : 'behind'} pace.`}`}
            </Text>
            <View style={{ height: 10, borderRadius: 5, backgroundColor: C.track, overflow: 'hidden' }}>
              <View style={{ width: `${pct}%`, height: '100%', backgroundColor: color }} />
            </View>
          </View>
        </>
      );
    }
    start = ph.start;
    end = ph.end < yesterday ? ph.end : yesterday;
    if (start > end) {
      return (
        <>
          {phaseCard}
          <Text style={[s.dim, { marginTop: 12 }]}>This {kind} started today. Its days show here from tomorrow.</Text>
        </>
      );
    }
  } else if (range === 'custom') {
    start = cStart;
    end = cEnd;
  } else {
    const n = { week: 7, month: 30, year: 365 }[range as 'week' | 'month' | 'year'];
    start = addDays(todayK, -n);
    end = yesterday;
  }

  const custom = range === 'custom' && (
    <View style={[s.row, { flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 12 }]}>
      <DateField label="From" value={cStart} onChange={setCStart} max={todayK} />
      <DateField label="To" value={cEnd} onChange={setCEnd} min={cStart} max={todayK} />
    </View>
  );
  const valid = isKey(start) && isKey(end) && start <= end && end <= todayK && daysInclusive(start, end) <= 1100;
  if (!valid) {
    return (
      <>
        {custom}
        <Text style={[s.dim, { marginTop: 12, color: C.coral }]}>Pick a start date on or before the end date, ending today at the latest.</Text>
      </>
    );
  }

  const nice = (k: string) => parseKey(k).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: parseKey(k).getFullYear() === now.getFullYear() ? undefined : 'numeric' });
  const title = { week: 'Past 7 days', month: 'Past 30 days', year: 'Past 365 days', custom: 'Custom range', cut: 'Days of this cut', bulk: 'Days of this bulk' }[range];
  const pOn = planTargets(p, days, todayK, now).profileOn;
  const trend = trendWeights(days);
  type Row = { k: string; d?: DayLog; target: number; v: number | null; eaten: number; ex: number; burn: number; net: number | null; grade: string | null };
  const rows: Row[] = [];
  for (let k = start; k <= end; k = addDays(k, 1)) {
    const d = days[k];
    const pk = withBurn(pp ? { ...p, deficitTarget: pp.targets[k] ?? 0 } : pOn(k), burn, k);
    const target = pk.deficitTarget;
    const v = k === todayK ? (hasFood(d) ? todayClock(pk, d, now).value : null) : endOfDayLogged(pk, d);
    rows.push({ k, d, target, v, eaten: eaten(d), ex: exercised(d), burn: dailyBurn(pk), net: v == null ? null : netVsBurn(v, target), grade: v == null ? null : dayGrade(v, target) });
  }
  const logged = rows.filter((r) => r.v != null);
  const L = logged.length, N = rows.length;
  const ate = rows.filter((r) => isLogged(r.d));
  const LA = ate.length;
  const avg = (xs: Row[], f: (r: Row) => number) => (xs.length ? xs.reduce((a, r) => a + f(r), 0) / xs.length : 0);
  const hits = logged.filter((r) => r.grade === 'goal').length;
  const avgNet = avg(logged, (r) => r.net ?? 0);
  const avgTarget = avg(logged.length ? logged : rows, (r) => r.target);
  const totalDef = -logged.reduce((a, r) => a + (r.net ?? 0), 0);
  const tKeys = Object.keys(trend).filter((k) => k >= addDays(start, -1) && k <= end).sort();
  const wChange = tKeys.length > 1 ? trend[tKeys[tKeys.length - 1]] - trend[tKeys[0]] : null;

  // one bar a day, or a week for ranges over 90 days, counted back from the last day
  const size = N > 90 ? 7 : 1;
  const bars: NetBar[] = [];
  for (let e = rows.length; e > 0; e -= size) {
    const grp = rows.slice(Math.max(0, e - size), e);
    const lg = grp.filter((r) => r.v != null);
    if (!lg.length) {
      bars.unshift({ k: grp[0].k, val: null });
      continue;
    }
    const v = avg(lg, (r) => r.v ?? 0), t = avg(lg, (r) => r.target);
    bars.unshift({ k: grp[0].k, val: netVsBurn(v, t), color: gradeColor(dayGrade(v, t)) });
  }

  const mo = maintenanceOver(days, trend, start, end);
  const series = burnSeries(days, p, end);
  const pts = Object.keys(series).filter((k) => k >= start && k <= end && series[k].ready).sort().map((k) => ({ k, v: series[k].burn }));
  const formula = formulaBurn(p);
  const locked = !burn?.unlocked;
  const enough = !locked && mo.burn != null && mo.logged >= 7 && mo.weighIns >= 4;
  const goodData = mo.logged >= mo.span * 0.8 && mo.weighIns >= mo.span * 0.5;

  const entries = ate.flatMap((r) => r.d?.entries ?? []);
  const nut = dayNutrition(entries);
  const avgTotals: Nutrients = Object.fromEntries(Object.entries(nut.totals).map(([k, v]) => [k, (v ?? 0) / Math.max(1, LA)]));
  const budget = avg(ate, (r) => r.burn - r.target);

  const list = [...rows].reverse();
  const shown = N > 31 && !showAll ? [] : list;
  const cols = { flex: 1, fontSize: 14, fontVariant: ['tabular-nums' as const] };

  return (
    <>
      {phaseCard}
      {custom}
      <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'baseline', marginTop: 14 }]}>
        <Text style={[s.h2, { marginTop: 0, marginBottom: 0 }]}>{title}</Text>
        <Text style={s.dim}>{nice(start)} – {nice(end)}{range !== 'custom' && end === yesterday ? ', not counting today' : ''}</Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
        <Sum value={`${LA} of ${N}`} label="days logged" />
        <Sum value={L ? `${hits} of ${L}` : '—'} label="logged days hit the goal" />
        {avgTarget < 0 ? (
          <Sum value={L ? (avgNet >= 0 ? fmt(avgNet) : `${fmt(-avgNet)} under`) : '—'} label={`average surplus a day (target ${fmt(Math.abs(avgTarget))})`} />
        ) : (
          <Sum value={L ? (avgNet <= 0 ? fmt(-avgNet) : `${fmt(avgNet)} over`) : '—'} label={`average deficit a day (target ${fmt(Math.abs(avgTarget))})`} />
        )}
        <Sum value={L ? `${totalDef >= 0 ? '' : '+'}${(Math.abs(totalDef) / KCAL_PER_LB).toFixed(1)} lb` : '—'} label={`${totalDef >= 0 ? 'lost' : 'gained'} by the log (${fmt(Math.abs(totalDef))} kcal)`} />
        <Sum value={LA ? fmt(avg(ate, (r) => r.eaten)) : '—'} label="eaten a logged day" />
        <Sum value={LA ? fmt(avg(ate, (r) => r.ex)) : '—'} label="exercise a logged day" />
        <Sum value={String(rows.filter((r) => r.d?.weightLb).length)} label="weigh-ins" />
        <Sum value={locked ? 'locked' : wChange != null ? `${wChange <= 0 ? '−' : '+'}${Math.abs(wChange).toFixed(1)} lb` : '—'} label={locked ? 'trend weight (after 2 weeks)' : 'trend weight change'} />
      </View>

      <View style={[s.card, { marginTop: 12 }]}>
        <Text style={[s.dim, { color: C.ink, fontWeight: '700' }]}>{size > 1 ? 'Net vs your burn, by week' : 'Net vs your burn each day'}</Text>
        <Text style={s.dim}>
          {size > 1 ? `Each bar is one week (${bars.length} in all): the average a day across the days you logged that week. ` : 'Each bar is one day. '}
          Above zero is a surplus, below is a deficit. Green hit the goal, teal was still a deficit, coral was a surplus.
        </Text>
        <NetChart bars={bars} week={size > 1} />
      </View>

      <Text style={s.h2}>Your maintenance</Text>
      <View style={[s.card, { gap: 8 }]}>
        {enough && mo.burn != null ? (
          <>
            <View style={[s.row, { gap: 18, alignItems: 'flex-end', flexWrap: 'wrap' }]}>
              <View>
                <Text style={{ fontFamily: F.digits, fontSize: 30, color: C.glow }}>{fmt(mo.burn)}</Text>
                <Text style={s.dim}>calories a day, measured</Text>
              </View>
              <View>
                <Text style={{ fontFamily: F.digits, fontSize: 20, color: C.dim }}>{fmt(formula)}</Text>
                <Text style={s.dim}>the formula’s guess</Text>
              </View>
            </View>
            <Text style={s.dim}>
              You ate {fmt(mo.intake)} a day on logged days (after logged exercise), and your trend weight {mo.lostLb >= 0 ? 'fell' : 'rose'} {Math.abs(mo.lostLb).toFixed(1)} lb, which is {fmt(Math.abs(mo.deficit))} a day {mo.deficit >= 0 ? 'under' : 'over'} what you burned. So your body burned about {fmt(mo.burn)} a day: {fmt(Math.abs(mo.burn - formula))} {mo.burn < formula ? 'less' : 'more'} than the formula says.
            </Text>
          </>
        ) : locked ? (
          <Text style={s.body}>{unlockNote(burn)} Until then the app uses the formula, {fmt(formula)} a day.</Text>
        ) : (
          <Text style={s.body}>Not enough data in this range yet.</Text>
        )}
        {!locked && <Text style={[s.dim, { color: goodData ? C.dim : C.orange }]}>
          Based on {mo.logged} of {mo.span} days logged and {mo.weighIns} weigh-ins.{' '}
          {mo.logged < mo.span * 0.8 ? 'Log more days for a sharper number: missed days and snacks make it look higher than it is.' : mo.weighIns < mo.span * 0.5 ? 'Weigh in most mornings for a sharper number.' : 'Good data.'}
        </Text>}
        {!locked && pts.length > 1 && (
          <>
            <Text style={[s.dim, { color: C.ink, fontWeight: '700', marginTop: 6 }]}>Measured burn over this period</Text>
            <Text style={s.dim}>Green is your measured burn, day by day. The dashed line is the formula.</Text>
            <BurnChart pts={pts} formula={formula} />
          </>
        )}
        <TrendExplainer />
      </View>

      {LA > 0 && nut.foodKcal > 0 && (
        <>
          <Text style={s.h2}>Nutrients, daily average</Text>
          {nut.coveredKcal / nut.foodKcal < 0.995 && (
            <Text style={[s.dim, { marginBottom: 6 }]}>Nutrient data covers {Math.round((nut.coveredKcal / nut.foodKcal) * 100)}% of the calories in this range.</Text>
          )}
          <NutrientBlock totals={avgTotals} goal={targets(p, budget)} split={macroSplit(avgTotals)} kcal={nut.foodKcal / LA} average />
        </>
      )}

      <Text style={s.h2}>Days</Text>
      {N > 31 && <Button label={showAll ? 'Hide days' : `Show all ${N} days`} onPress={() => setShowAll(!showAll)} style={{ alignSelf: 'flex-start', marginBottom: 8 }} />}
      {shown.length > 0 && (
        <View style={[s.row, { paddingHorizontal: 10, paddingVertical: 6 }]}>
          {['Day', 'Eaten', 'Exercise', 'Result'].map((h) => <Text key={h} style={[s.dim, { flex: 1, fontSize: 13, fontWeight: '700' }]}>{h}</Text>)}
        </View>
      )}
      {shown.map((r) => (
        <Pressable key={r.k} onPress={() => openDay(r.k)} accessibilityRole="button" accessibilityLabel={`Open ${longDate(r.k)}`}
          style={(st) => [s.row, { paddingHorizontal: 10, minHeight: 44, borderBottomWidth: 1, borderBottomColor: C.line, backgroundColor: hov(st) ? C.panel : 'transparent' }]}>
          <Text style={[cols, { color: C.ink }]}>{longDate(r.k)}</Text>
          <Text style={[cols, { color: C.coral }]}>{r.eaten ? `+${fmt(r.eaten)}` : '—'}</Text>
          <Text style={[cols, { color: C.glow }]}>{r.ex ? `−${fmt(r.ex)}` : '—'}</Text>
          <Text style={[cols, { color: gradeColor(r.grade) }]}>
            {r.net == null ? (r.d?.status === 'skip' ? 'left out' : 'not logged') : r.net <= 0 ? `${fmt(-r.net)} def.` : `${fmt(r.net)} over`}
          </Text>
        </Pressable>
      ))}
      <Text style={[s.dim, { marginTop: 6, fontSize: 13 }]}>Tap a day to open it and add or edit what you ate.</Text>
    </>
  );
}

export default function ReportScreen() {
  useThemeMode(); // re-render on light/dark switch
  const { profile } = useStore();
  const locked = useScrollLock();
  const todayK = todayKey(profile);
  const [range, setRange] = useState<Range>('day');
  const [day, setDay] = useState(todayK);
  // Calendar's "Open in Report" sends a day (t forces a re-open of the same day)
  const params = useLocalSearchParams<{ day?: string; t?: string }>();
  useEffect(() => {
    if (params.day && /^\d{4}-\d{2}-\d{2}$/.test(params.day) && params.day <= todayK) { setDay(params.day); setRange('day'); }
  }, [params.day, params.t]);

  if (!profile) {
    return (
      <SafeAreaView style={s.screen}>
        <ScrollView contentContainerStyle={s.scroll}>
          <Text style={s.h1}>Report</Text>
          <View style={[s.card, { marginTop: 16, gap: 10 }]}>
            <Text style={s.body}>Set up your stats first, then your daily log and nutrients show here.</Text>
            <Button label="Set up my clock" primary onPress={() => router.navigate('/settings')} />
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" scrollEnabled={!locked}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }} style={{ marginBottom: 12 }}>
          <Segmented value={range} options={RANGES} onChange={setRange} />
        </ScrollView>
        {range === 'day' ? (
          <DayReport day={day} setDay={setDay} todayK={todayK} />
        ) : (
          <RangeReport range={range} todayK={todayK} openDay={(k) => { setDay(k); setRange('day'); }} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

