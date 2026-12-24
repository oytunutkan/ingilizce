import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from './_helpers.mjs';
import { weekSummary, lastWeeks, outsideEntries, practiceResults, wordSummary } from '../js/core/progress.js';
import { cardsFrom } from '../js/core/srs.js';

const work = [
  ev('task', { task: 'say', occ: 'say@2027-01-04', kind: 'full', minutes: 5, voice: 4 }, '2027-01-04'),
  ev('task', { task: 'cards', occ: null, kind: 'extra', minutes: 12, voice: 0 }, '2027-01-05'),
  ev('outside', { kind: 'dizi', minutes: 45 }, '2027-01-06'),
];

test('week totals count tasks, extra work and outside English', () => {
  assert.deepEqual(weekSummary(work, '2027-01-04'), { total: 62, voice: 4, outside: 45, byTask: { say: 5, cards: 12 } });
});

test('a conversation outside the app is time spoken aloud as well', () => {
  const talked = [...work, ev('outside', { kind: 'konusma', minutes: 30 }, '2027-01-07')];
  assert.deepEqual([weekSummary(talked, '2027-01-04').outside, weekSummary(talked, '2027-01-04').voice], [75, 34]);
});

test('a mistaken entry is taken out of its own week, whenever it is noticed', () => {
  const wrong = ev('outside', { kind: 'konusma', minutes: 300 }, '2027-01-07');
  const events = [...work, wrong, ev('outside_drop', { id: wrong.id }, '2027-01-12')];
  assert.deepEqual(weekSummary(events, '2027-01-04'), weekSummary(work, '2027-01-04'));
  assert.equal(weekSummary(events, '2027-01-11').total, 0);
});

test('the outside entries of one week are listed newest first', () => {
  const entry = (kind, minutes, day) => ev('outside', { kind, minutes }, day);
  const [talk, dropped, later] = [entry('konusma', 30, '2027-01-10'), entry('okuma', 20, '2027-01-08'), entry('dizi', 25, '2027-01-11')];
  const events = [...work, dropped, talk, later, ev('outside_drop', { id: dropped.id }, '2027-01-11')];
  assert.deepEqual(outsideEntries(events, '2027-01-04'), [
    { id: talk.id, day: '2027-01-10', kind: 'konusma', minutes: 30 }, { id: work[2].id, day: '2027-01-06', kind: 'dizi', minutes: 45 }]);
});

test('practice results come newest first, each with its day', () => {
  const result = (set, right) => ({ exam: 'yokdil', set, from: 0, right, total: 12, minutes: 25, wrong: [] });
  const events = [ev('practice', result(1, 7), '2027-01-10'), ...work, ev('practice', result(2, 9), '2027-01-17')];
  assert.deepEqual(practiceResults(events), [{ day: '2027-01-17', ...result(2, 9) }, { day: '2027-01-10', ...result(1, 7) }]);
});

test('a week runs from Monday to the end of Sunday', () => {
  const edge = [...work, ev('outside', { kind: 'dizi', minutes: 7 }, '2027-01-03', '23:59'), ev('outside', { kind: 'dizi', minutes: 3 }, '2027-01-10', '23:59'), ev('outside', { kind: 'dizi', minutes: 9 }, '2027-01-11', '00:01')];
  assert.equal(weekSummary(edge, '2027-01-04').outside, 48);
});

test('the last weeks come oldest first, empty ones included, those before the first work left out', () => {
  const weeks = (day, count) => lastWeeks(work, day, count).map((w) => [w.monday, w.total]);
  assert.deepEqual(weeks('2027-01-17', 8), [['2027-01-04', 62], ['2027-01-11', 0]]);
  assert.deepEqual(weeks('2027-01-25', 3), [['2027-01-11', 0], ['2027-01-18', 0], ['2027-01-25', 0]]);
});

test('there are no weeks to show before any work, or when the only entry was a mistake', () => {
  const wrong = ev('outside', { kind: 'dizi', minutes: 5 }, '2027-01-07');
  assert.deepEqual(lastWeeks([ev('start', { day: '2027-01-04' }, '2027-01-04')], '2027-01-17', 8), []);
  assert.deepEqual(lastWeeks([wrong, ev('outside_drop', { id: wrong.id }, '2027-01-07')], '2027-01-17', 8), []);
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
