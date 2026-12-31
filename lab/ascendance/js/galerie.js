// Onglet Assets (mode admin) des trois jeux de montagne : fabrique et rend les éléments ; la page elle-même est dans vitrine.js. Fichier partagé : l'original est dans commun/js/, les jeux n'en ont qu'une copie
// Chaque jeu donne sa liste dans assets.js. Le rendu passe par un second moteur, avec les vrais matériaux du jeu : rien n'est touché dans la partie en pause derrière le panneau.
import * as THREE from 'three'; import { vitrine } from './vitrine.js?v=23';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), I4 = new THREE.Matrix4();
const px = (...a) => { const t = new THREE.DataTexture(new Uint8Array(a), 1, 1); t.needsUpdate = true; return t; };

// ── outils pour les listes : tout devient une instance, comme dans le jeu (les matériaux des arbres et des rochers l'exigent)
export const objet = (...L) => { const g = new THREE.Group(); for (const [geo, mat, M] of L) { const P = M || [I4], m = new THREE.InstancedMesh(geo, mat, P.length); P.forEach((x, i) => m.setMatrixAt(i, x)); m.castShadow = m.receiveShadow = true; m.customDepthMaterial = mat.prof; g.add(m); } return g; };
// copie figée de ce que le jeu vient de dessiner dans ses lots d'instances (personnages, voiles)
export function figer(lots) { const G = new THREE.Group(); for (const m of lots) { if (!m) continue; const n = m.isInstancedMesh ? m.count : m.geometry.instanceCount; if (!n) continue; let g = m.geometry; if (Object.values(g.attributes).some(a => a.isInstancedBufferAttribute)) { const s = g; g = new s.constructor(); g.setIndex(s.index); for (const k in s.attributes) g.setAttribute(k, s.attributes[k].isInstancedBufferAttribute ? s.attributes[k].clone() : s.attributes[k]); if (s.isInstancedBufferGeometry) g.instanceCount = n; }
  let c; if (m.isInstancedMesh) { c = new THREE.InstancedMesh(g, m.material, n); c.instanceMatrix.array.set(m.instanceMatrix.array.subarray(0, n * 16)); if (m.instanceColor) c.instanceColor = new THREE.InstancedBufferAttribute(m.instanceColor.array.slice(0, n * 3), 3); } else { c = new m.constructor(g, m.material); c.userData.fil = 1; } c.castShadow = m.castShadow; c.receiveShadow = m.receiveShadow; c.customDepthMaterial = m.customDepthMaterial; G.add(c); } return G; }
// animal : corps, quatre pattes ou deux ailes, qui bougent dans la grande vue
export function bete(E, mat) { const m = E.m(), e = E.e, G = new THREE.Group(), add = (g, n) => { const i = new THREE.InstancedMesh(g, mat, n); i.castShadow = i.receiveShadow = true; G.add(i); return i; }, corps = add(m.corps, 1), pat = m.patte && add(m.patte, 4), ail = m.aile && add(m.aile, 2), M = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler();
  corps.setMatrixAt(0, M.makeScale(e, e, e)); G.userData.anime = t => { if (pat) { for (let k = 0; k < 4; k++) { const sx = k & 1 ? 1 : -1, sz = k & 2 ? 1 : -1; pat.setMatrixAt(k, M.compose(V(sx * m.px * e, m.h * e, sz * m.pz * e), q.setFromEuler(eu.set(Math.sin(t * 4 + (sx * sz > 0 ? 0 : Math.PI)) * 0.32, 0, 0)), V(e, e, e))); } pat.instanceMatrix.needsUpdate = true; }
    if (ail) { for (const s of [-1, 1]) ail.setMatrixAt(s > 0 ? 1 : 0, M.compose(V(s * m.s * 0.3 * e, m.s * 0.2 * e, 0), q.setFromEuler(eu.set(0, 0, s * (0.14 + 0.3 * Math.max(0, Math.sin(t * 0.8)) * Math.sin(t * 7)))), V(s * e, e, e))); ail.instanceMatrix.needsUpdate = true; } }; G.userData.anime(0); return G; }

