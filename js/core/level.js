// Seviye ölçeği ve seviye sınavının hesapları.
import { addDays, dayOf, diffDays } from './dates.js';

export const LEVELS = ['A2', 'A2+', 'B1', 'B1+', 'B2', 'B2+', 'C1'];

/** @typedef {'vocab'|'reading'|'listening'|'writing'|'speaking'} Part */
/** @type {Part[]} */
export const PARTS = ['vocab', 'reading', 'listening', 'writing', 'speaking'];

const SETS = ['full', 'short1', 'short2', 'short3']; // kısa sınavlar bu sırayla kullanılır

/** Tam sınavın değeri ile kısa sınavların ortak değeri, takım takım. @param {number} full @param {number} short @returns {{[set: string]: number}} */
export const perSet = (full, short) => Object.fromEntries(SETS.map((set) => [set, set === SETS[0] ? full : short]));

/** Bölümlerin dakikası; yönergeler içinde. */
export const MINUTES = {
  vocab: perSet(8, 5),
  reading: perSet(15, 10),
  listening: perSet(15, 10),
  writing: perSet(27, 10),
  speaking: perSet(20, 15),
};

const TEXT_LEVELS = ['A2', 'B1', 'B2', 'C1']; // okuma ve dinleme metinlerinin düzeyleri
const TIE_ORDER = ['speaking', 'listening', 'writing', 'reading', 'vocab'];
const RETEST_DAYS = 56;

const BANDS = ['N1', 'N2', 'N3', 'A'];
const BAND_WORDS = { N1: 1000, N2: 1000, N3: 809, A: 957 };
// Kelime tahmininin seviye karşılığı yaklaşıktır.
const VOCAB_LEVELS = [[3400, 'C1'], [3000, 'B2+'], [2600, 'B2'], [2200, 'B1+'], [1700, 'B1'], [1200, 'A2+'], [0, 'A2']];
const KNOWN_BAND = 0.85; // on iki soruda bir yanlışa izin verir
const READY_FOR_ACADEMIC = 0.9;
const ROUNDING = 1e-9;

/**
 * @typedef {{N1: number, N2: number, N3: number, A: number}} Bands her grubun bilinen payı, 0-1
 */

/** Dört seçenekte rastgele işaretlemenin kazandırdığı puan düşülür. @param {{band: string, result: 'right'|'wrong'|'unknown'}[]} answers @returns {{bands: Bands, estimate: number, level: string}} */
export function scoreVocab(answers) {
  const share = (band) => {
    const own = answers.filter((a) => a.band === band);
    const count = (result) => own.filter((a) => a.result === result).length;
    return own.length ? Math.max(0, (count('right') - count('wrong') / 3) / own.length) : 0;
  };
  const bands = Object.fromEntries(BANDS.map((b) => [b, share(b)]));
  const estimate = Math.round(BANDS.reduce((sum, b) => sum + BAND_WORDS[b] * bands[b], 0));
  return { bands, estimate, level: VOCAB_LEVELS.find(([from]) => estimate >= from)[1] };
}

/** Yeni kartların başladığı grup ve akademik listenin karışıp karışmayacağı. @param {Bands} bands @returns {{start: 'N1'|'N2'|'N3'|'A', mixNawl: boolean}} */
export const cardStart = (bands) => ({
  start: ['N1', 'N2', 'N3'].find((b) => bands[b] < KNOWN_BAND - ROUNDING) ?? 'A',
  mixNawl: (bands.N1 + bands.N2) / 2 >= READY_FOR_ACADEMIC - ROUNDING,
});

/** Sınavda o seviyeyi alanların yaklaşık başlangıcı. */
const MANUAL_START = { A2: 'N1', 'A2+': 'N2', B1: 'N2', 'B1+': 'N3', B2: 'N3', 'B2+': 'A', C1: 'A' };

/** Kartların başladığı yer: son tam kelime sınavından ya da sonradan elle seçilen seviyeden; ikisi de yoksa null. @param {import('./events.js').Ev[]} events sıralı olaylar @returns {ReturnType<typeof cardStart>|null} */
export function startFrom(events) {
  const last = events.findLast(({ type, data }) => data.part === 'vocab' && (type === 'level_manual' || (type === 'level' && data.set === SETS[0])));
  if (!last) return null;
  if (last.type === 'level') return { start: last.data.detail.start, mixNawl: last.data.detail.mixNawl };
  return { start: MANUAL_START[last.data.level], mixNawl: LEVELS.indexOf(last.data.level) >= LEVELS.indexOf('B1+') };
}

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

/** Beş soruluk bir metinden sonraki metnin düzeyi. @param {string} level @param {number} right @returns {string} */
export const nextStep = (level, right) => TEXT_LEVELS[clamp(TEXT_LEVELS.indexOf(level) + (right >= 4 ? 1 : right <= 2 ? -1 : 0), 0, TEXT_LEVELS.length - 1)];

/** Okuma ya da dinleme seviyesi: son iki metnin ortalaması. @param {{level: string, right: number}[]} results @returns {string} */
export function placeTestlets(results) {
  const scores = results.slice(-2).map(({ level, right }) => clamp(2 * TEXT_LEVELS.indexOf(level) + right - 3, 0, LEVELS.length - 1));
  return LEVELS[Math.floor(scores.reduce((sum, s) => sum + s, 0) / scores.length)];
}

/** Sıradaki metin: önce istenen düzeyde okunmamış olan, yoksa bir üstü, sonra bir altı. Hepsi okunduysa yeniden sorulur. @template {{id: string, level: string}} T @param {T[]} texts @param {string} level @param {string[]} used okunanların id'leri @returns {T} */
export function pickText(texts, level, used) {
  const unread = texts.filter((x) => !used.includes(x.id));
  return nearestFirst(unread.length ? unread : texts, level)[0];
}

