// Kartlar: önce tekrarlar, sonra yeni kelimeler.
import { dayOf } from '../core/dates.js';
import { answerDrill, dropFromDrill, refillDrill, startDrill, withGap } from '../core/drill.js';
import { h, onKeys, whileBusy } from './dom.js';
import { cardQueue } from './queue.js';
import { finishView, half, listenButton, minuteText, openSession, plural, sessionHead } from './session.js';

const FULL_MS = 10 * 60_000;
const SHORT_CARDS = 5;
const MORE = 10;
const KINDS = {
  n: 'noun', v: 'verb', adj: 'adjective', adv: 'adverb', prep: 'preposition', conj: 'conjunction',
  pron: 'pronoun', det: 'determiner', num: 'number', int: 'interjection', pref: 'prefix',
};

/** @param {HTMLElement} el @param {any} ctx @param {{occ: string|null, signal: AbortSignal}} options */
export async function render(el, ctx, { occ, signal }) {
  const session = await openSession(ctx, { task: 'cards', occ, signal });
  const day = dayOf(ctx.now());
  const words = new Map();
  let drill, extra, open, answeredBefore;
  let keys = {};
  onKeys(signal, (key) => keys[key]);

  async function load(queue, list) {
    await Promise.all(list.map(async (w) => words.set(w, await queue.read(w))));
  }

  async function begin(more) {
    extra = more;
    const queue = await cardQueue(ctx, { day, extra });
    await load(queue, [...queue.due, ...queue.fresh]);
    answeredBefore = ctx.events.filter((e) => e.type === 'card' && dayOf(e.ts) === day).length;
    drill = startDrill(queue);
    next();
  }

  function next() {
    open = false;
    if (!drill.line.length) return over();
    draw();
    if (drill.line[0].kind === 'intro') ctx.speak(drill.line[0].w);
  }

  function show() {
    open = true;
    session.tap();
    draw();
    ctx.speak(drill.line[0].w);
  }

  const answer = (given) => whileBusy(el, async () => {
    session.tap();
    const { drill: after, event } = answerDrill(drill, given);
    drill = after;
    if (event) await ctx.record(event.type, event.data);
    if (given === 'known') {
      const queue = await cardQueue(ctx, { day, extra });
      drill = refillDrill(drill, queue.fresh);
      await load(queue, drill.line.map((s) => s.w).filter((w) => !words.has(w)));
    }
    if (session.goal && session.ms >= FULL_MS) await session.finish();
    await next();
  });

  function draw() {
    const step = drill.line[0];
    const word = words.get(step.w);
    const all = open || step.kind === 'intro';
    const asked = step.dir === 'tr-en' ? 'tr' : 'en';
    const title = (lang) => {
      const text = lang === 'en' ? step.w : word.tr;
      const longest = Math.max(...text.split(/\s+/).map((part) => part.length));
      return h(lang === asked ? 'h1' : 'h2', { class: lang === 'en' ? 'word' : 'word meaning', style: `--n:${longest}` }, text);
    };

    const line = (name, text) => text && h('p', { class: name }, text);
    const details = () => [line('kind', word.pos && word.pos.split(', ').map((k) => KINDS[k]).join(', ')), line('lead', word.ex), line('partner', word.col)];
    const english = asked === 'en' || all ? [title('en'), listenButton(ctx, step.w), all && details()] : [line('lead', withGap(word.ex, step.w))];
    const halves = { en: half('en', english), tr: half('tr', (asked === 'tr' || all) && title('tr')) };

    const button = (name, action, kind) => h('button', { class: kind, onclick: action }, name);
    const [first, second] = step.kind === 'intro' ? [['Öğreneceğim', 'learn'], ['Zaten biliyorum', 'known']] : [['Bilemedim', 'wrong'], ['Bildim', 'right']];
    const actions = all
      ? [button(first[0], () => answer(first[1]), step.kind === 'intro' ? 'main' : null), button(second[0], () => answer(second[1]), step.kind === 'intro' ? null : 'main')]
      : [button('Göster', show, 'main wide')];
    keys = all ? { 1: () => answer(first[1]), 2: () => answer(second[1]) } : { ' ': show };

    const enough = session.canEndShort() && answeredBefore + drill.answered >= SHORT_CARDS;
    el.replaceChildren(h('div', { class: 'study' },
      sessionHead(ctx, `${drill.line.length} kart kaldı`),
      asked === 'en' ? [halves.en, halves.tr] : [halves.tr, halves.en],
      h('div', { class: 'aside' },
        all && h('button', { class: 'plain', onclick: () => correct(word) }, 'Bu kart yanlış'),
        enough && h('button', { class: 'plain', onclick: endShort }, 'Kısa sürümü bitir')),
      h('footer', { class: 'acts' }, actions)));
    el.querySelector('.acts .main').focus({ preventScroll: true });
  }

  function correct(word) {
    const w = drill.line[0].w;
    const field = (name, label, required) => h('label', null, label, h('input', { name, value: word[name] ?? '', required, autocomplete: 'off' }));
    const save = async (event) => {
      event.preventDefault();
      const typed = Object.fromEntries([...new FormData(event.target)].map(([k, v]) => [k, v.trim()]));
      const changed = Object.fromEntries(Object.entries(typed).filter(([k, v]) => v !== (word[k] ?? '')));
      dialog.close();
      if (!Object.keys(changed).length) return;
      words.set(w, { ...word, ...changed });
      await ctx.record('card_fix', { w, ...changed });
      draw();
    };
    const hide = async () => {
      dialog.close();
      await ctx.record('card_fix', { w, hide: true });
      drill = dropFromDrill(drill, w);
      next();
    };
    const dialog = h('dialog', { 'aria-label': 'Kartı düzelt', onclose: () => dialog.remove() }, h('form', { onsubmit: save },
      field('tr', 'Türkçesi', true), field('ex', 'Örnek cümle'), field('col', 'Sık eş'),
      h('button', { class: 'solid' }, 'Düzelt'),
      h('button', { type: 'button', class: 'outline', onclick: hide }, 'Kartı gizle'),
      h('button', { type: 'button', class: 'plain', onclick: () => dialog.close() }, 'Vazgeç')));
    el.append(dialog);
    dialog.showModal();
  }

  async function endShort() {
    await session.finish('short');
    ctx.go('bugun');
  }

  async function over() {
    keys = {};
    const count = answeredBefore + drill.answered;
    await session.finish();
    el.replaceChildren(finishView(ctx, {
      text: `${plural(count, 'card')}, ${minuteText(session.minutes)}.`,
      actions: [h('button', { class: 'outline', onclick: () => begin(MORE) }, `Biraz daha (${MORE} kelime)`)],
    }));
    ctx.done();
  }

  await begin(0);
}
