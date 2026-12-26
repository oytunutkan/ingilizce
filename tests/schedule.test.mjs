import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { T, ev } from './_helpers.mjs';
import { TASKS, logFrom, openApplications, occurrences, occAt, aimOf, shortOpen, todayView, pauseEnd, pauseError, countSentences, mailPlan, suggestFor } from '../js/core/schedule.js';

const exams = JSON.parse(await readFile(new URL('../content/exams.json', import.meta.url), 'utf8'));
// Takvimin kuralları bu dört görevle denenir; sonradan eklenen görevler beklenenleri değiştirmez.
const OPEN = TASKS.filter(({ id }) => ['cards', 'say', 'iys', 'yokdil'].includes(id)).map((t) => (t.weekly ? { ...t, first: '2027-01-01' } : t));
const FIVE = 'I was tired last night. I did not open the app. Today I will finish it. My plan is simple now. I start with ten minutes.';

let events, log;
const add = (type, data, day, time) => { events.push(ev(type, data, day, time)); log = logFrom(events, OPEN); };
const V = (day, time, device = 'pc') => todayView({ ts: T(day, time), device, log });
const see = (...args) => { const v = V(...args); return [v.missed?.id ?? null, v.locked]; };
const row = (rows, task) => rows.find((r) => r.occ.task === task);
const done = (occ, kind, day, time) => add('task', { task: occ.split('@')[0], occ, kind, minutes: 10, voice: 0 }, day, time);
const idsBetween = (l, a, b, ...tasks) => occurrences(l, a, b).filter((o) => tasks.includes(o.task)).map((o) => o.id);

beforeEach(() => { events = []; add('start', { day: '2027-01-01' }, '2027-01-01'); });

test('the published calendar has a practice of each exam on eight Sundays, one for each set', () => {
  const published = logFrom([ev('start', { day: '2026-12-27' }, '2026-12-27')]);
  const days = (task) => occurrences(published, '2026-12-27', '2027-03-31').filter((o) => o.task === task).map((o) => o.day);
  const sundays = ['2027-01-03', '2027-01-10', '2027-01-17', '2027-01-24', '2027-01-31', '2027-02-07', '2027-02-14', '2027-02-21'];
  assert.deepEqual(days('yokdil'), sundays);
  assert.deepEqual(days('iys'), sundays);
  assert.deepEqual(days('oral'), sundays);
});

test('writing, the recorded talks and the exam practice are done on the computer', () => {
  assert.deepEqual(TASKS.filter((t) => t.pcOnly).map((t) => t.id), ['talk', 'write', 'oral', 'retell', 'iys']);
  assert.deepEqual(TASKS.filter((t) => t.voice).map((t) => t.id), ['chat', 'talk', 'oral', 'retell'], 'yalnızca sesli yapılınca biter');
});

test('the weekly conversation comes first in the week and goes on after the exams', () => {
  const published = logFrom([ev('start', { day: '2026-12-27' }, '2026-12-27')]);
  const week = (day) => todayView({ ts: T(day), device: 'pc', log: published }).week.map((r) => r.occ.id);
  assert.deepEqual(week('2027-01-06'), ['chat@2027-01-10', 'talk@2027-01-10', 'write@2027-01-10', 'oral@2027-01-10', 'read@2027-01-10', 'iys@2027-01-10', 'yokdil@2027-01-10']);
  assert.deepEqual(week('2027-06-16'), ['chat@2027-06-20', 'talk@2027-06-20', 'write@2027-06-20', 'retell@2027-06-20', 'read@2027-06-20']);
  assert.equal(occurrences(published, '2026-12-27', '2027-03-31').find((o) => o.task === 'retell').day, '2027-03-07', 'ikinci anlatım Mart\'ta başlar');
  assert.equal(occurrences(published, '2026-12-27', '2027-01-31').find((o) => o.task === 'chat').day, '2027-01-03');
});

