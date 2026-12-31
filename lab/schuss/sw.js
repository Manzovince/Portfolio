// Réseau d'abord, copie locale en secours : jouable hors ligne après une visite
const C = 'schuss-23', F = ['./', 'style.css?v=23', 'manifest.webmanifest', 'icon-192.png', 'vendor/three.module.min.js', 'vendor/BufferGeometryUtils.js', ...['charge', 'arrivee', 'interface', 'reglages', 'sauvegarde', 'carnet', 'details', 'cadre', 'main', 'adm', 'robot', 'controles', 'decor', 'domaine', 'effets', 'etat', 'faune', 'geo', 'formes', 'structures', 'betes', 'gl', 'meteo', 'monde', 'ouvrages', 'perso', 'luges', 'pnj', 'relief', 'ski', 'son', 'ui', 'cielico', 'util', 'lieux', 'secrets', 'bijoux', 'decouvertes', 'village', 'bourg', 'attelage', 'traineau', 'habitants', 'freestyle', 'parc', 'tremplin', 'envol', 'est', 'perche', 'bob', 'gouttiere', 'refuge', 'veillee'].map(f => `js/${f}.js?v=23`)];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(F))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('schuss-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(e.request, k))); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
