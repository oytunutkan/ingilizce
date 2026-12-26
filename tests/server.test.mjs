import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { KEY, loadScript } from './_gas.mjs';

let gas;
beforeEach(() => { gas = loadScript(); gas.kur(); gas.state.mails.length = 0; });

const E = (dev, n, type = 'card', data = { w: 'a', ok: true }) => ({ id: `${dev}-${n}`, dev, n, ts: 1000 * n, type, data });
const sync = (dev, since, events) => gas.post({ op: 'sync', key: KEY, dev, since, events });
const rows = () => gas.openDb().rows();

const ITEMS = [
  { id: 'cards@2027-01-12', label: 'Kartlar', short: '5 kart', mail: ['2027-01-12'] },
  { id: 'say@2027-01-12', label: 'Bunu İngilizce söyle', short: '2 cümle', mail: ['2027-01-12'] },
  { id: 'cards@2027-01-13', label: 'Kartlar', short: '5 kart', mail: ['2027-01-13'] },
  { id: 'basvuru:yokdil-2027-1', label: 'YÖKDİL başvurusu (son gün 20 Ocak)', short: null, mail: ['2027-01-12', '2027-01-18'] },
];

const OPEN = '\n\nBilgisayarda: https://ornek/\nTelefonda: ana ekrandaki İngilizce simgesinden açın.';

test('each event is stored once, devices receive only what others wrote', () => {
  const r = sync('pc1', 0, [E('pc1', 1), E('pc1', 2)]);
  assert.deepEqual([r.ok, r.have, r.next, r.events.length], [true, 2, 2, 0]);
  sync('pc1', 0, [E('pc1', 1), E('pc1', 2)]); // yanıt kaybolmuş, yeniden gönderilmiş
  assert.equal(rows().length, 2);
  assert.deepEqual(sync('tel', 0, []).events, [E('pc1', 1), E('pc1', 2)]);
});

test('a device asks only for what came after its last visit', () => {
  sync('pc1', 0, [E('pc1', 1)]);
  const { next } = sync('tel', 0, [E('tel', 1)]);
  assert.equal(next, 2);
  sync('pc1', 0, [E('pc1', 2)]);
  const r = sync('tel', next, []);
  assert.deepEqual([r.events.map((e) => e.id), r.next, r.have], [['pc1-2'], 3, 1]);
});

const sheet = () => gas.state.files.values().next().value.getSheetByName('olaylar');

test('rows emptied or overwritten by hand in the sheet are passed over', () => {
  sync('pc1', 0, [E('pc1', 1), E('pc1', 2), E('pc1', 3), E('pc1', 4)]);
  sheet().getRange(2, 1).setValue('');
  sheet().getRange(3, 1).setValue('7');
  const r = sync('tel', 0, [E('tel', 1)]);
  assert.deepEqual([r.events.map((e) => e && e.id), r.next, r.have], [['pc1-1', 'pc1-4'], 5, 1]);
  assert.deepEqual(sync('pc1', 4, []).events.map((e) => e.id), ['tel-1'], 'sıra kaymaz');
});

test('after rows were deleted a device reads the whole sheet again', () => {
  const { next } = sync('pc1', 0, [E('pc1', 1), E('pc1', 2), E('pc1', 3)]);
  sheet().getRange(3, 1).setValue('');
  const r = sync('tel', next, []);
  assert.deepEqual([r.events.map((e) => e.id), r.next], [['pc1-1', 'pc1-2'], 2]);
});

test('a record too long for a cell stays on its device and stops nothing', () => {
  const long = E('pc1', 1, 'unlock', { occ: 'iys@2027-01-10', text: 'x'.repeat(50_000) });
  const r = sync('pc1', 0, [long, E('pc1', 2)]);
  assert.deepEqual([r.ok, r.have, rows().map((e) => e.id)], [true, 2, ['pc1-2']]);
});

