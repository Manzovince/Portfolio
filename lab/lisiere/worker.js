import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
// ════════════════════════════════════════════════════════════════════
//  Bruit & aléatoire
// ════════════════════════════════════════════════════════════════════
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let rnd = mulberry32(1);
const R = (a = 0, b = 1) => a + (b - a) * rnd();
let perm = new Uint8Array(512);
function seedNoise(seed) {
  const r = mulberry32(seed * 7 + 3), p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
}
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function g2(h, x, y) { switch (h & 7) { case 0: return x + y; case 1: return -x + y; case 2: return x - y; case 3: return -x - y; case 4: return x; case 5: return -x; case 6: return y; default: return -y; } }
function noise(x, y) {
  const fx = Math.floor(x), fy = Math.floor(y), X = fx & 255, Y = fy & 255; x -= fx; y -= fy;
  const u = fade(x), v = fade(y), a = perm[X] + Y, b = perm[X + 1] + Y;
  return lerp(lerp(g2(perm[a], x, y), g2(perm[b], x - 1, y), u), lerp(g2(perm[a + 1], x, y - 1), g2(perm[b + 1], x - 1, y - 1), u), v) * 0.75;
}
function fbm(x, y, o = 4) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * noise(x * f, y * f); f *= 2.03; a *= 0.5; } return s * 1.6; }

// ════════════════════════════════════════════════════════════════════
//  Monde : biomes (climat procédural), relief, eau, sentier
// ════════════════════════════════════════════════════════════════════
const SIZE = 340, HALF = SIZE / 2;
const AK = (SIZE / 260) ** 2;   // facteur de densité : les quantités d'objets suivent la surface
const WL = -3.6; // niveau de l'eau
let pathPh = [0, 0], clearing = new THREE.Vector2();
const pathBase = z => 15 * Math.sin(z * 0.03 + pathPh[0]) + 7 * Math.sin(z * 0.083 + pathPh[1]);
const PSTEP = 2, pathNodes = new Map(), pathOff = new Map();
const _pw = new Float32Array(32);
function pathRelief(x, z) {   // le relief que voit le sentier : celui du terrain, sans les gorges des badlands (creusées le long du sentier)
  let h = baseRelief(x, z); const rm = ridgeMaskRaw(x, z);
  if (rm > 0.01) h += smooth(0, 1, rm) * 5 + Math.pow(rm, 1.4) * mountainH(x, z) * 46;
  const mt = _mt; climateWeights(x, z, _pw); _mt = mt; const w = _pw;
  if (w[BI.desert] > 0.02) h = lerp(h, h * 0.35 + dunes(x, z) * 4.6 + butte(x, z) * 7, smooth(0.05, 0.55, w[BI.desert]));
  if (w[BI.alpage] > 0.02) h += smooth(0, 0.6, w[BI.alpage]) * (8 + fbm(x * 0.018 + 61, z * 0.018 - 13, 3) * 4);
  const hills = w[BI.lande] * 1.9 + w[BI.pinede] * 1.1 + w[BI.maquis] * 1.5 + w[BI.taiga] * 0.8 + w[BI.steppe] * 0.5 + w[BI.alpage] * 1.6;
  if (hills > 0.02) h += hills * (fbm(x * 0.035 + 5, z * 0.035, 3) * 2.4 + 0.6);
  const m = smooth(0.2, 0.62, w[BI.marais]);   // marais : cuvette basse et mares
  if (m > 0) h = lerp(h, WL + 0.3 - smooth(-0.08, 0.22, fbm(x * 0.05 + 300, z * 0.05, 3)) * 1.3, m);
  return h;
}
// Le sentier se construit pas à pas (2 m) : il essaie plusieurs écarts latéraux et regarde 6 pas plus loin dans
// chaque direction ; la pente coûte de plus en plus cher (carré), si bien qu'il contourne les buttes et les talus
// plutôt que de les gravir, tout en restant à peu près sur son tracé de base et sans virages brusques.
const PATH_LOOK = [1, 0.75, 0.55, 0.4, 0.28, 0.2], PATH_FAR = [8, 14, 22];
function pathNode(k) {
  if (k === 0) return pathBase(0);
  let v = pathNodes.get(k); if (v !== undefined) return v;
  const sg = k > 0 ? 1 : -1; let j = k - sg; while (j !== 0 && !pathNodes.has(j)) j -= sg;
  let x = j === 0 ? pathBase(0) : pathNodes.get(j), po = pathOff.get(j) || 0;
  for (let i = j + sg; ; i += sg) {
    const z0 = (i - sg) * PSTEP, h0 = pathRelief(x, z0), b = pathBase(i * PSTEP);
    let best = x, bo = 0, bc = 1e9;
    for (let o = -3.2; o <= 3.21; o += 0.4) {
      let c = (x + o - b) ** 2 * 0.0008 + (o - po) ** 2 * 0.22, hp = h0;
      for (let q = 0; q < PATH_LOOK.length; q++) {
        const hq = pathRelief(x + o * (q + 1), z0 + sg * PSTEP * (q + 1)), d = Math.abs(hq - hp) / Math.hypot(PSTEP, o);
        c += (d * 4 + d * d * 45) * PATH_LOOK[q]; hp = hq;
      }
      for (const q of PATH_FAR) {   // sondes lointaines dans la même direction : vers les cols et les passages bas
        const dd = Math.abs(pathRelief(x + o * q, z0 + sg * PSTEP * q) - h0) / (Math.hypot(PSTEP, o) * q);
        c += (dd * 6 + dd * dd * 40) * 0.6;
      }
      if (c < bc) { bc = c; best = x + o; bo = o; }
    }
    x = best; po = bo; pathNodes.set(i, x); pathOff.set(i, po);
    if (i === k) return x;
  }
}
const pathX = z => { const f = z / PSTEP, k = Math.floor(f), t = f - k, a = pathNode(k - 1), b = pathNode(k), c = pathNode(k + 1), d = pathNode(k + 2);
  return lerp((a + 2 * b + c) / 4, (b + 2 * c + d) / 4, t); };
// réseau : le grand sentier (pathX) + chemins de gravier + sentes étroites. Les deux derniers sont les lignes de niveau
// zéro d'un bruit auquel on ajoute le relief de fond : ils serpentent en suivant à peu près les courbes de niveau.
const trailF = (i, x, z) => i === 1 ? fbm(x * 0.003 + 61, z * 0.003 - 17, 2) + baseRelief(x, z) * 0.11
                                     : fbm(x * 0.006 - 29, z * 0.006 + 44, 2) * 0.8 + baseRelief(x, z) * 0.09 + 0.12;
const TRAIL_HW = [1.9, 1.25, 0.7];
const TRAILS_ON = false;   // chemins secondaires désactivés : seul le grand sentier reste
const trailOn = (i, x, z) => TRAILS_ON && fbm(x * 0.0022 + i * 53, z * 0.0022 - i * 31, 2) > (i === 1 ? 0 : 0.12);   // les chemins ne parcourent que certaines régions
function trailInfo(x, z) {
  let d0 = Math.abs(x - pathX(z)), best = { d: d0, hw: 1.9, s: 0 };
  if (ridgeMaskRaw(x, z) > 0.5) return best;
  for (let i = 1; i <= 2; i++) {
    if (!trailOn(i, x, z)) continue;
    const f = trailF(i, x, z); if (Math.abs(f) > 0.07) continue;
    const d = Math.abs(f) / (Math.hypot(trailF(i, x + 1, z) - f, trailF(i, x, z + 1) - f) + 1e-5), hw = TRAIL_HW[i];
    if (d - hw < best.d - best.hw) best = { d, hw, s: i };
  }
  return best;
}
// sentier plus ou moins marqué : par endroits il s'efface presque (l'herbe et les fleurs reprennent)
const pathVis = (x, z) => clamp(0.52 + fbm(x * 0.017 + 211, z * 0.017 - 97, 2) * 1.35, 0.35, 1);
// couleur du sentier selon le sol : terre, latérite, sable, calcaire, gravier, boue…
const PATH_PAL = {
  foret: ['#8a6a48', '#6a4e34'], pinede: ['#8e6c46', '#6e5236'], prairie: ['#a08a5c', '#86704a'], marais: ['#5e5238', '#4a4030'],
  savane: ['#b87a4a', '#9a6038'], tropic: ['#7a4a30', '#5e3826'], desert: ['#dcc08c', '#c8a874'], bambou: ['#9a8a5a', '#7e6e46'],
  automne: ['#9a6a3a', '#7a5030'], lande: ['#8a8270', '#6e6656'], taiga: ['#7a6a52', '#5e5240'], maquis: ['#cfc3a4', '#ad9f82'],
  steppe: ['#b8a67c', '#9a8862'], alpage: ['#8c7a5a', '#6e5e44'], montagne: ['#9e988c', '#7c766a'], littoral: ['#dccc9e', '#c2b082'],
  mangrove: ['#5e5236', '#4a3e2a'], badlands: ['#c87a4a', '#a85e36'], clairiere: ['#9a7e56', '#7e6444'],
};
const _ppa = Object.fromEntries(Object.entries(PATH_PAL).map(([k, v]) => [k, v.map(h => { const c = new THREE.Color(h); return [c.r * 255, c.g * 255, c.b * 255]; })]));
const pathDist = (x, z) => { const t = trailInfo(x, z); return t.d + 1.9 - t.hw; };

