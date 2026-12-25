import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { RATE, chunksOf, loadTools, recordText, trimSilence } from '../tools/make-audio.mjs';

const ms = (n) => (n * RATE) / 1000;
const tone = (length, level = 0.1) => new Float32Array(ms(length)).fill(level);
const loudness = (samples) => Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
/** Her söz için 1 saniye ses veren, istekleri yazan sahte seslendirici. */
function speaker(levelOf = () => 0.1) {
  const asked = [];
  return { asked, speak: async (text, options) => { asked.push([text, options]); return new Float32Array([...tone(200, 0), ...tone(1000, levelOf(options.voice)), ...tone(500, 0)]); } };
}

test('a long paragraph is read in groups of whole sentences', () => {
  const text = 'One two. Three four! "Is it five?" Yes.';
  assert.deepEqual(chunksOf(text, 20), ['One two. Three four!', '"Is it five?" Yes.']);
  assert.deepEqual(chunksOf(text, 19), ['One two.', 'Three four!', '"Is it five?" Yes.']);
  assert.deepEqual(chunksOf(text, 5), ['One two.', 'Three four!', '"Is it five?"', 'Yes.'], 'cümle bölünmez');
  assert.deepEqual(chunksOf('No end mark', 5), ['No end mark']);
});

test('the silence around the words is cut, the words are not', () => {
  const said = trimSilence(new Float32Array([...tone(300, 0), ...tone(100, -0.2), ...tone(50, 0), ...tone(100, 0.2), ...tone(900, 0)]));
  assert.equal(said.length, ms(30 + 250 + 30), 'iki uçta 30 milisaniye kalır');
  assert.equal(trimSilence(tone(400, 0.001)).length, 0);
  assert.equal(trimSilence(tone(400)).length, ms(400), 'sessizliği olmayan ses kısalmaz');
});

test('one voice reads the paragraphs with a breath in between', async () => {
  const { asked, speak } = speaker();
  const sound = await recordText({ text: 'First part.\n\nSecond part.', voice: 'af_heart', speed: 0.5 }, speak);
  assert.deepEqual(asked, [['First part.', { voice: 'af_heart', speed: 0.5 }], ['Second part.', { voice: 'af_heart', speed: 0.5 }]]);
  assert.equal(sound.length, ms(300 + 1060 + 1600 + 1060 + 500), 'yarı hızda ara iki kat uzun');
});

test('a paragraph too long for one breath goes on after a short stop', async () => {
  const { asked, speak } = speaker();
  const sentence = `${'a'.repeat(150)}.`;
  const sound = await recordText({ text: `${sentence} ${sentence}`, voice: 'af_heart', speed: 1 }, speak);
  assert.deepEqual(asked.map(([text]) => text), [sentence, sentence]);
  assert.equal(sound.length, ms(300 + 1060 + 420 + 1060 + 500));
});

test('in a conversation everyone has a voice and no name is read aloud', async () => {
  const { asked, speak } = speaker((voice) => (voice === 'af_heart' ? 0.02 : 0.3));
  const voices = { Ben: 'am_michael', Mia: 'af_heart' };
  const sound = await recordText({ text: 'Ben: Hi Mia!\n\nMia: Hello.', voices, speed: 0.5 }, speak);
  assert.deepEqual(asked.map(([text, { voice }]) => [text, voice]), [['Hi Mia!', 'am_michael'], ['Hello.', 'af_heart']]);
  assert.equal(sound.length, ms(300 + 1060 + 700 + 1060 + 500));
  const [ben, mia] = [sound.slice(ms(300), ms(1360)), sound.slice(ms(2060), ms(3120))].map(loudness);
  assert.deepEqual([ben.toFixed(3), mia.toFixed(3)], ['0.120', '0.120'], 'iki ses aynı yükseklikte');
});

test('a word the voice reads wrongly is spelled the way it sounds', async () => {
  const { asked, speak } = speaker();
  await recordText({ text: 'We used to swim. She used two bags.', voice: 'bm_george', speed: 1 }, speak);
  assert.deepEqual(asked.map(([text]) => text), ['We yoosed to swim. She used two bags.']);
});

test('the voice and the mp3 maker come from the folder they were installed in', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'ses-'));
  const install = async (name, code) => {
    const home = path.join(folder, 'node_modules', name);
    await mkdir(home, { recursive: true });
    // gerçek paketler gibi: require ile alınan dosya hiçbir şey vermez
    await writeFile(path.join(home, 'package.json'), JSON.stringify({ name, type: 'module', exports: { import: './module.js', require: './empty.cjs' } }));
    await writeFile(path.join(home, 'module.js'), code);
    await writeFile(path.join(home, 'empty.cjs'), '');
  };
  await install('kokoro-js', "export const KokoroTTS = 'okuyan';");
  await install('@breezystack/lamejs', "export const Mp3Encoder = 'mp3 yapan';");
  try {
    const { KokoroTTS, Mp3Encoder } = await loadTools(folder);
    assert.deepEqual([KokoroTTS, Mp3Encoder], ['okuyan', 'mp3 yapan']);
  } finally {
    await rm(folder, { recursive: true });
  }
});

test('a loud click neither distorts the sound nor makes the rest quiet', async () => {
  const click = async () => { const said = tone(1000, 0.02); said[100] = 0.9; return said; };
  const sound = await recordText({ text: 'Hello.', voice: 'af_heart', speed: 1 }, click);
  assert.ok(Math.max(...sound.slice(0, ms(1000))) <= 0.95);
  assert.ok(loudness(sound.slice(ms(500), ms(900))) > 0.11, 'tık dışındaki ses kısılmaz');
});
