import * as G from './geo.js?v=1';

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
// ?sim ou ?sim=25 : rejoue le parcours (m par tick) au lieu du vrai GPS, pour tester.
const SIM = params.has('sim') ? (+params.get('sim') || 12) : 0;
let simClock = Date.now();
const now = () => SIM ? simClock : Date.now();

const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('balise.' + k)) ?? d; } catch { return d; } },
  set(k, v) {
    try { localStorage.setItem('balise.' + k, JSON.stringify(v)); }
    catch { toast('Stockage plein : supprimez d’anciens parcours.'); }
  },
  del(k) { localStorage.removeItem('balise.' + k); },
};
const settings = Object.assign({ base: 'ign', trails: false, alert: 50, pace: 1, tab: 'mine',
  ideas: { drive: 100, hours: 10, up: 1000, tags: [], sort: 'drive' }, filtersOpen: innerWidth >= 820 }, store.get('settings', {}));
const saveSettings = () => store.set('settings', settings);
let trails = store.get('trails', []);
let outings = store.get('outings', []);
const saveTrails = () => store.set('trails', trails);
const saveOutings = () => store.set('outings', outings);

let view = 'home';
let cur = null;      // { trail, reversed, r }
let hike = null;     // randonnée en cours
let lastFix = null;
let follow = false;
let heading = null;
let centerOnFirstFix = false;

// ---------- formats ----------
const esc = s => String(s ?? '').replace(/[<&>"]/g, c => ({ '<': '&lt;', '&': '&amp;', '>': '&gt;', '"': '&quot;' }[c]));
const fr = (n, d = 0) => n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
function km(m, html = true) {
  const [v, u] = m < 1000 ? [fr(Math.round(m / 10) * 10), 'm'] : [fr(m / 1000, m < 10000 ? 2 : 1), 'km'];
  return html ? `${v}<small>${u}</small>` : `${v} ${u}`;
}
const meters = (m, html = true) => html ? `${fr(Math.round(m))}<small>m</small>` : `${fr(Math.round(m))} m`;
function dur(h) {
  const t = Math.round(h * 60), H = Math.floor(t / 60), M = t % 60;
  return H ? `${H} h ${String(M).padStart(2, '0')}` : `${M} min`;
}
function clock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
const hm = d => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const day = d => new Date(d).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

let toastT;
function toast(msg, ms = 3000) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, ms);
}

// ---------- carte ----------
const map = L.map('map', { zoomControl: false, maxZoom: 18, worldCopyJump: true }).setView([45.5, 3], 6);
const ign = (layer, fmt) => 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=' + layer +
  '&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=' + fmt;
const BASES = {
  ign: L.tileLayer(ign('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'image/png'), { maxZoom: 18, attribution: '© IGN – Géoplateforme' }),
  topo: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 18, maxNativeZoom: 17, subdomains: 'abc',
    attribution: '© OpenStreetMap, SRTM · <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)' }),
  sat: L.tileLayer(ign('ORTHOIMAGERY.ORTHOPHOTOS', 'image/jpeg'), { maxZoom: 18, attribution: '© IGN – Géoplateforme' }),
};
const overlay = L.tileLayer('https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png', { maxZoom: 18, opacity: .85,
  attribution: '<a href="https://hiking.waymarkedtrails.org">Waymarked Trails</a>' });
let base = null;
function setBase(k) {
  if (!BASES[k]) k = 'ign';
  if (base) map.removeLayer(base);
  base = BASES[k].addTo(map);
  base.bringToBack();
  settings.base = k; saveSettings();
  document.querySelectorAll('input[name=base]').forEach(i => i.checked = i.value === k);
}
function setOverlay(on) {
  settings.trails = on; saveSettings();
  $('#ovTrails').checked = on;
  on ? overlay.addTo(map) : map.removeLayer(overlay);
}
setBase(settings.base);
setOverlay(settings.trails);
document.querySelectorAll('input[name=base]').forEach(i => i.onchange = () => setBase(i.value));
$('#ovTrails').onchange = e => setOverlay(e.target.checked);
map.on('click', () => $('#layers').hidden = true);
map.on('dragstart', () => { if (follow) { follow = false; $('#locateBtn').classList.remove('on'); } });

const routeLayer = L.layerGroup().addTo(map);
const walkedLine = L.polyline([], { color: '#1971c2', weight: 5, opacity: .85 }).addTo(map);
const hoverMarker = L.marker([0, 0], { icon: L.divIcon({ className: '', html: '<div class="hover-dot"></div>', iconSize: [14, 14] }), interactive: false });
const meMarker = L.marker([0, 0], { icon: L.divIcon({ className: '', html: '<div class="me-dot"><div class="me-cone" hidden></div></div>', iconSize: [20, 20] }), zIndexOffset: 1000, interactive: false });
const meAcc = L.circle([0, 0], { radius: 1, color: '#1971c2', weight: 1, opacity: .4, fillOpacity: .1, interactive: false });
const pin = (cls, txt) => L.divIcon({ className: '', html: `<div class="pin ${cls}">${txt}</div>`, iconSize: [26, 26] });

function drawRoute(r, wpts = []) {
  routeLayer.clearLayers();
  const ll = r.pts.map(p => [p[0], p[1]]);
  L.polyline(ll, { color: '#fff', weight: 9, opacity: .9, interactive: false }).addTo(routeLayer);
  L.polyline(ll, { color: '#e8590c', weight: 5, interactive: false }).addTo(routeLayer);
  // chevrons de sens tous les ~600 m
  const step = Math.max(400, r.total / 25);
  for (let a = step / 2; a < r.total - step / 3; a += step) {
    const p = G.pointAt(r, a), q = G.pointAt(r, a + 15);
    const b = G.bearing(p, q);
    L.marker(p, { interactive: false, icon: L.divIcon({ className: '', iconSize: [14, 14],
      html: `<svg width="14" height="14" viewBox="0 0 14 14" style="transform:rotate(${b}deg)"><path d="M3 10 7 4l4 6" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>` }) }).addTo(routeLayer);
  }
  for (const w of wpts) L.marker([w.lat, w.lon], { icon: L.divIcon({ className: '', html: '<div class="pin wpt"></div>', iconSize: [14, 14] }) })
    .bindTooltip(esc(w.name) || 'Point', { direction: 'top', offset: [0, -6] }).addTo(routeLayer);
  if (!r.loop) L.marker(r.pts.at(-1), { icon: pin('end', 'A'), interactive: false }).addTo(routeLayer);
  L.marker(r.pts[0], { icon: pin('start', r.loop ? '↻' : 'D'), interactive: false }).addTo(routeLayer);
}
function fitRoute(r) {
  const b = L.latLngBounds(r.pts.map(p => [p[0], p[1]]));
  const wide = innerWidth >= 820;
  map.fitBounds(b, { paddingTopLeft: [wide ? 410 : 20, 70], paddingBottomRight: [wide ? 70 : 20, wide ? 30 : innerHeight * .48] });
}
const inFrance = p => p[0] > 41 && p[0] < 51.5 && p[1] > -5.6 && p[1] < 9.9;

