import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderFrom, formsFrom } from '../tools/import-lists.mjs';
import { packsOf } from '../js/core/packs.js';
import { checkChoices } from '../tools/check-common.mjs';
import { checkWord, checkPack, checkSay, checkVocab, checkQuestion, checkSession, checkExams, checkTips, checkOral, checkPrompts, checkRubric, checkTopics, checkWritings } from '../tools/check-content.mjs';
import { checkSounds, checkTexts, TEXTS } from '../tools/check-texts.mjs';
import { LEVELS, nextStep, pickText } from '../js/core/level.js';
import { INTERESTS } from '../js/core/topics.js';
import { markOf } from '../tools/make-audio.mjs';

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
  assert.deepEqual(checkWord(['stick', 'n, v', 'sopa; yapışmak', 'The dog ran after the stick.', 'be stuck in traffic'], forms), []);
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

test('the example can be shown with a gap when the word is asked from Turkish', () => {
  const row = (ex) => checkWord(['stick', 'v', 'yapışmak', ex, null], forms);
  assert.deepEqual(row('The label sticks to my hand.'), []);
  assert.deepEqual(row('The label stuck to my hand.'), ['stick: örnek boşlukla gösterilemiyor']);
});

test('the Turkish side does not give the English word away, a loanword may look the same', () => {
  const row = (tr) => checkWord(['abandon', 'v', tr, 'They had to abandon it.', null], forms);
  assert.deepEqual(row('terk etmek (abandon ship)'), ['abandon: karşılık cevabı gösteriyor']);
  assert.deepEqual(row('Abandoned: terk edilmiş'), ['abandon: karşılık cevabı gösteriyor']);
  const loans = formsFrom('blog,blogs,blogging\nmeter,meters,metre,metres\n', '');
  assert.deepEqual(checkWord(['blog', 'n, v', 'blog; blog yazmak', 'She writes a blog about food.', null], loans), []);
  assert.deepEqual(checkWord(['meter', 'n', 'metre; sayaç', 'The pool is ten meters long.', null], loans), []);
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

test('an exam has its days in order and an official link', () => {
  const exam = { id: 'yokdil', label: 'YÖKDİL başvurusu', open: '2027-01-12', close: '2027-01-20', late: '2027-01-28', exam: '2027-02-28', url: 'https://www.osym.gov.tr/Sayfa/SinavTakvimi' };
  const { late, exam: day, ...short } = exam;
  assert.deepEqual(checkExams([exam]), []);
  assert.deepEqual(checkExams([{ ...short, url: 'https://oidb.metu.edu.tr/en/calendar' }]), []);
  assert.deepEqual(checkExams([{ ...exam, close: '2027-01-29' }]), ['yokdil: günler sırada değil']);
  assert.deepEqual(checkExams([{ ...exam, exam: '2027-02-30' }]), ['yokdil: gün "2027-02-30"']);
  assert.deepEqual(checkExams([{ ...exam, open: undefined }]), ['yokdil: gün "undefined"']);
  assert.deepEqual(checkExams([{ ...exam, url: 'https://osym.gov.tr.ornek.com/' }, { ...exam, label: ' ' }]), ['yokdil: 2 kez', 'yokdil: link resmî değil', 'yokdil: ad boş']);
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

/** 60 anlatım ve 40 canlandırma; 20'si bilgisayar, 60'ı B1. */
const topicList = (change = () => ({})) => [['general', 'B1', 50], ['general', 'B2', 30], ['cs', 'B1', 10], ['cs', 'B2', 10]]
  .flatMap(([topic, level, n]) => Array.from({ length: n }, (_, i) => ({ topic, level, kind: ['talk', 'role', 'talk', 'role', 'talk'][i % 5], tags: [Object.keys(INTERESTS)[i % 12]] })))
  .map((x, i) => ({ id: `x${i}`, en: `Topic ${i}`, tr: `Konu ${i}`, points: ['one', 'two', 'three'], ...x, ...change(`x${i}`, x) }));

test('a topic has its own name, three points and known tags', () => {
  const found = (more) => checkTopics(topicList((id) => (id === 'x0' ? more : {})));
  assert.deepEqual(found({}), []);
  assert.deepEqual(found({ id: 'x1' }), ['x1: 2 kez']);
  assert.deepEqual(found({ en: 'Topic 1' }), ['Topic 1: 2 kez']);
  assert.deepEqual(found({ en: 'a'.repeat(71) }), ['x0: 71 karakter']);
  assert.deepEqual(found({ tr: ' ' }), ['x0: ad boş', 'x0: fazla boşluk']);
  assert.deepEqual(found({ points: ['one', 'two  words'] }), ['x0: 2 nokta', 'x0: fazla boşluk']);
  assert.deepEqual(found({ tags: ['daily', 'cars'] }), ['x0: etiket "cars"']);
});

test('the topics keep their shares, every interest has easy ones, talks and role plays take turns', () => {
  assert.deepEqual(checkTopics(topicList().filter((x) => x.id !== 'x99')), ['anlatım: 59, 60 olmalı', 'bilgisayar: 19, 20 olmalı']);
  assert.deepEqual(checkTopics(topicList().filter((x) => x.id !== 'x1')), ['canlandırma: 39, 40 olmalı', 'B1: 59, 60 olmalı']);
  const noScience = topicList((id, { tags, topic, level }) => (topic === 'general' && level === 'B1' && tags[0] === 'science' ? { tags: ['daily'] } : {}));
  assert.deepEqual(checkTopics(noScience), ['science: 0 kolay konu']);
  const swap = (a, b) => topicList((id) => ({ [a]: { kind: 'talk' }, [b]: { kind: 'role' } }[id] ?? {}));
  assert.deepEqual(checkTopics(swap('x6', 'x2')), ['art arda 4 anlatım']);
  assert.deepEqual(checkTopics(topicList().sort((a, b) => (a.level === b.level ? 0 : a.level < b.level ? -1 : 1))), []);
});

/** 26 kısa yönerge (altısı bilgisayar) ve sınav biçiminde sekiz. */
const prompts = (change = () => ({})) => Array.from({ length: 34 }, (_, i) => {
  const exam = i >= 26;
  const id = exam ? `i${i - 25}` : `y${i + 1}`;
  return { id, kind: exam ? 'iys' : 'short', topic: i < 6 ? 'cs' : 'general', level: exam ? 'B2' : 'B1', words: exam ? [200, 240] : [120, 150], seconds: exam ? 2100 : 1200,
    text: `Villages lose people.\n\nWrite about ${exam ? 'TWO effects' : 'one effect'} of number ${i}.`, ...change(id) };
});

test('the writing prompts keep their number, and the length is told once', () => {
  assert.deepEqual(checkWritings(prompts()), []);
  const found = (id, more) => checkWritings(prompts((x) => (x === id ? more : {})));
  assert.deepEqual(found('y1', { id: 'y2' }), ['y2: 2 kez']);
  assert.deepEqual(found('y1', { text: 'Write 120-150 words about your room.' }), ['y1: kelime sayısı metinde de yazıyor']);
  assert.deepEqual(found('y1', { text: 'Write about 150 words on your room.' }), ['y1: kelime sayısı metinde de yazıyor']);
  assert.deepEqual(found('y1', { text: 'Say it in two words, then explain.' }), []);
  assert.deepEqual(found('y1', { words: [150, 120] }), ['y1: kelime aralığı 150-120']);
  assert.deepEqual(found('y1', { words: [120] }), ['y1: kelime aralığı 120']);
  assert.deepEqual(found('y1', { seconds: 0 }), ['y1: süre 0']);
  assert.deepEqual(found('y1', { text: ' Describe  a room.' }), ['y1: fazla boşluk']);
  assert.deepEqual(checkWritings(prompts().slice(1)), ['kısa: 25, 26 olmalı', 'bilgisayar: 5, 6 olmalı']);
});

test('an exam prompt asks for two ideas, as the exam does', () => {
  const found = (text) => checkWritings(prompts((x) => (x === 'i1' ? { text } : {})));
  assert.deepEqual(found('Explain ONE advantage and ONE disadvantage of this.'), []);
  assert.deepEqual(found('Give TWO reasons for your opinion.'), []);
  assert.deepEqual(found('Discuss the advantages of this.'), ['i1: iki fikir istemiyor']);
  assert.deepEqual(found('Explain ONE advantage of this.'), ['i1: iki fikir istemiyor']);
});

const oral = (change = (list) => list) => Object.fromEntries(Array.from({ length: 8 }, (_, i) => `o${i + 1}`).map((set) => [set, change([60, 60, 90, 90, 120].map((seconds, n) => ({
  id: `${set}-${n + 1}`, seconds, ...(n === 4 && { prepare: 60 }), text: `Question ${set}-${n + 1}?${n === 4 ? '\n\nYou may talk about:\n– schools\n– teachers' : ''}`,
})), set)]));

test('every set of oral questions has the times of the exam and questions that are asked nowhere else', () => {
  const found = (more, level = []) => checkOral(oral((list, set) => (set === 'o2' ? list.map((x, n) => ({ ...x, ...more[n] })) : list)), level);
  assert.deepEqual(found({}), []);
  assert.deepEqual(found({ 0: { seconds: 90 } }), ['o2: süreler 90, 60, 90, 90, 120 (60)']);
  assert.deepEqual(found({ 4: { prepare: undefined } }), ['o2: süreler 60, 60, 90, 90, 120']);
  assert.deepEqual(found({ 1: { id: 'o2-1' } }), ['o2-1: 2 kez']);
  assert.deepEqual(found({ 1: { text: 'Question o1-3?' } }), ['iki kez: Question o1-3?']);
  assert.deepEqual(found({ 1: { text: 'Do  you like tea?' } }), ['o2-2: fazla boşluk']);
  assert.deepEqual(found({ 4: { text: 'How?\n\n– schools ' } }), ['o2-5: fazla boşluk']);
  assert.deepEqual(found({}, ['Question o2-3?']), ['o2-3: seviye sınavında da soruluyor']);
  const { o8, ...seven } = oral();
  assert.deepEqual(checkOral(seven, []), ['7 takım']);
});

const ask = (n, turn = 0) => ({ q: `Question ${n}?`, options: ['aa', 'bb', 'cc', 'dd'], answer: ([0, 0, 1, 2, 3][n] + turn) % 4, why: 'Metinde yazıyor.' });
const passage = (id, level, length, turn, more) => ({ id, level, title: `Title of ${id}`, text: Array(length).fill('word').join(' '), questions: [0, 1, 2, 3, 4].map((n) => ask(n, turn)), ...more });
/** Her düzeyde gereken sayıda metin. */
const shelf = (make) => Object.entries({ A2: 3, B1: 5, B2: 5, C1: 3 }).flatMap(([level, n]) => Array.from({ length: n }, (_, i) => [`${level}-${i}`, level])).map(([id, level], turn) => make(id, level, turn));
const LENGTHS = { A2: 120, B1: 240, B2: 260, C1: 450 };
const readings = (change = () => ({})) => shelf((id, level, turn) => passage(id, level, LENGTHS[level], turn, change(id)));
const recordings = (change = () => ({})) => shelf((id, level, turn) => passage(id, level, 200, turn, { voice: 'af_heart', speed: 0.9, ...change(id) }));
const only = (id, more) => (x) => (x === id ? more : {});

test('the level texts are sixteen, as long as their level asks', () => {
  assert.deepEqual(checkTexts(readings(), 'reading'), []);
  assert.deepEqual(checkTexts(readings().slice(1), 'reading'), ['A2: 2 metin']);
  assert.deepEqual(checkTexts(readings(only('A2-1', { level: 'A1' })), 'reading'), ['A2: 2 metin', 'A2-1: düzey "A1"']);
  assert.deepEqual(checkTexts(readings(only('A2-1', { id: 'A2-0' })), 'reading'), ['A2-0: 2 kez']);
  const words = (id, n) => checkTexts(readings(only(id, { text: Array(n).fill('word').join(' ') })), 'reading');
  assert.deepEqual([words('A2-0', 119), words('A2-0', 160), words('C1-0', 349), words('C1-0', 350)], [['A2-0: 119 kelime'], [], ['C1-0: 349 kelime'], []]);
});

/** Düzeyi değişmeyen biri: kendi düzeyindeki metinde üç, kolayda beş, zorda bir doğru yapar. Dört sınavda karşısına çıkanlar. */
function testsOf(level) {
  const texts = Object.entries(TEXTS).flatMap(([l, { count }]) => Array.from({ length: count }, (_, i) => ({ id: `${l}-${i}`, level: l })));
  const place = (l) => LEVELS.indexOf(l);
  const met = [];
  for (const count of [3, 2, 2, 2]) {
    let asked = met.length ? level : 'B1';
    for (let i = 0; i < count; i += 1) {
      const text = pickText(texts, asked, met.map((x) => x.id));
      met.push({ id: text.id, far: Math.abs(place(text.level) - place(asked)) / 2 });
      asked = nextStep(text.level, 3 + 2 * Math.sign(place(level) - place(text.level)));
    }
  }
  return met;
}

test('in four tests no text comes twice, and hardly any is far from the level', () => {
  const met = ['A2', 'B1', 'B2', 'C1'].map(testsOf);
  assert.deepEqual(met.map((texts) => new Set(texts.map((x) => x.id)).size), [9, 9, 9, 9]);
  assert.deepEqual(met.map((texts) => texts.filter((x) => x.far > 1).length), [1, 0, 0, 0], "A2'de kalan birine yalnız dördüncü sınavın son metni iki düzey yukarıdan gelir");
});

test('every level text asks five explained questions', () => {
  assert.deepEqual(checkTexts(readings(only('B1-0', { questions: [0, 1, 2, 3].map((n) => ask(n)) })), 'reading'), ['B1-0: 4 soru']);
  const bad = [{ ...ask(0), q: '' }, { ...ask(1), why: ' ' }, { ...ask(2), q: 'Why  not?' }, { ...ask(3), why: 'n'.repeat(401) }, { ...ask(4), why: 'n'.repeat(400) }];
  assert.deepEqual(checkTexts(readings(only('B1-0', { title: '', questions: bad })), 'reading'),
    ['B1-0: başlık boş', 'B1-0 soru 1: soru boş', 'B1-0 soru 2: açıklama boş', 'B1-0 soru 3: fazla boşluk', 'B1-0 soru 4: açıklama 401 karakter']);
  assert.deepEqual(checkTexts(readings(only('B1-0', { text: `${Array(100).fill('word').join(' ')}\n\n ${Array(100).fill('word').join(' ')}` })), 'reading'), ['B1-0: fazla boşluk']);
  const first = readings().map((x) => ({ ...x, questions: x.questions.map((one) => ({ ...one, answer: 0 })) }));
  assert.ok(checkTexts(first, 'reading').includes('cevap yeri 1: %100'));
});

test('the places of the right answers follow no pattern', () => {
  // Her metinde dört komşu soru çifti var, on altı metinde altmış dört.
  const NEVER = [0, 1, 2, 3, 0];
  const ONCE = [0, 0, 1, 2, 3];
  const TWICE = [0, 0, 1, 1, 2];
  const found = (n, some, rest) => checkTexts(readings().map((x, turn) => ({
    ...x, questions: x.questions.map((one, i) => ({ ...one, answer: ((turn < n ? some : rest)[i] + turn) % 4 })),
  })), 'reading');
  assert.deepEqual(found(16, NEVER), ['art arda aynı cevap %0'], 'elle karıştırılmış yerler böyle görünür');
  assert.deepEqual([found(6, ONCE, NEVER), found(7, ONCE, NEVER)], [['art arda aynı cevap %9'], []]);
  assert.deepEqual([found(9, TWICE, ONCE), found(10, TWICE, ONCE)], [[], ['art arda aynı cevap %41']]);
});

test('no letter is right more than three times in one text', () => {
  const places = (...list) => checkTexts(readings(only('B1-0', { questions: list.map((answer, n) => ({ ...ask(n), answer })) })), 'reading');
  assert.deepEqual(places(0, 1, 0, 0, 2), []);
  assert.deepEqual(places(0, 1, 0, 0, 0), ['B1-0: 4 soruda aynı harf doğru']);
});

test('a recording knows who speaks', () => {
  assert.deepEqual(checkTexts(recordings(), 'listening'), []);
  const talk = (text, voices) => checkTexts(recordings(only('B1-1', { voice: undefined, voices, text })), 'listening');
  const two = { Can: 'am_michael', 'Professor Grant': 'bf_emma' };
  assert.deepEqual(talk('Can: Hello.\n\nProfessor Grant: Come in, Can.', two), []);
  assert.deepEqual(talk('Can: Hello.\n\nCome in.\n\nProfessor Grant: Sit down.', two), ['B1-1: konuşan belli değil: Come in.']);
  assert.deepEqual(talk('Can: Hello.\n\nCan: Anyone?', two), ['B1-1: hiç konuşmayan: Professor Grant']);
  assert.deepEqual(talk('Can: Hello.', { Can: 'tr_ali' }), ['B1-1: ses "tr_ali"']);
  assert.deepEqual(checkTexts(recordings(only('B1-1', { voice: undefined })), 'listening'), ['B1-1: ses "undefined"']);
  assert.deepEqual(checkTexts(recordings(only('B1-1', { speed: 9 })), 'listening'), ['B1-1: hız 9']);
});

test('every recording is there and says the text as it stands now', () => {
  const texts = recordings().slice(0, 2);
  const files = { 'A2-0.mp3': 100, 'A2-1.mp3': 100 }; // saniye
  const marks = { 'A2-0': markOf(texts[0]), 'A2-1': markOf(texts[1]) };
  const changed = (more) => checkSounds([{ ...texts[0], ...more }, texts[1]], files, marks);
  assert.deepEqual(changed({}), []);
  assert.deepEqual(checkSounds(texts, { 'A2-1.mp3': 100 }, marks), ['A2-0: ses yok']);
  assert.deepEqual(checkSounds(texts, { ...files, 'B9-0.mp3': 100 }, marks), ['B9-0.mp3: metni yok']);
  for (const more of [{ text: 'New words.' }, { voice: 'bf_emma' }, { speed: 1 }, { voice: undefined, voices: { Can: 'am_michael' } }]) {
    assert.deepEqual(changed(more), ['A2-0: ses eski metni okuyor'], JSON.stringify(more));
  }
  assert.deepEqual(changed({ title: 'New title', questions: [] }), [], 'başlık ve sorular okunmaz');
});

test('a recording is spoken at the pace of its level', () => {
  const texts = recordings();
  const marks = Object.fromEntries(texts.map((x) => [x.id, markOf(x)]));
  /** 200 kelimelik metin dakikada bu kadar kelimeyle okunursa kaç saniye sürer. */
  const at = (rate) => 200 / rate * 60;
  const found = (level, rate) => checkSounds(texts.filter((x) => x.id === `${level}-0`), { [`${level}-0.mp3`]: at(rate) }, marks);
  assert.deepEqual(found('A2', 173), ['A2-0: dakikada 173 kelime, 110-130 olmalı']);
  assert.deepEqual([found('A2', 109), found('A2', 110), found('A2', 130), found('A2', 131)].map((x) => x.length), [1, 0, 0, 1]);
  assert.deepEqual([found('B1', 129), found('B1', 130), found('B1', 150), found('B1', 151)].map((x) => x.length), [1, 0, 0, 1]);
  assert.deepEqual([found('B2', 144), found('B2', 145), found('B2', 175), found('B2', 176)].map((x) => x.length), [1, 0, 0, 1]);
  assert.deepEqual([found('C1', 159), found('C1', 160), found('C1', 180), found('C1', 181)].map((x) => x.length), [1, 0, 0, 1]);
  const talk = { ...texts[0], voice: undefined, voices: { Can: 'am_michael' }, text: `Can: ${Array(100).fill('word').join(' ')}\n\nCan: ${Array(20).fill('word').join(' ')}` };
  assert.deepEqual(checkSounds([talk], { 'A2-0.mp3': 60 }, { 'A2-0': markOf(talk) }), [], 'okunmayan adlar sayılmaz');
  assert.deepEqual(checkSounds([talk], { 'A2-0.mp3': 55 }, { 'A2-0': markOf(talk) }), ['A2-0: dakikada 131 kelime, 110-130 olmalı']);
});

test('writing and speaking prompts fill the minutes of their section', () => {
  const prompt = (id, seconds, prepare) => ({ id, seconds, text: `Prompt ${id}.`, ...(prepare && { prepare }) });
  const writing = { full: [prompt('w1', 540), prompt('w2', 1080)], short1: [prompt('w3', 600)], short2: [prompt('w4', 600)], short3: [prompt('w5', 600)] };
  assert.deepEqual(checkPrompts(writing, 'writing'), []);
  assert.deepEqual(checkPrompts({ ...writing, full: [prompt('w1', 540), prompt('w2', 900)] }, 'writing'), ['full: 24 dakika, bölüm 27 dakika']);
  assert.deepEqual(checkPrompts({ ...writing, short1: [prompt('w1', 600)] }, 'writing'), ['w1: 2 kez']);
  assert.deepEqual(checkPrompts({ ...writing, short1: [{ ...prompt('w3', 600), text: 'Write  about it.' }] }, 'writing'), ['w3: fazla boşluk']);
  assert.deepEqual(checkPrompts({ full: writing.full }, 'writing'), ['short1: 0 soru', 'short2: 0 soru', 'short3: 0 soru']);
  const five = (from) => [60, 60, 90, 90, 120].map((seconds, i) => prompt(`s${from + i}`, seconds, i === 4 && 60));
  const speaking = { full: five(1), short1: five(6), short2: five(11), short3: five(16) };
  assert.deepEqual(checkPrompts(speaking, 'speaking'), []);
  assert.deepEqual(checkPrompts({ ...speaking, full: five(1).slice(1), short3: five(16).map((x) => ({ ...x, prepare: 120 })) }, 'speaking'), ['full: 4 soru', 'short3: 17 dakika, bölüm 15 dakika']);
});

test('the rubric describes and shows every level, the measured line tells the truth', () => {
  const four = (make) => ['A2', 'B1', 'B2', 'C1'].map(make);
  const scale = (tail = '') => ({
    criteria: { task: 't', range: 'r', accuracy: 'a', coherence: 'c' },
    levels: Object.fromEntries(four((level) => [level, 'x'])),
    samples: four((level) => ({ level, question: 'Why?', text: `I like it.${tail}` })),
  });
  const LINE = '\nMeasured: 50 seconds of talking, 3 words, 4 words a minute, 2 pauses of a second or longer, the longest 1.5 seconds';
  const rubric = (more = {}) => ({ version: 'r1', writing: scale(), speaking: scale(LINE), ...more });
  assert.deepEqual(checkRubric(rubric()), []);
  assert.deepEqual(checkRubric(rubric({ version: '' })), ['sürüm yok']);
  assert.deepEqual(checkRubric(rubric({ speaking: scale() })), four((level) => `speaking ${level}: ölçüm satırı yok`));
  assert.deepEqual(checkRubric(rubric({ speaking: scale(LINE.replace('3 words', '4 words')) }))[0], 'speaking A2: 3 kelime, satırda 4');
  const one = scale();
  delete one.criteria.range;
  one.levels.B2 = ' ';
  one.samples.pop();
  one.samples[1].question = 'Where?';
  assert.deepEqual(checkRubric(rubric({ writing: one })), ['writing: ölçüt "range" yok', 'writing: B2 tanımı yok', 'writing: örnekler A2 B1 B2', 'writing: örneklerin sorusu aynı değil']);
});
