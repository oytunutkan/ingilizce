import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from './_helpers.mjs';
import { newCode, capturePrompt, parseReport, waitingCaptures, translated, capturedItems, translateDue } from '../js/core/bridge.js';

const YAKALA = { task: 'yakala', code: 'K7P2' };
const report = (more = {}) => JSON.stringify({ v: 1, ...YAKALA, items: [{ id: 'tel-4', en: 'I missed the bus.', alts: ['I missed my bus.'], note: 'kaçırmak = miss' }], ...more });

test('a code has four characters that are hard to confuse', () => {
  const values = [0, 0.3, 0.7, 0.999];
  assert.equal(newCode(() => values.shift()), 'AKY9');
  assert.equal(newCode(() => 0.5).length, 4);
});

test('reads a report wrapped in text, fences and curly quotes', () => {
  const r = parseReport('Tabii!\n```json\n{“v”:1,“task”:“yakala”,“code”:“K7P2”,“items”:[{“id”:“tel-4”,“en”:“I missed the bus.”,“alts”:[],“note”:“”},]}\n```\nBaşka?', YAKALA);
  assert.equal(r.data.items[0].en, 'I missed the bus.');
});

test('invisible characters that chats add between the parts do no harm', () => {
  const chat = report().replaceAll('","', '",\u00A0\u200B"');
  assert.equal(parseReport(`\uFEFF${chat}`, YAKALA).data.items[0].en, 'I missed the bus.');
});

test('curly quotes inside a note stay as they are', () => {
  const plain = parseReport(report({ items: [{ id: 'a', en: 'It depends.', alts: [], note: '“bağlı” burada “depend” olur' }] }), YAKALA);
  assert.equal(plain.data.items[0].note, '“bağlı” burada “depend” olur');
  const listed = parseReport(report({ items: [{ id: 'a', en: 'She said “no”, “never”, and left.', alts: [], note: '' }] }), YAKALA);
  assert.equal(listed.data.items[0].en, 'She said “no”, “never”, and left.');
  const phone = parseReport('{“v”:1,“task”:“yakala”,“code”:“K7P2”,“items”:[{“id”:“a”,“en”:“It depends.”,“alts”:[],“note”:“bir “ek” gerekir”}]}', YAKALA);
  assert.equal(phone.data.items[0].note, 'bir “ek” gerekir');
});

test('when the whole chat is pasted, the last report counts', () => {
  const prompt = capturePrompt({ code: 'K7P2', items: [{ id: 'tel-4', tr: 'Otobüsü kaçırdım.' }] });
  const chat = `Siz:\n${prompt}\n\nClaude:\n${report({ items: [{ id: 'tel-4', en: 'eski' }] })}\n\nSiz: Daha doğal olsun.\n\nClaude:\n${report()}\n{gülümseme}`;
  assert.equal(parseReport(chat, YAKALA).data.items[0].en, 'I missed the bus.');
});

test('refuses a report of another task', () => {
  assert.equal(parseReport('{"v":1,"task":"yakala","code":"ZZZZ","items":[]}', YAKALA).reason, 'code');
  assert.equal(parseReport(report({ task: 'level-writing' }), YAKALA).reason, 'task');
  assert.equal(parseReport('merhaba', YAKALA).reason, 'json');
  assert.equal(parseReport(' \n', YAKALA).reason, 'empty');
  assert.equal(parseReport(`${report({ code: 'ZZZZ' })}\n${report({ items: [] })}`, YAKALA).reason, 'shape', 'nedeni son rapor belirler');
});

test('refuses a report without usable content', () => {
  assert.equal(parseReport(report({ v: 2 }), YAKALA).reason, 'shape');
  assert.equal(parseReport(report({ items: [] }), YAKALA).reason, 'shape');
  assert.equal(parseReport(report({ items: [{ id: 'tel-4', en: ' ' }] }), YAKALA).reason, 'shape');
  assert.equal(parseReport(report({ items: [{ en: 'I missed the bus.' }] }), YAKALA).reason, 'shape');
  assert.equal(parseReport(report({ items: 'yok' }), YAKALA).reason, 'shape');
});

