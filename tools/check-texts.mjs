// Sorulu metinlerin kuralları: seviye sınavının metinleri, okuma metinleri, dinleme parçaları ve kayıtları.
import { countWords } from '../js/core/bridge.js';
import { listedWords, lookUp, wordsIn } from '../js/core/lemma.js';
import { checkChoices, checkMeaning, miscounted, outside, repeated, tally, untidy, WHY_MAX } from './check-common.mjs';
import { markOf, sentencesOf, turnsOf } from './make-audio.mjs';

/** Okuma ve dinlemede her düzeyin metin sayısı ve okuma metninin uzunluğu. */
export const TEXTS = { A2: { count: 2, words: [120, 160] }, B1: { count: 3, words: [180, 240] }, B2: { count: 3, words: [260, 340] }, C1: { count: 2, words: [350, 450] } };
const TEXT_QUESTIONS = 5;
const SAME_LETTER_MAX = 3; // hep aynı harfi işaretleyen, bir metinde beşte dört alamasın
/** Art arda iki sorunun cevabı aynı harfte olabilir: rastgele yerlerde bu, dörtte bir olur. */
const SAME_PLACE = [0.1, 0.4];
/** İkisi kadın, ikisi erkek olmak üzere dörder Amerikan ve İngiliz sesi. */
const VOICES = ['af_heart', 'af_bella', 'am_michael', 'am_fenrir', 'bf_emma', 'bf_isabella', 'bm_george', 'bm_fable'];
const SPEED = [0.6, 1.2];
/** Kaydın dakikadaki kelimesi. ODTÜ'nün örnek sınavlarında (yaklaşık B2) anlatım 132-159, karşılıklı konuşma 169-185. */
const PACE = { A2: [110, 130], B1: [130, 150], B2: [145, 175], C1: [160, 180] };
const PIECE_LEVELS = ['B1', 'B1+', 'B2', 'B2+'];
/** Dinleme parçasının türleri: okunan kelime, soru sayısı ve kaydın saniyesi. */
const PIECES = {
  short: { words: [150, 280], questions: [1, 2], levels: PIECE_LEVELS, seconds: [60, 125] },
  long: { words: [600, 780], questions: [5, 5], levels: PIECE_LEVELS, seconds: [225, 315] },
  notes: { words: [1050, 1250], questions: [6, 6], levels: PIECE_LEVELS, seconds: [420, 510] },
};
/** Okuma metninin türleri. ODTÜ sınavındaki dört metin 800-1.000 kelimedir, her birine altı soru sorulur. */
const READINGS = {
  iys: { words: [800, 1000], questions: [6, 6], levels: ['B2'] },
  normal: { words: [350, 500], questions: [4, 4], levels: ['B1', 'B1+', 'B2'] },
};
const PIECE_PACE = { conversation: [160, 190], talk: [130, 165] };
const DICTATION_WORDS = [6, 14];
const HARD_SHARE = 0.06;
const isLong = (x) => x.kind === 'long';
const READING_SHELF = [['İYS uzunluğunda', (x) => x.kind === 'iys', 8], ['normal', (x) => x.kind === 'normal', 36], ['bilgisayar', (x) => x.topic === 'cs', 10]];
const PIECE_SHELF = [['uzun', isLong, 12], ['not alma', (x) => x.kind === 'notes', 8], ['kısa', (x) => x.kind === 'short', 60],
  ['bilgisayar', (x) => x.topic === 'cs', 16], ['uzun konuşma', (x) => isLong(x) && Boolean(x.voices), 6], ['zor uzun', (x) => isLong(x) && x.level === 'B2+', 4]];
/** Kelime listelerinde olmayan, ama ilk derslerde öğrenilenler. */
const BASICS = new Set(`zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty
  thirty forty fifty sixty seventy eighty ninety hundred thousand million billion first second third fourth fifth sixth seventh eighth ninth tenth
  monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december
  hi hello hey bye goodbye ok okay yeah yep nope oh ah wow hmm uh um mr mrs ms dr mom dad o'clock am pm tv`.split(/\s+/));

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

/** @typedef {import('../js/core/lemma.js').Words} Words */

const wordParts = (text, words) => wordsIn(text, words).filter(({ word }) => word);

/** Sözlükte bulunmayan kelimeler: dokunan, Türkçesini göremezdi. @param {string} text @param {Words} words @returns {string[]} */
export const unknownWords = (text, words) => [...new Set(wordParts(text, words)
  .filter(({ text: form, key }) => !key && !lookUp(form, words).length).map(({ text: form }) => form))];

/** Metnin kendi açıklamaları: özel adlar ve burada ortak sözlüktekinden başka anlama gelenler. @param {string} text @param {Words['gloss']} own @param {Words} words @returns {string[]} */
export function checkGloss(text, own, words) {
  const all = Object.entries({ ...words.gloss, ...own }).map(([key, tr]) => [key, tr ?? '']); // özel adlar da bulunsun
  const named = { ...words, gloss: Object.fromEntries(all) };
  const used = new Set(wordParts(text, named).flatMap(({ text: form, key }) => key ?? lookUp(form, named).map(({ w }) => w)));
  return Object.entries(own).flatMap(([key, tr]) => {
    if (!used.has(key)) return [`metinde geçmiyor: ${key}`];
    if (words.gloss[key] === tr) return [`ortak sözlükte aynısı var: ${key}`];
    return tr === null ? [] : checkMeaning(key, tr);
  });
}

