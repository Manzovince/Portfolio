// La petite calanque d'essai : relief, village, pins, bateaux, fonds marins.
// Tout partage un seul format de sommet : couleur, numéro d'objet (pour les contours), matière (pour les traits de détail).
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

let seed = 1937;
export const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const R = (a, b) => a + (b - a) * rnd(), pick = a => a[Math.floor(rnd() * a.length)];
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const h2 = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return lerp(lerp(h2(i, j), h2(i + 1, j), u), lerp(h2(i, j + 1), h2(i + 1, j + 1), u), v); };
const fbm = (x, y) => vn(x, y) * .55 + vn(x * 2.1 + 7, y * 2.1) * .28 + vn(x * 4.3, y * 4.3 + 3) * .17;

// matières : doivent correspondre à celles lues dans rendu.js
export const M = { PLAIN: 0, SOL: 1, MUR: 2, TOIT: 3, BOIS: 4, FEUILLE: 5, ROCHE: 6, TOILE: 7, VITRE: 8, POSID: 9, BETE: 10, PIERRE: 11, LAMPE: 12, LOIN: 13 };

// ── relief ────────────────────────────────────────────────────────
const bump = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));
const coastZ = x => -8 + 66 * bump(x, -78, 32) + 50 * bump(x, 82, 24) + (vn(x * .09, 3) - .5) * 9 * smooth(24, 60, Math.abs(x)) + (vn(x * .3, 9) - .5) * 3 * smooth(30, 60, Math.abs(x));
export function height(x, z) {
  const zc = coastZ(x), sl = (coastZ(x + 1) - coastZ(x - 1)) / 2, d = (zc - z) / Math.sqrt(1 + sl * sl);
  const L = bump(x, -78, 38), Rr = bump(x, 84, 28), cl = clamp(Math.max(L * 1.15, Rr * .62));
  const n = fbm(x * .05 + 9, z * .05);
  if (d > 0) {
    let h = 1.1 * smooth(0, 5, d) + d * .03 + 30 * smooth(10, 125, d) + (n - .45) * 9 * smooth(20, 70, d) + 20 * smooth(70, 170, d) * n;
    let c = cl * 17 * smooth(-.5, 6 + 5 * n, d) * (0.75 + .5 * n);
    const st = 2.6, k = Math.floor(c / st), f = c / st - k; c = (k + smooth(.35, 1, f)) * st;   // gradins de calcaire
    return h + c;
  }
  const e = -d;
  return -(.25 * smooth(0, 1, e) + 13 * smooth(0, 75, e) + 5 * smooth(70, 170, e) + cl * 5.5 * smooth(0, 7, e)) + (fbm(x * .11, z * .11 + 40) - .5) * 2.2 * smooth(4, 20, e);
}

// ── assembleur ────────────────────────────────────────────────────
let nextId = 20; const newId = () => (nextId = nextId >= 1900 ? 20 : nextId + 1);
const _c = new THREE.Color(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m3 = new THREE.Matrix3();
export class Build {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; this.u = []; }
  add(g, o = {}) {
    const m = o.m || new THREE.Matrix4(), id = o.id ?? newId(), mat = o.mat ?? 0, P = g.attributes.position, N = g.attributes.normal, ix = g.index, n = ix ? ix.count : P.count;
    _m3.getNormalMatrix(m); _c.set(o.color ?? '#ccc'); const sway = o.sway || 0;
    for (let q = 0; q < n; q++) {
      const k = ix ? ix.getX(q) : q; const x = P.getX(k), y = P.getY(k), z = P.getZ(k), a = Math.abs(N.getX(k)), b = Math.abs(N.getY(k)), c = Math.abs(N.getZ(k));
      if (b >= a && b >= c) this.u.push(x, z); else if (a > c) this.u.push(z, y); else this.u.push(x, y);
      _v.set(x, y, z).applyMatrix4(m); _n.fromBufferAttribute(N, k).applyMatrix3(_m3).normalize();
      this.p.push(_v.x, _v.y, _v.z); this.n.push(_n.x, _n.y, _n.z); this.c.push(_c.r, _c.g, _c.b);
      this.i.push(id, mat, typeof sway === 'function' ? sway(x, y, z) : sway);
    }
    return id;
  }
  geometry() {
    const g = new THREE.BufferGeometry(), f = (a, s) => new THREE.BufferAttribute(new Float32Array(a), s);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('aCol', f(this.c, 3)); g.setAttribute('aInf', f(this.i, 3)); g.setAttribute('uv', f(this.u, 2));
    return g;
  }
}
const T = (x, y, z, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
const mul = (...a) => a.reduce((p, q) => p.clone().multiply(q));
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (a, b, h, s = 10) => new THREE.CylinderGeometry(a, b, h, s);
const sph = (r, a = 14, b = 10) => new THREE.SphereGeometry(r, a, b);
function tris(list) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3)); g.computeVertexNormals(); return g; }
function between(a, b, r0, r1, s = 7) { const d = b.clone().sub(a), g = cyl(r1, r0, d.length(), s); return [g, new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1))]; }
function loft(rings, closed = true) {
  const n = rings[0].length, p = [], ix = [];
  rings.forEach(r => r.forEach(v => p.push(...v)));
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < (closed ? n : n - 1); j++) { const a = i * n + j, b = i * n + (j + 1) % n, c = a + n, d = b + n; ix.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
function prism(w, d, h) {
  const a = w / 2, b = d / 2;
  return tris([-a, 0, b, a, 0, b, a, h, 0, -a, 0, b, a, h, 0, -a, h, 0, a, 0, -b, -a, 0, -b, -a, h, 0, a, 0, -b, -a, h, 0, a, h, 0,
    a, 0, b, a, 0, -b, a, h, 0, -a, 0, -b, -a, 0, b, -a, h, 0, -a, 0, -b, a, 0, -b, a, 0, b, -a, 0, -b, a, 0, b, -a, 0, b]);
}
const lumps = (det, amp, freq, flat) => [...Array(6).keys()].map(s => {
  let g = new THREE.IcosahedronGeometry(1, det); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) { _v.fromBufferAttribute(P, i); const k = 1 + (vn(_v.x * freq + s * 9 + _v.y * 2.3, _v.z * freq + _v.y * freq) - .5) * amp; P.setXYZ(i, _v.x * k, _v.y * k, _v.z * k); }
  if (flat) g = g.toNonIndexed(); g.computeVertexNormals(); return g;
});
const BLOB = lumps(3, .5, 1.9), BLOBL = lumps(1, .4, 1.6), ROCK = lumps(1, 1.0, 1.4, true);

