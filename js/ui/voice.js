// Konuşma adımı: mikrofon açılır, söylenen kaydedilip yazıya dökülür, kullanıcı yanlış anlaşılan sözcükleri düzeltir.
import { TEXT_MAX } from '../core/bridge.js';
import { analysePauses } from '../core/pauses.js';
import { closeMicrophone, openMicrophone, startRecording } from '../io/recorder.js';
import { transcribe } from '../io/transcribe.js';
import { countdown } from './clock.js';
import { h, whileBusy } from './dom.js';
import { paperView } from './parts.js';
import { recordingPlayer } from './player.js';
import { half, sessionHead } from './session.js';

const REFUSED = {
  NotAllowedError: 'Mikrofon izni kapalı. Pencerenin üstündeki kilit simgesinden site izinlerini açıp mikrofona izin verin.',
  NotFoundError: 'Bağlı mikrofon bulunamadı. Mikrofonu ya da kulaklığı takıp yeniden deneyin.',
};
const IN_USE = 'Mikrofonu başka bir program kullanıyor olabilir. O programı kapatıp yeniden deneyin.';
const LEAST = 1 / 4; // ayrılan sürenin bundan azı yanlışlıkla bitirilmiş olabilir

/** İlk kayıttan önce söylenir. */
export const VOICE_GOES = 'Ses, yazıya dökülmek için tarayıcınızın şirketine gider: Edge\'de Microsoft, Chrome\'da Google. Kayıt yalnızca bu bilgisayarda kalır.';

/**
 * @typedef {{place: string, ask: any[], seconds: number, prepare?: number, name: string, hints?: any[], mayType?: boolean}} Turn
 *   `ask` İngilizce yarıda, `hints` saatin altında durur; `name` kaydın saklandığı ad; `mayType`: mikrofon açılamazsa yazmak da önerilir
 * @typedef {{text: string, metrics: {talkMs: number, longPauses: number, longestMs: number}|null, heard: boolean, ms: number, typed?: true}} Spoken
 *   `metrics` seste ölçülen, `ms` saatle tutulan konuşma süresi
 * @typedef {Spoken & {cut?: true}} Recorded `cut`: konuşurken mikrofon kesildi
 */

/** Kaydedilmemiş, kullanıcının yazacağı cevap. @type {Spoken} */
export const TYPED = { text: '', metrics: null, heard: false, ms: 0, typed: true };

