// Géométrie des rivières : à partir des sections de domaine.js, un point tous les mètres avec le lit, la largeur, le passage, le décor ; et les blocs. Sans affichage.
import { clamp, lerp, smooth, mulberry32, noise, spline } from './util.js?v=14';
import { RIVIERES, LACS } from './domaine.js?v=14';
export const DEC = ['a', 'f', 'g', 'p', 's'];   // alpin, forêt, gorge, prairie, dalles
export const COURS = {}, BLOCS = [], ARRETS = [], REPERES = {}, TRONCS = [];
const PENTE = { calme: 0.007, rapide: 0.035, chicane: 0.035, seuil: 0.008, marches: 0.01, chute: 0.008, toboggan: 0.16, vagues: 0.028, ile: 0.022, tresses: 0.014, arbre: 0.012, anse: 0.014, plage: 0.009, gradins: 0.01, passes: 0.008 };
const LARG = { calme: 1.12, rapide: 1, chicane: 1.12, seuil: 1.05, marches: 1, chute: 0.82, toboggan: 0.62, vagues: 0.8, ile: 1.75, tresses: 2.7, arbre: 1.05, anse: 1, plage: 1.15, gradins: 0.92, passes: 1.7 };
const flou = (A, r) => { const n = A.length, B = new Float32Array(n); let s = 0; for (let i = -r; i <= r; i++) s += A[clamp(i, 0, n - 1)]; for (let i = 0; i < n; i++) { B[i] = s / (2 * r + 1); s += A[Math.min(n - 1, i + r + 1)] - A[Math.max(0, i - r)]; } return B; };
const lac = id => LACS.find(l => l.id === id);
export function construireCours() {
  if (COURS.laiteuse) return COURS;
  RIVIERES.forEach((R, ir) => {
    const r = mulberry32(ir * 131 + 17), [am, lo] = R.meandre, base = spline(R.pts, 3), T = base.len;
    // méandres ajoutés au tracé, nuls près des extrémités
    const P = []; for (let i = 0; i < base.length; i += 4) { const q = base[i], f = smooth(18, 60, q.s) * smooth(18, 60, T - q.s), o = Math.sin(q.s / lo * 6.283 + ir) * am * f + noise(q.s * 0.017, ir * 9) * am * f; P.push([q.x - q.dz * o, q.z + q.dx * o]); } P.push(R.pts[R.pts.length - 1]);
    const pts = spline(P, 1), n = pts.length, S = R.S, tot = S.reduce((a, s) => a + s[1], 0), k = (n - 1) / tot;
    const pe = new Float32Array(n), la = new Float32Array(n).fill(1), g1 = new Float32Array(n), d1 = new Float32Array(n), trou = new Float32Array(n), lisse = new Float32Array(n), ile = new Float32Array(n), tre = new Float32Array(n), plG = new Float32Array(n), plD = new Float32Array(n), seuils = [], dec = DEC.map(() => new Float32Array(n)), noeuds = [[0, 0]];
    const C = { ...R, R, ir, n, len: pts.len, sections: [], seuils }; let s = 0, d = 0, chute = 0, vd = 1;
    const deniv = (s0, dy, L, v, o = {}) => { seuils.push({ s: s0, dy, L, v, ...o }); chute += dy; };
    for (const [t, L0, o = {}] of S) {
      const L = L0 * k, a = Math.round(s), b = Math.min(n, Math.round(s + L)), c = s + L / 2; if (o.d) d = DEC.indexOf(o.d); C.sections.push({ t, a: s, b: s + L, c, o }); if (o.m) REPERES[o.m] = { r: R.id, s: c, a: s, b: s + L, c: o.c || 0 };
      for (let i = a; i < b; i++) { dec[d][i] = 1; pe[i] = o.p ?? PENTE[t]; la[i] = LARG[t]; if (t === 'toboggan') lisse[i] = 1; }
      const cote = o.c || 0, creux = (c0, l, p) => { for (let i = Math.max(0, c0 - l | 0); i < Math.min(n, c0 + l); i++) { const u = (i - c0) / l; trou[i] = Math.max(trou[i], p * (1 - u * u)); } }, elargir = (c0, l, f, q = 0) => { for (let i = Math.max(0, c0 - l | 0); i < Math.min(n, c0 + l); i++) { const u = 0.5 + 0.5 * Math.cos((i - c0) / l * Math.PI); if (q >= 0) g1[i] = Math.max(g1[i], f * u); if (q <= 0) d1[i] = Math.max(d1[i], f * u); } };
      if (t === 'seuil') { deniv(s + 3, o.dy, 1.6, o.v || 0, { droit: o.droit }); creux(s + 9, 6.5, 0.9 + o.dy * 0.35); elargir(s + 10, 8, 1.6); noeuds.push([s + 3, o.v || 0], [s + 9, (o.v || 0) * 0.6]); }
      else if (t === 'marches') { const e = L / o.n; for (let i = 0; i < o.n; i++) { const v = (i % 2 ? 1 : -1) * 0.3 * vd, s1 = s + i * e + 2; deniv(s1, o.dy, 1.5, v); creux(s1 + 5, 4.2, 0.7 + o.dy * 0.3); noeuds.push([s1, v]); } vd = -vd; }
      else if (t === 'chute') { deniv(s + 7, o.dy, 1.5, 0, { grand: 1, rideau: o.rideau, nom: o.nom }); creux(s + 14, o.rideau ? 10 : 8.5, 1.5 + o.dy * 0.35); elargir(s + 15, 11, o.rideau ? 1.2 : 3.6); noeuds.push([s + 2, 0], [s + 9, 0], [s + 16, 0]); }
      else if (t === 'gradins') { const e = L / o.n; for (let i = 0; i < o.n; i++) { const v = (i % 2 ? 1 : -1) * 0.25 * vd, s1 = s + i * e + 3; deniv(s1, o.dy, 1.4, v, { grand: 1, rideau: 1, nom: i ? 0 : o.nom }); creux(s1 + 5.5, 5.4, 1.2 + o.dy * 0.35); elargir(s1 + 6, 6.6, 3); noeuds.push([s1 - 1, v], [s1 + 2, v]); } vd = -vd; }
      else if (t === 'passes') { const s1 = s + 10; deniv(s1, o.dy, 1.5, 0, { passes: 1, rideau: 1, nom: o.nom }); C.passes = { s: s1, l: 26 }; creux(s1 + 9, 10, 1.4 + o.dy * 0.35); creux(s1 + 28, 7, 0.9); noeuds.push([s1 - 9, 0.35], [s1 - 3, 0.68], [s1 + 27, 0.68], [s1 + 34, 0.3]); }
      else if (t === 'toboggan') { creux(s + L + 5, 8, 1.7); elargir(s + L + 6, 9, 3); noeuds.push([s, 0], [s + L / 2, 0], [s + L, 0], [s + L + 6, 0]); }
      else if (t === 'vagues') { creux(c, L * 0.6, 0.35); noeuds.push([s + 2, 0], [s + L - 2, 0]); }
      else if (t === 'ile') { for (let i = a; i < b; i++) ile[i] = Math.sin((i - a) / (b - a) * Math.PI); const v = vd * 0.62; vd = -vd; noeuds.push([s, 0], [s + L * 0.18, v], [s + L * 0.82, v], [s + L, 0]); }
      else if (t === 'tresses') { for (let i = a; i < b; i++) tre[i] = smooth(0, 14, i - a) * smooth(0, 14, b - i); for (let q = s + 8; q < s + L; q += 21) { noeuds.push([q, 0.52 * vd]); vd = -vd; } }
      else if (t === 'rapide') { for (let q = s + 5; q < s + L - 2; q += 15) { noeuds.push([q, (0.22 + r() * 0.22) * vd]); vd = -vd; } }
      else if (t === 'chicane') { let e = vd; for (let q = s + 8; q < s + L - 4; q += 14) { noeuds.push([q, -0.42 * e]); e = -e; } }
      else if (t === 'anse') { elargir(c + 2, 9, 3.4, cote); creux(c + 2, 7, 0.35); noeuds.push([c, -0.3 * cote]); }
      else if (t === 'plage') { for (let i = Math.max(0, a - 3); i < Math.min(n, b + 3); i++) (cote > 0 ? plG : plD)[i] = smooth(-3, 5, i - a) * smooth(-3, 5, b - i); elargir(c, L * 0.6, 2, cote); noeuds.push([c, -0.15 * cote]); }
      else if (t === 'arbre') noeuds.push([c - 5, -0.35 * cote], [c + 3, -0.5 * cote], [s + L, -0.2 * cote]);
      s += L;
    }
    noeuds.push([n - 1, 0]); noeuds.sort((p, q) => p[0] - q[0]);
    // largeur : lissée, avec de petites irrégularités de chaque côté
    const lf = flou(la, 5), conf = REPERES.confluent, W = R.w, wi = i => (R.conf && conf && conf.r === R.id ? lerp(W, R.conf.w, smooth(conf.s - 6, conf.s + 14, i)) : W);
    const gau = new Float32Array(n), dro = new Float32Array(n); for (let i = 0; i < n; i++) { const w = wi(i) * lf[i], nz = 0.13 * (1 - lisse[i]); gau[i] = w * (1 + nz * noise(i * 0.09, ir * 7 + 1)) + g1[i]; dro[i] = w * (1 + nz * noise(i * 0.09, ir * 7 + 40)) + d1[i]; const h = smooth(26, 4, Math.min(i, n - 1 - i)) * (R.a === 'sombre' && i > n / 2 ? 0 : 1); gau[i] += h * 3; dro[i] += h * 3; }
    // passage : interpolation douce entre les nœuds, en part de la largeur
    const ligne = new Float32Array(n); { let j = 0; for (let i = 0; i < n; i++) { while (j < noeuds.length - 2 && noeuds[j + 1][0] < i) j++; const [a, u] = noeuds[j], [b, v] = noeuds[j + 1], t = smooth(0, 1, (i - a) / Math.max(1, b - a)), l = lerp(u, v, t); ligne[i] = l * (l > 0 ? gau[i] : dro[i]); } } C.ligne = flou(ligne, 3);
    // profil du lit : du seuil de sortie du lac au lac suivant
    const A = lac(R.de), B = lac(R.a), y0 = A.y, w0 = gau[22] + dro[22], hs = Math.pow(R.q / (1.55 * w0 * 0.86), 2 / 3);
    const yF = B ? B.y : (() => { const Q = COURS[R.a], e = R.pts[R.pts.length - 1]; let m = 1e9, o = 0; Q.pts.forEach((q, i) => { const d = Math.hypot(q.x - e[0], q.z - e[1]); if (d < m) { m = d; o = i; } }); C.confS = o; return Q.niv[o]; })();
    const hau = B ? 1.5 : 1.1, s0 = 16, s1 = B ? n - 20 : n - 4; let somme = chute; for (let i = s0; i < s1; i++) somme += pe[i]; const f = (y0 - hs - (yF - hau)) / somme; C.f = f; C.k = k; C.hs = hs;
    const pf = flou(pe, 3), y = new Float32Array(n), lit = new Float32Array(n); let acc = y0 - hs, sp = 0; for (let i = s0; i < s1; i++) sp += pf[i]; const fp = (somme - chute) / sp * f;
    for (let i = 0; i < n; i++) { if (i >= s0 && i < s1) acc -= pf[i] * fp; let e = 0; for (const q of seuils) e += q.dy * f * clamp((i - q.s) / q.L); y[i] = acc - e; }
    for (let i = 0; i < n; i++) lit[i] = y[i] - trou[i] - (i < s0 ? smooth(s0, 0, i) * 1.6 : 0) - (B && i > s1 ? smooth(s1, n - 1, i) * 1.8 : 0);
    // niveau visé : sert au relief et au premier remplissage
    const niv = new Float32Array(n); for (let i = 0; i < n; i++) niv[i] = i < s0 ? y0 : Math.min(y0 - 0.02, y[i] + (B && i >= s1 ? hau : lerp(hs * 0.82, hau, i / n))); for (let i = n - 2; i >= 0; i--) niv[i] = Math.max(niv[i], niv[i + 1]); if (B) for (let i = 0; i < n; i++) niv[i] = Math.max(niv[i], yF);
    Object.assign(C, { pts, y, lit, niv, gau, dro, lisse: flou(lisse, 1), ile, tre, plG: flou(plG, 2), plD: flou(plD, 2), dec: dec.map(a => flou(a, 11)) }); COURS[R.id] = C;
  });
  for (const id in COURS) semer(COURS[id]); return COURS;
}
// point de la rivière à la distance s, décalé de d vers la gauche (en regardant l'aval)
export function sur(C, s, d = 0) { const f = clamp(s, 0, C.n - 1.001), i = f | 0, t = f - i, a = C.pts[i], b = C.pts[i + 1], dx = lerp(a.dx, b.dx, t), dz = lerp(a.dz, b.dz, t), l = Math.hypot(dx, dz) || 1; return { x: lerp(a.x, b.x, t) + dz / l * d, z: lerp(a.z, b.z, t) - dx / l * d, dx: dx / l, dz: dz / l, s, d }; }
// Cascade à trois passages. Hauteur de la glissade (gauche) et de l'escalier (droite) au-dessus du profil du milieu, et rang du passage : 1, 0, −1 ; bord : distance à l'arête de roche qui les sépare
export const ARETE = 0.36;
export function passe(C, s, d) { const P = C.passes; if (!P) return null; const r = s - P.s; if (r < -7 || r > P.l + 6) return null; const w = d > 0 ? val(C, 'gau', s) : val(C, 'dro', s), ad = Math.min(Math.abs(d), w), cote = ad > w * ARETE ? Math.sign(d) : 0, haut = C.y[P.s - 1 | 0], dy = haut - val(C, 'y', P.s + P.l), c = (a, L) => clamp((r - a) / L);
  const D = cote > 0 ? dy * smooth(-0.12, 1.06, r / P.l) : dy / 3 * (c(0, 1.2) + c(8.5, 1.2) + c(17, 1.2)); return { r, w, ad, cote, haut, dy, fond: haut - D, bord: ad - w * ARETE, part: smooth(-7, -2, r) * smooth(P.l + 6, P.l, r) }; }
