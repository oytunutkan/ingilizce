import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from '../_helpers.mjs';
import { openApp, arrive, breakStore, button, expectText, expectNoText, eventsOf, linesOf, settled, until, DUE, LEVELS, STARTED } from './_app.mjs';

const TUESDAY = '2027-01-12T09:00';
const SUNDAY = '2027-01-17T10:00';
const SHORT = 'Kısa sürüm (5 dakikalık metin)';
const SUMMARY = 'A river moved away. The town had to follow it.';
const readOn = (...ids) => ids.map((id) => ev('read', { id, right: 3, total: 4, summary: 'It was short. I liked it.' }, '2027-01-08'));

/** Okuma ekranı; bu haftanın görevi 17 Ocak'ta biter. */
async function openRead({ events = [], ...more } = {}) {
  const p = await openApp({ at: TUESDAY, first: '2027-01-17', weekly: ['read'], events: [...STARTED, ...events], ...more });
  await p.evaluate(() => window.app.go('calis/read'));
  await p.locator('.passage').waitFor({ state: 'attached' });
  return p;
}
const dataOf = async (p, type) => (await eventsOf(p, type)).map((e) => e.data);
const kept = (p) => p.evaluate(() => window.app.store.meta('read'));
const keptShort = (p) => p.evaluate(() => window.app.store.meta('read-short'));
const choose = (p, name) => p.getByRole('radio', { name, exact: true }).check();
/** Soruların hepsinde ilk şıkkı seçer. */
const chooseFirst = async (p, name, count) => { for (let n = 1; n <= count; n++) await choose(p, `${name} ${n} first`); };
/** Bir metni baştan sona bitirir. */
async function finishText(p, name, count, action = 'Metni bitir') {
  await chooseFirst(p, name, count);
  await button(p, 'Cevapları göster').click();
  await p.getByLabel('Kısa özet').fill(SUMMARY);
  await button(p, action).click();
}
/** Uygulamayı kapatıp okumayı yeniden açar. */
async function reopen(p) {
  await p.reload();
  await p.waitForFunction(() => window.app?.ready);
  await p.evaluate(() => window.app.go('calis/read'));
  await p.locator('.passage').waitFor({ state: 'attached' });
}

test('a tapped word shows its meaning and becomes a card with its sentence', async () => {
  const p = await openRead({ device: 'phone' });
  await button(p, 'abandoned').click();
  await expectText(p, 'terk etmek');
  await button(p, 'Karta ekle').click();
  await settled(p);
  assert.deepEqual(await dataOf(p, 'word_add'), [{ w: 'abandon', tr: 'terk etmek', ex: 'They abandoned the town in spring.' }]);
  await expectText(p, 'Kartlarınızda');
  assert.equal(await button(p, 'Karta ekle').count(), 0);
  assert.deepEqual(p.errors, []);
});

test('a text ends with a two-sentence summary', async () => {
  const p = await openRead();
  await expectNoText(p, 'Kısa özet');
  await chooseFirst(p, 'Town', 5);
  await choose(p, 'Town 6 second');
  await button(p, 'Cevapları göster').click();
  await expectText(p, '6 sorudan 5 doğru');
  await expectText(p, 'The moving town için 6. açıklama.');
  await expectText(p, 'Süre: 1 dakika.');
  const FEW = 'En az iki cümle yazın, her cümlede en az üç sözcük olsun.';
  await expectNoText(p, FEW);
  await p.getByLabel('Kısa özet').fill('A town moved. I agree.');
  await button(p, 'Metni bitir').click();
  await expectText(p, FEW);
  assert.equal(await p.evaluate(() => document.activeElement.value), 'A town moved. I agree.');
  await p.getByLabel('Kısa özet').fill(`  ${SUMMARY}\n`);
  await expectNoText(p, FEW);
  await button(p, 'Metni bitir').click();
  await settled(p);
  assert.deepEqual(await dataOf(p, 'read'), [{ id: 'i1', right: 5, total: 6, summary: SUMMARY }]);
});

