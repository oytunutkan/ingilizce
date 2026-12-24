// Yapay zekâ köprüsünün kutusu: istem kopyalanır, istenen araçta çalıştırılır, gelen rapor yapıştırılır.
import { newCode, parseReport } from '../core/bridge.js';
import { copyButton, h, whileBusy } from './dom.js';

const TOOLS = [['Claude', 'https://claude.ai/new'], ['ChatGPT', 'https://chatgpt.com'], ['Gemini', 'https://gemini.google.com/app']];
const OTHER = 'Bu rapor başka bir göreve ait. İstemi yeniden kopyalayın.';
const UNREADABLE = 'Rapor okunamadı. Araçtan yalnızca JSON bloğunu yeniden isteyin.';
const ANY_TOOL = 'Hangisini kullandığınız fark etmez, uygulaması da olur.';

/**
 * İstemin kodu, doğru rapor gelene kadar cihazda durur; arada uygulama kapansa da kopyalanmış istem geçerli kalır.
 * @param {any} ctx
 * @param {{task: import('../core/bridge.js').ReportTask, prompt: (code: string) => string, hint?: string, onReport: (data: any) => Promise<string|void>}} options
 *   `hint` aracın seçimi için söylenen; `onReport` raporu kaydeder, kullanamıyorsa nedenini söyleyen metni verir
 * @returns {Promise<HTMLElement>}
 */
export async function pasteBox(ctx, { task, prompt, hint = ANY_TOOL, onReport }) {
  const key = `code-${task}`;
  let code = await ctx.store.meta(key);
  if (!code) {
    code = newCode(Math.random);
    await ctx.store.setMeta(key, code);
  }

  const report = h('textarea', { rows: 4, autocomplete: 'off', spellcheck: 'false', required: true });
  const problem = h('p', { role: 'alert', class: 'problem' });
  const submit = async () => {
    const { ok, data, reason } = parseReport(report.value, { task, code });
    if (ok) await ctx.store.setMeta(key, null); // önce kod biter: aynı rapor ikinci kez sayılmaz
    const trouble = ok ? await onReport(data) : ['task', 'code'].includes(reason) ? OTHER : UNREADABLE;
    problem.textContent = trouble ?? '';
    if (ok && trouble) await ctx.store.setMeta(key, code);
  };
  const form = h('form', { onsubmit: (event) => { event.preventDefault(); whileBusy(form, submit); } },
    h('label', null, 'Rapor', report), problem, h('button', { class: 'solid' }, 'Raporu ekle'));

  const step = (title, ...body) => h('li', null, h('h2', null, title), body);
  return h('ol', { class: 'steps paste' },
    step('İstemi kopyalayın', copyButton('İstemi kopyala', prompt(code))),
    step('Bir araca yapıştırıp gönderin', h('p', null, hint),
      h('div', { class: 'tools' }, TOOLS.map(([name, href]) => h('a', { class: 'outline', href, target: '_blank', rel: 'noopener' }, name)))),
    step('Cevabı buraya yapıştırın', h('p', null, 'Cevabın tamamını kopyalayabilirsiniz, içindeki rapor bulunur.'), form));
}
