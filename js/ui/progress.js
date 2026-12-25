// Gelişim: haftanın süresi, uygulama dışında geçen süre, beceriler, kelimeler ve denemeler. Puan, seri ve karşılaştırma yoktur.
import { addDays, dayLabel, dayOf, mondayOf, rangeLabel } from '../core/dates.js';
import { lengthText } from '../core/effort.js';
import { levelsFrom, PARTS } from '../core/level.js';
import { commonMistakes } from '../core/mistakes.js';
import { lastWeeks, outsideEntries, practiceResults, weekSummary, wordSummary } from '../core/progress.js';
import { cardsFrom } from '../core/srs.js';
import { h, section, typedIn, whileBusy } from './dom.js';
import { meters, mistakeList, SECTIONS } from './parts.js';
import { half, minuteText } from './session.js';

const WEEKS = 8;
const MINUTES_MAX = 600;
const KINDS = { dizi: 'Dizi ya da film', podcast: 'Podcast ya da video', okuma: 'Okuma', konusma: 'Konuşma', diger: 'Diğer' };

const small = (text) => text.toLocaleLowerCase('tr');
const entryText = ({ kind, minutes }) => `${small(KINDS[kind] ?? KINDS.diger)}, ${minutes} dakika`; // öbür cihazda daha yeni bir sürüm olabilir

/** @param {HTMLElement} el @param {any} ctx @param {{signal: AbortSignal}} options */
export async function render(el, ctx, { signal }) {
  const { sessions } = await ctx.content.loadJson('practice/iys.json');
  const range = h('p');
  const week = h('section', { class: 'half en', lang: 'en' });
  const outside = outsideForm(ctx, draw);
  const more = h('div', { class: 'sections' });

  /** Yalnızca sayılar yenilenir; formda yazılan yerinde kalır. */
  function draw() {
    const day = dayOf(ctx.now());
    const monday = mondayOf(day);
    range.textContent = rangeLabel(monday, addDays(monday, 6));
    week.replaceChildren(...spent(ctx, weekSummary(ctx.events, monday)));
    outside.list(outsideEntries(ctx.events, monday));
    more.replaceChildren(...[weeks(ctx, day), skills(ctx), mistakes(ctx, day), words(ctx), practices(ctx, sessions)].filter(Boolean));
  }
  draw();
  if (signal.aborted) return;
  el.append(h('header', { class: 'day' }, h('h1', null, 'Gelişim'), range), h('div', { class: 'both spent' }, week, outside.el), more);
  ctx.changes.addEventListener('arrived', draw, { signal });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') draw(); }, { signal });
}

function spent(ctx, { total, voice, outside, byTask }) {
  const length = (minutes) => lengthText(minutes, ['h', 'min']);
  const title = total ? length(total) : 'A new week.';
  const aloud = voice ? `${minuteText(voice)} of it out loud.` : 'Nothing out loud yet.';
  const rows = [...ctx.log.tasks.map(({ id, en }) => [en, byTask[id]]), ['Outside the app', outside]].filter(([, minutes]) => minutes);
  return [
    h('h2', { class: 'huge', style: `--n:${title.length}` }, title),
    h('p', { class: 'lead' }, total ? aloud : 'Everything you do in English counts, in the app or outside it.'),
    h('dl', null, rows.map(([name, minutes]) => h('div', null, h('dt', null, name), h('dd', null, length(minutes))))),
  ];
}

/** Uygulama dışında geçen süre: ekleme formu ve bu hafta eklenenler. @param {any} ctx @param {() => void} onChange */
function outsideForm(ctx, onChange) {
  const said = h('p', { role: 'status' });
  const add = async () => {
    const { kind, minutes } = typedIn(form);
    const entry = { kind, minutes: Number(minutes) };
    const { id } = await ctx.record('outside', entry);
    form.reset();
    said.replaceChildren(`Eklendi: ${entryText(entry)}. `, h('button', { type: 'button', class: 'plain', onclick: () => drop(id, 'Geri alındı.') }, 'Geri al'));
    onChange();
  };
  const drop = (id, text) => whileBusy(form, async () => {
    await ctx.record('outside_drop', { id });
    said.textContent = text;
    onChange();
  });
  const form = h('form', { onsubmit: (event) => { event.preventDefault(); whileBusy(form, add); } },
    h('fieldset', { class: 'picks', 'aria-label': 'Ne yaptınız?' },
      Object.entries(KINDS).map(([value, name]) => h('label', null, h('input', { type: 'radio', name: 'kind', value, required: true }), name))),
    h('div', { class: 'amount' },
      h('label', null, 'Kaç dakika?', h('input', { name: 'minutes', type: 'number', inputmode: 'numeric', min: 1, max: MINUTES_MAX, required: true })),
      h('button', { class: 'solid' }, 'Ekle')));

  const title = h('summary');
  const entries = h('ul');
  const added = h('details', null, title, entries);
  return {
    el: half('tr', h('h2', null, 'Uygulama dışında çalıştım'), form, said, added),
    list(found) {
      added.hidden = !found.length;
      title.textContent = `Bu hafta eklediğiniz ${found.length} kayıt`;
      entries.replaceChildren(...found.map((entry) => h('li', null,
        h('span', null, `${dayLabel(entry.day)}, ${entryText(entry)}`),
        h('button', { type: 'button', class: 'plain', onclick: () => drop(entry.id, 'Silindi.') }, 'Sil'))));
    },
  };
}

