import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../js/io/store.js';
import { storeContract } from './_store-contract.mjs';

test('the memory store keeps the contract', () => storeContract(MemoryStore('pc1'), assert.deepEqual));

test('a stored event cannot be changed from outside', async () => {
  const s = MemoryStore('pc1');
  const e = await s.append('card', { w: 'a', ok: true }, 1);
  e.data.ok = false;
  (await s.all())[0].data.ok = false;
  assert.equal((await s.all())[0].data.ok, true);
});
