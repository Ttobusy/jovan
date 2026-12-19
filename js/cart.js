// Cart persisted in localStorage. Money is always kobo.
const KEY = 'jovan.cart.v1';
const EVT = 'jovan:cart';

function read() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((i) => i && i.productId && i.qty > 0) : [];
  } catch { return []; }
}

function write(items) {
  localStorage.setItem(KEY, JSON.stringify(items));
  window.dispatchEvent(new CustomEvent(EVT, { detail: items }));
}

export function getCart() { return read(); }
export function cartCount() { return read().reduce((n, i) => n + i.qty, 0); }
export function cartTotal() { return read().reduce((n, i) => n + i.priceKobo * i.qty, 0); }

export function addToCart(item, qty = 1) {
  const items = read();
  const existing = items.find((i) => i.productId === item.productId);
  if (existing) existing.qty = Math.min(existing.qty + qty, 99);
  else items.push({
    productId: item.productId,
    title: item.title,
    priceKobo: item.priceKobo,
    image: item.image || '',
    vendorId: item.vendorId,
    vendorName: item.vendorName,
    vendorSlug: item.vendorSlug,
    qty: Math.min(Math.max(1, qty), 99)
  });
  write(items);
}

export function updateQty(productId, qty) {
  const items = read().map((i) => i.productId === productId ? { ...i, qty: Math.max(1, Math.min(99, qty)) } : i);
  write(items);
}

export function removeFromCart(productId) {
  write(read().filter((i) => i.productId !== productId));
}

export function clearCart() { write([]); }

export function onCartChange(fn) {
  window.addEventListener(EVT, () => fn(read()));
  window.addEventListener('storage', (e) => { if (e.key === KEY) fn(read()); });
}
