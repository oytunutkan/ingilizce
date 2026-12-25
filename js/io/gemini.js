// Gemini'ye kullanıcının kendi anahtarıyla sorar. Anahtar yalnızca Google'daki betikte durur (server/Code.gs), bu cihaza hiç gelmez.
import { ask, failure } from './sync.js';

/** Ücretsiz katmanın güncel Flash modeli (26 Aralık 2026). Google onu kaldırırsa aynı türün en yenisine sorulur. */
const MODELS = ['gemini-3.8-flash', 'gemini-flash-latest'];
const TIMEOUT_MS = 120_000; // düşünen model uzun metinde bir dakikayı aşabilir
const TRIAL = 'Reply with this JSON only: {"ok":true}';

/** Yapıştırılan metin bir anahtar olabilir mi? @param {string} text */
export const isAiKey = (text) => /^[\w.-]{20,200}$/.test(text);

/** Google'ın reddi: 'ai-limit' ücretsiz sınır doldu, 'ai-key' anahtar geçersiz, 'ai' öbürleri. */
function reasonOf(status, body) {
  if (status === 429) return 'ai-limit';
  if (status === 401 || status === 403 || (status === 400 && /api.?key/i.test(body))) return 'ai-key';
  return 'ai';
}

/** Cevabın metni; modelin düşündükleri atlanır. İstem engellendiyse ya da cevap okunamadıysa boştur. @param {string} body */
function textIn(body) {
  try {
    return JSON.parse(body).candidates[0].content.parts.filter((part) => !part.thought).map((part) => part.text ?? '').join('');
  } catch {
    return '';
  }
}

/**
 * İstemi Gemini'ye sorar. Cevap gelmezse `code`lu hata atar.
 * @param {import('./sync.js').Link} link @param {string} prompt @param {typeof fetch} [fetchFn]
 * @returns {Promise<string>}
 */
export async function askAi({ url, key }, prompt, fetchFn = (...args) => fetch(...args)) {
  const body = { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } };
  for (const model of MODELS) {
    const answer = await ask(fetchFn, url, { op: 'ai', key, model, body }, TIMEOUT_MS);
    if (answer.status === 404) continue;
    const text = answer.status === 200 && textIn(answer.body);
    if (!text) throw failure(reasonOf(answer.status, answer.body));
    return text;
  }
  throw failure('ai');
}

/**
 * Anahtarı Google tarafına koyar ve bir kez dener; reddedilirse geri alır ve 'ai-key' hatası atar. `null` duran anahtarı siler.
 * @param {import('./sync.js').Link} link @param {string|null} value @param {typeof fetch} [fetchFn]
 */
export async function setAiKey(link, value, fetchFn = (...args) => fetch(...args)) {
  const put = (value) => ask(fetchFn, link.url, { op: 'aikey', key: link.key, value });
  await put(value);
  if (!value) return;
  try {
    await askAi(link, TRIAL, fetchFn);
  } catch (error) {
    if (error.code !== 'ai-key') return; // sınır dolu ya da Gemini meşgul: anahtar doğru olabilir
    await put(null);
    throw error;
  }
}
