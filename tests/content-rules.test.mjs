import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderFrom, formsFrom } from '../tools/import-lists.mjs';
import { packsOf } from '../js/core/packs.js';
import { checkWord, checkPack, checkSay, checkChoices, checkVocab, checkQuestion, checkSession, checkTips } from '../tools/check-content.mjs';

test('word order follows frequency and spreadsheet damage is repaired', () => {
  const general = 'Lemma,SFI Rank,SFI,Freq\r\nI,2,86,2\r\nthe,1,87,60910\r\nTRUE,3,50,1\r\nborrow,4,50,1\r\nlend,5,49,1\r\n';
  const academic = '\uFEFFWord,Rank,Band,SFI,U\r\nabdominal,2,16,50,12\r\nabsorb,1,10,55,33\r\n';
  assert.deepEqual(orderFrom(general, academic, { band: 2 }), { N1: ['the', 'I'], N2: ['true', 'borrow'], N3: ['lend'], A: ['absorb', 'abdominal'] });
});

test('every spelling of a word is known, homographs share one entry', () => {
  const forms = formsFrom('## açıklama\r\nfind,finds,found,finding\r\ni,me,my\r\n', 'found,founds,founded\r\nfound,x\r\nheadquarter,headquarters\r\n');
  assert.deepEqual([...forms.get('found')], ['found', 'founds', 'founded', 'x']);
  assert.ok(forms.get('I').has('my'));
  assert.ok(forms.get('headquarters').has('headquarters'));
  assert.ok(!forms.has('## açıklama'));
  assert.deepEqual([...formsFrom('find,finds,,\r\n', '').get('find')], ['find', 'finds'], 'boş hücreler biçim değildir');
  assert.ok(formsFrom('leaf,leafs\r\n', '').get('leaf').has('leaves'), 'listenin unuttuğu çoğul');
});

test('words are split into packs of 200, a short tail joins the last pack', () => {
  const list = (n, p) => Array.from({ length: n }, (_, i) => p + i);
  const packs = packsOf({ N1: [], N2: list(400, 'b'), N3: list(409, 'c'), A: list(357, 'd') });
  assert.deepEqual(packs.map((p) => [p.name, p.words.length]), [['n2-1', 200], ['n2-2', 200], ['n3-1', 200], ['n3-2', 209], ['a-1', 200], ['a-2', 157]]);
  assert.equal(packs[1].words[0], 'b200');
  assert.equal(packs[3].words.at(-1), 'c408');
  assert.deepEqual(packsOf({ N1: list(249, 'a'), N2: list(250, 'b'), N3: [], A: [] }).map((p) => p.words.length), [249, 200, 50]);
});

const forms = formsFrom('abandon,abandons,abandoned,abandoning\nstick,sticks,stuck,sticking\n', '');

test('a word row is complete, short enough and shows the word in use', () => {
  assert.deepEqual(checkWord(['abandon', 'v', 'terk etmek, vazgeçmek', 'They had to abandon the plan.', 'abandon a plan'], forms), []);
  assert.deepEqual(checkWord(['abandon', 'v', '', 'They left very early.', null], forms),
    ['abandon: karşılık boş', 'abandon: örnekte kelime yok']);
  assert.deepEqual(checkWord(['stick', 'n, v', 'sopa; yapışmak', 'The label stuck to my hand.', 'stick to a plan'], forms), []);
  assert.deepEqual(checkWord(['stick', 'fiil', 's'.repeat(41), 'Stick', 'keep to a plan'], forms),
    ['stick: tür "fiil"', 'stick: karşılık 41 karakter', 'stick: örnek 1 kelime', 'stick: örnek noktasız', 'stick: sık eşte kelime yok']);
});

test('an example has four to fourteen words, every part of speech is known', () => {
  const row = (ex, pos = 'v') => checkWord(['stick', pos, 'yapışmak', ex, null], forms);
  assert.deepEqual(row('The label won’t stick.'), []);
  assert.deepEqual(row('Labels never stick.'), ['stick: örnek 3 kelime']);
  assert.deepEqual(row(`${'very '.repeat(12)}sticky stick.`), []);
  assert.deepEqual(row(`${'very '.repeat(13)}sticky stick.`), ['stick: örnek 15 kelime']);
  assert.deepEqual(row('The label won’t stick.', 'v, fiil'), ['stick: tür "v, fiil"']);
  assert.deepEqual(checkWord(['I', 'pron', 'ben', 'Can I come with you?', null], formsFrom('i,me,my\n', '')), []);
});

