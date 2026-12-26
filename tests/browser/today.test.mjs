import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TASKS } from '../../js/core/schedule.js';
import { ev } from '../_helpers.mjs';
import { openApp, button, link, expectText, expectNoText, eventsOf, STARTED, DUE, PILE, HOURS, WEAK_WRITING } from './_app.mjs';

const FOUR = 'I was tired last night. I did not open the app. Today I will finish it. My plan is simple now.';
const FIVE = `${FOUR} I start with ten minutes.`;
const LATE = { at: '2027-01-11T09:00', events: STARTED, first: '2027-01-01' };

test('today lists what is due, how long it takes and what the week brings', async () => {
  const p = await openApp({ device: 'phone', at: '2027-01-05T10:00', events: [...STARTED, ...DUE('abandon')], first: '2027-01-01' });
  await p.getByRole('heading', { name: '5 Ocak Salı', level: 1 }).waitFor();
  await expectText(p, '1 tekrar, 10 yeni kelime, 5 dakika');
  await expectNoText(p, 'Çok tekrar birikti');
  await expectText(p, '5 cümle, 5 dakika');
  await p.locator('[data-task=iys]').getByText('Bilgisayarda').waitFor();
  assert.equal(await button(p, 'İYS denemesi').count(), 0);
  await button(p, 'YÖKDİL denemesi').waitFor();
});

const [MONDAY, WEDNESDAY, THURSDAY, SUNDAY] = ['2027-01-11', '2027-01-13', '2027-01-14', '2027-01-17'];
const WEEKLY = ['chat', 'talk', 'write', 'oral', 'iys', 'yokdil'];
/** Bitmiş haftalık görev; verilmezse son günü 17 Ocak. */
const finished = (task, day, sunday = SUNDAY) => ev('task', { task, occ: `${task}@${sunday}`, kind: 'full', minutes: 28, voice: 0 }, day, '09:00');
const daily = (day) => ['cards', 'say'].map((task) => ev('task', { task, occ: `${task}@${day}`, kind: 'full', minutes: 5, voice: 0 }, day, '09:00'));
/** 11 Ocak haftası; geçen haftanın işleri bitmiş. */
const openWeek = (day, { done = [], ...more } = {}) => openApp({
  at: `${day}T10:00`, first: '2027-01-01', weekly: WEEKLY, events: [...STARTED, ...WEEKLY.map((task) => finished(task, '2027-01-09', '2027-01-10')), ...done], ...more,
});
const tile = (p, task) => p.locator(`.block[data-task=${task}]`);
const line = (p, task) => p.locator(`li[data-task=${task}]`);
/** Listenin satırları; satır içindeki parçalar boşlukla ayrılır. */
const lines = async (p) => (await p.locator('li[data-task]').allInnerTexts()).map((text) => text.replace(/\s+/g, ' ').trim());
/** Alanların sırası ve biçimi. */
const tiles = (p) => p.locator('.block[data-task]').evaluateAll((list) => list.map((el) => `${el.dataset.task} ${el.className.replace('block ', '')}`));

test('one weekly task is suggested, the others wait in a list and open too', async () => {
  const p = await openWeek(MONDAY);
  await tile(p, 'chat').getByText('Bugün için öneri, 30 dakika').waitFor();
  assert.deepEqual(await tiles(p), ['cards next', 'say then', 'chat then']);
  await expectText(p, 'Bu hafta');
  await expectText(p, 'Pazar 21.00\'e kadar');
  assert.deepEqual(await lines(p), ['4/3/2 anlatım 25 dakika', 'Yazma 30 dakika', 'İYS konuşması 25 dakika', 'İYS denemesi 30 dakika', 'YÖKDİL denemesi 30 dakika']);
  for (const task of WEEKLY.slice(1)) {
    await line(p, task).getByRole('button').click();
    assert.equal(await p.evaluate(() => location.hash), `#/calis/${task}@${SUNDAY}`);
    await p.evaluate(() => window.app.go('bugun'));
  }
});

