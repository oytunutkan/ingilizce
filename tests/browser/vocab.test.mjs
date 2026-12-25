import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openApp, button, expectText, eventsOf, settled, turn } from './_app.mjs';

const FULL = JSON.parse(await readFile('content/level/vocab-full.json', 'utf8'));
const NEW = { device: 'pc', at: '2027-01-04T10:00', events: [] };
const at = (p, n) => p.getByText(`Soru ${n} / 48`).waitFor();

/** `from`-`to` arası soruları cevaplar. `pick(soru)` seçeneğin yeridir, null ise "Bilmiyorum". */
async function answerVocab(p, from, to, pick = () => null) {
  for (let n = from; n <= to; n++) {
    await at(p, n);
    const question = FULL[n - 1];
    const place = pick(question);
    await button(p, place === null ? 'Bilmiyorum' : question.options[place]).click();
    await p.clock.fastForward(200);
  }
}
const right = ({ answer }) => answer;
const wrong = ({ answer }) => (answer + 1) % 4;

test('the vocabulary test survives a reload, ends on time and starts the plan', async () => {
  const p = await openApp(NEW);
  await button(p, 'Önce kelime sınavı').click();
  await answerVocab(p, 1, 20);
  await at(p, 21);
  await p.reload();
  await at(p, 21);
  await p.clock.fastForward('08:00');
  await expectText(p, 'Bu bir tahmindir, resmî belge yerine geçmez.');
  await expectText(p, 'Kartlar en sık kullanılan ikinci 1.000 kelimeyle başlar.'); // ilk 1.000'in kartı yok
  const [level] = await eventsOf(p, 'level');
  assert.deepEqual([level.data.set, level.data.part, level.data.level, level.data.detail.estimate], ['full', 'vocab', 'A2', 0]);
  assert.deepEqual((await eventsOf(p, 'start')).map((e) => e.data), [{ day: '2027-01-04' }]);
  assert.equal(await p.evaluate(() => window.app.store.meta('vocab-test')), null);
  await button(p, 'Bugün').click();
  await button(p, 'Kartlar').waitFor();
  assert.deepEqual(p.errors, []);
});

test('the answers decide the level and where the cards begin', async () => {
  const p = await openApp({ ...NEW, route: 'sinav/kelime' });
  const slips = new Set(FULL.filter((q) => q.band === 'N2').slice(0, 1));
  await answerVocab(p, 1, 48, (q) => (q.band === 'N1' ? right(q) : q.band === 'N2' ? (slips.has(q) ? wrong(q) : right(q)) : null));
  await expectText(p, 'Yaklaşık 1.900 kelime biliyorsunuz.');
  const [{ data }] = await eventsOf(p, 'level');
  assert.deepEqual([data.level, data.detail.estimate, data.detail.start, data.detail.mixNawl], ['B1', 1889, 'N3', true]);
  assert.deepEqual(Object.values(data.detail.bands).map((b) => b.toFixed(2)), ['1.00', '0.89', '0.00', '0.00']);
});

test('closing the test stops its clock and today offers to go on', async () => {
  const p = await openApp({ ...NEW, device: 'phone' });
  await button(p, 'Önce kelime sınavı').click();
  await answerVocab(p, 1, 5);
  await at(p, 6);
  await p.clock.fastForward('01:00');
  assert.ok(await p.evaluate(() => window.woken) >= 1); // iPhone sesi ancak dokunuşun içinde başlar, sonrası serbesttir
  await button(p, 'Kapat').click();
  await expectText(p, '5 soru cevaplandı, 7 dakika kaldı.');
  await p.clock.fastForward('30:00');
  await button(p, 'Önce kelime sınavı').click();
  await at(p, 6);
  await p.getByRole('timer').getByText(/^6:5\d$/).waitFor();
});

test('the clock also stops while the app is in the background', async () => {
  const p = await openApp({ ...NEW, route: 'sinav/kelime' });
  await at(p, 1);
  await turn(p, 'hidden');
  await p.clock.fastForward('20:00');
  await turn(p, 'visible');
  await p.getByRole('timer').getByText(/^7:5\d$/).waitFor();
  await at(p, 1);
});

test('a second tap in a hurry does not answer the next word', async () => {
  const p = await openApp({ ...NEW, route: 'sinav/kelime' });
  await at(p, 1);
  await p.clock.pauseAt(new Date('2027-01-04T10:05:00+03:00'));
  const { x, y } = await p.getByRole('button', { name: FULL[0].options[2], exact: true }).boundingBox();
  await p.mouse.click(x + 20, y + 20);
  await p.clock.runFor(120);
  await p.mouse.click(x + 20, y + 20);
  await p.clock.runFor(1000);
  await settled(p);
  await at(p, 2);
});

test('the time may run out right after an answer', async () => {
  const p = await openApp({ ...NEW, route: 'sinav/kelime' });
  await at(p, 1);
  await p.clock.pauseAt(new Date('2027-01-04T10:07:59+03:00'));
  await button(p, FULL[0].options[FULL[0].answer]).click();
  await p.clock.runFor(5000);
  await expectText(p, 'Bu bir tahmindir');
  await settled(p);
  await expectText(p, 'Bu bir tahmindir');
  assert.equal((await eventsOf(p, 'level'))[0].data.detail.bands.N1.toFixed(3), '0.083');
});

test('the keys 1 to 5 answer on the computer', async () => {
  const p = await openApp({ ...NEW, route: 'sinav/kelime' });
  for (const [n, key] of [[1, String(FULL[0].answer + 1)], [2, '5'], [3, String(FULL[2].answer + 1)]]) {
    await at(p, n);
    await p.keyboard.press(key);
    await settled(p);
  }
  await at(p, 4);
  await p.clock.fastForward('08:00');
  await expectText(p, 'Bu bir tahmindir');
  const { bands } = (await eventsOf(p, 'level'))[0].data.detail;
  assert.deepEqual([bands.N1, bands.N2, bands.N3].map((b) => b.toFixed(3)), ['0.083', '0.000', '0.083']);
});

test('a finished test shows its result instead of starting again', async () => {
  const p = await openApp({ ...NEW, route: 'sinav/kelime' });
  await at(p, 1);
  await p.clock.fastForward('08:00');
  await expectText(p, 'Bu bir tahmindir');
  await p.reload();
  await expectText(p, 'Bu bir tahmindir');
  assert.equal((await eventsOf(p, 'level')).length, 1);
  assert.equal((await eventsOf(p, 'start')).length, 1);
});

test('a test closed right after its last answer still ends', async () => {
  const kept = { set: 'full', answers: FULL.map(({ band }) => ({ band, result: band === 'N1' ? 'right' : 'unknown' })), left: 60_000 };
  const p = await openApp({ ...NEW, route: 'sinav/kelime', meta: { 'vocab-test': kept } });
  await expectText(p, 'Yaklaşık 1.000 kelime biliyorsunuz.');
  assert.equal((await eventsOf(p, 'level'))[0].data.detail.bands.N1, 1);
  assert.equal(await p.evaluate(() => window.app.store.meta('vocab-test')), null);
  await button(p, 'Bugün').click();
  await button(p, 'Kartlar').waitFor();
});
