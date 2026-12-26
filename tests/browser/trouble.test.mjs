// Cihazın deposu çalışmadığında kullanıcı bunu o anda görür ve cevabı yanlış yere yazılmaz.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadScript, serveScript } from '../_gas.mjs';
import { openApp, breakStore, button, link, expectText, expectNoText, eventsOf, settled, STARTED, DUE } from './_app.mjs';

const [FIRST] = JSON.parse(await readFile('content/level/vocab-full.json', 'utf8'));
const DAY = '2027-01-05';

test('a card that could not be saved stays on the screen and is said so', async () => {
  const p = await openApp({ device: 'phone', at: `${DAY}T10:00`, events: [...STARTED, ...DUE('abandon'), ...DUE('blame')] });
  await button(p, 'Kartlar').click();
  await button(p, 'Göster').click();
  await breakStore(p);
  await button(p, 'Bildim').click();
  await p.getByRole('alert').getByText('Kaydedilemedi').waitFor();
  await settled(p);
  assert.equal(await p.getByRole('heading', { name: 'abandon' }).isVisible(), true, 'kart yerinde');
  await breakStore(p, false);
  await button(p, 'Bildim').click();
  await p.getByRole('heading', { name: 'blame' }).waitFor();
  await expectNoText(p, 'Kaydedilemedi');
  assert.deepEqual((await eventsOf(p, 'card')).filter((e) => e.data.ok !== undefined).map((e) => e.data), [{ w: 'abandon', ok: true }]);
});

test('a finished task is written on the second try, with its minutes', async () => {
  const p = await openApp({ device: 'phone', at: `${DAY}T20:05`, events: STARTED });
  await button(p, 'Bunu İngilizce söyle').click();
  for (let i = 0; i < 2; i++) {
    await button(p, 'Sesli söyledim').waitFor();
    await p.clock.fastForward('00:15');
    await button(p, 'Sesli söyledim').click();
    await button(p, 'Aynı').click();
    await settled(p);
  }
  await breakStore(p);
  await button(p, 'Kısa sürümü bitir').click();
  await p.getByRole('alert').getByText('Kaydedilemedi').waitFor();
  await breakStore(p, false);
  await button(p, 'Kısa sürümü bitir').click();
  await p.locator('[data-task=say][lang=en]').waitFor();
  const [{ data }] = await eventsOf(p, 'task');
  assert.deepEqual([data.occ, data.kind, data.minutes], [`say@${DAY}`, 'short', 0.5]);
});

test('a test goes on when its place could not be kept', async () => {
  const p = await openApp({ at: '2027-01-04T10:00', route: 'sinav/kelime' });
  await breakStore(p);
  await button(p, FIRST.options[FIRST.answer]).click();
  await p.clock.fastForward(200);
  await p.getByRole('alert').getByText('Kaydedilemedi').waitFor();
  await expectText(p, 'Soru 2 / 48');
  await breakStore(p, false);
  await button(p, 'Bilmiyorum').click();
  await p.clock.fastForward(200);
  await expectText(p, 'Soru 3 / 48');
  await expectNoText(p, 'Kaydedilemedi');
  assert.deepEqual((await p.evaluate(() => window.app.store.meta('vocab-test'))).answers.map((a) => a.result), ['right', 'unknown']);
});

test('a screen that cannot read the records does not blame the internet', async () => {
  const p = await openApp({ events: STARTED });
  await breakStore(p);
  await link(p, 'Ayarlar').click();
  await expectText(p, 'Bu ekran açılamadı');
  await expectText(p, 'Bu cihazdaki kayıtlara ulaşılamadı');
  await expectNoText(p, 'İnternete bağlıyken');
  await breakStore(p, false);
  await button(p, 'Yeniden dene').click();
  await p.getByRole('heading', { name: 'Ayarlar', level: 1 }).waitFor();
});

test('an app that cannot open its records says so instead of staying empty', async () => {
  const p = await openApp({ events: STARTED });
  await p.addInitScript(() => {
    if (!sessionStorage.bozuk) return;
    IDBFactory.prototype.open = () => { throw new DOMException('Internal error', 'UnknownError'); };
  });
  await p.evaluate(() => { sessionStorage.bozuk = '1'; });
  await p.reload();
  await expectText(p, 'Uygulama açılamadı');
  await expectText(p, 'Bu cihazdaki kayıtlara ulaşılamadı');
  assert.equal(await link(p, 'Bugün').isVisible(), false);
  await p.evaluate(() => { delete sessionStorage.bozuk; });
  await button(p, 'Yeniden dene').click();
  await button(p, 'Kartlar').waitFor();
});

test('a sync that stopped on this device is not blamed on Google', async (t) => {
  const p = await openApp({ at: '2027-01-12T10:00', events: STARTED });
  const script = loadScript();
  script.kur();
  const { url, close } = await serveScript(script);
  t.after(() => close());
  await p.evaluate((link) => window.app.store.setMeta('link', link), { url, key: '0123456789abcdef'.repeat(2) });
  await link(p, 'Ayarlar').click();
  await button(p, 'Şimdi eşitle').click();
  await expectText(p, 'Son eşitleme: bugün 10.0');
  await breakStore(p);
  await button(p, 'Şimdi eşitle').click();
  await p.getByRole('status').getByText('Bu cihazdaki kayıtlara ulaşılamadı').waitFor();
  await expectText(p, 'Son eşitleme: bugün 10.0');
  await breakStore(p, false);
  await button(p, 'Şimdi eşitle').click();
  await p.getByText('Bu cihazdaki kayıtlara ulaşılamadı').waitFor({ state: 'detached' });
});

test('the warning goes with the next thing that is saved', async () => {
  const p = await openApp({ device: 'phone', events: STARTED, route: 'yakala' });
  await p.getByLabel('Türkçe', { exact: true }).fill('Otobüsü kaçırdım.');
  await breakStore(p);
  await button(p, 'Kaydet').click();
  await p.getByRole('alert').getByText('Kaydedilemedi').waitFor();
  await breakStore(p, false);
  await button(p, 'Kaydet').click(); // yazılan kutuda duruyor
  await expectText(p, 'Kaydedildi, çevrilmeyi bekliyor.');
  await expectNoText(p, 'Kaydedilemedi');
  assert.deepEqual((await eventsOf(p, 'capture')).map((e) => e.data), [{ tr: 'Otobüsü kaçırdım.' }]);
});

test('any other failure is not silent either', async () => {
  const p = await openApp({ events: STARTED });
  const failures = {
    Çalış: () => { Promise.reject(new TypeError('Failed to fetch')); },
    Bugün: () => { Object.assign(document.createElement('button'), { onclick() { throw new TypeError('x is null'); } }).click(); },
  };
  for (const [next, fail] of Object.entries(failures)) {
    await p.evaluate(fail);
    await p.getByRole('alert').getByText('Son işlem yarıda kaldı').waitFor();
    await link(p, next).click();
    await p.getByText('Son işlem yarıda kaldı').waitFor({ state: 'hidden' });
  }
});
