// Relief de la chaîne : crêtes dessinées à la main, bruit, lacs, village, pistes damées taillées dans la pente
import { noise, fbm, ridged, lerp, clamp, smooth, spline } from './util.js?v=20';
import { CRETES, LACS, PISTES, REMONTEES, VILLAGE, PLATS } from './domaine.js?v=20';

export const TAILLE = 1536, PAS = 2, N = TAILLE / PAS + 1;     // grille de hauteur : un point tous les 2 m
export const H = new Float32Array(N * N);                       // hauteur (m)
export const NX = new Float32Array(N * N), NZ = new Float32Array(N * N);   // normale lissée
export const LAT = new Float32Array(N * N).fill(40);            // distance latérale signée à l'axe de la piste
export const DAME = new Float32Array(N * N);                    // 0 poudreuse … 1 neige damée
export const GLACE = new Float32Array(N * N);                   // lacs gelés
export const LAMPE = new Float32Array(N * N);                   // éclairage de nuit
export const ALT0 = 1420;                                       // altitude affichée = ALT0 + h
export const LIMITE_ARBRES = 225;

const segD = (x, z, a, b) => { const ux = b[0] - a[0], uz = b[1] - a[1], t = clamp(((x - a[0]) * ux + (z - a[1]) * uz) / (ux * ux + uz * uz)); return [Math.hypot(x - a[0] - ux * t, z - a[1] - uz * t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)]; };
const smax = (a, b, k) => { const h = clamp(0.5 + 0.5 * (a - b) / k); return lerp(b, a, h) + k * h * (1 - h); };

function brut(x, z) {
  const wx = x + fbm(x * 0.0055, z * 0.0055, 2) * 46, wz = z + fbm(x * 0.0055 + 31, z * 0.0055 - 17, 2) * 46;
  // socle : la vallée monte régulièrement vers la chaîne
  let h = 6 + Math.pow(clamp((1215 - wz) / 850), 1.12) * 178 * smooth(-150, 260, z) + fbm(x * 0.0045, z * 0.0045, 2) * 16 * smooth(1260, 1050, z);
  for (const C of CRETES) {
    let v = h;
    for (let i = 0; i < C.length - 1; i++) { const [d, y, L] = segD(wx, wz, C[i], C[i + 1]), f = Math.exp(-Math.pow(d / L, 1.25) * 1.3); v = Math.max(v, h * (1 - f) + y * f); }
    h = smax(h, v, 9);
  }
  h += smooth(1370, 1536, wz) * 95 + (smooth(230, -40, wx) + smooth(1306, 1576, wx)) * 100 * smooth(250, 800, z);
  const alt = smooth(90, 300, h);
  h += (ridged(x * 0.0085, z * 0.0085, 3) - 0.45) * (7 + 25 * alt) + fbm(x * 0.02, z * 0.02, 2) * (2.4 + 3.4 * alt);
  h += fbm(x * 0.06, z * 0.06, 2) * (0.4 + 0.5 * alt);
  return h;
}
const plat = (x, z, X, Z, r, bord, niv) => { const i0 = Math.max(0, Math.floor((X - r - bord) / PAS)), i1 = Math.min(N - 1, Math.ceil((X + r + bord) / PAS)), j0 = Math.max(0, Math.floor((Z - r - bord) / PAS)), j1 = Math.min(N - 1, Math.ceil((Z + r + bord) / PAS));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(i * PAS - X, j * PAS - Z), k = smooth(r + bord, r, d); if (k > 0) H[j * N + i] = lerp(H[j * N + i], niv, k); } };

export const pistes = [];       // [{...PISTES, pts:[{x,z,y,s,dx,dz,w}]}]
export function hauteurBrute(x, z) { x = clamp(x / PAS, 0, N - 1.001); z = clamp(z / PAS, 0, N - 1.001); const i = x | 0, j = z | 0, u = x - i, v = z - j, k = j * N + i; return lerp(lerp(H[k], H[k + 1], u), lerp(H[k + N], H[k + N + 1], u), v); }

