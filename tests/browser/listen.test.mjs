import { test } from 'node:test';
import assert from 'node:assert/strict';
import { soundsOf } from '../../js/core/listen.js';
import { ev } from '../_helpers.mjs';
import { FIXTURES, recordings, tone } from '../fixtures/content.mjs';
import { openApp, openShell, breakStore, button, expectText, expectNoText, eventsOf, allSounds, cutSounds, readySounds, settled, soundsArrived, turn, until, watchAwake, HOURS, LEVELS, STARTED, UNCUT, WEBKIT } from './_app.mjs';

const MONDAY = '2027-01-11T09:00';
const EVENING = '2027-01-11T20:30';
const OFFLINE = 'Bu telefonda hazır parça yok. İnternete bağlanınca sıradakiler iner.';
const SHORT = 'Kısa sürüm (1 dakikalık parça)';
const heard = (...ids) => ids.map((id) => ev('listen', { id, right: 1, total: 1, words: null }, '2027-01-08'));

/** Yarım kalmış bir oturum. @param {string} id @param {'text'|'write'} step */
const halfway = (id, step, answers = [0]) => ({ listen: { ids: [id], at: 0, step, heard: true, answers, notes: '', typed: ['', ''], began: 0 } });

/**
 * Dinleme ekranı. `piece`: listede yalnızca bu parça vardır. `offline`: sesler inemez ('hangs': ağ cevap vermez), yalnızca `ready` parçaları ya da sesleri bu cihazdadır.
 * @param {{piece?: string, offline?: boolean|'hangs', ready?: string[], length?: number} & Parameters<typeof openApp>[0]} options `length` sesin uzunluğu, milisaniye
 */
async function openListen({ piece, offline, ready = [], length, events = [], ...more } = {}) {
  const p = await openApp({ at: MONDAY, daily: ['cards', 'say', 'listen'], events: [...STARTED, ...events], ...more });
  if (piece) await p.route('**/content/listen/index.json', (route) => route.fulfill({ json: recordings.filter(({ id }) => id === piece) }));
  if (offline) {
    const names = ready.flatMap((one) => (one.endsWith('.mp3') ? one : soundsOf(one)));
    await p.route('**/surum.json', (route) => route.fulfill({ json: { version: 'deneme', audio: { total: 0, missing: 0, ready: names } } }));
    await p.route('**/content/audio/listen/**', (route) => (names.some((name) => route.request().url().endsWith(name)) ? route.fallback() : offline !== 'hangs' && route.abort()));
  }
  if (length) allSounds(tone(length));
  await p.evaluate(() => window.app.go('calis/listen'));
  return p;
}
const dataOf = async (p, type) => (await eventsOf(p, type)).map((e) => e.data);
const choose = (p, name) => p.getByRole('radio', { name, exact: true }).check();
/** Baştaki çaları başlatır, sesin bu kadarı çalınana kadar bekler. @param {number} share */
async function play(p, share) {
  await button(p, 'Dinle').first().click();
  await p.waitForFunction((share) => Number(document.querySelector('.heard').style.getPropertyValue('--at')) >= share, share);
}
const playToEnd = (p) => play(p, 0.99);
async function dictate(p, ...sentences) {
  for (const [i, sentence] of sentences.entries()) await p.getByLabel(`${i + 1}. cümle`).fill(sentence);
  await button(p, 'Karşılaştır').click();
  if (sentences.includes('')) await button(p, 'Devam et').click();
}
/** Dinleme sorularının hepsinde ilk şıkkı seçer. */
const chooseFirst = async (p, name, count) => { for (let n = 1; n <= count; n++) await choose(p, `${name} ${n} first`); };
const kept = (p) => p.evaluate(() => window.app.store.meta('listen'));
/** Uygulamayı kapatıp dinlemeyi yeniden açar. */
async function reopen(p) {
  await p.reload();
  await p.waitForFunction(() => window.app?.ready);
  await p.evaluate(() => window.app.go('calis/listen'));
}