// ---------- panneau ----------
function sheet(mode) {
  $('#sheet').classList.toggle('min', mode === 'min');
  $('#sheet').classList.toggle('max', mode === 'max');
}
const content = html => { $('#content').innerHTML = html; $('#content').scrollTop = 0; };

function thumb(pts) {
  const n = Math.min(80, pts.length), s = [];
  for (let i = 0; i < n; i++) s.push(pts[Math.round(i * (pts.length - 1) / (n - 1))]);
  const la = s.map(p => p[0]), lo = s.map(p => p[1]);
  const k = Math.cos(G.rad(la[0]));
  const x0 = Math.min(...lo) * k, y1 = Math.max(...la);
  const span = Math.max(Math.max(...lo) * k - x0, y1 - Math.min(...la)) || 1;
  const w = (Math.max(...lo) * k - x0) / span * 32, h = (y1 - Math.min(...la)) / span * 32;
  const d = s.map(p => `${(6 + (32 - w) / 2 + (p[1] * k - x0) / span * 32).toFixed(1)},${(6 + (32 - h) / 2 + (y1 - p[0]) / span * 32).toFixed(1)}`).join(' ');
  return `<svg class="thumb" viewBox="0 0 44 44"><polyline points="${d}" fill="none" stroke="#e8590c" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

const tabs = () => `<div class="seg tabs">${[['mine', 'Mes parcours'], ['ideas', 'Idées de randos']].map(([v, l]) =>
  `<button data-act="tab" data-v="${v}" class="${settings.tab === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;

function renderHome() {
  view = 'home'; cur = null;
  routeLayer.clearLayers(); walkedLine.setLatLngs([]); map.removeLayer(hoverMarker);
  if (settings.tab === 'ideas') return renderIdeas(true);
  ideasLayer.clearLayers();
  const tl = trails.length ? trails.map(t => `
    <div class="item">${thumb(t.pts)}
      <button class="main" data-act="open" data-id="${t.id}">
        <div class="name">${esc(t.name)}</div>
        <div class="meta">${km(t.stats.total, false)} · ↗ ${meters(t.stats.up, false)} · ~${dur(G.estimateH(t.stats.total, t.stats.up, t.stats.down, settings.pace))}${t.offline ? ' · hors-ligne ✓' : ''}</div>
      </button>
      <button class="x" data-act="delTrail" data-id="${t.id}" aria-label="Supprimer">×</button>
    </div>`).join('')
    : `<div class="empty">Aucun parcours pour l’instant.<br><span class="small">Exportez un .gpx depuis AllTrails, Visorando, IGN Rando, Strava…</span></div>`;
  const ol = outings.map(o => `
    <div class="item">${thumb(o.track.length > 1 ? o.track : [[0, 0], [0, 0]])}
      <button class="main" data-act="outing" data-id="${o.id}">
        <div class="name">${esc(o.name)}</div>
        <div class="meta">${day(o.start)} · ${km(o.walked, false)} · ${dur(o.elapsed / 3600e3)}</div>
      </button>
      <button class="x" data-act="delOuting" data-id="${o.id}" aria-label="Supprimer">×</button>
    </div>`).join('');
  content(`
    ${tabs()}
    <div class="stack"><button class="btn primary big" data-act="import">Importer un GPX</button></div>
    <h3>Mes parcours</h3><div class="list">${tl}</div>
    ${outings.length ? `<h3>Mes sorties</h3><div class="list">${ol}</div>` : ''}
    <p class="muted small" style="margin-top:22px">Les traces restent sur cet appareil.</p>`);
  sheet('mid');
}

const seg = (act, opts, val) => `<div class="seg">${opts.map(([v, l]) =>
  `<button data-act="${act}" data-v="${v}" class="${String(v) === String(val) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
const stat = (k, v, id = '') => `<div class="stat"><div class="v" ${id ? `id="${id}"` : ''}>${v}</div><div class="k">${k}</div></div>`;

function openTrail(id, reversed = false) {
  const trail = trails.find(t => t.id === id);
  if (!trail) return renderHome();
  const pts = reversed ? trail.pts.slice().reverse() : trail.pts;
  cur = { trail, reversed, r: G.analyse(pts) };
  ideasLayer.clearLayers();
  if (!inFrance(pts[0]) && settings.base !== 'topo') { setBase('topo'); toast('Hors de France : carte OpenTopoMap.'); }
  drawRoute(cur.r, trail.wpts);
  walkedLine.setLatLngs([]);
  renderTrail();
  fitRoute(cur.r);
}

function renderTrail() {
  view = 'trail';
  const { trail, r } = cur;
  const h = G.estimateH(r.total, r.up, r.down, settings.pace);
  const sun = G.sunTimes(new Date(), r.pts[0][0], r.pts[0][1]);
  const chips = [`<span class="chip">${r.loop ? 'Boucle' : 'Aller simple'}</span>`];
  if (!r.hasEle) chips.push('<span class="chip warn">Sans altitudes</span>');
  if (sun) {
    chips.push(`<span class="chip">Coucher du soleil ${hm(sun.set)}</span>`);
    const latest = sun.set - h * 3600e3;
    if (latest < Date.now()) chips.push('<span class="chip warn">Partir maintenant = finir de nuit</span>');
    else if (latest - Date.now() < 6 * 3600e3) chips.push(`<span class="chip">Partir avant ${hm(latest)}</span>`);
  }
  if (lastFix) chips.push(`<span class="chip">Départ à ${km(G.dist([lastFix.lat, lastFix.lon], r.pts[0]), false)}</span>`);
  if (trail.offline) chips.push('<span class="chip">Carte hors-ligne ✓</span>');
  content(`
    <button class="link" data-act="home">‹ Mes parcours</button>
    <h2>${esc(trail.name)}</h2>
    <div class="chips">${chips.join('')}</div>
    <div class="stats">
      ${stat('Distance', km(r.total))}${stat('Dénivelé +', meters(r.up))}${stat('Durée est.', dur(h))}
      ${stat('Dénivelé −', meters(r.down))}${stat('Alt. max', meters(r.max))}${stat('Alt. min', meters(r.min))}
    </div>
    <canvas class="profile" id="profile"></canvas>
    <div class="field"><span class="lbl">Mon rythme</span>${seg('pace', [[0.8, 'Tranquille'], [1, 'Régulier'], [1.25, 'Sportif']], settings.pace)}</div>
    <div class="field"><span class="lbl">Sens du parcours</span>${seg('reverse', [[0, 'Tel quel'], [1, 'Inversé']], +cur.reversed)}</div>
    <div class="field"><span class="lbl">Alerte hors-sentier</span>${seg('alert', [[0, 'Non'], [30, '30 m'], [50, '50 m'], [100, '100 m']], settings.alert)}</div>
    <div class="stack">
      <button class="btn primary big" data-act="start">Démarrer la randonnée</button>
      <button class="btn" data-act="offline" id="offBtn">${trail.offline ? 'Mettre à jour la carte hors-ligne' : 'Télécharger la carte hors-ligne'}</button>
      <div class="progress" id="offProg" hidden><div></div></div>
      <div class="row"><button class="btn" data-act="exportTrail">Exporter GPX</button><button class="btn" data-act="rename">Renommer</button></div>
    </div>`);
  sheet('mid');
  profile.bind($('#profile'), r);
}

// ---------- profil altimétrique ----------
const profile = {
  cv: null, r: null, progress: null, hover: null,
  bind(cv, r, progress = null) {
    this.cv = cv; this.r = r; this.progress = progress; this.hover = null;
    const pick = e => {
      const b = cv.getBoundingClientRect(), x = e.clientX - b.left;
      const along = (x - 36) / (b.width - 44) * r.total;
      this.hover = Math.max(0, Math.min(r.total, along));
      hoverMarker.setLatLng(G.pointAt(r, this.hover)).addTo(map);
      this.draw();
    };
    cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); pick(e); };
    cv.onpointermove = e => { if (e.pointerType === 'mouse' || e.buttons) pick(e); };
    cv.onpointerup = cv.onpointercancel = e => { if (e.pointerType !== 'mouse') this.clear(); };
    cv.onpointerleave = () => this.clear();
    this.draw();
  },
  clear() { this.hover = null; map.removeLayer(hoverMarker); this.draw(); },
  draw() {
    const cv = this.cv, r = this.r;
    if (!cv || !cv.isConnected) return;
    const dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
    cv.width = w * dpr; cv.height = h * dpr;
    const c = cv.getContext('2d'); c.scale(dpr, dpr);
    const pl = 36, pr = 8, pt = 10, pb = 18;
    if (!r.hasEle) {
      c.fillStyle = '#6b7468'; c.font = '13px system-ui'; c.textAlign = 'center';
      c.fillText('Pas d’altitude dans ce fichier', w / 2, h / 2); return;
    }
    let lo = Math.floor((r.min >= 0 ? Math.max(0, r.min - 5) : r.min - 5) / 50) * 50, hi = Math.ceil((r.max + 5) / 50) * 50;
    if (hi - lo < 100) hi = lo + 100;
    const X = d => pl + d / r.total * (w - pl - pr);
    const Y = e => pt + (1 - (e - lo) / (hi - lo)) * (h - pt - pb);
    c.font = '10px system-ui'; c.fillStyle = '#8a9187'; c.strokeStyle = '#ece7db'; c.lineWidth = 1;
    for (const e of [lo, (lo + hi) / 2, hi]) {
      c.beginPath(); c.moveTo(pl, Y(e)); c.lineTo(w - pr, Y(e)); c.stroke();
      c.textAlign = 'right'; c.fillText(Math.round(e), pl - 4, Y(e) + 3);
    }
    c.textAlign = 'center';
    const kmStep = r.total > 20000 ? 5000 : r.total > 8000 ? 2000 : r.total > 3000 ? 1000 : 500;
    for (let d = 0; d <= r.total; d += kmStep) c.fillText(fr(d / 1000, kmStep < 1000 ? 1 : 0), X(d), h - 4);
    const path = () => {
      c.beginPath(); c.moveTo(X(0), Y(r.ele[0]));
      const s = Math.max(1, Math.floor(r.pts.length / (w * 1.5)));
      for (let i = s; i < r.pts.length; i += s) c.lineTo(X(r.cum[i]), Y(r.ele[i]));
      c.lineTo(X(r.total), Y(r.ele.at(-1)));
    };
    path(); c.lineTo(X(r.total), h - pb); c.lineTo(X(0), h - pb); c.closePath();
    c.fillStyle = 'rgba(232,89,12,.16)'; c.fill();
    if (this.progress != null) {
      c.save(); c.beginPath(); c.rect(0, 0, X(this.progress), h); c.clip();
      path(); c.lineTo(X(r.total), h - pb); c.lineTo(X(0), h - pb); c.closePath();
      c.fillStyle = 'rgba(25,113,194,.28)'; c.fill(); c.restore();
    }
    path(); c.strokeStyle = '#e8590c'; c.lineWidth = 2; c.lineJoin = 'round'; c.stroke();
    const dot = (d, col) => {
      const e = G.valueAt(r.ele, r.cum, d);
      c.beginPath(); c.arc(X(d), Y(e), 5, 0, 7); c.fillStyle = col; c.fill(); c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke();
    };
    if (this.progress != null) dot(this.progress, '#1971c2');
    if (this.hover != null) {
      const d = this.hover, e = G.valueAt(r.ele, r.cum, d);
      c.strokeStyle = 'rgba(29,42,34,.5)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(X(d), pt); c.lineTo(X(d), h - pb); c.stroke();
      dot(d, '#e8590c');
      const label = `${km(d, false)} · ${fr(Math.round(e))} m`;
      c.font = '600 11px system-ui';
      const tw = c.measureText(label).width + 12, lx = Math.min(w - pr - tw, Math.max(pl, X(d) - tw / 2));
      c.fillStyle = '#1d2a22'; c.beginPath(); c.roundRect(lx, 1, tw, 17, 5); c.fill();
      c.fillStyle = '#fff'; c.textAlign = 'left'; c.fillText(label, lx + 6, 13);
    }
  },
};
addEventListener('resize', () => { profile.draw(); map.invalidateSize(); });

// ---------- import ----------
async function importFiles(files) {
  let last = null;
  for (const f of files) {
    try {
      const g = G.parseGpx(await f.text(), f.name.replace(/\.gpx$/i, ''));
      let pts = g.pts;
      if (pts.filter(p => p[2] != null).length < pts.length * 0.5) {
        toast('Pas d’altitudes dans le GPX : récupération…');
        try { pts = await G.fillElevation(pts); toast('Altitudes ajoutées.'); } catch { toast('Altitudes indisponibles (hors-ligne ?)'); }
      }
      const r = G.analyse(pts);
      const t = { id: uid(), name: g.name, added: Date.now(),
        pts: pts.map(p => [+p[0].toFixed(6), +p[1].toFixed(6), p[2] == null ? null : Math.round(p[2] * 10) / 10]),
        wpts: g.wpts, stats: { total: r.total, up: r.up, down: r.down } };
      trails.unshift(t); last = t;
    } catch (e) { toast(`${f.name} : ${e.message}`); }
  }
  saveTrails();
  if (last) openTrail(last.id);
}
$('#file').onchange = e => { importFiles([...e.target.files]); e.target.value = ''; };
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drop'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('drop'); if (!hike) importFiles([...e.dataTransfer.files]); });

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/gpx+xml' }));
  a.download = name.replace(/[\\/:*?"<>|]+/g, '-') + '.gpx';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ---------- carte hors-ligne ----------
async function downloadOffline() {
  const layers = [base, settings.trails ? overlay : null].filter(Boolean);
  const tiles = G.tilesAlong(cur.r.pts, 11, 16);
  const urls = [];
  for (const l of layers) for (const t of tiles) {
    if (t.z > (l.options.maxNativeZoom ?? l.options.maxZoom)) continue;
    urls.push(L.Util.template(l._url, L.extend({ s: l._getSubdomain(t), x: t.x, y: t.y, z: t.z }, l.options)));
  }
  const btn = $('#offBtn'), bar = $('#offProg');
  btn.disabled = true; bar.hidden = false;
  const cache = await caches.open('balise-tiles');
  let i = 0, done = 0, fail = 0;
  const worker = async () => {
    while (i < urls.length) {
      const u = urls[i++];
      try {
        if (!(await cache.match(u))) {
          const res = await fetch(u, { mode: 'no-cors' });
          if (res.type === 'opaque' || res.ok) await cache.put(u, res); else fail++;
        }
      } catch { fail++; }
      done++;
      bar.firstElementChild.style.width = (done / urls.length * 100) + '%';
      btn.textContent = `Téléchargement… ${done}/${urls.length}`;
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  cur.trail.offline = { base: settings.base, date: Date.now(), n: urls.length };
  saveTrails();
  btn.disabled = false; bar.hidden = true;
  btn.textContent = 'Mettre à jour la carte hors-ligne';
  toast(fail ? `Carte enregistrée (${fail} tuiles manquantes)` : `Carte hors-ligne prête (${urls.length} tuiles, fond ${settings.base === 'topo' ? 'OpenTopoMap' : settings.base === 'sat' ? 'satellite' : 'IGN'})`);
}

// ---------- géolocalisation ----------
let stopWatch = null;
function watchGeo() {
  if (stopWatch) return;
  if (SIM) return simWatch();
  if (!navigator.geolocation) return toast('Géolocalisation indisponible sur cet appareil.');
  const id = navigator.geolocation.watchPosition(p => onFix({
    lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, alt: p.coords.altitude,
    heading: p.coords.heading, speed: p.coords.speed, t: p.timestamp,
  }), err => {
    if (err.code === 1) toast('Localisation refusée. Réglages › Confidentialité › Service de localisation › Sites Safari : « Lorsque l’app est active ».', 7000);
    else if (hike) setGps('Recherche du signal GPS…', true);
  }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 });
  stopWatch = () => { navigator.geolocation.clearWatch(id); stopWatch = null; };
}
function simWatch() {
  let along = hike ? hike.along || 0 : 0;
  const iv = setInterval(() => {
    const r = hike?.route || cur?.r;
    if (!r) return;
    along = Math.min(r.total, along + SIM);
    let [lat, lon] = G.pointAt(r, along);
    const f = along / r.total;
    if (f > .3 && f < .36) { // petit écart perpendiculaire pour tester l'alerte
      const b = G.rad(G.bearing([lat, lon], G.pointAt(r, along + 10)) + 90), k = Math.sin((f - .3) / .06 * Math.PI) * 110;
      lat += Math.cos(b) * k / 111320; lon += Math.sin(b) * k / (111320 * Math.cos(G.rad(lat)));
    }
    simClock += SIM / 1.15 * 1000;
    onFix({ lat, lon, acc: 6, alt: G.valueAt(r.ele, r.cum, along), heading: null, speed: 1.15, t: simClock });
  }, 1000);
  stopWatch = () => { clearInterval(iv); stopWatch = null; };
}
function requestCompass() {
  if (requestCompass.once) return;
  requestCompass.once = true;
  const listen = () => addEventListener('deviceorientation', e => {
    const h = e.webkitCompassHeading ?? (e.absolute && e.alpha != null ? 360 - e.alpha : null);
    if (h != null) { heading = h; drawHeading(); }
  });
  if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
    DeviceOrientationEvent.requestPermission().then(s => s === 'granted' && listen()).catch(() => {});
  } else listen();
}
function drawHeading() {
  const cone = meMarker.getElement()?.querySelector('.me-cone');
  if (!cone) return;
  cone.hidden = heading == null;
  if (heading != null) cone.style.transform = `rotate(${heading}deg)`;
}

function onFix(f) {
  lastFix = f;
  const p = [f.lat, f.lon];
  meMarker.setLatLng(p); meAcc.setLatLng(p).setRadius(f.acc || 1);
  if (!map.hasLayer(meMarker)) { meMarker.addTo(map); meAcc.addTo(map); }
  if (f.heading != null && !isNaN(f.heading) && (f.speed ?? 0) > 0.5) heading = f.heading;
  drawHeading();
  if (centerOnFirstFix) { centerOnFirstFix = false; map.setView(p, Math.max(map.getZoom(), 15)); if (view === 'trail') renderTrail(); }
  else if (follow) map.panTo(p, { animate: true });
  if (hike) trackFix(f);
}

// ---------- randonnée ----------
let wakeLock = null;
async function keepAwake() {
  try { if ('wakeLock' in navigator && document.visibilityState === 'visible') wakeLock = await navigator.wakeLock.request('screen'); } catch {}
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && hike) { keepAwake(); refreshHike(); }
});

let audio = null;
function beep(times = 3) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    audio.resume();
    for (let k = 0; k < times; k++) {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + k * 0.32;
      o.frequency.value = 880; o.type = 'square';
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.25);
    }
  } catch {}
  navigator.vibrate?.([300, 150, 300, 150, 300]);
}

function startHike() {
  const { trail, reversed, r } = cur;
  hike = { trailId: trail.id, name: trail.name, reversed, route: r, start: now(), pauseAcc: 0, pausedAt: null,
    track: [], walked: 0, moving: 0, along: null, maxAlong: 0, off: false, offCount: 0, offAt: 0, offDist: 0,
    arrived: false, alert: settings.alert, pace: settings.pace };
  if (!SIM) simClock = Date.now();
  beep(0); // débloque l'audio iOS pendant le geste
  requestCompass();
  keepAwake();
  follow = true; $('#locateBtn').classList.add('on');
  walkedLine.setLatLngs([]);
  watchGeo();
  renderHike();
  if (lastFix) { map.setView([lastFix.lat, lastFix.lon], 16); trackFix(lastFix); }
  else map.setView(r.pts[0], 16);
  saveHike(true);
}

function setGps(txt, bad = false) {
  const g = $('#gps');
  if (g) { g.textContent = txt; g.classList.toggle('bad', bad); }
}

function trackFix(f) {
  const h = hike;
  if (h.pausedAt) return;
  if (f.acc > 60) { setGps(`Signal GPS faible (± ${Math.round(f.acc)} m)`, true); return; }
  setGps(`GPS ± ${Math.round(f.acc)} m`);
  const p = [f.lat, f.lon], last = h.track.at(-1);
  if (!last || G.dist(last, p) >= Math.max(5, f.acc / 3)) {
    if (last) {
      const d = G.dist(last, p), dt = (f.t - last[3]) / 1000;
      h.walked += d;
      if (dt > 0 && d / dt > 0.2 && d / dt < 4) h.moving += dt;
    }
    h.track.push([+f.lat.toFixed(6), +f.lon.toFixed(6), f.alt == null ? null : Math.round(f.alt), f.t]);
    walkedLine.addLatLng(p);
  }
  const s = G.snap(h.route, p, h.along);
  h.along = s.along; h.maxAlong = Math.max(h.maxAlong, s.along); h.offDist = s.d;
  if (h.startAlong == null) h.startAlong = s.d < 150 ? s.along : null;

  const lim = h.alert;
  if (lim && s.d > lim + Math.min(f.acc, 30) / 2) h.offCount++;
  else if (s.d < (lim || 1e9) * 0.7) {
    h.offCount = 0;
    if (h.off) { h.off = false; $('#offroute').hidden = true; toast('De retour sur le sentier 👍'); }
  }
  if (h.offCount >= 3) {
    if (!h.off) { h.off = true; h.offAt = now(); beep(); }
    else if (now() - h.offAt > 60000) { h.offAt = now(); beep(2); }
    $('#offroute').hidden = false;
    const b = G.bearing(p, [s.lat, s.lon]);
    $('#offArrow').style.transform = `rotate(${b}deg)`;
    $('#offText').textContent = `Le sentier est à ${km(s.d, false)} — suivez la flèche.`;
  }
  if (!h.arrived && h.route.total - s.along < 40 && h.maxAlong > h.route.total * .85) {
    h.arrived = true; beep(1); toast('Vous êtes arrivé ! Appuyez sur « Terminer » pour enregistrer.', 6000);
  }
  refreshHike();
  saveHike();
}

function elapsed(h = hike) {
  return now() - h.start - h.pauseAcc - (h.pausedAt ? now() - h.pausedAt : 0);
}

function etaH(h) {
  const r = h.route, a = h.along ?? 0;
  const rem = G.estimateH(r.total - a, r.cumUp.at(-1) - G.valueAt(r.cumUp, r.cum, a), r.cumDown.at(-1) - G.valueAt(r.cumDown, r.cum, a), h.pace);
  // Après 1 km sur le tracé, on corrige avec l'allure réelle.
  const a0 = h.startAlong ?? 0;
  if (a - a0 > 1000 && h.moving > 600) {
    const exp = G.estimateH(a - a0, G.valueAt(r.cumUp, r.cum, a) - G.valueAt(r.cumUp, r.cum, a0),
      G.valueAt(r.cumDown, r.cum, a) - G.valueAt(r.cumDown, r.cum, a0), h.pace);
    const ratio = Math.min(1.8, Math.max(0.6, (h.moving / 3600) / exp));
    return rem * ratio;
  }
  return rem;
}

function renderHike() {
  view = 'hike';
  content(`
    <div class="hike-top">
      <div><div class="v" id="hWalked">0</div><div class="k">Parcouru</div></div>
      <div><div class="v" id="hTime">0:00:00</div><div class="k">Temps<span id="hPaused"></span></div></div>
      <div><div class="v" id="hRem">–</div><div class="k">Restant</div></div>
    </div>
    <div class="progress"><div id="hProg"></div></div>
    <div class="gps" id="gps">Recherche du signal GPS…</div>
    <div class="row" style="margin:8px 0 12px">
      <button class="btn" data-act="pause" id="pauseBtn">Pause</button>
      <button class="btn danger" data-act="finish">Terminer</button>
    </div>
    <div class="stats">
      ${stat('Arrivée prévue', '–', 'hEta')}${stat('D+ restant', '–', 'hUp')}${stat('Altitude', '–', 'hAlt')}
      ${stat('En mouvement', '–', 'hMove')}${stat('Vitesse moy.', '–', 'hSpeed')}${stat('Écart trace', '–', 'hOff')}
    </div>
    <canvas class="profile" id="profile"></canvas>
    <p class="muted small">${esc(hike.name)}${hike.reversed ? ' (sens inversé)' : ''} · gardez l’app ouverte : l’iPhone coupe le GPS des pages web écran verrouillé.</p>`);
  sheet('min');
  profile.bind($('#profile'), hike.route, hike.along);
  refreshHike();
}

function refreshHike() {
  if (view !== 'hike' || !hike) return;
  const h = hike, r = h.route, a = h.along;
  $('#hWalked').innerHTML = km(h.walked);
  $('#hTime').textContent = clock(elapsed());
  $('#hPaused').innerHTML = h.pausedAt ? '<span class="paused-tag">PAUSE</span>' : '';
  if (a != null) {
    $('#hRem').innerHTML = km(r.total - a);
    $('#hProg').style.width = (a / r.total * 100) + '%';
    const rem = etaH(h);
    $('#hEta').innerHTML = `${hm(now() + rem * 3600e3)}<small>${dur(rem)}</small>`;
    $('#hUp').innerHTML = meters(r.cumUp.at(-1) - G.valueAt(r.cumUp, r.cum, a));
    $('#hOff').innerHTML = meters(h.offDist);
    $('#hOff').style.color = h.off ? 'var(--warn)' : '';
    if (profile.r === r && profile.progress !== a) { profile.progress = a; if (profile.hover == null) profile.draw(); }
  }
  const alt = lastFix?.alt ?? (a != null ? G.valueAt(r.ele, r.cum, a) : null);
  if (alt != null) $('#hAlt').innerHTML = meters(alt);
  $('#hMove').textContent = dur(h.moving / 3600);
  if (h.moving > 30) $('#hSpeed').innerHTML = `${fr(h.walked / h.moving * 3.6, 1)}<small>km/h</small>`;
}
setInterval(() => { if (hike && view === 'hike') $('#hTime').textContent = clock(elapsed()); }, 1000);

let saveT = 0;
function saveHike(force) {
  if (!hike || (!force && Date.now() - saveT < 5000)) return;
  saveT = Date.now();
  const { route, ...rest } = hike;
  store.set('hike', rest);
}

function togglePause() {
  if (hike.pausedAt) { hike.pauseAcc += now() - hike.pausedAt; hike.pausedAt = null; $('#pauseBtn').textContent = 'Pause'; }
  else { hike.pausedAt = now(); $('#pauseBtn').textContent = 'Reprendre'; }
  refreshHike(); saveHike(true);
}

function finishHike() {
  if (!confirm('Terminer et enregistrer cette randonnée ?')) return;
  const h = hike;
  const o = { id: uid(), name: h.name, trailId: h.trailId, start: h.start, end: now(), elapsed: elapsed(h),
    moving: h.moving * 1000, walked: h.walked, along: h.maxAlong, total: h.route.total,
    up: G.valueAt(h.route.cumUp, h.route.cum, h.maxAlong) - G.valueAt(h.route.cumUp, h.route.cum, h.startAlong ?? 0),
    track: G.decimate(h.track.length > 1 ? h.track : [h.track[0] || h.route.pts[0], h.track[0] || h.route.pts[0]], 4) };
  outings.unshift(o); saveOutings();
  hike = null; store.del('hike');
  $('#offroute').hidden = true;
  wakeLock?.release().catch(() => {}); wakeLock = null;
  if (SIM) stopWatch?.();
  showOuting(o.id);
}

function showOuting(id) {
  const o = outings.find(x => x.id === id);
  if (!o) return renderHome();
  view = 'outing';
  const trail = trails.find(t => t.id === o.trailId);
  routeLayer.clearLayers();
  if (trail) drawRoute(G.analyse(trail.pts), trail.wpts);
  walkedLine.setLatLngs(o.track.map(p => [p[0], p[1]]));
  if (o.track.length > 1) {
    const wide = innerWidth >= 820;
    map.fitBounds(walkedLine.getBounds(), { paddingTopLeft: [wide ? 410 : 20, 70], paddingBottomRight: [20, wide ? 30 : innerHeight * .48] });
  }
  const pct = o.total ? Math.round(Math.min(1, o.along / o.total) * 100) : 0;
  content(`
    <button class="link" data-act="home">‹ Accueil</button>
    <h2>${esc(o.name)}</h2>
    <p class="muted small" style="margin:0">${day(o.start)} · ${hm(o.start)} → ${hm(o.end)} · ${pct} % du parcours</p>
    <div class="stats">
      ${stat('Distance', km(o.walked))}${stat('Durée', dur(o.elapsed / 3600e3))}${stat('En mouvement', dur(o.moving / 3600e3))}
      ${stat('Dénivelé +', meters(Math.max(0, o.up)))}${stat('Vitesse moy.', o.moving > 30000 ? `${fr(o.walked / (o.moving / 1000) * 3.6, 1)}<small>km/h</small>` : '–')}${stat('Points GPS', fr(o.track.length))}
    </div>
    <div class="stack">
      <button class="btn primary" data-act="exportOuting" data-id="${o.id}">Exporter ma trace (GPX)</button>
      ${trail ? `<button class="btn" data-act="open" data-id="${trail.id}">Voir le parcours</button>` : ''}
    </div>`);
  sheet('mid');
}

function resumeHike() {
  const saved = store.get('hike');
  if (!saved) return false;
  const trail = trails.find(t => t.id === saved.trailId);
  if (!trail) { store.del('hike'); return false; }
  const pts = saved.reversed ? trail.pts.slice().reverse() : trail.pts;
  cur = { trail, reversed: saved.reversed, r: G.analyse(pts) };
  hike = { ...saved, route: cur.r };
  if (SIM) simClock = Math.max(Date.now(), hike.track.at(-1)?.[3] ?? 0);
  drawRoute(cur.r, trail.wpts);
  walkedLine.setLatLngs(hike.track.map(p => [p[0], p[1]]));
  renderHike();
  follow = true; $('#locateBtn').classList.add('on');
  const last = hike.track.at(-1);
  map.setView(last ? [last[0], last[1]] : cur.r.pts[0], 16);
  keepAwake();
  watchGeo();
  toast('Randonnée en cours reprise.');
  return true;
}


// ---------- idées de randos (sélection autour de Saint-Mandrier) ----------
const ideasLayer = L.layerGroup().addTo(map);
let IDEAS = null;
const TAGS = [['mer', 'Bord de mer'], ['sommet', 'Sommet'], ['baignade', 'Baignade'], ['calanques', 'Calanques'], ['forêt', 'Forêt'],
  ['gorges', 'Gorges'], ['eau', 'Lac, cascade'], ['famille', 'Facile'], ['île', 'Île'], ['vue', 'Panorama']];
async function loadIdeas() {
  if (!IDEAS) IDEAS = await (await fetch('idees/randos.json?v=1')).json();
  return IDEAS;
}
const ideaHours = h => h.hours / settings.pace;
function filteredIdeas() {
  const f = settings.ideas;
  const list = IDEAS.filter(h => h.drive <= f.drive && ideaHours(h) <= f.hours && h.up <= f.up &&
    f.tags.every(t => h.tags.includes(t)));
  const key = { drive: h => h.drive, hours: h => h.hours, up: h => h.up, km: h => h.km }[f.sort];
  return list.sort((a, b) => key(a) - key(b));
}
const driveTxt = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;

async function renderIdeas(fit = false) {
  view = 'ideas';
  if (!IDEAS) { content(`${tabs()}<p class="muted">Chargement…</p>`); try { await loadIdeas(); } catch { content(`${tabs()}<div class="empty">Impossible de charger les idées (hors-ligne ?)</div>`); return; } }
  if (view !== 'ideas') return;
  const f = settings.ideas;
  const list = filteredIdeas();
  const cards = list.map(h => `
    <button class="idea" data-act="idea" data-id="${h.id}">
      <div class="idea-img"${h.photos?.[0] ? ` style="background-image:url('${h.photos[0].thumb}')"` : ''}>${h.boat ? '<span class="boat">⛴ bateau</span>' : ''}</div>
      <div class="idea-body">
        <div class="name">${esc(h.name)}</div>
        <div class="meta">${esc(h.area)}</div>
        <div class="meta"><b>🚗 ~${driveTxt(h.drive)}</b> · ${fr(h.km, 1)} km · ↗ ${fr(h.up)} m · ~${dur(ideaHours(h))}</div>
      </div>
    </button>`).join('');
  const scroll = $('#content').scrollTop;
  content(`
    ${tabs()}
    <p class="muted small" style="margin:10px 0 0">${IDEAS.length} randos à moins d’1 h 40 de Saint-Mandrier, traces des sentiers OpenStreetMap.</p>
    <details class="fbox" ${settings.filtersOpen ? 'open' : ''}>
      <summary>Filtres${(f.drive < 100 || f.hours < 10 || f.up < 1000 || f.tags.length) ? ' <span class="dot"></span>' : ''}<span class="muted small">${list.length} / ${IDEAS.length} randos</span></summary>
    <div class="filters">
      <label class="range"><span>Trajet voiture</span><b id="fDriveV">≤ ${driveTxt(f.drive)}</b>
        <input type="range" min="20" max="100" step="5" value="${f.drive}" data-filter="drive"></label>
      <label class="range"><span>Durée de marche</span><b id="fHoursV">${f.hours >= 10 ? 'toutes' : '≤ ' + dur(f.hours)}</b>
        <input type="range" min="1" max="10" step="0.5" value="${f.hours}" data-filter="hours"></label>
      <label class="range"><span>Dénivelé +</span><b id="fUpV">${f.up >= 1000 ? 'tous' : '≤ ' + f.up + ' m'}</b>
        <input type="range" min="100" max="1000" step="50" value="${f.up}" data-filter="up"></label>
      <div class="chips">${TAGS.map(([t, l]) => `<button class="chip tog ${f.tags.includes(t) ? 'on' : ''}" data-act="ftag" data-v="${t}">${l}</button>`).join('')}</div>
      <div class="sortrow"><span class="muted small">${list.length} résultat${list.length > 1 ? 's' : ''} · tri</span>
        <select data-filter="sort">${[['drive', 'trajet'], ['hours', 'durée'], ['up', 'dénivelé'], ['km', 'distance']].map(([v, l]) => `<option value="${v}" ${f.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    </div></details>
    <div class="ideas">${cards || '<div class="empty">Aucune rando avec ces filtres.</div>'}</div>
    <p class="muted small" style="margin-top:18px">Trajet estimé à vol d’oiseau (± 20 %) : vérifiez avec le bouton Google Maps de chaque fiche. Durée de marche : norme DIN 33466, ajustée à votre rythme. En été, l’accès aux massifs du Var dépend du risque incendie : <a href="https://www.risque-prevention-incendie.fr/var/" target="_blank" rel="noopener">carte du jour</a>.</p>`);
  $('#content').scrollTop = scroll;
  $('.fbox').ontoggle = e => { settings.filtersOpen = e.target.open; saveSettings(); };
  sheet('mid');
  drawIdeas(list, fit);
}

function drawIdeas(list, fit) {
  ideasLayer.clearLayers();
  for (const h of list) {
    const pl = L.polyline(h.line, { color: '#e8590c', weight: 4, opacity: .85 }).addTo(ideasLayer);
    const m = L.circleMarker(h.start, { radius: 6, color: '#fff', weight: 2, fillColor: '#2f5d3a', fillOpacity: 1 }).addTo(ideasLayer);
    for (const o of [pl, m]) o.bindTooltip(esc(h.name), { direction: 'top' }).on('click', () => openIdea(h.id));
  }
  if (fit && list.length) {
    const wide = innerWidth >= 820;
    map.fitBounds(L.latLngBounds(list.flatMap(h => h.line)), { paddingTopLeft: [wide ? 410 : 20, 70], paddingBottomRight: [20, wide ? 30 : innerHeight * .48] });
  }
}

async function openIdea(id) {
  const h = IDEAS.find(x => x.id === id);
  view = 'idea';
  ideasLayer.clearLayers();
  const g = G.parseGpx(await (await fetch('idees/' + h.gpx)).text(), h.name);
  const r = G.analyse(g.pts);
  drawRoute(r);
  fitRoute(r);
  const gmaps = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent('Saint-Mandrier-sur-Mer')}&destination=${h.park[0]},${h.park[1]}&travelmode=driving`;
  const photos = (h.photos || []).map(p => `<figure><a href="${p.page}" target="_blank" rel="noopener"><img src="${p.thumb}" alt="" loading="lazy"></a>
    <figcaption>${esc(p.artist || 'Wikimedia Commons')} · ${esc(p.license)}</figcaption></figure>`).join('');
  const added = trails.find(t => t.idea === h.id);
  content(`
    <button class="link" data-act="ideas">‹ Idées de randos</button>
    ${photos ? `<div class="gallery">${photos}</div>` : ''}
    <h2>${esc(h.name)}</h2>
    <p class="muted small" style="margin:0">${esc(h.area)}</p>
    <div class="chips">
      <span class="chip">${h.ar ? 'Aller-retour' : h.loop ? 'Boucle' : 'Aller simple'}</span>
      ${h.tags.map(t => `<span class="chip">${(TAGS.find(x => x[0] === t) || [t, t])[1]}</span>`).join('')}
      ${h.boat ? `<span class="chip warn">${esc(h.boat)}</span>` : ''}
    </div>
    <p>${esc(h.desc)}</p>
    <div class="stats">
      ${stat('Trajet est.', driveTxt(h.drive))}${stat('Distance', km(r.total))}${stat('Marche est.', dur(G.estimateH(r.total, r.up, r.down, settings.pace)))}
      ${stat('Dénivelé +', meters(r.up))}${stat('Alt. max', meters(r.max))}${stat('Alt. min', meters(r.min))}
    </div>
    <canvas class="profile" id="profile"></canvas>
    <div class="stack">
      <button class="btn primary big" data-act="adoptIdea" data-id="${h.id}">${added ? 'Ouvrir dans mes parcours' : 'Ajouter à mes parcours'}</button>
      <a class="btn" href="${gmaps}" target="_blank" rel="noopener">Itinéraire voiture (Google Maps)</a>
      <a class="btn" href="idees/${h.gpx}" download="${esc(h.id)}.gpx">Télécharger le GPX</a>
    </div>
    <p class="muted small" style="margin-top:14px">${h.src ? `Trace du circuit balisé <a href="${h.src}" target="_blank" rel="noopener">OpenStreetMap</a>` : 'Trace calculée sur les sentiers OpenStreetMap (BRouter) : suivez le balisage sur place'} · altitudes IGN · © contributeurs OpenStreetMap (ODbL).</p>`);
  sheet('mid');
  profile.bind($('#profile'), r);
  openIdea.cache = { id, g };
}

async function adoptIdea(id) {
  let t = trails.find(x => x.idea === id);
  if (!t) {
    const h = IDEAS.find(x => x.id === id);
    const g = openIdea.cache?.id === id ? openIdea.cache.g : G.parseGpx(await (await fetch('idees/' + h.gpx)).text(), h.name);
    const r = G.analyse(g.pts);
    t = { id: uid(), idea: id, name: h.name, added: Date.now(), pts: g.pts, wpts: [], stats: { total: r.total, up: r.up, down: r.down } };
    trails.unshift(t); saveTrails();
  }
  openTrail(t.id);
}

document.addEventListener('input', e => {
  const k = e.target.dataset.filter;
  if (!k) return;
  settings.ideas[k] = k === 'sort' ? e.target.value : +e.target.value;
  saveSettings();
  clearTimeout(document.ft);
  if (k === 'sort') return renderIdeas();
  const v = settings.ideas[k];
  const lbl = { drive: ['#fDriveV', '≤ ' + driveTxt(v)], hours: ['#fHoursV', v >= 10 ? 'toutes' : '≤ ' + dur(v)], up: ['#fUpV', v >= 1000 ? 'tous' : '≤ ' + v + ' m'] }[k];
  $(lbl[0]).textContent = lbl[1];
  document.ft = setTimeout(() => renderIdeas(), 250);
});

// ---------- actions ----------
const ACT = {
  import: () => $('#file').click(),
  tab: b => { settings.tab = b.dataset.v; saveSettings(); renderHome(); },
  ideas: () => renderIdeas(true),
  idea: b => openIdea(b.dataset.id),
  adoptIdea: b => adoptIdea(b.dataset.id),
  ftag: b => { const t = settings.ideas.tags, v = b.dataset.v; settings.ideas.tags = t.includes(v) ? t.filter(x => x !== v) : [...t, v]; saveSettings(); renderIdeas(); },
  home: () => renderHome(),
  open: b => openTrail(b.dataset.id),
  outing: b => showOuting(b.dataset.id),
  delTrail: b => {
    const t = trails.find(x => x.id === b.dataset.id);
    if (t && confirm(`Supprimer « ${t.name} » ?`)) { trails = trails.filter(x => x !== t); saveTrails(); renderHome(); }
  },
  delOuting: b => {
    if (confirm('Supprimer cette sortie ?')) { outings = outings.filter(x => x.id !== b.dataset.id); saveOutings(); renderHome(); }
  },
  pace: b => { settings.pace = +b.dataset.v; saveSettings(); renderTrail(); },
  alert: b => { settings.alert = +b.dataset.v; saveSettings(); renderTrail(); },
  reverse: b => { if (+b.dataset.v !== +cur.reversed) openTrail(cur.trail.id, !!+b.dataset.v); },
  offline: () => downloadOffline(),
  exportTrail: () => download(cur.trail.name, G.toGpx(cur.trail.name, cur.trail.pts)),
  exportOuting: b => { const o = outings.find(x => x.id === b.dataset.id); download(`${o.name} ${new Date(o.start).toISOString().slice(0, 10)}`, G.toGpx(o.name, o.track)); },
  rename: () => {
    const n = prompt('Nom du parcours', cur.trail.name)?.trim();
    if (n) { cur.trail.name = n; saveTrails(); renderTrail(); }
  },
  start: () => startHike(),
  pause: () => togglePause(),
  finish: () => finishHike(),
  layers: () => { $('#layers').hidden = !$('#layers').hidden; },
  sheet: () => $('#sheet').classList.toggle('min'),
  locate: () => {
    requestCompass();
    follow = true; $('#locateBtn').classList.add('on');
    if (lastFix) map.setView([lastFix.lat, lastFix.lon], Math.max(map.getZoom(), 15));
    else { centerOnFirstFix = true; toast('Recherche de votre position…'); watchGeo(); }
  },
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b) ACT[b.dataset.act]?.(b, e);
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (!resumeHike()) renderHome();
