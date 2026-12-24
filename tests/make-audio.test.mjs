import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RATE, chunksOf, recordText, trimSilence } from '../tools/make-audio.mjs';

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
  const sound = await recordText({ text: 'First part.\n\nSecond part.', voice: 'af_heart', speed: 0.9 }, speak);
  assert.deepEqual(asked, [['First part.', { voice: 'af_heart', speed: 0.9 }], ['Second part.', { voice: 'af_heart', speed: 0.9 }]]);
  assert.equal(sound.length, ms(300 + 1060 + 700 + 1060 + 500));
});

test('a paragraph too long for one breath goes on after a short stop', async () => {
  const { asked, speak } = speaker();
  const sentence = `${'a'.repeat(150)}.`;
  const sound = await recordText({ text: `${sentence} ${sentence}`, voice: 'af_heart', speed: 1 }, speak);
  assert.deepEqual(asked.map(([text]) => text), [sentence, sentence]);
  assert.equal(sound.length, ms(300 + 1060 + 250 + 1060 + 500));
});

test('in a conversation everyone has a voice and no name is read aloud', async () => {
  const { asked, speak } = speaker((voice) => (voice === 'af_heart' ? 0.02 : 0.3));
  const voices = { Ben: 'am_michael', Mia: 'af_heart' };
  const sound = await recordText({ text: 'Ben: Hi Mia!\n\nMia: Hello.', voices, speed: 0.85 }, speak);
  assert.deepEqual(asked.map(([text, { voice }]) => [text, voice]), [['Hi Mia!', 'am_michael'], ['Hello.', 'af_heart']]);
  assert.equal(sound.length, ms(300 + 1060 + 450 + 1060 + 500));
  const [ben, mia] = [sound.slice(ms(300), ms(1360)), sound.slice(ms(1810), ms(2870))].map(loudness);
  assert.ok(Math.abs(ben - mia) < 0.001, `iki ses aynı yükseklikte: ${ben} ${mia}`);
});

test('a loud word never gets distorted', async () => {
  const click = async () => { const said = tone(1000, 0.02); said[100] = 0.9; return said; };
  const sound = await recordText({ text: 'Hello.', voice: 'af_heart', speed: 1 }, click);
  assert.ok(Math.max(...sound.slice(0, ms(1000))) <= 0.95);
});
