import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ev } from '../_helpers.mjs';
import { openApp, arrive, button, link, expectText, expectNoText, eventsOf, settled, HOURS, STARTED, DUE } from './_app.mjs';
import { FULL } from './_level.mjs';

const TODAY = '2027-01-05';
const open = (more) => openApp({ device: 'phone', at: `${TODAY}T10:00`, events: STARTED, route: 'ayarlar', ...more });
const dataOf = async (p, type) => (await eventsOf(p, type)).map((e) => e.data);
const toToday = (p) => link(p, 'Bugün').click();

async function setPause(p, from, to) {
  await link(p, 'Ayarlar').click();
  await p.getByLabel('İlk gün').fill(from);
  await p.getByLabel('Son gün').fill(to);
  await button(p, 'Molayı kaydet').click();
}
async function downloadBackup(p) {
  await link(p, 'Ayarlar').click();
  const [file] = await Promise.all([p.waitForEvent('download'), button(p, 'Yedeği indir').click()]);
  return file;
}
async function restore(p, file) {
  await link(p, 'Ayarlar').click();
  await p.getByLabel('Yedekten geri yükle').setInputFiles(file);
}

test('a pause hides the tasks of those days', async () => {
  const p = await openApp({ device: 'phone', at: `${TODAY}T10:00`, events: STARTED });
  await setPause(p, '2027-01-05', '2027-01-07');
  await expectText(p, '5–7 Ocak');
  await toToday(p);
  await expectText(p, 'Mola: son gün 7 Ocak');
  await expectNoText(p, 'Bunu İngilizce söyle');
  await expectNoText(p, 'All done for today');
  await button(p, 'Bugün görev yok').click();
  await p.getByRole('heading', { name: 'Çalış', level: 1 }).waitFor();
});

test('a pause that cannot be taken says why', async () => {
  const p = await open();
  await setPause(p, '2027-01-04', '2027-01-07');
  await expectText(p, 'Mola bugünden önce başlayamaz.');
  await setPause(p, '2027-01-08', '2027-01-07');
  await expectText(p, 'Molanın bitişi başlangıcından önce olamaz.');
  await setPause(p, '2027-01-08', '2027-01-22');
  await expectText(p, 'Mola sekiz haftada en çok 14 gün olabilir.');
  assert.deepEqual(await dataOf(p, 'pause'), []);
  await setPause(p, '2027-01-08', '2027-01-21');
  await expectText(p, '8–21 Ocak');
  await expectNoText(p, 'en çok 14 gün olabilir');
  assert.equal(await p.getByLabel('İlk gün').inputValue(), '', 'kaydedilen mola formda kalmaz');
});

test('a running pause ends today, a coming one is taken back, an old one is not listed', async () => {
  const pause = (from, to) => ev('pause', { from, to }, '2027-01-02');
  const p = await open({ events: [...STARTED, pause('2027-01-02', '2027-01-02'), pause('2027-01-04', '2027-01-06'), pause('2027-01-10', '2027-01-11')] });
  await expectText(p, '4–6 Ocak');
  await expectNoText(p, '2 Ocak');
  await button(p, 'Molayı bitir').click();
  await p.getByText('4–6 Ocak').waitFor({ state: 'detached' });
  await button(p, 'Molayı sil').click();
  await p.getByText('10–11 Ocak').waitFor({ state: 'detached' });
  assert.deepEqual(await dataOf(p, 'unpause'), [{ from: TODAY, to: '2027-01-06' }, { from: '2027-01-10', to: '2027-01-11' }]);
  await toToday(p);
  await button(p, 'Bunu İngilizce söyle').waitFor();
});

test('the daily amount decides how many new words and sentences come', async () => {
  const p = await open();
  await p.getByLabel('Günde yeni kelime').selectOption('15');
  await p.getByLabel('Günde cümle').selectOption('8');
  await p.waitForFunction(() => window.app.settings.sayPerDay === 8);
  await toToday(p);
  await expectText(p, '12 yeni kelime, 6 dakika');
  await expectText(p, '8 cümle, 8 dakika');
  await link(p, 'Ayarlar').click();
  assert.deepEqual([await p.getByLabel('Günde yeni kelime').inputValue(), await p.getByLabel('Günde cümle').inputValue()], ['15', '8']);
  const range = (label) => p.getByLabel(label).locator('option').evaluateAll((list) => [list[1].value, list.at(-1).value]); // ilki "Uygulama ayarlasın"
  assert.deepEqual([await range('Günde yeni kelime'), await range('Günde cümle')], [['5', '30'], ['3', '20']]);
});

