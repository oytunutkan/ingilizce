import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { KEY, loadScript, serveScript } from '../_gas.mjs';
import { ev } from '../_helpers.mjs';
import { openApp, button, link, expectText, expectNoText, eventsOf, settled, STARTED, DUE } from './_app.mjs';

const DAY = '2027-01-12';
const pcWith = (events) => openApp({ device: 'pc', at: `${DAY}T10:00`, events });
const phone = () => openApp({ device: 'phone', at: `${DAY}T10:00`, events: [] });

/** Bilgisayarda kurulumu yapar. Dönen betik, uygulamanın kopyaladığı kodun kendisidir. */
async function setUp(t, p) {
  await link(p, 'Ayarlar').click();
  await button(p, 'Eşitlemeyi kur').click();
  await button(p, 'Kodu kopyala').click();
  await expectText(p, 'Kopyalandı');
  const script = loadScript({ code: await p.evaluate(() => window.copied.at(-1)) });
  script.kur();
  const { url, close } = await serveScript(script);
  t.after(() => close().catch(() => {}));
  await p.getByLabel('Web uygulaması adresi').fill(` ${url} `);
  await button(p, 'Bağla').click();
  await expectText(p, 'Son eşitleme: bugün 10.0');
  return { ...script, url, close };
}

/** Telefona mailin bütün metni yapıştırılır, yalnızca kod değil. */
async function join(p, script) {
  await p.getByLabel('Bağlantı kodu').fill(script.state.mails.at(-1).body);
  await button(p, 'Bağla').click();
  await expectText(p, 'Son eşitleme: bugün 10.0');
}

async function answerOne(p, w) {
  await link(p, 'Bugün').click();
  await button(p, 'Kartlar').click();
  await p.getByRole('heading', { name: w }).waitFor();
  await button(p, 'Göster').click();
  await button(p, 'Bildim').click();
  await settled(p);
}
/** Öbür cihazın Google tarafına yazdığı olay. */
async function fromPhone(p, script, type, data) {
  const { key } = await p.evaluate(() => window.app.store.meta('link'));
  assert.ok(script.post({ op: 'sync', key, dev: 'tel', since: 0, events: [ev(type, data, DAY, '10:01', 'tel')] }).ok);
}
/** Uygulamaya dönüldü: bir kez eşitlenir. */
const comeBack = (p) => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
async function until(ready) {
  for (let i = 0; i < 100 && !ready(); i++) await new Promise((resolve) => { setTimeout(resolve, 50); });
  assert.ok(ready());
}
const cardIds = async (p) => (await eventsOf(p, 'card')).map((e) => e.id);

test('the computer sets up Google with the code it copied, and the key survives a restart', async (t) => {
  const p = await pcWith(STARTED);
  await link(p, 'Ayarlar').click();
  await button(p, 'Eşitlemeyi kur').click();
  const copied = async () => {
    await button(p, 'Kodu kopyala').click();
    await expectText(p, 'Kopyalandı');
    return p.evaluate(() => window.copied.at(-1));
  };
  const code = await copied();
  assert.match(code, /^const KEY = "[0-9a-f]{32}";$/m);
  await p.reload();
  assert.equal(await copied(), code);
  const script = await setUp(t, await pcWith(STARTED));
  assert.equal(script.state.mails[0].subject, 'İngilizce: kurulum tamam');
  assert.equal(script.openDb().rows().length, STARTED.length);
  assert.deepEqual(p.errors, []);
});

test('the phone connects with the mailed code and shows the card answered on the computer', async (t) => {
  const [pc, tel] = await Promise.all([pcWith([...STARTED, ...DUE('abandon', DAY)]), phone()]);
  const script = await setUp(t, pc);
  await button(pc, 'Telefonu bağla').click();
  await expectText(pc, 'Kod mail adresinize gönderildi');
  await answerOne(pc, 'abandon');
  await pc.clock.fastForward('00:06'); // işten beş saniye sonra kendiliğinden gider
  await link(tel, 'İki cihazı bağla').click(); // sınav bilgisayarda yapılmıştı
  await join(tel, script);
  assert.deepEqual(await cardIds(tel), await cardIds(pc));
  await link(tel, 'Bugün').click();
  await button(tel, 'Kartlar').waitFor();
});

