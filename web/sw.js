// LogiPlanWP Service Worker — network-first with cache-busting so updates appear immediately
const CACHE_NAME = 'logiplanwp-v6';
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './styles.css?v=6',
  './manifest.webmanifest',
  './js/app.js?v=6',
  './js/data.js',
  './js/i18n.js',
  './js/packer.js',
  './js/renderer3d.js',
  './assets/wp-logo.png',
  './assets/wp-logo-192.png',
  './assets/wellplast-bg.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Bypass browser HTTP cache on network fetch so GitHub Pages updates load immediately!
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request, { cache: 'no-cache' })
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then((cached) => cached || caches.match('./index.html')))
  );
});
