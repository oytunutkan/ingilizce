import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listedWords, lookUp, sentenceAt, wordsIn } from '../js/core/lemma.js';
import { irregularForms, readLists } from '../tools/import-lists.mjs';

const inList = (...words) => (w) => words.includes(w);

test('inflected forms lead to the listed word', () => {
  const has = inList('company', 'stop', 'make', 'big', 'quick', 'go', 'use');
  assert.deepEqual(['companies', 'stopped', 'making', 'biggest', 'Quickly', 'used', 'went'].map((x) => listedWords(x, has, { went: 'go' })),
    [['company'], ['stop'], ['make'], ['big'], ['quick'], ['use'], ['go']]);
  assert.deepEqual(listedWords('lighthouse', has), []);
  assert.deepEqual(listedWords('constructor', has, { went: 'go' }), []);
});

test('every ending is taken off', () => {
  const has = inList('box', 'cat', 'tie', 'try', 'play', 'love', 'lie', 'run', 'happy', 'nice', 'hot', 'near', 'easy', 'simple', 'basic', 'true', 'build', 'save');
  const base = (...forms) => forms.flatMap((x) => listedWords(x, has));
  assert.deepEqual(base('boxes', 'cats', 'ties', 'tried', 'tied', 'played', 'loved', 'loving', 'lying', 'running'), ['box', 'cat', 'tie', 'try', 'tie', 'play', 'love', 'love', 'lie', 'run']);
  assert.deepEqual(base('happier', 'happiest', 'nicer', 'nicest', 'hotter', 'hottest', 'nearer', 'nearest'), ['happy', 'happy', 'nice', 'nice', 'hot', 'hot', 'near', 'near']);
  assert.deepEqual(base('easily', 'simply', 'basically', 'truly'), ['easy', 'simple', 'basic', 'true']);
  assert.deepEqual(base('buildings', 'savings'), ['build', 'save']);
  assert.deepEqual(listedWords('rated', inList('rat', 'rate')), ['rate'], 'sessiz e daha olasıdır');
});

test('short forms and owners lead to their word', () => {
  const has = inList('do', 'can', 'will', 'she', 'mother', 'boy', 'be');
  const irregular = { is: 'be' };
  assert.deepEqual(["don't", "Can't", 'can’t', "won't", "she'll", "mother's", "boys'", "isn't"].map((x) => listedWords(x, has, irregular)),
    [['do'], ['can'], ['can'], ['will'], ['she'], ['mother'], ['boy'], ['be']]);
});

test('a listed word is itself, not what it looks like', () => {
  const has = inList('letter', 'let', 'number', 'numb', 'bus');
  assert.deepEqual(['letter', 'letters', 'numbers', 'bus'].map((x) => listedWords(x, has)), [['letter'], ['letter'], ['number'], ['bus']]);
});

test('a form that belongs to two words gives both', () => {
  const has = inList('leave', 'left');
  assert.deepEqual(listedWords('Left', has, { left: ['leave', 'left'] }), ['leave', 'left']);
});

test('a word that is not published gives nothing', () => {
  assert.deepEqual(listedWords('went', inList('stop'), { went: 'go' }), []);
});

test('the explanations of the text come first, also for the forms of their words', () => {
  const words = { gloss: { helper: 'yardımcı', building: 'bina', car: 'vagon', mean: 'cimri', German: 'Alman', Emma: null }, has: inList('help', 'build', 'car', 'mean', 'care', 'leave'), irregular: { meant: 'mean', left: ['leave', 'left'] } };
  const found = (form) => lookUp(form, words);
  assert.deepEqual(['helpers', 'Helper', 'cars', 'Germans'].map(found), [[{ w: 'helper', tr: 'yardımcı' }], [{ w: 'helper', tr: 'yardımcı' }], [{ w: 'car', tr: 'vagon' }], [{ w: 'German', tr: 'Alman' }]]);
  assert.deepEqual(found('mean'), [{ w: 'mean', tr: 'cimri' }]);
  assert.deepEqual(found('buildings'), [{ w: 'building', tr: 'bina' }], 'listede yalnızca fiili olan ad');
  assert.deepEqual(found('built'), []);
  assert.deepEqual(found('caring'), [{ w: 'care' }], 'daha olası olan kelime önce denenir');
  assert.deepEqual(found('meant'), [{ w: 'mean' }], 'düzensiz biçim listedeki anlamıyla gelir');
  assert.deepEqual(found('left'), [{ w: 'leave' }]);
  assert.deepEqual(found("Emma's"), [{ w: 'Emma', tr: null }]);
  assert.deepEqual(found("Helper's"), [{ w: 'helper', tr: 'yardımcı' }]);
  assert.deepEqual(found('Monday'), []);
});

