// Ekranların küçük yapı taşı. Metin her zaman metin olarak eklenir, HTML olarak okunmaz.

/**
 * h('button', {class: 'ana', onclick: basla}, 'Başla')
 * @param {string} tag
 * @param {Record<string, any>|null} [props] `on…` dinleyicidir; null, undefined ve false atlanır
 * @param {...any} children öğe, metin ya da bunların listesi; null, undefined ve false atlanır
 * @returns {HTMLElement}
 */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
    else el.setAttribute(name, value === true ? '' : value);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

/** Başlığı ve içeriği olan bölüm; bilgisayarda başlık solda durur. @param {string|HTMLElement} title @param {...any} body */
export const section = (title, ...body) => h('section', null, typeof title === 'string' ? h('h2', null, title) : title, h('div', { class: 'body' }, ...body));

/**
 * Renkli alan. Bütün alan düğmedir; adı başlığıdır.
 * @param {{kind: string, title: string, text: string, hint?: string|false|null, open?: (() => void)|null, go?: string, task?: string}} options `open` yoksa yalnızca okunur
 */
export const block = ({ kind, title, text, hint, open, go = 'Başla', task }) => h('section', { class: `block ${kind}`, 'data-task': task },
  h('h2', null, open ? h('button', { onclick: open }, title) : title),
  h('p', null, text), hint && h('p', { class: 'hint' }, hint),
  open && h('span', { class: 'go', 'aria-hidden': 'true' }, go));

/** Türkçe anlam; satır sonunda "-i" gibi bir ek kısa çizgisinden ayrılmaz. @param {string} tr */
export const meaningText = (tr) => tr.replace(/(^|[\s(])-/g, '$1\u2011');

/** Cihazın deposu cevap vermeyince söylenen. */
export const UNREACHABLE = 'Bu cihazdaki kayıtlara ulaşılamadı. Uygulamayı kapatıp yeniden açın, cihazda boş yer olduğuna bakın.';

/** Kayıt sürerken ekran yeni dokunuş almaz; çift dokunuş iki cevap sayılmaz. @param {HTMLElement} el @param {() => Promise<void>} work */
export async function whileBusy(el, work) {
  if (el.hasAttribute('aria-busy')) return;
  el.setAttribute('aria-busy', 'true');
  try {
    await work();
  } finally {
    el.removeAttribute('aria-busy');
  }
}

/** Metni panoya alan düğme. Pano kapalıysa metin elle kopyalansın diye seçili açılır. @param {string} label @param {string} text @param {() => void} [onCopy] */
export function copyButton(label, text, onCopy = () => {}) {
  const button = h('button', { type: 'button', class: 'solid', onclick: async () => {
    onCopy();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const box = h('textarea', { readonly: true, rows: 6, 'aria-label': 'Elle kopyalayın' }, text);
      button.replaceWith(box);
      box.select();
      return;
    }
    button.textContent = 'Kopyalandı';
    setTimeout(() => { button.textContent = label; }, 3000);
  } }, label);
  return button;
}

/** Formda yazılanlar; satır sonları ve fazla boşluklar atılmış. @param {HTMLFormElement} form @returns {Record<string, string>} */
export const typedIn = (form) => Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, value.replace(/\s+/g, ' ').trim()]));

/** Tek cümle yazılan kutu; uzun cümle satırlara bölünür, Enter satır açmaz, formu gönderir. @param {object} props @param {string} [value] */
export const sentenceBox = (props, value) => h('textarea', { autocomplete: 'off', enterkeyhint: 'done', ...props, onkeydown: (event) => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  event.target.form.requestSubmit();
} }, value);

/** Adı ve yazı kutusu olan alan. @param {{name: string, label: string, value?: string, long?: boolean}} field @param {object} [more] kutunun öbür özellikleri */
export const textField = ({ name, label, value = '', long = false }, more) => h('label', null, label,
  long ? sentenceBox({ name, rows: 3, ...more }, value) : h('input', { name, value, autocomplete: 'off', ...more }));

/** Açılan pencere; kapanınca ekrandan kalkar. @param {HTMLElement} el içinde açılacağı ekran @param {string} title @param {(close: () => void) => any} body @param {() => void} [onClose] Escape ile kapatılınca da çağrılır */
export function popup(el, title, body, onClose = () => {}) {
  const dialog = h('dialog', { 'aria-label': title, onclose: () => { dialog.remove(); onClose(); } }, h('h2', null, title));
  dialog.append(body(() => dialog.close()));
  el.append(dialog);
  dialog.showModal();
}

/** Klavye kısayolları. Yazı kutusunda ve açık pencerede devre dışıdır; düğmedeki boşluk ve Enter tarayıcıya kalır. @param {AbortSignal} signal @param {(key: string) => (() => void)|undefined} find */
export function onKeys(signal, find) {
  document.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.target.closest('input:not([type=radio]), textarea, select, dialog')) return;
    if ([' ', 'Enter'].includes(e.key) && e.target.closest('button, a, summary')) return;
    const action = find(e.key);
    if (!action) return;
    e.preventDefault();
    action();
  }, { signal });
}
