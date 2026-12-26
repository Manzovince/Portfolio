// Ouvrages du domaine : télésièges, télécabine, téléphérique, pylônes, gares, arches, portes. Géométrie seule, posée par decor.js et main.js
import { THREE, V, col, teinte, fusion, boite, tube, toile, profil, mergeGeometries } from './geo.js?v=5'; import { clamp, lerp, smooth } from './util.js?v=5';
const C = { acier: '#98a1a8', acierS: '#6a747c', noir: '#2b3036', gomme: '#24282d', beton: '#a9a69f', blanc: '#e6e3da', rouge: '#b53a2e', rougeS: '#7f2a24', jaune: '#d39a2c', jauneS: '#a87420', verre: '#24343f', verreC: '#6f8b9c', bois: '#8a6242', bleu: '#2f6590' };
export const COULEURS = C;

// ── pièces de base
// boîte aux arêtes adoucies ; c : une couleur, ou [bas, haut]
export function doux(w, h, d, b, c, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
  const g = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3), p = g.attributes.position, n = g.attributes.normal, H = [w / 2, h / 2, d / 2], v = V(); b = Math.min(b, H[0], H[1], H[2]);
  for (let i = 0; i < p.count; i++) { const u = [p.getX(i), p.getY(i), p.getZ(i)]; v.set(...u.map(a => Math.abs(a) > 0.4 ? Math.sign(a) : 0)).normalize(); p.setXYZ(i, ...u.map((a, k) => Math.sign(a) * (H[k] - b) + v.getComponent(k) * b)); n.setXYZ(i, v.x, v.y, v.z); }
  degrade(g, c); if (rz) g.rotateZ(rz); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); return g.translate(x, y, z);
}
function degrade(g, c) { if (!Array.isArray(c)) return teinte(g, c); teinte(g, c[0]); const a = col(c[0]), b = col(c[1]), p = g.attributes.position, k = g.attributes.color, q = col(c[0]); g.computeBoundingBox(); const y0 = g.boundingBox.min.y, dy = g.boundingBox.max.y - y0 || 1; for (let i = 0; i < p.count; i++) { q.copy(a).lerp(b, (p.getY(i) - y0) / dy); k.setXYZ(i, q.r, q.g, q.b); } return g; }
export const tuyau = (pts, r, c, n = 16, s = 6, tens = 0.4) => teinte(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p)), false, 'catmullrom', tens), n, r, s), c);
const roue = (r, w, c, x, y, z, s = 10) => teinte(new THREE.CylinderGeometry(r, r, w, s).rotateZ(Math.PI / 2).translate(x, y, z), c);
// coque à plan rectangulaire arrondi, montée par niveaux [hauteur, retrait, couleur] : cabines, toits de gare, piles
export function coque(w, d, r, N, s = 4) {
  const cont = k => { const o = [], a = w / 2 - k, b = d / 2 - k, q = Math.max(0.02, Math.min(r - k * 0.5, a, b)); for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= s; i++) { const t = (a0 + i / s) * Math.PI / 2, x = Math.cos(t), z = Math.sin(t); o.push([sx * (a - q) + x * q, sz * (b - q) + z * q, x, z]); } return o; };
  const P = [], M = [], K = [], pt = (q, y, ny, k) => { const l = Math.hypot(1, ny); P.push(q[0], y, q[1]); M.push(q[2] / l, ny / l, q[3] / l); K.push(k.r, k.g, k.b); };
  for (let i = 0; i < N.length - 1; i++) { const [y0, k0, c0] = N[i], [y1, k1, c1] = N[i + 1]; if (y1 - y0 < 1e-4) continue; const A = cont(k0), B = cont(k1), n = A.length, ca = col(c0), cb = col(N[i][3] || c1), ny = (k1 - k0) / (y1 - y0); for (let j = 0; j < n; j++) { const e = (j + 1) % n; pt(A[j], y0, ny, ca); pt(B[j], y1, ny, cb); pt(A[e], y0, ny, ca); pt(A[e], y0, ny, ca); pt(B[j], y1, ny, cb); pt(B[e], y1, ny, cb); } }
  for (const [i, sg] of [[0, -1], [N.length - 1, 1]]) { const [y, k, c] = N[i], A = cont(k), q = col(c); for (let j = 0; j < A.length; j++) { const e = (j + 1) % A.length, T = sg > 0 ? [A[e], A[j]] : [A[j], A[e]]; for (const v of [[0, 0], ...T]) { P.push(v[0], y, v[1]); M.push(0, sg, 0); K.push(q.r, q.g, q.b); } } }
  const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', P], ['normal', M], ['color', K]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)); return g;
}
// poutre en treillis entre deux points : quatre membrures et des diagonales
export function treillis(a, b, e, c, pas = 0.8, r = 0.032) {
  const P = [], d = b.clone().sub(a), L = d.length(), u = d.normalize(), v = Math.abs(u.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0), w = u.clone().cross(v).normalize(); v.crossVectors(w, u); const at = (s, i) => a.clone().addScaledVector(u, s).addScaledVector(v, (i === 0 || i === 1 ? 1 : -1) * e).addScaledVector(w, (i === 0 || i === 3 ? 1 : -1) * e), n = Math.max(2, Math.round(L / pas));
  for (let i = 0; i < 4; i++) { P.push(tube(at(0, i), at(L, i), r, r, c, 5)); for (let k = 0; k < n; k++) { const s0 = k * L / n, s1 = (k + 1) * L / n, f = k % 2; P.push(tube(at(f ? s1 : s0, i), at(f ? s0 : s1, (i + 1) % 4), r * 0.6, r * 0.6, c, 3)); } }
  return P;
}

