import { test } from 'node:test';
import assert from 'node:assert/strict';
import { button, expectText, expectNoText, settled, STARTED } from './_app.mjs';
import { done, FULL, levels, metaOf, openLevel, pasteReport, rated } from './_level.mjs';

const said = (p) => p.getByLabel('Söyledikleriniz');
const next = async (p, name = 'Sonraki soru') => { await button(p, name).click(); await settled(p); };
const kept = (p) => metaOf(p, 'level-speaking');

/** Soruyu açar, biraz konuşur ve bitirir. */
async function speakOnce(p) {
  await button(p, 'Hazırım').click();
  await expectText(p, 'Kayıt sürüyor');
  await p.waitForTimeout(500);
  await button(p, 'Bitirdim').click();
  await said(p).waitFor();
}

/** Açılan her mikrofonu `window.streams` içinde tutar. */
const watchMicrophone = (p) => p.evaluate(() => {
  window.streams = [];
  const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (wanted) => {
    const stream = await open(wanted);
    window.streams.push(stream);
    return stream;
  };
});
const microphoneClosed = (p) => p.waitForFunction(() => window.streams.length && window.listening === 0
  && window.streams.every((stream) => stream.getTracks().every((track) => track.readyState === 'ended')));

test('an answer is recorded, written down, corrected and measured', async () => {
  const p = await openLevel('speaking', { heard: 'i usually study at the library' });
  await watchMicrophone(p);
  await expectText(p, '5 questions, 20 minutes.');
  await button(p, 'Başla').click();
  await expectText(p, 'Soru 1 / 5');
  await expectNoText(p, 'Where do you study?');
  assert.equal(await button(p, 'Söylediğimi yazacağım').count(), 0, 'konuşmak varken yazma önerilmez');
  await speakOnce(p);
  await microphoneClosed(p);
  await expectText(p, 'Where do you study?');
  assert.equal(await said(p).inputValue(), 'i usually study at the library');
  assert.ok(await p.locator('audio').evaluate((el) => el.controls && el.src.startsWith('blob:')));
  await p.waitForFunction(() => Number.isFinite(document.querySelector('audio').duration) && document.querySelector('audio').currentTime === 0);
  await said(p).fill('I usually study at the library. ');
  await next(p);
  await expectText(p, 'Soru 2 / 5');
  const { answers } = await kept(p);
  assert.deepEqual([answers[0].id, answers[0].text], ['s1', 'I usually study at the library.']);
  assert.ok(answers[0].metrics.talkMs >= 0 && answers[0].metrics.longPauses === 0, JSON.stringify(answers[0].metrics));
  assert.ok(await p.evaluate(async () => (await window.app.store.getBlob('speaking-full-s1')).size > 0));
  assert.deepEqual(p.errors, []);
});

test('a microphone unplugged while preparing is named, then the answer can still be recorded', async () => {
  const p = await openLevel('speaking', { answered: 4 });
  await watchMicrophone(p);
  await button(p, 'Hazırım').click();
  await expectText(p, 'Hazırlanın');
  await p.evaluate(() => window.streams[0].getTracks().forEach((track) => track.stop()));
  await p.clock.fastForward('01:00');
  await expectText(p, 'Mikrofon açılamadı');
  await button(p, 'Yeniden dene').click();
  await expectText(p, 'Kayıt sürüyor');
});

test('a refused microphone never loses the section', async () => {
  const p = await openLevel('speaking', { mic: 'denied', answered: 2 });
  await expectText(p, '90 seconds to talk.');
  await button(p, 'Hazırım').click();
  await expectText(p, 'Mikrofon açılamadı');
  await expectNoText(p, 'Compare cities and villages.');
  await button(p, 'Yeniden dene').waitFor();
  await button(p, 'Sonra yap').waitFor();
  await button(p, 'Söylediğimi yazacağım').click();
  await expectText(p, 'Compare cities and villages.');
  assert.equal(await button(p, 'Yeniden kaydet').count(), 0, 'kaydedilmiş bir şey yok');
  await p.getByRole('textbox').fill('I usually study at home.');
  await next(p);
  await expectText(p, 'Soru 4 / 5');
  assert.deepEqual((await kept(p)).answers[2], { id: 's3', text: 'I usually study at home.', metrics: null, typed: true });
  await button(p, 'Söylediğimi yazacağım').waitFor(); // sonraki soruda da yazabilir
  await p.evaluate(() => { window.mic = 'works'; });
  await speakOnce(p);
  await expectText(p, 'Should phones be banned in class?');
});

