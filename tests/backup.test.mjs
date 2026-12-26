import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { ev } from './_helpers.mjs';
import { exportAll, importAll } from '../js/core/backup.js';

const E = [ev('start', { day: '2027-01-01' }, '2027-01-01'), ev('capture', { tr: 'Otobüsü “kaçırdım”.\nYine.' }, '2027-01-05'), ev('card', { w: 'abandon', ok: true }, '2027-01-05')];
const NOT_A_BACKUP = { error: 'Bu dosya bir yedek değil.' };

test('backup restores without duplicates and refuses other files', () => {
  assert.deepEqual(importAll(exportAll(E)).events, E);
  assert.equal(importAll('{"x":1}').error, 'Bu dosya bir yedek değil.');
});

test('a cut, empty or foreign file is refused as a whole', () => {
  assert.deepEqual(importAll(exportAll(E).slice(0, -20)), NOT_A_BACKUP);
  assert.deepEqual(importAll(''), NOT_A_BACKUP);
  assert.deepEqual(importAll('null'), NOT_A_BACKUP);
  assert.deepEqual(importAll('{"app":"ingilizce","v":1}'), NOT_A_BACKUP);
});

test('one damaged record does not cost the person the rest of the backup', () => {
  const text = exportAll(E);
  assert.deepEqual(importAll(text), { events: E, skipped: 0 });
  assert.deepEqual(importAll(text.replace('"type":"capture"', '"tip":"capture"')), { events: [E[0], E[2]], skipped: 1 });
  assert.deepEqual(importAll(text.replace(/"n":\d+/, '"n":null')), { events: E.slice(1), skipped: 1 });
  assert.deepEqual(importAll(text.replace(/"ts":\d+/, '"ts":"dün"')), { events: E.slice(1), skipped: 1 });
});

