import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { scanPrivate, publishedTexts, history, authors, buildPrecache, stampWorker } from '../tools/release.mjs';
import { makeCode } from '../js/io/sync.js';

test('release refuses private data', () => {
  assert.equal(scanPrivate(['ad.soyad', 'ornek.com'].join('@')).length, 1);
  assert.equal(scanPrivate('https://script.google.com/macros/s/' + 'A'.repeat(30) + '/exec').length, 1);
  assert.equal(scanPrivate(`const KEY = '${'k'.repeat(32)}';`).length, 1);
  assert.equal(scanPrivate(['C:', 'Users', 'ad', 'proje'].join('\\')).length, 1);
  assert.equal(scanPrivate(['C:', 'Users', 'ad', 'proje'].join('/')).length, 1);
});

test('release refuses connection codes and keys in every form they take', () => {
  const key = 'k-_1'.repeat(8);
  const code = makeCode({ url: 'https://script.google.com/macros/s/' + 'A'.repeat(30) + '/exec', key });
  assert.equal(scanPrivate(`Bağlantı kodu: ${code}`).length, 1);
  assert.equal(scanPrivate(`const link = { url, key: '${key}' };`).length, 1);
  assert.equal(scanPrivate(`{"key":"${key}"}`).length, 1);
  assert.equal(scanPrivate(`{ apiKey: "${key}" }`).length, 1);
  assert.equal(scanPrivate(`fetch(url + '?x=${'AIza' + 'b'.repeat(35)}')`).length, 1);
  assert.equal(scanPrivate(`Anahtar: ${'AQ.' + 'c'.repeat(40)}`).length, 1, 'Google\'ın 2026\'dan beri verdiği biçim');
  assert.equal(scanPrivate(`KEY=${key}`).length, 1);
  assert.equal(scanPrivate(`https://ornek.test/x?a=1&key=${key}`).length, 1);
  assert.equal(scanPrivate(`const key = \`${key}\`;`).length, 1);
  assert.equal(scanPrivate(JSON.stringify({ body: JSON.stringify({ key }) })).length, 1);
  assert.equal(scanPrivate(Buffer.from(`KEY=${key}`, 'utf16le').toString('utf8')).length, 1, 'PowerShell çıktısı UTF-16 olabilir');
});

test('placeholders and reserved example addresses pass', () => {
  assert.deepEqual(scanPrivate("const KEY = '__KEY__';"), []);
  assert.deepEqual(scanPrivate('https://script.google.com/macros/s/…/exec ben@ornek.test x@kotu.example'), []);
  assert.deepEqual(scanPrivate('ask(link.url, { key: link.key }); const key = makeKey(); key={props.item.id}'), []);
  assert.deepEqual(scanPrivate(['ingilizce', 'localhost'].join('@') + ' ' + ['noreply', 'anthropic.com'].join('@')), []);
  assert.deepEqual(scanPrivate('npm install kokoro-js@1.2.1 @breezystack/lamejs@1.2.7 x@2.0.0-beta.3'), [], 'sürümlü paket adı mail adresi değildir');
});

test('this repository, its history included, may be published', async () => {
  const files = await Promise.all(publishedTexts('.').map(async (n) => scanPrivate(await readFile(n, 'utf8')).map((hit) => `${n}: ${hit}`)));
  assert.deepEqual(files.flat(), []);
  assert.deepEqual([...new Set(scanPrivate(history('.')))], []);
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

test('everything the first screen asks for opens without internet', async () => {
  const [page, style, manifest, list] = await Promise.all([...['index.html', 'css/app.css', 'manifest.webmanifest'].map((n) => readFile(n, 'utf8')), buildPrecache('.')]);
  const asked = [
    ...[...page.matchAll(/(?:href|src)="([^"#]+)"/g)].map((m) => m[1]),
    ...[...style.matchAll(/url\("?\.\.\/([^")]+)/g)].map((m) => m[1]),
    ...JSON.parse(manifest).icons.map((icon) => icon.src),
  ];
  for (const kind of ['.js', '.css', '.woff2', '.png']) assert.ok(asked.some((n) => n.endsWith(kind)), kind);
  assert.deepEqual(asked.filter((n) => !list.includes(`"${n}":`)), []);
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

test('every text that git would publish is checked, whatever its name or age', async () => {
  const repo = await mkdtemp(path.join(tmpdir(), 'depo-'));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@localhost', ...args], { cwd: repo, stdio: 'ignore' });
  const write = (name, text) => writeFile(path.join(repo, name), text);
  try {
    git('init');
    await write('.gitignore', '*.log\n');
    await write('düz.txt', 'metin');
    await write('çalışma notu.txt', 'metin');
    await write('resim.png', 'resim');
    await write('gizli.log', 'günlük');
    await write('silinen.txt', `key: '${'k'.repeat(32)}'`);
    git('add', '-A');
    git('commit', '-m', 'ilk');
    await rm(path.join(repo, 'silinen.txt'));
    await write('yeni dosya.txt', 'metin');
    assert.deepEqual(publishedTexts(repo).sort(), ['.gitignore', 'düz.txt', 'yeni dosya.txt', 'çalışma notu.txt'].sort());
    git('add', '-A');
    git('commit', '-m', 'silindi');
    assert.equal(scanPrivate(history(repo)).length, 2, 'eklenen ve silinen satır geçmişte durur');

    git('switch', '-c', 'yan');
    await write('yan.txt', 'yan iş');
    git('add', '-A');
    git('commit', '-m', 'yan');
    git('switch', '-');
    git('merge', '--no-ff', '--no-commit', 'yan');
    await write('düz.txt', `key: '${'m'.repeat(32)}'`); // yalnızca birleştirme commit'inde eklenen satır
    git('add', '-A');
    git('commit', '-m', 'birleştirme');
    assert.ok(history(repo).includes('m'.repeat(32)));

    git('switch', '-c', 'bırakılan');
    await write('bırakılan.txt', 'n'.repeat(32));
    git('add', '-A');
    git('commit', '-m', 'bırakılan iş');
    git('switch', '-');
    git('merge', '-s', 'ours', '-m', 'içeriği alınmadı', 'bırakılan');
    git('branch', '-D', 'bırakılan'); // geçmişte yine durur ve yayımlanır
    await write('resim.png', 'yeni resim');
    git('commit', '-am', `yalnızca resim ${'p'.repeat(32)}`);
    assert.ok(history(repo).includes('n'.repeat(32)), 'içeriği alınmayan dal');
    assert.ok(history(repo).includes('p'.repeat(32)), 'yalnızca resim değiştiren commit iletisi');

    assert.deepEqual(authors(repo), ['x@localhost']);
    git('switch', '-c', 'başkası');
    git('-c', 'user.email=dal@localhost', 'commit', '--allow-empty', '-m', 'başka adres');
    git('switch', '-');
    git('-c', 'user.email=etiket@localhost', 'tag', '-a', 's1', '-m', `etiket ${'t'.repeat(32)}`);
    assert.deepEqual(authors(repo).sort(), ['dal@localhost', 'etiket@localhost', 'x@localhost'], 'öbür dallar ve etiketler de yayımlanır');
    assert.ok(history(repo).includes('t'.repeat(32)), 'etiketin yazısı');
  } finally {
    await rm(repo, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); // Windows klasörü bir an kilitli tutabilir
  }
});
