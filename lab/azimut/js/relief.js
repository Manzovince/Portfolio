// Relief du massif : crêtes dessinées à la main, bruit, lacs, torrents, sentiers taillés dans la pente avec leurs virages relevés et leurs bosses
import { noise, fbm, ridged, lerp, clamp, smooth, spline, wrap, mulberry32 } from './util.js?v=1';
import { bassin, NORD } from './plan-ville.js?v=1'; import { CRETES, LACS, TORRENTS, PISTES, MODULES, REMONTEES, VILLAGE, PLATS } from './domaine.js?v=1';

export const TAILLE = 1152, PROF = 1920, PAS = 1, N = TAILLE / PAS + 1, NH = PROF / PAS + 1, NN = N * NH;   // largeur (ouest-est) et profondeur (nord-sud) ; le vallon occupe les 1 152 premiers mètres, la ville la suite. Un point tous les mètres : assez fin pour les virages relevés
const F = v => { const a = new Float32Array(NN); if (v) a.fill(v); return a; };
export const H = F(), NX = F(), NZ = F();   // hauteur, normale lissée
export const LAT = F(40);                   // distance latérale signée à l'axe du sentier
export const SENT = F();                    // 0 herbe … 1 terre roulée
export const EAU = F(-9);                   // profondeur d'eau (négative hors de l'eau)
export const LAMPE = F();                   // éclairage de nuit
export const RUG = F();                     // racines et pierriers
export const BOS = F();                     // hauteur des bosses à pomper
export const TIRET = F();                   // ligne blanche en pointillé au milieu de la route
export const ROUTE = F();                   // goudron (0 … 1), rampe d'un mètre au bord
export const BOIS = F();                    // densité de forêt (remplie par monde.js)
export const ALT0 = 1240, LIMITE_ARBRES = 178, PP = 2;   // PP : pas des points de sentier

const segD = (x, z, a, b) => { const ux = b[0] - a[0], uz = b[1] - a[1], t = clamp(((x - a[0]) * ux + (z - a[1]) * uz) / (ux * ux + uz * uz)); return [Math.hypot(x - a[0] - ux * t, z - a[1] - uz * t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)]; };
const smax = (a, b, k) => { const h = clamp(0.5 + 0.5 * (a - b) / k); return lerp(b, a, h) + k * h * (1 - h); };
const brut = (x, z) => z <= NORD + 4 ? vallon(x, z) : z > 1262 ? bassin(x, z) + fbm(x * 0.024, z * 0.024, 2) * 1.6 * smooth(180, 260, Math.abs(x - 650)) : lerp(vallon(x, z), bassin(x, z), smooth(NORD + 4, 1262, z));
function vallon(x, z) {
  const wx = x + fbm(x * 0.0065, z * 0.0065, 3) * 46, wz = z + fbm(x * 0.0065 + 31, z * 0.0065 - 17, 3) * 46;
  let h = 6 + Math.pow(clamp((985 - wz) / 800), 1.1) * 112 + fbm(x * 0.0055, z * 0.0055, 2) * 10 * smooth(1010, 860, z);   // le vallon monte vers la Dent
  h += Math.exp(-Math.pow(Math.hypot(wx - 340, wz - 705) / 62, 2)) * 22 + Math.exp(-Math.pow(Math.hypot(wx - 600, wz - 630) / 46, 2)) * 13;   // le Rocher de la souche et une bosse : des reliefs pour s'orienter
  for (const C of CRETES) { let v = h; for (let i = 0; i < C.length - 1; i++) { const [d, y, L] = segD(wx, wz, C[i], C[i + 1]), f = Math.exp(-Math.pow(d / L, 1.3) * 1.3); v = Math.max(v, h * (1 - f) + y * f); } h = smax(h, v, 9); }
  h += smooth(1085, 1190, wz) * 14 + (smooth(90, -40, wx) + smooth(1070, 1200, wx)) * 40 * smooth(300, 700, z);
  const alt = smooth(150, 300, h);
  h += (ridged(x * 0.0105, z * 0.0105, 3) - 0.45) * (4 + 24 * alt) + fbm(x * 0.024, z * 0.024, 2) * (2.1 + 2.6 * alt); return h;
}
export function hauteurBrute(x, z) { x = clamp(x / PAS, 0, N - 1.001); z = clamp(z / PAS, 0, NH - 1.001); const i = x | 0, j = z | 0, u = x - i, v = z - j, k = j * N + i; return lerp(lerp(H[k], H[k + 1], u), lerp(H[k + N], H[k + N + 1], u), v); }
const plat = (X, Z, r, bord, niv) => { for (let j = Math.max(0, Math.floor(Z - r - bord)); j <= Math.min(NH - 1, Math.ceil(Z + r + bord)); j++) for (let i = Math.max(0, Math.floor(X - r - bord)); i <= Math.min(N - 1, Math.ceil(X + r + bord)); i++) { const k = smooth(r + bord, r, Math.hypot(i - X, j - Z)); if (k > 0) H[j * N + i] = lerp(H[j * N + i], niv, k); } };

