// Seviye sınavının konuşma bölümü: sorular sorulur, verilen cevaplar puanlatılır.
import { MINUTES } from '../core/level.js';
import { startView, stateKey } from './parts.js';
import { askQuestions } from './questions.js';
import { ratings, score } from './scoring.js';
import { plural } from './session.js';
import { VOICE_GOES } from './voice.js';

const KEY = stateKey('speaking');
const recordingName = (set, id) => `speaking-${set}-${id}`;

/** Cihazda `{set, answers, draft?, ready?}` durur; `ready`: bütün cevaplar puanlanmayı bekliyor. @param {HTMLElement} el @param {any} ctx @param {{set: string, signal: AbortSignal, onDone: () => void}} options */
export async function render(el, ctx, { set, signal, onDone }) {
  const [prompts, kept] = await Promise.all([ctx.content.loadJson('level/speaking.json'), ctx.store.meta(KEY)]);
  if (signal.aborted) return;
  const questions = prompts[set];

  function begin() {
    el.replaceChildren(startView(ctx, {
      part: 'speaking', en: `${plural(questions.length, 'question')}, ${MINUTES.speaking[set]} minutes.`,
      tr: ['Takılırsanız durup devam edin. Her cevaptan sonra yazıya dökülen metni düzeltebilirsiniz.',
        VOICE_GOES],
      onStart: () => ask(),
    }));
  }

  async function ask(state) {
    const answers = await askQuestions(el, ctx, {
      questions, state, signal,
      keep: (next) => ctx.keep(KEY, { set, ...next, ready: next.answers.length === questions.length }),
      name: (id) => recordingName(set, id),
      blank: 'Boş bırakılan soru seviyenizi olduğundan düşük gösterebilir.',
      nothing: 'Öbür cevaplar da boş, puanlanacak bir şey yok.',
    });
    if (answers.length) {
      await score(el, ctx, { part: 'speaking', set, answers, signal, onDone: async () => {
        await ctx.keep(KEY, null);
        onDone();
      } });
    } else {
      await ctx.keep(KEY, null);
      begin();
    }
  }

  if (kept?.set === set) await ask(kept);
  else begin();
}

/** Kayıtlar yalnızca konuşulan bilgisayarda dinlenebilir. */
export const explained = (ctx, result, options) => ratings(ctx, result, { ...options, recordingOf: (id) => ctx.store.getBlob(recordingName(result.set, id)) });