/** Ekrandan çıkılınca mikrofon kapanır, bekleyen adım sonuç vermez. @param {HTMLElement} el @param {any} ctx @param {AbortSignal} signal */
export function voiceSteps(el, ctx, signal) {
  let release = () => {}; // açık mikrofonu ve ses tanımayı kapatır
  signal.addEventListener('abort', () => release());

  /** Kayıt olmadıysa ya da yarım kaldıysa: ne olduğu ve ne yapılabileceği. */
  const halt = ({ place }, title, text, ...buttons) => el.replaceChildren(sessionHead(ctx, place), h('div', { class: 'page' },
    h('h1', null, title), h('p', { class: 'lead' }, text), h('div', { class: 'pair' }, buttons)));
  const later = () => h('button', { class: 'plain', onclick: ctx.leave }, 'Sonra yap');
  const typing = ({ mayType }, choose) => mayType && h('button', { class: 'outline', onclick: () => choose(TYPED) }, 'Söylediğimi yazacağım');

  /** Bir kez kaydeder. @param {Turn} turn @param {boolean} again soru daha önce görüldüyse hazırlık süresi verilmez @returns {Promise<Recorded>} */
  const recordOnce = (turn, again) => new Promise((resolve) => {
    const open = (retry) => whileBusy(el, async () => {
      try {
        const stream = await openMicrophone();
        release = () => closeMicrophone(stream);
        if (signal.aborted) return release();
        if (turn.prepare && !retry) prepare(stream);
        else record(stream);
      } catch (error) {
        refuse(error, retry);
      }
    });

    function refuse({ name }, retry) {
      release();
      halt(turn, 'Mikrofon açılamadı', REFUSED[name] ?? IN_USE,
        h('button', { class: 'solid', onclick: () => open(retry) }, 'Yeniden dene'),
        typing(turn, resolve),
        later());
    }

    /** Soru ve işleyen saat. @returns {(why?: 'cut') => void} saati dolmadan bitirir */
    function timed({ seconds, status, action, onEnd }) {
      const line = h('p', { class: 'lead', role: 'status' }, status);
      const clock = countdown(ctx, { left: seconds * 1000, signal, onTick: (left) => { if (left <= 0) end(); } });
      let ended = false; // süre dolarken "Bitirdim"e de basılmış, mikrofon da kopmuş olabilir
      const end = (why) => {
        if (ended) return;
        ended = true;
        clock.end();
        onEnd(line, why);
      };
      clock.el.className = 'huge';
      el.replaceChildren(h('div', { class: 'study speaking' },
        sessionHead(ctx, turn.place),
        half('en', turn.ask),
        half('tr', line, clock.el, turn.hints, h('button', { class: 'solid', onclick: () => end() }, action))));
      clock.start();
      return end;
    }

    const prepare = (stream) => timed({
      seconds: turn.prepare, status: 'Hazırlanın', action: 'Konuşmaya başla',
      onEnd: () => {
        try {
          record(stream);
        } catch (error) { // mikrofon hazırlanırken çekilmiş
          refuse(error, true);
        }
      },
    });

    function record(stream) {
      const [track] = stream.getAudioTracks();
      const recording = startRecording(stream);
      const listening = transcribe(track);
      const from = ctx.now();
      release = () => { listening.stop(); closeMicrophone(stream); };
      const end = timed({ seconds: turn.seconds, status: 'Kayıt sürüyor', action: 'Bitirdim', onEnd: async (line, why) => {
        const ms = ctx.now() - from;
        let spoken;
        await whileBusy(el, async () => {
          line.textContent = why ? 'Mikrofon kesildi, söyledikleriniz yazıya dökülüyor' : 'Yazıya dökülüyor';
          const [{ blob, db, frameMs }, text] = await Promise.all([recording.stop(), listening.stop()]);
          closeMicrophone(stream);
          release = () => {};
          await ctx.store.putBlob(turn.name, blob).catch(() => {}); // yer kalmadıysa metin yine de alınır
          spoken = { text: text.slice(0, TEXT_MAX), metrics: db && analysePauses(db, frameMs), heard: text !== '', ms, ...(why && { cut: true }) };
        });
        resolve(spoken); // ekran serbest kaldıktan sonra: sıradaki iş hemen kayda başlayabilir
      } });
      track.addEventListener('ended', () => end('cut')); // aygıt çekildi; kaydı kendimiz bitirince bu olay gelmez
    }
    open(again);
  });

  /** Kaydeder; mikrofon kesildiyse ya da kayıt `guard`a takıldıysa kullanıcıya sorar. @param {Turn} turn @param {{again?: boolean, guard?: boolean}} options @returns {Promise<Spoken>} */
  async function recordTurn(turn, { again = false, guard = false }) {
    for (;; again = true) {
      const { cut, ...spoken } = await recordOnce(turn, again);
      const silent = !spoken.heard && !spoken.metrics?.talkMs;
      const brief = spoken.ms < turn.seconds * 1000 * LEAST;
      if (spoken.typed || !(cut || (guard && (silent || brief)))) return spoken;
      const chosen = await new Promise((resolve) => {
        const retry = (name) => h('button', { class: 'solid', onclick: () => resolve(null) }, name);
        const goOn = () => h('button', { class: 'outline', onclick: () => resolve(spoken) }, 'Böyle devam et');
        if (cut) {
          halt(turn, 'Mikrofon kesildi', `Kulaklık çıkmış ya da mikrofon kapanmış olabilir.${silent ? '' : ' Buraya kadar söyledikleriniz kaydedildi.'}`,
            retry('Yeniden kaydet'), silent ? typing(turn, resolve) : goOn(), later());
        } else if (silent) halt(turn, 'Ses duyulmadı', 'Mikrofonun açık ve doğru mikrofonun seçili olduğuna bakın.', retry('Yeniden kaydet'), typing(turn, resolve), later());
        else {
          halt(turn, 'Çok kısa sürdü', `Ayrılan ${(turn.seconds / 60).toLocaleString('tr')} dakikanın ${Math.max(1, Math.round(spoken.ms / 1000))} saniyesini kullandınız. Yanlışlıkla bitirdiyseniz yeniden anlatın.`,
            retry('Yeniden anlat'), goOn());
        }
      });
      if (chosen) return chosen;
    }
  }

  /** Kullanıcı konuşup bitirince söylediğini verir. @param {Turn} turn @param {boolean} [again] soru daha önce görüldü */
  const take = (turn, again) => recordTurn(turn, { again });
  /** Bir konuyu anlattırır. Ses duyulmadıysa ya da kayıt hemen bitirildiyse yeniden anlatılabilir. @param {Turn} turn */
  const tell = (turn) => recordTurn(turn, { guard: true });

  /**
   * Yazıya dökülen metin düzeltilir; mikrofonsuz cevapta doğrudan yazılır.
   * @param {Turn} turn @param {Spoken} spoken @param {string} action ilerleten düğmenin adı @param {(spoken: Spoken) => void} [onChange] yarım kalan düzeltmeyi saklamak için
   * @returns {Promise<Spoken>} düzeltilmiş hâli; yeniden kaydedildiyse ölçüleri de yenidir
   */
  async function check(turn, spoken, action, onChange = () => {}) {
    const change = (more) => {
      spoken = { ...spoken, ...more };
      onChange(spoken);
    };
    for (;;) {
      const blob = spoken.typed ? null : await ctx.store.getBlob(turn.name);
      if (signal.aborted) return new Promise(() => {});
      const accepted = await new Promise((resolve) => {
        const { text, typed, heard } = spoken;
        const words = h('textarea', { lang: 'en', spellcheck: 'false', autocomplete: 'off', maxlength: TEXT_MAX, oninput: () => change({ text: words.value }) }, text);
        const hint = typed ? 'Cevabı önce yüksek sesle söyleyin, sonra söylediğiniz gibi yazın.'
          : heard ? 'Yanlış anlaşılan sözcükleri düzeltin. Kendi hatalarınızı düzeltmeyin, onlar da değerlendirilir.'
            : 'Yazıya dökülemedi. Kaydı dinleyip yazabilirsiniz.';
        el.replaceChildren(paperView(ctx, {
          head: [turn.place], ask: turn.ask,
          body: [
            h('p', { class: 'hint' }, hint),
            blob && recordingPlayer(blob, signal),
            h('label', null, 'Söyledikleriniz', words),
            !typed && !heard && h('button', { class: 'outline', onclick: () => resolve(false) }, 'Yeniden kaydet'),
          ],
          action, onNext: () => resolve(true),
        }));
        if (!text) words.focus();
      });
      if (accepted) return { ...spoken, text: spoken.text.trim() };
      change(await take(turn, true));
    }
  }

  return { take, tell, check };
}