test('listening comes on three days of the week, from its first day on', () => {
  const from = (first) => logFrom(events, TASKS.map((t) => (t.id === 'listen' ? { ...t, first } : t)));
  const days = (first) => occurrences(from(first), '2027-01-01', '2027-01-12').filter((o) => o.task === 'listen').map((o) => o.day);
  assert.deepEqual(days('2026-12-01'), ['2027-01-01', '2027-01-04', '2027-01-06', '2027-01-08', '2027-01-11']);
  assert.deepEqual(days('2027-01-06'), ['2027-01-06', '2027-01-08', '2027-01-11']);
  const { today, week } = todayView({ ts: T('2027-01-06', '20:00'), device: 'phone', log: from('2027-01-06') });
  assert.deepEqual(today.map((r) => [r.occ.id, r.short]), [['cards@2027-01-06', true], ['say@2027-01-06', true], ['listen@2027-01-06', true]]);
  assert.ok(week.every((r) => r.occ.task !== 'listen'));
  assert.equal(aimOf({ ts: T('2027-01-07'), log: from('2027-01-06'), task: 'listen' }), null, 'öbür günler fazladan sayılır');
});

test('short versions appear at 20:00, for weekly tasks on Sunday', () => {
  assert.equal(row(V('2027-01-05', '19:59').today, 'cards').short, false);
  assert.equal(row(V('2027-01-05', '20:00').today, 'cards').short, true);
  assert.equal(row(V('2027-01-09', '12:00').week, 'iys').short, false);
  assert.equal(row(V('2027-01-10', '00:01').week, 'iys').short, true);
});

test('an application is shown while it is open, then until its late date', () => {
  const shown = (day) => openApplications(exams, log, day).map((x) => [x.id, x.until, x.late]);
  assert.deepEqual(shown('2027-01-11'), []);
  assert.deepEqual(shown('2027-01-12'), [['yokdil-2027-1', '2027-01-20', false]]);
  assert.deepEqual(shown('2027-01-20'), [['yokdil-2027-1', '2027-01-20', false]]);
  assert.deepEqual(shown('2027-01-21'), [['yokdil-2027-1', '2027-01-28', true]]);
  assert.deepEqual(shown('2027-01-28'), [['yokdil-2027-1', '2027-01-28', true]]);
  assert.deepEqual(shown('2027-01-29'), []);
  assert.deepEqual(shown('2027-02-20'), [], 'geç başvurusu olmayan sınav kapanınca gider');
  add('applied', { exam: 'yokdil-2027-1' }, '2027-01-12');
  assert.deepEqual(shown('2027-01-13'), []);
  add('applied', { exam: 'yokdil-2027-1', undo: true }, '2027-01-13');
  assert.deepEqual(shown('2027-01-13').length, 1, 'yanlışlıkla işaretlenen başvuru geri gelir');
  assert.ok(mailPlan({ ts: T('2027-01-13'), log, exams }).some((x) => x.id === 'basvuru:yokdil-2027-1'));
});

test('a finished task remembers how it was done', () => {
  add('task', { task: 'cards', occ: 'cards@2027-01-05', kind: 'full', minutes: 9.4, voice: 0 }, '2027-01-05');
  add('task', { task: 'cards', occ: null, kind: 'extra', minutes: 5, voice: 0 }, '2027-01-05');
  assert.equal(row(V('2027-01-05', '13:00').today, 'cards').minutes, 9.4);
  assert.equal(row(V('2027-01-05', '13:00').today, 'say').minutes, 0);
  add('task', { task: 'say', occ: 'say@2027-01-05', kind: 'short', minutes: 2, voice: 1 }, '2027-01-05');
  add('task', { task: 'say', occ: 'say@2027-01-05', kind: 'full', minutes: 4, voice: 2 }, '2027-01-05');
  assert.equal(row(V('2027-01-05', '13:00').today, 'say').minutes, 6, 'kısa sürümden sonra tamamlanınca süreler toplanır');
});

