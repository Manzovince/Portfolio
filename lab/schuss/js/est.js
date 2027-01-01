// Le versant est : la Face oubliée (freeride, jamais damée) et le vieux téléski à réparer. Terrain, tracé, pièces, note. Sans dépendance graphique (modèles : perche.js)
// Tracé après la forêt pour ne pas la déplacer.
import { lerp, clamp, smooth, noise, spline } from './util.js?v=24';
import * as R from './relief.js?v=24'; import { LIEUX, BONSHOMMES, POTEAUX, place, lieu } from './lieux.js?v=24';
export const FACE = { id: 'face', nom: 'La Face oubliée', c: 'noire', l: 64, libre: true, pts: [[1474, 704], [1468, 734], [1455, 780], [1437, 838], [1414, 900], [1390, 958], [1362, 1016], [1332, 1074], [1307, 1130], [1290, 1180], [1278, 1216]] };
// s : mètres depuis le haut, l : mètres sur le côté (négatif = à gauche en descendant), de a à b. h : hauteur du saut, v : points de ligne
export const BARRES = [
  { id: 'corniche', nom: 'La Corniche', s: 74, a: -34, b: 10, h: 3.4, v: 6 },
  { id: 'marche', nom: 'La Marche', s: 160, a: -34, b: -13, h: 4.2, v: 8 }, { id: 'enclume', nom: 'L’Enclume', s: 166, a: -9, b: 9, h: 6.6, v: 13 }, { id: 'balcon', nom: 'Le Balcon', s: 156, a: 14, b: 34, h: 3.4, v: 6 },
  { id: 'rideau', nom: 'Le Rideau', s: 382, a: -34, b: -12, h: 4.4, v: 8 }, { id: 'grandsaut', nom: 'Le Grand Rocher', s: 390, a: -7, b: 12, h: 7.4, v: 14 },
];
// trois couloirs entre deux arêtes rocheuses
export const ARETES = [{ l: -11, a: 232, b: 322, h: 9, w: 6 }, { l: 10, a: 238, b: 326, h: 10, w: 7 }];
export const COULOIRS = [{ id: 'cg', nom: 'Couloir du Levant', a: -34, b: -11, v: 6 }, { id: 'cc', nom: 'Le Goulet', a: -11, b: 10, v: 12 }, { id: 'cd', nom: 'Couloir de l’Ombre', a: 10, b: 34, v: 6 }];
export const PORTE = 296;   // s où l'on regarde dans quel couloir on est
const BOSSES = { a: 430, b: 505, h: 1.15 };   // champ d'oreillers de neige
export const W = 34; const FONDU = 22;
// position sur la face : s et l au point le plus proche
export function situer(x, z) { const P = FACE.P; if (!P || x < 1200 || z < 660 || z > 1260) return null; let m = 1e9, b = 0; for (let i = 0; i < P.length; i++) { const d = (P[i].x - x) ** 2 + (P[i].z - z) ** 2; if (d < m) { m = d; b = i; } } const q = P[b], ex = x - q.x, ez = z - q.z; return { s: b * 4 + clamp(ex * q.dx + ez * q.dz, -4, 4), l: -ex * q.dz + ez * q.dx, d: Math.sqrt(m) }; }
const bord = (B, l) => smooth(B.a - 3, B.a + 2, l) * smooth(B.b + 3, B.b - 2, l);
// hauteur ajoutée au profil : la neige s'adoucit sur un replat avant chaque barre, puis tout tombe d'un coup
function ajout(s, l) { let y = 0;
  for (const B of BARRES) { const u = s - B.s - noise(l * 0.23, B.s) * 1.6; if (u > 0 || u < -46) continue; y += B.h * bord(B, l) * Math.pow(smooth(-46, -4, u), 1.2); }
  for (const A of ARETES) { const w = A.w * (0.8 + 0.35 * noise(s * 0.09, A.l)), e = Math.abs(l - A.l - noise(s * 0.05, A.l + 7) * 2.4); y += A.h * smooth(w, w * 0.25, e) * smooth(A.a - 4, A.a + 16, s) * smooth(A.b + 6, A.b - 22, s) * (0.82 + 0.3 * noise(s * 0.16, l * 0.2)); }
  if (s > BOSSES.a && s < BOSSES.b) y += BOSSES.h * (0.5 - 0.5 * Math.cos((s - BOSSES.a) / 15 * 6.2832)) * (0.5 + 0.5 * Math.cos((l + Math.floor((s - BOSSES.a) / 15) * 6) / 12 * 6.2832)) * smooth(BOSSES.a, BOSSES.a + 10, s) * smooth(BOSSES.b, BOSSES.b - 10, s);
  return y; }

