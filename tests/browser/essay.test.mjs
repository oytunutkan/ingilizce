import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from '../_helpers.mjs';
import { button, eventsOf, expectNoText, expectText, openApp, report, settled, turn, watchAwake, HOURS, STARTED, WEAK_WRITING } from './_app.mjs';

const HABITS = 'Write about TWO good habits.'; // sıradaki yönerge sınav biçimindedir
const SAVING = 'Write about TWO ways to save money.';
const STREET = 'Describe your street.';
const FIRST = 'I am agree with this idea. My brother go to school in Monday.';
const FIXED = 'I agree with this idea. My brother goes to school in Monday.';
const HINTS = { task: 'write-hints', hints: [{ quote: 'am agree', hint_tr: 'agree zaten bir fiil.' }, { quote: 'brother go', hint_tr: 'Özne tekil.' }, { quote: 'at the night', hint_tr: 'Metinde böyle bir yer yok.' }] };
const RIGHT = {
  task: 'write', better: 'I agree, and my brother goes to school on Mondays.', good_tr: 'Fikrinizi açık söylediniz.',
  errors: [{ said: 'in Monday', fix: 'on Monday', type: 'preposition', tip_tr: 'Günlerle "on".' }, { said: 'I am agree', fix: 'I agree', type: 'verb', tip_tr: '' },
    { said: 'at the night', fix: 'at night', type: 'article', tip_tr: '' }], // iki metinde de geçmiyor
};
const DONE_BEFORE = ev('write', { id: 'i1', kind: 'iys', text: 'x', revised: 'x', better: null, paper: false }, '2027-01-03');

const openWrite = (more) => openApp({ at: '2027-01-08T19:00', first: '2027-01-01', weekly: ['write'], events: STARTED, route: 'calis/write@2027-01-10', ...more });
const page = (p) => p.getByLabel('Metniniz');
const dataOf = async (p, type) => (await eventsOf(p, type)).map((e) => e.data);
const prompt = (p) => p.evaluate(() => window.copied.at(-1));
const copy = (p) => button(p, 'İstemi kopyala').click();
async function write(p, text = FIRST) {
  await page(p).fill(text);
  await button(p, 'Yazdım').click();
}
async function toRevise(p, hints = HINTS) {
  await copy(p);
  await report(p, hints);
  await button(p, 'Düzelttim').waitFor();
}
async function revise(p, text = FIXED) {
  await page(p).fill(text);
  await button(p, 'Düzelttim').click();
}

test('hints first, then the corrections; work begun on Sunday counts for that week', async () => {
  const p = await openWrite({ at: '2027-01-10T23:40' });
  await page(p).fill('I am agree with this idea.');
  await p.clock.fastForward('30:00');
  await p.reload(); // Pazartesi 00.10, görev kaçmış
  await button(p, 'Yazdım').click();
  await copy(p);
  await report(p, { task: 'write-hints', hints: [{ quote: 'am agree', hint_tr: 'agree zaten bir fiil.' }] });
  await expectText(p, 'agree zaten bir fiil.');
  await page(p).fill('I agree with this idea.');
  await button(p, 'Düzelttim').click();
  await copy(p);
  await report(p, { task: 'write', errors: [{ said: 'I am agree', fix: 'I agree', type: 'verb', tip_tr: '' }], better: 'I agree with this idea.', good_tr: 'Fikrinizi açık söylediniz.' });
  await expectText(p, 'Fikrinizi açık söylediniz.');
  assert.deepEqual(await dataOf(p, 'write'), [{ id: 'i1', kind: 'iys', text: 'I am agree with this idea.', revised: 'I agree with this idea.', better: 'I agree with this idea.', paper: false }]);
  const [{ occ, kind }] = await dataOf(p, 'task');
  assert.deepEqual([occ, kind], ['write@2027-01-10', 'full']);
  assert.deepEqual(await dataOf(p, 'mistakes'), [{ from: 'write', items: [{ said: 'I am agree', fix: 'I agree', type: 'verb', tip: '' }] }]);
  await button(p, 'Bugün').click();
  await button(p, 'Kartlar').waitFor();
  assert.deepEqual(p.errors, []);
});

