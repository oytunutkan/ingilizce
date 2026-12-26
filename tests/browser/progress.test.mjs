import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from '../_helpers.mjs';
import { openApp, arrive, button, link, expectText, expectNoText, eventsOf, settled, turn, STARTED, WEBKIT } from './_app.mjs';

const DAY = '2027-01-06';
const task = (name, day, minutes, voice = 0) => ev('task', { task: name, occ: `${name}@${day}`, kind: 'full', minutes, voice }, day);
const WORK = [
  task('cards', '2027-01-02', 20), task('cards', '2027-01-04', 10.4), task('say', '2027-01-05', 6, 3),
  ev('outside', { kind: 'dizi', minutes: 45 }, '2027-01-05'),
];
const open = (events = WORK, more) => openApp({ device: 'phone', at: `${DAY}T10:00`, events: [...STARTED, ...events], route: 'gelisim', ...more });
const total = (p, text) => p.getByRole('heading', { name: text, exact: true }).waitFor();
const week = (p, label) => p.locator('.weeks').getByRole('listitem').filter({ hasText: label });
const outside = async (p) => (await eventsOf(p, 'outside')).map((e) => e.data);

async function addOutside(p, kind, minutes) {
  await p.getByLabel(kind, { exact: true }).check();
  await p.getByLabel('Kaç dakika?').fill(minutes);
  await button(p, 'Ekle').click();
}

test('the week is counted with its spoken part, inside and outside the app', async () => {
  const p = await open();
  await total(p, '1 h 1 min');
  await expectText(p, '3 minutes of it out loud.');
  const parts = await p.locator('dl > div').evaluateAll((list) => list.map((div) => [...div.children].map((x) => x.innerText)));
  assert.deepEqual(parts, [['Cards', '10 min'], ['Say it in English', '6 min'], ['Outside the app', '45 min']]);
  assert.deepEqual(p.errors, []);
});

test('English used outside the app is added to the week and can be taken back', async () => {
  const p = await open([]);
  await total(p, 'A new week.');
  await addOutside(p, 'Konuşma', '30');
  await total(p, '30 min');
  await expectText(p, '30 minutes of it out loud.');
  await expectText(p, 'Eklendi: konuşma, 30 dakika.');
  assert.equal(await p.getByLabel('Kaç dakika?').inputValue(), '');
  await button(p, 'Geri al').click();
  await total(p, 'A new week.');
  await p.getByText('Eklendi').waitFor({ state: 'detached' });
  await addOutside(p, 'Dizi ya da film', '45');
  await total(p, '45 min');
  await expectText(p, 'Nothing out loud yet.');
  assert.deepEqual(await outside(p), [{ kind: 'konusma', minutes: 30 }, { kind: 'dizi', minutes: 45 }]);
  const [added] = await eventsOf(p, 'outside');
  assert.deepEqual((await eventsOf(p, 'outside_drop')).map((e) => e.data), [{ id: added.id }]);
});

test('an entry needs a kind and a believable length', async () => {
  const p = await open([]);
  await p.getByLabel('Kaç dakika?').fill('30');
  await button(p, 'Ekle').click();
  await settled(p);
  assert.deepEqual(await outside(p), []);
  await addOutside(p, 'Okuma', '700');
  await settled(p);
  assert.deepEqual(await outside(p), []);
  await addOutside(p, 'Okuma', '600');
  await total(p, '10 h');
});

test('an earlier entry of the week can be removed, last week\'s is not offered', async () => {
  const entry = (kind, minutes, day) => ev('outside', { kind, minutes }, day);
  const p = await open([entry('okuma', 15, '2027-01-02'), entry('dizi', 45, '2027-01-04'), entry('podcast', 20, '2027-01-05')]);
  await total(p, '1 h 5 min');
  await p.getByText('Bu hafta eklediğiniz 2 kayıt').click();
  const entries = p.locator('details').getByRole('listitem');
  assert.deepEqual((await entries.allInnerTexts()).map((text) => text.split(/\s*\n\s*/)), [
    ['5 Ocak, podcast ya da video, 20 dakika', 'Sil'], ['4 Ocak, dizi ya da film, 45 dakika', 'Sil']]);
  await entries.filter({ hasText: 'dizi' }).getByRole('button', { name: 'Sil' }).click();
  await total(p, '20 min');
  await p.getByText('Bu hafta eklediğiniz 1 kayıt').waitFor();
  await entries.getByRole('button', { name: 'Sil' }).click();
  await total(p, 'A new week.');
  await p.getByText('Bu hafta eklediğiniz').waitFor({ state: 'hidden' });
});

test('an app left open over the weekend starts the new week', async () => {
  const p = await open(WORK, { at: '2027-01-10T23:50' });
  await total(p, '1 h 1 min');
  await p.clock.fastForward(20 * 60_000);
  await turn(p, 'visible');
  await total(p, 'A new week.');
  await p.locator('.day').getByText('11–17 Ocak').waitFor();
});

