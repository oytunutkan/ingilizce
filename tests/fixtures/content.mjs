// Ekran testlerinin küçük ve değişmeyen içeriği. Yol → dosya metni; sunucu bunları diskteki dosyaların yerine verir.

const words = [
  ['abandon', 'v', 'terk etmek', 'They had to abandon the plan.', 'abandon a plan'],
  ['blame', 'v, n', 'suçlamak; suç', 'Do not blame your brother.', 'take the blame'],
  ['crew', 'n', 'ekip, mürettebat', 'The crew saved everyone on board.', 'a film crew'],
  ['dense', 'adj', 'yoğun, sık', 'We walked through a dense forest.', null],
  ['eager', 'adj', 'istekli', 'She was eager to help us.', 'eager to learn'],
  ['fence', 'n', 'çit', 'The dog jumped over the fence.', null],
  ['grain', 'n', 'tahıl; tane', 'The country exports a lot of grain.', 'a grain of sand'],
  ['harsh', 'adj', 'sert, acımasız', 'The winters are long and harsh.', null],
  ['invade', 'v', 'işgal etmek', 'The army invaded the country in spring.', null],
  ['joint', 'adj, n', 'ortak; eklem', 'It was a joint decision.', 'a joint project'],
  ['keen', 'adj', 'hevesli', 'He is keen on old films.', 'keen on'],
  ['loose', 'adj', 'gevşek, bol', 'One of the screws is loose.', null],
];

const sentence = (id, dir, q, a, more = {}) => ({ id, dir, q, a, alts: [], note: '', level: 'B1', topic: 'general', ...more });
const say = [
  sentence('s1', 'tr-en', 'Onu çocukluğumdan beri tanıyorum.', 'I have known him since childhood.', { alts: ['I have known him since I was a child.'], note: 'Süren durum: have known + since.' }),
  sentence('s2', 'tr-en', 'Henüz karar vermedim.', 'I have not decided yet.'),
  sentence('s3', 'en-tr', 'It depends on the weather.', 'Havaya bağlı.'),
  sentence('s4', 'tr-en', 'Geç kaldığım için üzgünüm.', 'I am sorry I am late.'),
  sentence('s5', 'tr-en', 'Yağmur yağarsa evde kalırız.', 'If it rains, we will stay at home.'),
  sentence('s6', 'tr-en', 'Bana bir iyilik yapar mısın?', 'Can you do me a favor?'),
  sentence('s7', 'en-tr', 'I would rather stay home.', 'Evde kalmayı tercih ederim.'),
  sentence('s8', 'tr-en', 'Film sandığımdan uzundu.', 'The film was longer than I thought.'),
  // Seviyeden uzak oldukları için sıraları en sonda gelir; onlar olmasa cümleler bitiyor sayılırdı.
  ...Array.from({ length: 12 }, (_, i) => sentence(`s${i + 9}`, 'tr-en', `Zor cümle ${i + 9}.`, `Hard sentence ${i + 9}.`, { level: 'C1' })),
];

