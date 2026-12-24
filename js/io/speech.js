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
