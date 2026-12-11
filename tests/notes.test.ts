import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanNoteKind, formatNote, noteDef, ratingWord, validNote } from '../src/core/notes.ts';

test('ratings read with their words', () => {
  assert.equal(ratingWord('hunger', 4), 'Very hungry');
  assert.equal(ratingWord('Cravings', 1), 'Very low');
  assert.equal(formatNote({ kind: 'mood', rating: 5, text: ' after a walk ' }), '5/5 · Great · after a walk');
  assert.equal(formatNote({ kind: 'note', rating: null, text: 'Long meeting' }), 'Long meeting');
});

test('notes need text, ratings need 1 to 5', () => {
  assert.equal(validNote('note', null, '  '), false);
  assert.equal(validNote('note', null, 'hi'), true);
  assert.equal(validNote('energy', null, 'tired'), false);
  assert.equal(validNote('energy', 3, ''), true);
  assert.equal(validNote('Stress', 6, ''), false);
});

test('your own pills are rating kinds with tidy names', () => {
  assert.equal(cleanNoteKind('  late   night snacks '), 'Late night snacks');
  assert.equal(noteDef('Stress').rating, true);
  assert.equal(noteDef('note').rating, false);
});
