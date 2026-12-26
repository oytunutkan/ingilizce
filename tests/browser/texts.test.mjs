import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allSounds, cutSounds, openApp, button, expectText, expectNoText, settled, turn, STARTED, UNCUT } from './_app.mjs';
import { tone } from '../fixtures/content.mjs';
import { done, FULL, levels, metaOf } from './_level.mjs';
import { PARTS } from '../../js/core/level.js';

const PLACES = ['first', 'second', 'third', 'fourth'];
const RIGHT = [0, 1, 2, 3, 0];
const option = (p, title, question, place) => p.getByRole('radio', { name: `${title} ${question} ${PLACES[place]}`, exact: true });
const open = (route, more = {}) => openApp({ at: '2027-01-05T10:00', events: STARTED, route, ...more });

/** Metnin ilk `right` sorusunu doğru, sonrakileri yanlış işaretler; son `blank` soru boş kalır. */
async function answerText(p, title, right, { blank = 0 } = {}) {
  for (let i = 0; i < 5 - blank; i += 1) await option(p, title, i + 1, i < right ? RIGHT[i] : (RIGHT[i] + 1) % 4).check();
}
const next = async (p, name = 'Sonraki metin') => { await button(p, name).click(); await settled(p); };

test('a reading section follows the answers and ends with a level and explanations', async () => {
  const p = await open('sinav/okuma');
  await expectText(p, '3 texts, 15 minutes.');
  await button(p, 'Başla').click();
  await expectText(p, 'Metin 1 / 3');
  await p.getByRole('heading', { name: 'Trains', exact: true }).waitFor();
  await answerText(p, 'Trains', 4);
  await next(p);
  await expectText(p, 'Metin 2 / 3');
  await answerText(p, 'Maps', 3);
  await next(p);
  await answerText(p, 'Water', 2);
  await expectNoText(p, 'Water için 5. açıklama.');
  await next(p, 'Bitir');
  await expectText(p, 'Okuma seviyeniz yaklaşık B1+.');
  await expectText(p, 'Bu bir tahmindir, resmî belge yerine geçmez.');
  await p.getByText('Water için 5. açıklama.').waitFor(); // yanlışın açıklaması açık gelir
  assert.equal(await p.getByText('Trains için 1. açıklama.').isVisible(), false, 'doğrununki kapalı');
  await expectText(p, 'Your reading is around B1+.');
  assert.deepEqual(await levels(p), [{ set: 'full', part: 'reading', level: 'B1+', detail: { texts: [
    { id: 'r2', level: 'B1', right: 4, answers: [0, 1, 2, 3, 1] },
    { id: 'r4', level: 'B2', right: 3, answers: [0, 1, 2, 0, 1] },
    { id: 'r5', level: 'B2', right: 2, answers: [0, 1, 3, 0, 1] },
  ] } }]);
  assert.equal(await metaOf(p, 'level-reading'), null);
  assert.deepEqual(p.errors, []);
});

test('blank answers are asked about once and stay blank', async () => {
  const p = await open('sinav/okuma');
  await button(p, 'Başla').click();
  await answerText(p, 'Trains', 3, { blank: 2 });
  await next(p);
  await p.getByRole('dialog', { name: '2 soru boş' }).waitFor();
  await button(p, 'Sorulara dön').click();
  await option(p, 'Trains', 4, 3).check();
  await next(p);
  await p.getByRole('dialog', { name: '1 soru boş' }).waitFor();
  await button(p, 'Devam et').click();
  await p.getByRole('heading', { name: 'Maps', exact: true }).waitFor();
  assert.deepEqual((await metaOf(p, 'level-reading')).done, [{ id: 'r2', level: 'B1', right: 4, answers: [0, 1, 2, 3, null] }]);
});

test('a closed section goes on with its answers and its time', async () => {
  const p = await open('sinav/okuma');
  await button(p, 'Başla').click();
  await answerText(p, 'Trains', 4);
  await next(p);
  await option(p, 'Maps', 2, 1).check();
  await p.clock.fastForward('05:00');
  await p.getByRole('timer').getByText(/^(9:5\d|10:00)$/).waitFor();
  await button(p, 'Kapat').click();
  await p.clock.fastForward('40:00');
  await p.evaluate(() => { location.hash = '#/sinav/okuma'; });
  await expectText(p, 'Metin 2 / 3');
  assert.ok(await option(p, 'Maps', 2, 1).isChecked());
  await p.getByRole('timer').getByText(/^9:[45]\d$/).waitFor();
});

