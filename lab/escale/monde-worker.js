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
  { id: 'phare', x: 252, z: -26, r: 24, h: 10, cliff: 1, rot: Math.PI },   // rot : l'îlot et tout ce qu'il porte pivotent autour de son centre
  { id: 'moine1', x: 57, z: 157, r: 9, h: 19, cliff: 1, peak: { e: 1.15, rot: 0.55, ax: -0.12, az: 0.05 } },   // les deux frères : pyramides de roche nue
  { id: 'moine2', x: 81, z: 172, r: 8.5, h: 15, cliff: 1, peak: { e: 1.45, rot: 0.55, ax: -0.3, az: -0.05 } },
  { id: 'sable', x: -238, z: -128, r: 30, h: 2.6, cliff: 0 },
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
  f -= smooth(230, 360, r + fbm(x * 0.01, z * 0.01, 2) * 40) * 10;
  return Math.max(f, DEEP);
}
// lignes j0..j1 de la grille (hauteur, roche, posidonie) : calculées en parallèle dans des Workers (monde-worker.js),
// ou ici même si les Workers ne sont pas disponibles
function genRows(j0, j1, H, Rk, Po) {
  for (let j = j0; j < j1; j++) for (let i = 0; i < HN; i++) {
    const x = HO + (i + 0.5) * HC, z = HO + (j + 0.5) * HC, k = (j - j0) * HN + i, r = Math.hypot(x, z);
    if (r >= START_R1) { const p = procSample(x, z); H[k] = p.h; Rk[k] = p.rock * 255; Po[k] = p.posi * 255; continue; }   // au-delà du fondu : seulement le monde généré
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
    if (r >= START_R0) { const t = smooth(START_R0, START_R1, r), p = procSample(x, z); H[k] = lerp(H[k], p.h, t); Rk[k] = lerp(Rk[k], p.rock * 255, t); Po[k] = lerp(Po[k], p.posi * 255, t); }   // l'île de départ se fond dans le monde généré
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
const START_R0 = 330, START_R1 = 480;     // fondu entre l'île de départ et le monde généré

// ── îles (une par cellule au plus, plus ses îlots satellites)
const PROC_ISLANDS = false;   // îles générées (petites + grandes îles à biome) : désactivées pour l'instant, le large n'est qu'un océan
const CI = 520, ICELLS = new Map();
function cellIslands(i, j) {
  const k = i * 65536 + j; let L = ICELLS.get(k); if (L) return L;
  if (!PROC_ISLANDS) { ICELLS.set(k, L = []); return L; }
  L = []; const r = mulberry32(hashI(i, j, 1));
  const cx = (i + 0.5) * CI, cz = (j + 0.5) * CI;
  if (Math.hypot(cx, cz) > 820 && r() < 0.62) {
    const u = r(), R = u < 0.55 ? 18 + r() * 28 : u < 0.88 ? 50 + r() * 70 : 130 + r() * 70;
    const t = r(), type = R < 48 ? (t < 0.45 ? 'roc' : t < 0.75 ? 'sable' : 'mont') : R < 125 ? (t < 0.3 ? 'roc' : t < 0.55 ? 'sable' : t < 0.8 ? 'mont' : 'plateau') : (t < 0.45 ? 'mont' : t < 0.75 ? 'plateau' : 'roc');
    const x = (i + 0.25 + r() * 0.5) * CI, z = (j + 0.25 + r() * 0.5) * CI;
    if (biomeNear(x, z, R * 2.8 + 80)) { ICELLS.set(k, L); return L; }   // place aux grandes îles à biome
    const isl = mkIsland(x, z, R, type, r); L.push(isl);
    // îlots autour des îles moyennes et grandes
    if (R > 45) for (let n = Math.floor(r() * 4); n > 0; n--) {
      const a = r() * TAU, d = R * (1.7 + r() * 1.1), rr = 8 + r() * Math.min(26, R * 0.25);
      L.push(mkIsland(x + Math.cos(a) * d, z + Math.sin(a) * d, rr, r() < 0.6 ? 'roc' : 'sable', r));
    }
  }
  ICELLS.set(k, L); return L;
}
function mkIsland(x, z, R, type, r) {
  const H = type === 'sable' ? 1.6 + R * 0.03 + r() * 1.5 : type === 'roc' ? 6 + R * 0.12 + r() * 6 : type === 'mont' ? 12 + R * 0.42 * (0.7 + r() * 0.5) : 10 + R * 0.16 + r() * 8;
  const asp = 0.5 + r() * 0.5, rot = r() * Math.PI;   // allongement et orientation
  return { x, z, R, type, H, s: r() * 100, asp, ca: Math.cos(rot), sa: Math.sin(rot), reach: R * 2.8, cliff: type === 'roc' || type === 'plateau' ? 1 : type === 'mont' ? 0.45 : 0 };
}
// hauteur d'une île en (x, z) ; -999 hors d'influence. Le dessous continue en pente jusqu'au fond.
function islandAt(it, x, z) {
  const ux = x - it.x, uz = z - it.z;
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
    else h = H * smooth(0, 0.14, q) * (0.92 + 0.08 * n) + Math.max(0, rg - 0.7) * 6;
  } else {
    const e = t - 1;
    h = it.cliff > 0.5 ? -(3 + e * Rt * 0.9) : it.type === 'mont' ? -(1 + e * Rt * 0.45) : -(e * Rt * 0.12 + e * e * Rt * 0.35);
  }
  return lerp(h, -200, smooth(it.reach * 0.75, it.reach, d));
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
  if (!PROC_ISLANDS) { BCELLS.set(k, null); return null; }
  let it = null; const r = mulberry32(hashI(i, j, 9));
  const x = (i + 0.3 + r() * 0.4) * CB, z = (j + 0.3 + r() * 0.4) * CB;
  if (Math.hypot(x, z) > 1500 && r() < 0.42) {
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
function lakeF(L, a) { return clamp(1 + 0.3 * pn(Math.cos(a) * 1.1 + L.sd, Math.sin(a) * 1.1 - L.sd) + 0.14 * pn(Math.cos(a) * 2.6 - L.sd, Math.sin(a) * 2.6 + L.sd) + 0.05 * pn(Math.cos(a) * 6 + L.sd, Math.sin(a) * 6), 0.55, 1.6); }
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
const seaLevel = (x, z) => { const L = lakeAt(x, z); return L ? L.L : 0; };
// lacs dont le disque touche une zone carrée (pour les cartes)
function lakesIn(cx, cz, half) {
  const out = [];
  for (let i = Math.floor((cx - half) / CB) - 1; i <= Math.floor((cx + half) / CB) + 1; i++) for (let j = Math.floor((cz - half) / CB) - 1; j <= Math.floor((cz + half) / CB) + 1; j++) {
    const it = biomeCell(i, j); if (it) for (const L of it.lakes) if (Math.abs(L.x - cx) < half + L.r * 1.7 && Math.abs(L.z - cz) < half + L.r * 1.7) out.push(L);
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
const PS = { h: 0, rock: 0, posi: 0, cliff: 0, bt: 0, bm: 0, bj: 0, lake: 0 };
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
  let cliff = 0;
  const ci = Math.floor(x / CI), cj = Math.floor(z / CI);
  for (let a = ci - 1; a <= ci + 1; a++) for (let b = cj - 1; b <= cj + 1; b++) for (const it of cellIslands(a, b)) {
    if (Math.abs(x - it.x) > it.reach || Math.abs(z - it.z) > it.reach) continue;
    const ih = islandAt(it, x, z);
    if (ih > h) { h = ih; cliff = it.cliff; if (ih < 0) rock = Math.max(rock, it.cliff * smooth(-25, -3, ih)); }
  }
  // grande île à biome
  out.bt = out.bm = out.bj = out.lake = 0;
  const bi = biomeNear(x, z, 0);
  if (bi) {
    const bh = bShape(bi, x, z, _bo);
    if (bh > h) { h = bh; cliff = _bo.cliff; rock = Math.max(rock * (1 - _bo.w), _bo.rock); }
    const w = _bo.w; if (bi.bi === 0) out.bt = w; else if (bi.bi === 1) out.bm = w; else out.bj = w;
    out.lake = _bo.lake;
  }
  h = Math.max(h, -80);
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

self.onmessage = ({ data: [j0, j1] }) => {
  const n = (j1 - j0) * HN, H = new Float32Array(n), R = new Uint8Array(n), P = new Uint8Array(n);
  genRows(j0, j1, H, R, P);
  self.postMessage({ j0, H, R, P }, [H.buffer, R.buffer, P.buffer]);
};
