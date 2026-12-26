// Haftanın süresi: en güçlü becerilerden en zayıfına yarım saat geçer, kısa haftada her şey aynı oranda azalır.
import { LEVELS, PARTS, weakest } from './level.js';

/** @typedef {import('./level.js').Part} Part */

const HOURS = 6; // aşağıdaki sürelerin haftası
const STEP = 15; // haftada dakika; aşağıdaki değişikliklerin her biri yaklaşık bu kadardır
const LEAST = 15; // dinleme dışında bir oturumun en azı
const WHOLE_FROM = 20;

/** Günde kelime ve cümle sayısı, görev başına dakika. */
const BASE = { newPerDay: 10, sayPerDay: 5, listen: 20, chat: 30, talk: 25, write: 30, oral: 25, retell: 25, read: 30, iys: 30, yokdil: 30 };
const COUNTS = ['newPerDay', 'sayPerDay'];

/** Zayıf beceriye sırayla eklenenler. */
const GAINS = {
  speaking: [{ chat: 15 }, { sayPerDay: 3 }],
  listening: [{ listen: 5 }, { listen: 5 }],
  writing: [{ write: 15 }, { write: 15 }],
  reading: [{ read: 15 }, { read: 15 }],
  vocab: [{ newPerDay: 3 }, { newPerDay: 3 }],
};
/** Güçlü beceriden alınanlar, eşitlikte bu sırayla. Konuşma ve dinleme kısalmaz. */
const GIVES = { vocab: { newPerDay: -3 }, reading: { read: -15 }, writing: { write: -15 } };

/** Hangi beceriden hangisine; bütün beceriler ölçülmediyse ya da alınacak daha güçlüsü yoksa null. @returns {{to: Part, from: Part[]}|null} */
function transfer(levels) {
  if (!PARTS.every((part) => levels[part])) return null;
  const place = (part) => LEVELS.indexOf(levels[part].level);
  const to = weakest(levels);
  const from = Object.keys(GIVES).filter((part) => place(part) > place(to)).sort((a, b) => place(b) - place(a)).slice(0, GAINS[to].length);
  return from.length ? { to, from } : null;
}

const add = (amounts, changes) => {
  const sum = { ...amounts };
  for (const change of changes) for (const [key, by] of Object.entries(change)) sum[key] += by;
  return sum;
};

const inFives = (minutes) => Math.round(minutes / 5) * 5;

/** Kısa haftaya sığan hâli: sayılar tama, dakikalar beşe yuvarlanır. */
const fit = (amounts, hours) => Object.fromEntries(Object.entries(amounts).map(([key, amount]) => {
  const share = (amount * hours) / HOURS;
  if (COUNTS.includes(key)) return [key, Math.round(share)];
  return [key, key === 'listen' ? inFives(share) : Math.max(LEAST, inFives(share))];
}));

/**
 * Günlük sayılar ve görevlerin süresi.
 * @param {{levels: ReturnType<typeof import('./level.js').levelsFrom>, hours?: number}} options `hours` haftada ayrılan saat
 * @returns {{newPerDay: number, sayPerDay: number, minutes: Record<string, number>, moved: {to: Part, from: Part[], minutes: number}|null}} `moved` en zayıf beceriye ne kadarının nereden geçtiği
 */
export function weekAmounts({ levels, hours = HOURS }) {
  const move = transfer(levels);
  const changes = move ? [...move.from.map((part) => GIVES[part]), ...GAINS[move.to].slice(0, move.from.length)] : [];
  const plain = fit(BASE, hours);
  const amounts = fit(add(BASE, changes), hours);
  const { newPerDay, sayPerDay, ...minutes } = amounts;
  const gave = (part) => Object.keys(GIVES[part]).some((key) => amounts[key] < plain[key]); // kısa haftada zaten en azında olandan alınamaz
  return { newPerDay, sayPerDay, minutes, moved: move && { to: move.to, from: move.from.filter(gave), minutes: inFives((move.from.length * STEP * hours) / HOURS) } };
}

/** Göreve ayrılan süreye yalnızca daha kısa bir hâli mi sığıyor? @param {number} minutes */
export const isBrief = (minutes) => minutes < WHOLE_FROM;

/** Bilgisayar mühendisliğinin payı dolmadı mı? @param {number} cs yapılanlardan kaçı @param {number} done yapılanlar @param {number} csShare yüzde */
export const csDue = (cs, done, csShare) => cs * 100 < csShare * Math.max(1, done);

/** Payı dolmadıysa bir bilgisayar mühendisliği konusu başa gelir, öbürleri sona gider. @template {{topic: string}} T @param {T[]} list @param {{topic: string}[]} done yapılanlar @param {number} csShare yüzde @returns {T[]} */
export function mixTopics(list, done, csShare) {
  const isCs = ({ topic }) => topic === 'cs';
  const cs = list.filter(isCs);
  const first = csDue(done.filter(isCs).length, done.length, csShare) ? 1 : 0;
  return [...cs.slice(0, first), ...list.filter((x) => !isCs(x)), ...cs.slice(first)];
}