// ── vélo tout suspendu : pièces séparées (cadre, direction, roue, pédalier), avant = +z, sol à y = 0
export const VL = { ar: [0.36, -0.57], av: [0.36, 0.66], bb: [0.35, -0.08], dir: [[0, 0.99, 0.4], [0, 0.36, 0.62]] };
// cadre peint : prend la couleur du vélo
export function veloCadre() {
  const P = [profil([[0.98, 0.402, 0.036, 0.036], [0.93, 0.419, 0.04, 0.042], [0.84, 0.449, 0.04, 0.046], [0.785, 0.467, 0.037, 0.037]]),   // douille
    profil([[0.85, 0.445, 0.034, 0.05], [0.74, 0.35, 0.036, 0.042], [0.58, 0.19, 0.038, 0.043], [0.44, 0.03, 0.04, 0.045], [0.36, -0.06, 0.046, 0.046]]), profil([[0.93, 0.42, 0.028, 0.038], [0.875, 0.27, 0.031, 0.031], [0.79, 0.06, 0.027, 0.026], [0.735, -0.1, 0.025, 0.024], [0.715, -0.19, 0.024, 0.024]]),
    profil([[0.35, -0.08, 0.05, 0.05], [0.48, -0.12, 0.034, 0.04], [0.62, -0.165, 0.028, 0.032], [0.755, -0.208, 0.027, 0.028]]), roue(0.056, 0.1, '#ffffff', 0, 0.35, -0.08, 12)];
  for (const s of [-1, 1]) P.push(profil([[0.41, -0.13, 0.013, 0.03, s * 0.048], [0.4, -0.28, 0.012, 0.024, s * 0.062], [0.36, -0.57, 0.012, 0.018, s * 0.078]], '#ffffff', 6), profil([[0.625, -0.25, 0.011, 0.019, s * 0.05], [0.5, -0.4, 0.011, 0.016, s * 0.064], [0.36, -0.57, 0.012, 0.018, s * 0.078]], '#ffffff', 6)); return fusion(P);
}
// pièces du cadre qui gardent leur couleur : selle, amortisseur, biellette, chaîne, dérailleur, frein
export function veloPieces() {
  const N = C.noir, P = [profil([[0.75, -0.206, 0.02, 0.02], [0.812, -0.226, 0.016, 0.016]], '#1f2328', 8), roue(0.034, 0.045, '#e0962c', 0, 0.752, -0.207, 10), profil([[0.822, -0.405, 0.03, 0.008], [0.826, -0.395, 0.066, 0.018], [0.822, -0.34, 0.072, 0.024], [0.817, -0.25, 0.05, 0.022], [0.815, -0.14, 0.024, 0.019], [0.812, -0.06, 0.018, 0.015], [0.808, -0.045, 0.008, 0.007]], N, 10),
    profil([[0.61, -0.05, 0.02, 0.02], [0.6, 0.07, 0.02, 0.02]], '#20252b', 8), profil([[0.6, 0.06, 0.012, 0.012], [0.585, 0.185, 0.012, 0.012]], '#d9dde0', 6), profil([[0.45, 0.075, 0.03, 0.02], [0.38, -0.0, 0.042, 0.022], [0.315, -0.075, 0.046, 0.02]], '#23282e', 7)];
  { const R = []; for (let i = 0; i <= 36; i++) { const a = i / 36 * 37.7, u = i / 36; R.push([Math.cos(a) * 0.03, 0.607 - 0.017 * u + Math.sin(a) * 0.03, -0.035 + 0.17 * u]); } P.push(tuyau(R, 0.0065, '#e0962c', 60, 4)); }   // ressort
  for (const s of [-1, 1]) P.push(profil([[0.625, -0.25, 0.007, 0.018, s * 0.042], [0.585, -0.155, 0.008, 0.028, s * 0.042], [0.61, -0.045, 0.007, 0.016, s * 0.034]], '#4a525a', 6), roue(0.013, 0.014, '#c9ced4', s * 0.052, 0.585, -0.155, 7));
  P.push(roue(0.082, 0.007, '#8d949a', -0.042, 0.36, -0.57, 16), roue(0.064, 0.007, '#a4abb1', -0.052, 0.36, -0.57, 14), roue(0.046, 0.007, '#8d949a', -0.062, 0.36, -0.57, 12), tube(V(-0.056, 0.436, -0.09), V(-0.056, 0.424, -0.56), 0.0075, 0.0075, '#4a4f55', 4), tube(V(-0.056, 0.266, -0.09), V(-0.056, 0.215, -0.52), 0.0075, 0.0075, '#4a4f55', 4),
    doux(0.022, 0.13, 0.034, 0.01, '#20252b', -0.075, 0.27, -0.545, 0, 0.25), roue(0.022, 0.01, '#6a7178', -0.058, 0.222, -0.525, 9), roue(0.022, 0.01, '#6a7178', -0.058, 0.305, -0.55, 9), doux(0.026, 0.06, 0.05, 0.012, '#20252b', 0.066, 0.43, -0.52)); return fusion(P);
}
export function veloAvant() {
  const P = [], N = C.noir, G = '#2b3138', L = '#23282e'; for (const s of [-1, 1]) P.push(tube(V(s * 0.068, 0.82, 0.463), V(s * 0.068, 0.55, 0.555), 0.019, 0.019, '#d3b568', 8), profil([[0.655, 0.519, 0.028, 0.028, s * 0.068], [0.62, 0.531, 0.031, 0.031, s * 0.068], [0.46, 0.587, 0.027, 0.03, s * 0.07], [0.37, 0.63, 0.021, 0.03, s * 0.072], [0.335, 0.655, 0.018, 0.024, s * 0.072]], L, 8));
  P.push(profil([[0.835, 0.447, 0.085, 0.024], [0.79, 0.462, 0.095, 0.034], [0.765, 0.471, 0.09, 0.02]], G, 10), tuyau([[-0.066, 0.63, 0.53], [-0.058, 0.735, 0.525], [0, 0.765, 0.52], [0.058, 0.735, 0.525], [0.066, 0.63, 0.53]], 0.016, L, 12, 6), doux(0.024, 0.06, 0.05, 0.012, '#20252b', 0.072, 0.44, 0.555));
  { const R = []; for (let i = 0; i <= 8; i++) { const a = lerp(2.62, 0.95, i / 8); R.push([0.36 + Math.sin(a) * 0.392, 0.66 + Math.cos(a) * 0.392, 0.036 + 0.022 * Math.sin(i / 8 * 3.14), 0.004]); } P.push(profil(R, '#22272c', 6)); }   // garde-boue
  P.push(doux(0.052, 0.05, 0.085, 0.015, N, 0, 1.0, 0.425), roue(0.03, 0.056, '#e0962c', 0, 1.0, 0.46, 9), tuyau([[-0.39, 1.045, 0.36], [-0.16, 1.03, 0.43], [0, 1.0, 0.46], [0.16, 1.03, 0.43], [0.39, 1.045, 0.36]], 0.0165, '#1f2429', 22, 7));
  for (const s of [-1, 1]) P.push(tube(V(s * 0.265, 1.04, 0.392), V(s * 0.395, 1.045, 0.358), 0.025, 0.025, '#ffffff', 8), tube(V(s * 0.388, 1.045, 0.36), V(s * 0.402, 1.0455, 0.356), 0.029, 0.029, '#23282e', 8), tube(V(s * 0.262, 1.04, 0.393), V(s * 0.272, 1.04, 0.39), 0.028, 0.028, '#23282e', 8), doux(0.045, 0.026, 0.035, 0.008, '#20252b', s * 0.215, 1.035, 0.432), tuyau([[s * 0.215, 1.03, 0.45], [s * 0.25, 1.02, 0.468], [s * 0.33, 1.022, 0.44]], 0.0075, '#aeb5bb', 6, 4), tuyau([[s * 0.2, 1.035, 0.445], [s * 0.12, 1.05, 0.53], [s * 0.03, 0.93, 0.5]], 0.005, '#15181b', 8, 4)); return fusion(P);
}
// roue : pneu à flancs clairs et crampons en quinconce, jante haute, disque de frein ; s réduit pour les vélos garés
export function veloRoue(s = 26) {
  const T = (r, t, c, n, m) => teinte(new THREE.TorusGeometry(r, t, n, m).rotateY(Math.PI / 2), c), P = [T(0.329, 0.034, '#22252a', 7, s), T(0.306, 0.027, '#a9804f', 5, s), T(0.283, 0.018, '#2a2f35', 5, s), roue(0.03, 0.115, '#3a4148', 0, 0, 0, 9), roue(0.042, 0.02, '#8d949a', 0.036, 0, 0, 10), roue(0.042, 0.02, '#8d949a', -0.03, 0, 0, 10)];
  { const d = new THREE.RingGeometry(0.052, 0.088, 18, 1), e = d.clone().rotateY(Math.PI / 2).translate(0.054, 0, 0), f = d.rotateY(-Math.PI / 2).translate(0.05, 0, 0); P.push(teinte(e, '#c3c9ce'), teinte(f, '#c3c9ce')); }
  const n = s > 20 ? 16 : 10, k = s > 20 ? 20 : 12; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = a + (i % 4 < 2 ? 0.3 : -0.3), x = i % 2 ? 1 : -1; P.push(tube(V(x * 0.034, Math.sin(b) * 0.04, Math.cos(b) * 0.04), V(0, Math.sin(a) * 0.272, Math.cos(a) * 0.272), 0.0032, 0.0032, '#c3c9ce', 3)); }
  for (let i = 0; i < k; i++) { const a = i / k * 6.2832, b = a + 3.1416 / k; P.push(boite(0.026, 0.014, 0.03, '#191b1e', 0, 0.363, 0).rotateX(a)); for (const x of [-1, 1]) P.push(boite(0.02, 0.016, 0.026, '#191b1e', x * 0.0235, 0.354, 0, 0, 0, -x * 0.7).rotateX(b)); } return fusion(P);
}
export const veloPedalier = () => { const P = [tube(V(-0.078, 0, 0), V(0.078, 0, 0), 0.022, 0.022, '#3a4047', 8), roue(0.088, 0.008, '#5a6168', -0.056, 0, 0, 18), roue(0.062, 0.012, '#23282e', -0.056, 0, 0, 12)]; for (const s of [-1, 1]) P.push(profil([[0, -s * 0.02, 0.009, 0.022, s * 0.08], [0, s * 0.05, 0.009, 0.019, s * 0.083], [0, s * 0.18, 0.009, 0.015, s * 0.088]], '#2b3138', 7), doux(0.1, 0.02, 0.095, 0.007, '#e0962c', s * 0.146, 0, s * 0.17)); return fusion(P); };
export function veloSimple(c) { const g = veloCadre(), k = g.attributes.color, q = col(c); for (let i = 0; i < k.count; i++) if (k.getX(i) > 0.98 && k.getZ(i) > 0.98) k.setXYZ(i, q.r, q.g, q.b); return fusion([g, veloPieces(), veloAvant(), veloPedalier().translate(0, VL.bb[0], VL.bb[1]), ...[VL.ar, VL.av].map(a => veloRoue(12).translate(0, a[0], a[1]))]); }

