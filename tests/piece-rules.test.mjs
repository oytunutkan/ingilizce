// Dinleme parçalarının kuralları (tools/check-texts.mjs) ve kayıtları (tools/make-audio.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { soundsOf } from '../js/core/listen.js';
import { checkIndex, checkPiece, checkPieces, checkSounds } from '../tools/check-texts.mjs';
import { markOf, recordingsOf } from '../tools/make-audio.mjs';

/** Her kelimeyi bilen sözlük; "zor" ile başlayanları bilmez. */
const WORDS = { gloss: {}, has: (w) => !w.startsWith('zor'), irregular: {} };

const SAID = ['We left the house at six.', 'It was a long way to the old farm.'];
const fill = (n) => `${Array(n - 15).fill('word').join(' ')}.`; // iki cümle 15 kelimedir
const question = (n, answer = n % 4) => ({ q: `Question ${n}?`, options: ['aa', 'bb', 'cc', 'dd'], answer, why: 'Metinde söylüyor.' });
const QUESTIONS = { long: 5, notes: 6, short: 1 };
/** Kurallara uyan parça. */
const piece = (kind, length, more) => ({
  id: 'x1', kind, level: 'B1', topic: 'general', title: 'The farm', voice: 'af_heart', speed: 0.8, text: `${SAID.join(' ')} ${fill(length)}`,
  questions: Array.from({ length: QUESTIONS[kind] }, (_, n) => question(n)), dictate: SAID, gloss: {}, ...more,
});
const problemsOf = (kind, length, more) => checkPiece(piece(kind, length, more), WORDS);
const inTalk = (length) => ({ voice: undefined, voices: { Ann: 'af_heart', Professor: 'bm_george' }, text: `Ann: ${SAID.join(' ')}\n\nProfessor: ${fill(length)}` });

test('a piece is as long as its kind', () => {
  assert.deepEqual([149, 150, 280, 281].map((n) => problemsOf('short', n)), [['x1: 149 kelime'], [], [], ['x1: 281 kelime']]);
  assert.deepEqual([599, 600, 780, 781].map((n) => problemsOf('long', n)), [['x1: 599 kelime'], [], [], ['x1: 781 kelime']]);
  assert.deepEqual([1049, 1050, 1250, 1251].map((n) => problemsOf('notes', n)), [['x1: 1049 kelime'], [], [], ['x1: 1251 kelime']]);
  assert.deepEqual([problemsOf('short', 149, inTalk(149)), problemsOf('short', 150, inTalk(150))], [['x1: 149 kelime'], []], 'okunmayan adlar sayılmaz');
});

test('a piece asks as many explained questions as its kind', () => {
  const ask = (n) => ({ questions: Array.from({ length: n }, (_, i) => question(i)) });
  assert.deepEqual([0, 1, 2, 3].map((n) => problemsOf('short', 200, ask(n))), [['x1: 0 soru'], [], [], ['x1: 3 soru']]);
  assert.deepEqual([problemsOf('long', 700, ask(4)), problemsOf('notes', 1100, ask(5))], [['x1: 4 soru'], ['x1: 5 soru']]);
  assert.deepEqual(problemsOf('short', 200, { questions: [{ ...question(0), q: ' Why?', why: '' }] }), ['x1 soru 1: açıklama boş', 'x1 soru 1: fazla boşluk']);
  assert.deepEqual(problemsOf('long', 700, { questions: [0, 0, 1, 0, 0].map((answer, n) => question(n, answer)) }), ['x1: 4 soruda aynı harf doğru']);
});

test('a piece has a known kind, level, topic, voice and a title', () => {
  assert.deepEqual(checkPiece({ ...piece('short', 200), kind: 'song' }, WORDS), ['x1: tür "song"']);
  assert.deepEqual(problemsOf('short', 200, { level: 'C1', topic: 'art', title: ' ', voice: 'tr_ali', speed: 2 }),
    ['x1: düzey "C1"', 'x1: konu "art"', 'x1: başlık boş', 'x1: fazla boşluk', 'x1: ses "tr_ali"', 'x1: hız 2']);
});

test('the two sentences to write are whole sentences of the text', () => {
  const dictate = (...list) => problemsOf('short', 200, { dictate: list });
  assert.deepEqual(dictate(SAID[0]), ['x1: 1 dikte cümlesi']);
  assert.deepEqual(dictate(SAID[0], SAID[0]), ['x1: dikte cümleleri aynı']);
  assert.deepEqual(dictate(SAID[0], 'It was a long way to the farm.'), ['x1: metinde yok: It was a long way to the farm.']);
  assert.deepEqual(dictate(SAID[0], 'long way to the old farm.'), ['x1: metinde yok: long way to the old farm.'], 'cümlenin parçası olmaz');
  assert.deepEqual(problemsOf('short', 200, { ...inTalk(200), dictate: [SAID[1], SAID[0]] }), []);
  const lengths = (n) => {
    const said = `${Array(n).fill('go').join(' ')}.`;
    return problemsOf('short', 200, { text: `${SAID[0]} ${said} ${fill(200 - n)}`, dictate: [SAID[0], said] });
  };
  assert.deepEqual([5, 6, 14, 15].map(lengths), [['x1: dikte 5 kelime'], [], [], ['x1: dikte 15 kelime']]);
});

