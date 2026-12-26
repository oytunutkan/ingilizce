// Yayımlanan içerik: kelimeler, cümleler ve sınavlar. Her dosya bir kez okunur.
import { packsOf } from '../core/packs.js';

const fetchJson = async (path) => {
  const response = await fetch(`content/${path}`);
  if (!response.ok) throw new Error(`content/${path}: ${response.status}`);
  return response.json();
};

/** En sık bin kelimenin ve ortak sözlüktekilerin yalnız Türkçesi vardır. @typedef {{w: string, tr: string, pos?: string, ex?: string, col?: string|null}} Word */

/** @param {(path: string) => Promise<any>} [read] */
export function openContent(read = fetchJson) {
  const files = new Map();

  /** @param {string} path `content/` klasörüne göre @returns {Promise<any>} */
  function loadJson(path) {
    if (!files.has(path)) {
      const file = read(path);
      files.set(path, file);
      file.catch(() => files.delete(path));
    }
    return files.get(path);
  }

  async function publishedPacks() {
    const { packs, ...order } = await loadJson('words/index.json');
    return { order, packs: packsOf(order).filter(({ name }) => packs.includes(name)) };
  }

  /** Dosyası yayımlanmış kelimelerin sırası. @returns {Promise<import('../core/srs.js').WordOrder>} */
  async function loadOrder() {
    const { order, packs } = await publishedPacks();
    const ready = new Set(packs.flatMap(({ words }) => words));
    return Object.fromEntries(Object.entries(order).map(([band, words]) => [band, words.filter((w) => ready.has(w))]));
  }

  /** @param {string} w @returns {Promise<Word|null>} */
  async function loadWord(w) {
    const { order, packs } = await publishedPacks();
    if (order.N1.includes(w)) return { w, tr: (await loadJson('words/common.json'))[w] };
    const pack = packs.find(({ words }) => words.includes(w));
    if (!pack) {
      const shared = await loadJson('gloss.json').catch(() => ({}));
      return Object.hasOwn(shared, w) ? { w, tr: shared[w] } : null;
    }
    const [, pos, tr, ex, col] = (await loadJson(`words/${pack.name}.json`)).find(([word]) => word === w);
    return { w, pos, tr, ex, col };
  }

  /** @returns {Promise<import('../core/say.js').SayItem[]>} */
  const loadSay = () => loadJson('say.json');

  return { loadJson, loadOrder, loadWord, loadSay };
}