test('empty answers are asked once', async () => {
  const p = await openRead();
  await chooseFirst(p, 'Town', 4);
  await button(p, 'Cevapları göster').click();
  await expectText(p, '2 soru boş');
  await button(p, 'Sorulara dön').click();
  await choose(p, 'Town 5 first');
  await button(p, 'Cevapları göster').click();
  await button(p, 'Devam et').click();
  await expectText(p, '6 sorudan 5 doğru');
});

test('words outside the lists and phrases have their meaning, names are not touched', async () => {
  const p = await openRead();
  await button(p, 'hungry').click();
  await expectText(p, 'aç');
  await button(p, 'give up').click();
  await expectText(p, 'vazgeçmek');
  await expectNoText(p, 'terk etmek');
  await button(p, 'Karta ekle').click();
  await settled(p);
  assert.deepEqual(await dataOf(p, 'word_add'), [{ w: 'give up', tr: 'vazgeçmek', ex: 'Emma was hungry on the riverbank, but she did not give up.' }]);
  await button(p, 'riverbank').click();
  await expectText(p, 'ırmak kıyısı');
  assert.equal(await button(p, 'Emma').count(), 0);
  assert.equal(await button(p, 'up').count(), 0, 'kalıbın kelimeleri tek düğmedir');
});

test('a phrase in another form becomes a card in its own form', async () => {
  const p = await openRead({ events: readOn('i1', 't1') });
  await button(p, 'abandoned ship').click();
  await expectText(p, 'gemiyi terk etmek');
  await button(p, 'Karta ekle').click();
  await settled(p);
  assert.deepEqual(await dataOf(p, 'word_add'), [{ w: 'abandon ship', tr: 'gemiyi terk etmek', ex: 'Nobody was eager to pay more, so they abandoned ship.' }]);
});

test('the dictionary holds every list, the text has the last word', async () => {
  const p = await openRead();
  const found = await p.evaluate(async () => {
    const files = { 'words/index.json': { N1: ['one'], N2: ['two'], N3: ['three'], A: ['four'] }, 'words/forms.json': { ones: 'one' }, 'gloss.json': { bank: 'banka', tide: 'gelgit' } };
    const { loadWords } = await import('/js/ui/gloss.js');
    const { gloss, has, irregular } = await loadWords({ content: { loadJson: async (path) => files[path] } }, { bank: 'kıyı' });
    return { gloss, irregular, listed: ['one', 'two', 'three', 'four', 'five'].filter(has) };
  });
  assert.deepEqual(found, { gloss: { bank: 'kıyı', tide: 'gelgit' }, irregular: { ones: 'one' }, listed: ['one', 'two', 'three', 'four'] });
});

test('a word that already has a card says so', async () => {
  const p = await openRead({ events: [...DUE('abandon'), ev('card_known', { w: 'crew' }, '2027-01-05')] });
  await button(p, 'abandoned').click();
  await expectText(p, 'Kartlarınızda');
  assert.equal(await button(p, 'Karta ekle').count(), 0);
  await button(p, 'crew').click();
  await button(p, 'Karta ekle').waitFor(); // "zaten biliyorum" denen kelime yeniden istenebilir
  await expectNoText(p, 'Kartlarınızda');
});

test('a form of two words shows both', async () => {
  const p = await openRead({ events: readOn('i1') });
  await button(p, 'grains').click();
  await expectText(p, 'tahıl; tane');
  await expectText(p, 'ekip, mürettebat');
  assert.equal(await button(p, 'Karta ekle').count(), 2);
});

test('the most common words have a meaning too', async () => {
  const p = await openRead();
  await button(p, 'the').first().click();
  await expectText(p, 'belirli bir şeyden söz ederken');
});

