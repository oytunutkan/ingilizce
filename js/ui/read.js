// Okuma: metin ve soruları, açıklamalar, sonunda iki cümlelik özet. Sınavdaki uzunlukta olan metinde saat de işler, dolunca engellemez.
import { dayOf } from '../core/dates.js';
import { levelOf } from '../core/level.js';
import { nextTexts, readTexts } from '../core/read.js';
import { countSentences } from '../core/schedule.js';
import { addWordButton } from './addword.js';
import { askBlanks, explainedList, flipButton, GUESS, questionList, rightCount } from './choices.js';
import { countdown, whileVisible } from './clock.js';
import { h, whileBusy } from './dom.js';
import { loadWords, tappable } from './gloss.js';
import { finishedSince, finishView, minuteText, openSession, plural, screenOf, sessionHead } from './session.js';

const STATE = 'read';
const CLOCK_MINUTES = 15;
const CLOCK_MS = CLOCK_MINUTES * 60_000;
const QUIET_MS = 5 * 60_000; // uzun metin bu kadar süre dokunulmadan okunabilir
const TAP_MS = 5_000;
const SENTENCES = 2;
const SUMMARY_MAX = 600;
const END_SHORT = 'Kısa sürümü bitir';
const NEW_TEXT = { step: 'ask', answers: null, left: CLOCK_MS, summary: '' };

/**
 * Cihazda duran yarım oturum: metinleri ve açık olanın nerede kaldığı. `left` saatin kalanı, milisaniye.
 * @typedef {{ids: string[], at: number, began: number, step: 'ask'|'answers', answers: (number|null)[]|null, left: number, summary: string}} State
 */

