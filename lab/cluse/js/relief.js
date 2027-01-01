// Relief du massif : crêtes et bruit, vallées tirées vers les rivières, lacs, lits et berges, route. La carte fait 1152 m d'ouest en est et 2304 m du nord au sud. Une grille de 1 m, plus un calcul exact au bord de l'eau.
import { noise, fbm, ridged, lerp, clamp, smooth, spline } from './util.js?v=14';
import { CRETES, CRETES_SUD, LACS, ROUTES, VILLAGE, HALTES } from './domaine.js?v=14';
import { bordMer, falaise, ilot, MERY } from './cote.js?v=14';
import { construireCours, COURS, BLOCS, REPERES, sur, val, passe, nivEn, ARETE } from './cours.js?v=14';
export const TAILLE = 1152, LONG = 2304, PAS = 1, N = TAILLE + 1, NL = LONG + 1, NN = N * NL, ALT0 = 14, LIMITE_ARBRES = 122;
const F = v => { const a = new Float32Array(NN); if (v) a.fill(v); return a; };
export const H = F(), HB = F(), NX = F(), NZ = F(), LAT = F(40), SENT = F(), EAU = F(-9), LAMPE = F(), BOIS = F();   // H : sol ; HB : terrain large, avant les berges ; EAU : profondeur, négative = hauteur au-dessus de l'eau
export const GOR = F(), RIVE = F(99);   // part de gorge calcaire ; distance à la berge (négative dans l'eau)
const AXR = new Uint8Array(NN), AS = F(), RUB = 15;   // rivière la plus proche (1…5) et distance le long d'elle ; RUB : largeur de berge calculée finement
export const routes = [], ponts = []; export let R = [];
const segD = (x, z, a, b) => { const ux = b[0] - a[0], uz = b[1] - a[1], t = clamp(((x - a[0]) * ux + (z - a[1]) * uz) / (ux * ux + uz * uz)); return [Math.hypot(x - a[0] - ux * t, z - a[1] - uz * t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)]; };
const smax = (a, b, k) => { const h = clamp(0.5 + 0.5 * (a - b) / k); return lerp(b, a, h) + k * h * (1 - h); }, smin = (a, b, k) => -smax(-a, -b, k);
// le sud : des versants raides de part et d'autre du fjord, puis la mer et ses îlots
function brutSud(x, z) {
  const wx = x + fbm(x * 0.0065, z * 0.0065, 3) * 40, wz = z + fbm(x * 0.0065 + 31, z * 0.0065 - 17, 3) * 40, bas = lerp(13, -5, clamp((z - 1110) / 900)); let h = bas + (fbm(x * 0.0062, z * 0.0062, 3) + 0.2) * 24 * smooth(2060, 1900, z);
  for (const C of CRETES_SUD) { let v = h; for (let i = 0; i < C.length - 1; i++) { const [d, y, L] = segD(wx, wz, C[i], C[i + 1]), f = Math.exp(-Math.pow(d / L, 1.3) * 1.3); v = Math.max(v, h * (1 - f) + y * f); } h = smax(h, v, 9); }
  h += (smooth(70, -50, wx) * 90 + smooth(1040, 1190, wx) * 80) * smooth(2010, 1850, z); const I = z > 1860 ? ilot(x, z, 8) : null; if (I) return MERY + I.h * (0.35 + 0.65 * smooth(I.r + 3, I.r * 0.25, Math.hypot(x - I.x, z - I.z))) + (fbm(x * 0.05, z * 0.05, 3) * 0.32 + ridged(x * 0.03, z * 0.03, 2) * 0.18) * I.h;
  const alt = smooth(60, 190, h); return h + (ridged(x * 0.0105, z * 0.0105, 3) - 0.45) * (4 + 28 * alt) + fbm(x * 0.024, z * 0.024, 2) * (2 + 3 * alt);
}
function brut(x, z) { const k = smooth(1080, 1200, z); return k <= 0 ? brutNord(x, z) : k >= 1 ? brutSud(x, z) : lerp(brutNord(x, z), brutSud(x, z), k); }
function brutNord(x, z) {
  const wx = x + fbm(x * 0.0065, z * 0.0065, 3) * 46, wz = z + fbm(x * 0.0065 + 31, z * 0.0065 - 17, 3) * 46;
  let h = 10 + Math.pow(clamp((1030 - wz) / 900), 1.05) * 66 + (fbm(x * 0.0062, z * 0.0062, 3) + 0.18) * 26 * smooth(1060, 900, z);
  for (const C of CRETES) { let v = h; for (let i = 0; i < C.length - 1; i++) { const [d, y, L] = segD(wx, wz, C[i], C[i + 1]), f = Math.exp(-Math.pow(d / L, 1.3) * 1.3); v = Math.max(v, h * (1 - f) + y * f); } h = smax(h, v, 9); }
  h += smooth(70, -50, wx) * 90 + smooth(1040, 1190, wx) * 80;
  const alt = smooth(90, 220, h); return h + (ridged(x * 0.0105, z * 0.0105, 3) - 0.45) * (4 + 26 * alt) + fbm(x * 0.024, z * 0.024, 2) * (2 + 3 * alt);
}
export const dLac = (L, x, z) => { if (L.mer) return 1 + bordMer(x, z) / 60; const dx = (x - L.x) / L.ax, dz = (z - L.z) / L.az, a = Math.atan2(dz, dx); return Math.hypot(dx, dz) / (L.r * (1 + 0.1 * Math.sin(a * 2 + L.x) + 0.055 * Math.sin(a * 5 + L.z) + 0.035 * Math.sin(a * 9))); };
export const bordLac = (L, x, z) => { if (L.mer) return bordMer(x, z); const d = dLac(L, x, z); return (d - 1) * L.r * Math.min(L.ax, L.az); };   // mètres jusqu'à la rive, environ
// enveloppes du terrain à la distance e de la berge, par décor [a, f, g, p, s]
const BAS = [e => 0.9 + 0.12 * e, e => 0.8 + 0.07 * e, e => 14.5 * smooth(1, 6, e) + 0.12 * e, e => 0.7 + 0.012 * e, e => 0.7 + 0.08 * e];
const HAUT = [e => 1.6 + 0.5 * e, e => 1.3 + 0.34 * e, e => 17 + 0.55 * e, e => 1 + 0.03 * e + Math.pow(Math.max(0, e - 22), 1.25) * 0.24, e => 1.2 + 0.26 * e];
// profil exact d'une rivière au point (s, d) : lit, île, bancs de gravier, berge ; base : terrain large
function profilR(C, s, d, x, z, base) {
  const f = clamp(s, 0, C.n - 1.001), i = f | 0, t = f - i, g = k => { const A = C[k]; return A[i] + (A[i + 1] - A[i]) * t; }, w = d > 0 ? g('gau') : g('dro'), ad = Math.abs(d), a = Math.min(ad / w, 1), e = ad - w, y = g('y'), li = g('lisse'), a2 = a * a, a4 = a2 * a2;
  let h = lerp(g('lit'), y, a2 * a) + 0.95 * a4 * a + 0.16 * noise(x * 0.55, z * 0.55) * (1 - a * 0.4) * (1 - li * 0.92);
  const p = C.passes ? passe(C, s, d) : null; if (p) {
    if (p.cote) { const m = (ARETE * p.w + p.w) / 2, v = (p.ad - m) / (p.w - m), q = p.fond - (p.cote > 0 ? 1.05 : 0.45) + (p.cote > 0 ? 1.6 * Math.pow(Math.abs(v), 1.6) : 0.95 * v * v * Math.abs(v)) + 0.1 * noise(x * 0.55, z * 0.55) - (p.cote < 0 ? 0.75 * (smooth(2.4, 4.5, p.r) * smooth(8, 6, p.r) + smooth(11, 13, p.r) * smooth(16.5, 14.5, p.r)) * (1 - v * v) : 0); h = lerp(h, q, p.part); }
    const o = p.haut + 1.15 - p.dy * clamp(p.r / C.passes.l) * 0.97 + 0.5 * noise(x * 0.4 + 9, z * 0.4); h = Math.max(h, lerp(h - 1, o, smooth(2, 1, Math.abs(p.bord) + 0.35 * noise(x * 0.3, z * 0.3)) * smooth(-5.5, -3.5, p.r) * smooth(C.passes.l + 2, C.passes.l - 2, p.r))); }
  if (e < 0) {
    const l = g('ligne'), il = g('ile'), tr = g('tre'), dl = Math.abs(d - l); if (li > 0) h += li * 0.5 * a2;
    if (il > 0.01) h += (g('niv') + 0.75 + 0.35 * noise(x * 0.2, z * 0.2) - h) * smooth(0.40 * il + 0.02, 0.24 * il - 0.05, ad / w) * smooth(0, 0.35, il);
    if (tr > 0.01) h += tr * smooth(-0.05, 0.3, noise(s * 0.05 + 3, d * 0.15 + C.ir)) * smooth(2.4, 4.2, dl) * (g('niv') + 0.42 - h) * 0.95;
    for (const q of C.seuils) if (!q.passes && Math.abs(s - q.s) < 2.4) h += (q.droit ? 1.15 : q.grand ? 0.35 : 0.42) * smooth(2.3, 0.7, Math.abs(s - q.s + 0.2)) * smooth(q.grand ? 1.8 : 1.5, 3, dl);
    return h;
  }
  if (e > RUB + 1) return base; const n = fbm(x * 0.09 + 7, z * 0.09, 3), gr = noise(x * 0.35 + 3, z * 0.35), y0 = h, D = C.dec; let b = 0, wt = 0;
  const P = d > 0 ? g('plG') : g('plD'), T = [e * 0.55 + 0.5 * gr * Math.min(1, e * 0.4) + n * Math.min(e * 0.3, 2.4), Math.min(e * 0.75, 1.1 + 0.3 * n) + e * 0.16 + 0.2 * gr, 1.4 * Math.min(e, 1.2) + smooth(0.2, 2.4 + n, e) * (6.5 + 2.5 * n) + smooth(4.2, 6.6 + 2 * n, e) * (5.5 + 2 * n) + e * 0.2, Math.min(e * 0.6, 0.75 + 0.2 * n) + e * 0.03, e * 0.24 + 0.35 * smooth(0.3, 0.9, noise(x * 0.12, z * 0.3))];
  for (let k = 0; k < 5; k++) { const q = D[k][i]; if (q > 0.001) { b += T[k] * q; wt += q; } } b /= wt || 1; const gg = D[2][i]; if (P > 0) b = lerp(b, Math.min(b, e * 0.13 + smooth(8, 14, e) * b), P);
  return lerp(y0 + b, base, smooth(lerp(5, 9, gg) + P * 3, RUB, e));
}
// rive de la mer : grève en pente douce ou falaise qui plonge
const profilMer = (x, z, e, base) => { const f = falaise(x, z), n = fbm(x * 0.09 + 7, z * 0.09, 3), g = noise(x * 0.35 + 3, z * 0.35); if (e < 0) { const p = -e; return MERY - lerp(0.12 * Math.min(p, 8) + 9.5 * smooth(5, 46, p), 1.1 * Math.min(1, p) + 10 * smooth(0.5, 26, p), f) + 0.5 * n * Math.min(1, p * 0.2) - 0.05; } if (e > 16) return base; const q = Math.min(1, e);
  return MERY + lerp(lerp(e * 0.13 + 0.25 * g * Math.min(1, e * 0.3), base - MERY, smooth(4, 15, e)), lerp(1.3 * Math.min(e, 1.4) + (0.5 * g + 1.6 * n) * q + smooth(0.4, 3.4 + n, e) * (5.5 + 3 * n) + smooth(4.2, 8 + 2 * n, e) * (5 + 3 * n), base - MERY, smooth(3.5, 14, e)), f); };
