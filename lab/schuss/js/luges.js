// Luges : modèles et posture du lugeur. La physique est dans ski.js (MATERIEL, luge: 1), le squelette dans perso.js
import { THREE, V, teinte, fusion, facettes, boite, tube } from './geo.js?v=22';
import { lerp, damp } from './util.js?v=22';
const BOIS = '#c08a52', CLAIR = '#dcae74', FER = '#4a535c', NOIR = '#20262e';
// ligne brisée de tubes, pour les patins et l'arceau
const ligne = (P, r, c, seg = 6) => P.slice(1).map((p, i) => tube(V(...P[i]), V(...p), r, r, c, seg));
// coque ouverte : sections en U de z arrière à z avant ; w demi-largeur, b fond, h hauteur du bord. Une peau dehors, une dedans
function coque(S, ep, c) {
  const pos = [], U = (s, e) => [[-s.w + e, s.h], [-s.w * 0.86 + e, s.b + 0.05 + e], [-s.w * 0.6 + e * 0.5, s.b + e], [s.w * 0.6 - e * 0.5, s.b + e], [s.w * 0.86 - e, s.b + 0.05 + e], [s.w - e, s.h]].map(([x, y]) => [x, Math.min(y, s.h), s.z]);
  const quad = (a, b, d, e) => pos.push(...a, ...b, ...d, ...a, ...d, ...e), D = S.map(s => U(s, 0)), I = S.map(s => U(s, ep)), n = 5;
  for (let i = 0; i < S.length - 1; i++) { for (let k = 0; k < n; k++) { quad(D[i][k], D[i][k + 1], D[i + 1][k + 1], D[i + 1][k]); quad(I[i][k + 1], I[i][k], I[i + 1][k], I[i + 1][k + 1]); } quad(D[i][0], D[i + 1][0], I[i + 1][0], I[i][0]); quad(I[i][n], I[i + 1][n], D[i + 1][n], D[i][n]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); return teinte(facettes(g), c);
}
export const GEO_LUGE = {
  // luge de bois à patins cintrés ; couleurs fixes, pour garder le bois
  lugebois: () => { const P = []; for (const s of [-1, 1]) { const x = s * 0.2; P.push(...ligne([[x, 0.025, -0.56], [x, 0.02, 0.3], [x, 0.05, 0.46], [x, 0.13, 0.58], [x * 0.96, 0.24, 0.63], [x * 0.92, 0.3, 0.58]], 0.022, BOIS), boite(0.026, 0.012, 0.86, FER, x, 0.004, -0.13)); for (const z of [-0.4, 0.02, 0.34]) P.push(tube(V(x, 0.03, z), V(x * 0.86, 0.25, z), 0.02, 0.018, BOIS)); P.push(boite(0.03, 0.035, 0.98, BOIS, x * 0.86, 0.245, -0.03)); }
    for (const z of [-0.4, 0.02, 0.34]) P.push(tube(V(-0.18, 0.215, z), V(0.18, 0.215, z), 0.016, 0.016, BOIS)); P.push(tube(V(-0.185, 0.3, 0.58), V(0.185, 0.3, 0.58), 0.018, 0.018, BOIS));
    for (let i = 0; i < 5; i++) P.push(boite(0.066, 0.02, 1.02, i % 2 ? CLAIR : '#c9382c', (i - 2) * 0.083, 0.272, -0.03)); return fusion(P); },
  // luge de course : coque basse et couchée, deux patins d'acier
  lugecourse: () => { const P = []; for (const s of [-1, 1]) { const x = s * 0.19; P.push(...ligne([[x, 0.02, -0.56], [x, 0.015, 0.42], [x * 0.96, 0.06, 0.62], [x * 0.9, 0.16, 0.76]], 0.02, '#b9c2ca'), ...ligne([[x * 0.9, 0.16, 0.76], [x * 0.9, 0.17, 0.5]], 0.02, NOIR)); for (const z of [-0.32, 0.3]) P.push(boite(0.05, 0.1, 0.09, NOIR, x * 0.92, 0.07, z)); }
    P.push(coque([{ z: -0.72, w: 0.15, b: 0.15, h: 0.2 }, { z: -0.5, w: 0.21, b: 0.11, h: 0.19 }, { z: 0.1, w: 0.21, b: 0.1, h: 0.18 }, { z: 0.45, w: 0.14, b: 0.11, h: 0.16 }], 0.018, '#ffffff'), boite(0.05, 0.012, 0.9, NOIR, 0, 0.125, -0.15)); return fusion(P); },
  // bob en plastique : baquet, deux leviers de frein
  lugebob: () => { const P = [coque([{ z: -0.55, w: 0.25, b: 0.06, h: 0.25 }, { z: -0.42, w: 0.27, b: 0.025, h: 0.24 }, { z: 0.1, w: 0.26, b: 0.02, h: 0.2 }, { z: 0.45, w: 0.23, b: 0.04, h: 0.21 }, { z: 0.64, w: 0.17, b: 0.13, h: 0.25 }, { z: 0.72, w: 0.11, b: 0.24, h: 0.27 }], 0.022, '#ffffff'), boite(0.44, 0.17, 0.03, '#ffffff', 0, 0.155, -0.545), boite(0.34, 0.05, 0.32, NOIR, 0, 0.06, -0.24)]; for (const s of [-1, 1]) P.push(tube(V(s * 0.28, 0.1, 0.06), V(s * 0.31, 0.34, 0.14), 0.018, 0.016, NOIR), boite(0.05, 0.1, 0.1, NOIR, s * 0.28, 0.09, 0.04), boite(0.035, 0.018, 0.9, '#e8e4da', s * 0.14, 0.012, -0.05)); return fusion(P); },
  // bobsleigh à deux places, prêté sur la piste de glace : nez fuselé, deux paires de patins
  bobsleigh: () => { const P = [coque([{ z: -1.25, w: 0.33, b: 0.14, h: 0.46 }, { z: -1.1, w: 0.36, b: 0.1, h: 0.52 }, { z: 0, w: 0.37, b: 0.1, h: 0.56 }, { z: 0.55, w: 0.35, b: 0.1, h: 0.62 }, { z: 0.78, w: 0.33, b: 0.11, h: 0.6 }], 0.03, '#ffffff'), coque([{ z: 0.72, w: 0.335, b: 0.1, h: 0.42 }, { z: 1.2, w: 0.27, b: 0.13, h: 0.36 }, { z: 1.55, w: 0.15, b: 0.18, h: 0.3 }, { z: 1.68, w: 0.05, b: 0.22, h: 0.27 }], 0.02, '#ffffff')];
    const S = [[0.72, 0.335, 0.6], [1, 0.3, 0.56], [1.35, 0.22, 0.44], [1.6, 0.11, 0.33], [1.69, 0.03, 0.27]], pos = [], q = (a, b, c, d) => pos.push(...a, ...b, ...c, ...b, ...d, ...c); for (let i = 0; i < 4; i++) { const f = ([z, w, h]) => [[-w, h - 0.18, z], [-w * 0.6, h, z], [w * 0.6, h, z], [w, h - 0.18, z]], A = f(S[i]), B = f(S[i + 1]); for (let k = 0; k < 3; k++) q(A[k], B[k], A[k + 1], B[k + 1]); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); P.push(teinte(facettes(g), '#ffffff'));
    for (const s of [-1, 1]) { P.push(boite(0.02, 0.07, 2, '#f4f0e6', s * 0.372, 0.4, -0.25), tube(V(s * 0.36, 0.42, -1.2), V(s * 0.42, 0.72, -1.3), 0.02, 0.02, NOIR)); for (const [z0, z1] of [[-1.15, -0.45], [0.65, 1.25]]) P.push(...ligne([[s * 0.32, 0.02, z0], [s * 0.32, 0.015, z1], [s * 0.32, 0.09, z1 + 0.14]], 0.022, '#b9c2ca'), boite(0.06, 0.12, 0.2, NOIR, s * 0.31, 0.09, (z0 + z1) / 2)); } P.push(boite(0.5, 0.06, 1.5, NOIR, 0, 0.14, -0.4)); return fusion(P); },
};
// assise : hauteur du siège ; pied : hauteur et avancée des bottes ; couche : inclinaison du dos à pleine vitesse
export const ASSISE = { lugebois: { y: 0.28, py: 0.15, pz: 0.5, couche: 1.05 }, lugecourse: { y: 0.16, py: 0.13, pz: 0.6, couche: 1.28 }, lugebob: { y: 0.085, py: 0.08, pz: 0.46, couche: 0.8 }, bobsleigh: { y: 0.19, py: 0.18, pz: 0.62, couche: 0.32 } };
// Posture assise. Rend le bassin, l'inclinaison du dos (av : vers l'avant) et du côté (tilt), les pieds et les mains. +x est à gauche du lugeur
export function posture(S, a, L, W, ro, dt, t) {
  const g = ASSISE[L.geo], vol = a.air, u = Math.sin(t * 7), pr = a.sk; a.cl = damp(a.cl || 0, S.etat === 'sol' && !S.arret ? L.repos * Math.min(1, S.v / 9) : 0, 5, dt); const lie = Math.min(1, Math.max(a.cl, a.tk));
  const av = lerp(-0.12, -g.couche, lie) * (1 - 0.75 * a.br * (1 - lie * 0.4)) - 0.28 * a.br + S.fl * 0.32 * (S.etat === 'sol' ? 1 : 0) + pr * (0.18 + 0.16 * u) + vol * 0.2 + W.haut * 0.65 - W.bas * 0.5;
  const hip = V(ro * -0.14, g.y + 0.12 + vol * 0.03 + pr * 0.02, lerp(-0.22, -0.05, lie) - vol * 0.04), tilt = ro * 0.75;
  const pied = s => { const dedans = Math.max(0, -s * ro), f = Math.max(a.br, 0); let x = s * lerp(0.13, 0.1, lie), y = g.py, z = lerp(g.pz, g.pz + 0.12, lie); x += s * (f * 0.2 + dedans * 0.22); y = lerp(y, 0.02, Math.min(1, f + dedans * 0.8)); z += f * 0.12;
    if (pr > 0.01) { x = lerp(x, s * 0.3, pr); y = lerp(y, 0.02 + Math.max(0, Math.cos(t * 7)) * 0.1, pr); z = lerp(z, 0.36 - 0.2 * u, pr); }
    x += s * 0.42 * W.droite; y += 0.22 * W.droite; return { p: V(x, y, z), rx: lerp(-0.55, 0, pr) - f * 0.3, ry: s * (0.12 + f * 0.25 + 0.3 * W.droite) }; };
  const main = (s, at) => { const m = V(s * 0.26, g.y + 0.03, hip.z + lerp(0.12, 0.06, lie)); if (pr) m.lerp(V(s * 0.27, g.y + 0.06, hip.z + 0.2), pr); const w = (k, p) => { if (W[k] > 0.01) m.lerp(p, W[k]); };
    w('', at(s * 0.34, 1.02, 0.08)); w('droite', at(s * 0.76, 0.6, 0.05)); w('haut', V(s * 0.17, g.y + 0.1, 0.5)); w('bas', V(s * 0.2, g.y + 0.04, -0.5)); if (s > 0) w('gauche', at(0.42 + 0.06 * Math.sin(t * 9), 0.98 + 0.04 * Math.cos(t * 9), 0.02)); return m; };
  return { av, hip, tilt, pied, main, tete: -av * 0.72 };
}
