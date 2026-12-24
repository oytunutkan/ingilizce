// Kayıttaki konuşma süresi ve duraklamalar, ses düzeyinden (dB) ölçülür.

const FLOOR_DB = -50; // bunun altı her zaman sessizliktir
const MARGIN_DB = 10;
const LONG_PAUSE_MS = 1000;

// Eşik odanın gürültüsüne uyar: en sessiz %10'un biraz üstü, ama hiç susulmayan kayıtta konuşmanın kendisini sessizlik saymaz.
function silenceLimit(db) {
  const sorted = [...db].sort((a, b) => a - b);
  const quiet = sorted[Math.floor(sorted.length * 0.1)];
  const loud = sorted[Math.floor(sorted.length * 0.9)];
  return Math.max(FLOOR_DB, Math.min(quiet + MARGIN_DB, loud - MARGIN_DB));
}

/** @param {number[]} db eşit aralıklı ses düzeyleri @param {number} frameMs iki ölçüm arası @returns {{speechMs: number, longPauses: number, longestMs: number}} */
export function analysePauses(db, frameMs) {
  const limit = silenceLimit(db);
  const pauses = [];
  let speech = 0, silence = 0;
  for (const level of db) {
    if (level < limit) { silence += 1; continue; }
    if (speech && silence) pauses.push(silence * frameMs);
    speech += 1;
    silence = 0;
  }
  return { speechMs: speech * frameMs, longPauses: pauses.filter((ms) => ms >= LONG_PAUSE_MS).length, longestMs: Math.max(0, ...pauses) };
}
