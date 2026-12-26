// Bugün: kaçan görev, bugünün görevleri ve haftadan önerilen iş, haftanın kalanı ve sınav başvuruları. Biten görev İngilizceye döner.
import { translateDue, waitingCaptures } from '../core/bridge.js';
import { addDays, at, dayLabel, dayOf, ofDay, timeLabel, weekdayLabel } from '../core/dates.js';
import { CARD_LIMIT, cardMinutes } from '../core/effort.js';
import { fewLeft } from '../core/say.js';
import { openApplications, pauseEnd, suggestFor, todayView } from '../core/schedule.js';
import { writingsLeft, wroteOn } from '../core/write.js';
import { block, h } from './dom.js';
import { testBlock } from './level.js';
import { sittingOf } from './parts.js';
import { cardQueue } from './queue.js';
import { saidOn } from './say.js';
import { closeWaiting, minuteText } from './session.js';
import { unfinishedVocab } from './vocab.js';

const TURNS = ['20:00', '21:00']; // kısa sürümün açıldığı ve son tarihin geçtiği saatler
const APART_MS = 2 * 86_400_000;

/** Eşitleme iki günden uzun süredir başarısız mı? Kısa kesintiler kendiliğinden düzelir, söylenmez. */
const isApart = ({ synced, now }) => Boolean(synced?.error) && now() - (synced.at ?? 0) > APART_MS;

/** @param {HTMLElement} el @param {any} ctx @param {{signal: AbortSignal}} options */
export async function render(el, ctx, { signal }) {
  let timer, apart;
  let last = Promise.resolve();
  /** Çizimler sıraya girer; aynı anda gelen iki çizim günü iki kez kapatmaz. */
  const draw = () => (last = last.catch(() => {}).then(paint));

  signal.addEventListener('abort', () => clearTimeout(timer));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') draw(); }, { signal });
  ctx.changes.addEventListener('arrived', draw, { signal });
  ctx.changes.addEventListener('synced', () => { if (isApart(ctx) !== apart) draw(); }, { signal });

  async function paint() {
    if (signal.aborted) return;
    const now = ctx.now();
    const day = dayOf(now);
    clearTimeout(timer);
    timer = setTimeout(draw, [...TURNS.map((t) => at(day, t)), at(addDays(day, 1), '00:00')].find((t) => t > now) - now);

    apart = isApart(ctx);
    const view = await (ctx.log.start ? started(ctx, now) : beforeStart(ctx, day));
    if (!signal.aborted) el.replaceChildren(view);
  }
  await draw();
}

const screen = (head, ...blocks) => h('div', { class: 'today' }, head, h('div', { class: 'blocks' }, ...blocks));

async function beforeStart(ctx, day) {
  const [half, link] = await Promise.all([unfinishedVocab(ctx), ctx.store.meta('link')]);
  return screen(dayHead(day), block({
    kind: 'next', title: 'Önce kelime sınavı', open: () => ctx.go('sinav/kelime'),
    text: 'Kartların nereden başlayacağını belirler. 48 kelime, 8 dakika.',
    ...(half
      ? { hint: `${half.answered} soru cevaplandı, ${Math.ceil(half.left / 60_000)} dakika kaldı.`, go: 'Devam et' }
      : { hint: 'Emin olmadığınız kelimede tahmin etmeyin, "Bilmiyorum" deyin. Yanlış cevap sonucu bozar.' }),
  }), !link && h('section', { class: 'block notice' }, h('h2', null, 'Öbür cihazda başladınız mı?'),
    h('p', null, 'Sınavı yeniden yapmanız gerekmez.'), h('a', { class: 'plain', href: '#/ayarlar' }, 'İki cihazı bağla')));
}

