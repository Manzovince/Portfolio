// La Cabriole : slopestyle d'été dans le vallon de l'est, sous la montgolfière. Tracé, terrain sculpté, modules, wall-ride. Sans dépendance graphique (modèles : parc.js)
// Sous la première partie en virages, tout suit un axe plein sud posé sur la grille du relief : les parois du half-pipe gardent des arêtes nettes.
import { lerp, clamp, smooth, noise } from './util.js?v=20';
import * as R from './relief.js?v=20'; import { REMONTEES } from './domaine.js?v=20';
export const AXE = 1072, Z0 = 704, Z1 = 1012;
export const CABRIOLE = { id: 'cabriole', nom: 'La Cabriole', c: 'parc', g: 'saut', l: 9, b: 1.7, pts: [[1106, 592], [1114, 616], [1105, 644], [1087, 664], [1075, 685], [1072, 706], [1072, 760], [1072, 820], [1072, 880], [1072, 940], [1072, 1010], [1074, 1022], [1081, 1031]] };
const PROFIL = [[704, 60.5], [712, 59], [738, 55], [792, 46], [826, 41], [902, 31.6], [926, 27.8], [942, 26.6], [1000, 14.8], [1012, 14.2]];
// half-pipe en terre : f demi-largeur du fond, l lèvre, h hauteur, r longueur d'entrée et de sortie
export const TUBE = { z0: 828, z1: 902, f: 3, l: 8.6, h: 3.1, r: 9 };
// tables : z pied du tremplin, d décalage (vers l'est), mêmes mesures que les modules ordinaires ; la dernière est le grand saut
export const TABLES = [{ z: 744, d: -10, w: 4.4, h: 1.2, L: 6.5, G: 4, R: 8 }, { z: 743, d: 0, w: 5.4, h: 1.9, L: 8, G: 7, R: 11 }, { z: 742, d: 10, w: 5, h: 2.5, L: 9.5, G: 9.5, R: 13 }, { z: 927, d: 0, w: 9, h: 4.4, L: 15, G: 18, R: 27, e: 3 }];
// f : arc (arc-en-ciel) ou coude (plat, pente, plat), a : flèche
export const BARRES = [{ t: 'box', z: 716, d: -10, L: 14, h: 0.5, f: 'arc', a: 1.1 }, { t: 'box', z: 716, d: 0, L: 15, h: 0.55 }, { t: 'rail', z: 716, d: 10, L: 16, h: 0.6, f: 'coude', a: 0.45 }, { t: 'rail', z: 796, d: 10, L: 18, h: 0.6, f: 'arc', a: 0.9 }];
export const BOSSES = { z0: 795, z1: 823, n: 4, h: 0.55, w: 3 };
// wall-ride : pied de la courbe en d, côté c (−1 : à l'ouest), r rayon de la courbe, haut : longueur de planche jusqu'au bord, mesurée le long de la paroi
export const PAROI = { z0: 794, z1: 820, x: AXE - 12.2, c: -1, r: 2.3, haut: 4.6, max: 1.38 };
export const TOUR = { x: AXE + 18, z: 868 };
export const base = z => { let i = 0; while (i < PROFIL.length - 2 && PROFIL[i + 1][0] < z) i++; const [a, y] = PROFIL[i], [b, v] = PROFIL[i + 1]; return lerp(y, v, clamp((z - a) / (b - a))); };
const doux = z => { let s = 0; for (let k = -4; k <= 4; k++) s += base(z + k) * (5 - Math.abs(k)); return s / 25; };   // cassures arrondies : elles ne font pas décoller toutes seules
export const plein = z => smooth(TUBE.z0, TUBE.z0 + TUBE.r, z) * smooth(TUBE.z1, TUBE.z1 - TUBE.r, z);
// sommes-nous dans le half-pipe ? d : écart signé à l'axe, k : hauteur relative des parois
export const tube = (x, z) => { const d = x - AXE; return z > TUBE.z0 && z < TUBE.z1 && Math.abs(d) < TUBE.l + 1.5 ? { T: TUBE, d, k: plein(z) } : null; };
// point de la paroi à la longueur s : écart au pied, hauteur, inclinaison
export const courbeParoi = s => { const P = PAROI, a = Math.min(s / P.r, P.max), m = Math.max(0, s - P.r * P.max); return { q: P.r * Math.sin(a) + m * Math.cos(a), y: P.r * (1 - Math.cos(a)) + m * Math.sin(a), a }; };
export const surParoi = (x, z) => z > PAROI.z0 && z < PAROI.z1 ? (x - PAROI.x) * PAROI.c : -9;

