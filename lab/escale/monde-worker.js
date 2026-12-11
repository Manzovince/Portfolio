// Généré par tools/build.mjs : ne pas éditer.
// ──── 00-base.js
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let rnd = mulberry32(1937);
// ──── 00-base.js
const perm = new Uint8Array(512);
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
function ridged(x, y, o = 4) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * (1 - Math.abs(noise(x * f, y * f) * 1.6)); f *= 2.03; a *= 0.5; } return s; }
// ──── 00-base.js
const TAU = Math.PI * 2;
const segDist = (px, pz, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = clamp(((px - ax) * dx + (pz - az) * dz) / l2);
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
};
seedNoise(11);
// ──── 01-monde.js
const HN = 1024, HO = -512, HC = 1;        // grille : HN cases de HC m à partir de HO
const DEEP = -62;                           // fond du large
const WADE = -0.95;                         // plus profond : on nage
const HMAP = new Float32Array(HN * HN);     // hauteur du sol (0 = niveau moyen de la mer)
const ROCK = new Uint8Array(HN * HN);       // 0..255 : roche (sous l'eau surtout)
const POSI = new Uint8Array(HN * HN);       // 0..255 : herbier de posidonie
const PATH = new Uint8Array(HN * HN);       // 0..255 : sentier
const COVE = { x: 64, z: -112, r: 34 };     // la crique de départ (nord-est)
const ISLETS = [
  { id: 'phare', x: 305, z: -40, r: 24, h: 10, cliff: 1, rot: Math.PI },   // rot : l'îlot et tout ce qu'il porte pivotent autour de son centre
  { id: 'moine1', x: 57, z: 157, r: 9, h: 19, cliff: 1, peak: { e: 1.15, rot: 0.55, ax: -0.12, az: 0.05 } },   // les deux frères : pyramides de roche nue
  { id: 'moine2', x: 81, z: 172, r: 8.5, h: 15, cliff: 1, peak: { e: 1.45, rot: 0.55, ax: -0.3, az: -0.05 } },
  { id: 'sable', x: -352, z: -196, r: 30, h: 2.6, cliff: 0 },   // l'îlot de l'ermite, isolé au large (~400 m)
  { id: 'roc', x: -176, z: 146, r: 17, h: 7, cliff: 0.8 },
  { id: 'ecueil', x: 196, z: 112, r: 4, h: 1.2, cliff: 0.6 },
];
// calanques : bras de mer étroits creusés dans les falaises du sud (du large vers l'intérieur)
const CALANQUES = [
  { pts: [[-72, 150], [-66, 110], [-57, 78], [-61, 50], [-55, 34]], w: [24, 15, 10, 7, 4] },
  { pts: [[14, 150], [20, 112], [12, 82], [5, 62]], w: [20, 12, 8, 4] },
  { pts: [[122, 132], [110, 96], [97, 72], [90, 58]], w: [18, 11, 7, 4] },
];
const hIdx = (i, j) => j * HN + i;
function sampleGrid(A, x, z) {
  const fx = (x - HO) / HC - 0.5, fz = (z - HO) / HC - 0.5;
  let i = Math.floor(fx), j = Math.floor(fz); const tx = fx - i, tz = fz - j;
  if (i < 0 || j < 0 || i >= HN - 1 || j >= HN - 1) return null;
  const k = j * HN + i;
  return lerp(lerp(A[k], A[k + 1], tx), lerp(A[k + HN], A[k + HN + 1], tx), tz);
}
function maskAt(A, x, z) { const v = sampleGrid(A, x, z); return v === null ? 0 : v / 255; }
function normalAt(x, z, e = 0.6) {
  const hx = terrainH(x + e, z) - terrainH(x - e, z), hz = terrainH(x, z + e) - terrainH(x, z - e);
  return V(-hx, 2 * e, -hz).normalize();
}

