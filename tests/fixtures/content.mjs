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

export const FIXTURES = Object.fromEntries(Object.entries({
  'content/words/index.json': { N1: [], N2: [], N3: words.map(([w]) => w), A: [], packs: ['n3-1'] },
  'content/words/n3-1.json': words,
  'content/say.json': say,
}).map(([path, data]) => [path, JSON.stringify(data)]));
