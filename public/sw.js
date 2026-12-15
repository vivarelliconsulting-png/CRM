// iOGestisco Service Worker: lets the CRM install as an app and open fast (or offline, as far as the app shell goes).
// It caches only the app itself — pages, scripts, styles, fonts, icons — never the CRM's data: /api/* (records, documents,
// login) always goes to the server, so what you see is current and nothing private stays in the browser's cache.
// The build (vite.config.ts) writes the version and the list of files below; each new build replaces the old cache.
const VERSION = '__BUILD__';
const PRECACHE = /* __PRECACHE__ */ [];
const CACHE = `iogestisco-${VERSION}`;
const SHELL = '/index.html';

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll([SHELL, '/manifest.json', ...PRECACHE]))
      .then(() => self.skipWaiting()) // the page shell is network-first, so taking over at once is safe
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('iogestisco-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // data, documents, login: always the network, never stored

  // Pages: the server's fresh copy when it answers (so a new version shows up at once), the stored one when it does not.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then(cache => cache.put(SHELL, copy));
          }
          return res;
        })
        .catch(() => caches.match(SHELL))
    );
    return;
  }

  // Built files have their content hash in the name and never change: from the cache, else fetched and kept.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(cache => cache.put(req, copy));
        }
        return res;
      }))
    );
    return;
  }

  // Icons, manifest: the stored copy at once, refreshed in the background.
  event.respondWith(
    caches.match(req).then(hit => {
      const fresh = fetch(req).then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(cache => cache.put(req, copy));
        }
        return res;
      }).catch(() => hit); // offline: the stored copy is all there is
      return hit || fresh;
    })
  );
});
