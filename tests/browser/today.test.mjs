import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from '../_helpers.mjs';
import { openApp, button, link, expectText, expectNoText, eventsOf, STARTED, DUE, PILE } from './_app.mjs';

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

test('the computer shows only the missed task, the phone shows everything', async () => {
  const [pc, tel] = await Promise.all([openApp({ device: 'pc', ...LATE }), openApp({ device: 'phone', ...LATE })]);
  await expectText(pc, 'Önce bu: İYS denemesi');
  await expectNoText(pc, 'Bunu İngilizce söyle');
  await expectText(tel, 'İYS denemesi');
  await button(tel, 'Kartlar').waitFor();
  await button(tel, 'Bunu İngilizce söyle').waitFor();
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
  await p.locator('[data-task=yokdil]').getByText('Pazar 21.00\'e kadar').waitFor();
});

test('after nine on Sunday the week still counts until midnight', async () => {
  const p = await openApp({ device: 'pc', at: '2027-01-10T20:58', events: STARTED, first: '2027-01-01' });
  const week = p.locator('[data-task=iys]');
  await week.getByText('Pazar 21.00\'e kadar, 30 dakika').waitFor();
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