test('the first text says that its words can be tapped', async () => {
  const HINT = 'Kelimeye dokunun, Türkçesi açılır.';
  const p = await openRead();
  await expectText(p, HINT);
  const later = await openRead({ events: readOn('t1') });
  await expectNoText(later, HINT);
});

test('a word without a meaning opens the form with its sentence', async () => {
  const p = await openRead();
  await button(p, 'spring').click();
  await expectText(p, 'Sözlükte yok.');
  await button(p, 'Karta ekle').click();
  assert.equal(await p.getByLabel('Kelime', { exact: true }).inputValue(), 'spring');
  assert.equal(await p.getByLabel('Örnek cümle').inputValue(), 'They abandoned the town in spring.');
  await p.getByLabel('Türkçesi').fill('ilkbahar');
  await button(p, 'Kaydet').click();
  await expectText(p, 'Kartlarınızda');
  assert.deepEqual(await dataOf(p, 'word_add'), [{ w: 'spring', tr: 'ilkbahar', ex: 'They abandoned the town in spring.' }]);
});

test('an ending is not cut off from its hyphen', async () => {
  const p = await openRead();
  await p.route('**/content/gloss.json', (route) => route.fulfill({ json: { hungry: 'aç, -e aç (-in için)' } }));
  await reopen(p);
  await button(p, 'hungry').click();
  assert.deepEqual(await linesOf(p.locator('.gloss p')), ['hungry', 'aç,', '-e', 'aç', '(-in', 'için)']);
});

test('a meaning that cannot be loaded can be written by hand', async () => {
  const p = await openRead();
  await p.route('**/content/words/n3-1.json', (route) => route.abort());
  await button(p, 'abandoned').click();
  await expectText(p, 'Sözlükte yok.');
  await button(p, 'Karta ekle').click();
  assert.equal(await p.getByLabel('Kelime', { exact: true }).inputValue(), 'abandon');
  await button(p, 'Vazgeç').click();
  await button(p, 'Karta ekle').waitFor();
  assert.deepEqual(await dataOf(p, 'word_add'), []);
});

test('the word asked last is shown when an earlier answer is slow', async () => {
  const p = await openRead();
  let send;
  const held = new Promise((resolve) => { send = resolve; });
  await p.route('**/content/words/n3-1.json', async (route) => { await held; await route.continue(); });
  await button(p, 'abandoned').click();
  await button(p, 'the').first().click();
  await expectText(p, 'belirli bir şeyden söz ederken');
  send();
  await p.evaluate(() => window.app.content.loadWord('abandon'));
  await expectNoText(p, 'terk etmek');
  assert.deepEqual(await p.locator('.words [aria-pressed=true]').allTextContents(), ['the']);
});

test('a word is heard when it is asked', async () => {
  const p = await openRead();
  await button(p, 'abandoned').click();
  await button(p, 'abandon, dinle').click();
  assert.deepEqual(await p.evaluate(() => window.spoken), ['abandon']);
});

test('tapping again or beside the words closes the meaning', async () => {
  const p = await openRead();
  const word = button(p, 'abandoned');
  await word.click();
  await expectText(p, 'terk etmek');
  assert.equal(await word.getAttribute('aria-pressed'), 'true');
  await word.click();
  await expectNoText(p, 'terk etmek');
  assert.equal(await word.getAttribute('aria-pressed'), 'false');
  await word.click();
  await expectText(p, 'terk etmek');
  await p.getByRole('heading', { name: 'The moving town' }).click();
  await expectNoText(p, 'terk etmek');
  await word.click();
  await button(p, 'Sözlüğü kapat').click();
  await expectNoText(p, 'terk etmek');
});

test('a double click selects the word and leaves its meaning open', async () => {
  const p = await openRead();
  await button(p, 'abandoned').dblclick();
  await expectText(p, 'terk etmek');
  assert.equal((await p.evaluate(() => String(getSelection()))).trim(), 'abandoned');
});