test('the same event twice in one request is stored once', () => {
  sync('pc1', 0, [E('pc1', 1), E('pc1', 1)]);
  assert.equal(rows().length, 1);
});

test('more events than the new sheet has rows', () => {
  for (let k = 0; k < 3; k++) sync('pc1', 0, Array.from({ length: 500 }, (_, i) => E('pc1', k * 500 + i + 1)));
  assert.equal(rows().length, 1500);
});

test('text from a record never becomes a formula in the sheet', () => {
  const task = (n, occ) => E('pc1', n, 'task', { task: 'cards', occ, kind: 'full' });
  sync('pc1', 0, [task(1, '=IMPORTXML("https://ornek.com")'), task(2, '+1'), task(3, 'cards@2027-01-12')]);
  assert.equal(rows().length, 3);
  assert.deepEqual([...gas.openDb().done()], ['cards@2027-01-12']);
});

test('a wrong key gets nothing and stores nothing', () => {
  assert.deepEqual(gas.post({ op: 'sync', key: 'x', dev: 'pc1', since: 0, events: [E('pc1', 1)] }), { ok: false, error: 'key' });
  assert.deepEqual(gas.post({ op: 'ping' }), { ok: false, error: 'key' });
  gas.state.lockFree = false;
  assert.deepEqual(gas.post({ op: 'plan', key: 'x' }), { ok: false, error: 'key' }, 'sıraya da girmez');
  assert.equal(rows().length, 0);
});

test('answers are JSON, bad requests and a busy lock are named', () => {
  const out = gas.doPost({ postData: { contents: '{bozuk' } });
  assert.deepEqual([out.type, JSON.parse(out.text)], ['application/json', { ok: false, error: 'bad' }]);
  assert.deepEqual(gas.post({ op: 'yok', key: KEY }), { ok: false, error: 'bad' });
  gas.state.lockFree = false;
  assert.deepEqual(sync('pc1', 0, [E('pc1', 1)]), { ok: false, error: 'busy' });
});

test('writes reach the sheet before the lock is released', () => {
  const { flushed, released } = gas.state;
  sync('pc1', 0, [E('pc1', 1)]);
  assert.deepEqual([gas.state.flushed - flushed, gas.state.released - released], [1, 1]);
});

test('ping works before kur(), everything else says what is missing', () => {
  gas = loadScript();
  assert.deepEqual(gas.post({ op: 'ping', key: KEY }), { ok: true, at: gas.state.now });
  assert.deepEqual(sync('pc1', 0, []), { ok: false, error: 'setup' });
});

test("the 20:00 mail lists only open tasks, an application comes first", () => {
  const m = gas.pendingMail(ITEMS, new Set(['say@2027-01-12']), '2027-01-12', 'https://ornek/');
  assert.equal(m.subject, "YÖKDİL başvurusu (son gün 20 Ocak), 21.00'e kadar 1 görev");
  assert.equal(m.body, 'YÖKDİL başvurusu (son gün 20 Ocak)\nKartlar (kısa sürüm: 5 kart)' + OPEN);
  assert.equal(gas.pendingMail(ITEMS, new Set(['cards@2027-01-13']), '2027-01-13', 'https://ornek/'), null);
});

test('a mail with only an application note says so in its subject', () => {
  const m = gas.pendingMail(ITEMS, new Set(), '2027-01-18', 'https://ornek/');
  assert.deepEqual(m, { subject: 'YÖKDİL başvurusu (son gün 20 Ocak)', body: 'YÖKDİL başvurusu (son gün 20 Ocak)' + OPEN });
});

test('the last planned mail says that no other will come', () => {
  const m = gas.pendingMail(ITEMS, new Set(), '2027-01-13', 'https://ornek/');
  assert.equal(m.subject, "İngilizce: 21.00'e kadar 1 görev");
  assert.equal(m.body, 'Kartlar (kısa sürüm: 5 kart)\n\nBu son görev hatırlatması. Uygulamayı açınca yenileri gelir.' + OPEN);
});

