import { router, useLocalSearchParams } from 'expo-router';
import { createElement, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { addDays, checkProfile, checkStats, dailyBurn, formulaBurn, formulaParts, KCAL_PER_LB, parseKey, todayKey, latestWeight, type BurnMode, type Profile, type Sex } from '@/core/clock';
import { mealPlanOf, NEW_MEAL_SLOT, planList, reorderTimes, type MealSlot, type PlanMeal } from '@/core/mealplan';
import { checkGoal, checkPhase, daysInclusive, impliedGoalDate, phaseKind, planTargets, type Phase, type PhaseKind, type Plan } from '@/core/plan';
import { useStore } from '@/data/store';
import { supabase } from '@/lib/supabase';
import { DEFAULT_FLOW } from '@/core/mealplan';
import { FlowSelect, OverflowSelect } from '@/ui/Flow';
import { Button, Segmented } from '@/ui/Button';
import { Confirm } from '@/ui/Confirm';
import { DragZone, Grip, useDrag } from '@/ui/DragSort';
import { CronometerImport } from '@/ui/CronometerImport';
import { DateField } from '@/ui/DateField';
import { unlockNote } from '@/core/burn';
import { TrendExplainer } from '@/ui/TrendExplainer';
import { notifySupported, useNotifySetting } from '@/ui/notify';
import { C, F, fmt, hov, s, useThemeMode } from '@/ui/theme';

const ACTIVITY = [
  { value: '1.2', label: 'Mostly sitting (desk job)' },
  { value: '1.375', label: 'On your feet some of the day' },
  { value: '1.55', label: 'On your feet most of the day' },
  { value: '1.725', label: 'Physical job (on the move all day)' },
];

function Field({ label, value, onChange, kb = 'decimal-pad' }: { label: string; value: string; onChange: (v: string) => void; kb?: 'decimal-pad' | 'number-pad' }) {
  return (
    <View style={{ flex: 1, minWidth: 140, gap: 4 }}>
      <Text style={s.dim}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} keyboardType={kb} style={s.input} accessibilityLabel={label} />
    </View>
  );
}

const DESCRIBE: Record<Plan, string> = {
  goal: 'Pick a goal weight and a date. The daily deficit is worked out from them, and it adjusts as your weight trend moves.',
  cut: 'A dated cut: the pounds to lose become one calorie bank. Each day’s target is what’s left divided by the days left, so an off day spreads out instead of failing.',
  bulk: 'A dated bulk: the pounds to gain become one calorie surplus to bank, spread evenly. Eating under your burn pushes a little more onto the days ahead.',
  maintain: 'The clock aims for your burn each day, so it simply shows whether you’re in a deficit or a surplus.',
};

/** Settings > Mode: goal weight, cut, bulk or maintain. A cut or bulk keeps its dates whichever mode is showing. */
function PlanSection() {
  const { profile: p, days, setPlan } = useStore();
  const todayK = todayKey(p);
  const [choice, setChoice] = useState<Plan>(p?.plan ?? 'goal');
  const [editing, setEditing] = useState(false);
  if (!p) return null;
  const ph = p.phase ?? null;
  const kindOf = phaseKind(ph);
  const running = !!ph && todayK >= ph.start && todayK <= ph.end;
  const upcoming = !!ph && todayK < ph.start;
  const live = running || upcoming;
  const date = (k: string) => parseKey(k).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

  const pick = (v: Plan) => {
    setChoice(v);
    setEditing(false);
    // Cut or bulk switches on right away when that phase exists; otherwise it waits for "Start"
    if ((v !== 'cut' && v !== 'bulk') || (live && kindOf === v)) setPlan(v);
  };
  const phaseChoice = choice === 'cut' || choice === 'bulk' ? choice : null;
  const hasThis = phaseChoice && live && kindOf === phaseChoice;

  return (
    <>
      <Text style={s.h2}>Mode</Text>
      <Segmented
        value={choice}
        onChange={pick}
        options={[{ value: 'goal', label: 'Goal' }, { value: 'cut', label: 'Cut' }, { value: 'bulk', label: 'Bulk' }, { value: 'maintain', label: 'Maintain' }]}
      />
      <Text style={[s.dim, { marginTop: 8 }]}>{DESCRIBE[choice]}</Text>
      {!phaseChoice && live && (
        <Text style={[s.dim, { marginTop: 8, color: C.glow }]}>
          Your {ph!.lbs} lb {kindOf} ({date(ph!.start)} – {date(ph!.end)}) is still on and counts every day. Switch back to {kindOf === 'cut' ? 'Cut' : 'Bulk'} anytime to see it.
        </Text>
      )}
      {hasThis && !editing && (
        <View style={[s.card, { marginTop: 10, gap: 8 }]}>
          <Text style={s.body}>
            {kindOf === 'cut' ? 'Losing' : 'Gaining'} {ph!.lbs} lb, {date(ph!.start)} – {date(ph!.end)}{upcoming ? ' (starts soon)' : ''}.
          </Text>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            <Button label="Change it" onPress={() => setEditing(true)} />
            <Button
              label={`End the ${kindOf} now`}
              onPress={() => {
                const yesterday = addDays(todayK, -1);
                setPlan('maintain', yesterday >= ph!.start ? { ...ph!, end: yesterday } : null);
                setChoice('maintain');
              }}
            />
          </View>
        </View>
      )}
      {choice === 'goal' && <GoalForm onSaved={() => { if (p.plan !== 'goal') setPlan('goal'); }} />}
      {phaseChoice && (!hasThis || editing) && (
        <PhaseForm
          kind={phaseChoice}
          existing={hasThis ? ph : null}
          replacing={live && kindOf !== phaseChoice ? ph : null}
          onCancel={hasThis ? () => setEditing(false) : undefined}
          onSave={(next) => {
            setPlan(phaseChoice, { ...next, kind: phaseChoice, startWeightLb: hasThis ? ph!.startWeightLb : latestWeight(p, days, todayK).lb });
            setEditing(false);
          }}
        />
      )}
    </>
  );
}

