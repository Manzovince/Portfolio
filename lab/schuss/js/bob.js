// La Couleuvre : piste de bobsleigh du vallon ouest. Tracé, terrain, et physique de la gouttière de glace. Sans dépendance graphique (modèles : gouttiere.js)
// La piste est un ouvrage posé sur le relief : sa surface est calculée (coupe en U), pas lue dans la grille de 2 m.
import { lerp, clamp, smooth, damp } from './util.js?v=22';
import * as R from './relief.js?v=22';
const PI = Math.PI, RAD = PI / 180, G = 9.81;
// tracé en tortue : [longueur, virage en degrés (positif : à gauche en descendant), nom]
const DEP = { x: 208, z: 496, cap: 0 };
const TRACE = [[52, 0], [46, -52, 'La Mise en jambes'], [16, 0], [64, 100, 'Le Hibou'], [34, 0], [74, -126, 'L’Enclume'], [36, 0], [80, 138, 'Le Grand Lacet'], [46, 0], [46, -66, 'La Chicane'], [10, 0], [44, 66, 'La Riposte'], [16, 0], [76, -128, 'Le Chaudron'], [50, 0], [84, 144, 'La Couleuvre'], [44, 0], [62, -84, 'Le Dernier Œil'], [30, 0], [64, 8]];
export const FOND = 0.75, RAY = 2.6, FREIN = 66;   // demi-largeur du fond plat, rayon des parois, longueur du freinage
export const P = [], VIRAGES = [];   // un point par mètre : {x, z, y, cap, dx, dz, k (courbure), p (pente), g, d (bord gauche et droit, en mètres le long de la coupe)}
export const LONG = TRACE.reduce((a, t) => a + t[0], 0), ARRIVEE = LONG - FREIN - 6, PORTE0 = 16;
{ let { x, z, cap } = DEP; for (const [L, a, nom] of TRACE) { if (Math.abs(a) > 30) VIRAGES.push({ s: P.length, L, a, nom }); const e = Math.min(16, L / 3), km = a * RAD / (L - e); for (let i = 0; i < L; i++) { const t = i + 0.5, k = a ? km * smooth(0, 1, clamp(Math.min(t, L - t) / e)) : 0; P.push({ x, z, cap, k, dx: Math.sin(cap), dz: Math.cos(cap) }); cap += k; x += Math.sin(cap - k / 2); z += Math.cos(cap - k / 2); } } }
const moy = (f, r) => P.map((_, i) => { let s = 0, w = 0; for (let j = -r; j <= r; j++) { const q = P[clamp(i + j, 0, P.length - 1)], g = r + 1 - Math.abs(j); s += f(q) * g; w += g; } return s / w; });
const plis = phi => FOND + RAY * phi * RAD;
{ const D = moy(q => Math.max(0, q.k), 9), g = moy(q => Math.max(0, -q.k), 9); P.forEach((q, i) => { q.d = lerp(plis(48), plis(86), smooth(0.003, 0.02, D[i])); q.g = lerp(plis(48), plis(86), smooth(0.003, 0.02, g[i])); }); }
// coupe : position u le long de la paroi → écart horizontal, hauteur, inclinaison
export function coupe(u) { const a = Math.max(0, Math.abs(u) - FOND) / RAY, s = Math.sign(u); return { x: s * (Math.min(Math.abs(u), FOND) + RAY * Math.sin(a)), y: RAY * (1 - Math.cos(a)), a: a * s }; }
export function en(s) { const f = clamp(s, 0, P.length - 1.001), i = f | 0, t = f - i, a = P[i], b = P[i + 1], o = {}; for (const c of ['x', 'y', 'z', 'k', 'p', 'd', 'g', 'cap']) o[c] = lerp(a[c], b[c], t); o.dx = Math.sin(o.cap); o.dz = Math.cos(o.cap); return o; }
let BX = null; export function situer(x, z) { BX ??= [Math.min(...P.map(q => q.x)) - 14, Math.max(...P.map(q => q.x)) + 14, Math.min(...P.map(q => q.z)) - 14, Math.max(...P.map(q => q.z)) + 14]; if (x < BX[0] || x > BX[1] || z < BX[2] || z > BX[3]) return null; let m = 1e9, b = 0; for (let i = 0; i < P.length; i++) { const d = (P[i].x - x) ** 2 + (P[i].z - z) ** 2; if (d < m) { m = d; b = i; } } const q = P[b], ex = x - q.x, ez = z - q.z; return { s: b, fin: b > P.length - 7, l: -ex * q.dz + ez * q.dx, t: ex * q.dx + ez * q.dz, d: Math.sqrt(m), q }; }

