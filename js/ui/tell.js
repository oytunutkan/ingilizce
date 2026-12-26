// Görevin kısa sürümü: yapay zekâsız, tek başına kaydedilen anlatım. Sohbet ve 4/3/2 paylaşır.
import { minutesOf } from '../core/effort.js';
import { h, section, whileBusy } from './dom.js';
import { recordingPlayer } from './player.js';
import { finishView, minuteText, screenOf, sessionHead } from './session.js';
import { topicLines, topicPicker } from './topic.js';
import { VOICE_GOES, voiceSteps } from './voice.js';

const PREPARE = 60;

/**
 * Konu seçtirir, bir dakika hazırlatır, anlatımı kaydeder ve görevi kısa sürümüyle bitirir.
 * @param {HTMLElement} el @param {any} ctx
 * @param {{session: import('./session.js').Session, signal: AbortSignal, seconds: number, name: string, back: {label: string, run: () => void},
 *   record: (topic: import('../core/topics.js').Topic, spoken: import('./voice.js').Spoken, minutes: number) => Promise<any>}} options
 *   `name` kaydın saklandığı ad, `back` tam sürüme dönüş, `record` anlatımın kendi olayını yazar, `minutes` hazırlıkla birlikte geçen süre
 */
export async function shortTalk(el, ctx, { session, signal, seconds, name, back, record }) {
  const show = screenOf(el, signal);
  const place = `${seconds / 60} dakika anlatım`;

  async function tell(topic) {
    session.tap();
    const spoken = await voiceSteps(el, ctx, signal).tell({ place, ask: topicLines(topic), seconds, prepare: PREPARE, name });
    session.tap({ spoken: spoken.ms, max: (PREPARE + seconds + 60) * 1000 }); // mikrofon beklenen saatler çalışma sayılmaz
    await whileBusy(el, async () => {
      await record(topic, spoken, session.minutes);
      await session.finish('short');
      const recording = await ctx.store.getBlob(name);
      show(finishView(ctx, {
        text: `${minuteText(minutesOf(spoken.ms))} of talking.`,
        notes: ['Kendinizi bir kez dinleyin. Söyleyemediğiniz bir şey olduysa Türkçesini Yakala\'ya yazın, İngilizcesi alıştırma olur.'],
        more: [recording && section('Kaydınız', recordingPlayer(recording, signal))],
      }));
    });
  }

  const picker = await topicPicker(ctx, {
    kinds: ['talk'], onPick: tell,
    body: [h('p', { class: 'lead' }, `Bir dakika hazırlanır, sonra ${seconds / 60} dakika anlatırsınız.`), h('p', null, VOICE_GOES)],
    actions: h('button', { class: 'plain', onclick: back.run }, back.label),
  });
  show(sessionHead(ctx, place), picker);
}
