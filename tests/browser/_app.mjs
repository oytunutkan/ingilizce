// Tarayıcı testlerinin ortak kapısı: tarayıcıyı ve sunucuyu bir kez açar, dosyanın testleri bitince kapatır.
// Testler Edge'de çalışır; `CHANNEL=chrome` ile Chrome'da, `CHANNEL=webkit` ile iPhone'un motorunda (mikrofon isteyenler dışında).
import { after, afterEach } from 'node:test';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, webkit } from 'playwright-core';
import { startServer } from '../../tools/serve.mjs';
import { buildPrecache, stampWorker } from '../../tools/release.mjs';
import { exportAll, importAll } from '../../js/core/backup.js';
import { ev } from '../_helpers.mjs';
import { FIXTURES } from '../fixtures/content.mjs';

const closers = [];
after(async () => { for (const close of closers.reverse()) await close(); });
const pages = [];
const files = { ...FIXTURES, 'bos.html': '<!doctype html><title>boş</title>' }; // sunucu diskten önce bunlara bakar
afterEach(async () => {
  Object.assign(files, FIXTURES);
  for (const page of pages.splice(0)) await checkBackup(page);
});

/** Bu testte bütün sesler aynıdır. Sunucuda değişir, çünkü WebKit'te ses isteği sayfadan kesilemez. @param {Buffer} file */
export const allSounds = (file) => { for (const name of Object.keys(files)) if (name.startsWith('content/audio/')) files[name] = file; };
const once = (make) => { let made; return () => (made ??= make()); };

const CHANNEL = process.env.CHANNEL ?? 'msedge';
export const WEBKIT = CHANNEL === 'webkit';
const [engine, how] = WEBKIT ? [webkit, {}] : [chromium, { channel: CHANNEL, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }];

/** Verisi gerçek cihazdaki gibi diskte duran oturum; öbürleri gizli oturumdur, orada WebKit ses kaydı saklamaz. */
export async function openOnDisk() {
  const dir = await mkdtemp(path.join(tmpdir(), 'oturum-'));
  const context = await engine.launchPersistentContext(dir, how);
  closers.push(async () => { await context.close(); await rm(dir, { recursive: true, force: true }); });
  return context;
}
const browser = once(async () => {
  const b = await engine.launch(how);
  closers.push(() => b.close());
  return b;
});
const appServer = once(async () => {
  const s = await startServer({ root: '.', virtual: files });
  closers.push(() => s.close());
  return s;
});

const WAIT = Number(process.env.WAIT ?? 5000); // düşmesi beklenen testler kısa beklesin diye ayarlanır

export const PHONE = { width: 414, height: 896 };
export const PC = { width: 1280, height: 800 };

/** Uygulamanın bu testte yazdığı her kayıt yedekten geri yüklenebilmelidir; yoksa kullanıcının gerçek yedeği reddedilirdi. */
async function checkBackup(page) {
  const own = page.isClosed() ? [] : await page.evaluate(() => window.app?.store.own(0));
  for (const e of own ?? []) if (importAll(exportAll([e])).skipped) throw new Error(`Yedek bu kaydı reddediyor: ${JSON.stringify(e)}`);
}

/** Sayfada yakalanmamış hata olursa testi düşürür. */
function watchErrors(page) {
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
}

/**
 * Uygulamayı belirli bir anda, belirli olaylarla açar. `at` Türkiye saatidir. `first` verilmezse haftalık görev yoktur.
 * `weekly`: o günden başlayacak haftalık görevler, `daily`: günlük görevler; sonradan eklenen bir görev eski testlerin gününü değiştirmesin diye ada göre seçilir.
 * @param {{device?: 'pc'|'phone'|null, at?: string, events?: any[], first?: string, weekly?: string[], daily?: string[], viewport?: {width: number, height: number}, route?: string, meta?: Record<string, any>, mic?: 'works'|'denied'|'missing', heard?: string}} options
 *   `meta` cihazda duran yarım işler; `heard` ses tanımanın duyduğu söz (`window.heard` ile sonradan değişir)
 */
