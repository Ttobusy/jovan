// The made-up store behind the vendor demo, and a stand-in for the database so
// the real seller pages can read and change it. See demo.js.
// The store is worked out from a start time, and every change is kept as a short
// list in the tab, so a reload shows the same store with the same changes.
const DAY = 864e5;
const KEY = 'jovan.demo.v1';
const VENDOR = 'd0000000-0000-4000-8000-000000000001';
const USER = 'd0000000-0000-4000-8000-000000000002';
const DAYS = 190; // enough for 90 days against the 90 before

/* ── Pictures, drawn here so the demo needs no files ── */
const SHAPES = {
  mug: (c) => `<path d="M120 190h130v120a34 34 0 0 1-34 34h-62a34 34 0 0 1-34-34z" fill="${c}"/><path d="M250 215h20a34 34 0 0 1 0 74h-20" fill="none" stroke="${c}" stroke-width="16"/><ellipse cx="185" cy="190" rx="65" ry="13" fill="#2b1d16" opacity=".55"/>`,
  bowl: (c) => `<path d="M80 215h240c0 80-50 125-90 125h-60c-40 0-90-45-90-125z" fill="${c}"/><ellipse cx="200" cy="215" rx="120" ry="22" fill="#2b1d16" opacity=".4"/>`,
  vase: (c) => `<path d="M170 120h60c0 50 52 80 52 142 0 60-38 90-82 90s-82-30-82-90c0-62 52-92 52-142z" fill="${c}"/><ellipse cx="200" cy="120" rx="30" ry="8" fill="#2b1d16" opacity=".55"/>`,
  plate: (c) => `<circle cx="200" cy="245" r="118" fill="${c}"/><circle cx="200" cy="245" r="80" fill="#fff" opacity=".2"/><circle cx="200" cy="245" r="80" fill="none" stroke="#2b1d16" stroke-opacity=".2" stroke-width="3"/>`,
  pot: (c) => `<ellipse cx="195" cy="262" rx="92" ry="78" fill="${c}"/><path d="M280 245c34-6 34-44 56-50" fill="none" stroke="${c}" stroke-width="18" stroke-linecap="round"/><path d="M108 230c-46-6-46 64 0 62" fill="none" stroke="${c}" stroke-width="13"/><ellipse cx="195" cy="190" rx="42" ry="10" fill="#2b1d16" opacity=".4"/><circle cx="195" cy="174" r="11" fill="${c}"/>`,
  jar: (c) => `<rect x="125" y="175" width="150" height="175" rx="30" fill="${c}"/><rect x="138" y="140" width="124" height="34" rx="9" fill="#8a5a36"/>`,
  lamp: (c) => `<path d="M150 130h100l44 100H106z" fill="#efdcb8"/><path d="M200 230c46 24 50 110 0 120-50-10-46-96 0-120z" fill="${c}"/>`
};
function picture(shape, colour, ground, speckled) {
  const dots = speckled ? [[160, 250], [215, 232], [190, 290], [232, 282], [172, 318], [206, 262]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.5" fill="#2b1d16" opacity=".35"/>`).join('') : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500" viewBox="0 0 400 500"><rect width="400" height="500" fill="${ground}"/><path d="M0 345h400v155H0z" fill="#2b1d16" opacity=".09"/><ellipse cx="200" cy="356" rx="130" ry="15" fill="#2b1d16" opacity=".18"/>${SHAPES[shape](colour)}${dots}</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

/* ── What the store sells: title, naira, was, stock, how often it sells, picture, words ── */
const GOODS = [
  ['Speckled stoneware mug', 14500, 18000, 84, 10, ['mug', '#e7dcc8', '#c9a27c', 1], 'Holds 350ml. Thrown and glazed by hand, safe in the dishwasher and microwave.'],
  ['Mug set of four', 52000, 58000, 37, 7, ['mug', '#a64f30', '#efe2cf', 1], 'Four matching mugs, boxed for gifting.'],
  ['Everyday dinner plate', 18500, null, 120, 8, ['plate', '#dfe3da', '#7d8f7b'], '27cm across. Stacks neatly.'],
  ['Sixteen-piece dinner set', 185000, 210000, 14, 6, ['plate', '#274047', '#e8ddc9'], 'Dinner plates, side plates, bowls and mugs for four people.'],
  ['Wide serving bowl', 36000, null, 29, 6, ['bowl', '#b0791f', '#f1e7d6'], 'Wide enough for jollof for six.'],
  ['Pepper soup bowls, pair', 24000, 27000, 2, 7, ['bowl', '#7c2f1d', '#e9dcc5'], 'Deep bowls that keep soup hot.'],
  ['Tall garden vase', 68000, null, 9, 4, ['vase', '#5d7564', '#eee4d3'], 'Stands 42cm tall. No two glazes come out the same.'],
  ['Bud vase', 16000, null, 61, 5, ['vase', '#d9a89a', '#f6efe4'], 'For one good stem.'],
  ['Teapot for two', 47500, 54000, 18, 4, ['pot', '#33454f', '#e6d9c3'], 'Pours cleanly. Comes with a strainer.'],
  ['Palm oil jar', 22000, null, 0, 3, ['jar', '#c46a2b', '#f0e5d2'], 'Sealed lid, easy to wipe down.'],
  ['Spice jars, set of six', 58000, 64000, 26, 4, ['jar', '#e6dccb', '#8c6b4f', 1], 'Six jars with wooden lids.'],
  ['Clay table lamp', 92000, null, 11, 3, ['lamp', '#a64f30', '#3a3029'], 'Warm light for a side table. Bulb included.'],
  ['Planter with saucer', 31000, null, 3, 4, ['bowl', '#4f6a57', '#f3ead9'], 'Drains into its own saucer.'],
  ['Wedding gift hamper', 245000, null, 8, 2, ['jar', '#7c2f1d', '#ead9bd'], 'Dinner set, serving bowl and teapot, wrapped with a card.']
];
const FIRST = 'Amaka Tunde Zainab Chidi Ngozi Emeka Halima Bola Ifeoma Yusuf Kemi Obinna Aisha Segun Nneka Ibrahim Folake Uche Maryam Dayo Chioma Musa Simi Kunle Ebele Sadiq Tolu Ify Bashir Ronke'.split(' ');
const LAST = 'Adeyemi Okonkwo Bello Eze Lawal Nwosu Balogun Danjuma Ogunleye Umeh Afolabi Ibe Sani Okoro Alabi'.split(' ');
const PLACES = [['Lekki', 'Lagos'], ['Wuse 2', 'Abuja'], ['Ikeja', 'Lagos'], ['GRA', 'Port Harcourt'], ['Bodija', 'Ibadan'], ['Yaba', 'Lagos'], ['Gwarinpa', 'Abuja'], ['Independence Layout', 'Enugu'], ['Nassarawa GRA', 'Kano']];
const STREETS = ['12 Sample Street', '4 Example Close', '27 Demo Avenue', '8 Placeholder Road'];
const REVIEWS = [
  [5, 'Better than the photos', 'The glaze is beautiful and it arrived well wrapped.'], [5, 'Bought a second set', 'We use these every day and not one chip so far.'],
  [4, 'Lovely, a bit heavy', 'Good quality. Heavier than I expected.'], [5, 'Perfect wedding gift', 'The couple loved it.'],
  [5, '', 'Delivery came a day early.'], [4, 'Nice colour', 'Slightly darker than on my screen, but I like it.'],
  [3, 'Slow delivery', 'The plates are good. Delivery took longer than I hoped.'], [5, 'Very well made', 'You can tell someone took their time.']
];

/** The same numbers every time for the same seed. */
function dice(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const uuid = (roll) => {
  const h = Array.from({ length: 32 }, () => Math.floor(roll() * 16).toString(16)).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20)}`;
};
const iso = (ms) => new Date(ms).toISOString();
const slugOf = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const lagosDay = (ms) => new Date(ms + 36e5).toISOString().slice(0, 10);

const CATEGORIES = [
  ['fashion', 'Fashion & Style', 1200], ['beauty', 'Beauty & Care', 1500], ['electronics', 'Electronics', 700], ['home-living', 'Home & Living', 1200],
  ['food-drinks', 'Food & Drinks', 1000], ['crafts', 'Arts & Crafts', 1000], ['others', 'Everything Else', 1500],
  ['service-photography', 'Photography & Video', 1200], ['service-design', 'Design & Printing', 1500], ['service-repairs', 'Repairs & Maintenance', 1000]
].map(([slug, name, commission_bps], i) => ({
  id: `c0000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, slug, name, commission_bps, active: true, position: i + 1,
  parent_id: slug.startsWith('service-') ? 'c0000000-0000-4000-8000-000000000099' : null
}));
const HOME = CATEGORIES.find((c) => c.slug === 'home-living');

