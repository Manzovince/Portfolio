'use strict';
// Sous la surface — compléments : zones réglementées, fiches d'épaves, position GPS, rose des vents,
// vue 3D inclinée (vendor/three, chargé à la demande) et mode hors ligne (sw.js).
// S'appuie sur les globales d'app.js (S, T, g, DPR, VW, VH, toScreen, toLocal, local, draw, $…).

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- Zones réglementées (OSM) ----------
let ZONES = [];
const ZSTYLE = {
  coeur: { fill: 'rgba(47,125,91,.07)', stroke: 'rgba(47,125,91,.75)', dash: [7, 4], w: 1.2 },
  integrale: { fill: 'rgba(180,81,58,.16)', stroke: 'rgba(180,81,58,.85)', dash: [], w: 1.2 },
  interdit: { fill: 'rgba(196,140,40,.16)', stroke: 'rgba(196,140,40,.9)', dash: [3, 3], w: 1.2 },
  militaire: { fill: null, stroke: 'rgba(180,81,58,.9)', dash: [8, 4, 2, 4], w: 1.6 },
};
fetch('data/zones.json').then((r) => r.json()).then((zs) => {
  ZONES = zs.map((z) => {
    const p = new Path2D();
    for (const r of z.rings) { r.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); if (!z.line) p.closePath(); }
    let area = 0; for (const r of z.rings) for (let i = 0, n = r.length; i < n; i++) { const a = r[i], b = r[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    return { ...z, p, area: Math.abs(area / 2) };
  }).sort((a, b) => b.area - a.area);
  draw();
}).catch(() => {});

function drawOverlays() {
  if (!ZONES.length || !SET.zones) return;
  const v = S.view, [qx0, qy1] = toLocal(0, 0), [qx1, qy0] = toLocal(VW, VH);
  g.save();
  g.setTransform(DPR * v.s, 0, 0, -DPR * v.s, DPR * (VW / 2 - v.cx * v.s), DPR * (VH / 2 + v.cy * v.s));
  for (const z of ZONES) {
    const b = z.bb; if (b[2] < qx0 || b[0] > qx1 || b[3] < qy0 || b[1] > qy1) continue;
    const st = ZSTYLE[z.k] || ZSTYLE.interdit;
    if (st.fill && !z.line) { g.fillStyle = st.fill; g.fill(z.p, 'evenodd'); }
    g.strokeStyle = st.stroke; g.lineWidth = st.w / v.s; g.setLineDash(st.dash.map((d) => d / v.s)); g.stroke(z.p);
  }
  g.setLineDash([]);
  g.restore();
}
function inRing(r, x, y) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
// Clic hors d'un spot : fiche de l'endroit (profondeur ou altitude, exposition, conditions estimées, zone, spot le plus proche)
function zoneAt(x, y) {
  if (!SET.zones) return null;
  const hit = ZONES.filter((z) => !z.line && x >= z.bb[0] && x <= z.bb[2] && y >= z.bb[1] && y <= z.bb[3] && z.rings.reduce((c, r) => c !== inRing(r, x, y), false));
  return hit.length ? hit[hit.length - 1] : null;      // la plus petite
}
const fmtDist = (d) => d >= 1000 ? fr(d / 1000) + ' km' : Math.round(d / 10) * 10 + ' m';
let ptSeq = 0;
async function clickZone(x, y) {
  if (x < 0 || y < 0 || x > S.Wm || y > S.Hm) return;
  const seq = ++ptSeq, z = zoneAt(x, y);
  let near = null, nd = 1e18; for (const s of S.spots) { const d = Math.hypot(s.x - x, s.y - y); if (d < nd) { nd = d; near = s; } }
  const sp = { n: 'Ce point', x, y, k: 'Point', point: true };
  analyseSpot(sp);                                   // secteur, exposition…
  S.cut = null; S.sel = sp;
  onSpotSheet(sp); $('sheet').hidden = false; $('sheet').classList.add('spot'); $('sheet').classList.remove('zone');
  $('sName').textContent = 'Ce point'; $('sMeta').textContent = 'lecture des fonds…'; $('sCond').innerHTML = ''; draw();
  await ensureArea(0, x - 500, y - 500, x + 500, y + 500);
  if (seq !== ptSeq || S.sel !== sp) return;
  const zz = zAt(0, x, y) ?? zOv(x, y) ?? 0, land = zz > 0;
  sp.ex = x; sp.ey = y; sp.depth = Math.max(0, -zz);
  sp.fetch = DIRS.map((_, i) => fetchDist(x, y, i * 22.5));
  sp.exp = sp.fetch.map((f) => clamp(Math.log(1 + f / 200) / Math.log(1 + 100000 / 200), 0, 1));
  sp.goal = Math.max(20, Math.round((sp.depth + 15) / 5) * 5); Object.assign(sp, seaward((a, b) => zAt(0, a, b), x, y, sp.goal));
  const nearTxt = near ? `<p class="near">Spot le plus proche : <a href="#" id="goNear">${esc(near.n)}</a> à ${fmtDist(nd)}</p>` : '';
  const zoneTxt = z ? `<p class="zoneline"><b>${esc(z.n)}</b> — ${esc(z.d)}</p>` : '';
  if (land) {
    $('sName').textContent = `Altitude ${Math.round(zz)} m`;
    $('sMeta').textContent = sp.sector.n + ' · à terre';
    sp.est = null; $('sActions').hidden = true;
  } else {
    const open = DIRS.filter((_, i) => sp.exp[i] > 0.75), lid = lidarAt(0, x, y);
    $('sName').textContent = `Fond ${fr(sp.depth, sp.depth < 10 ? 1 : 0)} m`;
    $('sMeta').textContent = `${sp.sector.n} · exposé ${open.length ? 'du ' + compactDirs(open) : 'à peu de choses'} · ${lid ? 'relevé laser 2015' : 'fonds peu précis ici (hors relevé laser)'}`;
    if (S.wx) sp.est = estimate(sp, hourIdx(S.t));
  }
  renderSpotCond();
  $('sWreck').innerHTML = `<div>${zoneTxt}${nearTxt}</div>`;
  const go = $('goNear'); if (go) go.onclick = (ev) => { ev.preventDefault(); selectSpot(near, true); };
  draw();
}
function drawPointMark() {
  const sp = S.sel; if (!sp || !sp.point) return;
  const [sx, sy] = toScreen(sp.x, sp.y);
  g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.strokeStyle = T.ink; g.lineWidth = 1.5;
  g.beginPath(); g.arc(sx, sy, 7, 0, 7); g.moveTo(sx - 12, sy); g.lineTo(sx - 4, sy); g.moveTo(sx + 4, sy); g.lineTo(sx + 12, sy); g.moveTo(sx, sy - 12); g.lineTo(sx, sy - 4); g.moveTo(sx, sy + 4); g.lineTo(sx, sy + 12); g.stroke();
  g.restore();
}

// ---------- Fiche épave ----------
function onSpotSheet(sp) {
  $('sheet').classList.toggle('zone', false);
  $('sActions').hidden = !sp;
  const el = $('sWreck'), w = sp && sp.w;
  if (!w || !Object.keys(w).length) { el.innerHTML = sp && sp.approx ? '<p class="meta">Position approximative (Wikidata).</p>' : ''; return; }
  const facts = [];
  if (w.min || w.max) facts.push(w.min && w.max && w.min !== w.max ? `${w.min}–${w.max} m` : `${w.max || w.min} m`);
  if (sp.sunk) facts.push('coulé le ' + new Date(sp.sunk).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }));
  if (w.type) facts.push(w.type.toLowerCase());
  if (w.len) facts.push(`${fr(w.len, w.len % 1 ? 1 : 0)} m de long`);
  if (w.t) facts.push(`${w.t} tx`);
  if (w.alt) facts.push('dit « ' + w.alt + ' »');
  el.innerHTML = `${w.img ? `<img src="${esc(w.img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}<div>`
    + (facts.length ? `<p class="facts">${esc(facts.join(' · '))}</p>` : '')
    + (w.txt ? `<p class="txt">${esc(w.txt)}</p>` : '')
    + `<p class="src">${w.wiki ? `<a href="${esc(w.wiki)}" target="_blank" rel="noopener">Wikipédia</a> (CC BY-SA)` : ''}${sp.approx ? (w.wiki ? ' · ' : '') + 'position approximative' : ''}</p></div>`;
}
$('s3d').onclick = () => { if (S.sel) open3D(S.sel); };

