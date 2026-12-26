import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from '../_helpers.mjs';
import { FIXTURES } from '../fixtures/content.mjs';
import { button, eventsOf, expectNoText, expectText, link, openApp, report, settled, HOURS, LEVELS, STARTED, WEBKIT } from './_app.mjs';

const TRIP = 'A trip that went wrong';
const COMPUTER = 'My first computer';
const FRIDAY = '2027-01-08T19:00';
const SUNDAY = '2027-01-10T12:00';
const TUESDAY = '2027-01-12T10:00'; // görev kaçmış, bilgisayar kilitli
const RECORDS = { skip: WEBKIT && 'bu motorun Windows yapımı ses kaydetmez' };
const CHAT = { task: 'chat', turns: 18, errors: [{ said: 'I am agree', fix: 'I agree', type: 'verb', tip_tr: 'agree zaten fiil' }], words: [{ en: 'deadline', tr: 'son tarih', ex: 'The deadline is Friday.' }] };

const openChat = (more) => openApp({ at: FRIDAY, first: '2027-01-01', weekly: ['chat'], events: STARTED, route: 'calis/chat@2027-01-10', ...more });
const dataOf = async (p, type) => (await eventsOf(p, type)).map((e) => e.data);
const prompt = (p) => p.evaluate(() => window.copied.at(-1));
const offered = (p) => p.locator('.topic h2').allInnerTexts();
async function start(p, topic = TRIP) {
  await button(p, topic).click();
  await button(p, 'İstemi kopyala').click();
}
async function save(p, how = 'Sesli konuştum') {
  await p.getByLabel(how).check();
  await button(p, 'Kaydet').click();
}

test('a spoken chat finishes the task and gives drills and cards', async () => {
  const p = await openChat();
  await start(p);
  await p.clock.fastForward('22:00');
  await p.reload(); // telefon uygulamayı arkada kapatabilir
  await expectText(p, TRIP);
  await report(p, CHAT);
  assert.equal(await p.getByLabel('Kaç dakika sürdü?').inputValue(), '22');
  await save(p);
  await expectText(p, 'I agree');
  await expectText(p, '22 minutes of conversation.');
  assert.deepEqual(await dataOf(p, 'task'), [{ task: 'chat', occ: 'chat@2027-01-10', kind: 'full', minutes: 22, voice: 22 }]);
  assert.deepEqual(await dataOf(p, 'chat'), [{ topic: 't1', minutes: 22, turns: 18, mode: 'voice', summary: null }]);
  assert.deepEqual(await dataOf(p, 'mistakes'), [{ from: 'chat', items: [{ said: 'I am agree', fix: 'I agree', type: 'verb', tip: 'agree zaten fiil' }] }]);
  await button(p, 'Karta ekle').click();
  await expectText(p, 'Eklendi');
  assert.deepEqual(await dataOf(p, 'word_add'), [{ w: 'deadline', tr: 'son tarih', ex: 'The deadline is Friday.' }]);
  await button(p, 'Bugün').click();
  await p.locator('[data-task=chat][lang=en]').getByText('Done. 22 minutes.').waitFor();
  assert.deepEqual(p.errors, []);
});

test('the request knows the speaking level and brings back recent mistakes', async () => {
  const wrong = (said, fix, type) => ({ said, fix, type, tip: '' });
  const p = await openChat({ events: [...STARTED, ev('level_manual', { part: 'speaking', level: 'B1+' }, '2027-01-02'),
    ev('mistakes', { from: 'chat', items: [wrong('in Monday', 'on Monday', 'preposition'), wrong('He go', 'He goes', 'verb'), wrong('a advice', 'advice', 'article')] }, '2027-01-03')] });
  await start(p, 'Returning broken headphones');
  const text = await prompt(p);
  for (const part of ['about B1+', 'about 20 minutes', 'Role play', 'Returning broken headphones', 'where it was; what happened; how it ended', '"advice"', '"on Monday"']) assert.ok(text.includes(part), part);
  assert.ok(!text.includes('He goes'), 'en çok iki hata');
});

test('the chat is as long as the week allows and the speaking level asks for', async () => {
  const weak = LEVELS({ vocab: 'B2', reading: 'B2', listening: 'B1+', writing: 'B1+', speaking: 'B1' });
  for (const [minutes, ...more] of [[10, HOURS(3)], [35, ...weak]]) {
    const p = await openChat({ events: [...STARTED, ...more] });
    await expectText(p, `Bir yapay zekâ aracıyla yaklaşık ${minutes} dakika sesli konuşacaksınız.`);
    await start(p);
    await expectText(p, `Yaklaşık ${minutes} dakika konuşun.`);
    assert.ok((await prompt(p)).includes(`about ${minutes} minutes`));
  }
});

