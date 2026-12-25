// Gerçek kayıtlar (content/audio) tarayıcıda açılır; öbür tarayıcı testleri sahte ses kullanır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openApp } from './_app.mjs';

const listening = JSON.parse(await readFile('content/level/listening.json', 'utf8'));

test('every recording of the level test plays for one to two minutes', async () => {
  const p = await openApp();
  const lengths = await p.evaluate((ids) => Promise.all(ids.map((id) => new Promise((resolve) => {
    const sound = new Audio(`content/audio/level/${id}.mp3`);
    sound.onloadedmetadata = () => resolve([id, sound.duration]);
    sound.onerror = () => resolve([id, 'açılmadı']);
  }))), listening.map((x) => x.id));
  assert.equal(lengths.length, 10);
  assert.deepEqual(lengths.filter(([, seconds]) => !(seconds >= 60 && seconds <= 120)), []);
});
