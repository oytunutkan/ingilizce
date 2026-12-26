import { test } from 'node:test';
import assert from 'node:assert/strict';
import { button, expectNoText, expectText, openApp, settled, STARTED } from './_app.mjs';

const open = (more) => openApp({ at: '2027-01-05T10:00', events: STARTED, heard: 'hello there my friend', ...more });

/** Boş bir ekranda adımı doğrudan çağırır; sonucu `window.result`a yazar. */
const start = (p, step, turn = {}, ...rest) => p.evaluate(async ({ step, turn, rest }) => {
  const { voiceSteps } = await import('/js/ui/voice.js');
  window.result = null;
  window.changes = [];
  window.leaving ??= new AbortController();
  const steps = voiceSteps(document.querySelector('#ekran'), window.app, window.leaving.signal);
  const full = { place: 'Deneme', ask: ['Say hello.'], seconds: 60, name: 'deneme', ...turn };
  steps[step](full, ...rest, step === 'check' ? (spoken) => window.changes.push(spoken.text) : undefined).then((x) => { window.result = x; });
}, { step, turn, rest });
const result = async (p) => {
  await p.waitForFunction(() => window.result);
  return p.evaluate(() => window.result);
};

test('a refused microphone waits for an answer and the turn goes on', async () => {
  const p = await open({ mic: 'denied' });
  await start(p, 'take');
  await expectText(p, 'Mikrofon açılamadı');
  await expectNoText(p, 'Söylediğimi yazacağım'); // yalnızca `mayType` ile sunulur
  await p.evaluate(() => { window.mic = 'works'; });
  await button(p, 'Yeniden dene').click();
  await button(p, 'Bitirdim').click();
  const { text, heard } = await result(p);
  assert.deepEqual([text, heard], ['hello there my friend', true]);
});

test('where typing is allowed a refused microphone offers it', async () => {
  const p = await open({ mic: 'missing' });
  await start(p, 'take', { mayType: true });
  await button(p, 'Söylediğimi yazacağım').click();
  assert.deepEqual(await result(p), { text: '', metrics: null, heard: false, ms: 0, typed: true });
});

test('while talking the question and the notes stay in sight', async () => {
  const p = await open();
  await start(p, 'take', { hints: ['train, station'] });
  await expectText(p, 'Kayıt sürüyor');
  assert.match(await p.locator('.half.en').innerText(), /Say hello\./);
  assert.match(await p.locator('.half.tr').innerText(), /train, station/);
  await expectText(p, 'Deneme');
  await p.waitForTimeout(500);
  await button(p, 'Bitirdim').click();
  const { metrics } = await result(p);
  assert.ok(metrics.talkMs >= 0, JSON.stringify(metrics));
  assert.ok(await p.evaluate(async () => (await window.app.store.getBlob('deneme')).size > 0));
});

test('the length of the talk is measured without the preparation', async () => {
  const p = await open();
  await start(p, 'take', { seconds: 180, prepare: 60 });
  await expectText(p, 'Hazırlanın');
  await p.clock.fastForward('00:30');
  await button(p, 'Konuşmaya başla').click();
  await expectText(p, 'Kayıt sürüyor');
  await p.clock.fastForward('02:00');
  await button(p, 'Bitirdim').click();
  const { ms } = await result(p);
  assert.ok(ms >= 120_000 && ms < 130_000, String(ms));
});

test('misheard words are corrected before the text is used', async () => {
  const p = await open();
  await start(p, 'check', {}, { text: 'hello their my friend', metrics: { talkMs: 3000, longPauses: 0, longestMs: 0 }, heard: true }, 'Devam');
  await expectText(p, 'Say hello.');
  await expectText(p, 'Yanlış anlaşılan sözcükleri düzeltin.');
  await p.getByLabel('Söyledikleriniz').fill('hello there my friend ');
  assert.deepEqual(await p.evaluate(() => window.changes), ['hello there my friend '], 'yarım kalan düzeltme saklanabilsin');
  await button(p, 'Devam').click();
  assert.deepEqual(await result(p), { text: 'hello there my friend', metrics: { talkMs: 3000, longPauses: 0, longestMs: 0 }, heard: true });
});

