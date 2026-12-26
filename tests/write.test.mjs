import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from './_helpers.mjs';
import { briefly, markText, nextWriting, questionOf, writingsLeft, wroteOn } from '../js/core/write.js';

const PROMPTS = [{ id: 'y1', kind: 'short' }, { id: 'y2', kind: 'short' }, { id: 'i1', kind: 'iys' }, { id: 'i2', kind: 'iys' }];
const wrote = (...ids) => ids.map((id, i) => ev('write', { id, kind: id[0] === 'i' ? 'iys' : 'short', revised: 'x' }, `2027-01-${10 + i * 7}`));
const next = (events, day, more) => nextWriting({ prompts: PROMPTS, events, day, ...more }).id;

test('until the exam every second text is in the exam format', () => {
  assert.deepEqual([next([], '2027-01-08'), next(wrote('i1'), '2027-01-15'), next(wrote('i1', 'y1'), '2027-01-22'), next(wrote('i1', 'y1', 'i2'), '2027-02-26')],
    ['i1', 'y1', 'i2', 'y2']);
  assert.deepEqual([next(wrote('i1', 'y1'), '2027-02-24'), next(wrote('i1', 'y1'), '2027-02-25')], ['i2', 'y2'], 'sınav gününden sonra yalnızca kısa metin');
});

test('when every prompt is used the oldest one comes back', () => {
  assert.equal(next(wrote('y2', 'i1', 'y1', 'i2', 'y2', 'i1'), '2027-03-20'), 'y1');
});

test('a three-sentence version does not use up the prompt', () => {
  const short = ev('write', { id: 'i1', kind: 'iys', revised: null }, '2027-01-10');
  assert.equal(next([short], '2027-01-15'), 'i1');
  assert.equal(next([...wrote('i1'), short], '2027-01-15'), 'y1');
});

test('another prompt of the same kind can be asked for', () => {
  assert.equal(next([], '2027-01-08', { after: 'i1' }), 'i2');
  assert.equal(next([], '2027-01-08', { after: 'i2' }), 'i1');
  assert.equal(next(wrote('i1'), '2027-01-15', { after: 'y1' }), 'y2');
});

test('the time of the week decides the kind of text', () => {
  const kind = (minutes, written, day = '2027-01-15') => nextWriting({ prompts: PROMPTS, events: written, day, minutes }).kind;
  const later = '2027-03-10';
  assert.deepEqual([kind(15, []), kind(15, wrote('y1'))], ['short', 'short'], 'on beş dakikaya sınav biçimi sığmaz');
  assert.deepEqual([kind(20, []), kind(40, wrote('i1'))], ['iys', 'short']);
  assert.deepEqual([kind(45, wrote('i1')), kind(50, wrote('i1')), kind(45, wrote('i1'), later)], ['iys', 'iys', 'iys'], 'her hafta sınav biçimi');
  assert.deepEqual([kind(60, []), kind(60, wrote('i1')), kind(60, wrote('y1'), later)], ['iys', 'short', 'iys'], 'iki yazıdan biri');
  assert.equal(kind(30, wrote('y1'), later), 'short');
});

const text = (day, revised = 'x') => ev('write', { id: 'y1', kind: 'short', revised }, day);

test('an hour a week holds two texts', () => {
  const left = (minutes, ...written) => writingsLeft(written, { minutes, sunday: '2027-01-17' });
  assert.deepEqual([left(45), left(60)], [1, 2]);
  assert.deepEqual([left(60, text('2027-01-10')), left(60, text('2027-01-11')), left(60, text('2027-01-17')), left(60, text('2027-01-18'))], [2, 1, 1, 2]);
  assert.equal(left(60, text('2027-01-11', null)), 2, 'üç cümle bir yazı değildir');
  assert.deepEqual([left(45, text('2027-01-11')), left(60, text('2027-01-11'), text('2027-01-12'))], [1, 1], 'açık görev en az bir yazı ister');
});

test('a day with a finished text is known', () => {
  const written = [text('2027-01-11'), text('2027-01-12', null)];
  assert.deepEqual(['2027-01-11', '2027-01-12', '2027-01-13'].map((day) => wroteOn(written, day)), [true, false, false]);
});

test('a short week asks for fewer words in less time', () => {
  assert.deepEqual(briefly({ id: 'y1', kind: 'short', text: 'Describe your street.', words: [120, 150], seconds: 1200 }), { id: 'y1', kind: 'short', text: 'Describe your street.', words: [80, 100], seconds: 600 });
});

test('the question says how long the text is and, in the exam format, who reads it', () => {
  assert.equal(questionOf({ kind: 'short', text: 'Describe your street.', words: [120, 150] }), 'Describe your street.\n\nWrite 120-150 words.');
  assert.equal(questionOf({ kind: 'iys', text: 'Write about TWO good habits.', words: [200, 240] }), 'Write about TWO good habits.\n\nWrite about 220 words for your professor.');
});

test('a hint marks the words it quotes', () => {
  assert.deepEqual(markText('I am agree with you.', [{ quote: 'am agree', tip: 'x' }, { quote: 'yok', tip: 'y' }]),
    [{ text: 'I ' }, { text: 'am agree', hint: 0 }, { text: ' with you.' }]);
});

test('the marks follow the text, not the order of the hints', () => {
  assert.deepEqual(markText('He go home. She go too.', [{ quote: 'She go' }, { quote: 'He go' }]),
    [{ text: 'He go', hint: 1 }, { text: ' home. ' }, { text: 'She go', hint: 0 }, { text: ' too.' }]);
});

test('small differences in copying do not lose the place', () => {
  const marked = (text, quote) => markText(text, [{ quote }]).find((x) => x.hint === 0)?.text;
  assert.equal(marked('It’s a very\nnice day.', 'it\'s a very nice'), 'It’s a very\nnice');
  assert.equal(marked('I said “I am agree” to him.', '"I am agree"'), 'I am agree');
  assert.equal(marked('I said “I am agree” to him.', 'said "I am agree'), 'said “I am agree');
  assert.equal(marked('In the end I go to home.', '...go to home.'), 'go to home');
  assert.equal(marked('We talked (a lot) then.', 'talked (a lot'), 'talked (a lot');
});

test('a quote is matched as whole words, each time at a free place', () => {
  assert.deepEqual(markText('I shad a bad day.', [{ quote: 'ad' }]), [{ text: 'I shad a bad day.' }]);
  assert.deepEqual(markText('I felt badly and bad', [{ quote: 'bad' }]), [{ text: 'I felt badly and ' }, { text: 'bad', hint: 0 }]);
  assert.deepEqual(markText('The informations and the news.', [{ quote: 'the' }, { quote: 'the' }, { quote: 'the' }]),
    [{ text: 'The', hint: 0 }, { text: ' informations and ' }, { text: 'the', hint: 1 }, { text: ' news.' }]);
  assert.deepEqual(markText('I am agree with you.', [{ quote: 'am agree with' }, { quote: 'agree' }]),
    [{ text: 'I ' }, { text: 'am agree with', hint: 0 }, { text: ' you.' }], 'iç içe geçen yer ikinci kez işaretlenmez');
});

test('a text without hints is one piece', () => {
  assert.deepEqual(markText('All good.', []), [{ text: 'All good.' }]);
  assert.deepEqual(markText('All good.', [{ quote: '...' }]), [{ text: 'All good.' }]);
});
