const CACHE_VERSION = 'nshn-pwa-v6';
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never cache Gemini API calls
  if (url.hostname === 'generativelanguage.googleapis.com') {
    return;
  }

  // Cache-first for Google Fonts
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const fresh = await fetch(request);
          if (fresh && (fresh.ok || fresh.type === 'opaque')) {
            cache.put(request, fresh.clone());
          }
          return fresh;
        } catch (_) {
          return cached || Response.error();
        }
      })
    );
    return;
  }

  // Same-origin requests: network-first for HTML navigation, stale-while-revalidate for assets
  if (url.origin === self.location.origin) {
    if (request.mode === 'navigate' || request.destination === 'document') {
      event.respondWith(
        fetch(request)
          .then((fresh) => {
            if (fresh && fresh.ok) {
              const copy = fresh.clone();
              caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
            }
            return fresh;
          })
          .catch(async () => {
            const cache = await caches.open(CACHE_VERSION);
            return (await cache.match(request)) || (await cache.match('./index.html')) || (await cache.match('./'));
          })
      );
      return;
    }

    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        const cached = await cache.match(request);
        const fetchPromise = fetch(request)
          .then((fresh) => {
            if (fresh && fresh.ok) {
              cache.put(request, fresh.clone());
            }
            return fresh;
          })
          .catch(() => cached);
        return cached || fetchPromise;
      })
    );
  }
});
