// "Bunu İngilizce söyle" cümlelerinin sırası.
import { mixTopics } from './balance.js';
import { addDays, dayOf } from './dates.js';
import { LEVELS } from './level.js';

const MISTAKES_A_DAY = 2;
const MISTAKE_AGAIN = 7; // düzeltilen hata bir hafta sonra bir kez daha sorulur
const FEW = 10;
const RECENT = 40;

/**
 * `en-en`: kullanıcının kendi hatalı cümlesi ve doğrusu.
 * @typedef {{id: string, dir: 'tr-en'|'en-tr'|'en-en', q: string, a: string, alts: string[], note: string,
 *   level: string|null, topic: 'cs'|'general'}} SayItem `level` null: kullanıcının kendi seviyesinde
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

/** Bir yapay zekâ aracından istenen cümleler, hazır cümlelerin biçiminde. @param {import('./events.js').Ev[]} events @returns {SayItem[]} */
export const addedItems = (events) => events.filter((e) => e.type === 'say_add').flatMap(({ id, data }) =>
  data.items.map(({ tr, en, alts, note }, i) => ({ id: `${id}/${i}`, dir: 'tr-en', q: tr, a: en, alts, note, level: null, topic: 'general' })));

/** Hiç sorulmamış cümle azaldıysa kaç tane kaldığı, azalmadıysa null. @param {SayItem[]} items hazır cümleler @param {import('./events.js').Ev[]} events @returns {number|null} */
export function fewLeft(items, events) {
  const asked = sayFrom(events);
  const left = [...items, ...addedItems(events)].filter((x) => !asked.has(x.id)).length;
  return left < FEW ? left : null;
}

/** Son söylenen cümlelerin İngilizcesi, yeniden eskiye; yenileri istenirken tekrar gelmesinler. @param {SayItem[]} items hazır cümleler @param {import('./events.js').Ev[]} events @returns {string[]} */
export function recentSentences(items, events) {
  const known = new Map([...items, ...addedItems(events)].map((x) => [x.id, x.dir === 'en-tr' ? x.q : x.a]));
  const said = new Set(events.filter((e) => e.type === 'say').map((e) => e.data.s).reverse());
  return [...said].filter((id) => known.has(id)).slice(0, RECENT).map((id) => known.get(id));
}

/** Bir günün yeni cümleleri, konuların payına göre tek tek seçilir. Geride kalan pay bir günde kapatılmaz. */
function inTurn(items, { done, count, csShare }) {
  const most = Math.ceil((count * csShare) / 100);
  const picked = [];
  while (picked.length < Math.min(count, items.length)) {
    const full = picked.filter((x) => x.topic === 'cs').length >= most;
    picked.push(mixTopics(items.filter((x) => !picked.includes(x)), [...done, ...picked], full ? 0 : csShare)[0]);
  }
  return picked;
}

/**
 * Bugünün cümleleri: dönen yanlışlar, günün hataları, Yakala'dan gelenler, seviyeye en yakın yeniler; havuz biterse en eski cevaplananlar.
 * @param {{items: SayItem[], captured: SayItem[], mistakes?: SayItem[], state: Map<string, SayState>, day: string, count: number, level: string, csShare?: number}} options `csShare`: yeniler içinde bilgisayar mühendisliğinin yüzdesi
 * @returns {SayItem[]}
 */
export function pickSay({ items, captured, mistakes = [], state, day, count, level, csShare = 20 }) {
  const all = [...captured, ...items];
  const by = (key) => (a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
  const isNew = (x) => !state.has(x.id);
  const isDue = (x) => state.get(x.id)?.due <= day;
  const lastDay = (x) => state.get(x.id).lastDay;
  const distance = (x) => (x.level ? Math.abs(LEVELS.indexOf(x.level) - LEVELS.indexOf(level)) : 0);

  const again = mistakes.filter((x) => state.get(x.id)?.right === 1 && addDays(lastDay(x), MISTAKE_AGAIN) <= day).sort(by(lastDay));
  const room = MISTAKES_A_DAY - mistakes.filter((x) => state.get(x.id)?.lastDay === day).length;
  const drills = [...mistakes.filter(isDue), ...again, ...mistakes.filter(isNew)].slice(0, Math.max(0, room));

  const returning = [...drills, ...all].filter(isDue).sort(by((x) => state.get(x.id).due));
  const fresh = inTurn(items.filter(isNew).sort(by(distance)), { done: items.filter((x) => !isNew(x)), count, csShare });
  const oldest = all.filter((x) => state.get(x.id)?.closed && lastDay(x) < day).sort(by(lastDay));
  return [...new Set([...returning, ...drills, ...captured.filter(isNew), ...fresh, ...oldest])].slice(0, count);
}
