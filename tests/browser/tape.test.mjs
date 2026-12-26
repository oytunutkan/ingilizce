// Bant, konuşma tanıma kapanıp yeniden açılırken söyleneni tutar. Sözcük yerine her biri ayrı yükseklikte düz ses çalınır, bandın verdiği ses dinlenir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './_app.mjs';

const [A, B, C] = [500, 1500, 2500]; // Hz

/** `words`: [başlangıç, bitiş, yükseklik]; saniyeler sayfadaki `until` ile aynı saate göredir. */
async function speaking(words) {
  const p = await openApp({ route: 'ayarlar' });
  await p.mouse.click(5, 5); // ses bağlamı ancak dokunuştan sonra çalışır
  await p.evaluate(async (list) => {
    const { openTape } = await import('/js/io/tape.js');
    const audio = new AudioContext();
    const [tone, volume, out, meter] = [new OscillatorNode(audio), new GainNode(audio, { gain: 0 }), audio.createMediaStreamDestination(), new AnalyserNode(audio, { fftSize: 1024, smoothingTimeConstant: 0 })];
    tone.connect(volume).connect(out);
    window.tape = openTape(out.stream.getAudioTracks()[0]);
    audio.createMediaStreamSource(new MediaStream([window.tape.track])).connect(meter);
    const zero = audio.currentTime + 0.1;
    for (const [from, to, pitch] of list) {
      tone.frequency.setValueAtTime(pitch, zero + from);
      volume.gain.setValueAtTime(0.5, zero + from);
      volume.gain.setValueAtTime(0, zero + to);
    }
    tone.start();
    window.now = () => audio.currentTime - zero;
    window.until = async (at) => { while (window.now() < at) await new Promise((resolve) => { setTimeout(resolve, 10); }); };
    window.heard = []; // { pitch, from, to }
    const bands = new Float32Array(meter.frequencyBinCount);
    setInterval(() => {
      meter.getFloatFrequencyData(bands);
      if (Math.max(...bands) < -35) return; // sesin ilk birkaç milisaniyesinde yüksekliği belli olmaz
      const pitch = Math.round((bands.indexOf(Math.max(...bands)) * audio.sampleRate) / meter.fftSize / 500) * 500;
      if (window.heard.at(-1)?.pitch !== pitch) window.heard.push({ pitch, from: window.now() });
      window.heard.at(-1).to = window.now();
    }, 10);
  }, words);
  return p;
}
const heardOf = (p) => p.evaluate(() => window.heard);

/** Bant 22 saniye durur; öbür testler sürerken bekler. */
const afterLongWait = (async () => {
  const p = await speaking([[0.2, 0.5, A]]);
  await p.evaluate(async () => {
    await window.until(22);
    window.tape.play();
    await window.until(23);
  });
  return heardOf(p);
})();

test('the service is given 16 kHz sound, the only rate Edge hears right', async () => {
  const p = await speaking([]);
  assert.equal(await p.evaluate(() => window.tape.track.getSettings().sampleRate), 16_000);
});

test('the tape begins standing still: words said before it turns are heard once, when it turns', async () => {
  const p = await speaking([[0.1, 0.4, A], [1.8, 2.1, B]]);
  await p.evaluate(async () => {
    await window.until(0.7);
    window.heardWhileStill = window.heard.length;
    window.tape.play();
    await window.until(3);
  });
  assert.equal(await p.evaluate(() => window.heardWhileStill), 0);
  assert.deepEqual((await heardOf(p)).map(({ pitch }) => pitch), [A, B]);
});

test('what is said while the tape stands still is heard once it goes on', async () => {
  const p = await speaking([[0.1, 0.4, A], [1, 1.3, B], [1.6, 1.9, C]]);
  await p.evaluate(async () => {
    window.tape.play();
    await window.until(0.8);
    window.tape.stop();
    await window.until(1.5);
    window.heardWhileStill = window.heard.length;
    window.tape.stop(); // zaten duruyor
    window.tape.play();
    await window.until(3);
  });
  assert.equal(await p.evaluate(() => window.heardWhileStill), 1);
  const heard = await heardOf(p);
  assert.deepEqual(heard.map(({ pitch }) => pitch), [A, B, C]);
  for (const { from, to } of heard) assert.ok(Math.abs(to - from - 0.3) < 0.1, `0,3 saniyelik ses ${to - from} saniye duyuldu`);
});

