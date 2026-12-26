import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from '../_helpers.mjs';
import { FIXTURES } from '../fixtures/content.mjs';
import { button, eventsOf, expectNoText, expectText, openApp, report, settled, HOURS, STARTED } from './_app.mjs';

const TRIP = 'A trip that went wrong';
const FRIDAY = '2027-01-08T19:00';
const SUNDAY = '2027-01-10T12:00';
const TUESDAY = '2027-01-12T10:00'; // görev kaçmış, bilgisayar kilitli
const slip = (said, fix, tip_tr = '') => ({ said, fix, type: 'verb', tip_tr });
const AGREE = slip('I am agree', 'I agree', 'agree zaten fiil');
const MONDAY = slip('in Monday', 'on Monday');
const ADVICE = slip('an advice', 'some advice');

const openTalk = (more) => openApp({ at: FRIDAY, first: '2027-01-01', weekly: ['talk'], events: STARTED, route: 'calis/talk@2027-01-10', ...more });
const dataOf = async (p, type) => (await eventsOf(p, type)).map((e) => e.data);
const kept = (p) => p.evaluate(() => window.app.store.meta('talk'));
const said = (p) => p.getByLabel('Söyledikleriniz');
const answer = (p, ...errors) => report(p, { task: 'talk', errors });

/** Başlamış turu konuşur ve bitirir. */
async function speak(p, time = '01:30') {
  await expectText(p, 'Kayıt sürüyor');
  await p.clock.fastForward(time);
  await p.waitForTimeout(600); // ölçülecek kadar ses
  await button(p, 'Bitirdim').click();
  await p.locator('.speaking').waitFor({ state: 'detached' });
}
/** Konuyu seçer, ilk turu anlatır ve dökümünü onaylar. */
async function firstRound(p) {
  await button(p, TRIP).click();
  await button(p, 'Anlatmaya başla').click();
  await speak(p);
  await button(p, 'Devam').click();
}
/** Kayıtta `seconds` saniye konuşulmuş ve `pauses` kez bir buçuk saniye susulmuş gibi ölçülür. */
const pretend = (p, words, seconds, pauses) => p.evaluate(({ words, seconds, pauses }) => {
  const RATE = 16_000;
  window.heard = Array(words).fill('word').join(' ');
  OfflineAudioContext.prototype.decodeAudioData = async () => {
    const samples = Float32Array.from({ length: (seconds + 0.3) * RATE }, (_, i) => 0.3 * Math.sin(i / 5)); // sondaki 0,3 saniye ölçülmez
    for (let i = 0; i < pauses; i += 1) samples.fill(0, (5 + 4 * i) * RATE, (6.5 + 4 * i) * RATE);
    return { getChannelData: () => samples };
  };
}, { words, seconds, pauses });

test('key words, three rounds and one correction in each break', async () => {
  const p = await openTalk({ heard: 'I am agree with my friend' });
  await expectText(p, 'Microsoft'); // sesin nereye gittiği baştan söylenir
  await button(p, TRIP).click();
  await p.getByLabel('Anahtar sözcük 1').fill('train');
  await button(p, 'Anlatmaya başla').click();
  await expectText(p, 'Tur 1 / 3, 4 dakika');
  await expectText(p, 'train');
  await expectText(p, 'what happened');
  await speak(p);
  assert.equal(await said(p).inputValue(), 'I am agree with my friend');
  await said(p).fill('I am agree with my old friend');
  await button(p, 'Devam').click();
  await button(p, 'İstemi kopyala').click();
  const text = await p.evaluate(() => window.copied.at(-1));
  for (const part of [TRIP, 'I am agree with my old friend', 'three times']) assert.ok(text.includes(part), part);

  await answer(p, AGREE, MONDAY, ADVICE);
  await expectText(p, 'agree zaten fiil');
  await expectNoText(p, 'on Monday');
  await button(p, 'İkinci tur').click();
  await expectText(p, 'Tur 2 / 3, 3 dakika');
  await expectText(p, 'I agree'); // tur boyunca da görünür
  await expectText(p, 'train');
  await speak(p);
  await expectText(p, 'on Monday');
  await button(p, 'Üçüncü tur').click();
  await expectText(p, 'Tur 3 / 3, 2 dakika');
  await p.evaluate(() => { window.heard = 'it was a good day'; });
  await speak(p);

  await expectText(p, 'Done.');
  await expectText(p, 'some advice');
  await expectText(p, '5 minutes of talking.'); // üç turun toplamı
  await p.getByLabel('Kaydınız').waitFor();
  const [talk] = await dataOf(p, 'talk');
  assert.deepEqual([talk.topic, talk.rounds.map((r) => [r.seconds, r.words]), talk.text], ['t1', [[240, 7], [180, 6], [120, 5]], 'it was a good day']);
  const [task] = await dataOf(p, 'task');
  assert.deepEqual([task.task, task.occ, task.kind], ['talk', 'talk@2027-01-10', 'full']);
  assert.ok(Math.abs(task.voice - 4.5) < 0.2 && task.minutes >= task.voice, JSON.stringify(task));
  assert.deepEqual((await dataOf(p, 'mistakes')).map((m) => [m.from, m.items.map((x) => x.fix)]), [['talk', ['I agree', 'on Monday', 'some advice']]]);
  assert.equal(await kept(p) ?? null, null);
  assert.deepEqual(p.errors, []);
});

