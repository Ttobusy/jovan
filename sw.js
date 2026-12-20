// JOVAN service worker: offline shell. HTML is network-first (never stale),
// static assets are cached and refreshed in the background.
const CACHE = 'jovan-shell-v3';
const SHELL = ['/offline.html', '/css/jovan.css', '/js/env.js', '/js/boot.js', '/js/layout.js', '/js/header.js', '/js/ui.js', '/assets/favicon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => caches.match('/offline.html'))
    );
    return;
  }

  // Network first so a fresh deploy is never hidden behind a stale cache;
  // the cache is only the offline fallback.
  if (/\.(css|js|svg|png|jpg|jpeg|webp|woff2)$/.test(url.pathname)) {
    event.respondWith(
      fetch(req).then((res) => {
        if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone()));
        return res;
      }).catch(() => caches.match(req))
    );
  }
});
