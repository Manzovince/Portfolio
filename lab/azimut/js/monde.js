// Ce qui est posé sur le relief : ponts, forêt, rochers, chalets, points hauts, balises. Sans dépendance graphique.
import { mulberry32, noise, fbm, lerp, clamp, smooth } from './util.js?v=2';
import * as R from './relief.js?v=2';
import { MODULES, VILLAGE, LACS, REFUGE, BELVEDERES, ORIENTATIONS, LEURRES, DEPART } from './domaine.js?v=2'; import { LIEUX, BOITE, PIERRES } from './lieux.js?v=2'; import { construireVille } from './ville.js?v=2';

export const arbres = [], buissons = [], rochers = [], cailloux = [], racines = [], sauts = [], chalets = [], cairns = [], ponts = [], belvederes = [], balises = [];
const CEL = 8, grille = new Map(), cle = (i, j) => i * 4096 + j;
export const poser = o => { const k = cle(o.x / CEL | 0, o.z / CEL | 0); let g = grille.get(k); if (!g) grille.set(k, g = []); g.push(o); };
export function* voisins(x, z, r = CEL) { const i0 = (x - r) / CEL | 0, i1 = (x + r) / CEL | 0, j0 = (z - r) / CEL | 0, j1 = (z + r) / CEL | 0; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const g = grille.get(cle(i, j)); if (g) yield* g; } }
// murs : boîtes orientées (maisons, parapets, remparts), rangées dans toutes les cases qu'elles touchent. hw, hd : demi-largeurs ; a : orientation ; h : hauteur au-dessus du sol
const GM = new Map(), VIDE = []; export const murs = []; export function murer(o) { o.ca = Math.cos(o.a || 0); o.sa = Math.sin(o.a || 0); murs.push(o); const r = Math.hypot(o.hw, o.hd) + 1; for (let j = (o.z - r) / CEL | 0; j <= (o.z + r) / CEL; j++) for (let i = (o.x - r) / CEL | 0; i <= (o.x + r) / CEL; i++) { if (dansMur(o, clamp(o.x, i * CEL, (i + 1) * CEL), clamp(o.z, j * CEL, (j + 1) * CEL)) > CEL * 1.5 + 1) continue; const k = cle(i, j); let g = GM.get(k); if (!g) GM.set(k, g = []); g.push(o); } return o; }
export const mursPres = (x, z) => GM.get(cle(x / CEL | 0, z / CEL | 0)) || VIDE;
// distance signée au mur (négative dedans)
export function dansMur(o, x, z) { const dx = x - o.x, dz = z - o.z, u = Math.abs(dx * o.ca - dz * o.sa) - o.hw, v = Math.abs(dx * o.sa + dz * o.ca) - o.hd; return u > 0 && v > 0 ? Math.hypot(u, v) : Math.max(u, v); }
export const piste = id => R.pistes.find(p => p.id === id);
// point d'un sentier à la distance s, décalé de d sur le côté
export function surPiste(p, s, d = 0) { const f = clamp(s / R.PP, 0, p.pts.length - 1.001), i = f | 0, t = f - i, a = p.pts[i], b = p.pts[i + 1], dx = lerp(a.dx, b.dx, t), dz = lerp(a.dz, b.dz, t), l = Math.hypot(dx, dz) || 1; return { x: lerp(a.x, b.x, t) - dz / l * d, z: lerp(a.z, b.z, t) + dx / l * d, dx: dx / l, dz: dz / l, k: lerp(a.k, b.k, t), w: a.w }; }
// sentier le plus proche, par une grille de ses points
const GP = new Map(); export const quadriller = p => p.pts.forEach((q, i) => { const k = cle(q.x / 8 | 0, q.z / 8 | 0); if (!GP.has(k)) GP.set(k, []); GP.get(k).push({ p, i, q }); });
export function proche(x, z, r = 14, seul = null) { let m = r, o = null; const n = Math.ceil(r / 8), i0 = x / 8 | 0, j0 = z / 8 | 0; for (let j = j0 - n; j <= j0 + n; j++) for (let i = i0 - n; i <= i0 + n; i++) { const g = GP.get(cle(i, j)); if (g) for (const q of g) { if (seul && q.p !== seul) continue; const d = Math.hypot(q.q.x - x, q.q.z - z); if (d < m) { m = d; o = q; } } } return o && { p: o.p, i: o.i, s: o.i * R.PP, d: m, q: o.q }; }