test('hard words are explained and not too many', () => {
  const found = (count, gloss, word = 'zor') => problemsOf('short', 200, { text: `${SAID.join(' ')} ${Array(count).fill(word).join(' ')} ${fill(200 - count)}`, gloss });
  assert.deepEqual(found(1, {}), ['x1: açıklaması yok: zor']);
  assert.deepEqual(found(12, { zor: 'güç' }), []);
  assert.deepEqual(found(13, { zor: 'güç' }), ['x1: listelerde olmayan kelime %6,5']);
  assert.deepEqual(found(13, { zor: null }), [], 'özel ad zorluk sayılmaz');
  assert.deepEqual(checkPiece(piece('short', 200, { text: `${SAID.join(' ')} ${Array(13).fill('zorluk zor').join(' ')} ${fill(174)}` }), { ...WORDS, gloss: { zorluk: 'x', zor: 'y' } }), ['x1: listelerde olmayan kelime %13,0'], 'ortak sözlüktekiler de zordur');
  assert.deepEqual(found(1, { zor: 'güç', gone: 'gitmiş' }), ['x1: metinde geçmiyor: gone']);
});

test('numbers, days and greetings are not hard, but they have a meaning too', () => {
  const has = (w) => !/^(?:hi|monday|sunday|twenty|hundred)s?$/i.test(w);
  const text = `${SAID.join(' ')} ${Array(4).fill('Hi, Monday, Sundays, twenty, hundreds.').join(' ')} ${fill(180)}`;
  const found = (gloss) => checkPiece(piece('short', 200, { text }), { ...WORDS, has, gloss });
  assert.deepEqual(found({}), ['x1: açıklaması yok: Hi', 'x1: açıklaması yok: Monday', 'x1: açıklaması yok: Sundays', 'x1: açıklaması yok: twenty', 'x1: açıklaması yok: hundreds']);
  assert.deepEqual(found({ hi: 'selam', Monday: 'pazartesi', Sunday: 'pazar', twenty: 'yirmi', hundred: 'yüz' }), []);
});

test('the names of the speakers can be tapped, so they are names', () => {
  const said = inTalk(200);
  const has = (w) => w !== 'ann';
  assert.deepEqual(checkPiece(piece('short', 200, said), { ...WORDS, has }), ['x1: açıklaması yok: Ann']);
  assert.deepEqual(checkPiece(piece('short', 200, { ...said, gloss: { Ann: null } }), { ...WORDS, has }), []);
});

test('the voice cannot read "is used to make"', () => {
  const found = (said) => problemsOf('short', 200, { text: `${SAID.join(' ')} ${said} ${fill(200 - said.split(' ').length)}` });
  assert.deepEqual(found('It is used to make glass.'), ['x1: ses yanlış okur: is used to']);
  assert.deepEqual(found('We used to swim.'), []);
});

/** 32 parça: 12 uzun (altısı konuşma, dördü zor), 8 not almalı, 12 kısa; altısı bilgisayar. */
const shelfOf = (change = () => ({})) => Array.from({ length: 32 }, (_, i) => {
  const kind = i < 12 ? 'long' : i < 20 ? 'notes' : 'short';
  return piece(kind, { long: 700, notes: 1100, short: 200 }[kind], {
    id: `p${i}`, title: `Title ${i}`, topic: i % 6 ? 'general' : 'cs', level: i < 4 ? 'B2+' : 'B1', ...(i < 6 && inTalk(700)),
    questions: Array.from({ length: QUESTIONS[kind] }, (_, n) => question(n, ([0, 0, 1, 2, 3, 1][n] + i) % 4)), ...change(`p${i}`),
  });
});

test('the shelf of pieces keeps its shares', () => {
  const found = (change) => checkPieces(shelfOf(change), WORDS);
  const only = (id, more) => (x) => (x === id ? more : {});
  assert.deepEqual(found(), []);
  assert.deepEqual(found(only('p31', { id: 'p30' })), ['p30: 2 kez']);
  assert.deepEqual(found(only('p31', { title: 'Title 30' })), ['Title 30: 2 kez']);
  assert.deepEqual(found(only('p0', { topic: 'general', level: 'B1' })), ['bilgisayar: 5, 6 olmalı', 'zor uzun: 3, 4 olmalı']);
  assert.deepEqual(found(only('p13', { level: 'B2+' })), [], 'zor olması yalnızca uzunlarda sayılır');
  assert.deepEqual(found(only('p5', { voices: undefined, voice: 'bf_emma', text: `${SAID.join(' ')} ${fill(700)}` })), ['uzun konuşma: 5, 6 olmalı']);
  assert.deepEqual(checkPieces(shelfOf().slice(0, 31), WORDS), ['kısa: 11, 12 olmalı']);
  assert.deepEqual(found(only('p7', { text: 'Word.' })), ['p7: 1 kelime', `p7: metinde yok: ${SAID[0]}`, `p7: metinde yok: ${SAID[1]}`]);
});

