// Ses çalarlar: dinleme sınavının sesi ve konuşma sınavındaki kayıtlar.
import { h } from './dom.js';

const TURNS = 2;
const LEFT = ['En çok iki kez dinleyebilirsiniz.', 'Bir kez daha dinleyebilirsiniz.', 'İki kez dinlediniz.'];

/** Sınavdaki ses en çok iki kez çalar, isteyerek durdurulamaz. Araya bir şey girerse kaldığı yerden sürer. @param {{src: string, plays: number, onPlay: (plays: number) => void, signal: AbortSignal}} options `plays` daha önce kaç kez başladığı */
export function player({ src, plays, onPlay, signal }) {
  const audio = new Audio(src);
  const status = h('p', { role: 'status' });
  const heard = h('div', { class: 'heard' });
  const button = h('button', { class: 'solid', onclick: play }, 'Dinle');
  let state = 'ready';

  /** @param {'ready'|'opening'|'on'|'halfway'} next @param {string} [text] */
  function turnTo(next, text = { ready: LEFT[plays], opening: 'Ses açılıyor', on: 'Çalıyor', halfway: 'Durdu, kaldığı yerden sürer.' }[next]) {
    state = next;
    button.textContent = state === 'halfway' ? 'Sürdür' : 'Dinle';
    button.disabled = ['opening', 'on'].includes(state) || (state === 'ready' && plays >= TURNS);
    status.textContent = text;
  }

  async function play() {
    const before = state;
    turnTo('opening');
    if (audio.error) audio.load();
    try {
      await audio.play();
    } catch {
      return turnTo(before, 'Ses açılamadı. İnternete bağlıyken yeniden deneyin.');
    }
    if (before === 'ready') onPlay(plays += 1);
    turnTo('on');
  }

  audio.onended = () => turnTo('ready');
  audio.onpause = () => { if (state === 'on' && !audio.ended) turnTo('halfway'); };
  audio.ontimeupdate = () => heard.style.setProperty('--at', audio.currentTime / audio.duration);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') audio.pause(); }, { signal });
  signal.addEventListener('abort', () => audio.pause());
  turnTo('ready');
  return { controls: [button, status, heard], stop: () => audio.pause() };
}

/** Kullanıcının kendi kaydı, tarayıcının çalarıyla. @param {Blob} blob @param {AbortSignal} signal */
export function recordingPlayer(blob, signal) {
  const src = URL.createObjectURL(blob);
  signal.addEventListener('abort', () => URL.revokeObjectURL(src));
  return h('audio', { controls: true, src, 'aria-label': 'Kaydınız' });
}
