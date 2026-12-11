/**
 * Settings section: import Cronometer's CSV exports (food entries, exercises, weigh-ins).
 */
import { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';

import { addDays, parseKey, todayKey } from '@/core/clock';
import { readCronometer, type CronometerImport as Data } from '@/core/cronometer';
import { useStore, type ImportResult } from '@/data/store';

import { Button } from './Button';
import { C, fmt, s } from './theme';

const DETAIL_DAYS = 120; // keep every food (with nutrients) for this many recent days

/** Web: open the browser's file picker for CSV files. */
function pickFiles(): Promise<{ name: string; text: string }[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,text/csv';
    input.multiple = true;
    input.style.display = 'none';
    input.onchange = async () => {
      const files = [...(input.files ?? [])];
      resolve(await Promise.all(files.map(async (f) => ({ name: f.name, text: await f.text() }))));
      input.remove();
    };
    document.body.appendChild(input);
    input.click();
  });
}

const plural = (n: number, word: string) => `${fmt(n)} ${word}${n === 1 ? '' : 's'}`;
const date = (k: string) => parseKey(k).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export function CronometerImport() {
  const { profile, session, importCronometer, removeImported, days } = useStore();
  const [data, setData] = useState<Data | null>(null);
  const [files, setFiles] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [skip, setSkip] = useState(true);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const imported = Object.values(days).reduce((a, d) => a + d.entries.filter((e) => e.source === 'cronometer').length, 0);

  const choose = async () => {
    setMsg('');
    const picked = await pickFiles();
    if (!picked.length) return;
    const detailFrom = addDays(todayKey(profile), -DETAIL_DAYS);
    const { data: d, unknown, perFile } = readCronometer(picked, { detailFrom });
    const label = { servings: 'food entries', daily: 'daily nutrition', exercises: 'exercises', biometrics: 'biometrics' } as const;
    const empty = perFile.filter((f) => f.kind && f.rows === 0).map((f) => `${f.name} (${label[f.kind!]}) has no rows in its date range`);
    const kinds = new Set(perFile.map((f) => f.kind));
    const missing = (['daily', 'exercises', 'biometrics'] as const).filter((k) => !kinds.has(k)).map((k) => label[k]);
    setFiles(picked.map((f) => f.name));
    const found = d.counts.servings + d.counts.workouts + d.counts.weighIns;
    setData(found ? d : null);
    setMsg(
      [
        !found ? 'Nothing to import from these files.' : '',
        d.counts.namesWithoutCalories
          ? 'Your Food & Recipe Entries file has food names but no calories. Also export Daily Nutrition with “Include diary group rows” checked, and choose it together with the others.'
          : '',
        unknown.length ? `Couldn’t read ${unknown.join(', ')} as a Cronometer export.` : '',
        ...empty,
        missing.length && found ? `No ${missing.join(' or ')} file chosen.` : '',
        empty.length || !found ? 'In Cronometer’s Export Data window, set the range at the top to All Time before exporting.' : '',
      ].filter(Boolean).join(' '),
    );
  };

  const run = async () => {
    if (!data) return;
    setBusy(true);
    const r: ImportResult = await importCronometer(data, { skipLoggedDays: skip });
    setBusy(false);
    setData(null);
    setFiles([]);
    setMsg(
      `Imported ${plural(r.entries, 'entry').replace('entrys', 'entries')} across ${plural(r.days, 'day')}` +
        (r.weighIns ? ` and ${plural(r.weighIns, 'weigh-in')}` : '') +
        (r.skippedDays ? `. Skipped ${plural(r.skippedDays, 'day')} you’d already logged here` : '') +
        (r.error ? `. Saved on this device; it couldn’t sync yet (${r.error}) and will try again next time the app loads` : r.synced ? '. Synced to your account.' : '. Saved on this device.'),
    );
  };

  if (Platform.OS !== 'web') {
    return <Text style={s.dim}>Open Calorie Countdown in a web browser to import from Cronometer.</Text>;
  }

  return (
    <View style={{ gap: 10 }}>
      <Text style={s.dim}>
        In Cronometer, go to More → Your Account → Export Data and set the range at the top to “All Time”. Check “Include diary group rows”, then export
        Daily Nutrition, Food & Recipe Entries, Exercises and Biometrics. Choose all four files here at once. Daily Nutrition has the calories and nutrients
        for each meal; the food file adds the names.
      </Text>
      {!session && <Text style={[s.dim, { color: C.gold }]}>Sign in first if you want the import backed up to your account.</Text>}
      <Button label="Choose Cronometer files" onPress={choose} />

      {data && (
        <View style={[s.card, { gap: 8 }]}>
          <Text style={[s.body, { fontWeight: '600' }]}>Ready to import</Text>
          <Text style={s.dim}>{files.join(', ')}</Text>
          {data.range && <Text style={s.body}>{date(data.range.from)} – {date(data.range.to)}</Text>}
          <Text style={s.body}>
            {plural(data.counts.foodDays, 'day')} of food ({plural(data.counts.servings, 'item')}) · {plural(data.counts.workouts, 'workout')} · {plural(data.counts.weighIns, 'weigh-in')}
          </Text>
          {data.meals.length > 0 && <Text style={s.dim}>Adds your Cronometer groups as meal categories: {data.meals.map((m) => m.label).join(', ')}.</Text>}
          {data.counts.workouts > 0 && (
            <Text style={s.dim}>Cronometer’s exercise calories tend to run high. They’ll count against the clock as logged, so check the Calendar’s scale check afterwards.</Text>
          )}
          <Pressable onPress={() => setSkip(!skip)} accessibilityRole="checkbox" accessibilityState={{ checked: skip }} style={[s.row, { minHeight: 40 }]}>
            <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: skip ? C.glow : C.line, backgroundColor: skip ? C.glow : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              {skip && <Text style={{ color: C.onAccent, fontWeight: '800', fontSize: 13 }}>✓</Text>}
            </View>
            <Text style={[s.body, { flex: 1 }]}>Skip days I’ve already logged in Calorie Countdown</Text>
          </Pressable>
          <Button label={busy ? 'Importing…' : 'Import'} primary disabled={busy} onPress={run} />
        </View>
      )}
      {!!msg && <Text style={[s.dim, { color: msg.startsWith('Imported') ? C.glow : C.coral }]}>{msg}</Text>}

      {imported > 0 && !data && (
        confirmRemove ? (
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            <Text style={[s.body, { flex: 1, minWidth: 200 }]}>Remove all {fmt(imported)} imported entries? Weigh-ins stay. You can import again later.</Text>
            <Button label="Remove" onPress={() => { removeImported(); setConfirmRemove(false); setMsg(''); }} textStyle={{ color: C.coral }} />
            <Button label="Cancel" onPress={() => setConfirmRemove(false)} />
          </View>
        ) : (
          <Pressable onPress={() => setConfirmRemove(true)} accessibilityRole="button" style={{ alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center' }}>
            <Text style={s.dim}>{fmt(imported)} entries came from Cronometer. Remove them</Text>
          </Pressable>
        )
      )}
    </View>
  );
}
