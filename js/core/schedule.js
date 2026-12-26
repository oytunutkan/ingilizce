// Görev takvimi: hangi gün ne var, ne kaçtı, bilgisayar ne zaman kilitli.
import { addDays, at, dayLabel, dayOf, mondayOf, weekday } from './dates.js';

/**
 * `first` ilk günüdür, haftalık görevde ilk son tarihi; `last` son son tarihtir. Görevlerin süresi burada değil, `balance.js`tedir.
 * `exam` gününden sonra kaçan deneme artık istenmez. `voice` görev yalnızca sesli yapılınca biter.
 * `en` biten görevin ekrandaki İngilizce adıdır.
 * @typedef {{id: string, label: string, en: string, short: string, days?: number[], weekly?: boolean,
 *   first?: string, last?: string, exam?: string, voice?: boolean, pcOnly?: boolean}} Task
 * @typedef {{id: string, task: string, day: string}} Occ
 * @typedef {{occ: Occ, done: false|'full'|'short', on: string|null, minutes: number, short: boolean, nudge: string|null}} Row `on` bittiği gün, `minutes` göreve harcanan
 * @typedef {{id: string, label: string, open: string, close: string, late?: string, exam?: string, url: string}} Exam
 * @typedef {{tasks: Task[], start: string|null, done: Map<string, {kind: 'full'|'short', ts: number, minutes: number}[]>,
 *   unlocks: Set<string>, pauses: {from: string, to: string}[], applied: Set<string>}} Log
 */

/** @type {Task[]} */
export const TASKS = [
  { id: 'cards', label: 'Kartlar', en: 'Cards', days: [0, 1, 2, 3, 4, 5, 6], short: '5 kart' },
  { id: 'say', label: 'Bunu İngilizce söyle', en: 'Say it in English', days: [1, 2, 3, 4, 5, 6], short: '2 cümle' },
  { id: 'listen', label: 'Dinleme', en: 'Listening', days: [1, 3, 5], first: '2026-12-28', short: '1 dakikalık parça' },
  { id: 'chat', label: 'Yapay zekâ sohbeti', en: 'Conversation', weekly: true, first: '2027-01-03', short: '3 dakika anlatım', voice: true },
  { id: 'talk', label: '4/3/2 anlatım', en: '4/3/2 talk', weekly: true, first: '2027-01-03', short: '2 dakika', voice: true, pcOnly: true },
  { id: 'write', label: 'Yazma', en: 'Writing', weekly: true, first: '2027-01-03', short: '3 cümle', pcOnly: true },
  { id: 'oral', label: 'İYS konuşması', en: 'İYS speaking', weekly: true, first: '2027-01-03', last: '2027-02-21', exam: '2027-02-25', short: '1 soru', voice: true, pcOnly: true },
  { id: 'retell', label: '4/3/2 anlatım, ikinci konu', en: '4/3/2 talk, second topic', weekly: true, first: '2027-03-07', short: '2 dakika', voice: true, pcOnly: true },
  { id: 'read', label: 'Okuma', en: 'Reading', weekly: true, first: '2027-01-03', short: '5 dakikalık metin' },
  { id: 'iys', label: 'İYS denemesi', en: 'İYS practice', weekly: true, first: '2027-01-03', last: '2027-02-21', exam: '2027-02-25', short: '10 dakika', pcOnly: true },
  { id: 'yokdil', label: 'YÖKDİL denemesi', en: 'YÖKDİL practice', weekly: true, first: '2027-01-03', last: '2027-02-21', exam: '2027-02-28', short: '5 soru' },
];

const DAILY_SHORT_FROM = '20:00';
const WORK_DAYS = 4; // haftalık görev, haftasında en az bu kadar çalışma günü varsa istenir
const MAIL_DAYS = 14;
const PAUSE = { days: 14, window: 56 };

/** @param {import('./events.js').Ev[]} events sıralı olaylar @param {Task[]} [tasks] @returns {Log} */
export function logFrom(events, tasks = TASKS) {
  const log = { tasks, start: null, done: new Map(), unlocks: new Set(), pauses: [], applied: new Set() };
  for (const { type, ts, data } of events) {
    if (type === 'start') log.start ??= data.day;
    else if (type === 'task' && data.kind !== 'extra') log.done.set(data.occ, [...(log.done.get(data.occ) ?? []), { kind: data.kind, ts, minutes: data.minutes }]);
    else if (type === 'unlock') log.unlocks.add(`${data.occ}|${dayOf(ts)}`);
    else if (type === 'pause') log.pauses.push(data);
    else if (type === 'unpause') log.pauses = log.pauses.flatMap((p) => without(p, data));
    else if (type === 'applied' && data.undo) log.applied.delete(data.exam);
    else if (type === 'applied') log.applied.add(data.exam);
  }
  return log;
}

