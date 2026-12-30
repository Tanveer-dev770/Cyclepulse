/* CyclePulse Service Worker for offline PWA shell caching */
const CACHE_NAME = 'cyclepulse-v6.1.0';
const APP_SHELL = [
  './',
  './index.html',
  './login.html',
  './admin.html',
  './manifest.json',
  './css/styles.css',
  './icons/icon-192.svg',
  './icons/icon-512.svg',
  './js/constants.js',
  './js/ie-math.js',
  './js/auth.js',
  './js/store.js',
  './js/bulletin.js',
  './js/harmonic.js',
  './js/canvas.js',
  './js/downtime.js',
  './js/vsm.js',
  './js/history.js',
  './js/export.js',
  './js/pdf-export.js',
  './js/login.js',
  './js/admin.js',
  './js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin === self.location.origin) {
    // Always fetch runtime Supabase config fresh so Vercel redeployments apply immediately.
    if (requestUrl.pathname.endsWith('/supabase-config.js')) {
      event.respondWith(
        fetch(event.request, { cache: 'no-store' }).catch(() => caches.match(event.request))
      );
      return;
    }

    // Network-first for same-origin shell & scripts so updates arrive without stale cache.
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => caches.match(event.request))
    );
  } else {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => caches.match(event.request))
    );
  }
});