/** Builds the whole store as it stood at `now`. */
export function buildStore(now) {
  const roll = dice(20270101), pick = (list) => list[Math.floor(roll() * list.length)];
  const products = GOODS.map(([title, price, was, stock, sells, art, description], i) => ({
    id: uuid(roll), vendor_id: VENDOR, title, slug: slugOf(title), description, price_kobo: price * 100, compare_at_kobo: was && was * 100,
    stock, kind: 'product', custom_category: null, category_id: HOME.id, status: 'active', images: [picture(...art)], created_at: iso(now - (DAYS + 10 - i * 9) * DAY), sells
  }));
  const weighted = products.flatMap((p) => Array(p.sells).fill(p));
  const people = Array.from({ length: 140 }, (_, i) => {
    const name = `${FIRST[i % FIRST.length]} ${LAST[(i * 7 + Math.floor(i / FIRST.length)) % LAST.length]}`, [city, state] = pick(PLACES);
    return { name, email: `${name.toLowerCase().replace(' ', '.')}${i >= 30 ? i : ''}@example.com`, phone: `0800000${String(1000 + i)}`, address: { street: pick(STREETS), city, state } };
  });

  const orders = [], order_items = [];
  let n = 4200;
  for (let back = DAYS; back >= 0; back--) {
    const start = new Date(`${lagosDay(now - back * DAY)}T00:00:00+01:00`).getTime(), weekday = new Date(start + 12 * 36e5).getUTCDay();
    const many = Math.round((5 + (DAYS - back) * 0.045) * ([0, 5, 6].includes(weekday) ? 1.35 : 0.9) * (0.75 + roll() * 0.5));
    const times = Array.from({ length: many }, () => start + (8 + (roll() + roll()) * 7) * 36e5).sort((a, b) => a - b);
    for (const at of times) {
      if (at > now - 4 * 6e4) continue;
      const age = (now - at) / DAY, who = people[Math.floor(roll() ** 1.6 * people.length)], direct = roll() < 0.7, fate = roll();
      const cancelled = age > 3 && fate < 0.02, refunded = age > 10 && fate > 0.992, unpaid = age < 3 && fate < 0.07;
      const payment_status = refunded ? 'refunded' : cancelled || unpaid ? 'pending' : 'success', paid = payment_status === 'success';
      const step = !paid ? (unpaid ? 'pending_payment' : 'cancelled') : age > 6 ? 'delivered' : age > 2.5 ? (fate < 0.45 ? 'shipped' : 'delivered') : age > 1 ? (fate < 0.6 ? 'processing' : 'shipped') : fate < 0.75 ? 'paid' : 'processing';
      const order = {
        id: uuid(roll), order_number: `JV-DEMO-${++n}`, customer_id: null, customer_name: who.name, customer_email: who.email, customer_phone: who.phone,
        delivery_address: who.address, status: step, payment_status, payment_method: direct || unpaid ? 'vendor_direct' : 'paystack',
        manual_payment_submitted_at: null, manual_payment_sender: null, manual_payment_ref: null, payment_proof_path: null, created_at: iso(at), total_kobo: 0
      };
      const basket = new Set([pick(weighted)]);
      while (roll() < 0.34 && basket.size < 4) basket.add(pick(weighted));
      for (const p of basket) {
        const quantity = p.price_kobo < 4e6 && roll() < 0.3 ? 2 + Math.floor(roll() * 3) : 1, line = p.price_kobo * quantity, commission = Math.round(line * HOME.commission_bps / 1e4);
        order.total_kobo += line;
        order_items.push({ id: uuid(roll), order_id: order.id, product_id: p.id, vendor_id: VENDOR, title_snapshot: p.title, quantity, line_total_kobo: line, commission_kobo: commission, vendor_net_kobo: line - commission, fulfillment_status: step, created_at: order.created_at });
      }
      orders.push(order);
    }
  }
  // Three transfers wait to be checked, so there is always one to confirm.
  const last = orders.filter((o) => o.payment_status === 'success').slice(-3);
  last.forEach((o, i) => {
    Object.assign(o, { payment_status: 'pending', status: 'pending_payment', payment_method: 'vendor_direct', manual_payment_submitted_at: iso(Math.min(now - 6e4, Date.parse(o.created_at) + 6e5)), manual_payment_sender: o.customer_name, manual_payment_ref: `DEMO-REF-${7301 + i}`, payment_proof_path: `receipt-${o.id}` });
    order_items.filter((x) => x.order_id === o.id).forEach((x) => { x.fulfillment_status = 'pending_payment'; });
  });

  const weekly = [], charges = [];
  for (let w = 26; w >= 1; w--) {
    const card = new Set(orders.filter((o) => o.payment_method === 'paystack' && o.payment_status === 'success' && Date.parse(o.created_at) > now - (w + 1) * 7 * DAY && Date.parse(o.created_at) <= now - w * 7 * DAY).map((o) => o.id));
    const rows = order_items.filter((i) => card.has(i.order_id)), id = uuid(roll);
    rows.forEach((i) => { i.payout_id = id; });
    if (rows.length) weekly.push({ id, vendor_id: VENDOR, amount_kobo: rows.reduce((t, i) => t + i.vendor_net_kobo, 0), status: 'paid', paystack_transfer_code: `DEMO-TRF-${1000 + 27 - w}`, created_at: iso(now - (w * 7 - 1) * DAY) });
  }
  // Commission is shown as settled: the demo must never ask anyone to send money.
  for (const o of orders.filter((x) => x.payment_method === 'vendor_direct' && x.payment_status === 'success').slice(-100)) {
    charges.push({ id: uuid(roll), vendor_id: VENDOR, order_id: o.id, amount_kobo: order_items.filter((i) => i.order_id === o.id).reduce((t, i) => t + i.commission_kobo, 0), status: 'paid', submitted_reference: 'DEMO', submitted_at: o.created_at, paid_at: o.created_at, created_at: o.created_at });
  }

  const theme = { preset: 'paper', accent: '#a64f30', headline: 'Made slowly. Used every day.', pins: [products[3].id, products[1].id], offer: { text: 'Free delivery in Abuja this week', ends: lagosDay(now + 6 * DAY) } };
  return {
    now,
    profiles: [{ id: USER, role: 'vendor', full_name: 'Sample Seller', phone: '08000000000', avatar_url: null }],
    categories: structuredClone(CATEGORIES),
    vendors: [{
      id: VENDOR, owner_id: USER, slug: 'ada-ceramics', name: 'Ada Ceramics (sample)', tagline: 'Hand-thrown stoneware from Abuja', about: 'A made-up store that shows what selling on JOVAN looks like. It makes mugs, bowls and vases by hand.',
      logo_url: picture('pot', '#f7f2e9', '#a64f30'), banner_url: null, category_id: HOME.id, status: 'published', plan: 'pro', featured_until: iso(now + 24 * DAY), published_at: iso(now - DAYS * DAY), created_at: iso(now - DAYS * DAY),
      accept_card: true, accept_transfer: true, paystack_subaccount_code: 'DEMO', delivery_fee_kobo: 350000, free_delivery_threshold_kobo: 10000000, theme
    }],
    products, orders, order_items, payouts: weekly, commission_charges: charges,
    vendor_payout_accounts: [{ vendor_id: VENDOR, bank_name: 'Sample Bank', account_number: '0000000000', account_last4: '0000', account_name: 'Ada Ceramics (sample)' }],
    vendor_payment_accounts: [{ vendor_id: VENDOR, bank_name: 'Sample Bank', account_number: '0000000000', account_name: 'Ada Ceramics (sample)', hold_minutes: 60, active: true, payment_link: null, instructions: 'Use your order number as the transfer note.' }],
    discount_codes: [['WELCOME10', 'percent', 10, 214, null, null, true], ['GIFT5000', 'fixed', 500000, 63, 200, 21, true], ['XMAS15', 'percent', 15, 388, 400, -6, false]]
      .map(([code, kind, value, uses, max_uses, ends, active], i) => ({ code, kind, value, uses, max_uses, ends_at: ends === null ? null : iso(now + ends * DAY), active, vendor_id: VENDOR, created_at: iso(now - (20 + i * 30) * DAY) })),
    reviews: Array.from({ length: 24 }, (_, i) => { const [rating, title, body] = REVIEWS[i % REVIEWS.length]; return { id: uuid(roll), vendor_id: VENDOR, product_id: pick(products).id, rating, title, body, status: 'published', created_at: iso(now - (1 + i * 4.3) * DAY) }; }),
    notifications: last.slice().reverse().map((o, i) => ({ id: uuid(roll), user_id: USER, title: 'A payment to check', body: `${o.customer_name} sent a transfer for ${o.order_number}.`, read_at: i ? iso(now) : null, created_at: o.manual_payment_submitted_at })),
    storefront_versions: [{ id: uuid(roll), vendor_id: VENDOR, source: 'manual', created_at: iso(now - 12 * DAY), snapshot: { ...theme, preset: 'harmattan', accent: '#9c4a2a', headline: 'From our wheel to your table.' } }],
    ai_usage: [{ vendor_id: VENDOR, period: `${iso(now).slice(0, 8)}01`, used: 6, limit_count: 20 }],
    account_bundles: [], store_follows: [], wishlists: []
  };
}

