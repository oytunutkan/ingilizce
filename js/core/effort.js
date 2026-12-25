// Etkin süre: iki dokunuş arasının en çok bir dakikası çalışma sayılır.

const MAX_GAP_MS = 60_000;

/** @typedef {{ms: number, voiceMs: number, last: number}} Effort `voiceMs` sesli konuşulan kısım */

/** @param {number} ts @param {{ms: number, voiceMs: number}} [carried] yarım kalan oturumdan @returns {Effort} */
export const startEffort = (ts, { ms, voiceMs } = { ms: 0, voiceMs: 0 }) => ({ ms, voiceMs, last: ts });

/** Bir dokunuş. `spoken` bu sırada sesli konuşulan süredir. @param {Effort} effort @param {number} ts @param {{spoken?: number, max?: number}} [options] @returns {Effort} */
export const addEffort = ({ ms, voiceMs, last }, ts, { spoken = 0, max = MAX_GAP_MS } = {}) =>
  ({ ms: ms + Math.min(max, Math.max(0, ts - last)), voiceMs: voiceMs + spoken, last: ts });

/** '3 sa 20 dk'. Bir dakikadan kısa süre bir dakika yazılır. @param {number} minutes @param {[string, string]} [units] @returns {string} */
export function lengthText(minutes, [hour, minute] = ['sa', 'dk']) {
  const whole = minutes > 0 ? Math.max(1, Math.round(minutes)) : 0;
  const [hours, rest] = [Math.floor(whole / 60), whole % 60];
  return [hours && `${hours} ${hour}`, (rest || !hours) && `${rest} ${minute}`].filter(Boolean).join(' ');
}

const CARD_S = { due: 10, fresh: 30 }; // yeni kelime aynı oturumda yeniden sorulur

/** Kart görevi bu kadar dakikada biter; yığılan tekrarlar borç değildir, bekler. */
export const CARD_LIMIT = 10;

/** Kartların yaklaşık süresi, dakika. @param {{due: number, fresh: number}} count */
export const cardMinutes = ({ due, fresh }) => Math.max(1, Math.round((due * CARD_S.due + fresh * CARD_S.fresh) / 60));

/** @param {number} ms @returns {number} dakika, tek ondalıkla */
export const minutesOf = (ms) => Math.round(ms / 6000) / 10;
