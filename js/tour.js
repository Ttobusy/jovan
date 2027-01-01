// A small guided tour: spotlight + one card at the bottom.
// Shows once per dashboard per account, and can be replayed.
const keyFor = (id, uid) => `jovan.tour.${id}.${uid || 'guest'}`;

export function tourSeen(id, uid) {
  try { return localStorage.getItem(keyFor(id, uid)) === '1'; } catch { return false; }
}
function markSeen(id, uid) {
  try { localStorage.setItem(keyFor(id, uid), '1'); } catch { /* storage blocked */ }
}

export function startTour({ id, uid, steps, force = false }) {
  if (window.self !== window.top) return false; // inside BizLedger the menus it points at are not there
  if (!force && tourSeen(id, uid)) return false;
  const list = steps
    .map((s) => ({ ...s, el: typeof s.selector === 'string' ? document.querySelector(s.selector) : s.selector }))
    .filter((s) => s.el && !s.el.hasAttribute('hidden')
      && (s.el.getClientRects().length > 0 || s.el.closest('details')));
  if (!list.length) return false;

  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let index = 0;

  const overlay = document.createElement('div');
  overlay.className = 'tour-overlay';
  overlay.innerHTML = `
    <div class="tour-spot" aria-hidden="true"></div>
    <div class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <div class="tour-progress" role="progressbar" aria-valuemin="1" aria-valuemax="${list.length}" aria-valuenow="1"><span></span></div>
      <div class="tour-content">
        <span class="eyebrow tour-count" style="margin:0"></span>
        <h2 id="tour-title" style="margin:4px 0 6px;font-size:16px"></h2>
        <div class="tour-body small" style="margin:0 0 12px"></div>
      </div>
      <div class="tour-actions">
        <button class="btn btn-ghost btn-sm" type="button" data-tour-skip>Skip</button>
        <div class="cluster">
          <button class="btn btn-secondary btn-sm" type="button" data-tour-back>Back</button>
          <button class="btn btn-sm" type="button" data-tour-next>Next</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(overlay);

  const spot = overlay.querySelector('.tour-spot');
  const card = overlay.querySelector('.tour-card');
  const content = overlay.querySelector('.tour-content');
  const progress = overlay.querySelector('.tour-progress');
  const progressBar = progress.querySelector('span');
  const count = overlay.querySelector('.tour-count');
  const title = overlay.querySelector('#tour-title');
  const body = overlay.querySelector('.tour-body');
  const back = overlay.querySelector('[data-tour-back]');
  const next = overlay.querySelector('[data-tour-next]');

  const close = (seen = true) => {
    if (seen) markSeen(id, uid);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', place);
    window.removeEventListener('scroll', mark);
    overlay.classList.add('is-closing');
    setTimeout(() => overlay.remove(), reduce ? 120 : 180);
  };

  function place() {
    const step = list[index];
    const details = step.el.closest('details');
    if (details && !details.open) details.open = true;
    step.el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    mark();
  }

  // The page is still moving when a step opens, so the highlight follows it.
  function mark() {
    const rect = list[index].el.getBoundingClientRect();
    const pad = 6;
    spot.style.top = `${Math.max(4, rect.top - pad)}px`;
    spot.style.left = `${Math.max(4, rect.left - pad)}px`;
    spot.style.width = `${Math.min(window.innerWidth - 8, rect.width + pad * 2)}px`;
    spot.style.height = `${Math.min(window.innerHeight - 8, rect.height + pad * 2)}px`;
  }

  function show() {
    const step = list[index];
    if (step.before) step.before();
    place();
    count.textContent = `${index + 1} of ${list.length}`;
    title.textContent = step.title;
    body.innerHTML = step.body;
    back.disabled = index === 0;
    next.textContent = index === list.length - 1 ? 'Done' : 'Next';
    progress.setAttribute('aria-valuenow', String(index + 1));
    progressBar.style.width = `${((index + 1) / list.length) * 100}%`;
    next.focus();

    // Always animate: full motion normally, a short fade when the visitor
    // prefers reduced motion (the CSS decides).
    content.classList.remove('animate');
    void content.offsetWidth; // restart the animation
    content.classList.add('animate');
  }

  function onKey(e) {
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowRight') nextStep();
    if (e.key === 'ArrowLeft' && index > 0) { index--; show(); }
  }

  function nextStep() {
    if (index === list.length - 1) return close();
    index++;
    show();
  }

  next.addEventListener('click', nextStep);
  back.addEventListener('click', () => { if (index > 0) { index--; show(); } });
  overlay.querySelector('[data-tour-skip]').addEventListener('click', () => close());
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', place);
  window.addEventListener('scroll', mark, { passive: true });
  show();
  return true;
}