test('a task finished today keeps its place, one finished earlier becomes a line', async () => {
  const p = await openWeek(THURSDAY, { done: [finished('chat', MONDAY), finished('write', THURSDAY), ...daily(THURSDAY)] });
  await tile(p, 'write').getByText('Done. 28 minutes.').waitFor();
  assert.deepEqual(await tiles(p), ['talk next', 'cards done', 'say done', 'write done']);
  assert.deepEqual(await lines(p), ['İYS konuşması 25 dakika', 'İYS denemesi 30 dakika', 'YÖKDİL denemesi 30 dakika', 'Conversation Done. 28 minutes.']);
  assert.equal(await line(p, 'chat').getAttribute('lang'), 'en');
});

test('on the phone the list fits the screen and says what the computer is for', async () => {
  const p = await openWeek(MONDAY, { device: 'phone' });
  await line(p, 'write').getByText('Bilgisayarda').waitFor();
  assert.equal(await line(p, 'write').getByRole('button').count(), 0);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 414);
  const { height } = await line(p, 'yokdil').boundingBox();
  assert.ok(height >= 48, `parmakla basılacak satır ${height} piksel`);
  await line(p, 'yokdil').click({ position: { x: 230, y: 8 } }); // satırın boş yeri de düğmedir
  await expectText(p, 'YÖKDİL denemesi');
  assert.equal(await p.evaluate(() => location.hash), `#/calis/yokdil@${SUNDAY}`);
});

test('what can be done on the phone comes first there', async () => {
  const done = [finished('chat', MONDAY), finished('talk', WEDNESDAY), ...daily(SUNDAY)];
  const [phone, pc] = await Promise.all([openWeek(SUNDAY, { done, device: 'phone' }), openWeek(SUNDAY, { done })]);
  await tile(phone, 'yokdil').waitFor();
  assert.deepEqual((await tiles(phone)).slice(0, 4), ['yokdil next', 'write then', 'oral then', 'iys then']);
  assert.deepEqual((await tiles(pc)).slice(0, 4), ['write next', 'oral then', 'iys then', 'yokdil then']);
  const only = await openWeek(WEDNESDAY, { done: [finished('chat', MONDAY), ...daily(WEDNESDAY)], device: 'phone' });
  await tile(only, 'talk').getByText('Bilgisayarda yapılır.').waitFor();
  assert.equal((await tiles(only))[0], 'talk then', 'telefonda başlatılamayan iş büyük alanı almaz');
});

test('the day is over when its suggestion is done too', async () => {
  const [open, over] = await Promise.all([openWeek(MONDAY, { done: daily(MONDAY) }), openWeek(MONDAY, { done: [...daily(MONDAY), finished('chat', MONDAY)] })]);
  const head = (p) => p.locator('.day').innerText().then((text) => text.replace(/\s+/g, ' '));
  await expectText(open, 'Bu hafta');
  assert.equal(await head(open), '11 Ocak Pazartesi Daily tasks done');
  await expectText(over, 'Bu hafta');
  assert.equal(await head(over), '11 Ocak Pazartesi All done for today');
  await line(over, 'talk').getByText('25 dakika').waitFor();
});

test('a week with nothing left does not name a deadline', async () => {
  const p = await openWeek(WEDNESDAY, { weekly: ['chat'], done: [finished('chat', MONDAY)] });
  await line(p, 'chat').getByText('Done. 28 minutes.').waitFor();
  await expectNoText(p, 'Pazar 21.00\'e kadar');
});

