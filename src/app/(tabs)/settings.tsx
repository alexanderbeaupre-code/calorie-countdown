import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { addDays, checkProfile, checkStats, dailyBurn, formulaBurn, KCAL_PER_LB, parseKey, todayKey, latestWeight, type Profile, type Sex } from '@/core/clock';
import { checkGoal, checkPhase, daysInclusive, impliedGoalDate, phaseKind, type Phase, type PhaseKind, type Plan } from '@/core/plan';
import { useStore } from '@/data/store';
import { supabase } from '@/lib/supabase';
import { Button, Segmented } from '@/ui/Button';
import { CronometerImport } from '@/ui/CronometerImport';
import { DateField } from '@/ui/DateField';
import { C, F, fmt, hov, s, useThemeMode } from '@/ui/theme';

const ACTIVITY = [
  { value: '1.2', label: 'Desk job, little exercise' },
  { value: '1.375', label: 'Light exercise 1–3×/week' },
  { value: '1.55', label: 'Moderate 3–5×/week' },
  { value: '1.725', label: 'Hard 6–7×/week' },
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
              borderColor: on || hov(st) ? C.glow : C.line, backgroundColor: on ? C.glowSoft : C.panel })}>
            <Text style={{ color: on ? C.glow : C.ink, fontSize: 14, fontWeight: on ? '600' : '400' }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function SettingsScreen() {
  useThemeMode(); // re-render on light/dark switch
  const store = useStore();
  const p = store.profile;
  const [f, setF] = useState(() => ({
    w: p ? String(p.weightLb) : '',
    g: p ? String(p.goalLb) : '',
    ft: p ? String(Math.floor(p.heightIn / 12)) : '',
    inch: p ? String(Math.round((p.heightIn % 12) * 10) / 10) : '',
    age: p ? String(p.age) : '',
    sex: (p?.sex ?? 'm') as Sex,
    act: String(p?.activity ?? 1.375),
    gd: p?.goalDate ?? addDays(todayKey(p), 83), // first setup only; later it's set in Mode
  }));
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  const base: Profile = {
    weightLb: Number(f.w), goalLb: p ? p.goalLb : Number(f.g), heightIn: Number(f.ft) * 12 + (Number(f.inch) || 0), age: Number(f.age), sex: f.sex,
    activity: Number(f.act), deficitTarget: p?.deficitTarget ?? 500, burnOverride: p?.burnOverride ?? null,
    dayStartHour: p?.dayStartHour ?? 0, kitchenClose: p?.kitchenClose ?? null, plan: p?.plan ?? 'goal', phase: p?.phase ?? null,
    goalDate: p ? p.goalDate ?? null : f.gd,
  };
  // First setup: the goal weight and date set the daily deficit. Afterwards the goal lives in Mode.
  const firstGoal = !p ? checkGoal(base, base.goalLb, f.gd, base.weightLb, todayKey(null)) : null;
  const draft: Profile = firstGoal?.ok ? { ...base, deficitTarget: Math.max(1, firstGoal.perDay) } : base;
  const stats = checkStats(draft);
  const c = p
    ? stats.ok ? { ok: true as const, burn: dailyBurn(draft), note: undefined } : { ok: false as const, burn: dailyBurn(draft), reason: stats.reason }
    : !stats.ok ? { ok: false as const, burn: dailyBurn(draft), reason: stats.reason }
      : firstGoal && !firstGoal.ok ? { ok: false as const, burn: dailyBurn(draft), reason: firstGoal.reason }
        : checkProfile(draft);
  const [saved, setSaved] = useState('');

  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <Text style={s.h1}>{p ? 'Settings' : 'Set up your clock'}</Text>

        <View style={[s.row, { justifyContent: 'space-between', marginTop: 16 }]}>
          <Text style={s.body}>Appearance</Text>
          <Segmented value={store.theme} onChange={store.setTheme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} />
        </View>

        {p && <PlanSection />}

        {p && (
          <>
            <Text style={s.h2}>Your day</Text>
            <Text style={s.body}>Day starts at</Text>
            <Text style={[s.dim, { marginBottom: 8 }]}>When the clock resets. Pick a later hour if you often eat after midnight, so a late snack counts toward the right day.</Text>
            <Chips
              value={p.dayStartHour ?? 0}
              options={[0, 1, 2, 3, 4, 5, 6].map((h) => ({ value: h, label: h === 0 ? 'Midnight' : `${h}am` }))}
              onChange={(h) => store.setSchedule({ dayStartHour: h })}
            />
            <Text style={[s.body, { marginTop: 18 }]}>Kitchen closes at</Text>
            <Text style={[s.dim, { marginBottom: 8 }]}>Your stop-eating time. The clock counts down to it, then shows where you’ll finish the day.</Text>
            <Chips
              value={p.kitchenClose ?? -1}
              options={[{ value: -1, label: 'Off' }, ...[18, 19, 20, 21, 22, 23].map((h) => ({ value: h * 60, label: `${h - 12}pm` }))]}
              onChange={(v) => store.setSchedule({ kitchenClose: v < 0 ? null : v })}
            />
          </>
        )}

        <Text style={s.h2}>Your stats</Text>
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
        <Text style={[s.dim, { marginTop: 12, marginBottom: 6 }]}>Sex (for the burn formula)</Text>
        <View style={{ alignSelf: 'flex-start' }}>
          <Segmented value={f.sex} onChange={(v) => setF((x) => ({ ...x, sex: v }))} options={[{ value: 'm', label: 'Male' }, { value: 'f', label: 'Female' }]} />
        </View>
        <Text style={[s.dim, { marginTop: 12, marginBottom: 6 }]}>Activity</Text>
        <View style={{ gap: 6 }}>
          {ACTIVITY.map((a) => (
            <Button key={a.value} label={a.label} onPress={() => setF((x) => ({ ...x, act: a.value }))} style={{ alignItems: 'flex-start', borderColor: f.act === a.value ? C.glow : C.line }} textStyle={{ color: f.act === a.value ? C.glow : C.ink, fontWeight: '500' }} />
          ))}
        </View>

        <View style={[s.card, { marginTop: 14, gap: 10 }]}>
          {c.ok ? (
            <Text style={s.body}>
              Estimated burn {fmt(formulaBurn(draft))} a day{draft.burnOverride ? ` (using your calibrated ${fmt(draft.burnOverride)})` : ''}.
              {p
                ? ' Your goal, cut or bulk is set under Mode above.'
                : ` Your daily deficit works out to ${fmt(draft.deficitTarget)}: eating about ${fmt(c.burn - draft.deficitTarget)} a day, around ${((draft.deficitTarget * 7) / KCAL_PER_LB).toFixed(1)} lb a week.`}
            </Text>
          ) : (
            <Text style={[s.body, { color: C.coral }]}>{c.reason}</Text>
          )}
          {c.ok && c.note && <Text style={s.dim}>{c.note}</Text>}
          <Button
            label={p ? 'Save' : 'Start the clock'}
            primary
            disabled={!c.ok}
            onPress={() => {
              if (!c.ok) return;
              store.saveProfile({ ...draft, dayStartHour: p?.dayStartHour ?? 0, kitchenClose: p?.kitchenClose ?? null, plan: p?.plan ?? 'goal', phase: p?.phase ?? null }); // keep settings changed elsewhere since the form opened
              setSaved('Saved. Your weight was recorded as today’s weigh-in.');
              if (!p) router.navigate('/');
            }}
          />
          {!!saved && <Text style={s.dim}>{saved}</Text>}
        </View>

        <Account />

        <Text style={s.h2}>Import from Cronometer</Text>
        <CronometerImport />
        <Text style={[s.dim, { marginTop: 24 }]}>
          Calorie Countdown gives estimates, not medical advice. Talk to a doctor before starting a diet if you have a health condition, are pregnant, or have a history of disordered eating.
        </Text>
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