test('fewer hours shorten the days, a number picked by hand stays until the app sets it again', async () => {
  const p = await open();
  const [hours, words, sentences] = ['Haftalık süre', 'Günde yeni kelime', 'Günde cümle'].map((label) => p.getByLabel(label));
  const chosen = (list) => list.locator('option:checked').innerText();
  await hours.waitFor();
  assert.deepEqual(await hours.locator('option').allInnerTexts(), ['6 saat', '5 saat', '4 saat', '3 saat']);
  assert.deepEqual([await chosen(hours), await chosen(words), await chosen(sentences)], ['6 saat', 'Uygulama ayarlasın (10)', 'Uygulama ayarlasın (5)']);
  await hours.selectOption('3');
  await p.waitForFunction(() => window.app.settings.sayPerDay === 3);
  await settled(p);
  assert.deepEqual([await chosen(hours), await chosen(words), await chosen(sentences)], ['3 saat', 'Uygulama ayarlasın (5)', 'Uygulama ayarlasın (3)']);
  await toToday(p);
  await expectText(p, '3 cümle, 3 dakika');
  await expectText(p, '5 yeni kelime');

  await link(p, 'Ayarlar').click();
  await words.selectOption('10');
  await hours.selectOption('4');
  await p.waitForFunction(() => window.app.settings.weekHours === 4);
  await toToday(p);
  await expectText(p, '10 yeni kelime');
  await link(p, 'Ayarlar').click();
  assert.equal(await chosen(words), '10');
  await words.selectOption({ label: 'Uygulama ayarlasın (7)' });
  await p.waitForFunction(() => window.app.settings.newPerDay === 7);
  assert.deepEqual((await dataOf(p, 'setting')).map((d) => [d.key, d.value]), [['weekHours', 3], ['newPerDay', 10], ['weekHours', 4], ['newPerDay', null]]);
});

test('the settings say where the time for the weakest skill comes from', async () => {
  const p = await open({ at: '2027-01-10T10:00', events: FULL });
  await expectText(p, 'Haftada 30 dakika dinlemeye eklendi; okumadan ve kelimeden alındı.');
  await p.getByLabel('Haftalık süre').selectOption('3');
  await expectText(p, 'Haftada 15 dakika dinlemeye eklendi; kelimeden alındı.'); // okuma zaten en kısa hâlinde
  const plain = await open({ events: [...STARTED, HOURS(3)] });
  await plain.getByLabel('Haftalık süre').waitFor();
  await expectNoText(plain, 'eklendi');
});

test('the interests and the share of computer topics can be changed', async () => {
  const p = await open({ events: [...STARTED, ev('setting', { key: 'interests', value: ['music'] }, '2027-01-02')] });
  assert.ok(await p.getByLabel('Müzik').isChecked());
  await p.getByLabel('Film ve dizi').check();
  await p.getByLabel('Müzik').uncheck();
  const share = p.getByLabel('Bilgisayar mühendisliği payı');
  assert.equal(await share.inputValue(), '20');
  assert.deepEqual(await share.locator('option').allInnerTexts(), ['%0', '%10', '%20', '%35', '%50']);
  await share.selectOption('50');
  await settled(p);
  assert.deepEqual((await dataOf(p, 'setting')).slice(1), [
    { key: 'interests', value: ['film', 'music'] }, { key: 'interests', value: ['film'] }, { key: 'csShare', value: 50 }]);
  await arrive(p, ev('setting', { key: 'interests', value: ['film', 'food'] }, TODAY, '10:30', 'pc2'));
  await p.waitForFunction(() => document.querySelector('input[value=food]').checked);
  assert.ok(!await p.getByLabel('Müzik').isChecked());
  assert.equal(await share.inputValue(), '50');
});

test('a choice made on the other device appears, the keyboard stays where it was', async () => {
  const p = await open();
  const words = p.getByLabel('Günde yeni kelime');
  await words.focus();
  await arrive(p, ev('setting', { key: 'newPerDay', value: 25 }, TODAY, '09:00', 'pc2'));
  assert.deepEqual([await words.inputValue(), await words.evaluate((el) => el === document.activeElement)], ['25', true]);
});

