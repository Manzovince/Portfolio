'use strict';
// Sous la surface — de Bandol à Port-Cros, centré sur Saint-Mandrier.
// Fonds : Litto3D PACA 2015 (Shom/IGN) au pas de 10 m, EMODnet au large ; terre : IGN RGE ALTI ; côte OSM (build.py → tuiles).
// Conditions : Open-Meteo par secteur. La visibilité est une estimation, dite comme telle.

const $ = (id) => document.getElementById(id);
const DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
const card = (deg) => DIRS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
const fr = (v, d = 1) => v.toFixed(d).replace('.', ',');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const RAD = Math.PI / 180;
const FONT = 'ui-sans-serif, -apple-system, system-ui, sans-serif';

// ---------- Lambert 93 (mêmes formules que l93.py) ----------
const L93 = (() => {
  const a = 6378137, f = 1 / 298.257222101, e = Math.sqrt(2 * f - f * f);
  const l0 = 3 * RAD, p1 = 44 * RAD, p2 = 49 * RAD, p0 = 46.5 * RAD, X0 = 700000, Y0 = 6600000;
  const iso = (p) => Math.log(Math.tan(Math.PI / 4 + p / 2) * Math.pow((1 - e * Math.sin(p)) / (1 + e * Math.sin(p)), e / 2));
  const gN = (p) => a / Math.sqrt(1 - e * e * Math.sin(p) ** 2);
  const n = Math.log(gN(p2) * Math.cos(p2) / (gN(p1) * Math.cos(p1))) / (iso(p1) - iso(p2));
  const C = gN(p1) * Math.cos(p1) / n * Math.exp(n * iso(p1));
  const Ys = Y0 + C * Math.exp(-n * iso(p0));
  return (lon, lat) => { const R = C * Math.exp(-n * iso(lat * RAD)), g = n * (lon * RAD - l0); return [X0 + R * Math.sin(g), Ys - R * Math.cos(g)]; };
})();

// Secteurs météo (un point marin et un point terrestre chacun)
const SECTORS = [
  { n: 'Bandol · Sanary', sea: [43.10, 5.76], land: [43.125, 5.78] },
  { n: 'Saint-Mandrier', sea: [43.055, 5.905], land: [43.075, 5.925] },
  { n: 'Giens · Porquerolles', sea: [43.00, 6.15], land: [43.04, 6.14] },
  { n: 'Port-Cros', sea: [42.985, 6.40], land: [43.005, 6.39] },
];
const HOME_VIEW = [5.905, 43.066];

const S = {
  meta: null, Hm: 0, Wm: 0, tiles: new Map(), ov: null, coast: [], places: [], spots: [],
  view: { cx: 0, cy: 0, s: 0.12 }, cut: null, cutting: false, wx: null, t: Date.now(), sel: null,
};

// ---------- Tuiles ----------
const TS = 256, TN = 257;
const tkey = (l, x, y) => l + '/' + x + '_' + y;
function decode(buf) {
  const v = new Int16Array(buf), z = new Float32Array(v.length), lid = new Uint8Array(v.length);
  for (let i = 0; i < v.length; i++) { z[i] = (v[i] >> 1) / 5; lid[i] = v[i] & 1; }
  return { z, lid };
}
function getTile(l, x, y) {
  const lv = S.meta.levels[l];
  if (x < 0 || y < 0 || x >= lv.nx || y >= lv.ny) return { state: 'none' };
  const k = tkey(l, x, y);
  let t = S.tiles.get(k);
  if (t) return t;
  t = { state: 'loading', l, x, y };
  S.tiles.set(k, t);
  t.ready = fetch(`data/tiles/${l}/${x}_${y}.bin`).then((r) => {
    if (!r.ok) { t.state = 'none'; return; }
    return r.arrayBuffer().then((b) => { Object.assign(t, decode(b)); t.state = 'ok'; t.used = ++useClock; queueWork(t); });
  }).catch(() => { t.state = 'none'; }).finally(() => { evict(); draw(); });
  return t;
}
function ensureArea(l, x0, y0, x1, y1) {        // charge les tuiles d'un rectangle (mètres locaux)
  const res = S.meta.levels[l].res, ps = [];
  const c0 = Math.floor(Math.min(x0, x1) / res / TS), c1 = Math.floor(Math.max(x0, x1) / res / TS);
  const r0 = Math.floor((S.Hm - Math.max(y0, y1)) / res / TS), r1 = Math.floor((S.Hm - Math.min(y0, y1)) / res / TS);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const t = getTile(l, c, r); if (t.ready) ps.push(t.ready); }
  return Promise.all(ps);
}
// altitude au point (bilinéaire) à un niveau donné ; null si la tuile n'est pas chargée
function zAt(l, x, y) {
  const res = S.meta.levels[l].res;
  const fc = x / res - 0.5, fr_ = (S.Hm - y) / res - 0.5;
  const c = Math.floor(fc), r = Math.floor(fr_);
  if (c < 0 || r < 0) return null;
  const tx = Math.floor(c / TS), ty = Math.floor(r / TS), t = S.tiles.get(tkey(l, tx, ty));
  if (!t) return null;
  if (t.state === 'none') return 0.2;
  if (t.state !== 'ok') return null;
  const lc = c - tx * TS, lr = r - ty * TS, i = lr * TN + lc, ax = fc - c, ay = fr_ - r, Z = t.z;
  return Z[i] * (1 - ax) * (1 - ay) + Z[i + 1] * ax * (1 - ay) + Z[i + TN] * (1 - ax) * ay + Z[i + TN + 1] * ax * ay;
}
function lidarAt(l, x, y) {
  const res = S.meta.levels[l].res, c = Math.floor(x / res), r = Math.floor((S.Hm - y) / res);
  const t = S.tiles.get(tkey(l, Math.floor(c / TS), Math.floor(r / TS)));
  return t && t.state === 'ok' ? t.lid[(r % TS) * TN + (c % TS)] === 1 : false;
}
function zBest(x, y) { for (let l = 0; l < 4; l++) { const z = zAt(l, x, y); if (z !== null) return { z, l }; } return null; }
// vue d'ensemble 40 m, pour les calculs rapides
function zOv(x, y) {
  const o = S.ov, res = o.res, fc = x / res - 0.5, fr_ = (S.Hm - y) / res - 0.5;
  const c = Math.floor(fc), r = Math.floor(fr_);
  if (c < 0 || r < 0 || c >= o.w - 1 || r >= o.h - 1) return null;
  const ax = fc - c, ay = fr_ - r, i = r * o.w + c, Z = o.z;
  return Z[i] * (1 - ax) * (1 - ay) + Z[i + 1] * ax * (1 - ay) + Z[i + o.w] * (1 - ax) * ay + Z[i + o.w + 1] * ax * ay;
}