test('a short piece: listen, main idea, with the text, again, two sentences', async () => {
  const p = await openListen({ device: 'phone', piece: 'k1' });
  await expectText(p, 'Soru ses bitince gelir');
  await expectNoText(p, 'What happened?');
  await expectNoText(p, 'My bus was late');
  assert.ok(await button(p, 'Metinle dinle').isDisabled());
  await playToEnd(p);
  await choose(p, 'A late bus');
  await button(p, 'Metinle dinle').click();
  await expectText(p, '1 sorudan 1 doğru');
  await expectText(p, 'My bus was late');
  await playToEnd(p);
  await button(p, 'Yeniden metinsiz').click();
  await button(p, 'Karşılaştır').waitFor();
  await expectNoText(p, 'My bus was late');
  await playToEnd(p);
  await dictate(p, 'My bus was late', 'I walked to work');
  await expectText(p, '8 kelimeden 8 doğru');
  assert.equal(await button(p, '5 saniye geri').count(), 1, 'tek cümlede geri almak gerekmez');
  assert.deepEqual(await dataOf(p, 'listen'), [{ id: 'k1', right: 1, total: 1, words: { right: 8, total: 8 } }]);
  const [task] = await dataOf(p, 'task');
  assert.deepEqual([task.occ, task.kind], ['listen@2027-01-11', 'full']);
  assert.equal(await kept(p) ?? null, null);
  await button(p, 'Bugün').click();
  await p.locator('[data-task=listen][lang=en]').getByText('Done.').waitFor();
  assert.deepEqual(p.errors, []);
});

test('a long piece plays once, its questions are there from the beginning', async () => {
  const p = await openListen({ piece: 'u1' });
  await expectText(p, 'Library question 1');
  await expectText(p, 'Bir kez dinleyebilirsiniz.');
  assert.equal(await button(p, '5 saniye geri').count(), 0, 'sınavdaki gibi geri alınmaz');
  await p.evaluate(() => {
    const status = document.querySelector('.half [role=status]');
    window.said = [];
    new MutationObserver(() => window.said.push(status.textContent)).observe(status, { childList: true });
  });
  await button(p, 'Dinle').click();
  await choose(p, 'Library 1 first');
  await p.getByRole('radio', { name: 'Library 1 first' }).focus(); // Safari'de dokunmak odağı taşımaz
  await expectText(p, 'Bir kez dinlediniz.');
  assert.deepEqual(await p.evaluate(() => window.said), ['Ses açılıyor', 'Çalıyor', 'Bir kez dinlediniz.']);
  assert.ok(await p.getByRole('radio', { name: 'Library 1 first' }).evaluate((x) => x === document.activeElement), 'ses bitince odak soruda kalır');
  assert.ok(await button(p, 'Dinle').isDisabled());
  await choose(p, 'Library 2 second');
  await button(p, 'Cevapları göster').click();
  await expectText(p, '3 soru boş');
  await button(p, 'Sorulara dön').click();
  await choose(p, 'Library 3 first');
  await button(p, 'Cevapları göster').click();
  await button(p, 'Devam et').click();
  await expectText(p, '5 sorudan 2 doğru');
  await expectText(p, 'The library için 2. açıklama.');
  await expectText(p, 'The library opens at nine');
  await button(p, 'Cümleleri yaz').click();
  await dictate(p, 'The library opens at 9', '');
  await expectText(p, '10 kelimeden 5 doğru');
  assert.deepEqual(await dataOf(p, 'listen'), [{ id: 'u1', right: 2, total: 5, words: { right: 5, total: 10 } }]);
});

test('in a lecture the questions wait until it is over, the notes stay beside them', async () => {
  const p = await openListen({ piece: 'n1' });
  await expectText(p, 'Sorular ders bitince gelir. Not alın.');
  await expectNoText(p, 'Lecture question 1');
  await p.getByLabel('Notlarınız').fill('sleep = no eruption');
  await playToEnd(p);
  await expectText(p, 'Lecture question 1');
  await expectNoText(p, 'This is the lecture text');
  assert.equal(await p.getByLabel('Notlarınız').inputValue(), 'sleep = no eruption');
  await chooseFirst(p, 'Lecture', 6);
  await button(p, 'Cevapları göster').click();
  await expectText(p, '6 sorudan 6 doğru');
  await expectText(p, 'This is the lecture text');
});

test('two short pieces make one sitting', async () => {
  const p = await openListen({ events: heard('u1') });
  await expectText(p, 'Parça 1 / 2');
  await playToEnd(p);
  await choose(p, 'A late bus');
  await button(p, 'Metinle dinle').click();
  await button(p, 'Yeniden metinsiz').click();
  await dictate(p, 'My bus was late', 'I walked to work');
  await button(p, 'Sonraki parça').waitFor();
  await expectNoText(p, 'Done.');
  assert.equal(await button(p, 'Kısa sürümü bitir').count(), 0, 'saat sekizden önce kısa sürüm yok');
  assert.deepEqual(await dataOf(p, 'task'), [], 'görev ikinci parçayla biter');
  await button(p, 'Sonraki parça').click();
  await expectText(p, 'Parça 2 / 2');
  await p.getByRole('heading', { name: 'Gym' }).waitFor();
  await playToEnd(p);
  await choose(p, 'They went home');
  await button(p, 'Metinle dinle').click();
  await button(p, 'Yeniden metinsiz').click();
  await dictate(p, 'The gym was full', 'We went home');
  await button(p, 'Bir parça daha').waitFor();
  assert.deepEqual((await dataOf(p, 'task')).map((t) => t.kind), ['full']);
  assert.deepEqual((await dataOf(p, 'listen')).slice(1).map((d) => d.id), ['k1', 'k2']);
  await button(p, 'Bir parça daha').click();
  await p.getByRole('heading', { name: 'Volcanoes' }).waitFor();
});

