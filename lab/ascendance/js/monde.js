// Ce qui est posé sur le relief : forêts, rochers, chalets, remontées, décollages, balises des défis, cerfs-volants égarés. Sans dépendance graphique.
import { mulberry32, noise, fbm, lerp, clamp, smooth } from './util.js?v=23';
import * as R from './relief.js?v=23';
import { REMONTEES, DEFIS, VILLAGE, LACS, DECOS, ATTERROS, AERO, LIEUX, HIGHLINES } from './domaine.js?v=23'; import { tendre } from './sangle.js?v=23'; import { CURIO, CACHETTES, PAGES, COFFRE, ANNEAUX, CLOISONS } from './decouvertes.js?v=23';

export const arbres = [], buissons = [], rochers = [], cailloux = [], chalets = [], defis = [], remontees = [], cerfs = [], manches = [], highlines = [];
const CEL = 8, grille = new Map(), cle = (i, j) => i * 4096 + j;
const poser = o => { const k = cle(o.x / CEL | 0, o.z / CEL | 0); let g = grille.get(k); if (!g) grille.set(k, g = []); g.push(o); };
export function* voisins(x, z, r = CEL) { const i0 = (x - r) / CEL | 0, i1 = (x + r) / CEL | 0, j0 = (z - r) / CEL | 0, j1 = (z + r) / CEL | 0; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const g = grille.get(cle(i, j)); if (g) yield* g; } }
export const piste = id => R.pistes.find(p => p.id === id), deco = id => DECOS.find(d => d.id === id), atterro = id => ATTERROS.find(d => d.id === id);
export function surPiste(p, s, d = 0) { const f = clamp(s / R.PP, 0, p.pts.length - 1.001), i = f | 0, t = f - i, a = p.pts[i], b = p.pts[i + 1], dx = lerp(a.dx, b.dx, t), dz = lerp(a.dz, b.dz, t), l = Math.hypot(dx, dz) || 1; return { x: lerp(a.x, b.x, t) - dz / l * d, z: lerp(a.z, b.z, t) + dx / l * d, dx: dx / l, dz: dz / l }; }
const GP = new Map(); export function proche(x, z, r = 14) { let m = r, o = null; const n = Math.ceil(r / 8), i0 = x / 8 | 0, j0 = z / 8 | 0; for (let j = j0 - n; j <= j0 + n; j++) for (let i = i0 - n; i <= i0 + n; i++) { const g = GP.get(cle(i, j)); if (g) for (const q of g) { const d = Math.hypot(q.q.x - x, q.q.z - z); if (d < m) { m = d; o = q; } } } return o && { p: o.p, i: o.i, s: o.i * R.PP, d: m, q: o.q }; }
// couloir d'envol : 1 au milieu, 0 en dehors
export const couloir = (x, z, m = 0) => { for (const D of DECOS) { const ex = x - D.x, ez = z - D.z, s = ex * Math.sin(D.a) + ez * Math.cos(D.a), l = Math.abs(ex * Math.cos(D.a) - ez * Math.sin(D.a)); if (s > -26 - m && s < 260 && l < 25 + m + Math.max(0, s - 40) * 0.2) return true; } return false; };

