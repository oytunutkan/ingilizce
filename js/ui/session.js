// Bir çalışma oturumunun ortak yanları: etkin süre, görevin bitmesi, yarım kalan dakikalar, başlık ve bitiş ekranı.
import { startEffort, addEffort, minutesOf } from '../core/effort.js';
import { dayOf } from '../core/dates.js';
import { shortOpen } from '../core/schedule.js';
import { h } from './dom.js';

const UNFINISHED = 'unfinished'; // cihazda duran {[görev]: {ms, voiceMs}}
const SEEN_MS = 300;
const LONG_MS = 500; // bundan uzun süren iş söylenir

/**
 * @typedef {Awaited<ReturnType<typeof openSession>>} Session
 * @param {any} ctx @param {{task: string, occ: string|null, signal: AbortSignal}} options `occ` null ise fazladan çalışma
 */
export async function openSession(ctx, { task, occ, signal }) {
  const waiting = (await ctx.store.meta(UNFINISHED)) ?? {};
  let effort = startEffort(ctx.now(), waiting[task]);
  let goal = occ;
  let written = 0; // bu oturumda yazılmış süre
  const keep = () => ctx.keep(UNFINISHED, { ...waiting, [task]: { ms: effort.ms, voiceMs: effort.voiceMs } });

  const session = {
    /** Oturumun sayılacağı görev; bittikten sonra ve fazladan çalışmada null. */
    get goal() { return goal; },
    get ms() { return effort.ms; },
    /** Bu oturumun bütün süresi. */
    get minutes() { return minutesOf(written + effort.ms); },
    canEndShort: () => goal !== null && shortOpen(goal, ctx.now()),
    /** @param {{spoken?: number, max?: number}} [options] */
    tap(options) {
      effort = addEffort(effort, ctx.now(), options);
      keep();
    },
    /** Görevi yazar; oturum sürerse kalanı fazladan sayılır. Süreyi kendi saatiyle tutan ekranlar dakikaları kendileri verir. @param {'full'|'short'|'extra'} [kind] @param {number} [minutes] @param {number} [voice] sesli konuşulan kısım */
    async finish(kind = 'full', minutes, voice) {
      if (goal === null && !minutes && !effort.ms) return;
      const before = { goal, written, effort };
      const extra = goal === null || kind === 'extra';
      const data = { task, occ: extra ? null : goal, kind: extra ? 'extra' : kind, minutes: Math.max(0.1, minutes ?? minutesOf(effort.ms)), voice: voice ?? minutesOf(effort.voiceMs) };
      if (!extra) goal = null;
      written += effort.ms;
      effort = startEffort(ctx.now());
      try {
        const writing = ctx.record('task', data);
        keep();
        await writing;
      } catch (error) {
        ({ goal, written, effort } = before); // yazılamayan iş bitmiş sayılmaz
        keep();
        throw error;
      }
      ctx.finished = data.occ ?? ctx.finished;
    },
    /** Sesli yapılacak iş yazarak yapıldı: çalışma fazladan sayılır, görev açık kalır; son tarihi geçmişse bilgisayar bugünlük açılır. @param {number} [minutes] @param {number} [voice] @returns {Promise<boolean>} kilit açıldı mı */
    async finishTyped(minutes, voice) {
      await session.finish('extra', minutes, voice);
      const missed = goal !== null && goal.split('@')[1] < dayOf(ctx.now());
      if (missed) await ctx.record('unlock', { occ: goal });
      return missed;
    },
  };
  signal.addEventListener('abort', () => { if (goal === null) session.finish(); });
  return session;
}

/** İşi bitmiş ama son ekranı görülmeden kapatılmış görevi, yarım kalan dakikalarıyla yazar. @param {any} ctx @param {{task: string, occ: string}} goal */
export async function closeWaiting(ctx, { task, occ }) {
  const { [task]: carried, ...rest } = (await ctx.store.meta(UNFINISHED)) ?? {};
  await ctx.record('task', { task, occ, kind: 'full', minutes: minutesOf(carried?.ms ?? 0), voice: minutesOf(carried?.voiceMs ?? 0) });
  await ctx.keep(UNFINISHED, rest);
}