test('both requests know the task, the level and the text', async () => {
  const p = await openWrite({ events: [...STARTED, ev('level_manual', { part: 'writing', level: 'B1+' }, '2027-01-02')] });
  await expectText(p, HABITS);
  await expectText(p, 'Write about 220 words for your professor.');
  await expectText(p, 'İYS biçimi');
  await write(p);
  await copy(p);
  const first = await prompt(p);
  for (const part of [HABITS, 'about 220 words', 'about B1+', FIRST]) assert.ok(first.includes(part), part);
  assert.ok(!first.includes('photo'));
  await report(p, HINTS);
  await revise(p);
  await copy(p);
  const second = await prompt(p);
  for (const part of [HABITS, 'about 220 words', 'about B1+', FIRST, FIXED]) assert.ok(second.includes(part), part);
  assert.ok(!second.includes('photo'));
});

test('an exam text can be written on paper and read from the photo', async () => {
  const p = await openWrite();
  const clockSize = () => p.getByRole('timer').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const small = await clockSize();
  await button(p, 'Kâğıda yazacağım').click();
  await button(p, 'Burada yazacağım').waitFor();
  assert.ok(await clockSize() > 3 * small, 'kâğıttan başını kaldıran da okur');
  await button(p, 'Burada yazacağım').click();
  await page(p).fill('A');
  assert.equal(await button(p, 'Kâğıda yazacağım').isVisible(), false, 'burada yazmaya başlayana sorulmaz');
  await page(p).fill('');
  await button(p, 'Kâğıda yazacağım').click();
  await button(p, 'Yazdım').click();
  await expectText(p, 'fotoğrafını');
  await expectText(p, HABITS);
  await copy(p);
  assert.ok((await prompt(p)).includes('photo'));
  await report(p, { task: 'write-hints', hints: [] });
  await expectText(p, 'Raporda yazınızın metni yok.');
  await report(p, { task: 'write-hints', text: 'I am agree.', hints: [] });
  await button(p, 'Düzelttim').waitFor();
  assert.equal(await page(p).inputValue(), 'I am agree.');
  await revise(p, 'I agree.');
  await copy(p);
  assert.ok((await prompt(p)).includes('read from a photo'));
  await report(p, RIGHT);
  await expectText(p, 'Done.');
  const [{ text, revised, paper }] = await dataOf(p, 'write');
  assert.deepEqual([text, revised, paper], ['I am agree.', 'I agree.', true]);
});

test('three sentences are enough on the last day, without any tool', async () => {
  const p = await openWrite({ at: '2027-01-10T20:30' });
  await page(p).fill('I like quiet places. My room is small.');
  await button(p, 'Kısa sürümü bitir').click();
  await expectText(p, 'En az üç cümle yazın, her cümlede en az üç sözcük olsun.');
  await page(p).fill('I like quiet places. My room is small. I study there at night.');
  await expectNoText(p, 'En az üç cümle yazın');
  await button(p, 'Kısa sürümü bitir').click();
  await expectText(p, 'Done.');
  assert.deepEqual((await dataOf(p, 'task')).map((t) => [t.occ, t.kind]), [['write@2027-01-10', 'short']]);
  assert.deepEqual(await dataOf(p, 'write'), [{ id: 'i1', kind: 'iys', text: 'I like quiet places. My room is small. I study there at night.', revised: null, better: null, paper: false }]);
  await p.evaluate(() => window.app.go('calis/write'));
  await expectText(p, HABITS);
  assert.equal(await page(p).inputValue(), '', 'yönerge harcanmaz, kâğıt temizlenir');
});

test('the short version opens on the last day only', async () => {
  const p = await openWrite();
  await page(p).waitFor();
  await expectNoText(p, 'Kısa sürümü bitir');
});

test('without any tool a list helps to correct the text', async () => {
  const p = await openWrite();
  await write(p);
  await button(p, 'Araç kullanamıyorum').click();
  await expectText(p, 'Her cümlede özne ve fiil var mı?');
  assert.equal(await page(p).inputValue(), FIRST);
  await revise(p, `${FIXED}\n`);
  await expectText(p, 'Done.');
  await expectNoText(p, 'Raporda hata yok.'); // rapor istenmedi
  assert.deepEqual(await dataOf(p, 'write'), [{ id: 'i1', kind: 'iys', text: FIRST, revised: FIXED, better: null, paper: false }]);
  assert.deepEqual([(await dataOf(p, 'task'))[0].kind, await dataOf(p, 'mistakes')], ['full', []]);
});

