// Constructeurs de géométries (cartes de feuillage, sapins, rochers, animaux par sections) — repris et allégés de Lisière
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, noise, clamp, lerp, smooth } from './util.js?v=1';
export let rnd = mulberry32(77); export const graine = s => { rnd = mulberry32(s); }; export const Rn = (a = 0, b = 1) => a + (b - a) * rnd();
export const col = h => new THREE.Color(h), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export class GB { constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; }
  quad(c, r, u, n, k) { const b = this.p.length / 3; for (const [a, e, s, t] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]) { this.p.push(c.x + r.x * a + u.x * e, c.y + r.y * a + u.y * e, c.z + r.z * a + u.z * e); this.n.push(n.x, n.y, n.z); this.uv.push(s, t); this.c.push(k.r, k.g, k.b); } this.i.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  build() { const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n); g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.uv, 2)); g.setAttribute('color', f(this.c, 3)); g.setIndex(this.i); return g; } }
export function teinte(g, c) { c = c.isColor ? c : col(c); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
export const fusion = parts => { const l = parts.map(g => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; }); return mergeGeometries(l); };
// facettes : normales par face
export const facettes = g => { g = g.index ? g.toNonIndexed() : g; g.computeVertexNormals(); return g; };
export const boite = (w, h, d, c, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rz) g.rotateZ(rz); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); return teinte(g.translate(x, y, z), c); };
export function tube(a, b, r0, r1, c, seg = 6) { const L = a.distanceTo(b), g = new THREE.CylinderGeometry(r1, r0, L, seg, 1).translate(0, L / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize())); return teinte(g.translate(a.x, a.y, a.z), c); }