// ── maisons ───────────────────────────────────────────────────────
const WALLS = ['#f0dcb4', '#e9b98a', '#eccfa8', '#dd9a77', '#f4e8d2', '#e7c07c', '#e3a99a', '#f1e2c2'], SHUT = ['#5b93a8', '#6f9a7d', '#8fb0bd', '#47718f', '#9a6a55', '#7fa39a'], ROOF = ['#cf6f47', '#c4633f', '#d98055', '#b9583a'];
function windowAt(B, m, w, h, shutter, open) {
  const id = newId();
  B.add(box(w, h, .12), { m, mat: M.VITRE, color: '#4b5a66', id });
  for (const s of [-1, 1]) B.add(box(w * .52, h * 1.04, .09), { m: mul(m, T(s * (open ? w * .78 : w * .26), 0, .09, open ? 0 : 0)), mat: M.BOIS, color: shutter, id: id + (s > 0 ? .5 : .25) });
  B.add(box(w * 1.3, .1, .3), { m: mul(m, T(0, -h / 2 - .06, .1)), color: '#efe6d4', id: id + .75 });
}
function house(B, x, z, w, d, h, ry, o = {}) {
  const y = o.y ?? height(x, z), m = T(x, y, z, ry), wall = o.wall || pick(WALLS), sh = pick(SHUT), rh = d * .2;
  B.add(box(w, h + 5, d), { m: mul(m, T(0, (h - 5) / 2, 0)), mat: M.MUR, color: wall });
  B.add(prism(w - .02, d - .02, rh), { m: mul(m, T(0, h, 0)), mat: M.MUR, color: wall });
  const rid = newId(), rc = pick(ROOF), L = Math.hypot(d / 2 + .45, rh), an = Math.atan2(rh, d / 2);
  for (const s of [-1, 1]) B.add(box(w + .7, .2, L + .1), { m: mul(m, T(0, h + rh / 2 + .1, s * (d / 4 + .1), 0, 1, 1, 1, s * an)), mat: M.TOIT, color: rc, id: rid + (s > 0 ? 0 : .5) });
  if (rnd() < .7) { const cx = R(-w * .35, w * .35); B.add(box(.7, 1.7, .6), { m: mul(m, T(cx, h + rh + .1, -.5)), mat: M.MUR, color: wall }); B.add(box(.95, .16, .85), { m: mul(m, T(cx, h + rh + 1, -.5)), mat: M.TOIT, color: rc }); }
  const fl = Math.max(1, Math.floor(h / 2.8)), nx = Math.max(2, Math.floor(w / 2.3)), nz = Math.max(1, Math.floor(d / 3));
  const door = Math.floor(rnd() * nx);
  for (let f = 0; f < fl; f++) {
    const wy = 1.6 + f * (h - .6) / fl, hh = f === fl - 1 && fl > 2 ? .85 : 1.35;
    for (let i = 0; i < nx; i++) {
      const wx = (i - (nx - 1) / 2) * w / nx;
      if (f === 0 && i === door) { B.add(box(1.15, 2.3, .14), { m: mul(m, T(wx, 1.15, d / 2 + .02)), mat: M.BOIS, color: sh }); B.add(box(1.6, .16, .5), { m: mul(m, T(wx, .06, d / 2 + .2)), mat: M.PIERRE, color: '#d9cdb6' }); continue; }
      if (rnd() < .9) windowAt(B, mul(m, T(wx, wy, d / 2 + .01)), .8, hh, sh, rnd() < .75);
    }
    for (const s of [-1, 1]) for (let i = 0; i < nz; i++) if (rnd() < .55) windowAt(B, mul(m, T(s * (w / 2 + .01), wy, (i - (nz - 1) / 2) * d / nz, s * Math.PI / 2)), .75, hh, sh, rnd() < .7);
  }
  if (o.awning) { const a = tris([-w * .42, 0, 0, w * .42, 0, 0, w * .42, -.7, 2, -w * .42, 0, 0, w * .42, -.7, 2, -w * .42, -.7, 2]); B.add(a, { m: mul(m, T(0, 2.75, d / 2)), mat: M.TOILE, color: o.awning }); for (const s of [-1, 1]) B.add(cyl(.04, .04, 2.1, 5), { m: mul(m, T(s * w * .41, 1.02, d / 2 + 1.95)), color: '#7d6a58' }); }
}
function church(B, x, z) {
  const y = height(x, z) + .5, m = T(x, y, z, -.12), wall = '#f3e4c6';
  B.add(box(8, 13, 14), { m: mul(m, T(0, 2.5, 0)), mat: M.MUR, color: wall });
  const r2 = mul(m, T(0, 9, 0, Math.PI / 2)); B.add(prism(14, 8, 2.2), { m: r2, mat: M.MUR, color: wall });
  for (const s of [-1, 1]) B.add(box(14.8, .22, 4.8), { m: mul(r2, T(0, 1.2, s * 2.1, 0, 1, 1, 1, s * .5)), mat: M.TOIT, color: '#c4633f' });
  B.add(cyl(.95, .95, .3, 18), { m: mul(m, T(0, 7.2, 7, 0, 1, 1, 1, Math.PI / 2)), mat: M.VITRE, color: '#47718f' });
  B.add(box(1.9, 3.2, .3), { m: mul(m, T(0, 1.6, 7.02)), mat: M.BOIS, color: '#7a5240' });
  const t = mul(m, T(-5.6, 0, 3)); B.add(box(4, 24, 4), { m: mul(t, T(0, 6, 0)), mat: M.MUR, color: '#ecd3a2' });
  for (const yy of [11.4, 18]) B.add(box(4.5, .4, 4.5), { m: mul(t, T(0, yy, 0)), mat: M.PIERRE, color: '#e9dcc0' });
  for (let k = 0; k < 4; k++) B.add(box(1.4, 3, .2), { m: mul(t, T(0, 0, 0, k * Math.PI / 2), T(0, 14.8, 2.01)), mat: M.VITRE, color: '#4b5a66' });
  // campanile en fer forgé
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; let q = new THREE.Vector3(Math.cos(a) * 1.4, 18.2, Math.sin(a) * 1.4); for (const [r, h] of [[1.4, 19.6], [1.05, 20.7], [.1, 21.6]]) { const e = new THREE.Vector3(Math.cos(a) * r, h, Math.sin(a) * r), [g, mm] = between(q, e, .07, .07, 5); B.add(g, { m: mul(t, mm), color: '#4a4440', id: 11 }); q = e; } }
  B.add(cyl(.45, .75, .9, 12), { m: mul(t, T(0, 19.4, 0)), color: '#b98a4a' });
}
// ── arbres ────────────────────────────────────────────────────────
function pine(B, x, z, s, y = height(x, z)) {
  const lean = R(-.22, .22), a0 = R(0, 6.28), top = new THREE.Vector3(x + Math.cos(a0) * lean * 6 * s, y + R(5.4, 7.2) * s, z + Math.sin(a0) * lean * 6 * s), base = new THREE.Vector3(x, y - .5, z);
  const mid = base.clone().lerp(top, .5).add(new THREE.Vector3(R(-.4, .4) * s, 0, R(-.4, .4) * s)), id = newId(), tc = pick(['#9a6a52', '#a8745a', '#8d6350']);
  let [g, m] = between(base, mid, .34 * s, .26 * s); B.add(g, { m, mat: M.BOIS, color: tc, id }); [g, m] = between(mid, top, .26 * s, .17 * s); B.add(g, { m, mat: M.BOIS, color: tc, id });
  const n = 5 + Math.floor(rnd() * 3), gc = pick(['#5c8a55', '#6c955a', '#4f7d57', '#75995a']);
  for (let i = 0; i < n; i++) { const a = i / n * 6.28 + R(-.3, .3), r = i ? R(1.3, 2.4) * s : 0, c = new THREE.Vector3(top.x + Math.cos(a) * r, top.y + R(.1, .7) * s + (i ? 0 : .8 * s), top.z + Math.sin(a) * r);
    [g, m] = between(mid.clone().lerp(top, .7), c, .11 * s, .05 * s, 5); B.add(g, { m, mat: M.BOIS, color: tc, id });
    const k = R(1.4, 1.95) * s; B.add(pick(BLOB), { m: T(c.x, c.y + .2 * s, c.z, R(0, 6), k * 1.12, k * .52, k * 1.12), mat: M.FEUILLE, color: gc, sway: .05 }); }
}
const cypress = (B, x, z, s) => { const y = height(x, z); B.add(pick(BLOB), { m: T(x, y + 3.6 * s, z, R(0, 6), .85 * s, 4 * s, .85 * s), mat: M.FEUILLE, color: pick(['#3f6b4c', '#47704a']), sway: .04 }); };
const bush = (B, x, z, s, c) => B.add(pick(BLOBL), { m: T(x, height(x, z) + s * .3, z, R(0, 6), s, s * .75, s), mat: M.FEUILLE, color: c || pick(['#7d9a58', '#8ea35f', '#5f8a56', '#9c9a5c', '#a88cb5']), sway: .02 });
const rock = (B, x, y, z, s, c) => B.add(pick(ROCK), { m: T(x, y, z, R(0, 6), s * R(.8, 1.4), s * R(.6, 1.1), s * R(.8, 1.3), R(-.3, .3)), mat: M.ROCHE, color: c || pick(['#ece4d4', '#e2d8c6', '#d9d1c4']) });