test('an hour of writing is two texts on two days', async () => {
  const text = ev('write', { id: 'y1', kind: 'short', text: 'a', revised: 'a', better: null, paper: false }, WEDNESDAY, '09:00');
  const done = [...WEAK_WRITING, finished('chat', MONDAY), finished('talk', '2027-01-12')];
  const [before, after, tomorrow, sunday] = await Promise.all([[WEDNESDAY], [WEDNESDAY, text], [THURSDAY, text], [SUNDAY, text]].map(([day, ...more]) => openWeek(day, { done: [...done, ...more], ...(day === SUNDAY && { at: `${SUNDAY}T10:00` }) })));
  await tile(before, 'write').getByText('Bugün için öneri, 2 yazı, 60 dakika').waitFor();
  await line(after, 'write').getByText('1 yazı kaldı, 30 dakika').waitFor();
  await tile(tomorrow, 'write').getByText('Bugün için öneri, 1 yazı kaldı, 30 dakika').waitFor();
  await tile(sunday, 'write').getByText('Bugün son gün, 1 yazı kaldı, 30 dakika').waitFor();
});

test('the computer shows only the missed task, the phone shows everything', async () => {
  const [pc, tel] = await Promise.all([openApp({ device: 'pc', ...LATE }), openApp({ device: 'phone', ...LATE })]);
  await expectText(pc, 'Önce bu: İYS denemesi');
  await expectNoText(pc, 'Bunu İngilizce söyle');
  await expectText(tel, 'İYS denemesi');
  await button(tel, 'Kartlar').waitFor();
  await button(tel, 'Bunu İngilizce söyle').waitFor();
});

test('the lock says how long the task takes this week', async () => {
  const locked = (task, ...events) => openApp({ ...LATE, weekly: [task], events: [...STARTED, ...events] });
  const [usual, short, essay] = await Promise.all([locked('talk'), locked('talk', HOURS(3)), locked('write', ...WEAK_WRITING)]);
  await button(usual, 'Tam sürüm (25 dk)').waitFor();
  await button(short, 'Tam sürüm (15 dk)').waitFor();
  await button(essay, 'Tam sürüm (30 dk)').waitFor(); // iki yazının biri
});

/** Kısa sürümün ilk ekranında yazan. */
const SHORTER = {
  chat: '3 dakika anlatım', talk: '2 dakika anlatım', retell: '2 dakika anlatım', write: 'Vaktiniz yoksa üç cümle de yeter.', oral: 'Soru 1 / 1',
  read: 'Trains question 1', iys: 'Vaktiniz yoksa 10 dakika da yeter.', yokdil: '5 questions, 11 minutes.',
};