test('in a short week the three rounds are shorter, in both talks of the week', async () => {
  const second = { weekly: ['retell'], route: 'calis/retell@2027-01-10' };
  for (const more of [{}, second]) await expectText(await openTalk({ ...more, events: [...STARTED, HOURS(3)] }), '3, 2 ve 1 dakikada');
  await expectText(await openTalk(), '4, 3 ve 2 dakikada');
});

test('three minutes for key words, not for sentences', async () => {
  const p = await openTalk();
  await button(p, TRIP).click();
  const box = (n) => p.getByLabel(`Anahtar sözcük ${n}`);
  await expectText(p, 'Cümle yazmayın, sözcük yeter.');
  assert.equal(await p.getByRole('timer').innerText(), '3:00');
  await p.keyboard.type('train'); // ilk kutu yazmaya hazırdır
  await p.keyboard.press('Enter');
  await p.keyboard.type('x'.repeat(40));
  assert.deepEqual([await box(1).inputValue(), (await box(2).inputValue()).length, await box(7).count()], ['train', 30, 0]);
  await box(6).press('Enter');
  assert.equal(await p.evaluate(() => document.activeElement.textContent), 'Anlatmaya başla', 'son kutudan düğmeye geçilir, tur başlamaz');
  await p.clock.fastForward('03:01');
  await expectText(p, 'Süre doldu, anlatmaya başlayın.');
  await expectNoText(p, 'Kayıt sürüyor');
  await p.reload();
  assert.equal(await box(1).inputValue(), 'train');
  await button(p, 'Başka konu seç').click();
  await button(p, 'A song that brings back a memory').waitFor();
  assert.deepEqual(p.errors, []);
});

test('a session closed after the first round goes on from the second', async () => {
  const p = await openTalk({ heard: 'last summer I go there' });
  await button(p, TRIP).click();
  await button(p, 'Anlatmaya başla').click();
  await expectText(p, 'Kayıt sürüyor');
  assert.equal(await p.locator('.keywords').count(), 0, 'not alınmadıysa boş liste durmaz');
  await speak(p);
  await said(p).fill('Last summer I go there.');
  await p.reload();
  assert.equal(await said(p).inputValue(), 'Last summer I go there.', 'onaylanmamış döküm de durur');
  await button(p, 'Devam').click();
  await button(p, 'İstemi kopyala').waitFor();
  await p.reload();
  await expectText(p, 'Tur 1 / 3');
  await button(p, 'Kendim düzelteceğim').click();
  await p.getByLabel('Yanlış cümle').fill('I go there last year.');
  await p.getByLabel('Doğrusu').fill('I went there last year.');
  await button(p, 'İkinci tur').click();
  await expectText(p, 'Tur 2 / 3, 3 dakika');
  await expectText(p, 'I went there last year.');
  await speak(p);
  await expectText(p, 'Tur 2 / 3');
  await button(p, 'Üçüncü tur').click(); // ikinci arada düzeltme bulmak zorunda değil
  await speak(p);
  await expectText(p, 'Done.');
  assert.deepEqual(await dataOf(p, 'mistakes'), [{ from: 'talk', items: [{ said: 'I go there last year.', fix: 'I went there last year.', type: null, tip: '' }] }]);
  assert.equal(await p.evaluate(() => window.app.store.meta('code-talk')) ?? null, null, 'kopyalanmış istemin geç gelen raporu sonraki anlatıma sayılmaz');
});

