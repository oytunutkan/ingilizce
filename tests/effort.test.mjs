import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startEffort, addEffort, minutesOf } from '../js/core/effort.js';

const SEC = 1000;

test('time between two taps counts, at most one minute of it', () => {
  let e = startEffort(0);
  e = addEffort(e, 20 * SEC);
  e = addEffort(e, 15 * 60 * SEC); // telefon masada kaldı
  assert.equal(e.ms, 80 * SEC);
  assert.equal(addEffort(e, 15 * 60 * SEC + 5 * SEC).ms, 85 * SEC);
});

test('speaking aloud is counted separately as well', () => {
  let e = startEffort(0);
  e = addEffort(e, 12 * SEC);
  e = addEffort(e, 20 * SEC, { spoken: 12 * SEC });
  assert.deepEqual([e.ms, e.voiceMs], [20 * SEC, 12 * SEC]);
});

test('a long text may take longer than a minute', () => {
  assert.equal(addEffort(startEffort(0), 4 * 60 * SEC, { max: 5 * 60 * SEC }).ms, 240 * SEC);
});

test('an unfinished session is carried into the next one', () => {
  const next = startEffort(100 * SEC, { ms: 90 * SEC, voiceMs: 30 * SEC });
  assert.deepEqual([addEffort(next, 110 * SEC).ms, next.voiceMs], [100 * SEC, 30 * SEC]);
});

test('a clock that is set back does not take time away', () => {
  assert.equal(addEffort(startEffort(50 * SEC), 10 * SEC).ms, 0);
});

test('minutes keep one decimal', () => {
  assert.deepEqual([minutesOf(0), minutesOf(100 * SEC), minutesOf(599 * SEC)], [0, 1.7, 10]);
});