test('without any tool a page on paper is typed in while correcting it', async () => {
  const p = await openWrite();
  await button(p, 'Kâğıda yazacağım').click();
  await button(p, 'Yazdım').click();
  await button(p, 'Araç kullanamıyorum').click();
  await expectText(p, 'düzelterek buraya geçirin');
  await expectText(p, HABITS);
  await button(p, 'Düzelttim').click();
  await expectText(p, 'Önce metninizi yazın.');
  await revise(p);
  await expectText(p, 'Done.');
  assert.deepEqual(await dataOf(p, 'write'), [{ id: 'i1', kind: 'iys', text: FIXED, revised: FIXED, better: null, paper: true }]);
});

test('hints can still be asked for after correcting alone', async () => {
  const p = await openWrite();
  await write(p);
  await button(p, 'Araç kullanamıyorum').click();
  await page(p).fill('I agree with this idea. My brother go to school.');
  await button(p, 'İpucu isteyeceğim').click();
  await copy(p);
  assert.ok((await prompt(p)).includes('I agree with this idea. My brother go to school.'), 'düzelttiği hâli sorulur');
  await report(p, { ...HINTS, hints: [HINTS.hints[1]] });
  await expectText(p, 'Özne tekil.');
  assert.equal(await page(p).inputValue(), 'I agree with this idea. My brother go to school.');
});

test('a page typed in from paper is asked about without a photo', async () => {
  const p = await openWrite();
  await button(p, 'Kâğıda yazacağım').click();
  await button(p, 'Yazdım').click();
  await button(p, 'Araç kullanamıyorum').click();
  await button(p, 'İpucu isteyeceğim').click();
  await copy(p);
  assert.ok((await prompt(p)).includes('photo'), 'henüz bir şey geçirilmedi');
  await button(p, 'Araç kullanamıyorum').click();
  await page(p).fill(FIRST);
  await button(p, 'İpucu isteyeceğim').click();
  await copy(p);
  const asked = await prompt(p);
  assert.ok(asked.includes(FIRST) && !asked.includes('photo'));
});

test('the corrections are optional after the hints', async () => {
  const p = await openWrite();
  await write(p);
  await toRevise(p);
  await revise(p);
  await button(p, 'Düzeltmesiz bitir').click();
  await expectText(p, 'Done.');
  assert.deepEqual((await dataOf(p, 'write')).map((w) => [w.revised, w.better]), [[FIXED, null]]);
});

test('an empty page is not sent', async () => {
  const p = await openWrite();
  await page(p).fill('  \n ');
  await button(p, 'Yazdım').click();
  await expectText(p, 'Önce metninizi yazın.');
  await write(p);
  await toRevise(p);
  await revise(p, ' ');
  await expectText(p, 'Önce metninizi yazın.');
});

test('every step survives a closed app', async () => {
  const p = await openWrite();
  await page(p).fill(FIRST);
  assert.equal(await p.evaluate(async () => (await window.app.store.meta('write')).text), FIRST, 'yazılan hemen saklanır');
  await p.clock.fastForward('10:00');
  await p.reload();
  assert.equal(await page(p).inputValue(), FIRST);
  assert.match(await p.getByRole('timer').innerText(), /^(25:00|24:5\d)$/);
  await button(p, 'Yazdım').click();
  await expectText(p, FIRST);
  await copy(p);
  await p.reload();
  await expectText(p, FIRST);
  await report(p, HINTS);
  await page(p).fill(FIXED);
  await p.reload();
  assert.equal(await page(p).inputValue(), FIXED);
  await expectText(p, 'İpucu 1 / 3');
  await button(p, 'Düzelttim').click();
  await copy(p);
  await p.reload();
  await expectText(p, FIXED);
  await report(p, RIGHT);
  await expectText(p, 'Fikrinizi açık söylediniz.');
  assert.equal(await p.evaluate(() => window.app.store.meta('write')) ?? null, null);
});

