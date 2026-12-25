import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transcribe } from '../js/io/transcribe.js';

const FIVE = ['One.', 'Two.', 'Three.', 'Four.', 'Five.'];

/** Tarayıcının ses tanıması yerine geçer. Testte ne duyduğu, ne zaman kapandığı söylenir; `it` açık oturumdur. */
function fakeService({ takesTrack = true, opens = true, answers = true } = {}) {
  const service = { starts: [], it: null };
  service.Recognition = class {
    start(track) {
      if (track && !takesTrack) throw new TypeError('ses izi verilemez');
      service.starts.push(track);
      service.it = this;
      if (opens) this.onstart();
    }
    stop() { if (answers) this.onend(); }
    /** Noktayla biten cümle bitmiştir. */
    hear(...parts) { this.onresult({ results: parts.map((transcript) => Object.assign([{ transcript }], { isFinal: transcript.endsWith('.') })) }); }
    fail(error) {
      this.onerror({ error });
      this.onend();
    }
  };
  return service;
}

/** Bandın yerine geçer: istenenleri sırayla yazar. `left`, cevap bitince bantta duyulmamış söz kalıp kalmadığıdır; `owed`, servisin cevapsız bıraktığı söz. */
function fakeTape() {
  const tape = { track: { kind: 'audio' }, calls: [], left: false, owed: 0, unheard: () => tape.left, unanswered: () => tape.owed, answered: () => { tape.owed = 0; } };
  for (const name of ['stop', 'back', 'cut', 'close']) tape[name] = () => { tape.calls.push(name); };
  tape.play = () => {
    tape.calls.push('play');
    tape.owed = 0;
  };
  for (const name of ['rest', 'finish']) tape[name] = async () => { tape.calls.push(name); };
  return tape;
}

/** Bir cevabı dinlemeye başlar. Saat elle ilerler: `pass` milisaniyeleri geçirir, `end` cevabı bitirip metni ve beklenen süreyi verir. */
async function listen(t, options) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const [service, tape] = [fakeService(options), fakeTape()];
  const listening = transcribe({ kind: 'audio' }, service.Recognition, () => tape);
  const pass = async (ms) => {
    await new Promise(setImmediate);
    for (let gone = 0; gone < ms; gone += 50) {
      t.mock.timers.tick(50);
      await new Promise(setImmediate);
    }
  };
  const end = async () => {
    let text;
    let waited = 0;
    listening.stop().then((heard) => { text = heard; });
    await pass(0);
    for (; text === undefined && waited < 60_000; waited += 50) await pass(50);
    return { text, waited };
  };
  await pass(0);
  return { service, tape, listening, pass, end };
}

test('what was heard is joined, the unfinished last words too', async (t) => {
  const { service, tape, end } = await listen(t);
  assert.deepEqual([service.it.lang, service.it.continuous, service.it.interimResults, service.starts], ['en-US', true, true, [tape.track]]);
  service.it.hear('I study');
  service.it.hear('I study.', ' At home');
  assert.equal((await end()).text, 'I study. At home');
});

test('results without words leave no gaps in the text', async (t) => { // Edge sessizlikte boş sonuç gönderir
  const { service, end } = await listen(t);
  service.it.hear('I study.', ' ', 'At home.', '', ' ');
  assert.equal((await end()).text, 'I study. At home.');
});

test('while the service closes and opens again, the tape stands still', async (t) => {
  const { service, tape, pass, end } = await listen(t);
  service.it.hear('First part.');
  service.it.onend();
  await pass(0);
  assert.equal(service.starts.length, 2);
  assert.deepEqual(tape.calls.filter((call) => call !== 'rest'), ['play', 'stop', 'back', 'play']);
  service.it.hear('Second part.');
  assert.equal((await end()).text, 'First part. Second part.');
});

test('the session is renewed in a pause after the sixth sentence, because Edge breaks off at the tenth and loses it', async (t) => {
  const { service, tape, pass, end } = await listen(t);
  service.it.hear(...FIVE, 'Six but');
  await pass(1000);
  assert.deepEqual([service.starts.length, tape.calls], [1, ['play']]);
  service.it.hear(...FIVE, 'Six.');
  await pass(0);
  assert.deepEqual(tape.calls, ['play', 'rest', 'stop']);
  await pass(600);
  assert.equal(service.starts.length, 2);
  service.it.hear('Seven.');
  assert.equal((await end()).text, 'One. Two. Three. Four. Five. Six. Seven.');
});

