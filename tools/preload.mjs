// Lists each page's modules in its <head>, so the browser fetches them all at
// once instead of discovering them one import at a time. Run after changing
// imports: node tools/preload.mjs
import fs from 'node:fs';
import path from 'node:path';
const root = new URL('..', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, root), 'utf8');
const graph = (file, seen = new Set()) => {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const [, dep] of read(file).matchAll(/^\s*(?:import|export)\b[^;]*?from\s*['"](\.[^'"]+)['"]|^\s*import\s*['"](\.[^'"]+)['"]/gm)) if (dep) graph(path.posix.join(path.posix.dirname(file), dep), seen);
  return seen;
};
const START = '  <!-- modules -->\n', END = '  <!-- /modules -->\n';
for (const page of fs.readdirSync(root).filter((f) => f.endsWith('.html'))) {
  let html = read(page).replace(/\r\n/g, '\n');
  const entries = [...html.matchAll(/<script type="module" src="([^"]+)"/g)].map((m) => m[1]);
  const at = html.indexOf(START);
  if (at >= 0) html = html.slice(0, at) + html.slice(html.indexOf(END) + END.length);
  if (!entries.length) continue;
  const files = new Set(); entries.forEach((e) => graph(e, files));
  const links = [...files].map((f) => `  <link rel="modulepreload" href="${f}">\n`).join('');
  fs.writeFileSync(new URL(page, root), html.replace('</head>', START + links + END + '</head>'));
  console.log(page, files.size);
}
