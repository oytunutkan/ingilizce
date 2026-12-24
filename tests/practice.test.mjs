import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ev } from './_helpers.mjs';
import { nextSet, scoreSet } from '../js/core/practice.js';

const done = (exam, set, day, more = {}) => ev('practice', { exam, set, right: 8, total: 12, minutes: 30, wrong: [], ...more }, day);

test('the next set is the first unused one, then the oldest', () => {
  assert.equal(nextSet([], 'yokdil', [1, 2]), 1);
  assert.equal(nextSet([done('yokdil', 1, '2027-01-10')], 'yokdil', [1, 2]), 2);
  assert.equal(nextSet([done('yokdil', 1, '2027-01-10'), done('yokdil', 2, '2027-01-17')], 'yokdil', [1, 2]), 1);
  assert.equal(nextSet([done('yokdil', 1, '2027-01-10'), done('yokdil', 2, '2027-01-17'), done('yokdil', 1, '2027-01-24')], 'yokdil', [1, 2]), 2);
});

test('the other exam and work from own books do not use up a set', () => {
  const events = [done('iys', 1, '2027-01-08'), done('yokdil', null, '2027-01-10', { right: 60, total: 80 })];
  assert.equal(nextSet(events, 'yokdil', [1, 2]), 1);
  assert.equal(nextSet(events, 'iys', [1, 2]), 2);
});

test('a score counts what was answered and names the questions to go back to', () => {
  const set = { items: [{ answer: 0 }, { answer: 2 }, { answer: 4 }, { answer: 1 }] };
  assert.deepEqual(scoreSet(set, [0, 2, 3, 1]), { right: 3, total: 4, wrong: [2] });
  assert.deepEqual(scoreSet(set, [0, 1]), { right: 1, total: 2, wrong: [1] }, 'kısa sürümde kalan sorular sayılmaz');
  assert.deepEqual(scoreSet(set, [0, null, 4]), { right: 2, total: 3, wrong: [1] }, 'boş bırakılan yanlış sayılır');
});

const read = async (name) => JSON.parse(await readFile(new URL(`../content/practice/${name}.json`, import.meta.url), 'utf8'));
const readSets = () => Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map((n) => read(`yokdil-${n}`)));
const typesOf = (items) => items.reduce((counts, { type }) => ({ ...counts, [type]: (counts[type] ?? 0) + 1 }), {});

test('eight sets of 12 follow the exam\'s mix of question types', async () => {
  const sets = await readSets();
  assert.deepEqual(sets.map((s) => s.items.length), Array(8).fill(12));
  assert.deepEqual(typesOf(sets.flatMap((s) => s.items)), { kelime: 8, dilbilgisi: 16, tamamlama: 14, ceviri: 14, paragraf: 8, butunluk: 8, cloze: 10, okuma: 18 });
});

test('the five questions of the short version need no long text', async () => {
  for (const { items } of await readSets()) assert.ok(items.slice(0, 5).every((q) => !q.passage));
});

test('official sessions keep the order and size of the plan', async () => {
  const { sessions } = await read('iys');
  assert.deepEqual(sessions.map((s) => [s.id, s.title, s.minutes, s.total]), [
    [1, 'Dinleme 1', 25, 16], [2, 'Okuma 1, metin 1-2', 30, 12], [3, 'Yazma 1', 35, null], [4, 'Not alma ve konuşma', 25, 6],
    [5, 'Okuma 1, metin 3-4', 30, 12], [6, 'Dinleme 2', 25, 16], [7, 'Yazma 2', 35, null], [8, 'Okuma 2, metin 1-2', 30, 12],
    [10, 'Okuma 2, metin 3-4', 30, 12], [11, 'Kılavuz: yazma 1', 35, null], [12, 'Kılavuz: okuma', 15, 6], [13, 'Kılavuz: yazma 2', 35, null],
  ]);
});
