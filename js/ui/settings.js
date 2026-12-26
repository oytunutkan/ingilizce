// Ayarlar. Her bölüm kendi kutusunu çizer; biri değişince öbürlerinde yazılanlar kaybolmaz.
import { dayLabel, dayOf, rangeLabel } from '../core/dates.js';
import { settingsFrom } from '../core/events.js';
import { LEVELS, levelsFrom, PARTS } from '../core/level.js';
import { pauseError } from '../core/schedule.js';
import { installed } from '../io/sounds.js';
import { backupSection } from './backup.js';
import { connectionSection, renderSetup } from './connect.js';
import { h, section, typedIn, whileBusy } from './dom.js';
import { geminiSection } from './gemini.js';
import { soundsAhead } from './listen.js';
import { movedLine, SECTIONS as SKILLS } from './parts.js';
import { interestPicks } from './topic.js';

const SECTIONS = [connectionSection, geminiSection, amountSection, topicSection, voiceSection, pauseSection, examSection, levelSection, backupSection, deviceSection, versionSection];

const HOURS = [6, 5, 4, 3].map((hours) => [hours, `${hours} saat`]);
const WORDS = [5, 10, 15, 20, 25, 30];
const SENTENCES = [3, 5, 8, 10, 15, 20];
const CS_SHARES = [0, 10, 20, 35, 50].map((share) => [share, `%${share}`]);
const SPEEDS = [[0.8, 'Yavaş'], [0.95, 'Normal'], [1.1, 'Hızlı']];
const SAMPLE = 'This is how your cards will sound.';

/** @param {HTMLElement} el @param {any} ctx @param {{args: string[], signal: AbortSignal}} options */
export async function render(el, ctx, { args: [page], signal }) {
  if (page === 'esitleme') return renderSetup(el, ctx);
  const sections = await Promise.all(SECTIONS.map((make) => make(ctx, signal)));
  el.append(h('div', { class: 'sections' }, h('header', { class: 'day' }, h('h1', null, 'Ayarlar')), sections));
}

/** Kayıtlardan çizilen parça; öbür cihazdan kayıt gelince ya da yedek geri yüklenince yenilenir. @param {any} ctx @param {AbortSignal} signal @param {() => any[]} make */
function live(ctx, signal, make) {
  const box = h('div', { class: 'body' });
  const controls = () => [...box.querySelectorAll('button, select, input')];
  const draw = () => {
    const focused = controls().indexOf(document.activeElement);
    box.replaceChildren(h('div', { class: 'body' }, make()));
    controls()[focused]?.focus(); // klavyeyle gezen, yerini kaybetmez
  };
  ctx.changes.addEventListener('arrived', draw, { signal });
  draw();
  return { box, draw };
}

/** @param {string} label @param {[any, any][]} options değer ve ad @param {any} chosen @param {(value: string) => void} onPick */
const select = (label, options, chosen, onPick) => h('label', null, label, h('select', { onchange: (event) => onPick(event.target.value) },
  options.map(([value, name]) => h('option', { value, selected: value === chosen }, name))));

const setting = (ctx, key, value) => ctx.record('setting', { key, value });

function amountSection(ctx, signal) {
  const change = async (key, value) => {
    await setting(ctx, key, value === '' ? null : Number(value));
    draw(); // süre değişince uygulamanın ayarladığı sayılar da değişir
  };
  const amount = (label, key, list) => select(label, [['', `Uygulama ayarlasın (${ctx.amounts[key]})`], ...list.map((n) => [n, n])],
    settingsFrom(ctx.events)[key] ?? '', (value) => change(key, value));
  const { box, draw } = live(ctx, signal, () => [
    h('div', { class: 'choices' }, select('Haftalık süre', HOURS, ctx.settings.weekHours, (value) => change('weekHours', value)),
      amount('Günde yeni kelime', 'newPerDay', WORDS), amount('Günde cümle', 'sayPerDay', SENTENCES)),
    movedLine(ctx)]);
  return section('Çalışma süresi', h('p', null, 'Görevler bu süreye göre kısalır. Daha çok vaktiniz varsa Çalış\'tan devam edin, fazlası da sayılır.'), box,
    h('p', null, 'Her yeni kelime, ilerideki tekrarlarıyla birlikte günde yaklaşık bir dakika ekler. Her cümle de bir dakika sürer.'));
}

