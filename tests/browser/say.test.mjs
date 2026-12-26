import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from '../_helpers.mjs';
import { openApp, button, expectText, eventsOf, settled, tapTwice, STARTED } from './_app.mjs';

const open = async (more = {}) => {
  const p = await openApp({ device: 'pc', at: '2027-01-05T10:00', events: STARTED, ...more });
  await button(p, 'Bunu İngilizce söyle').click();
  return p;
};
const says = async (p) => (await eventsOf(p, 'say')).map((e) => e.data);

test('the sentence answer opens after 20 seconds', async () => {
  const p = await open();
  await expectText(p, 'Onu çocukluğumdan beri tanıyorum.');
  await p.clock.fastForward(19_000);
  assert.equal(await p.getByText('I have known him since childhood.').count(), 0);
  await p.clock.fastForward(1_000);
  await expectText(p, 'I have known him since childhood.');
  await expectText(p, 'I have known him since I was a child.');
  await expectText(p, 'Süren durum: have known + since.');
  await button(p, 'Yanlış').click();
  await settled(p);
  const [first] = await says(p);
  assert.deepEqual([first.s, first.mark, first.sec], ['s1', 'wrong', 20]);
});

test('five sentences said aloud finish the task and count as speaking', async () => {
  const p = await open();
  for (let i = 0; i < 5; i++) {
    await button(p, 'Sesli söyledim').waitFor();
    await settled(p); // saat ancak yeni cümle ekrandayken ilerler
    await p.clock.fastForward(12_000);
    await button(p, 'Sesli söyledim').click();
    await button(p, i === 1 ? 'Anlam aynı' : 'Aynı').click();
  }
  await expectText(p, 'Done.');
  const [t] = (await eventsOf(p, 'task')).map((e) => e.data);
  assert.deepEqual([t.occ, t.kind, t.voice], ['say@2027-01-05', 'full', 0.8], 'Türkçeye çevrilen cümle İngilizce konuşma sayılmaz');
  assert.deepEqual((await says(p)).map((x) => x.mark), ['same', 'meaning', 'same', 'same', 'same']);
  assert.deepEqual(p.errors, []);
});

test('a hurried second tap neither marks an unseen answer nor opens the next one', async () => {
  const p = await open({ device: 'phone' });
  await tapTwice(p, 'Sesli söyledim');
  assert.deepEqual(await says(p), []);
  await tapTwice(p, 'Aynı');
  assert.equal((await says(p)).length, 1);
  assert.equal(await button(p, 'Sesli söyledim').isVisible(), true);
});

test('an answer can be typed, the clock then stops', async () => {
  const p = await open();
  await p.getByRole('textbox').fill('I know him since my childhood');
  await p.clock.fastForward(60_000);
  assert.equal(await p.getByText('I have known him since childhood.').count(), 0);
  await p.getByRole('textbox').press('Enter');
  await expectText(p, 'I know him since my childhood');
  await expectText(p, 'I have known him since childhood.');
  await button(p, 'Yanlış').click();
  await settled(p);
  assert.equal((await says(p))[0].mode, 'text');
});

test('on the phone the question gives way, so the whole answer is above the buttons', async () => {
  const p = await open({ device: 'phone', viewport: { width: 414, height: 814 } }); // iPhone 11, çentik ile alttaki çizgi çıkınca
  const height = (lang) => p.locator(`.half.${lang}`).evaluate((el) => Math.round(el.getBoundingClientRect().height));
  await expectText(p, 'Onu çocukluğumdan beri tanıyorum.');
  assert.equal(await height('tr'), await height('en'), 'yer varken iki yarı eşit');
  await p.getByRole('textbox').fill('I know him very well because we went to the same school in Ankara when we were children, and after that we worked together in the same office for almost ten years before he moved to Izmir.');
  await p.getByRole('textbox').press('Enter');
  const last = p.getByText('I have known him since I was a child.');
  await last.waitFor();
  const [end, buttons] = [await last.evaluate((el) => el.getBoundingClientRect().bottom), await button(p, 'Aynı').evaluate((el) => el.getBoundingClientRect().top)];
  assert.ok(end <= buttons, `cevabın ${Math.round(end - buttons)} pikseli düğmelerin altında`);
});

