// Kart oturumu: sıradaki kart, verilen cevap ve yeniden sorulacaklar.
import { askDir } from './srs.js';

const RETURN_AFTER = 3; // bilinmeyen ya da yeni tanıtılan kart, araya üç kart girince yeniden sorulur

/**
 * `counted` günün ilk sorusudur; yalnızca onun cevabı kaydedilir.
 * @typedef {{w: string, kind: 'intro'}|{w: string, kind: 'ask', dir: 'en-tr'|'tr-en', counted: boolean}} Step
 * @typedef {{line: Step[], seen: string[], answered: number}} Drill `line` boşalınca oturum biter; `answered` ilk kez cevaplanan kart sayısıdır
 */

const intro = (w) => ({ w, kind: 'intro' });

/** @param {{due: string[], fresh: string[], cards: Map<string, import('./srs.js').Card>}} options @returns {Drill} */
export const startDrill = ({ due, fresh, cards }) => ({
  line: [...due.map((w) => ({ w, kind: 'ask', dir: askDir(cards.get(w)), counted: true })), ...fresh.map(intro)],
  seen: [...due, ...fresh],
  answered: 0,
});

/**
 * @param {Drill} drill @param {'right'|'wrong'|'learn'|'known'} given ilk ikisi soruya, son ikisi yeni kelimeye cevaptır
 * @returns {{drill: Drill, event: {type: string, data: object}|null}} `event` kaydedilecek olay
 */
export function answerDrill({ line, seen, answered }, given) {
  const [{ w, kind, dir = 'en-tr', counted = true }, ...rest] = line;
  if (given === 'known') return { drill: { line: rest, seen, answered }, event: { type: 'card_known', data: { w } } };
  const ok = given === 'right';
  const again = { w, kind: 'ask', dir, counted: false };
  return {
    drill: { line: ok ? rest : [...rest.slice(0, RETURN_AFTER), again, ...rest.slice(RETURN_AFTER)], seen, answered: answered + (counted ? 1 : 0) },
    event: counted ? { type: 'card', data: kind === 'intro' ? { w, intro: true } : { w, ok } } : null,
  };
}

/** Zaten bilinen kelimenin yerine, bu oturumda geçmemiş ilk yeni kelime sona eklenir. @param {Drill} drill @param {string[]} fresh @returns {Drill} */
export function refillDrill(drill, fresh) {
  const added = fresh.filter((w) => !drill.seen.includes(w)).slice(0, 1);
  return { ...drill, line: [...drill.line, ...added.map(intro)], seen: [...drill.seen, ...added] };
}

/** @param {Drill} drill @param {string} w @returns {Drill} */
export const dropFromDrill = (drill, w) => ({ ...drill, line: drill.line.filter((s) => s.w !== w) });

/**
 * Türkçeden İngilizceye sorarken örnek cümle, aranan kelimenin yerinde ilk harfiyle durur; bazı karşılıklar iki kelimeye de uyar.
 * @param {string} ex @param {string} w @returns {string|null} kelime cümlede bulunamazsa null
 */
export function withGap(ex, w) {
  const word = w.toLowerCase();
  const stem = word.slice(0, Math.max(3, word.length - 2));
  const spots = [...ex.matchAll(/\p{L}+/gu)].map((m) => ({ at: m.index, text: m[0].toLowerCase() }));
  const exact = spots.find(({ at }) => ex.slice(at, at + w.length).toLowerCase() === word && !/^\p{L}/u.test(ex.slice(at + w.length)));
  const spot = exact ? { at: exact.at, text: word } : spots.find(({ text }) => text.startsWith(stem) && text.length <= word.length + 4);
  return spot ? `${ex.slice(0, spot.at + 1)}…${ex.slice(spot.at + spot.text.length)}` : null;
}
