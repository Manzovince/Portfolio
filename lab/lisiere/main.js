import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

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
const TRAIL_HW = [1.2, 1.25, 0.7];
const TRAILS_ON = false;   // chemins secondaires désactivés : seul le grand sentier reste
const trailOn = (i, x, z) => TRAILS_ON && fbm(x * 0.0022 + i * 53, z * 0.0022 - i * 31, 2) > (i === 1 ? 0 : 0.12);   // les chemins ne parcourent que certaines régions
function trailInfo(x, z) {
  let d0 = Math.abs(x - pathX(z)), best = { d: d0, hw: 1.2, s: 0 };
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
const pathVis = (x, z) => clamp(0.52 + fbm(x * 0.017 + 211, z * 0.017 - 97, 2) * 1.35, 0.1, 1);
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
const continent = (x, z) => fbm(x * 0.0011 + gOff.c[0], z * 0.0011 + gOff.c[1], 3) * 1.5 + 0.16;   // < 0 : la mer
const seaDist = (x, z) => -continent(x, z) * 300;                                                    // ≈ mètres, > 0 en mer
function ridgeMaskRaw(x, z) {     // ≈ 1 sur l'arête d'une chaîne, 0 dans les plaines
  const n = fbm(x * 0.0017 + gOff.r[0], z * 0.0017 + gOff.r[1], 2), ridge = 1 - Math.abs(n) * 3.1;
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
function climateWeights(x, z, out) {
  const c = continent(x, z), rm = ridgeMaskRaw(x, z), sd = -c * 300;
  // grandes nappes de température et d'humidité ; plus frais en montagne, plus doux près des côtes
  const t = clamp(0.5 + fbm(x * 0.0026 + climOff[0], z * 0.0026 + climOff[1], 2) * 1.7 - rm * 0.3 + smooth(0.25, 0, c) * 0.1);
  const h = clamp(0.5 + fbm(x * 0.0026 + climOff[2], z * 0.0026 + climOff[3], 2) * 2.0 + smooth(0.2, 0, c) * 0.08);
  let s = 0;
  for (let i = 0; i < NB; i++) {
    const b = BIOMES[i]; if (b.special) { out[i] = 0; continue; }
    const d2 = (t - b.t) ** 2 + (h - b.h) ** 2, w = Math.exp(-d2 / 0.012); out[i] = w; s += w;
  }
  for (let i = 0; i < NB; i++) out[i] = s > 0 ? out[i] / s : 0;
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
const bCaches = new Map(), hCaches = new Map(), B_LIMIT = 260, H_LIMIT = 320;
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
const RV = { S: 900, maxL: 2600, step: 20, M: 64, G: 32, cells: new Map(), idx: new Map(), done: new Set(), list: [], pot: new Map() };
function riverReset() { RV.cells.clear(); RV.idx.clear(); RV.done.clear(); RV.list.length = 0; RV.pot.clear(); }
const lakeK = (x, z, mk) => smooth(-0.34, -0.5, fbm(x * 0.0042 + gOff.l[0], z * 0.0042 + gOff.l[1], 2)) * smooth(0.06, 0.22, continent(x, z)) * (1 - smooth(0.15, 0.45, mk));
const riverPot0 = (x, z) => continent(x, z) + ridgeMaskRaw(x, z) * 0.22 + noise(x * 0.004 + river.o[0], z * 0.004 + river.o[1]) * 0.012;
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
      const v = riverPot(x + dx * ST * 2, z + dz * ST * 2) + Math.abs(k) * 0.0012;
      if (!best || v < best.v) best = { v, dx, dz };
    }
    hx = hx * 0.55 + best.dx * 0.45; hz = hz * 0.55 + best.dz * 0.45; const hl = Math.hypot(hx, hz); hx /= hl; hz /= hl;
    x += hx * ST; z += hz * ST; P.push([x, z]);
    if (continent(x, z) < -0.03) { sea = true; break; }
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
//  Rendu
// ════════════════════════════════════════════════════════════════════
const ASSETS = document.body.dataset.mode === 'assets';
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // mis à jour à la main (voir renderView)
let frameNo = 0, forceShadow = false; const _lastSun = new THREE.Vector3(), _lastTgt = new THREE.Vector3();

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x9fb7a6, 0);
const camera = new THREE.PerspectiveCamera(28, innerWidth / innerHeight, 1, 260);
let pov = false, povK = 0, povPitch = -0.06, povPitchT = -0.06, povFov = 64;

const hemi = new THREE.HemisphereLight(0x9ec8ff, 0x4a5a2a, 1.2);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d0, 3.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const SH = 30;
Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 1, far: 160 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
sun.shadow.radius = 2;
scene.add(sun, sun.target);

// uniforms partagés (vent, ombres de nuages)
const U = { uTime: { value: 0 }, uCloud: { value: 0.3 }, uWind: { value: 1 },
  uBump: { value: 0.9 }, uNear: { value: new THREE.Vector4(0, 0, -1, 0) },
  tWDepth: { value: null }, uWO: { value: new THREE.Vector3(-170, -170, 340) }, uSky: { value: new THREE.Color() }, uPW: { value: new THREE.Vector4(0, 0, 0, 0) },
  // type d'eau (voir buildWaterDepth) : r = rivière, g/b = sens du courant, a = eau de marais
  // reflets (voir 15b-reflets.js) : rendu miroir du monde au-dessus de l'eau
  tRefl: { value: null }, uReflM: { value: new THREE.Matrix4() }, uReflOn: { value: 0 },
  tWKind: { value: Object.assign(new THREE.DataTexture(new Uint8Array([0, 128, 128, 0]), 1, 1), { needsUpdate: true }) },
  uPlayerS: { value: new THREE.Vector3(-999, -999, 0) }, uRevealR: { value: 30 }, uReveal: { value: 0.55 },
  // météo et saisons (voir 14b) : poids des saisons (printemps, été, automne, hiver), pluie, sol mouillé, neige au sol
  uSeasW: { value: new THREE.Vector4(0, 1, 0, 0) }, uRain: { value: 0 }, uWet: { value: 0 }, uSnow: { value: 0 }, uSnowB: { value: 0 } };

const NOISE_GLSL = /* glsl */`
float h21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }   // hachage sans sinus : stable loin de l'origine (le sinus d'un grand nombre donne des stries)
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float cloudMask(vec2 p){
  if (uCloud <= 0.) return 1.;
  vec2 q = p*0.03 + vec2(uTime*0.022, uTime*0.011);
  float n = vn(q)*0.55 + vn(q*2.07+3.1)*0.3 + vn(q*4.3+7.)*0.15;
  return 1. - uCloud * smoothstep(0.45, 0.66, n);
}
const vec3 LUMW = vec3(0.2126, 0.7152, 0.0722);
vec3 tintL(vec3 tone, float L){ return tone * (L / dot(tone, LUMW)); }
// saisonnalité locale (canal alpha de la fenêtre d'eau) : 0 tropiques / déserts, 1 climats froids et tempérés
float seasK(){ return texture2D(tWDepth, (vWP.xz - uWO.xy) / uWO.z).a; }
// ronds de pluie sur l'eau et dans les flaques
float rainRings(vec2 p){
  if (uRain <= 0.) return 0.; float r = 0.; p = mod(p, 512.);
  for (int k = 0; k < 2; k++) {
    vec2 q = p * 2.2 + float(k) * 17.3, c = floor(q), f = fract(q);
    float ph = fract(uTime * 1.3 + h21(c + float(k) * 3.1)); vec2 o = vec2(h21(c + 1.7), h21(c + 5.3)) * 0.6 + 0.2;
    r += smoothstep(0.07, 0., abs(length(f - o) - ph * 0.45)) * (1. - ph) * step(h21(c + 9.1), uRain);
  }
  return r;
}`;
// teintes de saison : feuillage caduc (fleurs au printemps, roux à l'automne, chute en hiver), herbes, sol
const seasonGLSL = (kind) => kind === 'leaf' || kind === 'bush' ? /* glsl */`
  { float k = clamp(seasK() * 1.5, 0., 1.) * ${kind === 'bush' ? '0.45' : '1.'};
    vec3 c = diffuseColor.rgb; float L = dot(c, LUMW);
    float hs = h21(floor(vIP * 1.3) + 0.37), hs2 = h21(floor(vIP * 1.3) + 4.1), mott = vn(vWP.xz * 2.3 + vWP.y * 1.7);
    vec3 sp = c * vec3(0.92, 1.18, 0.72) + vec3(0.004, 0.012, 0.);
    ${kind === 'leaf' ? 'sp = mix(sp, vec3(0.95, 0.6, 0.68) * (0.3 + L * 2.4), step(hs2, 0.15) * smoothstep(0.35, 0.55, mott) * 0.9);   // arbres en fleurs' : ''}
    vec3 a1 = hs < 0.35 ? vec3(0.82, 0.52, 0.03) : hs < 0.72 ? vec3(0.85, 0.25, 0.02) : hs < 0.9 ? vec3(0.62, 0.06, 0.03) : vec3(0.45, 0.5, 0.05);
    vec3 au = tintL(mix(a1, vec3(0.78, 0.6, 0.05), mott * 0.35), L) * 1.25;
    vec3 wi = mix(c, tintL(vec3(0.42, 0.25, 0.1), L) * 0.9, 0.85);
    diffuseColor.rgb = mix(c, c * uSeasW.y + sp * uSeasW.x + au * uSeasW.z + wi * uSeasW.w, k);
    ${kind === 'leaf' ? `float drop = (uSeasW.w * 0.97 + uSeasW.z * 0.15) * k * (0.88 + 0.14 * hs);   // chute des feuilles
    if (h21(floor(vWP.xz * 4.) + floor(vWP.y * 4.) * 7.31) < drop) discard;` : ''}
  }` : kind === 'grass' || kind === 'flora' ? /* glsl */`
  { float k = clamp(seasK() * 1.5, 0., 1.);
    vec3 c = diffuseColor.rgb; float L = dot(c, LUMW);
    ${kind === 'flora' ? `if (h21(vIP * 1.7 + 0.3) < (uSeasW.w * 0.92 + uSeasW.z * 0.55) * k) discard;   // fleurs fanées
    if (uSeasW.x > 0.) diffuseColor.rgb = c * (1. + uSeasW.x * k * 0.12);` : `
    vec3 sp = c * vec3(0.9, 1.15, 0.75);
    vec3 au = mix(c, tintL(vec3(0.6, 0.42, 0.1), L) * 1.05, 0.65), wi = mix(c, tintL(vec3(0.45, 0.38, 0.24), L) * 0.85, 0.8);
    diffuseColor.rgb = mix(c, c * uSeasW.y + sp * uSeasW.x + au * uSeasW.z + wi * uSeasW.w, k);`}
  }` : kind === 'ground' ? /* glsl */`
  { float k = clamp(seasK() * 1.5, 0., 1.);
    vec3 c = diffuseColor.rgb; float L = dot(c, LUMW), gr = smoothstep(0.0, 0.04, c.g - max(c.r, c.b) * 0.95);
    vec3 sp = c * vec3(0.93, 1.1, 0.8), au = mix(c, tintL(vec3(0.5, 0.36, 0.1), L), 0.55), wi = mix(c, tintL(vec3(0.38, 0.32, 0.21), L) * 0.9, 0.7);
    diffuseColor.rgb = mix(c, c * uSeasW.y + sp * uSeasW.x + au * uSeasW.z + wi * uSeasW.w, k * gr);
  }` : '';
// neige qui se dépose sur les faces tournées vers le ciel (climats froids), sol assombri par la pluie, flaques
const weatherGLSL = (kind) => /* glsl */`
  { vec3 wn = normalize((vec4(normal, 0.) * viewMatrix).xyz);
    ${kind === 'ground' ? `{ // flaques dans les creux et les ornières : reflet du ciel, ronds de pluie
      float pd = smoothstep(0.56, 0.62, vn(vWP.xz * 0.45 + 3.7) * 0.7 + vn(vWP.xz * 1.7) * 0.3 + gM.r * 0.32 - (1. - uWet) * 0.12) * smoothstep(0.9, 0.98, wn.y) * smoothstep(0.2, 0.6, uWet) * (1. - uSnow * smoothstep(0.42, 0.8, seasK() + uSnowB));
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.3 + uSky * 0.2 + rainRings(vWP.xz) * 0.12, pd); }` : ''}
    float cov = uSnow * smoothstep(0.42, 0.8, seasK() + uSnowB);
    float nz = vn(vWP.xz * 1.3) * 0.6 + vn(vWP.xz * 5.1 + vWP.y) * 0.4;
    float up = smoothstep(${kind === 'leaf' ? '-0.2, 0.55' : '0.25, 0.8'}, wn.y);
    float s = smoothstep(-0.08, 0.08, cov * 1.15 * up - (1. - nz)) * ${kind === 'leaf' ? '0.6' : '0.92'};
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.64, 0.72) * (0.86 + 0.28 * nz), s);
    diffuseColor.rgb *= 1. - uWet * (1. - s) * ${kind === 'ground' ? '0.32' : kind === 'leaf' ? '0.1' : '0.22'};
  }`;
const windGLSL = (amp, flutter) => /* glsl */`
  vec3 ip = vec3(0.);
  #ifdef USE_INSTANCING
    ip = instanceMatrix[3].xyz;
  #endif
  float hh = max(transformed.y, 0.);
  float ph = ip.x*0.21 + ip.z*0.17;
  float gust = 0.55 + 0.45 * sin(dot(ip.xz, vec2(0.09, 0.05)) - uTime * 1.4);
  float sw = (sin(uTime*1.1 + ph)*0.6 + sin(uTime*2.3 + ph*1.7 + transformed.x*0.8)*0.4) * gust + gust * 0.5;
  transformed.x += sw * hh * ${amp.toFixed(4)} * uWind;
  transformed.z += cos(uTime*0.9 + ph*1.3) * 0.5 * hh * ${amp.toFixed(4)} * uWind;
  ${flutter === 'weep' ? `float dg = clamp(5.2 - transformed.y, 0., 5.);
  transformed.x += sin(uTime*1.25 + ph + transformed.y*0.6) * (0.6 + gust * 0.6) * dg * 0.05 * uWind;
  transformed.z += cos(uTime*1.05 + ph*1.4 + transformed.y*0.45) * dg * 0.035 * uWind;` : flutter ? 'transformed += normal * sin(uTime*3.7 + dot(transformed, vec3(3.1,2.3,1.7))) * 0.035 * uWind;' : ''}
`;
const PATCH_OPTS = new WeakMap();   // options de patch de chaque matériau (pour en dériver des variantes)
function patch(mat, opts = {}) {
  const { wind = 0, flutter = false, fakeNormal = false, reveal = false, ground = null, water = false, stone = false, proc = '', farHole = false, season = '', weather = !water } = opts;
  PATCH_OPTS.set(mat, opts);
  const wk = ground ? 'ground' : season === 'leaf' || season === 'bush' ? 'leaf' : '';
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tWDepth = U.tWDepth; sh.uniforms.uWO = U.uWO; sh.uniforms.uSky = U.uSky;
    sh.uniforms.uSeasW = U.uSeasW; sh.uniforms.uRain = U.uRain; sh.uniforms.uWet = U.uWet; sh.uniforms.uSnow = U.uSnow; sh.uniforms.uSnowB = U.uSnowB;
    sh.uniforms.uTime = U.uTime; sh.uniforms.uCloud = U.uCloud; sh.uniforms.uWind = U.uWind;
    if (ground) { sh.uniforms.tMask = { value: ground.mask }; sh.uniforms.tDetail = { value: ground.detail }; sh.uniforms.uBump = U.uBump; sh.uniforms.uMO = { value: ground.mo }; }
    if (water) { sh.uniforms.uPW = U.uPW; sh.uniforms.tWKind = U.tWKind; sh.uniforms.tRefl = U.tRefl; sh.uniforms.uReflM = U.uReflM; sh.uniforms.uReflOn = U.uReflOn; }
    if (farHole) sh.uniforms.uNear = U.uNear;
    sh.uniforms.uPlayerS = U.uPlayerS; sh.uniforms.uRevealR = U.uRevealR; sh.uniforms.uReveal = U.uReveal;
    sh.vertexShader = 'uniform float uTime;\nuniform float uWind;\nvarying vec3 vWP;\nvarying float vViewD;\nvarying vec2 vIP;\n' + (water ? '#ifdef RIBBON\nattribute vec4 aRiv; varying vec4 vRiv; attribute vec2 aRivS; varying vec2 vRS;\n#endif\n' : '') + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (wind ? windGLSL(wind, flutter) : '') + (water ? '\n#ifdef RIBBON\nvRiv = aRiv; vRS = aRivS;\n#endif\n' : ''))
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wpp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wpp = instanceMatrix * wpp;
        #endif
        vWP = (modelMatrix * wpp).xyz;
        vViewD = -mvPosition.z;
        { vec4 io = vec4(0., 0., 0., 1.);
          #ifdef USE_INSTANCING
            io = instanceMatrix * io;
          #endif
          vIP = (modelMatrix * io).xz; }`);
    let fs = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float cm = cloudMask(vWP.xz);
        reflectedLight.directDiffuse *= cm;`);
    if (reveal) fs = fs.replace('void main() {', `void main() {
      // personnage caché : trame de transparence dans un disque autour de lui, seulement devant lui
      if (uReveal > 0.) {
        float dpx = length(gl_FragCoord.xy - uPlayerS.xy);
        if (dpx < uRevealR && vViewD < uPlayerS.z - 1.2) {
          float k = 1. - smoothstep(uRevealR * 0.45, uRevealR, dpx);
          // bruit à gradient entrelacé (pas de trame régulière → pas de moiré une fois flouté / agrandi)
          float b = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
          if (b < smoothstep(0., 0.85, k * uReveal)) discard;
        }
      }`);
    if (ground) fs = fs
      .replace('reflectedLight.directDiffuse *= cm;', `reflectedLight.directDiffuse *= cm;
        if (vWP.y < ${WL.toFixed(2)}) { // caustiques : réseau lumineux mouvant sur le fond des étangs
          vec2 q = vWP.xz * 1.6; float ca = 0.;
          for (int i = 0; i < 3; i++) { q += vec2(sin(q.y * 1.3 + uTime * 0.7), cos(q.x * 1.1 - uTime * 0.6)); ca += 1. / (1. + 8. * abs(sin(q.x) * sin(q.y))); }
          ca = pow(ca / 3., 2.5);
          float k = smoothstep(${WL.toFixed(2)}, ${(WL - 0.25).toFixed(2)}, vWP.y) * smoothstep(${(WL - 1.8).toFixed(2)}, ${(WL - 0.6).toFixed(2)}, vWP.y);
          reflectedLight.directDiffuse *= 0.75 + ca * 2.2 * k;
        }`)
      .replace('void main() {', `uniform sampler2D tMask, tDetail; uniform float uBump; uniform vec3 uMO;
        vec4 gM;
        float gH(vec2 w){
          vec3 a = texture2D(tDetail, w * 0.28).rgb, b = texture2D(tDetail, w * 0.113 + vec2(0.37, 0.61)).rgb;
          float grass = a.r * 0.65 + b.r * 0.35, grav = a.g * 0.7 + b.g * 0.3, lit = a.b * 0.7 + b.b * 0.3;
          return mix(mix(grass, lit, gM.g), grav, gM.r);
        }
        vec3 gPerturb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float fd){
          vec3 sx = normalize(dFdx(surf_pos)), sy = normalize(dFdy(surf_pos));
          vec3 R1 = cross(sy, surf_norm), R2 = cross(surf_norm, sx);
          float det = dot(sx, R1) * fd;
          return normalize(abs(det) * surf_norm - sign(det) * (dHdxy.x * R1 + dHdxy.y * R2));
        }
        void main() {
          gM = texture2D(tMask, (vWP.xz - uMO.xy) / uMO.z);`)
      .replace('#include <map_fragment>', `#include <map_fragment>
          float gh = gH(vWP.xz);
          float lumG = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          diffuseColor.rgb *= mix(0.66 + gh * 0.68, 0.94 + gh * 0.1, smoothstep(0.55, 0.8, lumG));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.1, 1.07, 0.82), smoothstep(0.55, 0.9, gh) * (1. - gM.r) * (1. - gM.g));
          diffuseColor.rgb *= mix(vec3(1.), vec3(0.8, 0.92, 1.02), gM.b);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { vec2 dx = dFdx(vWP.xz), dy = dFdy(vWP.xz);
            float h0 = gH(vWP.xz);
            vec2 dh = vec2(gH(vWP.xz + dx) - h0, gH(vWP.xz + dy) - h0) * uBump * (1. + gM.r * 0.8);
            normal = gPerturb(-vViewPosition, normal, dh, faceDirection); }`);
    if (water) fs = fs
      .replace('void main() {', `uniform vec4 uPW; uniform sampler2D tWKind, tRefl; uniform mat4 uReflM; uniform float uReflOn;
        float wDepth, kSea, kRiv, kMar, kSpd = 1.; vec2 kFlow; vec3 reflC = vec3(0.); float reflK = 0., foamG = 0.;
        vec2 wq0;   // position (ramenée près de 0) du fragment
        #ifdef RIBBON
        varying vec4 vRiv;   // ruban de rivière : sens du courant (xy), pente de la surface (z), profondeur (w)
        varying vec2 vRS;    // abscisse le long du cours, écart à l'axe (m)
        #endif
        // coordonnées « le long / en travers » du courant autour du fragment (q : point voisin)
        vec2 flowUV(vec2 q) {
          vec2 pp = vec2(-kFlow.y, kFlow.x);
          #ifdef RIBBON
          vec2 dq = q - wq0; return vec2(vRS.x + dot(dq, kFlow), vRS.y + dot(dq, pp));
          #else
          return vec2(dot(q, kFlow), dot(q, pp));
          #endif
        }
        // hauteur des vagues selon le type d'eau : houle de la mer, risées du lac, courant de la rivière
        // + ronds concentriques autour du personnage quand il patauge
        float WH(vec2 q) {
          float still = sin(q.x*1.4 + uTime*1.2)*0.35 + sin(q.y*1.9 - uTime*0.9 + q.x*0.4)*0.3 + vn(q*1.1 + uTime*0.25)*0.9 + vn(q*3.3 - uTime*0.4)*0.35;
          float swell = sin(dot(q, vec2(0.23, 0.11)) + uTime*0.9)*1.1 + sin(dot(q, vec2(-0.08, 0.31)) + uTime*0.7)*0.7;
          float cat = vn(q*0.06 + uTime*0.03);   // risées : plaques de vent qui glissent sur le lac
          float h = mix(still * (0.25 + 0.75 * smoothstep(0.45, 0.75, cat)), still + swell, kSea);
          if (kRiv > 0.01) {   // courant : stries étirées dans le sens de l'écoulement, emportées vers l'aval
            vec2 fu = flowUV(q), rq = vec2(fu.x * 0.3 - uTime * 0.95 * kSpd, fu.y * 0.95);   // motif assez large pour la résolution
            h = mix(h, vn(rq) * 1.1 + vn(rq * 2. + 7.) * 0.45, kRiv);
          }
          float d = length(q - mod(uPW.xy, 512.));
          h += uPW.z * sin(d * 6. - uTime * 6.) * exp(-d * 0.9) * smoothstep(0., 0.6, d) * 2.5;
          return h;
        }
        void main() {
          wDepth = texture2D(tWDepth, (vWP.xz - uWO.xy) / uWO.z).r * 9. - 0.5; wq0 = mod(vWP.xz, 512.);
          { vec4 wk = texture2D(tWKind, (vWP.xz - uWO.xy) / uWO.z); kSea = texture2D(tWDepth, (vWP.xz - uWO.xy) / uWO.z).g;
            kRiv = wk.r * (1. - kSea); kMar = wk.a * (1. - kSea) * (1. - kRiv); kFlow = wk.gb * 2. - 1.; float fl = length(kFlow); kFlow = fl > 0.05 ? kFlow / fl : vec2(1., 0.); }
          #ifdef RIBBON
          kSea = 0.; kRiv = 1.; kMar = 0.; kFlow = normalize(vRiv.xy + vec2(1e-4, 0.)); wDepth = vRiv.w; kSpd = 1. + clamp(vRiv.z * 28., 0., 3.5);
          #endif`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { // couleur et transparence selon la profondeur, écume le long des rives
          float dd = smoothstep(0., 1.3, wDepth);
          float seaK = kSea;
          // eau douce : lac bleu-vert profond, rivière plus claire et trouble, marais tourbeux
          vec3 fresh = mix(vec3(0.1, 0.24, 0.21), vec3(0.02, 0.07, 0.11), dd);
          fresh = mix(fresh, mix(vec3(0.2, 0.31, 0.22), vec3(0.07, 0.17, 0.15), smoothstep(0., 1.6, wDepth)), kRiv);
          fresh = mix(fresh, mix(vec3(0.19, 0.18, 0.08), vec3(0.06, 0.07, 0.03), dd), kMar * 0.8);
          diffuseColor.rgb = mix(fresh, mix(mix(vec3(0.05, 0.56, 0.58), vec3(0.02, 0.17, 0.36), smoothstep(0.3, 2.4, wDepth)), vec3(0.008, 0.06, 0.2), smoothstep(2.8, 6.5, wDepth)), seaK);   // bleu nuit au-dessus des fosses
          diffuseColor.a = mix(0.22 + seaK * 0.2, 0.9 - seaK * 0.05, smoothstep(0., 0.9 + seaK * 1.6, wDepth));
          float reefC = texture2D(tWDepth, (vWP.xz - uWO.xy) / uWO.z).b;   // eau claire et turquoise au-dessus des récifs
          #ifdef RIBBON
          reefC = 0.;
          #endif
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.5, 0.52), reefC * 0.35);
          diffuseColor.a *= 1. - reefC * 0.5;
          vec2 wq = mod(vWP.xz, 512.);
          float fn = vn(wq * 2.2 + vec2(uTime * 0.25, -uTime * 0.2)) * 0.5 + vn(wq * 5.3 - uTime * 0.3) * 0.5;
          float foam = smoothstep(0.12, 0.0, wDepth + (fn - 0.5) * 0.14) * smoothstep(-0.05, 0.02, wDepth);
          foam *= smoothstep(0.5, 0.62, fn + (0.12 - wDepth) * 1.2);
          // mer : rouleaux d'écume qui arrivent vers le rivage et s'y brisent
          float br = sin(wDepth * 7. + uTime * 1.4 + fn * 2.6);
          foam = max(foam, smoothstep(0.8, 0.97, br) * smoothstep(0.9, 0.2, wDepth) * smoothstep(-0.02, 0.06, wDepth) * smoothstep(0.35, 0.6, fn) * kSea);
          // rivière : flocons d'écume emportés par le courant, plus nombreux près des berges
          if (kRiv > 0.01) {
            vec2 fu = flowUV(wq), rq = vec2(fu.x * 0.38 - uTime * 1.2 * kSpd, fu.y * 1.2);
            float fl = vn(rq * 1.2) * 0.65 + vn(rq * 2.3 + 11.) * 0.35;
            foam = max(foam, smoothstep(0.74 - smoothstep(1.2, 0.2, wDepth) * 0.1 - (kSpd - 1.) * 0.12, 0.88 - (kSpd - 1.) * 0.06, fl) * kRiv * mix(0.6, 0.95, clamp(kSpd - 1., 0., 1.)));   // rapides : eau blanche
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 0.9), foam * 0.85);
          diffuseColor.rgb = mix(diffuseColor.rgb, uSky * 0.8 + 0.1, rainRings(vWP.xz) * 0.3);   // gouttes de pluie
          diffuseColor.a = max(diffuseColor.a, foam * 0.9); foamG = foam;
          if (wDepth < -0.02) discard;
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { // petites vagues : normale dérivée d'un champ de hauteur animé
        vec2 p = mod(vWP.xz, 512.); float e = 0.12;   // coordonnées ramenées près de 0 : loin de l'origine, le bruit perd en précision (stries parasites)
        float h0 = WH(p), hx = WH(p + vec2(e, 0.)), hz = WH(p + vec2(0., e));
        float ns = mix(mix(0.045, 0.09, kSea), 0.1, kRiv);   // lac presque lisse, mer agitée
        vec3 wn = normalize(vec3(-(hx - h0) / e * ns, 1., -(hz - h0) / e * ns));
        normal = normalize((viewMatrix * vec4(wn, 0.)).xyz);
        // reflet du ciel (Fresnel) : un lac calme fait miroir
        float fres = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 3.);
        float still = (1. - kSea) * (1. - kRiv) * (1. - kMar * 0.6);
        diffuseColor.rgb = mix(diffuseColor.rgb, uSky * mix(0.45, 0.6, still), clamp(0.06 + still * 0.08 + fres * mix(0.5, 0.75, still), 0., mix(0.6, 0.78, still)) * smoothstep(0., 0.5, wDepth) * (1. - uReflOn * 0.75));
        // reflet réel (arbres, rives, ciel du couchant) : miroir net sur un lac calme, brouillé par les vagues ailleurs
        reflK = 0.;
        #ifndef RIBBON
        if (uReflOn > 0.) {
          vec4 rc = uReflM * vec4(vWP.x, vWP.y, vWP.z, 1.);
          vec2 ruv = rc.xy / rc.w + wn.xz * mix(0.1, 0.025, still);
          reflC = texture2D(tRefl, clamp(ruv, 0.002, 0.998)).rgb;
          reflK = uReflOn * clamp(mix(0.16 + fres * 0.45, 0.42 + fres * 0.5, still) * (1. - kRiv * 0.4), 0., 0.85) * smoothstep(0., 0.35, wDepth);
          if (uReflOn > 1.5) reflK = 1.;   // débogage : miroir parfait
        }
        #endif
      }`)
      .replace('#include <opaque_fragment>', `outgoingLight = mix(outgoingLight, reflC, reflK * (1. - foamG * 0.8));
      #include <opaque_fragment>`);
    if (proc) fs = fs
      .replace('void main() {', `vec2 h22(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
        vec3 cellN(vec2 p){ vec2 i = floor(p), f = fract(p); float d1 = 8., d2 = 8.; vec2 id = vec2(0.);
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), r = g + h22(i + g) - f; float d = dot(r, r);
            if (d < d1) { d2 = d1; d1 = d; id = i + g; } else if (d < d2) d2 = d; }
          return vec3(sqrt(d2) - sqrt(d1), h21(id), 0.); }
        void main() {`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 wp = vWP; float al = wp.x + wp.z;
          { vec3 fn = cross(dFdx(vWP), dFdy(vWP)); vec2 nh = fn.xz; float ln = length(nh);   // coordonnée horizontale le long de la face (sinon étirée quand la face suit x + z = cte)
            if (ln > 0.25 * length(fn)) al = dot(wp.xz, vec2(-nh.y, nh.x) / ln); }
          ${proc === 'logs' ? `// rondins empilés : bandes arrondies, fentes sombres, fil du bois
            float r = fract(wp.y / 0.23), row = floor(wp.y / 0.23);
            float shade = 0.6 + 0.4 * sin(r * 3.1416);
            float grain = vn(vec2(al * 2.5 + row * 7.1, wp.y * 38.)) * 0.6 + vn(vec2(al * 9., wp.y * 90.)) * 0.4;
            diffuseColor.rgb *= shade * (0.82 + 0.3 * grain) * (0.9 + 0.2 * h21(vec2(row, floor(al * 0.4))));
            diffuseColor.rgb *= mix(0.35, 1., smoothstep(0.0, 0.07, r) * smoothstep(1.0, 0.93, r));` : ''}
          ${proc === 'shingles' ? `// bardeaux de bois en quinconce
            float row = floor(wp.y / 0.17), r = fract(wp.y / 0.17);
            float u = al / 0.28 + row * 0.5, cid = floor(u), cu = fract(u);
            float tone = 0.75 + 0.35 * h21(vec2(cid, row));
            diffuseColor.rgb *= tone * (0.7 + 0.3 * r) * mix(0.45, 1., smoothstep(0., 0.08, cu) * smoothstep(1., 0.92, cu)) * mix(0.5, 1., smoothstep(0., 0.12, r));` : ''}
          ${proc === 'stone' ? `// moellons : cellules de Voronoï, joints de mortier
            vec3 c = cellN(vec2(al, wp.y * 1.7) * 2.6);
            diffuseColor.rgb *= (0.75 + 0.4 * c.y) * (0.88 + 0.2 * vn(vec2(al, wp.y) * 14.));
            diffuseColor.rgb = mix(vec3(0.42, 0.4, 0.36), diffuseColor.rgb, smoothstep(0.04, 0.12, c.x));` : ''}
          ${proc === 'marble' ? `// marbre patiné : nuances douces, veines fines, lichen par plaques, pied plus sale
            float n1 = vn(vec2(al, wp.y) * 1.3) * 0.6 + vn(vec2(al, wp.y) * 4.1) * 0.3 + vn(vec2(al, wp.y) * 11.) * 0.1;
            float vein = 1. - smoothstep(0., 0.05, abs(sin((al * 0.7 + wp.y * 1.4 + n1 * 4.5) * 2.4)));
            float vein2 = 1. - smoothstep(0., 0.03, abs(sin((al * 1.9 - wp.y * 0.8 + n1 * 6.) * 3.1)));
            diffuseColor.rgb *= 0.88 + 0.16 * n1;
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.74, 0.72, 0.7), vein * 0.6 + vein2 * 0.3);
            float lich = smoothstep(0.66, 0.76, vn(vec2(al, wp.y) * 2.2 + 17.)) * (0.5 + 0.5 * vn(vec2(al, wp.y) * 9.));
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 0.84, 0.58), lich * 0.6);
            diffuseColor.rgb *= 0.92 + 0.08 * vn(vec2(al * 0.4, wp.y * 6.));` : ''}
          ${proc === 'plank' ? `// planches verticales
            float u = al / 0.16, cid = floor(u), cu = fract(u);
            diffuseColor.rgb *= (0.8 + 0.3 * h21(vec2(cid, 3.))) * (0.85 + 0.25 * vn(vec2(cid * 3., wp.y * 30.))) * mix(0.45, 1., smoothstep(0., 0.07, cu));` : ''}
        }`);
    if (farHole) fs = fs.replace('void main() {', `uniform vec4 uNear;
      void main() {
        if (abs(vWP.x - uNear.x) < uNear.z && abs(vWP.z - uNear.y) < uNear.z) discard;   // là où le sol détaillé est chargé`);
    if (stone) fs = fs
      .replace('void main() {', `float sG(vec3 w){ return vn(w.xz * 9. + w.y * 4.3) * 0.55 + vn(w.zy * 17. - w.x * 3.1) * 0.3 + vn(w.xy * 31.) * 0.15; }
        void main() {`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= 0.84 + sG(vWP) * 0.32;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 dx = dFdx(vWP), dy = dFdy(vWP); float h0 = sG(vWP);
          vec2 dh = vec2(sG(vWP + dx) - h0, sG(vWP + dy) - h0) * 0.9;
          vec3 sx = normalize(dFdx(-vViewPosition)), sy = normalize(dFdy(-vViewPosition));
          vec3 R1 = cross(sy, normal), R2 = cross(normal, sx); float det = dot(sx, R1) * faceDirection;
          normal = normalize(abs(det) * normal - sign(det) * (dh.x * R1 + dh.y * R2)); }`);
    if (fakeNormal) fs = fs.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    const sk = ground ? 'ground' : season;
    if (sk) fs = fs.replace('#include <color_fragment>', '#include <color_fragment>\n' + seasonGLSL(sk));
    if (weather) fs = fs.replace('#include <emissivemap_fragment>', weatherGLSL(wk) + '\n#include <emissivemap_fragment>');
    sh.fragmentShader = 'uniform float uTime;\nuniform float uCloud;\nuniform vec3 uPlayerS;\nuniform float uRevealR, uReveal;\nvarying vec3 vWP;\nvarying float vViewD;\nvarying vec2 vIP;\nuniform sampler2D tWDepth; uniform vec3 uWO, uSky; uniform vec4 uSeasW; uniform float uRain, uWet, uSnow, uSnowB;\nconst float RB[16] = float[](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);\n' + NOISE_GLSL + '\n' + fs;
  };
  mat.customProgramCacheKey = () => `p${wind}${flutter}${fakeNormal}${reveal}${!!ground}${water}${stone}${proc}${farHole}${season}${weather}`;
  return mat;
}
function depthMat(map, alphaTest, wind, flutter, drop = false) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uWind = U.uWind;
    sh.vertexShader = 'uniform float uTime;\nuniform float uWind;\nvarying vec3 vWP;\nvarying vec2 vIP;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + windGLSL(wind, flutter))
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 wpp = vec4(transformed, 1.), io = vec4(0., 0., 0., 1.);
          #ifdef USE_INSTANCING
            wpp = instanceMatrix * wpp; io = instanceMatrix * io;
          #endif
          vWP = (modelMatrix * wpp).xyz; vIP = (modelMatrix * io).xz; }`);
    if (drop) {   // feuilles tombées en hiver : l'ombre s'éclaircit comme le houppier
      sh.uniforms.tWDepth = U.tWDepth; sh.uniforms.uWO = U.uWO; sh.uniforms.uSeasW = U.uSeasW;
      sh.fragmentShader = `uniform sampler2D tWDepth; uniform vec3 uWO; uniform vec4 uSeasW; varying vec3 vWP; varying vec2 vIP;
        float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }\n` + sh.fragmentShader.replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
        { float k = clamp(texture2D(tWDepth, (vWP.xz - uWO.xy) / uWO.z).a * 1.5, 0., 1.), hs = h21(floor(vIP * 1.3) + 0.37);
          if (h21(floor(vWP.xz * 4.) + floor(vWP.y * 4.) * 7.31) < (uSeasW.w * 0.97 + uSeasW.z * 0.15) * k * (0.88 + 0.14 * hs)) discard; }`);
    }
  };
  m.customProgramCacheKey = () => `d${wind}${flutter}${drop}`;
  return m;
}

// ════════════════════════════════════════════════════════════════════
//  Textures procédurales
// ════════════════════════════════════════════════════════════════════
function canvasTex(w, h, draw, { srgb = true, mip = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = mip; if (!mip) t.minFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  return t;
}
function leafShape(g, x, y, len, wid, ang) {
  g.save(); g.translate(x, y); g.rotate(ang);
  g.beginPath(); g.moveTo(0, 0);
  g.quadraticCurveTo(wid, len * 0.45, 0, len);
  g.quadraticCurveTo(-wid, len * 0.45, 0, 0);
  g.fill(); g.restore();
}
const leafTex = canvasTex(128, 128, (g, w) => {
  const r = mulberry32(99);
  for (let i = 0; i < 46; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 38;
    const v = 150 + r() * 105 | 0;
    g.fillStyle = `rgb(${v},${v},${v})`;
    leafShape(g, w / 2 + Math.cos(a) * d * 0.6, w / 2 + Math.sin(a) * d * 0.6, 16 + r() * 16, 6 + r() * 4, a - Math.PI / 2 + (r() - 0.5));
  }
});
const grassTex = canvasTex(128, 128, (g, w, h) => {
  const r = mulberry32(5);
  for (let i = 0; i < 52; i++) {
    const x = 6 + r() * 116, lean = (r() - 0.5) * 34 * (0.4 + r()), top = 4 + r() * r() * 70, wd = 1.1 + r() * 1.6;
    const grd = g.createLinearGradient(0, h, 0, top);
    const v0 = 196 + r() * 30 | 0, v1 = 238 + r() * 17 | 0;
    grd.addColorStop(0, `rgb(${v0},${v0},${v0})`); grd.addColorStop(1, `rgb(${v1},${v1},${v1 - 10})`);
    g.fillStyle = grd;
    g.beginPath(); g.moveTo(x - wd, h); g.quadraticCurveTo(x + lean * 0.2, (h + top) * 0.55, x + lean, top);
    g.quadraticCurveTo(x + lean * 0.2 + wd * 0.5, (h + top) * 0.55, x + wd, h); g.fill();
  }
});
const fernTex = canvasTex(32, 128, (g, w, h) => {
  g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, 4); g.stroke();
  for (let y = 10; y < h - 6; y += 7) {
    const s = 0.35 + 0.65 * Math.sin(Math.PI * (h - y) / h);
    leafShape(g, w / 2, y, 14 * s, 3, -1.25); leafShape(g, w / 2, y, 14 * s, 3, 1.25);
  }
});
const needleTex = canvasTex(128, 128, (g, w) => {
  const r = mulberry32(51);
  g.lineCap = 'round';
  for (let k = 0; k < 7; k++) {   // rameaux d'aiguilles en éventail
    const a = k / 7 * Math.PI * 2 + r() * 0.5, L = 34 + r() * 22, x0 = w / 2, y0 = w / 2;
    const v = 150 + r() * 100 | 0; g.strokeStyle = `rgb(${v},${v},${v})`;
    g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + Math.cos(a) * L, y0 + Math.sin(a) * L); g.stroke();
    g.lineWidth = 1.6;
    for (let t = 6; t < L; t += 3) {
      const px = x0 + Math.cos(a) * t, py = y0 + Math.sin(a) * t, n = 9 * (1 - t / L * 0.5);
      for (const sd of [-1, 1]) { const b = a + sd * 0.9; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(b) * n, py + Math.sin(b) * n); g.stroke(); }
    }
  }
});
const willowTex = canvasTex(32, 256, (g, w, h) => {
  const r = mulberry32(61);
  g.strokeStyle = 'rgb(150,150,140)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(16, 0);
  for (let y = 0; y <= h; y += 16) g.lineTo(16 + Math.sin(y * 0.05) * 2, y); g.stroke();
  for (let y = 4; y < h - 4; y += 3.2) {
    for (const sd of [-1, 1]) {
      if (r() < 0.05) continue;
      const v = 165 + r() * 90 | 0, L = 10 + r() * 8;
      g.fillStyle = `rgb(${v},${v},${v - 8})`;
      leafShape(g, 16 + Math.sin(y * 0.05) * 2, y, L, 3.2, sd * (0.3 + r() * 0.45));   // pointe vers le bas, légèrement écartée
    }
  }
});
const palmTex = canvasTex(64, 256, (g, w, h) => {   // palme : nervure centrale, folioles qui retombent
  const r = mulberry32(91);
  g.strokeStyle = 'rgb(170,165,140)'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(32, 0); g.lineTo(32, h); g.stroke();
  for (let y = 6; y < h - 4; y += 4.5) {
    const L = 30 * (0.35 + 0.65 * Math.sin(Math.PI * (1 - y / h) * 0.9 + 0.2));
    for (const sd of [-1, 1]) { const v = 150 + r() * 90 | 0; g.fillStyle = `rgb(${v},${v},${v - 10})`; leafShape(g, 32, y, L, 2.2, sd * (1.2 + r() * 0.25)); }
  }
});
const bambooTex = canvasTex(128, 128, (g, w) => {   // éventails de feuilles lancéolées, longues et étroites
  const r = mulberry32(83);
  for (let k = 0; k < 5; k++) {
    const cx = 30 + r() * 68, cy = 30 + r() * 50, n = 4 + (r() * 3 | 0), a0 = Math.PI * 0.35 + r() * 0.3;
    for (let i = 0; i < n; i++) {
      const v = 150 + r() * 100 | 0; g.fillStyle = `rgb(${v},${v},${v - 6})`;
      leafShape(g, cx, cy, 34 + r() * 18, 4.2, a0 + (i - n / 2) * 0.32 + (r() - 0.5) * 0.2);
    }
  }
});
const birchTex = canvasTex(64, 256, (g, w, h) => {
  const r = mulberry32(17);
  g.fillStyle = '#ebe7dc'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 60; i++) {
    g.fillStyle = r() < 0.75 ? '#2c2925' : '#8d867a';
    g.fillRect(r() * w, r() * h, 4 + r() * 14, 1.5 + r() * 3);
  }
});
birchTex.wrapS = birchTex.wrapT = THREE.RepeatWrapping;

// ════════════════════════════════════════════════════════════════════
//  Géométries
// ════════════════════════════════════════════════════════════════════
const col = (hex) => new THREE.Color(hex);
class GB { // constructeur de quads
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; }
  quad(ctr, r, u, nrm, c, nrm2) {
    const b = this.p.length / 3, pts = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]];
    pts.forEach(([a, bb, s, t], k) => {
      this.p.push(ctr.x + r.x * a + u.x * bb, ctr.y + r.y * a + u.y * bb, ctr.z + r.z * a + u.z * bb);
      const nn = (nrm2 && k >= 2) ? nrm2 : nrm;
      this.n.push(nn.x, nn.y, nn.z); this.uv.push(s, t);
      const cc = Array.isArray(c) ? c[k] : c; this.c.push(cc.r, cc.g, cc.b);
    });
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i); return g;
  }
}
function colorize(g, c) {
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
function cylBetween(a, b, r0, r1, c, seg = 6) {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, true);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  g.applyQuaternion(q); g.translate(a.x, a.y, a.z);
  return colorize(g, c);
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function randUnit() { const z = R(-1, 1), a = R(0, Math.PI * 2), s = Math.sqrt(1 - z * z); return V(s * Math.cos(a), z, s * Math.sin(a)); }

function canopy(gb, clumps, pal, cardSize, density) {
  const cc = V(0, 0, 0); clumps.forEach(k => cc.add(k.c)); cc.divideScalar(clumps.length);
  let minY = Infinity, maxY = -Infinity;
  clumps.forEach(k => { minY = Math.min(minY, k.c.y - k.r); maxY = Math.max(maxY, k.c.y + k.r); });
  const [dk, md, lt] = pal.map(col);
  for (const k of clumps) {
    const n = Math.round(density * k.r * k.r);
    for (let i = 0; i < n; i++) {
      const d = randUnit(); if (d.y < -0.2 && rnd() < 0.6) d.y = -d.y; // plus de cartes au-dessus
      const depth = 0.5 + 0.5 * Math.sqrt(rnd());
      const p = k.c.clone().addScaledVector(d, k.r * depth);
      const nrm = d.clone().multiplyScalar(0.55).add(p.clone().sub(cc).normalize().multiplyScalar(0.45)).add(V(0, 0.25, 0)).normalize();
      const cn = d.clone().add(randUnit().multiplyScalar(0.6)).normalize();
      let rt = V(0, 1, 0).cross(cn); if (rt.lengthSq() < 1e-3) rt = V(1, 0, 0); rt.normalize();
      rt.applyAxisAngle(cn, R(0, Math.PI * 2));
      const up = cn.clone().cross(rt).normalize();
      const s = cardSize * R(0.75, 1.2);
      let t = 0.12 + 0.5 * (nrm.y * 0.5 + 0.5) + 0.3 * (p.y - minY) / (maxY - minY) + R(-0.12, 0.12) - (1 - depth) * 0.5;
      t = clamp(t);
      const c = t < 0.5 ? dk.clone().lerp(md, t * 2) : md.clone().lerp(lt, (t - 0.5) * 2);
      gb.quad(p, rt.multiplyScalar(s), up.multiplyScalar(s), nrm, c);
    }
  }
}

const PAL = {
  acacia: ['#3a5226', '#6a8240', '#a8b462'],
  baobab: ['#3a5a26', '#6a8a3a', '#a8b85a'],
  tropic: ['#0f3018', '#2a6228', '#6aa83a'],
  poplar: ['#2e5a26', '#6a9a3e', '#c8d68a'],
  sage: ['#5a6450', '#8c9478', '#c2c6a8'],
  bamboo: ['#2e4e1e', '#5f8e2e', '#b8d064'],
  gold: ['#5a4214', '#c2902a', '#f6d662'],
  pine: ['#16302a', '#28503e', '#6a9458'],
  willow: ['#3c5a26', '#7f9e44', '#cddc84'],
  heather: ['#3a2442', '#7a4a8c', '#cf96d2'],
  gorse: ['#3c4a1c', '#b8a426', '#f6e05a'],
  lavender: ['#3e3460', '#8468b8', '#c9acec'],
  olive: ['#3a4630', '#7d8c62', '#c2cca4'],
  cypress: ['#14281a', '#27442a', '#557548'],
  parasol: ['#1e3a26', '#3f6a3a', '#8cae62'],
  maquis: ['#22381c', '#46622e', '#8aa250'],
  oak: ['#2a5022', '#5a8a30', '#c8d85e'],
  birch: ['#3e6026', '#86a63e', '#e2e67c'],
  mangrove: ['#1f4a28', '#3f7a3a', '#8ab45a'],
  bush: ['#24461f', '#4a7a2e', '#9cbc4a'],
  red: ['#4a2a16', '#9c5a24', '#e0a24a'],
};
// troncs et branches légers (arbres instanciés par centaines) : courbe douce, écorce peinte, empattement
const BARK = {
  oak: { c0: '#33251a', c1: '#5e4836', lichen: '#7d8a62', ridges: 7, ridgeAmp: 0.08 },
  acacia: { c0: '#3e3024', c1: '#6e5a44', ridges: 5, ridgeAmp: 0.1 },
  poplar: { c0: '#5e574c', c1: '#9a9282', lichen: '#b4b894', ridges: 8, ridgeAmp: 0.05 },
  fir: { c0: '#24180f', c1: '#56402e', ridges: 8, ridgeAmp: 0.07 },
  pine: { c0: '#33231a', c1: '#8a5636', ridges: 6, ridgeAmp: 0.1 },
  parasol: { c0: '#3e2c20', c1: '#a26e4a', ridges: 5, ridgeAmp: 0.13 },
  olive: { c0: '#4e463a', c1: '#9c8e7a', lichen: '#b8b49a', ridges: 4, ridgeAmp: 0.22, twist: 3.2, knob: 0.15 },
  cypress: { c0: '#33251a', c1: '#6a5240', ridges: 6, ridgeAmp: 0.08 },
  willow: { c0: '#382d24', c1: '#6e604e', moss: '#4a5a2a', mossH: 0.25, ridges: 5, ridgeAmp: 0.16, twist: 1.2, knob: 0.13 },
  fern: { c0: '#2a2018', c1: '#5a4634', rings: 11, ringAmp: 0.16, ringCol: '#1e1610', knob: 0.08 },
};
function trunkGeo(pts, r0, r1, look, o = {}) { return barkTube(pts, t => lerp(r0, r1, t), { seg: 7, n: 7, knob: 0.06, flare: 0.7, flareN: 4, flareH: 0.16, ...look, ...o }); }
function limbGeo(a, b, r0, r1, look, bend = 0.25) {   // branche légèrement arquée (vers le haut)
  const m = a.clone().lerp(b, 0.5).add(V(R(-bend, bend), bend, R(-bend, bend)));
  return barkTube([a, m, b], t => lerp(r0, r1, t), { seg: 5, n: 4, knob: 0.04, ...look, flare: 0, lichen: null, moss: null, rings: 0 });
}
const wobble = (a, b, k = 3, w = 0.12) => { const pts = [a]; for (let i = 1; i < k; i++) pts.push(a.clone().lerp(b, i / k).add(V(R(-w, w), 0, R(-w, w)))); pts.push(b); return pts; };
function makeMangrove() {   // palétuvier : tronc court perché sur des racines-échasses arquées, houppier dense et bas
  const gb = new GB(), parts = [], H = R(2.4, 3.4), top = V(R(-.2, .2), H, R(-.2, .2));
  const look = { c0: '#463c30', c1: '#7a6a56', lichen: '#9a9a80', ridges: 4, ridgeAmp: 0.06 };
  parts.push(trunkGeo(wobble(V(0, 0.6, 0), top, 3, 0.15), 0.17, 0.1, look, { flare: 0 }));
  for (let i = 0; i < 10; i++) {   // racines-échasses
    const a = i / 10 * 6.283 + R(-0.2, 0.2), y0 = R(0.55, 1.5), r = R(0.9, 1.8);
    const p0 = V(Math.cos(a) * 0.08, y0, Math.sin(a) * 0.08), mid = V(Math.cos(a) * r * 0.55, y0 + R(0.1, 0.35), Math.sin(a) * r * 0.55), p1 = V(Math.cos(a) * r, -0.45, Math.sin(a) * r);
    parts.push(barkTube([p0, mid, p1], t => lerp(0.065, 0.035, t), { seg: 5, n: 6, ...look, flare: 0, knob: 0.04, lichen: null }));
  }
  const clumps = [{ c: top.clone().add(V(0, 0.7, 0)), r: R(1.4, 1.7) }];
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * 6.283 + R(-0.3, 0.3), d = R(1.0, 1.6), c = V(top.x + Math.cos(a) * d, H + R(0.1, 0.6), top.z + Math.sin(a) * d);
    parts.push(limbGeo(top.clone().add(V(0, -0.3, 0)), c.clone().multiplyScalar(0.85), 0.08, 0.03, look, 0.2));
    clumps.push({ c, r: R(1.0, 1.3) });
    if (rnd() < 0.5) parts.push(barkTube([c.clone().multiplyScalar(0.8), c.clone().multiplyScalar(0.8).setY(-0.4)], () => 0.02, { seg: 4, n: 2, ...look, flare: 0, lichen: null }));   // racine aérienne
  }
  const before = gb.p.length; canopy(gb, clumps, PAL.mangrove, 0.62, 22);
  const cy = H + 0.5; for (let j = before; j < gb.p.length; j += 3) gb.p[j + 1] = cy + (gb.p[j + 1] - cy) * 0.6;   // houppier aplati
  return { trunk: mergeNI(parts), leaves: gb.build(), birch: false, r: 0.3, ao: 2.6 };
}
function makeOak(red, pal) {
  const gb = new GB(), clumps = [], parts = [];
  const H = R(2.8, 3.6), bark = col('#4b3627');
  parts.push(trunkGeo(wobble(V(0, -0.3, 0), V(R(-.2, .2), H, R(-.2, .2)), 3, 0.15), 0.3, 0.15, BARK.oak, { flare: 1.0 }));
  const top = V(R(-.2, .2), H + 1.6, R(-.2, .2));
  clumps.push({ c: top, r: R(1.7, 2.1) });
  const k = 4 + (rnd() * 2 | 0);
  for (let i = 0; i < k; i++) {
    const a = i / k * Math.PI * 2 + R(-.3, .3), d = R(1.3, 1.9);
    const c = V(Math.cos(a) * d, H + R(0.6, 1.6), Math.sin(a) * d);
    clumps.push({ c, r: R(1.1, 1.5) });
    parts.push(limbGeo(V(0, H * R(0.65, 0.85), 0), c.clone().multiplyScalar(0.7), 0.12, 0.04, BARK.oak, 0.3));
  }
  clumps.push({ c: top.clone().add(V(R(-.5, .5), 1.1, R(-.5, .5))), r: R(1.0, 1.3) });
  canopy(gb, clumps, pal || (red ? PAL.red : PAL.oak), 0.95, 17);
  return { trunk: mergeNI(parts), leaves: gb.build(), birch: false, r: 0.35, ao: 2.8 };
}
function makeBirch() {
  const gb = new GB(), clumps = [];
  const H = R(5, 6.5), lean = V(R(-.4, .4), H, R(-.4, .4));
  const t = trunkGeo(wobble(V(0, -0.3, 0), lean, 3, 0.1), 0.16, 0.07, { c0: '#ffffff', c1: '#ffffff' }, { knob: 0.04, flare: 0.5 });
  const uv = t.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) / 3);   // le motif de l'écorce suit la hauteur
  for (let i = 0; i < 6; i++) {
    const y = H * R(0.5, 1.05), a = R(0, Math.PI * 2), d = R(0.3, 0.9);
    clumps.push({ c: V(lean.x * y / H + Math.cos(a) * d, y + 0.5, lean.z * y / H + Math.sin(a) * d), r: R(0.75, 1.05) });
  }
  canopy(gb, clumps, PAL.birch, 0.72, 22);
  return { trunk: t, leaves: gb.build(), birch: true, r: 0.22, ao: 1.8 };
}
function makeBush(pal = PAL.bush, card = 0.6, sc = 1) {
  const gb = new GB(), clumps = [];
  const k = 2 + (rnd() * 2 | 0);
  for (let i = 0; i < k; i++) clumps.push({ c: V(R(-.6, .6) * sc, R(0.45, 0.8) * sc, R(-.6, .6) * sc), r: R(0.7, 1.0) * sc });
  canopy(gb, clumps, pal, card, 22);
  return { trunk: null, leaves: gb.build(), birch: false, r: 0.5, ao: 1.4 };
}
function card(gb, p, cn, nrm, s, c) {
  let rt = V(0, 1, 0).cross(cn); if (rt.lengthSq() < 1e-3) rt = V(1, 0, 0); rt.normalize();
  rt.applyAxisAngle(cn, R(0, Math.PI * 2));
  const up = cn.clone().cross(rt).normalize();
  gb.quad(p, rt.multiplyScalar(s), up.multiplyScalar(s), nrm, c);
}
function palCol(pal, t) { const [a, b, c] = pal.map(col); t = clamp(t); return t < 0.5 ? a.lerp(b, t * 2) : b.lerp(c, (t - 0.5) * 2); }
// sapin : flèche étroite et sombre, étages serrés aux branches tombantes ; version enneigée = dessus des cartes blanchis
// Touffe de bambou : une douzaine de chaumes fins et droits, segmentés par des nœuds, qui s'évasent
// légèrement ; le feuillage en éventails ne garnit que le haut, où les tiges ploient un peu.
// Cactus : colonne cannelée (côtes) avec bras coudés, ou petit cactus-tonneau
function makeCactus(vi) {
  const parts = [], green = col('#557a42'), dark = col('#3c5a32'), tip = col('#7a9a5a');
  const fluted = (h, r, ribs = 10) => {   // cylindre à côtes : les sommets alternent rayon plein / creux
    const g = new THREE.CylinderGeometry(r, r * 1.05, h, ribs * 2, 6), p = g.attributes.position, cols = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), y = p.getY(i), a = Math.atan2(z, x), rib = 0.5 + 0.5 * Math.cos(a * ribs);
      const k = 0.88 + rib * 0.12, top = y > h / 2 - 0.01 ? 0.55 : 1;
      p.setX(i, x * k * top); p.setZ(i, z * k * top);
      const c = dark.clone().lerp(green, rib).lerp(tip, smooth(h * 0.3, h * 0.5, y) * 0.4);
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3)); g.computeVertexNormals(); return g;
  };
  const cap = (r, y, x = 0, z = 0) => colorize(new THREE.SphereGeometry(r, 12, 6, 0, 6.29, 0, Math.PI / 2).translate(x, y, z), tip);
  if (vi % 3 === 2) {   // tonneau
    const r = R(0.35, 0.5), g = fluted(r * 1.3, r, 14); g.translate(0, r * 0.6, 0); g.scale(1, 1, 1);
    parts.push(g, cap(r * 0.62, r * 1.25));
    return { trunk: mergeGeometries(parts.map(q => q.index ? q.toNonIndexed() : q)), leaves: null, r: r, ao: 1, trunkMat: M.cactus };
  }
  const H = R(2.4, 4.2), r = R(0.18, 0.26);
  const main = fluted(H, r); main.translate(0, H / 2 - 0.2, 0); parts.push(main, cap(r, H - 0.2));
  const arms = vi % 3 === 0 ? 2 : 1 + (rnd() * 2 | 0);
  for (let k = 0; k < arms; k++) {
    const a = k * Math.PI + R(-0.5, 0.5), y0 = H * R(0.35, 0.6), reach = R(0.45, 0.7), up = R(0.7, 1.4), ar = r * 0.72;
    const out = V(Math.cos(a), 0, Math.sin(a));
    const elbow = fluted(reach, ar, 8); elbow.rotateZ(Math.PI / 2); elbow.rotateY(-a); elbow.translate(out.x * (r + reach / 2), y0, out.z * (r + reach / 2));
    const fore = fluted(up, ar, 8); fore.translate(out.x * (r + reach), y0 + up / 2, out.z * (r + reach));
    parts.push(elbow, fore, cap(ar, y0 + up, out.x * (r + reach), out.z * (r + reach)));
  }
  return { trunk: mergeGeometries(parts.map(q => q.index ? q.toNonIndexed() : q)), leaves: null, r: r + 0.15, ao: 1.4, trunkMat: M.cactus };
}
// arbre mort : branches nues, grises, tordues
// ── Tronc organique : tube lissé le long d'une courbe, section irrégulière (côtes, sillons, contreforts),
// couleurs d'écorce (sillons sombres, crêtes claires, lichen, mousse au pied). Renvoie une géométrie non indexée.
function barkTube(pts, rad, o = {}) {
  const { seg = 9, n = 14, c0 = '#6a5a48', c1 = '#8a7a66', ridges = 0, ridgeAmp = 0.1, twist = 0, knob = 0.06,
    flare = 0, flareN = 5, flareH = 0.15, rings = 0, ringAmp = 0, ringCol = null, lichen = null, moss = null, mossH = 0.12,
    capCol = null, tPow = 1, seed = R(0, 100) } = o;
  const curve = new THREE.CatmullRomCurve3(pts), len = curve.getLength();
  const A = col(c0), Bc = col(c1), Lc = lichen && col(lichen), Mc = moss && col(moss), Rc = ringCol && col(ringCol), Cc = col(capCol || c1);
  const pos = [], cl = [], uv = [], idx = [];
  // repère transporté le long de la courbe (pas de vrille parasite)
  let nrm = null, prevT = null;
  const T = [], N = [], Bn = [], P = [], ts = [];
  for (let i = 0; i <= n; i++) {
    const t = Math.pow(i / n, tPow); ts.push(t);
    const p = curve.getPointAt(t), tg = curve.getTangentAt(t).normalize();
    if (!nrm) { nrm = Math.abs(tg.y) < 0.9 ? V(0, 1, 0).cross(tg).normalize() : V(1, 0, 0).cross(tg).normalize(); }
    else { const ax = prevT.clone().cross(tg); if (ax.lengthSq() > 1e-10) nrm.applyAxisAngle(ax.normalize(), Math.acos(clamp(prevT.dot(tg), -1, 1))); }
    prevT = tg; T.push(tg); N.push(nrm.clone()); Bn.push(tg.clone().cross(nrm).normalize()); P.push(p);
  }
  for (let i = 0; i <= n; i++) {
    const t = ts[i], r0 = rad(t), h = t * len;
    for (let j = 0; j <= seg; j++) {
      const th = j / seg * Math.PI * 2 + twist * t;
      const rid = ridges ? Math.pow(Math.abs(Math.cos(th * ridges / 2)), 0.6) : 0.5;            // côtes arrondies, sillons étroits
      const kn = noise(Math.cos(th) * 1.7 + seed, h * 1.3 + Math.sin(th) * 1.7) * knob;
      const fl = flare ? flare * Math.pow(clamp(1 - t / flareH), 2.2) * Math.pow(0.5 + 0.5 * Math.cos(th * flareN + seed), 3) : 0;
      const rg = rings ? Math.pow((t * rings) % 1, 3) * ringAmp : 0;                             // anneaux en dents de scie (cicatrices des palmes)
      const r = r0 * (1 + (rid - 0.5) * ridgeAmp * 2 + kn + rg) + r0 * fl;
      const dx = Math.cos(th), dy = Math.sin(th), d = N[i].clone().multiplyScalar(dx).addScaledVector(Bn[i], dy);
      const p = P[i].clone().addScaledVector(d, r);
      pos.push(p.x, p.y, p.z); uv.push(j / seg, h);
      const fine = noise(th * 2.3 + seed * 3, h * 4.1) * 0.5 + 0.5;
      let c = A.clone().lerp(Bc, clamp(rid * 0.75 + fine * 0.45 - 0.1));
      if (Rc && rings && (t * rings) % 1 > 0.82) c.lerp(Rc, 0.7);
      if (Lc) { const l = noise(th * 1.1 + seed, h * 0.9 - seed); if (l > 0.25) c.lerp(Lc, clamp((l - 0.25) * 2.5) * 0.8); }
      if (Mc && h < mossH * len + 0.5) { const up = 0.5 + 0.5 * d.y + noise(th * 3, h * 5) * 0.4; c.lerp(Mc, clamp((1 - h / (mossH * len + 0.5)) * up * 1.4)); }
      cl.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  // bout : bouchon (bois clair pour une branche cassée)
  if (capCol) {
    const ci = pos.length / 3, pe = P[n]; pos.push(pe.x + T[n].x * 0.02, pe.y + T[n].y * 0.02, pe.z + T[n].z * 0.02); cl.push(Cc.r, Cc.g, Cc.b); uv.push(0.5, len);
    const e0 = n * (seg + 1);
    for (let j = 0; j <= seg; j++) { const k = e0 + j; pos.push(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]); cl.push(Cc.r * 0.85, Cc.g * 0.85, Cc.b * 0.85); uv.push(j / seg, len); }
    for (let j = 0; j < seg; j++) idx.push(ci, ci + 1 + j, ci + 2 + j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g.toNonIndexed();
}
const mergeNI = parts => mergeGeometries(parts.map(q => q.index ? q.toNonIndexed() : q));
// courbe qui s'élève en se penchant : utile pour branches et troncs
function bentPath(a, dir, L, k = 4, wob = 0.15, up = 0.15) {
  const pts = [a.clone()]; let p = a.clone(), d = dir.clone().normalize();
  for (let i = 1; i <= k; i++) { d.add(randUnit().multiplyScalar(wob)).add(V(0, up, 0)).normalize(); p = p.clone().addScaledVector(d, L / k); pts.push(p); }
  return pts;
}

function makeMound() {   // termitière cathédrale : flèches cannelées soudées, terre rouge en strates, bourrelets et trous d'aération
  const parts = [], seed = R(0, 50);
  const spire = (x, z, H, r, lean, sd) => {
    const top = V(x + lean.x * H, H, z + lean.z * H), pts = [V(x, -0.1, z), V(x + lean.x * H * 0.3, H * 0.4, z + lean.z * H * 0.3), V(x + lean.x * H * 0.75, H * 0.8, z + lean.z * H * 0.75), top];
    parts.push(barkTube(pts, t => r * (1 - Math.pow(t, 1.6) * 0.86) * (t > 0.92 ? 0.55 + 0.45 * Math.cos((t - 0.92) / 0.08 * Math.PI / 2) : 1),
      { seg: 11, n: 16, c0: '#8a4a2c', c1: '#c4784a', ridges: 7 + (sd | 0) % 3, ridgeAmp: 0.16, knob: 0.22, rings: 9, ringAmp: 0.05, ringCol: '#a85e38', twist: R(-0.6, 0.6), seed: seed + sd }));
  };
  spire(0, 0, 1.25, 0.5, V(R(-.05, .05), 0, R(-.05, .05)), 1);
  const k = 2 + (rnd() * 3 | 0);
  for (let i = 0; i < k; i++) { const a = i / k * 6.28 + R(-.4, .4), d = R(0.25, 0.4); spire(Math.cos(a) * d, Math.sin(a) * d, R(0.55, 0.95), R(0.2, 0.3), V(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12), i + 2); }
  // socle évasé, plus sombre (terre remaniée)
  parts.push(barkTube([V(0, -0.15, 0), V(0, 0.12, 0), V(0, 0.28, 0)], t => 0.78 - t * 0.3, { seg: 14, n: 4, c0: '#6e3c24', c1: '#9a5a36', knob: 0.18, seed }));
  return mergeNI(parts);
}
function makeDeadTree() {   // bois mort argenté, fibres torsadées, fentes sombres, moignons cassés
  const parts = [], seed = R(0, 50);
  const grow = (a, dir, len, r, depth) => {
    const pts = bentPath(a, dir, len, 4, 0.22, 0.06), broken = depth > 0 && rnd() < 0.18;
    const L2 = broken ? 0.55 : 1, pp = broken ? pts.slice(0, 3) : pts;
    parts.push(barkTube(pp, t => r * (1 - t * (broken ? 0.25 : 0.55)), { seg: depth >= 2 ? 8 : 5, n: depth >= 2 ? 8 : 4, c0: '#5e564c', c1: '#b0a898', ridges: 6, ridgeAmp: 0.12, twist: R(1.5, 3), knob: 0.08, capCol: broken || depth <= 0 ? '#c8b89a' : null, seed: seed + depth }));
    if (depth <= 0 || broken) return;
    const b = pp[pp.length - 1], nb = 2 + (rnd() < 0.4 ? 1 : 0);
    for (let k = 0; k < nb; k++) {
      const nd = dir.clone().add(randUnit().multiplyScalar(0.9)).add(V(0, 0.2, 0)).normalize();
      grow(b, nd, len * R(0.5, 0.72) * L2, r * 0.6, depth - 1);
    }
    if (depth >= 2 && rnd() < 0.7) {   // moignon de branche tombée
      const m = pts[2], sd = randUnit(); sd.y = Math.abs(sd.y) * 0.3; sd.normalize();
      parts.push(barkTube([m, m.clone().addScaledVector(sd, r * 2.2)], t => r * 0.5 * (1 - t * 0.3), { seg: 5, n: 2, c0: '#5e564c', c1: '#a8a090', capCol: '#c8b89a', seed }));
    }
  };
  const H = R(1.7, 2.5), r0 = R(0.15, 0.21);
  // pied évasé en racines
  parts.push(barkTube([V(0, -0.35, 0), V(0, 0.1, 0), V(0, 0.4, 0)], t => r0 * (1.15 - t * 0.15), { seg: 10, n: 6, c0: '#5e564c', c1: '#aaa294', flare: 1.6, flareN: 4, flareH: 0.7, ridges: 6, ridgeAmp: 0.1, twist: 1, seed }));
  grow(V(0, 0.35, 0), V(R(-.25, .25), 1, R(-.25, .25)), H, r0, 3);
  return { trunk: mergeNI(parts), leaves: null, r: 0.25, ao: 1.2 };
}
// palmier d'oasis : stipe arqué à anneaux en écailles, pied renflé, gaines de palmes sèches et régimes de dattes
function makePalm() {
  const gb = new GB(), parts = [], H = R(4.5, 6.5), bend = V(R(-1, 1), 0, R(-1, 1)).normalize().multiplyScalar(R(0.8, 1.6));
  const pts = []; for (let i = 0; i <= 5; i++) { const f = i / 5; pts.push(V(bend.x * f * f, -0.25 + (H + 0.25) * f, bend.z * f * f)); }
  parts.push(barkTube(pts, t => 0.18 + 0.1 * Math.pow(1 - t, 6) - 0.03 * t + 0.03 * smooth(0.85, 1, t), { seg: 10, n: 40, c0: '#6a553f', c1: '#9c8466', rings: 26, ringAmp: 0.16, ringCol: '#4e3e2e', knob: 0.03, seed: R(0, 50) }));
  const top = pts[5], dk = col('#3f6a2a'), lt = col('#8cb04a'), boot = col('#8a6e48');
  // gaines sèches pendantes sous la couronne
  for (let k = 0; k < 9; k++) {
    const a = k / 9 * 6.28 + R(-.2, .2), out = V(Math.cos(a), 0, Math.sin(a)), s0 = top.clone().add(V(0, -0.35 - (k % 3) * 0.12, 0)).addScaledVector(out, 0.14);
    parts.push(barkTube([s0, s0.clone().addScaledVector(out, 0.28).add(V(0, -0.05, 0)), s0.clone().addScaledVector(out, 0.42).add(V(0, -0.35, 0))], t => 0.06 * (1 - t * 0.7), { seg: 4, n: 3, c0: '#6e5636', c1: '#a88a5a', seed: k }));
  }
  // régimes de dattes
  for (let k = 0; k < 3; k++) {
    const a = k * 2.1 + R(-.3, .3), out = V(Math.cos(a), 0, Math.sin(a)), c = top.clone().add(V(0, -0.45, 0)).addScaledVector(out, 0.32);
    for (let j = 0; j < 7; j++) { const b = new THREE.IcosahedronGeometry(0.06, 0); b.translate(c.x + R(-.09, .09), c.y - j * 0.04 + R(-.03, .03), c.z + R(-.09, .09)); parts.push(colorize(b, col(['#c2782e', '#a0522a', '#d89a3a'][j % 3]))); }
  }
  for (let k = 0; k < 13; k++) {
    const a = k / 13 * 6.28 + R(-.2, .2), out = V(Math.cos(a), 0, Math.sin(a)), L = R(2.2, 3), lift = R(0.4, 0.9) * (k % 4 === 0 ? 0.3 : 1), p2 = [];
    for (let j = 0; j <= 8; j++) { const t = j / 8; p2.push(top.clone().addScaledVector(out, L * t).add(V(0, lift * Math.sin(t * 2.2) - t * t * (k % 4 === 0 ? 2.2 : 1.6), 0))); }
    ribbon(gb, p2, R(0.7, 0.9), dk.clone().lerp(lt, 0.3), lt.clone());
    // rachis : nervure visible à la base de la palme
    parts.push(barkTube(p2.slice(0, 4), t => 0.045 * (1 - t * 0.7), { seg: 4, n: 4, c0: '#7a8a46', c1: '#a8b46a', seed: k }));
  }
  return { trunk: mergeNI(parts), leaves: gb.build(), r: 0.3, ao: 2.4, leafMat: M.palm, leafDepth: DM.palm };
}
// Acacia : tronc fin qui se divise en fourche, couronne large et plate comme un parasol
function makeAcacia() {
  const gb = new GB(), parts = [], bark = col('#5a4632'), H = R(2.6, 3.6);
  const fork = V(R(-.3, .3), H * 0.55, R(-.3, .3));
  parts.push(trunkGeo(wobble(V(0, -0.3, 0), fork, 3, 0.18), 0.22, 0.15, BARK.acacia, { twist: 1.5 }));
  const tops = [];
  for (let k = 0; k < 3; k++) {
    const a = k * 2.1 + R(-.4, .4), end = V(Math.cos(a) * R(1.4, 2.2), H + R(0, 0.5), Math.sin(a) * R(1.4, 2.2));
    parts.push(limbGeo(fork, end, 0.13, 0.05, BARK.acacia, 0.35)); tops.push(end);
  }
  const clumps = tops.map(t => ({ c: t.clone().add(V(0, 0.3, 0)), r: R(1.5, 2.0) }));
  clumps.push({ c: V(0, H + 0.5, 0), r: 1.8 });
  const before = gb.p.length; canopy(gb, clumps, PAL.acacia, 0.5, 22);
  const cy = H + 0.45; for (let j = before; j < gb.p.length; j += 3) gb.p[j + 1] = cy + (gb.p[j + 1] - cy) * 0.18;   // aplatie
  return { trunk: mergeNI(parts), leaves: gb.build(), r: 0.3, ao: 3.4 };
}
// Baobab : tronc-bouteille cannelé, écorce lisse gris rosé, couronne de branches trapues qui se ramifient comme des racines
function makeBaobab() {
  const gb = new GB(), parts = [], H = R(4.2, 5.4), R0 = R(0.95, 1.25), seed = R(0, 50), lean = V(R(-.15, .15), 0, R(-.15, .15));
  const prof = t => R0 * (0.95 + 0.1 * Math.sin(Math.PI * Math.min(1, t * 1.3)) - 0.28 * smooth(0.55, 1, t)) * (1 + 0.22 * Math.pow(1 - t, 8));   // fût massif, à peine resserré en haut
  const pts = [V(0, -0.45, 0), V(lean.x * 0.3, H * 0.35, lean.z * 0.3), V(lean.x * 0.7, H * 0.75, lean.z * 0.7), V(lean.x, H, lean.z)];
  const bark = { c0: '#7a6656', c1: '#ad9580', ridges: 11, ridgeAmp: 0.07, knob: 0.09, lichen: '#c0b296', seed };
  parts.push(barkTube(pts, prof, { ...bark, seg: 18, n: 14, flare: 0.25, flareN: 6, flareH: 0.12, twist: 0.25, capCol: '#8a7462' }));
  const top = pts[3], rTop = prof(1), clumps = [];
  const branch = (a, d, L, r, depth) => {
    const p = bentPath(a, d, L, 3, 0.25, 0.28);
    parts.push(barkTube(p, t => r * (1 - t * 0.45), { ...bark, seg: depth ? 8 : 5, n: depth ? 6 : 3, ridges: 5, capCol: depth ? null : '#a89484' }));
    const e = p[p.length - 1];
    if (!depth) { if (rnd() < 0.75) clumps.push({ c: e.clone().add(V(0, 0.15, 0)), r: R(0.45, 0.7) }); return; }
    for (let k = 0; k < 2 + (rnd() < 0.5 ? 1 : 0); k++) branch(e, d.clone().add(randUnit().multiplyScalar(0.7)).add(V(0, 0.4, 0)), L * R(0.5, 0.7), r * 0.5, depth - 1);
  };
  const nb = 5 + (rnd() * 3 | 0);
  for (let k = 0; k < nb; k++) {
    const a = k / nb * 6.28 + R(-.3, .3), out = V(Math.cos(a), 0, Math.sin(a));
    branch(top.clone().addScaledVector(out, rTop * 0.5).add(V(0, -0.25, 0)), out.clone().add(V(0, R(0.35, 0.8), 0)), R(1.5, 2.3), rTop * R(0.34, 0.44), 1);
  }
  canopy(gb, clumps, PAL.baobab, 0.42, 20);
  return { trunk: mergeNI(parts), leaves: gb.build(), r: R0 + 0.2, ao: 3.2 };
}
// Géant tropical : fût élancé à contreforts en lames, écorce claire tachée de lichens, mousse au pied, lianes
function makeJungleTree() {
  const gb = new GB(), parts = [], liana = col('#3e5a2a'), H = R(9, 13), seed = R(0, 50);
  const lean = V(R(-.3, .3), 0, R(-.3, .3));
  const pts = [V(0, -0.35, 0), V(lean.x * 0.2, H * 0.3, lean.z * 0.2), V(lean.x * 0.6, H * 0.65, lean.z * 0.6), V(lean.x, H, lean.z)];
  const bark = { c0: '#5a4632', c1: '#9c8264', lichen: '#b4b08c', seed };
  parts.push(barkTube(pts, t => 0.62 - 0.28 * t, { ...bark, seg: 20, n: 26, tPow: 1.7, flare: 2.4, flareN: 5, flareH: 0.16, ridges: 14, ridgeAmp: 0.03, knob: 0.05, moss: '#4a6a2a', mossH: 0.1 }));
  const top = pts[3], clumps = [{ c: top.clone().add(V(0, 1.6, 0)), r: R(2.4, 2.9) }], ends = [];
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * 6.28 + R(-.3, .3), out = V(Math.cos(a), 0, Math.sin(a)), s0 = V(lean.x * 0.85, H * R(0.8, 0.9), lean.z * 0.85);
    const p = bentPath(s0, out.clone().add(V(0, 0.55, 0)), R(2.8, 3.8), 4, 0.12, 0.12);
    parts.push(barkTube(p, t => 0.2 * (1 - t * 0.6), { ...bark, seg: 7, n: 6 }));
    const e = p[p.length - 1]; clumps.push({ c: e.clone().add(V(0, 0.5, 0)), r: R(1.8, 2.3) }); ends.push(e);
  }
  for (const e of ends) for (let k = 0; k < 2; k++) {   // lianes : tombent en légère courbe jusqu'au sol
    const s0 = e.clone().add(V(R(-.6, .6), 0, R(-.6, .6))), g0 = V(s0.x * R(0.6, 1.1), -0.2, s0.z * R(0.6, 1.1)), lp = [];
    for (let j = 0; j <= 5; j++) { const t = j / 5; lp.push(s0.clone().lerp(g0, t).add(V(Math.sin(t * Math.PI) * R(0.2, 0.5), 0, 0))); }
    parts.push(barkTube(lp, () => 0.032, { seg: 4, n: 8, c0: '#2e4a22', c1: '#4e6a32', knob: 0.3 }));
  }
  canopy(gb, clumps, PAL.tropic, 1.25, 13);
  return { trunk: mergeNI(parts), leaves: gb.build(), r: 0.8, ao: 4 };
}
// Fougère arborescente : stipe fibreux et une couronne de grandes frondes arquées
function makeTreeFern() {
  const gb = new GB(), H = R(2.4, 4.2), c = col('#ffffff');
  const tip = V(R(-.3, .3), H, R(-.3, .3)), trunk = trunkGeo(wobble(V(0, -0.3, 0), tip, 3, 0.1), 0.2, 0.13, BARK.fern, { n: 10, flare: 0.9, flareN: 6, flareH: 0.2 });
  const top = tip.clone(), k = 12;
  for (let i = 0; i < k; i++) {
    const a = i / k * 6.28 + R(-.2, .2), L = R(1.4, 2.0), out = V(Math.cos(a), 0, Math.sin(a)), side = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(0.32);
    const mid = top.clone().addScaledVector(out, L * 0.5).add(V(0, R(0.1, 0.35), 0)), dir = out.clone().multiplyScalar(L * 0.5).add(V(0, -0.15, 0));
    gb.quad(mid, side, dir, V(Math.cos(a) * 0.4, 0.9, Math.sin(a) * 0.4).normalize(), [c.clone().multiplyScalar(0.6), c.clone().multiplyScalar(0.6), c, c]);
  }
  return { trunk, leaves: gb.build(), r: 0.25, ao: 1.8, leafMat: M.fernTree, leafDepth: DM.fern };
}
// Peuplier des berges : colonne étroite et haute, feuillage clair qui frémit
function makePoplar() {
  const gb = new GB(), H = R(8, 11);
  const trunk = trunkGeo(wobble(V(0, -0.3, 0), V(0, H * 0.85, 0), 3, 0.06), 0.24, 0.07, BARK.poplar, { n: 8 });
  const clumps = [];
  for (let y = 1.6; y < H; y += 0.7) { const f = y / H; clumps.push({ c: V(R(-.1, .1), y, R(-.1, .1)), r: 0.95 * Math.sin(Math.PI * Math.pow(f, 0.7)) + 0.25 }); }
  canopy(gb, clumps, PAL.poplar, 0.6, 26);
  return { trunk, leaves: gb.build(), r: 0.25, ao: 1.6 };
}
function makeBamboo() {
  const gb = new GB(), parts = [];
  const n = 5 + (rnd() * 6 | 0), green = col('#6f9a34'), yel = col('#a8b44a'), node = col('#4e6a24');
  for (let k = 0; k < n; k++) {
    const a = R(0, 6.28), d = Math.sqrt(rnd()) * 0.75, H = R(6.5, 10.5), r0 = R(0.05, 0.085);
    const base = V(Math.cos(a) * d, -0.2, Math.sin(a) * d), lean = V(Math.cos(a), 0, Math.sin(a)).multiplyScalar(R(0.04, 0.12) + d * 0.08);
    const segs = Math.round(H / R(0.55, 0.75)), tone = green.clone().lerp(yel, R(0, 0.6));
    let prev = base.clone();
    for (let i = 1; i <= segs; i++) {
      const f = i / segs, p = base.clone().add(V(lean.x * H * f * f * 1.3, H * f, lean.z * H * f * f * 1.3));
      const r = r0 * (1 - f * 0.55);
      parts.push(cylBetween(prev, p, r * 1.02, r, tone.clone().multiplyScalar(R(0.9, 1.05)), 5));
      if (i < segs) parts.push(cylBetween(p.clone().add(V(0, -0.025, 0)), p.clone().add(V(0, 0.025, 0)), r * 1.25, r * 1.25, node, 5));   // nœud
      if (f > 0.55) {   // un éventail de feuilles à chaque nœud du haut
        const m = 2 + (rnd() * 2 | 0);
        for (let j = 0; j < m; j++) {
          const b = R(0, 6.28), out = V(Math.cos(b), 0, Math.sin(b)), L = R(0.5, 0.9) * (1.2 - f * 0.4);
          const c = p.clone().addScaledVector(out, L * 0.6).add(V(0, -L * 0.15, 0));
          const nrm = out.clone().multiplyScalar(0.55).add(V(0, 0.8, 0)).normalize();
          const cn = out.clone().multiplyScalar(0.6).add(V(R(-.3, .3), 0.8, R(-.3, .3))).normalize();
          card(gb, c, cn, nrm, L, palCol(PAL.bamboo, 0.25 + 0.55 * f + R(-0.15, 0.15)));
        }
      }
      prev = p;
    }
  }
  return { trunk: mergeGeometries(parts), leaves: gb.build(), birch: false, r: 0.95, ao: 2.6, culm: true };
}
function makeFir(snowy, larch = false) {   // larch : mélèze, aiguilles claires et houppier plus aéré
  const gb = new GB(), H = R(6.5, 9.5);
  const trunk = trunkGeo([V(0, -0.3, 0), V(0, H * 0.5, 0), V(0, H + 0.5, 0)], 0.25, 0.04, BARK.fir, { n: 8, flare: 0.9, flareN: 5 });
  const tiers = 11 + (rnd() * 4 | 0), dk = col(larch ? '#3e5222' : '#10241c'), md = col(larch ? '#6e8a30' : '#1e3e2e'), lt = col(larch ? '#b8c45a' : '#4a7050'), snow = col('#eef2f6');
  for (let k = 0; k < tiers; k++) {
    const f = k / (tiers - 1), y = 0.9 + f * (H - 0.6), rad = 1.55 * Math.pow(1 - f, 0.95) * R(0.9, 1.08) + 0.12;
    const n = Math.round((7 + rad * 12) * (larch ? 0.55 : 1));
    for (let i = 0; i < n; i++) {
      const a = R(0, 6.28), rr = rad * Math.sqrt(R(0.15, 1));
      const p = V(Math.cos(a) * rr, y + R(-0.15, 0.1) - rr * 0.38, Math.sin(a) * rr);
      const nrm = V(Math.cos(a) * 0.6, 0.8, Math.sin(a) * 0.6).normalize();
      const cn = V(Math.cos(a) * 0.45 + R(-.25, .25), 1, Math.sin(a) * 0.45 + R(-.25, .25)).normalize();
      const t = 0.12 + 0.45 * (rr / rad) + 0.2 * f + R(-0.1, 0.1);
      let c = t < 0.5 ? dk.clone().lerp(md, t * 2) : md.clone().lerp(lt, (t - 0.5) * 2);
      if (snowy && rr / rad > 0.45 && nrm.y > 0.6 && rnd() < 0.45) c = c.lerp(snow, R(0.35, 0.65));
      card(gb, p, cn, nrm, 0.55 * R(0.8, 1.2), c);
    }
  }
  return { trunk, leaves: gb.build(), birch: false, r: 0.3, ao: 2.2, needles: true };
}
function makePine() {
  const gb = new GB(), H = R(5.5, 7.8);
  const trunk = trunkGeo(wobble(V(0, -0.3, 0), V(R(-.15, .15), H + 0.6, R(-.15, .15)), 3, 0.1), 0.26, 0.05, BARK.pine, { n: 8 });
  const tiers = 7 + (rnd() * 3 | 0);
  for (let k = 0; k < tiers; k++) {
    const f = k / (tiers - 1), y = 1.3 + f * (H - 0.9), rad = 2.1 * Math.pow(1 - f, 1.1) * R(0.85, 1.1) + 0.3;
    const n = Math.round(8 + rad * 13);
    for (let i = 0; i < n; i++) {
      const a = R(0, 6.28), rr = rad * Math.sqrt(R(0.12, 1));
      const p = V(Math.cos(a) * rr, y + R(-0.2, 0.15) - rr * 0.28, Math.sin(a) * rr);
      const nrm = V(Math.cos(a) * 0.65, 0.75, Math.sin(a) * 0.65).normalize();
      const cn = V(Math.cos(a) * 0.55 + R(-.3, .3), 1, Math.sin(a) * 0.55 + R(-.3, .3)).normalize();
      card(gb, p, cn, nrm, 0.62 * R(0.8, 1.2), palCol(PAL.pine, 0.15 + 0.4 * (rr / rad) + 0.3 * f + R(-0.12, 0.12)));
    }
  }
  return { trunk, leaves: gb.build(), birch: false, r: 0.3, ao: 2.4, needles: true };
}
function makeParasol() {   // pin parasol : long fût incliné, couronne large et plate
  const gb = new GB(), parts = [], bark = col('#6a4a34');
  const lean = V(R(-1.2, 1.2), 0, R(-1.2, 1.2)), H = R(5.2, 6.4), top = V(lean.x, H, lean.z);
  const mid = V(lean.x * 0.35 + R(-.3, .3), H * 0.55, lean.z * 0.35 + R(-.3, .3));
  parts.push(trunkGeo([V(0, -0.3, 0), V(lean.x * 0.12, H * 0.25, lean.z * 0.12), mid, top], 0.3, 0.14, BARK.parasol, { n: 9 }));
  const k = 9 + (rnd() * 3 | 0);
  for (let i = 0; i < k; i++) {
    const a = i / k * 6.28 + R(-.25, .25), d = R(1.6, 3.0), c = V(top.x + Math.cos(a) * d, H + R(0.2, 0.6), top.z + Math.sin(a) * d);
    parts.push(limbGeo(top.clone().add(V(0, -0.4, 0)), c.clone().add(V(0, -0.3, 0)), 0.1, 0.04, BARK.parasol, 0.3));
    // touffes aplaties : on écrase les cartes verticalement
    const before = gb.p.length; canopy(gb, [{ c, r: R(1.0, 1.35) }], PAL.parasol, 0.62, 20);
    for (let j = before; j < gb.p.length; j += 3) gb.p[j + 1] = c.y + (gb.p[j + 1] - c.y) * 0.28;
  }
  const before = gb.p.length; canopy(gb, [{ c: V(top.x, H + 0.6, top.z), r: 1.9 }], PAL.parasol, 0.62, 18);
  for (let j = before; j < gb.p.length; j += 3) gb.p[j + 1] = H + 0.6 + (gb.p[j + 1] - H - 0.6) * 0.28;
  return { trunk: mergeNI(parts), leaves: gb.build(), birch: false, r: 0.3, ao: 3.2, needles: true };
}
function makeOlive() {   // olivier : tronc tors et creusé, plusieurs branches, feuillage gris-vert léger
  const gb = new GB(), parts = [], bark = col('#7a6a58');
  const base = V(0, -0.3, 0), H = R(1.3, 1.8), crotch = V(R(-.3, .3), H, R(-.3, .3));
  parts.push(trunkGeo([base, crotch.clone().multiplyScalar(0.45).add(V(R(-.25, .25), 0, R(-.25, .25))), crotch], 0.4, 0.24, BARK.olive, { seg: 9, flare: 1.3, flareN: 3 }));
  const clumps = [];
  for (let i = 0; i < 4; i++) {
    const a = i * 1.6 + R(-.4, .4), end = crotch.clone().add(V(Math.cos(a) * R(0.9, 1.5), R(0.9, 1.6), Math.sin(a) * R(0.9, 1.5)));
    parts.push(limbGeo(crotch.clone().add(V(0, -0.1, 0)), end, 0.16, 0.05, BARK.olive, 0.3));
    clumps.push({ c: end.clone().add(V(0, 0.35, 0)), r: R(0.8, 1.1) });
  }
  clumps.push({ c: crotch.clone().add(V(0, 1.9, 0)), r: 1.0 });
  canopy(gb, clumps, PAL.olive, 0.5, 26);
  return { trunk: mergeNI(parts), leaves: gb.build(), birch: false, r: 0.4, ao: 2.6 };
}
function makeCypress() {   // cyprès : colonne sombre et effilée
  const gb = new GB(), H = R(6, 8.5), clumps = [];
  const trunk = trunkGeo([V(0, -0.3, 0), V(R(-.05, .05), 0.6, 0), V(0, 1.6, 0)], 0.2, 0.1, BARK.cypress, { n: 4 });
  for (let y = 0.9; y < H; y += 0.55) { const f = y / H, r = 0.75 * Math.sin(Math.PI * Math.pow(f, 0.8)) * (1 - f * 0.35) + 0.18; clumps.push({ c: V(R(-.05, .05), y, R(-.05, .05)), r }); }
  canopy(gb, clumps, PAL.cypress, 0.42, 30);
  return { trunk, leaves: gb.build(), birch: false, r: 0.25, ao: 1.6 };
}
// Saule pleureur : tronc court et noueux, grosses charpentières, puis des centaines de rameaux souples
// qui montent en arche au-dessus de la couronne et retombent en rideau presque jusqu'au sol.
function ribbon(gb, pts, w, c0, c1) {
  const b = gb.p.length / 3, n = pts.length;
  for (let k = 0; k < n; k++) {
    const p = pts[k], q = pts[Math.min(n - 1, k + 1)], o = pts[Math.max(0, k - 1)];
    const dir = q.clone().sub(o).normalize();
    let side = V(0, 1, 0).cross(dir); if (side.lengthSq() < 1e-4) side = V(1, 0, 0); side.normalize();
    const nrm = dir.clone().cross(side).normalize(); if (nrm.y < 0) nrm.negate();
    const f = k / (n - 1), c = c0.clone().lerp(c1, f), ww = w * (1 - f * 0.35);
    for (const sg of [-1, 1]) {
      const v = p.clone().addScaledVector(side, sg * ww / 2);
      gb.p.push(v.x, v.y, v.z);
      const nn = nrm.clone().multiplyScalar(0.6).add(V(dir.z, 0.5, -dir.x).multiplyScalar(0.0)).add(V(0, 0.45, 0)).normalize();
      gb.n.push(nn.x, nn.y, nn.z); gb.uv.push(sg < 0 ? 0 : 1, 1 - f); gb.c.push(c.r, c.g, c.b);
    }
  }
  for (let k = 0; k < n - 1; k++) { const a = b + k * 2; gb.i.push(a, a + 1, a + 3, a, a + 3, a + 2); }
}
function makeWillow() {
  const gb = new GB(), parts = [], bark = col('#5a4a3a');
  const H = R(1.7, 2.3), top = V(R(-.3, .3), H, R(-.3, .3));
  parts.push(trunkGeo([V(0, -0.4, 0), V(top.x * 0.5 + R(-.1, .1), H * 0.5, top.z * 0.5 + R(-.1, .1)), top], 0.56, 0.36, BARK.willow, { seg: 10, flare: 1.0, flareN: 5, capCol: '#4a3c2e' }));
  const crownY = H + R(1.6, 2.1), anchors = [];
  const nl = 3 + (rnd() * 2 | 0);
  for (let i = 0; i < nl; i++) {             // charpentières qui montent en éventail
    const a = i / nl * 6.28 + R(-.35, .35), rr = R(0.9, 1.5);
    const mid = top.clone().add(V(Math.cos(a) * rr * 0.45, R(0.7, 1.0), Math.sin(a) * rr * 0.45));
    const end = top.clone().add(V(Math.cos(a) * rr, crownY - H - R(0.35, 0.6), Math.sin(a) * rr));
    parts.push(barkTube([top.clone().add(V(0, -0.2, 0)), mid, end], t => lerp(0.26, 0.07, t), { seg: 6, n: 5, knob: 0.06, ...BARK.willow, moss: null }));
    anchors.push(end, mid.clone().lerp(end, 0.5));
  }
  const dark = col('#4f6e2a'), light = col('#c3d27a'), mid = col('#86a444');
  const N = 300;
  for (let s = 0; s < N; s++) {
    const fromTop = s < 70;   // une partie part du cœur de la couronne pour la couvrir
    const an = fromTop ? top.clone().add(V(R(-.5, .5), crownY - H - 0.2, R(-.5, .5))) : anchors[rnd() * anchors.length | 0].clone().add(V(R(-.35, .35), R(-.15, .2), R(-.35, .35)));
    const a = Math.atan2(an.z - top.z, an.x - top.x) + R(-0.9, 0.9);
    const out = V(Math.cos(a), 0, Math.sin(a)), tan = V(-out.z, 0, out.x);
    const r0 = Math.hypot(an.x - top.x, an.z - top.z), R1 = R(2.3, 3.3), rise = R(0.5, 0.95), curl = R(-0.3, 0.3);
    const groundY = R(0.25, 0.9) + (rnd() < 0.25 ? R(0.6, 1.4) : 0);   // certains rideaux s'arrêtent plus haut
    const pts = [];
    for (let k = 0; k <= 5; k++) {           // arche au-dessus de la couronne
      const t = k / 5, rad = r0 + (R1 - r0) * Math.sin(t * Math.PI / 2);
      pts.push(V(top.x + out.x * rad + tan.x * curl * t, an.y + rise * Math.sin(t * Math.PI) - t * 0.5, top.z + out.z * rad + tan.z * curl * t));
    }
    const last = pts[pts.length - 1], drop = last.y - groundY;
    for (let k = 1; k <= 7; k++) {           // chute verticale, un peu évasée
      const t = k / 7;
      pts.push(V(last.x + out.x * 0.25 * t + tan.x * curl * 0.3 * t, last.y - drop * t, last.z + out.z * 0.25 * t + tan.z * curl * 0.3 * t));
    }
    const shade = R(0, 1), c0 = dark.clone().lerp(mid, shade * 0.6), c1 = mid.clone().lerp(light, 0.4 + shade * 0.6);
    ribbon(gb, pts, R(0.36, 0.5), c0, c1);
  }
  return { trunk: mergeNI(parts), leaves: gb.build(), birch: false, r: 0.55, ao: 3.4, willow: true };
}
function makeReeds() {
  const gb = new GB(), lo = col('#ffffff').multiplyScalar(0.7), hi = col('#ffffff'), up = V(0, 1, 0);
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI + 0.3; gb.quad(V(0, 0.6, 0), V(Math.cos(a) * 0.32, 0, Math.sin(a) * 0.32), V(0, 0.6, 0), up, [lo, lo, hi, hi]); }
  return setTile(gb.build(), 6);
}
function makeLily() {
  const gb = new GB(); gb.quad(V(0, 0, 0), V(0.3, 0, 0), V(0, 0, 0.3), V(0, 1, 0), col('#ffffff'));
  return setTile(gb.build(), 7);
}
// Rochers : icosaèdre déformé par du bruit puis « taillé » par des plans aléatoires (facettes nettes),
// base aplatie et enterrée ; couleurs par facette : mousse sur le dessus, lichen, pied plus sombre.
function makeRock(shape, mossy, pale = false, snowy = false, red = false, detail = 4) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const pos = g.attributes.position, idx = g.index.array, o = R(0, 100);
  const S = { boulder: [1.15, 0.8, 1], slab: [1.6, 0.45, 1.2], spire: [0.75, 1.45, 0.7], round: [1, 0.75, 1] }[shape];
  // silhouette : union de 2 à 3 lobes (rayon exact le long de chaque direction)
  const lobes = [{ c: V(0, 0, 0), r: 1 }];
  for (let k = 0, n = 1 + (rnd() * 2 | 0); k < n; k++) { const d = randUnit(); d.y = Math.abs(d.y) * 0.4; lobes.push({ c: d.normalize().multiplyScalar(R(0.35, 0.6)), r: R(0.55, 0.8) }); }
  const cuts = [];
  for (let k = 0; k < 10; k++) { const n = randUnit(); if (n.y < -0.2) n.y = -n.y * 0.4; cuts.push([n.normalize(), R(0.55, 0.82)]); }
  const p = V(0, 0, 0), plane = new Int8Array(pos.count).fill(-1), crack = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const d = p.fromBufferAttribute(pos, i).normalize().clone();
    let rr = 0.3;
    for (const L of lobes) { const b = d.dot(L.c), disc = b * b - L.c.lengthSq() + L.r * L.r; if (disc > 0) rr = Math.max(rr, b + Math.sqrt(disc)); }
    const nz = 0.2 * noise(d.x * 1.5 + o, d.y * 1.5 + d.z) + 0.13 * noise(d.y * 2.6 - d.x, d.z * 2.6 + o) + 0.06 * noise(d.z * 6 + d.y, d.x * 6 - o);
    const cr = noise(d.x * 3.1 + d.z * 1.7 + o, d.y * 3.4 - o);        // fissures : creux étroits le long d'une ligne de niveau du bruit
    crack[i] = 1 - smooth(0, 0.05, Math.abs(cr));
    p.copy(d).multiplyScalar(rr * (1 + nz) - crack[i] * 0.05);
    let be = 0.04; cuts.forEach(([n, c], k) => { const e = p.dot(n) - c; if (e > 0) { p.addScaledVector(n, -e); if (e > be) { be = e; plane[i] = k; } } });
    p.set(p.x * S[0], p.y * S[1], p.z * S[2]);
    if (p.y < -0.25 * S[1]) p.y = -0.25 * S[1] - (p.y + 0.25 * S[1]) * 0.15;
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  g.computeVertexNormals();
  const nrm = g.attributes.normal;
  const sn = V(0, 0, 0);
  for (let i = 0; i < pos.count; i++) if (plane[i] >= 0) {
    const n = cuts[plane[i]][0]; sn.set(n.x / S[0], n.y / S[1], n.z / S[2]).normalize();
    const cur = V(nrm.getX(i), nrm.getY(i), nrm.getZ(i)).lerp(sn, 0.97).normalize(); nrm.setXYZ(i, cur.x, cur.y, cur.z);
  }
  // occlusion de cavité : un sommet en creux par rapport à ses voisins est assombri
  const acc = new Float32Array(pos.count * 3), cnt = new Uint16Array(pos.count), edge = new Uint8Array(pos.count);
  for (let t = 0; t < idx.length; t += 3) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (a !== b) {
    const va = idx[t + a], vb = idx[t + b]; if (plane[va] !== plane[vb]) edge[va] = 1; acc[va * 3] += pos.getX(vb); acc[va * 3 + 1] += pos.getY(vb); acc[va * 3 + 2] += pos.getZ(vb); cnt[va]++;
  }
  const cols = new Float32Array(pos.count * 3);
  const grey = red ? [col('#b8724a'), col('#c88a5a'), col('#a8643e')][rnd() * 3 | 0] : pale ? [col('#d9d2c0'), col('#cfc6b0'), col('#e2dccb')][rnd() * 3 | 0] : [col('#9a9384'), col('#8e8c84'), col('#a39682'), col('#8a8474'), col('#96907e')][rnd() * 5 | 0];
  const cool = grey.clone().lerp(col('#6e7680'), 0.35);
  const moss = col('#3e5a26'), mossL = col('#5c7a30'), mossD = col('#2a401c'), lich = [col('#d2cfa2'), col('#c2a84c'), col('#aab49a')], dark = col('#3a3832');
  const top = S[1];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ny = nrm.getY(i);
    const ax = acc[i * 3] / cnt[i] - x, ay = acc[i * 3 + 1] / cnt[i] - y, az = acc[i * 3 + 2] / cnt[i] - z;
    const concave = clamp((ax * nrm.getX(i) + ay * ny + az * nrm.getZ(i)) * 30);
    const c = cool.clone().lerp(grey, clamp(ny * 0.8 + 0.4));                                   // flancs plus froids, dessus chauds
    c.multiplyScalar(0.88 + 0.22 * noise(x * 1.3 + o, z * 1.3 + y));
    c.lerp(dark, clamp(0.5 - (y + 0.25 * top) / (1.2 * top)) * 0.85);
    c.multiplyScalar(1 - concave * 0.45 - crack[i] * 0.35);
    if (noise(y * 7 + o, x * 0.3) > 0.3) c.multiplyScalar(0.9);                                    // strates
    if (edge[i] && plane[i] >= 0 && concave < 0.2) c.multiplyScalar(1.13);                        // arêtes usées, plus claires
    if (mossy) {                                                                                  // mousse : plaques nettes sur le dessus, qui coulent un peu sur les flancs
      const mz = ny * 1.2 + noise(x * 2.1 + o, z * 2.1 - y) * 0.8 + noise(x * 9 - o, z * 9) * 0.25 + concave * 0.6 - 0.7;
      const k = smooth(0, 0.08, mz);
      if (k > 0) { const t2 = noise(x * 7, z * 7 + o); c.lerp(t2 > 0.2 ? mossL : t2 < -0.2 ? mossD : moss, k * 0.92); }
    }
    if (snowy) { const sk = smooth(0.25, 0.5, ny + noise(x * 3 + o, z * 3) * 0.25); if (sk > 0) c.lerp(col('#f2f5f9'), sk * 0.95); }
    const li = noise(x * 4.3 - o, z * 4.3 + y * 2), lt = mossy ? 0.36 : 0.18;
    if (li > lt && concave < 0.4) c.lerp(lich[(Math.abs(Math.floor(li * 9)) % 3)], smooth(lt, lt + 0.08, li) * 0.75);
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return { geo: g, base: 0.25 * S[1], foot: Math.max(S[0], S[2]) };
}
function makeGrass() {
  const gb = new GB(), lo = col('#ffffff').multiplyScalar(0.72), hi = col('#ffffff').multiplyScalar(1.08);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI + R(-0.25, 0.25), lean = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(R(-0.12, 0.12));
    const r = V(Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36), u = V(0, 0.27, 0).add(lean);
    const n1 = V(0, 1, 0), n2 = V(0, 1, 0).add(lean.clone().multiplyScalar(0.8)).normalize();
    gb.quad(V(0, 0.27, 0).add(lean), r, u, n1, [lo, lo, hi, hi], n2);
  }
  return gb.build();
}
function makeFern() {
  const gb = new GB(), c = col('#ffffff'), k = 7;
  for (let i = 0; i < k; i++) {
    const a = i / k * Math.PI * 2 + R(-.2, .2), el = R(0.3, 0.7), L = R(0.55, 0.75);
    const dir = V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
    const side = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(0.16);
    gb.quad(dir.clone().multiplyScalar(L), side, dir.clone().multiplyScalar(L), V(0, 1, 0), [c.clone().multiplyScalar(.5), c.clone().multiplyScalar(.5), c, c]);
  }
  return gb.build();
}

// atlas de fleurs : 0 marguerite · 1 bouton d'or · 2 campanule · 3 coquelicot · 4 trèfle · 5 feuille (rosette)
const FT = 8;
const floraTex = canvasTex(64 * FT, 64, (g) => {
  const r = mulberry32(31);
  const stem = (x0, x1, y1, w = 1.6) => { g.strokeStyle = '#3f7a2a'; g.lineWidth = w; g.beginPath(); g.moveTo(x0, 64); g.quadraticCurveTo(x0, (64 + y1) / 2, x1, y1); g.stroke(); };
  const leafs = (ox, n) => { g.fillStyle = '#4e8a30'; for (let i = 0; i < n; i++) leafShape(g, ox + 10 + r() * 44, 64, 14 + r() * 10, 4, (r() - 0.5) * 1.6 + Math.PI); };
  const petals = (x, y, n, rad, w, colr) => { g.fillStyle = colr; for (let i = 0; i < n; i++) leafShape(g, x, y, rad, w, i / n * Math.PI * 2); };
  // 0 marguerites
  leafs(0, 4);
  for (let i = 0; i < 4; i++) { const x = 12 + r() * 40, y = 12 + r() * 22; stem(x + (r() - .5) * 8, x, y); petals(x, y, 10, 8, 2.6, '#fbfaf2'); g.fillStyle = '#f1c232'; g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); }
  // 1 boutons d'or
  leafs(64, 5);
  for (let i = 0; i < 6; i++) { const x = 64 + 10 + r() * 44, y = 10 + r() * 30; stem(x + (r() - .5) * 10, x, y, 1.2); petals(x, y, 5, 5.5, 3.2, '#ffd83a'); g.fillStyle = '#d99a10'; g.beginPath(); g.arc(x, y, 1.4, 0, 7); g.fill(); }
  // 2 campanules
  leafs(128, 4);
  for (let i = 0; i < 3; i++) {
    const x = 128 + 14 + r() * 36; stem(x, x + 4, 6, 1.4);
    for (let k = 0; k < 4; k++) { const by = 10 + k * 9, bx = x + 4 - k + (k % 2 ? 4 : -3); g.fillStyle = k % 2 ? '#8c6fe0' : '#7258cc'; g.beginPath(); g.moveTo(bx - 3.5, by + 5); g.quadraticCurveTo(bx, by - 4, bx + 3.5, by + 5); g.closePath(); g.fill(); }
  }
  // 3 coquelicots
  leafs(192, 3);
  for (let i = 0; i < 3; i++) { const x = 192 + 12 + r() * 40, y = 8 + r() * 16; stem(x + (r() - .5) * 12, x, y, 1.3); g.fillStyle = '#e0392b'; g.beginPath(); g.arc(x, y, 6.5, 0, 7); g.fill(); g.fillStyle = '#ff6a4a'; g.beginPath(); g.arc(x - 1.5, y - 1.5, 3.5, 0, 7); g.fill(); g.fillStyle = '#2a1a1a'; g.beginPath(); g.arc(x, y, 1.6, 0, 7); g.fill(); }
  // 4 trèfle
  for (let i = 0; i < 9; i++) { const x = 256 + 6 + r() * 52, y = 30 + r() * 28; g.fillStyle = i % 2 ? '#5a9a38' : '#4b8a32'; for (let k = 0; k < 3; k++) { const a = k * 2.1 + r(); g.beginPath(); g.arc(x + Math.cos(a) * 3.5, y + Math.sin(a) * 3.5, 3.6, 0, 7); g.fill(); } }
  for (let i = 0; i < 4; i++) { const x = 256 + 10 + r() * 44, y = 14 + r() * 18; stem(x, x, y, 1.1); g.fillStyle = '#f4efe6'; g.beginPath(); g.arc(x, y, 4.2, 0, 7); g.fill(); g.fillStyle = '#e7b8c8'; g.beginPath(); g.arc(x + 1, y + 1.5, 2.2, 0, 7); g.fill(); }
  // 5 feuille large (teintée par instance)
  g.fillStyle = '#e8e8e8'; leafShape(g, 320 + 32, 64, 60, 22, Math.PI);
  g.strokeStyle = '#a8a8a8'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(352, 64); g.lineTo(352, 10); g.stroke();
  // 6 roseaux / massettes
  for (let i = 0; i < 9; i++) {
    const x = 384 + 6 + r() * 52, top = 4 + r() * 18, lean = (r() - 0.5) * 10;
    g.fillStyle = i % 3 ? '#6f9a3e' : '#557f32';
    g.beginPath(); g.moveTo(x - 1.8, 64); g.quadraticCurveTo(x, 40, x + lean, top); g.quadraticCurveTo(x + 0.6, 40, x + 1.8, 64); g.fill();
  }
  for (let i = 0; i < 3; i++) {
    const x = 384 + 16 + r() * 32, y = 8 + r() * 10;
    g.strokeStyle = '#6a7a3a'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, 64); g.lineTo(x, y - 6); g.stroke();
    g.fillStyle = '#6b3f22'; g.beginPath(); g.ellipse(x, y + 5, 2.6, 7, 0, 0, 7); g.fill();
  }
  // 7 nénuphar (vu de dessus)
  g.fillStyle = '#4f8a3a'; g.beginPath(); g.moveTo(448 + 32, 32); g.arc(448 + 32, 32, 28, 0.35, Math.PI * 2 - 0.05); g.closePath(); g.fill();
  g.strokeStyle = '#3c6e2e'; g.lineWidth = 1.2;
  for (let k = 0; k < 9; k++) { const a = 0.5 + k * 0.62; g.beginPath(); g.moveTo(480, 32); g.lineTo(480 + Math.cos(a) * 25, 32 + Math.sin(a) * 25); g.stroke(); }
  g.fillStyle = '#6aa04a'; g.beginPath(); g.arc(472, 26, 9, 0, 7); g.fill();
});
function setTile(geo, k) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (k + uv.getX(i) * 0.98 + 0.01) / FT); return geo; }
function makeFlowerTuft(k) {
  const gb = new GB(), lo = col('#ffffff').multiplyScalar(0.7), hi = col('#ffffff'), up = V(0, 1, 0);
  for (let i = 0; i < 2; i++) { const a = i * Math.PI / 2 + 0.4; gb.quad(V(0, 0.24, 0), V(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3), V(0, 0.24, 0), up, [lo, lo, hi, hi]); }
  return setTile(gb.build(), k);
}
function makeRosette() {
  const gb = new GB(), n = 7, c0 = col('#ffffff').multiplyScalar(0.75), c1 = col('#ffffff');
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 + R(-.25, .25), el = R(0.15, 0.45), L = R(0.32, 0.5);
    const dir = V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
    const side = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(L * 0.42);
    gb.quad(dir.clone().multiplyScalar(L / 2).add(V(0, 0.02, 0)), side, dir.clone().multiplyScalar(L / 2), V(0, 1, 0), [c0, c0, c1, c1]);
  }
  return setTile(gb.build(), 5);
}
function makeDeadLeaf() {
  const gb = new GB(), c = col('#ffffff');
  gb.quad(V(0, 0.012, 0), V(0.09, 0, 0), V(0, 0, 0.14), V(0, 1, 0), c);
  return setTile(gb.build(), 5);
}
// ── champignons : amanite (chapeau rouge à points blancs, anneau, bulbe), cèpe (pied ventru, chapeau brun), mycènes en touffe
const prep = (g, hex) => { colorize(g, col(hex)); if (g.index) g = g.toNonIndexed(); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; };
function makeMushroom(type) {
  const parts = [];
  if (type === 'amanite' || type === '#c23b2a') {
    parts.push(prep(lathe([[0, 0], [0.07, 0], [0.075, 0.03], [0.05, 0.065], [0.04, 0.2], [0.045, 0.24], [0, 0.245]], 10), '#f1ebdc'));
    parts.push(prep(lathe([[0.042, 0.19], [0.075, 0.16], [0.07, 0.15], [0.04, 0.17]], 10), '#e9e1cc'));               // anneau
    parts.push(prep(lathe([[0, 0.205], [0.14, 0.205], [0.16, 0.215], [0.15, 0.25], [0.11, 0.29], [0.06, 0.31], [0, 0.315]], 14), '#c8321f'));
    parts.push(prep(new THREE.CircleGeometry(0.14, 14).rotateX(Math.PI / 2).translate(0, 0.207, 0), '#efe2c4'));      // lamelles
    for (let k = 0; k < 9; k++) { const a = R(0, 6.28), d = R(0.02, 0.12), y = 0.315 - d * d * 4.5; parts.push(prep(new THREE.SphereGeometry(0.024, 5, 3).scale(1, 0.45, 1).translate(Math.cos(a) * d, y, Math.sin(a) * d), '#fbf7ee')); }
  } else if (type === 'cepe' || type === '#8a5c38') {
    parts.push(prep(lathe([[0, 0], [0.07, 0], [0.095, 0.05], [0.09, 0.11], [0.065, 0.18], [0.06, 0.2], [0, 0.205]], 10), '#e6d6b4'));
    parts.push(prep(new THREE.CircleGeometry(0.15, 14).rotateX(Math.PI / 2).translate(0, 0.19, 0), '#c9b25e'));      // tubes jaune-olive
    parts.push(prep(lathe([[0, 0.185], [0.15, 0.185], [0.17, 0.205], [0.16, 0.25], [0.11, 0.29], [0, 0.3]], 14), '#7a4524'));
    parts.push(prep(lathe([[0.14, 0.2], [0.168, 0.205], [0.16, 0.23]], 14), '#a8723e'));                             // bord plus clair
  } else {   // mycènes : touffe de petits chapeaux coniques sur pieds fins
    for (let k = 0; k < 6; k++) {
      const a = k * 1.05 + R(-0.3, 0.3), d = R(0.02, 0.09), x = Math.cos(a) * d, z = Math.sin(a) * d, h = R(0.12, 0.24), lean = R(-0.25, 0.25);
      const st = new THREE.CylinderGeometry(0.008, 0.011, h, 5).translate(0, h / 2, 0).rotateZ(lean).translate(x, 0, z);
      parts.push(prep(st, '#d9c9a8'));
      parts.push(prep(new THREE.ConeGeometry(0.035, 0.045, 10).translate(0, h + 0.012, 0).rotateZ(lean).translate(x, 0, z), k % 2 ? '#b98a56' : '#c99a62'));
    }
  }
  return mergeGeometries(parts);
}
// ── pissenlits : tige fine + tête en cartes croisées (aigrette blanche ou fleur jaune), dont une horizontale visible du dessus
const dandTex = canvasTex(128, 64, (g) => {
  const r = mulberry32(13);
  g.strokeStyle = 'rgba(255,255,255,0.95)'; g.fillStyle = '#fff';
  for (let k = 0; k < 70; k++) { const a = r() * 6.28, L = 24 + r() * 5; g.lineWidth = 0.8; g.beginPath(); g.moveTo(32, 32); g.lineTo(32 + Math.cos(a) * L, 32 + Math.sin(a) * L); g.stroke(); g.beginPath(); g.arc(32 + Math.cos(a) * L, 32 + Math.sin(a) * L, 1.6, 0, 7); g.fill(); }
  g.fillStyle = '#8a7a5a'; g.beginPath(); g.arc(32, 32, 3.5, 0, 7); g.fill();
  for (let layer = 0; layer < 3; layer++) for (let k = 0; k < 34; k++) {
    const a = k / 34 * 6.28 + layer * 0.09, L = 26 - layer * 7;
    g.fillStyle = ['#f2b51c', '#f8cc2c', '#ffe066'][layer]; leafShape(g, 96, 32, L, 2.4, a - Math.PI / 2);
  }
  g.fillStyle = '#e09a10'; g.beginPath(); g.arc(96, 32, 4, 0, 7); g.fill();
});
function makeDandelionHead(bloom) {
  const gb = new GB(), c = col('#ffffff'), sz = bloom ? 0.1 : 0.15, H = bloom ? 0.3 : 0.42;
  for (let i = 0; i < 2; i++) { const a = i * Math.PI / 2 + 0.3; gb.quad(V(0, H, 0), V(Math.cos(a) * sz, 0, Math.sin(a) * sz), V(0, sz, 0), V(0, 1, 0), c); }
  gb.quad(V(0, H + 0.01, 0), V(sz, 0, 0), V(0, 0, sz), V(0, 1, 0), c);
  const g = gb.build(), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, (bloom ? 0.5 : 0) + uv.getX(i) * 0.5);
  return g;
}
function makeDandelionStem(bloom) {
  const H = bloom ? 0.3 : 0.42;
  const st = new THREE.CylinderGeometry(0.008, 0.013, H, 5, 3); st.translate(0, H / 2, 0);
  const p = st.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + Math.sin(y / H * 1.6) * 0.03); }
  st.computeVertexNormals();
  return colorize(st, col('#6f9a3a'));
}
// ── tronc couché : écorce à sillons + mousse sur le dessus, cernes aux extrémités
const barkTex = canvasTex(64, 128, (g, w, h) => {
  const r = mulberry32(21);
  g.fillStyle = '#6b5038'; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 40; k++) { const x = r() * w, v = ['#4a3626', '#80644a', '#5a4430', '#927456'][r() * 4 | 0]; g.strokeStyle = v; g.lineWidth = 0.8 + r() * 2; g.beginPath(); let xx = x; g.moveTo(xx, 0); for (let y = 0; y <= h; y += 6) { xx += (r() - 0.5) * 1.6; g.lineTo(xx, y); } g.stroke(); }
  for (let k = 0; k < 14; k++) { g.fillStyle = '#3c2c20'; g.fillRect(r() * w, r() * h, 2 + r() * 6, 1 + r() * 2); }
});
barkTex.wrapS = barkTex.wrapT = THREE.RepeatWrapping; barkTex.repeat.set(3, 2);
const ringTex = canvasTex(64, 64, (g) => {
  g.fillStyle = '#c9a678'; g.fillRect(0, 0, 64, 64);
  for (let k = 3; k < 30; k += 2.6) { g.strokeStyle = k % 5.2 < 2.6 ? '#a8845a' : '#b8946a'; g.lineWidth = 1.2; g.beginPath(); g.arc(32 + Math.sin(k) * 0.8, 32, k, 0, 7); g.stroke(); }
  g.strokeStyle = '#5a4030'; g.lineWidth = 3; g.beginPath(); g.arc(32, 32, 30, 0, 7); g.stroke();
  g.strokeStyle = '#7a5a3e'; g.lineWidth = 1; g.beginPath(); g.moveTo(32, 32); g.lineTo(52, 18); g.stroke();
});
function makeLog() {
  const g = new THREE.CylinderGeometry(0.21, 0.27, 1, 12, 8);
  const p = g.attributes.position, o = R(0, 50), cols = new Float32Array(p.count * 3), moss = new THREE.Color(0.95, 1.7, 0.6), base = col('#ffffff');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
    const k = 1 + noise(a * 1.5 + o, y * 3) * 0.12;
    p.setXYZ(i, x * k + Math.sin(y * 2.4) * 0.03, y, z * k);
    // le tronc est couché par une rotation de 90° autour de z : le dessus du monde est le côté +x local
    const top = smooth(0.1, 0.35, (x / 0.25) * 1.2 - 0.3 + noise(a * 3 + o, y * 6) * 0.7);
    const c = base.clone().lerp(moss, top * 0.85);
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.computeVertexNormals();
  return g;
}
// ════════════════════════════════════════════════════════════════════
//  Matériaux
// ════════════════════════════════════════════════════════════════════
const ALPHA = 0.42;
const M = {
  leaves: patch(new THREE.MeshLambertMaterial({ map: leafTex, alphaTest: ALPHA, side: THREE.DoubleSide, vertexColors: true }), { wind: 0.011, flutter: true, fakeNormal: true, reveal: true, season: 'leaf' }),
  bush: patch(new THREE.MeshLambertMaterial({ map: leafTex, alphaTest: ALPHA, side: THREE.DoubleSide, vertexColors: true }), { wind: 0.03, flutter: true, fakeNormal: true, reveal: true, season: 'bush' }),
  bark: patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { wind: 0.011, reveal: true }),
  culm: patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { wind: 0.02, reveal: true }),
  cactus: patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { reveal: true }),
  far: patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { farHole: true, season: 'ground' }),
  birch: patch(new THREE.MeshLambertMaterial({ map: birchTex, vertexColors: true }), { wind: 0.011, reveal: true }),
  grass: patch(new THREE.MeshLambertMaterial({ map: grassTex, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true }), { wind: 0.12, fakeNormal: true, season: 'grass' }),
  fern: patch(new THREE.MeshLambertMaterial({ map: fernTex, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true }), { wind: 0.06, fakeNormal: true, reveal: true, season: 'grass' }),
  rock: patch(new THREE.MeshLambertMaterial({ color: 0x8c8c76, flatShading: true }), { reveal: true }),
  stone: patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { reveal: true, stone: true }),
  log: [patch(new THREE.MeshLambertMaterial({ map: barkTex, vertexColors: true }), { reveal: true }), patch(new THREE.MeshLambertMaterial({ map: ringTex }), { reveal: true }), patch(new THREE.MeshLambertMaterial({ map: ringTex }), { reveal: true })],
  dand: patch(new THREE.MeshLambertMaterial({ map: dandTex, alphaTest: 0.35, side: THREE.DoubleSide, emissive: 0x222218 }), { wind: 0.25, fakeNormal: true, season: 'flora' }),
  puff: patch(new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x555550 }), { weather: false }),
  flora: patch(new THREE.MeshLambertMaterial({ map: floraTex, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true }), { wind: 0.1, fakeNormal: true, season: 'flora' }),
  mush: patch(new THREE.MeshLambertMaterial({ vertexColors: true })),
};
M.willow = patch(new THREE.MeshLambertMaterial({ map: willowTex, alphaTest: 0.4, side: THREE.DoubleSide, vertexColors: true }), { wind: 0.006, flutter: 'weep', fakeNormal: true, reveal: true, season: 'leaf' });
M.bambooLeaf = patch(new THREE.MeshLambertMaterial({ map: bambooTex, alphaTest: ALPHA, side: THREE.DoubleSide, vertexColors: true }), { wind: 0.02, flutter: true, fakeNormal: true, reveal: true });
M.bambooLeaf.shadowSide = THREE.DoubleSide;
M.palm = patch(new THREE.MeshLambertMaterial({ map: palmTex, alphaTest: ALPHA, side: THREE.DoubleSide, vertexColors: true }), { wind: 0.012, flutter: true, fakeNormal: true, reveal: true });
M.palm.shadowSide = THREE.DoubleSide;
M.fernTree = patch(new THREE.MeshLambertMaterial({ map: fernTex, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true, color: 0x4f8a2c }), { wind: 0.03, flutter: true, fakeNormal: true, reveal: true });
M.fernTree.shadowSide = THREE.DoubleSide;
M.needles = patch(new THREE.MeshLambertMaterial({ map: needleTex, alphaTest: ALPHA, side: THREE.DoubleSide, vertexColors: true }), { wind: 0.008, flutter: true, fakeNormal: true, reveal: true });
M.water = patch(new THREE.MeshPhongMaterial({ color: 0x2a5a5c, specular: 0x5c5a52, shininess: 260, transparent: true, opacity: 1, depthWrite: false }), { water: true });
M.riverW = patch(new THREE.MeshPhongMaterial({ color: 0x2a5a5c, specular: 0x5c5a52, shininess: 260, transparent: true, opacity: 1, depthWrite: false }), { water: true });   // rubans des rivières (au-dessus du niveau de la mer)
M.riverW.defines = { RIBBON: '' };
M.coral = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { weather: false });
M.algae = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { wind: 0.09, fakeNormal: true, weather: false });
M.leaves.shadowSide = M.bush.shadowSide = M.needles.shadowSide = M.willow.shadowSide = THREE.DoubleSide;
const DM = {
  leaves: depthMat(leafTex, ALPHA, 0.011, true, true),
  bamboo: depthMat(bambooTex, ALPHA, 0.02, true),
  palm: depthMat(palmTex, ALPHA, 0.012, true),
  willow: depthMat(willowTex, 0.4, 0.006, 'weep', true),
  needles: depthMat(needleTex, ALPHA, 0.008, true),
  bush: depthMat(leafTex, ALPHA, 0.03, true),
  fern: depthMat(fernTex, 0.5, 0.06, false),
};

// ════════════════════════════════════════════════════════════════════
//  Génération du monde
// ════════════════════════════════════════════════════════════════════
let world = null, trees = [], treeGrid = new Map(), ground = null;
const CH = 32; // taille des chunks (culling)
const gk = (i, j) => (i + 1048576) * 2097152 + (j + 1048576);   // clé numérique de la grille des collisions (pas de chaîne à chaque test)
const key = (x, z) => gk(Math.floor(x / 4), Math.floor(z / 4));

function instanced(geo, mat, items, { cast = true, receive = true, depth = null, chunk = CH } = {}) {
  if (!items.length) return;
  if (!ASSETS) { const ix = items[0].x, iz = items[0].z, cs = chaletsAround(ix, iz); if (cs.length) items = items.filter(it => !cs.some(c => (it.x - c.x) ** 2 + (it.z - c.z) ** 2 < 15.2)); const ms = marksAround(ix, iz).filter(m => m.fr > 0); if (ms.length) items = items.filter(it => !ms.some(m => (m.holes && m.holes.some(h => Math.hypot(it.x - h.x, it.z - h.z) < 1.7)) || (m.vil ? Math.hypot(it.x - m.vil.x, it.z - m.vil.z) < m.vil.r + 0.3 || laneDist(m.vil, it.x, it.z) < 0.8 || m.vil.solid.some(([a, b, r]) => Math.hypot(it.x - a, it.z - b) < r) : m.path ? markDist(m, it.x, it.z) < m.fr : (it.x - m.ox) ** 2 + (it.z - m.oz) ** 2 < m.fr * m.fr))); items = items.filter(it => !riverBed(it.x, it.z, 0.2)); if (!items.length) return; }
  // regroupe par case pour profiter du frustum culling (planche d'assets seulement)
  const byChunk = new Map();
  for (const it of items) {
    const k = ASSETS ? `${Math.floor((it.x + HALF) / chunk)},${Math.floor((it.z + HALF) / chunk)}` : 0;   // monde : un seul lot par tronçon (le tronçon entier est déjà écarté hors champ)
    if (!byChunk.has(k)) byChunk.set(k, []); byChunk.get(k).push(it);
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
  for (const list of byChunk.values()) {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => {
      e.set(it.rx || 0, it.ry || 0, it.rz || 0); q.setFromEuler(e);
      s.set(it.s, it.sy ?? it.s, it.s); p.set(it.x, it.y, it.z);
      im.setMatrixAt(i, m4.compose(p, q, s));
      if (it.c) im.setColorAt(i, it.c);
    });
    im.castShadow = cast; im.receiveShadow = receive;
    if (mat === M.grass || mat === M.flora || mat === M.dand || mat === M.mush) im.layers.set(1);   // herbes et fleurs : pas dans les reflets
    if (depth) im.customDepthMaterial = depth;
    im.computeBoundingSphere();
    world.add(im);
  }
}

const _ga = new THREE.Color(), _gb = new THREE.Color();
function grassColorAt(x, z, d = 0, only = -1) {   // la couleur des touffes prolonge celle du sol, un peu plus claire
  const w = only >= 0 ? BIOMES.map((b, k) => +(k === only)) : biomeW(x, z), c = new THREE.Color(0, 0, 0);
  const t = clamp(0.5 + fbm(x * 0.06, z * 0.06, 2) * 0.8 + R(-0.25, 0.25));
  for (let k = 0; k < NB; k++) { const g = GROUND_PAL[BIOMES[k].id]; _ga.set(g.A).lerp(_gb.set(g.B), t); c.r += w[k] * _ga.r; c.g += w[k] * _ga.g; c.b += w[k] * _ga.b; }
  return c.multiplyScalar(R(1.05, 1.3) * (1 - d * 0.25));
}
const TREE_TABLE = {
  foret:   [['oak', 0.62], ['birch', 0.3], ['bush', 0.08]],
  pinede:  [['pine', 0.86], ['birch', 0.09], ['bush', 0.05]],
  prairie: [['oak', 0.7], ['bush', 0.3]],
  marais:  [['willow', 0.6], ['birch', 0.2], ['bush', 0.2]],
  bambou:  [['bamboo', 0.92], ['bush', 0.08]],
  savane:  [['acacia', 0.76], ['baobab', 0.12], ['bush', 0.12]],
  tropic:  [['jungle', 0.45], ['palm', 0.17], ['treefern', 0.25], ['bush', 0.13]],
  desert:  [['cactus', 0.5], ['sage', 0.35], ['deadtree', 0.15]],
  automne: [['red', 0.5], ['gold', 0.32], ['oak', 0.08], ['birch', 0.1]],
  lande:   [['pine', 0.35], ['heather', 0.35], ['gorse', 0.3]],
  montagne: [['fir', 0.86], ['pine', 0.08], ['birch', 0.06]],
  alpage:  [['fir', 0.55], ['larch', 0.27], ['bush', 0.18]],
  taiga:   [['fir', 0.34], ['larch', 0.3], ['birch', 0.26], ['heather', 0.1]],
  maquis:  [['maquis', 0.34], ['olive', 0.2], ['sage', 0.14], ['lavender', 0.12], ['cypress', 0.1], ['parasol', 0.1]],
  steppe:  [['sage', 0.4], ['gorse', 0.2], ['birch', 0.22], ['deadtree', 0.18]],
  littoral: [['parasol', 0.32], ['olive', 0.28], ['palm', 0.14], ['cypress', 0.16], ['maquis', 0.1]],
  mangrove: [['mangrove', 0.88], ['palm', 0.12]],
  badlands: [['sage', 0.4], ['deadtree', 0.25], ['cactus', 0.2], ['acacia', 0.15]],
  clairiere: [['oak', 0.55], ['birch', 0.25], ['bush', 0.2]],
};
const SHRUB = { foret: 'bush', pinede: 'bush', prairie: 'bush', marais: 'bush', automne: 'bush', lande: 'heather', littoral: 'lavender', montagne: 'bush', bambou: 'bush', desert: 'sage', savane: 'bush', tropic: 'bush', taiga: 'heather', maquis: 'maquis', steppe: 'sage', alpage: 'bush', mangrove: 'bush', badlands: 'sage', clairiere: 'bush' };
const SOFT = new Set(['bush', 'heather', 'gorse', 'lavender', 'maquis', 'sage']); // pas de collision
function rollKind(table) { let r = rnd(); for (const [k, p] of table) { r -= p; if (r <= 0) return k; } return table[0][0]; }

// ════════════════════════════════════════════════════════════════════
//  Monde infini : tronçons de 48 m générés autour du joueur, avec un hasard déterministe par tronçon
// ════════════════════════════════════════════════════════════════════
const LOAD_R = 2, DETAIL_R = 1, KEEP_R = 3;
const chunks = new Map();
let worldSeed = 1, P = null, worldRoot = null, worldReady = false;
const groundMeshes = [], bridges = [];
const crng = (cx, cz, salt) => mulberry32(hash3(cx, cz, salt * 7919 + worldSeed));
const AKc = CHK * CHK / (260 * 260) * 0.7;   // ×0,7 : moins d’éléments (0,85 jusqu'au 2026-11-30)   // les anciennes quantités étaient données pour 260 × 260 m

// matériaux d'un prototype d'arbre (servent aussi à cuire les imposteurs)
function protoMats(kind, pr) {
  const soft = SOFT.has(kind);
  return { trunk: pr.trunkMat || (pr.culm ? M.culm : pr.birch ? M.birch : M.bark),
    leaves: pr.leafMat || (pr.culm ? M.bambooLeaf : pr.willow ? M.willow : pr.needles ? M.needles : soft ? M.bush : M.leaves),
    depth: pr.leafDepth || (pr.culm ? DM.bamboo : pr.willow ? DM.willow : pr.needles ? DM.needles : soft ? DM.bush : DM.leaves) };
}
function buildPrototypes() {
  rnd = mulberry32(worldSeed + 99);
  const protos = { mangrove: [], larch: [], acacia: [], baobab: [], jungle: [], treefern: [], poplar: [], cactus: [], sage: [], deadtree: [], palm: [], bamboo: [], fir: [], firSnow: [], oak: [], red: [], gold: [], birch: [], bush: [], pine: [], willow: [], heather: [], gorse: [], parasol: [], olive: [], cypress: [], lavender: [], maquis: [] };
  const mk = (k, n, f) => { for (let i = 0; i < n; i++) protos[k].push(f(i)); };
  mk('oak', 4, () => makeOak(false)); mk('red', 3, () => makeOak(true)); mk('gold', 3, () => makeOak(false, PAL.gold));
  mk('birch', 3, makeBirch); mk('bush', 3, () => makeBush()); mk('pine', 4, makePine); mk('willow', 2, makeWillow);
  mk('heather', 3, () => makeBush(PAL.heather, 0.42, 0.55)); mk('gorse', 2, () => makeBush(PAL.gorse, 0.45, 0.75));
  mk('parasol', 3, makeParasol); mk('olive', 3, makeOlive); mk('cypress', 2, makeCypress);
  mk('lavender', 2, () => makeBush(PAL.lavender, 0.32, 0.5)); mk('maquis', 2, () => makeBush(PAL.maquis, 0.4, 0.8));
  mk('fir', 4, () => makeFir(false)); mk('larch', 3, () => makeFir(false, true)); mk('firSnow', 3, () => makeFir(true)); mk('bamboo', 5, makeBamboo);
  mk('cactus', 6, i => makeCactus(i)); mk('sage', 3, () => makeBush(PAL.sage, 0.34, 0.55)); mk('deadtree', 3, makeDeadTree); mk('palm', 3, makePalm);
  mk('acacia', 4, makeAcacia); mk('baobab', 2, makeBaobab); mk('jungle', 4, makeJungleTree); mk('treefern', 3, makeTreeFern); mk('poplar', 3, makePoplar); mk('mangrove', 4, makeMangrove);
  const RSH = ['boulder', 'slab', 'spire', 'round'];
  const rocks = [];
  for (let i = 0; i < 12; i++) rocks.push(makeRock(RSH[i % 4], i < 6));
  P = {
    protos, RSH, rocks,
    red: RSH.map(sh => makeRock(sh, false, false, false, true)), pale: RSH.map(sh => makeRock(sh, false, true)),
    mt: RSH.map(sh => makeRock(sh, false)), mtSnow: RSH.map(sh => makeRock(sh, false, false, true)),
    grass: makeGrass(), fern: makeFern(), flowers: [0, 1, 2, 3, 4].map(k => makeFlowerTuft(k)), rosette: makeRosette(), reeds: makeReeds(), lily: makeLily(),
    deadLeaf: makeDeadLeaf(), pebble: new THREE.DodecahedronGeometry(1, 0), mush: ['amanite', 'cepe', 'mycene'].map(t => makeMushroom(t)),
    dandStem: [makeDandelionStem(false), makeDandelionStem(true)], dandHead: [makeDandelionHead(false), makeDandelionHead(true)],
    log: makeLog(), mound: makeMound(),
    reef: { branch: [makeBranchCoral(), makeBranchCoral()], brain: makeBrainCoral(), fan: [makeFanCoral(), makeFanCoral()], tube: makeTubeSponge(),
      kelp: makeKelp(), grass: makeKelp(14, 0.18, 0.42, 0.028, '#2e5a2a', '#6aa040'), star: makeStarfish(), urchin: makeUrchin(), fish: makeFish() },
  };
}
// ── Fonds marins : coraux branchus, cerveaux, gorgones, éponges tubulaires, algues, herbiers, étoiles de mer, oursins, poissons
// (géométries claires : la couleur vient de chaque instance)
function makeBranchCoral() {
  const parts = [];
  const grow = (p, d, L, r, lvl) => {
    const e = p.clone().addScaledVector(d, L);
    parts.push(cylBetween(p, e, r, r * 0.72, col('#ffffff').multiplyScalar(0.62 + 0.13 * lvl), 5));
    if (lvl >= 2) return;
    for (let i = 0, n = 2 + (rnd() < 0.4 ? 1 : 0); i < n; i++) grow(e, d.clone().add(randUnit().multiplyScalar(0.75)).add(V(0, 0.4, 0)).normalize(), L * R(0.6, 0.85), r * 0.72, lvl + 1);
  };
  for (let i = 0; i < 4; i++) { const a = i / 4 * 6.28 + R(-.4, .4); grow(V(0, -0.05, 0), V(Math.cos(a) * 0.55, 1, Math.sin(a) * 0.55).normalize(), R(0.18, 0.28), 0.05, 0); }
  return mergeNI(parts);
}
function makeBrainCoral() {
  const g = new THREE.IcosahedronGeometry(0.3, 3), P = g.attributes.position, c = new Float32Array(P.count * 3), o = R(0, 50);
  for (let i = 0; i < P.count; i++) {
    let x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const ridge = Math.abs(Math.sin(noise(x * 4 + o, z * 4 + y * 3) * 9));
    const k = 1 + ridge * 0.06; x *= k; z *= k; y = (y < -0.05 ? -0.05 : y) * 0.7 * k;
    P.setXYZ(i, x, y, z); const v = 0.6 + ridge * 0.4; c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = v;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.computeVertexNormals(); return g;
}
function makeFanCoral() {   // gorgone : éventail plat de fines branches
  const parts = [];
  const grow = (p, a, L, r, lvl) => {
    const e = p.clone().add(V(Math.sin(a) * L, Math.cos(a) * L, 0));
    parts.push(cylBetween(p, e, r, r * 0.8, col('#ffffff').multiplyScalar(0.75 + 0.06 * lvl), 3));
    if (lvl >= 4) return;
    for (const s of [-1, 1]) grow(e, a + s * R(0.2, 0.45), L * R(0.7, 0.85), r * 0.8, lvl + 1);
  };
  grow(V(0, -0.05, 0), R(-0.15, 0.15), 0.22, 0.02, 0);
  return mergeNI(parts);
}
function makeTubeSponge() {
  const parts = [];
  for (let i = 0, n = 3 + (rnd() * 3 | 0); i < n; i++) {
    const a = R(0, 6.28), d = i ? R(0.06, 0.16) : 0, h = R(0.25, 0.6), r = R(0.045, 0.08), x = Math.cos(a) * d, z = Math.sin(a) * d;
    const t = new THREE.CylinderGeometry(r, r * 0.8, h, 8, 1, true); t.translate(x, h / 2 - 0.03, z); parts.push(colorize(t, col('#ffffff')));
    const cap = new THREE.CircleGeometry(r * 0.92, 8).rotateX(-Math.PI / 2); cap.translate(x, h - 0.08, z); parts.push(colorize(cap, col('#3a3030')));
  }
  return mergeNI(parts);
}
function makeKelp(blades = 6, hMin = 0.5, hMax = 1.6, w = 0.09, c0 = '#3a4a1c', c1 = '#8a9a3a') {   // rubans verticaux ondulés
  const pos = [], cl = [], A = col(c0), B = col(c1);
  for (let b = 0; b < blades; b++) {
    const a = R(0, 6.28), d = R(0, 0.18), bx = Math.cos(a) * d, bz = Math.sin(a) * d, H = R(hMin, hMax), ry = R(0, 6.28), lean = R(-0.25, 0.25), N = 6;
    const pt = (t, s) => { const y = t * H, off = Math.sin(t * 5 + b) * 0.06 + lean * t * t; const ww = w * (0.5 + Math.sin(Math.PI * Math.min(1, t * 1.3)) * 0.7) * s; return [bx + Math.cos(ry) * ww + Math.sin(ry) * off, y, bz - Math.sin(ry) * ww + Math.cos(ry) * off]; };
    for (let i = 0; i < N; i++) {
      const t0 = i / N, t1 = (i + 1) / N, q = [pt(t0, -1), pt(t0, 1), pt(t1, -1), pt(t1, 1)], c = [A.clone().lerp(B, t0), A.clone().lerp(B, t1)];
      for (const [k, ci] of [[0, 0], [1, 0], [2, 1], [1, 0], [3, 1], [2, 1]]) { pos.push(...q[k]); cl.push(c[ci].r, c[ci].g, c[ci].b); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.computeVertexNormals(); return g;
}
function makeStarfish() {
  const sh = new THREE.Shape();
  for (let i = 0; i <= 10; i++) { const a = i / 10 * 6.283, r = i % 2 ? 0.045 : 0.13; i ? sh.lineTo(Math.sin(a) * r, Math.cos(a) * r) : sh.moveTo(0, r); }
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1 }).rotateX(-Math.PI / 2);
  return colorize(g, col('#ffffff'));
}
function makeUrchin() {
  const parts = [colorize(new THREE.SphereGeometry(0.06, 8, 6).scale(1, 0.7, 1), col('#ffffff'))];
  for (let i = 0; i < 18; i++) { const d = randUnit(); if (d.y < -0.2) d.y = -d.y; parts.push(cylBetween(d.clone().multiplyScalar(0.04), d.clone().multiplyScalar(0.13), 0.008, 0.001, col('#ffffff'), 3)); }
  return mergeNI(parts);
}
function makeFish() {   // poisson : corps fuselé (vers +z) et queue
  const body = new THREE.SphereGeometry(0.05, 7, 5).scale(0.42, 0.75, 1.6), tail = new THREE.ConeGeometry(0.035, 0.07, 4).rotateX(Math.PI / 2).scale(0.3, 1, 1);
  tail.translate(0, 0, -0.1);
  return mergeNI([colorize(body, col('#ffffff')), colorize(tail, col('#ffffff').multiplyScalar(0.8))]);
}
const CORAL_C = ['#ff7f6a', '#ff9fb2', '#c58aff', '#ffd36a', '#6ad6d0', '#ff6f91', '#f2a65a'].map(col);
const fishSchools = [];
const FISH_PALS = [['#ffd34a'], ['#4ad0ff'], ['#ff7a3a'], ['#f4f0e8'], ['#8ad04a'], ['#c8d4dc'], ['#3a5a8e'], ['#e85a8a'], ['#9a6ae0'],
  ['#ffd34a', '#2a3a6e'], ['#ff7a3a', '#f4f0e8'], ['#4ad0ff', '#ffd34a'], ['#e8443a', '#f4f0e8', '#1e2a3a'],
  Object.assign(['#4ad0ff', '#9a6ae0'], { mode: 'grad' }), Object.assign(['#ffd34a', '#ff5a3a'], { mode: 'grad' }), Object.assign(['#c8d4dc', '#3a5a8e'], { mode: 'grad' })];
function updateFish(t) {
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler();
  for (let k = fishSchools.length - 1; k >= 0; k--) {
    const f = fishSchools[k]; let o = f.im; while (o.parent) o = o.parent;
    if (o !== scene) { if (f.on || (f.w = (f.w || 0) + 1) > 900) fishSchools.splice(k, 1); continue; }   // pas encore accroché (tronçon en construction) : on attend ; détaché après coup : on l'oublie
    f.on = true;
    for (let i = 0; i < f.n; i++) {
      const a = t * f.sp + i * 0.42 + Math.sin(t * 0.7 + i) * 0.15, rr = f.r * (0.75 + 0.25 * Math.sin(i * 1.7 + t * 0.4));
      _p.set(f.x + Math.cos(a) * rr, f.y + Math.sin(t * 1.3 + i * 2.1) * 0.08 + (i % 3) * 0.07, f.z + Math.sin(a) * rr * 0.7);
      const vx = -Math.sin(a) * Math.sign(f.sp), vz = Math.cos(a) * 0.7 * Math.sign(f.sp);
      _q.setFromEuler(_e.set(0, Math.atan2(vx, vz), Math.sin(t * 9 + i) * 0.15));
      f.im.setMatrixAt(i, _m.compose(_p, _q, _s.setScalar(f.s || 1)));
    }
    f.im.instanceMatrix.needsUpdate = true;
  }
}
// ── sites déterministes, connus avant la génération du tronçon (et de ses voisins)
const siteCache = new Map();
function cachedSites(kind, cx, cz, f) { const k = kind + ckey(cx, cz); let v = siteCache.get(k); if (!v) { v = f(cx, cz); siteCache.set(k, v); if (siteCache.size > 900) siteCache.delete(siteCache.keys().next().value); } return v; }
function chaletSites(cx, cz) {
  return cachedSites('c', cx, cz, (cx, cz) => {
    const out = [], r = crng(cx, cz, 3), z0 = cz * CHK, x0 = cx * CHK;
    const lone = r() <= 0.32;   // un chalet isolé au bord du sentier, une fois sur trois
    for (let t = 0; t < 6 && lone && !out.length; t++) {
      const z = z0 + 6 + r() * (CHK - 12), side = r() < 0.5 ? -1 : 1, x = pathX(z) + side * (7 + r() * 3);
      if (x < x0 + 5 || x > x0 + CHK - 5) continue;
      const w = biomeW(x, z); if (nearRiver(x, z, 12) || w[BI.marais] > 0.25 || w[BI.desert] > 0.2 || w[BI.littoral] > 0.25 || w[BI.mangrove] > 0.15 || w[BI.bambou] > 0.4 || w[BI.tropic] > 0.4) continue;
      const hs = [[0, 0], [3, 3], [-3, 3], [3, -3], [-3, -3]].map(([a, b]) => height(x + a, z + b));
      if (Math.min(...hs) < WL + 1 || Math.max(...hs) - Math.min(...hs) > 0.9 || Math.max(...hs) > TREELINE) continue;
      if (Math.hypot(x - clearing.x, z - clearing.y) < 14) continue;
      if (marksAround(x, z).some(m => Math.hypot(x - m.ox, z - m.oz) < m.cr + 10)) continue;
      out.push({ x, z, y: hs.reduce((a, b) => a + b) / 5, ry: side * Math.PI / 2, side, vi: (r() * 3) | 0 });
    }
    // maisons des villages (voir 12f-village.js) dont le centre tombe dans ce tronçon
    for (const m of marksAround(x0 + CHK / 2, z0 + CHK / 2)) if (m.vil) for (const hs of m.vil.houses) if (Math.floor(hs.x / CHK) === cx && Math.floor(hs.z / CHK) === cz) out.push(hs);
    return out;
  });
}
// arbres principaux d'un tronçon (servent aussi à l'ombre portée au sol des tronçons voisins)
function treeSites(cx, cz) {
  return cachedSites('t', cx, cz, (cx, cz) => {
    const out = [], r = crng(cx, cz, 1), cell = 3, x0 = cx * CHK, z0 = cz * CHK;
    const save = rnd; rnd = r;
    for (let gx = 0; gx < CHK; gx += cell) for (let gz = 0; gz < CHK; gz += cell) {
      const x = x0 + gx + r() * cell, z = z0 + gz + r() * cell, h = height(x, z), d = forestDensity(x, z, h);
      if (r() > d * 0.64) continue;   // 0,8 jusqu'au 2026-11-30 : ~20 % d'arbres en moins (même tirage : les arbres restants ne bougent pas)
      const bi = pickBiome(x, z), bid = BIOMES[bi].id;
      let kind = rollKind(TREE_TABLE[bid]);
      if (kind === 'fir' && h > TREELINE - 0.9 + noise(x * 0.1, z * 0.1) * 0.6) kind = 'firSnow';
      if (bid === 'foret') kind = birchness(x, z) > 0.22 && r() < 0.8 ? 'birch' : kind === 'birch' ? 'oak' : kind;
      if (d < 0.45 && r() < 0.35 && !SOFT.has(kind)) kind = SHRUB[bid];
      out.push({ kind, x, z, h, s: R(0.8, SOFT.has(kind) ? 1.3 : 1.25), vi: r(), ry: R(0, 6.28) });
    }
    rnd = save; return out;
  });
}
function addCollider(ch, x, z, r) { const k = key(x, z); if (!treeGrid.has(k)) treeGrid.set(k, []); treeGrid.get(k).push({ x, z, r, ck: ch.key }); ch.colKeys.add(k); }

// population d'un tronçon, découpée en étapes (générateur) pour ne jamais bloquer une image
function* populateChunk(ch) {
  const { cx, cz } = ch, x0 = cx * CHK, z0 = cz * CHK;
  const RX = () => x0 + rnd() * CHK, RZ = () => z0 + rnd() * CHK, Nn = n => Math.round(n * AKc);
  const stage = salt => { rnd = crng(cx, cz, salt); world = ch.group; };
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) yield* warmCaches(cx + i, cz + j);
  yield;
  // ── arbres et arbustes
  stage(2);
  const protos = P.protos, place = Object.fromEntries(Object.keys(protos).map(k => [k, protos[k].map(() => [])]));
  const tint = () => new THREE.Color(R(0.85, 1.12), R(0.9, 1.1), R(0.8, 1.05));
  const trees = [];
  const addTree = (kind, x, z, h, sMin, sMax, viF, ryF) => {
    if (riverBed(x, z, 1.4)) return;
    const vi = Math.min(protos[kind].length - 1, ((viF ?? rnd()) * protos[kind].length) | 0), pr = protos[kind][vi], s = R(sMin, sMax);
    const t = { x, z, y: h, s, ry: ryF ?? R(0, 6.28), c: tint(), r: pr.r * s, ao: pr.ao * s, kind };
    place[kind][vi].push(t); trees.push(t);
    if (!SOFT.has(kind)) addCollider(ch, x, z, t.r);
  };
  const ts = treeSites(cx, cz); yield; stage(2);
  for (const t of ts) addTree(t.kind, t.x, t.z, t.h, t.s, t.s, t.vi, t.ry);
  for (let i = 0; i < Nn(2800); i++) {
    const x = RX(), z = RZ(), h = height(x, z), d = forestDensity(x, z, h);
    if (h < WL + 0.2 || d < 0.12 || d > 0.75 || rnd() > 0.55) continue;
    addTree(SHRUB[BIOMES[pickBiome(x, z)].id], x, z, h, 0.6, 1.2);
  }
  for (let i = 0; i < Nn(9000); i++) {
    const x = RX(), z = RZ(), wl = biomeW(x, z)[BI.lande];
    if (wl < 0.15 || rnd() > wl * 0.7 || pathDist(x, z) < 2) continue;
    if (fbm(x * 0.09 + 700, z * 0.09, 2) < -0.05) continue;
    const h = height(x, z); if (h < WL + 0.2) continue;
    addTree(rnd() < 0.72 ? 'heather' : 'gorse', x, z, h, 0.7, 1.5);
  }
  for (let i = 0; i < Nn(3000); i++) {   // pins penchés au-dessus des criques
    const x = RX(), z = RZ(), ws = biomeW(x, z)[BI.littoral]; if (ws < 0.2) continue;
    const t = coastT(x, z); if (t < -0.32 || t > -0.1 || rnd() > 0.12 || pathDist(x, z) < 3) continue;
    const h = height(x, z); if (h < WL + 0.4) continue;
    addTree('parasol', x, z, h, 0.8, 1.15);
  }
  for (let i = 0; i < Nn(6000); i++) {
    const x = RX(), z = RZ(), ws = biomeW(x, z)[BI.littoral];
    if (ws < 0.15 || rnd() > ws * 0.8 || pathDist(x, z) < 2) continue;
    if (fbm(x * 0.07 + 611, z * 0.07, 2) < 0.05) continue;
    const h = height(x, z); if (h < WL + 1.0) continue;
    addTree(rnd() < 0.7 ? 'lavender' : 'maquis', x, z, h, 0.7, 1.4);
  }
  for (let i = 0; i < Nn(9000); i++) {   // peupliers en cordon sur les berges
    const x = RX(), z = RZ(), r = riverAt(x, z);
    if (!r || r.fade < 0.6 || r.d < r.w + 1.2 || r.d > r.w + 5 || rnd() > 0.35 || pathDist(x, z) < 3) continue;
    const h = height(x, z); if (h < WL + 0.3 || h > TREELINE) continue;
    if (biomeW(x, z)[BI.desert] > 0.4) addTree('palm', x, z, h, 0.8, 1.1); else addTree('poplar', x, z, h, 0.85, 1.2);
  }
  for (let i = 0; i < Nn(5000); i++) {   // cocotiers sur les îlots
    const x = RX(), z = RZ(); if (biomeW(x, z)[BI.littoral] < 0.5 || isletK(x, z) < 0.76 || rnd() > 0.3) continue;
    const h = height(x, z); if (h < WL + 0.3 || pathDist(x, z) < 2) continue;
    addTree('palm', x, z, h, 0.8, 1.15);
  }
  for (let i = 0; i < Nn(6000); i++) {   // palmiers autour des points d'eau du désert
    const x = RX(), z = RZ(); if (biomeW(x, z)[BI.desert] < 0.3) continue;
    const h = height(x, z); if (h < WL + 0.15 || h > WL + 1.6 || rnd() > 0.5) continue;
    addTree('palm', x, z, h, 0.85, 1.2);
  }
  yield; world = ch.group;
  let nk = 0;
  for (const kind in protos) for (const [i, pr] of protos[kind].entries()) {
    const items = place[kind][i]; if (!items.length) continue;
    if (overBudget()) { yield; world = ch.group; }
    const pm = protoMats(kind, pr);
    if (pr.trunk) instanced(pr.trunk, pm.trunk, items, { chunk: 24 });
    if (!pr.leaves) continue;
    instanced(pr.leaves, pm.leaves, items, { depth: pm.depth, cast: !['heather', 'gorse', 'lavender', 'sage'].includes(kind), chunk: 24 });
  }
  ch.trees = trees;
  yield;
  // ── sol peint (et ombre au pied des arbres, y compris ceux des voisins)
  const gm = yield* buildGroundChunk(cx, cz);
  ch.group.add(gm); groundMeshes.push(gm); ch.ground = gm;
  yield;
  // ── rochers, troncs, termitières, chalets, pont, barques
  stage(4);
  const addRockTo = (sets, protosR, x, z, s, vi, sink = 0.08) => {
    const pr = protosR[vi], h = height(x, z); if (h < WL - 0.6 || markClear(x, z) < 0.6 || (s > 0.6 && riverBed(x, z, 0.3))) return;
    if (s > 1.1 && pathDist(x, z) < 2.3 + s * pr.foot * 0.75) return;   // un gros rocher (qui bloque) ne mord jamais sur le sentier
    let hb = h; if (s > 0.5) { const rr = s * (pr.foot || 0.8) * 0.6; for (let q = 0; q < 6; q++) { const a = q / 6 * 6.283; hb = Math.min(hb, height(x + Math.cos(a) * rr, z + Math.sin(a) * rr)); } }   // pente : il s'appuie sur le point le plus bas
    sets[vi].push({ x, z, y: Math.max(hb, h - s * 0.5) + pr.base * s - sink * s, s, ry: R(0, 6.28), rx: R(-0.08, 0.08), rz: R(-0.08, 0.08), c: new THREE.Color(R(.9, 1.06), R(.92, 1.05), R(.9, 1.04)) });
    if (s > 1.1 && h > WL - 0.3) addCollider(ch, x, z, s * pr.foot * 0.75);
  };
  const rockSets = P.rocks.map(() => []), redSets = P.red.map(() => []), paleSets = P.pale.map(() => []), mtSets = P.mt.map(() => []), mtSnowSets = P.mtSnow.map(() => []);
  const pickRock = (mossy, shape) => { const cand = P.rocks.map((r, i) => i).filter(i => (i < 6) === mossy && (!shape || P.RSH[i % 4] === shape)); return cand[(rnd() * cand.length) | 0]; };
  for (let i = 0; i < Nn(2600); i++) {
    const x = RX(), z = RZ(), w = biomeW(x, z), wl = w[BI.lande] + w[BI.pinede] * 0.3 + w[BI.steppe] * 0.55 + w[BI.taiga] * 0.35 + w[BI.alpage] * 0.3;
    if (rnd() > 0.12 + wl * 0.9 || pathDist(x, z) < 1.6) continue;
    const mossy = w[BI.lande] < 0.45 && w[BI.steppe] < 0.35 && rnd() < 0.9, big = rnd() < 0.08 + wl * 0.25, sc = R(0.25, 0.85) * (big ? R(2, 3.2) : 1);
    addRockTo(rockSets, P.rocks, x, z, sc, pickRock(mossy), 0.06);
    if (big) for (let k = 0, n = 2 + (rnd() * 4 | 0); k < n; k++) { const a = R(0, 6.28), d = sc * R(0.9, 1.6); addRockTo(rockSets, P.rocks, x + Math.cos(a) * d, z + Math.sin(a) * d, R(0.2, 0.5), pickRock(mossy), 0.06); }
  }
  for (let i = 0; i < Nn(900); i++) {   // chaos rocheux de la lande
    const x = RX(), z = RZ(); if (biomeW(x, z)[BI.lande] < 0.4 || rnd() > 0.09 || pathDist(x, z) < 4) continue;
    const sc = R(2.2, 3.6); addRockTo(rockSets, P.rocks, x, z, sc, pickRock(false, rnd() < 0.5 ? 'spire' : 'boulder'), 0.06);
    for (let k = 0, n = 2 + (rnd() * 3 | 0); k < n; k++) { const a = R(0, 6.28), d = sc * R(0.8, 1.3); addRockTo(rockSets, P.rocks, x + Math.cos(a) * d, z + Math.sin(a) * d, sc * R(0.4, 0.75), pickRock(false, rnd() < 0.6 ? 'slab' : 'boulder'), 0.06); }
  }
  for (let i = 0; i < Nn(4000); i++) {   // grès rouge du désert
    const x = RX(), z = RZ(), wr = biomeW(x, z)[BI.desert] + biomeW(x, z)[BI.badlands]; if (wr < 0.3 || rnd() > 0.25 || pathDist(x, z) < 2) continue;
    const bt = butte(x, z); addRockTo(redSets, P.red, x, z, R(0.3, 1.0) * (rnd() < 0.1 + (bt > 0.05 && bt < 0.95 ? 0.4 : 0) ? R(1.6, 3) : 1), rnd() * 4 | 0, 0.12);
  }
  for (let i = 0; i < Nn(5000); i++) {   // garrigue : calcaire blanc affleurant, dalles et blocs
    const x = RX(), z = RZ(), wm = biomeW(x, z)[BI.maquis]; if (wm < 0.35 || rnd() > wm * 0.3 || pathDist(x, z) < 2) continue;
    if (fbm(x * 0.05 + 90, z * 0.05 - 31, 2) < -0.05) continue;
    addRockTo(paleSets, P.pale, x, z, R(0.3, 0.9) * (rnd() < 0.08 ? R(1.5, 2.4) : 1), rnd() < 0.5 ? 1 : rnd() * 4 | 0, 0.2);
  }
  for (let i = 0; i < Nn(9000); i++) {   // calcaire blanc des pointes rocheuses
    const x = RX(), z = RZ(); if (biomeW(x, z)[BI.littoral] < 0.15) continue;
    const t = coastT(x, z), bc = beachiness(x, z), point = smooth(0.05, -0.25, bc) * smooth(-0.3, -0.12, t) * smooth(0.14, 0.02, t);
    if (rnd() > 0.01 + point * 0.5 || pathDist(x, z) < 2) continue;
    addRockTo(paleSets, P.pale, x, z, R(0.4, 1.2) * (rnd() < point * 0.3 ? R(1.6, 2.6) : 1), point > 0.3 && rnd() < 0.65 ? 1 : rnd() * 4 | 0, 0.18);
  }
  for (let i = 0; i < Nn(14000); i++) {   // éboulis et blocs enneigés
    const x = RX(), z = RZ(); if (biomeW(x, z)[BI.montagne] < 0.2) continue;
    const h = height(x, z); if (h < TREELINE - 1.5 || rnd() > 0.11 || pathDist(x, z) < 2) continue;
    const snowy = h > SNOWLINE - 0.5 + noise(x * 0.2, z * 0.2);
    addRockTo(snowy ? mtSnowSets : mtSets, snowy ? P.mtSnow : P.mt, x, z, R(0.3, 1.0) * (rnd() < 0.12 ? R(1.8, 3.2) : 1), rnd() * 4 | 0, 0.12);
  }
  const putRocks = (protosR, sets) => protosR.forEach((r, i) => {
    const big = sets[i].filter(it => it.s > 0.6), small = sets[i].filter(it => it.s <= 0.6);
    if (big.length) instanced(r.geo, M.stone, big); if (small.length) instanced(r.geo, M.stone, small, { cast: false });
  });
  yield; world = ch.group;
  putRocks(P.rocks, rockSets); putRocks(P.red, redSets); yield; world = ch.group; putRocks(P.pale, paleSets); putRocks(P.mt, mtSets); putRocks(P.mtSnow, mtSnowSets);
  yield; stage(4.5);
  const logs = [], mounds = [];
  for (let i = 0; i < Nn(200); i++) {
    const x = RX(), z = RZ(), h = height(x, z);
    if (forestDensity(x, z, h) < 0.4 || pathDist(x, z) < 3) continue;
    logs.push({ x, z, y: h + 0.16, s: R(0.9, 1.2), sy: R(2.5, 4.5), rz: Math.PI / 2, ry: R(0, 6.28), rx: 0, c: new THREE.Color().setScalar(R(0.85, 1.1)) });
  }
  for (let i = 0; i < Nn(2500); i++) {
    const x = RX(), z = RZ(); if (biomeW(x, z)[BI.savane] < 0.4 || rnd() > 0.06 || pathDist(x, z) < 3 || markClear(x, z) < 1) continue;
    const sc = R(0.6, 1.3); mounds.push({ x, z, y: height(x, z) - 0.1, s: sc, sy: sc * R(1.2, 2.2), ry: R(0, 6.28), c: new THREE.Color().setScalar(R(0.85, 1.05)) });
    addCollider(ch, x, z, sc * 0.5);
  }
  instanced(P.log, M.log, logs); instanced(P.mound, M.mush, mounds);
  ch.chalets = chaletSites(cx, cz);
  for (const c of ch.chalets) {
    const g = makeChalet(c.vi); g.position.set(c.x, c.y, c.z); g.rotation.y = c.ry; ch.group.add(g); addSmoke(g); ch.smoke = (ch.smoke || []).concat([smokes[smokes.length - 1]]);
    registerHome(c, g, ch.key);   // murs, porte et meubles : voir homeBlocked
    yield; world = ch.group;
  }
  buildBridgeIn(ch); buildRiverIn(ch); yield;
  stage(5);
  ch.signs = [];
  for (let gx = x0 + 2; gx < x0 + CHK && ch.signs.length < 2; gx += 2.5) for (let gz = z0 + 2; gz < z0 + CHK && ch.signs.length < 2; gz += 2.5) {
    let n = 0; const t0 = Math.abs(gx - pathX(gz)) < 1.4 ? 1 : 0; n += t0;
    if (ridgeMaskRaw(gx, gz) > 0.5) continue;
    for (let i = 1; i <= 2; i++) { if (!trailOn(i, gx, gz)) continue; const f = trailF(i, gx, gz); if (Math.abs(f) < 0.012) n++; }
    if (n < 2 || height(gx, gz) < WL + 0.3 || ch.signs.some(s => Math.hypot(s[0] - gx, s[1] - gz) < 14)) continue;
    const a = rnd() * 6.28, sx = gx + Math.cos(a) * 2.6, sz = gz + Math.sin(a) * 2.6;
    const sg = makeSignpost(); sg.position.set(sx, height(sx, sz), sz); sg.rotation.y = R(0, 6.28); ch.group.add(sg); addCollider(ch, sx, sz, 0.3);
    ch.signs.push([gx, gz]);
  }
  ch.boats = [];
  if (rnd() < 0.85) for (let t = 0; t < 200 && !ch.boats.length; t++) {
    const x = RX(), z = RZ(), d = WL - height(x, z);
    if (d < 0.4 || d > 2.6 || nearRiver(x, z, 3)) continue;
    // une rive à moins de 4 m : l'avant regarde vers le large
    let sx = 0, sz = 0, nLand = 0;
    for (let a = 0; a < 6.28; a += 0.785) for (const rr of [4, 8]) { const hx = x + Math.cos(a) * rr, hz = z + Math.sin(a) * rr; if (height(hx, hz) > WL + 0.1) { sx += Math.cos(a); sz += Math.sin(a); nLand++; break; } }
    if (!nLand || nLand > 6) continue;
    // type d'embarcation : voilier en eau profonde, barque ou paddle près du bord
    const kr = rnd(), kind = d > 1.1 && kr < 0.45 ? 'sail' : kr < 0.75 ? 'row' : 'sup';
    const b = BOAT_MAKERS[kind]((cx * 7 + cz) & 7); b.position.set(x, WL, z); b.rotation.y = Math.atan2(sx, sz) + R(-0.3, 0.3);   // -z (avant) opposé à la rive
    ch.group.add(b); boats.push(b); ch.boats.push(b);
  }
  yield; world = ch.group; stage(7);
  yield* placeMarks(ch);
  ch.state = 'ready';
}
// petite végétation : seulement pour les tronçons proches du joueur, retirée quand on s'éloigne
function* populateDetail(ch) {
  const { cx, cz } = ch, x0 = cx * CHK, z0 = cz * CHK, g = new THREE.Group();
  const RX = () => x0 + rnd() * CHK, RZ = () => z0 + rnd() * CHK, Nn = n => Math.round(n * AKc);
  const crngD = crng(cx, cz, 6); rnd = crngD; world = g;
  const grass = [], ferns = [];
  for (let i = 0; i < Nn(120000); i++) {
    const x = RX(), z = RZ(), w = biomeW(x, z);
    let gmx = 0; for (let k = 0; k < NB; k++) gmx += w[k] * BIOMES[k].grass;
    if (rnd() * 2 > gmx) continue;
    const h = height(x, z); if (h < WL + 0.05 || onBeach(x, z, h) || h > SNOWLINE - 0.5 || (h > TREELINE + 1 && rnd() < 0.6)) continue;
    const pd = pathDist(x, z), d = forestDensity(x, z, h), cl = fbm(x * 0.12, z * 0.12, 2);
    if (pd < 1.8 * (0.2 + 0.8 * pathVis(x, z)) || litter(x, z) > 0.38) continue;   // l'herbe reprend sur le sentier quand il s'efface
    if (cl < -0.2 + d * 0.25 - w[BI.prairie] * 0.4) continue;
    const tall = 1 + w[BI.alpage] * 0.4 + w[BI.prairie] * 0.9 + w[BI.marais] * 0.5 + w[BI.savane] * 1.6 + w[BI.steppe] * 1.3 + w[BI.maquis] * 0.2;
    grass.push({ x, z, y: h - 0.03, s: R(0.8, 1.5), sy: R(0.7, 1.5) * tall, ry: R(0, 3.14), c: grassColorAt(x, z, d) });
    if (i % 900 === 899) { yield; rnd = crngD; world = g; }
  }
  for (let i = 0; i < Nn(9000); i++) {
    const x = RX(), z = RZ(), h = height(x, z), d = forestDensity(x, z, h), w = biomeW(x, z);
    if (d < 0.5 || rnd() > d - 0.2 - w[BI.lande] - w[BI.automne] * 0.5 || pathDist(x, z) < 2.2 || h > TREELINE + 0.5) continue;
    ferns.push({ x, z, y: h, s: R(0.8, 1.5), ry: R(0, 6.28), c: col('#4f8a2c').lerp(col('#86b043'), rnd()) });
  }
  instanced(P.grass, M.grass, grass, { cast: false }); instanced(P.fern, M.fern, ferns, { cast: false });
  yield;
  const crngF = crng(cx, cz, 7); rnd = crngF; world = g;
  const FL = [{ k: 0, off: 0, open: true }, { k: 1, off: 37, open: true }, { k: 2, off: 71, open: false }, { k: 3, off: 113, open: true }, { k: 4, off: 157, open: true }];
  const flowerSets = FL.map(() => []);
  for (let i = 0; i < Nn(90000); i++) {
    const x = RX(), z = RZ(), fm = bMix(x, z, 'flowers');
    if (rnd() * 3.2 > fm) continue;
    const h = height(x, z); if (h < WL + 0.1 || onBeach(x, z, h) || h > SNOWLINE - 1 || (h > TREELINE + 2 && rnd() < 0.6)) continue;
    const d = forestDensity(x, z, h);
    if (pathDist(x, z) < 1.7 * pathVis(x, z) || litter(x, z) > 0.34) continue;
    let best = -1, bf = 0.08;
    const alp = biomeW(x, z)[BI.alpage] > 0.35;
    for (const f of FL) { if (f.open || alp ? d > 0.5 : (d < 0.25 || d > 0.85)) continue; const v = fbm(x * 0.07 + f.off, z * 0.07 - f.off, 2); if (v > bf) { bf = v; best = f.k; } }
    if (best < 0 || rnd() > (bf - 0.04) * 3.5) continue;
    const wv = R(0.9, 1.1); flowerSets[best].push({ x, z, y: h - 0.02, s: R(1.1, 1.8), ry: R(0, 6.28), c: new THREE.Color(wv, wv, wv) });
    if (i % 900 === 899) { yield; rnd = crngF; world = g; }
  }
  FL.forEach(f => instanced(P.flowers[f.k], M.flora, flowerSets[f.k], { cast: false }));
  const rosettes = [], ears = [], rc = [col('#5f9b3a'), col('#7cab42'), col('#4b8034'), col('#93ba4c'), col('#6a8f3a')];
  for (let i = 0; i < Nn(18000); i++) {
    const x = RX(), z = RZ(), h = height(x, z);
    if (h < WL + 0.05 || onBeach(x, z, h) || h > SNOWLINE - 1 || biomeW(x, z)[BI.desert] > 0.3 || pathDist(x, z) < 1.5 || rnd() > 0.35 + fbm(x * 0.1 + 200, z * 0.1, 2)) continue;
    rosettes.push({ x, z, y: h, s: R(0.7, 1.5), ry: R(0, 6.28), c: rc[rnd() * 5 | 0].clone().multiplyScalar(R(0.85, 1.1) * (1 - forestDensity(x, z, h) * 0.15)) });
  }
  for (let i = 0; i < Nn(9000); i++) {
    const x = RX(), z = RZ(); if (biomeW(x, z)[BI.tropic] < 0.35 || rnd() > 0.5 || pathDist(x, z) < 2) continue;
    const h = height(x, z); if (h < WL + 0.1) continue;
    ears.push({ x, z, y: h, s: R(2.2, 3.6), ry: R(0, 6.28), c: col(['#2e6a2a', '#3e7e30', '#4e8a34'][rnd() * 3 | 0]) });
  }
  instanced(P.rosette, M.flora, rosettes, { cast: false }); instanced(P.rosette, M.flora, ears);
  yield;
  const crngL = crng(cx, cz, 8); rnd = crngL; world = g;
  const reeds = [], lilies = [], deadLeaves = [], pebbles = [], puffs = [], mush = [[], [], []];
  for (let i = 0; i < Nn(40000); i++) {
    const x = RX(), z = RZ(), h = height(x, z);
    if (h > WL + 0.45 || h < WL - 0.4 || biomeW(x, z)[BI.littoral] > 0.12) continue;
    if (rnd() > 0.55 || fbm(x * 0.12 + 900, z * 0.12, 2) < -0.1) continue;
    reeds.push({ x, z, y: h - 0.05, s: R(0.8, 1.3), sy: R(0.8, 1.5), ry: R(0, 3.14), c: new THREE.Color().setScalar(R(0.8, 1.1)) });
  }
  for (let i = 0; i < Nn(30000); i++) {
    const x = RX(), z = RZ(), h = height(x, z);
    if (h > WL - 0.3 || h < WL - 2.2 || rnd() > 0.5 || fbm(x * 0.1 + 950, z * 0.1, 2) < 0 || biomeW(x, z)[BI.littoral] > 0.12 || nearRiver(x, z, 2)) continue;
    lilies.push({ x, z, y: WL + 0.015, s: R(0.6, 1.3), ry: R(0, 6.28), c: new THREE.Color(R(0.85, 1.1), R(0.9, 1.1), R(0.8, 1)) });
  }
  const lc = [col('#c8752e'), col('#9c4d22'), col('#e0a040'), col('#6a3c22'), col('#b8862f'), col('#8a9a3a')], needleC = [col('#7a5a36'), col('#8a6a40'), col('#5e4630')];
  for (let i = 0; i < Nn(60000); i++) {
    const x = RX(), z = RZ(), lt = litter(x, z), d = forestDensity(x, z);
    const pr = lt > 0.3 ? 0.9 : d > 0.55 ? 0.12 : pathDist(x, z) < 2 ? 0.05 : 0.015;
    if (rnd() > pr) continue;
    const h = height(x, z); if (h < WL + 0.05) continue;
    const pine = biomeW(x, z)[BI.pinede] + biomeW(x, z)[BI.taiga] > 0.5;
    deadLeaves.push({ x, z, y: h + 0.01, s: R(0.8, 1.4), ry: R(0, 6.28), rx: R(-0.25, 0.25), c: (pine ? needleC[rnd() * 3 | 0] : lc[rnd() * 6 | 0]).clone().multiplyScalar(R(0.8, 1.15)) });
    if (i % 700 === 699) { yield; rnd = crngL; world = g; }
  }
  for (let i = 0; i < Nn(1900); i++) {
    const z = RZ(), x = pathX(z) + R(-1.2, 1.2) * Math.sqrt(rnd()); if (x < x0 || x > x0 + CHK) continue;
    const sc = R(0.04, 0.1) * (rnd() < 0.06 ? 2 : 1);
    pebbles.push({ x, z, y: height(x, z) + sc * 0.1, s: sc, sy: sc * R(0.4, 0.7), ry: R(0, 6.28), c: new THREE.Color(R(0.75, 1.0), R(0.68, 0.9), R(0.55, 0.72)) });
  }
  const lichens = [];
  for (let i = 0; i < Nn(5000); i++) {   // lichen des rennes : coussinets clairs au sol de la taïga et de la toundra
    const x = RX(), z = RZ(), w = biomeW(x, z), wk = w[BI.taiga] + w[BI.steppe] * 0.6; if (wk < 0.3 || rnd() > wk * 0.8) continue;
    if (fbm(x * 0.09 + 17, z * 0.09 - 5, 2) < 0) continue;
    const h = height(x, z); if (h < WL + 0.1 || pathDist(x, z) < 2) continue;
    lichens.push({ x, z, y: h - 0.01, s: R(0.7, 1.4), ry: R(0, 6.28), c: col(rnd() < 0.7 ? '#e4e6cc' : '#c8d2a8') });
  }
  instanced(P.rosette, M.flora, lichens, { cast: false });
  for (let i = 0; i < Nn(1600); i++) {
    const x = RX(), z = RZ(), wp = biomeW(x, z)[BI.prairie];
    if (rnd() > 0.12 + wp * 0.5) continue;
    const h = height(x, z); if (h < WL + 0.1 || forestDensity(x, z, h) > 0.5 || pathDist(x, z) < 2) continue;
    puffs.push({ x, z, y: h - 0.02, s: R(0.85, 1.25), ry: R(0, 6.28), bloom: rnd() < 0.45, c: new THREE.Color(1, 1, 1) });
  }
  for (const t of ch.trees || []) {
    if (SOFT.has(t.kind) || rnd() > (t.kind === 'pine' || t.kind === 'fir' ? 0.32 : 0.15)) continue;
    const n = 2 + (rnd() * 5 | 0), a0 = R(0, 6.28), sp = rnd() < 0.35 ? 0 : rnd() < 0.5 ? 1 : 2;
    for (let k = 0; k < n; k++) { const a = a0 + R(-0.6, 0.6), dd = t.r + R(0.25, 0.9), x = t.x + Math.cos(a) * dd, z = t.z + Math.sin(a) * dd; mush[sp].push({ x, z, y: height(x, z) - 0.02, s: R(0.7, 1.4), ry: R(0, 6.28), rx: R(-0.15, 0.15), c: new THREE.Color().setScalar(R(0.85, 1.1)) }); }
  }
  instanced(P.reeds, M.flora, reeds, { cast: false }); instanced(P.lily, M.flora, lilies, { cast: false });
  instanced(P.deadLeaf, M.flora, deadLeaves, { cast: false }); instanced(P.pebble, M.rock, pebbles, { cast: false });
  if (biomeW(x0 + CHK / 2, z0 + CHK / 2)[BI.clairiere] > 0.35 && rnd() < 0.7) for (let k = 0, nk = 1 + (rnd() * 2 | 0); k < nk; k++) {   // ronds de sorcière
    const cx2 = RX(), cz2 = RZ(), rr = R(1.4, 2.6), n = 14 + (rnd() * 10 | 0), sp = rnd() < 0.6 ? 0 : 2;
    if (pathDist(cx2, cz2) < rr + 2) continue;
    for (let i = 0; i < n; i++) { const a = i / n * 6.283 + R(-0.08, 0.08), x = cx2 + Math.cos(a) * rr, z = cz2 + Math.sin(a) * rr; mush[sp].push({ x, z, y: height(x, z) - 0.02, s: R(0.8, 1.2), ry: R(0, 6.28), c: new THREE.Color(1, 1, 1) }); }
  }
  mush.forEach((m, i) => instanced(P.mush[i], M.mush, m, { cast: false }));
  for (const bl of [0, 1]) {
    const set = puffs.filter(p => +p.bloom === bl);
    instanced(P.dandStem[bl], M.mush, set, { cast: false }); instanced(P.dandHead[bl], M.dand, set, { cast: false });
    instanced(P.rosette, M.flora, set.map(p => ({ ...p, s: p.s * 0.55, c: col('#5f9b3a') })), { cast: false });
  }
  // ── fonds marins (mer seulement) : herbiers, algues, et sur les platiers coraux, gorgones, éponges, étoiles, oursins, bancs de poissons
  const sea = { b0: [], b1: [], brain: [], f0: [], f1: [], tube: [], kelp: [], grass: [], star: [], urchin: [] }, fishSpots = [];
  for (let i = 0; i < Nn(30000); i++) {
    const x = RX(), z = RZ(); if (biomeW(x, z)[BI.littoral] < 0.3) continue;
    const h = height(x, z), d = WL - h; if (d < 0.15 || d > 2.6) continue;
    const rf = reefK(x, z), it = { x, z, y: h - 0.03, s: 1, ry: R(0, 6.28), c: CORAL_C[rnd() * CORAL_C.length | 0].clone() };
    if (rf > 0.2 && rnd() < rf * 0.8) {
      const q = rnd();
      if (d < 0.35) { if (q < 0.5) sea.star.push({ ...it, y: h + 0.005, s: R(0.8, 1.3), c: col(['#e8643a', '#d8443a', '#f0a040', '#9a5ac8'][rnd() * 4 | 0]) }); else if (q < 0.8) sea.urchin.push({ ...it, c: col('#3a2440') }); continue; }
      it.s = R(0.7, 1.5) * Math.min(1, d / 0.9);
      if (q < 0.34) sea[rnd() < 0.5 ? 'b0' : 'b1'].push(it);
      else if (q < 0.54) sea.brain.push({ ...it, s: it.s * R(0.7, 1.3) });
      else if (q < 0.68 && d > 0.6) sea[rnd() < 0.5 ? 'f0' : 'f1'].push({ ...it, rx: R(-0.15, 0.15) });
      else if (q < 0.8) sea.tube.push(it);
      else if (q < 0.88) sea.star.push({ ...it, y: h + 0.005, s: R(0.8, 1.3), c: col(['#e8643a', '#d8443a', '#f0a040', '#9a5ac8'][rnd() * 4 | 0]) });
      else if (q < 0.94) sea.urchin.push({ ...it, c: col('#3a2440') });
      else sea.kelp.push({ ...it, s: R(0.6, 1.0), c: col('#ffffff') });
      if (d > 0.8 && rnd() < 0.04 && fishSpots.length < 4) fishSpots.push([x, z, d]);
    } else if (fbm(x * 0.06 + 40, z * 0.06, 2) > 0 && rnd() < 0.7) sea.grass.push({ ...it, s: R(0.8, 1.3), sy: R(0.7, 1.4), c: col('#ffffff').multiplyScalar(R(0.8, 1.1)) });   // herbier
    else if (d > 1.1 && rnd() < 0.12) sea.kelp.push({ ...it, s: R(0.8, 1.3), sy: R(0.9, 1.4), c: col('#ffffff') });
  }
  const RP = P.reef;
  [['b0', RP.branch[0]], ['b1', RP.branch[1]], ['brain', RP.brain], ['f0', RP.fan[0]], ['f1', RP.fan[1]], ['tube', RP.tube], ['star', RP.star], ['urchin', RP.urchin]].forEach(([k, geo]) => instanced(geo, M.coral, sea[k], { cast: false }));
  instanced(RP.kelp, M.algae, sea.kelp, { cast: false }); instanced(RP.grass, M.algae, sea.grass, { cast: false });
  // bancs en pleine eau aussi (pas seulement sur les récifs), jusque dans les fosses du large
  for (let i = 0, open = 0; i < 40 && open < 3; i++) { const x = RX(), z = RZ(), d = WL - height(x, z); if (d > 1.0 && biomeW(x, z)[BI.littoral] > 0.5 && rnd() < 0.5) { fishSpots.push([x, z, d]); open++; } }
  for (const [x, z, d] of fishSpots) {
    // palettes : unies, bicolores (alternées) ou en dégradé ; tailles et effectifs variés
    const pal = FISH_PALS[rnd() * FISH_PALS.length | 0], big = d > 3 && rnd() < 0.4, n = big ? 4 + (rnd() * 4 | 0) : 7 + (rnd() * 9 | 0), im = new THREE.InstancedMesh(RP.fish, M.coral, n);
    for (let i = 0; i < n; i++) { const c = pal.length === 1 ? col(pal[0]) : pal.mode === 'grad' ? col(pal[0]).lerp(col(pal[1]), i / Math.max(1, n - 1)) : col(pal[i % pal.length]); im.setColorAt(i, c.multiplyScalar(R(0.85, 1.1))); }
    im.frustumCulled = false; im.castShadow = false; g.add(im);
    fishSchools.push({ im, n, x, z, y: WL - Math.min(d, 3.2) * (big ? 0.7 : 0.55), r: R(1.2, 2.6) * (big ? 1.5 : 1), sp: R(0.35, 0.7) * (rnd() < 0.5 ? -1 : 1) * (big ? 0.6 : 1), s: big ? R(1.8, 2.4) : R(0.8, 1.2) });
  }
  spawnFauna(ch, g);
  ch.detail = g; ch.group.add(g);
}
function disposeGroup(g) { g.traverse(o => { if (o.isInstancedMesh) o.dispose(); if (o.isMesh && !o.isInstancedMesh && o.geometry && !o.userData.shared) o.geometry.dispose(); if (o.material && o.material.map && o.userData.ownTex) { o.material.map.dispose(); } }); }
function unloadChunk(ch) {
  if (ch.group.parent) worldRoot.remove(ch.group);
  disposeGroup(ch.group);
  if (ch.ground) { const i = groundMeshes.indexOf(ch.ground); if (i >= 0) groundMeshes.splice(i, 1); ch.ground.material.map.dispose(); ch.ground.material.userData.mask?.dispose(); ch.ground.material.dispose(); }
  for (const k of ch.colKeys) { const l = treeGrid.get(k); if (!l) continue; const f = l.filter(e => e.ck !== ch.key); if (f.length) treeGrid.set(k, f); else treeGrid.delete(k); }
  for (const b of ch.boats || []) { const i = boats.indexOf(b); if (i >= 0) boats.splice(i, 1); }
  for (const s of ch.smoke || []) { const i = smokes.indexOf(s); if (i >= 0) smokes.splice(i, 1); }
  for (let i = bridges.length - 1; i >= 0; i--) if (bridges[i].ck === ch.key) bridges.splice(i, 1);
  for (const L of [beacons, fires, mills, markAnims]) for (let i = L.length - 1; i >= 0; i--) if (L[i].ck === ch.key) L.splice(i, 1);
  chunks.delete(ch.key);
  for (let i = homes.length - 1; i >= 0; i--) if (homes[i].ck === ch.key) homes.splice(i, 1);
}
// file de travail : un générateur à la fois, avec un budget de temps par image
let job = null, jobCh = null, playerChunk = '', genT0 = 0;
const overBudget = (ms = 4) => performance.now() - genT0 > ms;   // dans un générateur : rendre la main si l'étape en cours a déjà pris ce temps
function streamWorld(budgetMs) {
  if (!worldRoot) return;
  const t0 = performance.now(), pcx = Math.floor(camTarget.x / CHK), pcz = Math.floor(camTarget.z / CHK);
  playerChunk = ckey(pcx, pcz); cacheCenter[0] = pcx; cacheCenter[1] = pcz;
  gwPrefetch(pcx, pcz, IMP.R + 1);   // caches d'altitude et de biomes demandés au Worker à l'avance
  if (budgetMs < 50) warmSites(pcx, pcz, job ? 2 : 4);   // emplacements des tronçons à venir (pas pendant l'écran de chargement)
  // décharge les tronçons trop lointains, retire la petite végétation de ceux qui s'éloignent
  let unloaded = 0;
  for (const ch of [...chunks.values()]) {
    const d = Math.max(Math.abs(ch.cx - pcx), Math.abs(ch.cz - pcz));
    if (d > KEEP_R && ch !== jobCh) { if (unloaded++ < 1 || budgetMs > 50) unloadChunk(ch); }
    else if (ch.detail && d > DETAIL_R + 1) { ch.group.remove(ch.detail); disposeGroup(ch.detail); ch.detail = null; }
  }
  while (performance.now() - t0 < budgetMs) {
    if (!job) {   // prochaine tâche : le tronçon manquant (ou sans détails) le plus proche
      let best = null, bd = 1e9, kind = '';
      for (let i = -LOAD_R; i <= LOAD_R; i++) for (let j = -LOAD_R; j <= LOAD_R; j++) {
        const cx = pcx + i, cz = pcz + j, d = Math.hypot(i, j), ch = chunks.get(ckey(cx, cz));
        if (!ch && d < bd) { bd = d; best = { cx, cz }; kind = 'base'; }
        else if (ch && ch.state === 'ready' && !ch.detail && Math.max(Math.abs(i), Math.abs(j)) <= DETAIL_R && d + 0.5 < bd) { bd = d + 0.5; best = ch; kind = 'detail'; }
      }
      if (!best) break;
      if (kind === 'base') {
        const ch = { key: ckey(best.cx, best.cz), cx: best.cx, cz: best.cz, group: new THREE.Group(), state: 'loading', colKeys: new Set() };
        chunks.set(ch.key, ch); worldRoot.add(ch.group); jobCh = ch; job = populateChunk(ch);
      } else { jobCh = best; job = populateDetail(best); }
    }
    genT0 = performance.now(); const nx = job.next(), dn = nx.done;
    if (dn) { job = null; jobCh = null; }
    else if (nx.value === GW_WAIT) break;   // en attente du Worker : on rend la main
  }
}
function updateFarHole() {   // plus grand carré centré sur le joueur dont tous les tronçons sont prêts
  const pcx = Math.floor(camTarget.x / CHK), pcz = Math.floor(camTarget.z / CHK);
  let r = -1;
  for (let k = 0; k <= LOAD_R; k++) {
    let ok = true; for (let i = -k; i <= k && ok; i++) for (let j = -k; j <= k; j++) { const ch = chunks.get(ckey(pcx + i, pcz + j)); if (!ch || ch.state !== 'ready') { ok = false; break; } }
    if (ok) r = k; else break;
  }
  U.uNear.value.set((pcx + 0.5) * CHK, (pcz + 0.5) * CHK, r < 0 ? -1 : (r + 0.5) * CHK - 0.5, 0);
}
function chunkReadyAt(x, z) { const ch = chunks.get(ckey(Math.floor(x / CHK), Math.floor(z / CHK))); return ch && ch.state === 'ready'; }

function initWorld(seed) {
  if (typeof endActivity === 'function') endActivity();
  leaveBoatNow(); for (const r of wakeRings) { r.life = 0; r.m.visible = false; }
  player.rotation.set(0, 0, 0); jump.y = jump.v = 0;
  worldSeed = seed | 0; worldReady = false;
  for (const ch of [...chunks.values()]) unloadChunk(ch);
  job = null; jobCh = null;
  if (worldRoot) scene.remove(worldRoot);
  worldRoot = new THREE.Group(); scene.add(worldRoot); world = worldRoot;
  rnd = mulberry32(worldSeed); seedNoise(worldSeed);
  pathPh = [R(0, 6.28), R(0, 6.28)]; pathNodes.clear(); pathOff.clear();
  climOff = [R(-500, 500), R(-500, 500), R(-500, 500), R(-500, 500)];
  gOff.c = [R(-900, 900), R(-900, 900)]; gOff.r = [R(-900, 900), R(-900, 900)]; gOff.l = [R(-900, 900), R(-900, 900)];
  river.on = !ASSETS; river.o = [R(-900, 900), R(-900, 900)]; riverReset();
  bCaches.clear(); hCaches.clear(); siteCache.clear(); markCache.clear(); markSeen.clear(); treeGrid.clear(); groundMeshes.length = 0; bridges.length = 0; boats.length = 0; smokes.length = 0;
  buildPrototypes(); bakeImpostors();
  // départ : sur le sentier, à terre, dans une forêt tempérée si possible, près de l'origine
  let sz = 0, best = -1e9;
  for (let z = 0; z <= 4000 && best < 0.55; z += 8) for (const sg of [1, -1]) {
    const zz = z * sg, x = pathX(zz) + 6; climateWeights(x, zz, _rw);
    const sc = _rw[BI.foret] + _rw[BI.prairie] * 0.6 - z / 8000;
    if (sc > best && _mt < 0.15 && heightRaw(x, zz, true) > WL + 1.2 && seaDist(x, zz) < -40) { best = sc; sz = zz; }
  }
  clearing.set(pathX(sz) + 6.5 * (rnd() < .5 ? -1 : 1), sz);
  player.position.set(clearing.x, 0, clearing.y); camTarget.copy(player.position);
  player.position.y = height(clearing.x, clearing.y); camTarget.y = player.position.y;
  camFree = false; showFollow();
  buildWaterPlane();
  farGround.origin = null;
  gwReset();
}
// ── texture de détail tuilable (256 px ≈ 3,6 m) : R = brins d'herbe, G = gravier, B = feuilles mortes
const groundDetail = (() => {
  const N = 256, r = mulberry32(77), H = [new Float32Array(N * N), new Float32Array(N * N), new Float32Array(N * N)];
  const W = (x, y) => ((y % N + N) % N) * N + ((x % N + N) % N);
  // brins : traits courts, souvent inclinés dans le même sens (herbe couchée)
  for (let i = 0; i < 2600; i++) {
    const cx = r() * N, cy = r() * N, len = 8 + r() * 16, ang = -1.9 + (r() - 0.5) * 1.6, amp = 0.35 + r() * 0.65;
    for (let t = 0; t < len; t += 0.6) {
      const x = Math.round(cx + Math.cos(ang) * t), y = Math.round(cy + Math.sin(ang) * t), v = amp * (0.4 + 0.6 * t / len);
      for (let k = -1; k <= 1; k++) { const id = W(x + k, y); H[0][id] = Math.max(H[0][id], v * (k ? 0.6 : 1)); }
    }
  }
  // touffes plus sombres (creux) pour casser la régularité
  for (let i = 0; i < 40; i++) {
    const cx = r() * N, cy = r() * N, rad = 6 + r() * 14;
    for (let y = -rad; y <= rad; y++) for (let x = -rad; x <= rad; x++) { const d = Math.hypot(x, y) / rad; if (d < 1) H[0][W(cx + x | 0, cy + y | 0)] *= 0.55 + 0.45 * d; }
  }
  // gravier : cailloux arrondis
  for (let i = 0; i < 420; i++) {
    const cx = r() * N, cy = r() * N, rad = 2.5 + r() * r() * 9, amp = 0.5 + r() * 0.5, sq = 0.6 + r() * 0.4, rot = r() * 3.14;
    const cr = Math.cos(rot), sn = Math.sin(rot);
    for (let y = -rad; y <= rad; y++) for (let x = -rad; x <= rad; x++) {
      const u = (x * cr + y * sn), v = (-x * sn + y * cr) / sq, d = Math.hypot(u, v) / rad;
      if (d < 1) { const id = W(cx + x | 0, cy + y | 0); H[1][id] = Math.max(H[1][id], amp * Math.sqrt(1 - d * d)); }
    }
  }
  // feuilles mortes : ellipses pointues empilées
  for (let i = 0; i < 520; i++) {
    const cx = r() * N, cy = r() * N, L = 6 + r() * 10, Wd = L * (0.3 + r() * 0.2), rot = r() * 6.28, base = r();
    const cr = Math.cos(rot), sn = Math.sin(rot);
    for (let y = -L; y <= L; y++) for (let x = -L; x <= L; x++) {
      const u = (x * cr + y * sn) / L, v = (-x * sn + y * cr) / Wd;
      const e = u * u + v * v * (1 + Math.abs(u)); if (e < 1) { const id = W(cx + x | 0, cy + y | 0); H[2][id] = base * 0.6 + 0.4 * (1 - e) + (Math.abs(v) < 0.12 ? -0.15 : 0); }
    }
  }
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    img.data[i * 4] = clamp(H[0][i]) * 255; img.data[i * 4 + 1] = clamp(H[1][i]) * 255; img.data[i * 4 + 2] = clamp(H[2][i]) * 255; img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
})();

function applyGroundAO(D, ao, AR, RES) {   // ombre au pied des arbres, sur la couleur peinte
  for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
    const a = 1 - Math.min(0.62, ao[(j * AR / RES | 0) * AR + (i * AR / RES | 0)]); if (a === 1) continue;
    const k = (j * RES + i) * 4; D[k] *= a; D[k + 1] *= a; D[k + 2] *= a * 0.9 + 0.1;
  }
}
function* buildGroundChunk(cx, cz) {
  const RES = GRES, MR = GMR, x0 = cx * CHK, z0 = cz * CHK, c = document.createElement('canvas'); c.width = c.height = RES;
  const g = c.getContext('2d'), img = g.createImageData(RES, RES);
  const mc = document.createElement('canvas'); mc.width = mc.height = MR; const mg = mc.getContext('2d');
  // ombre au pied des arbres : ce tronçon et ses voisins
  const AR = 96, ao = new Float32Array(AR * AR), sc = AR / CHK;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { if (overBudget()) yield; for (const t of treeSites(cx + i, cz + j)) {
    const pr = P.protos[t.kind][Math.min(P.protos[t.kind].length - 1, (t.vi * P.protos[t.kind].length) | 0)], aoR = pr.ao * t.s;
    const px = (t.x - x0) * sc, pz = (t.z - z0) * sc, rr = aoR * sc;
    if (px < -rr || pz < -rr || px > AR + rr || pz > AR + rr) continue;
    for (let y = Math.max(0, pz - rr | 0); y < Math.min(AR, pz + rr + 1); y++)
      for (let x = Math.max(0, px - rr | 0); x < Math.min(AR, px + rr + 1); x++) {
        const d = Math.hypot(x - px, y - pz) / rr; if (d < 1) ao[y * AR + x] += (1 - d) * (1 - d) * 0.55;
      }
  } }
  yield;
  const t = GW.w ? yield* gwPaint(cx, cz) : yield* paintGround(cx, cz);
  const D = img.data; D.set(t.D); const mimg = mg.createImageData(MR, MR); mimg.data.set(t.MD);
  applyGroundAO(D, ao, AR, RES);
  g.putImageData(img, 0, 0); mg.putImageData(mimg, 0, 0);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const mask = new THREE.CanvasTexture(mc); mask.flipY = false;
  yield; renderer.initTexture(tex); yield; renderer.initTexture(mask); yield;   // envoi à la carte graphique en avance, une texture par image
  // maillage 0,5 m ; normales calculées depuis le relief pour éviter toute couture entre tronçons
  const SEG = 96, geo = new THREE.PlaneGeometry(CHK, CHK, SEG, SEG); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, nrm = geo.attributes.normal, e = 0.5;
  for (let i = 0; i < pos.count; i++) {
    const x = x0 + CHK / 2 + pos.getX(i), z = z0 + CHK / 2 + pos.getZ(i), h = height(x, z);
    pos.setY(i, h);
    const nx = height(x - e, z) - height(x + e, z), nz = height(x, z - e) - height(x, z + e), l = Math.hypot(nx, 2 * e, nz);
    nrm.setXYZ(i, nx / l, 2 * e / l, nz / l);
    if (i % 3000 === 2999) yield;
  }
  geo.computeBoundingSphere();
  const mat = patch(new THREE.MeshLambertMaterial({ map: tex }), { ground: { mask, detail: groundDetail, mo: new THREE.Vector3(x0, z0, CHK) } });
  mat.userData.mask = mask;
  const m = new THREE.Mesh(geo, mat); m.position.set(x0 + CHK / 2, 0, z0 + CHK / 2); m.receiveShadow = true;
  return m;
}

// ── eau : un grand plan qui suit le joueur, et une fenêtre de profondeur recalculée quand on s'éloigne
const WWIN = 192;
let waterMesh = null, wOrigin = null;
function buildWaterPlane() {
  if (!waterMesh) { waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(720, 720).rotateX(-Math.PI / 2), M.water); waterMesh.receiveShadow = true; scene.add(waterMesh); }
  waterMesh.position.y = WL; wOrigin = null;
}
function updateWater() {
  if (!waterMesh || ASSETS) return;
  const ox = Math.floor(camTarget.x / CHK) * CHK - WWIN / 2 + CHK / 2, oz = Math.floor(camTarget.z / CHK) * CHK - WWIN / 2 + CHK / 2;
  waterMesh.position.x = ox + WWIN / 2; waterMesh.position.z = oz + WWIN / 2;
  if (!waterJob && !(wOrigin && wOrigin[0] === ox && wOrigin[1] === oz)) { wOrigin = [ox, oz]; waterJob = buildWaterDepth(ox, oz); }
  if (waterJob) { const t0 = performance.now(); while (performance.now() - t0 < 3) if (waterJob.next().done) { waterJob = null; break; } }
}
let waterJob = null;
function* buildWaterDepth(ox, oz) {
  const data = new Uint8Array(WWIN * WWIN * 4), kind = new Uint8Array(WWIN * WWIN * 4);
  for (let j = 0; j < WWIN; j++) {
    for (let i = 0; i < WWIN; i++) {
      const x = ox + i + 0.5, z = oz + j + 0.5, d = WL - height(x, z), k = (j * WWIN + i) * 4;
      kind[k + 1] = kind[k + 2] = 128;
      if (d > -1.5) {   // type d'eau : rivière (et sens du courant), marais
        const r = riverAt(x, z), rk = r && r.ws < WL + 0.1 ? smooth(r.w + 3, r.w - 0.5, r.d) * smooth(0.2, 0.5, r.fade) : 0;   // en amont, le ruban de la rivière s'en charge
        if (rk > 0) { const [fx, fz] = riverFlow(x, z); kind[k] = rk * 255; kind[k + 1] = (fx * 0.5 + 0.5) * 255; kind[k + 2] = (fz * 0.5 + 0.5) * 255; }
        kind[k + 3] = smooth(0.2, 0.55, biomeW(x, z)[BI.marais] + biomeW(x, z)[BI.mangrove] * 0.6) * 255;
      }
      const lit = biomeW(x, z)[BI.littoral] + biomeW(x, z)[BI.mangrove] * 0.5, sd = lit > 0.02 || d > 0 ? seaDist(x, z) : -999;
      data[k] = clamp((d + 0.5) / 9) * 255;   // profondeur codée sur 9 m (fosses du large)
      data[k + 1] = smooth(0.15, 0.4, lit) * 255; data[k + 2] = sd > 6 ? reefK(x, z, sd) * 255 : 0;
      data[k + 3] = seasonAt(x, z, WL - d) * 255;   // saisonnalité (teintes, neige)
    }
    if (j % 4 === 3) yield;
  }
  if (U.tWDepth.value) U.tWDepth.value.dispose();
  const t = new THREE.DataTexture(data, WWIN, WWIN); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  U.tWDepth.value = t; U.uWO.value.set(ox, oz, WWIN);
  if (U.tWKind.value.image.width > 1) U.tWKind.value.dispose();
  const tk = new THREE.DataTexture(kind, WWIN, WWIN); tk.magFilter = tk.minFilter = THREE.LinearFilter; tk.needsUpdate = true; U.tWKind.value = tk;
}

// ── terrain lointain : une grande nappe grossière (8 m) aux couleurs des biomes, pour l'horizon
const farGround = { mesh: null, origin: null, job: null };
function* buildFarGround(ox, oz) {
  const SZ = 640, SEG = 80, geo = new THREE.PlaneGeometry(SZ, SZ, SEG, SEG); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, cols = new Float32Array(pos.count * 3), w = new Float32Array(NB), mc = BIOMES.map(b => new THREE.Color(b.map).multiplyScalar(0.78));
  for (let i = 0; i < pos.count; i++) {
    const x = ox + pos.getX(i), z = oz + pos.getZ(i), h = heightRaw(x, z, true);
    pos.setY(i, h - 0.6);
    climateWeights(x, z, w);
    let r = 0, g = 0, b = 0; for (let k = 0; k < NB; k++) { r += w[k] * mc[k].r; g += w[k] * mc[k].g; b += w[k] * mc[k].b; }
    if (h > SNOWLINE + 0.5) { r = 0.9; g = 0.92; b = 0.95; } else if (h < WL) { r = 0.12; g = 0.2; b = 0.2; }
    cols[i * 3] = r; cols[i * 3 + 1] = g; cols[i * 3 + 2] = b;
    if (i % 400 === 399) yield;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3)); geo.computeVertexNormals();
  if (farGround.mesh) { scene.remove(farGround.mesh); farGround.mesh.geometry.dispose(); }
  farGround.mesh = new THREE.Mesh(geo, M.far); farGround.mesh.position.set(ox, 0, oz); farGround.mesh.receiveShadow = true; scene.add(farGround.mesh);
}
function updateFarGround() {
  if (ASSETS || !worldRoot) return;
  const ox = Math.round(camTarget.x / 96) * 96, oz = Math.round(camTarget.z / 96) * 96;
  if (!farGround.job && (!farGround.origin || farGround.origin[0] !== ox || farGround.origin[1] !== oz)) { farGround.origin = [ox, oz]; farGround.job = buildFarGround(ox, oz); }
  if (farGround.job) { const t0 = performance.now(); while (performance.now() - t0 < 2) if (farGround.job.next().done) { farGround.job = null; break; } }
}

// ── carte topographique : papier, courbes de niveau (2 m, maîtresses à 10 m), estompage, eau, forêts, sentier
const mini = document.getElementById('minimap'), miniCtx = mini.getContext('2d');
const TOPO = { S: 200, span: 300, G: 101, img: null, cx: 0, cz: 0, job: null };
let lastBiome = -1, miniT = 0;
function* buildTopo(cx, cz, out = TOPO) {
  const { S, span, G } = out, step = span / (G - 1), hs = new Float32Array(G * G), fo = new Float32Array(G * G), sand = new Float32Array(G * G), rv = new Uint8Array(G * G), w = new Float32Array(NB);
  for (let j = 0; j < G; j++) {
    for (let i = 0; i < G; i++) {
      const x = cx - span / 2 + i * step, z = cz - span / 2 + j * step, q = j * G + i;
      hs[q] = heightRaw(x, z, true); climateWeights(x, z, w);
      let tr = 0; for (let k = 0; k < NB; k++) tr += w[k] * BIOMES[k].trees;
      fo[q] = clamp(tr * (0.62 + fbm(x * 0.028 + 11, z * 0.028 - 7, 3) * 0.75)) * smooth(TREELINE + 1, TREELINE - 1, hs[q]);
      sand[q] = Math.max(w[BI.desert], w[BI.littoral] * smooth(WL + 1.6, WL + 0.6, hs[q]));
      const r = riverAt(x, z); rv[q] = r && r.fade > 0.4 && r.d < r.w + 1 ? 1 : 0;
    }
    if (j % 6 === 5) yield;
  }
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'), im = g.createImageData(S, S), Dd = im.data;
  const sample = (a, fx, fz) => { const i = Math.min(G - 2, fx | 0), j = Math.min(G - 2, fz | 0), u = fx - i, v = fz - j, q = j * G + i; return (a[q] * (1 - u) + a[q + 1] * u) * (1 - v) + (a[q + G] * (1 - u) + a[q + G + 1] * u) * v; };
  const k = (G - 1) / S, HS = new Float32Array(S * S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) HS[j * S + i] = sample(hs, i * k, j * k);
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const q = j * S + i, h = HS[q], fx = i * k, fz = j * k;
      let r = 238, gg = 230, b = 208;                                                   // papier
      const f = sample(fo, fx, fz), sd = sample(sand, fx, fz);
      r = lerp(r, 196, f * 0.8); gg = lerp(gg, 216, f * 0.8); b = lerp(b, 168, f * 0.8);   // forêts en vert tendre
      r = lerp(r, 236, sd * 0.7); gg = lerp(gg, 220, sd * 0.7); b = lerp(b, 176, sd * 0.7); // sable
      if (h > SNOWLINE) { r = 250; gg = 251; b = 252; }
      // estompage : lumière venant du nord-ouest
      const hx = HS[q + (i < S - 1 ? 1 : 0)] - HS[q - (i > 0 ? 1 : 0)], hz = HS[q + (j < S - 1 ? S : 0)] - HS[q - (j > 0 ? S : 0)];
      const shade = clamp(1 + (hx + hz) * 0.18, 0.72, 1.1); r *= shade; gg *= shade; b *= shade;
      if (h < WL) { const dpt = clamp((WL - h) / 3), dp2 = clamp((WL - h - 2.8) / 4); r = lerp(lerp(176, 120, dpt), 84, dp2); gg = lerp(lerp(212, 172, dpt), 128, dp2); b = lerp(lerp(226, 206, dpt), 184, dp2); }   // fosses : plus sombres
      else if (sample(rv, fx, fz) > 0.45) { r = 126; gg = 178; b = 210; }
      // courbes de niveau : changement d'intervalle entre ce pixel et ses voisins droite / bas
      if (h >= WL) {
        const hr = i < S - 1 ? HS[q + 1] : h, hd = j < S - 1 ? HS[q + S] : h;
        const c2 = Math.floor(h / 2), mj = Math.floor(h / 10);
        if (Math.floor(hr / 10) !== mj || Math.floor(hd / 10) !== mj) { r *= 0.74; gg *= 0.64; b *= 0.54; }
        else if (Math.floor(hr / 2) !== c2 || Math.floor(hd / 2) !== c2) { r *= 0.86; gg *= 0.8; b *= 0.72; }
      } else {
        const hr = i < S - 1 ? HS[q + 1] : h, hd = j < S - 1 ? HS[q + S] : h;
        if ((hr >= WL) !== (h >= WL) || (hd >= WL) !== (h >= WL)) { r = 70; gg = 120; b = 160; }   // trait de côte
      }
      const o = q * 4; Dd[o] = r; Dd[o + 1] = gg; Dd[o + 2] = b; Dd[o + 3] = 255;
    }
    if (j % 40 === 39) yield;
  }
  g.putImageData(im, 0, 0);
  // sentier en tirets rouges
  g.strokeStyle = '#b8402c'; g.lineWidth = 1.6; g.setLineDash([4, 3]); g.beginPath();
  let pen = false;
  for (let z = cz - span / 2; z <= cz + span / 2; z += 2) {
    const x = pathX(z), px = (x - cx + span / 2) / span * S, pz = (z - cz + span / 2) / span * S;
    const wet = px < 0 || px >= S || sample(hs, px * k, pz * k) < WL + 0.2;   // le sentier s'arrête au bord de l'eau
    if (wet) { pen = false; continue; }
    if (!pen) { g.moveTo(px, pz); pen = true; } else g.lineTo(px, pz);
  }
  g.stroke(); g.setLineDash([]);
  // chemins secondaires : points le long des lignes zéro (gravier brun, sentes plus fines)
  if (TRAILS_ON) { const st = S > 300 ? 2 : 1, m = span / S;
    for (let py = 0; py < S; py += st) {
      for (let px = 0; px < S; px += st) {
        const x = cx - span / 2 + px * m, z = cz - span / 2 + py * m;
        if (sample(hs, px * k, py * k) < WL + 0.2 || ridgeMaskRaw(x, z) > 0.5) continue;
        for (let i = 1; i <= 2; i++) {
          if (!trailOn(i, x, z)) continue;
          const f = trailF(i, x, z), e = m * st * (i === 1 ? 0.003 : 0.0053);
          if (Math.abs(f) < e) { g.fillStyle = i === 1 ? '#9a5a36' : '#b07a52'; g.fillRect(px, py, i === 1 ? 1.4 : 1, i === 1 ? 1.4 : 1); }
        }
      }
      if (py % 32 === 0) yield;
    }
  }
  // chalets et ponts connus
  g.fillStyle = '#3a2a1e';
  const nc = Math.ceil(span / CHK / 2) + 1;
  for (let i = -nc; i <= nc; i++) for (let j = -nc; j <= nc; j++) for (const c of chaletSites(Math.floor(cx / CHK) + i, Math.floor(cz / CHK) + j)) {
    const px = (c.x - cx + span / 2) / span * S, pz = (c.z - cz + span / 2) / span * S; if (px > 0 && pz > 0 && px < S && pz < S) g.fillRect(px - 2, pz - 2, 4, 4);
  }
  // cadre et échelle
  g.strokeStyle = 'rgba(90,70,40,.5)'; g.lineWidth = 1; g.strokeRect(0.5, 0.5, S - 1, S - 1);
  const sm = span > 400 ? 100 : 50; g.fillStyle = 'rgba(70,50,30,.75)'; g.fillRect(8, S - 12, sm / span * S, 2); g.font = (S > 300 ? 12 : 9) + 'px ui-rounded, system-ui'; g.fillText(sm + ' m', 8, S - 15);
  out.img = cv; out.cx = cx; out.cz = cz;
}
function updateTopo() {
  const px = player.position.x, pz = player.position.z;
  if (!TOPO.job && (!TOPO.img || Math.hypot(px - TOPO.cx, pz - TOPO.cz) > 45)) TOPO.job = buildTopo(Math.round(px / 8) * 8, Math.round(pz / 8) * 8);
  if (TOPO.job) { const t0 = performance.now(); while (performance.now() - t0 < 3) if (TOPO.job.next().done) { TOPO.job = null; break; } }
}
// clic sur la carte : téléportation (sur la terre ferme la plus proche)
function leaveBoatNow() {   // quitte le bateau sans débarquer (téléportation, nouveau monde)
  if (!sail.boat) return;
  sail.boat.userData.sailing = false; restBoat(sail.boat.userData); sail.boat = null; sail.speed = 0; sail.auto = null; sail.land = null;
  player.rotation.x = player.rotation.z = 0; boatBtn.style.display = 'none';
}
function teleport(x, z) {
  endActivity(); leaveBoatNow();
  for (let r = 0; r < 40; r += 1.5) for (let a = 0; a < 6.28; a += 0.7) {
    const tx = x + Math.cos(a) * r, tz = z + Math.sin(a) * r;
    if (heightRaw(tx, tz, true) > WL + 0.15) {
      player.position.set(tx, heightRaw(tx, tz, true), tz); player.userData.gy = player.position.y; camTarget.copy(player.position); moveTo = null; worldReady = false; return;
    }
    if (r === 0) break;
  }
}
// cherche le biome demandé de plus en plus loin autour du joueur
function goToBiome(bi) {
  const w = new Float32Array(NB), px = player.position.x, pz = player.position.z;
  let best = -1e9, bx = px, bz = pz;
  for (let r = 0; r <= 1800; r += 30) {
    const n = Math.max(1, Math.round(2 * Math.PI * r / 30));
    for (let k = 0; k < n; k++) {
      const a = k / n * 6.28, x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r;
      climateWeights(x, z, w); if (w[bi] < 0.55) continue;
      const sc = w[bi] - r / 4000; if (sc <= best) continue;
      if (heightRaw(x, z, true) > WL + 0.4) { best = sc; bx = x; bz = z; }
    }
    if (best > 0.5) break;
  }
  teleport(bx, bz);
}
window.canopee = { renderCell: i => renderCell(i, performance.now() / 1000), markFind: (id, x, z) => MARKS[MI[id]].find(x, z), cw: (x, z) => Array.from(cwR(x, z)), get cells() { return cells; }, get homes() { return homes; }, get sleepS() { return sleepS; }, homeAt: (x, z) => homeAt(x, z), startSleep: (h, to) => startSleep(h, to), redraw: i => { if (!dirty.includes(i)) dirty.unshift(i); }, simFauna: (n = 100, dt = 0.05) => { let t = performance.now() / 1000; for (let i = 0; i < n; i++) { t += dt; updateFauna(dt, t); } return animals.length; }, spawnHere: (id) => { const g = new THREE.Group(); worldRoot.add(g); const p = player.position; for (let k = 0; k < 40; k++) { const x = p.x + R(-12, 12), z = p.z + R(-12, 12); if (habitatOk(FAUNA[id], x, z)) return spawnAnimal(id, x, z, g, 0).id; } return null; }, get animals() { return animals; }, get FAUNA() { return FAUNA; }, biomeAt: (x, z) => Object.fromEntries(BIOMES.map((b, i) => [b.id, +biomeW(x, z)[i].toFixed(2)])), get snd() { return SND; }, get vox() { return VOX; }, voxTest: id => VOX[id](SND.ctx.currentTime + 0.05, 0), get mus() { return M2; }, musDiscover: () => musDiscover(), musTest: (id, pad) => { const P = { ...MUS[id], id }; const t = SND.ctx.currentTime + 0.05; if (pad && P.pad) padChord([0, 2, 4].map(k => degToMidi(P, k, -12)), t, 8, 0.12 * P.pad); if (P.drone) droneOn(P.root - 24, t, 8, 0.5); return musPhrase(P, t) - t; }, startActivity: k => { const w = waterAround(player.position.x, player.position.z); const p = player.position; let pier = null, bd = 1e9; for (const br of bridges) if (br.pier) { const d = Math.hypot(br.a.x - p.x, br.a.z - p.z); if (d < bd) { bd = d; pier = br; } } startActivity(k, { water: w, pier: k === 'ponton' ? pier : null }); }, get act() { return act; }, blocked: (x, z) => blocked(x, z), goToFeature: k => goToFeature(k), isletK: (x, z) => isletK(x, z), reefK: (x, z) => reefK(x, z), get fish() { return fishSchools; }, teleport: (x, z) => teleport(x, z), get marks() { return [...markCache.values()].filter(Boolean); }, get markSeen() { return markSeen; }, marksAround: (x, z) => marksAround(x, z), get camera() { return camera; }, get sail() { return sail; }, get boatMakers() { return BOAT_MAKERS; }, addBoat: b => { scene.add(b); boats.push(b); }, goToBiome, height: (x, z) => height(x, z), heightRaw: (x, z) => heightRaw(x, z, true), riverAt: (x, z) => riverAt(x, z), get bridges() { return bridges; }, renderer, scene, U, sun, get player() { return player; }, pathX: z => pathX(z), get PRESETS() { return PRESETS; }, setPlanche: on => setPlanche(on), get cur() { return cur; }, get chunks() { return chunks; },
  stats() { let n = 0, inst = 0; scene.traverse(o => { if (o.isMesh) { n++; if (o.isInstancedMesh) { inst += o.count; } } }); return { meshes: n, instances: inst, chunks: chunks.size }; } };
// grande carte : un clic sur la mini-carte l'ouvre ; double-clic sur un endroit pour s'y rendre ; Échap ou clic à côté pour fermer
const BIG = { S: 640, span: 720, G: 181, img: null, cx: 0, cz: 0, job: null, open: false };
const bigEl = document.getElementById('bigmap'), bigCv = document.getElementById('bigcv'), bigCtx = bigCv.getContext('2d');
function openBigMap() {
  BIG.open = true; bigEl.classList.add('on');
  BIG.job = buildTopo(Math.round(player.position.x / 8) * 8, Math.round(player.position.z / 8) * 8, BIG); BIG.img = null;
}
function closeBigMap() { BIG.open = false; bigEl.classList.remove('on'); BIG.job = null; }
mini.addEventListener('click', openBigMap);
bigEl.addEventListener('click', e => { if (e.target === bigEl) closeBigMap(); });
addEventListener('keydown', e => { if (e.code === 'Escape' && BIG.open) closeBigMap(); });
bigCv.addEventListener('dblclick', e => {
  if (CAVE.active) {   // sous terre : on se rend dans une partie déjà explorée de la grotte
    const L = CAVE.L, Mp = L.map, b = bigCv.getBoundingClientRect(); if (!Mp) return;
    const [x0, z0, x1, z1] = L.box, VIEW = Math.max(x1 - x0, z1 - z0) * 1.08;
    const x = (x0 + x1) / 2 + ((e.clientX - b.left) / b.width - 0.5) * VIEW, z = (z0 + z1) / 2 + ((e.clientY - b.top) / b.height - 0.5) * VIEW;
    const i = Math.floor(x - Mp.x0), j = Math.floor(z - Mp.z0);
    if (i < 0 || j < 0 || i >= Mp.W || j >= Mp.H || !Mp.seen[j * Mp.W + i] || Mp.mask[j * Mp.W + i] !== 2) return;
    player.position.set(x, L.floor(x, z), z); player.userData.gy = player.position.y; camTarget.copy(player.position); moveTo = null; closeBigMap(); return;
  }
  if (!BIG.img) return;
  const b = bigCv.getBoundingClientRect();
  teleport(BIG.cx + ((e.clientX - b.left) / b.width - 0.5) * BIG.span, BIG.cz + ((e.clientY - b.top) / b.height - 0.5) * BIG.span);
  closeBigMap();
});
function drawBigMap() {
  if (!BIG.open) return;
  if (BIG.job) { const t0 = performance.now(); while (performance.now() - t0 < 12) if (BIG.job.next().done) { BIG.job = null; break; } }
  const S = bigCv.width;
  if (CAVE.active) { caveBigMap(bigCtx, S); return; }   // sous terre : le plan de la grotte ou de la mine
  bigCtx.fillStyle = '#eee6d0'; bigCtx.fillRect(0, 0, S, S);
  if (!BIG.img) { bigCtx.fillStyle = 'rgba(70,50,30,.6)'; bigCtx.font = '16px ui-rounded, system-ui'; bigCtx.textAlign = 'center'; bigCtx.fillText('Cartographie…', S / 2, S / 2); bigCtx.textAlign = 'left'; return; }
  bigCtx.drawImage(BIG.img, 0, 0, S, S);
  for (const m of markSeen.values()) { const mx = S / 2 + (m.x - BIG.cx) * S / BIG.span, mz = S / 2 + (m.z - BIG.cz) * S / BIG.span; if (mx > 0 && mz > 0 && mx < S && mz < S) drawMarkIcon(bigCtx, m.kind, mx, mz, 1.2); }
  const k = S / BIG.span, px = S / 2 + (player.position.x - BIG.cx) * k, pz = S / 2 + (player.position.z - BIG.cz) * k;
  bigCtx.save(); bigCtx.translate(px, pz); bigCtx.rotate(-camYaw);
  bigCtx.fillStyle = 'rgba(184,64,44,.22)'; bigCtx.beginPath(); bigCtx.moveTo(0, 0); bigCtx.lineTo(-22, -44); bigCtx.lineTo(22, -44); bigCtx.closePath(); bigCtx.fill(); bigCtx.restore();
  bigCtx.fillStyle = '#b8402c'; bigCtx.strokeStyle = '#fff8ec'; bigCtx.lineWidth = 2.5; bigCtx.beginPath(); bigCtx.arc(px, pz, 6, 0, 7); bigCtx.fill(); bigCtx.stroke();
  bigCtx.fillStyle = 'rgba(70,50,30,.85)'; bigCtx.font = 'bold 14px ui-rounded, system-ui'; bigCtx.fillText('N', S - 22, 22);
}
function drawMinimap(now) {
  drawBigMap();
  updateTopo();
  if (!TOPO.img || now - miniT < 80) return; miniT = now;
  const S = mini.width, VIEW = 160, k = S / VIEW, D = TOPO.span * k;   // on ne montre que 160 m autour du joueur (zoom ×1,9)
  miniCtx.fillStyle = '#eee6d0'; miniCtx.fillRect(0, 0, S, S);
  if (CAVE.active) caveMinimap(miniCtx, S);   // sous terre : le plan des galeries déjà parcourues
  else {
  // la carte défile : le joueur reste au centre
  miniCtx.drawImage(TOPO.img, S / 2 + (TOPO.cx - TOPO.span / 2 - player.position.x) * k, S / 2 + (TOPO.cz - TOPO.span / 2 - player.position.z) * k, D, D);
  }
  if (!CAVE.active) for (const m of markSeen.values()) { const mx = S / 2 + (m.x - player.position.x) * k, mz = S / 2 + (m.z - player.position.z) * k; if (mx > 4 && mz > 4 && mx < S - 4 && mz < S - 4) drawMarkIcon(miniCtx, m.kind, mx, mz, 0.85); }
  miniCtx.save(); miniCtx.translate(S / 2, S / 2); miniCtx.rotate(-camYaw);
  miniCtx.fillStyle = 'rgba(184,64,44,.18)'; miniCtx.beginPath(); miniCtx.moveTo(0, 0); miniCtx.lineTo(-16, -30); miniCtx.lineTo(16, -30); miniCtx.closePath(); miniCtx.fill();
  miniCtx.restore();
  miniCtx.fillStyle = '#b8402c'; miniCtx.strokeStyle = '#fff8ec'; miniCtx.lineWidth = 2;
  miniCtx.beginPath(); miniCtx.arc(S / 2, S / 2, 4, 0, 7); miniCtx.fill(); miniCtx.stroke();
  // rose des vents
  miniCtx.fillStyle = 'rgba(70,50,30,.8)'; miniCtx.font = 'bold 10px ui-rounded, system-ui'; miniCtx.fillText('N', S - 14, 14);
  const ppx = player.position.x, ppz = player.position.z, psd = seaDist(ppx, ppz), pik = isletK(ppx, ppz, psd);
  const place = pik > 0.72 && height(ppx, ppz) > WL - 0.3 ? 'Îlot' : height(ppx, ppz) < WL - 0.2 && reefK(ppx, ppz, psd, pik) > 0.3 ? 'Récif corallien' : CAVE.active ? null : edgeName();
  const nm = CAVE.active ? CAVE.m : nearMark(player.position.x, player.position.z), b = act ? 'a' + act.kind : nm ? 'm' + nm.id : place ? 'p' + place : nearRiver(player.position.x, player.position.z, 4) ? -2 : biomeArgmax(player.position.x, player.position.z);
  if (b !== lastBiome) {
    lastBiome = b; const el = document.getElementById('biome');
    el.textContent = act ? ACTS[act.kind] : nm ? nm.name : place ? place : b === -2 ? 'Rivière' : BIOMES[b].name; el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  }
}

// ════════════════════════════════════════════════════════════════════
//  Client du Worker du monde (worker.js, assemblé par tools/build.mjs)
//  · caches d'altitude et de biomes : demandés à l'avance autour du joueur (gwPrefetch), si bien que la
//    génération des tronçons ne calcule presque plus jamais de relief sur le fil principal ;
//  · peinture du sol (gwPaint) : faite dans le Worker, l'ombre des arbres est ajoutée ici.
//  Sans Worker (ou s'il plante), tout retombe sur le calcul local d'avant.
// ════════════════════════════════════════════════════════════════════
const GW = { w: null, gen: 0, pend: new Set(), paints: new Map(), fail: false };
const GW_WAIT = { wait: true };   // valeur « j'attends le Worker » rendue par les générateurs : streamWorld passe à l'image suivante
function gwStart() {
  if (ASSETS || GW.w || GW.fail || typeof Worker === 'undefined') return;
  try { GW.w = new Worker(new URL('worker.js' + new URL(import.meta.url).search, import.meta.url), { type: 'module' }); }
  catch (e) { GW.fail = true; GW.w = null; return; }
  GW.w.onmessage = e => {
    const m = e.data; if (m.type === 'ready' || m.gen !== GW.gen) return;
    const k = ckey(m.cx, m.cz);
    if (m.type === 'caches') {
      if (!bCaches.has(k)) cacheSet(bCaches, k, m.b, B_LIMIT);
      if (!hCaches.has(k)) cacheSet(hCaches, k, m.h, H_LIMIT);
      GW.pend.delete(k);
    } else if (m.type === 'paint') GW.paints.set(k, m);
  };
  GW.w.onerror = e => { console.warn('Worker du monde indisponible, calcul sur la page :', e.message); GW.fail = true; GW.w = null; GW.pend.clear(); };
}
function gwReset() {   // nouveau monde : mêmes graines et décalages que la page
  gwStart(); GW.gen++; GW.pend.clear(); GW.paints.clear(); SW.done.clear(); SW.job = null;
  if (GW.w) GW.w.postMessage({ type: 'init', gen: GW.gen, seed: worldSeed, pathPh, climOff, gOff: { c: gOff.c, r: gOff.r, l: gOff.l }, river: { on: river.on, o: river.o }, clearing: [clearing.x, clearing.y] });
}
function gwWantCaches(cx, cz) {   // vrai si les deux caches sont là ; sinon les demande (une fois)
  const k = ckey(cx, cz); if (bCaches.has(k) && hCaches.has(k)) return true;
  if (GW.w && !GW.pend.has(k)) { GW.pend.add(k); GW.w.postMessage({ type: 'caches', gen: GW.gen, cx, cz }); }
  return false;
}
function gwPrefetch(pcx, pcz, R) {   // anneaux autour du joueur, du plus proche au plus lointain, au plus 6 demandes en vol
  if (!GW.w) return;
  for (let r = 0; r <= R && GW.pend.size < 6; r++)
    for (let i = -r; i <= r && GW.pend.size < 6; i++) for (let j = -r; j <= r; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      gwWantCaches(pcx + i, pcz + j); if (GW.pend.size >= 6) break;
    }
}
function* gwPaint(cx, cz) {
  const k = ckey(cx, cz), chalets = [];
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) chalets.push([ckey(cx + i, cz + j), chaletSites(cx + i, cz + j).map(c => ({ x: c.x, z: c.z, side: c.side, vil: c.vil }))]);
  const marks = marksAround(cx * CHK + CHK / 2, cz * CHK + CHK / 2).map(m => ({ ox: m.ox, oz: m.oz, cr: m.cr, path: m.path, pw: m.pw, rp: m.rp, rpw: m.rpw, holes: m.holes, vil: m.vil && { x: m.vil.x, z: m.vil.z, r: m.vil.r, lanes: m.vil.lanes } }));
  GW.paints.delete(k); GW.w.postMessage({ type: 'paint', gen: GW.gen, cx, cz, chalets, marks });
  const t0 = performance.now();
  while (!GW.paints.has(k)) { if (!GW.w || performance.now() - t0 > 8000) return yield* paintGround(cx, cz); yield GW_WAIT; }
  const r = GW.paints.get(k); GW.paints.delete(k); return r;
}
// débogage : canopee.gw (état), canopee.gwCheck(cx, cz) compare la peinture du Worker à celle de la page
setTimeout(() => { if (window.canopee) Object.assign(window.canopee, { gw: GW, gwCheck: async (cx, cz) => {
  const g = gwPaint(cx, cz); let r; while (!(r = g.next()).done) await new Promise(f => setTimeout(f, 10));
  const l = paintGround(cx, cz); let q; do q = l.next(); while (!q.done);
  let dD = 0, dM = 0; for (let i = 0; i < r.value.D.length; i++) dD = Math.max(dD, Math.abs(r.value.D[i] - q.value.D[i])); for (let i = 0; i < r.value.MD.length; i++) dM = Math.max(dM, Math.abs(r.value.MD[i] - q.value.MD[i]));
  const k = ckey(cx, cz), hb = hCaches.get(k); let dH = null; if (hb) { const g2 = new Float32Array(hb); hCaches.delete(k); const h2 = heightCache(cx, cz); dH = 0; for (let i = 0; i < h2.length; i++) dH = Math.max(dH, Math.abs(h2[i] - g2[i])); }
  return { worker: !!GW.w, maxDiffColor: dD, maxDiffMask: dM, maxDiffHeight: dH };
} }); }, 0);
setTimeout(() => { if (window.canopee) window.canopee.sw = SW; if (window.canopee) window.canopee.dbgSites = (cx, cz) => { const T = f => { const t = performance.now(); f(); return +(performance.now() - t).toFixed(1); };
  return { marks: T(() => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) marksInChunk(cx + i, cz + j); }), marksAround: T(() => marksAround(cx * CHK + 1, cz * CHK + 1)),
    chalets: T(() => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) chaletSites(cx + i, cz + j); }), trees: T(() => treeSites(cx, cz)) }; }; }, 0);
// ── Préparation des emplacements (lieux remarquables, chalets, arbres) des tronçons qui vont arriver.
// Ces calculs sont d'un seul tenant (jusqu'à ~50 ms pour un lieu remarquable) : on les fait à l'avance, un
// morceau par image, pour que la génération du tronçon ne les trouve plus qu'en cache.
const SW = { done: new Set(), job: null, R: 5 };   // = IMP.R : les imposteurs lointains ont besoin des arbres tirés
function* siteWarm(cx, cz) {
  for (const _ of riverWarm(cx, cz)) if (overBudget(1.5)) yield;   // rivières qui pourraient passer par ici : une source à la fois
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) while (!gwWantCaches(cx + i, cz + j)) { if (!GW.w) return; yield GW_WAIT; }
  for (let ki = 0; ki < MARKS.length; ki++) {
    const G = MARKS[ki].G, seen = new Set();
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const sx = Math.floor((cx + i) / G), sz = Math.floor((cz + j) / G), k = sx + ',' + sz; if (seen.has(k)) continue; seen.add(k);
      if (overBudget(1.5)) yield; markSite(ki, sx, sz);
    }
  }
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { if (overBudget(1.5)) yield; marksInChunk(cx + i, cz + j); chaletSites(cx + i, cz + j); }
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { yield; treeSites(cx + i, cz + j); }
}
function warmSites(pcx, pcz, ms) {
  if (!GW.w || ASSETS || SW.off) return;
  const t0 = performance.now();
  while (performance.now() - t0 < ms) {
    if (!SW.job) {
      let best = null, bd = 1e9;
      for (let i = -SW.R; i <= SW.R; i++) for (let j = -SW.R; j <= SW.R; j++) {
        const k = ckey(pcx + i, pcz + j), ch = chunks.get(k), d = Math.hypot(i, j);
        if (SW.done.has(k) || (ch && ch.state === 'ready') || d >= bd) continue;
        best = [pcx + i, pcz + j, k]; bd = d;
      }
      if (!best) return;
      SW.cur = best[2]; SW.job = siteWarm(best[0], best[1]);
    }
    const gt = genT0; genT0 = performance.now(); const r = SW.job.next(); genT0 = gt;
    if (r.done) { SW.done.add(SW.cur); SW.job = null; if (SW.done.size > 400) SW.done.delete(SW.done.values().next().value); }
    else if (r.value === GW_WAIT) return;
  }
}
// ════════════════════════════════════════════════════════════════════
//  Imposteurs : les arbres des tronçons lointains (au-delà de ceux qui sont chargés) en panneaux tournés
//  vers la caméra. Chaque variante d'arbre est cuite une fois par monde dans un atlas :
//   · tCol : couleur (albédo, sans lumière) ;
//   · tNrm : normale approximative (couronne arrondie, tronc cylindrique) + masque du feuillage en alpha.
//  À l'affichage, la lumière du ciel et du soleil est recalculée avec ces normales (jour, nuit, météo), le
//  feuillage caduc prend les teintes de saison et tombe en hiver, la neige se dépose sur le dessus.
//  Les emplacements sont ceux des vrais arbres (treeSites), donc la relève à l'approche est discrète.
// ════════════════════════════════════════════════════════════════════
const IMP = { R: 5, ATW: 2048, ATH: 1024, CELL: 128, PAD: 4, cells: null, rtC: null, rtN: null, mat: null, meshes: new Map(), quad: null, on: true };
function bakeImpostors() {
  if (ASSETS || !P) return;
  const { ATW, ATH, CELL, PAD } = IMP, NX = ATW / CELL;
  if (!IMP.rtC) {
    IMP.rtC = new THREE.WebGLRenderTarget(ATW, ATH, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    IMP.rtN = new THREE.WebGLRenderTarget(ATW, ATH, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  }
  const sc = new THREE.Scene(), mesh = new THREE.Mesh(); sc.add(mesh);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -50, 50); cam.position.set(0, 0, 10); cam.lookAt(0, 0, 0);
  const nrmMat = (src, leaf, center) => new THREE.ShaderMaterial({
    uniforms: { map: { value: src.map || null }, useMap: { value: src.map ? 1 : 0 }, aT: { value: src.alphaTest || 0 }, leaf: { value: leaf ? 1 : 0 }, ctr: { value: center } },
    vertexShader: 'varying vec3 vP; varying vec2 vUv; void main(){ vP = position; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform sampler2D map; uniform float useMap, aT, leaf; uniform vec3 ctr; varying vec3 vP; varying vec2 vUv;
      void main(){ if (useMap > 0.5 && texture2D(map, vUv).a < aT) discard;
        vec3 n = leaf > 0.5 ? normalize((vP - ctr) * vec3(1., 0.85, 1.) + vec3(0., 0.4, 0.)) : normalize(vec3(vP.x, 0.12, vP.z) + vec3(0., 0., 0.35));
        gl_FragColor = vec4(n * 0.5 + 0.5, leaf); }`,
    side: THREE.DoubleSide,
  });
  const colMat = src => new THREE.MeshBasicMaterial({ map: src.map || null, color: src.color, vertexColors: src.vertexColors, alphaTest: src.alphaTest || 0, side: THREE.DoubleSide });
  const oldClear = renderer.getClearColor(new THREE.Color()), oldA = renderer.getClearAlpha(), oldRT = renderer.getRenderTarget();
  renderer.setClearColor(0x000000, 0);
  for (const rt of [IMP.rtC, IMP.rtN]) { rt.scissorTest = false; rt.viewport.set(0, 0, ATW, ATH); renderer.setRenderTarget(rt); renderer.clear(); }
  const cells = {}, made = [];
  let idx = 0;
  for (const kind of Object.keys(P.protos)) {
    cells[kind] = [];
    P.protos[kind].forEach((pr, vi) => {
      if (idx >= NX * (ATH / CELL)) { cells[kind].push(null); return; }
      const box = new THREE.Box3(), parts = [];
      const pm = protoMats(kind, pr);
      if (pr.trunk) { pr.trunk.computeBoundingBox(); box.union(pr.trunk.boundingBox); parts.push([pr.trunk, pm.trunk, false]); }
      if (pr.leaves) { pr.leaves.computeBoundingBox(); box.union(pr.leaves.boundingBox); parts.push([pr.leaves, pm.leaves, true]); }
      const hw = Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z), h = box.max.y - box.min.y;
      if (h < 1.3) { cells[kind].push(null); return; }   // buissons bas : pas d'imposteur (invisibles de loin)
      // cadrage : carré centré sur le tronc, la base en bas ; le plus grand des deux côtés remplit la case
      const side = Math.max(2 * hw, h), cx = (idx % NX) * CELL, cy = Math.floor(idx / NX) * CELL, inner = CELL - 2 * PAD;
      cam.left = -side / 2; cam.right = side / 2; cam.bottom = box.min.y; cam.top = box.min.y + side; cam.updateProjectionMatrix();
      const ctr = pr.leaves ? pr.leaves.boundingBox.getCenter(new THREE.Vector3()) : new THREE.Vector3();
      for (const [rt, pass] of [[IMP.rtC, 0], [IMP.rtN, 1]]) {
        rt.viewport.set(cx + PAD, cy + PAD, inner, inner); rt.scissor.set(cx + PAD, cy + PAD, inner, inner); rt.scissorTest = true;
        renderer.setRenderTarget(rt);
        for (const [geo, src, leaf] of parts) {
          const m = pass ? nrmMat(src, leaf, ctr) : colMat(src); made.push(m);
          mesh.geometry = geo; mesh.material = m; renderer.render(sc, cam);
        }
      }
      // uv du rectangle utile (la case est carrée, le panneau garde les proportions de l'arbre)
      const u0 = (cx + PAD + inner * (0.5 - hw / side)) / ATW, v0 = (cy + PAD) / ATH;
      cells[kind].push({ u: [u0, v0, inner * (2 * hw / side) / ATW, inner * (h / side) / ATH], w: 2 * hw, h, y0: box.min.y,
        dec: pm.leaves === M.leaves || pm.leaves === M.willow ? 1 : pm.leaves === M.bush ? 0.45 : 0 });
      idx++;
    });
  }
  for (const rt of [IMP.rtC, IMP.rtN]) { rt.scissorTest = false; rt.viewport.set(0, 0, ATW, ATH); }
  renderer.setRenderTarget(oldRT); renderer.setClearColor(oldClear, oldA);
  made.forEach(m => m.dispose());
  IMP.cells = cells;
  for (const m of IMP.meshes.values()) disposeImp(m);
  IMP.meshes.clear();
}
function impMaterial() {
  if (IMP.mat) return IMP.mat;
  IMP.mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      tCol: { value: null }, tNrm: { value: null }, uCamR: { value: new THREE.Vector3(1, 0, 0) }, uCamU: { value: new THREE.Vector3(0, 1, 0) },
      uSky: { value: new THREE.Color() }, uGnd: { value: new THREE.Color() }, uSunC: { value: new THREE.Color() }, uSunD: { value: new THREE.Vector3(0, 1, 0) },
      uSeasW: U.uSeasW, uSnow: U.uSnow, uSnowB: U.uSnowB,
    }]),
    vertexShader: /* glsl */`
      attribute vec3 aPos; attribute vec2 aSz; attribute vec4 aUV; attribute vec4 aExt; attribute float aDec;
      uniform vec3 uCamR, uCamU;
      varying vec2 vUv; varying vec3 vTint, vR, vF; varying float vSeas, vDec, vH;
      #include <fog_pars_vertex>
      void main() {
        vec3 R = normalize(vec3(uCamR.x, 0., uCamR.z)), Up = normalize(mix(vec3(0., 1., 0.), uCamU, 0.45));   // un peu penché vers la caméra quand elle regarde d'en haut
        vec3 wp = aPos + R * (position.x * aSz.x) + Up * (position.y * aSz.y);
        vUv = aUV.xy + vec2(position.x + 0.5, position.y) * aUV.zw;
        vTint = aExt.rgb; vSeas = aExt.a; vDec = aDec; vR = R; vF = normalize(cross(R, vec3(0., 1., 0.)));   // vers la caméra vH = aPos.x * 0.37 + aPos.z * 0.71;
        vec4 mvPosition = viewMatrix * vec4(wp, 1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tCol, tNrm; uniform vec3 uSky, uGnd, uSunC, uSunD; uniform vec4 uSeasW; uniform float uSnow, uSnowB;
      varying vec2 vUv; varying vec3 vTint, vR, vF; varying float vSeas, vDec, vH;
      #include <fog_pars_fragment>
      float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        vec4 c = texture2D(tCol, vUv); if (c.a < 0.4) discard;
        vec4 nm = texture2D(tNrm, vUv); vec3 nb = normalize(nm.rgb * 2. - 1.);
        vec3 n = normalize(nb.x * vR + nb.y * vec3(0., 1., 0.) + nb.z * vF);
        vec3 alb = c.rgb / max(c.a, 0.001) * vTint;
        float leaf = step(0.5, nm.a);
        // saisons (feuillage caduc) : mêmes teintes que les vrais arbres, en plus simple
        float k = clamp(vSeas * 1.5, 0., 1.) * vDec * leaf;
        if (k > 0.) {
          float L = dot(alb, vec3(0.2126, 0.7152, 0.0722)), hs = h21(floor(vUv * 400.) + vH);
          vec3 au = (hs < 0.35 ? vec3(0.82, 0.52, 0.03) : hs < 0.72 ? vec3(0.85, 0.25, 0.02) : vec3(0.62, 0.06, 0.03)) * (0.3 + L * 2.2);
          vec3 wi = mix(alb, vec3(0.42, 0.25, 0.1) * (0.3 + L * 2.), 0.85), sp = alb * vec3(0.92, 1.18, 0.72);
          alb = mix(alb, alb * uSeasW.y + sp * uSeasW.x + au * uSeasW.z + wi * uSeasW.w, k);
          if (h21(floor(vUv * 300.) + vH * 1.3) < (uSeasW.w * 0.85 + uSeasW.z * 0.12) * k) discard;   // chute des feuilles
        }
        float cov = uSnow * smoothstep(0.42, 0.8, vSeas + uSnowB);
        alb = mix(alb, vec3(0.6, 0.64, 0.72), cov * smoothstep(-0.2, 0.55, n.y) * 0.6);
        vec3 irr = mix(uGnd, uSky, 0.5 + 0.5 * n.y) + uSunC * max(dot(n, uSunD), 0.) * 0.75;
        gl_FragColor = vec4(alb * irr * 0.31831, 1.);
        #include <fog_fragment>
      }`,
    fog: true, side: THREE.DoubleSide,
  });
  return IMP.mat;
}
function disposeImp(m) { if (m.parent) m.parent.remove(m); m.geometry.dispose(); }
const _impW = new Float32Array(NB);
function buildImpChunk(cx, cz) {
  const ts = treeSites(cx, cz), C = IMP.cells, list = [];
  // saisonnalité du tronçon (climat brut au centre : pas besoin du cache des biomes) ; l'altitude s'ajoute par arbre
  climateWeights(cx * CHK + CHK / 2, cz * CHK + CHK / 2, _impW); let s0 = 0; for (let k = 0; k < NB; k++) s0 += _impW[k] * SEAS_B[k];
  for (const t of ts) {
    const arr = C[t.kind]; if (!arr) continue;
    const cell = arr[Math.min(arr.length - 1, (t.vi * arr.length) | 0)]; if (!cell) continue;
    list.push([t, cell]);
  }
  if (!IMP.quad) IMP.quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const g = new THREE.InstancedBufferGeometry(); g.index = IMP.quad.index; g.setAttribute('position', IMP.quad.attributes.position);
  const n = list.length, aPos = new Float32Array(n * 3), aSz = new Float32Array(n * 2), aUV = new Float32Array(n * 4), aExt = new Float32Array(n * 4), aDec = new Float32Array(n);
  list.forEach(([t, c], i) => {
    const hs = hash3(Math.round(t.x * 10), Math.round(t.z * 10), 5) / 4294967296;
    aPos.set([t.x, t.h + c.y0 * t.s, t.z], i * 3); aSz.set([c.w * t.s, c.h * t.s], i * 2); aUV.set(c.u, i * 4);
    aExt.set([0.85 + hs * 0.27, 0.9 + ((hs * 7) % 1) * 0.2, 0.8 + ((hs * 13) % 1) * 0.25, clamp(s0 + smooth(TREELINE - 4, SNOWLINE, t.h) * 0.5)], i * 4); aDec[i] = c.dec;
  });
  g.setAttribute('aPos', new THREE.InstancedBufferAttribute(aPos, 3)); g.setAttribute('aSz', new THREE.InstancedBufferAttribute(aSz, 2));
  g.setAttribute('aUV', new THREE.InstancedBufferAttribute(aUV, 4)); g.setAttribute('aExt', new THREE.InstancedBufferAttribute(aExt, 4)); g.setAttribute('aDec', new THREE.InstancedBufferAttribute(aDec, 1));
  g.instanceCount = n;
  const m = new THREE.Mesh(g, impMaterial()); m.frustumCulled = false; m.castShadow = m.receiveShadow = false;
  m.userData.cx = cx; m.userData.cz = cz;
  scene.add(m); return m;
}
const _impV = new THREE.Vector3();
function updateImpostors() {
  if (ASSETS || !worldRoot || !IMP.cells) return;
  const mat = impMaterial(), u = mat.uniforms;
  u.tCol.value = IMP.rtC.texture; u.tNrm.value = IMP.rtN.texture;
  u.uCamR.value.setFromMatrixColumn(camera.matrixWorld, 0); u.uCamU.value.setFromMatrixColumn(camera.matrixWorld, 1);
  u.uSky.value.copy(hemi.color).multiplyScalar(hemi.intensity); u.uGnd.value.copy(hemi.groundColor).multiplyScalar(hemi.intensity);
  u.uSunC.value.copy(sun.color).multiplyScalar(sun.intensity); u.uSunD.value.copy(sunDir).normalize();
  const pcx = Math.floor(camTarget.x / CHK), pcz = Math.floor(camTarget.z / CHK), R = IMP.R;
  // visibles là où le vrai tronçon n'est pas prêt ; on oublie ceux qui sortent de la zone
  for (const [k, m] of IMP.meshes) {
    const d = Math.max(Math.abs(m.userData.cx - pcx), Math.abs(m.userData.cz - pcz));
    if (d > R + 1) { disposeImp(m); IMP.meshes.delete(k); continue; }
    const ch = chunks.get(k); m.visible = IMP.on && d <= R && !(ch && ch.state === 'ready');
  }
  // un nouveau tronçon d'imposteurs par image au plus, le plus proche d'abord ; seulement si ses arbres sont déjà tirés
  let best = null, bd = 1e9;
  for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
    const k = ckey(pcx + i, pcz + j), d = Math.hypot(i, j); if (d >= bd || IMP.meshes.has(k)) continue;
    const ch = chunks.get(k); if (ch && ch.state === 'ready') continue;
    if (!SW.done.has(k) && !siteCache.has('t' + k)) continue;
    best = [pcx + i, pcz + j, k]; bd = d;
  }
  if (best) IMP.meshes.set(best[2], buildImpChunk(best[0], best[1]));
}
setTimeout(() => { if (window.canopee) Object.assign(window.canopee, { imp: IMP, cam: (pitch, dist, yaw) => { if (pitch != null) camPitchT = camPitch = pitch; if (dist != null) camDistT = camDist = dist; if (yaw != null) camYawT = camYaw = yaw; } }); }, 0);
// ════════════════════════════════════════════════════════════════════
//  Personnage, lanterne, particules
// ════════════════════════════════════════════════════════════════════
// ── Personnages : silhouettes géométriques douces, couleurs pastel (inspiration « Monument Valley »)
const CHARS = [
  { id: 'lapin', name: 'Petit lapin' },
  { id: 'voyageur', name: 'Voyageur à l’écharpe' },
  { id: 'renard', name: 'Renard à l’écharpe' },
  { id: 'menthe', name: 'Menthe au chapeau de paille' },
  { id: 'rando', name: 'Randonneur au sac à dos' },
];
// ── Low poly à facettes : sommets décalés selon leur position (les sommets partagés bougent ensemble, pas de trous)
const lpMat = (hex) => patch(new THREE.MeshLambertMaterial({ color: hex, flatShading: true }), { reveal: false, weather: false });
function lpJitter(geo, amt, seed = 1) {
  const p = geo.attributes.position, h = (x, y, z, k) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + k * 19.3 + seed * 7.1) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
  for (let i = 0; i < p.count; i++) {
    const x = +p.getX(i).toFixed(4), y = +p.getY(i).toFixed(4), z = +p.getZ(i).toFixed(4);
    p.setXYZ(i, x + h(x, y, z, 1) * amt, y + h(x, y, z, 2) * amt, z + h(x, y, z, 3) * amt);
  }
  geo.computeVertexNormals(); return geo;
}
const charMat = (hex, glow = 0) => patch(new THREE.MeshLambertMaterial({ color: hex, emissive: hex, emissiveIntensity: glow }), { reveal: false, weather: false });
const lathe = (pts, seg = 24) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
function makeCharacter(id) {
  const group = new THREE.Group(), anims = [], eyes = [], ctl = { look: null, sleep: 0 }; let gait = null, rigAt = null;   // rigAt : [parent, x, y, z, échelle] du bâton de la lanterne   // ctl.look : cap imposé à la tête (activités)
  const add = (geo, m, x = 0, y = 0, z = 0, parent = group) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.castShadow = me.receiveShadow = true; parent.add(me); return me; };
  // l'avant du personnage regarde vers -z
  if (id === 'lapin') {
    const fur = charMat('#f3ece2'), pink = charMat('#f2a7a0'), dark = charMat('#2b2522');
    const body = new THREE.Group(); group.add(body);
    add(new THREE.SphereGeometry(0.2, 18, 14), fur, 0, 0.21, 0.03, body).scale.set(1, 0.95, 1.15);        // corps en œuf
    add(new THREE.SphereGeometry(0.09, 12, 10), fur, 0, 0.2, 0.25, body);                                    // queue pompon
    for (const sx of [-1, 1]) {
      add(new THREE.SphereGeometry(0.075, 12, 8), fur, sx * 0.12, 0.06, 0.12, body).scale.set(1, 0.6, 1.7);  // pattes arrière
      add(new THREE.SphereGeometry(0.04, 10, 8), fur, sx * 0.07, 0.05, -0.13, body).scale.set(1, 0.8, 1.3);  // pattes avant
    }
    rigAt = [body, 0.05, 0.3, -0.1, 0.72];
    const head = new THREE.Group(); head.position.set(0, 0.42, -0.1); body.add(head);
    add(new THREE.SphereGeometry(0.14, 18, 14), fur, 0, 0, 0, head).scale.set(1.05, 0.95, 1);
    for (const sx of [-1, 1]) {
      add(new THREE.SphereGeometry(0.05, 10, 8), fur, sx * 0.055, -0.05, -0.1, head);                          // joues
      const ey = add(new THREE.SphereGeometry(0.022, 8, 6), dark, sx * 0.075, 0.025, -0.115, head); eyes.push(closed => { ey.scale.y = closed ? 0.25 : 1; });   // yeux
      add(new THREE.SphereGeometry(0.02, 8, 6), pink, sx * 0.1, -0.035, -0.105, head).scale.set(1.4, 0.7, 0.5); // pommettes
    }
    add(new THREE.SphereGeometry(0.02, 8, 6), pink, 0, -0.02, -0.145, head);                                   // nez
    const ears = [];
    for (const sx of [-1, 1]) {
      const ear = new THREE.Group(); ear.position.set(sx * 0.06, 0.1, 0.01); ear.rotation.z = -sx * 0.18; head.add(ear);
      add(new THREE.SphereGeometry(0.05, 12, 10), fur, 0, 0.17, 0, ear).scale.set(0.9, 3.6, 0.55);
      add(new THREE.SphereGeometry(0.03, 10, 8), pink, 0, 0.17, -0.022, ear).scale.set(0.9, 4.2, 0.4);
      ears.push([ear, sx]);
    }
    // démarche sautillée : grands bonds, étirement en l'air, tassement à l'atterrissage, oreilles qui suivent
    gait = (w, mv) => {
      const ph = (w * 0.55) % Math.PI, up = Math.sin(ph);
      group.position.y = up * 0.26 * mv;
      body.rotation.x = -Math.cos(ph) * 0.35 * mv;
      body.scale.set(1 + (1 - up) * 0.08 * mv, 1 + (up - 0.5) * 0.14 * mv, 1);
      ears.forEach(([e, sx]) => { e.rotation.x = 0.15 + Math.cos(ph) * 0.45 * mv; e.rotation.z = -sx * (0.18 + (1 - up) * 0.15 * mv); });
    };
    anims.push((t, w) => { head.rotation.z = Math.sin(t * 0.9) * 0.06; head.rotation.y += ((ctl.look ?? 0) - head.rotation.y) * 0.08; head.rotation.x = ctl.sleep * 0.35; ears[0][0].rotation.y = Math.sin(t * 3.1) * 0.08; });
  } else if (id === 'voyageur') {
    // voyageur : le corbeau, avec une petite écharpe rouge nouée au cou (rayures dorées, deux pans qui flottent)
    const ink = charMat('#2e333b'), rim = charMat('#eef0ea'), pupil = charMat('#1e3a36'), red = charMat('#a3352c'), gold = charMat('#e0aa48', 0.12);
    const body = new THREE.Group(); body.position.y = 0.3; group.add(body);
    rigAt = [body, 0.05, 0.27, -0.2, 1];   // tout le bâton avancé devant le corps
    add(lathe([[0, 0], [0.19, 0], [0.21, 0.05], [0.18, 0.16], [0.11, 0.4], [0.07, 0.6], [0, 0.61]]), ink, 0, 0, 0, body);   // corps du corbeau
    add(new THREE.ConeGeometry(0.05, 0.16, 4).rotateX(Math.PI / 2 + 0.5), ink, 0, 0.06, 0.2, body);
    const scarf = new THREE.Group(); scarf.position.y = 0.545; body.add(scarf);
    add(new THREE.TorusGeometry(0.085, 0.042, 8, 18).rotateX(Math.PI / 2).scale(1, 0.85, 1), red, 0, 0, 0, scarf);   // tour de cou
    add(new THREE.SphereGeometry(0.036, 8, 6).scale(1.1, 0.9, 0.8), red, -0.03, -0.01, 0.088, scarf);             // nœud, dans la nuque
    const tails = [];   // deux pans inégaux qui pendent dans le dos, en 4 segments articulés pour onduler
    for (const [ox, len, ry] of [[-0.05, 0.34, 0.14], [0.0, 0.27, -0.08]]) {
      let par = new THREE.Group(); par.position.set(ox, -0.015, 0.1); par.rotation.y = ry; scarf.add(par);
      const segs = [par], n = 4, sl = len / n;
      for (let k = 0; k < n; k++) {
        add(new THREE.BoxGeometry(0.09 - k * 0.003, sl + 0.006, 0.018).translate(0, -sl / 2, 0), red, 0, 0, 0, par);
        if (k < n - 1) { const nx = new THREE.Group(); nx.position.y = -sl; par.add(nx); segs.push(nx); par = nx; }
      }
      for (let k = 0; k < 5; k++) add(new THREE.BoxGeometry(0.009, 0.028, 0.009), red, -0.034 + k * 0.017, -sl - 0.012, 0, par);   // franges
      tails.push(segs);
    }
    let scT = 0, wS0 = null;
    // tête : celle du corbeau (dôme, yeux cerclés, plume en crête), avec un bec nettement plus court
    const head = new THREE.Group(); head.position.set(0, 0.72, 0.02); body.add(head);
    add(new THREE.SphereGeometry(0.16, 20, 14), ink, 0, 0.01, 0.02, head).scale.set(0.86, 1.05, 1.15);
    const beak = new THREE.ConeGeometry(0.13, 0.28, 4, 1); beak.rotateY(Math.PI / 4); beak.rotateX(-Math.PI / 2 - 0.12); beak.scale(0.95, 0.85, 1);
    add(beak, ink, 0, -0.04, -0.2, head);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Group(); eye.position.set(sx * 0.137, 0.035, 0.02); eye.rotation.y = sx * Math.PI / 2; head.add(eye);
      const er = add(new THREE.CircleGeometry(0.068, 24), rim, 0, 0, 0.004, eye); er.scale.set(0.82, 1, 1);
      const ep = add(new THREE.CircleGeometry(0.05, 24), pupil, 0.012 * sx, 0, 0.008, eye); ep.scale.set(0.78, 1, 1);
      eyes.push(closed => { er.visible = !closed; ep.scale.y = closed ? 0.14 : 1; ep.position.x = closed ? 0 : 0.012 * sx; });   // fermé : un trait sombre
    }
    add(new THREE.ConeGeometry(0.025, 0.1, 4).rotateX(0.6), ink, 0, 0.17, 0.06, head);
    const legs = [];
    for (const sx of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(sx * 0.06, 0.32, 0.01); group.add(hip);
      add(new THREE.CylinderGeometry(0.016, 0.013, 0.32, 6), ink, 0, -0.16, 0, hip);
      add(new THREE.ConeGeometry(0.03, 0.11, 4).rotateX(-Math.PI / 2).scale(1, 0.35, 1), ink, 0, -0.31, -0.04, hip);
      legs.push([hip, sx]);
    }
    let mvS = 0, wS = 0;
    gait = (w, mv) => {
      mvS += (mv - mvS) * 0.05; wS = w;
      legs.forEach(([h, sx]) => { h.rotation.x = Math.sin(w + (sx > 0 ? Math.PI : 0)) * 0.5 * mv; });
      body.position.y = 0.3 + Math.abs(Math.cos(w)) * 0.025 * mv;
      // l'écharpe flotte derrière : plus on va vite (pas plus rapides), plus elle se soulève et ondule
      scT += 0.016 * (1 + mvS * 1.5); const sp = Math.min(1.6, mvS * (0.4 + Math.min(0.4, Math.abs(w - (wS0 ?? w))) * 4)); wS0 = w;
      tails.forEach((segs, i) => segs.forEach((p, k) => {
        const wave = Math.sin(scT * 3.2 - k * 0.9 + i * 1.7) * (0.03 + 0.07 * sp) * (0.5 + k * 0.25);   // ondulation lente et discrète
        p.rotation.x = k === 0 ? -(0.22 + sp * 0.4) + wave * 0.4 : wave - sp * 0.06;
        p.rotation.z = Math.sin(scT * 2.1 + k * 0.7 + i * 2.1) * (0.015 + 0.035 * sp) * (k + 1) * 0.5;
      }));
    };
    anims.push((t) => {
      head.rotation.y = ctl.look !== null ? head.rotation.y + (ctl.look - head.rotation.y) * 0.08 : ctl.sleep > 0 ? head.rotation.y * 0.95 : Math.sin(t * 0.5) * 0.3 * (Math.sin(t * 0.19) > 0.3 ? 1 : 0.15);
      head.rotation.x = ctl.sleep * (0.42 + Math.sin(t * 1.1) * 0.05);   // tête qui tombe en avant, respiration lente
    });
  } else if (id === 'renard') {
    // renard, proportions « chibi » : grosse tête, très grandes oreilles, petit corps sur pattes courtes,
    // queue touffue presque aussi grosse que lui qui ondule au vent, longue écharpe verte et chapeau de paille conique
    const fur = charMat('#e0783a'), cream = charMat('#f6ead6'), dark = charMat('#2b2522'), straw = charMat('#dcb86c'), band = charMat('#a3352c'), gold = charMat('#e0aa48', 0.12);
    const cape = charMat('#3f6b6a');
    const body = new THREE.Group(); body.position.y = 0.17; group.add(body);
    rigAt = [body, 0.06, 0.2, -0.2, 0.8];
    add(lathe([[0, 0], [0.12, 0], [0.145, 0.05], [0.13, 0.15], [0.09, 0.25], [0, 0.27]]), fur, 0, 0, 0, body);          // petit corps en poire
    add(new THREE.SphereGeometry(0.075, 12, 10), cream, 0, 0.12, -0.065, body).scale.set(1, 1.2, 0.6);                    // ventre crème
    // longue écharpe verte : tour de cou, nœud sur le côté, deux longs pans articulés qui flottent au vent
    const scarf = new THREE.Group(); scarf.position.y = 0.27; body.add(scarf);
    add(new THREE.TorusGeometry(0.085, 0.04, 8, 18).rotateX(Math.PI / 2).scale(1, 0.85, 1), cape, 0, 0, 0, scarf);
    add(new THREE.SphereGeometry(0.035, 8, 6).scale(1.1, 0.9, 0.8), cape, 0.06, -0.01, 0.065, scarf);
    const sTails = [];
    for (const [ox, len, ry] of [[0.07, 0.5, 0.25], [0.035, 0.38, 0.05]]) {
      let par = new THREE.Group(); par.position.set(ox, -0.015, 0.08); par.rotation.y = ry; scarf.add(par);
      const segs = [par], n = 6, sl = len / n;
      for (let k = 0; k < n; k++) {
        add(new THREE.BoxGeometry(0.075 - k * 0.002, sl + 0.006, 0.016).translate(0, -sl / 2, 0), cape, 0, 0, 0, par);
        if (k < n - 1) { const nx = new THREE.Group(); nx.position.y = -sl; par.add(nx); segs.push(nx); par = nx; }
      }
      for (let k = 0; k < 4; k++) add(new THREE.BoxGeometry(0.009, 0.026, 0.009), cape, -0.027 + k * 0.018, -sl - 0.011, 0, par);   // franges
      sTails.push(segs);
    }
    // grosse tête ronde, museau court et pointu, grands yeux, très grandes oreilles
    const head = new THREE.Group(); head.position.set(0, 0.4, -0.01); body.add(head);
    add(new THREE.SphereGeometry(0.16, 20, 16), fur, 0, 0, 0, head).scale.set(1.08, 0.95, 1);
    add(new THREE.ConeGeometry(0.085, 0.17, 14).rotateX(-Math.PI / 2), fur, 0, -0.045, -0.19, head).scale.set(1, 0.75, 1);    // museau
    add(new THREE.ConeGeometry(0.075, 0.15, 14).rotateX(-Math.PI / 2), cream, 0, -0.07, -0.18, head).scale.set(1, 0.55, 1);   // dessous crème
    add(new THREE.SphereGeometry(0.024, 8, 6), dark, 0, -0.04, -0.275, head);                                                 // truffe
    for (const sx of [-1, 1]) {
      add(new THREE.SphereGeometry(0.07, 12, 10), cream, sx * 0.1, -0.06, -0.06, head).scale.set(0.9, 0.7, 1);                 // joues
      const ey = add(new THREE.SphereGeometry(0.028, 10, 8), dark, sx * 0.078, 0.02, -0.135, head); ey.scale.set(0.9, 1.1, 0.6);
      const hl = add(new THREE.SphereGeometry(0.008, 6, 5), cream, sx * 0.078 + 0.008, 0.035, -0.152, head);               // reflet
      eyes.push(closed => { ey.scale.y = closed ? 0.18 : 1.1; hl.visible = !closed; });
    }
    const ears = [];
    for (const sx of [-1, 1]) {
      const ear = new THREE.Group(); ear.position.set(sx * 0.09, 0.09, 0.02); ear.rotation.z = -sx * 0.55; head.add(ear);
      add(new THREE.ConeGeometry(0.08, 0.33, 4).rotateY(Math.PI / 4).scale(1, 1, 0.45), fur, 0, 0.165, 0, ear);
      add(new THREE.ConeGeometry(0.05, 0.2, 4).rotateY(Math.PI / 4).scale(1, 1, 0.3), cream, 0, 0.14, -0.014, ear);
      add(new THREE.ConeGeometry(0.032, 0.09, 4).rotateY(Math.PI / 4).scale(1, 1, 0.5), dark, 0, 0.29, 0, ear);
      ears.push([ear, sx]);
    }
    // chapeau de paille conique posé entre les oreilles, ruban rouge
    const hat = new THREE.Group(); hat.position.set(0, 0.125, 0.015); hat.rotation.x = 0.12; head.add(hat);
    add(new THREE.ConeGeometry(0.21, 0.11, 22, 1).translate(0, 0.055, 0), straw, 0, 0, 0, hat);
    add(new THREE.CylinderGeometry(0.215, 0.215, 0.008, 22), straw, 0, 0.002, 0, hat);
    add(new THREE.CylinderGeometry(0.095, 0.105, 0.018, 18, 1, true), band, 0, 0.062, 0, hat);
    add(new THREE.SphereGeometry(0.015, 6, 5), straw, 0, 0.112, 0, hat);
    // pattes courtes, chaussettes sombres
    const legs = [];
    for (const sx of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(sx * 0.06, 0.19, 0.01); group.add(hip);
      add(new THREE.CylinderGeometry(0.03, 0.024, 0.09, 6), fur, 0, -0.045, 0, hip);
      add(new THREE.CylinderGeometry(0.024, 0.022, 0.08, 6), dark, 0, -0.13, 0, hip);
      add(new THREE.SphereGeometry(0.034, 8, 6), dark, 0, -0.175, -0.02, hip).scale.set(0.95, 0.55, 1.4);
      legs.push([hip, sx]);
    }
    // grosse queue : segments qui gonflent puis s'affinent, bout crème
    const tail = []; let par = new THREE.Group(); par.position.set(0, 0.07, 0.11); par.rotation.x = 1.0; body.add(par);
    const TR = [0.05, 0.085, 0.11, 0.115, 0.1, 0.07], TL = 0.08;
    for (let k = 0; k < TR.length; k++) {
      add(new THREE.SphereGeometry(TR[k], 12, 10), k === TR.length - 1 ? cream : fur, 0, TL * 0.6, 0, par).scale.set(1, 1.3, 1);
      tail.push(par);
      if (k < TR.length - 1) { const nx = new THREE.Group(); nx.position.y = TL; nx.rotation.x = -0.14; par.add(nx); par = nx; }
    }
    let mvS = 0, tT = 0;
    gait = (w, mv) => {   // petits pas rapides, le corps se dandine
      mvS += (mv - mvS) * 0.05;
      legs.forEach(([h, sx]) => { h.rotation.x = Math.sin(w * 1.3 + (sx > 0 ? Math.PI : 0)) * 0.8 * mv; });
      body.position.y = 0.17 + Math.abs(Math.cos(w * 1.3)) * 0.03 * mv;
      body.rotation.z = Math.sin(w * 1.3) * 0.06 * mv;
      body.rotation.x = -0.06 * mvS;
    };
    anims.push((t) => {
      const wind = U.uWind ? U.uWind.value : 0.5; tT += 0.016 * (1 + mvS * 1.2 + wind * 0.6);
      tail.forEach((p, k) => {
        p.rotation.y = Math.sin(tT * 2.4 - k * 0.7) * (0.06 + 0.1 * wind + 0.05 * mvS) * (0.6 + k * 0.25);
        p.rotation.z = Math.sin(tT * 1.7 - k * 0.5 + 1) * (0.03 + 0.05 * wind) * (0.5 + k * 0.2);
        if (k === 0) p.rotation.x = 1.0 + mvS * 0.4 + Math.sin(tT * 1.3) * 0.05;
      });
      // écharpe : les pans se soulèvent derrière avec la vitesse et ondulent avec le vent
      sTails.forEach((segs, i) => segs.forEach((p, k) => {
        const wave = Math.sin(tT * 3.2 - k * 0.8 + i * 1.7) * (0.04 + 0.06 * wind + 0.08 * mvS) * (0.5 + k * 0.2);
        p.rotation.x = k === 0 ? -(0.3 + mvS * 0.7 + 0.1 * wind) + wave * 0.4 : wave - mvS * 0.05;
        p.rotation.z = Math.sin(tT * 2.1 + k * 0.7 + i * 2.1) * (0.015 + 0.03 * wind) * (k + 1) * 0.5;
      }));
      ears.forEach(([e, sx], i) => { e.rotation.x = -mvS * 0.25 + Math.max(0, Math.sin(t * 0.7 + i * 2.3) - 0.96) * 6; });   // oreilles couchées en courant, frémissement
      head.rotation.y = ctl.look !== null ? head.rotation.y + (ctl.look - head.rotation.y) * 0.08 : ctl.sleep > 0 ? head.rotation.y * 0.95 : Math.sin(t * 0.45) * 0.28 * (Math.sin(t * 0.17) > 0.3 ? 1 : 0.15);
      head.rotation.x = ctl.sleep * (0.4 + Math.sin(t * 1.1) * 0.05);
    });
  } else if (id === 'menthe' || id === 'rando') {
    // petits bonshommes low poly : grosse tête ronde à facettes, yeux noirs, bouche-trait, bras courts, jambes droites.
    // menthe : vert d'eau, chapeau de paille effrangé, foulard rouge rayé blanc noué devant.
    // rando : vert mousse, bob kaki, écharpe orange à chevrons jaunes et franges, sac à dos brun à rabat rouge + tapis roulé.
    const RD = id === 'rando';
    group.scale.setScalar(1.35);
    const skin = lpMat(RD ? '#5d8a3c' : '#a9d6c6'), dark = lpMat('#1f2224');
    const scarfM = lpMat('#ffffff'); scarfM.vertexColors = true;
    const [cA, cB] = RD ? ['#d8602a', '#e9a93c'] : ['#c93a2e', '#f1e6dc'];
    const stripes = (geo, f) => {   // motif bicolore en couleurs de sommets, par triangle (géométrie non indexée)
      geo = geo.index ? geo.toNonIndexed() : geo; const p = geo.attributes.position, c = new Float32Array(p.count * 3);
      const A = new THREE.Color(cA), B = new THREE.Color(cB);
      for (let i = 0; i < p.count; i += 3) {
        const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
        const col = f(cx, cy, cz) ? B : A; for (let k = 0; k < 3; k++) col.toArray(c, (i + k) * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); return geo;
    };
    const body = new THREE.Group(); body.position.y = 0.2; group.add(body);
    rigAt = [body, 0.06, 0.2, -0.22, 0.85];
    // torse : capsule tronquée à 7 côtés, un peu plus large en bas
    add(lpJitter(lathe([[0, -0.02], [0.105, -0.01], [0.12, 0.06], [0.11, 0.16], [0.085, 0.24], [0, 0.26]], 7), 0.006, RD ? 4 : 3), skin, 0, 0, 0, body);
    const scarf = new THREE.Group(); scarf.position.set(0, 0.235, 0); body.add(scarf);
    const knotTails = [];   // [groupe, sens, inclinaison de repos]
    if (RD) {
      // écharpe épaisse : col orange à chevrons, un long pan qui pend devant à gauche, franges au bout
      add(stripes(new THREE.TorusGeometry(0.088, 0.04, 5, 14).rotateX(Math.PI / 2).scale(1, 0.85, 1), (x, y, z) => { const a = (Math.atan2(z, x) + Math.PI) / (Math.PI * 2) * 14; return Math.floor(a + (y > 0 ? 0.5 : 0)) % 2 === 0 && Math.abs(y) < 0.03; }), scarfM, 0, 0, 0, scarf);
      const tl = new THREE.Group(); tl.position.set(-0.055, -0.01, -0.1); tl.rotation.set(-0.12, 0, 0.12); scarf.add(tl);
      add(stripes(new THREE.BoxGeometry(0.05, 0.16, 0.016, 2, 6, 1).translate(0, -0.08, 0), (x, y) => { const k = Math.floor(-y / 0.027); return k >= 1 && k <= 4 && Math.abs(((-y / 0.027) % 1) - 0.5 - x * 6) < 0.3; }), scarfM, 0, 0, 0, tl);
      for (let k = 0; k < 4; k++) add(new THREE.BoxGeometry(0.009, 0.026, 0.01), lpMat(cA), -0.018 + k * 0.012, -0.172, 0, tl);
      knotTails.push([tl, -1, 0.12]);
    } else {
      // foulard : col torique rayé, triangle pointant vers le bas devant, nœud et deux petits pans
      add(stripes(new THREE.TorusGeometry(0.085, 0.032, 5, 12).rotateX(Math.PI / 2).scale(1, 0.8, 1), (x, y, z) => Math.floor((Math.atan2(z, x) + Math.PI) / (Math.PI * 2) * 12) % 3 === 0), scarfM, 0, 0, 0, scarf);
      add(stripes(new THREE.ConeGeometry(0.07, 0.11, 3, 1).rotateZ(Math.PI).scale(1.2, 1, 0.35), (x, y) => Math.floor((y + 0.06) / 0.035) % 2 === 1), scarfM, 0, -0.06, -0.075, scarf);
      add(new THREE.IcosahedronGeometry(0.03, 0).scale(1.2, 0.9, 0.8), lpMat(cA), 0, -0.005, -0.095, scarf);
      for (const sx of [-1, 1]) {
        const tl = new THREE.Group(); tl.position.set(sx * 0.02, -0.01, -0.1); tl.rotation.z = sx * 0.7; scarf.add(tl);
        add(stripes(new THREE.BoxGeometry(0.035, 0.08, 0.012, 1, 3, 1).translate(0, -0.04, 0), (x, y) => Math.floor(-y / 0.027) % 2 === 1), scarfM, 0, 0, 0, tl);
        knotTails.push([tl, sx, sx * 0.7]);
      }
    }
    if (RD) {
      // sac à dos : corps brun, rabat et poche rouges, boucles, bretelles, tapis de sol roulé dessus
      const pack = new THREE.Group(); pack.position.set(0, 0.13, 0.13); pack.rotation.x = -0.08; body.add(pack);
      const brown = lpMat('#7b4b2e'), red = lpMat('#b5432e'), tan = lpMat('#cdb071'), buckle = lpMat('#d8b45a');
      add(lpJitter(new THREE.BoxGeometry(0.2, 0.22, 0.1, 2, 2, 1), 0.006, 21), brown, 0, 0, 0.02, pack);
      add(lpJitter(new THREE.BoxGeometry(0.205, 0.08, 0.108, 2, 1, 1), 0.004, 22), red, 0, 0.085, 0.022, pack);   // rabat
      add(new THREE.BoxGeometry(0.11, 0.07, 0.035), red, 0, -0.04, 0.085, pack);                                     // poche avant
      add(new THREE.BoxGeometry(0.03, 0.015, 0.01), buckle, 0, -0.01, 0.105, pack);
      for (const sx of [-1, 1]) {
        add(new THREE.BoxGeometry(0.018, 0.11, 0.008), red, sx * 0.05, 0.05, 0.078, pack);                            // sangles du rabat
        add(new THREE.BoxGeometry(0.04, 0.09, 0.05), brown, sx * 0.115, -0.03, 0.02, pack);                           // poches latérales
        const st = add(new THREE.BoxGeometry(0.022, 0.2, 0.012), lpMat('#8a5a36'), sx * 0.07, 0.11, -0.115, body);    // bretelles devant
        st.rotation.x = 0.12;
        add(new THREE.BoxGeometry(0.022, 0.012, 0.24), lpMat('#8a5a36'), sx * 0.07, 0.215, 0.0, body);               // sur l'épaule
      }
      add(lpJitter(new THREE.CylinderGeometry(0.04, 0.04, 0.27, 7).rotateZ(Math.PI / 2), 0.004, 23), tan, 0, 0.145, 0.03, pack);   // tapis roulé
      for (const sx of [-1, 1]) add(new THREE.CylinderGeometry(0.043, 0.043, 0.014, 7).rotateZ(Math.PI / 2), red, sx * 0.075, 0.145, 0.03, pack);
      knotTails.pack = pack;
    }
    // grosse tête à facettes
    const head = new THREE.Group(); head.position.set(0, 0.42, 0); body.add(head);
    add(lpJitter(new THREE.IcosahedronGeometry(0.19, 1), 0.012, RD ? 6 : 5).scale(1.02, 0.97, 1), skin, 0, 0, 0, head);
    for (const sx of [-1, 1]) {
      const ey = add(new THREE.IcosahedronGeometry(0.024, 0).scale(0.85, 1.15, 0.45), dark, sx * 0.075, 0.0, -0.172, head);
      ey.rotation.y = sx * 0.4; eyes.push(closed => { ey.scale.y = closed ? 0.18 : 1; });
    }
    add(new THREE.BoxGeometry(0.05, 0.007, 0.01), dark, 0, -0.055, -0.183, head);   // bouche-trait
    const hat = new THREE.Group(); head.add(hat);
    if (RD) {
      // bob kaki : calotte haute à 8 pans aplatie dessus, bande plus sombre, bord tombant tout autour
      const khaki = lpMat('#c3ad6c'), khakiD = lpMat('#93804a'), khakiB = lpMat('#c3ad6c'); khakiB.side = THREE.DoubleSide;
      hat.position.set(0, 0.095, 0.0); hat.rotation.set(0.06, 0, -0.04);
      add(lpJitter(lathe([[0.165, 0], [0.16, 0.08], [0.14, 0.15], [0.08, 0.18], [0, 0.185]], 8), 0.007, 31), khaki, 0, 0, 0, hat);
      add(new THREE.CylinderGeometry(0.163, 0.166, 0.035, 8, 1, true), khakiD, 0, 0.025, 0, hat);
      add(lpJitter(lathe([[0.16, 0.01], [0.215, -0.025], [0.27, -0.065]], 10), 0.005, 32), khakiB, 0, 0, 0, hat);
    } else {
      // chapeau de paille : calotte basse à 8 pans, ruban rosé, large bord effrangé un peu tombant
      const straw = lpMat('#d9b366'), strawD = lpMat('#c69a4e'), ribbon = lpMat('#c98d72');
      hat.position.set(0, 0.125, 0.01); hat.rotation.set(0.1, 0, -0.08);
      add(lpJitter(lathe([[0.135, 0], [0.13, 0.06], [0.105, 0.11], [0.05, 0.135], [0, 0.135]], 8), 0.006, 7), straw, 0, 0, 0, hat);
      const brimG = (() => {   // anneau à bord dentelé, pente vers l'extérieur
        const N = 40, pos = [], idx = [];
        for (let i = 0; i < N; i++) {
          const a = i / N * Math.PI * 2, ro = 0.29 + (i % 2 ? 0.02 : -0.012) + Math.sin(i * 2.3) * 0.008;
          pos.push(Math.cos(a) * 0.13, 0.005, Math.sin(a) * 0.13, Math.cos(a) * 0.21, -0.012, Math.sin(a) * 0.21, Math.cos(a) * ro, -0.04 - (i % 2) * 0.006, Math.sin(a) * ro);
        }
        for (let i = 0; i < N; i++) { const j = (i + 1) % N, a = i * 3, b = j * 3; idx.push(a, b, a + 1, b, b + 1, a + 1, a + 1, b + 1, a + 2, b + 1, b + 2, a + 2); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
      })();
      const strawB = lpMat('#d9b366'); strawB.side = THREE.DoubleSide;
      add(brimG, strawB, 0, 0, 0, hat);
      add(new THREE.CylinderGeometry(0.138, 0.138, 0.03, 8, 1, true), ribbon, 0, 0.018, 0, hat);
      add(new THREE.TorusGeometry(0.215, 0.006, 3, 24).rotateX(Math.PI / 2), strawD, 0, -0.014, 0, hat);   // tressage du bord
    }
    const hatZ = hat.rotation.z;
    // bras courts qui pendent, légèrement écartés
    const arms = [];
    for (const sx of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(sx * 0.1, 0.2, 0); sh.rotation.z = sx * 0.22; body.add(sh);
      add(lpJitter(new THREE.CylinderGeometry(0.036, 0.03, 0.2, 6).translate(0, -0.1, 0), 0.004, 9 + sx), skin, 0, 0, 0, sh);
      add(new THREE.IcosahedronGeometry(0.032, 0), skin, 0, -0.2, 0, sh);
      arms.push([sh, sx]);
    }
    // jambes droites un peu épaisses
    const legs = [];
    for (const sx of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(sx * 0.055, 0.2, 0); group.add(hip);
      add(lpJitter(new THREE.CylinderGeometry(0.048, 0.044, 0.2, 6).translate(0, -0.1, 0), 0.004, 12 + sx), skin, 0, 0, 0, hip);
      add(new THREE.CylinderGeometry(0.044, 0.05, 0.02, 6), skin, 0, -0.19, -0.01, hip).scale.set(1, 1, 1.2);
      legs.push([hip, sx]);
    }
    let mvS = 0;
    gait = (w, mv) => {   // marche raide et tranquille, bras en balancier, petit roulis de la grosse tête
      mvS += (mv - mvS) * 0.05;
      legs.forEach(([h, sx]) => { h.rotation.x = Math.sin(w + (sx > 0 ? Math.PI : 0)) * 0.55 * mv; });
      arms.forEach(([a, sx]) => { a.rotation.x = Math.sin(w + (sx > 0 ? 0 : Math.PI)) * 0.5 * mv; a.rotation.z = sx * (0.22 + 0.08 * mvS); });
      body.position.y = 0.2 + Math.abs(Math.cos(w)) * 0.02 * mv;
      body.rotation.z = Math.sin(w) * 0.035 * mv;
    };
    anims.push((t) => {
      const wind = U.uWind ? U.uWind.value : 0.5;
      knotTails.forEach(([tl, sx, z0], i) => { tl.rotation.x = -mvS * 0.5 + Math.sin(t * 3 + i * 1.4) * (0.08 + 0.1 * wind); tl.rotation.z = z0 + Math.sin(t * 2.2 + i) * 0.06; });
      if (knotTails.pack) knotTails.pack.rotation.x = -0.08 - mvS * 0.05 + Math.sin(t * 6) * 0.015 * mvS;   // le sac ballotte un peu
      hat.rotation.z = hatZ + Math.sin(t * 1.3) * 0.02 * wind;
      head.rotation.z = Math.sin(t * 0.8) * 0.04;
      head.rotation.y = ctl.look !== null ? head.rotation.y + (ctl.look - head.rotation.y) * 0.08 : ctl.sleep > 0 ? head.rotation.y * 0.95 : Math.sin(t * 0.4) * 0.3 * (Math.sin(t * 0.21) > 0.3 ? 1 : 0.15);
      head.rotation.x = ctl.sleep * (0.35 + Math.sin(t * 1.1) * 0.05);
    });
  }
  group.traverse(o => { if (o.isMesh) o.userData.char = true; });
  return { group, gait, rigAt, anim: (t, w) => anims.forEach(f => f(t, w)), setEyes: closed => eyes.forEach(f => f(closed)), look: v => { ctl.look = v; }, sleep: k => { ctl.sleep = k; } };
}
const player = new THREE.Group();
// ── Lanterne de nuit : bâton de bois courbe porté dans le dos, qui passe au-dessus de l'épaule ;
//    au bout, une lanterne de fer à six vitres pend à un crochet et se balance (pendule entraîné par la marche).
//    Lumière : PointLight qui vacille + halo de brume analytique dans le post-traitement (lantV / lantC).
const lantRig = new THREE.Group(), lantPivot = new THREE.Group(), lantBody = new THREE.Group();
const lantSw = { ax: 0, az: 0, vx: 0, vz: 0, L: 0.2, pv: null, vel: new THREE.Vector3(), flick: 1, k: 0 };
const lantGlassMat = new THREE.MeshBasicMaterial({ color: 0xffc070 }), lantFlameMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
const lantern = new THREE.PointLight(0xffb36e, 0, 16, 1.15);
{
  const iron = charMat('#3a3431'), brass = charMat('#9a7038', 0.05), wood = charMat('#7e5232');
  const add = (geo, m, x, y, z, par = lantBody, shadow = true) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.castShadow = shadow; me.receiveShadow = true; par.add(me); return me; };
  // bâton : courbe douce du dos vers l'avant, bout légèrement retombant, nœud de corde au départ
  const tip = new THREE.Vector3(0.23, 0.62, -0.47);
  const curve = new THREE.CatmullRomCurve3([V(0, -0.06, 0.02), V(0.02, 0.2, 0.05), V(0.07, 0.48, -0.04), V(0.16, 0.64, -0.3), tip]);
  add(new THREE.TubeGeometry(curve, 20, 0.013, 5), wood, 0, 0, 0, lantRig);
  add(new THREE.TorusGeometry(0.02, 0.008, 4, 8).rotateX(Math.PI / 2), charMat('#c9b48a'), 0.012, 0.12, 0.045, lantRig);   // ligature
  add(new THREE.SphereGeometry(0.017, 6, 4), wood, tip.x, tip.y, tip.z, lantRig);                                         // embout
  lantPivot.position.copy(tip); lantRig.add(lantPivot); lantPivot.add(lantBody);
  // crochet + anse
  add(new THREE.CylinderGeometry(0.0045, 0.0045, 0.055, 4), iron, 0, -0.028, 0);
  add(new THREE.TorusGeometry(0.026, 0.0055, 4, 12, Math.PI), iron, 0, -0.082, 0).rotation.z = 0;
  // chapeau : toit hexagonal à deux pentes + bouton
  add(new THREE.SphereGeometry(0.011, 6, 4), brass, 0, -0.056, 0);
  add(new THREE.ConeGeometry(0.06, 0.04, 6), iron, 0, -0.1, 0);
  add(new THREE.CylinderGeometry(0.058, 0.052, 0.012, 6), brass, 0, -0.125, 0);
  // vitres lumineuses + montants + socle
  add(new THREE.CylinderGeometry(0.044, 0.04, 0.085, 6), lantGlassMat, 0, -0.174, 0, lantBody, false);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + Math.PI / 6; add(new THREE.BoxGeometry(0.008, 0.09, 0.008), iron, Math.cos(a) * 0.045, -0.174, Math.sin(a) * 0.045); }
  add(new THREE.CylinderGeometry(0.05, 0.056, 0.016, 6), brass, 0, -0.223, 0);
  add(new THREE.ConeGeometry(0.03, 0.018, 6).rotateX(Math.PI), iron, 0, -0.238, 0);
  // flamme visible à travers les vitres (dépasse un peu, non éclairée)
  const flame = add(new THREE.ConeGeometry(0.013, 0.04, 5), lantFlameMat, 0, -0.17, 0, lantBody, false); lantSw.flame = flame;
  lantern.position.set(0, -0.17, 0); lantBody.add(lantern);
  // deux papillons de nuit attirés par la lumière
  lantSw.moths = [0, 1].map(i => add(new THREE.PlaneGeometry(0.03, 0.018), new THREE.MeshBasicMaterial({ color: 0xd8cbb0, side: THREE.DoubleSide }), 0, -0.17, 0, lantPivot, false));
  lantRig.traverse(o => { if (o.isMesh) o.userData.char = true; });
}
const _lpw = new THREE.Vector3(), _lpq = new THREE.Quaternion(), _lpa = new THREE.Vector3();
function updateLantern(dt, t) {
  const S = lantSw;
  // vacillement : deux sinus + petite rafale aléatoire, lissés
  const gust = Math.random() < dt * 0.8 ? 0.82 : 1;
  const f = (0.92 + Math.sin(t * 11.3) * 0.035 + Math.sin(t * 23.1 + 1.7) * 0.025 + Math.sin(t * 5.3) * 0.02) * gust;
  S.flick += (f - S.flick) * Math.min(1, dt * 18);
  S.flame.scale.set(1, 0.85 + (S.flick - 0.9) * 3 + Math.sin(t * 17) * 0.08, 1);
  S.flame.rotation.z = Math.sin(t * 7.1) * 0.12;
  // pendule entraîné par l'accélération du point d'attache (dans le repère du bâton)
  lantPivot.getWorldPosition(_lpw);
  if (S.pv && dt > 0) {
    const v = _lpa.copy(_lpw).sub(S.pv).divideScalar(dt);
    if (v.lengthSq() > 400) v.set(0, 0, 0);   // téléportation
    const a = v.clone().sub(S.vel).divideScalar(dt); S.vel.lerp(v, Math.min(1, dt * 20));
    if (a.length() > 9) a.setLength(9);
    lantRig.getWorldQuaternion(_lpq).invert(); a.applyQuaternion(_lpq);
    const g = 9.8 / S.L, c = 3.2, sp = Math.min(1, v.length() / 2);
    const jig = Math.sin(t * 9.5) * sp * 6;   // à-coups des pas
    S.vx += ((a.z + jig) / S.L * Math.cos(S.ax) - g * Math.sin(S.ax) - c * S.vx) * dt;
    S.vz += (-a.x / S.L - g * Math.sin(S.az) - c * S.vz + Math.sin(t * 0.7) * 0.6) * dt;
    S.ax = clamp(S.ax + S.vx * dt, -0.9, 0.9); S.az = clamp(S.az + S.vz * dt, -0.9, 0.9);
  }
  S.pv = (S.pv || new THREE.Vector3()).copy(_lpw);
  lantPivot.rotation.set(S.ax, 0, S.az);
  lantBody.rotation.y += dt * 0.3 * Math.sin(t * 0.4);   // la lanterne tourne un peu sur son crochet
  // papillons : petites orbites erratiques autour des vitres
  S.moths.forEach((m, i) => {
    const ph = t * (2.6 + i * 0.9) + i * 2.4, r = 0.09 + Math.sin(t * 1.3 + i) * 0.03;
    m.position.set(Math.cos(ph) * r, -0.17 + Math.sin(t * 3.1 + i * 4) * 0.05, Math.sin(ph) * r);
    m.rotation.set(Math.sin(t * 40 + i) * 0.8, -ph, 0);
    m.visible = S.k > 0.6;
  });
}
// appelée par applyPreset : intensité selon l'heure × vacillement
function setLantern(p, pk) {
  const k = lantSw.k = clamp((p.lantern || 0) / 9), f = lantSw.flick;
  lantern.intensity = k * 4.2 * f;
  lantRig.visible = k > 0.08 && pk < 0.7;
  lantGlassMat.color.setRGB(1.0, 0.62, 0.28).multiplyScalar(0.3 + k * 1.05 * f);   // HDR : >1 accroche le halo du post-traitement
  lantFlameMat.color.setRGB(1.0, 0.85, 0.55).multiplyScalar(0.5 + k * 3 * f);
}
let charId = 'voyageur';
try { charId = localStorage.getItem('canopee.char3') || charId; } catch (e) {}
function setCharacter(id) {
  if (!CHARS.some(c => c.id === id)) id = 'voyageur';
  charId = id;
  if (player.userData.char) player.remove(player.userData.char.group);
  player.userData.char = makeCharacter(id);
  player.add(player.userData.char.group);
  const [par, x, y, z, k] = player.userData.char.rigAt;   // la lanterne passe d'un personnage à l'autre (même PointLight : pas de recompilation)
  par.add(lantRig); lantRig.position.set(x, y, z); lantRig.scale.setScalar(k); lantSw.L = 0.2 * k;
  try { localStorage.setItem('canopee.char3', id); } catch (e) {}
}
setCharacter(charId);
// ════════════════════════════════════════════════════════════════════
//  Chalets : rondins, toit de bardeaux à deux pans, balcon, volets, cheminée qui fume
// ════════════════════════════════════════════════════════════════════
const chaletMats = new Map();
function cMat(key, hex, opts = {}, mopts = {}) {
  const k = key + hex; if (chaletMats.has(k)) return chaletMats.get(k);
  const m = patch(new THREE.MeshLambertMaterial({ color: hex, ...mopts }), { reveal: true, ...opts }); chaletMats.set(k, m); return m;
}
const winMat = patch(new THREE.MeshLambertMaterial({ color: 0x2b3b48, emissive: 0xffc46a, emissiveIntensity: 0 }), { reveal: true });
const smokeMat = new THREE.MeshLambertMaterial({ color: 0xd8d8d2, transparent: true, opacity: 0.5, depthWrite: false });
const CHALET_V = [
  { wall: '#c48a4e', roof: '#5a4434', shutter: '#3f7a4a' },
  { wall: '#8f5c36', roof: '#6e6a66', shutter: '#b3423a' },
  { wall: '#d9a464', roof: '#6a4a36', shutter: '#3b6a8e' },
];
function makeChalet(vi) {
  const v = CHALET_V[vi % CHALET_V.length], g = new THREE.Group();
  const logs = cMat('logs', v.wall, { proc: 'logs' }), roofM = cMat('shingles', v.roof, { proc: 'shingles' }), stoneM = cMat('stone', '#a49c8c', { proc: 'stone' });
  const dark = cMat('plank', '#5e4128', { proc: 'plank' }), white = cMat('white', '#efe8da'), shut = cMat('plank', v.shutter, { proc: 'plank' }), red = cMat('flower', '#d8443a');
  const add = (geo, m, x, y, z, ry = 0) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.rotation.y = ry; me.castShadow = me.receiveShadow = true; g.add(me); return me; };
  const W = R(4.0, 4.8), D = R(4.8, 5.6), B = 0.55, WH = R(2.1, 2.5), RISE = W * 0.26, T = B + WH;
  add(new THREE.BoxGeometry(W + 0.3, 1.6, D + 0.3), stoneM, 0, B - 0.8, 0);                       // soubassement en pierre
  // murs en rondins, creux (on peut entrer) : 4 pans, la façade percée d'une porte
  const t = 0.16, dX = W * 0.22, DW = 1.1, DH = 1.85;
  const sideOf = (o, sd) => { o.userData.side = sd; return o; };   // pans de mur : masqués côté caméra quand on est dedans
  sideOf(add(new THREE.BoxGeometry(W, WH, t), logs, 0, B + WH / 2, D / 2 - t / 2), 'b');
  for (const sx of [-1, 1]) sideOf(add(new THREE.BoxGeometry(t, WH, D - 2 * t), logs, sx * (W / 2 - t / 2), B + WH / 2, 0), sx > 0 ? 'r' : 'l');
  { const l0 = -W / 2, l1 = dX - DW / 2, r0 = dX + DW / 2, r1 = W / 2, fz = -D / 2 + t / 2;
    sideOf(add(new THREE.BoxGeometry(l1 - l0, WH, t), logs, (l0 + l1) / 2, B + WH / 2, fz), 'f');
    sideOf(add(new THREE.BoxGeometry(r1 - r0, WH, t), logs, (r0 + r1) / 2, B + WH / 2, fz), 'f');
    sideOf(add(new THREE.BoxGeometry(DW, WH - DH, t), logs, dX, B + DH + (WH - DH) / 2, fz), 'f'); }
  add(new THREE.BoxGeometry(W - 0.02, 0.04, D - 0.02), cMat('plank', '#8a6240', { proc: 'plank' }), 0, B + 0.0, 0);   // plancher
  const tri = new THREE.Shape(); tri.moveTo(-W / 2, 0); tri.lineTo(W / 2, 0); tri.lineTo(0, RISE); tri.closePath();
  const gable = new THREE.ExtrudeGeometry(tri, { depth: D, bevelEnabled: false }); gable.translate(0, 0, -D / 2);
  add(gable, logs, 0, T, 0);                                                                       // pignons
  // toit à deux pans avec débord
  const a = Math.atan2(RISE, W / 2), hw = W / 2 + 0.95, L = hw / Math.cos(a), th = 0.18, len = D + 2.1;
  for (const sx of [-1, 1]) {
    const slab = add(new THREE.BoxGeometry(L, th, len), roofM, sx * (L / 2) * Math.cos(a), T + RISE - (L / 2) * Math.sin(a) + th * 0.6, 0);
    slab.rotation.z = -sx * a;
    const fascia = add(new THREE.BoxGeometry(L, 0.12, 0.08), dark, sx * (L / 2) * Math.cos(a), T + RISE - (L / 2) * Math.sin(a) + 0.02, -len / 2);
    fascia.rotation.z = -sx * a;
  }
  add(new THREE.BoxGeometry(0.22, 0.2, len + 0.05), dark, 0, T + RISE + 0.14, 0);                 // faîtage
  // grosses pierres posées sur le toit (lestage traditionnel)
  const rockG = new THREE.DodecahedronGeometry(0.16, 0), rockM = cMat('roofstone', '#8e8a80', {}, { flatShading: true });
  for (const sx of [-1, 1]) for (let k = 0; k < 7; k++) {
    const f = R(0.25, 0.8), zz = R(-len / 2 + 0.5, len / 2 - 0.5), d = f * L;
    const st = add(rockG, rockM, sx * d * Math.cos(a), T + RISE - d * Math.sin(a) + th + 0.08, zz); st.scale.set(R(0.8, 1.4), R(0.6, 0.9), R(0.8, 1.3)); st.rotation.set(R(0, 3), R(0, 3), R(0, 3));
  }
  // balcon sur le pignon avant
  const bw = W * 0.72, bz = -D / 2 - 0.45;
  add(new THREE.BoxGeometry(bw, 0.1, 0.9), dark, 0, T + 0.05, bz);
  add(new THREE.BoxGeometry(bw, 0.07, 0.07), dark, 0, T + 0.78, bz - 0.42);
  for (let k = 0; k <= 10; k++) add(new THREE.BoxGeometry(0.06, 0.7, 0.04), dark, -bw / 2 + k * bw / 10, T + 0.45, bz - 0.42);
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.12, T - B, 0.12), dark, sx * (bw / 2 - 0.05), B + (T - B) / 2, bz - 0.38).userData.roofy = true;
  // porte : un battant sur gonds qui s'ouvre vers l'intérieur quand on approche
  const door = new THREE.Group(); door.position.set(dX - DW / 2 + 0.02, B, -D / 2 + 0.05); g.add(door);
  { const leaf = new THREE.Mesh(new THREE.BoxGeometry(DW - 0.05, DH - 0.04, 0.06), dark); leaf.position.set((DW - 0.05) / 2, (DH - 0.04) / 2, 0); leaf.castShadow = leaf.receiveShadow = true; door.add(leaf);
    for (const yy of [0.35, DH - 0.4]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(DW - 0.15, 0.08, 0.03), cMat('plankD', '#4a3220')); bar.position.set((DW - 0.05) / 2, yy, -0.045); door.add(bar); }
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), cMat('iron', '#2e2c2a')); knob.position.set(DW - 0.17, 0.95, -0.06); door.add(knob); }
  door.userData.side = 'f'; add(new THREE.BoxGeometry(DW + 0.15, 0.1, 0.14), white, dX, B + DH + 0.02, -D / 2 - 0.03).userData.side = 'f';
  add(new THREE.BoxGeometry(1.25, 0.18, 0.6), stoneM, dX, B - 0.06, -D / 2 - 0.35);                    // marches
  add(new THREE.BoxGeometry(1.35, 0.2, 0.55), stoneM, dX, B * 0.5 - 0.1, -D / 2 - 0.85);
  // fenêtres : vitre (s'allume la nuit), cadre blanc, volets, jardinière fleurie
  const win = (x, y, z, ry, w = 0.7, h = 0.8, box = true) => {
    const grp = new THREE.Group(); grp.position.set(x, y, z); grp.rotation.y = ry; g.add(grp); grp.userData.side = Math.abs(ry) < 0.1 ? 'f' : x > 0 ? 'r' : 'l';
    const part = (geo, m, px, py, pz) => { const me = new THREE.Mesh(geo, m); me.position.set(px, py, pz); me.castShadow = me.receiveShadow = true; grp.add(me); };
    part(new THREE.BoxGeometry(w + 0.14, h + 0.14, 0.06), white, 0, 0, -0.02);
    part(new THREE.BoxGeometry(w, h, 0.06), winMat, 0, 0, -0.05);
    part(new THREE.BoxGeometry(0.05, h, 0.07), white, 0, 0, -0.07); part(new THREE.BoxGeometry(w, 0.05, 0.07), white, 0, 0, -0.07);
    for (const sx of [-1, 1]) part(new THREE.BoxGeometry(w * 0.5, h + 0.1, 0.05), shut, sx * (w * 0.75 + 0.08), 0, -0.04);
    if (box) { part(new THREE.BoxGeometry(w + 0.1, 0.16, 0.2), dark, 0, -h / 2 - 0.12, -0.12); for (let k = 0; k < 6; k++) part(new THREE.SphereGeometry(0.05, 6, 4), red, -w / 2 + 0.05 + k * (w - 0.1) / 5, -h / 2 - 0.02, -0.14); }
  };
  win(-W * 0.24, B + 1.25, -D / 2, 0);
  win(0, T + 0.55, -D / 2, 0, 0.6, 0.95, false);
  for (const sx of [-1, 1]) for (const zz of [-D * 0.22, D * 0.22]) win(sx * W / 2, B + 1.25, zz, -sx * Math.PI / 2);
  // cheminée
  const cx = W / 2 - t - 0.36, cz = 0.2, ch = T + RISE + 0.7;   // au-dessus de la cuisinière
  add(new THREE.BoxGeometry(0.55, ch - T, 0.55), stoneM, cx, T + (ch - T) / 2, cz);
  add(new THREE.BoxGeometry(0.7, 0.1, 0.7), dark, cx, ch + 0.05, cz);
  // tas de bois le long du mur
  const logG = new THREE.CylinderGeometry(0.11, 0.11, 0.9, 7).rotateX(Math.PI / 2), logC = cMat('woodpile', '#8a6240');
  for (let r = 0; r < 3; r++) for (let k = 0; k < 5 - r; k++) add(logG, logC, W / 2 + 0.25, B - 0.3 + 0.13 + r * 0.2, D * 0.05 + (k - (4 - r) / 2) * 0.23);
  g.userData.chimney = new THREE.Vector3(cx, ch + 0.15, cz);
  g.userData.size = [W, D];
  // tout ce qui est au-dessus des murs (toit, pignons, balcon, cheminée) : masqué quand on est dedans
  const roof = new THREE.Group(); g.add(roof);
  for (const o of [...g.children]) if (o !== roof && o !== door && (o.position.y >= T - 0.05 || o.userData.roofy)) roof.add(o);
  Object.assign(g.userData, { W, D, B, T, WH, t, dX, DW, door, roof, vi });
  return g;
}
// ════════════════════════════════════════════════════════════════════
//  Intérieur des chalets : lit, table, coin lecture, petite cuisine (cuisinière à bois, évier, vaisselier)
// ════════════════════════════════════════════════════════════════════
function homeLayout(u) {   // positions (repère du chalet) et emprises au sol des meubles
  if (u.layout) return u.layout(u);   // constructions de la 2e série : chacune fournit son plan
  const ix = u.W / 2 - u.t, iz = u.D / 2 - u.t, F = u.B;
  if (u.kind === 'cabin') {   // cabane : lit sous la fenêtre de droite, âtre et plan de travail à gauche, table sous la fenêtre de façade
    const bed = { x: ix - 0.47, z: iz - 0.96, w: 0.94, d: 1.92 }, hearth = { x: -u.W * 0.28, z: u.D * 0.25 };
    const L = { ix, iz, F, bed, hearth, counter: { x: -ix + 0.27, z0: -0.5, z1: hearth.z - 0.3 }, table: { x: 0.75, z: -iz + 0.42 }, stool: { x: 0.75, z: -iz + 0.98 },
      sleepAt: { x: bed.x - bed.w / 2 - 0.36, z: bed.z - 0.1 } };
    L.furn = [
      [bed.x - bed.w / 2, bed.z - bed.d / 2, ix, iz],
      [hearth.x - 0.25, hearth.z - 0.25, hearth.x + 0.4, hearth.z + 0.25],
      [-ix, L.counter.z0, -ix + 0.54, L.counter.z1],
      [L.table.x - 0.32, -iz, L.table.x + 0.32, L.table.z + 0.28],
      [L.stool.x - 0.17, L.stool.z - 0.17, L.stool.x + 0.17, L.stool.z + 0.17],
    ];
    return L;
  }
  const bed = { x: -ix + 0.62, z: iz - 1.04, w: 1.18, d: 2.06 };
  const L = {
    ix, iz, F, bed,
    night: { x: bed.x + 0.88, z: iz - 0.24 },
    trunk: { x: bed.x, z: bed.z - 1.3 },
    // les fenêtres latérales sont en z = ±0,22·D : évier sous la fenêtre avant droite, cuisinière entre les deux, vaisselier dans le coin
    counter: { x: ix - 0.31, z0: -iz + 0.95, z1: -0.22 },
    stove: { x: ix - 0.36, z: 0.2 },
    cup: { x: ix - 0.26, z: iz - 0.41 },
    wood: { x: ix - 0.2, z: u.D * 0.22 },
    table: { x: -0.3, z: -0.55 },
    arm: { x: -ix + 0.75, z: -iz + 0.45 },
    shelf: { x: -ix + 0.16, z: -u.D * 0.22 },   // bibliothèque basse, sous la fenêtre
    sleepAt: { x: bed.x + bed.w / 2 + 0.38, z: bed.z - 0.1 },
  };
  L.furn = [
    [bed.x - bed.w / 2, bed.z - bed.d / 2, bed.x + bed.w / 2, iz],
    [L.night.x - 0.2, L.night.z - 0.2, L.night.x + 0.2, iz],
    [L.trunk.x - 0.45, L.trunk.z - 0.22, L.trunk.x + 0.45, L.trunk.z + 0.22],
    [ix - 0.62, L.counter.z0, ix, L.counter.z1],
    [ix - 0.7, L.stove.z - 0.36, ix, L.stove.z + 0.36],
    [ix - 0.52, L.cup.z - 0.36, ix, L.cup.z + 0.36],
    [ix - 0.36, L.wood.z - 0.24, ix, L.wood.z + 0.24],
    [L.table.x - 0.47, L.table.z - 0.37, L.table.x + 0.47, L.table.z + 0.37],
    [L.table.x - 0.86, L.table.z - 0.2, L.table.x - 0.48, L.table.z + 0.2],
    [L.table.x + 0.48, L.table.z - 0.2, L.table.x + 0.86, L.table.z + 0.2],
    [L.arm.x - 0.36, L.arm.z - 0.36, L.arm.x + 0.36, L.arm.z + 0.36],
    [-ix, L.shelf.z - 0.46, -ix + 0.34, L.shelf.z + 0.46],
  ];
  return L;
}
function stripeTex(cols, n = 8, vertical = false) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  for (let i = 0; i < n; i++) { g.fillStyle = cols[i % cols.length]; if (vertical) g.fillRect(i * 64 / n, 0, 64 / n + 1, 64); else g.fillRect(0, i * 64 / n, 64, 64 / n + 1); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; return t;
}
const homeTex = {};
function addPane(h, x, y, z, ry, sd, inward, w = 0.7, hh = 0.8) {   // vitre vue de l'intérieur ; suit son mur (vue en coupe)
  const kp = Kit(), pg = new THREE.Group(), cer = cMat('ceramic', '#e9e3d6'); pg.position.set(x, y, z); pg.rotation.y = ry; pg.userData.side = sd;
  kp.box(cer, w + 0.14, hh + 0.14, 0.03, 0, 0, 0); kp.box(winInMat, w, hh, 0.04, 0, 0, 0); kp.box(cer, w + 0.14, 0.06, 0.2, 0, -hh / 2 - 0.06, inward * 0.08); kp.build(pg, false); h.g.add(pg);
}
function* cabinInteriorGen(h, R0, ig) {   // R0.k : kit courant ; R0.flush() le construit (une étape par image)
  const u = h.u, L = h.L, F = L.F, ix = L.ix, iz = L.iz;
  const wood = cMat('furn', '#9a6a40'), woodD = cMat('furnD', '#6a4528'), woodL = cMat('furnL', '#c79a68'), linen = cMat('linen', '#f1e9d8');
  const iron = cMat('iron', '#2e2c2a'), cer = cMat('ceramic', '#e9e3d6'), copper = cMat('copper', '#c0703e'), stoneM = cMat('stone', '#a49c8c', { proc: 'stone' });
  const red = cMat('quiltR', '#b3423a'), mus = cMat('quiltY', '#dcae4c'), green = cMat('greenF', '#5d8a4c'), fur = cMat('fur', '#c9b48e');
  addPane(h, 0.75, F + 1.15, -iz - 0.01, 0, 'f', 1, 0.5, 0.45);
  addPane(h, ix + 0.01, F + 1.15, 0.4, Math.PI / 2, 'r', -1, 0.4, 0.4);
  // lit étroit en rondins, édredon, peau de bête au pied
  const b = L.bed;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) R0.k.cyl(woodD, 0.06, 0.06, 0.5, b.x + sx * (b.w / 2 - 0.06), F + 0.25, b.z + sz * (b.d / 2 - 0.06), 7);
  R0.k.box(wood, b.w, 0.12, b.d, b.x, F + 0.3, b.z); R0.k.box(linen, b.w - 0.08, 0.15, b.d - 0.1, b.x, F + 0.43, b.z);
  R0.k.put(linen, new THREE.CapsuleGeometry(0.1, 0.4, 3, 8).rotateZ(Math.PI / 2), b.x, F + 0.57, iz - 0.28, 0, 0, 0, 1, 0.8, 1.2);
  const quilt = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.03, 0.07, b.d * 0.66), new THREE.MeshLambertMaterial({ map: quiltTex() })); quilt.position.set(b.x, F + 0.53, b.z - b.d * 0.16); quilt.castShadow = quilt.receiveShadow = true; ig.add(quilt);
  const flap = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.28, b.d * 0.66), quilt.material); flap.position.set(b.x - b.w / 2 - 0.03, F + 0.42, b.z - b.d * 0.16); ig.add(flap);
  R0.k.cyl(woodD, 0.07, 0.07, 0.8, b.x, F + 0.4, iz - 0.05, 7, 0, 0, Math.PI / 2); R0.k.box(wood, b.w, 0.6, 0.07, b.x, F + 0.5, iz - 0.04);
  R0.k.put(fur, new THREE.CircleGeometry(0.5, 9).rotateX(-Math.PI / 2), L.sleepAt.x + 0.05, F + 0.05, b.z, 0, 0, 0, 1, 1, 1.4);
  R0.flush(); yield;
  // âtre : foyer ouvert côté pièce, braises, crémaillère et marmite
  const hx = L.hearth.x + 0.25, hz = L.hearth.z;
  R0.k.box(stoneM, 0.3, 0.12, 0.7, hx + 0.1, F + 0.06, hz); R0.k.box(cMat('soot', '#1c1a18'), 0.04, 0.55, 0.36, hx + 0.005, F + 0.42, hz);
  for (let i = 0; i < 3; i++) R0.k.put(cMat('woodpile', '#8a6240'), new THREE.CylinderGeometry(0.04, 0.04, 0.3, 6).rotateX(Math.PI / 2), hx + 0.05, F + 0.17 + i * 0.03, hz + (i - 1) * 0.07, 0, i * 0.4, 0);
  for (let i = 0; i < 4; i++) R0.k.box(fireMat, 0.03, 0.04, 0.05, hx + 0.06, F + 0.16, hz - 0.1 + i * 0.07);
  R0.k.rod(iron, V(hx - 0.02, F + 0.78, hz), V(hx + 0.22, F + 0.7, hz), 0.012); R0.k.rod(iron, V(hx + 0.22, F + 0.7, hz), V(hx + 0.22, F + 0.55, hz), 0.008);
  R0.k.cyl(iron, 0.1, 0.12, 0.15, hx + 0.22, F + 0.46, hz, 12); R0.k.box(woodD, 0.08, 0.06, 0.6, hx + 0.02, F + 0.98, hz);   // manteau
  R0.k.cyl(copper, 0.035, 0.035, 0.1, hx + 0.02, F + 1.06, hz - 0.18, 8); R0.k.cyl(cer, 0.04, 0.04, 0.08, hx + 0.02, F + 1.05, hz + 0.15, 8);
  R0.flush(); yield;
  // plan de travail : bassine, pain, couteau ; étagère au-dessus ; seau d'eau et balai
  const co = L.counter, cl = co.z1 - co.z0, cz = (co.z0 + co.z1) / 2, cx = co.x;
  R0.k.box(wood, 0.54, 0.84, cl, cx, F + 0.42, cz); R0.k.box(woodL, 0.58, 0.05, cl + 0.02, cx + 0.01, F + 0.865, cz);
  R0.k.box(woodD, 0.02, 0.6, cl - 0.12, cx + 0.28, F + 0.44, cz);
  R0.k.cyl(cer, 0.17, 0.13, 0.1, cx + 0.02, F + 0.94, co.z0 + 0.25, 14); R0.k.cyl(cMat('sinkIn', '#7f8a90'), 0.15, 0.15, 0.01, cx + 0.02, F + 0.985, co.z0 + 0.25, 14);
  R0.k.put(mus, new THREE.CapsuleGeometry(0.05, 0.1, 3, 8).rotateZ(Math.PI / 2), cx + 0.03, F + 0.93, co.z1 - 0.2, 0, 0.5, 0);
  R0.k.box(woodL, 0.2, 0.02, 0.3, cx + 0.05, F + 0.9, cz + 0.05, 0.3);
  R0.k.box(woodD, 0.24, 0.03, cl, -ix + 0.12, F + 1.42, cz);
  for (let z = co.z0 + 0.1; z < co.z1 - 0.06; z += 0.15) R0.k.cyl([red, mus, cer, copper, green][((z * 10 + 50) | 0) % 5], 0.045, 0.045, 0.13, -ix + 0.12, F + 1.5, z, 8);
  R0.k.put(copper, new THREE.CylinderGeometry(0.09, 0.08, 0.06, 12).rotateZ(Math.PI / 2), -ix + 0.03, F + 1.15, cz - 0.15, 0, 0, 0); R0.k.put(copper, new THREE.CylinderGeometry(0.075, 0.07, 0.06, 12).rotateZ(Math.PI / 2), -ix + 0.03, F + 1.15, cz + 0.12, 0, 0, 0);
  R0.k.cyl(woodD, 0.12, 0.14, 0.26, -ix + 0.25, F + 0.13, co.z0 - 0.3, 10); R0.k.cyl(cMat('waterB', '#5a8aa0'), 0.11, 0.11, 0.01, -ix + 0.25, F + 0.25, co.z0 - 0.3, 10);
  R0.k.rod(woodL, V(-ix + 0.06, F + 0.25, co.z0 - 0.65), V(-ix + 0.1, F + 1.3, co.z0 - 0.6), 0.014); R0.k.cyl(mus, 0.04, 0.11, 0.25, -ix + 0.06, F + 0.12, co.z0 - 0.65, 8);
  R0.flush(); yield;
  // table sous la fenêtre, tabouret, bougie, tasse, livre ; tapis tressé
  const tb = L.table;
  R0.k.box(woodL, 0.64, 0.05, 0.56, tb.x, F + 0.74, tb.z); for (const sx of [-1, 1]) for (const sz of [-1, 1]) R0.k.box(wood, 0.06, 0.72, 0.06, tb.x + sx * 0.26, F + 0.37, tb.z + sz * 0.22);
  R0.k.cyl(wood, 0.17, 0.17, 0.05, L.stool.x, F + 0.46, L.stool.z, 10); for (let i = 0; i < 3; i++) { const a = i * 2.09; R0.k.rod(woodD, V(L.stool.x + Math.cos(a) * 0.12, F, L.stool.z + Math.sin(a) * 0.12), V(L.stool.x + Math.cos(a) * 0.08, F + 0.44, L.stool.z + Math.sin(a) * 0.08), 0.022); }
  R0.k.cyl(cer, 0.05, 0.05, 0.02, tb.x - 0.15, F + 0.775, tb.z, 8); R0.k.cyl(linen, 0.022, 0.022, 0.1, tb.x - 0.15, F + 0.83, tb.z, 8); R0.k.put(lampMat, new THREE.SphereGeometry(0.02, 6, 5), tb.x - 0.15, F + 0.9, tb.z, 0, 0, 0, 1, 1.6, 1);
  R0.k.cyl(red, 0.04, 0.035, 0.08, tb.x + 0.12, F + 0.8, tb.z + 0.05, 10); R0.k.box(green, 0.16, 0.035, 0.22, tb.x + 0.05, F + 0.78, tb.z - 0.12, 0.25);
  if (!homeTex.rug) homeTex.rug = stripeTex(['#8e3a2e', '#d9b56c', '#5d7a8e', '#d9b56c', '#8e3a2e', '#efe6d0'], 12);
  const rug = new THREE.Mesh(new THREE.CircleGeometry(0.55, 16).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: homeTex.rug })); rug.scale.set(1.3, 1, 1); rug.position.set(-0.15, F + 0.045, -0.35); rug.receiveShadow = true; ig.add(rug);
  R0.flush(); yield;
  // une lanterne et un chapeau pendus près de la porte
  R0.k.box(woodD, 0.4, 0.06, 0.04, u.dX - 0.12, F + 1.55, -iz + 0.02); R0.k.cyl(woodD, 0.15, 0.15, 0.02, u.dX - 0.22, F + 1.47, -iz + 0.13, 12, Math.PI / 2 - 0.2);
}
function quiltTex() {
  if (!homeTex.quilt) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const P = ['#b3423a', '#e0b050', '#f1e9d8', '#4f6f92', '#c8603a', '#7a9a5a']; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.fillStyle = P[(i * 3 + j * 5 + (i * j) % 4) % P.length]; g.fillRect(i * 8, j * 8, 8, 8); } g.strokeStyle = 'rgba(60,30,20,.35)'; for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 8, 0); g.lineTo(i * 8, 64); g.moveTo(0, i * 8); g.lineTo(64, i * 8); g.stroke(); } homeTex.quilt = new THREE.CanvasTexture(c); homeTex.quilt.colorSpace = THREE.SRGBColorSpace; homeTex.quilt.magFilter = THREE.NearestFilter; }
  return homeTex.quilt;
}
// l'intérieur se construit par étapes (une par image) pour ne pas provoquer d'à-coup quand on approche
function buildInterior(h) { if (h.built) return; const g = interiorGen(h); while (!g.next().done); }
function* interiorGen(h) {
  if (h.built) return; h.built = true;
  const u = h.g.userData, L = h.L, F = L.F, ix = L.ix, iz = L.iz, ig = new THREE.Group(); h.g.add(ig); h.ig = ig;
  let k = Kit(); const R0 = { get k() { return k; }, flush: () => { k.build(ig); k = Kit(); } };
  if (u.kind === 'cabin' || u.interior) { yield* (u.interior ? u.interior(h, R0, ig) : cabinInteriorGen(h, R0, ig)); R0.flush(); ig.traverse(o => { if (o.isMesh) o.receiveShadow = true; }); indoorMats(ig); return; }
  const wood = cMat('furn', '#9a6a40'), woodD = cMat('furnD', '#6a4528'), woodL = cMat('furnL', '#c79a68'), linen = cMat('linen', '#f1e9d8');
  const iron = cMat('iron', '#2e2c2a'), cer = cMat('ceramic', '#e9e3d6'), copper = cMat('copper', '#c0703e'), stoneM = cMat('stone', '#a49c8c', { proc: 'stone' });
  const red = cMat('quiltR', '#b3423a'), mus = cMat('quiltY', '#dcae4c'), blue = cMat('blueF', '#4f6f92'), green = cMat('greenF', '#5d8a4c');
  // plancher : lames en deux tons
  for (let x = -ix, i = 0; x < ix - 0.01; x += 0.22, i++) k.box(i % 3 === 1 ? woodL : wood, Math.min(0.215, ix - x), 0.03, iz * 2, x + Math.min(0.215, ix - x) / 2, F + 0.03, 0);
  // vitres vues de l'intérieur (ciel clair le jour, lueur la nuit)
  const pane = (x, y, z, ry, sd, inward) => addPane(h, x, y, z, ry, sd, inward);
  pane(-u.W * 0.24, F + 1.25, -iz - 0.01, 0, 'f', 1);
  for (const sx of [-1, 1]) for (const zz of [-u.D * 0.22, u.D * 0.22]) pane(sx * (ix + 0.01), F + 1.25, zz, Math.PI / 2, sx > 0 ? 'r' : 'l', -sx);
  R0.flush(); yield;
  // ── lit : cadre, matelas, oreiller, édredon en patchwork, tête de lit sculptée
  const b = L.bed;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(woodD, 0.1, 0.3, 0.1, b.x + sx * (b.w / 2 - 0.05), F + 0.15, b.z + sz * (b.d / 2 - 0.05));
  k.box(wood, b.w, 0.16, b.d, b.x, F + 0.3, b.z);
  k.box(linen, b.w - 0.1, 0.16, b.d - 0.12, b.x, F + 0.45, b.z + 0.02);
  k.put(linen, new THREE.CapsuleGeometry(0.11, 0.5, 3, 8).rotateZ(Math.PI / 2), b.x, F + 0.6, iz - 0.3, 0, 0, 0, 1, 0.8, 1.2);
  const quilt = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.04, 0.07, b.d * 0.68), new THREE.MeshLambertMaterial({ map: quiltTex() })); quilt.position.set(b.x, F + 0.555, b.z - b.d * 0.15); quilt.castShadow = quilt.receiveShadow = true; ig.add(quilt);
  for (const sx of [-1, 1]) { const flap = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.3, b.d * 0.68), quilt.material); flap.position.set(b.x + sx * (b.w / 2 + 0.035), F + 0.43, b.z - b.d * 0.15); ig.add(flap); }
  k.box(wood, b.w, 0.95, 0.08, b.x, F + 0.48, iz - 0.04); k.put(wood, new THREE.CylinderGeometry(b.w / 2, b.w / 2, 0.08, 16, 1, false, -Math.PI / 2, Math.PI), b.x, F + 0.95, iz - 0.04, Math.PI / 2, 0, 0, 1, 1, 0.3);
  k.put(woodL, new THREE.TorusGeometry(0.12, 0.025, 5, 6), b.x, F + 0.72, iz - 0.09);   // cœur découpé (motif)
  k.box(wood, b.w, 0.55, 0.08, b.x, F + 0.28, b.z - b.d / 2 + 0.04);
  // table de chevet, bougie ; malle au pied du lit
  const n = L.night; k.box(woodD, 0.4, 0.5, 0.4, n.x, F + 0.25, n.z); k.box(woodL, 0.36, 0.03, 0.02, n.x, F + 0.36, n.z - 0.2);
  k.cyl(cer, 0.07, 0.07, 0.02, n.x, F + 0.51, n.z); k.cyl(linen, 0.025, 0.025, 0.12, n.x, F + 0.58, n.z, 8);
  k.put(lampMat, new THREE.SphereGeometry(0.022, 6, 5), n.x, F + 0.66, n.z, 0, 0, 0, 1, 1.6, 1);
  k.put(blue, new THREE.BoxGeometry(0.16, 0.04, 0.22), n.x + 0.06, F + 0.52, n.z + 0.02, 0, 0.3, 0);
  const tr = L.trunk; k.box(woodD, 0.9, 0.38, 0.44, tr.x, F + 0.19, tr.z); k.put(woodD, new THREE.CylinderGeometry(0.22, 0.22, 0.9, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), tr.x, F + 0.38, tr.z, 0, 0, 0, 1, 0.35, 1);
  for (const sx of [-0.3, 0.3]) k.box(iron, 0.05, 0.42, 0.46, tr.x + sx, F + 0.22, tr.z);
  R0.flush(); yield;
  // ── tapis tressé sous la table
  if (!homeTex.rug) homeTex.rug = stripeTex(['#8e3a2e', '#d9b56c', '#5d7a8e', '#d9b56c', '#8e3a2e', '#efe6d0'], 12);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.4).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: homeTex.rug })); rug.position.set(L.table.x, F + 0.05, L.table.z); rug.receiveShadow = true; ig.add(rug);
  R0.flush(); yield;
  // ── table, deux chaises, lampe à pétrole, pain et pommes
  const tb = L.table;
  k.box(woodL, 0.94, 0.05, 0.74, tb.x, F + 0.76, tb.z);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(wood, 0.07, 0.72, 0.07, tb.x + sx * 0.4, F + 0.39, tb.z + sz * 0.3);
  for (const sx of [-1, 1]) {   // chaises tournées vers la table
    const cx = tb.x + sx * 0.67, cz = tb.z;
    k.box(wood, 0.4, 0.05, 0.4, cx, F + 0.46, cz);
    for (const a of [-1, 1]) for (const c of [-1, 1]) k.box(woodD, 0.045, 0.46, 0.045, cx + a * 0.17, F + 0.23, cz + c * 0.17);
    for (const c of [-1, 1]) k.box(woodD, 0.045, 0.5, 0.045, cx + sx * 0.18, F + 0.72, cz + c * 0.17);
    k.box(wood, 0.04, 0.16, 0.38, cx + sx * 0.18, F + 0.9, cz);
  }
  k.cyl(woodD, 0.07, 0.07, 0.02, tb.x + 0.12, F + 0.8, tb.z - 0.05); k.cyl(copper, 0.05, 0.035, 0.1, tb.x + 0.12, F + 0.86, tb.z - 0.05, 10);
  k.put(lampMat, new THREE.SphereGeometry(0.06, 10, 8), tb.x + 0.12, F + 0.97, tb.z - 0.05, 0, 0, 0, 1, 1.3, 1); k.cyl(copper, 0.03, 0.02, 0.04, tb.x + 0.12, F + 1.06, tb.z - 0.05, 8);
  k.cyl(cer, 0.13, 0.15, 0.06, tb.x - 0.18, F + 0.81, tb.z + 0.08, 12);
  for (let i = 0; i < 4; i++) k.put(red, new THREE.SphereGeometry(0.045, 8, 6), tb.x - 0.18 + Math.cos(i * 1.7) * 0.06, F + 0.86 + (i > 2 ? 0.04 : 0), tb.z + 0.08 + Math.sin(i * 1.7) * 0.06);
  k.put(mus, new THREE.CapsuleGeometry(0.06, 0.14, 3, 8).rotateZ(Math.PI / 2), tb.x - 0.05, F + 0.82, tb.z - 0.2, 0, 0.4, 0, 1, 0.8, 1);   // miche de pain
  R0.flush(); yield;
  // ── coin lecture : fauteuil, étagère de livres, plante
  const ar = L.arm;
  const armG = new THREE.Group(); armG.position.set(ar.x, F, ar.z); armG.rotation.y = Math.atan2(-(tb.x - ar.x), -(tb.z - ar.z));
  { const ka = Kit(); ka.box(green, 0.66, 0.24, 0.6, 0, 0.32, 0); ka.box(green, 0.66, 0.6, 0.16, 0, 0.6, 0.26); for (const sx of [-1, 1]) ka.box(green, 0.12, 0.26, 0.6, sx * 0.33, 0.5, 0);
    ka.box(linen, 0.42, 0.08, 0.4, 0, 0.47, -0.04); for (const sx of [-1, 1]) for (const sz of [-1, 1]) ka.box(woodD, 0.06, 0.2, 0.06, sx * 0.28, 0.1, sz * 0.24); ka.build(armG); }
  ig.add(armG);
  const sh = L.shelf; k.box(woodD, 0.3, 0.78, 0.92, sh.x, F + 0.39, sh.z); k.box(woodL, 0.34, 0.04, 0.96, sh.x + 0.01, F + 0.8, sh.z);
  const bookC = [red, blue, green, mus, woodL, cer];
  for (let r = 0; r < 2; r++) {
    k.box(wood, 0.3, 0.03, 0.88, sh.x + 0.01, F + 0.12 + r * 0.38, sh.z);
    let zz = sh.z - 0.4; while (zz < sh.z + 0.36) { const w = R(0.04, 0.08), hh = R(0.2, 0.3); if (rnd() < 0.85) k.box(bookC[(rnd() * 6) | 0], 0.22, hh, w, sh.x + 0.03, F + 0.14 + r * 0.38 + hh / 2, zz + w / 2, 0, rnd() < 0.1 ? 0.25 : 0); zz += w + 0.008; }
  }
  k.cyl(copper, 0.07, 0.09, 0.14, sh.x + 0.02, F + 0.89, sh.z + 0.28, 10); k.put(green, new THREE.IcosahedronGeometry(0.15, 0), sh.x + 0.02, F + 1.06, sh.z + 0.28, 0, 0, 0, 1, 1.3, 1);   // plante sur la bibliothèque
  k.put(blue, new THREE.BoxGeometry(0.2, 0.05, 0.26), sh.x + 0.03, F + 0.845, sh.z - 0.2, 0, 0.2, 0);
  R0.flush(); yield;
  // ── cuisine : plan de travail, évier sous la fenêtre, étagères, cuisinière à bois, vaisselier
  const co = L.counter, cl = co.z1 - co.z0, cz = (co.z0 + co.z1) / 2, cx = co.x;
  k.box(wood, 0.6, 0.86, cl, cx, F + 0.43, cz); k.box(woodL, 0.64, 0.05, cl + 0.02, cx - 0.01, F + 0.885, cz);
  for (let i = 0; i < Math.floor(cl / 0.5); i++) { const z = co.z0 + 0.27 + i * 0.5; k.box(woodD, 0.02, 0.62, 0.42, cx - 0.31, F + 0.45, z); k.box(iron, 0.03, 0.03, 0.08, cx - 0.33, F + 0.68, z + 0.12); }
  const sinkZ = Math.min(co.z1 - 0.35, Math.max(co.z0 + 0.35, -u.D * 0.22));
  k.box(cer, 0.44, 0.06, 0.5, cx, F + 0.9, sinkZ); k.box(cMat('sinkIn', '#7f8a90'), 0.36, 0.07, 0.42, cx, F + 0.9, sinkZ);
  k.rod(copper, V(cx + 0.24, F + 0.9, sinkZ), V(cx + 0.24, F + 1.12, sinkZ), 0.02); k.rod(copper, V(cx + 0.24, F + 1.12, sinkZ), V(cx + 0.05, F + 1.08, sinkZ), 0.018);
  k.box(woodL, 0.28, 0.025, 0.4, cx - 0.05, F + 0.92, sinkZ + 0.55, 0.2);                            // planche à découper
  k.put(mus, new THREE.CapsuleGeometry(0.05, 0.1, 3, 8).rotateZ(Math.PI / 2), cx - 0.05, F + 0.97, sinkZ + 0.55, 0, 0.9, 0);
  k.put(green, new THREE.IcosahedronGeometry(0.06, 0), cx - 0.1, F + 0.96, sinkZ + 0.72);
  // étagères à bocaux et tasses sur le mur du fond, entre le chevet et le vaisselier
  const bx0 = L.bed.x + 1.75, bx1 = ix - 0.62;
  if (bx1 - bx0 > 0.35) for (const yy of [1.3, 1.68]) {
    k.box(woodD, bx1 - bx0, 0.03, 0.24, (bx0 + bx1) / 2, F + yy, iz - 0.12);
    for (let x = bx0 + 0.1; x < bx1 - 0.06; x += 0.15) { if (yy < 1.5) k.cyl(cer, 0.055, 0.05, 0.1, x, F + yy + 0.065, iz - 0.12, 10); else k.cyl([red, mus, blue, copper][((x * 10 + 50) | 0) & 3], 0.05, 0.05, 0.15, x, F + yy + 0.09, iz - 0.12, 8); }
  }
  const pz0 = -u.D * 0.22 + 0.5;
  for (let i = 0; i < 2 && pz0 + i * 0.25 < L.stove.z - 0.4; i++) k.put(copper, new THREE.CylinderGeometry(0.1 - i * 0.015, 0.09 - i * 0.015, 0.07, 12).rotateZ(Math.PI / 2), ix - 0.04, F + 1.3, pz0 + i * 0.25, 0, 0, 0);   // casseroles accrochées
  const st = L.stove;
  k.box(iron, 0.66, 0.78, 0.72, st.x, F + 0.42, st.z); k.box(cMat('ironTop', '#45423e'), 0.7, 0.04, 0.76, st.x, F + 0.83, st.z);
  for (const sz of [-0.17, 0.17]) k.cyl(cMat('ironRing', '#1e1d1c'), 0.12, 0.12, 0.012, st.x - 0.02, F + 0.86, st.z + sz, 12);
  k.box(cMat('brassH', '#c9a14a'), 0.03, 0.03, 0.5, st.x - 0.35, F + 0.7, st.z);
  k.box(cMat('ironD', '#1e1d1c'), 0.02, 0.3, 0.32, st.x - 0.335, F + 0.4, st.z + 0.12);
  for (let i = 0; i < 4; i++) k.box(fireMat, 0.012, 0.03, 0.22, st.x - 0.345, F + 0.3 + i * 0.05, st.z + 0.12);   // braises derrière la grille
  for (let sx = -1; sx <= 1; sx += 2) for (const sz of [-1, 1]) k.box(iron, 0.06, 0.06, 0.06, st.x + sx * 0.28, F + 0.03, st.z + sz * 0.3);
  k.cyl(iron, 0.09, 0.09, u.WH - 0.9, st.x + 0.06, F + 0.86 + (u.WH - 0.9) / 2, st.z, 10);   // tuyau vers la cheminée
  const pot = new THREE.Group(); pot.position.set(st.x - 0.02, F + 0.86, st.z - 0.17); ig.add(pot);
  { const kp = Kit(); kp.cyl(copper, 0.13, 0.14, 0.17, 0, 0.085, 0, 14); kp.cyl(copper, 0.145, 0.145, 0.02, 0, 0.17, 0, 14); kp.cyl(iron, 0.02, 0.02, 0.04, 0, 0.19, 0, 6); kp.build(pot); }
  k.cyl(iron, 0.09, 0.11, 0.18, st.x - 0.02, F + 0.95, st.z + 0.17, 12); k.rod(iron, V(st.x - 0.13, F + 1.0, st.z + 0.17), V(st.x - 0.26, F + 1.06, st.z + 0.17), 0.015);   // bouilloire
  const wb = L.wood; k.box(woodD, 0.32, 0.3, 0.46, wb.x, F + 0.15, wb.z);   // caisse à bois sous la fenêtre
  for (let i = 0; i < 5; i++) k.put(woodL, new THREE.CylinderGeometry(0.045, 0.045, 0.42, 6).rotateX(Math.PI / 2), wb.x - 0.08 + (i % 3) * 0.08, F + 0.32 + (i > 2 ? 0.07 : 0), wb.z);
  const cup = L.cup;
  k.box(blue, 0.5, 0.9, 0.7, cup.x, F + 0.45, cup.z); k.box(woodL, 0.54, 0.04, 0.74, cup.x - 0.01, F + 0.92, cup.z);
  k.box(blue, 0.3, 0.9, 0.7, cup.x + 0.1, F + 1.4, cup.z); k.box(woodL, 0.34, 0.05, 0.74, cup.x + 0.09, F + 1.87, cup.z);
  for (const sz of [-0.17, 0.17]) { k.box(cMat('blueD', '#3e5a78'), 0.02, 0.7, 0.3, cup.x - 0.255, F + 0.45, cup.z + sz); k.box(cMat('brassH', '#c9a14a'), 0.03, 0.06, 0.03, cup.x - 0.27, F + 0.6, cup.z + sz * 0.3); }
  for (let r = 0; r < 2; r++) for (let i = 0; i < 3; i++) k.put(cer, new THREE.CylinderGeometry(0.1, 0.1, 0.015, 14).rotateZ(Math.PI / 2 - 0.25), cup.x - 0.08, F + 1.12 + r * 0.38, cup.z - 0.22 + i * 0.22, 0, 0, 0);
  R0.flush(); yield;
  // ── patère près de la porte : manteau et chapeau ; horloge à coucou au mur du fond
  const hx = u.dX - u.DW / 2 - 0.42; k.box(woodD, 0.55, 0.08, 0.04, hx, F + 1.6, -iz + 0.02);   // patère à gauche de la porte (le battant s'ouvre contre elle)
  k.put(red, new THREE.CapsuleGeometry(0.12, 0.45, 3, 8), hx - 0.12, F + 1.25, -iz + 0.1, 0, 0, 0, 1, 1, 0.5); k.cyl(woodD, 0.16, 0.16, 0.02, hx + 0.15, F + 1.55, -iz + 0.14, 12, Math.PI / 2 - 0.2); k.cyl(woodD, 0.08, 0.09, 0.1, hx + 0.15, F + 1.6, -iz + 0.16, 10, Math.PI / 2 - 0.2);
  const ck = new THREE.Group(); ck.position.set(L.bed.x + 1.38, F + 1.78, iz - 0.02); ck.rotation.y = Math.PI; ig.add(ck);
  { const kc = Kit(); const sh2 = new THREE.Shape(); sh2.moveTo(-0.2, 0); sh2.lineTo(0.2, 0); sh2.lineTo(0.2, 0.3); sh2.lineTo(0, 0.48); sh2.lineTo(-0.2, 0.3); sh2.closePath();
    kc.put(woodD, new THREE.ExtrudeGeometry(sh2, { depth: 0.12, bevelEnabled: false }), 0, -0.2, -0.12); kc.put(cer, new THREE.CircleGeometry(0.12, 18), 0, 0, 0.006);
    kc.put(wood, new THREE.BoxGeometry(0.5, 0.05, 0.16), 0, 0.26, -0.04, 0, 0, 0.6); kc.put(wood, new THREE.BoxGeometry(0.5, 0.05, 0.16), 0, 0.26, -0.04, 0, 0, -0.6);
    kc.rod(iron, V(-0.06, -0.2, 0.02), V(-0.06, -0.62, 0.02), 0.006); kc.rod(iron, V(0.06, -0.2, 0.02), V(0.06, -0.5, 0.02), 0.006);
    kc.put(copper, new THREE.ConeGeometry(0.04, 0.12, 6), -0.06, -0.66, 0.02); kc.put(copper, new THREE.ConeGeometry(0.04, 0.12, 6), 0.06, -0.54, 0.02); kc.build(ck); }
  const hand = (len, w) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, len, 0.01).translate(0, len / 2, 0), iron); m.position.z = 0.015; ck.add(m); return m; };
  h.clock = { hr: hand(0.07, 0.016), mn: hand(0.1, 0.01), pend: null };
  k.build(ig);
  ig.traverse(o => { if (o.isMesh) { o.receiveShadow = true; } });
  indoorMats(ig);   // pas de neige ni de pluie sur les meubles
}
const winInMat = new THREE.MeshLambertMaterial({ color: 0xcfe2ec, emissive: 0xcfe2ec, emissiveIntensity: 0.45 });
const ghostMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const homeLight = new THREE.PointLight(0xffc27a, 0, 7.5, 1.4); homeLight.position.set(0, -50, 0); scene.add(homeLight);
const homes = [];
// vue « maison de poupée » : toit fantôme (il porte toujours son ombre) et murs tournés vers la caméra effacés
function setHouseView(h, on, camX, camZ) {
  if (on !== h.ghost) { h.ghost = on; h.u.roof.traverse(o => { if (o.isMesh) { if (on) { o.userData.mat0 = o.material; o.material = ghostMat; } else if (o.userData.mat0) { o.material = o.userData.mat0; o.userData.mat0 = null; } } }); }
  let cut = '';
  if (on) { const [cx, cz] = homeLocal(h, camX, camZ), l = Math.hypot(cx, cz) || 1; if (-cz / l > 0.3) cut += 'f'; if (cz / l > 0.3) cut += 'b'; if (-cx / l > 0.3) cut += 'l'; if (cx / l > 0.3) cut += 'r'; }
  if (cut !== (h.cut || '')) { h.cut = cut; for (const o of h.g.children) { const sd = o.userData.side; if (!sd) continue; const off = sd === 'all' ? !!cut : cut.includes(sd); o.traverse(m => { if (!m.isMesh) return; if (off && !m.userData.mat0) { m.userData.mat0 = m.material; m.material = ghostMat; } else if (!off && m.userData.mat0) { m.material = m.userData.mat0; m.userData.mat0 = null; } }); } }   // 'all' : paroi ronde (yourte), effacée d'un bloc
}
function makeHomeRec(c, g, ck) { const u = g.userData; return { x: c.x, z: c.z, y: c.y, ry: c.ry, cs: Math.cos(c.ry), sn: Math.sin(c.ry), g, ck, L: homeLayout(u), u, built: false, doorK: 0, ghost: false }; }
function registerHome(c, g, ck) {
  const h = makeHomeRec(c, g, ck); homes.push(h); return h;
}
// pour un élément remarquable : la maison peut être un sous-groupe décalé (cabane sur pilotis au bout de sa passerelle)
function homeFromMark(m, g, ck, rec = makeHomeRec) {
  const hg = g.userData.homeG || g, o = hg === g ? [0, 0] : [hg.position.x, hg.position.z], cs = Math.cos(m.ry), sn = Math.sin(m.ry);
  return rec({ x: m.x + o[0] * cs + o[1] * sn, z: m.z - o[0] * sn + o[1] * cs, y: m.y + (hg === g ? 0 : hg.position.y), ry: m.ry }, hg, ck);
}
const homeLocal = (h, x, z) => { const dx = x - h.x, dz = z - h.z; return [dx * h.cs - dz * h.sn, dx * h.sn + dz * h.cs]; };
const homeWorld = (h, lx, lz) => [h.x + lx * h.cs + lz * h.sn, h.z - lx * h.sn + lz * h.cs];
function homeBlocked(h, lx, lz) {
  const u = h.u, hw = u.W / 2, hd = u.D / 2, pr = 0.22;
  if (u.round) {   // paroi circulaire (yourte)
    const r = Math.hypot(lx, lz); if (r > u.R + 0.42) return false;
    if (r < u.R - u.t - pr) { for (const f of h.L.furn) if (lx > f[0] - pr && lx < f[2] + pr && lz > f[1] - pr && lz < f[3] + pr) return true; return false; }
    return !(Math.abs(lx - u.dX) < u.DW / 2 - pr && lz < 0);
  }
  if (Math.abs(lx) > hw + 0.42 || Math.abs(lz) > hd + 0.42) return false;
  if (Math.abs(lx) < hw - u.t - pr && Math.abs(lz) < hd - u.t - pr) { for (const f of h.L.furn) if (lx > f[0] - pr && lx < f[2] + pr && lz > f[1] - pr && lz < f[3] + pr) return true; return false; }
  return !(Math.abs(lx - u.dX) < u.DW / 2 - pr && lz < 0);   // l'embrasure de la porte
}
function homeAt(x, z) {   // chalet dont on occupe la pièce (ou le seuil), et hauteur du plancher / de la rampe d'entrée
  for (const h of homes) {
    if (Math.abs(x - h.x) > 6 || Math.abs(z - h.z) > 6) continue;
    const [lx, lz] = homeLocal(h, x, z), u = h.u, hw = u.W / 2, hd = u.D / 2, fy = h.y + u.B + 0.045;
    if (u.round ? Math.hypot(lx, lz) < u.R - u.t : Math.abs(lx) < hw - u.t && Math.abs(lz) < hd - u.t) return { h, y: fy, inside: true, lx, lz };
    if (u.porch && lx > u.porch[0] && lx < u.porch[2] && lz > u.porch[1] && lz < u.porch[3] + 0.02) return { h, y: fy, inside: false, lx, lz };   // plancher de l'auvent
    const r0 = u.rampFrom ?? -hd - 1.15, r1 = u.rampTo ?? -hd - 0.1;   // seuil : quelques marches (ou une échelle : cabane dans les arbres)
    if (Math.abs(lx - u.dX) < 0.75 && lz < hd && lz > r0) return { h, y: lz > r1 ? fy : null, ramp: smooth(r0, r1, lz), fy, inside: false, lx, lz };
  }
  return null;
}
let homeIn = null, homeCam = null, sleepS = null, homeJob = null;
function homeAction() {   // ce que propose le bouton : entrer, dormir, sortir
  if (sail.boat || sleepS) return null;
  const p = player.position, at = homeAt(p.x, p.z);
  if (at && at.inside) {
    const s = at.h.L.sleepAt; if (s && Math.hypot(at.lx - s.x, at.lz - s.z) < 1.0) return { kind: 'sleep', h: at.h, label: at.h.L.bed.hammock ? '🛏 Dormir dans le hamac (Entrée)' : '🛏 Dormir (Entrée)' };
    return { kind: 'out', h: at.h, label: '🚪 Sortir (Entrée)' };
  }
  for (const h of homes) {
    if (Math.abs(p.x - h.x) > 7 || Math.abs(p.z - h.z) > 7) continue;
    const [fx, fz] = homeWorld(h, h.u.dX, h.u.entryZ ?? -h.u.D / 2 - 0.9);
    if (Math.hypot(p.x - fx, p.z - fz) < 2.4) return { kind: 'in', h, label: `🚪 Entrer dans ${h.u.label || (h.u.kind === 'cabin' ? 'la cabane' : 'le chalet')} (Entrée)` };
  }
  return null;
}
let moveQueue = [];
function doHomeAction(a) {
  if (!a) return false;
  const h = a.h, u = h.u, w = (lx, lz) => { const [x, z] = homeWorld(h, lx, lz); return V(x, 0, z); };
  if (stroll) setStroll(false);
  if (a.kind === 'in') { moveTo = w(u.dX, u.entryZ ?? -u.D / 2 - 0.9); moveQueue = [...(u.entryZ ? [w(u.dX, -u.D / 2 - 0.5)] : []), w(u.dX, -u.D / 2 + 0.75), w(u.dX + 0.05, -u.D / 2 + 1.2)]; }
  else if (a.kind === 'out') { moveTo = w(u.dX, -u.D / 2 + 0.6); moveQueue = u.entryZ ? [w(u.dX, -u.D / 2 - 0.5), w(u.dX, u.entryZ)] : [w(u.dX, -u.D / 2 - 1.2)]; }
  else if (a.kind === 'sleep') openSleepUI(h);
  return true;
}
function updateHomes(dt) {
  const p = player.position, at = homeAt(p.x, p.z), inH = at && at.inside ? at.h : null;
  if (inH !== homeIn) {
    if (inH && !homeIn) { homeCam = { d: camDistT, p: camPitchT }; camDistT = Math.min(camDistT, 22); camPitchT = Math.max(camPitchT, 1.08); endActivity(); if (stroll) setStroll(false); }
    if (!inH && homeIn && homeCam) { camDistT = homeCam.d; camPitchT = homeCam.p; homeCam = null; }
    homeIn = inH;
  }
  if (homeJob && homeJob.next().done) homeJob = null;   // une étape de construction d'intérieur par image
  let best = null, bd = 1e9;
  for (const h of homes) {
    const d = Math.hypot(p.x - h.x, p.z - h.z);
    if (d < 18 && !h.built && !homeJob) homeJob = interiorGen(h);
    if (d < bd) { bd = d; best = h; }
    // porte : s'ouvre quand on approche (dedans ou dehors)
    const [dx, dz] = homeWorld(h, h.u.dX, -h.u.D / 2), dd = Math.hypot(p.x - dx, p.z - dz), tk = dd < 2.3 ? 1 : 0;
    if (h.doorK !== tk) { h.doorK += (tk - h.doorK) * Math.min(1, dt * 5); if (Math.abs(tk - h.doorK) < 0.002) h.doorK = tk; const d = h.u.door; if (h.u.doorSlide) d.position.x = d.userData.x0 + h.u.doorSlide * h.doorK; else d.rotation.y = (h.u.doorOpen ?? -1.45) * h.doorK; }   // battant ou porte coulissante (grange)
    setHouseView(h, h === homeIn && povK < 0.5, camera.position.x, camera.position.z);   // sauf en vue subjective
    if (h.clock && d < 12) { const hr = cycle.on ? cycle.hour : 9 + ((performance.now() / 60000) % 1); h.clock.hr.rotation.z = -(hr % 12) / 12 * Math.PI * 2; h.clock.mn.rotation.z = -(hr % 1) * Math.PI * 2; }
  }
  // lampe de la maison : douce le jour, chaude la nuit
  if (best && bd < 10 && best.built) {
    const night = clamp(winMat.emissiveIntensity / 1.2), [lx, lz] = [best.L.table.x + 0.12, best.L.table.z - 0.05], [x, z] = homeWorld(best, lx, lz);
    homeLight.position.set(x, best.y + best.u.B + 1.35, z);
    homeLight.intensity = (best === homeIn ? 2.2 : 0.6) + night * 6;
  } else homeLight.intensity = 0;
  // aide à franchir la porte : on se recale dans l'axe de l'embrasure
  const ldz = at ? Math.abs(steerX * at.h.sn + steerZ * at.h.cs) / (Math.hypot(steerX, steerZ) || 1) : 0;   // cap dans l'axe de la porte ?
  if (at && !at.inside && (moveTo || keys.size) && ldz > 0.8) {
    const h = at.h, nl = at.lx + (h.u.dX - at.lx) * Math.min(1, dt * 6), [x, z] = homeWorld(h, nl, at.lz);
    if (!blocked(x, z)) { p.x = x; p.z = z; }
  }
  // bouton contextuel
  const a = homeAction(); if (homeBtn) { homeBtn.style.display = a ? '' : 'none'; if (a && homeBtn.textContent !== a.label) homeBtn.textContent = a.label; homeBtn._a = a; }
  return !!a;
}
// ── dormir : choix de l'heure du réveil, fondu au noir, l'horloge défile
function openSleepUI(h) {
  const ui = $('sleepUI'); ui.style.display = 'grid'; ui._h = h;
  const cur = cycle.on ? cycle.hour : 9, def = cur > 4 && cur < 17 ? 19 : 7.5;
  $('wakeH').value = def; $('wakeHv').textContent = fmtH(def);
}
function closeSleepUI() { $('sleepUI').style.display = 'none'; }
function startSleep(h, to) {
  closeSleepUI(); endActivity(); moveTo = null; moveQueue = [];
  const from = cycle.on ? cycle.hour : 9; let dh = (to - from + 24) % 24; if (dh < 0.25) dh += 24;
  sleepS = { h, t: 0, phase: 'lie', from, dh, to };
  const L = h.L, [x, z] = homeWorld(h, L.bed.x, L.bed.z - L.bed.d / 2 + 0.28);
  sleepS.back = player.position.clone();
  player.position.set(x, h.y + h.u.B + (L.bed.top ?? 0.6), z); player.rotation.y = h.ry; player.userData.gy = player.position.y;
  const ch = player.userData.char; ch.group.rotation.set(Math.PI / 2, 0, 0); ch.group.position.set(0, 0.16, 0); ch.setEyes?.(true); ch.sleep?.(1);
  if (cycle.real) { cycle.real = false; try { localStorage.setItem('lisiere.realtime', '0'); } catch (e) {} }
  cycle.on = true; syncDay(true);
  $('sleepFade').style.display = 'grid'; if (homeBtn) homeBtn.style.display = 'none';
}
function updateSleep(dt) {
  const s = sleepS, f = $('sleepFade'); s.t += dt;
  const ch = player.userData.char; ch.anim(performance.now() / 1000, 0);
  if (s.phase === 'lie') { f.style.opacity = Math.min(0.88, s.t / 1.2 * 0.88); if (s.t > 1.4) { s.phase = 'pass'; s.t = 0; } }
  else if (s.phase === 'pass') {
    const D = 2.2 + s.dh * 0.12, k = Math.min(1, s.t / D), e = k * k * (3 - 2 * k);
    cycle.hour = (s.from + s.dh * e) % 24; syncDay(); f.querySelector('b').textContent = fmtH(cycle.hour);
    if (k >= 1) { s.phase = 'wake'; s.t = 0; }
  } else {
    f.style.opacity = Math.max(0, 0.88 * (1 - s.t / 1.2));
    if (s.t > 0.6 && !s.up) { s.up = true; const L = s.h.L, [x, z] = homeWorld(s.h, L.sleepAt.x, L.sleepAt.z); player.position.set(x, s.h.y + s.h.u.B + 0.045, z); player.rotation.y = s.h.ry + Math.PI / 2; ch.group.rotation.set(0, 0, 0); ch.group.position.set(0, 0, 0); ch.setEyes?.(false); ch.sleep?.(0); }
    if (s.t > 1.3) { f.style.display = 'none'; f.style.opacity = 0; sleepS = null; }
  }
}
// ── pont de bois là où le sentier franchit la rivière
// ── ponts de bois là où le sentier franchit une rivière (un par tronçon traversé)
// pont de pierre : tablier dallé, parapets, une à trois arches posées sur des piles, bandeau de claveaux plus clair
function buildStoneBridge(a, b, dir, side, half, deckY, wy) {
  const g = new THREE.Group(), k = Kit(), st = cMat('bridgeStone', '#a39a8a', { proc: 'stone' }), stL = cMat('bridgeStoneL', '#beb5a4', { proc: 'stone' }), stD = cMat('bridgeStoneD', '#8a8274', { proc: 'stone' });
  const span = half * 2, nA = span > 22 ? 3 : span > 12 ? 2 : 1, ry = Math.atan2(dir.x, dir.z), W = 2.6;
  const at = t => a.clone().lerp(b, t);
  const sup = []; for (let i = 0; i <= nA; i++) sup.push(lerp(0.08, 0.92, i / nA));   // culées et piles
  const archY = t => {   // intrados : un arc surbaissé par travée, qui naît juste au-dessus de l'eau
    for (let i = 0; i < nA; i++) if (t >= sup[i] && t <= sup[i + 1]) { const u = (t - sup[i]) / (sup[i + 1] - sup[i]), base = wy + 0.15, crown = Math.min(deckY((sup[i] + sup[i + 1]) / 2) - 0.75, base + (sup[i + 1] - sup[i]) * span * 0.38); return base + (crown - base) * Math.pow(Math.sin(Math.PI * u), 0.7); }
    return -1e9;   // au-delà des culées : maçonnerie pleine jusqu'au sol
  };
  const n = Math.max(12, Math.round(span / 0.45));
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = at(t), yd = deckY(t), ya = archY(t), bot = ya > -1e8 ? ya : Math.min(height(p.x, p.z), wy) - 0.6;
    k.box(st, W, 0.34, span / n + 0.02, p.x, yd - 0.13, p.z, ry);   // dalles du tablier
    if (yd - 0.3 - bot > 0.05) k.box(stD, W - 0.1, yd - 0.3 - bot, span / n + 0.02, p.x, (yd - 0.3 + bot) / 2, p.z, ry);   // tympans
    if (ya > -1e8) k.box(stL, W + 0.12, 0.3, span / n + 0.03, p.x, ya + 0.12, p.z, ry);   // bandeau de claveaux
    for (const sd of [-1, 1]) { const q = p.clone().addScaledVector(side, sd * (W / 2 - 0.13)); k.box(i % 6 === 0 ? stL : st, 0.26, 0.6, span / n + 0.02, q.x, yd + 0.3, q.z, ry); }   // parapets
  }
  for (let i = 1; i < nA; i++) {   // piles, avec avant-bec pointu face au courant
    const p = at(sup[i]), top = archY(sup[i] + 0.001), h = top - (wy - 1.6);
    k.box(stD, W + 0.3, h, 1.1, p.x, wy - 1.6 + h / 2, p.z, ry);
    for (const sd of [-1, 1]) { const q = p.clone().addScaledVector(side, sd * (W / 2 + 0.35)); k.cyl(stD, 0.62, 0.05, h, q.x, wy - 1.6 + h / 2, q.z, 4, 0, ry + Math.PI / 4, 0); }
  }
  k.build(g);
  return g;
}
function buildBridgeIn(ch) {
  if (!river.on) return;
  const x0 = ch.cx * CHK, z0 = ch.cz * CHK;
  let best = 1e9, bz = 0;
  for (let z = z0; z < z0 + CHK; z += 0.5) {
    const px = pathX(z); if (px < x0 || px >= x0 + CHK) continue;
    const r = riverAt(px, z); if (r && r.fade > 0.7 && r.d < best) { best = r.d; bz = z; }
  }
  if (best > 1) return;
  const rv0 = riverAt(pathX(bz), bz), w = rv0.w, wy = Math.max(WL, rv0.ws);   // surface de la rivière à cet endroit
  const dir = V(pathX(bz + 0.5) - pathX(bz - 0.5), 0, 1).normalize(), side = V(dir.z, 0, -dir.x), c = V(pathX(bz), 0, bz);
  // les deux culées doivent reposer sur la terre ferme ; sinon (rivière qui se jette dans un lac ou la mer) pas de pont : le passeur s'en charge
  const landAt = sg => { for (let d = w; d <= w + 14; d += 0.5) { const q = c.clone().addScaledVector(dir, sg * d); if (height(q.x, q.z) > wy + 0.3) return d; } return null; };
  const la = landAt(-1), lb = landAt(1); if (la === null || lb === null) return;
  const half = Math.max(la, lb, w + 1) + 1.5;
  const a = c.clone().addScaledVector(dir, -half), b = c.clone().addScaledVector(dir, half);
  if (height(a.x, a.z) < wy + 0.2 || height(b.x, b.z) < wy + 0.2) return;
  const ya = height(a.x, a.z), yb = height(b.x, b.z), top = Math.max(ya, yb, wy + 1.1) + 0.35;
  const deckY = t => lerp(ya, yb, t) * (1 - Math.sin(Math.PI * t)) + top * Math.sin(Math.PI * t) + 0.08;
  if (w > 1.2) {   // grande rivière : pont de pierre en arches
    const g = buildStoneBridge(a, b, dir, side, half, deckY, wy); ch.group.add(g);
    bridges.push({ a, b, dir, side, half, deckY, ck: ch.key, hw: 1.15 }); return;
  }
  const g = new THREE.Group(), plank = cMat('plank', '#9a7048', { proc: 'plank' }), beam = cMat('beam', '#6a4a30');
  const n = Math.round(half * 2 / 0.32), plankG = new THREE.BoxGeometry(2.2, 0.08, 0.28), postG = new THREE.BoxGeometry(0.1, 0.9, 0.1);
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = a.clone().lerp(b, t), y = deckY(t), m = new THREE.Mesh(plankG, plank);
    m.position.set(p.x, y, p.z); m.rotation.y = Math.atan2(side.x, side.z) + Math.PI / 2; m.castShadow = m.receiveShadow = true; g.add(m);
    if (i % 5 === 0) for (const sg of [-1, 1]) {
      const q = p.clone().addScaledVector(side, sg * 1.05), post = new THREE.Mesh(postG, beam);
      post.position.set(q.x, y + 0.45, q.z); post.castShadow = true; g.add(post);
    }
  }
  for (const sg of [-1, 1]) for (let i = 0; i < n; i += 5) {
    const t0 = i / n, t1 = Math.min(1, (i + 5) / n), p0 = a.clone().lerp(b, t0).addScaledVector(side, sg * 1.05), p1 = a.clone().lerp(b, t1).addScaledVector(side, sg * 1.05);
    p0.y = deckY(t0) + 0.85; p1.y = deckY(t1) + 0.85;
    const rail = new THREE.Mesh(cylBetween(p0, p1, 0.04, 0.04, col('#6a4a30'), 5), M.bark); rail.castShadow = true; g.add(rail);
  }
  for (const t of [0.3, 0.7]) {
    const p = a.clone().lerp(b, t);
    for (const sg of [-1, 1]) { const q = p.clone().addScaledVector(side, sg * 0.8); const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, deckY(t) - wy + 1.5, 7), beam); pile.position.set(q.x, (deckY(t) + wy - 1.5) / 2, q.z); g.add(pile); }
  }
  ch.group.add(g);
  bridges.push({ a, b, dir, side, half, deckY, ck: ch.key });
}
// ── surface des rivières au-dessus du niveau de la mer : un ruban par portion de cours qui commence dans ce tronçon
function buildRiverIn(ch) {
  if (!river.on) return;
  const x0 = ch.cx * CHK, z0 = ch.cz * CHK; riverAt(x0 + 1, z0 + 1);
  const l = RV.idx.get(ch.cx + ',' + ch.cz); if (!l) return;
  const pos = [], att = [], uv = [], idx = [], seen = new Set();
  for (let q = 0; q < l.length; q += 2) {
    const rv = l[q], n = l[q + 1], a = rv.pts[n - 1], b = rv.pts[n];
    if (a.x < x0 || a.x >= x0 + CHK || a.z < z0 || a.z >= z0 + CHK || seen.has(rv.id + n)) continue;   // chaque segment une seule fois
    seen.add(rv.id + n);
    if (a.ws <= WL + 0.03 && b.ws <= WL + 0.03) continue;                                             // au niveau de la mer : le grand plan d'eau s'en charge
    const P = rv.pts, SUB = 4;
    for (let k = 0; k <= SUB; k++) {
      const t = k / SUB, x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t), ws = Math.max(WL, lerp(a.ws, b.ws, t)), w = lerp(a.w, b.w, t) + 1.2, sl = lerp(a.sl, b.sl, t);
      const p0 = P[Math.max(0, n - 2)], p1 = P[Math.min(P.length - 1, n + 1)], ux = lerp(b.x - p0.x, p1.x - a.x, t), uz = lerp(b.z - p0.z, p1.z - a.z, t), ul = Math.hypot(ux, uz) || 1, nx = -uz / ul, nz = ux / ul;
      for (const sd of [-1, -0.5, 0, 0.5, 1]) {
        const px = x + nx * w * sd, pz = z + nz * w * sd;
        pos.push(px, ws + 0.02, pz); att.push(ux / ul, uz / ul, sl, ws - height(px, pz)); uv.push(lerp(a.s, b.s, t), w * sd);   // abscisse le long du cours, écart à l'axe
      }
      if (k) { const o = pos.length / 3 - 10; for (let c = 0; c < 4; c++) { const i0 = o + c, i1 = o + c + 1, j0 = o + 5 + c, j1 = o + 5 + c + 1; idx.push(i0, i1, j0, i1, j1, j0); } }
    }
  }
  if (!idx.length) return;
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aRiv', new THREE.Float32BufferAttribute(att, 4)); geo.setAttribute('aRivS', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((v, i) => i % 3 === 1 ? 1 : 0), 3)); geo.setIndex(idx); geo.computeBoundingSphere();
  const m = new THREE.Mesh(geo, M.riverW); m.receiveShadow = true; m.renderOrder = 2; ch.group.add(m);
}
function onBridgeOf(br, x, z) { const rx = x - br.a.x, rz = z - br.a.z, along = rx * br.dir.x + rz * br.dir.z; return along > -0.3 && along < br.half * 2 + 0.3 && Math.abs(rx * br.side.x + rz * br.side.z) < (br.hw ?? 1.0); }
function onBridge(x, z) {   // hauteur du tablier si (x, z) est sur un pont
  for (const br of bridges) {
    const rel = V(x - br.a.x, 0, z - br.a.z), along = rel.dot(br.dir), across = rel.dot(br.side);
    if (along < -0.3 || along > br.half * 2 + 0.3 || Math.abs(across) > (br.hw ?? 1.0)) continue;
    return br.deckY(clamp(along / (br.half * 2)));
  }
  return null;
}
// ── barques (pointus) amarrées dans les criques
const boats = [];
function makeBoat(vi) {
  const g = new THREE.BoxGeometry(2.4, 0.46, 0.92, 16, 3, 4), p = g.attributes.position, cols = new Float32Array(p.count * 3);
  const band = [col('#2f6db0'), col('#c8442e'), col('#2f8a6a')][vi % 3], white = col('#f2efe6'), red = col('#a83a2a'), wood = col('#9a6a42');
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const e = Math.abs(x) / 1.2, k = 1 - Math.pow(e, 2.2);
    const keel = y < 0 ? 0.35 + 0.65 * (y + 0.23) / 0.23 : 1;
    z *= Math.max(0.02, k) * keel;
    if (y > 0) y += Math.pow(e, 3) * 0.28;          // tonture : la proue et la poupe se relèvent
    p.setXYZ(i, x, y, z);
    const c = y > 0.13 ? band : y < -0.12 ? red : white;
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3)); g.computeVertexNormals();
  const grp = new THREE.Group(), m = cMat('boat', '#ffffff', {}, { vertexColors: true });
  const hull = new THREE.Mesh(g, m); hull.castShadow = hull.receiveShadow = true; grp.add(hull);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.04, 0.6), cMat('plank', '#9a6a42', { proc: 'plank' })); deck.position.y = 0.2; deck.castShadow = deck.receiveShadow = true; grp.add(deck);
  const bench = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.7), cMat('plank', '#7a5234', { proc: 'plank' })); bench.position.set(0.2, 0.26, 0); grp.add(bench);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.2, 6), cMat('mast', '#6a4a30')); mast.position.set(0.55, 0.75, 0); mast.castShadow = true; grp.add(mast);
  return grp;
}
function makeSignpost() {   // poteau et flèches de bois aux croisements
  const g = new THREE.Group(), wood = cMat('beam', '#6a4a30'), board = cMat('plank', '#b08658', { proc: 'plank' }), tip = cMat('tip', '#e8e0cc');
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.7, 7), wood); post.position.y = 0.85; post.castShadow = true; g.add(post);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.1, 7), wood); cap.position.y = 1.74; g.add(cap);
  const n = 2 + (Math.random() * 2 | 0);
  for (let i = 0; i < n; i++) {
    const arm = new THREE.Group(); arm.position.y = 1.5 - i * 0.22; arm.rotation.y = i * 2.1 + Math.random() * 0.8; g.add(arm);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.15, 0.035), board); b.position.x = 0.33; b.castShadow = true; arm.add(b);
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0, 0.105, 0.14, 3).rotateZ(-Math.PI / 2).rotateX(Math.PI / 6), board); p.position.x = 0.71; arm.add(p);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.035, 0.04), tip); stripe.position.set(0.3, 0, 0); arm.add(stripe);
  }
  return g;
}
// ════════════════════════════════════════════════════════════════════
//  Éléments remarquables (rares) : phare, château, ponton, menhirs, cairn, cabane, tente
// ════════════════════════════════════════════════════════════════════
// Kit : regroupe les pièces d'une construction par matériau (une seule maille par matériau)
function Kit() {
  const parts = new Map(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  const put = (mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => {
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(_m);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k) && !(k === 'color' && mat.vertexColors)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!parts.has(mat)) parts.set(mat, []); parts.get(mat).push(g);
  };
  return {
    put,
    box: (m, w, h, d, x, y, z, ry = 0, rx = 0, rz = 0) => put(m, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz),
    cyl: (m, r0, r1, h, x, y, z, seg = 10, rx = 0, ry = 0, rz = 0) => put(m, new THREE.CylinderGeometry(r1, r0, h, seg), x, y, z, rx, ry, rz),   // r0 en bas, r1 en haut
    rod: (m, a, b, r, seg = 5) => {   // cylindre de a à b
      const d = b.clone().sub(a), L = d.length(), geo = new THREE.CylinderGeometry(r, r, L, seg);
      geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())); geo.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); put(m, geo);
    },
    build: (g, cast = true) => { for (const [m, list] of parts) { const me = new THREE.Mesh(mergeGeometries(list), m); me.castShadow = cast; me.receiveShadow = true; g.add(me); } return g; },
  };
}
const lampMat = patch(new THREE.MeshLambertMaterial({ color: 0xfff4d6, emissive: 0xffd27a, emissiveIntensity: 0.25 }), { reveal: true });
const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff0c4, vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
const fireMat = new THREE.MeshBasicMaterial({ color: 0xff9a3c }), fireMat2 = new THREE.MeshBasicMaterial({ color: 0xffe07a });
const beacons = [], fires = [], mills = [];
// pierres de décor : quelques modèles par forme et par taille, fabriqués une fois puis réutilisés (avant : un rocher neuf, très détaillé, par pierre)
const STONE_CACHE = new Map();
function cachedRock(shape, mossy, big) {
  const key = shape + (mossy ? 'm' : '') + (big ? 'B' : 's'); let L = STONE_CACHE.get(key); if (!L) STONE_CACHE.set(key, L = []);
  if (L.length < 5) { const save = rnd; rnd = mulberry32(hash3(L.length, key.length, 4711 + key.charCodeAt(0))); L.push(makeRock(shape, mossy, false, false, false, big ? 3 : 2)); rnd = save; }
  return L[(rnd() * L.length) | 0];
}
const stoneAt = (k, shape, mossy, x, y, z, sx, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) => { const r = cachedRock(shape, mossy, Math.max(sx, sy, sz) > 0.9); k.put(M.stone, r.geo, x, y + r.base * sy, z, rx, ry, rz, sx, sy, sz); return r; };

// ── Phare : socle de pierre, tour rayée, galerie, lanterne vitrée, maison du gardien ; faisceau tournant la nuit
const LH_LOOKS = [['#f2efe6', '#c2463a', '#3a3f45'], ['#f2efe6', '#2f3a44', '#2f3a44'], ['#efe9dc', '#efe9dc', '#3f6b52']];
function makeLighthouse(vi = 0) {
  const L = LH_LOOKS[vi % 3], g = new THREE.Group(), k = Kit();
  const wA = cMat('lhA', L[0]), wB = cMat('lhB', L[1]), capM = cMat('lhCap', L[2]), stone = cMat('stone', '#a49c8c', { proc: 'stone' });
  const iron = cMat('iron', '#2e3236'), door = cMat('plank', '#5e4128', { proc: 'plank' }), roofM = cMat('shingles', L[1] === L[0] ? '#5a6a64' : L[1], { proc: 'shingles' });
  k.cyl(stone, 2.6, 2.3, 3.2, 0, -1.2, 0, 16);                                  // socle (descend dans la pente)
  k.cyl(stone, 2.45, 2.45, 0.16, 0, 0.48, 0, 16);
  const H = 8.2, r0 = 1.35, r1 = 0.92, NBd = 8, y0 = 0.56;
  for (let i = 0; i < NBd; i++) { const a = y0 + i * H / NBd, b = a + H / NBd; k.cyl(i % 2 ? wB : wA, lerp(r0, r1, i / NBd), lerp(r0, r1, (i + 1) / NBd), b - a, 0, (a + b) / 2, 0, 18); }
  const T = y0 + H;
  k.cyl(iron, 1.3, 1.5, 0.2, 0, T + 0.1, 0, 18);                                // galerie
  for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283; k.box(iron, 0.04, 0.6, 0.04, Math.cos(a) * 1.42, T + 0.5, Math.sin(a) * 1.42); }
  k.put(iron, new THREE.TorusGeometry(1.42, 0.035, 5, 28).rotateX(Math.PI / 2), 0, T + 0.8, 0);
  k.cyl(capM, 0.75, 0.75, 0.25, 0, T + 0.32, 0, 12);                            // lanterne
  k.cyl(lampMat, 0.66, 0.66, 1.0, 0, T + 0.95, 0, 12);
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; k.box(iron, 0.05, 1.0, 0.05, Math.cos(a) * 0.68, T + 0.95, Math.sin(a) * 0.68); }
  k.cyl(capM, 0.95, 0.06, 0.85, 0, T + 1.88, 0, 12);                            // coupole
  k.put(capM, new THREE.SphereGeometry(0.12, 8, 6), 0, T + 2.38, 0); k.box(iron, 0.03, 0.5, 0.03, 0, T + 2.7, 0);
  k.box(door, 0.8, 1.5, 0.14, 0, y0 + 0.75, -r0 + 0.04);                          // porte, linteau, marche
  k.box(wA, 1.0, 0.12, 0.2, 0, y0 + 1.58, -r0 + 0.02); k.box(stone, 1.1, 0.16, 0.5, 0, 0.5, -r0 - 0.2);
  [[2.6, 0.4], [4.6, 2.5], [6.6, 4.4]].forEach(([y, a]) => { const r = lerp(r0, r1, (y - y0) / H); k.box(winMat, 0.3, 0.5, 0.1, Math.sin(a) * -r, y, Math.cos(a) * -r, a); k.box(wA, 0.42, 0.08, 0.16, Math.sin(a) * -(r + 0.02), y - 0.3, Math.cos(a) * -(r + 0.02), a); });
  // maison du gardien accolée : un sous-groupe habitable (on y entre, on y dort)
  const hx = 2.75, hz = 0.6, HW = 2.6, HD = 3.2, HH = 2.1, HB = 0.5, ht = 0.12, hdX = -0.6, hDW = 0.8, hDH = 1.45;
  k.box(stone, HW + 0.3, 1.6, HD + 0.3, hx, -0.3, hz);
  k.build(g);
  const house = new THREE.Group(); house.position.set(hx, 0, hz); g.add(house);
  const side = hollowWalls(HW, HD, HB, HH, ht, wA, hdX, hDW, hDH);
  side.f.box(winMat, 0.6, 0.6, 0.08, 0.5, 1.5, -HD / 2 - 0.02); side.r.box(winMat, 0.08, 0.55, 0.6, HW / 2 + 0.02, 1.5, 0.3);
  side.f.box(wB, hDW + 0.2, 0.12, 0.16, hdX, HB + hDH + 0.06, -HD / 2 - 0.02);
  buildSides(house, side);
  const kr = Kit(), tri = new THREE.Shape(); tri.moveTo(-HW / 2, 0); tri.lineTo(HW / 2, 0); tri.lineTo(0, 1.05); tri.closePath();
  kr.put(wA, new THREE.ExtrudeGeometry(tri, { depth: HD, bevelEnabled: false }), 0, HB + HH, -HD / 2);   // pignons
  gableRoof(kr, roofM, iron, HW, HD, HB + HH, 1.05, 0.25, 0.14); kr.box(stone, 0.4, 1.0, 0.4, 0.7, HB + HH + 0.8, 0.7);
  const roof = new THREE.Group(); kr.build(roof); house.add(roof);
  const hdoor = hingedDoor(house, door, hdX, HB, -HD / 2 + 0.04, hDW, hDH, false, iron);
  Object.assign(house.userData, { W: HW, D: HD, B: HB, T: HB + HH, WH: HH, t: ht, dX: hdX, DW: hDW, door: hdoor, roof, vi, home: true, label: 'la maison du gardien', layout: keeperLayout, interior: keeperInterior });
  // faisceau : deux cônes ouverts, dégradé du blanc (lampe) au noir (additif : invisible)
  const beam = new THREE.Group(); beam.position.set(0, T + 0.95, 0); g.add(beam);
  const cg = new THREE.ConeGeometry(2.2, 22, 14, 6, true).rotateZ(Math.PI / 2).translate(11, 0, 0), cp = cg.attributes.position, cc = new Float32Array(cp.count * 3);
  for (let i = 0; i < cp.count; i++) { const f = (1 - cp.getX(i) / 22) ** 1.6; cc[i * 3] = cc[i * 3 + 1] = cc[i * 3 + 2] = f; }
  cg.setAttribute('color', new THREE.BufferAttribute(cc, 3));
  for (const a of [0, Math.PI]) { const m = new THREE.Mesh(cg, beamMat); m.rotation.y = a; m.renderOrder = 5; m.castShadow = false; m.userData.shared = a > 0; beam.add(m); }
  g.userData.beam = beam;
  g.userData.cols = [[0, 0, 1.6]];
  g.userData.home = true; g.userData.homeG = house;
  return g;
}

// ── Ponton : platelage sur pieux, longerons, échelle, bittes d'amarrage, lanterne au bout. Construit vers +z, tablier en y = 0.
function makePier(L = 9, bed = () => -1.6) {
  const g = new THREE.Group(), k = Kit(), plank = cMat('plank', '#9a7048', { proc: 'plank' }), beam = cMat('beam', '#6a4a30'), iron = cMat('iron', '#2e3236');
  for (let z = -1.2; z < L; z += 0.3) k.box(plank, 1.7 + R(-0.05, 0.05), 0.07, 0.26, R(-0.03, 0.03), R(-0.012, 0.012), z + 0.15, R(-0.03, 0.03));
  for (const sx of [-0.62, 0.62]) k.box(beam, 0.12, 0.16, L + 1.2, sx, -0.12, L / 2 - 0.6);
  for (let z = 0.2; z <= L - 0.1; z += 1.8) for (const sx of [-0.8, 0.8]) {
    const b = Math.min(-0.4, bed(z) - 0.3); k.cyl(beam, 0.11, 0.12, -b + 0.18, sx, b / 2 + 0.09, z, 7);
    k.box(beam, 1.7, 0.1, 0.1, 0, -0.32, z);
  }
  for (const sx of [-0.68, 0.68]) { k.cyl(beam, 0.11, 0.11, 0.42, sx, 0.25, L - 0.35, 8); k.cyl(beam, 0.14, 0.14, 0.06, sx, 0.47, L - 0.35, 8); }
  k.box(beam, 0.09, 1.9, 0.09, -0.75, 0.9, L - 1.1);                             // lanterne
  k.box(beam, 0.5, 0.06, 0.06, -0.55, 1.8, L - 1.1); k.box(lampMat, 0.18, 0.24, 0.18, -0.35, 1.62, L - 1.1); k.box(iron, 0.24, 0.05, 0.24, -0.35, 1.76, L - 1.1);
  for (const sx of [0.62, 0.98]) k.box(iron, 0.04, 1.5, 0.04, sx, -0.6, L - 0.08);   // échelle
  for (let y = -1.2; y < 0; y += 0.3) k.box(iron, 0.38, 0.03, 0.03, 0.8, y, L - 0.08);
  k.cyl(beam, 0.17, 0.2, 0.36, 0.45, 0.2, L - 2.4, 9);                           // seau et cordage
  k.put(beam, new THREE.TorusGeometry(0.16, 0.04, 5, 12).rotateX(Math.PI / 2), -0.42, 0.06, L - 3.1);
  return k.build(g);
}

// ── Ruines : chapelle (vi 0), colonnade antique (1), tour de guet (2), ferme abandonnée (3), aqueduc (4)
const RUIN_NAMES = ['Chapelle en ruine', 'Colonnade antique', 'Tour de guet en ruine', 'Ferme en ruine', 'Aqueduc en ruine'];
const RUIN_CR = [8, 7, 8, 7, 9];
const FLUTE = new Map(), fluteG = (key, f) => { if (!FLUTE.has(key)) FLUTE.set(key, f()); return FLUTE.get(key); };   // fûts cannelés partagés
function makeRuin(vi = 0) {
  const g = new THREE.Group(), k = Kit(), cols = [], DEEP = 2.5;
  const st = cMat('stone', '#a49c8c', { proc: 'stone' }), st2 = cMat('stone', '#8f887a', { proc: 'stone' }), marble = cMat('marble', '#e4ded0', {}, { flatShading: true });
  const ivy = cMat('ivy', '#3f6a2e', {}, { flatShading: true }), wood = cMat('beam', '#4e3a28'), dark = cMat('slit', '#2a2622');
  // pan de mur (de a à b, épaisseur th) dont le sommet est cassé en marches irrégulières
  const wall = (x0, z0, x1, z1, h0, h1, th = 0.6, m = st, collide = true, jit = 0.8) => {
    const L = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 0.8));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = lerp(x0, x1, t), z = lerp(z0, z1, t), h = Math.max(0.3, lerp(h0, h1, t) * R(jit, 1.05));
      k.box(m, th, h + DEEP, L / n + 0.02, x, (h - DEEP) / 2, z, a);
      if (collide && i % 2 === 0) cols.push([x, z, Math.max(th, 0.7) * 0.75]);
      if (rnd() < 0.18) for (let q = 0; q < 3; q++) k.put(ivy, new THREE.IcosahedronGeometry(1, 0), x + R(-0.3, 0.3), R(0.2, Math.min(h, 2.4)), z + R(-0.3, 0.3), R(0, 3), R(0, 3), R(0, 3), R(0.25, 0.4), R(0.3, 0.5), R(0.25, 0.4));
    }
  };
  const rubble = (n, x0, x1, z0, z1, m = true) => { for (let i = 0; i < n; i++) stoneAt(k, rnd() < 0.5 ? 'boulder' : 'slab', m, R(x0, x1), -0.12, R(z0, z1), R(0.18, 0.42)); };
  if (vi === 0) {   // chapelle : nef sans toit, façade à pignon percée d'une porte en arc brisé, abside, clocheton
    const W = 2.6, D = 4.6;
    wall(-W, -D, -1.0, -D, 4.2, 5.0); wall(1.0, -D, W, -D, 5.0, 4.0);                         // façade
    const gab = new THREE.Shape(); gab.moveTo(-W, 0); gab.lineTo(W, 0); gab.lineTo(0, 2.2); gab.closePath();
    const hole = new THREE.Path(); hole.moveTo(-0.35, 0.5); hole.lineTo(0.35, 0.5); hole.lineTo(0.35, 1.1); hole.lineTo(0, 1.45); hole.lineTo(-0.35, 1.1); hole.closePath(); gab.holes.push(hole);   // baie du clocheton
    k.put(st, new THREE.ExtrudeGeometry(gab, { depth: 0.6, bevelEnabled: false }), 0, 4.6, -D - 0.3);
    k.box(st, 2.0, 1.3, 0.6, 0, 3.95, -D); for (const sx of [-1, 1]) k.box(st, 0.5, 1.4, 0.6, sx * 0.68, 2.35, -D, 0, 0, sx * 0.55);   // arc brisé au-dessus de la porte
    k.box(cMat('bell', '#8a6a3a'), 0.3, 0.32, 0.3, 0, 5.4, -D);                                   // cloche
    // mur gouttereau gauche percé de deux vraies baies (allège, ébrasement, linteau en arc quand le mur est encore assez haut)
    const hL = z => lerp(4.4, 1.5, (z + D) / (2 * D)), gaps = [-2.4, 1.6], hw = 0.32, SILL = 1.5, TOP = 2.75;
    let z0 = -D; gaps.forEach((zc, i) => { wall(-W, z0, -W, zc - hw, hL(z0), hL(zc - hw), 0.6, st, true, i ? 0.8 : 0.97); z0 = zc + hw; }); wall(-W, z0, -W, D, hL(z0), hL(D));
    gaps.forEach((zc, i) => {
      k.box(st, 0.6, SILL + DEEP, hw * 2 + 0.02, -W, (SILL - DEEP) / 2, zc); cols.push([-W, zc, 0.5]);   // allège
      k.box(st2, 0.72, 0.1, hw * 2 + 0.14, -W, SILL + 0.02, zc);                                         // appui
      const h = Math.max(hL(zc) * R(0.92, 1.02), i ? 0 : 3.75);   // la première baie garde son arc ; la seconde, ébréchée, n'est plus qu'une encoche
      if (h > TOP + 0.45) { k.box(st, 0.6, h - TOP - 0.25, hw * 2 + 0.02, -W, (TOP + 0.25 + h) / 2, zc); for (const sz of [-1, 1]) k.box(st, 0.6, 0.5, 0.34, -W, TOP + 0.08, zc + sz * 0.2, 0, sz * 0.8, 0); }   // linteau + arc brisé
    });
    wall(W, -D, W, -0.6, 3.6, 2.6); wall(W, 0.8, W, D, 2.2, 0.8);   // mur gouttereau droit (une brèche)
    for (let i = 0; i <= 6; i++) { const a = Math.PI * i / 6, x = Math.cos(a) * W, z = D + Math.sin(a) * 1.8; k.box(st, 0.6, R(0.8, 2.4) + DEEP, 1.1, x, R(0.8, 1.6) / 2 - DEEP / 2 + 0.4, z, Math.PI / 2 - a); cols.push([x, z, 0.6]); }   // abside
    rubble(10, -W + 0.6, W - 0.6, -D + 0.6, D);
    k.box(st2, 1.4, 0.6, 0.8, 0, 0.3, D - 0.4);                                                   // autel
  } else if (vi === 1) {   // colonnade antique dorique : crépis à trois degrés, fûts cannelés à entasis, chapiteaux, entablement à triglyphes, fronton brisé
    const mb = cMat('marbleV', '#e6dfcf', { proc: 'marble' }), mbS = cMat('marbleS', '#e9e2d3', { proc: 'marble' }), mbD = cMat('marbleD', '#cfc6b4', { proc: 'marble' });
    const SY = 0.525, Hc = 4.0, rB = 0.32, rT = 0.26;
    for (let i = 0; i < 3; i++) k.box(i === 2 ? mb : mbD, 9.4 - i * 0.6, 0.25, 5.6 - i * 0.6, 0, -0.1 + i * 0.25, 0);
    k.box(mbD, 10, 2, 6.2, 0, -1.2, 0);
    for (let i = 0; i < 14; i++) k.box(mbD, 0.02, 0.24, 0.02, -4.4 + i * 0.68, 0.4, -2.21);   // joints des dalles du stylobate
    // fût : 20 cannelures à arêtes vives, renflement (entasis), en tambours
    const flute = (h, cut = 0) => fluteG(`flute${h.toFixed(2)},${cut}`, () => {
      const geo = new THREE.CylinderGeometry(lerp(rB, rT, h / Hc), rB, h, 40, Math.max(2, Math.round(h / 0.4)), false), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), y = p.getY(i), r = Math.hypot(x, z); if (r < 1e-4) continue;
        const th = Math.atan2(z, x), t = (y + h / 2) / Hc, f = (1 + 0.04 * Math.sin(Math.PI * t)) * (1 - 0.06 * (0.5 + 0.5 * Math.cos(th * 20)));
        let yy = y; if (cut && y > h / 2 - 1e-4) yy += Math.sin(th * 3 + cut) * 0.07 + Math.sin(th * 7) * 0.03;   // cassure irrégulière
        p.setXYZ(i, x * f, yy, z * f);
      }
      geo.computeVertexNormals(); return geo; });
    const col = (x, z, h, broken) => {
      let y = SY;
      for (const dh of h > 1.6 ? [h * 0.38, h * 0.34, h * 0.28] : [h]) {   // tambours
        const last = y + dh >= SY + h - 1e-3; k.put(mbS, flute(dh, broken && last ? 1 + (x * 3 | 0) : 0), x, y + dh / 2, z, 0, R(0, 0.3), 0);
        if (!last) k.cyl(mbD, rB * 0.96, rB * 0.96, 0.012, x, y + dh, z, 20);   // joint
        y += dh;
      }
      if (!broken) {
        k.cyl(mb, rT * 1.02, rT * 1.02, 0.05, x, y + 0.03, z, 24);               // annelets
        k.cyl(mb, rT * 1.05, rT * 1.55, 0.18, x, y + 0.14, z, 24);               // échine évasée
        k.box(mb, rT * 3.3, 0.14, rT * 3.3, x, y + 0.3, z);                      // abaque
      } else for (let i = 0; i < 3; i++) stoneAt(k, 'slab', false, x + R(-0.5, 0.5), -0.05 + SY, z + R(-0.6, 0.6), R(0.1, 0.18));   // éclats au pied
      if (rnd() < 0.35) for (let q = 0; q < 3; q++) k.put(ivy, new THREE.IcosahedronGeometry(1, 0), x + R(-0.25, 0.25), SY + R(0.2, Math.min(h, 2.2)), z + R(-0.25, 0.25), R(0, 3), R(0, 3), R(0, 3), R(0.2, 0.32), R(0.25, 0.45), R(0.2, 0.32));   // lierre
      cols.push([x, z, 0.45]);
    };
    const xs = [-3.6, -1.8, 0, 1.8, 3.6], full = [];
    xs.forEach((x, i) => {
      const b1 = i === 4 || rnd() < 0.25, b2 = i === 0 || rnd() < 0.45;
      col(x, -1.9, b1 ? R(0.7, 2.4) : Hc, b1); col(x, 1.9, b2 ? R(0.5, 2.6) : Hc, b2);
      if (!b1) full.push(x);
    });
    // entablement sur la file de colonnes encore debout : architrave, frise de triglyphes et métopes, corniche ; fronton sur le côté gauche
    if (full.length >= 2) {
      const a = Math.min(...full), b = Math.max(...full), cx = (a + b) / 2, L = b - a + 0.9, ey = SY + Hc + 0.37;
      k.box(mb, L, 0.42, 0.8, cx, ey + 0.21, -1.9);                                  // architrave
      k.box(mbD, L + 0.02, 0.05, 0.82, cx, ey + 0.44, -1.9);                         // tænia
      k.box(mb, L, 0.46, 0.74, cx, ey + 0.7, -1.9);                                  // frise
      for (let x = a - 0.36; x <= b + 0.37; x += 0.45) { k.box(mbD, 0.2, 0.44, 0.06, x, ey + 0.7, -2.29); for (const dx of [-0.05, 0.05]) k.box(cMat('slit', '#8a8272'), 0.02, 0.38, 0.065, x + dx, ey + 0.71, -2.3); }   // triglyphes
      k.box(mb, L + 0.3, 0.1, 1.0, cx, ey + 0.98, -1.9); k.box(mbS, L + 0.4, 0.14, 1.1, cx, ey + 1.1, -1.9);   // corniche
      if (a <= -3.6 + 1e-3) {   // fronton à l'angle : un rampant brisé
        const tri = new THREE.Shape(); tri.moveTo(-0.5, 0); tri.lineTo(0.5, 0); tri.lineTo(0, 0.9); tri.closePath();
        k.put(mb, new THREE.ExtrudeGeometry(tri, { depth: 1.0, bevelEnabled: false }), a - 0.1, ey + 1.17, -2.4, 0, Math.PI / 2, 0, 1, 1, 1.6);
      }
    }
    // tambours tombés en file, chapiteau renversé, bloc de frise, piédestal et statue brisée
    for (let i = 0; i < 4; i++) k.put(mbS, flute(0.85), -2.4 + i * 0.9 + R(-0.08, 0.08), rB * 0.94, 4.1 + R(-0.25, 0.25), 0, R(-0.2, 0.2), Math.PI / 2);
    k.cyl(mb, rT * 1.55, rT * 1.05, 0.18, 2.6, 0.12, 3.8, 24, 0.3, 0, 0.2); k.box(mb, rT * 3.3, 0.14, rT * 3.3, 2.6, 0.3, 3.8, 0.4, 0.3, 0.2);
    k.box(mb, 1.6, 0.46, 0.74, 3.3, 0.23, -3.8, 0.4); for (let i = 0; i < 3; i++) k.box(mbD, 0.2, 0.44, 0.06, 2.75 + i * 0.5, 0.23, -4.17, 0.4);
    k.box(mbD, 0.7, 0.9, 0.7, 0, SY + 0.45, 0); k.box(mb, 0.82, 0.1, 0.82, 0, SY + 0.95, 0);                              // piédestal
    k.put(mbS, new THREE.CapsuleGeometry(0.17, 0.4, 4, 10), 0.02, SY + 1.32, 0, 0.05, 0, 0.08, 1.15, 1, 0.8);              // torse
    k.put(mbS, new THREE.CylinderGeometry(0.2, 0.26, 0.4, 10), 0, SY + 1.15, 0);                                              // drapé
    rubble(7, -4.2, 4.2, -3.6, 3.6, false);
    cols.push([0, 0, 0.5]);
  } else if (vi === 2) {   // tour de guet ronde, sommet effondré, pans de murs
    const r = 2.0, H = 6.2;
    for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283, h = H - (i > 10 ? (i - 10) * 0.55 : 0) * R(0.8, 1.2); k.box(st, 0.75, h + DEEP, 0.78, Math.cos(a) * r, (h - DEEP) / 2, Math.sin(a) * r, Math.PI / 2 - a); if (i % 2 === 0 && Math.abs(a - Math.PI * 1.5) > 0.3) cols.push([Math.cos(a) * r, Math.sin(a) * r, 0.6]); }
    for (let i = 0; i < 4; i++) { const a = R(0, 6.28); k.box(dark, 0.14, 0.6, 0.2, Math.cos(a) * (r + 0.36), R(2, 5), Math.sin(a) * (r + 0.36), Math.PI / 2 - a); }
    k.box(cMat('plank', '#5e4128', { proc: 'plank' }), 0.9, 1.5, 0.2, 0, 0.75, -r - 0.3);
    wall(1.6, -1.6, 5.4, -2.4, 3.2, 0.6, 1.0); wall(-1.8, 1.4, -4.8, 3.9, 2.8, 0.5, 1.0);
    rubble(9, -4, 4, -4, 4);
  } else if (vi === 3) {   // ferme abandonnée : murs bas, pignon debout avec cheminée, poutres effondrées, puits
    const W = 3.2, D = 2.3;
    wall(-W, -D, -0.7, -D, 1.8, 1.4, 0.55); wall(0.5, -D, W, -D, 1.2, 0.6, 0.55);
    wall(W, -D, W, D, 0.9, 1.6, 0.55); wall(W, D, -W, D, 1.4, 0.7, 0.55);
    wall(-W, D, -W, -D, 2.6, 2.6, 0.55);
    const gab = new THREE.Shape(); gab.moveTo(-D - 0.28, 0); gab.lineTo(D + 0.28, 0); gab.lineTo(0, 2.0); gab.closePath();
    k.put(st, new THREE.ExtrudeGeometry(gab, { depth: 0.55, bevelEnabled: false }), -W - 0.28, 2.6, 0, 0, Math.PI / 2, 0);   // pignon
    k.box(st2, 0.7, 5.6, 0.8, -W - 0.05, 2.8, 0.2);                                               // cheminée
    for (let i = 0; i < 3; i++) k.box(wood, 0.16, 0.16, 5.2, R(-1.5, 1.5), R(0.4, 1.4), R(-0.5, 0.5), R(-0.4, 0.4), R(-0.35, 0.35), 0);   // poutres tombées
    k.cyl(st, 0.7, 0.7, 0.8, 4.6, 0.2, 2.8, 14); k.cyl(dark, 0.5, 0.5, 0.82, 4.6, 0.21, 2.8, 14);   // puits
    for (const sz of [-0.55, 0.55]) k.box(wood, 0.1, 1.5, 0.1, 4.6, 1.2, 2.8 + sz);
    k.box(wood, 0.1, 0.1, 1.3, 4.6, 1.9, 2.8); cols.push([4.6, 2.8, 0.75]);
    rubble(8, -W, W, -D, D);
  } else {   // aqueduc : piles et arches, canal au sommet, dernière arche effondrée
    const n = 4, sp = 3.4, Hp = 3.6, hw = 0.7;
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * sp, hp = i === n - 1 ? 1.6 : Hp;
      k.box(st, 1.0, hp + DEEP, 1.4, x, (hp - DEEP) / 2, 0); cols.push([x, -0.3, 0.75], [x, 0.3, 0.75]);
      if (i < n - 2) { k.put(st, new THREE.TorusGeometry(sp / 2 - 0.5, 0.38, 6, 14, Math.PI).scale(1, 0.9, 1.9), x + sp / 2, Hp - 0.3, 0); }
      if (i < n - 2) k.box(st, sp, 1.0, 1.4, x + sp / 2, Hp + 0.5, 0);
    }
    k.box(st2, sp * 2 + 1, 0.3, 0.3, -sp / 2, Hp + 1.15, 0.55); k.box(st2, sp * 2 + 1, 0.3, 0.3, -sp / 2, Hp + 1.15, -0.55);   // canal
    rubble(10, sp * 0.6, sp * 2.2, -2.5, 2.5);
  }
  k.build(g); g.userData.cols = cols; return g;
}

// ── Cabane isolée : rondins sombres, toit moussu, auvent, banc, billot et hache, tonneau, tas de bois ; fume
function makeCabin(vi = 0) {
  const g = new THREE.Group(), k = Kit(), kr = Kit(), v = [{ w: '#7a5634', r: '#5f7a3a' }, { w: '#94683e', r: '#6e5a48' }][vi % 2];
  const logs = cMat('logs', v.w, { proc: 'logs' }), roofM = cMat('shingles', v.r, { proc: 'shingles' }), stone = cMat('stone', '#a49c8c', { proc: 'stone' });
  const dark = cMat('plank', '#5e4128', { proc: 'plank' }), plank = cMat('plank', '#9a7048', { proc: 'plank' }), iron = cMat('iron', '#2e3236'), moss = cMat('ivy', '#3f6a2e', {}, { flatShading: true });
  const W = 3.2, D = 3.6, B = 0.35, WH = 2.15, RISE = 1.05, T = B + WH, t = 0.15, dX = -0.6, DW = 0.95, DH = 1.72;
  k.box(stone, W + 0.25, 1.6, D + 0.25, 0, B - 0.8, 0);
  k.box(plank, W - 0.02, 0.04, D - 0.02, 0, B, 0);                                                  // plancher
  // murs creux, un groupe par pan (vue en coupe depuis l'intérieur)
  const side = {}; for (const sd of ['f', 'b', 'l', 'r']) side[sd] = Kit();
  side.b.box(logs, W, WH, t, 0, B + WH / 2, D / 2 - t / 2);
  for (const sx of [-1, 1]) side[sx > 0 ? 'r' : 'l'].box(logs, t, WH, D - 2 * t, sx * (W / 2 - t / 2), B + WH / 2, 0);
  { const l0 = -W / 2, l1 = dX - DW / 2, r0 = dX + DW / 2, r1 = W / 2, fz = -D / 2 + t / 2, f = side.f;
    f.box(logs, l1 - l0, WH, t, (l0 + l1) / 2, B + WH / 2, fz); f.box(logs, r1 - r0, WH, t, (r0 + r1) / 2, B + WH / 2, fz); f.box(logs, DW, WH - DH, t, dX, B + DH + (WH - DH) / 2, fz);
    f.box(dark, DW + 0.14, 0.09, 0.12, dX, B + DH + 0.03, -D / 2 - 0.03);
    f.box(winMat, 0.6, 0.55, 0.08, 0.75, B + 1.15, -D / 2 - 0.02); f.box(dark, 0.75, 0.07, 0.12, 0.75, B + 0.84, -D / 2 - 0.05); }
  side.r.box(winMat, 0.5, 0.5, 0.08, W / 2 + 0.01, B + 1.15, 0.4, Math.PI / 2);
  for (const sd in side) { const sg = new THREE.Group(); sg.userData.side = sd; side[sd].build(sg); g.add(sg); }
  // toit, pignons, poteaux de l'auvent, haut de la cheminée : masqués quand on est dedans
  const tri = new THREE.Shape(); tri.moveTo(-W / 2, 0); tri.lineTo(W / 2, 0); tri.lineTo(0, RISE); tri.closePath();
  kr.put(logs, new THREE.ExtrudeGeometry(tri, { depth: D, bevelEnabled: false }), 0, T, -D / 2);
  const a = Math.atan2(RISE, W / 2), hw = W / 2 + 0.4, Lr = hw / Math.cos(a), len = D + 1.9;
  for (const sx of [-1, 1]) {
    kr.box(roofM, Lr, 0.16, len, sx * (Lr / 2) * Math.cos(a), T + RISE - (Lr / 2) * Math.sin(a) + 0.1, -0.45, 0, 0, -sx * a);
    if (vi % 2 === 0) for (let q = 0; q < 5; q++) { const f = R(0.15, 0.9), zz = R(-len / 2 + 0.5, len / 2 - 0.5) - 0.45; stoneAt(kr, 'round', true, sx * f * Lr * Math.cos(a), T + RISE - f * Lr * Math.sin(a) + 0.02, zz, R(0.3, 0.55), 0.12, R(0.35, 0.7), 0, 0, -sx * a); }   // coussins de mousse
  }
  kr.box(dark, 0.2, 0.18, len + 0.05, 0, T + RISE + 0.12, -0.45);
  // auvent sur la façade (-z) : plancher, poteaux
  k.box(plank, W + 0.2, 0.1, 1.4, 0, B - 0.02, -D / 2 - 0.7);
  for (const sx of [-1, 1]) kr.box(dark, 0.12, WH + 0.4, 0.12, sx * (W / 2 - 0.05), B + (WH + 0.4) / 2, -D / 2 - 1.3);
  k.box(dark, 1.2, 0.08, 0.36, 0.7, B + 0.42, -D / 2 - 0.45); for (const sx of [0.2, 1.2]) k.box(dark, 0.08, 0.4, 0.3, sx, B + 0.2, -D / 2 - 0.45);   // banc
  const cx = -W * 0.28, cz = D * 0.25, chH = T + RISE + 0.5;                     // cheminée : le bas est l'âtre, dans la pièce
  k.box(stone, 0.5, T, 0.5, cx, T / 2, cz); kr.box(stone, 0.5, chH - T, 0.5, cx, T + (chH - T) / 2, cz);
  // tas de bois sur le côté, billot + hache, tonneau
  const logG = new THREE.CylinderGeometry(0.1, 0.1, 0.8, 7).rotateX(Math.PI / 2), wp = cMat('woodpile', '#8a6240');
  for (let r = 0; r < 3; r++) for (let q = 0; q < 5 - r; q++) k.put(wp, logG, -W / 2 - 0.25, 0.1 + r * 0.18, (q - (4 - r) / 2) * 0.21 + 0.3);
  k.cyl(wp, 0.3, 0.28, 0.5, 1.4, 0.25, -D / 2 - 2.0, 10); k.box(dark, 0.05, 0.55, 0.05, 1.42, 0.68, -D / 2 - 2.0, 0, 0, 0.5); k.box(iron, 0.05, 0.14, 0.2, 1.3, 0.92, -D / 2 - 2.0, 0, 0, 0.5);
  k.cyl(dark, 0.3, 0.3, 0.75, W / 2 + 0.4, 0.37, -D / 2 + 0.3, 10); k.cyl(iron, 0.31, 0.31, 0.05, W / 2 + 0.4, 0.2, -D / 2 + 0.3, 10); k.cyl(iron, 0.31, 0.31, 0.05, W / 2 + 0.4, 0.58, -D / 2 + 0.3, 10);
  k.build(g);
  const roof = new THREE.Group(); kr.build(roof); g.add(roof);
  // porte à gonds à droite (le battant s'ouvre vers l'intérieur, côté table)
  const door = new THREE.Group(); door.position.set(dX + DW / 2 - 0.02, B, -D / 2 + 0.05); door.userData.side = 'f'; g.add(door);
  { const leaf = new THREE.Mesh(new THREE.BoxGeometry(DW - 0.05, DH - 0.04, 0.06), dark); leaf.position.set(-(DW - 0.05) / 2, (DH - 0.04) / 2, 0); leaf.castShadow = leaf.receiveShadow = true; door.add(leaf);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), iron); knob.position.set(-(DW - 0.17), 0.92, -0.06); door.add(knob); }
  g.userData.chimney = new THREE.Vector3(cx, chH + 0.15, cz);
  g.userData.cols = [[-W / 2 - 0.25, 0.3, 0.5], [1.4, -D / 2 - 2.0, 0.3], [W / 2 + 0.4, -D / 2 + 0.3, 0.3], [W / 2 - 0.05, -D / 2 - 1.3, 0.1], [-W / 2 + 0.05, -D / 2 - 1.3, 0.1], [0.45, -D / 2 - 0.45, 0.18], [0.95, -D / 2 - 0.45, 0.18]];
  Object.assign(g.userData, { W, D, B, T, WH, t, dX, DW, door, roof, vi, kind: 'cabin', doorOpen: 1.45, porch: [-W / 2 - 0.1, -D / 2 - 1.4, W / 2 + 0.1, -D / 2] });
  return g;
}

// ── Tente de randonneur (ou tipi) et feu de camp : cercle de pierres, bûches, flammes, trépied et marmite ; fume
const TENT_C = ['#d9772e', '#5f7f4a', '#c9b48a', '#3f6f8e'];
function makeTent(vi = 0) {
  // bivouac : la tente (ou le tipi) est habitable — on y entre, on y dort ; toile dans un groupe « toit » (effacé de l'intérieur)
  const g = new THREE.Group(), k = Kit(), kr = Kit(), kw = Kit(), tipi = vi % 4 === 3;
  const canvas = cMat('canvas', tipi ? '#e2d3b0' : TENT_C[vi % 4], { fakeNormal: false }, { side: THREE.DoubleSide }), inner = cMat('tentIn', '#3a3226');
  const pole = cMat('beam', '#6a4a30'), rope = cMat('rope', '#d8cfb4'), iron = cMat('iron', '#2e3236'), peg = cMat('peg', '#c9b48a');
  const ground = cMat('groundSheet', ['#4a5a3a', '#6a4a3a', '#3a4a5a', '#5a4a3a'][vi % 4]);
  let u;
  if (tipi) {
    const H = 3.1, Rr = 1.45, DH = 1.45, rD = Rr * (1 - DH / H), gap = 0.95;
    // toile : bas ouvert devant (on entre), cône au-dessus ; bande peinte, rabats de fumée, laçage
    kw.put(canvas, new THREE.CylinderGeometry(rD, Rr, DH, 22, 1, true, Math.PI + gap / 2, Math.PI * 2 - gap), 0, DH / 2, 0);
    if (!homeTex.tipi) homeTex.tipi = stripeTex(['#a8462e', '#e2d3b0', '#2f5a6e', '#e2d3b0', '#d8a04a', '#e2d3b0'], 12, true);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(lerp(Rr, rD, 0.32), lerp(Rr, rD, 0.12), DH * 0.2, 22, 1, true, Math.PI + gap / 2, Math.PI * 2 - gap), new THREE.MeshLambertMaterial({ map: homeTex.tipi, side: THREE.DoubleSide }));
    band.position.y = DH * 0.22; band.scale.setScalar(1.006);
    for (const sx of [-1, 1]) { const a = Math.PI + sx * gap / 2; kw.rod(cMat('canvasRoll', '#cbbb94'), V(Math.sin(a) * Rr, 0.05, Math.cos(a) * Rr), V(Math.sin(a) * rD, DH, Math.cos(a) * rD), 0.06, 6); }
    kr.put(canvas, new THREE.ConeGeometry(rD, H - DH, 22, 1, true), 0, DH + (H - DH) / 2, 0);
    for (let i = 0; i < 4; i++) kr.box(pole, 0.03, 0.03, 0.12, 0, DH + 0.15 + i * 0.22, -lerp(rD, 0, (0.15 + i * 0.22) / (H - DH)) - 0.02);   // chevilles de laçage
    for (const sx of [-1, 1]) { const f = new THREE.Shape(); f.moveTo(0, 0); f.lineTo(sx * 0.45, 0.15); f.lineTo(sx * 0.12, 0.9); f.closePath(); kr.put(canvas, new THREE.ShapeGeometry(f), sx * 0.08, H - 0.75, -0.18, -0.35, 0, 0); }   // rabats de fumée
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + 0.2; kr.rod(pole, V(Math.cos(a) * Rr * 1.02, 0, Math.sin(a) * Rr * 1.02), V(-Math.cos(a) * 0.25, H + 0.75, -Math.sin(a) * 0.25), 0.03); }
    kr.put(rope, new THREE.TorusGeometry(0.1, 0.025, 4, 10).rotateX(Math.PI / 2), 0, H - 0.05, 0);   // ligature des perches
    k.put(inner, new THREE.CircleGeometry(Rr - 0.05, 22).rotateX(-Math.PI / 2), 0, 0.015, 0);
    for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; if (Math.cos(a) < -0.85) continue; k.cyl(peg, 0.02, 0.025, 0.14, Math.sin(a) * (Rr + 0.08), 0.05, Math.cos(a) * (Rr + 0.08), 4); }   // piquets
    const roof = new THREE.Group(); kr.build(roof); g.add(roof);
    const wallG = new THREE.Group(); wallG.userData.side = 'all'; kw.build(wallG); wallG.add(band); g.add(wallG);
    u = { W: Rr * 2, D: Rr * 2, R: Rr, round: true, B: 0.02, T: H, WH: DH, t: 0.1, dX: 0, DW: 0.8, roof, label: 'le tipi', layout: tipiLayout };
  } else {   // tente canadienne : double toit, tapis de sol, haubans et sardines, lanterne au mât
    const W = 1.9, Ht = 1.35, D = 2.4;
    const tri = new THREE.Shape(); tri.moveTo(-W / 2, 0); tri.lineTo(W / 2, 0); tri.lineTo(0, Ht); tri.closePath();
    const hole = new THREE.Path(); hole.moveTo(-W / 2 + 0.06, 0.02); hole.lineTo(W / 2 - 0.06, 0.02); hole.lineTo(0, Ht - 0.07); hole.closePath(); tri.holes.push(hole);
    kr.put(canvas, new THREE.ExtrudeGeometry(tri, { depth: D, bevelEnabled: false }), 0, 0, -D / 2);
    // double toit : un peu plus large, s'arrête au-dessus du sol, déborde à l'avant en auvent
    for (const sx of [-1, 1]) kr.box(cMat('fly' + vi % 4, new THREE.Color(TENT_C[vi % 4]).multiplyScalar(0.82).getStyle(), {}, { side: THREE.DoubleSide }), 0.02, Math.hypot(W / 2 + 0.12, Ht) * 0.92, D + 0.5, sx * (W / 4 + 0.07), Ht / 2 + 0.12, -0.15, 0, 0, sx * Math.atan2(W / 2 + 0.12, Ht));
    for (const sx of [-1, 1]) { const f = new THREE.Shape(); f.moveTo(0, 0); f.lineTo(sx * W / 2, 0); f.lineTo(0, Ht); f.closePath(); kr.put(canvas, new THREE.ShapeGeometry(f), 0, 0, -D / 2, 0, sx * 1.2, 0); }   // pans de porte rabattus
    for (const sx of [-1, 1]) kr.rod(rope, V(sx * 0.5, 0.7, -D / 2 - 0.1), V(sx * 0.62, 0.68, -D / 2 + 0.1), 0.012, 3);   // attaches des pans
    for (const z of [-D / 2 - 0.15, D / 2 + 0.05]) kr.box(pole, 0.04, Ht + 0.2, 0.04, 0, (Ht + 0.2) / 2, z);
    kr.box(pole, 0.03, 0.03, D + 0.35, 0, Ht + 0.02, -0.05);
    kr.box(iron, 0.12, 0.18, 0.12, 0.08, Ht - 0.1, -D / 2 - 0.2); kr.put(lampMat, new THREE.SphereGeometry(0.055, 8, 6), 0.08, Ht - 0.1, -D / 2 - 0.2);   // lanterne au mât
    const back = new THREE.Shape(); back.moveTo(-W / 2, 0); back.lineTo(W / 2, 0); back.lineTo(0, Ht); back.closePath();
    kw.put(canvas, new THREE.ShapeGeometry(back), 0, 0, D / 2 - 0.02);
    k.put(ground, new THREE.PlaneGeometry(W + 0.3, D + 0.3).rotateX(-Math.PI / 2), 0, 0.012, 0);   // tapis de sol
    k.put(inner, new THREE.PlaneGeometry(W - 0.1, D - 0.05).rotateX(-Math.PI / 2), 0, 0.02, 0);
    // haubans et sardines
    const pegAt = (a, b) => { kr.rod(rope, a, b, 0.008, 3); k.cyl(peg, 0.018, 0.024, 0.12, b.x, 0.04, b.z, 4); };
    for (const z of [-1, 1]) pegAt(V(0, Ht + 0.1, z * (D / 2 + 0.05)), V(0, 0.02, z * (D / 2 + 1.0)));
    for (const sx of [-1, 1]) for (const z of [-0.9, 0, 0.9]) pegAt(V(sx * (W / 2 + 0.04), Ht * 0.12, z), V(sx * (W / 2 + 0.75), 0.02, z));
    // affaires dehors : sac à dos, chaussures, gourde
    k.box(cMat('pack', '#8e3a2e'), 0.4, 0.58, 0.26, W / 2 + 0.3, 0.29, -D / 2 + 0.1, 0.3); k.box(cMat('packStrap', '#2e2a26'), 0.42, 0.06, 0.28, W / 2 + 0.3, 0.4, -D / 2 + 0.1, 0.3);
    for (const dx of [-0.08, 0.08]) k.box(cMat('boot', '#4a3424'), 0.1, 0.12, 0.24, -0.5 + dx, 0.06, -D / 2 - 0.35, 0.15);
    k.cyl(cMat('flask', '#7a8a6a'), 0.05, 0.05, 0.2, -0.78, 0.1, -D / 2 - 0.3, 8);
    const roof = new THREE.Group(); kr.build(roof); g.add(roof);
    const wallG = new THREE.Group(); wallG.userData.side = 'b'; kw.build(wallG); g.add(wallG);
    u = { W, D, B: 0.02, T: Ht, WH: Ht - 0.1, t: 0.06, dX: 0, DW: 1.2, roof, label: 'la tente', layout: tentLayout };
  }
  // feu de camp devant, décalé pour laisser l'entrée libre ; trépied et marmite, bûche-banc, réserve de bois
  const fx = 1.15, fz = -3.0, logC = cMat('woodpile', '#8a6240'), ash = cMat('ash', '#3a3430');
  for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; stoneAt(k, 'round', rnd() < 0.3, fx + Math.cos(a) * 0.5, -0.06, fz + Math.sin(a) * 0.5, R(0.12, 0.15), 0.1, R(0.12, 0.15)); }
  k.put(ash, new THREE.CircleGeometry(0.44, 12).rotateX(-Math.PI / 2), fx, 0.015, fz);
  campLogs(k, fx, fz, 0.85, 5);
  for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283 + 0.5; k.rod(pole, V(fx + Math.cos(a) * 0.66, 0, fz + Math.sin(a) * 0.66), V(fx, 1.1, fz), 0.022, 4); }
  k.cyl(iron, 0.15, 0.17, 0.2, fx, 0.66, fz, 10); k.rod(iron, V(fx, 1.1, fz), V(fx, 0.76, fz), 0.006, 3);
  benchLog(k, fx + 1.15, fz + 0.1, 0.3 + Math.PI / 2, 1.2, 0.17);   // bûche-banc
  for (let r = 0; r < 2; r++) for (let q = 0; q < 3 - r; q++) woodLog(k, fx - 1.2 + (q - (2 - r) / 2) * 0.16, 0.075 + r * 0.13, fz + 0.4, 0.5 + Math.PI / 2, 0.55, 0.07);
  k.build(g);
  const flame = new THREE.Group(); flame.position.set(fx, 0.1, fz); g.add(flame);
  const f1 = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.52, 7).translate(0, 0.26, 0), fireMat), f2 = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.34, 6).translate(0, 0.17, 0), fireMat2);
  f1.castShadow = f2.castShadow = false; flame.add(f1, f2);
  g.userData.flame = flame; g.userData.smokeS = 0.4;
  g.userData.chimney = new THREE.Vector3(fx, 0.45, fz - 0.1);
  g.userData.cols = [[fx, fz, 0.55], [fx + 1.15, fz + 0.1, 0.45]];
  const door = new THREE.Group(); door.position.set(0, 0, -u.D / 2); g.add(door);   // pas de battant : les pans sont déjà rabattus
  Object.assign(g.userData, u, { door, vi, home: true, interior: tentInterior });
  return g;
}

// ── Pierres levées : alignement (vi 0), cromlech (vi 1), dolmen et menhir solitaire (vi 2)
function makeMenhirs(vi = 0) {
  const g = new THREE.Group(), k = Kit(), cols = [];
  const menhir = (x, z, h, lean = 0.06, mossy = rnd() < 0.5) => { const w = h * R(0.42, 0.52); stoneAt(k, 'spire', mossy, x, -0.3, z, w, h / 1.75, w * R(0.7, 0.9), R(-lean, lean), R(0, 6.28), R(-lean, lean)); cols.push([x, z, w * 0.75]); };
  if (vi % 3 === 0) {
    const n = 5 + (rnd() * 3 | 0);
    for (let i = 0; i < n; i++) menhir((i - (n - 1) / 2) * 2.3 + R(-0.25, 0.25), R(-0.4, 0.4), lerp(3.1, 1.5, i / (n - 1)) * R(0.85, 1.1));
  } else if (vi % 3 === 1) {
    const n = 10, rr = 4.4;
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.283 + R(-0.08, 0.08), x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (i === 3) { stoneAt(k, 'spire', true, x, 0.05, z, 0.45, 0.8, 0.4, 0, a, Math.PI / 2); continue; }   // une pierre couchée
      menhir(x, z, R(1.4, 2.2), 0.05);
    }
    menhir(0, 0, 3.0, 0.03);
  } else {
        for (const [x, z, ry] of [[-0.95, 0, 0], [0.95, 0, 0], [0, 1.15, Math.PI / 2]]) { stoneAt(k, 'slab', true, x, 0.7, z, 0.62, 0.6, 1.0, 0, ry + R(-0.08, 0.08), Math.PI / 2); cols.push([x, z, 0.6]); }   // orthostates
    stoneAt(k, 'slab', true, 0, 1.6, 0.1, 1.3, 0.5, 1.1, R(-0.05, 0.05), R(-0.2, 0.2), R(-0.06, 0.06));   // table
    menhir(4.2, 2.0, 2.6, 0.05);
  }
  k.build(g); g.userData.cols = cols; return g;
}

// ── Cairn : pierres plates empilées en cône, petits cairns autour ; vi 1 : drapeaux tendus entre deux cairns
function makeCairn(vi = 0) {
  const g = new THREE.Group(), k = Kit();
  const stack = (x, z, r0, n) => {
    let y = -0.05;
    for (let i = 0; i < n; i++) { const r = lerp(r0, r0 * 0.3, i / n), th = r * R(0.45, 0.6); stoneAt(k, i % 3 === 2 ? 'round' : 'slab', false, x + R(-0.05, 0.05) * r0, y - th * 0.25, z + R(-0.05, 0.05) * r0, r / 1.4, th / 0.45, r / 1.2, R(-0.08, 0.08), R(0, 6.28), R(-0.08, 0.08)); y += th * 0.72; }
    stoneAt(k, 'spire', false, x, y - 0.1, z, r0 * 0.16, r0 * 0.22, r0 * 0.14);
    return y + r0 * 0.3;
  };
  const top = stack(0, 0, 0.85, 9);
  for (let i = 0, n = 2 + (rnd() * 3 | 0); i < n; i++) { const a = R(0, 6.28), d = R(2.2, 3.6); stack(Math.cos(a) * d, Math.sin(a) * d, R(0.25, 0.4), 3 + (rnd() * 2 | 0)); }
  for (let i = 0; i < 10; i++) { const a = R(0, 6.28), d = R(1, 3); stoneAt(k, 'round', false, Math.cos(a) * d, -0.08, Math.sin(a) * d, R(0.1, 0.22), R(0.06, 0.12)); }
  if (vi % 2 === 1) {   // drapeaux de prière
    const b = V(4.2, 0, 1.6), tb = stack(b.x, b.z, 0.5, 6), a = V(0, top - 0.1, 0); b.y = tb - 0.05;
    const cs = ['#d8443a', '#f0c84a', '#3f7fbf', '#f3eee2', '#3f8a4a'].map(c => cMat('flag' + c, c, {}, { side: THREE.DoubleSide }));
    const n = 14, rope = cMat('rope', '#d8cfb4');
    let prev = a;
    for (let i = 1; i <= n; i++) { const t = i / n, p = a.clone().lerp(b, t); p.y -= Math.sin(Math.PI * t) * 0.45; k.rod(rope, prev, p, 0.008, 3); prev = p; if (i < n) { const q = a.clone().lerp(b, t - 0.5 / n); q.y -= Math.sin(Math.PI * (t - 0.5 / n)) * 0.45; k.put(cs[i % 5], new THREE.PlaneGeometry(0.2, 0.24), q.x, q.y - 0.13, q.z, 0, Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2, 0); } }
  }
  k.build(g); g.userData.cols = [[0, 0, 0.7]]; return g;
}


// ── Moulin à vent : tour de pierre (vi 0, toit de bardeaux) ou tour chaulée à voiles de toile (vi 1) ; ailes qui tournent
function makeWindmill(vi = 0) {
  const g = new THREE.Group(), k = Kit(), white = vi % 2 === 1;
  const wall = white ? cMat('millW', '#efe9dc') : cMat('stone', '#a49c8c', { proc: 'stone' }), stone = cMat('stone', '#a49c8c', { proc: 'stone' });
  const roofM = white ? cMat('shingles', '#9a6a44', { proc: 'shingles' }) : cMat('shingles', '#5a4434', { proc: 'shingles' });
  const dark = cMat('plank', '#5e4128', { proc: 'plank' }), beam = cMat('beam', '#6a4a30'), cloth = cMat('sailCloth', white ? '#f3eee2' : '#e8dcc0', {}, { side: THREE.DoubleSide });
  const H = 6.4, r0 = 2.1, r1 = 1.5;
  k.cyl(stone, r0 + 0.25, r0 + 0.1, 2.4, 0, -0.9, 0, 18);                         // fondation (pente)
  // tour creuse : anneau bas ouvert devant la porte, anneau haut fermé ; fenêtres sur la paroi ; chapeau dans le groupe « toit »
  const DW = 1.0, DH = 1.75, rDH = lerp(r0, r1, DH / H), half = Math.asin((DW / 2 + 0.06) / r0), th0 = Math.PI + half, thL = Math.PI * 2 - 2 * half, zf = -r0 * Math.cos(half);
  const wallD = white ? cMat('millWD', '#efe9dc', {}, { side: THREE.DoubleSide }) : cMat('stoneD', '#a49c8c', { proc: 'stone' }, { side: THREE.DoubleSide });
  const wallG = new THREE.Group(); wallG.userData.side = 'all'; g.add(wallG);
  { const kw = Kit();
    kw.put(wallD, new THREE.CylinderGeometry(rDH, r0, DH, 24, 1, true, th0, thL), 0, 0.3 + DH / 2, 0);
    kw.put(wallD, new THREE.CylinderGeometry(r1, rDH, H - DH, 24, 1, true), 0, 0.3 + DH + (H - DH) / 2, 0);
    for (const sx of [-1, 1]) kw.box(wall, 0.14, DH, 0.34, sx * (DW / 2 + 0.07), 0.3 + DH / 2, zf + 0.1);   // jambages
    kw.box(wall, DW + 0.42, 0.18, 0.34, 0, 0.3 + DH + 0.05, zf + 0.1);
    for (const [y, a] of [[2.6, 0.9], [4.4, -0.7], [5.6, 2.6]]) { const r = lerp(r0, r1, (y - 0.3) / H) + 0.01; kw.box(winMat, 0.36, 0.5, 0.08, -Math.sin(a) * r, y, -Math.cos(a) * r, a); }
    kw.build(wallG); }
  k.box(stone, 1.2, 0.18, 0.6, 0, 0.3, -r0 - 0.25);
  const kr = Kit(); kr.cyl(beam, r1 + 0.15, r1 + 0.15, 0.18, 0, 0.3 + H + 0.05, 0, 18);
  kr.put(roofM, new THREE.ConeGeometry(r1 + 0.35, 2.3, 18), 0, 0.3 + H + 1.25, 0);   // chapeau
  kr.put(beam, new THREE.SphereGeometry(0.14, 8, 6), 0, 0.3 + H + 2.45, 0);
  const roof = new THREE.Group(); kr.build(roof); g.add(roof);
  if (white) for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; k.box(beam, 0.08, 0.08, 1.4, Math.cos(a) * (r1 + 0.6), 0.3 + H - 0.4, Math.sin(a) * (r1 + 0.6), Math.PI / 2 - a); }   // jambes de force
  // sacs de grain, charrette
  for (let i = 0; i < 3; i++) k.put(cMat('sack', '#c9b48a'), new THREE.SphereGeometry(0.3, 8, 6), 1.3 + i * 0.5, 0.55, -r0 - 0.4 + (i % 2) * 0.3, 0, R(0, 3), 0, 1, 0.8, 1);
  k.build(g);
  // ailes : moyeu en avant de la tour (côté −z), 4 bras à claire-voie et voiles
  const hubY = 0.3 + H - 0.2, hub = new THREE.Group(); hub.position.set(0, hubY, -r1 - 0.55); hub.rotation.z = R(0, 1.5); g.add(hub);
  const s = Kit(), L = 5.2;
  s.box(beam, 0.16, 0.16, 1.0, 0, 0, 0.5); s.put(beam, new THREE.CylinderGeometry(0.22, 0.22, 0.3, 10).rotateX(Math.PI / 2), 0, 0, -0.05);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2, c = Math.cos(a), sn = Math.sin(a), along = (d, w) => [-sn * d + c * w, c * d + sn * w];   // le long du bras (axe y tourné de a)
    s.box(beam, 0.12, L, 0.1, ...along(L / 2, 0), -0.08, 0, 0, a);   // bras (box tourné autour de z : ry=0, rx=0, rz=a)
    if (white) {   // voile de toile triangulaire
      const sh = new THREE.Shape(); sh.moveTo(0.1, 0.8); sh.lineTo(0.1, L); sh.lineTo(1.1, L - 0.4); sh.lineTo(0.8, 0.9); sh.closePath();
      s.put(cloth, new THREE.ShapeGeometry(sh), 0, 0, -0.14, 0, 0, a);
    } else {
      for (let d = 1.0; d <= L; d += 0.5) s.box(beam, 0.95, 0.045, 0.05, ...along(d, 0.45), -0.12, 0, 0, a);   // traverses
      s.box(beam, 0.05, L - 0.9, 0.06, ...along((L + 0.9) / 2, 0.9), -0.12, 0, 0, a);
      s.put(cloth, new THREE.PlaneGeometry(0.8, L * 0.55).translate(0, 0, 0), ...along(L * 0.62, 0.48), -0.13, 0, 0, a);
    }
  }
  s.build(hub);
  g.userData.sails = hub;
  const mdoor = hingedDoor(g, dark, 0, 0.3, zf + 0.06, DW - 0.06, DH - 0.04, false, cMat('iron', '#2e3236')); mdoor.userData.side = 'all';
  g.userData.cols = [];
  Object.assign(g.userData, { W: r0 * 2, D: r0 * 2, R: r0, round: true, B: 0.3, T: 0.3 + H, WH: H, t: 0.24, dX: 0, DW, door: mdoor, roof, vi, home: true, label: 'le moulin', layout: millLayout, interior: millInterior });
  return g;
}
// bûches de feu de camp : écorce, bout carbonisé vers le cœur, section de bois clair, deux bûches en croix dessous, braises
function campLogs(k, x, z, s = 1, n = 6) {
  const bark = cMat('barkLog', '#5a4230', {}, { flatShading: true }), barkL = cMat('barkLog2', '#6e5236', {}, { flatShading: true }), char = cMat('charcoal', '#1e1a18'), endM = cMat('logEnd', '#d9b27a');
  const log = (p0, p1, r, m, burnt) => {
    const pm = burnt ? p0.clone().lerp(p1, 0.6) : p1;
    k.rod(m, p0, pm, r, 7); if (burnt) k.rod(char, pm, p1, r * 0.82, 7);
    const e = p0.clone().sub(p1).normalize().multiplyScalar(0.014 * s); k.rod(endM, p0, p0.clone().add(e), r * 0.88, 7);   // section : cernes clairs
    if (!burnt) k.rod(endM, p1, p1.clone().sub(e), r * 0.88, 7);
  };
  for (const a of [0.35, 1.92]) { const d = V(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.38 * s); log(V(x, 0.06 * s, z).sub(d), V(x, 0.06 * s, z).add(d), 0.058 * s, barkL, false); }
  for (let i = 0; i < n; i++) {
    const a = i / n * 6.283 + 0.2, ca = Math.cos(a), sa = Math.sin(a);
    log(V(x + ca * 0.44 * s, 0.04 * s, z + sa * 0.44 * s), V(x + ca * 0.05 * s, 0.46 * s, z + sa * 0.05 * s), (0.05 + 0.012 * (i % 3)) * s, i % 2 ? bark : barkL, true);
  }
  for (let i = 0; i < 9; i++) k.put(i % 3 ? fireMat : char, new THREE.DodecahedronGeometry(R(0.03, 0.055) * s, 0), x + R(-0.24, 0.24) * s, 0.03 * s, z + R(-0.24, 0.24) * s, R(0, 3), R(0, 3), 0);   // braises
}
// bois coupé : texture de cernes pour les sections (anneaux clairs et sombres, écorce au bord, une fente)
let logRingTex = null;
function logEndMat() {
  if (!logRingTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    g.fillStyle = '#4a3624'; g.fillRect(0, 0, 64, 64);
    for (let r = 30; r > 0; r -= 2.2) { g.beginPath(); g.arc(32 + (30 - r) * 0.04, 32, r, 0, 6.283); g.fillStyle = r > 28 ? '#5a4230' : (r / 2.2 | 0) % 2 ? '#d9b27a' : '#c49a62'; g.fill(); }
    g.strokeStyle = '#6a4a2c'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(32, 32); g.lineTo(50, 14); g.stroke();
    logRingTex = new THREE.CanvasTexture(c); logRingTex.colorSpace = THREE.SRGBColorSpace;
  }
  return cMat('logRing', '#ffffff', {}, { map: logRingTex });
}
// une bûche couchée (axe tourné de ry autour de y) : écorce un peu bosselée, sections à cernes aux deux bouts
function woodLog(k, x, y, z, ry, L, r) {
  const geo = new THREE.CylinderGeometry(r, r, L, 9, 2), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const px = p.getX(i), pz = p.getZ(i); if (Math.abs(p.getY(i)) > L / 2 - 1e-4) continue; const j = 1 + Math.sin(px * 37 + pz * 53 + p.getY(i) * 11) * 0.07; p.setX(i, px * j); p.setZ(i, pz * j); }
  k.put(cMat('barkLog', '#5a4230', {}, { flatShading: true }), geo, x, y, z, 0, ry, Math.PI / 2);
  const dx = Math.cos(ry), dz = -Math.sin(ry);
  for (const e of [-1, 1]) k.put(logEndMat(), new THREE.CircleGeometry(r * 0.96, 12).rotateZ(R(0, 6.28)).rotateY(e * Math.PI / 2), x + dx * e * (L / 2 + 0.004), y, z + dz * e * (L / 2 + 0.004), 0, ry, 0);
}
// rondin-banc : gros tronc couché, moignon de branche, un peu de mousse
function benchLog(k, x, z, ry, L, r) {
  woodLog(k, x, r * 0.92, z, ry, L, r);
  const dx = Math.cos(ry), dz = -Math.sin(ry);
  const sx = x + dx * L * 0.3, sz = z + dz * L * 0.3; k.rod(cMat('barkLog', '#5a4230', {}, { flatShading: true }), V(sx, r * 1.2, sz), V(sx + dz * 0.25, r * 1.55, sz - dx * 0.25), r * 0.22, 6);   // moignon
  for (let i = 0; i < 3; i++) { const t = R(-0.45, -0.2) * L; k.put(cMat('moss', '#5f7a3a', {}, { flatShading: true }), new THREE.IcosahedronGeometry(1, 0), x + dx * t + R(-0.04, 0.04), r * R(1.3, 1.6), z + dz * t + R(-0.04, 0.04), 0, R(0, 3), 0, R(0.06, 0.1), 0.03, R(0.06, 0.1)); }
}
// ── Feu de camp : cercle de pierres, cendres, bûches en tipi, flammes, bancs de rondins, réserve de bois ; vi 1 : trépied et bouilloire
const fireGlowMat = new THREE.MeshBasicMaterial({ color: 0xff8a3a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
function makeCampfire(vi = 0) {
  const g = new THREE.Group(), k = Kit();
  const logC = cMat('woodpile', '#8a6240'), bark = cMat('beam', '#5e4128'), ash = cMat('ash', '#3a3430'), char = cMat('charcoal', '#1e1a18'), iron = cMat('iron', '#2e3236');
  for (let i = 0; i < 11; i++) { const a = i / 11 * 6.283 + R(-0.1, 0.1); stoneAt(k, 'round', rnd() < 0.3, Math.cos(a) * 0.62, -0.06, Math.sin(a) * 0.62, R(0.13, 0.18), R(0.1, 0.14), R(0.13, 0.18)); }
  k.put(ash, new THREE.CircleGeometry(0.55, 14).rotateX(-Math.PI / 2), 0, 0.012, 0);
  campLogs(k, 0, 0, 1);
  // bancs : rondins couchés autour
  const benches = vi === 1 ? [0.4, 2.5, 4.4] : [0.9, 3.4];
  for (const a of benches) benchLog(k, Math.cos(a) * 1.75, Math.sin(a) * 1.75, Math.PI / 2 - a, R(1.25, 1.5), R(0.18, 0.22));   // rondins tangents au cercle
  for (let r = 0; r < 3; r++) for (let q = 0; q < 4 - r; q++) woodLog(k, -1.55 + (q - (3 - r) / 2) * 0.19, 0.09 + r * 0.16, -1.25, 0.4, 0.62, R(0.075, 0.095));   // réserve de bois
  if (vi === 1) {   // trépied, crémaillère et bouilloire
    for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283 + 0.4; k.rod(bark, V(Math.cos(a) * 0.8, 0, Math.sin(a) * 0.8), V(0, 1.25, 0), 0.025, 5); }
    k.rod(iron, V(0, 1.25, 0), V(0, 0.82, 0), 0.006, 3);
    k.cyl(iron, 0.13, 0.15, 0.2, 0, 0.72, 0, 12); k.cyl(iron, 0.06, 0.13, 0.06, 0, 0.85, 0, 12); k.rod(iron, V(0.13, 0.76, 0), V(0.24, 0.84, 0), 0.015, 4);
  } else { k.rod(bark, V(0.7, 0, 0.3), V(0.1, 0.5, 0.05), 0.012, 3); k.put(cMat('marsh', '#f4efe2'), new THREE.CylinderGeometry(0.025, 0.025, 0.04, 6).rotateZ(1.0), 0.13, 0.48, 0.06); }   // bâton et guimauve
  k.build(g);
  const flame = new THREE.Group(); flame.position.set(0, 0.05, 0); g.add(flame);
  const f1 = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.7, 7).translate(0, 0.35, 0), fireMat), f2 = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.45, 6).translate(0, 0.23, 0), fireMat2);
  const f3 = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.38, 5).translate(0.12, 0.19, 0.05), fireMat);
  for (const f of [f1, f2, f3]) { f.castShadow = false; flame.add(f); }
  const glow = new THREE.Mesh(new THREE.CircleGeometry(2.6, 24).rotateX(-Math.PI / 2), fireGlowMat); glow.position.y = 0.03; glow.renderOrder = 4; g.add(glow);   // halo orangé au sol (plus fort la nuit)
  g.userData.flame = flame; g.userData.smokeS = 0.45; g.userData.chimney = new THREE.Vector3(0, 0.6, 0);
  g.userData.cols = [[0, 0, 0.6]];
  return g;
}
// ── Règles de placement. Chaque type a sa super-cellule (G tronçons de côté) : au plus un exemplaire par
// super-cellule, tiré au hasard (graine + cellule) puis gardé seulement si le terrain respecte les règles.
const hR = (x, z) => heightRaw(x, z, true);
const _lw = new Float32Array(NB);
const cwR = (x, z) => (climateWeights(x, z, _lw), _lw);
function ring(x, z, r, n = 8) {   // relief autour d'un point : min, max, moyenne (centre compris)
  const h0 = hR(x, z); let mn = h0, mx = h0, s = h0;
  for (let i = 0; i < n; i++) { const a = i / n * 6.283, h = hR(x + Math.cos(a) * r, z + Math.sin(a) * r); if (h < mn) mn = h; if (h > mx) mx = h; s += h; }
  return { h: h0, mn, mx, avg: s / (n + 1), avgRing: (s - h0) / n };
}
const waterDirs = (x, z, r, n = 12, depth = 0.6) => { let c = 0; for (let i = 0; i < n; i++) { const a = i / n * 6.283; if (hR(x + Math.cos(a) * r, z + Math.sin(a) * r) < WL - depth) c++; } return c; };
const treesAt = (x, z, w) => { let t = 0; for (let k = 0; k < NB; k++) t += w[k] * BIOMES[k].trees; return t * (0.5 + fbm(x * 0.028 + 11, z * 0.028 - 7, 3) * 0.7); };
const MARKS = [
  { id: 'phare', name: 'Phare', G: 4, p: 0.85, tries: 140, nv: 3, sep: 50, cr: 6, fr: 4, find(x, z) {
      if (seaDist(x, z) < -70 || nearRiver(x, z, 8)) return null;
      const h = hR(x, z); if (h < WL + 1.4 || h > WL + 9) return null;
      const r = ring(x, z, 3.5); if (r.mx - r.mn > 1.3 || r.mn < WL + 0.6) return null;
      const far = waterDirs(x, z, 14), near = waterDirs(x, z, 6);
      if (far < 4 || near > 2) return null;
      return { score: h - WL + far * 0.6, y: r.avg, ryFn: () => { let bx = 0, bz = 0; for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; if (hR(x + Math.cos(a) * 14, z + Math.sin(a) * 14) < WL - 0.6) { bx += Math.cos(a); bz += Math.sin(a); } } return Math.atan2(bx, bz); } };   // la tour regarde la mer, la porte (−z) s'ouvre côté terre
    } },
  { id: 'ruine', name: 'Ruine', names: RUIN_NAMES, G: 6, p: 0.75, tries: 140, nv: 5, sep: 50, cr: 8, fr: 0, find(x, z) {
      if (pathDist(x, z) < 10 || nearRiver(x, z, 12)) return null;
      const w = cwR(x, z); if (w[BI.marais] > 0.3 || w[BI.bambou] > 0.5 || w[BI.tropic] > 0.5) return null;
      const h = hR(x, z); if (h < WL + 1.5 || h > TREELINE + 2) return null;
      const r = ring(x, z, 6, 10); if (r.mx - r.mn > 1.6 || r.mn < WL + 1) return null;
      const t = treesAt(x, z, w); if (t > 0.75) return null;                                    // zone plutôt dégagée
      const o = ring(x, z, 16, 10);
      return { score: (h - o.avgRing) - (r.mx - r.mn) - t, y: r.avg - 0.15 };
    } },
  { id: 'ponton', name: 'Ponton', G: 4, p: 0.5, tries: 160, nv: 1, sep: 30, cr: 4, fr: 2.2, find(x, z) {
      const h = hR(x, z); if (h < WL + 0.05 || h > WL + 0.6 || pathDist(x, z) < 3) return null;
      const r = ring(x, z, 1.6); if (r.mx - r.mn > 1.0) return null;
      let best = null;
      for (let i = 0; i < 16; i++) {
        const a = i / 16 * 6.283, dx = Math.sin(a), dz = Math.cos(a);
        if (hR(x - dx * 3, z - dz * 3) < WL + 0.15) continue;                     // la terre derrière
        let ok = true, dmin = 9;
        for (let d = 2.5; d <= 10; d += 1.5) { const dp = WL - hR(x + dx * d, z + dz * d); if (dp < (d < 5 ? 0.25 : 0.75)) { ok = false; break; } if (d > 5) dmin = Math.min(dmin, dp); }
        if (ok && (!best || dmin > best.dmin)) best = { a, dmin };
      }
      if (!best) return null;
      return { score: best.dmin + (nearRiver(x, z, 4) ? -2 : 0), y: WL + 0.55, ry: best.a, L: 8 + Math.min(3, best.dmin) };
    } },
  { id: 'menhirs', name: 'Pierres levées', names: ['Alignement de menhirs', 'Cromlech', 'Dolmen'], G: 6, p: 0.4, tries: 120, nv: 3, sep: 40, cr: 8, fr: 0, find(x, z) {
      if (pathDist(x, z) < 9 || nearRiver(x, z, 10)) return null;
      const w = cwR(x, z); if (w[BI.desert] > 0.3 || w[BI.marais] > 0.3 || w[BI.tropic] > 0.3 || w[BI.bambou] > 0.3) return null;
      const h = hR(x, z); if (h < WL + 1 || h > TREELINE + 2) return null;
      const t = treesAt(x, z, w); if (t > 0.42) return null;                                 // clairière ou lande
      const r = ring(x, z, 5.5, 10); if (r.mx - r.mn > 1.0) return null;
      return { score: w[BI.lande] * 2 + w[BI.prairie] + w[BI.foret] * 0.6 - t * 2 - (r.mx - r.mn), y: r.avg };
    } },
  { id: 'moulin', name: 'Moulin', G: 5, p: 0.75, tries: 120, nv: 2, sep: 40, cr: 6, fr: 3.2, find(x, z) {
      const pd = pathDist(x, z); if (pd < 6 || pd > 40 || nearRiver(x, z, 10)) return null;
      const w = cwR(x, z); if (w[BI.desert] > 0.3 || w[BI.marais] > 0.3 || w[BI.tropic] > 0.25 || w[BI.bambou] > 0.3 || w[BI.montagne] > 0.3) return null;
      const h = hR(x, z); if (h < WL + 1.5 || h > TREELINE) return null;
      const t = treesAt(x, z, w); if (t > 0.5) return null;                                  // campagne dégagée, exposée au vent
      const r = ring(x, z, 3, 10); if (r.mx - r.mn > 0.7) return null;
      const o = ring(x, z, 12, 12); if (o.avgRing > h - 0.1) return null;                    // sur une butte
      return { score: (h - o.avgRing) + w[BI.prairie] + w[BI.lande] * 0.6 + w[BI.littoral] * 0.8 - t, y: r.avg, vi: w[BI.littoral] + w[BI.savane] > 0.3 ? 1 : undefined };
    } },
  { id: 'cairn', name: 'Cairn', G: 4, p: 0.6, tries: 120, nv: 2, sep: 30, cr: 4, fr: 1.4, find(x, z) {
      if (pathDist(x, z) < 2.5 || nearRiver(x, z, 6)) return null;
      const w = cwR(x, z), h = hR(x, z), crest = ridgeMaskRaw(x, z) > 0.3 || h > TREELINE - 2, moor = w[BI.lande] > 0.45;
      if (!crest && !moor) return null;
      const r = ring(x, z, 6, 10); if (r.mx > h + 0.25 || r.avgRing > h - 0.5) return null;   // sommet ou crête
      if (h > SNOWLINE + 3) return null;
      return { score: (h - r.avgRing) + (crest ? 1 : 0), y: h, vi: crest && h > TREELINE ? 1 : 0 };
    } },
  { id: 'cabane', name: 'Cabane isolée', G: 5, p: 0.5, tries: 120, nv: 2, sep: 40, cr: 6.5, fr: 3.8, find(x, z) {
      if (pathDist(x, z) < 20 || nearRiver(x, z, 8)) return null;
      const w = cwR(x, z); if (w[BI.desert] > 0.3 || w[BI.littoral] > 0.35 || w[BI.marais] > 0.3) return null;
      const h = hR(x, z); if (h < WL + 1.2 || h > TREELINE + 0.5) return null;
      const r = ring(x, z, 3.5, 10); if (r.mx - r.mn > 0.55) return null;
      return { score: treesAt(x, z, w) - (r.mx - r.mn) * 2, y: r.avg };              // de préférence à l'orée d'un bois
    } },
  { id: 'feu', name: 'Feu de camp', G: 3, p: 0.55, tries: 120, nv: 2, sep: 25, cr: 4.5, fr: 2.4, find(x, z) {
      const pd = pathDist(x, z); if (pd < 3.5 || pd > 14 || nearRiver(x, z, 4)) return null;
      const w = cwR(x, z); if (w[BI.marais] > 0.3 || w[BI.desert] > 0.5) return null;
      const h = hR(x, z); if (h < WL + 0.6 || h > SNOWLINE - 1.5) return null;
      const r = ring(x, z, 2.4, 10); if (r.mx - r.mn > 0.4) return null;
      return { score: -(r.mx - r.mn) - Math.abs(pd - 7) * 0.05, y: r.avg };
    } },
  { id: 'tente', name: 'Bivouac', G: 3, p: 0.7, tries: 120, nv: 4, sep: 30, cr: 6.5, fr: 3.4, find(x, z) {
      const pd = pathDist(x, z); if (pd < 5 || pd > 30 || nearRiver(x, z, 4)) return null;
      const w = cwR(x, z); if (w[BI.marais] > 0.3) return null;
      const h = hR(x, z); if (h < WL + 0.8 || h > SNOWLINE - 1) return null;
      const r = ring(x, z, 3.2, 10); if (r.mx - r.mn > 0.45) return null;
      return { score: -(r.mx - r.mn) + R(0, 0.2), y: r.avg };
    } },
  // ── 2e série de constructions (voir 12b-constructions.js)
  { id: 'arbre', name: 'Cabane dans les arbres', G: 5, p: 0.6, tries: 120, nv: 2, sep: 35, cr: 5, fr: 0, find(x, z) {
      if (pathDist(x, z) < 7 || nearRiver(x, z, 6)) return null;
      const w = cwR(x, z), wood = w[BI.foret] + w[BI.automne] + w[BI.clairiere] * 0.8 + w[BI.pinede] * 0.4; if (wood < 0.45) return null;
      const h = hR(x, z); if (h < WL + 1 || h > TREELINE - 1) return null;
      const r = ring(x, z, 2.6, 10); if (r.mx - r.mn > 0.7) return null;
      return { score: wood + treesAt(x, z, w) - (r.mx - r.mn), y: r.mn };
    } },
  { id: 'refuge', name: 'Refuge de montagne', G: 6, p: 0.7, tries: 140, nv: 2, sep: 50, cr: 6, fr: 3.4, find(x, z) {
      const h = hR(x, z); if (h < TREELINE - 1.5 || h > SNOWLINE - 0.5) return null;
      if (nearRiver(x, z, 8)) return null;
      const r = ring(x, z, 3.2, 10); if (r.mx - r.mn > 0.9) return null;
      return { score: (h - TREELINE) * 0.2 - (r.mx - r.mn) * 2, y: r.avg - 0.1 };
    } },
  { id: 'moulineau', name: 'Moulin à eau', G: 5, p: 0.8, tries: 160, nv: 2, sep: 40, cr: 6.5, fr: 3.5, find(x, z) {
      const rv = riverAt(x, z); if (!rv || rv.fade < 0.6 || rv.d < rv.w + 2.6 || rv.d > rv.w + 5.5 || pathDist(x, z) < 6) return null;
      const h = hR(x, z); if (h < WL + 0.5 || h > TREELINE) return null;
      const r = ring(x, z, 2.6, 10); if (r.mx - r.mn > 1.0) return null;
      let best = null; for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, q = riverAt(x + Math.cos(a) * 6, z + Math.sin(a) * 6); const d = q ? q.d - q.w : 99; if (!best || d < best.d) best = { d, a }; }
      return { score: -Math.abs(rv.d - rv.w - 3.6) - (r.mx - r.mn), y: r.avg, ry: Math.atan2(-Math.sin(best.a), Math.cos(best.a)) };   // la roue (+x) du côté de la rivière
    } },
  { id: 'ferme', name: 'Ferme', G: 6, p: 0.75, tries: 140, nv: 2, sep: 55, cr: 9, fr: 5.0, find(x, z) {
      if (pathDist(x, z) < 11 || nearRiver(x, z, 10)) return null;
      const w = cwR(x, z), open = w[BI.prairie] + w[BI.alpage] * 0.8 + w[BI.clairiere] * 0.7 + w[BI.lande] * 0.3; if (open < 0.45) return null;
      const h = hR(x, z); if (h < WL + 1.2 || h > TREELINE) return null;
      const r = ring(x, z, 6, 12); if (r.mx - r.mn > 0.9) return null;
      return { score: open - treesAt(x, z, w) - (r.mx - r.mn), y: r.avg };
    } },
  { id: 'rucher', name: 'Rucher', G: 4, p: 0.6, tries: 120, nv: 2, sep: 30, cr: 4.5, fr: 2.6, find(x, z) {
      if (pathDist(x, z) < 5 || nearRiver(x, z, 5)) return null;
      const w = cwR(x, z), fl = w[BI.prairie] + w[BI.maquis] + w[BI.alpage] + w[BI.clairiere] * 0.7 + w[BI.lande] * 0.5; if (fl < 0.4) return null;
      const h = hR(x, z); if (h < WL + 0.8 || h > TREELINE + 1) return null;
      const r = ring(x, z, 3, 10); if (r.mx - r.mn > 0.5) return null;
      return { score: fl - (r.mx - r.mn) * 2, y: r.avg, vi: w[BI.maquis] > 0.3 ? 1 : 0 };
    } },
  { id: 'pilotis', name: 'Cabane de pêcheur', G: 4, p: 0.7, tries: 160, nv: 2, sep: 35, cr: 5, fr: 0, find(x, z) {
      const w = cwR(x, z), calm = w[BI.marais] + w[BI.mangrove] + w[BI.littoral] * 0.6 + w[BI.tropic] * 0.4; if (calm < 0.35) return null;
      const h = hR(x, z); if (h < WL + 0.05 || h > WL + 0.6 || pathDist(x, z) < 3) return null;
      let best = null;
      for (let i = 0; i < 16; i++) {
        const a = i / 16 * 6.283, dx = Math.sin(a), dz = Math.cos(a);
        if (hR(x - dx * 3, z - dz * 3) < WL + 0.15) continue;
        let ok = true, dmin = 9;
        for (let d = 2.5; d <= 8; d += 1.1) { const dp = WL - hR(x + dx * d, z + dz * d); if (dp < (d < 4 ? 0.15 : 0.4)) { ok = false; break; } dmin = Math.min(dmin, dp); }
        if (ok && (!best || dmin > best.dmin)) best = { a, dmin };
      }
      if (!best) return null;
      return { score: calm + best.dmin, y: WL, ry: best.a };
    } },
  { id: 'epave', name: 'Épave', G: 6, p: 0.35, tries: 160, nv: 2, sep: 50, cr: 6, fr: 0, find(x, z) {
      if (!onBeach(x, z, hR(x, z))) return null;
      const h = hR(x, z); if (h < WL + 0.15 || h > WL + 0.9 || nearRiver(x, z, 10) || pathDist(x, z) < 5) return null;
      const r = ring(x, z, 3.5, 10); if (r.mx - r.mn > 0.8) return null;
      return { score: -(r.mx - r.mn) + waterDirs(x, z, 10) * 0.2, y: r.avg - 0.1 };
    } },
  { id: 'pise', name: 'Maison en pisé', G: 5, p: 0.75, tries: 140, nv: 2, sep: 40, cr: 6, fr: 3.4, find(x, z) {
      if (pathDist(x, z) < 6 || nearRiver(x, z, 8)) return null;
      const w = cwR(x, z), dry = w[BI.desert] + w[BI.savane] * 0.6 + w[BI.badlands] * 0.8 + w[BI.maquis] * 0.3; if (dry < 0.4) return null;
      const h = hR(x, z); if (h < WL + 1) return null;
      const r = ring(x, z, 3.4, 10); if (r.mx - r.mn > 0.5) return null;
      return { score: dry - (r.mx - r.mn) * 2, y: r.avg };
    } },
  { id: 'pagode', name: 'Pagode', G: 5, p: 0.8, tries: 140, nv: 2, sep: 45, cr: 7, fr: 3.7, find(x, z) {
      if (pathDist(x, z) < 7 || nearRiver(x, z, 8)) return null;
      const w = cwR(x, z); if (w[BI.bambou] < 0.4) return null;
      const h = hR(x, z); if (h < WL + 1 || h > TREELINE) return null;
      const r = ring(x, z, 4.5, 12); if (r.mx - r.mn > 0.7) return null;
      return { score: w[BI.bambou] - (r.mx - r.mn) * 2, y: r.avg };
    } },
  { id: 'yourte', name: 'Yourte', G: 5, p: 0.75, tries: 140, nv: 2, sep: 40, cr: 5.5, fr: 3.0, find(x, z) {
      if (pathDist(x, z) < 6 || nearRiver(x, z, 6)) return null;
      const w = cwR(x, z), st = w[BI.steppe] + w[BI.alpage] * 0.4; if (st < 0.4) return null;
      const h = hR(x, z); if (h < WL + 1 || h > SNOWLINE - 2) return null;
      const r = ring(x, z, 3.2, 10); if (r.mx - r.mn > 0.45) return null;
      return { score: st - (r.mx - r.mn) * 2, y: r.avg };
    } },
  // ── 3e série (voir 12d-constructions-3.js)
  { id: 'cordes', name: 'Pont de cordes', G: 4, p: 0.9, tries: 200, nv: 2, sep: 30, cr: 3, fr: 0, find(x, z) {
      const w = cwR(x, z); if (w[BI.badlands] < 0.35) return null;
      const hc = hR(x, z); let best = null;
      for (let i = 0; i < 8; i++) {   // une gorge : deux rebords de même hauteur, un vide profond entre les deux
        const a = i / 8 * Math.PI, dx = Math.sin(a), dz = Math.cos(a);
        for (const L of [10, 13, 16, 20]) {
          const ax = x - dx * L / 2, az = z - dz * L / 2, bx = x + dx * L / 2, bz = z + dz * L / 2, hA = hR(ax, az), hB = hR(bx, bz), top = Math.min(hA, hB);
          if (Math.abs(hA - hB) > 1.2 || top < WL + 2 || top - hc < 4) continue;
          let ok = true; for (const t of [0.2, 0.35, 0.65, 0.8]) if (hR(lerp(ax, bx, t), lerp(az, bz, t)) > top - 1.6) { ok = false; break; }
          for (const [ex, ez, sg] of [[ax, az, -1], [bx, bz, 1]]) if (!ok || Math.abs(hR(ex + dx * sg * 1.6, ez + dz * sg * 1.6) - hR(ex, ez)) > 0.9) ok = false;   // on y accède de plain-pied
          if (!ok) continue;
          const sc = (top - hc) - L * 0.08 - Math.abs(hA - hB) * 2;
          if (!best || sc > best.score) best = { score: sc, y: hA, yB: hB, L, ry: a, cx: x, cz: z };
        }
      }
      return best;
    } },
  { id: 'observatoire', name: 'Observatoire', G: 7, p: 0.8, tries: 160, nv: 2, sep: 60, cr: 5, fr: 2.8, find(x, z) {
      if (nearRiver(x, z, 10) || pathDist(x, z) < 8) return null;
      const w = cwR(x, z); if (w[BI.marais] > 0.3 || w[BI.mangrove] > 0.2 || w[BI.tropic] > 0.3 || w[BI.bambou] > 0.3) return null;
      const h = hR(x, z); if (h < WL + 5 || h > SNOWLINE + 2) return null;
      const r = ring(x, z, 3, 10); if (r.mx - r.mn > 0.7) return null;
      const o = ring(x, z, 14, 12); if (o.avgRing > h - 1.2) return null;                       // un sommet dégagé
      const t = treesAt(x, z, w); if (t > 0.45) return null;
      const dry = w[BI.desert] + w[BI.badlands] + w[BI.steppe] * 0.6 + w[BI.alpage] * 0.5 + w[BI.lande] * 0.4;
      return { score: (h - o.avgRing) * 0.6 + dry - t - (r.mx - r.mn) * 2, y: r.avg, vi: w[BI.desert] + w[BI.badlands] > 0.3 ? 1 : 0 };
    } },
  // ── eaux vives (voir 12e-eaux-vives.js) : un ruisseau qui descend la pente depuis la source
  { id: 'source', name: 'Source', names: ['Source', 'Fontaine'], G: 4, p: 0.75, tries: 110, traces: 16, nv: 2, sep: 30, cr: 4, fr: 0, find(x, z) {
      if (nearRiver(x, z, 10) || pathDist(x, z) < 3.5) return null;
      const w = cwR(x, z); if (w[BI.desert] + w[BI.badlands] + w[BI.savane] * 0.5 > 0.3 || w[BI.littoral] > 0.3 || w[BI.marais] > 0.3 || w[BI.mangrove] > 0.2) return null;
      const h = hR(x, z); if (h < WL + 1.5 || h > SNOWLINE - 1) return null;
      const r = ring(x, z, 2.5, 8); if (r.mx - r.mn > 1.5 || r.h - r.mn < 0.3) return null;   // un flanc en pente douce
      if (traceBudget-- <= 0) return null;
      const P = traceStream(x, z, 22); if (P.length < 6) return null;
      const drop = P[0][2] - P[P.length - 1][2]; if (drop < 0.9) return null;
      const cross = P.some((q, i) => i > 2 && pathDist(q[0], q[1]) < 1.0);   // un ruisseau qui coupe le sentier (gué) : plus attrayant
      return { score: P.length * 0.15 + drop * 0.3 - (r.mx - r.mn) + (cross ? 2 : 0), y: h, ry: 0, path: P, vi: pathDist(x, z) < 30 || rnd() < 0.3 ? 1 : 0 };
    } },
  { id: 'cascade', name: 'Cascade', names: ['Chute d\u2019eau', 'Cascades'], G: 5, p: 0.9, tries: 140, traces: 14, nv: 2, sep: 40, cr: 6, fr: 0, find(x, z) {
      if (nearRiver(x, z, 8) || pathDist(x, z) < 4) return null;
      const w = cwR(x, z); if (w[BI.desert] + w[BI.badlands] * 0.7 + w[BI.savane] * 0.4 > 0.35 || w[BI.littoral] > 0.4) return null;
      const h = hR(x, z); if (h < WL + 4 || h > SNOWLINE + 1) return null;
      const r = ring(x, z, 4, 8); if (r.h - r.mn < 2.2) return null;                           // un ressaut marqué tout près
      if (traceBudget-- <= 0) return null;
      const P = traceStream(x, z, 32); if (P.length < 4) return null;
      let mx = 0; for (let i = 1; i < P.length; i++) mx = Math.max(mx, P[i - 1][2] - P[i][2]);
      const drop = P[0][2] - P[P.length - 1][2]; if (drop < 3.5 || mx < 1.0) return null;
      return { score: drop + mx * 2, y: h, ry: 0, path: P, vi: mx > 1.9 ? 0 : 1 };
    } },
  // ── villages (voir 12f-village.js) : maisons autour d'une place, fontaine, lavoir, chapelle, ruelles
  { id: 'village', name: 'Village', names: ['Hameau', 'Village'], G: 6, p: 0.8, tries: 160, nv: 2, sep: 45, cr: 38, fr: 1, find(x, z) {
      x = pathX(z);                                                                                    // un village-rue : centré sur le sentier
      for (let dz = -36; dz <= 36; dz += 12) if (nearRiver(pathX(z + dz), z + dz, 12)) return null;
      const w = cwR(x, z); if (w[BI.desert] + w[BI.marais] + w[BI.littoral] + w[BI.mangrove] + w[BI.tropic] + w[BI.bambou] + w[BI.badlands] > 0.25 || w[BI.montagne] > 0.3) return null;
      const h = hR(x, z); if (h < WL + 1.6 || h > TREELINE - 1) return null;
      let flat = 0; for (let dz = -30; dz <= 30; dz += 10) for (const sg of [-1, 1]) { const hx = pathX(z + dz) + sg * 8.5, r = ring(hx, z + dz, 3.2, 8); if (r.mx - r.mn < 1.0 && r.mn > WL + 1) flat++; }
      if (flat < 6) return null;
      const open = w[BI.prairie] + w[BI.alpage] + w[BI.clairiere] + w[BI.foret] * 0.6 + w[BI.automne] * 0.6 + w[BI.lande] * 0.5;
      return { score: flat * 0.3 + open, y: h, ry: 0, x };
    } },
  // ── roches (voir 12g-roches.js)
  { id: 'grotte', name: 'Grotte', G: 6, p: 0.7, tries: 160, nv: 2, sep: 40, cr: 7.5, fr: 3.5, find(x, z) {
      if (pathDist(x, z) < 5 || nearRiver(x, z, 8)) return null;
      const w = cwR(x, z); if (w[BI.desert] + w[BI.littoral] + w[BI.marais] + w[BI.mangrove] + w[BI.tropic] > 0.3) return null;
      const h = hR(x, z); if (h < WL + 2 || h > SNOWLINE) return null;
      let up = null; for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, rise = hR(x + Math.cos(a) * 4.5, z + Math.sin(a) * 4.5) - h; if (!up || rise > up.rise) up = { a, rise }; }
      if (up.rise < 3.2) return null;                                                                  // une paroi juste derrière
      const fx = -Math.cos(up.a), fz = -Math.sin(up.a), front = hR(x + fx * 3, z + fz * 3);
      if (Math.abs(front - h) > 0.9) return null;                                                       // un replat devant l'entrée
      return { score: up.rise - Math.abs(front - h), y: h, ry: Math.atan2(-fx, -fz) };
    } },
  { id: 'chaos', name: 'Chaos de blocs', G: 5, p: 0.6, tries: 120, nv: 2, sep: 35, cr: 8.5, fr: 6, find(x, z) {
      if (pathDist(x, z) < 7 || nearRiver(x, z, 8)) return null;
      const w = cwR(x, z), rocky = w[BI.montagne] + w[BI.lande] + w[BI.foret] * 0.6 + w[BI.pinede] * 0.7 + w[BI.taiga] * 0.7 + w[BI.alpage] * 0.6 + w[BI.automne] * 0.5; if (rocky < 0.5) return null;
      const h = hR(x, z); if (h < WL + 1.5 || h > SNOWLINE - 0.5) return null;
      const r = ring(x, z, 6, 10); if (r.mx - r.mn > 3.5) return null;
      return { score: rocky + fbm(x * 0.01 + 7, z * 0.01, 2) - (r.mx - r.mn) * 0.2, y: r.mn + 0.1, vi: w[BI.montagne] > 0.4 ? 1 : 0 };
    } },
  // ── mine abandonnée (voir 12i-souterrains.js) : au pied d'une pente, dans les pays de roche et de filons
  { id: 'mine', name: 'Mine abandonnée', G: 8, p: 0.3, tries: 160, nv: 1, sep: 90, cr: 9, fr: 4, find(x, z) {
      if (pathDist(x, z) < 6 || nearRiver(x, z, 8)) return null;
      const w = cwR(x, z), ore = w[BI.montagne] + w[BI.badlands] + w[BI.lande] + w[BI.steppe] * 0.7 + w[BI.alpage] * 0.6 + w[BI.taiga] * 0.5 + w[BI.desert] * 0.5 + w[BI.maquis] * 0.4; if (ore < 0.45) return null;
      const h = hR(x, z); if (h < WL + 2 || h > SNOWLINE) return null;
      let up = null; for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, rise = hR(x + Math.cos(a) * 4.5, z + Math.sin(a) * 4.5) - h; if (!up || rise > up.rise) up = { a, rise }; }
      if (up.rise < 2.4) return null;
      const fx = -Math.cos(up.a), fz = -Math.sin(up.a), front = hR(x + fx * 4, z + fz * 4);
      if (Math.abs(front - h) > 1.2) return null;
      return { score: ore + up.rise * 0.3 - Math.abs(front - h), y: h, ry: Math.atan2(-fx, -fz), noHoles: true };
    } },
];
const MI = Object.fromEntries(MARKS.map((m, i) => [m.id, i]));
const markCache = new Map(), markSeen = new Map();
function markSite(ki, sx, sz) {
  const key = ki + ':' + sx + ',' + sz; if (markCache.has(key)) return markCache.get(key);
  const K = MARKS[ki], r = crng(sx, sz, 211 + ki * 13), span = K.G * CHK, cand = [];
  traceBudget = K.traces ?? 0;
  if (r() < K.p) {
    const save = rnd; rnd = r;
    for (let t = 0; t < K.tries; t++) {
      const x = (sx + 0.2 + r() * 0.6) * span, z = (sz + 0.2 + r() * 0.6) * span;   // centre de la super-cellule : deux éléments du même type restent espacés
      if (Math.hypot(x - clearing.x, z - clearing.y) < 26) continue;
      const s = K.find(x, z); if (!s) continue;
      if (s.x !== undefined && Math.floor(s.x / span) !== sx) continue;   // déplacé (villages : près du sentier) : il doit rester dans sa cellule
      cand.push(Object.assign({ x, z }, s));
    }
    rnd = save;
  }
  cand.sort((a, b) => b.score - a.score);
  let site = null;
  // villages : pas deux à moins de 180 m (on ne regarde que les cellules « avant » celle-ci, pour ne jamais boucler)
  const vilNear = (x, z) => K.id === 'village' && [[-1, -1], [0, -1], [1, -1], [-1, 0]].some(([i, j]) => { const v = markSite(ki, sx + i, sz + j); return v && Math.hypot(v.x - x, v.z - z) < 180; });
  for (const c of cand.slice(0, K.id === 'village' ? 40 : 6)) if (!markConflict(c.x, c.z, ki, K.sep) && !vilNear(c.x, c.z)) { site = c; break; }
  if (site) {
    if (site.vi === undefined) site.vi = (r() * K.nv) | 0;
    site.kind = K.id; site.ki = ki; site.name = K.names?.[site.vi] ?? K.name; site.cr = K.cr; site.fr = K.fr; site.id = key;
    if (K.id === 'ruine') site.cr = RUIN_CR[site.vi];
    if (K.id === 'cordes') site.cr = site.L / 2 + 2.5;   // rochers et arbres s'écartent jusqu'aux ancrages
    if (site.ry === undefined) site.ry = site.ryFn ? site.ryFn() : r() * 6.283;
    site.ox = site.x; site.oz = site.z;
    if (K.id === 'ponton') { site.ox = site.x + Math.sin(site.ry) * 1.5; site.oz = site.z + Math.cos(site.ry) * 1.5; }
    if (site.path) streamSite(site);   // sources et cascades : emprise le long du ruisseau
    if (K.id === 'village') villageSite(site, r);
    if (K.id === 'grotte' || K.id === 'mine') caveSite(site);   // le labyrinthe et ses avens
    if (K.id === 'phare') { site.ox = site.x + Math.cos(site.ry) * 1.4; site.oz = site.z - Math.sin(site.ry) * 1.4; }   // centre tour + maison
  }
  markCache.set(key, site); return site;
}
const SMALL_MARKS = new Set(['feu', 'tente', 'cairn', 'rucher']);   // s'effacent devant un village
function markConflict(x, z, upto, sep) {   // distance minimale avec les types prioritaires (déjà placés)
  const vil = MARKS[upto] && MARKS[upto].id === 'village';
  for (let ki = 0; ki < upto; ki++) {
    if (vil && SMALL_MARKS.has(MARKS[ki].id)) continue;
    const S = MARKS[ki].G * CHK, R2 = sep + 14;
    for (let sx = Math.floor((x - R2) / S); sx <= Math.floor((x + R2) / S); sx++) for (let sz = Math.floor((z - R2) / S); sz <= Math.floor((z + R2) / S); sz++) {
      const s = markSite(ki, sx, sz); if (s && Math.hypot(s.x - x, s.z - z) < Math.max(sep, MARKS[ki].sep)) return true;
    }
  }
  return false;
}
function marksInChunk(cx, cz) {
  return cachedSites('m', cx, cz, (cx, cz) => {
    if (ASSETS) return [];
    const out = [];
    MARKS.forEach((K, ki) => { const s = markSite(ki, Math.floor(cx / K.G), Math.floor(cz / K.G)); if (s && Math.floor(s.x / CHK) === cx && Math.floor(s.z / CHK) === cz) out.push(s); });
    // feux, tentes, cairns et ruchers qui tombent dans un village n'y sont pas construits
    if (out.some(m => SMALL_MARKS.has(m.kind))) {
      const kv = MI.village, G = MARKS[kv].G, vs = [];
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const v = markSite(kv, Math.floor(cx / G) + i, Math.floor(cz / G) + j); if (v) vs.push(v); }
      return out.filter(m => !SMALL_MARKS.has(m.kind) || !vs.some(v => Math.hypot(m.x - v.x, m.z - v.z) < v.cr + 6));
    }
    return out;
  });
}
function marksAround(x, z) {
  const cx = Math.floor(x / CHK), cz = Math.floor(z / CHK);
  return cachedSites('M', cx, cz, (cx, cz) => { const out = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...marksInChunk(cx + i, cz + j)); return out; });
}
function markClear(x, z) {   // 0 au cœur d'un élément remarquable, 1 au-delà : arbres, rochers et troncs s'écartent
  let k = 1; for (const m of marksAround(x, z)) k = Math.min(k, markK(m, x, z)); return k;
}
function buildMark(m) {
  const save = rnd; rnd = mulberry32(hash3(Math.round(m.x * 10), Math.round(m.z * 10), 977 + worldSeed));
  let g;
  if (m.kind === 'phare') g = makeLighthouse(m.vi);
  else if (m.kind === 'ruine') g = makeRuin(m.vi);
  else if (m.kind === 'ponton') g = makePier(m.L, zl => hR(m.x + Math.sin(m.ry) * zl, m.z + Math.cos(m.ry) * zl) - m.y);
  else if (m.kind === 'menhirs') g = makeMenhirs(m.vi);
  else if (m.kind === 'cairn') g = makeCairn(m.vi);
  else if (m.kind === 'moulin') g = makeWindmill(m.vi);
  else if (m.kind === 'feu') g = makeCampfire(m.vi);
  else if (m.kind === 'cabane') g = makeCabin(m.vi);
  else if (m.kind === 'arbre') g = makeTreehouse(m.vi);
  else if (m.kind === 'refuge') g = makeRefuge(m.vi);
  else if (m.kind === 'moulineau') g = makeWaterMill(m.vi);
  else if (m.kind === 'ferme') g = makeFarm(m.vi);
  else if (m.kind === 'rucher') g = makeApiary(m.vi);
  else if (m.kind === 'pilotis') g = makeStiltHut(m.vi, zl => hR(m.x + Math.sin(m.ry) * zl, m.z + Math.cos(m.ry) * zl) - m.y);
  else if (m.kind === 'epave') g = makeWreck(m.vi);
  else if (m.kind === 'pise') g = makeAdobe(m.vi);
  else if (m.kind === 'pagode') g = makePagoda(m.vi);
  else if (m.kind === 'yourte') g = makeYurt(m.vi);
  else if (m.kind === 'cordes') g = makeRopeBridge(m.vi, m.L, m.yB - m.y, m.L * 0.06);
  else if (m.kind === 'observatoire') g = makeObservatory(m.vi);
  else if (m.kind === 'source' || m.kind === 'cascade') g = makeStream(m);
  else if (m.kind === 'village') g = makeVillage(m);
  else if (m.kind === 'grotte') g = makeCave(m);
  else if (m.kind === 'mine') g = makeMine(m);
  else if (m.kind === 'chaos') g = makeBoulders(m);
  else g = makeTent(m.vi);
  rnd = save;
  g.position.set(m.x, m.y, m.z); g.rotation.y = m.ry; g.userData.mark = m;
  return g;
}
function* placeMarks(ch) {   // appelé par populateChunk (générateur : un élément par étape au plus)
  ch.marks = marksInChunk(ch.cx, ch.cz);
  for (const m of ch.marks) {
    if (overBudget(2)) yield;
    const g = buildMark(m); ch.group.add(g);
    const c = Math.cos(m.ry), s = Math.sin(m.ry);
    for (const [a, b, r] of g.userData.cols || []) addCollider(ch, m.x + a * c + b * s, m.z - a * s + b * c, r);
    if (g.userData.kind === 'cabin' || g.userData.home) homeFromMark(m, g, ch.key, registerHome);
    if (g.userData.deck) for (const [z0, z1, hw] of g.userData.deck) {   // passerelle et plate-forme praticables
      const dir = V(s, 0, c), a = V(m.x, 0, m.z).addScaledVector(dir, z0), L = z1 - z0, dy = g.userData.deckY;
      bridges.push({ a, b: a.clone().addScaledVector(dir, L), dir, side: V(dir.z, 0, -dir.x), half: L / 2, deckY: () => m.y + dy, ck: ch.key, norail: true, hw });
    }
    if (g.userData.chimney) { addSmoke(g); ch.smoke = (ch.smoke || []).concat([smokes[smokes.length - 1]]); }
    if (g.userData.beam) beacons.push({ o: g.userData.beam, ck: ch.key });
    if (g.userData.sails) mills.push({ o: g.userData.sails, ck: ch.key });
    if (g.userData.flame) fires.push({ o: g.userData.flame, ck: ch.key, ph: m.x });
    if (g.userData.anim) markAnims.push({ f: g.userData.anim, ck: ch.key });
    if (m.kind === 'pilotis') {   // une barque (ou un petit voilier) amarrée le long de la plate-forme, côté droit
      const lx = 2.55, lz = 6.0, bx = m.x + lx * c + lz * s, bz = m.z - lx * s + lz * c;
      if (hR(bx, bz) < WL - 0.35) {
        const bt = (Math.round(m.x) & 1 ? makeRowboat : makeSailboat)((Math.round(m.z) & 3) + 1);
        bt.position.set(bx, WL, bz); bt.rotation.y = m.ry + (Math.round(m.z) & 1 ? Math.PI : 0);
        ch.group.add(bt); boats.push(bt); (ch.boats = ch.boats || []).push(bt);
      }
    }
    if (m.kind === 'cordes') {   // tablier praticable, en chaînette ; garde-corps (cordes) ; jamais pris « par-dessous » en balade
      const dir = V(s, 0, c), a = V(m.x, 0, m.z).addScaledVector(dir, -m.L / 2), sag = m.L * 0.06;
      bridges.push({ a, b: a.clone().addScaledVector(dir, m.L), dir, side: V(dir.z, 0, -dir.x), half: m.L / 2, deckY: t => m.y + 0.11 + ropeDeckY(clamp(t), m.yB - m.y, sag), ck: ch.key, hw: 0.95, high: true });
    }
    if (m.kind === 'ponton') {
      const dir = V(s, 0, c), a = V(m.x, 0, m.z).addScaledVector(dir, -1.2), L = m.L + 1.2;
      bridges.push({ a, b: a.clone().addScaledVector(dir, L), dir, side: V(dir.z, 0, -dir.x), half: L / 2, deckY: () => m.y + 0.05, ck: ch.key, norail: true, hw: 0.85, pier: true });
      const bt = makeRowboat((Math.round(m.x) & 3) + 1), off = V(dir.z, 0, -dir.x).multiplyScalar(1.75);   // barque amarrée le long du ponton, côté échelle
      bt.position.set(m.x + s * (m.L - 2.2) + off.x, WL, m.z + c * (m.L - 2.2) + off.z); bt.rotation.y = m.ry + Math.PI;
      ch.group.add(bt); boats.push(bt); (ch.boats = ch.boats || []).push(bt);
    }
  }
}
function updateMarks(t, dt) {
  const night = clamp((winMat.emissiveIntensity - 0.3) / 1.2);
  lampMat.emissiveIntensity = 0.25 + night * 2.2; fireGlowMat.opacity = night * 0.45;
  beamMat.opacity = night * 0.32;
  for (const m of mills) m.o.rotation.z -= dt * 0.55 * U.uWind.value;
  for (const a of markAnims) a.f(t, dt);
  for (const b of beacons) { b.o.rotation.y += dt * 0.7; b.o.visible = night > 0.02; }
  for (const f of fires) { const k = 1 + Math.sin(t * 13 + f.ph) * 0.12 + Math.sin(t * 7.3 + f.ph * 2) * 0.1; f.o.scale.set(1 + Math.sin(t * 9 + f.ph) * 0.08, k, 1 + Math.cos(t * 11 + f.ph) * 0.08); f.o.rotation.y = t * 0.8; }
  // découverte : un élément vu (à moins de 70 m) apparaît sur les cartes
  for (const m of marksAround(player.position.x, player.position.z)) if (!markSeen.has(m.id) && Math.hypot(m.x - player.position.x, m.z - player.position.z) < 70) { markSeen.set(m.id, m); if (worldReady && Math.hypot(m.x - player.position.x, m.z - player.position.z) < 45) musDiscover(); }
}
function nearMark(x, z) { let best = null, bd = 1e9; for (const m of marksAround(x, z)) { const d = Math.hypot(m.ox - x, m.oz - z); if (d < m.cr + 7 && d < bd) { bd = d; best = m; } } return best; }
function drawMarkIcon(g, kind, x, y, s = 1) {   // pictogrammes à l'encre sur la carte
  g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = '#4a3220'; g.strokeStyle = '#fff8ec'; g.lineWidth = 2.2; g.lineJoin = 'round';
  const P = pts => { g.beginPath(); pts.forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b)); g.closePath(); g.stroke(); g.fill(); };
  if (kind === 'phare') { P([[-2.2, 5], [2.2, 5], [1.3, -4], [-1.3, -4]]); g.fillStyle = '#d8a43a'; g.fillRect(-1.6, -6.5, 3.2, 2.4); }
  else if (kind === 'ruine') { P([[-5, 4], [-5, -3], [-3.4, -3], [-3.4, 4]]); P([[-1, 4], [-1, -5], [0.8, -5], [0.8, 4]]); P([[3, 4], [3, 0], [4.6, -1], [4.6, 4]]); }
  else if (kind === 'ponton') { g.lineWidth = 4; g.beginPath(); g.moveTo(-4, 3); g.lineTo(4, -3); g.stroke(); g.lineWidth = 2; g.strokeStyle = '#4a3220'; g.stroke(); }
  else if (kind === 'menhirs') for (const [a, h] of [[-3.4, 6], [0, 8], [3.4, 6]]) P([[a - 1.1, 4], [a + 1.1, 4], [a + 0.8, 4 - h], [a - 0.8, 4 - h]]);
  else if (kind === 'moulin') { P([[-2.6, 5], [2.6, 5], [1.6, -2], [-1.6, -2]]); g.lineWidth = 1.6; g.strokeStyle = '#4a3220'; g.beginPath(); g.moveTo(-5, -7); g.lineTo(5, 3); g.moveTo(5, -7); g.lineTo(-5, 3); g.stroke(); }
  else if (kind === 'cairn') P([[-4, 4], [4, 4], [0, -5]]);
  else if (kind === 'cabane') P([[-4, 4], [4, 4], [4, -1], [0, -5], [-4, -1]]);
  else if (kind === 'arbre') { g.beginPath(); g.arc(0, -3, 4.2, 0, 7); g.stroke(); g.fill(); P([[-0.8, 5], [0.8, 5], [0.8, 0], [-0.8, 0]]); }
  else if (kind === 'refuge') P([[-4.5, 4], [4.5, 4], [4.5, -0.5], [0, -4], [-4.5, -0.5]]);
  else if (kind === 'moulineau') { g.beginPath(); g.arc(0, 0, 4.5, 0, 7); g.stroke(); g.fill(); g.strokeStyle = '#fff8ec'; g.lineWidth = 1.2; g.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; g.moveTo(0, 0); g.lineTo(Math.cos(a) * 4.5, Math.sin(a) * 4.5); } g.stroke(); }
  else if (kind === 'ferme') P([[-5, 4], [5, 4], [5, -1], [3, -4], [-3, -4], [-5, -1]]);
  else if (kind === 'rucher') { g.fillStyle = '#d8a43a'; P([[-3.6, 4], [3.6, 4], [3, 0], [1.6, -3], [-1.6, -3], [-3, 0]]); }
  else if (kind === 'cordes') { g.lineWidth = 1.6; g.strokeStyle = '#4a3220'; g.beginPath(); g.moveTo(-6, -2); g.quadraticCurveTo(0, 4, 6, -2); g.stroke(); for (const x of [-6, 6]) P([[x - 0.8, 3], [x + 0.8, 3], [x + 0.8, -4], [x - 0.8, -4]]); }
  else if (kind === 'observatoire') { P([[-4, 5], [4, 5], [4, 0], [-4, 0]]); g.beginPath(); g.arc(0, 0, 4, Math.PI, 0); g.closePath(); g.stroke(); g.fill(); g.fillStyle = '#fff8ec'; g.fillRect(-0.6, -4, 1.2, 3.5); }
  else if (kind === 'pilotis') { P([[-4, -0.5], [4, -0.5], [0, -5]]); g.lineWidth = 1.6; g.strokeStyle = '#4a3220'; g.beginPath(); g.moveTo(-3, -0.5); g.lineTo(-3, 5); g.moveTo(3, -0.5); g.lineTo(3, 5); g.stroke(); }
  else if (kind === 'epave') P([[-5, 1], [5, 1], [3, 4], [-3, 4]]);
  else if (kind === 'pise') P([[-4.5, 4], [4.5, 4], [4.5, -2], [0.5, -2], [0.5, -4.5], [-4.5, -4.5]]);
  else if (kind === 'pagode') { P([[-4.5, 0], [4.5, 0], [2, -2.5], [-2, -2.5]]); P([[-3.4, 4.5], [3.4, 4.5], [1.6, 1.5], [-1.6, 1.5]]); P([[-0.5, -2.5], [0.5, -2.5], [0, -6]]); }
  else if (kind === 'yourte') P([[-4.5, 4], [4.5, 4], [4.5, 0.5], [0, -3.5], [-4.5, 0.5]]);
  else if (kind === 'mine') { P([[-5, 4], [-4, -2], [0, -5], [4, -2], [5, 4]]); g.fillStyle = '#120e0c'; g.fillRect(-2, -1, 4, 5); g.fillStyle = '#e0b040'; g.fillRect(-2.6, -2, 5.2, 1.2); }
  else if (kind === 'grotte') { P([[-5, 4], [-4, -2], [0, -5], [4, -2], [5, 4]]); g.fillStyle = '#120e0c'; g.beginPath(); g.ellipse(0, 4, 2.4, 4, 0, Math.PI, 0); g.fill(); }
  else if (kind === 'chaos') for (const [a, b, r] of [[-3, 1.5, 3], [2.5, 2, 2.4], [0, -2.5, 2.2]]) { g.beginPath(); g.arc(a, b, r, 0, 7); g.stroke(); g.fill(); }
  else if (kind === 'village') { for (const [a, b] of [[-4.5, 1], [3.5, 2], [-1, -3]]) P([[a - 2, b + 2.5], [a + 2, b + 2.5], [a + 2, b], [a, b - 2], [a - 2, b]]); g.fillStyle = '#fff8ec'; g.fillRect(4.2, -6, 1, 3); }
  else if (kind === 'source') { g.fillStyle = '#4a86b8'; P([[0, -5.5], [3.4, 0.5], [2.4, 3.6], [0, 4.8], [-2.4, 3.6], [-3.4, 0.5]]); }
  else if (kind === 'cascade') { P([[-5, -5], [-1.4, -5], [-1.4, 4.5], [-5, 4.5]]); g.fillStyle = '#4a86b8'; P([[-1.4, -5], [2.2, -5], [2.2, 2], [4.8, 4.5], [-1.4, 4.5]]); }
  else if (kind === 'feu') { g.fillStyle = '#e07a2e'; P([[0, -6], [3.6, 1], [2, 4.5], [-2, 4.5], [-3.6, 1]]); g.fillStyle = '#ffd07a'; g.beginPath(); g.arc(0, 2, 1.6, 0, 7); g.fill(); }
  else { P([[-5, 4], [5, 4], [0, -4]]); g.fillStyle = '#e07a2e'; g.beginPath(); g.arc(6.5, 3, 1.6, 0, 7); g.fill(); }
  g.restore();
}

// ── Embarcations : coque lissée par couples (stations), coque extérieure peinte + intérieur en bois, liston.
// L'avant regarde vers -z, comme le personnage. y = 0 : ligne de flottaison.
function buildHull({ L, B, fb, D, bowFull = 1.7, stern = 0.55, sheer = 0.2, mid = 0.55, NS = 26, NU = 14, flat = 0.6, outCol, inCol, rimCol, thick = 0.05 }) {
  const pos = [], cols = [], idx = [];
  const st = [];   // st[i] = { z, w, ys, yk }
  for (let i = 0; i <= NS; i++) {
    const t = i / NS, f = clamp(t / mid), g = clamp((t - mid) / (1 - mid));
    const w = (B / 2) * (t < mid ? 1 - Math.pow(1 - f, bowFull) : 1 - (1 - stern) * g * g);
    const ys = fb + sheer * Math.pow(1 - f, 2.2) + 0.05 * g;                 // tonture : la proue se relève
    const yk = t < mid ? -D * (1 - 0.9 * Math.pow(1 - f, 2.5)) : -D * (1 - 0.45 * g * g);   // quille relevée à l'étrave
    st.push({ z: -L / 2 + t * L, w: Math.max(w, 0.004), ys, yk });
  }
  const pt = (s, u, k = 1) => {   // u ∈ [-1, 1] : bordé bâbord → quille → tribord ; k < 1 : coque intérieure
    const th = u * Math.PI / 2, sn = Math.sin(th), cs = Math.abs(Math.cos(th));
    const x = s.w * k * Math.sign(sn) * Math.pow(Math.abs(sn), 0.85), yk = k < 1 ? s.yk + thick * 1.5 : s.yk;
    const y = s.ys + (yk - s.ys) * Math.pow(cs, flat);
    return [x, y, s.z];
  };
  // ajoute un triangle orienté selon la direction voulue (normale ≈ ref)
  const tri = (a, b, c, ref) => {
    const A = pos.slice(a * 3, a * 3 + 3), Bv = pos.slice(b * 3, b * 3 + 3), C = pos.slice(c * 3, c * 3 + 3);
    const ux = Bv[0] - A[0], uy = Bv[1] - A[1], uz = Bv[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * ref[0] + ny * ref[1] + nz * ref[2] < 0) idx.push(a, c, b); else idx.push(a, b, c);
  };
  const vert = (p, c) => { pos.push(p[0], p[1], p[2]); cols.push(c.r, c.g, c.b); return pos.length / 3 - 1; };
  // coque extérieure puis intérieure (normales vers l'intérieur)
  for (const inner of [false, true]) {
    const base = pos.length / 3, k = inner ? 1 - thick / (B / 2) * 1.6 : 1;
    for (let i = 0; i <= NS; i++) for (let j = 0; j <= NU; j++) {
      const u = -1 + 2 * j / NU, p = pt(st[i], u, k);
      vert(p, inner ? inCol(p, st[i], u, i) : outCol(p, st[i], u, i));
    }
    for (let i = 0; i < NS; i++) for (let j = 0; j < NU; j++) {
      const a = base + i * (NU + 1) + j, b = a + 1, c = a + NU + 1, d = c + 1;
      const th = (-1 + 2 * (j + 0.5) / NU) * Math.PI / 2;   // normale extérieure de la section
      const ref = [Math.sin(th), -Math.cos(th), 0].map(v => inner ? -v : v);
      tri(a, b, c, ref); tri(b, d, c, ref);
    }
  }
  // liston : bande plate qui relie bord extérieur et bord intérieur
  for (const side of [-1, 1]) {
    const base = pos.length / 3, k = 1 - thick / (B / 2) * 1.6;
    for (let i = 0; i <= NS; i++) { const s = st[i]; vert(pt(s, side, 1), rimCol); vert(pt(s, side, k), rimCol); }
    for (let i = 0; i < NS; i++) { const a = base + i * 2; tri(a, a + 1, a + 2, [0, 1, 0]); tri(a + 1, a + 3, a + 2, [0, 1, 0]); }
  }
  // tableau arrière : face extérieure peinte, face intérieure en bois, rebord
  const s = st[NS];
  for (const inner of [false, true]) {
    const k = inner ? 1 - thick / (B / 2) * 1.6 : 1, dz = inner ? -thick : 0, base = pos.length / 3;
    const ctr = vert([0, (s.ys + s.yk) / 2, s.z + dz], inner ? inCol([0, 0, s.z], s, 0, NS) : outCol([0, s.ys - 0.1, s.z], s, 0, NS));
    for (let j = 0; j <= NU; j++) { const p = pt(s, -1 + 2 * j / NU, k); p[2] += dz; vert(p, inner ? inCol(p, s, 0, NS) : outCol(p, s, 0, NS)); }
    for (let j = 0; j < NU; j++) tri(ctr, base + 1 + j, base + 2 + j, [0, 0, inner ? -1 : 1]);
  }
  { // dessus du tableau
    const base = pos.length / 3, k = 1 - thick / (B / 2) * 1.6;
    for (let j = 0; j <= NU; j++) { const u = -1 + 2 * j / NU, a = pt(s, u, 1), b = pt(s, u, k); b[2] -= thick; vert(a, rimCol); vert(b, rimCol); }
    for (let j = 0; j < NU; j++) { const a = base + j * 2; tri(a, a + 1, a + 2, [0, 1, 0.3]); tri(a + 1, a + 3, a + 2, [0, 1, 0.3]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(idx); g.computeVertexNormals();
  g.userData.st = st; g.userData.pt = pt;
  return g;
}
// masque de flottaison : la coque plonge sous le niveau de l'eau, et l'eau (transparente, dessinée après) apparaîtrait
// à l'intérieur ; un plan invisible qui n'écrit que la profondeur, à fleur d'eau dans la coque, l'en empêche
const hullMaskMat = new THREE.MeshBasicMaterial({ colorWrite: false });
function hullMask(grp, geo, y = 0.015) {
  const { st, pt } = geo.userData, pos = [], idx = [];
  for (const s of st) {
    let x = 0;
    if (s.yk < y && s.ys > y) for (let i = 0; i <= 40; i++) { const p = pt(s, i / 40); if (p[1] >= y) { x = Math.abs(p[0]) * 0.97; break; } }
    pos.push(-x, y, s.z, x, y, s.z);
  }
  for (let i = 0; i < st.length - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, hullMaskMat); m.renderOrder = 50; m.userData.noShadow = true; grp.add(m); return m;   // dessiné après les opaques (le perso assis reste visible)
}
const boatAdd = (grp, geo, m, x = 0, y = 0, z = 0, parent = grp) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.castShadow = me.receiveShadow = true; parent.add(me); return me; };
const boatRig = () => cMat('rig', '#ffffff', {}, { vertexColors: true });
// voile triangulaire gonflée : coins (point de drisse, d'amure, d'écoute) dans le plan local ; laizes et lattes en couleur
function sailGeo(head, tack, clew, bulge, base, stripe, seams = 7, stripeAt = -1) {
  const N = 10, verts = [], cols = [], idx = [], row = [];
  let o = 0; for (let i = 0; i <= N; i++) { row.push(o); o += N - i + 1; }
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N - i; j++) {
    const a = i / N, b = (N - i) ? j / (N - i) : 0;   // a : du pied vers la tête ; b : du guindant vers la chute
    const foot = tack.clone().lerp(clew, b), p = foot.lerp(head, a);
    p.x += Math.sin(Math.PI * b) * (1 - a * 0.7) * bulge;
    verts.push(p.x, p.y, p.z);
    const seam = Math.abs(((a * seams) % 1) - 0.5) > 0.46, band = stripeAt >= 0 && Math.abs(a - stripeAt) < 0.06;
    const c = band ? stripe : seam ? base.clone().multiplyScalar(0.86) : base;
    cols.push(c.r, c.g, c.b);
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < N - i; j++) {
    const a = row[i] + j, b = row[i] + j + 1, c = row[i + 1] + j; idx.push(a, b, c);
    if (j < N - i - 1) idx.push(b, row[i + 1] + j + 1, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
const SAIL_LOOKS = [   // coque, liston/bande, voile, bande de voile
  { hull: '#f1ece0', stripe: '#24365a', sail: '#f4efe2', band: '#24365a', bottom: '#8a3a2e' },
  { hull: '#203a5c', stripe: '#e9e2d0', sail: '#b8643c', band: '#b8643c', bottom: '#3a2a26' },   // voiles tannées
  { hull: '#2f5a44', stripe: '#e9dfc4', sail: '#efe6cf', band: '#c94a3a', bottom: '#2e2a26' },
  { hull: '#e9e3d4', stripe: '#b2402e', sail: '#f4efe2', band: '#b2402e', bottom: '#30404a' },
];
function makeSailboat(vi = 0) {
  const look = SAIL_LOOKS[vi % SAIL_LOOKS.length], grp = new THREE.Group(), L = 3.7, B = 1.4;
  const hullC = col(look.hull), stripeC = col(look.stripe), bottomC = col(look.bottom), boot = col('#f4f0e6'), wood = col('#a87a4c'), woodD = col('#8a6040');
  const geo = buildHull({ L, B, fb: 0.36, D: 0.3, bowFull: 1.9, stern: 0.62, sheer: 0.2, NU: 16,
    outCol: p => p[1] < -0.01 ? bottomC : p[1] < 0.04 ? boot : p[1] > 0.3 + Math.max(0, -p[2] - 0.6) * 0.12 ? stripeC : hullC,
    inCol: (p, s, u, i) => (i % 2 ? wood : woodD), rimCol: col('#7a5434') });
  boatAdd(grp, geo, cMat('boat', '#ffffff', {}, { vertexColors: true })); hullMask(grp, geo);
  const pt = geo.userData.pt, st = geo.userData.st;
  // pont avant (blanc cassé, bordé de teck) jusqu'au mât + hiloire du cockpit
  { const n = 11, pos = [], cl = [], idx = [], deckC = col('#ebe4d2');
    for (let i = 0; i <= n; i++) { const s = st[i]; for (const u of [-1, 0, 1]) { const p = pt(s, u * 0.999); p[1] = s.ys + 0.015 + (u === 0 ? 0.04 : 0); p[0] = u * s.w * 0.98; pos.push(...p); cl.push(deckC.r, deckC.g, deckC.b); } }
    for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const a = i * 3 + j; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setIndex(idx); g.computeVertexNormals();
    boatAdd(grp, g, cMat('boat', '#ffffff', {}, { vertexColors: true }));
    const zc = st[n].z, wc = st[n].w;
    boatAdd(grp, new THREE.BoxGeometry(wc * 1.7, 0.1, 0.05), cMat('plank', '#8a6040', { proc: 'plank' }), 0, st[n].ys + 0.05, zc);   // hiloire
  }
  // cockpit : plancher, bancs latéraux, barre et safran
  const plank = cMat('plank', '#a87c50', { proc: 'plank' });
  boatAdd(grp, new THREE.BoxGeometry(0.5, 0.04, 1.2), plank, 0, -0.12, 0.65);
  for (const sx of [-1, 1]) boatAdd(grp, new THREE.BoxGeometry(0.2, 0.05, 1.0), plank, sx * 0.4, 0.18, 0.75);
  boatAdd(grp, new THREE.BoxGeometry(1.0, 0.05, 0.2), plank, 0, 0.2, 0.25);           // banc transversal
  const dark = cMat('mast', '#2a2622'), spar = cMat('spar', '#c49a62');
  boatAdd(grp, new THREE.BoxGeometry(0.05, 0.62, 0.32), dark, 0, -0.2, L / 2 + 0.12);    // safran
  boatAdd(grp, new THREE.CylinderGeometry(0.02, 0.025, 0.85, 6).rotateX(Math.PI / 2 - 0.15), spar, 0, 0.42, L / 2 - 0.3);   // barre
  boatAdd(grp, new THREE.BoxGeometry(0.035, 0.5, 0.42), dark, 0, -0.45, -0.05);        // dérive
  // mât, haubans, étai
  const mz = -0.55, mh = 4.3, rig = boatRig(), ropeC = col('#3a3630');
  boatAdd(grp, new THREE.CylinderGeometry(0.04, 0.055, mh, 8), spar, 0, 0.3 + mh / 2, mz);
  boatAdd(grp, new THREE.CylinderGeometry(0.07, 0.04, 0.08, 8), dark, 0, 0.3 + mh, mz);   // tête de mât
  const top = V(0, 0.3 + mh * 0.82, mz), bowP = pt(st[0], 0); bowP[1] = st[0].ys;
  boatAdd(grp, cylBetween(top, V(bowP[0], bowP[1], bowP[2] + 0.05), 0.008, 0.008, ropeC, 4), rig);
  for (const sx of [-1, 1]) boatAdd(grp, cylBetween(top, V(sx * 0.62, 0.38, mz + 0.25), 0.007, 0.007, ropeC, 4), rig);
  // grand-voile sur la bôme : elle pivote autour du mât
  const pivot = new THREE.Group(); pivot.position.set(0, 0, mz); grp.add(pivot);
  boatAdd(grp, new THREE.CylinderGeometry(0.035, 0.035, 2.05, 7).rotateX(Math.PI / 2), spar, 0, 0.78, 1.03, pivot);
  const sailC = col(look.sail), bandC = col(look.band);
  const main = boatAdd(grp, sailGeo(V(0, 0.3 + mh - 0.1, 0.04), V(0, 0.82, 0.05), V(0, 0.82, 2.0), 0.24, sailC, bandC, 8, vi % 2 ? -1 : 0.2), cMat('sail', '#ffffff', {}, { side: THREE.DoubleSide, vertexColors: true }), 0, 0, 0, pivot);
  for (let k = 1; k <= 3; k++) { const a = k / 4.2, y = 0.82 + (mh - 0.9) * a, z = 2.0 * (1 - a); boatAdd(grp, new THREE.BoxGeometry(0.02, 0.02, z * 0.7), spar, 0.08 * (1 - a), y, 0.05 + z * 0.62, pivot); }   // lattes
  // foc : pivote autour de l'étai (point d'amure à l'étrave)
  const jib = new THREE.Group(); jib.position.set(0, bowP[1], bowP[2] + 0.1); grp.add(jib);
  const tH = V(0, top.y - bowP[1] - 0.12, top.z - bowP[2] - 0.15);
  boatAdd(grp, sailGeo(tH, V(0, 0.08, 0), V(0, 0.1, 1.15), 0.16, sailC, bandC, 6, -1), cMat('sail', '#ffffff', {}, { side: THREE.DoubleSide, vertexColors: true }), 0, 0, 0, jib);
  // fanion en tête de mât (girouette)
  const flag = boatAdd(grp, new THREE.PlaneGeometry(0.34, 0.12).translate(0.17, 0, 0).rotateY(-Math.PI / 2), cMat('flag', '#e8b830', {}, { side: THREE.DoubleSide }), 0, 0.3 + mh + 0.02, mz);
  grp.userData = { kind: 'sail', pivot, jib, flag, sail: main, ph: R(0, 6.28), sailing: false,
    len: L, draft: 0.28, vmax: 5.5, acc: 3, turnK: 2.4, seat: { z: 1.05, y: -0.08 }, aft: false, icon: '⛵', name: 'le voilier' };
  return grp;
}
// Barque à rames : bordé à clins peint, intérieur verni, bancs, dames de nage, avirons animés
const ROW_LOOKS = ['#8fb3c4', '#e6dfcf', '#6f8c62', '#b45a44', '#d9b65a'];
function makeRowboat(vi = 0) {
  const grp = new THREE.Group(), L = 2.8, B = 1.2, paint = col(ROW_LOOKS[vi % ROW_LOOKS.length]), trim = col('#f1ece0');
  const wood = col('#b08050'), woodD = col('#946a40'), bottom = col('#5a4636');
  const geo = buildHull({ L, B, fb: 0.3, D: 0.2, bowFull: 1.5, stern: 0.5, sheer: 0.16, NU: 14, flat: 0.45, thick: 0.045,
    outCol: (p, s, u) => { if (p[1] < 0.0) return bottom; const strake = Math.floor(Math.abs(u) * 7);   // virures à clins : ombre alternée
      const c = p[1] > s.ys - 0.05 ? trim : paint; return strake % 2 ? c.clone().multiplyScalar(0.9) : c; },
    inCol: (p, s, u) => (Math.floor(Math.abs(u) * 7) % 2 ? wood : woodD), rimCol: col('#7a5434') });
  boatAdd(grp, geo, cMat('boat', '#ffffff', {}, { vertexColors: true })); hullMask(grp, geo);
  const plank = cMat('plank', '#a87c50', { proc: 'plank' }), dark = cMat('mast', '#2a2622'), spar = cMat('spar', '#c49a62');
  boatAdd(grp, new THREE.BoxGeometry(0.5, 0.03, 1.9), plank, 0, -0.1, 0.1);                 // caillebotis
  for (const [z, w] of [[0.05, 1.08], [0.95, 0.86], [-0.75, 0.82]]) boatAdd(grp, new THREE.BoxGeometry(w, 0.05, 0.22), plank, 0, 0.13, z);   // bancs
  boatAdd(grp, new THREE.TorusGeometry(0.04, 0.012, 4, 8).rotateY(Math.PI / 2), dark, 0, 0.42, -L / 2 + 0.12);   // anneau d'étrave
  // dames de nage et avirons (pivot au bordé, au niveau du banc central)
  const oars = [];
  for (const sx of [-1, 1]) {
    boatAdd(grp, new THREE.TorusGeometry(0.035, 0.01, 4, 8, Math.PI).rotateY(Math.PI / 2), dark, sx * 0.57, 0.36, 0.38);
    const o = new THREE.Group(); o.position.set(sx * 0.57, 0.36, 0.38); grp.add(o);
    const arm = new THREE.Group(); o.add(arm);
    boatAdd(grp, new THREE.CylinderGeometry(0.022, 0.022, 2.1, 6).rotateZ(Math.PI / 2), spar, sx * 0.6, 0, 0, arm);     // manche
    boatAdd(grp, new THREE.BoxGeometry(0.5, 0.025, 0.14), spar, sx * 1.55, 0, 0, arm);                                  // pelle
    boatAdd(grp, new THREE.CylinderGeometry(0.03, 0.03, 0.18, 6).rotateZ(Math.PI / 2), dark, -sx * 0.38, 0, 0, arm);    // poignée
    oars.push({ o, arm, sx });
  }
  grp.userData = { kind: 'row', oars, stroke: 0, ph: R(0, 6.28), sailing: false,
    len: L, draft: 0.2, vmax: 3.4, acc: 2.4, turnK: 2.8, seat: { z: 0.02, y: -0.08 }, aft: true, icon: '🚣', name: 'la barque' };
  setOars(grp.userData, 0, 0);
  return grp;
}
// avirons : phase de nage φ et intensité k (0 = avirons au repos, rentrés le long de la coque)
function setOars(ud, phi, k) {
  for (const { o, arm, sx } of ud.oars) {
    // sin φ > 0 : pelle vers l'avant ; cos φ < 0 : la pelle recule dans l'eau (passe), sinon elle revient en l'air
    const sweep = Math.sin(phi) * 0.55 * k;
    o.rotation.y = sx * (sweep - (1 - k) * 1.15);              // repos : avirons traînés le long de la coque
    arm.rotation.z = -sx * (0.24 - 0.12 * Math.cos(phi) * k - (1 - k) * 0.1);
  }
}
// Paddle : planche gonflable, pad antidérapant, aileron ; la pagaie change de côté toutes les quelques passes
const SUP_LOOKS = [['#3fa3a8', '#f0ead8'], ['#e2785a', '#f3eee2'], ['#f0c84a', '#2a4a5a'], ['#e9e5da', '#3f7f9a']];
function makeSup(vi = 0) {
  const [c1, c2] = SUP_LOOKS[vi % SUP_LOOKS.length], grp = new THREE.Group(), L = 2.65, W = 0.7;
  const sh = new THREE.Shape(), N = 28;
  const hw = t => W / 2 * (t < 0.45 ? Math.pow(Math.sin(Math.PI / 2 * t / 0.45), 0.6) : 1 - 0.4 * Math.pow((t - 0.45) / 0.55, 2.5));   // nez arrondi, arrière carré
  sh.moveTo(0, -L / 2);
  for (let i = 1; i <= N; i++) sh.lineTo(hw(i / N), -L / 2 + i / N * L);
  for (let i = N; i >= 1; i--) sh.lineTo(-hw(i / N), -L / 2 + i / N * L);
  sh.lineTo(0, -L / 2);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 3, curveSegments: 4 });
  g.rotateX(Math.PI / 2); g.translate(0, 0.07, 0);   // la forme (x, z) devient le plan horizontal ; dessus à y ≈ 0.1
  { const p = g.attributes.position, cols = new Float32Array(p.count * 3), a = col(c1), b = col(c2);
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), z = p.getZ(i), lift = Math.pow(Math.max(0, -z / (L / 2) - 0.55) / 0.45, 2) * 0.12;   // nez relevé
      p.setY(i, y + lift); const c = y < 0.02 ? b : a; cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3)); g.computeVertexNormals(); }
  boatAdd(grp, g, cMat('boat', '#ffffff', {}, { vertexColors: true }));
  boatAdd(grp, new THREE.BoxGeometry(W * 0.62, 0.012, 0.9), cMat('pad', c2), 0, 0.112, 0.2);   // pad
  for (let k = 0; k < 5; k++) boatAdd(grp, new THREE.BoxGeometry(W * 0.6, 0.006, 0.02), cMat('padl', '#3a3a36'), 0, 0.12, -0.2 + k * 0.2);
  boatAdd(grp, new THREE.BoxGeometry(0.02, 0.18, 0.22), cMat('mast', '#2a2622'), 0, -0.07, L / 2 - 0.3);   // aileron
  boatAdd(grp, new THREE.TorusGeometry(0.05, 0.012, 4, 10), cMat('mast', '#2a2622'), 0, 0.12, -0.75).rotation.x = Math.PI / 2;   // poignée
  // pagaie : manche, pelle, poignée en T
  const paddle = new THREE.Group(); grp.add(paddle);
  const pv = new THREE.Group(); paddle.add(pv);
  const shaftM = cMat('mast', '#2a2622');
  boatAdd(grp, new THREE.CylinderGeometry(0.014, 0.014, 1.45, 6), shaftM, 0, 0, 0, pv);
  boatAdd(grp, new THREE.BoxGeometry(0.12, 0.3, 0.016), cMat('blade', c2), 0, -0.86, 0, pv);   // pelle : face à l'arrière (elle pousse l'eau)
  boatAdd(grp, new THREE.BoxGeometry(0.11, 0.025, 0.025), shaftM, 0, 0.73, 0, pv);
  grp.userData = { kind: 'sup', paddle, pv, stroke: 0, side: 1, ph: R(0, 6.28), sailing: false,
    len: L, draft: 0.1, vmax: 2.8, acc: 2.2, turnK: 3.2, seat: { z: 0.15, y: 0.1 }, aft: false, stand: true, icon: '🏄', name: 'le paddle' };
  setPaddle(grp.userData, 0, 0);
  return grp;
}
function setPaddle(ud, phi, k) {
  const { paddle, pv } = ud;
  if (k <= 0.01) { paddle.position.set(0.22, 0.14, 0.3); pv.rotation.set(Math.PI / 2, 0, 0); return; }   // au repos, couchée sur la planche
  const s = ud.side, pull = Math.sin(phi);   // pull > 0 : la pelle est dans l'eau et recule
  paddle.position.set(s * 0.4, 0.74 + 0.22 * Math.max(0, -Math.cos(phi)) * k, 0.05);   // retour : pelle hors de l'eau
  pv.rotation.set(-0.4 * pull * k, 0, s * 0.26);   // le bas de la pagaie s'écarte de la planche (jamais au travers)
}
const BOAT_MAKERS = { sail: makeSailboat, row: makeRowboat, sup: makeSup };
function updateBoats(t) {
  for (const b of boats) { if (b.userData.sailing) continue; const ph = b.userData.ph; if (b.userData.flag) b.userData.flag.rotation.y = Math.sin(t * 3 + ph) * 0.4; b.rotation.z = Math.sin(t * 0.9 + ph) * 0.04; b.rotation.x = Math.sin(t * 0.7 + ph * 2) * 0.05; b.position.y = WL - 0.02 + Math.sin(t * 1.1 + ph) * 0.03; }
}
const smokes = [];
function addSmoke(g) {
  const puffs = [];
  for (let k = 0; k < 7; k++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), smokeMat.clone()); m.castShadow = false; m.userData.ph = k / 7; g.add(m); puffs.push(m); }
  smokes.push({ g, puffs });
}
function updateSmoke(t, night) {
  for (const s of smokes) for (const m of s.puffs) {
    const f = (t * 0.12 + m.userData.ph) % 1, c = s.g.userData.chimney, k = s.g.userData.smokeS ?? 1;
    m.position.set(c.x + f * 1.4 * k + Math.sin(t + m.userData.ph * 9) * 0.15 * k, c.y + f * 3.2 * Math.sqrt(k), c.z - f * 0.5 * k);
    m.scale.setScalar((0.5 + f * 2.2) * k);
    m.material.opacity = (1 - f) * smooth(0, 0.12, f) * 0.55;
    m.material.color.setScalar(night ? 0.55 : 0.88);
  }
}
scene.add(player);

const MOTES = 500;
const moteGeo = new THREE.BufferGeometry();
const moteP = new Float32Array(MOTES * 3), moteC = new Float32Array(MOTES * 3), moteSeed = new Float32Array(MOTES * 4);
for (let i = 0; i < MOTES; i++) { for (let k = 0; k < 4; k++) moteSeed[i * 4 + k] = Math.random(); }
moteGeo.setAttribute('position', new THREE.BufferAttribute(moteP, 3));
moteGeo.setAttribute('color', new THREE.BufferAttribute(moteC, 3));
const moteMat = new THREE.PointsMaterial({ size: 1, sizeAttenuation: false, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
const motes = new THREE.Points(moteGeo, moteMat); motes.frustumCulled = false;
scene.add(motes);
function updateMotes(t, p) {
  const fire = p.motes.kind === 'fireflies';
  const n = Math.min(MOTES, Math.round(MOTES * p.motes.amount * 0.45 * (fire && !ASSETS ? NIGHT.ff : 1))); moteGeo.setDrawRange(0, n);   // lucioles : surtout l'été
  moteMat.size = p.motes.size * Math.max(1, Math.round(1.6 / p.pixel)) * (fire ? 1.6 : 1); moteMat.color.set(p.motes.color);
  for (let i = 0; i < n; i++) {
    const s = moteSeed.subarray(i * 4, i * 4 + 4);
    const bx = (s[0] - 0.5) * 44, bz = (s[1] - 0.5) * 34;
    let x = camTarget.x + ((bx + Math.sin(t * 0.13 + s[2] * 20) * 2 - camTarget.x % 44 + 66) % 44 - 22);
    let z = camTarget.z + ((bz + Math.cos(t * 0.11 + s[3] * 20) * 2 - camTarget.z % 34 + 51) % 34 - 17);
    const y = height(x, z) + (fire ? 0.4 + s[2] * 2.2 : 0.6 + s[3] * 6) + Math.sin(t * 0.5 + s[0] * 30) * 0.4;
    moteP[i * 3] = x; moteP[i * 3 + 1] = y; moteP[i * 3 + 2] = z;
    const b = fire ? Math.pow(Math.max(0, Math.sin(t * (0.6 + s[3]) + s[1] * 40)), 6) : 0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(t * (0.8 + s[2] * 1.5) + s[0] * 50)), 3);
    moteC[i * 3] = moteC[i * 3 + 1] = moteC[i * 3 + 2] = b * 0.6;
  }
  moteGeo.attributes.position.needsUpdate = true; moteGeo.attributes.color.needsUpdate = true;
}

// ════════════════════════════════════════════════════════════════════
//  Constructions (2e série) : cabane dans les arbres, refuge de montagne, moulin à eau, ferme, rucher,
//  cabane de pêcheur sur pilotis, épave, maison en pisé, pagode, yourte. Façade / entrée vers −z.
// ════════════════════════════════════════════════════════════════════
const markAnims = [];
const worldLeafMat = () => [M.leaves, DM.leaves];   // M (global) est masqué par les matériaux locaux dans les fonctions ci-dessous   // petites animations propres à un élément : { ck, f(t, dt) }
const CM = () => ({
  dark: cMat('plank', '#5e4128', { proc: 'plank' }), plank: cMat('plank', '#9a7048', { proc: 'plank' }), beam: cMat('beam', '#6a4a30'),
  stone: cMat('stone', '#a49c8c', { proc: 'stone' }), iron: cMat('iron', '#2e3236'), rope: cMat('rope', '#d8cfb4'), straw: cMat('straw', '#d4b25e', {}, { flatShading: true }),
});
// toit à deux pans (pente sur x, faîtage le long de z) : 2 plaques + faîtière
function gableRoof(k, m, ridgeM, W, D, y, rise, over = 0.35, th = 0.14) {
  const a = Math.atan2(rise, W / 2), L = (W / 2 + over) / Math.cos(a);
  for (const sx of [-1, 1]) k.box(m, L, th, D + over * 2, sx * (L / 2) * Math.cos(a), y + rise - (L / 2) * Math.sin(a) + th * 0.6, 0, 0, 0, -sx * a);
  k.box(ridgeM, 0.16, 0.14, D + over * 2 + 0.04, 0, y + rise + 0.1, 0);
}
const gableWall = (k, m, W, D, y, rise) => { const tri = new THREE.Shape(); tri.moveTo(-W / 2, 0); tri.lineTo(W / 2, 0); tri.lineTo(0, rise); tri.closePath(); k.put(m, new THREE.ExtrudeGeometry(tri, { depth: D, bevelEnabled: false }), 0, y, -D / 2); };

// ── 1. Cabane dans les arbres : grand chêne, plate-forme sur jambes de force, cabanon, échelle de corde, balançoire
function makeTreehouse(vi = 0) {
  const g = new THREE.Group(), k = Kit(), M = CM(), bark = cMat('barkTH', '#5a4532', {}, { flatShading: true });
  const roofC = ['#b3423a', '#3f6a8e'][vi % 2];
  // tronc évasé, racines, maîtresses branches (aucune du côté de la cabane, vers +x +z)
  k.cyl(bark, 0.62, 0.42, 8.0, 0, 4.0, 0, 9);
  for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283 + 0.3; k.rod(bark, V(Math.cos(a) * 0.3, 0.7, Math.sin(a) * 0.3), V(Math.cos(a) * 1.25, -0.05, Math.sin(a) * 1.25), 0.2, 6); }
  const brs = [[2.0, 1.9, 6.2], [2.9, 1.7, 6.8], [4.2, 1.6, 6.5], [5.4, 2.0, 7.2]];
  for (const [a, r, y] of brs) k.rod(bark, V(0, y - 1.3, 0), V(Math.cos(a) * r, y + 0.6, Math.sin(a) * r), 0.17, 6);
  // houppier : le même feuillage que les chênes du monde, assez haut pour laisser la place au toit
  { const gb = new GB(), clumps = [{ c: V(0, 9.5, 0), r: 2.4 }];
    for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283 + R(-0.3, 0.3), d = R(1.8, 2.8), nearHut = Math.abs(((a - 0.68 + 9.42) % 6.283) - 3.14) < 0.7;
      clumps.push({ c: V(Math.cos(a) * d, nearHut ? R(8.5, 9.2) : R(7.4, 8.6), Math.sin(a) * d), r: R(1.5, 2.0) }); }
    canopy(gb, clumps, vi % 2 ? PAL.red : PAL.oak, 0.95, 17);
    const [lm, ld] = worldLeafMat(), im = new THREE.InstancedMesh(gb.build(), lm, 1); im.setMatrixAt(0, new THREE.Matrix4()); im.setColorAt(0, new THREE.Color(1, 1, 1));
    im.castShadow = im.receiveShadow = true; im.customDepthMaterial = ld; im.computeBoundingSphere(); g.add(im); }
  // plate-forme (le tronc la traverse), jambes de force, garde-corps (ouvert en haut de l'échelle)
  const PY = 3.4, X0 = -1.7, X1 = 2.9, Z0 = -1.4, Z1 = 2.4, LX = 1.2, LW = 0.75;
  k.box(M.plank, X1 - X0, 0.12, Z1 - Z0, (X0 + X1) / 2, PY, (Z0 + Z1) / 2);
  for (let x = X0 + 0.3; x < X1; x += 0.5) k.box(M.dark, 0.03, 0.125, Z1 - Z0 - 0.04, x, PY + 0.003, (Z0 + Z1) / 2);   // joints des planches
  for (const [x, z] of [[X0 + 0.1, Z0 + 0.1], [X1 - 0.1, Z0 + 0.1], [X0 + 0.1, Z1 - 0.1], [X1 - 0.1, Z1 - 0.1]]) k.rod(M.beam, V(x * 0.22, PY - 1.8, z * 0.22), V(x, PY - 0.06, z), 0.07, 5);
  const rail = (x0, z0, x1, z1) => { for (const y of [PY + 0.5, PY + 0.92]) k.rod(M.beam, V(x0, y, z0), V(x1, y, z1), 0.035, 5); const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.9)); for (let i = 0; i <= n; i++) k.box(M.beam, 0.08, 0.95, 0.08, lerp(x0, x1, i / n), PY + 0.5, lerp(z0, z1, i / n)); };
  rail(X0, Z0, LX - LW, Z0); rail(LX + LW, Z0, X1, Z0); rail(X0, Z0, X0, Z1); rail(X0, Z1, 0.3, Z1);
  // échelle de bois face à la porte : on y monte (voir rampFrom / rampTo)
  const LB = -1.85;
  for (const sx of [-0.25, 0.25]) k.rod(M.beam, V(LX + sx, PY + 0.95, Z0 + 0.02), V(LX + sx, 0.02, LB), 0.045, 5);
  for (let i = 1; i < 12; i++) { const t = i / 12; k.box(M.beam, 0.5, 0.05, 0.07, LX, lerp(PY, 0.02, t), lerp(Z0, LB, t)); }
  // cabane : un sous-groupe (sa propre maison), porte vers l'échelle
  const CW = 2.4, CD = 2.0, WH = 1.75, B = PY + 0.06, t = 0.08, dX = LX - 1.6, DW = 0.72, DH = 1.42, roofM = cMat('shingles', roofC, { proc: 'shingles' });
  const hut = new THREE.Group(); hut.position.set(1.6, 0, 1.3); g.add(hut);
  const side = hollowWalls(CW, CD, B, WH, t, M.plank, dX, DW, DH);
  side.f.box(winMat, 0.5, 0.45, 0.05, 0.55, B + 1.05, -CD / 2 - 0.02); side.f.box(M.dark, 0.6, 0.06, 0.08, 0.55, B + 0.8, -CD / 2 - 0.05);
  side.r.put(winMat, new THREE.CylinderGeometry(0.22, 0.22, 0.06, 14).rotateZ(Math.PI / 2), CW / 2 + 0.02, B + 1.05, 0.2);
  side.r.put(M.dark, new THREE.TorusGeometry(0.23, 0.035, 5, 14).rotateY(Math.PI / 2), CW / 2 + 0.04, B + 1.05, 0.2);
  buildSides(hut, side);
  const kr = Kit(); gableWall(kr, M.plank, CW, CD, B + WH, 0.8); gableRoof(kr, roofM, M.dark, CW, CD, B + WH, 0.8, 0.25, 0.1);
  kr.cyl(M.iron, 0.04, 0.04, 0.9, 0.7, B + WH + 0.9, 0.5, 6);   // tuyau du petit poêle
  const roof = new THREE.Group(); kr.build(roof); hut.add(roof);
  const door = hingedDoor(hut, M.dark, dX, B, -CD / 2 + 0.04, DW, DH, false);
  // balançoire : sous une longue branche à part, bien à l'écart de la plate-forme et de l'échelle
  const ba = 3.35, br = 3.7, sy = 5.5; k.rod(bark, V(0, 4.6, 0), V(Math.cos(ba) * (br + 0.5), sy + 0.25, Math.sin(ba) * (br + 0.5)), 0.13, 6);
  const sw = new THREE.Group(); sw.position.set(Math.cos(ba) * br, sy, Math.sin(ba) * br); g.add(sw);
  { const ks = Kit(); for (const sx of [-0.25, 0.25]) ks.rod(M.rope, V(sx, 0, 0), V(sx, -4.85, 0), 0.018, 4); ks.box(M.plank, 0.65, 0.05, 0.25, 0, -4.85, 0); ks.build(sw); }
  sw.rotation.y = -ba + Math.PI / 2;
  g.userData.anim = (t) => { sw.rotation.x = Math.sin(t * 1.1) * 0.12 * U.uWind.value; };
  // lanterne au coin de la plate-forme, guirlande de fanions
  k.box(M.iron, 0.14, 0.2, 0.14, X1 - 0.1, PY + 1.05, Z0 + 0.1); k.put(lampMat, new THREE.SphereGeometry(0.07, 8, 6), X1 - 0.1, PY + 1.05, Z0 + 0.1);
  for (let i = 0; i < 9; i++) { const u = i / 8, x = lerp(X0 + 0.1, LX - LW, u), y = PY + 1.25 - Math.sin(Math.PI * u) * 0.25; k.put(cMat('flag' + (i % 3), ['#c8503a', '#e8c86a', '#4f8a9a'][i % 3]), new THREE.ConeGeometry(0.08, 0.16, 3).rotateX(Math.PI), x, y - 0.08, Z0 + 0.02); }
  k.build(g);
  // au sol : le tronc, et de part et d'autre de l'échelle (on ne se glisse pas sous la cabane par le côté)
  g.userData.cols = [[0, 0, 0.6], ...[-1.3, -0.8, -0.3, 0.2].flatMap(z => [[LX - 0.95, z, 0.3], [LX + 0.95, z, 0.3]])];
  Object.assign(hut.userData, { W: CW, D: CD, B, T: B + WH, WH, t, dX, DW, door, roof, vi, home: true, label: 'la cabane dans les arbres', layout: treeLayout, interior: treeInterior,
    rampFrom: LB - 1.3, rampTo: Z0 - 1.3, entryZ: LB - 1.3 - 0.4 });   // repère de la cabane (z monde − 1,3) : pied de l'échelle → bord de la plate-forme
  Object.assign(g.userData, { home: true, homeG: hut });
  return g;
}
function treeLayout(u) {
  const ix = u.W / 2 - u.t, iz = u.D / 2 - u.t, bed = { x: ix - 0.47, z: 0.02, w: 0.85, d: 1.7, top: 0.32 };
  return { ix, iz, F: u.B, bed, table: { x: -0.78, z: 0.56 }, sleepAt: bedLayout(bed),
    furn: [[bed.x - bed.w / 2, -0.85, ix, 0.87], [-ix, 0.22, -0.42, iz], [-ix, -iz, -0.88, -0.35]] };
}
function* treeInterior(h, R0, ig) {
  const L = h.L, F = L.F, ix = L.ix, iz = L.iz, I = IM(), k = () => R0.k;
  addPane(h, 0.55, F + 1.05, -iz - 0.01, 0, 'f', 1, 0.42, 0.38); addPane(h, ix + 0.01, F + 1.05, 0.2, Math.PI / 2, 'r', -1, 0.34, 0.34);
  // matelas posé sur une estrade de planches, édredon, coussins, couverture roulée
  const b = L.bed;
  k().box(I.woodD, b.w + 0.06, 0.14, b.d + 0.06, b.x, F + 0.07, b.z);
  k().box(I.linen, b.w - 0.04, 0.14, b.d - 0.06, b.x, F + 0.21, b.z);
  quiltBox(ig, b.x, F + 0.31, b.z - 0.22, b.w, b.d * 0.62);
  for (const dx of [-0.18, 0.18]) k().put(I.linen, new THREE.CapsuleGeometry(0.08, 0.2, 3, 8).rotateZ(Math.PI / 2), b.x + dx, F + 0.36, b.z + b.d / 2 - 0.2);
  k().put(I.green, new THREE.CylinderGeometry(0.1, 0.1, 0.7, 8).rotateZ(Math.PI / 2), b.x, F + 0.38, b.z - b.d / 2 + 0.15);
  R0.flush(); yield;
  // caisse-table avec lampe, livres empilés, bol ; petit tabouret
  const tb = L.table; k().box(I.wood, 0.6, 0.45, 0.55, tb.x, F + 0.225, tb.z); k().box(I.woodD, 0.64, 0.03, 0.59, tb.x, F + 0.46, tb.z);
  lampAt(R0.k, I, tb.x + 0.15, F + 0.47, tb.z + 0.1);
  for (let i = 0; i < 3; i++) k().box([I.red, I.blue, I.mus][i], 0.2, 0.04, 0.14, tb.x - 0.12, F + 0.495 + i * 0.04, tb.z - 0.05, i * 0.3);
  k().cyl(I.cer, 0.06, 0.08, 0.05, tb.x + 0.18, F + 0.5, tb.z - 0.14, 10);
  k().cyl(I.woodL, 0.16, 0.16, 0.3, -0.2, F + 0.15, 0.55, 10);
  // étagère sur le mur de gauche : bocaux, livres, pomme de pin, longue-vue
  const sx = -ix + 0.12;
  for (const y of [0.95, 1.35]) { k().box(I.woodL, 0.22, 0.03, 0.6, sx, F + y, -0.62); for (let i = 0; i < 4; i++) k().box([I.red, I.green, I.mus, I.blue][(i + (y > 1 ? 2 : 0)) % 4], 0.14, 0.2 + (i % 2) * 0.04, 0.04, sx, F + y + 0.12, -0.84 + i * 0.06); }
  k().cyl(cMat('jar', '#c8d8c8'), 0.05, 0.05, 0.12, sx, F + 1.01, -0.42, 8); k().cyl(I.copper, 0.03, 0.04, 0.32, sx, F + 1.45, -0.45, 8, 0, 0, Math.PI / 2);
  k().put(cMat('cone', '#7a5232', {}, { flatShading: true }), new THREE.ConeGeometry(0.05, 0.12, 6), sx, F + 1.03, -0.3);
  // tapis tressé, fanions sous le faîte, dessin punaisé, feuilles séchées
  if (!homeTex.rugT) homeTex.rugT = stripeTex(['#c8603a', '#e8d8b0', '#4f8a9a', '#e8d8b0'], 12);
  const rug = new THREE.Mesh(new THREE.CircleGeometry(0.55, 18).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: homeTex.rugT })); rug.position.set(-0.25, F + 0.012, -0.15); rug.receiveShadow = true; ig.add(rug);
  for (let i = 0; i < 8; i++) { const u = i / 7, x = lerp(-ix + 0.1, ix - 0.1, u); k().put(cMat('flag' + (i % 3), ['#c8503a', '#e8c86a', '#4f8a9a'][i % 3]), new THREE.ConeGeometry(0.06, 0.12, 3).rotateX(Math.PI), x, F + 1.62 - Math.sin(Math.PI * u) * 0.12, 0); }
  k().box(cMat('paper', '#efe6cf'), 0.34, 0.26, 0.01, -0.2, F + 1.15, iz - 0.01);
  for (let i = 0; i < 3; i++) k().put(cMat('leafD' + i, ['#c8752e', '#9c4d22', '#b8862f'][i]), new THREE.CircleGeometry(0.06, 5).scale(1, 1.6, 1), 0.2 + i * 0.12, F + 1.2 + (i % 2) * 0.06, iz - 0.012, 0, Math.PI, 0);
}

// ── 3. Moulin à eau : rez de pierre, étage à colombages, roue à aubes côté +x (face à la rivière), bief en bois
function makeWaterMill(vi = 0) {
  const g = new THREE.Group(), k = Kit(), M = CM();
  const W = 4.2, D = 5.0, B = 0.3, H1 = 2.0, H2 = 1.8, T = B + H1 + H2, RISE = 1.6;
  const plaster = cMat('millW', '#efe6d2'), roofM = cMat('shingles', ['#8a4a34', '#5a4434'][vi % 2], { proc: 'shingles' }), white = cMat('white', '#efe8da');
  k.box(M.stone, W + 0.2, 1.0, D + 0.2, 0, B - 0.5, 0);
  // rez de pierre creux (on y entre par la porte charretière) ; étage, colombages et toit dans le groupe « toit »
  const t = 0.3, dX = -0.5, DW = 1.2, DH = 1.6, kr = Kit(), side = hollowWalls(W, D, B, H1, t, M.stone, dX, DW, DH);
  side.f.box(white, DW + 0.25, 0.12, 0.12, dX, B + DH + 0.08, -D / 2 - 0.04); side.f.box(winMat, 0.55, 0.6, 0.06, 1.1, B + 1.3, -D / 2 - 0.02);
  buildSides(g, side);
  kr.box(M.stone, W, 0.12, D, 0, B + H1 - 0.06, 0);   // plafond
  kr.box(plaster, W + 0.1, H2, D + 0.1, 0, B + H1 + H2 / 2, 0);
  // colombages
  for (const sz of [-1, 1]) { for (let i = 0; i <= 4; i++) kr.box(M.beam, 0.12, H2, 0.06, -W / 2 + i * W / 4, B + H1 + H2 / 2, sz * (D / 2 + 0.06)); kr.box(M.beam, W + 0.15, 0.12, 0.07, 0, B + H1 + 0.06, sz * (D / 2 + 0.06)); kr.rod(M.beam, V(-W / 2, B + H1, sz * (D / 2 + 0.07)), V(-W / 4, T, sz * (D / 2 + 0.07)), 0.05); }
  for (const sx of [-1, 1]) for (let i = 0; i <= 5; i++) kr.box(M.beam, 0.06, H2, 0.12, sx * (W / 2 + 0.06), B + H1 + H2 / 2, -D / 2 + i * D / 5);
  gableWall(kr, plaster, W, D, T, RISE); gableRoof(kr, roofM, M.dark, W, D, T, RISE, 0.4, 0.16);
  // porte charretière, fenêtres, sacs de farine
  for (const [x, y] of [[-0.9, B + H1 + 0.9], [0.9, B + H1 + 0.9]]) kr.box(winMat, 0.55, 0.6, 0.06, x, y, -D / 2 - 0.08);
  for (let i = 0; i < 4; i++) k.put(cMat('sack', '#e8dcc0'), new THREE.SphereGeometry(0.28, 8, 6), -1.6 + (i % 2) * 0.45, 0.45 + (i > 1 ? 0.35 : 0), -D / 2 - 0.4, 0, R(0, 3), 0, 1, 0.8, 1);
  // bief : canal de planches porté par des poteaux, qui verse l'eau sur le haut de la roue
  const WX = W / 2 + 0.55, WR = 1.75, WY = B + 1.0, wMat = cMat('flume', '#6ab0c8', {}, { transparent: true, opacity: 0.75 });
  k.box(M.plank, 0.7, 0.06, 4.0, WX, WY + WR + 0.35, -D / 2 - 1.6); for (const sx of [-1, 1]) k.box(M.plank, 0.05, 0.3, 4.0, WX + sx * 0.35, WY + WR + 0.5, -D / 2 - 1.6);
  k.box(wMat, 0.6, 0.04, 4.0, WX, WY + WR + 0.42, -D / 2 - 1.6);
  for (const z of [-D / 2 - 3.2, -D / 2 - 1.2]) k.box(M.beam, 0.12, WY + WR + 0.3, 0.12, WX, (WY + WR + 0.3) / 2, z);
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 1.0), wMat); fall.position.set(WX, WY + WR - 0.1, -D / 2 + 0.38); fall.rotation.x = -0.25; g.add(fall);
  k.cyl(M.iron, 0.12, 0.12, 0.9, W / 2 + 0.35, WY, -D / 2 + 1.0 + 0.2, 8, 0, 0, Math.PI / 2);   // axe
  k.build(g);
  // roue : axe le long de x, en bout de bâtiment côté −z (sous le bief)
  const wheel = new THREE.Group(); wheel.position.set(WX, WY, -D / 2 + 1.2); g.add(wheel);
  { const kw = Kit(), n = 12;
    for (const sx of [-0.28, 0.28]) { kw.put(M.beam, new THREE.TorusGeometry(WR, 0.06, 5, 24).rotateY(Math.PI / 2), sx, 0, 0); kw.put(M.beam, new THREE.TorusGeometry(WR * 0.45, 0.05, 5, 16).rotateY(Math.PI / 2), sx, 0, 0); }
    for (let i = 0; i < n; i++) { const a = i / n * 6.283; kw.rod(M.beam, V(0, 0, 0), V(0.0, Math.sin(a) * WR, Math.cos(a) * WR), 0.04, 5); kw.box(M.plank, 0.62, 0.05, 0.42, 0, Math.sin(a) * (WR - 0.12), Math.cos(a) * (WR - 0.12), 0, -a, 0); }   // aubes radiales
    kw.put(M.iron, new THREE.CylinderGeometry(0.16, 0.16, 0.7, 10).rotateZ(Math.PI / 2), 0, 0, 0); kw.build(wheel); }
  g.userData.anim = (t, dt) => { wheel.rotation.x -= dt * 0.8; fall.material.opacity = 0.65 + Math.sin(t * 6) * 0.08; };
  g.userData.cols = [[WX, -D / 2 + 1.2, 0.9]];
  const roof = new THREE.Group(); kr.build(roof); g.add(roof);
  const door = hingedDoor(g, M.dark, dX, B, -D / 2 + 0.04, DW, DH, false, M.iron);
  Object.assign(g.userData, { W, D, B, T, WH: H1, t, dX, DW, door, roof, vi, home: true, label: 'le moulin à eau', layout: waterMillLayout, interior: waterMillInterior });
  return g;
}

// ── 5. Rucher : ruches de paille (skeps) sous un abri de bois, lavandes, abeilles qui butinent, enfumoir
function makeApiary(vi = 0) {
  const g = new THREE.Group(), k = Kit(), M = CM();
  const roofM = cMat('shingles', '#6a4a36', { proc: 'shingles' }), lav = cMat('lavFl', ['#8a6ac8', '#c86a9a'][vi % 2], {}, { flatShading: true }), stem = cMat('lavSt', '#5d7a4a', {}, { flatShading: true });
  // abri en appentis : 4 poteaux, toit incliné, étagère
  const W = 3.4, D = 1.1;
  for (const [x, z, h] of [[-W / 2, -D / 2, 1.9], [W / 2, -D / 2, 1.9], [-W / 2, D / 2, 1.5], [W / 2, D / 2, 1.5]]) k.box(M.beam, 0.1, h, 0.1, x, h / 2, z);
  k.box(roofM, W + 0.5, 0.1, D + 0.6, 0, 1.75, 0, 0, Math.atan2(0.4, D), 0); k.box(M.dark, W + 0.1, 1.5, 0.06, 0, 0.75, D / 2 + 0.04);
  k.box(M.plank, W, 0.08, D - 0.1, 0, 0.55, 0); for (const x of [-W / 2 + 0.1, 0, W / 2 - 0.1]) k.box(M.beam, 0.08, 0.55, 0.08, x, 0.27, 0);
  // ruches : anneaux de paille empilés
  const skep = (x, y, z, s = 1) => { for (let i = 0; i < 6; i++) { const r = 0.32 * s * Math.cos(i / 6 * 1.35); k.put(M.straw, new THREE.TorusGeometry(Math.max(0.04, r), 0.055 * s, 5, 12).rotateX(Math.PI / 2), x, y + 0.05 + i * 0.085 * s, z); } k.put(M.straw, new THREE.SphereGeometry(0.06 * s, 6, 4), x, y + 0.56 * s, z); k.box(cMat('soot', '#1c1a18'), 0.1, 0.05, 0.04, x, y + 0.06, z - 0.3 * s); };
  const hives = [[-1.1, 0.59, -0.05], [0, 0.59, -0.05], [1.1, 0.59, -0.05], [-1.9, 0, -1.2, 0.9], [2.0, 0, -1.0, 1]];
  for (const [x, y, z, s] of hives) { if (!y) k.cyl(M.stone, 0.32, 0.34, 0.12, x, 0.06, z, 10); skep(x, y + (y ? 0 : 0.12), z, s || 1); }
  // lavandes devant
  for (let i = 0; i < 22; i++) { const x = R(-2.6, 2.6), z = R(-2.6, -1.5), s = R(0.7, 1.1); k.put(stem, new THREE.ConeGeometry(0.22 * s, 0.3 * s, 6), x, 0.15 * s, z); for (let j = 0; j < 5; j++) k.put(lav, new THREE.ConeGeometry(0.03, 0.14, 4), x + R(-0.14, 0.14) * s, (0.38 + R(0, 0.12)) * s, z + R(-0.14, 0.14) * s); }
  // enfumoir sur l'étagère
  k.cyl(cMat('copper', '#c0703e'), 0.07, 0.07, 0.2, 1.55, 0.69, 0.2, 10); k.put(cMat('copper', '#c0703e'), new THREE.ConeGeometry(0.07, 0.08, 10), 1.55, 0.83, 0.2);
  k.build(g);
  // abeilles : petits points qui tournent autour des ruches et vers les fleurs
  const beeM = new THREE.MeshBasicMaterial({ color: 0x2a2418 }), beeG = new THREE.SphereGeometry(0.03, 4, 3), bees = [];
  for (let i = 0; i < 18; i++) { const b = new THREE.Mesh(beeG, beeM), hv = hives[i % hives.length]; b.userData = { hx: hv[0], hy: (hv[1] || 0.12) + 0.4, hz: hv[2], r: R(0.3, 1.1), sp: R(1.5, 3) * (rnd() < 0.5 ? -1 : 1), ph: R(0, 6.28), fl: R(0, 1) }; g.add(b); bees.push(b); }
  g.userData.anim = (t) => { for (const b of bees) { const u = b.userData, a = t * u.sp + u.ph, out = Math.max(0, Math.sin(t * 0.4 + u.ph)) * u.fl; b.position.set(u.hx + Math.cos(a) * u.r, u.hy + Math.sin(a * 2.3) * 0.15 + out * -0.2, u.hz + Math.sin(a) * u.r * 0.7 - out * 1.4); } };
  g.userData.cols = [[-1, 0, 0.7], [1, 0, 0.7], [-1.9, -1.2, 0.4], [2.0, -1.0, 0.4]];
  return g;
}

function netMat() {
  if (netMat.m) return netMat.m;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.strokeStyle = 'rgba(230,220,190,.9)'; x.lineWidth = 2;
  for (let i = 0; i <= 64; i += 8) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 64); x.moveTo(0, i); x.lineTo(64, i); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 2);
  return (netMat.m = new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide }));
}

// ── 7. Épave : vieux voilier échoué, gîté et ensablé, membrures à nu, mât brisé, ancre, tonneaux
function makeWreck(vi = 0) {
  const g = new THREE.Group(), k = Kit(), M = CM(), L = 7.5, B = 2.4;
  const hullC = col(['#a88c6a', '#8a9a94'][vi % 2]), wood = col('#b49a74'), dk = col('#76604a');   // bois délavé par le sel
  const geo = buildHull({ L, B, fb: 0.9, D: 0.7, bowFull: 1.8, stern: 0.6, sheer: 0.3, NU: 16, thick: 0.08,
    outCol: (p, s, u) => (Math.floor(Math.abs(u) * 9 + p[2] * 0.3) % 3 === 0 ? dk : hullC).clone().multiplyScalar(0.85 + 0.15 * Math.sin(p[2] * 3)), inCol: () => wood, rimCol: col('#5a4a38') });
  // la moitié arrière de la coque a perdu son bordé : on ne garde que les triangles côté proue
  const pos = geo.attributes.position, idx = geo.index ? geo.index.array : null, keep = [];
  if (idx) { for (let i = 0; i < idx.length; i += 3) { const z = (pos.getZ(idx[i]) + pos.getZ(idx[i + 1]) + pos.getZ(idx[i + 2])) / 3, xx = Math.abs(pos.getX(idx[i])), yy = pos.getY(idx[i]); if (z < L * 0.28 || (yy < 0.1 && xx < B * 0.3)) keep.push(idx[i], idx[i + 1], idx[i + 2]); } geo.setIndex(keep); }
  const hull = new THREE.Group(); hull.position.set(0, 0.45, 0); hull.rotation.set(0.06, 0.15, -0.3); g.add(hull);
  hull.add(Object.assign(new THREE.Mesh(geo, cMat('boat', '#ffffff', {}, { vertexColors: true })), { castShadow: true, receiveShadow: true }));
  { const kh = Kit(), rib = cMat('ribs', '#8a7258');
    for (let z = L * 0.2; z < L / 2 - 0.3; z += 0.45) { const w = B / 2 * (1 - Math.pow((z - L * 0.05) / (L * 0.5), 2) * 0.4); kh.put(rib, new THREE.TorusGeometry(w, 0.06, 4, 10, Math.PI * R(0.7, 1)).rotateZ(Math.PI + R(0, 0.3)).rotateY(Math.PI / 2), 0, 0.85, z, 0, 0, 0, 1, 1.15, 1); }
    kh.box(rib, 0.16, 0.14, L * 0.9, 0, -0.6, 0.1);   // quille
    kh.rod(cMat('mast', '#4a3a2a'), V(0, 0.2, -0.6), V(0.05, 3.6, -0.4), 0.09, 6); kh.rod(cMat('mast', '#4a3a2a'), V(0.05, 3.6, -0.4), V(0.4, 3.9, 0.3), 0.07, 6);   // mât brisé
    kh.build(hull); }
  // sable amassé contre la coque, planches éparses, ancre, tonneaux, cordage
  const sand = cMat('sandW', '#d8c49a', {}, { flatShading: true });
  for (let i = 0; i < 6; i++) k.put(sand, new THREE.SphereGeometry(1, 7, 5), R(-1.4, 1.4), -0.35, R(-3, 3), 0, R(0, 3), 0, R(1.0, 1.8), 0.45, R(1.0, 1.6));
  for (let i = 0; i < 6; i++) k.box(cMat('ribs', '#6e5a44'), R(0.8, 1.6), 0.05, 0.18, R(-4, 4), 0.04, R(-5, 5), R(0, 3), 0, R(-0.1, 0.1));
  const anc = cMat('rust', '#6a4030'); k.rod(anc, V(-2.6, 0.05, -3.4), V(-2.2, 0.15, -2.0), 0.06); k.put(anc, new THREE.TorusGeometry(0.45, 0.06, 4, 10, Math.PI).rotateX(Math.PI / 2), -2.65, 0.07, -3.55, 0, 0.4, 0);
  for (const [x, z, a] of [[2.4, 2.2, 1.3], [2.9, 1.5, 0.2]]) k.put(cMat('barrel', '#7a5434'), new THREE.CylinderGeometry(0.3, 0.3, 0.75, 10), x, 0.3, z, 0, a, a > 1 ? Math.PI / 2 : 0);
  k.put(M.rope, new THREE.TorusGeometry(0.35, 0.05, 4, 12).rotateX(Math.PI / 2), 1.8, 0.05, -2.6);
  k.build(g);
  g.userData.cols = [[0, -2.2, 1.2], [0, 0, 1.3], [0, 2.2, 1.2]];
  return g;
}

function yurtBandTex(vi) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 16; const x = c.getContext('2d');
  x.fillStyle = vi % 2 ? '#3f6f9e' : '#b3423a'; x.fillRect(0, 0, 128, 16); x.strokeStyle = '#e8c86a'; x.lineWidth = 2;
  for (let i = 0; i < 128; i += 16) { x.beginPath(); x.moveTo(i, 13); x.lineTo(i, 4); x.lineTo(i + 8, 4); x.lineTo(i + 8, 10); x.lineTo(i + 4, 10); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.set(6, 1); return t;
}
// ════════════════════════════════════════════════════════════════════
//  Constructions habitables (2e série) : refuge, ferme, cabane de pêcheur, maison en pisé, pagode, yourte.
//  Chacune : murs creux par pan (vue en coupe), plancher, porte qui s'ouvre, toit à part (masqué dedans),
//  un plan (layout : meubles, lit, lampe) et un intérieur construit par étapes (interior : générateur).
// ════════════════════════════════════════════════════════════════════
function hollowWalls(W, D, B, WH, t, m, dX, DW, DH) {
  const side = { f: Kit(), b: Kit(), l: Kit(), r: Kit() };
  side.b.box(m, W, WH, t, 0, B + WH / 2, D / 2 - t / 2);
  for (const sx of [-1, 1]) side[sx > 0 ? 'r' : 'l'].box(m, t, WH, D - 2 * t, sx * (W / 2 - t / 2), B + WH / 2, 0);
  const l0 = -W / 2, l1 = dX - DW / 2, r0 = dX + DW / 2, r1 = W / 2, fz = -D / 2 + t / 2;
  if (l1 - l0 > 0.01) side.f.box(m, l1 - l0, WH, t, (l0 + l1) / 2, B + WH / 2, fz);
  if (r1 - r0 > 0.01) side.f.box(m, r1 - r0, WH, t, (r0 + r1) / 2, B + WH / 2, fz);
  side.f.box(m, DW, WH - DH, t, dX, B + DH + (WH - DH) / 2, fz);
  return side;
}
function buildSides(g, side) { for (const sd in side) { const sg = new THREE.Group(); sg.userData.side = sd; side[sd].build(sg); g.add(sg); } }
function hingedDoor(g, m, dX, B, z, DW, DH, right = false, knobM = null) {   // gonds à gauche (s'ouvre de −1,45) ou à droite (+1,45)
  const door = new THREE.Group(), w = DW - 0.05; door.position.set(dX + (right ? 1 : -1) * (DW / 2 - 0.02), B, z); door.userData.side = 'f'; g.add(door);
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(w, DH - 0.04, 0.06), m); leaf.position.set((right ? -1 : 1) * w / 2, (DH - 0.04) / 2, 0); leaf.castShadow = leaf.receiveShadow = true; door.add(leaf);
  if (knobM) { const kn = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), knobM); kn.position.set((right ? -1 : 1) * (w - 0.12), DH * 0.52, -0.05); door.add(kn); }
  return door;
}
const IM = () => ({ wood: cMat('furn', '#9a6a40'), woodD: cMat('furnD', '#6a4528'), woodL: cMat('furnL', '#c79a68'), linen: cMat('linen', '#f1e9d8'), iron: cMat('iron', '#2e2c2a'),
  cer: cMat('ceramic', '#e9e3d6'), copper: cMat('copper', '#c0703e'), red: cMat('quiltR', '#b3423a'), mus: cMat('quiltY', '#dcae4c'), blue: cMat('blueF', '#4f6f92'),
  green: cMat('greenF', '#5d8a4c'), terra: cMat('terra', '#b8643a'), straw: cMat('straw', '#d4b25e', {}, { flatShading: true }), wool: cMat('wool', '#8a8478') });
const quiltBox = (ig, x, y, z, w, d, map = quiltTex()) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, d), new THREE.MeshLambertMaterial({ map })); q.position.set(x, y, z); q.castShadow = q.receiveShadow = true; ig.add(q); return q; };
const lampAt = (k, I, x, y, z) => { k.cyl(I.copper, 0.06, 0.07, 0.02, x, y + 0.01, z, 10); k.cyl(I.copper, 0.04, 0.03, 0.08, x, y + 0.06, z, 8); k.put(lampMat, new THREE.SphereGeometry(0.05, 10, 8), x, y + 0.15, z, 0, 0, 0, 1, 1.3, 1); };
const bedLayout = (bed, side = -1) => ({ x: bed.x + side * (bed.w / 2 + 0.36), z: bed.z - 0.1 });   // où se tenir pour se coucher

// ── Refuge de montagne
function makeRefuge(vi = 0) {
  const g = new THREE.Group(), k = Kit(), kr = Kit(), M = CM();
  const W = 4.8, D = 4.0, WH = 2.3, B = 0.25, T = B + WH, RISE = 1.0, t = 0.3, dX = -0.9, DW = 0.95, DH = 1.8;
  const lauze = cMat('lauze', '#6e6c68', { proc: 'shingles' }), shut = cMat('plank', ['#b3423a', '#3f6a4a'][vi % 2], { proc: 'plank' }), white = cMat('white', '#efe8da');
  k.box(M.stone, W + 0.3, 1.2, D + 0.3, 0, B - 0.6, 0); k.box(cMat('plank', '#8a6240', { proc: 'plank' }), W - 0.05, 0.04, D - 0.05, 0, B, 0);
  const side = hollowWalls(W, D, B, WH, t, M.stone, dX, DW, DH);
  side.f.box(white, DW + 0.15, 0.1, 0.12, dX, B + DH + 0.04, -D / 2 - 0.03);
  gableWall(kr, M.stone, W, D, T, RISE); gableRoof(kr, lauze, M.stone, W, D, T, RISE, 0.45, 0.2);
  for (let i = 0; i < 10; i++) stoneAt(kr, 'round', false, R(-1.8, 1.8), T + 0.5, R(-1.6, 1.6), R(0.15, 0.25), 0.1, R(0.15, 0.25));
  const ch = T + RISE + 0.9; k.box(M.stone, 0.8, T, 0.7, 0, T / 2, D / 2 - 0.2); kr.box(M.stone, 0.8, ch - T, 0.7, 0, T + (ch - T) / 2, D / 2 - 0.2); kr.box(lauze, 0.95, 0.08, 0.85, 0, ch + 0.06, D / 2 - 0.2);
  const win = (kk, x, z, ry) => { const sn = Math.sin(ry), c = Math.cos(ry); kk.box(winMat, 0.55, 0.6, 0.06, x, B + 1.3, z, ry); for (const sg of [-1, 1]) kk.box(shut, 0.3, 0.66, 0.05, x + c * sg * 0.45 - sn * 0.03, B + 1.3, z - sn * sg * 0.45 - c * 0.03, ry); };
  win(side.f, 0.9, -D / 2 - 0.03, 0); win(side.r, W / 2 + 0.03, 0.4, -Math.PI / 2); win(side.l, -W / 2 - 0.03, 0.4, Math.PI / 2);
  side.f.box(M.plank, 1.0, 0.3, 0.05, 0.9, B + 2.05, -D / 2 - 0.05); side.f.box(white, 0.8, 0.06, 0.06, 0.9, B + 2.05, -D / 2 - 0.08);
  k.box(M.dark, 1.3, 0.08, 0.35, 0.9, B + 0.42, -D / 2 - 0.45); for (const x of [0.4, 1.4]) k.box(M.dark, 0.08, 0.42, 0.3, x, B + 0.2, -D / 2 - 0.45);
  const logG = new THREE.CylinderGeometry(0.1, 0.1, 0.9, 7).rotateX(Math.PI / 2), wp = cMat('woodpile', '#8a6240');
  for (let r = 0; r < 4; r++) for (let q = 0; q < 6 - r; q++) k.put(wp, logG, W / 2 + 0.28, 0.12 + r * 0.19, -1.2 + (q - (5 - r) / 2) * 0.21);
  k.box(M.dark, 1.4, 0.4, 0.5, -W / 2 - 0.8, 0.2, -0.9); k.box(cMat('waterB', '#5a8aa0'), 1.25, 0.02, 0.36, -W / 2 - 0.8, 0.39, -0.9);
  k.rod(M.dark, V(-W / 2 - 0.8, 0.4, -1.1), V(-W / 2 - 0.8, 1.2, -1.1), 0.03); k.rod(M.iron, V(-W / 2 - 0.8, 1.2, -1.1), V(-W / 2 - 0.8, 1.15, -0.85), 0.02);
  for (const [x, a] of [[-1.7, 0.25], [-1.5, 0.35]]) { k.rod(M.dark, V(x, 0.02, -D / 2 - 0.25), V(x - 0.1, 1.0, -D / 2 - 0.04), 0.022); k.box(M.iron, 0.04, 0.05, 0.3, x - 0.1, 1.02, -D / 2 - 0.08, 0, 0, a); }
  k.build(g); buildSides(g, side);
  const roof = new THREE.Group(); kr.build(roof); g.add(roof);
  const door = hingedDoor(g, M.dark, dX, B, -D / 2 + 0.06, DW, DH, false, M.iron);
  g.userData.chimney = new THREE.Vector3(0, ch + 0.2, D / 2 - 0.2);
  g.userData.cols = [[-W / 2 - 0.8, -0.9, 0.6]];
  Object.assign(g.userData, { W, D, B, T, WH, t, dX, DW, door, roof, vi, home: true, label: 'le refuge', layout: refugeLayout, interior: refugeInterior });
  return g;
}
function refugeLayout(u) {
  const ix = u.W / 2 - u.t, iz = u.D / 2 - u.t, bed = { x: ix - 0.47, z: iz - 1.0, w: 0.9, d: 2.0, top: 0.55 };
  return { ix, iz, F: u.B, bed, table: { x: -1.2, z: 0.3 }, stove: { x: 0, z: iz - 0.55 }, sleepAt: bedLayout(bed),
    furn: [[ix - 0.95, iz - 2.05, ix, iz], [-0.4, iz - 0.85, 0.4, iz], [-1.55, -0.45, -0.85, 1.05], [-1.95, -0.45, -1.65, 1.05], [-0.75, -0.45, -0.45, 1.05], [-ix, -1.45, -ix + 0.35, -0.55]] };
}
function* refugeInterior(h, R0, ig) {
  const u = h.u, L = h.L, F = L.F, ix = L.ix, iz = L.iz, I = IM();
  addPane(h, 0.9, F + 1.3, -iz - 0.01, 0, 'f', 1, 0.45, 0.5); addPane(h, ix + 0.01, F + 1.3, 0.4, Math.PI / 2, 'r', -1, 0.45, 0.5); addPane(h, -ix - 0.01, F + 1.3, 0.4, Math.PI / 2, 'l', 1, 0.45, 0.5);
  // lits superposés : montants, deux couchettes, échelle
  const b = L.bed, k = () => R0.k;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k().box(I.woodD, 0.08, 1.9, 0.08, b.x + sx * (b.w / 2 - 0.04), F + 0.95, b.z + sz * (b.d / 2 - 0.04));
  for (const y of [0.3, 1.38]) { k().box(I.wood, b.w, 0.1, b.d, b.x, F + y, b.z); k().box(I.linen, b.w - 0.08, 0.13, b.d - 0.1, b.x, F + y + 0.11, b.z); k().put(I.linen, new THREE.CapsuleGeometry(0.09, 0.4, 3, 8).rotateZ(Math.PI / 2), b.x, F + y + 0.24, iz - 0.25); }
  quiltBox(ig, b.x, F + 0.5, b.z - 0.3, b.w + 0.02, b.d * 0.65); if (!homeTex.wool) homeTex.wool = stripeTex(['#7a2e2a', '#c8bca8', '#7a2e2a', '#3a3a40'], 10, true);
  quiltBox(ig, b.x, F + 1.58, b.z - 0.3, b.w + 0.02, b.d * 0.65, homeTex.wool);
  for (let i = 0; i < 4; i++) k().box(I.woodL, 0.04, 0.04, 0.4, b.x - b.w / 2 - 0.02, F + 0.5 + i * 0.3, b.z - b.d / 2 + 0.3);
  R0.flush(); yield;
  // poêle en fonte devant la cheminée, bouilloire, bois
  const st = L.stove; k().box(I.iron, 0.6, 0.62, 0.48, st.x, F + 0.36, st.z); k().box(cMat('ironTop', '#45423e'), 0.64, 0.04, 0.52, st.x, F + 0.68, st.z);
  k().box(fireMat, 0.3, 0.14, 0.02, st.x, F + 0.32, st.z - 0.25); k().cyl(I.iron, 0.07, 0.07, u.WH - 0.75, st.x, F + 0.7 + (u.WH - 0.75) / 2, st.z + 0.12, 8);
  k().cyl(I.copper, 0.1, 0.12, 0.16, st.x - 0.12, F + 0.78, st.z, 12); k().rod(I.iron, V(st.x - 0.24, F + 0.84, st.z), V(st.x - 0.34, F + 0.9, st.z), 0.012);
  for (let i = 0; i < 5; i++) k().put(cMat('woodpile', '#8a6240'), new THREE.CylinderGeometry(0.06, 0.06, 0.4, 6).rotateX(Math.PI / 2), st.x + 0.55 + (i % 2) * 0.13, F + 0.07 + (i >> 1) * 0.11, st.z);
  // table de bois brut, deux bancs, lanterne, tasses, carte
  const tb = L.table; k().box(I.woodL, 0.7, 0.06, 1.4, tb.x, F + 0.75, tb.z); for (const sz of [-0.6, 0.6]) k().box(I.wood, 0.08, 0.72, 0.5, tb.x, F + 0.38, tb.z + sz);
  for (const sx of [-0.6, 0.6]) { k().box(I.wood, 0.28, 0.05, 1.4, tb.x + sx, F + 0.45, tb.z); for (const sz of [-0.55, 0.55]) k().box(I.woodD, 0.06, 0.43, 0.2, tb.x + sx, F + 0.22, tb.z + sz); }
  lampAt(R0.k, I, tb.x, F + 0.78, tb.z - 0.2); for (const z of [0.15, 0.45]) k().cyl(I.blue, 0.04, 0.035, 0.08, tb.x + 0.15 * (z > 0.3 ? 1 : -1), F + 0.82, tb.z + z, 10);
  k().box(cMat('mapP', '#e8dcb8'), 0.3, 0.01, 0.22, tb.x, F + 0.785, tb.z + 0.15, 0.3);
  R0.flush(); yield;
  // étagère de provisions, trousse de secours, corde ; skis et carte au mur
  const shz = -1.0; k().box(I.woodD, 0.32, 1.5, 0.9, -ix + 0.16, F + 0.75, shz);
  for (let r = 0; r < 3; r++) { k().box(I.wood, 0.32, 0.03, 0.88, -ix + 0.17, F + 0.35 + r * 0.42, shz); for (let i = 0; i < 4; i++) k().cyl([I.terra, I.cer, I.mus, I.blue][(i + r) % 4], 0.06, 0.06, 0.16, -ix + 0.18, F + 0.45 + r * 0.42, shz - 0.3 + i * 0.2, 8); }
  k().box(cMat('aidR', '#c83a32'), 0.2, 0.16, 0.24, -ix + 0.18, F + 1.6, shz - 0.2); k().box(I.linen, 0.21, 0.04, 0.12, -ix + 0.18, F + 1.6, shz - 0.2); k().box(I.linen, 0.21, 0.12, 0.04, -ix + 0.18, F + 1.6, shz - 0.2);
  k().put(cMat('rope', '#d8cfb4'), new THREE.TorusGeometry(0.15, 0.04, 5, 12).rotateY(Math.PI / 2), -ix + 0.05, F + 1.75, shz + 0.25);
  for (const [x, c] of [[-1.5, '#c83a32'], [-1.35, '#3f6f9e']]) k().box(cMat('ski', c), 0.07, 1.6, 0.03, x, F + 0.8, iz - 0.04, 0, 0, 0.06);
  k().box(cMat('mapP', '#e8dcb8'), 0.7, 0.5, 0.02, 1.0, F + 1.55, iz - 0.02);
}

// ── Ferme : grange rouge habitée (stalles, fenil, lit de paille, établi) ; grande porte coulissante
function makeFarm(vi = 0) {
  const g = new THREE.Group(), k = Kit(), kr = Kit(), M = CM();
  const red = cMat('plank', ['#9e3b2e', '#8a5a3a'][vi % 2], { proc: 'plank' }), white = cMat('white', '#efe8da'), roofM = cMat('shingles', '#5a5450', { proc: 'shingles' });
  const W = 5.2, D = 7.0, WH = 3.0, B = 0.2, T = B + WH, t = 0.15, dX = 0, DW = 2.4, DH = 2.5;
  k.box(M.stone, W + 0.2, 0.6, D + 0.2, 0, B - 0.3, 0); k.box(cMat('plank', '#8a6a48', { proc: 'plank' }), W - 0.05, 0.04, D - 0.05, 0, B, 0);
  const side = hollowWalls(W, D, B, WH, t, red, dX, DW, DH);
  const bx = W / 2, by = 1.5, tx = 1.1, ty = 1.0;
  const sh = new THREE.Shape(); sh.moveTo(-bx, 0); sh.lineTo(bx, 0); sh.lineTo(tx, by); sh.lineTo(0, by + ty); sh.lineTo(-tx, by); sh.closePath();
  kr.put(red, new THREE.ExtrudeGeometry(sh, { depth: D, bevelEnabled: false }), 0, T, -D / 2);
  for (const sx of [-1, 1]) {
    const a1 = Math.atan2(by, bx - tx), L1 = Math.hypot(by, bx - tx) + 0.35, a2 = Math.atan2(ty, tx), L2 = Math.hypot(ty, tx) + 0.15;
    kr.box(roofM, L1, 0.14, D + 0.7, sx * (bx + tx) / 2 + sx * 0.08, T + by / 2, 0, 0, 0, -sx * a1);
    kr.box(roofM, L2, 0.14, D + 0.7, sx * tx / 2, T + by + ty / 2 + 0.05, 0, 0, 0, -sx * a2);
  }
  kr.box(M.dark, 0.18, 0.16, D + 0.75, 0, T + by + ty + 0.08, 0);
  const dz = -D / 2 - 0.03;
  kr.box(M.dark, 1.0, 1.0, 0.08, 0, T + 0.9, dz - 0.06); kr.box(white, 1.15, 0.1, 0.12, 0, T + 1.45, dz - 0.07); kr.box(M.beam, 0.12, 0.12, 0.8, 0, T + 1.55, dz - 0.4);
  kr.rod(M.iron, V(0, T + by + ty + 0.1, 0), V(0, T + by + ty + 0.9, 0), 0.02); kr.box(M.iron, 0.5, 0.15, 0.02, 0.12, T + by + ty + 0.85, 0);
  side.f.box(M.iron, DW * 2 + 0.4, 0.08, 0.08, DW / 2, B + DH + 0.12, dz - 0.12);   // rail de la porte coulissante
  for (const x of [-1.9, 1.9]) side.f.box(white, 0.5, 0.5, 0.06, x, B + 2.0, dz - 0.01);   // petites fenêtres blanches
  for (const sx of [-1, 1]) for (const z of [-1.5, 1.5]) side[sx > 0 ? 'r' : 'l'].box(winMat, 0.06, 0.5, 0.6, sx * (W / 2 + 0.02), B + 2.0, z);
  // meule de foin, balles rondes, enclos, abreuvoir, charrette
  k.put(M.straw, new THREE.SphereGeometry(1.4, 10, 7, 0, 6.283, 0, Math.PI / 2), 4.4, 0, 1.5, 0, 0, 0, 1, 1.6, 1); k.cyl(M.beam, 0.05, 0.05, 2.8, 4.4, 2.0, 1.5, 5);
  for (const [x, z, a] of [[3.6, -2.6, 0.3], [4.8, -2.0, 1.2], [4.1, -1.2, 2.0]]) k.put(M.straw, new THREE.CylinderGeometry(0.55, 0.55, 1.0, 12).rotateZ(Math.PI / 2), x, 0.55, z, 0, a, 0);
  const fx0 = -W / 2 - 0.6, fx1 = -W / 2 - 6.0, fz0 = -3.0, fz1 = 3.0, post = (x, z) => k.box(M.beam, 0.12, 1.1, 0.12, x, 0.55, z), rail = (a, b) => { for (const y of [0.45, 0.9]) k.rod(M.beam, V(a[0], y, a[1]), V(b[0], y, b[1]), 0.04, 5); };
  const corners = [[fx0, fz0], [fx1, fz0], [fx1, fz1], [fx0, fz1]];
  for (let i = 0; i < 3; i++) { const a = corners[i], b = corners[i + 1], n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.8); for (let j = 0; j < n; j++) { const p = [lerp(a[0], b[0], j / n), lerp(a[1], b[1], j / n)], q = [lerp(a[0], b[0], (j + 1) / n), lerp(a[1], b[1], (j + 1) / n)]; post(...p); if (!(i === 1 && j === Math.floor(n / 2))) rail(p, q); } }
  post(fx0, fz1);
  k.box(M.dark, 1.3, 0.4, 0.5, fx1 + 1.2, 0.2, 1.8); k.box(cMat('waterB', '#5a8aa0'), 1.15, 0.02, 0.36, fx1 + 1.2, 0.39, 1.8);
  { const cx = 2.6, cz = -D / 2 - 2.6; k.box(M.plank, 1.2, 0.08, 2.0, cx, 0.75, cz); for (const sx of [-1, 1]) { k.box(M.plank, 0.06, 0.35, 2.0, cx + sx * 0.6, 0.95, cz); k.put(M.beam, new THREE.TorusGeometry(0.42, 0.05, 5, 14).rotateY(Math.PI / 2), cx + sx * 0.68, 0.45, cz + 0.2); }
    k.rod(M.beam, V(cx - 0.3, 0.7, cz - 1.0), V(cx - 0.3, 0.15, cz - 2.2), 0.04); k.rod(M.beam, V(cx + 0.3, 0.7, cz - 1.0), V(cx + 0.3, 0.15, cz - 2.2), 0.04); k.put(M.straw, new THREE.BoxGeometry(1.0, 0.35, 1.6), cx, 1.0, cz); }
  k.build(g); buildSides(g, side);
  const roof = new THREE.Group(); kr.build(roof); g.add(roof);
  // porte coulissante : glisse le long du rail, devant la façade
  const door = new THREE.Group(); door.position.set(0, B, dz - 0.06); door.userData.side = 'f'; door.userData.x0 = 0; g.add(door);
  { const kd = Kit(); kd.box(red, DW + 0.1, DH, 0.08, 0, DH / 2, 0); for (const y of [0.08, DH - 0.08]) kd.box(white, DW + 0.1, 0.12, 0.1, 0, y, -0.02); for (const ex of [-DW / 2, 0, DW / 2]) kd.box(white, 0.12, DH, 0.1, ex, DH / 2, -0.02);
    for (const sx of [-1, 1]) { kd.rod(white, V(sx * 0.05, 0.1, -0.06), V(sx * (DW / 2 - 0.05), DH - 0.1, -0.06), 0.045); kd.rod(white, V(sx * (DW / 2 - 0.05), 0.1, -0.06), V(sx * 0.05, DH - 0.1, -0.06), 0.045); }
    kd.cyl(M.iron, 0.06, 0.06, 0.06, -DW / 2 + 0.2, DH + 0.1, 0, 8, Math.PI / 2); kd.cyl(M.iron, 0.06, 0.06, 0.06, DW / 2 - 0.2, DH + 0.1, 0, 8, Math.PI / 2); kd.build(door); }
  g.userData.cols = [[4.4, 1.5, 1.4], [4.1, -1.9, 1.0], [2.6, -D / 2 - 2.6, 0.9]];
  Object.assign(g.userData, { W, D, B, T, WH, t, dX, DW, door, roof, vi, home: true, label: 'la ferme', doorSlide: DW + 0.1, layout: farmLayout, interior: farmInterior });
  return g;
}
function farmLayout(u) {
  const ix = u.W / 2 - u.t, iz = u.D / 2 - u.t, bed = { x: ix - 0.55, z: iz - 1.05, w: 1.0, d: 1.9, top: 0.45 };
  return { ix, iz, F: u.B, bed, table: { x: ix - 0.3, z: -0.9 }, sleepAt: bedLayout(bed),
    furn: [[ix - 1.05, iz - 2.0, ix, iz], [-ix, -0.9, -ix + 1.6, iz], [ix - 0.6, -1.6, ix, -0.2], [-ix, -iz, -ix + 1.1, -iz + 1.3], [-0.95, iz - 2.15, -0.75, iz - 1.95], [0.75, iz - 2.15, 0.95, iz - 1.95], [-0.3, iz - 2.4, 0.3, iz - 2.0]] };
}
function* farmInterior(h, R0, ig) {
  const u = h.u, L = h.L, F = L.F, ix = L.ix, iz = L.iz, I = IM(), k = () => R0.k;
  // stalles le long du mur gauche : cloisons, mangeoires, râteliers de foin
  for (const z of [-0.9, 0.55, 2.0]) k().box(I.wood, 1.6, 1.2, 0.08, -ix + 0.8, F + 0.6, z);
  for (const z of [-0.18, 1.28, 2.68]) { k().box(I.woodD, 0.4, 0.4, 1.1, -ix + 0.25, F + 0.5, z); k().put(I.straw, new THREE.BoxGeometry(0.34, 0.14, 1.0), -ix + 0.25, F + 0.72, z); k().box(I.woodD, 0.05, 0.6, 1.1, -ix + 0.1, F + 1.4, z); }
  k().put(I.straw, new THREE.BoxGeometry(1.5, 0.06, iz + 0.85), -ix + 0.85, F + 0.05, (iz - 0.9) / 2);   // paille au sol des stalles
  R0.flush(); yield;
  // fenil au fond : plancher sur poutres, balles de foin, échelle
  const lz0 = iz - 2.0, LY = 2.05;
  k().box(I.wood, ix * 2, 0.1, 2.0, 0, F + LY, lz0 + 1.0); for (const x of [-0.85, 0.85]) k().box(I.woodD, 0.14, LY, 0.14, x, F + LY / 2, lz0 - 0.05);
  k().box(I.woodD, ix * 2, 0.14, 0.14, 0, F + LY - 0.12, lz0 - 0.05);
  for (let i = 0; i < 6; i++) k().put(I.straw, new THREE.BoxGeometry(0.9, 0.45, 0.5), -1.8 + i * 0.72, F + LY + 0.28 + (i % 2) * 0.05, lz0 + 1.0 + ((i * 7) % 3 - 1) * 0.35, 0, R(-0.2, 0.2), 0);
  for (const sx of [-0.22, 0.22]) k().rod(I.woodD, V(sx, F, lz0 - 0.35), V(sx, F + LY + 0.6, lz0 - 0.02), 0.03);
  for (let i = 1; i < 8; i++) { const tt = i / 8; k().box(I.woodL, 0.46, 0.04, 0.05, 0, F + (LY + 0.6) * tt, lerp(lz0 - 0.35, lz0 - 0.02, tt)); }
  R0.flush(); yield;
  // lit de paille sous le fenil, couverture, malle ; établi, outils, bidons, lanterne
  const b = L.bed; k().put(I.straw, new THREE.BoxGeometry(b.w, 0.4, b.d), b.x, F + 0.2, b.z); k().put(I.linen, new THREE.CapsuleGeometry(0.09, 0.4, 3, 8).rotateZ(Math.PI / 2), b.x, F + 0.47, iz - 0.25);
  quiltBox(ig, b.x, F + 0.43, b.z - 0.25, b.w - 0.05, b.d * 0.65);
  const wb = { x: ix - 0.3, z: -0.9 }; k().box(I.woodL, 0.6, 0.07, 1.4, wb.x, F + 0.85, wb.z); for (const sz of [-0.6, 0.6]) for (const sx of [-0.22, 0.22]) k().box(I.woodD, 0.07, 0.82, 0.07, wb.x + sx, F + 0.42, wb.z + sz);
  k().box(I.woodD, 0.05, 0.6, 1.3, ix - 0.03, F + 1.4, wb.z); for (let i = 0; i < 5; i++) k().rod(I.iron, V(ix - 0.06, F + 1.55, wb.z - 0.5 + i * 0.25), V(ix - 0.08, F + 1.15, wb.z - 0.5 + i * 0.25), 0.015);
  lampAt(R0.k, I, wb.x, F + 0.88, wb.z + 0.4); k().box(I.iron, 0.25, 0.08, 0.1, wb.x, F + 0.93, wb.z - 0.3);
  for (const [x, z] of [[ix - 0.25, 0.1], [ix - 0.55, 0.15]]) { k().cyl(cMat('tin', '#a8acb0'), 0.15, 0.17, 0.5, x, F + 0.25, z, 10); k().cyl(cMat('tin', '#a8acb0'), 0.08, 0.12, 0.1, x, F + 0.55, z, 10); }
  k().rod(I.woodL, V(0.6, F, -iz + 0.15), V(0.75, F + 1.6, -iz + 0.05), 0.02); for (let i = -1; i <= 1; i++) k().rod(I.iron, V(0.75 + i * 0.05, F + 1.6, -iz + 0.05), V(0.78 + i * 0.07, F + 1.95, -iz + 0.03), 0.01);   // fourche
  // balles de foin rectangulaires près de l'entrée
  for (let i = 0; i < 5; i++) k().put(I.straw, new THREE.BoxGeometry(0.95, 0.42, 0.55), -ix + 0.55, F + 0.21 + (i > 2 ? 0.42 : 0), -iz + 0.32 + (i % 3) * 0.42 * (i > 2 ? 0 : 1) + (i > 2 ? 0.25 + (i - 3) * 0.5 : 0));
  k().put(I.woodD, new THREE.TorusGeometry(0.4, 0.04, 5, 14).rotateY(Math.PI / 2), -ix + 0.03, F + 1.6, -0.2 + 0.0);   // roue de charrette au mur
}

// ── Cabane de pêcheur sur pilotis : la passerelle et la plate-forme sont praticables, on entre dans la cabane
function makeStiltHut(vi = 0, bed = () => -1.6) {
  const g = new THREE.Group(), k = Kit(), M = CM();
  const reed = cMat('reedW', '#b49a62', { proc: 'plank' }), thatch = cMat('thatch', '#c8a860', { proc: 'shingles' }), net = netMat();
  const DY = 0.55;   // plancher au-dessus de l'eau (y = 0 : niveau de l'eau) : on y monte de plain-pied depuis la rive
  for (let z = -0.6; z < 4.45; z += 0.3) k.box(M.plank, 1.0, 0.06, 0.26, 0, DY, z);
  for (const z of [0.6, 2.2, 3.6]) for (const sx of [-0.45, 0.45]) { const b = bed(z); k.box(M.beam, 0.1, DY - b + 0.1, 0.1, sx, (DY + b) / 2, z); }
  const HZ = 6.0, PW = 3.4, PD = 3.2;
  k.box(M.plank, PW, 0.1, PD, 0, DY, HZ);
  for (const [x, z] of [[-1.55, HZ - 1.45], [1.55, HZ - 1.45], [-1.55, HZ + 1.45], [1.55, HZ + 1.45], [0, HZ + 1.45], [0, HZ - 1.45]]) { const b = bed(z); k.cyl(M.beam, 0.09, 0.11, DY - b + 0.2, x, (DY + b) / 2, z, 6); }
  // séchoir à filet : sur pilotis dans l'eau, à gauche de la passerelle (l'entrée reste dégagée)
  const RX = -1.05, RZ = 2.4;
  for (const dz of [-1.2, 1.2]) { const bz = bed(RZ + dz), top = DY + 2.2; k.cyl(M.beam, 0.04, 0.05, top - bz, RX, (top + bz) / 2, RZ + dz, 5); }
  const nt = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.5, 6, 3), net); nt.rotation.order = 'YXZ'; nt.rotation.y = Math.PI / 2; nt.position.set(RX, DY + 1.45, RZ); g.add(nt);
  for (let i = 0; i < 5; i++) k.put(cMat('fishDry', '#b8b0a0'), new THREE.ConeGeometry(0.06, 0.28, 5).rotateX(Math.PI), RX, DY + 1.95, RZ - 0.8 + i * 0.4);
  k.rod(M.beam, V(RX, DY + 2.1, RZ - 1.2), V(RX, DY + 2.1, RZ + 1.2), 0.025);
  k.build(g);
  // la cabane : un sous-groupe (sa propre maison), porte vers la passerelle
  const CW = 2.4, CD = 2.2, CH = 1.7, B = DY + 0.05, t = 0.1, dX = -0.5, DW = 0.78, DH = 1.32;
  const hut = new THREE.Group(); hut.position.z = HZ + 0.15; g.add(hut);
  const side = hollowWalls(CW, CD, B, CH - 0.05, t, reed, dX, DW, DH);
  side.f.box(winMat, 0.45, 0.4, 0.06, 0.6, DY + 1.1, -CD / 2 - 0.02); side.r.box(winMat, 0.06, 0.4, 0.45, CW / 2 + 0.02, DY + 1.1, 0.2);
  buildSides(hut, side);
  const kr = Kit(); gableWall(kr, reed, CW, CD, DY + CH, 0.9); gableRoof(kr, thatch, M.beam, CW, CD, DY + CH, 0.9, 0.45, 0.22);
  const roof = new THREE.Group(); kr.build(roof); hut.add(roof);
  const door = hingedDoor(hut, M.dark, dX, B, -CD / 2 + 0.04, DW, DH, false);
  // une barque ou un petit voilier est amarré le long de la plate-forme (placé avec l'élément, voir placeMarks)
  { const kb = Kit(); for (const dz of [-0.6, 0.9]) kb.cyl(M.beam, 0.07, 0.08, 0.5, PW / 2 - 0.12, DY + 0.25, HZ + dz, 6); kb.build(g); }   // bittes d'amarrage
  g.userData.anim = (t) => { nt.rotation.x = Math.sin(t * 1.3) * 0.08 * U.uWind.value; };
  g.userData.cols = [];
  Object.assign(hut.userData, { W: CW, D: CD, B, T: DY + CH, WH: CH - 0.05, t, dX, DW, door, roof, vi, home: true, label: 'la cabane de pêcheur', layout: stiltLayout, interior: stiltInterior });
  Object.assign(g.userData, { home: true, homeG: hut, deck: [[-0.7, HZ - 1.55, 0.55], [HZ - 1.6, HZ + 1.6, 1.7]], deckY: DY + 0.05 });
  return g;
}
function stiltLayout(u) {
  const ix = u.W / 2 - u.t, iz = u.D / 2 - u.t, bed = { x: 0.55, z: 0.05, w: 0.55, d: 1.7, top: 0.62, hammock: true };
  return { ix, iz, F: u.B, bed, table: { x: -0.75, z: 0.6 }, sleepAt: { x: -0.05, z: 0.0 },
    furn: [[0.28, -0.8, 0.83, 0.9], [-1.05, 0.3, -0.45, 0.9], [-1.05, -0.4, -0.55, 0.1]] };
}
function* stiltInterior(h, R0, ig) {
  const L = h.L, F = L.F, ix = L.ix, iz = L.iz, I = IM(), k = () => R0.k, rope = cMat('rope', '#d8cfb4');
  addPane(h, 0.6, F + 0.55, -iz - 0.01, 0, 'f', 1, 0.36, 0.32); addPane(h, ix + 0.01, F + 0.55, 0.2, Math.PI / 2, 'r', -1, 0.36, 0.32);
  // hamac : toile en chaînette entre deux poteaux, cordes
  const b = L.bed;
  for (const sz of [-1, 1]) k().box(I.woodD, 0.08, 1.4, 0.08, b.x, F + 0.7, b.z + sz * 0.9);
  for (let i = 0; i < 9; i++) { const tt = i / 8, z = b.z - 0.65 + tt * 1.3, y = F + 0.95 - Math.sin(Math.PI * tt) * 0.35; k().box(cMat('hamac', ['#c8603a', '#e8c86a', '#4f8a9a'][i % 3]), 0.5, 0.03, 0.17, b.x, y, z, 0, -Math.cos(Math.PI * tt) * 0.5, 0); }
  for (const sz of [-1, 1]) k().rod(rope, V(b.x, F + 1.2, b.z + sz * 0.88), V(b.x, F + 0.95, b.z + sz * 0.65), 0.012);
  R0.flush(); yield;
  // brasero et marmite, caisse avec lampe, cannes, nasses, poissons pendus, filet au mur
  const br = L.table; k().cyl(I.iron, 0.25, 0.16, 0.18, br.x, F + 0.3, br.z, 10); for (let i = 0; i < 3; i++) k().rod(I.iron, V(br.x, F + 0.22, br.z), V(br.x + Math.cos(i * 2.1) * 0.25, F, br.z + Math.sin(i * 2.1) * 0.25), 0.015);
  for (let i = 0; i < 5; i++) k().box(fireMat, 0.06, 0.04, 0.06, br.x + Math.cos(i) * 0.1, F + 0.4, br.z + Math.sin(i) * 0.1);
  k().cyl(I.iron, 0.12, 0.13, 0.14, br.x, F + 0.5, br.z, 10);
  const cr = { x: -0.8, z: -0.15 }; k().box(I.wood, 0.45, 0.42, 0.45, cr.x, F + 0.21, cr.z); lampAt(R0.k, I, cr.x, F + 0.42, cr.z);
  for (let i = 0; i < 3; i++) k().rod(I.woodL, V(-ix + 0.08 + i * 0.12, F, iz - 0.1), V(-ix + 0.2 + i * 0.12, F + 1.5, iz - 0.05), 0.012);
  k().put(I.straw, new THREE.CylinderGeometry(0.16, 0.22, 0.45, 8, 1, true).rotateZ(Math.PI / 2), 0.2, F + 0.22, iz - 0.25);
  for (let i = 0; i < 4; i++) k().put(cMat('fishDry', '#b8b0a0'), new THREE.ConeGeometry(0.05, 0.22, 5).rotateX(Math.PI), -0.3 + i * 0.18, F + 1.25, iz - 0.15);
  const nm = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.8), netMat()); nm.position.set(-ix + 0.02, F + 1.0, -0.35); nm.rotation.y = Math.PI / 2; ig.add(nm);
}

// ── Maison en pisé : rez habitable (lit, cheminée kiva, table, niches), étage et terrasse au-dessus
function makeAdobe(vi = 0) {
  const g = new THREE.Group(), k = Kit(), kr = Kit(), M = CM();
  const adobe = cMat('adobe', ['#c9925a', '#d8a878'][vi % 2]), adobeD = cMat('adobeD', '#b07a48'), terra = cMat('terra', '#b8643a'), blueD = cMat('blueDoor', '#3f6f8e');
  const W = 4.4, D = 4.0, H = 2.6, B = 0.18, WH = H - B, t = 0.25, dX = 1.0, DW = 0.9, DH = 1.6;
  k.box(adobeD, W + 0.4, 0.2, D + 0.4, 0, 0.08, 0); k.box(cMat('adobeF', '#c49064'), W - 0.1, 0.02, D - 0.1, 0, B, 0);
  const side = hollowWalls(W, D, B, WH, t, adobe, dX, DW, DH);
  side.f.put(blueD, new THREE.CylinderGeometry(0.45, 0.45, 0.08, 12, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), dX, B + DH, -D / 2 - 0.02);
  for (const [kk, x, y, z, ry] of [[side.f, -1.0, 1.5, -D / 2 - 0.02, 0], [side.r, W / 2 + 0.02, 1.5, 0.5, -Math.PI / 2]]) { kk.box(winMat, 0.5, 0.55, 0.06, x, y, z, ry); kk.box(M.beam, 0.6, 0.06, 0.12, x, y - 0.32, z, ry); }
  // toit-terrasse, acrotère, étage, vigas : masqués quand on est dedans
  const rbox = (w, h, d, x, y, z) => { kr.box(adobe, w, h, d, x, y, z); kr.box(adobe, w + 0.12, 0.25, d + 0.12, x, y + h / 2 - 0.05, z); };
  kr.box(adobe, W, 0.16, D, 0, H - 0.08, 0); for (const [w, d, x, z] of [[W + 0.12, 0.14, 0, -D / 2], [W + 0.12, 0.14, 0, D / 2], [0.14, D, -W / 2, 0], [0.14, D, W / 2, 0]]) kr.box(adobe, w, 0.35, d, x, H + 0.12, z);
  rbox(2.4, 2.0, 2.2, -0.8, H + 1.0, 0.6);
  for (let i = 0; i < 6; i++) kr.cyl(M.beam, 0.08, 0.08, 0.6, -W / 2 + 0.4 + i * 0.72, H - 0.35, -D / 2 - 0.15, 6, Math.PI / 2);
  for (let i = 0; i < 3; i++) kr.cyl(M.beam, 0.07, 0.07, 0.5, -1.7 + i * 0.6, H + 1.65, 0.6 - 1.1 - 0.15, 6, Math.PI / 2);
  kr.box(winMat, 0.5, 0.55, 0.06, -0.8, H + 1.2, 0.6 - 1.1 - 0.02); kr.box(M.beam, 0.6, 0.06, 0.12, -0.8, H + 0.88, 0.6 - 1.1 - 0.02);
  for (let i = 0; i < 8; i++) k.box(adobe, 0.8, 0.33 * (i + 1), 0.4, W / 2 + 0.4, 0.165 * (i + 1), 1.4 - i * 0.4);
  for (const [x, z, s] of [[-1.9, -D / 2 - 0.5, 1], [-1.45, -D / 2 - 0.4, 0.75], [2.0, -D / 2 - 0.45, 0.9]]) { const lat = new THREE.LatheGeometry([[0, 0], [0.18, 0.02], [0.28, 0.25], [0.24, 0.5], [0.12, 0.6], [0.13, 0.66], [0, 0.66]].map(([a, b]) => new THREE.Vector2(a * s, b * s)), 12); k.put(terra, lat, x, 0, z); }
  for (const x of [0.45, 1.55]) for (let i = 0; i < 7; i++) k.put(cMat('chili', '#b3261e', {}, { flatShading: true }), new THREE.ConeGeometry(0.045, 0.14, 5).rotateX(Math.PI), x + R(-0.03, 0.03), 1.85 - i * 0.11, -D / 2 - 0.1);
  k.cyl(terra, 0.16, 0.2, 0.3, -0.2, 0.15, -D / 2 - 0.4, 10); k.cyl(cMat('cactusP', '#4f7a44', {}, { flatShading: true }), 0.09, 0.11, 0.5, -0.2, 0.55, -D / 2 - 0.4, 7);
  k.box(adobe, 1.6, 0.4, 0.45, -1.0, 0.2, -D / 2 - 0.3);
  k.build(g); buildSides(g, side);
  const roof = new THREE.Group(); kr.build(roof); g.add(roof);
  if (!homeTex.rug) homeTex.rug = stripeTex(['#8e3a2e', '#d9b56c', '#5d7a8e', '#d9b56c', '#8e3a2e', '#efe6d0'], 12);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.0).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: homeTex.rug })); rug.position.set(1.2, H + 0.01, -0.9); rug.receiveShadow = true; roof.add(rug);
  const door = hingedDoor(g, blueD, dX, B, -D / 2 + 0.06, DW, DH, false, M.iron);
  g.userData.cols = [[W / 2 + 0.4, 0.2, 0.6]];
  Object.assign(g.userData, { W, D, B, T: H, WH, t, dX, DW, door, roof, vi, home: true, label: 'la maison en pisé', layout: adobeLayout, interior: adobeInterior });
  return g;
}
function adobeLayout(u) {
  const ix = u.W / 2 - u.t, iz = u.D / 2 - u.t, bed = { x: ix - 0.47, z: iz - 0.97, w: 0.9, d: 1.9, top: 0.5 };
  return { ix, iz, F: u.B, bed, table: { x: -0.6, z: -0.5 }, sleepAt: bedLayout(bed),
    furn: [[ix - 0.95, iz - 1.95, ix, iz], [-ix, iz - 0.9, -ix + 0.9, iz], [-1.0, -0.85, -0.2, -0.15], [-ix, -0.3, -ix + 0.3, 0.6], [0.0, -iz, 0.45, -iz + 0.5]] };
}
function* adobeInterior(h, R0, ig) {
  const u = h.u, L = h.L, F = L.F, ix = L.ix, iz = L.iz, I = IM(), k = () => R0.k, adobe = cMat('adobe', ['#c9925a', '#d8a878'][u.vi % 2]);
  addPane(h, -1.0, F + 1.32, -iz - 0.01, 0, 'f', 1, 0.4, 0.45); addPane(h, ix + 0.01, F + 1.32, 0.5, Math.PI / 2, 'r', -1, 0.4, 0.45);
  // lit bas, couverture rayée, coussins
  const b = L.bed; if (!homeTex.serape) homeTex.serape = stripeTex(['#b3261e', '#e8c86a', '#2f6a8e', '#efe6d0', '#b3261e', '#3a2a20'], 14, true);
  k().box(adobe, b.w + 0.1, 0.3, b.d + 0.05, b.x, F + 0.15, b.z); k().box(I.linen, b.w - 0.05, 0.14, b.d - 0.08, b.x, F + 0.37, b.z);
  quiltBox(ig, b.x, F + 0.47, b.z - 0.2, b.w, b.d * 0.7, homeTex.serape);
  for (const dx of [-0.2, 0.2]) k().put(I.red, new THREE.CapsuleGeometry(0.08, 0.2, 3, 8).rotateZ(Math.PI / 2), b.x + dx, F + 0.53, iz - 0.22);
  R0.flush(); yield;
  // cheminée kiva dans l'angle : ventre arrondi, foyer, bûches dressées
  const kx = -ix + 0.42, kz = iz - 0.42; k().put(adobe, new THREE.SphereGeometry(0.55, 12, 8, 0, 6.283, 0, Math.PI / 2), kx, F, kz, 0, 0, 0, 1, 1.9, 1); k().cyl(adobe, 0.18, 0.28, 1.2, kx, F + 1.6, kz, 10);
  k().put(cMat('soot', '#1c1a18'), new THREE.CircleGeometry(0.24, 12), kx + 0.32, F + 0.32, kz - 0.32, 0, Math.PI * 0.75 + Math.PI, 0);
  for (let i = 0; i < 3; i++) k().rod(cMat('woodpile', '#8a6240'), V(kx + 0.3 + i * 0.04, F + 0.05, kz - 0.38 + i * 0.05), V(kx + 0.22, F + 0.4, kz - 0.25), 0.03);
  for (let i = 0; i < 4; i++) k().box(fireMat, 0.05, 0.05, 0.05, kx + 0.3 + (i % 2) * 0.06, F + 0.1, kz - 0.3 + (i >> 1) * 0.06);
  // table, bols, tabourets
  const tb = L.table; k().box(I.wood, 0.8, 0.06, 0.7, tb.x, F + 0.7, tb.z); for (const sx of [-0.34, 0.34]) for (const sz of [-0.28, 0.28]) k().box(I.woodD, 0.06, 0.68, 0.06, tb.x + sx, F + 0.35, tb.z + sz);
  for (const [dx, c] of [[-0.2, I.terra], [0.15, I.blue]]) k().cyl(c, 0.1, 0.06, 0.07, tb.x + dx, F + 0.77, tb.z, 12);
  lampAt(R0.k, I, tb.x + 0.05, F + 0.73, tb.z + 0.2);
  for (const sz of [-0.65, 0.65]) k().cyl(I.wood, 0.16, 0.16, 0.42, tb.x, F + 0.21, tb.z + sz, 8);
  R0.flush(); yield;
  // niches dans le mur gauche avec poteries ; jarres d'eau près de la porte ; piments ; tapis
  k().box(adobe, 0.3, 1.5, 0.9, -ix + 0.15, F + 0.75, 0.15); for (const y of [0.45, 1.05]) { k().box(cMat('soot', '#5a3a28'), 0.04, 0.35, 0.7, -ix + 0.31, F + y, 0.15); for (let i = 0; i < 3; i++) k().cyl([I.terra, I.cer, I.blue][(i + (y > 1 ? 1 : 0)) % 3], 0.07, 0.05, 0.18, -ix + 0.24, F + y - 0.08, -0.08 + i * 0.22, 10); }
  for (const [x, z, s] of [[0.15, -iz + 0.25, 1], [0.35, -iz + 0.3, 0.8]]) { const lat = new THREE.LatheGeometry([[0, 0], [0.16, 0.02], [0.24, 0.22], [0.2, 0.45], [0.1, 0.55], [0, 0.55]].map(([a, bb]) => new THREE.Vector2(a * s, bb * s)), 12); R0.k.put(I.terra, lat, x, F, z); }
  for (let i = 0; i < 7; i++) k().put(cMat('chili', '#b3261e', {}, { flatShading: true }), new THREE.ConeGeometry(0.045, 0.14, 5).rotateX(Math.PI), -0.2, F + 2.0 - i * 0.11, iz - 0.05);
  if (!homeTex.rug) homeTex.rug = stripeTex(['#8e3a2e', '#d9b56c', '#5d7a8e', '#d9b56c', '#8e3a2e', '#efe6d0'], 12);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.1).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: homeTex.rug })); rug.position.set(0.2, F + 0.03, 0.4); rug.receiveShadow = true; ig.add(rug);
}

// ── Pagode : salle du rez sur la plate-forme de pierre (futon, table basse, alcôve) ; étages et toits au-dessus
function makePagoda(vi = 0) {
  const g = new THREE.Group(), k = Kit(), kr = Kit(), M = CM();
  const red = cMat('pagRed', ['#a8322a', '#3a3a40'][vi % 2]), wall = cMat('pagWall', '#efe6d2'), roofM = cMat('pagRoof', ['#3f4a44', '#5a3a2a'][vi % 2], { proc: 'shingles' }), gold = cMat('gold', '#d8aa48'), stoneL = cMat('stoneL', '#9a958a', {}, { flatShading: true });
  const B = 0.6, W0 = 3.2, H0 = 1.7, t = 0.12, dX = 0, DW = 1.0, DH = 1.45;
  k.box(M.stone, 5.0, 0.6, 5.0, 0, 0.3, 0); k.box(M.stone, 1.6, 0.3, 1.2, 0, 0.15, -3.0); k.box(cMat('tatamiF', '#c8b888'), W0 - 0.1, 0.02, W0 - 0.1, 0, B + 0.005, 0);
  const side = hollowWalls(W0, W0, B, H0, t, wall, dX, DW, DH);
  for (const [sd, sx, sz] of [['b', 0, 1], ['l', -1, 0], ['r', 1, 0]]) side[sd].box(red, sz ? W0 * 0.4 : 0.06, H0 * 0.75, sz ? 0.06 : W0 * 0.4, sx * (W0 / 2 + 0.03), B + H0 * 0.42, sz * (W0 / 2 + 0.03));   // portes à claire-voie
  side.f.box(red, DW + 0.2, 0.1, 0.08, dX, B + DH + 0.05, -W0 / 2 - 0.03);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(red, 0.1, 0.1, H0, sx * W0 / 2, B + H0 / 2, sz * W0 / 2, 8);
  let y = B, w = W0;
  for (let lv = 0; lv < 3; lv++) {
    const h = lv ? 1.3 : H0;
    if (lv) { kr.box(wall, w, h, w, 0, y + h / 2, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) kr.cyl(red, 0.1, 0.1, h, sx * w / 2, y + h / 2, sz * w / 2, 8); for (const [sx, sz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) kr.box(red, sz ? w * 0.4 : 0.06, h * 0.75, sz ? 0.06 : w * 0.4, sx * (w / 2 + 0.03), y + h * 0.42, sz * (w / 2 + 0.03)); }
    y += h;
    const rw = w * 0.72 + 1.0;
    kr.put(roofM, new THREE.CylinderGeometry(w * 0.32, rw, 0.55, 4, 1).rotateY(Math.PI / 4), 0, y + 0.27, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) kr.put(roofM, new THREE.ConeGeometry(0.12, 0.6, 4), sx * rw * 0.7, y + 0.15, sz * rw * 0.7, sz * 0.7, 0, -sx * 0.7);
    kr.box(red, w * 0.75, 0.15, w * 0.75, 0, y + 0.62, 0);
    y += 0.7; w *= 0.78;
  }
  for (let i = 0; i < 6; i++) kr.cyl(gold, 0.18 - i * 0.015, 0.18 - i * 0.015, 0.06, 0, y + 0.15 + i * 0.2, 0, 10);
  kr.cyl(gold, 0.04, 0.04, 1.4, 0, y + 0.7, 0, 6); kr.put(gold, new THREE.SphereGeometry(0.12, 8, 6), 0, y + 1.45, 0);
  for (const sx of [-1, 1]) { const x = sx * 2.2, z = -3.4; k.cyl(stoneL, 0.3, 0.35, 0.2, x, 0.1, z, 6); k.cyl(stoneL, 0.08, 0.1, 0.8, x, 0.6, z, 6); k.box(stoneL, 0.45, 0.35, 0.45, x, 1.17, z); k.box(lampMat, 0.3, 0.2, 0.47, x, 1.17, z); k.put(stoneL, new THREE.ConeGeometry(0.45, 0.35, 4).rotateY(Math.PI / 4), x, 1.5, z); }
  const gravel = cMat('gravel', '#d8d2c4', {}, { flatShading: true });
  for (let i = 0; i < 26; i++) { const tt = i / 25, x = lerp(-4.6, 4.6, tt), z = -5.2 + Math.sin(tt * 3.2) * 0.6; k.put(gravel, new THREE.CylinderGeometry(0.7, 0.75, 0.04, 8), x, 0.02, z); }
  for (let i = 0; i < 8; i++) stoneAt(k, 'round', false, R(-4, 4), -0.05, -5.2 + R(-0.6, 0.6), R(0.12, 0.22));
  for (let i = 0; i <= 10; i++) { const tt = i / 10, z = lerp(-6.4, -4.0, tt), yy = 0.1 + Math.sin(Math.PI * tt) * 0.55; k.box(red, 1.0, 0.06, 0.26, 0.4, yy, z, 0, -Math.cos(Math.PI * tt) * 0.45, 0); }
  for (const sx of [-1, 1]) for (let i = 0; i <= 4; i++) { const tt = i / 4, z = lerp(-6.4, -4.0, tt), yy = 0.1 + Math.sin(Math.PI * tt) * 0.55; k.box(red, 0.06, 0.55, 0.06, 0.4 + sx * 0.48, yy + 0.3, z); }
  for (const sx of [-1, 1]) for (let i = 0; i < 10; i++) { const t0 = i / 10, t1 = (i + 1) / 10, f = tt => 0.1 + Math.sin(Math.PI * tt) * 0.55 + 0.55; k.rod(red, V(0.4 + sx * 0.48, f(t0), lerp(-6.4, -4.0, t0)), V(0.4 + sx * 0.48, f(t1), lerp(-6.4, -4.0, t1)), 0.03, 5); }
  k.build(g); buildSides(g, side);
  const roof = new THREE.Group(); kr.build(roof); g.add(roof);
  const door = hingedDoor(g, red, dX, B, -W0 / 2 + 0.04, DW, DH, false, gold);
  g.userData.cols = [[-2.2, -3.4, 0.35], [2.2, -3.4, 0.35]];
  Object.assign(g.userData, { W: W0, D: W0, B, T: B + H0, WH: H0, t, dX, DW, door, roof, vi, home: true, label: 'la pagode', porch: [-2.5, -2.5, 2.5, 2.5], layout: pagodaLayout, interior: pagodaInterior });
  return g;
}
function pagodaLayout(u) {
  const ix = u.W / 2 - u.t, iz = u.D / 2 - u.t, bed = { x: ix - 0.45, z: 0.25, w: 0.8, d: 1.8, top: 0.16 };
  return { ix, iz, F: u.B, bed, table: { x: -0.55, z: -0.15 }, sleepAt: bedLayout(bed),
    furn: [[ix - 0.9, -0.7, ix, 1.2], [-0.9, -0.45, -0.2, 0.15], [-ix, iz - 0.45, -0.3, iz]] };
}
function* pagodaInterior(h, R0, ig) {
  const L = h.L, F = L.F, ix = L.ix, iz = L.iz, I = IM(), k = () => R0.k, dark = cMat('tatamiB', '#3a3028');
  // tatamis : nattes claires bordées de sombre
  for (const [x, z, w, d] of [[-0.74, -0.74, 1.4, 1.4], [0.74, -0.74, 1.4, 1.4], [-0.74, 0.74, 1.4, 1.4], [0.74, 0.74, 1.4, 1.4]]) { k().box(cMat('tatami', '#d8c894'), w - 0.06, 0.03, d - 0.06, x, F + 0.02, z); k().box(dark, w, 0.025, 0.04, x, F + 0.025, z - d / 2 + 0.02); k().box(dark, w, 0.025, 0.04, x, F + 0.025, z + d / 2 - 0.02); }
  // futon, oreiller, couverture
  const b = L.bed; k().box(I.linen, b.w, 0.12, b.d, b.x, F + 0.08, b.z); k().put(I.linen, new THREE.CapsuleGeometry(0.07, 0.3, 3, 8).rotateZ(Math.PI / 2), b.x, F + 0.18, b.z + b.d / 2 - 0.2);
  if (!homeTex.futon) homeTex.futon = stripeTex(['#2f4a6e', '#e8e0cc', '#2f4a6e', '#a8322a'], 16, true);
  quiltBox(ig, b.x, F + 0.17, b.z - 0.2, b.w + 0.02, b.d * 0.65, homeTex.futon);
  R0.flush(); yield;
  // table basse, service à thé, coussins ; lanterne de papier
  const tb = L.table; k().box(I.woodD, 0.7, 0.05, 0.6, tb.x, F + 0.32, tb.z); for (const sx of [-0.3, 0.3]) for (const sz of [-0.25, 0.25]) k().box(I.woodD, 0.05, 0.3, 0.05, tb.x + sx, F + 0.15, tb.z + sz);
  k().put(I.cer, new THREE.SphereGeometry(0.08, 10, 8), tb.x, F + 0.42, tb.z, 0, 0, 0, 1, 0.8, 1); k().cyl(I.cer, 0.02, 0.02, 0.06, tb.x + 0.09, F + 0.44, tb.z, 6, 0, 0, 1.0);
  for (const [dx, dz] of [[-0.2, 0.15], [0.2, -0.12]]) k().cyl(I.cer, 0.035, 0.03, 0.05, tb.x + dx, F + 0.37, tb.z + dz, 8);
  for (const [dx, dz] of [[0, -0.55], [0, 0.55]]) k().box(cMat('zabuton', '#8a3a3a'), 0.42, 0.08, 0.42, tb.x + dx, F + 0.06, tb.z + dz);
  k().cyl(cMat('paperL', '#f4ead0'), 0.16, 0.16, 0.36, 0.4, F + 1.4, -0.4, 12); k().put(lampMat, new THREE.SphereGeometry(0.1, 8, 6), 0.4, F + 1.4, -0.4); k().cyl(dark, 0.17, 0.17, 0.03, 0.4, F + 1.59, -0.4, 12);
  // alcôve (tokonoma) : estrade, rouleau peint, vase et branche, bonsaï
  k().box(I.woodL, 1.15, 0.1, 0.42, -ix + 0.6, F + 0.05, iz - 0.21);
  const sc = document.createElement('canvas'); sc.width = 32; sc.height = 96; const sg = sc.getContext('2d'); sg.fillStyle = '#f0e8d4'; sg.fillRect(0, 0, 32, 96); sg.strokeStyle = '#2a2a2a'; sg.lineWidth = 2; sg.beginPath(); sg.moveTo(6, 70); sg.quadraticCurveTo(16, 40, 26, 30); sg.stroke(); sg.fillStyle = '#b3261e'; sg.beginPath(); sg.arc(22, 16, 5, 0, 7); sg.fill();
  const scT = new THREE.CanvasTexture(sc); scT.colorSpace = THREE.SRGBColorSpace; const scroll = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 1.0), new THREE.MeshLambertMaterial({ map: scT })); scroll.position.set(-ix + 0.6, F + 1.0, iz - 0.01); scroll.rotation.y = Math.PI; ig.add(scroll);
  k().cyl(I.blue, 0.06, 0.09, 0.22, -ix + 0.95, F + 0.21, iz - 0.2, 10); for (let i = 0; i < 3; i++) k().rod(I.woodD, V(-ix + 0.95, F + 0.3, iz - 0.2), V(-ix + 0.95 + (i - 1) * 0.18, F + 0.75 + i * 0.08, iz - 0.2 - i * 0.04), 0.01);
  k().cyl(I.terra, 0.12, 0.1, 0.08, -ix + 0.3, F + 0.14, iz - 0.2, 10); k().rod(I.woodD, V(-ix + 0.3, F + 0.18, iz - 0.2), V(-ix + 0.38, F + 0.42, iz - 0.18), 0.02); k().put(I.green, new THREE.IcosahedronGeometry(0.14, 0), -ix + 0.4, F + 0.46, iz - 0.18, 0, 0, 0, 1.4, 0.6, 1);
}

// ── Yourte : paroi ronde de feutre (ouverte d'un bloc en vue en coupe), poêle central, lits contre la paroi, coffre peint
function makeYurt(vi = 0) {
  const g = new THREE.Group(), k = Kit(), kr = Kit(), M = CM();
  const felt = cMat('feltD', '#eee6d4', {}, { side: THREE.DoubleSide }), door = cMat('yurtDoor', ['#d0682e', '#3f6f9e'][vi % 2]), roofF = cMat('feltR', '#e4dac4');
  const Rr = 2.6, B = 0.15, WH = 1.7, t = 0.08, dX = 0, DW = 0.9, DH = 1.35, half = Math.asin((DW / 2 + 0.06) / Rr), th0 = Math.PI + half, thL = Math.PI * 2 - 2 * half;
  k.cyl(cMat('planchY', '#8a6a48'), Rr + 0.15, Rr + 0.2, 0.15, 0, 0.07, 0, 20);
  const wallG = new THREE.Group(); wallG.userData.side = 'all'; g.add(wallG);
  { const kw = Kit(); kw.put(felt, new THREE.CylinderGeometry(Rr, Rr, WH, 24, 1, true, th0, thL), 0, B + WH / 2, 0);
    for (const y of [0.5, 1.15]) kw.put(cMat('rope', '#d8cfb4'), new THREE.CylinderGeometry(Rr + 0.03, Rr + 0.03, 0.04, 24, 1, true, th0, thL), 0, y, 0);
    kw.box(felt, DW + 0.14, WH - DH, 0.06, 0, B + DH + (WH - DH) / 2, -Rr * Math.cos(half));
    kw.box(M.beam, DW + 0.2, 0.12, 0.16, 0, B + DH + 0.06, -Rr * Math.cos(half) - 0.02); for (const sx of [-1, 1]) kw.box(M.beam, 0.1, DH + 0.1, 0.16, sx * (DW / 2 + 0.05), B + DH / 2, -Rr * Math.cos(half) - 0.02);
    kw.build(wallG);
    const bm = new THREE.Mesh(new THREE.CylinderGeometry(Rr + 0.02, Rr + 0.02, 0.32, 24, 1, true, th0, thL), new THREE.MeshLambertMaterial({ map: yurtBandTex(vi), side: THREE.DoubleSide })); bm.position.y = B + WH - 0.35; wallG.add(bm); }
  kr.put(roofF, new THREE.ConeGeometry(Rr + 0.25, 1.3, 24, 1, true), 0, B + WH + 0.62, 0);
  kr.cyl(door, 0.4, 0.45, 0.15, 0, B + WH + 1.25, 0, 12);
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; kr.rod(cMat('rope', '#d8cfb4'), V(Math.cos(a) * 0.45, B + WH + 1.2, Math.sin(a) * 0.45), V(Math.cos(a) * (Rr + 0.15), B + WH - 0.05, Math.sin(a) * (Rr + 0.15)), 0.015, 3); }
  const sp = V(0, B + WH + 1.9, 0); kr.cyl(M.iron, 0.07, 0.07, 1.0, 0, sp.y - 0.5, 0, 8);
  if (!homeTex.rug) homeTex.rug = stripeTex(['#8e3a2e', '#d9b56c', '#5d7a8e', '#d9b56c', '#8e3a2e', '#efe6d0'], 12);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.1).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: homeTex.rug })); rug.position.set(0, 0.02, -Rr - 0.8); rug.receiveShadow = true; g.add(rug);
  k.box(M.beam, 0.12, 1.3, 0.12, 2.8, 0.65, -2.6); k.box(M.beam, 0.12, 1.3, 0.12, 4.4, 0.65, -2.6); k.rod(M.beam, V(2.75, 1.25, -2.6), V(4.45, 1.25, -2.6), 0.05);
  k.put(cMat('saddle', '#7a4a2a'), new THREE.CapsuleGeometry(0.18, 0.35, 3, 8).rotateZ(Math.PI / 2), 3.4, 1.38, -2.6, 0, 0, 0, 1, 0.7, 1.3); k.box(cMat('saddleB', '#b8442e'), 0.55, 0.4, 0.04, 3.4, 1.15, -2.45);
  for (const [x, z] of [[-2.9, -1.8], [-3.2, -1.4]]) { k.cyl(cMat('tin', '#a8acb0'), 0.15, 0.17, 0.5, x, 0.25, z, 10); k.cyl(cMat('tin', '#a8acb0'), 0.08, 0.12, 0.1, x, 0.55, z, 10); }
  k.build(g);
  const roof = new THREE.Group(); kr.build(roof); g.add(roof);
  const dr = hingedDoor(g, door, dX, B, -Rr * Math.cos(half) + 0.04, DW, DH, false, cMat('gold', '#d8aa48')); dr.userData.side = 'all';
  g.userData.chimney = sp.clone().setY(sp.y + 0.05);
  g.userData.cols = [[3.6, -2.6, 0.35]];
  Object.assign(g.userData, { W: Rr * 2, D: Rr * 2, R: Rr, round: true, B, T: B + WH, WH, t, dX, DW, door: dr, roof, vi, home: true, label: 'la yourte', layout: yurtLayout, interior: yurtInterior });
  return g;
}
function yurtLayout(u) {
  const bed = { x: 1.5, z: 0.45, w: 0.85, d: 1.8, top: 0.4 };
  return { ix: u.R - 0.2, iz: u.R - 0.2, F: u.B, bed, bed2: { x: -1.5, z: 0.45, w: 0.85, d: 1.8 }, table: { x: -0.8, z: -1.0 }, sleepAt: bedLayout(bed),
    furn: [[1.07, -0.45, 1.93, 1.35], [-1.93, -0.45, -1.07, 1.35], [-0.33, -0.33, 0.33, 0.33], [-0.5, 1.78, 0.5, 2.22], [-1.2, -1.3, -0.4, -0.7], [1.3, -1.6, 1.9, -0.95]] };
}
function* yurtInterior(h, R0, ig) {
  const u = h.u, L = h.L, F = L.F, I = IM(), k = () => R0.k, painted = cMat('yurtDoor', ['#d0682e', '#3f6f9e'][u.vi % 2]), gold = cMat('gold', '#d8aa48');
  // perches du toit vues de l'intérieur (treillis) et lattis de la paroi
  { const kp = Kit(), pg = new THREE.Group(); pg.userData.side = 'all';   // effacées avec la paroi en vue en coupe
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; kp.rod(painted, V(Math.cos(a) * 0.4, F + u.WH + 1.05, Math.sin(a) * 0.4), V(Math.cos(a) * (u.R - 0.05), F + u.WH - 0.02, Math.sin(a) * (u.R - 0.05)), 0.02, 4); }
    kp.build(pg, false); h.g.add(pg); }
  // deux lits bas peints contre la paroi, couvertures
  if (!homeTex.felt) homeTex.felt = stripeTex(['#b3261e', '#e8c86a', '#1e5a8e', '#e8c86a'], 12);
  for (const b of [L.bed, L.bed2]) { k().box(painted, b.w, 0.3, b.d, b.x, F + 0.15, b.z); k().box(gold, b.w + 0.02, 0.05, 0.04, b.x, F + 0.2, b.z - b.d / 2 - 0.01); k().box(I.linen, b.w - 0.06, 0.12, b.d - 0.06, b.x, F + 0.36, b.z); quiltBox(ig, b.x, F + 0.45, b.z - 0.2, b.w, b.d * 0.68, homeTex.felt); k().put(I.red, new THREE.CapsuleGeometry(0.08, 0.3, 3, 8).rotateZ(Math.PI / 2), b.x, F + 0.5, b.z + b.d / 2 - 0.2); }
  R0.flush(); yield;
  // poêle central, tuyau vers la couronne, théière
  k().box(I.iron, 0.55, 0.45, 0.55, 0, F + 0.25, 0); k().box(cMat('ironTop', '#45423e'), 0.6, 0.04, 0.6, 0, F + 0.49, 0); k().box(fireMat, 0.25, 0.12, 0.02, 0, F + 0.22, -0.28);
  k().cyl(I.iron, 0.07, 0.07, u.WH + 0.6, 0, F + 0.5 + (u.WH + 0.6) / 2, 0, 8); k().cyl(I.copper, 0.1, 0.12, 0.14, 0.15, F + 0.58, 0.1, 12);
  // coffre peint au fond, table basse, buffet ; tapis ronds
  k().box(painted, 1.0, 0.5, 0.44, 0, F + 0.25, 2.0); k().box(gold, 0.6, 0.25, 0.02, 0, F + 0.28, 1.77); k().box(cMat('chestTop', '#8a3a2a'), 1.04, 0.05, 0.48, 0, F + 0.52, 2.0);
  const tb = L.table; k().box(painted, 0.8, 0.05, 0.6, tb.x, F + 0.3, tb.z); for (const sx of [-0.35, 0.35]) for (const sz of [-0.25, 0.25]) k().box(I.woodD, 0.05, 0.28, 0.05, tb.x + sx, F + 0.14, tb.z + sz);
  lampAt(R0.k, I, tb.x + 0.2, F + 0.33, tb.z); for (const dx of [-0.2, 0.0]) k().cyl(I.cer, 0.07, 0.05, 0.05, tb.x + dx, F + 0.35, tb.z + 0.1, 10);
  k().box(painted, 0.6, 1.1, 0.65, 1.6, F + 0.55, -1.27); for (let i = 0; i < 3; i++) k().cyl(I.cer, 0.08, 0.06, 0.06, 1.5, F + 1.14, -1.45 + i * 0.18, 10);
  const rugM = new THREE.MeshLambertMaterial({ map: homeTex.felt });
  for (const [x, z, r] of [[0, -0.9, 0.7], [0, 1.1, 0.6]]) { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 20).rotateX(-Math.PI / 2), rugM); m.position.set(x, F + 0.02, z); m.receiveShadow = true; ig.add(m); }
}

// ── Petits logis des éléments remarquables : maison du gardien de phare, tente, tipi, moulin à vent, moulin à eau
function keeperLayout(u) {
  const ix = u.W / 2 - u.t, iz = u.D / 2 - u.t, bed = { x: 0.62, z: 0.58, w: 0.9, d: 1.75 };
  return { ix, iz, F: u.B, bed, table: { x: 0.55, z: -0.92 }, sleepAt: { x: -0.12, z: 0.45 },
    furn: [[0.17, -0.3, 1.07, 1.46], [0.25, -1.17, 0.85, -0.67], [-1.18, 0.85, -0.55, 1.46], [-1.18, -0.6, -0.9, 0.2]] };
}
function* keeperInterior(h, R0, ig) {
  const L = h.L, F = L.F, ix = L.ix, iz = L.iz, I = IM(), k = () => R0.k, b = L.bed;
  addPane(h, 0.5, F + 1.0, -iz - 0.01, 0, 'f', 1, 0.5, 0.5); addPane(h, ix + 0.01, F + 1.0, 0.3, Math.PI / 2, 'r', -1, 0.5, 0.45);
  // lit de marin : coffre, matelas, couverture rayée bleu et blanc
  k().box(I.woodD, b.w, 0.35, b.d, b.x, F + 0.17, b.z); k().box(I.linen, b.w - 0.06, 0.14, b.d - 0.06, b.x, F + 0.42, b.z);
  if (!homeTex.sailor) homeTex.sailor = stripeTex(['#2f4f7a', '#f1ece0'], 10);
  quiltBox(ig, b.x, F + 0.5, b.z + 0.2, b.w, b.d - 0.4, homeTex.sailor); k().box(I.linen, b.w - 0.2, 0.1, 0.3, b.x, F + 0.54, b.z - b.d / 2 + 0.25);
  R0.flush(); yield;
  // table sous la fenêtre : carte, longue-vue, lampe ; deux tabourets
  const t = L.table; k().box(I.wood, 0.6, 0.05, 0.5, t.x, F + 0.72, t.z); for (const sx of [-0.25, 0.25]) for (const sz of [-0.2, 0.2]) k().box(I.woodD, 0.05, 0.7, 0.05, t.x + sx, F + 0.35, t.z + sz);
  k().box(cMat('chart', '#e8dcb8'), 0.36, 0.01, 0.28, t.x - 0.08, F + 0.75, t.z + 0.02, 0.2); k().rod(I.copper, V(t.x + 0.05, F + 0.78, t.z - 0.12), V(t.x + 0.25, F + 0.8, t.z + 0.1), 0.025);
  lampAt(R0.k, I, t.x + 0.2, F + 0.745, t.z - 0.12);
  for (const dz of [0.42]) { k().cyl(I.woodL, 0.15, 0.15, 0.04, t.x, F + 0.45, t.z + dz, 10); for (let i = 0; i < 3; i++) k().rod(I.woodD, V(t.x, F + 0.45, t.z + dz), V(t.x + Math.cos(i * 2.1) * 0.15, F, t.z + dz + Math.sin(i * 2.1) * 0.15), 0.02); }
  // poêle de fonte et son tuyau, seau de charbon
  k().box(I.iron, 0.5, 0.55, 0.45, -0.87, F + 0.28, 1.15); k().box(fireMat, 0.2, 0.1, 0.02, -0.87, F + 0.22, 0.92); k().cyl(I.iron, 0.07, 0.07, u_h(h) - 0.55, -0.87, F + 0.55 + (u_h(h) - 0.55) / 2, 1.2, 8);
  k().cyl(I.iron, 0.12, 0.1, 0.22, -0.45, F + 0.11, 1.3, 8);
  // étagère : livres, bouteille à la mer, rouleau de cordage ; baromètre au mur
  k().box(I.wood, 0.26, 1.2, 0.8, -1.04, F + 0.6, -0.2); for (let i = 0; i < 7; i++) k().box([I.red, I.blue, I.green, I.mus][i % 4], 0.18, 0.22, 0.05, -1.0, F + 0.95, -0.5 + i * 0.09);
  k().cyl(cMat('bottle', '#6a9a7a'), 0.05, 0.05, 0.26, -1.0, F + 0.53, 0.05, 8, 0, 0, Math.PI / 2); k().put(cMat('rope', '#d8cfb4'), new THREE.TorusGeometry(0.16, 0.05, 6, 14).rotateX(Math.PI / 2), -0.95, F + 0.06, -0.85);
  k().cyl(I.copper, 0.13, 0.13, 0.03, -ix + 0.02, F + 1.5, 0.45, 16, 0, 0, Math.PI / 2); k().cyl(I.cer, 0.11, 0.11, 0.032, -ix + 0.025, F + 1.5, 0.45, 16, 0, 0, Math.PI / 2);
  if (!homeTex.rugK) homeTex.rugK = stripeTex(['#8e3a2e', '#d9b56c', '#2f4f7a', '#d9b56c'], 8);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.4).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: homeTex.rugK })); rug.position.set(-0.35, F + 0.015, -0.2); rug.receiveShadow = true; ig.add(rug);
}
const u_h = h => h.u.WH;
// tente et tipi : sac de couchage, oreiller, lanterne, livre, sac
function tentLayout(u) { const bed = { x: 0, z: 0.42, w: 0.72, d: 1.5, top: 0.12 }; return { ix: u.W / 2 - u.t, iz: u.D / 2 - u.t, F: u.B, bed, table: { x: -0.55, z: -0.7 }, sleepAt: { x: 0.0, z: -0.62 }, furn: [] }; }
function tipiLayout(u) { const bed = { x: 0.5, z: 0.22, w: 0.72, d: 1.4, top: 0.12 }; return { ix: u.R - u.t, iz: u.R - u.t, F: u.B, bed, table: { x: -0.55, z: -0.25 }, sleepAt: { x: -0.2, z: 0.25 }, furn: [] }; }
function* tentInterior(h, R0, ig) {
  const L = h.L, F = L.F, I = IM(), k = () => R0.k, b = L.bed, bag = cMat('sleepBag', ['#3f6f8e', '#b8442e', '#5d8a4c', '#d9a040'][h.u.vi % 4]);
  k().box(cMat('mat', '#3a4a3a'), b.w + 0.06, 0.03, b.d + 0.05, b.x, F + 0.02, b.z);                     // matelas de sol
  k().put(bag, new THREE.CapsuleGeometry(b.w * 0.42, b.d - b.w * 0.8, 4, 10).rotateX(Math.PI / 2), b.x, F + 0.1, b.z + 0.05, 0, 0, 0, 1, 0.38, 1);   // sac de couchage
  k().box(I.linen, b.w * 0.7, 0.09, 0.26, b.x, F + 0.09, b.z - b.d / 2 + 0.18);                         // oreiller
  if (h.u.round) { if (!homeTex.felt2) homeTex.felt2 = stripeTex(['#8e3a2e', '#e2d3b0', '#2f5a6e', '#e2d3b0'], 10); const fur = new THREE.Mesh(new THREE.CircleGeometry(0.5, 14).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: homeTex.felt2 })); fur.position.set(-0.35, F + 0.02, -0.2); ig.add(fur); }
  R0.flush(); yield;
  const t = L.table; k().box(I.wood, 0.3, 0.2, 0.25, t.x, F + 0.1, t.z); lampAt(R0.k, I, t.x, F + 0.2, t.z);   // caisse et lanterne
  k().box(I.red, 0.16, 0.03, 0.12, t.x + 0.22, F + 0.035, t.z + 0.15, 0.3);                               // livre
  k().box(cMat('pack', '#8e3a2e'), 0.34, 0.48, 0.22, -b.x * 0.6 - 0.45, F + 0.24, b.z + 0.55, 0.4);     // sac
  k().cyl(I.iron, 0.07, 0.07, 0.09, t.x - 0.1, F + 0.25, t.z, 10);                                         // quart
}
// moulin à vent : meules et trémie, arbre vertical, sacs, échelle vers l'étage, lit du meunier
function millLayout(u) { const bed = { x: 1.1, z: 0.42, w: 0.7, d: 1.5 }; return { ix: u.R - u.t, iz: u.R - u.t, F: u.B, bed, table: { x: 0.6, z: -0.9 }, sleepAt: { x: 0.36, z: 0.35 },
  furn: [[-0.95, -0.15, 0.05, 0.85], [0.75, -0.33, 1.45, 1.17], [0.38, -1.12, 0.82, -0.68], [-1.6, -0.9, -1.0, -0.3]] }; }
function* millInterior(h, R0, ig) {
  const L = h.L, F = L.F, I = IM(), k = () => R0.k, b = L.bed, stone = cMat('millstone', '#9a948a', { proc: 'stone' });
  // meules : gisante et tournante sous la trémie, arbre qui monte au mécanisme
  const mx = -0.45, mz = 0.35;
  k().cyl(I.woodD, 0.55, 0.55, 0.4, mx, F + 0.2, mz, 16); k().cyl(stone, 0.5, 0.5, 0.14, mx, F + 0.47, mz, 18); k().cyl(stone, 0.48, 0.48, 0.12, mx, F + 0.6, mz, 18);
  k().cyl(I.wood, 0.12, 0.3, 0.4, mx, F + 0.95, mz, 4); k().box(I.woodD, 0.06, 0.6, 0.06, mx + 0.22, F + 0.95, mz);
  k().cyl(I.woodD, 0.07, 0.07, h.u.WH - 0.8, mx, F + 0.66 + (h.u.WH - 0.8) / 2, mz, 8);
  k().put(I.woodD, new THREE.TorusGeometry(0.42, 0.05, 5, 16).rotateX(Math.PI / 2), mx, F + 3.4, mz);   // rouet
  R0.flush(); yield;
  // lit, coffre-lampe, sacs de grain, échelle
  k().box(I.wood, b.w, 0.3, b.d, b.x, F + 0.15, b.z); k().box(I.linen, b.w - 0.05, 0.12, b.d - 0.05, b.x, F + 0.36, b.z); quiltBox(ig, b.x, F + 0.44, b.z + 0.15, b.w, b.d - 0.35);
  const t = L.table; k().box(I.wood, 0.42, 0.42, 0.42, t.x, F + 0.21, t.z); lampAt(R0.k, I, t.x, F + 0.42, t.z);
  for (let i = 0; i < 4; i++) k().put(cMat('sack', '#c9b48a'), new THREE.SphereGeometry(0.24, 8, 6), -1.3 + (i % 2) * 0.24, F + 0.2 + (i > 1 ? 0.3 : 0), -0.6 + (i % 2 ? 0.1 : -0.1), 0, R(0, 3), 0, 1, 0.85, 1);
  for (const sx of [-0.2, 0.2]) k().rod(I.wood, V(-0.9 + sx, F, 1.35), V(-0.7 + sx, F + 3.2, 1.05), 0.03);
  for (let i = 1; i < 10; i++) { const tt = i / 10; k().box(I.wood, 0.42, 0.03, 0.05, lerp(-0.9, -0.7, tt), F + tt * 3.2, lerp(1.35, 1.05, tt)); }
  const fl = new THREE.Mesh(new THREE.CircleGeometry(h.u.R - 0.2, 20).rotateX(-Math.PI / 2), cMat('plank', '#9a7048', { proc: 'plank' })); fl.position.y = F + 0.005; fl.receiveShadow = true; ig.add(fl);
}
// moulin à eau : meules, grand rouet de bois relié à l'axe de la roue, sacs de farine, lit, table
function waterMillLayout(u) {
  const ix = u.W / 2 - u.t, iz = u.D / 2 - u.t, bed = { x: -1.3, z: 1.3, w: 0.9, d: 1.8 };
  return { ix, iz, F: u.B, bed, table: { x: -1.25, z: -0.5 }, sleepAt: { x: -0.5, z: 1.2 },
    furn: [[0.4, 0.1, 1.4, 1.1], [1.25, -1.6, ix, -0.2], [-ix, 0.4, -0.85, iz], [-1.65, -0.85, -0.85, -0.15], [-0.2, 1.55, 0.6, iz]] };
}
function* waterMillInterior(h, R0, ig) {
  const L = h.L, F = L.F, ix = L.ix, iz = L.iz, I = IM(), k = () => R0.k, b = L.bed, stone = cMat('millstone', '#9a948a', { proc: 'stone' });
  addPane(h, 1.1, F + 1.0, -iz - 0.01, 0, 'f', 1, 0.55, 0.6);
  // meules sous la trémie
  k().cyl(I.woodD, 0.55, 0.55, 0.45, 0.9, F + 0.22, 0.6, 16); k().cyl(stone, 0.5, 0.5, 0.14, 0.9, F + 0.52, 0.6, 18); k().cyl(stone, 0.48, 0.48, 0.12, 0.9, F + 0.65, 0.6, 18);
  k().cyl(I.wood, 0.12, 0.34, 0.45, 0.9, F + 1.05, 0.6, 4); for (const sx of [-1, 1]) k().box(I.woodD, 0.06, 1.3, 0.06, 0.9 + sx * 0.4, F + 0.65, 0.6);
  // rouet : grande roue dentée verticale sur l'axe qui traverse le mur
  const wz = -0.9; k().cyl(I.iron, 0.08, 0.08, 0.7, ix - 0.35, F + 1.0, wz, 8, 0, 0, Math.PI / 2);
  k().put(I.woodD, new THREE.TorusGeometry(0.62, 0.07, 6, 20).rotateY(Math.PI / 2), 1.55, F + 1.0, wz);
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI; k().box(I.wood, 0.06, 1.2, 0.08, 1.55, F + 1.0, wz, 0, a, 0); }
  for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; k().box(I.wood, 0.14, 0.07, 0.07, 1.47, F + 1.0 + Math.sin(a) * 0.69, wz + Math.cos(a) * 0.69, 0, a, 0); }   // alluchons
  R0.flush(); yield;
  k().box(I.wood, b.w, 0.32, b.d, b.x, F + 0.16, b.z); k().box(I.linen, b.w - 0.05, 0.13, b.d - 0.05, b.x, F + 0.38, b.z); quiltBox(ig, b.x, F + 0.46, b.z + 0.2, b.w, b.d - 0.4);
  const t = L.table; k().box(I.wood, 0.75, 0.05, 0.6, t.x, F + 0.72, t.z); for (const sx of [-0.32, 0.32]) for (const sz of [-0.25, 0.25]) k().box(I.woodD, 0.05, 0.7, 0.05, t.x + sx, F + 0.35, t.z + sz);
  lampAt(R0.k, I, t.x + 0.15, F + 0.745, t.z); k().cyl(cMat('bread', '#c08a4a'), 0.12, 0.1, 0.08, t.x - 0.15, F + 0.79, t.z, 10);
  for (let i = 0; i < 5; i++) k().put(cMat('sack', '#e8dcc0'), new THREE.SphereGeometry(0.26, 8, 6), 0.0 + (i % 3) * 0.26, F + 0.22 + (i > 2 ? 0.34 : 0), 1.9 + (i % 2) * 0.08, 0, R(0, 3), 0, 1, 0.85, 1);
  for (let i = 0; i < 3; i++) k().box(I.woodL, 0.5, 0.05, 0.5, -0.9 + i * 0.02, F + 0.03 + i * 0.05, -1.75, i * 0.2);   // pile de planches
}
// ════════════════════════════════════════════════════════════════════
//  Constructions (3e série) : pont de cordes au-dessus des gorges, observatoire à coupole.
// ════════════════════════════════════════════════════════════════════

// ── Pont de cordes : planches sur deux câbles en chaînette, mains courantes, suspentes, poteaux haubanés.
//    Axe local z, de −L/2 (hauteur 0) à +L/2 (hauteur dyB). Le tablier se balance un peu au vent.
//    piers > 0 : piles de pierre sous les extrémités (page assets, terrain plat).
const ropeDeckY = (t, dyB, sag) => dyB * t - sag * Math.sin(Math.PI * t);
function makeRopeBridge(vi = 0, L = 14, dyB = 0, sag = L * 0.06, piers = 0) {
  const g = new THREE.Group(), k = Kit(), M = CM(), sway = new THREE.Group(), ks = Kit();
  const rope = M.rope, plank = cMat('bridgePl', ['#9a7a54', '#8a8070'][vi % 2], { proc: 'plank' }), post = M.beam;
  const Y = t => ropeDeckY(t, dyB, sag), zAt = t => -L / 2 + t * L;
  // planches (quelques-unes manquent ou ont glissé sur le pont usé)
  const n = Math.round(L / 0.3);
  for (let i = 0; i <= n; i++) {
    const t = i / n, z = zAt(t), sl = (Y(Math.min(1, t + 0.01)) - Y(Math.max(0, t - 0.01))) / (0.02 * L);
    if (vi % 2 && t > 0.12 && t < 0.88 && rnd() < 0.07) continue;
    ks.box(plank, 1.1 + R(-0.06, 0.06), 0.05, 0.22, R(-0.03, 0.03), Y(t) + 0.08, z, R(-0.05, 0.05), -Math.atan(sl));
  }
  // câbles porteurs, mains courantes (moins creusées), suspentes
  const seg = Math.max(8, Math.round(L / 0.8)), hand = t => Y(t) * 0.75 + dyB * t * 0.25 + 1.0;
  for (const sx of [-0.56, 0.56]) for (let i = 0; i < seg; i++) {
    const t0 = i / seg, t1 = (i + 1) / seg;
    ks.rod(rope, V(sx, Y(t0) + 0.05, zAt(t0)), V(sx, Y(t1) + 0.05, zAt(t1)), 0.03, 5);
    ks.rod(rope, V(sx * 1.05, hand(t0), zAt(t0)), V(sx * 1.05, hand(t1), zAt(t1)), 0.025, 5);
    if (i % 1 === 0 && i > 0) ks.rod(rope, V(sx, Y(t0) + 0.06, zAt(t0)), V(sx * 1.05, hand(t0), zAt(t0)), 0.012, 4);
    if (i % 2 === 1) { const tm = (t0 + t1) / 2; ks.rod(rope, V(sx, Y(t0) + 0.07, zAt(t0)), V(sx * 1.05, hand(tm) - 0.2, zAt(tm)), 0.01, 4); }   // croisillons
  }
  ks.build(sway); g.add(sway);
  // poteaux d'ancrage et haubans (ou piles de pierre)
  for (const [t, dir] of [[0, -1], [1, 1]]) {
    const z = zAt(t) + dir * 0.25, y = t ? dyB : 0;
    for (const sx of [-0.62, 0.62]) {
      k.cyl(post, 0.1, 0.09, 2.6, sx, y + 0.1, z, 6);
      k.cyl(post, 0.11, 0.11, 0.08, sx, y + 1.38, z, 6);
      k.rod(rope, V(sx, y + 1.2, z), V(sx * 1.6, y - 0.1, z + dir * 1.6), 0.02, 4);   // hauban vers un piquet
      k.cyl(post, 0.05, 0.04, 0.5, sx * 1.6, y - 0.05, z + dir * 1.6, 5);
    }
    k.box(post, 1.4, 0.12, 0.14, 0, y + 1.3, z);
    if (piers > 0) { k.box(M.stone, 2.2, piers + 0.4, 2.4, 0, y - piers / 2 - 0.2, z + dir * 0.6); for (let i = 0; i < 6; i++) stoneAt(k, 'round', false, R(-1.2, 1.2), y - piers - 0.2, z + dir * R(0.2, 1.8), R(0.3, 0.6)); }
  }
  k.build(g);
  g.userData.anim = (t) => { sway.rotation.z = Math.sin(t * 0.9) * 0.01 * (0.4 + U.uWind.value); };
  g.userData.cols = [];
  return g;
}

// ── Observatoire : tour ronde blanche, coupole qui tourne ; la nuit la trappe glisse et la lunette se lève
function makeObservatory(vi = 0) {
  const g = new THREE.Group(), k = Kit(), M = CM();
  const wall = cMat('obsW', ['#ece6d8', '#d8c8a8'][vi % 2]), domeM = cMat('obsDome', ['#cfd4d9', '#b8754a'][vi % 2], {}, { side: THREE.DoubleSide });
  const R0 = 2.0, H = 3.2, gap = 0.5;
  k.cyl(M.stone, 2.35, 2.25, 1.4, 0, -0.45, 0, 20);                     // socle (descend dans la pente)
  k.cyl(wall, R0, R0, H, 0, 0.25 + H / 2, 0, 24);
  k.cyl(M.dark, R0 + 0.15, R0 + 0.15, 0.16, 0, 0.25 + H, 0, 24);        // corniche et rail de la coupole
  // porte, marches, fenêtres étroites
  k.box(M.dark, 0.9, 1.8, 0.1, 0, 0.25 + 0.9, -R0 + 0.02); k.box(M.stone, 1.3, 0.12, 0.6, 0, 0.3, -R0 - 0.3); k.box(M.stone, 1.3, 0.12, 0.4, 0, 0.18, -R0 - 0.55);
  for (const a of [0.9, 2.4, 3.9, 5.3]) k.box(winMat, 0.3, 0.75, 0.08, Math.sin(a) * (R0 + 0.01), 2.0, -Math.cos(a) * (R0 + 0.01), -a);
  // banc et petite plaque de cadran solaire devant
  k.box(M.plank, 1.4, 0.07, 0.4, 2.1, 0.45, -2.6, 0.6); for (const d of [-0.55, 0.55]) k.box(M.dark, 0.08, 0.42, 0.34, 2.1 + Math.cos(0.6) * d, 0.22, -2.6 - Math.sin(0.6) * d, 0.6);
  k.cyl(M.stone, 0.18, 0.15, 0.9, -2.4, 0.45, -2.2, 8); k.cyl(cMat('copper', '#c0703e'), 0.28, 0.28, 0.04, -2.4, 0.92, -2.2, 14);
  k.build(g);
  // coupole tournante : coque ouverte d'une fente (côté −z), trappe qui la recouvre, lunette sur sa colonne
  const rot = new THREE.Group(); rot.position.y = 0.25 + H + 0.08; g.add(rot);
  const shell = new THREE.Mesh(new THREE.SphereGeometry(R0 + 0.05, 32, 12, 1.5 * Math.PI + gap / 2, 2 * Math.PI - gap, 0, Math.PI / 2), domeM); shell.castShadow = shell.receiveShadow = true; rot.add(shell);
  const shut = new THREE.Group(); rot.add(shut);
  const sh = new THREE.Mesh(new THREE.SphereGeometry(R0 + 0.09, 6, 12, 1.5 * Math.PI - gap / 2 - 0.03, gap + 0.06, 0, Math.PI / 2), domeM); sh.castShadow = true; shut.add(sh);
  const kr = Kit(); for (let i = 0; i <= 8; i++) { const th = i / 8 * Math.PI / 2; kr.box(M.dark, 0.06, 0.06, 0.12, Math.sin(-gap / 2 - 0.03) * Math.sin(th) * (R0 + 0.1), Math.cos(th) * (R0 + 0.1), -Math.cos(gap / 2) * Math.sin(th) * (R0 + 0.1)); }
  kr.build(shut);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(R0, 24).rotateX(-Math.PI / 2), M.dark); floor.position.y = 0.02; rot.add(floor);
  const kc = Kit(); kc.cyl(M.dark, 0.22, 0.16, 0.95, 0, 0.48, 0.2, 8); kc.build(rot);
  const scope = new THREE.Group(); scope.position.set(0, 1.0, 0.2); rot.add(scope);
  { const kt = Kit(), white = cMat('white', '#efe8da'); kt.put(white, new THREE.CylinderGeometry(0.2, 0.24, 2.4, 14).rotateX(Math.PI / 2), 0, 0, -0.4);
    kt.put(M.dark, new THREE.CylinderGeometry(0.25, 0.25, 0.18, 14).rotateX(Math.PI / 2), 0, 0, -1.55); kt.put(M.dark, new THREE.CylinderGeometry(0.07, 0.07, 0.4, 8).rotateX(Math.PI / 2), 0.25, 0.1, 0.5);
    kt.box(M.iron, 0.12, 0.12, 0.9, -0.26, 0, -0.2); kt.build(scope); }
  let open = 0;
  g.userData.anim = (t, dt) => {
    const night = clamp((winMat.emissiveIntensity - 0.3) / 1.2), to = night > 0.45 ? 1 : 0;
    open += clamp(to - open, -dt * 0.18, dt * 0.18);
    const e = smooth(0, 1, open);
    shut.rotation.y = -smooth(0, 0.6, e) * (gap + 0.25);                     // la trappe glisse sur le côté
    scope.rotation.x = lerp(0.05, 0.85, smooth(0.35, 1, e));                  // puis la lunette se lève vers la fente
    rot.rotation.y += dt * 0.025 * smooth(0.8, 1, e);                         // et suit lentement le ciel
  };
  g.userData.cols = [[0, 0, R0 + 0.2]];
  return g;
}
// ════════════════════════════════════════════════════════════════════
//  Eaux vives : sources, fontaines, cascades et chutes d'eau
//  Un ruisseau part d'un point haut et suit la plus grande pente jusqu'à un replat (où il forme un bassin)
//  ou jusqu'à l'eau. Là où la pente est forte, l'eau blanchit et tombe ; au pied, écume et embruns.
// ════════════════════════════════════════════════════════════════════
let traceBudget = 0;   // nombre de tracés permis par super-cellule (le tracé coûte quelques centaines d'altitudes)
function traceStream(x, z, maxL = 24) {
  const ST = 1.5, pts = [[x, z, hR(x, z)]]; let dx = 0, dz = 0;
  for (let s = 0; s * ST < maxL; s++) {
    const [px, pz, ph] = pts[pts.length - 1]; let best = null;
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * 6.283, ux = Math.cos(a), uz = Math.sin(a);
      if (s > 0 && ux * dx + uz * dz < 0.3) continue;                    // pas de demi-tour
      const h = hR(px + ux * ST, pz + uz * ST); if (!best || h < best.h) best = { h, ux, uz };
    }
    if (!best || best.h > ph - 0.05) break;                               // replat : l'eau s'y étale
    const nx = s ? dx * 0.35 + best.ux * 0.65 : best.ux, nz = s ? dz * 0.35 + best.uz * 0.65 : best.uz, nl = Math.hypot(nx, nz);
    dx = nx / nl; dz = nz / nl;
    const qx = px + dx * ST, qz = pz + dz * ST, qh = hR(qx, qz);
    if (qh > ph - 0.02) break;
    pts.push([qx, qz, qh]);
    if (qh < WL + 0.1) break;                                             // il rejoint le lac, la rivière ou la mer
  }
  return pts;
}
function streamSite(m) {   // emprise : ruban le long du ruisseau (arbres, herbes et rochers s'écartent)
  const P = m.path; let sx = 0, sz = 0; for (const p of P) { sx += p[0]; sz += p[1]; }
  m.ox = sx / P.length; m.oz = sz / P.length;
  m.pw = m.kind === 'cascade' ? 2.6 : 1.8;
  let r = 0; for (const p of P) r = Math.max(r, Math.hypot(p[0] - m.ox, p[1] - m.oz));
  m.cr = r + m.pw; m.fr = m.pw * 0.75;
  m.wet = P[P.length - 1][2] < WL + 0.15;                                 // finit dans l'eau : pas de bassin
}

// ── matériau de l'eau courante : stries qui défilent vers l'aval, écume là où ça tombe
const STREAM = { mat: null, mist: null };
function streamMat() {
  if (STREAM.mat) return STREAM.mat;
  STREAM.mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uSkyC: { value: new THREE.Color() }, uGnd: { value: new THREE.Color() }, uSunC: { value: new THREE.Color() }, uSunD: { value: new THREE.Vector3(0, 1, 0) }, uRefl: { value: new THREE.Color() },
    }]),
    vertexShader: /* glsl */`
      attribute vec4 aW;   // x : travers (-1..1), y : abscisse le long du courant (m), z : pente (0..1), w : écume en plus
      attribute float aPool;
      varying vec4 vW; varying float vPool; varying vec3 vWP;
      #include <fog_pars_vertex>
      void main() {
        vW = aW; vPool = aPool; vec4 wp = modelMatrix * vec4(position, 1.); vWP = wp.xyz;
        vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform vec3 uSkyC, uGnd, uSunC, uSunD, uRefl;
      varying vec4 vW; varying float vPool; varying vec3 vWP;
      #include <fog_pars_fragment>
      float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float st = vW.z, ax = abs(vW.x);
        // ruisseau : l'abscisse défile (vite dans les chutes) ; bassin : rides qui s'éloignent du point de chute
        float v = mix(vW.y - uTime * mix(1.3, 5.5, st), vW.y * 2.2 - uTime * 0.9, vPool);
        vec2 q = vec2(vW.x * mix(2.2, 1.2, st) + vPool * vW.x * 3., v * mix(1.1, 0.55, st));
        float n = vn(q * vec2(1., 1.6)) * 0.55 + vn(q * vec2(2.3, 3.9) + 5.) * 0.3 + vn(q * vec2(5., 8.) - 3.) * 0.15;
        vec3 col = mix(vec3(0.035, 0.12, 0.13), vec3(0.13, 0.3, 0.3), n * (1. - vPool * 0.4));
        float foam = clamp(st * 1.25 + vW.w, 0., 1.) * smoothstep(0.32 - st * 0.18, 0.62, n);
        foam = max(foam, smoothstep(0.78, 0.98, ax + (n - 0.5) * 0.35) * (0.55 - vPool * 0.3));   // liseré le long des berges
        foam = max(foam, smoothstep(0.72, 0.86, vn(q * 3.1 + 11.)) * 0.35 * (1. - st));            // flocons
        col = mix(col, vec3(0.9, 0.94, 0.95), foam);
        vec3 irr = mix(uGnd, uSkyC, 0.75) + uSunC * max(uSunD.y, 0.) * 0.7;
        vec3 c = col * irr * 0.31831;
        c = mix(c, uRefl * 0.42, 0.12 * (1. - foam));                                                // reflet du ciel
        float a = mix(0.8, 0.97, foam) * smoothstep(1.0, 0.82 - st * 0.1, ax + (n - 0.5) * 0.25 * (1. - vPool));
        if (a < 0.02) discard;
        gl_FragColor = vec4(c, a);
        #include <fog_fragment>
      }`,
    fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
  STREAM.mat.uniforms.uTime = U.uTime;
  return STREAM.mat;
}
function updateStreamLight() {
  const u = streamMat().uniforms;
  u.uSkyC.value.copy(hemi.color).multiplyScalar(hemi.intensity); u.uGnd.value.copy(hemi.groundColor).multiplyScalar(hemi.intensity);
  u.uSunC.value.copy(sun.color).multiplyScalar(sun.intensity); u.uSunD.value.copy(sunDir).normalize(); u.uRefl.value.copy(U.uSky.value);
}
function mistTex() {
  if (STREAM.mist) return STREAM.mist;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return STREAM.mist = new THREE.CanvasTexture(c);
}

// ── construction : ruban qui épouse le terrain, bassin au pied, rochers moussus, embruns
function makeStream(m) {
  const g = new THREE.Group(), k = Kit(), P = m.path, cas = m.kind === 'cascade', ox = m.x, oy = m.y, oz = m.z;
  // ré-échantillonne le tracé (spline de Catmull-Rom) tous les ~0.5 m
  const S = [];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    for (let j = 0; j < 3; j++) {
      const t = j / 3, t2 = t * t, t3 = t2 * t, cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      S.push([cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  S.push([P[P.length - 1][0], P[P.length - 1][1]]);
  const N = S.length, hs = S.map(([x, z]) => hR(x, z)), L = [0];
  for (let i = 1; i < N; i++) L.push(L[i - 1] + Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]));
  const slope = i => { const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1); return (hs[a] - hs[b]) / Math.max(0.3, L[b] - L[a]); };
  // profil de l'eau : suit le terrain ; chute d'eau = la nappe quitte le rebord en arc et tombe devant la paroi ;
  // cascades = une suite de vasques en gradins, chacune retenue par une dalle
  const ys = hs.slice(), lips = [], cliff = [];
  if (cas && m.vi === 0) {
    let best = null;
    for (let i = 1; i < N - 1; i++) if (slope(i) > 0.6) { let j = i; while (j < N - 1 && slope(j + 1) > 0.45) j++; if (!best || hs[i - 1] - hs[j + 1] > best.d) best = { a: i - 1, b: j + 1, d: hs[i - 1] - hs[j + 1] }; i = j; }
    if (best) {
      const { a, b } = best;
      for (let i = a + 1; i < b; i++) { const t = (L[i] - L[a]) / (L[b] - L[a]); ys[i] = Math.max(hs[i], Math.min(hs[i] + 0.9, hs[a] - (hs[a] - hs[b]) * t * t * t)); cliff.push(i); }
    }
  } else if (cas) {
    for (let i = 1; i < N - 1; i++) {
      if (slope(i) < 0.5) continue;
      const lvl = hs[i]; let j = i; while (j < Math.min(N - 1, i + 4) && slope(j) > 0.3) { ys[j] = Math.max(hs[j], lvl); j++; }
      if (j > i + 1) lips.push({ i: j - 1, lvl, low: hs[j] });
      i = j - 1;
    }
  }
  const steep = ys.map((y, i) => { const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1), dl = Math.max(0.3, L[b] - L[a]); return smooth(0.35, 1.1, (ys[a] - ys[b]) / dl); });
  // écume au pied des chutes (là où la pente retombe)
  const foot = new Float32Array(N);
  for (let i = 1; i < N; i++) if (steep[i - 1] > 0.5 && steep[i] < steep[i - 1]) for (let j = i; j < Math.min(N, i + 5); j++) foot[j] = Math.max(foot[j], (1 - (j - i) / 5) * steep[i - 1]);
  const W0 = cas ? 0.42 : 0.24, W1 = cas ? 0.95 : 0.55, pos = [], aw = [], ap = [], idx = [], HW = [];
  for (let i = 0; i < N; i++) {
    const a = S[Math.max(0, i - 1)], b = S[Math.min(N - 1, i + 1)], tx = b[0] - a[0], tz = b[1] - a[1], tl = Math.hypot(tx, tz) || 1, nx = -tz / tl, nz = tx / tl;
    const t = i / (N - 1), hw = lerp(W0, W1, Math.sqrt(t)) * (1 - steep[i] * 0.2) * (0.85 + 0.3 * noise(S[i][0] * 0.4, S[i][1] * 0.4)); HW.push(hw);
    for (const sd of [-1, 0, 1]) {
      const x = S[i][0] + nx * hw * sd, z = S[i][1] + nz * hw * sd, y = Math.max(sd ? hR(x, z) : -1e9, ys[i]) + 0.05 + (ys[i] > hs[i] + 0.05 ? 0 : steep[i] * 0.1) + (sd ? 0 : 0.03);
      pos.push(x - ox, y - oy, z - oz); aw.push(sd, L[i], steep[i], foot[i] * 0.9); ap.push(0);
    }
    if (i) { const q = (i - 1) * 3; for (const [u, v, w] of [[q, q + 3, q + 1], [q + 1, q + 3, q + 4], [q + 1, q + 4, q + 2], [q + 2, q + 4, q + 5]]) idx.push(u, v, w); }
  }
  // bassin au pied (sauf si le ruisseau finit dans un lac ou la rivière) ; à la source, une petite vasque
  const pools = [];
  const end = S[N - 1], last = hs[N - 1];
  if (!m.wet) pools.push({ x: end[0], z: end[1], r: cas ? 2.1 : 1.1, foam: cas ? 0.6 : 0.15 });
  pools.push({ x: S[0][0], z: S[0][1], r: cas ? 0.9 : 0.75, foam: 0.25, src: true });
  for (const pl of pools) {
    const SEG = 20, base = pos.length / 3; let ymin = 1e9;
    for (let i = 0; i < SEG; i++) { const a = i / SEG * 6.283; ymin = Math.min(ymin, hR(pl.x + Math.cos(a) * pl.r * 0.8, pl.z + Math.sin(a) * pl.r * 0.8)); }
    const y = Math.max(ymin, hR(pl.x, pl.z)) + 0.07; pl.y = y;
    pos.push(pl.x - ox, y - oy, pl.z - oz); aw.push(0, 0, 0, pl.foam); ap.push(1);
    for (let i = 0; i <= SEG; i++) { const a = i / SEG * 6.283, rr = pl.r * (0.85 + 0.3 * noise(pl.x + Math.cos(a) * 2, pl.z + Math.sin(a) * 2)); pos.push(pl.x + Math.cos(a) * rr - ox, y - oy, pl.z + Math.sin(a) * rr - oz); aw.push(1, 1, 0, 0); ap.push(1); if (i) idx.push(base, base + i, base + i + 1); }
    // rochers moussus en couronne
    const nR = Math.round(pl.r * 5);
    for (let i = 0; i < nR; i++) { const a = i / nR * 6.283 + R(-0.2, 0.2), d = pl.r * R(0.95, 1.2), x = pl.x + Math.cos(a) * d, z = pl.z + Math.sin(a) * d, s = R(0.16, 0.34) * (pl.src ? 1 : 1.3); stoneAt(k, 'round', true, x - ox, hR(x, z) - oy - s * 0.3, z - oz, s, s * R(0.6, 0.9), s, 0, R(0, 6.28)); }
  }
  // rochers le long du ruisseau, plus gros dans les chutes ; galets dans le lit
  for (let i = 1; i < N - 1; i += 2) {
    const a = S[i - 1], b = S[i + 1], tx = b[0] - a[0], tz = b[1] - a[1], tl = Math.hypot(tx, tz) || 1, nx = -tz / tl, nz = tx / tl, hw = lerp(W0, W1, Math.sqrt(i / (N - 1)));
    for (const sd of [-1, 1]) {
      if (rnd() > 0.45 + steep[i] * 0.4) continue;
      const d = hw * R(0.9, 1.4), x = S[i][0] + nx * d * sd, z = S[i][1] + nz * d * sd, s = R(0.18, 0.4) * (1 + steep[i] * 1.2) * (cas ? 1.2 : 0.8);
      stoneAt(k, rnd() < 0.5 ? 'round' : 'slab', rnd() < 0.7, x - ox, hR(x, z) - oy - s * 0.35, z - oz, s, s * R(0.5, 0.9), s * R(0.8, 1.2), R(-0.2, 0.2), R(0, 6.28), R(-0.2, 0.2));
    }
    if (rnd() < 0.35) { const x = S[i][0] + nx * hw * R(-0.6, 0.6), z = S[i][1] + nz * hw * R(-0.6, 0.6), s = R(0.08, 0.16); stoneAt(k, 'round', false, x - ox, hs[i] - oy - s * 0.2, z - oz, s, s * 0.6, s); }
  }
  // dalles qui retiennent les vasques des cascades ; paroi rocheuse derrière la chute d'eau
  for (const lp of lips) {
    const i = lp.i, a = S[Math.max(0, i - 1)], b = S[Math.min(N - 1, i + 1)], ry = Math.atan2(b[0] - a[0], b[1] - a[1]), th = Math.max(0.3, lp.lvl - lp.low + 0.15);
    stoneAt(k, 'slab', true, S[i][0] - ox, lp.lvl - th - oy - 0.12, S[i][1] - oz, HW[i] * 2.4 / 1.4, th * 0.85 / 0.45, 0.6 / 1.2, R(-0.05, 0.05), ry, R(-0.05, 0.05));
  }
  for (let q = 0; q < cliff.length * 0.7; q += 2) {
    const i = cliff[q], s = R(0.7, 1.1);
    stoneAt(k, rnd() < 0.5 ? 'round' : 'slab', true, S[i][0] - ox, hs[i] - oy - s * 0.5, S[i][1] - oz, s * 1.3, s, s * 1.1, R(-0.3, 0.3), R(0, 6.28), R(-0.3, 0.3));
    for (const sd of [-1, 1]) { const a = S[Math.max(0, i - 1)], b = S[Math.min(N - 1, i + 1)], tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = S[i][0] - (b[1] - a[1]) / tl * sd * HW[i] * 1.9, z = S[i][1] + (b[0] - a[0]) / tl * sd * HW[i] * 1.9, s2 = R(0.6, 1.0); stoneAt(k, 'round', true, x - ox, hR(x, z) - oy - s2 * 0.3, z - oz, s2, s2 * R(0.9, 1.4), s2, 0, R(0, 6.28)); }
  }
  // le sentier croise le ruisseau : pierres de gué (ruisseau étroit) ou passerelle de planches (cascades)
  { let bi = -1, bd = 2.2; for (let i = 1; i < N - 1; i++) { const d = pathDist(S[i][0], S[i][1]); if (d < bd && steep[i] < 0.75) { bd = d; bi = i; } }
    if (bi > 0) {
      const z0 = S[bi][1], px = pathX(z0), tdx = pathX(z0 + 0.5) - pathX(z0 - 0.5), tl = Math.hypot(tdx, 1), dx = tdx / tl, dz = 1 / tl, cx = px, cz = z0, hw = HW[bi];
      const wide = cas || hw > 0.5;
      if (!wide) for (let o = -hw - 0.15; o <= hw + 0.2; o += 0.42) {
        const x = cx + dx * o + R(-0.06, 0.06), z = cz + dz * o + R(-0.06, 0.06), s = R(0.2, 0.26);
        stoneAt(k, 'round', false, x - ox, ys[bi] + 0.02 - oy - s * 0.45, z - oz, s, s * 0.55, s * 1.1, 0, R(0, 6.28));
      }
      else {
        const L = hw * 2 + 1.6, ry = Math.atan2(dx, dz), y = Math.max(hR(cx - dx * L / 2, cz - dz * L / 2), hR(cx + dx * L / 2, cz + dz * L / 2), ys[bi] + 0.25) + 0.06, wood = cMat('plank', '#9a7048', { proc: 'plank' }), beam = cMat('beam', '#6a4a30');
        for (const sd of [-0.28, 0, 0.28]) k.box(wood, 0.26, 0.07, L, cx + dz * sd - ox, y - oy, cz - dx * sd - oz, ry);
        for (const e of [-1, 1]) k.box(beam, 1.0, 0.16, 0.18, cx + dx * e * (L / 2 - 0.3) - ox, y - 0.11 - oy, cz + dz * e * (L / 2 - 0.3) - oz, ry);
      }
    }
  }
  // fontaine : une stèle de pierre, un tuyau qui verse dans une auge, et le ruisseau qui en déborde
  let spout = null;
  if (m.kind === 'source' && m.vi === 1) {
    const s0 = S[0], s1 = S[Math.min(N - 1, 2)], dx = s1[0] - s0[0], dz = s1[1] - s0[1], dl = Math.hypot(dx, dz) || 1, ry = Math.atan2(dx / dl, dz / dl);
    const bx = s0[0] - dx / dl * 0.9, bz = s0[1] - dz / dl * 0.9, by = hR(bx, bz), stone = cMat('stone', '#a49c8c', { proc: 'stone' });
    const lx = (a, b) => [bx + Math.sin(ry) * b + Math.cos(ry) * a, bz + Math.cos(ry) * b - Math.sin(ry) * a];
    k.box(stone, 0.9, 1.5, 0.35, bx - ox, by - oy + 0.55, bz - oz, ry);                                 // stèle
    k.box(stone, 1.05, 0.14, 0.45, bx - ox, by - oy + 1.33, bz - oz, ry);                                // chaperon
    const [tx, tz] = lx(0, 0.75); const ty = pools[pools.length - 1].y;
    k.box(stone, 1.2, 0.45, 0.85, tx - ox, ty - oy - 0.1, tz - oz, ry);                                  // auge
    const pipe = cMat('pipe', '#5a5a52'), a0 = lx(0, 0.15), a1 = lx(0, 0.42);
    k.rod(pipe, V(a0[0] - ox, by - oy + 0.95, a0[1] - oz), V(a1[0] - ox, by - oy + 0.93, a1[1] - oz), 0.035, 6);
    spout = { x: a1[0], z: a1[1], y: by + 0.93, tx, tz, ty: ty + 0.12, ry };
    pools[pools.length - 1].trough = true;
  }
  k.build(g);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aW', new THREE.Float32BufferAttribute(aw, 4)); geo.setAttribute('aPool', new THREE.Float32BufferAttribute(ap, 1));
  geo.setIndex(idx); geo.computeBoundingSphere();
  const wm = new THREE.Mesh(geo, streamMat()); wm.renderOrder = 3; wm.castShadow = false; wm.receiveShadow = false; g.add(wm);
  if (spout) {   // filet d'eau qui tombe du tuyau : petit ruban vertical courbe
    const sp = [], sw = [], si = [], n = 8;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = lerp(spout.x, spout.tx, t * 0.55), z = lerp(spout.z, spout.tz, t * 0.55), y = lerp(spout.y, spout.ty, t * t);
      for (const sd of [-1, 1]) { sp.push(x + Math.cos(spout.ry) * 0.035 * sd - ox, y - oy, z - Math.sin(spout.ry) * 0.035 * sd - oz); sw.push(sd, t * 0.6, 1, 0.3); }
      if (i) { const q = (i - 1) * 2; si.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('aW', new THREE.Float32BufferAttribute(sw, 4)); sg.setAttribute('aPool', new THREE.Float32BufferAttribute(new Float32Array(sp.length / 3), 1)); sg.setIndex(si);
    const s = new THREE.Mesh(sg, streamMat()); s.renderOrder = 3; g.add(s);
  }
  // embruns au pied des chutes : quelques nappes blanches qui montent et s'effacent
  const mists = [];
  if (cas) {
    const mm = new THREE.SpriteMaterial({ map: mistTex(), transparent: true, depthWrite: false, opacity: 0, fog: true });
    for (let i = 1; i < N && mists.length < 6; i++) if (foot[i] > 0.75 && foot[i - 1] <= foot[i]) {
      for (let j = 0; j < 2; j++) { const sp = new THREE.Sprite(mm.clone()); sp.userData = { x: S[i][0] - ox + R(-0.5, 0.5), y: hs[i] - oy + 0.2, z: S[i][1] - oz + R(-0.5, 0.5), ph: rnd(), s: 0.9 + foot[i] * 0.9 }; g.add(sp); mists.push(sp); }
    }
  }
  g.userData.anim = (t) => {
    updateStreamLight();
    for (const sp of mists) { const d = sp.userData, f = (t * 0.35 + d.ph) % 1; sp.position.set(d.x, d.y + f * 1.6, d.z); sp.scale.setScalar(d.s * (0.6 + f)); sp.material.opacity = Math.sin(f * Math.PI) * 0.16; }
  };
  g.userData.cols = [];
  if (spout) g.userData.cols.push([spout.x - ox, spout.z - oz, 0.6]);
  g.userData.stream = { cas, len: L[N - 1], drop: hs[0] - last };
  return g;
}
// débogage : regarder un point (balade coupée), lister les ruisseaux
setTimeout(() => { if (window.canopee) Object.assign(window.canopee, {
  look: (x, z) => { setStroll(false); endActivity(); player.position.set(x, height(x, z), z); player.userData.gy = player.position.y; camTarget.copy(player.position); moveTo = null; },
  streams: () => [...markCache.values()].filter(m => m && m.path),
  msite: (id, sx, sz) => { const t0 = performance.now(), s = markSite(MI[id], sx, sz); return [performance.now() - t0, !!s]; },
}); }, 0);
// ════════════════════════════════════════════════════════════════════
//  Villages : quelques maisons (les vrais chalets, avec leurs intérieurs) en couronne autour d'une place
//  pavée, une fontaine au milieu, un lavoir, une petite chapelle, et des ruelles de terre battue qui
//  relient chaque porte à la place et la place au sentier. Le tracé est calculé une fois pour toutes
//  (villageSite) ; les maisons sont ajoutées aux chalets du tronçon (chaletSites), la place et les
//  ruelles sont peintes sur le sol (paintGround, aussi dans le Worker).
// ════════════════════════════════════════════════════════════════════
function villageSite(m, r) {
  // village-rue : des maisons de part et d'autre du sentier, portes sur le chemin ; au milieu, une petite place
  // pavée en bord de chemin (fontaine, lavoir) et, en face, la chapelle
  const z = m.z, x = pathX(z), sg0 = r() < 0.5 ? -1 : 1;
  const tdir = zz => { const dx = pathX(zz + 0.5) - pathX(zz - 0.5); return Math.atan2(dx, 1); };   // cap du sentier
  const side = (zz, sg, d) => { const a = tdir(zz); return [pathX(zz) + Math.cos(a) * sg * d, zz - Math.sin(a) * sg * d]; };
  const facing = (px, pz, tx, tz) => Math.atan2(-(tx - px), -(tz - pz));   // la porte (côté -z local) regarde le sentier
  const [sqx, sqz] = side(z, sg0, 4.2), [chx, chz] = side(z, -sg0, 12.5), [lvx, lvz] = side(z + 8, sg0, 7);
  const lanes = [], houses = [], solid = [[sqx, sqz, 1.8], [chx, chz, 4.8], [lvx, lvz, 2.4]];
  { const [dx, dz] = side(z, -sg0, 12.5 - 5), [tx, tz] = side(z, -sg0, 1); lanes.push([dx, dz, tx, tz]); }    // parvis de la chapelle
  { const [tx, tz] = side(z + 8, sg0, 1); lanes.push([lvx, lvz, tx, tz]); }
  for (let dz = -36; dz <= 36; dz += 11) for (const sg of [-1, 1]) {
    if (Math.abs(dz) < 9 && (sg === -sg0 || dz > -4)) continue;                                         // la place et la chapelle
    const zz = z + dz + (r() - 0.5) * 3, d = 8 + r() * 1.5, [hx, hz] = side(zz, sg, d);
    const rg = ring(hx, hz, 3.3, 10); if (rg.mx - rg.mn > 1.0 || rg.mn < WL + 1 || nearRiver(hx, hz, 8) || r() < 0.2) continue;
    const [tx, tz] = side(zz, sg, 0.8), ux = (tx - hx) / d, uz = (tz - hz) / d, dx = hx + ux * 3.2, ddz = hz + uz * 3.2;
    houses.push({ x: hx, z: hz, y: rg.avg, ry: facing(hx, hz, tx, tz), side: 0, vi: (r() * 3) | 0, vil: [dx, ddz, tx, tz] });
    lanes.push([dx, ddz, tx, tz]); solid.push([hx, hz, 3.6]);
  }
  m.vil = { x: sqx, z: sqz, r: 3.6, lanes, houses, solid, fountain: { x: sqx, z: sqz }, chapel: { x: chx, z: chz, y: hR(chx, chz), ry: facing(chx, chz, ...side(z, -sg0, 1)) }, lavoir: { x: lvx, z: lvz, y: hR(lvx, lvz), ry: facing(lvx, lvz, ...side(z + 8, sg0, 1)) } };
  m.cr = 38; m.fr = 1; m.name = houses.length >= 5 ? 'Village' : 'Hameau';
}

// petite nappe d'eau (bassin de fontaine ou de lavoir) au matériau des ruisseaux
function poolMesh(pts, cx, cz, y) {
  const pos = [cx, y, cz], aw = [0, 0, 0, 0.15], ap = [1], idx = [];
  pts.forEach(([px, pz], i) => { pos.push(px, y, pz); aw.push(1, 1, 0, 0); ap.push(1); idx.push(0, 1 + i, 1 + (i + 1) % pts.length); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(aw, 4)); g.setAttribute('aPool', new THREE.Float32BufferAttribute(ap, 1)); g.setIndex(idx);
  const me = new THREE.Mesh(g, streamMat()); me.renderOrder = 3; return me;
}
function jetMesh(ax, ay, az, bx, by, bz, w = 0.03) {   // filet d'eau qui retombe en arc
  const sp = [], sw = [], si = [], n = 8, tx = bx - ax, tz = bz - az, tl = Math.hypot(tx, tz) || 1, nx = -tz / tl, nz = tx / tl;
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = lerp(ax, bx, t), z = lerp(az, bz, t), y = lerp(ay, by, t * t) + Math.sin(t * Math.PI) * 0.12;
    for (const sd of [-1, 1]) { sp.push(x + nx * w * sd, y, z + nz * w * sd); sw.push(sd, t * 0.6, 1, 0.3); }
    if (i) { const q = (i - 1) * 2; si.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(sw, 4)); g.setAttribute('aPool', new THREE.Float32BufferAttribute(new Float32Array(sp.length / 3), 1)); g.setIndex(si);
  const me = new THREE.Mesh(g, streamMat()); me.renderOrder = 3; return me;
}
function makeVillage(m) {
  const g = new THREE.Group(), V = m.vil, stone = cMat('stone', '#a49c8c', { proc: 'stone' }), roofM = cMat('shingles', '#5a4434', { proc: 'shingles' });
  const wood = cMat('beam', '#6a4a30'), dark = cMat('plank', '#5e4128', { proc: 'plank' }), white = cMat('chapelW', '#ece4d2'), slate = cMat('slate', '#4c4f58');
  // fontaine : vasque octogonale, colonne, quatre filets d'eau
  { const k = Kit(), F = V.fountain, fx = F.x - m.x, fz = F.z - m.z, y0 = hR(F.x, F.z) - m.y;
    k.cyl(stone, 1.45, 1.45, 0.55, fx, y0 + 0.2, fz, 8); k.cyl(stone, 0.28, 0.24, 1.6, fx, y0 + 0.8, fz, 8); k.cyl(stone, 0.45, 0.3, 0.18, fx, y0 + 1.62, fz, 8);
    k.build(g);
    const P = []; for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * 6.283; P.push([fx + Math.cos(a) * 1.22, fz + Math.sin(a) * 1.22]); }
    g.add(poolMesh(P, fx, fz, y0 + 0.4));
    for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283; g.add(jetMesh(fx + Math.cos(a) * 0.3, y0 + 1.5, fz + Math.sin(a) * 0.3, fx + Math.cos(a) * 0.95, y0 + 0.42, fz + Math.sin(a) * 0.95)); }
  }
  // lavoir : bassin de pierre sous un toit à deux pans sur quatre poteaux
  { const L = V.lavoir, sub = new THREE.Group(), k = Kit(); sub.position.set(L.x - m.x, L.y - m.y, L.z - m.z); sub.rotation.y = L.ry;
    k.box(stone, 3.4, 0.5, 1.8, 0, 0.15, 0); k.box(stone, 3.6, 0.12, 0.3, 0, 0.45, -1.0);   // margelle inclinée (pierre à laver)
    for (const [a, b] of [[-1.9, -1.2], [1.9, -1.2], [-1.9, 1.2], [1.9, 1.2]]) k.box(wood, 0.16, 2.3, 0.16, a, 1.15, b);
    for (const sg of [-1, 1]) k.box(roofM, 4.6, 0.1, 1.75, 0, 2.62, sg * 0.72, 0, sg * 0.5);
    k.box(wood, 4.3, 0.12, 0.12, 0, 2.95, 0);
    k.build(sub);
    sub.add(poolMesh([[-1.5, -0.7], [1.5, -0.7], [1.5, 0.7], [-1.5, 0.7]], 0, 0, 0.36));
    sub.add(jetMesh(1.75, 0.75, 0.2, 1.3, 0.38, 0.2, 0.025));
    g.add(sub);
  }
  // chapelle : nef chaulée, toit d'ardoise, clocher carré à flèche, porte côté place, oculus
  { const C = V.chapel, sub = new THREE.Group(), k = Kit(), W = 5, D = 7.5, H = 4; sub.position.set(C.x - m.x, C.y - m.y - 0.2, C.z - m.z); sub.rotation.y = C.ry;
    k.box(stone, W + 0.4, 0.8, D + 0.4, 0, 0.1, 0);
    k.box(white, W, H, D, 0, 0.5 + H / 2, 0);
    for (const sg of [-1, 1]) k.box(slate, W * 0.66, 0.14, D + 0.6, sg * W * 0.26, 0.5 + H + W * 0.23, 0, 0, 0, -sg * 0.72);
    { const geo = new THREE.BufferGeometry(), hw = W / 2 + 0.05, y0 = 0.5 + H, y1 = y0 + W * 0.45;   // pignons
      const v = []; for (const zz of [-D / 2 - 0.01, D / 2 + 0.01]) v.push(-hw, y0, zz, hw, y0, zz, 0, y1, zz);
      geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.setIndex([0, 1, 2, 5, 4, 3]); geo.computeVertexNormals(); k.put(white, geo); }
    k.box(dark, 1.3, 2.3, 0.12, 0, 0.5 + 1.15, -D / 2 - 0.05);                                   // porte (côté place)
    k.box(stone, 1.6, 0.2, 0.2, 0, 0.5 + 2.4, -D / 2 - 0.08);
    k.cyl(winMat, 0.42, 0.42, 0.08, 0, 0.5 + H + 0.75, -D / 2 - 0.04, 12, Math.PI / 2);         // oculus
    for (const zz of [-1.6, 1.6]) for (const sg of [-1, 1]) k.box(winMat, 0.08, 1.4, 0.6, sg * (W / 2 + 0.02), 0.5 + 2.4, zz);   // fenêtres
    const tz = D / 2 + 1.0, TH = 8.5;                                                             // clocher à l'arrière
    k.box(stone, 2.5, TH, 2.5, 0, TH / 2, tz);
    for (const [a, b] of [[0, -1.27], [0, 1.27]]) k.box(dark, 0.7, 1.1, 0.08, a, TH - 1.4, tz + b);
    for (const [a, b] of [[-1.27, 0], [1.27, 0]]) k.box(dark, 0.08, 1.1, 0.7, a, TH - 1.4, tz + b);
    k.cyl(slate, 1.85, 0.02, 3.6, 0, TH + 1.8, tz, 4, 0, Math.PI / 4);
    k.box(dark, 0.06, 0.9, 0.06, 0, TH + 3.9, tz); k.box(dark, 0.5, 0.06, 0.06, 0, TH + 4.05, tz);   // croix
    k.build(sub); g.add(sub);
  }
  g.userData.anim = () => updateStreamLight();
  const rel = ([a, b, r]) => [a - m.x, b - m.z, r];
  g.userData.cols = [rel([V.fountain.x, V.fountain.z, 1.5]), rel([V.lavoir.x, V.lavoir.z, 1.9]), rel([V.chapel.x, V.chapel.z, 3.6]),
    rel([V.chapel.x + Math.sin(V.chapel.ry) * 4.8, V.chapel.z + Math.cos(V.chapel.ry) * 4.8, 1.6])];
  return g;
}
// ════════════════════════════════════════════════════════════════════
//  Roches : entrées de grotte au pied des falaises, chaos de blocs.
//  Placement : voir les entrées « grotte » et « chaos » de MARKS (12-elements-remarquables.js).
//  Repère local : -z regarde vers l'extérieur (l'aval pour une grotte).
// ════════════════════════════════════════════════════════════════════
let _holeT = null;
function holeFadeTex() {   // dégradé d'opacité de l'aven : transparent au bord, opaque au centre
  if (_holeT) return _holeT;
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,1)'); g.addColorStop(0.62, 'rgba(255,255,255,0.85)'); g.addColorStop(0.8, 'rgba(255,255,255,0.4)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); _holeT = new THREE.CanvasTexture(c); _holeT.colorSpace = THREE.SRGBColorSpace; return _holeT;
}
function makeCave(m) {
  const vi = m.vi || 0, g = new THREE.Group(), k = Kit(), W = R(2.6, 3.6), H = R(2.2, 3);
  // la bouche : un trou noir en demi-ellipse, un peu enfoncé, et un sol sombre qui s'y enfonce
  const dark = new THREE.MeshBasicMaterial({ color: 0x0b0908, fog: true });
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(1, 20, 0, Math.PI), dark); mouth.scale.set(W / 2, H, 1); mouth.position.set(0, -0.15, 0.25); mouth.rotation.y = Math.PI; g.add(mouth);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.9, 2.2).rotateX(-Math.PI / 2), dark); floor.position.set(0, 0.02, 1.2); g.add(floor);
  // l'arche de rochers qui encadre l'entrée, et un éboulis devant
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const a = i / n * Math.PI, x = Math.cos(a) * (W / 2 + 0.5), y = Math.sin(a) * (H + 0.4) - 0.3, s = R(0.75, 1.15) * (i === 0 || i === n ? 1.4 : 1);
    stoneAt(k, rnd() < 0.5 ? 'round' : 'slab', true, x, y - s * 0.4, R(-0.1, 0.4), s * 1.2, s, s * 1.1, R(-0.3, 0.3), R(0, 6.28), R(-0.3, 0.3));
  }
  for (let i = 0; i < 5; i++) { const s = R(1.2, 1.9); stoneAt(k, 'round', true, R(-W, W), H * R(0.6, 1.1), R(0.8, 2.4), s * 1.3, s, s, 0, R(0, 6.28)); }   // masse rocheuse au-dessus
  for (let i = 0; i < 9; i++) { const s = R(0.15, 0.45); stoneAt(k, 'round', false, R(-W * 0.8, W * 0.8), -0.1, R(-2.6, -0.4), s, s * 0.7, s, 0, R(0, 6.28)); }
  if (vi === 1) for (let i = 0; i < 6; i++) k.cyl(M.rock, 0.07, 0.005, R(0.3, 0.7), R(-W * 0.35, W * 0.35), H * R(0.75, 0.95) - 0.3, 0.35, 5, Math.PI);   // stalactites visibles à l'entrée
  // avens : un trou sombre cerclé de pierres moussues, là où une galerie remonte à la surface (repère local de la grotte)
  const c = Math.cos(m.ry || 0), s = Math.sin(m.ry || 0);
  const wy = (lx, lz) => hR(m.x + lx * c + lz * s, m.z - lx * s + lz * c) - m.y;   // sol du dehors, en repère local
  const fern = cMat('fern', '#56763a'), mossC = cMat('mossRim', '#6d8a45'), stake = cMat('stake', '#5a4030'), ropeM = cMat('rope', '#b49a6a');
  for (const h of m.holes || []) {
    const dx = h.x - m.x, dz = h.z - m.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
    // entonnoir : lèvre de terre moussue un peu relevée, parois de roche qui s'assombrissent jusqu'au noir du puits
    const RAD = [2.6, 2.05, 1.6, 1.25, 0.95, 0.68, 0.45, 0], LIFT = [0.04, 0.06, 0.08, 0.07, 0.06, 0.05, 0.05, 0.05], ALPHA = [0, 0.3, 0.62, 0.86, 0.97, 1, 1, 1];
    const COL = ['#4a3e2c', '#3e3426', '#30281e', '#1e1913', '#0e0b09', '#050403', '#020202', '#000000'].map(h2 => new THREE.Color(h2)), SEG = 28;
    const P = [], C = [], I = [], UV = [];
    for (let r = 0; r < RAD.length; r++) for (let a = 0; a < SEG; a++) {
      const an = a / SEG * 6.283, wob = r < RAD.length - 1 ? 1 + 0.16 * noise(h.x + Math.cos(an) * 2, h.z + Math.sin(an) * 2) : 1;
      const x = lx + Math.cos(an) * RAD[r] * wob, z = lz + Math.sin(an) * RAD[r] * wob; P.push(x, wy(x, z) + LIFT[r], z);
      const cc = COL[r].clone().multiplyScalar(0.85 + 0.3 * rnd()); C.push(cc.r, cc.g, cc.b); UV.push(0.5 + Math.cos(an) * RAD[r] / RAD[0] * 0.5, 0.5 + Math.sin(an) * RAD[r] / RAD[0] * 0.5);
    }
    for (let r = 0; r < RAD.length - 1; r++) for (let a = 0; a < SEG; a++) { const a1 = (a + 1) % SEG, p0 = r * SEG + a, p1 = r * SEG + a1, q0 = p0 + SEG, q1 = p1 + SEG; I.push(p0, q0, p1, p1, q0, q1); }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); fg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); fg.setIndex(I); fg.computeVertexNormals();
    const fm = new THREE.Mesh(fg, new THREE.MeshLambertMaterial({ vertexColors: true, map: holeFadeTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); fm.receiveShadow = true; fm.renderOrder = 2; g.add(fm);   // fondu : de l'herbe au noir du puits
    // pierres moussues en couronne, plus grosses côté amont
    for (let i = 0; i < 12; i++) { const a = R(0, 6.28), d = R(2.0, 3.6), x = lx + Math.cos(a) * d, z = lz + Math.sin(a) * d, q = R(0.2, 0.75) * (i < 3 ? 1.6 : 1);   // éboulis et gros blocs alentour
      stoneAt(k, rnd() < 0.6 ? 'round' : 'slab', rnd() < 0.6, x, wy(x, z) - q * 0.4, z, q * R(1, 1.4), q * 0.8, q * R(0.9, 1.2), R(-0.3, 0.3), R(0, 6.28), R(-0.3, 0.3)); }
    for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283 + R(-0.2, 0.2), d = R(1.25, 2.0), x = lx + Math.cos(a) * d, z = lz + Math.sin(a) * d, q = R(0.22, 0.6) * (Math.sin(a) > 0.3 ? 1.35 : 1);
      stoneAt(k, rnd() < 0.7 ? 'round' : 'slab', true, x, wy(x, z) - q * 0.35, z, q * 1.2, q * 0.75, q, R(-0.2, 0.2), R(0, 6.28), 0); }
    // fougères et touffes qui retombent dans le trou
    for (let i = 0; i < 10; i++) { const a = R(0, 6.28), d = R(1.1, 2.2), x = lx + Math.cos(a) * d, z = lz + Math.sin(a) * d, y = wy(x, z), mat = rnd() < 0.6 ? fern : mossC;
      for (let b = 0; b < 5; b++) { const fr = new THREE.ConeGeometry(0.07, R(0.45, 0.8), 3); fr.translate(0, 0.3, 0); k.put(mat, fr, x, y, z, R(0.6, 1.1), b / 5 * 6.283 + R(-0.3, 0.3), 0); } }
    // piquet planté au bord, corde nouée qui plonge dans l'aven
    { const a = R(0, 6.28), sx = lx + Math.cos(a) * 1.75, sz = lz + Math.sin(a) * 1.75, sy = wy(sx, sz);
      k.cyl(stake, 0.07, 0.05, 0.9, sx, sy + 0.35, sz, 6, R(-0.1, 0.1), 0, R(-0.1, 0.1));
      const ex = lx + Math.cos(a) * 0.35, ez = lz + Math.sin(a) * 0.35, ey = wy(ex, ez) - 0.4, mx = (sx + ex) / 2, mz = (sz + ez) / 2, my = (sy + 0.65 + ey) / 2, L2 = Math.hypot(sx - ex, sy + 0.65 - ey, sz - ez);
      const rg = new THREE.CylinderGeometry(0.025, 0.025, L2, 5); const me = new THREE.Mesh(rg, ropeM); me.position.set(mx, my, mz); me.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(sx - ex, sy + 0.65 - ey, sz - ez).normalize()); g.add(me); }
  }
  if (m.rp) makeResurgence(m, g, k);   // la rivière souterraine ressort ici
  k.build(g);
  g.userData.cols = [[-W / 2 - 0.6, 0.2, 0.9], [W / 2 + 0.6, 0.2, 0.9], [0, 1.6, 1.4]];
  return g;
}
function makeBoulders(m) {
  const vi = m.vi || 0, g = new THREE.Group(), k = Kit(), cols = [], n = 12 + (rnd() * 8 | 0), placed = [];
  const c = Math.cos(m.ry || 0), s = Math.sin(m.ry || 0), wy = (lx, lz) => hR(m.x + lx * c + lz * s, m.z - lx * s + lz * c) - m.y;   // sol sous chaque bloc
  for (let i = 0; i < n; i++) {
    const big = i < 5, sz = big ? R(1.5, 2.4) : R(0.6, 1.3), a = R(0, 6.28), d = big ? R(0, 4.5) : R(2, 7.5), x = Math.cos(a) * d, z = Math.sin(a) * d;
    const sx = sz * R(1, 1.3), sy = sz * R(0.75, 1), szz = sz * R(0.9, 1.2);
    // le sol le plus bas sous l'emprise du bloc : il s'y enfonce au lieu de flotter au-dessus d'une pente
    let gy = wy(x, z); for (let q = 0; q < 6; q++) { const aa = q / 6 * 6.283; gy = Math.min(gy, wy(x + Math.cos(aa) * sx * 0.6, z + Math.sin(aa) * szz * 0.6)); }
    const under = !big && placed.find(p => Math.hypot(p.x - x, p.z - z) < p.s * 0.8);   // quelques blocs posés sur les gros
    const y = under ? under.top - sy * 0.35 : gy - sy * 0.3;
    stoneAt(k, vi === 1 && rnd() < 0.5 ? 'slab' : 'round', rnd() < 0.6, x, y, z, sx, sy, szz, under ? 0 : R(-0.25, 0.25), R(0, 6.28), under ? 0 : R(-0.25, 0.25));
    placed.push({ x, z, s: sz, top: y + sy * 0.75 }); if (sz > 0.9 && !under) cols.push([x, z, sz * 0.9]);
  }
  k.build(g); g.userData.cols = cols; return g;
}
// ════════════════════════════════════════════════════════════════════
//  Intérieur des grottes : un labyrinthe souterrain propre à chaque grotte, construit en hauteur (Y0)
//  pendant que le monde du dehors est masqué. Les coordonnées x, z du dessous sont celles du dehors :
//  une galerie qui remonte à la surface débouche dehors juste au-dessus, par un aven (trou dans le sol).
//  On entre et on sort par la bouche de la grotte ou par n'importe lequel de ses avens.
//  Salles et galeries sinueuses (champ de distance), embranchements, boucles, culs-de-sac ; parois en
//  pente rocheuse à strates (relief lissé, sans plafond pour la vue de dessus) ; sol qui descend ;
//  colonnes, stalagmites, éboulis, cristaux et champignons luminescents, vasque, peintures rupestres.
// ════════════════════════════════════════════════════════════════════
const CAVE = { active: false, m: null, g: null, L: null, saved: null, cool: 0, fade: null, Y0: 400 };

function caveLayout(m) {
  if (m.cv) return m.cv;
  const r = mulberry32(hash3(Math.round(m.x * 7), Math.round(m.z * 7), 4242 + worldSeed)), Rr = (a, b) => a + (b - a) * r();
  const ex = m.x, ez = m.z, ix = Math.sin(m.ry), iz = Math.cos(m.ry);   // vers l'intérieur : +z local
  const mine = m.kind === 'mine';   // mine abandonnée : galeries droites à angles vifs, petites chambres
  const n0 = { x: ex + ix * 3.6, z: ez + iz * 3.6, r: 2.8, e: 1.2, ang: m.ry, hx: ix, hz: iz, deg: 0 }, nodes = [n0], edges = [];
  const N = mine ? 16 + (r() * 9 | 0) : 24 + (r() * 11 | 0);
  for (let i = 0, tries = 0; nodes.length < N && tries < N * 8; tries++) {
    const pool = nodes.filter(n => n.deg < 3), par = r() < 0.55 ? nodes[nodes.length - 1] : pool[(r() * pool.length) | 0] || n0;
    const a = mine ? [-1.5708, 0, 0, 1.5708][r() * 4 | 0] : Rr(-1.35, 1.35), c = Math.cos(a), s = Math.sin(a), hx = par.hx * c - par.hz * s, hz = par.hx * s + par.hz * c;
    const big = r() < (mine ? 0.15 : 0.36), nr = mine ? (big ? Rr(2.6, 3.6) : Rr(1.3, 1.9)) : big ? Rr(5, 10.5) : Rr(1.8, 3.2), len = (mine ? Rr(10, 18) : Rr(9, 16)) + nr * 0.75;
    const x = par.x + hx * len, z = par.z + hz * len;
    if (Math.hypot(x - ex, z - ez) > 115 || Math.hypot(x - ex, z - ez) < 5) continue;
    if (nodes.some(n => n !== par && Math.hypot(n.x - x, n.z - z) < (n.r * (n.e || 1) + nr * 1.4) + 3)) continue;
    const n = { x, z, r: nr, e: mine ? 1 : big ? Rr(1.1, 1.8) : Rr(1, 1.4), ang: Rr(0, 3.14), hx, hz, deg: 1 }; par.deg++; nodes.push(n); edges.push({ a: par, b: n, w: mine ? Rr(1.15, 1.4) : Rr(1.3, 2.3) }); i++;
  }
  for (let i = 1; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {   // quelques boucles
    const A = nodes[i], B = nodes[j], d = Math.hypot(A.x - B.x, A.z - B.z);
    if (d < A.r + B.r + 14 && r() < (mine ? 0.1 : 0.25) && !edges.some(e => (e.a === A && e.b === B) || (e.a === B && e.b === A))) { edges.push({ a: A, b: B, w: Rr(1.2, 1.9) }); A.deg++; B.deg++; }
  }
  // galeries sinueuses : chaque arête devient une petite polyligne qui serpente
  const segs = [{ ax: ex - ix * 0.6, az: ez - iz * 0.6, bx: n0.x, bz: n0.z, w: mine ? 1.3 : 1.6, e: 'mouth' }];
  for (const e of edges) {
    const dx = e.b.x - e.a.x, dz = e.b.z - e.a.z, L = Math.hypot(dx, dz), px = -dz / L, pz = dx / L, o = r() * 100;
    let qx = e.a.x, qz = e.a.z;
    const K = Math.max(5, Math.round(L / 3.5));
    for (let k = 1; k <= K; k++) {
      const t = k / K, wob = k < K && !mine ? noise(o + t * 2.3, 7) * Math.min(4, L * 0.17) : 0, x = e.a.x + dx * t + px * wob, z = e.a.z + dz * t + pz * wob;
      segs.push({ ax: qx, az: qz, bx: x, bz: z, w: mine ? e.w : e.w * (0.8 + 0.45 * (0.5 + 0.5 * noise(o + t * 4.1, 2))), e }); qx = x; qz = z;   // étranglements et élargissements
    }
  }
  let far = nodes[1] || n0, fd = 0; for (const n of nodes.slice(1)) { const d = Math.hypot(n.x - ex, n.z - ez); if (d > fd && n.r > (mine ? 0 : 2.5)) { fd = d; far = n; } }
  const big = nodes.slice(1).filter(n => n !== far && n.r > 3).sort((a, b) => b.r - a.r);
  // route principale : de la bouche à la salle du fond, en suivant les galeries (parcours en largeur)
  const par = new Map([[n0, null]]), Q = [n0];
  while (Q.length) { const u = Q.shift(); for (const e of edges) { const v = e.a === u ? e.b : e.b === u ? e.a : null; if (v && !par.has(v)) { par.set(v, [u, e]); Q.push(v); } } }
  const route = []; { let v = far; const chain = []; while (par.get(v)) { chain.push([par.get(v)[0], v, par.get(v)[1]]); v = par.get(v)[0]; } chain.reverse();
    route.push([ex - ix * 0.6, ez - iz * 0.6], [n0.x, n0.z]);
    for (const [u, v, e] of chain) { const pts = [[e.a.x, e.a.z], ...segs.filter(sg => sg.e === e).map(sg => [sg.bx, sg.bz])]; if (e.a !== u) pts.reverse(); for (let i = 1; i < pts.length; i++) route.push(pts[i]); } }
  const L = { ex, ez, ix, iz, nodes, edges, segs, far, mine, route, pool: big[0] || null, poolR: big[0] ? Math.min(big[0].r * 0.5, 4.5) : 0, crystals: [far, big[1] || big[0]].filter(Boolean), r, Rr };
  // emprise et index spatial (cases de 6 m) : seules les salles et galeries proches sont testées
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const n of nodes) { const R0 = n.r * (n.e || 1) * 1.35; x0 = Math.min(x0, n.x - R0); x1 = Math.max(x1, n.x + R0); z0 = Math.min(z0, n.z - R0); z1 = Math.max(z1, n.z + R0); }
  for (const s of segs) { x0 = Math.min(x0, s.ax - 4, s.bx - 4); x1 = Math.max(x1, s.ax + 4, s.bx + 4); z0 = Math.min(z0, s.az - 4, s.bz - 4); z1 = Math.max(z1, s.az + 4, s.bz + 4); }
  L.box = [x0 - 3, z0 - 3, x1 + 3, z1 + 3];
  const CS = 6, GX = Math.ceil((L.box[2] - L.box[0]) / CS) + 1, GZ = Math.ceil((L.box[3] - L.box[1]) / CS) + 1, bins = Array.from({ length: GX * GZ }, () => []);
  const binAdd = (o, ax, az, bx, bz) => { for (let j = Math.max(0, Math.floor((az - L.box[1]) / CS)); j <= Math.min(GZ - 1, Math.floor((bz - L.box[1]) / CS)); j++) for (let i = Math.max(0, Math.floor((ax - L.box[0]) / CS)); i <= Math.min(GX - 1, Math.floor((bx - L.box[0]) / CS)); i++) bins[j * GX + i].push(o); };
  for (const n of nodes) { const R0 = n.r * (n.e || 1) * 1.35 + 5; binAdd(n, n.x - R0, n.z - R0, n.x + R0, n.z + R0); n.c = Math.cos(n.ang || 0); n.s = Math.sin(n.ang || 0); n.e = n.e || 1; }
  for (const s of segs) { s.seg = 1; binAdd(s, Math.min(s.ax, s.bx) - s.w - 5, Math.min(s.az, s.bz) - s.w - 5, Math.max(s.ax, s.bx) + s.w + 5, Math.max(s.az, s.bz) + s.w + 5); }
  const rough = mine ? 0.3 : 1;
  L.sdf = (x, z) => {
    const i = Math.floor((x - L.box[0]) / CS), j = Math.floor((z - L.box[1]) / CS);
    if (i < 0 || j < 0 || i >= GX || j >= GZ) return 9;
    const list = bins[j * GX + i]; if (!list.length) return 9;
    let d = 9;
    for (const o of list) {
      if (o.seg) d = Math.min(d, segDist(x, z, o.ax, o.az, o.bx, o.bz) - o.w);
      else { const dx = x - o.x, dz = z - o.z, lx = (dx * o.c + dz * o.s) / o.e, lz = -dx * o.s + dz * o.c;   // salle elliptique, bords irréguliers
        d = Math.min(d, (Math.hypot(lx, lz) - o.r * (1 + rough * (0.2 * noise(x * 0.17 + o.x, z * 0.17) + 0.08 * noise(x * 0.6, z * 0.6 + o.z)))) * Math.min(1, o.e * 0.85)); }
    }
    return d + rough * (noise(x * 0.4 + 7, z * 0.4) * 0.22 + noise(x * 1.1, z * 1.1 - 4) * 0.08);   // parois festonnées (taillées droites dans une mine)
  };
  // sorties : des culs-de-sac proches de la surface, là où le dehors s'y prête (terre ferme, pente douce)
  L.holes = [];
  // d'abord les culs-de-sac, puis les petites salles ; la plus lointaine d'abord
  const cand = nodes.slice(1).sort((a, b) => (a.deg === 1 ? 0 : 1) - (b.deg === 1 ? 0 : 1) || (a.r > 3) - (b.r > 3) || Math.hypot(b.x - ex, b.z - ez) - Math.hypot(a.x - ex, a.z - ez));
  if (!m.noHoles) for (const n of cand) {
    if (L.holes.length >= 3) break;
    const dm = Math.hypot(n.x - ex, n.z - ez); if (dm < 16 || dm > 95) continue;
    const h = hR(n.x, n.z), rg = ring(n.x, n.z, 2.2, 8);
    if (h < WL + 0.8 || rg.mx - rg.mn > 2.6 || nearRiver(n.x, n.z, 4) || pathDist(n.x, n.z) < 2 || L.holes.some(q => Math.hypot(q.x - n.x, q.z - n.z) < 20)) continue;
    L.holes.push({ x: n.x, z: n.z, dx: n.hx, dz: n.hz, y: rg.avg, node: n }); n.hole = true;
  }
  const floor0 = (x, z) => {
    let y = CAVE.Y0 - Math.hypot(x - ex, z - ez) * 0.04 + (mine ? fbm(x * 0.045 + 3, z * 0.045, 2) * 0.6 : fbm(x * 0.045 + 3, z * 0.045, 3) * 2.6 + fbm(x * 0.16 + 3, z * 0.16, 2) * 0.35);   // grandes ondulations : niveaux, rampes
    const sd = L.sdf(x, z); y += smooth(-3, 0.2, sd) * (mine ? 0.15 : 0.7);   // éboulis au pied des parois
    if (L.pool) { const d = Math.hypot(x - L.pool.x, z - L.pool.z), pr = L.poolR; y -= smooth(pr + 0.6, pr * 0.4, d) * 0.9; }
    return y;
  };
  // rivière souterraine : de la salle du fond jusqu'à la bouche ; l'eau ne remonte jamais, elle creuse son lit
  L.river = null;
  if (!mine && !m.noRiver && r() < 0.5 && route.length > 4) {
    const P = route.slice().reverse(), ys = [], rw = Rr(0.55, 0.85);
    let y = 1e9, prev = null;
    for (const [x, z] of P) { y = Math.min(y - (prev ? Math.hypot(x - prev[0], z - prev[1]) * 0.012 : 0), floor0(x, z) - 0.2); ys.push(y); prev = [x, z]; }
    const RS = []; for (let i = 1; i < P.length; i++) RS.push({ ax: P[i - 1][0], az: P[i - 1][1], bx: P[i][0], bz: P[i][1], ya: ys[i - 1], yb: ys[i] });
    const rb = Array.from({ length: GX * GZ }, () => []);
    for (const q of RS) { const pad = rw + 3; for (let j = Math.max(0, Math.floor((Math.min(q.az, q.bz) - pad - L.box[1]) / CS)); j <= Math.min(GZ - 1, Math.floor((Math.max(q.az, q.bz) + pad - L.box[1]) / CS)); j++) for (let i = Math.max(0, Math.floor((Math.min(q.ax, q.bx) - pad - L.box[0]) / CS)); i <= Math.min(GX - 1, Math.floor((Math.max(q.ax, q.bx) + pad - L.box[0]) / CS)); i++) rb[j * GX + i].push(q); }
    L.river = { P, ys, w: rw, RS };
    L.rivAt = (x, z) => {   // distance au fil de l'eau et niveau de l'eau là
      const i = Math.floor((x - L.box[0]) / CS), j = Math.floor((z - L.box[1]) / CS); if (i < 0 || j < 0 || i >= GX || j >= GZ) return null;
      let best = null; for (const q of rb[j * GX + i]) { const ux = q.bx - q.ax, uz = q.bz - q.az, L2 = ux * ux + uz * uz || 1, t = clamp(((x - q.ax) * ux + (z - q.az) * uz) / L2), d = Math.hypot(x - q.ax - ux * t, z - q.az - uz * t); if (!best || d < best.d) best = { d, y: lerp(q.ya, q.yb, t) }; }
      return best;
    };
  }
  L.floor = (x, z) => {
    let y = floor0(x, z);
    if (L.river) { const q = L.rivAt(x, z); if (q && q.d < L.river.w + 2) { const bed = q.y - 0.3 - 0.25 * smooth(L.river.w, 0, q.d), k = smooth(L.river.w + 2, L.river.w * 0.7, q.d); if (y > bed) y = lerp(y, bed, k); } }
    for (const h of L.holes) y += smooth(5.5, 0.5, Math.hypot(x - h.x, z - h.z)) * 1.6;   // la galerie remonte vers l'aven
    return y;
  };
  L.wallH = (x, z) => { if (mine) return 2.6 + noise(x * 0.3, z * 0.3 + 11) * 0.2; const b = noise(x * 0.3, z * 0.3 + 11) * 1.1; let h = 3 + b; for (const n of nodes) if (n.r > 4) h = Math.max(h, 3 + b + (n.r - 3) * 0.75 * smooth(n.r * n.e * 1.9, n.r * 0.6, Math.hypot(x - n.x, z - n.z))); return h; };   // les grandes salles ont des parois plus hautes
  // points de passage vers le dehors : la bouche, puis chaque aven
  L.exits = [{ x: ex + ix * 0.5, z: ez + iz * 0.5, out: { x: ex - ix * 2.6, z: ez - iz * 2.6, dx: -ix, dz: -iz }, hole: -1 }];
  L.holes.forEach((h, i) => L.exits.push({ x: h.x, z: h.z, out: { x: h.x + h.dx * 2.2, z: h.z + h.dz * 2.2, dx: h.dx, dz: h.dz }, hole: i }));
  return m.cv = L;
}
function caveSite(m) {   // au placement : les avens (pour l'emprise au sol et le décor du dehors)
  const L = caveLayout(m); m.holes = L.holes.map(h => ({ x: h.x, z: h.z, dx: h.dx, dz: h.dz, y: h.y }));
  if (L.river) {   // la rivière souterraine ressort par la bouche et descend la pente : résurgence au pied de la falaise
    const sx = L.ex - L.ix * 1.3, sz = L.ez - L.iz * 1.3, P = traceStream(sx, sz, 42);
    m.rp = [[L.ex - L.ix * 0.3, L.ez - L.iz * 0.3, hR(L.ex - L.ix * 0.3, L.ez - L.iz * 0.3)], ...P]; m.rpw = 1.5;
  }
}

let _glowT = null;
function glowTex() {   // disque lumineux qui s'estompe vers le bord
  if (_glowT) return _glowT;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64); _glowT = new THREE.CanvasTexture(c); _glowT.colorSpace = THREE.SRGBColorSpace; return _glowT;
}
let _shaftT = null;
function shaftTex() {   // rai de lumière : clair en haut, éteint au sol, bords doux
  if (_shaftT) return _shaftT;
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d'), gr = x.createLinearGradient(0, 128, 0, 0);
  gr.addColorStop(0, 'rgba(255,255,255,0.15)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.6)'); gr.addColorStop(0.85, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 128);
  for (let i = 0; i < 9; i++) { x.fillStyle = `rgba(0,0,0,${0.15 + Math.random() * 0.25})`; x.fillRect(Math.random() * 64, 0, 2 + Math.random() * 5, 128); }   // stries
  _shaftT = new THREE.CanvasTexture(c); _shaftT.colorSpace = THREE.SRGBColorSpace; return _shaftT;
}
function paintingTex() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  const ochre = ['#a8432a', '#8a3a22', '#c0703a', '#2a1c16'];
  const beast = (x, y, s, col) => {
    g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 3 * s; g.lineCap = 'round';
    g.beginPath(); g.ellipse(x, y, 22 * s, 11 * s, -0.05, 0, 7); g.fill();
    g.beginPath(); g.moveTo(x + 18 * s, y - 4 * s); g.lineTo(x + 32 * s, y - 10 * s); g.stroke();
    g.beginPath(); g.ellipse(x + 34 * s, y - 10 * s, 5 * s, 4 * s, 0, 0, 7); g.fill();
    g.beginPath(); g.moveTo(x + 33 * s, y - 14 * s); g.quadraticCurveTo(x + 30 * s, y - 26 * s, x + 22 * s, y - 24 * s); g.stroke();
    for (const lx of [-14, -8, 10, 16]) { g.beginPath(); g.moveTo(x + lx * s, y + 8 * s); g.lineTo(x + (lx + 1) * s, y + 22 * s); g.stroke(); }
  };
  beast(60, 60, 1.1, ochre[0]); beast(160, 50, 0.8, ochre[3]); beast(190, 92, 0.7, ochre[1]);
  for (let i = 0; i < 6; i++) {
    const x = 20 + i * 40 + (i % 2) * 8, y = 104 - (i % 3) * 6;
    g.fillStyle = 'rgba(168,67,42,0.55)'; g.beginPath(); g.ellipse(x, y, 7, 9, 0, 0, 7); g.fill();
    for (let f = 0; f < 5; f++) { const a = -2.3 + f * 0.42; g.beginPath(); g.ellipse(x + Math.cos(a) * 11, y + Math.sin(a) * 12, 1.8, 4.5, a + 1.57, 0, 7); g.fill(); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// eau souterraine : sombre, immobile, qui renvoie l'éclat de la lanterne ; le fond se devine au bord
let _cwM = null;
function caveWater(pts, cx, cz, y, r, L) {
  if (!_cwM) _cwM = new THREE.MeshPhongMaterial({ color: 0x0c2026, emissive: 0x04121a, specular: 0xbfe2f0, shininess: 110, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  const pos = [cx, y, cz], idx = [];
  pts.forEach(([px, pz], i) => { pos.push(px, y, pz); idx.push(0, 1 + (i + 1) % pts.length, 1 + i); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const me = new THREE.Mesh(g, _cwM); me.renderOrder = 3;
  (L.waters || (L.waters = [])).push({ x: cx, z: cz, y, r });
  return me;
}
// spéléothème : trois anneaux bosselés qui s'affinent, la pointe en calcite claire et humide ; dir = 1 vers le haut, -1 vers le bas
let _tipM = null, _spM = null;
function speleoMat() {   // calcaire lisse et un peu humide (pas de texture : elle pixelisait)
  return _spM || (_spM = new THREE.MeshPhongMaterial({ color: 0x9c9282, specular: 0x3a3630, shininess: 28, flatShading: false }));
}
// Les spéléothèmes sont tirés de quelques modèles préfabriqués (hauteur 1, couleur par sommet : roche puis pointe
// de calcite claire), dessinés en instances : la grotte se construit vite et coûte peu à l'écran.
const SPELEO = { protos: null, q: [] };
function speleoProtos() {
  if (SPELEO.protos) return SPELEO.protos;
  const r = mulberry32(7331), Rr = (a, b) => a + (b - a) * r(), rock = new THREE.Color(0x9c9282), tip = new THREE.Color(0xe2d8c4), H = [0.42, 0.33, 0.25];
  const one = () => {
    const parts = []; let yy = 0, ox = 0, oz = 0; const rb = 0.2;
    const paint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    for (let i = 0; i < 3; i++) {
      const hh = H[i], r0 = rb * (1 - i * 0.3) * (1 + 0.15 * r()), r1 = i < 2 ? rb * (1 - (i + 1) * 0.3) * 0.9 : 0.012;
      const cg = new THREE.CylinderGeometry(r1, r0, hh, 7).rotateY(Rr(0, 6.28)).translate(ox, yy + hh / 2, oz); parts.push(paint(cg.toNonIndexed(), i === 2 ? tip : rock));
      if (i < 2) parts.push(paint(new THREE.SphereGeometry(r1 * 1.25, 7, 4).scale(1, 0.55, 1).translate(ox, yy + hh, oz).toNonIndexed(), rock));   // bourrelet
      yy += hh * 0.97; ox += Rr(-0.03, 0.03); oz += Rr(-0.03, 0.03);
    }
    for (const p of parts) { p.deleteAttribute('uv'); }
    return mergeGeometries(parts);
  };
  const up = [one(), one(), one(), one(), one()];
  return SPELEO.protos = { up, down: up.map(g => g.clone().rotateX(Math.PI)), mat: new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x3a3630, shininess: 28 }) };
}
function speleo(k, mat, x, y, z, h, dir) {   // (k, mat : gardés pour la compatibilité des appels) — met en file, dessiné par speleoFlush
  SPELEO.q.push({ x, y, z, h, dir, v: (rnd() * 5) | 0, ry: R(0, 6.28), rx: R(-0.06, 0.06), rz: R(-0.06, 0.06) });
}
function speleoFlush(g) {
  const P = speleoProtos(), Q = SPELEO.q; SPELEO.q = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  for (const dir of [1, -1]) for (let v = 0; v < 5; v++) {
    const L = Q.filter(it => it.dir === dir && it.v === v); if (!L.length) continue;
    const im = new THREE.InstancedMesh(dir > 0 ? P.up[v] : P.down[v], P.mat, L.length);
    L.forEach((it, i) => { e.set(it.rx, it.ry, it.rz); q.setFromEuler(e); im.setMatrixAt(i, m4.compose(p.set(it.x, it.y, it.z), q, s.set(it.h, it.h, it.h))); });
    im.receiveShadow = true; im.computeBoundingSphere(); g.add(im);
  }
}
// cristaux : prismes hexagonaux à pointe, groupés en druse autour d'une base commune, facettés et translucides
const _crysMats = {};
function crystalMat(kind) {
  if (_crysMats[kind]) return _crysMats[kind];
  const q = kind === 'amethyst';
  return _crysMats[kind] = new THREE.MeshPhongMaterial({ color: q ? 0x9b6fd6 : 0xd6eef6, emissive: q ? 0x3a1a6a : 0x2a6a88, emissiveIntensity: 0.55, specular: 0xffffff, shininess: 120, flatShading: true, transparent: true, opacity: 0.82 });
}
const _cUp = new THREE.Vector3(0, 1, 0), _cDir = new THREE.Vector3(), _cQ = new THREE.Quaternion();
function crystalCluster(k, mat, x, y, z, ox, oz, size = 1, n = 9) {
  for (let i = 0; i < n; i++) {
    const big = i < 2, l = size * (big ? R(0.6, 1) : R(0.15, 0.55)), r = l * R(0.07, 0.11);
    _cDir.set(ox * 0.55 + R(-0.6, 0.6), 1, oz * 0.55 + R(-0.6, 0.6)).normalize();   // en éventail, penchés vers la salle
    const body = new THREE.CylinderGeometry(r, r * 1.05, l * 0.78, 6).translate(0, l * 0.39, 0);
    const tip = new THREE.ConeGeometry(r, l * 0.22, 6).translate(0, l * 0.89, 0);
    const geo = mergeGeometries([body.toNonIndexed(), tip.toNonIndexed()]); geo.rotateY(R(0, 1.05));
    geo.applyQuaternion(_cQ.setFromUnitVectors(_cUp, _cDir));
    k.put(mat, geo, x + R(-0.12, 0.12) * size, y, z + R(-0.12, 0.12) * size);
  }
  stoneAt(k, 'round', false, x, y - 0.12 * size, z, 0.35 * size, 0.18 * size, 0.35 * size, 0, R(0, 6.28));   // la gangue de roche
}
function buildCave(m) {
  const L = caveLayout(m); L.waters = []; L.rare = [];

  const g = new THREE.Group(), [bx0, bz0, bx1, bz1] = L.box, S = 0.5;
  const nx = Math.ceil((bx1 - bx0) / S) + 1, nz = Math.ceil((bz1 - bz0) / S) + 1;
  // relief lissé : sol au fond des galeries, pente rocheuse jusqu'au dessus de la roche
  const sd = new Float32Array(nx * nz), pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3), c3 = new THREE.Color(), cA = new THREE.Color('#8a8072'), cB = new THREE.Color('#62594f'), cF = new THREE.Color('#7b7266'), cG = new THREE.Color('#5c544b'), cT = new THREE.Color('#34302b'), cW = new THREE.Color('#4a4a44'), cC = new THREE.Color('#d8cdb4'), cM = new THREE.Color('#5d7a3c'), cM2 = new THREE.Color('#4f6a34');
  L.dayD = (x, z) => { let d = 99; for (const e of L.exits) d = Math.min(d, Math.hypot(x - e.x, z - e.z)); return d; };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = bx0 + i * S, z = bz0 + j * S, d = L.sdf(x, z), q = j * nx + i, fl = L.floor(x, z), wk = smooth(-0.2, 0.75, d);
    sd[q] = d;
    const y = fl + L.wallH(x, z) * wk + (wk > 0.05 && wk < 0.95 ? noise(x * 1.3, z * 1.3 + fl) * 0.18 : 0);
    pos[q * 3] = x; pos[q * 3 + 1] = y; pos[q * 3 + 2] = z;
    // couleurs : sol de gravier, paroi à strates, coulées sombres et humides, dessus de la roche
    const strata = 0.5 + 0.5 * Math.sin((y - CAVE.Y0) * 6.5 + noise(x * 0.2, z * 0.2) * 2.2);
    if (wk < 0.08) c3.copy(cF).lerp(cG, clamp(0.5 + noise(x * 0.9, z * 0.9) * 0.9));
    else if (wk < 0.96) {
      c3.copy(cA).lerp(cB, strata); c3.lerp(cW, smooth(0.15, 0.6, noise(x * 0.5 + 40, z * 0.15)) * 0.6 * (1 - wk));
      const flow = smooth(0.25, 0.6, noise(x * 0.7 + z * 0.2 + 90, z * 0.7 - x * 0.2)) * (0.4 + 0.6 * wk);   // coulées de calcite claires
      c3.lerp(cC, flow * 0.7);
    } else c3.copy(cT);
    if (wk < 0.96) { const dd = L.dayD(x, z); c3.lerp(wk < 0.08 ? cM : cM2, smooth(4.5, 0.8, dd) * (0.55 + 0.3 * noise(x * 1.7, z * 1.7))); }   // mousse là où le jour tombe
    col[q * 3] = c3.r; col[q * 3 + 1] = c3.g; col[q * 3 + 2] = c3.b;
  }
  const idx = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    if (Math.min(sd[a], sd[b], sd[c], sd[d]) > 3.2) continue;   // la roche lointaine n'est pas dessinée
    idx.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })); mesh.receiveShadow = true; g.add(mesh);
  // décor
  const k = Kit(), save = rnd; rnd = mulberry32(hash3(Math.round(m.x * 7), Math.round(m.z * 7), 777 + worldSeed));   // même décor à chaque visite
  const glow = (hex, i = 1.6) => new THREE.MeshLambertMaterial({ color: hex, emissive: hex, emissiveIntensity: i });
  const inside = (n, f, lim = -0.8) => { for (let t = 0; t < 24; t++) { const a = R(0, 6.28), d = R(0, n.r * f), x = n.x + Math.cos(a) * d, z = n.z + Math.sin(a) * d; if (L.sdf(x, z) < lim) return [x, z]; } return null; };
  const byWall = n => { for (let t = 0; t < 30; t++) { const a = R(0, 6.28), d = R(n.r * 0.5, n.r * (n.e || 1) * 1.35), x = n.x + Math.cos(a) * d, z = n.z + Math.sin(a) * d, s = L.sdf(x, z); if (s < -0.15 && s > -0.75) return [x, z]; } return null; };
  const pillar = speleoMat();
  if (!L.mine) for (const n of L.nodes.slice(1)) {
    const isPool = L.pool === n;
    for (let q = 0; q < 2 + (rnd() * 3 | 0) + Math.round(n.r * n.e * 0.9); q++) { const p = inside(n, 0.85 * n.e); if (!p || (isPool && Math.hypot(p[0] - n.x, p[1] - n.z) < n.r * 0.75)) continue; const h = R(0.4, 1.7), y = L.floor(p[0], p[1]) - 0.05; speleo(k, pillar, p[0], y, p[1], h, 1);   // stalagmite, entourée de petites sœurs
      for (let e = 0; e < (rnd() * 4 | 0); e++) { const a = R(0, 6.28), d = R(0.25, 0.6), x = p[0] + Math.cos(a) * d, z = p[1] + Math.sin(a) * d; if (L.sdf(x, z) < -0.4) speleo(k, pillar, x, L.floor(x, z) - 0.04, z, h * R(0.25, 0.55), 1); } }
    for (let q = 0; q < 5 + Math.round(n.r * n.e * 1.4); q++) { const p = byWall(n); if (!p) continue; const s = R(0.18, 0.55); stoneAt(k, rnd() < 0.5 ? 'round' : 'slab', rnd() < 0.3, p[0], L.floor(p[0], p[1]) - s * 0.3, p[1], s, s * 0.65, s, R(-0.3, 0.3), R(0, 6.28), R(-0.3, 0.3)); }
  }
  for (const s of L.segs) if (rnd() < 0.35) { const t = R(0.2, 0.8), x = lerp(s.ax, s.bx, t), z = lerp(s.az, s.bz, t), q = R(0.12, 0.3); if (L.sdf(x, z) < -0.3) stoneAt(k, 'round', false, x + R(-0.4, 0.4), L.floor(x, z) - q * 0.3, z + R(-0.4, 0.4), q, q * 0.6, q, 0, R(0, 6.28)); }   // éboulis dans les galeries
  const lights = [];
  const crysM = [crystalMat('quartz'), crystalMat('amethyst')];
  if (!L.mine) L.crystals.forEach((n, ci) => {
    for (let q = 0; q < 5; q++) { const p = byWall(n) || inside(n, 0.8); if (!p) continue;
      const dx = n.x - p[0], dz = n.z - p[1], dl = Math.hypot(dx, dz) || 1;   // les cristaux poussent en s'écartant de la paroi
      crystalCluster(k, crysM[ci % 2], p[0], L.floor(p[0], p[1]) - 0.05, p[1], dx / dl, dz / dl, R(0.7, 1.3)); }
    const lt = new THREE.PointLight(ci % 2 ? 0xb07cff : 0x5cc8ff, 14, n.r * 2.6, 1.4); lt.position.set(n.x, L.floor(n.x, n.z) + 1.6, n.z); lt.userData.base = 14; g.add(lt); lights.push(lt);
  });
  const mush = glow('#7dffb0', 1.8);
  for (const n of L.nodes) for (let q = 0; q < (n.r > 3 ? 4 : 1); q++) { const p = byWall(n); if (!p) continue; for (let e = 0; e < 3; e++) { const x = p[0] + R(-0.25, 0.25), z = p[1] + R(-0.25, 0.25), y = L.floor(x, z); k.cyl(M.rock, 0.015, 0.015, 0.1, x, y + 0.05, z, 4); k.put(mush, new THREE.SphereGeometry(0.06, 6, 3, 0, 6.28, 0, 1.6), x, y + 0.1, z); } }
  k.build(g, false);
  if (L.pool) {   // vasque : nappe d'eau calme
    const n = L.pool, pr = L.poolR, P = []; for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283; P.push([n.x + Math.cos(a) * pr, n.z + Math.sin(a) * pr]); }
    g.add(caveWater(P, n.x, n.z, L.floor(n.x + pr, n.z) - 0.12, pr, L));
    const lt = new THREE.PointLight(0x4fb0c8, 8, pr * 3, 1.4); lt.position.set(n.x, L.floor(n.x, n.z) + 2.4, n.z); g.add(lt); lights.push(lt);
  }
  if (!L.mine) { // peintures rupestres sur la paroi de la salle du fond
    const n = L.far; let best = null; for (let i = 0; i < 48; i++) { const a = i / 48 * 6.283; let d = 0; while (d < n.r * 2 && L.sdf(n.x + Math.cos(a) * d, n.z + Math.sin(a) * d) < -0.1) d += 0.2; if (!best || d < best.d) best = { a, d }; }
    const wx = n.x + Math.cos(best.a) * best.d, wz = n.z + Math.sin(best.a) * best.d, y = L.floor(wx, wz);
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), new THREE.MeshLambertMaterial({ map: paintingTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    pm.position.set(wx, y + 1.3, wz); pm.rotation.y = Math.atan2(-Math.cos(best.a), -Math.sin(best.a)); pm.rotation.x = -0.25; g.add(pm); L.paint = [wx, wz];
  }
  // stalactites qui pendent du haut des parois, penchées vers la galerie
  if (!L.mine) { const ks = Kit(), stM = speleoMat(), dropM = new THREE.MeshPhongMaterial({ color: 0x9fd0e0, specular: 0xffffff, shininess: 120, transparent: true, opacity: 0.85 });
    for (const n of L.nodes) for (let q = 0; q < (n.r > 3 ? 10 : 4); q++) {
      const a = R(0, 6.28); let d = n.r * 0.6; while (d < n.r * 2.2 && L.sdf(n.x + Math.cos(a) * d, n.z + Math.sin(a) * d) < 0.35) d += 0.15;
      const x = n.x + Math.cos(a) * (d - 0.12), z = n.z + Math.sin(a) * (d - 0.12), top = L.floor(x, z) + L.wallH(x, z) * smooth(-0.2, 0.75, L.sdf(x, z)) + 0.08, ln = R(0.3, 0.9);
      if (top - ln < L.floor(x, z) + 0.6) continue;
      speleo(ks, stM, x, top, z, ln, -1);
      if (rnd() < 0.35) ks.put(dropM, new THREE.SphereGeometry(0.035, 6, 4).scale(1, 1.3, 1), x, top - ln - 0.03, z);   // une goutte perle à la pointe
      for (let e = 0; e < (rnd() * 3 | 0); e++) { const xx = x + R(-0.3, 0.3), zz = z + R(-0.3, 0.3); speleo(ks, stM, xx, top + 0.05, zz, ln * R(0.2, 0.5), -1); }   // fistuleuses
    }
    ks.build(g, false); }
  // paillettes minérales : de petits éclats qui scintillent sur les parois quand la lanterne passe
  const spark = (() => { const N = 260, pp = new Float32Array(N * 3), ph = new Float32Array(N); let n = 0;
    for (let t = 0; t < N * 6 && n < N; t++) { const x = R(L.box[0], L.box[2]), z = R(L.box[1], L.box[3]), sd = L.sdf(x, z); if (sd < -0.1 || sd > 0.6) continue;
      const wk = smooth(-0.2, 0.75, sd); pp[n * 3] = x; pp[n * 3 + 1] = L.floor(x, z) + L.wallH(x, z) * wk + 0.03; pp[n * 3 + 2] = z; ph[n] = R(0, 6.28); n++; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pp.slice(0, n * 3), 3)); geo.setDrawRange(0, n);
    const mat = new THREE.PointsMaterial({ color: 0xdff4ff, size: 0.06, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending });
    const P = new THREE.Points(geo, mat); g.add(P); return mat; })();
  // le campement abandonné d'un explorateur, dans une salle tranquille : couverture, caisse, lanterne, cordes, cercle de pierres
  { const n = L.nodes.slice(2).find(q => q.r > 2.8 && q !== L.pool && q !== L.far && !q.hole);
    L.campN = n;
    if (n) { const kc = Kit(), wood = cMat('crate', '#7a5a38', { proc: 'plank' }), cloth = cMat('bedroll', '#8a3c2e'), iron = cMat('iron', '#2e2c2a'), rope2 = cMat('rope', '#b49a6a'), ash = cMat('ash', '#2a2522');
      const y = L.floor(n.x, n.z), a0 = R(0, 6.28), ox = (r, a) => n.x + Math.cos(a0 + a) * r, oz = (r, a) => n.z + Math.sin(a0 + a) * r;
      for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; stoneAt(kc, 'round', false, n.x + Math.cos(a) * 0.55, y - 0.05, n.z + Math.sin(a) * 0.55, 0.16, 0.12, 0.16, 0, R(0, 6.28)); }
      kc.cyl(ash, 0.42, 0.45, 0.04, n.x, y + 0.01, n.z, 10);
      for (let i = 0; i < 3; i++) kc.cyl(iron, 0.045, 0.04, 0.55, n.x + R(-0.15, 0.15), y + 0.06, n.z + R(-0.15, 0.15), 5, Math.PI / 2, R(0, 6.28), 0);   // bûches calcinées
      kc.box(cloth, 0.75, 0.12, 1.8, ox(1.6, 0), L.floor(ox(1.6, 0), oz(1.6, 0)) + 0.06, oz(1.6, 0), a0, 0, 0);
      kc.cyl(cloth, 0.2, 0.2, 0.75, ox(1.6, 0) + Math.cos(a0 + 1.57) * 0.0, L.floor(ox(1.6, 0), oz(1.6, 0)) + 0.2, oz(1.6, 0), 8, 0, a0, Math.PI / 2);   // couverture roulée
      const cx = ox(1.5, 1.6), cz = oz(1.5, 1.6), cy = L.floor(cx, cz);
      kc.box(wood, 0.6, 0.45, 0.45, cx, cy + 0.22, cz, a0 + 0.3, 0, 0);
      kc.box(iron, 0.14, 0.2, 0.14, cx, cy + 0.55, cz, 0, 0, 0); kc.cyl(iron, 0.06, 0.06, 0.03, cx, cy + 0.67, cz, 6);   // lanterne éteinte
      kc.cyl(rope2, 0.16, 0.16, 0.08, ox(1.3, -1.5), L.floor(ox(1.3, -1.5), oz(1.3, -1.5)) + 0.04, oz(1.3, -1.5), 10);
      kc.build(g, false);
      const lt = new THREE.PointLight(0xff9a50, 3, 5, 1.6); lt.position.set(n.x, y + 0.4, n.z); lt.userData.base = 3; g.add(lt); lights.push(lt); } }   // braises encore tièdes
  // trouvailles rares : chaque grotte en tire quelques-unes (fossiles, squelettes, géode, filon…)
  { const kr = Kit(), bone = cMat('bone', '#e6dac0'), boneD = cMat('boneOld', '#b8a888'), fos = cMat('fossil', '#cbb58e', { proc: 'stone' });
    const used = new Set([L.nodes[0], L.pool, L.far, L.campN, ...L.holes.map(h => h.node)]);
    const free = L.nodes.filter(n => !used.has(n) && n.r > 1.8).sort(() => rnd() - 0.5);
    const at = (x, z) => L.floor(x, z);
    const wallSpot = n => { for (let t = 0; t < 40; t++) { const a = R(0, 6.28); let d = 0; while (d < n.r * 2.2 && L.sdf(n.x + Math.cos(a) * d, n.z + Math.sin(a) * d) < 0.05) d += 0.1;
      if (d > 0.5) { const x = n.x + Math.cos(a) * d, z = n.z + Math.sin(a) * d; return { x, z, a, y: at(x, z) + L.wallH(x, z) * smooth(-0.2, 0.75, L.sdf(x, z)) }; } } return null; };
    const spine = (x, z, ang, len, rad, mat, rib) => {   // colonne vertébrale + côtes, couchée au sol
      const dx = Math.cos(ang), dz = Math.sin(ang), n = Math.round(len / (rad * 2.4));
      for (let i = 0; i < n; i++) { const t = i / (n - 1) - 0.5, px = x + dx * t * len, pz = z + dz * t * len, rr = rad * (1 - Math.abs(t) * 0.6);
        kr.put(mat, new THREE.SphereGeometry(rr, 6, 4).scale(1.3, 0.9, 1), px, at(px, pz) + rr * 0.6, pz, 0, -ang, 0);
        if (rib && Math.abs(t) < rib) { const rr2 = rad * 4.5 * (1 - Math.abs(t) * 1.2); const tg = new THREE.TorusGeometry(rr2, rad * 0.22, 4, 10, Math.PI); kr.put(mat, tg, px, at(px, pz) + 0.02, pz, Math.PI / 2 + R(-0.25, 0.1), -ang + Math.PI / 2, R(-0.15, 0.15)); } }
      return [x + dx * len * 0.55, z + dz * len * 0.55, x - dx * len * 0.55, z - dz * len * 0.55];
    };
    const RARE = [
      { p: 0.6, name: 'Ammonite fossile', f: n => { const w = wallSpot(n); if (!w) return null; const ry = Math.atan2(Math.cos(w.a), Math.sin(w.a)) + Math.PI;
        const sz = R(0.35, 0.7); for (let i = 0; i < 6; i++) { const r0 = sz * Math.pow(0.7, i); kr.put(fos, new THREE.TorusGeometry(r0, r0 * 0.28, 5, 18), w.x - Math.cos(w.a) * 0.1 + Math.cos(w.a + 1.57) * (sz - r0) * 0.5, w.y - 0.5, w.z - Math.sin(w.a) * 0.1 + Math.sin(w.a + 1.57) * (sz - r0) * 0.5, 0, ry, 0); }
        return [w.x, w.z]; } },
      { p: 0.35, name: 'Squelette d’ours des cavernes', f: n => { const x = n.x + R(-1, 1), z = n.z + R(-1, 1), ang = R(0, 6.28); if (L.sdf(x, z) > -1.2) return null;
        const [hx, hz] = spine(x, z, ang, 1.5, 0.07, bone, 0.3);
        kr.put(bone, new THREE.SphereGeometry(0.2, 8, 6).scale(1.5, 0.9, 1), hx, at(hx, hz) + 0.15, hz, 0, -ang, 0);   // crâne
        kr.put(boneD, new THREE.ConeGeometry(0.04, 0.12, 4), hx + Math.cos(ang) * 0.22, at(hx, hz) + 0.08, hz + Math.sin(ang) * 0.22, 0, 0, Math.PI);
        for (let i = 0; i < 4; i++) { const bx = x + R(-0.8, 0.8), bz = z + R(-0.8, 0.8); kr.cyl(bone, 0.04, 0.035, R(0.35, 0.55), bx, at(bx, bz) + 0.04, bz, 6, Math.PI / 2, R(0, 6.28), 0); }
        return [x, z]; } },
      { p: 0.15, name: 'Ossements de dinosaure', f: n => { if (n.r < 3.2) return null; const x = n.x, z = n.z, ang = R(0, 6.28);
        const [hx, hz, tx, tz] = spine(x, z, ang, 5.5, 0.16, boneD, 0.32);
        kr.put(boneD, new THREE.BoxGeometry(1.1, 0.35, 0.45), hx + Math.cos(ang) * 0.4, at(hx, hz) + 0.15, hz + Math.sin(ang) * 0.4, 0, -ang, 0.1);   // crâne allongé
        for (let i = 0; i < 6; i++) kr.put(bone, new THREE.ConeGeometry(0.035, 0.14, 4), hx + Math.cos(ang) * (0.2 + i * 0.13) + Math.cos(ang + 1.57) * 0.2, at(hx, hz) + 0.05, hz + Math.sin(ang) * (0.2 + i * 0.13) + Math.sin(ang + 1.57) * 0.2, Math.PI, 0, 0);
        const fx = x + Math.cos(ang + 1.57) * 1.4, fz = z + Math.sin(ang + 1.57) * 1.4; kr.cyl(boneD, 0.1, 0.09, 1.4, fx, at(fx, fz) + 0.1, fz, 7, Math.PI / 2, -ang + 0.6, 0);
        for (const sg of [-0.7, 0.7]) kr.put(boneD, new THREE.SphereGeometry(0.17, 6, 5), fx + Math.cos(ang - 0.6 + 1.57) * sg * 0 + Math.sin(-ang + 0.6) * sg, at(fx, fz) + 0.12, fz + Math.cos(-ang + 0.6) * sg);
        return [x, z]; } },
      { p: 0.22, name: 'Géode géante', glow: 0xb070ff, f: n => { const w = wallSpot(n); if (!w) return null; const am = crystalMat('amethyst');
        for (let i = 0; i < 4; i++) { const x = w.x - Math.cos(w.a) * R(0.2, 1) + R(-0.6, 0.6), z = w.z - Math.sin(w.a) * R(0.2, 1) + R(-0.6, 0.6); crystalCluster(kr, am, x, at(x, z) - 0.05, z, -Math.cos(w.a), -Math.sin(w.a), R(1.6, 2.4), 14); }
        return [w.x - Math.cos(w.a) * 0.6, w.z - Math.sin(w.a) * 0.6]; } },
      { p: 0.15, name: 'Filon d’or', glow: 0xffc040, f: n => { const w = wallSpot(n); if (!w) return null; const au = new THREE.MeshLambertMaterial({ color: '#ffd35a', emissive: '#c88a10', emissiveIntensity: 1.2 });
        for (let i = 0; i < 14; i++) { const t = i / 13 - 0.5, x = w.x + Math.cos(w.a + 1.57) * t * 1.8 - Math.cos(w.a) * 0.05, z = w.z + Math.sin(w.a + 1.57) * t * 1.8 - Math.sin(w.a) * 0.05; kr.box(au, R(0.08, 0.2), R(0.05, 0.12), R(0.08, 0.2), x, w.y - 0.6 + t * 0.7 + R(-0.1, 0.1), z, R(0, 3), R(0, 3), R(0, 3)); }
        return [w.x, w.z]; } },
      { p: 0.25, name: 'Champignons géants', glow: 0x60d0ff, f: n => { const cm = new THREE.MeshLambertMaterial({ color: '#7fd8ff', emissive: '#2aa0e0', emissiveIntensity: 1.1 }), st = cMat('mushStem', '#d8d2c0');
        let k0 = 0; for (let i = 0; i < 7; i++) { const a = R(0, 6.28), d = R(0, n.r * 0.7), x = n.x + Math.cos(a) * d, z = n.z + Math.sin(a) * d; if (L.sdf(x, z) > -0.6) continue; const h = R(0.6, 2), y = at(x, z); k0++;
          kr.cyl(st, 0.09 * h, 0.06 * h, h, x, y + h / 2, z, 7, R(-0.1, 0.1), 0, R(-0.1, 0.1)); kr.put(cm, new THREE.SphereGeometry(0.4 * h, 10, 5, 0, 6.28, 0, 1.3), x, y + h - 0.05, z); }
        return k0 ? [n.x, n.z] : null; } },
      { p: 0.1, name: 'Un explorateur perdu', f: n => { const w = wallSpot(n); if (!w) return null; const x = w.x - Math.cos(w.a) * 0.7, z = w.z - Math.sin(w.a) * 0.7, y = at(x, z), ang = w.a;
        kr.put(bone, new THREE.SphereGeometry(0.13, 8, 6), x, y + 0.75, z); kr.cyl(cMat('hat', '#4a3a28'), 0.22, 0.22, 0.03, x, y + 0.86, z, 10); kr.cyl(cMat('hat', '#4a3a28'), 0.12, 0.1, 0.12, x, y + 0.92, z, 10);
        for (let i = 0; i < 5; i++) kr.put(bone, new THREE.TorusGeometry(0.15, 0.018, 4, 8, Math.PI), x, y + 0.6 - i * 0.07, z, 0, -ang, Math.PI / 2);
        for (const sg of [-1, 1]) kr.cyl(bone, 0.03, 0.03, 0.6, x - Math.cos(ang) * 0.35 + Math.cos(ang + 1.57) * sg * 0.12, y + 0.05, z - Math.sin(ang) * 0.35 + Math.sin(ang + 1.57) * sg * 0.12, 5, Math.PI / 2, -ang + Math.PI / 2, 0);
        kr.box(cMat('crate', '#7a5a38'), 0.3, 0.06, 0.4, x + Math.cos(ang + 1.57) * 0.5, y + 0.03, z + Math.sin(ang + 1.57) * 0.5, R(0, 3), 0, 0);   // un carnet
        return [x, z]; } },
    ];
    if (L.mine) { const keep = RARE.filter(T => T.name === 'Filon d’or' || T.name === 'Un explorateur perdu').map(T => ({ ...T, p: T.name === 'Filon d’or' ? 1 : 0.35 })); RARE.length = 0; RARE.push(...keep); }   // une mine : son filon, parfois un mineur oublié
    let fi = 0;
    for (const T of RARE) { if (fi >= free.length) break; if (rnd() > T.p) continue; const n = free[fi]; const p = T.f(n); if (!p) continue; fi++;
      L.rare.push({ x: p[0], z: p[1], name: T.name });
      if (T.glow) { const lt = new THREE.PointLight(T.glow, 8, 7, 1.5); lt.position.set(p[0], at(p[0], p[1]) + 1.2, p[1]); lt.userData.base = 8; g.add(lt); lights.push(lt); } }
    if (!L.rare.length && free[0]) { const p = RARE[0].f(free[0]); if (p) L.rare.push({ x: p[0], z: p[1], name: RARE[0].name }); }   // au moins une trouvaille
    kr.build(g, false); }
  const anims = [];
  // rivière souterraine : ruban d'eau vive de la salle du fond jusqu'à la bouche
  if (L.river) { const R0 = L.river; g.add(waterRibbon(R0.P.map((q, i) => [q[0], R0.ys[i] + 0.02, q[1]]), R0.w, 0.15)); }
  if (L.mine) buildMineDecor(g, L, lights);
  caveAnimals(g, L, anims);
  // la lumière du jour à chaque sortie : c'est par là qu'on ressort
  const beamT = shaftTex(), motes = [], moss = cMat('caveMoss', '#5f7d3a'), root = cMat('root', '#4a3626'), rope = cMat('rope', '#b49a6a'), kd = Kit();
  for (const e of L.exits) {
    const fy = L.floor(e.x, e.z), hole = e.hole >= 0;
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).scale(hole ? 3.2 : 3.8, 1, hole ? 3.2 : 3.8), new THREE.MeshBasicMaterial({ map: glowTex(), color: 0xffe2a8, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
    sh.position.set(e.x, fy + 0.05, e.z); g.add(sh);
    const lt = new THREE.PointLight(0xffe2a8, hole ? 7 : 5, 11, 1.4); lt.position.set(e.x, fy + 3.2, e.z); g.add(lt); lights.push(lt);
    // colonne de jour : plusieurs cônes emboîtés, très clairs en haut, qui s'éteignent vers le sol ; légèrement penchée vers le soleil
    const beam = new THREE.Group(); beam.position.set(e.x, fy, e.z);
    if (hole) { beam.rotation.z = 0.12; beam.rotation.x = -0.08; }
    else { beam.rotation.y = Math.atan2(L.ix, L.iz); beam.rotation.x = 0.75; beam.position.set(e.x - L.ix * 0.6, fy, e.z - L.iz * 0.6); }   // à la bouche : un rai qui entre en biais
    for (const [r0, r1, o] of [[0.55, 0.85, 0.11], [0.8, 1.2, 0.065], [1.05, 1.6, 0.035]]) {
      const bm = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, 7, 20, 1, true).translate(0, 3.5, 0), new THREE.MeshBasicMaterial({ map: beamT, color: 0xfff0cc, transparent: true, opacity: o * (hole ? 1 : 0.8), depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
      bm.renderOrder = 5; beam.add(bm);
    }
    g.add(beam);
    // poussières en suspension dans le rai
    const N = 46, pp = new Float32Array(N * 3), seed = [];
    for (let i = 0; i < N; i++) { const a = R(0, 6.28), d = Math.sqrt(rnd()) * 0.9, h = R(0, 6); seed.push([Math.cos(a) * d, h, Math.sin(a) * d, R(0, 6.28), R(0.05, 0.18)]); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
    const pts = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xfff3d6, size: 0.07, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    beam.add(pts); motes.push({ pp, seed, pg });
    // mousse et fougères là où le jour tombe
    for (let q = 0; q < 16; q++) { const a = R(0, 6.28), d = R(0.9, 2.6), x = e.x + Math.cos(a) * d, z = e.z + Math.sin(a) * d; if (L.sdf(x, z) > 0.2) continue; const y = L.floor(x, z);
      if (rnd() < 0.55) { const f = new THREE.ConeGeometry(0.06, R(0.3, 0.6), 3); for (let b = 0; b < 4; b++) kd.put(moss, f.clone(), x, y + 0.15, z, R(0.5, 0.9) * (b % 2 ? 1 : -1), b * 1.57 + R(-0.3, 0.3), 0); }
      else stoneAt(kd, 'round', true, x, y - 0.08, z, R(0.15, 0.3), 0.12, R(0.15, 0.3), 0, R(0, 6.28)); }
    if (hole) {
      // racines qui pendent du bord de l'aven, et une échelle de corde pour remonter
      for (let q = 0; q < 9; q++) { const a = R(0, 6.28), d = R(0.7, 1.3), x = e.x + Math.cos(a) * d, z = e.z + Math.sin(a) * d, ln = R(1.2, 3.2); kd.cyl(root, 0.025, 0.01, ln, x, fy + 6.2 - ln / 2, z, 4, R(-0.12, 0.12), 0, R(-0.12, 0.12)); }
      const ax = -e.out.dz, az = e.out.dx, lx = e.x + e.out.dx * 0.45, lz = e.z + e.out.dz * 0.45, ry = Math.atan2(ax, az);
      for (const sg of [-1, 1]) kd.cyl(rope, 0.025, 0.025, 6.4, lx + ax * sg * 0.25, fy + 3.1, lz + az * sg * 0.25, 5, 0.06);
      for (let q = 0; q < 14; q++) kd.box(root, 0.06, 0.05, 0.56, lx, fy + 0.25 + q * 0.42, lz, ry, 0, 0);
    }
  }
  kd.build(g, false);
  // chauves-souris qui tournoient près de la bouche
  const bats = [], batM = new THREE.MeshLambertMaterial({ color: 0x241d1a, side: THREE.DoubleSide });
  const wingG = new THREE.BufferGeometry(); wingG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.06, 0.28, 0, 0.02, 0, 0, 0.08, 0.28, 0, 0.02, 0.2, 0, 0.12, 0, 0, 0.08], 3)); wingG.computeVertexNormals();
  const b0 = L.nodes[Math.min(2, L.nodes.length - 1)];
  for (let i = 0; i < 6; i++) {
    const bt = new THREE.Group(), body = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4).scale(1, 0.8, 1.6), batM), wl = new THREE.Mesh(wingG, batM), wr = new THREE.Mesh(wingG, batM); wr.scale.x = -1;
    bt.add(body, wl, wr); bt.scale.setScalar(0.7); g.add(bt); bats.push({ bt, wl, wr, cx: lerp(L.nodes[0].x, b0.x, 0.5), cz: lerp(L.nodes[0].z, b0.z, 0.5), r: R(1.5, 3.2), sp: R(0.9, 1.6) * (rnd() < 0.5 ? -1 : 1), ph: R(0, 6.28), h: R(1.8, 2.8) });
  }
  const rings = [], ringM = () => new THREE.MeshBasicMaterial({ color: 0xcfeaf5, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  for (let i = 0; i < 8; i++) { const rm = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 28).rotateX(-Math.PI / 2), ringM()); rm.visible = false; rm.renderOrder = 4; g.add(rm); rings.push({ rm, t: 1 }); }
  let T = 0;
  g.userData.tick = dt => {
    T += dt;
    for (const W of L.waters || []) if (rnd() < dt * (0.25 + W.r * 0.35)) {   // une goutte tombe du plafond
      const R0 = rings.find(q => q.t >= 1); if (!R0) break;
      const a = rnd() * 6.28, d = Math.sqrt(rnd()) * W.r * 0.75; R0.t = 0; R0.max = R(0.25, 0.5) + W.r * 0.15; R0.rm.position.set(W.x + Math.cos(a) * d, W.y + 0.01, W.z + Math.sin(a) * d); R0.rm.visible = true;
      const pp = player.position; if (typeof caveDrip === 'function' && SND.ctx && SND.on && SND.ctx.state === 'running' && Math.hypot(pp.x - R0.rm.position.x, pp.z - R0.rm.position.z) < 9) caveDrip(0.4 + rnd() * 0.4);
    }
    for (const q of rings) if (q.t < 1) { q.t = Math.min(1, q.t + dt * 0.7); const sc = 0.05 + q.t * q.max; q.rm.scale.set(sc, 1, sc); q.rm.material.opacity = (1 - q.t) * 0.55; if (q.t >= 1) q.rm.visible = false; }
    for (const M of motes) { for (let i = 0; i < M.seed.length; i++) { const [x, h, z, ph, sp] = M.seed[i], y = (h + T * sp) % 6; M.pp[i * 3] = x + Math.sin(T * 0.3 + ph) * 0.15; M.pp[i * 3 + 1] = y; M.pp[i * 3 + 2] = z + Math.cos(T * 0.25 + ph) * 0.15; } M.pg.attributes.position.needsUpdate = true; }
    for (const b of bats) { const a = b.ph + T * b.sp, x = b.cx + Math.cos(a) * b.r * (1 + 0.3 * Math.sin(T * 0.7 + b.ph)), z = b.cz + Math.sin(a) * b.r, y = L.floor(b.cx, b.cz) + b.h + Math.sin(T * 2.3 + b.ph) * 0.3;
      b.bt.position.set(x, y, z); b.bt.rotation.y = -a + (b.sp > 0 ? 0 : Math.PI); const f = Math.sin(T * 22 + b.ph) * 0.9; b.wl.rotation.z = f; b.wr.rotation.z = -f; }
    for (let i = 0; i < lights.length; i++) if (lights[i].userData.base) lights[i].intensity = lights[i].userData.base * (0.88 + 0.12 * Math.sin(T * 1.3 + i * 2.1) * Math.sin(T * 0.7 + i));   // les cristaux palpitent
    { const pp = player.position; for (const q of L.rare) if (!q.seen && Math.hypot(pp.x - q.x, pp.z - q.z) < 3.2) { q.seen = true; caveNote(q.name); } }
    spark.opacity = 0.55 + 0.35 * Math.sin(T * 5.3) * Math.sin(T * 3.1);
    for (const f of anims) f(dt, T);
    updateStreamLight();
  };
  speleoFlush(g);
  rnd = save;
  return { g, L };
}

// ── entrée et sortie
function caveFadeEl() {
  if (CAVE.fade) return CAVE.fade;
  const d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity .35s;z-index:50';
  document.body.appendChild(d); return CAVE.fade = d;
}
function caveSwap(fn) { const f = caveFadeEl(); f.style.opacity = '1'; CAVE.busy = true; setTimeout(() => { fn(); setTimeout(() => { f.style.opacity = '0'; CAVE.busy = false; }, 120); }, 380); }
function enterCave(m, hole = -1) {
  if (!worldReady) return;
  caveSwap(() => {
    const { g, L } = buildCave(m); scene.add(g);
    const keep = new Set([player, hemi, sun, sun.target, g, homeLight]);
    CAVE.saved = { vis: scene.children.filter(o => !keep.has(o)).map(o => [o, o.visible]), stroll, cam: [camDistT, camPitchT], hFn: hAssetsFn };
    for (const [o] of CAVE.saved.vis) o.visible = false;
    if (stroll) setStroll(false);
    endActivity(); moveTo = null;
    CAVE.active = true; CAVE.m = m; CAVE.g = g; CAVE.L = L; CAVE.cool = 1.2;
    hAssetsFn = (x, z) => L.floor(x, z);
    let sx, sz, fx, fz;
    if (hole < 0) { sx = L.nodes[0].x - L.ix * 0.8; sz = L.nodes[0].z - L.iz * 0.8; fx = L.ix; fz = L.iz; }
    else { const h = L.holes[hole]; sx = h.x - h.dx * 2.2; sz = h.z - h.dz * 2.2; fx = -h.dx; fz = -h.dz; }   // on descend de l'aven dans sa galerie
    player.position.set(sx, L.floor(sx, sz), sz); player.userData.gy = player.position.y; player.rotation.y = Math.atan2(-fx, -fz);
    camTarget.copy(player.position); camDistT = Math.min(camDistT, 20); camPitchT = Math.max(camPitchT, 1.18);
  });
}
function exitCave(e) {
  const S = CAVE.saved;
  caveSwap(() => {
    scene.remove(CAVE.g); CAVE.g.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    for (const [o, v] of S.vis) o.visible = v;
    hAssetsFn = S.hFn; CAVE.active = false; CAVE.cool = 1.5;
    const o = e.out;
    player.position.set(o.x, height(o.x, o.z), o.z); player.userData.gy = player.position.y; player.rotation.y = Math.atan2(-o.dx, -o.dz);
    camTarget.copy(player.position); [camDistT, camPitchT] = S.cam; moveTo = null;
    if (S.stroll) setStroll(true);
    CAVE.m = CAVE.g = CAVE.L = CAVE.saved = null;
  });
}
function caveNote(txt) {   // petite étiquette de découverte, en haut de l'écran
  let b = CAVE.note; if (!b) { b = CAVE.note = document.createElement('div'); b.style.cssText = 'position:fixed;left:50%;top:70px;transform:translateX(-50%);z-index:40;padding:8px 16px;border-radius:18px;background:rgba(20,16,12,.72);color:#ffeccc;font:italic 600 14px Georgia,serif;pointer-events:none;opacity:0;transition:opacity .5s;backdrop-filter:blur(6px)'; document.body.appendChild(b); }
  b.textContent = '✦ ' + txt; b.style.opacity = '1'; clearTimeout(CAVE.noteT); CAVE.noteT = setTimeout(() => b.style.opacity = '0', 3500);
  if (typeof musDiscover === 'function' && SND.ctx) musDiscover();
}
// au pied d'un puits de lumière (ou au bord d'un aven, dehors) : on choisit de passer ou non
function caveAsk(label, fn) {
  if (!CAVE.ask) {
    const b = document.createElement('button'); b.id = 'caveAsk';
    b.style.cssText = 'position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:40;padding:10px 18px;border-radius:22px;border:1px solid rgba(255,236,190,.55);background:rgba(20,16,12,.78);color:#ffeccc;font:600 14px system-ui,sans-serif;cursor:pointer;backdrop-filter:blur(6px);box-shadow:0 4px 18px rgba(0,0,0,.35);transition:opacity .2s;opacity:0;pointer-events:none';
    b.addEventListener('click', e => { e.stopPropagation(); if (CAVE.askFn) { const f = CAVE.askFn; caveAsk(null); f(); } });
    b.addEventListener('pointerdown', e => e.stopPropagation());
    addEventListener('keydown', e => { if ((e.code === 'Enter' || e.code === 'NumpadEnter') && CAVE.askFn && e.target.tagName !== 'INPUT') { const f = CAVE.askFn; caveAsk(null); f(); e.preventDefault(); } });
    document.body.appendChild(b); CAVE.ask = b;
  }
  const b = CAVE.ask; CAVE.askFn = fn;
  if (label) { if (b.dataset.l !== label) { b.dataset.l = label; b.textContent = label + '  ⏎'; } b.style.opacity = '1'; b.style.pointerEvents = 'auto'; }
  else { b.style.opacity = '0'; b.style.pointerEvents = 'none'; }
}
function updateCave(dt) {
  if (ASSETS || CAVE.busy || (!worldReady && !CAVE.active)) { if (CAVE.askFn) caveAsk(null); return; }
  CAVE.cool = Math.max(0, CAVE.cool - dt);
  const px = player.position.x, pz = player.position.z;
  if (CAVE.active) {
    if (CAVE.g.userData.tick) CAVE.g.userData.tick(dt);
    let ask = null;
    if (CAVE.cool <= 0) for (const e of CAVE.L.exits) {
      const d = Math.hypot(px - e.x, pz - e.z);
      if (e.hole < 0 && d < 0.9) { caveAsk(null); exitCave(e); return; }          // la bouche : on ressort en marchant
      if (e.hole >= 0 && d < 1.6) ask = e;                                          // un puits de lumière : au choix
    }
    if (ask) caveAsk('↑ Remonter à la surface', () => exitCave(ask)); else if (CAVE.askFn) caveAsk(null);
    return;
  }
  let ask = null;
  if (CAVE.cool <= 0 && !sail.boat) for (const m of marksAround(px, pz)) {
    if (m.kind !== 'grotte' && m.kind !== 'mine') continue;
    const dx = px - m.x, dz = pz - m.z, c = Math.cos(m.ry), s = Math.sin(m.ry), lx = dx * c - dz * s, lz = dx * s + dz * c;
    if (!(stroll && !moveTo) && Math.abs(lx) < 1.1 && lz > -0.9 && lz < 0.5) { caveAsk(null); enterCave(m); return; }   // en balade automatique, on ne s'engouffre pas tout seul
    (m.holes || []).forEach((h, i) => { if (Math.hypot(px - h.x, pz - h.z) < 1.8) ask = [m, i]; });
  }
  if (ask) caveAsk('↓ Descendre dans l’aven', () => enterCave(ask[0], ask[1])); else if (CAVE.askFn) caveAsk(null);
}
// plan de la grotte sur la minicarte : les galeries se dévoilent au fil des pas (mémorisé pour la session)
function caveMinimap(cx, S) {
  const L = CAVE.L, VIEW = 56, k = S / VIEW, px = player.position.x, pz = player.position.z;
  if (!L.map) {   // grille d'1 m : 2 = sol, 1 = bord de paroi, 0 = roche
    const [x0, z0, x1, z1] = L.box, W = Math.ceil(x1 - x0), H = Math.ceil(z1 - z0), mask = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const d = L.sdf(x0 + i + 0.5, z0 + j + 0.5); mask[j * W + i] = d < -0.2 ? 2 : d < 0.9 ? 1 : 0; }
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c2 = cv.getContext('2d');
    L.map = { x0, z0, W, H, mask, seen: new Uint8Array(W * H), cv, c2, img: c2.createImageData(W, H) };
  }
  const Mp = L.map, R0 = 7; let dirty = false;
  const ci = Math.floor(px - Mp.x0), cj = Math.floor(pz - Mp.z0);
  for (let j = cj - R0; j <= cj + R0; j++) for (let i = ci - R0; i <= ci + R0; i++) {
    if (i < 0 || j < 0 || i >= Mp.W || j >= Mp.H || (i - ci) ** 2 + (j - cj) ** 2 > R0 * R0) continue;
    const q = j * Mp.W + i; if (Mp.seen[q] || !Mp.mask[q]) continue; Mp.seen[q] = 1; dirty = true;
    const fl = Mp.mask[q] === 2, o = q * 4; Mp.img.data[o] = fl ? 206 : 120; Mp.img.data[o + 1] = fl ? 190 : 100; Mp.img.data[o + 2] = fl ? 160 : 78; Mp.img.data[o + 3] = 255;
  }
  if (dirty) Mp.c2.putImageData(Mp.img, 0, 0);
  caveMapDraw(cx, S, px, pz, VIEW, false);
}
// dessin du plan : centré sur (ccx, ccz), VIEW mètres de côté ; big = grande carte (cadre entier, nom, marqueur du joueur)
function caveMapDraw(cx, S, ccx, ccz, VIEW, big) {
  const L = CAVE.L, Mp = L.map, k = S / VIEW, px = player.position.x, pz = player.position.z;
  cx.fillStyle = '#211d19'; cx.fillRect(0, 0, S, S);
  cx.imageSmoothingEnabled = true; cx.drawImage(Mp.cv, S / 2 + (Mp.x0 - ccx) * k, S / 2 + (Mp.z0 - ccz) * k, Mp.W * k, Mp.H * k);
  const seenAt = (x, z) => { const i = Math.floor(x - Mp.x0), j = Math.floor(z - Mp.z0); return i >= 0 && j >= 0 && i < Mp.W && j < Mp.H && Mp.seen[j * Mp.W + i]; };
  const sc = big ? 1.8 : 1;
  const dot = (x, z, col, r) => { const mx = S / 2 + (x - ccx) * k, mz = S / 2 + (z - ccz) * k; if (mx < 3 || mz < 3 || mx > S - 3 || mz > S - 3) return; cx.fillStyle = col; cx.beginPath(); cx.arc(mx, mz, r, 0, 7); cx.fill(); };
  if (L.river && big) { cx.strokeStyle = 'rgba(80,150,190,.8)'; cx.lineWidth = Math.max(2, L.river.w * 2 * k); cx.lineCap = 'round'; cx.beginPath(); let on = false;   // la rivière, là où on l'a vue
    for (const [x, z] of L.river.P) { const mx = S / 2 + (x - ccx) * k, mz = S / 2 + (z - ccz) * k; if (seenAt(x, z)) { if (on) cx.lineTo(mx, mz); else cx.moveTo(mx, mz); on = true; } else on = false; } cx.stroke(); }
  for (const e of L.exits) if (seenAt(e.x, e.z)) { dot(e.x, e.z, 'rgba(255,226,150,.35)', 7 * sc); dot(e.x, e.z, '#ffe08a', 3.2 * sc); }   // sorties : la lumière du jour
  if (L.pool && seenAt(L.pool.x, L.pool.z)) dot(L.pool.x, L.pool.z, '#3f8fa8', L.poolR * k);
  for (const q of L.rare || []) if (q.seen) { const mx = S / 2 + (q.x - ccx) * k, mz = S / 2 + (q.z - ccz) * k; cx.fillStyle = '#f2c14e'; cx.font = `bold ${big ? 18 : 11}px system-ui`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText('✦', mx, mz);
    if (big) { cx.font = 'italic 12px Georgia, serif'; cx.fillStyle = 'rgba(255,236,204,.85)'; cx.fillText(q.name, mx, mz + 15); } }
  if (big) {
    const mx = S / 2 + (px - ccx) * k, mz = S / 2 + (pz - ccz) * k;
    cx.save(); cx.translate(mx, mz); cx.rotate(-camYaw); cx.fillStyle = 'rgba(255,120,90,.25)'; cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(-18, -36); cx.lineTo(18, -36); cx.closePath(); cx.fill(); cx.restore();
    cx.fillStyle = '#e0563a'; cx.strokeStyle = '#fff8ec'; cx.lineWidth = 2.5; cx.beginPath(); cx.arc(mx, mz, 6, 0, 7); cx.fill(); cx.stroke();
    cx.fillStyle = 'rgba(255,236,204,.9)'; cx.font = 'bold 16px ui-rounded, system-ui'; cx.textAlign = 'left'; cx.textBaseline = 'top'; cx.fillText(CAVE.m.name, 16, 14);
    cx.font = '12px ui-rounded, system-ui'; cx.fillStyle = 'rgba(255,236,204,.6)'; const pc = Math.round(Mp.seen.reduce((a, v) => a + v, 0) / Math.max(1, Mp.mask.reduce((a, v) => a + (v ? 1 : 0), 0)) * 100); cx.fillText(pc + ' % exploré', 16, 34);
  }
  cx.textAlign = 'start'; cx.textBaseline = 'alphabetic';
}
// grande carte sous terre : tout le réseau tient dans le cadre
function caveBigMap(cx, S) {
  const L = CAVE.L; if (!L.map) caveMinimap(miniCtx, mini.width);
  const [x0, z0, x1, z1] = L.box, VIEW = Math.max(x1 - x0, z1 - z0) * 1.08;
  caveMapDraw(cx, S, (x0 + x1) / 2, (z0 + z1) / 2, VIEW, true);
}

// éclairage souterrain : on remplace le ciel et le soleil du moment
function caveLook(p) {
  return { ...p, sunInt: 0.02, sunCol: '#404858', sky: '#56627a', gnd: '#2a2420', hemiInt: 5, fog: '#05070a', fogD: 0.013, lantern: 9, rays: 0, bloom: Math.max(p.bloom || 0, 0.6),
    motes: { amount: 0.12, color: '#bfe8ff', size: 1, kind: 'dust' }, cloud: 0, exposure: Math.max(1.1, (p.exposure || 1) * 1.3) };
}
// débogage : toutes les sorties sont-elles reliées à pied ? (parcours en largeur sur une grille de 0,5 m)
function caveWalkCheck(m) {
  const L = caveLayout(m), [x0, z0, x1, z1] = L.box, S = 0.5, nx = Math.ceil((x1 - x0) / S), nz = Math.ceil((z1 - z0) / S), seen = new Uint8Array(nx * nz), ok = (i, j) => i >= 0 && j >= 0 && i < nx && j < nz && L.sdf(x0 + i * S, z0 + j * S) <= -0.3;
  const cell = (x, z) => [Math.round((x - x0) / S), Math.round((z - z0) / S)], st = cell(L.exits[0].x + L.ix * 1.5, L.exits[0].z + L.iz * 1.5), Q = [st]; seen[st[1] * nx + st[0]] = 1;
  while (Q.length) { const [i, j] = Q.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const p = i + a, q = j + b; if (ok(p, q) && !seen[q * nx + p]) { seen[q * nx + p] = 1; Q.push([p, q]); } } }
  return L.exits.map(e => { const [i, j] = cell(e.x, e.z); for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (seen[(j + b) * nx + i + a]) return true; return false; });
}
setTimeout(() => { if (window.canopee) Object.assign(window.canopee, { caveWalkCheck, cave: CAVE, enterCave: (m, h) => enterCave(m || [...markCache.values()].find(q => q && q.kind === 'grotte'), h), exitCave }); }, 0);
// ════════════════════════════════════════════════════════════════════
//  Souterrains : rivière souterraine et sa résurgence au pied de la falaise, mines abandonnées
//  (galeries boisées, rails, wagonnets, lanternes, filon d'or), et les bêtes qui vivent sous terre
//  (poissons pâles, salamandres, chauve-souris, chouette à l'entrée, ours en hibernation, rats des mines).
// ════════════════════════════════════════════════════════════════════

// ruban d'eau vive le long d'une polyligne [[x, y, z]] (repère du groupe parent), au matériau des ruisseaux
function waterRibbon(P0, w, foam = 0) {
  const P = [];
  for (let i = 0; i < P0.length; i++) {
    if (i) { const a = P0[i - 1], b = P0[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.9)); for (let k = 1; k < n; k++) { const t = k / n; P.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]); } }
    P.push(P0[i]);
  }
  const N = P.length; if (N < 2) return new THREE.Group();
  const pos = [], aw = [], ap = [], idx = []; let L = 0;
  for (let i = 0; i < N; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(N - 1, i + 1)], tx = b[0] - a[0], tz = b[2] - a[2], tl = Math.hypot(tx, tz) || 1, nx = -tz / tl, nz = tx / tl;
    if (i) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]);
    const sl = clamp((a[1] - b[1]) / tl * 1.2), ww = w * (0.85 + 0.3 * noise(L * 0.3, 5));
    for (const sd of [-1, 1]) { pos.push(P[i][0] + nx * ww * sd, P[i][1], P[i][2] + nz * ww * sd); aw.push(sd, L, sl, foam * (i < 3 ? 1 : 0.3)); ap.push(0); }
    if (i) { const q = (i - 1) * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(aw, 4)); g.setAttribute('aPool', new THREE.Float32BufferAttribute(ap, 1)); g.setIndex(idx);
  const me = new THREE.Mesh(g, streamMat()); me.renderOrder = 3; return me;
}

// dehors : le ruisseau qui sort de la grotte (repère local de la grotte), avec des pierres moussues sur les bords
function makeResurgence(m, g, k) {
  const c = Math.cos(m.ry || 0), s = Math.sin(m.ry || 0), loc = (x, z) => [(x - m.x) * c - (z - m.z) * s, (x - m.x) * s + (z - m.z) * c];
  const P = m.rp.map(([x, z]) => { const [lx, lz] = loc(x, z); return [lx, hR(x, z) - m.y + 0.07, lz]; });
  g.add(waterRibbon(P, 0.55, 0.3));
  for (let i = 1; i < P.length; i += 2) for (const sd of [-1, 1]) { if (rnd() < 0.4) continue;
    const a = P[i - 1], b = P[i], tx = b[0] - a[0], tz = b[2] - a[2], tl = Math.hypot(tx, tz) || 1, x = b[0] - tz / tl * sd * R(0.8, 1.2), z = b[2] + tx / tl * sd * R(0.8, 1.2), q = R(0.15, 0.35);
    stoneAt(k, 'round', true, x, b[1] - 0.1 - q * 0.3, z, q * 1.2, q * 0.7, q, 0, R(0, 6.28)); }
  g.userData.anim = () => updateStreamLight();
}

// ── mines abandonnées : décor des galeries
function buildMineDecor(g, L, lights) {
  const k = Kit(), wood = cMat('mineWood', '#6b4a2c', { proc: 'plank' }), dark = cMat('mineWoodD', '#4a3220'), iron = cMat('rail', '#57514c'), rust = cMat('rust', '#7a4a32'), ore = cMat('ore', '#5c5048', { proc: 'stone' });
  const goldM = new THREE.MeshLambertMaterial({ color: '#ffd35a', emissive: '#a87008', emissiveIntensity: 0.9 });
  const lampM = new THREE.MeshLambertMaterial({ color: '#ffcf80', emissive: '#ff9a30', emissiveIntensity: 2 });
  // boisage : deux montants et un chapeau tous les 3 m, quelques cadres effondrés
  let lamps = 0;
  for (const sg of L.segs) {
    const dx = sg.bx - sg.ax, dz = sg.bz - sg.az, len = Math.hypot(dx, dz); if (len < 0.5) continue;
    const ux = dx / len, uz = dz / len, px = -uz, pz = ux, hw = Math.max(0.7, sg.w - 0.3), ry = Math.atan2(px, pz);
    for (let d = 1.5; d < len; d += 3) {
      const cx = sg.ax + ux * d, cz = sg.az + uz * d; if (L.sdf(cx, cz) > -0.4) continue;
      const y = L.floor(cx, cz);
      if (rnd() < 0.1) {   // cadre effondré : le chapeau en travers du sol, un montant penché
        k.box(wood, 0.2, 0.2, hw * 2 + 0.3, cx + ux * 0.4, y + 0.12, cz + uz * 0.4, ry + 0.4, 0, 0.15);
        k.box(wood, 0.18, 2.2, 0.18, cx + px * hw, L.floor(cx + px * hw, cz + pz * hw) + 1.0, cz + pz * hw, ry, 0.5, 0);
        for (let i = 0; i < 4; i++) stoneAt(k, 'round', false, cx + R(-0.8, 0.8), y - 0.05, cz + R(-0.8, 0.8), R(0.2, 0.45), R(0.15, 0.3), R(0.2, 0.4), 0, R(0, 6.28));
        continue;
      }
      for (const sd of [-1, 1]) { const x = cx + px * hw * sd, z = cz + pz * hw * sd; k.box(wood, 0.18, 2.4, 0.18, x, L.floor(x, z) + 1.15, z, ry, 0, sd * 0.04); }
      k.box(dark, 0.22, 0.22, hw * 2 + 0.5, cx, y + 2.3, cz, ry);
      if (lamps < 9 && rnd() < 0.12) {   // lanterne accrochée au chapeau
        lamps++; k.box(iron, 0.02, 0.3, 0.02, cx, y + 2.05, cz); k.box(lampM, 0.14, 0.2, 0.14, cx, y + 1.85, cz);
        const lt = new THREE.PointLight(0xffb060, 5, 8, 1.5); lt.position.set(cx, y + 1.7, cz); lt.userData.base = 5; g.add(lt); lights.push(lt);
      }
    }
  }
  // voie ferrée : de la bouche jusqu'au fond, traverses tous les 0,6 m
  const R0 = L.route, rails = [];
  for (let i = 1; i < R0.length; i++) {
    const [ax, az] = R0[i - 1], [bx, bz] = R0[i], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / 0.6)), ux = (bx - ax) / (len || 1), uz = (bz - az) / (len || 1), px = -uz, pz = ux;
    for (let j = 0; j < n; j++) { const t = j / n, x = lerp(ax, bx, t), z = lerp(az, bz, t); rails.push({ x, z, ux, uz, px, pz, y: L.floor(x, z) }); }
  }
  for (let i = 0; i < rails.length; i++) {
    const r = rails[i]; k.box(dark, 0.95, 0.06, 0.16, r.x, r.y + 0.03, r.z, Math.atan2(r.ux, r.uz) + Math.PI / 2);
    if (i) { const q = rails[i - 1]; for (const sd of [-1, 1]) k.rod(iron, V(q.x + q.px * 0.32 * sd, q.y + 0.1, q.z + q.pz * 0.32 * sd), V(r.x + r.px * 0.32 * sd, r.y + 0.1, r.z + r.pz * 0.32 * sd), 0.03, 4); }
  }
  // wagonnets : sur les rails, un renversé avec son minerai répandu
  const nW = 2 + (rnd() * 2 | 0);
  for (let w = 0; w < nW && rails.length > 20; w++) {
    const r = rails[Math.floor(R(0.15, 0.85) * rails.length)], ry = Math.atan2(r.ux, r.uz), tip = w === 0;
    const sub = new THREE.Group(), kw = Kit(); sub.position.set(r.x, r.y, r.z); sub.rotation.y = ry;
    kw.box(rust, 0.75, 0.55, 1.05, 0, 0.55, 0); kw.box(cMat('cartIn', '#2a2320'), 0.62, 0.05, 0.92, 0, 0.8, 0);
    for (const [a, b] of [[-0.38, -0.32], [0.38, -0.32], [-0.38, 0.32], [0.38, 0.32]]) kw.cyl(iron, 0.15, 0.15, 0.06, a, 0.17, b, 10, 0, 0, Math.PI / 2);
    if (!tip) for (let i = 0; i < 6; i++) stoneAt(kw, 'round', false, R(-0.2, 0.2), 0.78, R(-0.3, 0.3), R(0.1, 0.18), 0.12, 0.15, 0, R(0, 6.28));
    kw.build(sub);
    if (tip) { sub.rotation.z = 1.45; sub.position.y += 0.3; sub.position.x += r.px * 0.6; sub.position.z += r.pz * 0.6;
      for (let i = 0; i < 9; i++) { const x = r.x + r.px * R(0.8, 1.8) + R(-0.4, 0.4), z = r.z + r.pz * R(0.8, 1.8) + R(-0.4, 0.4); stoneAt(k, 'round', false, x, L.floor(x, z) - 0.04, z, R(0.1, 0.2), 0.1, 0.15, 0, R(0, 6.28)); if (i < 3) k.box(goldM, 0.06, 0.04, 0.06, x, L.floor(x, z) + 0.1, z, R(0, 3)); } }
    g.add(sub);
  }
  // dans les chambres : tas de minerai, caisses, outils, éclats d'or dans la roche
  for (const n of L.nodes.slice(1)) {
    if (rnd() < 0.5) { const x = n.x + R(-0.6, 0.6), z = n.z + R(-0.6, 0.6), y = L.floor(x, z); for (let i = 0; i < 10; i++) stoneAt(k, 'round', false, x + R(-0.6, 0.6), y - 0.05 + i * 0.03, z + R(-0.6, 0.6), R(0.15, 0.3), R(0.1, 0.22), R(0.15, 0.3), 0, R(0, 6.28)); }
    if (rnd() < 0.4) { const a = R(0, 6.28), x = n.x + Math.cos(a) * n.r * 0.6, z = n.z + Math.sin(a) * n.r * 0.6, y = L.floor(x, z); k.box(wood, 0.55, 0.45, 0.45, x, y + 0.22, z, R(0, 3)); if (rnd() < 0.5) k.box(wood, 0.45, 0.35, 0.4, x, y + 0.62, z, R(0, 3)); }
    if (rnd() < 0.3) { const x = n.x + R(-1, 1), z = n.z + R(-1, 1), y = L.floor(x, z), a = R(0, 6.28); k.cyl(wood, 0.025, 0.025, 0.9, x, y + 0.04, z, 5, Math.PI / 2, a, 0); k.box(iron, 0.06, 0.06, 0.45, x + Math.sin(a) * 0.45, y + 0.05, z + Math.cos(a) * 0.45, a + Math.PI / 2); }   // pioche
    for (let i = 0; i < 3; i++) { const a = R(0, 6.28); let d = 0; while (d < n.r * 2 && L.sdf(n.x + Math.cos(a) * d, n.z + Math.sin(a) * d) < -0.05) d += 0.15;
      const x = n.x + Math.cos(a) * (d - 0.05), z = n.z + Math.sin(a) * (d - 0.05); k.box(goldM, R(0.05, 0.12), R(0.04, 0.09), R(0.05, 0.12), x, L.floor(x, z) + R(0.6, 1.8), z, R(0, 3), R(0, 3)); }
  }
  k.build(g, false);
}

// ── entrée de mine (dehors) : portail boisé dans la pente, rails qui sortent jusqu'au terril, wagonnet, panneau
function makeMine(m) {
  const g = new THREE.Group(), k = Kit(), wood = cMat('mineWood', '#6b4a2c', { proc: 'plank' }), dark = cMat('mineWoodD', '#4a3220'), iron = cMat('rail', '#57514c'), rust = cMat('rust', '#7a4a32');
  const blk = new THREE.MeshBasicMaterial({ color: 0x0b0908, fog: true });
  const mo = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.4), blk); mo.position.set(0, 1.1, 0.35); mo.rotation.y = Math.PI; g.add(mo);
  for (const sd of [-1, 1]) k.box(wood, 0.28, 2.8, 0.28, sd * 1.25, 1.3, 0.1);
  k.box(dark, 3.2, 0.32, 0.36, 0, 2.75, 0.1); k.box(wood, 3.0, 0.12, 1.4, 0, 3.0, 0.6, 0, 0.12);
  for (let i = 0; i < 7; i++) { const s = R(1, 1.7); stoneAt(k, 'round', true, R(-2.6, 2.6), R(2.2, 3.4), R(0.6, 2), s * 1.3, s, s, 0, R(0, 6.28)); }   // la pente au-dessus
  k.box(wood, 1.3, 0.5, 0.06, 1.9, 1.7, -0.3, 0.15, 0, -0.08); k.box(dark, 0.08, 1.7, 0.08, 1.9, 0.85, -0.25);   // panneau
  // rails qui sortent vers le terril
  const wy = (lx, lz) => { const c = Math.cos(m.ry), s = Math.sin(m.ry); return hR(m.x + lx * c + lz * s, m.z - lx * s + lz * c) - m.y; };
  let prev = null;
  for (let z = 0.5; z > -7; z -= 0.6) { const y = wy(0, z); k.box(dark, 0.95, 0.06, 0.16, 0, y + 0.03, z); if (prev !== null) for (const sd of [-1, 1]) k.rod(iron, V(sd * 0.32, prev[1] + 0.1, prev[0]), V(sd * 0.32, y + 0.1, z), 0.03, 4); prev = [z, y]; }
  { const sub = new THREE.Group(), kw = Kit(); sub.position.set(0, wy(0, -3.2), -3.2); kw.box(rust, 0.75, 0.55, 1.05, 0, 0.55, 0); for (const [a, b] of [[-0.38, -0.32], [0.38, -0.32], [-0.38, 0.32], [0.38, 0.32]]) kw.cyl(iron, 0.15, 0.15, 0.06, a, 0.17, b, 10, 0, 0, Math.PI / 2); for (let i = 0; i < 6; i++) stoneAt(kw, 'round', false, R(-0.2, 0.2), 0.78, R(-0.3, 0.3), R(0.1, 0.18), 0.12, 0.15, 0, R(0, 6.28)); kw.build(sub); g.add(sub); }
  for (let i = 0; i < 26; i++) { const a = R(0, 6.28), d = Math.sqrt(rnd()) * 2.4, x = 2.6 + Math.cos(a) * d, z = -6 + Math.sin(a) * d, q = R(0.15, 0.4) * (1.4 - d / 2.4); stoneAt(k, 'round', false, x, wy(x, z) - 0.05 + (2.4 - d) * 0.25, z, q, q * 0.7, q, 0, R(0, 6.28)); }   // terril
  k.build(g);
  g.userData.cols = [[-1.25, 0.1, 0.3], [1.25, 0.1, 0.3], [2.6, -6, 1.8], [0, -3.2, 0.7]];
  return g;
}

// ── bêtes souterraines
function caveAnimals(g, L, anims) {
  const lam = c => new THREE.MeshLambertMaterial({ color: c });
  const at = (x, z) => L.floor(x, z);
  // poissons pâles, aveugles : dans la vasque et dans la rivière
  const fishM = new THREE.MeshLambertMaterial({ color: '#e8e0d8', transparent: true, opacity: 0.85 });
  const fish = () => { const f = new THREE.Group(); f.add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4).scale(1, 0.6, 2.4), fishM)); const t = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.1, 4).rotateX(-Math.PI / 2), fishM); t.position.z = -0.2; f.add(t); g.add(f); return f; };
  if (L.pool) { const n = L.pool, y = at(n.x + L.poolR, n.z) - 0.2;
    for (let i = 0; i < 4; i++) { const f = fish(), r0 = R(0.6, L.poolR * 0.8), ph = R(0, 6.28), sp = R(0.25, 0.5) * (i % 2 ? 1 : -1);
      anims.push((dt, T) => { const a = ph + T * sp; f.position.set(n.x + Math.cos(a) * r0, y, n.z + Math.sin(a) * r0); f.rotation.y = -a + (sp > 0 ? 0 : Math.PI); f.children[1].rotation.y = Math.sin(T * 8 + ph) * 0.4; }); } }
  if (L.river) { const R0 = L.river; for (let i = 0; i < 4; i++) { const j = 2 + Math.floor(rnd() * (R0.P.length - 4)), [x, z] = R0.P[j], [x2, z2] = R0.P[j + 1], y = R0.ys[j] - 0.04, f = fish(), ph = R(0, 6.28), ry = Math.atan2(x - x2, z - z2);
    anims.push((dt, T) => { f.position.set(x + Math.sin(T * 0.7 + ph) * 0.15, y, z + Math.cos(T * 0.5 + ph) * 0.15); f.rotation.y = ry + Math.sin(T * 2 + ph) * 0.15; f.children[1].rotation.y = Math.sin(T * 10 + ph) * 0.5; }); } }   // tête au courant
  // salamandres : avancent par petites saccades près de l'eau et des parois humides
  const salM = lam('#e0772a'), spotM = lam('#2a201c');
  const nSal = (L.pool || L.river ? 3 : 1) + (rnd() * 2 | 0);
  for (let i = 0; i < nSal; i++) {
    const n = L.nodes[1 + Math.floor(rnd() * (L.nodes.length - 1))]; let x = n.x + R(-n.r, n.r) * 0.6, z = n.z + R(-n.r, n.r) * 0.6; if (L.sdf(x, z) > -0.4) { x = n.x; z = n.z; }
    const s = new THREE.Group(); s.add(new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 4).scale(1, 0.55, 2.6), salM));
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.18, 4).rotateX(-Math.PI / 2), salM); tail.position.z = -0.17; s.add(tail);
    for (let j = 0; j < 3; j++) { const sp = new THREE.Mesh(new THREE.SphereGeometry(0.018, 4, 3), spotM); sp.position.set(R(-0.02, 0.02), 0.022, R(-0.08, 0.08)); s.add(sp); }
    g.add(s); let hd = R(0, 6.28), go = 0, wait = R(0.5, 3);
    anims.push((dt, T) => {
      if ((wait -= dt) < 0) { if (go > 0) { go -= dt; const nx = x + Math.sin(hd) * dt * 0.25, nz = z + Math.cos(hd) * dt * 0.25; if (L.sdf(nx, nz) < -0.3) { x = nx; z = nz; } else hd += 2; tail.rotation.y = Math.sin(T * 12) * 0.5; } else { go = R(0.4, 1.4); wait = R(1, 5); hd += R(-1, 1); } }
      s.position.set(x, at(x, z) + 0.025, z); s.rotation.y = hd;
    });
  }
  // chouette perchée près de l'entrée (une grotte sur quatre) : elle cligne des yeux
  if (!L.mine && rnd() < 0.3) {
    const n0 = L.nodes[0], a = R(0, 6.28); let d = 0; while (d < 4 && L.sdf(n0.x + Math.cos(a) * d, n0.z + Math.sin(a) * d) < -0.3) d += 0.2;
    const x = n0.x + Math.cos(a) * (d - 0.3), z = n0.z + Math.sin(a) * (d - 0.3), y = at(x, z) + 0.9, o = new THREE.Group(), bm = lam('#8a6a48');
    o.add(new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6).scale(1, 1.35, 0.95), bm)); const hd = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), bm); hd.position.y = 0.26; o.add(hd);
    const eyeM = new THREE.MeshBasicMaterial({ color: '#ffcf40' }), eyes = []; for (const sd of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 4), eyeM); e.position.set(sd * 0.05, 0.28, 0.11); o.add(e); eyes.push(e); }
    o.position.set(x, y, z); o.rotation.y = Math.atan2(n0.x - x, n0.z - z); g.add(o);
    const perch = Kit(); stoneAt(perch, 'round', true, x, at(x, z) - 0.1, z, 0.45, 0.85, 0.45, 0, R(0, 6.28)); perch.build(g, false);
    anims.push((dt, T) => { const bl = (T % 4.3) < 0.12; for (const e of eyes) e.scale.y = bl ? 0.15 : 1; hd.rotation.y = Math.sin(T * 0.4) * 0.6 * (Math.sin(T * 0.13) > 0.5 ? 1 : 0); });
  }
  // ours brun en hibernation, roulé en boule dans une grande salle reculée (rare)
  if (!L.mine && rnd() < 0.2) {
    const n = L.nodes.filter(q => q.r > 4 && q !== L.pool && q !== L.nodes[0] && !q.hole).sort((a, b) => Math.hypot(b.x - L.ex, b.z - L.ez) - Math.hypot(a.x - L.ex, a.z - L.ez))[0];
    if (n) {
      const bm = lam('#4a3222'), b = new THREE.Group(), x = n.x + R(-1.5, 1.5), z = n.z + R(-1.5, 1.5), y = at(x, z);
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.75, 10, 8).scale(1.25, 0.72, 1), bm); body.position.y = 0.45; b.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6).scale(1, 0.85, 1.2), bm); head.position.set(0.75, 0.32, 0.35); b.add(head);
      const snout = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 4).scale(1, 0.8, 1.3), lam('#6a4a32')); snout.position.set(0.98, 0.26, 0.5); b.add(snout);
      for (const sd of [-1, 1]) { const ear = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 4), bm); ear.position.set(0.68, 0.58, 0.35 + sd * 0.17); b.add(ear); }
      b.position.set(x, y, z); b.rotation.y = R(0, 6.28); g.add(b);
      L.rare.push({ x, z, name: 'Un ours qui hiberne' });
      anims.push((dt, T) => { const br = Math.sin(T * 0.9); body.scale.y = 1 + br * 0.035; body.scale.x = 1 + br * 0.015; head.position.y = 0.32 + br * 0.015; });
    }
  }
  // rats des mines : filent le long des rails et s'arrêtent net
  if (L.mine) { const ratM = lam('#5a524c'), R0 = L.route;
    for (let i = 0; i < 4 && R0.length > 4; i++) {
      const r = new THREE.Group(); r.add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4).scale(1, 0.7, 1.8), ratM)); const t = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.004, 0.2, 4).rotateX(Math.PI / 2), ratM); t.position.z = -0.18; r.add(t); g.add(r);
      let u = R(0, R0.length - 1.01), dir = rnd() < 0.5 ? 1 : -1, wait = 0;
      anims.push((dt, T) => {
        if ((wait -= dt) < 0) { u += dir * dt * 1.6 / 3; if (u <= 0 || u >= R0.length - 1.01) dir = -dir; if (rnd() < dt * 0.6) wait = R(0.5, 2.5); }
        u = clamp(u, 0, R0.length - 1.01); const i0 = Math.floor(u), f = u - i0, [ax, az] = R0[i0], [bx, bz] = R0[i0 + 1], x = lerp(ax, bx, f) + 0.5, z = lerp(az, bz, f);
        r.position.set(x, at(x, z) + 0.04, z); r.rotation.y = Math.atan2((bx - ax) * dir, (bz - az) * dir);
      });
    } }
}
setTimeout(() => { if (window.canopee) Object.assign(window.canopee, { buildStoneBridge: (...a) => buildStoneBridge(...a), V: (x, y, z) => V(x, y, z), buildMark: m => buildMark(m) }); }, 0);
// ════════════════════════════════════════════════════════════════════
//  Post-traitement : étalonnage → dithering/palette → tilt-shift → upscale
// ════════════════════════════════════════════════════════════════════
const postScene = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; postScene.add(quad);
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const gradeMat = new THREE.ShaderMaterial({
  uniforms: {
    tCol: { value: null }, tDepth: { value: null }, res: { value: new THREE.Vector2() }, near: { value: 1 }, far: { value: 260 },
    exposure: { value: 1 }, contrast: { value: 1 }, saturation: { value: 1 }, shadowTint: { value: new THREE.Vector3() }, highTint: { value: new THREE.Vector3() },
    levels: { value: 0 }, dither: { value: 0 }, outline: { value: 0 }, pal: { value: Array.from({ length: 16 }, () => new THREE.Vector3()) }, palN: { value: 0 },
    bloom: { value: 0 },
    lantV: { value: new THREE.Vector3() }, lantC: { value: new THREE.Color(0, 0, 0) }, invProj: { value: new THREE.Matrix4() },
    tRays: { value: null }, pS: U.uPlayerS, rR: U.uRevealR, rays: { value: 0 }, rayCol: { value: new THREE.Color() },
  },
  vertexShader: VS,
  fragmentShader: /* glsl */`
    uniform sampler2D tCol, tDepth; uniform vec2 res; uniform float near, far;
    uniform float exposure, contrast, saturation, levels, dither, outline, bloom;
    uniform vec3 shadowTint, highTint; uniform vec3 pal[16]; uniform int palN;
    uniform vec3 lantV, lantC; uniform mat4 invProj;
    uniform sampler2D tRays; uniform vec3 rayCol; uniform float rays; uniform vec3 pS; uniform float rR;
    varying vec2 vUv;
    float lin(float d){ float z = d*2.-1.; return 2.*near*far/(far+near-z*(far-near)); }
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0., 1.); }
    vec3 toSRGB(vec3 c){ return mix(c*12.92, 1.055*pow(c, vec3(1./2.4))-0.055, step(0.0031308, c)); }
    const float B[16] = float[](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
    void main(){
      vec2 px = 1./res;
      vec3 c = texture2D(tCol, vUv).rgb;
      // contours : on assombrit le pixel s'il est devant un voisin nettement plus loin
      if (outline > 0.) {
        float d = lin(texture2D(tDepth, vUv).r);
        float e = 0.;
        e = max(e, lin(texture2D(tDepth, vUv+vec2(px.x,0)).r) - d);
        e = max(e, lin(texture2D(tDepth, vUv-vec2(px.x,0)).r) - d);
        e = max(e, lin(texture2D(tDepth, vUv+vec2(0,px.y)).r) - d);
        e = max(e, lin(texture2D(tDepth, vUv-vec2(0,px.y)).r) - d);
        float edge = smoothstep(0.02, 0.06, e / d) * smoothstep(rR * 0.7, rR * 1.1, length(gl_FragCoord.xy - pS.xy));
        c *= 1. - outline * edge * 0.5;
      }
      ivec2 ip = ivec2(mod(gl_FragCoord.xy, 4.));
      float bay = (B[ip.x + ip.y*4] + 0.5) / 16. - 0.5;
      // rayons de lumière (calculés en quart de résolution dans raysMat)
      if (rays > 0.) c += rayCol * texture2D(tRays, vUv).r * rays * 0.007;
      // lanterne : diffusion dans la brume le long du rayon de vue jusqu'à la surface (intégrale analytique d'une
      // source ponctuelle, atténuée) → halo qui s'arrête net derrière un tronc ou une feuille plus proche
      if (lantC.r > 0.) {
        float d = texture2D(tDepth, vUv).r;
        vec4 hv = invProj * vec4(vUv*2.-1., d*2.-1., 1.); vec3 P = hv.xyz / hv.w;
        float L = length(P); vec3 dir = P / L;
        float t0 = dot(lantV, dir), b = max(length(lantV - t0*dir), 0.24);
        float sc = (atan((L - t0)/b) + atan(t0/b)) / b * exp(-b*0.45);
        c += lantC * max(sc, 0.);
      }
      // halo doux sur les hautes lumières
      if (bloom > 0.) {
        vec3 s = vec3(0.);
        for (int i=0;i<8;i++){ float a = float(i)*0.785; s += max(texture2D(tCol, vUv + vec2(cos(a),sin(a))*px*3.).rgb - 0.9, 0.); }
        c += s/8. * bloom;
      }
      c = aces(c * exposure);
      c = toSRGB(c);
      float l = dot(c, vec3(.299,.587,.114));
      c += shadowTint * (1.-l)*(1.-l) + highTint * l*l;
      c = (c - 0.5) * contrast + 0.5;
      l = dot(c, vec3(.299,.587,.114));
      c = mix(vec3(l), c, saturation);
      if (palN > 0) {
        c += bay * dither * 0.16;
        float best = 1e9; vec3 bc = c;
        for (int i=0;i<16;i++){ if (i>=palN) break; vec3 d = (pal[i]-c)*vec3(.9,1.2,.7); float dd = dot(d,d); if (dd<best){best=dd;bc=pal[i];} }
        c = bc;
      } else if (levels > 0.) {
        c += bay * dither / levels;
        c = floor(c * levels + 0.5) / levels;
      }
      gl_FragColor = vec4(clamp(c,0.,1.), 1.);
    }`,
  depthTest: false, depthWrite: false,
});
// Rayons volumétriques : marche dans l'air sous la canopée en testant la shadow map (quart de résolution)
const raysMat = new THREE.ShaderMaterial({
  uniforms: {
    tDepth: { value: null }, tShadow: { value: null }, shadowMat: { value: new THREE.Matrix4() }, invPV: { value: new THREE.Matrix4() },
    camPos: { value: new THREE.Vector3() }, groundY: { value: 0 }, uTime: { value: 0 },
  },
  vertexShader: VS,
  fragmentShader: /* glsl */`
    uniform sampler2D tDepth, tShadow; uniform mat4 shadowMat, invPV; uniform vec3 camPos; uniform float groundY, uTime;
    varying vec2 vUv;
    #include <packing>
    float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
    float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
    float litAt(vec3 p){
      vec4 sc = shadowMat * vec4(p, 1.); sc.xyz /= sc.w;
      if (sc.x < 0. || sc.x > 1. || sc.y < 0. || sc.y > 1. || sc.z > 1.) return 1.;
      return step(sc.z - 0.003, unpackRGBAToDepth(texture2D(tShadow, sc.xy)));
    }
    const float B[16] = float[](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
    void main(){
      ivec2 ip = ivec2(mod(gl_FragCoord.xy, 4.));
      float bay = (B[ip.x + ip.y*4] + 0.5) / 16. - 0.5;
      float dz = texture2D(tDepth, vUv).r;
      vec4 wp4 = invPV * vec4(vUv*2.-1., dz*2.-1., 1.); vec3 wp = wp4.xyz / wp4.w;
      vec3 rd = wp - camPos; float L = length(rd); rd /= L;
      float yHi = groundY + 10., yLo = groundY - 3.;
      float t0 = rd.y < 0. ? max(0., (camPos.y - yHi) / -rd.y) : 0.;
      float t1 = rd.y < 0. ? min(L, (camPos.y - yLo) / -rd.y) : L;
      float acc = 0.;
      if (t1 > t0) {
        const int N = 18; float st = (t1 - t0) / float(N);
        for (int i = 0; i < N; i++) {
          vec3 q = camPos + rd * (t0 + (float(i) + bay + 0.5) * st);
          float dens = 0.04 + pow(vn(q.xz*0.22 + vec2(q.y*0.3, uTime*0.08)), 2.) * vn(q.xz*0.05 - uTime*0.02) * 2.8;
          acc += litAt(q) * dens * smoothstep(yHi, yHi - 4., q.y);
        }
        acc *= st;
      }
      gl_FragColor = vec4(acc, 0., 0., 1.);
    }`,
  depthTest: false, depthWrite: false,
});
const blurMat = new THREE.ShaderMaterial({
  uniforms: { t: { value: null }, dir: { value: new THREE.Vector2() }, res: { value: new THREE.Vector2() }, focus: { value: 0.45 }, band: { value: 0.22 }, maxR: { value: 4 } },
  vertexShader: VS,
  fragmentShader: /* glsl */`
    uniform sampler2D t; uniform vec2 dir, res; uniform float focus, band, maxR; varying vec2 vUv;
    void main(){
      float k = smoothstep(band, band + 0.32, abs(vUv.y - focus));
      float r = k * k * maxR;
      if (r < 0.15) { gl_FragColor = texture2D(t, vUv); return; }
      vec3 s = vec3(0.); float w = 0.;
      for (int i=-6;i<=6;i++){ float f = float(i)/6.; float g = exp(-f*f*2.); s += texture2D(t, vUv + dir*f*r/res).rgb*g; w += g; }
      gl_FragColor = vec4(s/w, 1.);
    }`,
  depthTest: false, depthWrite: false,
});
const finalMat = new THREE.ShaderMaterial({
  uniforms: { t: { value: null }, res: { value: new THREE.Vector2() }, off: { value: new THREE.Vector2() }, vig: { value: 0.3 } },
  vertexShader: VS,
  fragmentShader: /* glsl */`
    uniform sampler2D t; uniform vec2 res, off; uniform float vig; varying vec2 vUv;
    void main(){
      vec2 uv = vUv + off/res;
      uv = (floor(uv*res) + 0.5) / res;
      vec3 c = texture2D(t, uv).rgb;
      vec2 q = vUv - 0.5; c *= 1. - vig * dot(q,q) * 1.8;
      gl_FragColor = vec4(c, 1.);
    }`,
  depthTest: false, depthWrite: false,
});

const RTS = new Map();
function targets(w, h) {
  const k = w + 'x' + h; if (RTS.has(k)) return RTS.get(k);
  const opt = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  const sceneRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(w, h) });
  const T = { scene: sceneRT, a: new THREE.WebGLRenderTarget(w, h, opt), b: new THREE.WebGLRenderTarget(w, h, opt), c: new THREE.WebGLRenderTarget(w, h, opt),
    r: new THREE.WebGLRenderTarget(Math.max(16, w >> 2), Math.max(16, h >> 2), { ...opt, type: THREE.HalfFloatType }) };
  if (RTS.size > 12) { for (const v of RTS.values()) Object.values(v).forEach(r => r.dispose()); RTS.clear(); }
  RTS.set(k, T); return T;
}

// ════════════════════════════════════════════════════════════════════
//  Styles (presets)
// ════════════════════════════════════════════════════════════════════
const v3 = (a, b, c) => new THREE.Vector3(a, b, c);
const hexPal = (arr) => arr.map(h => { const c = new THREE.Color(h); c.convertLinearToSRGB(); return v3(c.r, c.g, c.b); });
const PRESETS = [
  { id: 'clairiere', name: 'Clairière', sunAz: 140, sunEl: 52, sunCol: '#fff0cf', sunInt: 3.4, sky: '#a4cdf5', gnd: '#6f8040', hemiInt: 1.7,
    fog: '#a9c3b0', fogD: 0, exposure: 0.92, contrast: 1.05, saturation: 0.95, shadowTint: v3(-0.03, 0.015, 0.045), highTint: v3(0.05, 0.035, -0.02),
    pixel: 1, levels: 0, dither: 0, outline: 0.8, tilt: 1, cloud: 0.3, wind: 1, bloom: 0, vig: 0.25,
    motes: { amount: 0.35, color: '#fff2b8', size: 1, kind: 'dust' }, lantern: 0, rays: 0.6 },
  { id: 'doree', name: 'Heure dorée', sunAz: 245, sunEl: 24, sunCol: '#ffb465', sunInt: 5.2, sky: '#8a9ee0', gnd: '#6a5034', hemiInt: 1.25,
    fog: '#e6b88a', fogD: 0.003, exposure: 1.05, contrast: 1.08, saturation: 1.2, shadowTint: v3(0.0, -0.01, 0.05), highTint: v3(0.08, 0.03, -0.05),
    pixel: 1, levels: 0, dither: 0, outline: 0.5, tilt: 1, cloud: 0, wind: 0.7, bloom: 0.6, vig: 0.35,
    motes: { amount: 0.4, color: '#ffd27a', size: 1, kind: 'dust' }, lantern: 0, rays: 0.45 },
  { id: 'brume', name: 'Brume du matin', sunAz: 100, sunEl: 28, sunCol: '#fff6e6', sunInt: 1.9, sky: '#d2e2ec', gnd: '#6f7d5a', hemiInt: 1.7,
    fog: '#cbdbd6', fogD: 0.0085, exposure: 1.05, contrast: 0.9, saturation: 0.82, shadowTint: v3(0.0, 0.02, 0.05), highTint: v3(0.03, 0.03, 0.02),
    pixel: 1, levels: 20, dither: 0.7, outline: 0.25, tilt: 1.25, cloud: 0, wind: 0.4, bloom: 0.3, vig: 0.2,
    motes: { amount: 0.25, color: '#ffffff', size: 1, kind: 'dust' }, lantern: 0, rays: 1.4 },
  { id: 'palette', name: 'Palette 16', sunAz: 140, sunEl: 48, sunCol: '#fff0cf', sunInt: 3.6, sky: '#9cc6ff', gnd: '#5a6a30', hemiInt: 1.2,
    fog: '#a9c3b0', fogD: 0, exposure: 1.05, contrast: 1.05, saturation: 1.1, shadowTint: v3(-0.02, 0.0, 0.05), highTint: v3(0.04, 0.03, -0.02),
    pixel: 1, levels: 0, dither: 1, outline: 0.7, tilt: 0.8, cloud: 0.3, wind: 1, bloom: 0, vig: 0.15,
    palette: hexPal(['#14181a', '#1f3328', '#2b4a2c', '#3c6a32', '#5a8c38', '#86b246', '#bcd862', '#eef2b0', '#f6efd8', '#c9ad7c', '#9a6c42', '#64432a', '#3c2a22', '#4f6f8a', '#8fb4c8', '#d8873c']),
    motes: { amount: 0.3, color: '#fff2b8', size: 1, kind: 'dust' }, lantern: 0, rays: 0.5 },
  { id: 'gouache', name: 'Gouache', sunAz: 160, sunEl: 60, sunCol: '#fff4dc', sunInt: 3.9, sky: '#8ed0ff', gnd: '#4c6a2a', hemiInt: 1.1,
    fog: '#a9c3b0', fogD: 0, exposure: 1.0, contrast: 1.18, saturation: 1.35, shadowTint: v3(-0.04, 0.02, 0.08), highTint: v3(0.06, 0.05, -0.04),
    pixel: 1, levels: 10, dither: 0.25, outline: 1, tilt: 0.7, cloud: 0.45, wind: 1, bloom: 0, vig: 0.3,
    motes: { amount: 0.1, color: '#ffffff', size: 1, kind: 'dust' }, lantern: 0, rays: 0.4 },
  { id: 'lanterne', name: 'Lanterne', sunAz: 300, sunEl: 35, sunCol: '#8fa8ff', sunInt: 1.1, sky: '#3a4f96', gnd: '#1c2028', hemiInt: 0.9,
    fog: '#17203a', fogD: 0.006, exposure: 1.3, contrast: 1.05, saturation: 0.95, shadowTint: v3(0.0, 0.01, 0.07), highTint: v3(0.07, 0.03, -0.03),
    pixel: 1, levels: 0, dither: 0, outline: 0.4, tilt: 1, cloud: 0, wind: 0.5, bloom: 1.0, vig: 0.5,
    motes: { amount: 0.6, color: '#d6ff6a', size: 1, kind: 'fireflies' }, lantern: 9, rays: 0.8 },
];
PRESETS.forEach(p => { p.reveal = 0.6; p.rays = 0.2; p.bump = 1.3; });
const BASE = PRESETS.map(p => structuredClone({ ...p, palette: undefined }));
let cur = PRESETS[0], planche = false;

// ── Cycle jour/nuit : images-clés d'éclairage interpolées selon l'heure
const DAY = [
  { h: 0,    sunCol: '#8fa8ff', sunInt: 1.0, sky: '#33468a', gnd: '#1a1e26', hemiInt: 0.85, fog: '#17203a', fogD: 0.006, exposure: 1.3,  shadowTint: [0, 0.01, 0.07],  highTint: [0.05, 0.03, -0.02], lantern: 9, bloom: 1.0, rays: 0.8, moteAmt: 0.6 },
  { h: 5.2,  sunCol: '#8fa8ff', sunInt: 0.5, sky: '#3a4a8a', gnd: '#20222a', hemiInt: 0.8,  fog: '#262c4a', fogD: 0.007, exposure: 1.3,  shadowTint: [0, 0.01, 0.07],  highTint: [0.05, 0.03, -0.02], lantern: 9, bloom: 0.8, rays: 0.6, moteAmt: 0.4 },
  { h: 6.0,  sunCol: '#ff9466', sunInt: 0.5, sky: '#8f8fca', gnd: '#4a4038', hemiInt: 0.95, fog: '#d6b8bc', fogD: 0.012, exposure: 1.2,  shadowTint: [0.02, -0.01, 0.07], highTint: [0.08, 0.02, -0.03], lantern: 5, bloom: 0.6, rays: 1.6, moteAmt: 0.3 },
  { h: 7.5,  sunCol: '#ffd8a6', sunInt: 2.8, sky: '#b4d0ec', gnd: '#5e6a46', hemiInt: 1.45, fog: '#cbdbd6', fogD: 0.006, exposure: 1.0,  shadowTint: [-0.01, 0.015, 0.05], highTint: [0.05, 0.03, -0.02], lantern: 0, bloom: 0.3, rays: 1.5, moteAmt: 0.4 },
  { h: 12,   sunCol: '#fff2d6', sunInt: 3.5, sky: '#a4cdf5', gnd: '#6f8040', hemiInt: 1.7,  fog: '#a9c3b0', fogD: 0.0,   exposure: 0.92, shadowTint: [-0.03, 0.015, 0.045], highTint: [0.05, 0.035, -0.02], lantern: 0, bloom: 0, rays: 0.6, moteAmt: 0.35 },
  { h: 16.5, sunCol: '#ffe6bc', sunInt: 3.6, sky: '#9cc2f0', gnd: '#6f7a40', hemiInt: 1.6,  fog: '#b8c6ae', fogD: 0.0,   exposure: 0.95, shadowTint: [-0.02, 0.01, 0.05], highTint: [0.06, 0.035, -0.03], lantern: 0, bloom: 0.1, rays: 0.8, moteAmt: 0.35 },
  { h: 18.6, sunCol: '#ffb062', sunInt: 5.0, sky: '#8a9ee0', gnd: '#6a5034', hemiInt: 1.25, fog: '#e6b88a', fogD: 0.003, exposure: 1.05, shadowTint: [0, -0.01, 0.05],  highTint: [0.08, 0.03, -0.05], lantern: 0, bloom: 0.6, rays: 1.3, moteAmt: 0.45 },
  { h: 19.8, sunCol: '#ff6a48', sunInt: 0.6, sky: '#5a5aa0', gnd: '#302830', hemiInt: 0.95, fog: '#4a3858', fogD: 0.005, exposure: 1.2,  shadowTint: [0.02, -0.01, 0.08], highTint: [0.08, 0.02, -0.03], lantern: 6, bloom: 0.8, rays: 0.5, moteAmt: 0.4 },
  { h: 20.6, sunCol: '#8fa8ff', sunInt: 0.5, sky: '#34447e', gnd: '#1c1f28', hemiInt: 0.8,  fog: '#1b2240', fogD: 0.006, exposure: 1.3,  shadowTint: [0, 0.01, 0.07],  highTint: [0.05, 0.03, -0.02], lantern: 9, bloom: 1.0, rays: 0.6, moteAmt: 0.5 },
  { h: 24,   sunCol: '#8fa8ff', sunInt: 1.0, sky: '#33468a', gnd: '#1a1e26', hemiInt: 0.85, fog: '#17203a', fogD: 0.006, exposure: 1.3,  shadowTint: [0, 0.01, 0.07],  highTint: [0.05, 0.03, -0.02], lantern: 9, bloom: 1.0, rays: 0.8, moteAmt: 0.6 },
];
const cycle = { on: false, run: true, hour: 9, minutes: 20, real: false };
const realHour = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; };
const _ca = new THREE.Color(), _cb = new THREE.Color();
function dayLight(h) {
  h = ((h % 24) + 24) % 24;
  let i = 0; while (DAY[i + 1].h < h) i++;
  const A = DAY[i], B = DAY[i + 1], t = smooth(0, 1, (h - A.h) / (B.h - A.h));
  const n = k => lerp(A[k], B[k], t);
  const c = k => '#' + _ca.set(A[k]).lerp(_cb.set(B[k]), t).getHexString();
  const v = k => v3(...A[k].map((x, j) => lerp(x, B[k][j], t)));
  const out = { sunCol: c('sunCol'), sunInt: n('sunInt'), sky: c('sky'), gnd: c('gnd'), hemiInt: n('hemiInt'), fog: c('fog'), fogD: n('fogD'),
    exposure: n('exposure'), shadowTint: v('shadowTint'), highTint: v('highTint'), lantern: n('lantern'), bloom: n('bloom'), rays: n('rays') };
  const night = h < 5.6 || h > 20.2;
  out.motes = night ? { amount: n('moteAmt'), color: '#d6ff6a', size: 1, kind: 'fireflies' } : { amount: n('moteAmt'), color: h < 9 || h > 17.5 ? '#ffd27a' : '#fff2b8', size: 1, kind: 'dust' };
  if (!night) { // soleil : lever à l'est 6h, coucher à l'ouest 20h
    const s = (h - 6) / 14; out.sunAz = 80 + s * 200; out.sunEl = Math.max(5, Math.sin(Math.PI * clamp(s)) * 62);
  } else {     // lune
    const m = ((h - 20.2 + 24) % 24) / 9.4; out.sunAz = 100 + m * 160; out.sunEl = Math.max(12, Math.sin(Math.PI * clamp(m)) * 52);
  }
  return out;
}
const withDay = p => cycle.on ? { ...p, ...dayLight(cycle.hour), fogD: Math.max(dayLight(cycle.hour).fogD, p.fogD * 0.35), rays: dayLight(cycle.hour).rays * ((p.rays ?? 1) / 0.6) * 0.6 } : p;

const sunDir = new THREE.Vector3();
function applyPreset(p) {
  const az = THREE.MathUtils.degToRad(p.sunAz), el = THREE.MathUtils.degToRad(p.sunEl);
  sunDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
  sun.color.set(p.sunCol); sun.intensity = p.sunInt;
  hemi.color.set(p.sky); hemi.groundColor.set(p.gnd); hemi.intensity = p.hemiInt;
  U.uSky.value.set(p.sky);
  scene.fog.color.set(p.fog); scene.fog.density = p.fogD;
  scene.background = scene.fog.color;
  U.uCloud.value = p.cloud; U.uWind.value = p.wind;
  winMat.emissiveIntensity = clamp((2.2 - p.sunInt) / 1.6) * 1.8;
  setLantern(p, povK);
  const G = gradeMat.uniforms;
  G.exposure.value = p.exposure; G.contrast.value = p.contrast; G.saturation.value = p.saturation;
  G.shadowTint.value.copy(p.shadowTint); G.highTint.value.copy(p.highTint);
  G.levels.value = p.levels; G.dither.value = p.dither; G.outline.value = p.outline; G.bloom.value = p.bloom;
  G.palN.value = p.palette ? p.palette.length : 0;
  if (p.palette) p.palette.forEach((c, i) => G.pal.value[i].copy(c));
  finalMat.uniforms.vig.value = p.vig;
  G.rays.value = p.rays || 0;
  U.uReveal.value = p.reveal ?? 0.55;
  U.uBump.value = p.bump ?? 0.9;
  G.rayCol.value.set(p.sunCol).multiplyScalar(p.sunInt);
}

// ════════════════════════════════════════════════════════════════════
//  Météo et saisons
//  · saisons : poids (printemps, été, automne, hiver) → uniforms U.uSeasW, lus par les shaders du feuillage,
//    des herbes, des fleurs et du sol ; leur effet est modulé par la saisonnalité locale (canal alpha de la
//    fenêtre d'eau, seasonAt) : rien sous les tropiques ni au désert, plein effet en forêt tempérée et en montagne.
//  · météo : un état (clair, voilé, nuageux, pluie, orage, neige, brouillard) choisi selon le climat local et
//    la saison ; les grandeurs (couverture, précipitations, brume, vent, orage) y glissent en ~20 s.
//    Pluie ou neige selon le froid local. Le sol se mouille, des flaques se forment ; la neige s'accumule.
// ════════════════════════════════════════════════════════════════════
const RW = (a, b) => a + (b - a) * Math.random();   // hasard propre à la météo (ne touche pas au générateur du monde)
const SEASONS = [{ n: 'Printemps', i: '🌸' }, { n: 'Été', i: '🌿' }, { n: 'Automne', i: '🍂' }, { n: 'Hiver', i: '❄️' }];
const SEAS_B = BIOMES.map(b => ({ foret: 0.85, pinede: 0.9, prairie: 0.75, marais: 0.75, savane: 0.05, tropic: 0, desert: 0, bambou: 0.45, automne: 0.85, lande: 0.85,
  taiga: 1, maquis: 0.3, steppe: 1, alpage: 0.95, clairiere: 0.8, badlands: 0.2, montagne: 1, mangrove: 0, littoral: 0.25 })[b.id] ?? 0.5);
function seasonAt(x, z, h) {
  const w = biomeW(x, z); let s = 0; for (let k = 0; k < NB; k++) s += w[k] * SEAS_B[k];
  return clamp(s + smooth(TREELINE - 4, SNOWLINE, h) * 0.5);
}
const season = { mode: 'auto', phase: 1.5, w: [0, 1, 0, 0] };
// 20 mars = début du printemps ; une saison ≈ 91 jours
function datePhase() { const d = new Date(), t0 = new Date(d.getFullYear(), 2, 20); return (((d - t0) / 864e5 / 91.31) % 4 + 4) % 4; }
// plein poids à ± 0,3 saison du milieu, fondu linéaire sur les bords (la somme vaut toujours 1)
const seasonWeights = ph => [0, 1, 2, 3].map(i => clamp(1 - (Math.abs(((ph - i - 0.5) % 4 + 6) % 4 - 2) - 0.3) / 0.4));
const SEASON_DAYS = 3;   // « au fil des jours » : une saison dure 3 jours du cycle
function updateSeason(dt) {
  if (season.mode === 'auto') season.phase = datePhase();
  else if (season.mode === 'defile') season.phase = (season.phase + dt / (cycle.minutes * 60 * SEASON_DAYS)) % 4;
  else season.phase = +season.mode + 0.5;
  season.w = seasonWeights(season.phase);
  U.uSeasW.value.set(...season.w);
}
const seasonIdx = () => season.w.indexOf(Math.max(...season.w));

const WX = {
  clair:      { n: 'Clair', i: '☀️', cloud: 0.15, over: 0, prec: 0, fog: 0, wind: 0.1, storm: 0 },
  voile:      { n: 'Voilé', i: '🌤', cloud: 0.4, over: 0.3, prec: 0, fog: 0, wind: 0.3, storm: 0 },
  nuageux:    { n: 'Nuageux', i: '☁️', cloud: 0.7, over: 0.7, prec: 0, fog: 0.1, wind: 0.5, storm: 0 },
  pluie:      { n: 'Pluie', i: '🌧', cloud: 0.8, over: 0.85, prec: 0.6, fog: 0.05, wind: 0.5, storm: 0 },
  orage:      { n: 'Orage', i: '⛈', cloud: 0.9, over: 1, prec: 1, fog: 0.1, wind: 1, storm: 1 },
  neige:      { n: 'Neige', i: '🌨', cloud: 0.7, over: 0.7, prec: 0.7, fog: 0.08, wind: 0.3, storm: 0, snow: 1 },
  brouillard: { n: 'Brouillard', i: '🌫', cloud: 0.3, over: 0.45, prec: 0, fog: 1, wind: 0, storm: 0 },
};
const WXK = ['cloud', 'over', 'prec', 'fog', 'wind', 'storm'];
const wx = { mode: 'auto', type: Math.random() < 0.6 ? 'clair' : 'voile', next: null, timer: RW(90, 200), cloud: 0.15, over: 0, prec: 0, fog: 0, wind: 0.1, storm: 0, snowF: 0,
  wet: 0, snowAcc: 0, rainK: 0, snowK: 0, snowy: 0, flash: 0, boltT: 6, fT: 9, envT: 0, labT: 0, loc: { seas: 0.8, hum: 0.5, h: 0, dry: 0, marsh: 0 } };
for (const k of WXK) wx[k] = WX[wx.type][k];

function nextWeather() {
  if (wx.next) { wx.type = wx.next; wx.next = null; wx.timer = wx.type === 'orage' ? RW(70, 150) : RW(120, 320); return; }
  const S = season.w, L = wx.loc, hum = L.hum, dry = L.dry;
  const wts = {
    clair: 1.2 + dry * 3 + S[1] * 0.8,
    voile: 1,
    nuageux: 0.7 + hum * 0.8 + S[3] * 0.4 + S[2] * 0.3,
    pluie: (hum * 1.5 + (S[0] + S[2]) * 0.4) * (1 - dry * 0.85),
    orage: (0.08 + hum * 0.5 * (S[1] + S[0] * 0.4)) * (1 - dry * 0.75),
    brouillard: (0.1 + (S[2] + S[3]) * 0.6) * hum + L.marsh * 0.6,
  };
  delete wts[wx.type];
  let tot = 0; for (const k in wts) tot += wts[k];
  let r = Math.random() * tot, pick = 'clair'; for (const k in wts) { r -= wts[k]; if (r <= 0) { pick = k; break; } }
  // pas d'orage dans un ciel bleu : on passe d'abord par un ciel chargé
  if ((pick === 'pluie' || pick === 'orage') && (wx.type === 'clair' || wx.type === 'voile')) { wx.next = pick; pick = 'nuageux'; wx.timer = RW(50, 90); }
  else wx.timer = pick === 'orage' ? RW(70, 150) : RW(120, 360);
  wx.type = pick;
}
function setWeatherMode(m) {
  wx.mode = m; if (m !== 'auto' && WX[m]) { wx.type = m; wx.next = null; }
  else if (m === 'auto') wx.timer = RW(90, 240);
  try { localStorage.setItem('lisiere.meteo', m); } catch (e) {}
  if (ASSETS) for (const k of WXK) wx[k] = WX[wx.type][k];
  wxLabel(true);
}
function setSeasonMode(m) {
  season.mode = m; if (m === 'defile') season.phase = datePhase();
  try { localStorage.setItem('lisiere.saison', m); } catch (e) {}
  updateSeason(0); wxLabel(true);
}

function updateWeather(dt, t) {
  updateSeason(dt);
  const px = ASSETS ? 0 : player.position.x, pz = ASSETS ? 0 : player.position.z;
  if (!ASSETS && (wx.envT -= dt) <= 0) {   // climat autour du joueur, une fois par seconde
    wx.envT = 1; const h = height(px, pz), w = biomeW(px, pz);
    wx.loc = { seas: seasonAt(px, pz, h), hum: bMix(px, pz, 'h'), h, dry: clamp((w[BI.desert] + w[BI.badlands] * 0.8 + w[BI.savane] * 0.4 + w[BI.steppe] * 0.3) * 1.2), marsh: w[BI.marais] + w[BI.mangrove] * 0.5 };
  }
  if (ASSETS) wx.loc = { seas: 0.9, hum: 0.5, h: 0, dry: 0, marsh: 0 };
  if (wx.mode === 'auto' && (wx.timer -= dt) <= 0) nextWeather();
  const T = WX[wx.type], k = ASSETS ? 1 : 1 - Math.exp(-dt / 20);
  for (const key of WXK) wx[key] += (T[key] - wx[key]) * k;
  wx.snowF += ((T.snow ? 1 : 0) - wx.snowF) * k;
  // pluie ou neige : froid local (saisonnalité × hiver, altitude, ou neige demandée)
  const S = season.w, L = wx.loc;
  const cold = L.seas * (S[3] + 0.3 * (S[0] + S[2])) + smooth(SNOWLINE - 8, SNOWLINE, L.h) + wx.snowF * 0.8;
  wx.snowy = smooth(0.45, 0.6, cold);
  wx.rainK = wx.prec * (1 - wx.snowy); wx.snowK = wx.prec * wx.snowy;
  // le sol se mouille vite sous la pluie et sèche lentement (plus vite au soleil) ; la neige tient puis fond
  if (ASSETS) { wx.wet = wx.rainK > 0.05 ? 0.9 : 0; wx.snowAcc = wx.snowK > 0.05 ? 1 : 0; }
  else {
    wx.wet = clamp(wx.wet + dt * (wx.rainK / 40 - (1 - wx.rainK) * (0.3 + (1 - wx.over) * 0.9) / 260));
    wx.snowAcc = clamp(wx.snowAcc + dt * (wx.snowK / 50 - (1 - wx.snowK) * (wx.snowy > 0.5 ? 1 / 1500 : 1 / 240)));
  }
  U.uRain.value = wx.rainK; U.uWet.value = wx.wet;
  U.uSnow.value = Math.max(S[3] * 0.85, wx.snowAcc); U.uSnowB.value = wx.snowF * 0.5;
  // éclairs : un double flash, le tonnerre suit avec un retard (distance)
  wx.fT += dt;
  if (wx.storm > 0.6 && !ASSETS && (wx.boltT -= dt) <= 0) {
    wx.boltT = RW(5, 18); wx.fT = 0;
    const delay = RW(0.5, 4.5); sndThunder(delay, wx.storm);
  }
  wx.flash = wx.fT < 1.2 ? Math.exp(-wx.fT * 20) + (wx.fT > 0.16 ? 0.7 * Math.exp(-(wx.fT - 0.16) * 13) : 0) : 0;
  updateWeatherSound(dt);
  wxLabel();
}

// ── le style courant, assombri et grisé par le temps qu'il fait
const _wc = new THREE.Color(), _wd = new THREE.Color();
const mixHex = (a, b, t) => '#' + _wc.set(a).lerp(_wd.set(b), clamp(t)).getHexString();
const greyOf = (hex, k = 1) => { _wc.set(hex); const l = (_wc.r * 0.3 + _wc.g * 0.59 + _wc.b * 0.11) * k; return '#' + _wd.setRGB(l, l * 1.02, l * 1.07).getHexString(); };
function withWeather(p) {
  const o = wx.over, f = wx.fog, fl = wx.flash, q = { ...p };
  q.sunInt = p.sunInt * Math.max(0.08, 1 - 0.75 * o - 0.3 * f);
  q.hemiInt = p.hemiInt * (1 + 0.12 * o) + fl * 2.5;
  q.sky = mixHex(p.sky, greyOf(p.sky, 0.95), o * 0.8);
  q.fog = mixHex(p.fog, greyOf(p.fog, 1.05), o * 0.65 + f * 0.6);
  q.fogD = Math.max(p.fogD, o * 0.002 + wx.rainK * 0.004 + wx.snowK * 0.006 + f * 0.026);
  q.saturation = p.saturation * (1 - 0.3 * o - 0.15 * f);
  q.contrast = p.contrast * (1 - 0.12 * o);
  q.cloud = Math.max(p.cloud, wx.cloud);
  q.rays = (p.rays || 0) * (1 - o * 0.9);
  q.bloom = p.bloom * (1 - 0.4 * o);
  q.wind = p.wind * (1 + Math.max(0, wx.wind - 0.1) * 1.8);
  q.motes = { ...p.motes, amount: p.motes.amount * (1 - Math.max(o * 0.75, wx.prec)) };
  q.exposure = p.exposure * (1 + fl * 1.8);
  if (fl > 0.01) q.sky = mixHex(q.sky, '#e8ecff', fl * 0.8);
  return q;
}

// ── précipitations : gouttes (segments) et flocons (points) dans une boîte qui suit la caméra,
//    ancrés au monde (modulo la boîte) pour ne pas glisser quand on marche
const PRECIP_N = 2600;
const PRECIP_VS = (snow) => /* glsl */`
  attribute vec4 seed; attribute float endp;
  uniform vec3 uC, uBox; uniform float uT, uAmt, uSpeed, uLen, uSize; uniform vec2 uWv;
  varying float vA;
  void main() {
    float sp = uSpeed * (0.75 + 0.5 * seed.w);
    float fall = fract(seed.z + uT * sp / uBox.y);
    vec2 b = seed.xy * uBox.xz;
    vec3 p = vec3(uC.x + mod(b.x - uC.x + uBox.x * 0.5, uBox.x) - uBox.x * 0.5, uC.y - 3. + uBox.y * (1. - fall), uC.z + mod(b.y - uC.z + uBox.z * 0.5, uBox.z) - uBox.z * 0.5);
    p.xz -= uWv * (1. - fall) * uBox.y / sp;
    ${snow ? 'p.x += sin(uT * 1.1 + seed.x * 50.) * 0.45; p.z += cos(uT * 0.9 + seed.y * 40.) * 0.45;' : 'p += vec3(-uWv.x, sp, -uWv.y) / sp * uLen * endp;'}
    vA = step(seed.w, uAmt) * smoothstep(0., 0.06, fall) * smoothstep(1., 0.92, fall);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
    ${snow ? 'gl_PointSize = uSize * (0.7 + 0.6 * seed.z);' : ''}
  }`;
const PRECIP_FS = (snow) => /* glsl */`
  uniform vec3 uCol; uniform float uAlpha; varying float vA;
  void main() {
    if (vA <= 0.) discard;
    ${snow ? 'vec2 d = gl_PointCoord - 0.5; if (dot(d, d) > 0.25) discard;' : ''}
    gl_FragColor = vec4(uCol, uAlpha * vA);
  }`;
function makePrecip(snow) {
  const per = snow ? 1 : 2, n = PRECIP_N * per, g = new THREE.BufferGeometry();
  const seed = new Float32Array(n * 4), endp = new Float32Array(n);
  for (let i = 0; i < PRECIP_N; i++) { const s = [Math.random(), Math.random(), Math.random(), Math.random()]; for (let e = 0; e < per; e++) { seed.set(s, (i * per + e) * 4); endp[i * per + e] = e; } }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 4)); g.setAttribute('endp', new THREE.BufferAttribute(endp, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uC: { value: new THREE.Vector3() }, uBox: { value: snow ? v3(46, 14, 46) : v3(46, 18, 46) }, uT: { value: 0 }, uAmt: { value: 0 }, uSpeed: { value: snow ? 1.3 : 15 },
      uLen: { value: 0.75 }, uSize: { value: 2 }, uWv: { value: new THREE.Vector2() }, uCol: { value: new THREE.Color() }, uAlpha: { value: snow ? 0.9 : 0.4 } },
    vertexShader: PRECIP_VS(snow), fragmentShader: PRECIP_FS(snow), transparent: true, depthWrite: false,
  });
  const o = snow ? new THREE.Points(g, mat) : new THREE.LineSegments(g, mat);
  o.frustumCulled = false; o.renderOrder = 5; o.visible = false; scene.add(o); return o;
}
const rainFx = makePrecip(false), snowFx = makePrecip(true);
const WIND_DIR = new THREE.Vector2(0.82, 0.35).normalize();
function updatePrecip(p, t) {
  const on = !ASSETS;
  rainFx.visible = on && wx.rainK > 0.01; snowFx.visible = on && wx.snowK > 0.01;
  if (!rainFx.visible && !snowFx.visible) return;
  // couleur : la lumière du ciel (les gouttes s'éclairent avec les éclairs)
  const lt = hemi.intensity * 0.22 + sun.intensity * 0.03;
  for (const [o, amt, k] of [[rainFx, wx.rainK, 1], [snowFx, wx.snowK, 6]]) {
    const u = o.material.uniforms;
    u.uC.value.copy(camTarget); u.uT.value = t; u.uAmt.value = amt;
    u.uWv.value.copy(WIND_DIR).multiplyScalar((o === snowFx ? 0.6 : 3) * (0.3 + wx.wind * 1.2));
    u.uCol.value.copy(hemi.color).lerp(_wc.setRGB(1, 1, 1), 0.5).multiplyScalar(Math.min(o === snowFx ? 3 : 1.6, lt * k));
    u.uSize.value = Math.max(1.5, Math.round(3 / p.pixel));
  }
}

// ── sons : averse (deux nappes de bruit), tonnerre (grondement filtré qui roule)
const WXS = { L: null };
function updateWeatherSound(dt) {
  if (!SND.ctx || !SND.on || SND.ctx.state !== 'running') return;
  const ctx = SND.ctx;
  if (!WXS.L) {
    const bed = (buf, type, f, q, type2, f2) => {
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * 3);
      const a = ctx.createBiquadFilter(); a.type = type; a.frequency.value = f; a.Q.value = q; s.connect(a);
      const b = ctx.createBiquadFilter(); b.type = type2; b.frequency.value = f2; a.connect(b);
      const g = ctx.createGain(); g.gain.value = 0; b.connect(g); g.connect(SND.amb); return { g, a };
    };
    WXS.L = { hiss: bed(SND.white, 'highpass', 900, 0.5, 'lowpass', 7000), body: bed(SND.pink, 'lowpass', 700, 0.4, 'peaking', 300) };
  }
  const now = ctx.currentTime, r = wx.rainK, inside = typeof homeAt === 'function' && !ASSETS && homeAt(player.position.x, player.position.z);
  const k = inside ? 0.35 : 1;   // à l'abri : la pluie tambourine au loin
  WXS.L.hiss.g.gain.setTargetAtTime(r * (0.11 + wx.storm * 0.06) * k, now, 1.2);
  WXS.L.hiss.a.frequency.setTargetAtTime(inside ? 2200 : 900, now, 0.5);
  WXS.L.body.g.gain.setTargetAtTime(r * r * 0.12 * k, now, 1.2);
  // quelques gouttes plus lourdes sur les feuilles
  if (r > 0.1 && Math.random() < dt * r * 14) { const t = now + 0.01, f = RW(2500, 6000); tone('sine', f, f * 0.6, t, 0.03, 0.006 * r * k, RW(-0.9, 0.9)); }
}
function sndThunder(delay, v) {
  if (!SND.ctx || !SND.on || SND.ctx.state !== 'running') return;
  const ctx = SND.ctx, t = ctx.currentTime + delay, near = smooth(2.5, 0.5, delay), vol = (0.25 + near * 0.35) * v;
  for (let i = 0; i < 2; i++) {   // deux grondements décalés qui roulent
    const s = ctx.createBufferSource(); s.buffer = SND.pink; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.7;
    const g = ctx.createGain(), t0 = t + i * RW(0.15, 0.6), d = RW(3, 5.5);
    f.frequency.setValueAtTime(near > 0.5 ? 1400 : 500, t0); f.frequency.exponentialRampToValueAtTime(70, t0 + d);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol * (i ? 0.7 : 1), t0 + 0.06 + (1 - near) * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    s.connect(f); f.connect(g); g.connect(SND.amb); s.start(t0, Math.random() * 3); s.stop(t0 + d + 0.1);
  }
  if (near > 0.3) {   // claquement sec quand l'éclair est tout proche
    const s = ctx.createBufferSource(); s.buffer = SND.white; const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1800;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol * 0.5 * near, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    s.connect(f); f.connect(g); g.connect(SND.amb); s.start(t); s.stop(t + 0.4);
  }
}

// ── meubles des intérieurs : pas de neige ni de sol mouillé sous un toit
const _indoor = new Map();
function indoorMat(m) {
  const o = m && PATCH_OPTS.get(m); if (!o || o.weather === false) return m;
  let v = _indoor.get(m); if (!v) { v = patch(m.clone(), { ...o, weather: false }); _indoor.set(m, v); } return v;
}
function indoorMats(g) { g.traverse(o => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(indoorMat) : indoorMat(o.material); }); }

// ── interface : choix de la saison et du temps, petite étiquette sous la carte
function wxName() {   // la pluie tombe en neige quand il fait froid
  if (wx.snowy > 0.5 && (wx.type === 'pluie' || wx.type === 'orage')) return { n: wx.type === 'orage' ? 'Tempête de neige' : 'Neige', i: '🌨' };
  return WX[wx.type];
}
function wxLabel(force) {
  const now = performance.now(); if (!force && now - wx.labT < 400) return; wx.labT = now;
  const S = SEASONS[seasonIdx()], W = wxName(), txt = `${S.i} ${S.n} · ${W.i} ${W.n}`;
  const el = document.getElementById('wxLabel'); if (el && el.textContent !== txt) el.textContent = txt;
  const bl = document.getElementById('biome'); if (el && bl) el.style.top = (bl.offsetTop + Math.max(bl.offsetHeight, 16) + 2) + 'px';   // sous le nom du lieu, même sur deux lignes
  const sm = document.getElementById('sumWx'); if (sm) sm.textContent = `${S.i} ${W.i}`;
}
{
  const ss = document.getElementById('seasSel'), ws = document.getElementById('wxSel');
  const q = new URLSearchParams(location.search);
  let sm = 'auto', wm = 'auto';
  try { sm = localStorage.getItem('lisiere.saison') || sm; wm = localStorage.getItem('lisiere.meteo') || wm; } catch (e) {}
  const SQ = { printemps: '0', ete: '1', 'été': '1', automne: '2', hiver: '3', defile: 'defile', auto: 'auto' };
  if (q.get('saison') && SQ[q.get('saison')]) sm = SQ[q.get('saison')];
  if (q.get('meteo') && (WX[q.get('meteo')] || q.get('meteo') === 'auto')) wm = q.get('meteo');
  if (ss) { ss.value = sm; if (ss.value !== sm) sm = ss.value = 'auto'; ss.onchange = () => setSeasonMode(ss.value); }
  if (ws) { ws.value = wm; if (ws.value !== wm) wm = ws.value = 'auto'; ws.onchange = () => setWeatherMode(ws.value); }
  season.mode = sm; if (sm === 'defile') season.phase = datePhase();
  updateSeason(0);
  if (wm !== 'auto') { wx.mode = wm; wx.type = wm; for (const k of WXK) wx[k] = WX[wm][k]; wx.snowF = WX[wm].snow ? 1 : 0; }
}
// ════════════════════════════════════════════════════════════════════
//  Caméra (snapping pixel-perfect) & ombres stables
// ════════════════════════════════════════════════════════════════════
let camYaw = 0.35, camYawT = 0.35, camDist = 34, camDistT = 34, camPitch = 0.78, camPitchT = 0.78;   // plus rasante, au ras du sol
let camFree = false;
const camTarget = new THREE.Vector3(), camFocus = new THREE.Vector3();
const _r = new THREE.Vector3(), _u = new THREE.Vector3();
// ── vue subjective (V) : la caméra passe dans les yeux du personnage ; glisser = regarder autour
const _eye = new THREE.Vector3(), _look = new THREE.Vector3(), _tg = new THREE.Vector3();
const povE = () => { const k = povK * povK * (3 - 2 * povK); return k; };
function eyeHeight() {
  const ch = player.userData.char; if (!ch) return 1.5;
  if (ch.eyeH === undefined) { const vis = ch.group.visible; ch.group.visible = true; const b = new THREE.Box3().setFromObject(ch.group); ch.group.visible = vis; ch.eyeH = b.isEmpty() ? 1.5 : clamp((b.max.y - player.position.y) * 0.9, 0.6, 2.4); }
  return ch.eyeH;
}
function povEye(out) {
  const p = player.position, moving = walkT > 0.05 && !sail.boat && !player.userData.swim;
  out.set(p.x, p.y + eyeHeight() * (sail.boat ? 0.78 : 1) + (moving ? Math.abs(Math.sin(walkT)) * 0.045 - 0.02 : 0), p.z);
  if (!sail.boat) out.y = Math.max(out.y, WL + 0.25);
  // un pas en avant des yeux, pour ne pas voir l'intérieur de la tête
  out.x -= Math.sin(camYaw) * 0.12; out.z -= Math.cos(camYaw) * 0.12;
  return out;
}
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(120, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
  uniforms: { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, sunD: { value: new THREE.Vector3(0, 1, 0) }, cloud: { value: 0.4 }, t: { value: 0 },
    stars: { value: 0 }, aur: { value: 0 }, metA: { value: new THREE.Vector3(0, 1, 0) }, metB: { value: new THREE.Vector3(0, 1, 0) }, metK: { value: 0 } },   // nuit : étoiles, aurore, étoile filante (voir 15c)
  vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform vec3 top, hor, sunC, sunD, metA, metB; uniform float cloud, t, stars, aur, metK; varying vec3 vD;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
    void main(){
      vec3 d = normalize(vD); float y = max(d.y, 0.);
      vec3 c = mix(hor, top, pow(smoothstep(0., 0.55, y), 0.8));
      // nuit : étoiles qui scintillent, aurore boréale en rideaux, étoile filante
      if (stars > 0.) {
        vec3 sp = d * 70., ce = floor(sp), fr = fract(sp) - 0.5; vec2 ck = ce.xy + ce.z * vec2(17.31, 41.7);
        float hs = h(ck), st = step(0.975, hs) * smoothstep(0.22, 0.0, length(fr - (vec3(h(ck + 3.1), h(ck + 7.7), h(ck + 5.3)) - 0.5) * 0.5));
        st *= 0.55 + 0.45 * sin(t * (1.5 + hs * 4.) + hs * 60.);
        c += vec3(0.85, 0.9, 1.) * st * stars * (0.5 + (hs - 0.975) * 30.) * smoothstep(0.02, 0.15, d.y);
      }
      if (aur > 0.) {
        float an = atan(d.z, d.x), x = an * 3. + n(vec2(an * 1.7, t * 0.02)) * 2.2;
        float cur = pow(n(vec2(x * 2.6, t * 0.05)), 1.8) * (0.6 + 0.4 * n(vec2(x * 14., y * 3. - t * 0.25)));
        float band = smoothstep(0.04, 0.16, y) * smoothstep(0.85, 0.35, y + n(vec2(x * 4., t * 0.04)) * 0.15);
        vec3 ac = mix(vec3(0.08, 1., 0.45), vec3(0.6, 0.2, 0.9), smoothstep(0.4, 0.8, y));
        c = mix(c, c * 0.55, aur * band * 0.5) + ac * cur * band * aur * 1.8;   // le ciel s'assombrit sous les rideaux
      }
      if (metK > 0.) {
        vec3 a = normalize(metA), b = normalize(metB), ab = b - a; float tt = clamp(dot(d - a, ab) / dot(ab, ab), 0., 1.);
        float dist = length(d - (a + ab * tt));
        c += vec3(1., 0.95, 0.85) * smoothstep(0.004, 0.0, dist) * tt * tt * metK;
      }
      float s = max(dot(d, normalize(sunD)), 0.);
      c += sunC * (pow(s, 900.) * 3. + pow(s, 24.) * 0.22 + pow(s, 4.) * 0.06);
      vec2 q = d.xz / (y + 0.12) * 1.6 + vec2(t * 0.012, t * 0.004);
      float k = n(q) * 0.55 + n(q * 2.1) * 0.3 + n(q * 4.3) * 0.15;
      float cl = smoothstep(0.62 - cloud * 0.22, 0.85, k) * smoothstep(0.02, 0.2, y) * (0.35 + cloud);
      c = mix(c, (mix(vec3(1.), sunC, 0.25) * (0.75 + 0.25 * s) + top * 0.15) * (1. - stars * 0.7), clamp(cl, 0., 0.85));   // nuages sombres la nuit
      c = mix(c, hor, smoothstep(0.08, -0.02, d.y));
      gl_FragColor = vec4(c, 1.);
    }` }));
skyDome.renderOrder = -10; skyDome.frustumCulled = false; skyDome.visible = false; scene.add(skyDome);
function setPov(on) {
  if (ASSETS || on === pov) return;
  pov = on; if (on) { povPitch = povPitchT = -0.06; if (camFree) follow(); }
  const b = document.getElementById('pov'); if (b) b.classList.toggle('on', on);
}
function placeCamera(lh) {
  const off = V(Math.sin(camYaw) * Math.cos(camPitch), Math.sin(camPitch), Math.cos(camYaw) * Math.cos(camPitch)).multiplyScalar(camDist);
  camera.position.copy(camTarget).add(off); if (!ASSETS) camera.position.y = Math.max(camera.position.y, height(camera.position.x, camera.position.z) + 1.2); camera.lookAt(camTarget); camera.updateMatrixWorld();
  if (povK > 0) {
    const k = povE(), cp = Math.cos(povPitch); povEye(_eye);
    _look.set(_eye.x - Math.sin(camYaw) * cp * 10, _eye.y + Math.sin(povPitch) * 10, _eye.z - Math.cos(camYaw) * cp * 10);
    _tg.copy(camTarget).lerp(_look, k);
    camera.position.lerp(_eye, k); camera.lookAt(_tg); camera.updateMatrixWorld();
    skyDome.position.copy(camera.position);
    // ombres : la zone couverte par la shadow map avance dans la direction du regard
    const tgt = _eye.clone().add(V(-Math.sin(camYaw), 0, -Math.cos(camYaw)).multiplyScalar(SH * 0.55)); tgt.y = player.position.y;
    const texel = 2 * SH / sun.shadow.mapSize.x;
    const lr = V(0, 1, 0).cross(sunDir).normalize(), lu = sunDir.clone().cross(lr).normalize();
    const a = tgt.dot(lr), b = tgt.dot(lu), c = tgt.dot(sunDir);
    tgt.copy(lr).multiplyScalar(Math.round(a / texel) * texel).addScaledVector(lu, Math.round(b / texel) * texel).addScaledVector(sunDir, c);
    sun.target.position.copy(tgt); sun.position.copy(tgt).addScaledVector(sunDir, 70);
    sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
    return [0, 0];
  }
  _r.setFromMatrixColumn(camera.matrixWorld, 0); _u.setFromMatrixColumn(camera.matrixWorld, 1);
  const wpp = 2 * camDist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / lh;
  const pr = camera.position.dot(_r), pu = camera.position.dot(_u);
  const sr = Math.round(pr / wpp) * wpp, su = Math.round(pu / wpp) * wpp;
  camera.position.addScaledVector(_r, sr - pr).addScaledVector(_u, su - pu); camera.updateMatrixWorld();
  // ombres : on cale la cible du soleil sur la grille de texels de la shadow map
  const fwd = V(Math.sin(camYaw), 0, Math.cos(camYaw)).multiplyScalar(-4);
  const tgt = camTarget.clone().add(fwd);
  const texel = 2 * SH / sun.shadow.mapSize.x;
  const lr = V(0, 1, 0).cross(sunDir).normalize(), lu = sunDir.clone().cross(lr).normalize();
  const a = tgt.dot(lr), b = tgt.dot(lu), c = tgt.dot(sunDir);
  tgt.copy(lr).multiplyScalar(Math.round(a / texel) * texel).addScaledVector(lu, Math.round(b / texel) * texel).addScaledVector(sunDir, c);
  sun.target.position.copy(tgt); sun.position.copy(tgt).addScaledVector(sunDir, 70);
  sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
  return [(pr - sr) / wpp, (pu - su) / wpp];
}

const _pp = new THREE.Vector3(), _pv = new THREE.Vector3();
function renderView(p, x, y, w, h, t) {
  if (CAVE.active) p = caveLook(p);   // sous terre
  else p = edgeLook(p, t);              // lisières : rivage, orée, crête, brume
  applyPreset(p);
  updateMotes(t, p); updatePrecip(p, t);
  const qk = ASSETS ? 1 : Q.scale;   // qualité adaptative : rendu interne un peu plus petit quand l'appareil peine
  const lw = Math.max(32, Math.round(w / p.pixel * qk)), lh = Math.max(32, Math.round(h / p.pixel * qk));
  const T = targets(lw, lh);
  const pk = povE();
  camera.aspect = w / h; camera.fov = lerp(28, povFov, pk); camera.near = pk > 0 ? lerp(1, 0.08, Math.min(1, pk * 3)) : 1; camera.far = lerp(440, 300, pk);   // imposteurs : on voit plus loin camera.updateProjectionMatrix();
  skyDome.visible = pk > 0 && !CAVE.active;
  if (pk > 0) {   // ciel dégradé, brume lointaine qui cache le bord du monde chargé
    scene.fog.density = lerp(scene.fog.density, Math.max(scene.fog.density, IMP.on && IMP.cells ? 0.0075 : 0.0145), pk);   // imposteurs : brume plus légère, on voit plus loin
  }
  updateNightSky(t);
  { // ciel dégradé : aussi utilisé par les reflets dans l'eau, même en vue de dessus
    const S = skyDome.material.uniforms; S.top.value.set(p.sky).lerp(scene.fog.color, 0.15); S.hor.value.copy(scene.fog.color);
    S.sunC.value.set(p.sunCol).multiplyScalar(Math.min(1.4, p.sunInt / 3)); S.sunD.value.copy(sunDir); S.cloud.value = p.cloud ?? 0.3; S.t.value = t;
  }
  const [ox, oy] = placeCamera(lh);
  if (pk > 0.5) U.uPlayerS.value.set(-999, -999, 0); else
  { // position écran du personnage (pixels de la cible basse résolution) pour la transparence
    const pp = _pp.copy(player.position); pp.y += 0.7;
    const vz = _pv.copy(pp).applyMatrix4(camera.matrixWorldInverse).z;
    pp.project(camera);
    U.uPlayerS.value.set((pp.x * 0.5 + 0.5) * lw, (pp.y * 0.5 + 0.5) * lh, -vz);
    U.uRevealR.value = 2.1 / (2 * camDist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / lh);
  }
  // la shadow map coûte cher : on la recalcule une image sur deux, sauf si le soleil ou le cadrage ont bougé
  const moved = _lastSun.distanceToSquared(sunDir) > 1e-7 || _lastTgt.distanceToSquared(sun.target.position) > 1e-6;
  // en vue subjective le cadrage bouge sans cesse : la shadow map n'est refaite qu'une image sur deux (décalage invisible à la marche)
  renderer.shadowMap.needsUpdate = planche || forceShadow || (moved && pk < 0.5) || (frameNo & 1) === 0;
  _lastSun.copy(sunDir); _lastTgt.copy(sun.target.position);
  renderReflection(lw, lh, t);   // avant la scène : l'eau lit ce reflet (et la shadow map se met à jour ici)
  renderer.setRenderTarget(T.scene); renderer.render(scene, camera);
  const G = gradeMat.uniforms;
  { // halo de la lanterne : position en repère caméra, plus discret de près en vue subjective
    lantern.getWorldPosition(_pp); G.lantV.value.copy(_pp).applyMatrix4(camera.matrixWorldInverse); G.invProj.value.copy(camera.projectionMatrixInverse);
    const k = lantSw.k * lantSw.flick * (1 - pk * 0.85) * (lantRig.visible || pk > 0.5 ? 1 : 0);
    G.lantC.value.setRGB(1.0, 0.66, 0.36).multiplyScalar(k * 0.016 * (1 + scene.fog.density * 60));
  }
  G.tCol.value = T.scene.texture; G.tDepth.value = T.scene.depthTexture; G.res.value.set(lw, lh);
  G.near.value = camera.near; G.far.value = camera.far;
  if (!sun.shadow.map || (!ASSETS && Q.noRays)) G.rays.value = 0;
  if (G.rays.value > 0) {
    const RU = raysMat.uniforms;
    RU.tDepth.value = T.scene.depthTexture; RU.tShadow.value = sun.shadow.map.texture; RU.shadowMat.value.copy(sun.shadow.matrix);
    RU.invPV.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    RU.camPos.value.copy(camera.position); RU.groundY.value = camTarget.y; RU.uTime.value = t;
    quad.material = raysMat; renderer.setRenderTarget(T.r); renderer.render(postScene, postCam);
    G.tRays.value = T.r.texture;
  }
  quad.material = gradeMat; renderer.setRenderTarget(T.a); renderer.render(postScene, postCam);
  let src = T.a;
  const tilt = p.tilt * (1 - pk);
  if (tilt > 0.02) {
    const B = blurMat.uniforms; B.res.value.set(lw, lh); B.maxR.value = 4.5 * tilt * 3 / p.pixel * qk; B.band.value = 0.2 / Math.max(0.6, tilt);
    quad.material = blurMat;
    B.t.value = T.a.texture; B.dir.value.set(1, 0); renderer.setRenderTarget(T.b); renderer.render(postScene, postCam);
    B.t.value = T.b.texture; B.dir.value.set(0, 1); renderer.setRenderTarget(T.c); renderer.render(postScene, postCam);
    src = T.c;
  }
  const F = finalMat.uniforms; F.t.value = src.texture; F.res.value.set(lw, lh); F.off.value.set(ox, oy);
  quad.material = finalMat;
  renderer.setRenderTarget(null);
  renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); renderer.setScissorTest(true);
  renderer.render(postScene, postCam);
}

// ════════════════════════════════════════════════════════════════════
//  Reflets dans l'eau : le monde est rendu une seconde fois depuis une caméra miroir (sous la surface),
//  dans une petite cible, avec le ciel en dégradé (couchant compris). Les herbes et fleurs n'y figurent pas
//  (couche 1). Plan de coupe oblique : rien de ce qui est sous l'eau n'apparaît dans le reflet.
//  Le rendu est sauté quand aucune eau n'est à l'écran, et coupé quand l'appareil peine.
// ════════════════════════════════════════════════════════════════════
const REFL = { rt: null, cam: new THREE.PerspectiveCamera(), seen: false, checkT: 0, k: 0, skip: new Set(), on: true };
camera.layers.enable(1); sun.shadow.camera.layers.enable(1);
const _rP = new THREE.Vector3(), _rD = new THREE.Vector3(), _rU = new THREE.Vector3(), _rPl = new THREE.Plane(), _rV4 = new THREE.Vector4(), _rQ = new THREE.Vector4(), _rN = new THREE.Vector3();
const _rRay = new THREE.Raycaster(), _rWP = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WL), _rHit = new THREE.Vector3(), _rNdc = new THREE.Vector2();
function waterOnScreen() {   // un échantillon de points de l'écran projetés sur le plan de l'eau : l'un d'eux est-il de l'eau ?
  for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) {
    _rNdc.set((i + 0.5) / 6 * 2 - 1, (j + 0.5) / 6 * 2 - 1); _rRay.setFromCamera(_rNdc, camera);
    if (!_rRay.ray.intersectPlane(_rWP, _rHit) || _rHit.distanceTo(camera.position) > 260) continue;
    if (height(_rHit.x, _rHit.z) < WL - 0.05) return true;
  }
  return false;
}
function renderReflection(lw, lh, t) {
  if (ASSETS || !waterMesh || CAVE.active) { U.uReflOn.value = 0; return; }
  if ((REFL.checkT -= 1) <= 0) { REFL.checkT = 20; REFL.seen = waterOnScreen(); }
  const want = REFL.on && REFL.seen && Q.level < 4;
  REFL.k = want ? Math.min(1, REFL.k + 0.05) : Math.max(0, REFL.k - 0.05);
  U.uReflOn.value = REFL.debug ? 2 : REFL.k;
  if (REFL.k <= 0) return;
  const rw = Math.max(64, Math.round(lw * 0.6)), rh = Math.max(64, Math.round(lh * 0.6));
  if (!REFL.rt || REFL.rt.width !== rw || REFL.rt.height !== rh) {
    if (REFL.rt) REFL.rt.dispose();
    REFL.rt = new THREE.WebGLRenderTarget(rw, rh, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  }
  // caméra miroir : position, regard et haut symétriques par rapport au plan de l'eau
  const C = REFL.cam; C.fov = camera.fov; C.aspect = camera.aspect; C.near = camera.near; C.far = Math.min(camera.far, 180); C.updateProjectionMatrix();   // au-delà, l'eau ne reflète plus que le ciel
  _rP.copy(camera.position); _rP.y = 2 * WL - _rP.y;
  _rD.set(0, 0, -1).applyQuaternion(camera.quaternion); _rD.y = -_rD.y;
  _rU.set(0, 1, 0).applyQuaternion(camera.quaternion); _rU.y = -_rU.y;
  C.position.copy(_rP); C.up.copy(_rU); C.lookAt(_rP.add(_rD)); C.updateMatrixWorld();
  U.uReflM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(C.projectionMatrix).multiply(C.matrixWorldInverse);
  // plan de coupe oblique (méthode d'Eric Lengyel, comme THREE.Reflector)
  _rPl.setFromNormalAndCoplanarPoint(_rN.set(0, 1, 0), _rHit.set(0, WL - 0.03, 0)).applyMatrix4(C.matrixWorldInverse);
  _rV4.set(_rPl.normal.x, _rPl.normal.y, _rPl.normal.z, _rPl.constant);
  const e = C.projectionMatrix.elements;
  _rQ.set((Math.sign(_rV4.x) + e[8]) / e[0], (Math.sign(_rV4.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
  _rV4.multiplyScalar(2 / _rV4.dot(_rQ));
  e[2] = _rV4.x; e[6] = _rV4.y; e[10] = _rV4.z + 1; e[14] = _rV4.w;
  C.projectionMatrixInverse.copy(C.projectionMatrix).invert();
  // le ciel dégradé (avec le soleil couchant) est toujours visible dans le reflet, même en vue de dessus
  const skyVis = skyDome.visible, skyPos = skyDome.position.clone();
  skyDome.visible = true; skyDome.position.copy(C.position);
  waterMesh.visible = false;
  const revS = U.uPlayerS.value.z; U.uPlayerS.value.z = 0;   // pas de transparence « devant le personnage » dans le reflet
  renderer.setRenderTarget(REFL.rt); renderer.render(scene, C);
  U.uPlayerS.value.z = revS;
  waterMesh.visible = true; skyDome.visible = skyVis; skyDome.position.copy(skyPos);
  U.tRefl.value = REFL.rt.texture;
}
setTimeout(() => { if (window.canopee) Object.assign(window.canopee, { refl: REFL, RV, waterY: (x, z) => waterY(x, z) }); }, 0);
// ════════════════════════════════════════════════════════════════════
//  Ciel de nuit : étoiles (par temps clair), étoiles filantes (plus nombreuses en été),
//  aurores boréales dans la taïga et en haute montagne (surtout l'hiver), lucioles les nuits d'été.
//  Le ciel n'est visible qu'en vue subjective et dans les reflets de l'eau ; l'aurore teinte aussi
//  doucement la lumière ambiante, pour qu'on la devine en vue de dessus.
// ════════════════════════════════════════════════════════════════════
const NIGHT = { aur: 0, ff: 1, met: null, metT: RW(6, 14), last: 0, forceAur: false, forceMet: false };
const _aurC = new THREE.Color(0.25, 1, 0.6);
function updateNightSky(t) {
  const dt = Math.min(0.1, Math.max(0, t - NIGHT.last)); NIGHT.last = t;
  const S = skyDome.material.uniforms;
  if (CAVE.active) { S.stars.value = S.aur.value = S.metK.value = 0; return; }   // sous terre
  const night = ASSETS ? 0 : clamp((winMat.emissiveIntensity - 0.3) / 1.2), clear = clamp(1 - wx.over * 1.1 - wx.prec - wx.fog * 0.8);
  S.stars.value = night * clear;
  // aurore : climat froid sous le personnage, plus forte l'hiver
  const w = ASSETS ? null : biomeW(player.position.x, player.position.z);
  const cold = w ? smooth(0.2, 0.6, w[BI.taiga] + w[BI.montagne] * 0.6 + w[BI.steppe] * 0.3) : 0;
  const aurT = NIGHT.forceAur ? 1 : night * clear * cold * (0.55 + season.w[3] * 0.45 + season.w[2] * 0.2);
  NIGHT.aur += (aurT - NIGHT.aur) * Math.min(1, dt * 0.3);
  S.aur.value = NIGHT.aur * (0.75 + 0.25 * Math.sin(t * 0.21) * Math.sin(t * 0.13 + 1));
  if (NIGHT.aur > 0.01) { hemi.color.lerp(_aurC, NIGHT.aur * 0.22); hemi.intensity *= 1 + NIGHT.aur * 0.25; }
  // étoile filante : une toutes les 5 à 25 s par nuit claire (bien plus souvent en été : les Perséides)
  if (!NIGHT.met && (NIGHT.forceMet || (S.stars.value > 0.4 && (NIGHT.metT -= dt) <= 0))) {
    NIGHT.forceMet = false; NIGHT.metT = RW(5, 25) / (1 + season.w[1] * 2);
    const az = RW(0, 6.283), el = RW(0.35, 0.85), da = RW(-0.5, 0.5) + (Math.random() < 0.5 ? 0 : Math.PI);
    const a = V(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    const dir = V(Math.cos(az + Math.PI / 2 + da), -RW(0.3, 0.7), Math.sin(az + Math.PI / 2 + da)).normalize();
    NIGHT.met = { a, dir, L: RW(0.25, 0.5), T: RW(0.5, 0.9), f: 0 };
  }
  if (NIGHT.met) {
    const m = NIGHT.met; m.f += dt / m.T;
    if (m.f >= 1) { NIGHT.met = null; S.metK.value = 0; }
    else {
      const head = m.a.clone().addScaledVector(m.dir, m.L * m.f), tail = m.a.clone().addScaledVector(m.dir, m.L * Math.max(0, m.f - 0.3));
      S.metA.value.copy(tail); S.metB.value.copy(head); S.metK.value = Math.sin(Math.PI * m.f) * 1.6 * S.stars.value;
    }
  }
  // lucioles : surtout les nuits d'été, au chaud, pas sous la neige ni au désert
  const warm = w ? 1 - clamp(w[BI.desert] + w[BI.montagne] * 0.7 + w[BI.taiga] * 0.5 + w[BI.steppe] * 0.4) : 1;
  NIGHT.ff = (0.15 + season.w[1] * 1.6 + season.w[0] * 0.5 + season.w[2] * 0.25) * warm * (1 - U.uSnow.value) * (1 - wx.prec);
}
setTimeout(() => { if (window.canopee) Object.assign(window.canopee, { night: NIGHT }); }, 0);
// ════════════════════════════════════════════════════════════════════
//  Lisières : les zones de transition (rivage, orée des bois, crête, brume des creux) ne sont pas de simples
//  frontières entre biomes. En y entrant, l'ambiance glisse doucement : lumière plus rasante, rayons entre
//  les troncs, brume qui s'épaissit, vent qui change de rythme, et quelques éléments qui n'apparaissent
//  que là (papillons à l'orée, oiseaux de mer au rivage, rapace et rafales sur la crête, nappes de brume).
//  Tout est lissé lentement : on ne voit pas de bascule, on sent que l'endroit a changé.
// ════════════════════════════════════════════════════════════════════
const EDGE = { k: { shore: 0, edge: 0, ridge: 0, mist: 0, border: 0 }, s: { shore: 0, edge: 0, ridge: 0, mist: 0, border: 0 }, senseT: 0, lastT: 0, fx: null, gust: 0, pair: null, P: null, Ps: null };
// signature de chaque biome quand on approche de sa frontière : ce qui « déborde » sur la zone de transition
// fx : flies (papillons, libellules), gulls, raptor, mist (nappes), dust (poussière), leaves (feuilles qui tombent)
// rays : rayons de lumière ; warm : teinte de l'air (-1 froid … 1 chaud) ; haze : voile ; wind / gust : force et nervosité du vent
const BEDGE = {
  foret:    { flies: 0.6, leaves: 0.2, rays: 0.9, warm: 0.2, wind: 0.8, mote: '#ffe9a0' },
  pinede:   { mist: 0.3, raptor: 0.2, rays: 0.7, haze: 0.3, wind: 1, gust: 0.3, mote: '#f3e7b8' },
  prairie:  { flies: 1, rays: 0.2, warm: 0.3, wind: 1.1, gust: 0.2, mote: '#fff3b0' },
  marais:   { mist: 1, flies: 0.5, haze: 0.5, wind: 0.5, mote: '#d8f0d0', fly: '#7fc8e8' },
  savane:   { dust: 0.8, raptor: 0.5, warm: 0.8, wind: 1.2, gust: 0.3, mote: '#f0c890' },
  tropic:   { mist: 0.5, flies: 0.7, rays: 0.8, warm: 0.3, wind: 0.6, mote: '#e8ffd0' },
  desert:   { dust: 1, warm: 1, haze: 0.3, wind: 1.3, gust: 0.6, mote: '#f2d29a' },
  bambou:   { mist: 0.4, rays: 1, wind: 0.9, mote: '#e6f5c0' },
  automne:  { leaves: 1, mist: 0.3, rays: 0.6, warm: 0.6, wind: 1, mote: '#ffc07a' },
  lande:    { mist: 0.6, raptor: 0.3, warm: -0.2, wind: 1.3, gust: 0.7, mote: '#e0dde8' },
  taiga:    { mist: 0.5, raptor: 0.3, warm: -0.5, wind: 1.1, gust: 0.3, mote: '#e8f0ff' },
  maquis:   { flies: 0.5, dust: 0.3, warm: 0.7, wind: 1.1, gust: 0.3, mote: '#f5e0a0' },
  steppe:   { dust: 0.4, raptor: 0.6, warm: -0.1, wind: 1.5, gust: 0.8, mote: '#e8e0c0' },
  alpage:   { flies: 0.8, raptor: 0.5, wind: 1.2, gust: 0.4, mote: '#fff8d0' },
  clairiere: { flies: 0.7, rays: 1, warm: 0.3, wind: 0.9, mote: '#fff2b8' },
  badlands: { dust: 0.9, raptor: 0.6, warm: 0.9, wind: 1.2, gust: 0.5, mote: '#f0a070' },
  montagne: { raptor: 1, mist: 0.3, warm: -0.3, wind: 1.4, gust: 0.8, mote: '#ffffff' },
  mangrove: { mist: 0.8, gulls: 0.3, flies: 0.3, warm: 0.2, wind: 0.6, mote: '#e0f0d8' },
  littoral: { gulls: 1, warm: 0.2, wind: 1.2, gust: 0.3, mote: '#ffffff' },
};
const BEDGE_KEYS = ['flies', 'gulls', 'raptor', 'mist', 'dust', 'leaves', 'rays', 'warm', 'haze', 'gust'];
function edgeProfile(a, b, wa, wb) {   // mélange des deux signatures, à parts égales au cœur de la transition
  const A = BEDGE[BIOMES[a].id] || {}, B = BEDGE[BIOMES[b].id] || {}, t = wb / (wa + wb || 1), P = {};
  for (const k of BEDGE_KEYS) P[k] = (A[k] || 0) * (1 - t) + (B[k] || 0) * t;
  P.wind = (A.wind ?? 1) * (1 - t) + (B.wind ?? 1) * t;
  P.mote = new THREE.Color(A.mote || '#fff2b8').lerp(new THREE.Color(B.mote || '#fff2b8'), t);
  P.fly = A.fly || B.fly || null;
  return P;
}
const EDGE_NAMES = { shore: 'Rivage', edge: 'Orée du bois', ridge: 'Crête', mist: 'Brume' };

// ce que le lieu est, autour du joueur (quelques fois par seconde)
function edgeSense() {
  const px = player.position.x, pz = player.position.z, h = height(px, pz), K = EDGE.k;
  // rivage : la terre ferme, avec de l'eau sur une partie de l'horizon proche (mer, lac ou rivière)
  let wet = 0, tot = 0, ring = 0;
  for (const r of [3, 7, 12]) for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r, hh = height(x, z); tot++; if (hh < WL - 0.05) wet++; if (r === 12) ring += hh; }
  ring /= 12;
  const wf = wet / tot, rv = riverAt(px, pz), bank = rv && rv.ws > WL + 0.03 && rv.fade > 0.3 ? smooth(9, 2, Math.max(0, rv.d - rv.w)) : 0;
  K.shore = h > WL - 0.1 ? Math.max(smooth(0.03, 0.2, wf) * (1 - smooth(0.55, 0.85, wf)), bank * 0.8) : 0;
  // orée : la densité des arbres change franchement d'un côté à l'autre
  const f0 = forestDensity(px, pz, h); let fmn = f0, fmx = f0;
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, x = px + Math.cos(a) * 10, z = pz + Math.sin(a) * 10, f = forestDensity(x, z); fmn = Math.min(fmn, f); fmx = Math.max(fmx, f); }
  K.edge = smooth(0.22, 0.5, fmx - fmn) * smooth(0.02, 0.15, fmx) * (h > WL ? 1 : 0);
  // crête : plus haut que tout ce qui l'entoure
  const rel = h - ring;
  K.ridge = smooth(1.2, 4.5, rel) * smooth(WL + 2, WL + 8, h);
  // brume : fonds de vallon, marais, bord des eaux calmes ; surtout à l'aube, un peu le soir et la nuit
  const w = biomeW(px, pz), hour = cycle.on ? cycle.hour : 12;
  const tod = cycle.on ? Math.max(smooth(4, 6, hour) * smooth(10, 7.5, hour), 0.55 * smooth(18.5, 21, hour), 0.55 * smooth(6, 4, hour)) : 0.35;
  K.mist = clamp(Math.max(smooth(0.8, 3.5, -rel) * 0.85, w[BI.marais] * 0.8, w[BI.mangrove] * 0.5, smooth(0.1, 0.4, wf) * 0.45 * (1 - (w[BI.littoral] || 0)))) * (0.35 + 0.65 * tod) * (1 + wx.wet * 0.4);
  // frontière entre deux biomes, quels qu'ils soient : les deux plus fortes influences sont proches
  let a = 0, b = 1; for (let i = 0; i < w.length; i++) { if (w[i] > w[a]) { b = a; a = i; } else if (i !== a && (w[i] > w[b] || b === a)) b = i; }
  if (a === b) b = (a + 1) % w.length;
  K.border = smooth(0.24, 0.44, w[b]) * (h > WL - 0.2 ? 1 : 0.4);
  EDGE.pair = [a, b]; EDGE.P = edgeProfile(a, b, w[a], w[b]);
  if (CAVE.active || sail.boat) { K.shore = sail.boat ? K.shore : 0; K.edge = K.ridge = K.mist = 0; K.border = sail.boat ? K.border * 0.5 : 0; }
}

// lumière et air de la zone : appelé à chaque image avant applyPreset
function edgeLook(p, t) {
  if (ASSETS || CAVE.active) return p;
  const dt = Math.min(0.1, Math.max(0, t - EDGE.lastT)); EDGE.lastT = t;
  if ((EDGE.senseT -= dt) <= 0) { EDGE.senseT = 0.4; edgeSense(); }
  for (const k in EDGE.s) EDGE.s[k] += (EDGE.k[k] - EDGE.s[k]) * Math.min(1, dt * 0.35);   // glissement lent
  if (EDGE.P) { if (!EDGE.Ps) EDGE.Ps = { ...EDGE.P, mote: EDGE.P.mote.clone() };
    const Ps = EDGE.Ps, u = Math.min(1, dt * 0.3); for (const k of [...BEDGE_KEYS, 'wind']) Ps[k] += (EDGE.P[k] - Ps[k]) * u; Ps.mote.lerp(EDGE.P.mote, u); Ps.fly = EDGE.P.fly; }
  const { shore, edge, ridge, mist, border } = EDGE.s, day = clamp((p.sunInt - 0.6) / 1.5), P = EDGE.Ps || {}, Bd = border;
  if (shore + edge + ridge + mist + border < 0.01) return p;
  const q = { ...p };
  // lumière rasante : le soleil descend un peu sur la crête et le rivage (ombres longues), et à l'orée pour glisser entre les troncs
  q.sunEl = Math.max(6, p.sunEl - (ridge * 16 + shore * 9 + edge * 10 + Bd * 7) * day);   // toute frontière : lumière un peu plus rasante
  q.sunInt = p.sunInt * (1 + ridge * 0.1 + shore * 0.05 - mist * 0.25);
  q.rays = (p.rays || 0) + (edge * 0.4 + mist * 0.3 + shore * 0.1 + Bd * ((P.rays || 0) * 0.35 + (P.mist || 0) * 0.15)) * day;
  q.contrast = p.contrast + ridge * 0.06 - mist * 0.07;
  q.saturation = p.saturation + shore * 0.05 - mist * 0.12;
  q.exposure = p.exposure * (1 + shore * 0.05 + mist * 0.04);
  q.vig = Math.max(0, (p.vig || 0) - ridge * 0.1 + edge * 0.06);
  // l'air : clair et lointain sur la crête, voile de sel au rivage, brume blanche dans les creux
  const fogC = new THREE.Color(p.fog);
  if (shore > 0.01) fogC.lerp(new THREE.Color(p.sky), shore * 0.3);
  if (mist > 0.01) fogC.lerp(new THREE.Color('#dfe3e2'), mist * 0.55);
  if (Bd > 0.01 && P.warm) fogC.lerp(new THREE.Color(P.warm > 0 ? '#f0cf9c' : '#c6d4e6'), Math.abs(P.warm) * 0.22 * Bd);   // l'air prend la couleur de la frontière
  q.fog = '#' + fogC.getHexString();
  q.fogD = Math.max(0, (p.fogD || 0) * (1 - ridge * 0.6) + mist * 0.011 + shore * 0.002 + Bd * ((P.haze || 0) * 0.005 + (P.mist || 0) * 0.004 + (P.dust || 0) * 0.003));
  // vent : rafales vives sur la crête, presque calme dans la brume, au rythme des vagues au rivage
  q.wind = (p.wind ?? 1) * (1 + ridge * (0.6 + 0.5 * EDGE.gust) + shore * 0.25 * Math.sin(t * 0.9) - mist * 0.5) * (1 + Bd * ((P.wind ?? 1) - 1 + (P.gust || 0) * 0.5 * EDGE.gust));
  // poussières : pollen doré à l'orée, embruns au rivage ; rien dans la brume
  if (p.motes && p.motes.kind === 'dust') q.motes = { ...p.motes, amount: p.motes.amount * (1 - mist * 0.8) + edge * 0.5 * day + shore * 0.15 + Bd * 0.35 * day,
    color: Bd > Math.max(edge, shore) && P.mote ? '#' + P.mote.getHexString() : edge > shore ? '#ffe9a0' : p.motes.color };
  return q;
}

// éléments propres aux zones : papillons, oiseaux de mer, rapace, nappes de brume (éphémères, autour du joueur)
function edgeFx() {
  if (EDGE.fx) return EDGE.fx;
  const g = new THREE.Group(); scene.add(g);
  const wingG = new THREE.BufferGeometry(); wingG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.06, 0.5, 0, 0.05, 0, 0, 0.1, 0.5, 0, 0.05, 0.42, 0, 0.16, 0, 0, 0.1], 3)); wingG.computeVertexNormals();
  const mkBird = (col, sc) => { const b = new THREE.Group(), m = new THREE.MeshLambertMaterial({ color: col, side: THREE.DoubleSide }), l = new THREE.Mesh(wingG, m), r = new THREE.Mesh(wingG, m); r.scale.x = -1; b.add(l, r, new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4).scale(1, 0.8, 2.4), m)); b.scale.setScalar(sc); b.visible = false; g.add(b); return { b, l, r, ph: R(0, 6.28), rad: R(6, 14), sp: R(0.25, 0.45) * (rnd() < 0.5 ? -1 : 1), hh: R(7, 12) }; };
  const flyG = new THREE.PlaneGeometry(0.16, 0.12).translate(0.08, 0, 0).rotateX(-Math.PI / 2);
  const COLS = ['#f6d24a', '#ffffff', '#f19a3e', '#9fc6ff', '#e7a3d8'];
  const flies = []; for (let i = 0; i < 9; i++) { const b = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: COLS[i % COLS.length], side: THREE.DoubleSide, transparent: true }), l = new THREE.Mesh(flyG, m), r = new THREE.Mesh(flyG, m); r.scale.x = -1; b.add(l, r); b.visible = false; g.add(b); flies.push({ b, l, r, m, ph: R(0, 6.28), ox: R(-9, 9), oz: R(-9, 9) }); }
  const wispM = new THREE.MeshBasicMaterial({ map: glowTex(), color: 0xf2f4f2, transparent: true, opacity: 0, depthWrite: false });
  const wisps = []; for (let i = 0; i < 10; i++) { const me = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), wispM); const s = R(7, 14); me.scale.set(s, 1, s * R(0.5, 0.8)); me.rotation.y = R(0, 3); me.renderOrder = 6; me.visible = false; g.add(me); wisps.push({ me, ox: R(-22, 22), oz: R(-22, 22), h: R(0.4, 1.4) }); }
  const dustM = new THREE.MeshBasicMaterial({ map: glowTex(), color: 0xd9b07a, transparent: true, opacity: 0, depthWrite: false });
  const dusts = []; for (let i = 0; i < 7; i++) { const me = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), dustM); const s = R(4, 8); me.scale.set(s, 1, s * 0.5); me.renderOrder = 6; me.visible = false; g.add(me); dusts.push({ me, ox: R(-20, 20), oz: R(-20, 20), h: R(0.2, 0.9), sp: R(1.5, 3) }); }
  const leafG = new THREE.PlaneGeometry(0.14, 0.1), LC = ['#d2622a', '#e8a23a', '#b8442a', '#c98a2a'];
  const leaves = []; for (let i = 0; i < 16; i++) { const me = new THREE.Mesh(leafG, new THREE.MeshLambertMaterial({ color: LC[i % 4], side: THREE.DoubleSide })); me.visible = false; g.add(me); leaves.push({ me, ox: R(-10, 10), oz: R(-10, 10), y: R(0, 7), ph: R(0, 6.28) }); }
  return EDGE.fx = { g, dusts, dustM, leaves, gulls: [0, 1, 2, 3].map(() => mkBird(0xf4f2ec, 1)), raptor: mkBird(0x3a2a20, 2.2), flies, wisps, wispM };
}
function updateEdgeFx(dt, t) {
  if (ASSETS) return;
  const F = edgeFx(), S = EDGE.s, p = player.position, under = CAVE.active;
  F.g.visible = !under;
  if (under) return;
  // rafales de crête : une marche aléatoire rapide
  EDGE.gust += ((Math.sin(t * 1.7) * Math.sin(t * 0.63 + 1) > 0.2 ? 1 : 0) - EDGE.gust) * Math.min(1, dt * 2.5);
  const day = clamp((sun.intensity - 0.6) / 1.5);
  const bird = (o, on, cx, cz, base) => {
    o.b.visible = on > 0.15; if (!o.b.visible) return;
    const a = o.ph + t * o.sp, x = cx + Math.cos(a) * o.rad, z = cz + Math.sin(a) * o.rad;
    o.b.position.set(x, base + o.hh + Math.sin(t * 0.7 + o.ph) * 0.8, z); o.b.rotation.y = -a + (o.sp > 0 ? Math.PI : 0);
    const f = Math.sin(t * (o.b.scale.x > 1.5 ? 2.5 : 6) + o.ph) * 0.5 * (Math.sin(t * 0.4 + o.ph) > 0.3 ? 0.2 : 1); o.l.rotation.z = f; o.r.rotation.z = -f;   // vol plané par moments
  };
  const gy = height(p.x, p.z), P = EDGE.Ps || {}, Bd = S.border;
  const W = { gulls: Math.max(S.shore, Bd * (P.gulls || 0)), raptor: Math.max(S.ridge, Bd * (P.raptor || 0)), flies: Math.max(S.edge, Bd * (P.flies || 0)),
    mist: Math.max(S.mist, Bd * (P.mist || 0) * 0.8), dust: Bd * (P.dust || 0), leaves: Math.max(S.edge * 0.3 * ((P.leaves || 0) > 0.5 ? 1 : 0), Bd * (P.leaves || 0)) };
  F.gulls.forEach(o => bird(o, W.gulls * day, p.x + 4, p.z - 3, Math.max(gy, WL)));
  bird(F.raptor, W.raptor * day, p.x - 6, p.z + 4, gy + 6);
  // papillons à l'orée, au ras des herbes
  for (const f of F.flies) {
    f.b.visible = W.flies * day > 0.2; if (P.fly && f.m.userData.c0 === undefined) f.m.userData.c0 = f.m.color.getHex();
    if (f.m.userData.c0 !== undefined) f.m.color.set(P.fly && Bd > S.edge ? P.fly : f.m.userData.c0); if (!f.b.visible) continue;
    const x = p.x + f.ox + Math.sin(t * 0.37 + f.ph) * 2.5, z = p.z + f.oz + Math.cos(t * 0.29 + f.ph * 1.3) * 2.5;
    if (Math.hypot(x - p.x, z - p.z) > 11) { f.ox = -f.ox * 0.8; f.oz = -f.oz * 0.8; }
    f.b.position.set(x, height(x, z) + 0.5 + Math.abs(Math.sin(t * 1.3 + f.ph)) * 0.6, z); f.b.rotation.y = t * 0.6 + f.ph;
    const w = Math.sin(t * 16 + f.ph) * 1.1; f.l.rotation.z = w; f.r.rotation.z = -w; f.m.opacity = smooth(0.2, 0.5, W.flies * day);
  }
  // nappes de brume qui dérivent lentement au ras du sol
  F.wispM.opacity = W.mist * 0.32;
  for (const w of F.wisps) {
    w.me.visible = W.mist > 0.05; if (!w.me.visible) continue;
    w.ox += dt * 0.35; if (w.ox > 24) w.ox -= 48;
    const x = p.x + w.ox, z = p.z + w.oz; w.me.position.set(x, height(x, z) + w.h, z);
  }
  edgeFx2(F, W, dt, t, p);
}
// poussière qui file au ras du sol, feuilles qui tombent en tournoyant (appelé depuis updateEdgeFx)
function edgeFx2(F, W, dt, t, p) {
  F.dustM.opacity = W.dust * 0.28;
  for (const d of F.dusts) { d.me.visible = W.dust > 0.05; if (!d.me.visible) continue; d.ox += dt * d.sp * (0.6 + EDGE.gust); if (d.ox > 22) { d.ox -= 44; d.oz = R(-20, 20); } const x = p.x + d.ox, z = p.z + d.oz; d.me.position.set(x, height(x, z) + d.h, z); }
  for (const l of F.leaves) { l.me.visible = W.leaves > 0.15; if (!l.me.visible) continue;
    l.y -= dt * 0.7; if (l.y < 0) { l.y = R(5, 8); l.ox = R(-10, 10); l.oz = R(-10, 10); }
    const x = p.x + l.ox + Math.sin(t * 1.3 + l.ph) * 0.8, z = p.z + l.oz + Math.cos(t * 0.9 + l.ph) * 0.5; l.me.position.set(x, height(x, z) + l.y + 0.05, z); l.me.rotation.set(t * 2 + l.ph, t * 1.3, Math.sin(t * 3 + l.ph)); }
}
// nom de la zone, s'il domine franchement (affiché sous la minicarte)
function edgeName() {
  let best = null, bv = 0.6; for (const k in EDGE.s) if (k !== 'border' && EDGE.s[k] > bv) { bv = EDGE.s[k]; best = k; }
  if (best) return EDGE_NAMES[best];
  if (EDGE.s.border > 0.7 && EDGE.pair) return 'Lisière · ' + BIOMES[EDGE.pair[0]].name + ' / ' + BIOMES[EDGE.pair[1]].name;
  return null;
}
setTimeout(() => { if (window.canopee) { window.canopee.edge = EDGE; window.canopee.edgeSense = edgeSense; } }, 0);
// ════════════════════════════════════════════════════════════════════
//  Déplacements
// ════════════════════════════════════════════════════════════════════
const keys = new Set();
let moveTo = null, walkT = 0, stroll = false, strollDir = -1, avoidSide = 1, avoidT = 0, steerX = 0, steerZ = 0;
addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') return; keys.add(e.code); if (e.code.startsWith('Arrow')) e.preventDefault(); });
addEventListener('keyup', e => keys.delete(e.code));
canvas.addEventListener('wheel', e => { if (pov) { povFov = clamp(povFov * (1 + e.deltaY * 0.0008), 38, 85); e.preventDefault(); return; } camDistT = clamp(camDistT * (1 + e.deltaY * 0.001), 18, 75); e.preventDefault(); }, { passive: false });
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
// ── caméra : glisser = tourner autour du personnage (gauche/droite) et l'incliner (haut/bas) · pincer = zoom
const ptrs = new Map();
let drag = null, pinch0 = 0;
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => {
  if (planche) return;
  canvas.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 1) drag = { x0: e.clientX, y0: e.clientY, moved: false, orbit: e.button === 2 || e.shiftKey || e.altKey };
  else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); if (drag) drag.moved = true; }
});
canvas.addEventListener('pointermove', e => {
  const pp = ptrs.get(e.pointerId); if (!pp || !drag) return;
  const dx = e.clientX - pp.x, dy = e.clientY - pp.y;
  if (ptrs.size === 2) {
    // deux doigts : pincer pour zoomer, glisser pour orbiter
    pp.x = e.clientX; pp.y = e.clientY;
    const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch0 > 0) { if (pov) povFov = clamp(povFov * pinch0 / d, 38, 85); else camDistT = clamp(camDistT * pinch0 / d, 14, 80); } pinch0 = d;
    if (pov) { camYawT += dx * 0.0045; povPitchT = clamp(povPitchT + dy * 0.0035, -1.2, 1.2); }
    else { camYawT -= dx * 0.004; camPitchT = clamp(camPitchT + dy * 0.003, 0.18, 1.45); }
    return;
  }
  pp.x = e.clientX; pp.y = e.clientY;
  if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5) return;
  drag.moved = true; canvas.style.cursor = 'grabbing';
  if (pov) { camYawT += dx * 0.005; povPitchT = clamp(povPitchT + dy * 0.004, -1.2, 1.2); }   // on « attrape » le paysage
  else { camYawT -= dx * 0.006; camPitchT = clamp(camPitchT + dy * 0.004, 0.18, 1.45); strollCamUser = 8; }
});
addEventListener('keydown', e => { if (e.code === 'KeyV' && e.target.tagName !== 'INPUT' && !e.repeat) setPov(!pov); });
{ const b = document.getElementById('pov'); if (b) b.onclick = () => setPov(!pov); }
function endPtr(e) {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId);
  if (ptrs.size === 0) {
    if (drag && !drag.moved && e.button === 0) {
      ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects(groundMeshes, false)[0];
      if (hit && !sail.boat && !sleepS) { moveTo = hit.point.clone(); moveQueue = []; follow(); if (stroll) setStroll(false); }
    }
    drag = null; canvas.style.cursor = '';
  }
}
canvas.addEventListener('pointerup', endPtr);
canvas.addEventListener('pointercancel', endPtr);
function follow() { camFree = false; showFollow(); }
function showFollow() { const b = document.getElementById('follow'); if (b) b.style.display = camFree ? '' : 'none'; }
const jump = { y: 0, v: 0 };
function doJump() { if (jump.y === 0 && !sail.boat && !player.userData.swim) jump.v = 5.2; }
addEventListener('keydown', e => { if (e.code === 'Space' && e.target.tagName !== 'INPUT') { follow(); doJump(); e.preventDefault(); } });
{ const jb = document.getElementById('jumpBtn'); if (jb) { if (matchMedia('(pointer:coarse)').matches) jb.style.display = ''; jb.onpointerdown = e => { e.preventDefault(); doJump(); }; } }
function blocked(x, z) {
  if (CAVE.active) return CAVE.L.sdf(x, z) > -0.3;   // dans une grotte : les parois
  for (const h of homes) if (Math.abs(x - h.x) < 4.2 && Math.abs(z - h.z) < 4.2) { const [lx, lz] = homeLocal(h, x, z); if (homeBlocked(h, lx, lz)) return true; }
  if (onBridge(x, z) !== null) return false;
  const fx = Math.floor(x / 4), fz = Math.floor(z / 4);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const l = treeGrid.get(gk(fx + i, fz + j)); if (!l) continue;
    for (const t of l) if (Math.hypot(t.x - x, t.z - z) < t.r + 0.3) return true;
  }
  return false;
}
// garde-corps des ponts : on ne franchit pas la ligne des rambardes (sauf en nageant dessous)
const RAIL = 0.92;
function railHit(px, pz, nx, nz) {
  for (const br of bridges) {
    if (br.norail) continue;
    const a0 = (px - br.a.x) * br.dir.x + (pz - br.a.z) * br.dir.z, a1 = (nx - br.a.x) * br.dir.x + (nz - br.a.z) * br.dir.z, L = br.half * 2;
    if (Math.max(a0, a1) < -0.2 || Math.min(a0, a1) > L + 0.2) continue;
    const c0 = Math.abs((px - br.a.x) * br.side.x + (pz - br.a.z) * br.side.z), c1 = Math.abs((nx - br.a.x) * br.side.x + (nz - br.a.z) * br.side.z);
    if ((c0 < RAIL) === (c1 < RAIL)) continue;
    const t = clamp(((a0 + a1) / 2) / L), y = player.userData.gy ?? player.position.y;
    if (br.deckY(t) - y < 1.3) return true;   // à hauteur du tablier : la rambarde arrête ; bien plus bas : on passe dessous
  }
  return false;
}
const SWIM = WL - 0.55;   // en eau profonde, le personnage nage (corps immergé)
const swimY = (x, z) => waterY(x, z) - 0.55;   // dans une rivière de montagne, on nage à sa surface
// ── navigation : monter à bord, barrer, débarquer
const sail = { boat: null, speed: 0, turn: 0, wakeT: 0 };
const wakeRings = [];
const wakeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false, fog: false });
const boatBtn = document.getElementById('boatBtn'), homeBtn = document.getElementById('homeBtn');
if (homeBtn) homeBtn.onclick = () => doHomeAction(homeAction());
function nearestBoat(r = 3.2) { let best = null, bd = r; for (const b of boats) { const d = Math.hypot(b.position.x - player.position.x, b.position.z - player.position.z); if (d < bd) { bd = d; best = b; } } return best; }
function landNear(x, z, rMax = 9) {
  for (let r = 1.5; r <= rMax; r += 0.75) for (let a = 0; a < 6.28; a += 0.4) { const tx = x + Math.cos(a) * r, tz = z + Math.sin(a) * r; if (height(tx, tz) > WL + 0.12 && !blocked(tx, tz)) return [tx, tz]; }
  return null;
}
function toggleBoat() {
  if (sail.boat) {   // débarquer
    const b = sail.boat; let land = landNear(b.position.x, b.position.z);
    if (!land) { const sx = Math.cos(b.rotation.y), sz = -Math.sin(b.rotation.y); land = [b.position.x + sx * 1.6, b.position.z + sz * 1.6]; }   // au large : on saute à l'eau sur le côté
    b.userData.sailing = false; restBoat(b.userData); sail.boat = null; sail.speed = 0; sail.auto = null;
    player.position.set(land[0], Math.max(height(land[0], land[1]), swimY(land[0], land[1])), land[1]); player.userData.gy = player.position.y; player.rotation.x = player.rotation.z = 0;
    return;
  }
  const b = nearestBoat(); if (!b) return;
  boardBoat(b);
}
function boardBoat(b, keepStroll = false) {
  endActivity();
  // le bateau quitte son tronçon : il ne sera plus déchargé, on peut l'emmener partout
  if (b.parent !== scene) { const wp = new THREE.Vector3(); b.getWorldPosition(wp); b.parent.remove(b); scene.add(b); b.position.copy(wp); }
  for (const ch of chunks.values()) if (ch.boats) { const i = ch.boats.indexOf(b); if (i >= 0) ch.boats.splice(i, 1); }
  b.userData.sailing = true; sail.boat = b; sail.speed = 0; moveTo = null; if (stroll && !keepStroll) setStroll(false);
}
boatBtn.onclick = toggleBoat;
addEventListener('keydown', e => {
  if ((e.code === 'Enter' || e.code === 'NumpadEnter') && e.target.tagName !== 'INPUT') { if ($('sleepUI')?.style.display === 'grid') return; if (!(homeBtn && homeBtn.style.display !== 'none' && doHomeAction(homeAction()))) toggleBoat(); }
  if (e.code === 'Escape' && $('sleepUI')) closeSleepUI();
});
// balade en bateau : vise le point du sentier (à terre) le plus proche ; si le bateau reste bloqué (haut-fond),
// il essaie un moment un cap décalé, d'un côté puis de l'autre
const boatStroll = { t: 0, tgt: null, stuck: 0, alt: 0, altT: 0 };
function boatStrollDir(dt) {
  const B = boatStroll, b = sail.boat.position;
  if ((B.t -= dt) <= 0 || !B.tgt) {
    B.t = 2; let best = null, bd = 1e9;
    for (let z = b.z - 300; z <= b.z + 300; z += 4) { const x = pathX(z), d = Math.hypot(x - b.x, z - b.z); if (d < bd && heightRaw(x, z, true) > WL + 0.3) { bd = d; best = [x, z]; } }
    B.tgt = best || [b.x + Math.sin(camYaw) * 50, b.z + Math.cos(camYaw) * 50];
  }
  let dx = B.tgt[0] - b.x, dz = B.tgt[1] - b.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  B.stuck = Math.abs(sail.speed) < 0.25 ? B.stuck + dt : 0;
  if (B.stuck > 3 && B.altT <= 0) { B.alt = B.alt > 0 ? -1.2 : 1.2; B.altT = 4; B.stuck = 0; }
  if (B.altT > 0) { B.altT -= dt; const c = Math.cos(B.alt), s = Math.sin(B.alt); [dx, dz] = [dx * c - dz * s, dx * s + dz * c]; }
  return [dx, dz];
}
function restBoat(ud) { if (ud.oars) setOars(ud, 0, 0); if (ud.paddle) setPaddle(ud, 0, 0); }
function updateSailing(dt, ix, iz) {
  const b = sail.boat, ud = b.userData;
  let heading = b.rotation.y;
  // cap voulu : la direction pressée, relative à la caméra ; vitesse avec inertie
  if (ix || iz) {
    const want = Math.atan2(-ix, -iz);   // rotation.y telle que -z (l'avant) pointe vers (ix, iz)
    let da = want - heading; da = Math.atan2(Math.sin(da), Math.cos(da));
    // le bateau se tourne franchement vers la flèche pressée, puis accélère une fois aligné
    sail.turn += (clamp(da * 3, -ud.turnK, ud.turnK) - sail.turn) * Math.min(1, dt * 6);
    sail.speed = Math.min(ud.vmax, sail.speed + dt * ud.acc * Math.max(0, Math.cos(da)));
    sail.push = true;
  } else { sail.turn *= Math.pow(0.02, dt); sail.push = false; }
  sail.speed *= Math.pow(0.55, dt);
  heading += sail.turn * dt;
  const fx = -Math.sin(heading), fz = -Math.cos(heading);
  const nx = b.position.x + fx * sail.speed * dt, nz = b.position.z + fz * sail.speed * dt;
  // échouage : on s'arrête si l'avant touche le fond
  if (height(nx + fx * ud.len * 0.46, nz + fz * ud.len * 0.46) > WL - ud.draft) {
    // on touche le rivage en poussant vers la terre : on débarque tout seul
    if (sail.push && (sail.land || landNear(b.position.x, b.position.z))) { sail.speed = 0; toggleBoat(); return; }
    sail.speed *= -0.25;
  }
  else { b.position.x = nx; b.position.z = nz; }
  const t = performance.now() / 1000;
  b.rotation.set(Math.sin(t * 1.1 + ud.ph) * 0.03 - sail.speed * 0.008, heading, -sail.turn * 0.12 + Math.sin(t * 0.8 + ud.ph) * 0.03, 'YXZ');
  b.position.y = WL - 0.03 + Math.sin(t * 1.3 + ud.ph) * 0.04;
  if (ud.pivot) { ud.pivot.rotation.y = clamp(-sail.turn * 0.6, -0.9, 0.9) + Math.sin(t * 0.7) * 0.05; ud.jib.rotation.y = ud.pivot.rotation.y * 0.8; }
  if (ud.flag) ud.flag.rotation.y = 0.6 + Math.sin(t * 6) * 0.25;
  // rames / pagaie : la cadence suit l'effort ; on rame aussi pour virer sur place
  const effort = sail.push ? 1 : clamp(sail.speed / ud.vmax * 1.5);
  if (ud.oars) { if (effort > 0.05) ud.stroke += dt * (3.2 + sail.speed * 0.6); setOars(ud, ud.stroke, Math.max(0.35, effort)); }
  if (ud.paddle) {
    if (effort > 0.05) { const prev = ud.stroke; ud.stroke += dt * (2.8 + sail.speed * 0.5); if (Math.floor(ud.stroke / (Math.PI * 2) / 3) !== Math.floor(prev / (Math.PI * 2) / 3)) ud.side = -ud.side; }   // change de côté toutes les 3 passes
    setPaddle(ud, ud.stroke, Math.max(0.3, effort));
  }
  // le personnage est assis à la barre
  const sx = Math.sin(heading), sz = Math.cos(heading);
  player.position.set(b.position.x + sx * ud.seat.z, b.position.y + ud.seat.y, b.position.z + sz * ud.seat.z);
  player.rotation.set(0, heading + (ud.aft ? Math.PI : 0), b.rotation.z * (ud.aft ? -0.8 : 0.8), 'YXZ');   // le rameur regarde vers l'arrière
  // sillage : des ronds qui s'élargissent derrière la poupe
  sail.wakeT -= dt;
  if (sail.speed > 0.8 && sail.wakeT <= 0) {
    sail.wakeT = 0.18;
    let r = wakeRings.find(w => w.life <= 0);
    if (!r) { if (wakeRings.length < 40) { const m = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 28).rotateX(-Math.PI / 2), wakeMat.clone()); scene.add(m); r = { m, life: 0 }; wakeRings.push(r); } else r = wakeRings[0]; }
    r.life = 1; r.m.position.set(b.position.x + sx * ud.len * 0.5, WL + 0.03, b.position.z + sz * ud.len * 0.5); r.m.visible = true;
  }
  U.uPW.value.set(b.position.x, b.position.z, Math.min(1, sail.speed / 3), 0);
}
function updateWake(dt) {
  for (const r of wakeRings) {
    if (r.life <= 0) continue;
    r.life -= dt / 2.6; const k = 1 - Math.max(0, r.life);
    r.m.scale.setScalar(1 + k * 4.5); r.m.material.opacity = Math.max(0, r.life) * 0.55;
    if (r.life <= 0) r.m.visible = false;
  }
}
// ── caméra de balade : elle tourne lentement, change d'inclinaison et de sens au fil du temps ;
// quand un gros relief cache le perso, elle cherche d'abord un angle dégagé sur le côté, puis se redresse
// un pont sur le sentier dans les prochains mètres : un peu d'eau au pied du tablier ne doit pas faire croire qu'il n'y en a pas
function bridgeAhead(pz, dist = 16) { for (let d = 0; d <= dist; d += 0.5) { const z = pz + strollDir * d; if (onBridge(pathX(z), z) !== null) return true; } return false; }
let strollCamUser = 0;   // après une prise en main (glisser), la caméra automatique attend un peu
const camLineClear = (yaw, pitch, dist, tx, ty, tz) => {
  const cp = Math.cos(pitch), cx = tx + Math.sin(yaw) * cp * dist, cy = ty + Math.sin(pitch) * dist, cz = tz + Math.cos(yaw) * cp * dist;
  for (let i = 1; i < 16; i++) { const t = i / 16, x = lerp(tx, cx, t), z = lerp(tz, cz, t); if (height(x, z) + 0.35 > lerp(ty, cy, t)) return false; }
  return true;
};
let strollCamS = { t: 0, mode: 'clear', yawTo: 0, need: 0, side: 1 };
function strollCamera(dt, dir) {
  if ((strollCamUser -= dt) > 0) return;
  const T = performance.now() / 1000, p = player.position, S = strollCamS;
  // dérive lente : vitesse qui varie et change parfois de sens ; inclinaison qui respire entre rasant et plongeant
  // (le sens ne s'inverse que rarement et en douceur, la vitesse ne retombe jamais à zéro)
  camYawT += dt * Math.tanh(4 * Math.sin(T * 0.011 + 1.3)) * (0.04 + 0.012 * Math.sin(T * 0.037 + 0.4));
  let base = 0.7 + 0.2 * Math.sin(T * 0.017) + 0.07 * Math.sin(T * 0.043 + 2);
  // de temps en temps (≈ 1 min 15 toutes les 9 min), la caméra descend presque au ras du sol, si la vue reste dégagée
  const dip = smooth(0.5, 0.9, Math.sin(T * 0.021 + 0.7) * 0.75 + Math.sin(T * 0.0094 + 2.1) * 0.35);
  base = lerp(base, 0.2, dip);
  // les tests de visibilité (des centaines d'échantillons de relief) ne tournent que 10 fois par seconde ; le mouvement, lui, reste fluide
  if ((S.t -= dt) <= 0) {
    S.t = 0.1;
    const ty = p.y + 0.9, ax = dir ? p.x + dir[0] * 3 : p.x, az = dir ? p.z + dir[1] * 3 : p.z, d = camDistT;
    const ok = (yaw, pitch) => camLineClear(yaw, pitch, d, p.x, ty, p.z) && camLineClear(yaw, pitch, d, ax, ty, az);
    if (ok(camYawT, camPitchT)) { S.mode = 'clear'; S.need = ok(camYawT, base) ? base : camPitchT; }   // on ne redescend que si la vue reste dégagée
    else {
      S.mode = 'pitch';
      const side = S.side ?? 1;
      search: for (const off of [0.3, 0.6, 0.95, 1.35]) for (const sg of [side, -side]) if (ok(camYawT + off * sg, camPitchT)) { S.mode = 'yaw'; S.side = sg; S.yawTo = camYawT + off * sg; break search; }
      if (S.mode === 'pitch') { S.need = 1.45; for (let pt = camPitchT; pt <= 1.45; pt += 0.06) if (ok(camYawT, pt)) { S.need = pt; break; } S.need += 0.04; }
    }
  }
  if (S.mode === 'clear') camPitchT += (S.need - camPitchT) * Math.min(1, dt * 0.25);
  else if (S.mode === 'yaw') camYawT += (S.yawTo - camYawT) * Math.min(1, dt * 1.1);
  else camPitchT += (S.need - camPitchT) * Math.min(1, dt * 1.6);
}
function updatePlayer(dt) {
  // caméra : Q / D (ou A / E) tournent autour du personnage, Z / S (ou R / F) l'inclinent — touches physiques, donc ZQSD en AZERTY, WASD en QWERTY
  if (keys.has('KeyA')) camYawT += dt * 1.6;
  if (keys.has('KeyD')) camYawT -= dt * 1.6;
  const zk = (keys.has('KeyQ') ? 1 : 0) - (keys.has('KeyE') ? 1 : 0);   // A / E (AZERTY) : dézoomer / zoomer
  if (zk) { if (pov) povFov = clamp(povFov * (1 + zk * dt * 0.8), 38, 85); else camDistT = clamp(camDistT * (1 + zk * dt * 0.9), 18, 75); }
  const up = keys.has('KeyR') || keys.has('KeyS'), down = keys.has('KeyF') || keys.has('KeyW');
  if (pov && (keys.has('KeyW') || keys.has('KeyS'))) povPitchT = clamp(povPitchT + (keys.has('KeyW') ? 1 : -1) * dt * 0.9, -1.2, 1.2);   // vue subjective : Z lève le regard
  else if (up || down) { const sg = up ? 1 : -1; if (pov) povPitchT = clamp(povPitchT + sg * dt * 0.9, -1.2, 1.2); else camPitchT = clamp(camPitchT + sg * dt * 0.8, 0.18, 1.45); }
  povK = clamp(povK + (pov ? 1 : -1) * dt * 1.8);
  povPitch += (povPitchT - povPitch) * Math.min(1, dt * 10);
  { const ch = player.userData.char; if (ch) ch.group.visible = povK < 0.7; }
  camYaw += (camYawT - camYaw) * Math.min(1, dt * 8);
  camPitch += (camPitchT - camPitch) * Math.min(1, dt * 8);
  camDist += (camDistT - camDist) * Math.min(1, dt * 8);
  if (sleepS) { updateSleep(dt); if (sleepS) updateHomes(dt); if (!camFree) camTarget.lerp(player.position, Math.min(1, dt * 4)); return; }
  let mx = 0, mz = 0;
  // marcher : flèches du clavier
  if (keys.has('ArrowUp')) mz -= 1;
  if (keys.has('ArrowDown')) mz += 1;
  if (keys.has('ArrowLeft')) mx -= 1;
  if (keys.has('ArrowRight')) mx += 1;
  updateWake(dt);
  if (sail.boat) {   // à bord : les touches barrent le bateau
    const c = Math.cos(camYaw), s = Math.sin(camYaw);
    if (sail.auto && (mx || mz)) { sail.auto = null; setStroll(false); }
    if (sail.auto) {
      const b = sail.boat.position, A = sail.auto, tz = strollDir > 0 ? Math.min(b.z + 8, A.zl + 4) : Math.max(b.z - 8, A.zl - 4);
      let ix = pathX(tz) - b.x, iz = tz - b.z; const l = Math.hypot(ix, iz) || 1; ix /= l; iz /= l;
      updateSailing(dt, ix, iz);
      if (sail.boat) { A.t = sail.speed < 0.3 ? A.t + dt : 0;
        if (A.t > 2.5) { const z = A.zl + strollDir * 2; sail.boat.userData.sailing = false; restBoat(sail.boat.userData); sail.boat = null; sail.auto = null; player.position.set(pathX(z), height(pathX(z), z), z); } }
    } else if (stroll && !(mx || mz)) {   // balade auto à bord : cap sur le sentier le plus proche ; au rivage on débarque et la balade reprend à pied
      const d = boatStrollDir(dt); updateSailing(dt, d[0], d[1]);
    } else { if (stroll) setStroll(false); updateSailing(dt, mx * c + mz * s, -mx * s + mz * c); }
  }
  if (sail.boat) {
    sail.landT = (sail.landT || 0) - dt;
    if (sail.landT <= 0) { sail.landT = 0.25; sail.land = landNear(sail.boat.position.x, sail.boat.position.z); }
    const land = sail.land;
    boatBtn.style.display = ''; boatBtn.style.opacity = 1; if (homeBtn) homeBtn.style.display = 'none';
    boatBtn.textContent = land ? '⚓ Débarquer (Entrée)' : '🏊 Sauter à l’eau (Entrée)';
    player.userData.char.anim(performance.now() / 1000, 0);
    if (!camFree) camTarget.lerp(player.position, Math.min(1, dt * 4));
    return;
  }
  const homeA = updateHomes(dt);
  { const nb = homeA ? null : nearestBoat(); boatBtn.style.display = nb ? '' : 'none'; boatBtn.style.opacity = 1; if (nb) boatBtn.textContent = `${nb.userData.icon} Monter sur ${nb.userData.name} (Entrée)`; }
  let dx = 0, dz = 0;
  if (mx || mz) {
    moveTo = null; moveQueue = []; strollRet = null; if (camFree) follow(); if (stroll) setStroll(false);
    const c = Math.cos(camYaw), s = Math.sin(camYaw);
    dx = mx * c + mz * s; dz = -mx * s + mz * c;
  } else if (stroll && updateActivity(dt)) {   // pause : activité sur place (ou marche jusqu'à l'arbre)
    if (act && act.goto) {
      dx = act.goto.x - player.position.x; dz = act.goto.z - player.position.z;
      if (Math.hypot(dx, dz) < 0.3 || act.t > 9) { act.goto = act.via || null; act.via = null; act.t = 0; if (!act.goto) dx = dz = 0; }   // via : 2e étape (bout du ponton)
    }
  } else if (stroll && strollRet) {   // retour d'un ponton : on revient à sa racine avant de rejoindre le sentier
    dx = strollRet.p.x - player.position.x; dz = strollRet.p.z - player.position.z;
    if (Math.hypot(dx, dz) < 0.4 || (strollRet.t += dt) > 12) { strollRet = null; dx = dz = 0; }
  } else if (stroll) {
    // balade : on vise un point du sentier un peu plus loin ; demi-tour au bout du monde
    const pz = player.position.z;
    if (height(pathX(pz + strollDir * 3), pz + strollDir * 3) < WL - 0.3 && onBridge(pathX(pz + strollDir * 3), pz + strollDir * 3) === null && !bridgeAhead(pz) && !ferry())   // un pont : on passe à pied { strollDir = -strollDir; }
    // coincé (bambous, rocher sur le sentier) : on se faufile un peu plus loin sur le sentier
    if (!strollStuck || Math.abs(pz - strollStuck.z) > 0.6) strollStuck = { t: 0, z: pz };
    else if ((strollStuck.t += dt) > 1.2) { const nz = pz + strollDir * 1.6; player.position.x = pathX(nz); player.position.z = nz; strollStuck = { t: 0, z: nz }; }
    const tz = pz + strollDir * 2.5, tx = pathX(tz) + Math.sin(tz * 0.37) * 0.35;   // léger zigzag naturel
    dx = tx - player.position.x; dz = tz - pz;
  } else if (moveTo) {
    dx = moveTo.x - player.position.x; dz = moveTo.z - player.position.z;
    if (Math.hypot(dx, dz) < 0.2) { moveTo = moveQueue.shift() || null; dx = dz = 0; }
  }
  const L = Math.hypot(dx, dz);
  if (L > 0) {
    dx /= L; dz /= L;
    // évitement : on regarde un peu devant ; si un tronc ou un rocher barre la route, on essaie des directions
    // de plus en plus écartées, en gardant de préférence le même côté pour ne pas osciller
    const run = !stroll && (keys.has('ShiftLeft') || keys.has('ShiftRight')), px = player.position.x, pz = player.position.z;
    // pente : on ralentit en montant (pente 50 % → ~60 % de la vitesse), on nage lentement en eau profonde
    const swim = !!player.userData.swim;
    const up = onBridge(px + dx * 0.6, pz + dz * 0.6) !== null ? 0 : (Math.max(height(px + dx * 0.6, pz + dz * 0.6), swimY(px + dx * 0.6, pz + dz * 0.6)) - Math.max(height(px, pz), swimY(px, pz))) / 0.6;
    const slow = swim ? 0.45 : clamp(1 - Math.max(0, up) * 0.8, 0.35, 1);
    const sp = (stroll ? 3.2 : run ? 7.8 : 4.2) * slow * dt;
    const bl = (ax, az) => blocked(ax, az) || railHit(px, pz, ax, az);
    const free = (ax, az) => !bl(px + ax * sp, pz + az * sp) && !blocked(px + ax * 0.9, pz + az * 0.9);   // rambardes : seulement le pas réel (sinon le pont paraît étroit)
    let sx = dx, sz = dz, ok = free(dx, dz);
    if (!ok) {
      for (const a of [0.35, 0.7, 1.05, 1.4, 1.75]) {
        for (const sg of [avoidSide, -avoidSide]) {
          const c = Math.cos(a * sg), sn = Math.sin(a * sg), rx = dx * c - dz * sn, rz = dx * sn + dz * c;
          if (free(rx, rz)) { sx = rx; sz = rz; ok = true; avoidSide = sg; break; }
        }
        if (ok) break;
      }
    }
    avoidT = ok && (sx !== dx) ? 0.6 : Math.max(0, avoidT - dt);
    if (!avoidT) avoidSide = 1;
    // lissage du cap pour une déviation douce
    steerX += (sx - steerX) * Math.min(1, dt * 10); steerZ += (sz - steerZ) * Math.min(1, dt * 10);
    const sl = Math.hypot(steerX, steerZ) || 1, mx2 = steerX / sl, mz2 = steerZ / sl;
    const nx = px + mx2 * sp, nz = pz + mz2 * sp;
    if (!bl(nx, nz)) { player.position.x = nx; player.position.z = nz; }
    else if (!bl(nx, pz)) player.position.x = nx;
    else if (!bl(px, nz)) player.position.z = nz;
    else if (!ok) moveTo = null;
    dx = mx2; dz = mz2;
    const ang = Math.atan2(-dx, -dz);
    let da = ang - player.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da));
    player.rotation.y += da * Math.min(1, dt * 12);
    walkT += dt * (sp > 6 * dt ? 16 : 10) * Math.max(0.55, slow);
  } else walkT *= 0.9;
  { const px = player.position.x, pz = player.position.z, hm = homeAt(px, pz), g0 = Math.max(height(px, pz), swimY(px, pz)), by = onBridge(px, pz);
    const gh = !hm ? g0 : hm.y !== null ? hm.y : Math.max(g0, lerp(g0, hm.fy, hm.ramp)), gy0 = player.userData.gy ?? gh;   // plancher du chalet, marches du seuil
    const brH = by !== null && bridges.some(b => b.high && onBridgeOf(b, px, pz));   // pont de cordes : la balade passe dessous, dans la gorge
    player.position.y = by !== null && (by - gy0 < 0.6 || (stroll && !brH)) ? Math.max(by, gh) : gh;   // en balade, on prend toujours le pont (jamais dessous)   // tablier seulement si on y arrive de plain-pied (pas en nageant dessous)
    player.userData.gy = player.position.y; player.userData.swim = height(px, pz) < swimY(px, pz) && player.position.y === swimY(px, pz);
    if (jump.v || jump.y) { jump.v -= 16 * dt; jump.y = Math.max(0, jump.y + jump.v * dt); if (!jump.y) jump.v = 0; player.position.y += jump.y; } }
  { const wade = smooth(WL + 0.05, WL - 0.15, player.position.y), mv = L > 0 ? 1 : 0.35;
    U.uPW.value.set(player.position.x, player.position.z, lerp(U.uPW.value.z, wade * mv, Math.min(1, dt * 4)), 0); }
  { const ch = player.userData.char, mv = L > 0 ? 1 : 0;
    if (ch.gait) { ch.gait(walkT, Math.min(1, walkT > 0.01 ? mv || 0.0 : 0)); ch.anim(performance.now() / 1000, walkT); } else {
    ch.group.position.y = Math.abs(Math.sin(walkT)) * 0.07;
    ch.group.rotation.z = Math.sin(walkT) * 0.07 * mv;
    ch.group.rotation.x = -0.06 * mv;
    ch.group.scale.y = 1 - Math.abs(Math.cos(walkT)) * 0.04 * mv;
    ch.anim(performance.now() / 1000, walkT); } }
  animateActivity(dt);
  if (pov) {   // en vue subjective, le regard suit le cap quand on marche sans les touches (balade, clic)
    if (L > 0 && !(mx || mz) && !drag) { let d = player.rotation.y - camYawT; d = Math.atan2(Math.sin(d), Math.cos(d)); camYawT += d * Math.min(1, dt * 2.2); }
  } else if (stroll && !drag) strollCamera(dt, L > 0 ? [steerX, steerZ] : null);
  else strollPitch = null;
  if (!camFree) camTarget.lerp(player.position, Math.min(1, dt * 4));
}

// ════════════════════════════════════════════════════════════════════
//  Empreintes et bruits de pas
//  · à chaque pas (phase de la démarche du personnage), on lit le sol sous le pied : neige, sable, sable
//    mouillé, boue, terre, gravier, roche, feuilles, herbe, bois (ponts, pontons, planchers), eau.
//  · les sols meubles gardent une empreinte : décalcomanie posée sur le relief, rendue en mélange
//    multiplicatif (elle assombrit le sol éclairé, donc juste de jour comme de nuit) avec un léger
//    bourrelet plus clair. Le voyageur laisse des pattes d'oiseau, le lapin des paires de bonds.
//    Elles s'effacent avec le temps, plus vite sous la neige qui tombe ou la pluie.
//  · chaque pas joue un petit son synthétisé selon le sol, sur son propre bus (curseur « Pas »).
// ════════════════════════════════════════════════════════════════════
const PRINT_N = 360;
// teinte (multiplicative, linéaire), force, bourrelet, durée de vie (s)
const PRINT_K = {
  snow:    { tint: [0.5, 0.6, 0.84], k: 1, rim: 1, life: 160 },
  sand:    { tint: [0.74, 0.67, 0.58], k: 0.9, rim: 0.8, life: 90 },
  wetsand: { tint: [0.64, 0.6, 0.56], k: 0.85, rim: 0.3, life: 45 },
  mud:     { tint: [0.52, 0.5, 0.44], k: 0.9, rim: 0.25, life: 180 },
  dirt:    { tint: [0.74, 0.7, 0.64], k: 0.55, rim: 0.15, life: 60 },
};
const printTex = (() => {   // atlas 2 cases : R = creux de l'empreinte, G = bourrelet autour
  const S = 64, cv = document.createElement('canvas'); cv.width = S * 2; cv.height = S;
  const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, S * 2, S);
  const draw = (ox, col, blur, grow) => {
    g.save(); g.translate(ox, 0); g.filter = `blur(${blur}px)`; g.strokeStyle = g.fillStyle = col; g.lineCap = 'round';
    if (ox === 0) {   // patte d'oiseau : trois doigts en avant, l'ergot en arrière
      g.lineWidth = 5 + grow;
      for (const [x1, y1] of [[32, 8], [15, 15], [49, 15], [32, 57]]) { g.beginPath(); g.moveTo(32, 38); g.lineTo(x1, y1); g.stroke(); }
      g.beginPath(); g.arc(32, 38, 5 + grow / 2, 0, 7); g.fill();
    } else {          // lapin : deux grandes pattes arrière côte à côte devant, deux petites avant l'une derrière l'autre
      for (const [x, y, rx, ry] of [[21, 18, 6.5, 13], [43, 18, 6.5, 13], [30, 42, 5, 6], [35, 55, 5, 6]]) { g.beginPath(); g.ellipse(x, y, rx + grow / 2, ry + grow / 2, 0, 0, 7); g.fill(); }
    }
    g.restore();
  };
  g.globalCompositeOperation = 'lighter';
  for (const ox of [0, S]) { draw(ox, '#00ff00', 2.5, 5); }
  g.globalCompositeOperation = 'source-over';
  for (const ox of [0, S]) { draw(ox, '#000000', 0.5, 1.5); draw(ox, '#ff0000', 1, 0); }   // le creux efface le bourrelet en dessous
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; return t;
})();
const prints = (() => {
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const aData = new THREE.InstancedBufferAttribute(new Float32Array(PRINT_N * 4), 4), aTint = new THREE.InstancedBufferAttribute(new Float32Array(PRINT_N * 3), 3);
  aData.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aData', aData); geo.setAttribute('aTint', aTint);
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: printTex } },
    vertexShader: `attribute vec4 aData; attribute vec3 aTint; varying vec2 vUv; varying vec4 vD; varying vec3 vT;
      void main() { vUv = vec2((uv.x + aData.x) * 0.5, uv.y); vD = aData; vT = aTint;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying vec4 vD; varying vec3 vT;
      void main() { if (vD.y <= 0.001) discard; vec4 t = texture2D(map, vUv);
        gl_FragColor = vec4(mix(vec3(1.), vT, t.r * vD.y) * (1. + t.g * (1. - t.r) * vD.z * vD.y * 0.14), 1.); }`,
    transparent: true, depthWrite: false, blending: THREE.MultiplyBlending, premultipliedAlpha: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, PRINT_N);
  mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = false; mesh.renderOrder = 1; mesh.count = 0;
  if (!ASSETS) scene.add(mesh);
  return { mesh, aData, aTint, list: [], head: 0 };
})();
const _fpQ = new THREE.Quaternion(), _fpQ2 = new THREE.Quaternion(), _fpM = new THREE.Matrix4(), _fpV = new THREE.Vector3(), _fpS = new THREE.Vector3(), _fpUp = new THREE.Vector3(0, 1, 0), _fpN = new THREE.Vector3();
function addPrint(x, z, yaw, cell, kind, size) {
  const K = PRINT_K[kind]; if (!K) return;
  const i = prints.head; prints.head = (i + 1) % PRINT_N; prints.mesh.count = Math.max(prints.mesh.count, i + 1);
  const e = 0.25, h = height(x, z);
  _fpN.set(height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e)).normalize();
  _fpQ.setFromUnitVectors(_fpUp, _fpN); _fpQ2.setFromAxisAngle(_fpUp, yaw); _fpQ.multiply(_fpQ2);
  _fpM.compose(_fpV.set(x, h + 0.02, z), _fpQ, _fpS.set(size, 1, size));
  prints.mesh.setMatrixAt(i, _fpM); prints.mesh.instanceMatrix.needsUpdate = true;
  prints.aTint.setXYZ(i, ...K.tint); prints.aTint.needsUpdate = true;
  prints.list[i] = { x, z, cell, kind, age: 0, k: K.k * R(0.85, 1), mount: kind === 'snow' && h > SNOWLINE - 1 };
}
function clearPrints() { prints.list.length = 0; prints.head = 0; prints.mesh.count = 0; }
function updatePrints(dt) {
  const L = prints.list, D = prints.aData, px = player.position.x, pz = player.position.z;
  const snowCov = U.uSnow.value, fill = 1 + wx.snowK * 2.5, wash = 1 + wx.rainK * 2.5;
  for (let i = 0; i < prints.mesh.count; i++) {
    const p = L[i]; if (!p || p.k <= 0) { D.setXYZW(i, 0, 0, 0, 0); continue; }
    const K = PRINT_K[p.kind];
    p.age += dt * (p.kind === 'snow' ? fill : wash);
    let f = p.k * (1 - smooth(K.life * 0.5, K.life, p.age)) * (p.kind === 'dirt' ? 0.35 + 0.65 * smooth(0.2, 0.7, wx.wet) : 1);   // terre sèche : à peine marquée
    if (p.kind === 'snow' && !p.mount) f *= smooth(0.15, 0.5, snowCov);   // la neige fond : l'empreinte s'en va avec
    if (f <= 0.005 || Math.abs(p.x - px) > 140 || Math.abs(p.z - pz) > 140) { p.k = 0; f = 0; }
    D.setXYZW(i, p.cell, f, K.rim, 0);
  }
  D.needsUpdate = true;
}
// ── sol sous le pied
const _fsw = new Float32Array(NB);
function footSurface(x, z, y) {
  if (CAVE.active) return 'rock';
  if (homeAt(x, z)) return 'wood';
  const by = onBridge(x, z); if (by !== null && Math.abs(y - by) < 0.3) return 'wood';
  const h = height(x, z);
  const wy = waterY(x, z); if (h < wy + 0.04 && y < wy + 0.1) return player.userData.swim ? 'swim' : 'water';
  for (const m of marksAround(x, z)) if (m.path && markDist(m, x, z) < (m.kind === 'cascade' ? 1.0 : 0.6)) return 'water';   // on patauge dans le ruisseau
  const w = biomeW(x, z, _fsw);
  const snow = Math.max(U.uSnow.value * smooth(0.42, 0.8, seasonAt(x, z, h) + U.uSnowB.value), w[BI.montagne] * smooth(SNOWLINE - 0.6, SNOWLINE + 0.8, h));
  if (snow > 0.45) return 'snow';
  const Wt = smooth(WL + 0.5, WL + 0.02, h), sea = smooth(0.12, 0.35, w[BI.littoral]);
  if (sea > 0.3) {
    const t = coastT(x, z), bc = beachiness(x, z);
    if (smooth(-0.16, -0.06, t) * smooth(-0.05, 0.12, bc) > 0.4) return Wt > 0.45 ? 'wetsand' : 'sand';
    if (smooth(-0.22, -0.05, t) * smooth(0, -0.2, bc) > 0.45) return 'rock';
  }
  if (w[BI.desert] > 0.4 && butte(x, z) < 0.3) return 'sand';
  if (Wt > 0.45 || ((w[BI.marais] + w[BI.mangrove]) > 0.5 && h < WL + 0.9)) return 'mud';
  const ti = trailInfo(x, z);
  if (ti.d < ti.hw * 0.85 && pathVis(x, z) > 0.3) return ti.s === 1 ? 'gravel' : wx.wet > 0.45 ? 'mud' : 'dirt';
  if (w[BI.montagne] > 0.3 && h > TREELINE) return 'gravel';
  if (w[BI.badlands] + w[BI.desert] > 0.45) return 'dirt';
  if (litter(x, z) > 0.33 || (season.w[2] > 0.5 && seasonAt(x, z, h) > 0.4 && forestDensity(x, z, h) > 0.45)) return 'leaves';
  return 'grass';
}
// ── sons de pas
const STEP_K = 1.6;
const STEPV = { v: 0.5 };   // curseur « Pas » (SND est déclaré plus loin : pas de SND au chargement)
try { const v = localStorage.getItem('lisiere.vStep'); if (v !== null) STEPV.v = +v; } catch (e) {}
function stepBus() {
  if (!SND.ctx) return null;
  if (!SND.sbus) {
    const ctx = SND.ctx; SND.sbus = ctx.createGain(); SND.sbus.gain.value = STEPV.v * STEP_K; SND.sbus.connect(SND.master);
    // écho sous terre : une réverbération de salle et deux rebonds qui s'éteignent, coupés hors des grottes
    const send = SND.echoSend = ctx.createGain(); send.gain.value = 0; SND.sbus.connect(send);
    if (SND.rev && SND.rev.buffer) { const cv = ctx.createConvolver(), cg = ctx.createGain(); cv.buffer = SND.rev.buffer; cg.gain.value = 0.9; send.connect(cv); cv.connect(cg); cg.connect(SND.master); }
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
    const d1 = ctx.createDelay(1), fb = ctx.createGain(), dg = ctx.createGain(); d1.delayTime.value = 0.21; fb.gain.value = 0.38; dg.gain.value = 0.55;
    send.connect(lp); lp.connect(d1); d1.connect(fb); fb.connect(lp); d1.connect(dg); dg.connect(SND.master);
  }
  return SND.sbus;
}
// un grain de bruit filtré
function grain(t, type, f, q, dur, vol, a = 0.003, pan = 0) {
  const ctx = SND.ctx, s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = SND.white; fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl); fl.connect(g);
  const pn = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (pn) { pn.pan.value = pan; g.connect(pn); pn.connect(SND.sbus); } else g.connect(SND.sbus);
  s.start(t, R(0, 3.5), dur + 0.05);
}
function thump(t, type, f0, f1, dur, vol) {
  const ctx = SND.ctx, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(SND.sbus); o.start(t); o.stop(t + dur + 0.05);
}
// équilibre des sols entre eux (mesuré au rendu hors ligne : crête ≈ 0,02 pour chacun)
const STEP_GAIN = { grass: 1.6, dirt: 1.8, snow: 2, wetsand: 2, sand: 1, mud: 1.2, gravel: 1.3, leaves: 0.75, rock: 0.65, wood: 0.4, water: 1, swim: 1.4 };
function sndStep(surf, v, pan) {
  if (!SND.ctx || !SND.on || SND.ctx.state !== 'running' || !stepBus() || STEPV.v <= 0) return;
  const cave = CAVE.active, t = SND.ctx.currentTime + 0.01, V = v * R(0.8, 1.15) * (STEP_GAIN[surf] ?? 1) * (cave ? 1.5 : 1), P = pan;
  if (SND.echoSend) SND.echoSend.gain.setTargetAtTime(cave ? 0.85 : 0, t, 0.2);
  const grains = (n, span, type, f0, f1, q, d0, d1, vol) => { for (let i = 0; i < n; i++) grain(t + Math.pow(rnd(), 0.7) * span, type, R(f0, f1), q, R(d0, d1), vol * V * R(0.5, 1), 0.002, P + R(-0.05, 0.05)); };
  switch (surf) {
    case 'grass':
      grain(t, 'bandpass', R(1400, 2100), 0.8, 0.1, 0.05 * V, 0.012, P); grain(t + 0.03, 'bandpass', R(2800, 3600), 1.2, 0.06, 0.02 * V, 0.008, P);
      if (wx.wet > 0.5) grain(t + 0.01, 'lowpass', 500, 1, 0.08, 0.04 * V, 0.01, P);
      break;
    case 'leaves':
      grain(t, 'bandpass', 1200, 0.7, 0.11, 0.03 * V, 0.01, P); grains(7 + (rnd() * 5 | 0), 0.15, 'highpass', 2500, 5500, 0.7, 0.012, 0.03, 0.06); break;
    case 'gravel':
      grain(t, 'lowpass', 800, 0.7, 0.07, 0.05 * V, 0.004, P); grains(7 + (rnd() * 5 | 0), 0.1, 'bandpass', 2400, 4800, 2, 0.01, 0.025, 0.055); break;
    case 'rock':
      grain(t, 'highpass', 3500, 0.7, 0.025, 0.05 * V, 0.001, P); grain(t, 'lowpass', 600, 0.7, 0.045, 0.04 * V, 0.002, P); thump(t, 'sine', 900, 700, 0.025, 0.008 * V); break;
    case 'dirt':
      grain(t, 'lowpass', 700, 0.8, 0.075, 0.07 * V, 0.004, P); grain(t + 0.01, 'bandpass', 1800, 1, 0.04, 0.02 * V, 0.004, P); break;
    case 'sand':
      grain(t, 'bandpass', 2600, 0.6, 0.15, 0.04 * V, 0.03, P); grain(t, 'lowpass', 400, 0.8, 0.09, 0.05 * V, 0.01, P); break;
    case 'wetsand':
      grain(t, 'lowpass', 600, 1, 0.1, 0.06 * V, 0.008, P); grain(t + 0.02, 'bandpass', 1500, 1.5, 0.07, 0.02 * V, 0.01, P); break;
    case 'mud':
      grain(t, 'lowpass', 450, 1.2, 0.12, 0.08 * V, 0.01, P); thump(t + 0.04, 'sine', R(200, 260), 100, 0.09, 0.025 * V); break;
    case 'snow':
      grain(t, 'lowpass', 300, 0.8, 0.1, 0.05 * V, 0.01, P); grains(9 + (rnd() * 5 | 0), 0.16, 'bandpass', 900, 1900, 1.5, 0.02, 0.04, 0.06); break;
    case 'wood':
      thump(t, 'sine', R(160, 185), 95, 0.11, 0.09 * V); grain(t, 'bandpass', 900, 3, 0.035, 0.05 * V, 0.002, P); thump(t, 'triangle', 420, 380, 0.045, 0.015 * V); break;
    case 'water':
      grain(t, 'bandpass', 1100, 0.7, 0.22, 0.07 * V, 0.02, P); grain(t + 0.02, 'highpass', 3000, 0.7, 0.15, 0.025 * V, 0.01, P);
      for (let i = 0; i < 2; i++) thump(t + R(0.04, 0.14), 'sine', R(500, 700), R(1200, 1600), 0.05, 0.01 * V);
      break;
    case 'swim':
      grain(t, 'bandpass', 800, 0.6, 0.35, 0.04 * V, 0.08, P); thump(t + R(0.1, 0.25), 'sine', R(500, 650), R(1000, 1300), 0.06, 0.008 * V); break;
  }
}
// ── détection des pas à partir de la phase de la démarche
const steps = { idx: null, side: 1, lx: 0, lz: 0, mv: 0 };
function updateSteps(dt) {
  if (ASSETS) return;
  const px = player.position.x, pz = player.position.z, d = Math.hypot(px - steps.lx, pz - steps.lz);
  steps.lx = px; steps.lz = pz;
  if (d > 20) clearPrints();   // téléportation, nouveau monde
  steps.mv = lerp(steps.mv, dt > 0 ? d / dt : 0, Math.min(1, dt * 8));
  updatePrints(dt);
  if (sail.boat || sleepS || jump.y > 0.02) { steps.idx = null; return; }
  const rabbit = charId === 'lapin', idx = Math.floor(rabbit ? walkT * 0.55 / Math.PI : walkT / Math.PI);
  if (steps.idx === null || steps.mv < 0.4) { steps.idx = idx; return; }
  if (idx === steps.idx) return;
  steps.idx = idx; steps.side = -steps.side;
  const yaw = player.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw);   // avant = -z local ; droite = +x local
  const off = rabbit ? 0 : steps.side * 0.07, fx = px + c * off, fz = pz - s * off;
  const surf = footSurface(fx, fz, player.position.y);
  if (!player.userData.swim) addPrint(fx, fz, yaw + (rabbit ? 0 : -steps.side * 0.12), rabbit ? 1 : 0, surf, (rabbit ? 0.36 : 0.26) * (surf === 'snow' ? 1.15 : 1));
  const run = steps.mv > 6;
  sndStep(surf, (rabbit ? 0.6 : 0.85) * (run ? 1.3 : 1) * (pov ? 1.2 : 1), pov ? steps.side * 0.12 : 0);
}
// débogage : canopee.steps
if (!ASSETS) setTimeout(() => { if (window.canopee) Object.assign(window.canopee, { steps: { get prints() { return prints; }, surface: (x = player.position.x, z = player.position.z) => footSurface(x, z, player.position.y), add: (kind, cell = 0) => addPrint(player.position.x, player.position.z, player.rotation.y, cell, kind, cell ? 0.34 : 0.22), clear: clearPrints, play: (s, v = 1) => sndStep(s, v, 0) } }); }, 0);
// ════════════════════════════════════════════════════════════════════
//  Interface
// ════════════════════════════════════════════════════════════════════
const $ = id => document.getElementById(id);
const SLIDERS = [   // [clé, libellé, min, max, pas, section]
  ['sunAz', 'Soleil ↻', 0, 360, 1, 'light'], ['sunEl', 'Soleil ↑', 4, 85, 1, 'light'], ['sunInt', 'Soleil', 0, 8, 0.1, 'light'], ['hemiInt', 'Ciel', 0, 3, 0.05, 'light'],
  ['exposure', 'Exposition', 0.4, 2, 0.01, 'light'], ['cloud', 'Nuages', 0, 0.8, 0.05, 'light'], ['rays', 'Rayons', 0, 3, 0.05, 'light'], ['bloom', 'Halo', 0, 2, 0.05, 'light'],
  ['pixel', 'Pixel', 1, 6, 1, 'render'], ['tilt', 'Tilt-shift', 0, 2, 0.05, 'render'], ['outline', 'Contours', 0, 1, 0.05, 'render'], ['dither', 'Dithering', 0, 1.5, 0.05, 'render'],
  ['levels', 'Niveaux', 0, 32, 1, 'render'], ['reveal', 'Transparence', 0, 1, 0.05, 'render'], ['bump', 'Relief sol', 0, 3, 0.05, 'render'],
];
function buildUI() {
  $('presets').innerHTML = ''; $('labels').innerHTML = '';
  PRESETS.forEach((p, i) => {
    const b = document.createElement('button'); b.textContent = p.name; b.className = p === cur && !planche ? 'on' : '';
    b.onclick = () => { cur = p; setPlanche(false); syncSliders(); buildUI(); };
    $('presets').appendChild(b);
    const d = document.createElement('div'); d.innerHTML = `<b>${p.name}</b>`;
    d.onclick = () => { cur = p; setPlanche(false); syncSliders(); buildUI(); };
    $('labels').appendChild(d);
  });
  $('planche').classList.toggle('on', planche);
  $('sumStyle').textContent = planche ? 'planche' : cur.name;
}
function syncSliders() {
  $('sl-light').innerHTML = ''; $('sl-render').innerHTML = '';
  for (const [k, label, mn, mx, st, grp] of SLIDERS) {
    const row = document.createElement('label'); row.className = 'row';
    row.innerHTML = `<span>${label}</span><input type="range" min="${mn}" max="${mx}" step="${st}" value="${cur[k]}"><span>${+(+cur[k]).toFixed(2)}</span>`;
    const inp = row.querySelector('input'), out = row.lastChild;
    inp.oninput = () => { cur[k] = +inp.value; out.textContent = +(+inp.value).toFixed(2); };
    $('sl-' + grp).appendChild(row);
  }
}
function setPlanche(on) { planche = on; $('labels').classList.toggle('on', on); buildUI(); }
$('planche').onclick = () => setPlanche(!planche);
$('title').onclick = $('fold').onclick = () => { const c = $('ui').classList.toggle('closed'); try { localStorage.setItem('lisiere.ui.closed', c ? '1' : '0'); } catch (e) {} };
// sections pliables : leur état est mémorisé ; tout est replié par défaut (et le panneau entier sur téléphone)
try {
  const st = JSON.parse(localStorage.getItem('lisiere.ui.open') || '{}'), cl = localStorage.getItem('lisiere.ui.closed');
  document.querySelectorAll('#ui details').forEach(d => { d.open = !!st[d.dataset.k]; });
  if (cl === '1' || (cl === null && innerWidth < 700)) $('ui').classList.add('closed');
} catch (e) { if (innerWidth < 700) $('ui').classList.add('closed'); }
document.querySelectorAll('#ui details').forEach(d => d.addEventListener('toggle', () => {
  const st = {}; document.querySelectorAll('#ui details').forEach(x => { st[x.dataset.k] = x.open; });
  try { localStorage.setItem('lisiere.ui.open', JSON.stringify(st)); } catch (e) {}
}));
$('reset').onclick = () => { const i = PRESETS.indexOf(cur); Object.assign(cur, structuredClone(BASE[i]), { palette: cur.palette }); syncSliders(); };
let seed = (Math.random() * 1e6) | 0;
$('follow').onclick = () => follow();
// fenêtre « Dormir jusqu'à… »
{ const ui = $('sleepUI'); if (ui) {
  const set = h => { $('wakeH').value = h; $('wakeHv').textContent = fmtH(h); };
  ui.querySelectorAll('[data-h]').forEach(b => b.onclick = () => set(+b.dataset.h));
  $('wakeH').oninput = () => set(+$('wakeH').value);
  $('sleepGo').onclick = () => startSleep(ui._h, +$('wakeH').value);
  $('sleepNo').onclick = closeSleepUI;
  ui.onclick = e => { if (e.target === ui) closeSleepUI(); };
} }
// traversée en balade : on cherche l'autre rive le long du sentier, un voilier apparaît dans l'eau et l'emmène
function ferry() {
  const pz = player.position.z; let zw = null, zl = null;
  for (let d = 1; d < 700; d += 1) {
    const z = pz + strollDir * d, h = onBridge(pathX(z), z) !== null ? WL + 1 : height(pathX(z), z);
    if (zw === null) { if (h < WL - 0.5) zw = z; else if (d > 6) return false; continue; }
    if (h > WL + 0.1) { let ok = true; for (let e = 1; e < 6; e++) { const z2 = z + strollDir * e; if (height(pathX(z2), z2) < WL) ok = false; } if (ok) { zl = z; break; } }
  }
  if (zw === null || zl === null) return false;
  const b = (Math.abs(zl - zw) < 60 ? makeRowboat : makeSailboat)((Math.abs(zw) | 0) & 7); b.position.set(pathX(zw), WL, zw); b.rotation.y = strollDir > 0 ? Math.PI : 0;
  scene.add(b); boats.push(b); boardBoat(b, true); sail.auto = { zl, t: 0 };
  return true;
}
// ════════════════════════════════════════════════════════════════════
//  Balade : de temps en temps le personnage s'arrête pour une activité (selon l'endroit et l'heure)
// ════════════════════════════════════════════════════════════════════
const ACTS = {
  ricochets: '🪨 Ricochets', peinture: '🎨 Peint le paysage', lecture: '📖 Lecture', contemple: '🌄 Contemple',
  sieste: '💤 Sieste', photo: '📷 Photo', musique: '🎶 Joue de la musique', abri: '🌳 À l’abri sous un arbre', piquenique: '🧺 Pique-nique', ponton: '🛶 Au bout du ponton',
};
let act = null, actCool = 18, strollRet = null;   // secondes de marche avant la prochaine pause
const pm = hex => charMat(hex);
const meshAt = (m, x, y, z) => { m.position.set(x, y, z); return m; };
const rodBetween = (a, b, r, m) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), 5); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())); const me = new THREE.Mesh(g, m); me.position.copy(a.clone().add(b).multiplyScalar(0.5)); return me; };
const glyphTex = new Map();
function glyphSprite(ch, color) {
  const k = ch + color; let t = glyphTex.get(k);
  if (!t) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.font = 'bold 46px ui-rounded, system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 6; g.strokeStyle = 'rgba(30,30,40,.55)'; g.strokeText(ch, 32, 34); g.fillStyle = color; g.fillText(ch, 32, 34); t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; glyphTex.set(k, t); }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); s.scale.setScalar(0.28); return s;
}
function ripple(A, parent, x, y, z) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false }));
  m.position.set(x, y, z); m.scale.setScalar(0.05); m.userData.t = 0; parent.add(m); A.fx.push({ o: m, kind: 'ring' });
}
// eau la plus proche autour du joueur : direction (angle de cap) et distance
function waterAround(px, pz) {
  let best = null;
  for (let r = 2.5; r <= 7.5 && !best; r += 1) for (let i = 0; i < 16; i++) {
    const a = i / 16 * 6.283, x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r;
    if (height(x, z) < WL - 0.15 && height(px + Math.cos(a) * (r + 2), pz + Math.sin(a) * (r + 2)) < WL - 0.1) { best = { dx: Math.cos(a), dz: Math.sin(a), d: r }; break; }
  }
  return best;
}
const faceAngle = (dx, dz) => Math.atan2(-dx, -dz);   // l'avant du personnage regarde vers −z
function pickActivity() {
  const px = player.position.x, pz = player.position.z, h = height(px, pz);
  if (h < WL + 0.15 || onBridge(px, pz) !== null || player.userData.swim) return null;
  const night = winMat.emissiveIntensity > 0.6, w = biomeW(px, pz), water = waterAround(px, pz), opts = [];
  if (water) {
    const sea = w[BI.littoral] > 0.4;
    opts.push(['contemple', sea ? 0.8 : 1.6]);
    if (sea && !night) opts.push(['ricochets', 2.5]);
  }
  let tree = null;
  for (const ch of chunks.values()) for (const t of ch.trees || []) { if (SOFT.has(t.kind) || t.kind === 'bamboo' || t.kind === 'cactus') continue; const d = Math.hypot(t.x - px, t.z - pz); if (d < 7 && d > t.r + 0.5 && (!tree || d < tree.d)) tree = { ...t, d }; }
  if (tree) opts.push(['abri', night ? 0.6 : 1.2]);
  // un ponton tout proche : on va parfois s'asseoir tout au bout, les pieds au-dessus de l'eau
  let pier = null;
  for (const br of bridges) if (br.pier) { const d = Math.hypot(br.a.x - px, br.a.z - pz); if (d < 14 && (!pier || d < pier.d)) pier = { br, d }; }
  if (pier) opts.push(['ponton', 2.5]);
  if (night) opts.push(['sieste', 1.5], ['musique', 1], ['contemple', 1]);
  else {
    opts.push(['peinture', 1], ['lecture', 1], ['contemple', 1], ['sieste', 0.6], ['photo', 1], ['musique', 1]);
    if (forestDensity(px, pz, h) < 0.35) opts.push(['piquenique', 0.8]);
  }
  let s = opts.reduce((a, o) => a + o[1], 0) * rnd();
  for (const [k, p] of opts) { s -= p; if (s <= 0) return { kind: k, water, tree, pier: k === 'ponton' ? pier.br : null }; }
  return null;
}
// un coin à l'écart du sentier, d'où regarder le paysage (dos au chemin)
function offPathSpot(px, pz, side, kind) {
  const tx = pathX(pz + 1) - pathX(pz - 1), tl = Math.hypot(tx, 2), t = [tx / tl, 2 / tl], n = [t[1], -t[0]], h0 = height(px, pz);
  for (const sg of [side, -side]) for (const d of [R(5.5, 8), R(4.5, 6), 3.6, 2.6]) {   // de préférence bien à l'écart du sentier
    const al = R(-0.4, 1.4) * strollDir, x = px + n[0] * sg * d + t[0] * al, z = pz + n[1] * sg * d + t[1] * al, h = height(x, z);
    if (h < WL + 0.3 || Math.abs(h - h0) > 0.35 * d || pathDist(x, z) < 2.4 || onBridge(x, z) !== null) continue;
    let ok = !blocked(x, z);
    for (let i = 0; i < 8 && ok; i++) { const a = i / 8 * 6.283; if (blocked(x + Math.cos(a) * 0.75, z + Math.sin(a) * 0.75)) ok = false; }
    for (let k = 1; k < 12 && ok; k++) { const f = k / 12; if (blocked(lerp(px, x, f), lerp(pz, z, f))) ok = false; }
    if (ok && (kind === 'piquenique' || kind === 'peinture')) for (const [ox, oz] of [[0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]]) if (Math.abs(height(x + ox, z + oz) - h) > 0.35) ok = false;
    if (!ok) continue;
    const j = R(-0.35, 0.35);
    return { p: V(x, 0, z), face: faceAngle(n[0] * sg + t[0] * j, n[1] * sg + t[1] * j) };
  }
  return null;
}
function buildActivity(kind, ctx = {}, owner = player) {   // accessoires et état d'une activité, portés par owner (le joueur, ou un personnage de la page assets)
  const px = owner.position.x, pz = owner.position.z, props = new THREE.Group(); owner.add(props);
  const sitting = ['lecture', 'contemple', 'musique', 'abri', 'piquenique', 'ponton'].includes(kind);
  const a = { kind, t: 0, dur: kind === 'sieste' ? R(22, 32) : R(14, 24), props, fx: [], nextFx: 1, pose: sitting ? 'sit' : kind === 'sieste' ? 'doze' : 'stand', face: player.rotation.y, d: {} };
  // orientation : vers l'eau, ou vers un côté dégagé du sentier
  if (ctx.water) a.face = faceAngle(ctx.water.dx, ctx.water.dz);
  if (ctx.pier) {   // ponton : on gagne sa racine (sans couper par l'eau), on le parcourt jusqu'au bout, et on revient par le même chemin
    const br = ctx.pier, root = br.a.clone().addScaledVector(br.dir, 0.7);
    a.goto = root; a.via = br.a.clone().addScaledVector(br.dir, br.half * 2 - 0.45); a.retTo = root.clone();
    a.face = faceAngle(br.dir.x, br.dir.z); a.goto.y = a.via.y = 0;
  } else if (ctx.water && kind === 'ricochets') {   // on descend jusqu'au bord de l'eau
    let d = 0; while (d < ctx.water.d + 1 && height(px + ctx.water.dx * (d + 0.25), pz + ctx.water.dz * (d + 0.25)) > WL + 0.06) d += 0.25;
    if (d > 0.5) a.goto = V(px + ctx.water.dx * (d - 0.3), 0, pz + ctx.water.dz * (d - 0.3));
  } else if (ctx.water && owner === player && stroll && kind !== 'abri') {   // on s'approche de l'eau, sans y descendre
    let d = 0; while (d < ctx.water.d && height(px + ctx.water.dx * (d + 0.25), pz + ctx.water.dz * (d + 0.25)) > WL + 0.35 && !blocked(px + ctx.water.dx * (d + 0.25), pz + ctx.water.dz * (d + 0.25))) d += 0.25;
    if (d > 1.2) a.goto = V(px + ctx.water.dx * (d - 0.6), 0, pz + ctx.water.dz * (d - 0.6));
  }
  else { const dz0 = strollDir, side = rnd() < 0.5 ? 1 : -1; a.face = faceAngle(side, dz0 * 0.3);
    if (owner === player && stroll && kind !== 'abri') { const sp = offPathSpot(px, pz, side, kind); if (sp) { a.goto = sp.p; a.face = sp.face; } } }
  // en balade : on s'écarte, on prend le temps de regarder, puis on sort ses affaires
  if (owner === player && stroll && kind !== 'contemple' && kind !== 'ponton') a.look = R(3, 5.5);
  props.visible = !(a.goto || a.look > 0);
  const L = a.d;
  if (kind === 'ricochets') { L.next = 1; }
  else if (kind === 'peinture') {
    const wood = pm('#8a6240'), easel = new THREE.Group(); easel.position.set(0, 0, -0.85); props.add(easel);
    for (const [x, z] of [[-0.28, 0.08], [0.28, 0.08], [0, -0.28]]) easel.add(rodBetween(V(x, 0, z), V(x * 0.3, 1.25, 0.02), 0.018, wood));
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 96; const g = cv.getContext('2d'); g.fillStyle = '#f4efe2'; g.fillRect(0, 0, 128, 96);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const board = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.45), new THREE.MeshBasicMaterial({ map: tex })); board.material.userData.ownMap = true; board.position.set(0, 0.95, 0.075); board.rotation.set(-0.12, 0, 0); easel.add(board);   // la toile regarde le peintre
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.49, 0.02), wood); frame.position.set(0, 0.95, 0.055); frame.rotation.x = -0.12; easel.add(frame);
    easel.add(rodBetween(V(-0.34, 0.7, 0.06), V(0.34, 0.7, 0.06), 0.015, wood));
    L.brush = rodBetween(V(0, 0, 0), V(0, 0.22, 0), 0.008, pm('#c8553d')); L.brush.position.set(0.1, 0.95, -0.55); props.add(L.brush);
    // palette du tableau : ciel et sol du moment
    const gr = BIOMES[biomeArgmax(px, pz)].map;
    L.g = g; L.tex = tex; L.cols = [['#9ec8e8', '#c8e0f0', '#f4d8b0'], [gr, '#3f6a2e', '#8aa84a', '#c8b46a']]; L.strokes = 0;
  } else if (kind === 'lecture') {
    const book = new THREE.Group(); book.position.set(0, 0.5, -0.3); book.rotation.x = -0.9; props.add(book);
    for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.17, 0.012), pm('#f4efe2')); p.position.set(sx * 0.068, 0, 0); p.rotation.y = -sx * 0.25; book.add(p); }
    const cover = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.008), pm('#8e3a2e')); cover.position.z = -0.012; book.add(cover);
    L.page = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.16).translate(0.06, 0, 0), new THREE.MeshLambertMaterial({ color: 0xf8f4ea, side: THREE.DoubleSide })); L.page.position.z = 0.01; book.add(L.page); L.flip = R(3, 5);
  } else if (kind === 'photo') {
    const cam = new THREE.Group(); cam.position.set(0, 0.68, -0.3); props.add(cam);
    cam.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.13, 0.08), pm('#2a2c30')));
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.07, 12).rotateX(Math.PI / 2), pm('#4a4e56')); lens.position.z = -0.07; cam.add(lens);
    L.flash = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); L.flash.position.set(0, 0.03, -0.12); cam.add(L.flash);
    L.shot = R(2, 3); L.base = a.face;
  } else if (kind === 'musique') {
    const lute = new THREE.Group(); lute.position.set(0.05, 0.45, -0.26); lute.rotation.set(-0.3, 0.2, 0.9); props.add(lute);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8).scale(1, 1.25, 0.45), pm('#b8763a')); lute.add(body);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.32, 0.02), pm('#5e4128')); neck.position.y = 0.27; lute.add(neck);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.03, 10), pm('#2a1c10')); hole.position.set(0, 0.02, 0.052); lute.add(hole);
    L.lute = lute;
  } else if (kind === 'piquenique') {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d');
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.fillStyle = (i + j) % 2 ? '#d8443a' : '#f4efe2'; g.fillRect(i * 8, j * 8, 8, 8); }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter;
    const blanket = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.2).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: tex })); blanket.material.userData.ownMap = true; blanket.position.set(0, 0.025, -0.25); blanket.receiveShadow = true; props.add(blanket);
    const basket = new THREE.Group(); basket.position.set(0.5, 0, -0.55); props.add(basket);
    basket.add(meshAt(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.24), pm('#b08a52')), 0, 0.11, 0));
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.015, 5, 14, Math.PI), pm('#8a6a3e')); handle.position.y = 0.2; basket.add(handle);
    props.add(meshAt(new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), pm('#d8443a')), -0.3, 0.07, -0.6));
    props.add(meshAt(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.22, 8), pm('#3f7a4a')), 0.2, 0.13, -0.75));
    props.add(meshAt(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 12), pm('#f4efe2')), -0.1, 0.04, -0.7));
    blanket.geometry.dispose(); blanket.geometry = new THREE.PlaneGeometry(1.5, 1.2, 6, 5).rotateX(-Math.PI / 2);   // maillage pour épouser le terrain
    L.blanket = blanket; props.children.forEach(o => { o.userData.by = o.position.y; });
  } else if (kind === 'abri' && ctx.tree) {
    const t = ctx.tree, dx = px - t.x, dz = pz - t.z, l = Math.hypot(dx, dz) || 1;
    a.goto = V(t.x + dx / l * (t.r + 0.45), 0, t.z + dz / l * (t.r + 0.45)); a.face = faceAngle(dx / l, dz / l);   // dos au tronc
    a.back = a.goto.clone(); a.snap = V(t.x + dx / l * (t.r * 0.62 + 0.2), 0, t.z + dz / l * (t.r * 0.62 + 0.2));   // puis tout contre l'écorce
  }
  props.traverse(o => { if (o.isMesh) { o.castShadow = true; o.userData.char = true; } });
  return a;
}
function startActivity(kind, ctx = {}) { endActivity(); act = buildActivity(kind, ctx); }
function disposeActivity(a, owner = player) {
  owner.remove(a.props);
  a.props.traverse(o => { if (o.geometry && o.geometry !== P.reef.fish) o.geometry.dispose(); if (o.isSprite) o.material.dispose(); if (o.material?.userData?.ownMap) o.material.map.dispose(); });
  const g = owner.userData.char.group; g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); owner.userData.char.setEyes?.(false); owner.userData.char.look?.(null); owner.userData.char.sleep?.(0);
  if (a.back) { owner.position.x = a.back.x; owner.position.z = a.back.z; }   // on se décolle du tronc avant de repartir
}
function endActivity() {
  if (!act) return; strollStuck = null;
  if (act.retTo && stroll) strollRet = { p: act.retTo, t: 0 };
  disposeActivity(act); act = null; actCool = R(30, 70); lastBiome = null;
}
// appelé à chaque image par updatePlayer quand la balade est active (renvoie la direction de marche, ou null pour rester sur place)
function updateActivity(dt) {
  if (!act) {
    if ((actCool -= dt) > 0) return false;
    const ctx = pickActivity(); if (!ctx) { actCool = 4; return false; }
    startActivity(ctx.kind, ctx); return true;
  }
  act.t += dt;
  if (act.goto) return true;   // on marche d'abord jusqu'au tronc
  if (act.look > 0) { if ((act.look -= dt) <= 0) { act.t = 0; act.props.visible = true; player.userData.char.look?.(null); } return true; }   // contemplation avant l'activité
  if (act.t > act.dur) { endActivity(); return false; }
  return true;
}
function animateActivity(dt, a = act, owner = player, wy = WL - player.position.y) {   // wy : niveau de l'eau dans le repère du personnage
  if (!a) return;
  const t = performance.now() / 1000, L = a.d, ch = owner.userData.char, g = ch.group;
  if (!a.goto && !(a.look > 0) && a.snap) { const k2 = Math.min(1, dt * 3); owner.position.x += (a.snap.x - owner.position.x) * k2; owner.position.z += (a.snap.z - owner.position.z) * k2; }
  if (!a.goto) { let da = a.face - owner.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da)); owner.rotation.y += da * Math.min(1, dt * 4); }
  if (a.goto || a.look > 0) {   // en chemin, puis debout à regarder le paysage : lents coups d'œil, une inspiration
    g.position.set(0, 0, 0); g.rotation.set(0, 0, 0);
    if (a.goto) ch.look?.(null);
    else { const sw = Math.sin(t * 0.55 + (a.lph ??= R(0, 6))); ch.look?.(Math.sign(sw) * Math.pow(Math.abs(sw), 0.5) * 0.8 * Math.min(1, a.t)); g.scale.y = 1 + Math.sin(t * 1.3) * 0.008; }
    return;
  }
  g.scale.y = 1;
  // posture
  const k = Math.min(1, a.t * 2);
  if (a.goto) { g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); }
  else if (a.pose === 'sit') { g.position.y = -0.14 * k; g.rotation.x = 0.08 * k; }
  else if (a.pose === 'doze') {   // somnole debout : balancier lent, qui s'emballe parfois puis se rattrape
    ch.setEyes?.(a.t > 0.4); ch.sleep?.(k * 0.75);
    const sway = Math.sin(t * 0.8) * 0.045 + Math.sin(t * 0.31) * 0.025, dip = Math.max(0, Math.sin(t * 0.37)) ** 6 * 0.12;
    g.position.y = 0; g.rotation.z = sway * k; g.rotation.x = (0.04 + dip + Math.sin(t * 0.55) * 0.02) * k;
  }
  else if (a.pose === 'side') { g.rotation.z = Math.PI / 2 * k; g.position.set(0.05 * k, 0.17 * k, 0); }
  // pique-nique : la nappe et ce qui est posé dessus épousent le terrain (sinon, en pente, la nappe passe sous le sol)
  if (L.blanket && owner === player) {
    const ox = owner.position.x, oz = owner.position.z, oy = owner.position.y, c = Math.cos(owner.rotation.y), s = Math.sin(owner.rotation.y);
    const gy = (x, z) => height(ox + x * c + z * s, oz - x * s + z * c) - oy;
    const pa = L.blanket.geometry.attributes.position, bp = L.blanket.position;
    for (let i = 0; i < pa.count; i++) pa.setY(i, gy(pa.getX(i) + bp.x, pa.getZ(i) + bp.z) + 0.03 - bp.y);
    pa.needsUpdate = true; L.blanket.geometry.computeVertexNormals(); L.blanket.geometry.computeBoundingSphere();
    for (const o of a.props.children) if (o !== L.blanket && o.userData.by !== undefined) o.position.y = o.userData.by + gy(o.position.x, o.position.z);
  }
  // effets qui flottent (z, notes, anneaux)
  for (let i = a.fx.length - 1; i >= 0; i--) {
    const f = a.fx[i], o = f.o; o.userData.t += dt; const u = o.userData.t;
    if (f.kind === 'ring') { o.scale.setScalar(0.05 + u * 0.6); o.material.opacity = Math.max(0, 0.6 - u * 0.4); if (u > 1.5) { a.props.remove(o); o.geometry.dispose(); a.fx.splice(i, 1); } }
    else if (f.kind === 'glyph') { o.position.y += dt * 0.25; o.position.x += Math.sin(u * 3 + f.ph) * dt * 0.15; o.material.opacity = Math.min(1, u * 2) * Math.max(0, 1 - u / 2.4); if (u > 2.4) { a.props.remove(o); a.fx.splice(i, 1); } }
    else if (f.kind === 'stone') {   // ricochet : bonds de plus en plus courts sur l'eau
      const s = f.s; let rem = u * 6, x0 = 0, hop = 0, len = s.hops[0];
      while (hop < s.hops.length && rem > len) { rem -= len; x0 += len; hop++; len = s.hops[hop]; }
      if (hop >= s.hops.length) { a.props.remove(o); a.fx.splice(i, 1); continue; }
      const fr = rem / len, hgt = hop === 0 ? 0.7 : len * 0.12;
      o.position.set(s.dx * (x0 + rem), (hop === 0 ? lerp(0.75, s.wy, fr) : s.wy) + Math.sin(Math.PI * fr) * hgt, -(x0 + rem));
      if (hop > f.lastHop) { f.lastHop = hop; ripple(a, a.props, s.dx * x0, s.wy + 0.01, -x0); }
    }
  }
  const spawnGlyph = (ch2, color, x, y, z) => { const s = glyphSprite(ch2, color); s.position.set(x, y, z); s.material.opacity = 0; s.userData.t = 0; a.props.add(s); a.fx.push({ o: s, kind: 'glyph', ph: R(0, 6) }); };
  if (a.kind === 'ricochets' && (L.next -= dt) < 0) {
    L.next = R(2.2, 3.4);
    const hops = [3.2]; let l = 3.2; for (let i = 0, n = 3 + (rnd() * 4 | 0); i < n; i++) { l *= R(0.55, 0.75); hops.push(l); }
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.045, 0).scale(1, 0.45, 1), pm('#9a978c')); st.userData.t = 0; a.props.add(st);
    a.fx.push({ o: st, kind: 'stone', s: { hops, dx: R(-0.12, 0.12), wy: wy + 0.02 }, lastHop: 0 });
    g.rotation.y = 0.6; L.twist = 0.35;
  } else if (a.kind === 'ricochets' && L.twist > 0) { L.twist -= dt; g.rotation.y = 0.6 * Math.max(0, L.twist / 0.35); }
  else if (a.kind === 'peinture') {
    L.brush.position.set(0.1 + Math.sin(t * 5) * 0.12, 0.95 + Math.cos(t * 3.3) * 0.09, -0.78);
    L.brush.rotation.z = Math.sin(t * 5) * 0.4;
    if ((a.nextFx -= dt) < 0 && L.strokes < 70) {
      a.nextFx = 0.22; L.strokes++;
      const gg = L.g, sky = L.strokes < 30, y = sky ? R(0, 50) : R(45, 96), c = sky ? L.cols[0] : L.cols[1];
      gg.fillStyle = c[rnd() * c.length | 0]; gg.globalAlpha = 0.85; gg.beginPath(); gg.ellipse(R(0, 128), y, R(8, 22), R(3, 7), R(-0.3, 0.3), 0, 7); gg.fill();
      if (L.strokes === 55) { gg.fillStyle = '#2f5a35'; for (let i = 0; i < 6; i++) { const x = R(5, 123), hh = R(14, 30); gg.beginPath(); gg.moveTo(x - 5, 70); gg.lineTo(x, 70 - hh); gg.lineTo(x + 5, 70); gg.fill(); } }
      L.tex.needsUpdate = true;
    }
  } else if (a.kind === 'lecture') {
    if ((L.flip -= dt) < 0) { L.flip = R(4, 6); L.flipT = 0.001; }
    if (L.flipT) { L.flipT += dt; L.page.rotation.y = -Math.PI * Math.min(1, L.flipT / 0.6); if (L.flipT > 0.7) { L.flipT = 0; L.page.rotation.y = 0; } }
  } else if (a.kind === 'sieste' && (a.nextFx -= dt) < 0) { a.nextFx = 1.3; spawnGlyph('z', '#f4f0e2', 0.18, 1.0, -0.1); }
  else if (a.kind === 'musique') {
    L.lute.rotation.z = 0.9 + Math.sin(t * 6) * 0.05;
    if ((a.nextFx -= dt) < 0) { a.nextFx = R(0.5, 0.9); (owner === player && sndPluck(), 0); spawnGlyph(rnd() < 0.5 ? '♪' : '♫', ['#ffd36a', '#ff9fb2', '#9ad8ff', '#c8f08a'][rnd() * 4 | 0], R(-0.2, 0.3), 0.9, R(-0.3, 0)); }
  } else if (a.kind === 'contemple') {   // regarde le paysage : lents balayages à gauche et à droite, avec des arrêts
    const sw = Math.sin(t * 0.42 + (L.ph ??= R(0, 6)));
    ch.look?.(Math.sign(sw) * Math.pow(Math.abs(sw), 0.45) * 1.05);
  } else if (a.kind === 'photo') {
    if ((L.shot -= dt) < 0) { L.shot = R(2.5, 4); L.flashT = 0.001; a.face = L.base + R(-0.9, 0.9); }
    if (L.flashT) { L.flashT += dt; L.flash.material.opacity = Math.max(0, 1 - L.flashT * 6); L.flash.scale.setScalar(1 + L.flashT * 6); if (L.flashT > 0.3) L.flashT = 0; }
  }
}

// ════════════════════════════════════════════════════════════════════
//  Paysage sonore génératif (Web Audio, tout est synthétisé) : vent selon l'altitude, feuillage selon
//  la forêt, ressac et ruisseau selon l'eau proche, sillage selon la vitesse du bateau, oiseaux le jour,
//  cigales dans les pays chauds, grillons / grenouilles / chouette le soir, crépitement près d'un feu.
// ════════════════════════════════════════════════════════════════════
const WIND_K = 0.3;   // curseur Vent à 100 % = deux fois l'ancien niveau ; 25 % par défaut = moitié de l'ancien
const SND = { ctx: null, master: null, on: true, vAmb: 0.15, vMus: 0.6, vWind: 0.25, L: {}, gust: 0.5, gustT: 0, wave: 0, env: null, envT: 0, crk: 0, birdT: 1, ev: {} };
try { SND.on = localStorage.getItem('lisiere.sound') === '1'; const va = localStorage.getItem('lisiere.vAmb'), vm = localStorage.getItem('lisiere.vMus'); if (va !== null) SND.vAmb = +va; if (vm !== null) SND.vMus = +vm; const vw = localStorage.getItem('lisiere.vWind'); if (vw !== null) SND.vWind = +vw; } catch (e) {}
function sndInit(force) {
  if (SND.ctx || (ASSETS && !force)) return;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  const ctx = SND.ctx = new AC(), L = SND.L;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3; comp.connect(ctx.destination);
  SND.master = ctx.createGain(); SND.master.gain.value = 0; SND.master.connect(comp);
  SND.amb = ctx.createGain(); SND.amb.gain.value = SND.vAmb; SND.amb.connect(SND.master);   // bus ambiance (la musique a le sien)
  SND.wbus = ctx.createGain(); SND.wbus.gain.value = SND.vWind * WIND_K; SND.wbus.connect(SND.master);   // bus du vent, réglé à part
  // bruit blanc et bruit rose (en boucle)
  const mkNoise = (pink) => {
    const n = ctx.sampleRate * 4, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (pink) { b0 = 0.997 * b0 + w * 0.029; b1 = 0.985 * b1 + w * 0.032; b2 = 0.95 * b2 + w * 0.048; d[i] = (b0 + b1 + b2 + w * 0.02) * 2.2; } else d[i] = w; }
    return b;
  };
  SND.white = mkNoise(false); SND.pink = mkNoise(true);
  // une nappe = bruit → filtre(s) → gain → bus
  const bed = (buf, type, f, q, type2, f2, bus = SND.amb) => {
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.loopStart = Math.random(); src.start(0, Math.random() * 3);
    const flt = ctx.createBiquadFilter(); flt.type = type; flt.frequency.value = f; flt.Q.value = q;
    let last = flt; src.connect(flt);
    if (type2) { const f2n = ctx.createBiquadFilter(); f2n.type = type2; f2n.frequency.value = f2; flt.connect(f2n); last = f2n; }
    const g = ctx.createGain(); g.gain.value = 0; last.connect(g); g.connect(bus);
    return { src, flt, g };
  };
  L.wind = bed(SND.pink, 'lowpass', 400, 0.7, null, 0, SND.wbus);
  L.windHi = bed(SND.white, 'bandpass', 900, 0.6, null, 0, SND.wbus);                 // sifflement du vent en altitude
  L.leaves = bed(SND.white, 'highpass', 2600, 0.5, 'peaking', 5200);
  L.surf = bed(SND.pink, 'lowpass', 700, 0.4);
  L.brook = bed(SND.white, 'bandpass', 1500, 1.4, 'lowpass', 4000);
  L.hull = bed(SND.pink, 'bandpass', 600, 0.9);
  // cigales : bruit étroit vers 5 kHz, modulé en amplitude (stridulation)
  L.cicada = bed(SND.white, 'bandpass', 5200, 6);
  const am = ctx.createGain(); am.gain.value = 0.5; const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 34; const lg = ctx.createGain(); lg.gain.value = 0.5;
  lfo.connect(lg); lg.connect(am.gain); lfo.start(); L.cicada.g.disconnect(); L.cicada.g.connect(am); am.connect(SND.amb);
  // bus des petits sons ponctuels
  SND.fx = ctx.createGain(); SND.fx.gain.value = 0.9; SND.fx.connect(SND.amb);
  musInit(ctx);
  // réverbération propre à l'ambiance (cris lointains : chouette, loup, coucou…), même réponse que la musique
  SND.ambRevIn = ctx.createGain(); const arv = ctx.createConvolver(); arv.buffer = SND.rev.buffer; const arg = ctx.createGain(); arg.gain.value = 0.7;
  SND.ambRevIn.connect(arv); arv.connect(arg); arg.connect(SND.amb);
  SND.master.gain.setTargetAtTime(SND.on ? 0.85 : 0, ctx.currentTime, 1.5);
}
function sndResume() { if (!SND.on || ASSETS) return; sndInit(); if (SND.ctx && SND.ctx.state === 'suspended') SND.ctx.resume(); }
function setSound(on) {
  SND.on = on; try { localStorage.setItem('lisiere.sound', on ? '1' : '0'); } catch (e) {}
  const b = document.getElementById('mute'); if (b) { b.textContent = on ? '🔊' : '🔇'; b.classList.toggle('on', on); }
  if (on) sndResume();
  if (SND.ctx) SND.master.gain.setTargetAtTime(on ? 0.85 : 0, SND.ctx.currentTime, 0.4);
}
// ── petits sons ponctuels
const panNode = (ctx, p) => { const pn = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (pn) { pn.pan.value = p; pn.connect(SND.fx); return pn; } return SND.fx; };
function tone(type, f0, f1, t0, dur, vol, pan, filt) {
  const ctx = SND.ctx, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type;
  o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.02, dur * 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  let last = o; if (filt) { const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = filt; f.Q.value = 3; o.connect(f); last = f; }
  last.connect(g); g.connect(panNode(ctx, pan)); o.start(t0); o.stop(t0 + dur + 0.05);
}
function sndBird(kind) {
  const t = SND.ctx.currentTime + 0.02, pan = R(-0.85, 0.85), v = R(0.02, 0.06);
  if (kind === 'tropic') { const f = R(900, 1800); for (let i = 0; i < 3; i++) tone('sine', f * (1 + i * 0.25), f * (0.7 + i * 0.3), t + i * 0.22, 0.18, v, pan); return; }
  if (kind === 'gull') { for (let i = 0; i < 2 + (rnd() * 3 | 0); i++) tone('sawtooth', R(1300, 1500), R(700, 850), t + i * 0.32, 0.26, v * 0.45, pan, 1400); return; }
  const n = 2 + (rnd() * 5 | 0), f = R(2600, 5200), up = rnd() < 0.5, dt = R(0.07, 0.14);   // passereau : petites notes glissées
  for (let i = 0; i < n; i++) { const fi = f * (1 + (rnd() - 0.5) * 0.25); tone('sine', up ? fi * 0.8 : fi * 1.15, up ? fi * 1.2 : fi * 0.75, t + i * dt, dt * 0.8, v, pan); }
}
function sndCricket(v) { const t = SND.ctx.currentTime + 0.02, pan = R(-0.9, 0.9), f = R(4100, 4700); for (let i = 0; i < 3 + (rnd() * 2 | 0); i++) tone('sine', f, f * 0.99, t + i * 0.045, 0.03, 0.012 * v, pan); }
function sndFrog(v) { const t = SND.ctx.currentTime + 0.02, pan = R(-0.8, 0.8), f = R(110, 180); for (let i = 0; i < 2 + (rnd() * 3 | 0); i++) tone('square', f * 1.3, f, t + i * 0.16, 0.12, 0.018 * v, pan, 420); }
// ── faune sonore (cris lointains, jamais vus) : chaque voix est synthétisée à partir de quelques primitives
// sortie d'un cri : panoramique + envoi en réverbération (wet) pour les appels lointains
function ambOut(pan, wet) {
  const ctx = SND.ctx, n = ctx.createGain(); n.connect(panNode(ctx, pan));
  if (wet && SND.ambRevIn) { const s = ctx.createGain(); s.gain.value = wet; n.connect(s); s.connect(SND.ambRevIn); }
  return n;
}
// un cri : oscillateur avec glissé (f → fm → f1), vibrato, modulation d'amplitude (stridulation, trémolo) et filtre
function cry(t, o) {
  const ctx = SND.ctx, d = o.dur, os = ctx.createOscillator(), g = ctx.createGain(), fq = os.frequency, end = t + d + 0.05;
  os.type = o.type || 'sine'; fq.setValueAtTime(o.f, t);
  if (o.fm) fq.linearRampToValueAtTime(o.fm, t + d * (o.mt || 0.4));
  fq.linearRampToValueAtTime(o.f1 ?? o.f, t + d);
  if (o.vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = o.vibF || 6; lg.gain.value = o.vib; l.connect(lg); lg.connect(fq); l.start(t); l.stop(end); }
  const a = o.a ?? Math.min(0.025, d * 0.3);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.vol, t + a);
  if (o.hold) g.gain.setValueAtTime(o.vol, t + Math.max(a, d * o.hold));
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  let last = os;
  if (o.filt) { const f = ctx.createBiquadFilter(); f.type = o.ft || 'bandpass'; f.frequency.value = o.filt; f.Q.value = o.q || 3; last.connect(f); last = f; }
  if (o.am) {
    const m = ctx.createGain(); m.gain.value = 0.5; const l = ctx.createOscillator(); l.type = o.amType || 'sine'; l.frequency.value = o.am;
    const lg = ctx.createGain(); lg.gain.value = 0.5; l.connect(lg); lg.connect(m.gain); l.start(t); l.stop(end); last.connect(m); last = m;
  }
  last.connect(g); g.connect(ambOut(o.pan || 0, o.wet || 0)); os.start(t); os.stop(end);
}
// un souffle de bruit filtré (coup de bec, stridulation d'insecte)
function hiss(t, o) {
  const ctx = SND.ctx, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), d = o.dur;
  s.buffer = SND.white; f.type = 'bandpass'; f.frequency.value = o.f; f.Q.value = o.q || 3; s.connect(f); let last = f;
  if (o.am) {
    const m = ctx.createGain(); m.gain.value = 0.5; const l = ctx.createOscillator(); l.type = 'square'; l.frequency.value = o.am;
    const lg = ctx.createGain(); lg.gain.value = 0.5; l.connect(lg); lg.connect(m.gain); l.start(t); l.stop(t + d + 0.05); last.connect(m); last = m;
  }
  const a = o.a ?? 0.002;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.vol, t + a);
  if (o.hold) g.gain.setValueAtTime(o.vol, t + d * o.hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  last.connect(g); g.connect(ambOut(o.pan || 0, o.wet || 0)); s.start(t, R(0, 3), d + 0.05);
}
const VOX = {
  // chouette hulotte : « hou… » puis « hou-hou-houuu » chevrotant ; parfois le « kiwitt » de la femelle
  owl(t, pan) {
    if (rnd() < 0.3) { cry(t, { type: 'sawtooth', f: 1500, fm: 1850, mt: 0.3, f1: 1300, dur: 0.38, vol: 0.016, filt: 1700, q: 2, pan, wet: 0.6 }); return; }
    const k = R(0.95, 1.05);
    cry(t, { f: 400 * k, f1: 370 * k, dur: 0.55, a: 0.08, vol: 0.045, pan, wet: 0.6 });
    cry(t + 1.6, { f: 380 * k, f1: 395 * k, dur: 0.16, a: 0.03, vol: 0.03, pan, wet: 0.6 });
    cry(t + 1.85, { f: 390 * k, f1: 400 * k, dur: 0.14, a: 0.03, vol: 0.028, pan, wet: 0.6 });
    cry(t + 2.1, { f: 410 * k, fm: 420 * k, f1: 350 * k, dur: 1.0, a: 0.06, vol: 0.045, vib: 7, vibF: 7, pan, wet: 0.6 });
  },
  // petit-duc : un « tiou » flûté, répété toutes les 2-3 s
  scops(t, pan) { const f = R(1120, 1240); for (let i = 0, n = 3 + (rnd() * 4 | 0); i < n; i++) cry(t + i * R(2.3, 2.8), { f, f1: f * 0.97, dur: 0.2, a: 0.04, vol: 0.03, pan, wet: 0.45 }); },
  // engoulevent : un long ronronnement mécanique dont le régime change
  nightjar(t, pan) { const d = R(2.5, 5), f = R(1000, 1250); cry(t, { f, fm: f * 1.12, mt: 0.6, f1: f * 0.92, dur: d, a: 0.25, hold: 0.85, vol: 0.016, am: R(36, 44), amType: 'square', pan, wet: 0.35 }); },
  // pic : un tambourinage rapide qui s'éteint
  woodpecker(t, pan) { const n = 10 + (rnd() * 12 | 0), r = R(15, 21), f = R(850, 1300); for (let i = 0; i < n; i++) hiss(t + i / r, { f, q: 5, dur: 0.018, vol: 0.12 * (1 - i / n * 0.6), pan, wet: 0.45 }); },
  // coucou : « cou-cou » posé, deux à cinq fois
  cuckoo(t, pan) { const k = R(0.95, 1.05); for (let i = 0, n = 2 + (rnd() * 4 | 0); i < n; i++) { const ti = t + i * 0.78; cry(ti, { f: 690 * k, f1: 660 * k, dur: 0.22, a: 0.03, vol: 0.04, pan, wet: 0.55 }); cry(ti + 0.27, { f: 565 * k, f1: 545 * k, dur: 0.34, a: 0.03, vol: 0.035, pan, wet: 0.55 }); } },
  // pigeon ramier / tourterelle : roucoulement grave
  dove(t, pan) {
    const f = R(400, 470), pat = rnd() < 0.5 ? [[0.25, 1], [0.5, 1.12], [0.25, 1], [0.3, 0.98], [0.3, 0.98]] : [[0.3, 1], [0.45, 1.1], [0.35, 0.95]];
    let ti = t; for (const [d, m] of pat) { cry(ti, { f: f * m * 0.97, f1: f * m, dur: d, a: 0.06, vol: 0.03, pan, wet: 0.3 }); ti += d + 0.08; }
  },
  // merle : phrase flûtée, quelques notes glissées puis un gazouillis aigu
  blackbird(t, pan) {
    let ti = t; for (let i = 0, n = 4 + (rnd() * 5 | 0); i < n; i++) { const f = R(1400, 2900), d = R(0.08, 0.26); cry(ti, { f, fm: f * R(0.9, 1.15), f1: f * R(0.85, 1.1), dur: d, vol: 0.03, vib: f * 0.012, vibF: 20, pan, wet: 0.25 }); ti += d + R(0.03, 0.1); }
    for (let i = 0; i < 2 + (rnd() * 3 | 0); i++) { const f = R(4500, 6500); cry(ti, { f, f1: f * 0.8, dur: 0.04, vol: 0.012, pan }); ti += 0.05; }
  },
  // corneille « kraa » ; grand corbeau « kronk » plus grave
  crow(t, pan) { for (let i = 0, n = 2 + (rnd() * 3 | 0); i < n; i++) cry(t + i * R(0.4, 0.55), { type: 'sawtooth', f: R(560, 640), f1: R(470, 520), dur: 0.28, vol: 0.028, filt: 1300, q: 2, vib: 25, vibF: 40, pan, wet: 0.35 }); },
  raven(t, pan) { for (let i = 0, n = 1 + (rnd() * 3 | 0); i < n; i++) cry(t + i * R(0.6, 0.9), { type: 'sawtooth', f: R(320, 360), f1: R(270, 300), dur: 0.32, vol: 0.03, filt: 800, q: 2.5, vib: 18, vibF: 30, pan, wet: 0.5 }); },
  // alouette : longue cascade de notes aiguës qui tombe du ciel
  skylark(t, pan) { let ti = t; const n = 25 + (rnd() * 25 | 0); for (let i = 0; i < n; i++) { const f = R(2600, 5400), d = R(0.035, 0.1); cry(ti, { f, f1: f * R(0.8, 1.25), dur: d, vol: 0.016 * Math.sin(Math.PI * (i + 0.5) / n), pan, wet: 0.3 }); ti += d + R(0.005, 0.04); } },
  // sauterelles / criquets : un frottement aigu et sec
  grasshopper(t, pan) { hiss(t, { f: R(6500, 8500), q: 3, dur: R(0.6, 1.6), a: 0.05, hold: 0.8, vol: 0.045, am: R(22, 34), pan }); },
  // marmotte : sifflet d'alerte strident
  marmot(t, pan) { for (let i = 0, n = 1 + (rnd() * 3 | 0); i < n; i++) cry(t + i * R(0.45, 1.4), { f: 2900, fm: 3150, mt: 0.2, f1: 2400, dur: 0.18, a: 0.01, vol: 0.035, pan, wet: 0.6 }); },
  // buse / aigle : « piiiyou » qui plane
  buzzard(t, pan) { for (let i = 0, n = 1 + (rnd() * 2 | 0); i < n; i++) cry(t + i * R(1.4, 2.2), { f: 2200, fm: 2500, mt: 0.15, f1: 1450, dur: 0.95, a: 0.05, vol: 0.02, vib: 40, vibF: 12, pan, wet: 0.65 }); },
  // clarines d'un troupeau lointain : quelques coups irréguliers, partiels inharmoniques
  cowbell(t, pan) {
    const f = R(470, 640); let ti = t;
    for (let i = 0, n = 2 + (rnd() * 4 | 0); i < n; i++) { const v = R(0.5, 1); [[1, 1], [2.32, 0.5], [3.73, 0.3], [5.1, 0.15]].forEach(([m, gn]) => cry(ti, { f: f * m, dur: R(0.7, 1.3) / Math.sqrt(m), a: 0.003, vol: 0.014 * gn * v, pan, wet: 0.5 })); ti += R(0.2, 0.7); }
  },
  // loup : long hurlement, parfois repris par un second
  wolf(t, pan) {
    const one = (ti, k, p) => { const d = R(2.5, 3.6); cry(ti, { f: 380 * k, fm: 570 * k, mt: 0.25, f1: 420 * k, dur: d, a: 0.4, vol: 0.026, vib: 6, vibF: 5, pan: p, wet: 0.85 }); cry(ti, { type: 'triangle', f: 760 * k, fm: 1140 * k, mt: 0.25, f1: 840 * k, dur: d, a: 0.4, vol: 0.006, vib: 12, vibF: 5, pan: p, wet: 0.85 }); };
    one(t, R(0.92, 1.08), pan); if (rnd() < 0.5) one(t + R(1, 2), R(1.05, 1.2), clamp(pan + R(-0.4, 0.4), -1, 1));
  },
  // plongeon huard : plainte modulée sur le lac, puis trémolo
  loon(t, pan) {
    cry(t, { f: 620, fm: 950, mt: 0.35, f1: 870, dur: 2.4, a: 0.3, vol: 0.026, vib: 8, vibF: 5, pan, wet: 0.85 });
    if (rnd() < 0.5) cry(t + 2.6, { f: 880, f1: 650, dur: 1.4, a: 0.1, vol: 0.022, am: 9, pan, wet: 0.85 });
  },
  // oies sauvages : un vol qui passe d'un côté à l'autre en cacardant
  geese(t, pan) {
    const n = 6 + (rnd() * 8 | 0), p0 = rnd() < 0.5 ? -0.9 : 0.9; let ti = t;
    for (let i = 0; i < n; i++) { cry(ti, { type: 'sawtooth', f: R(380, 470), f1: R(320, 360), dur: 0.16, vol: 0.02, filt: 900, q: 2.5, pan: p0 * (1 - 2 * i / (n - 1)), wet: 0.4 }); ti += R(0.18, 0.5); }
  },
  // canard colvert : « couin couin » descendants
  duck(t, pan) { const k = R(0.9, 1.1); for (let i = 0, n = 3 + (rnd() * 4 | 0); i < n; i++) cry(t + i * 0.2, { type: 'sawtooth', f: 340 * k * (1 - i * 0.03), f1: 270 * k, dur: 0.16, vol: 0.028 * (1 - i * 0.1), filt: 1100, q: 4, pan, wet: 0.25 }); },
  // héron : un « fraank » rauque
  heron(t, pan) { cry(t, { type: 'sawtooth', f: 260, f1: 170, dur: 0.45, vol: 0.032, filt: 700, q: 1.5, vib: 30, vibF: 30, pan, wet: 0.55 }); },
  // rousserolle des roseaux : bavardage de motifs répétés
  warbler(t, pan) { let ti = t; for (let i = 0, n = 5 + (rnd() * 6 | 0); i < n; i++) { const f = R(1800, 4500), d = R(0.04, 0.08), r = 2 + (rnd() * 2 | 0); for (let j = 0; j < r; j++) { cry(ti, { type: rnd() < 0.4 ? 'triangle' : 'sine', f, f1: f * R(0.75, 1.2), dur: d, vol: 0.016, pan }); ti += d + 0.035; } } },
  // rainette : « kré-kré-kré » rapide
  rainette(t, pan) { const f = R(1600, 2000); for (let i = 0, n = 6 + (rnd() * 8 | 0); i < n; i++) cry(t + i * 0.085, { type: 'square', f, f1: f * 0.95, dur: 0.045, vol: 0.012, filt: f, q: 4, pan }); },
  // grenouille arboricole tropicale : « co-kii »
  treefrog(t, pan) { const k = R(0.85, 1.2); cry(t, { f: 1000 * k, f1: 1150 * k, dur: 0.08, vol: 0.022, pan, wet: 0.2 }); cry(t + 0.12, { f: 1900 * k, f1: 2300 * k, dur: 0.14, vol: 0.022, pan, wet: 0.2 }); },
  // perroquet : cri rauque et vibré
  parrot(t, pan) { for (let i = 0, n = 1 + (rnd() * 3 | 0); i < n; i++) cry(t + i * R(0.35, 0.6), { type: 'sawtooth', f: R(1100, 1500), fm: R(1600, 1900), f1: R(800, 1000), dur: R(0.25, 0.4), vol: 0.018, filt: 2200, q: 1.5, vib: 120, vibF: 35, pan, wet: 0.3 }); },
  // bouscarle chanteuse (bambouseraie) : longue note tenue puis « ho-ké-kyo »
  uguisu(t, pan) {
    cry(t, { f: 1050, f1: 1090, dur: 1.1, a: 0.15, vol: 0.03, pan, wet: 0.5 });
    cry(t + 1.25, { f: 2300, f1: 2100, dur: 0.12, vol: 0.03, pan, wet: 0.5 }); cry(t + 1.42, { f: 1700, f1: 1900, dur: 0.1, vol: 0.028, pan, wet: 0.5 });
    cry(t + 1.58, { f: 2700, fm: 3000, mt: 0.3, f1: 2600, dur: 0.38, vol: 0.03, vib: 30, vibF: 15, pan, wet: 0.5 });
  },
  // grillon-clochette : « riiin » cristallin
  bellcricket(t, pan) { cry(t, { f: R(4300, 4800), dur: R(0.4, 0.7), a: 0.04, hold: 0.7, vol: 0.011, am: R(45, 60), pan }); },
  // hyène : « whouup » montants, au loin
  hyena(t, pan) { for (let i = 0, n = 2 + (rnd() * 2 | 0); i < n; i++) cry(t + i * 1.5, { f: 300 + i * 30, f1: 900 + i * 80, dur: 1.1, a: 0.2, vol: 0.022, vib: 10, vibF: 6, pan, wet: 0.85 }); },
  // coyote : jappements puis hurlement
  coyote(t, pan) { let ti = t; for (let i = 0, n = 3 + (rnd() * 3 | 0); i < n; i++) { cry(ti, { f: R(750, 900), f1: R(1000, 1250), dur: 0.12, vol: 0.02, pan, wet: 0.8 }); ti += R(0.14, 0.25); } cry(ti + 0.1, { f: 700, fm: 1100, mt: 0.3, f1: 600, dur: 1.6, a: 0.15, vol: 0.022, vib: 15, vibF: 6, pan, wet: 0.85 }); },
  // goéland : grand cri « kyaou » suivi d'un rire « ha-ha-ha »
  gullLaugh(t, pan) {
    cry(t, { type: 'sawtooth', f: R(1450, 1650), fm: 1800, mt: 0.2, f1: 900, dur: 0.38, vol: 0.018, filt: 1600, q: 2, pan, wet: 0.35 });
    for (let i = 0, n = 3 + (rnd() * 4 | 0); i < n; i++) cry(t + 0.5 + i * 0.16, { type: 'sawtooth', f: 1300, f1: 1080, dur: 0.1, vol: 0.016, filt: 1500, q: 2, pan, wet: 0.35 });
  },
  // huîtrier pie : « kli-kli-kli » perçants qui s'accélèrent
  oystercatcher(t, pan) { let ti = t; for (let i = 0, n = 6 + (rnd() * 7 | 0); i < n; i++) { cry(ti, { type: 'triangle', f: 3200, f1: 2700, dur: 0.08, vol: 0.016, pan, wet: 0.3 }); ti += 0.17 - i * 0.006; } },
  // martin-pêcheur : sifflement aigu et bref le long de l'eau
  kingfisher(t, pan) { for (let i = 0, n = 1 + (rnd() * 2 | 0); i < n; i++) cry(t + i * 0.3, { f: 6600, f1: 6000, dur: 0.22, vol: 0.013, pan }); },
};
// déclenche une voix : taux (appels / s), délai minimal entre deux appels, position stéréo qui reste un moment la même
function vox(id, rate, cd) {
  const ev = SND.ev; if ((ev[id] = (ev[id] || 0) - SND.dt) > 0 || rnd() >= SND.dt * rate) return;
  ev[id] = cd; if (ev[id + 'p'] === undefined || rnd() < 0.35) ev[id + 'p'] = R(-0.85, 0.85);
  VOX[id](SND.ctx.currentTime + 0.02, ev[id + 'p']);
}
function sndCrackle(v) {   // éclat de bois : un grain de bruit très court
  const ctx = SND.ctx, s = ctx.createBufferSource(); s.buffer = SND.white; const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = R(1500, 4000);
  const g = ctx.createGain(), t = ctx.currentTime + 0.01, d = R(0.01, 0.05); g.gain.setValueAtTime(R(0.05, 0.16) * v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(f); f.connect(g); g.connect(panNode(ctx, R(-0.3, 0.3))); s.start(t, R(0, 3), d + 0.02);
}
const LUTE = [0, 2, 4, 7, 9, 12, 14, 16];   // pentatonique
function sndPluck() {
  if (!SND.ctx || !SND.on) return;
  const t = SND.ctx.currentTime + 0.01, f = 220 * Math.pow(2, LUTE[rnd() * LUTE.length | 0] / 12);
  tone('triangle', f, f * 0.998, t, 1.4, 0.06, R(-0.2, 0.2)); tone('sine', f * 2, f * 1.996, t, 0.8, 0.025, R(-0.2, 0.2));
}
// ── sous terre : le dehors se tait ; souffle grave de la roche, gouttes qui tombent et résonnent,
// le vent qui siffle doucement près des avens et de la bouche
function caveDrip(v) {
  const ctx = SND.ctx, t = ctx.currentTime + 0.01, f = R(900, 2400), pan = R(-0.9, 0.9);
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine';
  o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * R(1.6, 2.4), t + 0.05);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05 * v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(g); const pn = panNode(ctx, pan); g.connect(pn); g.connect(SND.ambRevIn); o.start(t); o.stop(t + 0.15);
}
function caveSound(dt, now) {
  const L = SND.L, set = (p, v, tc = 0.6) => p.setTargetAtTime(v, now, tc), C = CAVE.L, p = player.position;
  let ex = 99; if (C) { ex = Math.hypot(p.x - C.ex, p.z - C.ez); for (const h of C.holes) ex = Math.min(ex, Math.hypot(p.x - h.x, p.z - h.z)); }
  const rq = C && C.rivAt ? C.rivAt(p.x, p.z) : null, riv = rq ? smooth(12, 1, rq.d) : 0;
  const air = smooth(14, 1, ex), pool = C && C.pool ? smooth(9, 2, Math.hypot(p.x - C.pool.x, p.z - C.pool.z)) : 0;
  set(L.wind.g.gain, 0.05 + air * 0.08); set(L.wind.flt.frequency, 140 + air * 260);   // souffle grave, plus clair près d'une sortie
  set(L.windHi.g.gain, air * 0.012); set(L.windHi.flt.frequency, 1300);
  for (const k of ['leaves', 'cicada', 'hull']) set(L[k].g.gain, 0, 0.3);
  set(L.surf.g.gain, 0.02 + riv * 0.05, 1); set(L.surf.flt.frequency, 160 + riv * 220, 1);
  set(L.brook.g.gain, Math.max(pool * 0.03, riv * 0.055), 0.3); set(L.brook.flt.frequency, 1400 + Math.random() * 500, 0.05);
  if (rnd() < dt * (0.9 + pool * 3)) caveDrip(0.5 + rnd() * 0.5);
}
// ── environnement autour du joueur (recalculé quelques fois par seconde)
function sndEnv() {
  const px = player.position.x, pz = player.position.z, h = height(px, pz), w = biomeW(px, pz);
  let dW = 99, dSea = 99;
  for (const r of [2, 5, 9, 15, 24]) { for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283, x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r; if (height(x, z) < WL - 0.1) { dW = Math.min(dW, r); if (biomeW(x, z)[BI.littoral] > 0.4) dSea = Math.min(dSea, r); } } if (dW < 99) break; }
  let fire = 99, spring = 99, casc = 99;
  for (const m of marksAround(px, pz)) {
    if (m.kind === 'feu' || m.kind === 'tente') fire = Math.min(fire, Math.hypot(m.x - px, m.z - pz));
    else if (m.kind === 'source') spring = Math.min(spring, markDist(m, px, pz));
    else if (m.kind === 'cascade') casc = Math.min(casc, markDist(m, px, pz));
  }
  const rv = riverAt(px, pz), dRiv = rv && rv.ws > WL + 0.03 && rv.fade > 0.3 ? Math.max(0, rv.d - rv.w) : 99;   // rivière de montagne (au-dessus de la mer)
  return { h, w: Float32Array.from(w), tree: forestDensity(px, pz, h), dW, dSea, river: nearRiver(px, pz, 14), fire, spring, casc, dRiv, rap: rv ? clamp((rv.sl || 0) * 12) : 0 };
}
function updateSound(dt) {
  if (!SND.ctx || !SND.on || SND.ctx.state !== 'running') return;
  const ctx = SND.ctx, now = ctx.currentTime, L = SND.L;
  if ((SND.envT -= dt) <= 0 || !SND.env) { SND.envT = 0.35; SND.env = sndEnv(); }
  const E = SND.env, w = E.w;
  if (CAVE.active) { caveSound(dt, now); musTick(dt); return; }
  // rafales : marche aléatoire lente
  if ((SND.gustT -= dt) <= 0) { SND.gustT = R(1.5, 4); SND.gustTo = clamp(SND.gust + R(-0.45, 0.45), 0.1, 1); }
  SND.gust += ((SND.gustTo ?? 0.5) - SND.gust) * Math.min(1, dt * 0.6);
  const ES = EDGE.s;
  if (ES.ridge > 0.05 && (SND.gustT > 1.4)) SND.gustT = R(0.4, 1.2);   // crête : rafales plus courtes et plus vives
  const g = SND.gust * (1 + ES.ridge * 0.6 * EDGE.gust) * (1 - ES.mist * 0.55) * (1 + ES.shore * 0.25 * Math.sin(SND.wave * 6.283)) * (1 + ES.border * (((EDGE.Ps && EDGE.Ps.wind) ?? 1) - 1 + ((EDGE.Ps && EDGE.Ps.gust) || 0) * 0.5 * EDGE.gust)), alt = smooth(2, SNOWLINE + 2, E.h), night = clamp((winMat.emissiveIntensity - 0.3) / 1.2);
  const hour = cycle.on ? cycle.hour : 12, dusk = cycle.on ? Math.max(smooth(17, 20.5, hour) * smooth(23, 21, hour), smooth(4, 6, hour) * smooth(7.5, 6, hour)) : 0;
  const day = 1 - night, hot = w[BI.savane] + w[BI.maquis] + w[BI.desert] * 0.4 + w[BI.littoral] * 0.5 + w[BI.tropic] * 0.6 + w[BI.prairie] * 0.3;
  const open = 1 - clamp(E.tree * 1.2), boat = sail.boat ? Math.abs(sail.speed) / (sail.boat.userData.vmax || 5) : 0;
  const set = (p, v, tc = 0.5) => p.setTargetAtTime(v, now, tc);
  // vent : plus fort en altitude et dans les étendues ouvertes (steppe, lande, mer) ; sifflement aigu en montagne
  set(L.wind.g.gain, (0.05 + alt * 0.22 + open * 0.05 + (w[BI.steppe] + w[BI.lande]) * 0.08 + w[BI.littoral] * 0.04 + boat * 0.06) * (0.45 + g * 0.8) * (1 + wx.wind * 1.3), 0.8);   // plus fort par gros temps
  set(L.wind.flt.frequency, 260 + alt * 700 + g * 380, 0.8);
  set(L.windHi.g.gain, (alt * alt * 0.05 + ES.ridge * 0.03) * g, 1);
  set(L.windHi.flt.frequency, 700 + g * 900, 1);
  // feuillage : bruissement selon la densité des arbres et les rafales
  set(L.leaves.g.gain, clamp(E.tree * 1.3) * (1 - w[BI.desert]) * (0.015 + g * g * 0.07) * (1 - alt * 0.5) * (1 + wx.wind * 1.5), 0.4);
  // mer : ressac en houles lentes ; ruisseau / lac : clapotis continu
  // source : gargouillis ; cascade : grondement sourd qui monte quand on s'approche
  const casc = smooth(30, 2, E.casc ?? 99), sea = smooth(28, 3, E.dSea), fresh = Math.max(E.river ? smooth(16, 3, E.dW) : 0, (1 - sea) * smooth(10, 2, E.dW) * 0.6, smooth(12, 1, E.spring ?? 99) * 0.9, casc, smooth(24, 1, E.dRiv) * (0.75 + 0.35 * E.rap));
  const rapid = smooth(20, 1, E.dRiv) * E.rap;   // rapides : un grondement en plus, comme une petite cascade
  SND.wave += dt / R(6.5, 7.5); const sw = 0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(SND.wave * Math.PI * 2)), 3);
  set(L.surf.g.gain, sea * (0.07 + 0.2 * sw) + boat * 0.04 + casc * casc * 0.16 + rapid * 0.08, 0.35);
  set(L.surf.flt.frequency, 380 + sw * 900 * sea + casc * (1 - sea) * 520, 0.35);
  set(L.brook.g.gain, fresh * (0.03 + 0.025 * Math.random()) + casc * 0.035, 0.05);
  set(L.brook.flt.frequency, 1100 + Math.random() * 900, 0.04);
  // bateau : sillage qui siffle avec la vitesse
  set(L.hull.g.gain, boat * 0.22 * (0.8 + Math.random() * 0.2), 0.15);
  set(L.hull.flt.frequency, 350 + boat * 900, 0.3);
  // cigales : pays chauds, plein jour, dans les arbres (pins, oliviers, palmiers) et surtout près de l'eau ; le chœur enfle et retombe
  const cicHot = clamp(w[BI.maquis] + w[BI.savane] * 0.7 + w[BI.littoral] * 0.9 + w[BI.tropic] * 0.5 + w[BI.mangrove] * 0.6 + w[BI.badlands] * 0.3 + w[BI.desert] * 0.25 + w[BI.prairie] * 0.2 + w[BI.bambou] * 0.3);
  const nearW = Math.max(sea, smooth(30, 4, E.dW));
  set(L.cicada.g.gain, cicHot * day * (cycle.on ? smooth(9.5, 12.5, hour) * smooth(20, 17.5, hour) : 1) * (0.35 + 0.65 * clamp(E.tree * 2.5)) * (0.5 + 0.9 * nearW) * (0.75 + 0.25 * Math.sin(now * 0.31)) * 0.02 * (1 - alt), 1.5);
  // évènements : oiseaux le jour, mouettes près de la mer, grillons et grenouilles le soir, chouette la nuit, feu de camp
  const r = rnd;
  const birds = day * (1 - alt * 0.8) * (0.25 + E.tree * 0.9 + w[BI.prairie] * 0.5 + w[BI.tropic] * 0.6) * (1 - w[BI.desert] * 0.9) * (1 + dusk * 0.8);
  if (r() < dt * birds * 0.9 * (1 + ES.edge * 1.5) * (1 - ES.mist * 0.6) * (1 - wx.prec * 0.85)) sndBird(w[BI.tropic] > 0.4 ? 'tropic' : 'song');
  if (r() < dt * day * (sea + ES.shore * 0.6) * 0.25) sndBird('gull');
  const crick = Math.max(night, dusk) * (1 - alt) * (0.4 + w[BI.prairie] + w[BI.savane] + w[BI.maquis] + w[BI.steppe] * 0.5) * (1 - w[BI.desert] * 0.5);
  if (r() < dt * crick * 5) sndCricket(Math.min(1, crick));
  if (r() < dt * night * (w[BI.marais] * 3 + fresh * 1.2)) sndFrog(1);
  // faune sonore de chaque biome selon l'heure (voix lointaines, jamais vues)
  SND.dt = dt;
  const fo = clamp(E.tree * 1.4), decid = w[BI.foret] + w[BI.automne] + w[BI.clairiere] * 0.7, conif = w[BI.pinede] + w[BI.taiga] + w[BI.montagne] * (1 - alt);
  const eve = Math.max(night, dusk), dawn = cycle.on ? smooth(4.5, 6, hour) * smooth(8.5, 6.5, hour) : 0, heat = cycle.on ? smooth(9, 12, hour) * smooth(19.5, 16.5, hour) : 1;
  const low = 1 - alt * 0.8;
  // forêts : pic, coucou, merle, pigeon le jour ; hulotte le soir et la nuit
  vox('woodpecker', day * fo * (decid + conif) * 0.06, 8);
  vox('cuckoo', day * low * (w[BI.foret] * 0.6 + w[BI.clairiere] + w[BI.prairie] * 0.3 + w[BI.alpage] * 0.3 + w[BI.automne] * 0.3) * (1 + dawn) * 0.03, 25);
  vox('blackbird', day * low * (decid + w[BI.bambou] * 0.3) * (1 + dusk * 2 + dawn * 2) * 0.12, 4);
  vox('dove', day * low * (w[BI.maquis] + w[BI.savane] * 0.8 + w[BI.pinede] * 0.4 + decid * 0.3 + w[BI.badlands] * 0.3) * 0.04, 12);
  vox('owl', eve * fo * (decid + conif + w[BI.bambou] * 0.5) * 0.09, 9);
  // corvidés : corneilles des champs et des bois d'automne, grand corbeau des montagnes et des déserts
  vox('crow', day * low * (w[BI.automne] * 0.6 + w[BI.prairie] * 0.3 + w[BI.lande] * 0.4 + w[BI.steppe] * 0.3 + decid * 0.15) * 0.05, 10);
  vox('raven', day * (w[BI.montagne] + w[BI.desert] + w[BI.badlands] + w[BI.lande] * 0.5 + w[BI.taiga] * 0.4) * 0.035, 14);
  // pays chauds le soir : petit-duc, engoulevent ; savane : hyène ; canyons : coyote
  vox('scops', night * low * (w[BI.maquis] + w[BI.savane] * 0.5 + w[BI.littoral] * 0.5 + w[BI.badlands] * 0.3) * 0.05, 18);
  vox('nightjar', eve * low * open * (w[BI.lande] + w[BI.pinede] * 0.6 + w[BI.maquis] * 0.5 + w[BI.steppe] * 0.3) * 0.035, 15);
  vox('hyena', night * w[BI.savane] * 0.016, 30);
  vox('coyote', eve * (w[BI.badlands] + w[BI.desert] * 0.5 + w[BI.steppe] * 0.3) * 0.014, 35);
  // milieux ouverts : alouette, sauterelles en pleine chaleur, buse qui plane
  vox('skylark', day * open * low * (w[BI.prairie] + w[BI.steppe] + w[BI.alpage] + w[BI.lande] * 0.7) * 0.045, 10);
  vox('grasshopper', day * heat * open * low * (w[BI.prairie] + w[BI.savane] + w[BI.steppe] * 0.6 + w[BI.alpage] * 0.6 + w[BI.maquis] * 0.6 + w[BI.clairiere] * 0.5) * 0.3, 1.2);
  vox('buzzard', day * open * (w[BI.montagne] + w[BI.alpage] + w[BI.steppe] + w[BI.lande] + w[BI.badlands] + w[BI.savane] * 0.5 + w[BI.desert] * 0.5) * 0.022, 20);
  // montagne : marmottes et clarines dans les alpages ; loups la nuit dans la taïga
  vox('marmot', day * (w[BI.alpage] + w[BI.montagne] * 0.6 * (1 - alt)) * 0.04, 8);
  vox('cowbell', day * w[BI.alpage] * 0.14, 3);
  vox('wolf', night * (w[BI.taiga] + w[BI.montagne] * 0.7 + w[BI.steppe] * 0.5 + w[BI.pinede] * 0.3) * 0.014, 40);
  // lacs, rivières, marais : canards, héron, rousserolle, martin-pêcheur, rainettes ; plongeon sur les lacs du nord ; oies de passage
  const pond = Math.max(fresh, w[BI.marais] * 0.7);
  vox('duck', day * pond * 0.05, 8);
  vox('heron', (day + dusk) * (w[BI.marais] + w[BI.mangrove] * 0.5 + fresh * 0.4) * 0.02, 20);
  vox('warbler', day * w[BI.marais] * (1 + dawn) * 0.1, 4);
  vox('kingfisher', day * fresh * 0.03, 15);
  vox('rainette', night * (w[BI.marais] + fresh * 0.5) * 0.15, 3);
  vox('loon', eve * (w[BI.taiga] + w[BI.pinede] * 0.6) * Math.max(fresh, smooth(20, 4, E.dW) * (1 - sea)) * 0.05, 25);
  vox('geese', (day + dusk) * (w[BI.automne] + w[BI.marais] * 0.6 + w[BI.steppe] * 0.4 + w[BI.taiga] * 0.3) * 0.012, 45);
  // tropiques et bambous : perroquets, rainettes arboricoles la nuit ; bouscarle et grillons-clochettes
  vox('parrot', day * (w[BI.tropic] + w[BI.mangrove] * 0.5) * 0.07, 5);
  vox('treefrog', night * (w[BI.tropic] + w[BI.mangrove] + w[BI.bambou] * 0.3) * 1.2, 0.25);
  vox('uguisu', day * w[BI.bambou] * (1 + dawn) * 0.04, 15);
  vox('bellcricket', night * (w[BI.bambou] + w[BI.clairiere] * 0.3 + w[BI.foret] * 0.2) * 0.6, 0.8);
  // bord de mer : goélands qui rient, huîtriers sur l'estran
  vox('gullLaugh', day * sea * 0.06, 10);
  vox('oystercatcher', (day + dusk) * sea * 0.03, 20);
  if (E.fire < 12 && r() < dt * smooth(12, 2, E.fire) * 9) sndCrackle(smooth(12, 2, E.fire));
  musTick(dt);
}
// ── Musique générative : de rares « moments » de quelques phrases, entre de longs silences.
// Chaque biome a son mode, sa tonique et son instrument ; l'heure, l'altitude, le bateau et les activités la colorent.
const SC = {
  dorian: [0, 2, 3, 5, 7, 9, 10], aeolian: [0, 2, 3, 5, 7, 8, 10], majPent: [0, 2, 4, 7, 9], minPent: [0, 3, 5, 7, 10], lydian: [0, 2, 4, 6, 7, 9, 11],
  mixo: [0, 2, 4, 5, 7, 9, 10], phryg: [0, 1, 3, 5, 7, 8, 10], hijaz: [0, 1, 4, 5, 7, 8, 10], miyako: [0, 1, 5, 7, 8], fifths: [0, 7, 12, 19],
};
const MUS = {   // root : note MIDI de la tonique (mélodie), beat : durée d'un temps (s)
  foret:   { sc: 'dorian', root: 62, inst: 'piano', pad: 0.8, beat: 0.62 },
  pinede:  { sc: 'aeolian', root: 64, inst: 'flute', drone: 1, beat: 0.8 },
  taiga:   { sc: 'aeolian', root: 64, inst: 'flute', drone: 1, beat: 0.85 },
  prairie: { sc: 'majPent', root: 67, inst: 'kalimba', pad: 0.4, beat: 0.42 },
  alpage:  { sc: 'majPent', root: 67, inst: 'kalimba', pad: 0.5, beat: 0.46 },
  automne: { sc: 'aeolian', root: 69, inst: 'piano', pad: 0.7, beat: 0.7, low: 1 },
  marais:  { sc: 'phryg', root: 57, inst: 'marimba', pad: 0.9, beat: 0.6, dark: 1 },
  littoral: { sc: 'lydian', root: 60, inst: 'harp', pad: 0.5, beat: 0.36, arp: 1 },
  mangrove: { sc: 'dorian', root: 60, inst: 'marimba', pad: 0.7, beat: 0.55, dark: 1 },
  badlands: { sc: 'minPent', root: 57, inst: 'harp', drone: 1, beat: 0.7 },
  clairiere: { sc: 'lydian', root: 65, inst: 'piano', pad: 0.6, beat: 0.5 },
  savane:  { sc: 'mixo', root: 62, inst: 'kalimba', pad: 0.4, beat: 0.4 },
  maquis:  { sc: 'mixo', root: 62, inst: 'kalimba', pad: 0.4, beat: 0.45 },
  desert:  { sc: 'hijaz', root: 62, inst: 'flute', drone: 1, beat: 0.75 },
  steppe:  { sc: 'minPent', root: 62, inst: 'flute', drone: 1, beat: 0.8 },
  tropic:  { sc: 'majPent', root: 65, inst: 'marimba', pad: 0.3, beat: 0.3, poly: 1 },
  bambou:  { sc: 'miyako', root: 62, inst: 'koto', beat: 0.55 },
  montagne: { sc: 'fifths', root: 62, inst: 'bell', drone: 1, beat: 1.1 },
  lande:   { sc: 'dorian', root: 62, inst: 'harp', drone: 1, beat: 0.6 },
};
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
const M2 = { rest: 14, t: 0, phrases: 0, phraseEnd: 0, chord: 0, prof: null, padNodes: [], drone: null, discoverT: 0, lastKey: '' };
function musInit(ctx) {
  SND.mus = ctx.createGain(); SND.mus.gain.value = SND.vMus * 0.9; SND.mus.connect(SND.master);
  // réverbération : réponse impulsionnelle synthétique (bruit stéréo qui s'éteint en 3,5 s)
  const len = ctx.sampleRate * 3.5, ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
  SND.rev = ctx.createConvolver(); SND.rev.buffer = ir; SND.revSend = ctx.createGain(); SND.revSend.gain.value = 0.4;
  SND.revSend.connect(SND.rev); SND.rev.connect(SND.mus);
  SND.dry = ctx.createGain(); SND.dry.gain.value = 0.8; SND.dry.connect(SND.mus);
}
// sortie d'une voix : sec + réverbération, avec un léger panoramique
function voiceOut(node, pan = 0) {
  const ctx = SND.ctx, p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  if (p) { p.pan.value = pan; node.connect(p); p.connect(SND.dry); p.connect(SND.revSend); } else { node.connect(SND.dry); node.connect(SND.revSend); }
}
function env(g, t, a, peak, dec, tail = 0.0001) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(tail, t + a + dec); }
function osc(type, f, t, stop) { const o = SND.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.start(t); o.stop(stop); return o; }
// ── instruments
function playNote(inst, midi, t, dur, vel = 1, pan = R(-0.35, 0.35)) {
  const ctx = SND.ctx, f = mtof(midi), out = ctx.createGain(); out.gain.value = 1; voiceOut(out, pan);
  const part = (type, mul, gain, a, dec, filt) => {
    const o = osc(type, f * mul, t, t + a + dec + 0.1), g = ctx.createGain(); env(g, t, a, gain * vel, dec);
    if (filt) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = filt; o.connect(lp); lp.connect(g); } else o.connect(g);
    g.connect(out); return o;
  };
  if (inst === 'piano') { part('triangle', 1, 0.11, 0.006, 2.6, 2600); part('sine', 2, 0.035, 0.004, 1.2); part('sine', 1.003, 0.05, 0.01, 3.2); }
  else if (inst === 'kalimba') { part('sine', 1, 0.12, 0.004, 1.3); part('sine', 5.4, 0.025, 0.002, 0.18); }
  else if (inst === 'harp') { part('triangle', 1, 0.1, 0.004, 2.0, 3200); part('sine', 2, 0.03, 0.004, 0.9); }
  else if (inst === 'marimba') { part('sine', 1, 0.13, 0.003, 0.7, 1800); part('sine', 4, 0.03, 0.002, 0.12); }
  else if (inst === 'koto') { const o = part('sawtooth', 1, 0.05, 0.003, 1.1, 1700); o.frequency.setValueAtTime(f * 0.985, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.06); part('sine', 1, 0.05, 0.004, 1.4); }
  else if (inst === 'bell') { part('sine', 1, 0.07, 0.003, 4.0); part('sine', 2.76, 0.025, 0.002, 2.2); part('sine', 5.4, 0.012, 0.002, 1.2); }
  else if (inst === 'flute') {   // souffle + vibrato qui arrive doucement
    const d = Math.max(0.5, dur), o = osc('sine', f, t, t + d + 0.6), g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.075 * vel, t + 0.14); g.gain.setValueAtTime(0.075 * vel, t + d); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.5);
    const lfo = osc('sine', 5.2, t, t + d + 0.6), ld = ctx.createGain(); ld.gain.setValueAtTime(0, t); ld.gain.linearRampToValueAtTime(f * 0.006, t + 0.5); lfo.connect(ld); ld.connect(o.frequency);
    o.connect(g); g.connect(out);
    const n = ctx.createBufferSource(); n.buffer = SND.white; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 2; bp.Q.value = 2; const ng = ctx.createGain(); env(ng, t, 0.05, 0.012 * vel, d);
    n.connect(bp); bp.connect(ng); ng.connect(out); n.start(t, R(0, 3), d + 0.6);
  }
}
function padChord(midis, t, dur, level) {   // nappe : scies désaccordées très filtrées, attaque et chute lentes
  const ctx = SND.ctx, out = ctx.createGain(); out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(level, t + 3); out.gain.setValueAtTime(level, t + Math.max(3.2, dur - 3)); out.gain.exponentialRampToValueAtTime(0.0001, t + dur + 3);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 650; lp.Q.value = 0.3; lp.connect(out); voiceOut(out, 0);
  for (const m of midis) for (const det of [-7, 6]) { const o = osc('sawtooth', mtof(m), t, t + dur + 3.2); o.detune.value = det; const g = ctx.createGain(); g.gain.value = 0.02; o.connect(g); g.connect(lp); }
}
function droneOn(midi, t, dur, level) {
  const ctx = SND.ctx, out = ctx.createGain(); out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(level, t + 4); out.gain.setValueAtTime(level, t + Math.max(4.2, dur - 4)); out.gain.exponentialRampToValueAtTime(0.0001, t + dur + 4);
  voiceOut(out, 0);
  for (const [m, g0] of [[midi, 1], [midi + 7, 0.5], [midi - 12, 0.6]]) { const o = osc('sine', mtof(m), t, t + dur + 4.2), g = ctx.createGain(); g.gain.value = 0.05 * g0; o.connect(g); g.connect(out); }
}
// ── écriture d'une phrase : petits pas, quelques sauts, cadence sur la tonique ou la quinte
const RHY = [[1, 1, 2], [1, 0.5, 0.5, 2], [2, 1, 1, 3], [1.5, 0.5, 1, 1, 2], [0.5, 0.5, 1, 0.5, 0.5, 2], [3, 1, 2], [1, 1, 1, 1, 3]];
function degToMidi(P, deg, reg) { const s = SC[P.sc], n = s.length, o = Math.floor(deg / n), i = ((deg % n) + n) % n; return P.root + s[i] + 12 * o + reg; }
function musProfile() {
  const px = player.position.x, pz = player.position.z, h = height(px, pz);
  const bid = isletK(px, pz) > 0.5 ? 'littoral' : BIOMES[biomeArgmax(px, pz)].id;
  const P = { ...(MUS[bid] || MUS.foret), id: bid };
  const night = clamp((winMat.emissiveIntensity - 0.3) / 1.2), hour = cycle.on ? cycle.hour : 12;
  const dusk = cycle.on ? smooth(17, 20, hour) * smooth(23, 21, hour) : 0, alt = smooth(6, SNOWLINE, h);
  if (night > 0.6) { P.inst = rnd() < 0.5 ? 'bell' : 'piano'; P.beat *= 1.6; P.night = 1; P.pad = (P.pad || 0.3) * 0.6; }
  else if (dusk > 0.4) { P.beat *= 1.3; P.reg = -12; P.pad = Math.max(P.pad || 0, 0.7); }
  if (alt > 0.5 && P.id !== 'montagne') { P.inst = 'bell'; P.reg = 12; P.air = 1; }
  if (sail.boat) { P.inst = 'harp'; P.arp = 1; P.beat /= 1 + Math.min(1, Math.abs(sail.speed) / 4) * 0.8; }
  if (act && (act.kind === 'peinture' || act.kind === 'lecture' || act.kind === 'sieste')) { P.beat *= 1.25; P.calm = 1; }
  return P;
}
function musPhrase(P, t0) {
  const reg = P.reg || 0, s = SC[P.sc], n = s.length, rh = RHY[rnd() * RHY.length | 0];
  let deg = [0, 2, 4, n][rnd() * 4 | 0], t = t0;
  const count = P.night ? Math.min(rh.length, 3) : rh.length;
  for (let i = 0; i < count; i++) {
    if (i > 0) { const r = rnd(); deg += r < 0.62 ? (rnd() < 0.5 ? 1 : -1) : r < 0.82 ? (rnd() < 0.5 ? 2 : -2) : r < 0.9 ? 0 : (rnd() < 0.5 ? 4 : -3); }
    if (i === count - 1) { const tgt = [0, 4 % n, n].reduce((a, b) => Math.abs(b - deg) < Math.abs(a - deg) ? b : a); deg = tgt; }   // cadence
    deg = clamp(deg, -2, n + 4);
    const dur = rh[i] * P.beat, m = degToMidi(P, deg, reg);
    if (P.arp) { for (let k = 0; k < 3; k++) playNote(P.inst, degToMidi(P, deg + k * 2, reg - 12), t + k * P.beat * 0.33, P.beat, 0.55); }   // harpe : arpège qui ondule
    else playNote(P.inst, m, t, dur, P.calm ? 0.75 : 1);
    if (P.poly && rnd() < 0.5) playNote(P.inst, degToMidi(P, deg + 2, reg + 12), t + P.beat * 0.5, P.beat, 0.5);   // petite réponse décalée
    t += dur;
  }
  return t;
}
const CHORDS = [0, 3, 5, 4];   // I, IV, VI, V (en degrés du mode)
function musTick(dt) {
  const ctx = SND.ctx; if (!SND.mus || !ctx) return;
  const now = ctx.currentTime, playingLute = act && act.kind === 'musique';
  M2.discoverT -= dt;
  if (M2.mode !== 'play') {
    if (playingLute) return;
    if ((M2.rest -= dt) > 0) return;
    M2.mode = 'play'; M2.until = now + R(30, 60); M2.phraseEnd = now + 0.5; M2.phrases = 0; M2.chord = 0;
  }
  if (playingLute) { M2.mode = 'rest'; M2.rest = R(40, 90); return; }   // le personnage joue : la musique se tait
  if (now < M2.phraseEnd - 0.3) return;
  if (now > M2.until) { M2.mode = 'rest'; M2.rest = R(60, 180); return; }
  // nouvelle phrase (le profil peut avoir changé : changement de biome à la fin d'une phrase, avec un fondu de la nappe)
  const P = musProfile(), key = P.id + P.inst + (P.night ? 'n' : '');
  if (key !== M2.lastKey) { M2.lastKey = key; M2.chord = 0; }
  SND.revSend.gain.setTargetAtTime(P.air ? 0.65 : P.night ? 0.55 : 0.4, now, 2);
  const t0 = Math.max(now + 0.05, M2.phraseEnd);
  if (M2.phrases % 2 === 0) {
    const s = SC[P.sc], n = s.length, c = CHORDS[M2.chord++ % CHORDS.length] % n, base = (P.low ? -24 : -12) + (P.reg || 0);
    const len = P.beat * 16;
    if (P.pad) padChord([0, 2, 4].map(k => degToMidi(P, c + k, base)), t0, len, 0.12 * P.pad * (P.dark ? 1.2 : 1));
    if (P.drone && M2.phrases === 0) droneOn(P.root - 24, t0, M2.until - now, 0.5);
  }
  const end = musPhrase(P, t0);
  M2.phrases++;
  M2.phraseEnd = end + R(2, 5) * (P.night ? 1.6 : 1);   // respiration entre les phrases
}
// motif de découverte (phare, ruine, moulin… vus pour la première fois) : 3–4 notes de cloche montantes
function musDiscover() {
  if (!SND.ctx || !SND.on || SND.ctx.state !== 'running' || M2.discoverT > 0) return;
  M2.discoverT = 25;
  const P = musProfile(), t = SND.ctx.currentTime + 0.1, n = SC[P.sc].length;
  [0, 2, 4, n].slice(0, 3 + (rnd() < 0.5 ? 1 : 0)).forEach((d, i) => playNote('bell', degToMidi(P, d, 12), t + i * 0.32, 1, 0.9, (i - 1.5) * 0.25));
}


// ════════════════════════════════════════════════════════════════════
//  Faune : animaux typiques de chaque biome, chacun avec son comportement (sans interaction, sinon garder
//  ses distances). Modèles low-poly animés par parties (pattes, cou, tête, queue, ailes), géométries partagées.
// ════════════════════════════════════════════════════════════════════
const FMAT = new Map();
const fMat = (hex, opt = {}) => { const k = hex + (opt.map ? opt.map.uuid : '') + (opt.side || '') + (opt.vertexColors ? 'v' : ''); let m = FMAT.get(k); if (!m) { m = patch(new THREE.MeshLambertMaterial({ color: hex, flatShading: true, ...opt }), { reveal: false, weather: false }); FMAT.set(k, m); } return m; };   // facettes (low poly)
const FGEO = new Map();
const fg = (key, make) => { let g = FGEO.get(key); if (!g) { g = make(); FGEO.set(key, g); } return g; };
const ell = (x, y, z, seg = 10) => fg(`e${x},${y},${z},${seg}`, () => new THREE.IcosahedronGeometry(1, seg >= 10 ? 1 : 0).scale(x, y, z));   // volume à facettes
const VC = (opt = {}) => fMat('#ffffff', { vertexColors: true, ...opt });
// Lissage par sections : une suite d'anneaux polygonaux (z croissant, de l'avant vers l'arrière) → volume à facettes.
// anneau : { z, w, h (ou ht dessus / hb dessous), y, x, ct, cb } ; couleur : dessus → dessous (ventre)
function loft(rings, sides = 7, { c = '#ffffff', cb = null } = {}) {
  const pos = [], col = [], uv = [], C0 = new THREE.Color(c), C1 = new THREE.Color(cb || c), n = rings.length;
  const pts = rings.map(r => { const out = []; for (let k = 0; k < sides; k++) { const a = k / sides * Math.PI * 2 + Math.PI / 2, sn = Math.sin(a); out.push([(r.x || 0) + Math.cos(a) * r.w, r.y + sn * (sn > 0 ? (r.ht ?? r.h) : (r.hb ?? r.h)), r.z, a]); } return out; });
  const colAt = (r, a) => { const t = (1 - Math.sin(a)) / 2; return (r.ct ? new THREE.Color(r.ct) : C0).clone().lerp(r.cb ? new THREE.Color(r.cb) : C1, smooth(0.42, 0.78, t)); };
  const P = (q, r, u, v) => { pos.push(q[0], q[1], q[2]); const cc = colAt(r, q[3]); col.push(cc.r, cc.g, cc.b); uv.push(u, v); };
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
    const k2 = (k + 1) % sides, A = pts[i][k], B = pts[i][k2], Cq = pts[i + 1][k], D = pts[i + 1][k2], u0 = i / (n - 1), u1 = (i + 1) / (n - 1), v0 = k / sides, v1 = (k + 1) / sides;
    P(A, rings[i], u0, v0); P(B, rings[i], u0, v1); P(Cq, rings[i + 1], u1, v0);
    P(B, rings[i], u0, v1); P(D, rings[i + 1], u1, v1); P(Cq, rings[i + 1], u1, v0);
  }
  for (const [ri, front] of [[0, true], [n - 1, false]]) {   // bouchons
    const r = rings[ri], ctr = [r.x || 0, r.y, r.z, Math.PI / 2];
    for (let k = 0; k < sides; k++) { const A = pts[ri][k], B = pts[ri][(k + 1) % sides]; if (front) { P(ctr, r, 0, 0.5); P(B, r, 0, 0); P(A, r, 0, 1); } else { P(ctr, r, 1, 0.5); P(A, r, 1, 1); P(B, r, 1, 0); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}
const lofted = (key, rings, sides, opt) => fg('lo' + key, () => loft(rings, sides, opt));
const limb = (r0, r1, h, seg = 6) => fg(`l${r0},${r1},${h},${seg}`, () => new THREE.CylinderGeometry(r0, r1, h, seg).translate(0, -h / 2, 0));   // pend sous son pivot (r0 en haut)
const upc = (r0, r1, h, seg = 6) => fg(`u${r0},${r1},${h},${seg}`, () => new THREE.CylinderGeometry(r1, r0, h, seg).translate(0, h / 2, 0));                    // monte au-dessus de son pivot
const cone = (r, h, seg = 6) => fg(`c${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg).translate(0, h / 2, 0));
function fm(geo, mat, parent, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, cast = true) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = cast; m.receiveShadow = true; m.userData.shared = true; parent.add(m); return m;
}
const piv = (parent, x = 0, y = 0, z = 0) => { const p = new THREE.Group(); p.position.set(x, y, z); parent.add(p); return p; };
// pelages : rayures, taches, plaques
const FTEX = {};
function furTex(kind) {
  if (FTEX[kind]) return FTEX[kind];
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d');
  if (kind === 'zebra') { g.fillStyle = '#f2efe6'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#1e1c1a'; for (let i = 0; i < 18; i++) { const x = i * 7.2 + 2; g.beginPath(); g.moveTo(x, 0); g.quadraticCurveTo(x + 5, 32, x - 1, 64); g.lineTo(x + 3.2, 64); g.quadraticCurveTo(x + 8, 32, x + 3.6, 0); g.fill(); } }
  else if (kind === 'giraffe') { g.fillStyle = '#efdcae'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#b8682e'; for (let j = 0; j < 4; j++) for (let i = 0; i < 9; i++) { const x = i * 14.5 + (j % 2) * 7 + 3, y = j * 16 + 3; g.beginPath(); g.roundRect ? g.roundRect(x, y, 11, 11, 3) : g.rect(x, y, 11, 11); g.fill(); } }
  else if (kind === 'cow') { g.fillStyle = '#f4f0e6'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#2a2420'; for (let i = 0; i < 7; i++) { g.beginPath(); g.ellipse(R(0, 128), R(0, 64), R(8, 18), R(6, 12), R(0, 3), 0, 7); g.fill(); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; FTEX[kind] = t; return t;
}
// toison : un nuage de petites boucles à facettes posées sur un ellipsoïde (comme les touffes des feuillages), ombrée vers le ventre
function fleeceGeo(W, Rr, L, c) {
  const parts = [], C0 = new THREE.Color(c), C1 = C0.clone().multiplyScalar(0.72).lerp(new THREE.Color('#b8a888'), 0.25), N = 110, rr = mulberry32(77);
  const ax = W * 0.98, ay = Rr * 0.92, az = L * 0.5, base = Math.min(W, Rr) * 0.34;
  parts.push(colorize(new THREE.IcosahedronGeometry(1, 1).scale(ax * 0.9, ay * 0.88, az * 0.9), C1.clone()));   // cœur (bouche les trous)
  for (let i = 0; i < N; i++) {
    const yy = 1 - 2 * (i + 0.5) / N, rad = Math.sqrt(1 - yy * yy), th = i * 2.39996;   // spirale de Fibonacci
    const nx = Math.cos(th) * rad, ny = yy, nz = Math.sin(th) * rad;
    if (ny < -0.75) continue;   // pas de laine sous le ventre
    const k = base * (0.75 + rr() * 0.5), g = new THREE.IcosahedronGeometry(k, 0);
    const pa = g.attributes.position; for (let j = 0; j < pa.count; j++) { const f = 0.85 + rr() * 0.3; pa.setXYZ(j, pa.getX(j) * f, pa.getY(j) * f, pa.getZ(j) * f); }   // boucles irrégulières
    g.rotateX(rr() * 3).rotateY(rr() * 3).translate(nx * ax, ny * ay + Rr * 0.04, nz * az);
    const sh = clamp(0.55 + ny * 0.5) * (0.92 + rr() * 0.08);
    parts.push(colorize(g, C1.clone().lerp(C0, sh)));
  }
  const geo = mergeNI(parts); geo.computeVertexNormals(); return geo;
}
// ── Quadrupède générique, low poly : torse taillé par sections (poitrail, taille, croupe, bosse), tête taillée
//    (crâne → chanfrein → museau), cou à facettes, pattes à genou, sabots, oreilles en pointe, queue
const PROF = [[-0.5, 0.42, 0.48, 0.12], [-0.36, 0.95, 1, 0.06], [-0.12, 0.9, 0.94, 0], [0.12, 0.84, 0.88, 0], [0.34, 0.95, 0.96, 0.04], [0.5, 0.42, 0.5, 0.14]];
function quadruped(o) {
  const g = new THREE.Group(), body = piv(g, 0, o.leg + o.R * 0.55, 0), id = JSON.stringify([o.L, o.W, o.R, o.c, o.cB, o.tex, o.prof]);
  const M2 = fMat(o.c2 || o.c), M3 = fMat(o.c3 || '#2a2420'), MS = fMat(o.sock || o.c2 || o.c), hc = o.headC || (o.tex ? '#f2efe6' : o.c);
  const bodyMat = o.tex ? VC({ map: furTex(o.tex) }) : VC(), texMat = o.tex ? fMat('#ffffff', { map: furTex(o.tex) }) : null;   // texMat : pièces sans couleurs de sommets (cou, cuisses)
  if (o.fluffy) {   // laine : grosses touffes à facettes
    fm(fg('fleece' + id, () => fleeceGeo(o.W, o.R, o.L, o.c)), VC(), body);
  } else {
    const rings = (o.prof || PROF).map(([z, w, h, y, ht, hb]) => ({ z: z * o.L, w: w * o.W, h: h * o.R, y: y * o.R, ht: ht !== undefined ? ht * o.R : undefined, hb: hb !== undefined ? hb * o.R : undefined }));
    fm(lofted('t' + id, rings, o.sides || 7, { c: o.tex ? '#ffffff' : o.c, cb: o.tex ? '#f6f2ea' : (o.cB || o.c) }), bodyMat, body);
    if (o.rump) fm(ell(o.W * 0.55, o.R * 0.5, o.L * 0.06, 6), fMat(o.rump), body, 0, o.R * 0.18, o.L * 0.47);
  }
  if (o.stripe) fm(fg('stripe' + id, () => new THREE.BoxGeometry(0.035, 0.02, o.L * 0.78).translate(0, o.R * 0.99, o.L * 0.02)), fMat(o.stripe), body, 0, 0, 0, 0, 0, 0, false);   // raie de mulet
  if (o.crest) fm(fg('crest' + id, () => new THREE.BoxGeometry(0.03, o.R * 0.35, o.L * 0.55).translate(0, o.R * 1.02, -o.L * 0.1)), fMat(o.maneC || o.c3), body);   // soies dressées sur l'échine
  const neck = piv(body, 0, o.R * 0.4, -o.L * 0.38); neck.rotation.x = o.neckA;
  fm(upc(o.nR * 1.35, o.nR * 0.85, o.neckL + o.nR * 0.5, 6), o.tex ? texMat : fMat(o.neckC || o.c), neck, 0, -o.nR * 0.5, 0);
  if (o.mane === 'throat') fm(fg('manet' + o.neckL + o.nR, () => new THREE.BoxGeometry(o.nR * 1.1, o.neckL * 0.8, o.nR * 0.9).translate(0, o.neckL * 0.35, -o.nR * 0.8)), fMat(o.maneC || '#e8e2d6'), neck);   // fanon de poils (renne)
  else if (o.mane === 'long') { fm(fg('manel' + o.neckL + o.nR, () => new THREE.BoxGeometry(o.nR * 1.5, o.neckL * 1.0, o.nR * 0.7).translate(0, o.neckL * 0.5, o.nR * 0.8)), fMat(o.maneC || '#2a2420'), neck); }   // crinière tombante (poney)
  else if (o.mane) fm(fg('mane' + o.neckL + o.nR, () => new THREE.BoxGeometry(0.04, o.neckL * 0.95, o.nR * 0.9).translate(0, o.neckL / 2, o.nR * 0.75)), fMat(o.maneC || o.c3 || '#2a2420'), neck);
  if (o.beard) fm(cone(0.04, 0.14, 4), fMat(o.c3 || '#3a3028'), neck, 0, o.neckL * 0.95, -o.nR * 0.6, Math.PI, 0, 0);
  const head = piv(neck, 0, o.neckL, 0); head.rotation.x = -o.neckA;
  const mL = o.snout || o.hL * 0.5, mW = o.hW * (o.muzzle || 0.62), mc = o.muzzleC || hc;
  fm(lofted('h' + JSON.stringify([o.hW, o.hH, o.hL, mL, mW, hc, mc]), [
    { z: -o.hL * 0.42 - mL, w: mW * 0.72, h: o.hH * 0.4, y: -o.hH * 0.3, ct: mc, cb: mc },
    { z: -o.hL * 0.42 - mL * 0.4, w: mW, h: o.hH * 0.55, y: -o.hH * 0.22, ct: mc, cb: mc },
    { z: -o.hL * 0.25, w: o.hW * 0.92, h: o.hH * 0.86, y: -o.hH * 0.04 },
    { z: o.hL * 0.05, w: o.hW, h: o.hH, y: o.hH * 0.06 },
    { z: o.hL * 0.3, w: o.hW * 0.62, h: o.hH * 0.7, y: 0 },
  ], 6, { c: hc, cb: hc }), VC(), head);
  fm(ell(mW * 0.6, o.hH * 0.3, 0.015, 6), fMat(o.noseC || '#1e1a18'), head, 0, -o.hH * 0.28, -o.hL * 0.42 - mL - 0.005);   // truffe
  if (o.forelock) fm(fg('flk' + o.hW + o.hH, () => new THREE.ConeGeometry(o.hW * 0.55, o.hH * 0.9, 4).rotateX(-1.2).scale(1, 1, 0.5)), fMat(o.maneC || '#2a2420'), head, 0, o.hH * 0.75, -o.hL * 0.12);   // toupet
  for (const sx of [-1, 1]) {
    const er = Math.max(0.012, o.hW * 0.15), ex = sx * o.hW * 0.86, ey = o.hH * 0.3, ez = -o.hL * 0.18;
    fm(ell(er, er, er, 6), fMat('#141210'), head, ex, ey, ez, 0, 0, 0, false);
    fm(ell(er * 0.35, er * 0.35, er * 0.35, 6), fMat('#f4f4f0'), head, ex + sx * er * 0.4, ey + er * 0.4, ez - er * 0.5, 0, 0, 0, false);
    if (o.ear) {
      const ea = piv(head, sx * o.hW * 0.6, o.hH * 0.72, o.hL * 0.12); ea.rotation.set(-0.2, 0, -sx * (o.earOut ?? 0.7));
      fm(fg(`ear${o.ear}`, () => new THREE.ConeGeometry(o.ear[0], o.ear[1], 4).translate(0, o.ear[1] / 2, 0).scale(1, 1, 0.45)), fMat(o.earC || hc), ea);
      fm(fg(`eari${o.ear}`, () => new THREE.ConeGeometry(o.ear[0] * 0.6, o.ear[1] * 0.8, 3).translate(0, o.ear[1] * 0.42, 0).scale(1, 1, 0.3)), fMat(o.earIn || '#e8c8b0'), ea, 0, 0, -o.ear[0] * 0.12, 0, 0, 0, false);
    }
  }
  const legs = [], knees = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const hind = sz > 0, p = piv(g, sx * o.W * 0.55, o.leg, sz * o.L * 0.31), up = o.leg * 0.5, lo = o.leg * 0.5, ls = o.legSides || 5;
    fm(limb(o.legR * (hind ? 1.7 : 1.4), o.legR * 0.85, up + o.R * 0.3, ls), o.tex ? texMat : fMat(o.legC || o.c), p, 0, o.R * 0.3, 0);   // cuisse / épaule (dans le corps)
    const k = piv(p, 0, -up, 0);
    fm(limb(o.legR * 0.85, o.legR * 0.62, lo, ls), MS, k);
    fm(limb(o.legR * 0.8, o.legR * 0.95, o.legR * 0.7, ls), M3, k, 0, -lo + o.legR * 0.7, 0, 0, 0, 0, false);   // sabot
    legs.push(p); knees.push(k);
  }
  const tail = piv(body, 0, o.R * 0.35, o.L * 0.47); tail.rotation.x = -(o.tailA ?? 0.45); tail.userData.base = tail.rotation.x;
  if (o.tailLoft) {   // queue touffue taillée par sections : renflée au milieu, retombante, bout sombre
    const [Lt, rt] = o.tailLoft, rings = [];
    for (let i = 0; i <= 7; i++) { const u = i / 7, w = rt * (u < 0.98 ? 0.45 + 0.75 * Math.sin(Math.PI * Math.min(1, u * 0.95 + 0.08)) : 0.15), tip = u > 0.78;
      rings.push({ z: u * Lt, y: -0.32 * Lt * u * u, w, h: w * 1.05, ct: tip ? o.tailTip : undefined, cb: tip ? o.tailTip : undefined }); }
    fm(lofted('tl' + id + Lt + rt, rings, 6, { c: o.tailC || o.c, cb: o.tailCB || o.tailC || o.c }), VC(), tail);
    tail.rotation.x = tail.userData.base = o.tailDroop ?? 0.55;
  } else if (o.tail) {
    if (o.tailBush) { fm(fg(`tb${o.tail}`, () => new THREE.ConeGeometry(o.tail[1] * 1.6, o.tail[0], 5).translate(0, -o.tail[0] / 2, 0).rotateX(Math.PI)), fMat(o.tailC || o.c), tail, 0, -o.tail[0], 0); if (o.tailTip) fm(cone(o.tail[1] * 1.1, o.tail[0] * 0.22, 5), fMat(o.tailTip), tail, 0, -o.tail[0] * 1.02, 0, Math.PI, 0, 0); }
    else { fm(limb(o.tail[1], o.tail[1] * 0.5, o.tail[0], 4), fMat(o.tailC || o.c), tail); if (o.tailTuft) fm(cone(o.tail[1] * 2, o.tail[0] * 0.25, 4), fMat(o.tailTuft), tail, 0, -o.tail[0] * 1.1, 0, Math.PI, 0, 0); }
  }
  return { g, body, neck, head, legs, knees, tail, o };
}
// bois de cerf : merrain qui part vers l'arrière, andouillers qui montent
function antlers(head, sx, size = 1) {
  const M = fMat('#d8c8a8'), a = piv(head, sx * 0.05, 0.09, -0.02);
  let p = V(0, 0, 0), d = V(sx * 0.45, 1, 0.35).normalize(), r = 0.016 * size;
  for (let i = 0; i < 4; i++) {
    const L = (0.16 - i * 0.015) * size, q = p.clone().addScaledVector(d, L);
    a.add(Object.assign(new THREE.Mesh(cylBetween(p, q, r, r * 0.85, col('#ffffff'), 5), M), { castShadow: true }));
    const tip = q.clone().add(V(sx * 0.02, 0.12 * size, -0.05 - i * 0.01));   // andouiller
    if (i < 3) a.add(Object.assign(new THREE.Mesh(cylBetween(q, tip, r * 0.75, r * 0.3, col('#ffffff'), 4), M), { castShadow: true }));
    p = q; d.add(V(sx * 0.08, 0.05, 0.12)).normalize(); r *= 0.85;
  }
  a.traverse(o => { if (o.isMesh) o.userData.shared = false; });
  return a;
}
// ── Oiseau générique : corps en goutte, tête, bec, ailes en deux parties (rémiges sombres), queue en éventail
function birdModel(o) {
  const g = new THREE.Group(), body = piv(g, 0, o.legs ? o.legs : 0, 0), M1 = fMat(o.c), M2 = fMat(o.c2 || o.c);
  fm(fg('bbody' + o.s, () => new THREE.SphereGeometry(1, 12, 9).scale(o.s * 0.5, o.s * 0.46, o.s).translate(0, 0, 0.05 * o.s)), M1, body);
  if (o.chestC) fm(ell(o.s * 0.42, o.s * 0.36, o.s * 0.55), fMat(o.chestC), body, 0, -o.s * 0.1, -o.s * 0.4);
  const head = piv(body, 0, o.s * 0.42, -o.s * 0.85); fm(ell(o.s * 0.4, o.s * 0.4, o.s * 0.44, 10), fMat(o.headC || o.c), head);
  if (o.collar) fm(fg('collar' + o.s, () => new THREE.TorusGeometry(o.s * 0.3, o.s * 0.05, 5, 12)), fMat(o.collar), head, 0, -o.s * 0.3, o.s * 0.1, Math.PI / 2 - 0.4, 0, 0, false);
  fm(fg('beak' + o.s + (o.beak || 1), () => new THREE.ConeGeometry(o.s * 0.13, o.s * 0.6 * (o.beak || 1), 6).rotateX(-Math.PI / 2).translate(0, 0, -o.s * 0.3 * (o.beak || 1))), fMat(o.beakC || '#e8a23a'), head, 0, -o.s * 0.06, -o.s * 0.36);
  for (const sx of [-1, 1]) { fm(ell(o.s * 0.07, o.s * 0.07, o.s * 0.07, 6), fMat('#141210'), head, sx * o.s * 0.3, o.s * 0.1, -o.s * 0.2, 0, 0, 0, false); }
  const wings = [];
  for (const sx of [-1, 1]) {
    const w = piv(body, sx * o.s * 0.38, o.s * 0.18, -o.s * 0.1); w.userData.drop = o.s * 0.3;
    const sh = new THREE.Shape(); sh.moveTo(0, 0.35); sh.lineTo(sx * 1.5, 0.3); sh.lineTo(sx * 1.4, -0.5); sh.lineTo(0, -0.75); sh.closePath();
    fm(fg('wingA' + sx + o.s, () => new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).scale(o.s, o.s, o.s)), fMat(o.c2 || o.c, { side: THREE.DoubleSide }), w);
    const tip = new THREE.Shape(); tip.moveTo(sx * 1.45, 0.3); tip.lineTo(sx * 2.6, 0.05); tip.lineTo(sx * 2.3, -0.3); tip.lineTo(sx * 1.4, -0.5); tip.closePath();   // rémiges
    fm(fg('wingB' + sx + o.s, () => new THREE.ShapeGeometry(tip).rotateX(-Math.PI / 2).scale(o.s, o.s, o.s)), fMat(o.tipC || o.c2 || o.c, { side: THREE.DoubleSide }), w);
    wings.push(w);
  }
  const fan = new THREE.Shape(); fan.moveTo(0, 0); fan.lineTo(-0.35, 0.9); fan.quadraticCurveTo(0, 1.05, 0.35, 0.9); fan.closePath();
  fm(fg('btail' + o.s, () => new THREE.ShapeGeometry(fan).rotateX(Math.PI / 2).scale(o.s, o.s, o.s).translate(0, 0.02, o.s * 0.75)), fMat(o.tailC || o.c2 || o.c, { side: THREE.DoubleSide }), body);
  const legs = [];
  if (o.legs) for (const sx of [-1, 1]) { const p = piv(g, sx * o.s * 0.15, o.legs, 0.05); fm(limb(0.012, 0.01, o.legs, 4), fMat(o.legC || '#c8a060'), p); legs.push(p); }
  return { g, body, head, wings, legs, o };
}
// ── Petits modèles spécifiques
function rabbitModel(c = '#b8a088') {   // lapin : corps en œuf taillé, grandes oreilles, pattes arrière en coin, queue pompon
  const g = new THREE.Group(), body = piv(g, 0, 0.11, 0), cB = '#f0e8dc', kk = c + 'r';
  fm(lofted('rab' + kk, [{ z: -0.13, w: 0.05, h: 0.05, y: 0.02 }, { z: -0.08, w: 0.085, h: 0.085, y: 0.02 }, { z: 0.02, w: 0.1, h: 0.1, y: 0.01 }, { z: 0.11, w: 0.085, h: 0.09, y: 0 }, { z: 0.15, w: 0.04, h: 0.045, y: 0.01 }], 7, { c, cb: cB }), VC(), body);
  fm(ell(0.035, 0.035, 0.03, 6), fMat('#f6f2ea'), body, 0, 0.05, 0.15);
  const head = piv(body, 0, 0.08, -0.12);
  fm(lofted('rabh' + kk, [{ z: -0.08, w: 0.03, h: 0.03, y: -0.015, ct: '#d8c0b0' }, { z: -0.05, w: 0.055, h: 0.05, y: -0.005 }, { z: 0.0, w: 0.065, h: 0.065, y: 0.005 }, { z: 0.05, w: 0.04, h: 0.045, y: 0 }], 6, { c, cb: cB }), VC(), head);
  fm(ell(0.012, 0.008, 0.006, 6), fMat('#c87a7a'), head, 0, -0.012, -0.082);
  for (const sx of [-1, 1]) {
    const ea = piv(head, sx * 0.025, 0.045, 0.02); ea.rotation.set(0.25, 0, -sx * 0.18);
    fm(fg('rear2', () => new THREE.ConeGeometry(0.03, 0.16, 4).translate(0, 0.08, 0).scale(1, 1, 0.35)), fMat(c), ea);
    fm(fg('reari', () => new THREE.ConeGeometry(0.018, 0.12, 3).translate(0, 0.065, 0).scale(1, 1, 0.25)), fMat('#e8b8b0'), ea, 0, 0, -0.006, 0, 0, 0, false);
    fm(ell(0.011, 0.011, 0.011, 6), fMat('#141210'), head, sx * 0.05, 0.012, -0.03, 0, 0, 0, false);
  }
  const legs = [piv(g, -0.07, 0.07, 0.07), piv(g, 0.07, 0.07, 0.07)];
  for (const l of legs) { fm(fg('rhind', () => new THREE.BoxGeometry(0.05, 0.06, 0.1).translate(0, -0.01, 0)), fMat(c), l, 0, 0, 0, 0.3, 0, 0); fm(fg('rfoot', () => new THREE.BoxGeometry(0.035, 0.02, 0.1)), fMat(cB), l, 0, -0.06, -0.03); }
  for (const sx of [-1, 1]) fm(fg('rfront', () => new THREE.BoxGeometry(0.025, 0.07, 0.03)), fMat(c), body, sx * 0.045, -0.07, -0.08);
  return { g, body, head, legs };
}
function squirrelModel() {   // écureuil roux : corps taillé, oreilles à pinceaux, grande queue en panache qui s'enroule
  const g = new THREE.Group(), body = piv(g, 0, 0.07, 0), c = '#b4582c', cB = '#f2e2cc';
  fm(lofted('sqb', [{ z: -0.1, w: 0.035, h: 0.035, y: 0.02 }, { z: -0.06, w: 0.05, h: 0.055, y: 0.015 }, { z: 0.03, w: 0.055, h: 0.06, y: 0 }, { z: 0.09, w: 0.035, h: 0.04, y: 0.005 }], 6, { c, cb: cB }), VC(), body);
  const head = piv(body, 0, 0.04, -0.09);
  fm(lofted('sqh', [{ z: -0.06, w: 0.018, h: 0.018, y: -0.01 }, { z: -0.035, w: 0.036, h: 0.032, y: -0.003 }, { z: 0.0, w: 0.042, h: 0.042, y: 0.004 }, { z: 0.03, w: 0.025, h: 0.03, y: 0 }], 6, { c, cb: cB }), VC(), head);
  for (const sx of [-1, 1]) { fm(cone(0.014, 0.045, 4), fMat(c), head, sx * 0.022, 0.03, 0.005, 0, 0, -sx * 0.2); fm(cone(0.006, 0.02, 3), fMat('#5a2a14'), head, sx * 0.024, 0.07, 0.005); fm(ell(0.008, 0.008, 0.008, 6), fMat('#141210'), head, sx * 0.032, 0.012, -0.015, 0, 0, 0, false); }
  const tail = piv(body, 0, 0.02, 0.09); tail.rotation.x = -0.2;
  const curve = [[0, 0.03, 0.02, 0.035], [0, 0.09, 0.05, 0.045], [0, 0.16, 0.05, 0.05], [0, 0.21, 0.0, 0.045], [0, 0.22, -0.05, 0.035]];   // panache en S, touffes à facettes
  curve.forEach(([x, y, z, r], i) => fm(ell(r, r * 1.1, r, 6), fMat(i % 2 ? '#c4683a' : '#b85e30'), tail, x, y, z, i, i * 0.7, 0));
  for (const sx of [-1, 1]) fm(fg('sqleg', () => new THREE.BoxGeometry(0.02, 0.05, 0.06)), fMat(c), body, sx * 0.04, -0.045, 0.04, 0.4, 0, 0);
  return { g, body, head, tail };
}
function frogModel() {   // grenouille : corps plat taillé, gros yeux, pattes arrière repliées
  const g = new THREE.Group(), body = piv(g, 0, 0.025, 0);
  fm(lofted('frb', [{ z: -0.055, w: 0.025, h: 0.012, y: 0.0 }, { z: -0.03, w: 0.045, h: 0.022, y: 0.004 }, { z: 0.02, w: 0.05, h: 0.026, y: 0.006 }, { z: 0.055, w: 0.03, h: 0.018, y: 0.004 }], 6, { c: '#5a8a3a', cb: '#e8d890' }), VC(), body);
  for (const sx of [-1, 1]) {
    fm(ell(0.014, 0.013, 0.014, 6), fMat('#6a9a44'), body, sx * 0.025, 0.026, -0.025); fm(ell(0.009, 0.009, 0.006, 6), fMat('#141210'), body, sx * 0.03, 0.03, -0.034, 0, 0, 0, false);
    fm(fg('frth', () => new THREE.BoxGeometry(0.02, 0.016, 0.05)), fMat('#4e7a32'), body, sx * 0.05, -0.006, 0.035, 0, sx * 0.5, 0);
    fm(fg('frsh', () => new THREE.BoxGeometry(0.014, 0.012, 0.045)), fMat('#4e7a32'), body, sx * 0.065, -0.016, 0.01, 0, -sx * 0.4, 0);
    fm(fg('frft', () => new THREE.BoxGeometry(0.03, 0.005, 0.03)), fMat('#6a9a44'), body, sx * 0.06, -0.022, -0.012, 0, sx * 0.3, 0);
    fm(fg('frfr', () => new THREE.BoxGeometry(0.01, 0.025, 0.01)), fMat('#4e7a32'), body, sx * 0.03, -0.012, -0.035);
  }
  return { g, body };
}
function crabModel() {
  const g = new THREE.Group(), body = piv(g, 0, 0.04, 0), M = fMat('#d8643a');
  fm(ell(0.08, 0.03, 0.06), M, body);
  const legs = [];
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) { const p = piv(body, sx * 0.07, 0, -0.03 + i * 0.03); fm(fg('crl', () => new THREE.CylinderGeometry(0.006, 0.006, 0.08, 4).rotateZ(Math.PI / 2).translate(0.04, -0.015, 0)), M, p, 0, 0, 0, 0, sx > 0 ? 0 : Math.PI, 0.5, false); legs.push(p); }
    const cl = piv(body, sx * 0.05, 0.01, -0.06); fm(ell(0.025, 0.018, 0.03), fMat('#e8784a'), cl); legs.push(cl);
    fm(ell(0.008, 0.02, 0.008, 5), fMat('#1a1614'), body, sx * 0.025, 0.035, -0.04, 0, 0, 0, false);
  }
  return { g, body, legs };
}
function butterflyModel(c) {
  const g = new THREE.Group(), body = piv(g, 0, 0, 0); fm(ell(0.008, 0.008, 0.035, 5), fMat('#2a2420'), body, 0, 0, 0, 0, 0, 0, false);
  const wings = [];
  for (const sx of [-1, 1]) { const w = piv(body, 0, 0, 0); const sh = new THREE.Shape(); sh.moveTo(0, 0.02); sh.bezierCurveTo(sx * 0.06, 0.07, sx * 0.09, 0.0, sx * 0.05, -0.02); sh.bezierCurveTo(sx * 0.07, -0.06, sx * 0.02, -0.06, 0, -0.02); fm(fg('bfw' + sx, () => new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2)), fMat(c, { side: THREE.DoubleSide }), w, 0, 0, 0, 0, 0, 0, false); wings.push(w); }
  return { g, body, wings };
}
function marmotModel() {   // marmotte : poire dressée taillée à facettes, museau clair, petites pattes
  const g = new THREE.Group(), body = piv(g, 0, 0.0, 0), c = '#8a6a48', cB = '#c8a880';
  fm(fg('mrb2', () => loft([{ z: 0.0, w: 0.07, h: 0.06, y: 0 }, { z: 0.08, w: 0.1, h: 0.085, y: 0 }, { z: 0.18, w: 0.09, h: 0.08, y: 0 }, { z: 0.26, w: 0.06, h: 0.055, y: 0 }], 7, { c, cb: cB }).rotateX(-Math.PI / 2)), VC(), body);
  const head = piv(body, 0, 0.29, -0.01);
  fm(lofted('mrh', [{ z: -0.07, w: 0.03, h: 0.022, y: -0.012, ct: '#c8b090', cb: '#c8b090' }, { z: -0.04, w: 0.05, h: 0.04, y: -0.004 }, { z: 0.01, w: 0.06, h: 0.055, y: 0.004 }, { z: 0.045, w: 0.04, h: 0.04, y: 0 }], 6, { c: '#6a5038', cb: c }), VC(), head);
  for (const sx of [-1, 1]) { fm(ell(0.009, 0.009, 0.009, 6), fMat('#141210'), head, sx * 0.04, 0.015, -0.03, 0, 0, 0, false); fm(ell(0.016, 0.014, 0.008, 6), fMat('#6a5038'), head, sx * 0.045, 0.045, 0.02); fm(fg('mrpaw', () => new THREE.BoxGeometry(0.022, 0.05, 0.025)), fMat('#5a4430'), body, sx * 0.05, 0.2, -0.07, 0.6, 0, 0); }
  fm(cone(0.03, 0.1, 4), fMat('#4a3a2a'), body, 0, 0.03, 0.08, -2.2, 0, 0);
  return { g, body, head };
}
function heronModel() {
  const g = new THREE.Group(), body = piv(g, 0, 0.75, 0), M = fMat('#9aa0a6'), W = fMat('#e8e8e2');
  fm(ell(0.11, 0.12, 0.24), M, body, 0, 0, 0, -0.35);
  const neck = piv(body, 0, 0.08, -0.16); neck.rotation.x = -0.25; fm(upc(0.028, 0.022, 0.36), W, neck);
  const head = piv(neck, 0, 0.36, 0); fm(ell(0.04, 0.04, 0.06), W, head); fm(fg('hbeak', () => new THREE.ConeGeometry(0.018, 0.2, 5).rotateX(-Math.PI / 2).translate(0, 0, -0.13)), fMat('#d8a83a'), head);
  fm(fg('hcrest', () => new THREE.BoxGeometry(0.008, 0.008, 0.12).translate(0, 0.03, 0.08)), fMat('#2a2a30'), head);
  const legs = []; for (const sx of [-1, 1]) { const p = piv(g, sx * 0.04, 0.72, 0.04); fm(limb(0.01, 0.008, 0.72, 4), fMat('#7a6a40'), p); legs.push(p); }
  return { g, body, neck, head, legs };
}
function dolphinModel() {   // dauphin : fuseau taillé, dos gris, ventre clair, rostre, aileron, nageoires, caudale
  const g = new THREE.Group(), body = piv(g, 0, 0, 0), top = '#5a6a7a', bel = '#dfe3e6';
  fm(lofted('dlb2', [{ z: -1.0, w: 0.05, h: 0.045, y: -0.04 }, { z: -0.82, w: 0.07, h: 0.06, y: -0.03 }, { z: -0.7, w: 0.14, h: 0.15, y: 0.02 }, { z: -0.35, w: 0.22, h: 0.21, y: 0.02 }, { z: 0.1, w: 0.2, h: 0.19, y: 0.02 }, { z: 0.5, w: 0.11, h: 0.11, y: 0.03 }, { z: 0.82, w: 0.045, h: 0.05, y: 0.03 }], 8, { c: top, cb: bel }), VC(), body);
  const fin = new THREE.Shape(); fin.moveTo(0, 0); fin.lineTo(0.28, 0); fin.quadraticCurveTo(0.1, 0.12, -0.02, 0.3); fin.closePath();
  fm(fg('dlfin', () => new THREE.ExtrudeGeometry(fin, { depth: 0.03, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-0.015, 0.17, 0.1)), fMat(top), body);
  for (const sx of [-1, 1]) fm(fg('dlfl' + sx, () => { const f = new THREE.Shape(); f.moveTo(0, 0); f.lineTo(sx * 0.25, -0.1); f.lineTo(sx * 0.18, 0.05); f.closePath(); return new THREE.ExtrudeGeometry(f, { depth: 0.02, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(sx * 0.12, -0.1, -0.35); }), fMat(top), body);
  const tail = piv(body, 0, 0.03, 0.8);
  fm(fg('dlfluke', () => { const f = new THREE.Shape(); f.moveTo(0, 0); f.lineTo(0.3, 0.18); f.lineTo(0.18, 0.02); f.lineTo(0, 0.1); f.lineTo(-0.18, 0.02); f.lineTo(-0.3, 0.18); f.closePath(); return new THREE.ExtrudeGeometry(f, { depth: 0.02, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, 0.01, 0); }), fMat(top), tail);
  for (const sx of [-1, 1]) fm(ell(0.014, 0.014, 0.014, 6), fMat('#141210'), body, sx * 0.1, 0.03, -0.68, 0, 0, 0, false);
  return { g, body, tail };
}
function duckModel(male) {   // colvert : coque de bateau taillée, tête à facettes, bec plat, ailes repliées, queue relevée
  const g = new THREE.Group(), body = piv(g, 0, 0.02, 0), top = male ? '#a8a4a0' : '#8a6a4a', chest = male ? '#7a4a34' : '#9a7a58', head = male ? '#2f6a3a' : '#8a6a4a';
  fm(lofted('dkb' + male, [{ z: -0.13, w: 0.05, h: 0.045, y: 0.03, ct: chest, cb: chest }, { z: -0.09, w: 0.085, h: 0.07, y: 0.025, ct: chest, cb: chest }, { z: 0.0, w: 0.095, h: 0.065, y: 0.02 }, { z: 0.09, w: 0.075, h: 0.055, y: 0.03 }, { z: 0.15, w: 0.03, h: 0.03, y: 0.06, ct: male ? '#2a2a2e' : top, cb: male ? '#2a2a2e' : top }], 7, { c: top, cb: male ? '#e8e4dc' : '#b89a78' }), VC(), body);
  const hd = piv(body, 0, 0.1, -0.11);
  fm(fg('dkneck' + male, () => new THREE.CylinderGeometry(0.025, 0.035, 0.07, 6).translate(0, -0.03, 0)), fMat(head), hd);
  fm(ell(0.04, 0.038, 0.048, 6), fMat(head), hd, 0, 0.01, 0);
  if (male) fm(fg('dkcol', () => new THREE.CylinderGeometry(0.03, 0.03, 0.008, 6)), fMat('#f4f0e8'), hd, 0, -0.035, 0.005);
  fm(fg('dkbill', () => new THREE.BoxGeometry(0.03, 0.012, 0.06).translate(0, 0, -0.03)), fMat(male ? '#e8c23a' : '#c88a3a'), hd, 0, -0.005, -0.04, 0.12, 0, 0);
  for (const sx of [-1, 1]) {
    fm(ell(0.007, 0.007, 0.007, 6), fMat('#141210'), hd, sx * 0.032, 0.015, -0.015, 0, 0, 0, false);
    fm(fg('dkwing' + sx, () => new THREE.BoxGeometry(0.02, 0.05, 0.16).translate(0, 0, 0.02)), fMat(male ? '#8a8682' : '#7a5c40'), body, sx * 0.085, 0.04, 0.02, 0.1, sx * -0.12, 0);
    fm(fg('dkspec', () => new THREE.BoxGeometry(0.004, 0.018, 0.05)), fMat('#3a4a9a'), body, sx * 0.097, 0.03, 0.04, 0.1, sx * -0.12, 0);
  }
  return { g, body, head: hd, wings: [], legs: [] };
}
// ══ Faune, deuxième vague : modèles ══════════════════════════════════════════════════════════════════════════
// tube à facettes le long d'une polyligne (cornes, bois, cous), fusionné et mis en cache
const tubeGeo = (key, pts, r0, r1, seg = 5) => fg('tube' + key, () => {
  const parts = [], n = pts.length - 1;
  for (let i = 0; i < n; i++) parts.push(cylBetween(pts[i], pts[i + 1], lerp(r0, r1, i / n), lerp(r0, r1, (i + 1) / n), col('#ffffff'), seg));
  for (let i = 1; i < n; i++) parts.push(colorize(new THREE.IcosahedronGeometry(lerp(r0, r1, i / n), 0).translate(pts[i].x, pts[i].y, pts[i].z), col('#ffffff')));   // rotules : pas de jour aux coudes
  parts.push(colorize(new THREE.IcosahedronGeometry(r1 * 1.05, 0).translate(pts[n].x, pts[n].y, pts[n].z), col('#ffffff')));
  return mergeNI(parts);
});
const flatShape = (key, pts, opt = {}) => fg('fs' + key, () => { const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]); sh.closePath(); const g = opt.depth ? new THREE.ExtrudeGeometry(sh, { depth: opt.depth, bevelEnabled: false }).translate(0, 0, -opt.depth / 2) : new THREE.ShapeGeometry(sh); return g.rotateX(-Math.PI / 2); });   // plaque horizontale (y du tracé → avant)
// replie les ailes d'un oiseau le long du dos (k = 1) ou les déploie (k = 0)
function foldWings(m, k) {   // ordre YXZ : battement (z), puis roulis autour de l'envergure (x) qui rabat l'aile le long du flanc, puis repli vers l'arrière (y)
  m.wings.forEach((w, i) => { const sx = i ? 1 : -1, u = w.userData; if (u.y0 === undefined) u.y0 = w.position.y; w.position.y = u.y0 - k * (u.drop || 0); w.rotation.order = 'YXZ'; w.rotation.x = 1.3 * k; w.rotation.y = -sx * 1.45 * k; w.scale.x = lerp(1, 0.4, k); if (k > 0.5) w.rotation.z = -sx * 0.08; });
}
// bois palmés de l'élan : merrain court, puis une large palette dentelée, relevée en coupe
function palmAntler(head, sx, s = 1) {
  const M = fMat('#d6c6a2'), a = piv(head, sx * 0.07 * s, 0.11 * s, 0.05 * s);
  fm(tubeGeo('mbeam' + sx + s, [V(0, 0, 0), V(sx * 0.1 * s, 0.035 * s, 0.01 * s), V(sx * 0.19 * s, 0.07 * s, 0)], 0.03 * s, 0.026 * s, 6), M, a);
  fm(fg('mpalm' + sx + s, () => {
    const P = [[0, -0.05]], N = 15;
    for (let i = 0; i <= N; i++) { const u = i / N, ang = lerp(-1.35, 1.25, u), base = 0.12 + 0.2 * Math.sin(Math.PI * Math.min(1, u * 1.25)), r = i % 2 ? base * 0.8 : base + 0.07; P.push([Math.cos(ang) * r, Math.sin(ang) * r]); }
    P.push([0, 0.045]);
    const sh = new THREE.Shape(); sh.moveTo(sx * P[0][0], P[0][1]); P.slice(1).forEach(([x, y]) => sh.lineTo(sx * x, y)); sh.closePath();
    return new THREE.ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: false }).translate(0, 0, -0.011).rotateX(-Math.PI / 2).rotateZ(sx * 0.55).scale(s, s, s).translate(sx * 0.18 * s, 0.07 * s, 0);
  }), M, a);
  return a;
}
// cornes : lyre (gazelle), recourbées (chèvre), enroulées (mouflon)
function hornPts(kind, sx) {
  const pts = [];
  if (kind === 'lyre') for (let i = 0; i <= 7; i++) { const u = i / 7; pts.push(V(sx * (0.012 + 0.04 * Math.sin(u * 2.4)), 0.25 * u, 0.1 * Math.sin(u * 2.3) - 0.035 * u * u)); }
  else if (kind === 'goat') for (let i = 0; i <= 6; i++) { const u = i / 6; pts.push(V(sx * 0.03 * u, 0.11 * Math.sin(u * 1.5), 0.13 * (1 - Math.cos(u * 1.7)))); }
  else for (let i = 0; i <= 16; i++) { const u = i / 16, a = u * Math.PI * 1.7, r = 0.12 * (1 - 0.32 * u); pts.push(V(sx * 0.1 * u, r * Math.sin(a) * 0.95, r * (1 - Math.cos(a)))); }   // spirale autour de l'oreille
  return pts;
}
function addHorns(m, kind, c, r0, r1, at) { for (const sx of [-1, 1]) fm(tubeGeo('h' + kind + sx, hornPts(kind, sx), r0, r1, 6), fMat(c), m.head, sx * at[0], at[1], at[2]); }
// ── Singe : assis sur une branche, longs bras, face claire, queue qui s'enroule
function monkeyModel(c = '#5a3e2a', face = '#d8b89a') {
  const g = new THREE.Group(), body = piv(g, 0, 0.02, 0), cB = '#8a6a4e', k = c + face;
  fm(fg('mkb' + k, () => loft([{ z: 0, w: 0.075, h: 0.065, y: 0 }, { z: 0.08, w: 0.09, h: 0.075, y: 0.006 }, { z: 0.17, w: 0.085, h: 0.068, y: 0.01 }, { z: 0.25, w: 0.055, h: 0.05, y: 0.004 }], 7, { c: cB, cb: c }).rotateX(-Math.PI / 2)), VC(), body);
  const head = piv(body, 0, 0.3, -0.01), Mf = fMat(face), Mc = fMat(c);
  fm(ell(0.068, 0.066, 0.062, 10), Mc, head);
  fm(ell(0.052, 0.056, 0.026, 6), Mf, head, 0, -0.006, -0.046);   // masque
  fm(ell(0.034, 0.024, 0.024, 6), Mf, head, 0, -0.03, -0.066);    // museau
  fm(ell(0.012, 0.006, 0.004, 6), fMat('#3a2a22'), head, 0, -0.026, -0.09, 0, 0, 0, false);
  for (const sx of [-1, 1]) {
    fm(ell(0.01, 0.01, 0.008, 6), fMat('#141210'), head, sx * 0.022, 0.012, -0.068, 0, 0, 0, false);
    fm(ell(0.004, 0.004, 0.003, 6), fMat('#f4f4f0'), head, sx * 0.025, 0.016, -0.075, 0, 0, 0, false);
    fm(ell(0.02, 0.024, 0.008, 6), Mf, head, sx * 0.066, 0.008, 0.0, 0, sx * 0.4, 0);   // oreilles
  }
  fm(ell(0.05, 0.022, 0.05, 6), Mc, head, 0, 0.055, 0.008);   // calotte
  const arms = [], fore = [], legs = [];
  for (const sx of [-1, 1]) {
    const sh = piv(body, sx * 0.08, 0.22, -0.005); sh.rotation.set(0.55, 0, sx * 0.12);
    fm(limb(0.022, 0.018, 0.15, 5), Mc, sh);
    const el = piv(sh, 0, -0.15, 0); el.rotation.x = 0.6; fm(limb(0.018, 0.015, 0.14, 5), Mc, el); fm(ell(0.018, 0.022, 0.014, 6), Mf, el, 0, -0.15, 0);
    arms.push(sh); fore.push(el);
    const hp = piv(body, sx * 0.055, 0.03, -0.02); hp.rotation.x = 1.45;
    fm(limb(0.028, 0.022, 0.14, 5), Mc, hp);
    const kn = piv(hp, 0, -0.14, 0); kn.rotation.x = -1.45; fm(limb(0.02, 0.017, 0.13, 5), Mc, kn); fm(ell(0.02, 0.012, 0.03, 6), Mf, kn, 0, -0.135, -0.012);
    legs.push(hp);
  }
  const tail = []; let p = piv(body, 0, 0.03, 0.055); p.rotation.x = -0.35;
  for (let i = 0; i < 9; i++) { fm(limb(0.014 - i * 0.001, 0.013 - i * 0.001, 0.075, 5), Mc, p); tail.push(p); p = piv(p, 0, -0.07, 0); }
  return { g, body, head, arms, fore, legs, tail };
}
// ── Grand échassier : corps en goutte, cou en deux segments (S), ailes repliées qui s'ouvrent, longues pattes fines
function waderModel(o) {
  const s = o.s, g = new THREE.Group(), body = piv(g, 0, o.leg * s, 0), k = JSON.stringify(o);
  body.rotation.x = o.tilt || 0;
  fm(lofted('wd' + k, [{ z: -0.2 * s, w: 0.06 * s, h: 0.06 * s, y: 0.03 * s }, { z: -0.1 * s, w: 0.12 * s, h: 0.115 * s, y: 0.012 * s }, { z: 0.08 * s, w: 0.12 * s, h: 0.11 * s, y: 0 }, { z: 0.24 * s, w: 0.06 * s, h: 0.05 * s, y: -0.015 * s, ct: o.tailC || o.c, cb: o.tailC || o.c }], 7, { c: o.c, cb: o.cB || o.c }), VC(), body);
  if (o.bustle) fm(fg('wdb' + s, () => new THREE.ConeGeometry(0.075 * s, 0.24 * s, 6).translate(0, 0.12 * s, 0).scale(1.3, 1, 0.7)), fMat(o.bustle), body, 0, 0.02 * s, 0.16 * s, 2.05, 0, 0);   // « tournure » de plumes noires (grue)
  const wings = [];
  for (const sx of [-1, 1]) {
    const w = piv(body, sx * 0.1 * s, 0.07 * s, -0.08 * s), ws = 0.4 * s; w.userData.drop = 0.3 * ws;
    fm(flatShape('wdwA' + sx + ws, [[0, 0.35], [sx * 1.5, 0.3], [sx * 1.4, -0.5], [0, -0.75]].map(([x, y]) => [x * ws, y * ws])), fMat(o.wingC || o.c, { side: THREE.DoubleSide }), w);
    fm(flatShape('wdwB' + sx + ws, [[sx * 1.45, 0.3], [sx * 2.6, 0.05], [sx * 2.35, -0.35], [sx * 1.4, -0.5]].map(([x, y]) => [x * ws, y * ws])), fMat(o.tipC || o.wingC || o.c, { side: THREE.DoubleSide }), w);
    if (o.second) fm(flatShape('wdwC' + sx + ws, [[sx * 0.2, -0.55], [sx * 1.4, -0.45], [sx * 1.3, -0.85], [sx * 0.2, -0.9]].map(([x, y]) => [x * ws, y * ws])), fMat(o.second, { side: THREE.DoubleSide }), w, 0, -0.003, 0);   // rémiges secondaires
    wings.push(w);
  }
  const neck = piv(body, 0, 0.07 * s, -0.17 * s); neck.rotation.x = o.neckA;
  fm(upc(0.04 * s, 0.03 * s, o.n1 * s, 6), fMat(o.neckC || o.c), neck);
  const neck2 = piv(neck, 0, o.n1 * s, 0); neck2.rotation.x = o.neck2A;
  fm(upc(0.03 * s, 0.024 * s, o.n2 * s, 6), fMat(o.neck2C || o.neckC || o.c), neck2);
  const head = piv(neck2, 0, o.n2 * s, 0); head.rotation.x = -(o.neckA + o.neck2A) + (o.headA || 0);
  fm(ell(0.035 * s, 0.038 * s, 0.05 * s, 10), fMat(o.headC || o.neck2C || o.c), head);
  if (o.crown) fm(ell(0.024 * s, 0.012 * s, 0.026 * s, 6), fMat(o.crown), head, 0, 0.034 * s, 0.004 * s, 0, 0, 0, false);
  if (o.cheek) for (const sx of [-1, 1]) fm(ell(0.008 * s, 0.024 * s, 0.03 * s, 6), fMat(o.cheek), head, sx * 0.03 * s, -0.004 * s, 0.012 * s, 0, 0, 0, false);
  fm(fg('wdbk' + s + o.beak, () => new THREE.ConeGeometry(0.016 * s, o.beak * s, 5).rotateX(-Math.PI / 2).translate(0, 0, -o.beak * s / 2)), fMat(o.beakC), head, 0, -0.008 * s, -0.035 * s);
  for (const sx of [-1, 1]) fm(ell(0.008 * s, 0.008 * s, 0.008 * s, 6), fMat(o.eyeC || '#141210'), head, sx * 0.029 * s, 0.01 * s, -0.018 * s, 0, 0, 0, false);
  if (o.plume) fm(fg('wdpl' + s, () => new THREE.BoxGeometry(0.004 * s, 0.004 * s, 0.14 * s).translate(0, 0, 0.07 * s)), fMat(o.plume), head, 0, 0.02 * s, 0.03 * s, 0.35, 0, 0);
  const legs = [], Ml = fMat(o.legC), L = o.leg * s;
  for (const sx of [-1, 1]) {
    const p = piv(g, sx * 0.045 * s, L, 0.03 * s);
    fm(limb(0.012 * s, 0.009 * s, L * 0.5, 4), Ml, p);
    const kn = piv(p, 0, -L * 0.5, 0); fm(ell(0.012 * s, 0.012 * s, 0.012 * s, 6), Ml, kn, 0, 0, 0, 0, 0, 0, false);
    fm(limb(0.009 * s, 0.008 * s, L * 0.5, 4), Ml, kn);
    for (const a of [-0.5, 0, 0.5]) fm(fg('wdtoe' + s, () => new THREE.BoxGeometry(0.008 * s, 0.006 * s, 0.07 * s).translate(0, 0, -0.03 * s)), fMat(o.footC || o.legC), kn, 0, -L * 0.5 + 0.003, 0, 0, a, 0, false);
    legs.push(p);
  }
  return { g, body, neck, neck2, head, wings, legs, o };
}
// ── Cygne : coque de bateau, ailes relevées, cou en S d'une pièce, bec orange à tubercule noir
function swanModel() {
  const g = new THREE.Group(), body = piv(g, 0, 0.03, 0), W = '#f6f4ee', MW = fMat(W);
  fm(lofted('swb', [{ z: -0.3, w: 0.09, h: 0.07, y: 0.06 }, { z: -0.2, w: 0.19, h: 0.13, y: 0.05 }, { z: 0.04, w: 0.23, h: 0.14, ht: 0.2, y: 0.05 }, { z: 0.27, w: 0.17, h: 0.11, ht: 0.17, y: 0.08 }, { z: 0.42, w: 0.05, h: 0.05, y: 0.17 }], 8, { c: W, cb: '#e2ded4' }), VC(), body);
  for (const sx of [-1, 1]) fm(ell(0.07, 0.055, 0.26, 6), MW, body, sx * 0.13, 0.17, 0.1, -0.22, 0, sx * 0.28);   // ailes arquées
  fm(tubeGeo('swneck', [V(0, 0.12, -0.2), V(0, 0.27, -0.31), V(0, 0.42, -0.31), V(0, 0.54, -0.25), V(0, 0.6, -0.19)], 0.055, 0.034, 7), MW, body);
  const head = piv(body, 0, 0.6, -0.19);
  fm(ell(0.04, 0.042, 0.06, 10), MW, head, 0, 0, -0.03);
  fm(fg('swbill', () => new THREE.ConeGeometry(0.022, 0.1, 6).rotateX(-Math.PI / 2 - 0.35).translate(0, -0.02, -0.1)), fMat('#e8782e'), head);
  fm(ell(0.016, 0.014, 0.014, 6), fMat('#1a1816'), head, 0, 0.002, -0.07, 0, 0, 0, false);   // tubercule
  for (const sx of [-1, 1]) fm(ell(0.012, 0.018, 0.022, 6), fMat('#1a1816'), head, sx * 0.03, -0.004, -0.06, 0, 0, 0, false);   // masque noir + œil
  return { g, body, head, wings: [], legs: [] };
}
// ── Truite : fuseau argenté et vert, bande rosée, nageoires, queue fourchue
function troutModel() {
  const g = new THREE.Group(), body = piv(g, 0, 0, 0);
  fm(lofted('trout', [{ z: -0.17, w: 0.012, h: 0.014, y: -0.004 }, { z: -0.12, w: 0.027, h: 0.032, y: 0 }, { z: -0.02, w: 0.034, h: 0.044, y: 0.004 }, { z: 0.08, w: 0.025, h: 0.032, y: 0.002 }, { z: 0.15, w: 0.009, h: 0.014, y: 0 }], 7, { c: '#4e6a52', cb: '#ece8dc' }), VC(), body);
  for (const sx of [-1, 1]) { fm(ell(0.004, 0.011, 0.1, 6), fMat('#d88a8e'), body, sx * 0.03, -0.002, -0.01, 0, 0, 0, false); fm(ell(0.008, 0.008, 0.005, 6), fMat('#141210'), body, sx * 0.018, 0.006, -0.135, 0, 0, 0, false); }
  fm(flatShape('trdor', [[0, 0], [0, 0.06], [0.04, 0.03]], { depth: 0.004 }), fMat('#3e5a42'), body, 0, 0.04, -0.02, 0, 0, Math.PI / 2);
  const tail = piv(body, 0, 0, 0.145);
  fm(flatShape('trtail', [[0, 0.01], [0.05, -0.05], [0.015, -0.03], [0, -0.04], [-0.015, -0.03], [-0.05, -0.05]], { depth: 0.004 }), fMat('#4e6a52'), tail, 0, 0, 0, 0, 0, Math.PI / 2);
  return { g, body, tail };
}
// ── Libellule : thorax, gros yeux, abdomen fin coloré, deux paires d'ailes translucides
function dragonflyModel(c = '#2a8ad8') {
  const g = new THREE.Group(), body = piv(g, 0, 0, 0), s = 1.5, MW = fMat('#dcecf1', { transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false });
  fm(ell(0.009 * s, 0.009 * s, 0.013 * s, 6), fMat('#2e4a5e'), body, 0, 0, -0.012 * s, 0, 0, 0, false);
  for (const sx of [-1, 1]) fm(ell(0.0075 * s, 0.0075 * s, 0.0075 * s, 6), fMat('#2a5a7a'), body, sx * 0.0055 * s, 0.002 * s, -0.026 * s, 0, 0, 0, false);
  fm(fg('dfab' + c, () => new THREE.CylinderGeometry(0.0028 * s, 0.0045 * s, 0.062 * s, 5).rotateX(Math.PI / 2).translate(0, 0, 0.03 * s)), fMat(c), body, 0, 0, 0, 0, 0, 0, false);
  const wings = [];
  for (const [z, L] of [[-0.016, 0.048], [-0.006, 0.044]]) for (const sx of [-1, 1]) {
    const w = piv(body, 0, 0.006 * s, z * s), pts = [];
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; pts.push([sx * (L / 2 + Math.cos(a) * L / 2) * s, Math.sin(a) * 0.0065 * s]); }
    fm(flatShape('dfw' + sx + L, pts), MW, w, 0, 0, 0, 0, 0, 0, false); wings.push(w);
  }
  return { g, body, wings };
}
// ── Chauve-souris : petit corps velu, oreilles, ailes membraneuses festonnées
function batModel() {
  const g = new THREE.Group(), body = piv(g, 0, 0, 0), M = fMat('#4a3a32');
  fm(ell(0.026, 0.024, 0.048, 6), M, body);
  fm(ell(0.02, 0.019, 0.02, 6), fMat('#3a2e28'), body, 0, 0.008, -0.05);
  for (const sx of [-1, 1]) fm(cone(0.009, 0.026, 4), fMat('#3a2e28'), body, sx * 0.011, 0.02, -0.05, -0.2, 0, -sx * 0.3, false);
  const wings = [];
  for (const sx of [-1, 1]) { const w = piv(body, sx * 0.018, 0.006, -0.012); fm(flatShape('batw' + sx, [[0, 0.03], [sx * 0.09, 0.05], [sx * 0.18, 0.025], [sx * 0.155, -0.02], [sx * 0.125, -0.005], [sx * 0.1, -0.05], [sx * 0.07, -0.03], [sx * 0.045, -0.06], [0, -0.045]]), fMat('#2e2420', { side: THREE.DoubleSide }), w, 0, 0, 0, 0, 0, 0, false); wings.push(w); }
  return { g, body, wings };
}
// ── Morpho : grandes ailes bleu électrique bordées de noir
function morphoModel() {
  const g = new THREE.Group(), body = piv(g, 0, 0, 0), s = 1.7; fm(ell(0.008 * s, 0.008 * s, 0.035 * s, 5), fMat('#1e1a16'), body, 0, 0, 0, 0, 0, 0, false);
  const wings = [];
  for (const sx of [-1, 1]) {
    const w = piv(body, 0, 0, 0), path = k => { const sh = new THREE.Shape(), X = v => sx * v * s * k, Y = v => v * s * k; sh.moveTo(X(0), Y(0.02)); sh.bezierCurveTo(X(0.06), Y(0.075), X(0.095), Y(0.0), X(0.05), Y(-0.02)); sh.bezierCurveTo(X(0.07), Y(-0.06), X(0.02), Y(-0.06), X(0), Y(-0.02)); return sh; };
    fm(fg('mpw' + sx, () => new THREE.ShapeGeometry(path(1)).rotateX(-Math.PI / 2)), fMat('#16141a', { side: THREE.DoubleSide }), w, 0, 0, 0, 0, 0, 0, false);
    fm(fg('mpwi' + sx, () => new THREE.ShapeGeometry(path(0.8)).rotateX(-Math.PI / 2).translate(sx * 0.009 * s, 0.0015, 0.0)), fMat('#2a86ff', { side: THREE.DoubleSide, emissive: '#0a2a80' }), w, 0, 0, 0, 0, 0, 0, false);
    wings.push(w);
  }
  return { g, body, wings };
}
// ── Phoque veau-marin : fuseau gris tacheté, tête ronde, grands yeux, nageoires
function sealModel(c = '#8e8c86') {
  const g = new THREE.Group(), body = piv(g, 0, 0.17, 0), cB = '#cfc8b8', Mc = fMat(c);
  fm(lofted('seal' + c, [{ z: -0.4, w: 0.08, h: 0.08, y: 0.02 }, { z: -0.3, w: 0.15, h: 0.14, y: 0.01 }, { z: -0.05, w: 0.21, h: 0.18, y: 0 }, { z: 0.2, w: 0.17, h: 0.14, y: -0.02 }, { z: 0.38, w: 0.08, h: 0.07, y: -0.04 }, { z: 0.48, w: 0.04, h: 0.04, y: -0.05 }], 8, { c, cb: cB }), VC(), body);
  for (const [x, y, z] of [[0.08, 0.15, -0.1], [-0.1, 0.13, 0.05], [0.05, 0.14, 0.12], [-0.04, 0.17, -0.2], [0.11, 0.1, 0.22], [-0.12, 0.07, -0.25]]) fm(ell(0.025, 0.006, 0.02, 6), fMat('#5a5650'), body, x, y, z, 0, R(0, 3), 0, false);
  const head = piv(body, 0, 0.03, -0.38); head.rotation.x = 0.15;
  fm(ell(0.1, 0.095, 0.11, 10), Mc, head, 0, 0.03, -0.04);
  fm(ell(0.06, 0.05, 0.06, 6), fMat('#a8a296'), head, 0, 0.0, -0.13);
  fm(ell(0.022, 0.016, 0.01, 6), fMat('#1e1a18'), head, 0, 0.012, -0.19, 0, 0, 0, false);
  for (const sx of [-1, 1]) { fm(ell(0.022, 0.022, 0.016, 6), fMat('#141210'), head, sx * 0.055, 0.055, -0.11, 0, 0, 0, false); fm(ell(0.007, 0.007, 0.004, 6), fMat('#f4f4f0'), head, sx * 0.06, 0.064, -0.124, 0, 0, 0, false); }
  const fl = [];
  for (const sx of [-1, 1]) { const f = piv(body, sx * 0.17, -0.11, -0.2); f.rotation.set(0.3, 0, sx * 0.5); fm(fg('sealfl', () => new THREE.BoxGeometry(0.035, 0.12, 0.07).translate(0, -0.05, 0)), Mc, f); fl.push(f); }
  const tail = piv(body, 0, -0.04, 0.46);
  for (const sx of [-1, 1]) fm(flatShape('sealt' + sx, [[0, 0], [sx * 0.08, -0.14], [sx * 0.02, -0.16]], { depth: 0.015 }), fMat('#6e6a64'), tail, 0, 0, 0, 0, 0, 0);
  return { g, body, head, tail, fl };
}
// ── Tortue marine : carapace en dôme à écailles hexagonales, plastron clair, longues nageoires avant
function turtleModel() {
  const g = new THREE.Group(), body = piv(g, 0, 0, 0), Ms = fMat('#7a6440'), Mk = fMat('#8a7c54');
  fm(fg('tshell', () => new THREE.IcosahedronGeometry(1, 1).scale(0.26, 0.11, 0.34)), Ms, body, 0, 0.03, 0);
  fm(ell(0.24, 0.045, 0.31, 6), fMat('#e4d4a4'), body, 0, -0.01, 0);
  for (const [x, z] of [[0, -0.15], [0, 0], [0, 0.15], [-0.13, -0.07], [0.13, -0.07], [-0.13, 0.08], [0.13, 0.08]]) {
    const e = 1 - (x / 0.27) ** 2 - (z / 0.35) ** 2, y = 0.03 + 0.11 * Math.sqrt(Math.max(0.02, e));
    fm(fg('tscute', () => new THREE.CylinderGeometry(0.068, 0.072, 0.018, 6)), fMat('#5a4a2e'), body, x, y - 0.004, z, (z / 0.34) * 0.75, 0, -(x / 0.26) * 0.75);
  }
  const head = piv(body, 0, 0.0, -0.32);
  fm(ell(0.055, 0.048, 0.075, 6), Mk, head, 0, 0.01, -0.05);
  for (const sx of [-1, 1]) fm(ell(0.012, 0.012, 0.012, 6), fMat('#141210'), head, sx * 0.04, 0.025, -0.08, 0, 0, 0, false);
  const fl = [], rl = [];
  for (const sx of [-1, 1]) {
    const f = piv(body, sx * 0.19, -0.005, -0.17); fm(flatShape('tfl' + sx, [[0, 0.04], [sx * 0.34, -0.1], [sx * 0.32, -0.16], [0, -0.05]], { depth: 0.014 }), Mk, f); fl.push(f);
    const r = piv(body, sx * 0.13, -0.005, 0.27); fm(flatShape('trl' + sx, [[0, 0.02], [sx * 0.12, -0.08], [sx * 0.05, -0.12], [0, -0.04]], { depth: 0.012 }), Mk, r); rl.push(r);
  }
  return { g, body, head, fl, rl };
}
// ── Raie léopard : losange aplati, ailes en deux segments qui ondulent, longue queue fouet, dos tacheté
function rayModel() {
  const g = new THREE.Group(), body = piv(g, 0, 0, 0), top = '#262c34', Mt = fMat(top, { side: THREE.DoubleSide }), Mdot = fMat('#f4f6f2');
  fm(lofted('raybody', [{ z: -0.34, w: 0.05, h: 0.03, y: 0 }, { z: -0.24, w: 0.11, h: 0.06, y: 0.01 }, { z: -0.04, w: 0.15, h: 0.065, y: 0.012 }, { z: 0.16, w: 0.1, h: 0.04, y: 0.005 }, { z: 0.26, w: 0.03, h: 0.02, y: 0 }], 7, { c: top, cb: '#e8ecee' }), VC(), body);
  const wings = [];
  for (const sx of [-1, 1]) {
    const inn = piv(body, sx * 0.13, 0, -0.04), out = piv(inn, sx * 0.3, 0, 0.02);
    fm(flatShape('rayi' + sx, [[0, 0.24], [sx * 0.31, 0.03], [sx * 0.3, -0.1], [0, -0.18]], { depth: 0.012 }), Mt, inn);
    fm(flatShape('rayo' + sx, [[0, 0.01], [sx * 0.27, -0.14], [0, -0.12]], { depth: 0.008 }), Mt, out);
    for (const [x, z] of [[0.08, -0.05], [0.18, 0.02], [0.12, 0.1], [0.22, -0.06]]) fm(ell(0.014, 0.004, 0.014, 6), Mdot, inn, sx * x, 0.007, z, 0, 0, 0, false);
    fm(ell(0.012, 0.004, 0.012, 6), Mdot, out, sx * 0.07, 0.005, -0.03, 0, 0, 0, false);
    wings.push([inn, out]);
  }
  for (const [x, z] of [[0, -0.1], [0.05, 0.06], [-0.05, 0.06]]) fm(ell(0.014, 0.004, 0.014, 6), Mdot, body, x, 0.07, z, 0, 0, 0, false);
  for (const sx of [-1, 1]) fm(ell(0.014, 0.014, 0.014, 6), fMat('#141210'), body, sx * 0.05, 0.035, -0.26, 0, 0, 0, false);
  const tail = piv(body, 0, 0, 0.25); fm(fg('raytail', () => new THREE.CylinderGeometry(0.006, 0.0015, 0.75, 4).rotateX(Math.PI / 2).translate(0, 0, 0.375)), fMat('#2a3440'), tail, 0, 0, 0, 0, 0, 0, false);
  return { g, body, wings, tail };
}
// ── Lézard : corps plat taillé, tête en coin, pattes écartées, longue queue articulée
function lizardModel(c, cB, spot) {
  const g = new THREE.Group(), body = piv(g, 0, 0.024, 0), k = c + spot, Mc = fMat(c), s = 1.4;
  fm(lofted('lzb' + k, [{ z: -0.06 * s, w: 0.015 * s, h: 0.011 * s, y: 0 }, { z: -0.035 * s, w: 0.026 * s, h: 0.017 * s, y: 0.002 * s }, { z: 0.02 * s, w: 0.029 * s, h: 0.018 * s, y: 0.002 * s }, { z: 0.06 * s, w: 0.016 * s, h: 0.012 * s, y: 0 }], 6, { c, cb: cB }), VC(), body);
  const head = piv(body, 0, 0.003 * s, -0.058 * s);
  fm(lofted('lzh' + k, [{ z: -0.042 * s, w: 0.006 * s, h: 0.005 * s, y: -0.002 * s }, { z: -0.022 * s, w: 0.015 * s, h: 0.01 * s, y: 0 }, { z: 0.0, w: 0.017 * s, h: 0.012 * s, y: 0.001 * s }], 6, { c, cb: cB }), VC(), head);
  for (const sx of [-1, 1]) fm(ell(0.0045 * s, 0.0045 * s, 0.0045 * s, 6), fMat('#141210'), head, sx * 0.012 * s, 0.005 * s, -0.016 * s, 0, 0, 0, false);
  if (spot) for (const [x, z] of [[0.012, -0.03], [-0.014, -0.01], [0.01, 0.015], [-0.008, 0.035], [0.016, 0.042], [-0.018, 0.022]]) fm(ell(0.005 * s, 0.002 * s, 0.005 * s, 6), fMat(spot), body, x * s, 0.017 * s, z * s, 0, 0, 0, false);
  const tail = []; let p = piv(body, 0, 0, 0.058 * s);
  [[0.012, 0.007, 0.06], [0.007, 0.004, 0.065], [0.004, 0.0012, 0.075]].forEach(([r0, r1, L], i) => { fm(fg('lzt' + i + s, () => new THREE.CylinderGeometry(r1 * s, r0 * s, L * s, 5).rotateX(Math.PI / 2).translate(0, 0, L * s / 2)), Mc, p); tail.push(p); p = piv(p, 0, 0, L * s); });
  const legs = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const l = piv(body, sx * 0.022 * s, -0.004 * s, sz * 0.034 * s);
    fm(fg('lzl' + sx + s, () => new THREE.BoxGeometry(0.03 * s, 0.006 * s, 0.008 * s).translate(sx * 0.015 * s, 0, 0)), Mc, l, 0, 0, 0, 0, sz * sx * 0.5, 0, false);
    fm(fg('lzf' + s, () => new THREE.BoxGeometry(0.006 * s, 0.018 * s, 0.006 * s)), Mc, l, sx * 0.026 * s * Math.cos(0.5), -0.008 * s, -sz * 0.026 * s * Math.sin(0.5), 0, 0, 0, false);
    legs.push(l);
  }
  return { g, body, head, tail, legs };
}
// ── Catalogue : biomes (poids), rareté par tronçon, taille des groupes, habitat, comportement, cris
const FAUNA = {
  deer:     { name: 'Cerf & biches', biomes: { foret: 1, automne: 1, clairiere: 1.2, taiga: 0.5 }, p: 0.32, n: [2, 5], hab: 'land', time: 'day', flee: 10, walk: 1.1, run: 6.5, call: 'deer',
              make: i => { const m = quadruped({ L: 1.08, R: 0.29, W: 0.23, leg: 0.74, legR: 0.042, neckL: 0.5, nR: 0.075, neckA: -0.5, hW: 0.095, hH: 0.1, hL: 0.3, snout: 0.15, muzzle: 0.55, c: '#9a6640', cB: '#e2cfb0', c2: '#8a5c3a', c3: '#2a2420', sock: '#7a5236', rump: '#f2ece0', noseC: '#2a2420', ear: [0.055, 0.15], earIn: '#e8d0b8', tail: [0.1, 0.035], tailC: '#f4f0e6', tailA: 0.9 });
                if (i === 0) for (const sx of [-1, 1]) antlers(m.head, sx, 1.1); return m; } },
  rabbit:   { name: 'Lapin', biomes: { prairie: 1, clairiere: 1.2, foret: 0.4, lande: 0.6, alpage: 0.5 }, p: 0.5, n: [1, 3], hab: 'land', time: 'day', flee: 6, walk: 0.8, run: 5, kind: 'hop', make: () => rabbitModel(rnd() < 0.3 ? '#8a7a6a' : '#b8a088') },
  squirrel: { name: 'Écureuil', biomes: { foret: 1, automne: 1.2, pinede: 0.8, taiga: 0.6, clairiere: 0.5 }, p: 0.42, n: [1, 2], hab: 'tree', time: 'day', flee: 4, kind: 'climb', make: squirrelModel },
  fox:      { name: 'Renard', biomes: { foret: 0.8, clairiere: 1, prairie: 0.6, pinede: 0.6, taiga: 0.6, steppe: 0.5 }, p: 0.15, n: [1, 1], hab: 'land', time: 'dusk', flee: 7, walk: 1.4, run: 5.5,
              make: () => quadruped({ L: 0.66, R: 0.12, W: 0.1, leg: 0.22, legR: 0.022, neckL: 0.14, nR: 0.055, neckA: -1.0, hW: 0.085, hH: 0.075, hL: 0.17, snout: 0.12, muzzle: 0.5, c: '#d4702a', cB: '#f2ece2', muzzleC: '#dc7a3a', c2: '#c8662a', sock: '#1e1a18', c3: '#141210', ear: [0.04, 0.1], earC: '#2a2420', earIn: '#f2e2d0', earOut: 0.35, tail: [0.38, 0.05], tailBush: 1, tailC: '#d8782e', tailTip: '#f4f0e8', tailA: 1.15 }) },
  boar:     { name: 'Sanglier', biomes: { automne: 1, foret: 0.6, maquis: 1, clairiere: 0.4 }, p: 0.12, n: [2, 4], hab: 'land', time: 'any', flee: 5, walk: 0.8, run: 4.5,
              make: () => { const m = quadruped({ prof: [[-0.5, 0.5, 0.6, 0.15], [-0.32, 1.0, 1.1, 0.12, 1.32, 0.95], [-0.08, 0.95, 1.0, 0.06, 1.15, 0.9], [0.18, 0.85, 0.85, 0, 0.9, 0.85], [0.38, 0.85, 0.8, 0], [0.5, 0.42, 0.45, 0.05]], sides: 6, L: 0.9, R: 0.3, W: 0.2, leg: 0.3, legR: 0.04, neckL: 0.12, nR: 0.15, neckA: -1.3, hW: 0.12, hH: 0.14, hL: 0.3, snout: 0.22, muzzle: 0.55, c: '#4a3a2e', cB: '#5a4838', c2: '#3a2e24', c3: '#1a1614', muzzleC: '#5a4a3e', noseC: '#8a6a60', ear: [0.04, 0.09], earIn: '#6a5040', earOut: 0.4, mane: 1, maneC: '#2a2018', crest: 1, tail: [0.15, 0.014], tailTuft: '#1a1614' });
                for (const sx of [-1, 1]) fm(fg('tusk2', () => new THREE.ConeGeometry(0.012, 0.07, 5).translate(0, 0.035, 0)), fMat('#f0e8d8'), m.head, sx * 0.06, -0.08, -0.38, -0.3, 0, sx * 0.4, false); return m; } },
  sheep:    { name: 'Mouton', biomes: { lande: 1.2, prairie: 0.6, alpage: 0.6, steppe: 0.5 }, p: 0.27, n: [3, 7], hab: 'land', time: 'day', flee: 4, walk: 0.6, run: 3, call: 'sheep',
              make: () => { const m = quadruped({ L: 0.78, R: 0.28, W: 0.25, leg: 0.32, legR: 0.028, neckL: 0.1, nR: 0.08, neckA: -1.0, hW: 0.075, hH: 0.085, hL: 0.2, snout: 0.09, c: '#eeeae0', c2: '#2a2622', c3: '#141210', headC: '#2a2622', ear: [0.035, 0.09], earC: '#2a2622', earIn: '#4a3e38', earOut: 1.3, fluffy: 1, tail: [0.1, 0.035], tailC: '#eeeae0' });
                fm(fg('woolcap', () => new THREE.IcosahedronGeometry(1, 1).scale(0.075, 0.05, 0.08)), fMat('#eeeae0'), m.head, 0, 0.07, -0.02); return m; } },
  cow:      { name: 'Vache à cloche', biomes: {}, near: 'chalet', p: 0.6, n: [2, 4], hab: 'land', time: 'any', flee: 2.5, walk: 0.5, run: 1.2, call: 'cow',
              make: () => { const m = quadruped({ L: 1.4, R: 0.42, W: 0.35, leg: 0.58, legR: 0.065, neckL: 0.28, nR: 0.16, neckA: -1.1, hW: 0.15, hH: 0.15, hL: 0.36, snout: 0.16, muzzle: 0.85, muzzleC: '#e0b4a8', noseC: '#b87a70', c: '#ffffff', tex: 'cow', cB: '#f4f0e6', c2: '#f0ece2', c3: '#2a2420', headC: '#f0ece2', ear: [0.07, 0.1], earOut: 1.5, earIn: '#e0b4a8', tail: [0.6, 0.022], tailC: '#f0ece2', tailTuft: '#2a2420', tailA: 0.15 });
                for (const sx of [-1, 1]) fm(fg('cowhorn', () => new THREE.ConeGeometry(0.022, 0.13, 6).translate(0, 0.065, 0)), fMat('#e8dcc0'), m.head, sx * 0.11, 0.11, 0, 0, 0, -sx * 1.1, false);
                fm(ell(0.11, 0.07, 0.12), fMat('#e8b4a8'), m.body, 0, -0.42, 0.25);   // pis
                const bell = piv(m.neck, 0, 0.12, -0.15); fm(fg('bell', () => new THREE.CylinderGeometry(0.035, 0.065, 0.11, 10)), fMat('#c8a040'), bell, 0, -0.07, 0); fm(fg('strap', () => new THREE.TorusGeometry(0.16, 0.018, 4, 14)), fMat('#6a3a2a'), m.neck, 0, 0.12, 0, Math.PI / 2, 0, 0, false); m.bell = bell; return m; } },
  marmot:   { name: 'Marmotte', biomes: { alpage: 1.2, montagne: 1 }, p: 0.46, n: [1, 3], hab: 'land', time: 'day', flee: 8, kind: 'marmot', call: 'marmot', make: marmotModel },
  ibex:     { name: 'Bouquetin', biomes: { montagne: 1.2, alpage: 0.3 }, p: 0.2, n: [1, 4], hab: 'rock', time: 'day', flee: 8, walk: 0.7, run: 3.5,
              make: () => { const m = quadruped({ L: 0.88, R: 0.28, W: 0.21, leg: 0.5, legR: 0.04, neckL: 0.26, nR: 0.1, neckA: -0.75, hW: 0.085, hH: 0.1, hL: 0.24, snout: 0.1, c: '#8a7a66', cB: '#d8ccb8', c2: '#6a5a48', sock: '#4a3e32', c3: '#2a2420', ear: [0.03, 0.08], earOut: 1.0, beard: 1, tail: [0.08, 0.025], tailC: '#3a3028' });
                const H = fMat('#5a4e40'); for (const sx of [-1, 1]) { const h = piv(m.head, sx * 0.04, 0.09, 0.02); let prev = V(0, 0, 0); for (let i = 1; i <= 8; i++) { const an = i / 8 * 2.4, q = V(sx * i * 0.008, Math.sin(an) * 0.3, (1 - Math.cos(an)) * 0.3), r0 = 0.03 - (i - 1) * 0.003; h.add(Object.assign(new THREE.Mesh(cylBetween(prev, q, r0, r0 - 0.003, col('#ffffff'), 5), H), { castShadow: true })); if (i % 2 === 0) h.add(Object.assign(new THREE.Mesh(cylBetween(prev.clone().lerp(q, 0.5), prev.clone().lerp(q, 0.55), r0 * 1.25, r0 * 1.25, col('#ffffff'), 5), fMat('#4a3e32')), {})); prev = q; } } return m; } },   // cornes annelées continues
  heron:    { name: 'Héron cendré', biomes: { marais: 1.3, mangrove: 0.9 }, water: 'shallow', p: 0.38, n: [1, 1], hab: 'shallow', time: 'day', flee: 5, kind: 'wader', make: heronModel },
  duck:     { name: 'Canard', biomes: { marais: 1.2 }, water: 'fresh', p: 0.48, n: [2, 5], hab: 'water', time: 'day', flee: 4, kind: 'duck', call: 'duck',
              make: () => duckModel(rnd() < 0.5) },
  frog:     { name: 'Grenouille', biomes: { marais: 1.5, mangrove: 0.6 }, water: 'fresh', p: 0.56, n: [2, 5], hab: 'shore', time: 'any', flee: 2.5, kind: 'hop', make: frogModel },
  gull:     { name: 'Mouette', biomes: { littoral: 1.3, mangrove: 0.4 }, p: 0.55, n: [2, 5], hab: 'shore', time: 'day', flee: 4, kind: 'bird', call: 'gull', make: () => birdModel({ s: 0.14, c: '#f4f4f0', c2: '#a8b0b8', tipC: '#1e1e22', tailC: '#f4f4f0', beakC: '#e8c23a', legs: 0.1, legC: '#e8a23a' }) },
  crab:     { name: 'Crabe', biomes: { littoral: 1.2, mangrove: 1.4 }, p: 0.4, n: [2, 5], hab: 'shore', time: 'any', flee: 2.5, kind: 'crab', make: crabModel },
  dolphin:  { name: 'Dauphin', biomes: { littoral: 1 }, p: 0.22, n: [2, 5], hab: 'sea', time: 'day', kind: 'dolphin', make: dolphinModel },
  giraffe:  { name: 'Girafe', biomes: { savane: 1.2 }, p: 0.14, n: [1, 3], hab: 'land', time: 'any', flee: 9, walk: 0.9, run: 4,
              make: () => { const m = quadruped({ L: 1.3, R: 0.37, W: 0.27, leg: 1.5, legR: 0.05, neckL: 1.75, nR: 0.1, neckA: -0.32, hW: 0.1, hH: 0.11, hL: 0.34, snout: 0.16, muzzle: 0.7, c: '#ffffff', tex: 'giraffe', cB: '#efdcae', c2: '#e8d6a8', sock: '#efdcae', c3: '#3a2a20', headC: '#d8a050', muzzleC: '#d8a050', noseC: '#3a2a20', ear: [0.035, 0.1], earOut: 1.2, mane: 1, maneC: '#8a5230', tail: [0.65, 0.018], tailC: '#d8a050', tailTuft: '#2a1e18', tailA: 0.2 });
                for (const sx of [-1, 1]) { fm(upc(0.016, 0.014, 0.12, 6), fMat('#8a5a34'), m.head, sx * 0.045, 0.09, 0.02); fm(ell(0.022, 0.022, 0.022, 6), fMat('#2a1e18'), m.head, sx * 0.045, 0.21, 0.02, 0, 0, 0, false); } return m; } },
  zebra:    { name: 'Zèbre', biomes: { savane: 1.2 }, p: 0.18, n: [3, 6], hab: 'land', time: 'any', flee: 9, walk: 1, run: 6,
              make: () => quadruped({ sides: 7, L: 1.12, R: 0.34, W: 0.26, leg: 0.66, legR: 0.045, neckL: 0.46, nR: 0.11, neckA: -0.65, hW: 0.1, hH: 0.12, hL: 0.36, snout: 0.2, muzzle: 0.75, c: '#ffffff', tex: 'zebra', cB: '#f2efe6', c2: '#e8e4da', sock: '#f2efe6', c3: '#1a1816', headC: '#f2efe6', muzzleC: '#2a2622', ear: [0.04, 0.12], earC: '#f2efe6', earIn: '#2a2622', earOut: 0.5, mane: 1, maneC: '#1a1816', tail: [0.42, 0.02], tailC: '#f2efe6', tailTuft: '#1a1816', tailA: 0.2 }) },
  elephant: { name: 'Éléphant', biomes: { savane: 1 }, p: 0.07, n: [2, 4], hab: 'land', time: 'any', flee: 6, walk: 0.7, run: 2, call: 'elephant',
              make: () => { const m = quadruped({ prof: [[-0.5, 0.6, 0.6, 0.1], [-0.34, 0.98, 1, 0.08, 1.05, 1], [-0.05, 1.0, 1.02, 0.08, 1.1, 0.95], [0.25, 0.97, 0.98, 0.05], [0.42, 0.85, 0.85, 0.02], [0.5, 0.5, 0.5, 0.02]], sides: 8, legSides: 7, L: 2.1, R: 0.85, W: 0.72, leg: 1.0, legR: 0.2, neckL: 0.22, nR: 0.42, neckA: -1.3, hW: 0.45, hH: 0.5, hL: 0.8, snout: 0.25, muzzle: 0.6, c: '#8a8680', cB: '#7e7a74', c2: '#7a7670', c3: '#cfc8b8', ear: null, tail: [0.6, 0.03], tailTuft: '#3a3630', tailA: 0.15 });
                const M = fMat('#8a8680'); for (const sx of [-1, 1]) { const e = piv(m.head, sx * 0.42, 0.12, 0.02); e.rotation.y = sx * 0.5; fm(fg('elear4', () => { const f = new THREE.Shape(); f.moveTo(0, 0.25); f.lineTo(0.32, 0.3); f.lineTo(0.55, 0.05); f.lineTo(0.5, -0.4); f.lineTo(0.2, -0.62); f.lineTo(0.02, -0.4); f.closePath(); return new THREE.ExtrudeGeometry(f, { depth: 0.05, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(0.025, -0.05, 0); }), M, e); fm(fg('elear5', () => { const f = new THREE.Shape(); f.moveTo(0.06, 0.15); f.lineTo(0.3, 0.2); f.lineTo(0.45, 0.02); f.lineTo(0.4, -0.3); f.lineTo(0.18, -0.48); f.lineTo(0.06, -0.3); f.closePath(); return new THREE.ExtrudeGeometry(f, { depth: 0.01, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(-0.035, -0.05, 0); }), fMat('#a08e88'), e, 0, 0, 0, 0, sx > 0 ? Math.PI : 0, 0); m.ears = (m.ears || []).concat(e); }
                fm(tubeGeo('eltrunkbase', [V(0, -0.02, -0.38), V(0, -0.1, -0.56), V(0, -0.18, -0.68)], 0.2, 0.115, 7), M, m.head);   // la trompe sort du front, sans jointure
                let p = piv(m.head, 0, -0.18, -0.68); m.trunk = []; for (let i = 0; i < 5; i++) { fm(limb(0.11 - i * 0.017, 0.095 - i * 0.017, 0.26), M, p); m.trunk.push(p); p = piv(p, 0, -0.25, 0); p.rotation.x = -0.12; }
                for (const sx of [-1, 1]) fm(fg('tusk', () => new THREE.ConeGeometry(0.035, 0.55, 6).rotateX(-1.9).translate(0, -0.15, -0.2)), fMat('#f2eadc'), m.head, sx * 0.2, -0.25, -0.5, 0, 0, 0, false); return m; } },
  camel:    { name: 'Dromadaire', biomes: { desert: 1.3, badlands: 0.4 }, p: 0.12, n: [3, 5], hab: 'land', time: 'any', flee: 3, walk: 0.9, run: 2.5, caravan: 1,
              make: () => quadruped({ prof: [[-0.5, 0.45, 0.5, 0.05], [-0.35, 0.9, 0.95, 0.05], [-0.12, 0.85, 0.9, 0.05, 1.75, 0.9], [0.1, 0.85, 0.9, 0.05, 1.9, 0.85], [0.3, 0.9, 0.95, 0.04], [0.5, 0.42, 0.5, 0.1]], sides: 7, L: 1.4, R: 0.38, W: 0.29, leg: 1.12, legR: 0.055, neckL: 0.72, nR: 0.1, neckA: -0.9, hW: 0.11, hH: 0.12, hL: 0.36, snout: 0.2, muzzle: 0.75, c: '#c8a06a', cB: '#d8b884', c2: '#b88e5a', c3: '#6a5a4a', noseC: '#5a4a3a', ear: [0.03, 0.06], earOut: 1.0, hump: 1, tail: [0.38, 0.022], tailTuft: '#6a5038', tailA: 0.2 }) },
  parrot:   { name: 'Perroquets', biomes: { tropic: 1.4, mangrove: 0.5 }, p: 0.35, n: [3, 6], hab: 'air', time: 'day', kind: 'bird', call: 'parrot',
              make: i => { const cs = [['#d8302a', '#2a5ad8', '#e8c23a'], ['#2a9a3a', '#e8c23a', '#2a5ad8'], ['#2a6ad8', '#e8c23a', '#d8302a']][i % 3]; return birdModel({ s: 0.1, c: cs[0], c2: cs[1], tipC: cs[2], tailC: cs[0], beakC: '#e8e0c8', beak: 0.8 }); } },
  butterfly: { name: 'Papillons', biomes: { prairie: 1.2, clairiere: 1.4, alpage: 1, tropic: 0.8, foret: 0.3, maquis: 0.6 }, p: 0.7, n: [2, 5], hab: 'land', time: 'day', kind: 'flutter',
              make: () => butterflyModel(['#f0c84a', '#f4f0e6', '#e8782e', '#5a8ae8', '#c85ad8', '#2a6ad8'][rnd() * 6 | 0]) },
  // ── deuxième vague ──
  moose:    { name: 'Élan', grp: 'Mammifères', biomes: { taiga: 1.3, marais: 0.15 }, p: 0.14, n: [1, 2], hab: 'land', time: 'any', flee: 9, walk: 0.9, run: 4.5, call: 'moose',
              make: i => { const m = quadruped({ prof: [[-0.5, 0.5, 0.6, 0.15], [-0.34, 0.95, 1.05, 0.12, 1.4, 0.95], [-0.1, 0.92, 1.0, 0.06, 1.18, 0.95], [0.15, 0.85, 0.9, 0], [0.36, 0.88, 0.9, 0], [0.5, 0.45, 0.5, 0.08]], sides: 7, L: 1.5, R: 0.42, W: 0.3, leg: 1.0, legR: 0.055, neckL: 0.3, nR: 0.14, neckA: -0.45, hW: 0.12, hH: 0.14, hL: 0.48, snout: 0.3, muzzle: 0.95, c: '#4a3628', cB: '#3a2a20', c2: '#3e2e22', sock: '#b8a88e', c3: '#1e1a16', muzzleC: '#3e2e22', noseC: '#2a221c', ear: [0.06, 0.17], earIn: '#6a5444', earOut: 1.1, tail: [0.08, 0.03] });
                fm(fg('mdewl', () => new THREE.ConeGeometry(0.035, 0.16, 4).scale(0.5, 1, 1).translate(0, -0.08, 0)), fMat('#3a2a20'), m.head, 0, -0.1, 0.06, 0.1, 0, 0);   // fanon
                if (i === 0) for (const sx of [-1, 1]) palmAntler(m.head, sx, 1); return m; } },
  panda:    { name: 'Panda géant', grp: 'Mammifères', biomes: { bambou: 1.4 }, p: 0.28, n: [1, 2], hab: 'land', time: 'day', flee: 3, walk: 0.4, run: 1.3, sitter: 1,
              make: () => { const m = quadruped({ prof: [[-0.5, 0.55, 0.6, 0.12], [-0.34, 0.98, 1.0, 0.08], [-0.08, 1.0, 1.0, 0.04], [0.18, 0.98, 0.96, 0.02], [0.38, 0.88, 0.85, 0.02], [0.5, 0.5, 0.5, 0.06]], sides: 8, legSides: 6, L: 0.95, R: 0.36, W: 0.31, leg: 0.3, legR: 0.07, neckL: 0.08, nR: 0.17, neckA: -1.0, hW: 0.17, hH: 0.16, hL: 0.26, snout: 0.09, muzzle: 0.5, c: '#f2efe6', cB: '#e6e2d8', legC: '#1e1c1c', sock: '#1e1c1c', c3: '#141212', headC: '#f4f2ea', muzzleC: '#f4f2ea', noseC: '#141212', ear: [0.06, 0.08], earC: '#1e1c1c', earIn: '#1e1c1c', earOut: 0.9, tail: [0.07, 0.04], tailC: '#f2efe6' });
                fm(ell(0.31 * 1.16, 0.36 * 1.14, 0.95 * 0.15, 8), fMat('#1e1c1c'), m.body, 0, 0.03, -0.95 * 0.27);   // ceinture noire des épaules
                for (const sx of [-1, 1]) { fm(ell(0.032, 0.045, 0.042, 6), fMat('#1e1c1c'), m.head, sx * 0.14, 0.04, -0.06, 0, 0, sx * 0.5, false); fm(ell(0.012, 0.012, 0.012, 6), fMat('#f4f4f0'), m.head, sx * 0.168, 0.05, -0.07, 0, 0, 0, false); }   // « lunettes » et reflet
                const b = piv(m.head, 0.05, -0.12, -0.16); b.rotation.set(0.25, 0, 0.5); fm(limb(0.012, 0.011, 0.5, 5), fMat('#8ab04a'), b, 0, 0.32, 0); for (let k = 0; k < 3; k++) fm(cone(0.025, 0.12, 3), fMat('#6a9a3a'), b, (k - 1) * 0.02, 0.3 - k * 0.06, 0, 0.3, k, (k - 1) * 0.9, false);
                m.bamboo = b; b.visible = false; return m; } },
  crane:    { name: 'Grues du Japon', grp: 'Oiseaux', biomes: { bambou: 1, marais: 0.4 }, p: 0.26, n: [2, 4], hab: 'land', time: 'day', flee: 7, kind: 'stalk', walk: 0.35, run: 1.6, dance: 1, call: 'crane',
              make: () => waderModel({ s: 1.15, leg: 0.62, c: '#f4f2ec', wingC: '#f4f2ec', second: '#1e1e22', bustle: '#1e1e22', neckC: '#1e1e22', neck2C: '#1e1e22', headC: '#1e1e22', crown: '#d8302a', cheek: '#f4f2ec', beakC: '#c8b88a', beak: 0.13, legC: '#2a2a2e', n1: 0.2, n2: 0.22, neckA: -0.25, neck2A: 0.25 }) },
  monkey:   { name: 'Singes', grp: 'Mammifères', biomes: { tropic: 1.3 }, p: 0.4, n: [2, 5], hab: 'canopy', time: 'day', kind: 'canopy', call: 'monkey',
              make: i => i % 3 === 2 ? monkeyModel('#2a2420', '#e8d8c0') : monkeyModel('#6a4a30', '#d8b89a') },
  morpho:   { name: 'Morphos bleus', grp: 'Petites bêtes', biomes: { tropic: 1.4 }, p: 0.45, n: [2, 4], hab: 'land', time: 'day', kind: 'flutter', hi: 0.6, make: morphoModel },
  eagle:    { name: 'Aigle royal', grp: 'Oiseaux', biomes: { montagne: 1.2, alpage: 0.4 }, p: 0.16, n: [1, 1], hab: 'air', time: 'day', kind: 'soar', alt: [16, 26], rad: [18, 30], speed: 6.5, call: 'eagle',
              make: () => birdModel({ s: 0.3, c: '#5a4030', c2: '#4a3426', tipC: '#1e1814', headC: '#b8884a', tailC: '#3a2c22', beakC: '#3a3430', chestC: '#4a3426' }) },
  reindeer: { name: 'Rennes', grp: 'Mammifères', biomes: { steppe: 1.2, taiga: 0.5 }, p: 0.18, n: [3, 7], hab: 'land', time: 'any', flee: 9, walk: 0.9, run: 6, call: 'deer',
              make: i => { const m = quadruped({ L: 1.0, R: 0.3, W: 0.23, leg: 0.6, legR: 0.045, neckL: 0.38, nR: 0.095, neckA: -0.62, hW: 0.09, hH: 0.1, hL: 0.3, snout: 0.14, muzzle: 0.72, c: '#7a6a5a', cB: '#e6ded0', c2: '#6a5a4a', sock: '#5a4a3a', neckC: '#d8d0c0', c3: '#2a2420', muzzleC: '#8a7a6a', noseC: '#2a2420', mane: 'throat', rump: '#f2ece0', ear: [0.04, 0.09], earIn: '#c8b8a8', earOut: 1.0, tail: [0.08, 0.035], tailC: '#f2ece0', tailA: 0.9 });
                for (const sx of [-1, 1]) antlers(m.head, sx, i === 0 ? 1.25 : 0.9); return m; } },
  horse:    { name: 'Chevaux sauvages', grp: 'Mammifères', biomes: { steppe: 1.2 }, p: 0.16, n: [3, 6], hab: 'land', time: 'any', flee: 12, walk: 1.1, run: 7.5, call: 'horse',
              make: () => quadruped({ L: 1.15, R: 0.33, W: 0.25, leg: 0.68, legR: 0.045, neckL: 0.5, nR: 0.12, neckA: -0.72, hW: 0.1, hH: 0.12, hL: 0.4, snout: 0.22, muzzle: 0.8, c: '#c8a06a', cB: '#e8d4ae', c2: '#b88e5a', sock: '#3a2c22', c3: '#1e1814', muzzleC: '#ece0c8', noseC: '#4a3a30', ear: [0.035, 0.1], earOut: 0.3, mane: 1, maneC: '#2a2018', stripe: '#4a3628', tail: [0.5, 0.05], tailC: '#2a2018', tailA: 0.25 }) },
  kestrel:  { name: 'Crécerelle', grp: 'Oiseaux', biomes: { steppe: 1, prairie: 0.4, lande: 0.4 }, p: 0.25, n: [1, 1], hab: 'air', time: 'day', kind: 'soar', hover: 1, alt: [7, 11], rad: [8, 14], speed: 5, call: 'kestrel',
              make: () => birdModel({ s: 0.1, c: '#b8683a', c2: '#a85a30', tipC: '#2a2018', headC: '#8a8a94', tailC: '#8a8a94', chestC: '#ead2a8', beakC: '#3a3430' }) },
  pony:     { name: 'Poneys sauvages', grp: 'Mammifères', biomes: { lande: 1.2 }, p: 0.18, n: [2, 5], hab: 'land', time: 'any', flee: 8, walk: 0.8, run: 5, call: 'horse',
              make: i => { const [c, cB, mc] = [['#5a3a26', '#7a5a42', '#2a1e16'], ['#2a2420', '#3a322c', '#141210'], ['#8a6a4a', '#a88a6a', '#4a3424'], ['#9a948c', '#b8b2a8', '#3a3632']][i % 4];
                return quadruped({ L: 0.9, R: 0.3, W: 0.24, leg: 0.44, legR: 0.045, neckL: 0.34, nR: 0.12, neckA: -0.78, hW: 0.1, hH: 0.12, hL: 0.34, snout: 0.17, muzzle: 0.8, c, cB, c2: c, sock: mc, c3: '#141210', muzzleC: '#3a302a', noseC: '#1e1a18', ear: [0.035, 0.08], earOut: 0.35, mane: 'long', maneC: mc, forelock: 1, tail: [0.45, 0.065], tailC: mc, tailA: 0.12 }); } },
  crow:     { name: 'Corneilles', grp: 'Oiseaux', biomes: { lande: 1.2, steppe: 0.3, prairie: 0.3 }, p: 0.48, n: [2, 5], hab: 'land', time: 'day', flee: 5, kind: 'bird', perch: 1, call: 'crow',
              make: () => birdModel({ s: 0.12, c: '#1e1e24', c2: '#16161a', tipC: '#101014', tailC: '#16161a', beakC: '#2a2a2e', legs: 0.075, legC: '#1e1e22' }) },
  stork:    { name: 'Cigognes', grp: 'Oiseaux', biomes: { prairie: 1, marais: 0.3, clairiere: 0.3 }, p: 0.22, n: [1, 3], hab: 'land', time: 'day', flee: 8, kind: 'stalk', walk: 0.3, run: 1.4,
              make: () => waderModel({ s: 0.95, leg: 0.6, c: '#f4f2ec', wingC: '#f4f2ec', tipC: '#1e1e22', second: '#1e1e22', beakC: '#d8402a', beak: 0.2, legC: '#d8503a', n1: 0.13, n2: 0.14, neckA: -0.15, neck2A: 0.1, headA: 0.25 }) },
  goat:     { name: 'Chèvres', grp: 'Mammifères', biomes: { maquis: 1.2, montagne: 0.25 }, p: 0.2, n: [2, 5], hab: 'land', steep: 1, time: 'day', flee: 5, walk: 0.6, run: 3.5, call: 'goat',
              make: i => { const [c, cB] = [['#f0ece2', '#f8f4ec'], ['#2a2420', '#3a322c'], ['#8a5a3a', '#c8a07a'], ['#c8a878', '#e8d4b4']][i % 4];
                const m = quadruped({ L: 0.72, R: 0.22, W: 0.17, leg: 0.4, legR: 0.03, neckL: 0.22, nR: 0.08, neckA: -0.8, hW: 0.07, hH: 0.085, hL: 0.22, snout: 0.1, c, cB, c2: c, sock: c, c3: '#2a2420', noseC: '#2a2420', ear: [0.03, 0.1], earOut: 1.6, beard: 1, tail: [0.08, 0.025], tailC: c, tailA: -0.7 });
                addHorns(m, 'goat', '#8a7a68', 0.017, 0.004, [0.03, 0.08, 0.01]); return m; } },
  lizard:   { name: 'Lézards', grp: 'Petites bêtes', biomes: { maquis: 1.2, desert: 1, badlands: 0.6 }, p: 0.62, n: [1, 3], hab: 'land', time: 'day', flee: 3, kind: 'lizard',
              make: i => i % 2 ? lizardModel('#c8a46a', '#ece0c0', '#8a6a3a') : lizardModel('#5a8a3a', '#d8d890', '#3a7ad0') },
  vulture:  { name: 'Vautours', grp: 'Oiseaux', biomes: { savane: 1, badlands: 1 }, p: 0.2, n: [3, 6], hab: 'air', time: 'day', kind: 'soar', alt: [18, 30], rad: [10, 20], speed: 5,
              make: () => birdModel({ s: 0.32, c: '#4a3a30', c2: '#3e3028', tipC: '#1e1814', headC: '#d0aaa0', collar: '#ece4d4', tailC: '#2e241e', beakC: '#d8c8a0' }) },
  gazelle:  { name: 'Gazelles', grp: 'Mammifères', biomes: { savane: 1.3 }, p: 0.2, n: [4, 8], hab: 'land', time: 'any', flee: 12, walk: 0.9, run: 8.5, pronk: 1,
              make: () => { const m = quadruped({ L: 0.8, R: 0.21, W: 0.15, leg: 0.6, legR: 0.026, neckL: 0.36, nR: 0.062, neckA: -0.68, hW: 0.062, hH: 0.075, hL: 0.24, snout: 0.1, muzzle: 0.55, c: '#c8884a', cB: '#f4efe4', c2: '#b87a40', sock: '#d8a870', c3: '#1e1a16', muzzleC: '#c8884a', noseC: '#1e1a16', rump: '#f4efe4', ear: [0.035, 0.11], earIn: '#f0e0d0', earOut: 0.7, tail: [0.12, 0.02], tailC: '#1e1a16', tailA: 0.5 });
                for (const sx of [-1, 1]) fm(fg('gzstripe', () => new THREE.BoxGeometry(0.006, 0.026, 0.8 * 0.5).translate(0, 0, 0)), fMat('#3a2a1e'), m.body, sx * 0.15 * 0.965, -0.21 * 0.28, 0.0, 0, 0, sx * 0.25, false);   // bande noire du flanc
                for (const sx of [-1, 1]) fm(ell(0.008, 0.035, 0.008, 6), fMat('#f4efe4'), m.head, sx * 0.04, -0.005, -0.1, 0.3, 0, 0, false);
                addHorns(m, 'lyre', '#2a2420', 0.015, 0.004, [0.028, 0.075, 0.02]); return m; } },
  fennec:   { name: 'Fennec', grp: 'Mammifères', biomes: { desert: 1.3 }, p: 0.22, n: [1, 2], hab: 'land', time: 'night', flee: 6, walk: 1, run: 5,
              make: () => quadruped({ L: 0.4, R: 0.08, W: 0.07, leg: 0.14, legR: 0.015, neckL: 0.08, nR: 0.04, neckA: -1.0, hW: 0.06, hH: 0.055, hL: 0.11, snout: 0.07, muzzle: 0.5, c: '#e8cc9a', cB: '#f8f2e6', c2: '#e0c090', sock: '#e8cc9a', c3: '#5a4a3a', muzzleC: '#f2e2c4', noseC: '#1e1a18', ear: [0.05, 0.17], earIn: '#f0d2c0', earOut: 0.5, tail: [0.22, 0.035], tailBush: 1, tailC: '#e0c08a', tailTip: '#2a2420', tailA: 1.2 }) },
  mouflon:  { name: 'Mouflons', grp: 'Mammifères', biomes: { badlands: 1.3, montagne: 0.3 }, p: 0.22, n: [2, 5], hab: 'ledge', steep: 1, time: 'day', flee: 9, walk: 0.6, run: 4,
              make: i => { const m = quadruped({ L: 0.85, R: 0.26, W: 0.2, leg: 0.44, legR: 0.035, neckL: 0.22, nR: 0.1, neckA: -0.75, hW: 0.08, hH: 0.1, hL: 0.24, snout: 0.1, c: '#8a5a36', cB: '#ece4d4', c2: '#7a4e30', sock: '#e8e0d0', c3: '#2a2420', muzzleC: '#e8e0d0', noseC: '#2a2420', rump: '#f2ece0', ear: [0.03, 0.07], earOut: 1.0, tail: [0.08, 0.025], tailC: '#3a2a20' });
                for (const sx of [-1, 1]) fm(ell(0.012, 0.07, 0.1, 6), fMat('#efe8da'), m.body, sx * 0.19, 0.06, -0.05, 0, 0, 0, false);   // « selle » claire
                if (i < 2) addHorns(m, 'curl', '#a89878', 0.034, 0.01, [0.05, 0.08, 0.0]); else addHorns(m, 'goat', '#a89878', 0.014, 0.004, [0.03, 0.08, 0.01]); return m; } },
  coyote:   { name: 'Coyote', grp: 'Mammifères', biomes: { badlands: 1.2, desert: 0.3, steppe: 0.3 }, p: 0.14, n: [1, 2], hab: 'land', time: 'dusk', flee: 9, walk: 1.2, run: 6, howl: 1,
              make: () => quadruped({ L: 0.78, R: 0.14, W: 0.11, leg: 0.3, legR: 0.024, neckL: 0.16, nR: 0.065, neckA: -0.9, hW: 0.09, hH: 0.08, hL: 0.2, snout: 0.14, muzzle: 0.5, c: '#9a8a72', cB: '#e2d8c4', c2: '#8a7a62', sock: '#b0986e', c3: '#2a2420', muzzleC: '#c8a070', ear: [0.045, 0.11], earIn: '#e8d8c0', earOut: 0.35, tailLoft: [0.36, 0.055], tailC: '#8a7a66', tailCB: '#cbbb9c', tailTip: '#2a2420', tailDroop: 0.75 }) },
  swan:     { name: 'Cygnes', grp: 'Oiseaux', biomes: {}, water: 'fresh', p: 0.3, n: [2, 3], hab: 'water', time: 'day', flee: 4, kind: 'duck', make: swanModel },
  fish:     { name: 'Poissons sauteurs', grp: 'Animaux aquatiques', biomes: {}, water: 'fresh', p: 0.55, n: [2, 4], hab: 'water', time: 'any', kind: 'leap', make: troutModel },
  dragonfly: { name: 'Libellules', grp: 'Petites bêtes', biomes: { marais: 1.3 }, water: 'fresh', p: 0.5, n: [2, 4], hab: 'shore', time: 'day', kind: 'dart',
              make: i => dragonflyModel(['#2a8ad8', '#d8402a', '#3aa85a'][i % 3]) },
  egret:    { name: 'Aigrettes', grp: 'Oiseaux', biomes: { mangrove: 1.4, marais: 0.3 }, water: 'shallow', p: 0.35, n: [1, 3], hab: 'shallow', time: 'day', flee: 5, kind: 'stalk', walk: 0.3, run: 0.9,
              make: () => waderModel({ s: 0.62, leg: 0.62, c: '#f8f8f4', beakC: '#1e1e22', beak: 0.16, legC: '#1e1e22', footC: '#e8c83a', plume: '#f8f8f4', n1: 0.2, n2: 0.2, neckA: -0.1, neck2A: 0.5, headA: 0.1 }) },
  kingfisher: { name: 'Martin-pêcheur', grp: 'Oiseaux', biomes: { mangrove: 1.2, marais: 0.4 }, water: 'shallow', p: 0.3, n: [1, 1], hab: 'shallow', time: 'day', kind: 'kingfisher',
              make: () => birdModel({ s: 0.055, c: '#1e7ab8', c2: '#2a9ad8', tipC: '#1a5a8a', headC: '#2a8ac8', chestC: '#e07a2e', tailC: '#1a6aa8', beakC: '#1e1e20', beak: 1.6, legs: 0.03, legC: '#e06a3a' }),
              onSpawn: (a, g) => { const y0 = height(a.x, a.z) - 0.1, py = a.py ?? (a.py = WL + 0.92), st = new THREE.Group(), M = fMat('#5a4632'); st.position.set(a.x, 0, a.z); g.add(st);
                st.add(Object.assign(new THREE.Mesh(cylBetween(V(0, y0, 0), V(0.03, py, 0.02), 0.03, 0.017, col('#ffffff'), 5), M), { castShadow: true }));
                st.add(Object.assign(new THREE.Mesh(cylBetween(V(0.02, py - 0.12, 0.01), V(0.22, py + 0.06, -0.06), 0.012, 0.005, col('#ffffff'), 4), M), { castShadow: true })); a.stick = st; } },
  seal:     { name: 'Phoques', grp: 'Animaux aquatiques', biomes: { littoral: 1.2 }, p: 0.25, n: [2, 4], hab: 'rockshore', time: 'any', flee: 6, kind: 'seal',
              make: i => sealModel(['#8e8c86', '#6e6a64', '#a8a49a'][i % 3]) },
  turtle:   { name: 'Tortues marines', grp: 'Animaux aquatiques', biomes: { littoral: 1.2 }, p: 0.35, n: [1, 2], hab: 'reef', time: 'any', kind: 'swim', speed: 0.45, depth: 0.75, breathe: 1, make: turtleModel },
  ray:      { name: 'Raies léopards', grp: 'Animaux aquatiques', biomes: { littoral: 1.2 }, p: 0.3, n: [1, 2], hab: 'reef', time: 'any', kind: 'swim', speed: 0.7, bottom: 1, make: rayModel },
  bat:      { name: 'Chauves-souris', grp: 'Petites bêtes', biomes: { foret: 1, clairiere: 1, automne: 1, prairie: 0.6, marais: 0.8, maquis: 0.6, pinede: 0.6 }, p: 0.35, n: [3, 6], hab: 'air', time: 'dusk', kind: 'bat', make: batModel },
};
const animals = [];
// ── Habitat : position valide pour l'espèce
function habitatOk(sp, x, z) {
  const h = height(x, z), d = WL - h;
  if (sp.hab === 'land' || sp.hab === 'tree') return h > WL + 0.3 && pathDist(x, z) > 2 && !blocked(x, z) && h < SNOWLINE + 2;
  if (sp.hab === 'rock') return h > TREELINE - 1 && h < SNOWLINE + 3 && !blocked(x, z);
  if (sp.hab === 'shallow') return d > 0.05 && d < 0.45;
  if (sp.hab === 'water') return d > 0.4 && (sp.water !== 'fresh' || seaDist(x, z) < 0);   // espèces d'eau douce : pas en mer
  if (sp.hab === 'ledge') return h > WL + 0.6 && !blocked(x, z) && Math.max(Math.abs(height(x + 1.2, z) - height(x - 1.2, z)), Math.abs(height(x, z + 1.2) - height(x, z - 1.2))) > 0.7;   // corniches, pentes raides
  if (sp.hab === 'rockshore') return h > WL - 0.05 && h < WL + 0.9 && !blocked(x, z) && beachiness(x, z) < 0.12 && biomeW(x, z)[BI.littoral] > 0.3;   // pointes rocheuses
  if (sp.hab === 'reef') return d > 0.9 && reefK(x, z) > 0.2;
  if (sp.hab === 'canopy') return h > WL + 0.3;
  if (sp.hab === 'shore') return h > WL - 0.05 && h < WL + 0.9 && !blocked(x, z);
  if (sp.hab === 'sea') return d > 1.6 && biomeW(x, z)[BI.littoral] > 0.5;
  if (sp.hab === 'air') return h > WL + 0.2;
  return true;
}
function spawnAnimal(id, x, z, g, i = 0, extra = {}) {
  const sp = FAUNA[id], m = sp.make(i), a = { id, sp, m, x, z, y: height(x, z), dir: R(0, 6.28), st: 'idle', t: R(0.5, 3), ph: R(0, 6.28), walkT: 0, spd: 0, hx: x, hz: z, ...extra };
  m.g.position.set(x, a.y, z); m.g.rotation.y = a.dir; g.add(m.g); animals.push(a); if (sp.onSpawn) sp.onSpawn(a, g); return a;
}
// population d'un tronçon (appelée avec la petite végétation : seulement autour du joueur)
function spawnFauna(ch, g) {
  const { cx, cz } = ch, x0 = cx * CHK, z0 = cz * CHK, r = crng(cx, cz, 31), save = rnd; rnd = r;
  const wc = biomeW(x0 + CHK / 2, z0 + CHK / 2), wid = Object.fromEntries(BIOMES.map((b, k) => [b.id, wc[k]]));
  for (const id in FAUNA) {
    const sp = FAUNA[id]; if (sp.near) continue;
    let w = 0; for (const b in sp.biomes) w += (wid[b] || 0) * sp.biomes[b];
    if (sp.water === 'fresh' || sp.water === 'shallow') w = Math.max(w, sp.hab === 'shore' || sp.hab === 'shallow' ? 0.6 : 0.5) * (w > 0 || chunkHasFreshWater(x0, z0) ? 1 : 0);
    if (w < 0.25 || r() > sp.p * Math.min(1.2, w)) continue;
    for (let t = 0; t < 25; t++) {
      const x = x0 + 4 + r() * (CHK - 8), z = z0 + 4 + r() * (CHK - 8);
      if (!habitatOk(sp, x, z)) continue;
      if (sp.hab === 'canopy') {   // singes : un groupe se partage les houppiers voisins, et saute de l'un à l'autre
        const tr = (ch.trees || []).filter(q => CANOPY_H[q.kind]); if (tr.length < 2) break;
        const T0 = tr[r() * tr.length | 0], near = tr.filter(q => Math.hypot(q.x - T0.x, q.z - T0.z) < 16).slice(0, 8); if (near.length < 2) break;
        const perches = near.map(q => { const a0 = r() * 6.28, rr = (1.6 + r() * 0.8) * q.s; return { x: q.x + Math.cos(a0) * rr, z: q.z + Math.sin(a0) * rr, y: q.y + CANOPY_H[q.kind] * q.s * 0.86 + 0.8 * q.s, tx: q.x, tz: q.z }; });
        const n = sp.n[0] + (r() * (sp.n[1] - sp.n[0] + 1) | 0);
        for (let i = 0; i < n; i++) { const P0 = perches[i % perches.length]; spawnAnimal(id, P0.x, P0.z, g, i, { perches, cur: P0, slot: i }); }
        break;
      }
      if (sp.hab === 'tree') { const tr = (ch.trees || []).filter(q => !SOFT.has(q.kind) && q.kind !== 'bamboo' && Math.hypot(q.x - x, q.z - z) < 15); if (!tr.length) break; const T = tr[r() * tr.length | 0]; spawnAnimal(id, T.x, T.z, g, 0, { tree: T, climbY: 0 }); break; }
      const n = sp.n[0] + (r() * (sp.n[1] - sp.n[0] + 1) | 0); let lead = null;
      for (let i = 0; i < n; i++) {
        let ax = x, az = z;
        for (let k = 0; k < 8 && i; k++) { const bx = x + R(-3, 3) * (1 + n * 0.2), bz = z + R(-3, 3) * (1 + n * 0.2); if (habitatOk(sp, bx, bz)) { ax = bx; az = bz; break; } }
        const a = spawnAnimal(id, ax, az, g, i, { lead, slot: i }); if (!lead) lead = a;
      }
      break;
    }
  }
  // vaches à cloche autour des chalets (prés)
  for (const c of chaletSites(cx, cz)) {
    const w = biomeW(c.x, c.z); if (w[BI.prairie] + w[BI.alpage] + w[BI.foret] + w[BI.clairiere] + w[BI.lande] < 0.4 || r() > FAUNA.cow.p) continue;
    const n = 2 + (r() * 3 | 0);
    for (let i = 0; i < n; i++) for (let t = 0; t < 10; t++) { const a0 = r() * 6.28, d = R(7, 15), x = c.x + Math.cos(a0) * d, z = c.z + Math.sin(a0) * d; if (habitatOk(FAUNA.cow, x, z)) { spawnAnimal('cow', x, z, g, i, { hx: c.x, hz: c.z, leash: 17 }); break; } }
  }
  rnd = save;
}
const CANOPY_H = { jungle: 9.5, palm: 6.5, baobab: 5.5, acacia: 4.2, mangrove: 3.2 };   // hauteur approximative des branches porteuses
const chunkHasFreshWater = (x0, z0) => { for (let i = 0; i < 9; i++) { const x = x0 + 6 + (i % 3) * 18, z = z0 + 6 + ((i / 3) | 0) * 18; if (height(x, z) < WL - 0.2 && biomeW(x, z)[BI.littoral] < 0.3) return true; } return false; };
// ── Vols d'oiseaux en V qui traversent le ciel de temps en temps
const flock = { t: 25, g: null, birds: [], dir: new THREE.Vector3(), life: 0 };
function updateFlock(dt, t, day) {
  if (!flock.g) {
    if ((flock.t -= dt) > 0 || day < 0.6) return;
    flock.t = R(70, 150); flock.g = new THREE.Group(); scene.add(flock.g); flock.birds = []; flock.life = 0;
    const a = R(0, 6.28); flock.dir.set(Math.cos(a), 0, Math.sin(a));
    const p = player.position; flock.g.position.set(p.x - flock.dir.x * 90, p.y + R(18, 26), p.z - flock.dir.z * 90); flock.g.rotation.y = Math.atan2(-flock.dir.x, -flock.dir.z);
    const n = 7 + (rnd() * 6 | 0);
    for (let i = 0; i < n; i++) { const b = birdModel({ s: 0.16, c: '#3a3a40', c2: '#2a2a30', beakC: '#c89a3a' }); const k = Math.ceil(i / 2), sd = i % 2 ? 1 : -1; b.g.position.set(sd * k * 0.9, R(-0.15, 0.15), k * 1.1); b.ph = R(0, 6); flock.g.add(b.g); flock.birds.push(b); }
  }
  flock.life += dt; flock.g.position.addScaledVector(flock.dir, dt * 7);
  for (const b of flock.birds) { const f = Math.sin(t * 6 + b.ph); b.wings[0].rotation.z = f * 0.6; b.wings[1].rotation.z = -f * 0.6; }
  if (flock.life > 30) { scene.remove(flock.g); flock.g = null; }
}
// ── Comportements
const _v = new THREE.Vector3();
function landOk(a, x, z) {
  const sp = a.sp, h = height(x, z);
  if (sp.hab === 'water') return WL - h > 0.35;
  if (sp.hab === 'shallow') return WL - h > 0.03 && WL - h < 0.5;
  if (sp.hab === 'shore' || sp.hab === 'rockshore') return h > WL - 0.08 && h < WL + 1.2 && !blocked(x, z);
  if (h < WL + 0.15 || blocked(x, z)) return false;
  if (sp.hab !== 'rock' && !sp.steep && Math.abs(h - height(a.x, a.z)) > 0.5) return false;   // trop raide (sauf bouquetins, chèvres, mouflons)
  if (Math.hypot(x - a.hx, z - a.hz) > (a.leash || 26)) return false;            // reste dans son coin
  return true;
}
function stepTo(a, dt, speed) {   // avance selon a.dir en contournant l'eau et les obstacles
  for (const da of [0, 0.5, -0.5, 1.1, -1.1, 2.2, -2.2, Math.PI]) {
    const d = a.dir + da, nx = a.x - Math.sin(d) * speed * dt, nz = a.z - Math.cos(d) * speed * dt;
    if (landOk(a, nx, nz)) { a.dir = d; a.x = nx; a.z = nz; return true; }
  }
  return false;
}
// ronds dans l'eau (saut de poisson, plongeon du martin-pêcheur)
const RING_GEO = new THREE.RingGeometry(0.9, 1, 28).rotateX(-Math.PI / 2);
function waterRing(a, x, z, big = 1) {
  const par = a.m.g.parent; if (!par) return;
  const r = new THREE.Mesh(RING_GEO, new THREE.MeshBasicMaterial({ color: '#f4fbff', transparent: true, opacity: 0.7, depthWrite: false }));
  r.position.set(x, WL + 0.025, z); r.scale.setScalar(0.06 * big); r.material.opacity = 0.5; r.renderOrder = 6;   // taille de départ : sinon une image à pleine taille (éclair blanc) r.userData.shared = true; par.add(r); (a.rings ||= []).push({ o: r, u: 0, big });
}
function updRipples(a, dt) {
  if (!a.rings) return;
  for (let i = a.rings.length - 1; i >= 0; i--) { const q = a.rings[i]; q.u += dt / 1.6; q.o.scale.setScalar((0.06 + q.u * 0.6) * q.big); q.o.material.opacity = 0.5 * (1 - q.u) ** 1.5; if (q.u >= 1) { q.o.parent?.remove(q.o); q.o.material.dispose(); a.rings.splice(i, 1); } }
}
function updateAnimal(a, dt, t, night, dusk, P) {
  const sp = a.sp, m = a.m, kind = sp.kind || 'quad';
  updRipples(a, dt);
  const active = ASSETS ? true : sp.time === 'day' ? night < 0.6 : sp.time === 'night' ? night > 0.4 : sp.time === 'dusk' ? (night > 0.25 || dusk > 0.3) : true;
  m.g.visible = sp.time === 'dusk' || sp.time === 'night' ? active : true;
  if (!m.g.visible) return;
  const dx = a.x - P.x, dz = a.z - P.z, dP = Math.hypot(dx, dz);
  a.t -= dt;
  const fleeing = sp.flee && dP < sp.flee && active;
  if (kind === 'quad') {
    if (!active) { a.st = 'sleep'; }
    else if (fleeing) { a.st = 'run'; a.dir = Math.atan2(-dx, -dz) + Math.sin(t + a.ph) * 0.3; a.t = 1.5; }
    else if (a.t <= 0) {
      const lead = a.lead && animals.includes(a.lead) ? a.lead : null;
      if (lead && Math.hypot(lead.x - a.x, lead.z - a.z) > 4 + a.slot * 0.4) { a.st = 'walk'; a.dir = Math.atan2(a.x - lead.x, a.z - lead.z); a.t = R(1, 2.5); }
      else { const q = rnd(); a.st = q < 0.45 ? 'graze' : q < 0.75 ? 'walk' : q < 0.92 ? 'idle' : 'look'; a.t = a.st === 'walk' ? R(2, 6) : R(3, 9); if (a.st === 'walk') a.dir += R(-1.2, 1.2); }
      if (sp.sitter && a.st === 'graze') { a.st = 'sit'; a.t = R(8, 16); }   // panda : s'assoit pour mâchonner une tige de bambou
      if (sp.howl && (a.st === 'look' || a.st === 'idle') && rnd() < 0.5) { a.st = 'howl'; a.t = 3.2; sndAnimal('howl', a, dP); }   // coyote : hurle, museau au ciel
      if (sp.caravan && a.lead) { a.st = a.lead.st === 'walk' ? 'walk' : a.lead.st; }
    }
    if (sp.caravan && a.lead && a.st === 'walk') { const L = a.lead; const tx = L.x + Math.sin(L.dir) * 2.4 * a.slot, tz = L.z + Math.cos(L.dir) * 2.4 * a.slot; a.dir = Math.atan2(a.x - tx, a.z - tz); }   // en file indienne
    const target = a.st === 'run' ? sp.run : a.st === 'walk' ? sp.walk : 0;
    a.spd += (target - a.spd) * Math.min(1, dt * 3);
    if (a.spd > 0.05 && !stepTo(a, dt, a.spd)) { a.st = 'idle'; a.spd = 0; }
    a.walkT += dt * a.spd * (3.2 / (m.o.leg + 0.2));
    // animation : pattes en diagonale, cou qui broute, queue qui fouette, sommeil couché
    const sw = Math.min(1, a.spd / Math.max(0.5, sp.walk)) * (a.st === 'run' ? 1.25 : 0.7);
    m.legs.forEach((l, i) => { const ph = a.walkT + (i === 0 || i === 3 ? 0 : Math.PI); l.rotation.x = Math.sin(ph) * 0.5 * sw; if (m.knees) m.knees[i].rotation.x = -Math.max(0, Math.cos(ph)) * 0.9 * sw; });   // le genou plie quand la patte revient vers l'avant
    const gz = a.st === 'graze' ? 1 : 0, sl = a.st === 'sleep' ? 1 : 0, lk = a.st === 'look' ? 1 : 0;
    a.gz = (a.gz || 0) + (gz - (a.gz || 0)) * Math.min(1, dt * 2); a.sl = (a.sl || 0) + (sl - (a.sl || 0)) * Math.min(1, dt * 1.5);
    const reach = (m.o.leg + m.o.R * 0.55) / (m.o.neckL + 0.2);
    m.neck.rotation.x = m.o.neckA - a.gz * Math.min(1.9, 0.9 + reach * 0.5) + Math.sin(t * 1.3 + a.ph) * 0.03 + a.sl * 0.6;
    m.head.rotation.x = -m.neck.rotation.x * 0.75 + a.gz * 0.3; m.head.rotation.y = lk * Math.sin(t * 0.8 + a.ph) * 0.8;
    m.tail.rotation.z = Math.sin(t * (a.st === 'run' ? 9 : 2.5) + a.ph) * 0.35;
    m.body.position.y = m.o.leg + m.o.R * 0.55 + Math.abs(Math.sin(a.walkT)) * 0.03 * sw - a.sl * m.o.leg * 0.85;
    m.legs.forEach(l => { l.position.y = m.o.leg - a.sl * m.o.leg * 0.85; l.rotation.z = a.sl * (l.position.x > 0 ? 1.3 : -1.3); });
    if (m.trunk) m.trunk.forEach((s, i) => { s.rotation.x = Math.sin(t * 0.9 + a.ph + i * 0.6) * 0.18 + (a.gz ? 0.15 : 0); });
    if (sp.sitter || sp.howl) {   // assis : le panda se redresse sur son séant et porte une tige à la bouche ; le coyote s'assoit pour hurler
      const goal = a.st === 'sit' || a.st === 'howl' ? 1 : 0; a.si = (a.si || 0) + (goal - (a.si || 0)) * Math.min(1, dt * 2.2); const k = a.si, o = m.o;
      m.legs.forEach(l => { l.userData.p0 ||= l.position.clone(); });
      if (k > 0.01) {
        const th = (sp.sitter ? 1.2 : 0.55) * k, c = Math.cos(th), s2 = Math.sin(th), by = o.leg + o.R * 0.55;
        const toW = (y, z) => [by + y * c - z * s2, y * s2 + z * c];   // point du corps → monde (pivot du corps)
        m.body.rotation.x = th; m.body.position.y = by - (sp.sitter ? 0.03 : o.leg * 0.15) * k;
        m.legs.forEach((l, i) => {
          const sx = l.userData.p0.x > 0 ? 1 : -1, hind = i >= 2, [wy, wz] = toW(hind ? -o.R * 0.15 : 0, (hind ? 1 : -1) * o.L * 0.31);
          l.position.set(lerp(l.userData.p0.x, sx * o.W * (hind ? 0.62 : 0.6), k), lerp(l.userData.p0.y, hind ? Math.max(o.legR, wy) : wy - 0.02, k), lerp(l.userData.p0.z, wz, k));
          if (hind) { l.rotation.set(-1.5 * k, 0, sx * 0.3 * k); m.knees[i].rotation.x = 0; }   // pattes arrière allongées devant, plantes de pied visibles
          else if (sp.sitter) { const chew = Math.sin(t * 6 + a.ph + i) * 0.06; l.rotation.set((2.35 + chew) * k, 0, -sx * 0.55 * k); m.knees[i].rotation.x = -1.0 * k; }   // les pattes avant portent le bambou à la bouche
          else { l.rotation.set(-th * 0.95, 0, 0); m.knees[i].rotation.x = 0; }   // coyote : pattes avant droites
        });
        if (sp.howl) { const hw = a.st === 'howl' ? Math.min(1, (3.2 - a.t) * 2) * Math.min(1, a.t * 2) : 0; m.neck.rotation.x = o.neckA - th * 0.3 + hw * 0.5; m.head.rotation.x = -(m.neck.rotation.x + th) * 0.8 + hw * 1.0; }
        else { m.neck.rotation.x = o.neckA - th * 0.55; m.head.rotation.x = -(m.neck.rotation.x + th) * 0.9 + 0.15 + Math.sin(t * 7 + a.ph) * 0.05 * k; }   // tête droite, mâchoire qui bouge
        m.tail.rotation.x = (m.tail.userData.base ?? m.tail.rotation.x) - th * 0.8;
      } else m.legs.forEach(l => { l.position.x = l.userData.p0.x; l.position.z = l.userData.p0.z; });
      if (m.bamboo) m.bamboo.visible = k > 0.6;
    }
    a.yOff = sp.pronk && a.st === 'run' ? Math.abs(Math.sin(a.walkT * 0.5)) * 0.4 : 0;   // gazelle : bonds raides (« stotting »)
    if (m.bell) m.bell.rotation.x = Math.sin(a.walkT * 0.5 + t * 2) * 0.3 * (0.2 + sw);
  } else if (kind === 'hop') {   // lapin, grenouille : petits bonds
    if (fleeing) { a.dir = Math.atan2(-dx, -dz); if (a.hop === undefined || a.hop <= 0) a.hop = 1; a.boost = 2.2; }
    else if (a.t <= 0) { a.t = R(1.5, 6); if (rnd() < 0.55) { a.hop = 1; a.dir += R(-1.5, 1.5); } a.boost = 1; }
    if (a.hop > 0) { a.hop -= dt * 2.6 * (a.boost || 1); stepTo(a, dt, (sp.run || 1.5) * 0.5 * (a.boost || 1)); if (a.hop <= 0 && fleeing) a.hop = 1; }
    const air = a.hop > 0 ? Math.sin(Math.PI * (1 - a.hop)) : 0;
    m.body.position.y = (sp === FAUNA.rabbit ? 0.12 : 0.03) + air * (sp === FAUNA.rabbit ? 0.22 : 0.12);
    m.body.rotation.x = a.hop > 0 ? -Math.cos(Math.PI * (1 - a.hop)) * 0.35 : 0;
    if (m.head) m.head.rotation.y = a.hop > 0 ? 0 : Math.sin(t * 0.7 + a.ph) * 0.4;
    if (m.legs) m.legs.forEach(l => { l.rotation.x = air * 0.9; });
  } else if (kind === 'climb') {   // écureuil : monte et descend un tronc, fait un tour, redescend chercher des graines
    const T = a.tree; a.climbY = a.climbY || 0;
    const top = a.maxClimb ?? 3.5;
    if (fleeing) a.goal = Math.min(top, 2 + T.s * 2);
    else if (a.t <= 0) { a.t = R(2, 6); a.goal = rnd() < 0.5 ? 0 : R(Math.min(0.8, top * 0.6), top); a.ang = (a.ang || 0) + R(-2, 2); }
    a.climbY += clamp((a.goal || 0) - a.climbY, -dt * 2.2, dt * 2.2);
    // rayon du tronc à cette hauteur (il s'affine en montant) ; au sol, l'écureuil se tient un peu à l'écart
    const ang = (a.ang || 0) + t * 0.15, up = a.climbY > 0.12, bark = (T.r || 0.3) * (0.85 - 0.2 * Math.min(1, a.climbY / 4)), rr = up ? bark : bark + 0.12;
    const cx = Math.cos(ang), cz = Math.sin(ang);
    a.x = T.x + cx * rr; a.z = T.z + cz * rr; a.y = height(T.x, T.z) + a.climbY;
    if (up) {   // le dos (+y local) vers l'extérieur, la tête (-z local) vers le haut ou le bas : le ventre plaqué contre l'écorce
      const Y = _v.set(cx, 0, cz), Z = new THREE.Vector3(0, (a.goal ?? 0) >= a.climbY ? -1 : 1, 0), X = new THREE.Vector3().crossVectors(Y, Z);
      m.g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
    } else m.g.rotation.set(0, Math.atan2(cz, -cx), 0);   // au sol : de profil, le long du tronc
    m.tail.rotation.x = -0.2 + Math.sin(t * 5 + a.ph) * 0.2;
    m.g.position.set(a.x, a.y + (up ? 0 : 0.02), a.z); return;
  } else if (kind === 'marmot') {   // marmotte : assise en sentinelle, se met à quatre pattes, siffle et plonge au terrier si l'on approche
    a.hide = (a.hide || 0) + ((fleeing ? 1 : 0) - (a.hide || 0)) * Math.min(1, dt * (fleeing ? 4 : 0.4));
    if (fleeing && !a.whistled) { a.whistled = true; sndAnimal('marmot', a, dP); }
    if (!fleeing && dP > 14) a.whistled = false;
    if (a.t <= 0) { a.t = R(3, 8); a.up = rnd() < 0.6; }
    a.upK = (a.upK || 0) + ((a.up ? 1 : 0) - (a.upK || 0)) * Math.min(1, dt * 3);
    m.body.rotation.x = -(1 - a.upK) * 1.1; m.head.rotation.x = (1 - a.upK) * 0.9; m.head.rotation.y = a.upK * Math.sin(t * 0.9 + a.ph) * 0.7;
    m.body.position.y = -a.hide * 0.4; m.g.position.set(a.x, a.y, a.z); return;
  } else if (kind === 'wader') {   // héron : immobile, avance au ralenti dans l'eau, coup de bec soudain
    if (fleeing) { a.dir = Math.atan2(-dx, -dz); stepTo(a, dt, 0.6); a.walkT += dt * 4; }
    else if (a.t <= 0) { const q = rnd(); a.t = R(3, 9); a.st = q < 0.4 ? 'still' : q < 0.75 ? 'walk' : 'strike'; a.strike = a.st === 'strike' ? 1 : 0; if (a.st === 'walk') a.dir += R(-1, 1); }
    if (a.st === 'walk' && !fleeing) { stepTo(a, dt, 0.25); a.walkT += dt * 2.5; }
    if (a.strike > 0) a.strike = Math.max(0, a.strike - dt * 1.5);
    const s = a.strike > 0 ? Math.sin(Math.PI * Math.min(1, (1 - a.strike) * 2)) : 0;
    m.neck.rotation.x = -0.25 - s * 1.6; m.head.rotation.x = s * 0.9;
    m.legs.forEach((l, i) => { l.rotation.x = Math.sin(a.walkT + i * Math.PI) * 0.25; });
    a.y = height(a.x, a.z);
  } else if (kind === 'duck') {   // canard : flotte, pagaie lentement, plonge la tête
    if (fleeing) { a.dir = Math.atan2(-dx, -dz); stepTo(a, dt, 0.9); }
    else { if (a.t <= 0) { a.t = R(2, 7); a.dir += R(-1.5, 1.5); a.dip = rnd() < 0.3 ? 1 : 0; } stepTo(a, dt, 0.25); }
    if (a.dip > 0) a.dip = Math.max(0, a.dip - dt * 0.7);
    m.body.rotation.x = Math.sin(Math.PI * (a.dip || 0)) * 1.2; m.head.rotation.y = Math.sin(t * 0.7 + a.ph) * 0.4;
    a.y = WL - 0.03 + Math.sin(t * 1.4 + a.ph) * 0.012;
  } else if (kind === 'crab') {   // crabe : de côté, par à-coups
    if (fleeing) { a.dir = Math.atan2(-dx, -dz) - Math.PI / 2; a.t = 0.6; a.go = 1; }
    else if (a.t <= 0) { a.t = R(0.6, 3); a.go = rnd() < 0.5 ? (rnd() < 0.5 ? 1 : -1) : 0; }
    if (a.go) { const d0 = a.dir; a.dir = d0 + Math.PI / 2 * a.go; stepTo(a, dt, fleeing ? 1.6 : 0.5); a.dir = d0; a.walkT += dt * 18; }   // marche latérale, le corps reste orienté
    m.legs.forEach((l, i) => { l.rotation.y = Math.sin(a.walkT + i) * 0.4 * (a.go ? 1 : 0); });
  } else if (kind === 'bird') {   // mouette, perroquet : vols en boucles autour du nid, se pose (mouettes) sur la grève
    const perch = sp.perch || sp === FAUNA.gull;
    if (a.fly === undefined) { a.fly = perch ? (rnd() < 0.5 ? 1 : 0) : 1; a.alt = R(5, 10); a.rad = R(6, 14); }
    if (perch && fleeing && !a.fly) { a.fly = 1; a.t = R(8, 15); }
    if (a.t <= 0) { a.t = R(6, 18); if (perch) a.fly = a.fly ? (dP > 8 && rnd() < 0.5 ? 0 : 1) : (rnd() < 0.35 ? 1 : 0); a.alt = R(4, 11); a.rad = R(6, 16); if (rnd() < 0.3) sndAnimal(sp.call, a, dP); }
    a.lift = (a.lift || 0) + ((a.fly ? 1 : 0) - (a.lift || 0)) * Math.min(1, dt * 0.8);
    if (a.lift > 0.02) {
      a.ang = (a.ang || R(0, 6)) + dt * (7 / a.rad) * (a.slot % 2 ? -1 : 1);
      const tx = a.hx + Math.cos(a.ang) * a.rad, tz = a.hz + Math.sin(a.ang) * a.rad;
      const vx = tx - a.x, vz = tz - a.z; a.x += vx * Math.min(1, dt * 1.2 * a.lift); a.z += vz * Math.min(1, dt * 1.2 * a.lift);
      if (Math.hypot(vx, vz) > 0.05) a.dir = Math.atan2(-vx, -vz);
      a.y = Math.max(height(a.x, a.z), WL) + 0.05 + a.lift * (a.alt + Math.sin(t * 0.4 + a.ph) * 1.2);
      const flap = Math.sin(t * (perch ? 7 : 11) + a.ph) * (Math.sin(t * 0.7 + a.ph) > 0.2 ? 0.7 : 0.12);   // battements puis planés
      m.wings[0].rotation.z = flap; m.wings[1].rotation.z = -flap; m.body.rotation.z = Math.sin(t * 0.5 + a.ph) * 0.25 * a.lift; m.body.rotation.x = 0;
      if (m.legs) m.legs.forEach(l => { l.visible = a.lift < 0.5; });
    } else {
      a.y = height(a.x, a.z); m.wings[0].rotation.z = m.wings[1].rotation.z = 0; m.body.rotation.z = 0;
      if (a.t > 0 && rnd() < dt * 0.3) a.dir += R(-1, 1);
      if (m.legs) m.legs.forEach(l => { l.visible = true; });
      // au sol : petits sauts et coups de bec
      if ((a.hp || 0) <= 0 && rnd() < dt * 0.5) { a.hp = 1; if (rnd() < 0.5) a.dir += R(-0.8, 0.8); }
      if (a.hp > 0) { a.hp -= dt * 3.5; const nx = a.x - Math.sin(a.dir) * dt * 0.6, nz = a.z - Math.cos(a.dir) * dt * 0.6; if (ASSETS || habitatOk(sp, nx, nz)) { a.x = nx; a.z = nz; } a.y += Math.sin(Math.PI * Math.max(0, a.hp)) * 0.05; }
      if ((a.pk || 0) <= 0 && rnd() < dt * 0.4) a.pk = 1; a.pk = Math.max(0, (a.pk || 0) - dt * 2.5);
      m.body.rotation.x = -Math.sin(Math.PI * a.pk) * 0.55;
    }
    foldWings(m, clamp(1 - a.lift * 2));
  } else if (kind === 'flutter') {   // papillon : vol erratique au-dessus des fleurs
    a.ang = (a.ang || 0) + dt * (0.6 + Math.sin(t * 0.7 + a.ph) * 0.8);
    a.x += Math.cos(a.ang) * dt * 0.7 + Math.sin(t * 2.3 + a.ph) * dt * 0.3; a.z += Math.sin(a.ang) * dt * 0.7;
    if (Math.hypot(a.x - a.hx, a.z - a.hz) > 5) a.ang = Math.atan2(a.hz - a.z, a.hx - a.x);
    a.y = height(a.x, a.z) + 0.45 + (sp.hi || 0) + Math.sin(t * 1.7 + a.ph) * 0.3 + Math.abs(Math.sin(t * 9 + a.ph)) * 0.06;
    a.dir = Math.atan2(-Math.cos(a.ang), -Math.sin(a.ang));
    const f = Math.sin(t * 22 + a.ph); m.wings[0].rotation.z = 0.2 + f * 1.1; m.wings[1].rotation.z = -0.2 - f * 1.1;
  } else if (kind === 'dolphin') {   // dauphin : nage sous la surface, saute en arc de temps en temps
    a.ang = (a.ang || 0) + dt * 0.12;
    const rad = (a.drad ?? 14) + a.slot * 1.5, tx = a.hx + Math.cos(a.ang) * rad, tz = a.hz + Math.sin(a.ang) * rad;
    const vx = tx - a.x, vz = tz - a.z, nx = a.x + vx * Math.min(1, dt * 0.8), nz = a.z + vz * Math.min(1, dt * 0.8);
    if (ASSETS || height(nx, nz) < WL - 1.2) { a.x = nx; a.z = nz; } else a.ang += dt * 0.6;   // reste en eau profonde
    if (Math.hypot(vx, vz) > 0.02) a.dir = Math.atan2(-vx, -vz);
    if (a.t <= 0) { a.t = R(2.5, 6); a.leap = 1; }
    if (a.leap > 0) a.leap = Math.max(0, a.leap - dt * 0.8);
    const L = a.leap > 0 ? Math.sin(Math.PI * (1 - a.leap)) : 0;
    a.y = (a.surf ? WL - 0.1 : WL - 0.22) + L * 1.6 + Math.sin(t * 1.2 + a.ph) * 0.08;   // a.surf : nage en surface (aperçu des assets)
    m.body.rotation.x = a.leap > 0 ? Math.cos(Math.PI * (1 - a.leap)) * 0.8 : Math.sin(t * 2 + a.ph) * 0.08;
    m.tail.rotation.x = Math.sin(t * 5 + a.ph) * 0.3;
    m.g.visible = true;   // l'aileron dorsal fend la surface entre deux sauts
  } else if (kind === 'stalk') {   // grue, cigogne, aigrette : marche lente, chasse au bec ; les grues dansent ailes ouvertes
    const o = m.o;
    if (fleeing) { a.dir = Math.atan2(-dx, -dz); stepTo(a, dt, sp.run || 1.2); a.walkT += dt * 8; a.st = 'walk'; a.t = 1; }
    else if (a.t <= 0) {
      const q = rnd(); a.t = R(2.5, 7); a.st = q < 0.3 ? 'still' : q < 0.68 ? 'walk' : q < 0.9 || !sp.dance ? 'peck' : 'dance'; a.act = 1;
      if (a.st === 'walk') a.dir += R(-1, 1); if (a.st === 'dance') { a.t = R(3, 5); if (sp.call) sndAnimal(sp.call, a, dP); }
    }
    if (a.st === 'walk' && !fleeing) { if (!stepTo(a, dt, sp.walk || 0.35)) a.st = 'still'; a.walkT += dt * 3.4; }
    a.act = Math.max(0, (a.act || 0) - dt * 1.1);
    const pk = a.st === 'peck' ? Math.max(0, Math.sin(Math.PI * Math.min(1, (1 - a.act) * 2.4))) : 0;
    a.dn = (a.dn || 0) + ((a.st === 'dance' ? 1 : 0) - (a.dn || 0)) * Math.min(1, dt * 3);
    const mv = a.st === 'walk' || fleeing ? 1 : 0;
    m.neck.rotation.x = o.neckA - pk * 1.35 + Math.sin(a.walkT) * 0.05 * mv + a.dn * 0.25;
    m.neck2.rotation.x = o.neck2A + pk * 0.45 - a.dn * 0.35;
    m.head.rotation.x = -(m.neck.rotation.x + m.neck2.rotation.x) + (o.headA || 0) + pk * 0.5;
    m.head.rotation.y = a.st === 'still' ? Math.sin(t * 0.6 + a.ph) * 0.6 : 0;
    const open = a.dn * (0.75 + 0.25 * Math.sin(t * 5 + a.ph)) + (fleeing ? 0.15 : 0);
    foldWings(m, 1 - open); m.wings.forEach((w, i) => { const sx = i ? 1 : -1; w.rotation.z = sx * (open * (0.35 + Math.sin(t * 6 + a.ph) * 0.45) + (1 - open) * 0.1); });
    m.legs.forEach((l, i) => { l.rotation.x = Math.sin(a.walkT + i * Math.PI) * 0.45 * mv; });
    m.body.position.y = o.leg * o.s + a.dn * Math.abs(Math.sin(t * 5 + a.ph)) * 0.16 * o.s;
    a.y = height(a.x, a.z);
  } else if (kind === 'soar') {   // aigle, vautours : grands cercles en vol plané ; crécerelle : alterne cercles, surplace et piqué
    if (a.alt === undefined) { a.alt = R(sp.alt[0], sp.alt[1]); a.rad = R(sp.rad[0], sp.rad[1]); }
    if (a.base === undefined) a.base = Math.max(height(a.hx, a.hz), WL);
    if (a.ang === undefined) { a.ang = R(0, 6.28); a.sgn = rnd() < 0.5 ? -1 : 1; a.st = 'glide'; a.y = Math.max(a.base + a.alt, Math.max(height(a.x, a.z), WL) + a.alt * 0.5); }   // naît déjà en vol
    const L = a.lead && animals.includes(a.lead) ? a.lead : null, cx = L ? L.hx : a.hx, cz = L ? L.hz : a.hz;
    if (sp.hover && a.t <= 0) { a.st = a.st === 'hover' ? (rnd() < 0.45 ? 'dive' : 'glide') : (rnd() < 0.65 ? 'hover' : 'glide'); a.t = a.t0 = a.st === 'hover' ? R(3, 6) : a.st === 'dive' ? 2.6 : R(5, 10); }
    else if (!sp.hover && a.t <= 0) { a.t = R(8, 20); if (sp.call && rnd() < 0.4) sndAnimal(sp.call, a, dP); }
    const ground = Math.max(height(a.x, a.z), WL);
    if (a.st !== 'hover' && a.st !== 'dive') a.ang += dt * (sp.speed || 6) / a.rad * a.sgn;
    const tx = cx + Math.cos(a.ang) * a.rad, tz = cz + Math.sin(a.ang) * a.rad, vx = tx - a.x, vz = tz - a.z;
    if (a.st !== 'hover' && a.st !== 'dive') { a.x += vx * Math.min(1, dt * 1.5); a.z += vz * Math.min(1, dt * 1.5); if (Math.hypot(vx, vz) > 0.02) a.dir = Math.atan2(-vx, -vz); }
    let y = Math.max(a.base + a.alt, ground + a.alt * 0.5) + Math.sin(t * 0.3 + a.ph) * 1.5, pitch = 0, wingZ = 0.12, flap = 0;
    if (a.st === 'hover') { pitch = 0.55; flap = Math.sin(t * 16 + a.ph) * 0.55; wingZ = 0.1; a.dir += Math.sin(t * 0.7) * dt * 0.2; }
    else if (a.st === 'dive') {   // piqué : ailes repliées en V, rase le sol, remonte
      const u = 1 - a.t / a.t0, k = Math.sin(Math.PI * clamp(u)); y = lerp(y, ground + 0.35, k); pitch = u < 0.5 ? -0.9 : 0.6; wingZ = u < 0.5 ? 1.1 : 0.4; flap = u > 0.5 ? Math.sin(t * 12) * 0.5 : 0;
      a.x -= Math.sin(a.dir) * dt * 2; a.z -= Math.cos(a.dir) * dt * 2;
    } else if (Math.sin(t * 0.21 + a.ph * 3) > 0.85) flap = Math.sin(t * 5 + a.ph) * 0.45;   // quelques battements lents de temps en temps
    a.y += (y - a.y) * Math.min(1, dt * (a.st === 'dive' ? 4 : 1.2));
    m.wings[0].rotation.z = -wingZ + flap; m.wings[1].rotation.z = wingZ - flap;
    m.body.rotation.x = pitch; m.body.rotation.z = a.st === 'glide' ? -a.sgn * 0.32 : 0;   // s'incline dans le virage
  } else if (kind === 'canopy') {   // singes : assis dans les houppiers, regardent, se grattent, sautent d'arbre en arbre
    if (a.jump) {
      const J = a.jump; J.u = Math.min(1, J.u + dt / J.dur); const u = J.u, e = u * u * (3 - 2 * u);
      a.x = lerp(J.from.x, J.to.x, e); a.z = lerp(J.from.z, J.to.z, e); a.y = lerp(J.from.y, J.to.y, e) + Math.sin(Math.PI * u) * J.h;
      a.dir = Math.atan2(J.from.x - J.to.x, J.from.z - J.to.z);
      const fly = Math.sin(Math.PI * u);
      m.body.rotation.x = -fly * 1.25; m.arms.forEach(ar => { ar.rotation.x = 0.55 + fly * 2.3; }); m.fore.forEach(f => { f.rotation.x = 0.6 * (1 - fly); });   // bras tendus vers l'avant, jambes qui traînent
      m.legs.forEach(l => { l.rotation.x = 1.45 - fly * 1.6; });
      if (u >= 1) { a.cur = J.to; a.jump = null; a.t = R(3, 8); }
    } else {
      const C = a.cur || { x: a.x, z: a.z, y: a.y, tx: a.x, tz: a.z + 1 };
      a.x = C.x; a.z = C.z; a.y = C.y;
      if (a.t <= 0) {
        a.t = R(3, 9);
        const others = (a.perches || []).filter(p => p !== C && Math.hypot(p.x - C.x, p.z - C.z) < 11);
        if (others.length && rnd() < 0.5) { const to = others[rnd() * others.length | 0], d = Math.hypot(to.x - C.x, to.z - C.z, to.y - C.y); a.jump = { from: C, to, u: 0, dur: 0.45 + d * 0.11, h: 0.6 + d * 0.12 }; if (rnd() < 0.4) sndAnimal('monkey', a, dP); }
        else a.scr = rnd() < 0.4 ? 1 : 0;
      }
      a.dir = Math.atan2(C.tx - C.x, C.tz - C.z) + Math.sin(t * 0.2 + a.ph) * 0.6;   // dos au tronc
      m.body.rotation.x = 0; m.legs.forEach(l => { l.rotation.x = 1.45; });
      a.scr = Math.max(0, (a.scr || 0) - dt * 0.4);
      m.arms.forEach((ar, i) => { ar.rotation.x = i === 1 && a.scr > 0 ? 2.2 + Math.sin(t * 14) * 0.15 : 0.55; ar.rotation.z = (i ? 1 : -1) * 0.12; });   // se gratte la tête
      m.fore.forEach((f, i) => { f.rotation.x = i === 1 && a.scr > 0 ? 1.8 : 0.6; });
      m.head.rotation.y = Math.sin(t * 0.7 + a.ph) * 0.8; m.head.rotation.x = Math.sin(t * 0.5 + a.ph * 2) * 0.2;
    }
    const fl2 = a.jump ? Math.sin(Math.PI * a.jump.u) : 0;   // queue pendante, crochet au bout ; à l'horizontale pendant le saut
    m.tail.forEach((s2, i) => { s2.rotation.x = (i ? (i > 5 ? 0.45 : 0.05) * (1 - fl2) : -0.35 - fl2 * 1.1) + Math.sin(t * 1.3 + a.ph + i * 0.5) * 0.08; s2.rotation.z = Math.sin(t * 0.9 + a.ph + i * 0.4) * 0.1; });
    let dd = a.dir - m.g.rotation.y; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); m.g.rotation.y += dd * Math.min(1, dt * 6);
    m.g.position.set(a.x, a.y, a.z); return;
  } else if (kind === 'kingfisher') {   // martin-pêcheur : guette sur son perchoir, plonge à pic, revient
    const py = a.py ?? WL + 0.92;
    if (!a.dv) a.dv = 0;
    if (a.dv <= 0 && a.t <= 0) {
      a.t = R(4, 10);
      if (rnd() < 0.55) { for (let k = 0; k < 6; k++) { const d0 = a.fixDir ?? a.dir + R(-1.4, 1.4), dist = a.ddist ?? R(1.3, 2.4), tx = a.hx - Math.sin(d0) * dist, tz = a.hz - Math.cos(d0) * dist; if (ASSETS || WL - height(tx, tz) > 0.12) { a.dir = d0; a.tx = tx; a.tz = tz; a.dv = 1; a.splashed = false; break; } } }
      else a.dir = a.fixDir ?? a.dir + R(-1.2, 1.2);
    }
    if (a.dv > 0) {
      a.dv -= dt / 1.7; const u = 1 - Math.max(0, a.dv), k = Math.sin(Math.PI * u);
      a.x = lerp(a.hx, a.tx, k); a.z = lerp(a.hz, a.tz, k); a.y = lerp(py, WL - 0.06, Math.pow(k, 0.7));
      if (u > 0.5 && !a.splashed) { a.splashed = true; waterRing(a, a.tx, a.tz, 0.5); }
      m.body.rotation.x = u < 0.5 ? -1.2 * Math.min(1, u * 4) : 0.6 * (1 - u); foldWings(m, u < 0.45 ? 0.6 : 0);
      const f = Math.sin(t * 26) * (u > 0.5 ? 0.8 : 0.2); m.wings[0].rotation.z = f; m.wings[1].rotation.z = -f;
      if (m.legs) m.legs.forEach(l => { l.visible = false; });
    } else {
      a.x = a.hx; a.z = a.hz; a.y = py; m.body.rotation.x = Math.sin(t * 2.2 + a.ph) * 0.06; foldWings(m, 1); m.head.rotation.y = Math.sin(t * 0.8 + a.ph) * 0.7;
      if (m.legs) m.legs.forEach(l => { l.visible = true; });
    }
  } else if (kind === 'leap') {   // poissons : invisibles sous l'eau, jaillissent de temps en temps en arc, avec des ronds
    if (!a.lp) a.lp = 0;
    if (a.lp <= 0) {
      if (a.t <= 0) {
        a.t = ASSETS ? R(0.6, 1.8) : R(3, 11);
        const lr = a.lr ?? 4;
        for (let k = 0; k < 8; k++) { const nx = a.hx + R(-lr, lr), nz = a.hz + R(-lr, lr); if (ASSETS || (WL - height(nx, nz) > 0.45 && seaDist(nx, nz) < 0)) { a.x = nx; a.z = nz; a.dir = R(0, 6.28); a.lp = 1; a.hgt = R(0.35, 0.7); waterRing(a, a.x, a.z, 0.45); break; } }
      }
      a.y = WL - 0.25;
    }
    if (a.lp > 0) {
      a.lp -= dt / 0.8; const u = 1 - Math.max(0, a.lp);
      a.x -= Math.sin(a.dir) * dt * 1.3; a.z -= Math.cos(a.dir) * dt * 1.3; a.y = WL - 0.12 + Math.sin(Math.PI * u) * a.hgt;
      m.body.rotation.x = Math.cos(Math.PI * u) * 1.0; m.body.rotation.z = Math.sin(u * 9) * 0.25; m.tail.rotation.y = Math.sin(t * 30) * 0.5;
      if (a.lp <= 0) waterRing(a, a.x, a.z, 0.65);
    }
    m.g.visible = a.lp > 0;
  } else if (kind === 'dart') {   // libellules : surplace en vibrant, puis brusques élans, se posent parfois
    if (a.tx === undefined) { a.tx = a.x; a.tz = a.z; a.ty = 0.7; a.cy = 0.7; }
    if (a.t <= 0 || (fleeing && rnd() < dt * 4)) {
      a.t = R(0.5, 2.8);
      for (let k = 0; k < 8; k++) { const nx = a.hx + R(-3.2, 3.2), nz = a.hz + R(-3.2, 3.2); if (ASSETS || height(nx, nz) < WL + 1.4) { a.tx = nx; a.tz = nz; break; } }
      a.ty = rnd() < 0.15 ? 0.25 : R(0.45, 1.2);
    }
    const vx = a.tx - a.x, vz = a.tz - a.z, sp2 = Math.hypot(vx, vz);
    a.x += vx * Math.min(1, dt * 5); a.z += vz * Math.min(1, dt * 5); a.cy += (a.ty - a.cy) * Math.min(1, dt * 4);
    if (sp2 > 0.05) a.dir = Math.atan2(-vx, -vz);
    a.y = Math.max(height(a.x, a.z), WL) + a.cy + Math.sin(t * 3 + a.ph) * 0.02;
    m.wings.forEach((w, i) => { w.rotation.z = Math.sin(t * 70 + i * 1.7) * 0.4 * (i % 2 ? -1 : 1); });
    m.body.rotation.x = -clamp(sp2 * 0.5) * 0.4;
  } else if (kind === 'seal') {   // phoques : prélassés sur les rochers, en « banane », se traînent vers l'eau si l'on approche
    if (fleeing) { a.st = 'flop'; a.dir = Math.atan2(-dx, -dz); a.t = 1.2; }
    else if (a.t <= 0) { const q = rnd(); a.st = q < 0.45 ? 'rest' : q < 0.75 ? 'banana' : q < 0.9 ? 'look' : 'flop'; a.t = R(3, 9); if (a.st === 'flop') { a.dir += R(-1, 1); a.t = R(1.5, 3); } }
    if (a.st === 'flop') { if (!stepTo(a, dt, fleeing ? 0.9 : 0.35)) a.st = 'rest'; a.walkT += dt * 6; }
    const fl = a.st === 'flop' ? 1 : 0; a.bn = (a.bn || 0) + ((a.st === 'banana' ? 1 : 0) - (a.bn || 0)) * Math.min(1, dt * 1.5);
    m.body.position.y = 0.17 + Math.abs(Math.sin(a.walkT)) * 0.05 * fl; m.body.rotation.x = Math.sin(a.walkT) * 0.1 * fl;
    m.head.rotation.x = 0.15 + a.bn * 0.55 + (a.st === 'look' ? 0.3 : 0); m.head.rotation.y = a.st === 'look' ? Math.sin(t * 0.8 + a.ph) * 0.7 : 0;
    m.tail.rotation.x = -a.bn * 0.6 + Math.sin(t * 1.2 + a.ph) * 0.05;
    m.fl.forEach((f, i) => { f.rotation.x = 0.3 + Math.sin(a.walkT + i * Math.PI) * 0.5 * fl; });
  } else if (kind === 'swim') {   // tortues marines, raies : nagent en larges boucles ; la tortue remonte respirer
    if (!a.sw) { a.sw = { r: a.drad ?? R(4, 9), ang: R(0, 6.28), sgn: rnd() < 0.5 ? -1 : 1 }; a.breath = R(6, 18); }
    const S = a.sw; S.ang += dt * (sp.speed || 0.5) / S.r * S.sgn;
    const tx = a.hx + Math.cos(S.ang) * S.r, tz = a.hz + Math.sin(S.ang) * S.r;
    if (!ASSETS && WL - height(tx, tz) < 0.7) { S.sgn *= -1; S.ang += dt * 2 * S.sgn; }
    else { const vx = tx - a.x, vz = tz - a.z; a.x += vx * Math.min(1, dt * 1.2); a.z += vz * Math.min(1, dt * 1.2); if (Math.hypot(vx, vz) > 0.01) a.dir = Math.atan2(-vx, -vz); }
    let ty;
    if (sp.bottom) ty = a.surf ? WL - 0.16 : Math.max(height(a.x, a.z) + 0.25, WL - 2.4);
    else { a.breath -= dt; const up = a.breath < 0; if (a.breath < -4) a.breath = R(10, 22); ty = a.surf ? WL - 0.2 : up ? WL - 0.08 : Math.max(height(a.x, a.z) + 0.3, WL - sp.depth); }
    a.y = (a.y ?? ty) + (ty - a.y) * Math.min(1, dt * 0.8) + Math.sin(t * 0.9 + a.ph) * 0.003;
    if (sp.bottom) {
      m.wings.forEach(([inn, out], i) => { const sx = i ? 1 : -1, w = Math.sin(t * 2.1 + a.ph); inn.rotation.z = sx * w * 0.28; out.rotation.z = sx * Math.sin(t * 2.1 + a.ph - 0.9) * 0.45; });
      m.tail.rotation.y = Math.sin(t * 1.3 + a.ph) * 0.15; m.body.rotation.x = Math.sin(t * 2.1 + a.ph) * 0.05;
    } else {
      const f = Math.sin(t * 1.6 + a.ph); m.fl.forEach((fl, i) => { const sx = i ? 1 : -1; fl.rotation.z = sx * f * 0.55; fl.rotation.y = sx * (0.2 + f * 0.25); }); m.rl.forEach((r2, i) => { r2.rotation.y = (i ? 1 : -1) * Math.sin(t * 1.6 + a.ph + 1) * 0.3; });
      m.head.rotation.x = a.breath < 0 ? 0.35 : Math.sin(t * 0.5 + a.ph) * 0.1; m.body.rotation.x = clamp((ty - a.y) * 2, -0.4, 0.4);
    }
  } else if (kind === 'lizard') {   // lézards : se chauffent immobiles, font des « pompes », filent par à-coups
    if (fleeing && !(a.run > 0)) { a.dir = Math.atan2(-dx, -dz) + R(-0.6, 0.6); a.run = 0.7; }
    else if (a.t <= 0) { a.t = R(1.5, 6); const q = rnd(); if (q < 0.35) { a.run = R(0.25, 0.6); a.dir += R(-2, 2); } else if (q < 0.65) a.bob = 1; }
    const running = a.run > 0;
    if (running) { a.run -= dt; if (!stepTo(a, dt, 2.4)) a.run = 0; a.walkT += dt * 32; }
    if (a.bob > 0) a.bob = Math.max(0, a.bob - dt * 1.1);
    const pu = a.bob > 0 ? Math.abs(Math.sin(a.bob * Math.PI * 3)) : 0;
    m.body.position.y = 0.024 + pu * 0.02; m.body.rotation.x = pu * 0.25;
    m.legs.forEach((l, i) => { l.rotation.y = (running ? Math.sin(a.walkT + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.6 : 0); l.rotation.z = (i % 2 ? 1 : -1) * pu * -0.4; });
    m.tail.forEach((s2, i) => { s2.rotation.y = (running ? Math.sin(a.walkT * 0.5 - i) * 0.35 : Math.sin(t * 0.4 + a.ph + i) * 0.12); });
    m.head.rotation.y = running ? 0 : Math.sin(t * 0.5 + a.ph) * 0.35;
  } else if (kind === 'bat') {   // chauves-souris : vol erratique et rapide au crépuscule
    a.ang = (a.ang ?? R(0, 6)) + dt * (2.4 + Math.sin(t * 1.3 + a.ph) * 1.6) * (a.slot % 2 ? -1 : 1);
    const rr = a.drad ?? 4 + Math.sin(t * 0.37 + a.ph) * 1.8;
    const tx = a.hx + Math.cos(a.ang) * rr + Math.sin(t * 2.7 + a.ph) * 0.6, tz = a.hz + Math.sin(a.ang) * rr + Math.cos(t * 2.3 + a.ph) * 0.6, vx = tx - a.x, vz = tz - a.z;
    a.x += vx * Math.min(1, dt * 3); a.z += vz * Math.min(1, dt * 3); if (Math.hypot(vx, vz) > 0.02) a.dir = Math.atan2(-vx, -vz);
    a.y = Math.max(height(a.x, a.z), WL) + (a.balt ?? 3.4) + Math.sin(t * 1.9 + a.ph) * (a.balt ? 0.3 : 1.2) + Math.sin(t * 5.3 + a.ph) * 0.15;
    const f = Math.sin(t * 17 + a.ph); m.wings[0].rotation.z = f * 0.95; m.wings[1].rotation.z = -f * 0.95; m.body.rotation.z = Math.sin(t * 3 + a.ph) * 0.45;
  }
  if (kind === 'quad' || kind === 'hop' || kind === 'crab' || kind === 'lizard' || kind === 'seal') a.y = height(a.x, a.z) + (a.yOff || 0);
  // cris occasionnels (selon l'espèce)
  if (sp.call && kind === 'quad' && active && rnd() < dt * (sp.call === 'cow' ? 0.02 : 0.004)) sndAnimal(sp.call, a, dP);
  if (a.id === 'cow' && a.spd > 0.1 && rnd() < dt * 0.8) sndAnimal('bell', a, dP);
  if (a.id === 'duck' && rnd() < dt * 0.02) sndAnimal('duck', a, dP);
  if (a.id === 'crane' && rnd() < dt * 0.006) sndAnimal('crane', a, dP);
  if (a.id === 'kestrel' && a.st === 'hover' && rnd() < dt * 0.05) sndAnimal('kestrel', a, dP);
  let dd = a.dir - m.g.rotation.y; dd = Math.atan2(Math.sin(dd), Math.cos(dd));
  m.g.rotation.y += dd * Math.min(1, dt * 5);
  m.g.position.set(a.x, a.y, a.z);
}
function updateFauna(dt, t) {
  const night = clamp((winMat.emissiveIntensity - 0.3) / 1.2), hour = cycle.on ? cycle.hour : 12, dusk = cycle.on ? Math.max(smooth(17.5, 20, hour) * smooth(22, 20.5, hour), smooth(5, 6, hour) * smooth(7.5, 6.5, hour)) : 0;
  const P = player.position;
  for (let i = animals.length - 1; i >= 0; i--) {
    const a = animals[i]; let o = a.m.g; while (o.parent) o = o.parent; if (o !== scene) { animals.splice(i, 1); continue; }
    if (Math.abs(a.x - P.x) > 110 || Math.abs(a.z - P.z) > 110) continue;
    updateAnimal(a, dt, t, night, dusk, P);
  }
  updateFlock(dt, t, 1 - night);
}
// cris : spatialisés (distance, gauche/droite par rapport à la caméra)
function sndAnimal(kind, a, dP) {
  if (!SND.ctx || !SND.on || SND.ctx.state !== 'running' || dP > 45) return;
  const ctx = SND.ctx, tt = ctx.currentTime + 0.02, v = smooth(45, 4, dP), ang = Math.atan2(a.x - player.position.x, a.z - player.position.z) - camYaw, pan = clamp(-Math.sin(ang) * 0.9, -0.9, 0.9);
  if (kind === 'bell') { const f = R(820, 880) * (a.ph % 1 + 1); tone('sine', f, f, tt, 0.9, 0.035 * v, pan); tone('sine', f * 2.76, f * 2.76, tt, 0.4, 0.012 * v, pan); }
  else if (kind === 'cow') tone('sawtooth', 160, 120, tt, 1.3, 0.03 * v, pan, 420);
  else if (kind === 'sheep') { for (let i = 0; i < 4; i++) tone('sawtooth', 420 + (i % 2) * 25, 400, tt + i * 0.09, 0.1, 0.02 * v, pan, 900); }
  else if (kind === 'deer') tone('sawtooth', 300, 140, tt, 1.6, 0.02 * v, pan, 500);
  else if (kind === 'marmot') tone('sine', 2900, 2500, tt, 0.35, 0.05 * v, pan);
  else if (kind === 'duck') { for (let i = 0; i < 3; i++) tone('sawtooth', 380, 330, tt + i * 0.16, 0.11, 0.025 * v, pan, 1100); }
  else if (kind === 'gull') sndBird('gull');
  else if (kind === 'parrot') { tone('square', 1500, 900, tt, 0.18, 0.02 * v, pan, 1600); tone('square', 1300, 1700, tt + 0.22, 0.12, 0.015 * v, pan, 1600); }
  else if (kind === 'elephant') tone('sawtooth', 500, 760, tt, 1.1, 0.03 * v, pan, 1200);
  else if (kind === 'moose') tone('sawtooth', 180, 110, tt, 1.4, 0.03 * v, pan, 380);
  else if (kind === 'horse') { for (let i = 0; i < 5; i++) tone('sawtooth', 900 - i * 70, 820 - i * 80, tt + i * 0.11, 0.13, 0.016 * v, pan, 1800); tone('sawtooth', 260, 180, tt + 0.6, 0.3, 0.015 * v, pan, 600); }
  else if (kind === 'goat') { for (let i = 0; i < 5; i++) tone('sawtooth', 560 + (i % 2) * 40, 520, tt + i * 0.07, 0.08, 0.018 * v, pan, 1200); }
  else if (kind === 'crane') { tone('sawtooth', 640, 560, tt, 0.35, 0.02 * v, pan, 1500); tone('sawtooth', 700, 600, tt + 0.42, 0.3, 0.016 * v, pan, 1500); }
  else if (kind === 'crow') { for (let i = 0; i < 2 + (rnd() * 2 | 0); i++) tone('sawtooth', 720, 480, tt + i * 0.32, 0.2, 0.02 * v, pan, 1300); }
  else if (kind === 'eagle') tone('sine', 2300, 1500, tt, 0.6, 0.03 * v, pan);
  else if (kind === 'kestrel') { for (let i = 0; i < 5; i++) tone('triangle', 2400, 2200, tt + i * 0.09, 0.06, 0.02 * v, pan); }
  else if (kind === 'monkey') { for (let i = 0; i < 4; i++) tone('sine', 480 + i * 140, 900 + i * 120, tt + i * 0.18, 0.15, 0.03 * v, pan); }
  else if (kind === 'howl') { tone('sine', 480, 820, tt, 0.9, 0.035 * v, pan); tone('sine', 820, 560, tt + 0.9, 1.4, 0.03 * v, pan); }
}

// ════════════════════════════════════════════════════════════════════
//  Interface : balade automatique, son au premier geste, « Aller à », cycle jour/nuit, paramètres d'URL
// ════════════════════════════════════════════════════════════════════
let strollStuck = null, strollPitch = null;
function setStroll(on) {
  stroll = on; $('stroll').classList.toggle('on', on); if (!on) endActivity();
  if (on) { moveTo = null; strollDir = Math.cos(camYaw) > 0 ? -1 : 1; }   // part dans la direction où regarde la caméra
}
$('stroll').onclick = () => setStroll(!stroll);
if (!ASSETS) {   // son : démarre au premier geste (règle des navigateurs) ; bouton 🔊 / touche M
  const kick = () => sndResume();
  ['pointerdown', 'keydown', 'touchstart'].forEach(ev => addEventListener(ev, kick, { passive: true }));
  $('mute').onclick = () => setSound(!SND.on);
  addEventListener('keydown', e => { if (e.code === 'KeyM' && e.target.tagName !== 'INPUT') setSound(!SND.on); });
  setSound(SND.on);
  const vol = (id, key, apply) => { const el = $(id); if (!el) return; el.value = SND[key]; $(id + 'v').textContent = Math.round(SND[key] * 100) + ' %';
    el.oninput = () => { SND[key] = +el.value; $(id + 'v').textContent = Math.round(SND[key] * 100) + ' %'; try { localStorage.setItem('lisiere.' + key, el.value); } catch (e) {} apply(); }; };
  vol('volAmb', 'vAmb', () => { if (SND.amb) SND.amb.gain.setTargetAtTime(SND.vAmb, SND.ctx.currentTime, 0.1); });
  vol('volWind', 'vWind', () => { if (SND.wbus) SND.wbus.gain.setTargetAtTime(SND.vWind * WIND_K, SND.ctx.currentTime, 0.1); });
  { const el = $('volStep'), lab = $('volStepv'), show = () => { lab.textContent = Math.round(STEPV.v * 100) + ' %'; };   // bruits de pas (bus à part)
    if (el) { el.value = STEPV.v; show(); el.oninput = () => { STEPV.v = +el.value; show(); try { localStorage.setItem('lisiere.vStep', el.value); } catch (e) {} if (SND.sbus) SND.sbus.gain.setTargetAtTime(STEPV.v * STEP_K, SND.ctx.currentTime, 0.1); }; } }
  vol('volMus', 'vMus', () => { if (SND.mus) SND.mus.gain.setTargetAtTime(SND.vMus * 0.9, SND.ctx.currentTime, 0.1); });
}
if (!ASSETS) setStroll(true);   // balade automatique par défaut
addEventListener('keydown', e => { if (e.code === 'KeyB' && e.target.tagName !== 'INPUT') setStroll(!stroll); });
BIOMES.forEach((b, i) => { const o = document.createElement('option'); o.value = i; o.textContent = b.name; $('goBiome').appendChild(o); });
CHARS.forEach(c => { const o = document.createElement('option'); o.value = c.id; o.textContent = c.name; $('charSel').appendChild(o); });
$('charSel').value = charId;
$('charSel').onchange = () => setCharacter($('charSel').value);
{ const o = document.createElement('option'); o.value = 'pont'; o.textContent = 'Le pont le plus proche'; $('goBiome').appendChild(o); }
[['ilot', 'Un îlot'], ['recif', 'Un récif corallien']].forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; $('goBiome').appendChild(o); });
function goToFeature(kind) {   // cherche de plus en plus loin autour du joueur
  const px = player.position.x, pz = player.position.z;
  for (let r = 20; r <= 2400; r += 40) for (let k = 0, n = Math.max(1, Math.round(2 * Math.PI * r / 40)); k < n; k++) {
    const a = k / n * 6.283, x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r, sd = seaDist(x, z);
    if (kind === 'ilot') { if (sd > 40 && isletK(x, z, sd) > 0.85 && heightRaw(x, z, true) > WL + 0.4) return teleport(x, z); }
    else if (sd > 10 && reefK(x, z, sd) > 0.6) { const h = heightRaw(x, z, true); if (h < WL - 0.5 && h > WL - 1.4) { teleport(x, z); player.position.set(x, SWIM, z); player.userData.gy = SWIM; camTarget.copy(player.position); moveTo = null; worldReady = false; return; } }   // à la nage, au-dessus du récif
  }
}
function goToBridge() {
  const pz = player.position.z;
  for (let d = 0; d < 2500; d += 1) for (const sg of [1, -1]) {
    const z = pz + d * sg, r = riverAt(pathX(z), z);
    if (r && r.fade > 0.7 && r.d < 0.8) { teleport(pathX(z), z - sg * (r.w + 7)); return; }
  }
}
$('goBiome').onchange = () => { const v = $('goBiome').value; if (['ilot', 'recif'].includes(v)) goToFeature(v); else if (v === 'pont') goToBridge(); else if ($('goBiome').value !== '') goToBiome(+$('goBiome').value); $('goBiome').value = ''; };
// cycle jour/nuit
const fmtH = h => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`;
let dayLabelT = 0;
function syncDay(force) {
  const now = performance.now(); if (!force && now - dayLabelT < 200) return; dayLabelT = now;
  $('dayOn').classList.toggle('on', cycle.on); $('dayRun').textContent = cycle.run ? '⏸' : '▶'; $('dayReal').classList.toggle('on', cycle.real);
  $('sumTime').textContent = cycle.on ? fmtH(cycle.hour) + (cycle.real ? ' (réelle)' : cycle.run ? ' ▸' : '') : 'style';
  $('dayH').value = cycle.hour; $('dayHv').textContent = fmtH(cycle.hour);
  $('ui').classList.toggle('cycling', cycle.on);
}
$('dayOn').onclick = () => { cycle.on = !cycle.on; if (!cycle.on) setReal(false); syncDay(true); };
function setReal(on) {   // heure réelle : l'horloge suit celle de l'appareil (mémorisé)
  cycle.real = on; if (on) { cycle.on = true; cycle.hour = realHour(); }
  try { localStorage.setItem('lisiere.realtime', on ? '1' : '0'); } catch (e) {}
  syncDay(true);
}
$('dayReal').onclick = () => setReal(!cycle.real);
$('dayRun').onclick = () => { cycle.run = !cycle.run; cycle.on = true; cycle.real = false; syncDay(true); };
$('dayH').oninput = () => { cycle.hour = +$('dayH').value; cycle.on = true; if (cycle.real) setReal(false); syncDay(true); };
$('dayM').oninput = () => { cycle.minutes = +$('dayM').value; $('dayMv').textContent = cycle.minutes + ' min'; };
if (!ASSETS) $('world').onclick = () => { $('loading').style.display = 'grid'; setTimeout(() => { seed = (Math.random() * 1e6) | 0; initWorld(seed); }, 30); };
addEventListener('resize', () => { if (!ASSETS) renderer.setSize(innerWidth, innerHeight, false); });
// ?style=doree&planche — sans paramètres, on reprend la dernière visite (adresse mémorisée, voir 18e)
const qs = (() => {
  const q = new URLSearchParams(location.search);
  if (ASSETS || q.has('seed') || q.has('nouveau')) return q;
  try { const s = localStorage.getItem('lisiere.save'); if (s) { const r = new URLSearchParams(s); for (const [k, v] of q) r.set(k, v); return r; } } catch (e) {}
  return q;
})();
if (qs.get('heure')) { cycle.on = true; cycle.hour = +qs.get('heure'); cycle.run = qs.has('defile'); }
else { let r = false; try { r = localStorage.getItem('lisiere.realtime') === '1'; } catch (e) {} if (r || qs.has('reel')) setReal(true); }
syncDay(true);
if (qs.get('style')) cur = PRESETS.find(p => p.id === qs.get('style')) || cur;
if (qs.get('seed')) seed = +qs.get('seed');
buildUI(); syncSliders();
if (qs.has('planche')) setPlanche(true);


// page assets : un bouton par cri pour les écouter séparément
if (ASSETS) {
  const d = document.createElement('details'); d.dataset.k = 'sons'; d.innerHTML = '<summary>Sons de la faune</summary><div class="chips"></div>';
  const box = d.querySelector('.chips'), ref = document.querySelector('details[data-k="rendu"]'); ref.after(d);
  for (const k of Object.keys(VOX)) { const b = document.createElement('button'); b.textContent = k; b.onclick = () => { sndInit(true); SND.ctx.resume(); VOX[k](SND.ctx.currentTime + 0.05, 0); }; box.appendChild(b); }
}
// ════════════════════════════════════════════════════════════════════
//  Sauvegarde dans l'adresse, mode zen, qualité adaptative, hors ligne
// ════════════════════════════════════════════════════════════════════

// ── Sauvegarde : l'adresse décrit l'endroit (graine, position, cap de la caméra, heure, style, saison, météo).
//    Elle est tenue à jour toutes les 2 s (sans recharger) et mémorisée : une visite sans paramètres reprend là.
//    ?nouveau ignore la sauvegarde.
const SEAS_Q = { 0: 'printemps', 1: 'ete', 2: 'automne', 3: 'hiver', defile: 'defile' };
function placeParams() {
  const p = new URLSearchParams();
  p.set('seed', seed);
  p.set('x', player.position.x.toFixed(1)); p.set('z', player.position.z.toFixed(1)); p.set('cap', camYawT.toFixed(2));
  if (cycle.on) { if (cycle.real) p.set('reel', ''); else { p.set('heure', cycle.hour.toFixed(2)); if (cycle.run) p.set('defile', ''); } }
  if (cur.id !== PRESETS[0].id) p.set('style', cur.id);
  if (season.mode !== 'auto') p.set('saison', SEAS_Q[season.mode]);
  if (wx.mode !== 'auto') p.set('meteo', wx.mode);
  if (zen.on) p.set('zen', '');
  return p.toString().replace(/=(?=&|$)/g, '');
}
let saveT = 0, lastSave = '';
function savePlace(force) {
  if (ASSETS || !worldReady || planche) return;
  const now = performance.now(); if (!force && now - saveT < 2000) return; saveT = now;
  const s = placeParams(); if (s === lastSave) return; lastSave = s;
  try { history.replaceState(null, '', location.pathname + '?' + s + location.hash); } catch (e) {}
  try { localStorage.setItem('lisiere.save', s); } catch (e) {}
}
function restorePlace() {   // appelé juste après initWorld(seed)
  if (qs.has('x') && qs.has('z')) {
    const x = +qs.get('x'), z = +qs.get('z');
    if (isFinite(x) && isFinite(z)) teleport(x, z);
  }
  if (qs.has('cap') && isFinite(+qs.get('cap'))) camYaw = camYawT = +qs.get('cap');
  if (qs.has('zen')) setZen(true);
}
addEventListener('pagehide', () => savePlace(true));
document.addEventListener('visibilitychange', () => { if (document.hidden) savePlace(true); });
if (!ASSETS) {
  const b = $('share');
  if (b) b.onclick = async () => {
    savePlace(true);
    const url = location.href; let ok = false;
    try { if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title: 'Lisière', url }); ok = true; } else { await navigator.clipboard.writeText(url); ok = true; } } catch (e) {}
    const t = b.textContent; b.textContent = ok ? '✓ Lien copié' : '✗ Copie impossible'; setTimeout(() => { b.textContent = t; }, 1600);
  };
  const n = $('world'); if (n) { const old = n.onclick; n.onclick = () => { lastSave = ''; old(); }; }
}

// ── Mode zen : plus aucune interface, seulement le paysage. Touche H ou bouton 🍃 ; Échap / H / bouton discret pour sortir.
const zen = { on: false, idleT: 0 };
function setZen(on) {
  zen.on = on; document.body.classList.toggle('zen', on); $('zenBtn')?.classList.toggle('on', on);
  if (on && BIG.open) closeBigMap();
  zenWake(); savePlace(true);
}
function zenWake() {   // le bouton de sortie et le curseur réapparaissent quand on bouge la souris
  document.body.classList.remove('zen-idle'); clearTimeout(zen.idleT);
  if (zen.on) zen.idleT = setTimeout(() => document.body.classList.add('zen-idle'), 2200);
}
if (!ASSETS) {
  $('zenBtn') && ($('zenBtn').onclick = () => setZen(!zen.on));
  $('zenExit') && ($('zenExit').onclick = () => setZen(false));
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (e.code === 'KeyH' && !e.repeat) setZen(!zen.on);
    else if (e.code === 'Escape' && zen.on) setZen(false);
  });
  addEventListener('pointermove', zenWake, { passive: true }); addEventListener('pointerdown', zenWake, { passive: true });
}

// ── Qualité adaptative : si l'image saccade, on retire d'abord les rayons de lumière, puis on rend la scène
//    un peu plus petite (pixels plus gros) et l'ombre en moindre définition ; on remonte quand ça va mieux.
const Q_LEVELS = [
  { scale: 1, noRays: false, shadow: 2048 },
  { scale: 1, noRays: true, shadow: 2048 },
  { scale: 0.85, noRays: true, shadow: 2048 },
  { scale: 0.72, noRays: true, shadow: 1024 },
  { scale: 0.6, noRays: true, shadow: 1024 },
  { scale: 0.5, noRays: true, shadow: 1024 },
];
const Q = { mode: 'auto', level: 0, scale: 1, noRays: false, acc: 0, n: 0, t0: 0, good: 0, hold: 0, backoff: 1 };
function setQualityLevel(l) {
  l = clamp(l, 0, Q_LEVELS.length - 1); const L = Q_LEVELS[l]; Q.level = l; Q.scale = L.scale; Q.noRays = L.noRays;
  if (sun.shadow.mapSize.x !== L.shadow) { sun.shadow.mapSize.set(L.shadow, L.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } forceShadow = true; setTimeout(() => { forceShadow = false; }, 50); }
}
function setQualityMode(m) {
  Q.mode = m; try { localStorage.setItem('lisiere.qualite', m); } catch (e) {}
  if (m === 'auto') { Q.acc = Q.n = Q.good = 0; Q.t0 = performance.now(); Q.backoff = 1; }
  else setQualityLevel({ haute: 0, moyenne: 2, basse: 4 }[m] ?? 0);
}
let qLast = 0;
function adaptQuality(now) {
  const dt = (now - qLast) / 1000; qLast = now;
  if (Q.mode !== 'auto' || ASSETS || planche || !worldReady || document.hidden || dt > 0.25 || sleepS) { Q.acc = Q.n = 0; Q.t0 = now; return; }
  Q.acc += dt; Q.n++;
  if (now - Q.t0 < 2500) return;
  const fps = Q.n / Q.acc; Q.acc = Q.n = 0; Q.t0 = now;
  if (now < Q.hold) return;
  if (fps < 38 && Q.level < Q_LEVELS.length - 1) { setQualityLevel(Q.level + 1); Q.good = 0; Q.hold = now + 3000; }
  else if (fps > 55 && Q.level > 0) {
    // on remonte prudemment ; si l'essai échoue, on attend de plus en plus longtemps avant de retenter
    if (++Q.good >= 3 * Q.backoff) { setQualityLevel(Q.level - 1); Q.good = 0; Q.hold = now + 3000; Q.tryUp = now; }
  } else Q.good = 0;
  if (Q.tryUp && fps < 38 && now - Q.tryUp < 9000) Q.backoff = Math.min(8, Q.backoff * 2);
}
{
  let m = 'auto'; try { m = localStorage.getItem('lisiere.qualite') || 'auto'; } catch (e) {}
  if (qs.get('qualite')) m = qs.get('qualite');
  const s = $('qualSel'); if (s) { s.value = m; if (s.value !== m) m = s.value = 'auto'; s.onchange = () => setQualityMode(s.value); }
  setQualityMode(m);
}

// ── Hors ligne : un service worker garde la page, le code et three.js pour les visites sans réseau
if (!ASSETS && 'serviceWorker' in navigator && !qs.has('nosw') && location.protocol !== 'file:') {
  const v = (document.querySelector('script[src^="main.js"]')?.getAttribute('src').split('v=')[1]) || '0';
  addEventListener('load', () => navigator.serviceWorker.register('sw.js?v=' + v).catch(() => {}));
}

// ── test : l'élément remarquable d'un type le plus proche (cherche de super-cellule en super-cellule)
Object.assign(window.canopee, {
  findMark(id, maxCells = 30) {
    const ki = MI[id], S = MARKS[ki].G * CHK, sx0 = Math.floor(player.position.x / S), sz0 = Math.floor(player.position.z / S);
    for (let r = 0; r <= maxCells; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      const s = markSite(ki, sx0 + i, sz0 + j); if (s) return { x: s.x, z: s.z, y: s.y, ry: s.ry, L: s.L, vi: s.vi };
    }
    return null;
  },
  homesList: homes, pathRelief: (x, z) => pathRelief(x, z),
});
// ════════════════════════════════════════════════════════════════════
//  Boucle
// ════════════════════════════════════════════════════════════════════
// ════════════════════════════════════════════════════════════════════
//  Page « assets » : chaque élément de la carte rendu seul, avec le même pipeline
// ════════════════════════════════════════════════════════════════════
const CW = 360, CHh = 270;
let cells = [], dirty = [], hovered = -1;
function hAssets(x, z) {   // sol plat, avec une mare dans la case « Étang »
  let h = 0;
  for (const pc of cells) if (pc.pond) { const d = Math.hypot(x - pc.x, z - pc.z); if (d < 10) h = Math.min(h, lerp(0, WL + 0.35 - 1.5 * smooth(6.5, 1.5, d), smooth(10, 7, d))); }
  return h;
}
function buildAssets(sd) {
  hAssetsFn = hAssets;
  if (world) { world.traverse(o => { if (o.isInstancedMesh) o.dispose(); if (o.geometry) o.geometry.dispose(); }); scene.remove(world); }
  world = new THREE.Group(); scene.add(world);
  rnd = mulberry32(sd); seedNoise(sd); pathPh = [0, 0]; pathNodes.clear(); pathOff.clear(); climOff = [0, 0, 0, 0]; bCaches.clear(); hCaches.clear();
  chalets = []; homes.length = 0; if (homeCam) { camDistT = homeCam.d; camPitchT = homeCam.p; homeCam = null; } homeIn = null; if (sleepS) { sleepS = null; $('sleepFade').style.display = 'none'; } smokes.length = 0; fires.length = 0; mills.length = 0; markAnims.length = 0; fishSchools.length = 0; animals.length = 0;
  if (!P) { const s0 = rnd; buildPrototypes(); rnd = s0; }   // fonds marins, mélèze… partagés avec le monde
  trees = [];
  const W1 = () => new THREE.Color(1, 1, 1);
  const one = (pr, x, z, s = 1) => {
    const it = [{ x, z, y: 0, s, ry: R(0, 6.28), c: W1() }];
    if (pr.trunk) instanced(pr.trunk, pr.trunkMat || (pr.culm ? M.culm : pr.birch ? M.birch : M.bark), it);
    if (pr.leaves) instanced(pr.leaves, pr.leafMat || (pr.culm ? M.bambooLeaf : pr.willow ? M.willow : pr.needles ? M.needles : pr.soft ? M.bush : M.leaves), it, { depth: pr.leafDepth || (pr.culm ? DM.bamboo : pr.willow ? DM.willow : pr.needles ? DM.needles : pr.soft ? DM.bush : DM.leaves) });
  };
  const scatter = (n, r, f) => { const a = []; for (let i = 0; i < n; i++) { const ang = R(0, 6.28), d = r * Math.sqrt(rnd()); a.push(f(Math.cos(ang) * d, Math.sin(ang) * d, i)); } return a; };
  const soft = pr => (pr.soft = true, pr);
  const RSH = ['boulder', 'slab', 'spire', 'round'];
  const rockRow = (x, z, mossy) => RSH.forEach((sh, i) => { const r = makeRock(sh, mossy); instanced(r.geo, M.stone, [{ x: x - 3.3 + i * 2.2, z: z + (i % 2) * 0.8, y: r.base * 0.9 - 0.05, s: 0.9, ry: R(0, 6.28), c: W1() }]); });
  const flowers = k => (x, z) => instanced(makeFlowerTuft(k), M.flora, scatter(26, 2.2, (a, b) => ({ x: x + a, z: z + b, y: 0, s: R(1.1, 1.7), ry: R(0, 6.28), c: W1() })), { cast: false });
  const L = [
    ['Arbres', 'Chêne', 22, 3, (x, z) => one(makeOak(false), x, z)],
    ['Arbres', 'Érable rouge', 22, 3, (x, z) => one(makeOak(true), x, z)],
    ['Arbres', 'Érable doré', 22, 3, (x, z) => one(makeOak(false, PAL.gold), x, z)],
    ['Arbres', 'Bouleau', 24, 3.5, (x, z) => one(makeBirch(), x, z)],
    ['Arbres', 'Pin', 24, 3.5, (x, z) => one(makePine(), x, z)],
    ['Arbres', 'Saule pleureur', 22, 2.5, (x, z) => one(makeWillow(), x, z)],
    ['Savane', 'Acacia', 20, 3, (x, z) => one(makeAcacia(), x, z)],
    ['Savane', 'Baobab', 20, 3, (x, z) => one(makeBaobab(), x, z)],
    ['Savane', 'Termitières', 7, 0.6, (x, z) => instanced(makeMound(), M.mush, [0, 1, 2].map(k => ({ x: x + (k - 1) * 1.8, z, y: -0.1, s: 0.9, sy: 1.4 + k * 0.4, ry: k, c: new THREE.Color(1, 1, 1) })))],
    ['Forêt tropicale', 'Arbre géant', 30, 5, (x, z) => one(makeJungleTree(), x, z)],
    ['Forêt tropicale', 'Fougère arborescente', 12, 2.5, (x, z) => one(makeTreeFern(), x, z)],
    ['Forêt tropicale', "Oreilles d'éléphant", 7, 0.4, (x, z) => instanced(makeRosette(), M.flora, scatter(5, 1.6, (a, b) => ({ x: x + a, z: z + b, y: 0, s: R(2.4, 3.4), ry: R(0, 6.28), c: col('#3e7e30') })))],
    ['Rivière', 'Peuplier', 24, 4, (x, z) => one(makePoplar(), x, z)],
    ['Désert', 'Cactus', 12, 1.5, (x, z) => [0, 1, 2].forEach(k => one(makeCactus(k), x + (k - 1) * 2.4, z + (k % 2) * 0.8))],
    ['Désert', 'Palmier', 20, 3, (x, z) => one(makePalm(), x, z)],
    ['Désert', 'Arbre mort & armoise', 10, 1, (x, z) => { one(makeDeadTree(), x - 1, z); const sg = soft(makeBush(PAL.sage, 0.34, 0.55)); scatter(3, 1.5, (a, b) => one(sg, x + 1.2 + a, z + b, R(0.8, 1.2))); }],
    ['Désert', 'Grès rouge', 10, 0.5, (x, z) => ['boulder', 'slab', 'spire', 'round'].forEach((sh, i) => { const r = makeRock(sh, false, false, false, true); instanced(r.geo, M.stone, [{ x: x - 3.3 + i * 2.2, z: z + (i % 2) * 0.8, y: r.base * 0.9 - 0.05, s: 0.9, ry: R(0, 6.28), c: new THREE.Color(1, 1, 1) }]); })],
    ['Bambouseraie', 'Bambou', 22, 4, (x, z) => one(makeBamboo(), x, z)],
    ['Montagne', 'Sapin', 26, 4, (x, z) => one(makeFir(false), x, z)],
    ['Montagne', 'Sapin enneigé', 26, 4, (x, z) => one(makeFir(true), x, z)],
    ['Montagne', 'Blocs enneigés', 10, 0.5, (x, z) => ['boulder', 'slab', 'spire', 'round'].forEach((sh, i) => { const r = makeRock(sh, false, false, true); instanced(r.geo, M.stone, [{ x: x - 3.3 + i * 2.2, z: z + (i % 2) * 0.8, y: r.base * 0.9 - 0.05, s: 0.9, ry: R(0, 6.28), c: new THREE.Color(1, 1, 1) }]); })],
    ['Méditerranée', 'Pin parasol', 26, 3.5, (x, z) => one(makeParasol(), x, z)],
    ['Méditerranée', 'Olivier', 16, 1.8, (x, z) => one(makeOlive(), x, z)],
    ['Méditerranée', 'Cyprès', 24, 3.5, (x, z) => one(makeCypress(), x, z)],
    ['Méditerranée', 'Lavande & maquis', 8, 0.4, (x, z) => { const lv = soft(makeBush(PAL.lavender, 0.32, 0.5)), mq = soft(makeBush(PAL.maquis, 0.4, 0.8)); scatter(5, 1.8, (a, b, i) => one(i < 3 ? lv : mq, x + a, z + b, R(0.8, 1.3))); }],
    ['Eau', 'Voilier', 9, 1.2, (x, z) => { const b = makeSailboat(0); b.position.set(x, 0.05, z); b.rotation.y = 0.9; world.add(b); }],
    ['Eau', 'Voilier (voiles tannées)', 9, 1.2, (x, z) => { const b = makeSailboat(1); b.position.set(x, 0.05, z); b.rotation.y = 0.9; world.add(b); }],
    ['Eau', 'Barque à rames', 7, 0.8, (x, z) => { const b = makeRowboat(0); b.position.set(x, 0.05, z); b.rotation.y = 0.9; setOars(b.userData, 0.8, 1); world.add(b); }],
    ['Eau', 'Paddle', 6, 0.6, (x, z) => { const b = makeSup(0); b.position.set(x, 0.05, z); b.rotation.y = 0.9; world.add(b); }],
    ['Méditerranée', 'Calcaire', 10, 0.5, (x, z) => ['boulder', 'slab', 'spire', 'round'].forEach((sh, i) => { const r = makeRock(sh, false, true); instanced(r.geo, M.stone, [{ x: x - 3.3 + i * 2.2, z: z + (i % 2) * 0.8, y: r.base * 0.9 - 0.05, s: 0.9, ry: R(0, 6.28), c: new THREE.Color(1, 1, 1) }]); })],
    ['Arbustes', 'Buisson', 9, 0.6, (x, z) => one(soft(makeBush()), x, z)],
    ['Arbustes', 'Bruyère', 8, 0.4, (x, z) => { const pr = soft(makeBush(PAL.heather, 0.42, 0.55)); scatter(4, 1.6, (a, b) => one(pr, x + a, z + b, R(0.8, 1.3))); }],
    ['Arbustes', 'Ajonc', 8, 0.5, (x, z) => { const pr = soft(makeBush(PAL.gorse, 0.45, 0.75)); scatter(3, 1.3, (a, b) => one(pr, x + a, z + b, R(0.8, 1.2))); }],
    ['Plantes', 'Herbe', 7, 0.2, (x, z) => instanced(makeGrass(), M.grass, scatter(110, 2.6, (a, b) => ({ x: x + a, z: z + b, y: -0.03, s: R(0.9, 1.6), ry: R(0, 3.14), c: grassColorAt(x + a, z + b, 0, BI.foret) })), { cast: false })],
    ['Plantes', 'Herbes hautes', 7, 0.3, (x, z) => instanced(makeGrass(), M.grass, scatter(70, 2.6, (a, b) => ({ x: x + a, z: z + b, y: -0.03, s: R(0.9, 1.6), sy: R(1.6, 2.6), ry: R(0, 3.14), c: grassColorAt(x + a, z + b, 0, BI.prairie) })), { cast: false })],
    ['Plantes', 'Fougères', 7, 0.3, (x, z) => instanced(makeFern(), M.fern, scatter(6, 2, (a, b) => ({ x: x + a, z: z + b, y: 0, s: R(0.9, 1.5), ry: R(0, 6.28), c: col('#4f8a2c').lerp(col('#86b043'), rnd()) })), { cast: false })],
    ['Plantes', 'Rosettes', 6, 0.1, (x, z) => instanced(makeRosette(), M.flora, scatter(16, 2.2, (a, b) => ({ x: x + a, z: z + b, y: 0, s: R(0.8, 1.5), ry: R(0, 6.28), c: col(['#5f9b3a', '#7cab42', '#93ba4c'][rnd() * 3 | 0]) })), { cast: false })],
    ['Plantes', 'Roseaux', 7, 0.5, (x, z) => instanced(makeReeds(), M.flora, scatter(30, 2, (a, b) => ({ x: x + a, z: z + b, y: -0.05, s: R(0.8, 1.3), sy: R(0.8, 1.5), ry: R(0, 3.14), c: W1() })), { cast: false })],
    ['Fleurs', 'Marguerites', 6, 0.2, flowers(0)],
    ['Fleurs', "Boutons d'or", 6, 0.2, flowers(1)],
    ['Fleurs', 'Campanules', 6, 0.2, flowers(2)],
    ['Fleurs', 'Coquelicots', 6, 0.2, flowers(3)],
    ['Fleurs', 'Trèfle', 6, 0.2, flowers(4)],
    ['Fleurs', 'Pissenlits', 4.5, 0.25, (x, z) => { for (const bl of [false, true]) { const set = scatter(6, 1.4, (a, b) => ({ x: x + a + (bl ? 0.6 : -0.6), z: z + b, y: 0, s: R(0.9, 1.2), ry: R(0, 6.28), c: W1() })); instanced(makeDandelionStem(bl), M.mush, set, { cast: false }); instanced(makeDandelionHead(bl), M.dand, set, { cast: false }); instanced(makeRosette(), M.flora, set.map(p => ({ ...p, s: 0.55, c: col('#5f9b3a') })), { cast: false }); } }],
    // ── types de sol : un échantillon rond de chaque sol du monde (même matériau que le terrain : relief d'herbe, de gravier ou de litière)
    ...GROUND_TYPES.map(gt => ['Sol', gt.name, 11.5, 0, (x, z) => groundSwatch(x, z, gt)]),
    ['Sol', 'Champignons', 3.2, 0.1, (x, z) => { ['amanite', 'cepe', 'mycene'].forEach((t, k) => instanced(makeMushroom(t), M.mush, scatter(4, 0.4, (a, b) => ({ x: x + a + (k - 1) * 0.75, z: z + b, y: -0.02, s: R(0.9, 1.3), ry: R(0, 6.28), c: W1() })), { cast: false })); }],
    ['Sol', 'Feuilles mortes', 5, 0, (x, z) => { const lc = ['#c8752e', '#9c4d22', '#e0a040', '#6a3c22', '#b8862f'].map(col); instanced(makeDeadLeaf(), M.flora, scatter(140, 2.4, (a, b) => ({ x: x + a, z: z + b, y: 0.01, s: R(0.8, 1.4), ry: R(0, 6.28), rx: R(-0.25, 0.25), c: lc[rnd() * 5 | 0].clone() })), { cast: false }); }],
    ['Sol', 'Cailloux & tronc', 7, 0.2, (x, z) => { instanced(new THREE.DodecahedronGeometry(1, 0), M.rock, scatter(40, 2, (a, b) => { const s = R(0.04, 0.12); return { x: x + a, z: z + b + 1, y: s * 0.1, s, sy: s * 0.6, ry: R(0, 6.28), c: new THREE.Color(R(0.75, 1), R(0.68, 0.9), R(0.55, 0.72)) }; }), { cast: false }); instanced(makeLog(), M.log, [{ x, z: z - 1, y: 0.16, s: 1.1, sy: 3.5, rz: Math.PI / 2, ry: 0.4, rx: 0, c: W1() }]); }],
    ['Minéral', 'Rochers moussus', 10, 0.5, (x, z) => rockRow(x, z, true)],
    ['Minéral', 'Rochers à lichen', 10, 0.5, (x, z) => rockRow(x, z, false)],
    ['Minéral', 'Chaos rocheux (lande)', 16, 1.2, (x, z) => { const big = makeRock('spire', false); instanced(big.geo, M.stone, [{ x, z, y: big.base * 3 - 0.2, s: 3, ry: 0.3, c: W1() }]); for (let k = 0; k < 4; k++) { const r = makeRock(k % 2 ? 'slab' : 'boulder', false), a = k * 1.6 + 0.4, s = R(1.2, 1.9); instanced(r.geo, M.stone, [{ x: x + Math.cos(a) * 3.4, z: z + Math.sin(a) * 3.4, y: r.base * s - 0.1, s, ry: R(0, 6.28), c: W1() }]); } }],
    ['Eau', 'Étang & nénuphars', 15, -2, (x, z) => {
      instanced(makeLily(), M.flora, scatter(22, 4.5, (a, b) => ({ x: x + a, z: z + b, y: WL + 0.015, s: R(0.7, 1.3), ry: R(0, 6.28), c: W1() })), { cast: false });
      instanced(makeReeds(), M.flora, scatter(40, 1, (a, b, i) => { const ang = i / 40 * 6.28 + a, d = 6.2 + b; return { x: x + Math.cos(ang) * d, z: z + Math.sin(ang) * d, y: hAssets(x + Math.cos(ang) * d, z + Math.sin(ang) * d) - 0.05, s: R(0.8, 1.2), sy: R(0.8, 1.4), ry: R(0, 3), c: W1() }; }), { cast: false });
    }, true],
    ...[0, 1, 2].map(vi => ['Constructions', 'Chalet ' + (vi + 1), 17, 1.8, (x, z, cell) => { const g = makeChalet(vi); g.position.set(x, 0, z); g.rotation.y = Math.PI + 0.75; world.add(g); addSmoke(g); cell.house = makeHomeRec({ x, z, y: 0, ry: g.rotation.y }, g, 'assets'); }]),
    ...[0, 1, 2].map(vi => ['Constructions', ['Phare rayé rouge', 'Phare noir et blanc', 'Phare blanc'][vi], 30, 4.2, (x, z, cell) => { const g = makeLighthouse(vi); g.position.set(x, 0, z); g.rotation.y = Math.PI + 0.75; world.add(g); cell.house = homeFromMark({ x, z, y: 0, ry: g.rotation.y }, g, 'assets'); }]),
    ...[0, 1, 2, 3, 4].map(vi => ['Constructions', RUIN_NAMES[vi], [26, 24, 24, 22, 26][vi], 2.2, (x, z) => { const g = makeRuin(vi); g.position.set(x, 0, z); g.rotation.y = Math.PI + 0.75; world.add(g); }]),
    ['Constructions', 'Ponton', 22, -2.4, (x, z) => { const y = WL + 0.55, g = makePier(7.5, zl => hAssets(x - 6.5 + zl, z) - y); g.position.set(x - 6.5, y, z); g.rotation.y = Math.PI / 2; world.add(g); const b = makeRowboat(2); b.position.set(x - 6.5 + 5.3, WL, z - 1.75); b.rotation.y = -Math.PI / 2; world.add(b); }, true],
    ...[0, 1].map(vi => ['Constructions', 'Cabane isolée ' + (vi + 1), 15, 1.4, (x, z, cell) => { const g = makeCabin(vi); g.position.set(x, 0, z); g.rotation.y = Math.PI + 0.75; world.add(g); addSmoke(g); cell.house = makeHomeRec({ x, z, y: 0, ry: g.rotation.y }, g, 'assets'); }]),
    ...[0, 1, 2, 3].map(vi => ['Constructions', ['Bivouac (tente orange)', 'Bivouac (tente verte)', 'Bivouac (tente beige)', 'Bivouac (tipi)'][vi], 11, 0.8, (x, z, cell) => { const g = makeTent(vi); g.position.set(x, 0, z); g.rotation.y = Math.PI + 0.75; world.add(g); cell.house = homeFromMark({ x, z, y: 0, ry: g.rotation.y }, g, 'assets'); addSmoke(g); fires.push({ o: g.userData.flame, ck: 'assets', ph: x }); }]),
    ...[0, 1, 2].map(vi => ['Constructions', ['Alignement de menhirs', 'Cromlech', 'Dolmen'][vi], vi === 0 ? 24 : 20, 1.2, (x, z) => { const g = makeMenhirs(vi); g.position.set(x, 0, z); g.rotation.y = Math.PI + 0.75; world.add(g); }]),
    ...[0, 1].map(vi => ['Constructions', ['Moulin de pierre', 'Moulin blanc à voiles'][vi], 22, 4, (x, z, cell) => { const g = makeWindmill(vi); g.position.set(x, 0, z); g.rotation.y = Math.PI + 0.75; world.add(g); cell.house = homeFromMark({ x, z, y: 0, ry: g.rotation.y }, g, 'assets'); mills.push({ o: g.userData.sails, ck: 'assets' }); }]),
    ...[0, 1].map(vi => ['Constructions', ['Feu de camp', 'Feu de camp et bouilloire'][vi], 9, 0.4, (x, z) => { const g = makeCampfire(vi); g.position.set(x, 0, z); g.rotation.y = Math.PI + 0.75; world.add(g); addSmoke(g); fires.push({ o: g.userData.flame, ck: 'assets', ph: x }); }]),
    ...[0, 1].map(vi => ['Constructions', ['Cairn', 'Cairn et drapeaux'][vi], 12, 1, (x, z) => { const g = makeCairn(vi); g.position.set(x, 0, z); g.rotation.y = Math.PI + 0.75; world.add(g); }]),
    // 2e série : cabane dans les arbres, refuge, moulin à eau, ferme, rucher, cabane sur pilotis, épave, pisé, pagode, yourte
    ...[
      ['Cabane dans les arbres', makeTreehouse, 24, 4.6], ['Refuge de montagne', makeRefuge, 17, 1.6], ['Moulin à eau', makeWaterMill, 22, 2.2], ['Ferme', makeFarm, 28, 2.0],
      ['Rucher', makeApiary, 12, 0.7], ['Épave', makeWreck, 19, 0.8], ['Maison en pisé', makeAdobe, 18, 1.8], ['Pagode', makePagoda, 26, 3.0], ['Yourte', makeYurt, 15, 1.4],
    ].map(([name, mk, dist, lookY]) => ['Constructions', name, dist, lookY, (x, z, cell) => { const g = mk(0); g.position.set(x, 0, z); g.rotation.y = Math.PI + 0.75 + (mk === makeWaterMill ? 1.3 : 0); world.add(g); if (g.userData.home) cell.house = homeFromMark({ x, z, y: 0, ry: g.rotation.y }, g, 'assets'); if (g.userData.chimney) addSmoke(g); if (g.userData.anim) markAnims.push({ f: g.userData.anim, ck: 'assets' }); }]),   // la roue du moulin face à la caméra
    ['Constructions', 'Pont de cordes', 26, 1.4, (x, z) => { const g = makeRopeBridge(0, 13, 0, 0.8, 2.6); g.position.set(x, 2.6, z); g.rotation.y = Math.PI / 2 + 0.5; world.add(g); markAnims.push({ f: g.userData.anim, ck: 'assets' }); }],
    ...[0, 1].map(vi => ['Constructions', ['Observatoire', 'Observatoire du désert'][vi], 20, 2.6, (x, z) => { const g = makeObservatory(vi); g.position.set(x, 0, z); g.rotation.y = Math.PI + 0.75; world.add(g); markAnims.push({ f: g.userData.anim, ck: 'assets' }); }]),
    ['Constructions', 'Cabane de pêcheur', 24, -0.4, (x, z, cell) => { const x0 = x - 7.2, g = makeStiltHut(0, zl => hAssets(x0 + zl, z) - WL); g.position.set(x0, WL, z); g.rotation.y = Math.PI / 2; world.add(g); cell.house = homeFromMark({ x: x0, z, y: WL, ry: Math.PI / 2 }, g, 'assets'); markAnims.push({ f: g.userData.anim, ck: 'assets' }); }, true],
    ['Arbres', 'Mélèze', 14, 3.5, (x, z) => one(makeFir(false, true), x, z)],
    ...[['Coraux branchus', z0 => [P.reef.branch[0], P.reef.branch[1]]], ['Coraux cerveaux', () => [P.reef.brain]], ['Gorgones', () => [P.reef.fan[0], P.reef.fan[1]]], ['Éponges tubulaires', () => [P.reef.tube]]].map(([nm, geos]) =>
      ['Fonds marins', nm, 5.5, 0.3, (x, z) => geos().forEach((geo, gi) => instanced(geo, M.coral, scatter(5, 1.3, (a, b) => ({ x: x + a + gi * 0.6 - 0.3, z: z + b, y: 0, s: R(0.8, 1.4), ry: R(0, 6.28), rx: nm === 'Gorgones' ? R(-0.1, 0.1) : 0, c: CORAL_C[rnd() * CORAL_C.length | 0].clone() })), { cast: true }))]),
    ['Fonds marins', 'Algues (laminaires)', 6, 0.6, (x, z) => instanced(P.reef.kelp, M.algae, scatter(5, 1.2, (a, b) => ({ x: x + a, z: z + b, y: 0, s: R(0.9, 1.2), ry: R(0, 6.28), c: W1() })), { cast: true })],
    ['Fonds marins', 'Herbier', 4.5, 0.15, (x, z) => instanced(P.reef.grass, M.algae, scatter(40, 1.6, (a, b) => ({ x: x + a, z: z + b, y: 0, s: R(0.8, 1.3), sy: R(0.7, 1.4), ry: R(0, 6.28), c: W1() })), { cast: false })],
    ['Fonds marins', 'Étoiles de mer & oursins', 3.2, 0.05, (x, z) => { instanced(P.reef.star, M.coral, scatter(6, 0.9, (a, b) => ({ x: x + a - 0.4, z: z + b, y: 0.005, s: R(0.9, 1.3), ry: R(0, 6.28), c: col(['#e8643a', '#d8443a', '#f0a040', '#9a5ac8'][rnd() * 4 | 0]) }))); instanced(P.reef.urchin, M.coral, scatter(5, 0.7, (a, b) => ({ x: x + a + 0.6, z: z + b, y: 0, s: 1, ry: R(0, 6.28), c: col('#3a2440') }))); }],
    ['Fonds marins', 'Banc de poissons', 5, 0.8, (x, z) => { const im = new THREE.InstancedMesh(P.reef.fish, M.coral, 12), c = col('#ffd34a'); for (let i = 0; i < 12; i++) im.setColorAt(i, c.clone().multiplyScalar(R(0.85, 1.1))); im.frustumCulled = false; world.add(im); fishSchools.push({ im, n: 12, x, z, y: 0.7, r: 1.4, sp: 0.6 }); }],
    ['Fonds marins', 'Récif sous l’eau', 15, -3.4, (x, z) => {
      const kinds = [[P.reef.branch[0], 9], [P.reef.branch[1], 9], [P.reef.brain, 7], [P.reef.fan[0], 5], [P.reef.tube, 6], [P.reef.star, 5], [P.reef.urchin, 4]];
      for (const [geo, n] of kinds) instanced(geo, M.coral, scatter(n, 5.2, (a, b) => ({ x: x + a, z: z + b, y: hAssets(x + a, z + b) - 0.03, s: R(0.8, 1.4), ry: R(0, 6.28), c: geo === P.reef.urchin ? col('#3a2440') : CORAL_C[rnd() * CORAL_C.length | 0].clone() })), { cast: false });
      instanced(P.reef.kelp, M.algae, scatter(8, 5.5, (a, b) => ({ x: x + a, z: z + b, y: hAssets(x + a, z + b), s: 1, ry: R(0, 6.28), c: W1() })), { cast: false });
      const im = new THREE.InstancedMesh(P.reef.fish, M.coral, 10), fc = col('#4ad0ff'); for (let i = 0; i < 10; i++) im.setColorAt(i, fc.clone().multiplyScalar(R(0.85, 1.1))); im.frustumCulled = false; world.add(im); fishSchools.push({ im, n: 10, x, z, y: WL - 0.6, r: 2.2, sp: 0.5 });
    }, true],
    ...Object.keys(ACTS).map(kind => ['Activités', ACTS[kind], kind === 'ricochets' ? 9 : 6.5, 0.5, (x, z, cell) => {
      const water = kind === 'ricochets', ax = water ? x - 7.6 : x, ay = water ? hAssets(x - 7.6, z) : 0;
      const ch = makeCharacter('voyageur'), actor = new THREE.Group(); actor.add(ch.group); actor.userData.char = ch; actor.position.set(ax, ay, z); world.add(actor);
      const a = buildActivity(kind, water ? { water: { dx: 1, dz: 0, d: 3.2 } } : {}, actor);
      a.face = water ? faceAngle(1, 0) : Math.PI + 0.35; actor.rotation.y = a.face; a.t = 1; a.goto = null;
      if (kind === 'abri') one(makeOak(false), ax + Math.sin(a.face) * 0.42, z + Math.cos(a.face) * 0.42);   // le tronc dans le dos
      Object.assign(cell, { act: a, actor, actChar: ch, wy: WL - ay }); if (water) Object.assign(cell, { tx: ax + 2.2, ty: ay, tz: z });
    }, kind === 'ricochets']),
    ...Object.keys(FAUNA).map(id => {
      const sp = FAUNA[id], k = sp.kind || 'quad';
      const big = { giraffe: 12, elephant: 12, camel: 10, cow: 8, deer: 8, zebra: 8, dolphin: 12, moose: 10, horse: 9, reindeer: 8, pony: 7, eagle: 7, vulture: 7, ray: 6, seal: 6, swan: 6, crane: 6, monkey: 6.5 }[id]
        || ({ butterfly: 3, crab: 2.5, frog: 2.5, squirrel: 3, rabbit: 3, marmot: 3, morpho: 3, lizard: 2.2, dragonfly: 2.4, fennec: 3, crow: 3, kingfisher: 3.2, kestrel: 4, fish: 4.5, bat: 4, egret: 4.5, turtle: 5 }[id] || 6);
      const wet = ['duck', 'heron', 'dolphin', 'swan', 'fish', 'egret', 'kingfisher', 'turtle', 'ray', 'dragonfly'].includes(id);
      const air = k === 'soar' || k === 'bat';
      const grp = sp.grp || ({ gull: 'Oiseaux', parrot: 'Oiseaux', heron: 'Oiseaux', duck: 'Oiseaux', dolphin: 'Animaux aquatiques', crab: 'Animaux aquatiques', frog: 'Animaux aquatiques', butterfly: 'Petites bêtes' }[id] || 'Mammifères');
      const lookY = id === 'giraffe' ? 2 : id === 'dolphin' ? -3 : air ? 1.7 : id === 'monkey' ? 1.4 : id === 'moose' ? 1.1 : id === 'crane' || id === 'stork' ? 0.75 : id === 'morpho' ? 0.9 : wet ? -3.4 : big > 6 ? 0.8 : 0.2;
      return [grp, sp.name, big, lookY, (x, z, cell) => {
        const n = { butterfly: 3, morpho: 3, bat: 3, fish: 2, vulture: 2 }[id] || 1; cell.animals = [];
        const shore = ['heron', 'egret', 'kingfisher', 'dragonfly'].includes(id);   // au bord de la mare
        for (let i = 0; i < n; i++) {
          const ax = x + (n > 1 && !air ? R(-0.6, 0.6) : 0) + (shore ? (id === 'dragonfly' ? 5.6 : id === 'kingfisher' ? 5.2 : 4.8) : 0), az = z + (n > 1 && !air ? R(-0.6, 0.6) : 0);
          if (shore) Object.assign(cell, { tx: ax - (id === 'kingfisher' ? 0.8 : 0), ty: WL + (id === 'kingfisher' ? 0.6 : 0.4), tz: az });
          const extra = { leash: id === 'giraffe' || id === 'elephant' || id === 'moose' ? 5 : 3, drad: 2.5, slot: i };
          if (id === 'kingfisher') Object.assign(extra, { py: WL + 0.92, fixDir: Math.PI / 2, ddist: 1.6 });
          const a = spawnAnimal(id, ax, az, world, i, extra);
          if (id === 'squirrel') { a.tree = { x, z, r: 0.27, s: 0.5 }; a.maxClimb = 1.05; const st = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 1.3, 7).translate(0, 0.65, 0), fMat('#5e4632')); st.position.set(x, 0, z); st.castShadow = true; world.add(st); }   // souche
          if (id === 'monkey') {   // deux troncs coupés avec une branche : il saute de l'un à l'autre
            const perches = [-1, 1].map(sx => { const px = x + sx * 1.5, h = sx < 0 ? 1.3 : 1.7, st = new THREE.Group(), M = fMat('#5e4632'); st.add(Object.assign(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, h + 0.2, 7).translate(0, (h + 0.2) / 2, 0), M), { castShadow: true })); st.add(Object.assign(new THREE.Mesh(cylBetween(V(0, h - 0.2, 0), V(-sx * 0.55, h + 0.02, 0.15), 0.07, 0.05, col('#ffffff'), 5), M), { castShadow: true })); st.position.set(px, 0, z); world.add(st); return { x: px - sx * 0.45, z: z + 0.12, y: h + 0.02, tx: px, tz: z }; });
            Object.assign(a, { perches, cur: perches[0] });
          }
          if (sp.kind === 'bird') { a.fly = sp.perch || id === 'gull' ? 0 : 1; a.alt = 1.6; a.rad = 1.8; }
          if (air) { a.alt = 1.4; a.rad = id === 'vulture' ? 1.8 + i * 0.8 : 2; a.base = 0; a.balt = 1.4; a.drad = 1.3; }
          if (wet && !shore) a.y = WL;
          if (id === 'dolphin') { a.surf = true; a.t = 1; }
          if (k === 'swim') a.surf = true;
          if (id === 'fish') a.lr = 2.2;
          cell.animals.push(a);
        }
      }, wet];
    }),
    ...CHARS.map(ch => ['Personnages', ch.name, 4.2, 0.62, (x, z, cell) => { const c = makeCharacter(ch.id); c.group.position.set(x, 0, z); c.group.rotation.y = Math.PI + 0.35; world.add(c.group); cell.char = c; }]),
  ];
  // grille de cases dans le monde (espacées pour que les ombres ne se mélangent pas)
  cells = L.map(([cat, name, dist, lookY, build, pond, isPlayer], i) => ({ cat, name, dist, lookY, build, pond: !!pond, player: !!isPlayer, x: -100 + (i % 8) * 28, z: (Math.floor(i / 8) - (Math.ceil(L.length / 8) - 1) / 2) * 34, yaw: 0.35 + R(-0.3, 0.3) }));
  cells.forEach(c => { c.yaw0 = c.yaw; });
  // sol (assez grand pour toutes les cases)
  const SIZE = Math.max(340, Math.ceil(L.length / 8) * 34 + 120), HALF = SIZE / 2;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, 260, 260); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position; for (let i = 0; i < pos.count; i++) pos.setY(i, hAssets(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const gc = document.createElement('canvas'); gc.width = gc.height = 512; const gg = gc.getContext('2d'), im = gg.createImageData(512, 512);
  for (let j = 0; j < 512; j++) for (let i = 0; i < 512; i++) {
    const x = i / 512 * SIZE - HALF, z = j / 512 * SIZE - HALF, n = fbm(x * 0.08, z * 0.08, 3), k = (j * 512 + i) * 4;
    const wet = smooth(WL + 0.5, WL + 0.02, hAssets(x, z));
    im.data[k] = lerp(lerp(78, 112, clamp(0.5 + n)), 50, wet); im.data[k + 1] = lerp(lerp(126, 158, clamp(0.5 + n)), 62, wet); im.data[k + 2] = lerp(lerp(48, 62, clamp(0.5 + n)), 46, wet); im.data[k + 3] = 255;
  }
  gg.putImageData(im, 0, 0);
  const tex = new THREE.CanvasTexture(gc); tex.colorSpace = THREE.SRGBColorSpace;
  const mk = document.createElement('canvas'); mk.width = mk.height = 4; mk.getContext('2d').fillRect(0, 0, 4, 4);
  const mask = new THREE.CanvasTexture(mk); mask.flipY = false;
  ground = new THREE.Mesh(geo, patch(new THREE.MeshLambertMaterial({ map: tex }), { ground: { mask, detail: groundDetail, mo: new THREE.Vector3(-HALF, -HALF, SIZE) } }));
  ground.receiveShadow = true; world.add(ground);
  // eau
  const WR = 512, data = new Uint8Array(WR * WR * 4);
  for (let j = 0; j < WR; j++) for (let i = 0; i < WR; i++) { const d = WL - hAssets((i + 0.5) / WR * SIZE - HALF, (j + 0.5) / WR * SIZE - HALF), k = (j * WR + i) * 4; data[k] = clamp((d + 0.5) / 9) * 255; data[k + 3] = 255; }
  if (U.tWDepth.value) U.tWDepth.value.dispose();
  const wt = new THREE.DataTexture(data, WR, WR); wt.magFilter = wt.minFilter = THREE.LinearFilter; wt.needsUpdate = true; U.tWDepth.value = wt; U.uWO.value.set(-HALF, -HALF, SIZE);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2), M.water); water.position.y = WL; water.receiveShadow = true; world.add(water);
  cells.forEach(c => c.build(c.x, c.z, c));
  player.position.set(9999, 0, 9999);
  motes.visible = false;
  // cartes HTML
  const gal = document.getElementById('gallery'); gal.innerHTML = '';
  // barre de navigation entre catégories
  const nav = document.createElement('nav'); nav.id = 'catnav'; gal.appendChild(nav);
  try { nav.classList.toggle('shut', localStorage.getItem('lisiere.catShut') === '1'); } catch (e) {}
  nav.addEventListener('click', e => { if (e.target !== nav || e.offsetY > 26) return; nav.classList.toggle('shut'); try { localStorage.setItem('lisiere.catShut', nav.classList.contains('shut') ? '1' : '0'); } catch (er) {} });
  const counts = {}; cells.forEach(c => { counts[c.cat] = (counts[c.cat] || 0) + 1; });
  const heads = [];
  let lastCat = '';
  const catOrder = [...new Set(cells.map(c => c.cat))];
  const order = cells.map((c, i) => i).sort((a, b) => catOrder.indexOf(cells[a].cat) - catOrder.indexOf(cells[b].cat) || a - b);
  order.forEach(i => { const c = cells[i];
    if (c.cat !== lastCat) {
      lastCat = c.cat; const h = document.createElement('h2'); h.textContent = c.cat;
      const n = document.createElement('small'); n.textContent = counts[c.cat]; h.appendChild(n); gal.appendChild(h);
      const b = document.createElement('button'); b.type = 'button'; b.textContent = c.cat;
      const bi = document.createElement('i'); bi.textContent = counts[c.cat]; b.appendChild(bi);
      b.onclick = () => { releaseCard(); h.scrollIntoView({ behavior: 'smooth', block: 'start' }); setNav(heads.findIndex(x => x.h === h)); };
      nav.appendChild(b); heads.push({ h, b });
    }
    const card = document.createElement('figure'); card.className = 'card';
    const cv = document.createElement('canvas'); cv.width = CW; cv.height = CHh; c.ctx = cv.getContext('2d');
    const cap = document.createElement('figcaption'); cap.textContent = c.name;
    card.append(cv, cap); gal.appendChild(card);
    if (c.house) {   // chalets et cabanes : voir l'intérieur (toit et murs côté caméra effacés)
      const ib = document.createElement('button'); ib.type = 'button'; ib.className = 'inbtn'; ib.textContent = 'Intérieur'; card.appendChild(ib);
      ib.onclick = e => { e.stopPropagation(); c.inside = !c.inside; ib.classList.toggle('on', c.inside); if (c.inside) { buildInterior(c.house); c.pitch = Math.max(c.pitch ?? defPitch(c), 0.95); c.zoom = Math.min(c.zoom || 1, 0.8); } if (!dirty.includes(i)) dirty.unshift(i); };
      ib.onpointerdown = e => e.stopPropagation();
    }
    card.onpointerenter = e => { if (e.pointerType === 'mouse') hovered = i; };
    card.onpointerleave = e => { if (e.pointerType === 'mouse' && hovered === i) hovered = -1; };
    orbitCard(cv, card, c, i);
  });
  let navOn = -1;
  const setNav = k => {
    if (k === navOn || k < 0) return; navOn = k;
    heads.forEach((x, j) => x.b.classList.toggle('on', j === k));
    const b = heads[k].b;
    if (nav.scrollWidth > nav.clientWidth + 1) nav.scrollTo({ left: b.offsetLeft - (nav.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });
    else if (nav.scrollHeight > nav.clientHeight + 1) nav.scrollTo({ top: b.offsetTop - (nav.clientHeight - b.offsetHeight) / 2, behavior: 'smooth' });
  };
  // grand écran : la liste se place juste sous le panneau des paramètres (qui change de taille quand on le déplie)
  const ui = $('ui'), place = () => { document.body.style.setProperty('--navtop', (ui.getBoundingClientRect().bottom + 8) + 'px'); };
  place(); if (window.ResizeObserver && !buildAssets.ro) { buildAssets.ro = new ResizeObserver(place); buildAssets.ro.observe(ui); }
  const spy = () => {
    const mobile = innerWidth <= 700, lim = mobile ? innerHeight * 0.35 : 120;
    let k = 0; heads.forEach((x, j) => { if (x.h.getBoundingClientRect().top <= lim) k = j; });
    const sc = document.scrollingElement, bd = document.body;
    const atEnd = [sc, bd].some(el => el.scrollHeight > el.clientHeight + 4 && el.scrollTop + el.clientHeight >= el.scrollHeight - 4);
    setNav(atEnd ? heads.length - 1 : k);
  };
  if (!buildAssets.spy) { buildAssets.spy = true; document.addEventListener('scroll', () => buildAssets.onScroll?.(), { capture: true, passive: true }); addEventListener('resize', () => buildAssets.onScroll?.()); }
  buildAssets.onScroll = spy; spy();
  dirty = order.slice();
}
// aperçu : cliquer active la vignette, glisser tourne la caméra (gauche/droite) et l'incline (haut/bas),
// molette ou pincement = zoom, double-clic = vue d'origine. Une vignette manipulée ne tourne plus toute seule.
let activeCard = null;
const releaseCard = () => { if (activeCard) { activeCard.classList.remove('active'); activeCard = null; } };
// toucher ailleurs que sur la vignette active la relâche (sinon le contour restait affiché sur mobile)
document.addEventListener('pointerdown', e => { if (activeCard && !activeCard.contains(e.target) && !e.target.closest?.('#ui')) releaseCard(); }, true);
function orbitCard(cv, card, c, i) {
  const ptrs = new Map(); let pinch = 0;
  const redraw = () => { if (!dirty.includes(i)) dirty.unshift(i); };
  cv.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' && activeCard !== card) { if (activeCard) activeCard.classList.remove('active'); activeCard = card; card.classList.add('active'); return; }   // toucher : un premier tap active la vignette
    if (activeCard && activeCard !== card) activeCard.classList.remove('active');
    activeCard = card; card.classList.add('active');
    cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); e.preventDefault();
  });
  cv.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()], d0 = Math.hypot(a.x - b.x, a.y - b.y); p.x = e.clientX; p.y = e.clientY;
      const [a2, b2] = [...ptrs.values()], d1 = Math.hypot(a2.x - b2.x, a2.y - b2.y);
      if (d0 > 0) c.zoom = clamp((c.zoom || 1) * d0 / d1, 0.35, 2.5);
    } else {
      c.yaw -= (e.clientX - p.x) * 0.012; c.pitch = clamp((c.pitch ?? defPitch(c)) + (e.clientY - p.y) * 0.008, 0.05, 1.45);
      p.x = e.clientX; p.y = e.clientY;
    }
    c.manual = true; redraw();
  });
  const up = e => { ptrs.delete(e.pointerId); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { if (activeCard !== card) return; e.preventDefault(); c.zoom = clamp((c.zoom || 1) * Math.exp(e.deltaY * 0.0015), 0.35, 2.5); c.manual = true; redraw(); }, { passive: false });
  cv.addEventListener('dblclick', () => { c.yaw = c.yaw0; c.pitch = null; c.zoom = 1; c.manual = false; redraw(); });
}
const defPitch = c => /^Chalet/.test(c.name) ? 0.55 : 0.85;   // les chalets un peu plus rasants ; le reste des constructions comme avant
function renderCell(i, t) {
  const c = cells[i];
  camTarget.set(c.tx ?? c.x, c.ty ?? c.lookY, c.tz ?? c.z); camDist = c.dist * (c.zoom || 1); camYaw = c.yaw; camPitch = c.pitch ?? defPitch(c);
  player.visible = false;
  if (c.char) { c.char.anim(t, t * 3); if (c.char.gait) c.char.gait(t * 9, hovered === i ? 1 : 0); }
  if (c.animals) { const dt = Math.min(0.1, t - (c.lta ?? t)); c.lta = t; const far = { x: 1e6, z: 1e6 }; for (const a of c.animals) { updateAnimal(a, dt, t, 0, 0, far); a.m.g.visible = true; } }
  if (c.act) { const dt = Math.min(0.1, t - (c.lt ?? t)); c.lt = t; c.act.t += dt; c.actChar.anim(t, 0); if (c.actChar.gait) c.actChar.gait(0, 0); animateActivity(dt, c.act, c.actor, c.wy); }
  homeLight.intensity = 0;
  if (c.house) {   // intérieur : vue en coupe depuis la caméra de la vignette, lampe allumée
    const h = c.house, cp = Math.cos(camPitch), on = !!c.inside;
    setHouseView(h, on, camTarget.x + Math.sin(camYaw) * cp * camDist, camTarget.z + Math.cos(camYaw) * cp * camDist);
    if (on) { const [x, z] = homeWorld(h, h.L.table.x + 0.12, h.L.table.z - 0.05); homeLight.position.set(x, h.y + h.u.B + 1.35, z); homeLight.intensity = 2.4 + clamp(winMat.emissiveIntensity / 1.2) * 5; }
  }
  const p = withWeather(withDay(cur));
  forceShadow = true;
  renderView({ ...p, reveal: 0, tilt: p.tilt * 0.4, rays: (p.rays || 0) * 0.25, motes: { ...p.motes, amount: 0 } }, 0, 0, CW, CHh, t);
  forceShadow = false;
  c.ctx.drawImage(renderer.domElement, 0, 0, CW, CHh);
}
function assetsFrame(dt, t) {
  if (hovered >= 0) { if (!cells[hovered].manual) cells[hovered].yaw += dt * 0.5; renderCell(hovered, t); }
  for (let k = 0; k < 3 && dirty.length; k++) renderCell(dirty.shift(), t);
  if (!dirty.length && (cycle.on && cycle.run)) dirty = cells.map((c, i) => i);
}
if (ASSETS) {
  renderer.setPixelRatio(1); renderer.setSize(CW, CHh, false);
  canvas.style.display = 'none';
  setTimeout(() => { buildAssets(seed); $('loading').style.display = 'none'; }, 30);
  // toute modification du style redessine la galerie
  ['input', 'click', 'change'].forEach(ev => $('ui').addEventListener(ev, () => { dirty = cells.map((c, i) => i); }));
  $('world').onclick = () => { seed = (Math.random() * 1e6) | 0; buildAssets(seed); };
} else setTimeout(() => { initWorld(seed); restorePlace(); }, 30);
let last = performance.now(), fpsAcc = 0, fpsN = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = now / 1000; frameNo++;
  if (cycle.on && cycle.real) { cycle.hour = realHour(); syncDay(); }
  else if (cycle.on && cycle.run) { cycle.hour = (cycle.hour + dt * 24 / (cycle.minutes * 60)) % 24; syncDay(); }
  U.uTime.value = t;
  if (!ASSETS && !worldRoot) { requestAnimationFrame(frame); return; }
  if (!ASSETS) {
    if (!worldReady) {   // arrivée (départ, téléportation) : on génère d'abord les tronçons autour du joueur
      $('loading').style.display = 'grid';
      streamWorld(120);
      const px = player.position.x, pz = player.position.z;
      let ok = true; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (!chunkReadyAt(px + i * CHK, pz + j * CHK)) ok = false;
      if (ok) { worldReady = true; $('loading').style.display = 'none'; player.position.y = height(px, pz); camTarget.copy(player.position); }
      requestAnimationFrame(frame); return;
    }
    if (!CAVE.active) { streamWorld(6); updateFarHole(); updateWater(); updateFarGround(); updateImpostors(); }   // sous terre : le dehors est en pause
  }
  updateWeather(dt, t);
  updateSmoke(t, winMat.emissiveIntensity > 0.6); updateBoats(t); updateMarks(t, dt); updateFish(t);
  if (ASSETS) { assetsFrame(dt, t); requestAnimationFrame(frame); return; }
  updatePlayer(dt);
  updateCave(dt);
  updateSteps(dt);
  updateLantern(dt, t);
  updateSound(dt);
  if (!CAVE.active) updateFauna(dt, t);
  updateEdgeFx(dt, t);
  drawMinimap(now);
  const W = innerWidth, H = innerHeight;
  if (planche) {
    const cw = W / 3, ch = H / 2;
    PRESETS.forEach((p, i) => renderView(withWeather(withDay(p)), (i % 3) * cw, H - (Math.floor(i / 3) + 1) * ch, cw, ch, t));
  } else renderView(withWeather(withDay(cur)), 0, 0, W, H, t);
  fpsAcc += dt; fpsN++;
  adaptQuality(now); savePlace();
  if (fpsAcc > 0.5) { $('fps').textContent = `${Math.round(fpsN / fpsAcc)} fps · graine ${seed}${Q.mode === 'auto' && Q.level ? ' · qualité −' + Q.level : ''}`; fpsAcc = fpsN = 0; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ── échantillons de sol pour la page assets : carte de couleur peinte + masque (R gravier, G litière, B humide) + bord irrégulier
const GROUND_TYPES = (() => {
  const blot = (g, N, cols, n, r0, r1, a = 1) => { for (let i = 0; i < n; i++) { g.globalAlpha = a * (0.25 + rnd() * 0.5); g.fillStyle = cols[rnd() * cols.length | 0]; g.beginPath(); g.ellipse(rnd() * N, rnd() * N, r0 + rnd() * (r1 - r0), r0 + rnd() * (r1 - r0), rnd() * 3, 0, 7); g.fill(); } g.globalAlpha = 1; };
  const strokes = (g, N, cols, n, len, w, ang = -1.9, spread = 1.4) => { g.lineCap = 'round'; for (let i = 0; i < n; i++) { const x = rnd() * N, y = rnd() * N, a = ang + (rnd() - 0.5) * spread, l = len * (0.5 + rnd()); g.strokeStyle = cols[rnd() * cols.length | 0]; g.lineWidth = w * (0.6 + rnd() * 0.8); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } };
  const pebbles = (g, N, cols, n, r0, r1) => { for (let i = 0; i < n; i++) { const x = rnd() * N, y = rnd() * N, r = r0 + rnd() * rnd() * (r1 - r0); g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x + r * 0.25, y + r * 0.3, r, r * 0.75, 0, 0, 7); g.fill(); g.fillStyle = cols[rnd() * cols.length | 0]; g.beginPath(); g.ellipse(x, y, r, r * (0.6 + rnd() * 0.3), rnd() * 3, 0, 7); g.fill(); } };
  const leaves = (g, N, cols, n, L) => { for (let i = 0; i < n; i++) { const x = rnd() * N, y = rnd() * N, l = L * (0.6 + rnd() * 0.8), a = rnd() * 6.28; g.fillStyle = cols[rnd() * cols.length | 0]; g.beginPath(); g.ellipse(x, y, l, l * 0.42, a, 0, 7); g.fill(); } };
  const waves = (g, N, col, gap, amp, w) => { g.strokeStyle = col; g.lineWidth = w; for (let y = -gap; y < N + gap; y += gap * (0.8 + rnd() * 0.4)) { g.beginPath(); for (let x = 0; x <= N; x += 4) { const yy = y + Math.sin(x * 0.05 + y) * amp + Math.sin(x * 0.13) * amp * 0.4; x ? g.lineTo(x, yy) : g.moveTo(x, yy); } g.stroke(); } };
  const cracks = (g, N, col, n) => { g.strokeStyle = col; g.lineWidth = 1.2; for (let i = 0; i < n; i++) { let x = rnd() * N, y = rnd() * N; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (rnd() - 0.5) * 28; y += (rnd() - 0.5) * 28; g.lineTo(x, y); } g.stroke(); } };
  return [
    { name: 'Herbe de prairie', base: '#6f9a3c', paint: (g, N) => { blot(g, N, ['#86ad48', '#5a8a32', '#9ab854'], 90, 6, 22); strokes(g, N, ['#a8c860', '#4f7a2c'], 500, 7, 1.4); blot(g, N, ['#f4f0e0', '#f0d040', '#d85a8a'], 40, 1.2, 2.2); } },
    { name: 'Sous-bois', base: '#4e5a2c', paint: (g, N) => { blot(g, N, ['#3f4a24', '#5e6a34', '#6a5a38'], 80, 8, 24); leaves(g, N, ['#6a5232', '#7a6a3a', '#4f5a2a'], 260, 4); strokes(g, N, ['#5f7a34'], 120, 6, 1.2); }, mask: [0, 0.6, 0.1] },
    { name: 'Litière d’automne', base: '#7a5a30', paint: (g, N) => { blot(g, N, ['#6a4a28', '#8a6a3a'], 60, 10, 26); leaves(g, N, ['#c8752e', '#9c4d22', '#e0a040', '#6a3c22', '#b8862f'], 520, 5); }, mask: [0, 1, 0] },
    { name: 'Aiguilles de pin', base: '#6a5034', paint: (g, N) => { blot(g, N, ['#5a4028', '#7a5e3a', '#4a5a3a'], 70, 8, 24); strokes(g, N, ['#8a6a40', '#a07a48', '#5a4630'], 900, 5, 0.9, 0, 6.28); pebbles(g, N, ['#7a5a38'], 8, 3, 5); }, mask: [0, 0.5, 0] },
    { name: 'Sable de plage', base: '#e2cc98', paint: (g, N) => { blot(g, N, ['#ead6a6', '#d6bc86', '#f0e0b4'], 90, 8, 26); waves(g, N, 'rgba(180,150,100,.25)', 18, 3, 1.5); pebbles(g, N, ['#f4ece0', '#e0b8a0'], 14, 1.5, 3); }, mask: [0.15, 0, 0.2] },
    { name: 'Dunes du désert', base: '#e0b874', paint: (g, N) => { blot(g, N, ['#e8c482', '#d4a462', '#f0d090'], 70, 12, 34); waves(g, N, 'rgba(160,110,50,.35)', 11, 4, 2); } },
    { name: 'Galets', base: '#9a948a', paint: (g, N) => { pebbles(g, N, ['#b8b2a6', '#8a847a', '#cfc8ba', '#a09080', '#7a7a80'], 420, 3, 11); }, mask: [1, 0, 0.15] },
    { name: 'Roche et éboulis', base: '#8a867c', paint: (g, N) => { blot(g, N, ['#7a766e', '#9e988c', '#6a665e'], 60, 14, 40); cracks(g, N, 'rgba(40,36,30,.5)', 30); pebbles(g, N, ['#a8a296', '#7c776e'], 120, 2, 7); }, mask: [0.7, 0, 0] },
    { name: 'Neige', base: '#eef2f6', paint: (g, N) => { blot(g, N, ['#ffffff', '#dfe6ee', '#cfd8e4'], 70, 10, 34); waves(g, N, 'rgba(170,190,215,.3)', 24, 6, 2); blot(g, N, ['#ffffff'], 60, 0.8, 1.6); } },
    { name: 'Vase de mangrove', base: '#4a4030', paint: (g, N) => { blot(g, N, ['#3e3426', '#5a5038', '#5e5a3a'], 90, 8, 26); blot(g, N, ['rgba(120,140,140,.6)'], 14, 6, 18); strokes(g, N, ['#2e281e'], 60, 12, 1.5, 0, 6.28); }, mask: [0, 0, 1] },
    { name: 'Tourbe du marais', base: '#4f5a30', paint: (g, N) => { blot(g, N, ['#45502a', '#5e6a38', '#3a3a24'], 80, 8, 26); blot(g, N, ['#6a7a8a'], 8, 8, 18, 0.6); strokes(g, N, ['#7a8a44', '#5a6a30'], 260, 8, 1.3); }, mask: [0, 0.3, 0.8] },
    { name: 'Argile des badlands', base: '#b8643e', paint: (g, N) => { for (let y = 0; y < N; y += 6 + rnd() * 10) { g.fillStyle = ['#c8744a', '#a85434', '#d89a6a', '#b0603c', '#e0b080'][rnd() * 5 | 0]; g.globalAlpha = 0.55; g.fillRect(0, y, N, 4 + rnd() * 8); } g.globalAlpha = 1; cracks(g, N, 'rgba(70,30,20,.45)', 26); pebbles(g, N, ['#9a5434'], 30, 1.5, 4); }, mask: [0.3, 0, 0] },
    { name: 'Herbe sèche de savane', base: '#b8a85a', paint: (g, N) => { blot(g, N, ['#c8b468', '#a8984e', '#c49a5a'], 80, 8, 24); strokes(g, N, ['#d8c47a', '#9a8a44', '#c8a860'], 700, 9, 1.3); } },
    { name: 'Lande de bruyère', base: '#5e5a3e', paint: (g, N) => { blot(g, N, ['#6a5a48', '#4f5a38', '#7a6a50'], 80, 8, 22); blot(g, N, ['#9a6a9a', '#b07ab0', '#7a4a7a'], 220, 2, 5); strokes(g, N, ['#7a8a4a'], 140, 6, 1.1); }, mask: [0.2, 0.2, 0] },
    { name: 'Terre du sentier', base: '#8a6e4a', paint: (g, N) => { blot(g, N, ['#9a7c54', '#7a6040', '#a8885e'], 80, 8, 26); pebbles(g, N, ['#b8a888', '#8a7a64', '#c8b898'], 90, 1.5, 4); strokes(g, N, ['rgba(90,70,45,.5)'], 30, 40, 3, 1.57, 0.2); }, mask: [0.55, 0, 0] },
  ];
})();
function groundSwatch(x, z, gt) {
  const N = 256, S = 6.4, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
  g.fillStyle = gt.base; g.fillRect(0, 0, N, N); gt.paint(g, N);
  // bord irrégulier : on efface hors d'une forme ronde bosselée (alphaTest)
  const lobes = Array.from({ length: 7 }, () => [rnd() * 6.28, 0.05 + rnd() * 0.06, 2 + (rnd() * 4 | 0)]);
  const R0 = (a) => N * (0.44 + lobes.reduce((s, [p, amp, f]) => s + Math.sin(a * f + p) * amp * 0.5, 0));
  g.globalCompositeOperation = 'destination-in'; g.beginPath(); for (let i = 0; i <= 64; i++) { const a = i / 64 * 6.283, r = R0(a); i ? g.lineTo(N / 2 + Math.cos(a) * r, N / 2 + Math.sin(a) * r) : g.moveTo(N / 2 + Math.cos(a) * r, N / 2 + Math.sin(a) * r); } g.fill(); g.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mc = document.createElement('canvas'); mc.width = mc.height = 4; const mg = mc.getContext('2d'), mk = gt.mask || [0, 0, 0];
  mg.fillStyle = `rgb(${mk[0] * 255 | 0},${mk[1] * 255 | 0},${mk[2] * 255 | 0})`; mg.fillRect(0, 0, 4, 4);
  const mask = new THREE.CanvasTexture(mc); mask.flipY = false;
  const geo = new THREE.PlaneGeometry(S, S, 32, 32); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position; for (let i = 0; i < pos.count; i++) pos.setY(i, hAssets(x + pos.getX(i), z + pos.getZ(i)) + 0.035);
  geo.computeVertexNormals();
  const mat = patch(new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5 }), { ground: { mask, detail: groundDetail, mo: new THREE.Vector3(x - S / 2, z - S / 2, S) } });
  const m = new THREE.Mesh(geo, mat); m.position.set(x, 0, z); m.receiveShadow = true; world.add(m);
}
