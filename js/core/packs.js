// Kelime sırasını dosyalara böler: content/words/<ad>.json.

const SIZE = 200;
const SHORT_TAIL = 50; // bundan kısa kalan kuyruk kendi dosyasını açmaz, öncekine katılır

/** @param {import('./srs.js').WordOrder} order @returns {{name: string, words: string[]}[]} */
export function packsOf(order) {
  return ['N1', 'N2', 'N3', 'A'].flatMap((band) => {
    const words = order[band];
    const count = Math.max(1, Math.ceil((words.length - SHORT_TAIL + 1) / SIZE));
    return Array.from({ length: words.length ? count : 0 }, (_, i) => ({
      name: `${band.toLowerCase()}-${i + 1}`,
      words: words.slice(i * SIZE, i === count - 1 ? undefined : (i + 1) * SIZE),
    }));
  });
}