test('a row keeps its five cells and carries no stray spaces', () => {
  assert.deepEqual(checkWord(['abandon', 'v', 'terk etmek', 'They had to abandon it.'], forms), ['abandon: 4 hücre']);
  assert.deepEqual(checkWord(['abandon', 'v', 'terk etmek ', 'They had to  abandon it.', null], forms), ['abandon: fazla boşluk', 'abandon: fazla boşluk']);
});

test('a pack holds each of its words once and nothing else', () => {
  const row = (w) => [w, 'v', 'x', 'y', null];
  assert.deepEqual(checkPack(['a', 'b', 'c'].map(row), ['a', 'b', 'c']), []);
  assert.deepEqual(checkPack(['a', 'c', 'c', 'x'].map(row), ['a', 'b', 'c']), ['b: eksik', 'c: 2 kez', 'x: bu dosyanın kelimesi değil']);
});

const say = (id, more = {}) => ({ id, dir: 'tr-en', q: 'Dün erken yattım.', a: 'I went to bed early yesterday.', alts: [], note: '', level: 'A2', topic: 'general', ...more });
const four = (more = {}) => [say('s1'), say('s2'), say('s3', more), say('s4', { dir: 'en-tr', q: 'It depends.', a: 'Duruma bağlı.' })];

test('within a level, one of every four sentences goes from English to Turkish', () => {
  assert.deepEqual(checkSay(four()), []);
  assert.deepEqual(checkSay(four().flatMap((x) => [x, { ...x, id: `b${x.id}`, level: 'B1' }])), [], 'seviyeler iç içe yazılabilir');
  assert.deepEqual(checkSay([say('s1'), say('s2'), say('s3'), say('s4')]), ['s1-s4: 0 en-tr']);
});

test('a sentence has an id of its own, both sides, a known level and topic, and a short note', () => {
  assert.deepEqual(checkSay(four({ id: 's1' })), ['s1: 2 kez']);
  assert.deepEqual(checkSay(four({ a: ' ', level: 'B3', topic: 'yemek', note: 'n'.repeat(141) })),
    ['s3: cevap boş', 's3: seviye "B3"', 's3: konu "yemek"', 's3: not 141 karakter']);
  assert.deepEqual(checkSay(four({ alts: ['I went to bed early yesterday.'] })), ['s3: aynı söyleyiş iki kez']);
  assert.deepEqual(checkSay(four({ q: '', dir: 'tr-de' })), ['s3: soru boş', 's3: yön "tr-de"']);
  assert.deepEqual(checkSay(four({ alts: ['I went to  bed early.'] })), ['s3: fazla boşluk']);
});

test('choices differ and the right answer has no favourite place', () => {
  const item = (w, answer, options = ['bir', 'iki', 'üç', 'dört']) => ({ w, options, answer });
  const even = [0, 1, 2, 3].map((n) => item(`w${n}`, n));
  assert.deepEqual(checkChoices(even, 4), []);
  assert.deepEqual(checkChoices([...even.slice(0, 3), item('w3', 0)], 4), ['cevap yeri 1: %50', 'cevap yeri 4: %0']);
  assert.deepEqual(checkChoices([...even.slice(0, 3), item('w3', 3, ['bir', 'iki', 'iki', 'dört'])], 4), ['w3: aynı seçenek iki kez']);
  assert.deepEqual(checkChoices([...even.slice(0, 3), item('w3', 4)], 4), ['w3: cevap yok', 'cevap yeri 4: %0']);
  assert.deepEqual(checkChoices([...even.slice(0, 3), item('w3', 3, ['bir', 'iki', 'dört'])], 4), ['w3: 3 seçenek', 'w3: cevap yok', 'cevap yeri 4: %0']);
  assert.deepEqual(checkChoices([...even.slice(0, 3), item('w3', 3, ['bir', 'iki', 'üç', 'dört', 'beş'])], 4), ['w3: 5 seçenek']);
  assert.deepEqual(checkChoices([...even.slice(0, 3), item('w3', 3, ['bir', '', 'üç', 'dört'])], 4), ['w3: boş ya da boşluklu seçenek']);
  assert.deepEqual(checkChoices([...even.slice(0, 3), item('w3', 3, ['bir', 'iki ', 'üç', 'dört'])], 4), ['w3: boş ya da boşluklu seçenek']);
  const spread = (...counts) => checkChoices(counts.flatMap((n, place) => Array.from({ length: n }, (_, i) => item(`p${place}${i}`, place, ['aa', 'bb', 'cc', 'dd']))), 4);
  assert.deepEqual(spread(3, 7, 5, 5), [], '%15 ve %35 sınırın içinde');
  assert.deepEqual(spread(2, 8, 5, 5), ['cevap yeri 1: %10', 'cevap yeri 2: %40']);
});

