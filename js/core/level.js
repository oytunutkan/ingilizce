// Seviye ölçeği ve seviye sınavının hesapları.
import { dayOf, diffDays } from './dates.js';

export const LEVELS = ['A2', 'A2+', 'B1', 'B1+', 'B2', 'B2+', 'C1'];

/** @typedef {'vocab'|'reading'|'listening'|'writing'|'speaking'} Part */
/** @type {Part[]} */
export const PARTS = ['vocab', 'reading', 'listening', 'writing', 'speaking'];

const SETS = ['full', 'short1']; // kısa sınavlar bu sırayla kullanılır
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

/** Son tam kelime sınavının belirlediği başlangıç; sınav yapılmadıysa null. @param {import('./events.js').Ev[]} events sıralı olaylar @returns {ReturnType<typeof cardStart>|null} */
export function startFrom(events) {
  const test = events.findLast((e) => e.type === 'level' && e.data.part === 'vocab' && e.data.set === SETS[0]);
  return test ? { start: test.data.detail.start, mixNawl: test.data.detail.mixNawl } : null;
}

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

/** Beş soruluk bir metinden sonraki metnin düzeyi. @param {string} level @param {number} right @returns {string} */
export const nextStep = (level, right) => TEXT_LEVELS[clamp(TEXT_LEVELS.indexOf(level) + (right >= 4 ? 1 : right <= 2 ? -1 : 0), 0, TEXT_LEVELS.length - 1)];

/** Okuma ya da dinleme seviyesi: son iki metnin ortalaması. @param {{level: string, right: number}[]} results @returns {string} */
export function placeTestlets(results) {
  const scores = results.slice(-2).map(({ level, right }) => clamp(2 * TEXT_LEVELS.indexOf(level) + right - 3, 0, LEVELS.length - 1));
  return LEVELS[Math.floor(scores.reduce((sum, s) => sum + s, 0) / scores.length)];
}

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

/** Her becerinin en yeni seviyesi. @param {import('./events.js').Ev[]} events sıralı olaylar @returns {{[part in Part]?: {level: string, day: string, manual: boolean}}} */
export function levelsFrom(events) {
  const days = testDays(events);
  const levels = {};
  for (const { type, ts, data } of events) {
    if (type === 'level') levels[data.part] = { level: data.level, day: days.get(keyOf(data)), manual: false };
    if (type === 'level_manual') levels[data.part] = { level: data.level, day: dayOf(ts), manual: true };
  }
  return levels;
}

/** Eşitlikte konuşma öne geçer. @param {ReturnType<typeof levelsFrom>} levels @returns {Part|null} */
export const weakest = (levels) => TIE_ORDER.filter((part) => levels[part])
  .reduce((low, part) => (low && LEVELS.indexOf(levels[low].level) <= LEVELS.indexOf(levels[part].level) ? low : part), null);

/** @param {import('./events.js').Ev[]} events @param {string} day @returns {boolean} */
export function retestDue(events, day) {
  const last = [...testDays(events).values()].sort().at(-1);
  return last !== undefined && diffDays(last, day) >= RETEST_DAYS;
}

/** Yapılacak sınav ve kalan bölümleri; sırada sınav yoksa null. @param {import('./events.js').Ev[]} events @param {string} day @returns {{set: string, left: Part[]}|null} */
export function openTest(events, day) {
  const days = testDays(events);
  const leftIn = (set) => PARTS.filter((part) => !days.has(keyOf({ set, part })));
  const current = SETS.findLast((set) => leftIn(set).length < PARTS.length) ?? SETS[0];
  if (leftIn(current).length) return { set: current, left: leftIn(current) };
  const next = SETS[SETS.indexOf(current) + 1];
  return next && retestDue(events, day) ? { set: next, left: PARTS } : null;
}
