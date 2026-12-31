// Ouvrages du domaine : télésièges, télécabine, téléphérique, pylônes, gares, arches, portes. Géométrie seule, posée par decor.js et main.js
import { C, pince } from './remontees.js?v=23'; export { siege, benne, pylone, pyloneTreillis, pyloneLoin, gare, poulie, cabane, archeFixe, portique, pancarte, banc } from './remontees.js?v=23';
import { doux, degrade, tuyau, roue, coque, HL } from './structures.js?v=23'; export { doux, tuyau, coque, treillis, ligne, texture, ecriteau, reunir, arche, oriflammes, fanion, ballon } from './structures.js?v=23';
import { THREE, V, col, teinte, fusion, boite, tube, profil } from './geo.js?v=23'; import { lerp } from './util.js?v=23';
export const COULEURS = C;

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
// ── vélo de route : tubes fins, cintre courbé, jantes hautes, pas de suspension ; mêmes pièces, autres repères
export const VR = { ar: [0.342, -0.47], av: [0.342, 0.567], bb: [0.28, -0.06], ax: [0, 0.6, -0.165], pa: [0, 0.93, 0.36], main: [0.2, 0.985, 0.535], creux: [0.21, 0.845, 0.44] };
export function routeCadre() {
  const P = [profil([[0.9, 0.366, 0.025, 0.026], [0.84, 0.384, 0.027, 0.03], [0.745, 0.41, 0.028, 0.034], [0.715, 0.418, 0.026, 0.027]]), profil([[0.79, 0.395, 0.02, 0.034], [0.66, 0.27, 0.021, 0.034], [0.44, 0.075, 0.023, 0.037], [0.29, -0.055, 0.03, 0.036]], '#ffffff', 9), profil([[0.87, 0.372, 0.018, 0.024], [0.84, 0.2, 0.018, 0.02], [0.785, -0.19, 0.016, 0.02]], '#ffffff', 9), profil([[0.28, -0.06, 0.03, 0.036], [0.5, -0.125, 0.017, 0.028], [0.83, -0.217, 0.016, 0.024]], '#ffffff', 9), roue(0.036, 0.082, '#ffffff', 0, 0.28, -0.06, 12)];
  for (const s of [-1, 1]) P.push(profil([[0.285, -0.08, 0.009, 0.02, s * 0.032], [0.3, -0.24, 0.008, 0.015, s * 0.046], [0.342, -0.47, 0.008, 0.013, s * 0.06]], '#ffffff', 6), profil([[0.7, -0.175, 0.008, 0.012, s * 0.02], [0.55, -0.3, 0.007, 0.012, s * 0.04], [0.342, -0.47, 0.008, 0.013, s * 0.06]], '#ffffff', 6)); return fusion(P);
}
export function routePieces() {
  const N = C.noir, P = [profil([[0.83, -0.217, 0.0135, 0.018], [0.9, -0.236, 0.0135, 0.018]], '#1f2328', 8), profil([[0.912, -0.375, 0.026, 0.008], [0.916, -0.365, 0.062, 0.014], [0.914, -0.32, 0.066, 0.017], [0.91, -0.24, 0.038, 0.015], [0.908, -0.15, 0.018, 0.013], [0.905, -0.1, 0.01, 0.008]], N, 10),
    ...[0.056, 0.047, 0.038, 0.029].map((r, i) => roue(r, 0.006, i % 2 ? '#8d949a' : '#a4abb1', -0.026 - i * 0.0075, 0.342, -0.47, 14)), tube(V(-0.05, 0.37, -0.07), V(-0.042, 0.39, -0.46), 0.005, 0.005, '#4a4f55', 4), tube(V(-0.05, 0.19, -0.07), V(-0.042, 0.215, -0.44), 0.005, 0.005, '#4a4f55', 4), doux(0.016, 0.1, 0.026, 0.008, '#20252b', -0.056, 0.255, -0.455, 0, 0.2),
    profil([[0.62, 0.205, 0.034, 0.034], [0.55, 0.142, 0.036, 0.036], [0.5, 0.098, 0.036, 0.036]], '#f4efe2', 10).translate(0, 0.045, -0.042), profil([[0.665, 0.246, 0.018, 0.018], [0.625, 0.21, 0.03, 0.03]], '#2f7fb8', 9).translate(0, 0.045, -0.042)]; return fusion(P);   // bidon
}
export function routeAvant() {
  const P = [], N = '#1d2126'; for (const s of [-1, 1]) P.push(profil([[0.7, 0.424, 0.016, 0.024, s * 0.022], [0.62, 0.45, 0.011, 0.024, s * 0.042], [0.48, 0.495, 0.009, 0.019, s * 0.052], [0.342, 0.567, 0.008, 0.013, s * 0.058]], N, 8));
  P.push(roue(0.021, 0.05, N, 0, 0.705, 0.422, 9), doux(0.034, 0.034, 0.12, 0.01, N, 0, 0.93, 0.4, 0, 0.1), profil([[0.94, 0.353, 0.019, 0.019], [0.9, 0.366, 0.021, 0.021]], N, 8), tuyau([[-0.2, 0.945, 0.462], [-0.07, 0.94, 0.45], [0.07, 0.94, 0.45], [0.2, 0.945, 0.462]], 0.0125, '#1f2429', 10, 6));
  for (const s of [-1, 1]) P.push(tuyau([[s * 0.13, 0.944, 0.456], [s * 0.19, 0.946, 0.462], [s * 0.2, 0.945, 0.525], [s * 0.203, 0.895, 0.565], [s * 0.207, 0.828, 0.52], [s * 0.21, 0.815, 0.445], [s * 0.212, 0.818, 0.385]], 0.0165, '#f0ede2', 20, 7, 0.5), doux(0.032, 0.046, 0.085, 0.013, N, s * 0.2, 0.968, 0.555, 0, -0.35), tuyau([[s * 0.201, 0.962, 0.59], [s * 0.206, 0.9, 0.6], [s * 0.214, 0.845, 0.575]], 0.0065, '#aeb5bb', 7, 4)); return fusion(P);
}
export function routeRoue() {
  const T = (r, t, c, n, m) => teinte(new THREE.TorusGeometry(r, t, n, m).rotateY(Math.PI / 2), c), P = [T(0.329, 0.0135, '#22252a', 6, 32), roue(0.02, 0.09, '#3a4148', 0, 0, 0, 9)];
  P.push(teinte(new THREE.TorusGeometry(0.298, 0.022, 6, 32).rotateY(Math.PI / 2).scale(0.5, 1, 1), '#2b3138')); for (const x of [-1, 1]) for (let i = 0; i < 3; i++) P.push(boite(0.002, 0.012, 0.13, '#f0ede2', x * 0.0125, 0.298, 0).rotateX(i * 2.0944));
  for (let i = 0; i < 14; i++) { const a = i / 14 * 6.2832, x = i % 2 ? 1 : -1; P.push(tube(V(x * 0.03, Math.sin(a) * 0.018, Math.cos(a) * 0.018), V(0, Math.sin(a) * 0.282, Math.cos(a) * 0.282), 0.0022, 0.0022, '#aeb5bb', 3)); } return fusion(P);
}
export function routeSimple(c) { const g = routeCadre(), k = g.attributes.color, q = col(c); for (let i = 0; i < k.count; i++) if (k.getX(i) > 0.98 && k.getZ(i) > 0.98) k.setXYZ(i, q.r, q.g, q.b); return fusion([g, routePieces(), routeAvant(), veloPedalier().translate(0, VR.bb[0], VR.bb[1]), ...[VR.ar, VR.av].map(a => routeRoue().translate(0, a[0], a[1]))]); }
export function veloSimple(c) { const g = veloCadre(), k = g.attributes.color, q = col(c); for (let i = 0; i < k.count; i++) if (k.getX(i) > 0.98 && k.getZ(i) > 0.98) k.setXYZ(i, q.r, q.g, q.b); return fusion([g, veloPieces(), veloAvant(), veloPedalier().translate(0, VL.bb[0], VL.bb[1]), ...[VL.ar, VL.av].map(a => veloRoue(12).translate(0, a[0], a[1]))]); }