test('the last eight weeks stand under each other, weeks before the start are left out', async () => {
  const p = await open();
  await week(p, '4–10 Ocak').waitFor();
  assert.match(await week(p, '4–10 Ocak').innerText(), /1 sa 1 dk[^]*sesli 3 dk/);
  assert.match(await week(p, '28 Aralık – 3 Ocak').innerText(), /20 dk/);
  assert.doesNotMatch(await week(p, '28 Aralık – 3 Ocak').innerText(), /sesli/);
  const bars = await p.locator('.weeks > li').evaluateAll((list) => list.map((li) => [...li.querySelectorAll('.stack > *')].map((x) => [x.className, Math.round(parseFloat(x.style.width))])));
  assert.deepEqual(bars, [[['voice', 5], ['rest', 95]], [['rest', 33]]], 'yeni hafta üstte, en uzun hafta bütün çubuğu doldurur');
  const later = await open(WORK, { at: '2027-03-17T10:00' });
  await week(later, '15–21 Mart').waitFor();
  assert.deepEqual([await week(later, 'Ocak').count(), await week(later, 'dk').count()], [1, 8]);
});

test('a skill shows its level and when it was found', async () => {
  const p = await open([
    ev('level', { set: 'full', part: 'reading', level: 'B2', detail: { texts: [] } }, '2027-01-02'),
    ev('level_manual', { part: 'listening', level: 'A2+' }, '2027-01-03'),
  ]);
  const skill = (name) => p.locator('.meters li', { hasText: name }).innerText();
  await expectText(p, 'Okuma');
  assert.match(await skill('Kelime'), /B1/);
  assert.match(await skill('Okuma'), /2 Ocak[^]*B2/);
  assert.match(await skill('Dinleme'), /3 Ocak, elle[^]*A2\+/);
  await expectText(p, 'Ölçülmeyen: yazma, konuşma.');
  await link(p, 'Seviye sınavı').click();
  await p.getByRole('heading', { name: 'Seviye sınavı', level: 1 }).waitFor();
});

test('the most common mistakes stand with their last example', async () => {
  const wrong = (type, said, fix) => ({ type, said, fix, tip: '' });
  const p = await open([
    ev('mistakes', { from: 'chat', items: [wrong('verb', 'I am agree.', 'I agree.'), wrong('preposition', 'in Monday', 'on Monday')] }, '2027-01-04'),
    ev('mistakes', { from: 'write', items: [wrong('verb', 'He go home.', 'He goes home.'), wrong(null, 'a', 'b')] }, '2027-01-05'),
  ]);
  await expectText(p, 'En sık hatalarınız');
  const rows = await p.locator('.mistakes li').evaluateAll((list) => list.map((li) => li.innerText.split(/\s*\n\s*/)));
  assert.deepEqual(rows, [['Fiil', '2 kez', 'He go home.', 'He goes home.'], ['Edat', '1 kez', 'in Monday', 'on Monday']]);
  assert.equal(await p.locator('.mistakes [lang=en]').count(), 4);
  await arrive(p, ev('mistakes', { from: 'talk', items: [wrong('preposition', 'at home', 'home'), wrong('preposition', 'to there', 'there')] }, DAY, '09:00', 'pc2'));
  await p.locator('.mistakes li').first().getByText('Edat').waitFor();
});

const round = (seconds, words, longPauses) => ({ seconds, words, talkMs: seconds * 1000, longPauses });
const talk = (day, words, longPauses) => ev('talk', { topic: 't1', rounds: [round(240, 300, 20), round(180, 240, 12), round(120, words, longPauses)], text: '' }, day);
const cells = (table) => table.evaluate((el) => [...el.rows].map((row) => [...row.cells].map((cell) => cell.innerText.trim())));

test('fluency puts the last session next to the first', async () => {
  const p = await open([talk('2027-01-02', 152, 7), talk('2027-01-04', 180, 5), talk('2027-01-05', 216, 3),
    ev('talk', { topic: 't2', rounds: [round(120, 100, 9)], text: '' }, DAY)]); // tek turluk kısa sürüm karşılaştırılmaz
  await p.getByRole('heading', { name: 'Akıcılık' }).waitFor();
  assert.deepEqual(await cells(p.getByRole('table')), [
    ['', 'İlk oturum, 2 Ocak', 'Son oturum, 5 Ocak'], ['Dakikada sözcük', '76', '108'], ['Dakikada uzun duraklama', '3,5', '1,5']]);
  await p.getByText('Bütün oturumlar').click();
  assert.deepEqual(await cells(p.locator('details table')), [
    ['Gün', 'Dakikada sözcük', 'Dakikada uzun duraklama'], ['5 Ocak', '108', '1,5'], ['4 Ocak', '90', '2,5'], ['2 Ocak', '76', '3,5']]);
  assert.equal(await p.getByLabel('Kaydınız').count(), 0, 'kayıtlar bilgisayardadır');
  assert.deepEqual(p.errors, []);
});

