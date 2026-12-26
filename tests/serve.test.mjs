import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import { startServer } from '../tools/serve.mjs';

test('serves files with the right type, nothing outside root', async () => {
  const s = await startServer({ root: 'css', virtual: { 'x.json': '{}', 'x.mp3': Buffer.from('RIFF....WAVE'), 'y.mp3': Buffer.from('ID3') } });
  try {
    assert.match((await fetch(s.url + '/app.css')).headers.get('content-type'), /text\/css/);
    assert.deepEqual(await (await fetch(s.url + '/x.json')).json(), {});
    const typeOf = async (name) => (await fetch(`${s.url}/${name}`)).headers.get('content-type');
    assert.deepEqual([await typeOf('x.mp3'), await typeOf('y.mp3')], ['audio/wav', 'audio/mpeg']);
    assert.equal((await fetch(s.url + '/..%2Fpackage.json')).status, 404);
  } finally {
    await s.close();
  }
});

test('says how long each file is: a browser needs that to know the length of a recording', async () => {
  const s = await startServer({ root: 'css', virtual: { 'x.txt': 'ışık' } });
  try {
    const length = async (name) => (await fetch(`${s.url}/${name}`)).headers.get('content-length');
    assert.equal(await length('x.txt'), '7');
    assert.equal(await length('app.css'), String((await stat('css/app.css')).size));
  } finally {
    await s.close();
  }
});

test('a part of a file can be asked for, as browsers do with sounds', async () => {
  const s = await startServer({ root: 'css', virtual: { 'x.mp3': Buffer.from('ID3456789') } });
  try {
    const part = async (range) => {
      const answer = await fetch(`${s.url}/x.mp3`, { headers: { range } });
      return [answer.status, answer.headers.get('content-range'), await answer.text()];
    };
    assert.deepEqual(await part('bytes=2-4'), [206, 'bytes 2-4/9', '345']);
    assert.deepEqual(await part('bytes=7-'), [206, 'bytes 7-8/9', '89']);
    assert.deepEqual(await part('bytes=9-'), [416, 'bytes */9', '']);
    const whole = await fetch(`${s.url}/x.mp3`);
    assert.deepEqual([whole.status, whole.headers.get('accept-ranges'), await whole.text()], [200, 'bytes', 'ID3456789']);
  } finally {
    await s.close();
  }
});

test('a folder address opens its index page, an unknown path is 404', async () => {
  const s = await startServer({ root: '.', virtual: { 'a/index.html': '<p>a</p>' } });
  try {
    assert.equal(await (await fetch(s.url + '/a/?first=1')).text(), '<p>a</p>');
    assert.equal((await fetch(s.url + '/yok.js')).status, 404);
  } finally {
    await s.close();
  }
});
