import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from './_helpers.mjs';
import { newCode, capturePrompt, chatPrompt, fixPrompt, hintPrompt, levelPrompt, oralPrompt, parseReport, sentencesPrompt, talkPrompt, waitingCaptures, translated, capturedItems, translateDue } from '../js/core/bridge.js';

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
  const cut = '{"v":1,"task":"write","code":"K7P2","better":"I agree.","good_tr":"Güz'.replaceAll(':', '\u200B:\u200B');
  assert.equal(parseReport(cut, { task: 'write', code: 'K7P2' }).data.better, 'I agree.');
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

const chat = (more) => ({ v: 1, task: 'chat', code: 'K7P2', turns: 18, errors: [], words: [], ...more });
const readChat = (text) => parseReport(text, { task: 'chat', code: 'K7P2' });

test('a chat report gives at most five usable errors and its words', () => {
  const { data } = readChat(JSON.stringify(chat({
    errors: [{ said: 'I am agree', fix: 'I agree', type: 'verb', tip_tr: 'agree zaten fiil' }, { said: 'He go', fix: '' }, { said: 'ok', fix: 'ok' },
      { said: 'in Monday', fix: 'on Monday', type: 'edat' }, ...Array(6).fill({ said: 'a', fix: 'b' })],
    words: [{ en: 'deadline', tr: 'son tarih', ex: 'The deadline is Friday.' }, { en: 'x' }],
  })));
  assert.deepEqual(data.errors.slice(0, 2), [{ said: 'I am agree', fix: 'I agree', type: 'verb', tip: 'agree zaten fiil' }, { said: 'in Monday', fix: 'on Monday', type: null, tip: '' }]);
  assert.deepEqual([data.errors.length, data.turns, data.words], [5, 18, [{ w: 'deadline', tr: 'son tarih', ex: 'The deadline is Friday.' }]]);
});

test('a chat without errors is a good report, one without the lists is not', () => {
  assert.deepEqual(readChat(JSON.stringify(chat())), { ok: true, data: { task: 'chat', code: 'K7P2', turns: 18, errors: [], words: [] } });
  assert.equal(readChat(JSON.stringify(chat({ errors: undefined, words: undefined }))).reason, 'shape');
  const { data } = readChat(JSON.stringify(chat({ turns: 'çok', words: undefined, errors: [null, 'I am agree', { said: 4, fix: 5 }, { said: ' He go ', fix: ' He goes ', type: ' Verb ' }] })));
  assert.deepEqual([data.turns, data.errors, data.words], [null, [{ said: 'He go', fix: 'He goes', type: 'verb', tip: '' }], []]);
  assert.deepEqual(['14', 0, null].map((turns) => readChat(JSON.stringify(chat({ turns }))).data.turns), [14, null, null]);
});

test('a report cut in the middle still gives its whole errors', () => {
  const cut = '{"v":1,"task":"chat","code":"K7P2","turns":18,"errors":[{"said":"I am agree","fix":"I agree","type":"verb","tip_tr":""},{"said":"He don\'t","fi';
  const { ok, partial, data } = readChat(cut);
  assert.deepEqual([ok, partial, data.errors.length, data.turns], [true, true, 1, null]);
  assert.equal(readChat(cut.replace('K7P2', 'ZZZZ')).reason, 'code');
  const words = readChat('{"v":1,"task":"chat","code":"K7P2","turns":3,"errors":[],"words":[{"en":"deadline","tr":"son tarih"},{"en":"st');
  assert.deepEqual([words.partial, words.data.errors.length, words.data.words.length], [true, 0, 1]);
});