test('Escape closes the form first, then the meaning, and goes back to the word', async () => {
  const p = await openRead();
  await button(p, 'spring').click();
  await button(p, 'Karta ekle').click();
  await p.getByLabel('Türkçesi').waitFor();
  await p.keyboard.press('Escape');
  await p.getByLabel('Türkçesi').waitFor({ state: 'detached' });
  await expectText(p, 'Sözlükte yok.');
  await p.keyboard.press('Escape');
  await expectNoText(p, 'Sözlükte yok.');
  assert.equal(await p.evaluate(() => document.activeElement.textContent), 'spring');
});

test('Escape closes the meaning wherever the focus is', async () => {
  const p = await openRead();
  await button(p, 'abandoned').click();
  await expectText(p, 'terk etmek');
  await button(p, 'Cevapları göster').focus();
  await p.keyboard.press('Escape');
  await expectNoText(p, 'terk etmek');
  assert.equal(await p.evaluate(() => document.activeElement.textContent), 'abandoned');
  await button(p, 'Cevapları göster').focus();
  await p.keyboard.press('Escape');
  assert.equal(await p.evaluate(() => document.activeElement.textContent), 'Cevapları göster', 'kapalıyken odak yerinde kalır');
});

test('with the keyboard the text is one stop, arrows go from word to word', async () => {
  const p = await openRead();
  const focused = () => p.evaluate(() => document.activeElement.textContent);
  const stops = () => p.locator('.words [tabindex="0"]').allTextContents();
  assert.deepEqual(await stops(), ['They']);
  await button(p, 'They').focus();
  await p.keyboard.press('ArrowRight');
  assert.equal(await focused(), 'abandoned');
  assert.deepEqual(await stops(), ['abandoned']);
  await p.keyboard.press('Enter');
  await expectText(p, 'terk etmek');
  await p.keyboard.press('Tab');
  assert.equal(await p.evaluate(() => document.activeElement.closest('.gloss') !== null), true, 'sözlük metinden sonraki duraktır');
  await p.keyboard.press('Shift+Tab');
  assert.equal(await focused(), 'abandoned');
  await p.keyboard.press('Escape');
  await expectNoText(p, 'terk etmek');
  assert.equal(await focused(), 'abandoned');
  await p.keyboard.press('ArrowLeft');
  await p.keyboard.press('ArrowLeft');
  assert.equal(await focused(), 'They');
  await p.keyboard.press(' ');
  await expectText(p, 'Sözlükte yok.');
});

test('the space bar opens the meaning and does not scroll the text', async () => {
  const p = await openRead({ viewport: { width: 1280, height: 300 } });
  await button(p, 'They').focus();
  const place = () => p.locator('.passage').evaluate((el) => el.scrollTop);
  await p.keyboard.press(' ');
  await expectText(p, 'Sözlükte yok.');
  const before = await place();
  await button(p, 'They').focus();
  await p.keyboard.press(' ');
  await p.waitForTimeout(300); // kayma sonradan başlar
  assert.equal(await place(), before);
});

test('a text of the exam has a clock that does not stop the work', async () => {
  const p = await openRead();
  await expectText(p, '15:00');
  await p.clock.runFor(60_000);
  await expectText(p, '14:00');
  await p.clock.fastForward(15 * 60_000);
  await p.clock.runFor(1000);
  await expectText(p, '+1:01');
  await chooseFirst(p, 'Town', 6);
  await button(p, 'Cevapları göster').click();
  await expectText(p, '6 sorudan 6 doğru');
  await expectText(p, 'Süre: 16 dakika. Sınavda bu uzunlukta bir metne 15 dakika düşer.');
  await p.clock.runFor(60_000);
  assert.equal(await p.locator('[role=timer]').count(), 0);
});

test('a normal text has no clock', async () => {
  const p = await openRead({ events: readOn('i1') });
  await expectText(p, 'Trains question 1');
  assert.equal(await p.locator('[role=timer]').count(), 0);
  await chooseFirst(p, 'Trains', 4);
  await button(p, 'Cevapları göster').click();
  await expectText(p, '4 sorudan 4 doğru');
  await expectNoText(p, 'Süre:');
});