export const pistes = [], torrents = [];   // pistes : [{...PISTES, pts:[{x,z,y,s,dx,dz,w,k}], len}]
export function construireRelief() {
  // base tous les 4 m, agrandie en bicubique (Catmull-Rom), puis détail fin
  const e = 4, n = (N - 1) / e + 3, nh = (NH - 1) / e + 3, B = new Float32Array(n * nh); for (let j = 0; j < nh; j++) for (let i = 0; i < n; i++) B[j * n + i] = brut((i - 1) * e, (j - 1) * e);
  const W = [0, 1, 2, 3].map(q => { const t = q / e; return [-0.5 * t + t * t - 0.5 * t * t * t, 1 - 2.5 * t * t + 1.5 * t * t * t, 0.5 * t + 2 * t * t - 1.5 * t * t * t, -0.5 * t * t + 0.5 * t * t * t]; }), L1 = new Float32Array(nh * N);
  for (let j = 0; j < nh; j++) for (let i = 0; i < N; i++) { const a = Math.min(n - 3, i >> 2), w = W[i & 3], q = j * n + a; L1[j * N + i] = B[q] * w[0] + B[q + 1] * w[1] + B[q + 2] * w[2] + (w[3] ? B[q + 3] * w[3] : 0); }
  for (let j = 0; j < NH; j++) { const a = Math.min(nh - 3, j >> 2), w = W[j & 3]; for (let i = 0; i < N; i++) H[j * N + i] = L1[a * N + i] * w[0] + L1[(a + 1) * N + i] * w[1] + L1[(a + 2) * N + i] * w[2] + (w[3] ? L1[(a + 3) * N + i] * w[3] : 0) + noise(i * 0.13, j * 0.13) * 0.42; }
  // lacs : niveau = le bord moyen, cuvette au contour irrégulier
  for (const L of LACS) {
    let m = 0; for (let a = 0; a < 24; a++) m += hauteurBrute(L.x + Math.cos(a / 24 * 6.283) * L.r * 0.8, L.z + Math.sin(a / 24 * 6.283) * L.r * 0.8) / 24; L.y = m - 1.5; const R = L.r * 3;
    for (let j = Math.max(0, L.z - R | 0); j < Math.min(NH, L.z + R); j++) for (let i = Math.max(0, L.x - R | 0); i < Math.min(N, L.x + R); i++) { const d = dLac(L, i, j), k = j * N + i; if (d > 1.9) continue; H[k] = lerp(H[k], L.y + Math.max(0, d - 1) * 7, smooth(1.8, 1.03, d)); if (d < 1.03) H[k] = L.y + 0.18 - 3.4 * smooth(1.03, 0.55, d); EAU[k] = Math.max(EAU[k], d < 1.1 ? L.y - H[k] : -9); }
  }
  const [vx, vz, vr] = VILLAGE; plat(vx, vz, vr, 60, hauteurBrute(vx, vz));
  for (const L of REMONTEES) if (!L.tard) for (const [P, r] of [[L.bas, 12], [L.haut, 11]]) plat(P[0], P[1], r, 22, hauteurBrute(...P)); for (const [x, z, r] of PLATS) plat(x, z, r, 20, hauteurBrute(x, z));
  PISTES.forEach((p, i) => tailler(p, i)); TORRENTS.forEach(creuser);
  // place du village, abords des remontées et chemins qui les relient : terre battue
  { const use = (x, z, r, f) => { for (let j = Math.max(0, z - r - 3 | 0); j <= Math.min(NH - 1, z + r + 3); j++) for (let i = Math.max(0, x - r - 3 | 0); i <= Math.min(N - 1, x + r + 3); i++) { const k = j * N + i, v = f * smooth(r + 1.2, r - 1.2, Math.hypot(i - x, j - z) + noise(i * 0.31, j * 0.31) * 3.4); if (v > SENT[k] && EAU[k] < -0.4) SENT[k] = v; } }, chemin = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let s = 0; s <= l; s += 1.5) { const t = s / l, o = Math.sin(t * 3.14) * noise(s * 0.05, a[0]) * 14; use(lerp(a[0], b[0], t) + (b[1] - a[1]) / l * o, lerp(a[1], b[1], t) - (b[0] - a[0]) / l * o, 1.7, 0.85); } };
    use(vx, vz - 8, 11, 0.85); for (const L of REMONTEES) if (!L.tard) { use(...L.bas, 8, 0.85); use(...L.haut, 7.5, 0.85); if (Math.hypot(L.bas[0] - vx, L.bas[1] - vz) < 100) chemin(L.bas, [vx, vz]); } for (const [x, z] of [[-34, 10], [36, 14], [-20, 34], [22, 36]]) chemin([vx, vz], [vx + x, vz + z]); }
  for (const p of pistes) for (const q of p.pts) q.y = hauteurBrute(q.x, q.z);
  normales();
}
export const dLac = (L, x, z) => { const dx = (x - L.x) / (L.ax || 1), dz = (z - L.z) / (L.az || 1), a = Math.atan2(dz, dx); return Math.hypot(dx, dz) / (L.r * (1 + 0.14 * Math.sin(a * 2 + L.x) + 0.08 * Math.sin(a * 5 + L.z) + 0.05 * Math.sin(a * 9))); };
// tracé : on ajoute au dessin général une ondulation irrégulière, qui donne les virages
function serpentin(p, g0) {
  const base = spline(p.pts, 4), r = mulberry32(g0 * 97 + 11), [A, L] = p.lac || [0, 80]; if (!A) return spline(p.pts, PP); const P = [], T = base.len, droit = MODULES.filter(m => m.p === p.id && (m.R || /drop|poutre|tronc/.test(m.t))).map(m => { const c = m.s / (p.n || T) * T; return [c - (/poutre|tronc/.test(m.t) ? 10 : 4), c + m.L + (m.G || 0) + (m.R || 0) + 15, m, c]; }), porte = s => droit.reduce((g, [u, v]) => Math.min(g, 1 - smooth(u - 7, u, s) * smooth(v + 7, v, s)), 1);   // le tracé reste droit sur un saut et sa réception
  let ph = 0, a = A, l = L, der = 0;
  for (let i = 0; i < base.length; i += 2) { const q = base[i], f = smooth(4, 42, q.s) * smooth(4, 42, T - q.s); const o = Math.sin(ph) * a * f; P.push([q.x - q.dz * o, q.z + q.dx * o]); ph += 8 / l * 6.283 * porte(q.s); if (Math.floor(ph / 3.1416) !== der) { der = Math.floor(ph / 3.1416); a = A * lerp(0.72, 1.25, r()); l = L * lerp(0.82, 1.2, r()); } }
  P.push(p.pts[p.pts.length - 1]); const F1 = spline(P, PP);
  for (const [, , m, c] of droit) { const i = clamp(c / 8, 0, P.length - 1.001), a = P[i | 0], b = P[(i | 0) + 1], t = i % 1, X = lerp(a[0], b[0], t), Z = lerp(a[1], b[1], t); let d = 1e9; for (const q of F1) { const e = Math.hypot(q.x - X, q.z - Z); if (e < d) { d = e; m.ici = q.s; } } } return F1;
}
// portion la plus droite autour de s, pour poser un module de longueur L
export function recaler(pts, s, L, marge = 16, lo = 6) { let b = Math.max(s, lo), m = 1e9; for (let d = -marge; d <= marge; d += 2) { const a = Math.max(lo, s + d); let c = 0; for (let u = a - 5; u <= a + L; u += 2) c += Math.pow(Math.abs(pts[clamp(u / PP | 0, 0, pts.length - 1)].k) * 10, 2); c += Math.abs(d) * 0.02; if (c < m) { m = c; b = a; } } return b; }
let dmin = F(1e9), cib = F(), lat = F(), dms = F(), bos = F(), rug = F(), pds = F(), moy = F(), garde = F(); const LARGE = 26;   // LARGE : portée des talus
export function tailler(p, g0) {
  const pts = serpentin(p, g0), n = pts.length, cap = pts.map(q => Math.atan2(q.dx, q.dz)); let y = pts.map(q => hauteurBrute(q.x, q.z));
  for (let i = 0; i < n; i++) { let k = 0, w = 0; for (let j = -3; j <= 3; j++) { const a = clamp(i + j - 1, 0, n - 1), b = clamp(i + j + 1, 0, n - 1); if (a < b) { k += wrap(cap[b] - cap[a]) / ((b - a) * PP); w++; } } pts[i].k = k / w; }
  const passe = r => { y = y.map((_, i) => { let s = 0, w = 0; for (let k = -r; k <= r; k++) { const j = clamp(i + k, 0, n - 1), g = 1 - Math.abs(k) / (r + 1); s += y[j] * g; w += g; } return s / w; }); };
  const y0 = y[0], y1 = y[n - 1], min = (p.pmin ?? 0.03) * PP, max = (p.pmax ?? (p.g === 'tech' ? 0.46 : 0.36)) * PP; passe(p.g === 'tech' ? 8 : 13); y[0] = y0;
  for (let i = 1; i < n; i++) y[i] = clamp(y[i], y[i - 1] - max, y[i - 1] - min); const ec = y[n - 1] - y1; for (let i = 0; i < n; i++) y[i] -= ec * Math.pow(i / (n - 1), 1.4); passe(6); y[0] = y0; y[n - 1] = y1; passe(1); if (p.profil) y = p.profil(pts);
  // bosses, racines et pierriers le long du profil
  const by = new Float32Array(n), ru = new Float32Array(n);
  let fin = -14; for (const m of MODULES.filter(m => m.p === p.id).sort((a, b) => a.s - b.s)) { if (m.ici !== undefined) m.s = Math.max(m.ici, m.R || m.t === 'drop' ? fin + 20 : 6); else m.s = recaler(pts, m.s * pts.len / (p.n || pts.len), m.L + (m.G || 0) + (m.R || 0) * 0.5 + (m.t === 'drop' ? 14 : m.R ? 15 : 0), m.t === 'bosses' ? 10 : 24, m.R || m.t === 'drop' ? fin + 20 : 6); fin = m.s + m.L + (m.G || 0) + (m.R || 0); for (let i = 0; i < n; i++) { const u = i * PP - m.s; if (m.t === 'bosses' && u > 0 && u < m.L) by[i] = m.h * (0.5 - 0.5 * Math.cos(u / m.e * 6.2832)); if (m.t === 'racines' || m.t === 'pierrier') ru[i] = Math.max(ru[i], smooth(-2, 1.5, u) * smooth(m.L + 2, m.L - 1.5, u)); } }
  const w2 = p.l / 2, T = [];
  for (let i = 0; i < n; i++) {
    const q = pts[i]; q.w = p.g === 'route' ? w2 : w2 * (1 + 0.12 * Math.sin(q.s * 0.05 + p.l)); q.b = (p.b || 0) * smooth(0.022, 0.085, Math.abs(q.k)) * smooth(8, 26, q.s) * smooth(8, 26, pts.len - q.s); const R = q.w + LARGE, se = Math.sign(q.k);
    for (let b = Math.max(0, Math.floor(q.z - R)); b <= Math.min(NH - 1, q.z + R); b++) for (let a = Math.max(0, Math.floor(q.x - R)); a <= Math.min(N - 1, q.x + R); a++) {
      const ex = a - q.x, ez = b - q.z, al = ex * q.dx + ez * q.dz, l = -ex * q.dz + ez * q.dx, d = Math.hypot(ex, ez), k = b * N + a; if (d > R) continue; { const g = 1 / (1 + d * d), g2 = g * g; pds[k] += g2; moy[k] += g2 * y[i]; } if (d >= dmin[k]) continue; if (dmin[k] === 1e9) T.push(k); dmin[k] = d; lat[k] = l;
      const j = clamp(i + Math.sign(al), 0, n - 1), t = clamp(Math.abs(al) / PP), o = l * se, u = (o + q.w * 0.75) / (q.w * 1.75 + 1.25);   // virage relevé : le bord extérieur monte en courbe puis retombe
      const re = q.b * (u < 0 ? 0 : u < 1 ? Math.pow(u, 1.7) : Math.pow(smooth(2.1, 1, u), 1.2)); bos[k] = lerp(by[i], by[j], t); rug[k] = lerp(ru[i], ru[j], t); cib[k] = lerp(y[i], y[j], t) + re + bos[k]; dms[k] = q.w + (o > 0 ? q.b * 0.8 : 0);
    }
  }
  for (const k of T) {
    // déblai et remblai : la pente du talus est limitée, il rejoint le relief en douceur ; loin de l'axe la cible est la moyenne des points voisins
    const d = Math.max(Math.abs(lat[k]), dmin[k] - 1.6), w = dms[k], q = Math.max(0, d - w - 0.25), c = lerp(cib[k], moy[k] / pds[k], smooth(0.4, 4, q)), e = H[k] - c, li = 0.03 + q * 0.6 + q * q * 0.012, f = smooth(LARGE, LARGE * 0.55, dmin[k]) * (1 - garde[k] * smooth(0.3, 2.5, q)); H[k] = lerp(H[k], c + li * Math.tanh(e / li) + clamp(e, -9, 9) * 0.03 * smooth(0, w, d) * (q > 0 ? 0 : 1), f); pds[k] = moy[k] = 0;
    const dm = smooth(w + 0.7, w - 0.45, d + noise((k % N) * 0.5, (k / N | 0) * 0.5) * 0.5); if (dm > 0 && dm >= SENT[k]) { SENT[k] = dm; LAT[k] = lat[k]; RUG[k] = rug[k] * dm; BOS[k] = bos[k] * smooth(w + 5.5, w + 0.5, d); } if (dmin[k] < 11) garde[k] = Math.max(garde[k], smooth(11, 4, dmin[k])); dmin[k] = 1e9;
  }
  pistes.push({ ...p, pts, len: pts.len, ech: p.n ? pts.len / (p.n || pts.len) : 1 });
}
// un torrent : lit toujours descendant ; les sentiers le passent à gué ou sur un pont (voir monde.js)
function creuser(t) {
  const pts = spline(t.pts, 2), n = pts.length; for (let i = 0; i < n; i++) { const q = pts[i], o = Math.sin(q.s * 0.11) * 2.6 + noise(q.s * 0.05, t.l) * 4; q.x -= q.dz * o * smooth(0, 14, q.s) * smooth(0, 14, pts.len - q.s); q.z += q.dx * o * smooth(0, 14, q.s) * smooth(0, 14, pts.len - q.s); }
  const lac = LACS.filter(L => L.z < NORD).map(L => L.y).filter(v => v !== undefined); let y = pts.map(q => hauteurBrute(q.x, q.z)); for (let i = 1; i < n; i++) y[i] = Math.min(y[i], y[i - 1] - 0.03);
  y = y.map((_, i) => { let s = 0; for (let k = -3; k <= 3; k++) s += y[clamp(i + k, 0, n - 1)]; return s / 7; }); for (let i = 1; i < n; i++) y[i] = Math.min(y[i], y[i - 1] - 0.02);
  const T = []; for (let i = 0; i < n; i++) { const q = pts[i]; q.y = y[i] - 0.55; for (const v of lac) if (Math.abs(q.y - v) < 1.2 && (i < 8 || i > n - 12)) q.y = Math.max(q.y, v - 0.05); q.w = t.l / 2 * (1 + 0.25 * Math.sin(q.s * 0.09)); const R = q.w + 10;
    for (let b = Math.max(0, Math.floor(q.z - R)); b <= Math.min(NH - 1, q.z + R); b++) for (let a = Math.max(0, Math.floor(q.x - R)); a <= Math.min(N - 1, q.x + R); a++) { const d = Math.hypot(a - q.x, b - q.z), k = b * N + a; if (d > R || d >= dmin[k]) continue; if (dmin[k] === 1e9) T.push(k); dmin[k] = d; cib[k] = q.y; dms[k] = q.w; } }
  for (const k of T) { const d = dmin[k], w = dms[k], s = SENT[k]; dmin[k] = 1e9; if (EAU[k] > 0) continue; const fond = cib[k] - lerp(0.42 * smooth(w + 0.3, 0, d), 0.14, s); H[k] = lerp(H[k], Math.min(H[k], fond + Math.max(0, d - w) * lerp(0.3, 0.05, s)), smooth(w + lerp(5, 9, s), w + 0.4, d)); if (d < w + 1.2) EAU[k] = Math.max(EAU[k], cib[k] - H[k]); }
  torrents.push({ ...t, pts, len: pts.len });
}
export function normales() { for (let j = 0; j < NH; j++) for (let i = 0; i < N; i++) { const i0 = Math.max(0, i - 1), i1 = Math.min(N - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(NH - 1, j + 1), dx = (H[j * N + i1] - H[j * N + i0]) / ((i1 - i0) * PAS), dz = (H[j1 * N + i] - H[j0 * N + i]) / ((j1 - j0) * PAS), l = 1 / Math.hypot(dx, 1, dz); NX[j * N + i] = -dx * l; NZ[j * N + i] = -dz * l; } }
// ── lectures : même triangulation que le maillage affiché, normales interpolées
export const bil = (A, x, z) => { x = clamp(x / PAS, 0, N - 1.001); z = clamp(z / PAS, 0, NH - 1.001); const i = x | 0, j = z | 0, u = x - i, v = z - j, k = j * N + i; return lerp(lerp(A[k], A[k + 1], u), lerp(A[k + N], A[k + N + 1], u), v); };
export function sol(x, z) { x = clamp(x / PAS, 0, N - 1.001); z = clamp(z / PAS, 0, NH - 1.001); const i = x | 0, j = z | 0, u = x - i, v = z - j, k = j * N + i, a = H[k], b = H[k + 1], c = H[k + N], d = H[k + N + 1]; return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v); }
export function normale(x, z, o) { const nx = bil(NX, x, z), nz = bil(NZ, x, z); o.x = nx; o.z = nz; o.y = Math.sqrt(Math.max(0.05, 1 - nx * nx - nz * nz)); return o; }
export const sentier = (x, z) => bil(SENT, x, z), eau = (x, z) => bil(EAU, x, z), lateral = (x, z) => bil(LAT, x, z), rugosite = (x, z) => bil(RUG, x, z), bosse = (x, z) => bil(BOS, x, z), bois = (x, z) => bil(BOIS, x, z), route = (x, z) => bil(ROUTE, x, z);
export const pente = (x, z) => { const nx = bil(NX, x, z), nz = bil(NZ, x, z), s = Math.min(0.99, Math.hypot(nx, nz)); return s / Math.sqrt(1 - s * s); };   // tangente
export const rocheux = (x, z) => smooth(0.82, 1.1, pente(x, z) + noise(x * 0.05, z * 0.05) * 0.25 + smooth(225, 320, sol(x, z)) * 0.3);
export function eclairer(P) { for (const [x, z, r] of P) for (let j = Math.max(0, z - r | 0); j <= Math.min(NH - 1, z + r); j++) for (let i = Math.max(0, x - r | 0); i <= Math.min(N - 1, x + r); i++) { const d = Math.hypot(i - x, j - z) / r; if (d < 1) LAMPE[j * N + i] = Math.min(1.3, LAMPE[j * N + i] + (1 - d) * (1 - d) * 1.1); } }
// les tableaux de travail ne servent qu'à la construction : on rend leur mémoire (environ 80 Mo)
export const liberer = () => { dmin = cib = lat = dms = bos = rug = pds = moy = garde = null; };
