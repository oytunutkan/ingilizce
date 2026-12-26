// Metinlerin sözlüğünün kuralları: dokunulan her kelimenin Türkçesi vardır (tools/check-texts.mjs, tools/check-content.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkCommon, checkShared } from '../tools/check-content.mjs';
import { checkGloss, unknownWords } from '../tools/check-texts.mjs';

/** Sözlük: ortak açıklamalar, listelerdeki kelimeler ve kuralla bulunamayan biçimler. */
const dictionary = (gloss, listed, irregular = {}) => ({ gloss, has: (w) => listed.split(' ').includes(w), irregular });

test('every word outside the lists needs its Turkish meaning', () => {
  const found = (text, gloss = {}) => unknownWords(text, dictionary(gloss, 'the keeper leave early', { left: 'leave' }));
  assert.deepEqual(found('The lighthouse keeper left Tokyo early.', { Tokyo: null }), ['lighthouse']);
  assert.deepEqual(found('Lighthouses left. The lighthouse, the lighthouse!'), ['Lighthouses', 'lighthouse'], 'bir kez sayılır');
  assert.deepEqual(found('Lighthouses left.', { lighthouse: 'deniz feneri' }), [], 'yalın hâli açıklanır');
  assert.deepEqual(found('The rose left Rose.', { Rose: null }), ['rose'], 'özel ad, aynı yazılan kelimeyi açıklamaz');
  assert.deepEqual(found('The café left the keeper’s keeper at 9:30.'), ['café', 'at']);
});

test('a phrase is explained as a whole', () => {
  const found = (text) => unknownWords(text, dictionary({ 'rule of thumb': 'pratik kural', 'by-product': 'yan ürün' }, 'it is a rule of the'));
  assert.deepEqual(found('It is a rule of thumb, a by-product.'), []);
  assert.deepEqual(found('It is a rule of thumb. The thumb.'), ['thumb']);
  assert.deepEqual(unknownWords('Rules of thumb.', dictionary({ 'rule of thumb': 'pratik kural' }, 'rule')), [], 'çekimli kalıp da bilinir');
});

test('a text explains only its own words, and nothing that is explained for all', () => {
  const words = dictionary({ lamp: 'lamba', 'give up': 'vazgeçmek' }, 'give her on', { gave: 'give' });
  const found = (own) => checkGloss('Emma gave up her lamps on Mill Street.', own, words);
  assert.deepEqual(found({ Emma: null, 'Mill Street': null, lamp: 'sokak lambası', give: 'vermek' }), ['metinde geçmiyor: give'], 'kalıbın içindeki kelime ayrıca sorulmaz');
  assert.deepEqual(found({ 'give up': 'bırakmak', Rose: null, 'Mill Road': null, lamps: 'sokak lambaları' }), ['metinde geçmiyor: Rose', 'metinde geçmiyor: Mill Road']);
  assert.deepEqual(found({ lamp: 'lamba' }), ['ortak sözlükte aynısı var: lamp']);
  assert.deepEqual(found({ lamp: ' ', 'give up': 'k'.repeat(41) }), ['"lamp" açıklaması boş', '"give up" açıklaması 41 karakter']);
  assert.deepEqual(found({ lamp: 'sokak  lambası', 'give up': '' }), ['"lamp" açıklamasında fazla boşluk', '"give up" açıklaması boş']);
});

test('the shared dictionary never hides the meaning of a listed word', () => {
  const found = (gloss) => checkShared(gloss, dictionary({}, 'find found good leave left', { found: ['find', 'found'], better: 'good', left: ['leave', 'left'] }));
  assert.deepEqual(found({ lamp: 'lamba', 'give up': 'vazgeçmek', better: 'daha iyi', Monday: 'pazartesi' }), []);
  assert.deepEqual(found({ good: 'iyi', found: 'buldu' }), ['"good" listelerde de var', '"found" listelerde de var']);
  assert.deepEqual(checkShared({ wound: 'yara' }, dictionary({}, '', { wound: ['wind', 'wound'] })), ['"wound" iki maddenin biçimi']);
  assert.deepEqual(found({ London: null, lamp: '', tap: 'k'.repeat(41), pan: ' tava' }), ['"London" açıklaması boş', '"lamp" açıklaması boş', '"tap" açıklaması 41 karakter', '"pan" açıklamasında fazla boşluk']);
});

test('the most common words all have a meaning', () => {
  assert.deepEqual(checkCommon({ the: 'o, bu', of: '-in, -den' }, ['the', 'of']), []);
  assert.deepEqual(checkCommon({ the: '', in: 'içinde' }, ['the', 'of']), ['of: eksik', 'in: bu dosyanın kelimesi değil', '"the" açıklaması boş']);
  assert.deepEqual(checkCommon({ constructor: 'x' }, ['constructor', 'toString']), ['toString: eksik']);
});