test('two texts make one sitting', async () => {
  const p = await openRead();
  await expectText(p, 'Metin 1 / 2');
  await finishText(p, 'Town', 6);
  await expectText(p, 'Metin 2 / 2');
  await expectText(p, 'Trains question 1');
  assert.deepEqual(await dataOf(p, 'task'), []);
  await finishText(p, 'Trains', 4);
  await expectText(p, 'Done.');
  await expectText(p, '2 texts, 1 minute.');
  assert.deepEqual((await dataOf(p, 'read')).map((x) => x.id), ['i1', 't1']);
  assert.deepEqual((await dataOf(p, 'task')).map((x) => [x.occ, x.kind]), [['read@2027-01-17', 'full']]);
  assert.equal(await kept(p) ?? null, null);
  await button(p, 'Bir metin daha').click();
  await expectText(p, 'Bread question 1');
});

test('the text nearest to the reading level comes first', async () => {
  const p = await openRead({ events: [...readOn('i1'), ...LEVELS({ reading: 'B2' })] });
  await expectText(p, 'Bread question 1');
});

test('a closed sitting goes on where it was left', async () => {
  const p = await openRead();
  await choose(p, 'Town 1 second');
  await p.clock.runFor(120_000);
  await until(() => kept(p), (state) => state?.left < 13.1 * 60_000);
  await reopen(p);
  // iPhone motoru sayfa kapanırken başlayan yazmayı bitirmez: en çok son 15 saniye yitirilir.
  const [minutes, seconds] = (await p.getByRole('timer').innerText()).split(':').map(Number);
  const left = minutes * 60 + seconds;
  assert.ok(left > 765 && left <= 781, `${left} saniye`);
  assert.ok(await p.getByRole('radio', { name: 'Town 1 second' }).isChecked());
  await button(p, 'Cevapları göster').click();
  await button(p, 'Devam et').click();
  await until(() => kept(p), (state) => state?.step === 'answers');
  await p.getByLabel('Kısa özet').fill('A river moved');
  await until(() => kept(p), (state) => state?.summary === 'A river moved');
  await reopen(p);
  await expectText(p, '6 sorudan 0 doğru');
  assert.equal(await p.getByLabel('Kısa özet').inputValue(), 'A river moved');
  await expectText(p, 'Metin 1 / 2');
});

test('a text left while it was loading does not write over the next one', async () => {
  const p = await openRead();
  await p.evaluate(() => { for (const route of ['bugun', 'calis/read', 'bugun', 'calis/read']) window.app.go(route); }); // ikincisi gelmeden geri dönülmüş
  await chooseFirst(p, 'Town', 6);
  await button(p, 'Cevapları göster').click();
  await p.getByLabel('Kısa özet').fill(SUMMARY);
  await until(() => kept(p), (state) => state?.summary === SUMMARY);
  await p.clock.runFor(16_000);
  await settled(p);
  const { step, summary } = await kept(p);
  assert.deepEqual([step, summary], ['answers', SUMMARY]);
});

test('a text finished on the other device is not offered half done', async () => {
  const p = await openRead();
  await choose(p, 'Town 1 first');
  await until(() => kept(p), (state) => state?.answers?.[0] === 0);
  await p.evaluate(() => window.app.go('bugun'));
  await p.locator('.today').waitFor();
  await arrive(p, ev('read', { id: 'i1', right: 6, total: 6, summary: SUMMARY }, '2027-01-12', '09:30'));
  await p.clock.setFixedTime(new Date('2027-01-12T10:00:00+03:00'));
  await p.evaluate(() => window.app.go('calis/read'));
  await expectText(p, 'Trains question 1');
});

