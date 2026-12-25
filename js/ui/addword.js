// Karta kelime ekleme; sınav denemeleri, Yakala ve yapay zekâ raporları paylaşır.
import { h, popup, textField, typedIn, whileBusy } from './dom.js';

/** Kelime listelerde varsa Türkçesi hazır gelir. @param {any} ctx @param {{w?: string, ex?: string, onSave: (w: string) => void, onCancel?: () => void}} options @returns {HTMLElement} */
export function wordForm(ctx, { w = '', ex = '', onSave, onCancel }) {
  const form = h('form', { onsubmit: async (event) => {
    event.preventDefault();
    const word = typedIn(form);
    if (!word.w || !word.tr) return;
    await ctx.record('word_add', word);
    onSave(word.w);
  } },
  textField({ name: 'w', label: 'Kelime', value: w }, { lang: 'en', autocapitalize: 'none', required: true, onchange: suggest }),
  textField({ name: 'tr', label: 'Türkçesi' }, { autocapitalize: 'none', required: true }),
  textField({ name: 'ex', label: 'Örnek cümle', value: ex, long: true }, { lang: 'en' }),
  h('button', { class: 'solid' }, 'Kaydet'),
  onCancel && h('button', { type: 'button', class: 'plain', onclick: onCancel }, 'Vazgeç'));
  const { w: word, tr } = form.elements;

  let suggested = '';
  async function suggest() {
    const asked = word.value.trim();
    const known = asked && await ctx.content.loadWord(asked.toLowerCase()).catch(() => null);
    if (asked !== word.value.trim() || tr.value !== suggested) return; // bu arada yazılanın üstüne yazılmaz
    suggested = known ? known.tr : '';
    tr.value = suggested;
  }
  suggest();
  return form;
}

/** Formu pencerede açar. @param {HTMLElement} el pencerenin yeri @param {any} ctx @param {HTMLElement} status sonucun yazılacağı satır @param {{w?: string, ex?: string}} [word] formda hazır gelenler */
export const addWord = (el, ctx, status, word) => popup(el, 'Kelime ekle', (close) => wordForm(ctx, { ...word, onCancel: close, onSave(w) {
  close();
  status.replaceChildren(h('b', { lang: 'en' }, w), ' kartlara eklendi.');
} }));

/** Rapordan gelen kelimeler; istenen karta eklenir. @param {any} ctx @param {{w: string, tr: string, ex: string}[]} words */
export const reportWords = (ctx, words) => h('ul', { class: 'rows' }, words.map((word) => {
  const add = h('button', { class: 'outline', onclick: () => whileBusy(row, async () => {
    await ctx.record('word_add', word);
    add.replaceWith(h('p', { role: 'status' }, 'Eklendi'));
  }) }, 'Karta ekle');
  const row = h('li', null, h('div', null, h('h3', { lang: 'en' }, word.w), h('p', null, word.tr), word.ex && h('p', { lang: 'en' }, word.ex)), add);
  return row;
}));

/** "Kelime ekle" düğmesi ve yanında eklenen kelime. @param {any} ctx @param {{w?: string, ex?: string}} [word] formda hazır gelenler */
export function addWordButton(ctx, word) {
  const added = h('p', { role: 'status' });
  const box = h('div', { class: 'add' }, h('button', { type: 'button', class: 'outline', onclick: () => addWord(box, ctx, added, word) }, 'Kelime ekle'), added);
  return box;
}