test('the microphone can be allowed and tried again, or the section left for later', async () => {
  const p = await openLevel('speaking', { mic: 'missing', answered: 2 });
  await button(p, 'Hazırım').click();
  await expectText(p, 'Bağlı mikrofon bulunamadı.');
  await p.evaluate(() => { window.mic = 'works'; });
  await button(p, 'Yeniden dene').click();
  await expectText(p, 'Kayıt sürüyor');
  await expectText(p, 'Compare cities and villages.');
  const later = await openLevel('speaking', { mic: 'denied', answered: 2 });
  await button(later, 'Hazırım').click();
  await button(later, 'Sonra yap').click();
  await later.getByRole('heading', { name: 'Seviye sınavı', level: 1 }).or(later.getByRole('button', { name: 'Kartlar' })).first().waitFor();
  assert.equal((await kept(later)).answers.length, 2);
});

test('an empty transcript can be typed while listening to the recording', async () => {
  const p = await openLevel('speaking', { heard: '', answered: 1 });
  await speakOnce(p);
  await expectText(p, 'Yazıya dökülemedi. Kaydı dinleyip yazabilirsiniz.');
  await said(p).fill('I went to Izmir.');
  await next(p);
  await expectText(p, 'Soru 3 / 5');
  assert.equal((await kept(p)).answers[1].text, 'I went to Izmir.');
});

test('a recording without a word can be made again', async () => {
  const p = await openLevel('speaking', { heard: '', answered: 1 });
  await speakOnce(p);
  await p.evaluate(() => { window.heard = 'i went to izmir'; });
  await button(p, 'Yeniden kaydet').click();
  await expectText(p, 'Kayıt sürüyor');
  await button(p, 'Bitirdim').click();
  await said(p).waitFor();
  assert.equal(await said(p).inputValue(), 'i went to izmir');
  assert.equal(await button(p, 'Yeniden kaydet').count(), 0);
});

test('an answer left empty is asked about first', async () => {
  const p = await openLevel('speaking', { heard: '', answered: 1 });
  await speakOnce(p);
  await button(p, 'Sonraki soru').click();
  await p.getByRole('dialog', { name: 'Cevap boş' }).waitFor();
  await button(p, 'Geri dön').click();
  await button(p, 'Sonraki soru').click();
  await button(p, 'Boş bırak').click();
  await expectText(p, 'Soru 3 / 5');
});

test('Escape in the question about an empty answer goes back to the answer', async () => {
  const p = await openLevel('speaking', { heard: '', answered: 1 });
  await speakOnce(p);
  await button(p, 'Sonraki soru').click();
  await p.getByRole('dialog', { name: 'Cevap boş' }).waitFor();
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => document.activeElement.matches('textarea')); // yeni çizilen kutu yazmaya hazırdır
  await said(p).fill('I went to Izmir.');
  await next(p);
  await expectText(p, 'Soru 3 / 5');
  assert.equal((await kept(p)).answers[1].text, 'I went to Izmir.');
});

test('the last answer may stay empty when there are others', async () => {
  const p = await openLevel('speaking', { heard: '', answered: 4 });
  await button(p, 'Hazırım').click();
  await button(p, 'Konuşmaya başla').click();
  await expectText(p, 'Kayıt sürüyor');
  await button(p, 'Bitirdim').click();
  await button(p, 'Bitir').click();
  await button(p, 'Boş bırak').click();
  await expectText(p, 'Puan 1 / 2');
  const { prompt } = await pasteReport(p, 'B1');
  assert.ok(prompt.includes('Talk about a person who helped you.\n</question>\n<answer>\n(no answer)'));
});

