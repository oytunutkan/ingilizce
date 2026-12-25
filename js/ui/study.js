// Çalış: bütün alıştırmalar. Günün görevi bittiyse buradan yapılan çalışma fazladan sayılır.
import { dayOf } from '../core/dates.js';
import { aimOf } from '../core/schedule.js';
import * as cards from './cards.js';
import * as chat from './chat.js';
import * as essay from './essay.js';
import * as iys from './iys.js';
import * as say from './say.js';
import * as yokdil from './yokdil.js';
import { h } from './dom.js';

const EXERCISES = {
  cards: { screen: cards, text: 'Kelimeleri tekrar edin, yenilerini öğrenin.' },
  say: { screen: say, text: 'Türkçe cümleyi 20 saniyede İngilizce söyleyin.' },
  chat: { screen: chat, text: 'Claude, ChatGPT ya da Gemini ile İngilizce konuşun.' },
  write: { screen: essay, text: 'Yazın, ipuçlarıyla düzeltin, doğrusunu görün.' },
  yokdil: { screen: yokdil, text: 'Sınav hızında 12 soru, sonunda açıklamalar.' },
  iys: { screen: iys, text: 'ODTÜ\'nün resmî örnekleriyle süreli çalışma.' },
};

const taskOf = (ctx, id) => ctx.log.tasks.find((t) => t.id === id);
const elsewhere = (ctx, id) => taskOf(ctx, id).pcOnly && ctx.device === 'phone';

/** @param {HTMLElement} el @param {any} ctx @param {{args: string[], signal: AbortSignal}} options */
export function render(el, ctx, { args: [id, size], signal }) {
  const list = () => el.replaceChildren(exercises(ctx));
  const [task, day] = (id ?? '').split('@');
  if (Object.hasOwn(EXERCISES, task) && !elsewhere(ctx, task)) {
    const asked = day && !(ctx.log.done.get(id) ?? []).some((d) => d.kind === 'full') ? id : null;
    return EXERCISES[task].screen.render(el, ctx, { occ: asked ?? aimOf({ ts: ctx.now(), log: ctx.log, task }), size, signal });
  }

  ctx.changes.addEventListener('arrived', list, { signal });
  list();
}

const exercises = (ctx) => h('div', { class: 'today exercises' }, h('header', { class: 'day' }, h('h1', null, 'Çalış')), h('div', { class: 'blocks' },
  Object.entries(EXERCISES).map(([name, { text }]) => {
    const { label } = taskOf(ctx, name);
    return h('section', { class: 'block week' },
      h('h2', null, elsewhere(ctx, name) ? label : h('button', { onclick: () => ctx.go(`calis/${name}`) }, label)),
      h('p', null, text), h('p', { class: 'hint' }, elsewhere(ctx, name) ? 'Bilgisayarda yapılır.' : countsAs(ctx, name)));
  })));

function countsAs(ctx, name) {
  const goal = aimOf({ ts: ctx.now(), log: ctx.log, task: name });
  if (!goal) return 'Fazladan çalışma olarak sayılır';
  if (goal.split('@')[1] < dayOf(ctx.now())) return 'Son tarihi geçen görev';
  return taskOf(ctx, name).weekly ? 'Bu haftanın görevi' : 'Bugünün görevi';
}
