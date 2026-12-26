import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mixTopics, weekAmounts } from '../js/core/balance.js';

const BASE = { listen: 20, chat: 30, talk: 25, oral: 25, write: 30, retell: 25, read: 30, iys: 30, yokdil: 30 };
/** Seviyeler konuşma, dinleme, yazma, okuma, kelime sırasıyla. */
const levels = (...list) => Object.fromEntries(['speaking', 'listening', 'writing', 'reading', 'vocab'].map((part, i) => [part, { level: list[i] }]));
const plan = (list, hours) => weekAmounts({ levels: levels(...list), hours });

test('the weakest skill gets half an hour from the strongest ones', () => {
  assert.deepEqual(weekAmounts({ levels: {} }), { newPerDay: 10, sayPerDay: 5, minutes: BASE, moved: null });
  assert.deepEqual(plan(['B1', 'B1', 'B1+', 'B2', 'B2']), { newPerDay: 7, sayPerDay: 8, minutes: { ...BASE, chat: 45, read: 15 }, moved: { to: 'speaking', from: ['vocab', 'reading'], minutes: 30 } });
  assert.deepEqual(plan(['B2', 'B1', 'B1+', 'B1+', 'B1']), { newPerDay: 10, sayPerDay: 5, minutes: { ...BASE, listen: 30, read: 15, write: 15 }, moved: { to: 'listening', from: ['reading', 'writing'], minutes: 30 } });
  assert.equal(plan(['B1', 'B1', 'B1', 'B1', 'B1']).moved, null);
});

test('the strongest gives first, but nothing is taken from speaking and listening', () => {
  assert.deepEqual(plan(['B1', 'B1', 'C1', 'B2', 'B1+']).moved.from, ['writing', 'reading']);
  assert.deepEqual(plan(['A2', 'C1', 'B1', 'B1', 'B1']).moved.from, ['vocab', 'reading']);
  assert.equal(plan(['C1', 'B1', 'B1', 'B1', 'B1']).moved, null);
});

test('writing, reading and words can be the weakest too', () => {
  const amounts = (...list) => { const { newPerDay, sayPerDay, minutes } = plan(list); return [newPerDay, sayPerDay, minutes.write, minutes.read, minutes.chat]; };
  assert.deepEqual(amounts('B1', 'B1', 'A2', 'B1', 'B1'), [7, 5, 60, 15, 30]);
  assert.deepEqual(amounts('B1', 'B1', 'B1', 'A2', 'B1'), [7, 5, 15, 60, 30]);
  assert.deepEqual(amounts('B1', 'B1', 'B1', 'B1', 'A2'), [16, 5, 15, 15, 30]);
});

test('a skill as weak as the weakest keeps its time, then less is moved', () => {
  assert.deepEqual(plan(['B1', 'B1', 'B1', 'B1', 'B2']), { newPerDay: 7, sayPerDay: 5, minutes: { ...BASE, chat: 45 }, moved: { to: 'speaking', from: ['vocab'], minutes: 15 } });
});

test('nothing is moved before every skill is measured', () => {
  const { vocab, ...four } = levels('A2', 'B1', 'B1', 'B2', 'C1');
  assert.equal(weekAmounts({ levels: four }).moved, null);
});

test('three hours a week halves everything down to the short versions', () => {
  assert.deepEqual(weekAmounts({ levels: {}, hours: 3 }), { newPerDay: 5, sayPerDay: 3, minutes: { listen: 10, chat: 15, talk: 15, oral: 15, write: 15, retell: 15, read: 15, iys: 15, yokdil: 15 }, moved: null });
  assert.deepEqual(weekAmounts({ levels: {}, hours: 5 }), { newPerDay: 8, sayPerDay: 4, minutes: { listen: 15, chat: 25, talk: 20, oral: 20, write: 25, retell: 20, read: 25, iys: 25, yokdil: 25 }, moved: null });
});

test('in a shorter week less is moved, and only what was really taken is named', () => {
  const { newPerDay, sayPerDay, minutes, moved } = plan(['B1', 'B1', 'B1+', 'B2', 'B2'], 3);
  assert.deepEqual([newPerDay, sayPerDay, minutes.chat, minutes.read], [4, 4, 25, 15]);
  assert.deepEqual(moved, { to: 'speaking', from: ['vocab'], minutes: 15 }, 'okuma üç saatlik haftada zaten en azındadır');
});

/** 'c' bilgisayar mühendisliği, 'g' genel; sonuç, öğelerin eski yerleridir. */
const topics = (text) => [...text].map((letter, i) => ({ id: i, topic: letter === 'c' ? 'cs' : 'general' }));
const mixed = (list, done, csShare) => mixTopics(topics(list), topics(done), csShare).map((x) => x.id).join('');

test('a computer engineering topic comes first while its share is not full, afterwards last', () => {
  assert.equal(mixed('gcgcg', '', 20), '10243');
  assert.equal(mixed('gcgcg', 'c', 20), '02413');
  assert.equal(mixed('gcgcg', 'cgggg', 20), '02413', 'beşte biri tam payıdır');
  assert.equal(mixed('gcgcg', 'cggggg', 20), '10243');
  assert.equal(mixed('gcgcg', 'gggggg', 0), '02413');
  assert.equal(mixed('gg', 'gggg', 50), '01');
});
