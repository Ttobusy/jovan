// Demo mode: real pages, sample data, no writes.
// Enabled with ?demo=1 (remembered for the tab). Never touches Supabase.
const KEY = 'jovan.demo';

export function isDemo() {
  try {
    const q = new URLSearchParams(location.search).get('demo');
    if (q === '1') { sessionStorage.setItem(KEY, '1'); return true; }
    if (q === '0') { sessionStorage.removeItem(KEY); return false; }
    // Demo is opt-in only (?demo=1) - it never turns itself on in production.
    return sessionStorage.getItem(KEY) === '1';
  } catch { return false; }
}

/** Keep demo mode when following a link. */
export function withDemo(href) {
  if (!href || !isDemo()) return href;
  if (/^(https?:|mailto:|tel:|data:)/.test(href)) return href;
  if (/demo=1/.test(href)) return href;
  const [base, hash] = href.split('#');
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}demo=1${hash ? '#' + hash : ''}`;
}

function art(label, bg, fg) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500" viewBox="0 0 400 500">
    <rect width="400" height="500" fill="${bg}"/>
    <circle cx="320" cy="90" r="130" fill="${fg}" opacity=".12"/>
    <circle cx="60" cy="430" r="170" fill="${fg}" opacity=".10"/>
    <text x="36" y="250" font-family="Georgia,serif" font-size="120" fill="${fg}" opacity=".85">${label}</text>
    <text x="36" y="300" font-family="Helvetica,Arial,sans-serif" font-size="15" letter-spacing="3" fill="${fg}" opacity=".55">JOVAN DEMO</text>
  </svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

const now = '2026-12-19T10:00:00Z';

export const DEMO_VENDORS = [
  {
    id: 'demo-vendor-ada', slug: 'ada-ceramics', name: 'Ada Ceramics',
    tagline: 'Hand-thrown stoneware from Abuja', about: 'Small-batch mugs, bowls and vases, thrown and glazed by hand in Abuja. Every piece is food-safe and a little different.',
    logo_url: null, banner_url: null, theme: { preset: 'paper', accent: '#a64f30', headline: 'Made slowly. Loved loudly.' },
    plan: 'free', featured_until: '2027-01-18T00:00:00Z', published_at: now,
    category_slug: 'home-living', category_name: 'Home & Living'
  },
  {
    id: 'demo-vendor-loom', slug: 'lagos-loom', name: 'Lagos Loom',
    tagline: 'Ankara, adire and things woven well', about: 'Bags, scarves and ready-to-wear cut and sewn in Lagos. We work with local tailors and pay per piece.',
    logo_url: null, banner_url: null, theme: { preset: 'market', accent: '#2f5d46', headline: 'Carry something made by hand.' },
    plan: 'featured', featured_until: '2027-02-01T00:00:00Z', published_at: now,
    category_slug: 'fashion', category_name: 'Fashion & Style'
  },
  {
    id: 'demo-vendor-pantry', slug: 'mama-nkechi', name: "Mama Nkechi's Pantry",
    tagline: 'Real ingredients from Enugu', about: 'Palm oil, garri, egusi and honey sourced from farmers we know by name. Brought to your door.',
    logo_url: null, banner_url: null, theme: { preset: 'minimal', accent: '#b0791f', headline: 'The pantry your mother kept.' },
    plan: 'free', featured_until: null, published_at: now,
    category_slug: 'food-drinks', category_name: 'Food & Drinks'
  }
];

const P = (o) => ({ images: [], description: 'A demo listing for preview only. No real order can be placed in demo mode.', stock: 10, ...o });
export const DEMO_PRODUCTS = [
  P({ id: 'demo-p1', vendor_id: 'demo-vendor-ada', vendor_slug: 'ada-ceramics', vendor_name: 'Ada Ceramics', category_slug: 'home-living', title: 'Speckled stoneware mug', price_kobo: 1250000, compare_at_kobo: 1500000, images: [art('M', '#f0e8da', '#a64f30')], created_at: now }),
  P({ id: 'demo-p2', vendor_id: 'demo-vendor-ada', vendor_slug: 'ada-ceramics', vendor_name: 'Ada Ceramics', category_slug: 'home-living', title: 'Serving bowl, ash glaze', price_kobo: 2400000, images: [art('B', '#efe4d0', '#2f5d46')], created_at: now }),
  P({ id: 'demo-p3', vendor_id: 'demo-vendor-ada', vendor_slug: 'ada-ceramics', vendor_name: 'Ada Ceramics', category_slug: 'home-living', title: 'Dinner set for four', price_kobo: 6800000, images: [art('D', '#e8dcc6', '#241a16')], created_at: now }),
  P({ id: 'demo-p4', vendor_id: 'demo-vendor-ada', vendor_slug: 'ada-ceramics', vendor_name: 'Ada Ceramics', category_slug: 'home-living', title: 'Tall bud vase', price_kobo: 1850000, stock: 0, images: [art('V', '#f3ead9', '#8a3f24')], created_at: now }),
  P({ id: 'demo-p5', vendor_id: 'demo-vendor-loom', vendor_slug: 'lagos-loom', vendor_name: 'Lagos Loom', category_slug: 'fashion', title: 'Ankara tote bag', price_kobo: 890000, compare_at_kobo: 1100000, images: [art('T', '#e7e9dd', '#2f5d46')], created_at: now }),
  P({ id: 'demo-p6', vendor_id: 'demo-vendor-loom', vendor_slug: 'lagos-loom', vendor_name: 'Lagos Loom', category_slug: 'fashion', title: 'Adire scarf', price_kobo: 650000, images: [art('S', '#e4e8de', '#2d4e6b')], created_at: now }),
  P({ id: 'demo-p7', vendor_id: 'demo-vendor-loom', vendor_slug: 'lagos-loom', vendor_name: 'Lagos Loom', category_slug: 'fashion', title: 'Woven market basket', price_kobo: 1500000, images: [art('W', '#efe7d5', '#b0791f')], created_at: now }),
  P({ id: 'demo-p8', vendor_id: 'demo-vendor-loom', vendor_slug: 'lagos-loom', vendor_name: 'Lagos Loom', category_slug: 'fashion', title: 'Two-piece ready-to-wear', price_kobo: 4200000, images: [art('R', '#ece4d6', '#9b2d1f')], created_at: now }),
  P({ id: 'demo-p9', vendor_id: 'demo-vendor-pantry', vendor_slug: 'mama-nkechi', vendor_name: "Mama Nkechi's Pantry", category_slug: 'food-drinks', title: 'Cold-pressed palm oil, 1L', price_kobo: 320000, images: [art('P', '#f6efdc', '#b0791f')], created_at: now }),
  P({ id: 'demo-p10', vendor_id: 'demo-vendor-pantry', vendor_slug: 'mama-nkechi', vendor_name: "Mama Nkechi's Pantry", category_slug: 'food-drinks', title: 'Garri, 2kg', price_kobo: 240000, images: [art('G', '#f5efdf', '#6b5b52')], created_at: now }),
  P({ id: 'demo-p11', vendor_id: 'demo-vendor-pantry', vendor_slug: 'mama-nkechi', vendor_name: "Mama Nkechi's Pantry", category_slug: 'food-drinks', title: 'Egusi mix', price_kobo: 480000, images: [art('E', '#f1ead6', '#2f5d46')], created_at: now }),
  P({ id: 'demo-p12', vendor_id: 'demo-vendor-pantry', vendor_slug: 'mama-nkechi', vendor_name: "Mama Nkechi's Pantry", category_slug: 'food-drinks', title: 'Raw honey, 500ml', price_kobo: 750000, images: [art('H', '#f4ecd8', '#a64f30')], created_at: now })
];

export const DEMO_ACCOUNT_VENDOR = {
  id: 'demo-vendor-ada', owner_id: 'demo-user', slug: 'ada-ceramics', name: 'Ada Ceramics',
  tagline: 'Hand-thrown stoneware from Abuja',
  about: 'Small-batch mugs, bowls and vases, thrown and glazed by hand in Abuja.',
  theme: { preset: 'paper', accent: '#a64f30', headline: 'Made slowly. Loved loudly.' },
  status: 'published', plan: 'free', paystack_subaccount_code: 'ACCT_demo_ada',
  delivery_fee_kobo: 150000, free_delivery_threshold_kobo: 10000000,
  featured_until: '2027-01-18T00:00:00Z', published_at: now
};

export const DEMO_ORDERS = [
  { id: 'demo-o1', title_snapshot: 'Speckled stoneware mug', quantity: 2, line_total_kobo: 2500000, vendor_net_kobo: 2200000, fulfillment_status: 'paid', created_at: now, orders: { order_number: 'JV261219-A1B2C3', customer_name: 'Chidi Okafor', customer_email: 'chidi@example.com', customer_phone: '0801 234 5678', payment_status: 'success', status: 'paid', delivery_address: { street: '12 Aminu Kano Cres', city: 'Abuja', state: 'FCT - Abuja' } } },
  { id: 'demo-o2', title_snapshot: 'Serving bowl, ash glaze', quantity: 1, line_total_kobo: 2400000, vendor_net_kobo: 2112000, fulfillment_status: 'processing', created_at: now, orders: { order_number: 'JV261218-D4E5F6', customer_name: 'Amaka Nwosu', customer_email: 'amaka@example.com', customer_phone: '0802 345 6789', payment_status: 'success', status: 'processing', delivery_address: { street: '4 Adeola Odeku St', city: 'Lagos', state: 'Lagos' } } },
  { id: 'demo-o3', title_snapshot: 'Dinner set for four', quantity: 1, line_total_kobo: 6800000, vendor_net_kobo: 5984000, fulfillment_status: 'shipped', created_at: now, orders: { order_number: 'JV261217-G7H8I9', customer_name: 'Tunde Bakare', customer_email: 'tunde@example.com', customer_phone: '0803 456 7890', payment_status: 'success', status: 'shipped', delivery_address: { street: '9 Oba Akran Ave', city: 'Ikeja', state: 'Lagos' } } }
];

export const DEMO_REVIEWS = [
  { id: 'demo-r1', rating: 5, title: 'Beautiful mug', body: 'The speckle is even nicer in person and it arrived well packed.', status: 'published', created_at: now, products: { title: 'Speckled stoneware mug' } },
  { id: 'demo-r2', rating: 4, title: 'Lovely bowl', body: 'Great weight, slightly smaller than I pictured.', status: 'pending', created_at: now, products: { title: 'Serving bowl, ash glaze' } },
  { id: 'demo-r3', rating: 5, title: 'Dinner set', body: 'Worth the wait - every piece is different.', status: 'published', created_at: now, products: { title: 'Dinner set for four' } }
];

export const DEMO_DISCOUNTS = [
  { code: 'ADA10', kind: 'percent', value: 10, uses: 3, max_uses: 100, active: true, ends_at: null, created_at: now },
  { code: 'WELCOME500', kind: 'fixed', value: 50000, uses: 1, max_uses: null, active: false, ends_at: null, created_at: now }
];

export const DEMO_EARNINGS = { unsettled_kobo: 10396000, lifetime_kobo: 41230000, unsettled_items: 4 };
export const DEMO_PAYOUTS = [
  { id: 'demo-pay-1', amount_kobo: 2200000, status: 'paid', paystack_transfer_code: 'TRF_demo_1', created_at: '2026-12-10T09:00:00Z' },
  { id: 'demo-pay-2', amount_kobo: 5984000, status: 'pending', paystack_transfer_code: null, created_at: '2026-12-18T09:00:00Z' }
];