export async function openApp({ device = 'pc', at = '2027-01-04T10:00', events = [], first = '9999-01-01', weekly = ['iys', 'yokdil'], daily = ['cards', 'say'], viewport, route = '', meta = {}, mic = 'works', heard = '' } = {}) {
  const { url } = await appServer();
  const context = await (await browser()).newContext({
    viewport: viewport ?? (device === 'phone' ? PHONE : PC),
    timezoneId: 'Europe/Istanbul',
    locale: 'tr-TR',
    serviceWorkers: 'block',
    hasTouch: device === 'phone',
  });
  const page = await context.newPage();
  pages.push(page);
  watchErrors(page);
  page.setDefaultTimeout(WAIT);
  await page.clock.install({ time: new Date(`${at}:00+03:00`) });
  await page.addInitScript(({ mic, heard }) => {
    window.mic = mic;
    window.heard = heard;
    // iPhone'da vardır, motorun Windows yapımında yoktur
    const missing = (where, name, value) => { if (!where[name]) Object.defineProperty(where, name, { configurable: true, value }); };
    missing(navigator, 'mediaDevices', { getUserMedia: async () => { throw new DOMException('mikrofon yok', 'NotFoundError'); } });
    missing(window, 'speechSynthesis', { getVoices: () => [], cancel: () => {} });
    missing(window, 'SpeechSynthesisUtterance', class { constructor(text) { this.text = text; } });
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (wanted) => {
      if (window.mic === 'works') return open(wanted);
      throw new DOMException('mikrofon yok', window.mic === 'denied' ? 'NotAllowedError' : 'NotFoundError');
    };
    window.listening = 0; // açık ses tanıma sayısı
    window.SpeechRecognition = class {
      start() {
        window.listening += 1;
        setTimeout(() => this.onstart());
      }
      stop() {
        setTimeout(() => {
          window.listening -= 1;
          if (window.heard) this.onresult({ results: [Object.assign([{ transcript: window.heard }], { isFinal: true })] });
          this.onend();
        });
      }
    };
    // cihazın sesi yerine söylenenler listelenir
    window.spoken = [];
    window.woken = 0; // dokunuşun içinde söylenen boş söz
    speechSynthesis.speak = (u) => {
      if (u.text) window.spoken.push(u.text);
      else if (navigator.userActivation.isActive && window.event) window.woken += 1;
    };
    window.copied = JSON.parse(sessionStorage.getItem('copied') ?? '[]'); // gerçek panoya dokunulmaz; sayfa yenilense de durur
    navigator.clipboard.writeText = async (text) => {
      window.copied.push(text);
      sessionStorage.setItem('copied', JSON.stringify(window.copied));
    };
  }, { mic, heard });
  await page.goto(`${url}/bos.html`);
  await page.evaluate(async ({ device, events, meta }) => {
    const { openStore } = await import('/js/io/store.js');
    const store = await openStore();
    if (device) await store.setMeta('device', device);
    await store.addRemote(events);
    for (const [key, value] of Object.entries(meta)) await store.setMeta(key, value);
  }, { device, events, meta });
  await page.goto(`${url}/index.html?first=${first}&weekly=${weekly.join()}&daily=${daily.join()}${route ? `#/${route}` : ''}`);
  await page.waitForFunction(() => window.app?.ready);
  return page;
}

/** Yayımlanmış hâli: kendi klasöründe, dosya listesi üretilmiş, service worker açık. @param {Record<string, string|Buffer>} [files] sınav sesinin yanına konacak içerik */
export async function openShell(files = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'kabuk-'));
  for (const name of ['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'fonts', 'js', 'icons']) {
    if (existsSync(name)) await cp(name, path.join(dir, name), { recursive: true });
  }
  for (const [name, data] of Object.entries({ 'content/audio/level/test.mp3': Buffer.alloc(5000, 7), ...files })) {
    await mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await writeFile(path.join(dir, name), data);
  }
  const release = async () => {
    const precache = await buildPrecache(dir);
    await writeFile(path.join(dir, 'precache.js'), precache);
    await writeFile(path.join(dir, 'sw.js'), stampWorker(await readFile(path.join(dir, 'sw.js'), 'utf8'), precache));
  };
  await release();
  const server = await startServer({ root: dir });
  const context = await (await browser()).newContext({ viewport: PHONE, locale: 'tr-TR' });
  const page = await context.newPage();
  watchErrors(page);
  page.setDefaultTimeout(WAIT);
  await page.goto(`${server.url}/index.html?sw`);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  if (await page.locator('#yeni-surum').isVisible()) throw new Error('İlk kurulum yeni sürüm sayıldı');
  closers.push(async () => { await context.close(); await server.close(); await rm(dir, { recursive: true, force: true }); });
  return { page, dir, release };
}

