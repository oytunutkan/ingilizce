import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from './_helpers.mjs';
import { addedItems, fewLeft, pickSay, recentSentences, sayFrom } from '../js/core/say.js';

const item = (id, level = 'B1', dir = 'tr-en', topic = 'general') => ({ id, dir, q: 'S', a: 'A', alts: [], note: '', level, topic });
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

test('new sentences keep to the chosen share of computer engineering', () => {
  const pool = [...'abcdefghij'].map((id, i) => item(id, 'B1', 'tr-en', i < 4 ? 'cs' : 'general'));
  const pick = (csShare, state = new Map(), count = 5) => pickSay({ items: pool, captured: [], state, day: '2027-01-05', count, level: 'B1', csShare }).filter((x) => x.topic === 'cs').length;
  assert.deepEqual([pick(0), pick(20), pick(50)], [0, 1, 2]);
  const general = sayFrom([...'efghi'].map((s) => ev('say', { s, mark: 'same' }, '2027-01-04')));
  assert.equal(pick(20, general), 4, 'havuzda kalan tek genel cümle ve dört mühendislik cümlesi');
  const both = sayFrom([...'ae'].map((s) => ev('say', { s, mark: 'same' }, '2027-01-04')));
  assert.deepEqual([pick(20, both, 3), pick(50, both, 3)], [0, 1], 'daha önce söylenenler de sayılır');
});

test('a share that fell behind is not made up for in one day', () => {
  const pool = [...'abcdefghijklmnopqrstuvwxyz'].map((id, i) => item(id, 'B1', 'tr-en', i < 6 ? 'cs' : 'general'));
  const state = sayFrom([...'ghijklmnop'].map((s) => ev('say', { s, mark: 'same' }, '2027-01-04')));
  const picked = (count) => pickSay({ items: pool, captured: [], state, day: '2027-01-05', count, level: 'B1' }).map((x) => x.id);
  assert.deepEqual(picked(5), ['a', 'q', 'r', 's', 't'], 'on genel cümleden sonra bile günde bir');
  assert.deepEqual(picked(3), ['a', 'q', 'r'], 'az cümlede de sırası gelir');
});

test('sentences answered today are not repeated when the pool runs out', () => {
  const state = sayFrom([ev('say', { s: 's1', mark: 'same' }, '2027-01-03'), ev('say', { s: 's2', mark: 'same' }, '2027-01-05')]);
  assert.deepEqual(ids(pickSay({ items: items('s1', 's2'), captured: [], state, day: '2027-01-05', count: 5, level: 'B1' })), ['s1']);
});

test('a returning sentence is listed once when the pool runs out', () => {
  const state = sayFrom([ev('say', { s: 's1', mark: 'wrong' }, '2027-01-04')]);
  assert.deepEqual(ids(pickSay({ items: items('s1'), captured: [], state, day: '2027-01-05', count: 5, level: 'B1' })), ['s1']);
});

const right = (s, day) => ev('say', { s, mark: 'same', mode: 'voice', sec: 5 }, day);
const wrong = (s, day) => ev('say', { s, mark: 'wrong', mode: 'voice', sec: 5 }, day);
const mistakes = ['m1', 'm2', 'm3', 'm4'].map((id) => item(id, null, 'en-en'));
const pickWith = (events, day, more) => ids(pickSay({ items: items('s1', 's2', 's3', 's4', 's5', 's6'), captured: [], mistakes, state: sayFrom(events), day, count: 5, level: 'B1', ...more }));

test('two mistakes a day, and a corrected one comes back once after a week', () => {
  assert.deepEqual(pickWith([], '2027-01-05').slice(0, 3), ['m1', 'm2', 's1']);
  assert.ok(!pickWith([right('m1', '2027-01-05'), right('m2', '2027-01-05')], '2027-01-05').includes('m3'));
  assert.ok(!pickWith([right('m1', '2027-01-05')], '2027-01-11').includes('m1'));
  assert.equal(pickWith([right('m1', '2027-01-05')], '2027-01-12')[0], 'm1');
  assert.ok(!pickWith([right('m1', '2027-01-05'), right('m1', '2027-01-12')], '2027-02-20').includes('m1'));
});

test('a mistake made again returns the next day and starts its week over', () => {
  const events = [right('m1', '2027-01-05'), wrong('m1', '2027-01-12')];
  assert.deepEqual(pickWith(events, '2027-01-13').slice(0, 3), ['m1', 'm2', 's1'], 'dönen hata da günün iki hatasından biridir');
  const again = [...events, right('m1', '2027-01-13')];
  assert.ok(!pickWith(again, '2027-01-19').includes('m1'));
  assert.equal(pickWith(again, '2027-01-20')[0], 'm1');
});