test('a closed sitting goes on where it was left', async () => {
  const p = await openListen({ piece: 'n1' });
  const back = async () => {
    await settled(p);
    await button(p, 'Kapat').click();
    await p.evaluate(() => window.app.go('calis/listen'));
  };
  await p.getByLabel('Notlarınız').fill('hot rock');
  await back();
  assert.equal(await p.getByLabel('Notlarınız').inputValue(), 'hot rock');
  await expectNoText(p, 'Lecture question 1');
  await playToEnd(p);
  await choose(p, 'Lecture 2 first');
  await back();
  await expectText(p, 'Bir kez dinlediniz.');
  assert.ok(await p.getByRole('radio', { name: 'Lecture 2 first' }).isChecked());
  await button(p, 'Cevapları göster').click();
  await button(p, 'Devam et').click();
  await expectText(p, '6 sorudan 1 doğru');
  await back();
  await expectText(p, '6 sorudan 1 doğru');
  await button(p, 'Cümleleri yaz').click();
  await p.getByLabel('1. cümle').fill('Some volcanoes sleep');
  await back();
  assert.equal(await p.getByLabel('1. cümle').inputValue(), 'Some volcanoes sleep');
});

test('a piece closed while it was playing starts again from its beginning', async () => {
  const p = await openListen({ piece: 'u1', length: 20_000 });
  await button(p, 'Dinle').click();
  await expectText(p, 'Çalıyor');
  await button(p, 'Kapat').click();
  await p.evaluate(() => window.app.go('calis/listen'));
  await expectText(p, 'Bir kez dinleyebilirsiniz.');
  assert.ok(await button(p, 'Dinle').isEnabled());
});

test('a piece finished on the other device is not offered half done', async () => {
  const p = await openListen({ events: heard('u1') });
  await playToEnd(p);
  await choose(p, 'A late bus');
  await button(p, 'Kapat').click();
  await p.evaluate((e) => window.app.store.addRemote([e]), { ...heard('k1')[0], dev: 'tel1', ts: Date.parse(`${MONDAY}:00+03:00`) + 3_600_000 });
  await reopen(p);
  await p.getByRole('heading', { name: 'Volcanoes' }).waitFor();
});

test('a piece heard long ago and begun again goes on where it was left', async () => {
  const p = await openListen({ piece: 'u1', events: heard('u1') });
  await choose(p, 'Library 2 first');
  await settled(p);
  await button(p, 'Kapat').click();
  await p.evaluate(() => window.app.go('calis/listen'));
  await expectText(p, 'Library question 2');
  assert.ok(await p.getByRole('radio', { name: 'Library 2 first' }).isChecked());
});

test('the short version is one piece and nothing else', async () => {
  const p = await openListen({ at: EVENING, events: heard('n1') });
  await expectText(p, 'Dinledikleriniz');
  await button(p, SHORT).click();
  await p.getByRole('heading', { name: 'Monday' }).waitFor();
  await expectNoText(p, 'Parça 1');
  await expectNoText(p, 'Dinledikleriniz');
});

test('late in the evening one minute is enough, the long piece waits', async () => {
  const p = await openListen({ at: EVENING });
  await p.getByRole('heading', { name: 'The library' }).waitFor();
  await button(p, SHORT).click();
  await p.getByRole('heading', { name: 'Monday' }).waitFor();
  await playToEnd(p);
  assert.equal(await p.getByRole('radio', { checked: true }).count(), 0);
  await choose(p, 'A lost key');
  await button(p, 'Kısa sürümü bitir').click();
  await expectText(p, '1 sorudan 0 doğru');
  await expectText(p, 'My bus was late');
  await expectText(p, 'Done, short version.');
  assert.deepEqual(await dataOf(p, 'listen'), [{ id: 'k1', right: 0, total: 1, words: null }]);
  assert.deepEqual((await dataOf(p, 'task')).map((t) => [t.occ, t.kind]), [['listen@2027-01-11', 'short']]);
  await button(p, 'Bugün').click();
  await p.locator('[data-task=listen][lang=en]').getByText('Done, short version.').waitFor();
  await p.evaluate(() => window.app.go('calis/listen'));
  await p.getByRole('heading', { name: 'The library' }).waitFor();
});

