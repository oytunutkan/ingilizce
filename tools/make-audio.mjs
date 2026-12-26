// Dinleme metinlerini seslendirir: node tools/make-audio.mjs <klasör> [başlangıç...]
// "başlangıç" yalnızca adı böyle başlayan kayıtları yapar: "l-" seviye testini, "u" uzun parçaları, "k3" tek parçayı.
// <klasör> projenin dışında geçici bir klasördür; içinde bir kez: npm install kokoro-js@1.2.1 @breezystack/lamejs@1.2.7
// Ses modeli Kokoro-82M (Apache-2.0) ilk çalıştırmada aynı klasöre iner. Metni değişmemiş sesler yeniden yapılmaz.
import { createHash } from 'node:crypto';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const CONTENT = new URL('../content/', import.meta.url);
/** Hangi sesin hangi metinden yapıldığı: parça → markOf. */
export const RECORDED = new URL('recorded.json', import.meta.url);
const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
export const RATE = 24_000;
export const KBPS = 64;
const CHUNK_MAX = 300; // model tek seferde kısa metin alır
const SILENCE = 0.005;
const EDGE_MS = 30; // sesin iki ucunda bırakılan sessizlik
/**
 * Seslendiricinin yanlış okuduğu yerler, duyulması gerektiği gibi yazılır; örneğin "I'd use" sözündeki fiili isim gibi okuyor.
 * Yazılış aynı kaldığı için bu yanlışı konuşma tanıma da yakalayamaz. "It is used to make…" gibi edilgen cümleler metinde kullanılmaz.
 */
const SPELLINGS = [
  [/\bused to\b/g, 'yoosed to'],
  [/('d|\b[Ll]et's) use\b/g, '$1 yooz'],
  [/\buses (?=(?:an?|the|it|them|this|that|my|your|his|her|its|our|their)\b)/g, 'yoozes '],
  [/\b([Ee])xcuse (?=(?:me|us|him|her|them)\b)/g, '$1xcuze '],
  [/\balways lives\b/g, 'always livz'],
];
const spelled = (text) => SPELLINGS.reduce((said, [written, heard]) => said.replace(written, heard), text);
const EDGES = { start: 300, end: 500 }; // milisaniye
const GAP_MS = { sentence: 420, paragraph: 800, turn: 350 }; // 1 hızında; yavaş ses uzun da durur
const LOUDNESS = 0.12; // bütün sesler aynı yükseklikte, ODTÜ'nün kayıtları kadar gür (-18 dB)
const PEAK = 0.95;
const KNEE = 0.6; // bundan gür tepeler yumuşakça bastırılır

/** Sesi belirleyen her şeyin işareti: duyulanlar, kimin söylediği ve hız. @param {{text: string, voice?: string, voices?: Record<string, string>, speed: number}} item @returns {string} */
export const markOf = ({ text, voice, voices, speed }) => createHash('sha256').update(JSON.stringify([spelled(text), voices ?? voice, speed])).digest('hex').slice(0, 12);

/** Dinleme parçasını kimin söylediğine göre böler. Karşılıklı konuşmada her satır "Ad: söz" biçimindedir. @param {{text: string, voices: Record<string, string>}} item @returns {{name: string|null, said: string}[]} */
export const turnsOf = ({ text, voices }) => text.split('\n\n').map((line) => {
  const name = Object.keys(voices).find((known) => line.startsWith(`${known}: `)) ?? null;
  return { name, said: name ? line.slice(name.length + 2) : line };
});

