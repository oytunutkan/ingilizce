// İYS denemesi: ODTÜ'nün resmî bir örneğiyle süreli çalışma. Sorular ODTÜ'nün dosyalarındadır; burada adımlar, saat ve puan durur.
import { minutesOf } from '../core/effort.js';
import { nextSet } from '../core/practice.js';
import { addWordButton } from './addword.js';
import { countdown } from './clock.js';
import { h, typedIn, whileBusy } from './dom.js';
import { ownWork, recordPractice, scoreText, shortWeek } from './practice.js';
import { finishView, half, openSession, sessionHead } from './session.js';

const SHORT_MS = 10 * 60_000;
/** Cihazda duran {set, left, since, from}. `since` doluysa saat uygulama kapalıyken de işler; `from` önceki kısa haftanın bıraktığı yer, o zamana kadarki süre bu haftaya sayılmaz. */
const STATE = 'iys-test';

/** @param {HTMLElement} el @param {any} ctx @param {{occ: string|null, signal: AbortSignal}} options */
export async function render(el, ctx, { occ, signal }) {
  const { sessions } = await ctx.content.loadJson('practice/iys.json');
  await open(occ);

  async function open(goal) {
    const id = nextSet(ctx.events, 'iys', sessions.map((s) => s.id));
    const { title, minutes, total, link, document: page, folders, steps } = sessions.find((s) => s.id === id);
    const full = minutes * 60_000;
    const kept = await ctx.store.meta(STATE);
    const { left, since, from = full } = kept?.set === id ? kept : { left: full, since: null };
    const session = await openSession(ctx, { task: 'iys', occ: goal, signal });
    const brief = shortWeek(ctx, session, 'iys');
    if (signal.aborted) return;

    const clock = countdown(ctx, { left, since, signal, onTick: refresh });
    clock.el.className = 'huge'; // kâğıtta çalışırken uzaktan okunur
    const controls = h('div', { class: 'choices' });
    let timeUp = clock.left <= 0; // uygulama kapalıyken dolduysa duyurulmaz
    let shown;

    const keep = (state) => ctx.keep(STATE, { set: id, from, ...state });
    const spent = () => Math.max(0.1, Math.min(minutes, minutesOf(from - clock.left)));

    async function turn(action) {
      action();
      await keep({ left: clock.left, since: clock.since });
      refresh();
    }

    async function restart() {
      clock.end();
      await keep({ left: full, since: ctx.now(), from: full });
      await open(goal);
    }

    /** Saatle değişen düğmeler; yazılmakta olan puana dokunulmaz. */
    function refresh() {
      if (clock.left <= 0 && !timeUp) {
        timeUp = true;
        ctx.speak('Time is up.');
      }
      const enough = (brief || session.canEndShort()) && from - clock.left >= SHORT_MS;
      const now = [timeUp, clock.running, enough].join();
      if (now === shown) return;
      shown = now;
      const button = (name, action) => h('button', { type: 'button', class: 'outline', onclick: action }, name);
      controls.replaceChildren(...[
        timeUp && h('p', { class: 'lead', role: 'status' }, 'Süre doldu.'),
        timeUp ? button('Süreyi yeniden başlat', restart)
          : clock.running ? button('Süreyi durdur', () => turn(clock.stop)) : button('Süreyi sürdür', () => turn(clock.start)),
        enough && button(brief ? 'Bu haftalık yeter' : 'Kısa sürümü bitir', endShort),
      ].filter(Boolean));
    }

    const endShort = () => whileBusy(el, async () => {
      clock.end();
      await session.finish(brief ? 'full' : 'short', spent());
      await ctx.keep(STATE, brief ? { set: id, left: clock.left, since: null, from: clock.left } : null);
      ctx.go('bugun');
    });

    const finish = (right) => whileBusy(el, async () => {
      clock.end();
      const result = { exam: 'iys', set: id, right, total, minutes: spent() };
      await recordPractice(ctx, session, 'full', result);
      await ctx.keep(STATE, null);
      el.replaceChildren(finishView(ctx, {
        text: scoreText(result),
        actions: [addWordButton(ctx), h('button', { class: 'outline', onclick: () => open(null) }, 'Bir oturum daha')],
      }));
    });

    const start = async () => {
      await turn(clock.start);
      draw(true);
    };

    const score = () => h('form', { class: 'score', onsubmit: (event) => { event.preventDefault(); finish(total && Number(typedIn(event.target).right)); } },
      total && h('label', null, 'Doğru sayısı', h('input', { name: 'right', type: 'number', inputmode: 'numeric', min: 0, max: total, required: true })),
      h('button', { class: 'solid' }, 'Bitti'));

    const draw = (started) => el.replaceChildren(h('div', { class: 'study official' },
      sessionHead(ctx, 'İYS denemesi'),
      half('tr',
        h('h1', null, title),
        h('p', { class: 'lead' }, `${minutes} dakika${total ? `, ${total} soru` : ''}`),
        brief ? h('p', null, 'Haftanız kısa: 10 dakika yeter, kalanı sonraki haftaya durur.')
          : session.canEndShort() && h('p', null, 'Vaktiniz yoksa 10 dakika da yeter.'),
        h('p', null, 'Dosyalar ODTÜ\'nün sayfasında, ', h('a', { href: link, target: '_blank', rel: 'noopener' }, page), ' başlığında. İndirdiyseniz klasörü: ', folders.join(', '), '.'),
        clock.el,
        started ? [controls, score()] : [h('button', { class: 'solid', onclick: start }, 'Süreyi başlat'), ownWork(el, ctx, { exam: 'iys', session })]),
      h('div', { class: 'page' }, h('ol', { class: 'steps' }, steps.map((step) => h('li', null, h('p', null, step)))), addWordButton(ctx))));

    refresh();
    draw(clock.running || clock.left < full);
  }
}