async function started(ctx, now) {
  const day = dayOf(now);
  const [queue, exams, tips, ready] = await Promise.all([cardQueue(ctx, { day }), ctx.content.loadJson('exams.json'), ctx.content.loadJson('tips.json'), ctx.content.loadSay()]);
  const view = () => todayView({ ts: now, device: ctx.device, log: ctx.log });

  const cards = view().today.find((row) => row.occ.task === 'cards');
  const answered = ctx.events.some((e) => e.type === 'card' && dayOf(e.ts) === day);
  if (cards && !cards.done && !queue.due.length && !queue.fresh.length) {
    if (answered) await closeWaiting(ctx, { task: 'cards', occ: cards.occ.id });
    else await ctx.record('task', { task: 'cards', occ: cards.occ.id, kind: 'full', minutes: 0, voice: 0 });
  }

  const { finished } = ctx;
  ctx.finished = null;
  const { missed, today, week } = view();
  const wanted = suggestFor(ctx.log, now).filter((id) => !(id.startsWith('write@') && wroteOn(ctx.events, day))); // aynı gün ikinci yazı önerilmez
  const away = (row) => elsewhere(ctx, row.occ);
  const suggested = week.filter((row) => wanted.includes(row.occ.id)).sort((a, b) => away(a) - away(b));
  const todo = [...today.filter((row) => !row.done), ...suggested]; // ilk sıradaki, yapılacak ilk iştir
  const over = [...today, ...week].filter((row) => row.done && row.on === day);
  const rest = week.filter((row) => !wanted.includes(row.occ.id) && row.on !== day);
  const late = now >= at(day, '21:00');
  const pause = pauseEnd(ctx.log, day);
  const [due, fresh] = [queue.due.length, queue.fresh.length];
  const long = cardMinutes({ due, fresh }) > CARD_LIMIT;
  const sentences = Math.max(1, ctx.settings.sayPerDay - saidOn(ctx, day));
  const unasked = fewLeft(ready, ctx.events);
  const amount = {
    cards: long ? `${CARD_LIMIT} dakika yeter`
      : [due && `${due} tekrar`, fresh && `${fresh} yeni kelime`, `${cardMinutes({ due, fresh })} dakika`].filter(Boolean).join(', '),
    say: `${sentences} cümle, ${sentences} dakika`,
    listen: `${ctx.amounts.minutes.listen} dakika`,
  };
  const waitingFor = (row) => [
    row.nudge && `${row.nudge}.`,
    row.occ.task === 'cards' && queue.paused && 'Çok tekrar birikti, bugün yeni kelime yok.',
    row.occ.task === 'cards' && long && 'Kalan kartlar bekleyebilir.',
    late ? 'Gece yarısına kadar sayılır.' : null,
    row.short && shortHint(ctx, row.occ),
  ].filter(Boolean).join(' ');

  const doneBlock = (row) => h('section', { class: `block done${row.occ.id === finished ? ' turn' : ''}`, lang: 'en', 'data-task': row.occ.task },
    h('h2', null, taskOf(ctx, row.occ).en),
    h('p', null, row.minutes || answered ? doneText(row) : 'No cards today.'));

  const dailyBlock = (row, kind) => taskBlock(ctx, row.occ, { kind, text: amount[row.occ.task], hint: waitingFor(row) });
  const weeklyBlock = (row, kind) => taskBlock(ctx, row.occ, {
    kind, text: `${row.occ.day > day ? 'Bugün için öneri' : late ? 'Gece yarısına kadar sayılır' : 'Bugün son gün'}, ${lengthOf(ctx, row.occ)}`, hint: row.short && shortHint(ctx, row.occ),
  });

  const status = () => {
    if (pause) return h('p', null, `Mola: son gün ${dayLabel(pause)}`);
    if (!todo.length) return h('p', { lang: 'en' }, 'All done for today');
    if (todo.every((row) => row.occ.day > day)) return h('p', { lang: 'en' }, 'Daily tasks done');
    return h('p', null, late ? 'Son tarih geçti' : '21.00\'e kadar');
  };

  return screen(
    dayHead(day, status()),
    pause && block({ kind: 'next', title: 'Bugün görev yok', text: 'Çalışırsanız fazladan sayılır.', open: () => ctx.go('calis'), go: 'Çalış' }),
    missed && taskBlock(ctx, missed, { kind: 'missed', text: 'Son tarihi geçti, bitince kapanır.', hint: shortHint(ctx, missed) }),
    todo.map((row, i) => (suggested.includes(row) ? weeklyBlock : dailyBlock)(row, i || away(row) ? 'then' : 'next')),
    over.map(doneBlock),
    testBlock(ctx, day),
    rest.length > 0 && weekList(ctx, rest),
    isApart(ctx) && h('section', { class: 'block notice' }, h('h2', null, 'Cihazlar eşitlenmiyor'),
      h('p', null, ctx.synced.at ? `Son eşitleme: ${timeLabel(ctx.synced.at, now)}` : 'Henüz eşitlenmedi.'), h('a', { class: 'plain', href: '#/ayarlar' }, 'Nedenine bakın')),
    openApplications(exams, ctx.log, day).map((exam) => application(ctx, exam)),
    translateDue(ctx.events, day) && block({
      kind: 'notice', title: 'Yakaladıklarınızı çevirtin', text: `${waitingCaptures(ctx.events).length} cümle bekliyor.`, open: () => ctx.go('yakala/cevir'), go: 'Çevirt',
    }),
    unasked !== null && block({
      kind: 'notice', title: 'Yeni cümle isteyin', text: unasked ? `Hiç sorulmamış ${unasked} cümle kaldı.` : 'Bütün cümleler en az bir kez soruldu.', open: () => ctx.go('calis/say/iste'), go: 'İste',
    }),
    tipBlock(ofDay(tips, day)),
    h('a', { class: 'catch', href: '#/yakala' }, 'Bunu İngilizce nasıl derim?'));
}

