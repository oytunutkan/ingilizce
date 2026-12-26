// İçerik dosyalarını denetler: `npm run check`. Kurallar saf işlevlerdir, dosyalar en altta okunur.
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { countWords, CRITERIA } from '../js/core/bridge.js';
import { withGap } from '../js/core/drill.js';
import { LEVELS, MINUTES } from '../js/core/level.js';
import { packsOf } from '../js/core/packs.js';
import { INTERESTS } from '../js/core/topics.js';
import { readLists } from './import-lists.mjs';
import { KBPS, markOf, RECORDED, recordingsOf, sentencesOf, turnsOf } from './make-audio.mjs';

const CONTENT = new URL('../content/', import.meta.url);
const KINDS = ['n', 'v', 'adj', 'adv', 'prep', 'conj', 'pron', 'det', 'num', 'int', 'pref'];
const TR_MAX = 40;
const NOTE_MAX = 140;
const PLACE_SHARE = [0.15, 0.35];
/** Art arda iki sorunun cevabı aynı harfte olabilir: rastgele yerlerde bu, dörtte bir olur. */
const SAME_PLACE = [0.1, 0.4];
const LENGTH_SLACK = 0.1; // doğru şık, rastgele beklenenden en çok bu kadar daha sık en uzun olabilir
const WHY_MAX = 400;
const TIP_COUNT = 30;
const QUESTION_KINDS = ['kelime', 'dilbilgisi', 'cloze', 'tamamlama', 'ceviri', 'paragraf', 'butunluk', 'okuma'];
const WITH_GAP = ['kelime', 'dilbilgisi', 'tamamlama', 'paragraf'];
const WITH_TEXT = ['cloze', 'okuma'];
const SENTENCES = ['I', 'II', 'III', 'IV', 'V'];
/** Okuma ve dinlemede her düzeyin metin sayısı ve okuma metninin uzunluğu. */
const TEXTS = { A2: { count: 2, words: [120, 160] }, B1: { count: 3, words: [180, 240] }, B2: { count: 3, words: [260, 340] }, C1: { count: 2, words: [350, 450] } };
const TEXT_QUESTIONS = 5;
const SAME_LETTER_MAX = 3; // hep aynı harfi işaretleyen, bir metinde beşte dört alamasın
/** İkisi kadın, ikisi erkek olmak üzere dörder Amerikan ve İngiliz sesi. */
const VOICES = ['af_heart', 'af_bella', 'am_michael', 'am_fenrir', 'bf_emma', 'bf_isabella', 'bm_george', 'bm_fable'];
const SPEED = [0.6, 1.2];
/** Kaydın dakikadaki kelimesi. ODTÜ'nün örnek sınavlarında (yaklaşık B2) anlatım 132-159, karşılıklı konuşma 169-185. */
const PACE = { A2: [110, 130], B1: [130, 150], B2: [145, 175], C1: [160, 180] };
/** Dinleme parçasının türleri: okunan kelime, soru sayısı ve kaydın saniyesi. */
const PIECES = {
  short: { words: [150, 280], questions: [1, 2], seconds: [60, 125] },
  long: { words: [600, 780], questions: [5, 5], seconds: [225, 315] },
  notes: { words: [1050, 1250], questions: [6, 6], seconds: [420, 510] },
};
const PIECE_PACE = { conversation: [160, 190], talk: [130, 165] };
const PIECE_LEVELS = ['B1', 'B1+', 'B2', 'B2+'];
const DICTATION_WORDS = [6, 14];
const HARD_SHARE = 0.06;
const isLong = (x) => x.kind === 'long';
const SHELF = [['uzun', isLong, 12], ['not alma', (x) => x.kind === 'notes', 8], ['kısa', (x) => x.kind === 'short', 12],
  ['bilgisayar', (x) => x.topic === 'cs', 6], ['uzun konuşma', (x) => isLong(x) && Boolean(x.voices), 6], ['zor uzun', (x) => isLong(x) && x.level === 'B2+', 4]];
/** Kelime listelerinde olmayan, ama ilk derslerde öğrenilenler. */
const BASICS = new Set(`zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty
  thirty forty fifty sixty seventy eighty ninety hundred thousand million billion first second third fourth fifth sixth seventh eighth ninth tenth
  monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december
  hi hello hey bye goodbye ok okay yeah yep nope oh ah wow hmm uh um mr mrs ms dr mom dad o'clock am pm tv`.split(/\s+/));
