// İçerik dosyalarını denetler: `npm run check`. Kurallar saf işlevlerdir, dosyalar en altta okunur.
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { countWords, CRITERIA } from '../js/core/bridge.js';
import { withGap } from '../js/core/drill.js';
import { LEVELS, MINUTES, perSet } from '../js/core/level.js';
import { packsOf } from '../js/core/packs.js';
import { INTERESTS } from '../js/core/topics.js';
import { checkChoices, checkMeaning, miscounted, repeated, tally, TR_MAX, untidy, WHY_MAX } from './check-common.mjs';
import { checkIndex, checkPieces, checkReadings, checkSounds, checkTexts, TEXTS } from './check-texts.mjs';
import { irregularForms, readLists } from './import-lists.mjs';
import { KBPS, RECORDED, recordingsOf } from './make-audio.mjs';

const CONTENT = new URL('../content/', import.meta.url);
const KINDS = ['n', 'v', 'adj', 'adv', 'prep', 'conj', 'pron', 'det', 'num', 'int', 'pref'];
const NOTE_MAX = 140;
const TIP_COUNT = 30;
const QUESTION_KINDS = ['kelime', 'dilbilgisi', 'cloze', 'tamamlama', 'ceviri', 'paragraf', 'butunluk', 'okuma'];
const WITH_GAP = ['kelime', 'dilbilgisi', 'tamamlama', 'paragraf'];
const WITH_TEXT = ['cloze', 'okuma'];
const SENTENCES = ['I', 'II', 'III', 'IV', 'V'];
const TOPICS = [['anlatım', (x) => x.kind === 'talk', 60], ['canlandırma', (x) => x.kind === 'role', 40], ['bilgisayar', (x) => x.topic === 'cs', 20], ['B1', (x) => x.level === 'B1', 60]];
const WRITINGS = [['kısa', (x) => x.kind === 'short', 26], ['sınav biçimi', (x) => x.kind === 'iys', 8], ['bilgisayar', (x) => x.topic === 'cs', 6]];
const TOPIC_MAX = 70;
const TOPIC_POINTS = 3;
const EASY_PER_INTEREST = 4;
const SAME_KIND = 3;
const ORAL_SETS = 8;
/** İYS konuşmasının her takımdaki süreleri, saniye; hazırlık ayraç içinde. */
const ORAL_TIMES = '60, 60, 90, 90, 120 (60)';
const PROMPTS = { writing: perSet(2, 1), speaking: perSet(5, 5) };
/** Kelime sınavının her kelime listesinden sorduğu. */
const VOCAB = perSet(12, 8);

const tokens = (text) => text.toLowerCase().match(/\p{L}+/gu) ?? [];
const uses = (text, forms) => tokens(text).some((t) => forms.has(t));

/** Türkçeden sorulurken karşılık ekrandadır: ayraç içindeki ya da çekimli İngilizcesi cevabı gösterir. Türkçeye geçmiş kelime (blog, metre) aynı yazılabilir. */
const tells = (tr, w, forms) => uses((tr.match(/\([^)]*\)/g) ?? []).join(' '), forms)
  || tokens(tr).some((t) => forms.has(t) && t !== w && t.startsWith(w));

