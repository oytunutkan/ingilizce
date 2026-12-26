import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp, button, expectText, expectNoText, STARTED } from './_app.mjs';
import { done, FULL, levels, metaOf, openLevel, pasteReport, rated } from './_level.mjs';

const page = (p) => p.getByLabel('Metniniz');
const timer = (p, text) => p.getByRole('timer').getByText(text).waitFor();
const criteria = (level) => ({ task: level, range: level, accuracy: level, coherence: level });

test('the texts are written one after the other, each with its own time', async () => {
  const p = await openLevel('writing');
  await expectText(p, '2 texts, 27 minutes.');
  await button(p, 'Başla').click();
  await expectText(p, 'Yazı 1 / 2');
  await expectText(p, 'Say why you cannot come.');
  await timer(p, /^(9:00|8:5\d)$/);
  await page(p).fill('Hi Emma, I can not come.');
  await expectText(p, '6 kelime');
  assert.equal((await metaOf(p, 'level-writing')).text, 'Hi Emma, I can not come.', 'her harfte saklanır');
  await p.clock.fastForward('02:00');
  const { left } = await metaOf(p, 'level-writing');
  assert.ok(left <= 420_000 && left > 410_000, `süre çalışırken de saklanır, iPhone kapanan sayfanın kaydını beklemez: ${left}`);
  await p.reload();
  await expectText(p, 'Yazı 1 / 2');
  assert.equal(await page(p).inputValue(), 'Hi Emma, I can not come.');
  await expectText(p, '6 kelime');
  await timer(p, /^(7:00|6:5\d)$/);
  await button(p, 'Sonraki yazı').click();
  await expectText(p, 'Yazı 2 / 2');
  await timer(p, /^(18:00|17:5\d)$/);
  assert.equal(await page(p).inputValue(), '');
  await page(p).fill('I think they should be shorter.');
  await button(p, 'Bitir').click();
  await expectText(p, 'Puan 1 / 2');
  const { prompt } = await pasteReport(p, 'B1');
  for (const part of ['Write an email to your friend Emma.', 'Hi Emma, I can not come.', 'Should exams be shorter?', 'I think they should be shorter.', 'Writing at B2']) assert.ok(prompt.includes(part), part);
  assert.deepEqual(p.errors, []);
});

test('two pasted reports give a level', async () => {
  const p = await openLevel('writing', { answered: 2 });
  await expectText(p, 'Claude\'da Opus 5.6\'yı seçin. İstemi iki ayrı yeni sohbette çalıştırın.');
  await expectText(p, 'Her puan için yeni bir sohbet açın. Claude yoksa öbürleri de olur.');
  await pasteReport(p, 'B1+', { focus: ['"I am agree" yerine "I agree" deyin.'] });
  await expectText(p, 'Puan 2 / 2');
  await expectText(p, 'Birinci puan B1+. İstemi yeniden kopyalayıp yeni bir sohbette çalıştırın.');
  await pasteReport(p, 'B1');
  await expectText(p, 'Yazma seviyeniz yaklaşık B1.');
  assert.deepEqual(await levels(p), [{
    set: 'full', part: 'writing', level: 'B1', model: 'Claude Opus 5.6', rubric: 'r1',
    detail: {
      answers: [{ id: 'w1', text: 'This is answer 1.' }, { id: 'w2', text: 'This is answer 2.' }],
      reports: [{ level: 'B1+', criteria: criteria('B1+'), focus: ['"I am agree" yerine "I agree" deyin.'] }, { level: 'B1', criteria: criteria('B1'), focus: [] }],
    },
  }]);
  assert.equal(await metaOf(p, 'level-writing'), null);
  assert.equal(await metaOf(p, 'scores-writing'), null);
  await expectText(p, '"I am agree" yerine "I agree" deyin.');
});