// ── véhicules, suspendus au câble (origine sur le câble, avant = +z, extérieur de la ligne = +x). q : 0 de près, 1 de loin
export function cabine(q) {   // télécabine huit places : coque arrondie, bandeau vitré, porte-skis
  const P = [], s = q ? 1 : 5; if (!q) pince(P); P.push(q ? tube(V(0, 0, 0), V(0.3, -1.4, 0), 0.06, 0.06, C.acierS, 4) : tuyau([[0.02, -0.02, 0], [0.3, -0.12, 0], [0.48, -0.46, 0], [0.42, -1.02, 0], [0, -1.36, 0]], 0.058, C.acier, 16, 7));
  if (!q) P.push(doux(0.34, 0.12, 1.1, 0.04, C.acierS, 0, -1.42, 0)); const J = C.jaune, K = C.jauneS;
  P.push(coque(1.82, 2.02, 0.42, [[-3.44, 0.3, C.noir], [-3.36, 0.14, C.noir], [-3.36, 0.12, K], [-3.05, 0.02, J], [-2.66, 0, J], [-2.66, 0.015, C.blanc], [-2.6, 0.015, C.blanc], [-2.6, 0.045, C.verre], [-1.82, 0.12, C.verreC], [-1.82, 0.08, J], [-1.7, 0.1, J], [-1.58, 0.24, C.blanc], [-1.5, 0.5, C.blanc]], s)); if (q) return fusion(P);
  for (const x of [-1, 1]) for (const z of [-0.5, 0.5]) P.push(doux(0.035, 0.84, 0.06, 0.015, K, x * 0.835, -2.2, z, 0, 0, x * 0.09)); for (const z of [-1, 1]) P.push(doux(0.06, 0.84, 0.035, 0.015, K, 0, -2.2, z * 0.935, 0, z * -0.09));
  P.push(boite(0.012, 1.44, 0.022, C.noir, 0.905, -2.62, 0), doux(0.05, 0.05, 0.3, 0.02, C.acier, 0.92, -2.72, 0.2));
  P.push(doux(0.1, 0.1, 1.5, 0.03, C.noir, 0.95, -1.9, 0), tuyau([[0.92, -3.3, -0.7], [1.05, -3.35, -0.7], [1.05, -3.35, 0.7], [0.92, -3.3, 0.7]], 0.02, C.noir, 10, 4, 0.1), veloSimple('#2f7fb8').scale(1.1, 1.1, 1.1).rotateZ(-0.06).translate(1.06, -3.38, 0));
  return fusion(P);
}

