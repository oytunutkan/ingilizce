import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from '../_helpers.mjs';
import { arrive, openApp, button, link, expectText, expectNoText, eventsOf, STARTED } from './_app.mjs';

const catching = (id, tr, day = '2027-01-03') => ({ ...ev('capture', { tr }, day), id });
const BUS = catching('tel-4', 'Otobüsü kaçırdım.');
const FORGET = catching('tel-5', 'Boş ver.', '2027-01-04');
const DONE = ev('captured', { code: 'K7P2', items: [{ id: 'tel-4', tr: 'Otobüsü kaçırdım.', en: 'I missed the bus.', alts: ['I missed my bus.'], note: 'kaçırmak burada "miss" olur.' }] }, '2027-01-04');
const open = ({ events = [], ...more } = {}) => openApp({ device: 'phone', at: '2027-01-05T10:00', events: [...STARTED, ...events], ...more });
const dataOf = async (p, type) => (await eventsOf(p, type)).map((e) => e.data);
const turkish = (p) => p.getByLabel('Türkçe', { exact: true });
const focused = (p) => p.evaluate(() => document.activeElement.name);
const dialog = (p) => p.getByRole('dialog');

async function catchSentence(p, { tr, en }) {
  await link(p, 'Yakala').click();
  await turkish(p).fill(tr);
  if (en) await p.getByLabel('İngilizcesi (biliyorsanız)').fill(en);
  await button(p, 'Kaydet').click();
  await expectText(p, en ? 'Cümle alıştırmasına eklendi.' : 'Kaydedildi, çevrilmeyi bekliyor.');
}

async function copyPrompt(p) {
  await button(p, 'İstemi kopyala').click();
  await button(p, 'Kopyalandı').waitFor();
  return p.evaluate(() => window.copied.at(-1));
}

