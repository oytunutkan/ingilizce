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

/** Listeden o güne düşen; liste bitince baştan başlar. @template T @param {T[]} list @param {string} day @returns {T} */
export const ofDay = (list, day) => list[diffDays('2026-01-01', day) % list.length];

/** 0 Pazar … 6 Cumartesi. @param {string} day @returns {number} */
export const weekday = (day) => new Date(toUtc(day)).getUTCDay();

/** O haftanın pazartesisi. @param {string} day @returns {string} */
export const mondayOf = (day) => addDays(day, -((weekday(day) + 6) % 7));

/** Bir günün yerel saatteki anı. @param {string} day @param {string} time 'HH:MM' @returns {number} */
export function at(day, time) {
  const [y, m, d] = day.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm).getTime();
}

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const WEEKDAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

/** '20 Ocak'. @param {string} day @returns {string} */
export function dayLabel(day) {
  const [, m, d] = day.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

/** '4–10 Ocak' ya da '28 Aralık – 3 Ocak'. @param {string} from @param {string} to @returns {string} */
export function rangeLabel(from, to) {
  if (from === to) return dayLabel(from);
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  return sameMonth ? `${Number(from.slice(8))}–${dayLabel(to)}` : `${dayLabel(from)} – ${dayLabel(to)}`;
}

/** 'bugün 14.32' ya da '4 Ocak 21.05'. @param {number} ts @param {number} now @returns {string} */
export function timeLabel(ts, now) {
  const d = new Date(ts);
  const day = dayOf(ts);
  return `${day === dayOf(now) ? 'bugün' : dayLabel(day)} ${pad(d.getHours())}.${pad(d.getMinutes())}`;
}

/** 'Çarşamba'. @param {string} day @returns {string} */
export const weekdayLabel = (day) => WEEKDAYS[weekday(day)];