test('sendReminders follows the plan and what either device finished', () => {
  gas.post({ op: 'plan', key: KEY, items: ITEMS, app: 'https://ornek/' });
  sync('tel', 0, [E('tel', 1, 'task', { task: 'cards', occ: 'cards@2027-01-12', kind: 'short', minutes: 3, voice: 0 })]);
  sync('pc1', 0, [
    E('pc1', 1, 'task', { task: 'say', occ: 'say@2027-01-12', kind: 'extra', minutes: 3, voice: 0 }), // fazladan çalışma görevi bitirmez
    E('pc1', 2, 'applied', { exam: 'yokdil-2027-1' }),
  ]);
  gas.sendReminders();
  assert.deepEqual(gas.state.mails, [{
    to: 'ben@ornek.test', subject: "İngilizce: 21.00'e kadar 1 görev", body: 'Bunu İngilizce söyle (kısa sürüm: 2 cümle)' + OPEN,
  }]);
});

test('an application taken back is reminded again', () => {
  gas.post({ op: 'plan', key: KEY, items: ITEMS.slice(3), app: 'https://ornek/' });
  sync('pc1', 0, [E('pc1', 1, 'applied', { exam: 'yokdil-2027-1' })]);
  gas.sendReminders();
  assert.equal(gas.state.mails.length, 0);
  sync('pc1', 0, [E('pc1', 2, 'applied', { exam: 'yokdil-2027-1', undo: true })]);
  gas.sendReminders();
  assert.deepEqual(gas.state.mails.map((m) => m.subject), ['YÖKDİL başvurusu (son gün 20 Ocak)']);
  sync('pc1', 0, [E('pc1', 3, 'applied', { exam: 'yokdil-2027-1' })]);
  gas.sendReminders();
  assert.equal(gas.state.mails.length, 1);
});

test('no mail when everything is done or no plan came yet', () => {
  gas.sendReminders();
  gas.post({ op: 'plan', key: KEY, items: ITEMS.slice(0, 1), app: 'https://ornek/' });
  sync('tel', 0, [E('tel', 1, 'task', { task: 'cards', occ: 'cards@2027-01-12', kind: 'full', minutes: 9, voice: 0 })]);
  gas.sendReminders();
  assert.deepEqual(gas.state.mails, []);
});

test('the mail day is the day in Turkey', () => {
  gas = loadScript({ now: Date.parse('2027-01-12T21:30:00Z') }); // İstanbul'da 13 Ocak 00.30
  gas.kur();
  gas.state.mails.length = 0;
  gas.post({ op: 'plan', key: KEY, items: ITEMS, app: 'https://ornek/' });
  gas.sendReminders();
  assert.match(gas.state.mails[0].body, /^Kartlar \(kısa sürüm: 5 kart\)\n\nBu son/);
});

test('the connection code goes to the owner by mail', () => {
  assert.deepEqual(gas.post({ op: 'mailcode', key: KEY, code: 'ING1.abc' }), { ok: true });
  const [mail] = gas.state.mails;
  assert.equal(mail.to, 'ben@ornek.test');
  assert.match(mail.body, /\nING1\.abc\n/);
});

test('kur() can run twice, leaves one trigger and keeps the data', () => {
  sync('pc1', 0, [E('pc1', 1)]);
  gas.kur();
  assert.deepEqual(gas.state.triggers, [{ fn: 'sendReminders', hour: 20, minute: 0, days: 1, zone: 'Europe/Istanbul' }]);
  assert.equal(rows().length, 1);
  assert.equal(gas.state.mails[0].subject, 'İngilizce: kurulum tamam');
});

test('kur() makes a new table when the old one was deleted', () => {
  const before = sync('pc1', 0, [E('pc1', 1)]).base;
  gas.loseTable();
  gas.kur();
  const after = sync('pc1', 1, []);
  assert.notEqual(after.base, before);
  assert.equal(after.have, 0);
});

