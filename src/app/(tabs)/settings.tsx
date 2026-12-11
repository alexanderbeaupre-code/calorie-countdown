import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { checkProfile, formulaBurn, KCAL_PER_LB, type Profile, type Sex } from '@/core/clock';
import { useStore } from '@/data/store';
import { supabase } from '@/lib/supabase';
import { Button, Segmented } from '@/ui/Button';
import { CronometerImport } from '@/ui/CronometerImport';
import { C, fmt, hov, s, useThemeMode } from '@/ui/theme';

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
    t: String(p?.deficitTarget ?? 500),
  }));
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  const draft: Profile = {
    weightLb: Number(f.w), goalLb: Number(f.g), heightIn: Number(f.ft) * 12 + (Number(f.inch) || 0), age: Number(f.age), sex: f.sex,
    activity: Number(f.act), deficitTarget: Math.round(Number(f.t)), burnOverride: p?.burnOverride ?? null,
    dayStartHour: p?.dayStartHour ?? 0, kitchenClose: p?.kitchenClose ?? null,
  };
  const c = checkProfile(draft);
  const [saved, setSaved] = useState('');

  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <Text style={s.h1}>{p ? 'Settings' : 'Set up your clock'}</Text>

        <View style={[s.row, { justifyContent: 'space-between', marginTop: 16 }]}>
          <Text style={s.body}>Appearance</Text>
          <Segmented value={store.theme} onChange={store.setTheme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} />
        </View>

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
          <Field label="Goal weight (lb)" value={f.g} onChange={set('g')} />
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
        <View style={{ marginTop: 12 }}>
          <Field label="Daily deficit target (kcal)" value={f.t} onChange={set('t')} kb="number-pad" />
        </View>

        <View style={[s.card, { marginTop: 14, gap: 10 }]}>
          {c.ok ? (
            <Text style={s.body}>
              Estimated burn {fmt(formulaBurn(draft))} a day{draft.burnOverride ? ` (using your calibrated ${fmt(draft.burnOverride)})` : ''}. You’d eat about{' '}
              {fmt(c.burn - draft.deficitTarget)} a day, around {((draft.deficitTarget * 7) / KCAL_PER_LB).toFixed(1)} lb a week. {fmt((draft.weightLb - draft.goalLb) * KCAL_PER_LB)} kcal to goal.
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
              store.saveProfile(draft);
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