test('stopped in the middle of a word, it goes on from there: nothing is missing, nothing comes twice', async () => {
  const p = await speaking([[0.2, 2, A]]);
  await p.evaluate(async () => {
    window.tape.play();
    await window.until(1);
    window.tape.stop();
    await window.until(1.5);
    window.gone = window.heard.at(-1).to - window.heard[0].from;
    window.heard = [];
    window.tape.play();
    await window.until(3.2);
  });
  const [gone, [rest]] = [await p.evaluate(() => window.gone), await heardOf(p)];
  const length = gone + rest.to - rest.from;
  assert.ok(Math.abs(length - 1.8) < 0.12, `1,8 saniyelik ses ${length} saniye duyuldu`);
});

test('a silence is not played again', async () => {
  const p = await speaking([[0.1, 0.4, A], [2, 2.4, B], [4, 4.4, C], [6, 6.4, A]]);
  await p.evaluate(async () => {
    window.tape.play();
    await window.until(0.8);
    window.tape.stop();
    await window.until(1.7); // hiçbir şey söylenmedi
    window.tape.play();
    await window.until(2.8);
    window.tape.stop();
    await window.until(4.2); // uzun sessizlikten sonra söz başladı
    window.tape.play();
    await window.until(5.2);
    window.tape.stop();
    await window.until(5.6); // gecikerek duyuldu, sonra susuldu: artık canlı
    window.tape.play();
    await window.until(7);
  });
  const [, second, third, last] = await heardOf(p);
  assert.ok(second.pitch === B && second.from < 2.2, `2. saniyede söylenen ${second.from}. saniyede duyuldu`);
  assert.ok(third.pitch === C && third.from < 4.7, `4. saniyede söylenen ${third.from}. saniyede duyuldu`);
  assert.ok(last.pitch === A && last.from < 6.2, `6. saniyede söylenen ${last.from}. saniyede duyuldu`);
});

test('it comes to rest in a pause, not in the short gap between two syllables', async () => {
  const p = await speaking([[0.1, 0.8, A], [0.9, 1.6, B], [2.6, 3, C]]);
  const at = await p.evaluate(async () => {
    window.tape.play();
    await window.until(0.4);
    await window.tape.rest();
    return window.now();
  });
  assert.ok(at > 1.7 && at < 2.5, `${at}. saniyede durdu`);
});

test('someone who never pauses is not waited for longer than three seconds', async () => {
  const p = await speaking([[0, 6, A]]);
  const waited = await p.evaluate(async () => {
    window.tape.play();
    await window.until(0.5);
    const from = window.now();
    await window.tape.rest();
    return window.now() - from;
  });
  assert.ok(waited > 2.7 && waited < 3.6, `${waited} saniye bekledi`);
});

test('a wish to rest is forgotten when the tape goes on before the pause has come', async () => { // oturum o sırada kapanmıştır
  const p = await speaking([[0, 1, A], [1.6, 2.2, B]]);
  await p.evaluate(async () => {
    window.tape.play();
    await window.until(0.4);
    window.tape.rest();
    window.tape.stop();
    window.tape.play();
    await window.until(2.6);
  });
  assert.deepEqual((await heardOf(p)).map(({ pitch }) => pitch), [A, B]);
});

test('once the answer has ended, a pause is not waited for any more', async () => {
  const p = await speaking([[0, 4, A]]);
  const waited = await p.evaluate(async () => {
    window.tape.play();
    await window.until(0.5);
    const resting = window.tape.rest();
    await window.until(1);
    const ended = window.now();
    window.tape.cut();
    await resting;
    return window.now() - ended;
  });
  assert.ok(waited < 1, `${waited} saniye bekledi`); // yoksa duraklamayı 2,5 saniye daha beklerdi
});

