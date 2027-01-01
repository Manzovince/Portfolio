// Tout le décor : terrain en tuiles, eau, forêts et rochers instanciés, tapis d'herbe et de fleurs, chalets, remontées, modules
import { THREE, GB, V, col, teinte, fusion, facettes, boite, tube, toile, aiguilles, feuilles, brins, sapin, feuillu, buisson, touffe, texFleur, fougere, texFougere, rocher, graine, Rn } from './geo.js?v=24';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, camera, patch, lam, U, renderer, BRUIT } from './gl.js?v=24';
import { clamp, lerp, smooth, noise, mulberry32 } from './util.js?v=24';
import * as R from './relief.js?v=24';
import * as M from './monde.js?v=24';
import { ALT0 } from './relief.js?v=24';
import { REFLET, REFLET_TETE } from './reflets.js?v=24'; import * as O from './ouvrages.js?v=24'; import { COUL, LACS, VILLAGE, DECOS, ATTERROS, LIEUX, AERO } from './domaine.js?v=24';

// ── textures du monde (demi-flottants : filtrables partout, y compris iOS)
const hf = THREE.DataUtils.toHalfFloat;
export function texturesMonde() {
  const N = R.N, n = N * N, A = new Uint16Array(n * 4), B = new Uint16Array(n * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, o = k * 4;
    A[o] = hf(R.LAT[k]); A[o + 1] = hf(R.SENT[k]); A[o + 2] = hf(clamp(R.EAU[k], -2, 5)); A[o + 3] = hf(R.LAMPE[k]);
    const h = R.H[k], e = 3, cv = (R.H[j * N + Math.max(0, i - e)] + R.H[j * N + Math.min(N - 1, i + e)] + R.H[Math.max(0, j - e) * N + i] + R.H[Math.min(N - 1, j + e) * N + i]) / 4 - h;
    B[o] = hf(R.NX[k]); B[o + 1] = hf(R.NZ[k]); B[o + 2] = hf(clamp(cv * 0.5, -1, 1.5)); B[o + 3] = hf(R.BOIS[k]); }
  // hors sentier, la distance latérale garde le signe du bord le plus proche (sinon un faux axe apparaît à l'interpolation)
  { const L = R.LAT, S = new Int8Array(n); for (let k = 0; k < n; k++) if (L[k] < 39) S[k] = L[k] < 0 ? -1 : 1; for (let t = 0; t < 2; t++) { const C = S.slice(); for (let k = N + 1; k < n - N - 1; k++) if (!C[k]) { const s = C[k - 1] + C[k + 1] + C[k - N] + C[k + N] + C[k - N - 1] + C[k - N + 1] + C[k + N - 1] + C[k + N + 1]; if (s) S[k] = s < 0 ? -1 : 1; } } const D = hf(6), G = hf(-6); for (let k = 0; k < n; k++) if (L[k] > 39) A[k * 4] = S[k] < 0 ? G : D; }
  // les texels sont aux sommets de la grille : on décale d'un demi-texel via la taille du monde
  const mk = (d) => { const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t; };
  U.tA.value = mk(A); U.tN.value = mk(B); U.uMonde.value = N * R.PAS;
}
// ── terrain
const T = 64, TM = T * R.PAS, NT = R.TAILLE / TM, tuiles = [], idx = {}, solMat = patch(new THREE.MeshLambertMaterial(), { sol: 1 });
function indices(q) { if (idx[q]) return idx[q]; const n = T >> q, w = n + 3, I = []; for (let j = 0; j < w - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; I.push(a, c, b, b, c, d); } return idx[q] = new THREE.BufferAttribute(new Uint16Array(I), 1); }
function geoTuile(tx, tz, q) {   // jupe tout autour pour cacher les raccords entre niveaux de détail
  const n = T >> q, p = 1 << q, w = n + 3, P = new Float32Array(w * w * 3), jupe = [1.5, 4, 10, 22][q]; let k = 0, m = 1e9, mx = -1e9;
  for (let j = -1; j <= n + 1; j++) for (let i = -1; i <= n + 1; i++) { const a = clamp(i, 0, n), b = clamp(j, 0, n), x = tx * T + a * p, z = tz * T + b * p, h = R.H[z * R.N + x] - (a !== i || b !== j ? jupe : 0); P[k++] = x * R.PAS; P[k++] = h; P[k++] = z * R.PAS; m = Math.min(m, h); mx = Math.max(mx, h); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(indices(q)); g.boundingSphere = new THREE.Sphere(V(tx * TM + TM / 2, (m + mx) / 2, tz * TM + TM / 2), Math.hypot(TM * 0.72, (mx - m) / 2)); return g;
}
export function creerTerrain() { for (let j = 0; j < NT; j++) for (let i = 0; i < NT; i++) { const m = new THREE.Mesh(geoTuile(i, j, 3), solMat); m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m); tuiles.push({ m, i, j, q: 3, g: [, , , m.geometry] }); }
  // au-delà du domaine : le même relief, en anneaux de plus en plus lâches, peint par sommet
  const P = [], K = [], I = [], n = 128, D = [0, 14, 36, 66, 104, 150, 205, 270, 345, 430, 530, 640, 770, 920, 1090, 1290, 1520, 1780, 2080, 2420, 2800], c0 = R.TAILLE / 2, w = 4 * n; for (let k = 0; k < 4; k++) for (let i = 0; i < n; i++) { const t = i / n * R.TAILLE, [x, z] = [[t, 0], [R.TAILLE, t], [R.TAILLE - t, R.TAILLE], [0, R.TAILLE - t]][k]; for (const d of D) { const f = 1 + d / c0, X = c0 + (x - c0) * f, Z = c0 + (z - c0) * f; P.push(X, d ? lerp(R.sol(x, z), R.brut(X, Z), smooth(0, 70, d)) : R.sol(x, z) - 0.4, Z); } }
  const e = D.length; for (let i = 0; i < w; i++) for (let k = 0; k < e - 1; k++) { const a = i * e + k, b = ((i + 1) % w) * e + k; I.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); if (g.attributes.normal.getY(e + 3) < 0) { g.setIndex(I.reverse()); g.computeVertexNormals(); }
  teinte(g, '#ffffff'); const m = new THREE.Mesh(g, lam({}, { lointain: 1 })); m.frustumCulled = false; scene.add(m); }
let budget = 0;
export function majTerrain(c) { budget = 3; for (const t of tuiles) { const d = Math.max(0, Math.hypot((t.i + 0.5) * TM - c.x, (t.j + 0.5) * TM - c.z) - TM / 2); let q = d < 170 * densite.lod ? 0 : d < 520 * densite.lod ? 1 : d < 1300 * densite.lod ? 2 : 3; if (q === t.q) continue; if (!t.g[q]) { if (budget-- <= 0) continue; t.g[q] = geoTuile(t.i, t.j, q); } t.q = q; t.m.geometry = t.g[q]; } }
export function toutCharger(c) { for (let k = 0; k < 140; k++) majTerrain(c); }

