// Sınav denemelerinin sırası ve puanı.

/**
 * @typedef {'kelime'|'dilbilgisi'|'cloze'|'tamamlama'|'ceviri'|'paragraf'|'butunluk'|'okuma'} QuestionType
 * @typedef {{type: QuestionType, passage?: string, stem: string, options: string[], answer: number, why: string}} Question
 */

/** İlk kullanılmamış takım; hepsi kullanıldıysa üstünden en çok zaman geçen. @template Id @param {import('./events.js').Ev[]} used takımların kullanıldığı olaylar, sıralı @param {Id[]} sets @returns {Id} */
function leastUsed(used, sets) {
  const last = new Map(used.map(({ ts, data }) => [data.set, ts]));
  return sets.find((id) => !last.has(id)) ?? [...sets].sort((a, b) => last.get(a) - last.get(b))[0];
}

/** @template Id @param {import('./events.js').Ev[]} events sıralı olaylar @param {'iys'|'yokdil'} exam @param {Id[]} sets @returns {Id} */
export const nextSet = (events, exam, sets) => leastUsed(events.filter(({ type, data }) => type === 'practice' && data.exam === exam), sets);

/** Konuşma sorularının takımı. @param {import('./events.js').Ev[]} events sıralı olaylar @param {string[]} sets @returns {string} */
export const nextOral = (events, sets) => leastUsed(events.filter(({ type }) => type === 'oral'), sets);

const GAP = '----';
const ODD = /\((?:I|II|III|IV|V)\)[^(]*/g;

/**
 * Sorunun doğru cevabıyla birlikte okunan hâli. `fill` cevap, `out` anlam bütünlüğünü bozan cümledir.
 * @typedef {string|{fill: string}|{out: string}} Part
 * @param {Question[]} items @param {number} i @returns {Part[]}
 */
export function solvedText(items, i) {
  const { type, stem, options, answer } = items[i];
  const right = options[answer];
  if (type === 'cloze') return clozeSentence(items, i);
  if (type === 'butunluk') return stem.match(ODD).flatMap((s, k) => (k === answer ? [{ out: s.trimEnd() }, s.slice(s.trimEnd().length)] : [s]));
  if (!stem.includes(GAP)) return [`${stem} `, { fill: right }];
  return fillGaps(stem, right);
}

/** İki boşluklu sorunun seçeneği "a / b" biçimindedir. */
function fillGaps(text, answer) {
  const pieces = text.split(GAP);
  const fills = pieces.length > 2 ? answer.split(' / ') : [answer];
  return pieces.flatMap((piece, k) => (k ? [{ fill: fills[k - 1] }, piece] : [piece]));
}

/** Boşluğun geçtiği cümle; içindeki öbür boşluklar da doldurulur. */
function clozeSentence(items, i) {
  const { passage, stem } = items[i];
  const asked = parseInt(stem, 10);
  const answers = new Map(items.filter((q) => q.type === 'cloze' && q.passage === passage).map((q) => [parseInt(q.stem, 10), q.options[q.answer]]));
  const sentences = passage.replace(/([.?!]"?)\s+(?=["A-Z(])/g, '$1\n').split('\n');
  const sentence = sentences.find((s) => s.includes(`(${asked}) ${GAP}`));
  return sentence.split(/\((\d+)\) ----/).map((piece, k) => (k % 2 === 0 ? piece : Number(piece) === asked ? { fill: answers.get(asked) } : answers.get(Number(piece))));
}

/** Yalnızca verilen cevaplar sayılır, boş bırakılan yanlıştır; `wrong` yanlışların takımdaki sırasıdır. @param {{items: Pick<Question, 'answer'>[]}} set @param {(number|null)[]} answers @param {number} [from] ilk cevabın sorusu @returns {{right: number, total: number, wrong: number[]}} */
export function scoreSet({ items }, answers, from = 0) {
  const wrong = answers.flatMap((given, i) => (given === items[from + i].answer ? [] : [from + i]));
  return { right: answers.length - wrong.length, total: answers.length, wrong };
}

/** Bir takımın her sorusunun son sonucu. @param {import('./events.js').Ev[]} events sıralı olaylar @param {'iys'|'yokdil'} exam @param {number} set @returns {('right'|'wrong')[]} */
export function resultsOf(events, exam, set) {
  const results = [];
  for (const { type, data } of events) {
    if (type !== 'practice' || data.exam !== exam || data.set !== set) continue;
    for (let i = data.from; i < data.from + data.total; i++) results[i] = data.wrong.includes(i) ? 'wrong' : 'right';
  }
  return results;
}
