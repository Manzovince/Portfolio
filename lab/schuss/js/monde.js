// Ce qui est posé sur le relief : forêts, rochers, tremplins, rails, portes. Sans dépendance graphique.
import { tracerRefuge } from './refuge.js?v=23'; import { mulberry32, noise, fbm, lerp, clamp, smooth, spline } from './util.js?v=23';
import * as R from './relief.js?v=23';
import { REMONTEES, MODULES, DEFIS, VILLAGE, LACS } from './domaine.js?v=23';
import { amenager } from './lieux.js?v=23'; import { batirVillage, tablier } from './village.js?v=23'; import { tracerFreestyle } from './freestyle.js?v=23'; import { tracerTremplin } from './tremplin.js?v=23'; import { tracerEst } from './est.js?v=23'; import { tracerBob, CABANE } from './bob.js?v=23';

export const arbres = [], rochers = [], sauts = [], rails = [], poteaux = [], chalets = [], defis = [], remontees = [];
const CEL = 8, grille = new Map(), cle = (i, j) => i * 4096 + j;
const poser = (o) => { const i = o.x / CEL | 0, j = o.z / CEL | 0, k = cle(i, j); let g = grille.get(k); if (!g) grille.set(k, g = []); g.push(o); }, retirer = o => { const g = grille.get(cle(o.x / CEL | 0, o.z / CEL | 0)), i = g ? g.indexOf(o) : -1; if (i >= 0) g.splice(i, 1); };
export function* voisins(x, z, r = CEL) { const i0 = (x - r) / CEL | 0, i1 = (x + r) / CEL | 0, j0 = (z - r) / CEL | 0, j1 = (z + r) / CEL | 0; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const g = grille.get(cle(i, j)); if (g) yield* g; } }
export const piste = id => R.pistes.find(p => p.id === id);
export function surPiste(p, s, d = 0) { const f = clamp(s / 4, 0, p.pts.length - 1.001), i = f | 0, t = f - i, a = p.pts[i], b = p.pts[i + 1], dx = lerp(a.dx, b.dx, t), dz = lerp(a.dz, b.dz, t), l = Math.hypot(dx, dz); return { x: lerp(a.x, b.x, t) - dz / l * d, z: lerp(a.z, b.z, t) + dx / l * d, dx: dx / l, dz: dz / l, w: a.w, s, d }; }

// ── tremplins : hauteur ajoutée au sol, lèvre franche
const HG = new Map();   // grille des tremplins
// un pont ne compte que pour ce qui est à sa hauteur : niveau.y est l'altitude de celui qui demande (dessous, on reste sur la rivière)
export const niveau = { y: 1e9 }; const surPont = (p, x, z) => { const u = z - p.z; if (Math.abs(u) > p.L / 2 || Math.abs(x - p.x) > p.w / 2 + 0.1) return null; const y = tablier(p, u); return y > niveau.y + 0.95 || y < R.sol(x, z) ? null : y; };
export function hSaut(x, z) {
  const g = HG.get(cle(x / 16 | 0, z / 16 | 0)); if (!g) return 0; let m = 0;
  for (const k of g) { if (k.t === 'pont') { const y = surPont(k, x, z); if (y !== null) m = Math.max(m, y - R.sol(x, z)); continue; } const ex = x - k.x, ez = z - k.z, u = ex * k.dx + ez * k.dz, v = Math.abs(-ex * k.dz + ez * k.dx); if (u < 0 || u > k.L || v > k.w / 2 + 0.7) continue; m = Math.max(m, k.h * Math.pow(u / k.L, 1.65) * smooth(k.w / 2 + 0.7, k.w / 2, v)); }
  return m;
}
// hauteur d'un rail à u mètres du début : droit, arc-en-ciel ou coudé
export const yRail = (r, u) => { const t = clamp(u / r.L); return lerp(r.y, r.y2, t) + (r.f === 'arc' ? r.a * Math.sin(Math.PI * t) : r.f === 'coude' ? r.a * (t < 0.33 ? t / 0.33 : t < 0.67 ? 1 - (t - 0.33) / 0.17 : (t - 1) / 0.33) : 0); };
export const hauteur = (x, z) => R.sol(x, z) + hSaut(x, z);
const nT = {};
export function normaleSol(x, z, o) {
  R.normale(x, z, o); const G = HG.get(cle(x / 16 | 0, z / 16 | 0)); if (!G) return o;
  for (const p of G) if (p.t === 'pont' && surPont(p, x, z) !== null) { const u = z - p.z, d = clamp((tablier(p, u + 0.4) - tablier(p, u - 0.4)) / 0.8, -0.5, 0.5); o.x = 0; o.y = 1 / Math.hypot(1, d); o.z = -d * o.y; return o; }
  const e = 0.35, h = hSaut(x, z); if (h <= 0) return o;
  let gx = -o.x / o.y, gz = -o.z / o.y;
  const hx = hSaut(x + e, z), hx2 = hSaut(x - e, z), hz = hSaut(x, z + e), hz2 = hSaut(x, z - e);
  gx += Math.abs(hx - h) < 0.4 ? (hx - h) / e : (h - hx2) / e; gz += Math.abs(hz - h) < 0.4 ? (hz - h) / e : (h - hz2) / e;
  const l = 1 / Math.hypot(gx, 1, gz); o.x = -gx * l; o.y = l; o.z = -gz * l; return o;
}

