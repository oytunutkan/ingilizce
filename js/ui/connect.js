// Bağlantı: son eşitlemenin durumu, öbür cihazın bağlanması ve Google tarafının kurulum adımları.
import { timeLabel } from '../core/dates.js';
import { isScriptUrl, mailCode, newKey, ping, readCode } from '../io/sync.js';
import { copyButton, h, section, UNREACHABLE, whileBusy } from './dom.js';

/** Hata kodu → ne oldu, ne yapılmalı. */
export const PROBLEMS = {
  offline: 'İnternet yok ya da Google cevap vermiyor. Bağlanınca kendiliğinden eşitlenir.',
  address: 'Bu adresten beklenen cevap gelmedi. Birkaç dakika sonra yeniden deneyin. Sürerse dağıtımda "Erişimi olanlar" (Who has access) için "Herkes" (Anyone) seçili olmalı.',
  key: 'Google\'daki kodun anahtarı farklı. Kodu yeniden kopyalayıp betikteki kodun yerine yapıştırın, sonra yeni sürüm dağıtın.',
  busy: 'Google tarafı şu anda meşgul. Bir dakika sonra yeniden deneyin.',
  setup: 'Google\'daki tablo bulunamadı. Betik sayfasında kur işlevini yeniden çalıştırın.',
  bad: 'Google tarafı bu isteği tanımadı. Google tarafını yenileyin: Kurulum adımları, "Kod değiştiyse".',
  store: UNREACHABLE,
};
const NOT_A_SCRIPT = 'Bu bir web uygulaması adresi değil. https://script.google.com/macros/s/ ile başlayan ve /exec ile biten adresi yapıştırın.';
const NO_CODE = 'Bu metinde bağlantı kodu yok. ING1. ile başlayan kodu sonundaki noktayla birlikte yapıştırın.';

/** Ayarlar'daki bölüm. @param {any} ctx @param {AbortSignal} signal @returns {Promise<HTMLElement>} */
export async function connectionSection(ctx, signal) {
  const body = h('div', { class: 'body' });
  const el = h('section', null, h('h2', null, 'Bağlantı'), body);
  async function draw() {
    const link = await ctx.store.meta('link');
    el.className = link ? '' : 'todo';
    body.replaceChildren(...(link ? connected(ctx, link, signal, draw) : separate(ctx, draw)));
  }
  await draw();
  return el;
}

function connected(ctx, link, signal, draw) {
  const status = h('div', { role: 'status' });
  const show = () => {
    const { at, error } = ctx.synced ?? {};
    status.replaceChildren(...[
      error && h('p', { class: 'problem' }, PROBLEMS[error]),
      h('p', null, at ? `Son eşitleme: ${timeLabel(at, ctx.now())}` : 'Henüz eşitlenmedi.'),
    ].filter(Boolean));
  };
  ctx.changes.addEventListener('synced', show, { signal });
  show();

  const other = ctx.device === 'pc' ? 'telefon' : 'bilgisayar';
  const answer = h('p', { role: 'status' });
  const choices = h('div', { class: 'choices' },
    h('button', { class: 'outline', onclick: () => whileBusy(choices, () => ctx.sync.now()) }, 'Şimdi eşitle'),
    h('button', { class: 'outline', onclick: () => whileBusy(choices, async () => {
      answer.textContent = await mailCode(link).then(
        () => `Kod mail adresinize gönderildi. Maili ${other}da açın, kodun tamamını uygulamada Ayarlar > Bağlantı'ya yapıştırın.`,
        (error) => PROBLEMS[error.code]);
    }) }, ctx.device === 'pc' ? 'Telefonu bağla' : 'Bilgisayarı bağla'));
  return [status, choices, answer, ctx.device === 'pc' && h('a', { class: 'plain', href: '#/ayarlar/esitleme' }, 'Kurulum adımları'),
    h('details', null, h('summary', null, 'Yeni bağlantı kodu gir'), codeForm(ctx, draw))].filter(Boolean);
}

const codeForm = (ctx, onDone) => connectForm(ctx, {
  field: h('textarea', { rows: 3, autocomplete: 'off', spellcheck: 'false' }), label: 'Bağlantı kodu',
  read: (text) => readCode(text) ?? NO_CODE, onDone,
});

function separate(ctx, draw) {
  const form = codeForm(ctx, draw);
  if (ctx.device === 'phone') {
    return [
      h('p', null, 'Kod bilgisayardan gelir: orada Ayarlar > Telefonu bağla deyin, sonra gelen maildeki kodun tamamını buraya yapıştırın.'),
      form,
      h('p', { class: 'hint' }, 'Uygulamayı ana ekrana eklediyseniz kodu oradan açtığınız uygulamaya yapıştırın. Safari sekmesi ayrı bir yer sayılır.'),
    ];
  }
  return [
    h('p', null, 'Telefon ve bilgisayar, kendi Google hesabınızdaki küçük bir betikle eşitlenir. Akşam hatırlatma maili de oradan gelir. Bir kez kurulur, yaklaşık on dakika sürer.'),
    h('button', { class: 'solid', onclick: () => ctx.go('ayarlar/esitleme') }, 'Eşitlemeyi kur'),
    h('details', null, h('summary', null, 'Daha önce kurdum, kodum var'), form),
  ];
}