test('a typed chat keeps the errors and opens the lock, the task stays open', async () => {
  const p = await openChat({ at: TUESDAY });
  await start(p);
  await p.clock.fastForward('10:00');
  await report(p, CHAT);
  await save(p, 'Yazıştım');
  await expectText(p, 'Görev sesli sohbetle tamamlanır.');
  await expectText(p, 'I agree');
  assert.deepEqual(await dataOf(p, 'unlock'), [{ occ: 'chat@2027-01-10' }]);
  assert.deepEqual(await dataOf(p, 'task'), [{ task: 'chat', occ: null, kind: 'extra', minutes: 10, voice: 0 }], 'süresi sayılır, görev bitmez');
  assert.deepEqual([(await dataOf(p, 'mistakes')).length, (await dataOf(p, 'chat'))[0].mode], [1, 'text']);
  await button(p, 'Bugün').click();
  await p.locator('.missed[data-task=chat]').waitFor();
  await button(p, 'Kartlar').waitFor();
});

test('a typed chat on the last day has no lock to open', async () => {
  const p = await openChat({ at: SUNDAY });
  await start(p);
  await report(p, { ...CHAT, errors: [], words: [] });
  assert.equal(await p.getByLabel('Kaç dakika sürdü?').inputValue(), '1');
  await save(p, 'Yazıştım');
  await expectText(p, 'Görev sesli sohbetle tamamlanır.');
  assert.deepEqual([await dataOf(p, 'unlock'), await dataOf(p, 'mistakes')], [[], []]);
});

test('without a report three sentences finish the task', async () => {
  const p = await openChat();
  await start(p);
  const { code } = /"code":"(?<code>\w{4})"/.exec(await prompt(p)).groups;
  await p.clock.fastForward('15:00');
  await button(p, 'Rapor alamadım').click();
  await p.getByLabel('Sohbetin özeti').fill('We talked about travel. I told a story about a train.');
  await save(p);
  await expectText(p, 'En az üç cümle yazın, her cümlede en az üç sözcük olsun.');
  assert.deepEqual(await dataOf(p, 'task'), []);
  await p.reload();
  assert.equal(await p.getByLabel('Sohbetin özeti').inputValue(), 'We talked about travel. I told a story about a train.', 'yarım kalan özet durur');
  await p.getByLabel('Sohbetin özeti').fill('We talked about travel. I told a story about a train. It was a good chat.');
  await save(p);
  await expectText(p, '15 minutes of conversation.');
  const [chat] = await dataOf(p, 'chat');
  assert.deepEqual([chat.summary, chat.turns], ['We talked about travel. I told a story about a train. It was a good chat.', null]);
  assert.equal((await dataOf(p, 'task'))[0].kind, 'full');
  await p.evaluate(() => window.app.go('calis/chat'));
  await start(p, COMPUTER);
  assert.ok(!(await prompt(p)).includes(code), 'geç gelen rapor sonraki sohbete sayılmaz');
});

test('a report that seems lost can still be pasted', async () => {
  const p = await openChat();
  await start(p);
  await button(p, 'Rapor alamadım').click();
  await button(p, 'Raporu yapıştıracağım').click();
  await report(p, CHAT);
  await save(p);
  await expectText(p, 'I agree');
});

test('a pasted report survives a closed app', async () => {
  const p = await openChat();
  await start(p);
  await p.clock.fastForward('30:00');
  await report(p, CHAT);
  await p.getByLabel('Sesli konuştum').waitFor();
  await p.clock.fastForward('05:00:00');
  await p.reload();
  assert.equal(await p.getByLabel('Kaç dakika sürdü?').inputValue(), '30');
  await p.getByLabel('Kaç dakika sürdü?').fill('26');
  await save(p);
  await expectText(p, 'I agree');
  assert.deepEqual((await dataOf(p, 'task')).map((t) => [t.minutes, t.voice]), [[26, 26]]);
  assert.equal(await p.evaluate(() => window.app.store.meta('chat')) ?? null, null);
});

test('a forgotten chat is not counted for hours', async () => {
  const p = await openChat();
  await start(p);
  await p.clock.fastForward('09:00:00');
  await report(p, CHAT);
  assert.equal(await p.getByLabel('Kaç dakika sürdü?').inputValue(), '60');
});