test('a row says which day its task was done', () => {
  const on = () => row(V('2027-01-07', '13:00').week, 'iys').on;
  assert.equal(on(), null);
  done('iys@2027-01-10', 'short', '2027-01-05');
  assert.equal(on(), '2027-01-05');
  done('iys@2027-01-10', 'full', '2027-01-06');
  assert.equal(on(), '2027-01-06');
});

test('a session that began before 20:00 can still end as a short one', () => {
  assert.equal(shortOpen('cards@2027-01-05', T('2027-01-05', '19:59')), false);
  assert.equal(shortOpen('cards@2027-01-05', T('2027-01-06', '00:10')), true);
  assert.equal(shortOpen('iys@2027-01-10', T('2027-01-09', '23:59')), false);
  assert.equal(shortOpen('iys@2027-01-10', T('2027-01-12', '09:00')), true);
});

test('work chosen freely counts for the open task, otherwise it is extra', () => {
  const aim = (task, day, time) => aimOf({ ts: T(day, time), log, task });
  assert.equal(aim('cards', '2027-01-05'), 'cards@2027-01-05');
  assert.equal(aim('yokdil', '2027-01-05'), 'yokdil@2027-01-10');
  assert.equal(aim('say', '2027-01-10'), null, 'Pazar günü cümle görevi yok');
  assert.equal(aim('iys', '2027-01-11'), 'iys@2027-01-10', 'önce kaçan');
  assert.equal(aim('yokdil', '2027-01-11'), 'yokdil@2027-01-17', 'sırası gelmeyen kaçan ayrıca istenmez');
  done('cards@2027-01-05', 'short', '2027-01-05', '20:10');
  assert.equal(aim('cards', '2027-01-05', '21:00'), 'cards@2027-01-05', 'kısa sürüm tamamlanabilir');
  done('cards@2027-01-05', 'full', '2027-01-05', '21:30');
  assert.equal(aim('cards', '2027-01-05', '22:00'), null);
  assert.equal(aimOf({ ts: T('2026-12-31'), log: logFrom([]), task: 'cards' }), null, 'plan başlamadan');
});

test('a missed weekly task comes first, only the computer is locked', () => {
  assert.deepEqual(see('2027-01-11', '09:00'), ['iys@2027-01-10', true]);
  assert.deepEqual(see('2027-01-11', '09:00', 'phone'), ['iys@2027-01-10', false]);
  add('unlock', { occ: 'iys@2027-01-10', text: FIVE }, '2027-01-11', '09:05');
  assert.deepEqual(see('2027-01-11', '10:00'), ['iys@2027-01-10', false]);
  assert.deepEqual(see('2027-01-12', '10:00'), ['iys@2027-01-10', true]); // kilit yalnızca o gün için açıldı
  done('iys@2027-01-10', 'short', '2027-01-12', '10:30');
  assert.deepEqual(see('2027-01-12', '11:00'), [null, false]); // yokdil@2027-01-10 da kapandı
});

test('nothing is missed before the deadline day ends', () => {
  assert.deepEqual(see('2027-01-10', '23:59'), [null, false]);
});

test('only full sentences open the lock', () => {
  assert.equal(countSentences('Yes. I was late today. The bus did not come.'), 2);
  assert.equal(countSentences('It took 3.5 hours today'), 1);
  assert.equal(countSentences('I woke up early\nI made some coffee'), 2);
  assert.equal(countSentences('I was late. I agree.'), 1);
  assert.equal(countSentences('  '), 0);
  assert.equal(countSentences(FIVE), 5);
});