const TOPICS = [['anlatım', (x) => x.kind === 'talk', 60], ['canlandırma', (x) => x.kind === 'role', 40], ['bilgisayar', (x) => x.topic === 'cs', 20], ['B1', (x) => x.level === 'B1', 60]];
const WRITINGS = [['kısa', (x) => x.kind === 'short', 26], ['sınav biçimi', (x) => x.kind === 'iys', 8], ['bilgisayar', (x) => x.topic === 'cs', 6]];
const TOPIC_MAX = 70;
const TOPIC_POINTS = 3;
const EASY_PER_INTEREST = 4;
const SAME_KIND = 3;
const ORAL_SETS = 8;
/** İYS konuşmasının her takımdaki süreleri, saniye; hazırlık ayraç içinde. */
const ORAL_TIMES = '60, 60, 90, 90, 120 (60)';
const PROMPTS = { writing: { full: 2, short1: 1 }, speaking: { full: 5, short1: 5 } };

const untidy = (text) => /^\s|\s$|\s{2}/.test(text);
const tokens = (text) => text.toLowerCase().match(/\p{L}+/gu) ?? [];
const uses = (text, forms) => tokens(text).some((t) => forms.has(t));
const outside = (n, [min, max]) => !(n >= min && n <= max);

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

const tally = (list) => list.reduce((counts, x) => counts.set(x, (counts.get(x) ?? 0) + 1), new Map());
/** Sayısı tutmayan kümeler. @param {any[]} list @param {[string, (x: any) => boolean, number][]} shares ad, koşul, olması gereken */
const miscounted = (list, shares) => shares.map(([name, fits, wanted]) => [name, list.filter(fits).length, wanted])
  .filter(([, count, wanted]) => count !== wanted).map(([name, count, wanted]) => `${name}: ${count}, ${wanted} olmalı`);
const repeated = (ids) => [...tally(ids)].filter(([, n]) => n > 1).map(([id, n]) => `${id}: ${n} kez`);

/** Dosyada olması gereken her kelime tam bir kez bulunur. @param {any[][]} rows @param {string[]} words @returns {string[]} */
export function checkPack(rows, words) {
  const counts = tally(rows.map(([w]) => w));
  return [
    ...words.filter((w) => counts.get(w) !== 1).map((w) => (counts.has(w) ? `${w}: ${counts.get(w)} kez` : `${w}: eksik`)),
    ...[...counts.keys()].filter((w) => !words.includes(w)).map((w) => `${w}: bu dosyanın kelimesi değil`),
  ];
}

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

