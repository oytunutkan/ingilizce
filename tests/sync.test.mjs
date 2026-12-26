import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import './_helpers.mjs';
import { KEY, loadScript, fetchTo } from './_gas.mjs';
import { MemoryStore } from '../js/io/store.js';
import { syncOnce, startSync, makeCode, newKey, readCode, isScriptUrl, ping } from '../js/io/sync.js';

const LINK = { url: 'https://script.google.com/macros/s/ORNEK/exec', key: KEY };
const APP = 'https://ornek/';
let gas, pc, tel;
const plan = (events) => events.map((e) => e.id);
const sync = (store, fetchFn = fetchTo(gas), key = KEY) => syncOnce({ store, url: LINK.url, key, app: APP, plan, fetchFn });
const stored = () => gas.openDb().rows();
const failing = (at, error = new TypeError('Failed to fetch')) => { // `at`. istekte bağlantı kopar
  let k = 0;
  return (...args) => (++k === at ? Promise.reject(error) : fetchTo(gas)(...args));
};

beforeEach(async () => {
  gas = loadScript(); gas.kur();
  pc = MemoryStore('pc1'); tel = MemoryStore('tel');
  await pc.append('card', { w: 'a', ok: true }, 10);
  await tel.append('card', { w: 'a', ok: false }, 20);
  await tel.append('say', { s: 's1', mark: 'same' }, 30);
});

test('two devices offline on the same day end up identical', async () => {
  await sync(pc); await sync(tel); await sync(pc);
  assert.deepEqual((await pc.all()).map((e) => e.id), ['pc1-1', 'tel-1', 'tel-2']);
  assert.deepEqual(await pc.all(), await tel.all());
});

test('a sync reports what it sent and got, and does not repeat itself', async () => {
  assert.deepEqual(await sync(tel), { sent: 2, got: 0, ai: false });
  assert.deepEqual(await sync(pc), { sent: 1, got: 2, ai: false });
  assert.deepEqual(await sync(pc), { sent: 0, got: 0, ai: false });
  assert.equal(stored().length, 3);
});

test('a sync says whether Google has a Gemini key, an old script says nothing', async () => {
  gas.post({ op: 'aikey', key: KEY, value: 'k' });
  assert.equal((await sync(pc)).ai, true);
  const old = async (...args) => {
    const { ai, ...rest } = await (await fetchTo(gas)(...args)).json();
    return { json: async () => rest };
  };
  assert.equal((await sync(pc, old)).ai, undefined);
});

test('events already received are not downloaded again', async () => {
  await sync(tel); await sync(pc);
  const received = [];
  await sync(pc, async (...args) => {
    const response = await fetchTo(gas)(...args);
    received.push((await response.json()).events);
    return response;
  });
  assert.deepEqual(received, [[]]);
});

test('a wiped phone gets everything back once', async () => {
  await sync(tel); await sync(pc);
  const fresh = MemoryStore('tel2');
  await sync(fresh); await sync(fresh);
  assert.deepEqual(await fresh.all(), await pc.all());
  assert.equal(stored().length, 3);
});

test('a new Google sheet receives the whole history from one device', async () => {
  await sync(tel); await sync(pc);
  gas.loseTable(); gas.kur();
  await sync(pc);
  assert.deepEqual(stored().map((e) => e.id).sort(), ['pc1-1', 'tel-1', 'tel-2']);
});

test('a break while filling a new sheet starts over instead of skipping', async () => {
  for (let i = 0; i < 1200; i++) await tel.append('card', { w: `w${i}`, ok: true }, 100 + i);
  await sync(tel); await sync(pc);
  gas.loseTable(); gas.kur();
  await assert.rejects(sync(pc, failing(3)));
  await sync(pc);
  assert.equal(stored().length, 1203);
});

test('work restored from a backup reaches the other device too', async () => {
  await sync(tel); await sync(pc);
  // Bağlı telefona, hiç bağlanmamış bir cihazın yedeği yüklenir.
  await tel.addRemote([{ id: 'eski-1', dev: 'eski', n: 1, ts: 5, type: 'card', data: { w: 'b', ok: true } }]);
  await sync(tel); await sync(pc);
  assert.equal((await pc.all()).length, 3);
  await tel.setMeta('restored', 100);
  assert.deepEqual(await sync(tel), { sent: 4, got: 0, ai: false });
  assert.deepEqual(await sync(tel), { sent: 0, got: 0, ai: false }, 'yalnızca bir kez');
  await sync(pc);
  assert.deepEqual(await pc.all(), await tel.all());
  assert.equal(stored().length, 4);
});