test('a broken report with curly quotes and talk around it gives what can be read', () => {
  const broken = 'İşte rapor:\n{“v”:1,“task”:“chat”,“code”:“k7p2”,“turns”:12,“errors”:[{“said”:“in Monday”,“fix”:“on Monday”,“type”:“preposition”,“tip_tr”:“gün için “on””}] “words”:[{“en”:“deadline”,“tr”:“son tarih”}]}\nBaşka bir şey?';
  const { ok, partial, data } = readChat(broken);
  assert.deepEqual([ok, partial, data.errors, data.words], [true, true, [{ said: 'in Monday', fix: 'on Monday', type: 'preposition', tip: 'gün için “on”' }], [{ w: 'deadline', tr: 'son tarih', ex: '' }]]);
  assert.equal(readChat(broken.replace('k7p2', 'zzzz')).reason, 'code');
  assert.equal(readChat('{"said":"in Monday","fix":"on Monday"}').data.errors.length, 1, 'kod yazmıyorsa kabul edilir');
  assert.deepEqual([readChat('{"v":1,"task":"chat","code":"K7P2","errors":[{"sa').reason, readChat('Harika bir sohbetti!').reason], ['json', 'json']);
});

test('curly quotes in the notes of a broken report take no row away', () => {
  const errors = [['in Monday', 'on Monday', 'Günlerde: “on Monday” denir.'], ['an advice', 'some advice', '“some advice” ya da “a piece of advice”, “an” olmaz.'], ['He go', 'He goes', 's gelir']]
    .map(([said, fix, tip_tr]) => ({ said, fix, type: null, tip_tr }));
  const whole = JSON.stringify(chat({ errors, words: [{ en: 'reliable', tr: 'güvenilir', ex: 'She is reliable.' }] }));
  const tips = errors.map((x) => x.tip_tr);
  const cut = readChat(whole.slice(0, -20));
  assert.deepEqual([cut.partial, cut.data.errors.map((x) => x.tip)], [true, tips]);
  assert.equal(readChat(whole.slice(0, -20).replace('K7P2', 'ZZZZ')).reason, 'code');
  for (const slip of [whole.replace(']}', ',]}'), whole.replace('is reliable', 'is\nreliable')]) { // sonda virgül, metinde satır sonu
    const { ok, partial, data } = readChat(slip);
    assert.deepEqual([ok, partial, data.errors.map((x) => x.tip), data.words[0].ex], [true, undefined, tips, 'She is reliable.']);
  }
});

test('only the last report of the pasted chat is rescued', () => {
  const old = '{"v":1,"task":"chat","code":"ZZZZ","errors":[{"said":"old","fix":"older"}] "words":[]}';
  const cut = '{"v":1,"task":"chat","code":"K7P2","turns":9,"errors":[{"said":"new","fix":"newer"},{"said":"ne';
  assert.deepEqual(readChat(`${old}\n${cut}`).data.errors.map((x) => x.said), ['new']);
  assert.equal(readChat(`${cut}\n${old}`).reason, 'code');
});

test('the empty form of the request is not taken for a mistake or a word', () => {
  const form = JSON.stringify(chat({ errors: [{ said: '...', fix: '...', type: '...', tip_tr: '...' }], words: [{ en: '...', tr: '...', ex: '...' }] }));
  assert.deepEqual([readChat(form).data.errors, readChat(form).data.words], [[], []]);
  assert.equal(readChat(form.slice(0, -2)).reason, 'json');
});

const TRIP = { id: 't1', kind: 'talk', en: 'A trip that went wrong', points: ['where you were going', 'what went wrong', 'how it ended'] };
const askChat = (more) => chatPrompt({ code: 'K7P2', topic: TRIP, level: 'B1+', minutes: 20, mistakes: [], ...more });

test('the chat request carries the level, the rules and the report form', () => {
  const text = askChat({ mistakes: [{ said: 'in Monday', fix: 'on Monday', type: 'preposition', tip: '' }] });
  for (const part of ['B1+', 'one question at a time', 'Do not correct', 'RAPOR', '"code":"K7P2"', 'on Monday', 'in Monday', 'A trip that went wrong',
    'where you were going; what went wrong; how it ended', 'about 20 minutes', 'speech recognition',
    'article, preposition, verb, tense, word choice, word order, literal translation']) assert.ok(text.includes(part), part);
  assert.ok(!text.includes('role'), 'canlandırma değil');
});

