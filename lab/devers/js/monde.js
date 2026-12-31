// Ce qui est posé sur le relief : modules en bois et en terre, ponts, forêts, rochers, remontées, défis, clarines cachées. Sans dépendance graphique.
import { mulberry32, noise, fbm, lerp, clamp, smooth } from './util.js?v=23';
import * as R from './relief.js?v=23';
import { REMONTEES, MODULES, DEFIS, VILLAGE, LACS } from './domaine.js?v=23';
import { amenager } from './lieux.js?v=23'; import { tracerFreestyle } from './freestyle.js?v=23'; import { relier } from './liaisons.js?v=23'; import { tracerRoutes } from './routes.js?v=23';

export const arbres = [], buissons = [], rochers = [], cailloux = [], racines = [], sauts = [], rails = [], poteaux = [], chalets = [], defis = [], remontees = [], clarines = [], cairns = [], ponts = [];
const CEL = 8, grille = new Map(), cle = (i, j) => i * 4096 + j;
const poser = o => { const k = cle(o.x / CEL | 0, o.z / CEL | 0); let g = grille.get(k); if (!g) grille.set(k, g = []); g.push(o); }, retirer = o => { const g = grille.get(cle(o.x / CEL | 0, o.z / CEL | 0)), i = g ? g.indexOf(o) : -1; if (i >= 0) g.splice(i, 1); };
export function* voisins(x, z, r = CEL) { const i0 = (x - r) / CEL | 0, i1 = (x + r) / CEL | 0, j0 = (z - r) / CEL | 0, j1 = (z + r) / CEL | 0; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const g = grille.get(cle(i, j)); if (g) yield* g; } }
export const piste = id => R.pistes.find(p => p.id === id);
// point d'un sentier à la distance s, décalé de d sur le côté
export function surPiste(p, s, d = 0) { const f = clamp(s / R.PP, 0, p.pts.length - 1.001), i = f | 0, t = f - i, a = p.pts[i], b = p.pts[i + 1], dx = lerp(a.dx, b.dx, t), dz = lerp(a.dz, b.dz, t), l = Math.hypot(dx, dz) || 1; return { x: lerp(a.x, b.x, t) - dz / l * d, z: lerp(a.z, b.z, t) + dx / l * d, dx: dx / l, dz: dz / l, k: lerp(a.k, b.k, t), w: a.w, b: a.b }; }
// sentier le plus proche, par une grille de ses points
const GP = new Map(), quadriller = p => p.pts.forEach((q, i) => { const k = cle(q.x / 8 | 0, q.z / 8 | 0); if (!GP.has(k)) GP.set(k, []); GP.get(k).push({ p, i, q }); }); export function proche(x, z, r = 14, seul = null) { let m = r, o = null; const n = Math.ceil(r / 8), i0 = x / 8 | 0, j0 = z / 8 | 0; for (let j = j0 - n; j <= j0 + n; j++) for (let i = i0 - n; i <= i0 + n; i++) { const g = GP.get(cle(i, j)); if (g) for (const q of g) { if (seul && q.p !== seul) continue; const d = Math.hypot(q.q.x - x, q.q.z - z); if (d < m) { m = d; o = q; } } } return o && { p: o.p, i: o.i, s: o.i * R.PP, d: m, q: o.q }; }

