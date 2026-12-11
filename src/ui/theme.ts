/**
 * Colors and shared styles, in a dark and a light version.
 *
 * `C` and `s` are live objects: applyTheme() swaps their contents, and every screen
 * re-renders through ThemeContext, so components keep reading `C.x` / `s.x` as before.
 * Food is red (coral), exercise is green (glow) in both themes.
 *
 * This relies on plain re-renders, so the React Compiler is off (app.json): it would cache
 * output that reads these objects and miss a theme switch.
 */
import { createContext, useContext } from 'react';
import { StyleSheet } from 'react-native';

export type ThemeMode = 'dark' | 'light';

const dark = {
  bg: '#08110C',
  panel: '#0F1C15',
  panelHi: '#123222',
  line: '#1F3328',
  field: '#0B1510', // inputs and inset panels
  track: '#05100A', // empty part of progress bars
  segBg: 'rgba(0,0,0,0.3)',
  ink: '#E6F2EA',
  dim: '#8AA596',
  glow: '#6DFFA0', // exercise, burn, on-track
  glowSoft: '#1A3A28',
  gold: '#FFD43B',
  coral: '#FF8A6B', // food
  coralSoft: '#3A1D16',
  onAccent: '#05200F', // text on a filled green/gold/coral button
  hitBg: '#12402A',
  hitLine: '#2D7A4F',
  teal: '#4FD6CB', // in a deficit, short of the goal
  shortBg: '#0F3331',
  shortLine: '#2A7D76',
  missBg: '#3A1A16',
  missLine: '#7A3329',
  glowRadius: 16, // glow behind the big clock digits
  orange: '#FF9A3C', // nutrient bars: partway to target
  protein: '#5BD38A', // macro colors (energy breakdown)
  carbs: '#3FC1D9',
  fat: '#B57BE0',
  blue: '#5AA9FF', // biometrics
  blueSoft: '#14263D',
  yellow: '#F5D04C', // notes
  yellowSoft: '#3A3214',
};

const light: typeof dark = {
  // Clean, neutral light theme: near-white page, white cards, soft gray lines
  bg: '#F6F7F9',
  panel: '#FFFFFF',
  panelHi: '#EEF8F1',
  line: '#E1E4E9',
  field: '#FFFFFF',
  track: '#ECEEF2',
  segBg: '#EEF0F3',
  ink: '#1E2329',
  dim: '#6A717B',
  glow: '#23A94F',
  glowSoft: '#E3F5E9',
  gold: '#F2A20C',
  coral: '#E4513C',
  coralSoft: '#FDECE8',
  onAccent: '#FFFFFF',
  hitBg: '#E6F6EC',
  hitLine: '#8FD3A6',
  teal: '#12A196',
  shortBg: '#DDF4F1',
  shortLine: '#86D3CB',
  missBg: '#FDE9E5',
  missLine: '#F0A496',
  glowRadius: 0,
  orange: '#F28A1E',
  protein: '#3DBE6E',
  carbs: '#2BB0C9',
  fat: '#A564D3',
  blue: '#2F7FE0',
  blueSoft: '#E6F0FC',
  yellow: '#B98A00',
  yellowSoft: '#FCF4D9',
};

export const C = { ...dark };

export const F = { digits: 'ChakraPetch_600SemiBold', label: 'ChakraPetch_500Medium' };

export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
export const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmt(Math.abs(n))}`;

const makeStyles = () =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: C.bg },
    scroll: { padding: 16, paddingBottom: 48, width: '100%', maxWidth: 640, alignSelf: 'center', gap: 4 },
    h1: { fontFamily: F.digits, fontSize: 24, color: C.ink },
    h2: { fontFamily: F.digits, fontSize: 19, color: C.ink, marginTop: 24, marginBottom: 10 },
    body: { color: C.ink, fontSize: 16, lineHeight: 23 },
    dim: { color: C.dim, fontSize: 14, lineHeight: 20 },
    card: { backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 16, padding: 14 },
    row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
    input: {
      flex: 1, minWidth: 0, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.field,
      color: C.ink, paddingHorizontal: 12, fontSize: 16,
    },
    btn: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
    btnText: { color: C.ink, fontSize: 16, fontWeight: '600' },
    primary: { backgroundColor: C.glow, borderColor: C.glow },
    primaryText: { color: C.onAccent, fontWeight: '700', fontSize: 16 },
  });

export const s = { ...makeStyles() };

let current: ThemeMode = 'dark';

/** Switch palettes in place. Call before the re-render (ThemeContext value change) that should show it. */
export function applyTheme(mode: ThemeMode) {
  if (mode === current) return;
  current = mode;
  Object.assign(C, mode === 'light' ? light : dark);
  Object.assign(s, makeStyles());
}

export const ThemeContext = createContext<ThemeMode>('dark');
/** Subscribe a component to theme changes (re-renders it when the theme switches). */
export const useThemeMode = () => useContext(ThemeContext);

/** Whether a Pressable is hovered (web only; always false on phones). */
export const hov = (state: object) => !!(state as { hovered?: boolean }).hovered;
