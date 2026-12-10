import { StyleSheet } from 'react-native';

export const C = {
  bg: '#08110C',
  panel: '#0F1C15',
  panelHi: '#123222',
  line: '#1F3328',
  ink: '#E6F2EA',
  dim: '#8AA596',
  glow: '#6DFFA0',
  gold: '#FFD166',
  coral: '#FF8A6B',
  hitBg: '#12402A',
  hitLine: '#2D7A4F',
  bigBg: '#3A3412',
  bigLine: '#8A7322',
  missBg: '#3A1A16',
  missLine: '#7A3329',
};

export const F = { digits: 'ChakraPetch_600SemiBold', label: 'ChakraPetch_500Medium' };

export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
export const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmt(Math.abs(n))}`;

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  scroll: { padding: 16, paddingBottom: 48, width: '100%', maxWidth: 640, alignSelf: 'center', gap: 4 },
  h1: { fontFamily: F.digits, fontSize: 24, color: C.ink },
  h2: { fontFamily: F.digits, fontSize: 19, color: C.ink, marginTop: 24, marginBottom: 10 },
  body: { color: C.ink, fontSize: 16, lineHeight: 23 },
  dim: { color: C.dim, fontSize: 14, lineHeight: 20 },
  card: { backgroundColor: C.panel, borderColor: C.line, borderWidth: 1, borderRadius: 16, padding: 14 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    flex: 1, minWidth: 0, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: '#0B1510',
    color: C.ink, paddingHorizontal: 12, fontSize: 16,
  },
  btn: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: C.ink, fontSize: 16, fontWeight: '600' },
  primary: { backgroundColor: C.glow, borderColor: C.glow },
  primaryText: { color: '#05200F', fontWeight: '700', fontSize: 16 },
});