test('a half-read text that is no longer in the app gives way to the next one', async () => {
  const p = await openRead({ meta: { read: { ids: ['x9', 't1'], at: 0, began: 0, step: 'ask', answers: null, left: 60_000, summary: '' } } });
  await expectText(p, 'Town question 1');
  assert.deepEqual(p.errors, []);
});

test('on the last day one normal text is enough, and it is not one that waits in the full version', async () => {
  const p = await openRead({ at: SUNDAY });
  await button(p, SHORT).click();
  await expectText(p, 'Bread question 1');
  assert.deepEqual((await kept(p)).ids, ['i1', 't1']);
  await p.locator('.bar').getByText('Okuma', { exact: true }).waitFor();
  assert.equal(await button(p, SHORT).count(), 0);
  await finishText(p, 'Bread', 4, 'Kısa sürümü bitir');
  await expectText(p, 'Done, short version.');
  await expectText(p, '1 text, 1 minute.');
  assert.equal(await button(p, 'Bir metin daha').count(), 0);
  assert.deepEqual((await dataOf(p, 'task')).map((x) => [x.occ, x.kind]), [['read@2027-01-17', 'short']]);
  assert.deepEqual((await dataOf(p, 'read')).map((x) => x.id), ['t2']);
  await reopen(p);
  await expectText(p, 'Metin 1 / 2');
  await expectText(p, 'Town question 1');
});

test('a short version left half done goes on where it was, the full one can still be chosen', async () => {
  const p = await openRead({ at: SUNDAY });
  await button(p, SHORT).click();
  await expectText(p, 'Bread question 1');
  await chooseFirst(p, 'Bread', 4);
  await until(() => keptShort(p), (state) => state?.answers?.[3] === 0);
  await reopen(p);
  await expectText(p, 'Bread question 1');
  assert.ok(await p.getByRole('radio', { name: 'Bread 4 first', exact: true }).isChecked());
  await button(p, 'Tam sürümü yapacağım').click();
  await expectText(p, 'Town question 1');
  await button(p, SHORT).click();
  await button(p, 'Cevapları göster').click();
  await p.getByLabel('Kısa özet').fill('Bread was cheap');
  await until(() => keptShort(p), (state) => state?.summary === 'Bread was cheap');
  await reopen(p);
  assert.equal(await p.getByLabel('Kısa özet').inputValue(), 'Bread was cheap');
  await p.getByLabel('Kısa özet').fill(SUMMARY);
  await button(p, 'Kısa sürümü bitir').click();
  await expectText(p, 'Done, short version.');
  await reopen(p);
  await expectText(p, 'Town question 1');
  assert.equal(await keptShort(p) ?? null, null);
});

test('a short version left in an earlier week does not come by itself', async () => {
  const p = await openRead({ at: SUNDAY, meta: { 'read-short': { ids: ['t2'], at: 0, occ: 'read@2027-01-10', began: 0, step: 'ask', answers: [1, null, null, null], left: 900_000, summary: '' } } });
  await expectText(p, 'Town question 1');
  await button(p, SHORT).click();
  assert.ok(await p.getByRole('radio', { name: 'Bread 1 second', exact: true }).isChecked());
});

test('the lock opens the version that was asked for', async () => {
  const locked = () => openApp({ at: '2027-01-18T10:00', first: '2027-01-17', weekly: ['read'], events: STARTED });
  const p = await locked();
  await button(p, SHORT).click();
  await expectText(p, 'Trains question 1');
  await choose(p, 'Trains 1 second');
  await until(() => keptShort(p), (state) => state?.answers?.[0] === 1);
  await button(p, 'Kapat').click();
  await button(p, 'Tam sürüm (30 dk)').click();
  await expectText(p, 'Town question 1');
  await button(p, 'Kapat').click();
  await button(p, SHORT).click();
  assert.ok(await p.getByRole('radio', { name: 'Trains 1 second', exact: true }).isChecked());
  await finishText(p, 'Trains', 4, 'Kısa sürümü bitir');
  await expectText(p, 'Done, short version.');
  assert.deepEqual((await dataOf(p, 'task')).map((x) => [x.occ, x.kind]), [['read@2027-01-17', 'short']]);
});

