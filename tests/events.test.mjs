import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ev } from './_helpers.mjs';
import { mergeEvents, settingsFrom } from '../js/core/events.js';

test('merge does not depend on order, drops duplicates, last setting wins', () => {
  const a = [ev('setting', { key: 'newPerDay', value: 15 }, '2027-01-04', '10:00')];
  const b = [ev('setting', { key: 'newPerDay', value: 8 }, '2027-01-04', '11:00', 'tel')];
  assert.deepEqual(mergeEvents(a, b), mergeEvents(b, a));
  assert.equal(mergeEvents(a, [...a, ...b]).length, 2);
  assert.equal(settingsFrom(mergeEvents(a, b)).newPerDay, 8);
});

test('settings start from the defaults', () => {
  const s = settingsFrom([ev('setting', { key: 'voice', value: 'en-GB' }, '2027-01-04')]);
  assert.deepEqual([s.newPerDay, s.sayPerDay, s.voice, s.rate, s.interests, s.csShare], [10, 5, 'en-GB', 0.95, [], 20]);
});

test('two events in the same millisecond keep one order on every device', () => {
  const x = { ...ev('card', { w: 'a', ok: true }, '2027-01-04'), id: 'pc1-900', ts: 5 };
  const y = { ...ev('card', { w: 'a', ok: false }, '2027-01-04'), id: 'tel-7', ts: 5 };
  assert.deepEqual(mergeEvents([y], [x]).map((e) => e.id), ['pc1-900', 'tel-7']);
});