// ── véhicules, suspendus au câble (origine sur le câble, avant = +z, extérieur de la ligne = +x). q : 0 de près, 1 de loin
const pince = P => { P.push(doux(0.15, 0.2, 0.52, 0.04, C.noir, 0.02, 0.03, 0), doux(0.1, 0.1, 0.26, 0.03, C.acier, -0.05, 0.12, 0), roue(0.07, 0.06, C.gomme, 0.1, 0.16, 0.15, 8), roue(0.07, 0.06, C.gomme, 0.1, 0.16, -0.15, 8)); };
export function siege(q) {
  const P = []; if (q) { P.push(boite(0.16, 0.22, 0.5, C.noir), tube(V(0.4, -0.3, 0), V(0.4, -1.4, 0), 0.05, 0.05, C.acier, 4), tube(V(0, 0, 0), V(0.4, -0.3, 0), 0.05, 0.05, C.acier, 4), tube(V(0.4, -1.4, 0), V(0, -1.95, -0.12), 0.05, 0.05, C.acier, 4), boite(1.98, 0.18, 0.54, C.rouge, 0, -2.78, 0.02), boite(1.98, 0.68, 0.14, C.rouge, 0, -2.38, -0.32, 0, -0.14)); return fusion(P); }
  pince(P); P.push(tuyau([[0.02, -0.02, 0], [0.26, -0.12, 0], [0.44, -0.5, 0], [0.44, -1.2, 0], [0.28, -1.74, -0.08], [0, -1.94, -0.12]], 0.046, C.acier, 20, 7), doux(0.24, 0.17, 0.2, 0.05, C.acierS, 0, -1.94, -0.12));
  P.push(tuyau([[-1, -2.8, 0.26], [-1.04, -2.66, -0.2], [-1.02, -2.12, -0.35], [-0.84, -1.95, -0.22], [0, -1.94, -0.12], [0.84, -1.95, -0.22], [1.02, -2.12, -0.35], [1.04, -2.66, -0.2], [1, -2.8, 0.26]], 0.036, C.acier, 34, 6));
  P.push(doux(2, 0.09, 0.54, 0.04, C.rougeS, 0, -2.84, 0.02), doux(2, 0.66, 0.05, 0.025, [C.rougeS, C.rouge], 0, -2.38, -0.385, 0, -0.14));
  for (const s of [-1, 1]) P.push(doux(0.95, 0.13, 0.5, 0.055, ['#5a2c29', '#97382f'], s * 0.495, -2.735, 0.03, 0, -0.07), doux(0.95, 0.58, 0.11, 0.05, ['#7c312b', '#b8443a'], s * 0.495, -2.39, -0.31, 0, -0.14), tuyau([[s * 1.03, -2.42, -0.3], [s * 1.05, -2.4, 0.05], [s * 1.03, -2.74, 0.25]], 0.028, C.acierS, 8, 5));
  // garde-corps baissé et repose-pieds
  P.push(tuyau([[-1.02, -2.12, -0.32], [-1.05, -2.2, 0.3], [-0.88, -2.3, 0.54], [0, -2.32, 0.58], [0.88, -2.3, 0.54], [1.05, -2.2, 0.3], [1.02, -2.12, -0.32]], 0.027, C.acierS, 26, 5)); for (const s of [-1, 1]) P.push(tuyau([[s * 0.42, -2.31, 0.57], [s * 0.42, -2.9, 0.66], [s * 0.42, -3.4, 0.6]], 0.02, C.acierS, 6, 4), tube(V(s * 0.16, -3.4, 0.6), V(s * 0.7, -3.4, 0.6), 0.024, 0.024, C.noir, 5));
  return fusion(P);
}
export function cabine(q) {   // télécabine huit places : coque arrondie, bandeau vitré, porte-skis
  const P = [], s = q ? 1 : 5; if (!q) pince(P); P.push(q ? tube(V(0, 0, 0), V(0.3, -1.4, 0), 0.06, 0.06, C.acierS, 4) : tuyau([[0.02, -0.02, 0], [0.3, -0.12, 0], [0.48, -0.46, 0], [0.42, -1.02, 0], [0, -1.36, 0]], 0.058, C.acier, 16, 7));
  if (!q) P.push(doux(0.34, 0.12, 1.1, 0.04, C.acierS, 0, -1.42, 0)); const J = C.jaune, K = C.jauneS;
  P.push(coque(1.82, 2.02, 0.42, [[-3.44, 0.3, C.noir], [-3.36, 0.14, C.noir], [-3.36, 0.12, K], [-3.05, 0.02, J], [-2.66, 0, J], [-2.66, 0.015, C.blanc], [-2.6, 0.015, C.blanc], [-2.6, 0.045, C.verre], [-1.82, 0.12, C.verreC], [-1.82, 0.08, J], [-1.7, 0.1, J], [-1.58, 0.24, C.blanc], [-1.5, 0.5, C.blanc]], s)); if (q) return fusion(P);
  for (const x of [-1, 1]) for (const z of [-0.5, 0.5]) P.push(doux(0.035, 0.84, 0.06, 0.015, K, x * 0.835, -2.2, z, 0, 0, x * 0.09)); for (const z of [-1, 1]) P.push(doux(0.06, 0.84, 0.035, 0.015, K, 0, -2.2, z * 0.935, 0, z * -0.09));
  P.push(boite(0.012, 1.44, 0.022, C.noir, 0.905, -2.62, 0), doux(0.05, 0.05, 0.3, 0.02, C.acier, 0.92, -2.72, 0.2));
  P.push(doux(0.1, 0.1, 1.5, 0.03, C.noir, 0.95, -1.9, 0), tuyau([[0.92, -3.3, -0.7], [1.05, -3.35, -0.7], [1.05, -3.35, 0.7], [0.92, -3.3, 0.7]], 0.02, C.noir, 10, 4, 0.1), veloSimple('#2f7fb8').scale(1.1, 1.1, 1.1).rotateZ(-0.06).translate(1.06, -3.38, 0));
  return fusion(P);
}
export function benne(q) {   // téléphérique : chariot à galets sur deux câbles porteurs, grande cabine vitrée
  const P = [], s = q ? 1 : 5; if (q) P.push(boite(0.4, 0.26, 2.2, C.acierS, 0, 0.12, 0), tube(V(0.2, 0, 0), V(0, -1.8, 0), 0.09, 0.09, C.acierS, 4)); else {
    P.push(doux(0.12, 0.22, 2.5, 0.05, C.acierS, 0, 0.2, 0)); for (const x of [-0.14, 0.14]) for (let i = 0; i < 6; i++) P.push(roue(0.13, 0.07, C.gomme, x, 0.15, -1 + i * 0.4, 9)); P.push(doux(0.3, 0.24, 0.34, 0.06, C.jaune, 0.1, 0.24, 0));
    P.push(tuyau([[0.12, 0.2, 0], [0.42, 0.08, 0], [0.56, -0.5, 0], [0.4, -1.15, 0], [0, -1.55, 0]], 0.085, C.acierS, 16, 8)); for (const z of [-1, 1]) P.push(tuyau([[0.02, -1.5, 0], [0, -1.62, z * 0.5], [0, -1.86, z * 1.1]], 0.045, C.acierS, 8, 6)); P.push(doux(0.2, 0.2, 0.3, 0.06, C.noir, 0, -1.55, 0)); }
  P.push(coque(2.1, 3.3, 0.5, [[-4.06, 0.28, C.noir], [-3.98, 0.12, C.noir], [-3.98, 0.08, C.rougeS], [-3.66, 0, C.rouge], [-3.2, 0, C.rouge], [-3.2, 0.02, C.blanc], [-3.08, 0.02, C.blanc], [-3.08, 0.05, C.verre], [-2.12, 0.1, C.verreC], [-2.12, 0.06, C.blanc], [-1.96, 0.08, C.blanc], [-1.86, 0.24, C.blanc], [-1.82, 0.5, C.blanc]], s)); if (q) return fusion(P);
  for (const x of [-1, 1]) for (const z of [-1.1, -0.38, 0.38, 1.1]) P.push(doux(0.04, 0.98, 0.07, 0.015, C.blanc, x * 0.985, -2.6, z, 0, 0, x * 0.05)); for (const z of [-1, 1]) P.push(doux(0.07, 0.98, 0.04, 0.015, C.blanc, 0, -2.6, z * 1.585, 0, z * -0.05), tuyau([[-0.7, -1.84, z * 1.2], [-0.7, -1.6, z * 1.2], [0.7, -1.6, z * 1.2], [0.7, -1.84, z * 1.2]], 0.018, C.acier, 12, 4, 0.05));
  P.push(boite(0.012, 1.7, 0.025, C.noir, 1.05, -3.05, 0), doux(0.06, 0.06, 3.0, 0.02, C.noir, 1.04, -3.86, 0), doux(0.06, 0.06, 3.0, 0.02, C.noir, -1.04, -3.86, 0)); return fusion(P);
}