test('a failed request loses nothing', async () => {
  await assert.rejects(sync(pc, failing(1)));
  assert.equal((await sync(pc)).sent, 1);
});

test('a lost answer does not store events twice', async () => {
  const deaf = async (...args) => { await fetchTo(gas)(...args); throw new TypeError('Failed to fetch'); };
  await sync(pc);
  await pc.append('card', { w: 'b', ok: true }, 40);
  await assert.rejects(sync(pc, deaf));
  assert.equal(stored().length, 2); // betik yazdı ama cevabı ulaşmadı
  await sync(pc);
  assert.equal(stored().length, 2);
});

test('long histories travel in parts of 500', async () => {
  for (let i = 0; i < 1100; i++) await pc.append('card', { w: `w${i}`, ok: true }, 100 + i);
  const sizes = [];
  const counting = (url, init) => { const b = JSON.parse(init.body); if (b.op === 'sync') sizes.push(b.events.length); return fetchTo(gas)(url, init); };
  assert.equal((await sync(pc, counting)).sent, 1101);
  assert.ok(sizes.every((n) => n <= 500));
  assert.equal(stored().length, 1101);
});

test('the plan is made from everything received and sent only when it changes', async () => {
  await sync(tel);
  const ops = [];
  const watching = (url, init) => { ops.push(JSON.parse(init.body)); return fetchTo(gas)(url, init); };
  await sync(pc, watching);
  assert.deepEqual(ops.at(-1), { op: 'plan', key: KEY, items: ['pc1-1', 'tel-1', 'tel-2'], app: APP });
  ops.length = 0;
  await sync(pc, watching);
  assert.deepEqual(ops.map((o) => o.op), ['sync']);
});

test('a new sheet gets the plan again', async () => {
  await sync(pc);
  gas.loseTable(); gas.kur();
  await sync(pc);
  assert.deepEqual(gas.openDb().plan(), { items: ['pc1-1'], app: APP });
});

test('failures carry a code the settings screen can explain', async () => {
  const code = (promise) => promise.then(() => 'sorun yok', (e) => e.code);
  assert.equal(await code(sync(pc, undefined, 'yanlış')), 'key');
  assert.equal(await code(sync(pc, failing(1))), 'offline');
  assert.equal(await code(sync(pc, async () => ({ ok: true, json: () => Promise.reject(new SyntaxError('<html>')) }))), 'address');
  gas = loadScript();
  assert.equal(await code(sync(pc)), 'setup');
});

test('the connection code is found inside the whole mail text', () => {
  assert.deepEqual(readCode(`Telefonda şunu yapıştırın:\n${makeCode(LINK)}\n`), LINK);
  assert.deepEqual(readCode(makeCode(LINK).replace(/(.{40})/g, '$1\n')), LINK); // mail programı satırı bölmüş
  assert.equal(readCode('abc'), null);
  assert.equal(readCode('ING1.bozuk'), null);
});

test('data goes only to a Google script address', async () => {
  const ok = ['https://script.google.com/macros/s/AKfy-cb_1/exec', 'https://script.google.com/a/macros/okul.edu.tr/s/AKfy/exec'];
  const bad = [
    'https://kotu.example/macros/s/AKfy/exec', 'https://script.google.com.kotu.example/macros/s/AKfy/exec',
    'https://script.google.com@kotu.example/macros/s/AKfy/exec', 'http://script.google.com/macros/s/AKfy/exec',
    'https://script.google.com:8443/macros/s/AKfy/exec', 'https://script.google.com/macros/s/AKfy/dev',
    'https://script.google.com/home/projects/1/edit', 'javascript:alert(1)', '', null, 5,
  ];
  assert.deepEqual([ok.map((u) => isScriptUrl(u)), bad.filter((u) => isScriptUrl(u))], [[true, true], []]);
  assert.equal(readCode(makeCode({ url: bad[0], key: KEY })), null);
  assert.equal(readCode(makeCode({ url: LINK.url, key: 7 })), null);
  let called = false;
  await assert.rejects(ping({ url: bad[0], key: KEY }, async () => { called = true; }), { code: 'address' });
  assert.equal(called, false);
});

