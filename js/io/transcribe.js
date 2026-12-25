// Konuşmanın yazıya dökülmesi, tarayıcının ses tanımasıyla.
import { openTape } from './tape.js';

const FATAL = ['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported'];
const SENTENCES_MAX = 6; // Edge onuncu cümlede oturumu koparır ve o cümleyi yutar
const RETRY_MS = 1000;
const UNANSWERED_MAX = 5; // saniye söz; olağan oturumda iki sonuç arasında en çok 2,3 saniye söz oluyor
const REPLY_MS = 3000; // cevap bitince servisten haber en çok bu kadar beklenir
const [SETTLE_MIN_MS, SETTLE_MAX_MS] = [600, 2500];

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Tek bir tanıma oturumu: `text` duyulan her şey, bitmemiş son sözler de içinde. */
function openSession(Recognition, tape) {
  const recognition = Object.assign(new Recognition(), { lang: 'en-US', continuous: true, interimResults: true });
  const [opened, full, closed] = Array.from({ length: 3 }, () => Promise.withResolvers());
  let writing = false; // son cümle daha bitmedi
  let open = true;
  const session = {
    text: '',
    refused: false,
    opened: opened.promise,
    full: full.promise,
    closed: closed.promise,
    /** Oturum takılınca biter: servis söylenene cevap vermez, ama oturumu da kapatmaz. */
    async stuck() {
      while (open && tape.unanswered() < UNANSWERED_MAX) await wait(100);
    },
    /** Ses kesildikten sonra son cümlenin yazılmasını bekler. */
    async settle() {
      const from = Date.now();
      while (Date.now() - from < (writing ? SETTLE_MAX_MS : SETTLE_MIN_MS)) await wait(50);
    },
    stop() {
      open = false;
      recognition.stop();
    },
  };
  recognition.onstart = opened.resolve;
  recognition.onresult = ({ results }) => {
    tape.answered();
    const parts = Array.from(results);
    session.text = parts.map(([best]) => best.transcript.trim()).filter(Boolean).join(' ');
    writing = !parts.at(-1).isFinal;
    if (parts.filter((part) => part.isFinal).length >= SENTENCES_MAX) full.resolve();
  };
  recognition.onerror = ({ error }) => { session.refused = FATAL.includes(error); };
  recognition.onend = () => {
    opened.resolve();
    closed.resolve();
  };
  try {
    recognition.start(tape.track);
  } catch {
    recognition.start(); // ses izini kabul etmeyen sürüm mikrofonu kendisi dinler
  }
  return session;
}

/**
 * İngilizce konuşmayı yazıya döker. Servis uzun susmada, uzun konuşmada ve bağlantı kopunca kapanır, ara sıra da takılır; cevap sürdükçe yeni oturum açılır, arada söylenen bantta bekler.
 * Yazıya dökülemeyen konuşmada metin boş kalır, hata verilmez.
 * @param {MediaStreamTrack} track @param {any} [Recognition] @param {typeof openTape} [makeTape] @returns {{stop(): Promise<string>}}
 */
export function transcribe(track, Recognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition, makeTape = openTape) {
  if (!Recognition) return { stop: async () => '' };
  const tape = makeTape(track);
  const { promise: ended, resolve: end } = Promise.withResolvers();
  let over = false;

  async function hearAll() {
    const heard = [];
    let again = false; // cevapsız kalan söz ikinci kez dinletiliyor
    for (;;) {
      const session = openSession(Recognition, tape);
      await Promise.race([session.opened, ended.then(() => wait(REPLY_MS))]);
      tape.play();
      await Promise.race([session.closed, session.full, session.stuck(), ended]);
      await Promise.race([session.closed, over ? tape.finish() : tape.rest()]);
      tape.stop();
      await Promise.race([session.closed, session.settle()]);
      session.stop();
      await Promise.race([session.closed, wait(REPLY_MS)]);
      heard.push(session.text);
      again = !session.text && !again && tape.unanswered() > 0;
      if (session.text || again) tape.back();
      else if (over) break;
      if (session.refused || (over && !tape.unheard())) break;
      if (!session.text) await Promise.race([ended, wait(RETRY_MS)]); // internet yoksa hata hemen gelir
    }
    tape.close();
    return heard.filter(Boolean).join(' ');
  }
  const text = hearAll();

  return {
    stop() {
      if (!over) tape.cut();
      over = true;
      end();
      return text;
    },
  };
}