// ── ponts : seuls ouvrages qui ajoutent de la hauteur au sol
const HG = new Map(); export const profil = () => 0;
function hUn(k, x, z) { const ex = x - k.x, ez = z - k.z, u = ex * k.dx + ez * k.dz, v = Math.abs(-ex * k.dz + ez * k.dx); return u < 0 || u > k.T || v > k.w / 2 ? 0 : Math.max(0, lerp(k.y0, k.y1, u / k.T) + (k.h ? k.h * (1 - (2 * u / k.T - 1) ** 2) : 0) - R.sol(x, z)); }
export function hSaut(x, z) { const g = HG.get(cle(x / 16 | 0, z / 16 | 0)); if (!g) return 0; let m = 0; for (const k of g) m = Math.max(m, hUn(k, x, z)); return m; }
export const hauteur = (x, z) => R.sol(x, z) + hSaut(x, z);
export const inscrire = k => { k.T = k.L; const r = k.T + k.w; for (let j = (k.z - r) / 16 | 0; j <= (k.z + r) / 16; j++) for (let i = (k.x - r) / 16 | 0; i <= (k.x + r) / 16; i++) { const c = cle(i, j); if (!HG.has(c)) HG.set(c, []); HG.get(c).push(k); } sauts.push(k); return k; };
// pas d'herbe au ras des lieux
export const nu = (x, z) => belvederes.some(b => Math.abs(b.x - x) < 3 && Math.abs(b.z - z) < 3) || LIEUX.some(l => l.dur && Math.hypot(l.x - x, l.z - z) < l.dur[0][2] + 0.25);
// dégager un endroit après coup : la forêt tirée au sort ne change pas ailleurs
export function degager(L, x, z, r) { for (let i = L.length - 1; i >= 0; i--) { const o = L[i]; if (Math.hypot(o.x - x, o.z - z) > r + (o.t === 'roc' ? o.s : 0)) continue; L.splice(i, 1); const g = grille.get(cle(o.x / CEL | 0, o.z / CEL | 0)), k = g ? g.indexOf(o) : -1; if (k >= 0) g.splice(k, 1); } }
// broussaille : rayon de gêne autour des buissons
export function broussaille(x, z) { for (const o of voisins(x, z, 2)) if (o.t === 'buisson' && Math.hypot(o.x - x, o.z - z) < 0.9 * o.s + 0.3) return 1; return 0; }
const libre = (x, z, e = 1.2) => { for (const o of voisins(x, z, 5)) if (o.r && Math.hypot(o.x - x, o.z - z) < o.r + e) return false; for (const o of mursPres(x, z)) if (dansMur(o, x, z) < e) return false; return R.eau(x, z) < -0.3 && R.pente(x, z) < 0.75; };
export function caler(x, z, e) { for (let r = 0; r < 26; r += 0.8) for (let a = 0; a < 12; a++) { const X = x + Math.cos(a * 0.5236 + r) * r, Z = z + Math.sin(a * 0.5236 + r) * r; if (libre(X, Z, e)) return { x: X, z: Z }; } return { x, z }; }

