// Çözülmüş YÖKDİL soruları: doğrusu, verilen cevap ve açıklaması.
import { solvedText } from '../core/practice.js';
import { addWordButton } from './addword.js';
import { h } from './dom.js';

/** Soru türü → adı ve sorudaki yönergesi. */
export const TYPES = {
  kelime: { name: 'Kelime', ask: 'Boşluğa uygun kelimeyi ya da ifadeyi bulun.' },
  dilbilgisi: { name: 'Dil bilgisi', ask: 'Boşluğa uygun biçimi bulun.' },
  cloze: { name: 'Parçada boşluk', ask: 'Parçadaki işaretli boşluğu doldurun.' },
  tamamlama: { name: 'Cümle tamamlama', ask: 'Cümleyi uygun biçimde tamamlayın.' },
  ceviri: { name: 'Çeviri', ask: 'Anlamca en yakın çeviriyi bulun.' },
  paragraf: { name: 'Paragraf tamamlama', ask: 'Boşluğa anlamca uyan cümleyi bulun.' },
  butunluk: { name: 'Anlam bütünlüğü', ask: 'Parçanın anlam bütünlüğünü bozan cümleyi bulun.' },
  okuma: { name: 'Okuma', ask: 'Soruyu metne göre cevaplayın.' },
};

/** Çeviri sorularında soru ile şıkların dili farklıdır. @param {string} text @returns {'tr'|'en'} */
export const langOf = (text) => (/[çğışöüÇĞİŞÖÜ]/.test(text) ? 'tr' : 'en');

/**
 * Yanlışlar açık, doğrular kapalı gelir.
 * @param {any} ctx
 * @param {{items: import('../core/practice.js').Question[], from?: number, results: ('right'|'wrong')[], given?: (number|null)[]}} options
 *   `results` ve verilen cevaplar (`given`) `from` sırasındaki sorudan başlar
 */
export const solutions = (ctx, { items, from = 0, results, given = [] }) => h('section', { class: 'solutions' },
  h('h2', null, 'Açıklamalar'),
  results.map((result, k) => {
    const i = from + k;
    const { type, options, passage, why } = items[i];
    return h('details', { 'data-question': i + 1, open: result === 'wrong' },
      h('summary', { class: result }, h('b', null, i + 1), TYPES[type].name, h('span', { class: 'mark' }, result === 'right' ? 'Doğru' : 'Yanlış')),
      h('div', { class: 'body' },
        h('p', { class: 'solved', lang: 'en' }, solvedText(items, i).map((part) => part.fill ? h('mark', null, part.fill) : part.out ? h('del', null, part.out) : part)),
        result === 'wrong' && given.length > 0 && h('p', null, given[k] === null ? 'Boş bıraktınız.' : ['Sizin cevabınız: ', h('span', { lang: langOf(options.join(' ')) }, options[given[k]])]),
        h('p', null, why),
        type === 'okuma' && h('details', null, h('summary', null, 'Metni göster'), h('p', { lang: 'en' }, passage)),
        addWordButton(ctx, wordIn(items, i))));
  }));

/** Karta hazır gelen kelime ve cümle; yalnızca tek cümlelik sorularda. */
function wordIn(items, i) {
  const { type, stem, options, answer } = items[i];
  const right = options[answer];
  if (type === 'ceviri') return { ex: langOf(stem) === 'en' ? stem : right };
  if (!['kelime', 'dilbilgisi', 'cloze', 'tamamlama'].includes(type)) return {};
  return { w: type === 'kelime' ? right : '', ex: solvedText(items, i).map((part) => part.fill ?? part).join('') };
}
