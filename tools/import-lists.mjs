// Kelime listelerini (tools/lists) okur. Doğrudan çalıştırılınca sıklık sırasını content/words/index.json dosyasına yazar.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LISTS = new URL('./lists/', import.meta.url);
const WORDS = new URL('../content/words/', import.meta.url);

const MISSED = [['leaf', 'leaves']]; // listelerin unuttuğu biçimler

const rows = (csv) => csv.split('\n')
  .filter((line) => line.trim() && !line.startsWith('##'))
  .map((line) => line.split(',').map((cell) => cell.trim()).filter(Boolean));
// Listeler bir tablo programından çıkmış: "true" TRUE olmuş, "I" ise bir yerde küçük harfle yazılmış.
const clean = (word) => (/^i$/i.test(word) ? 'I' : word.toLowerCase());

/**
 * Sıklık sırası: ilk bin, ikinci bin, kalanı ve akademik liste.
 * @param {string} general NGSL istatistikleri @param {string} academic NAWL istatistikleri
 * @returns {import('../js/core/srs.js').WordOrder}
 */
export function orderFrom(general, academic, { band = 1000 } = {}) {
  const ranked = (csv) => rows(csv).slice(1).sort((a, b) => a[1] - b[1]).map(([word]) => clean(word));
  const words = ranked(general);
  return { N1: words.slice(0, band), N2: words.slice(band, 2 * band), N3: words.slice(2 * band), A: ranked(academic) };
}

/** Kelime → bütün biçimleri. Eş yazılan kelimeler tek kayıtta toplanır. @param {...string} lists @returns {Map<string, Set<string>>} */
export function formsFrom(...lists) {
  const all = [...lists.flatMap(rows).map((row) => row.map(clean)), ...MISSED];
  const forms = new Map();
  for (const row of all) forms.set(row[0], new Set([...(forms.get(row[0]) ?? []), ...row]));
  for (const row of all) for (const form of row) if (!forms.has(form)) forms.set(form, new Set(row)); // "headquarters"
  return forms;
}

export async function readLists() {
  // Akademik biçim listesi Latin-1 ile yazılmış (élite).
  const read = (name, encoding = 'utf8') => readFile(new URL(name, LISTS), encoding);
  return {
    order: orderFrom(await read('NGSL_12_stats.csv'), await read('NAWL_12_stats.csv')),
    forms: formsFrom(await read('NGSL_12_lemmatized_for_teaching.csv'), await read('NAWL_12_lemmatized_for_teaching.csv', 'latin1')),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { order } = await readLists();
  const packs = (await readdir(WORDS)).filter((n) => /^(n[123]|a)-\d+\.json$/.test(n)).map((n) => n.replace('.json', '')).sort();
  await writeFile(new URL('index.json', WORDS), `${JSON.stringify({ ...order, packs })}\n`);
  console.log(Object.entries(order).map(([band, words]) => `${band} ${words.length}`).join(', '), '| dosyası olan:', packs.join(' ') || 'yok');
}