export const BOB = { id: 'bob', nom: 'La Couleuvre', c: 'glace', l: 7, libre: true, ice: true };
export const CABANE = { x: 0, y: 0, z: 0, a: 0 }, CAMION = { x: 0, y: 0, z: 0, a: 0 }, NAVETTE = { x: 0, y: 0, z: 0, a: 0 };
export function tracerBob({ arbres, rochers, retirer, poser }) {
  const { H, DAME, N, PAS } = R, H0 = H.slice(), n = P.length;
  let y = P.map(q => R.hauteurBrute(q.x, q.z)); const lis = r => { y = y.map((_, i) => { let s = 0, w = 0; for (let k = -r; k <= r; k += 2) { const g = r + 1 - Math.abs(k); s += y[clamp(i + k, 0, n - 1)] * g; w += g; } return s / w; }); };
  // pente : celle du vallon, entre 9 et 25 %, sans à-coup ; le freinage est presque plat
  const y0 = y[0], fin = n - FREIN; lis(60); lis(40); y[0] = y0 + 1; for (let i = 1; i < n; i++) y[i] = i > fin ? y[i - 1] - 0.012 : clamp(y[i], y[i - 1] - 0.25, y[i - 1] - 0.09); lis(16); { for (let i = 0; i < 34; i++) y[i] = y[34] + (34 - i) * 0.045; const v = y.slice(); for (let i = 26; i < 44; i++) { let t = 0; for (let k = -5; k <= 5; k++) t += v[i + k]; y[i] = t / 11; } }   // départ presque plat : l'élan compte
  P.forEach((q, i) => { q.y = y[i]; q.p = (y[Math.max(0, i - 1)] - y[Math.min(n - 1, i + 1)]) / (i && i < n - 1 ? 2 : 1); });
  { const v = moy(q => smooth(3, 4.5, q.y - R.hauteurBrute(q.x, q.z)), 5); P.forEach((q, i) => { q.viaduc = i > n - 30 ? 0 : v[i]; }); }   // au-dessus d'un creux, la piste passe sur un viaduc de bois
  const T = 24, vus = new Map(); P.forEach((q, i) => { for (let b = Math.floor((q.z - T) / PAS); b <= (q.z + T) / PAS; b++) for (let a = Math.max(0, Math.floor((q.x - T) / PAS)); a <= (q.x + T) / PAS; a++) { const k = b * N + a, d = Math.hypot(a * PAS - q.x, b * PAS - q.z), v = vus.get(k); if (d < T && (!v || d < v[0])) vus.set(k, [d, i]); } });
  for (const [k, [d, i]] of vus) { const c = P[i].y - 0.2, e = Math.abs(H0[k] - c); const creux = c - H0[k] > 0 ? P[i].viaduc : 0; H[k] = lerp(H0[k], c, smooth(clamp(6 + e * 1.7, 10, T), 5.6, d) * (1 - creux) * (1 - Math.min(1, DAME[k]))); }
  // au bout, un replat damé où l'on finit de glisser
  { const q = P[n - 1], cx = q.x + q.dx * 13, cz = q.z + q.dz * 13; for (let b = Math.floor((cz - 40) / PAS); b <= (cz + 40) / PAS; b++) for (let a = Math.floor((cx - 40) / PAS); a <= (cx + 40) / PAS; a++) { const k = b * N + a, d = Math.hypot(a * PAS - cx, b * PAS - cz), pt = vus.get(k); if (pt && pt[0] < 6 && pt[1] < n - 3) continue; H[k] = lerp(H[k], q.y - 0.2, smooth(34, 17, d)); const g = smooth(19, 15, d); if (g > DAME[k]) { DAME[k] = g; R.LAT[k] = 50; } }
    const lat = (l, t) => ({ x: cx + q.dx * t - q.dz * l, z: cz + q.dz * t + q.dx * l }); Object.assign(CAMION, lat(-9, 2), { a: q.cap + 0.5 }); Object.assign(NAVETTE, lat(9, 5), { a: q.cap - 0.6 }); }
  { const q = P[2]; Object.assign(CABANE, { x: q.x - q.dz * 8.4, z: q.z + q.dx * 8.4, a: q.cap + PI / 2 }); }
  R.normales(); for (const o of [CAMION, NAVETTE, CABANE]) o.y = R.sol(o.x, o.z);
  const pts = P.filter((_, i) => i % 4 === 0).map((q, i) => ({ x: q.x, z: q.z, y: q.y, dx: q.dx, dz: q.dz, s: i * 4, w: 3.5 })); R.pistes.push({ ...BOB, pts, len: (pts.length - 1) * 4 });
  const c = P[n - 1], gene = o => { const m = (o.r || 0) + 0.5, p = situer(o.x, o.z); return p && p.d < 6.5 + m || Math.hypot(o.x - c.x - c.dx * 13, o.z - c.z - c.dz * 13) < 21 + m || Math.hypot(o.x - CABANE.x, o.z - CABANE.z) < 7 + m || Math.hypot(o.x - P[0].x, o.z - P[0].z + 8) < 13 + m; };
  for (const L of [arbres, rochers]) { let j = 0; for (const o of L) { if (o.x < 420 && o.z > 440 && o.z < 1260) { if (gene(o)) { retirer(o); continue; } o.y = R.sol(o.x, o.z); } L[j++] = o; } L.length = j; }
  // les parois arrêtent les skieurs qui arrivent de côté
  for (let i = 3; i < n - 2; i++) for (const s of [-1, 1]) { const q = P[i], b = coupe(s < 0 ? q.g : q.d), l = s * (Math.abs(b.x) + 0.35); poser({ x: q.x - q.dz * l, z: q.z + q.dx * l, r: 0.5, t: 'mur', y: q.y - 0.4, h: b.y + 0.5 }); }
  for (let i = 0; i < n; i += 7) if (P[i].viaduc > 0.4) for (const s of [-1, 1]) { const q = P[i], l = s * 2.7; poser({ x: q.x - q.dz * l, z: q.z + q.dx * l, r: 0.4, t: 'mur', h: q.y - R.sol(q.x, q.z) }); }   // chevalets
  const mur = (o, u, v, r, h) => poser({ x: o.x + Math.cos(o.a) * u + Math.sin(o.a) * v, z: o.z - Math.sin(o.a) * u + Math.cos(o.a) * v, r, t: 'mur', h, y: o.y }); for (const u of [-1.6, 0, 1.6]) for (const v of [-1, 0.8]) mur(CABANE, u, v, 1.1, 5); for (const o of [CAMION, NAVETTE]) for (const v of [-1.7, 0, 1.7]) mur(o, 0, v, 1.1, 2.4);
}