const question = (type, stem, options, answer, why, passage) => ({ type, ...(passage && { passage }), stem, options, answer, why });
const CABLE = 'The first cable was laid in 1858. It (1) ---- only a few weeks and carried (2) ---- messages. Nobody was happy with it.';
const TOWN = `${Array(16).fill('The town had stood beside the river for hundreds of years, and nobody wanted to leave it.').join(' ')} Then the river moved.`;
/** Doğru şıkların yeri: 0 1 0 2 0 3 2 0 1 0 4 0. Hep ilk şıkkı seçen altı doğru yapar. */
const yokdil = { id: 1, items: [
  question('kelime', 'The ---- of fresh water worries farmers.', ['scarcity', 'abundance', 'surplus', 'taste', 'color'], 0, 'Çiftçiyi kaygılandıran azlıktır: "scarcity" = kıtlık.'),
  question('dilbilgisi', 'The bridge ---- last year.', ['is built', 'was built', 'has built', 'builds', 'building'], 1, 'Geçmişte ve edilgen: "was built".'),
  question('dilbilgisi', 'If it ---- tomorrow, we ---- at home.', ['rains / will stay', 'rained / will stay', 'rains / stayed', 'will rain / stay', 'rain / staying'], 0, 'Birinci koşul: "if + present, will".'),
  question('tamamlama', 'Although the test was hard, ----.', ['nobody passed it', 'it was hard', 'most students passed it', 'so they failed', 'the hard test'], 2, '"Although" beklenmeyen sonucu ister.'),
  question('ceviri', 'The results were checked twice.', ['Sonuçlar iki kez kontrol edildi.', 'Sonuçları iki kişi kontrol etti.', 'Sonuçlar iki kez değişti.', 'Sonuçlar kontrol edilmedi.', 'Sonuçlar iki günde çıktı.'], 0, '"were checked" edilgendir.'),
  question('paragraf', 'Bees need flowers. ---- So they stay in the hive.', ['Flowers are red.', 'Bees can fly.', 'Honey is sweet.', 'In winter there are none.', 'Farmers like bees.'], 3, 'Sonuç cümlesi bir neden bekler.'),
  question('butunluk', '(I) Glass is old. (II) It melts. (III) Cats sleep. (IV) It cools. (V) It hardens.', ['I', 'II', 'III', 'IV', 'V'], 2, 'Parçanın konusu camdır.'),
  question('cloze', '1 numaralı boşluk', ['worked', 'works', 'working', 'work', 'to work'], 0, 'Bitmiş bir iş: simple past.', CABLE),
  question('cloze', '2 numaralı boşluk', ['much', 'few', 'every', 'less', 'each'], 1, '"messages" sayılır ve çoğuldur.', CABLE),
  question('okuma', 'Why did nobody want to leave?', ['The town was old and loved.', 'The river was dry.', 'The road was long.', 'The town was new.', 'The town was small.'], 0, 'Metin yüzlerce yıldan söz ediyor.', TOWN),
  question('okuma', 'What happened in the end?', ['The town grew.', 'The town moved.', 'The bridge fell.', 'The river froze.', 'The river moved.'], 4, 'Son cümle söylüyor.', TOWN),
  question('okuma', 'What is the text about?', ['A town and its river', 'A bridge', 'A farm', 'A long road', 'A cold winter'], 0, 'Kasaba ve ırmak.', TOWN),
] };

/** Beş soruluk metin. Doğru şıkların yeri: 0 1 2 3 0; şıklar "Gym 1 first", "Gym 1 second" gibidir. */
const testlet = (id, level, title) => ({
  id, level, title,
  text: `This is the text about ${title}.\n\nIt ends here, after ${title}.`,
  questions: [0, 1, 2, 3, 0].map((answer, i) => ({
    q: `${title}, question ${i + 1}?`, options: ['first', 'second', 'third', 'fourth'].map((place) => `${title} ${i + 1} ${place}`), answer, why: `${title} için ${i + 1}. açıklama.`,
  })),
});
const reading = [testlet('r1', 'A2', 'Bakery'), testlet('r2', 'B1', 'Trains'), testlet('r3', 'B1', 'Gardens'), testlet('r4', 'B2', 'Maps'), testlet('r5', 'B2', 'Water'), testlet('r6', 'C1', 'Memory')];
const listening = [testlet('k1', 'A2', 'Bus'), testlet('k2', 'B1', 'Gym'), testlet('k3', 'B1', 'Library'), testlet('k4', 'B2', 'Museum'), testlet('k5', 'B2', 'Podcast'), testlet('k6', 'C1', 'Lecture')];

