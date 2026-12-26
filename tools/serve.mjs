// Geliştirme ve testler için küçük dosya sunucusu.
import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { sliceRange } from '../js/io/sw-rules.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

const isWave = (body) => body.subarray(0, 4).toString() === 'RIFF';

/**
 * @param {{root: string, port?: number, virtual?: Record<string, string|Buffer>}} options
 *   `virtual`: yol → içerik; diskteki dosyalardan önce bakılır, sonradan değiştirilebilir. Testlerin mp3 adlı wav sesleri kendi türüyle verilir, WebKit yoksa çalmaz.
 * @returns {Promise<{url: string, close(): Promise<void>}>}
 */
export async function startServer({ root, port = 0, virtual = {} }) {
  const base = path.resolve(root);

  const server = http.createServer(async (req, res) => {
    const send = (status, type, data) => {
      const body = Buffer.from(data);
      const asked = status === 200 && req.headers.range;
      const range = asked && sliceRange(asked, body.length);
      const part = asked ? (range ? body.subarray(range.start, range.end + 1) : Buffer.alloc(0)) : body;
      res.writeHead(asked ? (range ? 206 : 416) : status, {
        'content-type': isWave(body) ? TYPES['.wav'] : type,
        'content-length': part.length,
        'cache-control': 'no-store',
        'accept-ranges': 'bytes', // tarayıcı yoksa sesi ileri geri alamaz
        ...(asked && { 'content-range': range ? `bytes ${range.start}-${range.end}/${body.length}` : `bytes */${body.length}` }),
      });
      res.end(part);
    };
    try {
      let name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).slice(1);
      if (name === '' || name.endsWith('/')) name += 'index.html';
      const type = TYPES[path.extname(name)] ?? 'application/octet-stream';
      if (Object.hasOwn(virtual, name)) return send(200, type, virtual[name]);
      const file = path.resolve(base, name);
      if (!file.startsWith(base + path.sep)) return send(404, TYPES['.html'], 'Bulunamadı');
      send(200, type, await readFile(file));
    } catch {
      send(404, TYPES['.html'], 'Bulunamadı');
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return {
    url: `http://localhost:${server.address().port}`,
    close: () => new Promise((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    }),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url } = await startServer({ root: '.', port: Number(process.argv[2] ?? 8080) });
  console.log(`Uygulama: ${url}`);
}