// ── pylônes. Repère local : x en travers, z le long de la ligne ; y absolu. pt : pente du câble de part et d'autre
function galets(P, s, larg, y, pt, n, pas) {
  const x = s * larg, a = -Math.atan(pt), L = n * pas, at = z => y + pt * z;
  P.push(doux(0.07, 0.2, L, 0.03, C.jaune, x - s * 0.13, at(0) - 0.24, 0, 0, a), doux(0.07, 0.12, L * 0.55, 0.03, C.acierS, x - s * 0.2, at(0) - 0.42, 0, 0, a), doux(0.34, 0.2, 0.3, 0.05, C.acierS, x - s * 0.34, at(0) - 0.48, 0));
  for (let i = 0; i < n; i++) { const z = (i - (n - 1) / 2) * pas; P.push(roue(0.17, 0.09, C.gomme, x, at(z) - 0.21, z, 11), roue(0.075, 0.12, C.acier, x, at(z) - 0.21, z, 6)); }
}
function passerelle(P, s, x, y, L) { P.push(boite(0.44, 0.035, L, C.acierS, s * x, y, 0)); for (const z of [-L / 2, 0, L / 2]) P.push(tube(V(s * (x - 0.2), y, z), V(s * (x - 0.2), y + 0.85, z), 0.016, 0.016, C.acier, 4)); for (const h of [0.45, 0.85]) P.push(tube(V(s * (x - 0.2), y + h, -L / 2), V(s * (x - 0.2), y + h, L / 2), 0.016, 0.016, C.acier, 4)); }
export function pylone(p, larg, num) {
  const P = [], y0 = p.y0, hx = p.y, H = hx - y0, yB = hx - 0.62, r = f => lerp(0.43, 0.25, f), n = Math.max(2, Math.round(H / 4));
  P.push(coque(1.7, 1.7, 0.3, [[y0 - 1.6, 0, C.beton], [y0 + 0.16, 0, C.beton], [y0 + 0.24, 0.08, C.beton]], 2));
  for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, ya = lerp(y0 + 0.2, yB + 0.1, a), yb = lerp(y0 + 0.2, yB + 0.1, b); P.push(teinte(new THREE.CylinderGeometry(r(b), r(a), yb - ya, 14, 1, true).translate(0, (ya + yb) / 2, 0), C.acier)); P.push(teinte(new THREE.CylinderGeometry(r(a) + 0.08, r(a) + 0.08, 0.1, 14).translate(0, ya + 0.02, 0), C.acierS)); }
  // échelle, plaque de numéro
  for (const s of [-1, 1]) P.push(tube(V(s * 0.17, y0 + 2.4, -0.56), V(s * 0.17, yB + 0.3, -0.4), 0.018, 0.018, C.acierS, 4)); for (let y = y0 + 2.6; y < yB; y += 0.42) P.push(boite(0.34, 0.025, 0.025, C.acierS, 0, y, lerp(-0.56, -0.4, (y - y0) / H)));
  P.push(doux(0.46, 0.34, 0.03, 0.012, C.jaune, 0, y0 + 2.15, -0.47));
  // traverse, goussets, balanciers, potences de levage
  P.push(doux(larg * 2 - 0.9, 0.36, 0.42, 0.06, C.acier, 0, yB, 0)); for (const s of [-1, 1]) { P.push(tube(V(s * 0.2, yB - 1, 0), V(s * 1.25, yB - 0.12, 0), 0.075, 0.06, C.acier, 6)); galets(P, s, larg, hx, p.pt, 6, 0.4); passerelle(P, s, larg - 0.72, yB + 0.2, 2.1); P.push(tuyau([[s * (larg - 0.62), yB + 0.15, 0], [s * (larg - 0.62), hx + 0.85, 0], [s * (larg - 0.4), hx + 1.05, 0], [s * (larg + 0.18), hx + 1.05, 0]], 0.045, C.acier, 12, 6, 0.1)); }
  if (p.matelas) P.push(teinte(new THREE.CylinderGeometry(0.66, 0.7, 2.1, 14).translate(0, y0 + 0.85, 0), '#b8402f'), teinte(new THREE.CylinderGeometry(0.675, 0.68, 0.34, 14).translate(0, y0 + 1.42, 0), C.blanc));
  return fusion(P);
}
export function pyloneTreillis(p, larg) {
  const P = [], y0 = p.y0, hx = p.y, yB = hx - 0.62, H = yB - y0, e = f => lerp(1.25, 0.5, Math.pow(f, 0.85)), n = Math.max(3, Math.round(H / 2.3)), coin = (f, i) => V((i === 0 || i === 3 ? 1 : -1) * e(f), y0 + f * H, (i < 2 ? 1 : -1) * e(f));
  for (let i = 0; i < 4; i++) { const b = coin(0, i); P.push(coque(0.8, 0.8, 0.15, [[y0 - 2.2, 0, C.beton], [y0 + 0.2, 0, C.beton], [y0 + 0.27, 0.07, C.beton]], 1).translate(b.x, 0, b.z)); for (let k = 0; k < n; k++) { const f0 = k / n, f1 = (k + 1) / n, j = (i + 1) % 4; P.push(tube(coin(f0, i), coin(f1, i), 0.085, 0.08, C.acier, 5), tube(coin(f1, i), coin(f1, j), 0.04, 0.04, C.acier, 4), tube(coin(f0, i), coin(f1, j), 0.035, 0.035, C.acierS, 3), tube(coin(f0, j), coin(f1, i), 0.035, 0.035, C.acierS, 3)); } }
  P.push(...treillis(V(-larg + 0.45, yB - 0.05, 0), V(larg - 0.45, yB - 0.05, 0), 0.3, C.acier, 0.7, 0.045)); const a = -Math.atan(p.pt);
  for (const s of [-1, 1]) { P.push(doux(0.5, 0.2, 0.5, 0.05, C.acierS, s * (larg - 0.35), hx - 0.42, 0)); for (const k of [-1, 1]) P.push(doux(0.09, 0.14, 1.5, 0.04, C.jaune, s * larg + k * 0.14, hx - 0.1 + p.pt * 0.72 - 0.03, 0.72, 0, a - 0.03), doux(0.09, 0.14, 1.5, 0.04, C.jaune, s * larg + k * 0.14, hx - 0.1 - p.pt * 0.72 - 0.03, -0.72, 0, a + 0.03)); passerelle(P, s, larg - 0.85, yB + 0.32, 2.4); }
  return fusion(P);
}