const bosse = (d, z) => { const B = BOSSES; return z > B.z0 && z < B.z1 ? B.h * (0.5 - 0.5 * Math.cos((z - B.z0) / (B.z1 - B.z0) * B.n * 6.2832)) * smooth(B.w + 1.6, B.w, Math.abs(d)) : 0; };
const relief = (d, z) => { const a = Math.abs(d), T = TUBE; return doux(z) + bosse(d, z) + T.h * plein(z) * (a <= T.l ? Math.pow(clamp((a - T.f) / (T.l - T.f)), 2) : smooth(T.l + 7, T.l + 2.4, a)); };
// terre battue : trois lignes en haut, qui se rejoignent dans le half-pipe puis dans l'élan du grand saut ; l'herbe reste entre elles
const terre = (d, z) => { const n = noise(d * 0.45, z * 0.45) * 0.7, a = Math.abs(d) + n, l = z < 826 ? smooth(702, 712, z) * smooth(836, 822, z) * smooth(3.7, 2.9, Math.abs(a - 10)) : 0, w = z < 826 ? 4.4 : z < 838 ? lerp(4.4, 11, (z - 826) / 12) : z < 894 ? 11 : z < 918 ? lerp(11, 6.4, (z - 894) / 24) : 6.4; return Math.max(l, smooth(w + 0.6, w - 0.4, a), smooth(819, 824, z) * smooth(842, 834, z) * smooth(13.5, 12.5, a)); };

