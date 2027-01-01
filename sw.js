// JOVAN service worker. Pages come from the network first, so nobody sees an
// old one; the cache is the offline fallback. Fonts and film pictures never
// change under the same address, so they are served from the cache at once.
const CACHE = 'jovan-shell-v10';
const SHELL = ['/offline.html', '/css/jovan.css', '/css/fonts.css', '/js/env.js', '/js/boot.js', '/js/layout.js', '/js/logo.js', '/js/header.js', '/js/ui.js', '/js/vendor/supabase.js', '/assets/favicon.svg'];
const FIXED = /^\/assets\/(film|fonts)\//;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function keep(event, req, res) {
  if (res.status === 200) {
    const copy = res.clone(); // must be taken before the page reads the answer
    event.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => null)); // storage may be full
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match('/offline.html')));
  } else if (FIXED.test(url.pathname)) {
    event.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => keep(event, req, res))));
  } else if (/\.(css|js|svg|png|jpg|jpeg|webp|woff2)$/.test(url.pathname)) {
    event.respondWith(fetch(req).then((res) => keep(event, req, res)).catch(() => caches.match(req)));
  }
});