/** Yarım kalan parça bu arada bitirildi mi? Öbür cihazda da bitmiş olabilir. @param {any} ctx @param {string} type olayın türü @param {string} id @param {number} since */
export const finishedSince = (ctx, type, id, since) => ctx.events.some((e) => e.type === type && e.data.id === id && e.ts > since);

/** Ekranın içini değiştiren işlev; bu arada başka sayfaya geçildiyse bir şey yapmaz. @param {HTMLElement} el @param {AbortSignal} signal */
export const screenOf = (el, signal) => (...body) => {
  if (signal.aborted) return;
  el.replaceChildren(...body);
  scrollTo(0, 0);
};

/** @param {any} ctx @param {string} left kalan iş @param {...HTMLElement} more */
export const sessionHead = (ctx, left, ...more) => h('header', { class: 'bar' },
  h('button', { class: 'plain', onclick: ctx.leave }, 'Kapat'), h('p', { role: 'status' }, left), ...more);

/**
 * İş uzarsa ne beklendiği söylenir, ekran boş ya da cevapsız kalmaz; kısa süren işte hiç görünmez.
 * @template T @param {any} ctx @param {(...body: HTMLElement[]) => void} show @param {{place: string, text: string, hint?: string}} sign @param {Promise<T>} work @returns {Promise<T>}
 */
export function tellWait(ctx, show, { place, text, hint }, work) {
  const timer = setTimeout(() => show(sessionHead(ctx, place), h('div', { class: 'page' }, h('p', { class: 'lead', role: 'status' }, text), hint && h('p', { class: 'hint' }, hint))), LONG_MS);
  return work.finally(() => clearTimeout(timer));
}

/** Yeni gelen soru ya da cevap görünene kadar dokunuş sayılmaz; aceleyle yapılan ikinci dokunuş görülmemiş cevabı puanlardı. */
export const seen = () => new Promise((resolve) => { setTimeout(resolve, SEEN_MS); });

/** İngilizce ve Türkçe birimler. */
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const minuteText = (minutes) => plural(Math.max(1, Math.round(minutes)), 'minute');

/** Biten iş İngilizce söylenir. @param {any} ctx @param {{title?: string, text: string, notes?: any[], actions?: any[], more?: any[]}} options `notes` Türkçe yarıda söylenenler, `more` alttaki bölümler */
export function finishView(ctx, { title = 'Done.', text, notes = [], actions = [], more = [] }) {
  const detailed = more.some(Boolean);
  return h('div', { class: `study over${detailed ? ' result' : ''}` },
    half('en', h('h1', { class: 'huge' }, title), h('p', { class: 'lead' }, text)),
    half('tr', notes.filter(Boolean).map((note) => h('p', { class: 'lead' }, note)), actions, h('button', { class: 'solid', onclick: () => ctx.go('bugun') }, 'Bugün')),
    detailed && h('div', { class: 'sections' }, more));
}

/** Bir dilin alanı: Türkçe turkuaz, İngilizce lacivert. @param {'tr'|'en'} lang */
export const half = (lang, ...children) => h('section', { class: `half ${lang}`, lang }, ...children);

/** İngilizce metin ya da konu solda, yapılacak iş sağda. @param {any} ctx @param {string} place @param {any} english @param {...any} work */
export const besideView = (ctx, place, english, ...work) => h('div', { class: 'study official' }, sessionHead(ctx, place), half('en', english), h('div', { class: 'page' }, work));

/** `.word` yazısını en uzun sözcüğe göre küçülten stil. @param {string} text */
export const fit = (text) => `--n:${Math.max(...text.split(/\s+/).map((part) => part.length))}`;

/** @param {any} ctx @param {string} text */
export const listenButton = (ctx, text) => h('button', { class: 'sound', 'aria-label': 'Dinle', onclick: () => ctx.speak(text) });
