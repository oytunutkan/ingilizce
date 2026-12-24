// Gelişim ekranının sayıları.
import { addDays, dayOf, mondayOf } from './dates.js';
import { isSolid } from './srs.js';

/** @typedef {{total: number, voice: number, outside: number, byTask: {[task: string]: number}}} Week dakika */

const inWeek = (monday) => ({ ts }) => mondayOf(dayOf(ts)) === monday;

/** Süresi sayılan olaylar; silinen dış kayıtlar yoktur. */
function timed(events) {
  const dropped = new Set(events.filter((e) => e.type === 'outside_drop').map((e) => e.data.id));
  return events.filter((e) => e.type === 'task' || (e.type === 'outside' && !dropped.has(e.id)));
}

/** Haftanın uygulama dışında geçen süreleri, yeniden eskiye. @param {import('./events.js').Ev[]} events sıralı olaylar @param {string} monday @returns {{id: string, day: string, kind: string, minutes: number}[]} */
export const outsideEntries = (events, monday) => timed(events)
  .filter((e) => e.type === 'outside').filter(inWeek(monday)).map(({ id, ts, data }) => ({ id, day: dayOf(ts), ...data })).reverse();

/** @param {import('./events.js').Ev[]} events sıralı olaylar @param {string} monday @returns {Week} */
export function weekSummary(events, monday) {
  const week = { total: 0, voice: 0, outside: 0, byTask: {} };
  for (const { type, data } of timed(events).filter(inWeek(monday))) {
    week.total += data.minutes;
    if (type === 'outside') {
      week.outside += data.minutes;
      if (data.kind === 'konusma') week.voice += data.minutes;
    } else {
      week.voice += data.voice;
      week.byTask[data.task] = (week.byTask[data.task] ?? 0) + data.minutes;
    }
  }
  return week;
}

/** İçinde bulunulan hafta sonda; ilk çalışmadan önceki haftalar yoktur. @param {import('./events.js').Ev[]} events sıralı olaylar @param {string} day @param {number} count @returns {(Week & {monday: string})[]} */
export function lastWeeks(events, day, count) {
  const [first] = timed(events);
  if (!first) return [];
  return Array.from({ length: count }, (_, i) => addDays(mondayOf(day), 7 * (i + 1 - count)))
    .filter((monday) => monday >= mondayOf(dayOf(first.ts)))
    .map((monday) => ({ monday, ...weekSummary(events, monday) }));
}

/** Sınav denemelerinin sonuçları, yeniden eskiye. @param {import('./events.js').Ev[]} events sıralı olaylar */
export const practiceResults = (events) => events.filter((e) => e.type === 'practice').map(({ ts, data }) => ({ day: dayOf(ts), ...data })).reverse();

/** @param {Map<string, import('./srs.js').Card>} cards @returns {{learning: number, solid: number}} */
export function wordSummary(cards) {
  const learned = [...cards.values()].filter((c) => c.introduced && !c.known && !c.hidden);
  const solid = learned.filter(isSolid).length;
  return { learning: learned.length - solid, solid };
}