export function construireMonde() {
  R.construireRelief(); const r = mulberry32(4207), T = R.TAILLE;
  for (const p of R.pistes) p.pts.forEach((q, i) => { const k = cle(q.x / 8 | 0, q.z / 8 | 0); if (!GP.has(k)) GP.set(k, []); GP.get(k).push({ p, i, q }); });
  for (const D of DECOS) D.y = R.sol(D.x, D.z); for (const o of [...ATTERROS, ...LIEUX]) o.y = R.sol(o.x, o.z);
  for (const p of R.pistes) for (let s = 6; s < p.len - 6; s += 5 + r() * 9) { const c = surPiste(p, s, (r() < 0.5 ? -1 : 1) * (p.l / 2 + 0.3 + r())); cailloux.push({ x: c.x, z: c.z, s: 0.1 + Math.pow(r(), 3) * 0.34, a: r() * 6.28, v: r() * 6 | 0 }); }
  // remontées : tracé, pylônes
  for (const L of REMONTEES) {
    const [ax, az] = L.bas, [bx, bz] = L.haut, len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len, n = Math.max(3, Math.round(len / 88)), pyl = [], gab = L.type === 'cabine' ? 11 : 8;
    const solA = s => R.sol(ax + dx * s, az + dz * s), P = [[0, solA(0) + 4.6], [len, solA(len) + 4.6]], planter = e => { if (e < 14 || e > len - 14 || P.some(q => Math.abs(q[0] - e) < 15)) return false; P.push([e, solA(e) + gab + 1.5]); P.sort((u, v) => u[0] - v[0]); return true; };
    for (let i = 1; i < n; i++) planter(len * i / n);
    for (let it = 0; it < 120; it++) { // le câble reste au-dessus du relief
      for (let i = 1; i < P.length - 1; i++) P[i][1] = Math.max(P[i][1], lerp(P[i - 1][1], P[i + 1][1], (P[i][0] - P[i - 1][0]) / (P[i + 1][0] - P[i - 1][0])) - 9); let pire = 0, ou = 0, seg = 0;
      for (let i = 0; i < P.length - 1; i++) for (let s = P[i][0] + 4; s < P[i + 1][0]; s += 4) { const t = (s - P[i][0]) / (P[i + 1][0] - P[i][0]), y = lerp(P[i][1], P[i + 1][1], t) - Math.sin(t * Math.PI) * 1.5, be = Math.min(gab - 1.5, 4.4 + Math.min(s, len - s) * 0.12), m = solA(s) + be - y; if (m > pire) { pire = m; ou = s; seg = i; } }
      if (pire < 0.1) break; if (!planter(ou)) { const i = P[seg + 1][0] - ou < ou - P[seg][0] ? seg + 1 : seg, j = i > 0 && i < P.length - 1 ? i : i ? P.length - 2 : 1; P[j][1] += pire + 0.2; }
    }
    P.forEach(([s, y], i) => { const x = ax + dx * s, z = az + dz * s; if (i && i < P.length - 1) { pyl.push({ x, z, y0: R.sol(x, z), y }); poser({ x, z, r: 0.8, t: 'pylone', top: y + 1 }); } });
    const o = { ...L, len, dx, dz, P, pyl, v: L.type === 'cabine' ? 12 : 9 };
    o.cable = (s, cote) => { let i = 0; while (i < P.length - 2 && P[i + 1][0] < s) i++; const t = clamp((s - P[i][0]) / (P[i + 1][0] - P[i][0])), y = lerp(P[i][1], P[i + 1][1], t) - Math.sin(t * Math.PI) * 1.5; return { x: ax + dx * s - dz * cote, z: az + dz * s + dx * cote, y }; };
    o.gares = [[ax, az, 1], [bx, bz, -1]].map(([gx, gz, sg]) => { const k = 1, x = gx + dx * sg * 5.6 + dz * k * 5.9, z = gz + dz * sg * 5.6 - dx * k * 5.9; return { x: gx, z: gz, sg, cab: { x, z, k, y: R.sol(x, z) } }; });
    for (const g of o.gares) { const top = R.sol(g.x, g.z) + 6; poser({ x: g.cab.x, z: g.cab.z, r: 1.45, t: 'mur', top }); poser({ x: g.x + dx * g.sg * 3.77, z: g.z + dz * g.sg * 3.77, r: 1.2, t: 'mur', top }); }
    remontees.push(o);
  }
  const presRem = (x, z, m) => remontees.some(L => { const ex = x - L.bas[0], ez = z - L.bas[1], u = clamp(ex * L.dx + ez * L.dz, 0, L.len), d = Math.hypot(ex - L.dx * u, ez - L.dz * u); return d < m || Math.hypot(ex, ez) < 20 || Math.hypot(x - L.haut[0], z - L.haut[1]) < 20; });
  // village, refuges et cabanes
  const [vx, vz, vr] = VILLAGE, lieux = [[-44, 14, 1.9], [-36, 38, 2.4], [-12, 44, 3.0], [16, 46, 3.3], [40, 36, -2.5], [49, 8, -1.7], [-60, 34, 2.0], [64, 32, -2.2], [0, 70, 3.14], [-32, 68, 2.8], [34, 68, -2.8], [70, 62, -2.4], [-72, 4, 1.5], [74, -4, -1.4], [-66, 62, 2.5], [-30, -34, 0.6], [30, -36, -0.5]];
  lieux.forEach(([x, z, a], i) => { const X = vx + x, Z = vz + z; chalets.push({ x: X, z: Z, a: a + r() * 0.3 - 0.15, y: R.sol(X, Z), s: 1.15 + r() * 0.4, v: i, hotel: i === 3 }); });
  for (const o of LIEUX) if (o.chalet) chalets.push({ x: o.x + 13, z: o.z - 13, a: -0.7, y: R.sol(o.x + 13, o.z - 13), s: 1.1, v: chalets.length, refuge: true, lieu: o.id });
  for (const [x, z, a, s] of [[1530, 1755, 2.2, 1.2], [1512, 1712, 2.6, 1], [1850, 1500, 3, 1.3], [1880, 1478, -2.2, 1.1], [985, 1450, 1.2, 1.1], [1000, 1480, 0.8, 1], [2250, 1330, 2, 1.1], [1470, 930, -1.2, 1.1]]) chalets.push({ x, z, a, y: R.sol(x, z), s, v: chalets.length, refuge: true });
  for (const c of chalets) { const ca = Math.cos(c.a), sa = Math.sin(c.a); for (const [u, v] of [[-1.3, -1.6], [1.3, -1.6], [-1.3, 0], [1.3, 0], [-1.3, 1.6], [1.3, 1.6]]) poser({ x: c.x + (u * ca + v * sa) * c.s, z: c.z + (-u * sa + v * ca) * c.s, r: 1.45 * c.s, t: 'mur', top: c.y + 6.5 * c.s }); }
  const presCh = (x, z, m) => chalets.some(c => Math.hypot(c.x - x, c.z - z) < m + 5 * c.s), degage = (x, z, m) => ATTERROS.some(a => Math.hypot(a.x - x, a.z - z) < a.r + m) || LIEUX.some(a => Math.hypot(a.x - x, a.z - z) < Math.max(a.plat, a.r) + 5);
  R.eclairer([...chalets.map(c => [c.x + Math.sin(c.a) * 6, c.z + Math.cos(c.a) * 6, 15]), ...remontees.flatMap(L => [[...L.bas, 18], [...L.haut, 16]])]);
  // manches à air : une par décollage et par atterrissage
  for (const D of DECOS) manches.push({ x: D.x + Math.cos(D.a) * 17 - Math.sin(D.a) * 6, z: D.z - Math.sin(D.a) * 17 - Math.cos(D.a) * 6 }); for (const A of ATTERROS) manches.push({ x: A.x + A.r * 0.55, z: A.z - A.r * 0.55 }); for (const m of manches) m.y = R.sol(m.x, m.z);
  // défis : fanion de départ, sur le replat du décollage, de part et d'autre du pilote (derrière, le terrain penche), anneaux orientés vers le suivant
  for (const H of HIGHLINES) highlines.push(tendre(H, R.sol));
  const rang = {}; for (const D of DEFIS) {
    if (D.avion) continue;   // sauts d'avion : placés à la fin, sur l'aérodrome
    if (D.hl) { const L = highlines.find(q => q.id === D.hl), b = L.bout(0, 5), l = D.c ? -3.2 : 3.2; defis.push({ ...D, L, cible: D.c && atterro(D.c), portes: [], ax: b.x - L.dz * l, az: b.z + L.dx * l, aa: L.cap }); continue; }
    const d = D.deco && deco(D.deco), o = { ...D, portes: [], cible: D.c && atterro(D.c) }; if (d) { const k = rang[D.deco] = (rang[D.deco] || 0) + 1, l = (k % 2 ? 1 : -1) * (5.5 + (k - 1 >> 1) * 5.5); Object.assign(o, { ax: d.x + Math.cos(d.a) * l, az: d.z - Math.sin(d.a) * l, aa: d.a, dep: d }); }
    else { const [x, z, h, a = Math.atan2(1280 - x, 1280 - z)] = D.largue, y = R.sol(x, z) + h; const A = ATTERROS.map(q => [Math.hypot(q.x - x, q.z - z), q]).sort((u, v) => u[0] - v[0])[0][1], l = rang[A.id] = (rang[A.id] || 0) + 1; Object.assign(o, { ax: A.x - A.r * 0.8 + l * 5, az: A.z + A.r * 0.5 + l * 4, aa: 2.4, largue: { x, z, y, a } }); }
    if (D.b) { const s0 = d || o.largue; let px = s0.x, pz = s0.z, lg = 0; const P = D.b.map(([x, z, h]) => { lg += Math.hypot(x - px, z - pz); px = x; pz = z; return { x, z, y: h ? R.sol(x, z) + h : R.sol(s0.x, s0.z) - lg / (D.f || 6.6) }; });   // sans hauteur donnée : sur la ligne de plané
     P.forEach((q, i) => { const a = i ? P[i - 1] : s0, b = P[i + 1] || o.cible && { x: o.cible.x, z: o.cible.z } || q, dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; o.portes.push({ ...q, dx: dx / l, dz: dz / l, r: D.t === 'proxi' ? 13 : 20 }); }); }
    defis.push(o);
  }
  // forêt : feuillus en bas, sapins, puis mélèzes à la limite. Semée entière, puis éclaircie à la fin (`mince`) : le reste du décor garde sa place
  const re = mulberry32(4021), mince = new Set();
  const pas = 6.6, nx = T / pas, eauPres = (x, z) => R.eau(x, z) > -0.5 || LACS.some(L => R.dLac(L, x, z) < 1.12);
  for (let j = 0; j < nx; j++) for (let i = 0; i < nx; i++) {
    const x = (i + r() * 0.95) * pas, z = (j + r() * 0.95) * pas, a = r(), b = r(), c = r(); if (x < 6 || z < 6 || x > T - 6 || z > T - 6) continue; const H = R.sol(x, z); if (H > R.LIMITE_ARBRES) continue; const pt = R.pente(x, z); if (pt > 1.15) continue; const h = H * R.KY;
    let d = smooth(-0.12, 0.2, fbm(x * 0.0046 + 9, z * 0.0046, 3) + smooth(0.12, 0.5, pt) * 0.16 - smooth(60, 20, H) * 0.12) * 0.92 + 0.025; d *= smooth(178, 112, h + noise(x * 0.01, z * 0.01) * 40);
    if (a > d || eauPres(x, z) || R.sentier(x, z) > 0.05 || couloir(x, z, 5) || degage(x, z, 34) || presRem(x, z, 9) || presCh(x, z, 4)) continue; const dv = Math.hypot(x - vx, z - vz); if (dv < vr + 12 && !(dv > vr - 20 && b < 0.12)) continue;
    const feu = smooth(62, 18, h + noise(x * 0.015, z * 0.015) * 26) * 0.75, mel = smooth(95, 150, h + noise(x * 0.012 + 7, z * 0.012) * 34); let v; if (c < feu) v = b < 0.42 ? 6 : 7; else if (c < feu + (1 - feu) * mel * 0.8) v = b < 0.5 ? 4 : 8; else v = b < 0.12 ? 5 : r() * 4 | 0;
    const s = lerp(0.95, 1.6, r()) * lerp(1, 0.6, smooth(110, 178, h)), o = { x, z, y: H, s, a: r() * 6.283, v, r: 0.5 * s, t: 'arbre', top: H + (v === 7 ? 6 : 8.6) * s }; arbres.push(o); poser(o); if (re() > lerp(0.3, 0.82, smooth(-0.25, 0.3, noise(x * 0.011 + 31, z * 0.011)))) mince.add(o);
  }
  for (const a of arbres) if (!mince.has(a)) for (let j = Math.max(0, Math.ceil((a.z - 9) / R.PAS)); j <= Math.min(R.N - 1, (a.z + 9) / R.PAS); j++) for (let i = Math.max(0, Math.ceil((a.x - 9) / R.PAS)); i <= Math.min(R.N - 1, (a.x + 9) / R.PAS); i++) { const d = Math.hypot(i * R.PAS - a.x, j * R.PAS - a.z) / 9; if (d < 1) { const k = j * R.N + i; R.BOIS[k] = Math.min(1, R.BOIS[k] + (1 - d) * 0.46); } }
  for (let k = 0; k < 24000 && buissons.length < 4200; k++) { const x = 8 + r() * (T - 16), z = 8 + r() * (T - 16), a = r(), H = R.sol(x, z), h = H * R.KY; if (a > smooth(0.02, 0.4, fbm(x * 0.012 + 40, z * 0.012, 3)) || h > 235 || R.pente(x, z) > 1.05 || eauPres(x, z) || Math.hypot(x - vx, z - vz) < vr + 4 || R.sentier(x, z) > 0.02 || couloir(x, z) || degage(x, z, 4) || presRem(x, z, 4) || presCh(x, z, 2)) continue; buissons.push({ x, z, y: H, s: 0.7 + r() * 0.9, a: r() * 6.28, v: h > 100 ? (r() < 0.75 ? 0 : 1) : r() < 0.15 ? 0 : 1 }); }
  // rochers : pentes raides, crêtes, quelques blocs erratiques
  for (let k = 0; k < 26000; k++) {
    const x = 8 + r() * (T - 16), z = 8 + r() * (T - 16), a = r(), H = R.sol(x, z), h = H * R.KY, pt = R.pente(x, z), d = 0.014 + smooth(0.6, 1.1, pt) * 0.2 + smooth(165, 260, h) * 0.12;
    if (a > d || eauPres(x, z) && r() > 0.2 || Math.hypot(x - vx, z - vz) < vr + 8 || R.sentier(x, z) > 0.02 || couloir(x, z, 2) || degage(x, z, 3) || presRem(x, z, 8) || presCh(x, z, 5)) continue; const s = 0.7 + Math.pow(r(), 2.2) * 3.6;
    const o = { x, z, y: H, s, a: r() * 6.283, v: r() * 6 | 0, r: 0.8 * s, t: 'roc', top: H + 0.8 * s }; rochers.push(o); poser(o);
  }
  // cerfs-volants égarés : accrochés dans l'air près du relief, à attraper en vol
  const rc = mulberry32(915); for (let k = 0; k < 20000 && cerfs.length < 24; k++) { const x = 140 + rc() * (T - 280), z = 260 + rc() * (T - 420), u = rc(), v = rc(), H = R.sol(x, z), pt = R.pente(x, z); if (H > 720 || cerfs.some(c => Math.hypot(c.x - x, c.z - z) < 285)) continue; const h = pt > 0.6 ? 16 + u * 26 : 26 + u * 70; if (pt < 0.25 && v < 0.6) continue; let haut = 0; for (const o of voisins(x, z, 14)) haut = Math.max(haut, o.top - H); if (h < haut + 9) continue; cerfs.push({ x, z, y: H + h, id: cerfs.length, h }); }
  decouvrir(); aerodrome(); mince.delete(accroc.arbre); const reste = o => !mince.has(o); garder(arbres, reste); for (const [k, g] of grille) if (!g.every(reste)) grille.set(k, g.filter(reste));
}
// Découvertes : posées à la toute fin, pour ne rien changer au tirage des forêts et des cerfs-volants
export const marmottes = [], pages = [], arche = {}, coffre = {}, coupole = {}, accroc = {}, haies = [];
const libre = (x, z, m = 1.4) => { if (R.eau(x, z) > -0.4 || R.pente(x, z) > 0.7) return false; for (const o of voisins(x, z, 8)) if (Math.hypot(o.x - x, o.z - z) < o.r + m) return false; return !chalets.some(c => Math.hypot(c.x - x, c.z - z) < 6.5 * c.s); };
const caser = ([x, z, l, a], m) => { for (let k = 0; k < 400; k++) { const b = a + (k % 2 ? 1 : -1) * (k >> 1) * 0.16, d = l + (k / 40 | 0) * 1.3 * (k % 3 - 1), X = x + Math.sin(b) * d, Z = z + Math.cos(b) * d; if (libre(X, Z, m)) return { x: X, z: Z, y: R.sol(X, Z), a: Math.atan2(x - X, z - Z) }; } return { x, z, y: R.sol(x, z), a: 0 }; };
const garder = (L, f) => { let n = 0; for (const o of L) if (f(o)) L[n++] = o; L.length = n; }, obst = (x, z, r, h, t = 'roc') => { const y = R.sol(x, z); poser({ x, z, y, s: 1, r, t, top: y + h }); };
// aérodrome : la piste et ses abords sont dégagés, puis le hangar, la manche à air et les fanions des sauts
export const surAero = (s, l) => [AERO.x + Math.sin(AERO.a) * s + Math.cos(AERO.a) * l, AERO.z + Math.cos(AERO.a) * s - Math.sin(AERO.a) * l];   // s : le long de la piste, l : vers le nord
function aerodrome() {
  const dx = Math.sin(AERO.a), dz = Math.cos(AERO.a), hors = q => { const ex = q.x - AERO.x, ez = q.z - AERO.z, u = Math.abs(ex * dx + ez * dz), v = ex * dz - ez * dx; return !(u < AERO.l / 2 + 26 && Math.abs(v) < AERO.d + 5 || u < 46 && v > 0 && v < 36); }; for (const L of [arbres, buissons, rochers, cailloux]) garder(L, hors); for (const [k, g] of grille) if (g.some(q => q.t !== 'mur' && !hors(q))) grille.set(k, g.filter(q => q.t === 'mur' || hors(q)));
  const [hs, hl] = AERO.hangar; for (let u = -7; u <= 7; u += 1.75) obst(...surAero(hs + u, hl + 5.4), 0.9, 6, 'mur'); for (const u of [-7, 7]) for (let v = -4.6; v < 5; v += 1.6) obst(...surAero(hs + u, hl + v), 0.8, 5, 'mur'); obst(...surAero(...AERO.avion), 1.1, 2.4, 'mur');
  { const [x, z] = surAero(-34, 15); manches.push({ x, z, y: R.sol(x, z) }); } let n = 0; for (const D of DEFIS) if (D.avion) { const [x, z] = surAero(46 + n++ * 5.5, 13.5), P = (D.b || []).map(([x, z, y]) => ({ x, z, y, dx: 0, dz: 1, r: 14 })); defis.push({ ...D, portes: P, cible: D.c && atterro(D.c), ax: x, az: z, aa: AERO.a + Math.PI / 2, chute: D.chute && { x: D.chute[0], z: D.chute[1], y: D.chute[2], a: D.chute[3] } }); }
}
function decouvrir() {
  const c = id => CURIO.find(o => o.id === id); for (const o of CURIO) { o.y = R.sol(o.x, o.z); if (!o.r) continue; const loin = q => Math.hypot(q.x - o.x, q.z - o.z) > o.r; for (const L of [arbres, buissons, rochers, cailloux]) garder(L, loin); for (const [k, g] of grille) if (g.some(q => !loin(q))) grille.set(k, g.filter(loin)); }
  { const o = c('oiseau'); for (let j = 0; j < R.N; j++) { const dz = j * R.PAS - o.z; if (Math.abs(dz) > 80) continue; for (let i = 0; i < R.N; i++) { const d = Math.hypot(i * R.PAS - o.x, dz); if (d < 80) R.BOIS[j * R.N + i] *= smooth(58, 76, d); } } }
  // arche : l'ouverture regarde le côté où la crête plonge
  { const o = c('arche'); let m = -1e9; for (let k = 0; k < 24; k++) { const a = k * Math.PI / 24, s = Math.sin(a) * 45, q = Math.cos(a) * 45, d = 2 * o.y - R.sol(o.x + s, o.z + q) - R.sol(o.x - s, o.z - q); if (d > m) { m = d; arche.a = a; } } arche.x = o.x; arche.z = o.z; arche.y = o.y; arche.w = 19; arche.h = 27; const s = Math.cos(arche.a), q = -Math.sin(arche.a); for (const e of [-1, 1]) for (const [k, r, h] of [[1, 4.6, 14], [0.86, 3.4, 21]]) obst(o.x + s * arche.w * e * k, o.z + q * arche.w * e * k, r, h); }
  { const o = c('cercle'); for (let k = 0; k < 11; k++) obst(o.x + Math.sin(k * 0.5712) * 13, o.z + Math.cos(k * 0.5712) * 13, 0.9, 4); }
  { const o = c('tour'); obst(o.x, o.z, 4.6, 13); } { const o = c('avion'); obst(o.x, o.z, 1.6, 3); } { const o = c('nid'); obst(o.x, o.z, 0.6, 12); } { const o = c('sages'); for (const k of [-1, 0, 1]) obst(o.x + k * 5.5, o.z + Math.abs(k) * 1.5, 1.5, 6); }
  { const o = c('labyrinthe'), t = (a, r) => { const x = o.x + Math.sin(a) * r, z = o.z + Math.cos(a) * r; haies.at(-1).push([x, z]); obst(x, z, 0.75, 2, 'haie'); };
    for (const [r, T] of ANNEAUX) { haies.push([]); const e = 2.6 / r, n = Math.floor((6.2832 - 2 * e) * r / 1.3); for (let i = 0; i <= n; i++) t(T[0] + e + (6.2832 - 2 * e) * i / n, r); } for (const [a, b, g] of CLOISONS) { haies.push([]); const n = Math.round((b - a) / 1.2); for (let i = 0; i <= n; i++) t(g, a + (b - a) * i / n); } }
  { const o = c('accroc'); let m = 1e9; for (const a of arbres) { const d = Math.hypot(a.x - o.x, a.z - o.z) + (a.s < 1 ? 12 : 0) + (a.v < 4 ? 0 : 20); if (d < m) { m = d; accroc.arbre = a; } } const a = accroc.arbre; o.x = a.x; o.z = a.z; o.y = a.y; }
  { const l = LIEUX.find(q => q.id === 'observatoire'); Object.assign(coupole, caser([l.x, l.z, 19, 4.4], 4)); obst(coupole.x, coupole.z, 3.6, 7); }
  for (const L of highlines) for (const [x, z] of [L.A, L.B]) obst(x, z, 0.4, 1.1, 'mur');
  for (const p of PAGES) pages.push(caser([p.x, p.z, p.l, p.a], 1)); Object.assign(coffre, caser([COFFRE.x, COFFRE.z, COFFRE.l, COFFRE.a], 1)); for (const p of CACHETTES) marmottes.push(caser(p, 1));
}
