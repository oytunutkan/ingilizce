import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from '../_helpers.mjs';
import { button, eventsOf, expectNoText, expectText, openApp, report, settled, HOURS, STARTED } from './_app.mjs';

const FRIDAY = '2027-01-08T19:00';
const SUNDAY = '2027-01-10T12:00';
const TUESDAY = '2027-01-12T10:00'; // görev kaçmış, bilgisayar kilitli
const HOME = 'I usually study at home';

const openOral = (more) => openApp({ at: FRIDAY, first: '2027-01-01', weekly: ['oral'], events: STARTED, route: 'calis/oral@2027-01-10', heard: HOME, ...more });
const dataOf = async (p, type) => (await eventsOf(p, type)).map((e) => e.data);
const kept = (p) => p.evaluate(() => window.app.store.meta('oral'));
const said = (p) => p.getByLabel('Söyledikleriniz');
const next = (p) => p.getByRole('button', { name: /^(Sonraki soru|Bitir)$/ });
/** Beş sorusu da cevaplanmış oturum; ilk `typed` cevap yazılmıştır. */
const answered = (typed = 0) => ({ meta: { oral: { set: 'o1', answers: [1, 2, 3, 4, 5].map((n) => ({ id: `o1-${n}`, text: HOME, metrics: null, ...(n <= typed && { typed: true }) })) } } });
/** İstemi kopyalar, kodunu verir. */
async function copyCode(p) {
  await button(p, 'İstemi kopyala').click();
  return /"code":"(\w{4})"/.exec(await p.evaluate(() => window.copied.at(-1)))[1];
}
const answer = (p, more) => report(p, { task: 'oral', errors: [], better: { n: 2, text: 'I would rather live by the sea.' }, focus_tr: ['Nedenini de söyleyin.'], ...more });

/** Her kayıtta `seconds` saniye aralıksız konuşulmuş gibi ölçülür. */
const measured = (p, seconds) => p.evaluate((seconds) => {
  OfflineAudioContext.prototype.decodeAudioData = async () => ({ getChannelData: () => Float32Array.from({ length: (seconds + 0.3) * 16_000 }, (_, i) => 0.3 * Math.sin(i / 5)) });
}, seconds);

/** Sıradaki soruyu açar ve `time` kadar konuşur; dökümü ekranda bırakır. */
async function speak(p, time = '00:40') {
  await button(p, 'Hazırım').click();
  const talk = button(p, 'Konuşmaya başla'); // yalnızca hazırlıklı soruda
  await p.getByText('Kayıt sürüyor').or(talk).first().waitFor();
  if (await talk.isVisible()) await talk.click();
  await expectText(p, 'Kayıt sürüyor');
  await p.clock.fastForward(time);
  await p.waitForTimeout(500);
  await button(p, 'Bitirdim').click();
  await said(p).waitFor();
}
async function answerAloud(p, count = 1) {
  for (let i = 0; i < count; i += 1) {
    await speak(p);
    await next(p).click();
    await settled(p);
  }
}

