// Gerçek kayıtlar (content/audio) tarayıcıda açılır; öbür tarayıcı testleri sahte ses kullanır.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startServer } from '../../tools/serve.mjs';
import { openApp } from './_app.mjs';

const json = async (file) => JSON.parse(await readFile(file, 'utf8'));
const listening = await json('content/level/listening.json');
const pieces = await json('content/listen/index.json');
const server = await startServer({ root: 'content/audio' });
after(() => server.close());

/** Kayıtların süreleri. Sırayla açılır: onlarcası birden istenince tarayıcı bir bölümünü bekletir. @param {string[]} names */
async function secondsOf(names) {
  const p = await openApp();
  return p.evaluate(async ({ url, names }) => {
    const lengths = {};
    for (const name of names) {
      lengths[name] = await new Promise((resolve) => {
        const sound = new Audio(`${url}/${name}.mp3`);
        sound.preload = 'metadata';
        sound.onloadedmetadata = () => resolve(sound.duration);
        sound.onerror = () => resolve('açılmadı');
      });
    }
    return lengths;
  }, { url: server.url, names });
}
const outside = (lengths, least, most) => Object.entries(lengths).filter(([, seconds]) => !(seconds >= least && seconds <= most));

test('every recording of the level test plays for one to two minutes', async () => {
  const lengths = await secondsOf(listening.map((x) => `level/${x.id}`));
  assert.equal(Object.keys(lengths).length, 10);
  assert.deepEqual(outside(lengths, 60, 120), []);
});

for (const [kind, count, least, most] of [['short', 60, 60, 125], ['long', 12, 225, 315], ['notes', 8, 420, 510]]) {
  test(`the ${kind} listening pieces last ${least} to ${most} seconds`, async () => {
    const lengths = await secondsOf(pieces.filter((x) => x.kind === kind).map((x) => `listen/${x.id}`));
    assert.equal(Object.keys(lengths).length, count);
    assert.deepEqual(outside(lengths, least, most), []);
  });
}

test('the two sentences to write down are short recordings of their own', async () => {
  const lengths = await secondsOf(pieces.flatMap((x) => [`listen/${x.id}-1`, `listen/${x.id}-2`]));
  assert.equal(Object.keys(lengths).length, 160);
  assert.deepEqual(outside(lengths, 1, 9), []);
});
