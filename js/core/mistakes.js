// Raporlardan gelen hatalar: hangileri alıştırmada sorulur, en sık hangileri yapılır.
import { dayOf, diffDays } from './dates.js';
import { sayFrom } from './say.js';

export const ERROR_TYPES = ['article', 'preposition', 'verb', 'tense', 'word choice', 'word order', 'literal translation'];
const ASKED_FOR = 21;
const RECENT = 28;
const COMMON_MAX = 3;

/** @typedef {{said: string, fix: string, type: string|null, tip: string}} Mistake */

/** Sözün kulağa gelen hâli; büyük harf ve noktalama duyulmaz. @param {string} text */
const heard = (text) => text.toLowerCase().replace(/’/g, "'").replace(/[^\p{L}\p{N}']+/gu, ' ').trim();

const reports = (events) => events.filter((e) => e.type === 'mistakes');

/** Cümle alıştırmasında sorulabilecek hatalar, yeni rapordan eskiye. Üç hafta içinde sırası gelmeyen düşer, bir kez sorulan kalır. @param {import('./events.js').Ev[]} events sıralı olaylar @param {string} day @returns {import('./say.js').SayItem[]} */
export function mistakeItems(events, day) {
  const asked = sayFrom(events);
  return reports(events).reverse().flatMap(({ id, ts, data }) => data.items
    .map(({ said, fix, tip }, i) => ({ id: `${id}/${i}`, dir: 'en-en', q: said, a: fix, alts: [], note: tip, level: null, topic: 'general' }))
    .filter((x) => heard(x.q) !== heard(x.a) && (asked.has(x.id) || diffDays(dayOf(ts), day) <= ASKED_FOR)));
}

/** Son dört haftanın en sık hata türleri ve son örnekleri. @param {import('./events.js').Ev[]} events sıralı olaylar @param {string} day @returns {{type: string, count: number, last: Mistake}[]} */
export function commonMistakes(events, day) {
  const made = reports(events).filter((e) => diffDays(dayOf(e.ts), day) < RECENT).flatMap((e) => e.data.items);
  return ERROR_TYPES
    .map((type) => made.filter((x) => x.type === type))
    .filter((list) => list.length)
    .sort((a, b) => b.length - a.length)
    .slice(0, COMMON_MAX)
    .map((list) => ({ type: list[0].type, count: list.length, last: list.at(-1) }));
}