/** Günlerin `cut` dışında kalanı; bir, iki ya da sıfır parça. */
const without = ({ from, to }, cut) => [
  { from, to: to < cut.from ? to : addDays(cut.from, -1) },
  { from: from > cut.to ? from : addDays(cut.to, 1), to },
].filter((p) => p.from <= p.to);

const paused = (log, day) => log.pauses.some((p) => p.from <= day && day <= p.to);

/** İki gün arasındaki (ikisi de içinde) çalışma günleri: başlangıçtan önceki ve moladaki günler sayılmaz. */
function workDays(log, from, to) {
  let count = 0;
  for (let day = from; day <= to; day = addDays(day, 1)) if (day >= log.start && !paused(log, day)) count += 1;
  return count;
}

/** O gün süren molanın son günü; mola yoksa null. @param {Log} log @param {string} day @returns {string|null} */
export function pauseEnd(log, day) {
  if (!paused(log, day)) return null;
  let last = day;
  while (paused(log, addDays(last, 1))) last = addDays(last, 1);
  return last;
}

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
  if (task.first > day) return false;
  if (!task.weekly) return task.days.includes(weekday(day));
  return weekday(day) === 0 && (!task.last || day <= task.last) && workDays(log, mondayOf(day), day) >= WORK_DAYS;
}

const sundayOf = (day) => addDays(mondayOf(day), 6);

/** Şimdi başlayan bir oturumun hangi son tarihe sayılacağı. @param {number} ts @param {string} task @returns {string} */
export function occAt(ts, task) {
  const day = dayOf(ts);
  return `${task}@${TASKS.find((t) => t.id === task).weekly ? sundayOf(day) : day}`;
}

/** Çalış'tan başlayan oturumun sayılacağı görev: önce kaçan, sonra açık olan. null ise fazladan çalışmadır. @param {{ts: number, log: Log, task: string}} options @returns {string|null} */
export function aimOf({ ts, log, task }) {
  const missed = missedWeekly(log, dayOf(ts));
  if (missed?.task === task) return missed.id;
  const id = occAt(ts, task);
  const [, day] = id.split('@');
  return doneAs(log, id) !== 'full' && occurrences(log, day, day).some((o) => o.id === id) ? id : null;
}

/** Kısa sürüm günlük görevde 20.00'den, haftalıkta son günün başından sonra yeter. @param {string} id görevin kimliği @param {number} ts */
export function shortOpen(id, ts) {
  const [task, day] = id.split('@');
  return ts >= at(day, TASKS.find((t) => t.id === task).weekly ? '00:00' : DAILY_SHORT_FROM);
}

/** Bugün için önerilen haftalık görevler: açık olanlar kalan günlere bölünür, mola günleri sayılmaz. @param {Log} log @param {number} ts @returns {string[]} görevlerin kimlikleri */
export function suggestFor(log, ts) {
  const today = dayOf(ts);
  const sunday = sundayOf(today);
  if (paused(log, today)) return [];
  const week = occurrences(log, sunday, sunday).filter(weeklyIn(log)).map((o) => o.id);
  const open = week.filter((id) => !log.done.has(id));
  const doneToday = week.filter((id) => log.done.get(id)?.some((d) => dayOf(d.ts) === today)).length;
  return open.slice(0, Math.max(0, Math.ceil((open.length + doneToday) / workDays(log, today, sunday)) - doneToday));
}

/** @param {{ts: number, device: 'pc'|'phone', log: Log}} options @returns {{missed: Occ|null, locked: boolean, today: Row[], week: Row[]}} */
export function todayView({ ts, device, log }) {
  const today = dayOf(ts);
  const missed = missedWeekly(log, today);
  const weekly = weeklyIn(log);
  const yesterday = new Set(occurrences(log, addDays(today, -1), addDays(today, -1)).map((o) => o.id));
  const row = (occ) => {
    const done = doneAs(log, occ.id);
    const before = `${occ.task}@${addDays(today, -1)}`;
    const skipped = occ.task === 'cards' && !done && yesterday.has(before) && !log.done.has(before);
    const times = log.done.get(occ.id) ?? [];
    const minutes = times.reduce((sum, d) => sum + d.minutes, 0);
    return { occ, done, on: times.length ? dayOf(times.at(-1).ts) : null, minutes, short: !done && shortOpen(occ.id, ts), nudge: skipped ? 'Dün kaçtı: önce 5 kart' : null };
  };

  return {
    missed,
    locked: device === 'pc' && missed !== null && !log.unlocks.has(`${missed.id}|${today}`),
    today: occurrences(log, today, today).filter((o) => !weekly(o)).map(row),
    week: occurrences(log, today, sundayOf(today)).filter(weekly).map(row),
  };
}