test('after 20:00 two sentences are enough, the rest waits', async () => {
  const p = await open({ at: '2027-01-05T20:30' });
  for (let i = 0; i < 2; i++) {
    await button(p, 'Sesli söyledim').waitFor();
    assert.equal(await button(p, 'Kısa sürümü bitir').count(), 0);
    await button(p, 'Sesli söyledim').click();
    await button(p, 'Aynı').click();
  }
  await button(p, 'Kısa sürümü bitir').click();
  await expectText(p, 'Done, short version.');
  assert.equal((await eventsOf(p, 'task'))[0].data.kind, 'short');
});

test('an interrupted day continues with the remaining sentences', async () => {
  const p = await open();
  for (let i = 0; i < 3; i++) {
    await button(p, 'Sesli söyledim').click();
    await button(p, 'Aynı').click();
  }
  await settled(p);
  await p.reload();
  for (let i = 0; i < 2; i++) {
    await button(p, 'Sesli söyledim').click();
    await button(p, 'Aynı').click();
  }
  await expectText(p, 'Done.');
  assert.equal((await eventsOf(p, 'task')).length, 1);
  assert.equal((await says(p)).length, 5);
});

test('a mistake is shown as it was said and answered aloud', async () => {
  const items = [{ said: 'I am agree with you.', fix: 'I agree with you.', type: 'verb', tip: 'agree zaten fiildir.' }];
  const report = ev('mistakes', { from: 'chat', items }, '2027-01-04');
  const p = await openApp({ at: '2027-01-05T10:00', route: 'calis/say', events: [...STARTED, report] });
  await expectText(p, 'Şöyle demiştiniz. Doğrusunu söyleyin.');
  await expectText(p, 'I am agree with you.');
  assert.equal(await p.getByText('I am agree with you.').getAttribute('lang'), 'en');
  await p.clock.fastForward(12_000);
  await button(p, 'Sesli söyledim').click();
  await expectText(p, 'agree zaten fiildir.');
  assert.deepEqual(await p.evaluate(() => window.spoken), ['I agree with you.']); // yanlış cümle seslendirilmez
  assert.equal(await button(p, 'Dinle').count(), 1);
  await button(p, 'Aynı').click();
  await settled(p);
  assert.deepEqual(await says(p), [{ s: `${report.id}/0`, mark: 'same', mode: 'voice', sec: 12 }]);
  for (let i = 0; i < 4; i++) {
    await button(p, 'Sesli söyledim').click();
    await button(p, 'Aynı').click();
  }
  await expectText(p, 'Done.');
  assert.equal((await eventsOf(p, 'task'))[0].data.voice, 0.2, 'doğrusunu söylemek İngilizce konuşmaktır');
  assert.deepEqual(p.errors, []);
});

test('the chosen share of computer topics decides which sentences come', async () => {
  const pool = [...'abcdefgh'].map((id, i) => ({ id, dir: 'tr-en', q: `${i < 4 ? 'Bilgisayar' : 'Günlük'} ${id}`, a: id, alts: [], note: '', level: 'B1', topic: i < 4 ? 'cs' : 'general' }));
  const share = async (value) => {
    const p = await openApp({ at: '2027-01-05T10:00', events: [...STARTED, ev('setting', { key: 'csShare', value }, '2027-01-02')] });
    await p.route('**/content/say.json', (route) => route.fulfill({ json: pool }));
    await p.evaluate(() => window.app.go('calis/say'));
    for (let i = 0; i < 4; i++) {
      await button(p, 'Sesli söyledim').click();
      await button(p, 'Aynı').click();
      await settled(p);
    }
    return (await says(p)).filter(({ s }) => 'abcd'.includes(s)).length;
  };
  assert.deepEqual(await Promise.all([share(0), share(50)]), [0, 2]);
});
