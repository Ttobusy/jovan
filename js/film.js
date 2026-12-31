// Plays the JOVAN film from the scroll position. Frames are ordinary WebP
// pictures (see tools/film), kept compressed in memory and decoded a few at a
// time, so weak phones never hold more than a dozen open pictures.
import { FRAMES } from './film-frames.js';
import { accentColour, createPainter, PIC } from './film-paint.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export function initFilm() {
  const film = document.querySelector('[data-film]');
  if (!film) return;
  const header = document.querySelector('.site-header');
  const live = document.documentElement.classList.contains('film-live');

  // The header sits on the film in the film's own colours, then returns to the theme.
  const watchHeader = () => header?.classList.toggle('on-film', film.getBoundingClientRect().bottom > 72);
  addEventListener('scroll', watchHeader, { passive: true });
  addEventListener('resize', watchHeader, { passive: true });
  watchHeader();
  if (!live) return;

  const stage = film.querySelector('.film-stage');
  const canvas = film.querySelector('canvas');
  let painter = createPainter(canvas);
  const ctx = painter ? null : canvas.getContext('2d'); // without WebGL the coral stays coral
  const poster = film.querySelector('.film-poster');
  const rail = [...film.querySelectorAll('[data-rail]')].map((el) => ({ el, from: +el.dataset.rail }));
  const scenes = [...film.querySelectorAll('[data-from]')].map((el) => ({ el, from: +el.dataset.from, to: +el.dataset.to, o: -1 }));
  const late = [...film.querySelectorAll('[data-at]')].map((el) => ({ el, at: +el.dataset.at }));

  const kind = innerWidth / innerHeight < .85 ? 'mobile' : 'desktop';
  const { p: table, intro, w, h } = FRAMES[kind];
  canvas.width = w; canvas.height = h;
  const url = (key) => `assets/film/${kind}/${key}.webp?v=3`;
  const key = (i) => `f${String(i).padStart(3, '0')}`;

  /* ── Download: the opening, then every 16th frame, then the gaps ── */
  const blobs = new Map(), open = new Map(), pending = new Set();
  const fetchFrame = async (k) => {
    if (blobs.has(k)) return;
    const res = await fetch(url(k));
    if (!res.ok) throw new Error(`Film frame ${k}: ${res.status}`);
    blobs.set(k, await res.blob());
  };
  const queue = [];
  const seen = new Set();
  // On slow or metered data every second picture is enough.
  const net = navigator.connection, thrifty = net && (net.saveData || /2g|3g/.test(net.effectiveType || ''));
  for (const step of thrifty ? [16, 8, 4, 2] : [16, 8, 4, 2, 1]) for (let i = 0; i < table.length; i += step) if (!seen.has(i)) { seen.add(i); queue.push(i); }
  async function download() {
    const worker = async () => {
      while (queue.length) {
        // Whatever the visitor is looking at now comes first.
        const near = queue.length > 1 ? queue.findIndex((i) => i % 4 === 0 && Math.abs(i - want) < 14) : -1;
        const [i] = queue.splice(Math.max(0, near), 1);
        await fetchFrame(key(i)).catch(() => null);
        dirty = true;
      }
    };
    await Promise.all(Array.from({ length: 5 }, worker));
  }

  const toPicture = (blob) => (painter ? createImageBitmap(blob, PIC) : createImageBitmap(blob));

  /* ── Decode a small window around the current frame ── */
  const KEEP = 14;
  const GLIDE = 3; // how quickly the film catches up with the scroll; lower is calmer
  function decode(k) {
    if (open.has(k) || pending.has(k) || !blobs.has(k)) return;
    pending.add(k);
    toPicture(blobs.get(k)).then((bmp) => {
      open.set(k, bmp); dirty = true;
    }).catch(() => null).finally(() => pending.delete(k));
  }
  function trim() {
    if (open.size <= KEEP) return;
    [...open.keys()].filter((k) => k[0] === 'f').sort((a, b) => Math.abs(+b.slice(1) - want) - Math.abs(+a.slice(1) - want))
      .slice(0, open.size - KEEP).forEach((k) => { open.get(k).close(); open.delete(k); });
  }

  let want = 0, at = 0, pos = 0, shown = '', dirty = true, target = 0, now = 0, last = 0, dir = 1, opening = true, raf = 0, visible = true;
  const nearest = (p) => { let lo = 0, hi = table.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (table[m] < p) lo = m + 1; else hi = m; } return lo && p - table[lo - 1] < table[lo] - p ? lo - 1 : lo; };
  // The same place as nearest(), but with the share of the way to the next frame.
  const place = (p) => { let i = nearest(p); if (table[i] > p) i--; if (i < 0) return 0; if (i >= table.length - 1) return table.length - 1; return i + (p - table[i]) / (table[i + 1] - table[i]); };
  function paint(k, next, mix = 0) {
    const id = mix ? `${k}+${mix.toFixed(2)}` : k;
    if (shown === id) return;
    if (painter) painter.draw(open.get(k), mix ? open.get(next) : null, mix);
    else { ctx.clearRect(0, 0, w, h); ctx.drawImage(open.get(k), 0, 0, w, h); }
    if (mix && !painter) { ctx.globalAlpha = mix; ctx.drawImage(open.get(next), 0, 0, w, h); ctx.globalAlpha = 1; }
    shown = id;
    canvas.classList.add('is-on'); poster.classList.remove('is-on');
  }
  if (painter) {
    painter.accent(accentColour());
    onPalette(() => { painter?.accent(accentColour()); shown = ''; dirty = true; wake(); });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); canvas.classList.remove('is-on'); poster.classList.add('is-on'); });
    canvas.addEventListener('webglcontextrestored', () => { painter = createPainter(canvas); painter?.accent(accentColour()); shown = ''; dirty = true; wake(); });
  }
  function showFrame() {
    for (const o of [0, dir, 2 * dir, 3 * dir, -dir, 4 * dir]) { const i = want + o; if (i >= 0 && i < table.length) decode(key(i)); }
    // Slow scrolling: blend into the next frame so the film never steps.
    const a = Math.floor(pos), part = clamp((pos - a - .3) / .4);
    const mix = part * part * (3 - 2 * part); // short blend: falling objects must not show twice
    if (open.has(key(a)) && (mix < .02 || open.has(key(a + 1)))) {
      paint(key(a), key(a + 1), mix < .02 ? 0 : mix); trim(); return;
    }
    let best = null, d = Infinity;
    for (const k of open.keys()) { if (k[0] !== 'f') continue; const g = Math.abs(+k.slice(1) - want); if (g < d) { d = g; best = k; } }
    if (d > 2) { // nothing close is open yet: reach for the closest one downloaded
      let b = null, bd = Infinity;
      for (const k of blobs.keys()) { if (k[0] !== 'f') continue; const g = Math.abs(+k.slice(1) - want); if (g < bd) { bd = g; b = k; } }
      if (b && bd < d) decode(b);
    }
    if (best) paint(best);
    trim();
  }

  function captions(p) {
    for (const s of scenes) {
      const f = .016;
      const a = s.from <= 0 ? 1 : clamp((p - s.from) / f), b = s.to >= 1 ? 1 : clamp((s.to - p) / f);
      const o = Math.min(a, b);
      if (o === s.o) continue;
      s.o = o;
      s.el.style.setProperty('--o', o.toFixed(3));
      s.el.style.setProperty('--y', `${((1 - a) * 46 - (1 - b) * 46).toFixed(1)}px`);
      s.el.classList.toggle('is-live', o > .5);
    }
    for (const l of late) l.el.classList.toggle('is-in', p >= l.at);
    let on = -1; rail.forEach((r, i) => { if (p >= r.from) on = i; });
    rail.forEach((r, i) => r.el.classList.toggle('is-now', i === on));
    film.style.setProperty('--film-p', p.toFixed(4));
    film.classList.toggle('is-ending', p > .87);
  }

  const measure = () => { const r = film.getBoundingClientRect(); target = clamp(-r.top / Math.max(1, r.height - innerHeight)); };
  function tick(t) {
    raf = 0;
    const dt = Math.min(.06, (t - last) / 1000 || .016); last = t;
    const gap = target - now;
    now = Math.abs(gap) < .0005 ? target : now + gap * (1 - Math.exp(-dt * GLIDE));
    if (gap) dir = gap > 0 ? 1 : -1;
    const i = nearest(now);
    if (i !== want) { want = i; dirty = true; }
    // While moving, follow the exact place; at rest, settle on one clean frame.
    at = place(now);
    const goal = now === target ? Math.round(at) : at;
    const step = Math.abs(goal - pos) > 1.5 ? goal : pos + (goal - pos) * (1 - Math.exp(-dt * 9));
    const rest = Math.abs(goal - step) < .01 && now === target;
    const to = rest ? goal : step;
    if (to !== pos) { pos = to; dirty = true; }
    if (!opening && (dirty || pending.size)) { dirty = false; showFrame(); }
    captions(now);
    if (visible && (now !== target || dirty || pending.size)) wake();
  }
  const wake = () => { if (!raf) raf = requestAnimationFrame(tick); };
  addEventListener('scroll', () => { measure(); if (target > .004) opening = false; wake(); }, { passive: true });
  addEventListener('resize', () => { measure(); dirty = true; wake(); }, { passive: true });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) { dirty = true; wake(); } }).observe(film);
  setInterval(() => { if (dirty && visible) wake(); }, 120); // picks up frames that finish downloading while still

  // A caption that has keyboard focus must be on screen.
  film.addEventListener('focusin', (e) => {
    const s = scenes.find((x) => x.el.contains(e.target));
    if (!s || s.o > .5) return;
    const mid = s.from <= 0 ? 0 : s.to >= 1 ? 1 : (s.from + s.to) / 2;
    scrollTo({ top: film.offsetTop + mid * (film.offsetHeight - innerHeight), behavior: 'instant' });
    measure(); now = target; pos = nearest(now); dirty = true; captions(now); wake();
  });

  // The picture leans a little toward the pointer.
  if (matchMedia('(pointer: fine)').matches) {
    film.addEventListener('pointermove', (e) => {
      stage.style.setProperty('--mx', ((e.clientX / innerWidth - .5) * -14).toFixed(1) + 'px');
      stage.style.setProperty('--my', ((e.clientY / innerHeight - .5) * -8).toFixed(1) + 'px');
    }, { passive: true });
  }

  /* ── Opening: the lights come up on the ring ── */
  async function play() {
    const keys = Array.from({ length: intro }, (_, i) => `i${String(i).padStart(3, '0')}`);
    const late = new Promise((ok) => setTimeout(ok, 1800, 'late'));
    const ready = Promise.all([...keys, key(0)].map(async (k) => { await fetchFrame(k); open.set(k, await toPicture(blobs.get(k))); })).then(() => 'ready', () => 'late');
    if (scrollY > 8 || await Promise.race([ready, late]) === 'late' || !opening) { poster.classList.add('is-on'); return; }
    await new Promise((done) => {
      const t0 = performance.now();
      const step = (t) => {
        const i = Math.floor((t - t0) / 1900 * intro);
        if (!opening || i >= intro) return done();
        paint(keys[Math.max(0, i)]); requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    keys.forEach((k) => { open.get(k)?.close(); open.delete(k); blobs.delete(k); });
  }
  measure(); now = target; want = nearest(now); pos = want; captions(now);
  play().catch(() => poster.classList.add('is-on')).finally(() => {
    opening = false; dirty = true; wake(); download();
  });
}

/** Runs fn whenever the palette changes, wherever it was changed from. */
export function onPalette(fn) {
  let raf = 0, was = accentColour().join();
  // Scrolling and menus also touch the root element; only a new colour counts.
  const check = () => { const c = accentColour().join(); if (c !== was) { was = c; fn(); } };
  new MutationObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(check); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style'] });
}

/** Film stills on other pages: repaint their coral parts in the palette's accent. */
export function initStills() {
  const live = document.documentElement.classList.contains('film-live');
  const pics = [...document.querySelectorAll('img[src*="assets/film/"]')]
    .filter((img) => !live || !img.matches('.film-still, .film-poster img')) // hidden while the film itself plays
    .map((img) => {
      // A phone may be using the <source> picture rather than the img one.
      const alt = img.closest('picture')?.querySelector('source');
      return { img, alt, media: alt?.media, src: img.src, wide: alt && matchMedia(alt.media).matches ? new URL(alt.srcset, location.href).href : img.src, made: '' };
    });
  const open = !live && document.querySelector('.film-open'); // its picture is a CSS background
  if (!pics.length) return;
  if (open) for (const pic of pics) pic.first = !!pic.img.closest('.film-poster');
  let painter, canvas, run = 0;
  const paint = async () => {
    const me = ++run, colour = accentColour();
    for (const pic of pics) {
      if (colour.join() === '224,122,85') { if (pic.made) { pic.img.src = pic.src; if (pic.alt) pic.alt.media = pic.media; if (pic.first) open.style.removeProperty('background-image'); URL.revokeObjectURL(pic.made); pic.made = ''; } continue; }
      if (!painter) { canvas = document.createElement('canvas'); painter = createPainter(canvas); if (!painter) return; }
      const bmp = await createImageBitmap(await (await fetch(pic.wide)).blob(), PIC);
      if (me !== run) return;
      canvas.width = bmp.width; canvas.height = bmp.height;
      painter.accent(colour); painter.draw(bmp);
      const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/webp', .85));
      if (me !== run || !blob) return;
      const old = pic.made; pic.made = URL.createObjectURL(blob); if (pic.alt) pic.alt.media = 'not all'; pic.img.src = pic.made;
      if (pic.first) open.style.setProperty('background-image', `url("${pic.made}")`, 'important');
      if (old) URL.revokeObjectURL(old);
    }
  };
  const safe = () => paint().catch(() => null); // the original picture stays
  if ('requestIdleCallback' in window) requestIdleCallback(safe, { timeout: 1500 }); else setTimeout(safe, 300);
  onPalette(safe);
}

/** Sections marked data-scrub get --p (0 to 1) as they cross the screen. */
export function initScrub() {
  const els = [...document.querySelectorAll('[data-scrub]')];
  if (!els.length) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('lite-mode')) {
    els.forEach((el) => el.style.setProperty('--p', '1')); return;
  }
  const near = new Set(); let raf = 0;
  const run = () => {
    raf = 0;
    const boxes = [...near].map((el) => [el, el.getBoundingClientRect()]);
    for (const [el, r] of boxes) {
      const end = +(el.dataset.scrub || .35); // finished when the top reaches this share of the screen
      el.style.setProperty('--p', clamp((innerHeight - r.top) / (innerHeight * (1 - end))).toFixed(3));
      el.style.setProperty('--through', clamp((innerHeight - r.top) / (innerHeight + r.height)).toFixed(3));
    }
  };
  const ask = () => { if (!raf) raf = requestAnimationFrame(run); };
  const io = new IntersectionObserver((es) => { es.forEach((e) => (e.isIntersecting ? near.add(e.target) : near.delete(e.target))); ask(); }, { rootMargin: '20% 0px' });
  els.forEach((el) => io.observe(el));
  addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask, { passive: true });
}
