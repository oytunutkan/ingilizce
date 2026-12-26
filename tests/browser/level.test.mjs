import { test } from 'node:test';
import { arrive, openApp, button, expectText, expectNoText, STARTED } from './_app.mjs';
import assert from 'node:assert/strict';
import { done, FULL, read } from './_level.mjs';

const open = (route, more = {}) => openApp({ at: '2027-01-05T10:00', events: STARTED, route, ...more });

test('a finished section shows its result, on both devices', async () => {
  for (const device of ['pc', 'phone']) {
    const p = await open('sinav/okuma', { device, events: [...STARTED, done('reading', 'B2', read('B2', 'r2', 'r4'))] });
    await expectText(p, 'Okuma seviyeniz yaklaşık B2.');
    await button(p, 'Bölümlere dön').click();
    await p.getByRole('heading', { name: 'Seviye sınavı', level: 1 }).waitFor();
  }
});

const row = (p, name) => p.getByRole('listitem').filter({ hasText: name });
/** Elle seçilmiş seviyeler. */
const byHand = (levels) => [...STARTED.slice(1), ...Object.entries(levels).map(([part, level]) => ({ ...done(part, level, {}), type: 'level_manual', data: { part, level } }))];

test('the sections wait side by side with what is left to do', async () => {
  const kept = { set: 'full', done: [], id: 'r2', answers: [0, null, null, null, null], left: 400_000 };
  const p = await open('sinav', { meta: { 'level-reading': kept } });
  await p.getByRole('heading', { name: 'Seviye sınavı', level: 1 }).waitFor();
  await expectText(p, '5 bölümden 1 bitti');
  await row(p, 'Kelime').getByText('B1', { exact: true }).waitFor();
  await expectText(p, '15 dakika');
  await expectText(p, 'Yarım kaldı, 7 dakikanız var.');
  await button(p, 'Okuma').click();
  await expectText(p, 'Metin 1 / 3');
  await button(p, 'Kapat').click();
  await p.getByRole('heading', { name: 'Seviye sınavı', level: 1 }).waitFor(); // açıldığı ekrana döner
  await button(p, 'Yazma').click();
  await expectText(p, '2 texts, 27 minutes.');
});

test('a half done vocabulary test shows the minutes that are left', async () => {
  const p = await open('sinav', { events: [] });
  await button(p, 'Kelime').click();
  await p.locator('.options button').first().click();
  await expectText(p, 'Soru 2 / 48');
  await button(p, 'Kapat').click();
  const section = p.locator('section', { has: button(p, 'Kelime') });
  await section.getByText('Yarım kaldı, 8 dakikanız var.').waitFor();
  await section.getByText('Devam et').waitFor();
});

test('writing and speaking wait for the computer', async () => {
  const p = await open('sinav', { device: 'phone' });
  await expectText(p, '27 dakika. Bilgisayarda yapılır.');
  assert.equal(await button(p, 'Yazma').count(), 0);
  assert.equal(await button(p, 'Konuşma').count(), 0);
  await button(p, 'Dinleme').waitFor();
});

test('when everything is done the levels stand together', async () => {
  const p = await open('sinav', { at: '2027-01-10T10:00', events: FULL });
  for (const [name, level] of [['Kelime', 'B1'], ['Okuma', 'B2+'], ['Dinleme', 'A2+'], ['Yazma', 'B1'], ['Konuşma', 'B1']]) await row(p, name).getByText(level, { exact: true }).waitFor();
  await expectText(p, 'İYS 65\'in yaklaşık karşılığı');
  await expectText(p, 'En zayıf beceriniz dinleme.');
  await expectText(p, 'Haftada 30 dakika dinlemeye eklendi; okumadan ve kelimeden alındı.');
  await expectText(p, 'Bu bir tahmindir, resmî belge yerine geçmez.');
  await expectText(p, 'Sıradaki kısa sınav: 3 Mart.');
  await row(p, 'Okuma').getByRole('link').click();
  await expectText(p, 'Okuma seviyeniz yaklaşık B2+.');
});

test('skills at the same low level are named together', async () => {
  const two = await open('sinav', { events: byHand({ vocab: 'B2', reading: 'B2', listening: 'B1', writing: 'B1+', speaking: 'B1' }) });
  await expectText(two, 'En zayıf becerileriniz dinleme ve konuşma.');
  const three = await open('sinav', { events: byHand({ vocab: 'B2', reading: 'B1', listening: 'B1', writing: 'B1+', speaking: 'B1' }) });
  await expectText(three, 'En zayıf becerileriniz okuma, dinleme ve konuşma.');
  const all = await open('sinav', { events: byHand({ vocab: 'B1', reading: 'B1', listening: 'B1', writing: 'B1', speaking: 'B1' }) });
  await expectText(all, 'Bütün becerileriniz aynı düzeyde.');
  await expectNoText(all, 'eklendi');
});

