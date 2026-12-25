// Kelime sınavı: bir kelime, dört Türkçe karşılık ve "Bilmiyorum". Kartların nereden başlayacağını belirler.
import { dayOf } from '../core/dates.js';
import { cardStart, MINUTES, openTest, scoreVocab } from '../core/level.js';
import { countdown, whileVisible } from './clock.js';
import { h, onKeys, whileBusy } from './dom.js';
import { fit, half, sessionHead } from './session.js';

const SEEN_MS = 180; // seçilen şık bu kadar görünür; aceleyle yapılan ikinci dokunuş sonraki kelimeye gitmez
const STATE = 'vocab-test'; // cihazda duran {set, answers, left}
const BEGIN = {
  N1: 'en sık kullanılan ikinci 1.000 kelimeyle', // ilk 1.000'in kartları yazılmadı
  N2: 'en sık kullanılan ikinci 1.000 kelimeyle',
  N3: 'ilk 2.000 kelimeden sonra gelenlerle',
  A: 'akademik kelimelerle',
};

/** Yarım kalmış sınav; yoksa null. @param {any} ctx @returns {Promise<{answered: number, left: number}|null>} `left` milisaniye */
export async function unfinishedVocab(ctx) {
  const kept = await ctx.store.meta(STATE);
  return kept ? { answered: kept.answers.length, left: kept.left } : null;
}

/** @param {HTMLElement} el @param {any} ctx @param {{result?: boolean, signal: AbortSignal}} options `result` sırada sınav olsa da son sonucu açar */
export async function render(el, ctx, { result, signal }) {
  const test = openTest(ctx.events, dayOf(ctx.now()));
  if (result || !test?.left.includes('vocab')) return showResult(el, ctx);

  const { set } = test;
  const [items, kept] = await Promise.all([ctx.content.loadJson(`level/vocab-${set}.json`), ctx.store.meta(STATE)]);
  if (signal.aborted) return;
  const { answers, left } = kept?.set === set ? kept : { answers: [], left: MINUTES.vocab[set] * 60_000 };
  const clock = countdown(ctx, { left, signal, onTick: (rest) => { if (rest <= 0) finish(); } });
  const save = () => ctx.keep(STATE, { set, answers, left: Math.max(0, clock.left) });
  let over;
  let keys = {};
  onKeys(signal, (key) => keys[key]);

  const answer = (result, pressed) => whileBusy(el, async () => {
    pressed.setAttribute('aria-pressed', 'true');
    answers.push({ band: items[answers.length].band, result });
    await Promise.all([save(), new Promise((resolve) => { setTimeout(resolve, SEEN_MS); })]);
    if (over) return;
    if (answers.length === items.length) await finish();
    else draw();
  });

  function draw() {
    const item = items[answers.length];
    const option = (text, result) => {
      const button = h('button', { onclick: () => answer(result, button) }, text);
      return button;
    };
    const options = item.options.map((text, i) => option(text, i === item.answer ? 'right' : 'wrong'));
    const unknown = option('Bilmiyorum', 'unknown');
    keys = Object.fromEntries([...options, unknown].map((button, i) => [i + 1, () => button.click()]));
    el.replaceChildren(h('div', { class: 'study' },
      sessionHead(ctx, `Soru ${answers.length + 1} / ${items.length}`, clock.el),
      half('en', h('h1', { class: 'word', style: fit(item.w) }, item.w)),
      half('tr', h('div', { class: 'options' }, options)),
      h('footer', { class: 'acts' }, unknown)));
  }

  async function finish() {
    if (over) return;
    over = true;
    keys = {};
    clock.end();
    const skipped = items.slice(answers.length).map(({ band }) => ({ band, result: 'unknown' }));
    const { bands, estimate, level } = scoreVocab([...answers, ...skipped]);
    await ctx.record('level', { set, part: 'vocab', level, detail: { bands, estimate, ...cardStart(bands) } });
    await ctx.keep(STATE, null);
    await showResult(el, ctx);
  }

  if (answers.length >= items.length) return finish(); // son cevaptan hemen sonra kapanmış
  draw();
  whileVisible(clock, { signal, save });
}

/** Çalışma düzeni ilk sınavla başlar. */
async function showResult(el, ctx) {
  if (!ctx.log.start) await ctx.record('start', { day: dayOf(ctx.now()) });
  const { set, level, detail } = ctx.events.findLast((e) => e.type === 'level' && e.data.part === 'vocab').data;
  const words = Math.round(detail.estimate / 50) * 50;
  el.replaceChildren(h('div', { class: 'study over' },
    half('en',
      h('h1', { class: 'huge' }, `About ${words.toLocaleString('en-US')} words.`),
      h('p', { class: 'lead' }, `Your vocabulary is around ${level}.`)),
    half('tr',
      h('p', { class: 'lead' }, `Yaklaşık ${words.toLocaleString('tr-TR')} kelime biliyorsunuz. Bu bir tahmindir, resmî belge yerine geçmez.`),
      set === 'full' && h('p', null, `Kartlar ${BEGIN[detail.start]} başlar.${detail.mixNawl && detail.start !== 'A' ? ' Yarısı akademik kelimelerdir.' : ''}`),
      h('button', { class: 'solid', onclick: () => ctx.go('bugun') }, 'Bugün'))));
}
