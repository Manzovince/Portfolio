// Le grand tremplin : saut à ski dans le couloir à l'ouest de l'Aiguille noire. Tracé, terrain sculpté, table d'envol. Sans dépendance graphique (modèles : envol.js)
// Tout suit un axe plein sud posé sur la grille du relief, comme La Voltige. Tracé après la forêt pour ne pas la déplacer.
import { lerp, clamp, smooth } from './util.js?v=22';
import * as R from './relief.js?v=22'; import { BONSHOMMES } from './lieux.js?v=22';
export const AXE = 1068, Z0 = 412, LEVRE = 500, Z1 = 690;
export const GRAND = { id: 'tremplin', nom: 'Le Grand Tremplin', c: 'parc', l: 22, niveaux: [[0, 281], [44, 254], [62, 248], [84, 243.5], [172, 198.6], [192, 189], [290, 130.5], [312, 125.8], [360, 125], [444, 111]], pts: [[1128, 411], [1108, 396], [1088, 389], [1073, 394], [1068, 412], [1068, 460], [1068, 520], [1068, 580], [1068, 640], [1068, 690], [1074, 716], [1090, 744], [1104, 768]] };
// profil en long : élan, table, bosse, piste de réception, dégagement
const PROFIL = [[412, 243.5], [422, 240], [478, 207.5], [487, 203.6], [500, 198.6], [511, 194], [521, 188.8], [619, 130.5], [628, 127.4], [640, 125.8], [654, 125.4], [690, 125]];
export const TABLE = { t: 'saut', x: AXE, z: LEVRE - 14, dx: 0, dz: 1, w: 7, L: 14, h: 2.1 };
export const LARGEUR = z => lerp(8, 13, smooth(LEVRE - 4, LEVRE + 30, z));   // demi-largeur damée
export const VMAX = 23.6;   // m/s, vitesse d'envol
export const K = 85, HS = 100;   // mètres : point K (ligne bleue) et taille du tremplin (ligne rouge)
export const TOUR = { x: AXE - 21, z: 548 };
export const base = z => { let i = 0; while (i < PROFIL.length - 2 && PROFIL[i + 1][0] < z) i++; const [a, y] = PROFIL[i], [b, v] = PROFIL[i + 1]; return lerp(y, v, clamp((z - a) / (b - a))); };
const Y0 = base(LEVRE) + TABLE.h;
// distance mesurée comme en compétition, depuis le bord de la table et le long de la pente
export const mesure = (x, y, z) => Math.hypot(z - LEVRE, x - AXE, y - Y0);
export const ligne = m => { let z = LEVRE; while (z < Z1 && mesure(AXE, base(z), z) < m) z += 0.1; return z; };
export const surTable = (x, z, vz) => vz > 9 && Math.abs(x - AXE) < TABLE.w / 2 + 0.7 && z > LEVRE - 16 && z < LEVRE + 4;
export const elan = (x, z) => Math.abs(x - AXE) < 9 && z > Z0 && z < LEVRE;
export function tracerTremplin({ arbres, rochers, retirer, poser, saut, poteaux }) {
  const { H, DAME, LAT, N, PAS } = R, H0 = H.slice(), D0 = DAME.slice(); R.tailler(GRAND); const p = R.pistes[R.pistes.length - 1];
  for (let j = (Z0 - 8) / PAS; j <= (Z1 + 8) / PAS; j++) for (let i = (AXE - 48) / PAS; i <= (AXE + 48) / PAS; i++) {
    const d = i * PAS - AXE, z = j * PAS, k = j * N + i, W = LARGEUR(z), a = Math.abs(d), w = smooth(W + 22, W + 1, a) * smooth(Z0 - 8, Z0 + 8, z) * smooth(Z1 + 8, Z1 - 10, z); if (w <= 0) continue;
    let y = base(clamp(z, Z0, Z1)); y += (z < LEVRE + 4 ? 0 : 1.6 * smooth(W - 1, W + 7, a));   // réception légèrement en cuvette
    H[k] = lerp(H[k], y, w); if (z >= Z0 && z <= Z1) { DAME[k] = D0[k] > 0 ? DAME[k] : smooth(W + 1, W - 1, a); LAT[k] = -d; }
  }
  for (let k = 0; k < N * N; k++) if (D0[k] > 0) H[k] = lerp(H[k], H0[k], D0[k]);   // les pistes voisines ne bougent pas
  R.normales(); saut(TABLE);
  const pres = (o, m) => { if (Math.abs(o.x - AXE) > 90 || o.z < 360 || o.z > 790) return false; if (Math.hypot(o.x - TOUR.x, o.z - TOUR.z) < 7 || Math.hypot(o.x - AXE + 14, o.z - 408) < 6) return true; if (o.z > Z0 && o.z < Z1 && Math.abs(o.x - AXE) < LARGEUR(o.z) + 5 + m) return true; return p.pts.some(q => Math.hypot(q.x - o.x, q.z - o.z) < p.l / 2 + m); };
  for (const L of [arbres, rochers]) for (let i = L.length - 1; i >= 0; i--) { const o = L[i]; if (pres(o, (o.r || 0) + 3)) { retirer(o); L.splice(i, 1); } else if (Math.abs(o.x - AXE) < 100 && o.z > 350 && o.z < 800) o.y = R.sol(o.x, o.z); }
  for (const b of BONSHOMMES) if (Math.abs(b.x - AXE) < 60 && b.z > 370 && b.z < 790) b.y = R.sol(b.x, b.z);
  for (const x of [-1, 1]) for (const z of [-1, 1]) poser({ x: TOUR.x + x * 1.45, z: TOUR.z + z * 1.15, r: 0.35, t: 'poteau' });
  for (const u of [-1, 1]) poser({ x: AXE - 14 + u, z: 408 - u * 0.3, r: 1.5, t: 'mur' });   // cabane de départ
  const L = []; for (let z = 430, k = 0; z < Z1 - 8; z += 26, k++) { const c = k % 2 ? 1 : -1, x = AXE + c * (LARGEUR(z) + 4.5); if (D0[Math.round(z / PAS) * N + Math.round(x / PAS)] > 0.1 || Math.hypot(x - TOUR.x, z - TOUR.z) < 7) continue; poteaux.push({ x, z, y: R.sol(x, z), dx: -c, dz: 0 }); poser({ x, z, r: 0.3, t: 'poteau' }); L.push([x - c * 6, z, 28]); }
  R.eclairer(L); return p;
}
