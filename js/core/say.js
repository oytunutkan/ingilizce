// "Bunu İngilizce söyle" cümlelerinin sırası.
import { addDays, dayOf } from './dates.js';
import { LEVELS } from './level.js';

/**
 * @typedef {{id: string, dir: 'tr-en'|'en-tr', q: string, a: string, alts: string[], note: string,
 *   level: string|null, topic: 'cs'|'general'}} SayItem
 * @typedef {{due: string|null, closed: boolean, lastDay: string}} SayState
 */

/** @param {import('./events.js').Ev[]} events sıralı olaylar @returns {Map<string, SayState>} */
export function sayFrom(events) {
  const state = new Map();
  for (const { type, ts, data } of events) {
    if (type !== 'say') continue;
    const lastDay = dayOf(ts);
    const wrong = data.mark === 'wrong';
    state.set(data.s, { due: wrong ? addDays(lastDay, 1) : null, closed: !wrong, lastDay });
  }
  return state;
}

/**
 * Bugünün cümleleri: dönen yanlışlar, Yakala'dan gelenler, seviyeye en yakın yeniler; havuz biterse en eski cevaplananlar.
 * @param {{items: SayItem[], captured: SayItem[], state: Map<string, SayState>, day: string, count: number, level: string}} options
 * @returns {SayItem[]}
 */
export function pickSay({ items, captured, state, day, count, level }) {
  const all = [...captured, ...items];
  const by = (key) => (a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
  const isNew = (x) => !state.has(x.id);
  const distance = (x) => Math.abs(LEVELS.indexOf(x.level) - LEVELS.indexOf(level));

  const returning = all.filter((x) => state.get(x.id)?.due <= day).sort(by((x) => state.get(x.id).due));
  const fresh = items.filter(isNew).sort(by(distance));
  const oldest = all.filter((x) => state.get(x.id)?.closed && state.get(x.id).lastDay < day).sort(by((x) => state.get(x.id).lastDay));
  return [...returning, ...captured.filter(isNew), ...fresh, ...oldest].slice(0, count);
}
