import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { openApp, openShell, readySounds, soundsArrived, button, link, expectText, STARTED } from './_app.mjs';

const TABS = ['Bugün', 'Çalış', 'Yakala', 'Gelişim', 'Ayarlar'];
const TEST = 'content/audio/level/test.mp3';
const listen = (name) => `content/audio/listen/${name}.mp3`;
const SOUNDS = Object.fromEntries(['k1', 'k2', 'k3'].map((name) => [listen(name), Buffer.alloc(4000, 5)]));
const ask = (page, ...names) => page.evaluate(async (names) => { (await import('./js/io/sounds.js')).fetchSounds(names); }, names);
/** Yeni sürümü yayımlar ve "Yenile"ye basar. @param {string} mark sürümü tanıtan işaret */
async function update({ page, dir, release }, mark) {
  const file = path.join(dir, 'index.html');
  await writeFile(file, (await readFile(file, 'utf8')).replace('<html', `<html data-deneme="${mark}"`));
  await release();
  await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
  await button(page, 'Yenile').click();
  await page.waitForFunction((mark) => document.documentElement.dataset.deneme === mark, mark);
}

test('opens without internet after the first visit', async () => {
  const { page } = await openShell();
  await page.context().setOffline(true);
  await page.reload();
  await button(page, 'Telefon').click();
  for (const name of TABS) await link(page, name).waitFor({ timeout: 5000 });
  assert.deepEqual(page.errors, []);
});

test('cached audio answers a Range request with 206', async () => { // iPhone sesi yalnızca böyle çalar
  const { page } = await openShell();
  await soundsArrived(page);
  await page.context().setOffline(true);
  const answer = await page.evaluate(async () => {
    const r = await fetch('content/audio/level/test.mp3', { headers: { Range: 'bytes=0-99' } });
    return [r.status, r.headers.get('content-range'), (await r.arrayBuffer()).byteLength];
  });
  assert.deepEqual(answer, [206, 'bytes 0-99/5000', 100]);
  assert.equal(await page.evaluate(async () => (await fetch('content/audio/level/test.mp3', { headers: { Range: 'bytes=9000-' } })).status), 416);
  assert.equal(await page.evaluate(async () => (await (await fetch('content/audio/level/test.mp3')).arrayBuffer()).byteLength), 5000);
});

test('the sounds of the level test arrive by themselves, the others when asked for', async () => {
  const { page } = await openShell(SOUNDS);
  await soundsArrived(page);
  assert.deepEqual(await readySounds(page), [TEST]);
  await ask(page, listen('k2'), listen('yok'), listen('k3'));
  await soundsArrived(page, [listen('k3')]);
  assert.deepEqual(await readySounds(page), [TEST, listen('k2'), listen('k3')]);
});

test('the worker tells the version and the sounds on iOS 16 too', async () => { // Response.json iOS 17'de geldi
  const { page } = await openShell({ 'sw.js': `${await readFile('sw.js', 'utf8')}\ndelete Response.json;\n` });
  await soundsArrived(page);
  assert.deepEqual(await readySounds(page), [TEST]);
});

test('a new version keeps the sounds that did not change', async () => {
  const shell = await openShell(SOUNDS);
  const { page, dir } = shell;
  await button(page, 'Telefon').click();
  await ask(page, listen('k1'), listen('k2'));
  await soundsArrived(page, [listen('k2')]);
  await writeFile(path.join(dir, listen('k2')), Buffer.alloc(3000, 6));
  await update(shell, 'yeni');
  assert.deepEqual(await readySounds(page), [TEST, listen('k1')]);
  await page.context().setOffline(true);
  assert.equal(await page.evaluate(async (name) => (await (await fetch(name)).arrayBuffer()).byteLength, listen('k1')), 4000);
});

test('a new version waits for the person, then replaces the old one', async () => {
  const { page, dir, release } = await openShell();
  await button(page, 'Bilgisayar').click();
  const file = path.join(dir, 'index.html');
  await writeFile(file, (await readFile(file, 'utf8')).replace('<html', '<html data-deneme="yeni"'));
  await release();
  await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
  await expectText(page, 'Yeni sürüm hazır');
  await page.reload();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.deneme), undefined); // kendiliğinden geçmez
  await expectText(page, 'Yeni sürüm hazır');
  await button(page, 'Yenile').click();
  await page.waitForFunction(() => document.documentElement.dataset.deneme === 'yeni');
  await link(page, 'Bugün').waitFor();
});