const writing = {
  full: [{ id: 'w1', seconds: 540, text: 'Write an email to your friend Emma.\n\nSay why you cannot come.' }, { id: 'w2', seconds: 1080, text: 'Should exams be shorter?' }],
  short1: [{ id: 'w3', seconds: 600, text: 'Is a small town better than a city?' }],
};
const spoken = (id, seconds, text, prepare) => ({ id, seconds, text, ...(prepare && { prepare }) });
const speaking = {
  full: [spoken('s1', 60, 'Where do you study?'), spoken('s2', 60, 'What did you do last weekend?'), spoken('s3', 90, 'Compare cities and villages.'), spoken('s4', 90, 'Should phones be banned in class?'), spoken('s5', 120, 'Talk about a person who helped you.', 60)],
  short1: [spoken('s6', 60, 'What do you eat in the morning?')],
};
const saying = (set, texts) => texts.map((text, i) => spoken(`${set}-${i + 1}`, [60, 60, 90, 90, 120][i], text, i === 4 && 60));
const oral = {
  o1: saying('o1', ['Do you like tea?', 'Describe a time when you were late.', 'Do you prefer the sea or the mountains?', 'Should shops close on Sundays?', 'How will schools change?\n\nYou may talk about:\n– teachers\n– buildings']),
  o2: saying('o2', ['Do you like coffee?', 'Describe a time when you were early.', 'Do you prefer tea or coffee?', 'Should buses be free?', 'How will cities change?']),
};
const scale = (name) => ({
  criteria: { task: `${name} task`, range: `${name} range`, accuracy: `${name} accuracy`, coherence: `${name} coherence` },
  levels: { A2: 'simple', B1: 'clear', B2: 'detailed', C1: 'precise' },
  samples: ['A2', 'B1', 'B2', 'C1'].map((level) => ({ level, question: `${name} question`, text: `${name} at ${level}` })),
});
const rubric = { version: 'r1', writing: scale('Writing'), speaking: scale('Speaking') };

const topic = (id, kind, tags, en, tr, more) => ({ id, kind, topic: 'general', level: 'B1', tags, en, tr, points: ['where it was', 'what happened', 'how it ended'], ...more });
/** İlgi alanı seçilmemiş yeni kullanıcıya önce t3 (bilgisayar), t1 ve r1, sonra t2 ve t4 önerilir. */
const topics = [
  topic('t1', 'talk', ['travel'], 'A trip that went wrong', 'Ters giden bir yolculuk'),
  topic('r1', 'role', ['daily'], 'Returning broken headphones', 'Bozuk kulaklığı iade etmek'),
  topic('t2', 'talk', ['music'], 'A song that brings back a memory', 'Bana bir şey hatırlatan şarkı'),
  topic('t3', 'talk', ['tech'], 'My first computer', 'İlk bilgisayarım', { topic: 'cs' }),
  topic('t4', 'talk', ['games'], 'A game I played for hours', 'Saatlerce oynadığım bir oyun'),
  topic('t5', 'talk', ['work'], 'What my generation wants from work', 'Benim kuşağım işten ne bekliyor?', { level: 'B2' }),
];

const essay = (id, kind, text) => ({ id, kind, topic: 'general', level: 'B1', text, ...(kind === 'iys' ? { words: [200, 240], seconds: 2100 } : { words: [120, 150], seconds: 1200 }) });
const write = [
  essay('y1', 'short', 'Describe your street.\n\nSay what you like about it.'), essay('y2', 'short', 'Write to a friend about your week.'),
  essay('i1', 'iys', 'Write about TWO good habits.'), essay('i2', 'iys', 'Write about TWO ways to save money.'),
];

/** Dinleme parçası; doğru şık hep ilkidir. */
const recording = (id, kind, title, text, asks, dictate, level = 'B1') => ({
  id, kind, level, topic: 'general', title, voice: 'af_heart', speed: 0.8, text, gloss: {}, dictate,
  questions: asks.map(([q, ...options], i) => ({ q, options, answer: 0, why: `${title} için ${i + 1}. açıklama.` })),
});
const ask = (name, count) => Array.from({ length: count }, (_, i) => [`${name} question ${i + 1}`, ...['first', 'second', 'third', 'fourth'].map((place) => `${name} ${i + 1} ${place}`)]);
/** 20 dakikalık oturumda önce u1, sonra k1 ile k2, sonra n1 gelir. */
export const recordings = [
  recording('u1', 'long', 'The library', 'This is the text of the library talk.\n\nThe library opens at nine.', ask('Library', 5), ['The library opens at nine.', 'You can stay all day.']),
  recording('k1', 'short', 'Monday', 'My bus was late. I walked to work.\n\nIt was a cold morning.', [['What happened?', 'A late bus', 'A lost key', 'A broken phone', 'A long meeting']], ['My bus was late.', 'I walked to work.']),
  recording('k2', 'short', 'Gym', 'The gym was full. We went home.', [['What did they do?', 'They went home', 'They waited', 'They ran', 'They called']], ['The gym was full.', 'We went home.'], 'B2'),
  recording('n1', 'notes', 'Volcanoes', 'This is the lecture text.\n\nSome volcanoes sleep for years.', ask('Lecture', 6), ['Some volcanoes sleep for years.', 'This is the lecture text.']),
];