const dayHead = (day, right) => h('header', { class: 'day' }, h('h1', null, `${dayLabel(day)} ${weekdayLabel(day)}`), right);

const taskOf = (ctx, occ) => ctx.log.tasks.find((t) => t.id === occ.task);
const elsewhere = (ctx, occ) => Boolean(taskOf(ctx, occ).pcOnly) && ctx.device === 'phone';

const doneText = ({ done, minutes }) => `${done === 'short' ? 'Done, short version.' : 'Done.'}${minutes ? ` ${minuteText(minutes)}.` : ''}`;

/** Haftalık görevin kalan süresi. */
function lengthOf(ctx, { task, day }) {
  const [sitting, minutes] = [sittingOf(ctx, task), ctx.amounts.minutes[task]];
  if (sitting === minutes) return `${minutes} dakika`;
  const left = writingsLeft(ctx.events, { minutes, sunday: day });
  return `${left === 1 ? '1 yazı kaldı' : `${left} yazı`}, ${left * sitting} dakika`;
}

/** Haftanın bugün önerilmeyen görevleri, her biri bir satır; önceki günlerde bitenler sonda. */
const weekList = (ctx, rows) => h('section', { class: 'block agenda' },
  h('header', null, h('h2', null, 'Bu hafta'), rows.some((row) => !row.done) && h('p', null, 'Pazar 21.00\'e kadar')),
  h('ul', null, [...rows].sort((a, b) => Boolean(a.done) - Boolean(b.done)).map((row) => {
    const { label, en } = taskOf(ctx, row.occ);
    const line = (props, name, text) => h('li', { 'data-task': row.occ.task, ...props }, name, h('span', null, text));
    if (row.done) return line({ lang: 'en' }, h('b', null, en), doneText(row));
    if (elsewhere(ctx, row.occ)) return line(null, h('b', null, label), 'Bilgisayarda');
    return line(null, h('button', { onclick: () => ctx.go(`calis/${row.occ.id}`) }, label), lengthOf(ctx, row.occ));
  })));

/** Telefonda da yapılabilen sesli görevin kısa sürümü kaydedilir, kayıt bilgisayardadır. */
function shortHint(ctx, occ) {
  const { short, voice, pcOnly } = taskOf(ctx, occ);
  return voice && !pcOnly && ctx.device === 'phone' ? `Kısa sürüm bilgisayarda yapılır: ${short}` : `Kısa sürüm yeter: ${short}`;
}

function taskBlock(ctx, occ, options) {
  const away = elsewhere(ctx, occ);
  return block({
    ...options, title: taskOf(ctx, occ).label, task: occ.task,
    text: away ? `${options.text} Bilgisayarda yapılır.`.replace(/(\d+ dakika) /, '$1. ') : options.text,
    open: away ? null : () => ctx.go(`calis/${occ.id}`),
  });
}

/** Günün ipucu; görev değildir, kaydı tutulmaz. */
const tipBlock = ({ tr, en }) => h('section', { class: 'block notice tip' }, h('h2', null, 'Gün içinde deneyin'), h('p', null, tr), h('p', { lang: 'en' }, en));

const application = (ctx, { id, label, until, late, url }) => h('section', { class: 'block notice' },
  h('h2', null, label), h('p', null, `${late ? 'Geç başvuru, son' : 'Son'} gün ${dayLabel(until)}`),
  h('div', { class: 'choices' },
    h('a', { class: 'plain', href: url, target: '_blank', rel: 'noopener' }, 'Resmî sayfa'),
    h('button', { class: 'outline', onclick: async () => { await ctx.record('applied', { exam: id }); ctx.go('bugun'); } }, 'Başvurdum')));