const plat = (X, Z, r, bord) => { const { H, N } = R, y = R.hauteurBrute(X, Z); for (let j = Z - r - bord | 0; j <= Z + r + bord; j++) for (let i = X - r - bord | 0; i <= Math.min(N - 1, X + r + bord); i++) { const k = smooth(r + bord, r, Math.hypot(i - X, j - Z)); if (k > 0) H[j * N + i] = lerp(H[j * N + i], y, k); const v = 0.85 * smooth(r - 2.5, r - 5, Math.hypot(i - X, j - Z) + noise(i * 0.31, j * 0.31) * 3.4); if (v > R.SENT[j * N + i]) R.SENT[j * N + i] = v; } };
// appelé en dernier par construireMonde, pour que la forêt et les cachettes du reste du domaine ne bougent pas
export function tracerFreestyle({ arbres, buissons, rochers, clarines, retirer, poser, inscrire, rails, poteaux, surPiste, quadriller, lever }) {
  const { H, SENT, LAT, BOS, N } = R, H0 = H.slice(), S0 = SENT.slice(), L = REMONTEES.find(l => l.tard); plat(...L.bas, 12, 20); plat(...L.haut, 11, 14);
  R.tailler(CABRIOLE, 0); const p = R.pistes[R.pistes.length - 1];
  for (let z = Z0 - 6; z <= Z1 + 6; z++) for (let x = AXE - 40; x <= AXE + 46; x++) {
    const d = x - AXE, k = z * N + x, W = d > 0 ? lerp(15.5, 22, plein(z)) : lerp(17.5, 15, plein(z)), w = smooth(W + (d > 0 ? 22 : 15), W, Math.abs(d)) * smooth(Z0 - 6, Z0 + 6, z) * smooth(Z1 + 6, Z1 - 8, z); if (w <= 0) continue;
    H[k] = lerp(H[k], relief(d, z), w); const t = terre(d, z) * smooth(Z0 - 2, Z0 + 4, z) * smooth(Z1, Z1 - 6, z); if (z > Z0 + 4 && z < Z1 - 6) { SENT[k] = t; LAT[k] = -d; BOS[k] = bosse(d, z); } else if (t > SENT[k]) { SENT[k] = t; LAT[k] = -d; }
  }
  for (let k = 0; k < N * N; k++) if (S0[k] > 0) { H[k] = lerp(H[k], H0[k], S0[k]); SENT[k] = Math.max(SENT[k], S0[k]); }   // les sentiers voisins ne bougent pas
  for (const q of p.pts) q.y = R.hauteurBrute(q.x, q.z); R.normales(); quadriller(p);
  const s = z => { let b = 0, m = 1e9; p.pts.forEach(q => { const d = Math.abs(q.z - z) + Math.abs(q.x - AXE); if (d < m) { m = d; b = q.s; } }); return b; }; p.mods = [];
  for (const t of TABLES) { const o = inscrire({ ...t, t: 'table', x: AXE + t.d, z: t.z, dx: 0, dz: 1 }); if (!t.d) p.mods.push({ ...o, p: p.id, s: s(t.z), o }); }
  for (const b of BARRES) { const x = AXE + b.d, z2 = b.z + b.L; rails.push({ ...b, x, z: b.z, x2: x, z2, dx: 0, dz: 1, y: R.sol(x, b.z) + b.h, y2: R.sol(x, z2) + b.h }); inscrire({ t: 'rampe', bois: true, w: 1.7, L: 3.4, h: b.h + 0.1, x, z: b.z - 3.5, dx: 0, dz: 1 }); }
  lever(L);
  // clairière : la piste, les lignes, la tour, la gare
  const gene = (o, m) => { if (Math.hypot(o.x - TOUR.x, o.z - TOUR.z) < 6 || Math.hypot(o.x - L.bas[0], o.z - L.bas[1]) < 17 || Math.hypot(o.x - L.haut[0], o.z - L.haut[1]) < 17) return true; const u = clamp((o.x - L.bas[0]) * (L.haut[0] - L.bas[0]) + (o.z - L.bas[1]) * (L.haut[1] - L.bas[1]), 0, 1e9) / ((L.haut[0] - L.bas[0]) ** 2 + (L.haut[1] - L.bas[1]) ** 2); if (u <= 1 && Math.hypot(o.x - lerp(L.bas[0], L.haut[0], u), o.z - lerp(L.bas[1], L.haut[1], u)) < 6.5) return true; if (o.z > Z0 - 4 && o.z < Z1 + 4 && Math.abs(o.x - AXE) < 17 + m) return true; for (const q of p.pts) if (Math.hypot(q.x - o.x, q.z - o.z) < p.l / 2 + m + 1.5) return true; return false; };
  const ici = o => o.x > AXE - 60 && o.z > 555 && o.z < 1095;
  for (const T of [arbres, buissons, rochers]) { let n = 0; for (const o of T) { if (ici(o)) { if (gene(o, o.t === 'roc' ? o.r + 0.5 : 1.8)) { if (T !== buissons) retirer(o); continue; } o.y = R.sol(o.x, o.z); } T[n++] = o; } T.length = n; }
  for (const c of clarines) if (ici(c)) c.y = R.sol(c.x, c.z);
  for (const x of [-1, 1]) for (const z of [-1, 1]) poser({ x: TOUR.x + x * 1.45, z: TOUR.z + z * 1.15, r: 0.35, t: 'poteau' }); for (const c of [-1, 1]) { const u = surPiste(p, 22, c * 7.2); poser({ x: u.x, z: u.z, r: 0.45, t: 'poteau' }); }
  const E = [[...L.bas, 18], [...L.haut, 16]]; for (let q = 30, k = 0; q < p.len - 14; k++, q += 30) { const c = k % 2 ? 1 : -1, a = surPiste(p, q), bas = a.z > Z0, u = surPiste(p, q, c * (bas ? c > 0 ? 15.5 : 16.5 : 8)); const o = { x: u.x, z: u.z, y: R.sol(u.x, u.z), dx: c * u.dz, dz: -c * u.dx }; poteaux.push(o); poser({ x: u.x, z: u.z, r: 0.3, t: 'poteau' }); E.push([o.x + o.dx * 6, o.z + o.dz * 6, 26]); }
  R.eclairer(E); return p;
}