export function pyloneLoin(p, larg, tr) { const P = [], y0 = p.y0, hx = p.y, yB = hx - 0.62; if (tr) { for (const x of [-1, 1]) for (const z of [-1, 1]) P.push(tube(V(x * 1.25, y0 - 1, z * 1.25), V(x * 0.5, yB, z * 0.5), 0.1, 0.09, C.acier, 4)); for (let k = 1; k < 5; k++) { const e = lerp(1.25, 0.5, k / 5) * 2, y = lerp(y0, yB, k / 5); P.push(boite(e, 0.08, e, C.acierS, 0, y, 0)); } } else P.push(teinte(new THREE.CylinderGeometry(0.25, 0.43, yB - y0 + 1, 7).translate(0, (yB + y0) / 2 - 0.5, 0), C.acier));
  P.push(boite(larg * 2 - 0.9, 0.36, 0.42, C.acier, 0, yB, 0)); for (const s of [-1, 1]) P.push(boite(0.12, 0.34, 2.4, C.jaune, s * larg, hx - 0.26, 0, 0, -Math.atan(p.pt))); return fusion(P); }

// ── gares. Repère local : la ligne part vers +z, la poulie est centrée en z = -0,6
export function gare(type) {
  const A = [], T = type === 'siege' ? C.rouge : type === 'cabine' ? C.jaune : C.rouge, Ts = type === 'cabine' ? C.jauneS : C.rougeS;
  A.push(coque(0.95, 1.25, 0.25, [[-4, 0, C.beton], [3.7, 0, C.beton], [4.0, 0.22, C.beton]], 3).translate(0, 0, -0.6), coque(0.6, 0.6, 0.16, [[-4, 0, C.beton], [4.1, 0, C.beton]], 3).translate(0, 0, 2.4), doux(0.5, 0.42, 4.6, 0.08, C.acierS, 0, 4.18, 0.9), teinte(new THREE.CylinderGeometry(0.34, 0.42, 1.2, 12).translate(0, 4.5, -0.6), C.acierS), doux(0.36, 1, 0.36, 0.06, C.acierS, 0, 4.75, 2.4));
  A.push(coque(6.9, 8.2, 2.1, [[4.92, 0.5, C.noir], [5.02, 0.06, C.acierS], [5.02, 0.02, Ts], [5.14, 0, T], [5.62, 0, T], [5.62, 0.04, C.blanc], [5.76, 0.12, C.blanc], [5.92, 0.5, C.blanc], [6, 1.3, C.blanc]], 7).translate(0, 0.15, -0.4));
  for (const s of [-1, 1]) A.push(tuyau([[s * 2.4, 4.95, 3.4], [s * 2.4, 4.95, -0.6]], 0.05, C.acierS, 2, 5)); return { fixe: fusion(A) };
}
export function poulie() { const P = [teinte(new THREE.TorusGeometry(2.32, 0.1, 6, 32).rotateX(Math.PI / 2), C.jaune), teinte(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 14), C.noir)]; for (let i = 0; i < 8; i++) P.push(boite(1.95, 0.12, 0.1, C.jaune, 1.3, 0, 0).rotateY(i * Math.PI / 4)); return fusion(P); }
// cabane du conducteur : morceaux par matériau
export function cabane(aj) {
  aj('pierre', boite(2.7, 1.5, 2.5, '#8f8a86', 0, -0.55, 0)); aj('planches', boite(2.4, 2.1, 2.2, '#8a5a38', 0, 1.2, 0)); const tri = new THREE.Shape(); tri.moveTo(-1.2, 0); tri.lineTo(1.2, 0); tri.lineTo(0, 0.72); tri.closePath(); aj('planches', teinte(new THREE.ExtrudeGeometry(tri, { depth: 2.2, bevelEnabled: false }).translate(0, 2.25, -1.1), '#7a4f31'));
  for (const s of [-1, 1]) { aj('bardeaux', boite(1.78, 0.13, 3, '#8a7a68', s * 0.77, 2.63, 0, 0, 0, -s * 0.54)); }
  const fen = (x, z, ry, w) => { const O = g => g.rotateY(ry).translate(x, 1.45, z); aj('uni', O(boite(w + 0.14, 1.0, 0.07, '#e6e0d2'))); aj('verre', O(boite(w, 0.86, 0.1, '#33424e'))); aj('uni', O(boite(0.05, 0.86, 0.12, '#e6e0d2'))); aj('uni', O(boite(w + 0.1, 0.16, 0.18, '#7a5236', 0, -0.6, 0.1))); }; fen(0, 1.1, 0, 1.5); fen(1.2, 0.1, Math.PI / 2, 1.2); fen(-1.2, 0.1, -Math.PI / 2, 1.2); aj('planches', boite(0.85, 1.8, 0.08, '#4b3324', 0, 1.0, -1.12)); aj('uni', tube(V(0.5, 2.6, -0.5), V(0.5, 3.6, -0.5), 0.09, 0.09, C.acierS, 7));
}

