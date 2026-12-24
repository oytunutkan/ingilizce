// Seviye ölçeği ve seviye sınavının hesapları.

export const LEVELS = ['A2', 'A2+', 'B1', 'B1+', 'B2', 'B2+', 'C1'];

const BANDS = ['N1', 'N2', 'N3', 'A'];
const BAND_WORDS = { N1: 1000, N2: 1000, N3: 809, A: 957 };
// Kelime tahmininin seviye karşılığı yaklaşıktır.
const VOCAB_LEVELS = [[3400, 'C1'], [3000, 'B2+'], [2600, 'B2'], [2200, 'B1+'], [1700, 'B1'], [1200, 'A2+'], [0, 'A2']];
const KNOWN_BAND = 0.85; // on iki soruda bir yanlışa izin verir
const READY_FOR_ACADEMIC = 0.9;
const ROUNDING = 1e-9;

/**
 * @typedef {{N1: number, N2: number, N3: number, A: number}} Bands her grubun bilinen payı, 0-1
 */

/** Dört seçenekte rastgele işaretlemenin kazandırdığı puan düşülür. @param {{band: string, result: 'right'|'wrong'|'unknown'}[]} answers @returns {{bands: Bands, estimate: number, level: string}} */
export function scoreVocab(answers) {
  const share = (band) => {
    const own = answers.filter((a) => a.band === band);
    const count = (result) => own.filter((a) => a.result === result).length;
    return own.length ? Math.max(0, (count('right') - count('wrong') / 3) / own.length) : 0;
  };
  const bands = Object.fromEntries(BANDS.map((b) => [b, share(b)]));
  const estimate = Math.round(BANDS.reduce((sum, b) => sum + BAND_WORDS[b] * bands[b], 0));
  return { bands, estimate, level: VOCAB_LEVELS.find(([from]) => estimate >= from)[1] };
}

/** Yeni kartların başladığı grup ve akademik listenin karışıp karışmayacağı. @param {Bands} bands @returns {{start: 'N1'|'N2'|'N3'|'A', mixNawl: boolean}} */
export const cardStart = (bands) => ({
  start: ['N1', 'N2', 'N3'].find((b) => bands[b] < KNOWN_BAND - ROUNDING) ?? 'A',
  mixNawl: (bands.N1 + bands.N2) / 2 >= READY_FOR_ACADEMIC - ROUNDING,
});