// ── studio : une seule image à la fois, recopiée dans la vignette ou la grande vue
let st = null; function studio(J) {
  if (st) return st; const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); r.setPixelRatio(1); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.95;
  const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.1, 500), hemi = new THREE.HemisphereLight('#cfe2ff', J.sol, 1.9), sun = new THREE.DirectionalLight('#fff0d4', 3.1); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.radius = 3; s.add(hemi, sun, sun.target); s.background = new THREE.Color(J.fond);
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d'), d = c.createRadialGradient(64, 64, 0, 64, 64, 64); d.addColorStop(0, '#fff'); d.addColorStop(0.35, '#fff'); d.addColorStop(1, '#000'); c.fillStyle = d; c.fillRect(0, 0, 128, 128);
  const sol = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: J.sol, alphaMap: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false })); sol.receiveShadow = true; s.add(sol);
  // valeurs neutres des réglages partagés du jeu (heure, pluie, ombres du relief, position du joueur), le temps d'une image
  const N = { uMouille: 0, uPluie: 0, uNuit: 0, uNuage: 0, uVent: 0.7, uPhareI: 0, tA: px(0, 0, 0, 0), tN: px(0, 0, 0, 0), tOmbre: px(255, 255, 255, 255), uJoueur: V(-999, -999, 0), uCam: V(), uPied: V(), uHerbe: 1, uSoleil: V(0, 1, 0), uSoleilC: new THREE.Color('#fff0d4').multiplyScalar(1.5), uCiel: new THREE.Color('#cfe2ff').multiplyScalar(0.9), uT: 0 };
  return st = { r, s, cam, sun, sol, N, hemi, fond: new THREE.Color(J.fond), w: 0, h: 0 };
}
// heure de la lumière : à 13 h, le studio tel qu'il a été réglé ; vers 5 h et 21 h, un soleil bas et chaud sous un ciel sombre
let H = 13; const C = c => new THREE.Color(c), JOUR = [C('#fff0d4'), C('#cfe2ff')], SOIR = [C('#ff9450'), C('#8c9cd0')], NUIT = C('#39466e');
function eclairer(S) { const e = Math.max(0, Math.sin(Math.PI * (H - 5) / 16)), b = (1 - e) ** 2, N = S.N; S.haut = 0.1 + 0.75 * e; S.cote = (H - 13) * 0.13;
  S.sun.color.lerpColors(JOUR[0], SOIR[0], b); S.sun.intensity = 3.1 * (1 - 0.55 * b); S.hemi.color.lerpColors(JOUR[1], SOIR[1], b); S.hemi.intensity = 1.9 * (1 - 0.5 * b); S.s.background.copy(S.fond).lerp(NUIT, b * 0.8);
  N.uSoleilC.copy(S.sun.color).multiplyScalar(1.5 * (1 - 0.55 * b)); N.uCiel.copy(S.hemi.color).multiplyScalar(0.9 * (1 - 0.5 * b)); }