test('a turn nobody heard can be recorded again, with its own measures', async () => {
  const p = await open();
  await start(p, 'check', { prepare: 60 }, { text: '', metrics: null, heard: false }, 'Devam');
  await expectText(p, 'Yazıya dökülemedi.');
  assert.ok(await p.getByLabel('Söyledikleriniz').evaluate((el) => el === document.activeElement), 'yazacak yer hazır');
  await button(p, 'Yeniden kaydet').click();
  await expectText(p, 'Kayıt sürüyor'); // hazırlık yeniden verilmez
  await p.waitForTimeout(500); // ölçülecek kadar ses olsun
  await button(p, 'Bitirdim').click();
  await p.getByLabel('Söyledikleriniz').waitFor();
  await settled(p);
  assert.deepEqual(await p.evaluate(() => window.changes), ['hello there my friend']);
  await button(p, 'Devam').click();
  const { text, metrics, heard } = await result(p);
  assert.deepEqual([text, heard, metrics !== null], ['hello there my friend', true, true]);
});

test('a second press on the finish button changes nothing', async () => {
  const p = await open();
  await start(p, 'take');
  await expectText(p, 'Kayıt sürüyor');
  await button(p, 'Bitirdim').dblclick();
  assert.equal((await result(p)).text, 'hello there my friend');
});

/** Kaydı başlatır; açılan mikrofon `window.stream`dedir. */
async function record(p, step, turn) {
  await p.evaluate(() => {
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (wanted) => (window.stream = await real(wanted));
  });
  await start(p, step, turn);
  if (turn?.prepare) await button(p, 'Konuşmaya başla').click();
  await expectText(p, 'Kayıt sürüyor');
}
/** Kulaklık çekilmiş gibi: tarayıcı sesi bitirir ve haber verir. */
const unplug = (p) => p.evaluate(() => {
  const [track] = window.stream.getAudioTracks();
  track.stop();
  track.dispatchEvent(new Event('ended'));
});

test('a microphone lost while talking is told at once, and what was said so far can be used', async () => {
  const p = await open();
  await record(p, 'take', { seconds: 240 });
  await p.clock.fastForward('01:30');
  await p.waitForTimeout(500);
  await unplug(p);
  await expectText(p, 'Mikrofon kesildi');
  await expectText(p, 'Buraya kadar söyledikleriniz kaydedildi.');
  assert.equal(await p.evaluate(() => window.result), null, 'kullanıcıya sorulur');
  await button(p, 'Böyle devam et').click();
  const { text, heard, ms, metrics, ...more } = await result(p);
  assert.deepEqual([text, heard, metrics !== null, more], ['hello there my friend', true, true, {}]);
  assert.ok(ms >= 90_000 && ms < 100_000, String(ms));
});

test('after the microphone was lost the turn is recorded again without a new preparation', async () => {
  const p = await open();
  await p.evaluate(() => { window.mic = 'works'; });
  await record(p, 'take', { seconds: 60, prepare: 60 });
  await p.clock.fastForward('00:40');
  await unplug(p);
  await p.evaluate(() => { window.mic = 'missing'; });
  await button(p, 'Yeniden kaydet').click();
  await expectText(p, 'Bağlı mikrofon bulunamadı.');
  await p.evaluate(() => { window.mic = 'works'; });
  await button(p, 'Yeniden dene').click();
  await expectText(p, 'Kayıt sürüyor');
  await button(p, 'Bitirdim').click();
  assert.ok((await result(p)).ms < 10_000, 'ölçüler yeni kaydındır');
});

test('a microphone lost before anything was said leaves nothing to go on with', async () => {
  const p = await open({ heard: '' });
  await p.evaluate(() => { OfflineAudioContext.prototype.decodeAudioData = async () => ({ getChannelData: () => new Float32Array(16_000) }); });
  await record(p, 'take', { mayType: true });
  await unplug(p);
  await expectText(p, 'Mikrofon kesildi');
  await expectNoText(p, 'Buraya kadar');
  assert.equal(await button(p, 'Böyle devam et').count(), 0);
  await button(p, 'Söylediğimi yazacağım').click();
  assert.equal((await result(p)).typed, true);
});

test('a short turn cut by the microphone is asked about once', async () => {
  const p = await open();
  await record(p, 'tell', { seconds: 240 });
  await p.clock.fastForward('00:10');
  await unplug(p);
  await button(p, 'Böyle devam et').click();
  assert.equal((await result(p)).text, 'hello there my friend');
});

test('a microphone lost after the turn was finished is no news', async () => {
  const p = await open();
  await record(p, 'take');
  await button(p, 'Bitirdim').click();
  await expectText(p, 'Yazıya dökülüyor');
  await unplug(p);
  assert.equal((await result(p)).text, 'hello there my friend');
});

test('leaving while talking closes the microphone', async () => {
  const p = await open();
  await record(p, 'take');
  await p.evaluate(() => window.leaving.abort());
  await p.waitForFunction(() => window.listening === 0 && window.stream.getTracks().every((track) => track.readyState === 'ended'));
});
