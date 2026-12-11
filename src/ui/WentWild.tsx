/**
 * Went wild: describe a day or night you couldn't track, get an itemized AI estimate, tweak it, log it
 * as food under the "Went wild" category for that day.
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, Text, TextInput, View } from 'react-native';

import { parseKey } from '@/core/clock';
import { cleanEstimate, WILD, WILD_MAX_TEXT, wildTotal, type WildEstimate, type WildItem } from '@/core/wild';
import { useStore } from '@/data/store';
import { supabase } from '@/lib/supabase';

import { Button } from './Button';
import { Notice } from './Notice';
import { C, fmt, s } from './theme';

const LINES = [
  'You’re allowed to have fun sometimes.',
  'Counting the wings so you don’t have to…',
  'One night doesn’t undo a week. Promise.',
  'Asking the bartender for the receipts…',
  'Converting regret into calories…',
  'Tomorrow’s clock starts fresh.',
  'Estimating generously. Beer is sneaky.',
  'No judgment. Just math.',
  'Remembering the 1am pizza for you…',
  'Honest numbers beat a blank day.',
];

/** An indeterminate bar with a rotating light-hearted line, shown while the estimate runs. */
function Loading() {
  const x = useRef(new Animated.Value(0)).current;
  const [i, setI] = useState(() => Math.floor(Math.random() * LINES.length));
  useEffect(() => {
    const a = Animated.loop(Animated.timing(x, { toValue: 1, duration: 1200, easing: Easing.inOut(Easing.ease), useNativeDriver: false }));
    a.start();
    const t = setInterval(() => setI((n) => (n + 1) % LINES.length), 2400);
    return () => { a.stop(); clearInterval(t); };
  }, [x]);
  const left = x.interpolate({ inputRange: [0, 1], outputRange: ['-40%', '100%'] });
  return (
    <View style={{ gap: 8, paddingVertical: 4 }} accessibilityLiveRegion="polite" accessibilityLabel="Estimating">
      <View style={{ height: 6, borderRadius: 3, backgroundColor: C.track, overflow: 'hidden' }}>
        <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, width: '40%', left, borderRadius: 3, backgroundColor: C.coral }} />
      </View>
      <Text style={[s.dim, { color: C.ink }]}>{LINES[i]}</Text>
    </View>
  );
}

const dayName = (k: string) => parseKey(k).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