test('a sentence may end in a quotation, in a bracket or without a space after it', () => {
  const two = ['He said, "I am late." Then he left.', 'The town moved. People called it “the new town.”', 'The town moved… Nobody liked it…', 'The town moved (in 1990). Nobody liked it (at first.)',
    'The town moved.Nobody liked it.', 'He said, “I am late.”Then he left.', 'He left early.“Come home now,” she said.', 'The town moved."Nobody liked it," she said.'];
  for (const text of two) assert.equal(countSentences(text), 2, text);
  for (const text of ['Dr. Smith moved the town.', 'We use Node.js in the U.S.A every day.', 'It cost 3.5 million dollars.']) assert.equal(countSentences(text), 1, text);
});

test('three weeks away leaves one task, not a pile', () => {
  const v = V('2027-01-27', '09:00');
  assert.equal(v.missed.id, 'iys@2027-01-10');
  assert.deepEqual(v.today.map((r) => r.occ.task), ['cards', 'say']);
  assert.equal(v.today[0].nudge, 'Dün kaçtı: önce 5 kart');
  assert.equal(v.today[1].nudge, null); // çeviri devretmez
});

test('finishing a task on time does not close an older missed one', () => {
  done('yokdil@2027-01-17', 'full', '2027-01-13');
  assert.equal(V('2027-01-13', '18:00').missed.id, 'iys@2027-01-10');
  assert.equal(V('2027-01-18', '09:00').missed.id, 'iys@2027-01-10');
});

test('exam practice is not demanded after the exam', () => {
  done('iys@2027-01-10', 'full', '2027-02-20'); // geç bitti, ondan öncekiler kapandı
  assert.deepEqual(see('2027-02-22', '09:00'), ['iys@2027-02-21', true]);
  assert.deepEqual(see('2027-02-25', '07:00'), ['yokdil@2027-02-21', true]); // İYS sabahı
  assert.deepEqual(see('2027-03-01', '09:00'), [null, false]);
});

test('the nudge follows yesterday and leaves once the cards are done', () => {
  assert.equal(row(V('2027-01-01', '12:00').today, 'cards').nudge, null); // ilk gün: dün yoktu
  done('cards@2027-01-04', 'short', '2027-01-04', '23:58');
  assert.equal(row(V('2027-01-05', '09:00').today, 'cards').nudge, null);
  assert.equal(row(V('2027-01-06', '09:00').today, 'cards').nudge, 'Dün kaçtı: önce 5 kart');
  done('cards@2027-01-06', 'full', '2027-01-06', '10:00');
  assert.equal(row(V('2027-01-06', '20:30').today, 'cards').nudge, null);
});

test('a row shows how the task was done, more practice does not count as done', () => {
  const cards = (day) => { const { done: d, short } = row(V(day, '20:30').today, 'cards'); return [d, short]; };
  done('cards@2027-01-05', 'extra', '2027-01-05');
  assert.deepEqual(cards('2027-01-05'), [false, true]);
  done('cards@2027-01-05', 'short', '2027-01-05');
  assert.deepEqual(cards('2027-01-05'), ['short', false]);
  done('cards@2027-01-05', 'full', '2027-01-05');
  done('cards@2027-01-05', 'short', '2027-01-05');
  assert.deepEqual(cards('2027-01-05'), ['full', false]);
});

test('weekly tasks run from their first day to the last Sunday before the exams', () => {
  assert.deepEqual(idsBetween(log, '2027-02-15', '2027-03-07', 'iys', 'yokdil'), ['iys@2027-02-21', 'yokdil@2027-02-21']);
  const from = (first) => logFrom(events, TASKS.map((t) => (t.weekly ? { ...t, first } : t)));
  assert.deepEqual(idsBetween(from('2027-02-14'), '2027-01-04', '2027-02-28', 'iys'), ['iys@2027-02-14', 'iys@2027-02-21']);
});

test('the first weekly deadline leaves at least three days', () => {
  const start = (day) => logFrom([ev('start', { day }, day)], OPEN);
  assert.deepEqual(idsBetween(start('2027-01-01'), '2027-01-01', '2027-01-10', 'iys'), ['iys@2027-01-10']); // Cuma
  assert.deepEqual(idsBetween(start('2026-12-31'), '2026-12-31', '2027-01-10', 'iys'), ['iys@2027-01-03', 'iys@2027-01-10']); // Perşembe
});

