import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from './_helpers.mjs';
import { LEVELS, MINUTES, PARTS, scoreVocab, cardStart, nextStep, placeTestlets, mergeLevels, levelsFrom, levelOf, weakest, retestDue, openTest, nextTestDay, startFrom, pickText, firstLevel, seenTexts, resultsFor, nearestFirst } from '../js/core/level.js';

const BANDS = ['N1', 'N2', 'N3', 'A'];
const answers = (band, counts) => Object.entries(counts).flatMap(([result, n]) => Array(n).fill({ band, result }));
const all = (result) => BANDS.flatMap((b) => answers(b, { [result]: 12 }));
/** Bant başına [doğru, yanlış]; 12'nin kalanı "bilmiyorum". */
const mix = (perBand) => BANDS.flatMap((b) => { const [right, wrong] = perBand[b]; return answers(b, { right, wrong, unknown: 12 - right - wrong }); });

test('vocabulary score corrects for guessing and sets where cards begin', () => {
  assert.deepEqual(scoreVocab(all('right')), { bands: { N1: 1, N2: 1, N3: 1, A: 1 }, estimate: 3766, level: 'C1' });
  const s = scoreVocab(mix({ N1: [12, 0], N2: [11, 1], N3: [6, 2], A: [4, 3] }));
  assert.deepEqual([s.bands.N2.toFixed(3), s.estimate, s.level], ['0.889', 2488, 'B1+']);
  assert.deepEqual(cardStart(s.bands), { start: 'N3', mixNawl: true });
  assert.deepEqual(cardStart({ N1: 1, N2: 0.7, N3: 0.3, A: 0.1 }), { start: 'N2', mixNawl: false });
});

test('guessing everything wrong gives zero, never less', () => {
  assert.deepEqual(scoreVocab(all('wrong')), { bands: { N1: 0, N2: 0, N3: 0, A: 0 }, estimate: 0, level: 'A2' });
});

test('a word nobody claims to know costs nothing extra', () => {
  const { bands } = scoreVocab(mix({ N1: [6, 0], N2: [6, 3], N3: [0, 0], A: [0, 0] }));
  assert.deepEqual([bands.N1, bands.N2.toFixed(3)], [0.5, '0.417']);
});

test('every level begins at its own estimate', () => {
  // Yalnızca N1 ve N2 ile kurulan puanlar: tahmin = 1000·N1 + 1000·N2 + …
  const level = (estimate) => scoreVocab(BANDS.flatMap((band) => {
    const size = { N1: 1000, N2: 1000, N3: 809, A: 957 }[band];
    const known = Math.max(0, Math.min(size, estimate - { N1: 0, N2: 1000, N3: 2000, A: 2809 }[band]));
    return answers(band, { right: known, unknown: size - known });
  })).level;
  const seen = [1199, 1200, 1699, 1700, 2199, 2200, 2599, 2600, 2999, 3000, 3399, 3400].map(level);
  assert.deepEqual(seen, ['A2', 'A2+', 'A2+', 'B1', 'B1', 'B1+', 'B1+', 'B2', 'B2', 'B2+', 'B2+', 'C1']);
});

test('cards begin in the first band below 85 percent, the academic list comes last', () => {
  assert.equal(cardStart({ N1: 0.84, N2: 0.9, N3: 0.9, A: 0.9 }).start, 'N1');
  assert.equal(cardStart({ N1: 0.85, N2: 0.84, N3: 0.9, A: 0.9 }).start, 'N2');
  assert.equal(cardStart({ N1: 1, N2: 1, N3: 0.85, A: 0.2 }).start, 'A');
  assert.equal(cardStart({ N1: 1, N2: 1, N3: 1, A: 1 }).start, 'A');
  assert.equal(cardStart({ N1: 0.95, N2: 0.85, N3: 0.2, A: 0 }).mixNawl, true);
  assert.equal(cardStart({ N1: 0.94, N2: 0.85, N3: 0.2, A: 0 }).mixNawl, false);
});

