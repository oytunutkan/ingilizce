// Sınav denemelerinin ortak yanı: sonucun yazılması ve başka kaynaktan yapılan çalışma.
import { isBrief } from '../core/balance.js';
import { h, typedIn, whileBusy } from './dom.js';
import { finishView, plural } from './session.js';

/** Haftanın süresi yalnızca kısa sürüme mi yetiyor? O zaman kısa sürüm görevi hafta boyunca tam bitirir. @param {any} ctx @param {import('./session.js').Session} session @param {'iys'|'yokdil'} exam */
export const shortWeek = (ctx, session, exam) => session.goal !== null && isBrief(ctx.amounts.minutes[exam]);

/**
 * Denemeyi ve bitirdiği görevi yazar.
 * @param {any} ctx @param {import('./session.js').Session} session @param {'full'|'short'} kind
 * @param {{exam: 'iys'|'yokdil', set: number|null, from?: number, right: number|null, total: number|null, minutes: number, wrong?: number[]}} result
 *   `set` null ise kendi kaynağı; puanı olmayan çalışmada `right` ve `total` null
 */
export async function recordPractice(ctx, session, kind, { exam, set, from = 0, right, total, minutes, wrong = [] }) {
  await ctx.record('practice', { exam, set, from, right, total, minutes, wrong });
  await session.finish(kind, minutes);
}

/** "11 out of 16, 25 minutes." */
export const scoreText = ({ right, total, minutes }) => `${total === null ? '' : `${right} out of ${total}, `}${plural(Math.max(1, Math.round(minutes)), 'minute')}.`;

/** @param {HTMLElement} el sonucun yazılacağı ekran @param {any} ctx @param {{exam: 'iys'|'yokdil', session: import('./session.js').Session}} options */
export function ownWork(el, ctx, { exam, session }) {
  const scored = exam === 'yokdil';
  const problem = h('p', { class: 'problem', role: 'alert' });
  const number = (name, label, min, max, required = true) => h('label', null, label, h('input', { name, type: 'number', inputmode: 'numeric', min, max, required }));
  const save = (form) => whileBusy(el, async () => {
    const [right, total, minutes] = ['right', 'total', 'minutes'].map((name) => { const { [name]: text } = typedIn(form); return text === '' ? null : Number(text); });
    if ((right === null) !== (total === null)) problem.textContent = 'Doğru sayısıyla soru sayısını birlikte yazın.';
    else if (right > total) problem.textContent = 'Doğru sayısı soru sayısından büyük olamaz.';
    else {
      const result = { exam, set: null, right, total, minutes };
      await recordPractice(ctx, session, 'full', result);
      el.replaceChildren(finishView(ctx, { text: scoreText(result) }));
    }
  });

  return h('details', { class: 'own' }, h('summary', null, 'Kendi kaynağımdan çalıştım'),
    h('form', { onsubmit: (event) => { event.preventDefault(); save(event.target); } },
      h('p', null, scored ? 'Kitabınızdan ya da çıkmış sorulardan çözdükleriniz de haftanın denemesi sayılır.'
        : 'Başka bir kitap ya da siteyle çalıştıysanız o da haftanın denemesi sayılır. Yazma ve konuşmada soru sayılarını boş bırakın.'),
      h('div', { class: 'numbers' }, number('right', 'Doğru sayısı', 0, 200, scored), number('total', 'Soru sayısı', 1, 200, scored), number('minutes', 'Dakika', 1, 300)),
      problem,
      h('button', { class: 'outline' }, 'Kaydet')));
}
