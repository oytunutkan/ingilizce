// İngilizce uygulamasının Google tarafı. Kendi Google hesabınızda, sizin adınıza çalışır.
// İki cihazın cevaplarını Drive'ınızdaki bir tabloda saklar, 20.00'de yapılmamış görev varsa size mail atar.
// Gemini anahtarı verirseniz onu da saklar ve uygulamanın sorularını Gemini'ye iletir.
const KEY = '__KEY__';
const ZONE = 'Europe/Istanbul';
const UNDO = ' geri alındı';
const CELL_MAX = 50000; // tablonun bir hücresine sığan karakter
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models/';
const WITHOUT_TABLE = ['ping', 'aikey', 'ai']; // sıra beklemezler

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
  const isTask = (x) => x.id.indexOf('basvuru:') !== 0;
  const tasks = open.filter(isTask);
  const notes = open.filter((x) => !isTask(x)).map((x) => x.label);
  const count = tasks.length ? ["21.00'e kadar " + tasks.length + ' görev'] : [];
  // Uygulama iki haftadır açılmadıysa plan biter. Sessizce kesilseydi görev kalmamış sanılırdı.
  const more = items.some((x) => isTask(x) && x.mail.some((day) => day > today));
  return {
    subject: (notes.length ? '' : 'İngilizce: ') + notes.concat(count).join(', '),
    body: notes.concat(
      tasks.map((x) => x.label + ' (kısa sürüm: ' + x.short + ')'),
      tasks.length && !more ? ['', 'Bu son görev hatırlatması. Uygulamayı açınca yenileri gelir.'] : [],
      ['', 'Bilgisayarda: ' + app, 'Telefonda: ana ekrandaki İngilizce simgesinden açın.'],
    ).join('\n'),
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
  if (req.key !== KEY || WITHOUT_TABLE.indexOf(req.op) >= 0) return handle(req, null);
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
  if (req.op === 'ai') return askGemini(req);
  if (req.op === 'aikey') {
    if (req.value) PropertiesService.getScriptProperties().setProperty('gemini', req.value);
    else PropertiesService.getScriptProperties().deleteProperty('gemini');
    return { ok: true };
  }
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

const geminiKey = () => PropertiesService.getScriptProperties().getProperty('gemini');

/**
 * Soruyu Gemini'ye, cevabını uygulamaya olduğu gibi iletir. Bu dosya elle yenilendiği için Google'ın değiştirebileceği şeyler
 * (modelin adı, isteğin ve cevabın biçimi) uygulamada durur: js/io/gemini.js
 */
function askGemini(req) {
  if (!geminiKey()) return fail('ai-none');
  if (!/^[a-z0-9.-]+$/.test(req.model)) return fail('bad'); // anahtar başka adrese gitmesin
  let response;
  try {
    response = UrlFetchApp.fetch(GEMINI + req.model + ':generateContent', {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-goog-api-key': geminiKey() },
      payload: JSON.stringify(req.body),
      muteHttpExceptions: true,
    });
  } catch (err) {
    console.error(err);
    return fail(/external_request/.test(err.message) ? 'bad' : 'ai'); // izin verilmemişse kurulum yeniden çalıştırılmalı, yoksa Gemini'ye ulaşılamadı
  }
  return { ok: true, status: response.getResponseCode(), body: response.getContentText() };
}

/** Yeni olayları yazar, cihazın görmediği olayları döner. `next`: bir sonraki soruşta gönderilecek `since`. Hücreye sığmayan olay kendi cihazında kalır. */
function sync(req, db) {
  const rows = db.rows();
  const known = new Set(rows.filter(Boolean).map((e) => e.id));
  const fresh = req.events.filter((e) => !known.has(e.id) && JSON.stringify(e).length <= CELL_MAX && known.add(e.id));
  db.append(fresh);
  db.addDone(fresh.map(closes).filter(Boolean));
  const all = rows.concat(fresh);
  const since = req.since > rows.length ? 0 : req.since; // elle satır silinmişse sıra kaymıştır, baştan okunur
  return {
    ok: true,
    ai: !!geminiKey(),
    base: db.base,
    have: all.reduce((n, e) => (e && e.dev === req.dev ? Math.max(n, e.n) : n), 0),
    next: all.length,
    events: all.slice(since).filter((e) => e && e.dev !== req.dev),
  };
}

/** Elle bozulmuş satır null olur ama yerini korur, çünkü cihazlar nerede kaldıklarını satır numarasıyla bilir. */
function eventIn(text) {
  try {
    const e = JSON.parse(text);
    return e && e.id ? e : null;
  } catch (err) {
    return null;
  }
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
    rows: () => read('olaylar').map(eventIn),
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