test('in a role play the tool takes the other part', () => {
  const text = askChat({ topic: { id: 'r1', kind: 'role', en: 'Your suitcase did not arrive', points: ['describe the suitcase'] } });
  for (const part of ['Your suitcase did not arrive', 'You play the other person', 'describe the suitcase', 'leave the role']) assert.ok(text.includes(part), part);
});

test('a topic of your own and a clean record leave no empty rules behind', () => {
  const text = askChat({ topic: { id: null, kind: 'talk', en: 'Kediler', points: [] } });
  assert.ok(text.includes('Kediler'));
  for (const other of ['means me', 'got these wrong', 'undefined', 'null', ': .']) assert.ok(!text.includes(other), other);
});

test('the chat request itself is never read as a report', () => {
  const text = askChat({ mistakes: [{ said: 'in Monday', fix: 'on Monday', type: 'preposition', tip: '' }] });
  assert.deepEqual(readChat(text), { ok: false, reason: 'json' });
  const cut = '{"v":1,"task":"chat","code":"K7P2","turns":18,"errors":[{"said":"I am agree","fix":"I agree","type":"verb","tip_tr":""},{"said":"He don';
  assert.deepEqual(readChat(`Siz: ${text}\n\nClaude: ${cut}`).data.errors.map((x) => x.said), ['I am agree']);
});

const TALK = { task: 'talk', code: 'K7P2' };
const readTalk = (more) => parseReport(typeof more === 'string' ? more : JSON.stringify({ v: 1, ...TALK, ...more }), TALK);
const askTalk = (more) => talkPrompt({ code: 'K7P2', topic: TRIP, text: 'last summer i go to the sea with my friends', level: 'B1', ...more });
const slip = (said, fix) => ({ said, fix, type: 'tense', tip_tr: 'geçmişte bitmiş' });

test('after the first round of a talk the tool picks what to say right in the next ones', () => {
  const text = askTalk();
  for (const part of ['my speaking level is about B1', 'A trip that went wrong', 'where you were going; what went wrong; how it ended', 'last summer i go to the sea with my friends', 'at most three', 'say again',
    'speech recognition', '"task":"talk","code":"K7P2"', 'article, preposition, verb, tense, word choice, word order, literal translation']) assert.ok(text.includes(part), part);
  const own = askTalk({ topic: { id: null, kind: 'talk', en: 'Kediler', points: [] } });
  assert.ok(own.includes('Kediler'));
  for (const other of ['means me', 'undefined', 'null', 'false']) assert.ok(!own.includes(other), other);
});

test('a talk brings back at most three mistakes, none is a good answer too', () => {
  const { ok, data } = readTalk({ errors: [slip('I go', 'I went'), slip('ok', 'ok'), slip('He say', 'He said'), slip('We was', 'We were'), slip('It rain', 'It rained')] });
  assert.deepEqual([ok, data.errors.map((x) => x.said)], [true, ['I go', 'He say', 'We was']]);
  assert.deepEqual(data.errors[0], { said: 'I go', fix: 'I went', type: 'tense', tip: 'geçmişte bitmiş' });
  assert.deepEqual(readTalk({ errors: [] }), { ok: true, data: { ...TALK, errors: [] } });
  assert.equal(readTalk({}).reason, 'shape');
});

test('the request about a talk is no report, a cut answer after it is', () => {
  const text = askTalk();
  assert.equal(readTalk(text).ok, false);
  const { ok, partial, data } = readTalk(`Siz: ${text}\n\nClaude: {"v":1,"task":"talk","code":"K7P2","errors":[{"said":"I go","fix":"I went","type":"tense","tip_tr":""},{"said":"He sa`);
  assert.deepEqual([ok, partial, data.errors.map((x) => x.fix)], [true, true, ['I went']]);
});

