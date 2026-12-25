import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from './_helpers.mjs';
import { suggestTopics, usedTopics } from '../js/core/topics.js';

const t = (id, topic, tags, level = 'B1', kind = 'talk') => ({ id, kind, topic, tags, level });
const topics = [t('a', 'general', ['food']), t('b', 'general', ['film']), t('c', 'cs', ['tech']), t('d', 'general', ['film']), t('e', 'general', ['film'], 'B2')];
const ids = (used, more) => suggestTopics({ topics, used, interests: ['film'], csShare: 20, level: 'B1', kinds: ['talk'], ...more }).map((x) => x.id);

test('one computer engineering topic when it is due, the rest by interest, unused first', () => {
  assert.deepEqual(ids([]), ['c', 'b', 'd']);
  assert.deepEqual(ids(['c', 'b']), ['d', 'a', 'b']);
  assert.deepEqual(ids([], { csShare: 0 }), ['b', 'd', 'a']);
  assert.deepEqual(ids([], { level: 'B2', csShare: 0 }), ['b', 'd', 'e']);
});

test('the share of computer engineering is counted over everything used', () => {
  assert.equal(ids(['a', 'b', 'd', 'a', 'c'])[0], 'b', 'beşte bir: payını doldurdu');
  assert.equal(ids(['c', 'a', 'b', 'd', 'a', 'b'])[0], 'c', 'altıda bir: sırası geldi');
});

test('when everything was used the oldest comes back first', () => {
  assert.deepEqual(ids(['b', 'a', 'd', 'b'], { csShare: 0 }), ['a', 'd', 'b']);
});

test('a harder topic waits for its level, an easier learner still gets the B1 topics', () => {
  const more = { csShare: 0, interests: [], page: 1 };
  assert.deepEqual(['A2', 'B1+', 'B2', 'C1'].map((level) => ids([], { ...more, level }).includes('e')), [false, false, true, true]);
  assert.deepEqual(ids([], { csShare: 0, level: 'A2' }), ['b', 'd', 'a']);
});

test('more topics follow page by page and then start again', () => {
  const page = (n) => ids([], { level: 'B2', page: n });
  assert.deepEqual([page(0), page(1), page(2)], [['c', 'b', 'd'], ['e', 'a'], ['c', 'b', 'd']]);
});

test('only the wanted kinds are offered', () => {
  const mixed = [t('r', 'general', ['food'], 'B1', 'role'), t('a', 'general', ['food'])];
  assert.deepEqual(ids([], { topics: mixed, kinds: ['talk'] }), ['a']);
  assert.deepEqual(ids([], { topics: mixed, kinds: ['talk', 'role'] }), ['r', 'a']);
  assert.deepEqual(ids([], { topics: [] }), []);
});

test('chats and talks both use a topic up, a topic of your own does not', () => {
  const events = [ev('chat', { topic: 't2' }, '2027-01-03'), ev('talk', { topic: 't1' }, '2027-01-05'), ev('chat', { topic: null }, '2027-01-06'), ev('card', { w: 'crew' }, '2027-01-06')];
  assert.deepEqual(usedTopics(events), ['t2', 't1']);
});
