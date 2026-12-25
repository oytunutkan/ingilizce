// Ayarlar > Gemini anahtarı ve Gemini cevap vermeyince söylenenler. Rapor kutusundaki düğmesi paste.js'tedir.
import { isAiKey, setAiKey } from '../io/gemini.js';
import { PROBLEMS } from './connect.js';
import { h, section, whileBusy } from './dom.js';

const KEYS_PAGE = 'https://aistudio.google.com/apikey';
const ELSEWHERE = 'ya da istemi başka bir araçta kullanın.';
const TROUBLES = {
  offline: 'İnternet yok ya da Google cevap vermiyor. İnternete bağlanınca yeniden deneyin.',
  ai: `Gemini şu anda cevap vermiyor. Biraz sonra yeniden deneyin ${ELSEWHERE}`,
  'ai-limit': `Gemini'nin ücretsiz sınırı şimdilik doldu. Yarın yeniden deneyin ${ELSEWHERE}`,
  'ai-key': `Google, Gemini anahtarınızı artık kabul etmiyor. Ayarlar > Gemini anahtarı bölümünden yenisini ekleyin ${ELSEWHERE}`,
  'ai-none': `Gemini anahtarı kaldırılmış. Ayarlar > Gemini anahtarı bölümünden yeniden ekleyin ${ELSEWHERE}`,
};
/** Gemini'den cevap alınamadığında ne oldu, ne yapılmalı? @param {string} code */
export const troubleOf = (code) => TROUBLES[code] ?? PROBLEMS[code] ?? TROUBLES.ai;

const WHY = 'Yazı düzeltmelerini ve çevirileri kopyalayıp yapıştırmadan, tek düğmeyle Gemini\'ye yaptırabilirsiniz. İsteğe bağlıdır, ücretsizdir.';
const PRIVACY = 'Ücretsiz katmanda gönderdiğiniz metinleri Google ürünlerini geliştirmek için kullanabilir, insanlar da okuyabilir. Kimlik ve sağlık gibi özel bilgileri yazmayın. Anahtar yalnızca kendi Google betiğinizde durur.';
const REFUSED = 'Google bu anahtarı kabul etmedi. Tamamını kopyaladığınıza bakın. Yeni anahtarın çalışmaya başlaması bir dakika sürebilir, biraz sonra yeniden kaydedin.';
const NOT_A_KEY = 'Bu bir Gemini anahtarına benzemiyor. Anahtarın tamamını kopyalayın.';

/** Ayarlar'daki bölüm; anahtar öbür cihazda eklenip kaldırılınca da yenilenir. @param {any} ctx @param {AbortSignal} signal @returns {Promise<HTMLElement>} */
export async function geminiSection(ctx, signal) {
  const body = h('div', { class: 'body' });
  let shown;
  async function draw() {
    const link = await ctx.store.meta('link');
    const state = link ? String(ctx.synced?.ai) : 'separate';
    if (state === shown) return; // yazılmakta olan anahtar kaybolmasın
    shown = state;
    body.replaceChildren(...VIEWS[state](ctx, link));
  }
  ctx.changes.addEventListener('synced', draw, { signal });
  await draw();
  return section('Gemini anahtarı', body);
}

const text = (content) => h('p', null, content);

/** `ctx.synced.ai`: true ve false Google tarafının cevabıdır, null eski betik, undefined henüz sorulmadı. */
const VIEWS = {
  separate: () => [text(`${WHY} Önce eşitlemeyi kurun.`)],
  undefined: () => [text(WHY)],
  null: (ctx) => [text(WHY), text(`Google tarafınız eski sürüm. ${ctx.device === 'pc' ? 'Kurulum' : 'Bilgisayarda Ayarlar > Kurulum'} adımlarındaki "Kod değiştiyse" bölümünü izleyin, sonra buraya dönün.`),
    ctx.device === 'pc' && h('a', { class: 'plain', href: '#/ayarlar/esitleme' }, 'Kurulum adımları')].filter(Boolean),
  true: (ctx, link) => {
    const problem = h('p', { role: 'alert', class: 'problem' });
    const remove = h('button', { class: 'outline', onclick: () => whileBusy(remove, async () => {
      problem.textContent = '';
      await setAiKey(link, null).then(ctx.sync.now, (error) => { problem.textContent = troubleOf(error.code); });
    }) }, 'Anahtarı kaldır');
    return [h('p', { class: 'lead' }, 'Gemini hazır.'), text('Düzeltme ve çeviri istenen yerlerde "Gemini\'ye yaptır" düğmesi çıkar.'), text(PRIVACY), remove, problem];
  },
  false: (ctx, link) => {
    const key = h('input', { autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', required: true });
    const problem = h('p', { role: 'alert', class: 'problem' });
    const save = async () => {
      const value = key.value.trim();
      problem.textContent = '';
      if (!isAiKey(value)) { problem.textContent = NOT_A_KEY; return; }
      try {
        await setAiKey(link, value);
      } catch (error) {
        problem.textContent = error.code === 'ai-key' ? REFUSED : troubleOf(error.code);
        return;
      }
      await ctx.sync.now();
    };
    const form = h('form', { onsubmit: (event) => { event.preventDefault(); whileBusy(form, save); } },
      h('label', null, 'Anahtar', key), problem, h('button', { class: 'solid' }, 'Anahtarı kaydet'));
    return [text(WHY), text(PRIVACY), h('a', { class: 'plain', href: KEYS_PAGE, target: '_blank', rel: 'noopener' }, 'Anahtar sayfasını aç'),
      text('Google\'ın sayfasında "Create API key" deyin, çıkan anahtarı kopyalayıp buraya yapıştırın.'), form];
  },
};