export function construireRelief() {
  // base tous les 4 m, puis doublée (le détail fin est ajouté ensuite)
  const n4 = (N - 1) / 2 + 1, B = new Float32Array(n4 * n4);
  for (let j = 0; j < n4; j++) for (let i = 0; i < n4; i++) B[j * n4 + i] = brut(i * 4, j * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = i >> 1, b = j >> 1, a2 = Math.min(n4 - 1, a + (i & 1)), b2 = Math.min(n4 - 1, b + (j & 1));
    H[j * N + i] = (B[b * n4 + a] + B[b * n4 + a2] + B[b2 * n4 + a] + B[b2 * n4 + a2]) / 4;
  }
  // lacs gelés : niveau = le point le plus bas du bord, cuvette plate au contour irrégulier
  for (const L of LACS) {
    let m = 0; for (let a = 0; a < 24; a++) m += hauteurBrute(L.x + Math.cos(a / 24 * 6.283) * L.r * 0.8, L.z + Math.sin(a / 24 * 6.283) * L.r * 0.8) / 24;
    L.y = L.y ?? m - 2; const R = L.r * 1.9;
    for (let j = Math.max(0, (L.z - R) / PAS | 0); j < Math.min(N, (L.z + R) / PAS); j++) for (let i = Math.max(0, (L.x - R) / PAS | 0); i < Math.min(N, (L.x + R) / PAS); i++) {
      const dx = (i * PAS - L.x) / (L.ax || 1), dz = (j * PAS - L.z) / (L.az || 1), a = Math.atan2(dz, dx), rr = L.r * (1 + 0.16 * Math.sin(a * 2 + L.x) + 0.09 * Math.sin(a * 5 + L.z) + 0.05 * Math.sin(a * 9)), d = Math.hypot(dx, dz) / rr;
      const k = j * N + i, w = smooth(1.75, 1.02, d); H[k] = lerp(H[k], L.y + Math.max(0, d - 1) * 9, w); if (d < 1) { H[k] = L.y; } GLACE[k] = Math.max(GLACE[k], smooth(1.0, 0.94, d));
    }
  }
  const [vx, vz, vr] = VILLAGE; plat(0, 0, vx, vz, vr, 70, hauteurBrute(vx, vz));
  // gares et replats
  for (const L of REMONTEES) { for (const [P, r] of [[L.bas, 13], [L.haut, 12]]) plat(0, 0, P[0], P[1], r, 26, hauteurBrute(P[0], P[1])); }
  for (const [x, z, r] of PLATS) plat(0, 0, x, z, r, 24, hauteurBrute(x, z));
  for (const p of PISTES) tailler(p);
  for (const L of LACS) for (let k = 0; k < N * N; k++) if (GLACE[k] > 0.5 && Math.hypot((k % N) * PAS - L.x, (k / N | 0) * PAS - L.z) < L.r * 1.9) H[k] = L.y;
  normales();
}
// une piste : profil en long lissé et toujours descendant, profil en travers aplani, raccord aux bords
export function tailler(p) {
  const pts = spline(p.pts, 4), n = pts.length;
  let y = pts.map(q => hauteurBrute(q.x, q.z));
  const passe = (r) => { y = y.map((_, i) => { let s = 0, w = 0; for (let k = -r; k <= r; k++) { const j = clamp(i + k, 0, n - 1), g = 1 - Math.abs(k) / (r + 1); s += y[j] * g; w += g; } return s / w; }); };
  const y0 = y[0], y1 = y[n - 1];
  passe(7);
  const min = (p.pmin ?? 0.05) * 4, max = (p.pmax ?? 0.62) * 4;
  y[0] = y0; for (let i = 1; i < n; i++) y[i] = clamp(y[i], y[i - 1] - max, y[i - 1] - min);
  const ec = y[n - 1] - y1; for (let i = 0; i < n; i++) y[i] -= ec * Math.pow(i / (n - 1), 1.5);   // arrive au bon niveau
  passe(4); y[0] = y0; y[n - 1] = y1; passe(1);
  if (p.niveaux) { const K = p.niveaux; y = pts.map((q, i) => { let j = 0; while (j < K.length - 2 && K[j + 1][0] < q.s) j++; return q.s > K[K.length - 1][0] ? y[i] : lerp(K[j][1], K[j + 1][1], clamp((q.s - K[j][0]) / (K[j + 1][0] - K[j][0]))); }); passe(3); }   // profil imposé au départ
  const w2 = p.l / 2, bord = 20;
  const dmin = new Float32Array(N * N).fill(1e9), cib = new Float32Array(N * N), lat = new Float32Array(N * N), touche = [];
  for (let i = 0; i < n; i++) {
    const q = pts[i]; q.y = y[i]; q.w = w2 * (1 + 0.18 * Math.sin(q.s * 0.021 + p.l)) ;
    const R = w2 + bord + 4;
    for (let b = Math.max(0, Math.floor((q.z - R) / PAS)); b <= Math.min(N - 1, (q.z + R) / PAS); b++) for (let a = Math.max(0, Math.floor((q.x - R) / PAS)); a <= Math.min(N - 1, (q.x + R) / PAS); a++) {
      const ex = a * PAS - q.x, ez = b * PAS - q.z, al = ex * q.dx + ez * q.dz, l = ex * -q.dz + ez * q.dx, d = Math.hypot(ex, ez), k = b * N + a;
      if (d > R || d >= dmin[k]) continue; if (dmin[k] === 1e9) touche.push(k);
      dmin[k] = d; lat[k] = l;
      const j = clamp(i + Math.sign(al), 0, n - 1), t = clamp(Math.abs(al) / 4); cib[k] = lerp(y[i], y[j], t);
    }
  }
  for (const k of touche) {
    const d = Math.abs(lat[k]), dd = Math.max(d, dmin[k] - 2.2), ex = pts[0].w || w2, f = smooth(ex + bord, ex * 0.72, dd);
    // la moitié du dévers naturel est conservée près des bords : la piste reste vivante
    H[k] = lerp(H[k], cib[k] + clamp(H[k] - cib[k], -14, 14) * 0.12 * smooth(0, ex, d), f);
    const dm = smooth(ex + 1.4, ex - 1.2, dd); if (p.poudre) continue;
    if (dm >= DAME[k] && dm > 0) { DAME[k] = dm; LAT[k] = lat[k]; }
  }
  pistes.push({ ...p, pts, len: pts.len });
}
export function normales() {
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const i0 = Math.max(0, i - 1), i1 = Math.min(N - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(N - 1, j + 1);
    const dx = (H[j * N + i1] - H[j * N + i0]) / ((i1 - i0) * PAS), dz = (H[j1 * N + i] - H[j0 * N + i]) / ((j1 - j0) * PAS), l = 1 / Math.hypot(dx, 1, dz);
    NX[j * N + i] = -dx * l; NZ[j * N + i] = -dz * l;
  }
}
// ── lectures : même triangulation que le maillage affiché, normales interpolées
const bil = (A, x, z) => { x = clamp(x / PAS, 0, N - 1.001); z = clamp(z / PAS, 0, N - 1.001); const i = x | 0, j = z | 0, u = x - i, v = z - j, k = j * N + i; return lerp(lerp(A[k], A[k + 1], u), lerp(A[k + N], A[k + N + 1], u), v); };
export function sol(x, z) {
  x = clamp(x / PAS, 0, N - 1.001); z = clamp(z / PAS, 0, N - 1.001); const i = x | 0, j = z | 0, u = x - i, v = z - j, k = j * N + i, a = H[k], b = H[k + 1], c = H[k + N], d = H[k + N + 1];
  return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}
