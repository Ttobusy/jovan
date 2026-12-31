// What each bundle really switches on. Every line here is a working feature.
export const PLANS = {
  featured: {
    name: 'Featured', price_kobo: 500000,
    includes: [
      'Your products in the Featured row at the top of the marketplace for 30 days',
      'Your store placed first on the home page, sharing the spot with other Featured and Pro stores',
      'Featured badge on your store',
      'An offer bar across the top of your store, with an end date',
      '10 AI Studio drafts a month (free stores get 5)',
      'A results report: visitors, orders and money since your bundle started',
      'Priority support: your messages go to the top of the list'
    ]
  },
  pro: {
    name: 'Pro', price_kobo: 1250000,
    includes: [
      'Everything in Featured for the whole month, with a Pro badge',
      '20 AI Studio drafts a month',
      'Pin up to 4 products to the top of your store',
      'Sales reports: best days and hours, items bought together, and items people look at but do not buy',
      'Follow-up list: customers who have not paid yet or have not come back, with a WhatsApp message ready to send',
      'Download your orders and customers as a spreadsheet'
    ]
  }
};
export const DRAFTS = { free: 5, featured: 10, pro: 20 };
export const hasBundle = (v) => v?.plan === 'pro' || v?.plan === 'featured';
export const isPro = (v) => v?.plan === 'pro';
export const planBadge = (v) => (isPro(v) ? '<span class="badge badge-featured">Pro</span>'
  : v?.featured_until && new Date(v.featured_until) > new Date() ? '<span class="badge badge-featured">Featured</span>' : '');

/** Paid stores share the first places fairly: the order turns once a day. */
export function rotateDaily(list, day = Math.floor(Date.now() / 864e5)) {
  const by = [...list].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const k = by.length ? day % by.length : 0;
  return [...by.slice(k), ...by.slice(0, k)];
}

/** The store's offer bar, or null when there is none, it ended, or the bundle did. */
export function activeOffer(v, now = Date.now()) {
  const o = v?.theme?.offer;
  if (!hasBundle(v) || !o?.text) return null;
  const end = o.ends ? new Date(`${o.ends}T23:59:59+01:00`).getTime() : null;
  if (end && end < now) return null;
  const days = end ? Math.floor((end - now) / 864e5) : null;
  return { text: String(o.text).slice(0, 90), left: days === null ? '' : days < 1 ? 'Ends today' : days === 1 ? 'Ends tomorrow' : `Ends in ${days} days` };
}

/** Pinned products first, in the order the store chose. */
export function pinFirst(v, products) {
  const pins = isPro(v) && Array.isArray(v.theme?.pins) ? v.theme.pins.slice(0, 4) : [];
  const at = (p) => { const i = pins.indexOf(p.id); return i < 0 ? 99 : i; };
  return [...(products || [])].sort((a, b) => at(a) - at(b));
}
