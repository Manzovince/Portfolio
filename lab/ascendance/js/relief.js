// Relief du massif : crêtes dessinées à la main, falaises en paliers, lacs, rivière, chemins, pentes de décollage et prés d'atterrissage
import { noise, fbm, ridged, lerp, clamp, smooth, spline, mulberry32 } from './util.js?v=18';
import { CRETES, FALAISES, LACS, TORRENTS, PISTES, REMONTEES, VILLAGE, DECOS, ATTERROS, LIEUX, HIGHLINES } from './domaine.js?v=18'; import { TRACES } from './traces.js?v=18';

export const TAILLE = 2560, PAS = 2, N = TAILLE / PAS + 1, NN = N * N;   // un point tous les 2 m
const F = v => { const a = new Float32Array(NN); if (v) a.fill(v); return a; };
export const H = F(), NX = F(), NZ = F();   // hauteur, normale lissée
export const LAT = F(40);                   // distance latérale signée à l'axe du chemin
export const SENT = F();                    // 0 herbe … 1 terre battue
export const EAU = F(-9);                   // profondeur d'eau (négative hors de l'eau)
export const LAMPE = F();                   // éclairage de nuit
export const BOIS = F();                    // densité de forêt (remplie par monde.js)
export const ALT0 = 1040, LIMITE_ARBRES = 470, PP = 2, KY = 178 / LIMITE_ARBRES;   // KY : hauteurs ramenées à l'échelle des couleurs de Dévers

const segD = (x, z, a, b) => { const ux = b[0] - a[0], uz = b[1] - a[1], t = clamp(((x - a[0]) * ux + (z - a[1]) * uz) / (ux * ux + uz * uz)); return [Math.hypot(x - a[0] - ux * t, z - a[1] - uz * t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)]; };
const smax = (a, b, k) => { const h = clamp(0.5 + 0.5 * (a - b) / k); return lerp(b, a, h) + k * h * (1 - h); };
// défini aussi hors du domaine : decor.js s'en sert pour les montagnes lointaines
export function brut(x, z) {
  const wx = x + fbm(x * 0.0031, z * 0.0031, 3) * 105, wz = z + fbm(x * 0.0031 + 31, z * 0.0031 - 17, 3) * 105;
  const axe = 1620 - 250 * smooth(1700, 2700, wx), dv = Math.abs(wz - axe);          // la vallée, d'est en ouest
  let h = 14 + smooth(900, 2700, wx) * 34 + Math.pow(smooth(90, 1000, dv), 1.15) * 170 + fbm(x * 0.0026, z * 0.0026, 2) * 26 * smooth(110, 420, dv);
  for (const C of CRETES) { let v = h; for (let i = 0; i < C.length - 1; i++) { const [d, y, L] = segD(wx, wz, C[i], C[i + 1]), f = Math.exp(-Math.pow(d / L, 1.35) * 1.3); v = Math.max(v, h * (1 - f) + y * f); } h = smax(h, v, 16); }
  // hors du domaine : d'autres massifs, de plus en plus hauts vers le nord
  const ho = Math.max(-x, x - TAILLE, -z, z - TAILLE); if (ho > 0) h = lerp(h, 90 + (ridged(x * 0.00075 + 3, z * 0.00075, 2) * 0.72 + 0.2) * lerp(820, 560, smooth(-200, 900, z)) + fbm(x * 0.0021, z * 0.0021, 3) * 150, smooth(60, 900, ho));
  const alt = smooth(330, 760, h), re = smooth(30, 150, h);
  h += (ridged(x * 0.0046, z * 0.0046, 4) - 0.45) * (6 + 34 * re + 62 * alt) * re + fbm(x * 0.011, z * 0.011, 3) * (3 + 6 * re + 5 * alt) * re;
  let k = 0; for (const [a, b, r, f] of FALAISES) k = Math.max(k, f * smooth(r, r * 0.45, Math.hypot(x - a, z - b))); if (k > 0) { const P = 92, t = h / P + noise(x * 0.006, z * 0.006) * 0.5, i = Math.floor(t), u = t - i; h = lerp(h, h + (smooth(0.42, 0.72, u) - u) * P, k); }
  return h;
}
const lire = (A, x, z) => { x = clamp(x / PAS, 0, N - 1.001); z = clamp(z / PAS, 0, N - 1.001); const i = x | 0, j = z | 0, u = x - i, v = z - j, k = j * N + i; return lerp(lerp(A[k], A[k + 1], u), lerp(A[k + N], A[k + N + 1], u), v); };
export const hauteurBrute = (x, z) => lire(H, x, z);
// parcourt les points de la grille à moins de R d'un centre : f(indice, x, z)
function autour(X, Z, Rr, f) { for (let j = Math.max(0, Math.ceil((Z - Rr) / PAS)); j <= Math.min(N - 1, (Z + Rr) / PAS); j++) for (let i = Math.max(0, Math.ceil((X - Rr) / PAS)); i <= Math.min(N - 1, (X + Rr) / PAS); i++) f(j * N + i, i * PAS, j * PAS); }
const plat = (X, Z, r, bord, niv, creux = 0) => autour(X, Z, r + bord, (k, x, z) => { const d = Math.hypot(x - X, z - Z), q = smooth(r + bord, r, d); if (q > 0) H[k] = lerp(H[k], niv + creux * noise(x * 0.03, z * 0.03), q); });