test('work done on the phone appears on the open computer', async (t) => {
  const [pc, tel] = await Promise.all([pcWith([...STARTED, ...DUE('abandon', DAY)]), phone()]);
  const script = await setUp(t, pc);
  await button(pc, 'Telefonu bağla').click();
  await expectText(pc, 'Kod mail adresinize gönderildi');
  await link(pc, 'Bugün').click();
  await expectText(pc, '1 tekrar, 10 yeni kelime');
  await link(tel, 'Ayarlar').click();
  await join(tel, script);
  await answerOne(tel, 'abandon');
  await tel.clock.fastForward('00:06');
  await until(() => script.openDb().rows().some((e) => e.type === 'card' && e.data.ok));
  await comeBack(pc);
  await pc.getByText(/^10 yeni kelime/).waitFor();
});

test('the exercise list follows the other device too', async (t) => {
  const p = await pcWith(STARTED);
  const script = await setUp(t, p);
  await link(p, 'Çalış').click();
  await p.getByText('Bugünün görevi').nth(1).waitFor();
  await fromPhone(p, script, 'task', { task: 'cards', occ: `cards@${DAY}`, kind: 'full', minutes: 9, voice: 0 });
  await comeBack(p);
  await expectText(p, 'Fazladan çalışma olarak sayılır');
});

test('a new device that is already connected is not asked to connect', async (t) => {
  const p = await pcWith([]);
  await setUp(t, p);
  await link(p, 'Bugün').click();
  await button(p, 'Önce kelime sınavı').waitFor();
  assert.equal(await link(p, 'İki cihazı bağla').count(), 0);
});

test('a missed task finished on the other device opens the lock, but never while something is being typed', async (t) => {
  const p = await openApp({ device: 'pc', at: '2027-01-11T10:00', events: [...STARTED, ev('task', { task: 'iys', occ: 'iys@2027-01-10', kind: 'full', minutes: 30, voice: 0 }, '2027-01-08')], first: '2027-01-01' });
  const script = await setUp(t, p);
  await link(p, 'Bugün').click();
  await expectText(p, 'Önce bu: YÖKDİL denemesi');
  await button(p, 'Bugün yapamam').click();
  await p.getByRole('textbox').fill('I am on a bus now.');
  await fromPhone(p, script, 'task', { task: 'yokdil', occ: 'yokdil@2027-01-10', kind: 'short', minutes: 9, voice: 0 });
  await comeBack(p);
  await p.waitForFunction(() => window.app.log.done.has('yokdil@2027-01-10'));
  assert.equal(await p.getByRole('textbox').inputValue(), 'I am on a bus now.');
  await button(p, 'Vazgeç').click();
  await button(p, 'Kartlar').waitFor();
});

test('an open lock screen gives way when the missed task arrives', async (t) => {
  const p = await openApp({ device: 'pc', at: '2027-01-11T10:00', events: [...STARTED, ev('task', { task: 'iys', occ: 'iys@2027-01-10', kind: 'full', minutes: 30, voice: 0 }, '2027-01-08')], first: '2027-01-01' });
  const script = await setUp(t, p);
  await link(p, 'Bugün').click();
  await expectText(p, 'Önce bu: YÖKDİL denemesi');
  await fromPhone(p, script, 'task', { task: 'yokdil', occ: 'yokdil@2027-01-10', kind: 'short', minutes: 9, voice: 0 });
  await comeBack(p);
  await button(p, 'Kartlar').waitFor();
});

test('the evening mail lists what is left and links to the app', async (t) => {
  const p = await pcWith(STARTED);
  const script = await setUp(t, p);
  await p.waitForFunction(() => window.app.synced);
  script.sendReminders();
  const { subject, body } = script.state.mails.at(-1);
  assert.equal(subject, "YÖKDİL başvurusu (son gün 20 Ocak), 21.00'e kadar 2 görev");
  assert.match(body, /^Kartlar \(kısa sürüm: 5 kart\)$/m);
  assert.ok(body.split('\n').includes(`Bilgisayarda: ${new URL('./', p.url()).href}`));
  assert.doesNotMatch(body, /son görev hatırlatması/);
});

