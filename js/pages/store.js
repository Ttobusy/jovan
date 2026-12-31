import { supabase } from '../supabase.js';
import { $, escapeHtml, initials, emptyState, toast } from '../ui.js';
import { productCard, bindQuickAdd } from '../components.js';
import { initSaved } from '../saved.js';
import { applyTheme } from '../theme.js';
import { activeOffer, pinFirst, planBadge } from '../plans.js';
import { currentUser } from '../auth.js';
import { storeLink, whatsappLink, countVisit } from '../links.js';
import { isDemo, withDemo, DEMO_VENDORS, DEMO_PRODUCTS } from '../demo-data.js';

const params = new URLSearchParams(location.search);
// ?slug= is today's form. ?store= and ?id= are in links shared from the older site.
const asked = (params.get('slug') || params.get('store') || params.get('id') || '').trim();
const storeId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(asked) ? asked : null;
let slug = storeId ? null : asked.toLowerCase().replace(/[^a-z0-9-].*$/, '').replace(/-+$/, '');
const root = $('#store-root');

if (!slug && !storeId && isDemo()) slug = DEMO_VENDORS[0].slug;
if (!slug && !storeId) {
  root.innerHTML = `<div class="container section">${emptyState('No store selected.', 'Browse the marketplace to find one.', '<a class="btn btn-sm" href="marketplace.html">Go to marketplace</a>')}</div>`;
} else {
  init();
}

async function notFound() {
  if (!isDemo() && supabase) {
    // The store may have a new link, or may be the visitor's own unpublished one.
    const { data: now } = slug ? await supabase.rpc('find_store', { p_slug: slug }) : { data: null };
    if (now && now !== slug) return location.replace(`store.html?slug=${encodeURIComponent(now)}`);
    const me = await currentUser().catch(() => null);
    if (me) {
      const { data: mine } = await supabase.from('vendors').select('id, slug').eq('owner_id', me.user.id).maybeSingle();
      if (mine && (mine.slug === slug || mine.id === storeId)) {
        root.innerHTML = `<div class="container section">${emptyState('Your store is not published yet.', 'Customers cannot open this link until you publish.', '<a class="btn btn-sm" href="vendor-dashboard.html">Go to my dashboard</a>')}</div>`;
        return;
      }
    }
  }
  root.innerHTML = `<div class="container section">${emptyState('This store could not be found.', 'It may have been unpublished or the link may be wrong.', '<a class="btn btn-sm" href="marketplace.html">Browse the marketplace</a>')}</div>`;
}

