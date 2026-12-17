// Offline cache: network first, falling back to the cached copy.
const C = 'echos-v1';
const FILES = ['./', 'index.html', 'style.css?v=1', 'game.js?v=1', 'data.js?v=1', 'art.js?v=1', 'print.html', 'print.js?v=1', 'icon.svg', 'manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(C).then(c => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request)));
});
