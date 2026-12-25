// Seviye sınavının okuma ve dinleme bölümleri. Metinler cevaplara göre zorlaşır ya da kolaylaşır; açıklamalar en sonda gelir.
import { firstLevel, MINUTES, nextStep, pickText, placeTestlets, seenTexts } from '../core/level.js';
import { addWordButton } from './addword.js';
import { countdown, whileVisible } from './clock.js';
import { h, popup, whileBusy } from './dom.js';
import { paragraphs, startView, stateKey } from './parts.js';
import { player } from './player.js';
import { half, sessionHead } from './session.js';

const COUNT = { full: 3, short1: 2 };
const LEAVE_BLANK = 'Bilmediğiniz soruyu boş bırakın, tahmin sonucu bozar.';
const KINDS = {
  reading: { one: 'Metin', next: 'Sonraki metin', en: 'texts', how: ['Metinler cevaplarınıza göre zorlaşır ya da kolaylaşır.', LEAVE_BLANK] },
  listening: { one: 'Parça', next: 'Sonraki parça', en: 'recordings', how: ['Her parçayı en çok iki kez dinleyebilirsiniz. Dinlerken soruları okuyabilirsiniz.', LEAVE_BLANK] },
};

const soundOf = (id) => `content/audio/level/${id}.mp3`;
const loadTexts = (ctx, part) => ctx.content.loadJson(`level/${part}.json`);

/** Kayıtlar açılabiliyor mu? Açılamıyorsa hata atar, bölüm başlamaz; yoksa boş cevaplardan yanlış seviye yazılırdı. */
const needSounds = (texts) => Promise.all(texts.map(async ({ id }) => {
  const { ok, status } = await fetch(soundOf(id), { headers: { range: 'bytes=0-1' } });
  if (!ok) throw new Error(`${soundOf(id)}: ${status}`);
}));

/** @param {HTMLElement} el @param {any} ctx @param {{part: 'reading'|'listening', set: string, signal: AbortSignal, onDone: () => void}} options */
export async function render(el, ctx, { part, set, signal, onDone }) {
  const kind = KINDS[part];
  const [texts, kept] = await Promise.all([loadTexts(ctx, part), ctx.store.meta(stateKey(part))]);
  if (part === 'listening') await needSounds(texts);
  if (signal.aborted) return;
  const seen = seenTexts(ctx.events, part);
  const open = (level, done) => {
    const { id, questions } = pickText(texts, level, [...seen, ...done.map((x) => x.id)]);
    return { id, answers: questions.map(() => null), plays: 0 };
  };

  if (kept?.set === set && texts.some((x) => x.id === kept.id)) return ask(kept);
  const minutes = MINUTES[part][set];
  el.replaceChildren(startView(ctx, {
    part, en: `${COUNT[set]} ${kind.en}, ${minutes} minutes.`, tr: kind.how,
    onStart: () => ask({ set, done: [], ...open(firstLevel(ctx.events, set, part), []), left: minutes * 60_000 }),
  }));

  /** @param {{set: string, done: any[], id: string, answers: (number|null)[], plays: number, left: number}} state */
  function ask(state) {
    const clock = countdown(ctx, { left: state.left, signal, onTick: (left) => { if (left <= 0) timeUp(); } });
    const save = () => ctx.keep(stateKey(part), { ...state, left: Math.max(0, clock.left) });
    const current = () => texts.find((x) => x.id === state.id);
    let sound = null;

    /** Metni kapatır, sıradakinin düzeyini verir. */
    function close() {
      const { id, level, questions } = current();
      const right = questions.filter(({ answer }, i) => state.answers[i] === answer).length;
      state.done.push({ id, level, right, answers: state.answers });
      return nextStep(level, right);
    }

    const next = () => whileBusy(el, async () => {
      const level = close();
      if (state.done.length === COUNT[set]) return finish();
      Object.assign(state, open(level, state.done));
      await save();
      draw();
    });

    /** Süre bitince hiç dokunulmamış metin sayılmaz; hiç metin bitmediyse ilki sayılır. */
    const timeUp = () => whileBusy(el, async () => {
      if (!state.done.length || state.answers.some((given) => given !== null)) close();
      await finish();
    });

    async function finish() {
      clock.end();
      sound?.stop();
      await ctx.record('level', { set, part, level: placeTestlets(state.done), detail: { texts: state.done } });
      await ctx.keep(stateKey(part), null);
      onDone();
    }

    function submit() {
      const blank = state.answers.filter((given) => given === null).length;
      if (!blank) return next();
      popup(el, `${blank} soru boş`, (shut) => h('div', { class: 'ask' },
        h('p', null, 'Bilmiyorsanız boş bırakın, tahmin sonucu bozar.'),
        h('button', { class: 'solid', onclick: () => { shut(); next(); } }, 'Devam et'),
        h('button', { class: 'outline', onclick: () => { shut(); el.querySelectorAll('fieldset')[state.answers.indexOf(null)].scrollIntoView({ block: 'center' }); } }, 'Sorulara dön')));
    }

    /** İşaretli şıkka yeniden dokunmak soruyu boş bırakır. */
    function choose(event, question, place) {
      const again = state.answers[question] === place;
      event.target.checked = !again;
      state.answers[question] = again ? null : place;
      save();
    }

    const question = ({ q, options }, i) => h('fieldset', { class: 'answers', 'aria-labelledby': `soru-${i}` },
      h('h2', { class: 'stem', id: `soru-${i}`, lang: 'en' }, h('b', null, i + 1), h('span', null, q)),
      options.map((option, k) => h('label', null,
        h('input', { type: 'radio', name: `soru-${i}`, checked: state.answers[i] === k, onclick: (event) => choose(event, i, k) }), h('span', { lang: 'en' }, option))));

    function draw() {
      const { id, title, text, questions } = current();
      const place = state.done.length + 1;
      sound?.stop();
      sound = part === 'listening' ? player({ src: soundOf(id), plays: state.plays, signal, onPlay: (plays) => { state.plays = plays; save(); } }) : null;
      const box = h('div', { class: `study texts ${part}`, 'data-view': 'text' },
        sessionHead(ctx, `${kind.one} ${place} / ${COUNT[set]}`, clock.el),
        sound ? half('en', h('h1', { class: 'sentence' }, title), sound.controls) : h('article', { class: 'passage', lang: 'en' }, h('h1', null, title), paragraphs(text)),
        h('div', { class: 'questions' }, questions.map(question)),
        h('footer', { class: 'acts' }, !sound && flipButton(() => box), h('button', { class: 'main', onclick: submit }, place === COUNT[set] ? 'Bitir' : kind.next)));
      el.replaceChildren(box);
      scrollTo(0, 0);
    }

    draw();
    save();
    whileVisible(clock, { signal, save });
  }
}