/** Okuma metni; doğru şık hep ilkidir. */
const reader = (id, kind, title, text, asks, level = 'B1') => ({
  id, kind, level, topic: 'general', title, text, gloss: { Emma: null, riverbank: 'ırmak kıyısı', 'abandon ship': 'gemiyi terk etmek' },
  questions: asks.map(([q, ...options], i) => ({ q, options, answer: 0, why: `${title} için ${i + 1}. açıklama.` })),
});
/** 30 dakikalık oturumda önce i1, sonra t1 gelir. */
export const readers = [
  reader('i1', 'iys', 'The moving town', 'They abandoned the town in spring. Emma was hungry on the riverbank, but she did not give up.\n\n"Nobody blamed us," she said. The crew left.', ask('Town', 6)),
  reader('t1', 'normal', 'Old trains', 'Emma counted the grains.\n\nThe trains were old.', ask('Trains', 4)),
  reader('t2', 'normal', 'Cheap bread', 'Bread was cheap. Nobody was eager to pay more, so they abandoned ship.', ask('Bread', 4), 'B2'),
];

/** Düz bir ses. @param {number} ms */
export function tone(ms) {
  const RATE = 8000;
  const samples = Math.round((RATE * ms) / 1000);
  const file = Buffer.alloc(44 + samples * 2);
  file.write('RIFF', 0); file.writeUInt32LE(36 + samples * 2, 4); file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16); file.writeUInt16LE(1, 20); file.writeUInt16LE(1, 22); file.writeUInt32LE(RATE, 24); file.writeUInt32LE(RATE * 2, 28); file.writeUInt16LE(2, 32); file.writeUInt16LE(16, 34);
  file.write('data', 36); file.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i += 1) file.writeInt16LE(Math.round(Math.sin(i / 3) * 8000), 44 + i * 2);
  return file;
}

export const FIXTURES = Object.fromEntries(Object.entries({
  'content/words/index.json': { N1: ['the'], N2: [], N3: words.map(([w]) => w), A: [], packs: ['n3-1'] },
  'content/words/n3-1.json': words,
  'content/words/common.json': { the: 'belirli bir şeyden söz ederken' },
  'content/words/forms.json': { grains: ['grain', 'crew'] }, // iki maddeye ait bir biçim
  'content/gloss.json': { hungry: 'aç', 'give up': 'vazgeçmek' },
  'content/say.json': say,
  'content/topics.json': topics,
  'content/write.json': write,
  'content/practice/yokdil-1.json': yokdil,
  'content/practice/oral.json': oral,
  'content/listen/index.json': recordings.map(({ id, kind, level, topic, title }) => ({ id, kind, level, topic, title })),
  ...Object.fromEntries(recordings.map((piece) => [`content/listen/${piece.id}.json`, piece])),
  'content/read/index.json': readers.map(({ id, kind, level, topic, title }) => ({ id, kind, level, topic, title })),
  ...Object.fromEntries(readers.map((text) => [`content/read/${text.id}.json`, text])),
  'content/level/reading.json': reading,
  'content/level/listening.json': listening,
  'content/level/writing.json': writing,
  'content/level/speaking.json': speaking,
  'content/level/rubric-r1.json': rubric,
}).map(([path, data]) => [path, JSON.stringify(data)]).concat(
  listening.map(({ id }) => [`content/audio/level/${id}.mp3`, tone(600)]),
  recordings.flatMap(({ id }) => ['', '-1', '-2'].map((part) => [`content/audio/listen/${id}${part}.mp3`, tone(400)])),
));