test('when the time is over a text nobody touched does not count', async () => {
  const p = await open('sinav/okuma');
  await button(p, 'Başla').click();
  await answerText(p, 'Trains', 5);
  await next(p);
  await p.getByRole('heading', { name: 'Maps', exact: true }).waitFor();
  await p.clock.fastForward('15:00');
  await expectText(p, 'Okuma seviyeniz yaklaşık B2.');
  assert.deepEqual((await levels(p))[0].detail.texts.map((t) => t.id), ['r2']);
});

test('when the time is over the answers given so far count', async () => {
  const p = await open('sinav/okuma');
  await button(p, 'Başla').click();
  await answerText(p, 'Trains', 5);
  await next(p);
  await answerText(p, 'Maps', 2, { blank: 3 });
  await p.clock.fastForward('15:00');
  await expectText(p, 'Okuma seviyeniz yaklaşık B1+.');
  assert.deepEqual((await levels(p))[0].detail.texts.map((t) => [t.id, t.right]), [['r2', 5], ['r4', 2]]);
});

test('a test nobody answered still ends', async () => {
  const p = await open('sinav/okuma');
  await button(p, 'Başla').click();
  await expectText(p, 'Metin 1 / 3');
  await p.clock.fastForward('15:00');
  await expectText(p, 'Okuma seviyeniz yaklaşık A2.');
  assert.deepEqual((await levels(p))[0].detail.texts, [{ id: 'r2', level: 'B1', right: 0, answers: [null, null, null, null, null] }]);
});

test('on the phone the text and its questions take turns, each keeps its place', async () => {
  const p = await open('sinav/okuma', { device: 'phone', viewport: { width: 414, height: 500 } });
  await button(p, 'Başla').click();
  await expectText(p, 'This is the text about Trains.');
  assert.equal(await option(p, 'Trains', 1, 0).isVisible(), false);
  assert.equal(await button(p, 'Sonraki metin').isVisible(), false);
  await button(p, 'Sorulara geç').click();
  await option(p, 'Trains', 5, 0).check();
  const place = await p.evaluate(() => scrollY);
  assert.ok(place > 100, `${place}`);
  await button(p, 'Metne dön').click();
  await expectText(p, 'It ends here, after Trains.');
  assert.equal(await p.evaluate(() => scrollY), 0);
  await button(p, 'Sorulara geç').click();
  assert.equal(await p.evaluate(() => scrollY), place);
  await next(p);
  await button(p, 'Devam et').click();
  await expectText(p, 'This is the text about Bakery.');
  assert.equal(await p.evaluate(() => scrollY), 0);
});

test('the short test brings two new texts, beginning at the last level', async () => {
  const p = await open('sinav/okuma', { at: '2027-03-10T10:00', events: FULL });
  await expectText(p, '2 texts, 10 minutes.');
  await button(p, 'Başla').click();
  await expectText(p, 'Metin 1 / 2');
  await p.getByRole('heading', { name: 'Memory', exact: true }).waitFor(); // B2 metinlerinin ikisi de okundu, sıradaki en yakın C1
  await answerText(p, 'Memory', 3);
  await next(p);
  await expectText(p, 'Metin 2 / 2');
  await answerText(p, 'Gardens', 5);
  await next(p, 'Bitir');
  await expectText(p, 'Okuma seviyeniz yaklaşık B2+.');
  assert.deepEqual((await levels(p)).at(-1).detail.texts.map((t) => t.id), ['r6', 'r3']);
  assert.equal((await levels(p)).at(-1).set, 'short1');
});

test('every later short test has two texts too', async () => {
  const taken = (set, day) => PARTS.map((part) => done(part, 'B1', { texts: [] }, set, day));
  const p = await open('sinav/okuma', { at: '2027-07-01T10:00', events: [...FULL, ...taken('short1', '2027-03-08'), ...taken('short2', '2027-05-03')] });
  await expectText(p, '2 texts, 10 minutes.');
  await button(p, 'Başla').click();
  await expectText(p, 'Metin 1 / 2');
});

