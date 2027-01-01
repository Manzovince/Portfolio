// Réseau d'abord, copie locale en secours : jouable hors ligne après une visite
const C = 'azimut-1', F = ['./', 'style.css?v=1', 'manifest.webmanifest', 'icon-192.png', 'vendor/three.module.min.js', 'vendor/BufferGeometryUtils.js', ...['adm', 'arrivee', 'betes', 'bivouac', 'bourg', 'cadre', 'carnet', 'carte', 'charge', 'cielico', 'controles', 'course', 'decor', 'decouvertes', 'details', 'domaine', 'echauffe', 'effets', 'etat', 'formes', 'geo', 'gl', 'interface', 'lieux', 'main', 'meteo', 'modeles', 'monde', 'nature', 'ouvrages', 'perso', 'plan-ville', 'reflets', 'relief', 'remontees', 'secrets', 'son', 'structures', 'ui', 'util', 'ville'].map(f => `js/${f}.js?v=1`)];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(F))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('azimut-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(e.request, k))); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
