import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from './_helpers.mjs';
import { sayFrom, pickSay } from '../js/core/say.js';

const item = (id, level = 'B1') => ({ id, dir: 'tr-en', q: 'S', a: 'A', alts: [], note: '', level, topic: 'general' });
const items = (...ids) => ids.map((id) => item(id));
const ids = (list) => list.map((x) => x.id);

test('a wrong sentence returns the next day, others close', () => {
  const state = sayFrom([ev('say', { s: 's1', mark: 'wrong' }, '2027-01-04'), ev('say', { s: 's2', mark: 'meaning' }, '2027-01-04')]);
  const pick = (day, pool, captured) => ids(pickSay({ items: pool, captured, state, day, count: 5, level: 'B1' }));
  const pool = items('s1', 's2', 's3', 's4', 's5', 's6');
  assert.deepEqual(pick('2027-01-05', pool, items('c1')), ['s1', 'c1', 's3', 's4', 's5']);
  assert.ok(!pick('2027-01-04', pool, []).includes('s1'));
  assert.deepEqual(pick('2027-01-06', items('s2'), []), ['s2']); // havuz bitti: en eski cevaplanan
});

test('a sentence corrected the next day closes', () => {
  const state = sayFrom([ev('say', { s: 's1', mark: 'wrong' }, '2027-01-04'), ev('say', { s: 's1', mark: 'same' }, '2027-01-05')]);
  assert.deepEqual([state.get('s1').closed, state.get('s1').due], [true, null]);
});

test('a captured sentence can return too', () => {
  const state = sayFrom([ev('say', { s: 'c1', mark: 'wrong' }, '2027-01-04')]);
  assert.deepEqual(ids(pickSay({ items: items('s1'), captured: items('c1', 'c2'), state, day: '2027-01-05', count: 3, level: 'B1' })), ['c1', 'c2', 's1']);
});

test('new sentences start from the ones closest to the level', () => {
  const pool = [item('a', 'A2'), item('b', 'B2'), item('c', 'B1'), item('d', 'B2')];
  const pick = (level) => ids(pickSay({ items: pool, captured: [], state: new Map(), day: '2027-01-05', count: 4, level }));
  assert.deepEqual(pick('B1'), ['c', 'a', 'b', 'd']);
  assert.deepEqual(pick('B1+'), ['b', 'c', 'd', 'a']);
});

test('sentences answered today are not repeated when the pool runs out', () => {
  const state = sayFrom([ev('say', { s: 's1', mark: 'same' }, '2027-01-03'), ev('say', { s: 's2', mark: 'same' }, '2027-01-05')]);
  assert.deepEqual(ids(pickSay({ items: items('s1', 's2'), captured: [], state, day: '2027-01-05', count: 5, level: 'B1' })), ['s1']);
});

test('a returning sentence is listed once when the pool runs out', () => {
  const state = sayFrom([ev('say', { s: 's1', mark: 'wrong' }, '2027-01-04')]);
  assert.deepEqual(ids(pickSay({ items: items('s1'), captured: [], state, day: '2027-01-05', count: 5, level: 'B1' })), ['s1']);
});
