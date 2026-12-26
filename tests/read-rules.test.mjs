// Okuma metinlerinin kuralları (tools/check-texts.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkReading, checkReadings } from '../tools/check-texts.mjs';

/** Her kelimeyi bilen sözlük; "zor" ile başlayanları bilmez. */
const WORDS = { gloss: {}, has: (w) => !w.startsWith('zor'), irregular: {} };

const QUESTIONS = { iys: 6, normal: 4 };
const question = (n, answer = n % 4) => ({ q: `Question ${n}?`, options: ['aa', 'bb', 'cc', 'dd'], answer, why: 'Metinde söylüyor.' });
/** Kurallara uyan metin. */
const text = (kind, length, more) => ({
  id: 'x1', kind, level: 'B2', topic: 'general', title: 'The town', text: `${Array(length).fill('word').join(' ')}.`,
  questions: Array.from({ length: QUESTIONS[kind] }, (_, n) => question(n)), gloss: {}, ...more,
});
const problemsOf = (kind, length, more) => checkReading(text(kind, length, more), WORDS);

test('a text is as long as its kind', () => {
  assert.deepEqual([799, 800, 1000, 1001].map((n) => problemsOf('iys', n)), [['x1: 799 kelime'], [], [], ['x1: 1001 kelime']]);
  assert.deepEqual([349, 350, 500, 501].map((n) => problemsOf('normal', n)), [['x1: 349 kelime'], [], [], ['x1: 501 kelime']]);
});

test('a text has the questions, the level and the topic of its kind', () => {
  assert.deepEqual(problemsOf('iys', 900, { questions: [0, 1, 2, 3, 0].map((n) => question(n)) }), ['x1: 5 soru']);
  assert.deepEqual(problemsOf('normal', 400, { questions: [0, 1, 2, 3, 0].map((n) => question(n)) }), ['x1: 5 soru']);
  assert.deepEqual(['B1', 'B1+', 'B2', 'C1'].map((level) => problemsOf('normal', 400, { level })), [[], [], [], ['x1: düzey "C1"']]);
  assert.deepEqual(['B1+', 'B2'].map((level) => problemsOf('iys', 900, { level })), [['x1: düzey "B1+"'], []]);
  assert.deepEqual(problemsOf('normal', 400, { topic: 'art', title: '' }), ['x1: konu "art"', 'x1: başlık boş']);
  assert.deepEqual(checkReading({ ...text('normal', 400), kind: 'poem' }, WORDS), ['x1: tür "poem"']);
});

test('every word of a text can be looked up, few of them are hard', () => {
  const found = (count, gloss) => problemsOf('normal', 400, { text: `${Array(count).fill('zor').join(' ')} ${Array(400 - count).fill('word').join(' ')}`, gloss });
  assert.deepEqual(found(1, {}), ['x1: açıklaması yok: zor']);
  assert.deepEqual([24, 25].map((n) => found(n, { zor: 'güç' })), [[], ['x1: listelerde olmayan kelime %6,3']]);
  assert.deepEqual(found(1, { zor: 'güç', kolay: null }), ['x1: metinde geçmiyor: kolay']);
});

test('countries and languages are not hard', () => {
  const body = (word) => `${Array(25).fill(word).join(', ')} ${Array(375).fill('word').join(' ')}`;
  const words = { ...WORDS, gloss: { Zorland: 'Zorya', zoric: 'zorca' } };
  assert.deepEqual(['Zorland', "Zorland's", 'zoric', 'Zoric'].map((word) => checkReading(text('normal', 400, { text: body(word) }), words)),
    [[], [], ['x1: listelerde olmayan kelime %6,3'], ['x1: listelerde olmayan kelime %6,3']]);
});

test('numbers, letters, first words and irregular forms are not hard', () => {
  const words = { gloss: { hundred: 'yüz', dad: 'baba', b: 'b harfi', zorba: 'kaba' }, has: (w) => ['word', 'go'].includes(w), irregular: { went: 'go' } };
  const found = (word) => checkReading(text('normal', 400, { text: `${Array(25).fill(word).join(' ')} ${Array(375).fill('word').join(' ')}` }), words);
  assert.deepEqual(['hundreds', 'dad’s', 'b', 'went', 'zorba'].map(found), [[], [], [], [], ['x1: listelerde olmayan kelime %6,3']]);
});

/** 44 metin: 8 sınav uzunluğunda, 36 normal; onu bilgisayar. */
const shelfOf = (change = () => ({})) => Array.from({ length: 44 }, (_, i) => {
  const kind = i < 8 ? 'iys' : 'normal';
  return text(kind, { iys: 900, normal: 400 }[kind], {
    id: `t${i}`, title: `Title ${i}`, topic: i < 10 ? 'cs' : 'general',
    questions: Array.from({ length: QUESTIONS[kind] }, (_, n) => question(n, ([0, 0, 1, 2, 3, 1][n] + i) % 4)), ...change(`t${i}`),
  });
});

test('the shelf of texts keeps its shares', () => {
  const found = (change) => checkReadings(shelfOf(change), WORDS);
  const only = (id, more) => (x) => (x === id ? more : {});
  assert.deepEqual(found(), []);
  assert.deepEqual(found(only('t17', { id: 't16', title: 'Title 16' })), ['t16: 2 kez', 'Title 16: 2 kez']);
  assert.deepEqual(found(only('t0', { topic: 'general' })), ['bilgisayar: 9, 10 olmalı']);
  assert.deepEqual(checkReadings(shelfOf().slice(1, 43), WORDS), ['İYS uzunluğunda: 7, 8 olmalı', 'normal: 35, 36 olmalı', 'bilgisayar: 9, 10 olmalı']);
  assert.deepEqual(found(only('t9', { text: 'Word.' })), ['t9: 1 kelime']);
});

test('the right answers of the texts have no favourite place', () => {
  const taking = shelfOf().map((x) => ({ ...x, questions: x.questions.map((_, n) => question(n, n % 2)) }));
  assert.deepEqual(checkReadings(taking, WORDS), ['cevap yeri 1: %50', 'cevap yeri 2: %50', 'cevap yeri 3: %0', 'cevap yeri 4: %0', 'art arda aynı cevap %0']);
});