/* ── Visitors, worked out from the orders so the two always agree ── */
export function trafficFor(store, days, at = Date.now()) {
  const perDay = new Map();
  for (const o of store.orders) { const d = lagosDay(Date.parse(o.created_at)); perDay.set(d, (perDay.get(d) || 0) + 1); }
  const all = [...perDay].map(([d, k], i) => { const visitors = Math.round(k * (24 + (i * 7) % 9)); return { d, visitors, views: Math.round(visitors * 3.1) }; });
  const from = lagosDay(at - (days - 1) * DAY), total = all.filter((x) => x.d >= from).reduce((t, x) => t + x.visitors, 0);
  const split = (list) => list.map(([name, share]) => ({ name, n: Math.round(total * share) }));
  const sold = new Map();
  for (const i of store.order_items) if (lagosDay(Date.parse(i.created_at)) >= from) sold.set(i.product_id, (sold.get(i.product_id) || 0) + 1);
  const roll = dice(Math.floor(at / 6e5)), live = store.products.filter((p) => p.status === 'active');
  return {
    since: iso(store.now - (DAYS + 1) * DAY), days: all, looked: Math.round(total * 0.64),
    sources: split([['instagram', 0.38], ['whatsapp', 0.27], ['jovan', 0.17], ['direct', 0.11], ['google', 0.07]]),
    devices: split([['phone', 0.83], ['computer', 0.13], ['tablet', 0.04]]),
    cities: split([['Lagos', 0.44], ['Abuja', 0.25], ['Port Harcourt', 0.1], ['Ibadan', 0.08], ['Enugu', 0.06]]),
    products: store.products.map((p) => ({ id: p.id, views: (sold.get(p.id) || 0) * 31 + 40 })).sort((a, b) => b.views - a.views),
    recent: live.length ? Array.from({ length: 6 }, (_, i) => ({ at: iso(at - (i * 4 + 1 + roll() * 3) * 6e4), title: roll() < 0.8 ? live[Math.floor(roll() * live.length)].title : null, source: ['instagram', 'whatsapp', 'jovan'][Math.floor(roll() * 3)], device: 'phone', city: ['Lagos', 'Abuja', 'Ibadan'][Math.floor(roll() * 3)] })) : [],
    followers: 1846, saves: 932
  };
}

