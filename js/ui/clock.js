// Geri sayan saat; kelime sınavı ve sınav denemeleri paylaşır.
import { h } from './dom.js';

const SAVE_MS = 15_000;

/** "4:05"; süre aşıldıysa "+0:42". @param {number} ms kalan süre */
export function clockText(ms) {
  const left = Math.ceil(ms / 1000);
  const seconds = Math.abs(left);
  return `${left < 0 ? '+' : ''}${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * @param {any} ctx
 * @param {{left: number, since?: number|null, past?: boolean, signal: AbortSignal, onTick?: (left: number) => void}} options
 *   `since` saatin işlemeye başladığı an, duruyorsa null; `past` süre dolunca aşılan süreyi gösterir
 */
export function countdown(ctx, { left, since = null, past = false, signal, onTick = () => {} }) {
  const el = h('p', { role: 'timer' });
  let ticking;
  let ended = false;

  const clock = {
    el,
    /** Kalan süre; süre aşıldıysa eksi. */
    get left() { return since === null ? left : left - (ctx.now() - since); },
    get since() { return since; },
    get running() { return since !== null; },
    start() {
      if (ended || since !== null) return;
      since = ctx.now();
      ticking = setInterval(tick, 1000);
      tick();
    },
    stop() {
      left = clock.left;
      since = null;
      clearInterval(ticking);
      paint();
    },
    /** Durur ve bir daha işlemez. */
    end() {
      clock.stop();
      ended = true;
    },
  };

  const paint = () => { el.textContent = clockText(past ? clock.left : Math.max(0, clock.left)); };
  function tick() {
    paint();
    onTick(clock.left);
  }

  signal.addEventListener('abort', () => clearInterval(ticking));
  if (since !== null) ticking = setInterval(tick, 1000);
  paint();
  return clock;
}

/** Saat ekrandan çıkılana kadar işler, pencere arkadayken de. Her duruşta ve arada bir `save` çağrılır: iPhone, kapanan sayfanın başlattığı kaydı beklemez. @param {ReturnType<typeof countdown>} clock @param {{signal: AbortSignal, save: () => void}} options @returns {() => void} durdurur */
export function whileOpen(clock, { signal, save }) {
  const stop = () => {
    if (!clock.running) return;
    clock.stop();
    save();
  };
  if (signal.aborted) return stop; // ekran gelmeden çıkılmış; saklayıcı kalsaydı eski hâli yenisinin üstüne yazardı
  addEventListener('pagehide', stop, { signal }); // sayfa kapanırken kayıt ancak burada yetişir
  addEventListener('pageshow', clock.start, { signal });
  const saving = setInterval(() => { if (clock.running) save(); }, SAVE_MS);
  signal.addEventListener('abort', () => {
    clearInterval(saving);
    stop();
  });
  clock.start();
  return stop;
}

/** Saat yalnızca ekran açıkken işler. @param {ReturnType<typeof countdown>} clock @param {{signal: AbortSignal, save: () => void}} options */
export function whileVisible(clock, options) {
  const stop = whileOpen(clock, options);
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'visible' ? clock.start() : stop()), { signal: options.signal });
}
