// Le traîneau et ses chiens en volumes : modèle, attelage animé, chiens au repos du chenil. La conduite est dans attelage.js
import { THREE, V, col, teinte, fusion, facettes, boite, tube, loft } from './geo.js?v=19'; import { scene, lam } from './gl.js?v=19'; import * as R from './relief.js?v=19'; import * as O from './ouvrages.js?v=19';
import { quadru, el, cone } from './betes.js?v=19'; import { matelas } from './bourg.js?v=19'; import { NICHES } from './village.js?v=19'; import { clamp, lerp, damp, wrap } from './util.js?v=19'; import { gerbe } from './effets.js?v=19';
const PI = Math.PI, BOIS = '#b9824c', FONCE = '#7a4c2e', ROUGE = '#c9382c';
// ── huskies : trois robes, harnais de couleur, queue en panache
export const ROBES = [{ n: 'gris', c: '#6f7a86', o: '#3b434d', h: '#c9382c' }, { n: 'noir', c: '#343840', o: '#22252b', h: '#2f6fa8' }, { n: 'roux', c: '#a8683c', o: '#6e4228', h: '#e0a22e' }];
export function husky({ c, o, h }) {
  const b = quadru({ L: 0.96, R: 0.2, W: 0.165, p: 0.4, rp: 0.036, co: 0.21, rc: 0.108, ac: 0.72, tw: 0.108, th: 0.112, tl: 0.26, c, cv: '#f1efea', cm: '#f4f2ee', masque: '#f4f2ee', or: [0.045, 0.13], oe: 0.2, coO: o, cp: '#f1efea' }), y = 0.51, P = [b.corps], t0 = [V(0, y + 0.1, -0.44), V(0, y + 0.24, -0.58), V(0, y + 0.4, -0.6), V(0, y + 0.5, -0.48), V(0, y + 0.48, -0.34)], r = [0.05, 0.085, 0.1, 0.085, 0.03];
  for (let i = 0; i < 4; i++) P.push(facettes(tube(t0[i], t0[i + 1], r[i], r[i + 1], i > 2 ? '#f4f2ee' : i > 1 ? c : o, 6))); P.push(facettes(el(0.12, 0.08, 0.3, o, 0, y + 0.135, -0.02)));   // manteau sombre sur le dos
  for (const s of [-1, 1]) { P.push(facettes(el(0.03, 0.022, 0.03, '#f4f2ee', s * 0.055, y + 0.355, 0.6))); P.push(boite(0.022, 0.05, 0.62, h, s * 0.168, y + 0.02, 0.02, 0, 0.06)); }   // sourcils clairs, sangles
  P.push(teinte(new THREE.TorusGeometry(0.178, 0.026, 5, 14).scale(0.98, 1.16, 1).rotateX(-0.25).translate(0, y + 0.02, 0.27), h), teinte(new THREE.TorusGeometry(0.17, 0.02, 5, 14).scale(1, 1.14, 1).translate(0, y, -0.06), h), boite(0.05, 0.022, 0.72, h, 0, y + 0.2, -0.05)); return { ...b, corps: fusion(P) };
}
// ── traîneau : patins relevés, nacelle à lattes, guidon cintré, chargement sous une bâche. Le musher se tient à l'origine, sur les patins
export function traineau() {
  const P = [], pt = (s, z, y) => [s * 0.29, y, z];
  for (const s of [-1, 1]) {
    P.push(O.tuyau([pt(s, -0.62, 0.05), pt(s, 0.4, 0.05), pt(s, 1.5, 0.05), pt(s, 2, 0.07), pt(s, 2.34, 0.24), pt(s, 2.44, 0.52)], 0.035, FONCE, 26, 6), boite(0.09, 0.03, 2.5, '#9aa4ae', s * 0.29, 0.012, 0.62), boite(0.13, 0.03, 0.46, '#2a2f36', s * 0.29, 0.1, -0.06));
    P.push(O.tuyau([pt(s, 0.46, 0.06), [s * 0.3, 0.55, 0.42], [s * 0.3, 1.02, 0.36], [s * 0.24, 1.22, 0.36], [0, 1.27, 0.38]], 0.032, BOIS, 20, 6)); for (const z of [0.95, 1.5, 1.98]) P.push(tube(V(s * 0.29, 0.07, z), V(s * 0.3, 0.42, z - 0.06), 0.028, 0.026, BOIS, 6));
    P.push(O.tuyau([[s * 0.3, 0.98, 0.37], [s * 0.33, 0.74, 0.95], [s * 0.33, 0.6, 1.5], [s * 0.3, 0.44, 2.1], [s * 0.29, 0.4, 2.36]], 0.026, BOIS, 20, 6), boite(0.045, 0.05, 1.75, BOIS, s * 0.29, 0.4, 1.3)); for (const z of [0.8, 1.2, 1.6]) P.push(tube(V(s * 0.3, 0.42, z), V(s * 0.33, 0.74 - (z - 0.95) * 0.24, z), 0.016, 0.016, BOIS, 5));
  }
  for (let i = 0; i < 5; i++) P.push(boite(0.085, 0.028, 1.72, i % 2 ? '#c89560' : BOIS, -0.22 + i * 0.11, 0.44, 1.3)); for (const z of [0.46, 0.95, 1.5, 1.98]) P.push(boite(0.64, 0.04, 0.05, FONCE, 0, 0.4, z)); P.push(boite(0.56, 0.05, 0.05, BOIS, 0, 0.75, 0.4), boite(0.5, 0.04, 0.3, '#3a3f46', 0, 0.09, 0.26));
  P.push(O.tuyau([[-0.29, 0.5, 2.43], [-0.2, 0.47, 2.66], [0, 0.46, 2.74], [0.2, 0.47, 2.66], [0.29, 0.5, 2.43]], 0.035, FONCE, 18, 6));   // arceau avant
  P.push(facettes(el(0.27, 0.23, 0.6, ROUGE, 0, 0.66, 1.42)), O.doux(0.5, 0.26, 0.34, 0.06, '#e8dcc0', 0, 0.6, 0.72), O.doux(0.46, 0.2, 0.3, 0.05, '#3f7a5a', 0, 0.58, 2.02)); for (const z of [1.1, 1.42, 1.74]) P.push(teinte(new THREE.TorusGeometry(z === 1.42 ? 0.262 : 0.232, 0.012, 4, 16).scale(1.02, 0.9, 1).translate(0, 0.66, z), '#4b3324')); P.push(teinte(new THREE.TorusGeometry(0.07, 0.02, 5, 10).translate(0.2, 0.95, 0.42), '#e8c46a'));
  P.push(boite(0.13, 0.03, 0.13, '#2a2f36', 0, 0.71, 2.06), boite(0.13, 0.03, 0.13, '#2a2f36', 0, 0.92, 2.06)); return fusion(P);
}
export const lanterne = () => teinte(new THREE.CylinderGeometry(0.05, 0.05, 0.18, 8).translate(0, 0.815, 2.06), '#ffe2a8');
const skisPoses = () => { const P = []; for (const s of [-1, 1]) P.push(boite(0.1, 0.03, 1.9, '#ffffff', s * 0.07, 0.93, 1.35, 0, 0.08), boite(0.1, 0.03, 0.22, '#ffffff', s * 0.07, 0.9, 2.38, 0, -0.45)); return fusion(P); };
let G = null, Sk = null, IC = [], IP = [], IL = null; const MAXC = 9;
export function creerTraineau() {
  const mat = lam({}, {}), mk = (g, n, c) => { const m = new THREE.InstancedMesh(g, mat, n); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; if (c) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); scene.add(m); return m; };
  G = new THREE.Group(); const a = new THREE.Mesh(traineau(), mat), l = new THREE.Mesh(lanterne(), lam({}, { lum: 0.9 })); a.castShadow = a.receiveShadow = true; Sk = new THREE.Mesh(skisPoses(), lam({ color: 0xf2b632 }, {})); Sk.castShadow = true; G.add(a, l, Sk); G.matrixAutoUpdate = false; scene.add(G);
  ROBES.forEach((r, i) => { const h = husky(r); HM = h; IC[i] = mk(h.corps, MAXC); IP[i] = mk(h.patte, MAXC * 4); }); IL = mk(teinte(new THREE.CylinderGeometry(1, 1, 1, 5).translate(0, 0.5, 0), '#ffffff'), 24, true);
}
let HM = null; const nb = [0, 0, 0], m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), q = new THREE.Quaternion(), qq = new THREE.Quaternion(), e3 = new THREE.Euler(), p3 = V(), s3 = V(), YY = V(0, 1, 0), u = V(), f = V(), r = V(), TC = 1.12;
// un chien : c = { x, y, z, cap, rob, ph, couche } ; v = sa vitesse
export function chien(c, v, dt, t) {
  c.ph += v * dt * 3.1 / 0.72; c.co = damp(c.co ?? c.couche, c.couche, 2.5, dt); const gal = clamp((v - 5) / 3), H = HM.h, s = Math.sin(c.cap), k = Math.cos(c.cap), pi = Math.atan(R.sol(c.x + s * 0.5, c.z + k * 0.5) - R.sol(c.x - s * 0.5, c.z - k * 0.5)) * (c.pont ? 0 : 0.8), saut = Math.abs(Math.sin(c.ph)) * lerp(0.02, 0.1, gal) * Math.min(1, v * 0.4), souf = Math.sin(t * (v > 1 ? 9 : 3.2) + c.ph0) * 0.006;
  const y = c.y + saut + souf - c.co * H * 0.74 * TC; m1.compose(p3.set(c.x, y, c.z), q.setFromEuler(e3.set(-pi + Math.sin(c.ph + 0.6) * 0.13 * gal - (c.saute || 0) * 0.35, c.cap, 0, 'YXZ')), s3.set(TC, TC, TC)); m1.elements[13] += (c.saute || 0) * 0.16; const n = nb[c.rob]++; if (n >= MAXC) return; IC[c.rob].setMatrixAt(n, m1);
  for (let i = 0; i < 4; i++) { const sx = i & 1 ? 1 : -1, sz = i & 2 ? 1 : -1, w = Math.min(1, v * 0.5), g = Math.sin(c.ph + (sz > 0 ? 0 : 2.4) + sx * 0.25) * 0.95, tr = Math.sin(c.ph + (sx * sz > 0 ? 0 : PI)) * 0.55, a = lerp(tr, g, gal) * w * (1 - c.co) - c.co * (sz > 0 ? 1.42 : 1.3); m2.compose(p3.set(sx * HM.px, H, sz * HM.pz), q.setFromEuler(e3.set(a, 0, 0)), s3.set(1, 1, 1)); IP[c.rob].setMatrixAt(n * 4 + i, m2.premultiply(m1)); }
}
const D = [], COUPLES = [[0, 1], [2, 0], [1, 2]]; for (let i = 0; i < 6; i++) D.push({ rob: COUPLES[i >> 1][i % 2], ph: i * 1.7, ph0: i * 1.3, couche: 0, cote: i % 2 ? 1 : -1, n: i >> 1, x: 0, y: 0, z: 0, cap: 0, tb: i }); export { D as equipe };
const REPOS = NICHES.map(([x, z, a], i) => ({ rob: i, ph: i, ph0: i * 2, couche: i === 1 ? 0 : 1, x: x + Math.sin(a) * 1.5 + Math.cos(a) * 0.4, z: z + Math.cos(a) * 1.5 - Math.sin(a) * 0.4, y: null, cap: a + 0.5 - i * 0.4, base: a + 0.5 - i * 0.4 }));
let nl = 0; const corde = (a, b, e, c) => { u.copy(b).sub(a); const L = u.length(); if (L < 0.01 || nl >= 24) return; q.setFromUnitVectors(YY, u.divideScalar(L)); IL.setMatrixAt(nl, m1.compose(a, q, s3.set(e, L, e))); IL.setColorAt(nl++, c); }, CL = col('#2f6fa8'), CT = col('#c9382c');
export function majTraineau(dt, t, A, J, conduit, cam, skis) {
  nb.fill(0); nl = 0; const loin = Math.hypot(A.x - cam.x, A.z - cam.z) > 280; G.visible = !loin;
  if (!loin) {
    f.set(Math.sin(A.cap), 0, Math.cos(A.cap)); u.set(A.n.x, A.n.y, A.n.z); f.addScaledVector(u, -f.dot(u)).normalize(); r.crossVectors(u, f); qq.setFromAxisAngle(p3.set(0, 0, 1), -A.roulis * 0.35); G.matrix.makeBasis(r, u, f); q.setFromRotationMatrix(G.matrix).multiply(qq); G.matrix.compose(p3.set(A.x, A.y + 0.02, A.z), q, s3.set(1.15, 1.15, 1.15)); G.matrixWorldNeedsUpdate = true; Sk.visible = conduit; if (skis) Sk.material.color.copy(skis);
    const av = V(0, 0.46, 2.74).applyMatrix4(G.matrix), N = A.P.map(p => V(p.x, p.y + 0.5, p.z)), pres = !conduit && Math.hypot(J.x - A.x, J.z - A.z) < 14;
    for (const c of D) { const P = A.P[c.n], s = Math.sin(P.cap), k = Math.cos(P.cap), e = c.cote * (0.42 + 0.05 * Math.sin(t * 1.1 + c.ph0) * Math.min(1, A.v)); c.x = P.x + k * e; c.z = P.z - s * e; c.pont = P.y > R.sol(P.x, P.z) + 0.2; c.y = c.pont ? P.y : lerp(P.y, R.sol(c.x, c.z), P.vy ? 0 : 0.9); c.cap = P.cap + (A.v < 0.3 ? Math.sin(t * 0.4 + c.ph0 * 2) * 0.16 : Math.sin(t * 1.7 + c.ph0) * 0.04); c.couche = A.arret && !pres && A.pose > 5 + c.ph0 * 1.5 && (c.ph0 * 3 | 0) % 3 ? 1 : 0; c.saute = pres && A.v < 0.3 ? Math.max(0, Math.sin(t * 5.2 + c.ph0 * 3)) * (Math.sin(t * 0.8 + c.ph0) > 0.3 ? 1 : 0) : 0; chien(c, A.v, dt, t);
      const dos = V(c.x - s * 0.52, c.y + 0.7 - (c.co || 0) * 0.3, c.z - k * 0.52), cou = V(c.x + s * 0.3, c.y + 0.74 - (c.co || 0) * 0.3, c.z + k * 0.3), arr = c.n === 2 ? av.clone().lerp(N[2], 0.35) : N[c.n + 1].clone().lerp(N[c.n], 0.35); corde(dos, arr, 0.014, CT); if (c.n) corde(cou, N[c.n].clone().add(V(s * 0.35, 0.08, k * 0.35)), 0.01, CL); if (A.v > 3 && Math.random() < 0.16 * (1.4 - R.dame(c.x, c.z)) * (1 - R.glace(c.x, c.z) * 0.8)) gerbe(c.x - s * 0.4, c.y + 0.06, c.z - k * 0.4, -s * 1.2, 0.8 + Math.random(), -k * 1.2, 0.15, 0.45, 0.5); }
    corde(av, N[2], 0.02, CL); corde(N[2], N[1], 0.02, CL); corde(N[1], N[0], 0.02, CL);
  }
  for (const c of REPOS) { if (Math.hypot(c.x - cam.x, c.z - cam.z) > 200) continue; c.y ??= R.sol(c.x, c.z); const dx = J.x - c.x, dz = J.z - c.z, d = Math.hypot(dx, dz); if (d < 9) c.couche = 0; else if (c.rob !== 1 && d > 14) c.couche = 1; const but = d < 12 ? Math.atan2(dx, dz) : c.base; c.cap += clamp(wrap(but - c.cap), -1, 1) * 2.4 * dt; chien(c, Math.abs(wrap(but - c.cap)) > 0.25 ? 0.7 : 0, dt, t); }
  IC.forEach((m, i) => { const n = Math.min(nb[i], MAXC); m.count = n; IP[i].count = n * 4; m.instanceMatrix.needsUpdate = IP[i].instanceMatrix.needsUpdate = true; }); IL.count = nl; IL.instanceMatrix.needsUpdate = IL.instanceColor.needsUpdate = true;
}