test('days before the start hold no tasks', () => {
  assert.deepEqual(occurrences(log, '2026-12-28', '2027-01-02').map((o) => o.id),
    ['cards@2027-01-01', 'say@2027-01-01', 'cards@2027-01-02', 'say@2027-01-02']);
  log = logFrom([], OPEN);
  assert.deepEqual(V('2027-01-11', '09:00'), { missed: null, locked: false, today: [], week: [] });
});

test('the earliest start counts when both devices sent one', () => {
  log = logFrom([ev('start', { day: '2027-01-02' }, '2027-01-02'), ev('start', { day: '2027-01-05' }, '2027-01-05', '12:00', 'tel1')], OPEN);
  assert.equal(log.start, '2027-01-02');
});

test('Sunday has cards but no sentences', () => {
  assert.deepEqual(V('2027-01-10', '12:00').today.map((r) => r.occ.task), ['cards']);
});

test('pause is at most 14 days in eight weeks and removes tasks', () => {
  assert.equal(pauseError(log, '2027-01-10', '2027-01-23'), null);
  assert.equal(pauseError(log, '2027-01-10', '2027-01-24'), 'Mola sekiz haftada en çok 14 gün olabilir.');
  assert.equal(pauseError(log, '2027-01-10', '2027-01-09'), 'Molanın bitişi başlangıcından önce olamaz.');
  add('pause', { from: '2027-01-10', to: '2027-01-23' }, '2027-01-08');
  assert.deepEqual(occurrences(log, '2027-01-10', '2027-01-23'), []);
  assert.equal(pauseError(log, '2027-03-06', '2027-03-06'), 'Mola sekiz haftada en çok 14 gün olabilir.'); // 10 Ocak'la aynı sekiz hafta
  assert.equal(pauseError(log, '2027-03-07', '2027-03-07'), null);
  assert.equal(pauseError(log, '2027-01-12', '2027-01-15'), null); // zaten moladaki günler ikinci kez sayılmaz
});

test('a pause can be ended early or taken back, the days are free again', () => {
  add('pause', { from: '2027-01-12', to: '2027-01-25' }, '2027-01-10');
  assert.deepEqual([pauseEnd(log, '2027-01-11'), pauseEnd(log, '2027-01-12'), pauseEnd(log, '2027-01-25')], [null, '2027-01-25', '2027-01-25']);
  add('unpause', { from: '2027-01-15', to: '2027-01-25' }, '2027-01-15');
  assert.deepEqual(log.pauses, [{ from: '2027-01-12', to: '2027-01-14' }]);
  assert.deepEqual(idsBetween(log, '2027-01-14', '2027-01-15', 'cards'), ['cards@2027-01-15']);
  assert.equal(pauseError(log, '2027-02-01', '2027-02-11'), null, 'kullanılmayan günler hakka geri döner');
  add('pause', { from: '2027-01-20', to: '2027-01-21' }, '2027-01-15');
  add('unpause', { from: '2027-01-20', to: '2027-01-21' }, '2027-01-16');
  assert.deepEqual(log.pauses, [{ from: '2027-01-12', to: '2027-01-14' }]);
});

test('ending a pause early leaves a later one as it is', () => {
  add('pause', { from: '2027-01-05', to: '2027-01-07' }, '2027-01-05');
  add('pause', { from: '2027-01-12', to: '2027-01-13' }, '2027-01-05');
  add('unpause', { from: '2027-01-06', to: '2027-01-07' }, '2027-01-06');
  assert.deepEqual(log.pauses, [{ from: '2027-01-05', to: '2027-01-05' }, { from: '2027-01-12', to: '2027-01-13' }]);
});

