import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from '../_helpers.mjs';
import { openApp, button, expectText, expectNoText, eventsOf, turn, HOURS, STARTED } from './_app.mjs';

// Hafta içi, son gün ve son günden sonraki sabah. Örnek takımda hep ilk şıkkı seçen 1, 3, 5, 8, 10 ve 12. soruları doğru yapar.
const FRIDAY = '2027-01-08T15:00';
const SUNDAY = '2027-01-10T15:00';
const MONDAY = '2027-01-11T09:00';
const open = (device, at, { events = [], ...more } = {}) => openApp({ device, at, events: [...STARTED, ...events], first: '2027-01-01', ...more });
const dataOf = async (p, type) => (await eventsOf(p, type)).map((e) => e.data);
const at = (p, n, of = 12) => p.getByText(`Soru ${n} / ${of}`, { exact: true }).waitFor();
const clock = (p, text) => p.getByRole('timer').getByText(text).waitFor();
const choice = (p, name) => p.getByRole('radio', { name, exact: true });
const solution = (p, n) => p.locator(`[data-question="${n}"]`);
const practiced = (data, day) => ev('practice', { exam: 'yokdil', set: 1, from: 0, right: 12, total: 12, minutes: 24, wrong: [], ...data }, day);

/** `from`-`to` arası sorularda ilk şıkkı seçer, son soruda durur. */
async function answer(p, from, to, of) {
  for (let n = from; n <= to; n++) {
    await at(p, n, of);
    await p.getByRole('radio').first().check();
    if (n < to) await button(p, 'Sonraki').click();
  }
}

test('12 questions give a score, explanations and new cards', async () => {
  const p = await open('pc', FRIDAY);
  await button(p, 'YÖKDİL denemesi').click();
  await p.getByRole('heading', { name: 'Set 1.' }).waitFor();
  await expectText(p, '12 questions, 27 minutes.');
  await button(p, 'Başla').click();
  await answer(p, 1, 12);
  await expectNoText(p, 'Açıklama');
  await button(p, 'Bitir').click();
  await expectText(p, '12 sorudan 6 doğru');

  const wrong = solution(p, 2);
  await wrong.getByText('The bridge was built last year.').waitFor();
  await wrong.getByText('is built', { exact: true }).waitFor();
  await wrong.getByText('Geçmişte ve edilgen').waitFor();
  assert.equal(await solution(p, 1).getAttribute('open'), null, 'doğru yapılan kapalı durur');
  await wrong.getByRole('button', { name: 'Kelime ekle' }).click();
  await p.getByLabel('Kelime', { exact: true }).fill('sustain');
  await p.getByLabel('Türkçesi').fill('sürdürmek');
  await button(p, 'Kaydet').click();
  await expectText(p, 'sustain kartlara eklendi');
  assert.deepEqual(await dataOf(p, 'word_add'), [{ w: 'sustain', tr: 'sürdürmek', ex: 'The bridge was built last year.' }]);

  const [{ minutes, ...score }] = await dataOf(p, 'practice');
  assert.deepEqual(score, { exam: 'yokdil', set: 1, from: 0, right: 6, total: 12, wrong: [1, 3, 5, 6, 8, 10] });
  const [task] = await dataOf(p, 'task');
  assert.deepEqual([task.occ, task.kind, task.minutes], ['yokdil@2027-01-10', 'full', minutes]);
  await button(p, 'Bugün').click();
  await p.locator('[data-task=yokdil][lang=en]').getByText('Done.').waitFor();
  assert.deepEqual(p.errors, []);
});

test('on Sunday five questions are enough and the rest can follow', async () => {
  const p = await open('phone', SUNDAY);
  await button(p, 'YÖKDİL denemesi').click();
  await button(p, 'Başla').click();
  await answer(p, 1, 4);
  assert.equal(await button(p, 'Kısa sürümü bitir').count(), 0);
  await button(p, 'Sonraki').click();
  await answer(p, 5, 5);
  await button(p, 'Kısa sürümü bitir').click();
  await expectText(p, '5 sorudan 3 doğru');
  assert.deepEqual((await dataOf(p, 'task')).map((t) => [t.occ, t.kind]), [['yokdil@2027-01-10', 'short']]);

  await button(p, 'Kalan 7 soru').click();
  await answer(p, 6, 12);
  await button(p, 'Bitir').click();
  await expectText(p, '7 sorudan 3 doğru');
  await solution(p, 7).getByText('Parçanın konusu camdır.').waitFor();
  assert.deepEqual((await dataOf(p, 'practice')).map((d) => [d.set, d.from, d.total, d.wrong]), [[1, 0, 5, [1, 3]], [1, 5, 7, [5, 6, 8, 10]]]);
  assert.deepEqual((await dataOf(p, 'task')).at(-1).kind, 'full', 'takım bitince görev tam sayılır');
});

