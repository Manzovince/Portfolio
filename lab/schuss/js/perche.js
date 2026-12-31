// Le vieux téléski : modèles des pièces, des archets, des poulies de bout de ligne, de la motoneige, et mouvement. Tracé et données dans est.js
import { THREE, V, col, teinte, fusion, boite, tube } from './geo.js?v=23'; import { scene, lam } from './gl.js?v=23'; import { doux, tuyau } from './structures.js?v=23'; import { gerbe } from './effets.js?v=23';
import { clamp, damp, lerp } from './util.js?v=23'; import * as R from './relief.js?v=23'; import { PIECES, MATS, MOTO, U0, U1, reparable } from './est.js?v=23'; import { place, lieu } from './lieux.js?v=23';
const PI = Math.PI, cyl = (r, H, c, x = 0, y = 0, z = 0, s = 14) => teinte(new THREE.CylinderGeometry(r, r, H, s).translate(x, y, z), c), tore = (r, e, c, n = 22) => teinte(new THREE.TorusGeometry(r, e, 7, n), c);
export const HP = 5.6;   // hauteur des poteaux
// ── les trois pièces, debout dans la neige
const poulie = () => fusion([tore(0.52, 0.075, '#c8442f'), tore(0.42, 0.03, '#8a2f22'), ...[0, 1, 2].map(i => boite(0.9, 0.08, 0.06, '#b03a28', 0, 0, 0, 0, 0, i * PI / 3)), cyl(0.12, 0.2, '#3b3f45', 0, 0, 0).rotateX(PI / 2)]);
const courroie = () => fusion([0, 1, 2].map(i => tore(0.42 - i * 0.075, 0.045, i % 2 ? '#4a3327' : '#6b4835').scale(1, 1, 2.6).rotateX(0.12 * i)).concat(boite(0.12, 0.2, 0.3, '#c9a24a', 0.42, 0, 0)));
const manivelle = () => fusion([tuyau([[0, -0.5, 0], [0, 0.1, 0], [0.02, 0.16, 0], [0.5, 0.18, 0], [0.55, 0.22, 0], [0.55, 0.3, 0]], 0.055, '#5a6068', 20, 8, 0.1), cyl(0.075, 0.36, '#c8442f', 0.55, 0.46, 0), cyl(0.11, 0.14, '#3b3f45', 0, -0.44, 0)]);
export const FORMES = [poulie, courroie, manivelle];
export const reperePiece = () => fusion([tube(V(0.95, -0.3, 0), V(1.02, 2.5, 0), 0.035, 0.03, '#8a6a45', 6), doux(0.62, 0.36, 0.03, 0.012, '#f08a24', 1.34, 2.24, 0)]);
export const archet = () => fusion([tube(V(0, 0, 0), V(0, -2.5, 0), 0.02, 0.02, '#4a4744', 5), cyl(0.1, 0.34, '#b98a2e', 0, -0.2, 0, 8), doux(1, 0.07, 0.07, 0.03, '#b98a2e', 0, -2.5, 0)]);
export const motoneige = () => fusion([doux(0.62, 0.34, 1.5, 0.1, '#d8a12c', 0, 0.5, 0.35), doux(0.5, 0.3, 0.7, 0.1, '#e8b53a', 0, 0.76, 0.62, 0, 0.25), doux(0.42, 0.18, 1.1, 0.07, '#23272d', 0, 0.76, -0.4), doux(0.46, 0.3, 1.9, 0.12, '#2b2f36', 0, 0.2, -0.3), doux(0.5, 0.34, 0.03, 0.01, '#a9c3d2', 0, 1.06, 0.72, 0, -0.5), tube(V(-0.36, 1.05, 0.34), V(0.36, 1.05, 0.34), 0.028, 0.028, '#23272d', 6), tube(V(0, 0.7, 0.5), V(0, 1.05, 0.34), 0.035, 0.03, '#23272d', 6), doux(0.24, 0.1, 0.05, 0.02, '#f7f1dc', 0, 0.72, 1.02),
  ...[-1, 1].flatMap(s => [tuyau([[s * 0.42, 0.06, 0.2], [s * 0.42, 0.05, 1.2], [s * 0.42, 0.26, 1.55]], 0.05, '#c8442f', 12, 6), tube(V(s * 0.24, 0.45, 0.75), V(s * 0.42, 0.1, 0.8), 0.03, 0.03, '#4a5058', 5)])]);
// poulie de bout de ligne : grande roue horizontale sur son châssis
export const bout = () => [fusion([tore(1, 0.07, '#c8442f', 30).rotateX(PI / 2), ...[0, 1, 2].map(i => boite(1.95, 0.06, 0.1, '#8a2f22', 0, 0, 0, i * PI / 3)), cyl(0.16, 0.3, '#3b3f45')]), fusion([cyl(0.09, 0.9, '#5a6068', 0, 0.4, 0), boite(0.16, 0.16, 1.3, '#7a4a34', 0, 0.85, 0)])];