test('closing the app after speaking loses neither the text nor the recording', async () => {
  const p = await openLevel('speaking', { heard: 'i went to izmir', answered: 1 });
  await speakOnce(p);
  await said(p).fill('I went to Izmir with friends.');
  await p.reload();
  await expectText(p, 'What did you do last weekend?');
  assert.equal(await said(p).inputValue(), 'I went to Izmir with friends.');
  assert.ok(await p.locator('audio').evaluate((el) => el.src.startsWith('blob:')));
  await next(p);
  await expectText(p, 'Soru 3 / 5');
});

test('the recording ends by itself when the time is over', async () => {
  const p = await openLevel('speaking', { heard: 'we went to izmir', answered: 1 });
  await button(p, 'Hazırım').click();
  await expectText(p, 'Kayıt sürüyor');
  await p.getByRole('timer').getByText(/^(1:00|0:5\d)$/).waitFor();
  await p.clock.fastForward('01:00');
  await said(p).waitFor();
  assert.equal(await said(p).inputValue(), 'we went to izmir');
});

test('while the last words are being written down it says so', async () => {
  const p = await openLevel('speaking', { heard: 'we went to izmir', answered: 1 });
  await button(p, 'Hazırım').click();
  await expectText(p, 'Kayıt sürüyor');
  await p.clock.pauseAt(await p.evaluate(() => Date.now() + 5000));
  await button(p, 'Bitirdim').click();
  await expectText(p, 'Yazıya dökülüyor');
  await expectNoText(p, 'Kayıt sürüyor');
  await p.clock.resume();
  await said(p).waitFor();
});

test('the last question gives a minute to prepare', async () => {
  const p = await openLevel('speaking', { heard: 'my teacher helped me', answered: 4 });
  await expectText(p, '1 minute to prepare, 2 minutes to talk.');
  await button(p, 'Hazırım').click();
  await expectText(p, 'Talk about a person who helped you.');
  await expectNoText(p, 'Kayıt sürüyor');
  await p.getByRole('timer').getByText(/^(1:00|0:5\d)$/).waitFor();
  await p.clock.fastForward('01:00');
  await expectText(p, 'Kayıt sürüyor');
  await p.getByRole('timer').getByText(/^(2:00|1:5\d)$/).waitFor();
  await button(p, 'Bitirdim').click();
  await next(p, 'Bitir');
  await expectText(p, 'Puan 1 / 2');
  const { prompt } = await pasteReport(p, 'B1');
  for (const part of ['automatic transcripts', 'my teacher helped me', 'Talk about a person who helped you.', 'Speaking at B1']) assert.ok(prompt.includes(part), part);
  await pasteReport(p, 'B1');
  await expectText(p, 'Konuşma seviyeniz yaklaşık B1.');
  assert.equal((await levels(p))[0].detail.answers.length, 5);
  await p.getByText('Talk about a person who helped you.').click();
  assert.ok(await p.locator('audio').last().evaluate((el) => el.src.startsWith('blob:')), 'kayıt sonuçta dinlenir');
});

test('the preparation can be cut short', async () => {
  const p = await openLevel('speaking', { answered: 4 });
  await button(p, 'Hazırım').click();
  await button(p, 'Konuşmaya başla').click();
  await expectText(p, 'Kayıt sürüyor');
});

test('leaving during a recording closes the microphone', async () => {
  const p = await openLevel('speaking', { answered: 1 });
  await watchMicrophone(p);
  await button(p, 'Hazırım').click();
  await expectText(p, 'Kayıt sürüyor');
  await button(p, 'Kapat').click();
  await microphoneClosed(p);
  await p.evaluate(() => { location.hash = '#/sinav/konusma'; });
  await button(p, 'Hazırım').waitFor();
  await expectText(p, 'Soru 2 / 5');
});

test('a recording that cannot be stored still gives its text', async () => {
  const p = await openLevel('speaking', { heard: 'i went to izmir', answered: 1 });
  await p.evaluate(() => { window.app.store.putBlob = () => Promise.reject(new DOMException('yer yok', 'QuotaExceededError')); });
  await speakOnce(p);
  assert.equal(await said(p).inputValue(), 'i went to izmir');
  await next(p);
  await expectText(p, 'Soru 3 / 5');
  assert.deepEqual(p.errors, []);
});

