// 4/3/2 anlatım: aynı konu üç kez, her seferinde daha kısa sürede anlatılır; aralarda bir hata düzeltilir.
// Hataları yapay zekâ seçer ya da kullanıcı kendi dökümünden bulur. Kısa sürümü tek turdur.
import { talkPrompt } from '../core/bridge.js';
import { dayLabel } from '../core/dates.js';
import { minutesOf } from '../core/effort.js';
import { roundOf, roundsFor, roundStats, wholeTalks } from '../core/fluency.js';
import { levelOf } from '../core/level.js';
import { countdown } from './clock.js';
import { h, popup, section, textField, typedIn, whileBusy } from './dom.js';
import { END_SHORT, LONG_PAUSE, mistakeList, paceRows, PRACTICED } from './parts.js';
import { CUT, forgetCode, pasteBox } from './paste.js';
import { recordingPlayer } from './player.js';
import { besideView, finishView, minuteText, openSession, screenOf, sessionHead } from './session.js';
import { shortTalk } from './tell.js';
import { topicLines, topicPicker, topicText } from './topic.js';
import { VOICE_GOES, voiceSteps } from './voice.js';

const STATE = 'talk';
const RECORDING = 'talk';
const PREPARE_MS = 180_000;
const [NOTES, NOTE_MAX] = [6, 30];
const SHORT_SECONDS = 120;
const TURNS = ['Birinci', 'İkinci', 'Üçüncü'];
const READING = { max: 180_000 }; // aralarda okunur, dokunulmadan geçen süre de sayılır

/** Son turun kaydı oturumun zamanıyla saklanır, Gelişim ilk ve son oturumunkini çalar. @param {number} ts */
export const recordingOf = (ts) => `${RECORDING}-${ts}`;

/**
 * Cihazda duran yarım anlatım. `text` son turun dökümü, `draft` ilk turun onaylanmamış hâli, `ms` konuşulan süre;
 * `errors` araçtan gelen ya da (`own`) kullanıcının bulduğu hatalar, `focus` bulduğu ama turunu daha yapmadığı, `partial`: rapor yarım geldi.
 * @typedef {{topic: import('../core/topics.js').Topic, step: 'prepare'|'check'|'ask'|'own'|'rest', plan: number[], notes: string[], rounds: import('../core/fluency.js').Round[],
 *   text: string, ms: number, errors: import('../core/mistakes.js').Mistake[], draft?: import('./voice.js').Spoken, own?: boolean, focus?: import('../core/mistakes.js').Mistake, partial?: boolean}} State
 */