test('a local test address is accepted only while the app itself runs locally', () => {
  assert.equal(isScriptUrl('http://localhost:5000/exec'), false);
  assert.equal(isScriptUrl('http://localhost:5000/exec', 'localhost'), true);
  assert.equal(isScriptUrl('http://kotu.example/exec', 'localhost'), false);
});

test('the address check works on iOS 16 too', () => { // URL.canParse iOS 17'de geldi
  const { canParse } = URL;
  delete URL.canParse;
  try {
    assert.deepEqual([LINK.url, 'adres değil', ''].map((url) => isScriptUrl(url)), [true, false, false]);
  } finally {
    URL.canParse = canParse;
  }
});

// --- Ne zaman eşitlenir

function watcher() {
  const win = new EventTarget();
  win.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  return win;
}
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };

test('it runs at the start, five seconds after work, when online again and when the app is left or reopened', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await pc.setMeta('link', LINK);
  const results = [];
  const win = watcher();
  const job = startSync({ store: pc, app: APP, plan, onResult: (r) => results.push(r), fetchFn: fetchTo(gas), win });
  await settle();
  assert.equal(results.length, 1);
  job.soon(); job.soon();
  t.mock.timers.tick(4999); await settle();
  assert.equal(results.length, 1);
  t.mock.timers.tick(1); await settle();
  assert.equal(results.length, 2);
  win.dispatchEvent(new Event('online')); await settle();
  assert.equal(results.length, 3);
  win.document.dispatchEvent(new Event('visibilitychange')); await settle();
  assert.equal(results.length, 4);
});

test('an unconnected device stays silent, a failure is reported and tried again', async () => {
  const results = [];
  const win = watcher();
  const job = startSync({ store: pc, app: APP, plan, onResult: (r) => results.push(r), fetchFn: failing(1), win });
  await job.now();
  assert.deepEqual(results, []);
  await pc.setMeta('link', LINK);
  await job.now();
  assert.equal(results[0].error, 'offline');
  await job.now();
  assert.deepEqual([results[1].error, results[1].sent], [null, 1]);
});

test('requests during a sync lead to one more sync, not to two at once', async () => {
  await sync(pc);
  await pc.setMeta('link', LINK);
  let active = 0, most = 0, runs = 0;
  const slow = async (url, init) => {
    active += 1; most = Math.max(most, active);
    if (JSON.parse(init.body).op === 'sync') runs += 1;
    await new Promise((r) => setImmediate(r));
    active -= 1;
    return fetchTo(gas)(url, init);
  };
  const job = startSync({ store: pc, app: APP, plan, onResult: () => {}, fetchFn: slow, win: watcher() });
  await Promise.all([job.now(), job.now(), job.now()]);
  assert.deepEqual([most, runs], [1, 2]);
});

test('the plan may need to read a file first', async () => {
  const pc = MemoryStore('pc1');
  await pc.append('card', { w: 'a', ok: true });
  await syncOnce({ store: pc, url: LINK.url, key: KEY, app: APP, plan: async (events) => events.map((e) => e.id), fetchFn: fetchTo(gas) });
  assert.deepEqual(gas.openDb().plan().items, ['pc1-1']);
});

test('a new key is 32 characters and never looks like the placeholder', () => {
  const keys = Array.from({ length: 200 }, newKey);
  assert.ok(keys.every((k) => /^[0-9a-f]{32}$/.test(k)));
  assert.equal(new Set(keys).size, 200);
});

test('a code with a key the app never makes is refused, because the key is later written into the copied script', () => {
  const code = (key) => makeCode({ url: LINK.url, key });
  assert.deepEqual(readCode(code(KEY)), LINK);
  for (const key of ["'; MailApp.sendEmail('x@y.test', 'a', 'b'); '", KEY.slice(1), `${KEY}0`, KEY.toUpperCase(), '$&'.repeat(16)]) assert.equal(readCode(code(key)), null, key);
});
