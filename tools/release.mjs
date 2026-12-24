// Yayından önceki son adım: denetler, sonra internetsiz açılışın dosya listesini (precache.js) yazar.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLISHED = ['index.html', 'manifest.webmanifest', 'css', 'icons', 'js', 'content', 'server/Code.gs'];
const AUDIO_DIR = 'content/audio/';
const BINARY = /\.(png|mp3|wav|woff2)$/;
const COMMITTER = 'ingilizce@localhost';

/** Herkese açık depoya girmemesi gereken parçalar. @param {string} text @returns {string[]} */
export function scanPrivate(text) {
  const mails = (text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? [])
    .filter((m) => !/\.(test|example)$/.test(m) && !m.endsWith('@anthropic.com'));
  const scripts = text.match(/script\.google\.com\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]{20,}/g) ?? [];
  const keys = text.match(/KEY\s*=\s*['"][A-Za-z0-9]{20,}['"]/g) ?? [];
  const folders = text.match(/[A-Z]:[\\/]+Users[\\/]+[^\\/\s'"]+/g) ?? [];
  return [...mails, ...scripts, ...keys, ...folders];
}

async function walk(root, name) {
  const full = path.join(root, name);
  if (!existsSync(full)) return [];
  const entries = await readdir(full, { withFileTypes: true }).catch(() => null);
  if (!entries) return [name];
  return (await Promise.all(entries.map((e) => walk(root, `${name}/${e.name}`)))).flat();
}

const digest = (data, length) => createHash('sha256').update(data).digest('hex').slice(0, length);

/** `precache.js` metni: yol → içerikten türeyen işaret. Sesler ayrı durur, arka planda iner. @param {string} root @returns {Promise<string>} */
export async function buildPrecache(root) {
  const names = (await Promise.all(PUBLISHED.map((p) => walk(root, p)))).flat().sort();
  const marks = await Promise.all(names.map(async (n) => [n, digest(await readFile(path.join(root, n)), 12)]));
  const isAudio = ([n]) => n.startsWith(AUDIO_DIR);
  const show = (list) => JSON.stringify(Object.fromEntries(list), null, 1);
  return [
    '// Bu dosyayı `npm run release` yazar.',
    `export const VERSION = '${digest(JSON.stringify(marks), 8)}';`,
    `export const FILES = ${show(marks.filter((m) => !isAudio(m)))};`,
    `export const AUDIO = ${show(marks.filter(isAudio))};`,
    '',
  ].join('\n');
}

/** Tarayıcı yeni sürümü `sw.js`in değişmesinden anlar; bu yüzden sürüm onun ilk satırına da yazılır. */
export function stampWorker(source, precache) {
  const first = /^\/\/ sürüm: .*$/m;
  if (!first.test(source)) throw new Error('sw.js içinde "// sürüm:" satırı yok');
  return source.replace(first, `// sürüm: ${/VERSION = '(\w+)'/.exec(precache)[1]}`);
}

async function release() {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).split('\n').filter(Boolean);
  const node = (...args) => execFileSync(process.execPath, args, { stdio: ['ignore', 'ignore', 'inherit'] });
  const problems = [];
  const step = async (label, work) => {
    try {
      const found = await work();
      if (found?.length) problems.push(`${label}:\n  ${found.join('\n  ')}`);
      else console.log(`tamam  ${label}`);
    } catch (error) {
      problems.push(`${label}: ${error.message}`);
    }
  };

  const tests = (await readdir('tests')).filter((n) => n.endsWith('.test.mjs')).map((n) => `tests/${n}`);
  await step('testler', () => { node('--test', ...tests); });
  if (existsSync('tools/check-content.mjs')) await step('içerik', () => { node('tools/check-content.mjs'); });
  await step('kişisel veri', async () => {
    const files = git('ls-files', '-co', '--exclude-standard').filter((n) => !BINARY.test(n) && existsSync(n));
    return (await Promise.all(files.map(async (n) => scanPrivate(await readFile(n, 'utf8')).map((hit) => `${n}: ${hit}`)))).flat();
  });
  await step('commit adresleri', () => [...new Set(git('log', '--format=%ae%n%ce'))].filter((a) => a !== COMMITTER));

  if (problems.length) {
    console.error(`\nYayın hazır değil.\n${problems.join('\n')}`);
    process.exit(1);
  }
  const precache = await buildPrecache('.');
  await writeFile('precache.js', precache);
  await writeFile('sw.js', stampWorker(await readFile('sw.js', 'utf8'), precache));
  console.log(`Sürüm ${/VERSION = '(\w+)'/.exec(precache)[1]} hazır.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await release();