// niveau visé au point (s, d) : celui de la rivière, relevé dans les passages de côté
export function nivEn(C, s, d) { const n = val(C, 'niv', s), p = passe(C, s, d); return p && p.cote ? n + Math.max(0, p.fond - val(C, 'y', s)) * p.part : n; }
export const val = (C, k, s) => { const f = clamp(s, 0, C.n - 1.001), i = f | 0; return lerp(C[k][i], C[k][i + 1], f - i); };
// blocs : rx en travers, rz en long, h au-dessus du lit ; jamais dans le passage
function bloc(C, s, d, rx, rz, h, o = {}) { const q = sur(C, s, d), i = clamp(Math.round(s), 0, C.n - 1), b = { x: q.x, z: q.z, c: q.dz, s: -q.dx, rx, rz, y: C.y[i], h, i: BLOCS.length, C, S: s, D: d, ...o }; BLOCS.push(b); return b; }
function semer(C) {
  const r = mulberry32(C.ir * 977 + 5), mu = C.mu, libre = (s, d, e) => { for (let u = -2; u <= 2; u += 1) if (Math.abs(d - val(C, 'ligne', s + u)) < e + 2.1) return false; return !BLOCS.some(b => b.C === C && Math.abs(b.S - s) < b.rz + e + 1.6 && Math.abs(b.D - d) < b.rx + e + 0.8); };
  for (const { t, a, b, o } of C.sections) {
    if (t === 'rapide') { const w = C.gau[a | 0] + C.dro[a | 0], n = (b - a) * w / 34; for (let k = 0, m = 0; k < n * 14 && m < n; k++) { const s = a + 3 + r() * (b - a - 5), e = (0.75 + Math.pow(r(), 1.7) * 1.35) * mu, g = val(C, 'gau', s), dr = val(C, 'dro', s), d = lerp(-dr - 0.4, g + 0.4, r()); if (!libre(s, d, e)) continue; bloc(C, s, d, e * (0.85 + r() * 0.35), e * (0.85 + r() * 0.35), 1 + e * (0.75 + r() * 0.35)); m++; } }
    if (t === 'chicane') { let e = Math.sign(-val(C, 'ligne', a + 8)) || 1; for (let s = a + 8; s < b - 4; s += 14) { const w = e > 0 ? val(C, 'gau', s) : val(C, 'dro', s), rx = w * 0.62; bloc(C, s, e * (w - rx * 0.45), rx, 1.9 * mu, 2.6 + r() * 0.5, { epi: 1 }); ARRETS.push({ r: C.id, s: s + 4.6, d: e * (w - 2.6), ra: 3 }); e = -e; } }
    if (t === 'anse') { const c = o.c, m = (a + b) / 2, w = c > 0 ? C.gau[a | 0] : C.dro[a | 0]; bloc(C, m - 5.5, c * (w - 0.6), 2.5 * mu, 2 * mu, 2.7, { epi: 1 }); ARRETS.push({ r: C.id, s: m + 1.5, d: c * (w + 0.4), ra: 3.6, sur: 1 }); }
    if (t === 'plage') { const c = o.c; ARRETS.push({ r: C.id, s: (a + b) / 2, d: c * ((c > 0 ? val(C, 'gau', (a + b) / 2) : val(C, 'dro', (a + b) / 2)) - 1.6), ra: 4, plage: c }); }
    if (t === 'arbre') { const c = o.c, m = (a + b) / 2, w = c > 0 ? val(C, 'gau', m) : val(C, 'dro', m), n = 9, P = []; for (let k = 0; k < n; k++) { const d = c * lerp(w + 1.4, -w * 0.12, k / (n - 1)), s = m - 1.5 + k * 0.28; bloc(C, s, d, 0.62, 0.42, 1.9, { tronc: 1 }); P.push(sur(C, s, d)); } TRONCS.push({ C, s: m, c, a: P[0], b: P[n - 1], y: C.niv[m | 0] }); }
    if (t === 'ile' || t === 'tresses') { const n = t === 'ile' ? 5 : 9; for (let k = 0, m = 0; k < 90 && m < n; k++) { const s = a + 4 + r() * (b - a - 8), e = 0.6 + r() * 0.7, d = lerp(-val(C, 'dro', s), val(C, 'gau', s), r()); if (!libre(s, d, e)) continue; bloc(C, s, d, e, e, 1.3 + e * 0.6); m++; } }
    if (t === 'calme' || t === 'plage' || t === 'vagues') { for (let k = 0; k < (b - a) / 13; k++) { const s = a + r() * (b - a), c = r() < 0.5 ? 1 : -1, e = 0.6 + r() * 0.8, w = c > 0 ? val(C, 'gau', s) : val(C, 'dro', s); if (s < 24 || s > C.n - 24 || !libre(s, c * (w - 0.2), e)) continue; bloc(C, s, c * (w - 0.2), e, e, 1.2 + e * 0.6); } }
  }
  for (const q of C.seuils) { const i = q.s | 0, g = C.gau[i], d = C.dro[i], l = val(C, 'ligne', q.s); if (q.droit || q.passes) continue; for (const c of [1, -1]) { const w = c > 0 ? g : d, e = (q.grand ? 1.7 : 1.25) * mu; if (Math.abs(c * (w - e * 0.4) - l) > e + 2) bloc(C, q.s + 0.4, c * (w - e * 0.4), e * 1.15, e, 1.7 + e * 0.5, { epi: 1 }); } }
}
