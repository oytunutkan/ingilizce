// Bunu İngilizce söyle: cümle görünür, 20 saniye içinde söylenir ya da yazılır, sonra örnek cevapla karşılaştırılır.
import { capturedItems, sentencesPrompt } from '../core/bridge.js';
import { dayOf } from '../core/dates.js';
import { levelsFrom } from '../core/level.js';
import { mistakeItems } from '../core/mistakes.js';
import { addedItems, pickSay, recentSentences, sayFrom } from '../core/say.js';
import { h, onKeys, whileBusy } from './dom.js';
import { CUT, pasteBox, requestPage } from './paste.js';
import { finishView, half, listenButton, minuteText, openSession, plural, seen, sessionHead } from './session.js';

const ANSWER_MS = 20_000;
const SHORT_COUNT = 2;
const MORE = 5;
const MARKS = [['Yanlış', 'wrong'], ['Anlam aynı', 'meaning'], ['Aynı', 'same']];

/** O gün cevaplanan cümle sayısı. @param {any} ctx @param {string} day */
export const saidOn = (ctx, day) => ctx.events.filter((e) => e.type === 'say' && dayOf(e.ts) === day).length;

/** Konuşmanın seviyesi ölçülmediyse kelimeninki. @param {any} ctx */
function levelNow({ events }) {
  const levels = levelsFrom(events);
  return (levels.speaking ?? levels.vocab)?.level ?? 'B1';
}