test('a section without a single answer starts again instead of being scored', async () => {
  const blank = ['s1', 's2', 's3', 's4'].map((id) => ({ id, text: '', metrics: null }));
  const p = await openLevel('speaking', { heard: '', meta: { 'level-speaking': { set: 'full', answers: blank } } });
  await button(p, 'Hazırım').click();
  await button(p, 'Konuşmaya başla').click();
  await expectText(p, 'Kayıt sürüyor');
  await button(p, 'Bitirdim').click();
  await button(p, 'Bitir').click();
  await expectText(p, 'Öbür cevaplar da boş, puanlanacak bir şey yok.');
  await button(p, 'Baştan başla').click();
  await expectText(p, '5 questions, 20 minutes.');
  assert.equal(await kept(p), null);
});

test('the short test has its own questions', async () => {
  const p = await openLevel('speaking', { heard: 'bread and cheese', at: '2027-03-10T10:00', events: FULL });
  await expectText(p, '1 question, 15 minutes.');
  await button(p, 'Başla').click();
  await expectText(p, 'Soru 1 / 1');
  await speakOnce(p);
  await expectText(p, 'What do you eat in the morning?');
  await next(p, 'Bitir');
  await pasteReport(p, 'B1+');
  await pasteReport(p, 'B1+');
  await expectText(p, 'Konuşma seviyeniz yaklaşık B1+.');
  const { set, detail } = (await levels(p)).at(-1);
  assert.deepEqual([set, detail.answers.map((a) => a.id)], ['short1', ['s6']]);
});

test('answers left over from an earlier test are not mixed into the short one', async () => {
  const old = { set: 'full', answers: [{ id: 's1', text: 'at the library', metrics: null }] };
  const p = await openLevel('speaking', { at: '2027-03-10T10:00', events: FULL, meta: { 'level-speaking': old } });
  await expectText(p, '1 question, 15 minutes.');
});

test('recording again does not give the preparation minute twice', async () => {
  const p = await openLevel('speaking', { heard: '', answered: 4 });
  await button(p, 'Hazırım').click();
  await button(p, 'Konuşmaya başla').click();
  await button(p, 'Bitirdim').click();
  await button(p, 'Yeniden kaydet').click();
  await expectText(p, 'Kayıt sürüyor');
});

test('leaving during the preparation closes the microphone too', async () => {
  const p = await openLevel('speaking', { answered: 4 });
  await watchMicrophone(p);
  await button(p, 'Hazırım').click();
  await expectText(p, 'Hazırlanın');
  await button(p, 'Kapat').click();
  await microphoneClosed(p);
});

test('the result tells how each answer was given', async () => {
  const answers = [
    { id: 's1', text: 'at the library', metrics: { talkMs: 41_200, longPauses: 2, longestMs: 2350 } },
    { id: 's2', text: 'i went to izmir', metrics: { talkMs: 30_000, longPauses: 0, longestMs: 400 } },
    { id: 's3', text: 'I like villages.', metrics: null, typed: true },
    { id: 's4', text: '', metrics: null },
    { id: 's5', text: 'Robots help doctors.', metrics: { talkMs: 0, longPauses: 0, longestMs: 0 } },
  ];
  const p = await openLevel('speaking', { events: [...STARTED, done('speaking', 'B1', { ...rated('B1'), answers })] });
  await expectText(p, 'Konuşma seviyeniz yaklaşık B1.');
  const told = async (question) => { await p.getByText(question).click(); return p.locator('details[open] .body').last().innerText(); };
  assert.match(await told('Where do you study?'), /at the library\s+Konuşmanız 41 saniye sürdü, 2 kez bir saniyeden uzun durdunuz. En uzunu 2,4 saniye./);
  assert.match(await told('What did you do last weekend?'), /Konuşmanız 30 saniye sürdü, uzun duraklama yok./);
  assert.match(await told('Compare cities and villages.'), /I like villages.\s+Yazarak cevapladınız./);
  assert.equal(await told('Should phones be banned in class?'), 'Boş bıraktınız.');
  assert.equal(await told('Talk about a person who helped you.'), 'Robots help doctors.', 'sessiz kayıtta ölçülecek bir şey yok');
  assert.equal(await p.locator('audio').count(), 0, 'bu cihazda kayıt yok');
});