/** @param {HTMLElement} el @param {any} ctx @param {{occ: string|null, size?: string, signal: AbortSignal}} options */
export async function render(el, ctx, { occ, size, signal }) {
  const task = occ?.split('@')[0] ?? 'talk'; // haftanın ikinci anlatımı ayrı görevdir
  const { short } = ctx.log.tasks.find((t) => t.id === task);
  const session = await openSession(ctx, { task, occ, signal });
  const voice = voiceSteps(el, ctx, signal);
  const show = screenOf(el, signal);
  const steps = { prepare, check, ask, own: correct, rest };
  /** @type {State|null} */
  let state = (await ctx.store.meta(STATE)) ?? null;
  const keep = (more) => ctx.keep(STATE, state = more && { ...state, ...more });
  async function turnTo(step, more) {
    session.tap(READING);
    await keep({ ...more, step });
    await steps[step]();
  }

  const place = () => `Tur ${state.rounds.length} / ${state.plan.length}`;
  const turnName = () => `${TURNS[state.rounds.length]} tur`;
  const nextMinutes = () => state.plan[state.rounds.length] / 60;
  const startOver = () => h('button', { type: 'button', class: 'plain', onclick: () => popup(el, 'Baştan başlansın mı?', (close) => h('div', { class: 'ask' },
    h('p', null, 'Biten turlar silinir, konuyu yeniden seçersiniz.'),
    h('button', { class: 'solid', onclick: () => {
      close();
      whileBusy(el, async () => {
        await forgetCode(ctx, 'talk');
        await keep(null);
        await choose();
      });
    } }, 'Baştan başla'),
    h('button', { class: 'plain', onclick: close }, 'Vazgeç'))) }, 'Baştan başla');

  const shortVersion = () => session.canEndShort() && h('button', { class: 'outline', onclick: chooseShort }, `Kısa sürüm (${short})`);
  /** Son gün anlatılmış turlar kısa sürüme yeter. */
  const endShort = (props = { type: 'button', onclick: () => endNow() }) => session.canEndShort() && h('button', { class: 'outline', ...props }, END_SHORT);
  const endNow = () => whileBusy(el, () => {
    session.tap(READING);
    return finish('short');
  });

  async function choose() {
    const plan = roundsFor(ctx.amounts.minutes[task]);
    const [first, second, third] = plan.map((seconds) => seconds / 60);
    show(sessionHead(ctx, '4/3/2 anlatım'), await topicPicker(ctx, {
      kinds: ['talk'],
      onPick: (topic) => turnTo('prepare', { topic, plan, notes: [], rounds: [], text: '', ms: 0, errors: [] }),
      body: [h('p', { class: 'lead' }, `Aynı konuyu üç kez anlatırsınız: ${first}, ${second} ve ${third} dakikada. Her turda daha az durursunuz.`), h('p', null, VOICE_GOES)],
      actions: shortVersion(),
    }));
  }

  const chooseShort = () => shortTalk(el, ctx, {
    session, signal, seconds: SHORT_SECONDS, name: RECORDING, back: { label: 'Üç turu da yapacağım', run: () => goOn() },
    record: (topic, spoken) => ctx.record('talk', { topic: topic.id, rounds: [roundOf(SHORT_SECONDS, spoken)], text: spoken.text }),
  });

  /** Üç dakika, yalnızca anahtar sözcükler. */
  function prepare() {
    const { topic, notes } = state;
    const status = h('p', { role: 'status' });
    const clock = countdown(ctx, { left: PREPARE_MS, signal, onTick: (left) => {
      if (left > 0) return;
      clock.end();
      status.textContent = 'Süre doldu, anlatmaya başlayın.';
    } });
    clock.el.className = 'huge';
    const boxes = Array.from({ length: NOTES }, (_, i) => h('input', {
      'aria-label': `Anahtar sözcük ${i + 1}`, value: notes[i], maxlength: NOTE_MAX, autocomplete: 'off', enterkeyhint: 'next',
      oninput: () => keep({ notes: boxes.map((box) => box.value) }),
      onkeydown: (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault(); // odak düğmeye geçerse aynı tuş ona basardı
        (boxes[i + 1] ?? go).focus();
      },
    }));
    const go = h('button', { class: 'solid', onclick: () => tellRound() }, 'Anlatmaya başla');
    show(besideView(ctx, `Tur 1 / ${state.plan.length}`, topicText(topic),
      clock.el, h('p', { class: 'lead' }, 'Aklınıza gelenleri not edin. Cümle yazmayın, sözcük yeter.'), h('div', { class: 'keys' }, boxes), status,
      h('div', { class: 'pair' }, go, shortVersion(), h('button', { class: 'plain', onclick: () => whileBusy(el, choose) }, 'Başka konu seç'))));
    boxes[0].focus();
    clock.start();
  }

  /** Sıradaki tur; ekranda konu, anahtar sözcükler ve düzeltme durur. @param {import('../core/mistakes.js').Mistake} [focus] bu turda doğrusu söylenecek */
  function turnOf(focus) {
    const { topic, plan, notes, rounds } = state;
    const words = notes.filter((note) => note.trim());
    return {
      place: `Tur ${rounds.length + 1} / ${plan.length}, ${nextMinutes()} dakika`, ask: topicLines(topic), seconds: plan[rounds.length],
      name: RECORDING,
      hints: [words.length > 0 && h('ul', { class: 'keywords' }, words.map((word) => h('li', null, word))),
        focus && h('p', { class: 'reminder' }, 'Doğrusu: ', h('b', { lang: 'en' }, focus.fix))],
    };
  }

  async function tellRound(focus) {
    const { plan, rounds } = state;
    const turn = turnOf(focus);
    session.tap(READING);
    const spoken = await voice.tell(turn);
    session.tap({ spoken: spoken.ms, max: (turn.seconds + 60) * 1000 });
    const ms = state.ms + spoken.ms;
    if (!rounds.length) return turnTo('check', { ms, draft: spoken });
    await keep({ ms, rounds: [...rounds, roundOf(turn.seconds, spoken)], text: spoken.text, focus: undefined });
    if (state.rounds.length === plan.length) await whileBusy(el, finish);
    else await turnTo(state.own ? 'own' : 'rest');
  }

  /** İlk turun dökümü araca gitmeden düzeltilir. */
  async function check() {
    const spoken = await voice.check(turnOf(), state.draft, 'Devam', (draft) => keep({ draft }));
    const { text } = spoken;
    await whileBusy(el, () => turnTo(text ? 'ask' : 'own', { text, own: !text, rounds: [roundOf(state.plan[0], spoken)], draft: undefined }));
  }

  const written = (text) => h('div', { class: 'written' }, text);

  async function ask() {
    const { topic, text } = state;
    show(besideView(ctx, place(), written(text),
      h('h1', null, 'Hatanızı görün'), h('p', { class: 'lead' }, 'Araç en çok üç hatanızı seçer. Her arada birini görür, sonraki turda doğrusunu söylersiniz.'),
      await pasteBox(el, ctx, {
        task: 'talk',
        prompt: (code) => talkPrompt({ code, topic, text, level: levelOf(ctx.events, 'speaking') }),
        giveUp: { label: 'Kendim düzelteceğim', run: () => whileBusy(el, async () => {
          await forgetCode(ctx, 'talk');
          await turnTo('own', { own: true });
        }) },
        onCopy: () => session.tap(READING),
        onReport: ({ errors }, partial) => turnTo('rest', { errors, partial }),
      }), h('div', { class: 'pair' }, endShort(), startOver())));
  }

  /** Biten turun hızı; ölçülemediyse söylenmez. */
  function paceLine() {
    const { wpm, pauses } = roundStats(state.rounds.at(-1));
    return wpm !== null && h('p', null, `Bu turda dakikada ${wpm} sözcük söylediniz, ${pauses ? `dakikada ${pauses.toLocaleString('tr')} kez uzun durdunuz` : 'hiç uzun durmadınız'}.`);
  }

  /** Araçtan gelen hatanın görüldüğü ara. */
  function rest() {
    const { topic, rounds, errors, partial } = state;
    const focus = errors[rounds.length - 1];
    const first = rounds.length === 1;
    show(besideView(ctx, place(), topicText(topic),
      h('h1', null, `Şimdi ${nextMinutes()} dakikada`), h('p', { class: 'lead' }, first ? 'Aynı konuyu baştan, daha kısa sürede anlatın.' : 'Bu kez ayrıntıları atın, durmadan anlatın.'),
      focus && h('div', { class: 'focus' }, h('h2', null, 'Bu turda doğrusunu söyleyin'), mistakeList([focus])),
      first && partial && h('p', null, CUT), first && !errors.length && h('p', null, 'Raporda hata yok.'), paceLine(),
      h('div', { class: 'pair' }, h('button', { class: 'solid', onclick: () => tellRound(focus) }, turnName()), endShort(), startOver())));
  }

  /** Kullanıcının kendi dökümünde yanlış bulduğu ara. */
  function correct() {
    const { topic, text, errors, focus: waiting } = state;
    const problem = h('p', { role: 'alert', class: 'problem' });
    const start = async (last) => {
      const { said, fix } = typedIn(form);
      problem.textContent = !said !== !fix ? 'İki kutuyu da doldurun ya da ikisini de boş bırakın.' : said && said === fix ? 'Doğrusu yanlışıyla aynı.' : '';
      if (problem.textContent) return;
      const focus = said ? { said, fix, type: null, tip: '' } : undefined;
      const others = waiting ? errors.slice(0, -1) : errors;
      await keep({ errors: focus ? [...others, focus] : others, focus });
      await (last ? endNow() : tellRound(focus)); // tur boyunca form kilitli kalır, ikinci dokunuş hatayı iki kez yazmaz
    };
    const field = (name, label) => textField({ name, label, value: waiting?.[name], long: true }, { lang: 'en', maxlength: 300 });
    const form = h('form', { onsubmit: (event) => { event.preventDefault(); whileBusy(form, () => start(event.submitter?.value === 'son')); } },
      field('said', 'Yanlış cümle'), field('fix', 'Doğrusu'), h('p', null, 'Yanlış bulamadıysanız ikisini de boş bırakın.'), problem,
      h('div', { class: 'pair' }, h('button', { class: 'solid' }, turnName()), endShort({ value: 'son' }), startOver()));
    /** Dökümde fareyle seçilen yer iki kutuya da girer; doğrusu onun üstünde düzeltilir. */
    const pick = () => {
      const { said, fix } = form.elements;
      const words = getSelection().toString().replace(/\s+/g, ' ').trim();
      if (!words) return;
      if (!fix.value || fix.value === said.value) fix.value = words;
      said.value = words;
      fix.focus();
    };

    const view = besideView(ctx, place(), text ? written(text) : topicText(topic),
      h('h1', null, 'Bir yanlış bulun'), h('p', { class: 'lead' }, text ? 'Soldaki dökümünüzde yanlış yeri fareyle seçin, sonra doğrusunu yazın. Sonraki turda onu söyleyin.'
        : 'Yanlış söylediğinizi fark ettiğiniz bir cümle varsa doğrusuyla yazın. Sonraki turda onu söyleyin.'), form, paceLine());
    if (text) view.querySelector('.half').addEventListener('click', pick);
    show(view);
  }

  /** @param {'full'|'short'} [kind] `short`: turların hepsi anlatılmadan bitirildi */
  async function finish(kind = 'full') {
    const { topic, rounds, text, errors, ms } = state;
    const first = wholeTalks(ctx.events).find((talk) => talk.rounds.every((round, i) => round.seconds === rounds[i]?.seconds));
    const recording = await ctx.store.getBlob(RECORDING);
    const { ts } = await ctx.record('talk', { topic: topic.id, rounds, text });
    if (recording && kind === 'full') await ctx.store.putBlob(recordingOf(ts), recording).catch(() => {}); // yer kalmadıysa sayılar yine de durur
    if (errors.length) await ctx.record('mistakes', { from: 'talk', items: errors });
    await session.finish(kind);
    await forgetCode(ctx, 'talk');
    await keep(null);
    show(finishView(ctx, {
      text: `${minuteText(minutesOf(ms))} of talking.`,
      notes: [`${rounds.length > 1 ? 'Son turunuzu' : 'Kendinizi'} bir kez dinleyin.`, errors.length > 0 && PRACTICED],
      more: [rounds.some((round) => roundStats(round).wpm !== null) && section('Akıcılık', paceTable(rounds, first), h('p', null, LONG_PAUSE)),
        recording && section(rounds.length > 1 ? 'Son turun kaydı' : 'Kaydınız', recordingPlayer(recording, signal)),
        errors.length > 0 && section('Hatalarınız', mistakeList(errors))],
    }));
  }

  /** Yarım kalan anlatım kaldığı yerden sürer. */
  async function goOn() {
    if (!state) await choose();
    else if (state.rounds.length === state.plan.length) await whileBusy(el, finish); // bitmiş ama yazılamamış
    else await steps[state.step]();
  }

  if (size === 'kisa' && session.canEndShort()) await chooseShort();
  else await goOn();
}

/** Turların hızı ve duraklaması yan yana, varsa ilk oturumunki altta. @param {import('../core/fluency.js').Round[]} rounds @param {{day: string, rounds: import('../core/fluency.js').Round[]}} [first] */
const paceTable = (rounds, first) => h('table', { class: 'pace' },
  h('thead', null, h('tr', null, h('td'), rounds.map(({ seconds }) => h('th', { scope: 'col' }, `${seconds / 60} dakika`)))),
  h('tbody', null, paceRows(rounds.map(roundStats))),
  first && h('tbody', null, h('tr', null, h('th', { colspan: rounds.length + 1, scope: 'rowgroup' }, `İlk oturum, ${dayLabel(first.day)}`)), paceRows(first.rounds.map(roundStats))));
