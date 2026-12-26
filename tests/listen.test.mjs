import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from './_helpers.mjs';
import { compareWords, heardPieces, nextPieces, piecesAhead, soundsOf } from '../js/core/listen.js';

const piece = (id, kind, topic = 'general') => ({ id, kind, topic, level: 'B1', title: id });
const index = [piece('u1', 'long'), piece('u2', 'long'), piece('n1', 'notes'), ...['k1', 'k2', 'k3', 'k4'].map((id) => piece(id, 'short'))];
const heard = (...ids) => ids.map((id) => ev('listen', { id, right: 1, total: 1, words: null }, '2027-01-08'));
const next = (events, day, more) => nextPieces({ index, events, day, minutes: 20, csShare: 20, level: 'B1', ...more });

test('until the exam: a long piece, two short ones, a lecture with notes, in turn', () => {
  assert.deepEqual(next([], '2027-01-11'), ['u1']);
  assert.deepEqual(next(heard('u1'), '2027-01-13'), ['k1', 'k2']);
  assert.deepEqual(next(heard('u1', 'k1', 'k2'), '2027-01-15'), ['n1']);
  assert.deepEqual(next(heard('u1', 'k1', 'k2', 'n1', 'u2', 'k3', 'k4'), '2027-01-29'), ['u1']); // hepsi dinlendi, en eskisi
  assert.deepEqual(next([], '2027-01-11', { minutes: 10 }), ['k1']);
  assert.deepEqual(next([], '2027-01-11', { ready: new Set(['k3']) }), ['k3']);
  assert.deepEqual(next([], '2027-01-11', { ready: new Set() }), []);
});

test('a kind with nothing new left is passed over', () => {
  assert.deepEqual(next(heard('n1', 'u1', 'u2', 'n1'), '2027-01-20'), ['k1', 'k2']);
  assert.deepEqual(next(heard('k1', 'k2', 'k3', 'k4', 'u1'), '2027-01-20'), ['n1']);
});

test('a longer sitting is filled with short pieces', () => {
  assert.deepEqual(next([], '2027-01-11', { minutes: 25 }), ['u1']);
  assert.deepEqual(next([], '2027-01-11', { minutes: 30 }), ['u1', 'k1']);
  assert.deepEqual(next(heard('u1'), '2027-01-13', { minutes: 30 }), ['k1', 'k2', 'k3']);
  assert.deepEqual(next(heard('u1', 'k1'), '2027-01-15', { minutes: 30 }), ['n1']);
});

test('a short week has short pieces only, unless this phone has nothing else', () => {
  assert.deepEqual(next(heard('k1'), '2027-01-13', { minutes: 15 }), ['k2']);
  assert.deepEqual(next(heard('k1', 'k2', 'k3', 'k4'), '2027-01-13', { minutes: 15 }), ['k1']);
  assert.deepEqual(next([], '2027-01-13', { minutes: 15, ready: new Set(['u2']) }), ['u2']);
});

test('after the exam the pieces follow their own order', () => {
  assert.deepEqual(next(heard('u1'), '2027-02-24'), ['k1', 'k2']);
  assert.deepEqual(next(heard('u1'), '2027-02-25'), ['u2']);
  assert.deepEqual(next(heard('u1', 'u2'), '2027-03-01'), ['n1']);
});

test('what was heard long ago comes back first, offline too', () => {
  const all = heard('k1', 'u1', 'k2', 'n1', 'u2', 'k3', 'k4', 'k1');
  assert.deepEqual(next(all, '2027-02-05'), ['u1']);
  assert.deepEqual(next(all, '2027-02-05', { ready: new Set(['k4', 'k3', 'k1']) }), ['k3', 'k4']);
});

test('only pieces that are still on the list count as heard', () => {
  const say = ev('say', { id: 'u1', grade: 3 }, '2027-01-08');
  assert.deepEqual(heardPieces(index, [...heard('k2', 'gone'), say, ...heard('k2')]).map(({ id }) => id), ['k2', 'k2']);
  assert.deepEqual(next([say, ...heard('u1', 'gone')], '2027-01-13'), ['k1', 'k2'], 'kaldırılmış parça sırayı bozmaz');
});

test('one piece in five is about computer engineering', () => {
  const mixed = [...index, piece('c1', 'short', 'cs'), piece('c2', 'short', 'cs')];
  const pick = (events, csShare) => nextPieces({ index: mixed, events, day: '2027-01-13', minutes: 20, csShare, level: 'B1' });
  assert.deepEqual(pick(heard('u1'), 20), ['c1', 'k1']);
  assert.deepEqual(pick(heard('u1', 'c1', 'k1', 'n1', 'u2'), 20), ['k2', 'k3'], 'beşte bir: payını doldurdu');
  assert.deepEqual(pick(heard('u1'), 0), ['k1', 'k2']);
});