// ── forêts et rochers : un InstancedMesh par variante et niveau de détail, rempli autour du joueur
const plages = {}, essences = [], MAXI = [360, 900, 3400];
const LOD = [76, 185, 572], FE = 9; export const densite = { lod: 1 };
export function creerForet() {
  plages.arbres = () => { const A = LOD[0] * densite.lod, B = LOD[1] * densite.lod; plage[0].value.set(0, 0, A * 0.78, A); plage[1].value.set(A * 0.78, A, B * 0.8, B); plage[2].value.set(B * 0.8, B, 1e6, 2e6); };
  const plage = [0, 1, 2].map(() => ({ value: new THREE.Vector4(0, 0, 1e6, 2e6) })), lods = f => [0, 1, 2].map(q => { const m = f(q); m.plage = plage[q]; return m; });
  const mf = (map, vent, lod = 2) => { const m = lam({ map, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide }, { vent, fnorm: 1, rev: 1, lod }), d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.4, side: THREE.DoubleSide }); m.shadowSide = THREE.DoubleSide; m.prof = d; return m; }, aig = lods(() => mf(aiguilles, 0.006)), feu = lods(() => mf(feuilles, 0.011)), tronc = lods(() => lam({}, { vent: 0.006, rev: 1, lod: 2 })), mz = ['#3e5222', '#6e8a30', '#b8c45a'].map((c, i) => 'c' + i), larch = { c0: '#3e5222', c1: '#6e8a30', c2: '#b8c45a', l: 0.84, t: -2 };
  const V0 = [{}, { l: 0.85, H: 12 }, { l: 1.12, H: 8.6 }, { c1: '#416e4a', c2: '#8cae60' }, { ...larch, H: 10.5 }, { l: 1.2, H: 7, c0: '#33552f', c1: '#587f42', c2: '#aac468' }, 'bouleau', 'chene', { ...larch, H: 8.8, c1: '#7f9a38', c2: '#cbd06a' }]; void mz;
  V0.forEach((o, v) => { const E = { n: [] }, ar = typeof o === 'string'; for (let q = 0; q < 3; q++) { const s = ar ? feuillu(v, q, o === 'bouleau') : sapin(v, q, o), L = [[s.f, (ar ? feu : aig)[q]]]; if (q < 2 || ar) L.push([s.tr, tronc[q]]);
      const cap = Math.round(MAXI[q]); E.n.push(L.map(([g, m]) => { const i = new THREE.InstancedMesh(g, m, cap); i.castShadow = q < 2 && m !== tronc[q]; i.customDepthMaterial = m.prof; i.receiveShadow = q === 0; i.frustumCulled = false; i.count = 0; i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(i); return i; })); } essences.push(E); });
  for (const a of M.arbres) a.m = new THREE.Matrix4().compose(V(a.x, a.y - 0.15, a.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(noise(a.x, a.z) * 0.09, a.a, noise(a.z, a.x) * 0.09)), V(a.s, a.s * (0.92 + 0.2 * (a.a % 1)), a.s)).elements;
  // buissons, racines et cailloux des sentiers
  const mb = [0, 1].map(q => { const m = mf(feuilles, 0.011, 1); m.plage = { value: q ? new THREE.Vector4(38, 48, 280, 330) : new THREE.Vector4(0, 0, 38, 48) }; return m; });
  for (const rh of [1, 0]) buis.push([0, 1].map(q => { const m = new THREE.InstancedMesh(buisson(rh * 7 + 2, rh, q), mb[q], 700); m.castShadow = !q; m.customDepthMaterial = mb[q].prof; m.receiveShadow = !q; m.frustumCulled = false; m.count = 0; scene.add(m); return m; }));
  for (const b of M.buissons) b.m = new THREE.Matrix4().compose(V(b.x, b.y - 0.05, b.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, b.a, 0)), V(b.s * 1.15, b.s, b.s * 1.15)).elements;
  for (let i = 0; i < 3; i++) { const m = new THREE.InstancedMesh(rocher(i + 1, ['bloc', 'dalle', 'bloc'][i], 1), rocMat, 520); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; scene.add(m); cail.push(m); }
  for (const c of M.cailloux) c.m = new THREE.Matrix4().compose(V(c.x, R.sol(c.x, c.z) + c.s * 0.1, c.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, c.a, 0)), V(c.s, c.s * 0.8, c.s)).elements;
  creerTapis(); creerForetLoin();
  for (let i = 0; i < 6; i++) rocs.push([7, 2].map(dt => { const m = new THREE.InstancedMesh(rocher(i, ['bloc', 'bloc', 'dalle', 'aiguille', 'dalle', 'bloc'][i], dt), rocMat, 450); m.setColorAt(0, col('#fff')); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; scene.add(m); return m; }));
  const nr = {}, up = V(0, 1, 0), nq = new THREE.Quaternion(); for (const r of M.rochers) { R.normale(r.x, r.z, nr); const f = k => Math.abs(Math.sin(r.x * 12.9 + r.z * 78.2 + k) * 43758.5) % 1; nq.setFromUnitVectors(up, V(nr.x, nr.y, nr.z).lerp(up, 0.35).normalize());
    r.m = new THREE.Matrix4().compose(V(r.x, r.y - 0.14 * r.s, r.z), nq.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(f(1) * 0.2 - 0.1, r.a, f(2) * 0.2 - 0.1))), V(r.s * (0.92 + 0.2 * f(3)), r.s * (0.88 + 0.3 * f(4)), r.s * (0.92 + 0.2 * f(5)))).elements; const l = 0.88 + 0.24 * f(6), c = f(7) * 0.1 - 0.05; r.c = [l * (1 + c), l, l * (1 - c)]; }
}
const rocMat = lam({}, { rev: 1, mousse: 1, proc: 'roche', retrait: 1 }), rocs = [], buis = [], cail = [];
// forêt au loin : un cône ou une boule par arbre, instanciés par blocs de 256 m, visibles seulement là où les vrais arbres s'effacent
const BL = 256, NB = Math.ceil(R.TAILLE / BL), blocs = [];
function creerForetLoin() {
  const pr = (P, c0, c1) => { const g = new THREE.LatheGeometry(P.map(p => new THREE.Vector2(...p)), 6), p = g.attributes.position, a = col(c0), b = col(c1), K = [], h = P[P.length - 1][1]; for (let i = 0; i < p.count; i++) { const q = a.clone().lerp(b, p.getY(i) / h); K.push(q.r, q.g, q.b); } g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.deleteAttribute('uv'); return g; };
  const G = [pr([[1.55, 0.7], [0, 9]], '#33502c', '#7f9a55'), pr([[1.2, 1.2], [2.3, 3.4], [0, 6.4]], '#3a5a26', '#a8c056')], mt = lam({}, { loinA: 1 }), t = [col('#ffffff'), col('#e4f0d0'), col('#d8ecd8'), col('#cfe6e0'), col('#e8f0a0'), col('#f2ffd8'), col('#f4ffd0'), col('#e4f4c8'), col('#f4f0a0')], c = col('#fff');
  for (const a of M.arbres) { const i = (a.x / BL | 0) + (a.z / BL | 0) * NB; (blocs[i] ||= { x: ((a.x / BL | 0) + 0.5) * BL, z: ((a.z / BL | 0) + 0.5) * BL, A: [], m: [] }).A.push(a); }
  for (const b of blocs) { if (!b) continue; let mn = 1e9, mx = -1e9; for (const a of b.A) { mn = Math.min(mn, a.y); mx = Math.max(mx, a.y + 14); } b.y = (mn + mx) / 2; b.r = Math.hypot(190, (mx - mn) / 2); for (const f of [0, 1]) { const A = b.A.filter(a => (a.v === 6 || a.v === 7) == f); if (!A.length) continue; const m = new THREE.InstancedMesh(G[f], mt, A.length); A.forEach((a, i) => { m.instanceMatrix.array.set(a.m, i * 16); m.setColorAt(i, c.copy(t[a.v]).multiplyScalar(0.86 + 0.28 * ((a.a * 7.3) % 1))); }); m.boundingSphere = new THREE.Sphere(V(b.x, b.y, b.z), b.r); m.matrixAutoUpdate = false; scene.add(m); b.m.push(m); } }
}
const der = V(1e9, 0, 0), derP = V(1e9, 0, 0), derQ = new THREE.Quaternion();
// dans le champ, élargi de ce que la caméra peut tourner ou avancer avant la prochaine mise à jour
let mV = null, tH = 1, tV = 1; const dansChamp = (x, y, z, r) => { const e = mV, a = -(e[2] * x + e[6] * y + e[10] * z + e[14]); if (a < -r) return false; const m = r + 0.12 * Math.abs(a); return Math.abs(e[0] * x + e[4] * y + e[8] * z + e[12]) < a * tH + m && Math.abs(e[1] * x + e[5] * y + e[9] * z + e[13]) < a * tV + m; };
const envoyer = (m, n) => { m.count = n; m.visible = n > 0; const A = m.instanceMatrix; A.clearUpdateRanges?.(); A.addUpdateRange?.(0, n * 16); A.needsUpdate = true; };
export function majForet(c, force) {   // c : le pilote, d'où se mesurent toutes les distances
    // seulement les arbres dans le champ (élargi) : la forêt entière compte 24 000 arbres
  const cam = camera.position, pi = U.uPied.value.copy(c); if (!force && cam.distanceTo(der) < 6 && pi.distanceTo(derP) < 6 && camera.quaternion.angleTo(derQ) < 0.07) { if (attente) majTapis(); return; } der.copy(cam); derP.copy(pi); derQ.copy(camera.quaternion); mV = camera.matrixWorldInverse.elements; tV = Math.tan(camera.fov * Math.PI / 360) * 1.06; tH = tV * camera.aspect; plages.arbres(); majTapis(force);
  const n = essences.map(() => [0, 0, 0]), cx = pi.x, cy = pi.y, cz = pi.z, A0 = LOD[0] * densite.lod * 0.78 - FE, A1 = LOD[0] * densite.lod + FE, B0 = LOD[1] * densite.lod * 0.8 - FE, B1 = LOD[1] * densite.lod + FE, D = LOD[2];
  const pose = (a, q) => { const E = essences[a.v].n[q], k = n[a.v][q]; if (k >= E[0].instanceMatrix.count) return; for (const m of E) m.instanceMatrix.array.set(a.m, k * 16); n[a.v][q]++; };
  for (const b of blocs) { if (!b) continue; const db = Math.hypot(b.x - cx, b.y - cy, b.z - cz); for (const m of b.m) m.visible = db + b.r > U.uFondu.value.x; if (db > D + b.r || !dansChamp(b.x, b.y, b.z, b.r)) continue;
    for (const a of b.A) { const d = Math.hypot(a.x - cx, a.y - cy, a.z - cz); if (d > D || !dansChamp(a.x, a.y + 5, a.z, 20)) continue; if (d < A1) pose(a, 0); if (d > A0 && d < B1) pose(a, 1); if (d > B0) pose(a, 2); } }
  essences.forEach((E, v) => E.n.forEach((L, q) => L.forEach(m => envoyer(m, n[v][q]))));
  const nr = rocs.map(() => [0, 0]); for (const r of M.rochers) { const d = Math.hypot(r.x - cx, r.y - cy, r.z - cz); if (d > Math.min(600, 26 + 224 * r.s) + FE) continue; const q = d < 34 + 18 * r.s * densite.lod ? 0 : 1, m = rocs[r.v][q], k = nr[r.v]; if (k[q] >= 450) continue; m.instanceMatrix.array.set(r.m, k[q] * 16); m.instanceColor.array.set(r.c, k[q]++ * 3); } rocs.forEach((L, i) => L.forEach((m, q) => { envoyer(m, nr[i][q]); m.instanceColor.needsUpdate = true; }));
  const nb = [[0, 0], [0, 0]], pb = (b, q) => { if (nb[b.v][q] < 700) buis[b.v][q].instanceMatrix.array.set(b.m, nb[b.v][q]++ * 16); }; for (const b of M.buissons) { const d = Math.hypot(b.x - cx, b.y - cy, b.z - cz); if (d > 330 + FE) continue; if (d < 48 + FE) pb(b, 0); if (d > 38 - FE) pb(b, 1); } buis.forEach((L, i) => L.forEach((m, q) => envoyer(m, nb[i][q])));
  const nc = [0, 0, 0]; for (const k of M.cailloux) { const d = Math.hypot(k.x - cx, k.z - cz); if (d > 26 + k.s * 200 + FE) continue; const v = k.v % 3; if (nc[v] < 520) cail[v].instanceMatrix.array.set(k.m, nc[v]++ * 16); } cail.forEach((m, i) => envoyer(m, nc[i]));
}
// ── tapis végétal autour de la caméra : brins, quatre fleurs, fougères ; calculé par carrés de 16 m, gardés en mémoire.
// Chaque touffe a un rang au hasard : plus il est grand, plus tôt elle s'efface. L'herbe s'éclaircit donc peu à peu jusqu'à 110 m, sans bord visible (même formule dans gl.js, option « tapis »)
const CT = 16, carres = new Map(), tap = []; let attente = false;
const rangMax = (d, fleur) => fleur ? 1 - (d - 60) / 70 : d < 26 ? 1 : 1 - Math.pow((d - 26) / 84, 0.625);
function creerTapis() { const mk = (g, m, n) => { const i = new THREE.InstancedMesh(g, m, n); i.receiveShadow = true; i.frustumCulled = false; i.count = 0; i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aRang', i.rang = new THREE.InstancedBufferAttribute(new Float32Array(n), 1)); i.rang.setUsage(THREE.DynamicDrawUsage); i.layers.set(1); scene.add(i); tap.push(i); }, o = map => ({ map, alphaTest: 0.35, side: THREE.DoubleSide });
  mk(touffe(), lam(o(brins), { vent: 0.05, tapis: 1, brin: 1, fnorm: 1 }), 26000); for (let k = 0; k < 4; k++) mk(touffe(3), lam(o(texFleur(k)), { vent: 0.05, tapis: 1, fnorm: 1 }), 3600); mk(fougere(), lam(o(texFougere), { vent: 0.03, tapis: 1, fnorm: 1 }), 3600); }
const mT = new THREE.Matrix4(), qT = new THREE.Quaternion(), vT = V(), sT = V(), nT = {}, upT = V(0, 1, 0), wT = V(), qT2 = new THREE.Quaternion();
function carre(i, j) { const k = i * 4096 + j; let c = carres.get(k); if (c) return c; c = tap.map(() => []); let y0 = 1e9, y1 = -1e9; const r = mulberry32(k * 31 + 7), p = 0.74, n = CT / p | 0;
  for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const x = (i + (a + r()) / n) * CT, z = (j + (b + r()) / n) * CT, u = r(), v = r(), w = r(); if (x < 3 || z < 3 || x > R.TAILLE - 3 || z > R.TAILLE - 3) continue; const se = R.sentier(x, z); if (se > 0.14 || R.eau(x, z) > -0.25) continue; const pe = R.pente(x, z); if (pe > 0.88) continue; const hv = R.sol(x, z), h = hv * R.KY, bo = R.bois(x, z);
    let t = 0, s = 0.62 + u * 0.6; const dens = smooth(335, 235, h) * smooth(0.75, 0.25, bo); if (bo > 0.32 && h < 170 && noise(x * 0.09, z * 0.09) > 0.02) { if (v > 0.16) continue; t = 5; s = 0.7 + u * 0.6; } else { if (v > dens * (0.72 + 0.4 * noise(x * 0.13, z * 0.13))) continue; const fl = noise(x * 0.055 + 31, z * 0.055); if (w < 0.03 + Math.max(0, fl) * 0.42 && bo < 0.4) { const g = noise(x * 0.028 + 7, z * 0.028 - 5); t = h > 130 ? (g > 0.08 ? 3 : g > -0.12 ? 1 : 2) : g > 0.2 ? 4 : g > -0.02 ? 1 : g > -0.2 ? 2 : 3; s *= 0.95; } s *= lerp(1, 0.8, smooth(120, 240, h)); }
    if (u * 53 % 1 < (t === 0 ? 0.6 : t === 5 ? 0.3 : 0)) continue;   // herbe et fougères éclaircies, les fleurs restent toutes
    if (t && Math.abs((x - AERO.x) * Math.sin(AERO.a) + (z - AERO.z) * Math.cos(AERO.a)) < AERO.l / 2 && Math.abs((x - AERO.x) * Math.cos(AERO.a) - (z - AERO.z) * Math.sin(AERO.a)) < AERO.d) continue;   // piste tondue : ni fleurs ni fougères
    R.normale(x, z, nT); qT.setFromUnitVectors(upT, vT.set(nT.x * 0.6, nT.y, nT.z * 0.6).normalize()).multiply(qT2.setFromAxisAngle(upT, w * 77)); mT.compose(wT.set(x, hv - 0.03, z), qT, sT.set(s, s * (0.8 + 0.5 * v), s)); y0 = Math.min(y0, hv); y1 = Math.max(y1, hv); c[t].push([(u * 917.3 + w * 311.7) % 1, ...mT.elements]); }
  c = c.map(a => { a.sort((p, q) => p[0] - q[0]); const m = new Float32Array(a.length * 16), g = new Float32Array(a.length); a.forEach((e, i) => { g[i] = e[0]; for (let o = 0; o < 16; o++) m[i * 16 + o] = e[o + 1]; }); return { m, g }; }); c.y = (y0 + y1) / 2; c.h = Math.max(0, (y1 - y0) / 2); carres.set(k, c); return c; }