export function construireMonde() {
  R.construireRelief(); const r = mulberry32(4207); R.pistes.forEach(quadriller);
  // les sentiers larges enjambent les torrents, les sentes passent à gué
  for (const p of R.pistes) for (const t of R.torrents) { let m = 3, b = null; for (const q of p.pts) for (const o of t.pts) { const d = Math.hypot(q.x - o.x, q.z - o.z); if (d < m) { m = d; b = q; } } if (!b || p.g === 'tech' && p.id !== 'foret') continue; const L = 11, a = { x: b.x - b.dx * L / 2, z: b.z - b.dz * L / 2 }, c = { x: b.x + b.dx * L / 2, z: b.z + b.dz * L / 2 }; ponts.push(inscrire({ t: 'pont', bois: true, L, w: p.l + 0.7, x: a.x, z: a.z, dx: b.dx, dz: b.dz, y0: R.sol(a.x, a.z) + 0.03, y1: R.sol(c.x, c.z) + 0.03 })); }
  for (const m of MODULES) { const p = piste(m.p);
    if (m.t === 'racines') for (let s = 0; s < m.L; s += 1.1 + r() * 1.2) { const c = surPiste(p, m.s + s, (r() - 0.5) * p.l * 0.5); racines.push({ x: c.x, z: c.z, a: Math.atan2(c.dx, c.dz) + Math.PI / 2 + (r() - 0.5) * 1.1, L: p.l * (0.8 + r() * 0.9), e: 0.045 + r() * 0.05, g: r() }); }
    else for (let k = 0; k < m.L * p.l * 3; k++) { const c = surPiste(p, m.s + r() * m.L, (r() - 0.5) * (p.l + 3.4)); cailloux.push({ x: c.x, z: c.z, s: 0.08 + Math.pow(r(), 2.4) * 0.26, a: r() * 6.28, v: r() * 6 | 0 }); } }
  for (const p of R.pistes) for (let s = 6; s < p.len - 6; s += 2.2 + r() * 5) { const c = surPiste(p, s, (r() < 0.5 ? -1 : 1) * (p.l / 2 + 0.2 + r() * 0.9)); cailloux.push({ x: c.x, z: c.z, s: 0.06 + Math.pow(r(), 3) * 0.2, a: r() * 6.28, v: r() * 6 | 0 }); }
  // hameau et refuge
  const [vx, vz, vr] = VILLAGE, mur = c => { const ca = Math.cos(c.a), sa = Math.sin(c.a); for (const [u, v] of [[-1.3, -1.6], [1.3, -1.6], [-1.3, 0], [1.3, 0], [-1.3, 1.6], [1.3, 1.6]]) poser({ x: c.x + (u * ca + v * sa) * c.s, z: c.z + (-u * sa + v * ca) * c.s, r: 1.45 * c.s, t: 'mur' }); };
  [[-36, 4, 1.9], [-24, 30, 2.4], [2, 38, 3.1], [26, 32, -2.6], [38, 8, -1.7]].forEach(([x, z, a], i) => chalets.push({ x: vx + x, z: vz + z, a: a + r() * 0.3 - 0.15, y: R.sol(vx + x, vz + z), s: 1.1 + r() * 0.3, v: i }));
  chalets.push({ x: REFUGE.x, z: REFUGE.z, a: REFUGE.a, y: R.sol(REFUGE.x, REFUGE.z), s: 1.2, v: 7, refuge: true, hotel: true });
  chalets.forEach(mur); const presCh = (x, z, m) => chalets.some(c => Math.hypot(c.x - x, c.z - z) < m + 5 * c.s);
  R.eclairer(chalets.map(c => [c.x + Math.sin(c.a) * 6, c.z + Math.cos(c.a) * 6, 15]));
  // points hauts : un cairn au point le plus haut des environs
  for (const b of BELVEDERES) { let m = -1, X = b.x, Z = b.z; for (let dz = -26; dz <= 26; dz += 2) for (let dx = -26; dx <= 26; dx += 2) { const h = R.sol(b.x + dx, b.z + dz); if (h > m) { m = h; X = b.x + dx; Z = b.z + dz; } } belvederes.push({ ...b, x: X, z: Z, y: m }); cairns.push({ x: X, z: Z }); poser({ x: X, z: Z, r: 0.5, t: 'cairn' }); }
  const presB = (x, z, m) => belvederes.some(b => Math.hypot(b.x - x, b.z - z) < m) || ORIENTATIONS.some(o => o.postes.some(p => Math.hypot(p[1] - x, p[2] - z) < 2.2)) || Math.hypot(DEPART[0] - x, DEPART[1] - z) < 9;
  // forêt : feuillus en bas, sapins, puis mélèzes à la limite ; de vraies clairières et de vraies lisières, pour s'orienter
  const pas = 4.7, nx = R.TAILLE / pas, marge = { tech: 1.1, balade: 1.5 }; const eauPres = (x, z) => R.eau(x, z) > -0.35 || LACS.some(L => R.dLac(L, x, z) < 1.3);
  for (let j = 0; j < nx; j++) for (let i = 0; i < nx; i++) {
    const x = (i + r() * 0.95) * pas, z = (j + r() * 0.95) * pas, a = r(), b = r(), c = r(), d0 = r(), s0 = r(), a0 = r(); if (x < 5 || z < 5 || x > R.TAILLE - 5 || z > R.TAILLE - 5) continue; const h = R.sol(x, z), pt = R.pente(x, z); if (h > R.LIMITE_ARBRES || pt > 1.05) continue;
    let d = smooth(0.0, 0.16, fbm(x * 0.0095 + 9, z * 0.0095, 3) + 0.05) * 0.62 + 0.02; d *= smooth(R.LIMITE_ARBRES, 96, h + noise(x * 0.02, z * 0.02) * 34); const q = proche(x, z, 12); if (q && q.d < q.p.l / 2 + marge[q.p.g]) continue;
    if (a > d || eauPres(x, z) || hSaut(x, z) > 0 || presCh(x, z, 3.5) || presB(x, z, 9)) continue; const dv = Math.hypot(x - vx, z - vz); if (dv < vr + 6 && !(dv > vr - 14 && b < 0.12)) continue;
    const feu = smooth(66, 22, h + noise(x * 0.03, z * 0.03) * 30) * 0.75, mel = smooth(95, 150, h + noise(x * 0.025 + 7, z * 0.025) * 34); let v; if (c < feu) v = b < 0.42 ? 6 : 7; else if (c < feu + (1 - feu) * mel * 0.8) v = b < 0.5 ? 4 : 8; else v = b < 0.12 ? 5 : d0 * 4 | 0;
    const s = lerp(0.72, 1.25, s0) * lerp(1, 0.66, smooth(110, 178, h)), o = { x, z, y: h, s, a: a0 * 6.283, v, r: (v === 6 ? 0.24 : 0.36) * s, t: 'arbre' }; arbres.push(o); poser(o);
  }
  for (const l of LIEUX) degager(arbres, l.x, l.z, l.nu); degager(arbres, BOITE.x, BOITE.z, 2.2);
  for (const a of arbres) for (let j = Math.max(0, a.z - 6 | 0); j < Math.min(R.NH, a.z + 7); j++) for (let i = Math.max(0, a.x - 6 | 0); i < Math.min(R.N, a.x + 7); i++) { const d = Math.hypot(i - a.x, j - a.z) / 6; if (d < 1) { const k = j * R.N + i; R.BOIS[k] = Math.min(1, R.BOIS[k] + (1 - d) * 0.42); } }
  // buissons : rhododendrons en altitude, noisetiers en bas ; les traverser ralentit
  for (let k = 0; k < 15000 && buissons.length < 2400; k++) { const x = 8 + r() * (R.TAILLE - 16), z = 8 + r() * (R.TAILLE - 16), a = r(), h = R.sol(x, z); if (a > smooth(0.05, 0.4, fbm(x * 0.021 + 40, z * 0.021, 3)) || h > 235 || R.pente(x, z) > 0.95 || eauPres(x, z) || Math.hypot(x - vx, z - vz) < vr + 4 || presCh(x, z, 2) || presB(x, z, 5)) continue; const q = proche(x, z, 9); if (q && q.d < q.p.l / 2 + 1.4) continue; const o = { x, z, y: h, s: 0.6 + r() * 0.7, a: r() * 6.28, v: h > 110 ? (r() < 0.75 ? 0 : 1) : r() < 0.15 ? 0 : 1, t: 'buisson' }; buissons.push(o); poser(o); }
  // rochers : pentes raides, crêtes, quelques blocs erratiques
  for (let k = 0; k < 11000; k++) {
    const x = 8 + r() * (R.TAILLE - 16), z = 8 + r() * (R.TAILLE - 16), a = r(), h = R.sol(x, z), pt = R.pente(x, z), q = proche(x, z, 12), d = 0.022 + smooth(0.55, 1, pt) * 0.4 + smooth(165, 260, h) * 0.16;
    if (a > d || eauPres(x, z) && r() > 0.2 || Math.hypot(x - vx, z - vz) < vr + 4 || presCh(x, z, 5) || presB(x, z, 5) || hSaut(x, z) > 0) continue; const s = 0.4 + Math.pow(r(), 2.4) * 2.3; if (q && q.d < q.p.l / 2 + 0.5 + s * 0.9) continue;
    const o = { x, z, y: h, s, a: r() * 6.283, v: r() * 6 | 0, r: 0.85 * s, t: 'roc', h: 0.75 * s }; rochers.push(o); poser(o);
  }
  for (const L of [buissons, rochers]) { for (const l of LIEUX) degager(L, l.x, l.z, l.nu * 0.8); degager(L, BOITE.x, BOITE.z, 2); } for (const l of LIEUX) for (const [dx, dz, r] of l.dur || []) poser({ x: l.x + dx, z: l.z + dz, r, t: 'mur' }); for (const p of PIERRES) poser({ x: p.x, z: p.z, r: 0.42, t: 'mur' });
  construireVille();   // la ville et ses environs, après tout le reste : le vallon garde exactement les mêmes arbres
  // balises d'orientation, recalées sur un endroit où l'on peut poser le pied
  const planter = (code, x, z, def) => { const q = caler(x, z, 1), b = { code, x: q.x, z: q.z, y: R.sol(q.x, q.z), def }; balises.push(b); return b; };
  for (const o of ORIENTATIONS) o.P = o.postes.map(p => planter(...p)); for (const l of LEURRES) planter(...l);
}