test('pauses that touch each other end together', () => {
  add('pause', { from: '2027-01-05', to: '2027-01-07' }, '2027-01-05');
  add('pause', { from: '2027-01-08', to: '2027-01-09' }, '2027-01-07');
  assert.equal(pauseEnd(log, '2027-01-06'), '2027-01-09');
});

test('the lock waits while a pause lasts', () => {
  add('pause', { from: '2027-01-12', to: '2027-01-13' }, '2027-01-12');
  assert.deepEqual(see('2027-01-13', '09:00'), [null, false]);
  assert.deepEqual(see('2027-01-14', '09:00'), ['iys@2027-01-10', true]);
});

test('a session belongs to the day it began', () => {
  assert.equal(occAt(T('2027-01-05', '23:55'), 'cards'), 'cards@2027-01-05');
  assert.equal(occAt(T('2027-01-05', '23:55'), 'iys'), 'iys@2027-01-10');
  assert.equal(occAt(T('2027-01-10', '22:00'), 'iys'), 'iys@2027-01-10');
});

test('mail plan: 14 days of tasks, every exam application', () => {
  const m = mailPlan({ ts: T('2027-01-10', '09:00'), log, exams });
  const exam = (id) => m.find((x) => x.id === 'basvuru:' + id);
  assert.deepEqual([exam('yokdil-2027-1').label, exam('yokdil-2027-1').mail], ['YÖKDİL başvurusu (son gün 20 Ocak)', ['2027-01-12', '2027-01-18']]);
  assert.deepEqual(exam('iys-2027-02').mail, ['2027-02-08', '2027-02-17']);
  assert.deepEqual(exam('odtu-yl-2027').mail, ['2027-03-01', '2027-03-24']);
  const days = m.filter((x) => !x.id.startsWith('basvuru:')).flatMap((x) => x.mail);
  assert.deepEqual([days[0], days.at(-1)], ['2027-01-10', '2027-01-23']);
  assert.ok(days.every((d) => d >= '2027-01-10' && d <= '2027-01-23'));
  assert.deepEqual(m.find((x) => x.id === 'iys@2027-01-17'), { id: 'iys@2027-01-17', label: 'İYS denemesi', short: '10 dakika', mail: ['2027-01-17'] });
});

test('an application nobody made gets a last mail before its late date', () => {
  const late = () => mailPlan({ ts: T('2027-01-21'), log, exams }).filter((x) => x.id.startsWith('basvuru:') && x.mail.includes('2027-01-26'));
  assert.deepEqual(late(), [{ id: 'basvuru:yokdil-2027-1', label: 'YÖKDİL başvurusu (geç başvuru, son gün 28 Ocak)', short: null, mail: ['2027-01-26'] }]);
  add('applied', { exam: 'yokdil-2027-1' }, '2027-01-19');
  assert.deepEqual(late(), []);
});

test('finished tasks and sent applications leave the mail plan', () => {
  done('cards@2027-01-10', 'short', '2027-01-10', '08:00');
  done('yokdil@2027-01-10', 'extra', '2027-01-10', '08:30');
  add('applied', { exam: 'yokdil-2027-1' }, '2027-01-10', '08:45');
  const ids = mailPlan({ ts: T('2027-01-10', '09:00'), log, exams }).map((x) => x.id);
  assert.deepEqual(ids.filter((id) => id.endsWith('2027-01-10')), ['iys@2027-01-10', 'yokdil@2027-01-10']);
  assert.deepEqual(ids.filter((id) => id.startsWith('basvuru:')), ['basvuru:iys-2027-02', 'basvuru:odtu-yl-2027']);
});

test('applications are in the plan even before the first task', () => {
  const m = mailPlan({ ts: T('2026-12-28'), log: logFrom([], OPEN), exams });
  assert.equal(m.length, 4, 'üç başvuru ve YÖKDİL\'in geç başvurusu');
});

