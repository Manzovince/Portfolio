// L'eau du massif : lecture du courant calculé d'avance (courant.bin, par tuiles de 16 m) et des lacs. Sans affichage (utilisable dans Node).
import { clamp, lerp, smooth } from './util.js?v=14';
import { LACS } from './domaine.js?v=14';
import * as R from './relief.js?v=14';
import { COURS, val } from './cours.js?v=14'; import { houle, retour } from './cote.js?v=14';
export const PAS = 0.4, NC = 40, NB = 42, CC = NB * NB, NT = 72, NTZ = 144, TT = PAS * NC;   // case, cases par tuile, avec le bord, tuiles d'ouest en est et du nord au sud, mètres par tuile
export const TUILES = [], IDX = new Int16Array(NT * NTZ).fill(-1);
export function charger(tampon) {
  const V = new DataView(tampon), n = V.getUint32(0, true), o0 = 4 + n * 8, L = CC * 4 + CC * 2;
  for (let k = 0; k < n; k++) { const I = V.getUint16(4 + k * 8, true), J = V.getUint16(6 + k * 8, true), m = V.getFloat32(8 + k * 8, true), o = o0 + k * L; IDX[J * NT + I] = k;
    TUILES.push({ I, J, m, u: new Int8Array(tampon, o, CC), v: new Int8Array(tampon, o + CC, CC), e: new Uint8Array(tampon, o + CC * 2, CC), w: new Uint8Array(tampon, o + CC * 3, CC), h: new Uint16Array(tampon.slice(o + CC * 4, o + CC * 6)) }); }
}
export const tuile = (x, z) => { const I = Math.floor(x / TT), J = Math.floor(z / TT); if (I < 0 || J < 0 || I >= NT || J >= NTZ) return null; const k = IDX[J * NT + I]; return k < 0 ? null : TUILES[k]; };
export const lacEn = (x, z) => { for (const L of LACS) if (Math.abs(x - L.x) < L.r * L.ax * 1.3 && Math.abs(z - L.z) < L.r * L.az * 1.3 && R.dLac(L, x, z) < 1.16) return L; return null; };
const CLE = ['u', 'v', 'h', 'e', 'w'], ECH = [14, 14, 2000, 255, 255];
// canal c : 0 vitesse vers l'est, 1 vers le sud, 2 altitude de la surface (−99 : pas d'eau), 3 écume, 4 force des vagues
export function lire(x, z, c) {
  const T = tuile(x, z); if (!T) { if (c !== 2) return z > 2005 && c < 2 ? retour(x, z, c) : 0; const L = lacEn(x, z); return L ? L.y : -99; }
  const a = x / PAS - 0.5 - T.I * NC + 1, b = z / PAS - 0.5 - T.J * NC + 1, i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j, k = j * NB + i, A = T[CLE[c]];
  if (c !== 2) return lerp(lerp(A[k], A[k + 1], s), lerp(A[k + NB], A[k + NB + 1], s), t) / ECH[c];
  let S = 0, W = 0; const p = [(1 - s) * (1 - t), s * (1 - t), (1 - s) * t, s * t], q = [k, k + 1, k + NB, k + NB + 1]; for (let n = 0; n < 4; n++) { const h = A[q[n]]; if (h === 65535) continue; const w = p[n] + 1e-4; S += h * w; W += w; }
  if (W > 2e-3) return T.m + S / W / 2000; const L = lacEn(x, z); return L ? L.y : -99;
}
// distance (16 m au plus) à la limite où la nappe de la rivière laisse la place à celle du lac
export function loinLac(x, z, L) { const I = Math.floor(x / TT), J = Math.floor(z / TT); let m = 16; for (let j = J - 1; j <= J + 1; j++) for (let i = I - 1; i <= I + 1; i++) { if (i < 0 || j < 0 || i >= NT || j >= NTZ || IDX[j * NT + i] >= 0) continue; const a = clamp(x, i * TT, i * TT + TT), b = clamp(z, j * TT, j * TT + TT), d = Math.hypot(a - x, b - z); if (d < m && R.dLac(L, a, b) < 1.03) m = d; } return m; }
// en entrant dans un lac, les vagues et l'écume s'éteignent peu à peu au lieu de s'arrêter net ; la physique et le dessin lisent les mêmes cartes
export function apaiser() { for (const T of TUILES) for (const L of LACS) { if (L.mer || Math.abs((T.I + 0.5) * TT - L.x) > L.r * L.ax + 30 || Math.abs((T.J + 0.5) * TT - L.z) > L.r * L.az + 30) continue;
  for (let j = 0; j < NB; j++) for (let i = 0; i < NB; i++) { const k = j * NB + i; if (!T.w[k] && !T.e[k]) continue; const x = (T.I * NC + i - 0.5) * PAS, z = (T.J * NC + j - 0.5) * PAS, f = smooth(-18, 7, R.bordLac(L, x, z)) * smooth(1, 14, loinLac(x, z, L)); if (f < 1) { T.w[k] *= f; T.e[k] *= lerp(0.3, 1, f); } } } }
export const vitesse = (x, z, o = {}) => { o.u = lire(x, z, 0); o.v = lire(x, z, 1); return o; };
// vagues fixes : leur longueur suit la vitesse de l'eau, la phase s'accumule le long de chaque rivière
const onde = C => { if (C.ph) return C.ph; const P = C.ph = new Float32Array(C.n + 1); let s = 0; for (let i = 0; i <= C.n; i++) { P[i] = s; const q = C.pts[Math.min(C.n - 1, i)]; let m = 0; for (let l = -2; l <= 2; l++) m += Math.hypot(lire(q.x + q.dz * l, q.z - q.dx * l, 0), lire(q.x + q.dz * l, q.z - q.dx * l, 1)) / 5; const U = clamp(m, 1.9, 3.6); s += 9.81 / (U * U); } return P; };
const ax = {};
export const phase = (x, z) => { R.axe(x, z, ax); if (!ax.C) return 0; const P = onde(ax.C), f = clamp(ax.s, 0, ax.C.n - 0.001), i = f | 0; return lerp(P[i], P[i + 1], f - i) + 0.5 * Math.sin(x * 0.5 + z * 0.08) + 0.012 * ax.d * ax.d; };
export const HOULE = 0.42;   // demi-hauteur maximale des vagues, en mètres (la même formule est dans le shader de l'eau)
export const vague = (x, z, t) => { const A = lire(x, z, 4) * HOULE; if (A < 0.004) return 0; const p = phase(x, z); return A * (Math.sin(p + 0.35 * Math.sin(t * 1.7 + x * 0.4)) * (0.82 + 0.18 * Math.sin(t * 2.3 + z * 0.5)) + 0.3 * Math.sin(2 * p + 0.9 - t * 0.6)); };
export const surface = (x, z, t) => { const h = lire(x, z, 2); return h < -50 ? h : h + vague(x, z, t) + (z > 1700 && h < -13 ? houle(x, z, t) : 0); };
export const lit = R.lit, sol = R.sol, profondeur = (x, z) => lire(x, z, 2) - R.lit(x, z);
export { COURS, val };