function topicSection(ctx, signal) {
  const { box } = live(ctx, signal, () => [interestPicks(ctx),
    h('div', { class: 'choices' }, select('Bilgisayar mühendisliği payı', CS_SHARES, ctx.settings.csShare, (value) => setting(ctx, 'csShare', Number(value))))]);
  return section('İlgi alanları', h('p', null, 'Konuşma konuları bunlara göre önerilir.'), box);
}

function voiceSection(ctx, signal) {
  const listen = () => ctx.speak(SAMPLE);
  const change = async (key, value) => {
    await setting(ctx, key, value);
    draw();
    listen();
  };
  const accent = (voice, name) => h('button', { class: 'outline', 'aria-pressed': String(ctx.settings.voice === voice), onclick: () => change('voice', voice) }, name);
  const { box, draw } = live(ctx, signal, () => [h('div', { class: 'choices' },
    accent('en-US', 'Amerikan'), accent('en-GB', 'İngiliz'),
    select('Hız', SPEEDS, ctx.settings.rate, (value) => change('rate', Number(value))),
    h('button', { class: 'outline low', onclick: listen }, 'Dinle'))]);
  return section('İngilizce ses', box);
}

function pauseSection(ctx, signal) {
  const today = () => dayOf(ctx.now());
  const problem = h('p', { role: 'alert', class: 'problem' });
  const end = async (data) => {
    await ctx.record('unpause', data);
    draw();
  };
  const { box, draw } = live(ctx, signal, () => ctx.log.pauses.filter((pause) => pause.to >= today()).map(({ from, to }) => h('div', { class: 'pair' },
    h('p', { class: 'lead' }, rangeLabel(from, to)),
    from <= today() ? h('button', { class: 'plain', onclick: () => end({ from: today(), to }) }, 'Molayı bitir')
      : h('button', { class: 'plain', onclick: () => end({ from, to }) }, 'Molayı sil'))));

  const save = async () => {
    const { from, to } = typedIn(form);
    const error = from < today() ? 'Mola bugünden önce başlayamaz.' : pauseError(ctx.log, from, to);
    problem.textContent = error ?? '';
    if (error) return;
    await ctx.record('pause', { from, to });
    form.reset();
    draw();
  };
  const date = (name, label) => h('label', null, label, h('input', { type: 'date', name, required: true }));
  const form = h('form', { onsubmit: (event) => { event.preventDefault(); whileBusy(form, save); } },
    h('div', { class: 'choices' }, date('from', 'İlk gün'), date('to', 'Son gün')), problem,
    h('button', { class: 'outline' }, 'Molayı kaydet'));
  return section('Mola', h('p', null, 'O günlerde görev, kilit ve mail olmaz; en az dört günü mola olan haftanın haftalık görevleri de istenmez. Sekiz haftada en çok 14 gün mola verebilirsiniz.'), box, form);
}

/** Son günü geçmemiş başvurular; hiçbiri kalmadıysa bölüm yoktur. */
async function examSection(ctx, signal) {
  const exams = await ctx.content.loadJson('exams.json').catch(() => []);
  const coming = exams.filter((exam) => dayOf(ctx.now()) <= (exam.late ?? exam.close));
  if (!coming.length) return null;
  const toggle = async (exam, applied) => {
    await ctx.record('applied', applied ? { exam, undo: true } : { exam });
    draw();
  };
  const { box, draw } = live(ctx, signal, () => [h('ul', { class: 'rows' }, coming.map(({ id, label, open, close, late, url }) => {
    const applied = ctx.log.applied.has(id);
    return h('li', null,
      h('div', null, h('h3', null, label), h('p', null, `${rangeLabel(open, close)}${late ? `, geç başvuru ${dayLabel(late)}` : ''}`),
        h('a', { class: 'plain', href: url, target: '_blank', rel: 'noopener' }, 'Resmî sayfa')),
      h('button', { class: 'outline', 'aria-pressed': String(applied), onclick: () => toggle(id, applied) }, 'Başvurdum'));
  }))]);
  return section('Sınav başvuruları', box);
}

