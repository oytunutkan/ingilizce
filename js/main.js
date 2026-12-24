// Açılış, sekmeler ve bütün ekranların paylaştığı `ctx`.
import { openContent } from './io/content.js';
import { speak, wakeSpeech } from './io/speech.js';
import { openStore } from './io/store.js';
import { startSync } from './io/sync.js';
import { mergeEvents, settingsFrom } from './core/events.js';
import { logFrom, mailPlan, TASKS, todayView } from './core/schedule.js';
import * as capture from './ui/capture.js';
import { h } from './ui/dom.js';
import * as level from './ui/level.js';
import * as lock from './ui/lock.js';
import * as settings from './ui/settings.js';
import * as study from './ui/study.js';
import * as today from './ui/today.js';

const local = location.hostname === 'localhost';
const params = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);

const empty = (title) => ({ title, render: (el) => { el.append(h('div', { class: 'page' }, h('h1', null, title))); } });

/** Adresteki ad → ekran. `render(el, ctx, {args, signal})`; ekrandan çıkılınca `signal` kapanır. */
const SCREENS = {
  bugun: { title: 'Bugün', render: today.render },
  calis: { title: 'Çalış', render: study.render },
  sinav: { title: 'Seviye sınavı', render: level.render },
  yakala: { title: 'Yakala', render: capture.render },
  gelisim: empty('Gelişim'),
  ayarlar: { title: 'Ayarlar', render: settings.render },
};

// Yalnızca geliştirirken: `?first=2027-01-01` haftalık görevleri o günden açar.
const first = local ? params.get('first') : null;
const tasks = first ? TASKS.map((t) => (t.weekly ? { ...t, first } : t)) : TASKS;

const store = await openStore();
const ctx = {
  store,
  content: openContent(),
  device: await store.meta('device'),
  events: [],
  log: null,
  settings: null,
  /** Son eşitleme: {at, error}. */
  synced: await store.meta('synced'),
  /** 'synced': bir eşitleme bitti; 'arrived': öbür cihazdan yeni olay geldi. */
  changes: new EventTarget(),
  now: () => Date.now(),
  speak: (text) => speak(text, ctx.settings),
  /** Oturumdan çıkılınca geçmişte oturum kalmaz; geri hareketi bitmiş işi yeniden açmaz. */
  go(route) {
    const hash = `#/${route}`;
    if (location.hash !== hash) history[inSession ? 'replaceState' : 'pushState'](null, '', hash);
    show();
  },
  /** Oturumu, açıldığı ekrana dönerek kapatır. */
  leave: () => ctx.go(from),
  async record(type, data) {
    const event = await store.append(type, data, ctx.now());
    derive(mergeEvents(ctx.events, [event]));
    ctx.sync.soon();
    return event;
  },
  async done() { derive(mergeEvents(ctx.events, await store.all())); },
};

ctx.sync = startSync({
  store,
  app: new URL('./', location.href).href,
  plan: async (events) => {
    const exams = await ctx.content.loadJson('exams.json').catch(() => []);
    return mailPlan({ ts: ctx.now(), log: logFrom(events, tasks), exams });
  },
  async onResult({ error, got }) {
    ctx.synced = { at: error ? ctx.synced?.at : ctx.now(), error };
    await store.setMeta('synced', ctx.synced);
    if (got) {
      await ctx.done();
      ctx.changes.dispatchEvent(new Event('arrived'));
    }
    ctx.changes.dispatchEvent(new Event('synced'));
  },
});

function derive(events) {
  ctx.events = events;
  ctx.log = logFrom(events, tasks);
  ctx.settings = settingsFrom(events);
}

let inSession = false;
let from = 'bugun';

let leaving = new AbortController();
function show() {
  leaving.abort();
  leaving = new AbortController();
  if (!ctx.device) return askDevice();
  const [name, ...args] = location.hash.replace(/^#\/?/, '').split('/');
  const route = Object.hasOwn(SCREENS, name) ? name : 'bugun';
  const screen = SCREENS[route];
  inSession = args.length > 0;
  if (!inSession) from = route;
  for (const a of $('sekmeler').querySelectorAll('a')) {
    if (a.hash === `#/${route}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  $('sekmeler').hidden = false;
  document.body.dataset.screen = route;
  document.title = screen.title;
  const el = h('div');
  $('ekran').replaceChildren(el);
  scrollTo(0, 0);
  const { locked, missed } = todayView({ ts: ctx.now(), device: ctx.device, log: ctx.log });
  if (locked && route !== 'ayarlar' && args[0] !== missed.id) return lock.render(el, ctx, { missed, signal: leaving.signal });
  open(screen, el, { args, signal: leaving.signal });
}

async function open(screen, el, options) {
  try {
    await screen.render(el, ctx, options);
  } catch (error) {
    if (options.signal.aborted) return;
    console.error(error);
    el.replaceChildren(h('div', { class: 'page' }, h('h1', null, 'Bu ekran açılamadı'),
      h('p', null, 'İçerik okunamadı. İnternete bağlıyken yeniden deneyin.'),
      h('button', { class: 'solid', onclick: show }, 'Yeniden dene')));
  }
}

function askDevice() {
  const choose = (device) => async () => {
    ctx.device = device;
    await store.setMeta('device', device);
    navigator.storage?.persist?.();
    show();
  };
  $('sekmeler').hidden = true;
  $('ekran').replaceChildren(h('div', null, h('div', { class: 'lock' },
    h('div', null,
      h('h1', { class: 'huge' }, 'Bu cihaz hangisi?'),
      h('p', { class: 'lead' }, 'Konuşma ve yazma bilgisayarda, kelime ve dinleme en çok telefonda çalışılır. Ayarlar\'dan değiştirebilirsiniz.')),
    h('div', { class: 'choices' },
      h('button', { class: 'solid', onclick: choose('phone') }, 'Telefon'),
      h('button', { class: 'solid', onclick: choose('pc') }, 'Bilgisayar')))));
}

// --- İnternetsiz açılış ve yeni sürüm

async function startWorker() {
  if (!('serviceWorker' in navigator) || (local && !params.has('sw'))) return;
  let accepted = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (accepted) location.reload(); });
  const registration = await navigator.serviceWorker.register('sw.js', { type: 'module', updateViaCache: 'none' });

  const offer = (worker) => {
    $('yeni-surum').replaceChildren('Yeni sürüm hazır. ', h('button', { onclick: () => { accepted = true; worker.postMessage('yenile'); } }, 'Yenile'));
    $('yeni-surum').hidden = false;
  };
  const watch = (worker) => worker?.addEventListener('statechange', () => {
    if (worker.state === 'installed' && navigator.serviceWorker.controller) offer(worker);
  });
  if (registration.waiting) offer(registration.waiting);
  watch(registration.installing);
  registration.addEventListener('updatefound', () => watch(registration.installing));

  // Ana ekrandaki uygulama günlerce açık kalabilir; öne geldikçe yeni sürüme bakılır.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') registration.update().catch(() => {});
  });
  (await navigator.serviceWorker.ready).active.postMessage('sesler');
}

addEventListener('hashchange', show);
// iPhone klavyeyi yalnızca dokunuş sürerken açar: bağlantının ekranı, adres olayı beklenmeden çizilir.
addEventListener('click', (event) => {
  const link = event.target.closest('a[href^="#/"]');
  if (!link || link.hash === location.hash || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  ctx.go(link.hash.slice(2));
});
addEventListener('click', wakeSpeech, { once: true, capture: true });
await ctx.done();
show();
if (local) window.app = Object.assign(ctx, { ready: true });
await startWorker();
