import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KEY, loadScript, serveScript } from '../_gas.mjs';
import { ev } from '../_helpers.mjs';
import { FIXTURES } from '../fixtures/content.mjs';
import { breakStore, button, eventsOf, expectNoText, expectText, link, openApp, report, slowStore, STARTED } from './_app.mjs';

const AI_KEY = 'AQ.gizli-anahtar_0123456789';
const GEMINI = 'Gemini\'ye yaptır';
const LIMIT = 'Gemini\'nin ücretsiz sınırı şimdilik doldu.';
const SENTENCE = ev('capture', { tr: 'Otobüsü kaçırdım.', en: '' }, '2027-01-08', '12:00');

const askedIn = ({ options }) => JSON.parse(options.payload).contents[0].parts[0].text;
/** Gemini, istemdeki kodu taşıyan raporu yazar. */
const answers = (script, data) => script.reply((request) => ({
  status: 200, body: { candidates: [{ content: { parts: [{ text: JSON.stringify({ v: 1, code: /"code":"(\w{4})"/.exec(askedIn(request))[1], ...data }) }] } }] },
}));

/** Google tarafına bağlı uygulama; `ai`: orada Gemini anahtarı var. */
async function openLinked(t, { ai = true, script = loadScript(), meta, ...more } = {}) {
  script.kur();
  if (ai) script.post({ op: 'aikey', key: KEY, value: AI_KEY });
  const { url, close } = await serveScript(script);
  t.after(() => close().catch(() => {}));
  const p = await openApp({ at: '2027-01-08T19:00', first: '2027-01-01', weekly: ['write'], events: STARTED, meta: { link: { url, key: KEY }, ...meta }, ...more });
  await p.waitForFunction(() => window.app.synced?.at);
  return { p, script, close };
}
const goTo = (p, route) => p.evaluate((route) => window.app.go(route), route);
const page = (p) => p.getByLabel('Metniniz');
async function startWriting(p, text = 'I am agree with this idea.') {
  await goTo(p, 'calis/write@2027-01-10');
  await page(p).fill(text);
  await button(p, 'Yazdım').click();
  await expectText(p, 'Önce ipucu');
}
const HINTS = { task: 'write-hints', hints: [{ quote: 'am agree', hint_tr: 'agree zaten bir fiil.' }] };

test('one button brings the hints and then the corrections', async (t) => {
  const { p, script } = await openLinked(t);
  await startWriting(p);
  answers(script, HINTS);
  await button(p, GEMINI).click();
  await expectText(p, 'agree zaten bir fiil.');
  await page(p).fill('I agree with this idea.');
  await button(p, 'Düzelttim').click();
  answers(script, { task: 'write', errors: [], better: 'I agree.', good_tr: 'Kısa ve açık.' });
  await button(p, GEMINI).click();
  await expectText(p, 'Kısa ve açık.');
  assert.deepEqual((await eventsOf(p, 'write')).map((e) => e.data.better), ['I agree.']);
  assert.equal(script.state.fetched.length, 2);
  assert.deepEqual([await p.evaluate(() => window.copied), p.errors], [[], []]);
});

test('when the free limit is used up copy and paste still works', async (t) => {
  const { p, script } = await openLinked(t);
  await startWriting(p);
  assert.equal(await button(p, 'İstemi kopyala').isVisible(), false, 'tek düğme varken öbür yol kapalı durur');
  await button(p, 'Araç kullanamıyorum').waitFor();
  script.reply(429, {});
  await button(p, GEMINI).click();
  await expectText(p, LIMIT);
  await expectNoText(p, 'Gemini çalışıyor');
  await button(p, 'İstemi kopyala').click();
  await report(p, HINTS);
  await expectText(p, 'agree zaten bir fiil.');
});

test('captured sentences are translated on the phone with one button', async (t) => {
  const { p, script } = await openLinked(t, { device: 'phone', events: [...STARTED, SENTENCE] });
  await goTo(p, 'yakala/cevir');
  answers(script, { task: 'yakala', items: [{ id: SENTENCE.id, en: 'I missed the bus.', alts: [], note: '' }] });
  await button(p, GEMINI).click();
  await expectText(p, 'I missed the bus.');
  assert.deepEqual((await eventsOf(p, 'captured')).map((e) => e.data.items[0].en), ['I missed the bus.']);
});

test('an answer without a report is not lost silently', async (t) => {
  const { p, script } = await openLinked(t);
  await startWriting(p);
  script.reply(200, { candidates: [{ content: { parts: [{ text: 'Sorry, I cannot do that.' }] } }] });
  await button(p, GEMINI).click();
  await expectText(p, 'Gemini\'nin cevabı okunamadı.');
  answers(script, HINTS);
  await button(p, GEMINI).click();
  await expectText(p, 'agree zaten bir fiil.');
});

test('without a connection the prompt can still be copied', async (t) => {
  const { p, close } = await openLinked(t);
  await close();
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // uygulamaya dönülünce eşitlenir
  await p.waitForFunction(() => window.app.synced.error === 'offline');
  await startWriting(p);
  await button(p, GEMINI).click();
  await expectText(p, 'İnternete bağlanınca yeniden deneyin');
  await button(p, 'İstemi kopyala').click();
});