/** Bu cihaza inmiş seslerin adları. @returns {Promise<string[]>} */
export const readySounds = (page) => page.evaluate(async () => [...await (await import('./js/io/sounds.js')).readySounds()]);

/** Çalınan ses gelmez: istek ya düşer ya da hiç cevap almaz. Sesin var olup olmadığını soran istek geçer. WebKit'te kesilemez. @param {'fails'|'hangs'} how */
export const cutSounds = (page, how) => page.route('**/content/audio/**', (route) => {
  if (route.request().resourceType() !== 'media') return route.fallback();
  return how === 'fails' ? route.abort() : undefined;
});
export const UNCUT = { skip: WEBKIT && 'bu motorda ses isteği testten kesilemiyor' };

/** Okunan değer uygun olana kadar bekler. `waitForFunction` burada işe yaramaz: eşzamansız koşulun verdiği söz, içi "hayır" olsa da doğru sayılır. @template T @param {() => Promise<T>} read @param {(value: T) => boolean} good */
export async function until(read, good) {
  const end = Date.now() + WAIT;
  for (;;) {
    const value = await read();
    if (good(value)) return;
    if (Date.now() > end) throw new Error(`Beklenen gelmedi: ${JSON.stringify(value)}`);
    await new Promise((resolve) => { setTimeout(resolve, 50); });
  }
}
/** Sesler arka planda iner. @param {string[]} [names] */
export const soundsArrived = (page, names = ['content/audio/level/test.mp3']) => until(() => readySounds(page), (ready) => names.every((name) => ready.includes(name)));

/** Yazının, yeri en darken satır satır bölündüğü parçalar. @param {import('playwright-core').Locator} text */
export const linesOf = (text) => text.evaluate((el) => {
  el.style.width = '0';
  const lines = [], range = document.createRange(), walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let last = null; walk.nextNode();) {
    const { currentNode: node } = walk;
    for (let i = 0; i < node.length; i++) {
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const { top, width } = range.getBoundingClientRect();
      if (!width) continue;
      if (top !== last) lines.push('');
      last = top;
      lines[lines.length - 1] += node.data[i];
    }
  }
  return lines.map((line) => line.replace('\u2011', '-').trim()).filter(Boolean);
});
export const button = (page, name) => page.getByRole('button', { name, exact: true });
export const link = (page, name) => page.getByRole('link', { name, exact: true });
export const expectText = (page, text) => page.getByText(text).first().waitFor();
/** Ekrana yazılmış olması gereken bir metnin gerçekten olmadığını, görünüm oturduktan sonra söyler. */
export async function expectNoText(page, text) {
  if (await page.getByText(text).first().isVisible()) throw new Error(`Görünmemesi gerekiyordu: ${text}`);
}
export const eventsOf = (page, type) => page.evaluate(async (type) => (await window.app.store.all()).filter((e) => e.type === type), type);

/** 1 Ocak 2027'de başlamış, kartları N3'ten gelen kullanıcı. */
export const STARTED = [
  ev('level', { set: 'full', part: 'vocab', level: 'B1', detail: { bands: { N1: 1, N2: 0.9, N3: 0.4, A: 0 }, estimate: 2224, start: 'N3', mixNawl: false } }, '2027-01-01'),
  ev('start', { day: '2027-01-01' }, '2027-01-01'),
];
/** Haftada çalışılacak saat. */
export const HOURS = (value) => ev('setting', { key: 'weekHours', value }, '2027-01-02');
/** Elle seçilmiş seviyeler. */
export const LEVELS = (levels) => Object.entries(levels).map(([part, level]) => ev('level_manual', { part, level }, '2027-01-02'));
/** Yazma en zayıf, okuma ve kelime ondan güçlü: haftada bir saat yazma. */
export const WEAK_WRITING = LEVELS({ speaking: 'B1', listening: 'B1', writing: 'A2', reading: 'B1' });
/** Tekrarı o gün gelen kart. */
export const DUE = (w, day = '2027-01-05') => {
  const before = new Date(`${day}T12:00:00Z`);
  before.setUTCDate(before.getUTCDate() - 1);
  return [ev('card', { w, intro: true }, before.toISOString().slice(0, 10))];
};