// Her tür için: uygulamanın yazdığı biçim, sonra bir ekranı düşürecek bozuk biçimler.
const RECORDS = {
  start: [{ day: '2027-01-01' }, null, [], {}, { day: 'dün' }, { day: '2027-13-01' }, { day: 20270101 }],
  task: [{ task: 'cards', occ: null, kind: 'extra', minutes: 4.2, voice: 0 }, { task: 'cards', occ: 7, kind: 'full', minutes: 1, voice: 0 }, { task: 'cards', occ: 'cards@2027-01-05', kind: 'full', minutes: '1', voice: 0 }, { task: 'cards', occ: 'cards@2027-01-05', kind: 'full', minutes: 1 }],
  unlock: [{ occ: 'iys@2027-01-10', text: 'I was tired.' }, { text: 'I was tired.' }],
  pause: [{ from: '2027-01-05', to: '2027-01-07' }, { from: '2027-01-05' }, { from: '2027-01-05', to: '7 Ocak' }],
  unpause: [{ from: '2027-01-05', to: '2027-01-07' }, { to: '2027-01-07' }],
  applied: [{ exam: 'iys-2027-02', undo: true }, { undo: true }],
  card: [{ w: 'abandon', ok: false }, { ok: true }, { w: null, ok: true }],
  card_known: [{ w: 'abandon' }, {}],
  card_fix: [{ w: 'abandon', tr: 'bırakmak' }, { tr: 'bırakmak' }, { w: 'abandon', tr: 5 }, { w: 'abandon', ex: null }, { w: 'abandon', col: [] }],
  word_add: [{ w: 'nudge', tr: 'dürtmek', ex: '' }, { w: 'nudge', ex: '' }, { w: 'nudge', tr: 'dürtmek' }],
  say: [{ s: 's1', mark: 'right', mode: 'voice', sec: 9 }, { mark: 'right' }, { s: 's1' }],
  say_add: [{ code: 'K7P2', items: [{ tr: 'Geç kalma.', en: 'Don\'t be late.', alts: [], note: '' }] }, { code: 'K7P2' }, { items: [null] }, { items: [{ tr: 'Geç kalma.', alts: [], note: '' }] }, { items: [{ en: 'Don\'t be late.', alts: [], note: '' }] },
    { items: [{ tr: 'Geç kalma.', en: 'Don\'t be late.', note: '' }] }, { items: [{ tr: 'Geç kalma.', en: 'Don\'t be late.', alts: [] }] }],
  capture: [{ tr: 'Otobüsü kaçırdım.' }, { tr: 3 }],
  capture_drop: [{ id: 'pc1-3' }, {}],
  captured: [{ code: null, items: [{ id: 'pc1-3', tr: 'Kaçırdım.', en: 'I missed it.', alts: ['I did miss it.'], note: '' }] }, { code: 'ABCD' }, { code: 'ABCD', items: [null] },
    { code: 'ABCD', items: [{ id: 'pc1-3', tr: 'Kaçırdım.', en: 'I missed it.', note: '' }] }],
  mistakes: [{ from: 'chat', items: [{ said: 'I am agree', fix: 'I agree', type: null, tip: '' }] }, { items: [] }, { from: 'chat' }, { from: 'chat', items: [{ said: 'I am agree', type: null, tip: '' }] },
    { from: 'chat', items: [{ said: 'I am agree', fix: 'I agree', type: 3, tip: '' }] }, { from: 'chat', items: [{ said: 'I am agree', fix: 'I agree', type: 'verb' }] }],
  chat: [{ topic: null, minutes: 22, turns: null, mode: 'voice', summary: null }, { minutes: 22, turns: null, mode: 'voice', summary: null }, { topic: 't1', minutes: '22', turns: 18, mode: 'voice', summary: null },
    { topic: 't1', minutes: 22, turns: 'çok', mode: 'voice', summary: null }, { topic: 't1', minutes: 22, turns: 18, summary: null }, { topic: 't1', minutes: 22, turns: 18, mode: 'text', summary: 3 }],
  talk: [{ topic: null, rounds: [{ seconds: 240, words: 300, talkMs: 220000, longPauses: 9 }, { seconds: 180, words: 0, talkMs: null, longPauses: null }], text: 'last summer' }, { topic: 't1', text: 'last summer' }, { topic: 't1', rounds: [null], text: '' },
    { topic: 't1', rounds: [{ seconds: 240, words: '300', talkMs: null, longPauses: null }], text: '' }, { topic: 't1', rounds: [{ seconds: 240, words: 300, longPauses: 9 }], text: '' }, { topic: 't1', rounds: [], text: null }, { rounds: [], text: '' }],
  oral: [{ set: null, answers: [{ id: 'o1-4', text: '', metrics: null, typed: true }, { id: 'o1-5', text: 'yes', metrics: { talkMs: 41000, longPauses: 2, longestMs: 2300 } }], better: { n: 2, text: 'Yes.' }, focus: ['Nedenini söyleyin.'] },
    { set: 'o1', better: null, focus: [] }, { set: 1, answers: [], better: null, focus: [] }, { answers: [], better: null, focus: [] }, { set: 'o1', answers: [null], better: null, focus: [] }, { set: 'o1', answers: [{ id: 'o1-1', metrics: null }], better: null, focus: [] },
    { set: 'o1', answers: [{ id: 'o1-1', text: 'yes', metrics: { talkMs: '41' } }], better: null, focus: [] }, { set: 'o1', answers: [], better: { n: 2 }, focus: [] }, { set: 'o1', answers: [], better: null }],
  write: [{ id: 'i1', kind: 'iys', text: 'I am agree.', revised: null, better: null, paper: false }, { kind: 'iys', text: 'I am agree.', revised: null, better: null, paper: false },
    { id: 'i1', kind: 'iys', revised: 'I agree.', better: 'I agree.', paper: false }, { id: 'i1', kind: 'iys', text: 'I am agree.', better: null, paper: false }, { id: 'i1', kind: 'iys', text: 'I am agree.', revised: null, better: 5, paper: false },
    { id: 'i1', text: 'I am agree.', revised: null, better: null, paper: true }, { id: 'i1', kind: 'iys', text: 'I am agree.', revised: null, better: null, paper: 'evet' }],
  listen: [{ id: 'u1', right: 3, total: 5, words: null }, { right: 3, total: 5, words: null }, { id: 'u1', right: '3', total: 5, words: null }, { id: 'u1', right: 3, words: null }, { id: 'u1', right: 3, total: 5 },
    { id: 'u1', right: 3, total: 5, words: { right: 8 } }],
  read: [{ id: 'i1', right: 4, total: 6, summary: 'Two sentences.' }, { id: 1, right: 4, total: 6, summary: '' }, { id: 'i1', right: '4', total: 6, summary: '' }, { id: 'i1', right: 4, summary: '' }, { id: 'i1', right: 4, total: 6 }],
  outside: [{ kind: 'dizi', minutes: 45 }, { kind: 'dizi', minutes: '45' }, { minutes: 45 }],
  outside_drop: [{ id: 'pc1-3' }, { id: 3 }],
  practice: [{ exam: 'iys', set: null, from: 0, right: null, total: null, minutes: 24.6, wrong: [] }, { exam: 'iys', set: 1, from: 0, right: 3, total: 5, minutes: 20 }, { exam: 'iys', set: 1, from: 0, right: '3', total: 5, minutes: 20, wrong: [] },
    { exam: 'iys', set: 'bir', from: 0, right: 3, total: 5, minutes: 20, wrong: [] }],
  level: [{ set: 'full', part: 'reading', level: 'B1+', detail: { texts: [{ id: 'r-b1-1', level: 'B1', right: 4 }] } }, { set: 'full', part: 'reading', level: 'B9', detail: { texts: [] } }, { set: 'full', part: 'okuma', level: 'B1', detail: { texts: [] } },
    { set: 'full', part: 'reading', level: 'B1', detail: {} }, { set: 'full', part: 'listening', level: 'B1' }, { set: 'full', part: 'vocab', level: 'B1', detail: { bands: {}, mixNawl: false } }, { set: 'full', part: 'writing', level: 'B1', detail: { answers: [] } }],
  level_manual: [{ part: 'vocab', level: 'B2' }, { part: 'vocab', level: '' }, { level: 'B2' }],
  setting: [{ key: 'newPerDay', value: 15 }, { key: 'newPerDay', value: 'çok' }, { key: 'voice', value: 3 }, { key: 'constructor', value: 1 }],
};

