// Premium motion layer (see DESIGN.md addendum). Motion is always on;
// the only gate is the visitor's prefers-reduced-motion setting.
// Animates transform/opacity/stroke-dashoffset only. No-ops on touch
// for pointer-driven extras. Safe to call on every page.

const reduceMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Ease a real count from 0 to its value over 1.4s (used for live proof). */
export function animateCount(el, value, suffix = '') {
  if (!el) return;
  const target = Number(value) || 0;
  if (reduceMotion() || target <= 0) { el.textContent = `${target}${suffix}`; return; }
  const start = performance.now();
  const tick = (now) => {
    const t = Math.min(1, (now - start) / 1400);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = `${Math.round(target * eased)}${suffix}`;
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function initReveals() {
  const els = [...document.querySelectorAll('[data-reveal]')];
  const reveal = () => {
    if (reduceMotion() || !('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('in-view'));
      return null;
    }
    document.documentElement.classList.add('motion-ready');
    // Sibling stagger: groups marked data-reveal-group rise 70ms apart (max 12).
    document.querySelectorAll('[data-reveal-group]').forEach((group) => {
      [...group.children].slice(0, 12).forEach((child, i) => {
        child.style.setProperty('--reveal-delay', `${Math.min(i, 11) * 70}ms`);
      });
    });
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) { entry.target.classList.add('in-view'); io.unobserve(entry.target); }
      }
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    els.forEach((el) => io.observe(el));
    return io;
  };
  reveal();
  // Loop dividers / any draw-on-view SVG draws its brass line when it enters.
  const drawables = document.querySelectorAll('.loop-divider, .draw-on-view');
  if (drawables.length) {
    if (reduceMotion() || !('IntersectionObserver' in window)) {
      drawables.forEach((d) => d.classList.add('in-view'));
    } else {
      const dio = new IntersectionObserver((entries) => {
        for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in-view'); dio.unobserve(e.target); }
      }, { threshold: 0.25 });
      drawables.forEach((d) => dio.observe(d));
    }
  }
}

function initScrollChrome() {
  // Brass scroll-progress hairline (landing and long pages) + header shadow.
  let bar = document.querySelector('.scroll-progress');
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'scroll-progress';
    bar.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bar);
  }
  const header = document.querySelector('.site-header');
  let ticking = false;
  const update = () => {
    ticking = false;
    const max = document.documentElement.scrollHeight - innerHeight;
    const p = max > 0 ? Math.min(1, scrollY / max) : 0;
    bar.style.transform = `scaleX(${p})`;
    header?.classList.toggle('is-scrolled', scrollY > 8);
    // Hero chats drift up slightly slower than the scroll (depth, not hijack).
    const chats = document.querySelector('.hero-chats');
    if (chats && !reduceMotion() && scrollY < innerHeight) {
      chats.style.transform = `translateY(${scrollY * 0.08}px)`;
    }
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener('resize', update, { passive: true });
  update();
}

function finePointer() {
  return matchMedia('(pointer: fine)').matches && !reduceMotion();
}

function initCursorRing() {
  if (!finePointer()) return;
  const ring = document.createElement('div');
  ring.className = 'cursor-ring';
  ring.setAttribute('aria-hidden', 'true');
  document.body.appendChild(ring);
  let x = -100, y = -100, rx = -100, ry = -100, shown = false;
  addEventListener('pointermove', (e) => {
    x = e.clientX; y = e.clientY;
    if (!shown) { shown = true; rx = x; ry = y; ring.classList.add('is-on'); }
    const target = e.target.closest?.('.product-card, .store-card, .shop-card');
    const label = target ? 'View' : '';
    if (label) { ring.classList.add('is-label'); ring.dataset.label = label; }
    else ring.classList.remove('is-label');
    // Native cursor returns inside form fields.
    const inField = e.target.closest?.('input, select, textarea');
    ring.style.opacity = inField ? '0' : '';
  }, { passive: true });
  (function follow() {
    rx += (x - rx) * 0.22; ry += (y - ry) * 0.22;
    ring.style.transform = `translate(${rx}px, ${ry}px) translate(-50%, -50%)`;
    requestAnimationFrame(follow);
  })();
}

