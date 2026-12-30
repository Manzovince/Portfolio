// Le grand tremplin en volumes : piste d'élan bordée de planches, traces, cabane de départ, lignes et panneaux de distance, tour des juges. Plan et relief : tremplin.js
import { THREE, V, boite, tube } from './geo.js?v=22';
import * as R from './relief.js?v=22'; import * as M from './monde.js?v=22'; import * as O from './ouvrages.js?v=22'; import { lerp } from './util.js?v=22';
import { tour, poserTextes, ruban } from './parc.js?v=22';
import { AXE, Z0, LEVRE, TABLE, TOUR, K, HS, LARGEUR, ligne } from './tremplin.js?v=22';
const CLAIR = '#c69258', BOIS = '#8a5a38', SOMBRE = '#4b3324', ORANGE = '#e58a1f', BLEU = '#2e6fc2', ROUGE = '#d23b32', C = O.COULEURS;
const X4 = (x, y, z, a = 0) => new THREE.Matrix4().makeRotationY(a).setPosition(x, y, z), S = (x, z, e = 0.05) => [x, M.hauteur(x, z) + e, z];
// cabane de départ, façade vers l'aval (+z)
export function cabane(b, textes) {
  for (const x of [-1, 1]) for (const z of [-1, 1]) b('rondins', tube(V(x * 1.7, -2.5, z * 1.3), V(x * 1.7, 0.5, z * 1.3), 0.14, 0.13, BOIS, 9));
  b('planches', boite(4.2, 0.16, 3.4, CLAIR, 0, 0.5, 0)); b('planches', boite(3.5, 2.2, 2.6, BOIS, 0, 1.65, 0)); b('verre', boite(1.7, 0.8, 0.08, '#e8e4d2', -0.6, 1.8, 1.31)); b('planches', boite(0.8, 1.7, 0.1, SOMBRE, 1.1, 1.42, 1.31));
  for (const s of [-1, 1]) { b('planches', boite(2.5, 0.12, 3.6, SOMBRE, s * 1.08, 3.2, 0, 0, 0, -s * 0.5)); b('neige', O.doux(2.5, 0.3, 3.65, 0.12, C.neige, s * 1.1, 3.42, 0, 0, 0, -s * 0.5)); }
  b('uni', boite(3.3, 0.5, 0.08, ORANGE, 0, 2.55, 1.34)); textes.push(['DÉPART', 0.36, 0, 2.55, 1.395, 0, '#ffffff']);
}
export function panneau(b, textes, mot, c) { for (const s of [-1, 1]) b('planches', boite(0.09, 2.1, 0.09, SOMBRE, s * 0.7, 0.6, 0)); b('uni', boite(1.7, 0.86, 0.08, c, 0, 1.45, 0)); b('neige', O.doux(1.76, 0.1, 0.16, 0.04, C.neige, 0, 1.92, 0)); for (const s of [-1, 1]) textes.push([mot, 0.56, 0, 1.45, s * 0.05, s > 0 ? 0 : Math.PI, '#ffffff']); }
export function creerTremplin({ ajoute, textes }) {
  const pose = (f, X) => { const T = []; f((t, g) => ajoute(t, g, X), T); poserTextes(T, textes, X); };
  pose(cabane, X4(AXE - 14, R.sol(AXE - 14, 408), 408, 0.35)); pose(tour, X4(TOUR.x, R.sol(TOUR.x, TOUR.z), TOUR.z, Math.PI));
  // élan : deux traces, parapets en planches qui se resserrent vers la table
  for (const s of [-1, 1]) { const Q = []; for (let z = Z0 + 6; z <= LEVRE - 0.6; z += 0.8) Q.push([S(AXE + s * 0.2 - 0.07, z, 0.045), S(AXE + s * 0.2 + 0.07, z, 0.045)]); ajoute('uni', ruban(Q, '#a9bdd4')); }
  const bord = z => lerp(9.4, TABLE.w / 2 + 1.5, Math.min(1, Math.max(0, (z - 455) / 30)));
  for (const s of [-1, 1]) for (let z = Z0 + 8; z < LEVRE - 1; z += 3) { const z2 = Math.min(z + 3, LEVRE - 0.4), a = V(AXE + s * bord(z), 0, z), b = V(AXE + s * bord(z2), 0, z2); a.y = R.sol(a.x, a.z) + (z > TABLE.z ? 0.6 : 0); b.y = R.sol(b.x, b.z) + (z2 > TABLE.z ? 0.6 : 0);
    ajoute('planches', tube(V(a.x, a.y - 0.6, a.z), V(a.x, a.y + 0.75, a.z), 0.06, 0.06, SOMBRE, 6)); for (const [h, c] of [[0.28, CLAIR], [0.6, ORANGE]]) { const e = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), g = boite(0.05, 0.22, e + 0.04, c); g.applyMatrix4(new THREE.Matrix4().lookAt(b, a, V(0, 1, 0)).setPosition((a.x + b.x) / 2, (a.y + b.y) / 2 + h, (a.z + b.z) / 2)); ajoute('planches', g); } }
  // réception : une ligne tous les dix mètres, point K en bleu, taille du tremplin en rouge
  for (let m = 40; m <= 120; m += 5) {
    const gros = m === K || m === HS, c = m >= HS ? ROUGE : m >= K ? BLEU : '#5b8cc0'; if (!gros && m % 10) continue; const z = ligne(m), W = LARGEUR(z) - 0.8, e = gros ? 0.75 : 0.22, Q = []; for (let i = 0; i <= 24; i++) { const x = AXE + lerp(-W, W, i / 24); Q.push([S(x, z), S(x, z + e)]); } ajoute('uni', ruban(Q, c));
    for (const s of [-1, 1]) { const x = AXE + s * (W + 2.6); if (Math.hypot(x - TOUR.x, z - TOUR.z) < 5) continue; pose((b, T) => panneau(b, T, m === K ? `K ${m}` : String(m), c), X4(x, R.sol(x, z), z, Math.PI - s * 0.5)); }
  }
  // fanions au bas de la piste, et le nom à l'entrée
  for (let z = 632, i = 0; z < 688; z += 8, i++) for (const s of [-1, 1]) { const x = AXE + s * 14.6; O.fanion(1.8, s).forEach(g => ajoute('uni', g, X4(x, R.sol(x, z), z))); }
  { const x = AXE - 11.5, z = 424; pose((b, T) => { for (const s of [-1, 1]) b('rondins', tube(V(s * 2.4, -1.5, 0), V(s * 2.4, 3, 0), 0.13, 0.12, BOIS, 9)); b('planches', boite(5.4, 1, 0.14, SOMBRE, 0, 2.3, 0)); b('uni', boite(5.4, 0.1, 0.2, ORANGE, 0, 1.76, 0)); b('neige', O.doux(5.6, 0.14, 0.3, 0.06, C.neige, 0, 2.86, 0)); T.push(['GRAND TREMPLIN', 0.48, 0, 2.32, -0.09, Math.PI, '#f4efe4']); }, X4(x, R.sol(x, z), z, 0.5)); }
}