test('five spoken answers get feedback and the errors become drills', async () => {
  const p = await openOral();
  await expectText(p, '5 questions, 8 minutes.');
  await expectText(p, 'Microsoft'); // sesin nereye gittiği baştan söylenir
  await measured(p, 40);
  await button(p, 'Başla').click();
  await expectText(p, 'Soru 1 / 5');
  await answerAloud(p, 5);
  await expectText(p, 'Do you like tea?'); // cevaplar sorularıyla solda durur
  await button(p, 'İstemi kopyala').click();
  const prompt = await p.evaluate(() => window.copied.at(-1));
  for (const part of ['How will schools change?', HOME, 'Measured: 40 seconds of talking, 5 words, 8 words a minute']) assert.ok(prompt.includes(part), part);
  await answer(p, { errors: [{ said: 'He go', fix: 'He goes', type: 'verb', tip_tr: '' }] });

  await expectText(p, 'Done.');
  await expectText(p, 'Nedenini de söyleyin.');
  const better = p.locator('.sections section', { hasText: 'Böyle de söylenebilir' });
  await better.getByText('Describe a time when you were late.').waitFor(); // ikinci soru
  await better.getByText('I would rather live by the sea.').waitFor();
  await button(p, 'Dinle').click();
  assert.deepEqual(await p.evaluate(() => window.spoken), ['I would rather live by the sea.']);
  await expectText(p, 'He goes');
  const last = p.locator('details', { hasText: 'How will schools change?' });
  const arrow = () => last.locator('summary').evaluate((el) => getComputedStyle(el, '::after').transform);
  const closed = await arrow();
  await p.getByText('How will schools change?').click();
  assert.notEqual(closed, 'none'); // satırın açılabildiği görünür
  assert.notEqual(await arrow(), closed);
  assert.equal(await last.locator('.body [lang=en]').first().innerText(), 'You may talk about:\n– teachers\n– buildings');
  assert.ok(await p.locator('details[open] audio').evaluate((el) => el.src.startsWith('blob:')));
  await p.locator('details[open]').getByText(HOME).waitFor();

  const [oral] = await dataOf(p, 'oral');
  assert.deepEqual([oral.set, oral.answers.map((a) => [a.id, a.text]), oral.better, oral.focus],
    ['o1', ['o1-1', 'o1-2', 'o1-3', 'o1-4', 'o1-5'].map((id) => [id, HOME]), { n: 2, text: 'I would rather live by the sea.' }, ['Nedenini de söyleyin.']]);
  const [task] = await dataOf(p, 'task');
  assert.deepEqual([task.task, task.occ, task.kind], ['oral', 'oral@2027-01-10', 'full']);
  assert.ok(Math.abs(task.voice - 3.4) < 0.3 && task.minutes >= task.voice, JSON.stringify(task));
  assert.deepEqual((await dataOf(p, 'mistakes')).map((m) => [m.from, m.items.map((x) => x.fix)]), [['oral', ['He goes']]]);
  assert.equal(await kept(p) ?? null, null);
  assert.deepEqual(p.errors, []);
});

test('typed answers do not complete a speaking task', async () => {
  const p = await openOral({ at: TUESDAY, mic: 'missing' });
  await button(p, 'Başla').click();
  await button(p, 'Hazırım').click();
  for (let i = 0; i < 5; i += 1) {
    await button(p, 'Söylediğimi yazacağım').click();
    await said(p).fill('I usually study at home.');
    await next(p).click();
    await settled(p);
  }
  await button(p, 'Rapor almadan bitir').click();
  await expectText(p, 'Saved.');
  await expectText(p, 'Görev sesli cevaplarla tamamlanır. Kilit bugünlük açıldı.');
  assert.deepEqual((await dataOf(p, 'task')).map((t) => [t.task, t.occ, t.kind, t.voice]), [['oral', null, 'extra', 0]]);
  assert.deepEqual(await dataOf(p, 'unlock'), [{ occ: 'oral@2027-01-10' }]);
});

test('three spoken answers out of five are enough', async () => {
  const p = await openOral();
  await button(p, 'Başla').click();
  await answerAloud(p, 3);
  await p.evaluate(() => { window.mic = 'missing'; });
  await button(p, 'Hazırım').click();
  for (let i = 0; i < 2; i += 1) {
    await button(p, 'Söylediğimi yazacağım').click();
    await said(p).fill('I usually study at home.');
    await next(p).click();
    await settled(p);
  }
  await button(p, 'Rapor almadan bitir').click();
  await expectText(p, 'Done.');
  assert.deepEqual((await dataOf(p, 'task')).map((t) => [t.occ, t.kind]), [['oral@2027-01-10', 'full']]);
});

