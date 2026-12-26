// Dinleme: sırada hangi parçalar var, hangi sesler önceden inmeli, yazılan cümlenin hangi kelimeleri doğru.
import { isBrief, mixTopics } from './balance.js';
import { nearestFirst } from './level.js';
import { TASKS } from './schedule.js';

/**
 * @typedef {{id: string, kind: 'long'|'short'|'notes', level: string, topic: 'cs'|'general', title: string}} Piece
 * @typedef {{index: Piece[], events: import('./events.js').Ev[], day: string, minutes: number, csShare: number, level: string, ready?: Set<string>|null}} Choice
 *   `level`: dinleme seviyesi; `ready`: internet yokken bu cihazda duran parçalar
 */

const { exam: EXAM } = TASKS.find((t) => t.id === 'iys');
const TURNS = ['long', 'short', 'notes']; // sınava kadarki sıra
const MINUTES = { short: 10, long: 20, notes: 25 };
const SITTINGS_AHEAD = 6;

/** Parçanın sesleri: bütünü ve yazılacak iki cümle. @param {string} id */
export const soundsOf = (id) => ['', '-1', '-2'].map((part) => `content/audio/listen/${id}${part}.mp3`);

/** Dinlenmiş parçalar, eskiden yeniye; yeniden dinlenen bir kez daha geçer. @param {Piece[]} index @param {import('./events.js').Ev[]} events @returns {Piece[]} */
export const heardPieces = (index, events) => events.filter((e) => e.type === 'listen').flatMap((e) => index.find(({ id }) => id === e.data.id) ?? []);

/** Bir oturumun parçaları. Sınava kadar türler sırayla gelir, sonra listenin sırası izlenir; bir türün seviyeye en yakını öndedir. Hepsi dinlendiyse en eskisi döner. @param {Choice} choice @returns {string[]} */
export function nextPieces({ index, events, day, minutes, csShare, level, ready = null }) {
  const heard = heardPieces(index, events);
  const lastTime = (piece) => heard.lastIndexOf(piece);
  const here = index.filter(({ id }) => !ready || ready.has(id));
  const short = here.filter(({ kind }) => kind === 'short');
  const pool = isBrief(minutes) && short.length ? short : here;
  const fresh = pool.filter((piece) => lastTime(piece) < 0);

  const place = TURNS.indexOf(heard.at(-1)?.kind) + 1;
  const kinds = day < EXAM ? [...TURNS.slice(place), ...TURNS.slice(0, place)] : [...new Set(fresh.map(({ kind }) => kind))];
  const list = fresh.length
    ? kinds.flatMap((kind) => mixTopics(nearestFirst(fresh.filter((piece) => piece.kind === kind), level), heard, csShare))
    : [...pool].sort((a, b) => lastTime(a) - lastTime(b));

  let left = minutes;
  return list.filter(({ kind }, i) => {
    if (i > 0 && MINUTES[kind] > left) return false;
    left -= MINUTES[kind];
    return true;
  }).map(({ id }) => id);
}

/** Sıradaki oturumların parçaları; sesleri internet varken iner. @param {Choice} choice @returns {string[][]} */
export function piecesAhead({ events, ...choice }) {
  const sittings = [];
  let then = events;
  while (sittings.length < SITTINGS_AHEAD) {
    const ids = nextPieces({ ...choice, events: then });
    if (!ids.length) break;
    sittings.push(ids);
    then = [...then, ...ids.map((id) => ({ type: 'listen', data: { id } }))];
  }
  return sittings;
}