test('five-question texts move up at 4, down at 2, and the last two decide', () => {
  assert.deepEqual([nextStep('B1', 4), nextStep('B1', 3), nextStep('B1', 2), nextStep('A2', 0), nextStep('C1', 5)], ['B2', 'B1', 'A2', 'A2', 'C1']);
  assert.equal(placeTestlets([{ level: 'B1', right: 4 }, { level: 'B2', right: 3 }, { level: 'B2', right: 2 }]), 'B1+');
  assert.equal(placeTestlets([{ level: 'B1', right: 5 }, { level: 'B2', right: 5 }, { level: 'C1', right: 4 }]), 'C1');
  assert.equal(placeTestlets([{ level: 'A2', right: 0 }, { level: 'A2', right: 1 }]), 'A2');
  assert.equal(placeTestlets([{ level: 'B1', right: 4 }, { level: 'B2', right: 3 }]), 'B1+', 'kısa sınavda iki metin vardır');
});

test('two AI scores: the lower one, a third when they are more than one step apart', () => {
  assert.deepEqual(mergeLevels(['B1+']), { level: null, needThird: false });
  assert.deepEqual(mergeLevels(['B1+', 'B1']), { level: 'B1', needThird: false });
  assert.deepEqual(mergeLevels(['B2', 'B2']), { level: 'B2', needThird: false });
  assert.deepEqual(mergeLevels(['A2+', 'B1+']), { level: null, needThird: true });
  assert.deepEqual(mergeLevels(['A2+', 'B1+', 'B1']), { level: 'B1', needThird: false });
});

const scored = (part, level, day, set = 'full') => ev('level', { set, part, level, detail: {} }, day);
const FULL = [scored('vocab', 'B1+', '2027-01-05'), scored('reading', 'B2', '2027-01-06'), scored('listening', 'B1', '2027-01-06'), scored('writing', 'B1+', '2027-01-08'), scored('speaking', 'B1', '2027-01-09')];

test('the newest result of each skill counts, by hand or by test', () => {
  const levels = levelsFrom([...FULL, ev('level_manual', { part: 'reading', level: 'C1' }, '2027-01-20')]);
  assert.deepEqual(levels.speaking, { level: 'B1', day: '2027-01-09', manual: false });
  assert.deepEqual(levels.reading, { level: 'C1', day: '2027-01-20', manual: true });
  assert.deepEqual(levelsFrom([]), {});
  assert.deepEqual([levelOf(FULL, 'writing'), levelOf([], 'writing')], ['B1+', 'B1'], 'ölçülmemiş beceri B1 sayılır');
});

test('what is nearest to the level comes first, the harder one when two are equally near', () => {
  const list = ['B1', 'B1+', 'B2', 'B2+', 'B1'].map((level, id) => ({ id, level }));
  const order = (level) => nearestFirst(list, level).map(({ id }) => id).join(' ');
  assert.equal(order('B1'), '0 4 1 2 3');
  assert.equal(order('B1+'), '1 2 0 4 3');
  assert.equal(order('B2'), '2 3 1 0 4');
  assert.equal(order('A2'), '0 4 1 2 3');
  assert.equal(order('C1'), '3 2 1 0 4');
  assert.equal(list.map(({ id }) => id).join(' '), '0 1 2 3 4', 'verilen liste değişmez');
});

test('scoring old texts again changes the level, not the day of the test', () => {
  const again = [...FULL, scored('writing', 'B2', '2027-03-01')];
  assert.deepEqual(levelsFrom(again).writing, { level: 'B2', day: '2027-01-08', manual: false });
  assert.equal(retestDue(again, '2027-03-06'), true);
});

