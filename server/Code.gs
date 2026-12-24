// İngilizce uygulamasının Google tarafı. Kendi Google hesabınızda, sizin adınıza çalışır.
const KEY = '__KEY__';

function doPost(e) {
  let res;
  try {
    res = handle(JSON.parse(e.postData.contents));
  } catch (err) {
    res = { ok: false, error: 'bad' };
  }
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}

function handle(req) {
  if (req.key !== KEY) return { ok: false, error: 'key' };
  if (req.op === 'ping') return { ok: true, at: Date.now() };
  return { ok: false, error: 'bad' };
}
