// Cihazın kendi İngilizce sesi.
import { pickVoice } from '../core/voices.js';

const synth = globalThis.speechSynthesis;

/** Tarayıcı sesleri sonradan yükler; ilk soruş onları çağırır. */
synth?.getVoices();

/** @param {string} text @param {{voice: 'en-US'|'en-GB', rate: number}} settings */
export function speak(text, { voice: accent, rate }) {
  if (!synth) return;
  const chosen = pickVoice(synth.getVoices(), { accent, online: navigator.onLine });
  const words = new SpeechSynthesisUtterance(text);
  if (chosen) words.voice = chosen;
  words.lang = chosen?.lang ?? accent;
  words.rate = rate;
  synth.cancel();
  synth.speak(words);
}

/** iPhone ilk sözü ancak bir dokunuşun içinde söyler. İlk dokunuşta boş söz söylenir, sonra kart kendiliğinden konuşabilir. */
export const wakeSpeech = () => synth?.speak(new SpeechSynthesisUtterance(''));

export const hush = () => synth?.cancel();

const HEARING_RATE = 16_000;

/**
 * Mikrofonun sesini servisin hızına çevirir. Edge her sesi 16 kHz sayar: mikrofonun 48 kHz sesini üç kat yavaşlamış duyar ve boş metin verir.
 * @param {MediaStreamTrack} track @returns {{track: MediaStreamTrack, close(): void}}
 */
function convert(track) {
  const context = new AudioContext({ sampleRate: HEARING_RATE });
  const output = context.createMediaStreamDestination();
  context.createMediaStreamSource(new MediaStream([track])).connect(output);
  return { track: output.stream.getAudioTracks()[0], close: () => context.close() };
}

const FATAL = ['not-allowed', 'service-not-allowed', 'network', 'audio-capture', 'language-not-supported'];
const RESTARTS_MAX = 30;
const LAST_WORDS_MS = 3000;

/**
 * İngilizce konuşmayı yazıya döker. Servis uzun bir susmada kapanır; konuşma sürdükçe yeniden açılır.
 * Yazıya dökülemeyen konuşmada metin boş kalır, hata verilmez.
 * @param {MediaStreamTrack} track @param {any} [Recognition] @param {typeof convert} [converter] @returns {{stop(): Promise<string>}}
 */
export function transcribe(track, Recognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition, converter = convert) {
  if (!Recognition) return { stop: async () => '' };
  const sound = converter(track);
  const recognition = Object.assign(new Recognition(), { lang: 'en-US', continuous: true, interimResults: true });
  const heard = [];
  let current = ''; // servis kapanana kadar duyulan her şey, bitmemiş son sözler de içinde
  let restarts = 0;
  let over = false;
  let ended;
  const end = new Promise((resolve) => { ended = resolve; });

  const start = () => {
    try {
      recognition.start(sound.track);
    } catch {
      recognition.start(); // ses izini kabul etmeyen sürüm mikrofonu kendisi dinler
    }
  };
  recognition.onresult = ({ results }) => { current = Array.from(results, ([best]) => best.transcript.trim()).join(' '); };
  recognition.onerror = ({ error }) => { over ||= FATAL.includes(error); };
  recognition.onend = () => {
    heard.push(current);
    current = '';
    if (over || restarts === RESTARTS_MAX) return ended();
    restarts += 1;
    start();
  };
  const finish = async () => {
    over = true;
    recognition.stop();
    await Promise.race([end, new Promise((resolve) => { setTimeout(resolve, LAST_WORDS_MS); })]);
    sound.close();
    return [...heard, current].filter(Boolean).join(' ');
  };
  start();

  let text;
  return { stop: () => (text ??= finish()) };
}
