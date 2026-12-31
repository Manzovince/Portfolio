// Le refuge du Grand-Duc, sur l'éperon au-dessus du village : route des traîneaux, terrasse, descente aux flambeaux. Terrain, obstacles et cortège, sans dépendance graphique (modèles : veillee.js)
// Tracé après la forêt pour ne pas la déplacer.
import { lerp, clamp, smooth, spline, damp, wrap } from './util.js?v=23';
import * as R from './relief.js?v=23';
export const HUTTE = { nom: 'Refuge du Grand-Duc', x: 634, z: 1481, a: Math.PI, s: 1.55, y: 0 }, COUR = { x: 632, z: 1465, r: 15, y: 0 };
export const FEU = { x: 780, z: 1352, y: 0 };   // le grand feu de l'arrivée, derrière l'église
// la route quitte le sentier des traîneaux, monte en un seul lacet et fait une boucle dans la cour : les chiens y font demi-tour d'eux-mêmes
export const ROUTE = { nom: 'Route du refuge', l: 4.6, pts: [[566, 1353.5], [546, 1361], [527, 1372], [506, 1383], [482, 1391], [458, 1400], [434, 1408], [410, 1413], [386, 1416], [362, 1418], [338, 1421], [314, 1426], [290, 1431], [270, 1432], [257, 1433], [248, 1439], [247, 1448], [255, 1455], [270, 1456], [290, 1454], [310, 1452], [334, 1449], [358, 1448], [382, 1449], [406, 1451], [430, 1455], [454, 1462], [478, 1468], [502, 1470], [526, 1471], [550, 1472], [574, 1471], [598, 1467], [616, 1464]] };
const BOUCLE = [[616, 1464], [626, 1459], [635, 1458], [640, 1463], [637, 1469], [629, 1470.5], [620, 1467], [608, 1466]];
export const DESCENTE = { id: 'flambeaux', nom: 'Descente aux flambeaux', c: 'bleue', l: 12, libre: true, pts: [[646, 1464], [666, 1463], [700, 1461], [738, 1456], [772, 1451], [795, 1443], [801, 1430], [790, 1420], [762, 1415], [730, 1409], [704, 1400], [690, 1388], [692, 1374], [708, 1363], [732, 1355], [756, 1351], [772, 1350]] };
export const route = [], TORCHES = [], PANNEAU = { x: 0, z: 0, a: 0, y: 0 };
const lisser = (y, r) => y.map((_, i) => { let s = 0, w = 0; for (let k = -r; k <= r; k++) { const g = r + 1 - Math.abs(k); s += y[clamp(i + k, 0, y.length - 1)] * g; w += g; } return s / w; });
const pres = (P, x, z) => { let b = null, m = 1e9; for (const p of P) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < m) { m = d; b = p; } } return [b, Math.sqrt(m)]; };
// entaille la pente le long d'une ligne dont chaque point porte sa hauteur : replat au milieu, talus proportionnel au déblai
function tailler(P, demi, tasse, H0) {
  const { H, DAME, LAT, N, PAS } = R, T = demi + 20, vus = new Map();
  P.forEach((p, i) => { for (let b = Math.max(0, Math.ceil((p.z - T) / PAS)); b <= Math.min(N - 1, (p.z + T) / PAS); b++) for (let a = Math.max(0, Math.ceil((p.x - T) / PAS)); a <= Math.min(N - 1, (p.x + T) / PAS); a++) { const d = Math.hypot(a * PAS - p.x, b * PAS - p.z), k = b * N + a, v = vus.get(k); if (d < T && (!v || d < v[0])) vus.set(k, [d, i, a * PAS, b * PAS]); } });
  for (const [k, [d, i, x, z]] of vus) { const p = P[i], u = clamp((x - p.x) * p.dx + (z - p.z) * p.dz, -1.2, 1.2), q = P[clamp(i + (u > 0 ? 1 : -1), 0, P.length - 1)], y = p.y + (q.y - p.y) * Math.abs(u) / 2, ec = H0[k] - y, f = 2.5 + Math.abs(ec) * 1.25; H[k] = lerp(H[k], y, smooth(demi + f, demi, d));
    const g = smooth(demi + 1, demi - 1, d) * tasse; if (g > DAME[k]) { DAME[k] = g; LAT[k] = -(x - p.x) * p.dz + (z - p.z) * p.dx; } }
}
export function tracerRefuge({ arbres, rochers, retirer, poser }) {
  const { H, DAME, N, PAS } = R, brut = p => R.hauteurBrute(p.x, p.z);
  // la route monte régulièrement, de la vallée à la cour
  const A = spline(ROUTE.pts, 2), y0 = brut(A[0]) - 0.1, y1 = 85.2, pr = lisser(A.map((p, i) => lerp(y0, y1, i / (A.length - 1))), 14); A.forEach((p, i) => { p.y = lerp(pr[i], y0, smooth(24, 0, p.s)); if (p.s > A.len - 20) p.y = lerp(p.y, y1, smooth(A.len - 20, A.len, p.s)); });
  const D = spline(DESCENTE.pts, 2); const fd = brut(D[D.length - 1]); let y = lisser(lisser(D.map((p, i) => { const f = i / (D.length - 1); return lerp(brut(p), lerp(y1, fd, 1 - Math.pow(1 - f, 1.35)), 0.55); }), 16), 16); y = y.map((v, i) => lerp(y1, v, smooth(4, 46, D[i].s))); for (let i = 1; i < y.length; i++) y[i] = Math.min(y[i], y[i - 1] - 0.05); y = lisser(y, 8); D.forEach((p, i) => { p.y = y[i]; });
  const H0 = H.slice(); tailler(A, ROUTE.l / 2, 2, H0); tailler(D, DESCENTE.l / 2, 1, H0);
  // la cour et l'assise de la maison
  for (let j = (COUR.z - 60) / PAS | 0; j < N; j++) for (let i = (COUR.x - 60) / PAS | 0; i <= (COUR.x + 60) / PAS; i++) { const k = j * N + i, x = i * PAS, z = j * PAS, d = Math.min(Math.hypot(x - COUR.x, z - COUR.z) - COUR.r, Math.hypot(x - HUTTE.x, z - HUTTE.z + 1) - 9.5), w = smooth(3 + Math.abs(H0[k] - y1) * 1.2, 0, d); if (w > 0) H[k] = lerp(H[k], y1, w); if (d < 0) DAME[k] = Math.max(DAME[k], smooth(0, -3, d)); }
  R.normales(); for (const p of A) p.y = R.sol(p.x, p.z); route.length = 0; route.push(...A, ...spline(BOUCLE, 2)); HUTTE.y = R.sol(HUTTE.x, HUTTE.z); COUR.y = R.sol(COUR.x, COUR.z); FEU.y = R.sol(FEU.x, FEU.z);
  const pts = spline(DESCENTE.pts, 4); pts.forEach(p => { p.w = DESCENTE.l / 2; p.y = R.sol(p.x, p.z); }); DESCENTE.P = pts; R.pistes.push({ ...DESCENTE, P: undefined, pts, len: (pts.length - 1) * 4 });
  // flambeaux plantés au bord de la descente, un de chaque côté tour à tour
  TORCHES.length = 0; for (let s = 10, k = 0; s < D.len - 12; s += 13, k++) { const p = D[s / 2 | 0], c = (k % 2 ? 1 : -1) * (DESCENTE.l / 2 + 0.7), x = p.x - p.dz * c, z = p.z + p.dx * c; TORCHES.push([x, z]); }
  for (let k = 0; k < 7; k++) { const a = -2.1 + k * 0.7; TORCHES.push([COUR.x + Math.sin(a + Math.PI) * 13.4, COUR.z + Math.cos(a + Math.PI) * 13.4]); }
  { const p = A.find(q => q.s > 12); PANNEAU.x = p.x + p.dz * 4.2; PANNEAU.z = p.z - p.dx * 4.2; PANNEAU.a = Math.atan2(p.dx, p.dz) + Math.PI; PANNEAU.y = R.sol(PANNEAU.x, PANNEAU.z); }
  const gene = (o, m) => pres(route, o.x, o.z)[1] < ROUTE.l / 2 + 1.4 + m || pres(D, o.x, o.z)[1] < DESCENTE.l / 2 + 2 + m || Math.hypot(o.x - COUR.x, o.z - COUR.z) < COUR.r + 3 + m || Math.hypot(o.x - HUTTE.x, o.z - HUTTE.z) < 12 + m || Math.hypot(o.x - FEU.x, o.z - FEU.z) < 9 + m || o.x > 560 && o.x < 700 && o.z > 1425 && o.z < COUR.z && Math.abs(o.x - COUR.x) < 16 + (COUR.z - o.z) * 0.5;   // vue dégagée vers la vallée
  for (const L of [arbres, rochers]) { let n = 0; for (const o of L) { if (o.z > 1330 && o.x > 200 && o.x < 860) { if (gene(o, o.r || 0) || Math.hypot(o.x - PANNEAU.x - 3, o.z - PANNEAU.z) < 9) { retirer(o); continue; } o.y = R.sol(o.x, o.z); } L[n++] = o; } L.length = n; }
  const c = Math.cos(HUTTE.a), s = Math.sin(HUTTE.a), k = HUTTE.s; for (const [u, v] of [[-2, -1.6], [0, -1.6], [2, -1.6], [-2, 1], [0, 1], [2, 1]]) poser({ x: HUTTE.x + (u * c + v * s) * k, z: HUTTE.z + (-u * s + v * c) * k, r: 1.7 * k, t: 'mur' });
  poser({ x: 631.5, z: 1464, r: 0.8, t: 'mur', y: COUR.y, h: 1 }); poser({ x: FEU.x, z: FEU.z, r: 1.3, t: 'mur', y: FEU.y, h: 1 }); poser({ x: PANNEAU.x, z: PANNEAU.z, r: 0.2, t: 'mur' });
  R.eclairer([[COUR.x, COUR.z, 24], [HUTTE.x, HUTTE.z - 9, 16], [FEU.x, FEU.z, 20], ...TORCHES.map(([x, z]) => [x, z, 11])]);
}