test('a microphone that fails in the second round keeps the first', async () => {
  const p = await openTalk({ heard: 'last summer' });
  await firstRound(p);
  await button(p, 'İstemi kopyala').click();
  await answer(p, AGREE);
  await p.evaluate(() => { window.mic = 'missing'; });
  await button(p, 'İkinci tur').click();
  await expectText(p, 'Mikrofon açılamadı');
  await button(p, 'Sonra yap').click();
  await button(p, 'Kartlar').waitFor();
  assert.equal((await kept(p)).rounds.length, 1);
  await p.evaluate(() => { window.mic = 'works'; window.app.go('calis/talk'); });
  await expectText(p, 'I agree');
  await button(p, 'İkinci tur').click();
  await speak(p);
  await button(p, 'Üçüncü tur').click();
});

test('a correction written before a round that was not told waits in its boxes', async () => {
  const p = await openTalk({ heard: 'last summer I go there' });
  await firstRound(p);
  await button(p, 'Kendim düzelteceğim').click();
  await p.getByLabel('Yanlış cümle').fill('I go\nthere ');
  await p.getByLabel('Doğrusu').fill('I went there');
  await button(p, 'İkinci tur').click();
  await expectText(p, 'Kayıt sürüyor');
  await button(p, 'Kapat').click();
  await p.evaluate(() => window.app.go('calis/talk'));
  await p.getByLabel('Yanlış cümle').waitFor();
  assert.deepEqual([await p.getByLabel('Yanlış cümle').inputValue(), await p.getByLabel('Doğrusu').inputValue()], ['I go there', 'I went there']);
  await p.getByLabel('Doğrusu').fill('I went there twice');
  await button(p, 'İkinci tur').click();
  await expectText(p, 'I went there twice');
  await speak(p);
  await p.getByLabel('Yanlış cümle').waitFor();
  assert.equal(await p.getByLabel('Yanlış cümle').inputValue(), '', 'turu yapılan düzeltme sonraki arada yeniden sorulmaz');
  await button(p, 'Üçüncü tur').click();
  await speak(p);
  await expectText(p, 'Done.');
  assert.deepEqual((await dataOf(p, 'mistakes'))[0].items.map((x) => [x.said, x.fix]), [['I go there', 'I went there twice']]);
});

test('the wrong words are picked from the transcript', async () => {
  const p = await openTalk({ heard: 'last summer I go there with my friends and we stayed two weeks' });
  await firstRound(p);
  await button(p, 'Kendim düzelteceğim').click();
  await p.getByLabel('Yanlış cümle').waitFor();
  await p.locator('.written').evaluate((el) => { // fareyle seçilmiş gibi
    getSelection().setBaseAndExtent(el.firstChild, 12, el.firstChild, 22);
    el.click();
  });
  assert.deepEqual([await p.getByLabel('Yanlış cümle').inputValue(), await p.getByLabel('Doğrusu').inputValue()], ['I go there', 'I go there'], 'doğrusu, üstünde düzeltilir');
  await button(p, 'İkinci tur').click();
  await expectText(p, 'Doğrusu yanlışıyla aynı.');
  await p.getByLabel('Doğrusu').fill('');
  await button(p, 'İkinci tur').click();
  await expectText(p, 'İki kutuyu da doldurun ya da ikisini de boş bırakın.');
  await p.getByLabel('Yanlış cümle').fill('');
  await button(p, 'İkinci tur').click();
  await expectText(p, 'Tur 2 / 3, 3 dakika');
  assert.deepEqual((await kept(p)).errors, []);
});

test('a clean report leaves the breaks without a correction', async () => {
  const p = await openTalk({ heard: 'last summer' });
  await firstRound(p);
  await button(p, 'İstemi kopyala').click();
  await answer(p);
  await expectText(p, 'Raporda hata yok.');
  await button(p, 'İkinci tur').click();
  await speak(p);
  await button(p, 'Üçüncü tur').click();
  await speak(p);
  await expectText(p, 'Done.');
  assert.deepEqual(await dataOf(p, 'mistakes'), []);
});

