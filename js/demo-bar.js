// The strip that says this is a demo, and the links that keep people inside it.
import { demoOn, demoHref, blocked, loadDemo } from './demo.js';
import { toast } from './ui.js';

export function initDemoBar() {
  if (!demoOn) return;
  const inStore = document.body.dataset.shell !== 'workspace';
  document.title = `Demo · ${document.title}`;
  const bar = document.createElement('aside');
  bar.className = 'demo-bar';
  bar.setAttribute('aria-label', 'Demo');
  bar.innerHTML = `
    <p><strong>${inStore ? 'Sample store' : 'Demo'}</strong> The store, customers and money here are made up. ${inStore ? 'Nothing can be bought.' : 'Change anything you like: it stays in this tab.'}</p>
    <div class="cluster">
      <a class="btn btn-sm" href="auth.html?mode=signup&role=vendor">Open your own store</a>
      ${inStore ? '<a class="btn btn-sm btn-secondary" href="vendor-dashboard.html">Back to the dashboard</a>'
        : '<button class="btn btn-sm btn-secondary" type="button" data-demo-reset>Start again</button>'}
      <a class="btn btn-sm btn-ghost" href="index.html">Leave demo</a>
    </div>`;
  const home = document.querySelector('.app-main');
  if (home) home.prepend(bar); else document.getElementById('app-header').after(bar);
  bar.querySelector('[data-demo-reset]')?.addEventListener('click', async () => { (await loadDemo()).reset(); location.reload(); });

  const follow = (e) => {
    const a = e.target.closest?.('a[href]');
    if (!a || a.getAttribute('href').startsWith('#')) return;
    const why = blocked(a.href, location.href);
    if (why) { if (e.type !== 'pointerdown') { e.preventDefault(); e.stopPropagation(); toast(why); } return; }
    const next = demoHref(a.href, location.href);
    // Same tab, because what was changed is kept with the tab.
    if (next) { a.href = next; a.removeAttribute('target'); }
  };
  for (const type of ['pointerdown', 'click', 'auxclick']) document.addEventListener(type, follow, true);
  // A sample store has nothing to buy, save or follow.
  if (inStore) document.addEventListener('click', (e) => {
    if (!e.target.closest?.('[data-add], [data-save]')) return;
    e.preventDefault(); e.stopPropagation(); toast('This is a sample store, so its products cannot be bought.');
  }, true);
}
