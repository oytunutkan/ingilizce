// Yedek: bütün kayıtlar tek bir dosyada iner; geri yüklenen dosya cihazdaki kayıtlarla birleşir.
import { exportAll, importAll } from '../core/backup.js';
import { dayOf } from '../core/dates.js';
import { h, section, whileBusy } from './dom.js';

/** @param {any} ctx */
export function backupSection(ctx) {
  const said = h('p', { role: 'status' });
  const problem = h('p', { role: 'alert', class: 'problem' });

  const restore = async (input) => {
    const [file] = input.files;
    if (!file) return;
    const { events, skipped, error } = importAll(await file.text());
    input.value = ''; // aynı dosya yeniden seçilebilsin
    problem.textContent = error ?? '';
    said.textContent = error ? '' : [await merge(ctx, events), skipped > 0 && `${skipped} kayıt bozuktu, alınmadı.`].filter(Boolean).join(' ');
  };
  const choices = h('div', { class: 'choices' },
    h('button', { class: 'outline', onclick: () => save(ctx) }, 'Yedeği indir'),
    h('label', { class: 'outline file' }, 'Yedekten geri yükle',
      h('input', { type: 'file', accept: '.json,application/json', onchange: (event) => whileBusy(choices, () => restore(event.target)) })));
  return section('Yedek',
    h('p', null, 'Kelimeleriniz, sonuçlarınız ve ayarlarınız tek bir dosyada iner. Ses kayıtları yedeğe girmez, yalnızca bu cihazda durur.'),
    h('p', null, 'Geri yüklemek bu cihazdaki hiçbir kaydı silmez, eksikleri ekler.'),
    choices, problem, said);
}

/** Dosyadaki kayıtlardan bu cihazda olmayanları ekler; öbür cihaza da gitsinler diye her şey yeniden gönderilir. @returns {Promise<string>} ne olduğu */
async function merge(ctx, events) {
  const known = new Set(ctx.events.map((e) => e.id));
  if (events.every((e) => known.has(e.id))) return 'Yeni bir şey yok, yedektekiler bu cihazda zaten var.';
  await ctx.store.setMeta('restored', ctx.now());
  const added = await ctx.store.addRemote(events);
  await ctx.done();
  ctx.changes.dispatchEvent(new Event('arrived'));
  ctx.sync.now();
  return `Geri yüklendi: ${added} yeni kayıt.`;
}

/** iPhone'da ana ekrandaki uygulama dosya indiremez, paylaşma sayfası açılır. Paylaşma ancak dokunuş sürerken açıldığı için önce hiçbir şey beklenmez. */
async function save(ctx) {
  const file = new File([exportAll(ctx.events)], `ingilizce-yedek-${dayOf(ctx.now())}.json`, { type: 'application/json' });
  if (ctx.device === 'phone' && navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] });
    } catch (error) {
      if (error.name === 'AbortError') return; // kullanıcı vazgeçti
    }
  }
  const link = h('a', { href: URL.createObjectURL(file), download: file.name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