test('a page left while it was loading does not write over the next one', async () => {
  const p = await openWrite({ route: 'bugun' });
  await p.evaluate(() => { window.app.go('calis/write@2027-01-10'); window.app.go('bugun'); }); // ekran gelmeden geri dönülmüş
  await p.evaluate(() => window.app.go('calis/write@2027-01-10'));
  await write(p);
  await expectText(p, 'Önce ipucu');
  await p.clock.runFor(16_000);
  await settled(p);
  await p.reload();
  await expectText(p, 'Önce ipucu');
  await expectText(p, FIRST);
});

test('a marked place opens its hint, and every hint can be reached', async () => {
  const p = await openWrite();
  await write(p);
  await toRevise(p);
  const marks = p.locator('mark');
  const open = () => p.locator('mark[aria-pressed=true]').allInnerTexts();
  assert.deepEqual(await marks.allInnerTexts(), ['am agree', 'brother go']);
  await expectNoText(p, 'İpucu isteyeceğim');
  await expectText(p, 'agree zaten bir fiil.');
  assert.deepEqual(await open(), ['am agree']);
  await marks.nth(1).click();
  await expectText(p, 'Özne tekil.');
  await expectNoText(p, 'agree zaten bir fiil.');
  assert.deepEqual(await open(), ['brother go']);
  await button(p, 'Sonraki').click();
  await expectText(p, 'İpucu 3 / 3');
  await expectText(p, 'at the night');
  assert.deepEqual(await open(), [], 'metinde bulunamayan yer de okunur');
  await button(p, 'Sonraki').click();
  await expectText(p, 'İpucu 1 / 3');
  await button(p, 'Önceki').click();
  await expectText(p, 'İpucu 3 / 3');
  await button(p, 'Sonraki').focus();
  await p.keyboard.press('Enter');
  await p.keyboard.press('Enter');
  await expectText(p, 'İpucu 2 / 3');
  await marks.first().focus();
  await p.keyboard.press('Enter');
  await expectText(p, 'İpucu 1 / 3');
  await marks.nth(1).focus();
  await p.keyboard.press(' ');
  await expectText(p, 'İpucu 2 / 3');
});

/** Öğe ekranda, alttaki düğmenin üstünde mi? */
const inView = (p, selector) => p.locator(selector).evaluate((el) => {
  const { top, bottom } = el.getBoundingClientRect();
  return top >= 0 && bottom <= document.querySelector('.acts').getBoundingClientRect().top;
});
const LONG = 'It is a long story. '.repeat(120);

test('in a narrow window the hint of a marked place comes into view', async () => {
  const p = await openWrite({ viewport: { width: 700, height: 700 } });
  await write(p, `${FIRST} ${LONG}`);
  await toRevise(p);
  assert.equal(await inView(p, '.tips'), false);
  await p.locator('mark').nth(1).click();
  await expectText(p, 'Özne tekil.');
  assert.equal(await inView(p, '.tips'), true);
});

test('the next hint brings its place into view beside it', async () => {
  const p = await openWrite();
  await write(p, FIRST.replace('My brother', `${LONG}My brother`));
  await toRevise(p);
  await button(p, 'Sonraki').click();
  await expectText(p, 'Özne tekil.');
  assert.deepEqual([await inView(p, 'mark[aria-pressed=true]'), await inView(p, '.tips')], [true, true]);
});

test('an unchanged text is asked about once', async () => {
  const p = await openWrite();
  await write(p);
  await toRevise(p);
  await button(p, 'Düzelttim').click();
  await expectText(p, 'Metni değiştirmediniz.');
  await button(p, 'Düzelttim').click();
  await copy(p);
});

test('a text without hints goes on as it is', async () => {
  const p = await openWrite();
  await write(p, FIXED);
  await toRevise(p, { task: 'write-hints', hints: [] });
  await expectText(p, 'Düzeltilecek bir yer bulunmadı.');
  await button(p, 'Düzelttim').click();
  await copy(p);
  await report(p, { task: 'write', errors: [], better: 'I agree.', good_tr: '' });
  await expectText(p, 'Raporda hata yok.');
  assert.deepEqual(await dataOf(p, 'mistakes'), []);
});

