import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analysePauses } from '../js/core/pauses.js';

const rep = (value, n) => Array(n).fill(value);
const END = rep(-60, 3); // 100 ms aralıkla, bitiren tıklamanın yeri

test('the talk lasts from the first word to the last, with the pauses in between', () => {
  const db = [...rep(-60, 40), ...rep(-20, 20), ...rep(-60, 12), ...rep(-20, 10), ...rep(-60, 5), ...rep(-20, 5), ...rep(-60, 30)];
  assert.deepEqual(analysePauses(db, 100), { talkMs: 5200, longPauses: 1, longestMs: 1200 });
});

test('a silence just under a second is a normal breath', () => {
  const db = [...rep(-20, 20), ...rep(-60, 19), ...rep(-20, 20), ...rep(-60, 6)];
  assert.deepEqual(analysePauses(db, 50), { talkMs: 2950, longPauses: 0, longestMs: 950 });
});

test('the click that ends the recording is not a word', () => {
  const click = [-10, -60, -60, -12, -60, -60];
  assert.deepEqual(analysePauses([...rep(-20, 40), ...rep(-60, 40), ...click], 50), { talkMs: 2000, longPauses: 0, longestMs: 0 });
  assert.deepEqual(analysePauses([...rep(-20, 40), ...rep(-60, 40), -20, ...click], 50), { talkMs: 4050, longPauses: 1, longestMs: 2000 }, 'ondan önceki ses sözcüktür');
  assert.deepEqual(analysePauses(click, 50), { talkMs: 0, longPauses: 0, longestMs: 0 });
});

test('words said softly are words too', () => {
  const db = [...rep(-60, 10), ...rep(-20, 20), ...rep(-35, 15), ...rep(-20, 20), ...END];
  assert.deepEqual(analysePauses(db, 100), { talkMs: 5500, longPauses: 0, longestMs: 0 });
});

test('a noisy room raises the limit, a silent recording has no speech', () => {
  const fan = [...rep(-20, 20), ...rep(-42, 15), ...rep(-20, 20), ...END];
  assert.deepEqual(analysePauses(fan, 100), { talkMs: 5500, longPauses: 1, longestMs: 1500 });
  const uneven = [...rep(-20, 20), ...rep(-42, 7), ...rep(-36, 8), ...rep(-20, 20), ...END];
  assert.deepEqual(analysePauses(uneven, 100), { talkMs: 5500, longPauses: 1, longestMs: 1500 }, 'dalgalanan gürültü');
  assert.deepEqual(analysePauses(rep(-20, 30), 100), { talkMs: 2700, longPauses: 0, longestMs: 0 }, 'hiç susmadan konuşmak');
  assert.deepEqual(analysePauses(rep(-70, 30), 100), { talkMs: 0, longPauses: 0, longestMs: 0 });
  assert.deepEqual(analysePauses([...rep(-20, 10), ...rep(-Infinity, 10), ...rep(-20, 10), ...END], 100), { talkMs: 3000, longPauses: 1, longestMs: 1000 });
  assert.deepEqual(analysePauses([], 100), { talkMs: 0, longPauses: 0, longestMs: 0 });
});
