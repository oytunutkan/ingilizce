// "Bunu İngilizce söyle" cümlelerinin sırası.
import { addDays, dayOf } from './dates.js';
import { LEVELS } from './level.js';

const MISTAKES_A_DAY = 2;
const MISTAKE_AGAIN = 7; // düzeltilen hata bir hafta sonra bir kez daha sorulur

/**
 * `en-en`: kullanıcının kendi hatalı cümlesi ve doğrusu.
 * @typedef {{id: string, dir: 'tr-en'|'en-tr'|'en-en', q: string, a: string, alts: string[], note: string,
 *   level: string|null, topic: 'cs'|'general'}} SayItem
 * @typedef {{due: string|null, closed: boolean, lastDay: string, right: number}} SayState `right`: son yanlıştan sonraki doğru sayısı
 */

/** @param {import('./events.js').Ev[]} events sıralı olaylar @returns {Map<string, SayState>} */
export function sayFrom(events) {
  const state = new Map();
  for (const { type, ts, data } of events) {
    if (type !== 'say') continue;
    const lastDay = dayOf(ts);
    const wrong = data.mark === 'wrong';
    state.set(data.s, { due: wrong ? addDays(lastDay, 1) : null, closed: !wrong, lastDay, right: wrong ? 0 : (state.get(data.s)?.right ?? 0) + 1 });
  }
  return state;
}

/**
 * Bugünün cümleleri: dönen yanlışlar, günün hataları, Yakala'dan gelenler, seviyeye en yakın yeniler; havuz biterse en eski cevaplananlar.
 * @param {{items: SayItem[], captured: SayItem[], mistakes?: SayItem[], state: Map<string, SayState>, day: string, count: number, level: string}} options
 * @returns {SayItem[]}
 */
export function pickSay({ items, captured, mistakes = [], state, day, count, level }) {
  const all = [...captured, ...items];
  const by = (key) => (a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
  const isNew = (x) => !state.has(x.id);
  const isDue = (x) => state.get(x.id)?.due <= day;
  const lastDay = (x) => state.get(x.id).lastDay;
  const distance = (x) => Math.abs(LEVELS.indexOf(x.level) - LEVELS.indexOf(level));

  const again = mistakes.filter((x) => state.get(x.id)?.right === 1 && addDays(lastDay(x), MISTAKE_AGAIN) <= day).sort(by(lastDay));
  const room = MISTAKES_A_DAY - mistakes.filter((x) => state.get(x.id)?.lastDay === day).length;
  const drills = [...mistakes.filter(isDue), ...again, ...mistakes.filter(isNew)].slice(0, Math.max(0, room));

  const returning = [...drills, ...all].filter(isDue).sort(by((x) => state.get(x.id).due));
  const fresh = items.filter(isNew).sort(by(distance));
  const oldest = all.filter((x) => state.get(x.id)?.closed && lastDay(x) < day).sort(by(lastDay));
  return [...new Set([...returning, ...drills, ...captured.filter(isNew), ...fresh, ...oldest])].slice(0, count);
}