const five = ['absorb', 'avoid', 'announce', 'arrange', 'approve'];
const question = (more = {}) => ({ type: 'kelime', stem: 'Plants ---- water through their roots.', options: five, answer: 0, why: 'Kökler suyu içine çeker.', ...more });

test('an exam question carries what its type needs', () => {
  assert.deepEqual(checkQuestion(question()), []);
  assert.deepEqual(checkQuestion(question({ type: 'resim', why: ' ' })), ['tür "resim"', 'açıklama boş']);
  assert.deepEqual(checkQuestion(question({ stem: 'Plants absorb  water.', why: 'n'.repeat(401) })), ['açıklama 401 karakter', 'fazla boşluk', 'boşluk çizgisi yok']);
  assert.deepEqual(checkQuestion(question({ type: 'tamamlama', stem: 'Although it rained,' })), ['boşluk çizgisi yok']);
  assert.deepEqual(checkQuestion(question({ passage: 'Plants need water.' })), ['gereksiz metin']);
});

test('text questions point to a place in their text', () => {
  const passage = 'Plants (1) ---- water. They (2) ---- light.';
  assert.deepEqual(checkQuestion(question({ type: 'cloze', stem: '2 numaralı boşluk', passage })), []);
  assert.deepEqual(checkQuestion(question({ type: 'cloze', stem: '3 numaralı boşluk', passage })), ['metinde 3 numaralı boşluk yok']);
  assert.deepEqual(checkQuestion(question({ type: 'okuma', stem: 'What do plants need?' })), ['metin yok']);
});

test('the sentence that breaks a paragraph is one of five numbered ones', () => {
  const stem = '(I) One. (II) Two. (III) Three. (IV) Four. (V) Five.';
  const roman = ['I', 'II', 'III', 'IV', 'V'];
  assert.deepEqual(checkQuestion(question({ type: 'butunluk', stem, options: roman, answer: 2 })), []);
  assert.deepEqual(checkQuestion(question({ type: 'butunluk', stem: stem.replace('(IV) ', ''), options: roman })), ['cümle numaraları eksik']);
  assert.deepEqual(checkQuestion(question({ type: 'butunluk', stem })), ['seçenekler I-V değil']);
});

test('a translation question has its options in the other language', () => {
  const turkish = ['Kökler suyu içer.', 'Bitkiler ışığı sever.', 'Yaprak düşer.', 'Su, köke gider.', 'Ağaç büyür.'];
  assert.deepEqual(checkQuestion(question({ type: 'ceviri', stem: 'Roots absorb water.', options: turkish })), []);
  assert.deepEqual(checkQuestion(question({ type: 'ceviri', stem: 'Kökler suyu içine çeker.', options: five })), []);
  assert.deepEqual(checkQuestion(question({ type: 'ceviri', stem: 'Roots absorb water.', options: [...turkish.slice(1), 'Plants grow.'] })), ['soru ve seçenekler aynı dilde']);
});

test('an official session says what to do, where and for how long', () => {
  const session = { id: 1, title: 'Dinleme 1', minutes: 25, total: 16, link: 'https://epe.metu.edu.tr/', steps: ['Dosyayı açın.'] };
  assert.deepEqual(checkSession(session), []);
  assert.deepEqual(checkSession({ ...session, total: null }), []);
  assert.deepEqual(checkSession({ ...session, minutes: 0, total: 0, link: 'http://ornek.com', steps: [] }), ['süre 0', 'soru sayısı 0', 'link resmî değil', 'adım yok']);
  assert.deepEqual(checkSession({ ...session, link: 'https://epe.metu.edu.tr.ornek.com/', steps: ['Dosyayı  açın.'] }), ['link resmî değil', 'fazla boşluk']);
});

