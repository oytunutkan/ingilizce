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