// ── téléski : dans l'axe des vieux poteaux, prolongé jusqu'au plateau
export const PERCHE = { id: 'perche', nom: 'Le vieux téléski', type: 'perche', r: 0 };
export const PIECES = [{ id: 0, nom: 'La poulie', x: 1349, z: 566 }, { id: 1, nom: 'La courroie', x: 1346, z: 688 }, { id: 2, nom: 'La manivelle', x: 1306, z: 792 }];
export const MOTO = { x: 0, y: 0, z: 0, a: 0 };   // motoneige qui ramène au téléski, en bas de la face
export const reparable = E => PIECES.every(p => E.pieces.includes(p.id));
export const U0 = 40, U1 = -262;   // départ et arrivée, dans le repère du lieu (u vers l'aval)
export const MATS = [...POTEAUX.filter(u => u), -84, -124, -164, -204, -238, -266].sort((a, b) => b - a);
function telesk({ poser, remontees }) {
  const l = lieu('teleski'), a = place(l, U0, -1), b = place(l, U1, -1), len = U0 - U1, dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
  for (const u of MATS) if (!POTEAUX.includes(u)) { const p = place(l, u); poser({ x: p.x, z: p.z, r: 0.28, t: 'poteau' }); }
  remontees.push({ ...PERCHE, bas: [a.x, a.z], haut: [b.x, b.z], len, dx, dz, v: 3, n: Math.round(len * 2 / 13), larg: 1, phase: 0, gares: [], pyl: [], cable: s => { const x = a.x + dx * s, z = a.z + dz * s; return { x, z, y: R.sol(x, z) + 3.32 }; } });
}
export function tracerEst({ arbres, rochers, retirer, poser, remontees }) {
  const { H, DAME, N, PAS } = R, H0 = H.slice(), pts = FACE.P = spline(FACE.pts, 4), n = pts.length;
  // profil en long : la montagne telle qu'elle est, lissée, et toujours descendante
  let y = pts.map(q => R.hauteurBrute(q.x, q.z)); for (let t = 0; t < 3; t++) y = y.map((_, i) => { let s = 0, w = 0; for (let k = -9; k <= 9; k++) { const g = 10 - Math.abs(k); s += y[clamp(i + k, 0, n - 1)] * g; w += g; } return s / w; }); for (let i = 1; i < n; i++) y[i] = Math.min(y[i], y[i - 1] - 0.3); pts.forEach((q, i) => { q.y = y[i]; q.w = FACE.l / 2; });
  for (let j = 660 / PAS; j <= 1260 / PAS; j++) for (let i = 1200 / PAS; i < N; i++) {
    const k = j * N + i, p = situer(i * PAS, j * PAS); if (!p || p.d > W + FONDU + 4) continue; const w = smooth(W + FONDU, W - 2, Math.abs(p.l)) * smooth(-2, 34, p.s) * smooth((n - 1) * 4, (n - 1) * 4 - 40, p.s) * (1 - Math.min(1, DAME[k])); if (w <= 0) continue;
    const f = clamp(p.s / 4, 0, n - 1.001), i0 = f | 0, yy = lerp(y[i0], y[i0 + 1], f - i0); H[k] = lerp(H0[k], yy + clamp(H0[k] - yy, -16, 16) * 0.55 + ajout(p.s, p.l), w);
  }
  R.normales(); R.pistes.push({ ...FACE, pts, len: (n - 1) * 4, P: undefined });
  const pres = (o, m) => { const p = situer(o.x, o.z); if (p && Math.abs(p.l) < W - 6 + m && p.s > -2 && p.s < n * 4 + 9) return true; const fin = pts[n - 1]; if (Math.hypot(o.x - fin.x - fin.dx * 14, o.z - fin.z - fin.dz * 14) < 34 + m) return true; const l = lieu('teleski'), s = Math.sin(l.a), c = Math.cos(l.a), ex = o.x - l.x, ez = o.z - l.z, u = ex * s + ez * c, v = ex * c - ez * s; return u < U0 + 14 && u > U1 - 22 && Math.abs(v) < 4.5 + m || Math.hypot(u - U1 + 6, v) < 13 || Math.abs(o.x - 1474) < 9 + m && o.z > 606 && o.z < 712 || PIECES.some(q => Math.hypot(q.x - o.x, q.z - o.z) < 4 + m); };
  for (const L of [arbres, rochers]) for (let i = L.length - 1; i >= 0; i--) { const o = L[i]; if (o.x < 1200 || o.z < 540 || o.z > 1270) continue; if (pres(o, (o.r || 0) + 1)) { retirer(o); L.splice(i, 1); } else o.y = R.sol(o.x, o.z); }
  for (const b of BONSHOMMES) if (b.x > 1200) b.y = R.sol(b.x, b.z);
  // rochers : au bord des barres et sur les arêtes, jamais dans une réception
  const roc = (s, l, t, v, k) => { const f = clamp(s / 4, 0, n - 1.001), q = pts[f | 0], x = q.x + q.dx * (s % 4) - q.dz * l, z = q.z + q.dz * (s % 4) + q.dx * l, o = { x, z, y: R.sol(x, z) - 0.15 * t, s: t, a: k * 2.4, v, r: 0.75 * t, t: 'roc', h: 0.7 * t }; rochers.push(o); poser(o); }; let k = 0;
  for (const B of BARRES) for (const [l, e] of [[B.a - 1.2, 1], [B.b + 1.2, 1]]) { roc(B.s - 1, l, 1.3 + (k % 3) * 0.3, [0, 1, 5][k % 3], ++k); roc(B.s + 2.4, l + (l > 0 ? 0.8 : -0.8), 0.9, 5, ++k); }
  for (const A of ARETES) for (let s = A.a + 6; s < A.b - 6; s += 9) roc(s, A.l + noise(s, 3) * 1.5, 1.5 + (k % 4) * 0.35, k % 5 === 0 ? 3 : [0, 1, 5][k % 3], ++k);
  { const q = pts[n - 4], l = -13; Object.assign(MOTO, { x: q.x - q.dz * l, z: q.z + q.dx * l, a: Math.atan2(q.dx, q.dz) + 2.2 }); MOTO.y = R.sol(MOTO.x, MOTO.z); poser({ x: MOTO.x, z: MOTO.z, r: 0.9, t: 'mur', h: 1.1, y: MOTO.y }); }
  for (const q of PIECES) q.y = R.sol(q.x, q.z);
  telesk({ poser, remontees });
}

