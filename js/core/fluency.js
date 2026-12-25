// 4/3/2 anlatımın turları: ne kadar sürer, ne kadar hızlı ve kaç duraklamayla anlatıldı.
import { countWords } from './bridge.js';
import { dayOf } from './dates.js';

const WHOLE_FROM = 20; // dakika; daha azı ayrılan haftada turlar birer dakika kısadır
const MEASURABLE_MS = 20_000; // birkaç saniyelik konuşmadan hız çıkmaz

/** @typedef {{seconds: number, words: number, talkMs: number|null, longPauses: number|null}} Round `seconds` tura ayrılan süre; seste ölçülemeyen null */

/** Turların süresi, saniye. @param {number} minutes oturuma ayrılan süre @returns {number[]} */
export const roundsFor = (minutes) => (minutes < WHOLE_FROM ? [180, 120, 60] : [240, 180, 120]);

/** @param {number} seconds @param {Pick<import('../ui/voice.js').Spoken, 'text'|'metrics'>} spoken @returns {Round} */
export const roundOf = (seconds, { text, metrics }) => ({ seconds, words: countWords(text), talkMs: metrics?.talkMs ?? null, longPauses: metrics?.longPauses ?? null });

/** Dakikada söylenen sözcük ve dakikadaki uzun duraklama. @param {Round} round @returns {{wpm: number|null, pauses: number|null}} */
export function roundStats({ words, talkMs, longPauses }) {
  if (talkMs === null || talkMs < MEASURABLE_MS) return { wpm: null, pauses: null };
  const minutes = talkMs / 60_000;
  return { wpm: words ? Math.round(words / minutes) : null, pauses: Math.round((longPauses / minutes) * 10) / 10 };
}

/** Bütün turları yapılmış, son turu ölçülmüş oturumlar; tek turluk kısa sürüm bunlarla karşılaştırılamaz. @param {import('./events.js').Ev[]} events sıralı olaylar @returns {{day: string, rounds: Round[]}[]} */
export const wholeTalks = (events) => events
  .filter(({ type, data }) => type === 'talk' && data.rounds.length > 1 && roundStats(data.rounds.at(-1)).wpm !== null)
  .map(({ ts, data }) => ({ day: dayOf(ts), rounds: data.rounds }));

/** Oturumların son turu, eskiden yeniye. @param {import('./events.js').Ev[]} events sıralı olaylar @returns {{day: string, wpm: number, pauses: number}[]} */
export const talkTrend = (events) => wholeTalks(events).map(({ day, rounds }) => ({ day, ...roundStats(rounds.at(-1)) }));