test('the end comes when all that was said has been heard, later words are left out', async () => {
  const p = await speaking([[0.1, 0.4, A], [1, 1.6, B], [2, 3, C]]);
  const { left, ended } = await p.evaluate(async () => {
    window.tape.play();
    await window.until(0.8);
    window.tape.stop();
    await window.until(1.7);
    window.tape.cut();
    const waiting = window.tape.unheard();
    window.tape.play();
    await window.tape.finish();
    const at = window.now();
    await window.until(3.2);
    return { left: [waiting, window.tape.unheard()], ended: at };
  });
  assert.deepEqual(left, [true, false]);
  assert.ok(ended > 2.1 && ended < 2.7, `${ended}. saniyede bitti`);
  assert.deepEqual((await heardOf(p)).map(({ pitch }) => pitch), [A, B]);
});

test('the click that ends the answer is not taken for a word that is left', async () => {
  const p = await speaking([[0.1, 0.5, A], [1, 1.1, B]]);
  const left = await p.evaluate(async () => {
    window.tape.play();
    await window.until(0.8);
    window.tape.stop();
    await window.until(1.3);
    window.tape.cut();
    return window.tape.unheard();
  });
  assert.equal(left, false);
});

test('what was said since the last answer of the service is played again', async () => {
  const p = await speaking([[0.1, 0.4, A], [0.8, 1.1, B], [1.4, 1.7, C]]);
  await p.evaluate(async () => {
    window.tape.play();
    await window.until(0.6);
    window.tape.answered();
    await window.until(1.9);
    window.tape.stop();
    window.tape.back();
    window.tape.play();
    await window.until(3.2);
  });
  assert.deepEqual((await heardOf(p)).map(({ pitch }) => pitch), [A, B, C, B, C]);
});

test('an answer that comes when the tape already stands still is for all that was heard, not for what was said since', async () => {
  const p = await speaking([[0.1, 0.4, A], [0.8, 1.1, B], [1.4, 1.9, C]]);
  const owed = await p.evaluate(async () => {
    window.tape.play();
    await window.until(1.3);
    window.tape.stop();
    await window.until(2);
    const owed = window.tape.unanswered();
    window.tape.answered();
    window.tape.back();
    window.tape.play();
    await window.until(3);
    return owed;
  });
  assert.ok(owed > 0.4 && owed < 0.95, `0,6 yerine ${owed} saniye`);
  assert.deepEqual((await heardOf(p)).map(({ pitch }) => pitch), [A, B, C]);
});

test('it counts the speech that has not been answered, silences left out', async () => {
  const p = await speaking([[0.1, 0.6, A], [1.5, 1.8, B]]);
  const counts = await p.evaluate(async () => {
    window.tape.play();
    await window.until(1.2);
    const counts = [window.tape.unanswered()];
    window.tape.answered();
    counts.push(window.tape.unanswered());
    await window.until(2);
    counts.push(window.tape.unanswered());
    window.tape.stop();
    window.tape.play(); // yeni oturum eskisinin duyduğuna cevap borçlu değildir
    counts.push(window.tape.unanswered());
    return counts;
  });
  [0.5, 0, 0.3, 0].forEach((length, i) => assert.ok(Math.abs(counts[i] - length) < 0.16, `${length} yerine ${counts[i]} saniye`));
});

test('with nothing left to hear the end does not wait', async () => {
  const p = await speaking([[0.1, 0.4, A]]);
  const waited = await p.evaluate(async () => {
    window.tape.play();
    await window.until(1);
    window.tape.cut();
    await window.tape.finish();
    return window.now() - 1;
  });
  assert.ok(waited < 0.2, `${waited} saniye bekledi`);
});

test('words said at the start of a long break in the service are not lost', async () => {
  assert.deepEqual((await afterLongWait).map(({ pitch }) => pitch), [A]);
});