const avant = (g, u) => { let a = 0, b = g.length; while (a < b) { const m = (a + b) >> 1; if (g[m] < u) a = m + 1; else b = m; } return a; };
function majTapis(tout) { const cam = U.uPied.value, cx = cam.x, cy = cam.y, cz = cam.z, ech = densite.lod > 0.8 ? 1 : 0.7, RM = 130 * ech, n = tap.map(() => 0), L = []; U.uTapis.value = ech; attente = false;
  if (cy - R.sol(cx, cz) < RM + 60) for (let j = Math.floor((cz - RM) / CT); j <= (cz + RM) / CT; j++) for (let i = Math.floor((cx - RM) / CT); i <= (cx + RM) / CT; i++) { if (i < 0 || j < 0 || i * CT >= R.TAILLE || j * CT >= R.TAILLE) continue; const x = (i + 0.5) * CT, z = (j + 0.5) * CT, y = R.sol(x, z), dx = Math.max(0, Math.abs(x - cx) - CT / 2), dz = Math.max(0, Math.abs(z - cz) - CT / 2), d = Math.hypot(dx, dz, Math.max(0, Math.abs(y - cy) - 10)) - FE; if (d > RM || !dansChamp(x, y, z, 18)) continue; L.push([Math.max(0, d) / ech, i, j]); }
  L.sort((a, b) => a[0] - b[0]); let neufs = tout ? 1e9 : 7;   // peu de carrés neufs par image, les plus proches d'abord : pas d'à-coup
  for (const [d, i, j] of L) { if (!carres.has(i * 4096 + j) && neufs-- <= 0) { attente = true; continue; } carre(i, j).forEach(({ m, g }, t) => { const T = tap[t], q = Math.min(avant(g, rangMax(d, t > 0)), T.instanceMatrix.count - n[t]); if (q <= 0) return; T.instanceMatrix.array.set(q * 16 === m.length ? m : m.subarray(0, q * 16), n[t] * 16); T.rang.array.set(q === g.length ? g : g.subarray(0, q), n[t]); n[t] += q; }); }
  if (carres.size > 900) for (const k of carres.keys()) if (Math.hypot(((k / 4096 | 0) + 0.5) * CT - cx, (k % 4096 + 0.5) * CT - cz) > 190) carres.delete(k);
  tap.forEach((T, t) => { envoyer(T, n[t]); T.rang.clearUpdateRanges?.(); T.rang.addUpdateRange?.(0, n[t]); T.rang.needsUpdate = true; }); }