const ORAL = { task: 'oral', code: 'K7P2' };
const readOral = (more) => parseReport(typeof more === 'string' ? more : JSON.stringify({ v: 1, ...ORAL, ...more }), ORAL);
const askOral = (answers) => oralPrompt({ code: 'K7P2', level: 'B1', answers });
const TOLD = { question: 'Do you like tea?', seconds: 60, text: 'yes i like very much', metrics: { talkMs: 41_200, longPauses: 3, longestMs: 2350 } };

test('the request about the oral exam gives the questions, what was said and how the exam grades it', () => {
  const text = askOral([TOLD, { question: 'What do you do with friends?', seconds: 90, text: 'We play games.', metrics: null, typed: true }]);
  for (const part of ['my speaking level is about B1', 'Topic development', 'Language', 'Delivery', '<answer n="1">', 'Do you like tea?', '60 seconds', 'yes i like very much',
    'Measured: 41 seconds of talking, 5 words, 7 words a minute, 3 pauses of a second or longer', '<answer n="2">', '90 seconds', 'Typed by the learner', 'speech recognition', 'do not mention pronunciation',
    'Do not give a score', 'at most two', '"task":"oral","code":"K7P2"', 'article, preposition, verb, tense, word choice, word order, literal translation']) assert.ok(text.includes(part), part);
});

test('a question left blank is not sent, the others keep their numbers', () => {
  const text = askOral([TOLD, { ...TOLD, question: 'What did you lose?', text: '' }, { ...TOLD, question: 'City or village?' }]);
  assert.ok(!text.includes('What did you lose?'));
  assert.deepEqual([...text.matchAll(/<answer n="(\d)">/g)].map((m) => m[1]), ['1', '3']);
});

test('the oral report brings what to work on, one better answer and the mistakes', () => {
  const { ok, data } = readOral({ focus_tr: ['Nedenini söyleyin.', '...', 'Örnek verin.', 'Uzatın.'], better: { n: 2, text: ' We play games online. ' }, errors: [slip('I go', 'I went')] });
  assert.equal(ok, true);
  assert.deepEqual([data.focus, data.better, data.errors.map((x) => x.fix)], [['Nedenini söyleyin.', 'Örnek verin.'], { n: 2, text: 'We play games online.' }, ['I went']]);
  for (const better of [undefined, null, 'We play.', { n: 0, text: 'We play.' }, { n: 1.5, text: 'We play.' }, { n: 'iki', text: 'We play.' }, { n: 2, text: '...' }]) {
    assert.deepEqual(readOral({ focus_tr: ['Örnek verin.'], better, errors: [] }).data, { ...ORAL, errors: [], better: null, focus: ['Örnek verin.'] }, JSON.stringify(better));
  }
  assert.equal(readOral({ focus_tr: ['...'], better: { n: 1, text: '...' }, errors: [] }).reason, 'shape', 'boş biçim rapor değildir');
});

test('the oral request is no report, a cut answer after it still gives what can be read', () => {
  const text = askOral([TOLD]);
  assert.equal(readOral(text).ok, false);
  const cut = '{"v":1,"task":"oral","code":"K7P2","focus_tr":["Nedenini söyleyin.","Örnek verin."],"better":{"n":1,"text":"Yes, I like it very much."},"errors":[{"said":"I like very much","fix":"I like it very much","type":"verb","tip_tr":""},{"said":"He sa';
  const { ok, partial, data } = readOral(`Siz: ${text}\n\nClaude: ${cut}`);
  assert.deepEqual([ok, partial, data.focus, data.better, data.errors.length], [true, true, ['Nedenini söyleyin.', 'Örnek verin.'], { n: 1, text: 'Yes, I like it very much.' }, 1]);
  assert.deepEqual(readOral('{"v":1,"task":"oral","code":"K7P2","focus_tr":["Nedenini söyleyin.","Örnek ver').data.focus, ['Nedenini söyleyin.'], 'yarım kalan cümle alınmaz');
  const late = '{"v":1,"task":"oral","code":"K7P2","errors":[{"said":"I like very much","fix":"I like it very much","type":"verb","tip_tr":""}],"better":{"n":1,"text":"Yes, I like it."},"focus_tr":["Ned';
  assert.deepEqual(readOral(late).data.better, { n: 1, text: 'Yes, I like it.' }, 'sırası değişse de bulunur');
});

