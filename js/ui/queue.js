// Bugünün kart kuyruğu; Bugün ve Kartlar ekranları paylaşır.
import { startFrom } from '../core/level.js';
import { buildQueue, cardsFrom, userWordsFrom } from '../core/srs.js';

const filled = (word = {}) => Object.fromEntries(Object.entries(word).filter(([, value]) => value));

/** @param {any} ctx @param {{day: string, extra?: number}} options */
export async function cardQueue(ctx, { day, extra }) {
  const cards = cardsFrom(ctx.events);
  const own = userWordsFrom(ctx.events);
  const order = await ctx.content.loadOrder();
  const known = new Set([...Object.values(order).flat(), ...own.keys()]);
  for (const w of cards.keys()) if (!known.has(w)) cards.delete(w); // listeden çıkmış kelimenin metni yok
  const queue = buildQueue({
    cards, day, extra, order,
    newPerDay: ctx.settings.newPerDay,
    ...(startFrom(ctx.events) ?? { start: 'N2', mixNawl: false }),
    userWords: [...own.keys()],
  });
  /** Kelimenin metni: listede yazan, üstüne kullanıcının eklediği ve düzelttiği. @param {string} w */
  const read = async (w) => ({ w, pos: '', ex: '', col: null, ...await ctx.content.loadWord(w), ...filled(own.get(w)), ...cards.get(w)?.fix });
  return { ...queue, cards, read };
}
