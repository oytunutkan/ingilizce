// Çalış: bütün alıştırmalar. Günün görevi bittiyse buradan yapılan çalışma fazladan sayılır.
import { aimOf } from '../core/schedule.js';
import * as cards from './cards.js';
import * as say from './say.js';
import { h } from './dom.js';

const EXERCISES = {
  cards: { screen: cards, text: 'Kelimeleri tekrar edin, yenilerini öğrenin.' },
  say: { screen: say, text: 'Türkçe cümleyi 20 saniyede İngilizce söyleyin.' },
};

/** @param {HTMLElement} el @param {any} ctx @param {{args: string[], signal: AbortSignal}} options */
export function render(el, ctx, { args: [id, size], signal }) {
  const list = () => el.replaceChildren(exercises(ctx));
  const [task, day] = (id ?? '').split('@');
  if (Object.hasOwn(EXERCISES, task)) {
    const asked = day && !(ctx.log.done.get(id) ?? []).some((d) => d.kind === 'full') ? id : null;
    return EXERCISES[task].screen.render(el, ctx, { occ: asked ?? aimOf({ ts: ctx.now(), log: ctx.log, task }), size, signal });
  }

  ctx.changes.addEventListener('arrived', list, { signal });
  list();
}

const exercises = (ctx) => h('div', { class: 'today' }, h('header', { class: 'day' }, h('h1', null, 'Çalış')), h('div', { class: 'blocks' },
  Object.entries(EXERCISES).map(([name, { text }]) => {
    const goal = aimOf({ ts: ctx.now(), log: ctx.log, task: name });
    return h('section', { class: 'block week' },
      h('h2', null, h('button', { onclick: () => ctx.go(`calis/${name}`) }, ctx.log.tasks.find((t) => t.id === name).label)),
      h('p', null, text), h('p', { class: 'hint' }, goal ? 'Bugünün görevi' : 'Fazladan çalışma olarak sayılır'));
  })));
