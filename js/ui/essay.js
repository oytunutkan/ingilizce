// Yazma: yönerge solda, kâğıt sağda. Önce yalnızca nereye bakılacağı sorulur, kullanıcı metnini düzeltince doğrusu istenir.
// Sınav biçimindeki yazı kâğıda elle de yazılabilir; o zaman metni yapay zekâ fotoğraftan okur.
import { isBrief } from '../core/balance.js';
import { countWords, fixPrompt, hintPrompt, TEXT_MAX } from '../core/bridge.js';
import { dayOf } from '../core/dates.js';
import { levelOf } from '../core/level.js';
import { countSentences } from '../core/schedule.js';
import { briefly, markText, nextWriting, questionOf, writingsLeft } from '../core/write.js';
import { addWordButton } from './addword.js';
import { keepAwake } from './awake.js';
import { countdown, whileOpen, whileVisible } from './clock.js';
import { h, section, whileBusy } from './dom.js';
import { END_SHORT, fewSentences, mistakeList, paperView, paragraphs } from './parts.js';
import { CUT, forgetCode, pasteBox, reportNotes } from './paste.js';
import { besideView, finishView, minuteText, openSession, plural, screenOf } from './session.js';

const STATE = 'write';
const SENTENCES = 3;
const EMPTY = 'Önce metninizi yazın.';
/** Araç kullanılamayınca tek başına bakılacaklar; Türkçe konuşanların en sık yanlışlarından. */
const CHECKS = [
  'Her cümlede özne ve fiil var mı?',
  'Özne tekilse fiil de tekil mi? (he goes)',
  'Olayın zamanı ile fiillerin zamanı uyuşuyor mu?',
  'Tekil isimlerin önünde a, an ya da the var mı?',
  'Türkçeden kelime kelime çevirdiğiniz bir yer var mı?',
];

/**
 * Cihazda duran yarım yazı. `brief`: kısa haftada başlandı, daha az sözcük istenir. `hints` null ise araç kullanılamadı, metin tek başına düzeltiliyor; `partial`: ipuçlarının raporu yarım geldi.
 * @typedef {{id: string, step: 'write'|'hints'|'revise'|'fix', text: string, left: number, paper: boolean, brief?: boolean,
 *   hints?: {quote: string, tip: string}[]|null, partial?: boolean, revised?: string}} State
 */

const sized = (prompt, brief) => (brief ? briefly(prompt) : prompt);

