// Kayıttaki konuşma süresi ve duraklamalar, ses düzeyinden (dB) ölçülür.

const FLOOR_DB = -50; // bunun altı her zaman sessizliktir
const MARGIN_DB = 10;
const LONG_PAUSE_MS = 1000;
const CLICK_MS = 300; // kaydı bitiren tıklamanın sesi de kayda girer, sondaki bu süreye bakılmaz

/** Eşik odanın gürültüsüne uyar: en sessiz %10'un biraz üstü, ama hiç susulmayan kayıtta konuşmanın kendisini sessizlik saymaz. @param {number[]} db @returns {number} */
export function silenceLimit(db) {
  const sorted = [...db].sort((a, b) => a - b);
  const quiet = sorted[Math.floor(sorted.length * 0.1)];
  const loud = sorted[Math.floor(sorted.length * 0.9)];
  return Math.max(FLOOR_DB, Math.min(quiet + MARGIN_DB, loud - MARGIN_DB));
}

/**
 * Süre ilk sözcükten son sözcüğe kadardır, aradaki duraklamalar içindedir: konuşma hızı böyle hesaplanır.
 * @param {number[]} db eşit aralıklı ses düzeyleri @param {number} frameMs iki ölçüm arası @returns {{talkMs: number, longPauses: number, longestMs: number}}
 */
export function analysePauses(db, frameMs) {
  const limit = silenceLimit(db);
  const heard = db.slice(0, -CLICK_MS / frameMs).map((level) => level >= limit);
  const talk = heard.slice(heard.indexOf(true), heard.lastIndexOf(true) + 1);
  const pauses = [];
  let silence = 0;
  for (const sound of talk) {
    if (!sound) { silence += 1; continue; }
    if (silence) pauses.push(silence * frameMs);
    silence = 0;
  }
  return { talkMs: talk.length * frameMs, longPauses: pauses.filter((ms) => ms >= LONG_PAUSE_MS).length, longestMs: Math.max(0, ...pauses) };
}