test('in a short week five questions finish the task, the next week brings the rest of the set', async () => {
  const p = await open('phone', FRIDAY, { route: 'calis/yokdil', events: [HOURS(3)] });
  await expectText(p, '5 questions, 11 minutes.');
  await expectText(p, 'Haftanız kısa, bu kadarı yeter.');
  await button(p, 'Başla').click();
  await answer(p, 1, 5, 5);
  await button(p, 'Bitir').click();
  await expectText(p, '5 sorudan 3 doğru');
  await button(p, 'Bugün').click();
  await button(p, 'Kartlar').waitFor();

  await p.clock.fastForward(7 * 86_400_000);
  await p.evaluate(() => window.app.go('calis/yokdil'));
  await expectText(p, 'Set 1.');
  await expectText(p, '7 questions, 16 minutes.');
  await button(p, 'Başla').click();
  await answer(p, 6, 12);
  await button(p, 'Bitir').click();
  await expectText(p, '7 sorudan 3 doğru');
  assert.deepEqual((await dataOf(p, 'task')).filter((t) => t.task === 'yokdil').map((t) => [t.occ, t.kind]), [['yokdil@2027-01-10', 'full'], ['yokdil@2027-01-17', 'full']]);
});

test('in a short week the set left open is finished first, a whole one makes way for the next', async () => {
  const week = (...events) => open('phone', FRIDAY, { route: 'calis/yokdil', events: [HOURS(3), ...events] });
  const five = practiced({ right: 3, total: 5, minutes: 11, wrong: [1, 3] }, '2027-01-04');
  const own = practiced({ set: null, right: 15, total: 20, minutes: 45 }, '2027-01-05');
  const [left, whole] = await Promise.all([week(five, own), week(practiced({}, '2027-01-04'))]);
  await left.getByRole('heading', { name: 'Set 1.' }).waitFor();
  await expectText(left, '7 questions, 16 minutes.'); // kendi kaynağından çalışması takımı unutturmaz
  await whole.getByRole('heading', { name: 'Set 2.' }).waitFor();
  await expectText(whole, '5 questions, 11 minutes.');
});

test('a practice begun before the week got short goes on whole', async () => {
  const answers = [0, ...Array(11).fill(null)];
  const p = await open('phone', FRIDAY, { route: 'calis/yokdil', events: [HOURS(3)], meta: { 'yokdil-test': { set: 1, from: 0, to: 12, answers, at: 1, left: 20 * 60_000, began: Date.parse('2027-01-07T15:00') } } });
  await expectText(p, '1 soru cevaplandı, 20 dakika kaldı.');
  await expectText(p, '12 questions, 27 minutes.');
  await expectNoText(p, 'Haftanız kısa');
});

test('extra practice in a short week has the whole set', async () => {
  const done = ev('task', { task: 'yokdil', occ: 'yokdil@2027-01-10', kind: 'full', minutes: 11, voice: 0 }, '2027-01-07');
  const p = await open('phone', FRIDAY, { route: 'calis/yokdil', events: [HOURS(3), done] });
  await expectText(p, '12 questions, 27 minutes.');
  await expectNoText(p, 'Haftanız kısa');
});

test('before Sunday there is no short version', async () => {
  const p = await open('phone', FRIDAY, { route: 'calis/yokdil' });
  await button(p, 'Başla').click();
  await answer(p, 1, 6);
  assert.equal(await button(p, 'Kısa sürümü bitir').count(), 0);
});