// palette : clair près du bord, bleu ardoise au large ; terre : papier qui se grise un peu en altitude
// Deux thèmes : clair (papier) et sombre (écran de bord la nuit), selon le réglage du système
const THEMES = {
  light: {
    stops: [[0, [233, 241, 242]], [5, [207, 227, 232]], [10, [180, 211, 222]], [20, [146, 188, 207]], [30, [115, 163, 191]], [50, [83, 134, 171]], [80, [60, 106, 146]], [150, [42, 79, 117]], [600, [28, 52, 80]], [3000, [18, 34, 54]]],
    paper: [246, 245, 241], high: [228, 224, 214], landShade: 0.28, bg: '#f6f5f1',
    landLine: ['rgba(120,104,82,.38)', 'rgba(120,104,82,.16)'], shallow: ['rgba(29,63,92,.5)', 'rgba(29,63,92,.2)'], deep: ['rgba(235,242,247,.5)', 'rgba(235,242,247,.2)'],
    coast: '#3a3d40', ink: '#1d1f21', soft: '#4a4d50', halo: 'rgba(246,245,241,.92)', spotRing: '#f6f5f1',
    profSea: '#e9f1f2', profGround: '#d8d3c7', grid: '#e2e0da', muted: '#7c7f82', accent: '#1f5f8b', night: 'rgba(0,0,0,.045)',
  },
  dark: {
    stops: [[0, [58, 84, 104]], [5, [50, 76, 98]], [10, [43, 68, 91]], [20, [36, 60, 83]], [30, [30, 52, 74]], [50, [24, 43, 64]], [80, [19, 35, 54]], [150, [14, 27, 43]], [600, [10, 19, 31]], [3000, [6, 12, 20]]],
    paper: [40, 46, 56], high: [62, 70, 82], landShade: 0.4, bg: '#1b2028',
    landLine: ['rgba(190,200,214,.22)', 'rgba(190,200,214,.09)'], shallow: ['rgba(200,225,240,.4)', 'rgba(200,225,240,.15)'], deep: ['rgba(170,205,230,.3)', 'rgba(170,205,230,.11)'],
    coast: '#a9b4c2', ink: '#e8e6e1', soft: '#b5bcc5', halo: 'rgba(20,26,34,.85)', spotRing: '#1b2028',
    profSea: '#24384a', profGround: '#46505e', grid: '#333b46', muted: '#8f98a3', accent: '#7fb3d9', night: 'rgba(255,255,255,.05)',
  },
};
// Réglages (thème, couches), gardés dans le navigateur
const SET = Object.assign({ theme: 'auto', zones: true, relief: true, places: true }, (() => { try { return JSON.parse(localStorage.getItem('sls.settings')) || {}; } catch (e) { return {}; } })());
const saveSet = () => localStorage.setItem('sls.settings', JSON.stringify(SET));
const darkQ = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => SET.theme === 'dark' || (SET.theme === 'auto' && darkQ.matches);
let T = isDark() ? THEMES.dark : THEMES.light;
function setThemeAttr() {
  document.documentElement.dataset.theme = isDark() ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]').content = isDark() ? '#1b2028' : '#f6f5f1';
}
setThemeAttr();
function applyTheme() {
  setThemeAttr();
  const next = isDark() ? THEMES.dark : THEMES.light; if (next === T) return;
  T = next;
  for (const t of S.tiles.values()) if (t.state === 'ok') { if (t.base && t.base.close) t.base.close(); t.base = null; t.building = false; queueWork(t); }
  $('legend').innerHTML = ''; buildLegend(); if (S.wx) renderCond(); if (S.sel || S.cut) (S.sel ? selectSpot(S.sel) : showCut()); draw();
}
darkQ.addEventListener('change', applyTheme);
function depthColor(d) {
  const STOPS = T.stops;
  for (let i = 1; i < STOPS.length; i++) if (d <= STOPS[i][0]) {
    const [d0, c0] = STOPS[i - 1], [d1, c1] = STOPS[i], f = (d - d0) / (d1 - d0);
    return [c0[0] + (c1[0] - c0[0]) * f, c0[1] + (c1[1] - c0[1]) * f, c0[2] + (c1[2] - c0[2]) * f];
  }
  return STOPS[STOPS.length - 1][1];
}
function buildTileBase(t) {
  const res = S.meta.levels[t.l].res, img = new ImageData(TN, TN), px = img.data, Z = t.z, PAPER = T.paper, HIGH = T.high;
  const kShade = { 0: 1.0, 1: 0.9, 2: 0.8, 3: 0.7 }[t.l];
  for (let r = 0; r < TN; r++) for (let c = 0; c < TN; c++) {
    const i = r * TN + c, z = Z[i], o = i * 4;
    const zl = Z[c > 0 ? i - 1 : i], zr = Z[c < TN - 1 ? i + 1 : i], zu = Z[r > 0 ? i - TN : i], zd = Z[r < TN - 1 ? i + TN : i];
    if (z > 0) {                                  // terre : papier, teinte légère avec l'altitude, ombrage du nord-ouest
      const dx = (Math.max(zr, 0) - Math.max(zl, 0)) / (2 * res), dy = (Math.max(zd, 0) - Math.max(zu, 0)) / (2 * res);
      const shade = clamp(1 - (dx - dy) * T.landShade, 0.84, 1.08), f = clamp(z / 700, 0, 1);
      px[o] = (PAPER[0] + (HIGH[0] - PAPER[0]) * f) * shade; px[o + 1] = (PAPER[1] + (HIGH[1] - PAPER[1]) * f) * shade; px[o + 2] = (PAPER[2] + (HIGH[2] - PAPER[2]) * f) * shade; px[o + 3] = 255;
      continue;
    }
    const col = depthColor(-z);
    const dx = (Math.min(zr, 0) - Math.min(zl, 0)) / (2 * res), dy = (Math.min(zd, 0) - Math.min(zu, 0)) / (2 * res);
    const shade = clamp(1 - (dx - dy) * 0.7 * kShade * (t.lid[i] ? 1 : 0.8), 0.88, 1.08);
    px[o] = col[0] * shade; px[o + 1] = col[1] * shade; px[o + 2] = col[2] * shade; px[o + 3] = 255;
  }
  t.building = true;
  createImageBitmap(img).then((bm) => { t.base = bm; t.building = false; draw(); });
}

// File de travail : images et courbes des tuiles, quelques ms par frame pour ne pas saccader
let useClock = 0;
const work = [];
function queueWork(t) { if (!t.queued) { t.queued = true; work.push(t); pump(); } }
let pumping = false;
function pump() {
  if (pumping) return; pumping = true;
  requestAnimationFrame(function step() {
    const t0 = performance.now();
    // priorité : tuiles du niveau affiché, visibles
    const L = viewLevel(), vis = new Set(visibleTiles(L).map(([x, y]) => tkey(L, x, y)));
    work.sort((a, b) => (vis.has(tkey(b.l, b.x, b.y)) - vis.has(tkey(a.l, a.x, a.y))) || (b.l === L) - (a.l === L));
    while (work.length && performance.now() - t0 < 8) {
      const t = work[0];
      if (!t.base && !t.building) { buildTileBase(t); continue; }
      if (t.l === L && !t.contours && vis.has(tkey(t.l, t.x, t.y))) { tileContours(t); }
      work.shift(); t.queued = false;
    }
    draw();
    if (work.length) requestAnimationFrame(step); else pumping = false;
  });
}
// garde la mémoire sous contrôle : on oublie les tuiles fines les moins récemment vues
function evict() {
  const fine = [...S.tiles.values()].filter((t) => t.state === 'ok' && t.l < 3);
  if (fine.length < 220) return;
  fine.sort((a, b) => a.used - b.used);
  for (const t of fine.slice(0, fine.length - 160)) { if (t.base && t.base.close) t.base.close(); S.tiles.delete(tkey(t.l, t.x, t.y)); }
}

