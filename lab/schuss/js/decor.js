// Tout le décor : terrain en tuiles, forêts et rochers instanciés, chalets, remontées, tremplins, portes
import { THREE, GB, V, col, teinte, fusion, facettes, boite, tube, toile, aiguilles, sapin, melezeNu, rocher, graine, Rn } from './geo.js?v=13';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, camera, patch, lam, U, renderer } from './gl.js?v=13';
import { clamp, lerp, smooth, noise, mulberry32 } from './util.js?v=13';
import * as R from './relief.js?v=13';
import * as M from './monde.js?v=13';
import { ALT0 } from './relief.js?v=13';
import * as O from './ouvrages.js?v=13';

// ── textures du monde (demi-flottants : filtrables partout, y compris iOS)
const hf = THREE.DataUtils.toHalfFloat;
export function texturesMonde() {
  const N = R.N, n = N * N, A = new Uint16Array(n * 4), B = new Uint16Array(n * 4), ao = new Float32Array(n), un = hf(1);
  for (const a of M.arbres) { const r = 2.6 * a.s, i0 = Math.max(0, Math.floor((a.x - r) / 2)), i1 = Math.min(N - 1, Math.ceil((a.x + r) / 2)), j0 = Math.max(0, Math.floor((a.z - r) / 2)), j1 = Math.min(N - 1, Math.ceil((a.z + r) / 2)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(i * 2 - a.x, j * 2 - a.z) / (r + 1); if (d < 1) ao[j * N + i] = Math.min(1, ao[j * N + i] + (1 - d) * 0.75); } }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, o = k * 4;
    A[o] = hf(R.LAT[k]); A[o + 1] = hf(R.DAME[k]); A[o + 2] = hf(R.GLACE[k]); A[o + 3] = hf(R.LAMPE[k]);
    const h = R.H[k], e = 3, cv = (R.H[j * N + Math.max(0, i - e)] + R.H[j * N + Math.min(N - 1, i + e)] + R.H[Math.max(0, j - e) * N + i] + R.H[Math.min(N - 1, j + e) * N + i]) / 4 - h;
    B[o] = hf(R.NX[k]); B[o + 1] = hf(R.NZ[k]); B[o + 2] = hf(clamp(cv * 0.7, -1, 1.5)); B[o + 3] = hf(ao[k]); }
  // les texels sont aux sommets de la grille : on décale d'un demi-texel via la taille du monde
  const mk = (d) => { const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t; };
  U.tA.value = mk(A); U.tN.value = mk(B); U.uMonde.value = N * 2;
}
// ── terrain
const T = 64, NT = R.TAILLE / T, tuiles = [], idx = {}, solMat = patch(new THREE.MeshLambertMaterial(), { sol: 1 });
function indices(q) { if (idx[q]) return idx[q]; const n = 32 / (1 << q), w = n + 3, I = []; for (let j = 0; j < w - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; I.push(a, c, b, b, c, d); } return idx[q] = new THREE.BufferAttribute(new Uint16Array(I), 1); }
function geoTuile(tx, tz, q) {   // jupe tout autour pour cacher les raccords entre niveaux de détail
  const n = 32 / (1 << q), p = 2 << q, w = n + 3, P = new Float32Array(w * w * 3), jupe = [1.2, 3, 7, 14][q]; let k = 0, m = 1e9, mx = -1e9;
  for (let j = -1; j <= n + 1; j++) for (let i = -1; i <= n + 1; i++) { const a = clamp(i, 0, n), b = clamp(j, 0, n), x = tx * T + a * p, z = tz * T + b * p, h = R.H[(z / 2) * R.N + x / 2] - (a !== i || b !== j ? jupe : 0); P[k++] = x; P[k++] = h; P[k++] = z; m = Math.min(m, h); mx = Math.max(mx, h); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(indices(q)); g.boundingSphere = new THREE.Sphere(V(tx * T + 32, (m + mx) / 2, tz * T + 32), Math.hypot(46, (mx - m) / 2)); return g;
}
export function creerTerrain() { for (let j = 0; j < NT; j++) for (let i = 0; i < NT; i++) { const m = new THREE.Mesh(geoTuile(i, j, 3), solMat); m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m); tuiles.push({ m, i, j, q: 3, g: [, , , m.geometry] }); }
  // au-delà du domaine : une jupe de neige qui plonge dans la brume
  const P = [], I = [], n = 48; for (let k = 0; k < 4; k++) for (let i = 0; i <= n; i++) { const t = i / n * R.TAILLE, [x, z] = [[t, 0], [R.TAILLE, t], [R.TAILLE - t, R.TAILLE], [0, R.TAILLE - t]][k], cx = x - 768, cz = z - 768, l = Math.hypot(cx, cz); for (let e = 0; e < 3; e++) { const d = [0, 130, 700][e]; P.push(x + cx / l * d, R.sol(x, z) - [0.5, 40, 260][e] + (e ? noise(x * 0.01 + e, z * 0.01) * 50 : 0), z + cz / l * d); } }
  const L = 4 * (n + 1); for (let i = 0; i < L; i++) for (let e = 0; e < 2; e++) { const a = i * 3 + e, b = ((i + 1) % L) * 3 + e; I.push(a, b, a + 1, b, b + 1, a + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); teinte(g, '#dfe7f2'); scene.add(new THREE.Mesh(g, lam({ side: THREE.DoubleSide }))); }
let budget = 0;
export function majTerrain(c) { budget = 3; for (const t of tuiles) { const d = Math.max(0, Math.hypot(t.i * T + 32 - c.x, t.j * T + 32 - c.z) - 32); let q = d < 110 ? 0 : d < 230 ? 1 : d < 460 ? 2 : 3; if (q === t.q) continue; if (!t.g[q]) { if (budget-- <= 0) continue; t.g[q] = geoTuile(t.i, t.j, q); } t.q = q; t.m.geometry = t.g[q]; } }
export function toutCharger(c) { for (let k = 0; k < 40; k++) majTerrain(c); }

// ── forêts et rochers : un InstancedMesh par variante et niveau de détail, rempli autour du joueur
const essences = [], MAXI = [520, 900, 5200];
const LOD = [55, 150]; export const densite = { lod: 1 };
export function creerForet() {
  const mf = o => { const m = lam({ map: aiguilles, alphaTest: 0.4, side: THREE.DoubleSide }, { vent: 0.006, fnorm: 1, rev: 1, neige: [0.72, 1.25] }); m.shadowSide = THREE.DoubleSide; return m; }, feuille = mf(), tronc = lam({}, { vent: 0.006, rev: 1 }), sec = lam({}, { vent: 0.008, rev: 1 }), pmat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: aiguilles, alphaTest: 0.4, side: THREE.DoubleSide });
  const V0 = [{ neige: 0.62 }, { neige: 0.5, l: 0.85, H: 12 }, { neige: 0.72, l: 1.12, H: 8.6 }, { neige: 0.4, c1: '#26493a', c2: '#547a58' }, null, { neige: 0.35, l: 1.2, H: 7, c0: '#1c2f1c', c1: '#35512c', c2: '#6c8648' }];
  V0.forEach((o, v) => { const E = { n: [] }; for (let q = 0; q < 3; q++) { const L = []; if (!o) { if (q < 2) { const g = melezeNu(q); L.push([g, sec]); } else L.push([sapin(3, 2, { neige: 0.9, l: 0.5, H: 8, c0: '#5a4a40', c1: '#6b5a4e', c2: '#8a7a6a' }).f, feuille]); } else { const s = sapin(v, q, o); L.push([s.f, feuille]); if (q < 2) L.push([s.tr, tronc]); }
      const cap = Math.round(MAXI[q] * (v > 3 ? 0.4 : 1)); E.n.push(L.map(([g, m]) => { const i = new THREE.InstancedMesh(g, m, cap); i.castShadow = q < 2 && m !== tronc; i.customDepthMaterial = m === feuille ? pmat : undefined; i.receiveShadow = q === 0; i.frustumCulled = false; i.count = 0; i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(i); return i; })); } essences.push(E); });
  for (const a of M.arbres) a.m = new THREE.Matrix4().compose(V(a.x, a.y - 0.15, a.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(noise(a.x, a.z) * 0.09, a.a, noise(a.z, a.x) * 0.09)), V(a.s, a.s * (0.92 + 0.2 * (a.a % 1)), a.s)).elements;
  for (let i = 0; i < 6; i++) rocs.push([7, 2].map(dt => { const m = new THREE.InstancedMesh(rocher(i, ['bloc', 'bloc', 'dalle', 'aiguille', 'dalle', 'bloc'][i], dt), rocMat, 420); m.setColorAt(0, col('#fff')); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; scene.add(m); return m; }));
  const nr = {}, up = V(0, 1, 0), nq = new THREE.Quaternion(); for (const r of M.rochers) { R.normale(r.x, r.z, nr); const f = k => Math.abs(Math.sin(r.x * 12.9 + r.z * 78.2 + k) * 43758.5) % 1; nq.setFromUnitVectors(up, V(nr.x, nr.y, nr.z).lerp(up, 0.35).normalize());
    r.m = new THREE.Matrix4().compose(V(r.x, r.y + 0.02 * r.s, r.z), nq.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(f(1) * 0.2 - 0.1, r.a, f(2) * 0.2 - 0.1))), V(r.s * (0.92 + 0.2 * f(3)), r.s * (0.88 + 0.3 * f(4)), r.s * (0.92 + 0.2 * f(5)))).elements; const l = 0.88 + 0.24 * f(6), c = f(7) * 0.1 - 0.05; r.c = [l * (1 + c), l, l * (1 - c)]; }
}
const rocMat = lam({}, { rev: 1, neige: [0.8, 0.97], proc: 'roche' }), rocs = [];
const der = V(1e9, 0, 0), dv = V(), fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere(V(), 8); let derY = 0;
// la forêt entière (15 000 arbres) est dessinée jusqu'au bout du domaine avec les vrais modèles (70 triangles au loin), mais seulement dans le champ. Rangée par blocs de 128 m pour écarter vite ce qui est hors champ
const BL = 128, blocs = []; const ranger = () => { const o = {}; for (const a of M.arbres) { const i = Math.floor(a.x / BL), j = Math.floor(a.z / BL), b = o[i + '_' + j] ||= { x: (i + 0.5) * BL, z: (j + 0.5) * BL, A: [], mn: 1e9, mx: -1e9 }; b.A.push(a); b.mn = Math.min(b.mn, a.y); b.mx = Math.max(b.mx, a.y + 14); } for (const b of Object.values(o)) { b.y = (b.mn + b.mx) / 2; b.r = Math.hypot(BL * 0.71, (b.mx - b.mn) / 2); blocs.push(b); } };
// dans le champ, élargi de ce que la caméra peut tourner ou avancer avant la prochaine mise à jour
let mV = null, tH = 1, tV = 1; const derQ = new THREE.Quaternion(), dansChamp = (x, y, z, r) => { const e = mV, a = -(e[2] * x + e[6] * y + e[10] * z + e[14]); if (a < -r) return false; const m = r + 0.12 * Math.abs(a); return Math.abs(e[0] * x + e[4] * y + e[8] * z + e[12]) < a * tH + m && Math.abs(e[1] * x + e[5] * y + e[9] * z + e[13]) < a * tV + m; };
export function majForet(c, force) {
  camera.getWorldDirection(dv); const yaw = Math.atan2(dv.x, dv.z); if (!force && Math.hypot(c.x - der.x, c.z - der.z) < 5 && Math.abs(yaw - derY) < 0.06 && Math.abs(c.y - der.y) < 8 && camera.quaternion.angleTo(derQ) < 0.07) return; der.copy(c); derY = yaw; derQ.copy(camera.quaternion); if (!blocs.length) ranger(); mV = camera.matrixWorldInverse.elements; tV = Math.tan(camera.fov * Math.PI / 360) * 1.06; tH = tV * camera.aspect;
  const cam = camera.position, n = essences.map(() => [0, 0, 0]), A = LOD[0] * densite.lod, B = LOD[1] * densite.lod; const cx = cam.x, cz = cam.z, hy = Math.max(0, cam.y - c.y) * 0.5;
  for (const b of blocs) { const loin = Math.hypot(b.x - cx, b.z - cz) > 300; if (loin && !dansChamp(b.x, b.y, b.z, b.r)) continue; for (const a of b.A) { const dx = a.x - cx, dz = a.z - cz, d0 = Math.sqrt(dx * dx + dz * dz); if (loin && !dansChamp(a.x, a.y + 5, a.z, 20)) continue; const pr = Math.hypot(a.x - c.x, a.z - c.z); if (d0 > 30 && pr > 45 && (dx * dv.x + dz * dv.z) < d0 * 0.45 * Math.hypot(dv.x, dv.z) - 14) continue; const d = d0 + hy, q = d < A ? 0 : d < B ? 1 : 2; const E = essences[a.v].n[q], k = n[a.v][q]; if (k >= E[0].instanceMatrix.count) continue; for (const m of E) m.instanceMatrix.array.set(a.m, k * 16); n[a.v][q]++; } }
  essences.forEach((E, v) => E.n.forEach((L, q) => L.forEach(m => { m.count = n[v][q]; m.visible = m.count > 0; m.instanceMatrix.clearUpdateRanges?.(); m.instanceMatrix.addUpdateRange?.(0, m.count * 16); m.instanceMatrix.needsUpdate = true; })));
  const nr = rocs.map(() => [0, 0]); for (const r of M.rochers) { const d = Math.hypot(r.x - cx, r.z - cz) + hy; if (d > 420 || d > 160 && r.s < 1) continue; const q = d < 26 + 16 * r.s * densite.lod ? 0 : 1, m = rocs[r.v][q], k = nr[r.v]; if (k[q] >= 420) continue; m.instanceMatrix.array.set(r.m, k[q] * 16); m.instanceColor.array.set(r.c, k[q]++ * 3); } rocs.forEach((L, i) => L.forEach((m, q) => { m.count = nr[i][q]; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }));
}

