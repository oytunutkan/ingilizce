import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldHandle, sliceRange } from '../js/io/sw-rules.js';

const ORIGIN = 'https://ornek.github.io';

test('the service worker leaves other sites alone', () => {
  assert.equal(shouldHandle('https://script.google.com/macros/s/x/exec', 'POST', ORIGIN), false);
  assert.equal(shouldHandle('https://script.googleusercontent.com/macros/echo?x=1', 'GET', ORIGIN), false);
  assert.equal(shouldHandle(ORIGIN + '/js/main.js', 'POST', ORIGIN), false);
  assert.equal(shouldHandle(ORIGIN + '.kotu.example/js/main.js', 'GET', ORIGIN), false);
  assert.equal(shouldHandle(ORIGIN + '/js/main.js', 'GET', ORIGIN), true);
});

test('a Range header becomes the bytes it asks for', () => {
  assert.deepEqual(sliceRange('bytes=0-99', 1000), { start: 0, end: 99 });
  assert.deepEqual(sliceRange('bytes=0-1', 1000), { start: 0, end: 1 }); // Safari önce bunu sorar
  assert.deepEqual(sliceRange('bytes=900-', 1000), { start: 900, end: 999 });
  assert.deepEqual(sliceRange('bytes=-100', 1000), { start: 900, end: 999 });
  assert.deepEqual(sliceRange('bytes=0-5000', 1000), { start: 0, end: 999 });
});

test('a range outside the file has no bytes', () => {
  for (const header of ['bytes=1000-', 'bytes=5-2', 'bytes=-', 'satır=0-5', '', null]) assert.equal(sliceRange(header, 1000), null, String(header));
});