test('the short version is a normal text even when all of them have been read', async () => {
  const p = await openRead({ at: SUNDAY, events: readOn('t1', 't2') });
  await expectText(p, 'Town question 1');
  await button(p, SHORT).click();
  await expectText(p, 'Bread question 1'); // en eskisi tam sürümün ikinci metnidir
});

test('on the last day the second text may be left', async () => {
  const p = await openRead({ at: SUNDAY });
  await finishText(p, 'Town', 6);
  await expectText(p, 'Trains question 1');
  assert.equal(await button(p, SHORT).count(), 0);
  await button(p, 'Kısa sürümü bitir').click();
  await p.locator('.today').waitFor();
  assert.deepEqual((await dataOf(p, 'task')).map((x) => x.kind), ['short']);
  assert.equal(await kept(p) ?? null, null);
});

test('before the last day there is no short version', async () => {
  const p = await openRead();
  assert.equal(await button(p, SHORT).count(), 0);
  await finishText(p, 'Town', 6);
  await expectText(p, 'Trains question 1');
  assert.equal(await button(p, 'Kısa sürümü bitir').count(), 0);
});

test('what was read can be opened again with its summary', async () => {
  const p = await openRead({ events: readOn('i1', 't1') });
  await expectText(p, 'Bread question 1');
  await p.getByText('Okuduklarınız').click();
  await button(p, 'Old trains').click();
  await expectText(p, 'It was short. I liked it.');
  await button(p, 'grains').click();
  await expectText(p, 'tahıl; tane');
  await button(p, 'Geri').click();
  await expectText(p, 'Bread question 1');
});

test('the list of read texts is newest first, each with its last summary', async () => {
  const again = ev('read', { id: 'i1', right: 6, total: 6, summary: 'I read it again. It was easier.' }, '2027-01-10');
  const p = await openRead({ events: [...readOn('i1', 't1', 't2'), again] });
  await p.getByText('Okuduklarınız').click();
  assert.deepEqual(await p.locator('.own li').allTextContents(), ['The moving town', 'Cheap bread', 'Old trains']);
  await button(p, 'The moving town').click();
  await expectText(p, 'I read it again. It was easier.');
  await expectNoText(p, 'It was short. I liked it.');
});

test('the clock waits while another text is open', async () => {
  const p = await openRead({ at: SUNDAY, events: readOn('t1') });
  await p.clock.runFor(60_000);
  await expectText(p, '14:00');
  await p.getByText('Okuduklarınız').click();
  await button(p, 'Old trains').click();
  await expectText(p, 'It was short. I liked it.');
  await p.clock.runFor(5 * 60_000);
  await button(p, 'Geri').click();
  await expectText(p, '14:00');
  await button(p, SHORT).click();
  await expectText(p, 'Trains question 1');
  await expectNoText(p, 'Okuduklarınız');
  await p.clock.runFor(5 * 60_000);
  await reopen(p);
  await expectText(p, '14:00');
});

test('on the phone the text and the questions take turns', async () => {
  const p = await openRead({ device: 'phone' });
  await expectNoText(p, 'Town question 1');
  assert.equal(await button(p, 'Cevapları göster').count(), 0);
  await button(p, 'Sorulara geç').click();
  await expectText(p, 'Town question 1');
  await expectNoText(p, 'They');
  await chooseFirst(p, 'Town', 6);
  await button(p, 'Metne dön').click();
  await button(p, 'abandoned').waitFor();
  await button(p, 'Sorulara geç').click();
  await button(p, 'Cevapları göster').click();
  await expectText(p, '6 sorudan 6 doğru');
  await button(p, 'Metne dön').click();
  await button(p, 'abandoned').waitFor();
  await button(p, 'Cevaplara dön').click();
  await p.getByLabel('Kısa özet').fill(SUMMARY);
  await button(p, 'Metni bitir').click();
  await button(p, 'grains').waitFor();
});