test('speed and long pauses of the rounds stand side by side, those of the first session below', async () => {
  const round = (seconds, words, talkMs, longPauses) => ({ seconds, words, talkMs, longPauses });
  const before = [round(240, 280, 240_000, 20), round(180, 225, 180_000, 12), round(120, 164, 120_000, 5)];
  const shorter = [round(180, 150, 180_000, 20), round(120, 110, 120_000, 12), round(60, 60, 60_000, 5)]; // turları daha kısa olan oturumla karşılaştırılmaz
  const p = await openTalk({ at: '2027-01-15T19:00', route: 'calis/talk@2027-01-17', events: [...STARTED,
    ev('talk', { topic: 't4', rounds: shorter, text: '' }, '2027-01-06'), ev('talk', { topic: 't3', rounds: before, text: '' }, '2027-01-08'), ev('task', { task: 'talk', occ: 'talk@2027-01-10', kind: 'full', minutes: 24, voice: 9 }, '2027-01-08')] });
  await pretend(p, 160, 120, 5);
  await firstRound(p);
  await button(p, 'İstemi kopyala').click();
  await answer(p, AGREE);
  await expectText(p, 'dakikada 80 sözcük');
  await pretend(p, 180, 120, 3);
  await button(p, 'İkinci tur').click();
  await speak(p);
  await expectText(p, 'dakikada 90 sözcük');
  await pretend(p, 211, 120, 1);
  await button(p, 'Üçüncü tur').click();
  await speak(p);
  await expectText(p, 'İlk oturum, 8 Ocak');
  assert.deepEqual(await p.locator('table tr').evaluateAll((rows) => rows.map((row) => [...row.children].map((x) => x.innerText))), [
    ['', '4 dakika', '3 dakika', '2 dakika'],
    ['Dakikada sözcük', '80', '90', '106'],
    ['Dakikada uzun duraklama', '2,5', '1,5', '0,5'],
    ['İlk oturum, 8 Ocak'],
    ['Dakikada sözcük', '70', '75', '82'],
    ['Dakikada uzun duraklama', '5', '4', '2,5'],
  ]);
});

test('a round ended by mistake can be told again', async () => {
  const p = await openTalk({ heard: 'one two three' });
  await button(p, TRIP).click();
  await button(p, 'Anlatmaya başla').click();
  await speak(p, '00:08');
  await expectText(p, 'Çok kısa sürdü');
  await button(p, 'Yeniden anlat').click();
  await speak(p);
  await said(p).waitFor();
  await button(p, 'Devam').click();
  await button(p, 'Kendim düzelteceğim').click();
  await button(p, 'İkinci tur').click();
  await speak(p, '00:08');
  await button(p, 'Böyle devam et').click();
  await button(p, 'Üçüncü tur').waitFor();
  assert.equal((await kept(p)).rounds.length, 2);
});

test('silence is not a round', async () => {
  const p = await openTalk();
  await p.evaluate(() => { // sessiz bir mikrofon
    navigator.mediaDevices.getUserMedia = async () => new AudioContext().createMediaStreamDestination().stream;
  });
  await button(p, TRIP).click();
  await button(p, 'Anlatmaya başla').click();
  await speak(p);
  await expectText(p, 'Ses duyulmadı');
  await button(p, 'Yeniden kaydet').waitFor();
  assert.deepEqual((await kept(p)).rounds, []);
});

test('a talk that could not be written down goes on without the tool', async () => {
  const p = await openTalk();
  await pretend(p, 0, 90, 2); // ses var, döküm yok
  await button(p, TRIP).click();
  await button(p, 'Anlatmaya başla').click();
  await speak(p);
  await expectText(p, 'Yazıya dökülemedi.');
  await button(p, 'Devam').click();
  await expectText(p, 'Tur 1 / 3');
  assert.equal(await button(p, 'İstemi kopyala').count(), 0, 'gönderilecek metin yok');
  await button(p, 'İkinci tur').click();
  await expectText(p, 'Tur 2 / 3, 3 dakika');
  await speak(p);
  await button(p, 'Üçüncü tur').waitFor();
  await p.getByLabel('Yanlış cümle').waitFor(); // ikinci arada da kendi bulur
});