/** @param {HTMLElement} el @param {any} ctx @param {{occ: string|null, signal: AbortSignal}} options */
export async function render(el, ctx, { occ, signal }) {
  const index = await ctx.content.loadJson('read/index.json');
  const session = await openSession(ctx, { task: 'read', occ, signal });
  const show = screenOf(el, signal);
  const keep = (state) => ctx.keep(STATE, state);
  const choose = (list, minutes) => nextTexts({ index: list, events: ctx.events, day: dayOf(ctx.now()), minutes, csShare: ctx.settings.csShare, level: levelOf(ctx.events, 'reading') });

  let touched = 0;
  function tap() {
    if (ctx.now() - touched < TAP_MS) return;
    touched = ctx.now();
    session.tap({ max: QUIET_MS });
  }
  el.addEventListener('click', tap, { signal });
  addEventListener('scroll', tap, { signal, capture: true, passive: true }); // bilgisayarda metin kendi içinde kayar

  async function load(id) {
    const { title, text, gloss, ...rest } = await ctx.content.loadJson(`read/${id}.json`);
    const words = await loadWords(ctx, gloss);
    return { ...rest, title, passage: h('article', { class: 'passage', lang: 'en' }, h('h1', null, title), tappable(ctx, text, words, signal), h('div', { lang: 'tr' }, addWordButton(ctx))) };
  }

  async function start() {
    const kept = await ctx.store.meta(STATE);
    const id = kept?.ids[kept.at];
    if (index.some((text) => text.id === id) && !finishedSince(ctx, 'read', id, kept.began)) return open(kept, keep);
    await open({ ids: choose(index, ctx.amounts.minutes.read), at: 0, began: ctx.now(), ...NEW_TEXT }, keep);
  }

  const again = () => whileBusy(el, start);

  /** Kısa sürüm ayrı bir metindir; yarım kalan uzun metin yerinde durur. */
  const startShort = () => whileBusy(el, () => open({ ids: choose(index.filter(({ kind }) => kind === 'normal'), 0), at: 0, began: ctx.now(), ...NEW_TEXT }, () => {}, true));

  /** Okunmuş bir metin, kullanıcının özetiyle. */
  const reopen = (id) => whileBusy(el, async () => {
    const { passage } = await load(id);
    const { summary } = ctx.events.filter(({ type, data }) => type === 'read' && data.id === id).at(-1).data;
    show(h('div', { class: 'study texts reading' },
      h('header', { class: 'bar' }, h('button', { class: 'plain', onclick: again }, 'Geri'), h('p', { role: 'status' }, 'Okuduklarınız')),
      passage, h('div', { class: 'questions solutions' }, h('h2', null, 'Özetiniz'), h('p', { class: 'mine', lang: 'en' }, summary))));
  });

  /** @param {State} state yerinde değişir @param {(state: State|null) => any} keep @param {boolean} [brief] kısa sürüm */
  async function open(state, keep, brief = false) {
    const { id, kind, questions, passage } = await load(state.ids[state.at]);
    state.answers ??= questions.map(() => null);
    const clock = kind === 'iys' && state.step === 'ask' && countdown(ctx, { left: state.left, past: true, signal });
    const save = () => {
      if (clock) state.left = clock.left;
      keep(state);
    };
    const change = (more) => {
      Object.assign(state, more);
      tap();
      save();
    };
    /** Başka metne geçilirken saat durur, kalanı saklanır. */
    const pause = () => {
      if (clock) clock.end();
      save();
    };

    /** @param {'text'|'questions'} view telefonda önce görünen yarı @param {any[]} work @param {HTMLElement} main @param {string} [toWork] */
    function draw(view, work, main, toWork) {
      const box = h('div', { class: 'study texts reading', 'data-view': view },
        sessionHead(ctx, state.ids.length > 1 ? `Metin ${state.at + 1} / ${state.ids.length}` : 'Okuma', state.step === 'ask' && clock && clock.el),
        passage, h('div', { class: `questions${state.step === 'ask' ? '' : ' solutions'}` }, work),
        h('footer', { class: 'acts' }, flipButton(() => box, { view, toWork }), main));
      show(box);
    }

    function ask() {
      const short = session.canEndShort() && (state.at ? h('button', { class: 'outline', onclick: endHere }, END_SHORT)
        : kind === 'iys' && h('button', { class: 'outline', onclick: () => { pause(); startShort(); } }, `Kısa sürüm (${ctx.log.tasks.find((t) => t.id === 'read').short})`));
      draw('text', [questionList({ questions, answers: state.answers, onChoose: change }), short, !brief && readList((other) => { pause(); reopen(other); })],
        h('button', { class: 'main', onclick: () => askBlanks(el, { answers: state.answers, why: GUESS, onGo: explain }) }, 'Cevapları göster'));
      if (clock) whileVisible(clock, { signal, save });
    }

    function explain() {
      if (clock) clock.end();
      change({ step: 'answers' });
      const main = h('button', { class: 'main', onclick: close }, brief ? END_SHORT : 'Metni bitir');
      const refresh = () => { main.disabled = countSentences(state.summary) < SENTENCES; };
      const area = h('textarea', { rows: 4, lang: 'en', autocomplete: 'off', spellcheck: 'true', maxlength: SUMMARY_MAX, oninput: () => { change({ summary: area.value }); refresh(); } }, state.summary);
      refresh();
      draw('questions', [
        h('h2', null, `${questions.length} sorudan ${rightCount(questions, state.answers)} doğru`),
        kind === 'iys' && h('p', null, `Süre: ${Math.max(1, Math.round((CLOCK_MS - state.left) / 60_000))} dakika. Sınavda bu uzunlukta bir metne ${CLOCK_MINUTES} dakika düşer.`),
        explainedList(questions, state.answers),
        h('label', { class: 'summary' }, h('b', null, 'Kısa özet'), h('span', null, 'Metni en az iki cümleyle, kendi sözlerinizle özetleyin.'), area),
      ], main, 'Cevaplara dön');
    }

    const close = () => whileBusy(el, async () => {
      await ctx.record('read', { id, right: rightCount(questions, state.answers), total: questions.length, summary: state.summary.trim() });
      const last = state.at === state.ids.length - 1;
      if (last) await session.finish(brief ? 'short' : 'full');
      const next = last ? null : { ...state, ...NEW_TEXT, at: state.at + 1 };
      await keep(next);
      if (next) await open(next, keep);
      else show(finishView(ctx, { title: brief ? 'Done, short version.' : 'Done.', text: `${plural(state.ids.length, 'text')}, ${minuteText(session.minutes)}.`, actions: [!brief && h('button', { class: 'outline', onclick: again }, 'Bir metin daha')] }));
    });

    /** İlk metin bitti; kısa sürüm için bu yeter. */
    const endHere = () => whileBusy(el, async () => {
      if (clock) clock.end();
      await session.finish('short');
      await keep(null);
      ctx.go('bugun');
    });

    if (state.step === 'ask') ask();
    else explain();
  }

  function readList(onOpen) {
    const texts = [...new Set(readTexts(index, ctx.events).reverse())];
    return texts.length > 0 && h('details', { class: 'own' }, h('summary', null, 'Okuduklarınız'),
      h('ul', null, texts.map(({ id, title }) => h('li', { lang: 'en' }, h('button', { class: 'plain', onclick: () => onOpen(id) }, title)))));
  }

  await start();
}
