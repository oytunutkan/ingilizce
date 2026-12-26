// Bilgisayarda kaçan haftalık görev bitene kadar görünen ekran.
import { countSentences } from '../core/schedule.js';
import { h } from './dom.js';
import { sittingOf } from './parts.js';

const SENTENCES = 5;

/** @param {HTMLElement} el @param {any} ctx @param {{missed: import('../core/schedule.js').Occ, signal: AbortSignal}} options */
export function render(el, ctx, { missed, signal }) {
  const { label, short, voice } = ctx.log.tasks.find((t) => t.id === missed.task);
  const start = (size) => () => ctx.go(`calis/${missed.id}/${size}`);
  // Görev öbür cihazda bitmiş olabilir; yazılmakta olan cümleler silinmez.
  ctx.changes.addEventListener('arrived', () => { if (!el.querySelector('textarea')?.value) ctx.go('bugun'); }, { signal });

  el.replaceChildren(h('div', { class: 'lock' },
    h('div', null,
      h('h1', { class: 'huge' }, `Önce bu: ${label}`),
      h('p', { class: 'lead' }, 'Son tarihi geçti. Bitince her şey açılır, kısa sürüm de sayılır.')),
    h('div', null,
      h('div', { class: 'choices' },
        h('button', { class: 'solid', onclick: start('tam') }, `Tam sürüm (${sittingOf(ctx, missed.task)} dk)`),
        h('button', { class: 'outline', onclick: start('kisa') }, `Kısa sürüm (${short})`)),
      h('button', { class: 'plain', onclick: askSentences }, voice ? 'Şimdi konuşamam' : 'Bugün yapamam'),
      h('p', null, 'Telefonda kartlar ve cümleler açık.'))));

  function askSentences() {
    const count = h('p', { role: 'status' });
    const unlock = h('button', { class: 'solid', onclick: async () => {
      await ctx.record('unlock', { occ: missed.id, text: box.value.trim() });
      ctx.go('bugun');
    } }, 'Kilidi aç');
    const update = () => {
      const n = countSentences(box.value);
      count.textContent = `${Math.min(n, SENTENCES)} / ${SENTENCES} cümle`;
      unlock.disabled = n < SENTENCES;
    };
    const box = h('textarea', { lang: 'en', rows: 7, 'aria-label': 'Beş İngilizce cümle', oninput: update });
    el.replaceChildren(h('div', { class: 'lock' },
      h('div', null,
        h('h1', null, 'Beş İngilizce cümle yazın'),
        h('p', { class: 'lead' }, 'Kilit bugün için açılır, görev yarın yine burada olur. Neden yapamadığınızı ya da ne zaman yapacağınızı yazabilirsiniz. Her cümlede en az üç sözcük olsun.')),
      h('div', { class: 'half en' }, box),
      h('div', { class: 'choices' }, unlock, count, h('button', { class: 'plain', onclick: () => ctx.go('bugun') }, 'Vazgeç'))));
    update();
    box.focus();
  }
}
