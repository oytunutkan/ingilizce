// Konuşma tanımanın dinlediği bant. Servis bir oturumu kapatıp yenisini açarken bant durur, sonra kaldığı yerden sürer; arada söylenen kaybolmaz. Servisin cevapsız bıraktığı söz geri sarılıp yeniden dinletilir.
import { silenceLimit } from '../core/pauses.js';
import { volume } from './recorder.js';

const SAMPLE_RATE = 16_000; // Edge her sesi 16 kHz sayar: mikrofonun 48 kHz sesini üç kat yavaşlamış duyar ve boş metin verir
const LENGTH = 60; // saniye; dururken söylenenin bundan eskisi silinir
const FRAME_MS = 50;
const CALM = 0.25; // saniye; hecelerin arasındaki sessizlikten uzun, cümleciklerin arasındakinden kısa
const PATIENCE = 3; // saniye
const WORD = 0.3; // saniye; bundan kısa ses söz değil, cevabı bitiren tıklamadır

const frame = () => new Promise((resolve) => { setTimeout(resolve, FRAME_MS); });

/**
 * Bant durarak başlar. Dururken servis sessizlik duyar, söylenen banda yazılır.
 * @param {MediaStreamTrack} track mikrofonun sesi
 */
export function openTape(track) {
  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  const [delay, gate, meter] = [new DelayNode(context, { maxDelayTime: LENGTH }), new GainNode(context, { gain: 0 }), new AnalyserNode(context, { fftSize: 1024 })];
  const out = context.createMediaStreamDestination();
  const source = context.createMediaStreamSource(new MediaStream([track]));
  source.connect(meter);
  source.connect(delay).connect(gate).connect(out);

  const samples = new Float32Array(meter.fftSize);
  const levels = []; // { at, db }: bandın tuttuğu sürenin ses düzeyi
  const measuring = setInterval(() => {
    meter.getFloatTimeDomainData(samples);
    levels.push({ at: context.currentTime, db: volume(samples) });
    if (levels.length > (LENGTH * 1000) / FRAME_MS) levels.shift();
  }, FRAME_MS);

  let stopped = 0; // bandın durduğu yer; dönüyorsa null
  let end = Infinity; // bundan sonra söylenen cevaba girmez
  let answered = 0; // servisin cevabı buraya kadar geldi
  let turn = 0; // bant kaçıncı kez dönüyor
  const head = () => context.currentTime - delay.delayTime.value; // servisin duyduğu yer
  const soundsIn = (from, to = end) => {
    const limit = silenceLimit(levels.map(({ db }) => db));
    return levels.filter(({ at, db }) => at > from && at <= Math.min(to, end) && db >= limit);
  };
  const lengthOf = (sounds) => (sounds.length * FRAME_MS) / 1000;

  const stop = () => {
    stopped ??= head();
    gate.gain.value = 0;
  };
  /** Ses sürdükçe döner, bitince durur. Bu arada durup yeniden döndüyse istek unutulur. */
  const stopAfter = async (sounding) => {
    const mine = turn;
    while (mine === turn && sounding()) await frame();
    if (mine === turn) stop();
  };
  return {
    track: out.stream.getAudioTracks()[0],
    stop,
    /** Durduğundan beri söylenen ilk sözden sürer, önündeki sessizliği atlar. */
    play() {
      const now = context.currentTime;
      const [sound] = soundsIn(stopped, now);
      delay.delayTime.value = sound ? Math.min(LENGTH, now - Math.max(stopped, sound.at - CALM)) : 0;
      gate.gain.value = 1;
      stopped = null;
      answered = head();
      turn += 1;
    },
    /** İlk duraklamada durur. */
    rest() {
      const from = context.currentTime;
      return stopAfter(() => soundsIn(head() - CALM, head()).length > 0 && context.currentTime - from < PATIENCE);
    },
    /** Cevap burada biter. */
    cut() { end = context.currentTime; },
    /** Cevabın sonuna kadar söylenen duyulunca durur. */
    finish: () => stopAfter(() => soundsIn(head()).length > 0),
    unheard: () => lengthOf(soundsIn(stopped ?? head())) >= WORD,
    /** Servis, duyduğu her şeye cevap verdi. */
    answered() { answered = stopped ?? head(); },
    /** Servisin duyup cevap vermediği söz, saniye. */
    unanswered: () => lengthOf(soundsIn(answered, stopped ?? head())),
    /** Duran bandı son cevabın geldiği yere sarar. */
    back() { stopped = answered; },
    close() {
      clearInterval(measuring);
      context.close();
    },
  };
}
