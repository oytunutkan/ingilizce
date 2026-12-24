import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreVocab, cardStart } from '../js/core/level.js';

const BANDS = ['N1', 'N2', 'N3', 'A'];
const answers = (band, counts) => Object.entries(counts).flatMap(([result, n]) => Array(n).fill({ band, result }));
const all = (result) => BANDS.flatMap((b) => answers(b, { [result]: 12 }));
/** Bant başına [doğru, yanlış]; 12'nin kalanı "bilmiyorum". */
const mix = (perBand) => BANDS.flatMap((b) => { const [right, wrong] = perBand[b]; return answers(b, { right, wrong, unknown: 12 - right - wrong }); });

test('vocabulary score corrects for guessing and sets where cards begin', () => {
  assert.deepEqual(scoreVocab(all('right')), { bands: { N1: 1, N2: 1, N3: 1, A: 1 }, estimate: 3766, level: 'C1' });
  const s = scoreVocab(mix({ N1: [12, 0], N2: [11, 1], N3: [6, 2], A: [4, 3] }));
  assert.deepEqual([s.bands.N2.toFixed(3), s.estimate, s.level], ['0.889', 2488, 'B1+']);
  assert.deepEqual(cardStart(s.bands), { start: 'N3', mixNawl: true });
  assert.deepEqual(cardStart({ N1: 1, N2: 0.7, N3: 0.3, A: 0.1 }), { start: 'N2', mixNawl: false });
});

test('guessing everything wrong gives zero, never less', () => {
  assert.deepEqual(scoreVocab(all('wrong')), { bands: { N1: 0, N2: 0, N3: 0, A: 0 }, estimate: 0, level: 'A2' });
});

test('a word nobody claims to know costs nothing extra', () => {
  const { bands } = scoreVocab(mix({ N1: [6, 0], N2: [6, 3], N3: [0, 0], A: [0, 0] }));
  assert.deepEqual([bands.N1, bands.N2.toFixed(3)], [0.5, '0.417']);
});

test('every level begins at its own estimate', () => {
  // Yalnızca N1 ve N2 ile kurulan puanlar: tahmin = 1000·N1 + 1000·N2 + …
  const level = (estimate) => scoreVocab(BANDS.flatMap((band) => {
    const size = { N1: 1000, N2: 1000, N3: 809, A: 957 }[band];
    const known = Math.max(0, Math.min(size, estimate - { N1: 0, N2: 1000, N3: 2000, A: 2809 }[band]));
    return answers(band, { right: known, unknown: size - known });
  })).level;
  const seen = [1199, 1200, 1699, 1700, 2199, 2200, 2599, 2600, 2999, 3000, 3399, 3400].map(level);
  assert.deepEqual(seen, ['A2', 'A2+', 'A2+', 'B1', 'B1', 'B1+', 'B1+', 'B2', 'B2', 'B2+', 'B2+', 'C1']);
});

test('cards begin in the first band below 85 percent, the academic list comes last', () => {
  assert.equal(cardStart({ N1: 0.84, N2: 0.9, N3: 0.9, A: 0.9 }).start, 'N1');
  assert.equal(cardStart({ N1: 0.85, N2: 0.84, N3: 0.9, A: 0.9 }).start, 'N2');
  assert.equal(cardStart({ N1: 1, N2: 1, N3: 0.85, A: 0.2 }).start, 'A');
  assert.equal(cardStart({ N1: 1, N2: 1, N3: 1, A: 1 }).start, 'A');
  assert.equal(cardStart({ N1: 0.95, N2: 0.85, N3: 0.2, A: 0 }).mixNawl, true);
  assert.equal(cardStart({ N1: 0.94, N2: 0.85, N3: 0.2, A: 0 }).mixNawl, false);
});