export function normale(x, z, o) { const nx = bil(NX, x, z), nz = bil(NZ, x, z); o.x = nx; o.z = nz; o.y = Math.sqrt(Math.max(0.05, 1 - nx * nx - nz * nz)); return o; }
export const dame = (x, z) => Math.min(1, bil(DAME, x, z)), glace = (x, z) => bil(GLACE, x, z), lateral = (x, z) => bil(LAT, x, z);
export const pente = (x, z) => { const nx = bil(NX, x, z), nz = bil(NZ, x, z), s = Math.min(0.99, Math.hypot(nx, nz)); return s / Math.sqrt(1 - s * s); };   // tangente
export const rocheux = (x, z) => smooth(0.82, 1.15, pente(x, z) + noise(x * 0.05, z * 0.05) * 0.25);
// éclairage des pistes de nuit
export function eclairer(poteaux) {
  for (const [x, z, r] of poteaux) for (let j = Math.max(0, (z - r) / PAS | 0); j <= Math.min(N - 1, (z + r) / PAS); j++) for (let i = Math.max(0, (x - r) / PAS | 0); i <= Math.min(N - 1, (x + r) / PAS); i++) { const d = Math.hypot(i * PAS - x, j * PAS - z) / r; if (d < 1) LAMPE[j * N + i] = Math.min(1, LAMPE[j * N + i] + Math.pow(1 - d, 2) * 0.9); }
}