test('a talk told to the end but not stored yet is finished at the next opening', async () => {
  const plan = [240, 180, 120];
  const p = await openTalk({ meta: { talk: { topic: { id: 't1' }, step: 'rest', plan, notes: [], rounds: plan.map((seconds) => ({ seconds, words: 90, talkMs: 60_000, longPauses: 1 })), text: 'last summer', ms: 180_000, errors: [] } } });
  await expectText(p, 'Done.');
  await expectText(p, '3 minutes of talking.');
  assert.deepEqual((await dataOf(p, 'task')).map((t) => [t.occ, t.kind]), [['talk@2027-01-10', 'full']]);
  assert.equal(await kept(p) ?? null, null);
});

test('two talks on one day keep a recording each', async () => {
  const p = await openTalk({ route: '', at: '2027-01-08T10:00' });
  /** Son turu da anlatılmış oturumu `sound` kaydıyla bitirir. */
  const tell = async (sound) => {
    await p.evaluate(async (sound) => {
      const { app } = window;
      const plan = [240, 180, 120];
      await app.store.putBlob('talk', new Blob([sound]));
      await app.keep('talk', { topic: { id: 't1' }, step: 'rest', plan, notes: [], rounds: plan.map((seconds) => ({ seconds, words: 90, talkMs: 60_000, longPauses: 1 })), text: '', ms: 0, errors: [] });
      app.go('calis/talk');
    }, sound);
    await expectText(p, 'Done.');
    await p.evaluate(() => window.app.go(''));
    await p.locator('.today').waitFor();
  };
  await tell('first');
  await tell('second');
  await p.evaluate(() => window.app.go('gelisim'));
  await p.getByLabel('Kaydınız').nth(1).waitFor();
  assert.deepEqual(await p.getByLabel('Kaydınız').evaluateAll((list) => Promise.all(list.map(async ({ src }) => (await fetch(src)).text()))), ['first', 'second']);
});

test('starting over asks first, and an old report does not count for the new talk', async () => {
  const p = await openTalk({ heard: 'last summer' });
  await firstRound(p);
  await button(p, 'İstemi kopyala').click();
  const old = await p.evaluate(() => window.copied.at(-1));
  await button(p, 'Baştan başla').click();
  await p.getByRole('dialog').getByRole('button', { name: 'Vazgeç' }).click();
  await expectText(p, 'Tur 1 / 3');
  await button(p, 'Baştan başla').click();
  await p.getByRole('dialog').getByRole('button', { name: 'Baştan başla' }).click();
  await button(p, 'Başka konular').waitFor();
  assert.equal(await kept(p) ?? null, null);
  await firstRound(p);
  await button(p, 'İstemi kopyala').click();
  await p.waitForFunction((text) => window.copied.at(-1) !== text, old);
});

test('the short version is one round of two minutes, without a tool', async () => {
  const p = await openTalk({ at: SUNDAY, heard: 'last summer we went to the sea' });
  await button(p, 'Kısa sürüm (2 dakika)').click();
  await expectText(p, 'Microsoft');
  await button(p, 'Üç turu da yapacağım').click();
  await button(p, 'Kısa sürüm (2 dakika)').click();
  await button(p, TRIP).click();
  await expectText(p, 'Hazırlanın');
  await button(p, 'Konuşmaya başla').click();
  await speak(p, '01:58');
  await expectText(p, 'Done.');
  await p.getByLabel('Kaydınız').waitFor();
  const [task] = await dataOf(p, 'task');
  assert.deepEqual([task.occ, task.kind, Math.round(task.voice)], ['talk@2027-01-10', 'short', 2]);
  const [talk] = await dataOf(p, 'talk');
  assert.deepEqual([talk.topic, talk.rounds.map((r) => [r.seconds, r.words]), talk.text], ['t1', [[120, 7]], 'last summer we went to the sea']);
});

