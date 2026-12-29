// La Cabriole en volumes : rails et box, wall-ride, portique, half-pipe balisé, tour des juges. Plan et reliefs : freestyle.js
import { THREE, V, teinte, boite, tube } from './geo.js?v=21';
import * as R from './relief.js?v=21'; import * as M from './monde.js?v=21'; import * as O from './ouvrages.js?v=21'; import { lerp } from './util.js?v=21';
import { AXE, TUBE, TABLES, TOUR, PAROI, courbeParoi } from './freestyle.js?v=21'; import { AIRE, coins } from './liaisons.js?v=21';
const ARC = ['#d23b32', '#e58a1f', '#ecc23c', '#4f9a55', '#2e6fc2', '#6a4a9c'], CLAIR = '#c69258', BOIS = '#8a5a38', SOMBRE = '#4b3324', TOILE = '#f0e9da', LATTES = ['#b08a60', '#a07a52', '#bb9468'], C = O.COULEURS;
const X4 = (x, y, z, a = 0) => new THREE.Matrix4().makeRotationY(a).setPosition(x, y, z);
const ruban = (pts, c) => { const P = [], I = []; pts.forEach(([a, b], i) => { P.push(...a, ...b); if (i) { const k = i * 2; I.push(k - 2, k, k - 1, k - 1, k, k + 1); } }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); if (g.attributes.normal.getY(0) < -0.2) { g.setIndex(I.reverse()); g.computeVertexNormals(); } return teinte(g, c); };
// box ou rail, dans le repère du module : départ à l'origine, axe +z. La box est un caisson de lattes aux joues peintes
export function courbe(r, aj) {
  const n = 28, y = u => M.yRail(r, u) - r.y, U = [...Array(n + 1)].map((_, i) => i / n * r.L);
  if (r.t === 'box') {
    const w = 0.7, m = Math.round(r.L / 0.3); for (let i = 0; i < m; i++) { const u = (i + 0.5) / m * r.L, p = (y(Math.min(r.L, u + 0.15)) - y(Math.max(0, u - 0.15))) / 0.3; aj('planches', teinte(new THREE.BoxGeometry(1.44, 0.06, 0.275).rotateX(-Math.atan(p)).translate(0, y(u) - 0.03, u), LATTES[(i * 7) % 3])); }
    const joue = (s, a, b, e, c) => aj('uni', ruban(U.map(u => s > 0 ? [[w + e, y(u) - b, u], [w + e, y(u) - a, u]] : [[-w - e, y(u) - a, u], [-w - e, y(u) - b, u]]), c)); for (const s of [-1, 1]) { joue(s, 0.05, 0.46, 0, TOILE); (r.f === 'arc' ? ARC : [ARC[4], ARC[4]]).forEach((c, i, A) => joue(s, 0.12 + i * 0.26 / A.length, 0.12 + (i + 1) * 0.26 / A.length, 0.012, c)); }
    for (const z of [0, r.L]) aj('uni', boite(1.4, 0.4, 0.04, TOILE, 0, y(z) - 0.27, z)); return;
  }
  aj('metal', O.tuyau([[0, -0.6, -0.1], [0, -0.2, -0.04], ...[0.02, 0.17, 0.3, 0.33, 0.36, 0.42, 0.5, 0.58, 0.64, 0.67, 0.7, 0.83, 0.98].map(f => [0, y(f * r.L) - 0.075, f * r.L]), [0, y(r.L) - 0.25, r.L + 0.06], [0, y(r.L) - 0.7, r.L + 0.12]], 0.09, '#d23b32', 90, 10, 0.15));
}
export function dessinerRail(r, ajoute) {
  const an = Math.atan2(r.dx, r.dz), X = X4(r.x, r.y, r.z, an); courbe(r, (t, g) => ajoute(t, g, X)); const n = r.t === 'box' ? 4 : 5;
  for (let i = 0; i <= n; i++) { const u = r.L * (0.05 + 0.9 * i / n), x = r.x + r.dx * u, z = r.z + r.dz * u, y = R.sol(x, z), H = M.yRail(r, u) - y - 0.05; if (H > 0.12) O.pied('poutre', H).forEach(g => ajoute('planches', g, X4(x, y, z, an))); }
}
// wall-ride : lattes le long de la pente, courbées jusqu'à la verticale, sur une charpente de rondins. Pied à l'origine, paroi vers +x, axe +z ; y0(z) : hauteur du pied
export function paroi(b, textes, y0 = () => 0) {
  const P = PAROI, L = P.z1 - P.z0, m = 15, pas = 3, n = Math.round(L / pas); for (let j = 0; j < n; j++) { const z = (j + 0.5) * L / n, y = y0(z), p = Math.atan((y0(z - 1) - y0(z + 1)) / 2); for (let i = 0; i < m; i++) { const k = courbeParoi((i + 0.5) / m * P.haut), g = new THREE.BoxGeometry(P.haut / m * 0.93, 0.07, L / n * 0.985 / Math.cos(p)).translate(0, -0.035, 0).rotateZ(k.a).rotateX(p).translate(k.q, y + k.y, z); b('planches', teinte(g, i === m - 2 ? ARC[1] : LATTES[(i * 5 + j * 2) % 3])); } }
  const h = courbeParoi(P.haut), pt = z => V(h.q + 0.06, y0(z) + h.y + 0.03, z); for (let j = 0; j <= n; j++) { const z = j * L / n, y = y0(z); b('rondins', tube(V(h.q + 0.25, y - 1.2, z), V(h.q + 0.2, y + h.y + 0.25, z), 0.13, 0.11, BOIS, 9)); b('rondins', tube(V(h.q + 2.1, y - 1.2, z), V(h.q + 0.25, y + h.y * 0.72, z), 0.1, 0.09, SOMBRE, 7)); const c = courbeParoi(P.haut * 0.42); b('planches', tube(V(c.q + 0.1, y - 0.5, z), V(c.q + 0.06, y + c.y - 0.1, z), 0.07, 0.07, SOMBRE, 6)); if (j) b('planches', tube(pt(z - L / n), pt(z), 0.075, 0.075, SOMBRE, 7)); }
  for (const z of [0, L]) O.fanion(h.y + 1.6, 1).forEach(g => b('uni', g.translate(h.q + 0.25, y0(z), z))); { const z = L * 0.5; textes.push(['LA CABRIOLE', 0.8, h.q - 0.24, y0(z) + h.y - 0.95, z, -Math.PI / 2, '#fff4dc']); }
}
// portique d'entrée en rondins, à cheval sur la piste
export function portique(b, textes) {
  for (const s of [-1, 1]) { b('rondins', tube(V(s * 7.2, -1, 0), V(s * 6.9, 6, 0), 0.24, 0.2, BOIS, 12)); b('rondins', tube(V(s * 8.6, -1, -0.1), V(s * 7, 3.6, 0), 0.14, 0.12, BOIS, 9)); O.fanion(6.9, s).forEach(g => b('uni', g.translate(s * 6.95, 0, 0))); }
  b('rondins', tube(V(-7.6, 5.5, 0), V(7.6, 5.5, 0), 0.2, 0.2, BOIS, 12)); b('planches', boite(8.6, 1.5, 0.16, SOMBRE, 0, 4.65, 0)); b('planches', boite(8.2, 1.12, 0.22, CLAIR, 0, 4.65, 0));
  ARC.forEach((c, i) => b('uni', boite(8.2 / 6, 0.1, 0.24, c, (i - 2.5) * 8.2 / 6, 4.02, 0))); for (const s of [-1, 1]) textes.push(['LA CABRIOLE', 0.92, 0, 4.72, s * 0.125, s > 0 ? 0 : Math.PI, '#3a2a20']);
}
// tour des juges : cabane ouverte sur pilotis, parasol de toile et haut-parleurs
export function tour(b, textes) {
  for (const x of [-1, 1]) for (const z of [-1, 1]) b('rondins', tube(V(x * 1.5, -1.5, z * 1.2), V(x * 1.35, 2.5, z * 1.05), 0.13, 0.12, BOIS, 9)); for (const s of [-1, 1]) { b('planches', tube(V(-1.45, 0.2, s * 1.15), V(1.38, 2.3, s * 1.08), 0.06, 0.06, SOMBRE, 6)); b('planches', tube(V(s * 1.45, 2.3, -1.1), V(s * 1.48, 0.2, 1.15), 0.06, 0.06, SOMBRE, 6)); }
  b('planches', boite(4, 0.16, 3.3, CLAIR, 0, 2.55, 0)); b('planches', boite(3.1, 1, 2.4, BOIS, 0, 3.12, 0)); b('planches', boite(3.3, 0.08, 2.6, CLAIR, 0, 3.66, 0)); for (const x of [-1, 1]) for (const z of [-1, 1]) b('planches', boite(0.12, 1.3, 0.12, SOMBRE, x * 1.5, 4.25, z * 1.16));
  for (let i = 0; i < 8; i++) b('uni', boite(0.5, 0.06, 3.5, i % 2 ? TOILE : ARC[1], (i - 3.5) * 0.5, 4.95 + 0.22 * (3.5 - Math.abs(i - 3.5)) * 0.5, 0, 0, 0)); for (const s of [-1, 1]) for (let i = 0; i < 8; i++) b('uni', boite(0.5, 0.24, 0.05, i % 2 ? TOILE : ARC[1], (i - 3.5) * 0.5, 4.84 + 0.22 * (3.5 - Math.abs(i - 3.5)) * 0.5, s * 1.75));
  for (const z of [-1.62, 1.62]) { b('planches', boite(4, 0.07, 0.07, CLAIR, 0, 3.35, z)); for (let i = 0; i <= 4; i++) b('planches', boite(0.06, 0.8, 0.06, CLAIR, -1.95 + i * 0.975, 2.98, z)); }
  for (const z of [-1, 1]) { b('uni', O.doux(0.5, 0.8, 0.5, 0.05, C.noir, -1.7, 3.1, z * 1.32)); for (const [y, r] of [[2.95, 0.17], [3.3, 0.1]]) b('uni', teinte(new THREE.CylinderGeometry(r, r, 0.03, 16).rotateZ(Math.PI / 2).translate(-1.96, y, z * 1.32), '#5a6068')); }
  for (let i = 0; i < 8; i++) b('planches', boite(0.7, 0.06, 0.24, CLAIR, 2.1 + (7 - i) * 0.24, 0.25 + i * 0.32, 0)); textes.push(['JURY', 0.5, -1.565, 3.1, 0, -Math.PI / 2, '#f4efe4'], ['JURY', 0.5, 0, 3.1, 1.215, 0, '#f4efe4'], ['JURY', 0.5, 0, 3.1, -1.215, Math.PI, '#f4efe4']);
}
export const poserTextes = (T, textes, X) => T.forEach(([t, h, x, y, z, ry, c]) => textes.push(O.ecriteau(t, h, x, y, z, ry, c).applyMatrix4(X)));
function pancarte(ajoute, textes, x, z, mot, c, a = Math.PI) { const X = X4(x, R.sol(x, z), z, a), b = (t, g) => ajoute(t, g, X); for (const s of [-1, 1]) b('planches', boite(0.09, 2.2, 0.09, SOMBRE, s * 0.95, 0.8, 0)); b('planches', boite(2.3, 0.72, 0.07, c, 0, 1.6, 0.02)); textes.push(O.ecriteau(mot, 0.46, 0, 1.6, 0.062, 0, '#ffffff', 2.1).applyMatrix4(X)); }
// botte de paille cerclée de deux ficelles
export const botte = () => [O.doux(1.35, 0.62, 0.66, 0.09, '#d9b45a', 0, 0.31, 0), ...[-0.36, 0.36].map(x => boite(0.035, 0.64, 0.69, '#b5472f', x, 0.31, 0)), ...[[-0.5, 0.2], [0.1, -0.15], [0.45, 0.1]].map(([x, z]) => boite(0.3, 0.02, 0.05, '#efd48a', x, 0.63, z, 0, 0, z * 3))];
export function creerParc({ ajoute, textes }) {
  AIRE.bottes.forEach((b, i) => { const X = X4(b.x, b.y - 0.04, b.z, b.a); botte().forEach(g => ajoute('uni', g, X)); if (i % 5 === 1 || i % 5 === 2) { const Y = X.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.6, 0)); botte().forEach(g => ajoute('uni', g, Y)); } });
  for (const c of coins) O.ratelier(4).forEach(g => ajoute('uni', g, X4(c.x, R.sol(c.x, c.z), c.z, c.a)));
  const p = M.piste('cabriole'); if (!p) return; { const q = M.surPiste(p, 22), X = X4(q.x, R.sol(q.x, q.z), q.z, Math.atan2(q.dx, q.dz)), T = []; portique((t, g) => ajoute(t, g, X), T); poserTextes(T, textes, X); }
  { const X = X4(TOUR.x, R.sol(TOUR.x, TOUR.z), TOUR.z), T = []; tour((t, g) => ajoute(t, g, X), T); poserTextes(T, textes, X); }
  { // la paroi est modelée vers +x ; à l'ouest, on la retourne en miroir autour de son pied
    const P = PAROI, T = [], X = new THREE.Matrix4().makeScale(P.c, 1, 1).setPosition(P.x, 0, P.z0), y0 = z => R.sol(P.x, P.z0 + z); paroi((t, g) => { g.applyMatrix4(X); if (P.c < 0) { if (!g.index) { const n = g.attributes.position.count; g.setIndex([...Array(n).keys()]); } const I = Array.from(g.index.array); for (let i = 0; i < I.length; i += 3) [I[i], I[i + 1]] = [I[i + 1], I[i]]; g.setIndex(I); } ajoute(t, g, new THREE.Matrix4()); }, T, y0);
    for (const [t, h, x, y, z, ry, c] of T) textes.push(O.ecriteau(t, h, P.x + P.c * x, y, P.z0 + z, -ry, c)); }
  // lèvres du half-pipe : une bordure de rondins, des fanions et des banderoles derrière les plateformes
  const T = TUBE; for (const c of [-1, 1]) { const f = z => { const x = AXE + c * (T.l + 0.35); return V(x, R.sol(x, z) + 0.02, z); }; for (let z = T.z0 + 6; z < T.z1 - 6; z += 2) ajoute('rondins', tube(f(z), f(z + 2), 0.1, 0.1, '#a9825a', 7)); for (let z = T.z0 + 12; z < T.z1 - 8; z += 11) { const x = AXE + c * (T.l + 1.4); O.fanion(1.5, c).forEach(g => ajoute('uni', g, X4(x, R.sol(x, z), z))); }
    for (let z = T.z0 + 13, k = 0; z < T.z1 - 16; z += 9, k++) { const x = AXE + c * (T.l + 3.6); if (Math.abs(z + 3.5 - TOUR.z) < 7 && c === Math.sign(TOUR.x - AXE)) continue; const a = Math.atan2(R.sol(x, z) - R.sol(x, z + 7), 7), X = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(a, 0, 0)).setPosition(x, R.sol(x, z), z); ajoute('uni', boite(0.05, 0.8, 7, ['#e58a1f', '#2e6fc2', '#d23b32'][k % 3], 0, 0.62, 3.5), X); for (const u of [0, 3.5, 7]) ajoute('planches', boite(0.09, 1.7, 0.09, SOMBRE, c * 0.06, 0.35, u), X); textes.push(O.ecriteau(['LA CABRIOLE', 'LE VALLON', 'DÉVERS'][k % 3], 0.52, -c * 0.035, 0.66, 3.5, -c * Math.PI / 2, '#ffffff', 6).applyMatrix4(X)); } }
  for (const t of TABLES.slice(0, 3)) pancarte(ajoute, textes, AXE + t.d + (t.d < 0 ? -1 : 1) * (t.w / 2 + 2.2) * (t.d ? 1 : -1), 738, t.d < 0 ? 'S' : t.d ? 'L' : 'M', t.d < 0 ? '#2f8f5b' : t.d ? '#d23b32' : '#2e6fc2');
  for (const [d, z, m] of [[-5, 708, 'RAILS'], [-6.4, 786, 'WALL-RIDE'], [13, 822, 'HALF-PIPE'], [-9.5, 916, 'GRAND SAUT']]) pancarte(ajoute, textes, AXE + d, z, m, '#e58a1f');
}