/* ── A small stand-in for the parts of the database client the pages use ── */
const like = (value, pattern) => String(value ?? '').toLowerCase().includes(pattern.replace(/^%|%$/g, '').toLowerCase());
const TESTS = {
  eq: (v, x) => v === x, neq: (v, x) => v !== x, in: (v, x) => x.includes(v), is: (v, x) => (v ?? null) === x, notis: (v, x) => (v ?? null) !== x,
  gte: (v, x) => v >= x, lte: (v, x) => v <= x, ilike: like
};
const ID_COLUMN = { discount_codes: 'code', vendor_payout_accounts: 'vendor_id', vendor_payment_accounts: 'vendor_id' };
const UNIQUE = { discount_codes: (r) => r.code, products: (r) => r.slug };
const DEFAULTS = { discount_codes: { uses: 0, active: true }, products: { kind: 'product', status: 'active', images: [] } };

export function createDemo(storage) {
  let saved = null;
  try { saved = JSON.parse(storage?.getItem(KEY) || 'null'); } catch { /* start fresh */ }
  if (!saved?.at || Date.now() - saved.at > DAY) saved = { at: Date.now(), log: [] };
  const store = buildStore(saved.at), files = new Map();

  const matches = (row, tests) => tests.every(([op, column, x]) => (op === 'or' ? x.some(([o, c, y]) => TESTS[o](row[c], y)) : TESTS[op](row[column], x)));
  function apply({ op, table, tests = [], rows, patch }) {
    const list = (store[table] ||= []), key = ID_COLUMN[table] || 'id';
    if (op === 'insert') list.push(...rows.map((r) => structuredClone(r)));
    else if (op === 'upsert') for (const r of rows) { const old = list.find((x) => x[key] === r[key]); if (old) Object.assign(old, r); else list.push({ ...r }); }
    else if (op === 'update') { const hit = list.filter((r) => matches(r, tests)); hit.forEach((r) => Object.assign(r, structuredClone(patch))); return hit; }
    else if (op === 'delete') store[table] = list.filter((r) => !matches(r, tests));
    return rows || [];
  }
  function change(entry) {
    const out = apply(entry);
    saved.log.push(entry);
    try { storage?.setItem(KEY, JSON.stringify(saved)); } catch { /* the tab is full: it still works until a reload */ }
    return out;
  }
  saved.log.forEach(apply);
  try { storage?.setItem(KEY, JSON.stringify(saved)); } catch { /* storage blocked */ }

  const listing = (p) => ({ ...p, vendor_slug: store.vendors[0].slug, vendor_name: store.vendors[0].name, category_slug: store.categories.find((c) => c.id === p.category_id)?.slug });
  const earned = () => {
    const paid = new Map(store.orders.filter((o) => o.payment_status === 'success').map((o) => [o.id, o])), rows = store.order_items.filter((i) => paid.has(i.order_id)), sum = (l) => l.reduce((t, i) => t + i.vendor_net_kobo, 0);
    return [{ vendor_id: VENDOR, lifetime_kobo: sum(rows), unsettled_kobo: sum(rows.filter((i) => !i.payout_id && paid.get(i.order_id).payment_method !== 'vendor_direct')) }];
  };
  function read(table) {
    const by = (name) => new Map(store[name].map((r) => [r.id, r]));
    if (table === 'order_items' || table === 'commission_charges') { const orders = by('orders'); return store[table].map((r) => ({ ...r, orders: orders.get(r.order_id) })); }
    if (table === 'reviews') { const products = by('products'); return store.reviews.map((r) => ({ ...r, products: products.get(r.product_id) || null })); }
    if (table === 'public_products') return store.products.filter((p) => p.status === 'active').map(listing);
    if (table === 'public_vendors') return store.vendors.filter((v) => v.status === 'published').map((v) => ({ ...v, category_name: store.categories.find((c) => c.id === v.category_id)?.name }));
    if (table === 'vendor_earnings') return earned();
    return store[table] || [];
  }

  class Query {
    constructor(table) { this.q = { table, op: 'select', tests: [], sorts: [], from: 0, to: Infinity }; }
    select(_columns, { count, head } = {}) { Object.assign(this.q, { count, head }); return this; }
    insert(rows) { Object.assign(this.q, { op: 'insert', rows: [rows].flat() }); return this; }
    upsert(rows) { Object.assign(this.q, { op: 'upsert', rows: [rows].flat() }); return this; }
    update(patch) { Object.assign(this.q, { op: 'update', patch }); return this; }
    delete() { this.q.op = 'delete'; return this; }
    not(column, op, x) { this.q.tests.push([`not${op}`, column, x]); return this; }
    or(text) { this.q.tests.push(['or', null, text.split(',').map((part) => { const [column, op, ...x] = part.split('.'); return [op, column, x.join('.')]; })]); return this; }
    order(column, { ascending = true } = {}) { this.q.sorts.push([column, ascending ? 1 : -1]); return this; }
    limit(k) { this.q.to = this.q.from + k - 1; return this; }
    range(from, to) { Object.assign(this.q, { from, to }); return this; }
    single() { this.q.one = true; return this; }
    maybeSingle() { return this.single(); }
    run() {
      const { table, op, tests, sorts, from, to, one, count, head, patch } = this.q;
      if (op !== 'select') {
        let rows = this.q.rows;
        const same = UNIQUE[table];
        if (op === 'insert') {
          rows = rows.map((r) => ({ id: crypto.randomUUID(), created_at: iso(Date.now()), ...DEFAULTS[table], ...r }));
          if (same && rows.some((r) => store[table].some((x) => same(x) === same(r)))) return { data: null, error: { code: '23505', message: 'That already exists.' } };
        }
        const out = change({ op, table, tests, rows, patch });
        return { data: one ? out[0] || null : out, error: null };
      }
      const rows = read(table).filter((r) => matches(r, tests));
      const order = (a, b) => { for (const [c, way] of sorts) if (a[c] !== b[c]) return (a[c] ?? '') > (b[c] ?? '') ? way : -way; return 0; };
      const page = rows.sort(order).slice(from, to + 1).map((r) => ({ ...r }));
      return { data: head ? null : one ? page[0] || null : page, count: count ? rows.length : null, error: null };
    }
    then(done, failed) { return Promise.resolve().then(() => this.run()).then(done, failed); }
  }
  for (const op of ['eq', 'neq', 'in', 'is', 'gte', 'lte', 'ilike']) Query.prototype[op] = function (column, x) { this.q.tests.push([op, column, x]); return this; };

  const session = { user: { id: USER, email: 'seller@example.com' } };
  const client = {
    from: (table) => new Query(table),
    rpc: async (name, args) => ({ data: name === 'vendor_traffic' ? trafficFor(store, args.p_days) : null, error: null }),
    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      resetPasswordForEmail: async () => ({ error: null }), signOut: async () => ({ error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } })
    },
    storage: { from: () => ({
      upload: async (path, file) => { try { files.set(path, await shrink(file)); return { error: null }; } catch { return { error: { message: 'That picture could not be read.' } }; } },
      getPublicUrl: (path) => ({ data: { publicUrl: files.get(path) } }),
      createSignedUrl: async (path) => ({ data: { signedUrl: receipt(store.orders.find((o) => o.payment_proof_path === path)) }, error: null })
    }) }
  };

  /** The few things the pages ask JOVAN's server to do. */
  async function api(path, { body } = {}) {
    const action = new URL(path, 'http://demo').searchParams.get('action');
    if (action === 'confirm-transfer') {
      change({ op: 'update', table: 'orders', tests: [['eq', 'id', body.order_id]], patch: { payment_status: 'success', status: 'paid' } });
      change({ op: 'update', table: 'order_items', tests: [['eq', 'order_id', body.order_id]], patch: { fulfillment_status: 'paid' } });
    }
    return action === 'bizledger-status' ? { available: false } : { ok: true };
  }
  return { client, api, store, reset: () => { try { storage?.removeItem(KEY); } catch { /* storage blocked */ } } };
}

