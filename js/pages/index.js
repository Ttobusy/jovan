import { supabase } from '../supabase.js';
import { $, emptyState } from '../ui.js';
import { storeCard, productCard, bindQuickAdd, skeletons } from '../components.js';
import { initSaved } from "../saved.js";
import { startTour } from '../tour.js';
import { showBundlePopup } from '../bundle.js';
import { rotateDaily } from '../plans.js';
import { animateCount } from "../motion.js";
import { initFilm, initScrub } from "../film.js";

initFilm();
initScrub();

const SITE_TOUR = [
  { selector: '.site-header', title: 'Welcome to JOVAN', body: 'The marketplace and storefront builder for independent Nigerian businesses. The menu has every main page - Marketplace, How it works, AI Studio, Pricing and Support.' },
  { selector: '.hero-actions', title: 'Two ways in', body: '“I want to sell” opens a free store. “I want to shop” takes you to the marketplace. One account does both.' },
  { selector: ".film-rail", title: "The JOVAN story", body: "Scroll the opening film: the market ring becomes a shopfront, products land on the shelves, and an order slip is stamped paid." },
  { selector: '#home-stores', title: 'Real shops', body: 'Published stores appear here and in the marketplace. Follow a shop to keep up with it.' },
  { selector: '#home-products', title: 'Real products', body: 'Every product is from an active listing, priced in Naira. Add one to the cart from the card.' },
  { selector: '[data-try-demo]', title: 'Try the vendor dashboard', body: 'See what sellers see. It opens a sample store with products, orders and sales already in it. Change anything you like. No account needed. <span style="display:block;margin-top:8px"><a class="btn btn-sm" href="vendor-dashboard.html?demo=1">Open the demo</a></span>' },
  { selector: '.theme-quote', title: 'Shop in style', body: 'JOVAN has several colour schemes - and you can build your own palette in Settings. It is saved on this device until you change it. <span style="display:block;margin-top:8px"><a class="btn btn-sm" href="settings.html#appearance">Customise your colours</a></span>' },
  { selector: '.concierge-fab', title: 'JOVAN concierge', body: 'The floating helper answers questions about paying, orders, stores and commission on any page.' },
  { selector: '.site-footer', title: 'The rest of JOVAN', body: 'The footer links to the Guide, Support and the legal pages. The Guide explains every page and feature in one place. <span style="display:block;margin-top:8px"><a class="btn btn-sm btn-secondary" href="guide.html">Open the JOVAN guide</a></span>' }
];

function startSiteTour(force = false) {
  scrollTo({ top: 0, behavior: "auto" });
  return startTour({ id: 'site', uid: 'public', steps: SITE_TOUR, force });
}
document.querySelector('[data-site-tour]')?.addEventListener('click', () => startSiteTour(true));
// The tour starts from its button only, so it never covers the opening film.

// The Pro welcome popup on the home page (once per session).
showBundlePopup().catch(() => null);

// Motion is always on. There is no toggle and no animations page.
// The only gate is the visitor's own prefers-reduced-motion setting (CSS).
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (!reduce && 'IntersectionObserver' in window) {
  document.documentElement.classList.add('motion-ready');
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) { entry.target.classList.add('in-view'); io.unobserve(entry.target); }
    }
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  document.querySelectorAll('[data-reveal]').forEach((el) => io.observe(el));
} else {
  document.querySelectorAll('[data-reveal]').forEach((el) => el.classList.add('in-view'));
}

bindQuickAdd();
initSaved();

// Loading skeletons - never show an empty directory while data loads.
$('#home-stores').innerHTML = Array.from({ length: 3 }, () => `
  <div class="store-card" aria-hidden="true">
    <div class="skeleton" style="width:56px;height:56px;border-radius:999px;flex:none"></div>
    <div style="flex:1"><div class="skeleton" style="height:14px;width:55%"></div><div class="skeleton" style="height:12px;width:85%;margin-top:6px"></div></div>
  </div>`).join('');
$('#home-products').innerHTML = skeletons(8);

function paintProof(stores, products) {
  if (!stores || !products) return;
  if (stores > 0) { const el = $('#proof-stores'); el.hidden = false; animateCount(el, stores, ` store${stores === 1 ? '' : 's'}`); }
  if (products > 0) { const el = $('#proof-products'); el.hidden = false; animateCount(el, products, ` product${products === 1 ? '' : 's'}`); }
}

function paintStores(stores) {
  $('#home-stores').innerHTML = stores?.length
    ? stores.map(storeCard).join('')
    : emptyState('The first stores are opening.', 'Yours could be next.', '<a class="btn btn-sm" href="auth.html?mode=signup&role=vendor">Open a store</a>');
}

function paintProducts(products) {
  $('#home-products').innerHTML = products?.length
    ? products.map(productCard).join('')
    : emptyState('No listings yet.', 'Products appear here as soon as stores publish them.', '<a class="btn btn-sm" href="marketplace.html">Visit the marketplace</a>');
}

function paintRange(rates) {
  if (!rates?.length) return;
  const lo = Math.min(...rates), hi = Math.max(...rates);
  const pct = (bps) => (bps / 100).toFixed(bps % 100 === 0 ? 0 : 1);
  $('#commission-range').textContent = `${pct(lo)}–${pct(hi)}%`;
}

if (!supabase) {
  const note = (what) => emptyState(`Connect Supabase to show ${what}.`, 'Add your project URL and anon key to js/env.js, apply the migrations, then reload (see README).');
  $('#home-stores').innerHTML = note('stores');
  $('#home-products').innerHTML = note('products');
} else {
  const [{ data: stores }, { data: products }, { data: cats }, { count: storeCount }, { count: productCount }] = await Promise.all([
    supabase.from('public_vendors').select('*').order('featured_until', { ascending: false, nullsFirst: false }).limit(30),
    supabase.from('public_products').select('*').order('created_at', { ascending: false }).limit(8),
    supabase.from('categories').select('commission_bps').eq('active', true),
    supabase.from('public_vendors').select('id', { count: 'exact', head: true }),
    supabase.from('public_products').select('id', { count: 'exact', head: true })
  ]);
  const paid = (s) => s.featured_until && new Date(s.featured_until) > new Date();
  paintStores([...rotateDaily((stores || []).filter(paid)), ...(stores || []).filter((s) => !paid(s))].slice(0, 3));
  paintProducts(products);
  paintProof(storeCount || 0, productCount || 0);
  paintRange(cats?.map((c) => c.commission_bps));
}
  const resume = (() => { try { return JSON.parse(localStorage.getItem('jovan.resume') || 'null'); } catch { return null; } })();
  const resumeEl = document.getElementById('home-resume');
  if (resumeEl && resume && resume.href && resume.label && (Date.now() - (resume.at || 0)) < 1000*60*60*24*14) {
    const safeHref = /^(product\.html\?id=|store\.html\?slug=)/.test(String(resume.href)) ? String(resume.href) : 'marketplace.html';
    const a = document.createElement('a');
    a.className = 'resume-strip';
    a.href = safeHref;
    a.innerHTML = '<span class="eyebrow" style="margin:0">Pick up where you left off</span><strong></strong><span class="muted small">Continue</span>';
    a.querySelector('strong').textContent = String(resume.label).slice(0, 80);
    resumeEl.hidden = false;
    resumeEl.append(a);
  }
