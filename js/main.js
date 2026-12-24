// Açılış, sekmeler ve bütün ekranların paylaştığı `ctx`.
import { openStore } from './io/store.js';
import { settingsFrom } from './core/events.js';
import { logFrom, TASKS } from './core/schedule.js';
import { h } from './ui/dom.js';

const local = location.hostname === 'localhost';
const params = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);

const empty = (title) => ({ title, render: (el) => { el.append(h('h1', null, title)); } });

/** Adresteki ad → ekran. `render(el, ctx, {arg, signal})`; ekrandan çıkılınca `signal` kapanır. */
const SCREENS = {
  bugun: empty('Bugün'),
  calis: empty('Çalış'),
  yakala: empty('Yakala'),
  gelisim: empty('Gelişim'),
  ayarlar: empty('Ayarlar'),
};

// Yalnızca geliştirirken: `?first=2027-01-01` haftalık görevleri o günden açar.
const first = local ? params.get('first') : null;
const tasks = first ? TASKS.map((t) => (t.weekly ? { ...t, first } : t)) : TASKS;

const store = await openStore();
const ctx = {
  store,
  device: await store.meta('device'),
  events: [],
  log: null,
  settings: null,
  now: () => Date.now(),
  go(route) {
    if (location.hash === `#/${route}`) show();
    else location.hash = `#/${route}`;
  },
  async done() { await reload(); },
};

async function reload() {
  ctx.events = await store.all();
  ctx.log = logFrom(ctx.events, tasks);
  ctx.settings = settingsFrom(ctx.events);
}

let leaving = new AbortController();
function show() {
  leaving.abort();
  leaving = new AbortController();
  if (!ctx.device) return askDevice();
  const [name, arg] = location.hash.replace(/^#\/?/, '').split('/');
  const route = Object.hasOwn(SCREENS, name) ? name : 'bugun';
  const screen = SCREENS[route];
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
  screen.render(el, ctx, { arg, signal: leaving.signal });
}

function askDevice() {
  const choose = (device) => async () => {
    ctx.device = device;
    await store.setMeta('device', device);
    navigator.storage?.persist?.();
    show();
  };
  $('sekmeler').hidden = true;
  $('ekran').replaceChildren(
    h('h1', null, 'Bu cihaz hangisi?'),
    h('p', null, 'Konuşma ve yazma bilgisayarda, kelime ve dinleme en çok telefonda çalışılır. Ayarlar\'dan değiştirebilirsiniz.'),
    h('button', { onclick: choose('phone') }, 'Telefon'),
    h('button', { onclick: choose('pc') }, 'Bilgisayar'),
  );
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
await reload();
show();
if (local) window.app = Object.assign(ctx, { ready: true });
await startWorker();
