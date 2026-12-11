/** A bowl of hot soup with a spoon: the recipe icon. Outline when off, filled when on. */
import Svg, { Line, Path } from 'react-native-svg';

import { C } from './theme';

export function SoupIcon({ size = 18, on = false, color }: { size?: number; on?: boolean; color?: string }) {
  const c = color ?? (on ? C.ink : C.dim);
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Line x1={13.5} y1={11} x2={20} y2={2.5} />
      <Path d="M3 11 H21 A9 8 0 0 1 3 11 Z" fill={on ? c : 'none'} />
      <Line x1={9} y1={21} x2={15} y2={21} />
      <Path d="M7.5 8 c-1 -1.3 1 -2.2 0 -3.6" />
      <Path d="M11 8 c-1 -1.3 1 -2.2 0 -3.6" />
    </Svg>
  );
}