test('the short version of a missed practice has only five questions', async () => {
  const p = await open('pc', MONDAY, { events: [ev('task', { task: 'iys', occ: 'iys@2027-01-10', kind: 'full', minutes: 25, voice: 0 }, '2027-01-09')] });
  await expectText(p, 'Önce bu: YÖKDİL denemesi');
  await button(p, 'Kısa sürüm (5 soru)').click();
  await expectText(p, '5 questions, 11 minutes.');
  await button(p, 'Başla').click();
  await answer(p, 1, 5, 5);
  await button(p, 'Bitir').click();
  await expectText(p, '5 sorudan 3 doğru');
  await button(p, 'Bugün').click();
  await button(p, 'Kartlar').waitFor();
  assert.deepEqual((await dataOf(p, 'task')).at(-1), { ...(await dataOf(p, 'task')).at(-1), occ: 'yokdil@2027-01-10', kind: 'short' });
});

test('a practice forgotten on the screen does not fill the week with minutes', async () => {
  const p = await open('phone', SUNDAY);
  await button(p, 'YÖKDİL denemesi').click();
  await button(p, 'Başla').click();
  await answer(p, 1, 5);
  await p.clock.fastForward('05:00:00');
  await button(p, 'Kısa sürümü bitir').click();
  await expectText(p, '5 sorudan 3 doğru');
  assert.equal((await dataOf(p, 'task'))[0].minutes, 54, 'on iki sorunun sınav süresi 27 dakika, en çok iki katı sayılır');
});

test('an unfinished practice goes on where it was left', async () => {
  const p = await open('pc', FRIDAY);
  await button(p, 'YÖKDİL denemesi').click();
  await button(p, 'Başla').click();
  await answer(p, 1, 2);
  await choice(p, 'was built').check();
  await button(p, 'Sonraki').click();
  await at(p, 3);
  await p.clock.fastForward('07:00');
  await button(p, 'Kapat').click();
  await p.clock.fastForward('02:00:00');
  await p.reload();
  await button(p, 'YÖKDİL denemesi').click();
  await expectText(p, '2 soru cevaplandı, 20 dakika kaldı.');
  await button(p, 'Devam et').click();
  await at(p, 3);
  await clock(p, /^(20:00|19:5\d)$/);
  await button(p, 'Önceki').click();
  await at(p, 2);
  assert.ok(await choice(p, 'was built').isChecked());
});

test('a practice finished on the other device is not offered again', async () => {
  const p = await open('pc', FRIDAY, { route: 'calis/yokdil' });
  await button(p, 'Başla').click();
  await answer(p, 1, 3);
  await button(p, 'Kapat').click();
  await p.evaluate((e) => window.app.store.addRemote([e]), { ...practiced({}, '2027-01-08'), ts: Date.parse('2027-01-08T16:00+03:00') });
  await p.reload();
  await button(p, 'YÖKDİL denemesi').click();
  await p.getByRole('heading', { name: 'Set 2.' }).waitFor();
  await button(p, 'Başla').waitFor();
});

test('a practice stays open when another set is finished on the other device', async () => {
  const p = await open('pc', FRIDAY, { route: 'calis/yokdil' });
  await button(p, 'Başla').click();
  await answer(p, 1, 3);
  await button(p, 'Kapat').click();
  await p.evaluate((e) => window.app.store.addRemote([e]), { ...practiced({ set: 2 }, '2027-01-08'), ts: Date.parse('2027-01-08T16:00+03:00') });
  await p.reload();
  await button(p, 'YÖKDİL denemesi').click();
  await p.getByRole('heading', { name: 'Set 1.' }).waitFor();
  await button(p, 'Devam et').waitFor();
});

test('a finished practice leaves nothing half done behind', async () => {
  const p = await open('pc', FRIDAY, { route: 'calis/yokdil' });
  const kept = () => p.evaluate(() => window.app.store.meta('yokdil-test'));
  await button(p, 'Başla').click();
  await answer(p, 1, 12);
  assert.equal((await kept()).at, 11);
  await button(p, 'Bitir').click();
  await expectText(p, '12 sorudan 6 doğru');
  await turn(p, 'hidden');
  await turn(p, 'visible');
  assert.equal(await kept() ?? null, null);
});