test('the short version counts the rounds told before it, not the hours spent waiting for the microphone', async () => {
  const p = await openTalk({ at: SUNDAY, mic: 'denied', heard: 'last summer we went to the sea', meta: { unfinished: { talk: { ms: 600_000, voiceMs: 240_000 } } } });
  await button(p, 'Kısa sürüm (2 dakika)').click();
  await button(p, TRIP).click();
  await expectText(p, 'Mikrofon açılamadı');
  await p.clock.fastForward('03:00:00');
  await p.evaluate(() => { window.mic = 'works'; });
  await button(p, 'Yeniden dene').click();
  await button(p, 'Konuşmaya başla').click();
  await speak(p, '01:58');
  await expectText(p, '2 minutes of talking.');
  const [{ minutes, voice }] = await dataOf(p, 'task');
  assert.deepEqual([minutes, voice].map(Math.round), [14, 6]);
});

const round = (seconds) => ({ seconds, words: 200, talkMs: 200_000, longPauses: 3 });
/** İlk turları anlatılmış, yarım kalmış oturum. */
const halfDone = (step, seconds, more) => ({ meta: { talk: { topic: JSON.parse(FIXTURES['content/topics.json']).find((x) => x.id === 't1'), step, plan: [240, 180, 120], notes: ['train'],
  rounds: seconds.map(round), text: 'I am agree with him', ms: 200_000, errors: [], ...more } } });

test('on the last day the rounds told so far are enough', async () => {
  const whole = ev('talk', { topic: 't2', rounds: [240, 180, 120].map(round), text: '' }, '2027-01-02');
  const p = await openTalk({ at: SUNDAY, events: [...STARTED, whole], ...halfDone('rest', [240], { errors: [{ said: 'I am agree', fix: 'I agree', type: 'verb', tip: '' }] }) });
  await button(p, 'İkinci tur').waitFor();
  await p.evaluate(() => window.app.store.putBlob('talk', new Blob(['ses'])));
  await button(p, 'Kısa sürümü bitir').click();
  await expectText(p, 'Done.');
  await expectText(p, '3 minutes of talking.');
  await p.getByLabel('Kaydınız').waitFor();
  assert.equal(await p.evaluate(async () => {
    const { ts } = window.app.events.findLast((e) => e.type === 'talk');
    return window.app.store.getBlob(`talk-${ts}`);
  }) ?? null, null, 'Gelişim yalnızca bütün turları anlatılmış oturumun kaydını çalar');
  assert.deepEqual((await dataOf(p, 'task')).map((t) => [t.occ, t.kind]), [['talk@2027-01-10', 'short']]);
  assert.deepEqual((await dataOf(p, 'talk')).map((t) => [t.topic, t.rounds.length]), [['t2', 3], ['t1', 1]]);
  assert.deepEqual((await dataOf(p, 'mistakes')).map((m) => m.items.length), [1]);
  assert.equal(await kept(p) ?? null, null);
  assert.deepEqual(p.errors, []);
});

test('a mistake written just before the short end is not lost', async () => {
  const p = await openTalk({ at: SUNDAY, ...halfDone('own', [240, 180], { own: true }) });
  await p.getByLabel('Yanlış cümle').fill('I am agree');
  await button(p, 'Kısa sürümü bitir').click();
  await expectText(p, 'İki kutuyu da doldurun');
  await p.getByLabel('Doğrusu').fill('I agree');
  await button(p, 'Kısa sürümü bitir').click();
  await expectText(p, 'Done.');
  assert.deepEqual((await dataOf(p, 'mistakes')).flatMap((m) => m.items.map((x) => x.fix)), ['I agree']);
  assert.deepEqual((await dataOf(p, 'task')).map((t) => t.kind), ['short']);
});

test('the short version is offered on every screen of a half-done talk, on the last day only', async () => {
  const short = (p) => p.getByRole('button', { name: /^Kısa sürüm/ });
  for (const [step, seconds, screen, name] of [['prepare', [], 'Anlatmaya başla', 'Kısa sürüm (2 dakika)'], ['ask', [240], 'İstemi kopyala', 'Kısa sürümü bitir']]) {
    const p = await openTalk({ at: SUNDAY, ...halfDone(step, seconds) });
    await button(p, screen).waitFor();
    assert.deepEqual(await short(p).allInnerTexts(), [name]);
    const before = await openTalk(halfDone(step, seconds));
    await button(before, screen).waitFor();
    assert.equal(await short(before).count(), 0);
  }
});

