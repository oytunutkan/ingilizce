import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from './_helpers.mjs';
import { openContent } from '../js/io/content.js';
import { userWordsFrom } from '../js/core/srs.js';

const list = (n, p) => Array.from({ length: n }, (_, i) => p + i);
const row = (w) => [w, 'n', `${w} demek`, `This is ${w}.`, null];
const order = { N1: list(3, 'a'), N2: list(400, 'b'), N3: [], A: ['able'] };
const files = {
  'words/index.json': { ...order, packs: ['a-1', 'n2-1'] },
  'words/n2-1.json': order.N2.slice(0, 200).map(row),
  'words/common.json': { a0: 'bir', a1: 'iki', a2: 'üç' },
  'words/a-1.json': [['able', 'adj', 'yapabilen', 'She is able to swim.', 'be able to']],
  'say.json': [{ id: 's1' }],
  'gloss.json': { lighthouse: 'deniz feneri' },
};
function content() {
  const asked = [];
  return { asked, ...openContent(async (path) => { asked.push(path); if (!files[path]) throw new Error(`${path} yok`); return files[path]; }) };
}

test('only words whose file is published are offered', async () => {
  const { N1, N2, N3, A } = await content().loadOrder();
  assert.deepEqual([N1.length, N2.length, N2.at(-1), N3.length, A], [0, 200, 'b199', 0, ['able']]);
});

test('a word is read from its own pack, each file once', async () => {
  const c = content();
  assert.deepEqual(await c.loadWord('able'), { w: 'able', pos: 'adj', tr: 'yapabilen', ex: 'She is able to swim.', col: 'be able to' });
  assert.equal((await c.loadWord('b7')).tr, 'b7 demek');
  await Promise.all([c.loadWord('b8'), c.loadWord('b9'), c.loadSay(), c.loadSay()]);
  assert.deepEqual(c.asked, ['words/index.json', 'words/a-1.json', 'words/n2-1.json', 'say.json']);
});

test('the most common words come with their meaning alone', async () => {
  assert.deepEqual(await content().loadWord('a1'), { w: 'a1', tr: 'iki' });
});

test('a word outside the lists comes with its meaning in the shared dictionary', async () => {
  assert.deepEqual(await content().loadWord('lighthouse'), { w: 'lighthouse', tr: 'deniz feneri' });
});

test('a word without a file is unknown, not an error', async () => {
  assert.deepEqual([await content().loadWord('b300'), await content().loadWord('uydurma'), await content().loadWord('constructor')], [null, null, null]);
  const lists = openContent(async (path) => { if (path !== 'words/index.json') throw new Error(`${path} yok`); return files[path]; });
  assert.equal(await lists.loadWord('uydurma'), null, 'sözlük okunamasa da kelime eklenebilir');
});

test('a file that could not be read is asked again next time', async () => {
  let online = false;
  const c = openContent(async () => { if (!online) throw new Error('internet yok'); return [{ id: 's1' }]; });
  await assert.rejects(c.loadSay(), /internet yok/);
  online = true;
  assert.deepEqual(await c.loadSay(), [{ id: 's1' }]);
});

test('words added by the person become cards, the last text wins', () => {
  const add = (w, tr, day) => ev('word_add', { w, tr, ex: `${w}.` }, day);
  const fix = ev('card_fix', { w: 'abandon', tr: 'vazgeçmek' }, '2027-01-06');
  const own = userWordsFrom([add('sustain', 'sürmek', '2027-01-05'), add('grasp', 'kavramak', '2027-01-05'), add('sustain', 'sürdürmek', '2027-01-06'), fix]);
  assert.deepEqual([...own.keys()], ['sustain', 'grasp']);
  assert.deepEqual(own.get('sustain'), { w: 'sustain', pos: '', tr: 'sürdürmek', ex: 'sustain.', col: null });
});
