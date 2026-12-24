import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from './_helpers.mjs';
import { newCode, capturePrompt, levelPrompt, parseReport, waitingCaptures, translated, capturedItems, translateDue } from '../js/core/bridge.js';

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

const WRITING = { task: 'level-writing', code: 'K7P2' };
const CRITERIA = { task: 'B1', range: 'B1+', accuracy: 'B1', coherence: 'B2' };
const rating = (more = {}) => JSON.stringify({ v: 1, ...WRITING, level: 'B1+', criteria: CRITERIA, focus_tr: ['"I am agree" yerine "I agree" deyin.'], ...more });
const read = (text) => parseReport(text, WRITING);

test('a rating brings the level, the four criteria and what to work on', () => {
  assert.deepEqual(read(rating()), { ok: true, data: { ...WRITING, level: 'B1+', criteria: CRITERIA, focus: ['"I am agree" yerine "I agree" deyin.'] } });
  assert.equal(parseReport(rating({ task: 'level-speaking' }), { ...WRITING, task: 'level-speaking' }).data.level, 'B1+');
});

test('levels written a little differently are still understood', () => {
  const levels = ['b1 +', ' B2', 'A1', 'C1+', 'C2'].map((level) => read(rating({ level })).data.level);
  assert.deepEqual(levels, ['B1+', 'B2', 'A2', 'C1', 'C1']);
  assert.equal(read(rating({ criteria: { ...CRITERIA, range: 'a2+' } })).data.criteria.range, 'A2+');
});

test('a rating without a clear level or with a missing criterion is refused', () => {
  for (const more of [{ level: '...' }, { level: 'B1/B2' }, { level: undefined }, { level: 4 }, { criteria: undefined }, { criteria: { ...CRITERIA, coherence: undefined } }, { criteria: { ...CRITERIA, task: 'iyi' } }]) {
    assert.equal(read(rating(more)).reason, 'shape', JSON.stringify(more));
  }
});

test('at most three pieces of advice are kept, none is needed', () => {
  assert.deepEqual(read(rating({ focus_tr: [' bir ', '', 'iki', 'üç', 'dört'] })).data.focus, ['bir', 'iki', 'üç']);
  assert.deepEqual(read(rating({ focus_tr: undefined })).data.focus, []);
});

const skill = (name) => ({
  criteria: { task: `${name} task text`, range: `${name} range text`, accuracy: `${name} accuracy text`, coherence: `${name} coherence text` },
  levels: { A2: `${name} at A2`, B1: `${name} at B1`, B2: `${name} at B2`, C1: `${name} at C1` },
  samples: [{ level: 'A2', question: `${name} sample question`, text: `${name} sample answer` }, { level: 'C1', question: 'Another question', text: 'A fine answer' }],
});
const RUBRIC = { version: 'r1', writing: skill('Writing'), speaking: skill('Speaking') };

test('the writing request holds the rubric, the samples and the texts', () => {
  const prompt = levelPrompt({ part: 'writing', code: 'K7P2', rubric: RUBRIC, answers: [{ question: 'Write to Emma.\n- say why', text: 'Hi Emma, I can not come.\nSee you.' }, { question: 'Are exams fair?', text: 'I think so.' }] });
  for (const part of ['English writing', 'A2, A2+, B1, B1+, B2, B2+, C1', 'task: Writing task text', 'coherence: Writing coherence text', 'B2: Writing at B2',
    '<sample level="A2">', 'Writing sample question', 'Writing sample answer', 'A fine answer', 'Write to Emma.\n- say why', 'Hi Emma, I can not come.\nSee you.', 'Length: 8 words', 'Are exams fair?', 'Length: 3 words',
    '"task":"level-writing","code":"K7P2"', 'focus_tr']) assert.ok(prompt.includes(part), part);
  for (const other of ['transcript', 'pronunciation', 'Speaking', 'undefined']) assert.ok(!prompt.includes(other), other);
  assert.equal(read(prompt).ok, false, 'istemin kendisi rapor sayılmaz');
});

test('the speaking request explains transcripts and gives the measured pauses', () => {
  const answers = [
    { question: 'Where do you study?', text: 'i study at home', metrics: { talkMs: 41200, longPauses: 3, longestMs: 2350 } },
    { question: 'Tell me about a trip.', text: 'we went to izmir', metrics: { talkMs: 2600, longPauses: 0, longestMs: 400 } },
    { question: 'Who came?', text: 'my sister', metrics: { talkMs: 5000, longPauses: 1, longestMs: 1249 } },
    { question: 'Why?', text: 'because it is quiet', metrics: null },
    { question: 'What about the exam?', text: 'it was hard', metrics: { talkMs: 0, longPauses: 0, longestMs: 0 } },
    { question: 'And your friends?', text: 'They prefer the library.', metrics: null, typed: true },
  ];
  const prompt = levelPrompt({ part: 'speaking', code: 'K7P2', rubric: RUBRIC, answers });
  for (const part of ['English speaking', 'Speaking at B1', 'automatic transcripts', 'do not mention pronunciation',
    'Measured: 41 seconds of talking, 4 words, 6 words a minute, 3 pauses of a second or longer, the longest 2.4 seconds',
    'Measured: 3 seconds of talking, 4 words, 92 words a minute, no pause of a second or longer',
    'Measured: 5 seconds of talking, 2 words, 24 words a minute, 1 pause of a second or longer, the longest 1.2 seconds',
    'Measured: 4 words, time not known', 'Measured: 3 words, time not known',
    'Typed by the learner, nothing was measured', '"task":"level-speaking"']) assert.ok(prompt.includes(part), part);
  assert.ok(!prompt.includes('Length:'));
});

test('the closest sample decides the level, not doubt', () => {
  const ask = (part) => levelPrompt({ part, code: 'K7P2', rubric: RUBRIC, answers: [{ question: 'Why?', text: 'I like it.', metrics: null }] });
  for (const part of ['writing', 'speaking']) {
    assert.ok(ask(part).includes('Each sample is an ordinary performance at its level, neither the best nor the weakest, and shows how many mistakes are normal there.'), part);
    assert.ok(ask(part).includes('When you hesitate between two levels, choose the one whose sample is closer.'), part);
  }
  assert.ok(ask('speaking').includes('B2 and C1 speakers talk at about the same speed'));
  assert.ok(!ask('writing').includes('speed'));
});

test('a question left without an answer is named as such', () => {
  const prompt = levelPrompt({ part: 'speaking', code: 'K7P2', rubric: RUBRIC, answers: [{ question: 'Why?', text: '', metrics: { talkMs: 0, longPauses: 0, longestMs: 0 } }] });
  assert.ok(prompt.includes('<answer>\n(no answer)\n</answer>\nNothing was said'));
  assert.ok(!prompt.includes('Measured: 0'));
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