const HINTS = { task: 'write-hints', code: 'K7P2' };
const readHints = (more) => parseReport(typeof more === 'string' ? more : JSON.stringify({ v: 1, ...HINTS, ...more }), HINTS);
const askHints = (text) => hintPrompt({ code: 'K7P2', question: 'Should exams be shorter?', text, level: 'B1+' });

test('the first request about a text asks for hints only', () => {
  const typed = askHints('I am agree with this idea.');
  for (const part of ['Should exams be shorter?', 'I am agree with this idea.', 'about B1+', 'at most eight', 'anything the task asks for that is missing', 'Do not write the correct version', '"task":"write-hints","code":"K7P2"', 'hint_tr']) assert.ok(typed.includes(part), part);
  for (const other of ['photo', '"text"', 'undefined', 'null']) assert.ok(!typed.includes(other), other);
});

test('a page written by hand is copied from the photo with its mistakes', () => {
  const paper = askHints(null);
  for (const part of ['by hand', 'photo', '"text":"..."', 'with every mistake', 'Do not write the correct version', '"task":"write-hints"']) assert.ok(paper.includes(part), part);
  assert.ok(!paper.includes('null'));
});

test('hints show a place and make you think, at most eight', () => {
  const hints = [{ quote: ' am agree ', hint_tr: ' agree zaten bir fiil. ' }, { quote: 'in Monday' }, { hint_tr: 'yeri yok' }, null, ...Array(9).fill({ quote: 'a', hint_tr: 'b' })];
  const { data } = readHints({ hints });
  assert.deepEqual([data.text, data.hints[0], data.hints.length], [null, { quote: 'am agree', tip: 'agree zaten bir fiil.' }, 8]);
  assert.deepEqual(data.hints[1], { quote: 'a', tip: 'b' }, 'yeri ya da ipucu olmayan satır atılır');
  assert.deepEqual(readHints({ hints: [] }), { ok: true, data: { ...HINTS, text: null, hints: [] } }, 'gösterilecek yer yoksa rapor yine iyidir');
  assert.equal(readHints({}).reason, 'shape');
  assert.deepEqual(readHints({ text: 'I am agree.' }), { ok: true, partial: true, data: { ...HINTS, text: 'I am agree.', hints: [] } }, 'fotoğraftan okunan yazı liste eksik diye atılmaz');
});

test('the text read from the photo keeps its paragraphs, even if the tool forgets to escape them', () => {
  assert.equal(readHints({ text: ' I am agree.\n\nBut why? ', hints: [] }).data.text, 'I am agree.\n\nBut why?');
  assert.equal(readHints('{"v":1,"task":"write-hints","code":"K7P2","text":"I am agree.\nBut why?","hints":[]}').data.text, 'I am agree. But why?');
  assert.equal(readHints({ text: 'a'.repeat(6000), hints: [] }).data.text.length, 5000);
});

const CORRECTED = { task: 'write', code: 'K7P2' };
const readFix = (more) => parseReport(typeof more === 'string' ? more : JSON.stringify({ v: 1, ...CORRECTED, ...more }), CORRECTED);
const askFix = (more) => fixPrompt({ code: 'K7P2', question: 'Should exams be shorter?', text: 'I am agree with this.', revised: 'I agree with this idea.', level: 'B1+', ...more });

