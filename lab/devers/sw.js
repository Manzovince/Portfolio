// Réseau d'abord, copie locale en secours : jouable hors ligne après une visite
const C = 'devers-22', F = ['./', 'style.css?v=22', 'manifest.webmanifest', 'icon-192.png', 'vendor/three.module.min.js', 'vendor/BufferGeometryUtils.js', ...['charge', 'arrivee', 'interface', 'reglages', 'sauvegarde', 'carnet', 'details', 'cadre', 'reflets', 'adm', 'controles', 'decor', 'domaine', 'effets', 'etat', 'faune', 'geo', 'formes', 'structures', 'betes', 'nature', 'remontees', 'gl', 'main', 'meteo', 'monde', 'ouvrages', 'perso', 'pilote', 'pnj', 'relief', 'rivaux', 'robot', 'son', 'ui', 'cielico', 'util', 'velo', 'lieux', 'secrets', 'bijoux', 'decouvertes', 'freestyle', 'parc', 'liaisons', 'routes', 'chaussee', 'autos'].map(f => `js/${f}.js?v=22`)];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(F))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('devers-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(e.request, k))); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
