// YÖKDİL denemesi: sınav hızında bir takım soru. Doğrular ve açıklamalar en sonda gelir.
import { minutesOf } from '../core/effort.js';
import { nextSet, resultsOf, scoreSet } from '../core/practice.js';
import { countdown, whileVisible } from './clock.js';
import { h, onKeys, popup, whileBusy } from './dom.js';
import { END_SHORT } from './parts.js';
import { ownWork, recordPractice, shortWeek } from './practice.js';
import { half, minuteText, openSession, plural, sessionHead } from './session.js';
import { langOf, solutions, TYPES } from './solutions.js';

const SETS = [1, 2, 3, 4, 5, 6, 7, 8];
const PACE_MS = 135_000; // sınavda 80 soru için 180 dakika var
const LONGEST = 2; // sınav süresinin en çok iki katı çalışma sayılır, ekran açık unutulmuş olabilir
const SHORT = 5;
const STATE = 'yokdil-test'; // cihazda duran {set, from, to, answers, at, left, began}

const minutesAtPace = (count) => Math.round((count * PACE_MS) / 60_000);

/** Bu cihazda yarım kalmış deneme; takım bu arada bittiyse null. */
async function unfinished(ctx) {
  const kept = await ctx.store.meta(STATE);
  const over = kept && ctx.events.some(({ type, ts, data }) => type === 'practice' && data.exam === 'yokdil' && data.set === kept.set && ts > kept.began);
  return kept && !over ? kept : null;
}

