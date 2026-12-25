// Tout le décor : terrain en tuiles, forêts et rochers instanciés, chalets, remontées, tremplins, portes
import { THREE, GB, V, col, teinte, fusion, facettes, boite, tube, toile, aiguilles, sapin, melezeNu, rocher, graine, Rn } from './geo.js?v=1';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, camera, patch, lam, U, renderer } from './gl.js?v=1';
import { clamp, lerp, smooth, noise, mulberry32 } from './util.js?v=1';
import * as R from './relief.js?v=1';
import * as M from './monde.js?v=1';
import { ALT0 } from './relief.js?v=1';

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
const LOD = [55, 150, 640]; export const densite = { lod: 1 };
export function creerForet() {
  const mf = o => { const m = lam({ map: aiguilles, alphaTest: 0.4, side: THREE.DoubleSide }, { vent: 0.006, fnorm: 1, rev: 1, neige: [0.72, 1.25] }); m.shadowSide = THREE.DoubleSide; return m; }, feuille = mf(), tronc = lam({}, { vent: 0.006, rev: 1 }), sec = lam({}, { vent: 0.008, rev: 1 }), pmat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: aiguilles, alphaTest: 0.4, side: THREE.DoubleSide });
  const V0 = [{ neige: 0.62 }, { neige: 0.5, l: 0.85, H: 12 }, { neige: 0.72, l: 1.12, H: 8.6 }, { neige: 0.4, c1: '#26493a', c2: '#547a58' }, null, { neige: 0.35, l: 1.2, H: 7, c0: '#1c2f1c', c1: '#35512c', c2: '#6c8648' }];
  V0.forEach((o, v) => { const E = { n: [] }; for (let q = 0; q < 3; q++) { const L = []; if (!o) { if (q < 2) { const g = melezeNu(q); L.push([g, sec]); } else L.push([sapin(3, 2, { neige: 0.9, l: 0.5, H: 8, c0: '#5a4a40', c1: '#6b5a4e', c2: '#8a7a6a' }).f, feuille]); } else { const s = sapin(v, q, o); L.push([s.f, feuille]); if (q < 2) L.push([s.tr, tronc]); }
      const cap = Math.round(MAXI[q] * (v > 3 ? 0.4 : 1)); E.n.push(L.map(([g, m]) => { const i = new THREE.InstancedMesh(g, m, cap); i.castShadow = q < 2 && m !== tronc; i.customDepthMaterial = m === feuille ? pmat : undefined; i.receiveShadow = q === 0; i.frustumCulled = false; i.count = 0; i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(i); return i; })); } essences.push(E); });
  for (const a of M.arbres) a.m = new THREE.Matrix4().compose(V(a.x, a.y - 0.15, a.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(noise(a.x, a.z) * 0.09, a.a, noise(a.z, a.x) * 0.09)), V(a.s, a.s * (0.92 + 0.2 * (a.a % 1)), a.s)).elements;
  for (let i = 0; i < 6; i++) { const g = rocher(i, ['bloc', 'bloc', 'dalle', 'aiguille', 'dalle', 'bloc'][i]); const m = new THREE.InstancedMesh(g, rocMat, 420); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; scene.add(m); rocs.push(m); }
  for (const r of M.rochers) r.m = new THREE.Matrix4().compose(V(r.x, r.y + 0.05 * r.s, r.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r.a, 0)), V(r.s, r.s, r.s)).elements;
}
const rocMat = lam({}, { rev: 1, neige: [0.5, 0.78], proc: 'roche' }), rocs = [];
const der = V(1e9, 0, 0), dv = V(), fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere(V(), 8); let derY = 0;
export function majForet(c, force) {   // seulement les arbres dans le champ (élargi) : la forêt entière compte 15 000 arbres
  camera.getWorldDirection(dv); const yaw = Math.atan2(dv.x, dv.z); if (!force && Math.hypot(c.x - der.x, c.z - der.z) < 5 && Math.abs(yaw - derY) < 0.06 && Math.abs(c.y - der.y) < 8) return; der.copy(c); derY = yaw;
  const cam = camera.position, n = essences.map(() => [0, 0, 0]), A = LOD[0] * densite.lod, B = LOD[1] * densite.lod, D = LOD[2]; const cx = cam.x, cz = cam.z, hy = Math.max(0, cam.y - c.y) * 0.5;
  for (const a of M.arbres) { const dx = a.x - cx, dz = a.z - cz, d0 = Math.sqrt(dx * dx + dz * dz); if (d0 > D) continue; const pr = Math.hypot(a.x - c.x, a.z - c.z); if (d0 > 30 && pr > 45 && (dx * dv.x + dz * dv.z) < d0 * 0.45 * Math.hypot(dv.x, dv.z) - 14) continue; const d = d0 + hy, q = d < A ? 0 : d < B ? 1 : 2; const E = essences[a.v].n[q], k = n[a.v][q]; if (k >= E[0].instanceMatrix.count) continue; for (const m of E) m.instanceMatrix.array.set(a.m, k * 16); n[a.v][q]++; }
  essences.forEach((E, v) => E.n.forEach((L, q) => L.forEach(m => { m.count = n[v][q]; m.visible = m.count > 0; m.instanceMatrix.clearUpdateRanges?.(); m.instanceMatrix.needsUpdate = true; })));
  const nr = rocs.map(() => 0); for (const r of M.rochers) { const d = Math.hypot(r.x - cx, r.z - cz); if (d > 420 || d > 160 && r.s < 1) continue; const m = rocs[r.v]; if (nr[r.v] >= 420) continue; m.instanceMatrix.array.set(r.m, nr[r.v]++ * 16); } rocs.forEach((m, i) => { m.count = nr[i]; m.instanceMatrix.needsUpdate = true; });
}