test('a sentence that is still being written down is waited for before the session is renewed', async (t) => {
  const { service, pass } = await listen(t);
  service.it.hear(...FIVE, 'Six.', 'Seven is');
  await pass(1500);
  assert.equal(service.starts.length, 1);
  service.it.hear(...FIVE, 'Six.', 'Seven is here.');
  await pass(50);
  assert.equal(service.starts.length, 2);
  service.it.hear(...FIVE, 'Six.', 'Seven never');
  await pass(2450);
  assert.equal(service.starts.length, 2);
  await pass(100);
  assert.equal(service.starts.length, 3, 'en çok 2,5 saniye beklenir');
});

test('a break in a long talk is followed by a new session at once', async (t) => { // Chrome beşinci dakikada "network" hatasıyla keser
  const { service, pass, end } = await listen(t);
  service.it.hear('First part.');
  service.it.fail('network');
  await pass(0);
  assert.equal(service.starts.length, 2);
  service.it.hear('Second part.');
  assert.equal((await end()).text, 'First part. Second part.');
});

test('a service that hears nothing is asked again a second later, for as long as the answer lasts', async (t) => { // internet yokken hata 20 milisaniyede gelir
  const { service, pass, end } = await listen(t);
  service.it.fail('network');
  await pass(950);
  assert.equal(service.starts.length, 1);
  await pass(50);
  assert.equal(service.starts.length, 2);
  for (let i = 0; i < 60; i += 1) {
    service.it.fail('network');
    await pass(1000);
  }
  assert.equal(service.starts.length, 62);
  service.it.hear('Back again.');
  assert.equal((await end()).text, 'Back again.');
});

test('a session that leaves five seconds of speech unanswered is stuck: a new one hears them again', async (t) => { // kendiliğinden kapanmaz, hata da vermez
  const { service, tape, pass, end } = await listen(t);
  tape.owed = 4.9;
  await pass(2000);
  assert.equal(service.starts.length, 1);
  tape.owed = 5;
  await pass(100);
  assert.deepEqual(tape.calls, ['play', 'rest', 'stop']);
  await pass(1600);
  assert.equal(service.starts.length, 2);
  assert.deepEqual(tape.calls, ['play', 'rest', 'stop', 'back', 'play']);
  service.it.hear('All of it.');
  assert.equal((await end()).text, 'All of it.');
});

test('a stuck session is made good, whatever the session before it did', async (t) => {
  const quiet = await listen(t);
  quiet.service.it.fail('no-speech'); // söz yoktu, dinlenecek bir şey kalmadı
  await quiet.pass(1000);
  quiet.tape.owed = 5;
  await quiet.pass(700);
  assert.deepEqual(quiet.tape.calls.slice(-2), ['stop', 'back']);
  t.mock.timers.reset();
  const broken = await listen(t);
  broken.service.it.hear('First part and');
  broken.tape.owed = 0.1; // sözcüğün ucu
  broken.service.it.onend();
  await broken.pass(0);
  broken.tape.owed = 5;
  await broken.pass(700);
  assert.deepEqual(broken.tape.calls.slice(-2), ['stop', 'back']);
});

test('once the answer has been written down, nothing is watched any more', async (t) => {
  const { tape, pass, end } = await listen(t);
  await end();
  let asked = 0;
  tape.unanswered = () => {
    asked += 1;
    return 0;
  };
  await pass(1000);
  assert.equal(asked, 0);
});

test('every result is an answer to what has been said', async (t) => {
  const { service, tape, pass } = await listen(t);
  for (let i = 0; i < 10; i += 1) {
    tape.owed = 4.9;
    service.it.hear('And then');
    assert.equal(tape.owed, 0);
    await pass(500);
  }
  assert.equal(service.starts.length, 1);
});