// ── bateaux ───────────────────────────────────────────────────────
export function pointu(B, m, o = {}) {
  const L = 3.1, NS = 14, NR = 6, hull = [], band = [], ins = [], col = o.color || '#f4efe4', st = o.stripe || '#3f7fa3';
  const wd = t => 1.12 * Math.pow(1 - Math.abs(t) ** 2.6, .6), sheer = t => .62 + .42 * t * t, keel = t => -.55 + .5 * Math.abs(t) ** 5;
  for (let i = 0; i <= NS; i++) { const t = lerp(-.999, .999, i / NS), w = wd(t), s = sheer(t), k = keel(t), a = [], b = [];
    for (let j = -NR; j <= NR; j++) { const q = j / NR, y = lerp(k, s, Math.abs(q) ** 1.7), ww = w * Math.sin(Math.abs(q) * 1.45) ** .75 * Math.sign(q); a.push([ww, y, t * L]); }
    hull.push(a); const e = w * .995;
    band.push([[-e - .05, s - .2, t * L * 1.004], [-e - .07, s + .03, t * L * 1.01], [-e + .14, s + .05, t * L * .985], [0, s - .12, t * L * .95], [e - .14, s + .05, t * L * .985], [e + .07, s + .03, t * L * 1.01], [e + .05, s - .2, t * L * 1.004]]);
  }
  const id = newId(); B.add(loft(hull, false), { m, color: col, id });
  const bid = newId(); B.add(loft(band.map(r => r.slice(0, 3)), false), { m, color: st, id: bid }); B.add(loft(band.map(r => r.slice(4)), false), { m, color: st, id: bid });
  B.add(loft(band.map(r => r.slice(2, 5)), false), { m, mat: M.BOIS, color: '#d3a878' });
  B.add(box(.12, .8, .16), { m: mul(m, T(0, 1.2, L * .99)), color: st }); B.add(box(.09, 1.3, .3), { m: mul(m, T(0, .4, -L * 1.03)), mat: M.BOIS, color: '#a5764f' });
  for (const z of [-1.5, .1, 1.5]) B.add(box(1.9 * wd(z / L), .08, .34), { m: mul(m, T(0, .72, z)), mat: M.BOIS, color: '#b88455' });
  if (o.cabin) { B.add(box(1.25, .95, 1.4), { m: mul(m, T(0, 1.15, -.4)), color: '#f3ead8' }); B.add(box(1.5, .1, 1.7), { m: mul(m, T(0, 1.67, -.4)), color: st }); B.add(box(.9, .4, .06), { m: mul(m, T(0, 1.3, .31)), mat: M.VITRE, color: '#4b5a66' }); }
  if (o.sail) {
    B.add(cyl(.05, .08, 4.4, 7), { m: mul(m, T(0, 2.5, .6)), mat: M.BOIS, color: '#a5764f' });
    const A = new THREE.Vector3(.12, 1.35, 3.3), C = new THREE.Vector3(.12, 7.2, -2.1), D = new THREE.Vector3(.1, 1.45, -2.8); const [g, mm] = between(A, C, .06, .035, 6); B.add(g, { m: mul(m, mm), mat: M.BOIS, color: '#a5764f' });
    const N = 9, rg = []; for (let i = 0; i <= N; i++) { const r = [], u = i / N; for (let j = 0; j <= N; j++) { const v = j / N, p = A.clone().lerp(C, u).lerp(A.clone().lerp(D, u), v), b = Math.sin(v * 3.14) * u * .75 + u * v * .3; r.push([p.x + b, p.y, p.z]); } rg.push(r); }
    B.add(loft(rg, false), { m, mat: M.TOILE, color: o.sail });
  }
  if (o.sailor) { const c = mul(m, T(0, .78, -1.75)); B.add(pick(BLOB), { m: mul(c, T(0, .42, 0, 0, .27, .42, .22)), color: '#3d6f94' }); B.add(sph(.17), { m: mul(c, T(0, .98, 0)), color: '#d9a07a' }); B.add(cyl(.12, .3, .16, 14), { m: mul(c, T(0, 1.13, 0)), color: '#ecd38c' });
    for (const s of [-1, 1]) { let [g, q] = between(new THREE.Vector3(s * .24, .65, 0), new THREE.Vector3(s * .22, .3, .42), .075, .06, 6); B.add(g, { m: mul(c, q), color: '#d9a07a' }); [g, q] = between(new THREE.Vector3(s * .13, .08, 0), new THREE.Vector3(s * .16, .02, .65), .11, .08, 6); B.add(g, { m: mul(c, q), color: '#e6dcc6' }); } }
}
function fishGeo(col, fin, k) {
  const B = new Build(), rg = []; for (let i = 0; i <= 9; i++) { const t = i / 9, r = Math.sin(Math.PI * Math.pow(t, .72)) ** .8 + .06, a = []; for (let j = 0; j < 10; j++) { const q = j / 10 * 6.283; a.push([Math.cos(q) * r * .1, Math.sin(q) * r * .21 * k, .5 - t]); } rg.push(a); }
  const sw = (x, y, z) => -1 - (0.5 - z); B.add(loft(rg), { mat: M.BETE, color: col, id: 1910, sway: sw });
  B.add(tris([0, 0, -.42, 0, .24 * k, -.72, 0, .02, -.6, 0, 0, -.42, 0, .02, -.6, 0, -.24 * k, -.72, 0, .16 * k, .15, 0, .33 * k, -.12, 0, .1 * k, -.28]), { mat: M.BETE, color: fin, id: 1911, sway: sw });
  return B.geometry();
}
function diverGeo() {
  const B = new Build(), s = '#46708c', id = newId(), V = (x, y, z) => new THREE.Vector3(x, y, z), limb = (a, b, r0, r1, c = s, i = id) => { const [g, m] = between(a, b, r0, r1, 9); B.add(g, { m, color: c, id: i }); B.add(sph(r1 * 1.02, 9, 7), { m: T(b.x, b.y, b.z), color: c, id: i }); };
  B.add(pick(BLOB), { m: T(0, 0, 0, 0, .25, .2, .44), color: s, id }); B.add(sph(.145), { m: T(0, .1, .62), color: '#2f4a60', id: id + .5 }); B.add(box(.2, .11, .1), { m: T(0, .1, .69), mat: M.VITRE, color: '#e7b64f' });
  for (const k of [-1, 1]) { limb(V(k * .17, .02, .3), V(k * .1, .06, .82), .06, .045); limb(V(k * .1, .06, .82), V(k * .03, .08, 1.18), .045, .035);
    limb(V(k * .09, 0, -.35), V(k * .11, -.03 * k, -.85), .095, .065); limb(V(k * .11, -.03 * k, -.85), V(k * .11, .05 * k, -1.3), .062, .045);
    B.add(box(.24, .04, .95), { m: T(k * .13, .05 * k + .02, -1.82, 0, 1, 1, 1, k * .16), color: '#e2683c', sway: (x, y, z) => -4 - (.5 - z) * .3 }); }
  return B.geometry();
}
function gullGeo() { const B = new Build(); B.add(sph(1, 10, 8), { m: T(0, 0, 0, 0, .13, .12, .36), color: '#fbf8f0', id: 1915 }); for (const s of [-1, 1]) { B.add(tris([0, .03, .16, s * .75, .16, .06, 0, .03, -.14, s * .75, .16, .06, s * 1.3, .06, -.14, s * .6, .12, -.12]), { color: '#dfe4e6', id: 1916, sway: x => -8 - Math.abs(x) }); } return B.geometry(); }