// ---------- Courbes par tuile (marching squares sur une version lissée) ----------
const LEVELS_FINE = [2, 5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 120, 150, 200, 300, 400, 500, 750, 1000, 1500, 2000];
const LEVELS_COARSE = [10, 20, 30, 50, 100, 200, 300, 500, 750, 1000, 1500, 2000];
const MAJOR = new Set([10, 20, 30, 50, 100, 200, 500, 1000, 2000]);
function smoothField(Z, sign) {                 // sign −1 : profondeur (mer) ; +1 : altitude (terre) ; −1 ailleurs
  const N = TN, d = new Float32Array(N * N);
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    let s = 0, n = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const rr = r + j, cc = c + i; if (rr < 0 || cc < 0 || rr >= N || cc >= N) continue;
      const v = Z[rr * N + cc] * sign; s += v > 0 ? v : -1; n++;
    }
    d[r * N + c] = Z[r * N + c] * sign > 0 ? s / n : -1;
  }
  return d;
}
function march(d, L) {
  const N = TN, p = new Path2D();
  for (let r = 0; r < N - 1; r++) for (let c = 0; c < N - 1; c++) {
    const a = d[r * N + c], b = d[r * N + c + 1], e = d[(r + 1) * N + c + 1], f = d[(r + 1) * N + c];
    const idx = (a > L ? 8 : 0) | (b > L ? 4 : 0) | (e > L ? 2 : 0) | (f > L ? 1 : 0);
    if (idx === 0 || idx === 15) continue;
    const tp = [c + (L - a) / (b - a), r], rt = [c + 1, r + (L - b) / (e - b)], bt = [c + (L - f) / (e - f), r + 1], lf = [c, r + (L - a) / (f - a)];
    const sg = (u, v) => { p.moveTo(u[0], u[1]); p.lineTo(v[0], v[1]); };
    switch (idx) {
      case 1: case 14: sg(lf, bt); break; case 2: case 13: sg(bt, rt); break; case 3: case 12: sg(lf, rt); break;
      case 4: case 11: sg(tp, rt); break; case 6: case 9: sg(tp, bt); break; case 7: case 8: sg(lf, tp); break;
      case 5: sg(lf, tp); sg(bt, rt); break; case 10: sg(tp, rt); sg(lf, bt); break;
    }
  }
  return p;
}
function tileContours(t) {
  if (t.contours) return t.contours;
  const sea = smoothField(t.z, -1), land = smoothField(t.z, 1);
  let dmax = 0, hmax = 0;
  for (let i = 0; i < sea.length; i++) { if (sea[i] > dmax) dmax = sea[i]; if (land[i] > hmax) hmax = land[i]; }
  const set = t.l <= 1 ? LEVELS_FINE : LEVELS_COARSE;
  const out = set.filter((L) => L < dmax).map((L) => ({ L, p: march(sea, L), major: MAJOR.has(L), land: false }));
  const step = t.l <= 1 ? 25 : 50;
  for (let L = step; L < hmax; L += step) out.push({ L, p: march(land, L), major: L % 100 === 0, land: true });
  t.contours = out;
  return out;
}

// ---------- Chargement ----------
async function boot() {
  const [meta, ov, coast, places, spots] = await Promise.all([
    fetch('data/meta.json').then((r) => r.json()),
    fetch('data/overview.bin').then((r) => r.arrayBuffer()),
    fetch('data/coast.json').then((r) => r.json()),
    fetch('data/places.json').then((r) => r.json()),
    fetch('data/spots.json').then((r) => r.json()),
  ]);
  S.meta = meta; S.Hm = meta.h * meta.res; S.Wm = meta.w * meta.res;
  const lv = meta.levels[meta.overview];
  S.ov = { ...decode(ov), w: lv.w, h: lv.h, res: lv.res };
  S.coast = coast.map((ring) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, y] of ring) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; } return { ring, bb: [a, b, c, d] }; });
  S.places = places; S.spots = spots;
  for (const sc of SECTORS) { const [x, y] = local(sc.sea[1], sc.sea[0]); sc.x = x; sc.y = y; }
  for (const sp of spots) analyseSpot(sp);
  $('creditsTxt').textContent = 'Fonds : ' + meta.sources.join(' · ') + ' · Zones et épaves : OpenStreetMap, Wikidata, Wikipédia (CC BY-SA) · Conditions : Open-Meteo (houle Météo-France, puis ECMWF au-delà de 9 jours environ)';
  buildLegend(); placeLegend();
  home();
  ensureArea(3, 0, 0, S.Wm, S.Hm);
  $('loading').remove();
  draw();
  loadWeather();
}
const local = (lon, lat) => { const [x, y] = L93(lon, lat); return [x - S.meta.x0, y - S.meta.y0]; };