// ── champ « terre » de l'île principale : > 0 sur la terre (≈ distance au rivage en mètres)
// distance (m) au bord d'un bras de calanque : négative dedans (de l'eau), le chenal serpente un peu
function calanqueCut(x, z) {
  let best = 1e9;
  const mx = x + noise(x * 0.03 + 7, z * 0.03) * 6;
  for (const c of CALANQUES) for (let s = 0; s < c.pts.length - 1; s++) {
    const [ax, az] = c.pts[s], [bx, bz] = c.pts[s + 1];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = clamp(((mx - ax) * dx + (z - az) * dz) / l2);
    const d = Math.hypot(mx - ax - dx * t, z - az - dz * t), w = lerp(c.w[s], c.w[s + 1], t) * (1 + 0.22 * noise(x * 0.07, z * 0.07));
    best = Math.min(best, d - w);
  }
  return best;
}
function islandField(x, z) {
  const wx = x + fbm(x * 0.006 + 3.1, z * 0.006 - 1.7, 3) * 38, wz = z + fbm(x * 0.006 - 5.3, z * 0.006 + 2.2, 3) * 38;
  const ex = wx / 172, ez = (wz + 8) / 112;
  let d = (1 - Math.sqrt(ex * ex + ez * ez)) * 120;
  d += fbm(x * 0.028, z * 0.028, 3) * 9;
  // crique de départ : une baie ronde ouverte vers le nord
  const cd = Math.hypot(x - COVE.x, (z - COVE.z) * 1.15);
  d = Math.min(d, (cd - COVE.r) * 1.2 + fbm(x * 0.05, z * 0.05, 2) * 4);
  d = Math.min(d, calanqueCut(x, z) * 1.1);
  return d;
}
// falaise (1) ou côte douce (0) : falaises au sud et à l'ouest, plages et criques au nord-est
function cliffAt(x, z) {
  let c = smooth(-30, 70, z * 0.9 - x * 0.35 + fbm(x * 0.01 + 9, z * 0.01, 2) * 60);
  c = Math.max(c, smooth(-90, -150, x) * 0.8);
  c *= smooth(COVE.r + 4, COVE.r + 40, Math.hypot(x - COVE.x, z - COVE.z));
  return clamp(c);
}
function islandH(x, z) {
  const d = islandField(x, z), cf = cliffAt(x, z);
  const n = fbm(x * 0.02 + 7, z * 0.02 - 3, 4), rg = ridged(x * 0.012, z * 0.012, 3);
  if (d > 0) {
    // massif calcaire : collines arrondies, crêtes, petit plateau
    const hill = 46 * Math.pow(smooth(0, 95, d), 1.15) * (0.55 + 0.5 * rg) + n * 4 * smooth(0, 20, d);
    const beach = Math.min(d * 0.09, 1.3) + smooth(6, 34, d) * 2.5;
    // falaise : le pied avance et recule (contreforts, couloirs), la paroi monte par ressauts séparés de vires
    const jag = cf * ((ridged(x * 0.05 + 3, z * 0.05 - 2, 3) - 0.55) * 10 + noise(x * 0.19, z * 0.19) * 2.4);
    const dc = d + jag, W = 2.2 + (1 - cf) * 4 + cf * 6;
    const u = clamp(dc / W), K = 3;
    const uu = u * K + noise(x * 0.08 + 1, z * 0.08) * 0.35, fl = Math.floor(uu);
    const stair = clamp((fl + smooth(0.62, 1, uu - fl)) / K);
    const prof = lerp(smooth(0, 1, u), stair, smooth(0.4, 0.8, cf));
    const top = 9 + 9 * rg + n * 4;
    let cliff = top * prof + smooth(4 + W, 26 + W, dc) * 4;
    // éboulis au pied : un cône de blocs adossé à la paroi
    const talus = cf * Math.max(0, 1 - Math.max(dc, 0) / 5) * (1.4 + 1.6 * (0.5 + 0.5 * noise(x * 0.23 + 4, z * 0.23))) * smooth(-2, 0.5, dc);
    cliff = Math.max(cliff, talus);
    return lerp(beach, cliff, cf) + hill;
  }
  const t = -d;
  const beachSea = -Math.min(t * 0.075, 2.2) - smooth(14, 80, t) * 9 - smooth(60, 140, t) * 6;
  let cliffSea = -(3.5 + t * 0.9) - smooth(0, 4, t) * 4;
  // sous l'eau : ici la paroi plonge, là un talus d'éboulis descend en pente (30–35°)
  const scree = smooth(-0.15, 0.25, noise(x * 0.03 + 5, z * 0.03 - 1));
  if (scree > 0) cliffSea = Math.max(cliffSea, lerp(-60, -0.9 - t * 0.62 + noise(x * 0.3, z * 0.3) * 1.2, scree));
  return lerp(beachSea, cliffSea, cf);
}
function isletH(it, x, z) {
  if (it.rot) { const c = Math.cos(it.rot), sn = Math.sin(it.rot), rx = x - it.x, rz = z - it.z; x = it.x + rx * c + rz * sn; z = it.z - rx * sn + rz * c; }   // forme lue dans le repère tourné
  const dx = x - it.x, dz = z - it.z, a = Math.atan2(dz, dx);
  const rr = it.r * (1 + 0.22 * noise(Math.cos(a) * 1.3 + it.x, Math.sin(a) * 1.3 + it.z) + 0.08 * noise(x * 0.15, z * 0.15));
  const d = Math.hypot(dx, dz) / rr;           // 1 = rivage
  if (it.peak) {   // piton pyramidal : faces raides et ravinées, sommet décentré, socle de roche découpé au ras de l'eau
    const P = it.peak, c = Math.cos(P.rot), sn = Math.sin(P.rot), lx = (dx * c + dz * sn) / P.e, lz = -dx * sn + dz * c;
    const wx = lx + fbm(x * 0.08 + 7, z * 0.08, 2) * it.r * 0.28, wz = lz + fbm(x * 0.08, z * 0.08 - 5, 2) * it.r * 0.28;   // flancs déformés : arêtes, épaules, creux
    const d2 = Math.hypot(lx, lz) / rr, dp = Math.hypot(wx - P.ax * it.r, wz - P.az * it.r) / (rr * 0.92);
    const sub = (ox, oz, rs, hs) => { const q = Math.max(0, 1 - Math.hypot(wx - ox * it.r, wz - oz * it.r) / (rr * rs)); return it.h * hs * Math.pow(q, 1.1); };
    const ang = Math.atan2(wz, wx), gully = 1 - 0.22 * Math.abs(noise(ang * 2.6 + it.x, dp * 2.2)) - 0.12 * Math.abs(noise(ang * 6 + it.z, dp * 4));   // ravines verticales
    let cone = Math.max(sub(P.ax, P.az, 0.92, 1), sub(P.ax + 0.45, P.az - 0.25, 0.6, 0.62), sub(P.ax - 0.3, P.az + 0.4, 0.55, 0.5), sub(P.ax + 0.15, P.az + 0.35, 0.5, 0.42)) * gully;
    cone = cone > 0.05 ? cone + fbm(x * 0.3, z * 0.3, 3) * 1.6 * Math.min(1, cone / 3) : -99;
    if (cone > 0) cone = Math.floor(cone / 1.6) * 1.6 + (cone % 1.6) * 0.45 + smooth(0, 1.6, cone % 1.6) * 0.7;   // gradins de strates
    const base = d2 < 1 ? 0.6 + Math.max(0, noise(x * 0.45 + 3, z * 0.45) * 1.4) * smooth(1, 0.7, d2) : -1;
    if (d2 < 1) return Math.max(cone, base);
    return Math.max(cone, -1.2 - (d2 - 1) * it.r * 1.1 - Math.max(0, d2 - 2.2) * it.r);
  }
  if (it.cliff > 0.5) {
    const top = it.h * (1 - 0.35 * smooth(0.2, 1, d)) + noise(x * 0.2, z * 0.2) * 1.2;
    if (d < 1) return lerp(top, 1.5, smooth(0.86, 1, d) * 0.3) ;
    return -5 - (d - 1) * it.r * 0.9 - Math.max(0, d - 2.5) * it.r;
  }
  // îlot bas : plage tout autour
  if (d < 1) return it.h * (1 - d * d) + 0.2 + noise(x * 0.1, z * 0.1) * 0.4;
  return 0.2 - (d - 1) * it.r * 0.35 - Math.max(0, d - 2.5) * it.r * 0.5;
}
function seaFloor(x, z) {
  // plateau entre −13 et −24 m, ondulé ; tombant vers le large
  const r = Math.hypot(x / 1.25, z);
  let f = -15 - fbm(x * 0.008, z * 0.008, 3) * 6;
  // le tombant descend par gradins : vires de sable entre des ressauts rocheux
  const dq = smooth(230, 360, r + fbm(x * 0.01, z * 0.01, 2) * 40) * 10 / 2.6 + noise(x * 0.04, z * 0.04) * 0.2, df = Math.floor(dq);
  f -= (df + smooth(0.6, 0.95, dq - df)) * 2.6;
  return Math.max(f, DEEP);
}
// ── les fonds de Calanquière : reliefs creusés dans le plateau (fixes, les mêmes quelle que soit la graine)
//  trous bleus (dolines effondrées), une fosse en canyon qui file vers le large, des failles, des marmites,
//  des aiguilles près du tombant. Les tunnels, la grotte et l'arche naturelle (surplombs) sont des volumes : 05c-grottes.js
const SEA_HOLES = [
  { x: -60, z: 240, r: 12, d: -39, name: 'le trou bleu' },
  { x: 210, z: -150, r: 8.5, d: -54, name: 'le petit trou bleu' },
  { x: -300, z: 62, r: 6.5, d: -23 },
];
const SEA_CANYON = { pts: [[112, 214], [140, 250], [176, 276], [206, 302], [240, 318], [290, 336]], w: [4, 6, 8, 9, 11, 13], f: [-16, -21, -26, -30, -35, -42], name: 'la fosse' };
const SEA_NEEDLES = [{ x: 262, z: 168, r: 6.5, top: -8 }, { x: 274, z: 184, r: 4.5, top: -13 }, { x: -282, z: 158, r: 7, top: -10 }, { x: 232, z: -200, r: 5.5, top: -11 }, { x: -150, z: 282, r: 6, top: -9.5 }];
// la cité engloutie (05d-cite.js) : une cuvette au sud, à −26 m, qu'on ne voit qu'en arrivant au bord ;
//  au fond, une butte rocheuse porte le temple (le soubassement du temple est aussi dans la grille : on s'y pose)
const CITY = { x: 30, z: 282, rx: 31, rz: 44, floor: -26, mound: { z: 27, hx: 13, hz: 15, h: 2.5 }, podium: { z: 27, hx: 6.9, hz: 10.7, h: 1.35 } };
function cityRelief(x, z, h) {
  const dx = x - CITY.x, dz = z - CITY.z, e = Math.hypot(dx / CITY.rx, (dz - 3) / CITY.rz);
  if (e > 1.45) return h;
  let f = CITY.floor + noise(x * 0.08, z * 0.08) * 0.35 + noise(x * 0.3 + 4, z * 0.3) * 0.08;
  const M = CITY.mound, mx = Math.max(0, Math.abs(dx) - M.hx), mz = Math.max(0, Math.abs(dz - M.z) - M.hz), md = Math.hypot(mx, mz);
  f += M.h * smooth(6, 0, md) + Math.max(0, noise(x * 0.15, z * 0.15)) * 0.8 * smooth(3, 0, md) * smooth(0, 3, Math.abs(dz - M.z) - 5);
  const Q = CITY.podium; if (Math.abs(dx) < Q.hx - 0.5 && Math.abs(dz - Q.z) < Q.hz - 0.5) f = CITY.floor + M.h + Q.h;
  // paroi de la cuvette : un talus rocheux, plus raide au nord (on y arrive par la porte, au fond d'un col)
  const gate = smooth(9, 3, Math.abs(dx)) * smooth(-10, -25, dz);
  return lerp(f, h, smooth(1, 1.4 + gate * 0.25, e));
}
// Neptune (05e-neptune.js) : au nord-ouest, le colosse se dresse au milieu d'une large cuvette de sable à −29 m
const NEPT = { x: -130, z: -250, r: 46, floor: -29.5 };
function neptRelief(x, z, h) {
  const dx = x - NEPT.x, dz = z - NEPT.z; if (Math.abs(dx) > NEPT.r * 1.6 || Math.abs(dz) > NEPT.r * 1.6) return h;
  const a = Math.atan2(dz, dx), e = Math.hypot(dx, dz) / (NEPT.r * (1 + 0.12 * noise(Math.cos(a) * 1.4 + 20, Math.sin(a) * 1.4)));
  const f = NEPT.floor + 0.5 * noise(x * 0.06, z * 0.06) + 0.15 * noise(x * 0.25 + 3, z * 0.25) + 3.5 * smooth(0.45, 1.05, e) ** 1.5;
  return Math.min(h, lerp(f, h, smooth(0.95, 1.5, e)));
}
// l'Abîme (sud-est, au bout de la fosse) : le plateau s'arrête net sur un grand tombant en trois gradins
//  (−38 → vire à −62 → vire à −95 → fond de sable vers −150), un amphithéâtre allongé vers le large ;
//  au milieu monte l'aiguille de l'Abîme, dont la tête est à −52 m
const ABYSS = { x: 398, z: 406, ang: Math.PI / 4, rx: 92, rz: 58, lip: -38, steps: [[1, -62], [0.78, -95], [0.56, -152]], needle: { x: 426, z: 434, r: 8, top: -52 }, name: 'l’Abîme' };
function abyssE(x, z) {
  const A = ABYSS, dx = x - A.x, dz = z - A.z, c = Math.cos(A.ang), s = Math.sin(A.ang), u = (dx * c + dz * s) / A.rx, v = (-dx * s + dz * c) / A.rz, a = Math.atan2(v, u);
  return Math.hypot(u, v) / (1 + 0.13 * noise(Math.cos(a) * 1.6 + 7, Math.sin(a) * 1.6) + 0.035 * noise(x * 0.12, z * 0.12));
}
// appliqué après le fondu avec le monde généré (l'Abîme est au bord de la grille) : relief, roche, pas d'herbier
const _abO = { rock: 0 };
function abyssCell(x, z, k, H, Rk, Po) {
  if (Math.abs(x - ABYSS.x) > 130 || Math.abs(z - ABYSS.z) > 130) return;
  _abO.rock = 0; const h = abyssRelief(x, z, H[k], _abO); if (h >= H[k]) return;
  H[k] = h; Rk[k] = Math.max(Rk[k], _abO.rock * 255); if (h < -32) Po[k] = 0;
}
function abyssRelief(x, z, h, o) {
  const A = ABYSS; if (Math.abs(x - A.x) > 130 || Math.abs(z - A.z) > 130) return h;
  const e = abyssE(x, z); if (e > 1.3) return h;
  let f = Math.min(h, A.lip) + noise(x * 0.15, z * 0.15) * 0.8, prev = Math.min(h, A.lip), rk = 0;
  for (const [e0, lv] of A.steps) {
    const ww = 0.045 + 0.02 * noise(x * 0.05 + e0 * 9, z * 0.05), k = smooth(e0, e0 - ww, e), sk = Math.floor(k * 4 + noise(x * 0.3, z * 0.3) * 0.25) / 4;   // paroi en ressauts
    f += (lv - prev) * lerp(k, sk, 0.5); rk = Math.max(rk, smooth(e0 + 0.02, e0 - ww * 0.3, e) * smooth(e0 - ww - 0.03, e0 - ww * 0.6, e)); prev = lv;
  }
  f -= 2.5 * smooth(0.78, 0.6, e) * (1 - smooth(0.56, 0.5, e));   // les vires penchent un peu vers le vide
  if (e < 0.5) f += 2 * (e / 0.5) ** 2 + noise(x * 0.06, z * 0.06) * 0.8;   // fond de sable, à peine en cuvette
  // l'aiguille : un piton en strates qui monte du fond jusqu'à −52 m
  { const N = ABYSS.needle, dx = x - N.x, dz = z - N.z, a = Math.atan2(dz, dx), d = Math.hypot(dx, dz) / (N.r * (1 + 0.22 * noise(Math.cos(a) * 2 + 5, Math.sin(a) * 2) + 0.08 * noise(x * 0.4, z * 0.4)));
    if (d < 4) { let hn = N.top + noise(x * 0.5, z * 0.5) * 1.2 - Math.pow(d, 2.2) * N.r * 1.25; hn = Math.floor(hn / 3) * 3 + (hn % 3 + 3) % 3 * 0.45; if (hn > f) { f = hn; rk = 1; } } }
  const hh = lerp(f, h, smooth(1.02, 1.25, e));
  if (o && rk > (o.rock || 0)) o.rock = rk;
  return Math.min(h, hh);
}
const neptIn = (x, z, k = 1.5) => Math.hypot(x - NEPT.x, z - NEPT.z) < NEPT.r * k;
const cityIn = (x, z, k = 1.5) => Math.hypot((x - CITY.x) / CITY.rx, (z - CITY.z - 3) / CITY.rz) < k;
const seaHash = (i, j, k) => { let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(k, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function seaRelief(x, z, h, o) {
  let rk = 0;
  // la fosse : un canyon aux parois en gradins, qui se creuse vers le large
  { const C = SEA_CANYON, mx = x + noise(x * 0.04 + 2, z * 0.04) * 4, mz = z + noise(x * 0.04, z * 0.04 - 6) * 4; let bd = 1e9, bw = 0, bf = 0;
    for (let s = 0; s < C.pts.length - 1; s++) {
      const [ax, az] = C.pts[s], [bx, bz] = C.pts[s + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = clamp(((mx - ax) * dx + (mz - az) * dz) / l2);
      const d = Math.hypot(mx - ax - dx * t, mz - az - dz * t); if (d < bd) { bd = d; bw = lerp(C.w[s], C.w[s + 1], t); bf = lerp(C.f[s], C.f[s + 1], t); }
    }
    bw *= 1 + 0.25 * noise(x * 0.06 + 9, z * 0.06);
    if (bd < bw + 9) {
      const W = 4.5, u = clamp((bd - bw) / W), st = 3, uu = u * st + noise(x * 0.15, z * 0.15) * 0.3, fl = Math.floor(uu);
      const prof = clamp((fl + smooth(0.55, 1, uu - fl)) / st);   // parois en marches : vires et ressauts
      const base = Math.min(bf, h - 9), floor = base + 1.2 * (bd / bw) ** 2 * (bd < bw ? 1 : 0) + noise(x * 0.2, z * 0.2) * 0.6;
      const hc = bd < bw ? floor : lerp(base + 1.2, h, prof);
      if (hc < h) { rk = Math.max(rk, smooth(0, 0.3, u) * smooth(1, 0.7, u)); h = hc; }
    }
  }
  // trous bleus : parois presque verticales, une lèvre rocheuse, un fond en cuvette (sable)
  for (const T of SEA_HOLES) {
    const dx = x - T.x, dz = z - T.z, D = Math.hypot(dx, dz); if (D > T.r * 2.2) continue;
    const a = Math.atan2(dz, dx), rr = T.r * (1 + 0.14 * noise(Math.cos(a) * 1.5 + T.x, Math.sin(a) * 1.5) + 0.05 * noise(x * 0.3, z * 0.3)), s = D / rr;
    const bowl = T.d + 5 * s * s;
    if (s < 1) { const hh = lerp(bowl, h, smooth(0.86, 1, s) ** 0.6); if (hh < h) h = hh; }
    rk = Math.max(rk, smooth(0.7, 0.95, s) * smooth(1.6, 1.0, s));
    if (s > 0.95 && s < 1.5) h += 0.9 * smooth(1.5, 1.1, s) * smooth(0.95, 1.1, s);   // lèvre
  }
  // aiguilles : pitons rocheux qui montent du fond près du tombant
  for (const N of SEA_NEEDLES) {
    const dx = x - N.x, dz = z - N.z; if (Math.abs(dx) > N.r * 4 || Math.abs(dz) > N.r * 4) continue;
    const a = Math.atan2(dz, dx), d = Math.hypot(dx, dz) / (N.r * (1 + 0.25 * noise(Math.cos(a) * 2 + N.x, Math.sin(a) * 2) + 0.1 * noise(x * 0.4, z * 0.4)));
    let hn = N.top + noise(x * 0.5, z * 0.5) * 0.8 - Math.pow(d, 2.2) * N.r * 1.1;
    hn = Math.floor(hn / 2.2) * 2.2 + (hn % 2.2 + 2.2) % 2.2 * 0.5;   // strates
    if (hn > h) { h = hn; rk = 1; }
  }
  h = cityRelief(x, z, h); h = neptRelief(x, z, h);
  const r = Math.hypot(x, z), deepOK = h < -7 && r < 420 && !cityIn(x, z) && !neptIn(x, z) && abyssE(x, z) > 1.3;
  // failles : fractures droites du calcaire (diaclases), un peu brisées, en familles parallèles par zone
  if (deepOK) {
    const S = 64, i = Math.floor(x / S), j = Math.floor(z / S);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
      if (seaHash(a, b, 11) > 0.42) continue;
      const fam = Math.floor(a / 3) * 7 + Math.floor(b / 3), ang = seaHash(fam, 3, 12) * Math.PI + (seaHash(a, b, 13) - 0.5) * 0.5;
      const cx = (a + 0.5) * S + (seaHash(a, b, 14) - 0.5) * 30, cz = (b + 0.5) * S + (seaHash(a, b, 15) - 0.5) * 30, L = 16 + seaHash(a, b, 16) * 30;
      const ux = Math.cos(ang), uz = Math.sin(ang), px = x - cx, pz = z - cz, al = px * ux + pz * uz;
      if (Math.abs(al) > L + 3) continue;
      const kink = Math.abs(al) * 0.12 * (seaHash(a, b, 17) - 0.5) + noise(al * 0.18 + a, b) * 0.9;   // tracé brisé
      const lat = Math.abs(-px * uz + pz * ux - kink), w = (0.9 + seaHash(a, b, 18) * 1.1) * smooth(L + 2, L - 6, Math.abs(al));
      if (lat < w + 1.2 && w > 0.05) {
        const k = smooth(w + 1.0, w * 0.6, lat), dep = (3 + seaHash(a, b, 19) * 4) * smooth(L + 2, L - 10, Math.abs(al));
        h -= k * dep; rk = Math.max(rk, smooth(w + 1.4, w, lat));
      }
    }
  }
  // marmites : petits trous ronds creusés dans la roche
  if (deepOK) {
    const S = 26, i = Math.floor(x / S), j = Math.floor(z / S);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
      if (seaHash(a, b, 1) > 0.13) continue;
      const px = (a + 0.2 + seaHash(a, b, 2) * 0.6) * S, pz = (b + 0.2 + seaHash(a, b, 3) * 0.6) * S, pr = 1.6 + seaHash(a, b, 4) * 2.4, s = Math.hypot(x - px, z - pz) / pr;
      if (s < 1.35) { h -= (2 + seaHash(a, b, 5) * 2.5) * smooth(1, 0.65, s); h += 0.35 * smooth(1, 1.15, s) * smooth(1.35, 1.15, s); rk = Math.max(rk, smooth(1.3, 0.8, s) * smooth(0.2, 0.75, s)); }
    }
  }
  if (o) o.rock = rk;
  return h;
}
// lignes j0..j1 de la grille (hauteur, roche, posidonie) : calculées en parallèle dans des Workers (monde-worker.js),
// ou ici même si les Workers ne sont pas disponibles
const _sr = {};
function genRows(j0, j1, H, Rk, Po) {
  for (let j = j0; j < j1; j++) for (let i = 0; i < HN; i++) {
    const x = HO + (i + 0.5) * HC, z = HO + (j + 0.5) * HC, k = (j - j0) * HN + i, r = Math.hypot(x, z);
    if (r >= START_R1) { const p = procSample(x, z); H[k] = p.h; Rk[k] = p.rock * 255; Po[k] = p.posi * 255; abyssCell(x, z, k, H, Rk, Po); continue; }   // au-delà du fondu : seulement le monde généré
    let h = islandH(x, z);
    for (const it of ISLETS) if (Math.abs(x - it.x) < it.r * 7 + 40 && Math.abs(z - it.z) < it.r * 7 + 40) h = Math.max(h, isletH(it, x, z));
    const floor = seaFloor(x, z);
    { const A = ISLETS[1], B = ISLETS[2], ux = B.x - A.x, uz = B.z - A.z, L = Math.hypot(ux, uz), t = ((x - A.x) * ux + (z - A.z) * uz) / L - L * 0.5, q = Math.abs((x - A.x) * uz - (z - A.z) * ux) / L;
      if (Math.abs(t) < 7 && q < 26) h = Math.min(h, lerp(h, -9 + noise(x * 0.3, z * 0.3) * 1.5, (1 - smooth(1.6, 5.5, Math.abs(t + noise(x * 0.12, z * 0.12) * 1.5))) * smooth(26, 16, q))); }   // faille profonde entre les deux frères
    // récifs : crêtes rocheuses sur le plateau, plus nombreuses au pied des falaises
    let rock = 0;
    if (h < -3) {
      const rn = ridged(x * 0.035 + 4, z * 0.035, 3), patch = smooth(0.05, 0.35, fbm(x * 0.012 - 6, z * 0.012 + 2, 2) + cliffAt(x, z) * 0.3);
      const bump = Math.max(0, rn - 0.62) * 22 * patch;
      h = Math.max(h, floor) + bump;
      rock = clamp(bump * 0.6 + patch * 0.15);
    } else h = Math.max(h, floor);
    if (h < -2) { h = seaRelief(x, z, h, _sr); rock = Math.max(rock, _sr.rock); }
    // pied des falaises sous l'eau : éboulis rocheux
    if (h < 0 && h > -20) rock = Math.max(rock, cliffAt(x, z) * smooth(0, -6, h) * smooth(-30, -8, h));
    for (const it of ISLETS) if (it.peak && h > -3 && Math.hypot(x - it.x, z - it.z) < it.r * 1.8) rock = 1;   // les deux frères : roche nue jusqu'au socle
    Rk[k] = rock * 255;
    // posidonie : prairies entre −3 et −28 m sur le sable, découpées par des chenaux (« intermattes »)
    if (h < -2.5 && h > -30 && rock < 0.4) {
      const m = fbm(x * 0.03 + 11, z * 0.03 - 4, 3) + fbm(x * 0.11, z * 0.11, 2) * 0.25;
      const p = smooth(0.0, 0.12, m) * smooth(-2.5, -5, h) * smooth(-30, -24, h);
      Po[k] = p * 255;
      h += p * 0.7;   // la « matte » surélève l'herbier
    }
    H[k] = h;
    if (r >= START_R0) { const S = ISLETS[3], t = smooth(START_R0, START_R1, r) * smooth(S.r * 1.8, S.r * 3.6, Math.hypot(x - S.x, z - S.z)), p = procSample(x, z); H[k] = lerp(H[k], p.h, t); Rk[k] = lerp(Rk[k], p.rock * 255, t); Po[k] = lerp(Po[k], p.posi * 255, t); }   // l'île de départ se fond dans le monde généré
    abyssCell(x, z, k, H, Rk, Po);
  }
}
// ──── 01b-procedural.js
const SEED = (() => { const g = new URLSearchParams(location.search).get('graine'); const n = parseInt(g, 10); return Number.isFinite(n) ? n : 1937; })();
const perm2 = new Uint8Array(512);
{ const r = mulberry32(SEED * 13 + 7), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) perm2[i] = p[i & 255]; }
function pn(x, y) {
  const fx = Math.floor(x), fy = Math.floor(y), X = fx & 255, Y = fy & 255; x -= fx; y -= fy;
  const u = fade(x), v = fade(y), a = perm2[X] + Y, b = perm2[X + 1] + Y;
  return lerp(lerp(g2(perm2[a], x, y), g2(perm2[b], x - 1, y), u), lerp(g2(perm2[a + 1], x, y - 1), g2(perm2[b + 1], x - 1, y - 1), u), v) * 0.75;
}
function pfbm(x, y, o = 4) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * pn(x * f, y * f); f *= 2.03; a *= 0.5; } return s * 1.6; }
function pridged(x, y, o = 3) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * (1 - Math.abs(pn(x * f, y * f) * 1.6)); f *= 2.03; a *= 0.5; } return s; }
const hashI = (i, j, k = 0) => { let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(k + SEED | 0, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
const START_NAME = 'Calanquière';        // nom de l'île de départ
const START_R0 = 330, START_R1 = 480;     // fondu entre l'île de départ et le monde généré

// ── îles (une par cellule au plus, plus ses îlots satellites)
//  Elles n'apparaissent qu'au-delà de PERIM (2,8 km du départ), loin de Calanquière et de l'île Émeraude.
//  Chaque île a un biome (sol, végétation, éléments remarquables : voir 06d-iles.js) et 1 à 3 débarcadères :
//  des secteurs du rivage en pente douce (plage, haut-fond) où l'on aborde à pied ou en bateau.
const PROC_ISLANDS = true, PERIM = 2800;
const ISLE_BIOS = ['maquis', 'calanque', 'granite', 'volcan', 'oiseaux', 'salins', 'liege', 'dunes'];
const ISLE_W = {   // poids de tirage selon la taille : îlot / petite / moyenne / grande (salins retirés à la demande)
  maquis: [2, 2, 2, 2], calanque: [2, 2, 2, 1], granite: [2, 2, 1.5, 1], volcan: [0, 0.5, 1, 1.2], oiseaux: [4, 2.5, 0.4, 0],
  salins: [0, 0, 0, 0], liege: [0, 0.6, 1.5, 1.5], dunes: [0.5, 1.2, 1.2, 0.8] };
const isleNoTrop = (x, z) => typeof TROP === 'undefined' || Math.hypot(x - TROP.x, z - TROP.z) > 1500;
const CI = 520, ICELLS = new Map();
function cellIslands(i, j) {
  const k = i * 65536 + j; let L = ICELLS.get(k); if (L) return L;
  if (!PROC_ISLANDS) { ICELLS.set(k, L = []); return L; }
  L = []; const r = mulberry32(hashI(i, j, 1));
  const cx = (i + 0.5) * CI, cz = (j + 0.5) * CI;
  if (Math.floor(GRECE.x / CI) === i && Math.floor(GRECE.z / CI) === j) L.push(GRECE);
  if (Math.hypot(cx - GRECE.x, cz - GRECE.z) < 1300) { ICELLS.set(k, L); return L; }   // de la place autour de l'île grecque
  if (Math.hypot(cx, cz) > PERIM && isleNoTrop(cx, cz) && r() < 0.025) {   // une case sur quarante environ (demande : encore plus rares)
    const u = r(), sz = u < 0.12 ? 0 : u < 0.5 ? 1 : u < 0.88 ? 2 : 3;
    const R = [10 + r() * 15, 25 + r() * 45, 75 + r() * 95, 175 + r() * 125][sz];
    const x = (i + 0.25 + r() * 0.5) * CI, z = (j + 0.25 + r() * 0.5) * CI;
    if (biomeNear(x, z, R * 2 + 80)) { ICELLS.set(k, L); return L; }   // place aux grandes îles à biome
    const bio = pickBio(r, sz), isl = mkIsland(x, z, R, isleType(bio, R, r), r, bio, sz);
    if (sz === 3) { const o = ['maquis', 'liege', 'calanque', 'granite', 'dunes'].filter(b => b !== bio); isl.bio2 = o[Math.floor(r() * o.length)]; }   // grande île : deux biomes qui se partagent le terrain
    L.push(isl);
    // îlots autour des îles moyennes et grandes
    if (R > 45) for (let n = Math.floor(r() * 1.4); n > 0; n--) {
      const a = r() * TAU, d = R * (1.5 + r() * 0.9), rr = 8 + r() * Math.min(22, R * 0.2), b2 = r() < 0.45 ? 'oiseaux' : bio === 'volcan' ? 'volcan' : r() < 0.5 ? 'granite' : 'calanque';
      L.push(mkIsland(x + Math.cos(a) * d, z + Math.sin(a) * d, rr, b2 === 'volcan' ? 'roc' : isleType(b2, rr, r), r, b2, 0));
    }
  }
  ICELLS.set(k, L); return L;
}
function pickBio(r, sz) { let t = 0; for (const b of ISLE_BIOS) t += ISLE_W[b][sz]; let q = r() * t; for (const b of ISLE_BIOS) { q -= ISLE_W[b][sz]; if (q <= 0) return b; } return 'maquis'; }
function isleType(bio, R, r) {
  const t = r();
  if (bio === 'granite') return 'tors';
  if (bio === 'volcan') return R < 40 ? 'mont' : 'volcan';
  if (bio === 'salins') return 'lagune';
  if (bio === 'dunes') return 'dunes';
  if (bio === 'oiseaux') return 'roc';
  if (bio === 'calanque') return R > 75 && t < 0.5 ? 'plateau' : 'roc';
  if (bio === 'liege') return t < 0.6 ? 'mont' : 'plateau';
  return R < 48 ? (t < 0.45 ? 'roc' : t < 0.75 ? 'sable' : 'mont') : R < 125 ? (t < 0.3 ? 'roc' : t < 0.55 ? 'sable' : t < 0.8 ? 'mont' : 'plateau') : (t < 0.45 ? 'mont' : t < 0.75 ? 'plateau' : 'roc');
}
function mkIsland(x, z, R, type, r, bio = 'maquis', sz = 1) {
  const H = type === 'sable' ? 1.6 + R * 0.03 + r() * 1.5 : type === 'roc' ? 6 + R * 0.12 + r() * 6 : type === 'mont' ? 12 + R * (bio === 'liege' ? 0.22 : 0.42) * (0.7 + r() * 0.5)
    : type === 'tors' ? 4 + R * 0.09 + r() * 4 : type === 'volcan' ? Math.min(190, 22 + R * 0.5 * (0.8 + r() * 0.4)) : type === 'lagune' ? 1.2 + r() * 0.8
    : type === 'dunes' ? 3 + R * 0.04 + r() * 4 : 10 + R * 0.16 + r() * 8;
  const asp = 0.5 + r() * 0.5, rot = r() * Math.PI;   // allongement et orientation
  const it = { x, z, R, type, bio, sz, H: sz === 0 ? H * 0.6 : H, s: r() * 100, asp, ca: Math.cos(rot), sa: Math.sin(rot), reach: Math.min(R * 2.8, R + 270),
    cliff: type === 'roc' || type === 'plateau' ? 1 : type === 'mont' ? 0.45 : type === 'volcan' ? 0.3 : 0, land: [], needles: [], jetty: -1 };
  // débarcadères : 1 à 3 secteurs du rivage en pente douce (angle dans le repère de l'île)
  for (let n = R < 25 ? 1 : 1 + Math.floor(r() * (R > 120 ? 3 : 2)); n > 0; n--) it.land.push({ a: r() * TAU - Math.PI, w: 0.28 + r() * 0.22 });
  if (R >= 55 && r() < 0.5) it.jetty = 0;   // un ponton au premier débarcadère
  // calanques : aiguilles de calcaire au large du rivage
  if (bio === 'calanque' && R > 25) for (let n = 1 + Math.floor(r() * 4); n > 0; n--) {
    const a = r() * TAU; if (it.land.some(l => Math.abs(angD(a - Math.PI, l.a)) < l.w + 0.3)) continue;
    it.needles.push({ a, t: 1.06 + r() * 0.2, r: 3 + r() * 4, h: 6 + r() * Math.min(18, R * 0.15) });
  }
  return it;
}
// ── l'île grecque (unique, au loin) : colline en terrasses d'oliviers, acropole au sommet, ruines antiques,
//    port antique creusé dans la côte (bassin profond, quais, môle ruiné) où mouille le grand trois-mâts (09c)
const GRECE = (() => {
  const r = mulberry32(hashI(91, 37, 5)), x = -2350, z = 2480;
  const it = mkIsland(x, z, 235, 'grece', r, 'grece', 3);
  Object.assign(it, { H: 52, asp: 0.78, ca: Math.cos(0.55), sa: Math.sin(0.55), reach: 495, cliff: 0, land: [], needles: [], jetty: -1, special: true, s: 31.7 });
  // le port : sur le grand axe (+x de l'île), au rivage
  const Rt0 = it.R * (1 + 0.3 * pn(1.3 + it.s, -it.s) + 0.12 * pn(3.1 - it.s, it.s));
  it.port = { d: Rt0 * 0.9, rb: 46, hl: 30, depth: -7.5 };
  it.agora = { lx: it.port.d - it.port.rb - 50, lz: 0, hw: 24, y: 6 };   // replat de l'agora, au-dessus du port   // bassin en « stade » : un quai droit de 60 m côté terre
  return it;
})();
// position monde d'un point du repère de l'île grecque (lx le long du grand axe, lz en travers, non étiré)
const greceW = (lx, lz) => ({ x: GRECE.x + lx * GRECE.ca - lz * GRECE.sa, z: GRECE.z + lx * GRECE.sa + lz * GRECE.ca });
const greceL = (x, z) => { const ux = x - GRECE.x, uz = z - GRECE.z; return [ux * GRECE.ca + uz * GRECE.sa, -ux * GRECE.sa + uz * GRECE.ca]; };
const angD = (a, b) => { let d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };
// biome d'une île en un point (les grandes îles mêlent deux biomes par grandes plaques)
const bioAt = (it, x, z) => it.bio2 && pn(x * 0.004 + it.s, z * 0.004 - it.s) > 0.08 ? it.bio2 : it.bio;
// hauteur d'une île en (x, z) ; -999 hors d'influence. Le dessous continue en pente jusqu'au fond.
// _IW.l : poids « débarcadère » au dernier appel (supprime la falaise)
const _IW = { l: 0 };
function islandAt(it, x, z) {
  const ux = x - it.x, uz = z - it.z; _IW.l = 0;
  if (Math.abs(ux) > it.reach || Math.abs(uz) > it.reach) return -999;
  // repère de l'île : on étire selon son grand axe (îles longues, presqu'îles)
  const dx = ux * it.ca + uz * it.sa, dz = (-ux * it.sa + uz * it.ca) / it.asp, d = Math.hypot(dx, dz);
  if (d > it.reach) return -999;
  const a = Math.atan2(dz, dx), s = it.s;
  const Rt = it.R * (1 + 0.3 * pn(Math.cos(a) * 1.3 + s, Math.sin(a) * 1.3 - s) + 0.12 * pn(Math.cos(a) * 3.1 - s, Math.sin(a) * 3.1 + s) + 0.06 * pn(x * 0.03 + s, z * 0.03));
  const t = d / Rt, H = it.H;
  let h;
  if (t < 1) {
    const q = 1 - t, rg = pridged(x * 0.012 + s, z * 0.012, 3), n = pfbm(x * 0.03 + s, z * 0.03 - s, 3);
    if (it.type === 'sable') h = H * (1 - t * t) * (0.8 + 0.3 * n) + 0.25 + Math.min(q * Rt * 0.08, 0.6);
    else if (it.type === 'roc') h = H * Math.pow(smooth(0, 0.22, q), 0.6) * (0.65 + 0.45 * rg) + n * 1.2;
    else if (it.type === 'mont') h = Math.min(q * Rt * 0.07, 1.2) + H * Math.pow(smooth(0.04, 1, q), 1.35) * (0.7 + 0.45 * rg) + n * 1.5;
    else if (it.type === 'tors') {   // granite : dômes arrondis et chaos de boules
      const dome = H * Math.pow(Math.max(0, 1 - Math.pow(t, 1.6)), 0.8) * (0.75 + 0.3 * n);
      const bl = smooth(0.15, 0.55, pn(x * 0.05 + s, z * 0.05 - s) + 0.35 * pn(x * 0.13, z * 0.13 + s));
      h = Math.min(q * Rt * 0.1, 0.9) + dome + bl * (2.5 + H * 0.45) * smooth(0, 0.25, q);
    } else if (it.type === 'volcan') {   // cône, cratère au sommet, coulées figées en rayons
      const rim = H * Math.pow(0.8, 1.25), cone = H * Math.pow(q, 1.25) * (0.93 + 0.08 * n);
      h = t < 0.2 ? lerp(H * 0.5 + n * 2, rim, Math.pow(smooth(0.04, 0.2, t), 2)) : cone;
      h += Math.max(0, pn(a * 4.5 + s, t * 2.5) - 0.12) * 5 * smooth(0, 0.3, q) * smooth(0.15, 0.35, t) + Math.min(q * Rt * 0.06, 1);
    } else if (it.type === 'lagune') {   // anneau bas autour d'une lagune et de marais salants
      const ring = 0.35 + H * Math.sin(Math.PI * clamp((t - 0.6) / 0.4)) * (0.8 + 0.4 * n);
      const k = pfbm(x * 0.006 + s, z * 0.006, 2) + 0.15, u = Math.cos(it.s) * x + Math.sin(it.s) * z, v = -Math.sin(it.s) * x + Math.cos(it.s) * z;
      const dy = Math.min(Math.abs(u / 18 - Math.round(u / 18)), Math.abs(v / 14 - Math.round(v / 14))) * 16;   // digues des salins
      const pans = 0.13 + 0.38 * smooth(0.9, 0.3, dy), lag = -0.6 - 1.2 * smooth(0.55, 0.1, t) + n * 0.3;
      const inner = lerp(lag, pans, smooth(-0.05, 0.08, k));
      h = t > 0.6 ? Math.max(ring, inner) : inner;
      h = lerp(h, ring, smooth(0.62, 0.72, t));
    } else if (it.type === 'dunes') {   // dunes claires : rides de vent sur un dôme de sable
      const ang = it.s, w = (x * Math.cos(ang) + z * Math.sin(ang)) / 26 + pn(x * 0.01, z * 0.01) * 1.6, fr = w - Math.floor(w);
      h = 0.3 + H * (1 - t * t) * (0.7 + 0.3 * n) + (Math.pow(fr, 2.2) - 0.35) * 3.2 * smooth(0, 0.3, q) + Math.min(q * Rt * 0.05, 0.5);
    }
    else if (it.type === 'grece') {   // colline en terrasses (oliveraies), acropole plate au sommet
      const hill = H * Math.pow(smooth(0, 1, q), 1.15) * (0.9 + 0.12 * n), st = 4.2, f = hill / st, fl = Math.floor(f);
      h = lerp(hill, (fl + Math.pow(smooth(0.6, 0.95, f - fl), 2)) * st, 0.75 * smooth(0.12, 0.3, q) * smooth(0.8, 0.6, q)) + Math.min(q * Rt * 0.06, 0.8);
      h = Math.min(h, H * 0.97 + n * 0.4);   // l'acropole : un plateau
    }
    else h = H * smooth(0, 0.14, q) * (0.92 + 0.08 * n) + Math.max(0, rg - 0.7) * 6;
  } else {
    const e = t - 1;
    h = it.cliff > 0.5 ? -(3 + e * Rt * 0.9) : it.type === 'mont' || it.type === 'volcan' ? -(1 + e * Rt * 0.45) : -(e * Rt * 0.12 + e * e * Rt * 0.35);
  }
  // bords en pente douce tout autour (demande) : plage (≈ 7°) puis le relief monte peu à peu ; devant, un haut-fond
  //  en pente douce : on aborde partout à pied ou en bateau. Les falaises disparaissent du rivage.
  if (t < 1) { const dIn = (1 - t) * Rt, lim = 0.25 + Math.min(dIn, 14) * 0.12 + Math.max(0, dIn - 14) * 0.3; if (h > lim) h = lerp(h, lim, smooth(0.05, 0.3, t)); }
  else { const e = (t - 1) * Rt, shelf = -(0.2 + e * 0.09 + Math.max(0, e - 25) * 0.25); h = lerp(h, Math.max(h, shelf), smooth(Rt * 0.9 + 40, Rt * 0.9, e + Rt * 0.9)); }
  _IW.l = 1;
  if (it.port) {   // port antique : bassin rond creusé dans la côte, quais de pierre, chenal vers le large
    const lx = dx, lz = dz * it.asp, P = it.port, e = Math.hypot(lx - P.d, Math.max(0, Math.abs(lz) - P.hl)), dep = P.depth + pn(x * 0.08, z * 0.08) * 0.6;
    if (e < P.rb) h = Math.min(h, lerp(dep, -2.5, smooth(P.rb - 3.5, P.rb, e)));
    else if (e < P.rb + 16 && lx < P.d + P.rb * 0.55) { const quay = 1.35 + pn(x * 0.3, z * 0.3) * 0.04; h = lerp(quay, h, smooth(P.rb + 7, P.rb + 16, e)); if (e < P.rb + 1.2) h = lerp(dep * 0.6, quay, smooth(P.rb, P.rb + 1.2, e)); }
    if (lx > P.d && Math.abs(lz) < P.rb * 0.75 + P.hl) h = Math.min(h, lerp(dep, h, smooth(P.d + 150, P.d + 230, lx)));   // chenal
    const A = it.agora;
    if (A && t < 1) { const dr = Math.max(Math.abs(lx - A.lx) - A.hw, Math.abs(lz - A.lz) - A.hw, 0); if (dr < 16) h = lerp(h, A.y + pn(x * 0.2, z * 0.2) * 0.05, smooth(16, 0, dr)); }   // replat de l'agora
  }
  // aiguilles (calanques)
  for (const N of it.needles) {
    const nx = Math.cos(N.a) * N.t * it.R, nz = Math.sin(N.a) * N.t * it.R, e = Math.hypot(dx - nx, dz - nz) / N.r;
    if (e < 1.6) h = Math.max(h, N.h * Math.pow(smooth(1.5, 0, e), 0.55) - 3 + pn(x * 0.4, z * 0.4) * 0.8);
  }
  return lerp(h, -200, smooth(it.reach * 0.75, it.reach, d));
}
// le débarcadère n° k d'une île : point de rivage (h ≈ 0.3) et direction vers le large
function isleLanding(it, k = 0) {
  const L = it.land[k]; if (!L) return null;
  const lx = Math.cos(L.a), lz = Math.sin(L.a) * it.asp, wx = lx * it.ca - lz * it.sa, wz = lx * it.sa + lz * it.ca, n = Math.hypot(wx, wz), ox = wx / n, oz = wz / n;
  for (let d = it.R * 1.8; d > 0; d -= 1) { const x = it.x + ox * d, z = it.z + oz * d; if (islandAt(it, x, z) > 0.35) return { x: x + ox, z: z + oz, ox, oz }; }   // du large vers la terre
  return null;
}

// ════════════════════════════════════════════════════════════════════
//  Grandes îles à biome (rares) : une case de 1 700 m sur 2,4 environ, jamais près du départ.
//   tropicale : île haute au centre, lagon de sable, récif-barrière avec des motus, tombant au large
//   montagne  : sommets enneigés à 150–210 m, crêtes, 2 ou 3 lacs d'altitude (eau douce, au-dessus de la mer)
//   jungle    : collines couvertes de forêt, large ceinture de vasières à mangrove coupée de chenaux
// ════════════════════════════════════════════════════════════════════
const CB = 1700, BCELLS = new Map(), BIOMES = ['tropicale', 'montagne', 'jungle'];
function biomeCell(i, j) {
  const k = i * 65536 + j; if (BCELLS.has(k)) return BCELLS.get(k);
  if (Math.floor(TROP.x / CB) === i && Math.floor(TROP.z / CB) === j) { BCELLS.set(k, TROP); return TROP; }   // l'île tropicale (fixe, 01c)
  if (!PROC_ISLANDS) { BCELLS.set(k, null); return null; }
  let it = null; const r = mulberry32(hashI(i, j, 9));
  const x = (i + 0.3 + r() * 0.4) * CB, z = (j + 0.3 + r() * 0.4) * CB;
  if (Math.hypot(x, z) > PERIM && isleNoTrop(x, z) && Math.hypot(x - GRECE.x, z - GRECE.z) > 1500 && r() < 0.08) {
    const type = BIOMES[Math.floor(r() * 3)], R = 230 + r() * 120, asp = 0.7 + r() * 0.3, rot = r() * Math.PI;
    it = { x, z, R, type, bi: BIOMES.indexOf(type), s: r() * 100, asp, ca: Math.cos(rot), sa: Math.sin(rot), reach: R * 1.7, lakes: [],
      H: type === 'montagne' ? 150 + r() * 60 : type === 'tropicale' ? 40 + r() * 30 : 30 + r() * 20 };
    BCELLS.set(k, it);
    if (type === 'montagne') {   // lacs : dans des creux à mi-pente, assez loin les uns des autres
      const n = 2 + Math.floor(r() * 2);
      for (let q = 0; q < 60 && it.lakes.length < n; q++) {
        const a = r() * TAU, t = 0.28 + r() * 0.34, px = Math.cos(a) * t * R, dz = Math.sin(a) * t * R;
        const lx = x + px * it.ca - dz * it.asp * it.sa, lz = z + px * it.sa + dz * it.asp * it.ca, rl = 22 + r() * 20;
        const hb = bShape(it, lx, lz, null, true);
        if (hb < 18 || hb > 120 || it.lakes.some(o => Math.hypot(o.x - lx, o.z - lz) < o.r + rl + 60)) continue;
        // un replat : le relief autour ne doit pas trop varier (sinon la cuvette ferait une falaise)
        // niveau du lac : la moyenne du relief autour ; le lac creuse son propre replat (un cirque)
        let sum = 0; for (let k = 0; k < 8; k++) { const b = k / 8 * TAU; sum += bShape(it, lx + Math.cos(b) * rl * 1.8, lz + Math.sin(b) * rl * 1.8, null, true); }
        const Lv = (sum / 8 + hb) / 2 - 1; if (Lv < 12) continue;
        const rot = r() * Math.PI;
        it.lakes.push({ x: lx, z: lz, r: rl, L: Lv, d: 8 + rl * 0.15 + r() * 3, e: 0.55 + r() * 0.4, ca: Math.cos(rot), sa: Math.sin(rot), sd: r() * 50 });   // profondeur 10–17 m, forme allongée et lobée
      }
    }
  }
  BCELLS.set(k, it); return it;
}
function biomeNear(x, z, m) {
  const i0 = Math.floor(x / CB), j0 = Math.floor(z / CB);
  for (let a = i0 - 1; a <= i0 + 1; a++) for (let b = j0 - 1; b <= j0 + 1; b++) { const it = biomeCell(a, b); if (it && Math.hypot(x - it.x, z - it.z) < it.reach + m) return it; }
  return null;
}
// relief d'une île à biome ; o (facultatif) reçoit les masques. noLake : relief sans les lacs (pour placer les lacs).
function bShape(it, x, z, o, noLake = false) {
  const ux = x - it.x, uz = z - it.z, dx = ux * it.ca + uz * it.sa, dz = (-ux * it.sa + uz * it.ca) / it.asp, d = Math.hypot(dx, dz);
  if (d > it.reach) return -999;
  const a = Math.atan2(dz, dx), s = it.s;
  const Rt = it.R * (1 + 0.22 * pn(Math.cos(a) * 1.3 + s, Math.sin(a) * 1.3 - s) + 0.1 * pn(Math.cos(a) * 3.1 - s, Math.sin(a) * 3.1 + s) + 0.05 * pn(x * 0.02 + s, z * 0.02));
  const t = d / Rt; let h, rock = 0, cliff = 0, lake = 0;
  if (it.type === 'tropicale') {
    const n = pfbm(x * 0.02 + s, z * 0.02 - s, 3), rg = pridged(x * 0.008 + s, z * 0.008, 3);
    h = t < 0.93 ? -2.6 + n * 0.6 : -2.6 - (t - 0.93) * Rt * 0.55;                        // lagon, puis tombant
    const motu = smooth(0.2, 0.55, pfbm(x * 0.012 + s * 2, z * 0.012, 2)), reef = Math.exp(-Math.pow((t - 0.9) / 0.032, 2));
    h += reef * (2.25 + motu * 2.0); rock = reef * (1 - motu * 0.9);                       // récif-barrière, motus de sable
    const land = -2.6 + (it.H + 2.6) * Math.pow(smooth(0.5, 0.0, t * (1 + 0.18 * n)), 1.2) * (0.72 + 0.4 * rg) + n * 1.5 * smooth(0.45, 0.2, t);
    h = Math.max(h, land);
  } else if (it.type === 'montagne') {
    const rg = pridged(x * 0.006 + s, z * 0.006 - s, 4), n = pfbm(x * 0.015 + s, z * 0.015, 3), q = 1 - t;
    h = t < 1 ? Math.min(q * Rt * 0.12, 2) + it.H * Math.pow(smooth(0.0, 1, q), 1.3) * (0.42 + 0.78 * rg) + n * 4 * smooth(0, 0.1, q) : -(2 + (t - 1) * Rt * 0.7);
    cliff = 0.6;
    if (!noLake) for (const L of it.lakes) {
      if ((x - L.x) ** 2 + (z - L.z) ** 2 > (L.r * 4.2) ** 2) continue;
      const sl = lakeS(L, x, z); if (sl > 2.9) continue;
      if (sl < 1) {
        // cuvette : faible pente près du bord, fond irrégulier
        const k = 0.8 + 0.25 * pfbm(x * 0.04 + L.sd, z * 0.04 - L.sd, 2);
        h = L.L - 0.15 - L.d * (1 - Math.pow(sl, 1.6)) * k;
      } else {
        // rive : là où le relief est plus haut, il s'adoucit vers l'eau (grève, puis la pente) ;
        // là où il est plus bas (côté aval), une moraine retient le lac puis rejoint le relief
        const bank = L.L + 0.05 + (sl - 1) * L.r * 0.08;
        h = h > bank ? bank + (h - bank) * smooth(1.0, 2.3, sl) : lerp(bank, h, smooth(1.5, 2.9, sl));
      }
      lake = Math.max(lake, smooth(1.25, 0.95, sl));
    }
  } else {
    const n = pfbm(x * 0.01 + s, z * 0.01, 4), hills = pridged(x * 0.005, z * 0.005 + s, 3);
    const land = -1.5 + (2.1 + it.H * (0.45 + 0.65 * hills)) * Math.pow(smooth(0.86, 0.12, t), 0.8) + n * 2.5 * smooth(0.8, 0.5, t);
    const ch = Math.abs(pn(x * 0.018 + s, z * 0.018 - s));
    let flat = -0.3 + n * 0.5 - smooth(0.1, 0.0, ch) * 1.8;                                // vasières et chenaux
    if (t > 1.1) flat -= (t - 1.1) * Rt * 0.25;
    h = Math.max(land, flat);
  }
  h = lerp(h, -200, smooth(it.reach * 0.8, it.reach, d));
  if (o) { o.rock = rock; o.cliff = cliff; o.lake = lake; o.w = smooth(it.reach, it.reach * 0.78, d); }
  return h;
}
const _bo = { rock: 0, cliff: 0, lake: 0, w: 0 };
// lac d'eau douce en (x, z) (disque d'eau), sinon null ; seaLevel : niveau d'eau calme (lac ou mer)
// forme d'un lac : ellipse tournée, bord lobé (anses, presqu'îles) ; lakeS < 1 dans l'eau
function lakeF(L, a) { if (L.round) return 1; const n = L.trop ? noise : pn; return clamp(1 + 0.3 * n(Math.cos(a) * 1.1 + L.sd, Math.sin(a) * 1.1 - L.sd) + 0.14 * n(Math.cos(a) * 2.6 - L.sd, Math.sin(a) * 2.6 + L.sd) + 0.05 * n(Math.cos(a) * 6 + L.sd, Math.sin(a) * 6), 0.55, 1.6); }
function lakeS(L, x, z) {
  const ux = x - L.x, uz = z - L.z, lx = ux * L.ca + uz * L.sa, lz = (-ux * L.sa + uz * L.ca) / L.e;
  return Math.hypot(lx, lz) / (L.r * lakeF(L, Math.atan2(lz, lx)));
}
// contour du plan d'eau (un peu au-delà de la rive, que la berge recouvre), en coordonnées du monde
function lakePoly(L) {
  if (L.poly) return L.poly;
  const P = [];
  for (let k = 0; k < 72; k++) {
    const a = k / 72 * TAU, rr = L.r * lakeF(L, a) * 1.04, lx = Math.cos(a) * rr, lz = Math.sin(a) * rr * L.e;
    P.push(L.x + lx * L.ca - lz * L.sa, L.z + lx * L.sa + lz * L.ca);
  }
  return (L.poly = P);
}
// rayon du plan d'eau par direction (72 secteurs, angle dans le monde) : pour le shader
function lakeRadii(L) {
  if (L.wr) return L.wr;
  const A = new Float32Array(72); let mx = 0;
  for (let k = 0; k < 72; k++) {
    const a = k / 72 * TAU, c = Math.cos(a), s = Math.sin(a); let lo = 0, hi = L.r * 2.2;
    for (let it = 0; it < 14; it++) { const m = (lo + hi) / 2; if (lakeS(L, L.x + c * m, L.z + s * m) < 1.04) lo = m; else hi = m; }
    A[k] = lo; mx = Math.max(mx, lo);
  }
  L.wrMax = mx; return (L.wr = A);
}
function lakeAt(x, z, m = 1) {
  if (Math.abs(x) < 1400 && Math.abs(z) < 1400) return null;   // pas de grande île près du départ
  const it = biomeNear(x, z, 0); if (!it || !it.lakes.length) return null;
  for (const L of it.lakes) if ((x - L.x) ** 2 + (z - L.z) ** 2 < (L.r * 1.7 * m) ** 2 && lakeS(L, x, z) < m) return L;
  return null;
}
// lac à ciel ouvert (pas celui de la grotte, caché sous la montagne) : pour les décors et la faune
const openLakeAt = (x, z, m) => { const L = lakeAt(x, z, m); return L && !L.cave ? L : null; };
const seaLevel = (x, z) => { const L = lakeAt(x, z); return L ? L.L : 0; };
// lacs dont le disque touche une zone carrée (pour les cartes)
function lakesIn(cx, cz, half) {
  const out = [];
  for (let i = Math.floor((cx - half) / CB) - 1; i <= Math.floor((cx + half) / CB) + 1; i++) for (let j = Math.floor((cz - half) / CB) - 1; j <= Math.floor((cz + half) / CB) + 1; j++) {
    const it = biomeCell(i, j); if (it) for (const L of it.lakes) if (!L.cave && Math.abs(L.x - cx) < half + L.r * 1.7 && Math.abs(L.z - cz) < half + L.r * 1.7) out.push(L);
  }
  return out;
}
// pitons : une cellule de 300 m sur quatre a un pic sous-marin
const CP = 300;
function pinnacleAt(x, z) {
  const i = Math.floor(x / CP), j = Math.floor(z / CP); let best = -999, rock = 0;
  for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
    const r = mulberry32(hashI(a, b, 2)); if (r() > 0.27) continue;
    const px = (a + 0.2 + r() * 0.6) * CP, pz = (b + 0.2 + r() * 0.6) * CP, top = -(1.5 + r() * 12), rad = 14 + r() * 30;
    const d = Math.hypot(x - px, z - pz) / (rad * (1 + 0.3 * pn(x * 0.05 + a, z * 0.05 + b)));
    if (d > 4) continue;
    const h = top - Math.pow(d, 1.6) * rad * 0.55;
    if (h > best) { best = h; rock = smooth(3, 0.5, d); }
  }
  return [best, rock];
}
// échantillon complet : hauteur + masques (roche, posidonie, falaise)
const PS = { h: 0, rock: 0, posi: 0, cliff: 0, bt: 0, bm: 0, bj: 0, lake: 0, isl: null, ib: null, c0: 0, c1: 0, c2: 0, c3: 0 };
function procSample(x, z, out = PS) {
  // fond du large : profondeur de base qui ondule très lentement
  const wx = x + pfbm(x * 0.0012 + 3, z * 0.0012, 2) * 260, wz = z + pfbm(x * 0.0012 - 4, z * 0.0012 + 9, 2) * 260;
  const b0 = pfbm(wx * 0.0006, wz * 0.0006, 3) + pfbm(wx * 0.0021 + 7, wz * 0.0021, 2) * 0.35;
  const base = -18 + b0 * 62;                                                        // ≈ −2 … −60 : hauts plateaux et fosses
  const prov = pfbm(wx * 0.0011 + 50, wz * 0.0011, 2), prov2 = pfbm(wx * 0.0011 - 30, wz * 0.0011 + 70, 2);
  let h = base, rock = 0;
  // terrasses en gradins (quand prov ≈ 0)
  const kT = smooth(0.28, 0.05, Math.abs(prov));
  if (kT > 0) { const st = 7, f = h / st, q = Math.floor(f), fr = f - q; h = lerp(h, (q + Math.pow(smooth(0.25, 0.75, fr), 3)) * st, kT); }
  // dorsales rocheuses (prov > 0)
  const kR = smooth(0.05, 0.35, prov);
  if (kR > 0) { const rg = pridged(wx * 0.0042, wz * 0.0042, 4); const up = smooth(0.55, 0.95, rg) * 22 * kR; h += up; rock = Math.max(rock, smooth(4, 12, up)); }
  // canyons sinueux (prov < 0)
  const kC = smooth(-0.05, -0.35, prov);
  if (kC > 0) { const v = Math.abs(pn(wx * 0.0026 + 9, wz * 0.0026)); h -= smooth(0.09, 0.0, v) * 18 * kC; rock = Math.max(rock, smooth(0.07, 0.03, v) * kC * 0.7); }
  // champs de dunes (prov2 > 0) : rides régulières de 20–30 m, crêtes asymétriques
  const kD = smooth(0.0, 0.3, prov2) * (1 - kR);
  if (kD > 0) { const ang = 0.7 + pn(x * 0.002, z * 0.002) * 0.8, u = (x * Math.cos(ang) + z * Math.sin(ang)) / 24 + pn(x * 0.01, z * 0.01) * 1.5; const s = u - Math.floor(u); h += (Math.pow(s, 2.2) - 0.35) * 2.6 * kD; }
  // récifs : bosses rocheuses de petite taille (prov2 < 0)
  const kF = smooth(-0.05, -0.35, prov2);
  if (kF > 0) { const b = Math.max(0, pridged(x * 0.03 + 4, z * 0.03, 3) - 0.64) * 16 * kF; h += b; rock = Math.max(rock, smooth(0.2, 1.5, b)); }
  // grain général du fond
  h += pfbm(x * 0.02, z * 0.02, 3) * 1.4;
  // pitons
  const [ph, pr] = pinnacleAt(x, z); if (ph > h) { h = ph; rock = Math.max(rock, pr); }
  if (h > -7) h = -7 + 5.6 * (1 - Math.exp(-(h + 7) / 5.6));   // hauts-fonds : le fond s'approche de −1,4 m sans jamais percer ni s'aplatir
  // îles
  let cliff = 0, isl = null;
  const ci = Math.floor(x / CI), cj = Math.floor(z / CI);
  for (let a = ci - 1; a <= ci + 1; a++) for (let b = cj - 1; b <= cj + 1; b++) for (const it of cellIslands(a, b)) {
    if (Math.abs(x - it.x) > it.reach || Math.abs(z - it.z) > it.reach) continue;
    const ih = islandAt(it, x, z);
    if (ih > h) { const c0 = it.cliff * (1 - _IW.l); h = ih; cliff = c0; isl = it; if (ih < 0) rock = Math.max(rock, c0 * smooth(-25, -3, ih)); }
    else if (!isl && ih > -60) isl = it;
  }
  // biome de l'île la plus proche : teintes du sol (canal vC du shader) et décor
  out.isl = isl; out.ib = null; out.c0 = out.c1 = out.c2 = out.c3 = 0;
  if (isl) {
    const ux = x - isl.x, uz = z - isl.z, dd = Math.hypot(ux * isl.ca + uz * isl.sa, (-ux * isl.sa + uz * isl.ca) / isl.asp), w = smooth(isl.R * 1.9, isl.R * 1.3, dd), b = bioAt(isl, x, z);
    out.ib = w > 0.5 ? b : null;
    if (b === 'volcan') out.c0 = w; else if (b === 'granite') out.c1 = w; else if (b === 'calanque') out.c2 = w; else if (b === 'oiseaux') out.c2 = w * 0.55; else if (b === 'dunes' || b === 'salins') out.c3 = w; else if (b === 'grece') { out.c2 = w * 0.12; }
  }
  // grande île à biome
  out.bt = out.bm = out.bj = out.lake = 0;
  if (isl && out.ib === 'liege') out.bj = 0.35 * smooth(isl.R * 1.9, isl.R * 1.3, Math.hypot(x - isl.x, z - isl.z));   // chênes-lièges : verts sombres, sous-bois
  const bi = biomeNear(x, z, 0);
  if (bi && bi.fixed) {   // l'île tropicale remplace le fond généré (son tombant doit rester profond)
    const bh = tropShape(x, z, _bo), k = _bo.rep;
    h = lerp(h, bh, k); rock = lerp(rock, _bo.rock, k); cliff *= 1 - k;
    out.bt = _bo.w; out.lake = _bo.lake;
  } else if (bi) {
    const bh = bShape(bi, x, z, _bo);
    if (bh > h) { h = bh; cliff = _bo.cliff; rock = Math.max(rock * (1 - _bo.w), _bo.rock); }
    const w = _bo.w; if (bi.bi === 0) out.bt = w; else if (bi.bi === 1) out.bm = w; else out.bj = w;
    out.lake = _bo.lake;
  }
  h = Math.max(h, -80);
  if (bi && bi.fixed) { h = tHoleCarve(x, z, h, _bo); if (_bo.hr) { rock = Math.max(rock, _bo.hr); cliff = 0; } }   // le Grand Trou Bleu (sous le plancher)
  // posidonie : prairies sur le sable entre −3 et −28 m
  const pm = pfbm(x * 0.025 + 11, z * 0.025 - 4, 3) + pfbm(x * 0.09, z * 0.09, 2) * 0.25;
  out.posi = h < -2.5 && h > -30 ? smooth(0.0, 0.14, pm) * smooth(-2.5, -5, h) * smooth(-30, -24, h) * (1 - rock) * (1 - out.bt) : 0;   // pas de posidonie sous les tropiques
  out.h = h + out.posi * 0.6; out.rock = clamp(rock); out.cliff = cliff;
  return out;
}
const procH = (x, z) => procSample(x, z).h;
// le monde entier : grille de l'île de départ au centre, monde généré ailleurs
const inStart = (x, z) => Math.abs(x) < HN / 2 - 3 && Math.abs(z) < HN / 2 - 3;
function worldH(x, z) { return inStart(x, z) ? sampleGrid(HMAP, x, z) : procH(x, z); }
// ──── 01c-tropique.js
const TROP = (() => {
  const x = 1820, z = -820, l = Math.hypot(x, z), ux = -x / l, uz = -z / l;   // u : vers le départ
  const T = { x, z, type: 'tropicale', bi: 0, fixed: true, name: 'Île Émeraude', ux, uz, wx: -uz, wz: ux,
    Au: 250, Aw: 285, Rr: 1.8, H: 128, s: 0, asp: 1, ca: 1, sa: 0, lakes: [] };
  T.reach = T.Aw * T.Rr * 1.3 + 230;   // au-delà du tombant, le fond rejoint celui du monde généré
  return T;
})();
const tLoc = (x, z) => { const dx = x - TROP.x, dz = z - TROP.z; return [dx * TROP.ux + dz * TROP.uz, dx * TROP.wx + dz * TROP.wz]; };
const tW = (u, w) => [TROP.x + u * TROP.ux + w * TROP.wx, TROP.z + u * TROP.uz + w * TROP.wz];
// pitons (u, w, hauteur, rayon, exposant) : le grand piton derrière la cascade, un second au sud, des épaulements
const T_PEAKS = [
  { u: -45, w: 55, h: 128, r: 215, e: 1.35, name: 'Mont Hiva' }, { u: -62, w: -132, h: 98, r: 150, e: 1.4, name: 'Pic du Sud' },
  { u: 2, w: 16, h: 95, r: 165, e: 1.15 }, { u: 38, w: 178, h: 62, r: 112, e: 1.3 }, { u: 85, w: -74, h: 58, r: 110, e: 1.3 },
  { u: -140, w: 40, h: 70, r: 120, e: 1.3 },
];
// ── la vallée : axe (u → w), fond, largeur, raideur des parois
const T_AXIS = [[-30, 30], [-10, 24], [10, 18], [30, 13], [45, 12], [53, 11], [70, 14], [90, 18], [110, 12], [130, 5], [150, -4], [170, -10], [190, -9], [210, -4], [230, 3], [250, 8], [275, 10], [300, 10]];
function tInterp(K, u) {
  if (u <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++) if (u <= K[i][0]) { const a = K[i - 1], b = K[i], t = (u - a[0]) / (b[0] - a[0]); return lerp(a[1], b[1], t * t * (3 - 2 * t) * 0.35 + t * 0.65); }
  return K[K.length - 1][1];
}
const T_CRATER = { u: -45, w: 55, r: 46, top: 116, d: 38, rim: 6 };   // cratère du mont Hiva (u, w, rayon, niveau du bord, profondeur, bourrelet)
const T_LIP = 40, T_CLIFF = 3.2, T_UP0 = 44;          // rebord de la cascade (u), largeur de la chute de la paroi, altitude du rebord
const T_POOL = { u: 51, r: 10.5, L: 14.3, d: 3.4 };   // bassin au pied de la cascade (sa rive amont mord dans la falaise)
// surface de la rivière (u → m) : rapides entre 80 et 115
const T_RIV = [[62, 14.25], [72, 13.9], [82, 12.9], [92, 10.9], [102, 9.6], [115, 8.1], [140, 5.7], [175, 3.2], [210, 1.55], [238, 0.45], [252, -0.1], [290, -0.4]];
const tValleyW = u => tInterp(T_AXIS, u);
const tUpper = u => T_UP0 + (T_LIP - u) * 0.52;                              // fond de la haute vallée (au-dessus de la cascade)
const tRivS = u => tInterp(T_RIV, u);
// point d'impact de la chute (parabole : vitesse au rebord 2,2 m/s)
const T_FALL_U = T_LIP - 0.3 + 2.2 * Math.sqrt(2 * (T_UP0 - 0.2 - T_POOL.L) / 9.81);
// ── la grotte sous la cascade : repère (u, w' = w − axe de la vallée au pied de la chute, y)
//    On n'y entre qu'en plongée : un puits s'ouvre au fond du bassin, près du pied de la chute ; il descend
//    à ~8 m, file sous la falaise (intacte : rien ne se voit d'en haut) et remonte dans une immense salle
//    creusée sous la montagne, autour d'un lac intérieur (même niveau que le bassin). La grille n'est creusée
//    qu'au puits ; tout le reste est un volume de roche enfoui (06b).
const T_CAVE = { wc: 0, L: T_POOL.L,
  tube: [[44, -3.2, 0.6], [39, -3.2, 0.6], [35, -3, 0.5], [31, -2.5, 0.4]],   // (u, w', y − L) : un passage à fleur d'eau, ouvert derrière la chute (demande : on y entre en nageant en surface)
  tR: 2.6, tRy: 2.2, shR: 5.2, pitR: 6.6,   // siphon (rayons), puits (rayon), entonnoir dans la grille
  // salle : plusieurs chambres fondues (ellipsoïdes, y − L) — la nef, le fond haut, la galerie latérale
  halls: [{ u: 17, w: -3, rU: 17, rW: 13, y: 4, rY: 12 }, { u: 1, w: 2, rU: 10, rW: 10, y: 6, rY: 13 }, { u: 21, w: -16.5, rU: 12, rW: 6, y: 2, rY: 6.5 }],
  lake: { u: 21, w: -3, rU: 12.5, rW: 8 },                    // lac intérieur (le reste : grèves de galets, gours)
  pil: [[11, -11, 1.6], [6.5, 3.5, 1.2], [27.5, 5.5, 1], [16.5, 6.5, 0.8], [29, -12.5, 0.9], [-4, -4, 1.4]] };   // piliers (u, w', r)
T_CAVE.wc = tInterp(T_AXIS, T_FALL_U);
const tSegD = (u, w, a) => { const [u0, w0, u1, w1] = a, du = u1 - u0, dw = w1 - w0, l2 = du * du + dw * dw, t = l2 > 1e-6 ? clamp(((u - u0) * du + (w - w0) * dw) / l2) : 1; return [Math.hypot(u - u0 - du * t, w - w0 - dw * t), t]; };
// siphon : distance en plan à son axe (− rayon) et hauteur de son plancher au plus près (le plus bas à égalité : le puits)
function tTubePlan(u, wp) {
  const T = T_CAVE.tube; let best = 99, fy = 0;
  for (let k = 0; k < T.length - 1; k++) { const a = T[k], b = T[k + 1], [d, t] = tSegD(u, wp, [a[0], a[1], b[0], b[1]]), y = lerp(a[2], b[2], t); if (d < best - 0.01 || (d < best + 0.01 && y < fy)) { best = Math.min(best, d); fy = y; } }
  return [best - T_CAVE.tR, T_CAVE.L + fy - T_CAVE.tRy];
}
// siphon : distance 3D (y aplati : section ovale)
function tTubeD(u, wp, y) {
  const T = T_CAVE.tube, ky = T_CAVE.tR / T_CAVE.tRy, yy = (y - T_CAVE.L) * ky; let best = 99;
  for (let k = 0; k < T.length - 1; k++) {
    const a = T[k], b = T[k + 1], du = b[0] - a[0], dw = b[1] - a[1], dy = (b[2] - a[2]) * ky;
    const t = clamp(((u - a[0]) * du + (wp - a[1]) * dw + (yy - a[2] * ky) * dy) / (du * du + dw * dw + dy * dy));
    best = Math.min(best, Math.hypot(u - a[0] - du * t, wp - a[1] - dw * t, yy - a[2] * ky - dy * t));
  }
  return best - T_CAVE.tR;
}
// en plan : < 1 dans une des chambres
const tHallPlan = (u, wp) => { let m = 99; for (const H of T_CAVE.halls) m = Math.min(m, Math.hypot((u - H.u) / H.rU, (wp - H.w) / H.rW)); return m; };
// sol de la salle : fond du lac (−4,4 m), grèves de galets qui remontent vers les parois, gradins de gours au bord de l'eau
function tHallFloor(u, wp) {
  const K = T_CAVE.lake, d = Math.hypot((u - K.u) / K.rU, (wp - K.w) / K.rW) + noise(u * 0.11 - 3, wp * 0.11) * 0.12, k = smooth(0.55, 1.3, d);
  const gours = k > 0.85 && k < 0.999 ? (Math.floor(k * 9) / 9 - k) * 0.5 : 0;   // petits ressauts concentriques
  return T_CAVE.L + lerp(-4.4, 0.75, k) + gours + 0.25 * noise(u * 0.3 + 7, wp * 0.3) + 0.12 * noise(u * 1.1, wp * 1.1 - 4) + 0.45 * smooth(1.3, 2.3, d);
}
// le puits : distance en plan à son bord (99 loin), pour la grille (creux) et les décors (rien au-dessus)
const tCavePD = (u, w) => u > 37.5 && u < 45 ? tTubePlan(u, w - T_CAVE.wc)[0] : 99;   // l'entrée : distance en plan au bord du passage (99 loin)
const T_MOUTH = { u: 40.3, w: -3.2, rw: 2.5, ry: 2.1, y: 0.6 };   // la bouche du passage dans la face de la falaise (le shader du sol y perce la paroi)
const tCaveNear = (u, w) => u > -15 && u < 57 && Math.abs(w - T_CAVE.wc + 5) < 22;
// sol sous la montagne (salle, siphon) pour qui s'y trouve (y sous la voûte) ; null ailleurs
function tCaveFloorAt(x, z, y) {
  if (Math.abs(x - TROP.x) > 400 || Math.abs(z - TROP.z) > 400) return null;
  if (y === undefined || y > T_CAVE.L + 22) return null;   // sans hauteur : la surface (décors, bateau)
  const [u, w] = tLoc(x, z); if (!tCaveNear(u, w)) return null;
  const wp = w - T_CAVE.wc;
  // large (la roche, c'est caveSDF) ; là où le siphon passe sous la salle ou le bassin, son plancher pour qui est dedans
  let f = tHallPlan(u, wp) < 1.12 ? tHallFloor(u, wp) : null;
  const [d, fy] = tTubePlan(u, wp);
  if (d < 1.5 && u < 40.6 && y < fy + 2 * T_CAVE.tRy + 0.2) f = f === null ? fy : Math.min(f, fy);   // dans la montagne seulement (dehors : le fond du bassin)
  return f;
}
// sol « d'avant le puits », pour le volume de roche
const _tnc = { noCave: true };
const tCaveH0 = (x, z) => tropShape(x, z, _tnc);
const tCaveRoof = () => null;   // (plus de dessus de grotte où marcher : la falaise est intacte)
function tFloor(u) {
  if (u < T_LIP) return tUpper(u) + Math.max(0, -12 - u) * 1.6;            // tête de la haute vallée : elle remonte
  if (u < T_LIP + T_CLIFF) { const k = (u - T_LIP) / T_CLIFF; return lerp(T_UP0, T_POOL.L + 0.45, k * k * (3 - 2 * k)); }   // paroi de la cascade
  if (u < 62) return T_POOL.L + 0.45;
  return tRivS(u) + lerp(1.25, 0.55, smooth(110, 250, u));
}
const tFw = u => u < T_LIP ? 8 : u < 66 ? 15 : lerp(11, 30, smooth(80, 245, u));                     // demi-largeur du fond
const tWallK = u => u < T_LIP ? 1.05 : u < 70 ? 2.3 : lerp(1.25, 0.32, smooth(90, 240, u));          // raideur des parois
// le bassin = un lac d'eau douce (même machinerie que les lacs de montagne : lakeAt, seaLevel, brouillard sous l'eau)
{
  const [px, pz] = tW(T_POOL.u, tValleyW(T_POOL.u)), rot = Math.atan2(TROP.uz, TROP.ux);
  TROP.lakes.push({ x: px, z: pz, r: T_POOL.r, L: T_POOL.L, d: T_POOL.d, e: 0.82, ca: Math.cos(rot), sa: Math.sin(rot), sd: 17.3, trop: true });
  // lac de la grotte (sous la montagne) : même niveau ; ellipse ronde qui couvre la salle et le siphon.
  // Elle déborde sous le relief : sans effet en surface (le sol y est bien plus haut), jamais sur les cartes.
  const cu = 18, cr = 32, [cx, cz] = tW(cu, T_CAVE.wc - 5);   // couvre salle et siphon (u −14..50)
  TROP.lakes.push({ x: cx, z: cz, r: cr, L: T_POOL.L, d: 0, e: 15 / cr, ca: Math.cos(rot), sa: Math.sin(rot), sd: 0, trop: true, cave: true, round: true });
}
const T_CAMP = { u: 226, w: 44 };                     // le vieux campement, sur la plaine près de l'embouchure
{ const [x, z] = tW(T_CAMP.u, T_CAMP.w); T_CAMP.x = x; T_CAMP.z = z; }
// motus : îlots de sable sur le récif (angle dans l'ellipse du récif, demi-étendue angulaire, hauteur)
const T_MOTU = [{ a: 0.95, s: 0.17, h: 1.9, name: 'Motu Iti' }, { a: 1.95, s: 0.34, h: 2.4, name: 'Motu Roa' }, { a: 2.95, s: 0.12, h: 1.6 }, { a: -1.25, s: 0.38, h: 2.6, name: 'Motu Tahi' }, { a: -2.35, s: 0.15, h: 1.8 }];
// baies (angle, demi-étendue, profondeur) et caps : la côte n'est pas un ovale
const T_BAYS = [{ a: 1.45, s: 0.3, k: 0.2, name: 'Baie des Tortues' }, { a: -2.2, s: 0.22, k: 0.17 }, { a: 2.75, s: 0.16, k: 0.12 }, { a: -0.75, s: 0.14, k: 0.1 }];
const T_CAPES = [{ a: 0.62, s: 0.1, k: 0.13 }, { a: 2.25, s: 0.12, k: 0.15, name: 'Pointe Noire' }, { a: -1.55, s: 0.11, k: 0.14 }, { a: -2.85, s: 0.1, k: 0.1 }];
const tBump = (a, B) => { let k = 0; for (const b of B) { const d = Math.abs(angDiffW(a, b.a)) / b.s; if (d < 1) k += b.k * (1 - d * d) ** 2; } return k; };
const tCoastF = a => 1 + ((0.13 * noise(Math.cos(a) * 1.7 + 3.1, Math.sin(a) * 1.7 - 1.3) + 0.07 * noise(Math.cos(a) * 4.1 - 2, Math.sin(a) * 4.1 + 7) + 0.03 * noise(Math.cos(a) * 9 + 5, Math.sin(a) * 9))
  - tBump(a, T_BAYS) + tBump(a, T_CAPES)) * smooth(0.06, 0.4, Math.abs(a));
// le récif : plus loin sous le vent (au sud-ouest), plus près au vent
const tReefF = a => 1 + 0.11 * noise(Math.cos(a) * 1.6 + 11, Math.sin(a) * 1.6 + 4) + 0.04 * noise(Math.cos(a) * 5 - 5, Math.sin(a) * 5) + 0.1 * Math.cos(a - 0.35) + 0.035 * Math.cos(2 * a + 1.1) - 0.3 * tBump(a, T_CAPES);
// distance (m, signée) à l'axe de la rivière et infos du cours d'eau en (u, w) ; null hors du lit
function tRiver(u, w) {
  if (u < -8 || u > 300) return null;
  const d = Math.abs(w - tValleyW(u));
  if (u < T_LIP) { const rw = 1.15; return d < rw + 4 ? { d, rw, S: tUpper(u) - 0.22, dp: 0.42, up: true } : null; }
  if (u < 62) return null;
  const rw = lerp(1.7, 4.6, smooth(64, 250, u));
  return d < rw + 6 ? { d, rw, S: tRivS(u), dp: lerp(0.55, 0.95, smooth(64, 250, u)), up: false } : null;
}
// creuse un lac (bassin) : copie de la cuvette / rive des lacs de montagne
function lakeCarve(L, h, x, z) {
  if ((x - L.x) ** 2 + (z - L.z) ** 2 > (L.r * 4.2) ** 2) return [h, 0];
  const sl = lakeS(L, x, z); if (sl > 2.9) return [h, 0];
  if (sl < 1) { const k = 0.8 + 0.25 * fbm(x * 0.04 + L.sd, z * 0.04 - L.sd, 2); h = L.L - 0.15 - L.d * (1 - Math.pow(sl, 1.6)) * k; }
  else { const bank = L.L + 0.05 + (sl - 1) * L.r * 0.08; h = h > bank ? bank + (h - bank) * smooth(1.0, 2.3, sl) : lerp(bank, h, smooth(1.5, 2.9, sl)); }
  return [h, smooth(1.25, 0.95, sl)];
}
// le bassin de la cascade : fosse d'érosion sous la chute, gradins de basalte, rive amont = la falaise
// (on n'adoucit que les rives basses : la falaise tombe droit dans l'eau)
function tPoolCarve(L, h, x, z, u, w) {
  if ((x - L.x) ** 2 + (z - L.z) ** 2 > (L.r * 3.4) ** 2) return [h, 0];
  const sl = lakeS(L, x, z); if (sl > 2.6) return [h, 0];
  if (sl < 1) {
    const pi = Math.hypot(u - T_FALL_U, w - T_CAVE.wc);
    let dq = L.d * (1 - Math.pow(sl, 2.2)) * (0.85 + 0.3 * fbm(x * 0.05 + 3, z * 0.05, 2)) + 3.4 * smooth(7.5, 0.5, pi) * smooth(1, 0.72, sl);
    const st = 0.7, f = dq / st, k = Math.floor(f);
    dq = lerp(dq, (k + smooth(0.55, 0.95, f - k)) * st, 0.7 * smooth(0.3, 1.4, dq));   // gradins
    return [L.L - 0.12 - dq, 1];
  }
  const low = smooth(L.L + 5, L.L + 2, h), bank = L.L + 0.05 + (sl - 1) * L.r * 0.08;
  const hb = h > bank ? bank + (h - bank) * smooth(1.0, 2.3, sl) : lerp(bank, h, smooth(1.5, 2.6, sl));
  return [lerp(h, hb, low), smooth(1.25, 0.95, sl)];
}
// ── le relief ; o reçoit rock (corail / récif), w (poids du biome), rep (part de l'île face au fond généré), lake, et e (m depuis le récif)
function tropShape(x, z, o) {
  const [u, w] = tLoc(x, z);
  const ar = Math.atan2(w / TROP.Aw, u / TROP.Au), rn = Math.hypot(u / TROP.Au, w / TROP.Aw);
  // ── la terre : plaine côtière, puis le massif
  const t = rn / tCoastF(ar);
  let land = t < 1 ? 0.35 + 2.6 * smooth(1, 0.82, t) + 0.9 * fbm(x * 0.03, z * 0.03, 2) * smooth(0.97, 0.84, t) : 0.35 - (t - 1) * TROP.Au * 0.085;
  let m = 50 * Math.pow(smooth(0.86, 0.12, t), 1.2);
  // pitons : sommet arrondi (rayon de courbure ~20 % du rayon), réunis par un max doux (cols arrondis, pas d'arêtes vives)
  for (const p of T_PEAKS) {
    const c = p.r * 0.2, d = Math.hypot(Math.hypot(u - p.u, w - p.w), c) - c, R = p.r * 1.04 - c;
    if (d < R) { const v = p.h * Math.pow(1 - d / R, p.e), kk = 14, hh = clamp(0.5 + 0.5 * (v - m) / kk); m = lerp(m, v, hh) + kk * hh * (1 - hh); }
  }
  if (m > 0.5) {
    // crêtes cannelées : sillons qui rayonnent autour du massif (moins marqués au-dessus de la cascade)
    const cu = u + 30, cw = w - 20, ang = Math.atan2(cw, cu), rr = Math.hypot(cu, cw);
    const fl = ridged(ang * 4.4 + fbm(x * 0.006, z * 0.006, 2) * 1.2, rr * 0.01 + 3.3, 2);
    const keep = smooth(25, 85, Math.hypot(u - 38, w - 12));
    m *= 1 + (fl - 0.62) * 0.38 * smooth(0.1, 0.5, t) * keep * smooth(0, 40, m) * smooth(125, 70, m);   // sillons doux, pas sur les sommets
    m += fbm(x * 0.035 + 4, z * 0.035, 2) * 1.3 * smooth(2, 15, m);
    const edge = 0.76 + 0.2 * noise(Math.cos(ar) * 1.3 + 9, Math.sin(ar) * 1.3 - 2) - 0.25 * smooth(0.5, 0.05, Math.abs(ar));   // promontoires ; pas au bout de la vallée
    m *= smooth(edge + 0.2, edge - 0.14, t);
  }
  land += m;
  // ── cratère d'un ancien volcan au sommet du mont Hiva (demande) : une cuvette fermée, bordée d'un bourrelet
  { const C = T_CRATER, du = u - C.u, dw = w - C.w, a = Math.atan2(dw, du), q = Math.hypot(du, dw) / (C.r * (1 + 0.1 * noise(Math.cos(a) * 1.5 + 3, Math.sin(a) * 1.5 - 7)));
    if (q < 1.8) {
      land += C.rim * Math.exp(-(((q - 1) / 0.24) ** 2));                                   // bourrelet du cratère
      const bowl = C.top - C.d * Math.pow(Math.max(0, 1 - q * q), 0.7) + fbm(x * 0.05 + 2, z * 0.05, 2) * 0.8;   // fond plat qui remonte vers le bord
      if (q < 1.1 && bowl < land) land = lerp(land, bowl, smooth(1.1, 0.92, q));
    } }
  // ── la vallée de la cascade
  let lake = 0, rock = 0;
  if (u > -60 && u < 300) {
    const vd = Math.abs(w - tValleyW(u)), hv = tFloor(u) + tWallK(u) * Math.pow(Math.max(0, vd - tFw(u)), 1.22);
    if (hv < land) land = hv;
    const P = TROP.lakes[0]; const [lh, lk] = tPoolCarve(P, land, x, z, u, w); land = lh; lake = lk;
    const rv = tRiver(u, w);
    if (rv) {   // lit de la rivière : creux sous la surface, berges qui remontent
      const bed = rv.d < rv.rw ? rv.S - rv.dp * (1 - (rv.d / rv.rw) ** 2) - 0.05 : rv.S + 0.18 + (rv.d - rv.rw) * (rv.up ? 0.5 : 0.32);
      if (bed < land) land = bed;
      lake = Math.max(lake, smooth(rv.rw + 0.6, rv.rw - 0.4, rv.d) * (rv.S > 0.3 ? 1 : 0));
    }
  }
  // l'entrée de la grotte, derrière la chute
  let caveRock = 0;
  if (!(o && o.noCave) && tCaveNear(u, w)) { const pd = tCavePD(u, w); if (pd < 0.8 && u > 40.65) { land = Math.min(land, lerp(T_CAVE.L - 1.7, land, smooth(-0.6, 0.8, pd))); caveRock = 1; } }   // un chenal dans le bassin jusqu'au pied de la falaise ; la falaise reste entière (le sol y ouvre une fenêtre, 03)
  // le campement : un replat
  { const d = Math.hypot(x - T_CAMP.x, z - T_CAMP.z); if (d < 11) land = lerp(land, 1.75 + 0.1 * noise(x * 0.3, z * 0.3), smooth(11, 6, d)); }
  // ── le lagon : sable corallien, trous bleus, patates de corail
  const lf0 = -3.3 + 1.0 * fbm(x * 0.012 + 2, z * 0.012, 3) - 2.8 * smooth(0.15, 0.55, fbm(x * 0.0045 + 5, z * 0.0045 - 3, 2));
  const bz = smooth(0.0, 0.35, fbm(x * 0.007 - 8, z * 0.007 + 1, 2)), bb = Math.max(0, ridged(x * 0.036 + 3, z * 0.036 - 1, 3) - 0.6) / 0.27;
  const bom = Math.min(Math.pow(bb, 0.7) * 3.4 * bz, -0.7 - lf0);
  const lf = lf0 + Math.max(0, bom);
  rock = smooth(0.15, 0.6, bb * bz) * smooth(0.3, 1.2, bom);
  // ── le récif-barrière
  const tr = rn / (TROP.Rr * tReefF(ar)), e = (tr - 1) * TROP.Rr * lerp(TROP.Au, TROP.Aw, Math.abs(Math.sin(ar)));
  const top = -0.5 + 0.3 * noise(x * 0.06, z * 0.06) + 0.15 * noise(x * 0.21 + 3, z * 0.21);
  let h;
  if (e > 12) {
    // dehors : pente à éperons et sillons, puis le tombant
    const groove = Math.sin(ar * 95 + noise(x * 0.02, z * 0.02) * 3) * 1.3 * smooth(12, 22, e) * smooth(44, 32, e);
    h = top - (e - 12) * 0.42 + groove;
    if (e > 37) h = Math.min(h, top - 10.5 - (e - 37) * 2.9 + noise(x * 0.04, z * 0.04) * 3);
    rock = Math.max(rock, smooth(10, 18, e) * smooth(140, 90, e));
  } else {
    const inner = Math.max(lf, land);
    const rs = e < -36 ? -99 : e < -12 ? lerp(lf, top, smooth(-36, -12, e)) : top;
    h = Math.max(inner, rs);
    rock = Math.max(rock, smooth(-30, -12, e) * (land < -0.2 ? 1 : 0));
  }
  // motus de sable sur le récif
  let motu = 0;
  for (const M of T_MOTU) {
    const k = smooth(M.s, M.s * 0.4, Math.abs(angDiffW(ar, M.a))); if (k <= 0) continue;
    const half = (12 + 14 * k) * (0.75 + 0.5 * noise(ar * 18 + M.a * 7, 3.7)), b = Math.max(0, 1 - ((e - 3) / half) ** 2);
    if (b > 0) { h = Math.max(h, -0.6 + (M.h + 0.6) * Math.pow(b, 0.55) * k + fbm(x * 0.05, z * 0.05, 2) * 0.3 * k); motu = Math.max(motu, k * b); }
  }
  rock *= 1 - smooth(0.05, 0.4, motu);
  // la passe : une brèche dans le récif face au départ, un chenal qui rejoint l'embouchure
  const pf = smooth(34, 17, Math.abs(w - 9)) * smooth(262, 300, u);
  if (pf > 0) {
    const ph = e < -12 ? lerp(-6.5, -14.5, smooth(-110, -12, e)) : -14.5 - (e + 12) * 0.2 + noise(x * 0.05, z * 0.05) * 1.5;
    const ph2 = e > 37 ? Math.min(ph, top - 10.5 - (e - 37) * 2.9) : ph;
    h = e < -12 ? Math.min(h, lerp(h, ph2, pf)) : lerp(h, ph2, pf);
    rock *= 1 - pf * 0.8;
  }
  h = Math.max(h, -80);
  rock = Math.max(rock, caveRock);
  if (o) {
    o.rock = clamp(rock); o.lake = lake; o.e = e; o.motu = motu;
    o.w = smooth(TROP.reach - 40, TROP.reach - 160, Math.hypot(x - TROP.x, z - TROP.z));
    o.rep = smooth(170, 70, e);
  }
  return h;
}
// ── le Grand Trou Bleu : un aven effondré au milieu du lagon (côté Motu Iti), rond, 64 m de large, 236 m de fond.
//  Un anneau de corail l'entoure à fleur d'eau ; dedans, la paroi tombe à pic, avec deux vires (−14 et −42 m),
//  un talus d'éboulis vers −95 m, puis un entonnoir qui se resserre jusqu'au fond de vase (le noir complet).
//  Appliqué après le plancher de −80 m du monde généré (procSample).
const T_HOLE = (() => { const a = 0.35, rn = 1.5, [x, z] = tW(TROP.Au * rn * Math.cos(a), TROP.Aw * rn * Math.sin(a)); return { x, z, R: 32, bottom: -236, name: 'le Grand Trou Bleu' }; })();
// profil (rayon relatif s → hauteur), du bord vers le centre
const T_HOLE_PROF = [[1.0, -1.8], [0.975, -13.6], [0.905, -14.6], [0.87, -41], [0.79, -42.6], [0.745, -93], [0.63, -99], [0.35, -226], [0.2, -234], [0, -236]];
const tHoleIn = (x, z, k = 1) => Math.abs(x - T_HOLE.x) < T_HOLE.R * k && Math.abs(z - T_HOLE.z) < T_HOLE.R * k && Math.hypot(x - T_HOLE.x, z - T_HOLE.z) < T_HOLE.R * k;
function tHoleCarve(x, z, h, o) {
  if (o) o.hr = 0;
  const T = T_HOLE, dx = x - T.x, dz = z - T.z; if (Math.abs(dx) > T.R * 1.6 || Math.abs(dz) > T.R * 1.6) return h;
  const D = Math.hypot(dx, dz), a = Math.atan2(dz, dx);
  const rr = T.R * (1 + 0.06 * noise(Math.cos(a) * 1.3 + 40, Math.sin(a) * 1.3 - 7) + 0.025 * noise(Math.cos(a) * 5 - 3, Math.sin(a) * 5 + 2)), s = D / rr;
  if (s >= 1) {   // l'anneau de corail : il affleure presque, découpé en têtes
    const k = smooth(1.5, 1.04, s), rim = -1.1 + 0.45 * noise(x * 0.18, z * 0.18) - 0.6 * Math.max(0, noise(x * 0.07 + 5, z * 0.07));
    if (k > 0 && rim > h) h = lerp(h, rim, k);
    if (o) o.hr = k * 0.9;
    return h;
  }
  const Pf = T_HOLE_PROF; let y = Pf[Pf.length - 1][1];
  for (let i = 1; i < Pf.length; i++) if (s >= Pf[i][0]) { const [s0, y0] = Pf[i - 1], [s1, y1] = Pf[i], t = (s0 - s) / (s0 - s1); y = lerp(y0, y1, t); break; }
  // paroi : strates et bosses ; fond : vase à peine ondulée
  if (s > 0.35) y += 0.9 * noise(x * 0.3 + y * 0.05, z * 0.3) + 0.5 * noise(a * 9, y * 0.12);
  else y += 0.4 * noise(x * 0.08, z * 0.08);
  if (o) o.hr = s > 0.33 ? 1 : 0.15;
  return Math.min(h, y);
}
const angDiffW = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

self.onmessage = ({ data: [j0, j1] }) => {
  const n = (j1 - j0) * HN, H = new Float32Array(n), R = new Uint8Array(n), P = new Uint8Array(n);
  genRows(j0, j1, H, R, P);
  self.postMessage({ j0, H, R, P }, [H.buffer, R.buffer, P.buffer]);
};
