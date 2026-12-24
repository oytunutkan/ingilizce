import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startDrill, answerDrill, refillDrill, dropFromDrill, withGap } from '../js/core/drill.js';

const card = (w, hits) => [w, { w, hits }];
const cards = new Map([card('abandon', 0), card('ability', 3), ...[...'bcde'].map((w) => card(w, 0))]);
const start = (due, fresh = []) => startDrill({ due, fresh, cards });
/** Cevapları sırayla verir; her adımda sorulan kelimeyi ve yazılan olayı toplar. */
function play(drill, answers) {
  const steps = [];
  for (const given of answers) {
    const { w, kind } = drill.line[0];
    const r = answerDrill(drill, given);
    steps.push([kind, w, r.event]);
    drill = r.drill;
  }
  return { drill, steps };
}
const right = (w) => ({ type: 'card', data: { w, ok: true } });
const wrong = (w) => ({ type: 'card', data: { w, ok: false } });
const intro = (w) => ({ type: 'card', data: { w, intro: true } });

test('reviews come first, in the direction each card has reached', () => {
  assert.deepEqual(start(['abandon', 'ability'], ['able']).line, [
    { w: 'abandon', kind: 'ask', dir: 'en-tr', counted: true },
    { w: 'ability', kind: 'ask', dir: 'tr-en', counted: true },
    { w: 'able', kind: 'intro' },
  ]);
});

test('a missed card comes back until it is known, only the first answer is recorded', () => {
  const { drill, steps } = play(start(['abandon', 'ability']), ['wrong', 'right', 'wrong', 'right']);
  assert.deepEqual(steps, [['ask', 'abandon', wrong('abandon')], ['ask', 'ability', right('ability')], ['ask', 'abandon', null], ['ask', 'abandon', null]]);
  assert.deepEqual(drill.line, []);
});

test('a missed card returns after three others, in the same direction', () => {
  const many = ['ability', 'b', 'c', 'd', 'e'];
  const { drill } = play(start(many), ['wrong']);
  assert.deepEqual(drill.line.map((s) => s.w), ['b', 'c', 'd', 'ability', 'e']);
  assert.deepEqual(drill.line[3], { w: 'ability', kind: 'ask', dir: 'tr-en', counted: false });
});

test('a new word is introduced and asked once in the same session', () => {
  const first = start([], ['able', 'about']);
  assert.deepEqual(play(first, ['learn']).drill.line[1], { w: 'able', kind: 'ask', dir: 'en-tr', counted: false }, 'yeni kelime önce İngilizceden sorulur');
  const { drill, steps } = play(first, ['learn', 'learn', 'right', 'right']);
  assert.deepEqual(steps, [['intro', 'able', intro('able')], ['intro', 'about', intro('about')], ['ask', 'able', null], ['ask', 'about', null]]);
  assert.deepEqual(drill.line, []);
});

test('a word that is already known leaves its place to the next new one', () => {
  const { drill, steps } = play(start(['abandon'], ['able']), ['right', 'known']);
  assert.deepEqual(steps[1], ['intro', 'able', { type: 'card_known', data: { w: 'able' } }]);
  assert.deepEqual(refillDrill(drill, ['about', 'above']).line, [{ w: 'about', kind: 'intro' }]);
});

test('refilling never repeats a word of this session', () => {
  const { drill } = play(start([], ['able', 'about', 'above']), ['learn']);
  assert.deepEqual(refillDrill(drill, ['able', 'about', 'above', 'accept']).line.map((s) => s.w), ['about', 'above', 'able', 'accept']);
  const { drill: later } = play(start([], ['able', 'about']), ['learn', 'known', 'right']);
  assert.deepEqual(refillDrill(later, ['able', 'about']).line, []);
  const fresh = ['abandon', 'about', 'above'];
  const once = refillDrill(play(start(['abandon'], ['able']), ['right', 'known']).drill, fresh);
  assert.deepEqual(refillDrill(once, fresh).line.map((s) => s.w), ['about', 'above'], 'tekrar edilen ve biraz önce eklenen kelime yeniden gelmez');
});

test('cards that were answered for the first time are counted', () => {
  const { drill } = play(start(['abandon', 'ability'], ['able', 'about']), ['wrong', 'right', 'learn', 'known', 'wrong']);
  assert.equal(drill.answered, 3, 'iki tekrar ve bir yeni kelime; bilinen kelime ile ikinci sorular sayılmaz');
});

test('a hidden card leaves the session', () => {
  const { drill } = play(start(['abandon', 'ability'], ['able']), ['wrong']);
  assert.deepEqual(dropFromDrill(drill, 'abandon').line.map((s) => s.w), ['ability', 'able']);
});

test('the example keeps a gap with the first letter for the word being asked', () => {
  assert.equal(withGap('They had to abandon the plan.', 'abandon'), 'They had to a… the plan.');
  assert.equal(withGap('Two entities signed it.', 'entity'), 'Two e… signed it.');
  assert.equal(withGap('Give it up now, do not give up.', 'give up'), 'Give it up now, do not g….');
  assert.equal(withGap('She hung the picture on the wall.', 'hang'), null, 'düzensiz biçim bulunamazsa örnek gösterilmez');
  assert.equal(withGap('', 'hang'), null);
  assert.equal(withGap('He speaks English well.', 'English'), 'He speaks E… well.');
});

test('the gap falls on the word itself, not on one that looks like it', () => {
  assert.equal(withGap('The artist loves art.', 'art'), 'The artist loves a….');
  assert.equal(withGap('The abacus was abandoned.', 'abandon'), 'The abacus was a….');
  assert.equal(withGap('The girl goes home.', 'go'), 'The girl g… home.');
  assert.equal(withGap('Her portfolio lists the ports.', 'port'), 'Her portfolio lists the p….');
});
