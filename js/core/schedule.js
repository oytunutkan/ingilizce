// Görev takvimi: hangi gün ne var, ne kaçtı, bilgisayar ne zaman kilitli.
import { addDays, at, dayLabel, dayOf, weekday } from './dates.js';

/**
 * Haftalık görevde `first` ilk, `last` son son tarihtir; `first` null ise görev hiç oluşmaz.
 * `exam` gününden sonra kaçan deneme artık istenmez.
 * @typedef {{id: string, label: string, minutes: number, short: string, days?: number[], weekly?: boolean,
 *   first?: string|null, last?: string, exam?: string, pcOnly?: boolean}} Task
 * @typedef {{id: string, task: string, day: string}} Occ
 * @typedef {{occ: Occ, done: false|'full'|'short', short: boolean, nudge: string|null}} Row
 * @typedef {{tasks: Task[], start: string|null, done: Map<string, {kind: 'full'|'short', ts: number}[]>,
 *   unlocks: Set<string>, pauses: {from: string, to: string}[], applied: Set<string>}} Log
 */

/** @type {Task[]} */
export const TASKS = [
  { id: 'cards', label: 'Kartlar', days: [0, 1, 2, 3, 4, 5, 6], minutes: 10, short: '5 kart' },
  { id: 'say', label: 'Bunu İngilizce söyle', days: [1, 2, 3, 4, 5, 6], minutes: 5, short: '2 cümle' },
  { id: 'iys', label: 'İYS denemesi', weekly: true, first: null, last: '2027-02-21', exam: '2027-02-25', minutes: 30, short: '10 dakika', pcOnly: true },
  { id: 'yokdil', label: 'YÖKDİL denemesi', weekly: true, first: null, last: '2027-02-21', exam: '2027-02-28', minutes: 30, short: '5 soru' },
];

const DAILY_SHORT_FROM = '20:00';
const FIRST_WEEKLY_AFTER = 3;
const MAIL_DAYS = 14;
const PAUSE = { days: 14, window: 56 };

/** @param {import('./events.js').Ev[]} events sıralı olaylar @param {Task[]} [tasks] @returns {Log} */
export function logFrom(events, tasks = TASKS) {
  const log = { tasks, start: null, done: new Map(), unlocks: new Set(), pauses: [], applied: new Set() };
  for (const { type, ts, data } of events) {
    if (type === 'start') log.start ??= data.day;
    else if (type === 'task' && data.kind !== 'extra') log.done.set(data.occ, [...(log.done.get(data.occ) ?? []), { kind: data.kind, ts }]);
    else if (type === 'unlock') log.unlocks.add(`${data.occ}|${dayOf(ts)}`);
    else if (type === 'pause') log.pauses.push(data);
    else if (type === 'applied') log.applied.add(data.exam);
  }
  return log;
}

const paused = (log, day) => log.pauses.some((p) => p.from <= day && day <= p.to);

/** İki gün arasında (ikisi de içinde) son tarihi gelen görevler. @param {Log} log @returns {Occ[]} */
export function occurrences(log, from, to) {
  const out = [];
  if (!log.start) return out;
  for (let day = from > log.start ? from : log.start; day <= to; day = addDays(day, 1)) {
    if (paused(log, day)) continue;
    for (const task of log.tasks) if (isDue(log, task, day)) out.push({ id: `${task.id}@${day}`, task: task.id, day });
  }
  return out;
}

function isDue(log, task, day) {
  if (!task.weekly) return task.days.includes(weekday(day));
  return weekday(day) === 0 && task.first !== null && day >= task.first && day <= task.last
    && day >= addDays(log.start, FIRST_WEEKLY_AFTER);
}

const sundayOf = (day) => addDays(day, (7 - weekday(day)) % 7);

/** Şimdi başlayan bir oturumun hangi son tarihe sayılacağı. @param {number} ts @param {string} task @returns {string} */
export function occAt(ts, task) {
  const day = dayOf(ts);
  return `${task}@${TASKS.find((t) => t.id === task).weekly ? sundayOf(day) : day}`;
}