// ── la note, sur 100 : ligne 40, sauts 35, fluidité 25
export class Note {
  constructor() { this.L = 0; this.J = 0; this.t = 0; this.ok = 0; this.ch = 0; this.fait = new Set(); this.sp = null; this.k = 0; this.noms = []; }
  // rend le nom du passage qui vient d'être franchi
  pas(dt, S) {
    const p = situer(S.x, S.z); if (!p) return null; let nom = null; this.t += dt; if (this.t > 2) { this.k += dt; if (S.etat !== 'chute') this.ok += dt * smooth(4, 12.5, S.v) * (1 - 0.6 * clamp(S.frein || 0)); }
    const a = this.sp; this.sp = p; if (!a || p.s <= a.s) return null; const prend = (q, v) => { if (this.fait.has(q.id)) return; this.fait.add(q.id); this.L += v; this.noms.push(q.nom); nom = q.nom; };
    for (const B of BARRES) if (a.s < B.s + 2 && p.s >= B.s + 2 && p.l > B.a && p.l < B.b && S.etat === 'air') this.vol = B;
    if (a.s < PORTE && p.s >= PORTE) for (const C of COULOIRS) if (p.l > C.a && p.l <= C.b) prend(C, C.v);
    if (this.vol && S.etat === 'sol') { prend(this.vol, this.vol.v); this.vol = null; } if (S.etat === 'chute') this.vol = null;
    return nom;
  }
  saut(e) { if (e.tair > 0.55) this.J += (2.6 * Math.min(e.tair, 2.4) + (e.fig?.pts || 0) / 150) * (e.parfait ? 1.2 : e.limite ? 0.5 : 1); }
  chute() { this.ch++; }
  get ligne() { return Math.round(Math.min(40, this.L)); } get sauts() { return Math.round(Math.min(35, this.J)); } get fluide() { const p = clamp(((this.sp?.s || 0) - 30) / 480); return Math.round(Math.max(0, 25 * p * (this.k ? this.ok / this.k : 1) - 9 * this.ch)); }
  get total() { return this.ligne + this.sauts + this.fluide; }
}
