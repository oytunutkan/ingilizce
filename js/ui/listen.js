// Dinleme: önce yalnızca ses, sonra sorular, metinle yeniden dinleme ve duyulduğu gibi yazılan iki cümle.
// Kısa parçada ana fikir sorulur, uzun parça sınavdaki gibi bir kez çalar, derste sorular not alındıktan sonra gelir.
import { dayOf } from '../core/dates.js';
import { levelOf } from '../core/level.js';
import { compareWords, heardPieces, nextPieces, piecesAhead, soundsOf } from '../core/listen.js';
import { fetchSounds, patience, playable, readySounds } from '../io/sounds.js';
import { addWordButton } from './addword.js';
import { askBlanks, explainedList, GUESS, questionList, rightCount } from './choices.js';
import { h, whileBusy } from './dom.js';
import { loadWords, tappable } from './gloss.js';
import { END_SHORT } from './parts.js';
import { freePlayer, player, stopSound } from './player.js';
import { finishedSince, finishView, half, minuteText, openSession, screenOf, sessionHead, tellWait } from './session.js';

const STATE = 'listen';
const TAP_MS = 15_000; // ses çalarken geçen süre dokunulmadan da sayılır
const SHORT_MINUTES = 10;
const DICTATION_TURNS = 3;
const HOW = {
  short: ['Önce metinsiz dinleyin. Soru ses bitince gelir.'],
  notes: ['Sorular ders bitince gelir. Not alın.', 'Kâğıda da yazabilirsiniz.'],
};
const WRITE = 'İki cümleyi duyduğunuz gibi yazın.';
const WAITING = { place: 'Dinleme', text: 'Ses bekleniyor', hint: 'Birkaç saniyede gelmezse bu cihaza inmiş bir parça açılır.' };
const NEW_PIECE = { step: 'listen', heard: false, answers: null, notes: '', typed: ['', ''] };

/**
 * Cihazda duran yarım oturum: sıradaki parçalar ve açık olanın nerede kaldığı.
 * @typedef {{ids: string[], at: number, began: number, step: 'listen'|'text'|'write', heard: boolean, answers: (number|null)[]|null, notes: string, typed: string[]}} State
 */

const loadIndex = (ctx) => ctx.content.loadJson('listen/index.json');
const choiceOf = (ctx, index) => ({
  index, events: ctx.events, day: dayOf(ctx.now()), minutes: ctx.amounts.minutes.listen, csShare: ctx.settings.csShare, level: levelOf(ctx.events, 'listening'),
});

/** Sıradaki oturumların sesleri. @param {any} ctx @returns {Promise<string[][]>} */
export const soundsAhead = async (ctx) => piecesAhead(choiceOf(ctx, await loadIndex(ctx))).map((ids) => ids.flatMap(soundsOf));

/** Sıradaki dinlemelerin sesleri internet varken iner. @param {any} ctx */
export async function fetchAhead(ctx) {
  fetchSounds((await soundsAhead(ctx).catch(() => [])).flat());
}