/** Seçenekler birbirinden farklıdır; doğru cevap yerinden de uzunluğundan da anlaşılmaz. @param {{id?: string, w?: string, type?: string, options: string[], answer: number}[]} items @param {number} optionCount @returns {string[]} */
export function checkChoices(items, optionCount) {
  const problems = [];
  const places = Array(optionCount).fill(0);
  for (const { id, w, options, answer } of items) {
    const add = (text) => problems.push(`${id ?? w}: ${text}`);
    if (options.length !== optionCount) add(`${options.length} seçenek`);
    if (new Set(options).size !== options.length) add('aynı seçenek iki kez');
    if (options.some((o) => !o || untidy(o))) add('boş ya da boşluklu seçenek');
    if (options[answer] === undefined) add('cevap yok');
    else places[answer] += 1;
  }
  places.forEach((n, i) => {
    const share = n / items.length;
    if (share < PLACE_SHARE[0] || share > PLACE_SHARE[1]) problems.push(`cevap yeri ${i + 1}: %${Math.round(share * 100)}`);
  });
  const written = items.filter((q) => q.type !== 'butunluk'); // I-V seçeneklerinin uzunluğu ipucu değildir
  const longest = written.filter(({ options, answer }) => options.every((o, i) => i === answer || o.length < options[answer]?.length)).length / written.length;
  if (longest > 1 / optionCount + LENGTH_SLACK) problems.push(`doğru şık %${Math.round(longest * 100)} soruda en uzun`);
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

/** Dinleme parçasının sesleri; karşılıklı konuşmada her satırı kimin söylediği bellidir. */
function checkVoices({ text, voice, voices, speed }) {
  const turns = voices ? turnsOf({ text, voices }) : [];
  return [
    ...(voices ? Object.values(voices) : [voice]).filter((v) => !VOICES.includes(v)).map((v) => `ses "${v}"`),
    ...turns.filter((t) => !t.name).map((t) => `konuşan belli değil: ${t.said}`),
    ...Object.keys(voices ?? {}).filter((name) => !turns.some((t) => t.name === name)).map((name) => `hiç konuşmayan: ${name}`),
    ...(outside(speed, SPEED) ? [`hız ${speed}`] : []),
  ];
}

const spokenWords = ({ text, voices = {} }) => turnsOf({ text, voices }).reduce((sum, { said }) => sum + countWords(said), 0);

/** Metnin başlığı, boşlukları, sesleri ve soruları. @param {any} item @param {[number, number]} count soru sayısı @returns {string[]} */
function checkAsked(item, count) {
  const { id, title, text, questions } = item;
  const problems = [];
  const add = (problem) => problems.push(`${id}: ${problem}`);
  if (!title.trim()) add('başlık boş');
  if ([title, ...text.split('\n\n')].some(untidy)) add('fazla boşluk');
  if ('speed' in item) checkVoices(item).forEach(add);
  if (outside(questions.length, count)) add(`${questions.length} soru`);
  const sameLetter = Math.max(...tally(questions.map((x) => x.answer)).values());
  if (sameLetter > SAME_LETTER_MAX) add(`${sameLetter} soruda aynı harf doğru`);
  questions.forEach(({ q, why }, i) => {
    const note = (problem) => problems.push(`${id} soru ${i + 1}: ${problem}`);
    if (!why.trim()) note('açıklama boş');
    if (why.length > WHY_MAX) note(`açıklama ${why.length} karakter`);
    if (!q.trim()) note('soru boş');
    if ([q, why.trim() && why].some(untidy)) note('fazla boşluk');
  });
  return problems;
}

/** Metinlerin bütün şıkları birlikte: doğru cevap yerinden, uzunluğundan ve komşusundan anlaşılmaz. @param {any[]} texts @returns {string[]} */
const checkAnswers = (texts) => [
  ...checkChoices(texts.flatMap(({ id, questions }) => questions.map((x, i) => ({ ...x, id: `${id} soru ${i + 1}` }))), 4),
  ...checkNeighbors(texts),
];

/** Seviye sınavının okuma ya da dinleme metinleri. @param {any[]} texts @param {'reading'|'listening'} part @returns {string[]} */
export function checkTexts(texts, part) {
  const levels = tally(texts.map((x) => x.level));
  const problems = [
    ...Object.entries(TEXTS).filter(([level, { count }]) => levels.get(level) !== count).map(([level]) => `${level}: ${levels.get(level) ?? 0} metin`),
    ...repeated(texts.map((x) => x.id)),
  ];
  for (const item of texts) {
    const { id, level, text } = item;
    if (!TEXTS[level]) problems.push(`${id}: düzey "${level}"`);
    else if (part === 'reading' && outside(countWords(text), TEXTS[level].words)) problems.push(`${id}: ${countWords(text)} kelime`);
    problems.push(...checkAsked(item, [TEXT_QUESTIONS, TEXT_QUESTIONS]));
  }
  return [...problems, ...checkAnswers(texts)];
}

const isBasic = (w) => w.length === 1 || w.endsWith("n't") || BASICS.has(w) || BASICS.has(w.replace(/s$/, '')); // "Sundays", "hundreds"
const isPhrase = (key) => /[\s-]/.test(key);
/** Metnin kelimeleri; "she'll" → she, "Mary's" → Mary. */
const bareWords = (text) => (text.replaceAll('’', "'").match(/\p{L}+(?:'\p{L}+)*/gu) ?? []).map((w) => w.replace(/'(?:s|re|ve|ll|d|m)$/i, ''));
const outsideLists = (text, known) => bareWords(text).filter((w) => !isBasic(w.toLowerCase()) && !known(w.toLowerCase()));
const phraseIn = (phrase) => new RegExp(`(?<!\\p{L})${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\p{L})`, 'giu');
/** Açıklamalarda kelimenin kendisi ya da küçük harfle yazılışı. */
const glossed = (word, gloss) => [word, word.toLowerCase()].find((w) => Object.hasOwn(gloss, w));

/**
 * Listelerde olmayan ve açıklanmamış kelimeler. Açıklama metindeki biçime yazılır, özel adınki null'dır; kalıp ("by the way") bütün olarak açıklanır.
 * @param {string} text @param {{known: (word: string) => boolean, gloss: Record<string, string|null>}} options `known`: küçük harfli biçim listelerde mi @returns {string[]}
 */
export function unknownWords(text, { known, gloss }) {
  const rest = Object.keys(gloss).filter(isPhrase).reduce((left, phrase) => left.replace(phraseIn(phrase), ' '), text);
  return [...new Set(outsideLists(rest, known).filter((w) => glossed(w, gloss) === undefined))];
}

/** Dinleme parçası. @param {any} piece @param {(word: string) => boolean} known @returns {string[]} */
export function checkPiece(piece, known) {
  const { id, kind, level, topic, text, voices = {}, dictate, gloss } = piece;
  const rule = PIECES[kind];
  if (!rule) return [`${id}: tür "${kind}"`];
  const turns = turnsOf({ text, voices }).map(({ said }) => said);
  const said = turns.join('\n');
  const problems = [];
  const add = (problem) => problems.push(`${id}: ${problem}`);

  if (outside(spokenWords(piece), rule.words)) add(`${spokenWords(piece)} kelime`);
  if (!PIECE_LEVELS.includes(level)) add(`düzey "${level}"`);
  if (!['cs', 'general'].includes(topic)) add(`konu "${topic}"`);
  problems.push(...checkAsked(piece, rule.questions));

  const sentences = turns.flatMap(sentencesOf);
  if (dictate.length !== 2) add(`${dictate.length} dikte cümlesi`);
  else if (dictate[0] === dictate[1]) add('dikte cümleleri aynı');
  for (const sentence of dictate) {
    if (!sentences.includes(sentence)) add(`metinde yok: ${sentence}`);
    else if (outside(countWords(sentence), DICTATION_WORDS)) add(`dikte ${countWords(sentence)} kelime`);
  }

  unknownWords(said, { known, gloss }).forEach((w) => add(`açıklaması yok: ${w}`));
  const hard = outsideLists(said, known).filter((w) => gloss[glossed(w, gloss)] !== null).length / countWords(said);
  if (hard > HARD_SHARE) add(`listelerde olmayan kelime %${(hard * 100).toFixed(1).replace('.', ',')}`);
  const used = new Set(bareWords(said).flatMap((w) => [w, w.toLowerCase()]));
  for (const [key, meaning] of Object.entries(gloss)) {
    if (meaning?.trim() === '') add(`"${key}" açıklaması boş`);
    if (meaning?.length > TR_MAX) add(`"${key}" açıklaması ${meaning.length} karakter`);
    if (!(isPhrase(key) ? phraseIn(key).test(said) : used.has(key))) add(`metinde geçmiyor: ${key}`);
  }
  const passive = said.match(/\b(?:is|are|was|were|be|been) used to\b/i);
  if (passive) add(`ses yanlış okur: ${passive[0]}`);
  return problems;
}

/** Listedeki satır, parçanın dosyasındakiyle aynıdır; uygulama sırayı ve başlığı listeden, metni dosyadan okur. @param {any[]} index @param {any[]} pieces @returns {string[]} */
export function checkIndex(index, pieces) {
  const own = new Map(pieces.map((x) => [x.id, x]));
  const differing = (line) => ['kind', 'level', 'topic', 'title'].filter((key) => line[key] !== own.get(line.id)[key]);
  return [
    ...index.flatMap((line) => {
      if (!own.has(line.id)) return [`${line.id}: dosyası yok`];
      return differing(line).length ? [`${line.id}: listede ${differing(line).join(' ve ')} başka`] : [];
    }),
    ...pieces.filter(({ id }) => !index.some((line) => line.id === id)).map(({ id }) => `${id}: listede yok`),
  ];
}

/** Bütün dinleme parçaları. @param {any[]} pieces @param {(word: string) => boolean} known @returns {string[]} */
export const checkPieces = (pieces, known) => [
  ...repeated(pieces.map((x) => x.id)), ...repeated(pieces.map((x) => x.title)),
  ...pieces.flatMap((x) => checkPiece(x, known)),
  ...miscounted(pieces, SHELF), ...checkAnswers(pieces),
];

/** Her dinleme metninin kendi sesi vardır; ses metnin şimdiki hâlini, düzeyine ya da türüne uyan hızda ve sürede okur. @param {any[]} texts @param {Record<string, number>} sounds dosya adı → saniye @param {Record<string, string>} recorded @returns {string[]} */
export function checkSounds(texts, sounds, recorded) {
  const problemsOf = (item) => {
    const seconds = sounds[`${item.id}.mp3`];
    if (!seconds) return ['ses yok'];
    if (recorded[item.id] !== markOf(item)) return ['ses eski metni okuyor'];
    const rate = Math.round(spokenWords(item) / seconds * 60);
    const pace = item.kind ? PIECE_PACE[item.voices ? 'conversation' : 'talk'] : PACE[item.level];
    const lasts = Math.round(seconds);
    return [[lasts, PIECES[item.kind]?.seconds, `${lasts} saniye`], [rate, pace, `dakikada ${rate} kelime`]]
      .filter(([n, range]) => range && outside(n, range)).map(([, range, found]) => `${found}, ${range.join('-')} olmalı`);
  };
  return [
    ...texts.flatMap((x) => problemsOf(x).map((problem) => `${x.id}: ${problem}`)),
    ...Object.keys(sounds).filter((name) => !texts.some(({ id }) => `${id}.mp3` === name)).map((name) => `${name}: metni yok`),
  ];
}

/** Elle karıştırılan yerlerde aynı harf hemen hiç yinelenmez, son soru elemeyle bulunur. */
function checkNeighbors(texts) {
  const same = texts.flatMap(({ questions }) => questions.slice(1).map((x, i) => x.answer === questions[i].answer));
  const share = same.filter(Boolean).length / same.length;
  return outside(share, SAME_PLACE) ? [`art arda aynı cevap %${Math.round(share * 100)}`] : [];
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
  const read = async (name) => JSON.parse(await readFile(new URL(name, CONTENT), 'utf8'));
  const add = (name, found) => problems.push(...found.map((p) => `${name}  ${p}`));

  const { order, forms } = await readLists();
  const { packs, ...listed } = await read('words/index.json');
  const onDisk = (await readdir(new URL('words/', CONTENT))).filter((n) => n !== 'index.json').map((n) => n.replace('.json', '')).sort();
  if (JSON.stringify(listed) !== JSON.stringify(order)) add('words/index.json', ['sıra listelerle uyuşmuyor, import-lists çalıştırın']);
  if (JSON.stringify(packs) !== JSON.stringify(onDisk)) add('words/index.json', [`dosyalar değişmiş: ${onDisk.join(' ')}`]);
  let words = 0;
  for (const name of onDisk) {
    const rows = await read(`words/${name}.json`);
    words += rows.length;
    add(name, [...checkPack(rows, packsOf(order).find((p) => p.name === name)?.words ?? []), ...rows.flatMap((row) => checkWord(row, forms))]);
  }

  const say = await read('say.json');
  add('say', checkSay(say));

  const tests = { 'vocab-full': 12, 'vocab-short1': 8 };
  const asked = [];
  for (const [name, perBand] of Object.entries(tests)) {
    const items = await read(`level/${name}.json`);
    add(name, checkVocab(items, perBand, order));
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

  const files = (await readdir(new URL('listen/', CONTENT))).filter((name) => name !== 'index.json');
  const pieces = await Promise.all(files.map((name) => read(`listen/${name}`)));
  const listedForms = new Set([...forms.values()].flatMap((own) => [...own]).map((w) => w.toLowerCase()));
  add('listen', checkIndex(await read('listen/index.json'), pieces));
  add('listen', checkPieces(pieces, (w) => listedForms.has(w)));
  add('listen', checkSounds(pieces.flatMap(recordingsOf), await soundsIn('listen'), recorded));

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

  const oral = await read('practice/oral.json');
  add('oral', checkOral(oral, Object.values(await read('level/speaking.json')).flat().map((x) => x.text)));

  const tips = await read('tips.json');
  add('tips', checkTips(tips));
  const topics = await read('topics.json');
  add('topics', checkTopics(topics));
  const writings = await read('write.json');
  add('write', checkWritings(writings));

  if (problems.length) console.error(problems.join('\n'));
  console.log(`${words} kelime, ${say.length} cümle, ${asked.length} kelime sınavı sorusu, ${texts.reading.length} okuma ve ${texts.listening.length} dinleme metni, ${pieces.length} dinleme parçası, ${questions.length} YÖKDİL sorusu, ${sessions.length} İYS oturumu, ${Object.values(oral).flat().length} İYS konuşma sorusu, ${tips.length} ipucu, ${topics.length} konu, ${writings.length} yazma yönergesi. ${problems.length} sorun`);
  if (problems.length) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await check();