const dictionary = (gloss, has = () => false, irregular = {}) => ({ gloss, has, irregular });

test('a short form or an owner may have an explanation of its own', () => {
  const words = dictionary({ "let's": 'hadi', let: 'bırakmak', "Valentine's": 'Sevgililer Günü', Valentine: null });
  assert.deepEqual(["Let's", 'let’s', 'Let', "Valentine's"].map((form) => lookUp(form, words)[0].tr), ['hadi', 'hadi', 'bırakmak', 'Sevgililer Günü']);
});

/** Dokunulabilen parçalar; başka biçimde geçen kalıbın yanında aslı. */
const touched = (text, words) => wordsIn(text, words).filter((x) => x.word).map(({ text, key }) => (key && key !== text ? `${text} = ${key}` : text));

test('words, phrases and the writing between them', () => {
  const words = dictionary({ 'by the way': 'bu arada', 'good-looking': 'yakışıklı', "can't stand": 'dayanamamak', 'p.m.': 'öğleden sonra', Emma: null, 'Mill Street': null });
  const text = 'By the way, Emma’s good-looking dog can’t stand Mill Street at 5 p.m. in 2027.';
  const parts = wordsIn(text, words);
  assert.deepEqual(touched(text, words), ['By the way = by the way', 'good-looking', 'dog', "can’t stand = can't stand", 'at', 'p.m = p.m.', 'in']);
  assert.equal(parts.map((x) => x.text).join(''), text);
  assert.deepEqual(parts[1], { text: ', Emma’s ', at: 10, word: false });
  assert.deepEqual(parts[4], { text: 'dog', at: 32, word: true });
  assert.deepEqual(touched('No way.', words), ['No', 'way'], 'kalıbın bir parçası kalıp değildir');
  assert.deepEqual(touched('by the wayside', words), ['by', 'the', 'wayside']);
  assert.deepEqual(touched('by the, way', words), ['by', 'the', 'way'], 'araya virgül giren kalıp değildir');
  assert.deepEqual(wordsIn('2027', words), [{ text: '2027', at: 0, word: false }]);
});

test('a phrase is found in every form of its words', () => {
  const words = dictionary({ 'give up': 'vazgeçmek', 'look after': 'bakmak', 'look forward to': 'dört gözle beklemek', 'leave out': 'atlamak' }, inList('give', 'look', 'leave', 'left', 'she'), { gave: 'give', given: 'give', left: ['leave', 'left'] });
  assert.deepEqual(touched('She gave up. He’s looking after them, looks forward to it, has given up and left out one.', words),
    ['She', 'gave up = give up', 'He’s', 'looking after = look after', 'them', 'looks forward to = look forward to', 'it', 'has', 'given up = give up', 'and', 'left out = leave out', 'one']);
});

test('letters that belong to a number are not a word', () => {
  assert.deepEqual(touched('In the 1950s a 3D film ran at 5pm.', dictionary({}, inList('be'), { s: 'be' })), ['In', 'the', 'a', 'film', 'ran', 'at']);
});

test('a pronoun in a phrase is found only as it is written', () => {
  const words = dictionary({ 'so that': '-sin diye' }, inList('so', 'that'), { those: 'that' });
  assert.deepEqual(touched('He ran so that he won. So that’s it. So those two ran.', words), ['He', 'ran', 'so that', 'he', 'won', 'So', 'that’s', 'it', 'So', 'those', 'two', 'ran']);
});

