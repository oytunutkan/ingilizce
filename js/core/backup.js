// Yedek dosyası: bütün olaylar tek bir JSON metninde.

const APP = 'ingilizce';
const VERSION = 1;

/** @param {import('./events.js').Ev[]} events @returns {string} */
export const exportAll = (events) => JSON.stringify({ app: APP, v: VERSION, events });

const isEvent = (e) => typeof e?.id === 'string' && typeof e.dev === 'string' && Number.isInteger(e.n)
  && Number.isFinite(e.ts) && typeof e.type === 'string' && typeof e.data === 'object';

/** Dosyanın bir yeri bozuksa hiçbir şey alınmaz. @param {string} text @returns {{events: import('./events.js').Ev[]}|{error: string}} */
export function importAll(text) {
  let file = null;
  try { file = JSON.parse(text); } catch { /* aşağıda reddedilir */ }
  if (file?.app === APP && file.v > VERSION) return { error: 'Bu yedek uygulamanın daha yeni bir sürümünden. Önce uygulamayı güncelleyin.' };
  if (file?.app !== APP || !Array.isArray(file.events) || !file.events.every(isEvent)) return { error: 'Bu dosya bir yedek değil.' };
  return { events: file.events };
}
