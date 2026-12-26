// sürüm: 1b184c13
// İnternetsiz açılış. Dosyalar içerikten türeyen işaretleriyle saklanır; yeni sürüm yalnızca değişenleri indirir.
import { VERSION, FILES, AUDIO } from './precache.js';
import { shouldHandle, sliceRange } from './js/io/sw-rules.js';

const CACHE = 'dosyalar';
const scope = new URL(self.registration.scope);
const keyOf = ([name, mark]) => new URL(`${name}?v=${mark}`, scope).href;
const TEST_SOUNDS = Object.keys(AUDIO).filter((name) => name.startsWith('content/audio/level/')); // kendiliğinden iner, öbür sesler istenince

/** İşaretli adres hem saklama anahtarıdır hem de aradaki önbelleklerin eski dosyayı vermesini önler. */
async function fetchInto(cache, entry) {
  const key = keyOf(entry);
  if (await cache.match(key)) return;
  const response = await fetch(key, { cache: 'no-store' });
  if (!response.ok) throw new Error(`${entry[0]} inmedi: ${response.status}`);
  await cache.put(key, response);
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(Object.entries(FILES).map((entry) => fetchInto(cache, entry)));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const wanted = new Set([...Object.entries(FILES), ...Object.entries(AUDIO)].map(keyOf));
    for (const request of await cache.keys()) if (!wanted.has(request.url)) await cache.delete(request);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'yenile') self.skipWaiting();
  if (event.data.sounds) event.waitUntil(fetchAudio([...TEST_SOUNDS, ...event.data.sounds]));
});

/** Sesler sırayla iner. Biri inmezse durur, sonraki istek kaldığı yerden sürer. @param {string[]} names bu sürümde olmayan ad atlanır */
async function fetchAudio(names) {
  const cache = await caches.open(CACHE);
  for (const name of names.filter((n) => AUDIO[n])) {
    try {
      await fetchInto(cache, [name, AUDIO[name]]);
    } catch {
      return;
    }
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (shouldHandle(request.url, request.method, self.location.origin)) event.respondWith(answer(request));
});

async function answer(request) {
  const cache = await caches.open(CACHE);
  const name = new URL(request.url).pathname.slice(scope.pathname.length) || 'index.html';
  if (name === 'surum.json') return new Response(JSON.stringify({ version: VERSION, audio: await audioState(cache) })); // Response.json iOS 17'de geldi
  const mark = FILES[name] ?? AUDIO[name];
  const stored = mark && (await cache.match(keyOf([name, mark])));
  if (!stored) return fetch(request);
  return request.headers.has('range') ? part(stored, request.headers.get('range')) : stored;
}

async function part(response, header) {
  const blob = await response.blob();
  const range = sliceRange(header, blob.size);
  if (!range) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${blob.size}` } });
  const body = blob.slice(range.start, range.end + 1);
  return new Response(body, {
    status: 206,
    headers: {
      'content-type': response.headers.get('content-type'),
      'content-length': String(body.size),
      'content-range': `bytes ${range.start}-${range.end}/${blob.size}`,
      'accept-ranges': 'bytes',
    },
  });
}

async function audioState(cache) {
  const stored = new Set((await cache.keys()).map(({ url }) => url));
  const ready = Object.entries(AUDIO).filter((entry) => stored.has(keyOf(entry))).map(([name]) => name);
  return { total: TEST_SOUNDS.length, missing: TEST_SOUNDS.filter((name) => !ready.includes(name)).length, ready };
}
