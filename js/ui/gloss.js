// Metindeki kelimeye dokununca Türkçesi altta açılır; istenen kelime, geçtiği cümleyle karta eklenir.
import { lookUp, sentenceAt, wordsIn } from '../core/lemma.js';
import { hasCard } from '../core/srs.js';
import { wordForm } from './addword.js';
import { h, meaningText, popup, whileBusy } from './dom.js';

/** Metnin sözlüğü: bütün metinlerin ortak açıklamaları, metnin kendi açıklamaları ve kelime listeleri. @param {any} ctx @param {Record<string, string|null>} gloss @returns {Promise<import('../core/lemma.js').Words>} */
export async function loadWords(ctx, gloss) {
  const [{ N1, N2, N3, A }, irregular, shared] = await Promise.all(['words/index.json', 'words/forms.json', 'gloss.json'].map(ctx.content.loadJson));
  const listed = new Set([...N1, ...N2, ...N3, ...A]);
  return { gloss: { ...shared, ...gloss }, has: (w) => listed.has(w), irregular };
}

/**
 * Metnin paragrafları ve altta açılan sözlük; başka yere dokununca kapanır. Klavyede bütün metin tek duraktır, oklar kelimeden kelimeye geçer.
 * @param {any} ctx @param {string} text @param {import('../core/lemma.js').Words} words @param {AbortSignal} signal
 */
export function tappable(ctx, text, words, signal) {
  const box = h('aside', { class: 'gloss', 'aria-label': 'Sözlük', lang: 'tr', hidden: true });
  const body = h('div', { class: 'words', onfocusin: ({ target }) => {
    stop.tabIndex = -1;
    stop = target;
    stop.tabIndex = 0;
  }, onkeydown: (event) => {
    const act = { Enter: () => event.target.click(), ' ': () => event.target.click(), ArrowRight: () => step(1), ArrowLeft: () => step(-1) }[event.key];
    if (!act) return;
    event.preventDefault();
    act();
  } }, text.split('\n\n').map((paragraph) => h('p', null, wordsIn(paragraph, words).map(({ text, at, word, key = text }) =>
    (word ? h('span', { role: 'button', tabindex: -1, 'aria-pressed': 'false', 'data-key': key, 'data-at': at }, text) : text)))));

  // Dinleyici belgede dursa iPhone düğme olmayan yere dokunuşu göndermezdi.
  document.getElementById('ekran').addEventListener('click', ({ target }) => {
    if (box.contains(target) || !getSelection().isCollapsed) return; // metin seçiliyor olabilir
    const word = body.contains(target) && target.closest('[role=button]');
    if (word && word !== asked) ask(word);
    else close();
  }, { signal });
  // Dinleyici sözlükte dursa yetmezdi: iPhone tıklanan düğmeye odak vermez, tuş belgeye gider.
  document.addEventListener('keydown', ({ key, target }) => {
    if (key !== 'Escape' || box.hidden || target.closest('dialog')) return;
    stop.focus();
    close();
  }, { signal });

  const all = [...body.querySelectorAll('[role=button]')];
  let [stop] = all;
  stop.tabIndex = 0;
  const step = (by) => all[all.indexOf(stop) + by]?.focus();

  let asked = null;
  function close() {
    asked?.setAttribute('aria-pressed', 'false');
    asked = null;
    box.hidden = true;
  }

  async function ask(word) {
    close();
    asked = word;
    word.setAttribute('aria-pressed', 'true');
    const sentence = sentenceAt(word.parentElement.textContent, Number(word.dataset.at));
    const found = await Promise.all(lookUp(word.dataset.key, words).map(async ({ w, tr }) => ({ w, tr: tr ?? (await ctx.content.loadWord(w).catch(() => null))?.tr })));
    if (asked !== word) return; // bu arada başka kelimeye dokunuldu
    box.replaceChildren(...(found.length ? found : [{ w: word.textContent }]).map((entry) => meaning(ctx, box, { ...entry, ex: sentence })),
      h('button', { class: 'close', 'aria-label': 'Sözlüğü kapat', onclick: close }));
    box.hidden = false;
    word.style.scrollMarginBottom = `${box.offsetHeight + parseFloat(getComputedStyle(box).bottom)}px`; // sözlük kelimenin üstünü örtmez
    word.scrollIntoView({ block: 'nearest' });
  }

  const fresh = !ctx.events.some(({ type }) => type === 'read' || type === 'listen');
  return [fresh && h('p', { class: 'hint', lang: 'tr' }, 'Kelimeye dokunun, Türkçesi açılır.'), body, box];
}

/** Sözlükteki bir satır. @param {any} ctx @param {HTMLElement} box formun açılacağı yer @param {{w: string, tr?: string, ex: string}} entry `tr` yoksa Türkçesini kullanıcı yazar */
function meaning(ctx, box, { w, tr, ex }) {
  const added = () => h('p', { role: 'status' }, 'Kartlarınızda');
  const add = h('button', { class: 'outline', onclick: () => (tr
    ? whileBusy(row, async () => { await ctx.record('word_add', { w, tr, ex }); add.replaceWith(added()); })
    : popup(box, 'Kelime ekle', (close) => wordForm(ctx, { w, ex, onCancel: close, onSave: () => { close(); add.replaceWith(added()); } }))) }, 'Karta ekle');
  const row = h('div', null,
    h('button', { class: 'sound', 'aria-label': `${w}, dinle`, onclick: () => ctx.speak(w) }),
    h('p', null, h('b', { lang: 'en' }, w), ' ', tr ? meaningText(tr) : 'Sözlükte yok.'),
    hasCard(ctx.events, w) ? added() : add);
  return row;
}