test('small slips of the tool are repaired', () => {
  const r = parseReport(report({ code: ' k7p2', items: [{ id: 'tel-4', en: ' I missed the bus. ', alts: ['bir', '', 'iki', 'üç'] }] }), YAKALA);
  assert.deepEqual(r, { ok: true, data: { task: 'yakala', code: 'K7P2', items: [{ id: 'tel-4', en: 'I missed the bus.', alts: ['bir', 'iki'], note: '' }] } });
});

const catching = (id, tr, day) => ({ ...ev('capture', { tr }, day), id });
const caught = [catching('tel-4', 'Otobüsü kaçırdım.', '2027-01-05'), catching('tel-6', 'Sana kalmış.', '2027-01-06'), catching('tel-9', 'Boş ver.', '2027-01-07')];
const done = (code, items, day) => ev('captured', { code, items }, day);
const IT = { id: 'tel-4', tr: 'Otobüsü kaçırdım.', en: 'I missed the bus.', alts: [], note: '' };

test('captures wait until they are translated or removed', () => {
  assert.deepEqual(waitingCaptures(caught), [{ id: 'tel-4', tr: 'Otobüsü kaçırdım.' }, { id: 'tel-6', tr: 'Sana kalmış.' }, { id: 'tel-9', tr: 'Boş ver.' }]);
  const later = [...caught, done('K7P2', [IT], '2027-01-08'), ev('capture_drop', { id: 'tel-9' }, '2027-01-08')];
  assert.deepEqual(waitingCaptures(later).map((x) => x.id), ['tel-6']);
});

test('a report is joined to the sentences that wait for it', () => {
  const { data } = parseReport(report({ items: [{ id: 'tel-4', en: 'I missed the bus.' }, { id: 'uydurma', en: 'Hello.' }] }), YAKALA);
  assert.deepEqual(translated(caught, data), [IT]);
});

test('translated captures join the sentence exercise, a correction wins', () => {
  const events = [...caught, done('K7P2', [IT], '2027-01-08'), done(null, [{ ...IT, en: 'I missed my bus.' }], '2027-01-09')];
  assert.deepEqual(capturedItems(events), [{ id: 'tel-4', dir: 'tr-en', q: 'Otobüsü kaçırdım.', a: 'I missed my bus.', alts: [], note: '', level: null, topic: 'general' }]);
});

test('a removed translation leaves the exercise', () => {
  const events = [...caught, done('K7P2', [IT, { ...IT, id: 'tel-6', tr: 'Sana kalmış.', en: 'It is up to you.' }], '2027-01-08'), ev('capture_drop', { id: 'tel-4' }, '2027-01-09')];
  assert.deepEqual(capturedItems(events).map((x) => x.id), ['tel-6']);
});

test('translation is offered once a week while something waits', () => {
  assert.equal(translateDue([], '2027-01-20'), false);
  assert.equal(translateDue(caught, '2027-01-11'), false);
  assert.equal(translateDue(caught, '2027-01-12'), true, 'ilk kayıttan yedi gün sonra');
  const later = [...caught, done('K7P2', [IT], '2027-01-08')];
  assert.equal(translateDue(later, '2027-01-14'), false);
  assert.equal(translateDue(later, '2027-01-15'), true);
  assert.equal(translateDue([...later, done(null, [{ ...IT, id: 'tel-6' }], '2027-01-14')], '2027-01-15'), true, 'elle yazılan çeviri sayacı sıfırlamaz');
});

test('the request names every sentence, the code and the rules of the answer', () => {
  const prompt = capturePrompt({ code: 'K7P2', items: [{ id: 'tel-4', tr: 'Otobüsü "yine"\nkaçırdım.' }, { id: 'tel-6', tr: 'Sana kalmış.' }] });
  for (const part of ['{"id":"tel-4","tr":"Otobüsü \\"yine\\"\\nkaçırdım."}', '{"id":"tel-6","tr":"Sana kalmış."}', '"code":"K7P2"', 'yalnızca', '140 karakter']) assert.ok(prompt.includes(part), part);
  assert.deepEqual(translated(caught, parseReport(prompt, YAKALA).data ?? { items: [] }), [], 'istemin kendisi yapıştırılırsa kayıt oluşmaz');
});
