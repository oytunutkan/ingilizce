// Yapay zekâ sohbeti. Sohbet dış araçta sesli yapılır, gelen rapor görevi bitirir; rapor gelmezse üç cümlelik özet yeter.
// Kısa sürümü yapay zekâsızdır: burada kaydedilen üç dakikalık anlatım.
import { chatPrompt } from '../core/bridge.js';
import { dayOf } from '../core/dates.js';
import { minutesOf } from '../core/effort.js';
import { commonMistakes } from '../core/mistakes.js';
import { countSentences } from '../core/schedule.js';
import { reportWords } from './addword.js';
import { h, section, typedIn, whileBusy } from './dom.js';
import { mistakeList } from './parts.js';
import { forgetCode, pasteBox, TOOLS } from './paste.js';
import { recordingPlayer } from './player.js';
import { half, minuteText, openSession, sessionHead } from './session.js';
import { speakingLevel, topicPicker } from './topic.js';
import { voiceSteps } from './voice.js';

const STATE = 'chat';
const RECORDING = 'chat-short';
const TALK_MINUTES = 20;
const GUESS_MAX = 60; // unutulan sohbet saatlerce sayılmasın
const MINUTES_MAX = 240;
const BRING_BACK = 2; // istemde doğrusu kullandırılan hata sayısı
const SENTENCES = 3;
const SUMMARY_MAX = 5000;
const SHORT = { seconds: 180, prepare: 60 };

/** Sesli konuşmanın açıldığı yer, araçların kendi yardım sayfalarından (Aralık 2026). Gemini'nin sitesinde sesli konuşma yoktur. */
const VOICE = { Claude: 'Sağ alttaki ses dalgası simgesi.', ChatGPT: 'Mesaj kutusunun sağındaki ses simgesi.', Gemini: 'Uygulamada en alttaki Live.' };
const toolsOn = (device) => TOOLS.map((tool) => (tool.name === 'Gemini' && device === 'pc'
  ? { ...tool, href: null, note: 'Yalnızca telefondaki uygulamasında konuşur.' } : { ...tool, note: VOICE[tool.name] }));

/**
 * Cihazda duran yarım sohbet. `lost`: rapor alınamadı, yerine özet yazılıyor.
 * @typedef {{topic: import('../core/topics.js').Topic, copiedAt?: number, minutes?: number, summary?: string, lost?: boolean,
 *   report?: {turns: number|null, errors: import('../core/mistakes.js').Mistake[], words: {w: string, tr: string, ex: string}[], partial: boolean}}} State
 */