// ── constructions : tout est fusionné par matériau (quelques appels de dessin pour tout le village)
const fab = { rondins: [], planches: [], pierre: [], neige: [], uni: [], verre: [] }; const mats = {};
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
const cabMat = lam({}, {}), siegeGeo = () => fusion([tube(V(0, 0, 0), V(0, -2.5, 0), 0.045, 0.045, '#5a636c', 5), boite(1.9, 0.09, 0.55, '#c23a2e', 0, -2.75, 0.05), boite(1.9, 0.62, 0.09, '#c23a2e', 0, -2.4, -0.26, 0, -0.15), tube(V(-0.95, -2.5, -0.1), V(0.95, -2.5, -0.1), 0.04, 0.04, '#5a636c', 5), tube(V(-0.95, -2.5, 0.35), V(0.95, -2.5, 0.35), 0.03, 0.03, '#5a636c', 5), boite(0.34, 0.16, 0.5, '#5a636c', 0, 0.02, 0)]);
const cabineGeo = () => { const P = [tube(V(0, 0, 0), V(0, -1.4, 0), 0.06, 0.06, '#4b545d', 5), boite(0.36, 0.2, 0.6, '#4b545d', 0, 0.02, 0)]; const c = new THREE.CylinderGeometry(1.0, 0.86, 0.95, 8).rotateY(Math.PI / 8).translate(0, -2.95, 0), t = new THREE.CylinderGeometry(0.72, 1.02, 0.3, 8).rotateY(Math.PI / 8).translate(0, -1.55, 0), v = new THREE.CylinderGeometry(1.0, 1.0, 0.82, 8).rotateY(Math.PI / 8).translate(0, -2.1, 0); P.push(teinte(c, '#e0a92e'), teinte(t, '#e0a92e'), teinte(v, '#2f4452'), teinte(new THREE.CylinderGeometry(0.62, 0.7, 0.12, 8).translate(0, -1.37, 0), '#e8eef7')); return fusion(P.map(facettes)); };
export function creerBatiments() {
  M.chalets.forEach(chalet); const u = (g) => ajoute('uni', g);
  for (const L of M.remontees) { // pylônes, câbles, gares
    const an = Math.atan2(L.dx, L.dz), larg = 2.4; for (const p of L.pyl) { const O = new THREE.Matrix4().makeRotationY(an).setPosition(p.x, 0, p.z), hx = p.y; const g = (gg) => ajoute('uni', gg.applyMatrix4(O)); g(teinte(new THREE.CylinderGeometry(0.24, 0.42, hx - p.y0 + 1.4, 8).translate(0, (hx + p.y0) / 2 - 0.4, 0), '#6c7680')); g(boite(larg * 2 + 0.8, 0.26, 0.36, '#6c7680', 0, hx + 0.12, 0)); for (const s of [-1, 1]) g(boite(0.24, 0.3, 1.7, '#e0a92e', s * larg, hx - 0.05, 0)); ajoute('neige', boite(larg * 2 + 0.6, 0.12, 0.32, '#e8eef7', 0, hx + 0.3, 0).applyMatrix4(O)); }
    for (const s of [-1, 1]) for (let k = 0, d = 8; k < L.len; k += d) { const a = L.cable(k, s * larg), b = L.cable(Math.min(L.len, k + d), s * larg); u(tube(V(a.x, a.y, a.z), V(b.x, b.y, b.z), 0.035, 0.035, '#2b3138', 3)); }
    for (const [P, sg] of [[L.bas, 1], [L.haut, -1]]) { const y = R.sol(P[0], P[1]), O = new THREE.Matrix4().makeRotationY(an + (sg < 0 ? Math.PI : 0)).setPosition(P[0], y, P[1]), g = (t, w, h, d, c, x, yy, z, rx = 0) => ajoute(t, boite(w, h, d, c, x, yy, z, 0, rx), O), c = L.type === 'cabine' ? '#e0a92e' : '#c23a2e';
      for (const s of [-1, 1]) for (const z of [-3.4, 0.6]) g('uni', 0.34, 4.6, 0.34, '#6c7680', s * 3.1, 2.3, z); g('planches', 7.6, 0.9, 6.6, c, 0, 5.1, -1.3); g('uni', 7.7, 0.2, 6.7, '#f0ede4', 0, 5.55, -1.3); g('neige', 7.4, 0.42, 6.4, '#e8eef7', 0, 5.85, -1.3); ajoute('uni', teinte(new THREE.CylinderGeometry(2.45, 2.45, 0.22, 20).translate(0, 4.6, -0.6), '#4b545d'), O);
      g('planches', 1.9, 2.3, 1.9, '#8a5a38', -5.2, 1.1, -2.2); g('neige', 2.3, 0.3, 2.3, '#e8eef7', -5.2, 2.4, -2.2); g('verre', 1.3, 0.8, 0.1, '#33424e', -5.2, 1.5, -1.22); }
    const n = Math.floor(L.len * 2 / (L.type === 'cabine' ? 34 : 22)), im = new THREE.InstancedMesh(L.type === 'cabine' ? cabineGeo() : siegeGeo(), cabMat, n); im.castShadow = true; im.frustumCulled = false; scene.add(im); L.im = im; L.n = n; L.phase = 0; L.larg = larg; }
  for (const p of M.poteaux) { const O = new THREE.Matrix4().makeRotationY(Math.atan2(p.dx, p.dz)).setPosition(p.x, p.y, p.z); for (const g of [teinte(new THREE.CylinderGeometry(0.07, 0.12, 7, 6).translate(0, 3.3, 0), '#4b545d'), boite(0.12, 0.12, 1.4, '#4b545d', 0, 6.8, 0.6)]) ajoute('uni', g.applyMatrix4(O)); ajoute('verre', boite(0.5, 0.16, 0.36, '#e8e4d2', 0, 6.7, 1.2).applyMatrix4(O)); }
  // tremplins et rails
  const neigeK = [], bord = '#e2473a'; for (const k of M.sauts) { const O = new THREE.Matrix4().makeRotationY(Math.atan2(k.dx, k.dz)).setPosition(k.x, 0, k.z), n = 10, P = [], I = [], w = k.w / 2, sc = (u, v) => [k.x + k.dx * u + k.dz * v, k.z + k.dz * u - k.dx * v];
    for (let i = 0; i <= n; i++) { const u = i / n * k.L, h = k.h * Math.pow(i / n, 1.65); for (const [v, s] of [[-w - 0.7, 0], [-w, 1], [-w * 0.33, 1], [w * 0.33, 1], [w, 1], [w + 0.7, 0]]) { const [x, z] = sc(u, v); P.push(x, R.sol(x, z) + (s ? h + 0.03 : -0.25), z); } }
    for (let i = 0; i < n; i++) for (let j = 0; j < 5; j++) { const a = i * 6 + j; I.push(a, a + 6, a + 1, a + 1, a + 6, a + 7); } const b0 = P.length / 3; for (const v of [-w, -w * 0.33, w * 0.33, w]) { const [x, z] = sc(k.L, v); P.push(x, R.sol(x, z) + k.h + 0.03, z, ...(() => { const [a, b] = sc(k.L + 0.5, v); return [a, R.sol(a, b) - 0.3, b]; })()); } for (let j = 0; j < 3; j++) { const a = b0 + j * 2; I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); const gg = facettes(g); teinte(gg, k.t === 'rampe' ? '#dfe6f0' : '#e6edf6'); neigeK.push(gg);
    if (k.t !== 'rampe') { for (let j = 0; j < 6; j++) { const v0 = -w + j * k.w / 6, [x0, z0] = sc(k.L - 0.12, v0 + 0.05), [x1, z1] = sc(k.L - 0.12, v0 + k.w / 6 - 0.05); u(tube(V(x0, R.sol(x0, z0) + k.h + 0.02, z0), V(x1, R.sol(x1, z1) + k.h + 0.02, z1), 0.07, 0.07, j % 2 ? '#f2ede2' : bord, 5)); } for (const s of [-1, 1]) { const [x, z] = sc(-0.5, s * (w + 0.6)), y = R.sol(x, z); u(tube(V(x, y, z), V(x, y + 1.5, z), 0.05, 0.05, '#e0a92e', 5)); u(boite(0.42, 0.3, 0.04, bord, x, y + 1.4, z, Math.atan2(k.dx, k.dz))); } } }
  fab.neige.push(...neigeK);
  for (const r of M.rails) { const a = V(r.x, r.y, r.z), b = V(r.x2, r.y2, r.z2), an = Math.atan2(r.dx, r.dz), n = 4; if (r.t === 'tronc') { ajoute('planches', tube(a.clone().add(V(0, -0.2, 0)), b.clone().add(V(0, -0.2, 0)), 0.26, 0.2, '#8a6242', 9)); for (let i = 0; i < 5; i++) { const q = a.clone().lerp(b, 0.1 + i * 0.2); ajoute('neige', boite(0.16, 0.05, r.L * 0.12, '#e8eef7', q.x + 0.12, q.y - 0.02, q.z, an)); } } else if (r.t === 'box') { const m = a.clone().add(b).multiplyScalar(0.5), pit = Math.atan2(a.y - b.y, r.L); ajoute('uni', boite(1.5, 0.12, Math.hypot(r.L, a.y - b.y), '#f2ede2', m.x, m.y - 0.06, m.z, an, pit)); ajoute('uni', boite(1.62, 0.42, Math.hypot(r.L, a.y - b.y), '#2f6fa8', m.x, m.y - 0.3, m.z, an, pit)); } else { u(tube(a, b, 0.075, 0.075, '#e0a92e', 7)); }
    if (r.t !== 'box') for (let i = 0; i <= n; i++) { const q = a.clone().lerp(b, i / n), y = R.sol(q.x, q.z); u(tube(V(q.x, y - 0.3, q.z), V(q.x, q.y - 0.05, q.z), 0.05, 0.05, '#4b545d', 5)); } }
  // sapin de Noël et panneau de la place
  Object.assign(mats, { rondins: lam({}, { rev: 1, proc: 'rondins' }), planches: lam({}, { rev: 1, proc: 'planches' }), pierre: lam({}, { rev: 1, proc: 'pierre', neige: [0.6, 0.9] }), neige: lam({}, { rev: 1 }), uni: lam({}, { rev: 1 }), verre: fenetres });
  for (const t in fab) { if (!fab[t].length) continue; const g = fusion(fab[t]), m = new THREE.Mesh(g, mats[t]); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); }
}
// ── fanions et jalons de piste, portes des défis
const jal = []; export function creerJalons() { // jalons colorés au bord des pistes
  const CJ = { verte: '#2f8f5b', bleue: '#2e6fc2', rouge: '#d23b32', noire: '#22252b', parc: '#e58a1f' }, g = fusion([tube(V(0, 0, 0), V(0, 1.7, 0), 0.05, 0.05, '#ffffff', 5), teinte(new THREE.CylinderGeometry(0.24, 0.24, 0.06, 14).rotateX(Math.PI / 2).translate(0, 1.75, 0), '#ffffff')]), L = [];
  for (const p of R.pistes) for (let s = 14, k = 0; s < p.len - 8; s += 30, k++) for (const c of [-1, 1]) { const q = M.surPiste(p, s, c * (p.l / 2 + 0.6)); if (R.dame(q.x, q.z) > 0.96 || R.glace(q.x, q.z) > 0.1) continue; L.push([q, p.c]); }
  const im = new THREE.InstancedMesh(g, lam({}, { lum: 0.4 }), L.length); const m = new THREE.Matrix4(); L.forEach(([q, c], i) => { m.makeRotationY(Math.atan2(q.dx, q.dz)).setPosition(q.x, R.sol(q.x, q.z) - 0.1, q.z); im.setMatrixAt(i, m); im.setColorAt(i, col(CJ[c])); }); im.castShadow = true; im.frustumCulled = false; scene.add(im);
}
export function majRemontees(dt, t) { const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), un = V(1, 1, 1), p = V();
  for (const L of M.remontees) { L.phase += L.v * dt * (L.arret ? 0 : 1); const tot = L.len * 2, an = Math.atan2(L.dx, L.dz); for (let i = 0; i < L.n; i++) { let s = (i * tot / L.n + L.phase) % tot; const mont = s < L.len, c = mont ? L.cable(s, -L.larg) : L.cable(tot - s, L.larg); e.set(Math.sin(t * 1.3 + i) * 0.03, an + (mont ? 0 : Math.PI), Math.sin(t * 0.9 + i * 2) * 0.035); L.im.setMatrixAt(i, m.compose(p.set(c.x, c.y, c.z), q.setFromEuler(e), un)); } L.im.instanceMatrix.needsUpdate = true; } }
