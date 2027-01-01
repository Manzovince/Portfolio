// Réseau d'abord, copie locale en secours : jouable hors ligne après une visite
const C = 'ascendance-24', F = ['./', 'style.css?v=24', 'manifest.webmanifest', 'icon-192.png', 'vendor/three.module.min.js', 'vendor/BufferGeometryUtils.js', ...['charge', 'arrivee', 'interface', 'reglages', 'sauvegarde', 'carnet', 'details', 'cadre', 'reflets', 'adm', 'aile', 'air', 'controles', 'decor', 'decouvertes', 'domaine', 'effets', 'etat', 'faune', 'geo', 'formes', 'structures', 'traces', 'betes', 'nature', 'remontees', 'gl', 'main', 'marche', 'meteo', 'monde', 'ouvrages', 'perso', 'pilote', 'pnj', 'sangle', 'highline', 'aerodrome', 'avion', 'cockpit', 'relief', 'son', 'tresors', 'ui', 'cielico', 'util', 'voile', 'zone'].map(f => `js/${f}.js?v=24`)];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(F))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('ascendance-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(e.request, k))); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