test('on the phone the meaning does not cover the word', async () => {
  const p = await openRead({ device: 'phone', viewport: { width: 414, height: 300 } });
  const word = button(p, 'crew');
  await word.click();
  await expectText(p, 'ekip, mürettebat');
  const [own, box] = [await word.boundingBox(), await p.locator('.gloss').boundingBox()];
  assert.ok(own.y + own.height <= box.y, `kelime ${own.y + own.height}, sözlük ${box.y}`);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 414);
});

test('a summary that could not be written stays on the screen', async () => {
  const p = await openRead();
  await chooseFirst(p, 'Town', 6);
  await button(p, 'Cevapları göster').click();
  await p.getByLabel('Kısa özet').fill(SUMMARY);
  await breakStore(p);
  await button(p, 'Metni bitir').click();
  await expectText(p, 'Kaydedilemedi');
  assert.equal(await p.getByLabel('Kısa özet').inputValue(), SUMMARY);
  await breakStore(p, false);
  await button(p, 'Metni bitir').click();
  await expectText(p, 'Metin 2 / 2');
  assert.equal((await dataOf(p, 'read')).length, 1);
});

test('five quiet minutes of reading count, an hour does not', async () => {
  const p = await openRead({ events: readOn('i1', 't1') });
  await p.clock.runFor(4 * 60_000);
  await button(p, 'eager').click();
  await p.clock.runFor(4 * 60_000);
  await choose(p, 'Bread 1 first');
  await p.clock.runFor(60 * 60_000);
  await finishText(p, 'Bread', 4);
  await expectText(p, 'Metin 2 / 2'); // yenisi kalmadı, en eskisi yeniden gelir
  await finishText(p, 'Town', 6);
  await expectText(p, 'Done.');
  const [{ minutes }] = await dataOf(p, 'task');
  assert.ok(minutes >= 13 && minutes < 14, `${minutes} dakika`);
});

test('scrolling and writing count as reading', async () => {
  const p = await openRead({ at: SUNDAY, events: readOn('i1'), viewport: { width: 1280, height: 320 } });
  await expectText(p, 'Trains question 1');
  const pass = () => p.clock.runFor(4 * 60_000);
  /** Bilgisayarda metin kendi içinde kayar. */
  async function scroll(top) {
    await p.locator('.passage').hover();
    const scrolled = p.evaluate(() => new Promise((done) => { addEventListener('scroll', done, { capture: true, once: true }); }).then(() => {}));
    await p.mouse.wheel(0, 20);
    await scrolled;
    await until(() => p.locator('.passage').evaluate((el) => el.scrollTop), (now) => now >= top);
  }
  await pass();
  await scroll(20);
  await pass();
  await scroll(40);
  await pass();
  await chooseFirst(p, 'Trains', 4);
  await button(p, 'Cevapları göster').click();
  await pass();
  await p.getByLabel('Kısa özet').fill('The trains were old.');
  await pass();
  await p.getByLabel('Kısa özet').fill(SUMMARY);
  await pass();
  await button(p, 'Metni bitir').click();
  await expectText(p, 'Metin 2 / 2');
  await button(p, 'Kısa sürümü bitir').click();
  await p.locator('.today').waitFor();
  const [{ minutes }] = await dataOf(p, 'task');
  assert.ok(minutes >= 24 && minutes < 25, `${minutes} dakika`);
});

test('Today and Çalış show the reading', async () => {
  const p = await openApp({ at: SUNDAY, first: '2027-01-17', weekly: ['read'], events: STARTED });
  await p.locator('[data-task=read]').getByText('Bugün son gün, 30 dakika').waitFor();
  await p.evaluate(() => window.app.go('calis'));
  await button(p, 'Okuma').click();
  await expectText(p, 'Town question 1');
});