test('the short version of a short piece is its main idea', async () => {
  const p = await openListen({ at: EVENING, events: heard('u1') });
  assert.equal(await button(p, SHORT).count(), 0);
  assert.equal(await button(p, 'Kısa sürümü bitir').count(), 0, 'dinlemeden bitmez');
  await playToEnd(p);
  await choose(p, 'A late bus');
  await button(p, 'Kısa sürümü bitir').click();
  await button(p, 'Bugün').waitFor();
  await expectNoText(p, 'Parça 1 / 2');
  assert.deepEqual((await dataOf(p, 'task')).map((t) => t.kind), ['short']);
  assert.equal(await kept(p) ?? null, null, 'yarım oturum kalmaz');
});

test('late in the evening the first of two short pieces is enough', async () => {
  const p = await openListen({ at: EVENING, events: heard('u1') });
  await playToEnd(p);
  await choose(p, 'A late bus');
  await button(p, 'Metinle dinle').click();
  await button(p, 'Yeniden metinsiz').click();
  await dictate(p, 'My bus was late', 'I walked to work');
  await button(p, 'Sonraki parça').waitFor();
  await button(p, 'Kısa sürümü bitir').click();
  await p.locator('[data-task=listen][lang=en]').getByText('Done, short version.').waitFor();
  assert.deepEqual((await dataOf(p, 'listen')).slice(1).map((d) => [d.id, d.words?.right]), [['k1', 8]]);
  assert.equal(await kept(p) ?? null, null);
});

test('after the answers the short version can be ended too', async () => {
  const p = await openListen({ at: EVENING, piece: 'u1' });
  await playToEnd(p);
  await chooseFirst(p, 'Library', 5);
  await button(p, 'Cevapları göster').click();
  await button(p, 'Kısa sürümü bitir').click();
  await expectText(p, 'Done, short version.');
  assert.deepEqual(await dataOf(p, 'listen'), [{ id: 'u1', right: 5, total: 5, words: null }]);
  assert.equal(await button(p, 'Kısa sürümü bitir').count(), 0);
});

test('before eight there is no short version', async () => {
  const p = await openListen({ events: heard('u1') });
  await playToEnd(p);
  await choose(p, 'A late bus');
  assert.equal(await button(p, 'Kısa sürümü bitir').count(), 0);
  const long = await openListen({});
  await button(long, 'Cevapları göster').waitFor();
  assert.equal(await button(long, SHORT).count(), 0);
});

test('with the text the sound can be stopped, taken back and slowed down', async () => {
  const p = await openListen({ piece: 'k1', length: 20_000, meta: halfway('k1', 'text') });
  await p.evaluate(() => { window.sounds = []; const { play } = HTMLMediaElement.prototype; HTMLMediaElement.prototype.play = function start() { window.sounds.push(this); return play.call(this); }; });
  const now = (read) => p.evaluate(`(() => { const a = window.sounds.at(-1); return ${read}; })()`);
  await play(p, 0.001);
  await button(p, 'Durdur').click();
  await button(p, 'Sürdür').waitFor();
  assert.ok(await now('a.paused'));
  await p.evaluate(() => { window.sounds.at(-1).currentTime = 8; });
  await button(p, '5 saniye geri').click();
  assert.equal(Math.round(await now('a.currentTime')), 3); // WebKit yeri birkaç milisaniye kaydırabilir
  await button(p, '5 saniye geri').click();
  await button(p, 'Dinle').waitFor(); // başa döndü
  assert.equal(await now('a.currentTime'), 0);
  await button(p, 'Yavaş').click();
  assert.equal(await now('a.playbackRate'), 0.8);
  await p.getByRole('button', { name: 'Yavaş', pressed: true }).click();
  assert.equal(await now('a.playbackRate'), 1);
});

test('a sound cut off by the network goes on from where it stopped', async () => {
  const p = await openListen({ piece: 'u1', length: 20_000 });
  await p.evaluate(() => { const { play } = HTMLMediaElement.prototype; HTMLMediaElement.prototype.play = function start() { window.sound = this; return play.call(this); }; });
  await button(p, 'Dinle').click();
  await expectText(p, 'Çalıyor');
  await p.evaluate(() => {
    window.sound.currentTime = 12;
    Object.defineProperty(window.sound, 'error', { configurable: true, value: { code: 2 } });
    window.sound.dispatchEvent(new Event('error'));
  });
  await expectText(p, 'Durdu, kaldığı yerden sürer.');
  await button(p, 'Sürdür').click();
  await expectText(p, 'Çalıyor');
  await p.waitForFunction(() => window.sound.currentTime > 11.9);
});