// ── le cortège : neuf skieurs un flambeau à la main, réglés sur l'allure du joueur, en serpent sur la piste
export const FILE = [58, 51, 44, 37, 30, 23, -8, -15, -22];   // place de chacun par rapport au joueur, en mètres
const point = s => { const P = DESCENTE.P, f = clamp(s / 4, 0, P.length - 1.001), i = f | 0, a = P[i], b = P[i + 1], t = f - i; return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), dx: a.dx, dz: a.dz }; };
export const DEPART = 27;
export class Cortege {
  constructor() { this.on = false; this.L = FILE.map((d, i) => ({ i, d, s: 0, v: 0, x: 0, y: 0, z: 0, cap: 0, n: { x: 0, y: 1, z: 0 } })); }
  get len() { return DESCENTE.P.length * 4 - 4; }
  partir() { this.on = true; this.parti = this.fini = false; this.t = 0; this.sJ = DEPART; for (const o of this.L) { Object.assign(o, { s: DEPART + o.d, v: 0, pied: false, marche: 0, pas: o.i, but: null }); this.placer(o, 0); o.cap = Math.atan2(o.dx, o.dz); } }
  placer(o, dt) { const p = point(o.s), l = 3.3 * Math.sin(o.s * 0.085) * smooth(28, 60, o.s), x = p.x - p.dz * l, z = p.z + p.dx * l; o.dx = p.dx; o.dz = p.dz; if (dt) { o.vx = (x - o.x) / dt; o.vz = (z - o.z) / dt; if (Math.hypot(o.vx, o.vz) > 0.7) o.cap += wrap(Math.atan2(o.vx, o.vz) - o.cap) * (1 - Math.exp(-8 * dt)); } o.x = x; o.z = z; }
  // J : le joueur. Rend 'arrive' une seule fois, quand il rejoint le feu avec les autres
  pas(dt, J) {
    if (!this.on) return null; this.t += dt; const P = DESCENTE.P; let b = 0, m = 1e9; for (let i = 0; i < P.length; i++) { const d = Math.hypot(P[i].x - J.x, P[i].z - J.z); if (d < m) { m = d; b = i; } }
    const loin = m > 45, len = this.len; if (!loin) this.sJ = b * 4; if (!this.parti && (this.sJ > DEPART + 5 || J.v > 2.5 && !J.arret)) this.parti = true;
    let rang = 0; for (const o of this.L) {
      if (o.but) { const dx = o.but[0] - o.x, dz = o.but[1] - o.z, d = Math.hypot(dx, dz), v = Math.min(2, d * 1.5); o.v = v; o.x += dx / (d || 1) * v * dt; o.z += dz / (d || 1) * v * dt; o.marche = clamp(v); o.pas += v * dt * 3; const a = d > 0.4 ? Math.atan2(dx, dz) : Math.atan2(FEU.x - o.x, FEU.z - o.z); o.cap += wrap(a - o.cap) * (1 - Math.exp(-6 * dt)); o.pied = true; rang++; continue; }
      let but = 0; if (this.parti) but = loin ? 6.5 : clamp(5.5 + (this.sJ + o.d - o.s) * 0.55, o.d < 0 ? 0 : 2.2, 14); o.v = damp(o.v, but, 1.6, dt); o.s += o.v * dt; this.placer(o, dt); if (o.s > len - 9) { const a = 0.35 + o.i * 0.52; o.but = [FEU.x + Math.sin(a) * 4.4, FEU.z + Math.cos(a) * 4.4]; }
    }
    if (!this.fini && Math.hypot(J.x - FEU.x, J.z - FEU.z) < 14 && rang > 4) { this.fini = true; return 'arrive'; }
    if (Math.hypot(J.x - FEU.x, J.z - FEU.z) > 170 && (this.fini || loin) && this.L.every(o => Math.hypot(o.x - J.x, o.z - J.z) > 110)) this.on = false; return null;
  }
}
