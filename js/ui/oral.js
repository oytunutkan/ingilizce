// İYS biçiminde konuşma: beş soru sınavdaki sırası ve süreleriyle sorulur, sonra cevapların hepsine birden geri bildirim alınır.
// Kısa haftada üç soru sorulur. Kısa sürümü tek sorudur, geri bildirim istemez.
import { isBrief } from '../core/balance.js';
import { oralPrompt } from '../core/bridge.js';
import { levelOf } from '../core/level.js';
import { nextOral } from '../core/practice.js';
import { h, section, whileBusy } from './dom.js';
import { END_SHORT, mistakeList, opening } from './parts.js';
import { forgetCode, pasteBox, reportNotes } from './paste.js';
import { answerList, askQuestions } from './questions.js';
import { besideView, finishView, half, listenButton, minuteText, openSession, plural, screenOf, sessionHead } from './session.js';
import { VOICE_GOES } from './voice.js';

const STATE = 'oral';
const NAME = 'İYS konuşması';
const SHORT_QUESTION = 3; // hazırlıksız görüş sorusu
const FEW = [0, 2, 4]; // kısa haftanın soruları, her türden biri
const READING = { max: 180_000 };
const recordingName = (id) => `oral-${id}`;
/** Cevapların yarısından çoğu sesli mi? Yazılanlar görevi bitirmez. @param {import('./parts.js').Answer[]} answers */
const isAloud = (answers) => answers.filter(({ typed }) => !typed).length > answers.length / 2;

/**
 * Cihazda duran yarım oturum; `draft` onaylanmamış cevap, `few`: kısa haftada başlandı.
 * @typedef {{set: string, few?: boolean, answers: import('./parts.js').Answer[], draft?: import('./voice.js').Spoken,
 *   report?: {errors: import('../core/mistakes.js').Mistake[], better: {n: number, text: string}|null, focus: string[], partial: boolean}}} State
 */

