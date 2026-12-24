// Sınav denemelerinin sırası ve puanı.

/**
 * @typedef {'kelime'|'dilbilgisi'|'cloze'|'tamamlama'|'ceviri'|'paragraf'|'butunluk'|'okuma'} QuestionType
 * @typedef {{type: QuestionType, passage?: string, stem: string, options: string[], answer: number, why: string}} Question
 */

/** İlk kullanılmamış takım; hepsi çözüldüyse üstünden en çok zaman geçen. @template Id @param {import('./events.js').Ev[]} events sıralı olaylar @param {'iys'|'yokdil'} exam @param {Id[]} sets @returns {Id} */
export function nextSet(events, exam, sets) {
  const last = new Map();
  for (const { type, ts, data } of events) if (type === 'practice' && data.exam === exam) last.set(data.set, ts);
  return sets.find((id) => !last.has(id)) ?? [...sets].sort((a, b) => last.get(a) - last.get(b))[0];
}

/** Yalnızca cevaplanan sorular sayılır; `wrong` yanlışların sıra numarasıdır. @param {{items: Pick<Question, 'answer'>[]}} set @param {(number|null)[]} answers @returns {{right: number, total: number, wrong: number[]}} */
export function scoreSet({ items }, answers) {
  const wrong = answers.flatMap((given, i) => (given === items[i].answer ? [] : [i]));
  return { right: answers.length - wrong.length, total: answers.length, wrong };
}
