import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../tools/serve.mjs';

test('serves files with the right type, nothing outside root', async () => {
  const s = await startServer({ root: 'risk', virtual: { 'x.json': '{}' } });
  try {
    assert.match((await fetch(s.url + '/index.html')).headers.get('content-type'), /text\/html/);
    assert.deepEqual(await (await fetch(s.url + '/x.json')).json(), {});
    assert.equal((await fetch(s.url + '/..%2Fpackage.json')).status, 404);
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