// ---------- Analyse des spots (vue 40 m d'abord, affinée à 10 m à l'ouverture de la fiche) ----------
function fetchDist(x, y, bearing) {
  const dx = Math.sin(bearing * RAD), dy = Math.cos(bearing * RAD);
  for (let d = 40; d < 40000; d += 40) {
    const z = zOv(x + dx * d, y + dy * d);
    if (z === null) return y + dy * d > S.Hm - 100 ? d : 100000;   // hors carte : terre au nord, large ailleurs
    if (z > 0) return d;
  }
  return 100000;
}
function seaward(zf, x, y, goal) {
  let sea = 0, bestD = 1e9;
  for (let b = 0; b < 360; b += 5) {
    const dx = Math.sin(b * RAD), dy = Math.cos(b * RAD);
    for (let d = 0; d < 2000; d += 10) {
      const z = zf(x + dx * d, y + dy * d);
      if (z === null || z > 0) break;
      if (z <= -goal) { if (d < bestD) { bestD = d; sea = b; } break; }
    }
  }
  return { sea, dist: bestD < 1e9 ? bestD : null };
}
function entryPoint(zf, x0, y0) {
  for (let r = 0; r <= 300; r += 10) for (let a = 0; a < 360; a += r ? 360 / Math.max(8, r / 5) : 360) {
    const x = x0 + Math.sin(a * RAD) * r, y = y0 + Math.cos(a * RAD) * r, z = zf(x, y);
    if (z !== null && z <= -5) return [x, y];
  }
  return [x0, y0];
}
function analyseSpot(sp) {
  [sp.ex, sp.ey] = entryPoint(zOv, sp.x, sp.y);
  sp.fetch = DIRS.map((_, i) => fetchDist(sp.ex, sp.ey, i * 22.5));
  sp.exp = sp.fetch.map((f) => clamp(Math.log(1 + f / 200) / Math.log(1 + 100000 / 200), 0, 1));
  sp.depth = -(zOv(sp.ex, sp.ey) ?? -5);
  sp.goal = Math.max(20, Math.round((sp.depth + 15) / 5) * 5);
  Object.assign(sp, seaward(zOv, sp.ex, sp.ey, sp.goal));
  sp.rade = /rade/.test(sp.k);
  let best = null, bd = 1e18; for (const sc of SECTORS) { const d = (sc.x - sp.x) ** 2 + (sc.y - sp.y) ** 2; if (d < bd) { bd = d; best = sc; } }
  sp.sector = best;
}
async function refineSpot(sp) {
  if (sp.fine) return;
  await ensureArea(0, sp.x - 700, sp.y - 700, sp.x + 700, sp.y + 700);
  const zf = (x, y) => zAt(0, x, y);
  [sp.ex, sp.ey] = entryPoint(zf, sp.x, sp.y);
  sp.depth = -(zf(sp.ex, sp.ey) ?? -5);
  sp.goal = Math.max(20, Math.round((sp.depth + 15) / 5) * 5);
  Object.assign(sp, seaward(zf, sp.ex, sp.ey, sp.goal));
  sp.fine = true;
}
async function profileAsync(x1, y1, x2, y2) {
  await ensureArea(0, x1, y1, x2, y2);
  const L = Math.hypot(x2 - x1, y2 - y1), n = Math.max(2, Math.round(L / 5)), pts = [];
  let lid = 0;
  for (let i = 0; i <= n; i++) {
    const f = i / n, x = x1 + (x2 - x1) * f, y = y1 + (y2 - y1) * f, b = zBest(x, y);
    pts.push({ d: f * L, z: b ? b.z : NaN }); if (b && b.z < 0 && lidarAt(0, x, y)) lid++;
  }
  let maxD = 0, maxH = 0, slope = 0;
  for (let i = 0; i < pts.length; i++) {
    if (pts[i].z < 0) maxD = Math.max(maxD, -pts[i].z); else if (pts[i].z > 0) maxH = Math.max(maxH, pts[i].z);
    if (i >= 4 && pts[i].z < 0 && pts[i - 4].z < 0) slope = Math.max(slope, Math.atan(Math.abs(pts[i].z - pts[i - 4].z) / (pts[i].d - pts[i - 4].d)) / RAD);
  }
  const wet = pts.filter((p) => p.z < 0).length;
  return { pts, L, maxD, maxH, slope, lidarShare: wet ? lid / wet : 0 };
}

