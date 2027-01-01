// Le kayak, le pagayeur et sa pagaie : le geste suit la physique (coup, pagaie plantée, repos)
import * as THREE from 'three'; import { clamp, lerp, damp } from './util.js?v=14'; import { V, teinte, fusion } from './formes.js?v=14'; import { TEINTE as T, peint, coque, accastillage, jupe, gilet, casque, cheveux, main, pagaie as formePagaie } from './costume.js?v=14'; import { GEO } from './perso.js?v=14'; import { scene, lam } from './gl.js?v=14'; import { surface } from './riviere.js?v=14'; import { BATEAUX } from './flotte.js?v=14'; import { planche, accessoires } from './planche.js?v=14'; import { homme, majPagayeur } from './rameur.js?v=14';
const mat = lam({ side: THREE.DoubleSide }, { rev: 2 }), mesh = (g, p) => { const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; p.add(m); return m; };
export const corps = new THREE.Group(); corps.rotation.order = 'YXZ'; scene.add(corps); export const buste = new THREE.Group(); corps.add(buste); buste.position.set(0, 0.16, -0.12);
const formes = {}, forme = m => formes[m.n] ||= m.sup ? [planche(m), accessoires(m)] : [coque(m), accastillage(m)], hull = mesh(forme(BATEAUX.riviere)[0], corps), garni = mesh(forme(BATEAUX.riviere)[1], corps); let vu = BATEAUX.riviere, gonfle = 1; const jup = mesh(jupe(), corps);
export const gonfler = () => { gonfle = 0.25; };   // le packraft ou le paddle se déplie quand on le remet à l'eau
mesh(fusion([peint(GEO.torse(), T.petrole), gilet(), peint(GEO.cou().scale(1, 0.12, 1).translate(0, 0.58, 0.006), T.peau)]), buste);
const tete = new THREE.Group(); buste.add(tete); tete.position.set(0, 0.7, 0.02); mesh(fusion([peint(GEO.tete(), T.peau), casque(), cheveux(T.cheveux)]), tete);
const B = [0, 1].map(() => ({ haut: mesh(peint(GEO.bras(), T.petrole), buste), bas: mesh(fusion([peint(GEO.avbras(), T.petrole), teinte(new THREE.CylinderGeometry(0.043, 0.047, 0.1, 10).translate(0, 0.9, 0), T.noir)]), buste), main: mesh(main(T.peau), buste) }));
const pagaie = new THREE.Group(); buste.add(pagaie); mesh(formePagaie(), pagaie);
const HAUT = V(0, 1, 0), X = V(1, 0, 0), entre = (m, a, b) => { const d = b.clone().sub(a), l = d.length(); m.position.copy(a); m.scale.set(1, l, 1); m.quaternion.setFromUnitVectors(HAUT, d.divideScalar(l || 1)); };
const C = V(0, 0.32, 0.42), D = V(1, 0.05, 0.05), cc = V(), dd = V(); let tor = 0;
// place le centre de la pagaie et son axe (de la droite vers la gauche) ; la pelle du côté c est dans l'eau
function vise(c, lon, fond) { const s = c === 0 ? 1 : -1, bx = 0.62 * s, by = -0.17 + fond, bz = lon; const hx = -0.24 * s, hy = 0.62, hz = 0.44 + lon * 0.12; dd.set(bx - hx, by - hy, bz - hz).normalize(); cc.set(bx, by, bz).addScaledVector(dd, -1.02); dd.multiplyScalar(s); }
let leve = 0;
export function majBateau(k, dt, t) {
  if (vu !== k.m) { vu = k.m; [hull.geometry, garni.geometry] = forme(vu); } gonfle = damp(gonfle, 1, 5, dt); for (const m of [hull, garni, jup]) m.scale.set(0.5 + gonfle / 2, gonfle, 0.3 + gonfle * 0.7);
  // sur le rebord d'une chute, la coque enjambe l'arête : on la soulève pour que l'eau ne la recouvre pas
  let sou = 0; if (Math.cos(k.gite) > 0.5) for (const u0 of [-0.95, -0.6, -0.3, 0.3, 0.6]) { const u = u0 * k.m.long; const y = surface(k.x + Math.sin(k.cap) * u, k.z + Math.cos(k.cap) * u, t); if (y > -50) sou = Math.max(sou, y - (k.y + Math.sin(k.tang) * u) - 0.05); }
  leve = damp(leve, Math.min(sou, 0.7), sou > leve ? 22 : 7, dt);
  const gb = k.m.sup ? k.gite * 0.5 : k.gite;   // sur le paddle, c'est surtout le corps qui penche
  corps.position.set(k.x, k.y + leve - 0.1 + 0.11 * (1 - Math.cos(gb)), k.z); corps.rotation.set(-k.tang, k.cap, -gb);
  homme.visible = !!k.m.sup && buste.visible && corps.visible; if (k.m.sup) { buste.visible = jup.visible = false; if (homme.visible) majPagayeur(k, dt, t, corps.position.y, gb, gonfle); return; } let v = 9, to = 0;
  if (k.coup) { const u = clamp(k.coup.t / 0.4), a = k.coup.type > 0 ? u : 1 - u; vise(k.coup.c, lerp(0.98, -0.3, a), 0.05 + 0.25 * Math.pow(Math.abs(u * 2 - 1), 5)); v = 30; to = (k.coup.c === 0 ? 1 : -1) * lerp(-0.42, 0.42, a); }
  else if (k.plantee(0) !== k.plantee(1)) { const c = k.plantee(0) ? 0 : 1; vise(c, -0.28, 0.04 + Math.sin(t * 9) * 0.02); v = 16; to = (c === 0 ? 1 : -1) * 0.4; }
  else { const s = k.dernier === 0 ? 1 : -1; cc.set(0, 0.36, 0.42); dd.set(1, 0.14 * s + Math.sin(t * 1.3) * 0.03, -0.1 * s).normalize(); }
  for (const a of 'xyz') { C[a] = damp(C[a], cc[a], v, dt); D[a] = damp(D[a], dd[a], v, dt); } D.normalize(); tor = damp(tor, to, 12, dt); buste.rotation.y = 0; pagaie.position.copy(C); pagaie.quaternion.setFromUnitVectors(X, D);
  buste.rotation.set(0.1, 0, clamp(k.gite, -0.6, 0.6) * (k.etat === 'droit' ? 0.7 : 0)); tete.rotation.y = clamp(-tor * 0.4 + clamp(k.r, -1, 1) * 0.35, -0.6, 0.6);
  for (const i of [0, 1]) { const s = i === 0 ? 1 : -1, ep = V(0.215 * s * Math.cos(tor), 0.5, -0.215 * s * Math.sin(tor)), m = C.clone().addScaledVector(D, 0.36 * s), d = m.clone().sub(ep), l = Math.min(d.length(), 0.6), mi = ep.clone().add(m).multiplyScalar(0.5), h = Math.sqrt(Math.max(0, 0.31 * 0.31 - l * l / 4)); mi.addScaledVector(V(0.75 * s, -0.75, -0.2).normalize(), h); entre(B[i].haut, ep, mi); entre(B[i].bas, mi, m); B[i].main.position.copy(m); B[i].main.quaternion.copy(pagaie.quaternion); }
  jup.visible = buste.visible;
}
// pièces visibles du bateau et du pagayeur, pour l'onglet Assets
// les bateaux posés au bord des lacs : mêmes formes, sans pagayeur, dessinés seulement de près
const poses = []; export function majEchoues(L, px, pz) { L.forEach((b, i) => { let g = poses[i]; const pres = Math.hypot(b.x - px, b.z - pz) < 190; if (!g) { if (!pres) return; g = poses[i] = new THREE.Group(); g.rotation.order = 'YXZ'; mesh(forme(BATEAUX.riviere)[0], g); mesh(forme(BATEAUX.riviere)[1], g); const p = mesh(formePagaie(), g); p.position.set(0.05, 0.3, -0.62); p.rotation.set(0, 0.35, 0.03); scene.add(g); } g.visible = pres; if (!pres) return; const m = BATEAUX[b.b]; if (g.m !== m) { g.m = m; [g.children[0].geometry, g.children[1].geometry] = forme(m); g.children[2].visible = !m.sup; } g.position.set(b.x, b.y - 0.1, b.z); g.rotation.set(-b.tang, b.cap, -0.12); }); }
export const pieces = () => { const L = []; for (const g of vu.sup ? [hull, garni, homme] : [corps]) g.traverse(q => { if (q.isMesh) L.push(q); }); return L; };
export function pelle(c) { corps.updateMatrixWorld(true); return pagaie.localToWorld(V(c === 0 ? 1.02 : -1.02, 0, 0)); }
