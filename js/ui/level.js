// Seviye sınavı: bölümlerin listesi ve becerilerin seviyesi. Bölümler ayrı günlerde yapılabilir.
import { dayLabel, dayOf } from '../core/dates.js';
import { levelsFrom, MINUTES, nextTestDay, openTest, PARTS, resultsFor, LEVELS } from '../core/level.js';
import { block, h } from './dom.js';
import { APPROXIMATE, levelHead, meters, movedLine, SECTIONS, stateKey } from './parts.js';
import * as speaking from './speaking.js';
import * as texts from './texts.js';
import { render as renderVocab, unfinishedVocab } from './vocab.js';
import * as writing from './writing.js';

const PART_OF = Object.fromEntries(PARTS.map((part) => [SECTIONS[part].route, part]));
const TESTS = { reading: texts, listening: texts, writing, speaking };

const elsewhere = (ctx, part) => SECTIONS[part].pcOnly && ctx.device === 'phone';
const minutesLeft = (ms) => Math.max(1, Math.ceil(ms / 60_000));

/** @param {HTMLElement} el @param {any} ctx @param {{args: string[], signal: AbortSignal}} options `sinav/<bölüm>` sınavı ya da sonucu, `sinav/<bölüm>/<takım>` o takımın sonucunu açar */
export async function render(el, ctx, { args: [route, asked], signal }) {
  const part = PART_OF[route];
  if (part === 'vocab') return renderVocab(el, ctx, { result: Boolean(asked), signal });
  const test = openTest(ctx.events, dayOf(ctx.now()));
  if (part && !asked && test?.left.includes(part) && !elsewhere(ctx, part)) {
    return TESTS[part].render(el, ctx, { part, set: test.set, signal, onDone: () => showResult(el, ctx, { part, set: test.set, signal }) });
  }
  if (part && resultsFor(ctx.events, part).length) return showResult(el, ctx, { part, set: asked, signal });
  return showSections(el, ctx, signal);
}

async function showResult(el, ctx, { part, set, signal }) {
  const results = resultsFor(ctx.events, part);
  const result = results.find((r) => r.set === set) ?? results[0];
  const details = await TESTS[part].explained(ctx, result, { again: () => showResult(el, ctx, { part, set, signal }), el, signal });
  if (signal.aborted) return;
  const others = results.filter((r) => r !== result).map((r) => h('a', { class: 'plain', href: `#/sinav/${SECTIONS[part].route}/${r.set}` }, `${dayLabel(r.day)} sınavı: ${r.level}`));
  el.replaceChildren(h('div', { class: 'study over result' }, levelHead(ctx, result, others), details));
  scrollTo(0, 0);
}

async function showSections(el, ctx, signal) {
  async function draw() {
    const test = openTest(ctx.events, dayOf(ctx.now()));
    const left = await Promise.all((test?.left ?? []).map((part) => sectionBlock(ctx, part, test.set)));
    if (signal.aborted) return;
    const levels = levelsFrom(ctx.events);
    const known = PARTS.filter((part) => levels[part]);
    const next = nextTestDay(ctx.events);
    el.replaceChildren(h('div', { class: 'today levels' },
      h('header', { class: 'day' }, h('h1', null, 'Seviye sınavı'), test && h('p', null, `${PARTS.length} bölümden ${PARTS.length - test.left.length} bitti`)),
      known.length > 0 && h('div', { class: 'known' },
        meters(known.map((part) => ({ part, level: levels[part].level, route: routeOfResult(ctx, part) }))),
        h('div', { class: 'notes' },
          known.length === PARTS.length && h('p', { class: 'lead' }, lowest(levels)),
          movedLine(ctx),
          h('p', null, APPROXIMATE),
          next && !test && h('p', null, `Sıradaki kısa sınav: ${dayLabel(next)}.`))),
      left.length > 0 && h('div', { class: 'blocks' }, left)));
  }
  ctx.changes.addEventListener('arrived', draw, { signal });
  await draw();
}

const routeOfResult = (ctx, part) => {
  const [result] = resultsFor(ctx.events, part);
  return result && `sinav/${SECTIONS[part].route}/${result.set}`;
};

/** En düşük seviyedeki beceriler, cümle içinde. */
function lowest(levels) {
  const place = (part) => LEVELS.indexOf(levels[part].level);
  const low = Math.min(...PARTS.map(place));
  const names = PARTS.filter((part) => place(part) === low).map((part) => SECTIONS[part].name.toLocaleLowerCase('tr'));
  if (names.length === PARTS.length) return 'Bütün becerileriniz aynı düzeyde.';
  if (names.length === 1) return `En zayıf beceriniz ${names[0]}.`;
  return `En zayıf becerileriniz ${names.slice(0, -1).join(', ')} ve ${names.at(-1)}.`;
}

async function sectionBlock(ctx, part, set) {
  const { name, route } = SECTIONS[part];
  const time = `${MINUTES[part][set]} dakika`;
  if (elsewhere(ctx, part)) return block({ kind: 'week', title: name, text: `${time}. Bilgisayarda yapılır.` });
  const { hint, go } = await progressOf(ctx, part, set);
  return block({ kind: 'then', title: name, text: time, hint, go, open: () => ctx.go(`sinav/${route}`) });
}

/** Yarım kalan bölümün durumu ve düğmenin adı. */
async function progressOf(ctx, part, set) {
  if (part === 'vocab') {
    const kept = await unfinishedVocab(ctx);
    return kept ? { hint: `Yarım kaldı, ${minutesLeft(kept.left)} dakikanız var.`, go: 'Devam et' } : {};
  }
  const kept = await ctx.store.meta(stateKey(part));
  if (kept?.set !== set) return {};
  if (kept.ready) return { hint: 'Cevaplarınız hazır, puanlanmayı bekliyor.', go: 'Puanlat' };
  return { hint: kept.done ? `Yarım kaldı, ${minutesLeft(kept.left)} dakikanız var.` : 'Yarım kaldı.', go: 'Devam et' };
}

/** Bugün'deki satır; sırada sınav yoksa null. @param {any} ctx @param {string} day */
export function testBlock(ctx, day) {
  const test = openTest(ctx.events, day);
  if (!test) return null;
  const short = test.set !== 'full' && PARTS.reduce((sum, part) => sum + MINUTES[part][test.set], 0);
  const done = PARTS.length - test.left.length;
  const here = test.left.some((part) => !elsewhere(ctx, part));
  return block({
    kind: 'week', title: short ? 'Kısa seviye sınavı' : 'Seviye sınavı',
    text: `${short ? `Yaklaşık ${short} dakika, ` : ''}${PARTS.length} bölümden ${done} bitti.${here ? '' : ' Kalanı bilgisayarda yapılır.'}`,
    open: here ? () => ctx.go('sinav') : null, go: done ? 'Devam et' : 'Başla',
  });
}
