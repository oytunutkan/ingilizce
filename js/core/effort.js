// Etkin süre: iki dokunuş arasının en çok bir dakikası çalışma sayılır.

const MAX_GAP_MS = 60_000;

/** @typedef {{ms: number, voiceMs: number, last: number}} Effort `voiceMs` sesli konuşulan kısım */

/** @param {number} ts @param {{ms: number, voiceMs: number}} [carried] yarım kalan oturumdan @returns {Effort} */
export const startEffort = (ts, { ms, voiceMs } = { ms: 0, voiceMs: 0 }) => ({ ms, voiceMs, last: ts });

/** Bir dokunuş. `spoken` bu sırada sesli konuşulan süredir. @param {Effort} effort @param {number} ts @param {{spoken?: number, max?: number}} [options] @returns {Effort} */
export const addEffort = ({ ms, voiceMs, last }, ts, { spoken = 0, max = MAX_GAP_MS } = {}) =>
  ({ ms: ms + Math.min(max, Math.max(0, ts - last)), voiceMs: voiceMs + spoken, last: ts });

/** @param {number} ms @returns {number} dakika, tek ondalıkla */
export const minutesOf = (ms) => Math.round(ms / 6000) / 10;