test('scoring the texts of an older test again leaves the present level alone', () => {
  const short = scored('writing', 'B2', '2027-03-08', 'short1');
  assert.deepEqual(levelsFrom([...FULL, short, scored('writing', 'B2+', '2027-03-09')]).writing, { level: 'B2', day: '2027-03-08', manual: false });
  assert.deepEqual(levelsFrom([...FULL, short, scored('writing', 'B1+', '2027-03-09', 'short1')]).writing, { level: 'B1+', day: '2027-03-08', manual: false });
  const byHand = ev('level_manual', { part: 'writing', level: 'C1' }, '2027-03-10');
  assert.equal(levelsFrom([...FULL, short, byHand, scored('writing', 'B2+', '2027-03-11')]).writing.level, 'C1');
});

test('the results of a section stand newest first, each with its last score', () => {
  const events = [...FULL, scored('writing', 'B2', '2027-03-08', 'short1'), scored('writing', 'A2+', '2027-03-09')];
  assert.deepEqual(resultsFor(events, 'writing'), [
    { set: 'short1', part: 'writing', level: 'B2', detail: {}, day: '2027-03-08' },
    { set: 'full', part: 'writing', level: 'A2+', detail: {}, day: '2027-01-08' },
  ]);
  assert.deepEqual(resultsFor([], 'writing'), []);
});

test('the weakest skill is the lowest, speaking first when equal', () => {
  assert.equal(weakest(levelsFrom(FULL)), 'speaking');
  assert.equal(weakest(levelsFrom([...FULL, ev('level_manual', { part: 'speaking', level: 'B2' }, '2027-02-01')])), 'listening');
  assert.equal(weakest({}), null);
});

test('a short test is due eight weeks after the last one', () => {
  assert.equal(retestDue([], '2027-03-06'), false);
  assert.equal(retestDue(FULL, '2027-03-05'), false);
  assert.equal(retestDue(FULL, '2027-03-06'), true);
});

test('the open test lists its unfinished parts', () => {
  assert.deepEqual(openTest([], '2027-01-04'), { set: 'full', left: PARTS });
  assert.deepEqual(openTest(FULL.slice(0, 2), '2027-05-01'), { set: 'full', left: ['listening', 'writing', 'speaking'] }, 'yarım kalan sınav beklemez');
  assert.equal(openTest(FULL, '2027-03-05'), null);
  assert.deepEqual(openTest(FULL, '2027-03-06'), { set: 'short1', left: PARTS });
  const short = PARTS.map((part) => scored(part, 'B2', '2027-03-07', 'short1'));
  assert.deepEqual(openTest([...FULL, ...short.slice(0, 4)], '2027-03-07'), { set: 'short1', left: ['speaking'] });
});

test('four tests follow one another, eight weeks apart, and the fourth is the last', () => {
  const events = [...FULL];
  for (const [set, before, day] of [['short1', '2027-03-05', '2027-03-06'], ['short2', '2027-04-30', '2027-05-01'], ['short3', '2027-06-25', '2027-06-26']]) {
    assert.equal(openTest(events, before), null, `${set} erken`);
    assert.equal(nextTestDay(events), day);
    assert.deepEqual(openTest(events, day), { set, left: PARTS });
    events.push(...PARTS.map((part) => scored(part, 'B2', day, set)));
  }
  assert.equal(openTest(events, '2028-12-01'), null, 'hazır takım kalmadı');
  assert.equal(nextTestDay(events), null);
});

test('the short tests are equally long', () => {
  assert.deepEqual(PARTS.map((part) => ['short1', 'short2', 'short3'].map((set) => MINUTES[part][set])), [[5, 5, 5], [10, 10, 10], [10, 10, 10], [10, 10, 10], [15, 15, 15]]);
});

test('the day of the next short test is known once the last one is complete', () => {
  assert.equal(nextTestDay([]), null);
  assert.equal(nextTestDay(FULL.slice(0, 4)), null, 'yarım sınav bitmeden sıradaki belli olmaz');
  assert.equal(nextTestDay([...FULL, scored('writing', 'B2', '2027-02-01')]), '2027-03-06', 'yeniden puanlama günü değiştirmez');
});

