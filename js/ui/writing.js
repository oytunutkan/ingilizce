// Seviye sınavının yazma bölümü: metinler sırayla yazılır, her birinin kendi süresi vardır. Yazılanlar anında saklanır.
import { countWords } from '../core/bridge.js';
import { MINUTES } from '../core/level.js';
import { countdown, whileVisible } from './clock.js';
import { h, whileBusy } from './dom.js';
import { paperView, paragraphs, startView, stateKey } from './parts.js';
import { ratings, score } from './scoring.js';
import { plural } from './session.js';

const KEY = stateKey('writing');
const TEXT_MAX = 5000;

/** @param {HTMLElement} el @param {any} ctx @param {{set: string, signal: AbortSignal, onDone: () => void}} options */
export async function render(el, ctx, { set, signal, onDone }) {
  const [prompts, kept] = await Promise.all([ctx.content.loadJson('level/writing.json'), ctx.store.meta(KEY)]);
  if (signal.aborted) return;
  const tasks = prompts[set];
  const blankPage = (answers) => ({ set, answers, text: '', left: tasks[answers.length].seconds * 1000 });

  if (kept?.set === set) return kept.ready ? rate(kept.answers) : write(kept);
  el.replaceChildren(startView(ctx, {
    part: 'writing', en: `${plural(tasks.length, 'text')}, ${MINUTES.writing[set]} minutes.`,
    tr: ['Süre yalnızca bu ekran açıkken işler. Sözlük ve çeviri kullanmayın.', 'Yazdıklarınızı sonunda bir yapay zekâ aracı puanlar.'],
    onStart: () => write(blankPage([])),
  }));

  function rate(answers) {
    return score(el, ctx, { part: 'writing', set, answers, signal, onDone: async () => {
      await ctx.keep(KEY, null);
      onDone();
    } });
  }

  /** @param {{set: string, answers: import('./parts.js').Answer[], text: string, left: number}} state */
  function write(state) {
    const place = state.answers.length;
    const { id, text: question } = tasks[place];
    const last = place + 1 === tasks.length;

    const page = h('textarea', { lang: 'en', spellcheck: 'false', autocomplete: 'off', maxlength: TEXT_MAX, oninput: () => {
      count.textContent = `${countWords(page.value)} kelime`;
      problem.textContent = '';
      save();
    } }, state.text);
    const count = h('p', { class: 'count' }, `${countWords(state.text)} kelime`);
    const problem = h('p', { role: 'alert', class: 'problem' });
    const over = h('div', { class: 'pair' });
    const clock = countdown(ctx, { left: state.left, signal, onTick: (left) => { if (left <= 0) timeUp(); } });
    const save = () => ctx.keep(KEY, { ...state, text: page.value, left: Math.max(0, clock.left) });

    function timeUp() {
      clock.end();
      page.readOnly = true;
      over.replaceChildren(h('p', { role: 'status' }, 'Süre doldu.'),
        ...(page.value.trim() ? [] : [h('button', { class: 'outline', onclick: () => write(blankPage(state.answers)) }, 'Süreyi yeniden başlat')]));
      save();
    }

    function submit() {
      const text = page.value.trim();
      if (!text) {
        problem.textContent = page.readOnly ? 'Boş metin puanlanamaz. Süreyi yeniden başlatın.' : 'Önce metninizi yazın.';
        page.focus();
        return;
      }
      whileBusy(el, async () => {
        clock.end();
        const answers = [...state.answers, { id, text }];
        const next = last ? { set, answers, ready: true } : blankPage(answers);
        await ctx.keep(KEY, next);
        await (last ? rate(answers) : write(next));
      });
    }

    el.replaceChildren(paperView(ctx, {
      head: [`Yazı ${place + 1} / ${tasks.length}`, clock.el], ask: paragraphs(question),
      body: [h('label', null, 'Metniniz', page), count, problem, over],
      action: last ? 'Bitir' : 'Sonraki yazı', onNext: submit,
    }));
    scrollTo(0, 0);
    page.focus();
    save();
    whileVisible(clock, { signal, save });
  }
}

export const explained = ratings;
