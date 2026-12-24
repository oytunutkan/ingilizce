// Asıl uygulamanın yapacağını dener: sayfayı ve sesi önbellekten verir, başka siteye giden isteğe dokunmaz.
const AD = 'risk-1';
const DOSYALAR = ['./', 'index.html', 'risk.js', 'manifest.webmanifest', 'ikon.png', 'ses.wav'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(AD).then((c) => c.addAll(DOSYALAR)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(cevap(e.request));
});

async function cevap(istek) {
  const kayitli = await caches.match(istek, { ignoreSearch: true });
  if (!kayitli) return fetch(istek);
  const aralik = /^bytes=(\d+)-(\d*)$/.exec(istek.headers.get('range') ?? '');
  if (!aralik) return kayitli;
  const veri = await kayitli.arrayBuffer();
  const bas = Number(aralik[1]);
  const son = aralik[2] ? Math.min(Number(aralik[2]), veri.byteLength - 1) : veri.byteLength - 1;
  return new Response(veri.slice(bas, son + 1), {
    status: 206,
    headers: {
      'content-type': kayitli.headers.get('content-type'),
      'content-length': String(son - bas + 1),
      'content-range': `bytes ${bas}-${son}/${veri.byteLength}`,
      'accept-ranges': 'bytes',
    },
  });
}
