// İçerik dosyalarını denetler: `npm run check`. Kurallar saf işlevlerdir, dosyalar en altta okunur.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEVELS } from '../js/core/level.js';
import { packsOf } from '../js/core/packs.js';
import { readLists } from './import-lists.mjs';

const CONTENT = new URL('../content/', import.meta.url);
const KINDS = ['n', 'v', 'adj', 'adv', 'prep', 'conj', 'pron', 'det', 'num', 'int', 'pref'];
const TR_MAX = 40;
const NOTE_MAX = 140;
const PLACE_SHARE = [0.15, 0.35];
const LENGTH_SLACK = 0.1; // doğru şık, rastgele beklenenden en çok bu kadar daha sık en uzun olabilir
const WHY_MAX = 400;
const TIP_COUNT = 30;
const QUESTION_KINDS = ['kelime', 'dilbilgisi', 'cloze', 'tamamlama', 'ceviri', 'paragraf', 'butunluk', 'okuma'];
const WITH_GAP = ['kelime', 'dilbilgisi', 'tamamlama', 'paragraf'];
const WITH_TEXT = ['cloze', 'okuma'];
const SENTENCES = ['I', 'II', 'III', 'IV', 'V'];

const untidy = (text) => /^\s|\s$|\s{2}/.test(text);
const tokens = (text) => text.toLowerCase().match(/\p{L}+/gu) ?? [];
const uses = (text, forms) => tokens(text).some((t) => forms.has(t));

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
  if (!uses(ex, mine)) problems.push('örnekte kelime yok');
  if (length < 4 || length > 14) problems.push(`örnek ${length} kelime`);
  if (!/[.?!]["”]?$/.test(ex.trim())) problems.push('örnek noktasız');
  if (col !== null && !uses(col, mine)) problems.push('sık eşte kelime yok');
  return problems.map((p) => `${w}: ${p}`);
}

const tally = (list) => list.reduce((counts, x) => counts.set(x, (counts.get(x) ?? 0) + 1), new Map());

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
  const problems = [...tally(items.map((x) => x.id))].filter(([, n]) => n > 1).map(([id, n]) => `${id}: ${n} kez`);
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
    ...[...tally(items.map((x) => x.w))].filter(([, n]) => n > 1).map(([w, n]) => `${w}: ${n} kez`),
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

  const tips = await read('tips.json');
  add('tips', checkTips(tips));

  if (problems.length) console.error(problems.join('\n'));
  console.log(`${words} kelime, ${say.length} cümle, ${asked.length} kelime sınavı sorusu, ${questions.length} YÖKDİL sorusu, ${sessions.length} İYS oturumu, ${tips.length} ipucu. ${problems.length} sorun`);
  if (problems.length) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await check();