// ── modules : hauteur ajoutée au sol. u : distance depuis le pied, le long du module
const HG = new Map(); const ease = t => 0.5 + 0.5 * Math.cos(Math.PI * clamp(t));
export function profil(k, u) {
  if (k.t === 'table') return u < k.L ? k.h * Math.pow(u / k.L, 1.7) : u < k.L + k.G ? k.h : k.h * ease((u - k.L - k.G) / k.R);
  if (k.t === 'double') { if (u < k.L) return k.h * Math.pow(u / k.L, 1.7); const v = u - k.L - k.G; return v < -0.7 ? 0 : v < 0 ? k.h * 0.94 * smooth(-0.7, 0, v) : k.h * 0.94 * ease(v / k.R); }
  if (k.t === 'drop') return k.h * (u / k.L); return k.h * Math.pow(u / k.L, 1.65);
}
// hauteur d'un rail : droit, en arc (arc-en-ciel) ou coudé
export const yRail = (r, u) => { const t = clamp(u / r.L); return lerp(r.y, r.y2, t) + (r.f === 'arc' ? r.a * Math.sin(Math.PI * t) : r.f === 'coude' ? r.a * (t < 0.33 ? t / 0.33 : t < 0.67 ? 1 - (t - 0.33) / 0.17 : (t - 1) / 0.33) : 0); };
export const longueur = k => k.L + (k.G || 0) + (k.R || 0);
function hUn(k, x, z) {
  const ex = x - k.x, ez = z - k.z, u = ex * k.dx + ez * k.dz, v = Math.abs(-ex * k.dz + ez * k.dx), T = k.T; if (u < 0 || u > T) return 0;
  if (k.t === 'pont') return v > k.w / 2 ? 0 : Math.max(0, lerp(k.y0, k.y1, u / T) - R.sol(x, z)); if (k.bois) return v > k.w / 2 ? 0 : profil(k, u);
  const e = k.e || 1; return v > k.w / 2 + e ? 0 : profil(k, u) * smooth(k.w / 2 + e, k.w / 2 - 0.1, v);
}
export function hSaut(x, z) { const g = HG.get(cle(x / 16 | 0, z / 16 | 0)); if (!g) return 0; let m = 0; for (const k of g) m = Math.max(m, hUn(k, x, z)); return m; }
export const hauteur = (x, z) => R.sol(x, z) + hSaut(x, z);
export function normaleSol(x, z, o) {
  R.normale(x, z, o); if (!HG.has(cle(x / 16 | 0, z / 16 | 0))) return o; const h = hSaut(x, z); if (h <= 0) return o;
  const e = 0.35, hx = hSaut(x + e, z), hx2 = hSaut(x - e, z), hz = hSaut(x, z + e), hz2 = hSaut(x, z - e); let gx = -o.x / o.y, gz = -o.z / o.y;
  gx += Math.abs(hx - h) < 0.4 ? (hx - h) / e : (h - hx2) / e; gz += Math.abs(hz - h) < 0.4 ? (hz - h) / e : (h - hz2) / e; const l = 1 / Math.hypot(gx, 1, gz); o.x = -gx * l; o.y = l; o.z = -gz * l; return o;
}
const inscrire = k => { k.T = longueur(k); const r = k.T + k.w; for (let j = (k.z - r) / 16 | 0; j <= (k.z + r) / 16; j++) for (let i = (k.x - r) / 16 | 0; i <= (k.x + r) / 16; i++) { const c = cle(i, j); if (!HG.has(c)) HG.set(c, []); HG.get(c).push(k); } sauts.push(k); return k; };