// ---------- Rose des vents ----------
function onCond(e) {
  if (S.sel && S.sel.point && S.sel.est) S.sel.est = estimate(S.sel, hourIdx(S.t));
  const sw = 1 + Math.min(1.6, e.wind / 18);
  $('cRose').innerHTML = `<circle r="10.5" fill="none" stroke="currentColor" stroke-opacity=".28" stroke-width="1"/>`
    + `<path d="M0 -10.5V-8" stroke="currentColor" stroke-opacity=".55" stroke-width="1.2"/>`
    + `<g transform="rotate(${Math.round(e.wd)})" stroke="currentColor" fill="currentColor" stroke-linecap="round"><path d="M0 -8.5V5" stroke-width="${sw.toFixed(2)}" fill="none"/><path d="M-3 3.5 0 8.5 3 3.5Z" stroke-width=".6"/></g>`;
  $('cRose').setAttribute('aria-label', `Vent de ${card(e.wd)}`);
  $('cMini').innerHTML = `<span>Visibilité <b>${esc($('cVis').textContent)}</b></span><span>Eau <b>${e.sst == null ? '—' : fr(e.sst) + ' °C'}</b></span><span>Vent <svg viewBox="-12 -12 24 24" aria-hidden="true">${$('cRose').innerHTML}</svg><b>${Math.round(e.wind)} nd ${card(e.wd)}</b></span><span>Houle <b>${fr(e.hs)} m</b></span>`;
}

