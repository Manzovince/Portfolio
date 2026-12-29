// Formes de base : couleurs, boîtes, tubes, volumes par sections, textures dessinées. Fichier partagé : l’original est dans commun/js/, les jeux n’en ont qu’une copie
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { smooth, mulberry32 } from './util.js?v=20';
let rnd = mulberry32(77);
const graine = s => { rnd = mulberry32(s); };
const Rn = (a = 0, b = 1) => a + (b - a) * rnd();
const col = h => new THREE.Color(h), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
class GB { constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; }
  quad(c, r, u, n, k) { const b = this.p.length / 3; for (const [a, e, s, t] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]) { this.p.push(c.x + r.x * a + u.x * e, c.y + r.y * a + u.y * e, c.z + r.z * a + u.z * e); this.n.push(n.x, n.y, n.z); this.uv.push(s, t); this.c.push(k.r, k.g, k.b); } this.i.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  build() { const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n); g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.uv, 2)); g.setAttribute('color', f(this.c, 3)); g.setIndex(this.i); return g; } }
function teinte(g, c) { c = c.isColor ? c : col(c); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
const fusion = parts => { const l = parts.map(g => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; }); return mergeGeometries(l); };
// facettes : normales par face
const facettes = g => { g = g.index ? g.toNonIndexed() : g; g.computeVertexNormals(); return g; };
const boite = (w, h, d, c, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rz) g.rotateZ(rz); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); return teinte(g.translate(x, y, z), c); };
function tube(a, b, r0, r1, c, seg = 6) { const L = a.distanceTo(b), g = new THREE.CylinderGeometry(r1, r0, L, seg, 1).translate(0, L / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize())); return teinte(g.translate(a.x, a.y, a.z), c); }
function toile(w, h, dessin, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; dessin(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function carte(gb, p, cn, n, s, c) { const r = V(0, 1, 0).cross(cn); if (r.lengthSq() < 1e-3) r.set(1, 0, 0); r.normalize().applyAxisAngle(cn, Rn(0, 6.28)); const u = cn.clone().cross(r).normalize(); gb.quad(p, r.multiplyScalar(s), u.multiplyScalar(s), n, c); }
// volume par sections (animaux)
function loft(R, sides = 7, c = '#ffffff', cb = null) {
  const pos = [], cl = [], C0 = col(c), C1 = col(cb || c), n = R.length, pts = R.map(r => { const o = []; for (let k = 0; k < sides; k++) { const a = k / sides * 6.28318 + 1.5708, s = Math.sin(a); o.push([(r.x || 0) + Math.cos(a) * r.w, r.y + s * r.h, r.z, a]); } return o; });
  const at = (r, a) => (r.ct ? col(r.ct) : C0).clone().lerp(r.cb ? col(r.cb) : C1, smooth(0.42, 0.78, (1 - Math.sin(a)) / 2)), P = (q, r) => { pos.push(q[0], q[1], q[2]); const k = at(r, q[3]); cl.push(k.r, k.g, k.b); };
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) { const j = (k + 1) % sides, A = pts[i][k], B = pts[i][j], D = pts[i + 1][k], E = pts[i + 1][j]; P(A, R[i]); P(B, R[i]); P(D, R[i + 1]); P(B, R[i]); P(E, R[i + 1]); P(D, R[i + 1]); }
  for (const [ri, av] of [[0, 1], [n - 1, 0]]) { const r = R[ri], m = [r.x || 0, r.y, r.z, 1.5708]; for (let k = 0; k < sides; k++) { const A = pts[ri][k], B = pts[ri][(k + 1) % sides]; P(m, r); if (av) { P(B, r); P(A, r); } else { P(A, r); P(B, r); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.computeVertexNormals(); return g;
}
export { V, GB, teinte, fusion, facettes, boite, tube, toile, carte, loft, col, Rn, rnd, graine };
