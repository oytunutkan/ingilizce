import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextTexts, readTexts } from '../js/core/read.js';
import { ev } from './_helpers.mjs';

const line = (id, topic = 'general', level = 'B1') => ({ id, kind: id.startsWith('i') ? 'iys' : 'normal', level, topic });
const SHELF = ['i1', 'i2', 'r1', 'r2', 'r3'].map((id) => line(id));
const read = (...ids) => ids.map((id) => ev('read', { id, right: 3, total: 4, summary: '' }, '2027-01-08'));

test('until the exam one of the two texts has the length of the exam', () => {
  const next = (events, day, minutes = 30) => nextTexts({ index: SHELF, events, day, minutes, csShare: 20, level: 'B1' });
  assert.deepEqual(next([], '2027-01-15'), ['i1', 'r1']);
  assert.deepEqual(next([], '2027-01-15', 40), ['i1', 'r1']);
  assert.deepEqual(next([], '2027-01-15', 45), ['i1', 'r1', 'r2']);
  assert.deepEqual(next(read('i1'), '2027-01-15'), ['i2', 'r1']);
  assert.deepEqual(next([], '2027-02-24'), ['i1', 'r1']);
  assert.deepEqual(next([], '2027-02-25'), ['r1', 'r2']);
  assert.deepEqual(next([], '2027-03-01'), ['r1', 'r2']);
});

test('when there is time for one text only, every other one has the length of the exam', () => {
  const next = (events, day = '2027-01-15', minutes = 15) => nextTexts({ index: SHELF, events, day, minutes, csShare: 20, level: 'B1' });
  assert.deepEqual(next([]), ['i1']);
  assert.deepEqual(next(read('i1')), ['r1']);
  assert.deepEqual(next(read('i1', 'r1')), ['i2']);
  assert.deepEqual(next(read('i1', 'r1', 'i2')), ['r2']);
  assert.deepEqual(next([], '2027-02-24'), ['i1']);
  assert.deepEqual(next([], '2027-02-25'), ['r1']);
  assert.deepEqual(next([], '2027-01-15', 10), ['r1'], 'uzun metin on beş dakika ister');
});

test('a text is not read twice while there is a new one', () => {
  const next = (events, day, minutes = 30) => nextTexts({ index: SHELF, events, day, minutes, csShare: 20, level: 'B1' });
  assert.deepEqual(next(read('i1', 'r1'), '2027-01-15'), ['i2', 'r2']);
  assert.deepEqual(next(read('i1', 'i2'), '2027-01-15'), ['r1', 'r2'], 'uzun metin kalmadıysa yerine kısası gelir');
  assert.deepEqual(next(read('r1', 'r2', 'r3'), '2027-03-10'), ['i1', 'i2'], 'kısa metin kalmadıysa yerine uzunu gelir');
  assert.deepEqual(next(read('r1', 'i1', 'r2', 'r3', 'i2'), '2027-03-10'), ['r1', 'i1'], 'hepsi okunduysa en eskisi döner');
  assert.deepEqual(next(read('r1', 'i1', 'r2', 'r3', 'i2', 'r1'), '2027-03-10', 15), ['i1']);
  assert.deepEqual(next(read('i1', 'r1', 'i2', 'r2'), '2027-03-10'), ['r3', 'i1'], 'yenisi biterse eskisi tamamlar');
});

test('a short list gives what it has', () => {
  assert.deepEqual(nextTexts({ index: [line('r1')], events: [], day: '2027-01-15', minutes: 45, csShare: 20, level: 'B1' }), ['r1']);
  assert.deepEqual(nextTexts({ index: [], events: [], day: '2027-01-15', minutes: 45, csShare: 20, level: 'B1' }), []);
  assert.deepEqual(nextTexts({ index: SHELF, events: [], day: '2027-01-15', minutes: 10, csShare: 20, level: 'B1' }), ['r1'], 'en azı bir metindir');
});

test('one text in five is about computers', () => {
  const index = [line('i1'), line('i2', 'cs'), line('r1'), line('r2'), line('r3', 'cs'), line('r4', 'cs')];
  const next = (events, csShare) => nextTexts({ index, events, day: '2027-01-15', minutes: 30, csShare, level: 'B1' });
  assert.deepEqual(next([], 20), ['i2', 'r1'], 'bir oturumda ikisi birden bilgisayar olmaz');
  assert.deepEqual(next(read('i2', 'r1'), 20), ['i1', 'r2']);
  assert.deepEqual(next([], 0), ['i1', 'r1']);
});

test('texts near the level come first, before the exam and after it', () => {
  const index = [line('i1', 'general', 'B2'), line('r1'), line('r2', 'general', 'B1+'), line('r3', 'cs', 'B1'), line('r4', 'general', 'B2'), line('r5', 'cs', 'B2')];
  const next = (level, day, events = []) => nextTexts({ index, events, day, minutes: 30, csShare: 20, level });
  assert.deepEqual(next('B2', '2027-01-15'), ['i1', 'r5']);
  assert.deepEqual(next('B2', '2027-03-01', read('r5')), ['r4', 'r2']);
  assert.deepEqual(next('B1+', '2027-03-01', read('r5')), ['r2', 'r4'], 'eşit uzaklıkta zoru önce');
  assert.deepEqual(next('B1', '2027-03-01', read('r5')), ['r1', 'r2']);
});

test('the texts read so far, oldest first', () => {
  const [i1, , r1] = SHELF;
  assert.deepEqual(readTexts(SHELF, read('r1', 'x9', 'i1', 'r1')), [r1, i1, r1]);
});