test('a verb is found also when its object stands before the particle', () => {
  const words = dictionary({ 'put on': 'giymek', 'pick up': 'almak', 'leave alone': 'rahat bırakmak', 'at all': 'hiç' }, inList('put', 'pick', 'leave'), { left: ['leave', 'left'] });
  assert.deepEqual(touched('She picked it up, put them on again and left me alone.', words), ['She', 'picked it up = pick up', 'put them on = put on', 'again', 'and', 'left me alone = leave alone']);
  for (const place of ['the table', 'my bed', 'Mondays']) assert.deepEqual(touched(`Put it on ${place}`, words), ['Put', 'it', 'on', ...place.split(' ')], 'edat isme bağlı');
  assert.deepEqual(touched('Put it on, my friend.', words), ['Put it on = put on', 'my', 'friend']);
  assert.deepEqual(touched('Pick it, up. Put a coat on. Is that at them all?', words), ['Pick', 'it', 'up', 'Put', 'a', 'coat', 'on', 'Is', 'that', 'at', 'them', 'all']);
  assert.deepEqual(touched('Look, you up there! Get it out.', dictionary({ 'look up': 'aramak', 'get out of': '-den çıkmak' })), ['Look', 'you', 'up', 'there', 'Get', 'it', 'out']);
});

test('a short form holds the verb of a phrase', () => {
  const words = dictionary({ 'would like': 'istemek', 'have got': 'sahip olmak', 'be able to': '-ebilmek', 'had better': '-se iyi olur', 'not quite': 'pek değil', 'have a good time': 'eğlenmek' });
  assert.deepEqual(touched("I'd like tea, I’ve got time.", words), ["I'd like = would like", 'tea', 'I’ve got = have got', 'time']);
  assert.deepEqual(touched("We're able to go, I'm able to stay, you'd better run.", words), ["We're able to = be able to", 'go', "I'm able to = be able to", 'stay', "you'd better = had better", 'run']);
  assert.deepEqual(touched("It isn't quite right. It's a good time.", words), ['It', "isn't quite = not quite", 'right', "It's", 'a', 'good', 'time']);
});

test('"one’s" in a phrase stands for every owner', () => {
  const words = dictionary({ "change one's mind": 'fikrini değiştirmek' }, inList('change'));
  assert.deepEqual(touched('She changed her mind. Change your mind! They changed the mind.', words), ['She', "changed her mind = change one's mind", "Change your mind = change one's mind", 'They', 'changed', 'the', 'mind']);
});

test('the words of a phrase need not be in the lists', () => {
  const words = dictionary({ flip: 'çevirmek', 'flip a coin': 'yazı tura atmak' });
  assert.deepEqual(touched('Ann flipped a coin.', words), ['Ann', 'flipped a coin = flip a coin']);
  assert.deepEqual(touched('Yes, I mean tea.', dictionary({ 'I mean': 'yani' })), ['Yes', 'I mean', 'tea']);
});

test('a form with an explanation of its own still belongs to its verb in a phrase', () => {
  const words = dictionary({ broken: 'kırık', 'break a promise': 'sözünü tutmamak' }, inList('break'), { broken: 'break' });
  assert.deepEqual(touched('A broken man had broken a promise.', words), ['A', 'broken', 'man', 'had', 'broken a promise = break a promise']);
});

test('the longer of two phrases wins', () => {
  const [short, long] = [{ 'give up': 'vazgeçmek' }, { 'give up smoking': 'sigarayı bırakmak' }];
  for (const gloss of [{ ...short, ...long }, { ...long, ...short }]) assert.deepEqual(touched('I give up smoking. I give up.', dictionary(gloss)), ['I', 'give up smoking', 'I', 'give up']);
});

test('of two phrases of the same length the later one wins, the text’s own dictionary comes last', () => {
  const words = dictionary({ ...{ 'do well': 'başarılı olmak' }, ...{ 'done well': 'iyi yapılmış' } }, inList('do'), { done: 'do', did: 'do' });
  assert.deepEqual(touched('It was done well. I did well.', words), ['It', 'was', 'done well', 'I', 'did well = do well']);
});

