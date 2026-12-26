// Yazma ve konuşma cevaplarını yapay zekâya puanlatma. Aynı cevaplar ayrı sohbetlerde iki kez, puanlar uzaksa üç kez puanlanır.
import { levelPrompt } from '../core/bridge.js';
import { mergeLevels } from '../core/level.js';
import { h } from './dom.js';
import { pasteBox } from './paste.js';
import { answerList } from './questions.js';
import { sessionHead } from './session.js';

const MODEL = 'Claude Opus 5.6';
const RUBRIC = 'level/rubric-r1.json';
const TITLES = { writing: 'Yazınızı puanlatın', speaking: 'Konuşmanızı puanlatın' };
const CRITERIA = { task: 'Soruyu karşılama', range: 'Kelime ve yapı çeşitliliği', accuracy: 'Doğruluk', coherence: 'Akış ve düzen' };

/** Soruların metinleri, takım gözetmeden. @returns {Promise<(id: string) => string>} */
async function questionsOf(ctx, part) {
  const all = Object.values(await ctx.content.loadJson(`level/${part}.json`)).flat();
  return (id) => all.find((x) => x.id === id)?.text ?? '';
}

function advice(levels) {
  if (!levels.length) return 'Claude\'da Opus 5.6\'yı seçin. İstemi iki ayrı yeni sohbette çalıştırın.';
  if (levels.length === 1) return `Birinci puan ${levels[0]}. İstemi yeniden kopyalayıp yeni bir sohbette çalıştırın.`;
  return `İki puan birbirinden uzak: ${levels.join(' ve ')}. Bir kez daha puanlatın, ortadaki alınır.`;
}

/**
 * Gelen puanlar, seviye belli olana kadar cihazda durur.
 * @param {HTMLElement} el @param {any} ctx
 * @param {{part: 'writing'|'speaking', set: string, answers: import('./parts.js').Answer[], signal: AbortSignal, onDone: () => any, onCancel?: () => any}} options
 */
export async function score(el, ctx, { part, set, answers, signal, onDone, onCancel }) {
  const key = `scores-${part}`;
  const [rubric, questionOf, kept, model] = await Promise.all([ctx.content.loadJson(RUBRIC), questionsOf(ctx, part), ctx.store.meta(key), ctx.store.meta('model')]);
  const asked = answers.map((answer) => ({ ...answer, question: questionOf(answer.id) }));
  const reports = kept?.set === set ? kept.reports : [];
  const tool = h('input', { value: model ?? MODEL, maxlength: 60, autocomplete: 'off', oninput: () => ctx.keep('model', tool.value) });

  async function onReport({ level, criteria, focus }) {
    reports.push({ level, criteria, focus });
    const { level: agreed } = mergeLevels(reports.map((r) => r.level));
    if (!agreed) {
      await ctx.keep(key, { set, reports });
      return draw();
    }
    await ctx.record('level', { set, part, level: agreed, detail: { answers, reports }, model: tool.value.trim(), rubric: rubric.version });
    await ctx.keep(key, null);
    await onDone();
  }

  async function cancel() {
    await ctx.keep(key, null);
    onCancel();
  }

  async function draw() {
    const turn = reports.length + 1;
    const box = await pasteBox(el, ctx, {
      task: `level-${part}`, direct: false, onReport,
      prompt: (code) => levelPrompt({ part, code, rubric, answers: asked }),
      hint: 'Her puan için yeni bir sohbet açın. Claude yoksa öbürleri de olur.',
    });
    if (signal.aborted) return;
    el.replaceChildren(
      sessionHead(ctx, `Puan ${turn} / ${Math.max(2, turn)}`, onCancel && h('button', { class: 'plain', onclick: cancel }, 'Vazgeç')),
      h('div', { class: 'page scoring' },
        h('h1', null, TITLES[part]), h('p', { class: 'lead' }, advice(reports.map((r) => r.level))),
        h('label', null, 'Kullandığınız model', tool), box));
    scrollTo(0, 0);
  }

  await draw();
}

/**
 * Sonuç ekranında öneriler, puanlar ve cevaplar.
 * @param {any} ctx @param {any} result
 * @param {{el: HTMLElement, signal: AbortSignal, again: () => any, recordingOf?: (id: string) => Promise<Blob|undefined>}} options `again` sonucu yeniden çizer
 */
export async function ratings(ctx, { part, set, detail: { answers, reports }, model }, { el, signal, again, recordingOf = async () => undefined }) {
  const questionOf = await questionsOf(ctx, part);
  const recordings = await Promise.all(answers.map(({ id }) => recordingOf(id)));
  // Aynı cevapları puanlayan sohbetler çoğunlukla aynı şeyi başka sözlerle söyler: ilkinin önerileri açık durur.
  const [first = [], ...others] = reports.map((r) => r.focus).filter((focus) => focus.length);
  const rest = others.flat().filter((text) => !first.includes(text));
  const list = (texts) => h('ul', null, texts.map((text) => h('li', null, text)));
  const row = (name, levels) => h('tr', null, h('th', { scope: 'row' }, name), levels.map((level) => h('td', null, level)));

  return [
    first.length > 0 && h('section', { class: 'solutions advice' },
      h('h2', null, 'Önce bunlara çalışın'), list(first),
      rest.length > 0 && h('details', null, h('summary', null, 'Diğer öneriler'), list(rest))),
    h('section', { class: 'solutions scores' },
      h('h2', null, 'Puanlar'),
      h('table', null,
        h('thead', null, h('tr', null, h('td'), reports.map((_, i) => h('th', { scope: 'col' }, `${i + 1}. puan`)))),
        h('tbody', null, row('Genel', reports.map((r) => r.level)), Object.entries(CRITERIA).map(([name, title]) => row(title, reports.map((r) => r.criteria[name]))))),
      model && h('p', null, `Puanlayan: ${model}`),
      h('button', { class: 'outline', onclick: () => score(el, ctx, { part, set, answers, signal, onDone: again, onCancel: again }) }, 'Yeniden puanlat')),
    h('section', { class: 'solutions' },
      h('h2', null, 'Cevaplarınız'), answerList(answers.map((answer, i) => ({ ...answer, question: questionOf(answer.id), recording: recordings[i] })), { signal })),
  ];
}