/** @param {HTMLElement} el @param {any} ctx @param {{occ: string|null, size?: string, signal: AbortSignal}} options */
export async function render(el, ctx, { occ, size, signal }) {
  const session = await openSession(ctx, { task: 'chat', occ, signal });
  const steps = voiceSteps(el, ctx, signal);
  /** @type {State|null} */
  let state = (await ctx.store.meta(STATE)) ?? null;
  const keep = (next) => ctx.keep(STATE, state = next);
  const shortOpen = () => ctx.device === 'pc' && session.canEndShort();

  function show(...body) {
    if (signal.aborted) return;
    el.replaceChildren(...body);
    scrollTo(0, 0);
  }

  async function choose() {
    const picker = await topicPicker(ctx, {
      kinds: ['talk', 'role'],
      onPick: async (topic) => {
        await keep({ topic });
        await talk();
      },
      body: h('p', { class: 'lead' }, `Bir yapay zekâ aracıyla yaklaşık ${TALK_MINUTES} dakika sesli konuşacaksınız.`),
      actions: shortOpen() && h('button', { class: 'outline', onclick: chooseShort }, 'Kısa sürüm (3 dakika anlatım)'),
    });
    show(sessionHead(ctx, 'Yapay zekâ sohbeti'), picker);
  }

  async function chooseShort() {
    const picker = await topicPicker(ctx, {
      kinds: ['talk'], onPick: (topic) => tell(topic),
      body: [h('p', { class: 'lead' }, 'Bir dakika hazırlanır, sonra üç dakika anlatırsınız.'),
        h('p', null, 'Ses, yazıya dökülmek için tarayıcınızın şirketine gider: Edge\'de Microsoft, Chrome\'da Google. Kayıt yalnızca bu bilgisayarda kalır.')],
      actions: h('button', { class: 'plain', onclick: choose }, 'Sohbet yapacağım'),
    });
    show(sessionHead(ctx, '3 dakika anlatım'), picker);
  }

  /** Konu solda, yapılacak iş sağda. */
  const beside = (...work) => {
    const { kind, en, points } = state.topic;
    show(h('div', { class: 'study official' }, sessionHead(ctx, 'Yapay zekâ sohbeti'),
      half('en', kind === 'role' && h('p', { class: 'tag' }, 'Role play'), h('h1', null, en),
        points.length > 0 && h('ul', { class: 'points' }, points.map((point) => h('li', null, point)))),
      h('div', { class: 'page' }, work)));
  };

  async function talk() {
    const { topic } = state;
    const guess = () => (state.copiedAt ? Math.min(GUESS_MAX, Math.max(1, Math.round((ctx.now() - state.copiedAt) / 60_000))) : undefined);
    const end = async (more) => {
      await keep({ ...state, minutes: guess(), ...more });
      ask();
    };
    const mistakes = commonMistakes(ctx.events, dayOf(ctx.now())).slice(0, BRING_BACK).map((x) => x.last);
    beside(await pasteBox(ctx, {
      task: 'chat',
      prompt: (code) => chatPrompt({ code, topic, level: speakingLevel(ctx), minutes: TALK_MINUTES, mistakes }),
      hint: `İstemi gönderin, sonra aynı sohbette sesli konuşmayı açın. Yaklaşık ${TALK_MINUTES} dakika konuşun.`,
      tools: toolsOn(ctx.device),
      askHint: 'Bitince sesli konuşmayı kapatıp RAPOR yazın, gelen cevabın tamamını yapıştırın.',
      giveUp: { label: 'Rapor alamadım', run: () => end({ lost: true }) },
      onCopy: () => keep({ ...state, copiedAt: ctx.now() }),
      onReport: ({ turns, errors, words }, partial) => end({ report: { turns, errors, words, partial } }),
    }), h('button', { class: 'plain', onclick: choose }, 'Başka konu seç'));
  }

  /** Rapor geldi ya da gelmeyecek: sohbet sesli miydi, ne kadar sürdü? */
  function ask() {
    const { lost, minutes, summary } = state;
    const problem = h('p', { role: 'alert', class: 'problem' });
    const text = lost && h('textarea', { lang: 'en', rows: 5, maxlength: SUMMARY_MAX, required: true, oninput: () => keep({ ...state, summary: text.value }) }, summary);
    const how = (value, name) => h('label', null, h('input', { type: 'radio', name: 'how', value, required: true }), name);
    const save = async () => {
      if (lost && countSentences(text.value) < SENTENCES) {
        problem.textContent = 'En az üç cümle yazın.';
        return;
      }
      const typed = typedIn(form);
      await finish({ voice: typed.how === 'voice', minutes: Number(typed.minutes) });
    };
    const form = h('form', { onsubmit: (event) => { event.preventDefault(); whileBusy(el, save); } },
      lost && h('label', null, 'Sohbetin özeti', h('p', null, 'Ne konuştuğunuzu en az üç İngilizce cümleyle yazın, görev yine tamamlanır.'), text),
      h('fieldset', { class: 'picks', 'aria-label': 'Nasıl konuştunuz?' }, how('voice', 'Sesli konuştum'), how('text', 'Yazıştım')),
      h('label', null, 'Kaç dakika sürdü?', h('input', { name: 'minutes', type: 'number', inputmode: 'numeric', min: 1, max: MINUTES_MAX, required: true, value: minutes })),
      problem,
      h('div', { class: 'pair' }, h('button', { class: 'solid' }, 'Kaydet'),
        lost && h('button', { type: 'button', class: 'plain', onclick: async () => { await keep({ ...state, lost: false }); await talk(); } }, 'Raporu yapıştıracağım')));
    beside(h('h1', null, 'Sohbet nasıl geçti?'), form);
  }

  async function finish({ voice, minutes }) {
    const { topic, report, lost, summary } = state;
    const { goal } = session;
    await ctx.record('chat', { topic: topic.id, minutes, turns: report?.turns ?? null, mode: voice ? 'voice' : 'text', summary: lost ? summary.trim() : null });
    if (report?.errors.length) await ctx.record('mistakes', { from: 'chat', items: report.errors });
    const missed = goal !== null && goal.split('@')[1] < dayOf(ctx.now());
    if (voice) await session.finish('full', minutes, minutes);
    else {
      await ctx.record('task', { task: 'chat', occ: null, kind: 'extra', minutes, voice: 0 });
      if (missed) await ctx.record('unlock', { occ: goal });
    }
    if (lost) await forgetCode(ctx, 'chat');
    await keep(null);

    const { errors = [], words = [], partial } = report ?? {};
    over({
      title: voice ? 'Done.' : 'Saved.', text: `${minuteText(minutes)} of conversation.`,
      notes: [
        !voice && [goal && 'Görev sesli sohbetle tamamlanır.', missed ? 'Yazıştığınız için kilit bugünlük açıldı.' : 'Yazışmanız fazladan çalışma sayıldı.'].filter(Boolean).join(' '),
        partial && 'Rapor yarım gelmiş, okunabilen satırları alındı.',
        errors.length > 0 ? 'Hatalarınız sonraki günlerde "Bunu İngilizce söyle" alıştırmasında sorulacak.' : report && 'Raporda hata yok.',
      ],
      more: [errors.length > 0 && section('Hatalarınız', mistakeList(errors)), words.length > 0 && section('Kelimeler', reportWords(ctx, words))],
    });
  }

  const over = ({ title, text, notes, more }) => show(h('div', { class: `study over ${more.some(Boolean) ? 'result' : ''}` },
    half('en', h('h1', { class: 'huge' }, title), h('p', { class: 'lead' }, text)),
    half('tr', notes.filter(Boolean).map((note) => h('p', { class: 'lead' }, note)), h('button', { class: 'solid', onclick: () => ctx.go('bugun') }, 'Bugün')),
    more.some(Boolean) && h('div', { class: 'sections' }, more)));

  /** Kısa sürüm. */
  async function tell(topic, again = false, from = ctx.now()) {
    const { text, heard, metrics, ms } = await steps.take({ place: '3 dakika anlatım', ask: [topic.en, ...topic.points].map((line) => h('p', null, line)), name: RECORDING, ...SHORT }, again);
    if (!heard && !metrics?.talkMs) {
      return show(sessionHead(ctx, '3 dakika anlatım'), h('div', { class: 'page' }, h('h1', null, 'Ses duyulmadı'),
        h('p', { class: 'lead' }, 'Mikrofonun açık ve doğru mikrofonun seçili olduğuna bakın.'),
        h('div', { class: 'pair' }, h('button', { class: 'solid', onclick: () => tell(topic, true, from) }, 'Yeniden kaydet'), h('button', { class: 'plain', onclick: ctx.leave }, 'Sonra yap'))));
    }
    await whileBusy(el, async () => {
      const minutes = minutesOf(ctx.now() - from);
      await ctx.record('chat', { topic: topic.id, minutes, turns: null, mode: 'voice', summary: text || null });
      await session.finish('short', minutes, minutesOf(ms));
      const recording = await ctx.store.getBlob(RECORDING);
      over({
        title: 'Done.', text: `${minuteText(minutesOf(ms))} of talking.`,
        notes: ['Kendinizi bir kez dinleyin. Söyleyemediğiniz bir şey olduysa Türkçesini Yakala\'ya yazın, İngilizcesi alıştırma olur.'],
        more: [recording && section('Kaydınız', recordingPlayer(recording, signal))],
      });
    });
  }

  if (size === 'kisa' && shortOpen()) await chooseShort();
  else if (!state) await choose();
  else if (state.report || state.lost) ask();
  else await talk();
}
