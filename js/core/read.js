// Okuma: sırada hangi metinler var.
import { mixTopics } from './balance.js';
import { nearestFirst } from './level.js';
import { TASKS } from './schedule.js';

/** @typedef {{id: string, kind: 'iys'|'normal', level: string, topic: 'cs'|'general', title: string}} Text */

const { exam: EXAM } = TASKS.find((t) => t.id === 'iys');
const MINUTES = 15; // metin başına

/** Okunmuş metinler, eskiden yeniye; yeniden okunan bir kez daha geçer. @param {Text[]} index @param {import('./events.js').Ev[]} events @returns {Text[]} */
export const readTexts = (index, events) => events.filter((e) => e.type === 'read').flatMap((e) => index.find(({ id }) => id === e.data.id) ?? []);

/**
 * Bir oturumun metinleri, okuma seviyesine en yakınından. Sınava kadar iki metinden biri sınavdaki uzunluktadır, oturuma tek metin sığıyorsa da sırayla gelirler. O türden yenisi kalmadıysa öbürü, o da yoksa en eskisi gelir.
 * @param {{index: Text[], events: import('./events.js').Ev[], day: string, minutes: number, csShare: number, level: string}} choice @returns {string[]}
 */
export function nextTexts({ index, events, day, minutes, csShare, level }) {
  const before = readTexts(index, events);
  const lastTime = (text) => before.lastIndexOf(text);
  const count = Math.max(1, Math.floor(minutes / MINUTES));
  const long = day < EXAM && minutes >= MINUTES && (count > 1 || before.at(-1)?.kind !== 'iys');
  const chosen = [];
  const left = () => index.filter((text) => !chosen.includes(text));
  while (chosen.length < count && left().length) {
    const kind = long && !chosen.length ? 'iys' : 'normal';
    const fresh = left().filter((text) => lastTime(text) < 0);
    const wanted = fresh.filter((text) => text.kind === kind);
    const [next] = fresh.length
      ? mixTopics(nearestFirst(wanted.length ? wanted : fresh, level), [...before, ...chosen], csShare)
      : left().sort((a, b) => lastTime(a) - lastTime(b));
    chosen.push(next);
  }
  return chosen.map(({ id }) => id);
}