export const pistes = [], torrents = [];
// le massif avant les sentiers : tools/sentiers.mjs s'en sert pour chercher les tracés
export function socle() {
  // base tous les 8 m, agrandie en bicubique (Catmull-Rom), puis détail fin
  const e = 4, n = (N - 1) / e + 3, B = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) B[j * n + i] = brut((i - 1) * e * PAS, (j - 1) * e * PAS);
  const W = [0, 1, 2, 3].map(q => { const t = q / e; return [-0.5 * t + t * t - 0.5 * t * t * t, 1 - 2.5 * t * t + 1.5 * t * t * t, 0.5 * t + 2 * t * t - 1.5 * t * t * t, -0.5 * t * t + 0.5 * t * t * t]; }), L1 = new Float32Array(n * N);
  for (let j = 0; j < n; j++) for (let i = 0; i < N; i++) { const a = Math.min(n - 3, i >> 2), w = W[i & 3], q = j * n + a; L1[j * N + i] = B[q] * w[0] + B[q + 1] * w[1] + B[q + 2] * w[2] + (w[3] ? B[q + 3] * w[3] : 0); }
  for (let j = 0; j < N; j++) { const a = Math.min(n - 3, j >> 2), w = W[j & 3]; for (let i = 0; i < N; i++) H[j * N + i] = L1[a * N + i] * w[0] + L1[(a + 1) * N + i] * w[1] + L1[(a + 2) * N + i] * w[2] + (w[3] ? L1[(a + 3) * N + i] * w[3] : 0) + noise(i * 0.17, j * 0.17) * 0.7; }
  for (const L of LACS) {
    if (L.niv === undefined) { let m = 0; for (let a = 0; a < 24; a++) m += hauteurBrute(L.x + Math.cos(a / 24 * 6.283) * L.r * 0.8, L.z + Math.sin(a / 24 * 6.283) * L.r * 0.8) / 24; L.y = m - 2; } else L.y = L.niv;
    autour(L.x, L.z, L.r * 3, (k, x, z) => { const d = dLac(L, x, z); if (d > 1.9) return; const pl = L.r > 100 ? 1.35 : 1.8; H[k] = lerp(H[k], L.y + Math.max(0, d - 1) * (L.r > 100 ? 26 : 9), smooth(pl, 1.03, d)); if (d < 1.03) H[k] = L.y + 0.3 - (L.fond || 4) * smooth(1.03, 0.45, d); EAU[k] = Math.max(EAU[k], d < 1.1 ? L.y - H[k] : -9); });
  }
  for (const o of LIEUX) if (o.ile) { const L = LACS[0]; autour(o.x, o.z, o.ile * 3, (k, x, z) => { const d = Math.hypot(x - o.x, z - o.z) + noise(x * 0.09, z * 0.09) * 5, h = L.y + 2.6 - Math.pow(Math.max(0, d - o.ile * 0.55) / o.ile, 1.5) * 9; if (h > H[k]) { H[k] = h; EAU[k] = L.y - h; } }); }
  const [vx, vz, vr] = VILLAGE; plat(vx, vz, vr, 90, hauteurBrute(vx, vz));
  for (const L of REMONTEES) for (const [P, r] of [[L.bas, 15], [L.haut, 13]]) plat(P[0], P[1], r, 30, hauteurBrute(...P));
  for (const A of ATTERROS) { let y = 0; for (let a = 0; a < 12; a++) y += hauteurBrute(A.x + Math.cos(a * 0.5236) * A.r * 0.6, A.z + Math.sin(a * 0.5236) * A.r * 0.6) / 12; plat(A.x, A.z, A.r, 70, y, 0.5); }
  for (const { plat: p } of HIGHLINES) if (p) plat(p[0], p[1], p[2], 1.4, hauteurBrute(p[0], p[1]) - p[3]);
  for (const o of LIEUX) if (o.plat) plat(o.x, o.z, o.plat, o.plat * 1.6, hauteurBrute(o.x, o.z) - (o.plat < 10 ? 2 : 0));
  DECOS.forEach(envol);
}
// sentiers de liaison, de l'arrivée de la remontée au décollage
export const LIAISONS = DECOS.map(D => { const L = REMONTEES.find(l => l.id === D.lift); return { id: 'acces-' + D.id, l: 2.6, court: true, pts: [L.haut, [D.x - Math.sin(D.a) * 14, D.z - Math.cos(D.a) * 14]] }; });
export function construireRelief() {
  socle(); [...LIAISONS, ...PISTES].forEach((p, i) => tailler(p, i)); TORRENTS.forEach(creuser);
  // place du village, abords des gares, chemins courts : terre battue
  { const use = (x, z, r, f) => autour(x, z, r + 5, (k, a, b) => { const v = f * smooth(r + 1.8, r - 1.8, Math.hypot(a - x, b - z) + noise(a * 0.2, b * 0.2) * 4); if (v > SENT[k] && EAU[k] < -0.4) SENT[k] = v; }), chemin = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let s = 0; s <= l; s += 2.5) { const t = s / l, o = Math.sin(t * 3.14) * noise(s * 0.05, a[0]) * 14; use(lerp(a[0], b[0], t) + (b[1] - a[1]) / l * o, lerp(a[1], b[1], t) - (b[0] - a[0]) / l * o, 2.4, 0.85); } };
    const [vx, vz] = VILLAGE; use(vx, vz + 6, 17, 0.85); for (const L of REMONTEES) { use(...L.bas, 9, 0.85); use(...L.haut, 8.5, 0.85); }
    chemin(REMONTEES[0].bas, [vx, vz]); chemin(REMONTEES[4].bas, [vx, vz]); chemin([1130, 1545], [vx - 30, vz + 20]); for (const [x, z] of [[-62, 24], [66, 22], [0, 62], [-44, 66], [50, 66]]) chemin([vx, vz + 8], [vx + x, vz + z]); }
  for (const p of pistes) for (const q of p.pts) q.y = hauteurBrute(q.x, q.z);
  normales();
}
export const dLac = (L, x, z) => { const dx = (x - L.x) / (L.ax || 1), dz = (z - L.z) / (L.az || 1), a = Math.atan2(dz, dx); return Math.hypot(dx, dz) / (L.r * (1 + 0.14 * Math.sin(a * 2 + L.x) + 0.08 * Math.sin(a * 5 + L.z) + 0.05 * Math.sin(a * 9))); };
// pente d'envol : un replat, une bosse qui s'arrondit, puis un couloir dégagé devant
export const profilEnvol = s => s < 0 ? s * 0.03 : s < 70 ? 0.1 * s + 0.0032 * s * s : 22.7 + 0.42 * (s - 70);   // perte d'altitude après s mètres de course
function envol(D) {
  const sx = Math.sin(D.a), cz = Math.cos(D.a), y0 = D.y = hauteurBrute(D.x, D.z);
  autour(D.x, D.z, 330, (k, x, z) => { const s = (x - D.x) * sx + (z - D.z) * cz, l = Math.abs((x - D.x) * cz - (z - D.z) * sx); if (s < -34) return; const larg = 23 + Math.max(0, s - 40) * 0.2, c = y0 - profilEnvol(s), fl = smooth(larg + 26, larg, l) * smooth(-34, -10, s);
    if (fl <= 0) return; const pl = s < 62 ? 1 : smooth(105, 62, s); H[k] = lerp(H[k], lerp(Math.min(H[k], c), c, pl), fl * smooth(320, 220, s)); });
}
// chemin : tracé à flanc trouvé par tools/sentiers.mjs, ou à défaut (fond de vallée) le dessin général avec une ondulation irrégulière
function serpentin(p, g0) {
  const base = spline(p.pts, 5), r = mulberry32(g0 * 97 + 11), [A, L] = p.lac, P = [], T = base.len; let ph = 0, a = A, l = L, der = 0;
  for (let i = 0; i < base.length; i += 2) { const q = base[i], o = Math.sin(ph) * a * smooth(4, 60, q.s) * smooth(4, 60, T - q.s); P.push([q.x - q.dz * o, q.z + q.dx * o]); ph += 10 / l * 6.283; if (Math.floor(ph / 3.1416) !== der) { der = Math.floor(ph / 3.1416); a = A * lerp(0.6, 1.3, r()); l = L * lerp(0.8, 1.25, r()); } }
  P.push(p.pts[p.pts.length - 1]); return spline(P, PP);
}
const dmin = F(1e9), cib = F(), lat = F(), LARGE = 16;
export const raide = p => p.court ? 0.36 : 0.3;   // pente maximale le long d'un sentier
export function tailler(p, g0, trace = TRACES[p.id]) {
  const pts = trace ? spline(trace, PP) : serpentin(p, g0), n = pts.length; let y = pts.map(q => hauteurBrute(q.x, q.z)); const passe = r => { y = y.map((_, i) => { let s = 0, w = 0; for (let k = -r; k <= r; k++) { const j = clamp(i + k, 0, n - 1), g = 1 - Math.abs(k) / (r + 1); s += y[j] * g; w += g; } return s / w; }); }; passe(9); passe(4);
  // pente plafonnée : milieu entre les deux profils les plus proches qui ne dépassent jamais ce plafond (on creuse un peu ici, on remblaie un peu là)
  const G = raide(p) * PP, lo = [...y], hi = [...y]; for (let i = 1; i < n; i++) { lo[i] = Math.min(lo[i], lo[i - 1] + G); hi[i] = Math.max(hi[i], hi[i - 1] - G); } for (let i = n - 2; i >= 0; i--) { lo[i] = Math.min(lo[i], lo[i + 1] + G); hi[i] = Math.max(hi[i], hi[i + 1] - G); } y = y.map((_, i) => (lo[i] + hi[i]) / 2); passe(3);
  // croisement ou départ d'un autre sentier déjà taillé : on le rejoint exactement à sa hauteur
  lo.fill(-1e9); hi.fill(1e9); pts.forEach((q, i) => { if (lire(SENT, q.x, q.z) > 0.45) lo[i] = hi[i] = hauteurBrute(q.x, q.z); }); for (let i = 1; i < n; i++) { lo[i] = Math.max(lo[i], lo[i - 1] - G); hi[i] = Math.min(hi[i], hi[i - 1] + G); } for (let i = n - 2; i >= 0; i--) { lo[i] = Math.max(lo[i], lo[i + 1] - G); hi[i] = Math.min(hi[i], hi[i + 1] + G); } y = y.map((v, i) => lo[i] > hi[i] ? (lo[i] + hi[i]) / 2 : clamp(v, lo[i], hi[i]));
  const T = []; for (let i = 0; i < n; i++) { const q = pts[i]; q.w = p.l / 2; q.k = 0; autour(q.x, q.z, LARGE, (k, x, z) => { const ex = x - q.x, ez = z - q.z, d = Math.hypot(ex, ez); if (d >= dmin[k] || d > LARGE) return; if (dmin[k] === 1e9) T.push(k); dmin[k] = d; lat[k] = -ex * q.dz + ez * q.dx; cib[k] = y[i]; }); }
  for (const k of T) { const d = dmin[k], w = p.l / 2, q = Math.max(0, d - w - 0.4), e = H[k] - cib[k], li = 0.05 + q * 0.7 + q * q * 0.03; H[k] = lerp(H[k], cib[k] + li * Math.tanh(e / li), smooth(LARGE, LARGE * 0.5, d) * (1 - SENT[k])); const dm = smooth(w + 1.3, w - 0.7, d + noise((k % N) * 0.5, (k / N | 0) * 0.5) * 0.7); if (dm > SENT[k]) { SENT[k] = dm; LAT[k] = lat[k]; } dmin[k] = 1e9; }
  pistes.push({ ...p, pts, len: pts.len });
}
// un torrent : lit toujours descendant
function creuser(t) {
  const pts = spline(t.pts, 3), n = pts.length; for (const q of pts) { const f = smooth(t.droit || 0, (t.droit || 0) + 24, q.s) * smooth(0, 24, pts.len - q.s), o = (Math.sin(q.s * 0.035) * 6 + noise(q.s * 0.02, t.l) * 12) * f; q.x = clamp(q.x - q.dz * o, 0, TAILLE); q.z += q.dx * o; }
  pts.forEach((q, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; q.dx = (b.x - a.x) / l; q.dz = (b.z - a.z) / l; });   // le sens du courant suit les méandres, sinon l'eau est posée de travers
  let y = pts.map(q => hauteurBrute(q.x, q.z)); for (let i = 1; i < n; i++) y[i] = Math.min(y[i], y[i - 1] - 0.01); const brut = y; y = y.map((_, i) => { let s = 0; for (let k = -4; k <= 4; k++) s += y[clamp(i + k, 0, n - 1)]; return t.droit && pts[i].s < t.droit ? Math.min(s / 9, brut[i]) : s / 9; }); for (let i = 1; i < n; i++) y[i] = Math.min(y[i], y[i - 1] - 0.006);
  const bas = LACS.find(L => Math.hypot(pts[n - 1].x - L.x, pts[n - 1].z - L.z) < L.r * 1.5); const T = [];
  for (let i = 0; i < n; i++) { const q = pts[i]; q.y = y[i] - 0.8; if (bas) q.y = Math.max(q.y, bas.y - 0.05); q.w = t.l / 2 * (1 + 0.25 * Math.sin(q.s * 0.05)); autour(q.x, q.z, q.w + 16, (k, x, z) => { const d = Math.hypot(x - q.x, z - q.z); if (d >= dmin[k]) return; if (dmin[k] === 1e9) T.push(k); dmin[k] = d; cib[k] = q.y; lat[k] = q.w; }); }
  for (const k of T) { const d = dmin[k], w = lat[k], s = SENT[k]; dmin[k] = 1e9; if (EAU[k] > 0.6) continue; const fond = cib[k] - 0.8 * smooth(w + 1, 0, d); H[k] = lerp(H[k], Math.min(H[k], fond + Math.max(0, d - w - 0.5) * 0.35), smooth(w + 14, w + 2, d) * (1 - s * 0.6)); if (d < w + 2.4) EAU[k] = Math.max(EAU[k], cib[k] - H[k]); }
  torrents.push({ ...t, pts, len: pts.len });
}
function normales() { for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const i0 = Math.max(0, i - 1), i1 = Math.min(N - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(N - 1, j + 1), dx = (H[j * N + i1] - H[j * N + i0]) / ((i1 - i0) * PAS), dz = (H[j1 * N + i] - H[j0 * N + i]) / ((j1 - j0) * PAS), l = 1 / Math.hypot(dx, 1, dz); NX[j * N + i] = -dx * l; NZ[j * N + i] = -dz * l; } }
// ── lectures : même triangulation que le maillage affiché, normales interpolées
export const bil = lire;
export function sol(x, z) { x = clamp(x / PAS, 0, N - 1.001); z = clamp(z / PAS, 0, N - 1.001); const i = x | 0, j = z | 0, u = x - i, v = z - j, k = j * N + i, a = H[k], b = H[k + 1], c = H[k + N], d = H[k + N + 1]; return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v); }
export function normale(x, z, o) { const nx = lire(NX, x, z), nz = lire(NZ, x, z); o.x = nx; o.z = nz; o.y = Math.sqrt(Math.max(0.05, 1 - nx * nx - nz * nz)); return o; }
export const sentier = (x, z) => lire(SENT, x, z), eau = (x, z) => lire(EAU, x, z), bois = (x, z) => lire(BOIS, x, z);
export const pente = (x, z) => { const nx = lire(NX, x, z), nz = lire(NZ, x, z), s = Math.min(0.99, Math.hypot(nx, nz)); return s / Math.sqrt(1 - s * s); };   // tangente
export const rocheux = (x, z) => smooth(1.12, 1.42, pente(x, z) + noise(x * 0.03, z * 0.03) * 0.25 + smooth(560, 860, sol(x, z)) * 0.35);
export function eclairer(P) { for (const [x, z, r] of P) autour(x, z, r, (k, a, b) => { const d = Math.hypot(a - x, b - z) / r; if (d < 1) LAMPE[k] = Math.min(1.3, LAMPE[k] + (1 - d) * (1 - d) * 1.1); }); }
