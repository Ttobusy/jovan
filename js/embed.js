// The seller's pages can open inside BizLedger. This is the only thing the two
// sites say to each other in the browser, and each checks who is talking.
export const embedded = window.self !== window.top;
const BIZLEDGER = location.hostname === 'localhost' ? 'http://localhost:3000' : 'https://jdashboardy.vercel.app';
// Also listed in vercel.json, which is what lets BizLedger show them.
export const PAGE = /^(vendor-(dashboard|orders|products|storefront|marketing|customers|reviews|payouts|analytics|settings)|ai-studio|bundle)\.html(#[\w=-]{0,80})?$/;

export const tellParent = (message) => { if (embedded) window.parent.postMessage({ jovan: message }, BIZLEDGER); };

const file = (url) => url.pathname.split('/').pop() + url.hash;

export function setMode(mode) {
  const look = mode === 'dark' ? 'bizledger-dark' : 'bizledger';
  try { sessionStorage.setItem('jovan.embed.mode', mode === 'dark' ? 'dark' : 'light'); } catch { /* storage blocked */ }
  document.documentElement.dataset.theme = look;
  document.documentElement.dataset.themeChoice = look;
}

export function initEmbed() {
  if (!embedded) return;
  addEventListener('message', (e) => {
    if (e.origin !== BIZLEDGER || e.source !== window.parent) return;
    const m = e.data?.bizledger;
    if (m?.mode) setMode(m.mode);
    if (typeof m?.go === 'string' && PAGE.test(m.go)) location.replace(m.go);
  });
  // The seller's own pages open here. Everything else opens in a new tab.
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href]');
    if (!a) return;
    const url = new URL(a.href, location.href);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
    const here = url.origin === location.origin && PAGE.test(file(url));
    if (here) a.removeAttribute('target'); else { a.target = '_blank'; a.rel = 'noopener'; }
  }, true);
  addEventListener('jovan:changed', () => tellParent({ changed: true }));
  tellParent({ at: location.pathname.split('/').pop().replace('.html', '') });
}
