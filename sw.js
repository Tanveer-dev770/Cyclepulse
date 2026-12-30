/* CyclePulse Service Worker for offline PWA shell caching */
const CACHE_NAME = 'cyclepulse-v6.0.0';
const APP_SHELL = [
  './',
  './index.html',
  './login.html',
  './admin.html',
  './manifest.json',
  './supabase-config.js',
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
    event.respondWith(
      caches.match(event.request).then((cached) => {
        const fetchPromise = fetch(event.request)
          .then((response) => {
            if (response && response.status === 200) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
            }
            return response;
          })
          .catch(() => cached);
        return cached || fetchPromise;
      })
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
