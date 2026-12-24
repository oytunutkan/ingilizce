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

export const FIXTURES = Object.fromEntries(Object.entries({
  'content/words/index.json': { N1: [], N2: [], N3: words.map(([w]) => w), A: [], packs: ['n3-1'] },
  'content/words/n3-1.json': words,
  'content/say.json': say,
  'content/practice/yokdil-1.json': yokdil,
}).map(([path, data]) => [path, JSON.stringify(data)]));