test('before the last day there is no short version', async () => {
  const p = await openTalk();
  await button(p, TRIP).waitFor();
  assert.equal(await button(p, 'Kısa sürüm (2 dakika)').count(), 0);
});

test('the lock leads straight to the short version', async () => {
  const p = await openTalk({ at: TUESDAY, route: '' });
  await expectText(p, 'Önce bu: 4/3/2 anlatım');
  await button(p, 'Şimdi konuşamam').waitFor();
  await button(p, 'Kısa sürüm (2 dakika)').click();
  await button(p, 'Üç turu da yapacağım').waitFor();
});

test('from March the second talk of the week counts for its own task', async () => {
  const done = ev('task', { task: 'talk', occ: 'talk@2027-03-14', kind: 'full', minutes: 24, voice: 9 }, '2027-03-09');
  const p = await openTalk({ at: '2027-03-11T19:00', heard: 'last summer', weekly: ['talk', 'retell'], first: '2027-03-07', route: 'calis',
    events: [...STARTED, ev('task', { task: 'talk', occ: 'talk@2027-03-07', kind: 'full', minutes: 24, voice: 9 }, '2027-03-05'), ev('task', { task: 'retell', occ: 'retell@2027-03-07', kind: 'full', minutes: 24, voice: 9 }, '2027-03-06'), done] });
  await button(p, '4/3/2 anlatım').waitFor();
  assert.equal(await p.getByRole('heading', { name: '4/3/2 anlatım' }).count(), 1, 'listede bir kez durur');
  await button(p, '4/3/2 anlatım').click();
  await button(p, TRIP).waitFor();
  await p.evaluate(() => window.app.go(''));
  await p.locator('[data-task=retell]').getByRole('button').first().click(); // Bugün'den de açılır
  await firstRound(p);
  await button(p, 'Kendim düzelteceğim').click();
  for (const name of ['İkinci tur', 'Üçüncü tur']) {
    await button(p, name).click();
    await speak(p);
  }
  await expectText(p, 'Done.');
  const { task, occ } = (await dataOf(p, 'task')).at(-1);
  assert.deepEqual([task, occ], ['retell', 'retell@2027-03-14']);
});

/** Mart'ın ilk haftasında iki anlatım da yapılmış; `more` ondan sonrası. */
const inMarch = (at, ...more) => openTalk({ at, heard: 'last summer', weekly: ['talk', 'retell'], first: '2027-03-07', route: 'calis',
  events: [...STARTED, talkDone('talk', '2027-03-07', 'full', '2027-03-05'), ...more] });
const talkDone = (task, sunday, kind, day) => ev('task', { task, occ: `${task}@${sunday}`, kind, minutes: 24, voice: 9 }, day);

test('on the last day a second short talk counts for the second task, not for the first one again', async () => {
  const p = await inMarch('2027-03-14T19:00', talkDone('retell', '2027-03-07', 'full', '2027-03-06'), talkDone('talk', '2027-03-14', 'short', '2027-03-14'));
  await button(p, '4/3/2 anlatım').click();
  await button(p, 'Kısa sürüm (2 dakika)').click();
  await button(p, TRIP).click();
  await button(p, 'Konuşmaya başla').click();
  await speak(p, '01:58');
  await expectText(p, 'Done.');
  const { occ, kind } = (await dataOf(p, 'task')).at(-1);
  assert.deepEqual([occ, kind], ['retell@2027-03-14', 'short']);
});

test('a missed second talk is done before the first one of the new week', async () => {
  const p = await inMarch('2027-03-09T19:00', ev('unlock', { occ: 'retell@2027-03-07', text: 'I will do it tomorrow.' }, '2027-03-09'));
  await p.locator('.block', { has: button(p, '4/3/2 anlatım') }).getByText('Son tarihi geçen görev').waitFor();
});

test('the phone says that the talk is done on the computer', async () => {
  const p = await openTalk({ device: 'phone', at: SUNDAY, route: '' });
  const block = p.locator('[data-task=talk]');
  await block.getByText('Bilgisayarda yapılır.').waitFor();
  await block.getByText('Kısa sürüm yeter: 2 dakika').waitFor();
  assert.equal(await block.getByRole('button').count(), 0);
  await settled(p);
});
