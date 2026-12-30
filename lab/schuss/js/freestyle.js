// La Voltige : piste freestyle entre le Lièvre blanc et le télésiège du Stade. Tracé, terrain sculpté, modules. Sans dépendance graphique (modèles : parc.js)
// Toute la partie basse suit un axe plein sud posé sur la grille du relief : les lèvres et les tables gardent des arêtes nettes.
import { lerp, clamp, smooth } from './util.js?v=22';
import * as R from './relief.js?v=22'; import { BONSHOMMES } from './lieux.js?v=22';
export const AXE = 790, Z0 = 896, Z1 = 1156;
export const VOLTIGE = { id: 'voltige', nom: 'La Voltige', c: 'parc', l: 34, niveaux: [[0, 98.9], [48, 94.3], [100, 90], [132, 85.4], [160, 79.6]], pts: [[832, 782], [800, 786], [774, 806], [765, 838], [774, 872], [788, 896], [790, 930], [790, 980], [790, 1030], [790, 1080], [790, 1130], [794, 1158], [806, 1182]] };
const PROFIL = [[896, 78.6], [906, 76.4], [950, 65.8], [990, 55.8], [1042, 42.6], [1146, 21.6], [1156, 19.2]];
// parois relevées : f demi-largeur du fond, l lèvre, h hauteur, r longueur d'entrée et de sortie
export const TUBES = [{ id: 'vagues', z0: 950, z1: 990, f: 10, l: 16, h: 3, r: 8 }, { id: 'pipe', z0: 1044, z1: 1146, f: 4, l: 10, h: 4.2, r: 10 }];
// tables : lèvre en z, d décalage, w largeur, h hauteur, L longueur du tremplin, T plateau, A réception
export const TABLES = [{ z: 918, d: -11, w: 6, L: 7, h: 1.3, T: 5, A: 11 }, { z: 918, d: 0, w: 7, L: 9, h: 1.9, T: 8, A: 13 }, { z: 918, d: 11, w: 6, L: 10, h: 2.5, T: 10, A: 15 }, { z: 1006, d: 0, w: 10, L: 13, h: 3.4, T: 15, A: 18 }];
export const TOUR = { x: AXE + 19, z: 1092 };   // tour des juges
export const VAGUES = { z0: 954, z1: 986, n: 3, h: 0.7, w: 7 };
// rails du haut, s depuis le départ ; f : arc (arc-en-ciel) ou coude (plat, pente, plat), a : flèche
export const BARRES = [{ t: 'box', s: 106, d: -8, L: 14, h: 0.5, f: 'arc', a: 1.1 }, { t: 'rail', s: 104, d: 0, L: 16, h: 0.6, f: 'coude', a: 0.45 }, { t: 'tuyau', s: 106, d: 8, L: 13, h: 0.75 }, { t: 'rail', s: 1004, z: true, d: -12, L: 20, h: 0.6, f: 'coude', a: 0.5 }, { t: 'box', s: 1004, z: true, d: 12, L: 18, h: 0.5, f: 'arc', a: 1.3 }];
export const base = z => { let i = 0; while (i < PROFIL.length - 2 && PROFIL[i + 1][0] < z) i++; const [a, y] = PROFIL[i], [b, v] = PROFIL[i + 1]; return lerp(y, v, clamp((z - a) / (b - a))); };
export const plein = (T, z) => smooth(T.z0, T.z0 + T.r, z) * smooth(T.z1, T.z1 - T.r, z);
// sommes-nous dans un tube ? d : écart signé à l'axe (positif vers l'est), k : hauteur relative des parois
export const RIEN = null; export function tube(x, z) { const d = x - AXE; if (d > 18 || d < -18) return RIEN; for (const T of TUBES) if (z > T.z0 && z < T.z1 && Math.abs(d) < T.l + 1.5) return { T, d, k: plein(T, z) }; return RIEN; }
function relief(d, z) {
  let y = base(z); const a = Math.abs(d);
  for (const T of TUBES) if (z > T.z0 && z < T.z1) y += T.h * plein(T, z) * (a <= T.l ? Math.pow(clamp((a - T.f) / (T.l - T.f)), 2) : smooth(T.l + 8, T.l + 2, a));
  for (const t of TABLES) { const u = z - t.z, l = smooth(t.w / 2 + 3.2, t.w / 2 + 0.6, Math.abs(d - t.d)); if (u >= 3.5 && u < t.T + t.A) y += (t.h * 0.86) * l * (u < t.T ? 1 : smooth(t.T + t.A, t.T, u)); }
  const V = VAGUES; if (z > V.z0 && z < V.z1) y += V.h * (0.5 - 0.5 * Math.cos((z - V.z0) / (V.z1 - V.z0) * V.n * 6.2832)) * smooth(V.w + 3, V.w, a);
  return y;
}
export function tracerFreestyle({ arbres, rochers, retirer, poser, saut, rails, poteaux, surPiste }) {
  const { H, DAME, LAT, N, PAS } = R, H0 = H.slice(), D0 = DAME.slice(); R.tailler(VOLTIGE); const p = R.pistes[R.pistes.length - 1];
  for (let j = Z0 / PAS - 4; j <= Z1 / PAS + 4; j++) for (let i = AXE / PAS - 15; i <= AXE / PAS + 15; i++) {
    const d = i * PAS - AXE, z = j * PAS, k = j * N + i, T = TUBES.find(T => z > T.z0 && z < T.z1), W = T ? lerp(16, T.l + 4, plein(T, z)) : 16, w = smooth(W + 11, W, Math.abs(d)) * smooth(Z0 - 6, Z0 + 6, z) * smooth(Z1 + 6, Z1 - 6, z); if (w <= 0) continue;
    H[k] = lerp(H[k], relief(d, clamp(z, Z0, Z1)), w); if (Math.abs(d) < W && z >= Z0 && z <= Z1) { DAME[k] = Math.max(DAME[k], smooth(W, W - 2, Math.abs(d))); LAT[k] = d * -1; }
  }
  for (let k = 0; k < N * N; k++) if (D0[k] > 0) H[k] = lerp(H[k], H0[k], D0[k]);   // les pistes voisines ne bougent pas
  R.normales();
  // deux bonshommes de neige gênaient : on les pousse sous les sapins voisins
  for (const [i, x, z] of [[3, 822, 1080], [6, 745, 873]]) Object.assign(BONSHOMMES[i], { x, z, y: R.sol(x, z) });
  // clairière
  const pres = (o, m) => { if (Math.hypot(o.x - TOUR.x, o.z - TOUR.z) < 6 || [3, 6].some(i => Math.hypot(BONSHOMMES[i].x - o.x, BONSHOMMES[i].z - o.z) < o.r + 1.6)) return true; if (Math.abs(o.x - 790) > 70 || o.z < 760 || o.z > 1200) return false; for (const q of p.pts) if (Math.hypot(q.x - o.x, q.z - o.z) < p.l / 2 + m) return true; return false; };
  for (const L of [arbres, rochers]) for (let i = L.length - 1; i >= 0; i--) { const o = L[i]; if (pres(o, 3.5)) { retirer(o); L.splice(i, 1); } else if (Math.abs(o.x - 790) < 70 && o.z > 760 && o.z < 1200) o.y = R.sol(o.x, o.z); }
  for (const t of TABLES) saut({ t: 'saut', x: AXE + t.d, z: t.z - t.L, dx: 0, dz: 1, w: t.w, L: t.L, h: t.h, voltige: true });
  for (const b of BARRES) {
    const q = b.z ? { x: AXE - b.d, z: b.s, dx: 0, dz: 1 } : surPiste(p, b.s, b.d), e = { x: q.x + q.dx * b.L, z: q.z + q.dz * b.L };
    rails.push({ ...b, x: q.x, z: q.z, x2: e.x, z2: e.z, dx: q.dx, dz: q.dz, y: R.sol(q.x, q.z) + b.h, y2: R.sol(e.x, e.z) + b.h * 1.1 });
    saut({ t: 'rampe', w: 2, L: 4.4, h: b.h + 0.1, x: q.x - q.dx * 4.7, z: q.z - q.dz * 4.7, dx: q.dx, dz: q.dz });
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) poser({ x: TOUR.x + x * 1.45, z: TOUR.z + z * 1.15, r: 0.35, t: 'poteau' }); for (const c of [-1, 1]) { const u = surPiste(p, 22, c * 7.3); poser({ x: u.x, z: u.z, r: 0.5, t: 'poteau' }); }
  // éclairage de nuit, plus serré le long du half-pipe
  const L = []; for (let s = 20, k = 0; s < p.len - 12; k++) { const q = surPiste(p, s, 0), T = tube(q.x, q.z), c = k % 2 ? 1 : -1, m = T?.T.id === 'pipe' ? 15 : p.l / 2 + 3, u = surPiste(p, s, c * m); if (D0[Math.round(u.z / PAS) * N + Math.round(u.x / PAS)] < 0.2) { const o = { x: u.x, z: u.z, y: R.sol(u.x, u.z), dx: c * u.dz, dz: -c * u.dx }; poteaux.push(o); poser({ x: u.x, z: u.z, r: 0.3, t: 'poteau' }); L.push([o.x + o.dx * 6, o.z + o.dz * 6, 26]); } s += T ? 24 : 36; }
  R.eclairer(L); return p;
}
