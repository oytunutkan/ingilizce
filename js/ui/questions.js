// Sırayla sorulan konuşma soruları: soru açılınca kayıt başlar, söylenen yazıya dökülür, kullanıcı düzeltip onaylar.
// Seviye sınavı ve İYS konuşması paylaşır.
import { h, popup, whileBusy } from './dom.js';
import { opening, paragraphs } from './parts.js';
import { recordingPlayer } from './player.js';
import { half, plural, sessionHead } from './session.js';
import { TYPED, voiceSteps } from './voice.js';

const CHECKING = { max: 180_000 }; // döküm okunurken dokunulmadan geçen süre de sayılır

const lengthText = (seconds) => (seconds % 60 ? `${seconds} seconds` : plural(seconds / 60, 'minute'));

/**
 * @param {HTMLElement} el @param {any} ctx
 * @param {{questions: {id: string, seconds: number, prepare?: number, text: string}[], state?: {answers?: import('./parts.js').Answer[], draft?: import('./voice.js').Spoken},
 *   keep: (state: {answers: import('./parts.js').Answer[], draft?: import('./voice.js').Spoken}) => any, name: (id: string) => string, blank: string, nothing: string,
 *   counts?: (answer: {text: string, typed?: boolean}) => boolean, guard?: boolean, instead?: (answers: import('./parts.js').Answer[]) => {label: string, run: () => any}|null, tap?: (options: {spoken?: number, max?: number}) => void, signal: AbortSignal}} options
 *   `state` yarım kalmış cevaplar, `draft` onaylanmamış olanı, `keep` onları saklar; `name` kaydın saklandığı ad; `blank` boş bırakılan cevapta, `nothing` hiç cevap yokken söylenen, `counts` neyin cevap sayıldığı;
 *   `guard`: sessiz ya da hemen bitirilmiş cevap yeniden kaydettirilir; `instead` sıradaki soru yerine önerilen iş; `tap` çalışma süresini tutar
 * @returns {Promise<import('./parts.js').Answer[]>} bütün cevaplar; hiç cevap yoksa ve baştan başlanacaksa boş liste
 */
export async function askQuestions(el, ctx, { questions, state: { answers = [], draft } = {}, keep, name, blank, nothing, counts = ({ text }) => text !== '', guard = false, instead = () => null, tap = () => {}, signal }) {
  const { take, tell, check } = voiceSteps(el, ctx, signal);
  let mayType = false; // mikrofon bu açılışta açılamadıysa sonraki sorularda da yazılabilir

  /** Soru, mikrofon açılana kadar gizli durur. @returns {Promise<boolean>} söylemek yerine yazılacak mı */
  const ready = ({ place, seconds, prepare }, number) => new Promise((resolve) => {
    const other = instead(answers);
    el.replaceChildren(h('div', { class: 'study start' },
      sessionHead(ctx, place),
      opening(`Question ${number}.`, `${prepare ? `${lengthText(prepare)} to prepare, ` : ''}${lengthText(seconds)} to talk.`),
      half('tr', h('p', { class: 'lead' }, prepare ? 'Hazır olunca soru görünür. Hazırlık süresi bitince kayıt başlar.' : 'Hazır olunca soru görünür ve kayıt başlar.'),
        h('button', { class: 'solid', onclick: () => resolve(false) }, 'Hazırım'),
        mayType && h('button', { class: 'outline', onclick: () => resolve(true) }, 'Söylediğimi yazacağım'),
        other && h('button', { class: 'outline', onclick: other.run }, other.label))));
    scrollTo(0, 0);
  });

  async function answer(turn, number) {
    const typing = await ready(turn, number);
    tap({});
    const spoken = typing ? TYPED : await (guard ? tell : take)(turn);
    tap({ spoken: spoken.ms, max: (turn.seconds + (turn.prepare ?? 0) + 60) * 1000 });
    mayType = Boolean(spoken.typed);
    return spoken;
  }

  /** @param {boolean} none hiç cevap verilmedi @returns {Promise<'back'|'leave'|'restart'>} */
  const askBlank = (none) => new Promise((resolve) => popup(el, 'Cevap boş', (close) => {
    const choice = (look, label, chosen) => h('button', { class: look, onclick: () => { resolve(chosen); close(); } }, label);
    return h('div', { class: 'ask' }, h('p', null, none ? nothing : blank), choice('solid', 'Geri dön', 'back'),
      none ? choice('outline', 'Baştan başla', 'restart') : choice('outline', 'Boş bırak', 'leave'));
  }, () => resolve('back')));

  while (answers.length < questions.length) {
    const number = answers.length + 1;
    const last = number === questions.length;
    const { id, text, seconds, prepare } = questions[number - 1];
    const turn = { place: `Soru ${number} / ${questions.length}`, ask: paragraphs(text), seconds, prepare, name: name(id), mayType: true };
    if (!draft) {
      draft = await answer(turn, number);
      await keep({ answers, draft });
    }
    scrollTo(0, 0);
    draft = await check(turn, draft, last ? 'Bitir' : 'Sonraki soru', (changed) => keep({ answers, draft: changed }));
    const given = { id, text: draft.text, metrics: draft.metrics, ...(draft.typed && { typed: true }) };
    if (!given.text) {
      const chosen = await askBlank(last && ![...answers, given].some(counts));
      if (chosen === 'restart') return [];
      if (chosen === 'back') continue;
    }
    tap(CHECKING);
    answers = [...answers, given];
    draft = undefined;
    await whileBusy(el, () => keep({ answers, draft }));
    if (signal.aborted) return new Promise(() => {});
  }
  return answers;
}

/** Ölçülen konuşma süresi ve duraklamalar; yazıda, ölçülemeyen ve sessiz kayıtta null. */
function measuredText({ metrics, typed }) {
  if (typed) return 'Yazarak cevapladınız.';
  if (!metrics?.talkMs) return null;
  const { talkMs, longPauses, longestMs } = metrics;
  const longest = (longestMs / 1000).toLocaleString('tr', { maximumFractionDigits: 1 });
  return `Konuşmanız ${Math.round(talkMs / 1000)} saniye sürdü${longPauses ? `, ${longPauses} kez bir saniyeden uzun durdunuz. En uzunu ${longest} saniye.` : ', uzun duraklama yok.'}`;
}

/** Verilen cevaplar; her biri sorusunun altında açılır. @param {(import('./parts.js').Answer & {question: string, recording?: Blob})[]} answers @param {{open?: boolean, signal: AbortSignal}} options `open`: açık durur */
export const answerList = (answers, { open = false, signal }) => answers.map((answer, i) => {
  const [first, ...rest] = answer.question.split('\n\n');
  const measured = measuredText(answer);
  return h('details', { open },
    h('summary', null, h('b', null, i + 1), h('span', { class: 'asks', lang: 'en' }, first)),
    h('div', { class: 'body' },
      rest.length > 0 && h('div', { lang: 'en' }, paragraphs(rest.join('\n\n'))),
      answer.recording && recordingPlayer(answer.recording, signal),
      h('p', { class: 'mine', lang: answer.text ? 'en' : 'tr' }, answer.text || 'Boş bıraktınız.'),
      measured && h('p', null, measured)));
});
