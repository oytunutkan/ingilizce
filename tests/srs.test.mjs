import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from './_helpers.mjs';
import { cardsFrom, askDir, buildQueue, hasCard } from '../js/core/srs.js';

const names = (p, k) => Array.from({ length: k }, (_, i) => `${p}${i + 1}`);
const ORDER = { N1: [], N2: [], N3: names('n', 50), A: names('a', 50) };

// 1 Ocak'ta tanıtılmış, tekrarı 4 Ocak'ta gelen k kart.
const waiting = (k) => cardsFrom(names('w', k).flatMap((w) => [
  ev('card', { w, intro: true }, '2026-12-31'),
  ev('card', { w, ok: true }, '2027-01-01'),
]));

const queue = (day, cards = waiting(1), more = {}) => buildQueue({
  cards, order: ORDER, day, newPerDay: 10, start: 'N3', mixNawl: true, userWords: [], ...more,
});

test('intervals are 1, 3, 7, 21, 60 days', () => {
  const e = [ev('card', { w: 'abandon', intro: true }, '2027-01-04')];
  const dues = [cardsFrom(e).get('abandon').due];
  for (const d of ['2027-01-05', '2027-01-08', '2027-01-15', '2027-02-05', '2027-04-06']) {
    e.push(ev('card', { w: 'abandon', ok: true }, d));
    dues.push(cardsFrom(e).get('abandon').due);
  }
  assert.deepEqual(dues, ['2027-01-05', '2027-01-08', '2027-01-15', '2027-02-05', '2027-04-06', '2027-06-05']);
});

test('en-tr until two correct answers, then tr-en; a miss returns to the start', () => {
  const e = [ev('card', { w: 'a', intro: true }, '2027-01-04'), ev('card', { w: 'a', ok: true }, '2027-01-05')];
  assert.equal(askDir(cardsFrom(e).get('a')), 'en-tr');
  e.push(ev('card', { w: 'a', ok: true }, '2027-01-08'));
  assert.equal(askDir(cardsFrom(e).get('a')), 'tr-en');
  e.push(ev('card', { w: 'a', ok: false }, '2027-01-15'), ev('card', { w: 'a', ok: true }, '2027-01-15'));
  const c = cardsFrom(e).get('a'); // günün yalnızca ilk cevabı sayılır
  assert.deepEqual([c.hits, c.due, askDir(c)], [0, '2027-01-16', 'en-tr']);
});

test('practice on the day of introduction does not lengthen the interval', () => {
  const c = cardsFrom([ev('card', { w: 'a', intro: true }, '2027-01-04'), ev('card', { w: 'a', ok: true }, '2027-01-04')]).get('a');
  assert.deepEqual([c.hits, c.due], [0, '2027-01-05']);
});

test('a word added by hand is asked soon, whatever its card said before', () => {
  const added = (day, ...before) => cardsFrom([...before, ev('word_add', { w: 'a', tr: 'a', ex: '' }, day)]).get('a');
  const intro = ev('card', { w: 'a', intro: true }, '2027-01-04');
  const right = ['2027-01-05', '2027-01-08', '2027-01-15'].map((day) => ev('card', { w: 'a', ok: true }, day));

  const known = added('2027-01-20', ev('card_known', { w: 'a' }, '2027-01-04'));
  assert.deepEqual([known.known, known.introduced], [false, null]);
  assert.equal(queue('2027-01-20', new Map([['a', known]]), { userWords: ['a'] }).fresh[0], 'a', 'yeni kelime gibi gelir');
  const hidden = added('2027-01-20', intro, ev('card_fix', { w: 'a', hide: true }, '2027-01-05'));
  assert.deepEqual([hidden.hidden, hidden.due], [false, '2027-01-20']);
  const learned = added('2027-01-20', intro, ...right); // tekrarı 5 Şubat'taydı
  assert.deepEqual([learned.hits, learned.due], [0, '2027-01-20']);
  assert.equal(added('2027-01-15', intro, ...right).due, '2027-01-16', 'bugün cevaplandıysa yarın');
  assert.deepEqual(added('2027-01-20', intro, ev('card_fix', { w: 'a', tr: 'eski', col: 'a b' }, '2027-01-05')).fix, { col: 'a b' }, 'yeni yazılan karşılık geçerlidir');
  assert.equal(added('2027-01-20'), undefined, 'kartı olmayan kelime yeni gelir');
});

test('the example corrected on the card stays unless a new one is written', () => {
  const fix = (ex) => cardsFrom([
    ev('card_fix', { w: 'a', ex: 'The old one.' }, '2027-01-05'),
    ev('word_add', { w: 'a', tr: 'a', ex }, '2027-01-20'),
  ]).get('a').fix;
  assert.deepEqual([fix(''), fix('The new one.')], [{ ex: 'The old one.' }, {}]);
});

test('new words: 10 on weekdays, none above 40 waiting, half from NAWL', () => {
  assert.deepEqual(queue('2027-01-04').fresh.slice(0, 4), ['n1', 'a1', 'n2', 'a2']);
  assert.equal(queue('2027-01-04').fresh.length, 10);
  assert.equal(queue('2027-01-09').fresh.length, 0); // Cumartesi
  assert.equal(queue('2027-01-09', new Map()).fresh.length, 10); // ilk gün hafta sonuna denk gelirse
  assert.equal(queue('2027-01-09', waiting(1), { extra: 10 }).fresh.length, 10); // "Biraz daha"
  assert.deepEqual([queue('2027-01-04', waiting(40)).fresh.length, queue('2027-01-04', waiting(40)).paused], [10, false]);
  const over = queue('2027-01-04', waiting(41), { extra: 10 });
  assert.deepEqual([over.fresh.length, over.paused, over.due.length], [0, true, 41]);
});