/** Kullanıcının eklediği ve tekrarı o gün gelen kelimeler. @param {number} count @param {string} [day] */
export const PILE = (count, day) => Array.from({ length: count }, (_, i) => `mine${i}`)
  .flatMap((w) => [ev('word_add', { w, tr: 'benim', ex: '' }, '2027-01-03'), ...DUE(w, day)]);

/** Uygulamayı arka plana alır ya da öne getirir. @param {import('playwright-core').Page} page @param {'hidden'|'visible'} state */
export const turn = (page, state) => page.evaluate((s) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s });
  document.dispatchEvent(new Event('visibilitychange'));
}, state);

/** Ekranı açık tutma isteklerini sayar; pencere gizlenince tarayıcı gibi hepsini düşürür. @returns {Promise<(n: number) => Promise<any>>} `n` istek kalana kadar bekleyen işlev */
export async function watchAwake(page) {
  await page.evaluate(() => {
    window.awake = 0;
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => {
      const mine = {};
      window.awake += 1;
      document.addEventListener('visibilitychange', () => mine.drop?.());
      mine.drop = () => { mine.drop = null; window.awake -= 1; };
      return { release: async () => mine.drop?.() };
    } } });
  });
  return (n) => page.waitForFunction((n) => window.awake === n, n);
}

/** Cihazın deposu okunmaz ve yazılmaz olur; `false` ile düzelir. */
export const breakStore = (page, broken = true) => page.evaluate((broken) => {
  window.realTransaction ??= IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = broken
    ? () => { throw new DOMException('Connection to Indexed Database server lost', 'UnknownError'); }
    : window.realTransaction;
}, broken);

/** Cihaz yavaş yazar: kayıt sürerken gelen cevabın ya da ikinci dokunuşun ne yaptığı görülür. Verdiği işlev bütün kayıtların bitmesini bekler. */
export async function slowStore(page) {
  await page.evaluate(() => {
    const { keep } = window.app;
    window.writing = 0;
    window.app.keep = async (...args) => {
      window.writing += 1;
      await new Promise((resolve) => { setTimeout(resolve, 300); });
      await keep(...args);
      window.writing -= 1;
    };
  });
  return () => page.waitForFunction(() => window.writing === 0);
}

/** Öbür cihazdan olay gelir. */
export const arrive = (page, ...events) => page.evaluate(async (list) => {
  await window.app.store.addRemote(list);
  await window.app.done();
  window.app.changes.dispatchEvent(new Event('arrived'));
}, events);

/** Son dokunuşun kaydı bitti mi? Rapor eklenirken hem form hem ekran meşguldür. */
export const settled = (page) => page.locator('[aria-busy=true]').first().waitFor({ state: 'detached' });

/** Son kopyalanan istemin koduyla raporu yapıştırır. @param {{task: string}} data */
export async function report(page, data) {
  const code = /"code":"(\w{4})"/.exec(await page.evaluate(() => window.copied.at(-1)))[1];
  await page.getByLabel('Rapor').fill(JSON.stringify({ v: 1, code, ...data }));
  await button(page, 'Raporu ekle').click();
}

/** Düğmeye aceleyle iki kez dokunur; ikinci dokunuş, yerine gelen düğmenin üstüne düşer. */
export async function tapTwice(page, name) {
  await button(page, name).waitFor();
  await settled(page);
  const { x, y, width, height } = await button(page, name).boundingBox();
  for (const pause of [0, 120]) {
    await page.waitForTimeout(pause);
    await page.touchscreen.tap(x + width * 0.9, y + height / 2);
  }
  await settled(page);
}

/** Oturum bitene kadar her karta "Öğreneceğim", "Göster" ya da "Bildim" der. */
export async function answerAll(page, { most = Infinity, wait = 0 } = {}) { // görev bitip kart kalınca da durur
  const next = page.getByRole('button', { name: /^(Öğreneceğim|Göster|Bildim)$/ });
  const over = page.getByRole('button', { name: /^(Biraz daha|Kartlara devam et)/ });
  for (let i = 0; i < most; i++) {
    await settled(page);
    await next.or(over).first().waitFor();
    if (await over.isVisible()) return;
    if (wait) await page.clock.fastForward(wait);
    await next.click();
  }
}