const profilLac = (L, x, z, base) => { const e = bordLac(L, x, z); if (L.mer) return profilMer(x, z, e, base); if (e < 0) return L.y - L.prof * smooth(0, 24, -e) - 0.16 * Math.min(1, -e) - 0.25 * smooth(0, 3, -e); if (e > 16) return base; return lerp(L.y + e * 0.13 + 0.25 * noise(x * 0.2, z * 0.2) * Math.min(1, e * 0.3), base, smooth(3, 15, e)); };
// projection exacte sur la rivière C, en partant du point voisin s0
function projette(C, x, z, s0) { let b = clamp(Math.round(s0), 0, C.n - 1), m = 1e9; for (let i = Math.max(0, b - 4), f = Math.min(C.n - 1, b + 4), o = b; i <= f; i++) { const q = C.pts[i], d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < m) { m = d; o = i; } if (i === f) b = o; }
  const q = C.pts[b], al = (x - q.x) * q.dx + (z - q.z) * q.dz, la = (x - q.x) * q.dz - (z - q.z) * q.dx; let k = 0; if (b > 0 && b < C.n - 1) { const p = C.pts[b - 1], r = C.pts[b + 1]; k = ((r.dx - p.dx) * q.dz - (r.dz - p.dz) * q.dx) / 2; } const s = clamp(b + al / Math.max(0.3, 1 - k * la), 0, C.n - 1), j = Math.min(s | 0, C.n - 2), t = s - j, u = C.pts[j], v = C.pts[j + 1], X = lerp(u.x, v.x, t), Z = lerp(u.z, v.z, t); return [s, Math.sign(la) * Math.hypot(x - X, z - Z)]; }