/** @param {HTMLElement} el @param {any} ctx @param {{occ: string|null, signal: AbortSignal}} options */
export async function render(el, ctx, { occ, signal }) {
  const index = await loadIndex(ctx);
  const session = await openSession(ctx, { task: 'listen', occ, signal });
  const show = screenOf(el, signal);
  async function load(id) {
    const piece = await ctx.content.loadJson(`listen/${id}.json`);
    return { ...piece, words: await loadWords(ctx, piece.gloss) };
  }
  const keep = (state) => ctx.keep(STATE, state);
  function draw(...body) {
    if (signal.aborted) return; // çalan ses yeni ekranındır
    stopSound();
    show(...body);
  }

  let touched = 0;
  function tap() {
    touched = ctx.now();
    session.tap();
  }
  const onTick = () => { if (ctx.now() - touched >= TAP_MS) tap(); };
  const listenFreely = (src, more) => freePlayer({ src, onTick, signal, ...more });

  /** @param {string[]} ids @param {AbortSignal} until */
  const opens = (ids, until) => tellWait(ctx, draw, WAITING, Promise.all(ids.flatMap(soundsOf).map((name) => playable(name, until))).then((all) => all.every(Boolean)));

  /** Sıradaki parçalar; sesleri açılmıyorsa bu cihaza inmiş olanlardan. @param {AbortSignal} until @param {Partial<import('../core/listen.js').Choice>} [more] */
  async function choose(until, more) {
    const choice = { ...choiceOf(ctx, index), ...more };
    const ids = nextPieces(choice);
    if (await opens(ids, until)) return ids;
    const stored = await readySounds();
    const ready = index.map(({ id }) => id).filter((id) => soundsOf(id).every((name) => stored.has(name)));
    return nextPieces({ ...choice, ready: new Set(ready) });
  }

  async function start() {
    const until = patience();
    const kept = await ctx.store.meta(STATE);
    const id = kept?.ids[kept.at];
    const over = !index.some((piece) => piece.id === id) || finishedSince(ctx, 'listen', id, kept.began);
    if (!over && await opens([id], until)) return open(kept, keep);
    const ids = await choose(until);
    if (signal.aborted) return; // beklerken çıkıldı, bu arada açılan yeni ekranın yeri ezilmez
    if (!ids.length) return nothing();
    const state = { ids, at: 0, began: ctx.now(), ...NEW_PIECE };
    if (over) keep(state); // sesi şimdi açılamayan yarım parça, yenisine başlanana kadar durur
    await open(state, keep);
  }

  const again = () => whileBusy(el, start);

  /** Kısa sürüm ayrı bir parçadır; yarım kalan uzun parça yerinde durur. */
  const startShort = () => whileBusy(el, async () => {
    const ids = await choose(patience(), { index: index.filter(({ kind }) => kind === 'short'), minutes: SHORT_MINUTES });
    if (!ids.length) return nothing();
    await open({ ids, at: 0, began: ctx.now(), ...NEW_PIECE }, () => {}, true);
  });

  function nothing() {
    const [here, device] = ctx.device === 'phone' ? ['Bu telefonda', 'phone'] : ['Bu bilgisayarda', 'computer'];
    draw(finishView(ctx, { title: 'Not here yet.', text: `The next recordings are not on this ${device}.`, notes: [`${here} hazır parça yok. İnternete bağlanınca sıradakiler iner.`] }));
  }

  /** Dinlenmiş bir parça, metniyle. */
  const reopen = (id) => whileBusy(el, async () => {
    const { title, text, words } = await load(id);
    draw(h('div', { class: 'study texts listening' },
      h('header', { class: 'bar' }, h('button', { class: 'plain', onclick: again }, 'Geri'), h('p', { role: 'status' }, 'Dinledikleriniz')),
      withText({ title, text, words, src: soundsOf(id)[0] })));
  });

  /** Metin, üstünde duran çalarıyla. @param {{title: string, text: string, words: import('../core/lemma.js').Words, src: string, note?: string|false}} options */
  const withText = ({ title, text, words, src, note }) => h('section', { class: 'half en follow', lang: 'en' }, h('h1', { class: 'sentence' }, title), note && h('p', { class: 'lead' }, note),
    h('div', { class: 'deck-bar' }, listenFreely(src)), tappable(ctx, text, words, signal), h('div', { lang: 'tr' }, addWordButton(ctx)));

  /** @param {State} state yerinde değişir @param {(state: State|null) => any} keep @param {boolean} [brief] kısa sürüm: bir dinleme ve ana fikir */
  async function open(state, keep, brief = false) {
    const { id, kind, title, text, words, questions, dictate } = await load(state.ids[state.at]);
    const [whole, ...sentences] = soundsOf(id);
    state.answers ??= questions.map(() => null);
    const steps = { listen, text: read, write };
    const save = () => keep(state);
    const change = (more) => {
      Object.assign(state, more);
      tap();
      save();
    };
    const turnTo = (step) => {
      change({ step });
      steps[step]();
    };

    const head = () => sessionHead(ctx, state.ids.length > 1 ? `Parça ${state.at + 1} / ${state.ids.length}` : 'Dinleme');
    const layout = (...body) => draw(h('div', { class: 'study texts listening' }, head(), body));
    const acts = (...buttons) => h('footer', { class: 'acts' }, buttons);
    const endShort = () => h('button', { type: 'button', class: 'outline', onclick: () => checked(() => close(null)) }, END_SHORT);
    const checked = (onGo) => askBlanks(el, { answers: state.answers, why: GUESS, onGo });

    function listen() {
      const work = h('div', { class: 'questions' });
      const main = h('button', { class: 'main', onclick: () => checked(() => (brief ? close(null) : turnTo('text'))) }, brief ? END_SHORT : kind === 'short' ? 'Metinle dinle' : 'Cevapları göster');
      const asked = () => state.heard || kind === 'long';

      function fill() {
        main.disabled = !state.heard;
        work.replaceChildren(...[
          asked() ? questionList({ questions, answers: state.answers, onChoose: () => change() }) : HOW[kind].map((line) => h('p', { class: 'lead' }, line)),
          !brief && session.canEndShort() && (kind !== 'short' ? h('button', { class: 'outline', onclick: startShort }, `Kısa sürüm (${ctx.log.tasks.find((t) => t.id === 'listen').short})`) : state.heard && endShort()),
          !brief && heardList(),
        ].flat().filter(Boolean));
      }
      function onEnd() {
        if (state.heard) return;
        const wasAsked = asked();
        change({ heard: true });
        if (wasAsked) main.disabled = false; // görünen sorular yeniden çizilmez, odak yerinde kalır
        else fill();
      }

      fill();
      layout(
        half('en', h('h1', { class: 'sentence' }, title),
          kind === 'notes' && h('label', { lang: 'tr' }, 'Notlarınız', h('textarea', { rows: 6, oninput: ({ target }) => change({ notes: target.value }) }, state.notes)),
          kind === 'short' ? listenFreely(whole, { onEnd }) : player({ src: whole, turns: 1, plays: Number(state.heard), onEnd, onTick, signal })),
        work, acts(main));
    }

    /** @param {boolean} [done] kısa sürüm bitti */
    function read(done = false) {
      layout(
        h('div', { class: 'questions solutions' },
          h('h2', null, `${questions.length} sorudan ${rightCount(questions, state.answers)} doğru`),
          explainedList(questions, state.answers),
          state.notes && h('details', null, h('summary', null, h('span', { class: 'asks' }, 'Notlarınız')), h('div', { class: 'body' }, h('p', { class: 'mine' }, state.notes))),
          !done && session.canEndShort() && endShort()),
        withText({ title, text, words, src: whole, note: done && 'Done, short version.' }),
        acts(done ? todayButton() : h('button', { class: 'main', onclick: () => turnTo('write') }, kind === 'short' ? 'Yeniden metinsiz' : 'Cümleleri yaz')));
    }

    function write() {
      const compare = () => askBlanks(el, {
        answers: state.typed.map((text) => text.trim() || null), why: 'Duyduğunuz kadarını yazın, bir sözcük bile sayılır.',
        kind: { name: 'cümle', back: 'Cümlelere dön', show: (first) => boxes[first].focus() },
        onGo: () => close(dictate.map((sentence, i) => compareWords(sentence, state.typed[i]))),
      });
      const boxes = sentences.map((_, i) => h('textarea', {
        rows: 2, lang: 'en', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', enterkeyhint: i ? 'done' : 'next',
        oninput: () => change({ typed: boxes.map((box) => box.value) }),
        onkeydown: (event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          if (i) compare();
          else boxes[1].focus();
        },
      }, state.typed[i]));
      layout(
        half('en', h('h1', { class: 'sentence' }, title), listenFreely(whole)),
        h('div', { class: 'questions dictation' }, h('p', { class: 'lead' }, kind === 'short' ? `Önce bütününü metinsiz bir kez daha dinleyin. ${WRITE}` : WRITE),
          sentences.map((src, i) => h('section', null, player({ src, turns: DICTATION_TURNS, onTick, signal }), h('label', null, `${i + 1}. cümle`, boxes[i])))),
        acts(h('button', { class: 'main', onclick: compare }, 'Karşılaştır')));
    }


    /** Parçayı yazar; oturumun son parçasıysa görev biter. @param {ReturnType<typeof compareWords>[]|null} written null ise kısa sürüm, cümleler yazılmadı */
    const close = (written) => whileBusy(el, async () => {
      tap();
      const sum = (key) => written.reduce((all, one) => all + one[key], 0);
      const words = written && { right: sum('right'), total: sum('total') };
      await ctx.record('listen', { id, right: rightCount(questions, state.answers), total: questions.length, words });
      const last = !words || state.at === state.ids.length - 1;
      if (last) await session.finish(words ? 'full' : 'short');
      if (last) state.ids = [id]; // oturum bitti, "Parça 1 / 2" yazmaz
      const next = last ? null : { ...state, ...NEW_PIECE, at: state.at + 1 };
      await keep(next);
      fetchAhead(ctx);
      if (words) compared(written, words, next);
      else read(true);
    });

    function compared(written, { right, total }, next) {
      layout(
        half('en', h('h1', { class: 'sentence' }, title), !next && h('p', { class: 'lead' }, `Done. ${minuteText(session.minutes)}.`), listenFreely(whole)),
        h('div', { class: 'questions dictation' }, h('h2', null, `${total} kelimeden ${right} doğru`),
          written.map(({ words }, i) => h('section', null, h('p', { class: 'solved', lang: 'en' }, words.map(correction)), listenFreely(sentences[i], { brief: true })))),
        next ? acts(session.canEndShort() && h('button', { onclick: endHere }, END_SHORT), h('button', { class: 'main', onclick: () => open(next, keep) }, 'Sonraki parça'))
          : acts(h('button', { onclick: again }, 'Bir parça daha'), todayButton()));
    }

    /** İki kısa parçanın ilki bitti; kısa sürüm için bu yeter. */
    const endHere = () => whileBusy(el, async () => {
      await session.finish('short');
      await keep(null);
      ctx.go('bugun');
    });

    steps[state.step]();
  }

  const todayButton = () => h('button', { class: 'main', onclick: () => ctx.go('bugun') }, 'Bugün');

  function heardList() {
    const pieces = [...new Set(heardPieces(index, ctx.events).reverse())];
    return pieces.length > 0 && h('details', { class: 'own' }, h('summary', null, 'Dinledikleriniz'),
      h('ul', null, pieces.map(({ id, title }) => h('li', { lang: 'en' }, h('button', { class: 'plain', onclick: () => reopen(id) }, title)))));
  }

  await start();
}

/** Yazılan sözün yerine doğrusu. */
const correction = ({ w, ok, typed }) => [typed && [h('del', null, typed), ' '], w && (ok ? w : h('mark', null, w)), ' '];
