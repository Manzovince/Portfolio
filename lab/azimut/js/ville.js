// Pontmiroir : creuse la rivière, pose les rues et les places sur le relief, range les maisons le long des rues, puis plante la campagne autour. Sans dépendance graphique (modèles : bourg.js ; plan : plan-ville.js)
import { mulberry32, noise, fbm, lerp, clamp, smooth, spline } from './util.js?v=1';
import * as R from './relief.js?v=1'; import * as M from './monde.js?v=1'; import { LACS } from './domaine.js?v=1';
import * as P from './plan-ville.js?v=1';
const { STADE, PARC, MARCHE, QUAIS, BUTTE } = P;

// ── sol dur : une petite carte de la ville, [distance au bord (127 = le bord, 32 par mètre), nature (0 pavés, 1 dalles)]
export const CADRE = { x: 368, z: 1224, w: 576, h: 432 }, DUR = new Uint8Array(CADRE.w * CADRE.h * 2);
export const rues = [], maisons = [], reverberes = [], bancs = [], marches = [], haies = [], bottes = [], etals = [], ponts = [];   // ce que bourg.js dessine
const cadre = (x, z) => { const i = Math.round(x - CADRE.x), j = Math.round(z - CADRE.z); return i < 0 || j < 0 || i >= CADRE.w || j >= CADRE.h ? -1 : j * CADRE.w + i; };
export const pave = (x, z) => { const k = cadre(x, z); return k >= 0 && DUR[k * 2] > 127; };
const bordDur = (x, z) => { const k = cadre(x, z); return k < 0 ? -4 : (DUR[k * 2] - 127) / 32; };
function durcir(i, j, d, sol) { const k = cadre(i, j); if (k < 0) return; const v = clamp(Math.round(127 + d * 32), 0, 255); if (v > DUR[k * 2]) { DUR[k * 2] = v; if (v > 60) DUR[k * 2 + 1] = sol * 255; } if (d > -0.5) R.SENT[j * R.N + i] = 1; }
const autour = (x0, x1, z0, z1, f, nord = P.NORD + 1) => { for (let j = Math.max(nord, Math.floor(z0)); j <= Math.min(R.NH - 1, z1); j++) for (let i = Math.max(0, Math.floor(x0)); i <= Math.min(R.N - 1, x1); i++) f(i, j, j * R.N + i); };
const lisser = (y, r) => { const n = y.length, a = y[0], b = y[n - 1], o = y.map((_, i) => { let s = 0, w = 0; for (let k = -r; k <= r; k++) { const g = r + 1 - Math.abs(k); s += y[clamp(i + k, 0, n - 1)] * g; w += g; } return s / w; }), da = a - o[0], db = b - o[n - 1]; return o.map((v, i) => v + da * smooth(16, 0, i) + db * smooth(16, 0, n - 1 - i)); };
// une rue : elle suit le terrain dans sa longueur et reste plate en travers
function paver(r) {
  const pts = spline(r.pts, 1), l = r.l / 2; let y = pts.map(q => R.hauteurBrute(q.x, q.z)); if (r.quai) y = pts.map(q => P.eauRiv(q.z) + QUAIS.haut); else y = lisser(lisser(y, 9), 7);
  const T = new Map(), B = l + 5; pts.forEach((q, i) => { q.y = y[i]; autour(q.x - B, q.x + B, q.z - B, q.z + B, (a, b, k) => { const d = Math.hypot(a - q.x, b - q.z), o = T.get(k); if (d < B && (!o || d < o[0])) T.set(k, [d, y[i], a, b]); }); });
  for (const [k, [d, h, a, b]] of T) { const deja = bordDur(a, b) > 0.6 && d > l ? 0 : 1; R.H[k] = lerp(R.H[k], h, smooth(l + 4.6, l + 0.7, d) * deja); durcir(a, b, l - d, r.sol); }
  const Q = pts.filter((_, i) => i % R.PP === 0); Q.forEach((q, i) => { q.k = 0; q.w = l; q.s = i * R.PP; }); r.pts2 = pts; r.len = pts.len; rues.push(r); return { id: 'rue-' + r.id, nom: r.nom || 'Ruelle', c: 'jaune', g: 'balade', l: r.l, pts: Q, len: (Q.length - 1) * R.PP, rue: 1 };
}
// une place : un plan à peine incliné
function placer([x0, z0, x1, z1], sol, pente = 0) { let m = 0, n = 0; autour(x0, x1, z0, z1, (a, b, k) => { m += R.H[k]; n++; }); m /= n; const cx = (x0 + x1) / 2; autour(x0 - 6, x1 + 6, z0 - 6, z1 + 6, (a, b, k) => { const d = -Math.max(x0 - a, a - x1, z0 - b, b - z1), h = m + (clamp(a, x0, x1) - cx) * pente; R.H[k] = lerp(R.H[k], h, smooth(-5.5, 0, d)); if (sol !== null) durcir(a, b, d, sol); }); return m; }
// la rivière : une gorge sous le vallon, des murs de quai en ville, des berges douces ensuite
let riv = null; const demi = z => lerp(1.8, 5.6, smooth(1150, 1244, z));
function riviere(z0 = 0, z1 = 9999) {
  if (!riv) { riv = []; for (let z = 1146.8; z < 1920; z += 1.6) riv.push({ x: P.xRiv(z), z, y: P.eauRiv(z), w: demi(z) }); let s = 0; riv.forEach((q, i) => { const a = riv[Math.max(0, i - 1)], b = riv[Math.min(riv.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z); q.dx = (b.x - a.x) / l; q.dz = (b.z - a.z) / l; q.s = s; s += Math.hypot(b.x - q.x, b.z - q.z); }); riv.len = s; R.torrents.push({ nom: P.RIVIERE.nom, l: P.RIVIERE.l, large: true, pts: riv, len: s }); }
  const T = new Map(); for (const q of riv) { if (q.z < z0 || q.z > z1) continue; const B = q.w + 16; autour(q.x - B, q.x + B, q.z - B, q.z + B, (a, b, k) => { const d = Math.hypot(a - q.x, b - q.z), o = T.get(k); if (d < B && (!o || d < o[0])) T.set(k, [d, q]); }, 1146); }
  for (const [k, [d, q]] of T) { const quai = q.z > QUAIS.z0 && q.z < QUAIS.z1, raide = lerp(1.05, 0.42, smooth(1200, 1262, q.z)), fond = q.y - 0.55 * smooth(q.w + 0.2, q.w * 0.35, d) - (d < q.w ? 0.08 : 0); if (d < q.w) R.H[k] = quai ? q.y - 0.45 : fond; else if (!quai) R.H[k] = lerp(R.H[k], Math.min(R.H[k], q.y + 0.1 + (d - q.w) * raide), smooth(q.w + 16, q.w + 9, d)); if (d < q.w + (quai ? 0 : 1.2)) { R.EAU[k] = Math.max(-1, q.y - R.H[k]); if (d < q.w) R.SENT[k] = 0; } else R.EAU[k] = Math.min(R.EAU[k], -1); }
}
// le vieux torrent, là où un nouveau sentier l'enjambe
function rouvrir(T, x, z) { for (const q of T.pts) { if (Math.hypot(q.x - x, q.z - z) > 26) continue; const B = q.w + 7; for (let b = Math.floor(q.z - B); b <= q.z + B; b++) for (let a = Math.floor(q.x - B); a <= q.x + B; a++) { const d = Math.hypot(a - q.x, b - q.z), k = b * R.N + a; if (d > B) continue; const y = q.y - 0.42 * smooth(q.w + 0.3, 0, d) + Math.max(0, d - q.w) * 0.3; if (y < R.H[k]) R.H[k] = lerp(R.H[k], y, smooth(B, q.w + 1, d)); if (d < q.w + 1.2) { R.EAU[k] = Math.max(R.EAU[k], q.y - R.H[k]); } } } }
const pont = (x, z, dx, dz, L, w, o = {}) => { const a = { x: x - dx * L / 2, z: z - dz * L / 2 }, c = { x: x + dx * L / 2, z: z + dz * L / 2 }; const k = M.inscrire({ t: 'pont', bois: !o.pierre, ...o, L, w, x: a.x, z: a.z, dx, dz, y0: R.sol(a.x, a.z) + 0.03, y1: R.sol(c.x, c.z) + 0.03 }); M.ponts.push(k); return k; };

// ── maisons : rangées le long des rues, façade sur rue. a : cap de la façade ; e : étages au-dessus du rez-de-chaussée
const coins = m => { const c = Math.cos(m.a), s = Math.sin(m.a); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const X = u * m.w / 2, Z = v * m.d / 2; return [m.x + X * c + Z * s, m.z - X * s + Z * c]; }); };
const separes = (A, B) => { const pa = coins(A), pb = coins(B); for (const a of [A.a, A.a + Math.PI / 2, B.a, B.a + Math.PI / 2]) { const c = Math.cos(a), s = Math.sin(a), f = L => { const v = L.map(p => p[0] * c - p[1] * s); return [Math.min(...v), Math.max(...v)]; }, [a0, a1] = f(pa), [b0, b1] = f(pb); if (a1 < b0 + 0.05 || b1 < a0 + 0.05) return true; } return false; };
const RESERVES = [];   // rectangles où l'on ne bâtit pas : [x0, z0, x1, z1]
function tient(m, marge = 0.25) {
  const c = Math.cos(m.a), s = Math.sin(m.a); let lo = 1e9, hi = -1e9;
  for (let v = -m.d / 2; v <= m.d / 2 + 0.01; v += m.d / 8) for (let u = -m.w / 2; u <= m.w / 2 + 0.01; u += m.w / 8) { const x = m.x + u * c + v * s, z = m.z - u * s + v * c; if (bordDur(x, z) > marge * -1 + 0.2 || x < 372 || x > 938 || z < 1230 || z > 1650) return false; if (R.sentier(x, z) > 0.55 && !pave(x, z) && bordDur(x, z) < -1.2) return false; if (Math.abs(x - P.xRiv(z)) < 13.2) return false; for (const r of RESERVES) if (x > r[0] && z > r[1] && x < r[2] && z < r[3]) return false; const h = R.sol(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  if (hi - lo > 6.5) return false; for (const o of maisons) if (Math.hypot(o.x - m.x, o.z - m.z) < (o.w + o.d + m.w + m.d) / 2 && !separes(o, m)) return false; m.bas = lo; m.hautSol = hi; return true;
}
function bati(m) { const c = Math.cos(m.a), s = Math.sin(m.a), f = m.d / 2 + 0.3; m.y = m.y ?? R.sol(m.x + s * f, m.z + c * f); maisons.push(m); M.murer({ x: m.x, z: m.z, a: m.a, hw: m.w / 2, hd: m.d / 2, h: 6 }); for (let v = -m.d / 2; v <= m.d / 2; v += 0.7) for (let u = -m.w / 2; u <= m.w / 2; u += 0.7) { const x = Math.round(m.x + u * c + v * s), z = Math.round(m.z - u * s + v * c); R.SENT[z * R.N + x] = 1; } return m; }
function border(r, rnd) {
  if (!r.g) return; const [neg, pos] = r.cote || [1, 1], pav = r.g === 'pav', vieux = r.g === 'vieux';
  for (const c of [-1, 1]) { if (!(c < 0 ? neg : pos)) continue; let s = 1 + rnd() * 2; while (s < r.len - 3) {
    const w = pav ? 9 + rnd() * 3 : vieux ? 6 + rnd() * 3.6 : 8 + rnd() * 5, d = pav ? 8 + rnd() * 1.6 : vieux ? 8 + rnd() * 2 : 9 + rnd() * 2, recul = pav ? 4 + rnd() * 2 : 0.45; let ok = null;
    for (const [fw, fd] of [[1, 1], [0.78, 1], [1, 0.72], [0.72, 0.72]]) { const W = w * fw, D = d * fd, q = r.pts2[Math.min(r.pts2.length - 1, Math.round(s + W / 2))], o = r.l / 2 + recul + D / 2, m = { x: q.x - q.dz * c * o, z: q.z + q.dx * c * o, a: Math.atan2(q.dz * c, -q.dx * c), w: W, d: D, g: r.g, rue: r.id }; if (tient(m)) { ok = m; break; } }
    if (!ok) { s += 1.2; continue; } ok.e = clamp(r.e + (rnd() < 0.36 ? 1 : 0) - (rnd() < 0.3 ? 1 : 0), pav ? 0 : 1, 3); if (pav) ok.e = rnd() < 0.55 ? 1 : 0; ok.v = rnd() * 1e6 | 0; ok.com = !!r.com && rnd() < 0.62 || (r.quai && rnd() < 0.18); bati(ok); s += ok.w + (pav ? 6 + rnd() * 8 : vieux ? (rnd() < 0.9 ? 0.02 : 2.5) : rnd() < 0.62 ? 0.02 : 3 + rnd() * 4);
  } }
}

export function construireVille() {
  const rnd = mulberry32(1887), axes = [];
  // terrain : sommet de la butte, places, stade, rues ; la rivière en dernier
  placer([BUTTE.x - 13, BUTTE.z - 13, BUTTE.x + 13, BUTTE.z + 13], null); { const S = STADE, u = S.R + S.l + 5, v = S.L / 2 + u; placer([S.x - u, S.z - v, S.x + u, S.z + v], null); placer(PARC, null); }
  placer([P.EGLISE.x - 13, P.EGLISE.z - 13, P.EGLISE.x + 15, P.EGLISE.z + 13], null); placer(MARCHE, 1, -0.045);
  for (const r of P.RUES) { if (r.quai) { r.pts = []; for (let z = r.z[0]; z <= r.z[1]; z += 14) r.pts.push([P.xRiv(z) + r.quai * 9.1, z]); } axes.push(paver(r)); }
  placer([P.EGLISE.x + 9, P.EGLISE.z - 8, P.EGLISE.x + 19, P.EGLISE.z + 8], 1);   // parvis
  { const S = STADE; autour(S.x - 50, S.x + 50, S.z - 92, S.z + 92, (a, b, k) => { const rr = Math.hypot(a - S.x, Math.max(0, Math.abs(b - S.z) - S.L / 2)); if (rr > S.R - 0.6 && rr < S.R + S.l + 0.6) R.SENT[k] = 1; }); }
  // jardin public : allées de terre
  { const cx = 733, cz = 1452; autour(PARC[0], PARC[2], PARC[1], PARC[3], (a, b, k) => { const e = Math.hypot((a - cx) / 1.2, b - cz), v = Math.max(smooth(1.6, 0.8, Math.abs(e - 14.5)), e > 14.5 ? Math.max(smooth(1.5, 0.7, Math.abs(a - cx)), smooth(1.5, 0.7, Math.abs(b - cz))) : 0); if (v > 0) { R.SENT[k] = Math.max(R.SENT[k], v); R.LAT[k] = 1.6; } }); }
  { const L = LACS.find(l => l.bassin); let m = 0; for (let a = 0; a < 12; a++) m += R.hauteurBrute(L.x + Math.cos(a / 2) * 14, L.z + Math.sin(a / 2) * 14) / 12; L.y = m - 0.12; autour(L.x - 36, L.x + 36, L.z - 30, L.z + 30, (a, b, k) => { const d = Math.hypot((a - L.x) / L.ax, (b - L.z) / L.az) / L.r; R.EAU[k] = -9; if (d < 1.15) { R.H[k] = m - 0.75 * smooth(1.05, 0.88, d); R.EAU[k] = d < 1.06 ? L.y - R.H[k] : -0.4; } }); }   // bassin du jardin public
  riviere();
  // sentiers : ils partent des rues, montent aux points hauts et rejoignent le vallon
  for (const p of P.PISTES_VILLE) { R.tailler({ ...p }, 40 + p.id.length); } riviere(1652, 1900); const nv = R.pistes.slice(-P.PISTES_VILLE.length);
  const croise = (p, T, L, o) => { let m = 4, b = null, t = null; for (const q of p.pts) for (const g of T.pts) { const d = Math.hypot(q.x - g.x, q.z - g.z); if (d < m) { m = d; b = q; t = g; } } if (!b) return; if (!T.large) rouvrir(T, b.x, b.z); pont(b.x, b.z, b.dx, b.dz, L, p.l + 0.9, o); };
  R.normales(); croise(nv.find(p => p.id === 'guet'), R.torrents[0], 12); croise(nv.find(p => p.id === 'bords'), R.torrents.at(-1), 19, { h: 0.5 });
  for (const b of P.PONTS_VILLE) { const x = P.xRiv(b.z), k = pont(x, b.z, 1, 0, b.L, b.w, { pierre: b.pierre, h: b.h, ville: 1 }); ponts.push(k); }
  for (const p of nv) for (const q of p.pts) q.y = R.hauteurBrute(q.x, q.z); nv.forEach(M.quadriller); axes.forEach(M.quadriller); R.normales();
  // ce que les nouveaux sentiers ont changé au bord du vallon : on libère leur passage et on repose le reste au sol
  for (const L of [M.arbres, M.buissons, M.rochers]) { for (const p of nv) for (let i = 0; i < p.pts.length; i++) if (p.pts[i].z < 1160) M.degager(L, p.pts[i].x, p.pts[i].z, p.l / 2 + 1.3); for (const o of L) if (o.z > 950) o.y = R.sol(o.x, o.z); }

  // ── bâtiments remarquables, puis les maisons, les plus en vue d'abord
  const S = STADE, u = S.R + S.l + 9; RESERVES.push([S.x - u, S.z - S.L / 2 - u, S.x + u, S.z + S.L / 2 + u], PARC, [BUTTE.x - 22, BUTTE.z - 22, BUTTE.x + 24, BUTTE.z + 22], [P.EGLISE.x - 13, P.EGLISE.z - 11, P.EGLISE.x + 17, P.EGLISE.z + 11]);
  const special = (o, f) => { const m = { e: 1, v: 7, ...o }; tient(m, 9); bati(m); f?.(m); return m; };
  special({ x: P.MAIRIE.x, z: P.MAIRIE.z, a: 0, w: 15, d: 9, e: 2, g: 'mairie' }); special({ x: P.ECOLE.x, z: P.ECOLE.z, a: 0, w: 26, d: 9.5, e: 1, g: 'ecole' });
  { const E = P.EGLISE; const y = R.sol(E.x, E.z), a = E.a, s = E.s, c = (dz, w, d) => M.murer({ x: E.x + Math.sin(a) * dz, z: E.z + Math.cos(a) * dz, a, hw: w / 2, hd: d / 2, h: 9 }); E.y = y; c(0, 5.6 * s, 8.2 * s); c((4 + 0.7) * s, 3 * s, 3 * s); }
  { const H = P.HALLE, m = { x: H.x, z: H.z }; H.y = R.sol(H.x, H.z); for (let i = 0; i < 4; i++) for (const s of [-1, 1]) M.poser({ x: H.x + s * (H.l / 2 - 0.4), z: H.z + (i / 3 - 0.5) * (H.p - 0.8), r: 0.24, t: 'mur' }); void m; }
  M.poser({ x: P.KIOSQUE.x, z: P.KIOSQUE.z, r: P.KIOSQUE.r, t: 'mur' }); M.murer({ x: STADE.x - 50.5, z: STADE.z, a: 0, hw: 2.4, hd: 20, h: 2 });   // kiosque à musique, tribune
  M.poser({ x: P.FONTAINE.x, z: P.FONTAINE.z, r: P.FONTAINE.r + 0.3, t: 'mur' });
  const ordre = ['pont', 'grande', 'grande2', 'avenue', 'quaio', 'quaie']; for (const r of [...rues].sort((a, b) => (ordre.indexOf(a.id) + 99) % 99 - (ordre.indexOf(b.id) + 99) % 99)) border(r, rnd);
  // la place : quatre rangs de façades autour
  // château : tour ronde, enceinte ouverte au sud-est
  { const X = BUTTE.x, Z = BUTTE.z, y = R.sol(X, Z); M.poser({ x: X - 4, z: Z - 4, r: 5.1, t: 'mur' }); for (let i = 0; i < 20; i++) { const a = i / 20 * 6.2832, x = X + Math.cos(a) * 16, z = Z + Math.sin(a) * 16; if (a > 0.12 && a < 0.98) continue; const w = { x, z, a: Math.PI / 2 - a, w: 5.2, d: 1.1, y: R.sol(x, z) }; M.murer({ x, z, a: w.a, hw: 2.6, hd: 0.55, h: 4 }); (BUTTE.murs ||= []).push(w); } BUTTE.y = y; }
  // parapets des quais, ouverts aux ponts et aux deux bouts
  for (const c of [-1, 1]) { let deb = null; const f = z => ({ x: P.xRiv(z) + c * 6.1, z }); for (let z = QUAIS.z0; z <= QUAIS.z1; z += 1) { const trou = P.PONTS_VILLE.some(b => Math.abs(z - b.z) < b.w / 2 + 0.2); if (!trou && deb === null) deb = z; if (deb !== null && (trou || z - deb >= 8 || z >= QUAIS.z1)) { const fin = trou ? z - 1 : z, a = f(deb), b = f(fin), L = Math.hypot(b.x - a.x, b.z - a.z); if (L > 0.5) { const m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, a: Math.atan2(b.x - a.x, b.z - a.z), hw: 0.2, hd: L / 2 + 0.05, h: 0.85 }; M.murer(m); (QUAIS.murs ||= []).push({ ...m, L, c, y: P.eauRiv(m.z) + QUAIS.haut, eau: P.eauRiv(m.z) }); } deb = trou ? null : fin; } } }
  // garde-corps des ponts de la ville
  for (const k of ponts) for (const s of [-1, 1]) M.murer({ x: k.x + k.L / 2, z: k.z + s * (k.w / 2 - 0.12), a: 0, hw: 6.4, hd: 0.14, h: 0.9 });
  // le grand escalier : une marche tous les 45 cm, tant que ça monte
  { const r = rues.find(r => r.marches), Q = r.pts2; for (let s = 1; s < r.len - 1; s += 0.46) { const i = s | 0, a = Q[i], b = Q[i + 1], t = s - i, x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t); marches.push({ x, z, y: Math.max(R.sol(x, z), R.sol(x - a.dz * 1.5, z + a.dx * 1.5), R.sol(x + a.dz * 1.5, z - a.dx * 1.5)), a: Math.atan2(a.dx, a.dz) }); } }
  // réverbères et bancs
  const lampe = (x, z) => { if (reverberes.some(l => Math.hypot(l.x - x, l.z - z) < 9) || M.mursPres(x, z).some(o => M.dansMur(o, x, z) < 0.25)) return; reverberes.push({ x, z, y: R.sol(x, z) }); M.poser({ x, z, r: 0.12, t: 'mur' }); };
  for (const r of rues) { if (r.l < 3) continue; for (let s = 7, k = 0; s < r.len - 4; s += r.l > 5 ? 21 : 26, k++) { const q = r.pts2[s | 0], c = (r.quai ? r.quai : k % 2 ? 1 : -1) * (r.l / 2 - 0.45) * (r.quai ? 1 : 1); lampe(q.x - q.dz * c, q.z + q.dx * c); } } for (const [x, z] of [[524, 1380], [562, 1421], [524, 1421], [562, 1381], [733, 1434], [733, 1470], [712, 1452], [754, 1452], [451, 1400]]) lampe(x, z);
  R.eclairer(reverberes.map(l => [l.x, l.z, 11])); R.eclairer(maisons.filter(m => m.com || m.v % 3 === 0).map(m => [m.x + Math.sin(m.a) * (m.d / 2 + 1.5), m.z + Math.cos(m.a) * (m.d / 2 + 1.5), 6]));
  for (const [x, z, a] of [[526, 1407, 1.6], [533, 1419, 3.1], [540, 1406, -1.2], [721, 1440, 0.8], [745, 1440, -0.8], [721, 1464, 2.4], [745, 1464, -2.4], [457, 1391, -1], ...[1300, 1372, 1436, 1470, 1530, 1600].map(z => [P.xRiv(z) + 7, z, Math.PI / 2]), ...[1340, 1450, 1512, 1590].map(z => [P.xRiv(z) - 7, z, -Math.PI / 2])]) { bancs.push({ x, z, a, y: R.sol(x, z) }); M.poser({ x, z, r: 0.5, t: 'mur' }); }
  // étals du marché
  for (const [x, z, a, v] of [[549, 1388, Math.PI / 2, 0], [549, 1393, -Math.PI / 2, 1], [549, 1398, Math.PI / 2, 2], [537, 1386, 0.6, 3], [559, 1412, -1.9, 1]]) { etals.push({ x, z, a, v, y: R.sol(x, z) }); M.murer({ x, z, a, hw: 1.4, hd: 0.55, h: 1 }); }

  // ── arbres d'ornement et campagne
  const arbre = (x, z, v, s) => { const o = { x, z, y: R.sol(x, z), s, a: rnd() * 6.283, v, r: (v === 6 ? 0.24 : 0.36) * s, t: 'arbre' }; M.arbres.push(o); M.poser(o); return o; }, libre = (x, z, m) => !M.mursPres(x, z).some(o => M.dansMur(o, x, z) < m) && bordDur(x, z) < -m && R.sentier(x, z) < 0.2 && R.eau(x, z) < -0.3;
  { const r = rues.find(r => r.arbres), rang = []; for (let s = 10; s < r.len - 6; s += 12) for (const c of [-1, 1]) { const q = r.pts2[s | 0]; rang.push([q.x - q.dz * c * 4.5, q.z + q.dx * c * 4.5]); } for (const [x, z] of rang) if (!P.RUES.some(o => o !== r && !o.quai && o.pts2 && o.pts2.some(q => Math.hypot(q.x - x, q.z - z) < o.l / 2 + 1))) arbre(x, z, 7, 0.62 + rnd() * 0.12); }
  for (let z = 1284; z < 1625; z += 17) if (!P.PONTS_VILLE.some(b => Math.abs(b.z - z) < 7)) arbre(P.xRiv(z) + 7.4, z, 7, 0.6 + rnd() * 0.14);
  for (const [x, z] of [[526, 1385], [526, 1420], [561, 1418]]) arbre(x, z, 7, 0.7);
  for (let k = 0; k < 70; k++) { const x = lerp(PARC[0] + 2, PARC[2] - 2, rnd()), z = lerp(PARC[1] + 3, PARC[3] - 2, rnd()); if (R.sentier(x, z) < 0.1 && R.eau(x, z) < -0.35 && Math.hypot((x - 733) / 1.2, z - 1452) > 17 && Math.hypot(x - P.KIOSQUE.x, z - P.KIOSQUE.z) > 7 && ![...M.voisins(x, z, 6)].some(o => o.t === 'arbre' && Math.hypot(o.x - x, o.z - z) < 5.4)) arbre(x, z, rnd() < 0.7 ? 7 : 6, 0.75 + rnd() * 0.35); }
  const S0 = STADE, dansStade = (x, z, m) => Math.abs(x - S0.x) < S0.R + S0.l + m && Math.abs(z - S0.z) < S0.L / 2 + S0.R + S0.l + m, bourg = (x, z, m = 0) => x > 380 - m && x < 850 + m && z > 1262 - m && z < 1640 + m;
  // vignes : des rangs dans le sens de la pente, sur le coteau du couchant
  const vigne = (x, z) => x > 236 && x < 352 && z > 1480 && z < 1606 && noise(x * 0.02, z * 0.02) > -0.4; for (let z = 1484; z < 1606; z += 4.2) for (let x = 238; x < 352; x += 1.9) if (vigne(x, z) && !M.proche(x, z, 4) && R.pente(x, z) < 0.6 && (z / 38 | 0) !== ((z + 4.2) / 38 | 0) === false) { const o = { x, z, y: R.sol(x, z), s: 0.52 + rnd() * 0.1, a: rnd() * 6.28, v: 1, t: 'buisson', vigne: 1 }; M.buissons.push(o); M.poser(o); }
  for (const b of P.BELVEDERES_VILLE) { let X = b.x, Z = b.z, m = R.sol(X, Z); if (!b.tour) for (let dz = -22; dz <= 22; dz += 2) for (let dx = -22; dx <= 22; dx += 2) { const h = R.sol(b.x + dx, b.z + dz); if (h > m) { m = h; X = b.x + dx; Z = b.z + dz; } } M.belvederes.push({ ...b, x: X, z: Z, y: m }); if (b.chapelle) { P.BELVEDERES_VILLE.chapelle = { x: X + 5, z: Z - 5, y: R.sol(X + 5, Z - 5), a: 2.3 }; M.murer({ x: X + 5, z: Z - 5, a: 2.3, hw: 2.3, hd: 3.2, h: 4 }); } if (!b.tour) { M.cairns.push({ x: X, z: Z }); M.poser({ x: X, z: Z, r: 0.5, t: 'cairn' }); } }
  const presBel = (x, z) => M.belvederes.some(b => Math.hypot(b.x - x, b.z - z) < 13 || b.id === 'chapelle' && Math.hypot(b.x - x, b.z - z) < 46 && x - b.x > Math.abs(z - b.z) * 1.1 - 6);
  const pas = 4.7; for (let j = 0; j < (R.PROF - 1147) / pas; j++) for (let i = 0; i < R.TAILLE / pas; i++) {
    const x = (i + rnd() * 0.95) * pas, z = 1147 + (j + rnd() * 0.95) * pas, a = rnd(), b = rnd(), c = rnd(), s0 = rnd(); if (x < 5 || x > R.TAILLE - 5 || z > R.PROF - 5) continue; const h = R.sol(x, z); if (R.pente(x, z) > 1.05 || dansStade(x, z, 5) || presBel(x, z) || vigne(x, z)) continue;
    const ville = bourg(x, z), pre = smooth(0.4, 0.75, z > 1640 && x > 470 && x < 860 && z < 1840 ? 1 : 0), riv0 = Math.abs(x - P.xRiv(z)), loin = Math.max(smooth(380, 330, x), smooth(935, 985, x), smooth(1262, 1225, z), smooth(1800, 1870, z)); let d = smooth(0, 0.16, fbm(x * 0.0095 + 9, z * 0.0095, 3) + 0.05 + loin * 0.05) * 0.6 * loin + 0.02; if (ville) d = 0.17; else if (pre) d = 0.012; if (!ville && riv0 < 16 && z > 1650) d = 0.3;
    if (a > d || !libre(x, z, ville ? 2.4 : 1) || M.hSaut(x, z) > 0) continue; const q = M.proche(x, z, 9); if (q && !q.p.rue && q.d < q.p.l / 2 + 1.5) continue; if (ville && [...M.voisins(x, z, 6)].some(o => o.t === 'arbre' && Math.hypot(o.x - x, o.z - z) < 6)) continue;
    const feu = smooth(80, 26, h + noise(x * 0.03, z * 0.03) * 30) * 0.85; arbre(x, z, ville || c < feu ? (b < 0.42 ? 6 : 7) : b < 0.12 ? 5 : b * 4 | 0, lerp(0.72, 1.25, s0) * (ville ? 0.72 : 1));
  }
  for (const a of M.arbres) { if (a.z < 1140) continue; const f = bourg(a.x, a.z, 4) ? 0.2 : 0.42; for (let j = Math.max(P.NORD + 1, a.z - 6 | 0); j < Math.min(R.NH, a.z + 7); j++) for (let i = Math.max(0, a.x - 6 | 0); i < Math.min(R.N, a.x + 7); i++) { const d = Math.hypot(i - a.x, j - a.z) / 6; if (d < 1 && (a.z >= 1147 || j > P.NORD)) { const k = j * R.N + i; R.BOIS[k] = Math.min(1, R.BOIS[k] + (1 - d) * f); } } }
  for (let j = P.NORD + 1; j < P.NORD + 34; j++) for (let i = 0; i < R.N; i++) { const k = j * R.N + i, b = R.BOIS[(2 * P.NORD - j) * R.N + i] * smooth(P.NORD + 34, P.NORD, j + noise(i * 0.05, 3) * 9); if (b > R.BOIS[k] && !bourg(i, j, 4)) R.BOIS[k] = b; }   // le sous-bois du vallon s'efface en douceur
  for (let k = 0, n = 0; k < 9000 && n < 700; k++) { const x = 8 + rnd() * (R.TAILLE - 16), z = 1150 + rnd() * (R.PROF - 1158), a = rnd(), s = 0.6 + rnd() * 0.7; if (a > smooth(0.05, 0.4, fbm(x * 0.021 + 40, z * 0.021, 3)) * (bourg(x, z) ? 0.6 : 1) || !libre(x, z, 1.6) || dansStade(x, z, 3) || presBel(x, z) || vigne(x, z) || R.pente(x, z) > 0.95) continue; const q = M.proche(x, z, 9); if (q && !q.p.rue && q.d < q.p.l / 2 + 1.4) continue; const o = { x, z, y: R.sol(x, z), s, a: rnd() * 6.28, v: 1, t: 'buisson' }; M.buissons.push(o); M.poser(o); n++; }
  for (let k = 0; k < 6000; k++) { const x = 8 + rnd() * (R.TAILLE - 16), z = 1150 + rnd() * (R.PROF - 1158), a = rnd(), s = 0.4 + Math.pow(rnd(), 2.4) * 2; if (a > 0.012 + smooth(0.5, 1, R.pente(x, z)) * 0.4 || bourg(x, z, 10) || !libre(x, z, 1.5) || dansStade(x, z, 6) || presBel(x, z)) continue; const q = M.proche(x, z, 12); if (q && q.d < q.p.l / 2 + 0.5 + s * 0.9) continue; const o = { x, z, y: R.sol(x, z), s, a: rnd() * 6.283, v: rnd() * 6 | 0, r: 0.85 * s, t: 'roc', h: 0.75 * s }; M.rochers.push(o); M.poser(o); }
  // bottes de foin dans les prés du sud
  for (let k = 0; k < 90 && bottes.length < 16; k++) { const x = 480 + rnd() * 360, z = 1672 + rnd() * 130; if (!libre(x, z, 2) || R.pente(x, z) > 0.16 || Math.abs(x - P.xRiv(z)) < 24 || M.proche(x, z, 6) || bottes.some(b => Math.hypot(b.x - x, b.z - z) < 14)) continue; bottes.push({ x, z, a: rnd() * 3.14, y: R.sol(x, z) }); M.poser({ x, z, r: 0.95, t: 'mur' }); }
  for (const p of nv) for (let s = 6; s < p.len - 6; s += 2.4 + rnd() * 5) { const c = M.surPiste(p, s, (rnd() < 0.5 ? -1 : 1) * (p.l / 2 + 0.2 + rnd() * 0.9)); M.cailloux.push({ x: c.x, z: c.z, s: 0.06 + Math.pow(rnd(), 3) * 0.2, a: rnd() * 6.28, v: rnd() * 6 | 0 }); }
  // points hauts
  R.liberer();
}
export const enVille = (x, z) => x > 372 && x < 940 && z > 1240 && z < 1650;
