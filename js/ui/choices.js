// Çoktan seçmeli sorular: şıkların listesi, boş soru uyarısı ve açıklamalar. Seviye sınavı, dinleme ve okuma kullanır.
import { h, popup } from './dom.js';

/** @typedef {{q: string, options: string[], answer: number, why: string}} Question */

/** Alıştırmada boş bırakmak bir şey kazandırmaz. */
export const GUESS = 'Bu bir alıştırma, tahmin edebilirsiniz.';
const RESULTS = { right: 'Doğru', wrong: 'Yanlış', blank: 'Boş' };

/** Doğru cevapların sayısı. @param {Question[]} questions @param {(number|null)[]} answers */
export const rightCount = (questions, answers) => questions.filter(({ answer }, i) => answers[i] === answer).length;

/** Sorular ve şıkları. İşaretli şıkka yeniden dokunmak soruyu boş bırakır. @param {{questions: Question[], answers: (number|null)[], onChoose: () => void}} options `answers` yerinde değişir */
export const questionList = ({ questions, answers, onChoose }) => questions.map(({ q, options }, i) => h('fieldset', { class: 'answers', 'aria-labelledby': `soru-${i}` },
  h('h2', { class: 'stem', id: `soru-${i}`, lang: 'en' }, h('b', null, i + 1), h('span', null, q)),
  options.map((option, k) => h('label', null, h('input', { type: 'radio', name: `soru-${i}`, checked: answers[i] === k, onclick: ({ target }) => {
    answers[i] = answers[i] === k ? null : k;
    target.checked = answers[i] === k;
    onChoose();
  } }), h('span', { lang: 'en' }, option)))));

const QUESTIONS = { name: 'soru', back: 'Sorulara dön', show: (first, el) => el.querySelectorAll('fieldset.answers')[first].scrollIntoView({ block: 'center' }) };

/**
 * Boş bırakılan varsa önce onu söyler. Odak geri dönendedir, aceleyle yeniden basılan Enter bitirmez.
 * @param {HTMLElement} el cevapların durduğu ekran
 * @param {{answers: any[], why: string, onGo: () => void, kind?: typeof QUESTIONS}} options boş cevap null'dır; `why` boş bırakmanın iyi mi kötü mü olduğu, `kind.show` ilk boşu gösterir
 */
export function askBlanks(el, { answers, why, onGo, kind = QUESTIONS }) {
  const blank = answers.filter((given) => given === null).length;
  if (!blank) return onGo();
  popup(el, `${blank} ${kind.name} boş`, (close) => h('div', { class: 'ask' },
    h('p', null, why),
    h('button', { class: 'solid', onclick: () => { close(); onGo(); } }, 'Devam et'),
    h('button', { class: 'outline', autofocus: true, onclick: () => { close(); kind.show(answers.indexOf(null), el); } }, kind.back)));
}

/** Telefonda metin ve sorular sırayla görünür; ikisi de kaldığı yerden açılır. @param {() => HTMLElement} box `data-view` taşıyan ekran @param {{view?: 'text'|'questions', toWork?: string}} [options] `view` ilk görünen */
export function flipButton(box, { view = 'text', toWork = 'Sorulara geç' } = {}) {
  const places = { text: 0, questions: 0 };
  const label = (now) => (now === 'text' ? toWork : 'Metne dön');
  const button = h('button', { class: 'flip', onclick: () => {
    const { view } = box().dataset;
    const other = view === 'text' ? 'questions' : 'text';
    places[view] = scrollY;
    box().dataset.view = other;
    button.textContent = label(other);
    scrollTo(0, places[other]);
  } }, label(view));
  return button;
}

/** Soruların doğruları ve nedenleri; doğru bilinenler kapalı gelir. @param {Question[]} questions @param {(number|null)[]} answers */
export const explainedList = (questions, answers) => questions.map(({ q, options, answer, why }, i) => {
  const result = answers[i] === answer ? 'right' : answers[i] === null ? 'blank' : 'wrong';
  return h('details', { open: result !== 'right' },
    h('summary', { class: result }, h('b', null, i + 1), h('span', { class: 'asks', lang: 'en' }, q), h('span', { class: 'mark' }, RESULTS[result])),
    h('div', { class: 'body' },
      h('p', null, 'Doğrusu: ', h('b', { lang: 'en' }, options[answer])),
      result === 'wrong' && h('p', null, 'Sizin cevabınız: ', h('span', { lang: 'en' }, options[answers[i]])),
      h('p', null, why)));
});
