import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickVoice } from '../js/core/voices.js';

const voice = (name, lang = 'en-US', localService = true) => ({ name, lang, localService });
const name = (voices, accent = 'en-US', online = true) => pickVoice(voices, { accent, online })?.name;

test('on the iPhone a real voice is chosen, not a novelty one', () => {
  const phone = [voice('Albert'), voice('Bad News'), voice('Samantha'), voice('Zarvox'), voice('Daniel', 'en-GB'), voice('Yelda', 'tr-TR')];
  assert.equal(name(phone), 'Samantha');
  assert.equal(name(phone, 'en-GB'), 'Daniel');
});

test('a natural voice comes first, but only while online if it needs the internet', () => {
  const edge = [voice('Microsoft Zira - English (United States)'), voice('Microsoft Aria Online (Natural) - English (United States)', 'en-US', false)];
  assert.equal(name(edge), 'Microsoft Aria Online (Natural) - English (United States)');
  assert.equal(name(edge, 'en-US', false), 'Microsoft Zira - English (United States)');
});

test('in Chrome the online Google voice comes before the old Windows voices', () => {
  const chrome = [voice('Microsoft David - English (United States)'), voice('Microsoft Zira - English (United States)'), voice('Google US English', 'en-US', false), voice('Google UK English Female', 'en-GB', false)];
  assert.equal(name(chrome), 'Google US English');
  assert.equal(name(chrome, 'en-GB'), 'Google UK English Female');
  assert.equal(name(chrome, 'en-US', false), 'Microsoft David - English (United States)');
});

test('a downloaded better voice wins, in any phone language', () => {
  assert.equal(name([voice('Samantha'), voice('Ava (Premium)')]), 'Ava (Premium)');
  assert.equal(name([voice('Samantha'), voice('Samantha (Geliştirilmiş)')]), 'Samantha (Geliştirilmiş)');
});

test('without the wanted accent another English voice speaks, never a Turkish one', () => {
  assert.equal(name([voice('Yelda', 'tr-TR'), voice('Daniel', 'en_GB')]), 'Daniel');
  assert.equal(name([voice('Yelda', 'tr-TR')]), undefined);
  assert.equal(name([]), undefined);
});

test('the wanted accent weighs more than a better voice, then the first of equals speaks', () => {
  assert.equal(name([voice('Ava (Premium)'), voice('Daniel', 'en-GB')], 'en-GB'), 'Daniel');
  assert.equal(name([voice('Google English', 'en_US'), voice('Google Englisch', 'en_GB')], 'en-GB'), 'Google Englisch');
  assert.equal(name([voice('Microsoft David'), voice('Microsoft Mark')]), 'Microsoft David');
});
