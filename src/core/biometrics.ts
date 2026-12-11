/**
 * Biometrics: weight plus readings like body fat, waist, resting heart rate, blood pressure,
 * glucose and sleep. Weight is kept as the day's weigh-in (it drives the trend and the burn);
 * the rest are readings on the day. Readings carry a source so Apple Health can add them later.
 */
export type BioKind = 'body_fat' | 'waist' | 'resting_hr' | 'blood_pressure' | 'glucose' | 'sleep';
export type Reading = { id: string; kind: BioKind; value: number; value2?: number | null; at: number; source?: 'manual' | 'apple_health'; timeSet?: boolean };

export type BioDef = { kind: 'weight' | BioKind; label: string; unit: string; min: number; max: number; step?: number; second?: { label: string; min: number; max: number } };

export const BIOMETRICS: BioDef[] = [
  { kind: 'weight', label: 'Weight', unit: 'lb', min: 50, max: 1000 },
  { kind: 'body_fat', label: 'Body fat', unit: '%', min: 3, max: 60 },
  { kind: 'waist', label: 'Waist', unit: 'in', min: 15, max: 80 },
  { kind: 'resting_hr', label: 'Resting heart rate', unit: 'bpm', min: 25, max: 200 },
  { kind: 'blood_pressure', label: 'Blood pressure', unit: 'mmHg', min: 60, max: 260, second: { label: 'Diastolic', min: 30, max: 180 } },
  { kind: 'glucose', label: 'Blood glucose', unit: 'mg/dL', min: 20, max: 600 },
  { kind: 'sleep', label: 'Sleep', unit: 'hours', min: 0, max: 24 },
];

export const bioDef = (kind: BioDef['kind']) => BIOMETRICS.find((b) => b.kind === kind)!;

export const DEFAULT_BIO_PILLS: BioDef['kind'][] = ['weight', 'body_fat', 'sleep'];

const BIO_WORDS: Record<BioDef['kind'], string> = {
  weight: 'weigh scale', body_fat: 'bodyfat fat percent bf', waist: 'measurement circumference', resting_hr: 'heart rate hr pulse bpm rhr',
  blood_pressure: 'bp systolic diastolic', glucose: 'sugar blood glucose', sleep: 'hours rest',
};

export function searchBiometrics(q: string): BioDef[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return BIOMETRICS.filter((b) => words.every((w) => `${b.label} ${BIO_WORDS[b.kind]}`.toLowerCase().includes(w)));
}

/** "18.5%", "120/80 mmHg", "7.5 hours" */
export function formatReading(r: Pick<Reading, 'kind' | 'value' | 'value2'>): string {
  const d = bioDef(r.kind);
  const n = (x: number) => String(Math.round(x * 10) / 10);
  if (r.kind === 'blood_pressure') return `${n(r.value)}/${n(r.value2 ?? 0)} ${d.unit}`;
  return d.unit === '%' ? `${n(r.value)}%` : `${n(r.value)} ${d.unit}`;
}

/** Whether a value (and the second value, for blood pressure) is in range for its kind. */
export function validReading(kind: BioDef['kind'], value: number, value2?: number): boolean {
  const d = bioDef(kind);
  if (!(value >= d.min && value <= d.max)) return false;
  if (d.second) return value2 != null && value2 >= d.second.min && value2 <= d.second.max && value2 < value;
  return true;
}
