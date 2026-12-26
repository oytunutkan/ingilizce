// Yayımlanan sesler: hangileri bu cihazda duruyor, hangileri indirilsin. İndirme ve saklama service worker'ın işidir.

const WAIT_MS = 5000;

/** Kurulu sürüm ve inmiş sesler; `total` ve `missing` sınav seslerini sayar. İnternetsiz açılış kurulmadıysa null. @returns {Promise<{version: string, audio: {total: number, missing: number, ready: string[]}}|null>} */
export const installed = () => fetch('surum.json').then((response) => (response.ok ? response.json() : null), () => null);

/** Bu cihazda duran seslerin adları. @returns {Promise<Set<string>>} */
export const readySounds = async () => new Set((await installed())?.audio.ready);

/** Sınav seslerinin ardından verilenleri arka planda indirtir. @param {string[]} names */
export const fetchSounds = (names) => navigator.serviceWorker?.ready.then(({ active }) => active.postMessage({ sounds: names }));

/** Ses çalınabilir mi? İnmiş ses internetsiz de çalar. @param {string} name @returns {Promise<boolean>} */
export const playable = (name) => fetch(name, { headers: { range: 'bytes=0-1' }, signal: AbortSignal.timeout(WAIT_MS) }).then((response) => response.ok, () => false);