test('scores far apart ask for a third, the middle one counts', async () => {
  const p = await openLevel('writing', { answered: 2 });
  await pasteReport(p, 'A2+');
  await pasteReport(p, 'B1+');
  await expectText(p, 'Puan 3 / 3');
  await expectText(p, 'İki puan birbirinden uzak: A2+ ve B1+. Bir kez daha puanlatın, ortadaki alınır.');
  await pasteReport(p, 'B1');
  await expectText(p, 'Yazma seviyeniz yaklaşık B1.');
  assert.equal((await levels(p))[0].detail.reports.length, 3);
});

test('one report cannot count twice', async () => {
  const p = await openLevel('writing', { answered: 2 });
  const { report } = await pasteReport(p, 'B2');
  await expectText(p, 'Puan 2 / 2');
  await pasteReport(p, 'B2', { report });
  await expectText(p, 'Bu rapor, bu cihazda son kopyaladığınız isteme ait değil.');
  assert.deepEqual(await levels(p), []);
});

test('scoring can wait, the first score is kept', async () => {
  const p = await openLevel('writing', { answered: 2 });
  await p.getByLabel('Kullandığınız model').fill('Gemini 4 Pro ');
  await pasteReport(p, 'B1');
  await expectText(p, 'Puan 2 / 2');
  await p.reload();
  await expectText(p, 'Puan 2 / 2');
  assert.equal(await p.getByLabel('Kullandığınız model').inputValue(), 'Gemini 4 Pro ');
  await p.evaluate(() => { location.hash = '#/sinav'; });
  await expectText(p, 'Cevaplarınız hazır, puanlanmayı bekliyor.');
  await button(p, 'Yazma').click();
  await pasteReport(p, 'B1');
  await expectText(p, 'Yazma seviyeniz yaklaşık B1.');
  assert.equal((await levels(p))[0].model, 'Gemini 4 Pro');
});

test('when the time is over the text stays as it is', async () => {
  const p = await openLevel('writing');
  await button(p, 'Başla').click();
  await page(p).fill('Dear Emma');
  await p.clock.fastForward('09:00');
  await expectText(p, 'Süre doldu.');
  assert.equal(await page(p).isEditable(), false);
  assert.equal(await button(p, 'Süreyi yeniden başlat').count(), 0);
  await p.reload();
  await expectText(p, 'Süre doldu.');
  assert.equal(await page(p).isEditable(), false);
  await button(p, 'Sonraki yazı').click();
  await expectText(p, 'Yazı 2 / 2');
  assert.ok(await page(p).isEditable());
  assert.deepEqual((await metaOf(p, 'level-writing')).answers, [{ id: 'w1', text: 'Dear Emma' }]);
});

test('time that ran out on an empty page can start again', async () => {
  const p = await openLevel('writing');
  await button(p, 'Başla').click();
  await expectText(p, 'Yazı 1 / 2');
  await p.clock.fastForward('09:00');
  await button(p, 'Sonraki yazı').click();
  await expectText(p, 'Boş metin puanlanamaz. Süreyi yeniden başlatın.');
  await button(p, 'Süreyi yeniden başlat').click();
  await timer(p, /^(9:00|8:5\d)$/);
  assert.ok(await page(p).isEditable());
  await expectNoText(p, 'Süre doldu.');
});

test('an empty page is not handed in', async () => {
  const p = await openLevel('writing');
  await button(p, 'Başla').click();
  await page(p).fill('   ');
  await button(p, 'Sonraki yazı').click();
  await expectText(p, 'Önce metninizi yazın.');
  await expectText(p, 'Yazı 1 / 2');
  await page(p).fill('Hi');
  await expectNoText(p, 'Önce metninizi yazın.');
});

