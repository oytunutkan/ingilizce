// Metindeki kelimeler: hangi parçalar dokunulabilir, çekimli biçim hangi maddenin, kelime hangi cümlede geçiyor.

/**
 * Metnin sözlüğü. `gloss`: listelerde olmayan ya da burada başka anlama gelen kelimeler ve kalıplar, özel adınki null'dır;
 * `has`: kelime listelerde mi; `irregular`: kuralla bulunamayan biçimler (`content/words/forms.json`).
 * @typedef {{gloss: Record<string, string|null>, has: (w: string) => boolean, irregular: Record<string, string|string[]>}} Words
 */

const SHORT = new Map([["can't", 'can'], ["won't", 'will'], ["shan't", 'shall']]);
/** Kısaltmada saklı kelimeler; kalıp bunlarla da tanınır: "I'd like" → would like. 's yalnız "be" sayılır, "it's a good time" eğlenmek değildir. */
const HIDDEN = new Map(Object.entries({ d: ['would', 'had'], ll: ['will'], ve: ['have'], re: ['be'], m: ['be'], s: ['be'], t: ['not'] }));

const setOf = (words) => new Set(words.split(' '));
/** Kalıpta yalnız yazıldığı gibi aranır: "so those" ve "so that's", "so that" değildir. */
const PRONOUNS = setOf('i you he she it we they this that who');
/** Kalıptaki "one's" yerine gelenler. */
const OWNERS = setOf('my your his her its our their');
/** Fiil ile ekinin arasına girebilenler: "pick it up". */
const OBJECTS = setOf('it them him her me us you');
const PARTICLES = setOf('out away back together apart alone');
/** Ardından isim gelirse fiilin eki değil, ismin edatıdır: "put it on the table". */
const PREPOSITIONS = setOf('up down on off in over around through along by');
/** İsmin başında durabilenler. */
const OPENERS = new Set([...OWNERS, ...setOf('the a an this that these those some any each every another')]);

/** Ek ve yerine gelebilecekler, en olasıdan başlayarak: "rated" önce "rate", sonra "rat" olur. */
const ENDINGS = Object.entries({
  s: [''], es: [''], ies: ['y'], ings: ['e', ''],
  ed: ['e', ''], ied: ['y'],
  ing: ['e', ''], ying: ['ie'],
  er: ['e', ''], ier: ['y'],
  est: ['e', ''], iest: ['y'],
  ly: ['', 'le', 'e'], ily: ['y'], ally: [''],
});

const plain = (text) => text.replaceAll('’', "'");

/** Kısaltması ve iyelik eki atılmış biçim: "don't" → do, "Mary's" → Mary. */
const uncut = (form) => SHORT.get(form.toLowerCase()) ?? form.replace(/n't$/i, '').replace(/'(?:s|re|ve|ll|d|m)?$/i, '');

/** Biçimin çekildiği kelime olabilecekler. @param {string} form @returns {string[]} */
function basesOf(form) {
  const stems = ENDINGS.filter(([ending]) => form.endsWith(ending)).flatMap(([ending, others]) => others.map((other) => form.slice(0, -ending.length) + other));
  return [...stems, ...stems.filter((stem) => /([^aeiou])\1$/.test(stem)).map((stem) => stem.slice(0, -1))]; // "stopped"
}

/**
 * Metindeki kelimenin ya da kalıbın maddeleri: önce yazıldığı gibi, sonra yalın hâliyle aranır. Türkçesi metnin sözlüğündeyse `tr` ile gelir, listelerdeyse kelime dosyasından okunur.
 * İki maddeye ait biçimde ikisi de gelir ("left" → leave ve left); bulunamazsa boş.
 * @param {string} form @param {Words} words @returns {{w: string, tr?: string|null}[]}
 */
export function lookUp(form, { gloss, has, irregular }) {
  const written = plain(form);
  const bare = uncut(written);
  const lower = bare.toLowerCase();
  const entry = (w) => Object.hasOwn(gloss, w) && [{ w, tr: gloss[w] }];
  const exact = [written, written.toLowerCase(), bare, lower].map(entry).find(Boolean);
  if (exact) return exact;
  const listed = (Object.hasOwn(irregular, lower) ? [irregular[lower]].flat() : [lower]).filter(has);
  if (listed.length) return listed.map((w) => ({ w }));
  return [bare, lower].flatMap(basesOf).map((base) => entry(base) || (has(base) && [{ w: base }])).find(Boolean) ?? [];
}

/** Biçimin listelerdeki maddeleri. @param {string} form @param {Words['has']} has @param {Words['irregular']} [irregular] @returns {string[]} */
export const listedWords = (form, has, irregular = {}) => lookUp(form, { gloss: {}, has, irregular }).map(({ w }) => w);