// ---------- Vue ----------
const map = $('map'), g = map.getContext('2d', { alpha: false });
let VW = 0, VH = 0, DPR = 1;
function placeLegend() {        // la légende va dans le coin en bas, à côté des boutons, s'il y a la place
  const lg = $('legend'), tb = document.querySelector('.tools').getBoundingClientRect();
  lg.classList.remove('raised');
  if (lg.getBoundingClientRect().right > tb.left - 8) lg.classList.add('raised');
}
function resize() { placeLegend(); DPR = Math.min(2, devicePixelRatio || 1); VW = innerWidth; VH = innerHeight; map.width = VW * DPR; map.height = VH * DPR; draw(); }
function home() {
  const [x, y] = local(...HOME_VIEW); S.view.cx = x; S.view.cy = y;
  S.view.s = Math.min(VW / 12000, VH / 8000) * (VW < 640 ? 1.3 : 1.15); clampView();
}
function clampView() {
  const v = S.view; v.s = clamp(v.s, Math.min(VW / S.Wm, VH / S.Hm) * 0.9, 3);
  v.cx = clamp(v.cx, 0, S.Wm); v.cy = clamp(v.cy, 0, S.Hm);
}
const toScreen = (x, y) => [(x - S.view.cx) * S.view.s + VW / 2, -(y - S.view.cy) * S.view.s + VH / 2];
const toLocal = (sx, sy) => [(sx - VW / 2) / S.view.s + S.view.cx, -(sy - VH / 2) / S.view.s + S.view.cy];
let raf = 0;
function draw() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); }
function viewLevel() { return clamp(Math.ceil(Math.log2(0.8 / (S.view.s * 10))), 0, 3); }
function visibleTiles(l) {
  const res = S.meta.levels[l].res, [x0, y1] = toLocal(0, 0), [x1, y0] = toLocal(VW, VH), out = [];
  const c0 = Math.max(0, Math.floor(x0 / res / TS)), c1 = Math.min(S.meta.levels[l].nx - 1, Math.floor(x1 / res / TS));
  const r0 = Math.max(0, Math.floor((S.Hm - y1) / res / TS)), r1 = Math.min(S.meta.levels[l].ny - 1, Math.floor((S.Hm - y0) / res / TS));
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) out.push([c, r]);
  return out;
}
function tileTransform(l, tx, ty) {
  const v = S.view, res = S.meta.levels[l].res, k = v.s * res;
  const e = ((tx * TS + 0.5) * res - v.cx) * v.s + VW / 2, f = (-(S.Hm - (ty * TS + 0.5) * res) + v.cy) * v.s + VH / 2;
  g.setTransform(DPR * k, 0, 0, DPR * k, DPR * e, DPR * f); return k;
}
function render() {
  if (!S.meta) return;
  const v = S.view, L = viewLevel(), px10 = v.s * 10;
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.fillStyle = T.bg; g.fillRect(0, 0, VW, VH);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'medium';   // 'high' coûte ~10 ms par frame pour un gain invisible
  // fonds : du plus grossier au niveau voulu (une tuile pas encore là laisse voir le niveau du dessous)
  // une tuile grossière n'est dessinée que si une tuile fine visible manque encore
  const want = visibleTiles(L).map(([tx, ty]) => getTile(L, tx, ty));
  const ready = (t) => t && t.state === 'ok' && t.base;
  if (!want.every((t) => ready(t) || t.state === 'none')) {
    for (let l = 3; l > L; l--) {
      for (const [tx, ty] of visibleTiles(l)) {
        const t = l === 3 ? getTile(l, tx, ty) : S.tiles.get(tkey(l, tx, ty));
        if (!ready(t)) continue;
        tileTransform(l, tx, ty); g.drawImage(t.base, -0.5, -0.5);
      }
    }
  }
  for (const t of want) {
    if (!ready(t)) continue;
    t.used = ++useClock; tileTransform(L, t.x, t.y); g.drawImage(t.base, -0.5, -0.5);
  }
  // courbes du niveau courant
  for (const [tx, ty] of visibleTiles(L)) {
    const t = S.tiles.get(tkey(L, tx, ty)); if (!t || t.state !== 'ok') continue;
    if (!t.contours) { queueWork(t); continue; }
    const k = tileTransform(L, tx, ty);
    for (const c of t.contours) {
      if (c.land) {
        if (!SET.relief) continue;
        if (!c.major && px10 < 0.5) continue;
        g.strokeStyle = T.landLine[c.major ? 0 : 1]; g.lineWidth = (c.major ? 0.8 : 0.5) / k; g.stroke(c.p); continue;
      }
      if (!c.major && px10 < 0.9 && c.L > 30) continue;
      const deep = c.L > 30;
      g.strokeStyle = (deep ? T.deep : T.shallow)[c.major ? 0 : 1];
      g.lineWidth = (c.major ? 0.9 : 0.6) / k; g.stroke(c.p);
    }
  }
  // trait de côte
  g.setTransform(DPR * v.s, 0, 0, -DPR * v.s, DPR * (VW / 2 - v.cx * v.s), DPR * (VH / 2 + v.cy * v.s));
  const [qx0, qy1] = toLocal(0, 0), [qx1, qy0] = toLocal(VW, VH);
  g.save(); g.beginPath(); g.rect(0, 0, S.Wm, S.Hm); g.clip();
  g.strokeStyle = T.coast; g.lineWidth = 0.9 / v.s; g.lineJoin = 'round'; g.beginPath();
  const step = v.s < 0.05 ? 4 : v.s < 0.15 ? 2 : 1;
  for (const { ring, bb } of S.coast) {
    if (bb[2] < qx0 || bb[0] > qx1 || bb[3] < qy0 || bb[1] > qy1) continue;
    for (let i = 0; i < ring.length; i += step) { const [x, y] = ring[i]; i ? g.lineTo(x, y) : g.moveTo(x, y); }
    const [lx, ly] = ring[ring.length - 1]; g.lineTo(lx, ly);
  }
  g.stroke(); g.restore();
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (window.drawOverlays) drawOverlays(px10);
  drawLabels(px10);
  if (window.drawTop) drawTop();
  const cut = S.cut;   // la coupe d'un spot reste dans la fiche, pas sur la carte
  if (cut) {
    const a = toScreen(cut[0], cut[1]), b = toScreen(cut[2], cut[3]);
    g.strokeStyle = T.ink; g.lineWidth = 1.5; g.setLineDash(S.cut ? [] : [4, 4]);
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); g.setLineDash([]);
    g.fillStyle = T.ink; for (const p of [a, b]) { g.beginPath(); g.arc(p[0], p[1], 3, 0, 7); g.fill(); }
  }
  const target = 90 / v.s, nice = [50, 100, 200, 250, 500, 1000, 2000, 5000, 10000].find((n) => n >= target) || 10000;
  const lg = $('legend').getBoundingClientRect(), len = nice * v.s, x0 = VW < 640 ? 16 : 20;
  const y0 = lg.left < x0 + len + 60 && lg.height ? lg.top - 10 : VH - (VW < 640 ? 70 : 40);   // échelle au-dessus de la légende si elles se croisent
  const bar = () => { g.beginPath(); g.moveTo(x0, y0 - 4); g.lineTo(x0, y0); g.lineTo(x0 + len, y0); g.lineTo(x0 + len, y0 - 4); };
  const txt = nice >= 1000 ? nice / 1000 + ' km' : nice + ' m';
  g.font = '11px ' + FONT; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.strokeStyle = T.halo; g.lineWidth = 3.5; bar(); g.stroke(); g.strokeText(txt, x0 + len + 6, y0 - 2);
  g.strokeStyle = T.ink; g.lineWidth = 1; bar(); g.stroke(); g.fillStyle = T.ink; g.fillText(txt, x0 + len + 6, y0 - 2);
  if (S.wx) updateSectorFromView();
}
function label(text, x, y, color) {
  g.lineJoin = 'round'; g.lineWidth = 3.5; g.strokeStyle = T.halo; g.strokeText(text, x, y);
  g.fillStyle = color; g.fillText(text, x, y);
}
function drawLabels(px10) {
  g.textBaseline = 'middle';
  const boxes = [];
  const free = (x, y, w) => { const b = [x - 2, y - 8, x + w + 2, y + 8]; if (boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) return false; boxes.push(b); return true; };
  const onScreen = (sx, sy) => sx > -60 && sy > -20 && sx < VW + 60 && sy < VH + 20;
  for (const sp of S.spots) {
    const [sx, sy] = toScreen(sp.x, sp.y); if (!onScreen(sx, sy)) continue;
    const sc = sp.score;
    g.fillStyle = sc == null ? T.accent : sc > 66 ? '#2f7d5b' : sc > 40 ? '#b08a2e' : '#b4513a';
    g.strokeStyle = T.spotRing; g.lineWidth = 2;
    const r = sp === S.sel ? 6 : px10 > 0.3 ? 4.5 : 3.2;
    g.beginPath(); if (sp.k === 'Épave') g.rect(sx - r, sy - r, r * 2, r * 2); else g.arc(sx, sy, r, 0, 7); g.fill(); g.stroke();
    if (px10 > 0.35 || sp === S.sel) {
      g.font = (sp === S.sel ? '600 ' : '500 ') + '12px ' + FONT;
      const w = g.measureText(sp.n).width;
      if (sp === S.sel || free(sx + 6, sy, w + 6)) label(sp.n, sx + 9, sy, T.ink);
    }
  }
  if (SET.places) for (const p of S.places) {
    if (p.k === 'plage' && px10 < 1.6) continue;
    if (S.beach && p.x === S.beach.x && p.y === S.beach.y) continue;   // déjà nommée par son repère
    if ((p.k === 'pointe' || p.k === 'anse') && px10 < 0.8) continue;
    if (p.k === 'ilot' && px10 < 0.6) continue;
    const [sx, sy] = toScreen(p.x, p.y); if (!onScreen(sx, sy)) continue;
    const big = p.k === 'ville' || p.k === 'ile';
    g.font = (big ? '600 12px ' : '11px ') + FONT;
    if (!free(sx, sy, g.measureText(p.n).width + 6)) continue;
    if (!big) { g.fillStyle = T.soft; g.beginPath(); g.arc(sx, sy, 1.8, 0, 7); g.fill(); }
    label(p.n, sx + (big ? 0 : 5), sy, big ? T.ink : T.soft);
  }
}
function buildLegend() {
  const el = $('legend');
  for (const d of [0, 5, 10, 20, 30, 50, 100]) {
    const c = depthColor(d + 0.1), s = document.createElement('span');
    s.innerHTML = `<i style="background:rgb(${c.map(Math.round).join(',')})"></i>${d}`; el.append(s);
  }
  const m = document.createElement('span'); m.style.width = 'auto'; m.style.marginLeft = '4px'; m.textContent = 'm'; el.append(m);
}