function weeks(ctx, day) {
  const list = lastWeeks(ctx.events, day, WEEKS).reverse();
  if (!list.length) return null;
  const longest = Math.max(1, ...list.map((week) => week.total));
  const bar = (name, minutes) => minutes > 0 && h('i', { class: name, style: `width:${(100 * minutes) / longest}%` });
  return section('Haftalar',
    h('p', { class: 'legend' }, h('span', { class: 'voice' }, 'Sesli'), h('span', { class: 'rest' }, 'Öbür çalışma')),
    h('ul', { class: 'weeks' }, list.map(({ monday, total, voice }) => h('li', null,
      h('span', null, rangeLabel(monday, addDays(monday, 6))),
      h('span', { class: 'stack' }, bar('voice', voice), bar('rest', total - voice)),
      h('b', null, lengthText(total)),
      voice > 0 && h('small', null, `sesli ${lengthText(voice)}`)))));
}

function skills(ctx) {
  const levels = levelsFrom(ctx.events);
  const known = PARTS.filter((part) => levels[part]);
  const missing = PARTS.filter((part) => !levels[part]).map((part) => small(SECTIONS[part].name));
  return section('Beceriler',
    known.length > 0 && meters(known.map((part) => {
      const { level, day, manual } = levels[part];
      return { part, level, note: `${dayLabel(day)}${manual ? ', elle' : ''}` };
    })),
    missing.length > 0 && h('p', null, known.length ? `Ölçülmeyen: ${missing.join(', ')}.` : 'Seviyeniz henüz ölçülmedi.'),
    h('a', { class: 'plain', href: '#/sinav' }, 'Seviye sınavı'));
}

function mistakes(ctx, day) {
  const common = commonMistakes(ctx.events, day);
  return common.length > 0 && section('En sık hatalarınız',
    mistakeList(common.map(({ count, last }) => ({ ...last, tip: '', note: `${count} kez` }))),
    h('p', null, 'Son dört haftadan. Her türün son örneği yazılı.'));
}

function words(ctx) {
  const { learning, solid } = wordSummary(cardsFrom(ctx.events));
  const count = (n, text) => n > 0 && h('p', { class: 'count' }, h('b', null, n), ` ${text}`);
  return learning + solid > 0 && section('Kelimeler', count(solid, 'kelime oturdu'), count(learning, 'kelime öğreniliyor'),
    h('p', null, 'Tekrar aralığı üç haftaya çıkan kelime oturmuş sayılır.'));
}

function practices(ctx, sessions) {
  const results = practiceResults(ctx.events);
  const nameOf = ({ exam, set }) => {
    if (set === null) return `${exam === 'iys' ? 'İYS' : 'YÖKDİL'}, kendi kaynağınız`;
    if (exam === 'yokdil') return `YÖKDİL, ${set}. takım`;
    return `İYS, ${sessions.find((s) => s.id === set)?.title ?? `${set}. oturum`}`;
  };
  return results.length > 0 && section('Denemeler', h('table', null,
    h('thead', null, h('tr', null, ['Gün', 'Deneme', 'Doğru', 'Süre'].map((name) => h('th', { scope: 'col' }, name)))),
    h('tbody', null, results.map((result) => h('tr', null,
      [dayLabel(result.day), nameOf(result), result.total === null ? '' : `${result.right} / ${result.total}`, lengthText(result.minutes)].map((text) => h('td', null, text)))))));
}