// ── panneaux : toutes les inscriptions dans une seule texture
const TX = []; let atlas = null, mes = null; const POL = 'Futura, "Jost", "Avenir Next", "Century Gothic", sans-serif', large = t => { mes ||= document.createElement('canvas').getContext('2d'); mes.font = `700 38px ${POL}`; return Math.min(1000, mes.measureText(t).width + 16); }; const LG = 48, HL = 48, RP = 1024 / HL;
export const ligne = t => { let i = TX.indexOf(t); if (i < 0) i = TX.push(t) - 1; return i; };
export function texture() { if (atlas) return atlas; return atlas = toile(1024, LG * HL, (g, w) => { g.clearRect(0, 0, w, LG * HL); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; TX.forEach((t, i) => { let s = 38; const police = () => { g.font = `700 ${s}px ${POL}`; }; police(); while (g.measureText(t).width > w - 24) { s -= 2; police(); } g.fillText(t, w / 2, i * HL + 26); }); }); }
export function ecriteau(t, h, x, y, z, ry = 0, c = '#ffffff', larg = 0) { const i = ligne(t), px = large(t); if (larg) h = Math.min(h, larg * HL / px); const W = h * px / HL, k = px / 1024, g = teinte(new THREE.PlaneGeometry(W, h), c), u = g.attributes.uv; for (let j = 0; j < u.count; j++) u.setXY(j, 0.5 + (u.getX(j) - 0.5) * k, 1 - (i + 1 - u.getY(j)) / LG); return g.rotateY(ry).translate(x, y, z); }
export const reunir = L => mergeGeometries(L.map(g => g.index ? g.toNonIndexed() : g));