export function construireMonde() {
  R.construireRelief(); const r = mulberry32(4207);
  // modules
  for (const m of MODULES) {
    const q = surPiste(piste(m.p), m.s, m.d);
    if (m.t === 'saut') { const k = { ...m, x: q.x, z: q.z, dx: q.dx, dz: q.dz }; sauts.push(k); for (let j = (k.z - 24) / 16 | 0; j <= (k.z + 24) / 16; j++) for (let i = (k.x - 24) / 16 | 0; i <= (k.x + 24) / 16; i++) { const c = cle(i, j); if (!HG.has(c)) HG.set(c, []); HG.get(c).push(k); } }
    else { // rail : une petite rampe devant suffit pour monter dessus sans sauter
      const a = q, b = { x: q.x + q.dx * m.L, z: q.z + q.dz * m.L };
      rails.push({ ...m, x: a.x, z: a.z, x2: b.x, z2: b.z, dx: q.dx, dz: q.dz, y: R.sol(a.x, a.z) + m.h, y2: R.sol(b.x, b.z) + m.h * 1.15 });
      const k = { t: 'rampe', w: 2, L: 3.2, h: m.h + 0.12, x: a.x - q.dx * 3.5, z: a.z - q.dz * 3.5, dx: q.dx, dz: q.dz }; sauts.push(k);
      for (let j = (k.z - 16) / 16 | 0; j <= (k.z + 16) / 16; j++) for (let i = (k.x - 16) / 16 | 0; i <= (k.x + 16) / 16; i++) { const c = cle(i, j); if (!HG.has(c)) HG.set(c, []); HG.get(c).push(k); }
    }
  }
  const enPiste = (x, z) => R.pistes.some(p => { const m = p.l / 2 + 1.5; for (let i = 0; i < p.pts.length; i++) if (Math.hypot(p.pts[i].x - x, p.pts[i].z - z) < m) return true; return false; });
  // remontées : tracé, pylônes
  for (const L of REMONTEES) {
    const [ax, az] = L.bas, [bx, bz] = L.haut, len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len, n = Math.max(3, Math.round(len / 62)), pyl = [];
    const gab = L.type === 'cabine' ? 9 : 6.5;
    // pylônes : jamais au milieu d'une piste, et assez nombreux pour que le câble reste au-dessus du relief
    const solA = s => R.sol(ax + dx * s, az + dz * s), libre = s0 => { for (let k = 0; k < 70; k++) { const e = s0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 2; if (e > 14 && e < len - 14 && !enPiste(ax + dx * e, az + dz * e)) return e; } return null; };
    const P = [[0, solA(0) + 4.6], [len, solA(len) + 4.6]], planter = s0 => { const e = libre(s0); if (e === null || P.some(q => Math.abs(q[0] - e) < 13)) return false; P.push([e, solA(e) + gab + 1.5]); P.sort((u, v) => u[0] - v[0]); return true; };
    for (let i = 1; i < n; i++) planter(len * i / n);
    for (let it = 0; it < 80; it++) {
      for (let i = 1; i < P.length - 1; i++) P[i][1] = Math.max(P[i][1], lerp(P[i - 1][1], P[i + 1][1], (P[i][0] - P[i - 1][0]) / (P[i + 1][0] - P[i - 1][0])) - 7); let pire = 0, ou = 0, seg = 0;
      for (let i = 0; i < P.length - 1; i++) for (let s = P[i][0] + 3; s < P[i + 1][0]; s += 3) { const t = (s - P[i][0]) / (P[i + 1][0] - P[i][0]), y = lerp(P[i][1], P[i + 1][1], t) - Math.sin(t * Math.PI) * 1.1; let h = solA(s); for (const c of [-2.4, 2.4]) h = Math.max(h, R.sol(ax + dx * s - dz * c, az + dz * s + dx * c)); const m = h + Math.min(gab - 0.8, 3.6 + Math.min(s, len - s) * 0.1) - y; if (m > pire) { pire = m; ou = s; seg = i; } }
      if (pire < 0.1) break; if (!planter(ou)) { const i = P[seg + 1][0] - ou < ou - P[seg][0] ? seg + 1 : seg, j = i > 0 && i < P.length - 1 ? i : i ? P.length - 2 : 1; P[j][1] += pire + 0.2; }
    }
    P.forEach(([s, y], i) => { const x = ax + dx * s, z = az + dz * s; if (i && i < P.length - 1) { pyl.push({ x, z, y0: R.sol(x, z), y }); for (const sd of [-1, 1]) poser({ x, z, r: 0.55, t: 'pylone' }); } });
    const o = { ...L, len, dx, dz, P, pyl, v: L.type === 'cabine' ? 9 : 7.5 };
    o.cable = (s, cote) => { let i = 0; while (i < P.length - 2 && P[i + 1][0] < s) i++; const t = clamp((s - P[i][0]) / (P[i + 1][0] - P[i][0])), y = lerp(P[i][1], P[i + 1][1], t) - Math.sin(t * Math.PI) * 1.1; return { x: ax + dx * s - dz * cote, y, z: az + dz * s + dx * cote }; };
    o.gares = [[ax, az, 1], [bx, bz, -1]].map(([gx, gz, sg]) => { const c = [1, -1].map(k => { const x = gx + dx * sg * 5.6 + dz * k * 5.9, z = gz + dz * sg * 5.6 - dx * k * 5.9; let d = 1e9; for (const p of R.pistes) for (const q of p.pts) d = Math.min(d, Math.hypot(q.x - x, q.z - z) - p.l / 2); return { x, z, k, d, y: R.sol(x, z) }; }).sort((u, v) => v.d - u.d)[0]; return { x: gx, z: gz, sg, cab: c }; });
    for (const g of o.gares) { if (g.cab.d > 2) poser({ x: g.cab.x, z: g.cab.z, r: 1.45, t: 'mur' }); poser({ x: g.x + dx * g.sg * 3.77, z: g.z + dz * g.sg * 3.77, r: 0.7, t: 'mur' }); }
    remontees.push(o);
  }
  const presRem = (x, z, m) => remontees.some(L => { const ex = x - L.bas[0], ez = z - L.bas[1], u = clamp(ex * L.dx + ez * L.dz, 0, L.len), d = Math.hypot(ex - L.dx * u, ez - L.dz * u); return d < m || Math.hypot(ex, ez) < 24 || Math.hypot(x - L.haut[0], z - L.haut[1]) < 24; });
  // refuges de la montagne ; le village est bâti à la fin
  const [vx, vz, vr] = VILLAGE; const lieux = [[-46, 6, 1.9], [-40, 34, 2.4], [-14, 44, 3.0], [14, 47, 3.3], [40, 36, -2.5], [52, 10, -1.7], [-62, 28, 2.0], [66, 34, -2.2], [0, 66, 3.14], [-34, 64, 2.8], [36, 66, -2.8], [-78, 2, 1.7], [-90, 34, 2.0], [92, 14, -1.8]];
  lieux.forEach(([x, z], i) => { r(); lieux[i] = { x: vx + x, z: vz + z, s: 1.2 + r() * 0.45 }; });   // premier plan du village : il ne sert plus qu'à garder la forêt en place (voir village.js)
  for (const [x, z, a, s] of [[925, 700, 0.6, 1.25], [400, 330, 1.2, 1.1], [1155, 965, 2.4, 1.2], [672, 838, -1.2, 1.25]]) chalets.push({ x, z, a, y: R.sol(x, z), s, v: 14 + chalets.length, refuge: true });
  for (const c of chalets) { const ca = Math.cos(c.a), sa = Math.sin(c.a); for (const [u, v] of [[-1.3, -1.6], [1.3, -1.6], [-1.3, 0], [1.3, 0], [-1.3, 1.6], [1.3, 1.6]]) poser({ x: c.x + (u * ca + v * sa) * c.s, z: c.z + (-u * sa + v * ca) * c.s, r: 1.55 * c.s, t: 'mur' }); }
  const presCh = (x, z, m) => [...lieux, ...chalets].some(c => Math.hypot(c.x - x, c.z - z) < m + 5 * c.s);
  // lampadaires des pistes éclairées la nuit
  for (const id of ['perdrix', 'lievre', 'stade', 'park']) { const p = piste(id); for (let s = 16, k = 0; s < p.len; s += 38, k++) { const q = surPiste(p, s, (k % 2 ? 1 : -1) * (p.l / 2 + 3)); if (R.dame(q.x, q.z) < 0.3) { poteaux.push({ x: q.x, z: q.z, y: R.sol(q.x, q.z), dx: (k % 2 ? 1 : -1) * q.dz, dz: (k % 2 ? -1 : 1) * q.dx }); poser({ x: q.x, z: q.z, r: 0.3, t: 'poteau' }); } } }
  R.eclairer([...poteaux.map(p => [p.x + p.dx * 6, p.z + p.dz * 6, 26]), ...chalets.map(c => [c.x + Math.sin(c.a) * -6, c.z + Math.cos(c.a) * -6, 15]), ...remontees.flatMap(L => [[...L.bas, 18], [...L.haut, 16]])]);
  const presPiste = (x, z) => R.pistes.some(p => { const m = p.l / 2 + 3; for (let i = 0; i < p.pts.length; i += 2) { const q = p.pts[i]; if (Math.abs(q.x - x) < m + 4 && Math.abs(q.z - z) < m + 4 && Math.hypot(q.x - x, q.z - z) < m) return true; } return false; });
  // forêt : dense en bas, éparse vers la limite des arbres, clairières au bruit
  for (let j = 0; j < R.TAILLE / 5.2; j++) for (let i = 0; i < R.TAILLE / 5.2; i++) {
    const x = (i + r() * 0.95) * 5.2, z = (j + r() * 0.95) * 5.2, a = r(), b = r(); if (x < 6 || z < 6 || x > R.TAILLE - 6 || z > R.TAILLE - 6) continue;
    const h = R.sol(x, z), pt = R.pente(x, z); if (h > R.LIMITE_ARBRES || pt > 1.05) continue;
    let d = smooth(-0.12, 0.3, fbm(x * 0.0085 + 9, z * 0.0085, 3)) * 0.85 + 0.05; d *= smooth(R.LIMITE_ARBRES, 130, h + noise(x * 0.02, z * 0.02) * 40);
    // rideau d'arbres le long des pistes
    const la = Math.abs(R.lateral(x, z)); if (R.dame(x, z) < 0.02 && la < 40) d = Math.max(d, 0.32 * smooth(235, 150, h));
    if (a > d || R.dame(x, z) > 0.01 || la < 40 && R.dame(x + 3, z) + R.dame(x - 3, z) + R.dame(x, z + 3) + R.dame(x, z - 3) > 0.02) continue;
    if (R.glace(x, z) > 0.01 || LACS.some(L => Math.hypot((x - L.x) / (L.ax || 1), (z - L.z) / (L.az || 1)) < L.r * 1.3)) continue;
    if (Math.hypot(x - vx, z - vz) < vr + 12 && !(Math.hypot(x - vx, z - vz) > vr - 16 && b < 0.2) || presRem(x, z, 6.5) || presCh(x, z, 3.5) || presPiste(x, z)) continue;
    const s = lerp(0.72, 1.28, r()) * lerp(1, 0.62, smooth(120, 225, h)); const o = { x, z, y: h, s, a: r() * 6.283, v: b < 0.07 ? 4 : b < 0.13 ? 5 : r() * 4 | 0, r: 0.42 * s, t: 'arbre' }; arbres.push(o); poser(o);
  }
  // rochers : pentes raides, crêtes, quelques blocs erratiques
  for (let k = 0; k < 9000; k++) {
    const x = 10 + r() * (R.TAILLE - 20), z = 10 + r() * (R.TAILLE - 20), a = r(), h = R.sol(x, z), pt = R.pente(x, z);
    let d = 0.03 + smooth(0.55, 1, pt) * 0.5 + smooth(200, 320, h) * 0.14; if (a > d || R.dame(x, z) > 0.005 || R.glace(x, z) > 0.01 || Math.hypot(x - vx, z - vz) < vr + 8 || presRem(x, z, 7) || presCh(x, z, 5)) continue;
    if (R.dame(x + 4, z) + R.dame(x - 4, z) + R.dame(x, z + 4) + R.dame(x, z - 4) > 0 || presPiste(x, z)) continue;
    const s = 0.6 + Math.pow(r(), 2.2) * 2.6, o = { x, z, y: h, s, a: r() * 6.283, v: r() * 6 | 0, r: 0.85 * s, t: 'roc', h: 0.75 * s }; rochers.push(o); poser(o);
  }
  // défis : portes
  const poserDefi = D => {
    const p = piste(D.p), o = { ...D, piste: p, portes: [], dep: surPiste(p, D.a), arr: surPiste(p, Math.min(D.b, p.len - 2)) };
    { const l = D.centre ? 0 : p.l / 2 - 5.5, q = surPiste(p, D.a, defis.length % 2 ? l : -l); o.ax = q.x; o.az = q.z; o.aa = Math.atan2(q.dx, q.dz); if (D.centre) { const v = p.pts.find(P => P.s >= D.saut); if (v) o.aa = Math.atan2(v.x - o.ax, v.z - o.az); } }   // arche de départ, sur le côté de la piste
    if (D.pas) { let c = 1; const n = Math.round((D.b - D.a - D.pas) / D.pas), pas = (D.b - D.a - D.pas * 0.6) / n; for (let i = 1; i <= n; i++) { const s = D.a + i * pas - (i === n ? pas * 0.2 : 0); if (s > D.b - 10) break; c = -c; const q = surPiste(p, s, c * D.amp); o.portes.push({ x: q.x, z: q.z, dx: q.dx, dz: q.dz, l: D.lp, c, s }); } }
    defis.push(o);
  };
  for (const D of DEFIS) if (piste(D.p)) poserDefi(D);
  // lieux spéciaux, en dernier : le terrain y est remodelé et la forêt éclaircie sans déplacer le reste
  const saut = k => { sauts.push(k); for (let j = (k.z - 16) / 16 | 0; j <= (k.z + 16) / 16; j++) for (let i = (k.x - 16) / 16 | 0; i <= (k.x + 16) / 16; i++) { const c = cle(i, j); if (!HG.has(c)) HG.set(c, []); HG.get(c).push(k); } };
  amenager({ arbres, rochers, retirer, poser, rails, saut });
  tracerFreestyle({ arbres, rochers, retirer, poser, saut, rails, poteaux, surPiste }); tracerTremplin({ arbres, rochers, retirer, poser, saut, poteaux }); tracerEst({ arbres, rochers, retirer, poser, remontees }); tracerBob({ arbres, rochers, retirer, poser }); tracerRefuge({ arbres, rochers, retirer, poser }); R.eclairer([[CABANE.x, CABANE.z, 16], ...piste('bob').pts.filter((_, i) => i % 7 === 0).map(q => [q.x, q.z, 17])]); for (const D of DEFIS) if (!defis.some(d => d.id === D.id)) poserDefi(D);
  batirVillage({ arbres, rochers, retirer, poser, chalets, pont: p => { p.t = 'pont'; for (let j = (p.z - 16) / 16 | 0; j <= (p.z + 16) / 16; j++) for (let i = (p.x - 4) / 16 | 0; i <= (p.x + 4) / 16; i++) { const c = cle(i, j); if (!HG.has(c)) HG.set(c, []); HG.get(c).push(p); } } });
}