/** @param {[w: string, pos: string, tr: string, ex: string, col: string|null]} row @param {Map<string, Set<string>>} forms @returns {string[]} */
export function checkWord(row, forms) {
  const [w, pos, tr, ex, col] = row;
  if (row.length !== 5) return [`${w}: ${row.length} hücre`];
  const mine = new Set([...(forms.get(w) ?? [w])].map((f) => f.toLowerCase()));
  const length = ex.split(/\s+/).length;
  const problems = row.filter((cell) => cell !== null && untidy(cell)).map(() => 'fazla boşluk');
  if (!pos.split(', ').every((kind) => KINDS.includes(kind))) problems.push(`tür "${pos}"`);
  if (!tr) problems.push('karşılık boş');
  if (tr.length > TR_MAX) problems.push(`karşılık ${tr.length} karakter`);
  if (tells(tr, w.toLowerCase(), mine)) problems.push('karşılık cevabı gösteriyor');
  if (!uses(ex, mine)) problems.push('örnekte kelime yok');
  else if (!withGap(ex, w)) problems.push('örnek boşlukla gösterilemiyor');
  if (length < 4 || length > 14) problems.push(`örnek ${length} kelime`);
  if (!/[.?!]["”]?$/.test(ex.trim())) problems.push('örnek noktasız');
  if (col !== null && !uses(col, mine)) problems.push('sık eşte kelime yok');
  return problems.map((p) => `${w}: ${p}`);
}

/** Dosyada olması gereken her kelime tam bir kez bulunur. @param {any[][]} rows @param {string[]} words @returns {string[]} */
export function checkPack(rows, words) {
  const counts = tally(rows.map(([w]) => w));
  return [
    ...words.filter((w) => counts.get(w) !== 1).map((w) => (counts.has(w) ? `${w}: ${counts.get(w)} kez` : `${w}: eksik`)),
    ...[...counts.keys()].filter((w) => !words.includes(w)).map((w) => `${w}: bu dosyanın kelimesi değil`),
  ];
}

/** En sık bin kelimenin Türkçesi. @param {Record<string, string>} common @param {string[]} words @returns {string[]} */
export const checkCommon = (common, words) => [...checkPack(Object.entries(common), words), ...Object.entries(common).flatMap(([w, tr]) => checkMeaning(w, tr))];

/** Bütün metinlerin ortak sözlüğü; listelerdeki kelimenin Türkçesi kendi dosyasından gelir. @param {Record<string, string>} gloss @param {Pick<import('../js/core/lemma.js').Words, 'has'|'irregular'>} lists @returns {string[]} */
export const checkShared = (gloss, { has, irregular }) => Object.entries(gloss).flatMap(([key, tr]) => {
  if (has(key)) return [`"${key}" listelerde de var`];
  return Array.isArray(irregular[key]) ? [`"${key}" iki maddenin biçimi`] : checkMeaning(key, tr);
});

/** @param {import('../js/core/say.js').SayItem[]} items @returns {string[]} */
export function checkSay(items) {
  const problems = repeated(items.map((x) => x.id));
  for (const { id, dir, q, a, alts, note, level, topic } of items) {
    const add = (text) => problems.push(`${id}: ${text}`);
    if (!q.trim()) add('soru boş');
    if (!a.trim()) add('cevap boş');
    if (!['tr-en', 'en-tr'].includes(dir)) add(`yön "${dir}"`);
    if (!LEVELS.includes(level)) add(`seviye "${level}"`);
    if (!['cs', 'general'].includes(topic)) add(`konu "${topic}"`);
    if (note.length > NOTE_MAX) add(`not ${note.length} karakter`);
    if (new Set([a, ...alts]).size !== alts.length + 1) add('aynı söyleyiş iki kez');
    if ([q, a.trim() && a, note, ...alts].some(untidy)) add('fazla boşluk');
  }
  // Uygulama cümleleri seviyeye göre sıralar; oran her seviyenin kendi içinde tutmalı.
  for (const level of new Set(items.map((x) => x.level))) {
    const own = items.filter((x) => x.level === level);
    for (let i = 0; i + 4 <= own.length; i += 4) {
      const turned = own.slice(i, i + 4).filter((x) => x.dir === 'en-tr').length;
      if (turned !== 1) problems.push(`${own[i].id}-${own[i + 3].id}: ${turned} en-tr`);
    }
  }
  return problems;
}

const listsMeanings = (text) => /[,;(]/.test(text);

/** @param {{w: string, band: string, options: string[], answer: number}[]} items @param {number} perBand @param {import('../js/core/srs.js').WordOrder} order */
export function checkVocab(items, perBand, order) {
  const bands = tally(items.map((x) => x.band));
  return [
    ...['N1', 'N2', 'N3', 'A'].filter((b) => bands.get(b) !== perBand).map((b) => `${b}: ${bands.get(b) ?? 0} soru`),
    ...items.filter(({ w, band }) => !order[band]?.includes(w)).map(({ w, band }) => `${w}: ${band} listesinde yok`),
    ...repeated(items.map((x) => x.w)),
    ...items.filter(({ options, answer }) => listsMeanings(options[answer]) && options.filter(listsMeanings).length === 1).map(({ w }) => `${w}: cevap biçimiyle belli`),
    ...checkChoices(items, 4),
  ];
}

const isTurkish = (text) => /[çğıöşüÇĞİÖŞÜ]/.test(text);

/** YÖKDİL sorusunun türüne uygun yazılıp yazılmadığı; seçeneklere checkChoices bakar. @param {import('../js/core/practice.js').Question} question @returns {string[]} */
export function checkQuestion({ type, passage, stem, options, why }) {
  const problems = [];
  const need = (ok, text) => { if (!ok) problems.push(text); };
  need(QUESTION_KINDS.includes(type), `tür "${type}"`);
  need(why.trim(), 'açıklama boş');
  need(why.length <= WHY_MAX, `açıklama ${why.length} karakter`);
  need(![stem, why.trim() && why, passage ?? ''].some(untidy), 'fazla boşluk');
  if (WITH_GAP.includes(type)) need(stem.includes('----'), 'boşluk çizgisi yok');
  if (WITH_TEXT.includes(type)) need(passage, 'metin yok');
  else need(!passage, 'gereksiz metin');
  if (type === 'cloze' && passage) need(passage.includes(`(${parseInt(stem, 10)}) ----`), `metinde ${stem} yok`);
  if (type === 'butunluk') {
    need(SENTENCES.every((n) => stem.split(`(${n}) `).length === 2), 'cümle numaraları eksik');
    need(options.join() === SENTENCES.join(), 'seçenekler I-V değil');
  }
  if (type === 'ceviri') need(options.every((o) => isTurkish(o) !== isTurkish(stem)), 'soru ve seçenekler aynı dilde');
  return problems;
}

/** Yazma ve konuşma soruları. Yazmada bölümün süresi soruların toplamıdır; konuşmada düzeltmelere ve puanlatmaya da yer kalır. @param {Record<string, any[]>} prompts @param {'writing'|'speaking'} part @returns {string[]} */
export function checkPrompts(prompts, part) {
  const problems = repeated(Object.values(prompts).flat().map((x) => x.id));
  for (const [set, count] of Object.entries(PROMPTS[part])) {
    const own = prompts[set] ?? [];
    if (own.length !== count) problems.push(`${set}: ${own.length} soru`);
    if (!own.length) continue;
    const minutes = own.reduce((sum, { seconds, prepare = 0 }) => sum + seconds + prepare, 0) / 60;
    const room = MINUTES[part][set];
    if (part === 'writing' ? minutes !== room : minutes > room) problems.push(`${set}: ${minutes} dakika, bölüm ${room} dakika`);
    problems.push(...own.filter(({ text }) => text.split('\n').some(untidy)).map(({ id }) => `${id}: fazla boşluk`));
  }
  return problems;
}

/** İYS biçimindeki konuşma soruları. Seviye sınavının sorusu burada çalışılmaz, yoksa sınav çalışılmış cevabı ölçerdi. @param {Record<string, any[]>} sets @param {string[]} level seviye sınavının soruları @returns {string[]} */
export function checkOral(sets, level) {
  const all = Object.values(sets).flat();
  const times = (list) => list.map(({ seconds, prepare }) => (prepare ? `${seconds} (${prepare})` : seconds)).join(', ');
  return [
    ...(Object.keys(sets).length === ORAL_SETS ? [] : [`${Object.keys(sets).length} takım`]),
    ...Object.entries(sets).filter(([, list]) => times(list) !== ORAL_TIMES).map(([set, list]) => `${set}: süreler ${times(list)}`),
    ...repeated(all.map((x) => x.id)),
    ...[...tally(all.map((x) => x.text))].filter(([, n]) => n > 1).map(([text]) => `iki kez: ${text}`),
    ...all.filter(({ text }) => text.split('\n').some(untidy)).map(({ id }) => `${id}: fazla boşluk`),
    ...all.filter(({ text }) => level.includes(text)).map(({ id }) => `${id}: seviye sınavında da soruluyor`),
  ];
}

/** Yazma ve konuşmanın puanlama ölçeği. @param {any} rubric @returns {string[]} */
export function checkRubric({ version, ...parts }) {
  const problems = version ? [] : ['sürüm yok'];
  for (const part of Object.keys(PROMPTS)) {
    const { criteria, levels, samples } = parts[part];
    const add = (problem) => problems.push(`${part}: ${problem}`);
    CRITERIA.filter((name) => !criteria[name]?.trim()).forEach((name) => add(`ölçüt "${name}" yok`));
    Object.keys(TEXTS).filter((level) => !levels[level]?.trim()).forEach((level) => add(`${level} tanımı yok`));
    const shown = samples.map((x) => x.level).join(' ');
    if (shown !== Object.keys(TEXTS).join(' ')) add(`örnekler ${shown}`);
    if (new Set(samples.map((x) => x.question)).size > 1) add('örneklerin sorusu aynı değil');
    if (part === 'speaking') problems.push(...samples.map(checkMeasured).filter(Boolean));
  }
  return problems;
}

/** Konuşma örneğinin sonundaki satır, uygulamanın ölçtüğü satırla aynı biçimdedir. */
function checkMeasured({ level, text }) {
  const [said, line] = text.split('\nMeasured: ');
  const told = Number(line?.match(/(\d+) words/)?.[1]);
  if (!told) return `speaking ${level}: ölçüm satırı yok`;
  return told !== countWords(said) && `speaking ${level}: ${countWords(said)} kelime, satırda ${told}`;
}

/** Yazma yönergeleri. Kelime aralığını ekran yazar: haftalık süre kısalınca değişir, metindeki sayı onunla çelişirdi. @param {import('../js/core/write.js').Prompt[]} prompts @returns {string[]} */
export function checkWritings(prompts) {
  const problems = [...repeated(prompts.map((x) => x.id)), ...repeated(prompts.map((x) => x.text))];
  for (const { id, kind, text, words, seconds } of prompts) {
    const add = (problem) => problems.push(`${id}: ${problem}`);
    if (text.split('\n').some(untidy)) add('fazla boşluk');
    if (/\d\s+words\b/.test(text)) add('kelime sayısı metinde de yazıyor');
    if (!(words.length === 2 && words[0] < words[1])) add(`kelime aralığı ${words.join('-')}`);
    if (!(seconds > 0)) add(`süre ${seconds}`);
    if (kind === 'iys' && !/\bTWO\b|\bONE\b.*\bONE\b/.test(text)) add('iki fikir istemiyor'); // ODTÜ'nün dört örneği de böyle sorar
  }
  return [...problems, ...miscounted(prompts, WRITINGS)];
}

/** ODTÜ örneğiyle yapılan oturum: içerik kopyalanmaz, yalnızca yönerge ve link. @param {{id: number, title: string, minutes: number, total: number|null, link: string, steps: string[]}} session @returns {string[]} */
export function checkSession({ minutes, total, link, steps }) {
  const problems = [];
  if (!(minutes > 0)) problems.push(`süre ${minutes}`);
  if (total !== null && !(total > 0)) problems.push(`soru sayısı ${total}`);
  if (!/^https:\/\/(epe|dil)\.metu\.edu\.tr\//.test(link)) problems.push('link resmî değil');
  if (!steps.length) problems.push('adım yok');
  if (steps.some(untidy)) problems.push('fazla boşluk');
  return problems;
}

/** Takvimde böyle bir gün var mı: "2027-02-30" yok. */
const isDay = (day) => /^\d{4}-\d\d-\d\d$/.test(day) && new Date(`${day}T00:00:00Z`).toJSON()?.slice(0, 10) === day;

/** Sınav ve başvuru günleri: açılış, kapanış, varsa geç başvuru ve sınav bu sırayla gelir. @param {{id: string, label: string, open: string, close: string, late?: string, exam?: string, url: string}[]} exams @returns {string[]} */
export function checkExams(exams) {
  const problems = repeated(exams.map((x) => x.id));
  for (const { id, label, open, close, late, exam, url } of exams) {
    const add = (problem) => problems.push(`${id}: ${problem}`);
    const days = [open, close, ...[late, exam].filter((day) => day !== undefined)];
    if (!label.trim()) add('ad boş');
    if (!days.every(isDay)) add(`gün "${days.find((day) => !isDay(day))}"`);
    else if (days.join() !== days.toSorted().join()) add('günler sırada değil');
    if (!/^https:\/\/[a-z.]+\.(gov|edu)\.tr\//.test(url)) add('link resmî değil');
  }
  return problems;
}

/** Bugün'deki günlük ipuçları. @param {{tr: string, en: string}[]} tips @returns {string[]} */
export function checkTips(tips) {
  const length = (name, text, max) => (!text.trim() ? `${name} boş` : text.length > max && `${name} ${text.length} karakter`);
  return [
    tips.length !== TIP_COUNT && `${tips.length} ipucu`,
    ...tips.flatMap(({ tr, en }, i) => [length('Türkçesi', tr, 110), length('İngilizcesi', en, 90), [tr, en].some(untidy) && 'fazla boşluk']
      .filter(Boolean).map((p) => `ipucu ${i + 1}: ${p}`)),
    ...[...tally(tips.map((x) => x.tr))].filter(([, n]) => n > 1).map(([tr]) => `iki kez: ${tr}`),
  ].filter(Boolean);
}

/** Konuşma konuları. Öneriler dosya sırasıyla gelir: türler sırada karışıktır, her ilgi alanının B1'de de karşılığı vardır. @param {import('../js/core/topics.js').Topic[]} topics @returns {string[]} */
export function checkTopics(topics) {
  const problems = [...repeated(topics.map((x) => x.id)), ...repeated(topics.map((x) => x.en))];
  for (const { id, en, tr, tags, points } of topics) {
    const add = (text) => problems.push(`${id}: ${text}`);
    if (!en.trim() || !tr.trim()) add('ad boş');
    if (en.length > TOPIC_MAX) add(`${en.length} karakter`);
    if (points.length !== TOPIC_POINTS) add(`${points.length} nokta`);
    tags.filter((tag) => !INTERESTS[tag]).forEach((tag) => add(`etiket "${tag}"`));
    if ([en, tr, ...points].some(untidy)) add('fazla boşluk');
  }
  problems.push(...miscounted(topics, TOPICS));
  const general = topics.filter((x) => x.topic === 'general');
  const easy = general.filter((x) => x.level === 'B1'); // B1'deki kullanıcının gördükleri; B2'deki hepsini görür
  for (const tag of Object.keys(INTERESTS)) {
    const count = easy.filter((x) => x.tags.includes(tag)).length;
    if (count < EASY_PER_INTEREST) problems.push(`${tag}: ${count} kolay konu`);
  }
  return [...problems, ...new Set([easy, general].flatMap(crowds))];
}

/** Aynı türden art arda gelen konular. */
function crowds(topics) {
  let run = 0;
  return topics.flatMap(({ kind }, i) => {
    run = kind === topics[i - 1]?.kind ? run + 1 : 1;
    const ends = kind !== topics[i + 1]?.kind;
    return ends && run > SAME_KIND ? [`art arda ${run} ${kind === 'talk' ? 'anlatım' : 'canlandırma'}`] : [];
  });
}

async function check() {
  const problems = [];
  const checked = new Set();
  const read = async (name) => { checked.add(name); return JSON.parse(await readFile(new URL(name, CONTENT), 'utf8')); };
  const add = (name, found) => problems.push(...found.map((p) => `${name}  ${p}`));

  const { order, forms } = await readLists();
  const { packs, ...listed } = await read('words/index.json');
  const onDisk = (await readdir(new URL('words/', CONTENT))).filter((n) => !['index.json', 'forms.json', 'common.json'].includes(n)).map((n) => n.replace('.json', '')).sort();
  if (JSON.stringify(listed) !== JSON.stringify(order)) add('words/index.json', ['sıra listelerle uyuşmuyor, import-lists çalıştırın']);
  if (JSON.stringify(packs) !== JSON.stringify(onDisk)) add('words/index.json', [`dosyalar değişmiş: ${onDisk.join(' ')}`]);
  const heads = new Set(Object.values(order).flat());
  const dictionary = { gloss: await read('gloss.json'), has: (w) => heads.has(w), irregular: await read('words/forms.json') };
  if (JSON.stringify(dictionary.irregular) !== JSON.stringify(irregularForms(order, forms))) add('words/forms.json', ['listelerle uyuşmuyor, import-lists çalıştırın']);
  add('words/common.json', checkCommon(await read('words/common.json'), order.N1));
  add('gloss', checkShared(dictionary.gloss, dictionary));
  let words = 0;
  for (const name of onDisk) {
    const rows = await read(`words/${name}.json`);
    words += rows.length;
    add(name, [...checkPack(rows, packsOf(order).find((p) => p.name === name)?.words ?? []), ...rows.flatMap((row) => checkWord(row, forms))]);
  }

  const say = await read('say.json');
  add('say', checkSay(say));

  const asked = [];
  for (const [set, perBand] of Object.entries(VOCAB)) {
    const items = await read(`level/vocab-${set}.json`);
    add(`vocab-${set}`, checkVocab(items, perBand, order));
    asked.push(...items.map((x) => x.w));
  }
  add('vocab', [...tally(asked)].filter(([, n]) => n > 1).map(([w]) => `${w}: iki takımda da var`));

  const texts = { reading: await read('level/reading.json'), listening: await read('level/listening.json') };
  for (const [part, list] of Object.entries(texts)) add(part, checkTexts(list, part));
  const recorded = JSON.parse(await readFile(RECORDED, 'utf8').catch(() => '{}'));
  const soundsIn = async (folder) => {
    const place = new URL(`audio/${folder}/`, CONTENT);
    const secondsOf = async (name) => (await stat(new URL(name, place))).size * 8 / (KBPS * 1000);
    return Object.fromEntries(await Promise.all((await readdir(place).catch(() => [])).map(async (name) => [name, await secondsOf(name)])));
  };
  add('listening', checkSounds(texts.listening, await soundsIn('level'), recorded));
  for (const part of Object.keys(PROMPTS)) add(part, checkPrompts(await read(`level/${part}.json`), part));
  add('rubric-r1', checkRubric(await read('level/rubric-r1.json')));

  const shelfOf = async (folder) => {
    const files = (await readdir(new URL(`${folder}/`, CONTENT))).filter((name) => name !== 'index.json');
    const items = await Promise.all(files.map((name) => read(`${folder}/${name}`)));
    add(folder, checkIndex(await read(`${folder}/index.json`), items));
    return items;
  };
  const pieces = await shelfOf('listen');
  add('listen', checkPieces(pieces, dictionary));
  add('listen', checkSounds(pieces.flatMap(recordingsOf), await soundsIn('listen'), recorded));
  const readings = await shelfOf('read');
  add('read', checkReadings(readings, dictionary));

  const practice = await readdir(new URL('practice/', CONTENT));
  const questions = [];
  for (const name of practice.filter((n) => n.startsWith('yokdil-'))) {
    const { items } = await read(`practice/${name}`);
    questions.push(...items.map((q, i) => ({ ...q, id: `${name.replace('.json', '')} soru ${i + 1}` })));
  }
  add('practice', questions.flatMap((q) => checkQuestion(q).map((p) => `${q.id}: ${p}`)));
  add('practice', checkChoices(questions, 5));
  add('practice', [...tally(questions.filter((q) => q.type !== 'cloze').map((q) => q.stem))].filter(([, n]) => n > 1).map(([stem]) => `iki kez: ${stem}`));
  const { sessions } = await read('practice/iys.json');
  add('iys', sessions.flatMap((s) => checkSession(s).map((p) => `${s.title}: ${p}`)));

  const exams = await read('exams.json');
  add('exams', checkExams(exams));

  const oral = await read('practice/oral.json');
  add('oral', checkOral(oral, Object.values(await read('level/speaking.json')).flat().map((x) => x.text)));

  const tips = await read('tips.json');
  add('tips', checkTips(tips));
  const topics = await read('topics.json');
  add('topics', checkTopics(topics));
  const writings = await read('write.json');
  add('write', checkWritings(writings));

  const shipped = (await readdir(CONTENT, { recursive: true })).map((name) => name.replaceAll('\\', '/')).filter((name) => name.endsWith('.json'));
  add('content', shipped.filter((name) => !checked.has(name)).map((name) => `${name}: hiçbir kural bakmıyor`));

  if (problems.length) console.error(problems.join('\n'));
  console.log(`${words} kelime, ${say.length} cümle, ${asked.length} kelime sınavı sorusu, ${texts.reading.length} okuma ve ${texts.listening.length} dinleme metni, ${pieces.length} dinleme parçası, ${readings.length} okuma metni, ${questions.length} YÖKDİL sorusu, ${sessions.length} İYS oturumu, ${Object.values(oral).flat().length} İYS konuşma sorusu, ${tips.length} ipucu, ${topics.length} konu, ${writings.length} yazma yönergesi. ${problems.length} sorun`);
  if (problems.length) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await check();