const NUMBERS = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
/** Kesmesi unutulunca başka bir kelimeye dönüşmeyen kısaltmalar. */
const BARE = "i'm i've you're you've they're they've we've he's she's that's what's there's where's don't doesn't didn't isn't aren't wasn't weren't hasn't haven't hadn't wouldn't couldn't shouldn't mustn't can't won't";
/** Kelime → aynı sayılan yazılışı. */
const SPELLED = new Map([...NUMBERS.map((word, n) => [String(n), word]), ...BARE.split(' ').map((word) => [word.replace("'", ''), word])]);
const IRREGULAR = new Map([["can't", 'can not'], ['cannot', 'can not'], ["won't", 'will not']]);
const ENDINGS = [["n't", 'not'], ["'m", 'am'], ["'re", 'are'], ["'ve", 'have'], ["'ll", 'will'], ["'s", "'s"], ["'d", "'d"]];
/** İki açılımı olan ekler; hangisi yazıldıysa o sayılır. */
const MEANS = new Map([["'s", ['is', 'has', 'us']], ["'d", ['would', 'had']]]);

const wordsOf = (text) => text.replaceAll('’', "'").split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word));

/** Kelimenin karşılaştırılan parçaları: "Don't" → do, not. @param {string} word @returns {string[]} */
function partsOf(word) {
  const plain = word.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  return plain.split(/[-–—]/).flatMap((part) => {
    const full = SPELLED.get(part) ?? part;
    if (IRREGULAR.has(full)) return IRREGULAR.get(full).split(' ');
    const [end, means] = ENDINGS.find(([ending]) => full.endsWith(ending)) ?? [];
    return end ? [full.slice(0, -end.length), means] : [full.replaceAll("'", '')];
  });
}

const same = (a, b) => a === b || Boolean(MEANS.get(a)?.includes(b) || MEANS.get(b)?.includes(a));

/**
 * İki diziyi en az düzeltmeyle yan yana koyar.
 * @param {string[]} target @param {string[]} typed
 * @returns {{at: number, ok: boolean, typed?: string, extra?: boolean}[]} `at` hedefteki yer; hedefte olmayan söz `extra`dır, ardından gelenin yerini taşır
 */
function align(target, typed) {
  const cost = [...target, null].map((_, i) => [...typed, null].map((__, j) => i + j));
  for (let i = 1; i <= target.length; i++) {
    for (let j = 1; j <= typed.length; j++) {
      cost[i][j] = Math.min(cost[i - 1][j - 1] + Number(!same(target[i - 1], typed[j - 1])), cost[i - 1][j] + 1, cost[i][j - 1] + 1);
    }
  }
  const pairs = [];
  let [i, j] = [target.length, typed.length];
  while (i > 0 || j > 0) {
    const ok = i > 0 && j > 0 && same(target[i - 1], typed[j - 1]);
    if (i > 0 && j > 0 && cost[i][j] === cost[i - 1][j - 1] + Number(!ok)) pairs.unshift({ at: --i, typed: typed[--j], ok });
    else if (j > 0 && cost[i][j] === cost[i][j - 1] + 1) pairs.unshift({ at: i, typed: typed[--j], ok: false, extra: true });
    else pairs.unshift({ at: --i, ok: false });
  }
  return pairs;
}

/**
 * Yazılan cümleyi doğrusuyla kelime kelime karşılaştırır. Büyük harf, noktalama, kısaltma ve 20'ye kadar rakam fark sayılmaz.
 * @param {string} target @param {string} typed
 * @returns {{words: {w: string, ok: boolean, typed?: string}[], right: number, total: number}}
 *   `typed` yanlış kelimenin yerine ya da doğru kelimenin önüne fazladan yazılan; sonda kalan fazlalık `w`si boş satırdır
 */
export function compareWords(target, typed) {
  const expected = wordsOf(target);
  const owners = expected.flatMap((w, i) => partsOf(w).map(() => i));
  const pairs = align(expected.flatMap(partsOf), wordsOf(typed).flatMap(partsOf));
  const words = [...expected, ''].map((w, i) => {
    const own = pairs.filter(({ at }) => (owners[at] ?? expected.length) === i);
    const ok = own.every((pair) => pair.ok || pair.extra);
    const instead = own.filter((pair) => pair.typed && !(ok && pair.ok)).map((pair) => pair.typed).join(' ').replaceAll(" '", "'");
    return { w, ok, ...(instead && { typed: instead }) };
  }).filter((x) => x.w || x.typed);
  return { words, right: words.filter((x) => x.w && x.ok).length, total: expected.length };
}
