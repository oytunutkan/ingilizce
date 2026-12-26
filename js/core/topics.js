// Konuşma konuları: hangileri kullanıldı, sırada hangileri önerilir.
import { csDue } from './balance.js';
import { LEVELS } from './level.js';

const SHOWN = 3;

/** @typedef {{id: string|null, kind: 'talk'|'role', topic: 'cs'|'general', level: 'B1'|'B2', tags: string[], en: string, tr: string, points: string[]}} Topic `id`: kullanıcının kendi konusunda null */

/** Konuların etiketleri; kullanıcı ilgi alanlarını bunlardan seçer. */
export const INTERESTS = {
  daily: 'Günlük hayat', film: 'Film ve dizi', music: 'Müzik', games: 'Oyun', sport: 'Spor', food: 'Yemek',
  travel: 'Seyahat', tech: 'Teknoloji', science: 'Bilim', work: 'İş ve kariyer', school: 'Okul', people: 'İnsan ilişkileri',
};

/** Sohbette ve anlatımda kullanılan konular, eskiden yeniye. @param {import('./events.js').Ev[]} events sıralı olaylar @returns {string[]} */
export const usedTopics = (events) => events.filter((e) => ['chat', 'talk'].includes(e.type) && e.data.topic).map((e) => e.data.topic);

/**
 * Payı dolmadıysa başta bir bilgisayar mühendisliği konusu; sonra kullanılmamışlar, ilgi alanına uyanlar önde; en sonda kullanılmışlar, eskiden yeniye.
 * @param {{topics: Topic[], used: string[], interests: string[], csShare: number, level: string, kinds: string[], page?: number}} options `csShare` yüzde; `level` konuşma seviyesi
 * @returns {Topic[]} en çok üç konu
 */
export function suggestTopics({ topics, used, interests, csShare, level, kinds, page = 0 }) {
  const hard = LEVELS.indexOf(level) >= LEVELS.indexOf('B2');
  const turn = new Map(used.map((id, i) => [id, i + 1]));
  const place = ({ id, tags }) => turn.get(id) ?? (tags.some((tag) => interests.includes(tag)) ? -1 : 0);
  const fitting = topics.filter((x) => kinds.includes(x.kind) && (hard || x.level === 'B1')).sort((a, b) => place(a) - place(b));

  const cs = new Set(topics.filter((x) => x.topic === 'cs').map((x) => x.id));
  const list = [...(csDue(used.filter((id) => cs.has(id)).length, used.length, csShare) ? fitting.filter((x) => cs.has(x.id)).slice(0, 1) : []), ...fitting.filter((x) => !cs.has(x.id))];
  const from = (page % Math.ceil(list.length / SHOWN)) * SHOWN;
  return list.slice(from, from + SHOWN);
}