test('the second request gives both versions and asks for the corrections', () => {
  const text = askFix();
  for (const part of ['Should exams be shorter?', 'I am agree with this.', 'I agree with this idea.', 'about B1+', 'at most five', 'same ideas', '"task":"write","code":"K7P2"', 'better', 'good_tr',
    'article, preposition, verb, tense, word choice, word order, literal translation']) assert.ok(text.includes(part), part);
  assert.ok(text.indexOf('I am agree with this.') < text.indexOf('I agree with this idea.'));
});

test('words misread from a photo are not the learner\'s mistakes', () => {
  assert.ok(askFix({ paper: true }).includes('read from a photo'));
  assert.ok(!askFix().includes('photo'));
});

test('the corrections, the better version and the praise are read', () => {
  const { data } = readFix({ errors: [{ said: 'I am agree', fix: 'I agree', type: 'verb', tip_tr: '' }], better: ' I agree. ', good_tr: ' Açık yazdınız. ' });
  assert.deepEqual(data, { ...CORRECTED, errors: [{ said: 'I am agree', fix: 'I agree', type: 'verb', tip: '' }], better: 'I agree.', good: 'Açık yazdınız.' });
  assert.deepEqual(readFix({ errors: [], better: 'I agree.' }).data, { ...CORRECTED, errors: [], better: 'I agree.', good: null });
  assert.equal(readFix({ errors: [], better: 'a'.repeat(6000) }).data.better.length, 5000);
  assert.equal(readFix({ errors: [] }).reason, 'shape');
});

test('a cut answer about a text still gives what can be read', () => {
  const hints = readHints('{"v":1,"task":"write-hints","code":"K7P2","text":"I am agree.","hints":[{"quote":"am agree","hint_tr":"Fiile bakın."},{"quote":"in Mon');
  assert.deepEqual(hints, { ok: true, partial: true, data: { ...HINTS, text: 'I am agree.', hints: [{ quote: 'am agree', tip: 'Fiile bakın.' }] } });
  const half = readFix('{"v":1,"task":"write","code":"K7P2","errors":[{"said":"I am agree","fix":"I agree"}],"better":"I agree with \\"this\\".","good_tr":"Açık ya');
  assert.deepEqual([half.partial, half.data.errors.length, half.data.better, half.data.good], [true, 1, 'I agree with "this".', null]);
  assert.equal(readFix('{"v":1,"task":"write","code":"K7P2","errors":[],"good_tr":"Açık yazdınız.","better":"I agr').data.good, 'Açık yazdınız.');
  assert.equal(readFix('{"v":1,"task":"write","code":"K7P2","errors":[],"better":"I agr').reason, 'json');
});

test('a text with quotes in it is read to its end or not at all', () => {
  const better = 'My friend said, “Come home, please,” and I laughed.';
  const cut = (text) => `{"v":1,"task":"write","code":"K7P2","errors":[{"said":"He go","fix":"He goes"}],"better":"${text}","good_tr":"Güz`;
  assert.equal(readFix(cut(better)).data.better, better);
  const told = 'She said “yes”, then she left.';
  assert.equal(readFix(cut(told)).data.better, told, 'virgülden önceki kıvrık tırnak alanı bitirmez');
  assert.equal(readFix(cut(better.replace(/[“”]/g, '\\"'))).data.better, better.replace(/[“”]/g, '"'));
  const { data } = readFix(cut(better.replace(/[“”]/g, '"')));
  assert.deepEqual([data.better, data.errors.length], [null, 1], 'ilk tırnakta kesilmiş metin doğrusu diye gösterilmez');
  assert.equal(readFix(cut(better).split(',"good_tr"')[0]).data.better, better, 'tam bittiği yerde kesilen metin alınır');
  assert.deepEqual(readOral('{"v":1,"task":"oral","code":"K7P2","focus_tr":["Günlerde "on" deyin.","Örnek verin."],"errors":[{"sa').data.focus, ['Örnek verin.']);
  assert.deepEqual(readOral('{“v”:1,“task”:“oral”,“code”:“K7P2”,“focus_tr”:[“Nedenini söyleyin.”,“Örnek verin.”],“errors”:[{“sa').data.focus, ['Nedenini söyleyin.', 'Örnek verin.']);
});

