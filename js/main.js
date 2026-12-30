// Açılış, sekmeler ve bütün ekranların paylaştığı `ctx`.
import { openContent } from './io/content.js';
import { speak, wakeSpeech } from './io/speech.js';
import { openStore } from './io/store.js';
import { startSync } from './io/sync.js';
import { weekAmounts } from './core/balance.js';
import { mergeEvents, settingsFrom } from './core/events.js';
import { levelsFrom } from './core/level.js';
import { logFrom, mailPlan, TASKS, todayView } from './core/schedule.js';
import * as capture from './ui/capture.js';
import { h, UNREACHABLE } from './ui/dom.js';
import * as level from './ui/level.js';
import { fetchAhead } from './ui/listen.js';
import * as lock from './ui/lock.js';
import * as progress from './ui/progress.js';
import * as settings from './ui/settings.js';
import * as study from './ui/study.js';
import * as today from './ui/today.js';

const local = location.hostname === 'localhost';
const params = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);

/** Adresteki ad → ekran. `render(el, ctx, {args, signal})`; ekrandan çıkılınca `signal` kapanır. */
const SCREENS = {
  bugun: { title: 'Bugün', render: today.render },
  calis: { title: 'Çalış', render: study.render },
  sinav: { title: 'Seviye sınavı', render: level.render },
  yakala: { title: 'Yakala', render: capture.render },
  gelisim: { title: 'Gelişim', render: progress.render },
  ayarlar: { title: 'Ayarlar', render: settings.render },
};

// Yalnızca geliştirirken: `?first=2027-01-01` haftalık görevleri o günden açar. `&weekly=chat,iys&daily=cards` verilirse yalnızca bunlar sorulur.
const first = local ? params.get('first') : null;
const asked = (task) => params.get(task.weekly ? 'weekly' : 'daily')?.split(',').includes(task.id) ?? true;
const tasks = first ? TASKS.map((t) => (!asked(t) ? { ...t, first: '9999-01-01' } : t.weekly ? { ...t, first } : t)) : TASKS;

const { store, device, synced, events } = await readDevice();
const ctx = {
  store,
  content: openContent(),
  device,
  events: [],
  log: null,
  settings: null,
  /** Haftanın düzeni: günlük sayılar, görevlerin dakikası ve en zayıf beceriye geçen süre. */
  amounts: null,
  /** Son eşitleme: {at, error, ai}. `ai`: Google tarafında Gemini anahtarı var mı; betik eskiyse null. */
  synced,
  get ai() { return ctx.synced?.ai === true; },
  /** 'synced': bir eşitleme bitti; 'arrived': öbür cihazdan ya da pencereden yeni olay geldi. */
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
  /** Yazılamazsa hata atar: verilmiş sayılmayan cevap ekranda kalmalıdır. */
  async record(type, data) {
    const event = await store.append(type, data, ctx.now());
    calm();
    derive(mergeEvents(ctx.events, [event]));
    ctx.sync.soon();
    return event;
  },
  /** Yarım işi cihazda saklar. Saklanamazsa iş yine sürer, ekrandaki hâli doğrudur. */
  keep: (key, value) => store.setMeta(key, value).then(calm, warn),
  async done() { derive(mergeEvents(ctx.events, await store.all())); },
};

ctx.sync = startSync({
  store,
  app: new URL('./', location.href).href,
  plan: async (events) => {
    const exams = await ctx.content.loadJson('exams.json').catch(() => []);
    return mailPlan({ ts: ctx.now(), log: logFrom(events, tasks), exams });
  },
  async onResult({ error, got, ai = null }) {
    ctx.synced = error ? { ...ctx.synced, error } : { at: ctx.now(), error, ai };
    await ctx.keep('synced', ctx.synced);
    if (got) {
      await ctx.done();
      ctx.changes.dispatchEvent(new Event('arrived'));
    }
    ctx.changes.dispatchEvent(new Event('synced'));
  },
});

/** Aynı bilgisayardaki ikinci pencerenin yazdıkları; yoksa orada biten görev burada kaçmış görünürdü. */
async function refresh() {
  const before = ctx.events.length;
  await ctx.done();
  if (ctx.events.length > before) ctx.changes.dispatchEvent(new Event('arrived'));
}

/** Cihazda duran her şey. Okunamazsa uygulama başlamaz, boş sayfa yerine nedeni görünür. */
async function readDevice() {
  try {
    const store = await openStore();
    const [device, synced, events] = await Promise.all([store.meta('device'), store.meta('synced'), store.all()]);
    return { store, device, synced, events };
  } catch (error) {
    $('sekmeler').hidden = true;
    $('ekran').replaceChildren(h('div', null, failure('Uygulama açılamadı', error, () => location.reload())));
    throw error;
  }
}