/** Bir bölümün ilk metninin düzeyi: tam sınavda B1, kısa sınavda son seviye. @param {import('./events.js').Ev[]} events @param {string} set @param {Part} part @returns {string} */
export const firstLevel = (events, set, part) => (set !== SETS[0] && levelsFrom(events)[part]?.level.slice(0, 2)) || 'B1';

/** Önceki sınavlarda çıkan metinler. @param {import('./events.js').Ev[]} events @param {'reading'|'listening'} part @returns {string[]} */
export const seenTexts = (events, part) => events.filter((e) => e.type === 'level' && e.data.part === part).flatMap((e) => e.data.detail.texts.map((x) => x.id));

/** Yapay zekânın ayrı ayrı verdiği puanlar: ikisi yakınsa düşüğü, değilse üçüncüyle birlikte ortadaki. @param {string[]} list @returns {{level: string|null, needThird: boolean}} */
export function mergeLevels(list) {
  const places = list.map((l) => LEVELS.indexOf(l)).sort((a, b) => a - b);
  if (places.length < 2) return { level: null, needThird: false };
  if (places.length > 2) return { level: LEVELS[places[1]], needThird: false };
  const needThird = places[1] - places[0] > 1;
  return { level: needThird ? null : LEVELS[places[0]], needThird };
}

const keyOf = ({ set, part }) => `${set}/${part}`;

/** Her sınav bölümünün yapıldığı gün. Aynı metinlerin yeniden puanlanması günü değiştirmez. */
function testDays(events) {
  const days = new Map();
  for (const { type, ts, data } of events) if (type === 'level' && !days.has(keyOf(data))) days.set(keyOf(data), dayOf(ts));
  return days;
}

/** Her becerinin en yeni seviyesi. Eski bir sınavın yeniden puanlanması bugünkü seviyeyi değiştirmez. @param {import('./events.js').Ev[]} events sıralı olaylar @returns {{[part in Part]?: {level: string, day: string, manual: boolean}}} */
export function levelsFrom(events) {
  const days = testDays(events);
  const newest = new Map([...days.keys()].map((key) => [key.split('/')[1], key])); // beceri → son sınavı
  const levels = {};
  for (const { type, ts, data } of events) {
    if (type === 'level_manual') levels[data.part] = { level: data.level, day: dayOf(ts), manual: true };
    else if (type === 'level' && newest.get(data.part) === keyOf(data)) levels[data.part] = { level: data.level, day: days.get(keyOf(data)), manual: false };
  }
  return levels;
}

/** Alıştırmanın ayarlanacağı seviye; ölçülmediyse B1. @param {import('./events.js').Ev[]} events @param {Part} part @returns {string} */
export const levelOf = (events, part) => levelsFrom(events)[part]?.level ?? 'B1';

/** Seviyeye en yakın olan önce gelir; eşit uzaklıkta zoru, aynı düzeyde listede önce duran. @template {{level: string}} T @param {T[]} list @param {string} level @returns {T[]} */
export function nearestFirst(list, level) {
  const far = (x) => {
    const gap = LEVELS.indexOf(x.level) - LEVELS.indexOf(level);
    return gap < 0 ? -2 * gap : 2 * gap - 1;
  };
  return [...list].sort((a, b) => far(a) - far(b));
}

/** Bir bölümün yapılmış sınavları, yeniden eskiye; her biri son puanıyla. @param {import('./events.js').Ev[]} events @param {Part} part @returns {{set: string, part: Part, level: string, detail: any, day: string}[]} */
export function resultsFor(events, part) {
  const days = testDays(events);
  const last = new Map(events.filter((e) => e.type === 'level' && e.data.part === part).map(({ data }) => [data.set, data]));
  return [...last.values()].map((data) => ({ ...data, day: days.get(keyOf(data)) })).reverse();
}

/** Eşitlikte konuşma öne geçer. @param {ReturnType<typeof levelsFrom>} levels @returns {Part|null} */
export const weakest = (levels) => TIE_ORDER.filter((part) => levels[part])
  .reduce((low, part) => (low && LEVELS.indexOf(levels[low].level) <= LEVELS.indexOf(levels[part].level) ? low : part), null);

/** @param {import('./events.js').Ev[]} events @param {string} day @returns {boolean} */
export function retestDue(events, day) {
  const last = [...testDays(events).values()].sort().at(-1);
  return last !== undefined && diffDays(last, day) >= RETEST_DAYS;
}

/** Başlamış son sınav, kalan bölümleri ve ondan sonraki takım. */
function currentTest(events) {
  const days = testDays(events);
  const leftIn = (set) => PARTS.filter((part) => !days.has(keyOf({ set, part })));
  const set = SETS.findLast((s) => leftIn(s).length < PARTS.length) ?? SETS[0];
  return { set, left: leftIn(set), last: [...days.values()].sort().at(-1), next: SETS[SETS.indexOf(set) + 1] };
}

/** Yapılacak sınav ve kalan bölümleri; sırada sınav yoksa null. @param {import('./events.js').Ev[]} events @param {string} day @returns {{set: string, left: Part[]}|null} */
export function openTest(events, day) {
  const { set, left, next } = currentTest(events);
  if (left.length) return { set, left };
  return next && retestDue(events, day) ? { set: next, left: PARTS } : null;
}

/** Sıradaki kısa sınavın günü; eldeki sınav bitmediyse ya da takım kalmadıysa null. @param {import('./events.js').Ev[]} events @returns {string|null} */
export function nextTestDay(events) {
  const { left, last, next } = currentTest(events);
  return !left.length && next ? addDays(last, RETEST_DAYS) : null;
}
