import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, G, Path, Text as SvgText } from 'react-native-svg';

import { addDays, dailyBurn, todayKey, eaten, exercised, parseKey } from '@/core/clock';
import { dayNutrition, fmtAmount, macroSplit, NUTRIENTS, targets, type Group } from '@/core/nutrients';
import { planTargets } from '@/core/plan';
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
      <Text style={{ color: C.ink, fontSize: 14, flex: 1.6 }} numberOfLines={1}>{label}</Text>
      <Text style={[s.dim, { fontSize: 13, flex: 0.9, textAlign: 'right', fontVariant: ['tabular-nums'] }]} numberOfLines={1}>
        {fmtAmount(amount)} {unit}
      </Text>
      {target ? (
        <View style={{ flex: 1.4, height: 12, borderRadius: 4, backgroundColor: C.track, overflow: 'hidden' }}>
          <View style={{ width: `${Math.min(100, frac * 100)}%`, height: '100%', backgroundColor: barColor(frac, limit) }} />
        </View>
      ) : (
        <View style={{ flex: 1.4 }} />
      )}
      <Text style={[s.dim, { fontSize: 13, width: 42, textAlign: 'right', fontVariant: ['tabular-nums'] }]}>
        {target ? `${Math.round(frac * 100)}%` : ''}
      </Text>
    </View>
  );
}

const PIE_FONT = Platform.OS === 'web' ? 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif' : undefined;

/** Pie of calories from protein, carbs and fat, each slice labelled with its share. */
function MacroPie({ split }: { split: { protein: number; carbs: number; fat: number } }) {
  const size = 240;
  const r = size / 2 - 2;
  const c = size / 2;
  const parts = [
    { key: 'protein', label: 'Protein', frac: split.protein, color: C.protein },
    { key: 'carbs', label: 'Carbs', frac: split.carbs, color: C.carbs },
    { key: 'fat', label: 'Fat', frac: split.fat, color: C.fat },
  ].filter((p) => p.frac > 0.0005);
  const point = (angle: number, radius: number) => [c + radius * Math.sin(angle), c - radius * Math.cos(angle)];
  let start = 0;
  return (
    <Svg width={size} height={size} accessibilityLabel={parts.map((p) => `${p.label} ${Math.round(p.frac * 100)} percent`).join(', ')}>
      {parts.length === 1 && <Circle cx={c} cy={c} r={r} fill={parts[0].color} />}
      {parts.map((p) => {
        const end = start + p.frac * 2 * Math.PI;
        const [x1, y1] = point(start, r);
        const [x2, y2] = point(end, r);
        const mid = (start + end) / 2;
        const [lx, ly] = point(mid, parts.length === 1 ? 0 : r * 0.58);
        const big = end - start > Math.PI ? 1 : 0;
        start = end;
        return (
          <G key={p.key}>
            {parts.length > 1 && (
              <Path d={`M ${c} ${c} L ${x1} ${y1} A ${r} ${r} 0 ${big} 1 ${x2} ${y2} Z`} fill={p.color} stroke={C.panel} strokeWidth={2} />
            )}
            {p.frac >= 0.08 && (
              <>
                <SvgText x={lx} y={ly - 3} fill="#FFFFFF" fontSize={14} fontWeight="600" fontFamily={PIE_FONT} textAnchor="middle">{p.label}</SvgText>
                <SvgText x={lx} y={ly + 14} fill="#FFFFFF" fontSize={17} fontWeight="700" fontFamily={PIE_FONT} textAnchor="middle">{`${Math.round(p.frac * 100)}%`}</SvgText>
              </>
            )}
          </G>
        );
      })}
    </Svg>
  );
}

export default function ReportScreen() {
  useThemeMode(); // re-render on light/dark switch
  const { profile, days } = useStore();
  const todayK = todayKey(profile);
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
  const budget = dailyBurn(profile) - planTargets(profile, days, todayK, new Date()).targetOn(day);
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
          <View style={[s.card, { alignItems: 'center', gap: 14, marginBottom: 8 }]}>
            <Text style={[s.dim, { fontWeight: '700', color: C.ink, alignSelf: 'flex-start' }]}>Where your {fmt(food)} calories came from</Text>
            <MacroPie split={split} />
            <View style={[s.row, { justifyContent: 'center', gap: 18, flexWrap: 'wrap' }]}>
              {([
                ['Protein', 'protein', C.protein],
                ['Carbs', 'carbs', C.carbs],
                ['Fat', 'fat', C.fat],
              ] as const).map(([label, key, color]) => (
                <View key={key} style={[s.row, { gap: 6 }]}>
                  <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: color }} />
                  <Text style={{ color: C.ink, fontSize: 14 }}>{label}</Text>
                  <Text style={[s.dim, { fontVariant: ['tabular-nums'] }]}>{fmtAmount(totals[key] ?? 0)} g</Text>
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
