// Gelişim ekranının sayıları.
import { addDays, dayOf, weekday } from './dates.js';
import { isSolid } from './srs.js';

/** @typedef {{total: number, voice: number, outside: number, byTask: {[task: string]: number}}} Week dakika */

/** @param {import('./events.js').Ev[]} events @param {string} monday @returns {Week} */
export function weekSummary(events, monday) {
  const sunday = addDays(monday, 6);
  const week = { total: 0, voice: 0, outside: 0, byTask: {} };
  for (const { type, ts, data } of events) {
    if (type !== 'task' && type !== 'outside') continue;
    const day = dayOf(ts);
    if (day < monday || day > sunday) continue;
    week.total += data.minutes;
    if (type === 'outside') { week.outside += data.minutes; continue; }
    week.voice += data.voice;
    week.byTask[data.task] = (week.byTask[data.task] ?? 0) + data.minutes;
  }
  return week;
}

/** İçinde bulunulan hafta sonda. @param {import('./events.js').Ev[]} events @param {string} day @param {number} count @returns {(Week & {monday: string})[]} */
export function lastWeeks(events, day, count) {
  const current = addDays(day, -((weekday(day) + 6) % 7));
  return Array.from({ length: count }, (_, i) => addDays(current, 7 * (i + 1 - count))).map((monday) => ({ monday, ...weekSummary(events, monday) }));
}

/** @param {Map<string, import('./srs.js').Card>} cards @returns {{learning: number, solid: number}} */
export function wordSummary(cards) {
  const learned = [...cards.values()].filter((c) => c.introduced && !c.known && !c.hidden);
  const solid = learned.filter(isSolid).length;
  return { learning: learned.length - solid, solid };
}