/** @param {HTMLElement} el @param {any} ctx @param {{occ: string|null, size?: string, signal: AbortSignal}} options `size` "iste": yeni cümle isteme */
export async function render(el, ctx, { occ, size, signal }) {
  if (size === 'iste') return renderRequest(el, ctx);
  const session = await openSession(ctx, { task: 'say', occ, signal });
  const pool = await ctx.content.loadSay();
  const day = dayOf(ctx.now());
  let items, at, saidBefore, shownAt, timer;
  let keys = {};
  onKeys(signal, (key) => keys[key]);
  signal.addEventListener('abort', () => clearTimeout(timer));

  function begin(count) {
    items = pickSay({
      items: [...pool, ...addedItems(ctx.events)], captured: capturedItems(ctx.events), mistakes: mistakeItems(ctx.events, day), state: sayFrom(ctx.events), day, count, csShare: ctx.settings.csShare,
      level: levelNow(ctx),
    });
    saidBefore = saidOn(ctx, day);
    at = 0;
    next();
  }

  function next() {
    if (at >= items.length) return over();
    shownAt = ctx.now();
    draw(null);
    timer = setTimeout(() => show(false), ANSWER_MS);
    if (items[at].dir === 'en-tr') ctx.speak(items[at].q);
  }

  /** @param {boolean} pressed "Sesli söyledim" denmesi; süre kendiliğinden dolduysa false */
  const show = (pressed) => whileBusy(el, async () => {
    clearTimeout(timer);
    const typed = el.querySelector('textarea').value.trim();
    const ms = Math.min(ctx.now() - shownAt, ANSWER_MS);
    session.tap();
    draw({ typed, ms, pressed });
    if (items[at].dir !== 'en-tr') ctx.speak(items[at].a);
    await seen();
  });

  const mark = (value, { typed, ms, pressed }) => whileBusy(el, async () => {
    const { id, dir } = items[at];
    // Süre dolup da cevap yanlışsa konuşulmamış sayılır; Türkçeye çevirmek İngilizce konuşma değildir.
    const spoken = !typed && dir !== 'en-tr' && (pressed || value !== 'wrong') ? ms : 0;
    session.tap({ spoken });
    await ctx.record('say', { s: id, mark: value, mode: typed ? 'text' : 'voice', sec: Math.round(ms / 1000) });
    at += 1;
    await next();
    await seen();
  });

  /** @param {{typed: string, ms: number, pressed: boolean}|null} answer null iken cevap beklenir */
  function draw(answer) {
    const { dir, q, a, alts, note } = items[at];
    const [from, to] = dir.split('-');
    const mistake = dir === 'en-en';
    const line = (name, text) => text && h('p', { class: name }, text);
    const ready = h('button', { class: 'main wide', onclick: () => show(true) }, 'Sesli söyledim');
    const typing = () => {
      clearTimeout(timer);
      el.querySelector('.clock').hidden = true;
      ready.textContent = 'Yazdım';
    };
    const box = h('textarea', {
      lang: to, rows: 2, 'aria-label': to === 'en' ? 'İngilizcesi' : 'Türkçesi', placeholder: to === 'en' ? 'Say it, or write it here' : 'Söyleyin ya da buraya yazın',
      oninput: typing, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); show(true); } },
    });
    const reply = answer
      ? [line('mine', answer.typed), h('p', { class: 'tag' }, to === 'en' ? 'Sample answer' : 'Örnek cevap'), h('h2', { class: 'sentence' }, a), to === 'en' && listenButton(ctx, a), alts.map((x) => line('lead', x))]
      : [h('div', { class: 'clock' }), box];

    keys = answer ? Object.fromEntries(MARKS.map(([, value], i) => [i + 1, () => mark(value, answer)])) : { ' ': () => show(true) };
    const enough = session.canEndShort() && saidBefore + at >= SHORT_COUNT;
    el.replaceChildren(h('div', { class: 'study' },
      sessionHead(ctx, `${items.length - at} cümle kaldı`),
      half(mistake ? 'tr' : from, mistake && line('tag', 'Şöyle demiştiniz. Doğrusunu söyleyin.'), h('h1', { class: mistake ? 'sentence said' : 'sentence', lang: from }, q), dir === 'en-tr' && listenButton(ctx, q)),
      half(to, reply),
      h('div', { class: 'aside' },
        answer && line('note', note),
        !answer && enough && h('button', { class: 'plain', onclick: endShort }, 'Kısa sürümü bitir')),
      h('footer', { class: 'acts' }, answer ? MARKS.map(([name, value]) => h('button', { class: value === 'same' ? 'main' : null, onclick: () => mark(value, answer) }, name)) : ready)));
    el.querySelector('.acts .main').focus({ preventScroll: true });
  }

  async function endShort() {
    clearTimeout(timer);
    await session.finish('short');
    ctx.go('bugun');
  }

  async function over() {
    keys = {};
    await session.finish();
    el.replaceChildren(finishView(ctx, {
      text: `${plural(saidBefore + at, 'sentence')}, ${minuteText(session.minutes)}.`,
      actions: [h('button', { class: 'outline', onclick: () => begin(MORE) }, `Biraz daha (${MORE} cümle)`)],
    }));
    ctx.done();
  }

  begin(session.goal ? Math.max(0, ctx.settings.sayPerDay - saidOn(ctx, session.goal.split('@')[1])) : MORE);
}

/** Hazır cümleler biterken yenilerini isteme (`calis/say/iste`). @param {HTMLElement} el @param {any} ctx */
async function renderRequest(el, ctx) {
  const show = (...body) => requestPage(el, ctx, h('div', { class: 'page' }, ...body));
  const recent = recentSentences(await ctx.content.loadSay(), ctx.events);

  async function onReport({ code, items }, partial) {
    await ctx.record('say_add', { code, items });
    show(h('h1', null, `${items.length} cümle eklendi`),
      partial && h('p', null, CUT),
      h('p', { class: 'lead' }, 'Sırası gelince "Bunu İngilizce söyle" alıştırmasında sorulur.'),
      h('button', { class: 'solid', onclick: ctx.leave }, 'Tamam'));
  }

  const prompt = (code) => sentencesPrompt({ code, level: levelNow(ctx), csShare: ctx.settings.csShare, recent });
  const box = await pasteBox(el, ctx, { task: 'sentences', prompt, onReport });
  show(h('h1', null, 'Yeni cümle isteyin'), h('p', { class: 'lead' }, 'Bir yapay zekâ aracı seviyenize göre 20 cümle yazar. Onlar da alıştırmada hazır cümleler gibi sorulur.'), box);
}