test('a sound stopped before it could start did not fail', async () => { // WebKit'in Windows yapımında ses zaten geç başlar
  const p = await openListen({ piece: 'u1' });
  await cutSounds(p, 'hangs');
  await reopen(p);
  await button(p, 'Dinle').click();
  await expectText(p, 'Ses açılıyor');
  await turn(p, 'hidden');
  await expectText(p, 'Bir kez dinleyebilirsiniz.');
  assert.ok(await button(p, 'Dinle').isEnabled());

  const free = await openListen({ piece: 'k1', meta: halfway('k1', 'text') });
  await cutSounds(free, 'hangs');
  await reopen(free);
  await button(free, 'Dinle').click();
  await button(free, 'Durdur').click();
  await button(free, 'Dinle').waitFor();
  await expectNoText(free, 'Ses açılamadı');
});

test('with the text, a sound that cannot be opened says so', async () => {
  allSounds(Buffer.from('ses değil'));
  const p = await openListen({ piece: 'k1', meta: halfway('k1', 'text') });
  await button(p, 'Dinle').click();
  await expectText(p, 'Ses açılamadı. İnternete bağlıyken yeniden deneyin.');
});

test('with the text, a sound that the network cut off can be tried again', UNCUT, async () => {
  const p = await openListen({ piece: 'k1', meta: halfway('k1', 'text') });
  await cutSounds(p, 'fails');
  await reopen(p);
  await button(p, 'Dinle').click();
  await expectText(p, 'Ses açılamadı');
  await p.unrouteAll();
  await playToEnd(p);
  await expectNoText(p, 'Ses açılamadı');
});

test('a sentence to write plays three times, one sound at a time', async () => {
  const p = await openListen({ piece: 'k1', meta: halfway('k1', 'write'), length: WEBKIT ? 3000 : 400 }); // o motorun Windows yapımı çok kısa sesin ikinci başlayışını bildirmez
  await expectText(p, 'En çok üç kez dinleyebilirsiniz.');
  const first = button(p, 'Dinle').nth(1);
  for (const left of ['İki kez daha dinleyebilirsiniz.', 'Bir kez daha dinleyebilirsiniz.', 'Üç kez dinlediniz.']) {
    await first.click();
    await expectText(p, left);
  }
  assert.ok(await first.isDisabled());
  allSounds(tone(20_000));
  await reopen(p);
  await play(p, 0.001);
  await button(p, 'Dinle').last().click();
  await expectText(p, 'Çalıyor');
  assert.ok(await button(p, 'Dinle').last().isDisabled(), 'çalarken hak harcanmaz');
  await button(p, 'Sürdür').waitFor(); // bütünü duran ses
});

test('the sentences are corrected in place', async () => {
  const p = await openListen({ piece: 'k1', meta: halfway('k1', 'write') });
  await dictate(p, 'my bus is late', 'I walked to the work');
  await expectText(p, '8 kelimeden 7 doğru');
  const lines = await p.locator('.solved').evaluateAll((list) => list.map((line) => [...line.querySelectorAll('del, mark')].map((x) => `${x.tagName} ${x.textContent}`)));
  assert.deepEqual(lines, [['DEL is', 'MARK was'], ['DEL the']]);
  assert.deepEqual((await p.locator('.solved').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim()), ['My bus is was late.', 'I walked to the work.']);
});

test('Enter goes to the second sentence, then compares', async () => {
  const p = await openListen({ piece: 'k1', meta: halfway('k1', 'write') });
  await p.getByLabel('1. cümle').fill('My bus was late');
  await p.keyboard.press('Enter');
  await p.keyboard.type('I walked to work');
  await p.keyboard.press('Enter');
  await expectText(p, '8 kelimeden 8 doğru');
});

test('an empty sentence is asked about before the end, a hurried Enter does not end it', async () => {
  const p = await openListen({ piece: 'k1', meta: halfway('k1', 'write') });
  const focused = () => p.evaluate(() => document.activeElement.closest('label')?.textContent);
  await button(p, 'Karşılaştır').click();
  await p.getByRole('dialog', { name: '2 cümle boş' }).waitFor();
  await button(p, 'Cümlelere dön').click();
  assert.equal(await focused(), '1. cümle');
  await p.keyboard.type('My bus was late');
  for (let i = 0; i < 3; i++) await p.keyboard.press('Enter'); // ikinci cümleye, uyarıya, geri
  assert.deepEqual([await p.getByRole('dialog').count(), await focused(), await dataOf(p, 'listen')], [0, '2. cümle', []]);
  await p.getByLabel('2. cümle').fill('  ');
  await button(p, 'Karşılaştır').click();
  await p.getByRole('dialog', { name: '1 cümle boş' }).waitFor();
  await button(p, 'Devam et').click();
  await expectText(p, '8 kelimeden 4 doğru');
});