test('a name is a name only when it is written like one', () => {
  const words = dictionary({ Price: null, 'The Mill': null, mill: 'değirmen' });
  assert.deepEqual(touched('Mr. Price paid the price at the mill, not at The Mill.', words), ['Mr', 'paid', 'the', 'price', 'at', 'the', 'mill', 'not', 'at']);
});

test('a name may hold the owner’s ending', () => {
  const words = dictionary({ "Tom's Diner": null, Tom: null });
  assert.deepEqual(touched('She sang Tom’s Diner for Tom’s mother.', words), ['She', 'sang', 'for', 'mother']);
  assert.deepEqual(touched('The end of Mill Street’s shops.', dictionary({ 'Mill Street': null })), ['The', 'end', 'of', 'shops']);
});

test('a phrase is explained as a whole', () => {
  assert.deepEqual(lookUp('by the way', dictionary({ 'by the way': 'bu arada' })), [{ w: 'by the way', tr: 'bu arada' }]);
  assert.deepEqual(lookUp("can't stand", dictionary({ "can't stand": 'dayanamamak' })), [{ w: "can't stand", tr: 'dayanamamak' }]);
});

test('the sentence around a word', () => {
  const text = 'Dr. Hart came at 5 p.m. on Monday. "Stop!" he said. "We have 3.5 liters. Wait." Nobody moved';
  const around = (word) => sentenceAt(text, text.indexOf(word));
  assert.equal(around('Hart'), 'Dr. Hart came at 5 p.m. on Monday.');
  assert.equal(around('he said'), '"Stop!" he said.');
  assert.equal(around('liters'), '"We have 3.5 liters.');
  assert.equal(around('Wait'), 'Wait."');
  assert.equal(around('moved'), 'Nobody moved');
});

test('the speaker is not part of the sentence', () => {
  assert.equal(sentenceAt('Emma: I lost my key. Did you see it?', 8), 'I lost my key.');
  assert.equal(sentenceAt('Emma: I lost my key. Did you see it?', 24), 'Did you see it?');
  assert.equal(sentenceAt('One thing: do not run.', 12), 'One thing: do not run.');
});

test('the forms that no rule finds are written down', () => {
  const order = { N1: ['go', 'use', 'leave', 'left', 'I', 'die'], N2: ['dye'], N3: [], A: [] };
  const forms = new Map([['go', new Set(['go', 'goes', 'went', 'going'])], ['use', new Set(['use', 'uses', 'used'])], ['leave', new Set(['leave', 'left', 'leaves'])], ['left', new Set(['left'])],
    ['I', new Set(['I', 'me'])], ['die', new Set(['die', 'died', 'dying'])], ['dye', new Set(['dye', 'dyes'])], ['lamp', new Set(['lamp', 'lampen'])]]);
  assert.deepEqual(irregularForms(order, forms), { went: 'go', left: ['leave', 'left'], i: 'I', me: 'I', dying: 'die' });
});

test('the mistakes of the lists are mended', async () => {
  const { order, forms } = await readLists();
  const heads = new Set(Object.values(order).flat());
  const irregular = irregularForms(order, forms);
  const found = (form) => listedWords(form, (w) => heads.has(w), irregular).sort();
  assert.deepEqual(['won', 'lives', "won't", 'lowering'].map(found), [['win'], ['life', 'live'], ['will'], []]);
  assert.deepEqual(['s', 't', 'd', 'll', 'don', 'isn'].flatMap(found), [], 'kesme işaretinden kopan parça kelime değildir');
});

test('every form in the lists leads to its own words', async () => {
  const { order, forms } = await readLists();
  const heads = new Set(Object.values(order).flat());
  const irregular = irregularForms(order, forms);
  const wrong = [...forms].filter(([head]) => heads.has(head)).flatMap(([head, own]) => [...own].filter((form) => !listedWords(form, (w) => heads.has(w), irregular).includes(head)));
  assert.deepEqual(wrong, []);
  assert.deepEqual(listedWords('Found', (w) => heads.has(w), irregular), ['find', 'found']);
  assert.deepEqual(listedWords('children', (w) => heads.has(w), irregular), ['child']);
});