test('the first launch asks which device this is, once', async () => {
  const page = await openApp({ device: null });
  await expectText(page, 'Bu cihaz hangisi?');
  await button(page, 'Bilgisayar').click();
  await link(page, 'Bugün').waitFor();
  await page.reload();
  await page.waitForFunction(() => window.app?.ready);
  assert.equal(await page.evaluate(() => window.app.device), 'pc');
  assert.equal(await page.getByText('Bu cihaz hangisi?').count(), 0);
});

test('a Safari tab on the iPhone sends to the home screen, where the answers are', async () => { // maildeki bağlantı da buraya düşer
  const page = await openApp({ device: null });
  const standalone = (value) => page.addInitScript((v) => { Object.defineProperty(navigator, 'standalone', { value: v, configurable: true }); }, value);
  await standalone(false);
  await page.reload();
  await page.getByRole('heading', { name: 'Ana ekrandan açın' }).waitFor();
  assert.equal(await page.getByText('Bu cihaz hangisi?').count(), 0);
  await button(page, "Safari'de devam et").click();
  await expectText(page, 'Bu cihaz hangisi?');
  await standalone(true);
  await page.reload();
  await expectText(page, 'Bu cihaz hangisi?');
});

test('tabs open their screens and an unknown address falls back to today', async () => {
  const page = await openApp();
  const current = () => page.locator('nav [aria-current=page]').textContent();
  assert.equal(await current(), 'Bugün');
  for (const name of TABS.slice(1)) {
    await link(page, name).click();
    await page.getByRole('heading', { name, level: 1 }).waitFor();
    assert.equal(await current(), name);
  }
  await page.goBack();
  await page.getByRole('heading', { name: 'Gelişim', level: 1 }).waitFor();
  assert.equal(await current(), 'Gelişim');
  await page.evaluate(() => { location.hash = '#/yok'; });
  await page.waitForFunction(() => document.querySelector('nav [aria-current=page]').textContent === 'Bugün');
  assert.deepEqual(page.errors, []);
});

test('going back never opens a finished session again', async () => {
  const page = await openApp({ events: STARTED });
  await link(page, 'Çalış').click();
  await button(page, 'Kartlar').click();
  await button(page, 'Kapat').click();
  await page.getByRole('heading', { name: 'Çalış', level: 1 }).waitFor();
  await page.goBack();
  await page.waitForTimeout(100);
  assert.equal(await button(page, 'Kapat').count(), 0);
  await page.getByRole('heading', { name: 'Çalış', level: 1 }).waitFor();
});

test('work done in a second window opens the lock in the first', async () => { // maildeki bağlantı, kurulu uygulamanın yanında ikinci pencere açar
  const page = await openApp({ at: '2027-01-11T10:00', events: STARTED, first: '2027-01-10' });
  const today = page.getByRole('heading', { name: '11 Ocak Pazartesi' });
  await page.getByRole('heading', { name: 'Önce bu: İYS denemesi' }).waitFor();
  const second = await page.context().newPage();
  await second.goto(page.url());
  await second.waitForFunction(() => window.app?.ready);
  await second.evaluate(() => window.app.record('task', { task: 'iys', occ: 'iys@2027-01-10', kind: 'full', minutes: 30, voice: 0 }));
  await page.evaluate(() => { dispatchEvent(new Event('focus')); });
  await today.waitFor();
});

test('the settings show the installed version and how many of the test sounds have arrived', async () => {
  const { page } = await openShell(SOUNDS);
  await button(page, 'Telefon').click();
  await soundsArrived(page);
  await link(page, 'Ayarlar').click();
  await expectText(page, /^[0-9a-f]{8}\. Sınav sesleri: 1 \/ 1 indi\.$/);
});

test('the kind of device can be changed later', async () => {
  const page = await openApp({ device: 'pc' });
  await link(page, 'Ayarlar').click();
  await button(page, 'Telefon').click();
  await page.getByRole('button', { name: 'Telefon', pressed: true }).waitFor();
  await page.goBack();
  await page.waitForFunction(() => document.body.dataset.screen === 'bugun');
  await page.goForward();
  await page.reload();
  await page.getByRole('button', { name: 'Telefon', pressed: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Bilgisayar', pressed: true }).count(), 0);
});