test('the voice can be tried as it is chosen', async () => {
  const p = await open();
  assert.equal(await button(p, 'Amerikan').getAttribute('aria-pressed'), 'true');
  await button(p, 'İngiliz').click();
  await p.locator('[aria-pressed=true]').getByText('İngiliz').waitFor();
  await p.getByLabel('Hız').selectOption({ label: 'Yavaş' });
  await p.waitForFunction(() => window.spoken.length === 2);
  assert.deepEqual(await p.evaluate(() => [window.app.settings.voice, window.app.settings.rate]), ['en-GB', 0.8]);
  await button(p, 'Dinle').click();
  assert.equal(await p.evaluate(() => window.spoken.length), 3);
});

test('a level can be set by hand, a new test result replaces it', async () => {
  const p = await open();
  const level = (name) => p.locator('.meters li', { hasText: name }).innerText();
  const choice = (name) => p.getByRole('combobox', { name, exact: true });
  assert.equal(await choice('Kelime').inputValue(), 'B1');
  assert.equal(await choice('Dinleme').inputValue(), '');
  await choice('Dinleme').selectOption('B2');
  await choice('Dinleme').getByText('Ölçülmedi').waitFor({ state: 'detached' }); // seviye boşa çevrilemez
  assert.equal(await choice('Dinleme').inputValue(), 'B2');
  assert.deepEqual(await dataOf(p, 'level_manual'), [{ part: 'listening', level: 'B2' }]);
  await link(p, 'Gelişim').click();
  await expectText(p, 'Dinleme');
  assert.match(await level('Dinleme'), /5 Ocak, elle[^]*B2/);
});

test('an application ticked by mistake comes back', async () => {
  const p = await open({ at: '2027-01-13T10:00' });
  const exam = (name) => p.getByRole('listitem').filter({ hasText: name });
  await exam('YÖKDİL başvurusu').getByText('12–20 Ocak, geç başvuru 28 Ocak').waitFor();
  const applied = exam('YÖKDİL başvurusu').getByRole('button', { name: 'Başvurdum' });
  await applied.click();
  await p.locator('[aria-pressed=true]').getByText('Başvurdum').waitFor();
  await toToday(p);
  await button(p, 'Kartlar').waitFor();
  await expectNoText(p, 'YÖKDİL başvurusu');
  await link(p, 'Ayarlar').click();
  await applied.click();
  await exam('YÖKDİL başvurusu').locator('[aria-pressed=false]').waitFor();
  await toToday(p);
  await expectText(p, 'YÖKDİL başvurusu');
  const [last, over] = await Promise.all([open({ at: '2027-01-28T10:00' }), open({ at: '2027-01-29T10:00' })]);
  await expectText(last, 'YÖKDİL başvurusu');
  await expectText(over, 'ODTÜ İngilizce sınavı');
  await expectNoText(over, 'YÖKDİL başvurusu');
});

test('a backup opened on an empty device shows the same cards', async () => {
  const a = await openApp({ device: 'pc', at: `${TODAY}T10:00`, events: [...STARTED, ...DUE('abandon')] });
  const b = await openApp({ device: 'phone', at: `${TODAY}T10:00`, events: [] });
  const file = await downloadBackup(a);
  assert.equal(file.suggestedFilename(), 'ingilizce-yedek-2027-01-05.json');
  await restore(b, await file.path());
  await expectText(b, 'Geri yüklendi: 3 yeni kayıt.');
  assert.deepEqual((await eventsOf(b, 'card')).map((e) => e.id), (await eventsOf(a, 'card')).map((e) => e.id));
  assert.ok(await b.evaluate(() => window.app.store.meta('restored')), 'öbür cihaza da gitsin diye her şey yeniden gönderilir');
  await toToday(b);
  await expectText(b, '1 tekrar');
  await restore(b, await file.path());
  await expectText(b, 'Yeni bir şey yok, yedektekiler bu cihazda zaten var.');
});