/** @param {HTMLElement} el @param {any} ctx @param {{occ: string|null, size?: 'tam'|'kisa', signal: AbortSignal}} options */
export async function render(el, ctx, { occ, size, signal }) {
  const load = (set) => ctx.content.loadJson(`practice/yokdil-${set}.json`);
  let keys = {};
  onKeys(signal, (key) => keys[key.toLowerCase()]);

  async function start(goal, kept = null) {
    const session = await openSession(ctx, { task: 'yokdil', occ: goal, signal });
    const brief = shortWeek(ctx, session, 'yokdil');
    const { set, from } = kept ?? (brief ? await restOfSet() : null) ?? { set: nextSet(ctx.events, 'yokdil', SETS), from: 0 };
    const { items } = await load(set);
    if (signal.aborted) return;
    const state = kept ?? firstState({ set, from, to: from === 0 && (brief || (goal && size === 'kisa')) ? SHORT : items.length });
    const count = state.to - state.from;
    const answered = state.answers.filter((a) => a !== null).length;
    const left = Math.ceil(state.left / 60_000);
    const finishedSets = SETS.filter((id) => resultsOf(ctx.events, 'yokdil', id).length);

    el.replaceChildren(h('div', { class: 'study start' },
      sessionHead(ctx, 'YÖKDİL denemesi'),
      half('en', h('h1', { class: 'huge' }, `Set ${set}.`), h('p', { class: 'lead' }, `${plural(count, 'question')}, ${plural(minutesAtPace(count), 'minute')}.`)),
      half('tr',
        h('p', { class: 'lead' }, kept ? `${answered} soru cevaplandı, ${left > 0 ? `${left} dakika kaldı` : 'süre doldu'}.` : 'Süre sınavdaki hızla işler. Yanlış cevap puan götürmez, boş bırakmayın.'),
        brief && !kept && h('p', null, 'Haftanız kısa, bu kadarı yeter.'),
        h('button', { class: 'solid', onclick: () => ask(goal, session, items, state) }, kept ? 'Devam et' : 'Başla'),
        finishedSets.length > 0 && h('div', { class: 'sets' }, h('p', null, 'Açıklamaları yeniden okuyun:'),
          finishedSets.map((id) => h('button', { class: 'plain', onclick: () => reread(id, () => start(goal, kept)) }, `${id}. takım`))),
        ownWork(el, ctx, { exam: 'yokdil', session }))));
    scrollTo(0, 0);
  }

  /** Kısa haftada yarım bırakılan takımın kalanı; son takım bittiyse null. */
  async function restOfSet() {
    const last = ctx.events.findLast(({ type, data }) => type === 'practice' && data.exam === 'yokdil' && data.set !== null)?.data.set;
    if (!last) return null;
    const from = resultsOf(ctx.events, 'yokdil', last).length;
    return from < (await load(last)).items.length ? { set: last, from } : null;
  }

  const firstState = ({ set, from, to }) => ({ set, from, to, answers: Array(to - from).fill(null), at: 0, left: (to - from) * PACE_MS, began: ctx.now() });

  function ask(goal, session, items, state) {
    const { set, from, to, answers } = state;
    const lastAt = answers.length - 1;
    let { at } = state;
    let seenEnd = false;
    let shownText;
    const clock = countdown(ctx, { left: state.left, past: true, signal });
    const save = () => ctx.keep(STATE, { ...state, at, left: clock.left });
    const blanks = () => answers.flatMap((given, k) => (given === null ? [k] : []));
    const aside = h('div', { class: 'aside' });

    function choose(k) {
      answers[at] = k;
      save();
      offerEnd();
    }

    function go(place) {
      at = place;
      seenEnd ||= at === lastAt;
      save();
      draw();
    }

    const next = () => (at < lastAt ? go(at + 1) : end());

    function end() {
      const empty = blanks();
      if (!empty.length) return finish(answers.length);
      popup(el, `${empty.length} soru boş`, (close) => h('div', { class: 'ask' },
        h('p', null, 'Yanlış cevap puan götürmez, tahmin etmek boş bırakmaktan iyidir.'),
        h('button', { class: 'solid', onclick: () => { close(); go(empty[0]); } }, 'Boş sorulara dön'),
        h('button', { class: 'outline', onclick: () => { close(); finish(answers.length); } }, 'Yine de bitir')));
    }

    /** Sona gitmeden bitirmenin ya da kalan boşa gitmenin yolu. */
    function offerEnd() {
      const empty = blanks();
      const others = empty.filter((k) => k !== at);
      const answered = answers.length - empty.length;
      const lastAnswered = answers.findLastIndex((given) => given !== null);
      const offer = (name, action) => h('button', { class: 'plain', onclick: action }, name);
      aside.replaceChildren(...[
        at < lastAt && !empty.length && offer('Bitir', end),
        seenEnd && others.length && offer('Sonraki boş soru', () => go(others.find((k) => k > at) ?? others[0])),
        empty.length && answers.length > SHORT && answered >= SHORT && session.canEndShort() && offer(END_SHORT, () => finish(lastAnswered + 1)),
      ].filter(Boolean));
    }

    function draw() {
      const { type, passage, stem, options } = items[from + at];
      const radios = options.map((_, k) => h('input', { type: 'radio', name: 'cevap', checked: answers[at] === k, onchange: () => choose(k) }));
      const lang = langOf(options.join(' '));
      keys = { enter: next, ...Object.fromEntries(radios.flatMap((radio, k) => [[k + 1, () => radio.click()], ['abcde'[k], () => radio.click()]])) };
      const question = h('h1', { class: 'stem', lang: langOf(stem) }, stem);
      const instruction = h('p', { class: 'hint' }, TYPES[type].ask);
      el.replaceChildren(h('div', { class: 'study exam' },
        sessionHead(ctx, `Soru ${from + at + 1} / ${to}`, clock.el),
        passage ? h('div', { class: 'passage', lang: 'en' }, type === 'cloze' ? withMark(passage, stem) : passage) : h('div', { class: 'asked' }, instruction, question),
        h('fieldset', { class: 'answers', 'aria-label': 'Şıklar' }, passage && [instruction, question],
          radios.map((radio, k) => h('label', null, radio, h('span', { lang }, options[k])))),
        aside,
        h('footer', { class: 'acts' },
          h('button', { disabled: at === 0, onclick: () => go(at - 1) }, 'Önceki'),
          h('button', { class: 'main', onclick: next }, at < lastAt ? 'Sonraki' : 'Bitir'))));
      offerEnd();
      if (passage && passage === shownText) el.querySelector('.answers').scrollIntoView();
      else scrollTo(0, 0);
      shownText = passage;
    }

    /** @param {number} count sayılacak ilk soruların sayısı */
    const finish = (count) => whileBusy(el, async () => {
      clock.end();
      keys = {};
      const given = answers.slice(0, count);
      const planned = answers.length * PACE_MS;
      const minutes = Math.max(0.1, minutesOf(Math.min(planned - clock.left, LONGEST * planned)));
      const score = scoreSet({ items }, given, from);
      const whole = from + count === items.length;
      await recordPractice(ctx, session, whole || shortWeek(ctx, session, 'yokdil') ? 'full' : 'short', { exam: 'yokdil', set, from, minutes, ...score });
      await ctx.keep(STATE, null);

      const { right, total } = score;
      const pace = minutesAtPace(count);
      const rest = items.length - from - count;
      el.replaceChildren(h('div', { class: 'study over result' },
        half('en', h('h1', { class: 'huge' }, `${right} out of ${total}.`), h('p', { class: 'lead' }, `${minuteText(minutes)}.`)),
        half('tr',
          h('p', { class: 'lead' }, `${total} sorudan ${right} doğru.${Math.round(minutes) > pace ? ` ${Math.round(minutes)} dakika sürdü, sınav temposu ${pace} dakika.` : ''}`),
          whole
            ? h('button', { class: 'outline', onclick: () => start(null) }, 'Bir takım daha')
            : h('button', { class: 'outline', onclick: async () => {
              const again = await openSession(ctx, { task: 'yokdil', occ: goal, signal });
              ask(goal, again, items, firstState({ set, from: from + count, to: items.length }));
            } }, `Kalan ${rest} soru`),
          h('button', { class: 'solid', onclick: () => ctx.go('bugun') }, 'Bugün')),
        solutions(ctx, { items, from, results: given.map((_, k) => (score.wrong.includes(from + k) ? 'wrong' : 'right')), given })));
      scrollTo(0, 0);
    });

    whileVisible(clock, { signal, save });
    draw();
  }

  async function reread(set, back) {
    const { items } = await load(set);
    if (signal.aborted) return;
    keys = {};
    el.replaceChildren(h('div', { class: 'study result' },
      h('header', { class: 'bar' }, h('button', { class: 'plain', onclick: back }, 'Geri'), h('p', { role: 'status' }, `${set}. takım`)),
      solutions(ctx, { items, results: resultsOf(ctx.events, 'yokdil', set) })));
    scrollTo(0, 0);
  }

  await start(occ, await unfinished(ctx));
}

/** Parçada sorulan boşluğu işaretler. @param {string} passage @param {string} stem "3 numaralı boşluk" */
const withMark = (passage, stem) => passage.split(/(\(\d+\) ----)/).map((part) => (part === `(${parseInt(stem, 10)}) ----` ? h('mark', null, part) : part));