test('when the device cannot be read the other way stays open', async (t) => {
  const { p } = await openLinked(t);
  await startWriting(p);
  await breakStore(p);
  await button(p, GEMINI).click();
  await expectText(p, 'Bu cihazdaki kayıtlara ulaşılamadı.');
  await button(p, 'İstemi kopyala').click();
  assert.equal(await p.evaluate(() => window.copied.length), 1);
  await breakStore(p, false);
});

test('an answer that comes after the page was left is not used', async (t) => {
  const { p, script } = await openLinked(t);
  await startWriting(p);
  script.reply(429, {});
  await button(p, GEMINI).click();
  await expectText(p, LIMIT);
  let release;
  const waiting = new Promise((resolve) => { release = resolve; });
  answers(script, HINTS);
  await p.route('**/exec', async (route) => {
    if (route.request().postDataJSON().op === 'ai') await waiting;
    await route.continue();
  });
  await button(p, GEMINI).click();
  await expectText(p, 'Gemini çalışıyor');
  await expectNoText(p, LIMIT);
  assert.equal(await p.locator('.direct details').evaluate((el) => el.inert), true, 'aynı rapor iki yoldan gelmesin');
  const written = await slowStore(p);
  await button(p, 'Yazmaya dön').click();
  const answered = p.waitForResponse((r) => r.request().postDataJSON()?.op === 'ai');
  release(); // yazma sayfası gelmeden önce
  await (await answered).finished();
  await page(p).waitFor();
  await written();
  assert.equal(await page(p).inputValue(), 'I am agree with this idea.');
  await expectNoText(p, 'agree zaten bir fiil.');
});

test('a report that is being added is not overtaken by the way without it', async (t) => {
  const { p } = await openLinked(t, { ai: false });
  await startWriting(p);
  await button(p, 'Araç kullanamıyorum').click();
  await page(p).fill('I agree with this idea.');
  await button(p, 'İpucu isteyeceğim').click();
  await button(p, 'İstemi kopyala').click();
  await report(p, { ...HINTS, hints: [] });
  await button(p, 'Düzelttim').click();
  await expectText(p, 'Şimdi doğrusu');
  await button(p, 'İstemi kopyala').click();
  const written = await slowStore(p);
  await report(p, { task: 'write', errors: [], better: 'I agree.', good_tr: 'Kısa ve açık.' });
  await button(p, 'Düzeltmesiz bitir').click();
  await written();
  await expectText(p, 'Kısa ve açık.');
  assert.deepEqual((await eventsOf(p, 'write')).map((e) => e.data.better), ['I agree.']);
  assert.equal((await eventsOf(p, 'task')).length, 1);
});

test('a talk that is being started again is not brought back by the answer', async (t) => {
  const topic = JSON.parse(FIXTURES['content/topics.json']).find((x) => x.id === 't1');
  const told = { topic, step: 'ask', plan: [240, 180, 120], notes: [], rounds: [{ seconds: 240, words: 90, talkMs: 60_000, longPauses: 1 }], text: 'I am agree.', ms: 90_000, errors: [] };
  const { p, script } = await openLinked(t, { weekly: ['talk'], meta: { talk: told } });
  await goTo(p, 'calis/talk@2027-01-10');
  let release;
  const waiting = new Promise((resolve) => { release = resolve; });
  answers(script, { task: 'talk', errors: [{ said: 'I am agree', fix: 'I agree', type: 'verb', tip_tr: '' }] });
  await p.route('**/exec', async (route) => {
    if (route.request().postDataJSON().op === 'ai') await waiting;
    await route.continue();
  });
  await button(p, GEMINI).click();
  await button(p, 'Baştan başla').click();
  const written = await slowStore(p);
  const answered = p.waitForResponse((r) => r.request().postDataJSON()?.op === 'ai');
  await p.getByRole('dialog').getByRole('button', { name: 'Baştan başla' }).click();
  release();
  await (await answered).finished();
  await button(p, 'A trip that went wrong').waitFor();
  await written();
  assert.deepEqual([await p.evaluate(() => window.app.store.meta('talk')), p.errors], [null, []]);
  await button(p, 'A trip that went wrong').waitFor();
});

test('a photo needs another tool, the second request does not', async (t) => {
  const { p } = await openLinked(t);
  await goTo(p, 'calis/write@2027-01-10');
  await button(p, 'Kâğıda yazacağım').click();
  await button(p, 'Yazdım').click();
  await button(p, 'İstemi kopyala').click();
  await expectNoText(p, GEMINI);
  await report(p, { task: 'write-hints', text: 'I am agree.', hints: [] });
  await button(p, 'Düzelttim').click();
  await button(p, GEMINI).waitFor();
});