test('restoring keeps the work already on the device and refuses other files', async () => {
  const p = await open({ events: [...STARTED, ev('capture', { tr: 'Otobüsü kaçırdım.' }, '2027-01-04')] });
  const send = (text) => p.getByLabel('Yedekten geri yükle').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await send('{"x":1}');
  await expectText(p, 'Bu dosya bir yedek değil.');
  const other = ev('capture', { tr: 'Yağmur yağıyor.' }, '2027-01-03', '12:00', 'eski');
  await send(JSON.stringify({ app: 'ingilizce', v: 1, events: [other] }));
  await expectText(p, 'Geri yüklendi: 1 yeni kayıt.');
  await expectNoText(p, 'Bu dosya bir yedek değil.');
  await expectNoText(p, 'bozuktu');
  assert.deepEqual((await dataOf(p, 'capture')).map((x) => x.tr), ['Yağmur yağıyor.', 'Otobüsü kaçırdım.']);
});

test('a damaged record in a backup is left out and said so', async () => {
  const p = await open();
  const send = (...events) => p.getByLabel('Yedekten geri yükle').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'ingilizce', v: 1, events })) });
  const [good, bad] = [ev('capture', { tr: 'Yağmur yağıyor.' }, '2027-01-03', '12:00', 'eski'), ev('level_manual', { part: 'vocab', level: '' }, '2027-01-03', '12:00', 'eski')];
  await send(good, bad);
  await expectText(p, 'Geri yüklendi: 1 yeni kayıt. 1 kayıt bozuktu, alınmadı.');
  assert.deepEqual(await dataOf(p, 'level_manual'), []);
  await send(good, bad);
  await expectText(p, 'Yeni bir şey yok, yedektekiler bu cihazda zaten var. 1 kayıt bozuktu, alınmadı.');
});

test('what a backup brings is shown at once and sent to the other device', async () => {
  const p = await open();
  await p.getByLabel('İlk gün').fill('2027-01-20');
  await p.evaluate(() => { window.app.sync.now = () => { window.sent = true; }; });
  const events = [ev('pause', { from: '2027-01-10', to: '2027-01-11' }, '2027-01-03', '12:00', 'eski'), ev('setting', { key: 'newPerDay', value: 20 }, '2027-01-03', '12:00', 'eski')];
  await p.getByLabel('Yedekten geri yükle').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'ingilizce', v: 1, events })) });
  await expectText(p, '10–11 Ocak');
  assert.equal(await p.getByLabel('Günde yeni kelime').inputValue(), '20');
  assert.equal(await p.getByLabel('İlk gün').inputValue(), '2027-01-20', 'yazılmakta olan mola kalır');
  await p.waitForFunction(() => window.sent);
});

const sharing = (p) => p.evaluate(() => {
  navigator.canShare = () => true;
  navigator.share = async ({ files }) => { window.shared = [files[0].name, JSON.parse(await files[0].text()).events.length]; };
});

test('the phone hands the backup to its share sheet when it can', async () => {
  const p = await open();
  const files = [];
  p.on('download', (file) => files.push(file));
  await sharing(p);
  await button(p, 'Yedeği indir').click();
  await p.waitForFunction(() => window.shared);
  assert.deepEqual(await p.evaluate(() => window.shared), ['ingilizce-yedek-2027-01-05.json', 2]);
  const refuse = (name) => p.evaluate((name) => { navigator.share = () => Promise.reject(new DOMException('olmadı', name)); }, name);
  await refuse('AbortError');
  await button(p, 'Yedeği indir').click();
  await settled(p);
  assert.deepEqual(files, [], 'vazgeçene dosya inmez');
  await refuse('NotAllowedError');
  await downloadBackup(p);
  assert.deepEqual([files.length, p.errors], [1, []]);
});

test('the computer saves the backup as a file even if it could share it', async () => {
  const p = await open({ device: 'pc' });
  await sharing(p);
  await downloadBackup(p);
  assert.equal(await p.evaluate(() => window.shared), undefined);
});

test('the sources and their licences are named', async () => {
  const p = await open();
  await p.getByText('Kaynaklar ve lisanslar').click();
  await expectText(p, 'New General Service List');
  await expectText(p, 'Dinleme kayıtlarını yapay bir ses okuyor: Kokoro-82M, Apache License 2.0.');
  assert.match(await link(p, 'CC BY-SA 4.0').getAttribute('href'), /^https:\/\/creativecommons\.org\/licenses\/by-sa\/4\.0/);
  const file = await readFile('content/LICENSES.md', 'utf8');
  assert.ok(file.includes('creativecommons.org/licenses/by-sa/4.0'));
  assert.match(file, /Kokoro-82M[^]*Apache/);
});
