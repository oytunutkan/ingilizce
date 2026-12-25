// Dinleme metinlerini seslendirir: node tools/make-audio.mjs <klasör>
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
/** Seslendiricinin yanlış okuduğu yerler, duyulması gerektiği gibi yazılır. "It is used to make…" gibi edilgen cümleler metinde kullanılmaz. */
const SPELLINGS = [[/\bused to\b/g, 'yoosed to']];
const EDGES = { start: 300, end: 500 }; // milisaniye
const GAP_MS = { sentence: 420, paragraph: 800, turn: 350 }; // 1 hızında; yavaş ses uzun da durur
const LOUDNESS = 0.12; // bütün sesler aynı yükseklikte, ODTÜ'nün kayıtları kadar gür (-18 dB)
const PEAK = 0.95;
const KNEE = 0.6; // bundan gür tepeler yumuşakça bastırılır

/** Sesi belirleyen her şeyin işareti: söylenenler, kimin söylediği ve hız. @param {{text: string, voice?: string, voices?: Record<string, string>, speed: number}} item @returns {string} */
export const markOf = ({ text, voice, voices, speed }) => createHash('sha256').update(JSON.stringify([text, voices ?? voice, speed])).digest('hex').slice(0, 12);

/** Dinleme parçasını kimin söylediğine göre böler. Karşılıklı konuşmada her satır "Ad: söz" biçimindedir. @param {{text: string, voices: Record<string, string>}} item @returns {{name: string|null, said: string}[]} */
export const turnsOf = ({ text, voices }) => text.split('\n\n').map((line) => {
  const name = Object.keys(voices).find((known) => line.startsWith(`${known}: `)) ?? null;
  return { name, said: name ? line.slice(name.length + 2) : line };
});

/** Uzun paragrafı bütün cümlelerden oluşan parçalara böler. @param {string} said @param {number} [max] @returns {string[]} */
export function chunksOf(said, max = CHUNK_MAX) {
  const chunks = [];
  for (const sentence of said.match(/.+?(?:[.!?]"?(?=\s)|$)/g).map((x) => x.trim())) {
    const last = chunks.at(-1);
    if (last && last.length + 1 + sentence.length <= max) chunks[chunks.length - 1] = `${last} ${sentence}`;
    else chunks.push(sentence);
  }
  return chunks;
}

const spelled = (text) => SPELLINGS.reduce((said, [written, heard]) => said.replace(written, heard), text);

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

async function main(folder) {
  const { KokoroTTS, Mp3Encoder } = await loadTools(folder);
  const tts = await KokoroTTS.from_pretrained(MODEL, { dtype: 'fp32', device: 'cpu' });
  const speak = async (text, options) => (await tts.generate(text, options)).audio;
  const out = new URL('audio/level/', CONTENT);
  await mkdir(out, { recursive: true });
  const recorded = JSON.parse(await readFile(RECORDED, 'utf8').catch(() => '{}'));
  for (const item of JSON.parse(await readFile(new URL('level/listening.json', CONTENT), 'utf8'))) {
    const file = new URL(`${item.id}.mp3`, out);
    const made = recorded[item.id] === markOf(item) && await access(file).then(() => true, () => false);
    if (made) { console.log(`${item.id}: var, atlandı`); continue; }
    const sound = await recordText(item, speak);
    const bytes = mp3(sound, Mp3Encoder);
    await writeFile(file, bytes);
    recorded[item.id] = markOf(item);
    await writeFile(RECORDED, `${JSON.stringify(recorded, null, 1)}\n`);
    console.log(`${item.id}: ${Math.round(sound.length / RATE)} saniye, ${Math.round(bytes.length / 1024)} KB`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2]) await main(process.argv[2]);
  else console.log('Kullanım: node tools/make-audio.mjs <kokoro-js kurulu klasör>');
}
