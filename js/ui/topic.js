// Konu seçimi: üç öneri, sonraki öneriler ve kullanıcının kendi konusu. Sohbet ve anlatım paylaşır.
import { levelOf } from '../core/level.js';
import { INTERESTS, suggestTopics, usedTopics } from '../core/topics.js';
import { block, h, popup, textField, typedIn, whileBusy } from './dom.js';
import { half } from './session.js';

const OWN_MAX = 120;

/** Konu ve değinilecek noktalar, okunmak için. @param {import('../core/topics.js').Topic} topic */
export const topicText = ({ kind, en, points }) => [kind === 'role' && h('p', { class: 'tag' }, 'Role play'), h('h1', null, en),
  points.length > 0 && h('ul', { class: 'points' }, points.map((point) => h('li', null, point)))];

/** Aynısı, konuşurken göz atmak için. @param {import('../core/topics.js').Topic} topic */
export const topicLines = ({ en, points }) => [en, ...points].map((line) => h('p', null, line));

/** İlgi alanları; her işaret hemen kaydedilir. @param {any} ctx @param {() => void} [onChange] */
export function interestPicks(ctx, onChange = () => {}) {
  const box = h('fieldset', { class: 'picks', 'aria-label': 'İlgi alanları', onchange: async () => {
    await ctx.record('setting', { key: 'interests', value: [...box.querySelectorAll(':checked')].map((x) => x.value) });
    onChange();
  } }, Object.entries(INTERESTS).map(([value, name]) => h('label', null, h('input', { type: 'checkbox', value, checked: ctx.settings.interests.includes(value) }), name)));
  return box;
}

/**
 * @param {any} ctx
 * @param {{kinds: ('talk'|'role')[], onPick: (topic: import('../core/topics.js').Topic) => any, body?: any[], actions?: any[]}} options
 *   `body` başlığın, `actions` düğmelerin altına eklenir
 * @returns {Promise<HTMLElement>}
 */
export async function topicPicker(ctx, { kinds, onPick, body, actions }) {
  const topics = await ctx.content.loadJson('topics.json');
  const chosen = () => ctx.events.some((e) => e.type === 'setting' && e.data.key === 'interests');
  const asks = !chosen();
  const level = levelOf(ctx.events, 'speaking');
  let page = 0;

  const pick = (topic) => whileBusy(el, async () => {
    if (!chosen()) await ctx.record('setting', { key: 'interests', value: [] }); // seçmeden geçti, bir daha sorulmaz
    await onPick(topic);
  });
  const ownTopic = () => popup(el, 'Kendi konunuz', (close) => {
    const form = h('form', { onsubmit: (event) => {
      event.preventDefault();
      const { en } = typedIn(form);
      if (!en) return;
      close();
      pick({ id: null, kind: 'talk', topic: 'general', level: 'B1', tags: [], en, tr: '', points: [] });
    } },
    textField({ name: 'en', label: 'Konu' }, { maxlength: OWN_MAX, required: true }),
    h('p', null, 'İngilizce ya da Türkçe yazabilirsiniz.'),
    h('button', { class: 'solid' }, 'Bu konuyla başla'),
    h('button', { type: 'button', class: 'plain', onclick: close }, 'Vazgeç'));
    return form;
  });

  const list = h('div', { class: 'topics' });
  const draw = () => list.replaceChildren(...suggestTopics({ topics, used: usedTopics(ctx.events), interests: ctx.settings.interests, csShare: ctx.settings.csShare, level, kinds, page })
    .map((topic) => block({ kind: 'topic', title: h('span', { lang: 'en' }, topic.en), text: topic.tr, hint: topic.kind === 'role' && 'Canlandırma', open: () => pick(topic), go: 'Seç' })));
  const turnTo = (next) => {
    page = next;
    draw();
  };

  const el = h('div', { class: 'picker' }, half('tr', h('h1', null, 'Konunuzu seçin'), body), list, half('tr',
    h('div', { class: 'pair' },
      h('button', { class: 'outline', onclick: () => turnTo(page + 1) }, 'Başka konular'),
      h('button', { class: 'outline', onclick: ownTopic }, 'Kendi konum'), actions),
    asks && [h('p', null, 'İlgi alanlarınızı işaretleyin, öneriler ona göre değişir. Sonra Ayarlar\'dan değiştirebilirsiniz.'), interestPicks(ctx, () => turnTo(0))]));
  draw();
  return el;
}