test('a cut report says that some of it is missing', async () => {
  const p = await openChat();
  await start(p);
  const { code } = /"code":"(?<code>\w{4})"/.exec(await prompt(p)).groups;
  await p.getByLabel('Rapor').fill(`{"v":1,"task":"chat","code":"${code}","turns":9,"errors":[{"said":"I am agree","fix":"I agree"},{"said":"He do`);
  await button(p, 'Raporu ekle').click();
  await save(p);
  await expectText(p, 'Rapor yarım gelmiş, okunabilen satırları alındı.');
  await expectText(p, 'I agree');
});

test('a chat report with words only does not say that there were no mistakes when it was cut', async () => {
  const p = await openChat();
  await start(p);
  const { code } = /"code":"(?<code>\w{4})"/.exec(await prompt(p)).groups;
  await p.getByLabel('Rapor').fill(`{"v":1,"task":"chat","code":"${code}","turns":9,"words":[{"en":"deadline","tr":"son tarih","ex":"The deadline is Friday."}],"errors":[{"said":"He do`);
  await button(p, 'Raporu ekle').click();
  await save(p);
  await expectText(p, 'Rapor yarım gelmiş, hatalarınızın yazdığı bölüm okunamadı.');
  await expectText(p, 'son tarih');
  await expectNoText(p, 'Raporda hata yok.');
});

test('the topics follow the interests, which are asked once', async () => {
  const p = await openChat();
  await button(p, TRIP).waitFor();
  assert.deepEqual(await offered(p), [COMPUTER, TRIP, 'Returning broken headphones']);
  await p.getByLabel('Müzik').check();
  await button(p, 'A song that brings back a memory').waitFor();
  assert.deepEqual(await offered(p), [COMPUTER, 'A song that brings back a memory', TRIP]);
  await button(p, TRIP).click();
  assert.deepEqual((await dataOf(p, 'setting')).at(-1), { key: 'interests', value: ['music'] });
  await button(p, 'Başka konu seç').click();
  await button(p, TRIP).waitFor();
  assert.equal(await p.getByLabel('Müzik').count(), 0);
});

test('someone who skips the interests is not asked again', async () => {
  const p = await openChat();
  await button(p, TRIP).click();
  await button(p, 'Başka konu seç').click();
  await button(p, TRIP).waitFor();
  assert.equal(await p.getByLabel('Müzik').count(), 0);
  assert.deepEqual(await dataOf(p, 'setting'), [{ key: 'interests', value: [] }]);
});

test('other topics are a press away, and a used one waits its turn', async () => {
  const p = await openChat({ events: [...STARTED, ev('chat', { topic: 't3', minutes: 20, turns: 9, mode: 'voice', summary: null }, '2027-01-02')] });
  await button(p, TRIP).waitFor();
  assert.deepEqual(await offered(p), [TRIP, 'Returning broken headphones', 'A song that brings back a memory']);
  await button(p, 'Başka konular').click();
  await button(p, 'A game I played for hours').waitFor();
  assert.deepEqual(await offered(p), ['A game I played for hours']);
  await button(p, 'Başka konular').click();
  await button(p, TRIP).waitFor();
});

test('a topic of your own goes into the request', async () => {
  const p = await openChat();
  await button(p, 'Kendi konum').click();
  await p.getByLabel('Konu', { exact: true }).fill('   ');
  await button(p, 'Bu konuyla başla').click(); // boş konu yola çıkmaz
  await p.getByLabel('Konu', { exact: true }).fill('My cat and the vacuum cleaner');
  await button(p, 'Bu konuyla başla').click();
  await p.getByRole('heading', { name: 'My cat and the vacuum cleaner' }).waitFor();
  await button(p, 'İstemi kopyala').click();
  assert.ok((await prompt(p)).includes('My cat and the vacuum cleaner'));
  await report(p, CHAT);
  await save(p);
  await expectText(p, 'I agree');
  assert.equal((await dataOf(p, 'chat'))[0].topic, null);
});

