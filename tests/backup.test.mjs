import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from './_helpers.mjs';
import { exportAll, importAll } from '../js/core/backup.js';

const E = [ev('start', { day: '2027-01-01' }, '2027-01-01'), ev('capture', { tr: 'Otobüsü “kaçırdım”.\nYine.' }, '2027-01-05'), ev('card', { w: 'abandon', ok: true }, '2027-01-05')];
const NOT_A_BACKUP = { error: 'Bu dosya bir yedek değil.' };

test('backup restores without duplicates and refuses other files', () => {
  assert.deepEqual(importAll(exportAll(E)).events, E);
  assert.equal(importAll('{"x":1}').error, 'Bu dosya bir yedek değil.');
});

test('a cut, empty or altered file is refused as a whole', () => {
  const text = exportAll(E);
  assert.deepEqual(importAll(text.slice(0, -20)), NOT_A_BACKUP);
  assert.deepEqual(importAll(''), NOT_A_BACKUP);
  assert.deepEqual(importAll('null'), NOT_A_BACKUP);
  assert.deepEqual(importAll('{"app":"ingilizce","v":1}'), NOT_A_BACKUP);
  assert.deepEqual(importAll(text.replace('"type":"capture"', '"tip":"capture"')), NOT_A_BACKUP);
  assert.deepEqual(importAll(text.replace(/"n":\d+/, '"n":null')), NOT_A_BACKUP);
  assert.deepEqual(importAll(text.replace(/"ts":\d+/, '"ts":"dün"')), NOT_A_BACKUP);
});

test('a backup of a newer app version says so', () => {
  assert.deepEqual(importAll(exportAll(E).replace('"v":1', '"v":2')), { error: 'Bu yedek uygulamanın daha yeni bir sürümünden. Önce uygulamayı güncelleyin.' });
});