test('the first session stands alone until there is a second', async () => {
  const p = await open([talk('2027-01-02', 152, 7)]);
  assert.deepEqual(await cells(p.getByRole('table')), [['', 'İlk oturum, 2 Ocak'], ['Dakikada sözcük', '76'], ['Dakikada uzun duraklama', '3,5']]);
  await expectNoText(p, 'Bütün oturumlar');
});

test('the recordings of the first and the last session can be heard on this computer', { skip: WEBKIT && 'bu motor geçici oturumda ses saklayamaz' }, async () => {
  const [first, middle, last] = [talk('2027-01-02', 152, 7), talk('2027-01-04', 180, 5), talk('2027-01-05', 216, 3)];
  const p = await open([first, middle, last], { device: 'pc', route: '' });
  const record = ({ ts }) => p.evaluate((ts) => window.app.store.putBlob(`talk-${ts}`, new Blob(['ses'], { type: 'audio/webm' })), ts);
  await record(middle);
  await record(last);
  await link(p, 'Gelişim').click();
  await p.getByLabel('Kaydınız').waitFor();
  assert.deepEqual((await cells(p.getByRole('table')))[3], ['Son turun kaydı', 'Bu bilgisayarda yok', '']);
  await p.evaluate(() => { window.playing = document.querySelector('audio'); });
  await turn(p, 'visible');
  await settled(p);
  assert.equal(await p.evaluate(() => window.playing.isConnected), true, 'pencereye dönünce çalan kayıt kesilmez');
  await record(first);
  await link(p, 'Bugün').click();
  await link(p, 'Gelişim').click();
  await p.getByLabel('Kaydınız').nth(1).waitFor();
});

test('words and practice results are listed', async () => {
  const card = (w, day, data) => ev('card', { w, ...data }, day);
  const known = (w) => [card(w, '2026-12-20', { intro: true }), ...['2026-12-21', '2026-12-24', '2026-12-31'].map((day) => card(w, day, { ok: true }))];
  const practice = (day, data) => ev('practice', { from: 0, minutes: 24.6, wrong: [], ...data }, day);
  const p = await open([...known('abandon'), card('ability', '2027-01-04', { intro: true }), card('able', '2027-01-04', { intro: true }),
    practice('2027-01-03', { exam: 'iys', set: 1, right: 11, total: 16 }), practice('2027-01-05', { exam: 'yokdil', set: 2, right: 4, total: 5 }),
    practice('2027-01-06', { exam: 'iys', set: null, right: null, total: null })]);
  await expectText(p, '1 kelime oturdu');
  await expectText(p, '2 kelime öğreniliyor');
  const rows = await p.getByRole('table').evaluate((table) => [...table.tBodies[0].rows].map((row) => [...row.cells].map((cell) => cell.innerText)));
  assert.deepEqual(rows, [
    ['6 Ocak', 'İYS, kendi kaynağınız', '', '25 dk'], ['5 Ocak', 'YÖKDİL, 2. takım', '4 / 5', '25 dk'], ['3 Ocak', 'İYS, Dinleme 1', '11 / 16', '25 dk']]);
});

test('before any word has settled only the ones being learned are counted', async () => {
  const p = await open([ev('card', { w: 'able', intro: true }, '2027-01-04')]);
  await expectText(p, '1 kelime öğreniliyor');
  await expectNoText(p, 'oturdu');
});

test('an entry of a kind this version does not know is still counted', async () => {
  const p = await open([ev('outside', { kind: 'oyun', minutes: 20 }, '2027-01-05')]);
  await total(p, '20 min');
  await p.getByText('Bu hafta eklediğiniz 1 kayıt').click();
  await expectText(p, '5 Ocak, diğer, 20 dakika');
});

test('work from the other device appears without disturbing the form', async () => {
  const p = await open();
  await p.getByLabel('Kaç dakika?').fill('25');
  await arrive(p, ev('outside', { kind: 'podcast', minutes: 60 }, DAY, '09:00', 'pc2'));
  await total(p, '2 h 1 min');
  assert.equal(await p.getByLabel('Kaç dakika?').inputValue(), '25');
});

test('before any work the screen shows only what can be done', async () => {
  const p = await openApp({ device: 'phone', at: `${DAY}T10:00`, events: [], route: 'gelisim' });
  await total(p, 'A new week.');
  await link(p, 'Seviye sınavı').waitFor();
  await expectNoText(p, 'Haftalar');
  await expectNoText(p, 'Kelimeler');
  await expectNoText(p, 'Denemeler');
  await expectNoText(p, 'En sık hatalarınız');
  await expectNoText(p, 'Akıcılık');
  assert.deepEqual(p.errors, []);
});