test('a wrong address, a closed deployment and a foreign key each say what to do', async (t) => {
  const page = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html', 'access-control-allow-origin': '*' }); res.end('<html>Oturum açın</html>'); });
  await new Promise((resolve) => { page.listen(0, '127.0.0.1', resolve); });
  const other = loadScript();
  other.kur();
  const { url, close } = await serveScript(other);
  t.after(() => { page.closeAllConnections(); page.close(); return close(); });

  const p = await pcWith(STARTED);
  await link(p, 'Ayarlar').click();
  await button(p, 'Eşitlemeyi kur').click();
  const attempt = async (address, text) => {
    await p.getByLabel('Web uygulaması adresi').fill(address);
    await button(p, 'Bağla').click();
    await p.getByRole('alert').getByText(text).waitFor();
  };
  await attempt('https://script.google.com/home/projects/abc/edit', '/exec ile biten');
  await attempt(`http://localhost:${page.address().port}/exec`, /Birkaç dakika sonra yeniden deneyin.*"Herkes"/);
  await attempt(url, 'Kodu yeniden kopyalayıp');
  await p.reload();
  await link(p, 'Ayarlar').click();
  await button(p, 'Eşitlemeyi kur').waitFor(); // başarısız deneme bağlantı sayılmaz
});

test('a connected phone takes a new code after Google was set up again', async (t) => {
  const p = await openApp({ device: 'phone', at: `${DAY}T10:00`, events: STARTED });
  const setups = await Promise.all([1, 2].map(async (table) => {
    const script = loadScript();
    script.kur();
    if (table === 2) { script.loseTable(); script.kur(); } // gerçekte iki tablonun adı hiç aynı olmaz
    const { url, close } = await serveScript(script);
    t.after(() => close());
    return { script, url, code: await p.evaluate(async (link) => (await import('/js/io/sync.js')).makeCode(link), { url, key: KEY }) };
  }));
  await link(p, 'Ayarlar').click();
  await p.getByLabel('Bağlantı kodu').fill(setups[0].code);
  await button(p, 'Bağla').click();
  await expectText(p, 'Son eşitleme: bugün 10.0');
  assert.equal(await p.getByLabel('Bağlantı kodu').isVisible(), false);
  await p.getByText('Yeni bağlantı kodu gir').click();
  await p.getByLabel('Bağlantı kodu').fill(setups[1].code);
  await button(p, 'Bağla').click();
  await p.getByLabel('Bağlantı kodu').waitFor({ state: 'hidden' });
  assert.equal((await p.evaluate(() => window.app.store.meta('link'))).url, setups[1].url);
  assert.equal(setups[1].script.openDb().rows().length, STARTED.length, 'geçmişin tamamı yeni tabloya gider');
});

test('a text without a code is refused on the phone', async () => {
  const p = await phone();
  await link(p, 'Ayarlar').click();
  await p.getByLabel('Bağlantı kodu').fill('Bu maili telefonda açın');
  await button(p, 'Bağla').click();
  await p.getByRole('alert').getByText('Bu metinde bağlantı kodu yok').waitFor();
});

test('without internet the last success stays visible and work is sent later', async (t) => {
  const p = await pcWith([...STARTED, ...DUE('abandon', DAY)]);
  const script = await setUp(t, p);
  await p.context().setOffline(true);
  await p.clock.fastForward('03:00:00');
  await button(p, 'Şimdi eşitle').click();
  await expectText(p, 'İnternet yok');
  await expectText(p, 'Son eşitleme: bugün 10.0');
  await p.context().setOffline(false);
  await expectText(p, 'Son eşitleme: bugün 13.0');
  await expectNoText(p, 'İnternet yok');
  assert.equal(script.state.errors.length, 0);
});

test('the time of the last sync is remembered when the app opens without Google', async (t) => {
  const p = await pcWith(STARTED);
  const script = await setUp(t, p);
  await script.close();
  await p.reload();
  await link(p, 'Ayarlar').click();
  await expectText(p, 'İnternet yok');
  await expectText(p, 'Son eşitleme: bugün 10.0');
});

test('when the clipboard is closed the code can be copied by hand', async () => {
  const p = await pcWith(STARTED);
  await p.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('izin yok')); });
  await link(p, 'Ayarlar').click();
  await button(p, 'Eşitlemeyi kur').click();
  await button(p, 'Kodu kopyala').click();
  await p.getByLabel('Elle kopyalayın').waitFor();
  assert.match(await p.getByLabel('Elle kopyalayın').inputValue(), /function kur\(\)/);
});
