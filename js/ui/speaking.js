// Seviye sınavının konuşma bölümü. Cevap kaydedilir ve yazıya dökülür; kullanıcı metni düzeltip onaylar.
import { MINUTES } from '../core/level.js';
import { analysePauses } from '../core/pauses.js';
import { closeMicrophone, openMicrophone, startRecording } from '../io/recorder.js';
import { transcribe } from '../io/transcribe.js';
import { countdown } from './clock.js';
import { h, popup, whileBusy } from './dom.js';
import { opening, paperView, paragraphs, startView, stateKey } from './parts.js';
import { recordingPlayer } from './player.js';
import { ratings, score } from './scoring.js';
import { half, plural, sessionHead } from './session.js';

const KEY = stateKey('speaking');
const TEXT_MAX = 5000;
const recordingName = (set, id) => `speaking-${set}-${id}`;

const REFUSED = {
  NotAllowedError: 'Mikrofon izni kapalı. Pencerenin üstündeki kilit simgesinden site izinlerini açıp mikrofona izin verin.',
  NotFoundError: 'Bağlı mikrofon bulunamadı. Mikrofonu ya da kulaklığı takıp yeniden deneyin.',
};
const IN_USE = 'Mikrofonu başka bir program kullanıyor olabilir. O programı kapatıp yeniden deneyin.';

const lengthText = (seconds) => (seconds % 60 ? `${seconds} seconds` : plural(seconds / 60, 'minute'));

/**
 * @typedef {{text: string, metrics: any, typed?: boolean, heard?: boolean}} Draft onaylanmamış cevap
 * @typedef {{set: string, answers: import('./parts.js').Answer[], draft?: Draft, ready?: boolean}} State
 */