export function construireMonde() {
  R.construireRelief(); const r = mulberry32(4207);
  R.pistes.forEach(quadriller);
  // ponts : les sentiers faciles et rapides enjambent les torrents, les autres passent à gué
  for (const p of R.pistes) for (const t of R.torrents) { let m = 3, b = null; for (const q of p.pts) for (const o of t.pts) { const d = Math.hypot(q.x - o.x, q.z - o.z); if (d < m) { m = d; b = q; } } if (!b || p.g === 'tech') continue; const L = 13, a = { x: b.x - b.dx * L / 2, z: b.z - b.dz * L / 2 }, c = { x: b.x + b.dx * L / 2, z: b.z + b.dz * L / 2 }; ponts.push(inscrire({ t: 'pont', bois: true, L, w: p.l + 1, x: a.x, z: a.z, dx: b.dx, dz: b.dz, y0: R.sol(a.x, a.z) + 0.03, y1: R.sol(c.x, c.z) + 0.03 })); }
  for (const m of MODULES) {
    const p = piste(m.p), q = surPiste(p, m.s, m.d);
    if (m.t === 'saut' || m.t === 'table' || m.t === 'double' || m.t === 'drop') { const c = surPiste(p, m.s + m.L), l = Math.hypot(c.x - q.x, c.z - q.z) || 1; m.o = inscrire({ ...m, bois: m.t === 'drop', w: m.l || p.l * (m.t === 'drop' ? 0.8 : 0.92), x: q.x, z: q.z, dx: (c.x - q.x) / l, dz: (c.z - q.z) / l }); (p.mods ||= []).push(m); }
    else if (m.t === 'poutre' || m.t === 'tronc') { // passerelle étroite : une petite rampe devant suffit pour monter dessus
      const b = surPiste(p, m.s + m.L, m.d), l = Math.hypot(b.x - q.x, b.z - q.z), dx = (b.x - q.x) / l, dz = (b.z - q.z) / l; rails.push({ ...m, L: l, x: q.x, z: q.z, x2: b.x, z2: b.z, dx, dz, y: R.sol(q.x, q.z) + m.h, y2: R.sol(b.x, b.z) + m.h * 0.8 });
      inscrire({ t: 'rampe', bois: true, w: 1.3, L: 3, h: m.h + 0.1, x: q.x - dx * 3.1, z: q.z - dz * 3.1, dx, dz }); }
    else if (m.t === 'racines') for (let s = 0; s < m.L; s += 1.1 + r() * 1.2) { const c = surPiste(p, m.s + s, (r() - 0.5) * p.l * 0.5); racines.push({ x: c.x, z: c.z, a: Math.atan2(c.dx, c.dz) + Math.PI / 2 + (r() - 0.5) * 1.1, L: p.l * (0.8 + r() * 0.9), e: 0.055 + r() * 0.06, g: r() }); }
    else if (m.t === 'pierrier') for (let k = 0; k < m.L * p.l * 2.1; k++) { const c = surPiste(p, m.s + r() * m.L, (r() - 0.5) * (p.l + 2.6)); cailloux.push({ x: c.x, z: c.z, s: 0.1 + Math.pow(r(), 2.4) * 0.3, a: r() * 6.28, v: r() * 6 | 0 }); }
  }
  for (const p of R.pistes) if (p.c === 'secret') for (const k of [-1, 1]) { const q = surPiste(p, 5, k * (p.l / 2 + 0.7)); cairns.push(q); }
  // le bord des sentiers est semé de petites pierres
  for (const p of R.pistes) for (let s = 6; s < p.len - 6; s += 2.2 + r() * 5) { const c = surPiste(p, s, (r() < 0.5 ? -1 : 1) * (p.l / 2 + 0.2 + r() * 0.9)); cailloux.push({ x: c.x, z: c.z, s: 0.07 + Math.pow(r(), 3) * 0.24, a: r() * 6.28, v: r() * 6 | 0 }); }
  const marge = { flow: 2.3, saut: 3.4, tech: 1.25, balade: 1.5 }, enPiste = (x, z, e = 0) => { const q = proche(x, z, 9); return !!q && q.d < q.p.l / 2 + e; };
  // remontées : tracé, pylônes
  const lever = L => {
    const [ax, az] = L.bas, [bx, bz] = L.haut, len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len, n = Math.max(3, Math.round(len / 62)), pyl = [], gab = L.type === 'cabine' ? 9.5 : 7.5;
    const solA = s => R.sol(ax + dx * s, az + dz * s), libre = s0 => { for (let k = 0; k < 70; k++) { const e = s0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 2; if (e > 14 && e < len - 14 && !enPiste(ax + dx * e, az + dz * e, 1.6)) return e; } return null; };
    const P = [[0, solA(0) + 4.6], [len, solA(len) + 4.6]], planter = s0 => { const e = libre(s0); if (e === null || P.some(q => Math.abs(q[0] - e) < 13)) return false; P.push([e, solA(e) + gab + 1.5]); P.sort((u, v) => u[0] - v[0]); return true; };
    for (let i = 1; i < n; i++) planter(len * i / n);
    for (let it = 0; it < 80; it++) { // le câble reste au-dessus du relief
      for (let i = 1; i < P.length - 1; i++) P[i][1] = Math.max(P[i][1], lerp(P[i - 1][1], P[i + 1][1], (P[i][0] - P[i - 1][0]) / (P[i + 1][0] - P[i - 1][0])) - 7); let pire = 0, ou = 0, seg = 0;
      for (let i = 0; i < P.length - 1; i++) for (let s = P[i][0] + 3; s < P[i + 1][0]; s += 3) { const t = (s - P[i][0]) / (P[i + 1][0] - P[i][0]), y = lerp(P[i][1], P[i + 1][1], t) - Math.sin(t * Math.PI) * 1.1, be = Math.min(gab - 1.5, 4.4 + Math.min(s, len - s) * 0.12), m = solA(s) + be - y; if (m > pire) { pire = m; ou = s; seg = i; } }
      if (pire < 0.1) break; if (!planter(ou)) { const i = P[seg + 1][0] - ou < ou - P[seg][0] ? seg + 1 : seg, j = i > 0 && i < P.length - 1 ? i : i ? P.length - 2 : 1; P[j][1] += pire + 0.2; }
    }
    P.forEach(([s, y], i) => { const x = ax + dx * s, z = az + dz * s; if (i && i < P.length - 1) { pyl.push({ x, z, y0: R.sol(x, z), y }); for (const sd of [-1, 1]) poser({ x, z, r: 0.55, t: 'pylone' }); } });
    const o = { ...L, len, dx, dz, P, pyl, v: L.type === 'cabine' ? 9 : 7.5 };
    o.cable = (s, cote) => { let i = 0; while (i < P.length - 2 && P[i + 1][0] < s) i++; const t = clamp((s - P[i][0]) / (P[i + 1][0] - P[i][0])), y = lerp(P[i][1], P[i + 1][1], t) - Math.sin(t * Math.PI) * 1.1; return { x: ax + dx * s - dz * cote, z: az + dz * s + dx * cote, y }; };
    o.gares = [[ax, az, 1], [bx, bz, -1]].map(([gx, gz, sg]) => { const c = [1, -1].map(k => { const x = gx + dx * sg * 5.6 + dz * k * 5.9, z = gz + dz * sg * 5.6 - dx * k * 5.9, q = proche(x, z, 20); return { x, z, k, d: q ? q.d - q.p.l / 2 : 20 }; }).sort((a, b) => b.d - a.d)[0]; return { x: gx, z: gz, sg, cab: { ...c, y: R.sol(c.x, c.z) } }; });
    for (const g of o.gares) { if (g.cab.d > 2) poser({ x: g.cab.x, z: g.cab.z, r: 1.45, t: 'mur' }); poser({ x: g.x + dx * g.sg * 3.77, z: g.z + dz * g.sg * 3.77, r: 0.7, t: 'mur' }); }
    remontees.push(o);
  }; for (const L of REMONTEES) if (!L.tard) lever(L);
  const presRem = (x, z, m) => remontees.some(L => { const ex = x - L.bas[0], ez = z - L.bas[1], u = clamp(ex * L.dx + ez * L.dz, 0, L.len), d = Math.hypot(ex - L.dx * u, ez - L.dz * u); return d < m || Math.hypot(ex, ez) < 17 || Math.hypot(x - L.haut[0], z - L.haut[1]) < 17; });
  // village, refuges et cabanes d'alpage
  const [vx, vz, vr] = VILLAGE, lieux = [[-44, 14, 1.9], [-36, 38, 2.4], [-12, 40, 3.0], [14, 42, 3.3], [38, 34, -2.5], [47, 8, -1.7], [-58, 34, 2.0], [60, 32, -2.2], [0, 62, 3.14], [-30, 62, 2.8], [32, 62, -2.8], [66, 60, -2.4]];
  lieux.forEach(([x, z, a], i) => { const X = vx + x, Z = vz + z; chalets.push({ x: X, z: Z, a: a + r() * 0.3 - 0.15, y: R.sol(X, Z), s: 1.15 + r() * 0.4, v: i, hotel: i === 3 }); });
  for (const [x, z, a, s] of [[716, 468, 1.3, 1.2], [168, 236, 1.0, 1.05], [958, 208, -0.9, 1.05], [392, 648, 2.2, 1.15], [884, 836, -1.9, 1.1], [150, 700, 1.4, 1.1]]) chalets.push({ x, z, a, y: R.sol(x, z), s, v: chalets.length, refuge: true });
  for (const c of chalets) { const ca = Math.cos(c.a), sa = Math.sin(c.a); for (const [u, v] of [[-1.3, -1.6], [1.3, -1.6], [-1.3, 0], [1.3, 0], [-1.3, 1.6], [1.3, 1.6]]) poser({ x: c.x + (u * ca + v * sa) * c.s, z: c.z + (-u * sa + v * ca) * c.s, r: 1.45 * c.s, t: 'mur' }); }
  const presCh = (x, z, m) => chalets.some(c => Math.hypot(c.x - x, c.z - z) < m + 5 * c.s);
  R.eclairer([...chalets.map(c => [c.x + Math.sin(c.a) * 6, c.z + Math.cos(c.a) * 6, 15]), ...remontees.flatMap(L => [[...L.bas, 18], [...L.haut, 16]])]);
  // défis : départ, portes, arrivée
  const remonter = p => ({ ...p, mods: null, pts: p.pts.map(q => ({ ...q, dx: -q.dx, dz: -q.dz, k: -q.k, s: p.len - q.s })).reverse() });   // la même route, prise en montant
  const preparer = D => {
    const p = D.sens === -1 ? remonter(piste(D.p)) : piste(D.p), e = p.ech || 1, a = D.a * e, b = Math.min(D.b * e, p.len - 6), o = { ...D, a, b, piste: p, portes: [], dep: surPiste(p, a), arr: surPiste(p, b) }; o.ax = o.dep.x; o.az = o.dep.z; o.aa = Math.atan2(o.dep.dx, o.dep.dz);
    if (D.saut) { const M = MODULES.filter(m => m.p === D.p && m.o && m.t !== 'drop').sort((u, v) => Math.abs(u.s - D.saut * e) - Math.abs(v.s - D.saut * e))[0]; o.saut = M.s; o.mod = M.o; }
    if (D.pas) { const n = Math.round((b - a) / D.pas); for (let i = 1; i < n; i++) { let s = a + i * (b - a) / n; const mod = MODULES.find(m => m.p === D.p && m.o && s > m.s - 3 && s < m.s + m.o.T + 1); if (mod) s = mod.s - 4; const q = surPiste(p, s); o.portes.push({ ...q, s, l: p.l + 1.5, c: i % 2 ? 1 : -1 }); } }
    defis.push(o);
  }; for (const D of DEFIS) if (piste(D.p)) preparer(D);
  const presArche = (x, z, m) => defis.some(d => Math.hypot(d.ax - x, d.az - z) < m || Math.hypot(d.arr.x - x, d.arr.z - z) < m + 1);
  // forêt : feuillus en bas, sapins, puis mélèzes à la limite ; dense autour des sentiers techniques
  const pas = 4.7, nx = R.TAILLE / pas; const eauPres = (x, z) => R.eau(x, z) > -0.35 || LACS.some(L => R.dLac(L, x, z) < 1.3);
  for (let j = 0; j < nx; j++) for (let i = 0; i < nx; i++) {
    const x = (i + r() * 0.95) * pas, z = (j + r() * 0.95) * pas, a = r(), b = r(), c = r(); if (x < 5 || z < 5 || x > R.TAILLE - 5 || z > R.TAILLE - 5) continue; const h = R.sol(x, z), pt = R.pente(x, z); if (h > R.LIMITE_ARBRES || pt > 1.05) continue;
    let d = smooth(-0.1, 0.28, fbm(x * 0.0095 + 9, z * 0.0095, 3)) * 0.8 + 0.03; d *= smooth(R.LIMITE_ARBRES, 96, h + noise(x * 0.02, z * 0.02) * 34); const q = proche(x, z, 20);
    if (q) { const g = q.p.g; if (q.d < q.p.l / 2 + marge[g] + (g === 'saut' ? 0.8 : 0)) continue; if (g === 'tech') d = Math.max(d, 0.5 * smooth(165, 110, h)); else if (g === 'saut') d = Math.max(d, 0.3 * smooth(150, 90, h)); else if (g === 'balade') d *= 0.6; }
    if (a > d || eauPres(x, z) || hSaut(x, z) > 0 || presRem(x, z, 6.5) || presCh(x, z, 3.5) || presArche(x, z, 7)) continue; const dv = Math.hypot(x - vx, z - vz); if (dv < vr + 8 && !(dv > vr - 14 && b < 0.12)) continue;
    const feu = smooth(66, 22, h + noise(x * 0.03, z * 0.03) * 30) * 0.75, mel = smooth(95, 150, h + noise(x * 0.025 + 7, z * 0.025) * 34); let v; if (c < feu) v = b < 0.42 ? 6 : 7; else if (c < feu + (1 - feu) * mel * 0.8) v = b < 0.5 ? 4 : 8; else v = b < 0.12 ? 5 : r() * 4 | 0;
    const s = lerp(0.72, 1.25, r()) * lerp(1, 0.66, smooth(110, 178, h)), o = { x, z, y: h, s, a: r() * 6.283, v, r: (v === 7 ? 0.36 : v === 6 ? 0.24 : 0.36) * s, t: 'arbre' };
    if (Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5) % 1 < 0.28) continue; arbres.push(o); poser(o);   // forêt éclaircie de 28 % sans changer le reste du tirage
  }
  for (const a of arbres) for (let j = Math.max(0, a.z - 6 | 0); j < Math.min(R.N, a.z + 7); j++) for (let i = Math.max(0, a.x - 6 | 0); i < Math.min(R.N, a.x + 7); i++) { const d = Math.hypot(i - a.x, j - a.z) / 6; if (d < 1) { const k = j * R.N + i; R.BOIS[k] = Math.min(1, R.BOIS[k] + (1 - d) * 0.42); } }
  // buissons : rhododendrons en altitude, noisetiers en bas (décor seulement)
  for (let k = 0; k < 15000 && buissons.length < 2600; k++) { const x = 8 + r() * (R.TAILLE - 16), z = 8 + r() * (R.TAILLE - 16), a = r(), h = R.sol(x, z); if (a > smooth(0.05, 0.4, fbm(x * 0.021 + 40, z * 0.021, 3)) || h > 235 || R.pente(x, z) > 0.95 || eauPres(x, z) || Math.hypot(x - vx, z - vz) < vr + 4 || presRem(x, z, 3) || presCh(x, z, 2) || presArche(x, z, 6)) continue; const q = proche(x, z, 9); if (q && q.d < q.p.l / 2 + 1.5) continue; buissons.push({ x, z, y: h, s: 0.6 + r() * 0.7, a: r() * 6.28, v: h > 110 ? (r() < 0.75 ? 0 : 1) : r() < 0.15 ? 0 : 1 }); }
  // rochers : pentes raides, crêtes, quelques blocs erratiques, et des chaos au bord des sentiers techniques
  for (let k = 0; k < 11000; k++) {
    const x = 8 + r() * (R.TAILLE - 16), z = 8 + r() * (R.TAILLE - 16), a = r(), h = R.sol(x, z), pt = R.pente(x, z), q = proche(x, z, 12); let d = 0.022 + smooth(0.55, 1, pt) * 0.4 + smooth(165, 260, h) * 0.16; if (q?.p.g === 'tech') d += 0.12;
    if (a > d || eauPres(x, z) && r() > 0.2 || Math.hypot(x - vx, z - vz) < vr + 8 || presRem(x, z, 7) || presCh(x, z, 5) || presArche(x, z, 6) || hSaut(x, z) > 0) continue; const s = 0.45 + Math.pow(r(), 2.2) * 2.4; if (q && q.d < q.p.l / 2 + 0.6 + s * 0.9 + (q.p.g === 'saut' ? 1.6 : 0)) continue;
    const o = { x, z, y: h, s, a: r() * 6.283, v: r() * 6 | 0, r: 0.85 * s, t: 'roc', h: 0.75 * s }; rochers.push(o); poser(o);
  }
  // clarines perdues : à l'écart des sentiers, réparties sur tout le massif
  const rc = mulberry32(912); for (let k = 0; k < 9000 && clarines.length < 24; k++) { const x = 60 + rc() * (R.TAILLE - 120), z = 130 + rc() * 960, h = R.sol(x, z), q = proche(x, z, 90); if (!q || q.d < 16 || q.d > 62 || R.pente(x, z) > 0.42 || eauPres(x, z) || clarines.some(c => Math.hypot(c.x - x, c.z - z) < 125) || presRem(x, z, 6) || presCh(x, z, 2)) continue; let pris = false; for (const o of voisins(x, z, 4)) if (Math.hypot(o.x - x, o.z - z) < o.r + 1.3) pris = true; if (pris) continue; clarines.push({ x, z, y: h, id: clarines.length }); }
  // lieux spéciaux, en dernier : le terrain y est remodelé et la forêt éclaircie sans déplacer le reste
  amenager({ arbres, buissons, rochers, clarines, retirer, poser, saut: inscrire });
  tracerFreestyle({ arbres, buissons, rochers, clarines, retirer, poser, inscrire, rails, poteaux, surPiste, quadriller, lever });
  tracerRoutes({ arbres, buissons, rochers, cailloux, racines, clarines, remontees, chalets, sauts, retirer, poser, surPiste, quadriller }); for (const D of DEFIS) if (!defis.some(d => d.id === D.id)) preparer(D);
  relier({ arbres, buissons, rochers, remontees, voisins, retirer, poser });
}