const VOIS = [];   // par case de 8 m : liste de [rivière, s] à moins de 34 m, pour les confluents
const cv = (x, z) => (z >> 3) * 145 + (x >> 3);
// rivière la plus proche : { C, s, d, e } ; e : distance à la berge
export function axe(x, z, o = {}) { o.C = null; o.e = 1e9; const V = VOIS[cv(clamp(x, 0, TAILLE - 1), clamp(z, 0, LONG - 1))]; if (V) for (const [C, s0] of V) { const [s, d] = projette(C, x, z, pres(C, x, z, s0)), e = Math.abs(d) - val(C, d > 0 ? 'gau' : 'dro', s); if (e < o.e) { o.C = C; o.s = s; o.d = d; o.e = e; } } return o; }
function pres(C, x, z, s0) { let b = s0, m = 1e9; for (let i = Math.max(0, s0 - 16), f = Math.min(C.n - 1, s0 + 16); i <= f; i += 4) { const q = C.pts[i], d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < m) { m = d; b = i; } } return b; }
const bilB = (A, x, z) => { x = clamp(x, 0, N - 1.001); z = clamp(z, 0, NL - 1.001); const i = x | 0, j = z | 0, u = x - i, v = z - j, k = j * N + i; return lerp(lerp(A[k], A[k + 1], u), lerp(A[k + N], A[k + N + 1], u), v); };
// hauteur exacte près de l'eau : le plus bas des lits, berges et cuvettes
function fin(x, z, base) { let h = 1e9; const V = VOIS[cv(clamp(x, 0, TAILLE - 1), clamp(z, 0, LONG - 1))]; if (V) for (const [C, s0] of V) { const [s, d] = projette(C, x, z, pres(C, x, z, s0)); const w = d > 0 ? val(C, 'gau', s) : val(C, 'dro', s); if (Math.abs(d) < w + RUB) h = Math.min(h, profilR(C, s, d, x, z, base)); } for (const L of LACS) if (Math.abs(x - L.x) < L.r * L.ax * 1.2 + 20 && Math.abs(z - L.z) < L.r * L.az * 1.2 + 20 && !(L.mer && RIVE[(clamp(z, 0, NL - 1) | 0) * N + (clamp(x, 0, N - 1) | 0)] > 40)) h = Math.min(h, profilLac(L, x, z, base)); return h > 1e8 ? base : h; }
let pret = false;
export function construireRelief() {
  if (pret) return; pret = true; construireCours(); R = Object.values(COURS);
  // base tous les 4 m, agrandie en bicubique, puis détail fin
  const e = 4, n = (N - 1) / e + 3, m = (NL - 1) / e + 3, B = new Float32Array(n * m); for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) B[j * n + i] = brut((i - 1) * e, (j - 1) * e);
  const W = [0, 1, 2, 3].map(q => { const t = q / e; return [-0.5 * t + t * t - 0.5 * t * t * t, 1 - 2.5 * t * t + 1.5 * t * t * t, 0.5 * t + 2 * t * t - 1.5 * t * t * t, -0.5 * t * t + 0.5 * t * t * t]; }), L1 = new Float32Array(m * N);
  for (let j = 0; j < m; j++) for (let i = 0; i < N; i++) { const a = Math.min(n - 3, i >> 2), w = W[i & 3], q = j * n + a; L1[j * N + i] = B[q] * w[0] + B[q + 1] * w[1] + B[q + 2] * w[2] + (w[3] ? B[q + 3] * w[3] : 0); }
  for (let j = 0; j < NL; j++) { const a = Math.min(m - 3, j >> 2), w = W[j & 3]; for (let i = 0; i < N; i++) HB[j * N + i] = L1[a * N + i] * w[0] + L1[(a + 1) * N + i] * w[1] + L1[(a + 2) * N + i] * w[2] + (w[3] ? L1[(a + 3) * N + i] * w[3] : 0); }
  // vallées : le terrain est tenu entre un minimum et un maximum au-dessus de l'eau la plus proche
  const LO = F(-1e3), HI = F(1e3), PORT = 132, dm = F(1e9), sm = F();
  for (const C of R) {
    const T = []; const passe = (pas, por) => { for (let i = 0; i < C.n; i += pas) { const q = C.pts[i]; for (let b = Math.max(0, Math.ceil(q.z - por)); b <= Math.min(NL - 1, q.z + por); b++) { const m = Math.sqrt(por * por - (b - q.z) ** 2); for (let a = Math.max(0, Math.ceil(q.x - m)); a <= Math.min(N - 1, q.x + m); a++) { const d = (a - q.x) ** 2 + (b - q.z) ** 2, k = b * N + a; if (d < dm[k]) { if (dm[k] === 1e9) T.push(k); dm[k] = d; sm[k] = i; } } } } }; passe(1, 26); passe(4, PORT);
    for (const k of T) { const i = sm[k] | 0, x = k % N, z = k / N | 0, q = C.pts[i], la = (x - q.x) * q.dz - (z - q.z) * q.dx, d = Math.sqrt(dm[k]), w = la > 0 ? C.gau[i] : C.dro[i], ed = d - w, en = Math.max(0, ed + noise(x * 0.03, z * 0.03) * Math.min(12, d * 0.3)); dm[k] = 1e9; let lo = 0, hi = 0, wt = 0; for (let c = 0; c < 5; c++) { const v = C.dec[c][i]; if (v > 0) { lo += BAS[c](en) * v; hi += HAUT[c](en) * v; wt += v; } } lo /= wt || 1; hi /= wt || 1;
      const y = C.niv[i]; LO[k] = Math.max(LO[k], y + lo - Math.max(0, en - 24) * 0.9); HI[k] = Math.min(HI[k], y + hi + Math.pow(clamp((d - 52) / (PORT - 52)), 1.7) * 85); if (ed < RIVE[k]) { RIVE[k] = ed; AXR[k] = C.ir + 1; AS[k] = i; } GOR[k] = Math.max(GOR[k], C.dec[2][i] * smooth(46, 20, ed)); }
  }
  for (const L of LACS) { const m = L.r * Math.max(L.ax, L.az) * 1.2 + 130; for (let j = Math.max(L.mer ? 1600 : 0, L.z - m | 0); j <= Math.min(NL - 1, L.z + m); j++) for (let i = Math.max(0, L.x - m | 0); i <= Math.min(N - 1, L.x + m); i++) { const k = j * N + i, d = bordLac(L, i, j), p = Math.max(0, d); if (d > 120) continue; if (L.mer) { if (d < -52) { RIVE[k] = d; AXR[k] = 0; continue; } const f = falaise(i, j), I = ilot(i, j, 6), hi = I ? I.h : 999; LO[k] = Math.max(LO[k], L.y + lerp(0.6 + 0.05 * p, Math.min(2 + 1.5 * p, Math.min(hi * 0.8, 30)), f) - Math.max(0, p - 24) * 0.9); HI[k] = Math.min(HI[k], L.y + lerp(1.1 + 0.2 * p, 9 + 1.7 * p, f) + Math.pow(clamp((p - 40) / 80), 1.7) * 85); if (d < RIVE[k]) { RIVE[k] = d; if (d < 0) AXR[k] = 0; } continue; } LO[k] = Math.max(LO[k], L.y + 0.6 + 0.05 * p - Math.max(0, p - 24) * 0.9); HI[k] = Math.min(HI[k], L.y + 1.1 + (L.fond ? 0.16 : 0.3) * p + Math.pow(clamp((p - 40) / 80), 1.7) * 85); if (d < RIVE[k]) { RIVE[k] = d; if (d < 0) AXR[k] = 0; } } }
  for (let k = 0; k < NN; k++) { if (RIVE[k] < -52) continue; let h = HB[k]; if (LO[k] > -900) h = smax(h, LO[k], 2); if (HI[k] < 900) h = smin(h, HI[k], 3); HB[k] = h; }
  adoucir();
  // table des rivières voisines, par case de 8 m
  for (const C of R) for (let i = 0; i < C.n; i += 4) { const q = C.pts[i]; for (let b = Math.max(0, (q.z - 36) >> 3); b <= Math.min(287, (q.z + 36) >> 3); b++) for (let a = Math.max(0, (q.x - 36) >> 3); a <= Math.min(143, (q.x + 36) >> 3); a++) { const c = b * 145 + a, V = VOIS[c] || (VOIS[c] = []), d = (a * 8 + 4 - q.x) ** 2 + (b * 8 + 4 - q.z) ** 2, o = V.find(v => v[0] === C); if (!o) V.push([C, i, d]); else if (d < o[2]) { o[1] = i; o[2] = d; } } }
  poserRoutes(); const [vx, vz, vr] = VILLAGE; plat(vx, vz, vr, 26, 5.2); for (const h of HALTES) plat(h.x, h.z, 5, 9, bilB(HB, h.x, h.z));
  for (let k = 0; k < NN; k++) { const x = k % N, z = k / N | 0; if (z > 1640 && RIVE[k] < -52) { H[k] = MERY - 10.2 + 0.5 * fbm(x * 0.09 + 7, z * 0.09, 3); EAU[k] = MERY - H[k]; continue; } H[k] = RIVE[k] < RUB + 2 ? fin(x, z, HB[k]) : HB[k] + noise(x * 0.13, z * 0.13) * 0.42 * (1 - SENT[k]); }
  for (let k = 0; k < NN; k++) { if (RIVE[k] > 6) continue; const x = k % N, z = k / N | 0; if (z > 1640 && RIVE[k] < -52) continue; EAU[k] = Math.max(-9, niveau(x, z) - H[k]); }
  normales();
}
// efface les coutures entre deux vallées : flou léger, de plus en plus large en s'éloignant de l'eau
function adoucir() { const A = new Float32Array(NN), passe = (S, D, r, dx) => { const nj = dx ? NL : N, ni = dx ? N : NL; for (let j = 0; j < nj; j++) { let s = 0; const at = i => S[dx ? j * N + clamp(i, 0, ni - 1) : clamp(i, 0, ni - 1) * N + j]; for (let i = -r; i <= r; i++) s += at(i); for (let i = 0; i < ni; i++) { D[dx ? j * N + i : i * N + j] = s / (2 * r + 1); s += at(i + r + 1) - at(i - r); } } }, T = new Float32Array(NN);
  for (const [r, a, b] of [[4, 5, 14], [11, 14, 40]]) { A.set(HB); for (let p = 0; p < 2; p++) { passe(A, T, r, 1); passe(T, A, r, 0); } for (let k = 0; k < NN; k++) { const h = HB[k], g = (1 - GOR[k] * 0.85) * smooth(150, 90, h); HB[k] = lerp(h, A[k], smooth(a, b, RIVE[k]) * g); } } 
  for (let k = 0; k < NN; k++) if (RIVE[k] > 24) { const x = k % N, z = k / N | 0; HB[k] += fbm(x * 0.03, z * 0.03, 3) * 2.2 * smooth(24, 60, RIVE[k]); /* au sud, arêtes et ravins sur les sommets */ const g = z > 1120 ? smooth(40, 104, HB[k]) * smooth(44, 112, RIVE[k]) * smooth(1120, 1280, z) : 0; if (g > 0) { const u = x + fbm(x * 0.017, z * 0.017, 2) * 26, v = z + fbm(x * 0.017 + 9, z * 0.017, 2) * 26; HB[k] += g * ((ridged(u * 0.0105 + 3, v * 0.0105, 3) - 0.5) * 46 + (ridged(u * 0.032, v * 0.032 + 5, 2) - 0.5) * 15); } } }