/** Small enough to keep in the tab. */
async function shrink(file) {
  const image = await createImageBitmap(file), k = Math.min(1, 480 / Math.max(image.width, image.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(image.width * k), height: Math.round(image.height * k) });
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/webp', 0.8);
}

function receipt(order) {
  if (!order) return '';
  const naira = `NGN ${(order.total_kobo / 100).toLocaleString('en-NG')}`;
  const line = (y, a, b) => `<text x="40" y="${y}" fill="#666" font-size="17">${a}</text><text x="40" y="${y + 27}" font-size="22">${b}</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="520" viewBox="0 0 420 520" font-family="Arial,sans-serif"><rect width="420" height="520" fill="#fff"/><text x="40" y="60" font-size="26" font-weight="700">Sample receipt</text><text x="40" y="118" font-size="36" font-weight="700">${naira}</text>${line(175, 'From', order.manual_payment_sender)}${line(245, 'To', 'Ada Ceramics (sample)')}${line(315, 'Reference', order.manual_payment_ref)}${line(385, 'Order', order.order_number)}<text x="40" y="480" fill="#a33" font-size="17">Made up for the JOVAN demo. Not a payment.</text></svg>`;
  return URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
}

let running = null;
/** One store for the page, made the first time it is asked for. */
export function demo() {
  if (!running) { let tab = null; try { tab = window.sessionStorage; } catch { /* storage blocked */ } running = createDemo(tab); }
  return running;
}
