// Balise : coquille en réseau d'abord, tuiles de carte en cache d'abord (hors-ligne).
const V = 'balise-v1';
const TILES = 'balise-tiles';
const SHELL = ['./', 'index.html', 'style.css?v=1', 'app.js?v=1', 'geo.js?v=1', 'vendor/leaflet.js', 'vendor/leaflet.css',
  'vendor/images/layers.png', 'vendor/images/marker-icon.png', 'manifest.webmanifest', 'icon.svg', 'icon-180.png'];
const TILE_HOSTS = /opentopomap\.org|data\.geopf\.fr|waymarkedtrails\.org/;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => Promise.allSettled(SHELL.map(u => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== TILES).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (TILE_HOSTS.test(url.hostname)) {
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(req.url);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req.url, res.clone());
      return res;
    }));
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith(fetch(req).then(res => {
    if (res.ok) caches.open(V).then(c => c.put(req, res.clone()));
    return res;
  }).catch(() => caches.match(req).then(r => r || caches.match(req, { ignoreSearch: true }))));
});