test('the short version is a recorded three-minute talk', RECORDS, async () => {
  const p = await openChat({ at: SUNDAY, heard: 'last summer we went to the sea' });
  await button(p, 'Kısa sürüm (3 dakika anlatım)').click();
  await expectText(p, 'Microsoft'); // sesin nereye gittiği baştan söylenir
  assert.deepEqual(await offered(p), [COMPUTER, TRIP, 'A song that brings back a memory'], 'canlandırma tek başına yapılmaz');
  await button(p, TRIP).click();
  await expectText(p, 'Hazırlanın');
  await expectText(p, 'what happened');
  await p.clock.fastForward('00:50');
  await button(p, 'Konuşmaya başla').click();
  await expectText(p, 'Kayıt sürüyor');
  await p.clock.fastForward('02:00');
  await button(p, 'Bitirdim').click();
  await expectText(p, 'Done.');
  const [task] = await dataOf(p, 'task');
  assert.deepEqual([task.occ, task.kind, Math.round(task.minutes), Math.round(task.voice)], ['chat@2027-01-10', 'short', 3, 2]);
  assert.deepEqual((await dataOf(p, 'chat')).map((c) => [c.topic, c.mode, c.summary, c.turns]), [['t1', 'voice', 'last summer we went to the sea', null]]);
  await p.getByLabel('Kaydınız').waitFor();
});

test('silence is not a talk', RECORDS, async () => {
  const p = await openChat({ at: SUNDAY });
  await p.evaluate(() => { // sessiz bir mikrofon
    navigator.mediaDevices.getUserMedia = async () => new AudioContext().createMediaStreamDestination().stream;
  });
  await button(p, 'Kısa sürüm (3 dakika anlatım)').click();
  await button(p, TRIP).click();
  await button(p, 'Konuşmaya başla').click();
  await expectText(p, 'Kayıt sürüyor');
  await p.clock.fastForward('01:00');
  await p.waitForTimeout(600);
  await button(p, 'Bitirdim').click();
  await expectText(p, 'Ses duyulmadı');
  assert.deepEqual([await dataOf(p, 'task'), await dataOf(p, 'chat')], [[], []]);
  await p.evaluate(() => { window.heard = 'here I am'; });
  await button(p, 'Yeniden kaydet').click();
  await expectText(p, 'Kayıt sürüyor');
  await button(p, 'Bitirdim').click();
  await expectText(p, 'Çok kısa sürdü'); // hemen bitirilen anlatım görevi sessizce kapatmaz
  assert.deepEqual(await dataOf(p, 'task'), []);
  await button(p, 'Yeniden anlat').click();
  await expectText(p, 'Kayıt sürüyor');
  await p.clock.fastForward('01:00');
  await button(p, 'Bitirdim').click();
  await expectText(p, 'Done.');
  assert.equal((await dataOf(p, 'task'))[0].kind, 'short');
});

test('a talk that the browser could not write down still counts', RECORDS, async () => {
  const p = await openChat({ at: SUNDAY }); // mikrofonda ses var, ses tanıma bir şey duymuyor
  await button(p, 'Kısa sürüm (3 dakika anlatım)').click();
  await button(p, TRIP).click();
  await button(p, 'Konuşmaya başla').click();
  await expectText(p, 'Kayıt sürüyor');
  await p.clock.fastForward('01:00');
  await p.waitForTimeout(1200);
  await button(p, 'Bitirdim').click();
  await expectText(p, 'Done.');
  assert.deepEqual([(await dataOf(p, 'task'))[0].kind, (await dataOf(p, 'chat'))[0].summary], ['short', null]);
});

test('a chat that was only prepared leads to the short version on the last day', async () => {
  const waiting = { meta: { chat: { topic: JSON.parse(FIXTURES['content/topics.json']).find((x) => x.id === 't1') } } };
  const short = (p) => button(p, 'Kısa sürüm (3 dakika anlatım)');
  const p = await openChat({ at: SUNDAY, ...waiting });
  await button(p, 'İstemi kopyala').waitFor();
  await short(p).click();
  await expectText(p, '3 dakika anlatım');
  await button(p, 'Sohbet yapacağım').waitFor();
  for (const other of [{}, { at: SUNDAY, device: 'phone' }]) {
    const page = await openChat({ ...other, ...waiting });
    await button(page, 'İstemi kopyala').waitFor();
    assert.equal(await short(page).count(), 0);
  }
});

test('Today says where the short version is done', async () => {
  const hint = (p, task, text) => p.locator(`[data-task=${task}]`).getByText(text).waitFor();
  const phone = await openChat({ device: 'phone', at: SUNDAY, weekly: ['chat', 'iys'], route: '' });
  await hint(phone, 'chat', 'Kısa sürüm bilgisayarda yapılır: 3 dakika anlatım');
  await hint(phone, 'iys', 'Kısa sürüm yeter: 10 dakika');
  await hint(await openChat({ at: SUNDAY, route: '' }), 'chat', 'Kısa sürüm yeter: 3 dakika anlatım');
});

