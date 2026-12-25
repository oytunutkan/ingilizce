// Seviye sınavının konuşma bölümü. Cevap kaydedilir ve yazıya dökülür; kullanıcı metni düzeltip onaylar.
import { MINUTES } from '../core/level.js';
import { h, popup, whileBusy } from './dom.js';
import { opening, paragraphs, startView, stateKey } from './parts.js';
import { ratings, score } from './scoring.js';
import { half, plural, sessionHead } from './session.js';
import { voiceSteps } from './voice.js';

const KEY = stateKey('speaking');
const recordingName = (set, id) => `speaking-${set}-${id}`;

const lengthText = (seconds) => (seconds % 60 ? `${seconds} seconds` : plural(seconds / 60, 'minute'));

/**
 * @typedef {{set: string, answers: import('./parts.js').Answer[], draft?: import('./voice.js').Spoken, ready?: boolean}} State `draft`: onaylanmamış cevap
 */

/** @param {HTMLElement} el @param {any} ctx @param {{set: string, signal: AbortSignal, onDone: () => void}} options */
export async function render(el, ctx, { set, signal, onDone }) {
  const [prompts, kept] = await Promise.all([ctx.content.loadJson('level/speaking.json'), ctx.store.meta(KEY)]);
  if (signal.aborted) return;
  const questions = prompts[set];
  let mayType = false; // mikrofon bu açılışta açılamadıysa sonraki sorularda da yazılabilir
  const steps = voiceSteps(el, ctx, signal);

  function begin() {
    el.replaceChildren(startView(ctx, {
      part: 'speaking', en: `${plural(questions.length, 'question')}, ${MINUTES.speaking[set]} minutes.`,
      tr: ['Takılırsanız durup devam edin. Her cevaptan sonra yazıya dökülen metni düzeltebilirsiniz.',
        'Ses, yazıya dökülmek için tarayıcınızın şirketine gider: Edge\'de Microsoft, Chrome\'da Google. Kayıt yalnızca bu bilgisayarda kalır.'],
      onStart: () => next({ set, answers: [] }),
    }));
  }

  /** Durumu saklar ve sıradaki ekranı açar. @param {State} state */
  async function next(state) {
    await ctx.keep(KEY, state);
    if (!signal.aborted) await show(state);
  }

  function show(state) {
    if (state.ready) {
      return score(el, ctx, { part: 'speaking', set, answers: state.answers, signal, onDone: async () => {
        await ctx.keep(KEY, null);
        onDone();
      } });
    }
    scrollTo(0, 0);
    return state.draft ? review(state) : wait(state);
  }

  const placeOf = ({ answers }) => `Soru ${answers.length + 1} / ${questions.length}`;
  const questionOf = ({ answers }) => questions[answers.length];
  function turnOf(state) {
    const { id, text, seconds, prepare } = questionOf(state);
    return { place: placeOf(state), ask: paragraphs(text), seconds, prepare, name: recordingName(set, id), mayType: true };
  }

  /** Soru, mikrofon açılana kadar gizli durur. */
  function wait(state) {
    const { seconds, prepare } = questionOf(state);
    el.replaceChildren(h('div', { class: 'study start' },
      sessionHead(ctx, placeOf(state)),
      opening(`Question ${state.answers.length + 1}.`, `${prepare ? `${lengthText(prepare)} to prepare, ` : ''}${lengthText(seconds)} to talk.`),
      half('tr', h('p', { class: 'lead' }, prepare ? 'Hazır olunca soru görünür. Hazırlık süresi bitince kayıt başlar.' : 'Hazır olunca soru görünür ve kayıt başlar.'),
        h('button', { class: 'solid', onclick: () => answer(state) }, 'Hazırım'),
        mayType && h('button', { class: 'outline', onclick: () => next({ ...state, draft: { text: '', metrics: null, heard: false, ms: 0, typed: true } }) }, 'Söylediğimi yazacağım'))));
  }

  async function answer(state) {
    const draft = await steps.take(turnOf(state));
    mayType = Boolean(draft.typed);
    await next({ ...state, draft });
  }

  async function review(state) {
    const { answers } = state;
    const last = answers.length + 1 === questions.length;
    const draft = await steps.check(turnOf(state), state.draft, last ? 'Bitir' : 'Sonraki soru', (changed) => ctx.keep(KEY, { ...state, draft: changed }));
    const { text, metrics, typed } = draft;
    const accept = () => whileBusy(el, () => next({ set, answers: [...answers, { id: questionOf(state).id, text, metrics, ...(typed && { typed }) }], ready: last }));
    if (text) return accept();

    const nothing = last && answers.every((given) => !given.text);
    popup(el, 'Cevap boş', (close) => h('div', { class: 'ask' },
      h('p', null, nothing ? 'Öbür cevaplar da boş, puanlanacak bir şey yok.' : 'Boş bırakılan soru seviyenizi olduğundan düşük gösterebilir.'),
      h('button', { class: 'solid', onclick: () => { close(); review({ ...state, draft }); } }, 'Geri dön'),
      nothing ? h('button', { class: 'outline', onclick: async () => { await ctx.keep(KEY, null); begin(); } }, 'Baştan başla')
        : h('button', { class: 'outline', onclick: () => { close(); accept(); } }, 'Boş bırak')));
  }

  if (kept?.set === set) await show(kept);
  else begin();
}

/** Kayıtlar yalnızca konuşulan bilgisayarda dinlenebilir. */
export const explained = (ctx, result, options) => ratings(ctx, result, { ...options, recordingOf: (id) => ctx.store.getBlob(recordingName(result.set, id)) });
