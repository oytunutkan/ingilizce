import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from '../_helpers.mjs';
import { openApp, button, link, expectText, expectNoText, eventsOf, answerAll, linesOf, settled, tapTwice, STARTED, DUE, PILE } from './_app.mjs';

const phone = (more = {}) => openApp({ device: 'phone', at: '2027-01-05T10:00', events: STARTED, ...more });
const tasks = async (p) => (await eventsOf(p, 'task')).map((e) => e.data);

test('a new word is introduced, asked again, and Kartlar is marked done', async () => {
  const p = await phone();
  await button(p, 'Kartlar').click();
  await expectText(p, 'terk etmek');
  await button(p, 'Zaten biliyorum').waitFor();
  await answerAll(p);
  const [t] = await tasks(p);
  assert.deepEqual([t.occ, t.kind], ['cards@2027-01-05', 'full']);
  assert.equal((await eventsOf(p, 'card')).length, 10, 'ikinci sorular kaydedilmez');
  await button(p, 'Bugün').click();
  const done = p.locator('[data-task=cards][lang=en]');
  await done.getByText('Done').waitFor();
  assert.match(await done.getAttribute('class'), /turn/, 'yeni biten iş dönerek gelir');
  await link(p, 'Çalış').click();
  await link(p, 'Bugün').click();
  await done.waitFor();
  assert.doesNotMatch(await done.getAttribute('class'), /turn/, 'yalnızca bir kez');
  assert.deepEqual(p.errors, []);
});

test('the answer stays hidden until it is asked for, then the word is read aloud', async () => {
  const p = await phone({ events: [...STARTED, ...DUE('abandon')] });
  await button(p, 'Kartlar').click();
  await p.getByRole('heading', { name: 'abandon' }).waitFor();
  assert.equal(await p.getByText('terk etmek').count(), 0);
  await button(p, 'Göster').click();
  await expectText(p, 'terk etmek');
  await expectText(p, 'They had to abandon the plan.');
  assert.deepEqual(await p.evaluate(() => window.spoken), ['abandon']);
  await button(p, 'Bilemedim').click();
  await settled(p);
  assert.deepEqual((await eventsOf(p, 'card')).at(-1).data, { w: 'abandon', ok: false });
});

test('a hurried second tap neither grades an unseen answer nor opens the next card', async () => {
  const p = await phone({ events: [...STARTED, ...DUE('abandon'), ...DUE('blame')] });
  await button(p, 'Kartlar').click();
  await tapTwice(p, 'Göster');
  assert.equal((await eventsOf(p, 'card')).length, 2, 'yalnızca kartların kendi geçmişi');
  await tapTwice(p, 'Bildim');
  assert.equal((await eventsOf(p, 'card')).length, 3);
  assert.equal(await button(p, 'Göster').isVisible(), true, 'sıradaki kart kapalı');

  const pc = await openApp({ at: '2027-01-05T10:00', events: [...STARTED, ...DUE('abandon')] });
  await button(pc, 'Kartlar').click();
  await button(pc, 'Göster').waitFor();
  await settled(pc);
  for (let i = 0; i < 2; i++) await pc.keyboard.press(' '); // ikinci basış odaktaki "Bildim"e düşer
  await settled(pc);
  assert.equal((await eventsOf(pc, 'card')).length, 1);
});

test('from Turkish to English the example keeps a gap for the word', async () => {
  const known = ['2027-01-05', '2027-01-08'].map((day) => ({ ...DUE('abandon', '2027-01-06')[0], id: `x-${day}`, ts: Date.parse(`${day}T09:00Z`), data: { w: 'abandon', ok: true } }));
  const p = await phone({ at: '2027-01-15T10:00', events: [...STARTED, ...DUE('abandon', '2027-01-05'), ...known] });
  await button(p, 'Kartlar').click();
  await p.getByRole('heading', { name: 'terk etmek' }).waitFor();
  await expectText(p, /They had to a…+ the plan\./);
  assert.equal(await p.getByText('abandon').count(), 0);
  await button(p, 'Göster').click();
  await p.getByRole('heading', { name: 'abandon' }).waitFor();
});