test('the end shows what is right, what was corrected alone and a better version', async () => {
  const p = await openWrite();
  await write(p);
  await toRevise(p);
  await revise(p);
  await copy(p);
  await report(p, RIGHT);
  await expectText(p, 'on Monday');
  const rows = await p.locator('.mistakes li').allInnerTexts();
  assert.deepEqual(rows.map((row) => row.includes('Siz düzelttiniz')), [false, true, false]);
  assert.equal(await p.locator('.half p.lead:empty').count(), 0, 'yarım gelmeyen rapor için boş satır açılmaz');
  const place = (selector) => p.locator(selector).evaluate((el) => el.getBoundingClientRect().toJSON());
  const [done, details] = [await place('.half.tr'), await place('.study > .sections')];
  assert.ok(details.top >= done.bottom && details.width > 1000, 'ayrıntılar iki alanın altında, bütün genişliktedir');
  assert.ok(details.top < 0.75 * 800, 'ayrıntılar ilk bakışta görünür');
  await expectText(p, '12 words, 1 minute.');
  await expectText(p, FIXED);
  await expectText(p, RIGHT.better);
  await expectText(p, 'Bunu İngilizce söyle');
  await button(p, 'Kelime ekle').click();
  await p.getByLabel('Kelime', { exact: true }).waitFor();
});

test('a cut report says that something is missing', async () => {
  const p = await openWrite();
  await write(p);
  await copy(p);
  const cut = async (rest) => {
    const { code } = /"code":"(?<code>\w{4})"/.exec(await prompt(p)).groups;
    await p.getByLabel('Rapor').fill(`{"v":1,"code":"${code}",${rest}`);
    await button(p, 'Raporu ekle').click();
  };
  await cut('"task":"write-hints","hints":[{"quote":"am agree","hint_tr":"agree zaten bir fiil."},{"quote":"brot');
  await expectText(p, 'Rapor yarım gelmiş');
  await expectText(p, 'İpucu 1 / 1');
  await expectNoText(p, 'Sonraki');
  await revise(p);
  await copy(p);
  await cut('"task":"write","errors":[{"said":"in Monday","fix":"on Monday"}],"better":"I agr');
  await expectText(p, 'Done.');
  await expectText(p, 'Rapor yarım gelmiş');
});

test('hints and mistakes that could not be read are not called missing', async () => {
  const p = await openWrite();
  await button(p, 'Kâğıda yazacağım').click();
  await button(p, 'Yazdım').click();
  await copy(p);
  const cut = async (rest) => {
    const { code } = /"code":"(?<code>\w{4})"/.exec(await prompt(p)).groups;
    await p.getByLabel('Rapor').fill(`{"v":1,"code":"${code}",${rest}`);
    await button(p, 'Raporu ekle').click();
  };
  await cut(`"task":"write-hints","text":"${FIRST}","hints":[{"quote":"am agr`);
  await expectText(p, 'İpuçları okunamadı.');
  await expectNoText(p, 'Düzeltilecek bir yer bulunmadı');
  await revise(p);
  await copy(p);
  await cut('"task":"write","better":"I agree, and my brother goes to school on Mondays.","errors":[{"said":"in Mon');
  await expectText(p, 'Done.');
  await expectText(p, 'Rapor yarım gelmiş, hatalarınızın yazdığı bölüm okunamadı.');
  await expectNoText(p, 'Raporda hata yok.');
});

test('going back to a text makes the copied request invalid', async () => {
  const p = await openWrite();
  await write(p);
  await copy(p);
  await button(p, 'Yazmaya dön').click();
  assert.equal(await page(p).inputValue(), FIRST);
  await write(p, 'A new text.');
  await report(p, HINTS);
  await expectText(p, 'Bu rapor, bu cihazda son kopyaladığınız isteme ait değil.');
  await toRevise(p);
  await revise(p);
  await copy(p);
  await button(p, 'Metne dön').click();
  assert.equal(await page(p).inputValue(), FIXED);
  await expectText(p, 'İpucu 1 / 3');
  await button(p, 'Düzelttim').click();
  await report(p, RIGHT);
  await expectText(p, 'Bu rapor, bu cihazda son kopyaladığınız isteme ait değil.');
});