async function estimate(text: string, range: string[]): Promise<WildEstimate> {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token;
  if (!token) throw new Error('Sign in (Settings) to use Went wild.');
  const res = await fetch('/api/went-wild', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(range.length > 1 ? { text, days: range.map(dayName) } : { text }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error || 'The estimate failed. Try again.');
  const e = cleanEstimate(body, range.length);
  if (!e) throw new Error('No food or drinks found in that. Add a bit more detail.');
  return e;
}

/** One day, or `range` (2–7 days, oldest first) for a trip: each line is logged on its own day. */
export function WentWild({ day, range, onDone }: { day: string; range?: string[]; onDone?: (msg: string) => void }) {
  const ds = range && range.length > 1 ? range : [day];
  const multi = ds.length > 1;
  const { addEntry } = useStore();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [est, setEst] = useState<WildEstimate | null>(null);
  const [items, setItems] = useState<{ label: string; kcal: string; day: number }[]>([]);
  const [done, setDone] = useState('');

  const run = async () => {
    setBusy(true); setErr('');
    try {
      const e = await estimate(text.trim(), ds);
      setEst(e);
      setItems(e.items.map((x) => ({ label: x.label, kcal: String(x.kcal), day: x.day ?? 0 })));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'The estimate failed. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const valid: WildItem[] = items.map((x) => ({ label: x.label.trim(), kcal: Math.round(Number(x.kcal)), day: x.day })).filter((x) => x.label && x.kcal > 0 && x.kcal <= 5000);
  const total = wildTotal(valid);
  const log = () => {
    valid.forEach((x) => addEntry('food', x.kcal, x.label.slice(0, 120), WILD, undefined, ds[x.day ?? 0] ?? day));
    const msg = multi ? `Logged went wild, ${fmt(total)} kcal over ${ds.length} days.` : `Logged went wild, ${fmt(total)} kcal.`;
    setEst(null); setItems([]); setText('');
    if (onDone) onDone(msg); else setDone(msg);
  };
  const edit = (i: number, patch: Partial<{ label: string; kcal: string; day: number }>) => setItems(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <View>
      {!est && (
        <View style={{ backgroundColor: C.field, borderRadius: 12, padding: 10, gap: 8, marginTop: 8 }}>
          <Text style={s.dim}>{multi ? `What happened over these ${ds.length} days? Where you were, what you ate and drank, and anything that stood out on a particular day.` : 'What happened? List what you ate and drank, roughly how much, and where.'}</Text>
          <TextInput value={text} editable={!busy} onChangeText={(t) => { setText(t); setErr(''); }} multiline maxLength={WILD_MAX_TEXT} placeholderTextColor={C.dim}
            placeholder={multi ? 'e.g. All-inclusive in Cancun. Buffet breakfasts, tacos by the pool, 4–5 margaritas a day. Saturday was a wedding: steak dinner, cake, open bar.' : 'e.g. Steakhouse: bread, ribeye, fries, 2 old fashioneds. Then 4 beers at a bar and a slice of pizza at 1am.'}
            accessibilityLabel="What happened" style={[s.input, { minHeight: 96, textAlignVertical: 'top', paddingTop: 10 }]} />
          {!!err && <Text style={[s.dim, { color: C.coral }]}>{err}</Text>}
          {busy ? <Loading /> : <Button label="Estimate" primary tone="food" disabled={!text.trim()} onPress={run} />}
        </View>
      )}
      {est && (
        <View style={{ backgroundColor: C.field, borderRadius: 12, padding: 10, gap: 6, marginTop: 8 }}>
          <Text style={s.dim}>Estimate: about {fmt(total)} kcal ({fmt(est.low)}–{fmt(est.high)}). Fix anything that looks off.</Text>
          {ds.map((k, di) => (multi || di === 0) && (
            <View key={k} style={{ gap: 6 }}>
              {multi && <Text style={[s.body, { fontWeight: '600', marginTop: 6 }]}>{dayName(k)} · {fmt(wildTotal(valid.filter((x) => x.day === di)))} kcal</Text>}
          {items.map((x, i) => x.day === di && (
            <View key={i} style={[s.row, { gap: 6 }]}>
              <TextInput value={x.label} onChangeText={(t) => edit(i, { label: t })} maxLength={120} accessibilityLabel="Item" style={s.input} />
              <TextInput value={x.kcal} onChangeText={(t) => edit(i, { kcal: t })} keyboardType="number-pad" accessibilityLabel={`${x.label} calories`}
                style={[s.input, { flexGrow: 0, flexShrink: 0, flexBasis: 76, width: 76 }]} />
              <Pressable onPress={() => setItems(items.filter((_, j) => j !== i))} accessibilityRole="button" accessibilityLabel={`Remove ${x.label}`}
                style={{ width: 32, height: 36, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: C.dim, fontSize: 18 }}>×</Text>
              </Pressable>
            </View>
          ))}
          <Pressable onPress={() => setItems([...items, { label: '', kcal: '', day: di }])} accessibilityRole="button" style={{ minHeight: 32, justifyContent: 'center' }}>
            <Text style={[s.dim, { color: C.coral }]}>+ Add a line</Text>
          </Pressable>
            </View>
          ))}
          {!!est.note && <Text style={[s.dim, { fontSize: 12 }]}>{est.note}</Text>}
          <Button label={`Log ${fmt(total)} kcal`} primary tone="food" disabled={!valid.length} onPress={log} />
          <Button label="Start over" onPress={() => { setEst(null); setItems([]); }} />
        </View>
      )}
      <Notice text={done} color={C.coral} onClear={() => setDone('')} />
    </View>
  );
}