test('the answer buttons are on the screen as soon as a card opens, whatever its length', async () => {
  const long = 'My grandmother had to abandon the old house by the river after the second flood, and nobody in the village was surprised by her decision, because the water had already reached the kitchen twice that winter and the garden, where she grew tomatoes, beans and roses for almost forty years, had completely disappeared under the mud.';
  for (const viewport of [{ width: 375, height: 667 }, { width: 414, height: 814 }]) {
    const p = await phone({ viewport, events: [...STARTED, ...DUE('abandon'), ev('card_fix', { w: 'abandon', ex: long }, '2027-01-04')] });
    await button(p, 'Kartlar').click();
    await button(p, 'Göster').click();
    await expectText(p, long);
    for (const name of ['Bilemedim', 'Bildim']) {
      const bottom = await button(p, name).evaluate((el) => el.getBoundingClientRect().bottom);
      assert.ok(bottom <= viewport.height, `${viewport.width}: ${name} ${Math.round(bottom - viewport.height)} piksel aşağıda`);
    }
  }
});

test('"Bu kart yanlış" saves a correction or hides the card', async () => {
  const p = await phone({ events: [...STARTED, ...DUE('abandon')] });
  await button(p, 'Kartlar').click();
  await button(p, 'Göster').click();
  await button(p, 'Bu kart yanlış').click();
  await p.getByLabel('Türkçesi').fill('vazgeçmek');
  await button(p, 'Düzelt').click();
  await expectText(p, 'vazgeçmek');
  assert.deepEqual((await eventsOf(p, 'card_fix'))[0].data, { w: 'abandon', tr: 'vazgeçmek' }, 'yalnızca değişen yazılır');
  await button(p, 'Bu kart yanlış').click();
  await button(p, 'Kartı gizle').click();
  await p.getByRole('heading', { name: 'blame' }).waitFor();
  assert.deepEqual((await eventsOf(p, 'card_fix')).at(-1).data, { w: 'abandon', hide: true });
});

test('a card whose word has left the lists does not stop the session', async () => {
  const p = await phone({ events: [...STARTED, ...DUE('eskikelime'), ...DUE('abandon')] });
  await expectText(p, '1 tekrar, 10 yeni kelime, 5 dakika');
  await button(p, 'Kartlar').click();
  await expectText(p, '11 kart kaldı');
  await p.getByRole('heading', { name: 'abandon' }).waitFor();
});

test('an own word without an example can be learned in both directions', async () => {
  const added = ev('word_add', { w: 'gist', tr: 'ana fikir', ex: '' }, '2027-01-04');
  const known = ['2027-01-05', '2027-01-08'].map((day) => ev('card', { w: 'gist', ok: true }, day));
  const fresh = await phone({ events: [...STARTED, added] });
  await button(fresh, 'Kartlar').click();
  await fresh.getByRole('heading', { name: 'gist' }).waitFor();
  await expectText(fresh, 'ana fikir');
  const later = await phone({ at: '2027-01-15T10:00', events: [...STARTED, added, ...DUE('gist', '2027-01-05'), ...known] });
  await button(later, 'Kartlar').click();
  await later.getByRole('heading', { name: 'ana fikir' }).waitFor();
  await button(later, 'Göster').click();
  await later.getByRole('heading', { name: 'gist' }).waitFor();
  assert.deepEqual([...fresh.errors, ...later.errors], []);
});

test('an ending is not cut off from its hyphen', async () => {
  const p = await phone({ events: [...STARTED, ev('word_add', { w: 'rely on', tr: '-e güvenmek', ex: 'I rely on you.' }, '2027-01-04')] });
  await button(p, 'Kartlar').click();
  await expectText(p, 'güvenmek');
  assert.deepEqual(await linesOf(p.locator('.meaning')), ['-e', 'güvenmek']);
});

test('a listed word added by hand keeps its kind, partner and example', async () => {
  const p = await phone({ events: [...STARTED, ev('word_add', { w: 'crew', tr: 'tayfa', ex: '' }, '2027-01-04')] });
  await button(p, 'Kartlar').click();
  await p.getByRole('heading', { name: 'crew' }).waitFor();
  for (const text of ['tayfa', 'noun', 'The crew saved everyone on board.', 'a film crew']) await expectText(p, text);
});

test('a word that is already known is replaced by the next one', async () => {
  const p = await phone();
  await button(p, 'Kartlar').click();
  await button(p, 'Zaten biliyorum').click();
  await p.getByRole('heading', { name: 'blame' }).waitFor();
  await answerAll(p);
  assert.deepEqual((await eventsOf(p, 'card')).map((e) => e.data.w).slice(-1), ['keen']);
  assert.equal((await eventsOf(p, 'card')).length, 10);
});