test('whoever learns more words a day may have more reviews waiting', () => {
  const paused = (count, newPerDay) => queue('2027-01-04', waiting(count), { newPerDay }).paused;
  assert.deepEqual([paused(80, 20), paused(81, 20), paused(40, 5), paused(41, 5)], [false, true, false, true]);
});

test('finishing part of a long queue does not unlock new words the same day', () => {
  const events = names('w', 41).flatMap((w) => [ev('card', { w, intro: true }, '2026-12-31'), ev('card', { w, ok: true }, '2027-01-01')]);
  const answered = names('w', 5).map((w) => ev('card', { w, ok: true }, '2027-01-04'));
  const q = queue('2027-01-04', cardsFrom([...events, ...answered]));
  assert.deepEqual([q.due.length, q.fresh.length, q.paused], [36, 0, true]);
});

test('words introduced earlier today are not offered twice', () => {
  const cards = cardsFrom(['n1', 'a1', 'n2'].map((w) => ev('card', { w, intro: true }, '2027-01-04')));
  const q = queue('2027-01-04', cards);
  assert.deepEqual([q.fresh.length, q.fresh[0], q.due.length], [7, 'n3', 0]);
  assert.equal(queue('2027-01-04', cards, { extra: 10 }).fresh.length, 17);
});

test('known and hidden words never appear, user words come first', () => {
  const cards = cardsFrom([ev('card_known', { w: 'n1' }, '2027-01-04'), ev('card_fix', { w: 'a1', hide: true }, '2027-01-04')]);
  assert.deepEqual(queue('2027-01-05', cards, { userWords: ['tail'] }).fresh.slice(0, 3), ['tail', 'n2', 'a2']);
});

test('a hidden card also leaves the review queue', () => {
  const cards = cardsFrom([
    ev('card', { w: 'n1', intro: true }, '2027-01-04'),
    ev('card', { w: 'n2', intro: true }, '2027-01-04'),
    ev('card_fix', { w: 'n1', hide: true }, '2027-01-04'),
  ]);
  assert.deepEqual(queue('2027-01-05', cards).due, ['n2']);
});

test('corrections add up on the card', () => {
  const cards = cardsFrom([
    ev('card', { w: 'n1', intro: true }, '2027-01-04'),
    ev('card_fix', { w: 'n1', tr: 'vazgeçmek' }, '2027-01-04'),
    ev('card_fix', { w: 'n1', ex: 'They gave up.' }, '2027-01-05'),
  ]);
  assert.deepEqual(cards.get('n1').fix, { tr: 'vazgeçmek', ex: 'They gave up.' });
});

test('the next band opens when the starting band is finished', () => {
  const order = { N1: ['x1'], N2: ['m1', 'm2'], N3: ['n1'], A: ['a1'] };
  const plain = queue('2027-01-04', new Map(), { order, start: 'N2', mixNawl: false });
  assert.deepEqual(plain.fresh, ['m1', 'm2', 'n1', 'a1']);
  const mixed = queue('2027-01-04', new Map(), { order, start: 'N3', mixNawl: true });
  assert.deepEqual(mixed.fresh, ['n1', 'a1']);
});

test('the longest waiting reviews come first', () => {
  const cards = cardsFrom([
    ev('card', { w: 'late', intro: true }, '2027-01-05'),
    ev('card', { w: 'early', intro: true }, '2027-01-04'),
    ev('card', { w: 'future', intro: true }, '2027-01-08'),
  ]);
  assert.deepEqual(queue('2027-01-08', cards).due, ['early', 'late']);
});

test('a word has a card while it is being learned or waits to be learned', () => {
  const add = (w) => ev('word_add', { w, tr: 'benim', ex: '' }, '2027-01-04');
  assert.equal(hasCard([], 'crew'), false);
  assert.equal(hasCard([ev('card', { w: 'crew', intro: true }, '2027-01-04')], 'crew'), true);
  assert.equal(hasCard([add('crew')], 'crew'), true, 'eklenen kelime sırasını bekler');
  assert.equal(hasCard([add('crew'), ev('card_fix', { w: 'crew', tr: 'ekip' }, '2027-01-04')], 'crew'), true);
  assert.equal(hasCard([ev('card_known', { w: 'crew' }, '2027-01-04')], 'crew'), false, 'bilinen kelime yeniden istenebilir');
  assert.equal(hasCard([add('crew'), ev('card_known', { w: 'crew' }, '2027-01-05')], 'crew'), false);
  assert.equal(hasCard([ev('card', { w: 'crew', intro: true }, '2027-01-04'), ev('card_fix', { w: 'crew', hide: true }, '2027-01-05')], 'crew'), false, 'gizlenen kart yoktur');
  assert.equal(hasCard([ev('card_known', { w: 'crew' }, '2027-01-04'), add('crew')], 'crew'), true);
});
