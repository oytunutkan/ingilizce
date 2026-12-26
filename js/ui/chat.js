// Yapay zekâ sohbeti. Sohbet dış araçta sesli yapılır, gelen rapor görevi bitirir; rapor gelmezse üç cümlelik özet yeter.
// Kısa sürümü yapay zekâsızdır: burada kaydedilen üç dakikalık anlatım.
import { chatPrompt, TEXT_MAX } from '../core/bridge.js';
import { dayOf } from '../core/dates.js';
import { levelOf } from '../core/level.js';
import { commonMistakes } from '../core/mistakes.js';
import { countSentences } from '../core/schedule.js';
import { reportWords } from './addword.js';
import { h, section, typedIn, whileBusy } from './dom.js';
import { fewSentences, mistakeList } from './parts.js';
import { forgetCode, pasteBox, reportNotes, TOOLS } from './paste.js';
import { besideView, finishView, minuteText, openSession, screenOf, sessionHead } from './session.js';
import { shortTalk } from './tell.js';
import { topicPicker, topicText } from './topic.js';

const STATE = 'chat';
const RECORDING = 'chat-short';
const AROUND = 10; // istem, rapor ve hatalar için; görevin kalanı konuşmadır
const TALK_LEAST = 10;
const GUESS_MAX = 60; // unutulan sohbet saatlerce sayılmasın
const MINUTES_MAX = 240;
const BRING_BACK = 2; // istemde doğrusu kullandırılan hata sayısı
const SENTENCES = 3;
const SHORT_SECONDS = 180;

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
  const show = screenOf(el, signal);
  /** @type {State|null} */
  let state = (await ctx.store.meta(STATE)) ?? null;
  const keep = (next) => ctx.keep(STATE, state = next);
  const shortOpen = () => ctx.device === 'pc' && session.canEndShort();
  const shortVersion = () => shortOpen() && h('button', { class: 'outline', onclick: chooseShort }, 'Kısa sürüm (3 dakika anlatım)');
  const talkMinutes = Math.max(TALK_LEAST, ctx.amounts.minutes.chat - AROUND);

  async function choose() {
    const picker = await topicPicker(ctx, {
      kinds: ['talk', 'role'],
      onPick: async (topic) => {
        await keep({ topic });
        await talk();
      },
      body: h('p', { class: 'lead' }, `Bir yapay zekâ aracıyla yaklaşık ${talkMinutes} dakika sesli konuşacaksınız.`),
      actions: shortVersion(),
    });
    show(sessionHead(ctx, 'Yapay zekâ sohbeti'), picker);
  }

  const chooseShort = () => shortTalk(el, ctx, {
    session, signal, seconds: SHORT_SECONDS, name: RECORDING, back: { label: 'Sohbet yapacağım', run: () => goOn() },
    record: (topic, { text }, minutes) => ctx.record('chat', { topic: topic.id, minutes, turns: null, mode: 'voice', summary: text || null }),
  });

  /** Konu solda, yapılacak iş sağda. */
  const beside = (...work) => show(besideView(ctx, 'Yapay zekâ sohbeti', topicText(state.topic), ...work));

  async function talk() {
    const { topic } = state;
    const guess = () => (state.copiedAt ? Math.min(GUESS_MAX, Math.max(1, Math.round((ctx.now() - state.copiedAt) / 60_000))) : undefined);
    const end = async (more) => {
      await keep({ ...state, minutes: guess(), ...more });
      ask();
    };
    const mistakes = commonMistakes(ctx.events, dayOf(ctx.now())).slice(0, BRING_BACK).map((x) => x.last);
    beside(await pasteBox(el, ctx, {
      task: 'chat', direct: false,
      prompt: (code) => chatPrompt({ code, topic, level: levelOf(ctx.events, 'speaking'), minutes: talkMinutes, mistakes }),
      hint: `İstemi gönderin, sonra aynı sohbette sesli konuşmayı açın. Yaklaşık ${talkMinutes} dakika konuşun.`,
      tools: toolsOn(ctx.device),
      askHint: 'Bitince sesli konuşmayı kapatıp RAPOR yazın, gelen cevabın tamamını yapıştırın.',
      giveUp: { label: 'Rapor alamadım', run: () => end({ lost: true }) },
      onCopy: () => keep({ ...state, copiedAt: ctx.now() }),
      onReport: ({ turns, errors, words }, partial) => end({ report: { turns, errors, words, partial } }),
    }), h('div', { class: 'pair' }, shortVersion(), h('button', { class: 'plain', onclick: choose }, 'Başka konu seç')));
  }

  /** Rapor geldi ya da gelmeyecek: sohbet sesli miydi, ne kadar sürdü? */
  function ask() {
    const { lost, minutes, summary } = state;
    const problem = h('p', { role: 'alert', class: 'problem' });
    const text = lost && h('textarea', { lang: 'en', rows: 5, maxlength: TEXT_MAX, required: true, oninput: () => keep({ ...state, summary: text.value }) }, summary);
    const how = (value, name) => h('label', null, h('input', { type: 'radio', name: 'how', value, required: true }), name);
    const save = async () => {
      if (lost && countSentences(text.value) < SENTENCES) {
        problem.textContent = fewSentences('üç');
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
    const opened = !voice && await session.finishTyped(minutes, 0);
    if (voice) await session.finish('full', minutes, minutes);
    if (lost) await forgetCode(ctx, 'chat');
    await keep(null);

    const { errors = [], words = [] } = report ?? {};
    show(finishView(ctx, {
      title: voice ? 'Done.' : 'Saved.', text: `${minuteText(minutes)} of conversation.`,
      notes: [
        !voice && [goal && 'Görev sesli sohbetle tamamlanır.', opened ? 'Yazıştığınız için kilit bugünlük açıldı.' : 'Yazışmanız fazladan çalışma sayıldı.'].filter(Boolean).join(' '),
        ...reportNotes(report),
      ],
      more: [errors.length > 0 && section('Hatalarınız', mistakeList(errors)), words.length > 0 && section('Kelimeler', reportWords(ctx, words))],
    }));
  }

  /** Yarım kalan sohbet kaldığı yerden sürer. */
  async function goOn() {
    if (!state) await choose();
    else if (state.report || state.lost) ask();
    else await talk();
  }

  if (size === 'kisa' && shortOpen()) await chooseShort();
  else await goOn();
}