test('after 20:00 five cards are enough', async () => {
  const p = await phone({ at: '2027-01-05T20:05' });
  await expectText(p, 'Kısa sürüm yeter: 5 kart');
  await button(p, 'Kartlar').click();
  await answerAll(p, { most: 12 }); // dört yeni kelime ve onların soruları
  await settled(p);
  assert.equal(await button(p, 'Kısa sürümü bitir').count(), 0);
  await answerAll(p, { most: 1 });
  await button(p, 'Kısa sürümü bitir').click();
  await p.locator('[data-task=cards][lang=en]').getByText('Done, short version.').waitFor();
  const [t] = await tasks(p);
  assert.deepEqual([t.occ, t.kind], ['cards@2027-01-05', 'short']);
});

test('ten active minutes complete the task, the rest is extra', async () => {
  const p = await phone();
  await button(p, 'Kartlar').click();
  await answerAll(p, { wait: 30_000 });
  const [t] = await tasks(p);
  assert.deepEqual([t.kind, Math.floor(t.minutes)], ['full', 10]);
  await p.getByRole('heading', { name: 'Done.' }).waitFor();
  await expectText(p, 'Bugünlük yeter, kalan kartlar bekleyebilir.');
  await button(p, 'Kartlara devam et').click();
  await answerAll(p, { most: 1, wait: 30_000 });
  await button(p, 'Kapat').click();
  await p.locator('[data-task=cards][lang=en]').waitFor();
  const extra = (await tasks(p))[1];
  assert.deepEqual([extra.occ, extra.kind], [null, 'extra']);
});

test('a big pile shows the minutes left, and the last one lasts until the answer', async () => {
  const p = await phone({ events: [...STARTED, ...PILE(200)] });
  await button(p, 'Kartlar').click();
  await expectText(p, '10 dakika kaldı');
  await answerAll(p, { most: 6, wait: 55_000 });
  await expectText(p, '5 dakika kaldı');
  await answerAll(p, { most: 5, wait: 55_000 }); // on dakika "Göster" dokunuşunda doldu
  await expectText(p, '1 dakika kaldı');
  await answerAll(p, { most: 1 });
  await expectText(p, 'Bugünlük yeter');
  await expectNoText(p, /19\d/);
});

test('minutes of an unfinished session are kept', async () => {
  const p = await phone();
  await button(p, 'Kartlar').click();
  await answerAll(p, { most: 4, wait: 30_000 });
  await button(p, 'Kapat').click();
  await expectText(p, 'Kartlar');
  assert.deepEqual(await tasks(p), []);
  await p.reload();
  await button(p, 'Kartlar').click();
  await answerAll(p);
  assert.equal(Math.floor((await tasks(p))[0].minutes), 2);
});

test('a session that passes midnight counts for the day it began', async () => {
  const p = await phone({ at: '2027-01-05T23:55' });
  await button(p, 'Kartlar').click();
  await p.clock.fastForward('10:00');
  await answerAll(p);
  assert.equal((await tasks(p))[0].occ, 'cards@2027-01-05');
});

test('more words can be asked for once the day is done', async () => {
  const p = await phone();
  await button(p, 'Kartlar').click();
  await answerAll(p);
  await button(p, 'Biraz daha (10 kelime)').click();
  await p.getByRole('heading', { name: 'keen' }).waitFor();
  await answerAll(p);
  assert.deepEqual((await tasks(p)).map((t) => t.kind), ['full', 'extra']);
});

test('the keyboard is enough on the computer', async () => {
  const p = await openApp({ device: 'pc', at: '2027-01-05T10:00', events: [...STARTED, ...DUE('abandon'), ...DUE('blame')] });
  await button(p, 'Kartlar').click();
  await p.getByRole('heading', { name: 'abandon' }).waitFor();
  await p.keyboard.press('Space');
  await expectText(p, 'terk etmek');
  await settled(p);
  await p.keyboard.press('2');
  await p.getByRole('heading', { name: 'blame' }).waitFor();
  assert.deepEqual((await eventsOf(p, 'card')).at(-1).data, { w: 'abandon', ok: true });
});

test('leaving goes back to where the session was opened', async () => {
  const p = await phone();
  await link(p, 'Çalış').click();
  await button(p, 'Kartlar').click();
  await button(p, 'Kapat').click();
  await p.getByRole('heading', { name: 'Çalış', level: 1 }).waitFor();
  await expectNoText(p, 'terk etmek');
});
