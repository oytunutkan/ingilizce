import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from '../_helpers.mjs';
import { openApp, button, link, expectText, expectNoText, eventsOf, HOURS, STARTED } from './_app.mjs';

const FRIDAY = '2027-01-08T15:00';
const SUNDAY = '2027-01-10T15:00';
const open = (device, at, { events = [], ...more } = {}) => openApp({ device, at, events: [...STARTED, ...events], first: '2027-01-01', ...more });
const dataOf = async (p, type) => (await eventsOf(p, type)).map((e) => e.data);
const clock = (p, text) => p.getByRole('timer').getByText(text).waitFor();
const practiced = (set, day) => ev('practice', { exam: 'iys', set, from: 0, right: 12, total: 16, minutes: 25, wrong: [] }, day);

test('an official session is timed and its score typed in', async () => {
  const p = await open('pc', FRIDAY);
  await button(p, 'İYS denemesi').click();
  await p.getByRole('heading', { name: 'Dinleme 1' }).waitFor();
  assert.match(await link(p, 'Sample Listening Comprehension').getAttribute('href'), /^https:\/\/epe\.metu\.edu\.tr\//);
  assert.equal(await button(p, 'Bitti').count(), 0);
  await button(p, 'Süreyi başlat').click();
  await p.clock.fastForward('25:00');
  await expectText(p, 'Süre doldu');
  assert.equal(await button(p, 'Kısa sürümü bitir').count(), 0, 'son günden önce kısa sürüm yoktur');
  assert.deepEqual(await p.evaluate(() => window.spoken), ['Time is up.']);
  await p.clock.fastForward('03:00');
  await p.getByLabel('Doğru sayısı').fill('11');
  await button(p, 'Bitti').click();
  await expectText(p, '11 out of 16, 25 minutes.');
  assert.deepEqual(await dataOf(p, 'practice'), [{ exam: 'iys', set: 1, from: 0, right: 11, total: 16, minutes: 25, wrong: [] }]);
  const [task] = await dataOf(p, 'task');
  assert.deepEqual([task.occ, task.kind, task.minutes], ['iys@2027-01-10', 'full', 25]);
  assert.equal(await p.evaluate(() => window.app.store.meta('iys-test')) ?? null, null, 'biten oturumun saati saklanmaz');
  assert.deepEqual(p.errors, []);
});

test('work from an own source needs both numbers or none', async () => {
  const p = await open('pc', FRIDAY, { route: 'calis/iys' });
  await p.getByText('Kendi kaynağımdan çalıştım').click();
  await p.getByLabel('Doğru sayısı').fill('8');
  await p.getByLabel('Dakika').fill('30');
  await button(p, 'Kaydet').click();
  await expectText(p, 'Doğru sayısıyla soru sayısını birlikte yazın.');
  assert.deepEqual(await dataOf(p, 'practice'), []);
  await p.getByLabel('Doğru sayısı').fill('');
  await button(p, 'Kaydet').click();
  await expectText(p, '30 minutes.');
  assert.deepEqual(await dataOf(p, 'practice'), [{ exam: 'iys', set: null, from: 0, right: null, total: null, minutes: 30, wrong: [] }]);
});

test('the clock of an official session goes on while the app is closed, unless it is stopped', async () => {
  const p = await open('pc', FRIDAY, { route: 'calis/iys' });
  await button(p, 'Süreyi başlat').click();
  await clock(p, /^(25:00|24:5\d)$/);
  await p.reload();
  await p.clock.fastForward('10:00');
  await clock(p, /^14:[45]\d$/);
  await button(p, 'Süreyi durdur').click();
  await p.clock.fastForward('10:00');
  await p.reload();
  await clock(p, /^14:[45]\d$/);
  await button(p, 'Süreyi sürdür').click();
  await p.clock.fastForward('02:00');
  await clock(p, /^12:[45]\d$/);
});

test('the buttons do not change under the finger while the clock ticks', async () => {
  const p = await open('pc', FRIDAY, { route: 'calis/iys' });
  await button(p, 'Süreyi başlat').click();
  await button(p, 'Süreyi durdur').focus();
  await p.clock.runFor(3000);
  assert.equal(await p.evaluate(() => document.activeElement.textContent), 'Süreyi durdur');
});

test('a session whose time ran out long ago can be started over', async () => {
  const p = await open('pc', FRIDAY, { route: 'calis/iys' });
  await button(p, 'Süreyi başlat').click();
  await button(p, 'Kapat').click();
  await p.clock.fastForward('20:00:00');
  await button(p, 'İYS denemesi').click();
  await clock(p, '0:00');
  assert.deepEqual(await p.evaluate(() => window.spoken), [], 'geçmişte dolan süre yeniden duyurulmaz');
  await button(p, 'Süreyi yeniden başlat').click();
  await clock(p, /^(25:00|24:5\d)$/);
  await p.clock.fastForward('05:00');
  await clock(p, /^19:[45]\d$/);
});

test('ten minutes are enough for the short version, the session waits for the next time', async () => {
  const p = await open('pc', SUNDAY, { route: 'calis/iys' });
  await button(p, 'Süreyi başlat').click();
  await p.clock.fastForward('09:00');
  assert.equal(await button(p, 'Kısa sürümü bitir').count(), 0);
  await p.clock.fastForward('01:01');
  await button(p, 'Kısa sürümü bitir').click();
  await button(p, 'Kartlar').waitFor();
  const [task] = await dataOf(p, 'task');
  assert.deepEqual([task.occ, task.kind, task.minutes], ['iys@2027-01-10', 'short', 10]);
  assert.equal((await eventsOf(p, 'practice')).length, 0);
  await p.goto(p.url().replace(/#.*/, '#/calis/iys'));
  await p.getByRole('heading', { name: 'Dinleme 1' }).waitFor();
  await button(p, 'Süreyi başlat').waitFor();
});

test('in a short week ten minutes finish the task, the next week goes on from there', async () => {
  const p = await open('pc', FRIDAY, { route: 'calis/iys', weekly: ['iys'], events: [HOURS(3)] });
  const ENOUGH = 'Bu haftalık yeter';
  await expectText(p, 'Haftanız kısa: 10 dakika yeter, kalanı sonraki haftaya durur.');
  await button(p, 'Süreyi başlat').click();
  await p.clock.fastForward('09:00');
  assert.equal(await button(p, ENOUGH).count(), 0);
  await p.clock.fastForward('01:01');
  await button(p, ENOUGH).click();
  await button(p, 'Kartlar').waitFor();

  await p.clock.fastForward(7 * 86_400_000);
  await p.evaluate(() => window.app.go('calis/iys'));
  await p.getByRole('heading', { name: 'Dinleme 1' }).waitFor();
  await clock(p, /^1[45]:\d\d$/);
  assert.equal(await button(p, ENOUGH).count(), 0, 'geçen haftanın on dakikası bu haftaya sayılmaz');
  await button(p, 'Süreyi sürdür').click();
  await button(p, 'Süreyi durdur').click();
  await p.evaluate(() => window.app.go('bugun'));
  await button(p, 'İYS denemesi').click();
  await button(p, 'Süreyi sürdür').waitFor();
  assert.equal(await button(p, ENOUGH).count(), 0, 'çıkıp dönünce de sayılmaz');
  await button(p, 'Süreyi sürdür').click();
  await p.clock.fastForward('10:01');
  await button(p, ENOUGH).click();
  await button(p, 'Kartlar').waitFor();
  assert.deepEqual((await dataOf(p, 'task')).filter((t) => t.task === 'iys').map((t) => [t.occ, t.kind, Math.round(t.minutes)]), [['iys@2027-01-10', 'full', 10], ['iys@2027-01-17', 'full', 10]]);

  await p.clock.fastForward(7 * 86_400_000);
  await p.evaluate(() => window.app.go('calis/iys'));
  await p.getByLabel('Doğru sayısı').first().fill('12');
  await button(p, 'Bitti').click();
  await expectText(p, '12 out of 16');
  assert.deepEqual((await dataOf(p, 'practice')).map((d) => [d.set, d.right]), [[1, 12]]);
});

test('a session started over in a short week counts from its new beginning', async () => {
  const p = await open('pc', FRIDAY, { route: 'calis/iys', weekly: ['iys'], events: [HOURS(3)], meta: { 'iys-test': { set: 1, left: 5 * 60_000, since: null, from: 5 * 60_000 } } });
  await button(p, 'Süreyi sürdür').click();
  await p.clock.fastForward('05:01');
  await button(p, 'Süreyi yeniden başlat').click();
  await clock(p, /^2[45]:\d\d$/);
  await p.clock.fastForward('10:01');
  await button(p, 'Bu haftalık yeter').click();
  await button(p, 'Kartlar').waitFor();
  assert.deepEqual((await dataOf(p, 'task')).map((t) => [t.kind, Math.round(t.minutes)]), [['full', 10]]);
});
test('extra practice in a short week is not cut', async () => {
  const done = ev('task', { task: 'iys', occ: 'iys@2027-01-10', kind: 'full', minutes: 10, voice: 0 }, '2027-01-07');
  const p = await open('pc', FRIDAY, { route: 'calis/iys', events: [HOURS(3), done] });
  await button(p, 'Süreyi başlat').waitFor();
  await expectNoText(p, 'Haftanız kısa');
  await button(p, 'Süreyi başlat').click();
  await p.clock.fastForward('12:00');
  await clock(p, /^1[23]:\d\d$/);
  assert.equal(await button(p, 'Bu haftalık yeter').count(), 0);
});

test('the clock of a session finished on the other device is not carried to the next one', async () => {
  const p = await open('pc', FRIDAY, { route: 'calis/iys' });
  await button(p, 'Süreyi başlat').click();
  await clock(p, /^(25:00|24:5\d)$/);
  await p.evaluate((e) => window.app.store.addRemote([e]), practiced(1, '2027-01-08'));
  await p.reload();
  await p.getByRole('heading', { name: 'Okuma 1, metin 1-2' }).waitFor();
  await button(p, 'Süreyi başlat').waitFor();
});

test('a writing session has no score', async () => {
  const p = await open('pc', FRIDAY, { route: 'calis/iys', events: [1, 2].map((set) => practiced(set, '2027-01-05')) });
  await p.getByRole('heading', { name: 'Yazma 1' }).waitFor();
  await button(p, 'Süreyi başlat').click();
  await button(p, 'Bitti').waitFor();
  assert.equal(await p.getByLabel('Doğru sayısı').count(), 0);
  await p.clock.fastForward('35:00');
  await button(p, 'Bitti').click();
  await expectText(p, '35 minutes.');
  const { set, right, total, minutes } = (await dataOf(p, 'practice')).at(-1);
  assert.deepEqual([set, right, total, minutes], [3, null, null, 35]);
});

test('the phone lists the İYS practice but does not open it', async () => {
  const p = await open('phone', FRIDAY, { route: 'calis/iys' });
  await p.getByRole('heading', { name: 'Çalış', level: 1 }).waitFor();
  await expectText(p, 'İYS denemesi');
  await expectText(p, 'Bilgisayarda yapılır');
  assert.equal(await button(p, 'İYS denemesi').count(), 0);
  await button(p, 'YÖKDİL denemesi').waitFor();
  await expectText(p, 'Bu haftanın görevi');
});

test('on the phone a missed practice stays in the list until it is done', async () => {
  const done = ev('task', { task: 'iys', occ: 'iys@2027-01-10', kind: 'full', minutes: 25, voice: 0 }, '2027-01-09');
  const p = await open('phone', '2027-01-11T09:00', { route: 'calis', events: [done] });
  const row = p.locator('section', { has: button(p, 'YÖKDİL denemesi') });
  await row.getByText('Son tarihi geçen görev').waitFor();
});