function initTiltAndMagnet() {
  if (!finePointer()) return;
  // Delegated so cards painted after async loads still tilt.
  // Gentle tilt toward the cursor (max ~3deg); magnetic pull on large
  // buttons (max 6px). Both settle back on leave.
  let active = null;
  const clear = () => { if (active) { active.style.transform = ''; active = null; } };
  addEventListener('pointermove', (e) => {
    const card = e.target.closest?.('.page-home .store-card, .page-home .product-card, .shop-card, .market-row .store-card');
    const btn = e.target.closest?.('.hero-actions .btn, .cta-band .btn');
    const el = card || btn;
    if (!el) { clear(); return; }
    if (active && active !== el) clear();
    active = el;
    const r = el.getBoundingClientRect();
    if (btn && !card) {
      const dx = (e.clientX - (r.left + r.width / 2)) / r.width;
      const dy = (e.clientY - (r.top + r.height / 2)) / r.height;
      el.style.transform = `translate(${(dx * 6).toFixed(1)}px, ${(dy * 4 - 1).toFixed(1)}px)`;
    } else {
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      el.style.transform = `translateY(-3px) perspective(800px) rotateX(${(-py * 3).toFixed(2)}deg) rotateY(${(px * 3).toFixed(2)}deg)`;
    }
  }, { passive: true });
  addEventListener('pointerdown', clear, { passive: true });
  document.addEventListener('pointerleave', clear);
}

function initLegalStory() {
  const prose = document.querySelector('main article.prose');
  if (!prose) return;
  const file = (location.pathname.split('/').pop() || '').toLowerCase();
  const map = {
    'terms.html': { n: '12', label: 'The handshake', art: '<path class="draw-path" pathLength="1" d="M30 90 C60 70 90 70 120 90 L150 90 C180 70 210 70 240 90" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linecap="round"/><path class="draw-path" pathLength="1" d="M120 90 L150 90" fill="none" stroke="var(--gold)" stroke-width="2"/><circle cx="135" cy="90" r="4" fill="var(--gold)"/>' },
    'privacy.html': { n: '13', label: 'The lockbox', art: '<rect x="90" y="50" width="90" height="70" rx="6" fill="none" stroke="var(--ink)" stroke-width="2"/><path class="draw-path" pathLength="1" d="M115 50 L115 35 C115 15 155 15 155 35 L155 50" fill="none" stroke="var(--ink)" stroke-width="2"/><circle cx="135" cy="85" r="5" fill="none" stroke="var(--gold)" stroke-width="2"/><path d="M135 90 v10" stroke="var(--gold)" stroke-width="2"/>' },
    'vendor-agreement.html': { n: '14', label: 'The stall lease', art: '<path class="draw-path" pathLength="1" d="M60 120 L60 70 L135 45 L210 70 L210 120" fill="none" stroke="var(--ink)" stroke-width="2"/><path class="draw-path" pathLength="1" d="M50 70 L220 70" stroke="var(--terracotta)" stroke-width="3" stroke-linecap="round"/><path d="M95 120 L95 90 L125 90 L125 120 M145 85 h40 v20 h-40 z" fill="none" stroke="var(--ink-muted)" stroke-width="1.5"/>' },
    'refunds.html': { n: '15', label: 'The return path', art: '<path class="draw-path" pathLength="1" d="M40 100 C90 60 150 60 200 100" fill="none" stroke="var(--gold)" stroke-width="2" stroke-linecap="round"/><path d="M200 100 l-10 -2 l4 10 z" fill="var(--gold)"/><rect x="105" y="62" width="30" height="22" rx="3" fill="none" stroke="var(--ink)" stroke-width="1.5"/><path d="M120 62 v-8" stroke="var(--ink)" stroke-width="1.5"/>' },
    'acceptable-use.html': { n: '16', label: 'The market rules', art: '<path class="draw-path" pathLength="1" d="M80 130 L80 60 L190 60 L190 130" fill="none" stroke="var(--ink)" stroke-width="2"/><path d="M75 60 L195 60" stroke="var(--terracotta)" stroke-width="3"/><circle cx="135" cy="95" r="18" fill="none" stroke="var(--rust)" stroke-width="1.8"/><path d="M123 83 L147 107 M147 83 L123 107" stroke="var(--rust)" stroke-width="1.8"/>' },
    'cookies.html': { n: '17', label: 'The jar', art: '<path class="draw-path" pathLength="1" d="M100 55 L100 45 L170 45 L170 55 M95 55 L105 125 L165 125 L175 55 Z" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/><circle cx="125" cy="85" r="7" fill="none" stroke="var(--gold)" stroke-width="1.5"/><circle cx="148" cy="100" r="6" fill="none" stroke="var(--gold)" stroke-width="1.5"/>' },
    'buyer-protection.html': { n: '18', label: 'The safety net', art: '<path class="draw-path" pathLength="1" d="M30 110 L240 110" fill="none" stroke="var(--line)" stroke-width="2"/><path class="draw-path" pathLength="1" d="M50 110 C90 70 130 70 170 110" fill="none" stroke="var(--gold)" stroke-width="2"/><circle cx="50" cy="110" r="4" fill="var(--terracotta)"/><circle cx="110" cy="80" r="4" fill="var(--gold)"/><circle cx="170" cy="110" r="4" fill="var(--forest)"/><text x="44" y="128" font-family="DM Sans,sans-serif" font-size="8" fill="var(--ink-muted)">Paid</text><text x="96" y="72" font-family="DM Sans,sans-serif" font-size="8" fill="var(--ink-muted)">Checked</text><text x="152" y="128" font-family="DM Sans,sans-serif" font-size="8" fill="var(--ink-muted)">Delivered</text>' }
  };
  const s = map[file];
  if (!s) return;
  const wrap = document.createElement('div');
  wrap.className = 'legal-story';
  wrap.innerHTML = `
    <div class="legal-story-head">
      <div>
        <p class="story-kicker">${s.n} / ${s.label}</p>
      </div>
      <svg class="draw-on-view legal-story-fig" viewBox="0 0 280 150" aria-hidden="true" focusable="false">${s.art}</svg>
    </div>`;
  const h1 = prose.querySelector('h1');
  (h1 || prose.firstElementChild)?.insertAdjacentElement('afterend', wrap);
}

