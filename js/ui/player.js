// Ses çalarlar: sınavdaki gibi sayılı dinleme, serbest dinleme ve kullanıcının kendi kaydı.
import { h } from './dom.js';

const TIMES = ['Bir kez', 'İki kez', 'Üç kez'];
const FAILED = 'Ses açılamadı. İnternete bağlıyken yeniden deneyin.';
const BACK_S = 5;
const SLOW = 0.8;

/** Son başlatılan ses; yenisi başlayınca durur, iki ses üst üste binmez. @type {HTMLAudioElement|null} */
let latest = null;
export const stopSound = () => latest?.pause();

/** Sesin ortak yanları. Çalarken ekran kendiliğinden kapanmaz. @param {{src: string, onEnd?: () => void, onTick?: () => void, signal: AbortSignal}} options */
function openSound({ src, onEnd = () => {}, onTick = () => {}, signal }) {
  const audio = new Audio(src);
  const heard = h('div', { class: 'heard' });
  let awake;
  audio.addEventListener('play', () => { awake = navigator.wakeLock?.request('screen').catch(() => null); });
  audio.addEventListener('pause', async () => (await awake)?.release());
  audio.addEventListener('timeupdate', () => {
    heard.style.setProperty('--at', audio.currentTime / audio.duration);
    onTick();
  });
  audio.addEventListener('ended', onEnd);
  audio.addEventListener('error', () => audio.pause()); // yarıda kesilen ses de durdurulmazsa çalıyor sayılır
  signal.addEventListener('abort', () => audio.pause());

  /** @returns {Promise<'on'|'cut'|'failed'>} 'cut': açılırken durduruldu */
  async function start() {
    if (latest !== audio) stopSound();
    latest = audio;
    if (audio.error) {
      const at = audio.currentTime;
      audio.load();
      audio.currentTime = at;
    }
    try {
      await audio.play();
      return 'on';
    } catch (error) {
      return error.name === 'AbortError' ? 'cut' : 'failed';
    }
  }
  return { audio, heard, start };
}

function turnsText(turns, plays) {
  if (plays >= turns) return `${TIMES[turns - 1]} dinlediniz.`;
  if (plays) return `${TIMES[turns - plays - 1]} daha dinleyebilirsiniz.`;
  return `${turns > 1 ? `En çok ${TIMES[turns - 1].toLocaleLowerCase('tr')}` : TIMES[0]} dinleyebilirsiniz.`;
}

/**
 * Sayılı dinleme; ses isteyerek durdurulamaz. Araya bir şey girerse kaldığı yerden sürer.
 * @param {{src: string, turns?: number, plays?: number, onPlay?: (plays: number) => void, onEnd?: () => void, onTick?: () => void, signal: AbortSignal}} options `turns` en çok kaç kez çalacağı, `plays` daha önce kaç kez başladığı
 * @returns {HTMLElement[]}
 */
export function player({ src, turns = 2, plays = 0, onPlay = () => {}, onEnd, onTick, signal }) {
  const { audio, heard, start } = openSound({ src, onEnd, onTick, signal });
  const status = h('p', { role: 'status', lang: 'tr' });
  const button = h('button', { type: 'button', class: 'solid', lang: 'tr', onclick: play }, 'Dinle');
  let state = 'ready';

  /** @param {'ready'|'opening'|'on'|'halfway'} next @param {string|false} [problem] */
  function turnTo(next, problem) {
    state = next;
    button.textContent = state === 'halfway' ? 'Sürdür' : 'Dinle';
    button.disabled = ['opening', 'on'].includes(state) || (state === 'ready' && plays >= turns);
    status.textContent = problem || { ready: turnsText(turns, plays), opening: 'Ses açılıyor', on: 'Çalıyor', halfway: 'Durdu, kaldığı yerden sürer.' }[state];
  }

  async function play() {
    const before = state;
    turnTo('opening');
    const result = await start();
    if (result !== 'on') return turnTo(before, result === 'failed' && FAILED);
    if (before === 'ready') onPlay(plays += 1);
    turnTo('on');
  }

  audio.addEventListener('ended', () => turnTo('ready'));
  audio.addEventListener('pause', () => { if (state === 'on' && !audio.ended) turnTo('halfway'); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') audio.pause(); }, { signal });
  turnTo('ready');
  return [button, status, heard];
}

/** Serbest dinleme: durdurulur, geri alınır, yavaşlatılır. @param {{src: string, brief?: boolean, onEnd?: () => void, onTick?: () => void, signal: AbortSignal}} options `brief`: tek cümle, geri almak gerekmez @returns {HTMLElement[]} */
export function freePlayer({ brief = false, ...options }) {
  const { audio, heard, start } = openSound(options);
  const status = h('p', { role: 'status', lang: 'tr' });
  const button = (look, name, onclick) => h('button', { type: 'button', class: look, onclick }, name);
  const main = button('solid', 'Dinle', () => (audio.paused ? play() : audio.pause()));
  const back = !brief && button('outline', '5 saniye geri', () => { audio.currentTime = Math.max(0, audio.currentTime - BACK_S); });
  const slow = button('outline', 'Yavaş', () => {
    audio.defaultPlaybackRate = audio.playbackRate = audio.playbackRate === 1 ? SLOW : 1; // yeniden açılan sesin hızı ilkinden gelir
    slow.setAttribute('aria-pressed', String(audio.playbackRate === SLOW));
  });
  slow.setAttribute('aria-pressed', 'false');

  async function play() {
    status.textContent = '';
    if (await start() === 'failed') status.textContent = FAILED;
  }
  for (const event of ['play', 'pause', 'seeked', 'ended']) {
    audio.addEventListener(event, () => { main.textContent = !audio.paused ? 'Durdur' : audio.currentTime > 0 && !audio.ended ? 'Sürdür' : 'Dinle'; });
  }
  return [h('div', { class: 'deck', lang: 'tr' }, main, back, slow), status, heard];
}

/** Kullanıcının kendi kaydı, tarayıcının çalarıyla. @param {Blob} blob @param {AbortSignal} signal */
export function recordingPlayer(blob, signal) {
  const src = URL.createObjectURL(blob);
  signal.addEventListener('abort', () => URL.revokeObjectURL(src));
  return h('audio', { controls: true, src, 'aria-label': 'Kaydınız' });
}