// Haftalık öneri yedi görevle denenir; sonradan eklenen görevler beklenenleri değiştirmez.
const SEVEN = ['chat', 'talk', 'write', 'oral', 'read', 'iys', 'yokdil'].map((id) => ({ id, label: id, en: id, weekly: true, first: '2027-01-03', short: '' }));
const START = ev('start', { day: '2027-01-01' }, '2027-01-01');
/** 11-17 Ocak haftası; `finished` biten görevler: [görev, gün]. */
const week = (...finished) => logFrom([START, ...finished.map(([task, day]) => ev('task', { task, occ: `${task}@2027-01-17`, kind: 'full', minutes: 25, voice: 0 }, day))], SEVEN);
const suggested = (day, log) => suggestFor(log, T(day, '10:00')).map((id) => id.split('@')[0]);

test('the weekly tasks still open are spread over the days left', () => {
  const [monday, thursday, sunday] = ['2027-01-11', '2027-01-14', '2027-01-17'];
  assert.deepEqual(suggestFor(week(), T(monday)), ['chat@2027-01-17']);
  assert.deepEqual(suggested(monday, week(['chat', monday])), [], 'günün işi bitti');
  assert.deepEqual(suggested(monday, week(['chat', monday], ['talk', monday])), [], 'fazlası da yapıldı');
  assert.deepEqual(suggested(thursday, week(['chat', monday])), ['talk', 'write']);
  assert.deepEqual(suggested(thursday, week(['chat', monday], ['write', thursday])), ['talk'], 'öbürü bugün yapıldı');
  assert.deepEqual(suggested(sunday, week(['chat', monday])), ['talk', 'write', 'oral', 'read', 'iys', 'yokdil']);
  assert.deepEqual(suggested(sunday, week(['chat', monday], ['talk', sunday])), ['write', 'oral', 'read', 'iys', 'yokdil']);
});

test('a short version closes the task for the suggestion too', () => {
  const log = logFrom([START, ev('task', { task: 'chat', occ: 'chat@2027-01-17', kind: 'short', minutes: 3, voice: 3 }, '2027-01-11')], SEVEN);
  assert.deepEqual(suggested('2027-01-12', log), ['talk']);
});

test('days off are not counted as days left, and nothing is suggested on them', () => {
  const log = { ...week(), pauses: [{ from: '2027-01-12', to: '2027-01-14' }] };
  assert.deepEqual(suggested('2027-01-11', log), ['chat', 'talk'], 'yedi görev dört güne');
  assert.deepEqual(suggested('2027-01-13', log), []);
  assert.deepEqual(suggested('2027-01-15', log), ['chat', 'talk', 'write']);
});

test('a week that is mostly a break asks for no weekly tasks', () => {
  const log = (...pauses) => ({ ...week(), pauses: pauses.map(([from, to]) => ({ from, to })) });
  const asked = (l) => idsBetween(l, '2027-01-17', '2027-01-17', 'chat');
  assert.deepEqual(asked(log(['2027-01-11', '2027-01-13'])), ['chat@2027-01-17'], 'dört çalışma günü yeter');
  assert.deepEqual(asked(log(['2027-01-11', '2027-01-14'])), []);
  assert.deepEqual(asked(log(['2027-01-11', '2027-01-12'], ['2027-01-15', '2027-01-16'])), [], 'bölünmüş mola da sayılır');

  const back = log(['2027-01-02', '2027-01-15']); // cumartesi dönen, yedi görevi iki güne sıkıştırmaz
  assert.deepEqual(suggested('2027-01-16', back), []);
  assert.equal(aimOf({ ts: T('2027-01-16'), log: back, task: 'chat' }), null, 'yapılan fazladan sayılır');
  assert.equal(todayView({ ts: T('2027-01-18'), device: 'pc', log: back }).missed, null);
});

test('a week without weekly tasks suggests nothing', () => {
  assert.deepEqual(suggestFor(logFrom([START], SEVEN.map((t) => ({ ...t, first: '2027-02-07' }))), T('2027-01-11')), []);
});