test('the right answers of the pieces have no favourite place', () => {
  const taking = shelfOf().map((x) => ({ ...x, questions: x.questions.map((_, n) => question(n, n % 2)) }));
  assert.deepEqual(checkPieces(taking, WORDS), ['cevap yeri 1: %60', 'cevap yeri 2: %40', 'cevap yeri 3: %0', 'cevap yeri 4: %0', 'art arda aynı cevap %0']);
});

test('a piece has three recordings, a sentence is read by the one who says it', () => {
  const text = 'Ann: Hi. I came by bus today.\n\nBob: I walked all the way here.';
  const voices = { Ann: 'af_heart', Bob: 'bm_george' };
  const dictate = ['I walked all the way here.', 'I came by bus today.'];
  assert.deepEqual(recordingsOf({ id: 'u1', kind: 'long', title: 'Hi', text, voices, speed: 0.9, dictate, questions: [] }), [
    { id: 'u1', kind: 'long', text, voices, speed: 0.9 },
    { id: 'u1-1', text: dictate[0], voice: 'bm_george', speed: 0.9 },
    { id: 'u1-2', text: dictate[1], voice: 'af_heart', speed: 0.9 },
  ]);
  const [whole, , last] = recordingsOf(piece('short', 200));
  assert.deepEqual([whole.voice, last.voice, last.text], ['af_heart', 'af_heart', SAID[1]]);
  assert.deepEqual(recordingsOf(piece('short', 200)).map(({ id }) => `content/audio/listen/${id}.mp3`), soundsOf('x1'));
});

/** Bütün kaydın süresine göre bulunan sorunlar. */
const soundProblems = (x, seconds) => {
  const items = recordingsOf(x);
  return checkSounds(items, { 'x1.mp3': seconds, 'x1-1.mp3': 2, 'x1-2.mp3': 3 }, Object.fromEntries(items.map((one) => [one.id, markOf(one)])));
};

test('a recording lasts as long as its kind, at the pace of the exam', () => {
  const talk = piece('long', 700, inTalk(700));
  assert.deepEqual([290, 330].map((s) => soundProblems(piece('long', 700), s)), [[], ['x1: 330 saniye, 225-315 olmalı', 'x1: dakikada 127 kelime, 130-165 olmalı']]);
  assert.deepEqual([300, 263, 221].map((s) => soundProblems(talk, s)), [['x1: dakikada 140 kelime, 160-190 olmalı'], [], ['x1: 221 saniye, 225-315 olmalı']]);
  assert.deepEqual([440, 415, 512].map((s) => soundProblems(piece('notes', 1100), s)), [[], ['x1: 415 saniye, 420-510 olmalı'], ['x1: 512 saniye, 420-510 olmalı', 'x1: dakikada 129 kelime, 130-165 olmalı']]);
  assert.deepEqual([59, 60].map((s) => soundProblems(piece('short', 160), s)), [['x1: 59 saniye, 60-125 olmalı'], []]);
});

test('each sentence to write has its own sound', () => {
  const items = recordingsOf(piece('long', 700));
  const marks = Object.fromEntries(items.map((one) => [one.id, markOf(one)]));
  assert.deepEqual(checkSounds(items, { 'x1.mp3': 290, 'x1-1.mp3': 2 }, marks), ['x1-2: ses yok']);
  const turned = recordingsOf(piece('long', 700, { dictate: [SAID[1], SAID[0]] }));
  assert.deepEqual(checkSounds(turned, { 'x1.mp3': 290, 'x1-1.mp3': 2, 'x1-2.mp3': 3 }, marks), ['x1-1: ses eski metni okuyor', 'x1-2: ses eski metni okuyor']);
});

test('the list of the pieces says the same as their files', () => {
  const line = (id, more) => ({ id, kind: 'short', level: 'B1', topic: 'general', title: 'The farm', ...more });
  const file = (id, more) => ({ ...line(id), text: 'We left.', ...more });
  assert.deepEqual(checkIndex([line('k1'), line('k2')], [file('k2'), file('k1')]), []);
  assert.deepEqual(checkIndex([line('k1', { title: 'A farm' }), line('k3')], [file('k1', { level: 'B2' }), file('k2')]),
    ['k1: listede level ve title başka', 'k3: dosyası yok', 'k2: listede yok']);
  assert.deepEqual(checkIndex([line('k1')], [file('k1', { kind: 'long', topic: 'cs' })]), ['k1: listede kind ve topic başka']);
});
