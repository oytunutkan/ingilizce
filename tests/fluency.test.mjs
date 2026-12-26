import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from './_helpers.mjs';
import { roundOf, roundsFor, roundStats, talkTrend, wholeTalks } from '../js/core/fluency.js';

const round = (seconds, words, talkMs, longPauses) => ({ seconds, words, talkMs, longPauses });
const talk = (day, ...rounds) => ev('talk', { topic: 't1', rounds, text: '' }, day);

test('the rounds get shorter, a small week starts from three minutes', () => {
  assert.deepEqual([25, 38, 20].map(roundsFor), Array(3).fill([240, 180, 120]));
  assert.deepEqual([15, 19].map(roundsFor), Array(2).fill([180, 120, 60]));
});

test('speed and pauses of a round', () => {
  const text = Array(200).fill('word').join(' ');
  const told = roundOf(240, { text, metrics: { talkMs: 120_000, longPauses: 5, longestMs: 2100 } });
  assert.deepEqual(told, round(240, 200, 120_000, 5));
  assert.deepEqual(roundStats(told), { wpm: 100, pauses: 2.5 });
  assert.deepEqual(roundStats(round(120, 181, 110_000, 4)), { wpm: 99, pauses: 2.2 });
});

test('what was not measured stays empty', () => {
  assert.deepEqual(roundOf(240, { text: 'two words', metrics: null }), round(240, 2, null, null));
  assert.deepEqual(roundStats(round(240, 2, null, null)), { wpm: null, pauses: null });
  assert.deepEqual(roundStats(round(120, 0, 100_000, 3)), { wpm: null, pauses: 1.8 }, 'ses var, yazıya dökülemedi');
  assert.deepEqual(roundStats(round(120, 40, 19_000, 0)), { wpm: null, pauses: null }, 'birkaç saniyeden hız çıkmaz');
  assert.deepEqual(roundStats(round(120, 40, 20_000, 0)), { wpm: 120, pauses: 0 });
});

test('the trend is made of the last rounds of whole sessions', () => {
  const [long, middle, last] = [round(240, 330, 220_000, 16), round(180, 270, 170_000, 9), round(120, 190, 110_000, 4)];
  const events = [talk('2027-01-08', long, middle, last), talk('2027-01-10', round(120, 150, 115_000, 6)), ev('chat', { topic: 't2' }, '2027-01-12'),
    talk('2027-01-15', long, middle, round(120, 0, null, null)), talk('2027-01-22', long, middle, round(120, 220, 110_000, 2))];
  assert.deepEqual(talkTrend(events), [{ ts: events[0].ts, day: '2027-01-08', wpm: 104, pauses: 2.2 }, { ts: events[4].ts, day: '2027-01-22', wpm: 120, pauses: 1.1 }]);
  assert.deepEqual(wholeTalks(events)[0], { ts: events[0].ts, day: '2027-01-08', rounds: [long, middle, last] });
  assert.deepEqual(talkTrend([]), []);
});
