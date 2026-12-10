import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { checkProfile, formulaBurn, KCAL_PER_LB, type Profile, type Sex } from '@/core/clock';
import { useStore } from '@/data/store';
import { supabase } from '@/lib/supabase';
import { Button, Segmented } from '@/ui/Button';
import { C, fmt, s } from '@/ui/theme';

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

export default function SettingsScreen() {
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
  };
  const c = checkProfile(draft);
  const [saved, setSaved] = useState('');

  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <Text style={s.h1}>{p ? 'Settings' : 'Set up your clock'}</Text>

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
        <Text style={[s.dim, { marginTop: 24 }]}>
          Countdown Calorie gives estimates, not medical advice. Talk to a doctor before starting a diet if you have a health condition, are pregnant, or have a history of disordered eating.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

/** Email sign-in: a link on web; a 6-digit code also works once the email template includes {{ .Token }}. */
function Account() {
  const { session, signOut, syncError } = useStore();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <>
      <Text style={s.h2}>Account</Text>
      <View style={[s.card, { gap: 10 }]}>
        {!supabase ? (
          <Text style={s.dim}>Sync isn’t set up in this build, so your data stays on this device. (Developers: add the Supabase keys to .env.local.)</Text>
        ) : session ? (
          <>
            <Text style={s.body}>Signed in as {session.user.email}. Your clock syncs across devices.</Text>
            {!!syncError && <Text style={[s.dim, { color: C.coral }]}>Last sync problem: {syncError}</Text>}
            <Button label="Sign out" onPress={signOut} />
          </>
        ) : (
          <>
            <Text style={s.body}>Sign in to back up your clock and use it on more than one device. Without an account it stays on this device.</Text>
            {step === 'email' ? (
              <View style={s.row}>
                <TextInput value={email} onChangeText={setEmail} placeholder="you@example.com" placeholderTextColor={C.dim} autoCapitalize="none" keyboardType="email-address" autoComplete="email" style={s.input} accessibilityLabel="Email" />
                <Button
                  label={busy ? 'Sending…' : 'Email me a link'}
                  disabled={busy || !/^\S+@\S+\.\S+$/.test(email)}
                  onPress={async () => {
                    setBusy(true);
                    const redirect = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : undefined;
                    const { error } = await supabase!.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirect } });
                    setBusy(false);
                    if (error) setMsg(error.message);
                    else {
                      setStep('code');
                      setMsg(`Check ${email.trim()} and tap the sign-in link. If your email shows a 6-digit code instead, enter it here.`);
                    }
                  }}
                />
              </View>
            ) : (
              <View style={s.row}>
                <TextInput value={code} onChangeText={setCode} placeholder="6-digit code" placeholderTextColor={C.dim} keyboardType="number-pad" autoComplete="one-time-code" style={s.input} accessibilityLabel="Code" />
                <Button
                  label={busy ? 'Checking…' : 'Sign in'}
                  disabled={busy || code.trim().length < 6}
                  onPress={async () => {
                    setBusy(true);
                    const { error } = await supabase!.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
                    setBusy(false);
                    setMsg(error ? error.message : '');
                  }}
                />
              </View>
            )}
            {!!msg && <Text style={s.dim}>{msg}</Text>}
            {step === 'code' && <Button label="Use a different email" onPress={() => { setStep('email'); setCode(''); setMsg(''); }} />}
          </>
        )}
      </View>
    </>
  );
}