let G, P = [], roues = [], barres, moteur, mat; const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), un = V(1, 1, 1), bas = V(0, -1, 0), a = V(), b = V();
// hauteur du câble à u mètres, d'un poteau au suivant, avec un léger creux
const tete = u => { const l = lieu('teleski'), p = place(l, u); return R.sol(p.x, p.z) + HP + 0.3; };
export function cable(u, v, o = V()) { let i = 0; while (i < MATS.length - 2 && MATS[i + 1] > u) i++; const t = clamp((MATS[i] - u) / (MATS[i] - MATS[i + 1])), p = place(lieu('teleski'), u, v); return o.set(p.x, lerp(tete(MATS[i]), tete(MATS[i + 1]), t) - Math.sin(t * PI) * (MATS[i] - MATS[i + 1] > 42 ? 0.8 : 0.45), p.z); }
export function creerPerche(L) {
  mat = lam({}, { lum: 0.08 }); const met = (g, x, y, z, ry = 0) => { const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; scene.add(m); return m; }, l = lieu('teleski');
  PIECES.forEach((p, i) => { const m = met(FORMES[i](), p.x, p.y + 0.62, p.z, 0.6 + i), f = met(reperePiece(), p.x, p.y, p.z, 0.6 + i); m.scale.setScalar(1.5); P.push([m, f]); });
  for (const u of [MATS[0], MATS.at(-1)]) { const c = cable(u, 0), [r, f] = bout(); roues.push(met(r, c.x, c.y, c.z, l.a)); met(f, c.x, c.y - 0.05, c.z, l.a); }
  // sur la cabane : la mécanique, visible une fois remontée
  { const p = place(l, 46.5, 3.4), y = R.sol(p.x, p.z); moteur = met(fusion([doux(0.9, 0.9, 1.3, 0.08, '#3f6b57', 0, 0.55, 0), poulie().rotateY(PI / 2).translate(0.56, 0.75, 0), manivelle().rotateZ(-PI / 2).translate(0.1, 1.15, 0.45), cyl(0.07, 0.8, '#3b3f45', -0.3, 1.3, -0.4)]), p.x, y, p.z, l.a); }
  met(motoneige(), MOTO.x, MOTO.y, MOTO.z, MOTO.a);
  barres = new THREE.InstancedMesh(archet(), lam({}, { rev: 1 }), L.n); barres.frustumCulled = false; barres.castShadow = true; scene.add(barres);
}
// tenu : { s } du skieur tracté, ou null
export function majPerche(dt, t, S, E, L, tire) {
  P.forEach(([m, f], i) => { const v = !E.pieces.includes(i); m.visible = f.visible = v; if (v && Math.hypot(S.x - m.position.x, S.z - m.position.z) < 70 && Math.random() < dt * 5) gerbe(m.position.x + (Math.random() - 0.5) * 1.4, m.position.y + Math.random(), m.position.z, 0, 1.2, 0, 0.14, 0.8, 0.8); });
  moteur.visible = E.repare; const roue = E.trouves.includes('teleski'); L.arret = !E.repare && !roue; if (!E.repare) L.v = 0.7; else if (!L.v0 && L.v < 3) L.v = damp(L.v, 3, 0.8, dt);
  if (Math.abs(S.x - 1395) > 330 || Math.abs(S.z - 750) > 420) return; if (!L.arret) roues.forEach(r => { r.rotation.y -= L.v * dt; });
  const tot = L.len * 2; for (let i = 0; i < L.n; i++) { const s = (i * tot / L.n + L.phase) % tot, m = s < L.len, u = m ? U0 - s : U1 + s - L.len, e = Math.min(s, tot - s), h = Math.abs(s - L.len), c = e < 2 ? -Math.sin(e / 2 * PI / 2) * (m ? 1 : -1) : h < 2 ? -Math.sin(h / 2 * PI / 2) * (m ? 1 : -1) : m ? -1 : 1;
    cable(u, c, a); if (tire && tire.i === i) { b.set(S.x - Math.sin(S.cap) * 0.28, S.y + 0.72, S.z - Math.cos(S.cap) * 0.28); const d = b.clone().sub(a), k = d.length(); q4.setFromUnitVectors(bas, d.divideScalar(k)); un.set(1, k / 2.5, 1); }
    else { un.set(1, 1, 1); q4.setFromUnitVectors(bas, b.set(Math.sin(t * 0.9 + i * 2) * 0.05, -1, Math.sin(t * 0.7 + i) * 0.05).normalize()).multiply(QY); } barres.setMatrixAt(i, m4.compose(a, q4, un)); }
  un.set(1, 1, 1); barres.instanceMatrix.needsUpdate = true;
}
const QY = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), -0.55);
