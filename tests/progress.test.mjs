import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from './_helpers.mjs';
import { weekSummary, lastWeeks, wordSummary } from '../js/core/progress.js';
import { cardsFrom } from '../js/core/srs.js';

const work = [
  ev('task', { task: 'say', occ: 'say@2027-01-04', kind: 'full', minutes: 5, voice: 4 }, '2027-01-04'),
  ev('task', { task: 'cards', occ: null, kind: 'extra', minutes: 12, voice: 0 }, '2027-01-05'),
  ev('outside', { kind: 'dizi', minutes: 45 }, '2027-01-06'),
];

test('week totals count tasks, extra work and outside English', () => {
  assert.deepEqual(weekSummary(work, '2027-01-04'), { total: 62, voice: 4, outside: 45, byTask: { say: 5, cards: 12 } });
});

test('a week runs from Monday to the end of Sunday', () => {
  const edge = [...work, ev('outside', { kind: 'dizi', minutes: 7 }, '2027-01-03', '23:59'), ev('outside', { kind: 'dizi', minutes: 3 }, '2027-01-10', '23:59'), ev('outside', { kind: 'dizi', minutes: 9 }, '2027-01-11', '00:01')];
  assert.equal(weekSummary(edge, '2027-01-04').outside, 48);
});

test('the last weeks come oldest first, empty ones included', () => {
  const weeks = lastWeeks(work, '2027-01-17', 3);
  assert.deepEqual(weeks.map((w) => [w.monday, w.total]), [['2026-12-28', 0], ['2027-01-04', 62], ['2027-01-11', 0]]);
  assert.equal(lastWeeks(work, '2027-01-18', 1)[0].monday, '2027-01-18');
});

const learned = (w, days) => [ev('card', { w, intro: true }, '2027-01-04'), ...days.map((d) => ev('card', { w, ok: true }, d))];

test('a word is solid once its interval reaches 21 days', () => {
  assert.deepEqual(wordSummary(cardsFrom(learned('abandon', ['2027-01-05', '2027-01-08', '2027-01-15']))), { learning: 0, solid: 1 });
  assert.deepEqual(wordSummary(cardsFrom(learned('abandon', ['2027-01-05', '2027-01-08']))), { learning: 1, solid: 0 });
});

test('words marked as known or hidden, or only corrected, are not counted as learned here', () => {
  const events = [...learned('abandon', []), ...learned('ability', []), ev('card_known', { w: 'ability' }, '2027-01-05'), ...learned('able', []), ev('card_fix', { w: 'able', hide: true }, '2027-01-05'), ev('card_known', { w: 'about' }, '2027-01-05'), ev('card_fix', { w: 'above', tr: 'üstünde' }, '2027-01-05')];
  assert.deepEqual(wordSummary(cardsFrom(events)), { learning: 1, solid: 0 });
});