const plat = (X, Z, r, bord, niv) => { for (let j = Math.max(0, Math.floor(Z - r - bord)); j <= Math.min(NL - 1, Math.ceil(Z + r + bord)); j++) for (let i = Math.max(0, Math.floor(X - r - bord)); i <= Math.min(N - 1, Math.ceil(X + r + bord)); i++) { const k = smooth(r + bord, r, Math.hypot(i - X, j - Z)); if (k > 0) HB[j * N + i] = lerp(HB[j * N + i], niv, k); } };
function poserRoutes() {
  for (const r of ROUTES) { if (r.tard) continue; const pts = spline(r.pts, 2), n = pts.length; let y = pts.map(q => bilB(HB, q.x, q.z)); const y0 = y[0], dv = pts.map(q => bilB(RIVE, q.x, q.z));
    for (let i = 0; i < n; i++) if (dv[i] < 4) { let a = i, b = i; while (a > 0 && dv[a] < 4) a--; while (b < n - 1 && dv[b] < 4) b++; for (let j = a; j <= b; j++) y[j] = lerp(y[a], y[b], (j - a) / Math.max(1, b - a)); ponts.push({ route: 1, a: pts[Math.max(0, a - 1)], b: pts[Math.min(n - 1, b + 1)], w: r.w + 0.5 }); i = b; }
    for (let p = 0; p < 3; p++) y = y.map((_, i) => { let s = 0, w = 0; for (let k = -9; k <= 9; k++) { s += y[clamp(i + k, 0, n - 1)]; w++; } return s / w; });
    if (r.pts[0][1] > 1300) y = y.map((v, i) => lerp(y0, v, smooth(2, 22, i)));   // au carrefour, elle part à hauteur de l'autre route
    if (r.bas) y = y.map((v, i) => lerp(v, Math.min(v, r.bas), smooth(n - 62, n - 20, i)));   // elle finit au ras du quai
    for (let i = 0; i < n; i++) { const q = pts[i]; q.y = y[i]; q.eau = dv[i] < 4; if (q.eau) continue; const Q = r.w + 9; for (let b = Math.max(0, Math.floor(q.z - Q)); b <= Math.min(NL - 1, q.z + Q); b++) for (let a = Math.max(0, Math.floor(q.x - Q)); a <= Math.min(N - 1, q.x + Q); a++) { const d = Math.hypot(a - q.x, b - q.z), k = b * N + a; if (d > Q) continue; const f = smooth(Q, r.w + 0.4, d); if (RIVE[k] > 1) HB[k] = lerp(HB[k], y[i], f * 0.75); const m = smooth(r.w + 0.7, r.w - 0.4, d + noise(a * 0.5, b * 0.5) * 0.4); if (m > SENT[k]) { SENT[k] = m; LAT[k] = (a - q.x) * q.dz - (b - q.z) * q.dx; } } }
    for (const p of ponts) if (!p.y0) { p.y0 = bilB(HB, p.a.x, p.a.z) + 0.05; p.y1 = bilB(HB, p.b.x, p.b.z) + 0.05; } routes.push({ ...r, pts, len: pts.len }); }
}
// une route ajoutée après coup, posée directement sur le sol ; renvoie son tracé
export function routeTardive(id) { const r = ROUTES.find(q => q.id === id), pts = spline(r.pts, 2), n = pts.length; let y = pts.map(q => bilB(H, q.x, q.z)); for (let p = 0; p < 3; p++) y = y.map((v, i) => { const m = Math.min(9, i, n - 1 - i); let s = 0; for (let k = -m; k <= m; k++) s += y[i + k]; return s / (2 * m + 1); });
  for (let i = 0; i < n; i++) { const q = pts[i]; q.y = y[i]; const Q = r.w + 9; for (let b = Math.floor(q.z - Q); b <= q.z + Q; b++) for (let a = Math.floor(q.x - Q); a <= q.x + Q; a++) { const d = Math.hypot(a - q.x, b - q.z), k = b * N + a; if (d > Q) continue; const f = smooth(Q, r.w + 0.4, d); if (RIVE[k] > 1) { H[k] = lerp(H[k], y[i], f * 0.75); HB[k] = lerp(HB[k], y[i], f * 0.75); } const m = smooth(r.w + 0.7, r.w - 0.4, d + noise(a * 0.5, b * 0.5) * 0.4); if (m > SENT[k]) { SENT[k] = m; LAT[k] = (a - q.x) * q.dz - (b - q.z) * q.dx; } } }
  normales(Math.floor(r.pts[0][1] - 20), Math.ceil(r.pts[r.pts.length - 1][1] + 20)); routes.push({ ...r, pts, len: pts.len }); return pts; }
