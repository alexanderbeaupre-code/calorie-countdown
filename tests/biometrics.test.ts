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