test('offline, a piece that is on the phone is opened; with none it says so', async () => {
  const p = await openListen({ device: 'phone', offline: true, ready: ['k2'] });
  await p.getByRole('heading', { name: 'Gym' }).waitFor();
  const q = await openListen({ device: 'phone', offline: true });
  await expectText(q, OFFLINE);
  const pc = await openListen({ offline: true });
  await expectText(pc, OFFLINE.replace('telefonda', 'bilgisayarda'));
});

test('while the network hangs the screen says so, then a piece that is on the phone is opened', async () => {
  const p = await openListen({ device: 'phone', offline: 'hangs', ready: ['k2'], meta: halfway('k1', 'text') });
  await expectText(p, 'Ses bekleniyor');
  await p.clock.runFor(5000);
  await p.getByRole('heading', { name: 'Gym' }).waitFor();
});

test('a screen left while it waits does not disturb the one opened after it', async () => {
  allSounds(tone(20_000));
  const p = await openListen({ device: 'phone', offline: 'hangs', ready: ['k2'] });
  await expectText(p, 'Ses bekleniyor');
  await p.evaluate(() => window.app.go('bugun'));
  await p.unroute('**/content/audio/listen/**');
  await p.evaluate(() => window.app.go('calis/listen'));
  await button(p, 'Dinle').click();
  await expectText(p, 'Çalıyor');
  const before = await kept(p);
  const looked = p.waitForResponse('**/surum.json');
  await p.clock.runFor(5000);
  await looked;
  await p.waitForTimeout(200);
  assert.deepEqual(await kept(p), before);
  assert.ok(await p.getByText('Çalıyor').isVisible(), 'ses sürer');
});

test('an answer that comes after the screen was left does not stop the sound of the next one', async () => {
  allSounds(tone(20_000));
  const p = await openApp({ device: 'phone', at: MONDAY, daily: ['cards', 'say', 'listen'], events: STARTED, meta: halfway('k1', 'text') });
  const waiting = [];
  let hangs = true;
  await p.route('**/content/audio/listen/**', (route) => (hangs ? waiting.push(route) : route.fallback()));
  await p.evaluate(() => window.app.go('calis/listen'));
  await expectText(p, 'Ses bekleniyor');
  await p.evaluate(() => window.app.go('bugun'));
  hangs = false;
  await p.evaluate(() => window.app.go('calis/listen'));
  await button(p, 'Dinle').click();
  await button(p, 'Durdur').waitFor();
  assert.equal(waiting.length, 3);
  await Promise.all(waiting.map((route) => route.fulfill({ status: 206, body: 'ID' })));
  await p.waitForTimeout(200);
  assert.ok(await button(p, 'Durdur').isVisible());
});

test('offline, a piece whose two sentences are not here is not opened', async () => {
  const p = await openListen({ device: 'phone', offline: true, ready: [soundsOf('u1')[0], 'k2'] });
  await p.getByRole('heading', { name: 'Gym' }).waitFor();
});

test('a half-done piece whose sound cannot be reached makes way for one that is here, and is kept', async () => {
  const p = await openListen({ device: 'phone', offline: true, ready: ['k2'], meta: halfway('u1', 'text', [0, 0, 0, 0, 0]) });
  await p.getByRole('heading', { name: 'Gym' }).waitFor();
  assert.deepEqual((await kept(p)).ids, ['u1']);
});

test('what was heard can be opened again with its text', async () => {
  const p = await openListen({ events: heard('u1', 'k1', 'k2', 'u1') });
  await p.getByText('Dinledikleriniz').click();
  assert.deepEqual(await p.locator('details.own li').allInnerTexts(), ['The library', 'Gym', 'Monday']);
  await button(p, 'Monday').click();
  await expectText(p, 'My bus was late');
  await playToEnd(p);
  await button(p, 'Geri').click();
  await p.getByRole('heading', { name: 'Volcanoes' }).waitFor();
  const none = await openListen({});
  await expectText(none, 'Library question 1');
  assert.equal(await none.getByText('Dinledikleriniz').count(), 0);
});

test('time spent listening counts, although nothing is touched', async () => {
  const p = await openListen({ piece: 'u1', length: 20_000 });
  await p.evaluate(() => { const { play } = HTMLMediaElement.prototype; HTMLMediaElement.prototype.play = function start() { window.sound = this; return play.call(this); }; });
  await button(p, 'Dinle').click();
  await expectText(p, 'Çalıyor');
  for (let i = 1; i <= 4; i++) {
    await p.clock.fastForward('00:50');
    await until(() => p.evaluate(() => window.app.store.meta('unfinished')), (all) => all?.listen?.ms >= i * 50_000);
  }
  await p.evaluate(() => { window.sound.currentTime = 19.5; });
  await expectText(p, 'Bir kez dinlediniz.');
  await button(p, 'Cevapları göster').click();
  await button(p, 'Devam et').click();
  await button(p, 'Cümleleri yaz').click();
  await dictate(p, '', '');
  await expectText(p, '10 kelimeden 0 doğru');
  const [{ minutes }] = await dataOf(p, 'task');
  assert.ok(minutes >= 3.2 && minutes <= 3.8, `${minutes} dakika`);
});

