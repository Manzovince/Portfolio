// Hors ligne : tuiles et three.js en cache d'abord ; pages et scripts réseau d'abord (mises à jour), cache en secours ;
// conditions Open-Meteo réseau d'abord, dernière réponse gardée pour le bateau sans réseau.
const CACHE = 'sls-tiles';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const sameOrigin = u.origin === location.origin;
  if (sameOrigin && (u.pathname.includes('/data/tiles/') || u.pathname.includes('/vendor/'))) {
    e.respondWith(caches.open(CACHE).then(async (c) => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const r = await fetch(e.request);
      if (r.ok && u.pathname.includes('/data/tiles/')) c.put(e.request, r.clone());   // les tuiles vues restent dispo
      return r;
    }));
  } else if (sameOrigin || u.hostname.endsWith('open-meteo.com')) {
    e.respondWith(fetch(e.request).then((r) => {
      if (r.ok) { const cl = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cl)); }
      return r;
    }).catch(() => caches.open(CACHE).then((c) => c.match(e.request)).then((r) => r || Response.error())));
  }
});