// ── eau : lacs et torrents. La profondeur vient de la carte du monde ; reflets du ciel, stries et écume dans le courant
const eauMat = cour => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...Object.fromEntries(['uT', 'tA', 'tOmbre', 'uMonde', 'uSoleil', 'uSoleilC', 'uCiel', 'uCam', 'uNuit', 'uPluie'].map(k => [k, U[k]])), ...REFLET }, defines: cour ? { COURANT: 1 } : {}, vertexShader: 'attribute vec3 aW; varying vec3 vW, vA; void main(){ vW = position; vA = aW; gl_Position = projectionMatrix*viewMatrix*vec4(position, 1.); }',
  fragmentShader: `uniform float uT, uMonde, uNuit, uPluie; uniform sampler2D tA, tOmbre; uniform vec3 uSoleil, uSoleilC, uCiel, uCam; varying vec3 vW, vA; ${BRUIT} ${REFLET_TETE}
  void main(){ vec2 wu = (vW.xz + 1.)/uMonde; float pr = texture2D(tA, wu).b, om = texture2D(tOmbre, wu).r; vec3 vv = normalize(uCam - vW); float al, foam = 0.; vec3 c; vec2 g;
    #ifdef COURANT
      float st = vA.z, ax = abs(vA.x), v = vA.y - uT*mix(1.6, 4.6, st); vec2 q = vec2(vA.x*mix(3.6, 6., st), v*mix(0.42, 0.2, st)); float n = vn(q*vec2(1., 1.6))*0.55 + vn(q*vec2(2.3, 3.9) + 5.)*0.3 + vn(q*vec2(5., 8.) - 3.)*0.15;
      c = mix(vec3(0.03, 0.1, 0.1), vec3(0.13, 0.29, 0.27), n); foam = clamp(st*1.2, 0., 0.8)*smoothstep(0.42 - st*0.14, 0.7, n); foam = max(foam, smoothstep(0.72, 0.86, vn(q*3.1 + 11.))*0.45); foam = max(foam, smoothstep(0.14, 0.02, pr)*smoothstep(0.35, 0.6, n)*0.7); al = smoothstep(-0.05, 0.12, pr + (vn(vW.xz*2.1) - 0.5)*0.14)*0.85*smoothstep(1., 0.8, ax); foam *= smoothstep(1., 0.75, ax); g = vec2(n - 0.5, vn(q*3.) - 0.5)*0.35;
    #else
      if (pr < -0.02) discard; float a1 = vn(vW.xz*0.9 + uT*0.35), a2 = vn(vW.xz*2.3 - uT*0.5), a3 = vn(vW.xz*0.12 + uT*0.05); g = vec2(a1 - 0.5, a2 - 0.5)*(0.05 + 0.1*a3) + (vec2(vn(vW.xz*7. + uT*4.), vn(vW.zx*7. - uT*4.)) - 0.5)*0.25*uPluie; c = mix(vec3(0.10, 0.28, 0.25), vec3(0.012, 0.075, 0.095), smoothstep(0.1, 2.7, pr)); al = mix(0.35, 0.93, smoothstep(0., 1.7, pr))*smoothstep(-0.02, 0.05, pr);
      foam = smoothstep(0.1, 0.03, pr + 0.04*sin(uT*0.9 + vW.x*0.7))*0.4*smoothstep(0.4, 0.65, a2);
    #endif
    vec3 nn = normalize(vec3(g.x, 1., g.y)); float fr = 0.03 + 0.97*pow(1. - max(dot(vv, nn), 0.), 4.); c = mix(c, vec3(0.86, 0.91, 0.93), foam); vec3 l = c*(uCiel/0.55 + uSoleilC*2.*max(uSoleil.y, 0.)*om)/3.1416; vec3 h = normalize(vv + uSoleil); vec3 cr = uCiel*0.72;
    #ifndef COURANT
      cr = refleter(vW, g, cr);
    #endif
    l += cr*fr*(1. - foam) + uSoleilC*pow(max(dot(nn, h), 0.), 420.)*2.6*om; al = max(al, max(foam*0.9, fr*0.9*step(0., pr))); if (al < 0.01) discard; gl_FragColor = vec4(l, min(al, 1.)); }` });