test('a writing request pasted back by mistake is not a report, a cut answer after it is', () => {
  for (const prompt of [askHints('I am agree.'), askHints(null)]) assert.equal(readHints(prompt).ok, false);
  assert.equal(readFix(askFix()).ok, false);
  const { data, partial } = readHints(`Siz: ${askHints('I am agree.')}\n\nClaude: {"v":1,"task":"write-hints","code":"K7P2","hints":[{"quote":"am agree","hint_tr":"Fiile bakın."},{"qu`);
  assert.deepEqual([partial, data.hints.length], [true, 1]);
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

const SENTENCES = { task: 'sentences', code: 'K7P2' };
const readSentences = (more) => parseReport(typeof more === 'string' ? more : JSON.stringify({ v: 1, ...SENTENCES, ...more }), SENTENCES);
const askSentences = (more) => sentencesPrompt({ code: 'K7P2', level: 'B1+', csShare: 20, recent: ['It is up to you.', 'I missed the bus.'], ...more });
const LATE = { tr: 'Geç kalma.', en: 'Don\'t be late.', alts: ['Be on time.'], note: 'Olumsuz emir: don\'t + fiil.' };

test('the request for new sentences gives the level, the share of computer topics and what is known already', () => {
  const text = askSentences();
  for (const part of ['my speaking level is about B1+', '20 new sentences', '4 of the 20', '- It is up to you.\n- I missed the bus.', '140 characters', '"task":"sentences","code":"K7P2"']) assert.ok(text.includes(part), part);
  assert.ok(askSentences({ csShare: 50 }).includes('10 of the 20'));
  assert.ok(askSentences({ csShare: 0 }).includes('None of them is about computers'));
  assert.ok(askSentences({ csShare: 100 }).includes('20 of the 20'));
  assert.ok(text.includes('spread over the list; the others') && !askSentences({ csShare: 100 }).includes('spread'), 'bilgisayar cümleleri aynı güne yığılmasın');
  assert.ok(text.includes('name the person in both sentences') && text.includes('with the same details'), 'iki cümle aynı şeyi söylesin');
  const first = askSentences({ recent: [] });
  for (const other of ['undefined', 'null', 'false', 'already know']) assert.ok(!first.includes(other), other);
});

test('new sentences need their Turkish and their English, twenty are enough', () => {
  const { ok, data } = readSentences({ items: [{ ...LATE, alts: ['Be on time.', '', 'Come early.', 'Hurry.'] }, { tr: 'Yarın.' }, { en: 'Tomorrow.' }, { tr: ' Boş ver. ', en: ' Never mind. ' }] });
  assert.equal(ok, true);
  assert.deepEqual(data.items, [{ ...LATE, alts: ['Be on time.', 'Come early.'] }, { tr: 'Boş ver.', en: 'Never mind.', alts: [], note: '' }]);
  assert.equal(readSentences({ items: Array(25).fill(LATE) }).data.items.length, 20);
  assert.equal(readSentences({ items: [] }).reason, 'shape');
  assert.equal(readSentences({ items: 'yok' }).reason, 'shape');
});

test('the request for sentences is no report, a cut answer after it is', () => {
  const text = askSentences();
  assert.equal(readSentences(text).ok, false);
  const { ok, partial, data } = readSentences(`Siz: ${text}\n\nClaude: {"v":1,"task":"sentences","code":"K7P2","items":[${JSON.stringify(LATE)},{"tr":"Boş ver.","en":"Never mi`);
  assert.deepEqual([ok, partial, data.items], [true, true, [LATE]]);
});