// ── constructions : tout est fusionné par matériau (quelques appels de dessin pour tout le village)
const fab = { rondins: [], planches: [], pierre: [], neige: [], uni: [], verre: [], metal: [] }, textes = [], pylones = []; const mats = {};
const ajoute = (t, g, X) => { if (X) g.applyMatrix4(X); fab[t].push(g.index ? g.toNonIndexed() : g); };
export const fenetres = lam({ emissive: 0xffc070, emissiveIntensity: 0 }, {});
function chalet(c) {
  const X = new THREE.Matrix4().compose(V(c.x, c.y - 0.1, c.z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), c.a), V(c.s, c.s, c.s)), k = mulberry32(c.v * 31 + 5), W = c.hotel ? 7.4 : 4.4 + k() * 0.8, D = c.hotel ? 6.6 : 5 + k() * 0.8, B = 0.7, HM = c.hotel ? 5.2 : 2.6 + k() * 0.5, Rz = W * 0.27, Tt = B + HM, bois = ['#b07a46', '#8a5a38', '#c69258', '#74503a'][c.v % 4], vol = ['#3f7a5a', '#b3423a', '#2f5f8e', '#d0913a'][(c.v * 7) % 4], b = (t, w, h, d, cl, x, y, z, ry = 0, rz = 0) => ajoute(t, boite(w, h, d, cl, x, y, z, ry, 0, rz), X);
  b('pierre', W + 0.35, 2.2, D + 0.35, '#8f8a86', 0, B - 1.1, 0); b('rondins', W, HM, D, bois, 0, B + HM / 2, 0);
  const tri = new THREE.Shape(); tri.moveTo(-W / 2, 0); tri.lineTo(W / 2, 0); tri.lineTo(0, Rz); tri.closePath(); ajoute('planches', teinte(new THREE.ExtrudeGeometry(tri, { depth: D, bevelEnabled: false }).translate(0, Tt, -D / 2), bois), X);
  const a = Math.atan2(Rz, W / 2), hw = W / 2 + 1, L = hw / Math.cos(a), len = D + 2.2;
  for (const s of [-1, 1]) { const cx = s * (L / 2) * Math.cos(a), cy = Tt + Rz - (L / 2) * Math.sin(a); b('planches', L, 0.16, len, '#5a4030', cx, cy + 0.08, 0, 0, -s * a); const ng = new THREE.BoxGeometry(L + 0.1, 0.5, len + 0.12, 10, 1, 12), p = ng.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { const u = Math.abs(p.getX(i)) / (L / 2), v = Math.abs(p.getZ(i)) / (len / 2); p.setY(i, 0.25 * (1 - Math.pow(Math.max(u * 0.92, v), 6)) + noise(p.getX(i) * 0.9 + c.v, p.getZ(i) * 0.9) * 0.12); } ng.computeVertexNormals(); ajoute('neige', teinte(ng.rotateZ(-s * a).translate(cx, cy + 0.42, 0), '#e8eef7'), X); }
  const fen = (x, y, z, ry, w = 0.75, h = 0.85) => { const O = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z), g = (t, gg) => ajoute(t, gg.applyMatrix4(O), X); g('uni', boite(w + 0.16, h + 0.16, 0.08, '#efe8da', 0, 0, 0.02)); g('verre', boite(w, h, 0.1, '#33424e', 0, 0, 0.03)); g('uni', boite(0.05, h, 0.12, '#efe8da', 0, 0, 0.03)); for (const s of [-1, 1]) g('uni', boite(w * 0.5, h + 0.12, 0.07, vol, s * (w * 0.75 + 0.1), 0, 0.03)); g('neige', boite(w + 0.25, 0.09, 0.2, '#e8eef7', 0, -h / 2 - 0.1, 0.08)); };
  const et = c.hotel ? 2 : 1; for (let e = 0; e < et; e++) { const y = B + 1.45 + e * 2.4; for (const s of [-1, 1]) fen(s * W * 0.3, y, D / 2, 0); if (e) fen(0, y, D / 2, 0); for (const s of [-1, 1]) for (const z of [-D * 0.24, D * 0.24]) fen(s * W / 2, y, z, s * Math.PI / 2); for (const s of [-1, 1]) fen(s * W * 0.25, y, -D / 2, Math.PI); } fen(0, Tt + Rz * 0.4, D / 2, 0, 0.7, 0.7);
  b('planches', 1.1, 1.95, 0.12, '#4b3324', 0, B + 0.95, D / 2 + 0.03); b('pierre', 1.6, 0.3, 1.1, '#8f8a86', 0, B - 0.15, D / 2 + 0.5); b('planches', W * 0.86, 0.12, 1, '#5e4128', 0, Tt - 0.02, D / 2 + 0.5); b('planches', W * 0.86, 0.1, 0.09, '#5e4128', 0, Tt + 0.75, D / 2 + 0.95); for (let i = 0; i <= 10; i++) b('planches', 0.07, 0.72, 0.05, '#5e4128', -W * 0.42 + i * W * 0.084, Tt + 0.38, D / 2 + 0.95); b('neige', W * 0.86, 0.12, 0.2, '#e8eef7', 0, Tt + 0.85, D / 2 + 0.95);
  const chx = W * 0.27, chy = Tt + Rz + 0.55; b('pierre', 0.62, 1.9, 0.62, '#8f8a86', chx, chy - 0.6, -D * 0.2); b('neige', 0.75, 0.18, 0.75, '#e8eef7', chx, chy + 0.42, -D * 0.2); fumees.push(V(chx, chy + 0.6, -D * 0.2).applyMatrix4(X));
}
export const fumees = [];
const cabMat = lam({}, {}), QUART = 3.77;   // un quart de tour de poulie, mesuré le long du câble
const fini = g => { g.computeBoundingSphere(); return g; };
export function creerBatiments() {
  M.chalets.forEach(chalet); const u = (g) => ajoute('uni', g);
  for (const L of M.remontees) { // pylônes, câbles, gares, véhicules
    const an = Math.atan2(L.dx, L.dz), larg = 2.4, genre = L.id === 'aiguille' ? 'benne' : L.type, tr = genre === 'benne'; L.larg = larg; L.genre = genre;
    L.pyl.forEach((p, i) => { const s0 = (p.x - L.bas[0]) * L.dx + (p.z - L.bas[1]) * L.dz, X = new THREE.Matrix4().makeRotationY(an).setPosition(p.x, 0, p.z); p.pt = (L.cable(s0 + 2, 0).y - L.cable(s0 - 2, 0).y) / 4; p.matelas = R.pistes.some(q => q.pts.some(o => Math.hypot(o.x - p.x, o.z - p.z) < q.l / 2 + 5));
      const g = tr ? O.pyloneTreillis(p, larg) : O.pylone(p, larg); if (tr) ajoute('metal', O.doux(0.6, 0.42, 0.04, 0.012, O.COULEURS.jaune, 0, p.y0 + 2.3, -1.2), X); textes.push(O.ecriteau(String(i + 1), 0.32, 0, (tr ? p.y0 + 2.31 : p.y0 + 2.15), tr ? -1.23 : -0.49, Math.PI, '#23282e', 0.44).applyMatrix4(X)); pylones.push({ x: p.x, y: p.y, z: p.z, g: [fini(g.applyMatrix4(X)), fini(O.pyloneLoin(p, larg, tr).applyMatrix4(X))] }); });
    // le câble passe exactement par la tête de chaque pylône
    const S0 = [QUART, ...L.P.slice(1, -1).map(q => q[0]), L.len - QUART]; for (const s of [-1, 1]) for (const e of tr ? [-0.14, 0.14] : [0]) for (let i = 0; i < S0.length - 1; i++) { const n = Math.max(1, Math.ceil((S0[i + 1] - S0[i]) / 8)); for (let k = 0; k < n; k++) { const f = t => { const c = L.cable(lerp(S0[i], S0[i + 1], t), s * larg + e); return V(c.x, c.y, c.z); }; u(tube(f(k / n), f((k + 1) / n), 0.03, 0.03, '#2b3138', 4)); } }
    for (const G of L.gares) { const yc = L.cable(G.sg > 0 ? QUART : L.len - QUART, 0).y, X = new THREE.Matrix4().makeRotationY(an + (G.sg < 0 ? Math.PI : 0)).setPosition(G.x + L.dx * G.sg * (QUART + 0.6), yc - 4.6, G.z + L.dz * G.sg * (QUART + 0.6)), g = O.gare(genre); ajoute('metal', g.fixe, X); ajoute('neige', g.neige, X); ajoute('metal', O.poulie().translate(0, 4.6, -0.6), X);
      for (const s of [-1, 1]) textes.push(O.ecriteau(L.nom.toUpperCase(), 0.4, s * 3.47, 5.53, -0.4, s * Math.PI / 2, '#f4efe4', 6.4).applyMatrix4(X)); const nm = L.nom.replace(/^\S+ (du |de l’|de |des )?/, '').toUpperCase(); textes.push(O.ecriteau(nm, 0.42, 0, 5.53, -4.52, Math.PI, '#f4efe4', 4.2).applyMatrix4(X), O.ecriteau(nm, 0.42, 0, 5.53, 3.72, 0, '#f4efe4', 4.2).applyMatrix4(X));
      const C = new THREE.Matrix4().makeRotationY(an + (G.sg < 0 ? Math.PI : 0) + (G.cab.k * G.sg > 0 ? -Math.PI / 2 : Math.PI / 2)).setPosition(G.cab.x, G.cab.y, G.cab.z); O.cabane((t, gg) => ajoute(t, gg, C)); }
    L.n = Math.floor(L.len * 2 / { siege: 22, cabine: 34, benne: 64 }[genre]); L.im = [0, 1].map(q => { const im = new THREE.InstancedMesh({ siege: O.siege, cabine: O.cabine, benne: O.benne }[genre](q), cabMat, L.n); im.castShadow = true; im.receiveShadow = !q; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(im); return im; }); L.phase = 0; }
  for (const p of M.poteaux) { const X = new THREE.Matrix4().makeRotationY(Math.atan2(p.dx, p.dz)).setPosition(p.x, p.y, p.z), m = g => ajoute('metal', g, X); m(teinte(new THREE.CylinderGeometry(0.06, 0.12, 7.2, 9).translate(0, 3.4, 0), O.COULEURS.acierS)); m(O.coque(0.7, 0.7, 0.2, [[-1, 0, O.COULEURS.beton], [0.12, 0, O.COULEURS.beton], [0.18, 0.06, O.COULEURS.beton]], 2)); m(O.tuyau([[0, 6.6, 0], [0, 6.98, 0.12], [0, 7, 0.5], [0, 7, 1]], 0.045, O.COULEURS.acierS, 10, 6)); for (const s of [-1, 1]) { m(O.doux(0.46, 0.16, 0.4, 0.05, O.COULEURS.noir, s * 0.28, 6.96, 1.05, 0, 0.45)); ajoute('verre', boite(0.38, 0.03, 0.32, '#e8e4d2', s * 0.28, 6.88, 1.09, 0, 0.45), X); } }
  // tremplins et rails
  for (const k of M.sauts) { const w = k.w / 2, an = Math.atan2(k.dx, k.dz), sc = (a, v) => [k.x + k.dx * a + k.dz * v, k.z + k.dz * a - k.dx * v], h = (a, v) => k.h * Math.pow(clamp(a / k.L), 1.65) * smooth(w + 0.7, w, Math.abs(v)), pt = (a, v, e = 0) => { const [x, z] = sc(a, v); return [x, R.sol(x, z) + h(a, v) + e, z]; };
    const VS = [-w - 0.75, -w - 0.55, -w - 0.35, -w - 0.17, -w, -w * 0.6, -w * 0.2, w * 0.2, w * 0.6, w, w + 0.17, w + 0.35, w + 0.55, w + 0.75], nu = 16, m = VS.length, P = [], I = [], nappe = (f, n) => { const b = P.length / 3; for (let i = 0; i <= n; i++) for (const v of VS) P.push(...f(i / n, v)); for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) { const a = b + i * m + j; I.push(a, a + m, a + 1, a + 1, a + m, a + m + 1); } };
    nappe((t, v) => pt(t * k.L, v, Math.abs(v) > w + 0.7 || !t ? -0.12 : 0.03), nu);
    // face avant taillée à la pelle : creusée, un peu irrégulière
    nappe((t, v) => { const a = k.L + 0.55 * Math.pow(t, 2.4) + (t && t < 1 ? 0.05 * noise(v * 3, t * 9 + k.x) : 0) - Math.sin(t * Math.PI) * 0.1, [x, z] = sc(a, v), y0 = R.sol(x, z) - 0.15; return [x, lerp(pt(k.L, v)[1] + 0.03, y0, t), z]; }, 5);
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); ajoute('neige', teinte(g, k.t === 'rampe' ? '#dfe6f0' : '#e6edf6'));
    if (k.t === 'rampe') continue; // marquage au colorant bleu : bord du nez, guides latéraux ; fanions en bambou
    const trait = (a0, a1, v0, v1, n) => { const Q = [], J = []; for (let i = 0; i <= n; i++) { const t = i / n, a = lerp(a0, a1, t); if (Math.abs(a1 - a0) > Math.abs(v1 - v0)) Q.push(...pt(a, v0, 0.045), ...pt(a, v1, 0.045)); else { const v = lerp(v0, v1, t); Q.push(...pt(a0, v, 0.045), ...pt(a1, v, 0.045)); } if (i < n) { const b = i * 2; J.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(Q, 3)); q.setIndex(J); q.computeVertexNormals(); const N = q.attributes.normal; if (N.getY(0) < 0) { q.setIndex(J.reverse()); q.computeVertexNormals(); } ajoute('uni', teinte(q, '#5b8cc0')); };
    trait(k.L - 0.38, k.L - 0.16, -w + 0.05, w - 0.05, 12); for (const s of [-1, 1]) trait(k.L * 0.22, k.L - 0.5, s * (w - 0.24), s * (w - 0.1), 12); trait(k.L * 0.22, k.L * 0.22 + 0.14, -w + 0.1, w - 0.1, 10);
    for (const [a, H] of [[-0.6, 1.7], [k.L - 0.3, 1.5]]) for (const s of [-1, 1]) { const [x, z] = sc(a, s * (w + 0.75)), X = new THREE.Matrix4().makeRotationY(an).setPosition(x, R.sol(x, z), z); O.fanion(H, s).forEach(q => ajoute('uni', q, X)); } }
  for (const r of M.rails) { const a = V(r.x, r.y, r.z), b = V(r.x2, r.y2, r.z2), an = Math.atan2(r.dx, r.dz), D = Math.hypot(r.L, a.y - b.y), X = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.atan2(a.y - b.y, r.L), an, 0, 'YXZ')).setPosition(a.clone().add(b).multiplyScalar(0.5)); O.module(r.t, D, (t, g) => ajoute(t, g, X)); const n = r.t === 'box' ? 3 : 4;
    for (let i = 0; i <= n; i++) { const q = a.clone().lerp(b, 0.06 + 0.88 * i / n), y = R.sol(q.x, q.z), Y = new THREE.Matrix4().makeRotationY(an).setPosition(q.x, y, q.z), H = q.y - y; O.pied(r.t, H).forEach(g => ajoute(r.t === 'tronc' ? 'planches' : 'metal', g, Y)); } }
  // sapin de Noël et panneau de la place
  Object.assign(mats, { rondins: lam({}, { rev: 1, proc: 'rondins' }), planches: lam({}, { rev: 1, proc: 'planches' }), pierre: lam({}, { rev: 1, proc: 'pierre', neige: [0.6, 0.9] }), neige: lam({}, { rev: 1 }), uni: lam({}, { rev: 1 }), metal: lam({}, { rev: 1, neige: [0.82, 1.05] }), verre: fenetres });
  for (const p of pylones) { p.m = p.g.map(g => { const m = new THREE.Mesh(g, mats.metal); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.visible = false; scene.add(m); return m; }); }
  for (const t in fab) { if (!fab[t].length) continue; const g = fusion(fab[t]), m = new THREE.Mesh(g, mats[t]); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); }
}
export const lettres = () => matTexte ||= lam({ map: O.texture(), alphaTest: 0.45 }, { rev: 1, lum: 0.25 }); let matTexte = null; export function creerTextes() { const m = new THREE.Mesh(O.reunir(textes), lettres()); m.receiveShadow = true; m.frustumCulled = false; scene.add(m); }
// ── fanions et jalons de piste, portes des défis
const jal = []; export function creerJalons() { // jalons colorés au bord des pistes
  const CJ = { verte: '#2f8f5b', bleue: '#2e6fc2', rouge: '#d23b32', noire: '#22252b', parc: '#e58a1f' }, g = O.jalon(), L = [];
  for (const p of R.pistes) for (let s = 14, k = 0; s < p.len - 8; s += 30, k++) for (const c of [-1, 1]) { const q = M.surPiste(p, s, c * (p.l / 2 + 0.6)); if (R.dame(q.x, q.z) > 0.96 || R.glace(q.x, q.z) > 0.1) continue; L.push([q, p.c]); }
  const im = new THREE.InstancedMesh(g, lam({}, { lum: 0.4 }), L.length); const m = new THREE.Matrix4(); L.forEach(([q, c], i) => { m.makeRotationY(Math.atan2(q.dx, q.dz)).setPosition(q.x, R.sol(q.x, q.z) - 0.1, q.z); im.setMatrixAt(i, m); im.setColorAt(i, col(CJ[c])); }); im.castShadow = true; im.frustumCulled = false; scene.add(im);
}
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
const NO = 192, omb = new Uint8Array(NO * NO * 4).fill(255), tO = new THREE.DataTexture(omb, NO, NO); tO.minFilter = tO.magFilter = THREE.LinearFilter; let lig = 0; const sd = V(0, 1, 0);
export function majOmbres(dir, lignes = 8) { U.tOmbre.value = tO; if (lig === 0) { if (sd.distanceToSquared(dir) < 1e-5 && tO.version > 3) return; sd.copy(dir); } const h = Math.hypot(sd.x, sd.z) || 1e-3, ux = sd.x / h, uz = sd.z / h, tp = sd.y / h, e = R.N * 2 / NO;
  for (let n = 0; n < lignes && lig < NO; n++, lig++) for (let i = 0; i < NO; i++) { const x = (i + 0.5) * e, z = (lig + 0.5) * e, y = R.sol(x, z) + 1.5; let k = 1; if (sd.y < 0.02) k = 0; else for (let d = 10, st = 10; d < 900; d += st, st *= 1.06) { const X = x + ux * d, Z = z + uz * d; if (X < 0 || Z < 0 || X > R.TAILLE || Z > R.TAILLE) break; const c = y + tp * d - R.sol(X, Z); k = Math.min(k, 0.5 + c / (d * 0.07 + 2)); if (k <= 0) { k = 0; break; } if (y + tp * d > 410) break; } const v = k * 255; omb[(lig * NO + i) * 4] = v < 0 ? 0 : v > 255 ? 255 : v; }
  if (lig >= NO) { lig = 0; tO.needsUpdate = true; } }
export { ALT0, renderer, GB, mergeGeometries, lerp, smooth, graine, Rn };
// ── onglet Assets : modèles déjà construits, et fabrication d'un bâtiment à part sans toucher au décor en place
export const pieces = { essences, rocs, mats, chalet }; export function atelier(f) { const av = {}, nt = textes.length, nf = fumees.length, L = []; for (const t in fab) { av[t] = fab[t]; fab[t] = []; } try { f(ajoute); for (const t in fab) if (fab[t].length) L.push([fusion(fab[t]), mats[t]]); } finally { Object.assign(fab, av); textes.length = nt; fumees.length = nf; } return L; }