export function creerEau() {
  const ajoute = (P, A, I, cour) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(A, 3)); g.setIndex(I); const m = new THREE.Mesh(g, eauMat(cour)); m.renderOrder = 1; m.layers.set(1); scene.add(m); };
  for (const L of LACS) { const P = [L.x, L.y, L.z], A = [0, 0, 0], I = [], n = 40; for (let i = 0; i < n; i++) { const a = i / n * 6.2832; P.push(L.x + Math.cos(a) * L.r * L.ax * 1.4, L.y, L.z + Math.sin(a) * L.r * L.az * 1.4); A.push(0, 0, 0); I.push(0, 1 + (i + 1) % n, 1 + i); } ajoute(P, A, I, false); }
  for (const T of R.torrents) { const P = [], A = [], I = []; T.pts.forEach((q, i) => { const w = q.w + 1.4, b = T.pts[Math.min(T.pts.length - 1, i + 1)], a = T.pts[Math.max(0, i - 1)], st = smooth(0.18, 1.3, (a.y - b.y) / 4); for (const s of [-1, 0, 1]) { P.push(q.x - q.dz * w * s, q.y + 0.02, q.z + q.dx * w * s); A.push(s, q.s, st); } if (i) { const k = i * 3; for (const o of [0, 1]) I.push(k - 3 + o, k + o, k - 2 + o, k - 2 + o, k + o, k + 1 + o); } }); ajoute(P, A, I, true); }
}

