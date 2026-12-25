// Olayların, cihaz bilgisinin (meta) ve ses kayıtlarının deposu.
import { mergeEvents } from '../core/events.js';

/**
 * @typedef {import('../core/events.js').Ev} Ev
 * @typedef {{
 *   dev: string,
 *   append(type: string, data: any, ts?: number): Promise<Ev>,
 *   all(): Promise<Ev[]>,
 *   own(afterN: number): Promise<Ev[]>,
 *   addRemote(evs: Ev[]): Promise<number>,
 *   meta(key: string): Promise<any>,
 *   setMeta(key: string, value: any): Promise<void>,
 *   putBlob(id: string, blob: Blob): Promise<void>,
 *   getBlob(id: string): Promise<Blob|undefined>,
 * }} Store
 */

/** Bellekte duran depo; testler kullanır. @param {string} dev @returns {Store} */
export function MemoryStore(dev) {
  const events = new Map();
  const meta = new Map();
  const blobs = new Map();
  let n = 0;
  const copy = (list) => structuredClone(list);
  return {
    dev,
    async append(type, data, ts = Date.now()) {
      n += 1;
      const e = copy({ id: `${dev}-${n}`, dev, n, ts, type, data });
      events.set(e.id, e);
      return copy(e);
    },
    all: async () => copy(mergeEvents([], [...events.values()])),
    own: async (afterN) => copy([...events.values()].filter((e) => e.dev === dev && e.n > afterN).sort((a, b) => a.n - b.n)),
    async addRemote(evs) {
      const fresh = evs.filter((e) => !events.has(e.id));
      for (const e of fresh) events.set(e.id, copy(e));
      return fresh.length;
    },
    meta: async (key) => copy(meta.get(key)),
    async setMeta(key, value) { meta.set(key, copy(value)); },
    async putBlob(id, blob) { blobs.set(id, blob); },
    getBlob: async (id) => blobs.get(id),
  };
}

const wait = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

/** `work` bir IndexedDB işleminin içinde çalışır; sonuç ancak işlem diske yazılınca döner. */
function transact(db, names, mode, work) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(names, mode);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error ?? new Error('Kayıt yarıda kaldı'));
    work(...names.map((name) => tx.objectStore(name))).then(
      (value) => { result = value; },
      (error) => { reject(error); try { tx.abort(); } catch { /* işlem zaten bitmiş */ } },
    );
  });
}

function openDatabase(name) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('events', { keyPath: 'id' }).createIndex('own', ['dev', 'n']);
      db.createObjectStore('meta');
      db.createObjectStore('blobs');
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  });
}

const unreachable = (cause) => { throw Object.assign(new Error('Kayıtlara ulaşılamadı', { cause }), { code: 'store' }); };

function newDeviceName() {
  const letters = 'abcdefghijklmnopqrstuvwxyz0123456789';
  return [...crypto.getRandomValues(new Uint8Array(6))].map((b) => letters[b % letters.length]).join('');
}

/** Tarayıcıdaki kalıcı depo. Ulaşılamazsa `code`u 'store' olan hata atılır. @param {string} [name] @returns {Promise<Store>} */
export async function openStore(name = 'ingilizce') {
  let db = await openDatabase(name).catch(unreachable);
  let reopening = null; // aynı anda takılan işler tek bağlantı açar

  /** iPhone arka plandaki uygulamanın bağlantısını koparabilir. O zaman yeniden açılır ve iş bir kez daha denenir. */
  async function run(names, mode, work) {
    const used = db;
    try {
      return await transact(used, names, mode, work); // önce hiçbir şey beklenmez, sayfa kapanırken yazılan da yetişir
    } catch { /* aşağıda yeniden denenir */ }
    try {
      if (db === used) {
        reopening ??= openDatabase(name).then((fresh) => { db = fresh; used.close(); }).finally(() => { reopening = null; });
        await reopening;
      }
      return await transact(db, names, mode, work);
    } catch (cause) {
      return unreachable(cause);
    }
  }

  const dev = await run(['meta'], 'readwrite', async (meta) => {
    const known = await wait(meta.get('dev'));
    if (known) return known;
    const fresh = newDeviceName();
    meta.put(fresh, 'dev');
    return fresh;
  });

  return {
    dev,
    // Numara okuma ve yazma aynı işlemdedir; iki sekme aynı anda yazsa da id'ler çakışmaz.
    append: (type, data, ts = Date.now()) => run(['events', 'meta'], 'readwrite', async (events, meta) => {
      const n = ((await wait(meta.get('n'))) ?? 0) + 1;
      const e = { id: `${dev}-${n}`, dev, n, ts, type, data };
      meta.put(n, 'n');
      events.add(e);
      return e;
    }),
    all: async () => mergeEvents([], await run(['events'], 'readonly', (events) => wait(events.getAll()))),
    own: (afterN) => run(['events'], 'readonly', (events) =>
      wait(events.index('own').getAll(IDBKeyRange.bound([dev, afterN + 1], [dev, Infinity])))),
    addRemote: (evs) => run(['events'], 'readwrite', async (events) => {
      let added = 0;
      for (const e of evs) {
        if ((await wait(events.getKey(e.id))) !== undefined) continue;
        events.add(e);
        added += 1;
      }
      return added;
    }),
    meta: (key) => run(['meta'], 'readonly', (meta) => wait(meta.get(key))),
    // Uygulama kapanırken yazılan da kalsın diye işlem, sonucunu beklemeden kapatılır.
    setMeta: (key, value) => run(['meta'], 'readwrite', async (meta) => { meta.put(value, key); meta.transaction.commit(); }),
    putBlob: (id, blob) => run(['blobs'], 'readwrite', async (blobs) => { blobs.put(blob, id); }),
    getBlob: (id) => run(['blobs'], 'readonly', (blobs) => wait(blobs.get(id))),
  };
}
