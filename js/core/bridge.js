// Yapay zekâ köprüsü: uygulama istemi üretir, kullanıcı onu istediği araçta çalıştırıp gelen raporu yapıştırır.
import { dayOf, diffDays } from './dates.js';

const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ALTS_MAX = 2;
const TRANSLATE_EVERY = 7;
// Yapıştırılan uzun metinlerde aramayı sınırlar.
const STARTS_MAX = 300;
const ENDS_MAX = 60;

/**
 * @typedef {'yakala'|'level-writing'|'level-speaking'} ReportTask
 * @typedef {{id: string, tr: string}} Waiting
 * @typedef {{id: string, tr: string, en: string, alts: string[], note: string}} Translated
 */

/** Raporun hangi isteme ait olduğunu gösteren kısa kod. @param {() => number} rand @returns {string} */
export const newCode = (rand) => Array.from({ length: 4 }, () => CODE_LETTERS[Math.floor(rand() * CODE_LETTERS.length)]).join('');

/** @param {{code: string, items: Waiting[]}} options @returns {string} */
export const capturePrompt = ({ code, items }) => `Aşağıdaki Türkçe kayıtları, günlük konuşmada gerçekten söylenen doğal İngilizceye çevir.

Kurallar:
- "en": en doğal söyleyiş. Kelime kelime çevirme; ana dili İngilizce olan biri aynı durumda ne derse onu yaz. Amerikan yazımını kullan.
- "alts": aynı anlama gelen en çok iki başka söyleyiş. Yoksa [] yaz.
- "note": Türkçe konuşan birinin burada en çok yapacağı hatayı ya da kalıbı anlatan tek bir Türkçe cümle, en çok 140 karakter.
- Bir kayıt birden çok anlama geliyorsa günlük hayatta en olası olanı seç ve bunu notta söyle.
- Yanıt olarak yalnızca aşağıdaki biçimde tek bir JSON bloğu ver. "code" ve "id" değerlerini değiştirme, her kayda bir satır yaz.

{"v":1,"task":"yakala","code":"${code}","items":[{"id":"kaydın id değeri","en":"...","alts":["..."],"note":"..."}]}

Kayıtlar:
${items.map(({ id, tr }) => JSON.stringify({ id, tr })).join('\n')}
`;

const isText = (x) => typeof x === 'string' && x.trim() !== '';
const texts = (list) => (Array.isArray(list) ? list.filter(isText).map((x) => x.trim()) : []);

/** Her görevin raporunu okuyan işlev; kullanılamayan rapor için null. */
const READERS = {
  yakala({ items }) {
    if (!Array.isArray(items) || !items.length || !items.every((x) => isText(x?.id) && isText(x?.en))) return null;
    return { items: items.map(({ id, en, alts, note }) => ({ id: id.trim(), en: en.trim(), alts: texts(alts).slice(0, ALTS_MAX), note: isText(note) ? note.trim() : '' })) };
  },
};

// Telefon klavyesi ve sohbet araçları tırnakları kıvırır, listelerin sonuna virgül koyar. Metnin içindeki kıvrık tırnaklar kalır.
const repair = (text) => text
  .replace(/[\u200B\u200C\u200D\uFEFF]/g, '')
  .replace(/\u00A0/g, ' ')
  .replace(/([{[,:]\s*)[“”„]/g, '$1"')
  .replace(/[“”](?=\s*[:,}\]])/g, '"')
  .replace(/,(?=\s*[}\]])/g, '');

function parseObject(text) {
  for (const candidate of [text, repair(text)]) {
    try { return JSON.parse(candidate); } catch { /* öbür aday denenir */ }
  }
  return null;
}

/** Metindeki rapor nesneleri, sondan başa. Bütün sohbet yapıştırılınca en son rapor geçerlidir. */
function* reportsIn(text) {
  const starts = [...text.matchAll(/\{\s*["“”„]/g)].map((m) => m.index).slice(-STARTS_MAX).reverse();
  for (const start of starts) {
    let end = start;
    for (let i = 0; i < ENDS_MAX; i += 1) {
      end = text.indexOf('}', end + 1);
      if (end < 0) break;
      const found = parseObject(text.slice(start, end + 1));
      if (!found) continue;
      if (typeof found.task === 'string') yield found;
      break;
    }
  }
}

/** @param {string} text @param {{task: ReportTask, code: string}} expected @returns {{ok: true, data: any}|{ok: false, reason: 'empty'|'json'|'task'|'code'|'shape'}} */
export function parseReport(text, { task, code }) {
  if (!text.trim()) return { ok: false, reason: 'empty' };
  let reason = 'json';
  for (const found of reportsIn(text)) {
    const data = found.v === 1 && READERS[task](found);
    const problem = found.task !== task ? 'task' : String(found.code).trim().toUpperCase() !== code ? 'code' : data ? null : 'shape';
    if (!problem) return { ok: true, data: { task, code, ...data } };
    if (reason === 'json') reason = problem;
  }
  return { ok: false, reason };
}

const droppedIn = (events) => events.filter((e) => e.type === 'capture_drop').map((e) => e.data.id);
const translationsIn = (events) => events.filter((e) => e.type === 'captured').flatMap((e) => e.data.items);

/** Henüz çevrilmemiş ve silinmemiş kayıtlar, eskiden yeniye. @param {import('./events.js').Ev[]} events @returns {Waiting[]} */
export function waitingCaptures(events) {
  const closed = new Set([...droppedIn(events), ...translationsIn(events).map((x) => x.id)]);
  return events.filter((e) => e.type === 'capture' && !closed.has(e.id)).map((e) => ({ id: e.id, tr: e.data.tr }));
}

/** Rapordaki çeviriler, bekleyen kayıtların Türkçesiyle birleşir; bilinmeyen kimlikler atılır. @param {import('./events.js').Ev[]} events @param {{items: Omit<Translated, 'tr'>[]}} report @returns {Translated[]} */
export function translated(events, { items }) {
  const byId = new Map(items.map((x) => [x.id, x]));
  return waitingCaptures(events).filter(({ id }) => byId.has(id)).map((x) => ({ ...x, ...byId.get(x.id) }));
}

/** Çevrilen ve silinmeyen kayıtlar, cümle alıştırmasının biçiminde; düzeltilenin son hâli geçerlidir. @param {import('./events.js').Ev[]} events @returns {import('./say.js').SayItem[]} */
export function capturedItems(events) {
  const dropped = new Set(droppedIn(events));
  const items = new Map(translationsIn(events).filter((x) => !dropped.has(x.id)).map((x) => [x.id, x]));
  return [...items.values()].map(({ id, tr, en, alts, note }) => ({ id, dir: 'tr-en', q: tr, a: en, alts, note, level: null, topic: 'general' }));
}

/** Son çevirtmeden (yoksa ilk kayıttan) bir hafta geçtiyse ve bekleyen varsa. @param {import('./events.js').Ev[]} events sıralı olaylar @param {string} day @returns {boolean} */
export function translateDue(events, day) {
  if (!waitingCaptures(events).length) return false;
  const last = events.filter((e) => e.type === 'captured' && e.data.code).at(-1) ?? events.find((e) => e.type === 'capture');
  return diffDays(dayOf(last.ts), day) >= TRANSLATE_EVERY;
}