/** Telefonda metin ve sorular sırayla görünür; ikisi de kaldığı yerden açılır. @param {() => HTMLElement} box */
function flipButton(box) {
  const places = { text: 0, questions: 0 };
  const button = h('button', { class: 'flip', onclick: () => {
    const { view } = box().dataset;
    const other = view === 'text' ? 'questions' : 'text';
    places[view] = scrollY;
    box().dataset.view = other;
    button.textContent = other === 'text' ? 'Sorulara geç' : 'Metne dön';
    scrollTo(0, places[other]);
  } }, 'Sorulara geç');
  return button;
}

const RESULTS = { right: 'Doğru', wrong: 'Yanlış', blank: 'Boş' };

/** Sonuç ekranında metinler ve soruların açıklamaları; doğru bilinenler kapalı gelir. @param {any} ctx @param {{part: 'reading'|'listening', detail: any}} result @returns {Promise<HTMLElement[]>} */
export async function explained(ctx, { part, detail }) {
  const texts = await loadTexts(ctx, part);
  return detail.texts.flatMap(({ id, level, right, answers }) => {
    const known = texts.find((x) => x.id === id);
    if (!known) return [];
    const { title, text, questions } = known;
    return h('section', { class: 'solutions' },
      h('h2', { lang: 'en' }, title),
      h('p', null, `${level} düzeyi, ${questions.length} sorudan ${right} doğru`),
      h('details', null, h('summary', null, 'Metni göster'), h('div', { class: 'body', lang: 'en' },
        part === 'listening' && h('audio', { controls: true, preload: 'none', src: soundOf(id) }), paragraphs(text), addWordButton(ctx))),
      questions.map(({ q, options, answer, why }, i) => {
        const result = answers[i] === answer ? 'right' : answers[i] === null ? 'blank' : 'wrong';
        return h('details', { open: result !== 'right' },
          h('summary', { class: result }, h('b', null, i + 1), h('span', { class: 'asks', lang: 'en' }, q), h('span', { class: 'mark' }, RESULTS[result])),
          h('div', { class: 'body' },
            h('p', null, 'Doğrusu: ', h('b', { lang: 'en' }, options[answer])),
            result === 'wrong' && h('p', null, 'Sizin cevabınız: ', h('span', { lang: 'en' }, options[answers[i]])),
            h('p', null, why)));
      }));
  });
}