/** Goal mode: goal weight and date; shows the daily deficit they work out to. */
function GoalForm({ onSaved }: { onSaved: () => void }) {
  const { profile: p, days, setGoal } = useStore();
  const todayK = todayKey(p);
  // From the latest actual weigh-in (today's entry wins over older imported ones)
  const last = p ? latestWeight(p, days, todayK) : { lb: 0, day: null };
  const from = last.lb;
  const [goal, setGoalLb] = useState(p ? String(p.goalLb) : '');
  const [date, setDate] = useState(p?.goalDate ?? (p ? impliedGoalDate(p, from, todayK) : addDays(todayK, 83)));
  const [msg, setMsg] = useState('');
  if (!p) return null;
  const g = Number(goal);
  const check = checkGoal(p, g, date, from, todayK);
  const changed = g !== p.goalLb || date !== (p.goalDate ?? '');
  return (
    <View style={[s.card, { marginTop: 10, gap: 10 }]}>
      <View style={[s.row, { flexWrap: 'wrap', alignItems: 'flex-end' }]}>
        <Field label="Goal weight (lb)" value={goal} onChange={(v) => { setGoalLb(v); setMsg(''); }} />
        <DateField label="Goal date" value={date} onChange={(v) => { setDate(v); setMsg(''); }} min={addDays(todayK, 7)} />
      </View>
      {check.ok ? (
        <View style={[s.row, { flexWrap: 'wrap', gap: 14 }]}>
          <View>
            <Text style={{ fontFamily: F.digits, fontSize: 26, color: C.glow, fontVariant: ['tabular-nums'] }}>{fmt(check.perDay)}</Text>
            <Text style={s.dim}>daily deficit</Text>
          </View>
          <Text style={[s.dim, { flex: 1, minWidth: 180 }]}>
            {(from - g).toFixed(1)} lb from your {last.day === todayK ? 'weight today' : last.day ? `last weigh-in (${parseKey(last.day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })})` : 'current weight'} of {from.toFixed(1)} over {check.days} days: about {((check.perDay * 7) / KCAL_PER_LB).toFixed(1)} lb a week,
            eating about {fmt(dailyBurn(p) - check.perDay)} a day.
          </Text>
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <Text style={[s.dim, { color: C.coral }]}>{check.reason}</Text>
          {'earliest' in check && check.earliest && <Button label="Use the earliest safe date" onPress={() => setDate(check.earliest!)} />}
        </View>
      )}
      <Button
        label={changed || p.plan !== 'goal' ? 'Save goal' : 'Saved'}
        primary
        disabled={!check.ok || (!changed && p.plan === 'goal')}
        onPress={() => {
          if (!check.ok) return;
          setGoal(g, date, Math.max(1, check.perDay));
          onSaved();
          setMsg('Saved. The daily deficit updates as your weight trend moves.');
        }}
      />
      {!!msg && <Text style={s.dim}>{msg}</Text>}
    </View>
  );
}

/** Pounds plus dates: quick lengths, or type exact start and end dates. */
function PhaseForm({ kind, existing, replacing, onSave, onCancel }: {
  kind: PhaseKind; existing: Phase | null; replacing: Phase | null;
  onSave: (ph: { start: string; end: string; lbs: number }) => void; onCancel?: () => void;
}) {
  const { profile: p } = useStore();
  const todayK = todayKey(p);
  const [lbs, setLbs] = useState(existing ? String(existing.lbs) : kind === 'bulk' ? '5' : '10');
  const [start, setStart] = useState(existing?.start ?? todayK);
  const [end, setEnd] = useState(existing?.end ?? addDays(todayK, 12 * 7 - 1));
  if (!p) return null;
  const lb = Number(lbs);
  const check = checkPhase(p, kind, lb, start.trim(), end.trim());
  const weeksNow = /^\d{4}-\d{2}-\d{2}$/.test(start) && /^\d{4}-\d{2}-\d{2}$/.test(end) ? daysInclusive(start, end) / 7 : 0;
  const nice = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(k) ? parseKey(k).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : k);
  const word = kind === 'bulk' ? 'gain' : 'lose';
  return (
    <View style={[s.card, { marginTop: 10, gap: 10 }]}>
      <View style={s.row}>
        <Text style={[s.body, { flex: 1 }]}>Pounds to {word}</Text>
        <TextInput value={lbs} onChangeText={setLbs} keyboardType="decimal-pad" selectTextOnFocus accessibilityLabel={`Pounds to ${word}`}
          style={[s.input, { flexGrow: 0, flexShrink: 0, flexBasis: 84, width: 84 }]} />
      </View>
      <Text style={s.body}>Length</Text>
      <Chips
        value={Number.isInteger(weeksNow) ? weeksNow : -1}
        options={[4, 6, 8, 12, 16, 20, 24].map((w) => ({ value: w, label: `${w} weeks` }))}
        onChange={(w) => setEnd(addDays(/^\d{4}-\d{2}-\d{2}$/.test(start) ? start : todayK, w * 7 - 1))}
      />
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        <DateField label="Start date" value={start} onChange={setStart} />
        <DateField label="End date" value={end} onChange={setEnd} min={start} />
      </View>
      <Text style={[s.dim, { color: check.ok ? C.dim : C.coral }]}>
        {check.ok
          ? `${nice(start)} – ${nice(end)}, ${check.days} days. That’s ${fmt(check.total)} calories, about ${fmt(check.perDay)} a day${kind === 'bulk' ? ' over your burn' : ''}.${start < todayK ? ' Days already past count what you logged.' : ''}`
          : check.reason}
      </Text>
      {replacing && <Text style={[s.dim, { color: C.gold }]}>Starting this replaces your current {phaseKind(replacing)}.</Text>}
      <Button label={existing ? 'Save changes' : `Start the ${kind}`} primary disabled={!check.ok} onPress={() => onSave({ start: start.trim(), end: end.trim(), lbs: lb })} />
      {onCancel && <Button label="Cancel" onPress={onCancel} />}
    </View>
  );
}