/** Bağlantıyı deneyen form; çalışmayan bağlantı saklanmaz. `read` metinden bağlantıyı ya da hata metnini verir. */
function connectForm(ctx, { field, label, read, onDone }) {
  const problem = h('p', { role: 'alert', class: 'problem' });
  const submit = async () => {
    problem.textContent = '';
    const link = read(field.value);
    if (typeof link === 'string') { problem.textContent = link; return; }
    try {
      await ping(link);
    } catch (error) {
      problem.textContent = PROBLEMS[error.code];
      return;
    }
    await ctx.store.setMeta('link', link);
    await ctx.sync.now();
    onDone();
  };
  const form = h('form', { onsubmit: (e) => { e.preventDefault(); whileBusy(form, submit); } },
    h('label', null, label, field), problem, h('button', { class: 'solid' }, 'Bağla'));
  return form;
}

const b = (text) => h('b', null, text);

/** Kurulum adımları (`ayarlar/esitleme`). @param {HTMLElement} el @param {any} ctx */
export async function renderSetup(el, ctx) {
  const response = await fetch('server/Code.gs');
  if (!response.ok) throw new Error(`server/Code.gs: ${response.status}`);
  const [template, link, waiting] = await Promise.all([response.text(), ctx.store.meta('link'), ctx.store.meta('key')]);
  const key = link?.key ?? waiting ?? newKey();
  if (!link) await ctx.store.setMeta('key', key); // sayfa kapanıp açılsa da kopyalanan kodla aynı kalır
  const copy = () => copyButton('Kodu kopyala', template.replace("'__KEY__'", () => JSON.stringify(key)));

  const address = h('input', { inputmode: 'url', autocomplete: 'off', spellcheck: 'false', value: link?.url });
  const form = connectForm(ctx, {
    field: address, label: 'Web uygulaması adresi',
    read: (text) => (isScriptUrl(text) ? { url: text.trim(), key } : NOT_A_SCRIPT),
    onDone: () => ctx.go('ayarlar'),
  });
  const steps = (...list) => h('ol', { class: 'steps' }, list.map(([title, ...rest]) => h('li', null, h('h3', null, title), rest)));

  el.append(h('div', { class: 'sections' },
    h('header', { class: 'bar' }, h('button', { class: 'plain', onclick: ctx.leave }, 'Kapat')),
    section(h('h1', null, 'Eşitlemeyi kur'),
      h('p', { class: 'lead' }, 'Kişisel Google hesabınızı kullanın. Okul hesabı bu kurulumu kapatmış olabilir, mezun olunca da kapanabilir. Google\'ın ekranı İngilizceyse parantezdeki adlara bakın.')),
    link && section('Kod değiştiyse', steps(
      ['Kodu yenileyin', h('p', null, 'Yeniden kopyalayıp betikteki bütün kodun yerine yapıştırın, Ctrl+S ile kaydedin. Anahtar aynı kalır.'), copy()],
      ['Kurulumu yeniden çalıştırın', h('p', null, 'Üstteki listeden ', b('kur'), ' işlevini seçip ', b('Çalıştır'), ' (Run) düğmesine basın, Google yeni bir izin isterse verin. Kayıtlarınız durur.')],
      ['Yeni sürüm dağıtın', h('p', null, b('Dağıt > Dağıtımları yönet'), ' (Deploy > Manage deployments) sayfasında kaleme basın. ', b('Sürüm'), ' (Version) için ', b('Yeni sürüm'), ' (New version) seçin ve ', b('Dağıt'), ' (Deploy) düğmesine basın. Adres değişmez.')])),
    section(link ? 'Baştan kurmak için' : 'Altı adım', steps(
      ['Kodu kopyalayın', h('p', null, 'Kodun içinde yalnızca sizin bildiğiniz bir anahtar var, kimseyle paylaşmayın.'), copy()],
      ['Yeni proje açın', h('p', null,
        h('a', { href: 'https://script.google.com', target: '_blank', rel: 'noopener' }, 'script.google.com'), ' adresinde ', b('Yeni proje'),
        ' (New project) düğmesine basın. Açılan sayfadaki bütün kodu silin, kopyaladığınızı yapıştırın ve Ctrl+S ile kaydedin.')],
      ['Kurulumu çalıştırın',
        h('p', null, 'Üstteki listeden ', b('kur'), ' işlevini seçin ve ', b('Çalıştır'), ' (Run) düğmesine basın. Google izin isteyince ', b('İzinleri incele'), ' (Review permissions) deyip hesabınızı seçin.'),
        h('p', null, '"Google bu uygulamayı doğrulamadı" uyarısı beklenir, çünkü betiği siz kurdunuz. ', b('Gelişmiş'), ' (Advanced) yazısına, sonra ', b('… projesine git'), ' (Go to …) bağlantısına basın. İzin kutuları çıkarsa hepsini işaretleyin.')],
      ['Maili bekleyin', h('p', null, 'Birkaç dakika içinde "İngilizce: kurulum tamam" maili gelir. Gelmezse istenmeyen postaya bakın.')],
      ['Web uygulaması olarak dağıtın',
        h('p', null, 'Sağ üstte ', b('Dağıt > Yeni dağıtım'), ' (Deploy > New deployment) deyin. "Tür seçin" (Select type) yanındaki çarktan ', b('Web uygulaması'), ' (Web app) türünü seçin.'),
        h('p', null, b('Yürüten'), ' (Execute as) için ', b('Ben'), ' (Me), ', b('Erişimi olanlar'), ' (Who has access) için ', b('Herkes'), ' (Anyone) seçin; "Google hesabı olan herkes" değil. Sonra ', b('Dağıt'), ' (Deploy) düğmesine basın.'),
        h('p', null, '"Herkes" verinizi açmaz: betik, anahtarı bilmeyen isteğe cevap vermez.')],
      ['Adresi buraya yapıştırın', h('p', null, 'Çıkan web uygulaması adresini kopyalayın. /exec ile biter.'), form])),
  ));
}