// Chaque biome occupe une région du plan (température, humidité) ; deux champs de bruit
// à grande échelle donnent le climat en tout point, les poids sont un « soft-Voronoï ».
const BIOMES = [
  { id: 'foret',   name: 'Forêt',           t: 0.50, h: 0.52, trees: 1.0,  map: '#3f7a34', grass: 1.0, flowers: 1.0, tint: [1, 1, 1] },
  { id: 'pinede',  name: 'Pinède',          t: 0.12, h: 0.50, trees: 0.95, map: '#2a5546', grass: 0.45, flowers: 0.2, tint: [0.85, 0.95, 0.9] },
  { id: 'prairie', name: 'Prairie fleurie', t: 0.86, h: 0.36, trees: 0.08, map: '#a6c85c', grass: 2.0, flowers: 3.2, tint: [1.08, 1.08, 0.85] },
  { id: 'marais',  name: 'Marais',          t: 0.62, h: 0.92, trees: 0.3,  map: '#4f7a62', grass: 1.3, flowers: 0.5, tint: [0.85, 0.95, 0.85] },
  { id: 'savane', name: 'Savane',           t: 0.90, h: 0.24, trees: 0.22, map: '#c8b45a', grass: 2.2, flowers: 0.2, tint: [1.45, 1.15, 0.45] },
  { id: 'tropic', name: 'Forêt tropicale',  t: 0.88, h: 0.97, trees: 1.25, map: '#2f6a2c', grass: 0.4, flowers: 0.3, tint: [0.8, 1.0, 0.75] },
  { id: 'desert', name: 'Désert',           t: 0.95, h: 0.05, trees: 0.24, map: '#e2c286', grass: 0.12, flowers: 0.0, tint: [1.3, 1.1, 0.55] },
  { id: 'bambou', name: 'Bambouseraie',    t: 0.80, h: 0.72, trees: 0.55, map: '#8cbc4c', grass: 0.25, flowers: 0.1, tint: [1.05, 1.05, 0.85] },
  { id: 'automne', name: "Bois d'automne",  t: 0.30, h: 0.82, trees: 0.95, map: '#c8742e', grass: 0.7, flowers: 0.4, tint: [1.15, 1.0, 0.7] },
  { id: 'lande',   name: 'Lande rocheuse',  t: 0.24, h: 0.10, trees: 0.15, map: '#8a7a92', grass: 0.7, flowers: 0.5, tint: [1.1, 1.0, 0.75] },
  { id: 'taiga',   name: 'Taïga claire',    t: 0.04, h: 0.7,  trees: 0.42, map: '#6a8462', grass: 0.5, flowers: 0.35, tint: [0.92, 1.0, 0.94] },
  { id: 'maquis',  name: 'Maquis & garrigue', t: 0.66, h: 0.13, trees: 0.4, map: '#9c9a5e', grass: 0.45, flowers: 0.7, tint: [1.12, 1.05, 0.76] },
  { id: 'steppe',  name: 'Steppe & toundra sèche', t: 0.06, h: 0.14, trees: 0.06, map: '#b0a47a', grass: 1.7, flowers: 0.25, tint: [1.15, 1.06, 0.78] },
  { id: 'alpage',  name: 'Prairie d’altitude', t: 0.17, h: 0.33, trees: 0.16, map: '#8cb45a', grass: 1.8, flowers: 2.8, tint: [1.0, 1.08, 0.86] },
  { id: 'clairiere', name: 'Clairière',     t: 0.6,  h: 0.6,  trees: 0.12, map: '#8cc05a', grass: 1.6, flowers: 2.6, tint: [1.05, 1.08, 0.86] },
  { id: 'badlands', name: 'Badlands & canyons', t: 0.8, h: 0.02, trees: 0.06, map: '#c8784a', grass: 0.15, flowers: 0.05, tint: [1.35, 1.0, 0.6] },
  { id: 'montagne', name: 'Montagne',       special: true, t: 0.03, h: 0.74, trees: 0.95, map: '#8d949c', grass: 0.55, flowers: 0.3, tint: [0.92, 1.0, 0.95] },
  { id: 'mangrove', name: 'Mangrove', special: true, t: 0.9, h: 0.9, trees: 1.1, map: '#4e6a3a', grass: 0.3, flowers: 0.1, tint: [0.85, 1.0, 0.8] },
  { id: 'littoral', name: 'Bord de mer',    special: true, t: 0.96, h: 0.14, trees: 0.4,  map: '#b9ae74', grass: 0.45, flowers: 0.35, tint: [1.15, 1.05, 0.7] },
];
const TREELINE = 13, SNOWLINE = 21;   // étages de montagne (altitude absolue)
// crêtes : bruit « ridged » (1 - |n|)², plusieurs octaves
function ridged(x, z) { let s = 0, a = 0.55, f = 0.011; for (let i = 0; i < 4; i++) { const n = 1 - Math.abs(noise(x * f + 31 * i, z * f - 17 * i) * 1.35); s += n * n * a; a *= 0.5; f *= 2.1; } return s / 1.03; }
const NB = BIOMES.length, BI = Object.fromEntries(BIOMES.map((b, i) => [b.id, i]));
let climOff = [0, 0, 0, 0];
// ── Géographie infinie : de très grands champs de bruit dessinent continents et mers, chaînes de
// montagnes (le long des lignes de niveau zéro d'un bruit), climat et rivières.
const gOff = { c: [0, 0], r: [0, 0], l: [0, 0] };
const SEA_M = 600, continent = (x, z) => fbm(x * 0.00055 + gOff.c[0], z * 0.00055 + gOff.c[1], 3) * 1.5 + 0.24;   // < 0 : la mer
const seaDist = (x, z) => -continent(x, z) * SEA_M;                                                  // ≈ mètres, > 0 en mer
function ridgeMaskRaw(x, z) {     // ≈ 1 sur l'arête d'une chaîne, 0 dans les plaines
  const n = fbm(x * 0.001 + gOff.r[0], z * 0.001 + gOff.r[1], 2), ridge = 1 - Math.abs(n) * 4.6;
  return smooth(0.3, 0.85, ridge + noise(x * 0.01 + 40, z * 0.01) * 0.08) * smooth(0.06, 0.32, continent(x, z)) * (0.65 + 0.35 * noise(x * 0.004 + 7, z * 0.004));
}
// multifractale à crêtes (Musgrave) sur des coordonnées déformées : arêtes, cols et vallons
function mountainH(x, z) {
  // relief alpin : arêtes vives (multifractale ridged), crêtes qui serpentent (déformation), sommets
  // plus hauts au cœur du massif, vallées en auge adoucies (pow), éboulis en pied de pente
  const wx = x + fbm(x * 0.006 + 5, z * 0.006, 3) * 42, wz = z + fbm(x * 0.006 - 9, z * 0.006 + 3, 3) * 42;
  let sum = 0, amp = 0.6, f = 0.0062, wgt = 1;
  for (let i = 0; i < 6; i++) {
    let n = 1 - Math.abs(noise(wx * f + i * 17.3, wz * f - i * 11.1) * 1.35); n = n * n * wgt;
    wgt = clamp(n * 1.9); sum += n * amp; amp *= 0.46; f *= 2.11;
  }
  const peak = 0.75 + 0.5 * clamp(0.5 + fbm(x * 0.0021 + 41, z * 0.0021 - 7, 2));   // massifs plus ou moins hauts
  return Math.pow(sum, 1.35) * peak * 1.25;
}
// Régions : le pays est découpé en grandes cellules (REG.S m) aux contours ondulés. Chacune prend UN biome, celui que désigne
// le climat (température, humidité : nappes très larges) en son centre ; deux voisines de même biome n'en font qu'une.
// Sur une frontière, les deux biomes se mélangent sur une cinquantaine de mètres.
const REG = { S: 640, F: 0.0008, T: 15, cells: new Map(), off: null };
function regionBiome(i, j) {   // cellule → [x, z, biome]
  if (REG.off !== climOff) { REG.cells.clear(); REG.off = climOff; }
  const k = i + ',' + j; let e = REG.cells.get(k); if (e) return e;
  const r = mulberry32(hash3(i, j, 977 + Math.round(climOff[0] * 13))), x = (i + 0.16 + r() * 0.68) * REG.S, z = (j + 0.16 + r() * 0.68) * REG.S;
  // plus frais en montagne, plus doux près des côtes ; un peu de hasard pour varier les voisinages
  const c = continent(x, z), rm = ridgeMaskRaw(x, z);
  const t = clamp(0.5 + fbm(x * REG.F + climOff[0], z * REG.F + climOff[1], 2) * 2.1 - rm * 0.25 + smooth(0.25, 0, c) * 0.08 + (r() - 0.5) * 0.16);
  const h = clamp(0.5 + fbm(x * REG.F + climOff[2], z * REG.F + climOff[3], 2) * 2.3 + smooth(0.2, 0, c) * 0.08 + (r() - 0.5) * 0.16);
  let b = 0, bd = 1e9; for (let n = 0; n < NB; n++) { const q = BIOMES[n]; if (q.special) continue; const d = (t - q.t) ** 2 + (h - q.h) ** 2; if (d < bd) { bd = d; b = n; } }
  if (REG.cells.size > 4000) REG.cells.clear();
  REG.cells.set(k, e = [x, z, b, t, h]); return e;
}
const _rgd = new Float64Array(9), _rge = new Array(9);
function climateWeights(x, z, out) {
  const c = continent(x, z), rm = ridgeMaskRaw(x, z), sd = -c * SEA_M;
  const X = x + fbm(x * 0.0042 + 71, z * 0.0042 - 19, 3) * 150, Z = z + fbm(x * 0.0042 - 37, z * 0.0042 + 58, 3) * 150, i0 = Math.floor(X / REG.S), j0 = Math.floor(Z / REG.S);
  let m = 1e9, n = 0, s = 0, t = 0, h = 0; out.fill(0);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const e = regionBiome(i0 + i, j0 + j), d = Math.hypot(X - e[0], Z - e[1]); _rge[n] = e; _rgd[n++] = d; if (d < m) m = d; }
  for (let i = 0; i < 9; i++) { const w = Math.exp((m - _rgd[i]) / REG.T); if (w < 0.004) continue; const e = _rge[i]; out[e[2]] += w; t += e[3] * w; h += e[4] * w; s += w; }
  for (let i = 0; i < NB; i++) out[i] /= s; t /= s; h /= s;
  const mL = smooth(-62, -22, sd), mM = smooth(0.22, 0.55, rm);
  const keep = 1 - Math.max(mL, mM);
  for (let i = 0; i < NB; i++) out[i] *= keep;
  const lw = mL * (1 - mM), mg = smooth(0.62, 0.8, t) * smooth(0.55, 0.78, h);   // côtes chaudes et humides : mangrove
  out[BI.littoral] = lw * (1 - mg); out[BI.mangrove] = lw * mg; out[BI.montagne] = mM;
  _mt = rm;
}
let _mt = 0;
// ── Caches par tronçon de 48 m : poids des biomes (1 m) et altitude (0,5 m), calculés à la demande
const CHK = 48, BGc = CHK + 1, HRc = 2, HGc = CHK * HRc + 1, BS = NB + 1;
const bCaches = new Map(), hCaches = new Map(), B_LIMIT = 460, H_LIMIT = 520;   // l'anneau demandé à l'avance (IMP.R + 1 = 9) compte 361 tronçons : il doit tenir en entier
const cacheCenter = [0, 0];   // tronçon du joueur : quand un cache déborde, on oublie le tronçon le plus lointain
function cacheSet(map, k, v, limit) {
  map.set(k, v); if (map.size <= limit) return;
  let worst = null, wd = -1;
  for (const key of map.keys()) { const c = key.indexOf(','), d = Math.max(Math.abs(+key.slice(0, c) - cacheCenter[0]), Math.abs(+key.slice(c + 1) - cacheCenter[1])); if (d > wd) { wd = d; worst = key; } }
  map.delete(worst);
}
const ckey = (cx, cz) => cx + ',' + cz;
function biomeCache(cx, cz) {
  const k = ckey(cx, cz); let c = bCaches.get(k); if (c) return c;
  c = new Float32Array(BGc * BGc * BS); const tmp = new Float32Array(NB), x0 = cx * CHK, z0 = cz * CHK;
  for (let j = 0; j < BGc; j++) for (let i = 0; i < BGc; i++) { climateWeights(x0 + i, z0 + j, tmp); const o = (j * BGc + i) * BS; c.set(tmp, o); c[o + NB] = _mt; }
  cacheSet(bCaches, k, c, B_LIMIT);
  return c;
}
const _bw = new Float32Array(NB), _rw = new Float32Array(NB);
function biomeW(x, z, out = _bw) {
  const cx = Math.floor(x / CHK), cz = Math.floor(z / CHK), c = biomeCache(cx, cz);
  const fx = x - cx * CHK, fz = z - cz * CHK, i = Math.min(CHK - 1, fx | 0), j = Math.min(CHK - 1, fz | 0), u = fx - i, v = fz - j;
  const a = (j * BGc + i) * BS, b = a + BS, cc = a + BGc * BS, d = cc + BS;
  for (let k = 0; k < NB; k++) out[k] = (c[a + k] * (1 - u) + c[b + k] * u) * (1 - v) + (c[cc + k] * (1 - u) + c[d + k] * u) * v;
  return out;
}
function mountainK(x, z) {
  const cx = Math.floor(x / CHK), cz = Math.floor(z / CHK), c = biomeCache(cx, cz);
  const fx = x - cx * CHK, fz = z - cz * CHK, i = Math.min(CHK - 1, fx | 0), j = Math.min(CHK - 1, fz | 0), u = fx - i, v = fz - j;
  const a = (j * BGc + i) * BS + NB;
  return (c[a] * (1 - u) + c[a + BS] * u) * (1 - v) + (c[a + BGc * BS] * (1 - u) + c[a + BGc * BS + BS] * u) * v;
}
function biomeArgmax(x, z) { const w = biomeW(x, z); let m = 0; for (let k = 1; k < NB; k++) if (w[k] > w[m]) m = k; return m; }
function pickBiome(x, z) { const w = biomeW(x, z); let r = rnd(); for (let k = 0; k < NB; k++) { r -= w[k]; if (r <= 0) return k; } return NB - 1; }
const bMix = (x, z, key) => { const w = biomeW(x, z); let s = 0; for (let k = 0; k < NB; k++) s += w[k] * BIOMES[k][key]; return s; };
function* warmCaches(cx, cz) {   // pré-calcule biomes + altitude d'un tronçon par petits morceaux
  const k = ckey(cx, cz);
  if (typeof GW !== 'undefined' && GW.w) {   // le Worker s'en charge : on attend (sans bloquer l'image), au pire 4 s
    const t0 = performance.now(); while (!gwWantCaches(cx, cz) && GW.w && performance.now() - t0 < 4000) yield GW_WAIT;
    if (bCaches.has(k) && hCaches.has(k)) return;
  }
  biomeCache(cx, cz);
  if (hCaches.has(k)) return;
  const c = new Float32Array(HGc * HGc), x0 = cx * CHK, z0 = cz * CHK;
  for (let j = 0; j < HGc; j++) { for (let i = 0; i < HGc; i++) c[j * HGc + i] = heightRaw(x0 + i / HRc, z0 + j / HRc); if (j % 6 === 5) yield; }
  if (!hCaches.has(k)) cacheSet(hCaches, k, c, H_LIMIT);
}
function heightCache(cx, cz) {
  const k = ckey(cx, cz); let c = hCaches.get(k); if (c) return c;
  c = new Float32Array(HGc * HGc); const x0 = cx * CHK, z0 = cz * CHK;
  for (let j = 0; j < HGc; j++) for (let i = 0; i < HGc; i++) c[j * HGc + i] = heightRaw(x0 + i / HRc, z0 + j / HRc);
  cacheSet(hCaches, k, c, H_LIMIT);
  return c;
}
let hAssetsFn = null;   // la page « assets » remplace le relief par un sol plat
function height(x, z) {
  if (hAssetsFn) return hAssetsFn(x, z);
  const cx = Math.floor(x / CHK), cz = Math.floor(z / CHK), c = heightCache(cx, cz);
  const fx = (x - cx * CHK) * HRc, fz = (z - cz * CHK) * HRc, i = Math.min(HGc - 2, fx | 0), j = Math.min(HGc - 2, fz | 0), u = fx - i, v = fz - j, a = j * HGc + i;
  return (c[a] * (1 - u) + c[a + 1] * u) * (1 - v) + (c[a + HGc] * (1 - u) + c[a + HGc + 1] * u) * v;
}
// dunes : crêtes allongées perpendiculaires au vent, profil asymétrique (pente douce au vent, abrupte sous le vent)
function dunes(x, z) {
  const u = x * 0.87 + z * 0.49, v = -x * 0.49 + z * 0.87;
  const ph = u * 0.055 + noise(v * 0.018 + 3, u * 0.006) * 2.6 + noise(v * 0.05, 7) * 0.6;
  const f = ph / (Math.PI * 2) - Math.floor(ph / (Math.PI * 2));
  const prof = f < 0.72 ? smooth(0, 0.72, f) : smooth(1, 0.72, f);
  return prof * prof * (0.6 + 0.4 * noise(v * 0.03 + 9, 1.7));
}
// buttes de grès : plateaux à bords raides, en deux terrasses
function butte(x, z) {
  const n = fbm(x * 0.017 + 600, z * 0.017 - 200, 3);
  return smooth(0.3, 0.36, n) * 0.6 + smooth(0.42, 0.47, n) * 0.4;
}
function baseRelief(x, z) {
  const qx = x + fbm(x * 0.004 + 21, z * 0.004, 2) * 60, qz = z + fbm(x * 0.004, z * 0.004 - 33, 2) * 60;
  const hilly = smooth(-0.25, 0.35, fbm(x * 0.0017 + 90, z * 0.0017 - 40, 2));
  const roll = fbm(qx * 0.009, qz * 0.009, 4), vale = 1 - Math.abs(noise(qx * 0.0045 + 7, qz * 0.0045 + 3));
  return roll * (1.6 + hilly * 4.2) + (vale * vale - 0.5) * (1 + hilly * 2.5) + fbm(x * 0.04 + 13, z * 0.04, 2) * 0.45 + noise(x * 0.09 + 50, z * 0.09) * 0.25;
}
function heightRaw(x, z, raw = false, noRiv = false) {
  const w = raw ? (climateWeights(x, z, _rw), _rw) : biomeW(x, z);
  // relief de fond : régions de plaines ou de collines, ondulations déformées, vallons évasés, petites bosses
  let h = baseRelief(x, z);
  const mk = raw ? _mt : mountainK(x, z);
  if (mk > 0.01) h += smooth(0, 1, mk) * 5 + Math.pow(mk, 1.4) * mountainH(x, z) * 46;   // contreforts puis massif à arêtes
  const wd = w[BI.desert];
  if (wd > 0.02) {
    const k = smooth(0.05, 0.55, wd), dn = dunes(x, z), bt = butte(x, z);
    let dh = h * 0.35 + dn * 4.6 + bt * 7;
    const oasis = smooth(-0.32, -0.46, fbm(x * 0.022 + 800, z * 0.022 - 300, 2));     // cuvette avec une source
    dh = lerp(dh, WL - 0.8 + fbm(x * 0.1, z * 0.1, 2) * 0.3, oasis * (1 - smooth(0.05, 0.3, bt)));
    h = lerp(h, dh, k);
  }
  const wa = w[BI.alpage];
  if (wa > 0.02) h += smooth(0, 0.6, wa) * (8 + fbm(x * 0.018 + 61, z * 0.018 - 13, 3) * 4);   // prairie d'altitude : un haut plateau ondulé, près de la limite des arbres
  const wbd = w[BI.badlands];
  if (wbd > 0.02) {   // badlands : plateaux découpés de canyons sinueux, falaises en gradins ; le sentier suit le fond des gorges
    const cn = Math.abs(noise(x * 0.016 + 41, z * 0.016 - 77) + noise(x * 0.05, z * 0.05 + 3) * 0.12);
    let b = (5 + fbm(x * 0.01 + 13, z * 0.01 - 5, 3) * 4) * smooth(0.03, 0.22, cn) * smooth(2.5, 10, pathDist(x, z));
    const tb = b / 1.6; b = (Math.floor(tb) + smooth(0.4, 1, tb - Math.floor(tb))) * 1.6;   // gradins aux parois adoucies (pas de dents de scie)
    h = lerp(h, Math.max(h * 0.4, b + 0.3), smooth(0.05, 0.55, wbd));
  }
  const hills = w[BI.lande] * 1.9 + w[BI.pinede] * 1.1 + w[BI.maquis] * 1.5 + w[BI.taiga] * 0.8 + w[BI.steppe] * 0.5 + wa * 1.6;                       // collines dans les biomes froids
  if (hills > 0.02) h += hills * (fbm(x * 0.035 + 5, z * 0.035, 3) * 2.4 + 0.6);
  const t = coastT(x, z);
  if (t > -0.75) {
    const bch = beachiness(x, z);
    // terre basse qui monte doucement, plage presque plate au fond des criques, plateau sous-marin en pente douce
    let ch = WL + 0.2 - clamp(t, -0.45, 0.6) * 4.2;
    if (t < 0.02 && t > -0.12) ch = lerp(ch, WL + 0.25 + (t + 0.12) * -1.5, smooth(0, 0.6, bch) * 0.8);   // replat de la plage
    if (bch < 0 && t > -0.15 && t < 0.08) ch += smooth(0, -0.5, bch) * 0.35 * smooth(0.08, -0.02, t);      // pointes rocheuses un peu plus hautes
    ch += noise(x * 0.3, z * 0.3) * 0.06;
    h = lerp(h, ch, smooth(-0.75, -0.35, t));
  }
  const wmg = w[BI.mangrove];
  if (wmg > 0.02) {   // mangrove : vasière à fleur d'eau, chenaux sinueux
    const sdm = seaDist(x, z), chn = smooth(0.07, 0.0, Math.abs(noise(x * 0.028 + 4, z * 0.028 - 2) + noise(x * 0.09, z * 0.09) * 0.08));
    const mud = WL + 0.12 + fbm(x * 0.06 + 9, z * 0.06, 2) * 0.28 - chn * 1.0;
    h = lerp(h, mud, smooth(0.05, 0.6, wmg) * smooth(90, 25, sdm) * smooth(-75, -35, sdm));
  }
  const sdI = seaDist(x, z);
  if (sdI > 6) {   // au large : platiers et lagons peu profonds, îlots qui émergent
    const ik = isletK(x, z, sdI), rf = reefK(x, z, sdI, ik);
    // fosses et bassins profonds au large (jusqu'à ~8 m), à l'écart des îlots et des récifs
    const dk = smooth(-0.1, 0.36, fbm(x * 0.011 + 71, z * 0.011 - 33, 3) + noise(x * 0.04, z * 0.04) * 0.08) * smooth(14, 55, sdI) * (1 - smooth(0.05, 0.35, Math.max(ik, rf)));
    if (dk > 0) h = Math.min(h, lerp(h, WL - 2.4 - dk * dk * (3 - 2 * dk) * 5.6 + noise(x * 0.15, z * 0.15) * 0.25, smooth(0, 0.3, dk)));   // pentes douces vers le fond
    if (rf > 0) h = lerp(h, Math.max(h, WL - 1.0 + noise(x * 0.35, z * 0.35) * 0.3 + fbm(x * 0.1, z * 0.1, 2) * 0.2), rf);
    if (ik > 0) { const ih = WL - 2.3 + ik * 3.1 + smooth(0.6, 1, ik) * (1.0 + fbm(x * 0.07 + 3, z * 0.07, 2) * 1.6); if (ih > h) h = ih; }
  }
  const m = smooth(0.2, 0.62, w[BI.marais]);                                   // marais : cuvette basse + étangs
  if (m > 0) {
    const pond = smooth(-0.08, 0.22, fbm(x * 0.05 + 300, z * 0.05, 3));
    h = lerp(h, WL + 0.3 - pond * 1.3 + noise(x * 0.2, z * 0.2) * 0.15, m);
  }
  // rivière : lit creusé sous sa propre surface (qui descend de la montagne à la mer), berges en pente ;
  // la vallée s'élargit là où le terrain domine la rivière (gorge en montagne, vallée évasée en plaine)
  const rv = noRiv ? null : riverAt(x, z); let rk = 0;
  if (rv) {
    const infl = rv.w + 14 + clamp((h - rv.ws) * 0.9, 0, 44);
    rk = smooth(infl, rv.w, rv.d) * rv.fade;
    if (rk > 0) {
      const bank = 0.08 + 0.18 * clamp(0.5 + noise(x * 0.025 + rv.side * 50, z * 0.025) * 1.2);   // rive douce (grève) ou rive raide (berge)
      const dep = 0.45 + rv.w * 0.22;
      const ch = rv.d < rv.w ? rv.ws - 0.25 - dep * (1 - (rv.d / rv.w) ** 1.6) : rv.ws + 0.1 + (rv.d - rv.w) * bank + noise(x * 0.3, z * 0.3) * 0.08;
      h = lerp(h, Math.min(h, ch), rk);
    }
  }
  // lacs : grandes cuvettes d'eau douce dans les plaines (de quoi naviguer)
  const lk = lakeK(x, z, mk);
  if (lk > 0) h = lerp(h, Math.min(h, WL + 0.9 - lk * 3.4 + noise(x * 0.08, z * 0.08) * 0.45 + fbm(x * 0.03 + 5, z * 0.03, 2) * 0.9), smooth(0, 0.35, lk));
  const sd = seaDist(x, z);
  const pd = pathDist(x, z), flat = smooth(0, 5, pd), pk = (1 - smooth(0.2, 0.6, rk)) * (1 - smooth(0.1, 0.4, lk)) * smooth(4, -14, sd);   // ni digue ni chaussée : le sentier s'arrête à l'eau
  return h - 0.08 * (1 - smooth(0.3, 2.2, pd)) * pk;   // le chemin épouse le relief, à peine tassé
}
// ── Rivières : chacune naît près d'un sommet et descend jusqu'à la mer.
// Une source par grande cellule de montagne (RV.S m) ; le cours suit la pente générale du continent vers la mer
// (en évitant les crêtes), avec de l'inertie, puis des méandres. Sa surface descend le long du cours : elle ne
// remonte jamais, épouse le terrain de loin (cascades et rapides en montagne) et finit au niveau de la mer.
// Les cours qui n'atteignent pas la mer sont abandonnés. Index spatial par tronçon de 48 m.
const river = { on: false, o: [0, 0] };
const RV = { S: 1200, maxL: 4600, step: 20, M: 64, G: 32, cells: new Map(), idx: new Map(), done: new Set(), list: [], pot: new Map() };
function riverReset() { RV.cells.clear(); RV.idx.clear(); RV.done.clear(); RV.list.length = 0; RV.pot.clear(); }
const lakeK = (x, z, mk) => smooth(-0.34, -0.5, fbm(x * 0.0042 + gOff.l[0], z * 0.0042 + gOff.l[1], 2)) * smooth(0.06, 0.22, continent(x, z)) * (1 - smooth(0.15, 0.45, mk));
const riverPot0 = (x, z) => continent(x, z) + ridgeMaskRaw(x, z) * 0.22 + noise(x * 0.004 + river.o[0], z * 0.004 + river.o[1]) * 0.008;
function riverPot(x, z) {   // potentiel lu sur une grille de 32 m mise en cache (le tracé repasse souvent aux mêmes endroits)
  const G = RV.G, fx = x / G, fz = z / G, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  if (RV.pot.size > 250000) RV.pot.clear();
  const at = (a, b) => { const k = a * 73856093 ^ b * 19349663; let e = RV.pot.get(k); if (e === undefined || e[0] !== a || e[1] !== b) { e = [a, b, riverPot0(a * G, b * G)]; RV.pot.set(k, e); } return e[2]; };
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}
function riverTrace(sx, sz) {   // cours d'eau qui naît dans la cellule (sx, sz), ou null
  const r = mulberry32(hash3(sx, sz, 7331 + Math.round(river.o[0] * 13)));
  if (r() > 0.85) return null;
  let src = null;
  for (let t = 0; t < 14; t++) {
    const x = (sx + 0.1 + r() * 0.8) * RV.S, z = (sz + 0.1 + r() * 0.8) * RV.S;
    if (ridgeMaskRaw(x, z) < 0.5) continue;
    const h = heightRaw(x, z, true, true); if (!src || h > src.h) src = { x, z, h };
  }
  if (!src || src.h < 14) return null;
  // tracé grossier : descente du potentiel avec inertie (on n'essaie que des caps à ±60° du précédent)
  const ST = RV.step, P = [[src.x, src.z]];
  let x = src.x, z = src.z, hx = 0, hz = 0, sea = false;
  { const e = 20, gx = riverPot(x + e, z) - riverPot(x - e, z), gz = riverPot(x, z + e) - riverPot(x, z - e), g = Math.hypot(gx, gz) || 1; hx = -gx / g; hz = -gz / g; }
  for (let i = 0; i * ST < RV.maxL; i++) {
    let best = null;
    for (let k = -3; k <= 3; k++) {
      const a = k * 0.35, c = Math.cos(a), s = Math.sin(a), dx = hx * c - hz * s, dz = hx * s + hz * c;
      const v = riverPot(x + dx * ST * 2, z + dz * ST * 2) + Math.abs(k) * 0.0007;
      if (!best || v < best.v) best = { v, dx, dz };
    }
    hx = hx * 0.55 + best.dx * 0.45; hz = hz * 0.55 + best.dz * 0.45; const hl = Math.hypot(hx, hz); hx /= hl; hz /= hl;
    x += hx * ST; z += hz * ST; P.push([x, z]);
    if (continent(x, z) < -0.015) { sea = true; break; }
  }
  if (!sea || P.length < 20) return null;
  // lissage (Chaikin) puis méandres : décalage latéral qui ondule, plus ample vers l'aval
  let Q = P;
  for (let it = 0; it < 2; it++) { const N = [Q[0]]; for (let i = 0; i < Q.length - 1; i++) { const [ax, az] = Q[i], [bx, bz] = Q[i + 1]; N.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]); } N.push(Q[Q.length - 1]); Q = N; }
  const pts = []; let L = 0;
  for (let i = 0; i < Q.length; i++) {
    if (i) L += Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]);
    const a = Q[Math.max(0, i - 1)], b = Q[Math.min(Q.length - 1, i + 1)], tx = b[0] - a[0], tz = b[1] - a[1], tl = Math.hypot(tx, tz) || 1;
    const amp = (6 + 22 * smooth(0, 2500, L)) * smooth(0, 120, L), off = noise(L * 0.0065 + sx * 7.1, sz * 3.3) * amp + noise(L * 0.021 + sz, sx) * amp * 0.25;
    pts.push({ x: Q[i][0] - tz / tl * off, z: Q[i][1] + tx / tl * off });
  }
  // abscisses, largeur, surface de l'eau (jamais remontante, terrain - 0,6 m au plus, niveau de la mer au bout)
  L = 0; let ws = 1e9;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]; if (i) L += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z); p.s = L;
    if (i % 4 === 0 || i === pts.length - 1) p.ht = heightRaw(p.x, p.z, true, true);
  }
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]; let ht = p.ht; if (ht === undefined) { let a = i, b = i; while (pts[a].ht === undefined) a--; while (pts[b].ht === undefined) b++; ht = lerp(pts[a].ht, pts[b].ht, (i - a) / (b - a)); }
    ws = Math.max(WL, Math.min(ws - 0.004 * (i ? p.s - pts[i - 1].s : 0), ht - 0.6)); p.ws = ws;
    p.w = (0.9 + 3.1 * smooth(0, 3200, p.s)) * (0.85 + 0.3 * clamp(0.5 + noise(p.s * 0.01 + sx, sz)));
  }
  for (let k = 0; k < 3; k++) for (let i = 1; i < pts.length - 1; i++) pts[i].ws = Math.max(pts[i + 1].ws, Math.min(pts[i - 1].ws, (pts[i - 1].ws + pts[i].ws * 2 + pts[i + 1].ws) / 4));   // adoucit sans jamais remonter
  for (let i = 0; i < pts.length; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; pts[i].sl = (a.ws - b.ws) / Math.max(1, b.s - a.s); }
  return { id: sx + ',' + sz, pts, L };
}
function riverCellsNear(cx, cz) {   // s'assure que toutes les sources assez proches pour passer ici sont tracées et indexées
  const k = cx + ',' + cz; if (RV.done.has(k)) return;
  RV.done.add(k);
  const x = cx * CHK + CHK / 2, z = cz * CHK + CHK / 2, R = Math.ceil(RV.maxL / RV.S);
  const sx0 = Math.floor(x / RV.S), sz0 = Math.floor(z / RV.S);
  for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) riverCell(sx0 + i, sz0 + j);
}
function* riverWarm(cx, cz) {   // même chose, une cellule par étape (préparé à l'avance pendant la marche)
  const x = cx * CHK + CHK / 2, z = cz * CHK + CHK / 2, R = Math.ceil(RV.maxL / RV.S), sx0 = Math.floor(x / RV.S), sz0 = Math.floor(z / RV.S);
  for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) if (!RV.cells.has((sx0 + i) + ',' + (sz0 + j))) { riverCell(sx0 + i, sz0 + j); yield; }
}
function riverCell(sx, sz) {
  { const ck = sx + ',' + sz; if (RV.cells.has(ck)) return;
    const rv = riverTrace(sx, sz); RV.cells.set(ck, rv); if (!rv) return;
    RV.list.push(rv);
    const P = rv.pts, M = RV.M;
    for (let n = 1; n < P.length; n++) {
      const a = P[n - 1], b = P[n];
      for (let qx = Math.floor((Math.min(a.x, b.x) - M) / CHK); qx <= Math.floor((Math.max(a.x, b.x) + M) / CHK); qx++)
        for (let qz = Math.floor((Math.min(a.z, b.z) - M) / CHK); qz <= Math.floor((Math.max(a.z, b.z) + M) / CHK); qz++) {
          const key = qx + ',' + qz; let l = RV.idx.get(key); if (!l) RV.idx.set(key, l = []); l.push(rv, n);
        }
    }
  }
}
function riverAt(x, z) {
  if (!river.on) return null;
  const cx = Math.floor(x / CHK), cz = Math.floor(z / CHK); riverCellsNear(cx, cz);
  const l = RV.idx.get(cx + ',' + cz); if (!l) return null;
  let best = null, bd = 1e18;
  for (let q = 0; q < l.length; q += 2) {
    const P = l[q].pts, n = l[q + 1], a = P[n - 1], b = P[n], bx = b.x - a.x, bz = b.z - a.z, L2 = bx * bx + bz * bz || 1;
    const t = clamp(((x - a.x) * bx + (z - a.z) * bz) / L2), dx = x - a.x - bx * t, dz = z - a.z - bz * t, d2 = dx * dx + dz * dz;
    if (d2 < bd) { bd = d2; best = { a, b, t, bx, bz, cr: bx * (z - a.z) - bz * (x - a.x) }; }
  }
  if (!best || bd > RV.M * RV.M) return null;
  const { a, b, t } = best, bl = Math.sqrt(best.bx * best.bx + best.bz * best.bz) || 1, s = lerp(a.s, b.s, t);
  return { d: Math.max(0, Math.sqrt(bd) + noise(x * 0.16, z * 0.16) * 0.4), w: lerp(a.w, b.w, t), ws: lerp(a.ws, b.ws, t), sl: lerp(a.sl, b.sl, t),
    fade: smooth(0, 90, s), side: best.cr > 0 ? 1 : -1, fx: best.bx / bl, fz: best.bz / bl, s };
}
function riverFlow(x, z) { const r = riverAt(x, z); return r ? [r.fx, r.fz] : [1, 0]; }
// surface de l'eau sous (x, z) : rivière si on est dans son lit, sinon niveau de la mer
// dans le lit d'une rivière de montagne (au-dessus du niveau de la mer) : ni arbres, ni herbes, ni rochers
function riverBed(x, z, pad = 0.5) { const r = riverAt(x, z); return !!r && r.ws > WL + 0.03 && r.d < r.w + pad; }
function waterY(x, z) { const r = riverAt(x, z); return r && r.d < r.w + 0.6 && r.ws > WL ? r.ws : WL; }
const nearRiver = (x, z, pad = 3) => { const r = riverAt(x, z); return !!r && r.fade > 0.3 && r.d < r.w + pad; };
let chalets = [];
// côte : champ dont le zéro est le trait de côte (t > 0 : la mer) ; le bruit à moyenne échelle découpe des criques
// ── Mer : îlots au large, platiers récifaux et lagons
function isletK(x, z, sd = seaDist(x, z)) {
  if (sd < 22 || sd > 330) return 0;
  const n = fbm(x * 0.012 + gOff.c[0] * 1.3 + 77, z * 0.012 + gOff.c[1] * 1.3 - 41, 3) + noise(x * 0.06, z * 0.06 + 9) * 0.06;
  return smooth(0.2, 0.55, n) * smooth(22, 50, sd) * smooth(330, 220, sd);
}
function reefK(x, z, sd = seaDist(x, z), ik = isletK(x, z, sd)) {
  if (sd < 6) return 0;
  const n = fbm(x * 0.03 + gOff.l[0] * 0.7 + 13, z * 0.03 - 29 + gOff.l[1] * 0.7, 2);
  const flats = smooth(0.08, 0.32, n) * smooth(6, 20, sd) * smooth(200, 130, sd);
  const lagoon = smooth(0.08, 0.3, ik) * (1 - smooth(0.55, 0.7, ik));
  return clamp(Math.max(flats, lagoon * 0.9));
}
const coastT = (x, z) => seaDist(x, z) / 40 + fbm(x * 0.03 + 77, z * 0.03, 3) * 0.12 + noise(x * 0.09 + 3, z * 0.09 - 8) * 0.06;
const beachiness = (x, z) => noise(x * 0.045 + 140, z * 0.045 - 60) + 0.15;    // > 0 : crique sableuse, < 0 : pointe rocheuse    // > 0 : crique sableuse, < 0 : pointe rocheuse
const onBeach = (x, z, h) => h < WL + 1.0 && biomeW(x, z)[BI.littoral] > 0.12;
function chaletsAround(x, z) { const cx = Math.floor(x / CHK), cz = Math.floor(z / CHK), out = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const c of chaletSites(cx + i, cz + j)) out.push(c); return out; }
function nearChalet(x, z, r = 3.9) { if (ASSETS) return false; for (const c of chaletsAround(x, z)) if ((x - c.x) ** 2 + (z - c.z) ** 2 < r * r) return true; return false; }
// emprise d'un élément remarquable : un disque (ox, oz, cr), ou un ruban le long d'un ruisseau (path, pw)
function markDist(m, x, z) {
  if (!m.path) return Math.hypot(x - m.ox, z - m.oz);
  return polyDist(m.path, x, z);
}
function polyDist(P, x, z) {   // distance à une polyligne [[x, z, …], …]
  let d2 = 1e18;
  for (let i = 1; i < P.length; i++) {
    const ax = P[i - 1][0], az = P[i - 1][1], bx = P[i][0] - ax, bz = P[i][1] - az, L2 = bx * bx + bz * bz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / L2)), dx = x - ax - bx * t, dz = z - az - bz * t;
    if (dx * dx + dz * dz < d2) d2 = dx * dx + dz * dz;
  }
  return Math.sqrt(d2);
}
// village : place pavée (disque de rayon V.r autour de V.x, V.z) et ruelles (segments [ax, az, bx, bz])
function segDist(x, z, ax, az, bx, bz) { const ux = bx - ax, uz = bz - az, L2 = ux * ux + uz * uz || 1, t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / L2)); return Math.hypot(x - ax - ux * t, z - az - uz * t); }
function laneDist(V, x, z) { let d = 1e9; for (const l of V.lanes) d = Math.min(d, segDist(x, z, l[0], l[1], l[2], l[3])); return d; }
function markK(m, x, z) {   // 0 au cœur d'un élément remarquable, 1 au-delà
  let k = 1;
  if (m.rp) { const d = polyDist(m.rp, x, z); if (d < m.rpw + 4) k = Math.min(k, smooth(m.rpw, m.rpw + 4, d)); }   // ruisseau de résurgence d'une grotte
  if (m.holes) for (const h of m.holes) { const d = Math.hypot(x - h.x, z - h.z); if (d < 5) k = Math.min(k, smooth(1.3, 5, d)); }   // avens d'une grotte
  const dx = x - m.ox, dz = z - m.oz; if (dx * dx + dz * dz >= (m.cr + 4) ** 2) return k;
  return Math.min(k, m.path ? smooth(m.pw, m.pw + 4, markDist(m, x, z)) : smooth(m.cr, m.cr + 4, Math.hypot(dx, dz)));
}
function chaletClear(x, z) { let k = 1; for (const c of chaletsAround(x, z)) k = Math.min(k, smooth(5.5, 10, Math.hypot(x - c.x, z - c.z))); return k; }
function forestDensity(x, z, h = height(x, z)) {
  let d = (0.5 + fbm(x * 0.028 + 11, z * 0.028 - 7, 3) * 0.7) * bMix(x, z, 'trees');
  d *= smooth(6, 12, Math.hypot(x - clearing.x, z - clearing.y));
  if (!ASSETS) d *= chaletClear(x, z) * markClear(x, z);
  d *= smooth(1.6, 4.5, pathDist(x, z));
  { const r = riverAt(x, z); if (r && r.ws > WL + 0.03) d *= smooth(r.w + 0.6, r.w + 3, r.d); }   // berges des rivières de montagne dégagées
  d *= Math.max(smooth(WL + 0.1, WL + 0.6, h), biomeW(x, z)[BI.mangrove] * smooth(WL - 0.7, WL - 0.25, h)) * Math.max(smooth(TREELINE + 1.2, TREELINE - 1.2, h), 0.14 * smooth(SNOWLINE - 1, SNOWLINE - 4, h));   // quelques arbres épars au-dessus   // limite des arbres en altitude
  return clamp(d);
}
const birchness = (x, z) => fbm(x * 0.035 - 30, z * 0.035 + 21, 2);
const litter = (x, z) => { const w = biomeW(x, z); return fbm(x * 0.045 + 40, z * 0.045 + 13, 3) + w[BI.automne] * 0.38 + w[BI.pinede] * 0.12 + w[BI.taiga] * 0.1 - w[BI.steppe] * 0.5 - w[BI.maquis] * 0.25 - w[BI.prairie] * 0.3 - w[BI.marais] * 0.2 - w[BI.littoral] * 0.5 + w[BI.bambou] * 0.42 - w[BI.desert] * 0.8; };

