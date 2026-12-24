// Seviye sınavı testlerinin ortak yardımcıları.
import { ev } from '../_helpers.mjs';
import { FIXTURES } from '../fixtures/content.mjs';
import { button, eventsOf, openApp, settled, STARTED } from './_app.mjs';

export const metaOf = (p, key) => p.evaluate((k) => window.app.store.meta(k), key);
/** Kaydedilen sonuçlar; kelime sınavı dışında. */
export const levels = async (p) => (await eventsOf(p, 'level')).map((e) => e.data).filter((d) => d.part !== 'vocab');

export const done = (part, level, detail = {}, set = 'full', day = '2027-01-06') => ev('level', { set, part, level, detail }, day);
export const rated = (level) => ({ answers: [{ id: 'w1', text: 'Hi Emma.' }], reports: [{ level, criteria: { task: level, range: level, accuracy: level, coherence: level }, focus: [] }] });
export const read = (level, ...ids) => ({ texts: ids.map((id) => ({ id, level, right: 3, answers: [0, 1, 2, 0, 1] })) });
/** Bütün bölümleri 6 Ocak 2027'de bitmiş tam sınav. */
export const FULL = [...STARTED, done('reading', 'B2+', read('B2', 'r2', 'r4', 'r5')), done('listening', 'A2+', read('A2', 'k2', 'k1')), done('writing', 'B1', rated('B1')), done('speaking', 'B1', rated('B1'))];

const ROUTES = { writing: 'yazma', speaking: 'konusma' };

/** Yazma ya da konuşma bölümünü `answered` cevap verilmiş hâlde açar. */
export async function openLevel(part, { answered = 0, ...more } = {}) {
  const prompts = JSON.parse(FIXTURES[`content/level/${part}.json`]).full;
  const answers = prompts.slice(0, answered).map(({ id }, i) => ({ id, text: `This is answer ${i + 1}.`, ...(part === 'speaking' && { metrics: null }) }));
  const meta = answered ? { [`level-${part}`]: { set: 'full', answers, ready: answered === prompts.length } } : {};
  return openApp({ at: '2027-01-05T10:00', events: STARTED, route: `sinav/${ROUTES[part]}`, meta, ...more });
}

/** İstemi kopyalar, ona verilen raporu yapıştırır. @returns {Promise<{prompt: string, report: string}>} */
export async function pasteReport(p, level, { focus = [], report } = {}) {
  await button(p, 'İstemi kopyala').click();
  const prompt = await p.evaluate(() => window.copied.at(-1));
  const [, task, code] = /"task":"([\w-]+)","code":"(\w{4})"/.exec(prompt);
  const text = report ?? JSON.stringify({ v: 1, task, code, level, criteria: { task: level, range: level, accuracy: level, coherence: level }, focus_tr: focus });
  await p.getByLabel('Rapor').fill(text);
  await button(p, 'Raporu ekle').click();
  await settled(p);
  return { prompt, report: text };
}
