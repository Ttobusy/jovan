// Re-renders the scroll film. Needs the dev server on :3000 and puppeteer-core and sharp.
//   node tools/film/render.mjs desktop|mobile|stills [worker] [workers]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { pathToFileURL } from 'node:url';
const pp = process.env.PUPPETEER_DIR ? pathToFileURL(path.join(process.env.PUPPETEER_DIR, 'node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js')).href : 'puppeteer-core';
const puppeteer = (await import(pp)).default;
// sharp packs the see-through pictures about a third smaller than the browser does.
const sharp = createRequire(process.env.PUPPETEER_DIR ? path.join(process.env.PUPPETEER_DIR, 'x.js') : import.meta.url)('sharp');
import { frameTable, INTRO, SIZES, STILLS } from './plan.mjs';

const [mode = 'desktop', worker = '0', workers = '1', only] = process.argv.slice(2);
const here = path.dirname(fileURLToPath(import.meta.url));
const out = process.env.OUT || path.join(here, '../../assets/film', mode === 'stills' ? '' : mode);
fs.mkdirSync(out, { recursive: true });

let jobs = [];
if (mode === 'stills') jobs = STILLS.map((s) => ({ name: s.name, w: s.w, h: s.h, p: s.p, still: s.cam, q: .74, open: 1 }));
else {
  const { w, h, q } = SIZES[mode];
  jobs = [...INTRO[mode].map((open, i) => ({ name: `i${String(i).padStart(3, '0')}`, p: 0, open })),
    ...frameTable(mode).map((p, i) => ({ name: `f${String(i).padStart(3, '0')}`, p, open: 1 }))].map((j) => ({ ...j, w, h, q }));
}
if (only === 'odd') jobs = jobs.filter((j) => j.name[0] === 'f' && +j.name.slice(1) % 2);
else if (only) jobs = jobs.filter((j) => only.split(',').includes(j.name));
jobs = jobs.filter((_, i) => i % Number(workers) === Number(worker));

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']
});
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('ERR', e.message));
page.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 900)));
await page.goto((process.env.BASE || 'http://localhost:3000') + '/offline.html', { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.evaluate(async () => {
  const { createFilm } = await import('/tools/film/scene.js');
  const c = document.createElement('canvas');
  const film = await createFilm(c, {});
  const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
  window.shoot = async ({ p, w, h, q, still, open }) => {
    const N = 8, STEP = 16, gl = film.renderer.getContext();
    film.resize(w, h, 1);
    const acc = new Float32Array(w * h * 4), px = new Uint8Array(w * h * 4);
    for (let s = 0; s < N; s++) {
      const a = halton(s + 1, 2) * Math.PI * 2, r = Math.sqrt(halton(s + 1, 3)), b = halton(s + 1, 5) * Math.PI * 2;
      film.render(p, { still, open, j: { lx: Math.cos(a) * r * .02, ly: Math.sin(a) * r * .02, px: halton(s + 1, 2) - .5, py: halton(s + 1, 3) - .5, kx: Math.cos(b) * r * .55, ky: Math.sin(b) * r * .55 } });
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      for (let i = 0; i < px.length; i++) acc[i] += px[i];
    }
    const o = document.createElement('canvas'); o.width = w; o.height = h;
    const g = o.getContext('2d'), img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, k = ((h - 1 - y) * w + x) * 4;
      const n = ((x * 12.9898 + y * 78.233) * 43758.5453 % 1 + 1) % 1 - .5; // breaks up banding in the dark
      // Averages are premultiplied; pictures store the plain colour and its cover.
      let al = acc[i + 3] / N; al = al < 120 ? Math.round(al / 4) * 4 : al < 244 ? Math.round(al / STEP) * STEP : al < 251 ? 247 : 255; // few levels, small files
      const cover = Math.max(acc[i + 3] / N / 255, .002);
      if (al < 4) { img.data[k + 3] = 0; continue; }
      for (let c = 0; c < 3; c++) img.data[k + c] = acc[i + c] / N / (al > 243 ? 1 : cover) + n;
      img.data[k + 3] = al;
    }
    g.putImageData(img, 0, 0);
    return o.toDataURL('image/png');
  };
});
const t0 = Date.now(); let bytes = 0;
for (const j of jobs) {
  const data = await sharp(Buffer.from((await page.evaluate((x) => window.shoot(x), j)).split(',')[1], 'base64')).webp({ quality: Math.round(j.q * 100), alphaQuality: 100, effort: 5 }).toBuffer();
  bytes += data.length; fs.writeFileSync(path.join(out, `${j.name}.webp`), data);
}
console.log(mode, worker, jobs.length, 'frames', (bytes / 1024 | 0) + ' KB', ((Date.now() - t0) / 1000).toFixed(0) + 's');
await browser.close();
