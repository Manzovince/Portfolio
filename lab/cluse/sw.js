// Réseau d'abord, copie locale en secours : jouable hors ligne après une visite
const C = 'cluse-5', F = ['./', 'style.css?v=5', 'manifest.webmanifest', 'icon-192.png', 'courant.z.bin?v=5', 'fond.z.bin?v=5', 'vendor/three.module.min.js', 'vendor/BufferGeometryUtils.js', ...['adm', 'arrivee', 'bateau', 'batir', 'betes', 'bourg', 'cadre', 'charge', 'cielico', 'controles', 'costume', 'cote', 'cours', 'decor', 'details', 'domaine', 'eau', 'echauffe', 'effets', 'etat', 'faune', 'faune-cote', 'faune-eau', 'fjord', 'flotte', 'formes', 'geo', 'gl', 'havre', 'interface', 'kayak', 'main', 'marche', 'meteo', 'monde', 'nature', 'ouvrages', 'perso', 'reflets', 'relief', 'remontees', 'riviere', 'robot', 'son', 'structures', 'ui', 'util', 'village'].map(f => `js/${f}.js?v=5`)];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(F))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('cluse-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(e.request, k))); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
