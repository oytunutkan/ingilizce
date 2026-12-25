import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { KEY, loadScript, fetchTo } from './_gas.mjs';
import { askAi, isAiKey, setAiKey } from '../js/io/gemini.js';

const LINK = { url: 'https://script.google.com/macros/s/ABC/exec', key: KEY };
const AI_KEY = 'AQ.Ab8RN6-test_key-0123456789';
let gas;
beforeEach(() => {
  gas = loadScript();
  gas.kur();
  gas.post({ op: 'aikey', key: KEY, value: AI_KEY });
});
const answer = (...parts) => ({ candidates: [{ content: { parts }, finishReason: 'STOP' }] });
const ask = (prompt = 'Hello') => askAi(LINK, prompt, fetchTo(gas));
const reason = (work) => work.then(() => null, (error) => error.code);

test('the answer is the text of all its parts, without the thinking', async () => {
  gas.reply(200, answer({ text: 'plan', thought: true }, { text: '{"v":' }, { text: '1}' }));
  assert.equal(await ask('Fix this.'), '{"v":1}');
  const { url, options } = gas.state.fetched.at(-1);
  assert.ok(url.endsWith('/models/gemini-3.8-flash:generateContent'));
  assert.deepEqual(JSON.parse(options.payload), { contents: [{ role: 'user', parts: [{ text: 'Fix this.' }] }], generationConfig: { responseMimeType: 'application/json' } });
});

test('when Google drops the model, the newest one of its kind answers', async () => {
  gas.reply(({ url }) => (url.includes('gemini-3.8-flash') ? { status: 404, body: { error: { status: 'NOT_FOUND' } } } : { status: 200, body: answer({ text: '{}' }) }));
  assert.equal(await ask(), '{}');
  assert.ok(gas.state.fetched.at(-1).url.endsWith('/models/gemini-flash-latest:generateContent'));
  gas.reply(404, {});
  assert.equal(await reason(ask()), 'ai');
});

test('a used-up limit, a refused key and a busy Google are told apart', async () => {
  const wrong = { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } };
  const abroad = { error: { code: 400, message: 'User location is not supported for the API use.', status: 'FAILED_PRECONDITION' } };
  const cases = [[429, {}, 'ai-limit'], [400, wrong, 'ai-key'], [401, {}, 'ai-key'], [403, {}, 'ai-key'], [400, abroad, 'ai'], [500, 'sorun', 'ai'], [503, {}, 'ai'],
    [200, { promptFeedback: { blockReason: 'OTHER' } }, 'ai'], [200, answer(), 'ai'], [200, '<html>', 'ai']];
  for (const [status, body, expected] of cases) {
    gas.reply(status, body);
    assert.equal(await reason(ask()), expected, `${status} ${JSON.stringify(body)}`);
  }
  gas.post({ op: 'aikey', key: KEY, value: null });
  assert.equal(await reason(ask()), 'ai-none');
  assert.equal(await reason(askAi(LINK, 'x', async () => { throw new TypeError('Failed to fetch'); })), 'offline');
});

const hasKey = () => gas.post({ op: 'sync', key: KEY, dev: 'pc1', since: 0, events: [] }).ai;

test('a new key is tried once; a refused one is taken back, a busy moment does not matter', async () => {
  await setAiKey(LINK, null, fetchTo(gas));
  assert.deepEqual([hasKey(), gas.state.fetched.length], [false, 0]);
  gas.reply(200, answer({ text: '{"ok":true}' }));
  await setAiKey(LINK, 'AQ.another-key-0123456789', fetchTo(gas));
  assert.deepEqual([hasKey(), gas.state.fetched.map((x) => x.options.headers['x-goog-api-key'])], [true, ['AQ.another-key-0123456789']]);
  gas.reply(401, {});
  assert.equal(await reason(setAiKey(LINK, AI_KEY, fetchTo(gas))), 'ai-key');
  assert.equal(hasKey(), false);
  gas.reply(429, {});
  await setAiKey(LINK, AI_KEY, fetchTo(gas));
  assert.equal(hasKey(), true);
});

test('a pasted text is taken for a key only if it can be one', () => {
  assert.deepEqual(['AQ.Ab8RN6-test_key-0123456789', 'AIza' + 'b'.repeat(35), '', 'AQ.short', 'iki ayrı kelime burada duruyor', 'https://generativelanguage.googleapis.com/v1beta'].map(isAiKey), [true, true, false, false, false, false]);
});
