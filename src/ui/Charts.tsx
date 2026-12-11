import { useState } from 'react';
import { Platform, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { parseKey } from '@/core/clock';

import { C, fmt } from './theme';

const FONT = Platform.OS === 'web' ? 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif' : undefined;
const short = (k: string) => parseKey(k).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export type NetBar = { k: string; val: number | null; color?: string };

/** Net vs burn: surplus up, deficit down, zero in the middle. One bar a day, or a week. */
export function NetChart({ bars, week, height = 200 }: { bars: NetBar[]; week: boolean; height?: number }) {
  const [W, setW] = useState(0);
  const vals = bars.filter((b) => b.val != null).map((b) => Math.abs(b.val as number));
  const raw = Math.max(1, ...vals);
  const step = raw > 2000 ? 1000 : raw > 800 ? 500 : 250;
  const hi = Math.ceil(raw / step) * step;
  const lo = -hi;
  const ml = 44, mr = 8, mt = 8, mb = 22;
  const iw = Math.max(0, W - ml - mr), ih = height - mt - mb;
  const y = (v: number) => mt + ((hi - v) / (hi - lo)) * ih;
  const bw = bars.length ? iw / bars.length : 0;
  const gap = Math.min(4, bw * 0.25);
  const ticks: number[] = [];
  for (let v = lo; v <= hi; v += step) ticks.push(v);
  const tickLabel = (v: number) => (v === 0 ? '0' : `${v > 0 ? '+' : '−'}${Math.abs(v) >= 1000 ? `${(Math.abs(v) / 1000).toFixed(v % 1000 ? 1 : 0)}k` : Math.abs(v)}`);
  const labels = [...new Set(W < 520 ? [0, bars.length - 1] : [0, Math.floor(bars.length / 2), bars.length - 1])].filter((i) => i >= 0);
  return (
    <View style={{ height, marginTop: 8 }} onLayout={(e) => setW(e.nativeEvent.layout.width)}
      accessible accessibilityLabel={`Bar chart of net calories against your burn each ${week ? 'week' : 'day'}`}>
      {W > 0 && (
        <Svg width={W} height={height}>
          {ticks.map((v) => (
            <Line key={`g${v}`} x1={ml} x2={W - mr} y1={y(v)} y2={y(v)} stroke={C.line} strokeWidth={v === 0 ? 1.5 : 1} />
          ))}
          {ticks.map((v) => (
            <SvgText key={`t${v}`} x={ml - 6} y={y(v) + 4} fill={C.dim} fontSize={11} fontFamily={FONT} textAnchor="end">{tickLabel(v)}</SvgText>
          ))}
          {bars.map((b, i) => {
            const x = ml + i * bw + gap / 2;
            const w = Math.max(1, bw - gap);
            if (b.val == null) return <Rect key={b.k} x={x} y={y(0) - 1} width={w} height={2} fill={C.line} />;
            const y0 = y(Math.max(0, b.val)), y1 = y(Math.min(0, b.val));
            return <Rect key={b.k} x={x} y={y0} width={w} height={Math.max(1, y1 - y0)} rx={Math.min(3, w / 3)} fill={b.color ?? C.dim} opacity={0.85} />;
          })}
          {labels.map((i) => {
            const first = i === 0, last = i === bars.length - 1;
            return (
              <SvgText key={`l${i}`} x={first ? ml : last ? W - mr : ml + i * bw + bw / 2} y={height - 4} fill={C.dim} fontSize={11} fontFamily={FONT}
                textAnchor={first ? 'start' : last ? 'end' : 'middle'}>
                {`${week ? 'Week of ' : ''}${short(bars[i].k)}`}
              </SvgText>
            );
          })}
        </Svg>
      )}
    </View>
  );
}

/** Measured burn day by day (green line) against the formula (dashed). */
export function BurnChart({ pts, formula, height = 180 }: { pts: { k: string; v: number }[]; formula: number; height?: number }) {
  const [W, setW] = useState(0);
  const vals = [...pts.map((p) => p.v), formula];
  const lo = Math.floor((Math.min(...vals) - 50) / 100) * 100;
  const hi = Math.ceil((Math.max(...vals) + 50) / 100) * 100;
  const step = hi - lo > 800 ? 200 : 100;
  const ml = 48, mr = 8, mt = 8, mb = 22;
  const iw = Math.max(0, W - ml - mr), ih = height - mt - mb;
  const x = (i: number) => ml + (pts.length === 1 ? iw / 2 : (i / (pts.length - 1)) * iw);
  const y = (v: number) => mt + ((hi - v) / (hi - lo)) * ih;
  const ticks: number[] = [];
  for (let v = lo; v <= hi; v += step) ticks.push(v);
  const last = pts[pts.length - 1];
  return (
    <View style={{ height, marginTop: 4 }} onLayout={(e) => setW(e.nativeEvent.layout.width)}
      accessible accessibilityLabel={`Line chart of measured burn, ending at ${fmt(last.v)} a day, against the formula's ${fmt(formula)}`}>
      {W > 0 && (
        <Svg width={W} height={height}>
          {ticks.map((v) => (
            <Line key={`g${v}`} x1={ml} x2={W - mr} y1={y(v)} y2={y(v)} stroke={C.line} />
          ))}
          {ticks.map((v) => (
            <SvgText key={`t${v}`} x={ml - 6} y={y(v) + 4} fill={C.dim} fontSize={11} fontFamily={FONT} textAnchor="end">{v.toLocaleString('en-US')}</SvgText>
          ))}
          <Line x1={ml} x2={W - mr} y1={y(formula)} y2={y(formula)} stroke={C.dim} strokeDasharray="5 4" />
          <Path d={pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ')} fill="none" stroke={C.glow} strokeWidth={2.5} strokeLinejoin="round" />
          <Circle cx={x(pts.length - 1)} cy={y(last.v)} r={4} fill={C.glow} />
          {[...new Set([0, pts.length - 1])].map((i) => (
            <SvgText key={`l${i}`} x={i ? W - mr : ml} y={height - 4} fill={C.dim} fontSize={11} fontFamily={FONT} textAnchor={i ? 'end' : 'start'}>{short(pts[i].k)}</SvgText>
          ))}
        </Svg>
      )}
    </View>
  );
}