// ── la glisse : s le long de la piste, u le long de la paroi. Le virage plaque contre le mur, le poids ramène au fond, on dirige entre les deux
// air : frein de l'air ; dir : vivacité ; pousse : élan au départ
export const REGL = { bobsleigh: { air: 0.0021, dir: 5.2, pousse: 1 }, lugecourse: { air: 0.00218, dir: 5.8, pousse: 0.9 }, lugebois: { air: 0.0027, dir: 5.4, pousse: 0.95 }, lugebob: { air: 0.0029, dir: 6.2, pousse: 0.95 } };
export function entrer(S, s = 0, v = 0, u = 0) { Object.assign(S, { bob: { s, u, w: 0, v, tape: 0, chute: 0, choc: 0 }, etat: 'sol', arret: v < 0.1, frein: 0, schuss: 0, fl: 0, sw: false, lacet: 0, salto: 0, grab: null, plane: null, rail: null, pousse: false, derape: 0, hors: 0, combo: [] }); poserSur(S); }
function poserSur(S) { const B = S.bob, q = en(B.s), c = coupe(B.u), l = c.x, sa = Math.sin(c.a), ca = Math.cos(c.a), nl = 1 / Math.hypot(1, q.p); S.x = q.x - q.dz * l; S.z = q.z + q.dx * l; S.y = q.y + c.y;
  S.n.x = q.dx * q.p * nl * ca + q.dz * sa; S.n.y = nl * ca; S.n.z = q.dz * q.p * nl * ca - q.dx * sa; const b = Math.atan2(B.w * ca, Math.max(4, B.v)); S.cap = Math.atan2(Math.sin(q.cap - b), Math.cos(q.cap - b)); S.vx = q.dx * B.v - q.dz * B.w * ca; S.vz = q.dz * B.v + q.dx * B.w * ca; S.vy = -B.v * q.p + B.w * Math.abs(sa) * Math.sign(B.u || 1); }
