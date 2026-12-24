// Dinleme metinlerini seslendirir: node tools/make-audio.mjs <klasör>
// <klasör> projenin dışında geçici bir klasördür; içinde bir kez: npm install kokoro-js@1.2.1 @breezystack/lamejs@1.2.7
// Ses modeli Kokoro-82M (Apache-2.0) ilk çalıştırmada aynı klasöre iner. Var olan ses dosyaları atlanır.
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const CONTENT = new URL('../content/', import.meta.url);
const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
export const RATE = 24_000;
const KBPS = 64;
const CHUNK_MAX = 300; // model tek seferde kısa metin alır
const SILENCE = 0.005;
const EDGE_MS = 30; // sesin iki ucunda bırakılan sessizlik
const GAP_MS = { start: 300, sentence: 250, paragraph: 700, turn: 450, end: 500 };
const LOUDNESS = 0.08; // bütün sesler aynı yükseklikte duyulsun
const PEAK = 0.95;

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

const samplesIn = (ms) => Math.round((ms * RATE) / 1000);

/** @param {Float32Array} samples @returns {Float32Array} */
export function trimSilence(samples) {
  const loud = (x) => Math.abs(x) > SILENCE;
  const first = samples.findIndex(loud);
  if (first < 0) return new Float32Array(0);
  const edge = samplesIn(EDGE_MS);
  return samples.slice(Math.max(0, first - edge), samples.findLastIndex(loud) + 1 + edge);
}

function leveled(samples) {
  let power = 0;
  let peak = 0;
  for (const x of samples) { power += x * x; peak = Math.max(peak, Math.abs(x)); }
  const gain = Math.min(LOUDNESS / Math.sqrt(power / samples.length), PEAK / peak);
  return samples.map((x) => x * gain);
}

/**
 * Bir metnin bütün sesi. Konuşanın adı okunmaz, konuşmalarda aralar daha kısadır.
 * @param {{text: string, voice?: string, voices?: Record<string, string>, speed: number}} item
 * @param {(text: string, options: {voice: string, speed: number}) => Promise<Float32Array>} speak
 * @returns {Promise<Float32Array>}
 */
export async function recordText({ text, voice, voices, speed }, speak) {
  const parts = [];
  for (const { name, said } of turnsOf({ text, voices: voices ?? {} })) {
    for (const [i, chunk] of chunksOf(said).entries()) {
      const between = voices ? GAP_MS.turn : GAP_MS.paragraph;
      const before = i ? GAP_MS.sentence : parts.length ? between : GAP_MS.start;
      parts.push(new Float32Array(samplesIn(before)), leveled(trimSilence(await speak(chunk, { voice: voices ? voices[name] : voice, speed }))));
    }
  }
  parts.push(new Float32Array(samplesIn(GAP_MS.end)));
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

async function main(folder) {
  const from = createRequire(path.join(path.resolve(folder), 'package.json'));
  const load = (name) => import(pathToFileURL(from.resolve(name)).href);
  const [{ KokoroTTS }, { Mp3Encoder }] = await Promise.all([load('kokoro-js'), load('@breezystack/lamejs')]);
  const tts = await KokoroTTS.from_pretrained(MODEL, { dtype: 'fp32', device: 'cpu' });
  const speak = async (text, options) => (await tts.generate(text, options)).audio;
  const out = new URL('audio/level/', CONTENT);
  await mkdir(out, { recursive: true });
  for (const item of JSON.parse(await readFile(new URL('level/listening.json', CONTENT), 'utf8'))) {
    const file = new URL(`${item.id}.mp3`, out);
    if (await access(file).then(() => true, () => false)) { console.log(`${item.id}: var, atlandı`); continue; }
    const sound = await recordText(item, speak);
    const bytes = mp3(sound, Mp3Encoder);
    await writeFile(file, bytes);
    console.log(`${item.id}: ${Math.round(sound.length / RATE)} saniye, ${Math.round(bytes.length / 1024)} KB`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2]) await main(process.argv[2]);
  else console.log('Kullanım: node tools/make-audio.mjs <kokoro-js kurulu klasör>');
}
