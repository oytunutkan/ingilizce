// Yazma: haftanın yazıları, sıradaki yönerge ve ipuçlarının metindeki yeri.
import { isBrief } from './balance.js';
import { dayOf, mondayOf } from './dates.js';
import { TASKS } from './schedule.js';

const { exam: EXAM } = TASKS.find((t) => t.id === 'iys');
// Haftada yazmaya ayrılan dakikaya göre: her hafta sınav biçimi, iki yazı
const [EXAM_FROM, TWO_FROM] = [45, 60];

/** Üç cümlelik kısa sürüm bir yazı sayılmaz. @param {import('./events.js').Ev[]} events */
const texts = (events) => events.filter((e) => e.type === 'write' && e.data.revised !== null);

/** @typedef {{id: string, kind: 'short'|'iys', topic: 'cs'|'general', level: 'B1'|'B2', text: string, words: [number, number], seconds: number}} Prompt `iys` sınavın yazma bölümünün biçimi; `words` istenen kelime aralığı */

/**
 * Önce yazılmamış yönergeler gelir, hepsi yazıldıysa üstünden en çok zaman geçen.
 * @param {{prompts: Prompt[], events: import('./events.js').Ev[], day: string, after?: string, minutes?: number}} options `after`: beğenilmeyen yönerge, aynı biçimdeki bir sonraki istenir; `minutes` haftada yazmaya ayrılan süre
 * @returns {Prompt}
 */
export function nextWriting({ prompts, events, day, after, minutes = 30 }) {
  const written = texts(events).map((e) => e.data);
  const kind = kindFor(minutes, day, written.at(-1)?.kind);
  const turn = new Map(written.map(({ id }, i) => [id, i + 1]));
  const place = ({ id }) => turn.get(id) ?? 0;
  const list = prompts.filter((x) => x.kind === kind).sort((a, b) => place(a) - place(b));
  return list[(list.findIndex((x) => x.id === after) + 1) % list.length];
}

/** Sınava kadar iki yazıdan biri sınav biçimindedir; uzun haftada sınavdan sonra da, çünkü o biçim daha uzundur. */
function kindFor(minutes, day, last) {
  if (isBrief(minutes)) return 'short';
  if (minutes >= EXAM_FROM && minutes < TWO_FROM) return 'iys';
  return (day < EXAM || minutes >= TWO_FROM) && last !== 'iys' ? 'iys' : 'short';
}

/** Kısa haftanın hâli: aynı yönerge, daha az sözcükle ve daha kısa sürede. @param {Prompt} prompt @returns {Prompt} */
export const briefly = (prompt) => ({ ...prompt, words: [80, 100], seconds: 600 });

/** Haftada kaç yazı istendiği. @param {number} minutes */
export const textsIn = (minutes) => (minutes < TWO_FROM ? 1 : 2);

/** Açık görevin kalan yazıları. @param {import('./events.js').Ev[]} events @param {{minutes: number, sunday: string}} options `sunday` haftanın son günü */
export const writingsLeft = (events, { minutes, sunday }) =>
  Math.max(1, textsIn(minutes) - texts(events).filter((e) => mondayOf(dayOf(e.ts)) === mondayOf(sunday)).length);

/** O gün bir yazı bitti mi? @param {import('./events.js').Ev[]} events @param {string} day */
export const wroteOn = (events, day) => texts(events).some((e) => dayOf(e.ts) === day);

/** Ekranda ve istemlerde görünen yönerge; uzunluğu da söyler. Sınavda yazıyı isteyen bir hocadır. @param {Prompt} prompt @returns {string} */
export const questionOf = ({ kind, text, words: [least, most] }) =>
  `${text}\n\n${kind === 'iys' ? `Write about ${(least + most) / 2} words for your professor.` : `Write ${least}-${most} words.`}`;

/** Alıntıyı bütün sözcükler hâlinde arayan ifade. Büyük harf, boşluk ve tırnak farkı, baştaki ve sondaki noktalama sayılmaz. @param {string} quote */
function lookFor(quote) {
  const words = quote.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  const loose = words.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').replace(/\s+/g, '\\s+').replace(/['’‘]/g, '[\'’‘]').replace(/["“”]/g, '["“”]');
  return words && new RegExp(`(^|[^\\p{L}\\p{N}])(${loose})(?![\\p{L}\\p{N}])`, 'giu');
}

/** Metni ipuçlarının gösterdiği yerlerden böler; `hint` ipucunun sırasıdır. Metinde bulunamayan ipucu yer almaz. @param {string} text @param {{quote: string}[]} hints @returns {{text: string, hint?: number}[]} */
export function markText(text, hints) {
  const marks = [];
  hints.forEach(({ quote }, hint) => {
    const wanted = lookFor(quote);
    if (!wanted) return;
    for (const { index, 1: before, 2: words } of text.matchAll(wanted)) {
      const from = index + before.length;
      const to = from + words.length;
      if (marks.some((m) => from < m.to && m.from < to)) continue;
      marks.push({ from, to, hint });
      return;
    }
  });
  const pieces = [];
  let at = 0;
  for (const { from, to, hint } of marks.sort((a, b) => a.from - b.from)) {
    if (from > at) pieces.push({ text: text.slice(at, from) });
    pieces.push({ text: text.slice(from, to), hint });
    at = to;
  }
  if (at < text.length) pieces.push({ text: text.slice(at) });
  return pieces;
}
