// Gün hesapları. Gün her yerde yerel 'YYYY-MM-DD' metnidir; metin sırası tarih sırasıyla aynıdır.

const pad = (n) => String(n).padStart(2, '0');
const DAY_MS = 86_400_000;

// Gün aritmetiği UTC'de yapılır, böylece saat değişen ülkelerde de gün atlamaz.
const toUtc = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromUtc = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Bir anın yerel günü. @param {number} ts @returns {string} */
export function dayOf(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** @param {string} day @param {number} n @returns {string} */
export const addDays = (day, n) => fromUtc(toUtc(day) + n * DAY_MS);

/** b − a, gün olarak. @param {string} a @param {string} b @returns {number} */
export const diffDays = (a, b) => Math.round((toUtc(b) - toUtc(a)) / DAY_MS);

/** 0 Pazar … 6 Cumartesi. @param {string} day @returns {number} */
export const weekday = (day) => new Date(toUtc(day)).getUTCDay();

/** Bir günün yerel saatteki anı. @param {string} day @param {string} time 'HH:MM' @returns {number} */
export function at(day, time) {
  const [y, m, d] = day.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm).getTime();
}