// ---------- Position GPS ----------
let gpsWatch = null, gpsFix = null, gpsFirst = false;
$('gps').onclick = () => {
  if (gpsWatch !== null) { navigator.geolocation.clearWatch(gpsWatch); gpsWatch = null; gpsFix = null; $('gps').setAttribute('aria-pressed', false); draw(); return; }
  if (!navigator.geolocation) return;
  $('gps').setAttribute('aria-pressed', true); gpsFirst = true;
  gpsWatch = navigator.geolocation.watchPosition((p) => {
    const [x, y] = local(p.coords.longitude, p.coords.latitude);
    gpsFix = { x, y, acc: p.coords.accuracy };
    const inside = x > 0 && y > 0 && x < S.Wm && y < S.Hm;
    if (gpsFirst) { gpsFirst = false; if (inside) { S.view.cx = x; S.view.cy = y; S.view.s = Math.max(S.view.s, 0.4); clampView(); } else flash('Tu es hors de la carte (Bandol → Port-Cros).'); }
    draw();
  }, () => { flash('Position indisponible.'); $('gps').click(); }, { enableHighAccuracy: true, maximumAge: 5000 });
};
function drawTop() {
  drawPointMark();
  if (!gpsFix) return;
  const [sx, sy] = toScreen(gpsFix.x, gpsFix.y), r = gpsFix.acc * S.view.s;
  g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (r > 8) { g.fillStyle = 'rgba(31,120,200,.12)'; g.strokeStyle = 'rgba(31,120,200,.35)'; g.lineWidth = 1; g.beginPath(); g.arc(sx, sy, r, 0, 7); g.fill(); g.stroke(); }
  g.fillStyle = '#1f78c8'; g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.beginPath(); g.arc(sx, sy, 6, 0, 7); g.fill(); g.stroke();
  g.restore();
}
let flashT = 0;
function flash(msg) {
  const el = $('readout'); el.textContent = msg; el.style.left = VW / 2 - 100 + 'px'; el.style.top = VH / 2 + 'px'; el.style.opacity = 1;
  clearTimeout(flashT); flashT = setTimeout(() => { el.style.opacity = 0; }, 2500);
}