function mesurer(o, it) { const b = new THREE.Box3(), x = new THREE.Box3(); let tri = 0; o.updateMatrixWorld(true); o.traverse(m => { if (!m.geometry) return; const g = m.geometry; if (!m.userData.fil) { if (m.isInstancedMesh) { m.computeBoundingBox(); x.copy(m.boundingBox); } else { g.computeBoundingBox(); x.copy(g.boundingBox); } b.union(x.applyMatrix4(m.matrixWorld)); tri += (g.index ? g.index.count : g.attributes.position.count) / 3 * (m.count ?? 1); } m.frustumCulled = false; }); const y = o.userData.y ?? (it.pose === 'bas' ? b.min.y : 0); if (it.pose !== 'air') b.min.y = Math.min(Math.max(b.min.y, y), b.max.y); return { y, c: b.getCenter(V()), t: b.getSize(V()), b, tri: Math.round(tri) }; }
function rendre(J, it, o, w, h, vue, t) {
  const S = studio(J), m = o.mes, U = J.U; eclairer(S); if (S.w !== w || S.h !== h) { S.r.setSize(S.w = w, S.h = h, false); S.cam.aspect = w / h; }
  const R = Math.max(m.t.length() / 2, 0.05), f = Math.min(1, S.cam.aspect), d = R / Math.sin(15 * Math.PI / 180) / f * 1.05 / vue.z, cp = Math.cos(vue.p); S.cam.near = Math.max(0.01, d - R * 8); S.cam.far = d + R * 14; S.cam.updateProjectionMatrix(); S.cam.position.set(m.c.x + Math.sin(vue.a) * cp * d, m.c.y + Math.sin(vue.p) * d, m.c.z + Math.cos(vue.a) * cp * d); S.cam.lookAt(m.c); S.cam.updateMatrixWorld();
  const a = vue.a + 0.75 + S.cote, dir = V(Math.sin(a) * 0.72, S.haut, Math.cos(a) * 0.72).normalize(); S.sun.position.copy(m.c).addScaledVector(dir, R * 4); S.sun.target.position.copy(m.c); S.sun.target.updateMatrixWorld(); const k = S.sun.shadow.camera; k.left = k.bottom = -R * 1.7; k.right = k.top = R * 1.7; k.near = R * 0.5; k.far = R * 9; k.updateProjectionMatrix(); S.sun.shadow.normalBias = R * 0.004;
  const y = m.y; S.sol.visible = it.pose !== 'air' && S.cam.position.y > y; S.sol.position.set(m.c.x, y, m.c.z); S.sol.scale.setScalar(R * 5);
  const N = S.N, av = {}; N.uCam.copy(S.cam.position); N.uPied.copy(m.c); N.uSoleil.copy(dir); N.uT = t; for (const q in N) if (U[q]) { av[q] = U[q].value; U[q].value = N[q]; }
  o.userData.anime?.(t); S.s.add(o); try { S.r.render(S.s, S.cam); } finally { S.s.remove(o); for (const q in av) U[q].value = av[q]; }
  return S.r.domElement;
}
function charger(it, loin) { const k = loin ? 'oL' : 'o'; if (it[k] === undefined) { try { const o = (loin ? it.loin : it.f)(); o.mes = mesurer(o, it); it[k] = o; } catch (e) { console.error('Assets :', it.n, e); it[k] = null; } } return it[k]; }

// une image seule, pour le carnet (commun/outils/vignettes-page.js)
export const vignette = (J, it, w, h) => { const o = charger(it); return o && rendre(J, it, o, w, h, { a: it.a ?? 0.6, p: it.p ?? 0.24, z: 1.1 }, 0.6); };

// ── page
const taille = v => v < 1 ? `${Math.round(v * 100)} cm` : `${v.toFixed(1).replace('.', ',')} m`;
let P = null; export function galerie(racine, J) {
  if (P?.racine === racine) { P.reprendre(); return P; }
  for (const i of J.items) i.p ??= 0.24;
  const G = vitrine(racine, {
    nom: J.nom, exemple: J.exemple, items: J.items, limites: { p: [-0.5, 1.45], z: [0.6, 6] }, heure: { min: 5, max: 21, val: () => H, change: h => { H = h; } },
    dessine(it, vue, w, h, t) { const o = charger(it, it.lointain); return o && rendre(J, it, o, w, h, vue, t); },
    actions: it => it.loin ? [{ t: 'Version lointaine', on: !!it.lointain, touche: 'v', clic: () => { it.lointain = !it.lointain; } }] : [],
    infos(it) { const o = charger(it, it.lointain); return o ? `${taille(o.mes.t.y)} de haut, ${taille(Math.max(o.mes.t.x, o.mes.t.z))} de large, ${o.mes.tri.toLocaleString('fr')} triangles` : 'cet élément n’a pas pu être affiché'; },
    ferme(it) { it.lointain = false; },
  });
  let actif = true, t0 = 0, t = 0; const boucle = ms => { if (racine.offsetParent === null) { actif = false; G.fermer(); return; } requestAnimationFrame(boucle); const dt = Math.min(0.05, Math.max(0, (ms - t0) / 1000)); t0 = ms; G.image(dt, t += dt); };
  P = { racine, J, ouvrir: G.ouvrir, fermer: G.fermer, reprendre() { if (!actif) { actif = true; t0 = performance.now(); requestAnimationFrame(boucle); } } }; requestAnimationFrame(boucle); return P;
}