// ── défis : arche gonflable de départ, oriflammes, portique d'arrivée, portes
const ARC = [[-3.35, -0.5, 0], [-3.35, 1.2, 0], [-3.35, 2.9, 0], [-3.05, 3.95, 0], [-2.1, 4.4, 0], [0, 4.45, 0], [2.1, 4.4, 0], [3.05, 3.95, 0], [3.35, 2.9, 0], [3.35, 1.2, 0], [3.35, -0.5, 0]];
function boudin(r, c, u0 = 0, u1 = 1, n = 72, bosses = 26) { // toile gonflée : la section se pince à chaque couture
  const k = new THREE.CatmullRomCurve3(ARC.map(p => V(...p)), false, 'catmullrom', 0.5), g = new THREE.BufferGeometry(), P = [], N = [], I = [], m = 12; for (let i = 0; i <= n; i++) { const u = lerp(u0, u1, i / n), p = k.getPointAt(u), t = k.getTangentAt(u), a = V(-t.y, t.x, 0), R = r * (0.955 + 0.045 * Math.abs(Math.sin(u * bosses * Math.PI))); for (let j = 0; j <= m; j++) { const h = j / m * 6.28318, ca = Math.cos(h), sa = Math.sin(h); P.push(p.x + a.x * ca * R, p.y + a.y * ca * R, sa * R); N.push(a.x * ca, a.y * ca, sa); } }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j; I.push(a, a + 1, a + m + 1, a + 1, a + m + 2, a + m + 1); } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return teinte(g, c);
}
export const arche = () => fusion([boudin(0.44, '#ffffff')]);
export function archeFixe() { // bandes blanches, lests, haubans
  const P = []; for (const [a, b] of [[0.105, 0.17], [0.262, 0.285], [0.715, 0.738], [0.83, 0.895]]) P.push(boudin(0.452, C.blanc, a, b, 6)); for (const s of [-1, 1]) { P.push(coque(1.3, 1.2, 0.35, [[-0.5, 0, C.noir], [0.1, 0, C.noir], [0.2, 0.1, '#3a4048']], 3).translate(s * 3.35, 0, 0)); for (const z of [-1, 1]) P.push(tube(V(s * 3.45, 3, 0), V(s * 4.3, -0.1, z * 1.9), 0.014, 0.014, C.blanc, 3), doux(0.14, 0.2, 0.14, 0.04, C.jaune, s * 4.3, 0, z * 1.9)); } return fusion(P);
}
export function oriflammes(x0, h = 5) { // voile en aile de part et d'autre
  const P = []; for (const s of [-1, 1]) { const n = 12, V0 = [], I = [], bx = x0 * s; for (let i = 0; i <= n; i++) { const f = i / n, y = 1 + f * (h - 1), w = 0.92 * Math.pow(Math.sin(Math.PI * clamp(0.14 + f * 0.84)), 0.6), z = Math.sin(f * 5) * 0.06; V0.push(bx + s * Math.pow(f, 3) * 0.5, y, 0, bx + s * (0.05 + w), y - 0.16, z); if (i < n) { const a = i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V0, 3)); g.setIndex([...I, ...I.slice().reverse()]); P.push(teinte(versPlat(g), '#ffffff')); P.push(tuyau([[bx, -0.4, 0], [bx, 2.5, 0], [bx + s * 0.1, 4, 0], [bx + s * 0.55, h + 0.02, 0]], 0.03, '#8a8f94', 10, 5)); } return fusion(P);
}
const versPlat = g => { g = g.toNonIndexed(); g.computeVertexNormals(); return g; };
export function portique() {
  const P = []; for (const s of [-1, 1]) { P.push(...treillis(V(s * 6, -0.6, 0), V(s * 6, 5.3, 0), 0.2, C.acier, 0.62), coque(1.5, 1.5, 0.3, [[-0.8, 0, C.noir], [0.14, 0, C.noir], [0.24, 0.1, '#3a4048']], 2).translate(s * 6, 0, 0), coque(0.8, 0.8, 0.25, [[0.2, 0, '#a83a2d'], [1.9, 0, '#c04535'], [1.96, 0.08, C.blanc]], 3).translate(s * 6, 0, 0)); } P.push(...treillis(V(-6.2, 5.3, 0), V(6.2, 5.3, 0), 0.2, C.acier, 0.62));
  P.push(doux(11.2, 1.12, 0.06, 0.02, '#16324a', 0, 4.42, 0)); for (const z of [-1, 1]) for (const s of [-1, 1]) for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) P.push(boite(0.28, 0.28, 0.01, '#f2ede2', s * (3.45 + i * 0.28), 4 + j * 0.28, z * 0.034)); return fusion(P);
}
export function piquet() { return fusion([teinte(new THREE.CylinderGeometry(0.04, 0.045, 1.72, 8).translate(0, 1.06, 0), '#ffffff'), teinte(new THREE.SphereGeometry(0.042, 8, 4, 0, 6.2832, 0, 1.5708).translate(0, 1.92, 0), '#ffffff'), teinte(new THREE.CylinderGeometry(0.055, 0.075, 0.5, 8).translate(0, -0.02, 0), '#3a3f45'), teinte(new THREE.CylinderGeometry(0.052, 0.052, 0.1, 8).translate(0, 0.98, 0), '#e8e8e8')]); }
export function panneau() { // porte de géant ou de descente : toile tendue entre deux piquets
  const P = []; for (const s of [-1, 1]) P.push(teinte(new THREE.CylinderGeometry(0.03, 0.034, 1.75, 7).translate(s * 0.42, 1.02, 0), '#ffffff'), teinte(new THREE.CylinderGeometry(0.045, 0.06, 0.45, 7).translate(s * 0.42, -0.02, 0), '#3a3f45'));
  const nx = 8, ny = 4; for (const f of [1, -1]) { const g = new THREE.PlaneGeometry(0.86, 0.72, nx, ny), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), b = 1 - Math.pow(x / 0.43, 2); p.setZ(i, 0.07 * b * Math.sin(y * 4 + 1) + 0.03 * Math.sin(x * 14) * b); p.setY(i, y - 0.035 * b * (y > 0 ? 1 : -0.6)); } g.computeVertexNormals(); teinte(g, '#ffffff'); const k = g.attributes.color; for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i)) < 0.08) k.setXYZ(i, 0.86, 0.86, 0.86); if (f < 0) { const I = Array.from(g.index.array); g.setIndex(I.reverse()); g.attributes.normal.array.forEach((v, i, a) => { a[i] = -v; }); } P.push(g.translate(0, 1.4, 0)); } return fusion(P);
}

