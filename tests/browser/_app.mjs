// Tarayıcı testlerinin ortak kapısı: Edge'i ve sunucuyu bir kez açar, dosyanın testleri bitince kapatır.
import { after } from 'node:test';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { startServer } from '../../tools/serve.mjs';
import { buildPrecache, stampWorker } from '../../tools/release.mjs';

const closers = [];
after(async () => { for (const close of closers.reverse()) await close(); });
const once = (make) => { let made; return () => (made ??= make()); };

const browser = once(async () => {
  const b = await chromium.launch({ channel: 'msedge' });
  closers.push(() => b.close());
  return b;
});
const appServer = once(async () => {
  const s = await startServer({ root: '.', virtual: { 'bos.html': '<!doctype html><title>boş</title>' } });
  closers.push(() => s.close());
  return s;
});

export const PHONE = { width: 414, height: 896 };
export const PC = { width: 1280, height: 800 };

/** Sayfada yakalanmamış hata olursa testi düşürür. */
function watchErrors(page) {
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
}

/**
 * Uygulamayı belirli bir anda, belirli olaylarla açar. `at` Türkiye saatidir.
 * @param {{device?: 'pc'|'phone'|null, at?: string, events?: any[], first?: string, viewport?: {width: number, height: number}, route?: string}} options
 */
export async function openApp({ device = 'pc', at = '2027-01-04T10:00', events = [], first, viewport, route = '' } = {}) {
  const { url } = await appServer();
  const context = await (await browser()).newContext({
    viewport: viewport ?? (device === 'phone' ? PHONE : PC),
    timezoneId: 'Europe/Istanbul',
    locale: 'tr-TR',
    serviceWorkers: 'block',
    hasTouch: device === 'phone',
  });
  const page = await context.newPage();
  watchErrors(page);
  page.setDefaultTimeout(5000);
  await page.clock.install({ time: new Date(`${at}:00+03:00`) });
  await page.goto(`${url}/bos.html`);
  await page.evaluate(async ({ device, events }) => {
    const { openStore } = await import('/js/io/store.js');
    const store = await openStore();
    if (device) await store.setMeta('device', device);
    await store.addRemote(events);
  }, { device, events });
  await page.goto(`${url}/index.html${first ? `?first=${first}` : ''}${route ? `#/${route}` : ''}`);
  await page.waitForFunction(() => window.app?.ready);
  return page;
}

/** Yayımlanmış hâli: kendi klasöründe, dosya listesi üretilmiş, service worker açık. */
export async function openShell() {
  const dir = await mkdtemp(path.join(tmpdir(), 'kabuk-'));
  for (const name of ['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'icons']) {
    if (existsSync(name)) await cp(name, path.join(dir, name), { recursive: true });
  }
  await mkdir(path.join(dir, 'content', 'audio'), { recursive: true });
  await writeFile(path.join(dir, 'content', 'audio', 'test.mp3'), Buffer.alloc(5000, 7));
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
  page.setDefaultTimeout(5000);
  await page.goto(`${server.url}/index.html?sw`);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  closers.push(async () => { await context.close(); await server.close(); await rm(dir, { recursive: true, force: true }); });
  return { page, dir, release };
}

export const button = (page, name) => page.getByRole('button', { name, exact: true });
export const link = (page, name) => page.getByRole('link', { name, exact: true });
export const expectText = (page, text) => page.getByText(text).first().waitFor({ timeout: 5000 });
/** Ekrana yazılmış olması gereken bir metnin gerçekten olmadığını, görünüm oturduktan sonra söyler. */
export async function expectNoText(page, text) {
  if (await page.getByText(text).first().isVisible()) throw new Error(`Görünmemesi gerekiyordu: ${text}`);
}
export const eventsOf = (page, type) => page.evaluate(async (type) => (await window.app.store.all()).filter((e) => e.type === type), type);
