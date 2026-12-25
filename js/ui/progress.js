// Gelişim: haftanın süresi, uygulama dışında geçen süre, beceriler, akıcılık, hatalar, kelimeler ve denemeler. Puan, seri ve karşılaştırma yoktur.
import { addDays, dayLabel, dayOf, mondayOf, rangeLabel } from '../core/dates.js';
import { lengthText } from '../core/effort.js';
import { talkTrend } from '../core/fluency.js';
import { levelsFrom, PARTS } from '../core/level.js';
import { commonMistakes } from '../core/mistakes.js';
import { lastWeeks, outsideEntries, practiceResults, weekSummary, wordSummary } from '../core/progress.js';
import { cardsFrom } from '../core/srs.js';
import { h, section, typedIn, whileBusy } from './dom.js';
import { LONG_PAUSE, meters, mistakeList, paceRows, SECTIONS } from './parts.js';
import { recordingPlayer } from './player.js';
import { half, minuteText } from './session.js';
import { recordingOf } from './talk.js';

const WEEKS = 8;
const MINUTES_MAX = 600;
const KINDS = { dizi: 'Dizi ya da film', podcast: 'Podcast ya da video', okuma: 'Okuma', konusma: 'Konuşma', diger: 'Diğer' };

const small = (text) => text.toLocaleLowerCase('tr');
const entryText = ({ kind, minutes }) => `${small(KINDS[kind] ?? KINDS.diger)}, ${minutes} dakika`; // öbür cihazda daha yeni bir sürüm olabilir

/** @param {HTMLElement} el @param {any} ctx @param {{signal: AbortSignal}} options */
export async function render(el, ctx, { signal }) {
  const { sessions } = await ctx.content.loadJson('practice/iys.json');
  const players = await talkPlayers(ctx, signal); // yenilenirken çalan kayıt kesilmesin diye bir kez kurulur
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
    more.replaceChildren(...[weeks(ctx, day), skills(ctx), fluency(ctx, players), mistakes(ctx, day), words(ctx), practices(ctx, sessions)].filter(Boolean));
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

/** İlk ve son anlatım. @param {any} ctx @returns {ReturnType<typeof talkTrend>} */
const talkEnds = (ctx) => talkTrend(ctx.events).filter((_, i, all) => i === 0 || i === all.length - 1);

/** İlk ve son anlatımın bu bilgisayardaki kaydı, gününe göre. @param {any} ctx @param {AbortSignal} signal */
async function talkPlayers(ctx, signal) {
  const found = await Promise.all(talkEnds(ctx).map(async ({ day }) => [day, await ctx.store.getBlob(recordingOf(day))]));
  return new Map(found.filter(([, blob]) => blob).map(([day, blob]) => [day, recordingPlayer(blob, signal)]));
}

function fluency(ctx, players) {
  const ends = talkEnds(ctx);
  const all = talkTrend(ctx.events).reverse();
  return ends.length > 0 && section('Akıcılık',
    h('table', { class: 'pace' },
      h('thead', null, h('tr', null, h('td'), ends.map(({ day }, i) => h('th', { scope: 'col' }, `${i ? 'Son' : 'İlk'} oturum, ${dayLabel(day)}`)))),
      h('tbody', null, paceRows(ends),
        players.size > 0 && h('tr', null, h('th', { scope: 'row' }, 'Son turun kaydı'), ends.map(({ day }) => h('td', null, players.get(day) ?? h('small', null, 'Bu bilgisayarda yok')))))),
    h('p', null, `Sayılar 4/3/2 anlatımının son turundandır. ${LONG_PAUSE}`),
    all.length > ends.length && h('details', null, h('summary', null, 'Bütün oturumlar'), h('table', null,
      h('thead', null, h('tr', null, ['Gün', 'Dakikada sözcük', 'Dakikada uzun duraklama'].map((name) => h('th', { scope: 'col' }, name)))),
      h('tbody', null, all.map(({ day, wpm, pauses }) => h('tr', null, [dayLabel(day), wpm, pauses.toLocaleString('tr')].map((text) => h('td', null, text))))))));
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
