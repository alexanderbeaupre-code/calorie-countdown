import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatReading, validReading } from '../src/core/biometrics.ts';

test('readings format with their units', () => {
  assert.equal(formatReading({ kind: 'body_fat', value: 18.46 }), '18.5%');
  assert.equal(formatReading({ kind: 'blood_pressure', value: 120, value2: 80 }), '120/80 mmHg');
  assert.equal(formatReading({ kind: 'sleep', value: 7.5 }), '7.5 hours');
});

test('readings outside a sane range are refused', () => {
  assert.equal(validReading('body_fat', 2), false);
  assert.equal(validReading('body_fat', 18), true);
  assert.equal(validReading('blood_pressure', 120), false); // needs diastolic
  assert.equal(validReading('blood_pressure', 80, 120), false); // diastolic must be lower
  assert.equal(validReading('blood_pressure', 120, 80), true);
  assert.equal(validReading('weight', 165), true);
});

test('exercise search, calories and the three quick picks', async () => {
  const { searchExercises, exerciseKcal, topThree, exerciseOf } = await import('../src/core/exercises.ts');
  assert.equal(searchExercises('jog')[0].key, 'run');
  assert.equal(searchExercises('bike')[0].key, 'cycle');
  assert.equal(exerciseKcal(3.5, 30, 165), 94); // walking 3 mph, 30 min, 165 lb: (3.5 − 1) × 74.8 kg × 0.5 h
  assert.equal(exerciseOf('Run, 6 mph (10 min/mi), 30 min')?.key, 'run');
  const days = { '2026-12-10': { entries: [] }, '2026-12-09': { entries: [] } };
  const count = (d: { entries: unknown[] }) => (d === days['2026-12-10'] ? ['swim', 'swim'] : ['yoga']);
  assert.deepEqual(topThree(days as never, '2026-12-11', count as never, ['walk', 'run', 'cycle']), ['swim', 'yoga', 'walk']);
  assert.deepEqual(topThree({}, '2026-12-11', () => [], ['walk', 'run', 'cycle']), ['walk', 'run', 'cycle']);
});