/** @param {HTMLElement} el @param {any} ctx @param {{set: string, signal: AbortSignal, onDone: () => void}} options */
export async function render(el, ctx, { set, signal, onDone }) {
  const [prompts, kept] = await Promise.all([ctx.content.loadJson('level/speaking.json'), ctx.store.meta(KEY)]);
  if (signal.aborted) return;
  const questions = prompts[set];
  let mayType = false; // mikrofon bu açılışta açılamadıysa sonraki sorularda da yazılabilir
  let release = () => {}; // açık mikrofonu ve ses tanımayı kapatır
  signal.addEventListener('abort', () => release());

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
  const type = (state) => next({ ...state, draft: { text: '', metrics: null, typed: true } });

  /** Soru, mikrofon açılana kadar gizli durur. */
  function wait(state) {
    const { seconds, prepare } = questionOf(state);
    el.replaceChildren(h('div', { class: 'study start' },
      sessionHead(ctx, placeOf(state)),
      opening(`Question ${state.answers.length + 1}.`, `${prepare ? `${lengthText(prepare)} to prepare, ` : ''}${lengthText(seconds)} to talk.`),
      half('tr', h('p', { class: 'lead' }, prepare ? 'Hazır olunca soru görünür. Hazırlık süresi bitince kayıt başlar.' : 'Hazır olunca soru görünür ve kayıt başlar.'),
        h('button', { class: 'solid', onclick: () => open(state) }, 'Hazırım'),
        mayType && h('button', { class: 'outline', onclick: () => type(state) }, 'Söylediğimi yazacağım'))));
  }

  /** @param {State} state @param {boolean} [again] soru daha önce görüldüyse hazırlık süresi verilmez */
  const open = (state, again = false) => whileBusy(el, async () => {
    try {
      const stream = await openMicrophone();
      release = () => closeMicrophone(stream);
      if (signal.aborted) return release();
      if (questionOf(state).prepare && !again) prepare(state, stream);
      else record(state, stream);
    } catch (error) {
      release();
      refuse(state, error, again);
    }
  });

  function refuse(state, { name }, again) {
    mayType = true;
    el.replaceChildren(sessionHead(ctx, placeOf(state)), h('div', { class: 'page' },
      h('h1', null, 'Mikrofon açılamadı'), h('p', { class: 'lead' }, REFUSED[name] ?? IN_USE),
      h('div', { class: 'pair' },
        h('button', { class: 'solid', onclick: () => open(state, again) }, 'Yeniden dene'),
        h('button', { class: 'outline', onclick: () => type(state) }, 'Söylediğimi yazacağım'),
        h('button', { class: 'plain', onclick: ctx.leave }, 'Sonra yap'))));
  }

  /** Soru ve işleyen saat. */
  function timed(state, { seconds, status, action, onEnd }) {
    const line = h('p', { class: 'lead', role: 'status' }, status);
    const clock = countdown(ctx, { left: seconds * 1000, signal, onTick: (left) => { if (left <= 0) end(); } });
    const end = () => {
      clock.end();
      onEnd(line);
    };
    clock.el.className = 'huge';
    el.replaceChildren(h('div', { class: 'study speaking' },
      sessionHead(ctx, placeOf(state)),
      half('en', paragraphs(questionOf(state).text)),
      half('tr', line, clock.el, h('button', { class: 'solid', onclick: end }, action))));
    clock.start();
  }

  const prepare = (state, stream) => timed(state, {
    seconds: questionOf(state).prepare, status: 'Hazırlanın', action: 'Konuşmaya başla',
    onEnd: () => {
      try {
        record(state, stream);
      } catch (error) { // mikrofon hazırlanırken çekilmiş
        release();
        refuse(state, error, true);
      }
    },
  });

  function record(state, stream) {
    const { id, seconds } = questionOf(state);
    const recording = startRecording(stream);
    const listening = transcribe(stream.getAudioTracks()[0]);
    release = () => { listening.stop(); closeMicrophone(stream); };
    timed(state, { seconds, status: 'Kayıt sürüyor', action: 'Bitirdim', onEnd: (line) => whileBusy(el, async () => {
      line.textContent = 'Yazıya dökülüyor';
      const [{ blob, db, frameMs }, text] = await Promise.all([recording.stop(), listening.stop()]);
      closeMicrophone(stream);
      release = () => {};
      await ctx.store.putBlob(recordingName(set, id), blob).catch(() => {}); // yer kalmadıysa metin yine de alınır
      await next({ ...state, draft: { text, metrics: db && analysePauses(db, frameMs), heard: text !== '' } });
    }) });
  }

  /** Yazıya dökülen metin düzeltilir; mikrofonsuz cevapta doğrudan yazılır. */
  async function review(state) {
    const { draft, answers } = state;
    const { id, text: question } = questionOf(state);
    const last = answers.length + 1 === questions.length;
    const blob = await ctx.store.getBlob(recordingName(set, id));
    if (signal.aborted) return;

    const words = h('textarea', { lang: 'en', spellcheck: 'false', autocomplete: 'off', maxlength: TEXT_MAX, oninput: () => {
      draft.text = words.value;
      ctx.keep(KEY, state);
    } }, draft.text);

    const accept = () => whileBusy(el, () => {
      const { metrics, typed } = draft;
      const all = [...answers, { id, text: draft.text.trim(), metrics, ...(typed && { typed }) }];
      return next({ set, answers: all, ready: last });
    });

    function submit() {
      if (draft.text.trim()) return accept();
      const nothing = last && answers.every((answer) => !answer.text);
      popup(el, 'Cevap boş', (close) => h('div', { class: 'ask' },
        h('p', null, nothing ? 'Öbür cevaplar da boş, puanlanacak bir şey yok.' : 'Boş bırakılan soru seviyenizi olduğundan düşük gösterebilir.'),
        h('button', { class: 'solid', onclick: () => { close(); words.focus(); } }, 'Geri dön'),
        nothing ? h('button', { class: 'outline', onclick: async () => { await ctx.keep(KEY, null); begin(); } }, 'Baştan başla')
          : h('button', { class: 'outline', onclick: () => { close(); accept(); } }, 'Boş bırak')));
    }

    const hint = draft.typed ? 'Cevabı önce yüksek sesle söyleyin, sonra söylediğiniz gibi yazın.'
      : draft.heard ? 'Yanlış anlaşılan sözcükleri düzeltin. Kendi hatalarınızı düzeltmeyin, onlar da puanlanır.'
        : 'Yazıya dökülemedi. Kaydı dinleyip yazabilirsiniz.';
    el.replaceChildren(paperView(ctx, {
      head: [placeOf(state)], question,
      body: [
        h('p', { class: 'hint' }, hint),
        blob && recordingPlayer(blob, signal),
        h('label', null, 'Söyledikleriniz', words),
        !draft.typed && !draft.heard && h('button', { class: 'outline', onclick: () => open({ ...state, draft: undefined }, true) }, 'Yeniden kaydet'),
      ],
      action: last ? 'Bitir' : 'Sonraki soru', onNext: submit,
    }));
  }

  if (kept?.set === set) await show(kept);
  else begin();
}

/** Kayıtlar yalnızca konuşulan bilgisayarda dinlenebilir. */
export const explained = (ctx, result, options) => ratings(ctx, result, { ...options, recordingOf: (id) => ctx.store.getBlob(recordingName(result.set, id)) });