/** @param {HTMLElement} el @param {any} ctx @param {{occ: string|null, signal: AbortSignal}} options */
export async function render(el, ctx, { occ, signal }) {
  const [prompts, kept] = await Promise.all([ctx.content.loadJson('write.json'), ctx.store.meta(STATE)]);
  const session = await openSession(ctx, { task: 'write', occ, signal });
  const steps = { write, hints: askHints, revise, fix: askFixes };
  const show = screenOf(el, signal);
  /** @type {State} */
  let state = prompts.some((x) => x.id === kept?.id) ? kept : blankPage();
  const keep = (more) => ctx.keep(STATE, state = { ...state, ...more });
  const prompt = () => sized(prompts.find((x) => x.id === state.id), state.brief);
  const place = () => (prompt().kind === 'iys' ? 'Yazma, İYS biçimi' : 'Yazma');

  function blankPage(after) {
    const { write: minutes } = ctx.amounts.minutes;
    const next = nextWriting({ prompts, events: ctx.events, day: dayOf(ctx.now()), after, minutes });
    const brief = isBrief(minutes);
    return { id: next.id, step: 'write', text: '', left: sized(next, brief).seconds * 1000, paper: false, brief };
  }

  async function turnTo(step, more) {
    session.tap();
    await keep({ ...more, step });
    await steps[step]();
  }

  /** İstemin adımından raporsuz çıkılır; kopyalanmış istem geçersiz kalır. */
  const leave = (task, step, more) => whileBusy(el, async () => {
    await forgetCode(ctx, task);
    await turnTo(step, more);
  });

  const sheet = (value, onInput, more) => h('textarea', { lang: 'en', autocomplete: 'off', maxlength: TEXT_MAX, ...more, oninput: () => {
    session.tap();
    onInput();
  } }, value);
  const alert = () => h('p', { role: 'alert', class: 'problem' });

  function write() {
    const { kind, seconds } = prompt();
    const count = h('p', { class: 'count' });
    const late = h('p', { role: 'status' });
    const problem = alert();
    const page = sheet(state.text, () => { save(); refresh(); }, { spellcheck: 'false' });
    const turnPage = h('button', { class: 'outline', onclick: () => restart({ paper: !state.paper }) }, state.paper ? 'Burada yazacağım' : 'Kâğıda yazacağım');
    const choices = h('div', { class: 'pair' }, kind === 'iys' && turnPage,
      h('button', { class: 'plain', onclick: () => restart({ ...blankPage(state.id), paper: state.paper }) }, 'Başka yönerge')); // yazmaya başlayınca kalkar
    const forgotten = () => clock.left <= -seconds * 1000; // açık unutulan sayfa saatlerce sayılmaz, ekranı da açık tutmaz
    const clock = countdown(ctx, { left: state.left, past: true, signal, onTick: (left) => {
      if (left <= 0) timeUp();
      if (forgotten()) letDim();
    } });
    const letDim = state.paper ? keepAwake(signal) : () => {};
    if (state.paper) clock.el.className = 'huge'; // kâğıtta çalışırken uzaktan okunur

    function refresh() {
      count.textContent = `${countWords(page.value)} kelime`;
      problem.textContent = '';
      choices.hidden = page.value !== '';
    }
    const wasOver = state.left <= 0; // önceden dolan süre yeniden duyurulmaz
    function timeUp() {
      if (late.textContent) return;
      late.textContent = 'Süre doldu, yazmayı sürdürebilirsiniz.';
      if (state.paper && !wasOver) ctx.speak('Time is up.');
    }
    function save() {
      if (!forgotten()) session.tap(state.paper ? { max: seconds * 1000 } : undefined); // kâğıda yazarken ekran kapalı durabilir
      return keep({ text: page.value, left: clock.left });
    }
    const close = () => {
      clock.end();
      letDim();
    };
    const restart = (more) => whileBusy(el, async () => {
      close();
      await turnTo('write', { left: clock.left, ...more });
    });
    const complain = (text) => {
      problem.textContent = text;
      page.focus();
    };

    const submit = () => whileBusy(el, async () => {
      const text = page.value.trim();
      if (!state.paper && !text) return complain(EMPTY);
      close();
      await turnTo('hints', { text, left: clock.left });
    });
    const endShort = () => whileBusy(el, async () => {
      const text = page.value.trim();
      if (countSentences(text) < SENTENCES) return complain(fewSentences('üç'));
      clock.end();
      session.tap();
      await ctx.record('write', { id: state.id, kind, text, revised: null, better: null, paper: false });
      await session.finish('short');
      await ctx.keep(STATE, null);
      show(finishView(ctx, { text: 'Three sentences are enough this time.' }));
    });

    show(paperView(ctx, {
      head: [place(), !state.paper && clock.el], ask: paragraphs(questionOf(prompt())),
      body: state.paper
        ? [h('p', { class: 'lead' }, 'Kâğıda elle yazın, sınavda da böyle yazılır. Bitince fotoğrafını bir yapay zekâ okur.'), clock.el, late, choices]
        : [h('label', null, 'Metniniz', page), h('div', { class: 'pair' }, count, late), problem,
          session.canEndShort() && h('div', { class: 'pair' }, h('p', null, 'Vaktiniz yoksa üç cümle de yeter.'), h('button', { class: 'outline', onclick: endShort }, END_SHORT)), choices],
      action: 'Yazdım', onNext: submit,
    }));
    refresh();
    if (!state.paper) page.focus();
    save();
    (state.paper ? whileOpen : whileVisible)(clock, { signal, save });
  }

  /** Metin solda, yapay zekâdan istenen sağda. */
  const beside = (text, ...work) => show(besideView(ctx, place(), text, ...work));
  const written = (...pieces) => h('div', { class: 'written' }, pieces);
  const level = () => levelOf(ctx.events, 'writing');

  async function askHints() {
    const { text, paper } = state;
    beside(written(paper ? questionOf(prompt()) : text),
      h('h1', null, 'Önce ipucu'), h('p', { class: 'lead' }, 'Araç doğrusunu söylemez, nereye bakacağınızı gösterir. Önce siz düzeltirsiniz.'),
      await pasteBox(el, ctx, {
        task: 'write-hints', direct: !paper, // fotoğraf uygulamadan gönderilemez
        prompt: (code) => hintPrompt({ code, question: questionOf(prompt()), text: paper ? null : text, level: level() }),
        hint: paper ? 'İstemi gönderin. Sonra aynı sohbeti telefonunuzdaki uygulamada açıp kâğıdın fotoğrafını ekleyin.' : undefined,
        giveUp: { label: 'Araç kullanamıyorum', run: () => leave('write-hints', 'revise', { hints: null, text: paper ? '' : text, revised: paper ? '' : text }) },
        onCopy: session.tap,
        onReport: async ({ text: read, hints }, partial) => {
          if (paper && !read) return 'Raporda yazınızın metni yok. Fotoğrafı ekleyip raporu yeniden isteyin.';
          const first = paper ? read : text;
          await turnTo('revise', { text: first, revised: first, hints, partial });
        },
      }), h('button', { class: 'plain', onclick: () => leave('write-hints', 'write') }, 'Yazmaya dön'));
  }

  function revise() {
    const { text, hints, revised, paper, partial } = state;
    const problem = alert();
    const count = h('p', { class: 'count' });
    const page = sheet(revised, () => { keep({ revised: page.value }); refresh(); }, { spellcheck: 'true' });
    const refresh = () => {
      count.textContent = `${countWords(page.value)} kelime`;
      problem.textContent = '';
    };
    const { marked, panel } = hintsOf(text, hints ?? []);
    const askInstead = () => whileBusy(el, () => {
      const now = page.value.trim();
      return turnTo('hints', { text: now || text, paper: paper && !now }); // düzeltilmiş hâli sorulur
    });
    let asked = false;

    const submit = () => whileBusy(el, async () => {
      const now = page.value.trim();
      const same = hints?.length > 0 && now === text;
      if (!now || (same && !asked)) {
        asked = same;
        problem.textContent = now ? 'Metni değiştirmediniz. Bir ipucunu deneyin ya da yeniden "Düzelttim" deyin.' : EMPTY;
        page.focus();
        return;
      }
      if (hints) return turnTo('fix', { revised: now });
      session.tap();
      await keep({ revised: now });
      await finish(null);
    });

    show(paperView(ctx, {
      head: [place()],
      ask: text ? [h('p', { class: 'tag' }, 'Your first version'), marked] : paragraphs(questionOf(prompt())),
      body: [
        partial && h('p', null, CUT),
        hints ? panel || h('p', { class: 'lead' }, partial ? 'İpuçları okunamadı. Metninizi kendiniz bir kez gözden geçirin, doğrusu sonraki adımda gelir.' : 'Düzeltilecek bir yer bulunmadı. Metni olduğu gibi gönderebilirsiniz.') : checklist(),
        paper && h('p', null, hints ? 'Fotoğraftan yanlış okunan sözcükleri de düzeltin.' : 'Kâğıttaki yazınızı düzelterek buraya geçirin.'),
        h('label', null, 'Metniniz', page), count, problem,
        !hints && h('button', { class: 'plain', onclick: askInstead }, 'İpucu isteyeceğim'),
      ],
      action: 'Düzelttim', onNext: submit,
    }));
    refresh();
  }

  const checklist = () => h('div', { class: 'tips' }, h('h2', null, 'Metninize şunları sorun'), h('ul', null, CHECKS.map((line) => h('li', null, line))));

  /** Metin, işaretli yerleriyle; ve o an açık olan ipucu. @param {string} text @param {{quote: string, tip: string}[]} hints */
  function hintsOf(text, hints) {
    let current;
    const title = h('h2');
    const quote = h('p', { class: 'quote', lang: 'en' });
    const tip = h('p');
    const turn = (by, name) => h('button', { class: 'plain', onclick: () => open((current + by + hints.length) % hints.length) }, name);
    const panel = h('div', { class: 'tips' },
      h('header', null, title, hints.length > 1 && h('div', { class: 'pair' }, turn(-1, 'Önceki'), turn(1, 'Sonraki'))),
      h('div', { role: 'status' }, quote, tip));
    const pieces = markText(text, hints).map(({ text: words, hint }) => (hint === undefined ? words
      : h('mark', { role: 'button', tabindex: 0, 'data-hint': hint, onclick: () => open(hint), onkeydown: (event) => {
        if (![' ', 'Enter'].includes(event.key)) return;
        event.preventDefault();
        open(hint);
      } }, words)));
    const marks = pieces.filter((piece) => typeof piece !== 'string');

    function draw(hint) {
      current = hint;
      title.textContent = `İpucu ${hint + 1} / ${hints.length}`;
      quote.textContent = hints[hint].quote;
      tip.textContent = hints[hint].tip;
      for (const mark of marks) mark.setAttribute('aria-pressed', String(mark.dataset.hint === String(hint)));
    }
    function open(hint) {
      session.tap();
      draw(hint);
      marks.find((mark) => mark.dataset.hint === String(hint))?.scrollIntoView({ block: 'nearest' });
      panel.scrollIntoView({ block: 'nearest' }); // dar pencerede metnin altındadır, metin yukarıda kalır
    }
    if (hints.length) draw(0);
    return { marked: written(pieces), panel: hints.length > 0 && panel };
  }

  async function askFixes() {
    const { text, revised, paper } = state;
    beside(written(revised),
      h('h1', null, 'Şimdi doğrusu'), h('p', { class: 'lead' }, 'Araç iki metninizi karşılaştırır, kalan yanlışların doğrusunu ve daha doğal bir hâlini yazar.'),
      await pasteBox(el, ctx, {
        task: 'write',
        prompt: (code) => fixPrompt({ code, question: questionOf(prompt()), text, revised, level: level(), paper }),
        giveUp: { label: 'Düzeltmesiz bitir', run: () => whileBusy(el, () => finish(null)) },
        onCopy: session.tap,
        onReport: finish,
      }), h('button', { class: 'plain', onclick: () => leave('write', 'revise') }, 'Metne dön'));
  }

  /** @param {{errors: import('../core/mistakes.js').Mistake[], better: string|null, good: string|null}|null} report araç kullanılmadıysa null @param {boolean} [partial] */
  async function finish(report, partial) {
    const { errors = [], better = null, good = null } = report ?? {};
    const { id, text, revised, paper } = state;
    session.tap();
    const another = session.goal !== null && writingsLeft(ctx.events, { minutes: ctx.amounts.minutes.write, sunday: session.goal.split('@')[1] }) > 1;
    await ctx.record('write', { id, kind: prompt().kind, text: text || revised, revised, better, paper });
    if (errors.length) await ctx.record('mistakes', { from: 'write', items: errors });
    await session.finish(!another ? 'full' : session.canEndShort() ? 'short' : 'extra'); // iki yazılık haftanın ilki görevi ancak son gün bitirir
    const open = session.goal !== null;
    await forgetCode(ctx, 'write');
    await ctx.keep(STATE, null);

    const has = (version, quote) => markText(version, [{ quote }]).some((x) => x.hint === 0);
    const rows = errors.map((error) => ({ ...error, note: has(text, error.said) && !has(revised, error.said) ? 'Siz düzelttiniz' : undefined }));
    const version = (title, body) => h('div', null, h('h3', null, title), h('p', { lang: 'en' }, body));
    show(finishView(ctx, {
      text: `${plural(countWords(revised), 'word')}, ${minuteText(session.minutes)}.`,
      notes: [good, ...reportNotes(report && { errors, partial }), open && 'Bu hafta bir yazı daha var.'],
      actions: [addWordButton(ctx), open && h('button', { class: 'outline', onclick: () => ctx.go('calis/write') }, 'İkinci yazı')],
      more: [rows.length > 0 && section('Hatalarınız', mistakeList(rows)),
        better && section('Karşılaştırın', h('div', { class: 'versions' }, version('Sizin metniniz', revised), version('Daha doğal hâli', better)))],
    }));
  }

  await steps[state.step]();
}
