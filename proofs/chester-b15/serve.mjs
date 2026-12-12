import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { shell } from './shell.mjs';

const root = '/b15-proof/';
const assets = new Map([['', ['text/html', shell()]]]);
for (const file of ['worker.mjs', 'storage.mjs', 'proof.mjs', 'shell.mjs', 'manifest.webmanifest']) {
  const type = file.endsWith('.mjs') ? 'text/javascript' : 'application/manifest+json';
  assets.set(file, [type, readFileSync(new URL(file, import.meta.url))]);
}
export function lab() {
  return createServer((req, res) => {
    const item = req.method === 'GET' && req.url.startsWith(root) && assets.get(req.url.slice(root.length));
    res.writeHead(item ? 200 : 404, {
      'Content-Type': (item?.[0] || 'text/plain') + '; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(item ? item[1] : 'Not a demo asset');
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  lab().listen(38415, '127.0.0.1', () => console.log('http://127.0.0.1:38415' + root));
}
