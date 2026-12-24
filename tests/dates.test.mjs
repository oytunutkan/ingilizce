import { test } from 'node:test';
import assert from 'node:assert/strict';
import { T } from './_helpers.mjs';
import { dayOf, addDays, diffDays, weekday, at, dayLabel, weekdayLabel, timeLabel, ofDay, rangeLabel, mondayOf } from '../js/core/dates.js';

test('days are local', () => {
  assert.equal(dayOf(T('2027-01-05', '23:30')), '2027-01-05');
  assert.equal(dayOf(T('2027-01-05', '00:10')), '2027-01-05');
  assert.equal(addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(addDays('2027-01-01', -1), '2026-12-31');
  assert.equal(diffDays('2027-01-10', '2027-01-23'), 13);
  assert.equal(weekday('2027-02-28'), 0);
});

test('a week begins on Monday', () => {
  assert.deepEqual(['2027-01-04', '2027-01-06', '2027-01-10', '2027-01-11'].map(mondayOf), ['2027-01-04', '2027-01-04', '2027-01-04', '2027-01-11']);
});

test('a time on a day is the local clock time', () => {
  assert.equal(at('2027-01-05', '21:00'), T('2027-01-05', '21:00'));
});

test('day arithmetic survives a clock change', async () => {
  // Türkiye'de saat değişmiyor, ama kullanıcı yurt dışına çıkabilir: Berlin'de 28 Mart 2027 23 saat sürer.
  const tz = process.env.TZ;
  process.env.TZ = 'Europe/Berlin';
  try {
    assert.equal(addDays('2027-03-27', 1), '2027-03-28');
    assert.equal(addDays('2027-03-28', 1), '2027-03-29');
    assert.equal(diffDays('2027-03-27', '2027-03-29'), 2);
  } finally {
    process.env.TZ = tz;
  }
});

test('days and weekdays are written in Turkish', () => {
  assert.equal(dayLabel('2027-01-20'), '20 Ocak');
  assert.equal(dayLabel('2027-08-05'), '5 Ağustos');
  assert.equal(dayLabel('2026-12-31'), '31 Aralık');
  assert.equal(weekdayLabel('2027-01-10'), 'Pazar');
  assert.equal(weekdayLabel('2027-01-06'), 'Çarşamba');
});

test('a range of days names its month once when it can', () => {
  assert.equal(rangeLabel('2027-01-04', '2027-01-10'), '4–10 Ocak');
  assert.equal(rangeLabel('2026-12-28', '2027-01-03'), '28 Aralık – 3 Ocak');
  assert.equal(rangeLabel('2027-01-05', '2027-01-05'), '5 Ocak');
});

test('a moment is written with its day, today by name', () => {
  assert.equal(timeLabel(T('2027-01-05', '09:07'), T('2027-01-05', '21:00')), 'bugün 09.07');
  assert.equal(timeLabel(T('2027-01-04', '23:59'), T('2027-01-05', '00:01')), '4 Ocak 23.59');
});

test('each day has its own item of a list, the list then starts over', () => {
  const list = ['a', 'b', 'c'];
  const days = ['2027-02-27', '2027-02-28', '2027-03-01', '2027-03-02'].map((day) => ofDay(list, day));
  assert.equal(new Set(days.slice(0, 3)).size, 3);
  assert.equal(days[3], days[0]);
  assert.equal(ofDay(list, '2027-02-27'), days[0]);
});