// ── panneaux : toutes les inscriptions dans une seule texture
const RP = 1024 / HL;

// ── défis : arche gonflable de départ, oriflammes, portique d'arrivée, portes
export function piquet() { return fusion([teinte(new THREE.CylinderGeometry(0.04, 0.045, 1.72, 8).translate(0, 1.06, 0), '#ffffff'), teinte(new THREE.SphereGeometry(0.042, 8, 4, 0, 6.2832, 0, 1.5708).translate(0, 1.92, 0), '#ffffff'), teinte(new THREE.CylinderGeometry(0.055, 0.075, 0.5, 8).translate(0, -0.02, 0), '#3a3f45'), teinte(new THREE.CylinderGeometry(0.052, 0.052, 0.1, 8).translate(0, 0.98, 0), '#e8e8e8')]); }
export function panneau() { // porte de géant ou de descente : toile tendue entre deux piquets
  const P = []; for (const s of [-1, 1]) P.push(teinte(new THREE.CylinderGeometry(0.03, 0.034, 1.75, 7).translate(s * 0.42, 1.02, 0), '#ffffff'), teinte(new THREE.CylinderGeometry(0.045, 0.06, 0.45, 7).translate(s * 0.42, -0.02, 0), '#3a3f45'));
  const nx = 8, ny = 4; for (const f of [1, -1]) { const g = new THREE.PlaneGeometry(0.86, 0.72, nx, ny), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), b = 1 - Math.pow(x / 0.43, 2); p.setZ(i, 0.07 * b * Math.sin(y * 4 + 1) + 0.03 * Math.sin(x * 14) * b); p.setY(i, y - 0.035 * b * (y > 0 ? 1 : -0.6)); } g.computeVertexNormals(); teinte(g, '#ffffff'); const k = g.attributes.color; for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i)) < 0.08) k.setXYZ(i, 0.86, 0.86, 0.86); if (f < 0) { const I = Array.from(g.index.array); g.setIndex(I.reverse()); g.attributes.normal.array.forEach((v, i, a) => { a[i] = -v; }); } P.push(g.translate(0, 1.4, 0)); } return fusion(P);
}

