// Remontées mécaniques, gares, pylônes, pancartes et bancs. Fichier partagé : l’original est dans commun/js/, les jeux n’en ont qu’une copie
import { doux, roue, tuyau, coque, treillis, boudin } from './structures.js?v=18';
import { boite, tube, V, fusion, teinte, THREE } from './geo.js?v=18';
import { lerp } from './util.js?v=18';
const C = { acier: '#98a1a8', acierS: '#6a747c', noir: '#2b3036', gomme: '#24282d', beton: '#a9a69f', blanc: '#e6e3da', rouge: '#b53a2e', rougeS: '#7f2a24', jaune: '#d39a2c', jauneS: '#a87420', verre: '#24343f', verreC: '#6f8b9c', bois: '#8a6242', bleu: '#2f6590' };
// ── véhicules, suspendus au câble (origine sur le câble, avant = +z, extérieur de la ligne = +x). q : 0 de près, 1 de loin
const pince = P => { P.push(doux(0.15, 0.2, 0.52, 0.04, C.noir, 0.02, 0.03, 0), doux(0.1, 0.1, 0.26, 0.03, C.acier, -0.05, 0.12, 0), roue(0.07, 0.06, C.gomme, 0.1, 0.16, 0.15, 8), roue(0.07, 0.06, C.gomme, 0.1, 0.16, -0.15, 8)); };
function siege(q) {
  const P = []; if (q) { P.push(boite(0.16, 0.22, 0.5, C.noir), tube(V(0.4, -0.3, 0), V(0.4, -1.4, 0), 0.05, 0.05, C.acier, 4), tube(V(0, 0, 0), V(0.4, -0.3, 0), 0.05, 0.05, C.acier, 4), tube(V(0.4, -1.4, 0), V(0, -1.95, -0.12), 0.05, 0.05, C.acier, 4), boite(1.98, 0.18, 0.54, C.rouge, 0, -2.78, 0.02), boite(1.98, 0.68, 0.14, C.rouge, 0, -2.38, -0.32, 0, -0.14)); return fusion(P); }
  pince(P); P.push(tuyau([[0.02, -0.02, 0], [0.26, -0.12, 0], [0.44, -0.5, 0], [0.44, -1.2, 0], [0.28, -1.74, -0.08], [0, -1.94, -0.12]], 0.046, C.acier, 20, 7), doux(0.24, 0.17, 0.2, 0.05, C.acierS, 0, -1.94, -0.12));
  P.push(tuyau([[-1, -2.8, 0.26], [-1.04, -2.66, -0.2], [-1.02, -2.12, -0.35], [-0.84, -1.95, -0.22], [0, -1.94, -0.12], [0.84, -1.95, -0.22], [1.02, -2.12, -0.35], [1.04, -2.66, -0.2], [1, -2.8, 0.26]], 0.036, C.acier, 34, 6));
  P.push(doux(2, 0.09, 0.54, 0.04, C.rougeS, 0, -2.84, 0.02), doux(2, 0.66, 0.05, 0.025, [C.rougeS, C.rouge], 0, -2.38, -0.385, 0, -0.14));
  for (const s of [-1, 1]) P.push(doux(0.95, 0.13, 0.5, 0.055, ['#5a2c29', '#97382f'], s * 0.495, -2.735, 0.03, 0, -0.07), doux(0.95, 0.58, 0.11, 0.05, ['#7c312b', '#b8443a'], s * 0.495, -2.39, -0.31, 0, -0.14), tuyau([[s * 1.03, -2.42, -0.3], [s * 1.05, -2.4, 0.05], [s * 1.03, -2.74, 0.25]], 0.028, C.acierS, 8, 5));
  // garde-corps baissé et repose-pieds
  P.push(tuyau([[-1.02, -2.12, -0.32], [-1.05, -2.2, 0.3], [-0.88, -2.3, 0.54], [0, -2.32, 0.58], [0.88, -2.3, 0.54], [1.05, -2.2, 0.3], [1.02, -2.12, -0.32]], 0.027, C.acierS, 26, 5)); for (const s of [-1, 1]) P.push(tuyau([[s * 0.42, -2.31, 0.57], [s * 0.42, -2.9, 0.66], [s * 0.42, -3.4, 0.6]], 0.02, C.acierS, 6, 4), tube(V(s * 0.16, -3.4, 0.6), V(s * 0.7, -3.4, 0.6), 0.024, 0.024, C.noir, 5));
  return fusion(P);
}
function benne(q) {   // téléphérique : chariot à galets sur deux câbles porteurs, grande cabine vitrée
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
function pylone(p, larg, num) {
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
function pyloneTreillis(p, larg) {
  const P = [], y0 = p.y0, hx = p.y, yB = hx - 0.62, H = yB - y0, e = f => lerp(1.25, 0.5, Math.pow(f, 0.85)), n = Math.max(3, Math.round(H / 2.3)), coin = (f, i) => V((i === 0 || i === 3 ? 1 : -1) * e(f), y0 + f * H, (i < 2 ? 1 : -1) * e(f));
  for (let i = 0; i < 4; i++) { const b = coin(0, i); P.push(coque(0.8, 0.8, 0.15, [[y0 - 2.2, 0, C.beton], [y0 + 0.2, 0, C.beton], [y0 + 0.27, 0.07, C.beton]], 1).translate(b.x, 0, b.z)); for (let k = 0; k < n; k++) { const f0 = k / n, f1 = (k + 1) / n, j = (i + 1) % 4; P.push(tube(coin(f0, i), coin(f1, i), 0.085, 0.08, C.acier, 5), tube(coin(f1, i), coin(f1, j), 0.04, 0.04, C.acier, 4), tube(coin(f0, i), coin(f1, j), 0.035, 0.035, C.acierS, 3), tube(coin(f0, j), coin(f1, i), 0.035, 0.035, C.acierS, 3)); } }
  P.push(...treillis(V(-larg + 0.45, yB - 0.05, 0), V(larg - 0.45, yB - 0.05, 0), 0.3, C.acier, 0.7, 0.045)); const a = -Math.atan(p.pt);
  for (const s of [-1, 1]) { P.push(doux(0.5, 0.2, 0.5, 0.05, C.acierS, s * (larg - 0.35), hx - 0.42, 0)); for (const k of [-1, 1]) P.push(doux(0.09, 0.14, 1.5, 0.04, C.jaune, s * larg + k * 0.14, hx - 0.1 + p.pt * 0.72 - 0.03, 0.72, 0, a - 0.03), doux(0.09, 0.14, 1.5, 0.04, C.jaune, s * larg + k * 0.14, hx - 0.1 - p.pt * 0.72 - 0.03, -0.72, 0, a + 0.03)); passerelle(P, s, larg - 0.85, yB + 0.32, 2.4); }
  return fusion(P);
}
function pyloneLoin(p, larg, tr) { const P = [], y0 = p.y0, hx = p.y, yB = hx - 0.62; if (tr) { for (const x of [-1, 1]) for (const z of [-1, 1]) P.push(tube(V(x * 1.25, y0 - 1, z * 1.25), V(x * 0.5, yB, z * 0.5), 0.1, 0.09, C.acier, 4)); for (let k = 1; k < 5; k++) { const e = lerp(1.25, 0.5, k / 5) * 2, y = lerp(y0, yB, k / 5); P.push(boite(e, 0.08, e, C.acierS, 0, y, 0)); } } else P.push(teinte(new THREE.CylinderGeometry(0.25, 0.43, yB - y0 + 1, 7).translate(0, (yB + y0) / 2 - 0.5, 0), C.acier));
  P.push(boite(larg * 2 - 0.9, 0.36, 0.42, C.acier, 0, yB, 0)); for (const s of [-1, 1]) P.push(boite(0.12, 0.34, 2.4, C.jaune, s * larg, hx - 0.26, 0, 0, -Math.atan(p.pt))); return fusion(P); }
// ── gares. Repère local : la ligne part vers +z, la poulie est centrée en z = -0,6
function gare(type) {
  const A = [], T = type === 'siege' ? C.rouge : type === 'cabine' ? C.jaune : C.rouge, Ts = type === 'cabine' ? C.jauneS : C.rougeS;
  A.push(coque(0.95, 1.25, 0.25, [[-4, 0, C.beton], [3.7, 0, C.beton], [4.0, 0.22, C.beton]], 3).translate(0, 0, -0.6), coque(0.6, 0.6, 0.16, [[-4, 0, C.beton], [4.1, 0, C.beton]], 3).translate(0, 0, 2.4), doux(0.5, 0.42, 4.6, 0.08, C.acierS, 0, 4.18, 0.9), teinte(new THREE.CylinderGeometry(0.34, 0.42, 1.2, 12).translate(0, 4.5, -0.6), C.acierS), doux(0.36, 1, 0.36, 0.06, C.acierS, 0, 4.75, 2.4));
  A.push(coque(6.9, 8.2, 2.1, [[4.92, 0.5, C.noir], [5.02, 0.06, C.acierS], [5.02, 0.02, Ts], [5.14, 0, T], [5.62, 0, T], [5.62, 0.04, C.blanc], [5.76, 0.12, C.blanc], [5.92, 0.5, C.blanc], [6, 1.3, C.blanc]], 7).translate(0, 0.15, -0.4));
  for (const s of [-1, 1]) A.push(tuyau([[s * 2.4, 4.95, 3.4], [s * 2.4, 4.95, -0.6]], 0.05, C.acierS, 2, 5)); return { fixe: fusion(A) };
}
function poulie() { const P = [teinte(new THREE.TorusGeometry(2.32, 0.1, 6, 32).rotateX(Math.PI / 2), C.jaune), teinte(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 14), C.noir)]; for (let i = 0; i < 8; i++) P.push(boite(1.95, 0.12, 0.1, C.jaune, 1.3, 0, 0).rotateY(i * Math.PI / 4)); return fusion(P); }
// cabane du conducteur : morceaux par matériau
function cabane(aj) {
  aj('pierre', boite(2.7, 1.5, 2.5, '#8f8a86', 0, -0.55, 0)); aj('planches', boite(2.4, 2.1, 2.2, '#8a5a38', 0, 1.2, 0)); const tri = new THREE.Shape(); tri.moveTo(-1.2, 0); tri.lineTo(1.2, 0); tri.lineTo(0, 0.72); tri.closePath(); aj('planches', teinte(new THREE.ExtrudeGeometry(tri, { depth: 2.2, bevelEnabled: false }).translate(0, 2.25, -1.1), '#7a4f31'));
  for (const s of [-1, 1]) { aj('bardeaux', boite(1.78, 0.13, 3, '#8a7a68', s * 0.77, 2.63, 0, 0, 0, -s * 0.54)); }
  const fen = (x, z, ry, w) => { const O = g => g.rotateY(ry).translate(x, 1.45, z); aj('uni', O(boite(w + 0.14, 1.0, 0.07, '#e6e0d2'))); aj('verre', O(boite(w, 0.86, 0.1, '#33424e'))); aj('uni', O(boite(0.05, 0.86, 0.12, '#e6e0d2'))); aj('uni', O(boite(w + 0.1, 0.16, 0.18, '#7a5236', 0, -0.6, 0.1))); }; fen(0, 1.1, 0, 1.5); fen(1.2, 0.1, Math.PI / 2, 1.2); fen(-1.2, 0.1, -Math.PI / 2, 1.2); aj('planches', boite(0.85, 1.8, 0.08, '#4b3324', 0, 1.0, -1.12)); aj('uni', tube(V(0.5, 2.6, -0.5), V(0.5, 3.6, -0.5), 0.09, 0.09, C.acierS, 7));
}
// ── défis : arche gonflable de départ, oriflammes, portique d'arrivée, portes
function archeFixe() { // bandes blanches, lests, haubans
  const P = []; for (const [a, b] of [[0.105, 0.17], [0.262, 0.285], [0.715, 0.738], [0.83, 0.895]]) P.push(boudin(0.452, C.blanc, a, b, 6)); for (const s of [-1, 1]) { P.push(coque(1.3, 1.2, 0.35, [[-0.5, 0, C.noir], [0.1, 0, C.noir], [0.2, 0.1, '#3a4048']], 3).translate(s * 3.35, 0, 0)); for (const z of [-1, 1]) P.push(tube(V(s * 3.45, 3, 0), V(s * 4.3, -0.1, z * 1.9), 0.014, 0.014, C.blanc, 3), doux(0.14, 0.2, 0.14, 0.04, C.jaune, s * 4.3, 0, z * 1.9)); } return fusion(P);
}
function portique() {
  const P = []; for (const s of [-1, 1]) { P.push(...treillis(V(s * 6, -0.6, 0), V(s * 6, 5.3, 0), 0.2, C.acier, 0.62), coque(1.5, 1.5, 0.3, [[-0.8, 0, C.noir], [0.14, 0, C.noir], [0.24, 0.1, '#3a4048']], 2).translate(s * 6, 0, 0), coque(0.8, 0.8, 0.25, [[0.2, 0, '#a83a2d'], [1.9, 0, '#c04535'], [1.96, 0.08, C.blanc]], 3).translate(s * 6, 0, 0)); } P.push(...treillis(V(-6.2, 5.3, 0), V(6.2, 5.3, 0), 0.2, C.acier, 0.62));
  P.push(doux(11.2, 1.12, 0.06, 0.02, '#16324a', 0, 4.42, 0)); for (const z of [-1, 1]) for (const s of [-1, 1]) for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) P.push(boite(0.28, 0.28, 0.01, '#f2ede2', s * (3.45 + i * 0.28), 4 + j * 0.28, z * 0.034)); return fusion(P);
}
// panneau de départ d'un sentier : deux poteaux, une planche peinte à la couleur du niveau
function pancarte(c) { const P = []; for (const s of [-1, 1]) P.push(tube(V(s * 1.05, -0.5, 0), V(s * 1.05, 2.05, 0), 0.075, 0.065, '#7a5638', 7)); P.push(doux(2.5, 0.52, 0.07, 0.02, c, 0, 1.62, 0), doux(2.5, 0.05, 0.09, 0.015, '#efe6d2', 0, 1.91, 0), doux(2.5, 0.05, 0.09, 0.015, '#efe6d2', 0, 1.33, 0)); for (const s of [-1, 1]) P.push(boite(1.5, 0.05, 0.3, '#7a5638', s * 0.68, 2.2, 0, 0, 0, -s * 0.24)); return fusion(P); }
function banc() { const P = [boite(1.9, 0.07, 0.4, '#a9825a', 0, 0.46, 0), boite(1.9, 0.26, 0.05, '#a9825a', 0, 0.8, -0.24, 0, -0.15)]; for (const s of [-1, 1]) P.push(boite(0.1, 0.46, 0.38, '#6e5038', s * 0.75, 0.22, 0), boite(0.08, 0.5, 0.06, '#6e5038', s * 0.75, 0.68, -0.24, 0, -0.15)); return P; }
export { C, pince, siege, benne, galets, passerelle, pylone, pyloneTreillis, pyloneLoin, gare, poulie, cabane, archeFixe, portique, pancarte, banc };
