import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { transcribe } from '../js/io/speech.js';

const TRACK = { kind: 'audio' };
const SOUND = { kind: 'audio', rate: 16_000 };

/** Mikrofonun sesini servisin hızına çeviren parçanın yerine geçer. */
const converter = (closed = () => {}) => (track) => ({ track: track === TRACK ? SOUND : undefined, close: closed });
const listen = (Recognition, closed) => transcribe(TRACK, Recognition, converter(closed));

/** Tarayıcının ses tanıması yerine geçer; testte ne duyduğu söylenir. */
function fakeRecognition({ takesTrack = true, answers = true } = {}) {
  const made = {};
  class Recognition {
    constructor() { made.it = this; this.starts = []; }
    start(track) {
      if (track && !takesTrack) throw new TypeError('ses izi verilemez');
      this.starts.push(track);
    }
    stop() { if (answers) this.onend(); }
    hear(...parts) { this.onresult({ results: parts.map((transcript) => [{ transcript }]) }); }
  }
  return { Recognition, made };
}

test('what was heard is joined, the unfinished last words too', async () => {
  const { Recognition, made } = fakeRecognition();
  const listening = listen(Recognition);
  assert.deepEqual([made.it.lang, made.it.continuous, made.it.interimResults, made.it.starts], ['en-US', true, true, [SOUND]]);
  made.it.hear('i study');
  made.it.hear('i study', ' at home');
  assert.equal(await listening.stop(), 'i study at home');
});

test('the converted sound is let go once, after the last words', async () => {
  const { Recognition, made } = fakeRecognition();
  let closed = 0;
  const listening = listen(Recognition, () => { closed += 1; });
  made.it.onend();
  assert.deepEqual([made.it.starts, closed], [[SOUND, SOUND], 0], 'yeniden açılan servis aynı sesi dinler');
  assert.deepEqual(await Promise.all([listening.stop(), listening.stop()]), ['', '']); // kayıt biterken ekrandan çıkılabilir
  assert.equal(closed, 1);
});

test('it listens on when the service closes during a pause', async () => {
  const { Recognition, made } = fakeRecognition();
  const listening = listen(Recognition);
  made.it.hear('first part');
  made.it.onend();
  assert.equal(made.it.starts.length, 2);
  made.it.hear('second part');
  assert.equal(await listening.stop(), 'first part second part');
  assert.equal(made.it.starts.length, 2);
});

test('a refused or unreachable service is not asked again', async () => {
  for (const error of ['not-allowed', 'service-not-allowed', 'network', 'audio-capture', 'language-not-supported']) {
    const { Recognition, made } = fakeRecognition();
    const listening = listen(Recognition);
    made.it.onerror({ error });
    made.it.onend();
    assert.equal(made.it.starts.length, 1, error);
    assert.equal(await listening.stop(), '');
  }
  const { Recognition, made } = fakeRecognition();
  listen(Recognition);
  made.it.onerror({ error: 'no-speech' });
  made.it.onend();
  assert.equal(made.it.starts.length, 2, 'susmak hata değildir');
});

test('a service that keeps closing at once is left alone in the end', () => {
  const { Recognition, made } = fakeRecognition();
  listen(Recognition);
  for (let i = 0; i < 100; i += 1) made.it.onend();
  assert.equal(made.it.starts.length, 31);
});

test('where the track is not accepted it listens to the microphone', async () => {
  const { Recognition, made } = fakeRecognition({ takesTrack: false });
  const listening = listen(Recognition);
  assert.deepEqual(made.it.starts, [undefined]);
  made.it.hear('hello');
  assert.equal(await listening.stop(), 'hello');
});

test('the last words are waited for three seconds at most', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const { Recognition, made } = fakeRecognition({ answers: false });
  const listening = listen(Recognition);
  made.it.hear('almost');
  let text;
  const stopped = listening.stop().then((heard) => { text = heard; });
  mock.timers.tick(2999);
  await new Promise(setImmediate);
  assert.equal(text, undefined);
  mock.timers.tick(1);
  await stopped;
  assert.equal(text, 'almost');
  mock.timers.reset();
});

test('a browser without recognition gives an empty text', async () => {
  assert.equal(await transcribe(TRACK).stop(), '');
});