test('the short button of the lock leads to the short version of every weekly task', async () => {
  assert.deepEqual(Object.keys(SHORTER).sort(), TASKS.filter((t) => t.weekly).map((t) => t.id).sort());
  for (const [task, sign] of Object.entries(SHORTER)) {
    const p = await openApp({ ...LATE, weekly: [task] });
    await p.getByRole('button', { name: /^Kısa sürüm \(/ }).click();
    await expectText(p, sign);
  }
});

test('the first unfinished task stands out, the others follow', async () => {
  const p = await openApp({ device: 'phone', at: '2027-01-05T10:00', events: STARTED });
  assert.match(await p.locator('[data-task=cards]').getAttribute('class'), /next/);
  assert.doesNotMatch(await p.locator('[data-task=say]').getAttribute('class'), /next/);
});

test('while locked, only the settings can be opened', async () => {
  const p = await openApp({ device: 'pc', ...LATE });
  await link(p, 'Çalış').click();
  await expectText(p, 'Önce bu: İYS denemesi');
  await link(p, 'Ayarlar').click();
  await p.getByRole('heading', { name: 'Ayarlar', level: 1 }).waitFor();
});

test('five English sentences open the lock for today', async () => {
  const p = await openApp({ device: 'pc', ...LATE });
  await button(p, 'Bugün yapamam').click();
  await p.getByRole('textbox').fill(FOUR);
  assert.ok(await button(p, 'Kilidi aç').isDisabled());
  await expectText(p, 'Her cümlede en az üç sözcük olsun.');
  await p.getByRole('textbox').fill(FIVE);
  await button(p, 'Kilidi aç').click();
  await button(p, 'Kartlar').waitFor();
  assert.deepEqual((await eventsOf(p, 'unlock'))[0].data, { occ: 'iys@2027-01-10', text: FIVE });
});

const SATURDAY = '2027-01-09'; // hafta sonu yeni kelime gelmez
const NO_CARDS = [...STARTED, ...DUE('abandon', '2027-01-08'), ev('card', { w: 'abandon', ok: true }, '2027-01-08')];

test('a day without cards closes itself, so no mail is sent', async () => {
  const p = await openApp({ device: 'phone', at: `${SATURDAY}T10:00`, events: NO_CARDS });
  await expectText(p, 'No cards today');
  const [t] = (await eventsOf(p, 'task')).map((e) => e.data);
  assert.deepEqual([t.occ, t.kind, t.minutes], ['cards@2027-01-09', 'full', 0]);
});

test('a session closed while a missed card was coming back still counts, with its minutes', async () => {
  const p = await openApp({ device: 'phone', at: `${SATURDAY}T10:00`, events: [...STARTED, ...DUE('abandon', SATURDAY)] });
  await button(p, 'Kartlar').click();
  await button(p, 'Göster').waitFor();
  await p.clock.fastForward('00:30');
  await button(p, 'Göster').click();
  await p.clock.fastForward('00:30');
  await button(p, 'Bilemedim').click();
  await button(p, 'Göster').waitFor(); // aynı kart yeniden soruluyor
  await button(p, 'Kapat').click();
  await p.locator('[data-task=cards][lang=en]').getByText('Done. 1 minute.').waitFor();
  const tasks = (await eventsOf(p, 'task')).map((e) => e.data);
  assert.deepEqual(tasks, [{ task: 'cards', occ: `cards@${SATURDAY}`, kind: 'full', minutes: 1, voice: 0 }]);
  assert.equal((await p.evaluate(() => window.app.store.meta('unfinished'))).cards, undefined, 'dakikalar ikinci kez sayılmaz');
});

test('a day that closes itself is written once, however often the screen is drawn', async () => {
  const p = await openApp({ device: 'phone', at: `${SATURDAY}T10:00`, events: NO_CARDS, route: 'ayarlar' });
  await p.evaluate(() => {
    window.app.go('bugun');
    for (let i = 0; i < 3; i++) document.dispatchEvent(new Event('visibilitychange'));
  });
  await expectText(p, 'No cards today');
  await p.evaluate(() => new Promise((resolve) => { setTimeout(resolve, 100); }));
  assert.equal((await eventsOf(p, 'task')).length, 1);
});

test('cards answered on the other device are not called "no cards"', async () => {
  const p = await openApp({ device: 'pc', at: `${SATURDAY}T10:00`, events: [...STARTED, ...DUE('abandon', SATURDAY), ev('card', { w: 'abandon', ok: true }, SATURDAY, '09:00', 'tel')] });
  await p.locator('[data-task=cards][lang=en]').getByText('Done.', { exact: true }).waitFor();
});

test('a big pile of reviews holds the new words back and says so', async () => {
  const p = await openApp({ device: 'phone', at: '2027-01-05T10:00', events: [...STARTED, ...PILE(41)] });
  await expectText(p, '41 tekrar, 7 dakika');
  await expectText(p, 'Çok tekrar birikti, bugün yeni kelime yok.');
  await expectNoText(p, 'bekleyebilir');
});

test('after a break the cards ask for ten minutes, not for the whole pile', async () => {
  const p = await openApp({ device: 'phone', at: '2027-01-05T10:00', events: [...STARTED, ...PILE(200)] });
  await p.locator('[data-task=cards]').getByText('10 dakika yeter', { exact: true }).waitFor();
  await expectText(p, 'Çok tekrar birikti, bugün yeni kelime yok. Kalan kartlar bekleyebilir.');
  await expectNoText(p, '200');
  await button(p, 'Kartlar').click();
  await expectText(p, '10 dakika kaldı');
  await expectNoText(p, '200');
});

test('an application can be ticked off', async () => {
  const p = await openApp({ device: 'phone', at: '2027-01-13T10:00', events: STARTED });
  await expectText(p, 'YÖKDİL başvurusu');
  await expectText(p, 'Son gün 20 Ocak');
  await button(p, 'Başvurdum').click();
  await p.getByText('YÖKDİL başvurusu').waitFor({ state: 'detached' });
  assert.equal((await eventsOf(p, 'applied'))[0].data.exam, 'yokdil-2027-1');
});

test('a late application says so', async () => {
  const p = await openApp({ device: 'phone', at: '2027-01-22T10:00', events: STARTED });
  await expectText(p, 'Geç başvuru, son gün 28 Ocak');
});

test('after nine the day still counts until midnight', async () => {
  const p = await openApp({ device: 'phone', at: '2027-01-05T21:10', events: STARTED, first: '2027-01-01' });
  await p.locator('[data-task=cards]').getByText('Gece yarısına kadar sayılır').waitFor();
  await p.locator('[data-task=iys]').getByText('Bugün için öneri, 30 dakika.').waitFor();
  await expectText(p, 'Pazar 21.00\'e kadar');
});

test('after nine on Sunday the week still counts until midnight', async () => {
  const p = await openApp({ device: 'pc', at: '2027-01-10T20:58', events: STARTED, first: '2027-01-01' });
  const week = p.locator('[data-task=iys]');
  await week.getByText('Bugün son gün, 30 dakika').waitFor();
  await expectText(p, 'Kısa sürüm yeter: 10 dakika');
  await expectNoText(p, 'Bu hafta');
  await p.clock.fastForward('03:00');
  await week.getByText('Gece yarısına kadar sayılır, 30 dakika').waitFor();
});

test('devices that have not met for two days are named on Today', async () => {
  const NAME = 'Cihazlar eşitlenmiyor';
  const synced = (day, error) => ({ synced: { at: Date.parse(`${day}T09:05:00+03:00`), error } });
  const open = (meta) => openApp({ device: 'phone', at: '2027-01-05T10:00', events: STARTED, meta });
  const p = await open(synced('2027-01-03', 'key'));
  await p.getByRole('heading', { name: NAME }).waitFor();
  await expectText(p, 'Son eşitleme: 3 Ocak 09.05');
  await p.evaluate(() => { // yeniden denendi, bu kez oldu
    window.app.synced = { at: Date.now(), error: null };
    window.app.changes.dispatchEvent(new Event('synced'));
  });
  await p.getByRole('heading', { name: NAME }).waitFor({ state: 'detached' });

  for (const meta of [synced('2027-01-04', 'offline'), synced('2027-01-03', null)]) {
    const calm = await open(meta);
    await button(calm, 'Kartlar').waitFor();
    assert.equal(await calm.getByText(NAME).count(), 0);
  }
});

test('the screen follows the clock without a reload', async () => {
  const p = await openApp({ device: 'phone', at: '2027-01-05T19:58', events: STARTED });
  await expectText(p, '21.00\'e kadar');
  await expectNoText(p, 'Kısa sürüm yeter: 5 kart');
  await p.clock.fastForward('03:00');
  await expectText(p, 'Kısa sürüm yeter: 5 kart');
  await p.clock.fastForward('04:00:00');
  await p.getByRole('heading', { name: '6 Ocak Çarşamba', level: 1 }).waitFor();
});

test('when everything is finished the day speaks English', async () => {
  const done = (task) => ev('task', { task, occ: `${task}@2027-01-05`, kind: 'full', minutes: 9.4, voice: 0 }, '2027-01-05', '09:00');
  const p = await openApp({ device: 'phone', at: '2027-01-05T10:00', events: [...STARTED, done('cards'), done('say')] });
  await expectText(p, 'All done for today');
  await p.locator('[data-task=cards][lang=en]').getByText('Done. 9 minutes.').waitFor();
});

test('nothing is asked before the first test', async () => {
  const p = await openApp({ device: 'phone', events: [] });
  await expectText(p, 'Önce kelime sınavı');
  assert.equal(await button(p, 'Kartlar').count(), 0);
});
