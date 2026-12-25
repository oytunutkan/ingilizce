// Cihazın sesleri arasından en iyi İngilizce ses. Cihazlar aynı sesleri taşımadığı için ayarda ses adı değil şive durur.

// iPhone ve Mac'teki şaka sesleri de İngilizce görünür; bilinen gerçek sesler onlardan önce gelir.
const KNOWN = /^(Samantha|Ava|Allison|Susan|Nicky|Aaron|Daniel|Kate|Serena|Karen|Microsoft|Google)\b/;
const BETTER = /natural|premium|enhanced|geliştirilmiş|üst düzey|^google\b/i;

const language = (voice) => voice.lang.replace('_', '-');

/**
 * @param {{name: string, lang: string, localService: boolean}[]} voices
 * @param {{accent: 'en-US'|'en-GB', online: boolean}} wanted
 * @returns {{name: string, lang: string}|undefined}
 */
export function pickVoice(voices, { accent, online }) {
  const score = (v) => (language(v) === accent ? 4 : 0) + (BETTER.test(v.name) ? 2 : 0) + (KNOWN.test(v.name) ? 1 : 0);
  const usable = voices.filter((v) => language(v).startsWith('en') && (online || v.localService));
  return usable.reduce((best, v) => (best && score(best) >= score(v) ? best : v), undefined);
}
