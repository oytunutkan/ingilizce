// İngilizce uygulamasının Google tarafı. Kendi Google hesabınızda, sizin adınıza çalışır.
// İki cihazın cevaplarını Drive'ınızdaki bir tabloda saklar, 20.00'de yapılmamış görev varsa size mail atar.
const KEY = '__KEY__';
const ZONE = 'Europe/Istanbul';
const UNDO = ' geri alındı';

/** Kurarken bir kez elle çalıştırın: tabloyu ve akşam hatırlatmasını kurar. Yeniden çalıştırmak zarar vermez. */
function kur() {
  if (KEY.indexOf('__') === 0) throw new Error('Anahtar yerleştirilmemiş. Kodu uygulamadaki "Kodu kopyala" düğmesiyle alın.');
  if (!openDb()) {
    const table = SpreadsheetApp.create('İngilizce uygulaması verisi');
    PropertiesService.getScriptProperties().setProperty('tablo', table.getId());
  }
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'sendReminders')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sendReminders').timeBased().atHour(20).nearMinute(0).everyDays(1).inTimezone(ZONE).create();
  mailToMe('İngilizce: kurulum tamam', [
    'Google tarafı hazır. Bu maili aldığınıza göre akşam hatırlatmaları da bu adrese gelir.',
    '',
    'Sıradaki adım: betik sayfasında Dağıt > Yeni dağıtım (Deploy > New deployment).',
  ].join('\n'));
}

/** Tetikleyici her akşam 20.00 dolayında çağırır. */
function sendReminders() {
  const db = openDb();
  const plan = db.plan();
  const mail = pendingMail(plan.items, db.done(), Utilities.formatDate(new Date(), ZONE, 'yyyy-MM-dd'), plan.app);
  if (mail) mailToMe(mail.subject, mail.body);
}

/** Bugün hatırlatılacak bir şey kaldıysa maili, kalmadıysa null verir. */
function pendingMail(items, done, today, app) {
  const open = items.filter((x) => x.mail.indexOf(today) >= 0 && !done.has(x.id));
  if (!open.length) return null;
  const tasks = open.filter((x) => x.id.indexOf('basvuru:') !== 0);
  const lines = open.map((x) => (x.short ? x.label + ' (kısa sürüm: ' + x.short + ')' : x.label));
  return {
    subject: tasks.length ? "İngilizce: 21.00'e kadar " + tasks.length + ' görev' : open[0].label,
    body: lines.join('\n') + '\n\n' + (tasks.length ? 'Başla: ' : 'Uygulama: ') + app,
  };
}

function mailToMe(subject, body) {
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), subject, body);
}

function doGet() {
  return ContentService.createTextOutput('Kurulum çalışıyor. Bu adresi uygulamaya yapıştırın ve kimseyle paylaşmayın.');
}

function doPost(e) {
  let res;
  try {
    res = answer(JSON.parse(e.postData.contents));
  } catch (err) {
    console.error(err);
    res = fail('bad');
  }
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}

const fail = (error) => ({ ok: false, error: error });

/** Tabloya dokunan istekler sıraya girer, yoksa iki cihaz aynı satıra yazabilirdi. */
function answer(req) {
  if (req.key !== KEY || req.op === 'ping') return handle(req, null);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return fail('busy');
  try {
    const db = openDb();
    const res = db ? handle(req, db) : fail('setup');
    SpreadsheetApp.flush();
    return res;
  } finally {
    lock.releaseLock();
  }
}

function handle(req, db) {
  if (req.key !== KEY) return fail('key');
  if (req.op === 'ping') return { ok: true, at: Date.now() };
  if (req.op === 'sync') return sync(req, db);
  if (req.op === 'plan') {
    db.setPlan({ items: req.items, app: req.app });
    return { ok: true };
  }
  if (req.op === 'mailcode') {
    mailToMe('İngilizce: bağlantı kodu', [
      "Bu maili bağlayacağınız cihazda açın, kodun tamamını kopyalayın ve uygulamada Ayarlar > Bağlantı'ya yapıştırın:",
      '',
      req.code,
      '',
      'Kod, çalışma verilerinize giden anahtardır. Kimseyle paylaşmayın.',
    ].join('\n'));
    return { ok: true };
  }
  return fail('bad');
}

/** Yeni olayları yazar, cihazın görmediği olayları döner. `next`: bir sonraki soruşta gönderilecek `since`. */
function sync(req, db) {
  const rows = db.rows();
  const known = new Set(rows.map((e) => e.id));
  const fresh = req.events.filter((e) => !known.has(e.id) && known.add(e.id));
  db.append(fresh);
  db.addDone(fresh.map(closes).filter(Boolean));
  const all = rows.concat(fresh);
  return {
    ok: true,
    base: db.base,
    have: all.reduce((n, e) => (e.dev === req.dev ? Math.max(n, e.n) : n), 0),
    next: all.length,
    events: all.slice(req.since).filter((e) => e.dev !== req.dev),
  };
}

/** Bir olayın mail planında kapattığı satır. Görev adı biçimine uymayan metin yazılmaz; "=" ile başlasaydı tablo onu formül diye çalıştırırdı. */
function closes(e) {
  if (e.type === 'task' && e.data.kind !== 'extra') return /^[a-z]+@\d{4}-\d\d-\d\d$/.test(e.data.occ) ? e.data.occ : null;
  if (e.type === 'applied') return 'basvuru:' + e.data.exam + (e.data.undo ? UNDO : '');
  return null;
}

/** `biten` satırlarında adı geçenler; sonu UNDO olan satır, öncekini geri alır. */
function doneIds(lines) {
  const done = new Set();
  lines.forEach((line) => {
    if (line.endsWith(UNDO)) done.delete(line.slice(0, -UNDO.length));
    else done.add(line);
  });
  return done;
}

/** Tablo: `olaylar` (satır başına bir olay, JSON), `biten` (satır başına bir görev), `plan` (tek hücre). */
function openDb() {
  const id = PropertiesService.getScriptProperties().getProperty('tablo');
  if (!id) return null;
  let table;
  try {
    table = SpreadsheetApp.openById(id);
  } catch (err) {
    return null; // tablo silinmiş, kur() yenisini açar
  }
  const sheet = (name) => table.getSheetByName(name) || table.insertSheet(name);
  const read = (name) => {
    const last = sheet(name).getLastRow();
    return last ? sheet(name).getRange(1, 1, last, 1).getValues().map((row) => row[0]) : [];
  };
  const append = (name, values) => {
    if (!values.length) return;
    const target = sheet(name);
    const last = target.getLastRow();
    const missing = last + values.length - target.getMaxRows();
    if (missing > 0) target.insertRowsAfter(target.getMaxRows(), missing);
    target.getRange(last + 1, 1, values.length, 1).setValues(values.map((v) => [v]));
  };
  return {
    base: id,
    rows: () => read('olaylar').map((text) => JSON.parse(text)),
    append: (events) => append('olaylar', events.map((e) => JSON.stringify(e))),
    done: () => doneIds(read('biten')),
    addDone: (ids) => append('biten', ids),
    plan: () => {
      const text = read('plan')[0];
      return text ? JSON.parse(text) : { items: [], app: '' };
    },
    setPlan: (plan) => sheet('plan').getRange(1, 1).setValue(JSON.stringify(plan)),
  };
}
