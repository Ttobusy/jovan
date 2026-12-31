// Saved items (hearts) and the compare list, shared by every page that shows
// products. Kept on the device; hearts also sync to the account when signed in.
import { supabase } from './supabase.js';
import { currentUser } from './auth.js';
import { toast } from './ui.js';

const SAVED = 'jovan.saved.v1', PRICES = 'jovan.saved.prices.v1', COMPARE = 'jovan.compare.v1';
export const COMPARE_MAX = 4;

const read = (key, empty) => { try { return JSON.parse(localStorage.getItem(key)) ?? empty; } catch { return empty; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ } };
const list = (key) => { const v = read(key, []); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; };

export const saved = new Set(list(SAVED));
export const compareIds = () => list(COMPARE).slice(0, COMPARE_MAX);
export const recentIds = () => list('jovan.recent.v1');
/** The price on the day it was saved, so a later drop can be shown truthfully. */
export const savedPrice = (id) => Number(read(PRICES, {})[id]) || 0;

const heartName = (b) => b.getAttribute('aria-label')?.replace(/^(Save|Remove from saved)\s*/, '') || 'this item';
function paintHearts(root = document) {
  root.querySelectorAll('[data-save]').forEach((b) => {
    const on = saved.has(b.dataset.save), name = heartName(b);
    if (b.getAttribute('aria-pressed') === String(on)) return;
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', `${on ? 'Remove from saved' : 'Save'} ${name}`);
    if (b.classList.contains('save-heart')) b.textContent = on ? '♥' : '♡';
    else b.textContent = on ? '♥ Saved' : '♡ Save';
  });
}

export function setCompare(id, on) {
  const ids = compareIds().filter((x) => x !== id);
  if (on) {
    if (ids.length >= COMPARE_MAX) { toast(`You can compare ${COMPARE_MAX} items. Remove one first.`, 'error'); return false; }
    ids.push(id);
  }
  write(COMPARE, ids); paintCompare(); return true;
}
function paintCompare() {
  const ids = compareIds();
  document.querySelectorAll('[data-compare]').forEach((b) => {
    const on = ids.includes(b.dataset.compare);
    b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'In compare' : 'Compare';
  });
  document.querySelectorAll('[data-compare-link]').forEach((a) => { a.hidden = ids.length < 2; a.textContent = `Compare ${ids.length} items`; });
}

let started = null, me = null;
/** Turns on every heart and compare button on the page, now and later. */
export function initSaved() {
  if (started) return started;
  document.addEventListener('click', async (e) => {
    const cmp = e.target.closest('[data-compare]');
    if (cmp) { const on = cmp.getAttribute('aria-pressed') !== 'true'; if (setCompare(cmp.dataset.compare, on)) toast(on ? 'Added to compare.' : 'Removed from compare.', 'success'); return; }
    const btn = e.target.closest('[data-save]');
    if (!btn) return;
    e.preventDefault();
    const id = btn.dataset.save, on = !saved.has(id), prices = read(PRICES, {});
    if (on) { saved.add(id); if (btn.dataset.price) prices[id] = Number(btn.dataset.price); } else { saved.delete(id); delete prices[id]; }
    write(SAVED, [...saved]); write(PRICES, prices);
    paintHearts();
    document.dispatchEvent(new CustomEvent('jovan:saved', { detail: { id, on } }));
    if (me && supabase) {
      const { error } = on
        ? await supabase.from('wishlists').upsert({ customer_id: me.user.id, product_id: id }, { onConflict: 'customer_id,product_id', ignoreDuplicates: true })
        : await supabase.from('wishlists').delete().eq('customer_id', me.user.id).eq('product_id', id);
      if (error) return toast('Saved on this device only. Sign in again to sync.', 'error');
    }
    toast(on ? 'Saved.' : 'Removed from saved.', 'success');
  });
  // Cards are drawn at different times; keep their hearts right as they appear.
  let raf = 0;
  new MutationObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { paintHearts(); paintCompare(); }); }).observe(document.body, { childList: true, subtree: true });
  paintHearts(); paintCompare();
  started = (async () => {
    me = await currentUser().catch(() => null);
    if (!me || !supabase) return me;
    const { data } = await supabase.from('wishlists').select('product_id').eq('customer_id', me.user.id);
    const inAccount = new Set((data || []).map((r) => r.product_id));
    // Hearts tapped before signing in move into the account.
    const extra = data ? [...saved].filter((id) => !inAccount.has(id)) : [];
    for (const id of extra) await supabase.from('wishlists').upsert({ customer_id: me.user.id, product_id: id }, { onConflict: 'customer_id,product_id', ignoreDuplicates: true }).then(() => null, () => null);
    inAccount.forEach((id) => saved.add(id));
    write(SAVED, [...saved]); paintHearts();
    return me;
  })();
  return started;
}