export const LAMPES = [-7, 5, 17, 29, 40];
// ── monde ─────────────────────────────────────────────────────────
export function buildScene(material) {
  const scene = new THREE.Scene(), B = new Build();
  // terrain
  const NX = 320, NZ = 270, x0 = -165, z0 = -140, tp = [], tn = [], ix = [];
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const x = x0 + i * 1.03, z = z0 + j, y = height(x, z), e = .6; tp.push(x, y, z); _v.set(height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e)).normalize(); tn.push(_v.x, _v.y, _v.z); }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1; ix.push(a, c, b, b, c, c + 1); }
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tg.setAttribute('normal', new THREE.Float32BufferAttribute(tn, 3)); tg.setIndex(ix);
  B.add(tg, { mat: M.SOL, color: '#d8c89a', id: 1 });
  // village : rangées de maisons sur la pente, derrière le quai
  const QY = 1.5;
  B.add(box(60, 5, 13), { m: T(16, QY - 2.5, -9.5), mat: M.PIERRE, color: '#e6d8bd' }); B.add(box(60.4, .3, .7), { m: T(16, QY + .02, -3.2), mat: M.PIERRE, color: '#f1e8d4' });
  B.add(box(5, 5, 34), { m: T(43.5, QY - 2.4, 12), mat: M.PIERRE, color: '#ddd0b6' }); B.add(box(26, 5, 5), { m: T(33, QY - 2.4, 27), mat: M.PIERRE, color: '#ddd0b6' });
  B.add(cyl(.75, .95, 4.4, 14), { m: T(22, QY + 2.2, 27), color: '#f3ede0' }); B.add(cyl(.8, .8, 1.1, 14), { m: T(22, QY + 4.4, 27), mat: M.LAMPE, color: '#d8463a' }); B.add(cyl(.1, 1, .7, 14), { m: T(22, QY + 5.3, 27), color: '#d8463a' });
  let x = -11; const aw = ['#d9583f', null, '#3f7fa3', null, null, '#e2ae48'];
  for (let k = 0; x < 42; k++) { const w = R(6, 8.4); house(B, x + w / 2, -18.4, w - .05, 7.5, R(6.4, 10.2), 0, { y: QY, awning: aw[k % 6] }); x += w; }
  for (let r = 1; r < 6; r++) { let xx = -27 + r * 2 + R(-2, 2); while (xx < 45 - r * 3) { const w = R(5.4, 8), z = -19 - r * 10 + R(-1.6, 1.6); if (!(Math.abs(xx + w / 2 - 6) < 10 && r === 4) && !(Math.abs(xx + w / 2 - 6) < 8 && r === 5) && rnd() < .88) house(B, xx + w / 2, z, w - .3, R(6, 7.5), R(5, 8.4), R(-.14, .14)); xx += w + (rnd() < .25 ? R(1.5, 4) : .4); } }
  church(B, 7, -62);
  // phare du cap est
  { const lx = 84, lz = 24, y = height(lx, lz), m = T(lx, y, lz); B.add(cyl(1.5, 2.2, 15, 18), { m: mul(m, T(0, 6.5, 0)), color: '#f6f0e2' }); B.add(cyl(2.1, 1.7, .6, 18), { m: mul(m, T(0, 14.2, 0)), mat: M.PIERRE, color: '#e9dfca' }); B.add(cyl(1.1, 1.1, 1.8, 12), { m: mul(m, T(0, 15.4, 0)), mat: M.LAMPE, color: '#f3d98c' }); B.add(new THREE.SphereGeometry(1.35, 14, 7, 0, 6.29, 0, 1.57), { m: mul(m, T(0, 16.3, 0)), color: '#c9523a' }); house(B, lx - 5, lz - 3, 7, 5, 3.4, .3, { wall: '#f6f0e2' }); }
  // végétation
  let n = 0; for (let k = 0; k < 4000 && n < 88; k++) { const X = R(-125, 125), Z = R(-115, 48), y = height(X, Z), cape = Math.abs(X) > 47; if (y < 5 || Math.abs(height(X + 1, Z) - y) > .75 || Math.abs(height(X, Z + 1) - y) > .75) continue; if (!cape && Z > -76) continue; if (Math.hypot(X - 82, Z - 22) < 11) continue; pine(B, X, Z, R(.85, 1.35)); n++; }
  for (const [a, b, s] of [[-17, -27, 1], [-20, -38, 1.1], [-3, -54, 1.2], [15, -52, 1.1], [18, -54, 1.3], [40, -60, 1.2], [-24, -62, 1.2]]) cypress(B, a, b, s);
  for (const [a, b] of [[-22, -20], [-30, -24], [-37, -19], [47, -24]]) pine(B, a, b, 1.05);
  n = 0; for (let k = 0; k < 6000 && n < 520; k++) { const X = R(-130, 130), Z = R(-120, 55), y = height(X, Z); if (y < 2.6 || Math.abs(height(X + 1, Z) - y) > 1.1) continue; if (X > -30 && X < 46 && Z > -76 && rnd() < .85) continue; bush(B, X, Z, R(.5, 1.5)); n++; }
  // rochers au pied des falaises et au fond
  for (let k = 0; k < 230; k++) { const X = pick([R(-125, -44), R(48, 125), R(-125, -44)]), Z = coastZ(X) + R(-1, 7), y = height(X, Z); rock(B, X, y + .2, Z, R(.6, 2.3)); }
  for (let k = 0; k < 120; k++) { const X = R(-62, 30), Z = R(12, 66), y = height(X, Z); if (y > -3) continue; if (Math.hypot(X + 18, Z - 41) < 11) continue; rock(B, X, y, Z, rnd() < .1 ? R(1.6, 2.4) : R(.3, 1), pick(['#b9ad97', '#a89f92', '#c4b59a'])); }
  // îles au loin
  for (const [a, d, w, h, c] of [[-.75, 620, 210, 58, '#a9b8c4'], [-.25, 840, 260, 72, '#b4c2cd'], [.42, 700, 190, 44, '#a9b8c4'], [2.4, 760, 300, 66, '#b4c2cd'], [3.4, 900, 380, 80, '#b4c2cd'], [1.5, 820, 200, 50, '#b0bfca']]) {
    const rg = [], N = 30, cx = Math.sin(a) * d, cz = Math.cos(a) * d, tx = Math.cos(a), tz = -Math.sin(a);
    for (let i = 0; i <= N; i++) { const t = i / N * 2 - 1, hh = h * (1 - Math.abs(t) ** 1.8) * (.45 + .9 * fbm(t * 3.2 + d, a * 9)) + .2; rg.push([[cx + tx * t * w - Math.sin(a) * 30, -2, cz + tz * t * w - Math.cos(a) * 30], [cx + tx * t * w, hh * .55, cz + tz * t * w], [cx + tx * t * w + Math.sin(a) * 40, hh, cz + tz * t * w + Math.cos(a) * 40]]); }
    B.add(loft(rg, false), { mat: M.LOIN, color: c }); }
  // sous l'eau : posidonie en touffes, gorgones, amphores, ancre
  const blade = (h, b) => { const w = .06, p = []; let q = [0, 0]; for (let s = 1; s <= 3; s++) { const u = s / 3, e = [b * u * u * h, h * u], ww = w * (1 - u * .6), w0 = w * (1 - (s - 1) / 3 * .6); p.push(-w0, q[1], q[0], w0, q[1], q[0], ww, e[1], e[0], -w0, q[1], q[0], ww, e[1], e[0], -ww, e[1], e[0]); q = e; } return tris(p); };
  const BL = [...Array(10)].map(() => blade(R(.6, 1.15), R(-.5, .6))); let gid = 0;
  for (let k = 0, c = 0; k < 16000 && c < 1900; k++) { const X = R(-62, 8), Z = R(14, 58), y = height(X, Z); if (y > -3.2 || fbm(X * .09 + 3, Z * .09) < .47) continue; c++; if (c % 9 === 1) gid = newId(); const cc = pick(['#5f8f4e', '#6f9c4d', '#4f8255', '#86a452']); for (let q = 0; q < 6; q++) B.add(pick(BL), { m: T(X + R(-.35, .35), y - .05, Z + R(-.35, .35), R(0, 6.28), 1.35, R(.8, 1.4), 1), mat: M.POSID, color: cc, id: gid, sway: (a, b) => b * .22 }); }
  const gorg = (p, d, l, r, k, id, c) => { const e = p.clone().addScaledVector(d, l), [g, m] = between(p, e, r, r * .75, 5); B.add(g, { m, mat: M.PLAIN, color: c, id, sway: .03 }); if (k > 0) for (const s of [-1, 1]) { const q = d.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), s * R(.25, .6)); gorg(e, q, l * R(.7, .9), r * .75, k - 1, id, c); } };
  for (const [X, Z] of [[-35, 25], [-33, 28], [-39, 30], [-24, 26], [-27, 33], [-41, 24], [-37, 40], [-31, 21], [-36, 34]]) { const y = height(X, Z), s = R(1.4, 2.3); rock(B, X, y + .2, Z, s, '#9d948a'); rock(B, X + s * .9, y, Z + .6, s * .6, '#aaa094'); for (let q = 0; q < 3; q++) gorg(new THREE.Vector3(X + R(-.8, .8), y + s * .55, Z + R(-.2, .8)), new THREE.Vector3(R(-.3, .3), 1, 0).normalize(), R(.4, .6), .06, 4, newId(), pick(['#c8443f', '#d8663f', '#b23a57'])); }
  const am = new THREE.LatheGeometry([[.02, 0], [.12, .1], [.3, .5], [.36, .9], [.3, 1.2], [.13, 1.38], [.12, 1.65], [.17, 1.72]].map(p => new THREE.Vector2(...p)), 14);
  for (const [X, Z, r, a] of [[-25, 36, 1.35, .4], [-23.8, 36.6, 1.5, 2.2], [-26.4, 35.2, .35, 1], [-24.6, 34.9, 1.3, 4]]) { const id = newId(), m = T(X, height(X, Z) + .28, Z, a, 1.1, 1.1, 1.1, r); B.add(am, { m, color: '#d08a5c', id }); for (const s of [-1, 1]) B.add(new THREE.TorusGeometry(.17, .035, 6, 10, 3.6), { m: mul(m, T(s * .2, 1.38, 0, 0, 1, 1, 1, 0, s > 0 ? -1.8 : 1.35)), color: '#d08a5c', id }); }
  for (let k = 0; k < 26; k++) { const X = R(-40, -10), Z = R(24, 48), y = height(X, Z), id = newId(); if (k % 2) for (let q = 0; q < 5; q++) B.add(sph(1, 7, 5), { m: mul(T(X, y + .06, Z, q * 1.2566), T(0, 0, .17, 0, .06, .05, .2)), color: '#e2683c', id }); else B.add(pick(BLOBL), { m: T(X, y + .1, Z, 0, .16), color: '#43304f', id }); }
  // barques au mouillage (fixes)
  const moor = [[-18, 27, .7, '#e7b64f', '#c9523a', 1]], cols = [['#f4efe4', '#3f7fa3'], ['#5f9fb5', '#f0e4c6'], ['#f1d27a', '#b8472f'], ['#d8664a', '#f4efe4'], ['#f4efe4', '#5c8a6a'], ['#8fc0c4', '#2f5f80']];
  for (let k = 0; k < 7; k++) moor.push([-8 + k * 6.3 + R(-.6, .6), .8 + R(-.4, .6), R(-.12, .12), ...cols[k % 6], k % 3 === 0]);
  moor.push([33, 21, 1.5, ...cols[2], 1], [36, 14, 1.7, ...cols[1], 0]);
  for (const [X, Z, r, c, s, cab] of moor) pointu(B, T(X, 0, Z, r), { color: c, stripe: s, cabin: cab });
  const [rg, rm] = between(new THREE.Vector3(-18, .5, 30), new THREE.Vector3(-20, height(-20, 37), 37), .03, .03, 5); B.add(rg, { m: rm, color: '#e5dcc4' });
  // quai : casiers, filets, bornes
  for (let k = 0; k < 16; k++) { const X = R(-10, 40), g = rnd(); if (g < .4) B.add(box(.9, .6, .7), { m: T(X, QY + .3, R(-6, -4.5), R(0, 1)), mat: M.BOIS, color: '#b88455' }); else if (g < .7) B.add(cyl(.22, .28, .7, 10), { m: T(X, QY + .35, -3.7), color: '#5a5a58' }); else B.add(pick(BLOBL), { m: T(X, QY + .15, R(-7, -5), 0, .9, .4, .7), mat: M.FEUILLE, color: pick(['#d98d55', '#6fa7a8']) }); }

  for (const X of LAMPES) { B.add(cyl(.07, .11, 4.2, 8), { m: T(X, QY + 2.1, -4.4), color: '#3f4a4c' }); B.add(cyl(.26, .15, .5, 8), { m: T(X, QY + 4.4, -4.4), mat: M.LAMPE, color: '#f3e6c0' }); B.add(cyl(.05, .34, .2, 8), { m: T(X, QY + 4.75, -4.4), color: '#3f4a4c' }); }

  const stat = new THREE.Mesh(B.geometry(), material); stat.frustumCulled = false; scene.add(stat);
  const b2 = new Build(); pointu(b2, new THREE.Matrix4(), { color: '#f6f1e6', stripe: '#c9523a', sail: '#f3e3bf', sailor: 1 });
  const boat = new THREE.Mesh(b2.geometry(), material); boat.frustumCulled = false; scene.add(boat);
  const diver = new THREE.Mesh(diverGeo(), material); diver.frustumCulled = false; scene.add(diver);
  const inst = (g, n) => { const m = new THREE.InstancedMesh(g, material, n); m.frustumCulled = false; scene.add(m); return m; };
  const schools = [{ mesh: inst(fishGeo('#e9c65a', '#c98d3a', 1.15), 60), c: [-26, -4.6, 33], r: 3.6, s: .5 }, { mesh: inst(fishGeo('#5d6f9a', '#3d4870', 1.3), 90), c: [-27, -1.9, 26], r: 6, s: .42 }, { mesh: inst(fishGeo('#c9d6da', '#8fa3ad', .9), 70), c: [-34, -3.1, 34], r: 7, s: .6 }];
  for (const S of schools) S.f = [...Array(S.mesh.count)].map(() => [R(0, 6.28), R(.35, 1), R(-1, 1), R(.8, 1.25)]);
  const gulls = inst(gullGeo(), 9), G = [...Array(9)].map(() => [R(0, 6.28), R(14, 40), R(13, 26), R(.1, .2)]);

  // bateau : une boucle au large ; plongeur : aller-retour au-dessus de l'herbier
  const eu = new THREE.Euler(), q = new THREE.Quaternion(), one = new THREE.Vector3(), mm = new THREE.Matrix4(), pos = new THREE.Vector3();
  function update(t, wave) {
    const a = t * .055 + 2.3, bx = 8 + Math.cos(a) * 30, bz = 72 + Math.sin(a) * 26, dx = -Math.sin(a) * 30, dz = Math.cos(a) * 26, l = Math.hypot(dx, dz), ry = Math.atan2(dx, dz);
    const f = wave(bx + dx / l * 2, bz + dz / l * 2, t), k = wave(bx - dx / l * 2, bz - dz / l * 2, t), sx = wave(bx + dz / l, bz - dx / l, t) - wave(bx - dz / l, bz + dx / l, t);
    boat.position.set(bx, (f + k) / 2 + .05, bz); boat.rotation.set(-Math.atan2(f - k, 4), ry, sx * .35 - .13, 'YXZ'); boat.userData.dir = [dx / l, dz / l];
    const s = t * .12, X = -24 + Math.sin(s) * 3.2, Z = 34.5 + Math.cos(s) * 2; diver.position.set(X, -3.5 + Math.sin(t * .4) * .5, Z); diver.rotation.set(Math.cos(t * .4) * -.12, Math.atan2(Math.cos(s) * 3.2, -Math.sin(s) * 2), .12, 'YXZ'); diver.scale.setScalar(1.3);
    for (const S of schools) { S.f.forEach(([p, r, y, k], i) => { const a = p + t * .16 / r * (S.s > .4 ? 1 : -1), w = S.s > .4 ? 1 : -1; pos.set(S.c[0] + Math.cos(a) * S.r * r, S.c[1] + y * 1.5 + Math.sin(t * .7 + p * 3) * .2, S.c[2] + Math.sin(a) * S.r * r); eu.set(0, Math.atan2(-Math.sin(a) * w, Math.cos(a) * w), 0); mm.compose(pos, q.setFromEuler(eu), one.setScalar(S.s * k)); S.mesh.setMatrixAt(i, mm); }); S.mesh.instanceMatrix.needsUpdate = true; }
    G.forEach(([p, r, h, v], i) => { const a = p + t * v; pos.set(14 + Math.cos(a) * r, h + Math.sin(t * .5 + p) * 1.2, 22 + Math.sin(a) * r); eu.set(0, Math.atan2(-Math.sin(a), Math.cos(a)), -.25, 'YXZ'); mm.compose(pos, q.setFromEuler(eu), one.setScalar(1.1)); gulls.setMatrixAt(i, mm); }); gulls.instanceMatrix.needsUpdate = true;
    boat.updateMatrixWorld(); diver.updateMatrixWorld();
  }
  return { scene, stat, boat, diver, update };
}

