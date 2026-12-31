// Dessin des highlines : chevalets, amarrages, sangle qui plie sous le marcheur et corde de secours dessous
import { THREE, V, col, tube, fusion, rocher } from './geo.js?v=21'; import * as GL from './gl.js?v=21'; import * as R from './relief.js?v=21'; import * as O from './ouvrages.js?v=21'; import { highlines } from './monde.js?v=21'; import { hauteur, HAUT } from './sangle.js?v=21'; import { clamp, smooth } from './util.js?v=21';
const N = 72, lignes = [];
// un bout de ligne : chevalet en A sous la sangle, puis trois points d'ancrage dans une dalle, derrière. Repère : sangle vers +z, pied du chevalet à l'origine ; g(x, z) : hauteur du sol
export function amarre(g = () => 0, c = '#2fb3a8') {
  const P = [], T = V(0, HAUT, 0); for (const s of [-1, 1]) { const x = s * 0.52, p = V(x, g(x, 0.12) - 0.12, 0.12); P.push(tube(p, V(s * 0.04, HAUT + 0.09, 0), 0.042, 0.036, '#c9ced4', 8), O.doux(0.2, 0.05, 0.2, 0.02, '#3a4048', x, g(x, 0.12) + 0.01, 0.12)); }
  P.push(tube(V(-0.36, (g(-0.36, 0.08) + HAUT * 0.36), 0.085), V(0.36, (g(0.36, 0.08) + HAUT * 0.36), 0.085), 0.022, 0.022, '#c9ced4', 6), O.doux(0.17, 0.12, 0.13, 0.03, '#3a4048', 0, HAUT + 0.03, 0), O.doux(0.1, 0.05, 0.36, 0.02, c, 0, HAUT, -0.16));
  const m = V(0, g(0, -1.9) * 0.55 + HAUT * 0.45, -1.7); P.push(tube(T, m, 0.026, 0.026, c, 6), O.doux(0.13, 0.13, 0.07, 0.03, '#e8b23a', m.x, m.y, m.z)); for (const [x, z] of [[-0.7, -3.3], [0, -3.7], [0.7, -3.3]]) { const y = g(x, z) + 0.12; P.push(tube(m, V(x, y, z), 0.013, 0.013, '#f1ede2', 5), O.doux(0.12, 0.05, 0.16, 0.015, '#8f979e', x, y - 0.02, z), tube(V(x, y - 0.1, z), V(x, y + 0.05, z), 0.022, 0.022, '#d6dade', 6)); }
  return fusion(P);
}
export const dalle = g => rocher(3, 'dalle', 3).scale(1.15, 0.34, 0.75).translate(0, g(0, -3.45) - 0.02, -3.45);
export function creerHighlines(matRoche) {
  const uni = GL.lam({}, {}), toile = GL.lam({ side: THREE.DoubleSide }, { lum: 0.35 });
  for (const L of highlines) {
    for (const e of [0, 1]) { const x = e ? L.B[0] : L.A[0], z = e ? L.B[1] : L.A[1], a = L.cap + (e ? Math.PI : 0), s = Math.sin(a), c = Math.cos(a), y = R.sol(x, z), g = (u, v) => R.sol(x + u * c + v * s, z - u * s + v * c) - y; for (const [G, m] of [[amarre(g, L.coul), uni], [dalle(g), matRoche || uni]]) { const q = new THREE.Mesh(G, m); q.position.set(x, y, z); q.rotation.y = a; q.castShadow = q.receiveShadow = true; GL.scene.add(q); } }
    // sangle : deux rubans croisés (à plat et de chant) pour ne jamais disparaître ; corde de secours : un ruban de chant, accroché tous les 6 m
    const n = N + 1, g = new THREE.BufferGeometry(), P = new Float32Array(n * 6 * 3), Q = new Float32Array(n * 6 * 3), K = new Float32Array(n * 6 * 3), I = [], a = col(L.coul), b = col('#f4efe2'); for (let i = 0; i < n; i++) { const t = i % 6 < 1 ? b : a; for (let k = 0; k < 6; k++) { const q = (i * 6 + k) * 3, C = k < 4 ? t : b; Q[q + 1] = 1; K[q] = C.r; K[q + 1] = C.g; K[q + 2] = C.b; } if (i < N) for (const k of [0, 2, 4]) { const u = i * 6 + k, v = u + 6; I.push(u, u + 1, v, u + 1, v + 1, v); } }
    for (const [k, A] of [['position', P], ['normal', Q], ['color', K]]) g.setAttribute(k, new THREE.BufferAttribute(A, 3)); g.setIndex(I); const m = new THREE.Mesh(g, toile); m.frustumCulled = false; m.castShadow = true; GL.scene.add(m); lignes.push({ L, m, P });
  }
}
// à chaque image : la forme de la sangle. Elle garde au moins un pixel et demi de large à l'écran, sinon elle clignote de loin
export function majHighlines(t, S, cam, vent = 2) {
  for (const o of lignes) { const { L, m, P } = o, h = S?.hl?.L === L ? S.hl : null, cx = L.ax + L.dx * L.len / 2 - cam.position.x, cz = L.az + L.dz * L.len / 2 - cam.position.z, d = Math.hypot(cx, cz, L.ya - cam.position.y); m.visible = d < 1500; if (!m.visible || d > 500 && o.vu && (o.vu++ % 12)) continue; o.vu = 1;
    const px = 1.5 * 2 * Math.tan(cam.fov * Math.PI / 360) / Math.max(300, GL.Q.h), w = clamp(vent / 8), rx = -L.dz, rz = L.dx;
    for (let i = 0; i <= N; i++) { let s = i / N * L.len; const u = s / L.len, bo = 4 * u * (1 - u), f = i / N; let y = h ? hauteur(L, s, h.s, h.e) : L.vide0(s) + 0.035 * bo * Math.sin(t * 5.1 + u * 9) * (0.3 + w), la = 0.05 * bo * Math.sin(t * 1.3 + u * 4) * (0.3 + w); if (h) la += (h.ph === 'marche' ? h.lat : h.lx * 0.12) * (s < h.s ? s / Math.max(0.1, h.s) : (L.len - s) / Math.max(0.1, L.len - h.s));
      const X = L.ax + L.dx * s, Z = L.az + L.dz * s, D = Math.hypot(X - cam.position.x, y - cam.position.y, Z - cam.position.z), e = Math.max(0.032, D * px * 0.5), v = Math.max(0.012, D * px * 0.4), k = i * 18, sb = Math.abs(Math.sin(f * L.len / 6 * Math.PI)), yb = y - 0.05 - 0.2 * Math.sqrt(sb), wb = Math.max(0.01, D * px * 0.38);
      const x = X + rx * la, z = Z + rz * la; P.set([x + rx * e, y, z + rz * e, x - rx * e, y, z - rz * e, x, y + v * 0.3, z, x, y - v * 1.7, z, x + rx * 0.04, yb + wb, z + rz * 0.04, x + rx * 0.04, yb - wb, z + rz * 0.04], k); }
    m.geometry.attributes.position.needsUpdate = true; }
}