async function init() {
  let vendor;
  let products;

  if (isDemo()) {
    vendor = DEMO_VENDORS.find((v) => (slug && v.slug === slug) || (storeId && v.id === storeId));
    if (!vendor) return notFound();
    products = DEMO_PRODUCTS.filter((p) => p.vendor_id === vendor.id);
  } else {
    const query = supabase.from('public_vendors').select('*');
    const { data, error } = await (slug ? query.eq('slug', slug) : query.eq('id', storeId)).maybeSingle();
    if (error || !data) return notFound();
    vendor = data;
    const { data: liveProducts } = await supabase.from('public_products').select('*')
      .eq('vendor_id', vendor.id).order('created_at', { ascending: false });
    products = liveProducts;
  }

  document.title = `${vendor.name} · JOVAN`;
  const meta = document.querySelector('meta[name="description"]');
  if (meta) meta.content = vendor.tagline || `Shop ${vendor.name} on JOVAN.`;

  products = pinFirst(vendor, products);
  const offer = activeOffer(vendor);
  root.innerHTML = `
    <div id="store-theme">
    ${offer ? `<p class="offer-bar"><strong>${escapeHtml(offer.text)}</strong>${offer.left ? `<span>${offer.left}</span>` : ''}</p>` : ''}
    <section class="store-hero" id="store-hero">
      <div class="container">
        <div class="cluster" style="gap:20px">
          <span class="store-avatar">${vendor.logo_url ? `<img src="${escapeHtml(vendor.logo_url)}" alt="${escapeHtml(vendor.name)} logo">` : escapeHtml(initials(vendor.name))}</span>
          <div>
            <h1 style="margin-bottom:4px">${escapeHtml(vendor.name)} ${planBadge(vendor)}</h1>
            <p class="muted" style="margin:0">${escapeHtml(vendor.tagline || 'Independent store on JOVAN')}</p>
            ${vendor.category_name ? `<span class="chip" style="margin-top:8px">${escapeHtml(vendor.category_name)}</span>` : ''}
          </div>
        </div>
      </div>
    </section>
    <div class="container store-layout">
      <aside class="stack">
        <div class="card">
          <h3 class="mt-0">About this store</h3>
          <p class="small">${escapeHtml(vendor.about || 'This vendor has not added a story yet.')}</p>
          <hr class="hr">
          <p class="small muted">Prices in Naira. You pay the store by bank transfer, and it confirms the money arrived.</p>
          <button class="btn btn-secondary btn-block" type="button" id="follow-btn">Follow store</button>
          <div class="cluster" style="margin-top:10px">
            <button class="btn btn-ghost btn-sm" type="button" id="copy-store-link">Copy link</button>
            <a class="btn btn-ghost btn-sm" id="wa-store-link" href="#" target="_blank" rel="noopener">Share on WhatsApp</a>
          </div>
        </div>
        <div class="card">
          <h3 class="mt-0">Buying here</h3>
          <ul class="small muted" style="padding-left:18px">
            <li>Keep your order number after paying.</li>
            <li>Contact the store for delivery updates.</li>
            <li>Report a problem through JOVAN support.</li>
          </ul>
          <a class="btn btn-secondary btn-sm" href="support.html">Get support</a>
        </div>
      </aside>
      <div>
        <div class="between" style="margin-bottom:16px">
          <h2 class="mb-0">${products?.length || 0} item${products?.length === 1 ? '' : 's'}</h2>
          ${isDemo() ? '<span class="badge badge-info">Demo storefront</span>' : ''}
        </div>
        ${products?.length
          ? `<div class="product-grid">${products.map((p) => productCard(p)).join('')}</div>`
          : emptyState('Nothing listed yet.', 'This store has not published products. Follow it to check back.')}
      </div>
    </div>
    </div>`;

  const themed = $('#store-theme');
  if (themed) applyTheme(themed, vendor.theme || {});
  bindQuickAdd();
  initSaved();
  try { localStorage.setItem('jovan.resume', JSON.stringify({ label: vendor.name, href: 'store.html?slug=' + encodeURIComponent(vendor.slug), kind: 'store', at: Date.now() })); } catch {}

  countVisit(vendor.id);
  const storeUrl = storeLink(vendor.slug);
  const wa = $('#wa-store-link');
  if (wa) wa.href = whatsappLink(vendor.name, vendor.slug);
  $('#copy-store-link')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(storeUrl); toast('Store link copied.', 'success'); }
    catch { window.prompt('Copy this store link:', storeUrl); }
  });

  const followBtn = $('#follow-btn');
  if (isDemo()) {
    followBtn.textContent = 'Following is off in demo';
    followBtn.disabled = true;
  } else {
    const me = await currentUser().catch(() => null);
    if (!me) {
      followBtn.textContent = 'Sign in to follow';
      followBtn.addEventListener('click', () => { location.href = `auth.html?next=${encodeURIComponent('store.html?slug=' + vendor.slug)}`; });
    } else {
      const { data: follow } = await supabase.from('store_follows').select('vendor_id')
        .eq('customer_id', me.user.id).eq('vendor_id', vendor.id).maybeSingle();
      let following = Boolean(follow);
      const paint = () => { followBtn.textContent = following ? 'Following ✓' : 'Follow store'; };
      paint();
      followBtn.addEventListener('click', async () => {
        if (following) {
          await supabase.from('store_follows').delete().eq('customer_id', me.user.id).eq('vendor_id', vendor.id);
          following = false;
        } else {
          const { error } = await supabase.from('store_follows').insert({ customer_id: me.user.id, vendor_id: vendor.id });
          if (error) return toast(error.message, 'error');
          following = true;
        }
        paint();
      });
    }
  }
}