test('one question is the short version, and it does not use up the set', async () => {
  const p = await openOral({ at: SUNDAY });
  await button(p, 'Kısa sürüm (1 soru)').click();
  await expectText(p, 'Soru 1 / 1');
  await speak(p);
  await expectText(p, 'Should shops close on Sundays?');
  await next(p).click();
  await expectText(p, 'Done.');
  await p.getByLabel('Kaydınız').waitFor(); // tek cevap açık durur
  const [task] = await dataOf(p, 'task');
  assert.deepEqual([task.occ, task.kind], ['oral@2027-01-10', 'short']);
  const [oral] = await dataOf(p, 'oral');
  assert.deepEqual([oral.set, oral.answers.map((a) => a.id), oral.better, oral.focus], [null, ['o1-4'], null, []]);
  await p.evaluate(() => window.app.go('calis/oral'));
  await button(p, 'Başla').click();
  await speak(p);
  await expectText(p, 'Do you like tea?');
});

test('the next session brings the next questions', async () => {
  const done = ev('oral', { set: 'o1', answers: ['o1-1', 'o1-2'].map((id) => ({ id, text: 'yes', metrics: null })), better: null, focus: [] }, '2027-01-02');
  const p = await openOral({ events: [...STARTED, done] });
  await button(p, 'Başla').click();
  await speak(p);
  await expectText(p, 'Do you like coffee?');
});

test('a session closed between two questions goes on where it was', async () => {
  const p = await openOral();
  await button(p, 'Başla').click();
  await answerAloud(p, 2);
  await speak(p);
  await said(p).fill('I like trains.');
  await p.reload();
  await expectText(p, 'Soru 3 / 5');
  assert.equal(await said(p).inputValue(), 'I like trains.', 'onaylanmamış cevap da durur');
  await next(p).click();
  await answerAloud(p, 1);
  await speak(p);
  await settled(p);
  await p.reload();
  await said(p).waitFor();
  assert.equal(await said(p).inputValue(), HOME, 'dokunulmamış döküm de durur');
  await next(p).click();
  await button(p, 'İstemi kopyala').waitFor();
  await p.reload();
  await expectText(p, 'I like trains.');
  await button(p, 'İstemi kopyala').click();
  await answer(p);
  await expectText(p, 'Raporda hata yok.');
  assert.equal((await dataOf(p, 'oral'))[0].answers[2].text, 'I like trains.');
  assert.deepEqual(await dataOf(p, 'mistakes'), []);
});

test('without a report the answers still complete the task', async () => {
  const p = await openOral();
  await button(p, 'Başla').click();
  await answerAloud(p, 5);
  await button(p, 'Rapor almadan bitir').click();
  await expectText(p, 'Done.');
  await expectNoText(p, 'Raporda hata yok.');
  assert.deepEqual((await dataOf(p, 'task')).map((t) => [t.occ, t.kind]), [['oral@2027-01-10', 'full']]);
});

test('answers that are mostly typed are extra practice', async () => {
  const p = await openOral(answered(3));
  await button(p, 'Rapor almadan bitir').waitFor();
  await p.evaluate(() => Promise.all(['oral-o1-1', 'oral-o1-5'].map((name) => window.app.store.putBlob(name, new Blob(['ses'])))));
  await button(p, 'Rapor almadan bitir').click();
  await expectText(p, 'Saved.');
  await expectText(p, 'Bu çalışma fazladan sayıldı.');
  await expectNoText(p, 'bir kez dinleyin');
  assert.equal(await p.locator('details audio').count(), 1, 'yazılan cevabın altında eski bir kayıt durmaz');
  assert.deepEqual((await dataOf(p, 'task')).map((t) => [t.occ, t.kind]), [[null, 'extra']]);
});

test('a report that was cut short is used as far as it goes', async () => {
  const p = await openOral(answered());
  await p.getByLabel('Rapor').fill(`{"v":1,"code":"${await copyCode(p)}","task":"oral","errors":[{"said":"He go","fix":"He goes","type":"verb","tip_tr":""}],"focus_tr":["Ned`);
  await button(p, 'Raporu ekle').click();
  await expectText(p, 'Rapor yarım gelmiş');
  await expectText(p, 'He goes');
});

