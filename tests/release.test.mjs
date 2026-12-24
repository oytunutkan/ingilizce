import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { scanPrivate, buildPrecache, stampWorker } from '../tools/release.mjs';

test('release refuses private data', () => {
  assert.equal(scanPrivate(['ad.soyad', 'ornek.com'].join('@')).length, 1);
  assert.equal(scanPrivate('https://script.google.com/macros/s/' + 'A'.repeat(30) + '/exec').length, 1);
  assert.equal(scanPrivate(`const KEY = '${'k'.repeat(32)}';`).length, 1);
  assert.equal(scanPrivate(['C:', 'Users', 'ad', 'proje'].join('\\')).length, 1);
  assert.equal(scanPrivate(['C:', 'Users', 'ad', 'proje'].join('/')).length, 1);
});

test('placeholders and reserved example addresses pass', () => {
  assert.deepEqual(scanPrivate("const KEY = '__KEY__';"), []);
  assert.deepEqual(scanPrivate('https://script.google.com/macros/s/…/exec ben@ornek.test x@kotu.example'), []);
  assert.deepEqual(scanPrivate(['ingilizce', 'localhost'].join('@') + ' ' + ['noreply', 'anthropic.com'].join('@')), []);
});

let root;
const put = async (name, text) => {
  await mkdir(path.dirname(path.join(root, name)), { recursive: true });
  await writeFile(path.join(root, name), text);
};
let round = 0;
const read = async () => { // üretilen metni gerçek bir modül olarak okur
  const file = path.join(root, `cikti-${++round}.mjs`);
  await writeFile(file, await buildPrecache(root));
  return import(pathToFileURL(file).href);
};
before(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'surum-'));
  await put('index.html', '<p>1</p>');
  await put('manifest.webmanifest', '{}');
  await put('js/main.js', 'let a;');
  await put('js/core/dates.js', 'let b;');
  await put('css/app.css', 'p{}');
  await put('content/say.json', '[]');
  await put('content/audio/l1.mp3', 'ses');
  await put('server/Code.gs', 'kod');
  await put('server/KURULUM.md', 'belge');
  await put('tests/x.test.mjs', 'test');
  await put('tools/serve.mjs', 'araç');
  await put('package.json', '{}');
});
after(() => rm(root, { recursive: true, force: true }));

test('the list holds what the app needs, sound apart, nothing else', async () => {
  const { FILES, AUDIO } = await read();
  assert.deepEqual(Object.keys(FILES).sort(), ['content/say.json', 'css/app.css', 'index.html', 'js/core/dates.js', 'js/main.js', 'manifest.webmanifest', 'server/Code.gs']);
  assert.deepEqual(Object.keys(AUDIO), ['content/audio/l1.mp3']);
});

test('the version follows the contents, only changed files get a new mark', async () => {
  const one = await read();
  assert.equal((await read()).VERSION, one.VERSION);
  await put('js/main.js', 'let a = 2;');
  const two = await read();
  assert.notEqual(two.VERSION, one.VERSION);
  assert.notEqual(two.FILES['js/main.js'], one.FILES['js/main.js']);
  assert.equal(two.FILES['css/app.css'], one.FILES['css/app.css']);
  await put('content/audio/l1.mp3', 'yeni ses');
  assert.notEqual((await read()).VERSION, two.VERSION);
});

test('the worker file changes with each version, so every browser notices it', () => {
  const source = '// sürüm: geliştirme\nkod();\n';
  const one = stampWorker(source, "export const VERSION = 'abc';");
  assert.equal(one, '// sürüm: abc\nkod();\n');
  assert.equal(stampWorker(one, "export const VERSION = 'def';"), '// sürüm: def\nkod();\n');
  assert.throws(() => stampWorker('kod();', "export const VERSION = 'abc';"), /sürüm/);
});