/** Bir sözün cümleleri; "Dr. Grant" bölünmez. @param {string} said @returns {string[]} */
export const sentencesOf = (said) => said.match(/.+?(?:(?<!\b(?:Mr|Mrs|Ms|Dr))[.!?]"?(?=\s)|$)/g).map((x) => x.trim());

/** Uzun paragrafı bütün cümlelerden oluşan parçalara böler. @param {string} said @param {number} [max] @returns {string[]} */
export function chunksOf(said, max = CHUNK_MAX) {
  const chunks = [];
  for (const sentence of sentencesOf(said)) {
    const last = chunks.at(-1);
    if (last && last.length + 1 + sentence.length <= max) chunks[chunks.length - 1] = `${last} ${sentence}`;
    else chunks.push(sentence);
  }
  return chunks;
}

/**
 * Dinleme parçasının kayıtları: bütünü ve yazılacak iki cümle. Cümleyi metinde söyleyen okur.
 * @param {{id: string, kind: string, text: string, voice?: string, voices?: Record<string, string>, speed: number, dictate: string[]}} piece
 */
export function recordingsOf({ id, kind, text, voice, voices, speed, dictate }) {
  const turns = voices ? turnsOf({ text, voices }) : [];
  const reader = (sentence) => (voices ? voices[turns.find(({ said }) => sentencesOf(said).includes(sentence))?.name] : voice);
  return [
    { id, kind, text, speed, ...(voices ? { voices } : { voice }) },
    ...dictate.map((sentence, i) => ({ id: `${id}-${i + 1}`, text: sentence, voice: reader(sentence), speed })),
  ];
}

const samplesIn = (ms) => Math.round((ms * RATE) / 1000);

/** @param {Float32Array} samples @returns {Float32Array} */
export function trimSilence(samples) {
  const loud = (x) => Math.abs(x) > SILENCE;
  const first = samples.findIndex(loud);
  if (first < 0) return new Float32Array(0);
  const edge = samplesIn(EDGE_MS);
  return samples.slice(Math.max(0, first - edge), samples.findLastIndex(loud) + 1 + edge);
}

const softened = (x) => (Math.abs(x) <= KNEE ? x : Math.sign(x) * (KNEE + (PEAK - KNEE) * Math.tanh((Math.abs(x) - KNEE) / (PEAK - KNEE))));

function leveled(samples) {
  const power = samples.reduce((sum, x) => sum + x * x, 0) / samples.length;
  return samples.map((x) => softened(x * LOUDNESS / Math.sqrt(power)));
}

/**
 * Bir metnin bütün sesi. Konuşanın adı okunmaz, konuşmalarda aralar daha kısadır. Seslerin 1 hızı dakikada yaklaşık 200 kelimedir.
 * @param {{text: string, voice?: string, voices?: Record<string, string>, speed: number}} item
 * @param {(text: string, options: {voice: string, speed: number}) => Promise<Float32Array>} speak
 * @returns {Promise<Float32Array>}
 */
export async function recordText({ text, voice, voices, speed }, speak) {
  const parts = [];
  for (const { name, said } of turnsOf({ text, voices: voices ?? {} })) {
    for (const [i, chunk] of chunksOf(said).entries()) {
      const gap = i ? GAP_MS.sentence : voices ? GAP_MS.turn : GAP_MS.paragraph;
      const before = parts.length ? gap / speed : EDGES.start;
      parts.push(new Float32Array(samplesIn(before)), leveled(trimSilence(await speak(spelled(chunk), { voice: voices ? voices[name] : voice, speed }))));
    }
  }
  parts.push(new Float32Array(samplesIn(EDGES.end)));
  const sound = new Float32Array(parts.reduce((sum, x) => sum + x.length, 0));
  let at = 0;
  for (const part of parts) { sound.set(part, at); at += part.length; }
  return sound;
}

function mp3(samples, Mp3Encoder) {
  const encoder = new Mp3Encoder(1, RATE, KBPS);
  const whole = Int16Array.from(samples, (x) => Math.round(x * 32_767));
  const frames = [];
  for (let i = 0; i < whole.length; i += 1152) frames.push(Buffer.from(encoder.encodeBuffer(whole.subarray(i, i + 1152))));
  return Buffer.concat([...frames, Buffer.from(encoder.flush())]);
}

/** Araçlar projede değil, kuruldukları klasördedir. @param {string} folder @returns {Promise<{KokoroTTS: any, Mp3Encoder: any}>} */
export async function loadTools(folder) {
  const file = path.join(path.resolve(folder), 'araclar.mjs'); // import, paketi yazıldığı dosyanın yanında arar
  await writeFile(file, "export { KokoroTTS } from 'kokoro-js';\nexport { Mp3Encoder } from '@breezystack/lamejs';\n");
  return import(pathToFileURL(file).href);
}

/** "k1" yalnızca o parçadır (k1, k1-1, k1-2), "k" bütün kısa parçalar. @param {string} id @param {string} prefix */
const isIn = (id, prefix) => id.startsWith(prefix) && !(/\d$/.test(prefix) && /^\d/.test(id.slice(prefix.length)));

/**
 * Metni değişmiş ya da dosyası olmayan sesleri yapar.
 * @param {URL} content içerik klasörü @param {URL} marks işaretlerin dosyası @param {string[]} prefixes boşsa hepsi
 * @param {(item: any) => Promise<Uint8Array|string>} make bir metnin ses dosyası
 */
export async function recordAll(content, marks, prefixes, make) {
  const read = async (name) => JSON.parse(await readFile(new URL(name, content), 'utf8'));
  const readMarks = async () => JSON.parse(await readFile(marks, 'utf8').catch(() => '{}'));
  const pieces = await Promise.all((await read('listen/index.json')).map(({ id }) => read(`listen/${id}.json`)));
  const groups = { level: await read('level/listening.json'), listen: pieces.flatMap(recordingsOf) };
  for (const [folder, items] of Object.entries(groups)) {
    const out = new URL(`audio/${folder}/`, content);
    await mkdir(out, { recursive: true });
    for (const item of items) {
      const { id } = item;
      if (prefixes.length && !prefixes.some((prefix) => isIn(id, prefix))) continue;
      const file = new URL(`${id}.mp3`, out);
      const there = await access(file).then(() => true, () => false);
      if (there && (await readMarks())[id] === markOf(item)) continue;
      await writeFile(file, await make(item));
      const all = { ...await readMarks(), [id]: markOf(item) }; // yanında başka bir kayıt da sürüyor olabilir
      await writeFile(marks, `${JSON.stringify(all, null, 1)}\n`);
    }
  }
}

async function main(folder, prefixes) {
  const { KokoroTTS, Mp3Encoder } = await loadTools(folder);
  const tts = await KokoroTTS.from_pretrained(MODEL, { dtype: 'fp32', device: 'cpu' });
  const speak = async (text, options) => (await tts.generate(text, options)).audio;
  await recordAll(CONTENT, RECORDED, prefixes, async (item) => {
    const sound = await recordText(item, speak);
    const bytes = mp3(sound, Mp3Encoder);
    console.log(`${item.id}: ${Math.round(sound.length / RATE)} saniye, ${Math.round(bytes.length / 1024)} KB`);
    return bytes;
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder, ...prefixes] = process.argv.slice(2);
  if (folder) await main(folder, prefixes);
  else console.log('Kullanım: node tools/make-audio.mjs <kokoro-js kurulu klasör> [başlangıç...]');
}