test('a report cut before the errors does not say that there are none', async () => {
  const p = await openOral(answered());
  await p.getByLabel('Rapor').fill(`{"v":1,"task":"oral","code":"${await copyCode(p)}","focus_tr":["Nedenini de söyleyin."],"better":{"n":2,"text":"I would rather live by the sea."},"errors":[{"said":"He go",`);
  await button(p, 'Raporu ekle').click();
  await expectText(p, 'Nedenini de söyleyin.');
  await expectText(p, 'Rapor yarım gelmiş, hatalarınızın yazdığı bölüm okunamadı.');
  await expectNoText(p, 'Raporda hata yok.');
});

test('a better version of an answer that was never given is left out', async () => {
  const p = await openOral(answered());
  await copyCode(p);
  await answer(p, { better: { n: 6, text: 'I would rather live by the sea.' } });
  await expectText(p, 'Nedenini de söyleyin.');
  await expectNoText(p, 'Böyle de söylenebilir');
  assert.equal((await dataOf(p, 'oral'))[0].better, null);
});

test('a report that could not be written down is not lost', async () => {
  const p = await openOral(answered());
  await copyCode(p);
  await p.evaluate(() => { IDBObjectStore.prototype.add = () => { throw new DOMException('yer yok', 'QuotaExceededError'); }; }); // olay yazılamaz, yarım iş saklanır
  await answer(p);
  await p.getByRole('alert').getByText('Kaydedilemedi').waitFor();
  await p.reload();
  await expectText(p, 'Done.');
  await expectText(p, 'Nedenini de söyleyin.');
});

test('a report that comes too late does not land on the next session', async () => {
  const p = await openOral(answered());
  const code = await copyCode(p);
  await button(p, 'Rapor almadan bitir').click();
  await expectText(p, 'Done.');
  await p.evaluate((oral) => window.app.store.setMeta('oral', oral), answered().meta.oral);
  await p.evaluate(() => window.app.go('calis/oral'));
  assert.notEqual(await copyCode(p), code);
});

test('answers that could not be written down count as spoken and need no tool', async () => {
  const p = await openOral({ heard: '' });
  await measured(p, 40);
  await button(p, 'Başla').click();
  for (let i = 0; i < 5; i += 1) {
    await speak(p);
    await next(p).click();
    await expectText(p, 'Boş cevaba geri bildirim gelmez.');
    await button(p, 'Boş bırak').click();
    await settled(p);
  }
  await expectText(p, 'Done.');
  assert.deepEqual((await dataOf(p, 'task')).map((t) => [t.occ, t.kind]), [['oral@2027-01-10', 'full']]);
});

test('reading what was written down is study time, waiting before a question is not', async () => {
  const p = await openOral({ meta: { oral: { set: 'o1', answers: ['o1-1', 'o1-2', 'o1-3'].map((id) => ({ id, text: HOME, metrics: null })) } } });
  await button(p, 'Hazırım').waitFor();
  await p.clock.fastForward('10:00');
  await speak(p, '00:40');
  await p.clock.fastForward('02:30');
  await next(p).click();
  await expectText(p, 'Soru 5 / 5');
  await speak(p, '00:40');
  await next(p).click();
  await button(p, 'Rapor almadan bitir').click();
  await expectText(p, 'Done.');
  const [{ minutes }] = await dataOf(p, 'task');
  assert.ok(Math.abs(minutes - 5) < 0.3, String(minutes)); // bekleyişten bir dakika, iki kez 40 saniye konuşma, iki buçuk dakika okuma
});

test('one spoken answer that could not be written down is still an answer', async () => {
  const p = await openOral({ heard: '', meta: { oral: { set: 'o1', answers: ['o1-1', 'o1-2', 'o1-3', 'o1-4'].map((id) => ({ id, text: '', metrics: null, typed: true })) } } });
  await measured(p, 40);
  await speak(p);
  await next(p).click();
  await button(p, 'Boş bırak').click();
  await expectText(p, 'Saved.');
  assert.equal((await dataOf(p, 'oral'))[0].answers.length, 5);
});

