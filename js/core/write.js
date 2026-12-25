// Yazma: sıradaki yönerge ve ipuçlarının metindeki yeri.
import { TASKS } from './schedule.js';

const { exam: EXAM } = TASKS.find((t) => t.id === 'iys');

/** @typedef {{id: string, kind: 'short'|'iys', topic: 'cs'|'general', level: 'B1'|'B2', text: string, words: [number, number], seconds: number}} Prompt `iys` sınavın yazma bölümünün biçimi; `words` istenen kelime aralığı */

/**
 * Sınava kadar iki yazıdan biri sınav biçimindedir. Önce yazılmamış yönergeler gelir, hepsi yazıldıysa üstünden en çok zaman geçen.
 * @param {{prompts: Prompt[], events: import('./events.js').Ev[], day: string, after?: string}} options `after`: beğenilmeyen yönerge, aynı biçimdeki bir sonraki istenir
 * @returns {Prompt}
 */
export function nextWriting({ prompts, events, day, after }) {
  const written = events.filter((e) => e.type === 'write' && e.data.revised !== null).map((e) => e.data); // üç cümlelik sürüm yönergeyi harcamaz
  const kind = day < EXAM && written.at(-1)?.kind !== 'iys' ? 'iys' : 'short';
  const turn = new Map(written.map(({ id }, i) => [id, i + 1]));
  const place = ({ id }) => turn.get(id) ?? 0;
  const list = prompts.filter((x) => x.kind === kind).sort((a, b) => place(a) - place(b));
  return list[(list.findIndex((x) => x.id === after) + 1) % list.length];
}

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
