import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { addDays, dailyBurn, dayKey, eaten, exercised, parseKey } from '@/core/clock';
import { dayNutrition, fmtAmount, macroSplit, NUTRIENTS, targets, type Group } from '@/core/nutrients';
import { useStore } from '@/data/store';
import { Button } from '@/ui/Button';
import { LogList } from '@/ui/LogList';
import { C, F, fmt, s, useThemeMode } from '@/ui/theme';

const GROUPS: Group[] = ['General', 'Vitamins', 'Minerals'];

function Bar({ label, amount, unit, target, limit }: { label: string; amount: number; unit: string; target?: number; limit?: boolean }) {
  const frac = target ? amount / target : 0;
  // Food is red throughout; a limit you have gone over turns gold as a warning
  const color = limit && frac > 1 ? C.gold : C.coral;
  return (
    <View style={{ paddingVertical: 6 }} accessible accessibilityLabel={`${label}: ${fmtAmount(amount)} ${unit}${target ? ` of ${fmtAmount(target)} ${limit ? 'limit' : 'target'}` : ''}`}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Text style={{ color: C.ink, fontSize: 15 }}>{label}</Text>
        <Text style={[s.dim, { fontVariant: ['tabular-nums'] }]}>
          {fmtAmount(amount)}{target ? ` / ${fmtAmount(target)}` : ''} {unit}
          {target ? `  ${Math.round(frac * 100)}%` : ''}
          {limit ? ' limit' : ''}
        </Text>
      </View>
      {target ? (
        <View style={{ height: 6, borderRadius: 6, backgroundColor: C.track, marginTop: 4, overflow: 'hidden' }}>
          <View style={{ width: `${Math.min(100, frac * 100)}%`, height: '100%', backgroundColor: color, opacity: 0.8 }} />
        </View>
      ) : null}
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
          <View style={[s.card, { gap: 8, marginBottom: 8 }]}>
            <View style={{ flexDirection: 'row', height: 10, borderRadius: 6, overflow: 'hidden' }}>
              <View style={{ flex: split.protein, backgroundColor: C.coral }} />
              <View style={{ flex: split.carbs, backgroundColor: C.gold }} />
              <View style={{ flex: split.fat, backgroundColor: C.dim }} />
            </View>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Text style={[s.dim, { color: C.coral }]}>Protein {Math.round(split.protein * 100)}%</Text>
              <Text style={[s.dim, { color: C.gold }]}>Carbs {Math.round(split.carbs * 100)}%</Text>
              <Text style={[s.dim, { color: C.dim }]}>Fat {Math.round(split.fat * 100)}%</Text>
            </View>
          </View>
        )}
        {!foodKcal && <Text style={s.dim}>Log foods from search to see protein, vitamins and minerals.</Text>}
        {foodKcal > 0 &&
          GROUPS.map((g) => (
            <View key={g} style={[s.card, { marginBottom: 8 }]}>
              <Text style={[s.dim, { fontWeight: '700', color: C.ink, marginBottom: 2 }]}>{g}</Text>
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