test('kur() refuses the public placeholder key', () => {
  gas = loadScript({ key: '__KEY__' });
  assert.throws(() => gas.kur(), /Anahtar/);
  assert.equal(gas.state.triggers.length, 0);
});

test('opening the address in a browser confirms the setup without data', () => {
  sync('pc1', 0, [E('pc1', 1)]);
  assert.equal(gas.doGet().text, 'Kurulum çalışıyor. Bu adresi uygulamaya yapıştırın ve kimseyle paylaşmayın.');
});

test('the script keeps to syntax that the Google editor accepts', async () => {
  const code = await readFile(new URL('../server/Code.gs', import.meta.url), 'utf8');
  assert.deepEqual(code.match(/\?\.|\?\?|\.at\(|\bimport\b|\bexport\b|\bawait\b/g), null);
});

const ask = (more) => gas.post({ op: 'ai', key: KEY, model: 'gemini-x', body: { contents: [] }, ...more });
const giveKey = (value) => gas.post({ op: 'aikey', key: KEY, value });

test('the Gemini key stays in the script and travels in a header, never in the address', () => {
  assert.deepEqual([ask(), sync('pc1', 0, []).ai], [{ ok: false, error: 'ai-none' }, false]);
  assert.deepEqual(giveKey('gizli-anahtar'), { ok: true });
  gas.reply(200, { candidates: [] });
  assert.deepEqual(ask(), { ok: true, status: 200, body: '{"candidates":[]}' });
  const [{ url, options }] = gas.state.fetched;
  assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent');
  assert.deepEqual([options.method, options.contentType, options.headers, options.payload], ['post', 'application/json', { 'x-goog-api-key': 'gizli-anahtar' }, '{"contents":[]}']);
  const synced = sync('pc1', 0, []);
  assert.equal(synced.ai, true);
  assert.ok(!JSON.stringify(synced).includes('gizli'));
});

test('a refusal of Google reaches the app as it is', () => {
  giveKey('k');
  gas.reply(429, { error: { status: 'RESOURCE_EXHAUSTED' } });
  assert.deepEqual(ask(), { ok: true, status: 429, body: '{"error":{"status":"RESOURCE_EXHAUSTED"}}' });
});

test('when Google cannot reach Gemini the script itself is not old', () => {
  giveKey('k');
  gas.reply(() => { throw new Error('Address unavailable: https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent'); });
  assert.deepEqual(ask(), { ok: false, error: 'ai' });
  assert.equal(gas.state.errors.length, 1); // nedeni betiğin kayıtlarında durur
});

test('a script that was never allowed to reach Gemini has to be set up again', () => {
  giveKey('k');
  gas.reply(() => { throw new Error('You do not have permission to call UrlFetchApp.fetch. Required permissions: https://www.googleapis.com/auth/script.external_request'); });
  assert.deepEqual(ask(), { ok: false, error: 'bad' });
});

test('a removed Gemini key is forgotten', () => {
  giveKey('k');
  assert.deepEqual(giveKey(null), { ok: true });
  assert.deepEqual([ask().error, sync('pc1', 0, []).ai], ['ai-none', false]);
});

test('the Gemini key goes to no other address', () => {
  giveKey('k');
  for (const model of ['../../other', 'x?key=', 'https://kotu.example/x', '']) assert.deepEqual(ask({ model }), { ok: false, error: 'bad' }, model);
  assert.deepEqual(ask({ key: 'x' }), { ok: false, error: 'key' });
  assert.deepEqual(gas.state.fetched, []);
});

test('Gemini is asked without waiting for the sheet', () => {
  giveKey('k');
  gas.reply(200, {});
  gas.state.lockFree = false;
  assert.equal(ask().ok, true);
  assert.equal(giveKey(null).ok, true);
});
