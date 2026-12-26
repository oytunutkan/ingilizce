// Yapay zekâ köprüsünün kutusu: istem kopyalanır, istenen araçta çalıştırılır, gelen rapor yapıştırılır. Gemini anahtarı varsa bunu tek düğme yapar.
import { newCode, parseReport } from '../core/bridge.js';
import { askAi } from '../io/gemini.js';
import { copyButton, h, whileBusy } from './dom.js';
import { troubleOf } from './gemini.js';
import { PRACTICED } from './parts.js';

/** @typedef {{name: string, href: string|null, note?: string}} Tool `href` yoksa araç yalnızca anılır */
/** @type {Tool[]} */
export const TOOLS = [{ name: 'Claude', href: 'https://claude.ai/new' }, { name: 'ChatGPT', href: 'https://chatgpt.com' }, { name: 'Gemini', href: 'https://gemini.google.com/app' }];
const UNREADABLE = 'Rapor okunamadı. Araçtan yalnızca JSON bloğunu yeniden isteyin.';
const REFUSED = new Map([
  ['task', 'Bu rapor başka bir göreve ait. İstemi yeniden kopyalayın.'],
  ['code', 'Bu rapor, bu cihazda son kopyaladığınız isteme ait değil. İstemi öbür cihazda kopyaladıysanız raporu orada ekleyin, yoksa istemi yeniden kopyalayın.'],
]);
const UNREADABLE_AI = 'Gemini\'nin cevabı okunamadı. Yeniden deneyin ya da istemi başka bir araçta kullanın.';
const ANY_TOOL = 'Hangisini kullandığınız fark etmez, uygulaması da olur.';
const WHOLE = 'Cevabın tamamını kopyalayabilirsiniz, içindeki rapor bulunur.';

/** Raporun yalnızca bir kısmı okunabildiğinde söylenen. */
export const CUT = 'Rapor yarım gelmiş, okunabilen satırları alındı.';

/** Raporun hataları için söylenenler; rapor alınmadıysa söylenecek bir şey yoktur. @param {{errors: any[], partial?: boolean}|null|undefined} report */
export function reportNotes(report) {
  if (!report) return [];
  const { errors, partial } = report;
  if (errors.length) return [partial && CUT, PRACTICED];
  return [partial ? 'Rapor yarım gelmiş, hatalarınızın yazdığı bölüm okunamadı.' : 'Raporda hata yok.'];
}

const keyOf = (task) => `code-${task}`;

/** Kopyalanmış istemi geçersiz kılar: raporu gelmeden biten görevin geç gelen raporu sonrakine sayılmasın. @param {any} ctx @param {import('../core/bridge.js').ReportTask} task */
export const forgetCode = (ctx, task) => ctx.keep(keyOf(task), null);

/** İstemin ve sonucunun sayfası; sekmelerin yerinde yalnızca "Kapat" durur. @param {HTMLElement} el @param {any} ctx @param {...any} body */
export function requestPage(el, ctx, ...body) {
  el.replaceChildren(h('header', { class: 'bar' }, h('button', { class: 'plain', onclick: ctx.leave }, 'Kapat')), ...body.flat());
  scrollTo(0, 0);
}

const toolList = (tools) => {
  const link = ({ name, href }) => h('a', { class: 'outline', href, target: '_blank', rel: 'noopener' }, name);
  if (!tools.some((tool) => tool.note)) return h('div', { class: 'tools' }, tools.map(link));
  return h('ul', { class: 'tools' }, tools.map((tool) => h('li', null, tool.href ? link(tool) : h('b', null, tool.name), h('p', null, tool.note))));
};

