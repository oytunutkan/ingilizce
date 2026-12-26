import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ev } from './_helpers.mjs';
import { nextOral, nextSet, resultsOf, scoreSet, solvedText } from '../js/core/practice.js';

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

test('oral questions come set by set, a single question does not use one up', () => {
  const spoken = (set, day) => ev('oral', { set, answers: [], better: null, focus: [] }, day);
  assert.equal(nextOral([], ['o1', 'o2']), 'o1');
  assert.equal(nextOral([spoken('o1', '2027-01-08'), spoken(null, '2027-01-17')], ['o1', 'o2']), 'o2');
  assert.equal(nextOral([spoken(null, '2027-01-10')], ['o1', 'o2']), 'o1');
  assert.equal(nextOral([spoken('o1', '2027-01-08'), spoken('o2', '2027-01-15'), spoken('o1', '2027-01-22')], ['o1', 'o2']), 'o2');
  assert.equal(nextOral([done('iys', 'o1', '2027-01-08')], ['o1', 'o2']), 'o1', 'sınav denemesi başka bir iştir');
});

test('a score counts what was answered and names the questions to go back to', () => {
  const set = { items: [{ answer: 0 }, { answer: 2 }, { answer: 4 }, { answer: 1 }] };
  assert.deepEqual(scoreSet(set, [0, 2, 3, 1]), { right: 3, total: 4, wrong: [2] });
  assert.deepEqual(scoreSet(set, [0, 1]), { right: 1, total: 2, wrong: [1] }, 'kısa sürümde kalan sorular sayılmaz');
  assert.deepEqual(scoreSet(set, [0, null, 4]), { right: 2, total: 3, wrong: [1] }, 'boş bırakılan yanlış sayılır');
  assert.deepEqual(scoreSet(set, [4, 0], 2), { right: 1, total: 2, wrong: [3] }, 'takımın kalanı kendi sıra numarasıyla');
});

test('the latest result of every question of a set is known', () => {
  const events = [
    done('yokdil', 1, '2027-01-10', { from: 0, total: 5, wrong: [1, 3] }),
    done('yokdil', 2, '2027-01-17', { from: 0, total: 12, wrong: [0] }),
    done('yokdil', 1, '2027-01-24', { from: 5, total: 2, wrong: [6] }),
  ];
  assert.deepEqual(resultsOf(events, 'yokdil', 1), ['right', 'wrong', 'right', 'wrong', 'right', 'right', 'wrong']);
  assert.deepEqual(resultsOf([...events, done('yokdil', 1, '2027-03-01', { from: 0, total: 3, wrong: [0] })], 'yokdil', 1),
    ['wrong', 'right', 'right', 'wrong', 'right', 'right', 'wrong']);
  assert.deepEqual(resultsOf(events, 'yokdil', 3), []);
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

const shown = (items, i) => solvedText(items, i).map((part) => (typeof part === 'string' ? part : part.fill ? `[${part.fill}]` : `{${part.out}}`)).join('');

test('the right answer is written into the sentence, also into two gaps', () => {
  const one = { type: 'kelime', stem: 'Iron can be ---- to the liver.', options: ['vital', 'harmful'], answer: 1 };
  const two = { type: 'dilbilgisi', stem: 'By the time it ---- there, it ---- for years.', options: ['reached / had traveled', 'x / y'], answer: 0 };
  assert.equal(shown([one], 0), 'Iron can be [harmful] to the liver.');
  assert.equal(shown([two], 0), 'By the time it [reached] there, it [had traveled] for years.');
});

test('a cloze answer is shown in its own sentence, the other gaps filled quietly', () => {
  const passage = 'In 1858, the first cable was laid. It (1) ---- only a few weeks and carried (2) ---- messages. Nobody was happy.';
  const gap = (n, options, answer) => ({ type: 'cloze', passage, stem: `${n} numaralı boşluk`, options, answer });
  const items = [gap(1, ['worked', 'works'], 0), gap(2, ['much', 'few'], 1)];
  assert.equal(shown(items, 0), 'It [worked] only a few weeks and carried few messages.');
  assert.equal(shown(items, 1), 'It worked only a few weeks and carried [few] messages.');
});

test('the sentence that breaks the paragraph is marked, a translation follows its sentence', () => {
  const odd = { type: 'butunluk', stem: '(I) Glass is old. (II) It melts. (III) Cats sleep. (IV) It cools. (V) It hardens.', options: ['I', 'II', 'III', 'IV', 'V'], answer: 2 };
  assert.equal(shown([odd], 0), '(I) Glass is old. (II) It melts. {(III) Cats sleep.} (IV) It cools. (V) It hardens.');
  assert.equal(shown([{ ...odd, answer: 4 }], 0), '(I) Glass is old. (II) It melts. (III) Cats sleep. (IV) It cools. {(V) It hardens.}');
  assert.equal(shown([{ type: 'ceviri', stem: 'It works.', options: ['Çalışır.', 'Çalıştı.'], answer: 0 }], 0), 'It works. [Çalışır.]');
  assert.equal(shown([{ type: 'okuma', stem: 'Which one is true?', options: ['This.', 'That.'], answer: 1 }], 0), 'Which one is true? [That.]');
});

test('every published question can be shown solved', async () => {
  for (const { id, items } of await readSets()) {
    items.forEach((q, i) => {
      const text = shown(items, i);
      assert.ok(!text.includes('----') && /[[{]/.test(text), `${id}. takım, soru ${i + 1}: ${text}`);
      if (q.type === 'cloze') assert.ok(text.length < 330 && /^["(A-Z]/.test(text) && /[.?!]"?$/.test(text), `${id}. takım, soru ${i + 1}: ${text}`);
    });
  }
});
