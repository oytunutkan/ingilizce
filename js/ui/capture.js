// Yakala: gün içinde akla gelen Türkçe cümle yazılır. İngilizcesi bilinmiyorsa birikenler haftada bir topluca çevirtilir.
import { capturedItems, capturePrompt, translated, waitingCaptures } from '../core/bridge.js';
import { addWord } from './addword.js';
import { h, popup, sentenceBox, textField, typedIn, whileBusy } from './dom.js';
import { pasteBox } from './paste.js';
import { half, listenButton } from './session.js';

const REQUEST_MAX = 10; // bir istemdeki cümle sayısı
const TEXT_MAX = 300;

/** @param {HTMLElement} el @param {any} ctx @param {{args: string[], signal: AbortSignal}} options */
export function render(el, ctx, { args: [page], signal }) {
  if (page === 'cevir') return renderRequest(el, ctx);

  const said = h('p', { role: 'status' });
  const lists = h('div', { class: 'lists' });
  const box = (lang, label) => h('label', { class: `half ${lang}` }, label, sentenceBox({ name: lang, lang, rows: 2, maxlength: TEXT_MAX }));

  const save = async () => {
    const { tr, en } = typedIn(form);
    form.elements.tr.focus(); // beklemeden odaklanır ki telefonda klavye kapanmasın
    if (!tr) {
      said.textContent = 'Önce Türkçesini yazın.';
      return;
    }
    const { id } = await ctx.record('capture', { tr });
    if (en) await ctx.record('captured', { code: null, items: [{ id, tr, en, alts: [], note: '' }] });
    form.reset();
    said.textContent = en ? 'Cümle alıştırmasına eklendi.' : 'Kaydedildi, çevrilmeyi bekliyor.';
    draw();
  };
  const form = h('form', { onsubmit: (event) => { event.preventDefault(); whileBusy(form, save); } },
    box('tr', 'Türkçe'), box('en', 'İngilizcesi (biliyorsanız)'),
    h('footer', { class: 'acts' }, h('button', { class: 'main' }, 'Kaydet')));

  const list = (items) => h('ul', null, items.map((item) => h('li', null,
    h('button', { onclick: () => edit(item) }, h('span', null, item.tr), item.en && h('b', { lang: 'en' }, item.en)))));

  function draw() {
    const waiting = waitingCaptures(ctx.events).reverse();
    const done = capturedItems(ctx.events).map(({ id, q, a, alts, note }) => ({ id, tr: q, en: a, alts, note })).reverse();
    lists.replaceChildren(...(waiting.length || done.length ? [
      h('section', null,
        h('header', null, h('h2', null, 'Çevrilmeyi bekleyenler'), waiting.length > 0 && h('a', { class: 'solid', href: '#/yakala/cevir' }, 'Çevirt')),
        waiting.length ? list(waiting) : h('p', null, 'Hepsi çevrildi.')),
      done.length > 0 && h('section', null, h('header', null, h('h2', null, 'Çevrilenler')), list(done)),
    ].filter(Boolean) : [h('section', null,
      h('p', { class: 'lead' }, 'Gün içinde İngilizcesini merak ettiğiniz cümleyi yazın. Birikenleri haftada bir, bir yapay zekâ aracına topluca çevirtirsiniz.'),
      h('p', null, 'Çevrilen her cümle "Bunu İngilizce söyle" alıştırmasında karşınıza çıkar.'))]));
  }

  const edit = ({ id, tr, en, alts = [], note = '' }) => popup(el, en ? 'Çeviriyi düzeltin' : 'Çevirisini siz yazın', (close) => {
    const change = async (type, data) => {
      close();
      await ctx.record(type, data);
      draw();
    };
    const fix = h('form', { onsubmit: (event) => {
      event.preventDefault();
      const typed = typedIn(fix).en;
      if (typed) change('captured', { code: null, items: [{ id, tr, en: typed, alts, note }] });
    } },
    h('p', { class: 'lead' }, tr),
    textField({ name: 'en', label: 'İngilizcesi', value: en, long: true }, { lang: 'en', maxlength: TEXT_MAX, required: true }),
    more({ alts, note }),
    h('button', { class: 'solid' }, 'Kaydet'),
    h('div', { class: 'pair' },
      h('button', { type: 'button', class: 'plain', onclick: () => change('capture_drop', { id }) }, 'Sil'),
      h('button', { type: 'button', class: 'plain', onclick: close }, 'Vazgeç')));
    return fix;
  });

  el.append(h('div', { class: 'capture' },
    h('header', { class: 'day' }, h('h1', null, 'Yakala'), h('button', { class: 'plain', onclick: () => addWord(el, ctx, said) }, 'Kelime ekle')),
    form, said, lists));
  form.elements.tr.focus(); // iPhone klavyeyi yalnızca dokunuş sürerken açar: bundan önce hiçbir şey beklenmez
  draw();
  ctx.changes.addEventListener('arrived', draw, { signal });
}

/** Cümlenin başka söyleyişleri ve notu. */
const more = ({ alts, note }) => [
  alts.length > 0 && h('p', { lang: 'en' }, alts.map((x, i) => [i > 0 && h('br'), x])),
  note && h('p', null, note),
];

/** Bekleyen cümlelerin toplu çevirisi (`yakala/cevir`). @param {HTMLElement} el @param {any} ctx */
async function renderRequest(el, ctx) {
  const items = waitingCaptures(ctx.events).slice(0, REQUEST_MAX);
  const show = (...body) => {
    el.replaceChildren(h('header', { class: 'bar' }, h('button', { class: 'plain', onclick: ctx.leave }, 'Kapat')), ...body.flat());
    scrollTo(0, 0);
  };
  if (!items.length) return show(h('div', { class: 'page' }, h('h1', null, 'Hepsi çevrildi')));

  async function onReport(report) {
    const found = translated(ctx.events, report);
    if (!found.length) return 'Bu raporda bekleyen cümleleriniz yok. İstemi yeniden kopyalayın.';
    await ctx.record('captured', { code: report.code, items: found });
    const left = waitingCaptures(ctx.events).length;
    show(
      h('div', { class: 'page' }, h('h1', null, `${found.length} cümle çevrildi`), h('p', { class: 'lead' }, '"Bunu İngilizce söyle" alıştırmasında karşınıza çıkacaklar.')),
      found.map((x) => h('article', { class: 'both' },
        half('tr', h('p', { class: 'sentence' }, x.tr), x.note && h('p', null, x.note)),
        half('en', h('p', { class: 'sentence' }, x.en), more({ alts: x.alts }), listenButton(ctx, x.en)))),
      h('div', { class: 'page' }, h('div', { class: 'pair' },
        h('button', { class: 'solid', onclick: ctx.leave }, 'Tamam'),
        left > 0 && h('button', { class: 'outline', onclick: () => renderRequest(el, ctx) }, `Kalan ${left} cümle`))));
  }

  const box = await pasteBox(ctx, { task: 'yakala', prompt: (code) => capturePrompt({ code, items }), onReport });
  show(h('div', { class: 'page' }, h('h1', null, `${items.length} cümleyi çevirtin`), box));
}
