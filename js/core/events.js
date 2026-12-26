// Olay kaydı. Olaylar eklenir, değişmez ve silinmez; ekranda görünen her şey onlardan hesaplanır.

/**
 * @typedef {{id: string, dev: string, n: number, ts: number, type: string, data: any}} Ev
 * @typedef {{weekHours: number, newPerDay: number|null, sayPerDay: number|null, voice: string, rate: number, interests: string[], csShare: number}} Settings
 */

/** `newPerDay` ve `sayPerDay` null ise haftanın süresinden çıkar; `csShare` konular içinde bilgisayar mühendisliğinin yüzdesi. @type {Settings} */
export const DEFAULTS = { weekHours: 6, newPerDay: null, sayPerDay: null, voice: 'en-US', rate: 0.95, interests: [], csShare: 20 };

const byTime = (a, b) => a.ts - b.ts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** İki kaydı birleştirir: her id bir kez, zaman sonra id sırasıyla. @param {Ev[]} a @param {Ev[]} b @returns {Ev[]} */
export function mergeEvents(a, b) {
  const byId = new Map();
  for (const e of [...a, ...b]) if (!byId.has(e.id)) byId.set(e.id, e);
  return [...byId.values()].sort(byTime);
}

/** @param {Ev[]} events sıralı olaylar @param {{newPerDay: number|null, sayPerDay: number|null}} [amounts] kullanıcının seçmediği sayılar @returns {Settings} */
export function settingsFrom(events, amounts = DEFAULTS) {
  const settings = { ...DEFAULTS };
  for (const e of events) if (e.type === 'setting') settings[e.data.key] = e.data.value;
  return { ...settings, newPerDay: settings.newPerDay ?? amounts.newPerDay, sayPerDay: settings.sayPerDay ?? amounts.sayPerDay };
}
