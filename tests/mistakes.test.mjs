import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from './_helpers.mjs';
import { commonMistakes, mistakeItems } from '../js/core/mistakes.js';

const from = (items, day) => ev('mistakes', { from: 'chat', items }, day);
const wrong = (said, fix, type = 'verb') => ({ said, fix, type, tip: '' });

test('errors are asked for three weeks, the newest report first', () => {
  const events = [from([wrong('I am agree', 'I agree')], '2027-01-04'), from([wrong('in Monday', 'on Monday', 'preposition')], '2027-01-10')];
  assert.deepEqual(mistakeItems(events, '2027-01-11').map((x) => [x.dir, x.q, x.a]), [['en-en', 'in Monday', 'on Monday'], ['en-en', 'I am agree', 'I agree']]);
  assert.equal(mistakeItems(events, '2027-01-25').length, 2);
  assert.deepEqual(mistakeItems(events, '2027-01-26').map((x) => x.q), ['in Monday']);
  const [, first] = mistakeItems(events, '2027-01-11');
  const asked = ev('say', { s: first.id, mark: 'same', mode: 'voice', sec: 4 }, '2027-01-12');
  assert.equal(mistakeItems([...events, asked], '2027-01-26').length, 2); // bir kez sorulan, ikinci tekrarına kadar kalır
});

test('a mistake becomes a sentence of the drill with its own name', () => {
  const report = from([wrong('a', 'b'), { ...wrong('I am agree', 'I agree'), tip: 'agree zaten fiil' }], '2027-01-04');
  assert.deepEqual(mistakeItems([report], '2027-01-05')[1],
    { id: `${report.id}/1`, dir: 'en-en', q: 'I am agree', a: 'I agree', alts: [], note: 'agree zaten fiil', level: null, topic: 'general' });
});

test('a difference that cannot be heard is not asked aloud', () => {
  const items = [wrong('i think so', 'I think so.'), wrong('Well I went home', '“Well, I went home!”'), wrong("its late", "it's late"), wrong('we’re late', "We're late.")];
  assert.deepEqual(mistakeItems([from(items, '2027-01-04')], '2027-01-05').map((x) => x.q), ['its late']);
});

test('the most common kinds of the last four weeks', () => {
  const events = [from([wrong('a', 'b', 'article')], '2026-12-01'), from([wrong('c', 'd', 'article'), wrong('e', 'f', 'tense'), wrong('g', 'h', 'article'), wrong('i', 'j', null)], '2027-01-10')];
  assert.deepEqual(commonMistakes(events, '2027-01-12').map(({ type, count, last }) => [type, count, last.said]), [['article', 2, 'g'], ['tense', 1, 'e']]);
});

test('three kinds are enough, a kind this version does not know is left out', () => {
  const kinds = ['verb', 'tense', 'tense', 'article', 'article', 'article', 'word order', 'pronunciation', 'pronunciation', 'word order'];
  const events = [from(kinds.map((type) => wrong('a', 'b', type)), '2027-01-10')];
  assert.deepEqual(commonMistakes(events, '2027-01-12').map(({ type, count }) => [type, count]), [['article', 3], ['tense', 2], ['word order', 2]]);
  assert.deepEqual([commonMistakes(events, '2027-02-06').length, commonMistakes(events, '2027-02-07').length], [3, 0]);
});
