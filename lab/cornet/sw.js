// Réseau d'abord pour les fichiers de l'app, cache d'abord pour la physique (URL versionnée) : jouable hors ligne après une visite
const C = 'cornet-1', RAPIER = 'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.12.0/rapier.es.js';
const F = ['./', 'style.css?v=1', 'vendor/three.module.min.js', RAPIER, ...['main', 'phys', 'view', 'motion', 'audio', 'geo', 'faces', 'store', 'styles', 'tables', 'ui', 'glsl'].map(f => `js/${f}.js?v=1`)];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(F))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('cornet-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = e.request.url; if (e.request.method !== 'GET') return;
  if (u === RAPIER) return e.respondWith(caches.match(u).then(h => h || fetch(e.request)));
  if (!u.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(e.request, k))); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});