test('what two sessions have left unanswered is no speech, the tape goes on from there', async (t) => {
  const { service, tape, pass, end } = await listen(t);
  for (let i = 0; i < 3; i += 1) {
    tape.owed = 5;
    await pass(1700);
  }
  assert.deepEqual(tape.calls.filter((call) => call !== 'rest'), ['play', 'stop', 'back', 'play', 'stop', 'play', 'stop', 'back', 'play']);
  service.it.hear('Words at last.');
  service.it.fail('network');
  await pass(0);
  assert.deepEqual(tape.calls.slice(-2), ['back', 'play']);
  assert.equal((await end()).text, 'Words at last.');
});

test('a short answer that the service did not react to is heard again after its end', async (t) => {
  const { service, tape, pass, listening } = await listen(t);
  Object.assign(tape, { owed: 3, left: true });
  const text = listening.stop();
  await pass(600);
  assert.equal(service.starts.length, 2);
  service.it.hear('All of it.');
  tape.left = false;
  await pass(600);
  assert.equal(await text, 'All of it.');
});

test('after the end, a service that stays silent is asked twice and left', async (t) => {
  const { service, tape, pass, listening } = await listen(t);
  service.it.hear('First part.');
  tape.left = true;
  const text = listening.stop();
  await pass(600);
  for (const starts of [2, 3]) {
    assert.equal(service.starts.length, starts);
    tape.owed = 3;
    await pass(600);
  }
  assert.equal(await text, 'First part.');
  assert.equal(service.starts.length, 3);
});

test('when the answer ends without internet, the service is tried once more and left', async (t) => {
  const { service, tape, pass, listening } = await listen(t);
  tape.left = true;
  service.it.fail('network');
  await pass(0);
  const text = listening.stop();
  await pass(0);
  assert.equal(service.starts.length, 2);
  service.it.fail('network');
  assert.equal(await text, '');
  assert.equal(service.starts.length, 2);
});

test('what was said while the session was renewed is heard after the answer has ended', async (t) => {
  const { service, tape, pass, listening } = await listen(t);
  service.it.hear(...FIVE, 'Six.');
  await pass(0);
  tape.left = true;
  const text = listening.stop();
  await pass(600);
  assert.equal(service.starts.length, 2);
  service.it.hear('And that is all.');
  tape.left = false;
  await pass(600);
  assert.equal(await text, 'One. Two. Three. Four. Five. Six. And that is all.');
  assert.deepEqual(tape.calls, ['play', 'rest', 'stop', 'cut', 'back', 'play', 'finish', 'stop', 'back', 'close']);
});

test('the last words are waited for, and the tape is closed once', async (t) => {
  const { service, tape, pass, listening } = await listen(t);
  service.it.hear('Almost');
  const texts = Promise.all([listening.stop(), listening.stop()]); // kayıt biterken ekrandan çıkılabilir
  await pass(1000);
  assert.equal(tape.calls.includes('close'), false);
  service.it.hear('Almost there.');
  await pass(50);
  assert.deepEqual(await texts, ['Almost there.', 'Almost there.']);
  assert.deepEqual(tape.calls, ['play', 'cut', 'finish', 'stop', 'back', 'close']);
});

test('a session that closes before it has opened is followed by another', async (t) => {
  const { service, pass } = await listen(t, { opens: false });
  service.it.fail('network');
  await pass(1000);
  assert.equal(service.starts.length, 2);
});

test('a refused service is not asked again', async (t) => {
  for (const error of ['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported']) {
    const { service, pass, end } = await listen(t);
    service.it.fail(error);
    await pass(5000);
    assert.equal(service.starts.length, 1, error);
    assert.deepEqual(await end(), { text: '', waited: 0 });
    t.mock.timers.reset();
  }
});

test('where the track is not accepted it listens to the microphone', async (t) => {
  const { service, end } = await listen(t, { takesTrack: false });
  assert.deepEqual(service.starts, [undefined]);
  service.it.hear('Hello.');
  assert.equal((await end()).text, 'Hello.');
});

test('a service that has stopped answering does not hold the answer up', async (t) => {
  const silent = await listen(t, { answers: false });
  silent.service.it.hear('Almost.');
  assert.deepEqual(await silent.end(), { text: 'Almost.', waited: 3600 });
  t.mock.timers.reset();
  const shut = await listen(t, { opens: false, answers: false });
  assert.deepEqual(await shut.end(), { text: '', waited: 6600 });
});

test('a browser without recognition gives an empty text', async () => {
  assert.equal(await transcribe({ kind: 'audio' }).stop(), '');
});