const heardOnce = async (p, after) => { await button(p, 'Dinle').click(); await expectText(p, after); };

test('a listening text plays twice at most and a closed section resumes', async () => {
  const p = await open('sinav/dinleme');
  await button(p, 'Başla').click();
  await expectText(p, 'Parça 1 / 3');
  await expectText(p, 'En çok iki kez dinleyebilirsiniz.');
  await heardOnce(p, 'Bir kez daha dinleyebilirsiniz.');
  await heardOnce(p, 'İki kez dinlediniz.');
  assert.ok(await button(p, 'Dinle').isDisabled());
  await expectNoText(p, 'This is the text about Gym.');
  await p.reload();
  await expectText(p, 'İki kez dinlediniz.');
  assert.ok(await button(p, 'Dinle').isDisabled(), 'yeniden açınca hak yenilenmez');
  await answerText(p, 'Gym', 4);
  await next(p, 'Sonraki parça');
  await expectText(p, 'Parça 2 / 3');
  await p.reload();
  await expectText(p, 'Parça 2 / 3');
  await expectText(p, 'En çok iki kez dinleyebilirsiniz.');
  assert.ok(await button(p, 'Dinle').isEnabled());
  assert.deepEqual(p.errors, []);
});

test('listening stops in the background and goes on without costing a turn', async () => {
  const p = await open('sinav/dinleme');
  await button(p, 'Başla').click();
  await button(p, 'Dinle').click();
  await expectText(p, 'Çalıyor');
  await turn(p, 'hidden');
  await button(p, 'Sürdür').waitFor();
  await turn(p, 'visible');
  await button(p, 'Sürdür').click();
  await expectText(p, 'Bir kez daha dinleyebilirsiniz.');
  assert.equal((await metaOf(p, 'level-listening')).plays, 1);
});

test('the recording stops when its text is left', async () => {
  allSounds(tone(20_000));
  const p = await open('sinav/dinleme');
  await p.evaluate(() => {
    window.sounds = [];
    const { play } = HTMLMediaElement.prototype;
    HTMLMediaElement.prototype.play = function start() { window.sounds.push(this); return play.call(this); };
  });
  const quiet = () => p.waitForFunction(() => window.sounds.at(-1).paused && !window.sounds.at(-1).ended);
  await button(p, 'Başla').click();
  for (const [title, action] of [['Gym', 'Sonraki parça'], ['Library', 'Sonraki parça'], ['Museum', 'Bitir']]) {
    await answerText(p, title, 3);
    await button(p, 'Dinle').click();
    await expectText(p, 'Çalıyor');
    await next(p, action);
    await quiet();
  }
  assert.equal(await p.evaluate(() => window.sounds.length), 3);
});

test('on the phone the questions of a recording need no turning', async () => {
  const p = await open('sinav/dinleme', { device: 'phone' });
  await button(p, 'Başla').click();
  await option(p, 'Gym', 1, 0).check();
  assert.equal(await button(p, 'Sorulara geç').count(), 0);
});

test('without its recordings the listening test neither begins nor goes on', async () => { // boş cevaplardan seviye yazılırdı
  const kept = { set: 'full', done: [], id: 'k2', answers: [null, null, null, null, null], plays: 0, left: 60_000 };
  for (const [meta, ready] of [[{}, '3 recordings, 15 minutes.'], [{ 'level-listening': kept }, 'Parça 1 / 3']]) {
    const p = await open('sinav', { meta });
    await p.route('**/content/audio/level/k5.mp3', (route) => route.fulfill({ status: 404 }));
    await p.evaluate(() => { location.hash = '#/sinav/dinleme'; });
    await expectText(p, 'Bu ekran açılamadı');
    await p.clock.fastForward('20:00');
    assert.deepEqual(await levels(p), []);
    await p.unroute('**/content/audio/level/k5.mp3');
    await button(p, 'Yeniden dene').click();
    await expectText(p, ready);
  }
});

test('while the network hangs the listening test says that it waits for its recordings', async () => {
  const p = await open('sinav');
  await p.route('**/content/audio/level/**', () => {});
  await p.evaluate(() => { location.hash = '#/sinav/dinleme'; });
  await expectText(p, 'Sesler bekleniyor');
  await p.clock.runFor(5000);
  await expectText(p, 'Bu ekran açılamadı');
});