test('the time spent on reading the sentences over counts', async () => {
  const p = await openListen({ piece: 'k1', meta: halfway('k1', 'write') });
  await p.getByLabel('2. cümle').fill('I walked to work');
  await p.clock.fastForward('00:50');
  await button(p, 'Karşılaştır').click();
  await button(p, 'Devam et').click();
  await expectText(p, '8 kelimeden 4 doğru');
  const [{ minutes }] = await dataOf(p, 'task');
  assert.ok(minutes >= 0.8 && minutes <= 1, `${minutes} dakika`);
});

test('the screen stays on while a sound plays', async () => {
  const p = await openListen({ piece: 'u1', length: 20_000 });
  const awake = await watchAwake(p);
  await button(p, 'Dinle').click();
  await awake(1);
  await expectText(p, 'Çalıyor');
  await turn(p, 'hidden'); // ses durur
  await awake(0);
  await turn(p, 'visible');
  await button(p, 'Sürdür').click();
  await awake(1);
  await button(p, 'Kapat').click();
  await awake(0);
});

test('on other days listening is extra work', async () => {
  const p = await openListen({ at: '2027-01-12T09:00', piece: 'k1' });
  await playToEnd(p);
  await p.clock.fastForward('00:40');
  await choose(p, 'A late bus');
  await button(p, 'Metinle dinle').click();
  await button(p, 'Yeniden metinsiz').click();
  await dictate(p, 'My bus was late', 'I walked to work');
  await button(p, 'Bugün').click();
  await button(p, 'Kartlar').waitFor();
  assert.deepEqual((await dataOf(p, 'task')).map((t) => [t.occ, t.kind]), [[null, 'extra']]);
});

test('an answer that could not be written stays on the screen', async () => {
  const p = await openListen({ piece: 'k1', meta: halfway('k1', 'write') });
  await button(p, 'Karşılaştır').waitFor();
  await breakStore(p);
  await dictate(p, 'My bus was late', 'I walked to work');
  await settled(p);
  await expectText(p, 'Kaydedilemedi');
  await breakStore(p, false);
  await button(p, 'Karşılaştır').click();
  await expectText(p, '8 kelimeden 8 doğru');
  assert.equal((await dataOf(p, 'listen')).length, 1);
});

test('a long sentence is seen whole while it is written', async () => {
  const p = await openListen({ device: 'phone', piece: 'k1', meta: halfway('k1', 'write') });
  const box = p.getByLabel('1. cümle');
  await box.fill('The kitchen is really sunny, and I have breakfast there every morning.');
  assert.ok(await box.evaluate((x) => x.scrollWidth <= x.clientWidth && x.scrollHeight <= x.clientHeight));
});

test('Today and Çalış show the listening with its length', async () => {
  const p = await openApp({ at: MONDAY, daily: ['cards', 'say', 'listen'], events: STARTED });
  const tile = p.locator('[data-task=listen]');
  await tile.getByText('20 dakika', { exact: true }).waitFor();
  await tile.getByRole('button', { name: 'Dinleme' }).click();
  await p.getByRole('heading', { name: 'The library' }).waitFor();
  await p.evaluate(() => window.app.go('calis'));
  await p.locator('.block', { hasText: 'Dinleme' }).getByText('Bugünün görevi').waitFor();
});

test('Settings say how many sittings are ready without internet', async () => {
  const names = (...ids) => ids.flatMap((id) => ['', '-1', '-2'].map((part) => `content/audio/listen/${id}${part}.mp3`));
  const open = async (ready) => {
    const p = await openApp({ at: MONDAY, events: STARTED });
    await p.route('**/surum.json', (route) => route.fulfill({ json: { version: 'deneme', audio: { total: 0, missing: 0, ready } } }));
    await p.evaluate(() => window.app.go('ayarlar'));
    return p;
  };
  await expectText(await open(names('u1', 'k1', 'k2')), 'deneme. Sıradaki 2 dinleme bu cihazda hazır.');
  await expectText(await open(names('k1', 'k2', 'n1')), 'deneme. Sıradaki dinlemeler henüz inmedi.'); // önce u1 gelir
  await expectText(await open(names('u1').slice(1)), 'deneme. Sıradaki dinlemeler henüz inmedi.');
});

