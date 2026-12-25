import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { startServer } from '../../tools/serve.mjs';

let server, browser, context;
before(async () => {
  server = await startServer({ root: '.', virtual: { 'bos.html': '<!doctype html><title>boş</title>' } });
  browser = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge' });
  context = await browser.newContext();
});
after(async () => { await browser?.close(); await server?.close(); });

async function open() {
  const p = await context.newPage();
  await p.goto(server.url + '/bos.html');
  return p;
}

test('IndexedDB keeps the same contract', async () => {
  const p = await open();
  await p.evaluate(async () => {
    const { openStore } = await import('/js/io/store.js');
    const { storeContract } = await import('/tests/_store-contract.mjs');
    const eq = (a, b) => {
      if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
    };
    await storeContract(await openStore('sozlesme'), eq);
  });
});

test('events and the device name survive a reload', async () => {
  const p = await open();
  const first = await p.evaluate(async () => {
    const s = await (await import('/js/io/store.js')).openStore('kalici');
    await s.append('card', { w: 'a', ok: true }, 1);
    return { dev: s.dev, all: await s.all() };
  });
  await p.reload();
  const second = await p.evaluate(async () => {
    const s = await (await import('/js/io/store.js')).openStore('kalici');
    return { dev: s.dev, all: await s.all() };
  });
  assert.match(first.dev, /^[a-z0-9]{6}$/);
  assert.deepEqual(second, first);
});

test('two tabs writing at once never share an id', async () => {
  const [a, b] = [await open(), await open()];
  const write = (p) => p.evaluate(async () => {
    const s = await (await import('/js/io/store.js')).openStore('iki-sekme');
    const done = [];
    for (let i = 0; i < 20; i++) done.push(s.append('card', { w: 'a', ok: true }, i));
    return (await Promise.all(done)).map((e) => e.id);
  });
  const ids = (await Promise.all([write(a), write(b)])).flat();
  assert.equal(new Set(ids).size, 40);
  assert.equal(new Set(ids.map((id) => id.split('-')[0])).size, 1);
});

test('a connection that was lost is opened again and no work is lost', async () => { // iPhone arka plandaki uygulamanın bağlantısını koparabilir
  const p = await open();
  const result = await p.evaluate(async () => {
    const connections = [];
    const { open } = IDBFactory.prototype;
    IDBFactory.prototype.open = function (...args) {
      const request = open.apply(this, args);
      request.addEventListener('success', () => connections.push(request.result));
      return request;
    };
    const s = await (await import('/js/io/store.js')).openStore('kopan');
    await s.append('card', { w: 'a', ok: true }, 1);
    connections[0].close();
    await Promise.all([s.append('card', { w: 'b', ok: true }, 2), s.setMeta('yarım', 5)]);
    return { words: (await s.all()).map((e) => [e.n, e.data.w]), meta: await s.meta('yarım'), connections: connections.length };
  });
  assert.deepEqual(result, { words: [[1, 'a'], [2, 'b']], meta: 5, connections: 2 });
});