// ── constructions : tout est fusionné par matériau (quelques appels de dessin pour tout le village)
const fab = { rondins: [], planches: [], pierre: [], bardeaux: [], terre: [], roche: [], uni: [], verre: [], metal: [] }, textes = [], pylones = []; const mats = {};
const ajoute = (t, g, X) => { if (X) g.applyMatrix4(X); fab[t].push(g.index ? g.toNonIndexed() : g); };
export const fenetres = lam({ emissive: 0xffc070, emissiveIntensity: 0 }, {});
function chalet(c) {
  const X = new THREE.Matrix4().compose(V(c.x, c.y - 0.1, c.z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), c.a), V(c.s, c.s, c.s)), k = mulberry32(c.v * 31 + 5), W = c.hotel ? 7.4 : 4.4 + k() * 0.8, D = c.hotel ? 6.6 : 5 + k() * 0.8, B = 0.7, HM = c.hotel ? 5.2 : 2.6 + k() * 0.5, Rz = W * 0.27, Tt = B + HM, bois = ['#b07a46', '#8a5a38', '#c69258', '#74503a'][c.v % 4], vol = ['#3f7a5a', '#b3423a', '#2f5f8e', '#d0913a'][(c.v * 7) % 4], b = (t, w, h, d, cl, x, y, z, ry = 0, rz = 0) => ajoute(t, boite(w, h, d, cl, x, y, z, ry, 0, rz), X);
  b('pierre', W + 0.35, 2.2, D + 0.35, '#8f8a86', 0, B - 1.1, 0); b('rondins', W, HM, D, bois, 0, B + HM / 2, 0);
  const tri = new THREE.Shape(); tri.moveTo(-W / 2, 0); tri.lineTo(W / 2, 0); tri.lineTo(0, Rz); tri.closePath(); ajoute('planches', teinte(new THREE.ExtrudeGeometry(tri, { depth: D, bevelEnabled: false }).translate(0, Tt, -D / 2), bois), X);
  const a = Math.atan2(Rz, W / 2), hw = W / 2 + 1, L = hw / Math.cos(a), len = D + 2.2;
  for (const s of [-1, 1]) { const cx = s * (L / 2) * Math.cos(a), cy = Tt + Rz - (L / 2) * Math.sin(a); b('planches', L, 0.16, len, '#5a4030', cx, cy + 0.08, 0, 0, -s * a); b('bardeaux', L + 0.12, 0.14, len + 0.16, c.v % 3 ? '#8d7c6a' : '#7c8086', cx, cy + 0.2, 0, 0, -s * a); }
  const fen = (x, y, z, ry, w = 0.75, h = 0.85) => { const O = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z), g = (t, gg) => ajoute(t, gg.applyMatrix4(O), X); g('uni', boite(w + 0.16, h + 0.16, 0.08, '#efe8da', 0, 0, 0.02)); g('verre', boite(w, h, 0.1, '#33424e', 0, 0, 0.03)); g('uni', boite(0.05, h, 0.12, '#efe8da', 0, 0, 0.03)); for (const s of [-1, 1]) g('uni', boite(w * 0.5, h + 0.12, 0.07, vol, s * (w * 0.75 + 0.1), 0, 0.03)); g('uni', boite(w + 0.1, 0.16, 0.2, '#7a5236', 0, -h / 2 - 0.12, 0.13)); for (let i = 0; i < 7; i++) g('uni', teinte(new THREE.IcosahedronGeometry(0.1 + k() * 0.05, 0).translate((i / 6 - 0.5) * w, -h / 2 + 0.02 + k() * 0.06, 0.15 + k() * 0.05), k() < 0.3 ? '#4f7a34' : ['#d83a34', '#e2577e', '#d83a34'][c.v % 3])); };
  const et = c.hotel ? 2 : 1; for (let e = 0; e < et; e++) { const y = B + 1.45 + e * 2.4; for (const s of [-1, 1]) fen(s * W * 0.3, y, D / 2, 0); if (e) fen(0, y, D / 2, 0); for (const s of [-1, 1]) for (const z of [-D * 0.24, D * 0.24]) fen(s * W / 2, y, z, s * Math.PI / 2); for (const s of [-1, 1]) fen(s * W * 0.25, y, -D / 2, Math.PI); } fen(0, Tt + Rz * 0.4, D / 2, 0, 0.7, 0.7);
  b('planches', 1.1, 1.95, 0.12, '#4b3324', 0, B + 0.95, D / 2 + 0.03); b('pierre', 1.6, 0.3, 1.1, '#8f8a86', 0, B - 0.15, D / 2 + 0.5); b('planches', W * 0.86, 0.12, 1, '#5e4128', 0, Tt - 0.02, D / 2 + 0.5); b('planches', W * 0.86, 0.1, 0.09, '#5e4128', 0, Tt + 0.75, D / 2 + 0.95); for (let i = 0; i <= 10; i++) b('planches', 0.07, 0.72, 0.05, '#5e4128', -W * 0.42 + i * W * 0.084, Tt + 0.38, D / 2 + 0.95); for (let i = 0; i < 14; i++) ajoute('uni', teinte(new THREE.IcosahedronGeometry(0.13 + k() * 0.06, 0).translate((i / 13 - 0.5) * W * 0.8, Tt + 0.72 + k() * 0.1, D / 2 + 1.02), k() < 0.35 ? '#4f7a34' : '#d83a34'), X);
  for (let i = 0; i < 9; i++) for (let y = 0; y < 5; y++) ajoute('planches', teinte(new THREE.CylinderGeometry(0.11, 0.11, 0.5, 6).rotateZ(Math.PI / 2).translate(-W / 2 - 0.3, B - 0.45 + y * 0.21, -D * 0.4 + i * 0.22), ['#b58e64', '#9c7650', '#c29c70'][(i + y) % 3]), X);
  const chx = W * 0.27, chy = Tt + Rz + 0.55; b('pierre', 0.62, 1.9, 0.62, '#8f8a86', chx, chy - 0.6, -D * 0.2); b('pierre', 0.8, 0.1, 0.8, '#7c7874', chx, chy + 0.4, -D * 0.2); if (c.refuge) fumees.push(V(chx, chy + 0.6, -D * 0.2).applyMatrix4(X));
}
export const fumees = [];
const cabMat = lam({}, { rev: 2 }), QUART = 3.77;   // un quart de tour de poulie, mesuré le long du câble
const fini = g => { g.computeBoundingSphere(); return g; };
export function creerBatiments() {
  M.chalets.forEach(chalet); const u = (g) => ajoute('uni', g);
  for (const L of M.remontees) { // pylônes, câbles, gares, véhicules
    const an = Math.atan2(L.dx, L.dz), larg = 2.4, genre = L.type, tr = genre === 'benne'; L.larg = larg; L.genre = genre;
    L.pyl.forEach((p, i) => { const s0 = (p.x - L.bas[0]) * L.dx + (p.z - L.bas[1]) * L.dz, X = new THREE.Matrix4().makeRotationY(an).setPosition(p.x, 0, p.z); p.pt = (L.cable(s0 + 2, 0).y - L.cable(s0 - 2, 0).y) / 4;
      const g = tr ? O.pyloneTreillis(p, larg) : O.pylone(p, larg); if (tr) ajoute('metal', O.doux(0.6, 0.42, 0.04, 0.012, O.COULEURS.jaune, 0, p.y0 + 2.3, -1.2), X); textes.push(O.ecriteau(String(i + 1), 0.32, 0, (tr ? p.y0 + 2.31 : p.y0 + 2.15), tr ? -1.23 : -0.49, Math.PI, '#23282e', 0.44).applyMatrix4(X)); pylones.push({ x: p.x, y: p.y, z: p.z, g: [fini(g.applyMatrix4(X)), fini(O.pyloneLoin(p, larg, tr).applyMatrix4(X))] }); });
    // le câble passe exactement par la tête de chaque pylône
    const S0 = [QUART, ...L.P.slice(1, -1).map(q => q[0]), L.len - QUART]; for (const s of [-1, 1]) for (const e of tr ? [-0.14, 0.14] : [0]) for (let i = 0; i < S0.length - 1; i++) { const n = Math.max(1, Math.ceil((S0[i + 1] - S0[i]) / 8)); for (let k = 0; k < n; k++) { const f = t => { const c = L.cable(lerp(S0[i], S0[i + 1], t), s * larg + e); return V(c.x, c.y, c.z); }; u(tube(f(k / n), f((k + 1) / n), 0.03, 0.03, '#2b3138', 4)); } }
    for (const G of L.gares) { const yc = L.cable(G.sg > 0 ? QUART : L.len - QUART, 0).y, X = new THREE.Matrix4().makeRotationY(an + (G.sg < 0 ? Math.PI : 0)).setPosition(G.x + L.dx * G.sg * (QUART + 0.6), yc - 4.6, G.z + L.dz * G.sg * (QUART + 0.6)), g = O.gare(genre); ajoute('metal', g.fixe, X); ajoute('metal', O.poulie().translate(0, 4.6, -0.6), X);
      for (const s of [-1, 1]) textes.push(O.ecriteau(L.nom.toUpperCase(), 0.4, s * 3.47, 5.53, -0.4, s * Math.PI / 2, '#f4efe4', 6.4).applyMatrix4(X)); const nm = L.nom.replace(/^\S+ (du |de l’|de |des )?/, '').toUpperCase(); textes.push(O.ecriteau(nm, 0.42, 0, 5.53, -4.52, Math.PI, '#f4efe4', 4.2).applyMatrix4(X), O.ecriteau(nm, 0.42, 0, 5.53, 3.72, 0, '#f4efe4', 4.2).applyMatrix4(X));
      const C = new THREE.Matrix4().makeRotationY(an + (G.sg < 0 ? Math.PI : 0) + (G.cab.k * G.sg > 0 ? -Math.PI / 2 : Math.PI / 2)).setPosition(G.cab.x, G.cab.y, G.cab.z); O.cabane((t, gg) => ajoute(t, gg, C)); }
    L.n = Math.floor(L.len * 2 / { siege: 22, cabine: 34, benne: 64 }[genre]); L.im = [0, 1].map(q => { const im = new THREE.InstancedMesh({ siege: O.siege, cabine: O.cabine, benne: O.benne }[genre](q), cabMat, L.n); im.castShadow = true; im.receiveShadow = !q; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(im); return im; }); L.phase = 0; }
  // place du village, panneaux de départ, cairns des lignes secrètes
  const poseA = (P, x, z, a, t = 'uni') => { const X = new THREE.Matrix4().makeRotationY(a).setPosition(x, R.sol(x, z), z); (Array.isArray(P) ? P : [P]).forEach(g => ajoute(t, g, X)); }, [vx, vz] = VILLAGE;
  poseA([teinte(new THREE.CylinderGeometry(1.5, 1.6, 1.1, 16).translate(0, 0.25, 0), '#a39c92'), teinte(new THREE.CylinderGeometry(0.28, 0.36, 2.1, 10).translate(0, 1, 0), '#a39c92')], vx, vz + 6, 0, 'pierre'); poseA([teinte(new THREE.CylinderGeometry(1.32, 1.32, 0.04, 16).translate(0, 0.74, 0), '#4f8f92'), ...[0, 1].map(k => tube(V(0, 1.75, 0), V(k ? 0.75 : -0.75, 1.62, 0), 0.05, 0.04, '#6a747c'))], vx, vz + 6, 0.4);
  for (const [x, z, a] of [[-5, 10, 2.4], [5, 10, -2.4], [-7, -2, 1.3], [24, 24, -2.7]]) poseA(O.banc(), vx + x, vz + z, a); for (const c of M.chalets) if (c.refuge) { poseA(O.banc(), c.x + Math.sin(c.a - 0.45) * 7, c.z + Math.cos(c.a - 0.45) * 7, c.a); }
  const panneau = (x, z, a, nom, c) => { const X = new THREE.Matrix4().makeRotationY(a).setPosition(x, R.sol(x, z), z); ajoute('planches', O.pancarte(c), X); for (const k of [0, 1]) textes.push(O.ecriteau(nom.toUpperCase(), 0.36, 0, 1.62, k ? -0.04 : 0.04, k ? Math.PI : 0, '#ffffff', 2.2).applyMatrix4(X)); };
  for (const p of R.pistes) { if (p.court) continue; const q = M.surPiste(p, 9, (p.l / 2 + 2.1) * (p.id.length % 2 ? 1 : -1)); panneau(q.x, q.z, Math.atan2(q.dx, q.dz) + Math.PI, p.nom, COUL.chemin); }
  for (const d of DECOS) { const s = Math.sin(d.a), c = Math.cos(d.a); panneau(d.x - c * 13 - s * 12, d.z + s * 13 - c * 12, d.a, d.nom, COUL.deco); for (const g of O.banc()) ajoute('uni', g, new THREE.Matrix4().makeRotationY(d.a).setPosition(d.x - c * 17 - s * 13, R.sol(d.x - c * 17 - s * 13, d.z + s * 17 - c * 13), d.z + s * 17 - c * 13)); }
  for (const d of ATTERROS) panneau(d.x + d.r * 0.75, d.z + d.r * 0.4, -2.2, d.nom, COUL.atterro);
  { const [x, z] = M.surAero(-14, 13); panneau(x, z, Math.atan2(-Math.cos(AERO.a), Math.sin(AERO.a)), 'Aérodrome', '#2b6f8f'); const [hx, hz] = M.surAero(...AERO.hangar); textes.push(O.ecriteau('SAINT-AURE PARACHUTISME', 0.52, 0, 4.45, 5.3, 0, '#f4efe4', 8.8).applyMatrix4(new THREE.Matrix4().makeRotationY(Math.atan2(-Math.cos(AERO.a), Math.sin(AERO.a))).setPosition(hx, R.sol(hx, hz) + 0.06, hz))); }
  for (const l of LIEUX) { let y = l.y - 0.05; const cx = l.x + Math.min(6, l.r * 0.5), cz = l.z; y = R.sol(cx, cz) - 0.05; for (let k = 0; k < 6; k++) { const e = 0.62 - k * 0.09, g = rocher(k + 1, 'dalle', 2).scale(e, e * 0.8, e).rotateY(k * 1.7 + l.x); ajoute('roche', g.translate(cx + Math.sin(k * 2.1) * 0.04, y + e * 0.22, cz)); y += e * 0.62; } if (!l.chalet) { ajoute('uni', tube(V(cx, y - 0.4, cz), V(cx, y + 1.7, cz), 0.03, 0.025, '#8a6242', 6)); O.fanion(1.7, 1).slice(0, 2).forEach(g => ajoute('uni', g.applyMatrix4(new THREE.Matrix4().makeRotationY(l.x).setPosition(cx, y, cz)))); } }
  for (const m of M.manches) ajoute('uni', O.mat(), new THREE.Matrix4().setPosition(m.x, m.y, m.z));
  Object.assign(mats, { rondins: lam({}, { rev: 1, proc: 'rondins' }), planches: lam({}, { rev: 1, proc: 'planches' }), pierre: lam({}, { rev: 1, proc: 'pierre' }), bardeaux: lam({}, { rev: 1, proc: 'bardeaux' }), terre: lam({}, { proc: 'terre' }), roche: rocMat, uni: lam({}, { rev: 1 }), metal: lam({}, { rev: 1 }), verre: fenetres });
  for (const p of pylones) { p.m = p.g.map(g => { const m = new THREE.Mesh(g, mats.metal); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.visible = false; scene.add(m); return m; }); }
  for (const t in fab) { if (!fab[t].length) continue; const g = fusion(fab[t]), m = new THREE.Mesh(g, mats[t]); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); }
}
export const lettres = () => matTexte ||= lam({ map: O.texture(), alphaTest: 0.45 }, { rev: 1, lum: 0.25 }); let matTexte = null; export function creerTextes() { const m = new THREE.Mesh(O.reunir(textes), lettres()); m.receiveShadow = true; m.frustumCulled = false; scene.add(m); }
// ── cibles des atterrissages, manches à air
let mvent = null; const mqV = new THREE.Quaternion(), meV = new THREE.Euler();
export function creerReperes() {
  const t = O.texCible(); t.anisotropy = 4; const mt = lam({ map: t, alphaTest: 0.35, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }, {}); for (const a of ATTERROS) { const g = new THREE.PlaneGeometry(26, 26, 20, 20).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, R.sol(a.x + p.getX(i), a.z + p.getZ(i)) + 0.09); g.computeVertexNormals(); teinte(g, '#ffffff'); const m = new THREE.Mesh(g, mt); m.position.set(a.x, 0, a.z); m.receiveShadow = true; scene.add(m); }
  mvent = new THREE.InstancedMesh(O.manche(), lam({ side: THREE.DoubleSide }, { rev: 1 }), M.manches.length); mvent.castShadow = true; mvent.frustumCulled = false; scene.add(mvent);
}
export function majManches(t, air) { const o = {}, m = new THREE.Matrix4(); M.manches.forEach((q, i) => { air(q.x, q.y + 6, q.z, o); const f = Math.hypot(o.x, o.z), a = Math.atan2(o.x, o.z); q.a = q.a === undefined ? a : q.a + Math.atan2(Math.sin(a - q.a), Math.cos(a - q.a)) * 0.03; meV.set(lerp(1.35, 0.05, smooth(0.2, 4.5, f)) + Math.sin(t * 5 + i) * 0.05 * f * 0.3, q.a + Math.sin(t * 1.7 + i * 2) * 0.12, 0, 'YXZ'); mvent.setMatrixAt(i, m.compose(pR.set(q.x + Math.sin(q.a) * 0.08, q.y + 5.75, q.z + Math.cos(q.a) * 0.08), mqV.setFromEuler(meV), unR)); }); mvent.instanceMatrix.needsUpdate = true; }
// position d'un véhicule sur la boucle : montée, demi-tour autour de la poulie, descente
function surBoucle(L, s) {
  const l = L.larg, an = Math.atan2(L.dx, L.dz), d = s > L.len, t = d ? L.len * 2 - s : s, k = d ? 1 : -1; if (t >= QUART && t <= L.len - QUART) return [L.cable(t, k * l), an + (d ? Math.PI : 0)];
  const haut = t > QUART, h = (haut ? t - L.len + QUART : t) / QUART * Math.PI / 2, c = haut ? L.cable(L.len - QUART + l * Math.sin(h), k * l * Math.cos(h)) : L.cable(QUART - l * Math.cos(h), k * l * Math.sin(h)); c.y = L.cable(haut ? L.len - QUART : QUART, 0).y; return [c, an + (haut ? (d ? h - Math.PI : -h) : Math.PI / 2 + (d ? h : -h))];
}
const mR = new THREE.Matrix4(), qR = new THREE.Quaternion(), eR = new THREE.Euler(), unR = V(1, 1, 1), pR = V();
export function majRemontees(dt, t) { const cam = camera.position, zo = 34 / (camera.userData.fov || camera.fov);
  for (const p of pylones) { const d = Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z) < 95 * densite.lod * zo; p.m[0].visible = d; p.m[1].visible = !d; }
  for (const L of M.remontees) { L.phase += L.v * dt * (L.arret ? 0 : 1); const tot = L.len * 2, n = [0, 0], D = 60 * densite.lod * zo; for (let i = 0; i < L.n; i++) { const [c, a] = surBoucle(L, (i * tot / L.n + L.phase) % tot), q = Math.hypot(c.x - cam.x, c.y - cam.y, c.z - cam.z) < D ? 0 : 1; eR.set(Math.sin(t * 1.3 + i) * 0.03, a, Math.sin(t * 0.9 + i * 2) * 0.035, 'YXZ'); L.im[q].setMatrixAt(n[q]++, mR.compose(pR.set(c.x, c.y, c.z), qR.setFromEuler(eR), unR)); } L.im.forEach((m, q) => { m.count = n[q]; m.visible = n[q] > 0; m.instanceMatrix.needsUpdate = true; }); } }
