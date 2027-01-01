// The short link a store shares, and the quiet visit counter behind it.
import { api } from './api.js';
import { demoOn } from './demo.js';

export const storeLink = (slug, via = '') => demoOn ? `${location.origin}/store.html?slug=${encodeURIComponent(slug)}&demo=1` : `${location.origin}/s/${encodeURIComponent(slug)}${via ? `?via=${via}` : ''}`;
// Opens the BizLedger account linked to this store, never just whichever is signed in.
export const BIZLEDGER = location.hostname === 'localhost' ? 'http://localhost:3000' : 'https://jdashboardy.vercel.app';
export const bizledgerLink = (vendorId) => demoOn ? `${BIZLEDGER}/demo` : vendorId ? `${BIZLEDGER}/from-jovan?store=${encodeURIComponent(vendorId)}` : `${BIZLEDGER}/`;
export const whatsappLink = (name, slug) => `https://wa.me/?text=${encodeURIComponent(`Check out ${name} on JOVAN: ${storeLink(slug, 'whatsapp')}`)}`;

function cameFrom() {
  const via = new URLSearchParams(location.search).get('via');
  if (via) return via;
  if (!document.referrer) return 'direct';
  const host = new URL(document.referrer).hostname;
  if (host === location.hostname) return 'jovan';
  const known = [['whatsapp', /whatsapp|wa\.me/], ['instagram', /instagram/], ['facebook', /facebook|fb\./], ['tiktok', /tiktok/], ['x', /^(t|x|twitter)\.co/], ['google', /google\./]];
  return known.find(([, re]) => re.test(host))?.[0] || 'website';
}

/** Counts a visit for the store owner. Never slows or breaks the page. */
export function countVisit(vendorId, productId = null) {
  if (demoOn || navigator.globalPrivacyControl || navigator.doNotTrack === '1') return;
  const send = () => api('/api/store?action=view', { method: 'POST', body: { vendor_id: vendorId, product_id: productId, source: cameFrom() } }).catch(() => null);
  if ('requestIdleCallback' in window) requestIdleCallback(send, { timeout: 3000 }); else setTimeout(send, 800);
}
