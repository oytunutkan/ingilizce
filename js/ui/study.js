// Çalış: bütün alıştırmalar. Günün görevi bittiyse buradan yapılan çalışma fazladan sayılır.
import { dayOf } from '../core/dates.js';
import { aimOf } from '../core/schedule.js';
import * as cards from './cards.js';
import * as chat from './chat.js';
import * as essay from './essay.js';
import * as iys from './iys.js';
import * as listen from './listen.js';
import * as oral from './oral.js';
import * as read from './read.js';
import * as say from './say.js';
import * as talk from './talk.js';
import * as yokdil from './yokdil.js';
import { h } from './dom.js';

const EXERCISES = {
  cards: { screen: cards, text: 'Kelimeleri tekrar edin, yenilerini öğrenin.' },
  say: { screen: say, text: 'Türkçe cümleyi 20 saniyede İngilizce söyleyin.' },
  listen: { screen: listen, text: 'Dinleyin, soruları cevaplayın, duyduğunuz iki cümleyi yazın.' },
  read: { screen: read, text: 'Okuyun, soruları cevaplayın, iki cümleyle özetleyin.' },
  chat: { screen: chat, text: 'Claude, ChatGPT ya da Gemini ile İngilizce konuşun.' },
  talk: { screen: talk, text: 'Aynı konuyu üç kez, her seferinde daha kısa sürede anlatın.' },
  write: { screen: essay, text: 'Yazın, ipuçlarıyla düzeltin, doğrusunu görün.' },
  oral: { screen: oral, text: 'Sınav biçiminde beş soru, sonra geri bildirim.' },
  yokdil: { screen: yokdil, text: 'Sınav hızında 12 soru, sonunda açıklamalar.' },
  iys: { screen: iys, text: 'ODTÜ\'nün resmî örnekleriyle süreli çalışma.' },
};

/** Haftada iki kez yapılan görevin ikincisi listede ayrı durmaz. */
const SECOND = { talk: 'retell' };
const exerciseOf = (task) => Object.keys(SECOND).find((name) => SECOND[name] === task) ?? task;

const taskOf = (ctx, id) => ctx.log.tasks.find((t) => t.id === id);
/** Çalışmanın sayılacağı görev; haftada iki kez yapılanda önce kaçan, sonra hiç yapılmamış, sonra yalnızca kısası yapılmış olan. */
function goalOf(ctx, name) {
  const goals = [name, SECOND[name]].filter(Boolean).map((task) => aimOf({ ts: ctx.now(), log: ctx.log, task })).filter(Boolean);
  return goals.find((id) => isPast(ctx, id)) ?? goals.find((id) => !ctx.log.done.has(id)) ?? goals[0] ?? null;
}
const isPast = (ctx, id) => id.split('@')[1] < dayOf(ctx.now());
const elsewhere = (ctx, id) => taskOf(ctx, id).pcOnly && ctx.device === 'phone';

/** @param {HTMLElement} el @param {any} ctx @param {{args: string[], signal: AbortSignal}} options */
export function render(el, ctx, { args: [id, size], signal }) {
  const list = () => el.replaceChildren(exercises(ctx));
  const [task, day] = (id ?? '').split('@');
  const name = exerciseOf(task);
  if (Object.hasOwn(EXERCISES, name) && !elsewhere(ctx, name)) {
    const asked = day && !(ctx.log.done.get(id) ?? []).some((d) => d.kind === 'full') ? id : null;
    return EXERCISES[name].screen.render(el, ctx, { occ: asked ?? goalOf(ctx, name), size, signal });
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
  const goal = goalOf(ctx, name);
  if (!goal) return 'Fazladan çalışma olarak sayılır';
  if (isPast(ctx, goal)) return 'Son tarihi geçen görev';
  return taskOf(ctx, name).weekly ? 'Bu haftanın görevi' : 'Bugünün görevi';
}