// ombre portée des montagnes : recalculée par tranches quand le soleil bouge
const NO = 256, omb = new Uint8Array(NO * NO * 4).fill(255), tO = new THREE.DataTexture(omb, NO, NO); tO.minFilter = tO.magFilter = THREE.LinearFilter; let lig = 0; const sd = V(0, 1, 0);
export function majOmbres(dir, lignes = 8) { U.tOmbre.value = tO; if (lig === 0) { if (sd.distanceToSquared(dir) < 1e-5 && tO.version > 3) return; sd.copy(dir); } const h = Math.hypot(sd.x, sd.z) || 1e-3, ux = sd.x / h, uz = sd.z / h, tp = sd.y / h, e = R.TAILLE / NO;
  for (let n = 0; n < lignes && lig < NO; n++, lig++) for (let i = 0; i < NO; i++) { const x = (i + 0.5) * e, z = (lig + 0.5) * e, y = R.sol(x, z) + 1.5; let k = 1; if (sd.y < 0.02) k = 0; else for (let d = 9, st = 9; d < 2300; d += st, st *= 1.075) { const X = x + ux * d, Z = z + uz * d; if (X < 0 || Z < 0 || X > R.TAILLE || Z > R.TAILLE) break; const c = y + tp * d - R.sol(X, Z); k = Math.min(k, 0.5 + c / (d * 0.07 + 2)); if (k <= 0) { k = 0; break; } if (y + tp * d > 905) break; } const v = k * 255; omb[(lig * NO + i) * 4] = v < 0 ? 0 : v > 255 ? 255 : v; }
  if (lig >= NO) { lig = 0; tO.needsUpdate = true; } }
export { ALT0, renderer, GB, mergeGeometries, lerp, smooth, graine, Rn };
// ── onglet Assets : modèles déjà construits, et fabrication d'un bâtiment à part sans toucher au décor en place
export const pieces = { essences, rocs, buis, cail, tap, mats, chalet }; export function atelier(f) { const av = {}, nt = textes.length, nf = fumees.length, L = []; for (const t in fab) { av[t] = fab[t]; fab[t] = []; } try { f(ajoute); for (const t in fab) if (fab[t].length) L.push([fusion(fab[t]), mats[t]]); } finally { Object.assign(fab, av); textes.length = nt; fumees.length = nf; } return L; }