/**
 * İstemin kodu, doğru rapor gelene kadar cihazda durur; arada uygulama kapansa da kopyalanmış istem geçerli kalır.
 * @param {HTMLElement} el kutunun duracağı ekran; rapor alınırken başka iş yapmaz, başka iş yaparken (sayfadan çıkılıyor) rapor almaz
 * @param {any} ctx
 * @param {{task: import('../core/bridge.js').ReportTask, prompt: (code: string) => string, direct?: boolean, hint?: string, tools?: Tool[], askHint?: string,
 *   giveUp?: {label: string, run: () => void}, onCopy?: () => void, onReport: (data: any, partial: boolean) => Promise<string|void>}} options
 *   `direct`: istem tek başına yeter, Gemini'ye uygulama da sorabilir; `hint` aracın seçimi, `askHint` cevabın yapıştırılması için söylenen; `giveUp` rapor gelmezse izlenen yol;
 *   `onReport` raporu kaydeder, kullanamıyorsa nedenini söyleyen metni verir, `partial`: raporun yalnızca bir kısmı okunabildi
 * @returns {Promise<HTMLElement>}
 */
export async function pasteBox(el, ctx, { task, prompt, direct = true, hint = ANY_TOOL, tools = TOOLS, askHint = WHOLE, giveUp, onCopy, onReport }) {
  const key = keyOf(task);
  let code = await ctx.store.meta(key);
  if (!code) {
    code = newCode(Math.random);
    await ctx.keep(key, code);
  }

  const alert = () => h('p', { role: 'alert', class: 'problem' });
  const byGemini = direct && ctx.ai;

  /** Raporu kullanır; kullanamazsa nedenini söyler. @param {string} text @param {(reason: string) => string} unread */
  async function take(text, unread) {
    const { ok, data, reason, partial = false } = parseReport(text, { task, code });
    if (!ok) return unread(reason);
    let trouble;
    await whileBusy(el, async () => {
      await ctx.keep(key, null); // önce kod biter: aynı rapor ikinci kez sayılmaz
      trouble = await onReport(data, partial);
      if (trouble) await ctx.keep(key, code);
    });
    return trouble ?? '';
  }

  const report = h('textarea', { rows: 4, autocomplete: 'off', spellcheck: 'false', required: true });
  const problem = alert();
  const submit = async () => {
    problem.textContent = await take(report.value, (reason) => REFUSED.get(reason) ?? UNREADABLE);
  };
  const leave = giveUp && h('button', { type: 'button', class: 'plain', onclick: giveUp.run }, giveUp.label);
  const form = h('form', { onsubmit: (event) => { event.preventDefault(); whileBusy(form, submit); } },
    h('label', null, 'Rapor', report), problem,
    h('div', { class: 'pair' }, h('button', { class: 'solid' }, 'Raporu ekle'), !byGemini && leave));

  const step = (title, ...body) => h('li', null, h('h2', null, title), body);
  const steps = h('ol', { class: 'steps paste' },
    step('İstemi kopyalayın', copyButton('İstemi kopyala', prompt(code), onCopy)),
    step('Bir araca yapıştırıp gönderin', h('p', null, hint), toolList(tools)),
    step('Cevabı buraya yapıştırın', h('p', null, askHint), form));
  if (!byGemini) return steps;

  const trouble = alert();
  const waiting = h('p', { role: 'status' });
  const byHand = h('details', null, h('summary', null, 'Başka bir araçla yapacağım'), steps);
  const box = h('div', { class: 'direct' },
    h('div', { class: 'pair' }, h('button', { class: 'solid', onclick: () => whileBusy(box, ask) }, 'Gemini\'ye yaptır'), leave), waiting, trouble, byHand);

  async function ask() {
    trouble.textContent = '';
    waiting.textContent = 'Gemini çalışıyor, bir dakikayı bulabilir.';
    byHand.inert = true;
    const answer = await ctx.store.meta('link').then((link) => askAi(link, prompt(code))).catch((error) => ({ error }));
    byHand.inert = false;
    waiting.textContent = '';
    if (!box.isConnected) return; // bu arada sayfadan çıkıldı
    trouble.textContent = answer.error ? troubleOf(answer.error.code) : await take(answer, () => UNREADABLE_AI);
    byHand.open ||= trouble.textContent !== '';
  }
  return box;
}
