// Birden çok ekranın kullandığı parçalar: sınav bölümlerinin adları, ilk ekranı, sonuç başlığı, seviye çubukları, hata listesi ve akıcılık sayıları.
import { LEVELS } from '../core/level.js';
import { textsIn } from '../core/write.js';
import { h } from './dom.js';
import { fit, half, sessionHead } from './session.js';

/** @typedef {{id: string, text: string, metrics?: any, typed?: boolean}} Answer yazılan metin ya da yazıya dökülen söz */

export const SECTIONS = {
  vocab: { route: 'kelime', name: 'Kelime', en: 'vocabulary' },
  reading: { route: 'okuma', name: 'Okuma', en: 'reading' },
  listening: { route: 'dinleme', name: 'Dinleme', en: 'listening' },
  writing: { route: 'yazma', name: 'Yazma', en: 'writing', pcOnly: true },
  speaking: { route: 'konusma', name: 'Konuşma', en: 'speaking', pcOnly: true },
};
export const APPROXIMATE = 'Bu bir tahmindir, resmî belge yerine geçmez.';

/** Raporlardan gelen hatalar kaydedilince söylenen. */
export const PRACTICED = 'Hatalarınız sonraki günlerde "Bunu İngilizce söyle" alıştırmasında sorulacak.';

/** Son gün, yapılmış kadarı kısa sürüme yetince görevi bitiren düğme. */
export const END_SHORT = 'Kısa sürümü bitir';

/** Yazılan cümleler yetmeyince söylenen. @param {string} least sayının yazılışı */
export const fewSentences = (least) => `En az ${least} cümle yazın, her cümlede en az üç sözcük olsun.`;

const MISTAKES = { article: 'a/an/the', preposition: 'Edat', verb: 'Fiil', tense: 'Zaman', 'word choice': 'Kelime seçimi', 'word order': 'Söz dizimi', 'literal translation': 'Birebir çeviri' };

/** Hatalar alt alta: önce kullanıcının sözü, sonra doğrusu. @param {(import('../core/mistakes.js').Mistake & {note?: string})[]} rows `note` türün yanında durur */
export const mistakeList = (rows) => h('ul', { class: 'mistakes' }, rows.map(({ said, fix, type, tip, note }) => h('li', null,
  h('header', null, h('h3', null, MISTAKES[type] ?? 'Hata'), note && h('small', null, note)),
  h('p', { class: 'said', lang: 'en' }, said),
  h('p', { class: 'fix', lang: 'en' }, fix),
  tip && h('p', null, tip))));

/** Haftalık görevin bir oturumu, dakika; iki yazılık haftada yazmanın süresi ikiye bölünür. @param {any} ctx @param {string} task */
export function sittingOf(ctx, task) {
  const minutes = ctx.amounts.minutes[task];
  return task === 'write' ? minutes / textsIn(minutes) : minutes;
}

const GETS = { speaking: 'konuşmaya', listening: 'dinlemeye', writing: 'yazmaya', reading: 'okumaya', vocab: 'kelimeye' };
const GIVES = { vocab: 'kelimeden', reading: 'okumadan', writing: 'yazmadan' };

/** En zayıf beceriye ne kadar süre geçtiği; geçen yoksa null. @param {any} ctx */
export function movedLine(ctx) {
  const { moved } = ctx.amounts;
  if (!moved) return null;
  const from = moved.from.map((part) => GIVES[part]).join(' ve ');
  return h('p', null, `Haftada ${moved.minutes} dakika ${GETS[moved.to]} eklendi${from && `; ${from} alındı`}.`);
}

export const LONG_PAUSE = 'Uzun duraklama, bir saniye ya da daha uzun susmaktır. Cümle aralarında olağandır, azalması gereken cümle ortasındakilerdir.';

/** Hız ve duraklama satırları; her sütun bir tur ya da bir oturum. @param {{wpm: number|null, pauses: number|null}[]} columns ölçülemeyen null */
export const paceRows = (columns) => [['Dakikada sözcük', 'wpm'], ['Dakikada uzun duraklama', 'pauses']].map(([name, key]) => h('tr', null,
  h('th', { scope: 'row' }, name), columns.map((column) => h('td', null, column[key]?.toLocaleString('tr') ?? '–'))));

/** Yarım kalan bölümün cihazda durduğu yer. */
export const stateKey = (part) => `level-${part}`;

/** Boş satırla ayrılmış paragraflar. @param {string} text */
export const paragraphs = (text) => text.split('\n\n').map((part) => h('p', null, part));

/** Başlamadan önceki ekranın İngilizce yarısı. @param {string} title @param {string} text */
export const opening = (title, text) => half('en', h('h1', { class: 'huge', style: fit(title) }, title), h('p', { class: 'lead' }, text));

/** Bölümün ilk ekranı; süre "Başla" denince işler. @param {any} ctx @param {{part: string, en: string, tr: string[], onStart: () => void}} options */
export const startView = (ctx, { part, en, tr, onStart }) => {
  const { name, en: word } = SECTIONS[part];
  return h('div', { class: 'study start' },
    sessionHead(ctx, `${name} sınavı`),
    opening(`${word[0].toUpperCase()}${word.slice(1)}.`, en),
    half('tr', tr.map((text) => h('p', { class: 'lead' }, text)), h('button', { class: 'solid', onclick: onStart }, 'Başla')));
};

/** Yazma ya da konuşma sorusu solda, cevabın yazıldığı kâğıt sağda. @param {any} ctx @param {{head: any[], ask: any[], body: any[], action: string, onNext: () => void}} options */
export const paperView = (ctx, { head: [place, ...more], ask, body, action, onNext }) => h('div', { class: 'study paper' },
  sessionHead(ctx, place, ...more),
  half('en', ask),
  h('div', { class: 'sheet' }, body),
  h('footer', { class: 'acts' }, h('button', { class: 'main', onclick: onNext }, action)));

/** Biten bölümün iki dilli başlığı. @param {any} ctx @param {{part: string, level: string}} result @param {...any} more */
export const levelHead = (ctx, { part, level }, ...more) => [
  half('en', h('h1', { class: 'huge' }, level), h('p', { class: 'lead' }, `Your ${SECTIONS[part].en} is around ${level}.`)),
  half('tr', h('p', { class: 'lead' }, `${SECTIONS[part].name} seviyeniz yaklaşık ${level}. ${APPROXIMATE}`), ...more,
    h('button', { class: 'solid', onclick: () => ctx.go('sinav') }, 'Bölümlere dön')),
];

/** Becerilerin seviyesi alt alta; çubuklar A2'den C1'e uzanır, çizgi B2'dedir. @param {{part: string, level: string, route?: string, note?: string}[]} rows `route` varsa satır oraya gider */
export const meters = (rows) => h('div', { class: 'meters' },
  h('p', { class: 'goal' }, h('span', null, 'B2, İYS 65\'in yaklaşık karşılığı')),
  h('ul', null, rows.map(({ part, level, route, note }) => h('li', null, h(route ? 'a' : 'div', { href: route && `#/${route}` },
    h('span', null, SECTIONS[part].name, note && h('small', null, note)),
    h('span', { class: 'meter', style: `--at:${(LEVELS.indexOf(level) + 1) / LEVELS.length}` }),
    h('b', null, level))))));
