// Les formes du paddle : la planche, ses accessoires, la pagaie simple, le sac de portage
import * as THREE from 'three'; import { lerp } from './util.js?v=14'; import { V, col, teinte, fusion, tube } from './formes.js?v=14'; import { doux, tuyau } from './structures.js?v=14'; import { TEINTE } from './costume.js?v=14'; import { BATEAUX, demiLargeur } from './flotte.js?v=14';
export const PONT = 0.172, LP = 1.78;   // hauteur du dessus de la planche, longueur de la pagaie
const T = TEINTE;
// ── la planche : plate, bords ronds, nez relevé ; tapis rainuré, filet élastique à l'avant, poignée, aileron
const releve = f => f > 0 ? 0.17 * Math.pow(f, 3.2) : 0.035 * Math.pow(-f, 3); export const haut = (F, f) => PONT + releve(f);
export function planche(B = BATEAUX.paddle) {
  const F = B.forme, C = { ...TEINTE, ...B.teintes }, K = Object.fromEntries(['pont', 'fonce', 'bande', 'petrole'].map(k => [k, col(C[k])])), NP = 6, NR = 6, N = 2 * (NP + NR);
  const fs = Array.from({ length: 53 }, (_, i) => Math.sin((i / 52 * 2 - 1) * Math.PI / 2) * 0.5 + (i / 52 * 2 - 1) * 0.5);
  const pt = (f, k) => { const w = demiLargeur(F, f), h = F.plat * Math.max(0.12, Math.sqrt(1 - Math.pow(Math.abs(f), 9))), r = Math.min(h, w), m = w - r, y = haut(F, f) - F.plat * 0.5 - h * 0.5, z = f * F.L; k %= N; if (k < NP) return V(lerp(m, -m, k / NP), y + h, z); k -= NP; if (k < NR) { const a = Math.PI / 2 + k / NR * Math.PI; return V(-m + Math.cos(a) * r, y + Math.sin(a) * h, z); } k -= NR; if (k < NP) return V(lerp(-m, m, k / NP), y - h, z); k -= NP; const a = -Math.PI / 2 + k / NR * Math.PI; return V(m + Math.cos(a) * r, y + Math.sin(a) * h, z); };
  const P = fs.map(f => Array.from({ length: N }, (_, k) => pt(f, k))), nm = P.map((R, i) => R.map((p, k) => P[Math.min(P.length - 1, i + 1)][k].clone().sub(P[Math.max(0, i - 1)][k]).cross(R[(k + 1) % N].clone().sub(R[(k + N - 1) % N])).normalize())); if (nm[26][3].y < 0) nm.forEach(R => R.forEach(n => n.negate()));
  const pos = [], no = [], cl = []; for (let i = 0; i < 52; i++) for (let k = 0; k < N; k++) { const f = (fs[i] + fs[i + 1]) / 2, des = k < NP, bord = k >= NP && k < NP + NR || k >= 2 * NP + NR; let c = des ? K.pont : bord ? K.fonce : K.petrole; if (des && f > 0.82) c = K.fonce; else if (des && f > 0.755) c = K.bande; else if (des && f < -0.9) c = K.fonce; if (bord && (k === NP + 2 || k === NP + 3 || k === N - 3 || k === N - 4)) c = K.bande; for (const [u, v] of [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]]) { const p = P[i + u][(k + v) % N], n = nm[i + u][(k + v) % N]; pos.push(p.x, p.y, p.z); no.push(n.x, n.y, n.z); cl.push(c.r, c.g, c.b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(no, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); return g;
}
export function accessoires(B = BATEAUX.paddle) {
  const F = B.forme, C = { ...TEINTE, ...B.teintes }, L = F.L, y = z => haut(F, z / L), P = [];
  // tapis : des lattes de mousse en travers, plus foncées une fois sur deux, coins adoucis aux deux bouts
  const n = 30, z0 = -1.02, z1 = 0.56; for (let i = 0; i < n; i++) { const z = lerp(z0, z1, (i + 0.5) / n), b = Math.min(i, n - 1 - i), w = (demiLargeur(F, z / L) - 0.085) * (b < 1 ? 0.84 : b < 2 ? 0.94 : 1); P.push(doux(w * 2, 0.014, (z1 - z0) / n * 0.86, 0.005, i % 6 === 5 ? C.bande : C.fonce, 0, y(z) + 0.004, z)); }
  P.push(tuyau([[-0.075, y(-0.1), -0.1], [-0.06, y(-0.1) + 0.045, -0.1], [0.06, y(-0.1) + 0.045, -0.1], [0.075, y(-0.1), -0.1]], 0.014, T.noir, 14, 6));
  // filet élastique croisé et sac étanche à l'avant
  const q = [[0.24, 0.72], [0.235, 0.9], [0.2, 1.08]]; for (const s of [-1, 1]) { for (const [x, z] of q) P.push(teinte(new THREE.CylinderGeometry(0.02, 0.024, 0.016, 10).translate(s * x, y(z) + 0.008, z), T.noir)); for (let i = 0; i < 2; i++) { const [a, b] = q[i], [c, d] = q[i + 1]; P.push(tuyau([[s * a, y(b) + 0.018, b], [0, y((b + d) / 2) + 0.075, (b + d) / 2], [-s * c, y(d) + 0.018, d]], 0.006, T.noir, 12, 5)); } }
  P.push(teinte(new THREE.CapsuleGeometry(0.06, 0.2, 5, 12).rotateZ(Math.PI / 2).translate(0, y(0.9) + 0.06, 0.9), '#e8b02e'), teinte(new THREE.CylinderGeometry(0.022, 0.036, 0.04, 10).rotateZ(-Math.PI / 2).translate(0.165, y(0.9) + 0.06, 0.9), T.noir));
  // anneau du leash, valve, aileron
  P.push(teinte(new THREE.TorusGeometry(0.026, 0.008, 6, 14).translate(0, y(-1.4) + 0.022, -1.4), '#c9ced2'), teinte(new THREE.CylinderGeometry(0.03, 0.034, 0.012, 12).translate(-0.13, y(-1.22) + 0.006, -1.22), T.noir), teinte(new THREE.SphereGeometry(1, 10, 8).scale(0.011, 0.13, 0.085).rotateX(-0.45).translate(0, PONT - 0.2, -1.2), T.noir)); return fusion(P);
}
// pagaie simple, pointe de la pelle en 0, le long de +y : pelle en goutte, manche, olive
export function pagaieSimple() {
  const P = [tube(V(0, 0.3, 0), V(0, LP - 0.02, 0), 0.0165, 0.0155, T.noir, 10), tube(V(0, 0.4, 0), V(0, 0.44, 0), 0.0205, 0.0205, T.pont, 10), tube(V(0, 1.02, 0), V(0, 1.2, 0), 0.0195, 0.0195, T.gris, 10), teinte(new THREE.CapsuleGeometry(0.019, 0.085, 4, 10).rotateZ(Math.PI / 2).translate(0, LP, 0), T.gris)];
  const U = 18, W = 8, lar = u => 0.112 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + u * 0.8)), 0.7) + 0.012, p = [], c = []; for (const face of [1, -1]) for (let i = 0; i < U; i++) for (let k = 0; k < W; k++) { const q = (a, b) => { const u = (1 - Math.cos((i + a) / U * Math.PI)) / 2, v = (k + b) / W * 2 - 1, w = lar(u) * (i + a < 0.5 ? 0.62 : 1); return [v * w, u * 0.42, 0.03 * (1 - u) * (1 - u) + 0.016 * v * v - 0.008 * (1 - Math.abs(v)) * u + face * 0.005]; }, A = [q(0, 0), q(1, 0), q(1, 1), q(0, 1)], kc = col(i < 5 ? T.coque : i === 5 ? T.pont : T.pagaie); for (const n of face > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) { p.push(...A[n]); c.push(kc.r, kc.g, kc.b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); P.push(g); return fusion(P);
}
// dégonflé : un grand sac de portage, la planche roulée qui dépasse, la pagaie démontée sur le côté
export function sacPlanche() {
  const C = { ...TEINTE, ...BATEAUX.paddle.teintes }, P = [doux(0.34, 0.66, 0.2, 0.06, C.petrole, 0, -0.02, -0.05), doux(0.26, 0.3, 0.05, 0.022, C.fonce, 0, -0.12, -0.16), doux(0.3, 0.05, 0.215, 0.02, C.bande, 0, 0.14, -0.05), teinte(new THREE.CylinderGeometry(0.105, 0.105, 0.22, 20).translate(0, 0.36, -0.05), C.pont), teinte(new THREE.TorusGeometry(0.07, 0.008, 5, 22).rotateX(Math.PI / 2).translate(0, 0.471, -0.05), C.fonce), teinte(new THREE.TorusGeometry(0.035, 0.008, 5, 16).rotateX(Math.PI / 2).translate(0, 0.471, -0.05), C.fonce), teinte(new THREE.CylinderGeometry(0.108, 0.108, 0.03, 20).translate(0, 0.42, -0.05), C.fonce)];
  P.push(tube(V(0.2, -0.3, -0.06), V(0.2, 0.42, -0.06), 0.0165, 0.0165, T.noir, 8), teinte(new THREE.SphereGeometry(1, 12, 8).scale(0.085, 0.2, 0.014).rotateY(0.5).translate(0.2, 0.56, -0.06), TEINTE.pagaie));
  for (const x of [-1, 1]) P.push(tuyau([[x * 0.09, 0.14, 0.05], [x * 0.125, 0.225, 0.16], [x * 0.14, 0.17, 0.33], [x * 0.14, 0.02, 0.385], [x * 0.17, -0.12, 0.33], [x * 0.21, -0.16, 0.19]], 0.018, '#2d3a42', 14, 6)); return fusion(P);
}