/** İstemdeki cümlelerin kimlikleri. */
const askedIn = (prompt) => [...prompt.matchAll(/^\{"id":"([^"]+)"/gm)].map(([, id]) => id);
/** İstemdeki cümlelere sırayla verilen çeviriler. */
const answerTo = (prompt, english) => JSON.stringify({
  v: 1, task: 'yakala', code: prompt.match(/"code":"(\w{4})"/)[1],
  items: askedIn(prompt).map((id, i) => ({ id, en: english[i], alts: [], note: '' })),
});

async function addReport(p, text) {
  await p.getByLabel('Rapor').fill(text);
  await button(p, 'Raporu ekle').click();
}

async function pasteTranslation(p, ...english) {
  await link(p, 'Çevirt').click();
  await addReport(p, answerTo(await copyPrompt(p), english));
}

test('a caught sentence becomes tomorrow\'s exercise', async () => {
  const p = await open();
  await catchSentence(p, { tr: 'Otobüsü kaçırdım.' });
  await p.reload();
  await expectText(p, 'Otobüsü kaçırdım.');
  await pasteTranslation(p, 'I missed the bus.');
  await expectText(p, '1 cümle çevrildi');
  await p.clock.fastForward('24:00:00');
  await link(p, 'Bugün').click();
  await button(p, 'Bunu İngilizce söyle').click();
  await p.getByRole('heading', { name: 'Otobüsü kaçırdım.' }).waitFor();
  assert.deepEqual(p.errors, []);
});

test('a sentence saved with its English needs no report', async () => {
  const p = await open();
  await catchSentence(p, { tr: 'Sana kalmış.', en: 'It is up to you.' });
  const [{ id }] = await eventsOf(p, 'capture');
  assert.deepEqual(await dataOf(p, 'captured'), [{ code: null, items: [{ id, tr: 'Sana kalmış.', en: 'It is up to you.', alts: [], note: '' }] }]);
  await expectText(p, 'Hepsi çevrildi.');
});

test('the box is ready to type in as soon as the screen is touched open', async () => { // iPhone klavyeyi yalnızca dokunuşun içinde odaklanan kutu için açar
  const p = await open();
  const touch = (selector) => p.evaluate((s) => { document.querySelector(s).click(); return document.activeElement.name; }, selector);
  await link(p, 'Bunu İngilizce nasıl derim?').waitFor();
  assert.equal(await touch('.catch'), 'tr');
  await link(p, 'Çalış').click();
  await p.getByRole('heading', { name: 'Çalış', level: 1 }).waitFor();
  assert.equal(await touch('nav [href="#/yakala"]'), 'tr');
  await p.goBack();
  await p.getByRole('heading', { name: 'Çalış', level: 1 }).waitFor();
});

test('Enter saves and the box waits for the next sentence', async () => {
  const p = await open({ device: 'pc', route: 'yakala' });
  await turkish(p).fill('  Otobüsü \n kaçırdım');
  await p.keyboard.type('. ');
  await p.keyboard.press('Enter');
  await expectText(p, 'Kaydedildi, çevrilmeyi bekliyor.');
  assert.deepEqual(await dataOf(p, 'capture'), [{ tr: 'Otobüsü kaçırdım.' }]);
  assert.deepEqual([await turkish(p).inputValue(), await focused(p)], ['', 'tr']);
  assert.equal(await p.getByRole('heading', { name: 'Çevrilenler' }).count(), 0, 'boş liste görünmez');
  await p.getByLabel('İngilizcesi (biliyorsanız)').fill('It is up to you.');
  await p.keyboard.press('Enter');
  await expectText(p, 'Önce Türkçesini yazın.');
  assert.equal(await focused(p), 'tr');
  assert.equal(await p.getByLabel('İngilizcesi (biliyorsanız)').inputValue(), 'It is up to you.');
  assert.equal((await eventsOf(p, 'capture')).length, 1);
});

test('the request keeps its code until the right report is added', async () => {
  const p = await open({ route: 'yakala/cevir', events: [BUS] });
  for (const [name, href] of [['Claude', 'https://claude.ai/new'], ['ChatGPT', 'https://chatgpt.com'], ['Gemini', 'https://gemini.google.com/app']]) {
    assert.equal(await link(p, name).getAttribute('href'), href);
  }
  const prompt = await copyPrompt(p);
  await p.reload();
  assert.equal(await copyPrompt(p), prompt);
  const right = answerTo(prompt, ['I missed the bus.']);

  await addReport(p, 'Tabii, çevirdim!');
  await expectText(p, 'Rapor okunamadı. Araçtan yalnızca JSON bloğunu yeniden isteyin.');
  await addReport(p, right.replace(/"code":"\w+"/, '"code":"0000"'));
  await expectText(p, 'Bu rapor, bu cihazda son kopyaladığınız isteme ait değil. İstemi öbür cihazda kopyaladıysanız raporu orada ekleyin, yoksa istemi yeniden kopyalayın.');
  await addReport(p, right.replace('"yakala"', '"level-writing"'));
  await expectText(p, 'Bu rapor başka bir göreve ait. İstemi yeniden kopyalayın.');
  await addReport(p, right.replace('tel-4', 'tel-9'));
  await expectText(p, 'Bu raporda bekleyen cümleleriniz yok. İstemi yeniden kopyalayın.');
  assert.equal((await eventsOf(p, 'captured')).length, 0);
  await p.reload();
  assert.equal(await copyPrompt(p), prompt, 'yanlış raporlardan sonra da aynı istem geçerli');

  await addReport(p, `Buyurun:\n${right}\nBaşka?`);
  await expectText(p, '1 cümle çevrildi');
  assert.equal(await p.getByRole('button', { name: /^Kalan/ }).count(), 0);
  const [{ code, items }] = await dataOf(p, 'captured');
  assert.ok(prompt.includes(`"code":"${code}"`));
  assert.deepEqual(items, [{ id: 'tel-4', tr: 'Otobüsü kaçırdım.', en: 'I missed the bus.', alts: [], note: '' }]);
});

test('one request carries the ten oldest sentences, the rest follows', async () => {
  const many = Array.from({ length: 12 }, (_, i) => catching(`tel-${i + 1}`, `Cümle ${i + 1}.`, '2027-01-04'));
  const p = await open({ route: 'yakala/cevir', events: many });
  const first = await copyPrompt(p);
  assert.deepEqual(askedIn(first), many.slice(0, 10).map((e) => e.id));
  await addReport(p, answerTo(first, many.map((e) => `English of ${e.id}`)));
  await expectText(p, '10 cümle çevrildi');
  await button(p, 'Kalan 2 cümle').click();
  const second = await copyPrompt(p);
  assert.deepEqual(askedIn(second), ['tel-11', 'tel-12']);
  assert.notEqual(second.match(/"code":"(\w+)"/)[1], first.match(/"code":"(\w+)"/)[1]);
});

test('new translations are shown with their other forms and notes', async () => {
  const p = await open({ route: 'yakala', events: [BUS, FORGET] });
  await link(p, 'Çevirt').click();
  const report = JSON.parse(answerTo(await copyPrompt(p), ['I missed the bus.', 'Never mind.']));
  Object.assign(report.items[0], { alts: ['I missed my bus.'], note: 'kaçırmak burada "miss" olur.' });
  await addReport(p, JSON.stringify(report));
  for (const text of ['2 cümle çevrildi', 'I missed the bus.', 'I missed my bus.', 'kaçırmak burada "miss" olur.', 'Never mind.']) await expectText(p, text);
  await button(p, 'Dinle').first().click();
  assert.deepEqual(await p.evaluate(() => window.spoken), ['I missed the bus.']);
  await button(p, 'Tamam').click();
  await p.getByRole('heading', { name: 'Yakala', level: 1 }).waitFor();
});

test('a waiting sentence can be translated by hand or removed', async () => {
  const p = await open({ route: 'yakala', events: [BUS, FORGET] });
  await expectText(p, 'Otobüsü kaçırdım.');
  assert.deepEqual(await p.locator('.lists li').allInnerTexts(), ['Boş ver.', 'Otobüsü kaçırdım.'], 'en yeni üstte');
  await button(p, 'Otobüsü kaçırdım.').click();
  await dialog(p).getByLabel('İngilizcesi').fill('  ');
  await p.keyboard.press('Enter');
  await dialog(p).getByLabel('İngilizcesi').fill('I missed the bus.');
  await p.keyboard.press('Enter'); // satır açmaz, kaydeder
  await p.getByRole('button', { name: 'Otobüsü kaçırdım. I missed the bus.' }).waitFor();
  await button(p, 'Boş ver.').click();
  await dialog(p).getByRole('button', { name: 'Vazgeç' }).click();
  await button(p, 'Boş ver.').click();
  await dialog(p).getByRole('button', { name: 'Sil' }).click();
  await expectText(p, 'Hepsi çevrildi.');
  assert.equal(await button(p, 'Boş ver.').count(), 0);
  assert.equal(await link(p, 'Çevirt').count(), 0);
  assert.deepEqual(await dataOf(p, 'capture_drop'), [{ id: 'tel-5' }]);
  assert.deepEqual(await dataOf(p, 'captured'), [{ code: null, items: [{ id: 'tel-4', tr: 'Otobüsü kaçırdım.', en: 'I missed the bus.', alts: [], note: '' }] }]);
});

test('a translation can be read, corrected and removed', async () => {
  const sooner = ev('captured', { code: null, items: [{ id: 'tel-1', tr: 'Eyvallah.', en: 'Thanks, man.', alts: [], note: '' }] }, '2027-01-03');
  const p = await open({ route: 'yakala', events: [BUS, sooner, DONE] });
  await expectText(p, 'Thanks, man.');
  assert.deepEqual(await p.locator('.lists b').allInnerTexts(), ['I missed the bus.', 'Thanks, man.'], 'en yeni üstte');
  const row = (en) => p.getByRole('button', { name: `Otobüsü kaçırdım. ${en}` });
  await row('I missed the bus.').click();
  await dialog(p).getByText('I missed my bus.').waitFor();
  await dialog(p).getByText('kaçırmak burada "miss" olur.').waitFor();
  await dialog(p).getByLabel('İngilizcesi').fill('I just missed the bus.');
  await dialog(p).getByRole('button', { name: 'Kaydet' }).click();
  await row('I just missed the bus.').waitFor();
  assert.deepEqual((await dataOf(p, 'captured')).at(-1), { code: null, items: [{ id: 'tel-4', tr: 'Otobüsü kaçırdım.', en: 'I just missed the bus.', alts: ['I missed my bus.'], note: 'kaçırmak burada "miss" olur.' }] });
  await row('I just missed the bus.').click();
  await dialog(p).getByRole('button', { name: 'Sil' }).click();
  await row('I just missed the bus.').waitFor({ state: 'detached' });
  await link(p, 'Bugün').click();
  await button(p, 'Bunu İngilizce söyle').click();
  await p.getByRole('heading', { name: 'Eyvallah.' }).waitFor();
  await button(p, 'Sesli söyledim').click();
  await button(p, 'Aynı').click();
  await p.getByRole('heading', { name: 'Onu çocukluğumdan beri tanıyorum.' }).waitFor();
});

test('once a week Today reminds of the sentences that wait', async () => {
  const p = await open({ at: '2027-01-09T10:00', events: [BUS, FORGET] });
  await button(p, 'Bunu İngilizce söyle').waitFor();
  assert.equal(await button(p, 'Yakaladıklarınızı çevirtin').count(), 0);
  await p.clock.fastForward('24:00:00');
  await expectText(p, '2 cümle bekliyor.');
  await button(p, 'Yakaladıklarınızı çevirtin').click();
  await button(p, 'İstemi kopyala').waitFor();
  await button(p, 'Kapat').click();
  await button(p, 'Yakaladıklarınızı çevirtin').waitFor();
});

test('a word can be added while the day goes on', async () => {
  const p = await open({ route: 'yakala' });
  await button(p, 'Kelime ekle').click();
  await dialog(p).getByLabel('Kelime', { exact: true }).fill('dense');
  await dialog(p).getByLabel('Türkçesi').click();
  await p.waitForFunction(() => document.querySelector('dialog [name=tr]').value === 'yoğun, sık');
  await dialog(p).getByRole('button', { name: 'Kaydet' }).click();
  await expectText(p, 'dense kartlara eklendi.');
  assert.equal(await dialog(p).count(), 0);
  assert.deepEqual(await dataOf(p, 'word_add'), [{ w: 'dense', tr: 'yoğun, sık', ex: '' }]);
});

test('what is being typed stays when the other device sends a sentence', async () => {
  const p = await open({ route: 'yakala' });
  await turkish(p).fill('Yarım kalan cüm');
  await arrive(p, BUS);
  await button(p, 'Otobüsü kaçırdım.').waitFor();
  await link(p, 'Yakala').click();
  assert.equal(await turkish(p).inputValue(), 'Yarım kalan cüm', 'açık sekmeye dokunmak da silmez');
});

test('the small tip on Today changes every day', async () => {
  const p = await open();
  await expectText(p, 'Gün içinde deneyin');
  const tip = () => p.locator('.tip').innerText();
  const today = await tip();
  await p.clock.fastForward('24:00:00');
  await p.waitForFunction((old) => document.querySelector('.tip')?.innerText !== old, today);
  assert.notEqual(await tip(), today);
  await expectNoText(p, 'undefined');
});
