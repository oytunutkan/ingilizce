// Yayımlanan sesler: hangileri bu cihazda duruyor, hangileri indirilsin. İndirme ve saklama service worker'ın işidir.

const WAIT_MS = 5000;

/** Kurulu sürüm ve inmiş sesler; `total` ve `missing` sınav seslerini sayar. İnternetsiz açılış kurulmadıysa null. @returns {Promise<{version: string, audio: {total: number, missing: number, ready: string[]}}|null>} */
export const installed = () => fetch('surum.json').then((response) => (response.ok ? response.json() : null), () => null);

/** Bu cihazda duran seslerin adları. @returns {Promise<Set<string>>} */
export const readySounds = async () => new Set((await installed())?.audio.ready);

/** Sınav seslerinin ardından verilenleri arka planda indirtir. @param {string[]} names */
export const fetchSounds = (names) => navigator.serviceWorker?.ready.then(({ active }) => active.postMessage({ sounds: names }));

/** Ağın bekleneceği süre; art arda bakılan sesler aynı süreyi paylaşır. @returns {AbortSignal} */
export function patience() {
  const limit = new AbortController();
  setTimeout(() => limit.abort(), WAIT_MS);
  return limit.signal;
}

/** Ses çalınabilir mi? İnmiş ses internetsiz de çalar. @param {string} name @param {AbortSignal} [until] @returns {Promise<boolean>} */
export const playable = (name, until = patience()) => fetch(name, { headers: { range: 'bytes=0-1' }, signal: until }).then((response) => response.ok, () => false);