test('a missed task says it too', async () => {
  const missed = async (task) => (await openChat({ device: 'phone', at: TUESDAY, weekly: [task], route: '' })).locator('.missed').innerText();
  assert.deepEqual((await missed('chat')).split('\n').filter(Boolean), ['Yapay zekâ sohbeti', 'Son tarihi geçti, bitince kapanır.', 'Kısa sürüm bilgisayarda yapılır: 3 dakika anlatım', 'Başla']);
  assert.deepEqual((await missed('talk')).split('\n').filter(Boolean), ['4/3/2 anlatım', 'Son tarihi geçti, bitince kapanır. Bilgisayarda yapılır.', 'Kısa sürüm yeter: 2 dakika']);
  assert.deepEqual((await missed('read')).split('\n').filter(Boolean), ['Okuma', 'Son tarihi geçti, bitince kapanır.', 'Kısa sürüm yeter: 5 dakikalık metin', 'Başla']);
});

test('before the last day there is no short version', async () => {
  const p = await openChat();
  await button(p, TRIP).waitFor();
  assert.equal(await button(p, 'Kısa sürüm (3 dakika anlatım)').count(), 0);
});

test('the lock of a spoken task offers the way out for someone who cannot talk now', async () => {
  const p = await openChat({ at: TUESDAY, route: '' });
  await expectText(p, 'Önce bu: Yapay zekâ sohbeti');
  await button(p, 'Şimdi konuşamam').click();
  await expectText(p, 'Beş İngilizce cümle yazın');
  await button(p, 'Vazgeç').click();
  await button(p, 'Kısa sürüm (3 dakika anlatım)').click();
  await expectText(p, 'Microsoft'); // doğrudan kısa sürümün konuları
  await button(p, 'Sohbet yapacağım').click();
  await button(p, 'Returning broken headphones').waitFor();
});

test('on the phone the chat is done as on the computer, the short version is not', async () => {
  const p = await openChat({ device: 'phone', at: SUNDAY, route: '' });
  await button(p, 'Yapay zekâ sohbeti').click();
  await button(p, TRIP).waitFor();
  assert.equal(await button(p, 'Kısa sürüm (3 dakika anlatım)').count(), 0);
  await start(p);
  await expectText(p, 'Live');
  await link(p, 'Gemini').waitFor();
  await report(p, CHAT);
  await save(p);
  await expectText(p, 'I agree');
  assert.equal((await dataOf(p, 'task'))[0].kind, 'full');
});

test('each tool says how to turn the voice on', async () => {
  const p = await openChat();
  await start(p);
  await expectText(p, 'aynı sohbette sesli konuşmayı açın');
  for (const name of ['Claude', 'ChatGPT']) assert.match(await link(p, name).getAttribute('href'), /^https:/);
  assert.equal(await link(p, 'Gemini').count(), 0, 'sitesinde sesli sohbet yok');
  await expectText(p, 'Gemini');
});

test('another chat in the same week is extra', async () => {
  const p = await openChat({ route: 'calis', events: [...STARTED, ev('task', { task: 'chat', occ: 'chat@2027-01-10', kind: 'full', minutes: 20, voice: 20 }, '2027-01-07')] });
  await button(p, 'Yapay zekâ sohbeti').click();
  await start(p);
  await p.clock.fastForward('12:00');
  await report(p, CHAT);
  await save(p);
  await expectText(p, 'I agree');
  assert.deepEqual((await dataOf(p, 'task')).at(-1), { task: 'chat', occ: null, kind: 'extra', minutes: 12, voice: 12 });
  await expectNoText(p, 'Görev sesli sohbetle tamamlanır.');
});

test('a typed chat after the task is done says nothing about the task', async () => {
  const p = await openChat({ route: 'calis/chat', events: [...STARTED, ev('task', { task: 'chat', occ: 'chat@2027-01-10', kind: 'full', minutes: 20, voice: 20 }, '2027-01-07')] });
  await start(p);
  await report(p, CHAT);
  await save(p, 'Yazıştım');
  await expectText(p, 'Yazışmanız fazladan çalışma sayıldı.');
  await expectNoText(p, 'Görev sesli sohbetle tamamlanır.');
});

test('a double press saves the chat once', async () => {
  const p = await openChat();
  await start(p);
  await report(p, CHAT);
  await p.getByLabel('Sesli konuştum').check();
  await button(p, 'Kaydet').dblclick();
  await expectText(p, 'I agree');
  await settled(p);
  assert.deepEqual([(await dataOf(p, 'chat')).length, (await dataOf(p, 'task')).length], [1, 1]);
});