// carte du relief : hauteur + distance à la côte (pour l'écume et les traits parallèles au rivage)
export function coastMap() {
  const N = 384, S = 400, d = new Float32Array(N * N * 4), D = new Float32Array(N * N).fill(1e9), H = new Float32Array(N * N), c = S / N;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = height((i + .5) * c - S / 2, (j + .5) * c - S / 2);
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const h = H[j * N + i]; for (const o of [1, N, -1, -N]) { const q = H[j * N + i + o]; if (h * q < 0) D[j * N + i] = Math.min(D[j * N + i], Math.abs(h) / Math.abs(h - q)); } }
  const rel = (k, o, w) => { if (D[k + o] + w < D[k]) D[k] = D[k + o] + w; };
  for (let r = 0; r < 2; r++) { for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; rel(k, -1, 1); rel(k, -N, 1); rel(k, -N - 1, 1.41); rel(k, -N + 1, 1.41); } for (let j = N - 2; j > 0; j--) for (let i = N - 2; i > 0; i--) { const k = j * N + i; rel(k, 1, 1); rel(k, N, 1); rel(k, N + 1, 1.41); rel(k, N - 1, 1.41); } }
  for (let k = 0; k < N * N; k++) { d[k * 4] = H[k]; d[k * 4 + 1] = Math.min(D[k] * c, 200) * (H[k] > 0 ? -1 : 1); d[k * 4 + 3] = 1; }
  for (let i = 0; i < N; i++) for (const k of [i, (N - 1) * N + i, i * N, i * N + N - 1]) d[k * 4 + 1] = 150;
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
// bruit répétable : R, G nuages doux · B grain fin · A blanc
export function noiseTex() {
  const N = 512, d = new Uint8Array(N * N * 4), G = (s, f) => { const g = new Float32Array(f * f); for (let i = 0; i < f * f; i++) g[i] = rnd(); return (x, y) => { x = x / N * f; y = y / N * f; const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const q = (a, b) => g[(a % f) + (b % f) * f]; return lerp(lerp(q(i, j), q(i + 1, j), u), lerp(q(i, j + 1), q(i + 1, j + 1), u), v); }; };
  const a = [8, 16, 32, 64, 128].map(f => G(0, f)), b = [8, 16, 32, 64, 128].map(f => G(1, f)), c = [128, 256].map(f => G(2, f)), W = [.42, .26, .16, .1, .06];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = (y * N + x) * 4; let r = 0, g = 0; for (let i = 0; i < 5; i++) { r += a[i](x, y) * W[i]; g += b[i](x, y) * W[i]; } d[k] = clamp((r - .5) * 1.7 + .5) * 255; d[k + 1] = clamp((g - .5) * 1.7 + .5) * 255; d[k + 2] = (c[0](x, y) * .5 + c[1](x, y) * .5) * 255; d[k + 3] = rnd() * 255; }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