test('blank questions are pointed out before the end', async () => {
  const p = await open('phone', FRIDAY, { route: 'calis/yokdil' });
  await button(p, 'Başla').click();
  await answer(p, 1, 3);
  await button(p, 'Sonraki').click();
  await at(p, 4);
  await button(p, 'Sonraki').click();
  await answer(p, 5, 8);
  await button(p, 'Sonraki').click();
  await at(p, 9);
  await button(p, 'Sonraki').click();
  await answer(p, 10, 10);
  await button(p, 'Sonraki').click();
  await at(p, 11);
  await button(p, 'Sonraki').click();
  await answer(p, 12, 12);
  await button(p, 'Bitir').click();
  await expectText(p, '3 soru boş');
  await button(p, 'Boş sorulara dön').click();
  await at(p, 4);
  await button(p, 'Sonraki boş soru').click();
  await at(p, 9);
  await p.getByRole('radio').first().check();
  await button(p, 'Sonraki boş soru').click();
  await at(p, 11);
  await p.getByRole('radio').first().check();
  await button(p, 'Sonraki boş soru').click();
  await at(p, 4);
  await choice(p, 'most students passed it').check();
  await button(p, 'Bitir').click();
  await expectText(p, '12 sorudan 7 doğru');
});

test('a question may be left blank, it counts as wrong', async () => {
  const p = await open('phone', SUNDAY, { route: 'calis/yokdil' });
  await button(p, 'Başla').click();
  await at(p, 1);
  await button(p, 'Sonraki').click();
  await answer(p, 2, 12);
  await button(p, 'Bitir').click();
  await expectText(p, '1 soru boş');
  await button(p, 'Yine de bitir').click();
  await expectText(p, '12 sorudan 5 doğru');
  await solution(p, 1).getByText('Boş bıraktınız').waitFor();
  assert.deepEqual((await dataOf(p, 'practice'))[0].wrong, [0, 1, 3, 5, 6, 8, 10]);
});

test('the clock goes on past the pace of the exam and says by how much', async () => {
  const p = await open('pc', FRIDAY, { route: 'calis/yokdil' });
  await button(p, 'Başla').click();
  await clock(p, /^(27:00|26:5\d)$/);
  await answer(p, 1, 12);
  await p.clock.fastForward('28:10');
  await clock(p, /^\+1:[1-3]\d$/);
  await button(p, 'Bitir').click();
  await expectText(p, '28 dakika sürdü, sınav temposu 27 dakika.');
  const [{ minutes }] = await dataOf(p, 'practice');
  assert.ok(minutes >= 28.1 && minutes < 28.6, String(minutes));
});

test('the whole practice can be done with the keyboard', async () => {
  const p = await open('pc', FRIDAY, { route: 'calis/yokdil' });
  await button(p, 'Başla').click();
  for (const [n, key] of ['a', '2', 'A', 'c', '1', 'd', '3', 'a', 'b', '1', 'e'].entries()) {
    await at(p, n + 1);
    await p.keyboard.press(key);
    await p.keyboard.press('Enter');
  }
  await at(p, 12);
  await button(p, 'Önceki').focus();
  await p.keyboard.press('Enter'); // düğmenin kendi işi, kısayol değil
  await at(p, 11);
  await p.keyboard.press('Enter');
  await at(p, 12);
  await p.getByRole('radio').nth(1).click();
  await p.keyboard.press('1');
  await p.keyboard.press('Enter');
  await expectText(p, '12 sorudan 12 doğru');
});

test('questions about the same text keep the question in view', async () => {
  const p = await open('phone', FRIDAY, { route: 'calis/yokdil' });
  await button(p, 'Başla').click();
  await answer(p, 1, 10);
  const inView = (where) => where.evaluate((el) => { const { top, bottom } = el.getBoundingClientRect(); return top >= 0 && bottom <= innerHeight; });
  await button(p, 'Önceki').click();
  await at(p, 9);
  await button(p, 'Sonraki').click();
  await at(p, 10);
  assert.equal(await p.evaluate(() => scrollY), 0, 'yeni metin baştan açılır');
  await button(p, 'Sonraki').click();
  await at(p, 11);
  assert.ok(await inView(p.getByText('What happened in the end?')));
  assert.ok(await inView(choice(p, 'The town grew.')));
});