test('an answer ended by mistake can be given again', async () => {
  const p = await openOral();
  await button(p, 'Başla').click();
  await answerAloud(p, 2);
  await button(p, 'Hazırım').click();
  await expectText(p, 'Kayıt sürüyor');
  await p.clock.fastForward('00:08');
  await p.waitForTimeout(500);
  await button(p, 'Bitirdim').click();
  await expectText(p, 'Ayrılan 1,5 dakikanın');
  await button(p, 'Yeniden anlat').click();
  await expectText(p, 'Kayıt sürüyor');
  await p.clock.fastForward('00:40');
  await p.waitForTimeout(500);
  await button(p, 'Bitirdim').click();
  await said(p).waitFor();
});

test('a silent microphone is noticed, and the answer can be typed instead', async () => {
  const p = await openOral({ heard: '' });
  await p.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => new AudioContext().createMediaStreamDestination().stream;
  });
  await button(p, 'Başla').click();
  await button(p, 'Hazırım').click();
  await expectText(p, 'Kayıt sürüyor');
  await p.clock.fastForward('00:40');
  await p.waitForTimeout(500);
  await button(p, 'Bitirdim').click();
  await expectText(p, 'Ses duyulmadı');
  await button(p, 'Söylediğimi yazacağım').click();
  await said(p).fill('I like tea.');
  assert.equal(await p.locator('audio').count(), 0, 'yazılan cevabın kaydı yoktur');
  await next(p).click();
  await expectText(p, 'Soru 2 / 5');
  assert.deepEqual((await kept(p)).answers, [{ id: 'o1-1', text: 'I like tea.', metrics: null, typed: true }]);
});

test('five empty answers are not a session', async () => {
  const p = await openOral({ mic: 'missing' });
  await button(p, 'Başla').click();
  await button(p, 'Hazırım').click();
  for (let i = 0; i < 5; i += 1) {
    await button(p, 'Söylediğimi yazacağım').click();
    await next(p).click();
    if (i < 4) await button(p, 'Boş bırak').click();
    await settled(p);
  }
  await expectText(p, 'Hiçbir soruya cevap vermediniz, kaydedilecek bir şey yok.');
  await button(p, 'Baştan başla').click();
  await button(p, 'Başla').waitFor();
  assert.deepEqual([await dataOf(p, 'oral'), await dataOf(p, 'task'), await kept(p) ?? null], [[], [], null]);
});

test('a half-finished session is not touched by the short version', async () => {
  const answers = ['o1-1', 'o1-2', 'o1-3', 'o1-4'].map((id) => ({ id, text: HOME, metrics: null }));
  const p = await openOral({ at: SUNDAY, meta: { oral: { set: 'o1', answers } } });
  await expectText(p, 'Soru 5 / 5');
  await p.evaluate(() => window.app.store.putBlob('oral-o1-4', new Blob(['ses'])));
  await p.evaluate(() => window.app.go('calis/oral@2027-01-10/kisa'));
  await expectText(p, 'Soru 1 / 1');
  await answerAloud(p, 1);
  await expectText(p, 'Done.');
  assert.deepEqual((await kept(p)).answers, answers);
  assert.equal(await p.evaluate(async () => (await window.app.store.getBlob('oral-o1-4')).size), 3, 'dördüncü cevabın kaydı durur');
  await p.evaluate(() => window.app.go('calis/oral'));
  await expectText(p, 'Soru 5 / 5');
});

/** İlk `count` sorusu cevaplanmış, yarım kalmış oturum; `typed` ise cevaplar yazılmıştır. */
const halfDone = (count, typed) => ({ meta: { oral: { set: 'o1', answers: Array.from({ length: count }, (_, i) => ({ id: `o1-${i + 1}`, text: HOME, metrics: null, ...(typed && { typed }) })) } } });