/** Üç sağlam kaydın yanına bunu koyar. @returns {[number, number]} alınan ve reddedilen kayıt sayısı */
function came(type, data) {
  const { events, skipped } = importAll(exportAll([...E, { ...ev(type, {}, '2027-01-05'), data }]));
  return [events.length, skipped];
}

test('a setting that holds a list is checked item by item', () => {
  const interests = (value) => came('setting', { key: 'interests', value });
  assert.deepEqual([interests([]), interests(['film', 'food'])], [[4, 0], [4, 0]]);
  for (const bad of ['film', {}, null, [3], undefined]) assert.deepEqual(interests(bad), [3, 1], JSON.stringify(bad));
  assert.deepEqual(came('setting', { key: 'csShare', value: ['film'] }), [3, 1]);
});

test('an amount left to the app is empty, other settings never are', () => {
  const kept = (key, value) => came('setting', { key, value })[1] === 0;
  assert.deepEqual([kept('newPerDay', null), kept('sayPerDay', null), kept('sayPerDay', 8), kept('weekHours', 4)], [true, true, true, true]);
  assert.deepEqual([kept('sayPerDay', 'çok'), kept('weekHours', null), kept('voice', null)], [false, false, false]);
});

test('a dictation comes with the words that were heard', () => {
  assert.deepEqual(came('listen', { id: 'u1', right: 3, total: 5, words: { right: 8, total: 9 } }), [4, 0]);
});

test('a record that would stop a screen never comes in, so the app always opens again', () => {
  for (const [type, [good, ...bad]] of Object.entries(RECORDS)) {
    assert.deepEqual(came(type, good), [4, 0], `${type} ${JSON.stringify(good)}`);
    for (const data of bad) assert.deepEqual(came(type, data), [3, 1], `${type} ${JSON.stringify(data)}`);
  }
  assert.deepEqual(came('gelecekteki', { x: 1 }), [4, 0], 'tanınmayan tür zarar vermez');
  assert.deepEqual(came('gelecekteki', null), [3, 1]);
  assert.deepEqual(came('__proto__', { x: 1 }), [4, 0]);
});

test('every record the app writes is known to the backup', async () => {
  const find = async (file, pattern) => [...(await readFile(file, 'utf8')).matchAll(pattern)].map((m) => m[1]);
  const screens = (await readdir('js/ui')).map((name) => find(`js/ui/${name}`, /record\('(\w+)'/g));
  const written = (await Promise.all([...screens, find('js/ui/capture.js', /change\('(\w+)'/g), find('js/core/drill.js', /type: '(\w+)'/g)])).flat();
  assert.ok(['card', 'card_known', 'capture_drop', 'level'].every((type) => written.includes(type)), 'arama bozulmuş');
  assert.deepEqual([...new Set(written)].filter((type) => !Object.hasOwn(RECORDS, type)), []);
});

test('a backup of a newer app version says so', () => {
  assert.deepEqual(importAll(exportAll(E).replace('"v":1', '"v":2')), { error: 'Bu yedek uygulamanın daha yeni bir sürümünden. Önce uygulamayı güncelleyin.' });
});