test('the text scrolls under the player on the phone, nothing sticks out', async () => {
  const text = Array(30).fill('My bus was late. I walked to work because the next one was full.').join('\n\n');
  const p = await openApp({ device: 'phone', at: MONDAY, events: STARTED, meta: halfway('k1', 'text') });
  await p.route('**/content/listen/k1.json', (route) => route.fulfill({ json: { ...recordings.find(({ id }) => id === 'k1'), text } }));
  await p.evaluate(() => window.app.go('calis/listen'));
  await button(p, 'Yeniden metinsiz').waitFor();
  await p.evaluate(() => scrollTo(0, 900));
  const { y, height } = await button(p, 'Dinle').boundingBox();
  assert.ok(y >= 56 && y + height < 260, `çalar ${y} pikselde`);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 414);
  assert.deepEqual(await p.locator('.half button').evaluateAll((list) => list.filter((b) => b.offsetHeight < 48).map((b) => b.textContent)), []);
});

test('right and wrong stand at the end of their rows, also on a wide screen', async () => {
  const p = await openListen({ piece: 'u1', viewport: { width: 1920, height: 1080 }, meta: halfway('u1', 'text', [0, 1, 0, 1, 0]) });
  await button(p, 'Cümleleri yaz').waitFor();
  const gaps = await p.locator('.solutions summary:has(.mark)').evaluateAll((rows) => rows.map((row) => Math.round(row.getBoundingClientRect().right - row.querySelector('.mark').getBoundingClientRect().right)));
  assert.equal(gaps.length, 5);
  assert.ok(gaps.every((gap) => gap <= 40), `etiketten sonra ${gaps} piksel`);
});

test('a short week brings a single short piece', async () => {
  const p = await openListen({ events: [HOURS(3)] });
  await p.getByRole('heading', { name: 'Monday' }).waitFor();
  assert.equal(await p.getByText('Parça 1').count(), 0);
});

test('the piece nearest to the listening level comes first', async () => {
  const p = await openListen({ events: [...heard('u1'), ...LEVELS({ listening: 'B2' })] });
  await p.getByRole('heading', { name: 'Gym' }).waitFor();
});

test('the words of the text have their meaning', async () => {
  const p = await openListen({ meta: halfway('u1', 'text', [0, 0, 0, 0, 0]) });
  await button(p, 'the').first().click();
  await expectText(p, 'belirli bir şeyden söz ederken');
  await button(p, 'Karta ekle').click();
  await settled(p);
  assert.deepEqual(await dataOf(p, 'word_add'), [{ w: 'the', tr: 'belirli bir şeyden söz ederken', ex: 'This is the text of the library talk.' }]);
});

test('the sounds of the coming sittings arrive while there is internet', async () => {
  const [short] = recordings.filter(({ id }) => id === 'k1');
  const ids = Array.from({ length: 14 }, (_, i) => `k${i + 1}`);
  const files = Object.fromEntries(ids.flatMap((id) => [[`content/listen/${id}.json`, JSON.stringify({ ...short, id })],
    ...['', '-1', '-2'].map((part) => [`content/audio/listen/${id}${part}.mp3`, tone(200)])]));
  const index = ids.map((id) => ({ id, kind: 'short', level: 'B1', topic: 'general', title: id }));
  const dictionary = Object.fromEntries(['words/index.json', 'words/forms.json', 'gloss.json'].map((name) => [`content/${name}`, FIXTURES[`content/${name}`]]));
  const { page: p } = await openShell({ ...files, ...dictionary, 'content/listen/index.json': JSON.stringify(index) });
  const has = async () => new Set((await readySounds(p)).flatMap((name) => /listen\/(k\d+)-2/.exec(name)?.[1] ?? []));
  await button(p, 'Telefon').click();
  await soundsArrived(p, ['content/audio/listen/k12-2.mp3']);
  assert.deepEqual([...await has()].length, 12, 'altı oturum, ikişer parça');
  const [earliest] = await p.evaluate(async () => (await (await caches.open('dosyalar')).keys()).map(({ url }) => url).filter((url) => url.includes('/audio/')));
  assert.match(earliest, /audio\/level\//, 'önce seviye testinin sesleri iner');
  await p.evaluate(() => window.app.go('ayarlar'));
  await expectText(p, 'Sıradaki 6 dinleme bu cihazda hazır.');

  await p.context().setOffline(true);
  await p.evaluate(() => window.app.go('calis/listen'));
  await playToEnd(p);
  await choose(p, 'A late bus');
  await p.context().setOffline(false);
  await button(p, 'Metinle dinle').click();
  await button(p, 'Yeniden metinsiz').click();
  await dictate(p, 'My bus was late', 'I walked to work');
  await soundsArrived(p, ['content/audio/listen/k13-2.mp3']);
});