function initStorySteppers() {
  // Generic stepper: a [data-story-steps] group drives a [data-story-visual]
  // (or the nearest .story-visual) by setting data-active-scene to the step's
  // data-scene. Used by home and any page that reuses the pattern.
  const groups = document.querySelectorAll('[data-story-steps]');
  if (!groups.length || !('IntersectionObserver' in window)) return;
  groups.forEach((group) => {
    const steps = [...group.querySelectorAll('[data-scene]')];
    const visual = document.querySelector(group.dataset.storyTarget || '') ||
      group.closest('section, .story-layout')?.querySelector('[data-active-scene], .story-visual');
    if (!steps.length || !visual) return;
    const seen = new Set();
    const pick = () => {
      const vis = steps.filter((s) => seen.has(s));
      if (!vis.length) return;
      const mid = innerHeight / 2;
      const dist = (el) => { const b = el.getBoundingClientRect(); return Math.abs(b.top + b.height / 2 - mid); };
      const step = vis.reduce((a, b) => (dist(a) <= dist(b) ? a : b));
      visual.dataset.activeScene = step.dataset.scene;
      steps.forEach((s) => s.classList.toggle('is-active', s === step));
    };
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) { if (e.isIntersecting) seen.add(e.target); else seen.delete(e.target); }
      pick();
    }, { threshold: 0.35, rootMargin: '-15% 0px -25% 0px' });
    steps.forEach((s) => io.observe(s));
    addEventListener('scroll', pick, { passive: true });
    addEventListener('resize', pick, { passive: true });
  });
}

export function initMotion() {
  initReveals();
  initScrollChrome();
  initCursorRing();
  initTiltAndMagnet();
  initStorySteppers();
  initLegalStory();
}