/** Sayıya bitişik harfler kelime değildir: "1950s", "3D". @param {string} text */
const tokensOf = (text) => [...text.matchAll(/\p{L}+(?:['’]\p{L}+)*/gu)].filter(({ index }) => !/\p{N}/u.test(text.charAt(index - 1)))
  .map(({ 0: form, index }) => ({ form, at: index, end: index + form.length }));
/** Kelimelerin arasındaki yazı: boşluk, kısa çizgi. */
const gapBefore = (text, tokens, i) => text.slice(tokens[i - 1].end, tokens[i].at);

/** Sözlükteki kalıplar: uzunu önce, eşitlerden sonra yazılan önce; metnin kendi açıklamaları en sonda yazılıdır. @param {Words['gloss']} gloss */
const phrasesOf = (gloss) => Object.keys(gloss).reverse().filter((key) => /[^\p{L}'’]/u.test(key)).map((key) => {
  const tokens = tokensOf(key);
  const isName = gloss[key] === null;
  return { key, isName, wanted: tokens.map(({ form }) => (isName ? plain(form) : plain(form).toLowerCase())), gaps: tokens.map((_, i) => i && gapBefore(key, tokens, i)) };
}).sort((a, b) => b.wanted.length - a.wanted.length);

/** Kelimenin kalıplarda karşılayabildikleri. @param {string} form @param {Words} words */
function readingsOf(form, words) {
  const forms = [form, ...lookUp(form, words).map(({ w }) => w), ...listedWords(form, words.has, words.irregular), ...(HIDDEN.get(/'(\p{L}+)$/u.exec(form)?.[1].toLowerCase()) ?? [])];
  return new Set(forms.map((x) => x.toLowerCase()));
}

/**
 * Paragrafın parçaları: her kelime ya da kalıp ve aradaki yazı. Özel adlar yazıya katılır; kalıp her çekimiyle ve nesnesi araya girmişken de tanınır ("gave it up").
 * @param {string} text @param {Words} words @returns {{text: string, at: number, word: boolean, key?: string}[]} `key` kalıbın sözlükteki yazılışı
 */
export function wordsIn(text, words) {
  const phrases = phrasesOf(words.gloss);
  const tokens = tokensOf(text).map((token) => {
    const written = plain(token.form);
    return { ...token, written, bare: uncut(written), lower: written.toLowerCase(), readings: readingsOf(written, words) };
  });
  const says = ({ written, bare, lower, readings }, wanted, isName) => {
    if (isName) return [bare, written].includes(wanted);
    if (wanted === "one's") return OWNERS.has(lower);
    return PRONOUNS.has(wanted) ? lower === wanted : readings.has(wanted);
  };
  const startsNoun = (i) => i < tokens.length && !gapBefore(text, tokens, i).trim() && (OPENERS.has(tokens[i].lower) || /^\p{Lu}/u.test(tokens[i].form));
  /** Kalıbın buradan başlayıp kapladığı kelime sayısı; burada değilse 0. */
  const spanOf = ({ wanted, gaps, isName }, i) => {
    const goesOn = (j, at) => at < tokens.length && gapBefore(text, tokens, at) === gaps[j] && says(tokens[at], wanted[j], isName);
    if (!says(tokens[i], wanted[0], isName)) return 0;
    if (wanted.every((_, j) => j === 0 || goesOn(j, i + j))) return wanted.length;
    const [, end] = wanted;
    const splits = wanted.length === 2 && (PARTICLES.has(end) || (PREPOSITIONS.has(end) && !startsNoun(i + 3)));
    return splits && OBJECTS.has(tokens[i + 1]?.lower) && gapBefore(text, tokens, i + 1) === ' ' && goesOn(1, i + 2) ? 3 : 0;
  };

  const parts = [];
  let end = 0;
  const upTo = (at) => { if (at > end) parts.push({ text: text.slice(end, at), at: end, word: false }); };
  for (let i = 0; i < tokens.length; i++) {
    const { form, at } = tokens[i];
    const phrase = phrases.find((x) => spanOf(x, i));
    if (phrase) i += spanOf(phrase, i) - 1;
    if (phrase ? phrase.isName : lookUp(form, words)[0]?.tr === null) continue;
    upTo(at);
    end = tokens[i].end;
    parts.push({ text: text.slice(at, end), at, word: true, ...(phrase && { key: phrase.key }) });
  }
  upTo(text.length);
  return parts;
}

const TITLES = /(?:^|\P{L})(?:Mr|Mrs|Ms|Dr|St|vs)$/u;

/** Paragrafın bu yerindeki cümle; konuşanın adı atılır. @param {string} text @param {number} at @returns {string} */
export function sentenceAt(text, at) {
  const speaker = /^\p{Lu}\p{L}*: /u.exec(text)?.[0].length ?? 0;
  const ends = [...text.matchAll(/[.!?]+["”’)]*(?=\s+(?!\p{Ll}))/gu)].filter(({ index }) => !TITLES.test(text.slice(0, index))).map(({ 0: mark, index }) => index + mark.length);
  const start = ends.filter((end) => end <= at).at(-1) ?? speaker;
  return text.slice(start, ends.find((end) => end > at)).trim();
}
