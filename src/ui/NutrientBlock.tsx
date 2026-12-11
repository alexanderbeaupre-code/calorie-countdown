import { Platform, Text, View } from 'react-native';
import Svg, { Circle, G, Path, Text as SvgText } from 'react-native-svg';

import { fmtAmount, NUTRIENTS, type Group, type Nutrients } from '@/core/nutrients';

import { C, fmt, s } from './theme';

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


/** Macro pie and nutrient bars for a day or a daily average. */
export function NutrientBlock({ totals, goal, split, kcal, average }: { totals: Nutrients; goal: Nutrients; split: { protein: number; carbs: number; fat: number } | null; kcal: number; average?: boolean }) {
  return (
    <>
      {split && (
        <View style={[s.card, { alignItems: 'center', gap: 14, marginBottom: 8 }]}>
          <Text style={[s.dim, { fontWeight: '700', color: C.ink, alignSelf: 'flex-start' }]}>Where your {fmt(kcal)} calories{average ? ' a day' : ''} came from</Text>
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
      {GROUPS.map((g) => (
        <View key={g} style={[s.card, { marginBottom: 8 }]}>
          <Text style={[s.dim, { fontWeight: '700', color: C.ink, marginBottom: 4 }]}>{g}</Text>
          {NUTRIENTS.filter((n) => n.group === g).map((n) => (
            <Bar key={n.key} label={n.label} amount={totals[n.key] ?? 0} unit={n.unit} target={goal[n.key]} limit={n.limit} />
          ))}
        </View>
      ))}
      <Text style={[s.dim, { fontSize: 13 }]}>
        Targets are US daily recommended intakes for your age and sex. Protein shows the minimum (0.8 g per kg); on a cut, many people aim higher. Sodium and saturated fat are upper limits.
      </Text>
    </>
  );
}
