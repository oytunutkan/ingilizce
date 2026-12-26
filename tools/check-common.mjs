// İçerik denetiminin ortak parçaları: sayımlar, boşluklar ve seçenekli sorular.

export const TR_MAX = 40; // karttaki ve sözlükteki Türkçe
export const WHY_MAX = 400;
const PLACE_SHARE = [0.15, 0.35];
const LENGTH_SLACK = 0.1; // doğru şık, rastgele beklenenden en çok bu kadar daha sık en uzun olabilir

export const untidy = (text) => /^\s|\s$|\s{2}/.test(text);
export const outside = (n, [min, max]) => !(n >= min && n <= max);

/** Sözlükteki açıklama. @param {string} key @param {string|null} tr @returns {string[]} */
export function checkMeaning(key, tr) {
  if (!tr?.trim()) return [`"${key}" açıklaması boş`];
  return [tr.length > TR_MAX && `"${key}" açıklaması ${tr.length} karakter`, untidy(tr) && `"${key}" açıklamasında fazla boşluk`].filter(Boolean);
}

export const tally = (list) => list.reduce((counts, x) => counts.set(x, (counts.get(x) ?? 0) + 1), new Map());
/** Sayısı tutmayan kümeler. @param {any[]} list @param {[string, (x: any) => boolean, number][]} shares ad, koşul, olması gereken */
export const miscounted = (list, shares) => shares.map(([name, fits, wanted]) => [name, list.filter(fits).length, wanted])
  .filter(([, count, wanted]) => count !== wanted).map(([name, count, wanted]) => `${name}: ${count}, ${wanted} olmalı`);
export const repeated = (ids) => [...tally(ids)].filter(([, n]) => n > 1).map(([id, n]) => `${id}: ${n} kez`);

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