test('the added time names the skill that gets it and those that give', async () => {
  const said = [
    [{ vocab: 'B2', reading: 'B2', listening: 'B1', writing: 'B1+', speaking: 'A2' }, 'Haftada 30 dakika konuşmaya eklendi; kelimeden ve okumadan alındı.'],
    [{ vocab: 'B1', reading: 'B1', listening: 'B1', writing: 'A2', speaking: 'B1' }, 'Haftada 30 dakika yazmaya eklendi; kelimeden ve okumadan alındı.'],
    [{ vocab: 'B1', reading: 'A2', listening: 'B1', writing: 'B2', speaking: 'B1' }, 'Haftada 30 dakika okumaya eklendi; yazmadan ve kelimeden alındı.'],
    [{ vocab: 'A2', reading: 'B1', listening: 'B1', writing: 'A2', speaking: 'B1' }, 'Haftada 15 dakika yazmaya eklendi; okumadan alındı.'],
    [{ vocab: 'A2', reading: 'B1', listening: 'B1', writing: 'B1', speaking: 'B1' }, 'Haftada 30 dakika kelimeye eklendi; okumadan ve yazmadan alındı.'],
  ];
  await Promise.all(said.map(async ([levels, text]) => expectText(await open('sinav', { events: byHand(levels) }), text)));
});

test('a bar reaches the line exactly at B2 and the end at C1', async () => {
  const p = await open('sinav', { events: byHand({ vocab: 'B2', reading: 'C1', listening: 'A2', writing: 'B1', speaking: 'B1' }) });
  const parts = (name) => row(p, name).locator('.meter').evaluate((el) => [getComputedStyle(el, '::before').width, getComputedStyle(el, '::after').left].map((x) => parseFloat(x) / el.getBoundingClientRect().width));
  const [bar, line] = await parts('Kelime');
  assert.ok(Math.abs(bar - line) < 0.005, `${bar} ${line}`);
  assert.ok(Math.abs((await parts('Okuma'))[0] - 1) < 0.005);
  assert.ok((await parts('Dinleme'))[0] > 0.1, 'en düşük seviyenin de çubuğu görünür');
});

test('a section finished on the other device leaves the list at once', async () => {
  const p = await open('sinav');
  await button(p, 'Okuma').waitFor();
  await arrive(p, done('reading', 'B2', read('B2', 'r2')));
  await row(p, 'Okuma').getByText('B2', { exact: true }).waitFor();
  assert.equal(await button(p, 'Okuma').count(), 0);
  await expectText(p, '5 bölümden 2 bitti');
});

test('today carries the test until its five sections are done', async () => {
  const p = await open('', { device: 'phone' });
  const block = p.locator('.block').filter({ hasText: 'Seviye sınavı' });
  await expectText(p, '5 bölümden 1 bitti.');
  await block.getByText('Devam et').waitFor();
  await block.getByRole('button').click();
  await p.getByRole('heading', { name: 'Seviye sınavı', level: 1 }).waitFor();
  const later = await open('', { at: '2027-01-10T10:00', events: FULL });
  await button(later, 'Kartlar').waitFor();
  await expectNoText(later, 'Seviye sınavı');
});

test('eight weeks later the short test is offered', async () => {
  const p = await open('', { at: '2027-03-03T10:00', events: FULL });
  await button(p, 'Kısa seviye sınavı').waitFor();
  await expectText(p, 'Yaklaşık 50 dakika, 5 bölümden 0 bitti.');
  await p.locator('.block').filter({ hasText: 'Kısa seviye sınavı' }).getByText('Başla').waitFor();
  await button(p, 'Kısa seviye sınavı').click();
  await expectText(p, '5 dakika');
  await expectText(p, '15 dakika'); // konuşma: beş soru, düzeltmeler ve puanlatma on dakikaya sığmaz
  await row(p, 'Okuma').getByText('B2+', { exact: true }).waitFor(); // eski seviyeler yanında durur
  await button(p, 'Okuma').click();
  await expectText(p, '2 texts, 10 minutes.');
});

test('when only computer sections are left the phone says so', async () => {
  const p = await open('', { device: 'phone', events: [...STARTED, done('reading', 'B1', read('B1', 'r2')), done('listening', 'B1', read('B1', 'k2'))] });
  await expectText(p, '5 bölümden 3 bitti. Kalanı bilgisayarda yapılır.');
  assert.equal(await button(p, 'Seviye sınavı').count(), 0, 'telefonda yapılacak bölüm yok');
});

test('no heading is wider than its half, whatever the window', async () => {
  for (const viewport of [{ width: 375, height: 667 }, { width: 900, height: 700 }, { width: 1280, height: 800 }, { width: 1920, height: 1080 }]) {
    for (const route of ['okuma', 'dinleme', 'yazma', 'konusma']) {
      const p = await open(`sinav/${route}`, { viewport });
      await button(p, 'Başla').waitFor();
      const over = () => p.locator('.half h1').evaluate((el) => el.scrollWidth - el.clientWidth);
      assert.ok(await over() <= 0, `${route} ${viewport.width}: ${await over()} piksel taşıyor`);
      if (route !== 'konusma') continue;
      await button(p, 'Başla').click();
      await expectText(p, 'Question 1.');
      assert.ok(await over() <= 0, `soru ${viewport.width}: ${await over()} piksel taşıyor`);
    }
    const p = await open('sinav/kelime/full', { viewport });
    await expectText(p, 'About 2,200 words.');
    const over = await p.locator('.half h1').evaluate((el) => el.scrollWidth - el.clientWidth);
    assert.ok(over <= 0, `sonuç ${viewport.width}: ${over} piksel taşıyor`);
  }
});