/** @param {HTMLElement} el @param {any} ctx @param {{occ: string|null, size?: string, signal: AbortSignal}} options */
export async function render(el, ctx, { occ, size, signal }) {
  const [sets, kept] = await Promise.all([ctx.content.loadJson('practice/oral.json'), ctx.store.meta(STATE)]);
  const session = await openSession(ctx, { task: 'oral', occ, signal });
  const show = screenOf(el, signal);
  /** @type {State|null} */
  let state = kept ?? null;
  const keep = (more) => ctx.keep(STATE, state = more && { ...state, ...more });
  const nextSet = () => nextOral(ctx.events, Object.keys(sets));
  const questionsOf = ({ set, few }) => (few ? FEW.map((i) => sets[set][i]) : sets[set]);

  const ask = (questions, options) => askQuestions(el, ctx, {
    questions, guard: true, counts: ({ text, typed }) => text !== '' || !typed, tap: session.tap, signal,
    blank: 'Boş cevaba geri bildirim gelmez.', nothing: 'Hiçbir soruya cevap vermediniz, kaydedilecek bir şey yok.', ...options,
  });

  function begin() {
    const fresh = { set: nextSet(), few: isBrief(ctx.amounts.minutes.oral), answers: [] };
    const questions = questionsOf(fresh);
    const seconds = questions.reduce((sum, question) => sum + question.seconds + (question.prepare ?? 0), 0);
    show(h('div', { class: 'study start' }, sessionHead(ctx, NAME),
      opening('Speaking.', `${plural(questions.length, 'question')}, ${minuteText(seconds / 60)}.`),
      half('tr', h('p', { class: 'lead' }, `Sınavdaki sırayla: ${fresh.few ? 'kişisel bir soru, bir görüş sorusu' : 'iki kişisel soru, iki görüş sorusu'}, sonda hazırlık süreli geniş bir konu.`),
        h('p', null, 'Not almak için kâğıt kalem alın.'), h('p', null, VOICE_GOES),
        h('button', { class: 'solid', onclick: () => { state = fresh; run(); } }, 'Başla'),
        session.canEndShort() && h('button', { class: 'outline', onclick: shortButton.run }, shortButton.label))));
  }

  const shortButton = { label: 'Kısa sürüm (1 soru)', run: () => runShort() };

  /** Son gün yarım kalmış oturum: sesli verilmiş cevaplar kısa sürüme yeter. */
  function endingShort(answers) {
    if (!answers.length || !session.canEndShort()) return null;
    return isAloud(answers) ? { label: END_SHORT, run: () => whileBusy(el, () => finish('short')) } : shortButton;
  }

  async function run() {
    const answers = await ask(questionsOf(state), { state, keep, name: recordingName, instead: endingShort });
    if (!answers.length) {
      await keep(null);
      begin();
    } else if (answers.some(({ text }) => text)) await feedback();
    else await whileBusy(el, finish);
  }

  async function runShort() {
    const questions = [sets[nextSet()][SHORT_QUESTION]];
    const name = () => 'oral-short'; // yarım kalmış tam sürümün kaydına dokunmaz
    const answers = await ask(questions, { keep: () => {}, name });
    if (answers.length) await whileBusy(el, async () => show(await close({ set: null, answers }, { kind: 'short', questions, name })));
    else await goOn();
  }

  async function feedback() {
    const questions = questionsOf(state);
    const asked = state.answers.map((answer, i) => ({ ...answer, question: questions[i].text, seconds: questions[i].seconds }));
    show(besideView(ctx, NAME, asked.map(({ question, text }) => text && h('div', { class: 'told' }, h('h2', null, question.split('\n\n')[0]), h('p', { class: 'written' }, text))),
      h('h1', null, 'Önce neye çalışmalı?'), h('p', { class: 'lead' }, 'Araç cevaplarınızın hepsine birden bakar: neye çalışacağınızı söyler, birini geliştirir, hatalarınızı gösterir.'),
      await pasteBox(el, ctx, {
        task: 'oral',
        prompt: (code) => oralPrompt({ code, level: levelOf(ctx.events, 'speaking'), answers: asked }),
        giveUp: { label: 'Rapor almadan bitir', run: () => whileBusy(el, finish) },
        onCopy: () => session.tap(READING),
        onReport: async ({ errors, better, focus }, partial) => {
          await keep({ report: { errors, better, focus, partial } });
          await finish();
        },
      })));
  }

  /** @param {'full'|'short'} [kind] */
  async function finish(kind = 'full') {
    const view = await close(state, { kind, questions: questionsOf(state), name: recordingName });
    await forgetCode(ctx, 'oral');
    await keep(null);
    show(view);
  }

  /** Cevapları ve varsa raporu yazar, sonuç ekranını verir. */
  async function close({ set, answers, report }, { kind, questions, name }) {
    const { errors = [], focus = [] } = report ?? {};
    const better = answers[report?.better?.n - 1] ? report.better : null;
    const { goal } = session;
    session.tap(READING);
    await ctx.record('oral', { set, answers, better, focus });
    if (errors.length) await ctx.record('mistakes', { from: 'oral', items: errors });
    const aloud = isAloud(answers);
    const opened = !aloud && await session.finishTyped();
    if (aloud) await session.finish(kind);

    const recordings = await Promise.all(answers.map(({ id, typed }) => (typed ? undefined : ctx.store.getBlob(name(id)))));
    return finishView(ctx, {
      title: aloud ? 'Done.' : 'Saved.', text: `${plural(answers.length, 'answer')}, ${minuteText(session.minutes)}.`,
      notes: [
        !aloud && [goal && 'Görev sesli cevaplarla tamamlanır.', opened ? 'Kilit bugünlük açıldı.' : 'Bu çalışma fazladan sayıldı.'].filter(Boolean).join(' '),
        ...reportNotes(report),
        !report && aloud && `${answers.length > 1 ? 'Cevaplarınızı' : 'Cevabınızı'} bir kez dinleyin.`,
      ],
      more: [
        focus.length > 0 && section('Önce bunlara çalışın', h('ul', { class: 'focuses' }, focus.map((text) => h('li', null, text)))),
        better && section('Böyle de söylenebilir', h('h3', { lang: 'en' }, questions[better.n - 1].text.split('\n\n')[0]),
          h('p', { class: 'mine', lang: 'en' }, better.text), listenButton(ctx, better.text), h('p', null, 'Sesli okuyun, sonra bakmadan kendi sözlerinizle söyleyin.')),
        errors.length > 0 && section('Hatalarınız', mistakeList(errors)),
        section(answers.length > 1 ? 'Cevaplarınız' : 'Cevabınız', answerList(answers.map((answer, i) => ({ ...answer, question: questions[i].text, recording: recordings[i] })), { open: answers.length === 1, signal })),
      ],
    });
  }

  /** Yarım kalan oturum kaldığı yerden sürer. */
  async function goOn() {
    if (!state) begin();
    else if (state.report) await whileBusy(el, finish); // raporu gelmiş ama yazılamamış
    else await run();
  }

  if (size === 'kisa' && session.canEndShort()) await runShort();
  else await goOn();
}