function Chips({ value, options, onChange }: { value: number; options: { value: number; label: string }[]; onChange: (v: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="radio" accessibilityState={{ selected: on }}
            style={(st) => ({ minHeight: 40, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, justifyContent: 'center',
              borderColor: on ? C.ink : hov(st) ? C.dim : C.line, backgroundColor: on ? C.line : C.panel })}>
            <Text style={{ color: C.ink, fontSize: 14, fontWeight: on ? '600' : '400' }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

type StatsForm = { w: string; g: string; ft: string; inch: string; age: string; sex: Sex; act: string; gd: string; bf: string };

/** Your stats: first-run setup, and the Formula tab of Your burn. */
function StatsSection() {
  const store = useStore();
  const p = store.rawProfile;
  const [f, setF] = useState<StatsForm>(() => ({
    w: p ? String(p.weightLb) : '',
    g: p ? String(p.goalLb) : '',
    ft: p ? String(Math.floor(p.heightIn / 12)) : '',
    inch: p ? String(Math.round((p.heightIn % 12) * 10) / 10) : '',
    age: p ? String(p.age) : '',
    sex: (p?.sex ?? 'm') as Sex,
    act: String(p?.activity ?? 1.375),
    gd: p?.goalDate ?? addDays(todayKey(p), 83), // first setup only; later it's set in Mode
    bf: p?.bodyFat ? String(p.bodyFat) : '',
  }));
  const set = (k: keyof StatsForm) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const [saved, setSaved] = useState('');
  const bf = Number(f.bf);

  const base: Profile = {
    ...(p ?? {}),
    weightLb: Number(f.w), goalLb: p ? p.goalLb : Number(f.g), heightIn: Number(f.ft) * 12 + (Number(f.inch) || 0), age: Number(f.age), sex: f.sex,
    activity: Number(f.act), bodyFat: f.bf && bf >= 3 && bf <= 60 ? bf : null, deficitTarget: p?.deficitTarget ?? 500, burnOverride: p?.burnOverride ?? null,
    dayStartHour: p?.dayStartHour ?? 0, kitchenClose: null, plan: p?.plan ?? 'goal', phase: p?.phase ?? null,
    goalDate: p ? p.goalDate ?? null : f.gd,
  };
  // First setup: the goal weight and date set the daily deficit. Afterwards the goal lives in Mode.
  const firstGoal = !p ? checkGoal(base, base.goalLb, f.gd, base.weightLb, todayKey(null)) : null;
  const draft: Profile = firstGoal?.ok ? { ...base, deficitTarget: Math.max(1, firstGoal.perDay) } : base;
  const stats = checkStats(draft);
  const bfBad = !!f.bf && !(bf >= 3 && bf <= 60);
  const c = p
    ? stats.ok ? { ok: true as const, burn: formulaBurn(draft), note: undefined } : { ok: false as const, burn: formulaBurn(draft), reason: stats.reason }
    : !stats.ok ? { ok: false as const, burn: formulaBurn(draft), reason: stats.reason }
      : firstGoal && !firstGoal.ok ? { ok: false as const, burn: formulaBurn(draft), reason: firstGoal.reason }
        : checkProfile(draft);
  const fo = formulaParts(draft);

  return (
    <>
      <View style={[s.row, { flexWrap: 'wrap', alignItems: 'flex-end' }]}>
        <Field label="Current weight (lb)" value={f.w} onChange={set('w')} />
        {!p && <Field label="Goal weight (lb)" value={f.g} onChange={set('g')} />}
        {!p && <DateField label="Goal date" value={f.gd} onChange={set('gd')} />}
      </View>
      <View style={[s.row, { flexWrap: 'wrap', marginTop: 10 }]}>
        <Field label="Height (ft)" value={f.ft} onChange={set('ft')} kb="number-pad" />
        <Field label="Height (in)" value={f.inch} onChange={set('inch')} />
        <Field label="Age" value={f.age} onChange={set('age')} kb="number-pad" />
      </View>
      <View style={[s.row, { flexWrap: 'wrap', marginTop: 10, alignItems: 'flex-end' }]}>
        <Field label="Body fat % (optional)" value={f.bf} onChange={set('bf')} />
        <Text style={[s.dim, { flex: 1, minWidth: 200 }]}>
          From a DEXA scan, smart scale or calipers. If you know it, the formula uses your lean mass, which is usually more accurate.
        </Text>
      </View>
      {bfBad && <Text style={[s.dim, { color: C.coral, marginTop: 4 }]}>Body fat should be between 3 and 60%. Leave it empty if you don’t know it.</Text>}
      <Text style={[s.dim, { marginTop: 12, marginBottom: 6 }]}>Sex (for the burn formula)</Text>
      <View style={{ alignSelf: 'flex-start' }}>
        <Segmented value={f.sex} onChange={(v) => setF((x) => ({ ...x, sex: v }))} options={[{ value: 'm', label: 'Male' }, { value: 'f', label: 'Female' }]} />
      </View>
      <Text style={[s.dim, { marginTop: 12, marginBottom: 6 }]}>Everyday activity, not counting workouts. Workouts you log are added on top.</Text>
      <View style={{ gap: 6 }}>
        {ACTIVITY.map((a) => (
          <Button key={a.value} label={a.label} onPress={() => setF((x) => ({ ...x, act: a.value }))} style={{ alignItems: 'flex-start', borderColor: f.act === a.value ? C.ink : C.line, backgroundColor: f.act === a.value ? C.line : C.panel }} textStyle={{ color: C.ink, fontWeight: '500' }} />
        ))}
      </View>

      <View style={[s.card, { marginTop: 14, gap: 10 }]}>
        {c.ok ? (
          <Text style={s.body}>
            {p ? (
              <>Resting burn {fmt(fo.bmr)} × activity {draft.activity} = <Text style={{ fontWeight: '700' }}>{fmt(fo.burn)}</Text> a day ({fo.method === 'katch' ? 'Katch–McArdle, from your lean mass' : 'Mifflin–St Jeor'}).</>
            ) : (
              `Estimated burn ${fmt(fo.burn)} a day. Your daily deficit works out to ${fmt(draft.deficitTarget)}: eating about ${fmt(c.burn - draft.deficitTarget)} a day, around ${((draft.deficitTarget * 7) / KCAL_PER_LB).toFixed(1)} lb a week.`
            )}
          </Text>
        ) : (
          <Text style={[s.body, { color: C.coral }]}>{c.reason}</Text>
        )}
        {c.ok && c.note && <Text style={s.dim}>{c.note}</Text>}
        <Button
          label={p ? 'Save' : 'Start the clock'}
          primary
          disabled={!c.ok || bfBad}
          onPress={() => {
            if (!c.ok || bfBad) return;
            const cur = store.rawProfile; // keep settings changed elsewhere since the form opened
            store.saveProfile({ ...draft, plan: cur?.plan ?? draft.plan, phase: cur?.phase ?? draft.phase, goalLb: cur?.goalLb ?? draft.goalLb, goalDate: cur ? cur.goalDate ?? null : draft.goalDate, deficitTarget: cur?.deficitTarget ?? draft.deficitTarget });
            setSaved('Saved. Your weight was recorded as today’s weigh-in.');
            if (!p) router.navigate('/');
          }}
        />
        {!!saved && <Text style={s.dim}>{saved}</Text>}
      </View>
    </>
  );
}

const BURN_MODES: { value: BurnMode; label: string }[] = [
  { value: 'measured', label: 'Measured' },
  { value: 'formula', label: 'Formula' },
  { value: 'manual', label: 'Manual' },
];

/** Your burn: Measured (from scale and log), Formula (from your stats) or Manual. Each tab swaps one box. */
function BurnSection() {
  const { rawProfile: p, burn, setPrefs } = useStore();
  const [manual, setManual] = useState(() => String(p?.manualBurn ?? p?.burnOverride ?? (p ? formulaBurn(p) : '')));
  const [msg, setMsg] = useState('');
  if (!p || !burn) return null;
  const mode = burn.mode;
  const m = burn.measured;
  const ready = !!m?.ready;
  const big = (n: number, color: string) => <Text style={{ fontFamily: F.digits, fontSize: 30, color, fontVariant: ['tabular-nums'] }}>{fmt(n)}</Text>;
  const n = Math.round(Number(manual));
  const manualOk = n >= 1000 && n <= 6000;
  return (
    <>
      <Text style={[s.dim, { marginBottom: 10 }]}>
        Your burn drives every number in the app: the clock, the report, the calendar and your goal date. In Measured, each past day counts against the burn as it was measured that day.
      </Text>
      <Segmented value={mode} options={BURN_MODES} onChange={(v) => { setPrefs({ burnMode: v }); setMsg(''); }} />
      <View style={[s.card, { marginTop: 10, gap: 8 }]}>
        {mode === 'measured' && (
          <>
            {big(ready && m ? m.burn : burn.formula, ready ? C.glow : C.dim)}
            <Text style={s.dim}>
              {ready && m
                ? `calories a day, from your last 28 days (${m.logged} days logged, ${m.weighIns} weigh-ins).`
                : `${unlockNote(burn)} Using the formula until then.`}
            </Text>
            <TrendExplainer />
          </>
        )}
        {mode === 'formula' && (
          <>
            {big(burn.formula, C.ink)}
            <Text style={s.dim}>calories a day, from your stats below.</Text>
          </>
        )}
        {mode === 'manual' && (
          <>
            <View style={[s.row, { alignItems: 'flex-end' }]}>
              <View style={{ gap: 4, width: 140 }}>
                <Text style={s.dim}>Calories a day</Text>
                <TextInput value={manual} onChangeText={(v) => { setManual(v); setMsg(''); }} keyboardType="number-pad" style={s.input} accessibilityLabel="Calories a day" />
              </View>
              <Button label="Save" primary disabled={!manualOk} onPress={() => { setPrefs({ manualBurn: n }); setMsg(`Saved. Using ${fmt(n)} a day.`); }} />
            </View>
            <Text style={s.dim}>{msg || 'A number you trust, for example from a metabolic test.'}</Text>
          </>
        )}
      </View>
      {mode === 'formula' && (
        <>
          <Text style={[s.h2, { marginTop: 18 }]}>Your stats</Text>
          <StatsSection />
        </>
      )}
    </>
  );
}

const hhmm = (T: number) => `${String(Math.floor(T / 60)).padStart(2, '0')}:${String(T % 60).padStart(2, '0')}`;
const parseHhmm = (v: string) => {
  const mm = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!mm) return null;
  const h = Number(mm[1]), mi = Number(mm[2]);
  return h < 24 && mi < 60 ? h * 60 + mi : null;
};

function TimeField({ label, value, onChange }: { label: string; value: number; onChange: (T: number) => void }) {
  const [text, setText] = useState(hhmm(value));
  if (Platform.OS === 'web') {
    return createElement('input', {
      type: 'time',
      value: hhmm(value),
      'aria-label': label,
      onChange: (e: { target: { value: string } }) => {
        const T = parseHhmm(e.target.value);
        if (T != null) onChange(T);
      },
      style: {
        minHeight: 46, borderRadius: 12, border: `1px solid ${C.line}`, background: C.field, color: C.ink, padding: '0 10px', fontSize: 16,
        fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', colorScheme: C.bg.toLowerCase() < '#808080' ? 'dark' : 'light',
        width: 128, boxSizing: 'border-box',
      },
    });
  }
  return (
    <TextInput value={text} onChangeText={setText} placeholder="HH:MM" placeholderTextColor={C.dim} accessibilityLabel={label}
      onEndEditing={() => { const T = parseHhmm(text); if (T != null) onChange(T); else setText(hhmm(value)); }}
      style={[s.input, { flexGrow: 0, flexShrink: 0, flexBasis: 100, width: 100 }]} />
  );
}

function KcalField({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  const [last, setLast] = useState(value);
  if (value !== last) {
    setLast(value);
    setText(String(value));
  }
  const commit = () => {
    const n = Math.round(Number(text));
    if (text.trim() !== '' && n >= 0 && n <= 5000) onChange(n);
    else setText(String(value));
  };
  return (
    <TextInput value={text} onChangeText={setText} onBlur={commit} onSubmitEditing={commit} keyboardType="number-pad" accessibilityLabel={label}
      style={[s.input, { flexGrow: 0, flexShrink: 0, flexBasis: 64, width: 64, textAlign: 'right' }]} />
  );
}

/** Your meals: one plan, a time and a size for each meal. The Next meal clock counts down to each one. */
/** Your meals rows with a ⋮⋮ grip: drag one past another and they trade times (the list is always in time order). */
function MealRows({ keys, labels, render }: { keys: string[]; labels: Record<string, string>; render: (key: string) => React.ReactNode }) {
  const dz = useDrag();
  return (
    <View ref={(r) => dz?.card('meals', r as never)}>
      {keys.map((key) => {
        const lifted = dz?.drag?.id === key;
        return (
          <View key={key} ref={(r) => dz?.row(key, 'meals', r as never)}
            style={[s.row, { gap: 6, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.line },
              lifted ? { transform: [{ translateY: dz!.drag!.dy }], zIndex: 2, backgroundColor: C.panel, opacity: 0.95 } : null]}>
            <Grip id={key} label={labels[key]} width={16} />
            <Text style={[s.body, { flex: 1, fontWeight: '600' }]} numberOfLines={1}>{labels[key]}</Text>
            {render(key)}
          </View>
        );
      })}
    </View>
  );
}

function MealsSection() {
  const { profile: p, rawProfile, days, setPrefs, meals, addMeal, removeMeal } = useStore();
  const [name, setName] = useState('');
  const [ask, setAsk] = useState(false);
  const pt = p ? planTargets(p, days, todayKey(p), new Date()).profileOn(todayKey(p)) : null;
  const burnNow = pt ? dailyBurn(pt) : 0;
  const target = pt ? burnNow - pt.deficitTarget : 0;
  const plan = mealPlanOf(rawProfile, meals);
  const list = planList(plan);
  const total = list.reduce((a, m) => a + m.kcal, 0);
  // when the mode (or goal) moves the daily target, offer to resize the meals to match
  const mode = p?.plan;
  const was = useRef<{ mode?: string; target: number } | null>(null);
  useEffect(() => {
    if (!pt) return;
    const prev = was.current;
    was.current = { mode, target };
    if (prev && (prev.mode !== mode || Math.abs(prev.target - target) >= 20) && Math.abs(total - target) >= 20 && total > 0 && target > 0) setAsk(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, Math.round(target)]);
  if (!p || !rawProfile || !pt) return null;
  const gap = total - target;
  const save = (key: PlanMeal, patch: Partial<MealSlot>) => setPrefs({ mealPlan: { ...plan, [key]: { ...plan[key], ...patch } } });
  const own = (key: string) => meals.some((m) => m.value === key);
  const add = () => {
    const id = addMeal(name.trim());
    if (!id) return;
    setName('');
    if (!rawProfile.mealPlan?.[id]) setPrefs({ mealPlan: { ...plan, [id]: { ...NEW_MEAL_SLOT, label: name.trim() } } });
  };
  const drop = (key: string) => {
    const { [key]: _gone, ...rest } = plan;
    removeMeal(key);
    setPrefs({ mealPlan: rest });
  };
  const fit = () => {
    if (!(total > 0) || !(target > 0)) return;
    const next = { ...plan };
    for (const { key } of list) next[key] = { ...plan[key], kcal: Math.round((plan[key].kcal * target) / total / 10) * 10 };
    setPrefs({ mealPlan: next });
  };
  return (
    <>
      <Confirm open={ask} title="Adjust your meals to match?"
        body={`Your daily target is now ${fmt(target)}, but your meals add up to ${fmt(total)}. Resize each meal by the same share so they add up to ${fmt(target)}? Times stay the same.`}
        confirm="Adjust my meals" onConfirm={() => { fit(); setAsk(false); }} onCancel={() => setAsk(false)} />
      <Text style={[s.dim, { marginBottom: 8 }]}>
        When you eat and how much. Your daily target is {fmt(target)} (burn {fmt(burnNow)} {pt.deficitTarget >= 0 ? `− ${fmt(pt.deficitTarget)} deficit` : `+ ${fmt(-pt.deficitTarget)} surplus`}); workouts you log add to it. Set a meal to 0 to skip it. These meals are your food pills on the Clock, in time order, and the Next meal clock counts down to each one.
      </Text>
      <View style={s.card}>
        <View style={[s.row, { gap: 6, paddingBottom: 4 }]}>
          <View style={{ width: 16 }} />
          <Text style={[s.dim, { flex: 1, fontSize: 12 }]}>Meal</Text>
          <Text style={[s.dim, { fontSize: 12, width: Platform.OS === 'web' ? 128 : 100 }]}>Time</Text>
          <Text style={[s.dim, { fontSize: 12, width: 64, textAlign: 'right' }]}>kcal</Text>
          <View style={{ width: 22 }} />
        </View>
        <DragZone onDrop={(id, _card, i) => {
          const keys = list.map((m) => m.key).filter((k) => k !== id);
          keys.splice(i, 0, id);
          setPrefs({ mealPlan: reorderTimes(plan, keys) });
        }}>
          <MealRows keys={list.map((m) => m.key)} render={(key) => {
            const label = plan[key].label ?? key;
            return (
              <>
                <TimeField label={`${label} time`} value={plan[key].at} onChange={(at) => save(key, { at })} />
                <KcalField label={`${label} calories`} value={plan[key].kcal} onChange={(kcal) => save(key, { kcal })} />
                {own(key) ? (
                  <Pressable onPress={() => drop(key)} accessibilityRole="button" accessibilityLabel={`Remove ${label}`} hitSlop={6} style={{ width: 22, height: 36, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: C.dim, fontSize: 18 }}>×</Text>
                  </Pressable>
                ) : <View style={{ width: 22 }} />}
              </>
            );
          }} labels={Object.fromEntries(list.map((m) => [m.key, m.label]))} />
        </DragZone>
        <View style={[s.row, { marginTop: 10 }]}>
          <TextInput value={name} onChangeText={setName} maxLength={24} placeholder="Add a meal, e.g. Dessert" placeholderTextColor={C.dim}
            style={s.input} onSubmitEditing={add} accessibilityLabel="New meal name" />
          <Button label="Add" onPress={add} disabled={!name.trim()} />
        </View>
        {Math.abs(gap) < 25 ? (
          <Text style={[s.dim, { marginTop: 10, color: C.glow }]}>Adds up to {fmt(total)}, matching your daily target of {fmt(target)}.</Text>
        ) : (
          <>
            <Text style={[s.dim, { marginTop: 10, color: gap > 0 ? C.coral : C.teal }]}>
              Adds up to {fmt(total)}. Your daily target is {fmt(target)}, so this plan is {fmt(Math.abs(gap))} {gap > 0 ? 'over' : 'under'}.
            </Text>
            <Button label="Match my daily target" onPress={fit} style={{ marginTop: 8, alignSelf: 'flex-start' }} />
          </>
        )}
      </View>
      <FlowDefaults />
    </>
  );
}

/** Defaults for where calories go when a meal comes in under or over, and for workouts. Each row can still be changed on the day. */
function FlowDefaults() {
  const { rawProfile, setPrefs } = useStore();
  const flow = { ...DEFAULT_FLOW, ...(rawProfile?.flow ?? {}) };
  const rows: { key: 'under' | 'over' | 'move'; label: string }[] = [
    { key: 'under', label: 'Ate less than a meal' },
    { key: 'over', label: 'Ate more than a meal' },
    { key: 'move', label: 'Workouts' },
  ];
  return (
    <View style={[s.card, { gap: 8, marginTop: 12 }]}>
      <Text style={s.dim}>Where the difference goes: the next meal, spread over the meals ahead, or banked to eat anytime. You can change it on any meal or workout.</Text>
      {rows.map((r) => (
        <View key={r.key} style={[s.row, { justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }]}>
          <Text style={[s.body, { flex: 1, minWidth: 140 }]}>{r.label}</Text>
          <FlowSelect value={flow[r.key]} label={r.label} onPick={(h) => setPrefs({ flow: { ...flow, [r.key]: h } })} />
        </View>
      ))}
      <View style={[s.row, { justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }]}>
        <Text style={[s.body, { flex: 1, minWidth: 140 }]}>Ran over more than the next meal</Text>
        <OverflowSelect value={flow.overflow ?? 'ask'} label="Ran over more than the next meal" onPick={(h) => setPrefs({ flow: { ...flow, overflow: h } })} />
      </View>
    </View>
  );
}

/** Meal-ready notifications for this device. */
/** Turn the Went wild button (Calendar and Report days) on or off. */
function WildSection() {
  const { rawProfile, setPrefs } = useStore();
  const on = rawProfile?.wentWild !== false;
  return (
    <View style={[s.card, { gap: 8 }]}>
      <View style={[s.row, { justifyContent: 'space-between', gap: 12 }]}>
        <Text style={[s.dim, { flex: 1 }]}>For a day you couldn’t track: describe what you ate and drank, and AI estimates it for you to check and log.</Text>
        <Segmented value={on ? 'on' : 'off'} onChange={(v) => setPrefs({ wentWild: v === 'on' })}
          options={[{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }]} />
      </View>
    </View>
  );
}

function NotifySection() {
  const n = useNotifySetting();
  if (!notifySupported()) {
    return <View style={s.card}><Text style={s.dim}>This browser can’t show notifications. Real push notifications are coming.</Text></View>;
  }
  return (
    <View style={[s.card, { gap: 8 }]}>
      <View style={[s.row, { justifyContent: 'space-between', gap: 12 }]}>
        <View style={{ flex: 1 }}>
          <Text style={[s.body, { fontWeight: '600' }]}>Meal ready</Text>
          <Text style={s.dim}>When your next meal is ready on the Next meal clock.</Text>
        </View>
        <Segmented value={n.on ? 'on' : 'off'} onChange={(v) => (v === 'on' ? n.enable() : n.disable())}
          options={[{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }]} />
      </View>
      <Text style={[s.dim, { fontSize: 12 }]}>
        {n.denied ? 'Notifications are blocked for this site. Allow them in your browser’s site settings, then turn this on.' : 'For now this works while Calorie Countdown is open in a browser tab on this device.'}
      </Text>
    </View>
  );
}

type Page = 'config' | 'app';
const PAGES: { key: Page | 'foods'; title: string }[] = [
  { key: 'config', title: 'Configuration' },
  { key: 'foods', title: 'My foods' },
  { key: 'app', title: 'Notifications, appearance & account' },
];

const DISCLAIMER =
  'Calorie Countdown gives estimates, not medical advice. Talk to a doctor before starting a diet if you have a health condition, are pregnant, or have a history of disordered eating.';

export default function SettingsScreen() {
  useThemeMode(); // re-render on light/dark switch
  const store = useStore();
  const p = store.profile;
  const [page, setPage] = useState<Page | null>(null);
  const params = useLocalSearchParams<{ page?: string; t?: string }>();
  useEffect(() => {
    if (params.page === 'config') setPage('config');
  }, [params.page, params.t]);

  const appearance = (
    <View style={[s.row, { justifyContent: 'space-between' }]}>
      <Text style={s.body}>Theme</Text>
      <Segmented value={store.theme} onChange={store.setTheme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} />
    </View>
  );

  if (!p) {
    return (
      <SafeAreaView style={s.screen} edges={['top']}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          <Text style={s.h1}>Set up your clock</Text>
          <View style={{ marginTop: 16 }}>{appearance}</View>
          <Text style={s.h2}>Your stats</Text>
          <StatsSection />
          <Account />
          <Text style={[s.dim, { marginTop: 24 }]}>{DISCLAIMER}</Text>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (page) {
    return (
      <SafeAreaView style={s.screen} edges={['top']}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          <View style={[s.row, { marginBottom: 4 }]}>
            <Pressable onPress={() => setPage(null)} accessibilityRole="button" accessibilityLabel="Back to Settings" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: C.ink, fontSize: 26 }}>‹</Text>
            </Pressable>
            <Text style={s.h1}>{PAGES.find((x) => x.key === page)!.title}</Text>
          </View>
          {page === 'config' ? (
            <>
              <PlanSection />
              <Text style={s.h2}>Your burn</Text>
              <BurnSection />
              <Text style={s.h2}>Your meals</Text>
              <MealsSection />
              <Text style={s.h2}>Went wild</Text>
              <WildSection />
            </>
          ) : (
            <>
              <Text style={[s.h2, { marginTop: 0 }]}>Notifications</Text>
              <NotifySection />
              <Text style={s.h2}>Appearance</Text>
              {appearance}
              <Account />
              <Text style={s.h2}>Import from Cronometer</Text>
              <CronometerImport />
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  const plan = p.plan ?? 'goal';
  const burnWord = store.burn ? { measured: store.burn.measured?.ready ? 'measured' : 'formula (measured locked)', formula: 'formula', manual: 'manual' }[store.burn.mode] : 'formula';
  const summary: Record<string, string> = {
    config: `${plan === 'goal' ? `Goal ${p.goalLb} lb` : { cut: 'Cut', bulk: 'Bulk', maintain: 'Maintain' }[plan]} · burn ${fmt(dailyBurn(p))}, ${burnWord}`,
    foods: `${store.favorites.length} favorite${store.favorites.length === 1 ? '' : 's'} · ${store.recipes.length} recipe${store.recipes.length === 1 ? '' : 's'}`,
    app: `${store.theme === 'light' ? 'Light' : 'Dark'}${store.session ? ' · signed in' : ''}`,
  };
  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <ScrollView contentContainerStyle={s.scroll}>
        <Text style={s.h1}>Settings</Text>
        <View style={{ gap: 8, marginTop: 16 }}>
          {PAGES.map((x) => (
            <Pressable key={x.key} onPress={() => (x.key === 'foods' ? router.push('/foods') : setPage(x.key))} accessibilityRole="button"
              style={(st) => [s.card, s.row, { justifyContent: 'space-between', borderColor: hov(st) ? C.dim : C.line }]}>
              <View style={{ flex: 1 }}>
                <Text style={[s.body, { fontWeight: '600' }]}>{x.title}</Text>
                <Text style={s.dim}>{summary[x.key]}</Text>
              </View>
              <Text style={[s.dim, { fontSize: 22 }]}>›</Text>
            </Pressable>
          ))}
        </View>
        <Text style={[s.dim, { marginTop: 24 }]}>{DISCLAIMER}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

/** Sign-in: email + password (default), or an emailed link as a fallback. */
function Account() {
  const { session, signOut, syncError, reloadFromAccount } = useStore();
  const [method, setMethod] = useState<'password' | 'link'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [linkSent, setLinkSent] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const validEmail = /^\S+@\S+\.\S+$/.test(email.trim());

  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    setMsg('');
    try {
      setMsg(await fn());
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Something went wrong.');
    }
    setBusy(false);
  };

  const signIn = () =>
    run(async () => {
      const { error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Wrong email or password. New here? Tap Create account.' : error.message);
      return '';
    });
  const signUp = () =>
    run(async () => {
      const { data, error } = await supabase!.auth.signUp({ email: email.trim(), password });
      if (error) throw error;
      return data.session ? '' : `Account created. Check ${email.trim()} for a confirmation link, then sign in here.`;
    });
  const sendLink = () =>
    run(async () => {
      const redirect = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : undefined;
      const { error } = await supabase!.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirect } });
      if (error) throw error;
      setLinkSent(true);
      return `Check ${email.trim()} and open the link in this same browser. If your email shows a 6-digit code, enter it below.`;
    });
  const verify = () =>
    run(async () => {
      const { error } = await supabase!.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
      if (error) throw error;
      return '';
    });

  return (
    <>
      <Text style={s.h2}>Account</Text>
      <View style={[s.card, { gap: 10 }]}>
        {!supabase ? (
          <Text style={s.dim}>Sync isn’t set up in this build, so your data stays on this device.</Text>
        ) : session ? (
          <>
            <Text style={s.body}>Signed in as {session.user.email}. Your clock syncs across devices.</Text>
            {!!syncError && <Text style={[s.dim, { color: C.coral }]}>Last sync problem: {syncError}</Text>}
            <Text style={[s.dim, { marginTop: 4 }]}>Set or change your password, so you can sign in on other devices without an email link.</Text>
            <TextInput value={password} onChangeText={setPassword} placeholder="New password (8+ characters)" placeholderTextColor={C.dim} secureTextEntry autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" style={[s.input, { flex: 0 }]} accessibilityLabel="New password" />
            <Button
              label={busy ? 'Saving…' : 'Set password'}
              disabled={busy || password.length < 8}
              onPress={() =>
                run(async () => {
                  const { error } = await supabase!.auth.updateUser({ password });
                  if (error) throw error;
                  setPassword('');
                  return 'Password saved. Sign in on your other devices with your email and this password.';
                })
              }
            />
            {!!msg && <Text style={s.dim}>{msg}</Text>}
            <Button
              label="Reload my data from my account"
              onPress={() => run(async () => ((await reloadFromAccount()) ? 'Reloaded everything saved in your account onto this device.' : 'Couldn’t reach your account. Check your connection and try again.'))}
            />
            <Button label="Sign out" onPress={signOut} />
          </>
        ) : (
          <>
            <Text style={s.body}>Sign in to back up your clock and use it on more than one device. Without an account it stays on this device.</Text>
            <View style={{ alignSelf: 'flex-start' }}>
              <Segmented value={method} onChange={(m) => { setMethod(m); setMsg(''); }} options={[{ value: 'password', label: 'Password' }, { value: 'link', label: 'Email link' }]} />
            </View>
            <TextInput value={email} onChangeText={setEmail} placeholder="you@example.com" placeholderTextColor={C.dim} autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="username" style={[s.input, { flex: 0 }]} accessibilityLabel="Email" />
            {method === 'password' ? (
              <>
                <TextInput value={password} onChangeText={setPassword} placeholder="Password (8+ characters)" placeholderTextColor={C.dim} secureTextEntry autoCapitalize="none" autoComplete="password" textContentType="password" style={[s.input, { flex: 0 }]} accessibilityLabel="Password" onSubmitEditing={signIn} />
                <View style={s.row}>
                  <Button label={busy ? 'Signing in…' : 'Sign in'} primary disabled={busy || !validEmail || password.length < 8} onPress={signIn} style={{ flex: 1 }} />
                  <Button label="Create account" disabled={busy || !validEmail || password.length < 8} onPress={signUp} style={{ flex: 1 }} />
                </View>
              </>
            ) : (
              <>
                <Button label={busy ? 'Sending…' : linkSent ? 'Send another link' : 'Email me a link'} disabled={busy || !validEmail} onPress={sendLink} />
                {linkSent && (
                  <View style={s.row}>
                    <TextInput value={code} onChangeText={setCode} placeholder="6-digit code (if shown)" placeholderTextColor={C.dim} keyboardType="number-pad" autoComplete="one-time-code" style={s.input} accessibilityLabel="Code" />
                    <Button label="Verify" disabled={busy || code.trim().length < 6} onPress={verify} />
                  </View>
                )}
              </>
            )}
            {!!msg && <Text style={s.dim}>{msg}</Text>}
          </>
        )}
      </View>
    </>
  );
}
