import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from './_app.mjs';

test('a recording is measured from its own sound', async () => {
  const p = await openApp({ route: 'ayarlar' });
  await p.mouse.click(5, 5); // ses bağlamı ancak dokunuştan sonra çalışır
  const { type, size, loudest, talkMs, longPauses, longestMs } = await p.evaluate(async () => {
    const { startRecording } = await import('/js/io/recorder.js');
    const { analysePauses } = await import('/js/core/pauses.js');
    const audio = new AudioContext();
    const [tone, volume, out] = [audio.createOscillator(), audio.createGain(), audio.createMediaStreamDestination()];
    tone.connect(volume).connect(out);
    const now = audio.currentTime;
    for (const [at, level] of [[0, 0.5], [0.7, 0], [2, 0.5]]) volume.gain.setValueAtTime(level, now + at);
    tone.start();
    const recording = startRecording(out.stream);
    while (audio.currentTime < now + 2.7) await new Promise((resolve) => { setTimeout(resolve, 20); }); // ses, sayfanın saatinden geç başlar
    const { blob, db, frameMs } = await recording.stop();
    return { type: blob.type, size: blob.size, loudest: Math.max(...db), ...analysePauses(db, frameMs) };
  });
  assert.match(type, /^audio\//);
  assert.ok(size > 1000, `${size} bayt`);
  assert.ok(Math.abs(loudest + 9) < 2, `yarı yükseklikteki düz ses -9 dB: ${loudest}`);
  assert.equal(longPauses, 1);
  assert.ok(longestMs > 1100 && longestMs < 1500, `susma ${longestMs} ms`);
  assert.ok(talkMs > 2100 && talkMs < 2600, `konuşma ${talkMs} ms`);
});

test('speech recognition gets the sound at 16 kHz, the only rate Edge hears right', async () => {
  const p = await openApp({ route: 'ayarlar' });
  await p.mouse.click(5, 5);
  const { rate, pitch } = await p.evaluate(async () => {
    const { transcribe } = await import('/js/io/speech.js');
    const given = [];
    class Recognition {
      start(track) { given.push(track); }
      stop() { this.onend(); }
    }
    const audio = new AudioContext({ sampleRate: 48_000 });
    const [tone, out, meter] = [new OscillatorNode(audio, { frequency: 1000 }), audio.createMediaStreamDestination(), audio.createAnalyser()];
    tone.connect(out);
    tone.start();
    const listening = transcribe(out.stream.getAudioTracks()[0], Recognition);
    audio.createMediaStreamSource(new MediaStream(given)).connect(meter);
    const bands = new Uint8Array(meter.frequencyBinCount);
    do {
      await new Promise((resolve) => { setTimeout(resolve, 20); });
      meter.getByteFrequencyData(bands);
    } while (Math.max(...bands) < 150);
    await listening.stop();
    return { rate: given[0].getSettings().sampleRate, pitch: (bands.indexOf(Math.max(...bands)) * audio.sampleRate) / meter.fftSize };
  });
  assert.equal(rate, 16_000);
  assert.ok(Math.abs(pitch - 1000) < 50, `1000 Hz'lik ses ${pitch} Hz duyuldu`);
});

test('a microphone pulled out ends the recording, what was said until then is kept', async () => {
  const p = await openApp({ route: 'ayarlar' });
  const size = await p.evaluate(async () => {
    const { startRecording } = await import('/js/io/recorder.js');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recording = startRecording(stream);
    await new Promise((resolve) => { setTimeout(resolve, 600); });
    stream.getTracks().forEach((track) => track.stop());
    await new Promise((resolve) => { setTimeout(resolve, 200); });
    return (await recording.stop()).blob.size;
  });
  assert.ok(size > 0);
});

test('a recording that cannot be read is still kept', async () => {
  const p = await openApp({ route: 'ayarlar' });
  const { size, db } = await p.evaluate(async () => {
    const { startRecording } = await import('/js/io/recorder.js');
    window.OfflineAudioContext = class { decodeAudioData() { return Promise.reject(new Error('bozuk')); } };
    const recording = startRecording(await navigator.mediaDevices.getUserMedia({ audio: true }));
    await new Promise((resolve) => { setTimeout(resolve, 400); });
    const { blob, db } = await recording.stop();
    return { size: blob.size, db };
  });
  assert.ok(size > 0);
  assert.equal(db, null);
});
