import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analysePauses } from '../js/core/pauses.js';

const rep = (value, n) => Array(n).fill(value);

test('long pauses are silences of one second or more inside speech', () => {
  const db = [...rep(-20, 20), ...rep(-60, 12), ...rep(-20, 10), ...rep(-60, 5), ...rep(-20, 5), ...rep(-60, 30)];
  assert.deepEqual(analysePauses(db, 100), { speechMs: 3500, longPauses: 1, longestMs: 1200 });
});

test('a silence just under a second is a normal breath', () => {
  const db = [...rep(-20, 20), ...rep(-60, 19), ...rep(-20, 20)];
  assert.deepEqual(analysePauses(db, 50), { speechMs: 2000, longPauses: 0, longestMs: 950 });
});

test('silence before the first and after the last word is not a pause', () => {
  const db = [...rep(-60, 40), ...rep(-20, 30), ...rep(-60, 40)];
  assert.deepEqual(analysePauses(db, 100), { speechMs: 3000, longPauses: 0, longestMs: 0 });
});

test('a noisy room raises the limit, a silent recording has no speech', () => {
  const fan = [...rep(-20, 20), ...rep(-42, 15), ...rep(-20, 20)];
  assert.deepEqual(analysePauses(fan, 100), { speechMs: 4000, longPauses: 1, longestMs: 1500 });
  const uneven = [...rep(-20, 20), ...rep(-42, 7), ...rep(-36, 8), ...rep(-20, 20)];
  assert.deepEqual(analysePauses(uneven, 100), { speechMs: 4000, longPauses: 1, longestMs: 1500 }, 'dalgalanan gürültü');
  assert.deepEqual(analysePauses(rep(-20, 30), 100), { speechMs: 3000, longPauses: 0, longestMs: 0 }, 'hiç susmadan konuşmak');
  assert.deepEqual(analysePauses(rep(-70, 30), 100), { speechMs: 0, longPauses: 0, longestMs: 0 });
  assert.deepEqual(analysePauses([...rep(-20, 10), ...rep(-Infinity, 10), ...rep(-20, 10)], 100), { speechMs: 2000, longPauses: 1, longestMs: 1000 });
  assert.deepEqual(analysePauses([], 100), { speechMs: 0, longPauses: 0, longestMs: 0 });
});