const TEXTS = [['a1', 'A2'], ['a2', 'A2'], ['b1', 'B1'], ['b2', 'B1'], ['c1', 'B2'], ['d1', 'C1']].map(([id, level]) => ({ id, level }));

test('the next text is an unread one, as close as possible to the wanted level', () => {
  const pick = (level, ...used) => pickText(TEXTS, level, used).id;
  assert.deepEqual([pick('B1'), pick('B1', 'b1')], ['b1', 'b2']);
  assert.equal(pick('B1', 'b1', 'b2'), 'c1', 'önce bir üst düzey');
  assert.equal(pick('B1', 'b1', 'b2', 'c1'), 'a1', 'sonra bir alt düzey');
  assert.equal(pick('A2', 'a1', 'a2', 'b1', 'b2'), 'c1');
  assert.equal(pick('C1', 'd1'), 'c1');
  assert.equal(pick('B1', ...TEXTS.map((x) => x.id)), 'b1', 'hepsi okunduysa o düzeyin ilki yeniden sorulur');
});

test('the full test begins at B1, a short one at the last result', () => {
  const later = [...FULL, scored('listening', 'A2+', '2027-02-01', 'short1')];
  assert.equal(firstLevel(FULL, 'full', 'reading'), 'B1');
  assert.deepEqual(['reading', 'writing', 'listening'].map((part) => firstLevel(later, 'short1', part)), ['B2', 'B1', 'A2']);
  assert.equal(firstLevel([], 'short1', 'reading'), 'B1');
});

test('texts of every earlier test count as read, each skill for itself', () => {
  const read = (set, part, ...ids) => ev('level', { set, part, level: 'B1', detail: { texts: ids.map((id) => ({ id })) } }, '2027-01-05');
  const events = [...FULL.filter((e) => e.data.part === 'vocab'), read('full', 'reading', 'b1', 'c1'), read('full', 'listening', 'k1'), read('short1', 'reading', 'b2')];
  assert.deepEqual(seenTexts(events, 'reading'), ['b1', 'c1', 'b2']);
  assert.deepEqual(seenTexts([], 'reading'), []);
});

test('cards begin where the last full vocabulary test put them', () => {
  const vocab = (set, start, mixNawl, day) => ev('level', { set, part: 'vocab', level: 'B1', detail: { bands: {}, estimate: 2400, start, mixNawl } }, day);
  assert.deepEqual(startFrom([vocab('full', 'N3', true, '2027-01-01'), vocab('short1', 'N2', false, '2027-03-01')]), { start: 'N3', mixNawl: true });
  const reading = ev('level', { set: 'full', part: 'reading', level: 'B1', detail: {} }, '2027-03-02');
  assert.deepEqual(startFrom([vocab('full', 'N3', true, '2027-01-01'), vocab('full', 'N2', false, '2027-03-01'), reading]), { start: 'N2', mixNawl: false }, 'sonuncusu geçerlidir');
  assert.equal(startFrom([]), null);
});

test('a vocabulary level set by hand moves the cards too, until the next full test', () => {
  const tested = (day) => ev('level', { set: 'full', part: 'vocab', level: 'B1', detail: { bands: {}, estimate: 2000, start: 'N2', mixNawl: false } }, day);
  const manual = (part, level) => ev('level_manual', { part, level }, '2027-01-05');
  assert.deepEqual(LEVELS.map((level) => Object.values(startFrom([tested('2027-01-01'), manual('vocab', level)]))),
    [['N1', false], ['N2', false], ['N2', false], ['N3', true], ['N3', true], ['A', true], ['A', true]]);
  assert.equal(startFrom([tested('2027-01-01'), manual('reading', 'C1')]).start, 'N2');
  assert.equal(startFrom([manual('vocab', 'C1'), tested('2027-01-06')]).start, 'N2');
});