// ── snowpark : fanions, rails, box, troncs (axe +z, dessus à y = 0)
export function module(t, L, aj) {
  if (t === 'poutre') { const n = Math.round(L / 0.3); for (let i = 0; i < n; i++) aj('planches', boite(0.74 + 0.05 * Math.sin(i * 7.3), 0.055, 0.26, ['#a9825a', '#9c7650', '#b58e64'][i % 3], 0, -0.028, ((i + 0.5) / n - 0.5) * L, 0.02 * Math.sin(i * 3.1))); for (const s of [-1, 1]) aj('planches', boite(0.1, 0.14, L * 1.01, '#6e5038', s * 0.24, -0.125, 0)); return; }
  const g = new THREE.CylinderGeometry(0.2, 0.27, L, 14, 14, true).rotateX(Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getY(i), p.getX(i)), z = p.getZ(i), k = 1 + 0.05 * Math.sin(a * 5 + z * 0.8) + 0.03 * Math.sin(a * 9 - z * 2); p.setXY(i, p.getX(i) * k, p.getY(i) * k - 0.24); } g.computeVertexNormals(); aj('planches', degrade(g, ['#7a5a42', '#b98c66']));
  for (const s of [-1, 1]) { const r = s > 0 ? 0.2 : 0.27; aj('uni', teinte(new THREE.CylinderGeometry(r * 0.97, r * 0.97, 0.02, 14).rotateX(Math.PI / 2).translate(0, -0.24, s * L / 2), '#c99f6c')); aj('uni', teinte(new THREE.CylinderGeometry(r * 0.5, r * 0.5, 0.025, 12).rotateX(Math.PI / 2).translate(0.01, -0.24, s * L / 2), '#b08350')); }
  for (let i = 0; i < 4; i++) { const s = i % 2 ? 1 : -1; aj('planches', tube(V(s * 0.16, -0.25, (i / 4 - 0.35) * L), V(s * 0.42, -0.12, (i / 4 - 0.33) * L), 0.05, 0.03, '#5a4030', 6)); } for (let i = 0; i < 7; i++) aj('uni', doux(0.16, 0.04, L * 0.08, 0.018, '#6f8c3c', (i % 2 ? 1 : -1) * 0.19, -0.15, ((i + 0.5) / 7 - 0.5) * L));
}
export const pied = (t, H) => [-1, 1].map(s => t === 'tronc' ? tube(V(s * 0.42, -0.3, 0), V(-s * 0.2, H - 0.12, 0), 0.075, 0.06, '#5e4128', 7) : tube(V(s * 0.3, -0.4, 0), V(s * 0.24, H - 0.1, 0), 0.06, 0.055, '#6e5038', 6));
export function jalon() { return fusion([tube(V(0, -0.4, 0), V(0, 0.92, 0), 0.065, 0.06, '#8a6242', 7), teinte(new THREE.CylinderGeometry(0.068, 0.068, 0.17, 7).translate(0, 0.72, 0), '#ffffff'), teinte(new THREE.ConeGeometry(0.075, 0.08, 7).translate(0, 0.96, 0), '#6e4c32')]); }
export function clarine() { // cloche de vache : corps évasé en laiton, courroie de cuir
  const pr = [[0.02, 0.34], [0.12, 0.34], [0.16, 0.3], [0.185, 0.2], [0.21, 0.08], [0.25, 0], [0.225, 0], [0.15, 0.2]].map(q => new THREE.Vector2(...q)), g = new THREE.LatheGeometry(pr, 18), P = [teinte(g, '#e2ab3a')]; P.push(teinte(new THREE.TorusGeometry(0.235, 0.014, 5, 18).rotateX(Math.PI / 2).translate(0, 0.02, 0), '#f6d27a'), teinte(new THREE.TorusGeometry(0.175, 0.01, 5, 18).rotateX(Math.PI / 2).translate(0, 0.25, 0), '#a8741c'), teinte(new THREE.SphereGeometry(0.06, 8, 6).translate(0, -0.02, 0), '#7a4a1c'), teinte(new THREE.TorusGeometry(0.17, 0.04, 6, 16, Math.PI).scale(1, 1.2, 1.7).translate(0, 0.33, 0), '#8a3a2a'), doux(0.09, 0.07, 0.15, 0.02, '#e6c26a', 0, 0.53, 0)); return fusion(P); }
export function ratelier(n) { const P = [tuyau([[-n * 0.42, -0.2, 0], [-n * 0.42, 0.78, 0], [n * 0.42, 0.78, 0], [n * 0.42, -0.2, 0]], 0.04, C.acierS, 30, 6, 0.05)]; ['#d8402f', '#2f7fb8', '#e8b23a', '#3f9a6c', '#e6e3da'].slice(0, n).forEach((c, i) => P.push(veloSimple(c).scale(1.2, 1.2, 1.2).translate((i - (n - 1) / 2) * 0.72, 0, i % 2 ? 0.2 : -0.25))); return P; }