export function toile(w, h, dessin, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; dessin(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
export const aiguilles = toile(128, 128, (g, w) => { const r = mulberry32(51); g.lineCap = 'round';
  for (let k = 0; k < 11; k++) { const a = k / 11 * 6.283 + r() * 0.5, L = 38 + r() * 22, x0 = w / 2, v = 150 + r() * 100 | 0; g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, x0); g.lineTo(x0 + Math.cos(a) * L, x0 + Math.sin(a) * L); g.stroke(); g.lineWidth = 3.4;
    for (let t = 5; t < L; t += 4) { const X = x0 + Math.cos(a) * t, Y = x0 + Math.sin(a) * t, n = 13 * (1 - t / L * 0.45); for (const s of [-1, 1]) { g.beginPath(); g.moveTo(X, Y); g.lineTo(X + Math.cos(a + s * 0.9) * n, Y + Math.sin(a + s * 0.9) * n); g.stroke(); } } } });
function carte(gb, p, cn, n, s, c) { const r = V(0, 1, 0).cross(cn); if (r.lengthSq() < 1e-3) r.set(1, 0, 0); r.normalize().applyAxisAngle(cn, Rn(0, 6.28)); const u = cn.clone().cross(r).normalize(); gb.quad(p, r.multiplyScalar(s), u.multiplyScalar(s), n, c); }
// sapin enneigé : étages de cartes tombantes ; q = niveau de détail (0 près … 2 loin)
export function sapin(graineV, q, o = {}) {
  graine(900 + graineV * 13); const gb = new GB(), H = (o.H || Rn(8.4, 11.5)), larg = (o.l || 1.0) * Rn(0.92, 1.1), charge = o.neige ?? 0.55, tiers = [15, 10, 6][q] + (o.t || 0), dk = col(o.c0 || '#0f231c'), md = col(o.c1 || '#1f3f30'), lt = col(o.c2 || '#456a4e'), nv = col('#e9eff7');
  for (let k = 0; k < tiers; k++) { const f = k / (tiers - 1), y = 1.1 + f * (H - 1.2), rad = (2.05 * Math.pow(1 - f, 0.92) * (0.86 + 0.2 * ((k % 2) ? 1 : 0.4)) + 0.16) * larg, n = Math.max(3, Math.round(([6, 3.4, 2][q] + rad * [11, 6, 3.2][q])));
    for (let i = 0; i < n; i++) { const a = i / n * 6.283 + k * 2.4 + Rn(-0.3, 0.3), rr = rad * Math.sqrt(Rn(q === 2 ? 0.3 : 0.16, 1)), p = V(Math.cos(a) * rr, y + Rn(-0.14, 0.1) - rr * 0.42, Math.sin(a) * rr), nr = V(Math.cos(a) * 0.62, 0.78, Math.sin(a) * 0.62).normalize(), cn = V(Math.cos(a) * 0.5 + Rn(-.2, .2), 1, Math.sin(a) * 0.5 + Rn(-.2, .2)).normalize();
      const t = 0.1 + 0.45 * (rr / rad) + 0.22 * f + Rn(-0.1, 0.1); let c = t < 0.5 ? dk.clone().lerp(md, t * 2) : md.clone().lerp(lt, clamp((t - 0.5) * 2)); if (rr / rad > 0.4 && rnd() < charge + f * 0.2) c.lerp(nv, Rn(0.55, 0.92)); carte(gb, p, cn, nr, [0.72, 1.0, 1.45][q] * Rn(0.85, 1.2), c); } }
  const f = gb.build(), tr = teinte(new THREE.CylinderGeometry(0.05, 0.27, H * 0.92, q ? 4 : 7, 1, true).translate(0, H * 0.46 - 0.35, 0), '#4a3a30'); return { f, tr, H };
}
export function melezeNu(g0) {   // mélèze d'hiver / arbre sec : branches fines, un peu de neige
  graine(500 + g0); const P = [], H = Rn(8, 10); P.push(tube(V(0, -0.4, 0), V(Rn(-.2, .2), H, Rn(-.2, .2)), 0.24, 0.03, '#6b5546', 6));
  for (let i = 0; i < 26; i++) { const f = i / 26, y = 1.6 + f * (H - 2), a = i * 2.4, L = (1.9 * (1 - f) + 0.25) * Rn(0.8, 1.15), b = V(Math.cos(a) * L, y + L * 0.12, Math.sin(a) * L); P.push(tube(V(0, y, 0), b, 0.05 * (1 - f) + 0.02, 0.01, '#7a6350', 3)); P.push(boite(0.05, 0.035, L * 0.8, '#e9eff7', Math.cos(a) * L * 0.5, y + L * 0.06 + 0.05, Math.sin(a) * L * 0.5, -a + Math.PI / 2)); }
  return fusion(P);
}
// rocher : icosaèdre bruité puis taillé par des plans, neige sur le dessus (en couleurs de sommets)
export function rocher(g0, forme) {
  graine(300 + g0 * 7); let g = new THREE.IcosahedronGeometry(1, 3); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g); const pos = g.attributes.position, o = Rn(0, 100), S = { bloc: [1.15, 0.85, 1], dalle: [1.5, 0.5, 1.15], aiguille: [0.8, 1.5, 0.75] }[forme], cuts = [];
  const ru = () => { const z = Rn(-1, 1), a = Rn(0, 6.283), s = Math.sqrt(1 - z * z); return V(s * Math.cos(a), z, s * Math.sin(a)); };
  for (let k = 0; k < 10; k++) { const n = ru(); if (n.y < -0.2) n.y *= -0.4; cuts.push([n.normalize(), Rn(0.56, 0.82)]); } const p = V();
  for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i).normalize(); const d = p.clone(); p.multiplyScalar(1 + 0.22 * noise(d.x * 1.5 + o, d.y * 1.5 + d.z) + 0.12 * noise(d.y * 2.8 - d.x, d.z * 2.8 + o)); for (const [n, c] of cuts) { const e = p.dot(n) - c; if (e > 0) p.addScaledVector(n, -e); } pos.setXYZ(i, p.x * S[0], p.y * S[1], p.z * S[2]); }
  g = facettes(g); const P = g.attributes.position, N = g.attributes.normal, C = new Float32Array(P.count * 3), base = col(['#8b8782', '#7e7b7b', '#938a80'][g0 % 3]), dk = col('#46434a');
  for (let i = 0; i < P.count; i += 3) { const y = (P.getY(i) + P.getY(i + 1) + P.getY(i + 2)) / 3, c = base.clone().lerp(dk, clamp(0.45 - y * 0.5)).multiplyScalar(0.86 + 0.3 * noise(P.getX(i) * 2 + o, y * 3)); for (let k = 0; k < 3; k++) { C[(i + k) * 3] = c.r; C[(i + k) * 3 + 1] = c.g; C[(i + k) * 3 + 2] = c.b; } }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); return g;
}
// volume par sections (animaux)
export function loft(R, sides = 7, c = '#ffffff', cb = null) {
  const pos = [], cl = [], C0 = col(c), C1 = col(cb || c), n = R.length, pts = R.map(r => { const o = []; for (let k = 0; k < sides; k++) { const a = k / sides * 6.28318 + 1.5708, s = Math.sin(a); o.push([(r.x || 0) + Math.cos(a) * r.w, r.y + s * r.h, r.z, a]); } return o; });
  const at = (r, a) => (r.ct ? col(r.ct) : C0).clone().lerp(r.cb ? col(r.cb) : C1, smooth(0.42, 0.78, (1 - Math.sin(a)) / 2)), P = (q, r) => { pos.push(q[0], q[1], q[2]); const k = at(r, q[3]); cl.push(k.r, k.g, k.b); };
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) { const j = (k + 1) % sides, A = pts[i][k], B = pts[i][j], D = pts[i + 1][k], E = pts[i + 1][j]; P(A, R[i]); P(B, R[i]); P(D, R[i + 1]); P(B, R[i]); P(E, R[i + 1]); P(D, R[i + 1]); }
  for (const [ri, av] of [[0, 1], [n - 1, 0]]) { const r = R[ri], m = [r.x || 0, r.y, r.z, 1.5708]; for (let k = 0; k < sides; k++) { const A = pts[ri][k], B = pts[ri][(k + 1) % sides]; P(m, r); if (av) { P(B, r); P(A, r); } else { P(A, r); P(B, r); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.computeVertexNormals(); return g;
}
export { THREE, mergeGeometries, lerp };