test('old texts can be scored again by another model', async () => {
  const p = await openApp({ at: '2027-02-01T10:00', events: FULL, route: 'sinav/yazma' });
  await button(p, 'Yeniden puanlat').click();
  await expectText(p, 'Puan 1 / 2');
  await p.getByLabel('Kullandığınız model').fill('Claude Opus 6');
  const { prompt } = await pasteReport(p, 'B2');
  assert.ok(prompt.includes('Hi Emma.') && prompt.includes('Write an email to your friend Emma.'));
  await pasteReport(p, 'B2');
  await expectText(p, 'Yazma seviyeniz yaklaşık B2.');
  const [, again] = (await levels(p)).filter((d) => d.part === 'writing');
  assert.deepEqual([again.set, again.model, again.level, again.detail.answers], ['full', 'Claude Opus 6', 'B2', [{ id: 'w1', text: 'Hi Emma.' }]]);
  await button(p, 'Bölümlere dön').click();
  await expectText(p, 'Sıradaki kısa sınav: 3 Mart.');
});

test('scoring again can be left, the old level stays', async () => {
  const p = await openApp({ at: '2027-02-01T10:00', events: FULL, route: 'sinav/yazma' });
  await button(p, 'Yeniden puanlat').click();
  await button(p, 'Vazgeç').click();
  await expectText(p, 'Yazma seviyeniz yaklaşık B1.');
  assert.equal((await levels(p)).filter((d) => d.part === 'writing').length, 1);
});

test('the result can be read on the phone, with criteria, advice and texts', async () => {
  const detail = { answers: [{ id: 'w1', text: 'Hi Emma.' }], reports: [
    { level: 'B1', criteria: { task: 'B2', range: 'B1', accuracy: 'A2+', coherence: 'B1' }, focus: ['Zamanlara dikkat edin.'] },
    { level: 'B1', criteria: criteria('B1'), focus: ['Zamanlara dikkat edin.'] }] };
  const result = done('writing', 'B1', detail);
  Object.assign(result.data, { model: 'Claude Opus 5.6', rubric: 'r1' });
  const p = await openApp({ device: 'phone', at: '2027-01-10T10:00', events: [...STARTED, result], route: 'sinav/yazma' });
  await expectText(p, 'Zamanlara dikkat edin.');
  const cells = await p.getByRole('row').filter({ hasText: 'Doğruluk' }).getByRole('cell').allTextContents();
  assert.deepEqual(cells, ['A2+', 'B1']);
  await expectNoText(p, 'Diğer öneriler');
  await expectText(p, 'Puanlayan: Claude Opus 5.6');
  await p.getByText('Write an email to your friend Emma.').click();
  await p.getByText('Hi Emma.').waitFor();
  await p.getByText('Say why you cannot come.').waitFor();
});

test('the advice of one rating stands open, what the others add is folded', async () => {
  const report = (...focus) => ({ level: 'B1', criteria: criteria('B1'), focus });
  const reports = [report(), report('Zamanlara dikkat edin.', 'Paragraf açın.'), report('Paragraf açın.', 'Geçmiş zamanı çalışın.')];
  const p = await openApp({ at: '2027-01-10T10:00', events: [...STARTED, done('writing', 'B1', { ...rated('B1'), reports })], route: 'sinav/yazma' });
  await expectText(p, 'Zamanlara dikkat edin.');
  await expectText(p, 'Paragraf açın.');
  await expectNoText(p, 'Geçmiş zamanı çalışın.');
  await p.getByText('Diğer öneriler').click();
  await expectText(p, 'Geçmiş zamanı çalışın.');
  assert.equal(await p.getByText('Paragraf açın.').count(), 1, 'aynı cümle iki kez yazılmaz');
});

test('results of two tests lead to each other', async () => {
  const events = [...FULL, done('writing', 'B2', rated('B2'), 'short1', '2027-03-08')];
  const p = await openApp({ at: '2027-03-10T10:00', events, route: 'sinav/yazma' });
  await expectText(p, 'Yazma seviyeniz yaklaşık B2.');
  assert.equal(await p.getByRole('link', { name: /sınavı:/ }).count(), 1, 'açık olan sınav kendine gitmez');
  await p.getByRole('link', { name: '6 Ocak sınavı: B1' }).click();
  await expectText(p, 'Yazma seviyeniz yaklaşık B1.');
  await p.getByRole('link', { name: '8 Mart sınavı: B2' }).waitFor();
});