// ombre portée des montagnes : recalculée par tranches quand le soleil bouge
const NO = 192, omb = new Uint8Array(NO * NO * 4).fill(255), tO = new THREE.DataTexture(omb, NO, NO); tO.minFilter = tO.magFilter = THREE.LinearFilter; let lig = 0; const sd = V(0, 1, 0);
export function majOmbres(dir, lignes = 8) { U.tOmbre.value = tO; if (lig === 0) { if (sd.distanceToSquared(dir) < 1e-5 && tO.version > 3) return; sd.copy(dir); } const h = Math.hypot(sd.x, sd.z) || 1e-3, ux = sd.x / h, uz = sd.z / h, tp = sd.y / h, e = R.N * 2 / NO;
  for (let n = 0; n < lignes && lig < NO; n++, lig++) for (let i = 0; i < NO; i++) { const x = (i + 0.5) * e, z = (lig + 0.5) * e, y = R.sol(x, z) + 1.5; let k = 1; if (sd.y < 0.02) k = 0; else for (let d = 10, st = 10; d < 900; d += st, st *= 1.06) { const X = x + ux * d, Z = z + uz * d; if (X < 0 || Z < 0 || X > R.TAILLE || Z > R.TAILLE) break; const c = y + tp * d - R.sol(X, Z); k = Math.min(k, 0.5 + c / (d * 0.07 + 2)); if (k <= 0) { k = 0; break; } if (y + tp * d > 410) break; } const v = k * 255; omb[(lig * NO + i) * 4] = v < 0 ? 0 : v > 255 ? 255 : v; }
  if (lig >= NO) { lig = 0; tO.needsUpdate = true; } }
export { ALT0, renderer, GB, mergeGeometries, lerp, smooth, graine, Rn };