// un sentier de promenade : seulement tracé sur le sol
export function sentierPieton(P, w = 0.6) { const pts = spline(P, 1); for (const q of pts) for (let b = Math.floor(q.z - 2); b <= q.z + 2; b++) for (let a = Math.floor(q.x - 2); a <= q.x + 2; a++) { const k = b * N + a, m = smooth(w + 0.8, w - 0.3, Math.hypot(a - q.x, b - q.z)) * 0.8; if (m > SENT[k]) { SENT[k] = m; LAT[k] = 0; } } return pts; }
export function normales(z0 = 0, z1 = NL) { for (let j = z0; j < z1; j++) for (let i = 0; i < N; i++) { const i0 = Math.max(0, i - 1), i1 = Math.min(N - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(NL - 1, j + 1), dx = (H[j * N + i1] - H[j * N + i0]) / (i1 - i0), dz = (H[j1 * N + i] - H[j0 * N + i]) / (j1 - j0), l = 1 / Math.hypot(dx, 1, dz); NX[j * N + i] = -dx * l; NZ[j * N + i] = -dz * l; } }
// ── lectures
export const bil = bilB;
const grille = (x, z) => { x = clamp(x, 0, N - 1.001); z = clamp(z, 0, NL - 1.001); const i = x | 0, j = z | 0, u = x - i, v = z - j, k = j * N + i, a = H[k], b = H[k + 1], c = H[k + N], d = H[k + N + 1]; return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v); };
const CREUX = [], dedans = (o, x, z) => Math.abs((x - o.x) * Math.cos(o.a) - (z - o.z) * Math.sin(o.a)) < o.W / 2 + 0.45 && Math.abs((x - o.x) * Math.sin(o.a) + (z - o.z) * Math.cos(o.a)) < o.D / 2 + 0.45;
export function sol(x, z) { for (const o of CREUX) if (Math.abs(x - o.x) < 7 && Math.abs(z - o.z) < 7 && dedans(o, x, z)) return o.fond; return sol0(x, z); }
function sol0(x, z) { const g = grille(x, z), r = RIVE[(clamp(z, 0, NL - 1) | 0) * N + (clamp(x, 0, N - 1) | 0)]; if (r > RUB) return g; return lerp(fin(x, z, bilB(HB, x, z)), g, smooth(RUB - 3, RUB - 1, r)); }
// niveau d'eau visé (sans calcul du courant) : lac, sinon rivière
export function niveau(x, z) { let y = -99; for (const L of LACS) if (Math.abs(x - L.x) < L.r * L.ax * 1.4 && Math.abs(z - L.z) < L.r * L.az * 1.4 && dLac(L, x, z) < 1.15) y = L.y; const o = axe(x, z); if (o.C && o.e < 8) y = Math.max(y, nivEn(o.C, o.s, o.d)); return y; }
export function normale(x, z, o) { const nx = bil(NX, x, z), nz = bil(NZ, x, z); o.x = nx; o.z = nz; o.y = Math.sqrt(Math.max(0.05, 1 - nx * nx - nz * nz)); return o; }
// creuse le sol sous un plancher (rectangle tourné, 14 m au plus)
export function creuser(o, fond) { CREUX.push({ x: o.x, z: o.z, a: o.a, W: o.W, D: o.D, fond }); }
export function tasser(x, z, rx, rz) { for (let j = Math.floor(z - rz - 1); j <= z + rz + 1; j++) for (let i = Math.floor(x - rx - 1); i <= x + rx + 1; i++) { const m = smooth(1.08, 0.96, Math.hypot((i - x) / rx, (j - z) / rz)) * 0.85, k = j * N + i; if (m > SENT[k]) { SENT[k] = m; LAT[k] = 0; } } }
export const sentier = (x, z) => bil(SENT, x, z), eau = (x, z) => bil(EAU, x, z), lateral = (x, z) => bil(LAT, x, z), bois = (x, z) => bil(BOIS, x, z), rive = (x, z) => bil(RIVE, x, z), gorge = (x, z) => bil(GOR, x, z);
export const pente = (x, z) => { const nx = bil(NX, x, z), nz = bil(NZ, x, z), s = Math.min(0.99, Math.hypot(nx, nz)); return s / Math.sqrt(1 - s * s); };
export const rocheux = (x, z) => smooth(0.82, 1.1, pente(x, z) + noise(x * 0.05, z * 0.05) * 0.25 + smooth(170, 260, sol(x, z)) * 0.3);
export function eclairer(P) { for (const [x, z, r] of P) for (let j = Math.max(0, z - r | 0); j <= Math.min(NL - 1, z + r); j++) for (let i = Math.max(0, x - r | 0); i <= Math.min(N - 1, x + r); i++) { const d = Math.hypot(i - x, j - z) / r; if (d < 1) LAMPE[j * N + i] = Math.min(1.3, LAMPE[j * N + i] + (1 - d) * (1 - d) * 1.1); } }
// ── blocs dans l'eau
const GB = new Map(); let gb = false; function grilleBlocs() { gb = true; for (const b of BLOCS) { const r = Math.max(b.rx, b.rz) * 1.15; for (let j = (b.z - r) >> 2; j <= (b.z + r) >> 2; j++) for (let i = (b.x - r) >> 2; i <= (b.x + r) >> 2; i++) { const c = j * 512 + i; if (!GB.has(c)) GB.set(c, []); GB.get(c).push(b); } } }
export const blocsPres = (x, z) => { if (!gb) grilleBlocs(); return GB.get((z >> 2) * 512 + (x >> 2)); };
export function ajouterBloc(b) { if (!gb) grilleBlocs(); const r = Math.max(b.rx, b.rz) * 1.15; for (let j = (b.z - r) >> 2; j <= (b.z + r) >> 2; j++) for (let i = (b.x - r) >> 2; i <= (b.x + r) >> 2; i++) { const c = j * 512 + i; if (!GB.has(c)) GB.set(c, []); GB.get(c).push(b); } }   // obstacle bâti (ponton, barque) : arrête les bateaux, sans être dessiné comme un rocher
export function hBloc(x, z) { const V = blocsPres(x, z); let h = -99; if (V) for (const b of V) { const ex = x - b.x, ez = z - b.z, u = (ex * b.c + ez * b.s) / b.rx, v = (-ex * b.s + ez * b.c) / b.rz, d = u * u + v * v; if (d < 1.3) h = Math.max(h, b.y + b.h * (1 - Math.pow(d, 1.6) * 0.95)); } return h; }
export const lit = (x, z) => Math.max(sol(x, z), hBloc(x, z));
