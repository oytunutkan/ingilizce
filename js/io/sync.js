// İki cihazın olaylarını kullanıcının Google hesabındaki betik üzerinden birbirine verir (server/Code.gs).

/** @typedef {{url: string, key: string}} Link */

const BATCH = 500;
const AFTER_WORK_MS = 5000;
const TIMEOUT_MS = 60_000;

/** `code`: 'offline', 'address' (cevap betikten gelmedi) ya da betiğin verdiği 'key' | 'busy' | 'setup' | 'bad' | 'ai-none'. Depodan gelen hatanınki 'store'dur. */
export const failure = (code, cause) => Object.assign(new Error(`Eşitlenemedi: ${code}`, { cause }), { code });

/** `URL.canParse` iOS 17'de geldi, telefon daha eski olabilir. @param {unknown} url @returns {URL|null} */
function parsed(url) {
  try {
    return typeof url === 'string' ? new URL(url) : null;
  } catch {
    return null;
  }
}

/**
 * Veriler yalnızca bir Google betiğine gider; yapıştırılan kod ya da adres başka yeri gösteremez.
 * @param {unknown} url @param {string} [host] uygulamanın kendi adresi; testlerde betik de yereldedir
 */
export function isScriptUrl(url, host = globalThis.location?.hostname) {
  const address = parsed(url);
  if (!address) return false;
  const { origin, pathname, username, hostname } = address;
  if (host === 'localhost' && hostname === 'localhost') return true;
  return origin === 'https://script.google.com' && !username && /^\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec$/.test(pathname);
}

/** Gövde düz metindir ve başlık eklenmez; eklenirse tarayıcı önce izin ister, Apps Script o isteğe cevap vermez. */
export async function ask(fetchFn, url, body, timeout = TIMEOUT_MS) {
  if (!isScriptUrl(url)) throw failure('address');
  let response;
  try {
    response = await fetchFn(url, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
  } catch (error) {
    throw failure('offline', error);
  }
  let answer;
  try {
    answer = await response.json();
  } catch (error) {
    throw failure('address', error);
  }
  if (!answer.ok) throw failure(answer.error ?? 'bad');
  return answer;
}

/** Adres ve anahtar doğru mu? Doğru değilse `code`lu hata atar. @param {Link} link */
export const ping = ({ url, key }, fetchFn = (...args) => fetch(...args)) => ask(fetchFn, url, { op: 'ping', key });

/** Bağlantı kodunu kullanıcının kendi adresine mail attırır. @param {Link} link */
export const mailCode = (link, fetchFn = (...args) => fetch(...args)) =>
  ask(fetchFn, link.url, { op: 'mailcode', key: link.key, code: makeCode(link) });

/**
 * Bir kez eşitler. Yarıda kalırsa hiçbir şey kaybolmaz, sonraki deneme kaldığı yerden sürer.
 * @param {{store: import('./store.js').Store, url: string, key: string, app: string,
 *   plan: (events: import('../core/events.js').Ev[]) => any[]|Promise<any[]>, fetchFn?: typeof fetch}} options
 *   `app`: maildeki uygulama adresi; `plan`: birleşen olaylardan mail planı
 * @returns {Promise<{sent: number, got: number, ai?: boolean}>} `ai`: Google tarafında Gemini anahtarı var; eski betik söylemez
 */
export async function syncOnce({ store, url, key, app, plan, fetchFn = (...args) => fetch(...args) }) {
  // Geri yüklenen yedekte başka cihazların tabloda olmayan olayları olabilir; o zaman her şey yeniden gönderilir.
  const restored = (await store.meta('restored')) ?? null;
  const kept = await store.meta('sync');
  let state = kept?.restored === restored ? kept : { base: null, since: 0, have: 0, plan: null, restored };
  let queue = state.base ? await store.own(state.have) : [];
  let refilling = false;
  const result = { sent: 0, got: 0, ai: undefined };

  for (;;) {
    const events = queue.splice(0, BATCH);
    const r = await ask(fetchFn, url, { op: 'sync', key, dev: store.dev, since: state.since, events });
    if (r.base !== state.base) {
      // İlk bağlantı ya da yeniden kurulmuş tablo: bildiği her şeyi gönderir, baştan okur.
      state = { base: r.base, since: 0, have: 0, plan: null, restored };
      queue = await store.all();
      refilling = true;
      continue;
    }
    result.sent += events.length;
    result.got += await store.addRemote(r.events);
    result.ai = r.ai;
    state = { ...state, since: r.next, have: r.have };
    // Yeni tabloyu doldurma yarıda kalırsa baştan başlanmalı; bu yüzden durum ancak bitince yazılır.
    if (!refilling || !queue.length) await store.setMeta('sync', state);
    if (!queue.length) break;
  }

  const items = await plan(await store.all());
  const text = JSON.stringify([app, items]);
  if (text !== state.plan) {
    await ask(fetchFn, url, { op: 'plan', key, items, app });
    await store.setMeta('sync', { ...state, plan: text });
  }
  return result;
}

/**
 * Eşitlemeyi doğru zamanlarda çalıştırır: açılışta, işten 5 saniye sonra, internet gelince, uygulamadan çıkınca ve dönünce.
 * @param {{store: import('./store.js').Store, app: string, plan: (events: any[]) => any[]|Promise<any[]>,
 *   onResult: (result: {error: string|null, sent: number, got: number, ai?: boolean}) => void, fetchFn?: typeof fetch, win?: Window}} options
 */
export function startSync({ store, app, plan, onResult, fetchFn, win = window }) {
  let running = null;
  let again = false;
  let timer = 0;

  async function run() {
    try {
      const link = await store.meta('link');
      if (!link) return;
      onResult({ error: null, ...(await syncOnce({ store, ...link, app, plan, fetchFn })) });
    } catch (error) {
      if (!error.code) console.error(error);
      onResult({ error: error.code ?? 'bad', sent: 0, got: 0 });
    }
  }

  function now() {
    clearTimeout(timer);
    again = true;
    running ??= (async () => {
      while (again) { again = false; await run(); }
    })().finally(() => { running = null; });
    return running;
  }

  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(now, AFTER_WORK_MS);
  };

  win.addEventListener('online', now);
  win.document.addEventListener('visibilitychange', now);
  now();
  return { now, soon };
}

/** Google'daki kodun içine konan anahtar: 32 onaltılık karakter. */
export const newKey = () => [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

const isKey = (key) => typeof key === 'string' && /^[0-9a-f]{32}$/.test(key);

/** Telefona taşınan kod. Sondaki nokta, mail programı satırı bölse de kodun bittiği yeri gösterir. @param {Link} link */
export const makeCode = ({ url, key }) =>
  `ING1.${btoa(JSON.stringify([url, key])).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')}.`;

/** Yapıştırılan metnin içinden kodu bulur. Anahtar sonradan betiğin içine yazıldığı için yalnızca bizim ürettiğimiz biçim kabul edilir. @param {string} text @returns {Link|null} */
export function readCode(text) {
  const code = text.match(/ING1\.([\w\s-]+)\./)?.[1] ?? text.match(/ING1\.([\w-]+)/)?.[1];
  if (!code) return null;
  try {
    const [url, key] = JSON.parse(atob(code.replace(/\s/g, '').replaceAll('-', '+').replaceAll('_', '/')));
    return isScriptUrl(url) && isKey(key) ? { url, key } : null;
  } catch {
    return null;
  }
}
