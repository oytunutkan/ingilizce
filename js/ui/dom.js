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

/** Klavye kısayolları. Yazı kutusunda ve açık pencerede devre dışıdır; düğmedeki boşluk tuşu tarayıcıya kalır. @param {AbortSignal} signal @param {(key: string) => (() => void)|undefined} find */
export function onKeys(signal, find) {
  document.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.target.closest('input, textarea, select, dialog')) return;
    if (e.key === ' ' && e.target.closest('button, a')) return;
    const action = find(e.key);
    if (!action) return;
    e.preventDefault();
    action();
  }, { signal });
}