test('another prompt can be asked for while the page is empty', async () => {
  const p = await openWrite();
  await p.clock.fastForward('05:00');
  await button(p, 'Başka yönerge').click();
  await expectText(p, SAVING);
  await expectNoText(p, HABITS);
  assert.match(await p.getByRole('timer').innerText(), /^(35:00|34:5\d)$/, 'saat yeniden başlar');
  await page(p).fill('S');
  assert.equal(await button(p, 'Başka yönerge').isVisible(), false);
  await page(p).fill('');
  await button(p, 'Başka yönerge').click();
  await expectText(p, HABITS);
});

test('a short text follows the one in the exam format', async () => {
  const p = await openWrite({ events: [...STARTED, DONE_BEFORE] });
  await expectText(p, STREET);
  await expectText(p, 'Write 120-150 words.');
  await expectNoText(p, 'Kâğıda yazacağım');
  await expectNoText(p, 'İYS biçimi');
  assert.match(await p.getByRole('timer').innerText(), /^(20:00|19:5\d)$/);
});

test('when the time is over writing goes on', async () => {
  const p = await openWrite();
  await page(p).fill('I like');
  await expectText(p, '2 kelime');
  await expectNoText(p, 'Süre doldu');
  await p.clock.fastForward('36:00');
  await expectText(p, 'Süre doldu');
  assert.match(await p.getByRole('timer').innerText(), /^\+1:0\d$/);
  await p.clock.runFor('00:03');
  assert.deepEqual(await p.evaluate(() => window.spoken), [], 'ekrana bakan kullanıcıya süre söylenmez');
  await page(p).fill('I like tea.');
  await expectText(p, '3 kelime');
  await p.reload();
  assert.match(await p.getByRole('timer').innerText(), /^\+1:\d\d$/);
});

async function toPaper(p) {
  await button(p, 'Kâğıda yazacağım').click();
  await button(p, 'Burada yazacağım').waitFor();
}

test('on paper the clock goes on behind another window and with the screen off', async () => {
  const p = await openWrite();
  await toPaper(p);
  await p.clock.runFor('10:00');
  await turn(p, 'hidden');
  await p.clock.fastForward('26:00');
  await turn(p, 'visible');
  await p.clock.runFor('00:01');
  assert.match(await p.getByRole('timer').innerText(), /^\+1:0\d$/);
  assert.deepEqual(await p.evaluate(() => window.spoken), ['Time is up.']);
  await button(p, 'Yazdım').click();
  await button(p, 'İstemi kopyala').waitFor();
  const minutes = await p.evaluate(async () => (await window.app.store.meta('unfinished')).write.ms) / 60_000;
  assert.ok(Math.abs(minutes - 36) < 0.5, `${minutes} dakika`);
});

test('the clock of a page on paper stops when the page is left', async () => {
  const p = await openWrite();
  await toPaper(p);
  await p.clock.runFor('10:00');
  await p.evaluate(() => { dispatchEvent(new Event('pagehide')); });
  await p.clock.fastForward('02:00:00');
  await p.evaluate(() => { dispatchEvent(new Event('pageshow')); });
  assert.match(await p.getByRole('timer').innerText(), /^2[45]:\d\d$/);
  await p.clock.runFor('02:00');
  await button(p, 'Kapat').click();
  await p.locator('.today').waitFor();
  await p.clock.fastForward('20:00:00');
  await p.evaluate(() => window.app.go('calis/write@2027-01-10'));
  await button(p, 'Burada yazacağım').waitFor();
  assert.match(await p.getByRole('timer').innerText(), /^2[23]:\d\d$/);
});

test('the screen stays on for someone writing on paper, but not for a forgotten page', async () => {
  const p = await openWrite();
  const awake = await watchAwake(p);
  await toPaper(p);
  await awake(1);
  await turn(p, 'hidden');
  await awake(0);
  await turn(p, 'visible');
  await awake(1);
  await button(p, 'Yazdım').click();
  await awake(0);
  await button(p, 'Yazmaya dön').click();
  await awake(1);
  await p.clock.runFor('01:11:00');
  await awake(0);
  await turn(p, 'hidden');
  await turn(p, 'visible');
  await p.clock.runFor('00:05');
  await awake(0);
  await button(p, 'Burada yazacağım').click();
  await page(p).waitFor();
  await awake(0);
});