test('on the last day the answers given so far are enough', async () => {
  const p = await openOral({ at: SUNDAY, ...halfDone(2) });
  await expectText(p, 'Soru 3 / 5');
  await button(p, 'Kısa sürümü bitir').click();
  await expectText(p, 'Done.');
  await expectText(p, '2 answers');
  assert.deepEqual((await dataOf(p, 'task')).map((t) => [t.occ, t.kind]), [['oral@2027-01-10', 'short']]);
  assert.deepEqual((await dataOf(p, 'oral')).map((o) => [o.set, o.answers.length]), [['o1', 2]], 'görülen takım bir daha hemen gelmez');
  assert.equal(await kept(p) ?? null, null);
  assert.deepEqual(p.errors, []);
});

test('typed answers do not end it, one spoken question does', async () => {
  const p = await openOral({ at: SUNDAY, ...halfDone(2, true) });
  await expectText(p, 'Soru 3 / 5');
  assert.equal(await button(p, 'Kısa sürümü bitir').count(), 0);
  await button(p, 'Kısa sürüm (1 soru)').click();
  await expectText(p, 'Soru 1 / 1');
});

test('before the last day there is no short version', async () => {
  const half = await openOral(halfDone(2));
  await expectText(half, 'Soru 3 / 5');
  assert.equal(await half.getByRole('button', { name: /^Kısa sürüm/ }).count(), 0);
  const p = await openOral();
  await button(p, 'Başla').waitFor();
  assert.equal(await button(p, 'Kısa sürüm (1 soru)').count(), 0);
  await p.evaluate(() => window.app.go('calis/oral@2027-01-10/kisa'));
  await button(p, 'Başla').waitFor();
});

test('the lock leads straight to the one question', async () => {
  const p = await openOral({ at: TUESDAY, route: '' });
  await expectText(p, 'Önce bu: İYS konuşması');
  await button(p, 'Kısa sürüm (1 soru)').click();
  await expectText(p, 'Soru 1 / 1');
});

test('after the exam it stays as extra practice', async () => {
  const p = await openOral({ at: '2027-03-01T19:00', first: '9999-01-01', route: 'calis' });
  const block = p.locator('.block', { hasText: 'İYS konuşması' });
  await block.getByText('Fazladan çalışma olarak sayılır').waitFor();
  await block.getByRole('button').click();
  await button(p, 'Başla').waitFor();
});

test('the phone says that it is done on the computer', async () => {
  const p = await openOral({ device: 'phone', route: '' });
  await p.locator('[data-task=oral]').getByText('Bilgisayarda yapılır.').waitFor();
});

test('in a short week three questions are asked, the last one with time to prepare', async () => {
  const p = await openOral({ events: [...STARTED, HOURS(3)] });
  await expectText(p, '3 questions, 6 minutes.');
  await expectText(p, 'Sınavdaki sırayla: kişisel bir soru, bir görüş sorusu, sonda hazırlık süreli geniş bir konu.');
  await measured(p, 40);
  await button(p, 'Başla').click();
  await expectText(p, 'Soru 1 / 3');
  await answerAloud(p, 2);
  await p.evaluate(() => window.app.record('setting', { key: 'weekHours', value: 6 }));
  await p.reload(); // başlanan oturum üç soruda kalır
  await measured(p, 40);
  await expectText(p, 'Soru 3 / 3');
  await answerAloud(p, 1);
  await copyCode(p);
  const prompt = await p.evaluate(() => window.copied.at(-1));
  const asked = ['Do you like tea?', 'Do you prefer the sea or the mountains?', 'How will schools change?'];
  for (const text of asked) assert.ok(prompt.includes(text), text);
  assert.ok(!prompt.includes('Describe a time when you were late.'));
  await answer(p);
  const better = p.locator('.sections section', { hasText: 'Böyle de söylenebilir' });
  await better.getByText('Do you prefer the sea or the mountains?').waitFor();
  assert.deepEqual((await p.locator('details summary').allInnerTexts()).map((text) => text.split('\n')[1]), asked);
  assert.deepEqual((await dataOf(p, 'oral'))[0].answers.map((a) => a.id), ['o1-1', 'o1-3', 'o1-5']);
  const [task] = await dataOf(p, 'task');
  assert.deepEqual([task.occ, task.kind], ['oral@2027-01-10', 'full']);
});