test('pieces near the level come first, the kinds still take turns', () => {
  const shelf = [['u1', 'long', 'B1'], ['u2', 'long', 'B2'], ['n1', 'notes', 'B1+'], ['k1', 'short', 'B1'], ['k2', 'short', 'B1+'], ['k3', 'short', 'B2'], ['k4', 'short', 'B2']]
    .map(([id, kind, level]) => ({ ...piece(id, kind), level }));
  const pick = (level, events, day = '2027-01-11') => next(events, day, { index: shelf, level });
  assert.deepEqual(pick('B2', []), ['u2']);
  assert.deepEqual(pick('B2', heard('u2')), ['k3', 'k4']);
  assert.deepEqual(pick('B1', heard('u2')), ['k1', 'k2']);
  assert.deepEqual(pick('B2', heard('k3'), '2027-03-01'), ['u2'], 'sınavdan sonra da');
  assert.deepEqual(pick('B1+', [], '2027-03-01'), ['u2'], 'türü yine listenin sırası belirler');
  assert.deepEqual(piecesAhead({ index: shelf, events: [], day: '2027-01-11', minutes: 20, csShare: 20, level: 'B2' }), [['u2'], ['k3', 'k4'], ['n1'], ['u1'], ['k2', 'k1'], ['u2']]);
});

test('the sounds of the coming sittings are known in advance', () => {
  const ahead = (events, more) => piecesAhead({ index, events, day: '2027-01-11', minutes: 20, csShare: 20, level: 'B1', ...more });
  assert.deepEqual(ahead([]), [['u1'], ['k1', 'k2'], ['n1'], ['u2'], ['k3', 'k4'], ['u1']]);
  assert.deepEqual(ahead(heard('u1')).slice(0, 2), [['k1', 'k2'], ['n1']]);
  assert.deepEqual(ahead([], { index: [] }), []);
  assert.deepEqual(soundsOf('k1'), ['content/audio/listen/k1.mp3', 'content/audio/listen/k1-1.mp3', 'content/audio/listen/k1-2.mp3']);
});

test('dictation is compared word by word', () => {
  assert.deepEqual(compareWords("I'm not sure it's here.", 'I am not sure is here'), {
    words: [{ w: "I'm", ok: true }, { w: 'not', ok: true }, { w: 'sure', ok: true }, { w: "it's", ok: false, typed: 'is' }, { w: 'here.', ok: true }], right: 4, total: 5 });
  assert.deepEqual(compareWords('We need three chairs', 'we need 3 chairs').right, 4);
});

const score = (target, typed) => { const { right, total } = compareWords(target, typed); return [right, total]; };

test('short and full forms are the same word', () => {
  for (const [target, typed] of [
    ['I am late.', "I'm late"], ["Don't go!", 'do not go'], ["She can't come", 'she cannot come'], ["We won't stay", 'we will not stay'],
    ["He's been away", 'he has been away'], ["He's here", 'he is here'], ["I'd like that", 'I would like that'], ["I'd seen it", 'I had seen it'],
    ["Let's go", 'let us go'], ["They'll know", 'They will know'], ["You've changed", 'you have changed'],
    ['It is late', "it's late"], ['He had gone', "he'd gone"],
  ]) assert.deepEqual(score(target, typed), [target.split(' ').length, target.split(' ').length], `${target} / ${typed}`);
});

test('capitals, punctuation and a missing apostrophe are not mistakes of the ear', () => {
  assert.deepEqual(score('“Don’t worry,” she said.', 'dont worry she said'), [4, 4]);
  assert.deepEqual(score("I've told you – they're well-known.", 'ive told you theyre well known'), [5, 5]);
  assert.deepEqual(score('We are here.', "we're here"), [3, 3]);
  assert.deepEqual(score("It's six o'clock.", "it's six oclock"), [3, 3]);
  assert.deepEqual(score('Its door is open.', "it's door is open"), [3, 4], '"its" ile "it\'s" başka sözdür');
});

test('numbers up to twenty may be written either way', () => {
  assert.deepEqual(score('Room 12 has twenty seats', 'room twelve has 20 seats'), [5, 5]);
  assert.deepEqual(score('Room 12', 'room 13'), [1, 2]);
});

test('missing, wrong and extra words are told apart', () => {
  const words = (target, typed) => compareWords(target, typed).words;
  assert.deepEqual(words('We need three chairs', 'we need chairs'), [{ w: 'We', ok: true }, { w: 'need', ok: true }, { w: 'three', ok: false }, { w: 'chairs', ok: true }]);
  assert.deepEqual(words('We need three chairs', 'we need the tree chairs')[2], { w: 'three', ok: false, typed: 'the tree' });
  assert.deepEqual(words('I walked to work', 'I walked to the work')[3], { w: 'work', ok: true, typed: 'the' });
  assert.deepEqual(words('I walked', 'I walked home now'), [{ w: 'I', ok: true }, { w: 'walked', ok: true }, { w: '', ok: true, typed: 'home now' }]);
  assert.deepEqual(words('This is his bag', "this is he's bag")[2], { w: 'his', ok: false, typed: "he's" });
  assert.deepEqual(score('I walked home now', 'I walked home now and then'), [4, 4], 'fazla yazılan toplama girmez');
});

test('words that programmers use are words like any other', () => {
  assert.deepEqual(score('The constructor checks the length', 'the constructor checks the length'), [5, 5]);
  assert.deepEqual(compareWords('Check the link', 'check the length').words[2], { w: 'link', ok: false, typed: 'length' });
  assert.deepEqual(score('Is it here', 'constructor it here'), [2, 3]);
});

test('nothing typed is nothing right', () => {
  assert.deepEqual(score('My bus was late.', ''), [0, 4]);
  assert.deepEqual(score('My bus was late.', '  ...  '), [0, 4]);
});