test('the end of the time is said aloud to someone writing on paper', async () => {
  const p = await openWrite();
  await toPaper(p);
  await p.clock.fastForward('36:00');
  await expectText(p, 'Süre doldu');
  await p.clock.runFor('00:03');
  assert.deepEqual(await p.evaluate(() => window.spoken), ['Time is up.']);
  await p.reload();
  await expectText(p, 'Süre doldu');
  assert.deepEqual(await p.evaluate(() => window.spoken), [], 'önceden dolan süre yeniden söylenmez');
});

test('the time at the page counts, a forgotten page does not count for hours', async () => {
  const p = await openWrite({ events: [...STARTED, DONE_BEFORE] });
  await page(p).waitFor();
  await p.clock.runFor('10:00');
  assert.ok(Math.abs(await p.evaluate(async () => (await window.app.store.meta('unfinished')).write.ms) / 60_000 - 10) < 0.5);
  await p.clock.runFor('01:00:00');
  await write(p);
  await button(p, 'Araç kullanamıyorum').click();
  await revise(p);
  await expectText(p, 'Done.');
  const [{ minutes }] = await dataOf(p, 'task');
  assert.ok(minutes >= 40 && minutes < 42, `${minutes} dakika`);
});

test('a second text in the same week is extra work', async () => {
  const p = await openWrite({ events: [...STARTED, ev('task', { task: 'write', occ: 'write@2027-01-10', kind: 'full', minutes: 30, voice: 0 }, '2027-01-07')], route: 'calis/write' });
  await write(p);
  await button(p, 'Araç kullanamıyorum').click();
  await page(p).fill(FIXED);
  await button(p, 'Düzelttim').dblclick();
  await settled(p);
  await expectText(p, 'Done.');
  assert.deepEqual((await dataOf(p, 'task')).slice(1).map((t) => [t.occ, t.kind]), [[null, 'extra']]);
  assert.equal((await dataOf(p, 'write')).length, 1);
});

test('in a short week eighty words in ten minutes are enough', async () => {
  const p = await openWrite({ events: [...STARTED, HOURS(3)] });
  await expectText(p, STREET); // sınav biçimi sığmaz
  await expectText(p, 'Write 80-100 words.');
  assert.match(await p.getByRole('timer').innerText(), /^(10:00|9:5\d)$/);
  await write(p);
  await p.evaluate(() => window.app.record('setting', { key: 'weekHours', value: 6 }));
  await p.reload();
  await copy(p);
  assert.ok((await prompt(p)).includes('Write 80-100 words.'), 'başlanan yazının uzunluğu değişmez');
});

/** Yazıyı araçsız bitirir. */
async function finishAlone(p) {
  await write(p);
  await button(p, 'Araç kullanamıyorum').click();
  await page(p).fill(FIXED);
  await button(p, 'Düzelttim').click();
  await expectText(p, 'Done.');
}
const goals = async (p) => (await dataOf(p, 'task')).map((t) => [t.occ, t.kind]);

test('an hour of writing is two texts, the second one finishes the week', async () => {
  const p = await openWrite({ events: [...STARTED, ...WEAK_WRITING] });
  await expectText(p, HABITS);
  await finishAlone(p);
  await expectText(p, 'Bu hafta bir yazı daha var.');
  assert.deepEqual(await goals(p), [[null, 'extra']]);
  await button(p, 'İkinci yazı').click();
  await expectText(p, STREET);
  await finishAlone(p);
  await expectNoText(p, 'Bu hafta bir yazı daha var.');
  assert.equal(await button(p, 'İkinci yazı').count(), 0);
  assert.deepEqual(await goals(p), [[null, 'extra'], ['write@2027-01-10', 'full']]);
});

test('on the last day the first of two texts is enough', async () => {
  const p = await openWrite({ at: '2027-01-10T15:00', events: [...STARTED, ...WEAK_WRITING] });
  await finishAlone(p);
  assert.deepEqual(await goals(p), [['write@2027-01-10', 'short']]);
  await expectNoText(p, 'Bu hafta bir yazı daha var.');
});