test('a mistake missed yesterday comes before those whose week is over', () => {
  assert.deepEqual(pickWith([right('m1', '2027-01-05'), right('m2', '2027-01-05'), wrong('m3', '2027-01-11')], '2027-01-12').slice(0, 3), ['m3', 'm1', 's1']);
});

test('sentences answered wrong come before the mistakes, captured ones after them', () => {
  assert.deepEqual(pickWith([wrong('s4', '2027-01-04')], '2027-01-05', { captured: items('c1') }), ['s4', 'm1', 'm2', 'c1', 's1']);
});

test('two devices apart still ask only two mistakes a day', () => {
  const events = ['m1', 'm2', 'm3'].map((id) => wrong(id, '2027-01-05'));
  assert.deepEqual(pickWith(events, '2027-01-05'), ['s1', 's2', 's3', 's4', 's5'], 'üçü de bugün sorulmuş');
  assert.deepEqual(pickWith(events, '2027-01-06'), ['m1', 'm2', 's1', 's2', 's3']);
  assert.equal(pickWith([...events, right('m1', '2027-01-06'), right('m2', '2027-01-06')], '2027-01-07')[0], 'm3');
});

test('mistakes are not used to fill up the day when the sentences run out', () => {
  const events = ['m1', 'm2', 'm3', 'm4', 's1'].map((id) => right(id, '2027-01-04'));
  assert.deepEqual(pickWith(events, '2027-01-05', { items: items('s1') }), ['s1']);
});

const LATE = { tr: 'Geç kalma.', en: 'Don\'t be late.', alts: [], note: '' };
const asked = (count, day = '2027-06-01') => ev('say_add', { code: 'K7P2', items: Array.from({ length: count }, () => LATE) }, day);

test('sentences asked from a tool join the pool', () => {
  const added = asked(1);
  assert.deepEqual(addedItems([added]).map((x) => [x.id, x.dir, x.q, x.a]), [[`${added.id}/0`, 'tr-en', 'Geç kalma.', 'Don\'t be late.']]);
  const [more, other] = [asked(2), asked(1)];
  assert.deepEqual(ids(addedItems([more, ev('say', { s: 's1', mark: 'same' }, '2027-06-01'), other])), [`${more.id}/0`, `${more.id}/1`, `${other.id}/0`]);
});

test('asked sentences are at your level, they come before the easier and harder ones left', () => {
  const added = asked(2);
  const pool = [item('a', 'A2'), item('c', 'B2'), item('b', 'B1'), ...addedItems([added])];
  assert.deepEqual(ids(pickSay({ items: pool, captured: [], state: new Map(), day: '2027-06-02', count: 5, level: 'B1' })), ['b', `${added.id}/0`, `${added.id}/1`, 'a', 'c']);
});

test('fewer than ten sentences nobody has asked yet is few', () => {
  const pool = items(...'abcdefghijkl');
  const said = (...list) => list.map((s) => ev('say', { s, mark: 'wrong' }, '2027-06-01'));
  assert.equal(fewLeft(pool, said('a', 'b')), null);
  assert.equal(fewLeft(pool, said('a', 'b', 'c')), 9);
  assert.equal(fewLeft(pool, said('a', 'a', 'b', 'başka')), null, 'aynı cümle iki kez, başka cümle hiç sayılmaz');
  assert.equal(fewLeft(pool, said(...'abcdefghijkl')), 0);
  assert.equal(fewLeft(pool, [...said('a', 'b', 'c'), asked(1)]), null, 'istenenler de sayılır');
});

test('a new request names the last forty sentences in English, the newest first', () => {
  const pool = [{ ...item('s1'), a: 'One.' }, { ...item('s2', 'B1', 'en-tr'), q: 'Two.', a: 'İki.' }, { ...item('s3'), a: 'Three.' }];
  const said = (s, day) => ev('say', { s, mark: 'same' }, day);
  const added = asked(1, '2027-06-02');
  assert.deepEqual(recentSentences(pool, [said('s1', '2027-06-01'), said('s2', '2027-06-01'), said('silinmiş', '2027-06-01'), added, said(`${added.id}/0`, '2027-06-03'), said('s1', '2027-06-04')]), ['One.', 'Don\'t be late.', 'Two.']);
  const many = Array.from({ length: 45 }, (_, i) => ({ ...item(`m${i}`), a: `Sentence ${i}.` }));
  const last = recentSentences(many, many.map(({ id }) => said(id, '2027-06-01')));
  assert.deepEqual([last.length, last[0], last.at(-1)], [40, 'Sentence 44.', 'Sentence 5.']);
});