function failure(title, { code }, again) {
  return h('div', { class: 'page' }, h('h1', null, title),
    h('p', null, code === 'store' ? UNREACHABLE : 'İçerik okunamadı. İnternete bağlıyken yeniden deneyin.'),
    h('button', { class: 'solid', onclick: again }, 'Yeniden dene'));
}

/** Beklenmeyen hata sessiz kalmaz; yoksa cevap verilmiş gibi görünürdü. */
function warn(error) {
  console.error(error);
  $('sorun').textContent = error?.code === 'store'
    ? 'Kaydedilemedi. Yeniden deneyin. Olmazsa uygulamayı kapatıp açın, cihazda boş yer olduğuna bakın.'
    : 'Son işlem yarıda kaldı. İnternete bağlıyken yeniden deneyin. Olmazsa uygulamayı kapatıp açın.';
  $('sorun').hidden = false;
}
function calm() { $('sorun').hidden = true; }

function derive(events) {
  ctx.events = events;
  ctx.log = logFrom(events, tasks);
  ctx.amounts = weekAmounts({ levels: levelsFrom(events), hours: settingsFrom(events).weekHours });
  ctx.settings = settingsFrom(events, ctx.amounts);
}

let inSession = false;
let from = 'bugun';

let leaving = new AbortController();
function show() {
  leaving.abort();
  leaving = new AbortController();
  if (!ctx.device) return welcome();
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
  calm();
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
    el.replaceChildren(failure('Bu ekran açılamadı', error, show));
  }
}

/** Boş kopyanın ilk ekranı. iPhone'da Safari sekmesinin deposu ana ekrandaki uygulamanınkinden ayrıdır; maildeki bağlantı da buraya düşer. */
function welcome() {
  if (navigator.standalone !== false) return askDevice(); // yalnızca iPhone ve iPad'de tanımlıdır
  firstScreen('Ana ekrandan açın', 'Cevaplarınız ana ekrandaki uygulamada durur, Safari sekmesi ayrı ve boş bir kopyadır. İngilizce simgesi ana ekranda yoksa Safari\'de Paylaş > Ana Ekrana Ekle deyin, sonra o simgeden açın.',
    h('button', { class: 'plain', onclick: askDevice }, 'Safari\'de devam et'));
}

function askDevice() {
  const choose = (device) => async () => {
    ctx.device = device;
    await store.setMeta('device', device);
    navigator.storage?.persist?.();
    show();
  };
  firstScreen('Bu cihaz hangisi?', 'Konuşma ve yazma bilgisayarda, kelime ve dinleme en çok telefonda çalışılır. Ayarlar\'dan değiştirebilirsiniz.',
    h('button', { class: 'solid', onclick: choose('phone') }, 'Telefon'),
    h('button', { class: 'solid', onclick: choose('pc') }, 'Bilgisayar'));
}

function firstScreen(title, text, ...choices) {
  $('sekmeler').hidden = true;
  $('ekran').replaceChildren(h('div', null, h('div', { class: 'lock' },
    h('div', null, h('h1', { class: 'huge' }, title), h('p', { class: 'lead' }, text)),
    h('div', { class: 'choices' }, ...choices))));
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
  const watch = (worker) => {
    const first = !registration.active; // ilk kurulum yeni sürüm değildir
    worker?.addEventListener('statechange', () => { if (worker.state === 'installed' && !first) offer(worker); });
  };
  if (registration.waiting) offer(registration.waiting);
  watch(registration.installing);
  registration.addEventListener('updatefound', () => watch(registration.installing));

  // Ana ekrandaki uygulama günlerce açık kalabilir; öne geldikçe yeni sürüme bakılır.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') registration.update().catch(() => {});
  });
  fetchAhead(ctx);
}

addEventListener('unhandledrejection', ({ reason }) => warn(reason));
addEventListener('error', ({ error }) => warn(error));
addEventListener('hashchange', show);
addEventListener('focus', refresh);
// iPhone klavyeyi yalnızca dokunuş sürerken açar: bağlantının ekranı, adres olayı beklenmeden çizilir.
addEventListener('click', (event) => {
  const link = event.target.closest('a[href^="#/"]');
  if (!link || link.hash === location.hash || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  ctx.go(link.hash.slice(2));
});
addEventListener('click', wakeSpeech, { once: true, capture: true });
derive(events);
show();
if (local) window.app = Object.assign(ctx, { ready: true });
startWorker().catch(console.error); // kurulamadığını Ayarlar > Sürüm söyler