function levelSection(ctx, signal) {
  const choose = async (part, level) => {
    await ctx.record('level_manual', { part, level });
    draw(); // "Ölçülmedi" listeden kalkar
  };
  const { box, draw } = live(ctx, signal, () => {
    const levels = levelsFrom(ctx.events);
    return [h('div', { class: 'choices' }, PARTS.map((part) => select(SKILLS[part].name,
      [...(levels[part] ? [] : [['', 'Ölçülmedi']]), ...LEVELS.map((level) => [level, level])], levels[part]?.level ?? '',
      (level) => choose(part, level))))];
  });
  return section('Seviyeler',
    h('p', null, 'Bir sonuç size uymuyorsa elle değiştirin. Kelime seviyesi, yeni kartların hangi listeden geleceğini de belirler. Sonraki sınavın sonucu buradaki seçimin yerine geçer.'), box);
}

function deviceSection(ctx) {
  const choice = (device, name) => h('button', { class: 'outline', 'aria-pressed': String(ctx.device === device), onclick: async () => {
    ctx.device = device;
    await ctx.store.setMeta('device', device);
    ctx.go('ayarlar');
  } }, name);
  return section('Bu cihaz',
    h('p', null, 'Yazma ve ses kaydı isteyen görevler bilgisayarda açılır. Kaçan haftalık görev yalnızca bilgisayarda öne geçer.'),
    h('div', { class: 'choices' }, choice('phone', 'Telefon'), choice('pc', 'Bilgisayar')));
}

/** İnternet yokken arka arkaya yapılabilecek dinlemelerin sayısı. */
async function listeningsLine(ctx, { ready }) {
  const sittings = await soundsAhead(ctx).catch(() => []);
  const missing = sittings.findIndex((names) => !names.every((name) => ready.includes(name)));
  const count = missing < 0 ? sittings.length : missing;
  if (!sittings.length) return '';
  return count ? ` Sıradaki ${count} dinleme bu cihazda hazır.` : ' Sıradaki dinlemeler henüz inmedi.';
}

async function versionSection(ctx) {
  const state = await installed();
  const sounds = state ? `${state.audio.total ? ` Sınav sesleri: ${state.audio.total - state.audio.missing} / ${state.audio.total} indi.` : ''}${await listeningsLine(ctx, state.audio)}` : '';
  const out = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
  return section('Sürüm', h('p', null, state ? `${state.version}.${sounds}` : 'Henüz internetsiz açılmıyor. İnternete bağlıyken uygulamayı kapatıp yeniden açın.'),
    h('details', null, h('summary', null, 'Kaynaklar ve lisanslar'),
      h('p', null, 'Kelimelerin seçimi: ', out('https://www.newgeneralservicelist.com', 'New General Service List 1.2 ve New Academic Word List 1.2'),
        ' (Browne, Culligan ve Phillips), ', out('https://creativecommons.org/licenses/by-sa/4.0/deed.tr', 'CC BY-SA 4.0'),
        '. Kelimeler gruplara bölündü. Türkçe karşılıkları ve örnekleri bu uygulama için yapay zekâ yazdı, onlar da aynı lisansladır.'),
      h('p', null, 'Dinleme kayıtlarını yapay bir ses okuyor: Kokoro-82M, Apache License 2.0.'),
      h('p', null, 'Yazı tipi: Familjen Grotesk, SIL Open Font License 1.1.')));
}