const weeklyIn = (log) => (occ) => log.tasks.find((t) => t.id === occ.task).weekly;

function doneAs(log, id) {
  const kinds = (log.done.get(id) ?? []).map((d) => d.kind);
  return kinds.includes('full') ? 'full' : kinds.length ? 'short' : false;
}

/** En eski kaçan haftalık görev. Geç bitirilen bir görev, son tarihi o günden önce olan bütün kaçanları kapatır. */
function missedWeekly(log, today) {
  if (!log.start || paused(log, today)) return null;
  const past = occurrences(log, log.start, addDays(today, -1)).filter(weeklyIn(log));
  const lateDays = past.flatMap((o) => (log.done.get(o.id) ?? []).map((d) => dayOf(d.ts)).filter((d) => d > o.day));
  const closedBefore = lateDays.sort().at(-1) ?? '';
  const exam = (o) => log.tasks.find((t) => t.id === o.task).exam;
  return past.find((o) => !log.done.has(o.id) && o.day >= closedBefore && !(exam(o) && today >= exam(o))) ?? null;
}

/** Süresi açık sınav başvuruları. @param {Exam[]} exams @param {Log} log @param {string} day @returns {(Exam & {until: string, late: boolean})[]} */
export const openApplications = (exams, log, day) => exams
  .filter((x) => !log.applied.has(x.id) && x.open <= day && day <= (x.late ?? x.close))
  .map((x) => ({ ...x, until: day <= x.close ? x.close : x.late, late: day > x.close }));

/** Mola kuralı: art arda 56 günün en çok 14'ü. @param {Log} log @returns {string|null} hata metni */
export function pauseError(log, from, to) {
  if (to < from) return 'Molanın bitişi başlangıcından önce olamaz.';
  const days = new Set();
  for (const p of [...log.pauses, { from, to }]) for (let d = p.from; d <= p.to; d = addDays(d, 1)) days.add(d);
  const sorted = [...days].sort();
  const tooMany = sorted.some((d) => sorted.filter((x) => x >= d && x < addDays(d, PAUSE.window)).length > PAUSE.days);
  return tooMany ? 'Mola sekiz haftada en çok 14 gün olabilir.' : null;
}

/** En az üç kelimelik cümle sayısı. Cümle tırnakla ya da ayraçla kapanabilir, noktadan sonraki boşluk unutulmuş olabilir. @param {string} text @returns {number} */
export const countSentences = (text) => text
  .replace(/(\p{Ll}[.!?…]+["'”’)\]]*)(?=["'“‘(]?\p{Lu})/gu, '$1 ')
  .split(/[.!?…]+["'”’)\]]*(?=\s|$)|\n+/)
  .filter((s) => s.trim().split(/\s+/).length >= 3).length;

/**
 * Sunucunun 20.00'de bakacağı liste: önümüzdeki 14 günün bitmemiş görevleri ve yapılmamış başvurular.
 * @param {{ts: number, log: Log, exams: Exam[]}} options
 * @returns {{id: string, label: string, short: string|null, mail: string[]}[]}
 */
export function mailPlan({ ts, log, exams }) {
  const today = dayOf(ts);
  const tasks = occurrences(log, today, addDays(today, MAIL_DAYS - 1)).filter((o) => !log.done.has(o.id)).map((o) => {
    const { label, short } = log.tasks.find((t) => t.id === o.task);
    return { id: o.id, label, short, mail: [o.day] };
  });
  const applications = exams.filter((x) => !log.applied.has(x.id)).flatMap((x) => {
    const row = (note, mail) => ({ id: `basvuru:${x.id}`, label: `${x.label} (${note})`, short: null, mail });
    return [
      row(`son gün ${dayLabel(x.close)}`, [x.open, addDays(x.close, -2)]),
      ...(x.late ? [row(`geç başvuru, son gün ${dayLabel(x.late)}`, [addDays(x.late, -2)])] : []),
    ];
  });
  return [...tasks, ...applications];
}