/** @param {{ts: number, device: 'pc'|'phone', log: Log}} options @returns {{missed: Occ|null, locked: boolean, today: Row[], week: Row[]}} */
export function todayView({ ts, device, log }) {
  const today = dayOf(ts);
  const weekly = (occ) => log.tasks.find((t) => t.id === occ.task).weekly;
  const missed = missedWeekly(log, today, weekly);

  const evening = ts >= at(today, DAILY_SHORT_FROM);
  const yesterday = new Set(occurrences(log, addDays(today, -1), addDays(today, -1)).map((o) => o.id));
  const row = (occ, short) => {
    const done = doneAs(log, occ.id);
    const before = `${occ.task}@${addDays(today, -1)}`;
    const skipped = occ.task === 'cards' && !done && yesterday.has(before) && !log.done.has(before);
    return { occ, done, short: !done && short, nudge: skipped ? 'Dün kaçtı: önce 5 kart' : null };
  };

  return {
    missed,
    locked: device === 'pc' && missed !== null && !log.unlocks.has(`${missed.id}|${today}`),
    today: occurrences(log, today, today).filter((o) => !weekly(o)).map((o) => row(o, evening)),
    week: occurrences(log, today, sundayOf(today)).filter(weekly).map((o) => row(o, o.day === today)),
  };
}

function doneAs(log, id) {
  const kinds = (log.done.get(id) ?? []).map((d) => d.kind);
  return kinds.includes('full') ? 'full' : kinds.length ? 'short' : false;
}

/** En eski kaçan haftalık görev. Geç bitirilen bir görev, son tarihi o günden önce olan bütün kaçanları kapatır. */
function missedWeekly(log, today, weekly) {
  if (!log.start || paused(log, today)) return null;
  const past = occurrences(log, log.start, addDays(today, -1)).filter(weekly);
  const lateDays = past.flatMap((o) => (log.done.get(o.id) ?? []).map((d) => dayOf(d.ts)).filter((d) => d > o.day));
  const closedBefore = lateDays.sort().at(-1) ?? '';
  const exam = (o) => log.tasks.find((t) => t.id === o.task).exam;
  return past.find((o) => !log.done.has(o.id) && o.day >= closedBefore && !(exam(o) && today >= exam(o))) ?? null;
}

/** Mola kuralı: art arda 56 günün en çok 14'ü. @param {Log} log @returns {string|null} hata metni */
export function pauseError(log, from, to) {
  if (to < from) return 'Molanın bitişi başlangıcından önce olamaz.';
  const days = new Set();
  for (const p of [...log.pauses, { from, to }]) for (let d = p.from; d <= p.to; d = addDays(d, 1)) days.add(d);
  const sorted = [...days].sort();
  const tooMany = sorted.some((d) => sorted.filter((x) => x >= d && x < addDays(d, PAUSE.window)).length > PAUSE.days);
  return tooMany ? 'Mola sekiz haftada en çok 14 gün olabilir.' : null;
}

/** En az üç kelimelik cümle sayısı. @param {string} text @returns {number} */
export const countSentences = (text) =>
  text.split(/[.!?]+(?=\s|$)|\n+/).filter((s) => s.trim().split(/\s+/).length >= 3).length;

/**
 * Sunucunun 20.00'de bakacağı liste: önümüzdeki 14 günün bitmemiş görevleri ve yapılmamış başvurular.
 * @param {{ts: number, log: Log, exams: {id: string, label: string, open: string, close: string}[]}} options
 * @returns {{id: string, label: string, short: string|null, mail: string[]}[]}
 */
export function mailPlan({ ts, log, exams }) {
  const today = dayOf(ts);
  const tasks = occurrences(log, today, addDays(today, MAIL_DAYS - 1)).filter((o) => !log.done.has(o.id)).map((o) => {
    const { label, short } = log.tasks.find((t) => t.id === o.task);
    return { id: o.id, label, short, mail: [o.day] };
  });
  const applications = exams.filter((x) => !log.applied.has(x.id)).map((x) => ({
    id: `basvuru:${x.id}`, label: `${x.label} (son gün ${dayLabel(x.close)})`, short: null, mail: [x.open, addDays(x.close, -2)],
  }));
  return [...tasks, ...applications];
}
