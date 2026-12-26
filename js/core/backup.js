// Yedek dosyası: bütün olaylar tek bir JSON metninde.
import { DEFAULTS } from './events.js';
import { LEVELS, PARTS } from './level.js';

const APP = 'ingilizce';
const VERSION = 1;

/** @param {import('./events.js').Ev[]} events @returns {string} */
export const exportAll = (events) => JSON.stringify({ app: APP, v: VERSION, events });

const text = (x) => typeof x === 'string';
const number = (x) => Number.isFinite(x);
const flag = (x) => typeof x === 'boolean';
const day = (x) => text(x) && /^\d{4}-\d\d-\d\d$/.test(x) && !Number.isNaN(Date.parse(x));
const oneOf = (list) => (x) => list.includes(x);
const listOf = (check) => (x) => Array.isArray(x) && x.every(check);
const orNull = (check) => (x) => x === null || check(x);
const optional = (check) => (x) => x === undefined || check(x);
const object = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const has = (fields) => (x) => object(x) && Object.entries(fields).every(([name, check]) => check(x[name]));

const TEXTS = has({ texts: listOf(has({ id: text })) });
const RATED = has({ answers: Array.isArray, reports: Array.isArray });
const DETAILS = { vocab: has({ bands: object, start: text }), reading: TEXTS, listening: TEXTS, writing: RATED, speaking: RATED };
/** Seçilmemişken boş duran ayar bir sayıdır. */
function likeDefault(key) {
  const value = DEFAULTS[key];
  if (value === null) return orNull(number);
  return Array.isArray(value) ? listOf(text) : (x) => typeof x === typeof value;
}
const LEVEL = has({ part: oneOf(PARTS), level: oneOf(LEVELS) });

const SPOKEN = has({ id: text, text, metrics: orNull(has({ talkMs: number, longPauses: number, longestMs: number })) });

/** Her kayıt türünde ekranların güvendiği alanlar. Bozuk bir kayıt içeri girseydi uygulama her açılışta takılırdı. */
const RECORDS = {
  start: has({ day }),
  task: has({ task: text, occ: orNull(text), kind: text, minutes: number, voice: number }),
  unlock: has({ occ: text }),
  pause: has({ from: day, to: day }),
  unpause: has({ from: day, to: day }),
  applied: has({ exam: text }),
  card: has({ w: text }),
  card_known: has({ w: text }),
  card_fix: has({ w: text, tr: optional(text), ex: optional(text), col: optional(text) }),
  word_add: has({ w: text, tr: text, ex: text }),
  say: has({ s: text, mark: text }),
  say_add: has({ items: listOf(has({ tr: text, en: text, alts: listOf(text), note: text })) }),
  capture: has({ tr: text }),
  capture_drop: has({ id: text }),
  captured: has({ items: listOf(has({ id: text, tr: text, en: text, alts: listOf(text), note: text })) }),
  mistakes: has({ from: text, items: listOf(has({ said: text, fix: text, type: orNull(text), tip: text })) }),
  chat: has({ topic: orNull(text), minutes: number, turns: orNull(number), mode: text, summary: orNull(text) }),
  talk: has({ topic: orNull(text), rounds: listOf(has({ seconds: number, words: number, talkMs: orNull(number), longPauses: orNull(number) })), text }),
  oral: has({ set: orNull(text), answers: listOf(SPOKEN), better: orNull(has({ n: number, text })), focus: listOf(text) }),
  write: has({ id: text, kind: text, text, revised: orNull(text), better: orNull(text), paper: flag }),
  listen: has({ id: text, right: number, total: number, words: orNull(has({ right: number, total: number })) }),
  read: has({ id: text, right: number, total: number, summary: text }),
  outside: has({ kind: text, minutes: number }),
  outside_drop: has({ id: text }),
  practice: has({ exam: text, set: orNull(number), from: number, right: orNull(number), total: orNull(number), minutes: number, wrong: listOf(number) }),
  level: (x) => LEVEL(x) && text(x.set) && DETAILS[x.part](x.detail),
  level_manual: LEVEL,
  setting: (x) => has({ key: oneOf(Object.keys(DEFAULTS)) })(x) && likeDefault(x.key)(x.value),
};

const isEvent = (e) => object(e) && text(e.id) && text(e.dev) && Number.isInteger(e.n) && number(e.ts) && text(e.type)
  && (Object.hasOwn(RECORDS, e.type) ? RECORDS[e.type] : object)(e.data);

/** Bozuk kayıt alınmaz ama sayılır; tek bir kayıt, yedeğin geri kalanını yakmaz. @param {string} text @returns {{events: import('./events.js').Ev[], skipped: number}|{error: string}} */
export function importAll(text) {
  let file = null;
  try { file = JSON.parse(text); } catch { /* aşağıda reddedilir */ }
  if (file?.app === APP && file.v > VERSION) return { error: 'Bu yedek uygulamanın daha yeni bir sürümünden. Önce uygulamayı güncelleyin.' };
  if (file?.app !== APP || !Array.isArray(file.events)) return { error: 'Bu dosya bir yedek değil.' };
  const events = file.events.filter(isEvent);
  return { events, skipped: file.events.length - events.length };
}
