// server/Code.gs dosyasını sahte Google nesneleriyle yükler. Sahteler, gerçeğin takıldığı yerlerde takılır:
// tablo dışına yazmak, boş aralık okumak, 50.000 karakterden uzun hücre, tarihe benzeyen metnin tarihe dönmesi, dışarı giden istekte nesne gövde.
import { readFileSync } from 'node:fs';
import http from 'node:http';

export const KEY = '0123456789abcdef'.repeat(2);
const source = readFileSync(new URL('../server/Code.gs', import.meta.url), 'utf8');

function toCell(value) {
  if (typeof value !== 'string') return value;
  if (value.length > 50_000) throw new Error('Your input contains more than the maximum of 50000 characters in a single cell.');
  if (value.startsWith('=')) throw new Error('Formül olarak okunurdu: ' + value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(value);
  if (value !== '' && !Number.isNaN(Number(value))) return Number(value);
  return value;
}

function fakeSheet(name) {
  const rows = [];
  let maxRows = 1000;
  return {
    getName: () => name,
    getMaxRows: () => maxRows,
    insertRowsAfter(after, count) { maxRows += count; },
    getLastRow() {
      let last = rows.length;
      while (last > 0 && !(rows[last - 1] ?? []).some((c) => c !== '' && c !== undefined)) last -= 1;
      return last;
    },
    getRange(row, column, height = 1, width = 1) {
      if (height < 1 || width < 1) throw new Error('The number of rows in the range must be at least 1.');
      if (row + height - 1 > maxRows || column + width - 1 > 26) throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
      const range = {
        getValues: () => Array.from({ length: height }, (_, i) => Array.from({ length: width }, (_, j) => rows[row - 1 + i]?.[column - 1 + j] ?? '')),
        setValues(values) {
          if (values.length !== height || values.some((v) => v.length !== width)) throw new Error('The number of rows in the data does not match the number of rows in the range.');
          values.forEach((line, i) => line.forEach((v, j) => { (rows[row - 1 + i] ??= [])[column - 1 + j] = toCell(v); }));
          return range;
        },
        getValue: () => range.getValues()[0][0],
        setValue: (v) => range.setValues([[v]]),
      };
      return range;
    },
  };
}

/** Yeni bir Google hesabı ve içinde henüz `kur()` çalışmamış betik. `code` verilirse dosyadaki kod yerine o çalışır. */
export function loadScript({ key = KEY, code = source.replace("'__KEY__'", JSON.stringify(key)), now = Date.parse('2027-01-12T17:00:00Z') } = {}) {
  const state = { now, mails: [], triggers: [], errors: [], files: new Map(), created: 0, lockFree: true, flushed: 0, released: 0, fetched: [], reply: () => ({ status: 500, body: '' }) };
  const props = new Map();

  const SpreadsheetApp = {
    create(title) {
      const id = `tablo-${++state.created}`;
      const sheets = new Map([['Sayfa1', fakeSheet('Sayfa1')]]);
      const file = {
        title,
        getId: () => id,
        getSheetByName: (name) => sheets.get(name) ?? null,
        insertSheet(name) {
          if (sheets.has(name)) throw new Error(`A sheet with the name "${name}" already exists.`);
          sheets.set(name, fakeSheet(name));
          return sheets.get(name);
        },
      };
      state.files.set(id, file);
      return file;
    },
    openById(id) {
      if (!state.files.has(id)) throw new Error('Requested entity was not found.');
      return state.files.get(id);
    },
    flush() { state.flushed += 1; },
  };
  const ScriptApp = {
    getProjectTriggers: () => state.triggers.map((t) => ({ getHandlerFunction: () => t.fn, t })),
    deleteTrigger({ t }) { state.triggers.splice(state.triggers.indexOf(t), 1); },
    newTrigger(fn) {
      const t = { fn };
      const builder = {
        timeBased: () => builder,
        atHour(hour) { t.hour = hour; return builder; },
        nearMinute(minute) { t.minute = minute; return builder; },
        everyDays(days) { t.days = days; return builder; },
        inTimezone(zone) { t.zone = zone; return builder; },
        create() { state.triggers.push(t); return t; },
      };
      return builder;
    },
  };
  class ScriptDate extends Date {
    constructor(...args) { super(...(args.length ? args : [state.now])); }
    static now() { return state.now; }
  }
  const globals = {
    SpreadsheetApp,
    ScriptApp,
    Date: ScriptDate,
    console: { error: (e) => { state.errors.push(e); } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => { props.set(k, String(v)); }, deleteProperty: (k) => { props.delete(k); } }) },
    MailApp: { sendEmail: (to, subject, body) => { state.mails.push({ to, subject, body }); } },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'ben@ornek.test' }) },
    UrlFetchApp: {
      fetch(url, options) {
        if (typeof options.payload !== 'string') throw new Error('Nesne gövde JSON değil, form olarak giderdi');
        state.fetched.push({ url, options });
        const { status, body } = state.reply({ url, options });
        if (status >= 400 && !options.muteHttpExceptions) throw new Error(`Request failed for ${url} returned code ${status}`);
        return { getResponseCode: () => status, getContentText: () => (typeof body === 'string' ? body : JSON.stringify(body)) };
      },
    },
    LockService: { getScriptLock: () => ({ tryLock: () => state.lockFree, releaseLock() { state.released += 1; } }) },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (text) => ({ text, setMimeType(type) { this.type = type; return this; } }),
    },
    Utilities: {
      formatDate(date, zone, format) {
        if (format !== 'yyyy-MM-dd') throw new Error('Sahte yalnızca yyyy-MM-dd bilir');
        return new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(date);
      },
    },
  };
  const names = ['handle', 'doPost', 'doGet', 'kur', 'sendReminders', 'pendingMail', 'openDb'];
  const body = `${code}\nreturn { ${names.join(', ')} };`;
  const script = new Function(...Object.keys(globals), body)(...Object.values(globals));

  return {
    ...script,
    state,
    /** Bir isteği gerçek kapıdan (doPost) geçirir. */
    post: (request) => JSON.parse(script.doPost({ postData: { contents: JSON.stringify(request) } }).text),
    /** Gemini'nin vereceği cevap: `reply(200, gövde)` ya da isteğe bakan `reply(({url, options}) => ({status, body}))`. */
    reply(status, body) { state.reply = typeof status === 'function' ? status : () => ({ status, body }); },
    /** Kullanıcı tabloyu sildi. */
    loseTable() { state.files.clear(); },
  };
}

/** `syncOnce`ın kullanacağı sahte `fetch`: istekler doğrudan betiğe gider. */
export const fetchTo = (script) => async (url, { method, body, headers }) => {
  if (method !== 'POST' || headers) throw new TypeError('Tarayıcı önce izin isterdi, Apps Script buna cevap vermez');
  const { text } = script.doPost({ postData: { contents: body } });
  return { ok: true, status: 200, json: async () => JSON.parse(text) };
};

/** Betiği yerel http'de çalıştırır; tarayıcı testleri kullanır. */
export async function serveScript(script) {
  const server = http.createServer((req, res) => {
    let contents = '';
    req.on('data', (c) => { contents += c; });
    req.on('end', () => {
      if (req.method === 'OPTIONS') { res.writeHead(405); res.end(); return; } // Apps Script gibi: ön izin isteğine cevap yok
      const out = req.method === 'GET' ? script.doGet() : script.doPost({ postData: { contents } });
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
      res.end(out.text);
    });
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  return {
    url: `http://localhost:${server.address().port}/exec`,
    close: () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }),
  };
}