// ── snowpark : fanions, rails, box, troncs (axe +z, dessus à y = 0)
export function fanion(H, s) { const g = new THREE.PlaneGeometry(0.5, 0.34, 6, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = p.getX(i) / 0.5 + 0.5; p.setXYZ(i, s * (0.03 + f * 0.5), H - 0.2 + p.getY(i) * (1 - f * 0.85) - f * 0.05, Math.sin(f * 5) * 0.05); } const a = teinte(versPlat(g), '#d9562b'), b = a.clone(); const q = b.attributes.position; for (let i = 0; i < q.count; i += 3) { const v = [q.getX(i), q.getY(i), q.getZ(i)]; q.setXYZ(i, q.getX(i + 1), q.getY(i + 1), q.getZ(i + 1)); q.setXYZ(i + 1, ...v); } b.computeVertexNormals(); return [a, b, tube(V(0, -0.4, 0), V(s * 0.03, H, 0), 0.028, 0.02, '#c9a366', 6), ...[0.35, 0.8, 1.25].map(y => teinte(new THREE.CylinderGeometry(0.031, 0.031, 0.025, 6).translate(s * 0.012, y, 0), '#8f6f3e'))]; }
export function module(t, L, aj) {
  if (t === 'poutre') { const n = Math.round(L / 0.3); for (let i = 0; i < n; i++) aj('planches', boite(0.74 + 0.05 * Math.sin(i * 7.3), 0.055, 0.26, ['#a9825a', '#9c7650', '#b58e64'][i % 3], 0, -0.028, ((i + 0.5) / n - 0.5) * L, 0.02 * Math.sin(i * 3.1))); for (const s of [-1, 1]) aj('planches', boite(0.1, 0.14, L * 1.01, '#6e5038', s * 0.24, -0.125, 0)); return; }
  const g = new THREE.CylinderGeometry(0.2, 0.27, L, 14, 14, true).rotateX(Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getY(i), p.getX(i)), z = p.getZ(i), k = 1 + 0.05 * Math.sin(a * 5 + z * 0.8) + 0.03 * Math.sin(a * 9 - z * 2); p.setXY(i, p.getX(i) * k, p.getY(i) * k - 0.24); } g.computeVertexNormals(); aj('planches', degrade(g, ['#7a5a42', '#b98c66']));
  for (const s of [-1, 1]) { const r = s > 0 ? 0.2 : 0.27; aj('uni', teinte(new THREE.CylinderGeometry(r * 0.97, r * 0.97, 0.02, 14).rotateX(Math.PI / 2).translate(0, -0.24, s * L / 2), '#c99f6c')); aj('uni', teinte(new THREE.CylinderGeometry(r * 0.5, r * 0.5, 0.025, 12).rotateX(Math.PI / 2).translate(0.01, -0.24, s * L / 2), '#b08350')); }
  for (let i = 0; i < 4; i++) { const s = i % 2 ? 1 : -1; aj('planches', tube(V(s * 0.16, -0.25, (i / 4 - 0.35) * L), V(s * 0.42, -0.12, (i / 4 - 0.33) * L), 0.05, 0.03, '#5a4030', 6)); } for (let i = 0; i < 7; i++) aj('uni', doux(0.16, 0.04, L * 0.08, 0.018, '#6f8c3c', (i % 2 ? 1 : -1) * 0.19, -0.15, ((i + 0.5) / 7 - 0.5) * L));
}
export const pied = (t, H) => [-1, 1].map(s => t === 'tronc' ? tube(V(s * 0.42, -0.3, 0), V(-s * 0.2, H - 0.12, 0), 0.075, 0.06, '#5e4128', 7) : tube(V(s * 0.3, -0.4, 0), V(s * 0.24, H - 0.1, 0), 0.06, 0.055, '#6e5038', 6));
export function ballon() { // ballon captif au-dessus d'une arche : se repère de loin
  const pr = []; for (let i = 0; i <= 18; i++) { const a = i / 18 * Math.PI, r = Math.sin(a), y = -Math.cos(a); pr.push(new THREE.Vector2(0.72 * r * (y < 0 ? 1 - 0.22 * y * y : 1) + 0.001, y * 0.86)); } const g = new THREE.LatheGeometry(pr, 24).translate(0, 2.6, 0), p = g.attributes.position; teinte(g, '#ffffff'); const k = g.attributes.color; for (let i = 0; i < p.count; i++) { const s = 1 - 0.1 * Math.pow(Math.abs(Math.cos(Math.atan2(p.getZ(i), p.getX(i)) * 4)), 6); k.setXYZ(i, s, s, s); }
  return fusion([g, teinte(new THREE.CylinderGeometry(0.1, 0.06, 0.16, 8).translate(0, 1.72, 0), '#8a8f94'), tube(V(0, 1.7, 0), V(-0.9, 0, 0), 0.012, 0.012, '#d8d4ca', 3), tube(V(0, 1.7, 0), V(0.9, 0, 0), 0.012, 0.012, '#d8d4ca', 3)]);
}
export function jalon() { return fusion([tube(V(0, -0.4, 0), V(0, 0.92, 0), 0.065, 0.06, '#8a6242', 7), teinte(new THREE.CylinderGeometry(0.068, 0.068, 0.17, 7).translate(0, 0.72, 0), '#ffffff'), teinte(new THREE.ConeGeometry(0.075, 0.08, 7).translate(0, 0.96, 0), '#6e4c32')]); }
// panneau de départ d'un sentier : deux poteaux, une planche peinte à la couleur du niveau
export function pancarte(c) { const P = []; for (const s of [-1, 1]) P.push(tube(V(s * 1.05, -0.5, 0), V(s * 1.05, 2.05, 0), 0.075, 0.065, '#7a5638', 7)); P.push(doux(2.5, 0.52, 0.07, 0.02, c, 0, 1.62, 0), doux(2.5, 0.05, 0.09, 0.015, '#efe6d2', 0, 1.91, 0), doux(2.5, 0.05, 0.09, 0.015, '#efe6d2', 0, 1.33, 0)); for (const s of [-1, 1]) P.push(boite(1.5, 0.05, 0.3, '#7a5638', s * 0.68, 2.2, 0, 0, 0, -s * 0.24)); return fusion(P); }
export function clarine() { // cloche de vache : corps évasé en laiton, courroie de cuir
  const pr = [[0.02, 0.34], [0.12, 0.34], [0.16, 0.3], [0.185, 0.2], [0.21, 0.08], [0.25, 0], [0.225, 0], [0.15, 0.2]].map(q => new THREE.Vector2(...q)), g = new THREE.LatheGeometry(pr, 18), P = [teinte(g, '#e2ab3a')]; P.push(teinte(new THREE.TorusGeometry(0.235, 0.014, 5, 18).rotateX(Math.PI / 2).translate(0, 0.02, 0), '#f6d27a'), teinte(new THREE.TorusGeometry(0.175, 0.01, 5, 18).rotateX(Math.PI / 2).translate(0, 0.25, 0), '#a8741c'), teinte(new THREE.SphereGeometry(0.06, 8, 6).translate(0, -0.02, 0), '#7a4a1c'), teinte(new THREE.TorusGeometry(0.17, 0.04, 6, 16, Math.PI).scale(1, 1.2, 1.7).translate(0, 0.33, 0), '#8a3a2a'), doux(0.09, 0.07, 0.15, 0.02, '#e6c26a', 0, 0.53, 0)); return fusion(P); }
export function banc() { const P = [boite(1.9, 0.07, 0.4, '#a9825a', 0, 0.46, 0), boite(1.9, 0.26, 0.05, '#a9825a', 0, 0.8, -0.24, 0, -0.15)]; for (const s of [-1, 1]) P.push(boite(0.1, 0.46, 0.38, '#6e5038', s * 0.75, 0.22, 0), boite(0.08, 0.5, 0.06, '#6e5038', s * 0.75, 0.68, -0.24, 0, -0.15)); return P; }
export function ratelier(n) { const P = [tuyau([[-n * 0.42, -0.2, 0], [-n * 0.42, 0.78, 0], [n * 0.42, 0.78, 0], [n * 0.42, -0.2, 0]], 0.04, C.acierS, 30, 6, 0.05)]; ['#d8402f', '#2f7fb8', '#e8b23a', '#3f9a6c', '#e6e3da'].slice(0, n).forEach((c, i) => P.push(veloSimple(c).scale(1.2, 1.2, 1.2).translate((i - (n - 1) / 2) * 0.72, 0, i % 2 ? 0.2 : -0.25))); return P; }
