// Zero-dependency static server for local preview: node tools/dev-server.mjs
// The API routes are not served here - use `vercel dev` for checkout/AI/payouts.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const port = Number(process.env.PORT || 3000);
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8', '.sql': 'text/plain; charset=utf-8'
};

http.createServer((req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch { res.writeHead(400).end('Bad request'); return; }
  if (pathname.startsWith('/s/')) { res.writeHead(302, { location: `/store.html?slug=${encodeURIComponent(pathname.slice(3))}&via=link` }).end(); return; }
  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = path.normalize(path.join(root, pathname));
  if (!file.startsWith(root)) { res.writeHead(403).end('Forbidden'); return; }

  fs.readFile(file, (err, data) => {
    if (err) {
      // Pretty 404 for navigation, plain text for assets.
      const fallback = path.join(root, '404.html');
      fs.readFile(fallback, (e2, html) => {
        res.writeHead(404, { 'content-type': e2 ? 'text/plain' : 'text/html; charset=utf-8' });
        res.end(e2 ? 'Not found' : html);
      });
      return;
    }
    res.writeHead(200, {
      'content-type': types[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    });
    res.end(data);
  });
}).listen(port, () => console.log(`JOVAN dev server: http://localhost:${port}`));