test('a sound that does not open costs no turn', async () => {
  allSounds(Buffer.from('ses değil'));
  const p = await open('sinav/dinleme');
  await button(p, 'Başla').click();
  await button(p, 'Dinle').click();
  await expectText(p, 'Ses açılamadı. İnternete bağlıyken yeniden deneyin.');
  assert.equal((await metaOf(p, 'level-listening')).plays, 0);
});

test('a sound that the network cut off can be tried again', UNCUT, async () => {
  const p = await open('sinav/dinleme');
  await cutSounds(p, 'fails');
  await button(p, 'Başla').click();
  await button(p, 'Dinle').click();
  await expectText(p, 'Ses açılamadı');
  await p.unrouteAll();
  await heardOnce(p, 'Bir kez daha dinleyebilirsiniz.');
});

test('after the listening test the transcript is open to read and hear again', async () => {
  const p = await open('sinav/dinleme');
  await button(p, 'Başla').click();
  await answerText(p, 'Gym', 1);
  await next(p, 'Sonraki parça');
  await answerText(p, 'Bus', 0);
  await next(p, 'Sonraki parça');
  await expectText(p, 'Parça 3 / 3');
  await answerText(p, 'Library', 2); // A2'nin bir üstü: A2 metni kalmadı
  await next(p, 'Bitir');
  await expectText(p, 'Dinleme seviyeniz yaklaşık A2.');
  await p.getByText('Metni göster').first().click();
  await expectText(p, 'This is the text about Gym.');
  const sound = p.locator('audio').first();
  assert.ok(await sound.evaluate((el) => el.controls && el.src.endsWith('/content/audio/level/k2.mp3')));
});

test('a second tap on the chosen answer leaves the question blank again', async () => {
  const p = await open('sinav/okuma');
  await button(p, 'Başla').click();
  await option(p, 'Trains', 1, 2).click();
  assert.deepEqual((await metaOf(p, 'level-reading')).answers, [2, null, null, null, null]);
  await option(p, 'Trains', 1, 2).click();
  assert.equal(await option(p, 'Trains', 1, 2).isChecked(), false);
  assert.deepEqual((await metaOf(p, 'level-reading')).answers, [null, null, null, null, null]);
  await option(p, 'Trains', 1, 0).click();
  assert.ok(await option(p, 'Trains', 1, 0).isChecked());
});

test('the result tells right, wrong and blank answers apart', async () => {
  const p = await open('sinav/okuma', { events: [...STARTED, done('reading', 'B1', { texts: [{ id: 'r2', level: 'B1', right: 3, answers: [0, 0, null, 3, 0] }] })] });
  await expectText(p, 'B1 düzeyi, 5 sorudan 3 doğru');
  assert.deepEqual(await p.locator('.mark').allTextContents(), ['Doğru', 'Yanlış', 'Boş', 'Doğru', 'Doğru']);
  await p.setViewportSize({ width: 300, height: 600 });
  const room = await p.locator('.mark').evaluateAll((marks) => marks.map((el) => {
    const text = document.createRange();
    text.selectNodeContents(el);
    return Math.round(el.getBoundingClientRect().right - text.getBoundingClientRect().right);
  }));
  assert.ok(room.every((px) => px >= 8), `dar ekranda da yazının sağında boşluk kalır: ${room}`);
  const given = p.getByText('Sizin cevabınız:');
  assert.deepEqual(await given.allTextContents(), ['Sizin cevabınız: Trains 2 first']);
});

test('answers left over from an earlier test are not mixed into the short one', async () => {
  const old = { set: 'full', done: [], id: 'r1', answers: [0, null, null, null, null], plays: 0, left: 60_000 };
  const p = await open('sinav/okuma', { at: '2027-03-10T10:00', events: FULL, meta: { 'level-reading': old } });
  await expectText(p, '2 texts, 10 minutes.');
});

test('a section whose open text is gone starts again', async () => {
  const kept = { set: 'full', done: [], id: 'eski', answers: [null, null, null, null, null], plays: 0, left: 60_000 };
  const p = await open('sinav/okuma', { meta: { 'level-reading': kept } });
  await button(p, 'Başla').click();
  await p.getByRole('heading', { name: 'Trains', exact: true }).waitFor();
});