// ---------- Interaction ----------
const ptrs = new Map(); let pinch = null, moved = false, downAt = null;
map.addEventListener('pointerdown', (e) => {
  map.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); moved = false; downAt = [e.clientX, e.clientY];
  if (S.cutting && ptrs.size === 1) { const [x, y] = toLocal(e.clientX, e.clientY); S.cut = [x, y, x, y]; draw(); return; }
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: S.view.s }; }
  map.classList.add('drag');
});
map.addEventListener('pointermove', (e) => {
  readout(e.clientX, e.clientY);
  if (!ptrs.has(e.pointerId)) return;
  const prev = ptrs.get(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 4) moved = true;
  if (S.cutting && S.cut && ptrs.size === 1) { const [x, y] = toLocal(e.clientX, e.clientY); S.cut[2] = x; S.cut[3] = y; draw(); return; }
  if (ptrs.size === 2 && pinch) {
    const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, pinch.s * d / pinch.d / S.view.s); return;
  }
  if (ptrs.size === 1) { S.view.cx -= (e.clientX - prev[0]) / S.view.s; S.view.cy += (e.clientY - prev[1]) / S.view.s; clampView(); draw(); }
});
const up = (e) => {
  ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; map.classList.remove('drag');
  if (!moved && !S.cutting && e.type === 'pointerup') clickAt(e.clientX, e.clientY);
  if (S.cutting && S.cut && e.type === 'pointerup') { if (Math.hypot(S.cut[2] - S.cut[0], S.cut[3] - S.cut[1]) < 5) { S.cut = null; draw(); } else showCut(); }
};
map.addEventListener('pointerup', up); map.addEventListener('pointercancel', up);
map.addEventListener('pointerleave', () => { $('readout').style.opacity = 0; });
map.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
function zoomAt(sx, sy, f) {
  const [x, y] = toLocal(sx, sy); S.view.s *= f; clampView();
  const [x2, y2] = toLocal(sx, sy); S.view.cx += x - x2; S.view.cy += y - y2; clampView(); draw();
}
$('zin').onclick = () => zoomAt(VW / 2, VH / 2, 1.5);
$('zout').onclick = () => zoomAt(VW / 2, VH / 2, 1 / 1.5);
$('cut').onclick = () => {
  S.cutting = !S.cutting; $('cut').setAttribute('aria-pressed', S.cutting); map.classList.toggle('cutting', S.cutting);
  if (!S.cutting) { S.cut = null; if (!S.sel) $('sheet').hidden = true; draw(); }
};
function readout(sx, sy) {
  if (!S.meta) return;
  const [x, y] = toLocal(sx, sy), b = zBest(x, y), el = $('readout');
  if (!b) { el.style.opacity = 0; return; }
  if (b.z > 0) { if (b.z < 1) { el.style.opacity = 0; return; } el.textContent = `alt. ${Math.round(b.z)} m`; }
  else { const d = -b.z; el.textContent = `${fr(d, d < 10 ? 1 : 0)} m${b.l === 0 && !lidarAt(0, x, y) ? ' · hors relevé laser' : ''}`; }
  el.style.left = sx + 'px'; el.style.top = sy + 'px'; el.style.opacity = 1;
}
function clickAt(sx, sy) {
  let best = null, bd = 18;
  for (const sp of S.spots) { const [px, py] = toScreen(sp.x, sp.y), d = Math.hypot(px - sx, py - sy); if (d < bd) { bd = d; best = sp; } }
  if (best) selectSpot(best); else if (window.clickZone) clickZone(...toLocal(sx, sy));
}

// ---------- Fiche spot et coupe ----------
async function selectSpot(sp, fly) {
  S.sel = sp; S.cut = null;
  if (fly) { S.view.s = Math.max(S.view.s, VW < 640 ? 0.8 : 1.1); S.view.cx = sp.x; S.view.cy = sp.y; if (VW < 640) S.view.cy -= VH * 0.22 / S.view.s; clampView(); }
  $('sheet').hidden = false; $('sheet').classList.add('spot'); $('sName').textContent = sp.n; $('sMeta').textContent = sp.k + ' · lecture des fonds…'; $('sProf').textContent = '';
  renderCond(true); renderSpotCond(); if (window.onSpotSheet) onSpotSheet(sp); draw();
  await refineSpot(sp);
  if (S.sel !== sp) return;
  const open = DIRS.filter((_, i) => sp.exp[i] > 0.75);
  const extra = [sp.sunk && !sp.w ? 'coulé le ' + new Date(sp.sunk).toLocaleDateString('fr-FR') : null, sp.d].filter(Boolean).join(' · ');
  $('sMeta').textContent = `${sp.k} · ${sp.sector.n} · face au ${card(sp.sea)} · ${sp.dist ? sp.goal + ' m à ' + Math.round(sp.dist / 10) * 10 + ' m' + (sp.goal > 20 ? ' (départ à ' + Math.round(sp.depth) + ' m)' : ' du bord') : 'peu profond'} · exposé ${open.length ? 'du ' + compactDirs(open) : 'à peu de choses'}${extra ? ' · ' + extra : ''}`;
  if (!lidarAt(0, sp.ex, sp.ey)) $('sMeta').textContent += ' · fonds peu précis ici (hors relevé laser)';
  draw();
}
function compactDirs(list) { return list.length > 6 ? list[0] + ' au ' + list[list.length - 1] : list.join(', '); }
let cutSeq = 0;
async function showCut() {
  const c = S.cut; if (!c) return;
  S.sel = null; const seq = ++cutSeq;
  $('sheet').hidden = false; $('sheet').classList.remove('spot'); $('sName').textContent = 'Coupe'; $('sCond').innerHTML = ''; if (window.onSpotSheet) onSpotSheet(null);
  const p = await profileAsync(c[0], c[1], c[2], c[3]);
  if (seq !== cutSeq) return;
  $('sMeta').textContent = `${p.L >= 1000 ? fr(p.L / 1000) + ' km' : Math.round(p.L) + ' m'} · fond max ${fr(p.maxD, p.maxD < 10 ? 1 : 0)} m${p.maxH > 1 ? ' · alt. max ' + Math.round(p.maxH) + ' m' : ''} · pente max sous l’eau ${Math.round(p.slope)}°`;
  $('sProf').textContent = p.maxD === 0 ? '' : p.lidarShare > 0.6 ? 'Relevé laser 2015' : p.lidarShare > 0.1 ? 'En partie hors relevé laser (moins précis au large)' : 'Hors relevé laser : fonds au pas de ~115 m';
  drawProfile(p);
}
$('sheetClose').onclick = () => { $('sheet').hidden = true; S.sel = null; S.cut = null; renderCond(); draw(); };
function drawProfile(p) {
  const cv = $('profile'), c = cv.getContext('2d'), dpr = devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  cv.width = W * dpr; cv.height = H * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
  const maxD = Math.max(5, Math.ceil(p.maxD / 5) * 5 + 2), maxH = p.maxH > 1 ? Math.ceil(p.maxH / 10) * 10 : 2;
  const top = 8, bot = H - 14, left = 32;
  const span = maxD + maxH, Y = (z) => top + (maxH - clamp(z, -maxD, maxH)) / span * (bot - top);
  const X = (d) => left + d / p.L * (W - left - 4);
  c.fillStyle = T.profSea; c.fillRect(left, Y(0), W - left - 4, bot - Y(0));
  c.font = '10px ' + FONT; c.fillStyle = T.muted; c.strokeStyle = T.grid; c.lineWidth = 1;
  const step = [5, 10, 20, 50, 100, 200, 500].find((s) => span / s <= 6) || 1000;
  for (let d = -Math.floor(maxH / step) * step; d <= maxD; d += step) { c.beginPath(); c.moveTo(left, Y(-d)); c.lineTo(W - 4, Y(-d)); c.stroke(); c.textAlign = 'right'; c.fillText((d < 0 ? '+' + -d : d) + '', left - 5, Y(-d) + 3); }
  c.textAlign = 'center'; c.fillText(p.L >= 1000 ? fr(p.L / 1000) + ' km' : Math.round(p.L) + ' m', W - 22, H - 2);
  const yy = (q) => Y(isNaN(q.z) ? 0 : q.z);
  c.beginPath(); c.moveTo(X(0), bot); for (const q of p.pts) c.lineTo(X(q.d), yy(q)); c.lineTo(X(p.L), bot); c.closePath(); c.fillStyle = T.profGround; c.fill();
  c.beginPath(); p.pts.forEach((q, i) => c[i ? 'lineTo' : 'moveTo'](X(q.d), yy(q))); c.strokeStyle = T.ink; c.lineWidth = 1.2; c.stroke();
  c.strokeStyle = T.accent; c.beginPath(); c.moveTo(left, Y(0)); c.lineTo(W - 4, Y(0)); c.stroke();
}

