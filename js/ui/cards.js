// Kartlar: önce tekrarlar, sonra yeni kelimeler.
import { dayOf } from '../core/dates.js';
import { CARD_LIMIT, cardMinutes } from '../core/effort.js';
import { answerDrill, dropFromDrill, refillDrill, startDrill, withGap } from '../core/drill.js';
import { h, meaningText, onKeys, popup, textField, typedIn, whileBusy } from './dom.js';
import { cardQueue } from './queue.js';
import { finishView, fit, half, listenButton, minuteText, openSession, plural, seen, sessionHead } from './session.js';

const FULL_MS = CARD_LIMIT * 60_000;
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

  const show = () => whileBusy(el, async () => {
    open = true;
    session.tap();
    draw();
    ctx.speak(drill.line[0].w);
    await seen();
  });

  const answer = (given) => whileBusy(el, async () => {
    session.tap();
    const { drill: after, event } = answerDrill(drill, given);
    if (event) await ctx.record(event.type, event.data);
    drill = after;
    if (given === 'known') {
      const queue = await cardQueue(ctx, { day, extra });
      drill = refillDrill(drill, queue.fresh);
      await load(queue, drill.line.map((s) => s.w).filter((w) => !words.has(w)));
    }
    if (session.goal && session.ms >= FULL_MS) {
      await session.finish();
      if (drill.line.length) return enough();
    }
    await next();
    await seen();
  });

  /** Uzun yığında kart sayısı değil, göreve kalan süre yazar. */
  function leftText() {
    const kinds = (kind) => drill.line.filter((step) => step.kind === kind).length;
    const minutes = Math.max(1, Math.ceil((FULL_MS - session.ms) / 60_000));
    return session.goal && cardMinutes({ due: kinds('ask'), fresh: kinds('intro') }) > minutes ? `${minutes} dakika kaldı` : `${drill.line.length} kart kaldı`;
  }

  function draw() {
    const step = drill.line[0];
    const word = words.get(step.w);
    const all = open || step.kind === 'intro';
    const asked = step.dir === 'tr-en' ? 'tr' : 'en';
    const title = (lang) => {
      const text = lang === 'en' ? step.w : meaningText(word.tr);
      return h(lang === asked ? 'h1' : 'h2', { class: lang === 'en' ? 'word' : 'word meaning', style: fit(text) }, text);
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

    const shortDone = session.canEndShort() && answeredBefore + drill.answered >= SHORT_CARDS;
    el.replaceChildren(h('div', { class: 'study' },
      sessionHead(ctx, leftText()),
      asked === 'en' ? [halves.en, halves.tr] : [halves.tr, halves.en],
      h('div', { class: 'aside' },
        all && h('button', { class: 'plain', onclick: () => correct(word) }, 'Bu kart yanlış'),
        shortDone && h('button', { class: 'plain', onclick: endShort }, 'Kısa sürümü bitir')),
      h('footer', { class: 'acts' }, actions)));
    el.querySelector('.acts .main').focus({ preventScroll: true });
  }

  function correct(word) {
    const w = drill.line[0].w;
    const save = async (typed) => {
      const changed = Object.fromEntries(Object.entries(typed).filter(([k, v]) => v !== (word[k] ?? '')));
      if (!Object.keys(changed).length) return;
      await ctx.record('card_fix', { w, ...changed });
      words.set(w, { ...word, ...changed });
      draw();
    };
    const hide = async () => {
      await ctx.record('card_fix', { w, hide: true });
      drill = dropFromDrill(drill, w);
      next();
    };
    popup(el, 'Kartı düzelt', (close) => h('form', { onsubmit: (event) => { event.preventDefault(); close(); save(typedIn(event.target)); } },
      textField({ name: 'tr', label: 'Türkçesi', value: word.tr }, { required: true }),
      textField({ name: 'ex', label: 'Örnek cümle', value: word.ex, long: true }, { lang: 'en' }),
      textField({ name: 'col', label: 'Sık eş', value: word.col ?? '' }, { lang: 'en' }),
      h('button', { class: 'solid' }, 'Düzelt'),
      h('button', { type: 'button', class: 'outline', onclick: () => { close(); hide(); } }, 'Kartı gizle'),
      h('button', { type: 'button', class: 'plain', onclick: close }, 'Vazgeç')));
  }

  async function endShort() {
    await session.finish('short');
    ctx.go('bugun');
  }

  function showDone(...actions) {
    keys = {};
    el.replaceChildren(finishView(ctx, { text: `${plural(answeredBefore + drill.answered, 'card')}, ${minuteText(session.minutes)}.`, actions }));
  }

  /** Görev bitti ama kart kaldı. */
  const enough = () => showDone(h('p', { class: 'lead' }, 'Bugünlük yeter, kalan kartlar bekleyebilir.'),
    h('button', { class: 'outline', onclick: next }, 'Kartlara devam et'));

  async function over() {
    keys = {};
    await session.finish();
    showDone(h('button', { class: 'outline', onclick: () => begin(MORE) }, `Biraz daha (${MORE} kelime)`));
    ctx.done();
  }

  await begin(0);
}