test('the right answer cannot be guessed from its length', () => {
  const item = (n, right) => ({ w: `w${n}`, answer: n % 4, options: [0, 1, 2, 3].map((i) => (i === n % 4 ? right : 'abcd'[i].repeat(5))) });
  const set = (longOnes, rest = 'kısa') => Array.from({ length: 20 }, (_, n) => item(n, n < longOnes ? 'uzun cevap' : rest));
  assert.deepEqual(checkChoices(set(7), 4), []);
  assert.deepEqual(checkChoices(set(8), 4), ['doğru şık %40 soruda en uzun']);
  assert.deepEqual(checkChoices(set(0, 'eşit5'), 4), [], 'öbürleriyle aynı uzunluk ipucu değildir');
});

test('numbered sentences have no length to give the answer away', () => {
  const numbered = Array.from({ length: 4 }, (_, i) => ({ id: `b${i}`, type: 'butunluk', options: ['I', 'II', 'III', 'IV', 'V'], answer: 2 }));
  const written = (n, right) => Array.from({ length: n }, (_, i) => ({ id: `t${i}`, type: 'tamamlama', options: ['aa', 'bb', 'cc', 'dd', 'ee'].map((o, place) => (place === i % 5 ? right : o)), answer: i % 5 }));
  assert.deepEqual(checkChoices([...written(10, 'uzun'), ...written(10, 'xx'), ...numbered], 5), ['doğru şık %50 soruda en uzun'], '"III" hep en uzundur, orana girmez');
});

test('a vocabulary test takes the same number of words from each list', () => {
  const order = { N1: ['see', 'go'], N2: ['borrow'], N3: ['lend'], A: ['absorb'] };
  const item = (w, band, answer) => ({ w, band, answer, options: ['bir', 'iki', 'üç', 'dört'] });
  const good = [item('see', 'N1', 0), item('borrow', 'N2', 1), item('lend', 'N3', 2), item('absorb', 'A', 3)];
  assert.deepEqual(checkVocab(good, 1, order), []);
  assert.deepEqual(checkVocab([...good.slice(0, 3), item('go', 'N1', 3)], 1, order), ['N1: 2 soru', 'A: 0 soru']);
  assert.deepEqual(checkVocab([...good.slice(0, 3), item('go', 'A', 3)], 1, order), ['go: A listesinde yok']);
  assert.deepEqual(checkVocab([...good, item('see', 'N1', 0), item('borrow', 'N2', 1), item('lend', 'N3', 2), item('absorb', 'A', 3)], 2, order), ['see: 2 kez', 'borrow: 2 kez', 'lend: 2 kez', 'absorb: 2 kez']);
});

test('the right meaning does not stand out by listing two meanings', () => {
  const order = { N1: ['leave', 'earn', 'see', 'go'], N2: [], N3: [], A: [] };
  const item = (w, answer, options) => ({ w, band: 'N1', answer, options });
  const plain = [item('see', 0, ['görmek', 'duymak', 'gitmek', 'almak']), item('go', 1, ['vermek', 'gitmek', 'yemek', 'içmek'])];
  const found = (...items) => checkVocab([...items, ...plain], 4, order).filter((p) => p.includes('belli'));
  assert.deepEqual(found(item('leave', 2, ['yaşamak', 'inanmak', 'ayrılmak, bırakmak', 'sevmek']), item('earn', 3, ['öğrenmek', 'uyarmak', 'dönmek', '(para) kazanmak'])),
    ['leave: cevap biçimiyle belli', 'earn: cevap biçimiyle belli']);
  assert.deepEqual(found(item('leave', 2, ['yaşamak', 'inanmak, sanmak', 'ayrılmak, bırakmak', 'sevmek']), item('earn', 3, ['öğrenmek', 'uyarmak', '(geri) dönmek', 'kazanmak'])), []);
});

test('there are thirty different short tips, each with an English start', () => {
  const tips = Array.from({ length: 30 }, (_, i) => ({ tr: `Deneyin ${i}`, en: `Try number ${i}.` }));
  assert.deepEqual(checkTips(tips), []);
  assert.deepEqual(checkTips(tips.slice(1)), ['29 ipucu']);
  const broken = [{ tr: 'a'.repeat(111), en: 'Yes.' }, { tr: 'Deneyin  şunu', en: 'b'.repeat(91) }, { tr: 'Deneyin 2', en: '' }, { tr: 'Deneyin 4', en: 'Try number 4.' }];
  assert.deepEqual(checkTips([...broken, ...tips.slice(4)]), [
    'ipucu 1: Türkçesi 111 karakter', 'ipucu 2: İngilizcesi 91 karakter', 'ipucu 2: fazla boşluk', 'ipucu 3: İngilizcesi boş', 'iki kez: Deneyin 4']);
});