// ---------- Conditions (Open-Meteo, un point par secteur) ----------
async function loadWeather() {
  const lat = (k) => SECTORS.map((s) => s[k][0]).join(','), lon = (k) => SECTORS.map((s) => s[k][1]).join(',');
  const common = 'timezone=Europe%2FParis&past_days=3&forecast_days=16';
  try {
    let [m, w, far] = await Promise.all([
      fetch(`https://marine-api.open-meteo.com/v1/marine?latitude=${lat('sea')}&longitude=${lon('sea')}&${common}&cell_selection=sea&hourly=wave_height,wave_direction,wave_period,sea_surface_temperature,ocean_current_velocity`).then((r) => r.json()),
      fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat('land')}&longitude=${lon('land')}&${common}&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation,temperature_2m,apparent_temperature,cloud_cover,weather_code&daily=sunrise,sunset&wind_speed_unit=kn`).then((r) => r.json()),
      // houle ECMWF : prend le relais quand Météo-France s'arrête (~9 jours) ; facultative
      fetch(`https://marine-api.open-meteo.com/v1/marine?latitude=${lat('sea')}&longitude=${lon('sea')}&${common}&cell_selection=sea&models=ecmwf_wam025&hourly=wave_height,wave_direction,wave_period`).then((r) => r.json()).catch(() => null),
    ]);
    if (!Array.isArray(m)) m = [m]; if (!Array.isArray(w)) w = [w];
    if (!m[0].hourly || !w[0].hourly) throw new Error(m[0].reason || w[0].reason);
    const off = m[0].utc_offset_seconds * 1000, ms = (s) => Date.parse(s + 'Z') - off;
    SECTORS.forEach((sc, i) => { sc.m = m[i].hourly; sc.w = w[i].hourly; });
    if (Array.isArray(far)) SECTORS.forEach((sc, i) => extendSwell(sc.m, far[i] && far[i].hourly));
    const end = Math.min(...SECTORS.map((sc) => sc.m.wave_height.findLastIndex((v) => v != null)));   // dernière heure avec houle partout
    S.wx = { seq: Date.now(), end, t: m[0].hourly.time.map(ms), sun: w[0].daily.time.map((_, i) => [ms(w[0].daily.sunrise[i]), ms(w[0].daily.sunset[i])]) };
    S.t = Math.floor(Date.now() / 3600000) * 3600000;
    renderCond();
  } catch (e) { $('cVis').textContent = '—'; $('cWhen').textContent = 'conditions indisponibles'; }
}
// Prolonge la houle avec le modèle ECMWF, plus grossier : hauteurs recalées sur Météo-France aux 48 dernières heures communes.
// L'eau varie peu : sa dernière température prévue est gardée.
function extendSwell(m, far) {
  const last = m.wave_height.findLastIndex((v) => v != null);
  if (far && far.wave_height && last >= 0) {
    let a = 0, b = 0;
    for (let i = Math.max(0, last - 47); i <= last; i++) if (m.wave_height[i] != null && far.wave_height[i] != null) { a += m.wave_height[i]; b += far.wave_height[i]; }
    const k = b > 0 ? clamp(a / b, 0.5, 1.5) : 1;
    for (let i = last + 1; i < m.time.length; i++) {
      if (far.wave_height[i] == null) continue;
      m.wave_height[i] = far.wave_height[i] * k; m.wave_direction[i] = far.wave_direction[i]; m.wave_period[i] = far.wave_period[i];
    }
  }
  const sst = m.sea_surface_temperature, ls = sst.findLastIndex((v) => v != null);
  if (ls >= 0) for (let i = ls + 1; i < sst.length; i++) sst[i] = sst[ls];
}
const hourIdx = (t) => { const T = S.wx.t; const i = T.findIndex((x) => x >= t); return i < 0 ? T.length - 1 : i; };
const val = (arr, i) => { if (!arr) return null; for (let k = 0; k < 4; k++) if (arr[i - k] != null) return arr[i - k]; return null; };
const isDay = (t) => S.wx.sun.some(([a, b]) => t >= a && t <= b);