// ════════════════════════════════════════════════════════════════════
//  Sol peint d'un tronçon (fonctions pures : servent aussi dans le Worker, voir tools/build.mjs)
//  Rend la couleur (RES², sans l'ombre des arbres, appliquée sur le fil principal) et le masque (MR²).
// ════════════════════════════════════════════════════════════════════
// palettes du sol par biome (A, B : herbe claire / foncée, M : mousse sous les arbres)
const GROUND_PAL = {
  foret:   { A: '#4a7d30', B: '#6c9a3c', M: '#2f5a35' },
  pinede:  { A: '#4a6434', B: '#64763e', M: '#5c4a32' },
  prairie: { A: '#6a9c3a', B: '#9ebe52', M: '#4a7a34' },
  marais:  { A: '#3c6836', B: '#567e3e', M: '#3a4430' },
  savane:  { A: '#b8a24e', B: '#d4ba62', M: '#a0763e' },
  tropic:  { A: '#3a6428', B: '#4c7a2e', M: '#2e3a1e' },
  desert:  { A: '#d8b47a', B: '#e6c890', M: '#c49a62' },
  bambou:  { A: '#6e8a3a', B: '#8e9c48', M: '#a08a48' },
  automne: { A: '#788a3a', B: '#a29a48', M: '#7a5430' },
  lande:   { A: '#74764a', B: '#8e8a58', M: '#6a5272' },
  taiga:   { A: '#6e8058', B: '#93a274', M: '#4e5e40' },
  maquis:  { A: '#8a8a50', B: '#a8a266', M: '#8c7c5a' },
  steppe:  { A: '#a89a68', B: '#c4b682', M: '#8a7e5c' },
  alpage:  { A: '#6e9a40', B: '#9cc058', M: '#4e7a36' },
  montagne: { A: '#5a7448', B: '#748a52', M: '#3a4e32' },
  littoral: { A: '#a89c62', B: '#c4b47a', M: '#8a7e52' },
  mangrove: { A: '#4e5a32', B: '#6a6a3e', M: '#3e3a26' },
  badlands: { A: '#c27a48', B: '#d89a62', M: '#a05a34' },
  clairiere: { A: '#6aa040', B: '#9ac458', M: '#4a7a34' },
};
const GRES = 256, GMR = 128;
function hash3(a, b, c) { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; }
function* paintGround(cx, cz) {
  const RES = GRES, MR = GMR, x0 = cx * CHK, z0 = cz * CHK, D = new Uint8ClampedArray(RES * RES * 4);
  const C = (h) => { const v = parseInt(h.slice(1), 16); return [v >> 16 & 255, v >> 8 & 255, v & 255]; };
  const STRATA = ['#c8643a', '#e2a46c', '#b84e30', '#f0d0a0', '#9a4a36'].map(C);
  const GP = GROUND_PAL;
  const PA = BIOMES.map(b => C(GP[b.id].A)), PB = BIOMES.map(b => C(GP[b.id].B)), PM = BIOMES.map(b => C(GP[b.id].M));
  const N = MR * MR, cA = new Uint8ClampedArray(N * 3), cB = new Uint8ClampedArray(N * 3), cM = new Uint8ClampedArray(N * 3);
  const wbadA = new Float32Array(N), wmgA = new Float32Array(N);
  const pPA = new Float32Array(N * 3), pPB = new Float32Array(N * 3), pVis = new Float32Array(N);
  const dens = new Float32Array(N), dry = new Float32Array(N), hgt = new Float32Array(N), lit = new Float32Array(N), rock = new Float32Array(N), n1a = new Float32Array(N), wpin = new Float32Array(N), wbam = new Float32Array(N), wdes = new Float32Array(N), wsea = new Float32Array(N), wmt = new Float32Array(N), slope = new Float32Array(N), cT = new Float32Array(N), bchA = new Float32Array(N), posi = new Float32Array(N);
  const w = new Float32Array(NB);
  // ruisseaux (sources, cascades) qui passent sur le tronçon : distance au lit, rapportée à la largeur de l'emprise
  const streams = marksAround(x0 + CHK / 2, z0 + CHK / 2).filter(m => (m.path && Math.hypot(m.ox - x0 - CHK / 2, m.oz - z0 - CHK / 2) < m.cr + CHK * 0.75) || (m.rp && polyDist(m.rp, x0 + CHK / 2, z0 + CHK / 2) < CHK));
  const stw = streams.length ? new Float32Array(N).fill(9) : null;
  for (let j = 0; j < MR; j++) for (let i = 0; i < MR; i++) {
    const x = x0 + (i + 0.5) / MR * CHK, z = z0 + (j + 0.5) / MR * CHK, q = j * MR + i;
    biomeW(x, z, w);
    let a0 = 0, a1 = 0, a2 = 0, b0 = 0, b1 = 0, b2 = 0, m0 = 0, m1 = 0, m2 = 0;
    for (let k = 0; k < NB; k++) { a0 += w[k] * PA[k][0]; a1 += w[k] * PA[k][1]; a2 += w[k] * PA[k][2]; b0 += w[k] * PB[k][0]; b1 += w[k] * PB[k][1]; b2 += w[k] * PB[k][2]; m0 += w[k] * PM[k][0]; m1 += w[k] * PM[k][1]; m2 += w[k] * PM[k][2]; }
    cA[q * 3] = a0; cA[q * 3 + 1] = a1; cA[q * 3 + 2] = a2; cB[q * 3] = b0; cB[q * 3 + 1] = b1; cB[q * 3 + 2] = b2; cM[q * 3] = m0; cM[q * 3 + 1] = m1; cM[q * 3 + 2] = m2;
    wbadA[q] = w[BI.badlands]; wmgA[q] = w[BI.mangrove];
    const wl = w[BI.lande]; wpin[q] = w[BI.pinede]; wbam[q] = w[BI.bambou]; wdes[q] = w[BI.desert] > 0.03 ? w[BI.desert] : 0;
    { let a0 = 0, a1 = 0, a2 = 0, b0 = 0, b1 = 0, b2 = 0; for (let k = 0; k < NB; k++) { const wk = w[k]; if (wk < 0.01) continue; const [pa_, pb_] = _ppa[BIOMES[k].id]; a0 += wk * pa_[0]; a1 += wk * pa_[1]; a2 += wk * pa_[2]; b0 += wk * pb_[0]; b1 += wk * pb_[1]; b2 += wk * pb_[2]; }
      pPA[q * 3] = a0; pPA[q * 3 + 1] = a1; pPA[q * 3 + 2] = a2; pPB[q * 3] = b0; pPB[q * 3 + 1] = b1; pPB[q * 3 + 2] = b2; pVis[q] = pathVis(x, z); }
    const h = height(x, z); hgt[q] = h;
    dens[q] = forestDensity(x, z, h); dry[q] = fbm(x * 0.04 + 70, z * 0.04 - 33, 3) + w[BI.prairie] * 0.2;
    lit[q] = litter(x, z); n1a[q] = fbm(x * 0.06, z * 0.06, 3);
    wmt[q] = w[BI.montagne]; if (wmt[q] > 0.05) slope[q] = Math.min(1, Math.hypot(height(x + 0.6, z) - h, height(x, z + 0.6) - h) / 0.6 * 0.5);
    const wsl = w[BI.littoral]; wsea[q] = wsl; cT[q] = wsl > 0.03 ? coastT(x, z) : -1; bchA[q] = beachiness(x, z); posi[q] = fbm(x * 0.07 + 300, z * 0.07 - 90, 3);
    const wr = wl + w[BI.maquis] * 0.7 + w[BI.steppe] * 0.45;
    rock[q] = (wr > 0.05 ? wr * smooth(0.0, 0.3, fbm(x * 0.08 + 500, z * 0.08, 3)) : 0) + (wsl > 0.05 ? smooth(0.0, -0.25, bchA[q]) * smooth(-0.3, -0.1, cT[q]) * smooth(0.0, -0.02, cT[q] - 0.02) * 0.9 : 0);
    if (stw) for (const m of streams) { if (m.rp) { stw[q] = Math.min(stw[q], polyDist(m.rp, x, z) / m.rpw); continue; } const dx = x - m.ox, dz = z - m.oz; if (dx * dx + dz * dz < (m.cr + 2) ** 2) stw[q] = Math.min(stw[q], markDist(m, x, z) / m.pw); }
    if (i === MR - 1 && j % 16 === 15) yield;
  }
  const MD = new Uint8ClampedArray(MR * MR * 4);
  const sr = mulberry32(hash3(cx, cz, 13));
  const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const gDry = C('#93a94c'), dA = C('#8a5a34'), dB = C('#6a4128'), pa = C('#a8835a'), pb = C('#7a573a'), pRut = C('#5c4330'), pEdge = C('#5f5a32'), gravel = C('#b9ab92');
  const sandD1 = C('#e4c790'), sandD2 = C('#d2a86a'), grA = C('#b86e46'), grB = C('#d49a66');
  const strawA = C('#c8b46a'), strawB = C('#9a8648');
  const scrA = C('#8e8c86'), scrB = C('#6c6b68'), snowA = C('#f4f6f8'), snowB = C('#dde4ee');
  const pebA = C('#b8b0a0'), pebB = C('#8c8578'), limA = C('#ddd6c4'), limB = C('#bdb5a2'), wrackC = C('#5a4632'), posA = C('#24413a'), posB = C('#2f5244');
  const sandA = C('#ecdcb0'), sandB = C('#dcc796'), sandW = C('#b59f72'), sandBed = C('#b8b48a'), needleG = C('#7a5c3a'), rockC = C('#8c8a7e'), wet = C('#33402c'), bed = C('#3c4a3a');
  const mudS = C('#2a3020'), mossA = C('#3a6424'), mossB = C('#5a882c'), mossD = C('#2c4a22');
  const leafs = [C('#c8752e'), C('#9c4d22'), C('#e0a040'), C('#5a3420'), C('#b8862f')];
  const chs = chaletsAround(x0 + CHK / 2, z0 + CHK / 2), vils = marksAround(x0 + CHK / 2, z0 + CHK / 2).filter(m => m.vil && Math.hypot(m.ox - x0 - CHK / 2, m.oz - z0 - CHK / 2) < m.cr + CHK);
  for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
    const x = x0 + (i + 0.5) / RES * CHK, z = z0 + (j + 0.5) / RES * CHK;
    const q = (j >> 1) * MR + (i >> 1), d = dens[q], h = hgt[q];
    const n1 = n1a[q], n2 = noise(x * 0.35, z * 0.35), fine = sr();
    const A = [cA[q * 3], cA[q * 3 + 1], cA[q * 3 + 2]], B = [cB[q * 3], cB[q * 3 + 1], cB[q * 3 + 2]], Mo = [cM[q * 3], cM[q * 3 + 1], cM[q * 3 + 2]];
    let col3 = mix3(A, B, clamp(0.5 + n1 * 0.8 + n2 * 0.25));
    col3 = mix3(col3, mix3(A, [0, 0, 0], 0.25), clamp(-n1 * 2 - 0.2) * 0.6);
    col3 = mix3(col3, gDry, smooth(0.1, 0.45, dry[q]) * (1 - d) * 0.75);
    col3 = mix3(col3, Mo, smooth(0.35, 0.9, d) * 0.6);
    if (wdes[q] > 0.03) {
      const k = smooth(0.05, 0.5, wdes[q]), bt = butte(x, z);
      const rip = 0.5 + 0.5 * Math.sin((x * 0.87 + z * 0.49) * 4.2 + n2 * 3);
      col3 = mix3(col3, mix3(sandD1, sandD2, clamp(0.4 + n1 * 0.6 + rip * 0.25)), k * (1 - bt));
      if (bt > 0.02) { const st = 0.5 + 0.5 * Math.sin(h * 3.4 + n2 * 0.8); col3 = mix3(col3, mix3(grA, grB, st), k * smooth(0, 0.3, bt)); }
    }
    if (wbadA[q] > 0.05) {   // badlands : strates colorées selon l'altitude (ocre, rouille, crème, lie-de-vin)
      const band = Math.floor(h * 1.3 + n1 * 0.5), S5 = STRATA[((band % 5) + 5) % 5];
      col3 = mix3(col3, mix3(S5, [255, 240, 220], clamp(0.1 + (fine - 0.5) * 0.3)), smooth(0.05, 0.5, wbadA[q]) * 0.82 * (1 - smooth(WL + 0.6, WL + 0.1, h)));
    }
    if (wmgA[q] > 0.05) col3 = mix3(col3, mix3(C('#4a4030'), C('#5e5a3a'), clamp(0.5 + n2)), smooth(0.1, 0.6, wmgA[q]) * smooth(WL + 0.6, WL + 0.15, h) * 0.8);   // vase luisante
    const wmq = wmt[q];
    if (wmq > 0.05) {
      const scree = smooth(TREELINE - 0.8, TREELINE + 1.6, h + n2 * 0.8) * smooth(0.05, 0.3, wmq);
      if (scree > 0) col3 = mix3(col3, mix3(scrA, scrB, clamp(0.5 + n2 + (fine - 0.5) * 0.6)), scree * clamp(0.35 + slope[q] * 1.6 + n1 * 0.4));
      const sn = smooth(SNOWLINE - 0.6, SNOWLINE + 0.8, h + n2 * 1.1 + n1 * 1.5) * (1 - smooth(0.45, 0.8, slope[q]) * 0.8);
      if (sn > 0) col3 = mix3(col3, mix3(snowA, snowB, clamp(0.5 + n2 * 0.6)), sn);
    }
    const Rk = smooth(0.25, 0.55, rock[q] + n2 * 0.1);
    if (Rk > 0) col3 = mix3(col3, rockC, Rk * (0.85 + (fine - 0.5) * 0.2));
    // bord des ruisseaux : terre détrempée sous l'eau, puis un liseré de mousse vive qui s'effiloche
    const su = stw ? stw[q] + n2 * 0.12 + (fine - 0.5) * 0.06 : 9, wetS = stw ? smooth(1.15, 0.5, su) : 0;
    if (wetS > 0) {
      col3 = mix3(col3, mix3(mossD, mix3(mossA, mossB, clamp(0.5 + n2 * 1.2 + (fine - 0.5) * 0.5)), smooth(0.25, 0.7, su)), wetS * 0.9);
      col3 = mix3(col3, mudS, smooth(0.42, 0.2, su) * 0.85);
    }
    const L = smooth(0.26, 0.36, lit[q] + n2 * 0.08) * (1 - wetS);
    if (L > 0) {
      const lt = clamp(0.5 + n2); let lc = fine < 0.35 ? leafs[(sr() * 5) | 0] : mix3(dA, dB, lt);
      if (wpin[q] > 0.05) lc = mix3(lc, mix3(needleG, dB, fine), smooth(0.1, 0.6, wpin[q]));
      if (wbam[q] > 0.05) lc = mix3(lc, mix3(strawA, strawB, fine), smooth(0.1, 0.6, wbam[q]));
      col3 = mix3(col3, lc, L);
    }
    const Wt = smooth(WL + 0.5, WL + 0.02, h + n2 * 0.06);
    const sea = smooth(0.12, 0.35, wsea[q]);
    if (sea > 0) {
      const t = cT[q], bc = bchA[q];
      const sandK = smooth(-0.16, -0.06, t + n2 * 0.02) * smooth(-0.05, 0.12, bc) * sea;
      col3 = mix3(col3, mix3(sandA, sandB, clamp(0.5 + n2 * 0.8 + (fine - 0.5) * 0.3)), sandK);
      const pebK = smooth(-0.2, -0.1, t) * smooth(0.12, -0.02, Math.abs(bc)) * sea;
      if (pebK > 0) col3 = mix3(col3, mix3(pebA, pebB, fine), pebK * 0.8);
      const rockK = smooth(-0.22, -0.05, t) * smooth(0.0, -0.2, bc) * sea;
      if (rockK > 0) col3 = mix3(col3, mix3(limA, limB, clamp(0.5 + n2)), rockK);
      const wrack = Math.exp(-(((h - WL - 0.22) / 0.06) ** 2)) * sandK * smooth(0.1, 0.4, noise(x * 0.4, z * 0.4) + 0.3);
      if (wrack > 0) col3 = mix3(col3, wrackC, wrack * 0.8);
    }
    if (Wt > 0) { col3 = mix3(col3, mix3(wet, sandW, sea), Wt * 0.7); col3 = mix3(col3, mix3(bed, sandBed, sea), smooth(WL, WL - 0.4, h)); }
    if (sea > 0 && h < WL - 0.4) {
      const pk = smooth(0.05, 0.2, posi[q] + n2 * 0.05) * smooth(WL - 0.4, WL - 1.0, h) * sea;
      col3 = mix3(col3, mix3(posA, posB, fine), pk);
    }
    const ti = trailInfo(x, z), sx = ti.d * 1.9 / ti.hw, pd = sx + n2 * (ti.s === 2 ? 0.35 : 0.7);
    const vis = pVis[q], vk = 0.55 + 0.45 * vis;   // par endroits le sentier s'efface et se rétrécit
    const P0 = (1 - smooth(0.9 * vk, 2.3 * vk, pd + (1 - vis) * (fine - 0.5) * 0.8)) * smooth(WL + 0.1, WL + 0.5, h) * (0.25 + 0.75 * vis);
    if (P0 > 0) {
      const pt = clamp(0.5 + n2 * 0.9 + (fine - 0.5) * 0.4);
      const ppa = [pPA[q * 3], pPA[q * 3 + 1], pPA[q * 3 + 2]], ppb = [pPB[q * 3], pPB[q * 3 + 1], pPB[q * 3 + 2]];
      let pc = mix3(mix3(ppa, ppb, pt), col3, 0.2 + 0.55 * (1 - vis));   // couleur du sol du biome, un peu fondue dans celle alentour
      const rut = Math.exp(-(((Math.abs(sx) - 0.62) / 0.2) ** 2)) * (0.6 + 0.4 * noise(z * 0.5, 3));
      pc = mix3(pc, mix3(ppb, [0, 0, 0], 0.25), rut * 0.5 * vis * (ti.s ? 0.3 : 1));
      if (ti.s === 1) pc = mix3(pc, gravel, 0.6 * clamp(0.6 + fine * 0.5));   // gravier clair
      else if (ti.s === 2) pc = mix3(pc, col3, 0.3 + 0.3 * clamp(0.5 + n2));   // sente : herbe qui reprend
      pc = mix3(pc, B, Math.exp(-((sx / 0.22) ** 2)) * clamp(0.3 + noise(z * 0.3, 9) * 0.8) * (0.7 + 0.3 * (1 - vis)));   // bande d'herbe au milieu, plus large quand le sentier s'efface
      col3 = mix3(col3, pc, P0);
      col3 = mix3(col3, mix3(col3, [20, 18, 10], 0.35), Math.exp(-(((pd - 1.9 * vk) / 0.35) ** 2)) * 0.3 * vis * smooth(WL + 0.1, WL + 0.5, h));   // bord : l'herbe alentour, un peu plus sombre
    }
    for (const c of chs) {
      const dx = x - c.x, dz = z - c.z; if (dx * dx + dz * dz > 400) continue;
      let sd;
      if (c.vil) sd = segDist(x, z, c.vil[0], c.vil[1], c.vil[2], c.vil[3]);   // maison de village : ruelle de la porte à la place
      else { const door = c.x - c.side * 3.2, pz = c.z, tx = clamp((x - door) / (pathX(pz) - door)); sd = Math.hypot(x - lerp(door, pathX(pz), tx), z - pz); }
      const yard = smooth(5.5, 3.2, Math.hypot(dx, dz) + n2 * 0.6), trail = smooth(0.9, 0.5, sd + n2 * 0.25);
      const k = Math.max(yard * 0.75, trail);
      if (k > 0) col3 = mix3(col3, mix3(pa, pb, clamp(0.5 + n2)), k);
    }
    for (const v of vils) {   // village : place pavée, ruelles de terre battue
      const V = v.vil, dc = Math.hypot(x - V.x, z - V.z); if (dc > v.cr + 4) continue;
      const lane = smooth(1.05, 0.6, laneDist(V, x, z) + n2 * 0.22), sq = smooth(V.r + 0.4, V.r - 0.6, dc + n2 * 0.5);
      if (lane > 0) col3 = mix3(col3, mix3(pa, pb, clamp(0.5 + n2)), lane * 0.9);
      if (sq > 0) {
        const row = Math.floor(z * 3), cx = x * 3 + (row & 1) * 0.5, f = Math.min(Math.abs(cx - Math.round(cx)), Math.abs(z * 3 - row - 0.5) > 0.42 ? 0 : 1);   // pavés en quinconce
        col3 = mix3(col3, mix3(mix3(gravel, pb, 0.3 + hash3(Math.round(cx), row, 5) / 4294967296 * 0.35), [110, 98, 80], smooth(0.1, 0.03, f) * 0.6), sq);
      }
    }
    const gr = 1 + (fine - 0.5) * 0.12;
    if (fine > 0.9985 && P0 < 0.3 && Wt < 0.3) col3 = [235, 240, 215];
    const a = 1;   // l'ombre au pied des arbres est appliquée ensuite (applyGroundAO)
    const k = (j * RES + i) * 4;
    D[k] = col3[0] * gr * a; D[k + 1] = col3[1] * gr * a; D[k + 2] = col3[2] * gr * (a * 0.9 + 0.1); D[k + 3] = 255;
    if (!(i & 1) && !(j & 1)) { const m = q * 4; MD[m] = Math.max(P0, Rk) * 255; MD[m + 1] = L * 255; MD[m + 2] = smooth(0.35, 0.9, d) * 255; MD[m + 3] = 255; }
    if (i === RES - 1 && j % 20 === 19) yield;
  }
  return { D, MD };
}
// ════════════════════════════════════════════════════════════════════
//  Worker du monde : caches d'altitude et de biomes par tronçon, peinture du sol.
//  Assemblé par tools/build.mjs avec src/01, 02 et 02b (mêmes fonctions que la page : résultats identiques).
//  Messages : init (graine et décalages tirés par initWorld), caches {cx, cz}, paint {cx, cz, chalets, marks}.
// ════════════════════════════════════════════════════════════════════
const ASSETS = false;
// ce que la page connaît et que le Worker reçoit tout fait : chalets et éléments remarquables autour du tronçon peint
let W_CH = new Map(), W_MK = [];
function chaletSites(cx, cz) { return W_CH.get(cx + ',' + cz) || []; }
function marksAround() { return W_MK; }
function markClear(x, z) { let k = 1; for (const m of W_MK) k = Math.min(k, markK(m, x, z)); return k; }
let gen = 0;
const queue = [];
let busy = false;
function run() {
  if (busy) return; busy = true;
  setTimeout(() => {
    busy = false;
    // la peinture d'abord (le joueur l'attend), puis les caches demandés en premier
    let i = queue.findIndex(m => m.type === 'paint'); if (i < 0) i = 0;
    const m = queue.splice(i, 1)[0]; if (!m) return;
    if (m.gen === gen) {
      cacheCenter[0] = m.cx; cacheCenter[1] = m.cz;
      if (m.type === 'caches') {
        const b = biomeCache(m.cx, m.cz), h = heightCache(m.cx, m.cz);
        postMessage({ type: 'caches', gen, cx: m.cx, cz: m.cz, b, h });
      } else if (m.type === 'paint') {
        W_CH = new Map(m.chalets); W_MK = m.marks;
        const g = paintGround(m.cx, m.cz); let r; do r = g.next(); while (!r.done);
        postMessage({ type: 'paint', gen, cx: m.cx, cz: m.cz, D: r.value.D, MD: r.value.MD }, [r.value.D.buffer, r.value.MD.buffer]);
      }
    }
    if (queue.length) run();
  }, 0);
}
onmessage = e => {
  const m = e.data;
  if (m.type === 'init') {
    gen = m.gen; queue.length = 0;
    seedNoise(m.seed); pathPh = m.pathPh; climOff = m.climOff; gOff.c = m.gOff.c; gOff.r = m.gOff.r; gOff.l = m.gOff.l;
    river.on = m.river.on; river.o = m.river.o; riverReset(); clearing.set(m.clearing[0], m.clearing[1]);
    pathNodes.clear(); pathOff.clear(); bCaches.clear(); hCaches.clear();
    return;
  }
  if (m.gen !== gen) return;
  queue.push(m); run();
};
postMessage({ type: 'ready' });
