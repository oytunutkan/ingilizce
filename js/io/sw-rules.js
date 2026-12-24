// Service worker'ın kararları. Ayrı dosyada durur ki Node'da denenebilsin.

/** Yalnızca uygulamanın kendi dosyaları; Google'a giden istekler olduğu gibi geçer. @returns {boolean} */
export const shouldHandle = (url, method, origin) => method === 'GET' && new URL(url).origin === origin;

/**
 * iPhone sesi parça parça ister ve 206 cevabı bekler.
 * @param {string|null} header `Range` başlığı @param {number} size dosyanın boyu
 * @returns {{start: number, end: number}|null} ikisi de içinde; istenen yer dosyada yoksa null
 */
export function sliceRange(header, size) {
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(header ?? '') ?? [];
  if (!from && !to) return null;
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  return start <= end ? { start, end } : null;
}