// Estimation pour un spot à l'heure i (hypothèses rappelées dans l'interface) :
// base saisonnière, pluie des 72 h (plus en rade), houle et clapot ramenés à l'exposition du spot, mistral soutenu.
const SEASON = [14, 14, 12, 10, 10, 12, 15, 16, 16, 15, 14, 14];
function estimate(sp, i) {
  const { m, w } = sp.sector;
  const hs = val(m.wave_height, i) ?? 0, wdir = val(m.wave_direction, i) ?? 180, per = val(m.wave_period, i) ?? 5;
  const wind = val(w.wind_speed_10m, i) ?? 0, wd = val(w.wind_direction_10m, i) ?? 0, gust = val(w.wind_gusts_10m, i) ?? wind;
  const cur = (val(m.ocean_current_velocity, i) ?? 0) / 1.852;
  let rain = 0; for (let k = Math.max(0, i - 72); k <= i; k++) rain += w.precipitation[k] || 0;
  let mis = 0, n = 0; for (let k = Math.max(0, i - 48); k <= i; k++) { const d = w.wind_direction_10m[k], s = w.wind_speed_10m[k]; if (d == null) continue; n++; if (d >= 280 && d <= 345 && s >= 15) mis++; }
  const e = (deg) => sp.exp[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
  const hsSpot = hs * Math.max(0.12, e(wdir)) ** 1.2, chop = wind * Math.max(0.1, e(wd));
  let vis = SEASON[new Date(S.wx.t[i]).getMonth()];
  vis -= Math.min(8, rain * 0.25) * (sp.rade ? 1.4 : 1);
  if (hsSpot > 0.4) vis -= (hsSpot - 0.4) * (sp.depth < 12 ? 7 : 4);
  vis -= Math.max(0, chop - 12) * 0.25;
  const mistral = n && mis / n > 0.3; if (mistral) vis += 2;
  if (sp.rade) vis -= 2;
  vis = clamp(vis, 2, 25);
  const comfort = clamp(100 - hsSpot * 75 - Math.max(0, chop - 6) * 3.5 - Math.max(0, gust - 25) * 1.5 - (cur > 0.8 ? 10 : 0), 0, 100);
  const score = Math.round(clamp(0.6 * comfort + 0.4 * vis / 20 * 100, 0, 100));
  return { hs, wdir, per, wind, wd, gust, rain, hsSpot, vis, score, mistral, sst: val(m.sea_surface_temperature, i) };
}
let curSector = null;
function sectorAtView() {
  let best = null, bd = 1e18; for (const sc of SECTORS) { const d = (sc.x - S.view.cx) ** 2 + (sc.y - S.view.cy) ** 2; if (d < bd) { bd = d; best = sc; } }
  return best;
}
function updateSectorFromView() { const sc = sectorAtView(); if (sc !== curSector) { curSector = sc; if (!S.sel) renderCond(true); } }
function renderCond(noDraw) {
  if (!S.wx) return;
  const i = hourIdx(S.t); curSector = curSector || sectorAtView();
  const sel = S.sel && S.sel.sector ? S.sel : null, sc = sel ? sel.sector : curSector;
  for (const sp of S.spots) { sp.est = estimate(sp, i); sp.score = sp.est.score; }
  if (sel && sel.point && sel.est) sel.est = estimate(sel, i);
  const mine = S.spots.filter((sp) => sp.sector === sc).sort((a, b) => b.score - a.score);
  // un endroit sélectionné (spot ou point en mer) : ses propres conditions, houle ressentie sur place
  const e = sel && sel.est ? { ...sel.est, hs: sel.est.hsSpot } : (mine[0] || S.spots[0]).est;
  $('cSector').textContent = sel && sel.est ? (sel.point ? 'ce point' : sel.n) : sc.n;
  $('cVis').textContent = `${Math.max(2, Math.round(e.vis * 0.7))}–${Math.round(e.vis * 1.3)} m`;
  const now = Math.floor(Date.now() / 3600000) * 3600000;
  $('cWhen').textContent = S.t === now ? 'maintenant' : fmtWhen(S.t);
  $('cSst').textContent = e.sst == null ? '—' : `${fr(e.sst)} °C · ${e.sst < 14 ? '7 mm' : e.sst < 18 ? '5 mm' : e.sst < 22 ? '3 mm' : 'shorty'}`;
  $('cWave').textContent = `${fr(e.hs)} m ${card(e.wdir)} · ${Math.round(e.per)} s`;
  $('cWind').textContent = `${Math.round(e.wind)} nd ${card(e.wd)} · raf. ${Math.round(e.gust)}`;
  $('cRain').textContent = `${fr(e.rain, 0)} mm`;
  $('cSpots').innerHTML = '';
  for (const sp of mine.slice(0, 5)) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="n">${sp.n}</span><span class="bar"><i style="width:${sp.score}%"></i></span><span class="s">${sp.score}</span>`;
    li.onclick = () => selectSpot(sp, true); $('cSpots').append(li);
  }
  let bt = null, bs = -1, bsp = null;
  for (let k = hourIdx(now); k < S.wx.t.length && S.wx.t[k] < now + 48 * 3600000; k++) {
    if (!isDay(S.wx.t[k] + 1800000)) continue;
    for (const sp of mine) { const s = estimate(sp, k).score; if (s > bs) { bs = s; bt = S.wx.t[k]; bsp = sp; } }
  }
  $('cBest').innerHTML = bt ? `Plongée, meilleur créneau sur 48 h : <b>${fmtWhen(bt)}</b> à <b>${bsp.n}</b> (${bs}).` : '';
  const why = [];
  if (e.rain > 10) why.push('pluie récente : eau chargée près des rejets, surtout en rade');
  if (e.mistral) why.push('mistral soutenu : eau brassée, plus froide, souvent plus claire');
  if (e.hs > 1) why.push(`houle de ${card(e.wdir)} : privilégier les faces abritées`);
  if (!isDay(S.t + 1800000)) why.push('de nuit');
  $('cWhy').textContent = (why.length ? why.join(' · ') + '. ' : '') + 'Visibilité : estimation (saison, pluie, houle, vent), pas une mesure.';
  if (window.renderSwim) renderSwim(sc);
  drawSpark(mine);
  if (window.onCond) onCond(e);
  if (S.sel) renderSpotCond();
  if (!noDraw) draw();
}
function fmtWhen(t) {
  const d = new Date(t), today = new Date();
  const day = d.toDateString() === today.toDateString() ? "aujourd'hui" : d.toDateString() === new Date(Date.now() + 864e5).toDateString() ? 'demain' : d.toLocaleDateString('fr-FR', t - Date.now() < 5 * 864e5 ? { weekday: 'long' } : { weekday: 'short', day: 'numeric', month: 'short' });
  return `${day} ${d.getHours()} h`;
}
function renderSpotCond() {
  const sp = S.sel; if (!sp || !sp.est) { $('sCond').innerHTML = ''; return; }
  const e = sp.est;
  $('sCond').innerHTML = `<div>Houle sur place<b>${fr(e.hsSpot)} m</b></div><div>Visibilité<b>~${Math.round(e.vis)} m</b></div><div>Indice<b>${e.score}/100</b></div>`;
}
function drawSpark(list) {
  const cv = $('spark'), c = cv.getContext('2d'), dpr = devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  if (!W || !list.length) return;
  cv.width = W * dpr; cv.height = H * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
  const now = Math.floor(Date.now() / 3600000) * 3600000, t0 = S.sparkT0 || now - 3 * 3600000, t1 = t0 + 48 * 3600000;
  const X = (t) => (t - t0) / (t1 - t0) * W, Y = (s) => H - 12 - s / 100 * (H - 16);
  c.fillStyle = T.night;
  for (let t = t0; t < t1; t += 3600000) if (!isDay(t + 1800000)) c.fillRect(X(t), 0, X(t + 3600000) - X(t) + 0.5, H - 12);
  c.beginPath();
  for (let t = t0, f = true; t <= t1; t += 3600000) { const k = hourIdx(t), s = Math.max(...list.map((sp) => estimate(sp, k).score)); c[f ? 'moveTo' : 'lineTo'](X(t), Y(s)); f = false; }
  c.strokeStyle = T.accent; c.lineWidth = 1.4; c.stroke();
  c.fillStyle = T.muted; c.font = '10px ' + FONT; c.textAlign = 'center';
  for (let t = t0; t <= t1; t += 3600000) { const h = new Date(t).getHours(); if (h === 0) c.fillText(new Date(t).toLocaleDateString('fr-FR', { weekday: 'short' }), X(t), H - 1); else if (h === 12) c.fillText('12 h', X(t), H - 1); }
  c.strokeStyle = T.ink; c.lineWidth = 1; c.beginPath(); c.moveTo(X(S.t), 0); c.lineTo(X(S.t), H - 12); c.stroke();
  S.spark = { t0, t1 };
}
function sparkPick(e) {
  if (!S.spark) return;
  const r = $('spark').getBoundingClientRect(), f = clamp((e.clientX - r.left) / r.width, 0, 1);
  S.t = Math.round((S.spark.t0 + (S.spark.t1 - S.spark.t0) * f) / 3600000) * 3600000; renderCond();
}
$('spark').addEventListener('pointerdown', (e) => { $('spark').setPointerCapture(e.pointerId); sparkPick(e); });
$('spark').addEventListener('pointermove', (e) => { if (e.buttons) sparkPick(e); });
$('condToggle').onclick = () => { const c = $('cond').classList.toggle('closed'); $('condToggle').setAttribute('aria-expanded', !c); if (!c) renderCond(); };
if (innerWidth < 640) { $('cond').classList.add('closed'); $('condToggle').setAttribute('aria-expanded', false); }

addEventListener('resize', resize);
resize();
boot().catch((e) => { $('loading').textContent = 'Impossible de lire les fonds (' + e.message + ')'; });
