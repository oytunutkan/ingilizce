// Olay kaydı. Olaylar eklenir, değişmez ve silinmez; ekranda görünen her şey onlardan hesaplanır.

/**
 * @typedef {{id: string, dev: string, n: number, ts: number, type: string, data: any}} Ev
 * @typedef {{newPerDay: number, sayPerDay: number, voice: string, rate: number, interests: string[], csShare: number}} Settings
 */

/** `csShare`: konular içinde bilgisayar mühendisliğinin yüzdesi. @type {Settings} */
export const DEFAULTS = { newPerDay: 10, sayPerDay: 5, voice: 'en-US', rate: 0.95, interests: [], csShare: 20 };

const byTime = (a, b) => a.ts - b.ts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** İki kaydı birleştirir: her id bir kez, zaman sonra id sırasıyla. @param {Ev[]} a @param {Ev[]} b @returns {Ev[]} */
export function mergeEvents(a, b) {
  const byId = new Map();
  for (const e of [...a, ...b]) if (!byId.has(e.id)) byId.set(e.id, e);
  return [...byId.values()].sort(byTime);
}

/** @param {Ev[]} events sıralı olaylar @returns {Settings} */
export function settingsFrom(events) {
  const settings = { ...DEFAULTS };
  for (const e of events) if (e.type === 'setting') settings[e.data.key] = e.data.value;
  return settings;
}
