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

export const hush = () => synth?.cancel();