// rend true quand on sort de la piste, en bas
export function glisser(S, dt, I) {
  const B = S.bob, q = en(B.s), m = REGL[S.mat.geo] || REGL.bobsleigh, ch = S.etat === 'chute', ix = ch ? 0 : clamp(I.x || 0, -1, 1), iy = ch ? 0 : clamp(I.y || 0, -1, 1); S.carre = damp(S.carre, ix, 11, dt); const st = S.carre; B.tape = Math.max(0, B.tape - dt); B.choc = Math.max(0, B.choc - dt); S.pousse = false;
  if (S.arret) { if (iy > 0.2 || I.coup || I.tape) { S.arret = false; S.emit('elan'); } else { B.v = 0; return false; } }
  const elan = B.s < 44; if (elan && !ch) { if ((I.coup || I.tape) && B.tape < 0.05) { B.tape = 0.22; S.emit('coup'); } const f = (iy > 0.2 ? 1.3 : 0.4) + (B.tape > 0 ? 8.5 : 0); if (B.v < 9.6) B.v += f * m.pousse * dt; S.pousse = B.v < 9.6 && B.s < 38; }
  const c = coupe(B.u), sa = Math.sin(c.a), ca = Math.cos(c.a), N = Math.max(0, G * ca + B.v * B.v * q.k * sa), frein = B.s > ARRIVEE + 8 ? 1 : 0;
  B.w += (-G * sa + B.v * B.v * q.k * ca + st * m.dir * Math.min(1, B.v / 6) - 1.25 * B.w) * dt;
  B.v += (G * q.p - 0.0095 * N - m.air * B.v * B.v - Math.abs(st) * 0.9 - G * B.w * sa / Math.max(5, B.v)) * dt; if (frein) B.v = damp(B.v, 5, 1.05, dt); S.frein = damp(S.frein, frein * smooth(5, 9, B.v), 6, dt); if (ch) { B.v = damp(B.v, 4.5, 1.9, dt); B.u = damp(B.u, 0, 2.5, dt); B.w *= Math.exp(-4 * dt); } B.v = Math.max(1.5, B.v);
  B.u += B.w * dt; const cote = Math.sign(B.u), bord = (cote < 0 ? q.g : q.d) - 0.38, haut = bord > plis(62), e = Math.abs(B.u) - bord;
  // près du bord d'un virage, une lèvre repousse ; dépassée trop vite, on verse. En ligne droite, on tape seulement
  if (haut && e > -1) { B.w -= cote * (e + 1) * 26 * dt; B.v -= (e + 1) * 3.4 * dt; }
  if (e > 0) { const w = B.w * cote; B.u = cote * bord; if (w > 0) { if (haut && w > 2.9 && !ch) S.tomber('bob'); else if (B.choc <= 0 && w > 0.5) { B.choc = 0.35; B.v *= 1 - Math.min(0.1, 0.014 + w * 0.014); S.emit('touche', { v: w }); } B.w = -cote * w * 0.32; } }
  B.s += B.v / (1 + q.k * c.x) * dt; S.derape = Math.abs(st) * 0.5; S.roulis = damp(S.roulis, st * 0.35, 9, dt); S.g = N / G; S.fl = damp(S.fl, clamp(N / G / 6), 6, dt); if (B.s >= P.length - 2) { B.s = P.length - 1.01; poserSur(S); return true; } poserSur(S); return false;
}
// robot de réglage : k dose l'anticipation ; 0 ne touche à rien
export function piloteBob(S, k = 1) { const B = S.bob; if (!B) return { x: 0, y: 0 }; const a = en(B.s + B.v * 0.45), but = Math.atan(B.v * B.v * a.k / G) * RAY * 0.45, u = clamp((but - B.u) * 0.5 * k - B.w * 0.3 * k, -1, 1); return { x: k ? (Math.abs(u) < 0.06 ? 0 : u) : 0, y: 1, coup: B.s < 44 && B.tape <= 0 }; }
