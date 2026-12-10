import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { addDays, dailyBurn, dayKey, eaten, exercised, parseKey } from '@/core/clock';
import { dayNutrition, fmtAmount, macroSplit, NUTRIENTS, targets, type Group } from '@/core/nutrients';
import { useStore } from '@/data/store';
import { Button } from '@/ui/Button';
import { LogList } from '@/ui/LogList';
import { C, F, fmt, s, useThemeMode } from '@/ui/theme';

const GROUPS: Group[] = ['General', 'Vitamins', 'Minerals'];

/** Red under half of target, orange partway, green when met. Limits: green under 80%, orange near, red over. */
function barColor(frac: number, limit?: boolean) {
  if (limit) return frac > 1 ? C.coral : frac >= 0.8 ? C.orange : C.glow;
  return frac >= 1 ? C.glow : frac >= 0.5 ? C.orange : C.coral;
}

function Bar({ label, amount, unit, target, limit }: { label: string; amount: number; unit: string; target?: number; limit?: boolean }) {
  const frac = target ? amount / target : 0;
  return (
    <View style={[s.row, { paddingVertical: 7, gap: 10 }]}
      accessible accessibilityLabel={`${label}: ${fmtAmount(amount)} ${unit}${target ? ` of ${fmtAmount(target)} ${limit ? 'limit' : 'target'}, ${Math.round(frac * 100)} percent` : ''}`}>
      <Text style={{ color: C.ink, fontSize: 14, flex: 1.1 }} numberOfLines={1}>{label}</Text>
      <Text style={[s.dim, { fontSize: 13, flex: 1, textAlign: 'right', fontVariant: ['tabular-nums'] }]} numberOfLines={1}>
        {fmtAmount(amount)} {unit}
      </Text>
      {target ? (
        <View style={{ flex: 1.4, height: 18, borderRadius: 5, backgroundColor: C.track, overflow: 'hidden', justifyContent: 'center' }}>
          <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${Math.min(100, frac * 100)}%`, backgroundColor: barColor(frac, limit) }} />
          <Text style={{ color: frac >= 0.55 ? C.onAccent : C.ink, fontSize: 11, fontWeight: '700', textAlign: 'center', fontVariant: ['tabular-nums'] }}>
            {limit && frac <= 1 ? `${Math.round(frac * 100)}% of limit` : `${Math.round(frac * 100)}%`}
          </Text>
        </View>
      ) : (
        <View style={{ flex: 1.4 }} />
      )}
    </View>
  );
}

/** Ring of calories from protein, carbs and fat, with the total in the middle. */
function EnergyRing({ kcal, split }: { kcal: number; split: { protein: number; carbs: number; fat: number } }) {
  const size = 132;
  const stroke = 16;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const gap = 3; // small break between segments
  const parts = [
    { key: 'protein', frac: split.protein, color: C.protein },
    { key: 'carbs', frac: split.carbs, color: C.carbs },
    { key: 'fat', frac: split.fat, color: C.fat },
  ].filter((p) => p.frac > 0);
  let offset = 0;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={C.track} strokeWidth={stroke} fill="none" />
        {parts.map((p) => {
          const len = Math.max(0, p.frac * circ - (parts.length > 1 ? gap : 0));
          const el = (
            <Circle key={p.key} cx={size / 2} cy={size / 2} r={r} stroke={p.color} strokeWidth={stroke} fill="none"
              strokeDasharray={`${len} ${circ - len}`} strokeDashoffset={-offset} rotation={-90} origin={`${size / 2}, ${size / 2}`} />
          );
          offset += p.frac * circ;
          return el;
        })}
      </Svg>
      <Text style={{ fontFamily: F.digits, fontSize: 24, color: C.ink, fontVariant: ['tabular-nums'] }}>{fmt(kcal)}</Text>
      <Text style={[s.dim, { fontSize: 12, marginTop: -2 }]}>kcal</Text>
    </View>
  );
}

export default function ReportScreen() {
  useThemeMode(); // re-render on light/dark switch
  const { profile, days } = useStore();
  const todayK = dayKey(new Date());
  const [day, setDay] = useState(todayK);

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

  const log = days[day];
  const entries = log?.entries ?? [];
  const food = eaten(log);
  const moved = exercised(log);
  const budget = dailyBurn(profile) - profile.deficitTarget;
  const goal = targets(profile, budget);
  const { totals, foodKcal, coveredKcal } = dayNutrition(entries);
  const coverage = foodKcal ? coveredKcal / foodKcal : 0;
  const split = macroSplit(totals);
  const title = day === todayK ? 'Today' : day === addDays(todayK, -1) ? 'Yesterday' : parseKey(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

  const nav = (label: string, to: string, disabled = false) => (
    <Pressable onPress={() => setDay(to)} disabled={disabled} accessibilityRole="button" accessibilityLabel={label}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : 1 }}>
      <Text style={{ color: C.ink, fontSize: 24 }}>{label === 'Previous day' ? '‹' : '›'}</Text>
    </Pressable>
  );

  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <View style={[s.row, { justifyContent: 'space-between', marginBottom: 8 }]}>
          {nav('Previous day', addDays(day, -1))}
          <Text style={s.h1}>{title}</Text>
          {nav('Next day', addDays(day, 1), day >= todayK)}
        </View>

        <View style={[s.card, { flexDirection: 'row', justifyContent: 'space-around' }]}>
          {[
            { label: 'Eaten', value: `+${fmt(food)}`, color: C.coral },
            { label: 'Burned (exercise)', value: `−${fmt(moved)}`, color: C.glow },
            { label: 'Net', value: fmt(food - moved), color: C.ink },
          ].map((x) => (
            <View key={x.label} style={{ alignItems: 'center' }}>
              <Text style={{ fontFamily: F.digits, fontSize: 22, color: x.color, fontVariant: ['tabular-nums'] }}>{x.value}</Text>
              <Text style={s.dim}>{x.label}</Text>
            </View>
          ))}
        </View>

        <Text style={s.h2}>Log</Text>
        {entries.length ? <LogList day={day} entries={entries} hint /> : <Text style={s.dim}>Nothing logged this day.</Text>}

        <Text style={s.h2}>Nutrients</Text>
        {foodKcal > 0 && (
          <Text style={[s.dim, { marginBottom: 6 }]}>
            {coverage >= 0.995
              ? 'Every food today has nutrient data.'
              : `Nutrient data covers ${Math.round(coverage * 100)}% of today’s calories. Foods you type in by hand count toward calories only, so the real totals are higher.`}
          </Text>
        )}
        {split && (
          <View style={[s.card, s.row, { gap: 18, marginBottom: 8, flexWrap: 'wrap' }]}>
            <EnergyRing kcal={food} split={split} />
            <View style={{ flex: 1, minWidth: 150, gap: 10 }}>
              <Text style={[s.dim, { fontWeight: '700', color: C.ink }]}>Energy from</Text>
              {([
                ['Protein', 'protein', C.protein],
                ['Carbs', 'carbs', C.carbs],
                ['Fat', 'fat', C.fat],
              ] as const).map(([label, key, color]) => (
                <View key={key} style={[s.row, { justifyContent: 'space-between' }]}>
                  <View style={s.row}>
                    <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />
                    <Text style={{ color: C.ink, fontSize: 14 }}>{label}</Text>
                  </View>
                  <Text style={[s.dim, { fontVariant: ['tabular-nums'] }]}>
                    {fmtAmount(totals[key] ?? 0)} g · {Math.round(split[key] * 100)}%
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}
        {!foodKcal && <Text style={s.dim}>Log foods from search to see protein, vitamins and minerals.</Text>}
        {foodKcal > 0 &&
          GROUPS.map((g) => (
            <View key={g} style={[s.card, { marginBottom: 8 }]}>
              <Text style={[s.dim, { fontWeight: '700', color: C.ink, marginBottom: 4 }]}>{g}</Text>
              {NUTRIENTS.filter((n) => n.group === g).map((n) => (
                <Bar key={n.key} label={n.label} amount={totals[n.key] ?? 0} unit={n.unit} target={goal[n.key]} limit={n.limit} />
              ))}
            </View>
          ))}
        {foodKcal > 0 && (
          <Text style={[s.dim, { fontSize: 13 }]}>
            Targets are US daily recommended intakes for your age and sex. Protein shows the minimum (0.8 g per kg); on a cut, many people aim higher. Sodium and saturated fat are upper limits.
          </Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