test('conversations and the level test are left to the tool you choose', async (t) => {
  const answered = { set: 'full', answers: [{ id: 'w1', text: 'Hello.' }, { id: 'w2', text: 'I think so.' }], ready: true };
  const { p } = await openLinked(t, { weekly: ['chat'], meta: { 'level-writing': answered } });
  await goTo(p, 'calis/chat@2027-01-10');
  await button(p, 'A trip that went wrong').click();
  await button(p, 'İstemi kopyala').waitFor();
  await expectNoText(p, GEMINI);
  await goTo(p, 'sinav/yazma');
  await expectText(p, 'Puan 1 / 2');
  await expectNoText(p, GEMINI);
});

test('without a key nothing new is shown', async (t) => {
  const { p } = await openLinked(t, { ai: false });
  await startWriting(p);
  await button(p, 'İstemi kopyala').waitFor();
  await expectNoText(p, GEMINI);
});

// --- Ayarlar > Gemini anahtarı

const saveKey = async (p, value = AI_KEY) => {
  await p.getByLabel('Anahtar', { exact: true }).fill(value);
  await button(p, 'Anahtarı kaydet').click();
};
async function openSettings(t, more) {
  const opened = await openLinked(t, { ai: false, ...more });
  await goTo(opened.p, 'ayarlar');
  return opened;
}
const hasKey = (script) => script.post({ op: 'sync', key: KEY, dev: 'x', since: 0, events: [] }).ai;
/** Tarayıcının bu uygulama için sakladığı her şey. */
const keptOn = (p) => p.evaluate(async () => {
  const [{ name }] = await indexedDB.databases();
  const db = await new Promise((resolve) => { indexedDB.open(name).onsuccess = (event) => resolve(event.target.result); });
  const all = [...db.objectStoreNames].map((store) => new Promise((resolve) => {
    db.transaction(store).objectStore(store).getAll().onsuccess = (event) => resolve(event.target.result);
  }));
  return JSON.stringify([await Promise.all(all), { ...localStorage }, { ...sessionStorage }]);
});

test('the key is tried once and never stays on the device', async (t) => {
  const { p, script } = await openSettings(t);
  await expectText(p, 'Google ürünlerini geliştirmek için kullanabilir');
  script.reply(200, { candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] });
  await saveKey(p, ` ${AI_KEY} `);
  await expectText(p, 'Gemini hazır');
  assert.deepEqual(script.state.fetched.map((x) => x.options.headers['x-goog-api-key']), [AI_KEY]);
  assert.equal(await p.evaluate(() => window.app.ai), true);
  const kept = await keptOn(p);
  assert.ok(kept.includes('pc') && !kept.includes(AI_KEY));
  await p.reload();
  await expectText(p, 'Gemini hazır');
});

test('a key that Google refuses is not kept', async (t) => {
  const { p, script } = await openSettings(t);
  script.reply(400, { error: { message: 'API key not valid. Please pass a valid API key.' } });
  await saveKey(p);
  await expectText(p, 'Google bu anahtarı kabul etmedi.');
  assert.deepEqual([hasKey(script), await p.getByLabel('Anahtar', { exact: true }).inputValue()], [false, AI_KEY]);
  await saveKey(p, 'başka bir metin');
  await expectText(p, 'Bu bir Gemini anahtarına benzemiyor.');
  assert.equal(script.state.fetched.length, 1);
});

test('a key being typed is not lost when the devices sync', async (t) => {
  const { p } = await openSettings(t);
  await p.getByLabel('Anahtar', { exact: true }).fill('AQ.yarim');
  await p.evaluate(() => window.app.sync.now());
  assert.equal(await p.getByLabel('Anahtar', { exact: true }).inputValue(), 'AQ.yarim');
});

test('a key is kept although Gemini is busy at that moment', async (t) => {
  const { p, script } = await openSettings(t);
  script.reply(503, {});
  await saveKey(p);
  await expectText(p, 'Gemini hazır');
  assert.equal(hasKey(script), true);
});

test('the key can be taken away', async (t) => {
  const { p, script } = await openSettings(t, { ai: true });
  await button(p, 'Anahtarı kaldır').click();
  await p.getByLabel('Anahtar', { exact: true }).waitFor();
  assert.deepEqual([hasKey(script), await p.evaluate(() => window.app.ai)], [false, false]);
});

test('an old Google side has to be renewed first', async (t) => {
  const script = loadScript();
  const { doPost } = script;
  script.doPost = (request) => { // `ai` işini bilmeyen sürüm
    const { op } = JSON.parse(request.postData.contents);
    if (op.startsWith('ai')) return { text: '{"ok":false,"error":"bad"}' };
    const { ai, ...rest } = JSON.parse(doPost(request).text);
    return { text: JSON.stringify(rest) };
  };
  const { p } = await openSettings(t, { script });
  await expectText(p, 'Google tarafınız eski sürüm.');
  assert.equal(await p.getByLabel('Anahtar', { exact: true }).count(), 0);
  await link(p, 'Kurulum adımları').last().click();
  await expectText(p, 'Kurulumu yeniden çalıştırın');
});

test('without a link the settings say what comes first', async () => {
  const p = await openApp({ route: 'ayarlar', events: STARTED });
  await expectText(p, 'Önce eşitlemeyi kurun.');
  await expectNoText(p, 'Anahtarı kaydet');
});
