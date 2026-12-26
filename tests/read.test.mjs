import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextTexts, readTexts } from '../js/core/read.js';
import { ev } from './_helpers.mjs';

const line = (id, topic = 'general') => ({ id, kind: id.startsWith('i') ? 'iys' : 'normal', topic });
const SHELF = ['i1', 'i2', 'r1', 'r2', 'r3'].map((id) => line(id));
const read = (...ids) => ids.map((id) => ev('read', { id, right: 3, total: 4, summary: '' }, '2027-01-08'));

test('until the exam one of the two texts has the length of the exam', () => {
  const next = (events, day, minutes = 30) => nextTexts({ index: SHELF, events, day, minutes, csShare: 20 });
  assert.deepEqual(next([], '2027-01-15'), ['i1', 'r1']);
  assert.deepEqual(next([], '2027-01-15', 40), ['i1', 'r1']);
  assert.deepEqual(next([], '2027-01-15', 45), ['i1', 'r1', 'r2']);
  assert.deepEqual(next([], '2027-01-15', 15), ['r1']);
  assert.deepEqual(next([], '2027-02-24'), ['i1', 'r1']);
  assert.deepEqual(next([], '2027-02-25'), ['r1', 'r2']);
  assert.deepEqual(next([], '2027-03-01'), ['r1', 'r2']);
});

test('a text is not read twice while there is a new one', () => {
  const next = (events, day, minutes = 30) => nextTexts({ index: SHELF, events, day, minutes, csShare: 20 });
  assert.deepEqual(next(read('i1', 'r1'), '2027-01-15'), ['i2', 'r2']);
  assert.deepEqual(next(read('i1', 'i2'), '2027-01-15'), ['r1', 'r2'], 'uzun metin kalmadıysa yerine kısası gelir');
  assert.deepEqual(next(read('r1', 'r2', 'r3'), '2027-03-10'), ['i1', 'i2'], 'kısa metin kalmadıysa yerine uzunu gelir');
  assert.deepEqual(next(read('r1', 'i1', 'r2', 'r3', 'i2'), '2027-03-10'), ['r1', 'i1'], 'hepsi okunduysa en eskisi döner');
  assert.deepEqual(next(read('r1', 'i1', 'r2', 'r3', 'i2', 'r1'), '2027-03-10', 15), ['i1']);
  assert.deepEqual(next(read('i1', 'r1', 'i2', 'r2'), '2027-03-10'), ['r3', 'i1'], 'yenisi biterse eskisi tamamlar');
});

test('a short list gives what it has', () => {
  assert.deepEqual(nextTexts({ index: [line('r1')], events: [], day: '2027-01-15', minutes: 45, csShare: 20 }), ['r1']);
  assert.deepEqual(nextTexts({ index: [], events: [], day: '2027-01-15', minutes: 45, csShare: 20 }), []);
  assert.deepEqual(nextTexts({ index: SHELF, events: [], day: '2027-01-15', minutes: 10, csShare: 20 }), ['r1'], 'en azı bir metindir');
});

test('one text in five is about computers', () => {
  const index = [line('i1'), line('i2', 'cs'), line('r1'), line('r2'), line('r3', 'cs'), line('r4', 'cs')];
  const next = (events, csShare) => nextTexts({ index, events, day: '2027-01-15', minutes: 30, csShare });
  assert.deepEqual(next([], 20), ['i2', 'r1'], 'bir oturumda ikisi birden bilgisayar olmaz');
  assert.deepEqual(next(read('i2', 'r1'), 20), ['i1', 'r2']);
  assert.deepEqual(next([], 0), ['i1', 'r1']);
});

test('the texts read so far, oldest first', () => {
  const [i1, , r1] = SHELF;
  assert.deepEqual(readTexts(SHELF, read('r1', 'x9', 'i1', 'r1')), [r1, i1, r1]);
});