test('the explanations of a finished set can be read again', async () => {
  const p = await open('pc', FRIDAY, { route: 'calis/yokdil', events: [practiced({ right: 10, wrong: [1, 6] }, '2027-01-05')] });
  await p.getByRole('heading', { name: 'Set 2.' }).waitFor();
  assert.equal(await button(p, '2. takım').count(), 0, 'yalnızca biten takımlar okunur');
  await button(p, '1. takım').click();
  await solution(p, 2).getByText('Geçmişte ve edilgen').waitFor();
  await solution(p, 7).getByText('Parçanın konusu camdır.').waitFor();
  assert.equal(await solution(p, 1).getAttribute('open'), null);
  await solution(p, 1).locator('summary').click();
  await solution(p, 1).getByText('Çiftçiyi kaygılandıran azlıktır').waitFor();
  await button(p, 'Geri').click();
  await p.getByRole('heading', { name: 'Set 2.' }).waitFor();
});

test('a word is added from an explanation with its meaning and sentence ready', async () => {
  const p = await open('phone', FRIDAY, { route: 'calis/yokdil', events: [practiced({ right: 11, wrong: [0] }, '2027-01-05')] });
  await button(p, '1. takım').click();
  const add = solution(p, 1).getByRole('button', { name: 'Kelime ekle' });
  await add.click();
  assert.equal(await p.getByLabel('Kelime', { exact: true }).inputValue(), 'scarcity');
  assert.equal(await p.getByLabel('Örnek cümle').inputValue(), 'The scarcity of fresh water worries farmers.');
  assert.equal(await p.getByLabel('Türkçesi').inputValue(), '');
  await p.getByLabel('Kelime', { exact: true }).fill('Dense');
  await p.getByLabel('Örnek cümle').click();
  await p.waitForFunction(() => document.querySelector('[name=tr]').value === 'yoğun, sık');
  await p.getByLabel('Türkçesi').fill('kalabalık');
  await p.getByLabel('Kelime', { exact: true }).fill('harsh');
  await p.getByLabel('Örnek cümle').click();
  await p.evaluate(() => window.app.content.loadWord('harsh'));
  assert.equal(await p.getByLabel('Türkçesi').inputValue(), 'kalabalık', 'yazılanın üstüne yazılmaz');
  await button(p, 'Vazgeç').click();
  assert.equal(await p.getByRole('dialog').count(), 0);
  assert.equal((await eventsOf(p, 'word_add')).length, 0);
  await add.click();
  await p.getByLabel('Türkçesi').fill('kıtlık');
  await button(p, 'Kaydet').click();
  await expectText(p, 'scarcity kartlara eklendi');
  assert.deepEqual(await dataOf(p, 'word_add'), [{ w: 'scarcity', tr: 'kıtlık', ex: 'The scarcity of fresh water worries farmers.' }]);
});

test('after a finished set another one can follow as extra work', async () => {
  const p = await open('pc', FRIDAY, { route: 'calis/yokdil' });
  await button(p, 'Başla').click();
  await answer(p, 1, 12);
  await button(p, 'Bitir').click();
  await button(p, 'Bir takım daha').click();
  await p.getByRole('heading', { name: 'Set 2.' }).waitFor();
  await button(p, 'Başla').click();
  await answer(p, 1, 12);
  await button(p, 'Bitir').click();
  await expectText(p, '12 sorudan');
  assert.deepEqual((await dataOf(p, 'task')).map((t) => [t.occ, t.kind]), [['yokdil@2027-01-10', 'full'], [null, 'extra']]);
});

test('work from an own book completes the task', async () => {
  const p = await open('phone', FRIDAY);
  await button(p, 'YÖKDİL denemesi').click();
  await p.getByText('Kendi kaynağımdan çalıştım').click();
  await p.getByLabel('Doğru sayısı').fill('25');
  await p.getByLabel('Soru sayısı').fill('20');
  await p.getByLabel('Dakika').fill('45');
  await button(p, 'Kaydet').click();
  await expectText(p, 'Doğru sayısı soru sayısından büyük olamaz.');
  assert.equal((await eventsOf(p, 'practice')).length, 0);
  await p.getByLabel('Doğru sayısı').fill('15');
  await button(p, 'Kaydet').click();
  await expectText(p, '15 out of 20, 45 minutes.');
  assert.deepEqual(await dataOf(p, 'practice'), [{ exam: 'yokdil', set: null, from: 0, right: 15, total: 20, minutes: 45, wrong: [] }]);
  const [task] = await dataOf(p, 'task');
  assert.deepEqual([task.occ, task.kind, task.minutes], ['yokdil@2027-01-10', 'full', 45]);
});