const isBasic = (w) => w.length === 1 || BASICS.has(w) || BASICS.has(w.replace(/s$/, '')); // "Sundays", "hundreds"

/** "Italy", "Dutch": sözlükte büyük harfle yazılan. @param {string} form @param {Words} words */
const isCapital = (form, words) => /^\p{Lu}/u.test(lookUp(form, words)[0]?.w ?? '');

/** Listelerde olmayan kelimelerin payı; adlar, ülkeler, diller ve ilk derslerin kelimeleri zor sayılmaz. @param {string} text @param {Words} words */
function hardShare(text, words) {
  const forms = wordParts(text, words).flatMap(({ text: part }) => part.replaceAll('’', "'").match(/\p{L}+(?:'\p{L}+)*/gu));
  const isHard = (form) => !isBasic(form.toLowerCase().replace(/'s$/, '')) && !isCapital(form, words) && !listedWords(form, words.has, words.irregular).length;
  return forms.filter(isHard).length / countWords(text);
}

/** Metnin kelimeleri: hepsinin Türkçesi vardır, zoru azdır. @param {{text: string, gloss: Words['gloss']}} item @param {Words} words @param {string} [said] konuşanların adları olmadan @returns {string[]} */
function checkLanguage({ text, gloss }, words, said = text) {
  const all = { ...words, gloss: { ...words.gloss, ...gloss } };
  const hard = hardShare(said, all);
  return [
    ...unknownWords(text, all).map((w) => `açıklaması yok: ${w}`),
    ...(hard > HARD_SHARE ? [`listelerde olmayan kelime %${(hard * 100).toFixed(1).replace('.', ',')}`] : []),
    ...checkGloss(text, gloss, words),
  ];
}

/** Okuma metni ile dinleme parçasının ortak kuralları. @param {any} item @param {{words: number[], questions: number[], levels: string[]}} rule @param {Words} words @param {string} [said] konuşanların adları olmadan @returns {string[]} */
function checkItem(item, rule, words, said = item.text) {
  const { id, level, topic } = item;
  const length = countWords(said);
  const add = (problem) => `${id}: ${problem}`;
  return [
    ...(outside(length, rule.words) ? [add(`${length} kelime`)] : []),
    ...(rule.levels.includes(level) ? [] : [add(`düzey "${level}"`)]),
    ...(['cs', 'general'].includes(topic) ? [] : [add(`konu "${topic}"`)]),
    ...checkAsked(item, rule.questions),
    ...checkLanguage(item, words, said).map(add),
  ];
}

/** Dinleme parçası. @param {any} piece @param {Words} words @returns {string[]} */
export function checkPiece(piece, words) {
  const { id, kind, text, voices = {}, dictate } = piece;
  const rule = PIECES[kind];
  if (!rule) return [`${id}: tür "${kind}"`];
  const turns = turnsOf({ text, voices }).map(({ said }) => said);
  const said = turns.join('\n');
  const problems = checkItem(piece, rule, words, said);
  const add = (problem) => problems.push(`${id}: ${problem}`);

  const sentences = turns.flatMap(sentencesOf);
  if (dictate.length !== 2) add(`${dictate.length} dikte cümlesi`);
  else if (dictate[0] === dictate[1]) add('dikte cümleleri aynı');
  for (const sentence of dictate) {
    if (!sentences.includes(sentence)) add(`metinde yok: ${sentence}`);
    else if (outside(countWords(sentence), DICTATION_WORDS)) add(`dikte ${countWords(sentence)} kelime`);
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

/** Bütün dinleme parçaları. @param {any[]} pieces @param {Words} words @returns {string[]} */
export const checkPieces = (pieces, words) => [
  ...repeated(pieces.map((x) => x.id)), ...repeated(pieces.map((x) => x.title)),
  ...pieces.flatMap((x) => checkPiece(x, words)),
  ...miscounted(pieces, PIECE_SHELF), ...checkAnswers(pieces),
];

/** Okuma metni. @param {any} item @param {Words} words @returns {string[]} */
export function checkReading(item, words) {
  const rule = READINGS[item.kind];
  return rule ? checkItem(item, rule, words) : [`${item.id}: tür "${item.kind}"`];
}

/** Bütün okuma metinleri. @param {any[]} texts @param {Words} words @returns {string[]} */
export const checkReadings = (texts, words) => [
  ...repeated(texts.map((x) => x.id)), ...repeated(texts.map((x) => x.title)),
  ...texts.flatMap((x) => checkReading(x, words)),
  ...miscounted(texts, READING_SHELF), ...checkAnswers(texts),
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
