// La Voltige en volumes : modules courbes, portique d'entrée, lignes bleues, banderoles, tour des juges. Plan et reliefs : freestyle.js
import { THREE, V, teinte, boite, tube } from './geo.js?v=24';
import * as R from './relief.js?v=24'; import * as M from './monde.js?v=24'; import * as O from './ouvrages.js?v=24'; import { lerp, clamp } from './util.js?v=24';
import { AXE, TUBES, TABLES, TOUR, plein } from './freestyle.js?v=24';
const ARC = ['#d23b32', '#e58a1f', '#ecc23c', '#4f9a55', '#2e6fc2', '#6a4a9c'], BLEU = '#5b8cc0', CLAIR = '#c69258', BOIS = '#8a5a38', SOMBRE = '#4b3324', C = O.COULEURS;
const X4 = (x, y, z, a = 0) => new THREE.Matrix4().makeRotationY(a).setPosition(x, y, z);
export const ruban = (pts, c) => { const P = [], I = []; pts.forEach(([a, b], i) => { P.push(...a, ...b); if (i) { const k = i * 2; I.push(k - 2, k, k - 1, k - 1, k, k + 1); } }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); if (g.attributes.normal.getY(0) < -0.2) { g.setIndex(I.reverse()); g.computeVertexNormals(); } return teinte(g, c); };
// box ou rail au profil courbe, dans le repère du module : départ à l'origine, axe +z
export function courbe(r, aj) {
  const n = 28, y = u => M.yRail(r, u) - r.y, U = [...Array(n + 1)].map((_, i) => i / n * r.L);
  if (r.t === 'box') {
    const w = 0.7, k = ARC.length; for (let j = 0; j < k; j++) { const a = lerp(-w, w, j / k), b = lerp(-w, w, (j + 1) / k); aj('uni', ruban(U.map(u => [[a, y(u), u], [b, y(u), u]]), ARC[j])); }
    for (const s of [-1, 1]) { const g = ruban(U.map(u => s > 0 ? [[w, y(u) - 0.42, u], [w, y(u), u]] : [[-w, y(u), u], [-w, y(u) - 0.42, u]]), '#f0e9da'); aj('uni', g); aj('metal', O.tuyau(U.filter((_, i) => i % 2 === 0).map(u => [s * (w + 0.02), y(u) - 0.02, u]), 0.045, C.acier, 40, 7)); aj('uni', ruban(U.map(u => s > 0 ? [[w + 0.012, y(u) - 0.27, u], [w + 0.012, y(u) - 0.15, u]] : [[-w - 0.012, y(u) - 0.15, u], [-w - 0.012, y(u) - 0.27, u]]), ARC[0])); }
    for (const z of [0, r.L]) aj('uni', boite(1.4, 0.42, 0.04, ARC[4], 0, y(z) - 0.22, z)); return;
  }
  if (r.t === 'tuyau') { const e = Math.atan2(r.y - r.y2, r.L), D = Math.hypot(r.L, r.y - r.y2), Q = new THREE.Matrix4().makeRotationX(e).setPosition(0, y(r.L) / 2, r.L / 2), m = (g, t = 'metal') => aj(t, g.applyMatrix4(Q)); m(teinte(new THREE.CylinderGeometry(0.3, 0.3, D, 22, 1, true).rotateX(Math.PI / 2).translate(0, -0.3, 0), C.jaune)); for (let i = 0; i <= 5; i++) m(teinte(new THREE.TorusGeometry(0.3, 0.03, 6, 22).translate(0, -0.315, (i / 5 - 0.5) * (D - 0.1)), C.acierS)); for (const s of [-1, 1]) m(teinte(new THREE.CircleGeometry(0.29, 20).rotateY(s > 0 ? 0 : Math.PI).translate(0, -0.3, s * (D / 2 - 0.05)), '#1c2026'), 'uni'); return; }
  aj('metal', O.tuyau([[0, -0.6, -0.1], [0, -0.2, -0.04], ...[0.02, 0.17, 0.3, 0.33, 0.36, 0.42, 0.5, 0.58, 0.64, 0.67, 0.7, 0.83, 0.98].map(f => [0, y(f * r.L) - 0.075, f * r.L]), [0, y(r.L) - 0.25, r.L + 0.06], [0, y(r.L) - 0.7, r.L + 0.12]], 0.075, C.rouge || '#d23b32', 90, 10, 0.15));
}
export function dessinerRail(r, ajoute) {
  const an = Math.atan2(r.dx, r.dz), X = X4(r.x, r.y, r.z, an); courbe(r, (t, g) => ajoute(t, g, X)); const n = r.t === 'box' ? 4 : 5, b = r.t === 'tuyau' ? 0.55 : 0;
  for (let i = 0; i <= n; i++) { const u = r.L * (0.05 + 0.9 * i / n), x = r.x + r.dx * u, z = r.z + r.dz * u, y = R.sol(x, z), H = M.yRail(r, u) - y - b; if (H > 0.12) O.pied(r.t === 'box' ? 'box' : 'rail', H).forEach(g => ajoute('metal', g, X4(x, y, z, an))); }
}
// portique d'entrée en rondins, à cheval sur la piste
export function portique(b, textes) {
  for (const s of [-1, 1]) { b('rondins', tube(V(s * 7.2, -1, 0), V(s * 6.9, 6, 0), 0.24, 0.2, BOIS, 12)); b('rondins', tube(V(s * 8.6, -1, -0.1), V(s * 7, 3.6, 0), 0.14, 0.12, BOIS, 9)); b('uni', boite(0.62, 0.62, 0.62, '#e58a1f', s * 7.12, 0.4, 0)); b('neige', O.doux(0.5, 0.18, 0.5, 0.08, C.neige, s * 6.9, 6.08, 0)); O.fanion(6.9, s).forEach(g => b('uni', g.translate(s * 6.95, 0, 0))); }
  b('rondins', tube(V(-7.6, 5.5, 0), V(7.6, 5.5, 0), 0.2, 0.2, BOIS, 12)); b('planches', boite(8.6, 1.5, 0.16, SOMBRE, 0, 4.65, 0)); b('planches', boite(8.2, 1.12, 0.22, CLAIR, 0, 4.65, 0)); b('neige', O.doux(14.6, 0.2, 0.42, 0.09, C.neige, 0, 5.76, 0)); b('neige', O.doux(8.5, 0.12, 0.26, 0.05, C.neige, 0, 5.44, 0.0));
  ARC.forEach((c, i) => b('uni', boite(8.2 / 6, 0.1, 0.24, c, (i - 2.5) * 8.2 / 6, 4.02, 0))); for (const s of [-1, 1]) textes.push(['LA VOLTIGE', 0.98, 0, 4.72, s * 0.125, s > 0 ? 0 : Math.PI, '#3a2a20']);
}
// tour des juges : cabine vitrée sur pilotis, haut-parleurs et table de mixage
export function tour(b, textes) {
  for (const x of [-1, 1]) for (const z of [-1, 1]) b('rondins', tube(V(x * 1.5, -1.5, z * 1.2), V(x * 1.35, 2.5, z * 1.05), 0.13, 0.12, BOIS, 9)); for (const s of [-1, 1]) { b('planches', tube(V(-1.45, 0.2, s * 1.15), V(1.38, 2.3, s * 1.08), 0.06, 0.06, SOMBRE, 6)); b('planches', tube(V(s * 1.45, 2.3, -1.1), V(s * 1.48, 0.2, 1.15), 0.06, 0.06, SOMBRE, 6)); }
  b('planches', boite(4, 0.16, 3.3, CLAIR, 0, 2.55, 0)); b('planches', boite(3.1, 1, 2.4, BOIS, 0, 3.12, 0)); b('verre', boite(3, 0.95, 2.3, '#e8e4d2', 0, 4.08, 0)); for (const x of [-1, 0, 1]) for (const z of [-1, 1]) b('planches', boite(0.12, 1.05, 0.12, SOMBRE, x * 1.5, 4.1, z * 1.16));
  b('planches', boite(4, 0.14, 3.3, SOMBRE, 0, 4.68, 0, 0, 0, 0)); b('neige', O.doux(4.05, 0.36, 3.35, 0.15, C.neige, 0, 4.9, 0)); b('uni', boite(3.12, 0.12, 2.42, '#e58a1f', 0, 3.5, 0));
  for (const z of [-1.62, 1.62]) { b('planches', boite(4, 0.07, 0.07, CLAIR, 0, 3.35, z)); for (let i = 0; i <= 4; i++) b('planches', boite(0.06, 0.8, 0.06, CLAIR, -1.95 + i * 0.975, 2.98, z)); }
  for (const z of [-1, 1]) { b('uni', O.doux(0.6, 1, 0.55, 0.05, C.noir, -1.85, 5.2, z * 1.25)); for (const [y, r] of [[5, 0.2], [5.45, 0.12]]) b('uni', teinte(new THREE.CylinderGeometry(r, r, 0.03, 16).rotateZ(Math.PI / 2).translate(-2.16, y, z * 1.25), '#5a6068')); }
  for (let i = 0; i < 8; i++) b('planches', boite(0.7, 0.06, 0.24, CLAIR, 2.1 + (7 - i) * 0.24, 0.25 + i * 0.32, 0)); textes.push(['JURY', 0.5, -1.565, 3.05, 0, -Math.PI / 2, '#f4efe4'], ['JURY', 0.5, 0, 3.05, 1.215, 0, '#f4efe4'], ['JURY', 0.5, 0, 3.05, -1.215, Math.PI, '#f4efe4']);
}
export const poserTextes = (T, textes, X) => T.forEach(([t, h, x, y, z, ry, c]) => textes.push(O.ecriteau(t, h, x, y, z, ry, c).applyMatrix4(X)));
function pancarte(ajoute, textes, x, z, mot, c, a = Math.PI) { const X = X4(x, R.sol(x, z), z, a), b = (t, g) => ajoute(t, g, X); for (const s of [-1, 1]) b('planches', boite(0.09, 2.2, 0.09, SOMBRE, s * 0.95, 0.8, 0)); b('uni', boite(2.3, 0.72, 0.07, c, 0, 1.6, 0.02)); b('neige', O.doux(2.36, 0.1, 0.16, 0.04, C.neige, 0, 2, 0.02)); textes.push(O.ecriteau(mot, 0.46, 0, 1.6, 0.062, 0, '#ffffff', 2.1).applyMatrix4(X)); }
export function creerParc({ ajoute, textes }) {
  const p = M.piste('voltige'); if (!p) return; { const q = M.surPiste(p, 22), X = X4(q.x, R.sol(q.x, q.z), q.z, Math.atan2(q.dx, q.dz)), T = []; portique((t, g) => ajoute(t, g, X), T); poserTextes(T, textes, X); }
  { const X = X4(TOUR.x, R.sol(TOUR.x, TOUR.z), TOUR.z), T = []; tour((t, g) => ajoute(t, g, X), T); poserTextes(T, textes, X); }
  // tracés au colorant bleu : lèvres des parois et début des réceptions
  const S = (x, z, e = 0.05) => [x, R.sol(x, z) + e, z];
  for (const T of TUBES) for (const c of [-1, 1]) { const Q = []; for (let z = T.z0 + T.r * 0.7; z <= T.z1 - T.r * 0.7; z += 1) Q.push([S(AXE + c * (T.l + 0.12), z), S(AXE + c * (T.l + 0.38), z)]); ajoute('uni', ruban(Q, BLEU)); if (T.id === 'pipe') for (let z = T.z0 + 14; z < T.z1 - 10; z += 11) { const x = AXE + c * (T.l + 2.2); O.fanion(1.5, c).forEach(g => ajoute('uni', g, X4(x, R.sol(x, z), z, 0))); } }
  for (const t of TABLES) for (const e of [t.T + 0.3, t.T + 1.1]) { const Q = []; for (let i = 0; i <= 14; i++) { const x = AXE + t.d + lerp(-t.w / 2, t.w / 2, i / 14); Q.push([S(x, t.z + e), S(x, t.z + e + 0.22)]); } ajoute('uni', ruban(Q, BLEU)); }
  // banderoles tendues derrière les plateformes du half-pipe
  const T = TUBES[1]; for (const c of [-1, 1]) for (let z = T.z0 + 18, k = 0; z < T.z1 - 18; z += 9, k++) { const x = AXE + c * (T.l + 4.4); if (Math.abs(z - TOUR.z) < 7 && c === Math.sign(TOUR.x - AXE)) continue; const y0 = R.sol(x, z), y1 = R.sol(x, z + 7), a = Math.atan2(y0 - y1, 7), X = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(a, 0, 0)).setPosition(x, y0, z), K = ['#e58a1f', '#2e6fc2', '#d23b32'][k % 3]; ajoute('uni', boite(0.05, 0.8, 7, K, 0, 0.62, 3.5), X); ajoute('uni', boite(0.06, 0.08, 7, '#f0e9da', 0, 0.3, 3.5), X); for (const u of [0, 3.5, 7]) ajoute('planches', boite(0.09, 1.7, 0.09, SOMBRE, c * 0.06, 0.35, u), X); textes.push(O.ecriteau(['LES AROLLES', 'LA VOLTIGE', 'SCHUSS'][k % 3], 0.52, -c * 0.035, 0.66, 3.5, -c * Math.PI / 2, '#ffffff', 6).applyMatrix4(X)); }
  for (const [d, m, c] of [[-14.6, 'S', '#2f8f5b'], [-5.8, 'M', '#2e6fc2'], [5.2, 'L', '#d23b32']]) pancarte(ajoute, textes, AXE + d, 906, m, c);
  for (const [x, z, m] of [[AXE + 15.2, 946, 'VAGUES'], [AXE + 15.4, 990, 'BIG AIR'], [AXE + 13.6, 1041, 'HALF-PIPE']]) pancarte(ajoute, textes, x, z, m, '#e58a1f'); { const q = M.surPiste(p, 92, -13.5); pancarte(ajoute, textes, q.x, q.z, 'RAILS', '#e58a1f', Math.atan2(q.dx, q.dz) + Math.PI); }
}