// ---------- Vue 3D inclinée ----------
let v3d = null;
async function open3D(sp) {
  $('v3d').hidden = false; $('v3dNote').textContent = 'Lecture des fonds…';
  const half = 900;
  await ensureArea(0, sp.x - half, sp.y - half, sp.x + half, sp.y + half);
  const mod = await import('./v3d.js?v=7');
  if ($('v3d').hidden) return;
  v3d = mod.open($('v3dc'), {
    sp, half, step: 10, zf: (x, y) => zAt(0, x, y), lid: (x, y) => lidarAt(0, x, y), depthColor, T,
  });
  $('v3dNote').textContent = `${sp.n} · 1,8 km de côté · relief ×2 · glisser pour tourner, pincer pour zoomer`;
}
$('v3dClose').onclick = () => { $('v3d').hidden = true; if (v3d) { v3d.dispose(); v3d = null; } };
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('v3d').hidden) $('v3dClose').click(); });

// ---------- Hors ligne ----------
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js?v=7').catch(() => {});
  caches.has('sls-tiles').then(() => offlineStatus());
}
async function offlineStatus() {
  if (!S.meta) { setTimeout(offlineStatus, 500); return; }
  const c = await caches.open('sls-tiles'), keys = await c.keys(), total = allTileUrls().length;
  const n = keys.filter((k) => k.url.includes('/data/tiles/')).length;
  $('offlineState').textContent = n >= total ? 'carte enregistrée ✓' : n ? `${Math.round(n / total * 100)} % enregistré` : '';
  $('offline').hidden = n >= total;
}
function allTileUrls() {
  const out = [];
  S.meta.levels.forEach((lv, l) => { for (let y = 0; y < lv.ny; y++) for (let x = 0; x < lv.nx; x++) out.push(`data/tiles/${l}/${x}_${y}.bin`); });
  return out;
}
$('offline').onclick = async () => {
  if (!('caches' in window)) return;
  const btn = $('offline'); btn.disabled = true;
  const c = await caches.open('sls-tiles');
  const base = ['./', 'index.html', 'style.css?v=12', 'app.js?v=10', 'extras.js?v=12', 'v3d.js?v=7', 'vendor/three.module.min.js', 'vendor/OrbitControls.js',
    'data/meta.json', 'data/overview.bin', 'data/coast.json', 'data/places.json', 'data/spots.json', 'data/zones.json', 'icon.svg', 'manifest.webmanifest'];
  const urls = [...base, ...allTileUrls()];
  let done = 0;
  const have = new Set((await c.keys()).map((k) => new URL(k.url).pathname + new URL(k.url).search));
  const todo = urls.filter((u) => !have.has(new URL(u, location.href).pathname + new URL(u, location.href).search));
  done = urls.length - todo.length;
  const step = async () => {
    while (todo.length) {
      const u = todo.shift();
      try { const r = await fetch(u); if (r.ok) await c.put(u, r); } catch (e) { /* on réessaiera */ }
      done++; $('offlineState').textContent = `${Math.round(done / urls.length * 100)} %`;
    }
  };
  await Promise.all([step(), step(), step(), step()]);
  btn.disabled = false; offlineStatus();
};

// ---------- Réglages ----------
function openSettings(on) {
  $('settings').hidden = !on; $('setBtn').setAttribute('aria-expanded', on);
  if (on) { syncSettings(); offlineStatus(); }
}
function syncSettings() {
  for (const b of $('setTheme').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.v === SET.theme);
  $('setZones').checked = SET.zones; $('setRelief').checked = SET.relief; $('setPlaces').checked = SET.places;
}
$('setBtn').onclick = () => openSettings($('settings').hidden);
$('setClose').onclick = () => openSettings(false);
$('setTheme').onclick = (ev) => { const v = ev.target.closest('button')?.dataset.v; if (!v) return; SET.theme = v; saveSet(); syncSettings(); applyTheme(); };
for (const [id, k] of [['setZones', 'zones'], ['setRelief', 'relief'], ['setPlaces', 'places']]) $(id).onchange = () => { SET[k] = $(id).checked; saveSet(); draw(); };
addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !$('settings').hidden) openSettings(false); });
