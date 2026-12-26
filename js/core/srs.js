// Kelime kartlarının tekrar planı.
import { addDays, dayOf, weekday } from './dates.js';

/**
 * @typedef {{w: string, hits: number, due: string|null, introduced: string|null, lastDay: string|null,
 *   known: boolean, hidden: boolean, fix: {tr?: string, ex?: string, col?: string}}} Card
 * @typedef {{N1: string[], N2: string[], N3: string[], A: string[]}} WordOrder
 */

// Art arda doğru sayısına göre bir sonraki tekrara kadar geçen gün.
const INTERVALS = [1, 3, 7, 21, 60];
const MAX_WAITING = 40; // günde ondan çok kelime seçilirse sınır da onunla büyür
const WAITING_PER_NEW = 4;
const SOLID_DAYS = 21;
const GENERAL = ['N1', 'N2', 'N3'];

/** @param {import('./events.js').Ev[]} events sıralı olaylar @returns {Map<string, Card>} */
export function cardsFrom(events) {
  const cards = new Map();
  const card = (w) => {
    if (!cards.has(w)) cards.set(w, { w, hits: 0, due: null, introduced: null, lastDay: null, known: false, hidden: false, fix: {} });
    return cards.get(w);
  };
  for (const { type, ts, data } of events) {
    if (type === 'card') answer(card(data.w), dayOf(ts), data);
    else if (type === 'card_known') card(data.w).known = true;
    else if (type === 'word_add' && cards.has(data.w)) addAgain(cards.get(data.w), dayOf(ts), data);
    else if (type === 'card_fix') {
      const { w, hide, ...fix } = data;
      const c = card(w);
      Object.assign(c.fix, fix);
      if (hide !== undefined) c.hidden = hide;
    }
  }
  return cards;
}

function answer(c, day, { intro, ok }) {
  if (c.lastDay === day) return; // günün yalnızca ilk cevabı sayılır, tanıtma da cevaptır
  c.lastDay = day;
  if (intro || !c.introduced) c.introduced ??= day;
  if (intro) c.hits = 0;
  else c.hits = ok ? c.hits + 1 : 0;
  c.due = addDays(day, intervalOf(c));
}

/** Elle yeniden eklenen kelime, bilinen, gizli ya da öğrenilmiş olsa da yakında sorulur. */
function addAgain(c, day, { ex }) {
  c.known = false;
  c.hidden = false;
  delete c.fix.tr; // yeni yazılan geçerlidir
  if (ex) delete c.fix.ex;
  c.hits = 0;
  c.due = c.lastDay === day ? addDays(day, 1) : day;
}

/** Kullanıcının eklediği kelimeler, kelime dosyasının biçiminde. @param {import('./events.js').Ev[]} events sıralı olaylar @returns {Map<string, import('../io/content.js').Word>} */
export const userWordsFrom = (events) => new Map(events.filter((e) => e.type === 'word_add').map(({ data: { w, tr, ex } }) => [w, { w, pos: '', tr, ex, col: null }]));

/** Kelime öğreniliyor ya da öğrenilmeyi bekliyor mu? Bilindiği söylenen ve gizlenen kelimenin kartı yok sayılır. @param {import('./events.js').Ev[]} events @param {string} w */
export function hasCard(events, w) {
  const card = cardsFrom(events).get(w);
  if (card?.known || card?.hidden) return false;
  return Boolean(card?.introduced) || userWordsFrom(events).has(w);
}

const intervalOf = (card) => INTERVALS[Math.min(card.hits, INTERVALS.length - 1)];

/** Üç hafta ve daha uzun aralığa ulaşan kelime yerleşmiş sayılır. @param {Card} card */
export const isSolid = (card) => intervalOf(card) >= SOLID_DAYS;

/** İki doğru cevaba kadar İngilizceden Türkçeye, sonra tersine. @param {Card} card */
export const askDir = (card) => (card.hits < 2 ? 'en-tr' : 'tr-en');

/**
 * Bir günün kuyruğu.
 * @param {{cards: Map<string, Card>, order: WordOrder, day: string, newPerDay: number,
 *   start: 'N1'|'N2'|'N3'|'A', mixNawl: boolean, userWords: string[], extra?: number}} options
 *   `extra`: "Biraz daha" ile istenen, günlük sayının üstündeki yeni kelime sayısı
 * @returns {{due: string[], fresh: string[], paused: boolean}}
 */
export function buildQueue({ cards, order, day, newPerDay, start, mixNawl, userWords, extra = 0 }) {
  const learning = [...cards.values()].filter((c) => c.introduced && !c.known && !c.hidden);
  const due = learning.filter((c) => c.due <= day).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));

  // Bugün cevaplananlar da sayılır; yoksa oturumun ortasında sınırın altına inilip yeni kelime açılırdı.
  const answeredToday = learning.filter((c) => c.lastDay === day && c.introduced < day).length;
  const paused = due.length + answeredToday > Math.max(MAX_WAITING, WAITING_PER_NEW * newPerDay);

  const introduced = [...cards.values()].map((c) => c.introduced).filter(Boolean);
  const firstDay = introduced.every((d) => d >= day);
  const weekend = [0, 6].includes(weekday(day));
  const daily = weekend && !firstDay ? 0 : newPerDay;
  const allowed = paused ? 0 : Math.max(0, daily - introduced.filter((d) => d === day).length) + extra;

  return { due: due.map((c) => c.w), fresh: allowed ? candidates({ cards, order, start, mixNawl, userWords }).slice(0, allowed) : [], paused };
}

function candidates({ cards, order, start, mixNawl, userWords }) {
  const general = GENERAL.includes(start) ? GENERAL.slice(GENERAL.indexOf(start)).flatMap((band) => order[band]) : [];
  const unseen = (list) => list.filter((w) => !cards.has(w) || (!cards.get(w).introduced && !cards.get(w).known && !cards.get(w).hidden));
  const [g, a] = [unseen(general), unseen(order.A)];
  const listed = mixNawl ? alternate(g, a) : [...g, ...a];
  return [...new Set([...unseen(userWords), ...listed])];
}

function alternate(a, b) {
  const out = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (i < a.length) out.push(a[i]);
    if (i < b.length) out.push(b[i]);
  }
  return out;
}
