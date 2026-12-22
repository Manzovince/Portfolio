// L'archipel du gabian : onze îles, leurs maisons, leurs arbres et leurs bateaux.
// Tout partage un seul format de sommet : couleur, numéro d'objet (pour les contours), matière (pour les traits de détail).
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RESERVES, TOITS, FUMEES, JETS, ILOTS, baleineGeo, SERRE, papillonGeo, CHUTES, meuble, mobiles, dauphinGeo } from './lieux.js?v=2';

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
// onze îles posées sur un fond à −20 m ; teinte = couleur de la roche
export const ILES = [
  { nom: 'La Calanque', sous: 'le village et son port', x: 0, z: -70, r: 150, teinte: [1, 1, 1], foyers: [[5, -5], [80, 20]] },
  { nom: 'Les Salins', sous: 'eau rose et sel blanc', x: 390, z: 80, r: 98, teinte: [1.02, .96, .84] },
  { nom: 'Les Blanches', sous: 'chaux vive et coupoles bleues', x: -385, z: 100, r: 92, teinte: [.66, .50, .46] },
  { nom: 'Les Arches', sous: 'le vieux temple et les ponts de pierre', x: -165, z: 375, r: 82, teinte: [1.03, .98, .88] },
  { nom: "L'Île aux Oiseaux", sous: 'granit rose et grand phare', x: 200, z: 385, r: 78, teinte: [1.0, .74, .62] },
  { nom: 'Le Volcan endormi', sous: 'sable noir et lac de cratère', x: 350, z: -232, r: 112, teinte: [.47, .40, .41] },
  { nom: "L'Île-Jardin", sous: 'villa oubliée et labyrinthe de buis', x: -350, z: -215, r: 112, teinte: [.93, 1.02, .82] },
  { nom: "L'Île du Nord", sous: 'neige, fjord et maisons rouges', x: 20, z: -440, r: 105, teinte: [.80, .86, 1.30] },
  { nom: "La Ville sur l'eau", sous: 'canaux, ponts et masques', x: 20, z: 565, r: 62, teinte: [1, .96, .88] },
  { nom: 'La Jungle engloutie', sous: 'cascades, lianes et temple noyé', x: -415, z: 405, r: 106, teinte: [.72, 1.14, .62] },
  { nom: 'Le Cimetière de bateaux', sous: 'brume, rouille et bancs de sable', x: 425, z: 400, r: 92, teinte: [.80, .82, .86] },
];
// le fjord : son axe, sa demi-largeur, et la distance à ses berges
export const fjordX = z => 7 * Math.sin(z * .035), fjordL = z => 8 + 10 * smooth(-10, 90, z), berge = (x, z) => z > -22 ? Math.abs(x - fjordX(z)) - fjordL(z) : Math.hypot(x - fjordX(-22), z + 22) - 8;
// la jungle : un lagon au creux de l'île (< 0 = dans l'eau), relié à la mer par un bras sinueux
export const brasX = z => 9 * Math.sin(z * .045), lagon = (x, z) => { const l = (Math.hypot(x / 42, (z - 6) / 30) - 1) * 33 + (vn(x * .13 + 40, z * .13) - .5) * 5; return z > 6 ? Math.min(l, Math.abs(x - brasX(z)) - 6.5) : l; };
function petite(k, x, z) {
  const I = ILES[k], dx = x - I.x, dz = z - I.z, r = Math.hypot(dx, dz); if (r > I.r * 1.25 + 130) return -20;
  const cx = dx / (r + .01), cz = dz / (r + .01); if (k === 8) return -20 + 17.4 * smooth(100, 66, r) + (vn(x * .1, z * .1) - .5) * .5 * smooth(100, 66, r);
  let d = I.r * (.80 + .42 * fbm(cx * 1.4 + k * 7 + 3, cz * 1.4 + 5)) - r + (vn(x * .16, z * .16) - .5) * 5; const fj = k === 7 ? berge(dx, dz) + (vn(x * .2, z * .2) - .5) * 2 : 0; if (k === 7) d = Math.min(d, fj); const n = fbm(x * .05 + k * 5, z * .05), sable = .9 * smooth(0, 6, d);
  if (k === 9 && r < 150) { const l = lagon(dx, dz), y = jungle(dx, dz, d, n, sable, l); return Math.min(y, lerp(y, -2.4, smooth(1.5, -3.5, l) * smooth(150, 125, r))); }
  if (d <= 0) { const e = -d; return -(.25 * smooth(0, 1, e) + 14 * smooth(0, 60, e) + 5.8 * smooth(40, 120, e)) + (n - .5) * 2 * smooth(4, 20, e) * smooth(110, 60, e); }
  if (k === 1) { const plat = smooth(52, 44, Math.abs(dx + 12)) * smooth(43, 35, Math.abs(dz - 4)); return lerp(sable + .5 * smooth(6, 16, d) + n * 2.2 * smooth(8, 26, d) + 11 * Math.exp(-((dx - 52) ** 2 + (dz + 40) ** 2) / 420) * smooth(0, 16, d), 1.1, plat * smooth(2, 9, d)); }
  if (k === 2) { const est = smooth(-32, 26, dx), h = lerp(37 * smooth(-1, 12 + 8 * n, d) + n * 4, sable + 34 * smooth(5, 74, d) + n * 3 * smooth(8, 30, d), est), st = 3.2, q = Math.floor(h / st), f = h / st - q; return lerp((q + smooth(.45, 1, f)) * st, h, est * .75); }
  if (k === 10) return bancs(dx, dz, d, n, sable);
  if (k === 3) { const plage = Math.exp(-((dx - 8) ** 2 + (dz - 62) ** 2) / 900), h = 17 * smooth(-.5, 5 + 4 * n, d) * (.7 + .5 * n) + 5 * smooth(20, 50, d), st = 2.4, q = Math.floor(h / st), f = h / st - q; return lerp((q + smooth(.35, 1, f)) * st, sable + d * .06, clamp(plage * 1.5)); }
  if (k === 5) {   // un cône creux : flancs ravinés, crête ébréchée vers le port, parois raides et lac au niveau de la mer
    const Rc = 37 + 9 * (fbm(cx * 1.6 + 20, cz * 1.6 + 9) - .5), crete = 57 + 16 * (fbm(cx * 2.4 + 40, cz * 2.4 + 2) - .5) - 17 * Math.exp((cx * -.67 + cz * .74 - 1) / .07);
    if (r < Rc) { const u = r / Rc; return lerp(-5, 1.4, smooth(.32, .60, u)) + (crete - 1.4) * clamp((u - .64) / .29) ** 1.25 + (n - .5) * 5 * smooth(.66, .8, u) * smooth(.93, .86, u); }
    const t = clamp((r - Rc - 1.6) / (d + r - Rc - 1.6)), rav = Math.abs(fbm(cx * 7 + 3, cz * 7) - .5) * 2; return Math.max(sable, crete * (1 - t) ** 1.55 + sable + (n - .5) * 3 * smooth(4, 20, d) * t - rav * 13 * t * (1 - t) * 2);
  }
  if (k === 6) {   // deux grandes terrasses à l'italienne, falaise derrière la villa
    const plat = (a, b, c, e, m) => smooth(a - m, a, dx) * smooth(b + m, b, dx) * smooth(c - m, c, dz) * smooth(e + m, e, dz) * smooth(2, 8, d); let h = sable + 8 * smooth(5, 28, d) + (n - .4) * 6 * smooth(6, 26, d) + 9 * smooth(-10, -80, dx) * smooth(1, 14, d);
    h = lerp(h, 11, plat(-12, 56, -33, 33, 6)); return lerp(h, 17, plat(-74, -14, -43, 43, 3.4));
  }
  if (k === 7) {   // deux pics, un glacier au nord, une rive habitée à l'est du fjord, trois replats
    const pic = (a, b, h, l) => h * Math.exp(-((Math.hypot(dx - a, dz - b) / l) ** 1.25)), crete = Math.abs(fbm(x * .035 + 11, z * .035) - .5) * 2, ici = (a, b, q, m) => smooth(q + m, q, Math.hypot(dx - a, dz - b));
    let h = sable + 5 * smooth(3, 26, d) + (pic(-46, -22, 80, 36) + pic(42, -34, 62, 32) + 24 * Math.exp(-((dx + 24) ** 2 + (dz + 68) ** 2) / 800)) * smooth(0, 26, d) * (1.12 - crete * .55) + (n - .4) * 6 * smooth(5, 24, d);
    h = lerp(h, 1.9, smooth(24, 17, fj) * smooth(1, 4, d) * smooth(-14, -2, dz) * smooth(82, 70, dz) * (dx > fjordX(dz) ? 1 : 0)); h = lerp(h, 8, ici(-36, 50, 7, 5)); return lerp(h, 15, ici(28, -78, 9, 6));
  }
  return sable + 22 * smooth(6, 58, d) + (n - .4) * 9 * smooth(6, 26, d);
}
// falaise au nord du lagon, plateau et piton derrière, collines basses au sud
function jungle(x, z, d, n, sable, l) {
  if (d <= 0) return -(.25 * smooth(0, 1, -d) + 14 * smooth(0, 60, -d) + 5.8 * smooth(40, 120, -d)) + (n - .5) * 2 * smooth(4, 20, -d) * smooth(110, 60, -d);
  const nord = smooth(-6, -20, z), ru = smooth(3.4, 1.8, Math.abs(x - 2 * Math.sin(z * .13 + 3.6))) * smooth(-66, -58, z), bas = sable + 6 * smooth(6, 24, d) * smooth(1, 14, l) + (n - .4) * 8 * smooth(6, 22, d) * smooth(2, 14, l), haut = 25 + (n - .5) * 7 + 5 * smooth(6, 30, l) + 24 * Math.exp(-((x + 34) ** 2 + (z + 58) ** 2) / 330) + 15 * Math.exp(-((x - 36) ** 2 + (z + 52) ** 2) / 260) - ru * 1.6;
  return lerp(bas, Math.max(bas, haut * smooth(-1, 17 + 8 * n, d)), nord * smooth(-.6, 3, l));
}
// bancs de sable coupés de chenaux, un seul rocher au nord-est ; le cargo est échoué au milieu
export const CARGO = [-20, 2, .42], dansCargo = (x, z) => { const a = x - CARGO[0], b = z - CARGO[1], c = Math.cos(CARGO[2]), s = Math.sin(CARGO[2]); return [a * c - b * s, a * s + b * c]; };
function bancs(x, z, d, n, sable) {
  const ch = Math.abs(vn(x * .03 + 21, z * .03 + 4) - .5) * 2, [a, b] = dansCargo(x, z), q = Math.max(Math.abs(a) - 9, Math.abs(b) - 37), roc = Math.hypot((x - 46) / 17, (z + 36) / 14);
  let h = sable * .9 + 1.7 * smooth(6, 22, d) + (n - .45) * 4.4 * smooth(4, 18, d); h = lerp(Math.min(h, -1.5), h, smooth(.05, .26, ch)); h = lerp(h, .45, smooth(7, 0, q)); const k = 13 * smooth(1.25, .62, roc + (n - .5) * .5), st = 2.4, f = k / st - Math.floor(k / st); return h + (Math.floor(k / st) + smooth(.3, 1, f)) * st;
}
function calanque(x, z) {
  if (Math.abs(x) > 226 || z < -212 || z > 200) return -20;
  const q = Math.hypot(Math.max(Math.abs(x) - 145, 0), Math.max(-z - 128, 0)); if (q <= 0) return relief(x, z);
  return lerp(relief(x, z), -20, smooth(0, 80, q * (.7 + .8 * fbm(x * .04 + 5, z * .04))));
}
// le relief sans ses grottes, puis le sol sur lequel on marche vraiment
export function pleine(x, z) { let h = calanque(x, z); for (let k = 1; k < ILES.length; k++) { const q = petite(k, x, z); if (q > h) h = q; } return h; }
export function height(x, z) { let h = pleine(x, z); for (const g of GROTTES) if (x > g.b[0] && z > g.b[1] && x < g.b[2] && z < g.b[3]) { const d = g.dans(x, z); if (d > 0) h = lerp(h, Math.min(h, g.fond(x, z)), smooth(0, 1.3, d)); } return h; }
// grottes : un couloir de points [x, z, rayon, hauteur] (le premier est dehors), un fond de mer ou un sol sec, une petite rive, parfois un trou au plafond
const grotte = (k, pts, o) => { const I = ILES[k], g = { k, teinte: o.teinte, pts: pts.map(([x, z, r, h]) => [I.x + x, I.z + z, r, h]), sol: o.sol, base: o.sol ?? 0, lampe: [I.x + o.lampe[0], o.lampe[1], I.z + o.lampe[2]], feux: (o.feux || []).map(([x, y, z]) => [I.x + x, y, I.z + z]), ouvert: o.ouvert, large: o.large ?? 1.6 }; if (o.rive) g.rive = [I.x + o.rive[0], I.z + o.rive[1]]; if (o.trou) g.trou = [I.x + o.trou[0], I.z + o.trou[1], o.trou[2]];
  const P = g.pts, m = 3; g.b = [Math.min(...P.map(p => p[0] - p[2])) - m, Math.min(...P.map(p => p[1] - p[2])) - m, Math.max(...P.map(p => p[0] + p[2])) + m, Math.max(...P.map(p => p[1] + p[2])) + m];
  const chaque = (x, z, f) => { for (let i = 0; i < P.length - 1; i++) { const [a, b, r, h] = P[i], [c, e, s, q] = P[i + 1], u = c - a, v = e - b, t = clamp(((x - a) * u + (z - b) * v) / (u * u + v * v)), R = lerp(r, s, t * t); f(R + (vn(x * .45, z * .45) - .5) * 1.6 - Math.hypot(x - a - u * t, z - b - v * t), R, lerp(h, q, t)); } };
  g.dans = (x, z) => { let d = -99; chaque(x, z, q => { if (q > d) d = q; }); return d; }; g.plafond = (x, z) => { let y = -9; chaque(x, z, (d, r, h) => { if (d > 0) y = Math.max(y, g.base - .6 + h * Math.sqrt(clamp(d / (r * .8))) + (vn(x * .6, z * .6) - .5) * .8); }); return y; };
  g.fond = (x, z) => g.sol !== undefined ? g.sol + (vn(x * .4, z * .4) - .5) * .15 : Math.max(-2.7, 1.4 - Math.max(0, Math.hypot(x - g.rive[0], z - g.rive[1]) - g.large) * .5); return g; };
// le volcan se traverse : de la mer (à l'ouest) au lac du cratère, en passant par la forge
const VA = 3.45, polaire = (a, q) => [Math.cos(a) * q, Math.sin(a) * q], bordVolcan = (() => { let q = 150; while (q > 60 && pleine(ILES[5].x + Math.cos(VA) * q, ILES[5].z + Math.sin(VA) * q) < 0) q--; return q; })();
const AN = -Math.PI / 2 - .35, bordNord = (() => { let q = 150; while (q > 60 && pleine(ILES[7].x + Math.cos(AN) * q, ILES[7].z + Math.sin(AN) * q) < 0) q--; return q; })();   // l'entrée de la grotte de glace
export const DRAKKAR = polaire(AN, bordNord - 38);
export const FORGE = polaire(VA + .28, 62);
export const GROTTES = [
  grotte(0, [[-40, 102, 5, 7], [-58, 90, 4, 6.2], [-75, 80, 8.6, 9]], { rive: [-80, 78], lampe: [-79, 2.6, 78] }),
  grotte(2, [[-106, -5, 5.4, 8], [-84, -7, 4.6, 7.6], [-64, -9, 10.5, 13]], { rive: [-57, -10], lampe: [0, -99, 0], teinte: [.84, 1, 1.1] }),
  grotte(3, [[90, 10, 4.6, 6.5], [66, 9, 3.9, 6], [48, 8, 9.4, 10.5]], { rive: [42, 6], lampe: [0, -99, 0], trou: [48, 8, 4.8] }),
  grotte(4, [[-76, -4, 3.4, 4], [-50, -4, 3, 4.4], [-30, -4, 7.4, 7]], { sol: 2.2, lampe: [-29, 4.2, -4] }),
  grotte(5, [[...polaire(VA - .04, bordVolcan + 12), 6, 8.5], [...polaire(VA, 84), 4.8, 7.2], [...polaire(VA + .14, 62), 11.5, 12.5], [...polaire(VA + .02, 42), 4.6, 7.4], [...polaire(VA, 17), 5.5, 9]], { rive: FORGE, large: 4.6, ouvert: 1, lampe: [FORGE[0], 3.4, FORGE[1]], feux: [[...polaire(VA + .05, 78), 3], [...polaire(VA + .05, 46), 3]].map(([x, z, y]) => [x, y, z]) }),
  grotte(7, [[...polaire(AN, bordNord + 12), 6.4, 9], [...polaire(AN - .03, bordNord - 14), 5.4, 8.6], [...DRAKKAR, 12.5, 14]], { rive: polaire(AN + .09, bordNord - 46), large: 2, lampe: [0, -99, 0], teinte: [.8, .9, 1.35] }),
  grotte(9, [[0, -15, 5.6, 9.5], [0, -30, 4.7, 8.6], [0, -48, 10.5, 12.5]], { rive: [0, -54], large: 4.4, lampe: [0, 3.6, -51], feux: [[27, 2.6, 8]] }),   // derrière la cascade ; la seconde lumière est celle du temple
];
const surCargo = (a, y, b) => { const c = Math.cos(CARGO[2]), s = Math.sin(CARGO[2]); return [ILES[10].x + CARGO[0] + a * c + b * s, y, ILES[10].z + CARGO[1] - a * s + b * c]; };
export const LANTERNES = [surCargo(0, 11.6, -25), surCargo(2, 3, -12)];   // la cabine et la cale du cargo : allumées jour et nuit
export const semis = { garde: true }, libreLa = (x, z) => !semis.garde || !(RESERVES.some(([k, a, b, r]) => Math.hypot(ILES[k].x + a - x, ILES[k].z + b - z) < r) || GROTTES.some(g => x > g.b[0] && z > g.b[1] && x < g.b[2] && z < g.b[3] && g.dans(x, z) > -1.6));
function relief(x, z) {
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
  if (!libreLa(x, z)) return; const lean = R(-.22, .22), a0 = R(0, 6.28), top = new THREE.Vector3(x + Math.cos(a0) * lean * 6 * s, y + R(5.4, 7.2) * s, z + Math.sin(a0) * lean * 6 * s), base = new THREE.Vector3(x, y - .5, z);
  const mid = base.clone().lerp(top, .5).add(new THREE.Vector3(R(-.4, .4) * s, 0, R(-.4, .4) * s)), id = newId(), tc = pick(['#9a6a52', '#a8745a', '#8d6350']);
  let [g, m] = between(base, mid, .34 * s, .26 * s); B.add(g, { m, mat: M.BOIS, color: tc, id }); [g, m] = between(mid, top, .26 * s, .17 * s); B.add(g, { m, mat: M.BOIS, color: tc, id });
  const n = 5 + Math.floor(rnd() * 3), gc = pick(['#5c8a55', '#6c955a', '#4f7d57', '#75995a']);
  for (let i = 0; i < n; i++) { const a = i / n * 6.28 + R(-.3, .3), r = i ? R(1.3, 2.4) * s : 0, c = new THREE.Vector3(top.x + Math.cos(a) * r, top.y + R(.1, .7) * s + (i ? 0 : .8 * s), top.z + Math.sin(a) * r);
    [g, m] = between(mid.clone().lerp(top, .7), c, .11 * s, .05 * s, 5); B.add(g, { m, mat: M.BOIS, color: tc, id });
    const k = R(1.4, 1.95) * s; B.add(pick(BLOB), { m: T(c.x, c.y + .2 * s, c.z, R(0, 6), k * 1.12, k * .52, k * 1.12), mat: M.FEUILLE, color: gc, sway: .05 }); }
}
const cypress = (B, x, z, s) => { if (!libreLa(x, z)) return; const y = height(x, z); B.add(pick(BLOB), { m: T(x, y + 3.6 * s, z, R(0, 6), .85 * s, 4 * s, .85 * s), mat: M.FEUILLE, color: pick(['#3f6b4c', '#47704a']), sway: .04 }); };
const bush = (B, x, z, s, c) => libreLa(x, z) && B.add(pick(BLOBL), { m: T(x, height(x, z) + s * .3, z, R(0, 6), s, s * .75, s), mat: M.FEUILLE, color: c || pick(['#7d9a58', '#8ea35f', '#5f8a56', '#9c9a5c', '#a88cb5']), sway: .02 });
const rock = (B, x, y, z, s, c) => libreLa(x, z) && B.add(pick(ROCK), { m: T(x, y, z, R(0, 6), s * R(.8, 1.4), s * R(.6, 1.1), s * R(.8, 1.3), R(-.3, .3)), mat: M.ROCHE, color: c || pick(['#ece4d4', '#e2d8c6', '#d9d1c4']) });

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
function gullGeo() { const B = new Build(); B.add(sph(1, 10, 8), { m: T(0, 0, 0, 0, .13, .12, .36), color: '#fbf8f0', id: 1915 }); for (const s of [-1, 1]) { B.add(tris([0, .03, .16, s * .75, .16, .06, 0, .03, -.14, s * .75, .16, .06, s * 1.3, .06, -.14, s * .6, .12, -.12]), { color: '#dfe4e6', id: 1916, sway: x => -8 - Math.abs(x) }); } return B.geometry(); }

// le gabian qu'on incarne. L'avant est vers +z ; chaque aile a un bras et une main, chaque patte une cuisse et un tarse.
function gabianObj(material) {
  const G = new THREE.Group(), blanc = '#fbf8f0', gris = '#a4b3bf', noir = '#33383f', jaune = '#f2b632', rose = '#e79a80', part = (f, p = G) => { const b = new Build(); f(b); const m = new THREE.Mesh(b.geometry(), material); m.frustumCulled = false; p.add(m); return m; };
  const NS = 18, anneau = ([z, y, rx, ry], k = 1, a = 0, b = 6.28319, n = NS) => [...Array(n)].map((_, j) => { const q = a + (b - a) * j / (b - a > 6.2 ? n : n - 1); return [Math.cos(q) * rx * k, y + Math.sin(q) * ry * k, z]; });
  const tube = (B, l, o) => B.add(loft(l.map(r => anneau(r))), o);
  const corps = [[-.37, .022, .010, .008], [-.31, .022, .042, .030], [-.21, .013, .078, .064], [-.09, 0, .106, .094], [.03, -.008, .117, .107], [.13, -.005, .110, .103], [.22, .012, .089, .090], [.30, .034, .069, .071], [.36, .046, .056, .060], [.40, .050, .034, .040]];
  G.corps = part(B => { tube(B, [...corps.slice(0, 7), [.275, .018, .062, .066], [.31, .022, .034, .038], [.325, .024, .006, .008]], { color: blanc, id: 1920 }); B.add(loft(corps.slice(1, 7).map((r, k) => anneau(r, k === 0 || k === 5 ? 1.0 : 1.045, .32 + (k === 0 || k === 5 ? .5 : 0), 2.82 - (k === 0 || k === 5 ? .5 : 0), 11)), false), { color: gris, id: 1922 }); });
  G.nuque = part(B => tube(B, corps.slice(5), { color: blanc, id: 1920 }));   // cou rentré, en vol
  // queue en éventail : neuf plumes à bout rond
  G.queue = part(B => { for (let k = 0; k < 9; k++) { const a = (k - 4) * .115, L = .30 - Math.abs(k - 4) * .008, w = .034, c = Math.cos(a), n = Math.sin(a), P = (u, v) => [n * u + c * v, .024 - Math.abs(k - 4) * .002, -.27 - c * u + n * v], q = [], bord = [[0, -w * .5], [L * .85, -w], [L * .96, -w * .7], [L, 0], [L * .96, w * .7], [L * .85, w], [0, w * .5]]; for (let i = 1; i < bord.length - 1; i++) q.push(...P(...bord[0]), ...P(...bord[i]), ...P(...bord[i + 1])); B.add(tris(q), { color: blanc, id: 1921 }); } });
  // tête ronde, front doux, bec fort et crochu, tache rouge, œil clair cerclé
  G.tete = part(B => { tube(B, [[-.075, -.012, .030, .030], [-.045, -.002, .060, .058], [0, .008, .071, .068], [.042, .011, .066, .062], [.080, .006, .049, .046], [.108, -.001, .032, .033], [.122, -.003, .024, .026]], { color: blanc, id: 1920 });
    tube(B, [[.108, -.002, .024, .026], [.15, 0, .019, .023], [.195, .001, .015, .021], [.230, -.002, .012, .021], [.256, -.012, .008, .016], [.270, -.026, .003, .006]], { color: jaune, id: 1923 }); B.add(sph(1, 8, 6), { m: T(0, -.019, .226, 0, .0125, .009, .018), color: '#d2402c', id: 1923 });
    for (const s of [-1, 1]) { B.add(sph(1, 10, 8), { m: T(s * .0585, .026, .046, 0, .008, .0148, .0142), color: '#e8793a', id: 1924 }); B.add(sph(1, 10, 8), { m: T(s * .0625, .026, .047, 0, .007, .0120, .0114), color: '#f7edc0', id: 1924 }); B.add(sph(1, 8, 6), { m: T(s * .0665, .026, .048, 0, .005, .0082, .0082), color: '#1d2126', id: 1924 }); } });
  G.tete.position.set(0, .05, .365);
  G.cou = part(B => B.add(loft([[-.07, .14, .104, .11], [.03, .20, .092, .100], [.11, .245, .070, .076], [.17, .275, .058, .062], [.225, .295, .050, .052]].map(([y, z, rx, rz]) => [...Array(14)].map((_, j) => { const q = -j / 14 * 6.28319; return [Math.cos(q) * rx, y, z + Math.sin(q) * rz]; }))), { color: blanc, id: 1920 }));
  // une plume : ovale effilé, posé dans le plan de l'aile
  const plume = (B, s, x, z, a, L, w, y, color, id, bout) => { const c = Math.cos(a), n = Math.sin(a), P = (u, v) => [s * (x + c * u + n * v), y, z - n * u + c * v], q = [], l = [[0, -w * .55], [L * .55, -w], [L * .86, -w * .62], [L, 0], [L * .86, w * .5], [L * .55, w * .8], [0, w * .55]]; for (let i = 1; i < l.length - 1; i++) q.push(...P(...l[0]), ...P(...l[i]), ...P(...l[i + 1])); B.add(tris(q), { color, id }); if (bout) B.add(tris([...P(L * .87, -w * .5), ...P(L * .99, 0), ...P(L * .87, w * .4)].map((v, i) => i % 3 === 1 ? v + .004 : v)), { color: blanc, id }); };
  // une aile : profil bombé ; dessus gris bordé de blanc, dessous blanc
  const voilure = (B, s, l, id) => { const haut = [], bord = [], bas = []; for (const [x, a, b] of l) { const c = a - b, y = .020 + c * .05, m = b + c * .16; haut.push([[s * x, 0, a], [s * x, y * .75, a - c * .07], [s * x, y, a - c * .3], [s * x, y * .6, a - c * .62], [s * x, .009, m]]); bord.push([[s * x, .009, m], [s * x, .001, b]]); bas.push([[s * x, 0, a], [s * x, -.008, a - c * .12], [s * x, .004, a - c * .5], [s * x, 0, b]]); } B.add(loft(haut, false), { color: gris, id }); B.add(loft(bord, false), { color: blanc, id }); B.add(loft(bas, false), { color: blanc, id }); };
  G.ailes = [-1, 1].map(s => {
    const id = s < 0 ? 1925 : 1927, epaule = new THREE.Group(), main = new THREE.Group(); epaule.position.set(s * .065, .05, .05); main.position.set(s * .45, 0, 0); epaule.add(main); G.add(epaule);
    part(B => { voilure(B, s, [[-.03, .10, -.14], [.08, .135, -.165], [.18, .16, -.165], [.28, .19, -.15], [.37, .222, -.125], [.45, .235, -.10]], id); for (let k = 0; k < 9; k++) plume(B, s, .02 + k * .05, [-.12, -.13, -.135, -.135, -.13, -.12, -.11, -.10, -.09][k], 1.62 - k * .02, .062, .027, .001, blanc, id); }, epaule);
    part(B => { voilure(B, s, [[0, .235, -.10], [.07, .232, -.105], [.16, .20, -.115], [.26, .145, -.13], [.35, .085, -.14]], id);
      for (let k = 0; k < 6; k++) plume(B, s, .02 + k * .052, -.075 - k * .01, 1.52 - k * .1, .085 + k * .008, .029, .001, k > 3 ? gris : blanc, id);
      // rémiges : six plumes noires écartées au bout, à perle blanche
      const R6 = [[.30, -.085, 1.02, .17], [.315, -.055, .88, .215], [.325, -.022, .75, .26], [.33, .012, .63, .30], [.332, .045, .52, .325], [.325, .075, .42, .325]]; R6.forEach(([x, z, a, L], k) => plume(B, s, x, z, a, L, .026, .006 + k * .003, noir, 1932 + k % 2 + (s < 0 ? 0 : 2), k !== 5)); }, main);
    return { s, epaule, main };
  });
  // ailes repliées : le dos gris, le croissant blanc, puis les longues plumes noires qui se croisent sur la queue
  G.repliees = part(B => { for (const s of [-1, 1]) { const id = s < 0 ? 1925 : 1927, f = (l, color, i) => B.add(loft(l.map(([z, x, y, rx, ry]) => [...Array(12)].map((_, j) => { const q = j / 12 * 6.28319; return [s * x + Math.cos(q) * rx, y + Math.sin(q) * ry, z]; }))), { color, id: i });
      f([[.20, .066, .030, .008, .016], [.15, .083, .030, .026, .058], [.04, .092, .032, .033, .080], [-.09, .086, .036, .034, .078], [-.21, .064, .040, .030, .060], [-.30, .044, .042, .024, .040]], gris, id); f([[-.28, .046, .042, .0255, .043], [-.335, .036, .043, .021, .032], [-.36, .030, .043, .012, .020]], blanc, id + 1); f([[-.33, .034, .048, .017, .023], [-.44, .016, .052, .014, .017], [-.55, -.006, .057, .009, .010], [-.63, -.022, .061, .003, .004]], noir, s < 0 ? 1932 : 1934); } });
  G.pattes = [-1, 1].map(k => { const cuisse = new THREE.Group(), tarse = new THREE.Group(); cuisse.position.set(k * .052, -.075, 0); tarse.position.set(0, -.085, 0); cuisse.add(tarse); G.add(cuisse);
    part(B => { const [g, m] = between(new THREE.Vector3(0, .02, 0), new THREE.Vector3(0, -.088, 0), .034, .012, 9); B.add(g, { m, color: blanc, id: 1920 }); }, cuisse);
    part(B => { const o = { color: rose, id: 1929 }, [g, m] = between(new THREE.Vector3(0, .008, 0), new THREE.Vector3(0, -.118, .004), .0105, .0095, 7); B.add(g, { m, ...o }); B.add(sph(.014, 7, 5), o); B.add(tris([0, -.116, -.012, -.05, -.121, .068, -.024, -.120, .076, 0, -.116, -.012, -.024, -.120, .076, 0, -.120, .094, 0, -.116, -.012, 0, -.120, .094, .024, -.120, .076, 0, -.116, -.012, .024, -.120, .076, .05, -.121, .068]), o); for (const a of [-.62, 0, .62]) { const [g2, m2] = between(new THREE.Vector3(0, -.115, 0), new THREE.Vector3(Math.sin(a) * .09, -.119, Math.cos(a) * .096), .008, .005, 5); B.add(g2, { m: m2, ...o }); } }, tarse); return { cuisse, tarse }; });
  G.scale.setScalar(1.25); G.rotation.order = 'YXZ'; return G;
}

export const LAMPES = [-7, 5, 17, 29, 40];
// ── monde ─────────────────────────────────────────────────────────
const VOUTE = -.25;   // marque (sans effet à l'image) des pierres sous lesquelles on peut passer
// le dessus et la voûte des grottes, sur la même grille que le sol pour que rien ne se voie
function couvercle(B, x0, z0, nx, nz, c, teinte) {
  for (const g of GROTTES) { const i0 = Math.max(0, Math.floor((g.b[0] - x0) / c)), i1 = Math.min(nx, Math.ceil((g.b[2] - x0) / c)), j0 = Math.max(0, Math.floor((g.b[1] - z0) / c)), j1 = Math.min(nz, Math.ceil((g.b[3] - z0) / c)), w = i1 - i0 + 1; if (i1 <= i0 || j1 <= j0) continue;
    const d = [], h = [], v = [], n = [], X = i => x0 + (i0 + i) * c, Z = j => z0 + (j0 + j) * c, e = c * .5; for (let j = 0; j <= j1 - j0; j++) for (let i = 0; i < w; i++) { const x = X(i), z = Z(j), q = g.dans(x, z), p = pleine(x, z), y = q > 0 ? g.plafond(x, z) : p - 3; d.push(q); v.push(y); h.push(q > 0 ? Math.max(p, y) : p); _v.set(pleine(x - e, z) - pleine(x + e, z), 2 * e, pleine(x, z - e) - pleine(x, z + e)).normalize(); n.push(_v.x, _v.y, _v.z); }
    const haut = [], hn = [], bas = []; for (let j = 0; j < j1 - j0; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i, l = [a, a + 1, a + w, a + w + 1]; if (!l.some(q => d[q] > 0) || !l.some(q => h[q] > v[q] + .05) || !l.every(q => d[q] <= 0 || h[q] > v[q] + .05 || l.some(r => d[r] > 0 && h[r] > v[r] + .05))) continue; if (g.trou && Math.hypot(X(i) + e - g.trou[0], Z(j) + e - g.trou[1]) < g.trou[2]) continue;
      for (const q of [a, a + w, a + 1, a + 1, a + w, a + w + 1]) { const x = X(q % w), z = Z(q / w | 0); haut.push(x, h[q], z); hn.push(n[q * 3], n[q * 3 + 1], n[q * 3 + 2]); } for (const q of [a, a + 1, a + w, a + 1, a + w + 1, a + w]) bas.push(X(q % w), v[q], Z(q / w | 0)); }
    if (!haut.length) continue; const G = new THREE.BufferGeometry(), t = new THREE.Color(...(g.teinte || teinte)); G.setAttribute('position', new THREE.Float32BufferAttribute(haut, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(hn, 3)); B.add(G, { mat: M.SOL, color: new THREE.Color(...teinte), id: 1, sway: VOUTE }); B.add(tris(bas), { mat: M.SOL, color: t, id: g.k === 7 ? 7 : 1, sway: VOUTE });
    if (g.trou) { const [x, z, r] = g.trou, N = 26; B.add(loft([[1.7, 0, -.35], [.7, 0, .22], [-.1, 0, -.1], [-.35, .5, 0], [.1, 1, -.4], [1, 1, -.3], [2.4, 1, .15]].map(([a, k, y]) => [...Array(N)].map((_, i) => { const q = -i / N * 6.28319, R = r + a + (a < 1 ? (vn(i * .9, 3) - .5) * .7 : 0), u = x + Math.cos(q) * R, w = z + Math.sin(q) * R; return [u, lerp(pleine(u, w), g.plafond(u, w), k) + y, w]; }))), { mat: M.SOL, color: t, id: 1, sway: VOUTE }); }
  }
}
function sol(B, x0, z0, nx, nz, c, teinte, bas = 0, saute) {
  const p = [], n = [], q = [], q7 = [], creux = [], e = c * .5; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = x0 + i * c, z = z0 + j * c; p.push(x, height(x, z) - bas, z); _v.set(height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e)).normalize(); const G = GROTTES.find(g => x > g.b[0] && z > g.b[1] && x < g.b[2] && z < g.b[3]), D = G ? G.dans(x, z) : -9; if (D > 0 && D < 1.35) _v.set(G.dans(x + .4, z) - G.dans(x - .4, z), .05, G.dans(x, z + .4) - G.dans(x, z - .4)).normalize(); creux.push(D); n.push(_v.x, _v.y, _v.z); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + i * c, z = z0 + j * c; if (saute && saute(x, z)) continue; const a = j * (nx + 1) + i, b = a + 1, d = a + nx + 1; if (p[a * 3 + 1] < -17 && p[(d + 1) * 3 + 1] < -17) continue; for (const t of [[a, d, b], [b, d, d + 1]]) (t.some(k => creux[k] > 0) ? q7 : q).push(...t); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(q); B.add(g, { mat: M.SOL, color: new THREE.Color(...teinte), id: 1 }); if (q7.length) { g.setIndex(q7); const P = g.toNonIndexed(), a = P.attributes.position.array, m = P.attributes.normal.array;   // parois : une facette dressée est de la roche, jamais de l'herbe
    for (let k = 0; k < a.length; k += 9) if (Math.max(a[k + 1], a[k + 4], a[k + 7]) - Math.min(a[k + 1], a[k + 4], a[k + 7]) > 1.1) for (let j = 0; j < 9; j += 3) if (m[k + j + 1] > .5) { let x = m[k] + m[k + 3] + m[k + 6], z = m[k + 2] + m[k + 5] + m[k + 8]; const l = Math.hypot(x, z) || 1; m[k + j] = x / l; m[k + j + 1] = .05; m[k + j + 2] = z / l; }
    const I = GROTTES.find(g => g.teinte && a[0] > g.b[0] && a[2] > g.b[1] && a[0] < g.b[2] && a[2] < g.b[3]); B.add(P, { mat: M.SOL, color: new THREE.Color(...(I ? I.teinte : teinte)), id: 7 }); }
}
const pente = (x, z) => Math.max(Math.abs(height(x + 1, z) - height(x, z)), Math.abs(height(x, z + 1) - height(x, z)));
// semer n choses sur une île, là où ça tient
function seme(I, n, f, o = {}) { let k = 0; for (let t = 0; t < n * 60 && k < n; t++) { const a = R(0, 6.283), r = I.r * 1.15 * Math.sqrt(rnd()), x = I.x + Math.cos(a) * r, z = I.z + Math.sin(a) * r, y = height(x, z); if (y < (o.min ?? 1.6) || y > (o.max ?? 99) || pente(x, z) > (o.pente ?? .7) || (o.non && o.non(x - I.x, z - I.z))) continue; f(x, z, y); k++; } }
function rochers(B, I, n, c) { for (let k = 0; k < n; k++) { const a = R(0, 6.283); let r = I.r * 1.35; while (r > 10 && height(I.x + Math.cos(a) * r, I.z + Math.sin(a) * r) < -.6) r -= 1; const x = I.x + Math.cos(a) * r, z = I.z + Math.sin(a) * r; rock(B, x, height(x, z) + .2, z, R(.6, 2.3), pick(c)); } }

// ── Les Salins ────────────────────────────────────────────────────
function flamant(B, x, z, ry, s) { const y = height(x, z), m = T(x, y + .1, z, ry, s), V = (a, b, c) => new THREE.Vector3(a, b, c), id = newId(), rose = pick(['#f2a6a0', '#ef9590', '#f6bdb2']), tige = (a, b, r, q, c) => { const [g, w] = between(a, b, r, q, 6); B.add(g, { m: mul(m, w), color: c, id }); };
  B.add(pick(BLOB), { m: mul(m, T(0, 1.05, 0, 0, .2, .2, .36, .15)), color: rose, id }); tige(V(.05, .9, 0), V(.05, 0, .02), .022, .018, '#d98078'); if (rnd() < .6) tige(V(-.05, .9, 0), V(-.05, 0, -.05), .022, .018, '#d98078'); else tige(V(-.05, .9, 0), V(-.04, .55, -.18), .022, .018, '#d98078');
  if (rnd() < .5) { tige(V(0, 1.1, .3), V(0, 1.5, .48), .06, .045, rose); tige(V(0, 1.5, .48), V(0, 1.85, .4), .045, .04, rose); B.add(sph(.085, 9, 7), { m: mul(m, T(0, 1.9, .44)), color: rose, id }); tige(V(0, 1.89, .5), V(0, 1.76, .62), .035, .015, '#3a3436'); }
  else { tige(V(0, 1.1, .3), V(0, .75, .6), .06, .045, rose); tige(V(0, .75, .6), V(0, .3, .62), .045, .04, rose); B.add(sph(.085, 9, 7), { m: mul(m, T(0, .26, .62)), color: rose, id }); tige(V(0, .24, .6), V(0, .1, .5), .035, .015, '#3a3436'); } }
function salins(B, I) {
  const X = I.x, Z = I.z, y = 1.1, roses = ['#eeb0a8', '#e79a9c', '#f3c6b4', '#d98f9c', '#cfd9d6', '#f0d2c0'];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { const w = 13.6, d = 16, x = X - 12 + (i - 2.5) * 15.2, z = Z + 4 + (j - 1.5) * 17.6; if (i === 5 && j === 0) continue; B.add(box(w, .1, d), { m: T(x, y + .03, z), color: roses[(i * 5 + j * 3) % 6] }); for (const [a, b, c, e] of [[0, -d / 2 - .4, w + 1.4, .7], [-w / 2 - .4, 0, .7, d + 1.4]]) B.add(box(c, .5, e), { m: T(x + a, y + .1, z + b), mat: M.PIERRE, color: '#e6d9be' }); }
  for (const [a, b, s] of [[-58, -22, 3.4], [-59, -14, 2.6], [-60, 6, 3.8], [-59, 15, 2.8], [-58, 24, 3.2]]) B.add(new THREE.ConeGeometry(s * 1.35, s, 16), { m: T(X + a, height(X + a, Z + b) + s * .45, Z + b), color: '#fffdf6' });
  // le moulin
  { const x = X + 52, z = Z - 40, h = height(x, z), m = T(x, h, z, -2.3); B.add(cyl(2.1, 2.9, 9.6, 20), { m: mul(m, T(0, 4.3, 0)), mat: M.MUR, color: '#f8f1e2' }); B.add(new THREE.ConeGeometry(2.6, 2.6, 20), { m: mul(m, T(0, 10.3, 0)), mat: M.TOIT, color: '#8a6a55' }); B.add(box(1.1, 2.1, .3), { m: mul(m, T(0, 1.1, 2.75)), mat: M.BOIS, color: '#47718f' }); for (const q of [4.6, 7]) B.add(box(.7, .9, .3), { m: mul(m, T(0, q, 2.45 - (q - 4.6) * .1)), mat: M.VITRE, color: '#4b5a66' });
    B.add(cyl(.18, .18, 1.6, 8), { m: mul(m, T(0, 9.2, 2.5, 0, 1, 1, 1, Math.PI / 2)), mat: M.BOIS, color: '#7a5240' }); }
  house(B, X + 44, Z + 8, 9, 6, 3.6, -1.5, { wall: '#f4e8d2' }); house(B, X + 46, Z + 22, 7, 5.5, 3.2, -1.4, { wall: '#e9b98a' });
  for (let k = 0; k < 14; k++) B.add(box(1.5, .12, 1.9), { m: T(X - 62 - k * 1.7, 1.05, Z + 34, Math.PI / 2), mat: M.BOIS, color: '#b88455' });
  for (let k = 0; k < 26; k++) flamant(B, X - 12 + R(-40, 40), Z + 4 + R(-30, 30), R(0, 6.28), R(.9, 1.2));
  const vide = (x, z) => (Math.abs(x + 12) < 50 && Math.abs(z - 4) < 40) || Math.hypot(x - 52, z + 40) < 8 || Math.hypot(x - 45, z - 14) < 14;
  seme(I, 190, (x, z) => bush(B, x, z, R(.4, 1.3), pick(['#a9b06a', '#c2b572', '#8fa56a', '#b98f8a'])), { min: 1.2, non: vide }); seme(I, 13, (x, z) => pine(B, x, z, R(.75, 1.05)), { min: 1.8, non: vide }); rochers(B, I, 34, ['#ece4d4', '#e2d8c6']);
}
// ── Les Blanches ──────────────────────────────────────────────────
const BLEU = '#3f7fb5';
function cube(B, x, z, w, d, h, ry, o = {}) {
  const y = height(x, z), m = T(x, y, z, ry), blanc = o.c || '#fbf7ee'; B.add(box(w, h + 5, d), { m: mul(m, T(0, (h - 5) / 2, 0)), mat: M.PLAIN, color: blanc }); for (const s of [-1, 1]) { B.add(box(w + .1, .35, .22), { m: mul(m, T(0, h + .15, s * d / 2)), color: blanc }); B.add(box(.22, .35, d), { m: mul(m, T(s * w / 2, h + .15, 0)), color: blanc }); }
  B.add(box(1, 2.1, .14), { m: mul(m, T(-w * .22, 1.05, d / 2 + .02)), mat: M.BOIS, color: BLEU }); windowAt(B, mul(m, T(w * .2, 1.7, d / 2 + .01)), .7, .9, BLEU, true); if (h > 4.4) windowAt(B, mul(m, T(-w * .1, 3.9, d / 2 + .01)), .7, .9, BLEU, rnd() < .6); for (const s of [-1, 1]) if (rnd() < .6) windowAt(B, mul(m, T(s * (w / 2 + .01), 1.8, 0, s * Math.PI / 2)), .65, .8, BLEU, true);
  if (o.dome) { B.add(new THREE.SphereGeometry(Math.min(w, d) * .42, 18, 8, 0, 6.2832, 0, 1.5708), { m: mul(m, T(0, h, 0)), color: BLEU }); } else if (rnd() < .3 || !TOITS.push([x, y + h, z, w, d, ry])) B.add(box(w * .45, 1.7, d * .5), { m: mul(m, T(w * .2, h + .8, -d * .15)), color: blanc });
}
function blanches(B, I) {
  const X = I.x, Z = I.z, pris = [[-6, 2, 12]], libre = (x, z, r) => pris.every(p => Math.hypot(p[0] - x, p[1] - z) > p[2] + r);
  // la grande coupole
  { const x = X - 6, z = Z + 2, y = height(x, z), m = T(x, y, z, .5); B.add(box(11, 11, 13), { m: mul(m, T(0, .5, 0)), color: '#fbf7ee' }); B.add(cyl(4.3, 4.3, 2.4, 22), { m: mul(m, T(0, 7, 0)), color: '#fbf7ee' }); for (let k = 0; k < 8; k++) B.add(box(.7, 1.3, .2), { m: mul(m, T(0, 7, 0, k * Math.PI / 4), T(0, 0, 4.22)), mat: M.VITRE, color: '#4b5a66' }); B.add(new THREE.SphereGeometry(4.6, 26, 12, 0, 6.2832, 0, 1.5708), { m: mul(m, T(0, 8.1, 0)), color: BLEU }); B.add(cyl(.5, .7, .8, 10), { m: mul(m, T(0, 12.8, 0)), color: '#fbf7ee' });
    B.add(box(1.6, 2.9, .2), { m: mul(m, T(0, 1.45, 6.52)), mat: M.BOIS, color: BLEU }); const c = mul(m, T(-7.4, 0, 4)); B.add(box(2.6, 14, 1.4), { m: mul(c, T(0, 3, 0)), color: '#fbf7ee' }); for (const s of [-1, 1]) B.add(box(.5, 2.4, 1.4), { m: mul(c, T(s * 1.05, 11, 0)), color: '#fbf7ee' }); B.add(box(3, .5, 1.6), { m: mul(c, T(0, 12.4, 0)), color: '#fbf7ee' }); B.add(sph(.55, 12, 8), { m: mul(c, T(0, 11.4, 0)), color: '#b98a4a' }); }
  for (let t = 0, n = 0; t < 3000 && n < 50; t++) { const dx = R(-14, 66), dz = R(-46, 46), w = R(4.4, 7), d = R(4.2, 6), y = height(X + dx, Z + dz); if (y < 3 || pente(X + dx, Z + dz) > 1.1 || !libre(dx, dz, 3.4)) continue; const e = 2, gx = height(X + dx + e, Z + dz) - height(X + dx - e, Z + dz), gz = height(X + dx, Z + dz + e) - height(X + dx, Z + dz - e); pris.push([dx, dz, 3.6]); cube(B, X + dx, Z + dz, w, d, R(3, 5.6), Math.atan2(-gx, -gz) + R(-.2, .2), { dome: n % 8 === 3, c: n % 7 === 5 ? '#f3d9c4' : n % 11 === 7 ? '#dfe9f0' : null }); n++; }
  const vide = (x, z) => !libre(x, z, .6); for (const k of [-1, 0, 1]) { const x = X + 46 + k * 7, z = Z + 56 - Math.abs(k) * 3; if (height(x, z) < -1) pointu(B, T(x, 0, z, .4 + k * .3), { color: '#f4efe4', stripe: BLEU, cabin: k === 0 }); }
  seme(I, 60, (x, z) => bush(B, x, z, R(.4, 1.1), pick(['#c2477f', '#d35f90', '#7d9a58', '#8ea35f'])), { non: vide, pente: 1 }); seme(I, 130, (x, z) => bush(B, x, z, R(.35, .9)), { non: vide, pente: 1 }); for (let k = 0, n = 0; k < 400 && n < 9; k++) { const x = X + R(-20, 60), z = Z + R(-50, 50); if (height(x, z) > 3 && libre(x - X, z - Z, 1.6)) { cypress(B, x, z, R(.6, .9)); n++; } } rochers(B, I, 70, ['#8a6a64', '#7a5c58', '#9c7a70']);
}
// ── Les Arches ────────────────────────────────────────────────────
function arche(B, x, z, ry, w, h, e) {
  const rg = [], N = 18, id = newId(), g0 = R(0, 99); for (let i = 0; i <= N; i++) { const a = i / N * Math.PI, c = Math.cos(a), s = Math.sin(a), px = c * w / 2, py = Math.pow(s, .8) * h - 3 * (1 - s), l = Math.hypot(c * h, s * w / 2), nx = c * h / l, ny = s * w / 2 / l, r = []; for (let j = 0; j < 9; j++) { const q = j / 9 * 6.2832, k = 1 + (vn(i * .8 + g0, j * .9 + (j > 6 ? -8.1 : 0) * .9) - .5) * .7, u = Math.cos(q) * e * (1.25 - .45 * s) * k, v = Math.sin(q) * e * 1.15 * k; r.push([px + nx * u, py + ny * u, v]); } rg.push(r); }
  let g = loft(rg); g = g.toNonIndexed(); g.computeVertexNormals(); B.add(g, { m: T(x, 0, z, ry), mat: M.ROCHE, color: '#ece4d4', id, sway: VOUTE });
}
function arches(B, I) {
  const X = I.x, Z = I.z; arche(B, X + 78, Z - 30, .5, 30, 19, 3.6); arche(B, X - 84, Z + 20, 1.9, 24, 14, 3.1); arche(B, X + 48, Z + 84, -.5, 20, 11, 2.6); arche(B, X - 40, Z - 92, .1, 26, 16, 3.2);
  for (const [a, b, s, h] of [[104, -8, 4, 15], [97, 14, 3, 9], [-104, -14, 4.4, 17], [-72, -74, 3.4, 12], [70, 70, 3, 8], [20, 108, 3.6, 13], [-66, 78, 3.2, 10]]) { const id = newId(); for (let k = 0; k < 3; k++) B.add(ROCK[(k + (s * 10 | 0)) % 6], { m: T(X + a + R(-.8, .8), h * (k * .3) - 1, Z + b + R(-.8, .8), R(0, 6), s * (1.25 - k * .2), h * .33, s * (1.2 - k * .2)), mat: M.ROCHE, color: '#e6dcca', id }); }
  // le temple
  { const x = X - 8, z = Z - 14, y = height(x, z) + .3, m = T(x, y, z, .35), c = '#f2e8d2'; for (let k = 0; k < 3; k++) B.add(box(25 - k * 1.2, k ? .45 : 5, 14 - k * 1.2), { m: mul(m, T(0, k ? k * .45 : -2.25, 0)), mat: M.PIERRE, color: c }); const col = (a, b, h) => { B.add(cyl(.5, .62, h, 14), { m: mul(m, T(a, 1.1 + h / 2, b)), color: c }); B.add(box(1.5, .3, 1.5), { m: mul(m, T(a, 1.2, b)), color: c }); if (h > 5.9) { B.add(cyl(.85, .5, .4, 14), { m: mul(m, T(a, 1.2 + h, b)), color: c }); B.add(box(1.7, .3, 1.7), { m: mul(m, T(a, 1.5 + h, b)), color: c }); } };
    for (let k = 0; k < 7; k++) { const a = -10 + k * 3.33; col(a, -4.8, k < 5 ? 6 : [2.4, 4][k - 5]); col(a, 4.8, [6, 6, 1.6, 3.4, 6, 6, 6][k]); } for (const b of [-1.6, 1.6]) { col(-10, b, 6); col(10, b, b < 0 ? 1.2 : 6); }
    B.add(box(14.6, 1, 1.5), { m: mul(m, T(-3.3, 8.2, -4.8)), mat: M.PIERRE, color: c, sway: VOUTE }); B.add(box(8, 1, 1.5), { m: mul(m, T(6.6, 8.2, 4.8)), mat: M.PIERRE, color: c, sway: VOUTE }); B.add(box(1.5, 1, 11), { m: mul(m, T(-10, 8.2, 0)), mat: M.PIERRE, color: c, sway: VOUTE });
    for (let k = 0; k < 9; k++) { const a = X + R(-26, 14), b = Z + R(-2, 10); B.add(cyl(.55, .55, R(.8, 1.6), 12), { m: T(a, height(a, b) + .4, b, R(0, 6), 1, 1, 1, Math.PI / 2), color: c }); } }
  const vide = (x, z) => Math.hypot(x + 8, z + 14) < 16; seme(I, 200, (x, z) => bush(B, x, z, R(.4, 1.3)), { min: 2, non: vide }); seme(I, 20, (x, z) => pine(B, x, z, R(.8, 1.25)), { min: 5, non: vide }); seme(I, 7, (x, z) => cypress(B, x, z, R(.7, 1)), { min: 5, non: vide }); rochers(B, I, 60, ['#ece4d4', '#e2d8c6', '#d9d1c4']); pointu(B, T(X + 12, 0, Z + 100, 2), { color: '#5f9fb5', stripe: '#f0e4c6' });
}
// ── L'Île aux Oiseaux ─────────────────────────────────────────────
function perche(B, x, z, ry, y = height(x, z)) { const m = T(x, y + .33, z, ry, 1.15), id = newId(); B.add(sph(1, 10, 8), { m: mul(m, T(0, 0, 0, 0, .125, .125, .3, -.1)), color: '#fbf8f0', id }); B.add(sph(1, 10, 8), { m: mul(m, T(0, .045, -.08, 0, .12, .1, .33, .08)), color: '#a9b7c2', id: id + .5 }); B.add(sph(.082, 9, 7), { m: mul(m, T(0, .17, .29)), color: '#fbf8f0', id }); B.add(new THREE.ConeGeometry(.028, .14, 6), { m: mul(m, T(0, .155, .41, 0, 1, 1, 1, Math.PI / 2)), color: '#f0b63c', id: id + .25 }); for (const s of [-1, 1]) B.add(cyl(.012, .012, .22, 5), { m: mul(m, T(s * .05, -.2, 0)), color: '#e89a7c', id }); }
function oiseaux(B, I) {
  const X = I.x, Z = I.z, gr = ['#e3a78c', '#d99a80', '#ecbca2', '#cf8f78'];
  { const x = X + 4, z = Z - 6, y = height(x, z), m = T(x, y, z); B.add(cyl(4.4, 5, 3, 24), { m: mul(m, T(0, .5, 0)), mat: M.PIERRE, color: '#e9dcc0' }); for (let k = 0; k < 5; k++) { const a = 2.7 - k * .22, b = a - .22; B.add(cyl(b, a, 4.4, 22), { m: mul(m, T(0, 4.2 + k * 4.4, 0)), color: k % 2 ? '#c9523a' : '#fbf6ea' }); } B.add(cyl(2.5, 1.9, .7, 22), { m: mul(m, T(0, 24.3, 0)), mat: M.PIERRE, color: '#e9dfca' }); B.add(cyl(1.15, 1.15, 2.2, 14), { m: mul(m, T(0, 25.7, 0)), mat: M.LAMPE, color: '#f3d98c' }); B.add(new THREE.SphereGeometry(1.5, 16, 7, 0, 6.29, 0, 1.57), { m: mul(m, T(0, 26.8, 0)), color: '#c9523a' }); B.add(sph(.25, 8, 6), { m: mul(m, T(0, 28.4, 0)), color: '#4a4440' }); for (const q of [6, 12, 18]) B.add(box(.7, 1.1, .2), { m: mul(m, T(0, q, 2.75 - q * .05)), mat: M.VITRE, color: '#4b5a66' }); }
  house(B, X - 8, Z + 2, 8, 5.5, 3.6, .3, { wall: '#f6f0e2' });
  for (const [a, b, n] of [[-34, -26, 14], [34, 22, 12], [-14, 36, 9]]) for (let k = 0; k < n; k++) { const x = X + a + R(-9, 9), z = Z + b + R(-9, 9), y = height(x, z); if (y < 1.4 || pente(x, z) > 1) continue; if (k % 3 === 0) B.add(new THREE.TorusGeometry(.42, .15, 6, 12), { m: T(x, y + .1, z, 0, 1, 1, 1, Math.PI / 2), mat: M.BOIS, color: '#b89a6a' }); perche(B, x, z, R(0, 6.28)); }
  // l'épave
  { const x = X - 30, z = Z + 58; let q = 0; while (height(x, z + q) > .2 && q < 40) q++; pointu(B, T(x, .5, z + q - 1, .9, 2.3, 2.3, 2.3, .06, .5), { color: '#8f6a55', stripe: '#6f4f42', cabin: 1 }); }
  const vide = (x, z) => Math.hypot(x - 2, z + 4) < 14; seme(I, 90, (x, z, y) => { const s = R(.7, 2.6); rock(B, x, y + s * .25, z, s, pick(gr)); }, { min: 1.5, pente: 1.2, non: vide }); seme(I, 190, (x, z) => bush(B, x, z, R(.35, 1.1), pick(['#7d9a58', '#8ea35f', '#5f8a56', '#c98fb0'])), { non: vide, pente: 1 }); seme(I, 8, (x, z) => pine(B, x, z, R(.7, 1)), { min: 5, non: vide }); rochers(B, I, 90, gr);
}
// ── objets à chaparder : [nom, île, dx, dz, mot, modèle] ; posés sur ce qu'il y a dessous
const cone = (r, h, s = 12) => new THREE.ConeGeometry(r, h, s), tore = (r, t, a = 6.2832) => new THREE.TorusGeometry(r, t, 7, 16, a);
export const TROUVAILLES = [
  ['Cornet de frites', 0, 11, 65.6, 'Encore tièdes. Le touriste, lui, est furieux.', P => { P(cone(.2, .5), [0, .28, 0, 3.14], '#d9583f'); for (let k = 0; k < 7; k++) P(box(.05, .34, .05), [Math.cos(k) * .1, .62, Math.sin(k) * .1, k * .1 - .3], '#f0c14f'); }],
  ['Espadrille', 0, -28, 74, 'Pied gauche. Le droit court toujours.', P => { P(sph(1), [0, .14, 0], '#3f7fa3', [.17, .13, .36]); P(box(.32, .07, .7), [0, .04, 0], '#e3c58c'); }],
  ['Boule de pétanque', 0, 9, 19.5, 'Quelqu’un va perdre la partie sur le parvis.', P => { P(sph(.26), [0, .26, 0], '#8d99a5'); P(tore(.262, .012), [0, .26, 0, 1.2], '#4a5560'); }],
  ['Croissant', 0, 85, 91, 'Le gardien du cap ne ferme jamais sa fenêtre.', P => { P(tore(.24, .11, 3.6), [0, .12, 0, 1.57], '#d9964a'); }],
  ['Plume de flamant', 1, -12, 4, 'Trop rose pour être honnête.', P => { P(sph(1), [0, .35, 0, .4], '#f08f94', [.1, .42, .03]); P(cyl(.015, .02, .5, 5), [0, .05, -.12, .4], '#fbf2e6'); }],
  ['Gant de saunier', 1, -59, 15, 'Il gratte. Il sent le sel.', P => { P(box(.3, .34, .14), [0, .34, 0], '#d8a24a'); for (let k = 0; k < 4; k++) P(cyl(.036, .036, .24, 7), [-.11 + k * .073, .6, 0], '#d8a24a'); P(cyl(.04, .04, .2, 7), [.2, .4, 0, 0, -.8], '#d8a24a'); P(box(.34, .12, .18), [0, .12, 0], '#b8472f'); }],
  ['Cerf-volant', 1, 30, 58, 'Le fil a cassé un jour de mistral.', P => { P(cone(.5, .06, 4), [0, .5, 0, 1.3], '#d9583f'); P(box(.03, 1, .03), [0, .5, .03, -.27], '#7a5240'); for (let k = 0; k < 3; k++) P(box(.2, .06, .03), [0, .05, -.3 - k * .3], '#e7b64f'); }],
  ['Chapeau du meunier', 1, 52, -40, 'Resté accroché tout en haut du moulin.', P => { P(cyl(.42, .42, .04, 18), [0, .05, 0], '#ecd38c'); P(cyl(.2, .24, .24, 16), [0, .18, 0], '#ecd38c'); P(cyl(.245, .25, .06, 16), [0, .1, 0], '#b8472f'); }],
  ['Clé bleue', 2, 30, 10, 'Elle ouvre une porte bleue. Il y en a cinquante.', P => { P(tore(.15, .045), [0, .6, 0], '#3f7fb5'); P(cyl(.04, .04, .5, 8), [0, .22, 0], '#3f7fb5'); P(box(.16, .06, .06), [.09, .05, 0], '#3f7fb5'); P(box(.12, .06, .06), [.08, .15, 0], '#3f7fb5'); }],
  ['Bol d’olives', 2, 50, -18, 'Il en manque déjà trois.', P => { P(new THREE.SphereGeometry(.32, 16, 8, 0, 6.2832, 1.5708, 1.5708), [0, .33, 0], '#f3ead8'); for (let k = 0; k < 7; k++) P(sph(.08, 8, 6), [Math.cos(k * 2.4) * .16, .34, Math.sin(k * 2.4) * .16], k % 2 ? '#7d8f45' : '#4f5a35'); }],
  ['Clochette', 2, -6, 2, 'Posée sur la grande coupole, on se demande comment.', P => { P(cone(.26, .4, 16), [0, .3, 0], '#d9a63f'); P(sph(.07), [0, .1, 0], '#8a6530'); P(tore(.07, .02), [0, .54, 0], '#8a6530'); }],
  ['Lunettes de soleil', 2, -58, 20, 'Tombées du belvédère. Vue imprenable.', P => { for (const s of [-1, 1]) { P(cyl(.16, .16, .04, 16), [s * .19, .2, 0, 1.57], '#2f3a48'); P(box(.03, .03, .4), [s * .36, .22, -.2], '#c2477f'); } P(box(.12, .03, .03), [0, .24, 0], '#c2477f'); }],
  ['Pièce antique', 3, -8, -14, 'Au milieu du temple, personne ne l’avait vue.', P => { P(cyl(.28, .28, .07, 20), [0, .3, 0, 1.4], '#d9a63f'); P(cyl(.2, .2, .09, 20), [0, .3, 0, 1.4], '#c48e2f'); }],
  ['Éclat de mosaïque', 3, 8, 58, 'Un œil de poisson, sans doute.', P => { const c = ['#3f7fa3', '#f0e4c6', '#d9583f', '#6fa7a8', '#e7b64f']; for (let k = 0; k < 16; k++) P(box(.13, .08, .13), [(k % 4 - 1.5) * .15, .08 + (k % 3) * .01, ((k >> 2) - 1.5) * .15], c[(k * 7) % 5]); }],
  ['Grand coquillage', 3, 71, 71, 'On y entend la mer. Normal, elle est juste dessous.', P => { for (let k = 0; k < 6; k++) P(sph(1, 10, 8), [k * .09 - .2, .2 - k * .015, 0], k % 2 ? '#f0c9a8' : '#e2a98a', [.12, .2 - k * .028, .2 - k * .028]); }],
  ['Lampe à huile', 3, -104, -14, 'Sur l’aiguille la plus haute. Un exploit de gardien.', P => { P(sph(1), [0, .16, 0], '#c4633f', [.28, .14, .22]); P(cone(.09, .26, 8), [.3, .2, 0, 0, -1.3], '#c4633f'); P(tore(.1, .03), [-.3, .2, 0], '#c4633f'); }],
  ['Longue-vue', 4, -30, 30, 'Elle regardait vers les Blanches.', P => { P(cyl(.1, .1, .36, 12), [0, .16, -.2, 1.45], '#b98a4a'); P(cyl(.075, .075, .36, 12), [0, .19, .12, 1.45], '#7a5240'); P(cyl(.055, .055, .3, 12), [0, .22, .4, 1.45], '#b98a4a'); }],
  ['Bouteille à la mer', 4, 60, -48, '« Si tu lis ceci, rends-moi mes frites. »', P => { P(cyl(.13, .13, .42, 12), [0, .16, 0, 1.4], '#7fb59a'); P(cyl(.05, .1, .2, 10), [0, .2, .3, 1.4], '#7fb59a'); P(cyl(.05, .05, .1, 8), [0, .23, .42, 1.4], '#b88455'); }],
  ['Casquette du gardien', 4, 4, -6, 'Envolée jusqu’au sommet du phare.', P => { P(cyl(.3, .26, .16, 18), [0, .16, 0], '#2f4a6a'); P(cyl(.32, .3, .06, 18), [0, .25, 0], '#f4efe4'); P(cyl(.24, .24, .03, 18), [0, .09, .16], '#22262c'); }],
  ['Œuf tacheté', 4, 34, 22, 'Non, celui-là, on le laisse où il est. Mais on l’a vu.', P => { P(sph(1), [0, .26, 0], '#b9c6a6', [.19, .26, .19]); for (let k = 0; k < 6; k++) P(sph(.035, 6, 5), [Math.cos(k * 2.1) * .17, .2 + k * .03, Math.sin(k * 2.1) * .17], '#5a5a48'); }],
  ['Galet peint', 0, -80, 78, 'Vingt mille ans, et la couleur n’a pas bougé.', P => { P(sph(1), [0, .22, 0], '#cfc4b0', [.34, .2, .26]); P(sph(1), [0, .3, .05], '#a8442c', [.16, .13, .14]); }],
  ['Casque du guetteur', 0, -80, 101, 'Il a guetté longtemps. Puis il est rentré dîner.', P => { P(new THREE.SphereGeometry(.3, 16, 8, 0, 6.2832, 0, 1.5708), [0, .14, 0], '#8d99a5'); P(cyl(.4, .4, .04, 18), [0, .14, 0], '#6f7a86'); P(cone(.05, .2, 8), [0, .5, 0], '#d9583f'); }],
  ['Cristal de sel', 1, -32, -62, 'Au bout de la spirale, il fallait bien quelque chose.', P => { for (let k = 0; k < 5; k++) P(box(.2, .2, .2), [Math.cos(k * 1.3) * .14, .14 + k * .08, Math.sin(k * 1.3) * .14, k * .4, k * .3], k % 2 ? '#fbdcd8' : '#fffdf6'); }],
  ['Dent de baleine', 1, 8, 80, 'Gravée d’un trois-mâts, d’une main patiente.', P => { P(cone(.14, .6, 12), [0, .32, 0, 0, .25], '#f3ead2'); P(box(.12, .1, .02), [0, .22, .12], '#4a4440'); }],
  ['Perle', 2, -57, -10, 'L’huître a rendu son tablier.', P => { P(new THREE.SphereGeometry(.34, 14, 6, 0, 6.2832, 1.5708, 1), [0, .36, 0], '#8a8f92'); P(sph(.13), [0, .24, 0], '#fdf6ee'); }],
  ['Citron', 2, -29.4, 36.8, 'Le meilleur de l’île, d’après le chat.', P => { P(sph(1), [0, .22, 0, 0, 1.2], '#f2cf3a', [.17, .24, .17]); P(sph(1, 8, 6), [.14, .34, 0], '#5f8a4a', [.14, .03, .07]); }],
  ['Figue', 3, 42.5, 7.6, 'Mûre à point, tombée au bord du lac.', P => { P(sph(1), [0, .22, 0], '#6a3f7a', [.22, .22, .22]); P(cone(.09, .2, 8), [0, .46, 0], '#7d9a58'); }],
  ['Masque de comédie', 3, -48, -50, 'Il sourit. Le public était bon, ce soir-là.', P => { P(sph(1), [0, .4, 0], '#f0e4c6', [.32, .4, .14]); for (const s of [-1, 1]) P(sph(1, 8, 6), [s * .12, .48, .12], '#3a3436', [.07, .045, .04]); P(tore(.13, .035, 3.14), [0, .34, .13, 0, 3.14], '#a8442c'); }],
  ['Carte au trésor', 4, -31.5, -1.4, 'La croix est exactement ici. Quelqu’un est passé avant.', P => { P(box(.6, .03, .44), [0, .2, 0, .3], '#ecdcb4'); for (const s of [-1, 1]) P(box(.18, .035, .03), [.1, .22, .02, .3, 0], s > 0 ? '#d2402c' : '#d2402c'); P(cyl(.05, .05, .5, 8), [-.32, .2, 0, 1.57], '#ecdcb4'); }],
  ['Caillou troué', 4, -13.4, 25.6, 'On voit la mer à travers. Et un peu de demain.', P => { P(tore(.2, .1), [0, .32, 0], '#a59a8a'); }],
  ['Marteau de forge', 5, 0, 0, 'Encore tiède. Le forgeron n’est pas loin, ou pas humain.', P => { P(cyl(.05, .05, .8, 8), [0, .4, 0, .2], '#8a6040'); P(box(.46, .22, .22), [0, .82, .08, .2], '#6f7a86'); }],
  ['Obsidienne', 5, 0, 0, 'Du verre noir. On s’y voit, avec un bec.', P => { P(new THREE.OctahedronGeometry(.3, 0), [0, .34, 0, .3, .2], '#2a2830', [.8, 1.1, .6]); P(new THREE.OctahedronGeometry(.18, 0), [.22, .18, .1, .5], '#3d3a48'); }],
  ['Grappe noire', 5, 0, 0, 'La vigne pousse dans la cendre. Le raisin a un goût de fumée.', P => { for (let k = 0; k < 14; k++) { const h = k / 14, a = k * 2.4, q = .17 * (1 - h) + .02; P(sph(.085, 8, 6), [Math.cos(a) * q, .55 - h * .42, Math.sin(a) * q], k % 3 ? '#4a3460' : '#5f4678'); } P(sph(1, 8, 6), [.05, .68, 0, .2], '#6f9a4f', [.2, .03, .14]); }],
  ['Carnet du volcanologue', 5, 0, 0, 'Dernière page : « Il ronfle. Tout va bien. »', P => { P(box(.46, .1, .6), [0, .1, 0], '#b8472f'); P(box(.42, .07, .57), [.03, .1, 0], '#fbf2e0'); P(cyl(.02, .02, .5, 6), [.1, .19, .05, 1.5, .4], '#e7b64f'); }],
  ['Pierre en cœur', 5, 0, 0, 'Crachée il y a mille ans. On dirait une déclaration.', P => { for (const q of [-1, 1]) P(sph(1), [q * .13, .44, 0, 0, q * .5], '#8f3f36', [.19, .26, .16]); P(cone(.27, .4, 12), [0, .2, 0, 3.1416], '#8f3f36', [1, 1, .6]); }],
  ['Tasse ébréchée', 5, 0, 0, 'Posée sur une table qui n’a pas bougé. Le café, si.', P => { P(cyl(.2, .15, .3, 14), [0, .2, 0], '#f3ead8'); P(cyl(.17, .17, .02, 14), [0, .35, 0], '#5a3a2a'); P(tore(.1, .03), [.23, .2, 0], '#f3ead8'); }],
  ['Gant de bal', 6, -54, -9.4, 'Elle est partie en courant. Lui aussi, sans doute.', P => { P(box(.24, .5, .1), [0, .34, 0, .2], '#fbf6ea'); for (let k = 0; k < 4; k++) P(cyl(.028, .028, .22, 7), [-.09 + k * .06, .68, .06], '#fbf6ea'); P(cyl(.03, .03, .16, 7), [.16, .5, .02, 0, -.8], '#fbf6ea'); }],
  ['Partition', 6, -54.4, 4, 'La dernière page manque. Tu peux toujours la finir.', P => { P(box(.5, .02, .64), [0, .2, 0, .5], '#fbf2e0'); for (let k = 0; k < 4; k++) P(box(.4, .025, .02), [0, .3 - k * .06, -.2 + k * .12, .5], '#3a3436'); }],
  ['Sécateur rouillé', 6, -36, 33.4, 'Le jardinier l’a posé une minute. Il y a trente ans.', P => { for (const q of [-1, 1]) { P(cyl(.035, .035, .5, 7), [q * .1, .26, 0, 0, q * .3], '#b8472f'); P(cone(.08, .4, 6), [q * -.07, .66, 0, 0, q * .22], '#9a7a5a'); } }],
  ['Pelote de fil rouge', 6, 33.2, 1.1, 'Une certaine Ariane l’avait prévue pour l’aller.', P => { P(sph(.27), [0, .27, 0], '#d2402c'); for (let k = 0; k < 4; k++) P(tore(.272, .018), [0, .27, 0, k * .8, k * .5], '#a83020'); P(cyl(.02, .02, .7, 5), [.45, .03, .1, 1.57, .4], '#d2402c'); }],
  ['Grenouille de faïence', 6, 1.2, -22, 'Elle n’a jamais coassé. Elle y pense.', P => { P(sph(1), [0, .22, 0], '#5fa05a', [.26, .2, .3]); P(sph(1), [0, .36, .18], '#5fa05a', [.19, .13, .17]); for (const q of [-1, 1]) { P(sph(.065), [q * .11, .48, .2], '#f4efe4'); P(sph(1), [q * .24, .1, -.08], '#4a8a4a', [.1, .09, .2]); } }],
  ['Médaillon', 6, 0, 0, 'Deux profils, face à face. L’un des deux a un bec.', P => { P(cyl(.24, .24, .06, 20), [0, .3, 0, 1.4], '#e7b64f'); P(cyl(.17, .17, .08, 20), [0, .3, 0, 1.4], '#fbf2e0'); P(tore(.07, .02), [0, .58, .04], '#e7b64f'); }],
  ['Moufle rouge', 7, 0, 0, 'Tricotée trop grande, exprès. On grandit vite, par ici.', P => { P(sph(1), [0, .42, 0], '#d2402c', [.22, .32, .13]); P(sph(1), [.22, .36, 0, 0, -.6], '#d2402c', [.08, .17, .09]); P(cyl(.17, .19, .16, 14), [0, .1, 0], '#fbf6ea'); }],
  ['Corne à boire', 7, 0, 0, 'Vide depuis mille ans. Le capitaine a toujours soif.', P => { for (let k = 0; k < 7; k++) P(cyl(.05 + k * .022, .03 + k * .022, .14, 10), [Math.cos(k * .28) * .4 - .1, .12 + Math.sin(k * .28) * .5, 0, 0, k * .28 - .2], k > 5 ? '#e7b64f' : '#ead9b4'); }],
  ['Boule à neige', 7, 0, 0, 'Dedans, une île. Sur l’île, un gabian. Dans son bec…', P => { P(cyl(.24, .28, .16, 16), [0, .08, 0], '#7a5240'); P(sph(.27), [0, .38, 0], '#cfe8f0'); P(cone(.12, .26, 7), [0, .72, 0], '#4f7560'); }],
  ['Patin à glace', 7, 0, 0, 'Il manque l’autre. Le lac aussi le cherche.', P => { P(box(.2, .34, .24), [0, .5, -.14], '#fbf6ea'); P(sph(1), [0, .38, .08], '#fbf6ea', [.12, .13, .28]); P(box(.03, .14, .7), [0, .16, .03], '#8d99a5'); }],
  ['Canard de bain', 7, 0, 0, 'L’eau est à trente-huit degrés. Il ne sort plus.', P => { P(sph(1), [0, .2, 0], '#f2cf3a', [.22, .18, .28]); P(sph(.14), [0, .46, .14], '#f2cf3a'); P(cone(.06, .14, 8), [0, .44, .3, 1.57], '#e8793a'); }],
  ['Fanion du sommet', 7, 0, 0, 'Planté par quelqu’un qui, lui, a dû marcher.', P => { P(cyl(.025, .025, 1.1, 6), [0, .55, 0], '#8a6540'); P(cone(.18, .5, 3), [.24, .92, 0, 0, -1.57], '#d2402c', [1, 1, .15]); }],
  ['Masque à long bec', 8, 0, 0, 'Enfin un visage qui a de l’allure.', P => { P(sph(1), [0, .42, 0], '#fbf6ea', [.24, .3, .12]); P(cone(.09, .6, 10), [0, .36, .36, 1.75], '#fbf6ea'); for (const q of [-1, 1]) P(sph(1, 8, 6), [q * .1, .5, .1], '#2a2628', [.05, .04, .04]); }],
  ['Glace à la pistache', 8, 0, 0, 'Une seule boule. L’autre nourrit déjà les poissons.', P => { P(cone(.16, .5, 12), [0, .27, 0, 3.1416], '#d9a45a'); P(sph(.19), [0, .6, 0], '#a9c98a'); }],
  ['Poisson de verre', 8, 0, 0, 'Soufflé en trois minutes, admiré depuis trois siècles.', P => { P(sph(1), [0, .34, 0], '#4fb0b8', [.12, .2, .32]); P(cone(.18, .26, 4), [0, .34, -.38, 1.57], '#e8793a', [.3, 1, 1]); P(sph(.04), [.09, .4, .2], '#2a2628'); }],
  ['Billet doux', 8, 0, 0, '« Minuit, sur la place. Je porterai un masque. »', P => { P(box(.56, .03, .4), [0, .2, 0, .4], '#fbf2e0'); P(sph(1), [0, .23, .02, .4], '#c23a34', [.07, .03, .07]); }],
  ['Clé de remontage', 8, 0, 0, 'Trop grande pour une montre, trop petite pour le temps.', P => { P(cyl(.05, .05, .5, 8), [0, .28, 0], '#c48e2f'); for (const q of [-1, 1]) P(tore(.13, .045), [q * .13, .62, 0], '#c48e2f'); }],
  ['Éventail', 8, 0, 0, 'Oublié sur un pont, par quelqu’un qui rougissait.', P => { for (let k = 0; k < 7; k++) P(cone(.09, .52, 3), [Math.sin(k * .3 - .9) * .28, .1 + Math.cos(k * .3 - .9) * .28, k * .012, 0, 3.1416 - k * .3 + .9], k % 2 ? '#c2477f' : '#f0c8d4', [1, 1, .1]); }],
  ['Émeraude', 9, 0, 0, 'La statue la gardait sur le bout de la langue.', P => { P(new THREE.OctahedronGeometry(.32, 0), [0, .36, 0], '#2fa36b', [.9, 1.1, .7]); P(new THREE.OctahedronGeometry(.2, 0), [0, .36, .1], '#7fe0ae', [.9, 1.1, .7]); }],
  ['Idole dorée', 9, 0, 0, 'Surtout, ne rien toucher. Trop tard.', P => { P(box(.34, .34, .26), [0, .2, 0], '#e2ae38'); P(sph(1), [0, .54, 0], '#e7b64f', [.22, .24, .2]); for (const q of [-1, 1]) { P(sph(.05, 8, 6), [q * .09, .57, .18], '#2a2628'); P(cyl(.05, .05, .3, 7), [q * .2, .26, .06, .4, q * .3], '#e7b64f'); P(cone(.07, .2, 6), [q * .14, .8, 0, 0, q * -.4], '#c48e2f'); } P(box(.12, .04, .05), [0, .44, .18], '#8a5a20'); }],
  ['Machette', 9, 0, 0, 'Émoussée. La jungle repousse plus vite qu’on ne la coupe.', P => { P(box(.05, .7, .16), [0, .62, 0, .35], '#aeb8c0'); P(box(.08, .26, .1), [0, .2, -.16, .35], '#7a4a30'); }],
  ['Chapeau d’explorateur', 9, 0, 0, 'Il est arrivé en haut. Le chapeau, au moins.', P => { P(cyl(.42, .44, .04, 18), [0, .06, 0], '#b08a5a'); P(cyl(.18, .25, .26, 14), [0, .2, 0], '#b08a5a'); P(cyl(.252, .258, .07, 14), [0, .11, 0], '#5a3a2a'); }],
  ['Banane', 9, 0, 0, 'Entamée. Les singes accusent les perroquets.', P => { for (let k = 0; k < 7; k++) { const a = -.9 + k * .3; P(sph(1, 8, 6), [Math.sin(a) * .34, .46 - Math.cos(a) * .34, 0, 0, a], k === 0 || k === 6 ? '#6a4a2a' : '#f2cf3a', [.1, .085, .085]); } }],
  ['Orchidée fantôme', 9, 0, 0, 'Elle fleurit une nuit par an. C’est tombé sur toi.', P => { P(cyl(.018, .022, .5, 5), [0, .24, 0, .15], '#6f9a4f'); for (let k = 0; k < 5; k++) { const a = k * 1.2566; P(sph(1, 8, 6), [Math.sin(a) * .16, .56 + Math.cos(a) * .16, .06, 0, -a], '#fbf2f6', [.09, .16, .03]); } P(sph(1, 8, 6), [0, .54, .12], '#c2477f', [.07, .09, .06]); }],
  ['Journal de bord', 10, 0, 0, 'Dernière ligne : « On n’y voit plus rien. Tout va bien. »', P => { P(box(.5, .12, .64), [0, .1, 0], '#2f4a6a'); P(box(.46, .08, .6), [.03, .1, 0], '#fbf2e0'); P(box(.06, .13, .65), [.12, .1, 0], '#b8302f'); }],
  ['Boussole affolée', 10, 0, 0, 'Elle montre le nord, le sud, puis toi.', P => { P(cyl(.28, .28, .12, 20), [0, .22, 0, 1.1], '#c48e2f'); P(cyl(.23, .23, .14, 20), [0, .22, 0, 1.1], '#fbf2e0'); P(box(.05, .15, .34), [0, .23, 0, 1.1, .5], '#d2402c'); P(tore(.07, .02), [0, .5, -.12], '#c48e2f'); }],
  ['Corne de brume', 10, 0, 0, 'Personne ne répond. Ah, si. Très loin.', P => { P(cone(.24, .6, 14), [0, .3, 0, -1.57], '#b8472f'); P(cyl(.03, .05, .3, 8), [0, .3, -.4, 1.57], '#c9d0d6'); }],
  ['Jambe de bois', 10, 0, 0, 'Gauche. Le capitaine boitait des deux.', P => { P(cone(.13, .7, 9), [0, .38, 0, 3.1416], '#a5764f'); P(cyl(.18, .14, .16, 10), [0, .76, 0], '#6a4a34'); P(box(.4, .05, .05), [0, .8, .1], '#4a3a30'); }],
  ['Bateau en bouteille', 10, 0, 0, 'Le seul du coin qui n’ait jamais coulé.', P => { P(sph(1), [0, .24, 0], '#9fcfc4', [.2, .2, .36]); P(cyl(.06, .1, .24, 10), [0, .24, .42, 1.57], '#9fcfc4'); P(cyl(.065, .065, .1, 8), [0, .24, .56, 1.57], '#b88455'); P(cone(.12, .26, 3), [0, .5, 0], '#fbf6ea', [1, 1, .3]); P(box(.1, .06, .34), [0, .42, 0], '#8a4a34'); }],
  ['Perroquet empaillé', 10, 0, 0, 'Il connaît trois mots. Aucun ne se répète ici.', P => { P(sph(1), [0, .4, 0], '#5f9a4a', [.16, .26, .16]); P(sph(.13), [0, .68, .05], '#5f9a4a'); P(cone(.05, .15, 6), [0, .65, .2, 2.1], '#e7b64f'); P(box(.1, .4, .04), [0, .14, -.18, .3], '#d2402c'); P(cyl(.03, .03, .4, 6), [0, .16, 0, 0, 1.57], '#8a6540'); }],
];
export const PERCHOIRS = [['Le clocher', 0, 1.1, 10.3], ['Les ailes du moulin', 1, 52, -40], ['La coupole bleue', 2, -6, 2], ['La grande arche', 3, 78, -30], ['Le grand phare', 4, 4, -6], ['La chapelle du cratère', 5, 0, 0], ['La girouette', 6, -58, 16.4], ['Le grand cairn', 7, -46, -22], ['Le campanile', 8, 0, 0], ['Le grand fromager', 9, 0, 0], ['La vigie', 10, 0, 0]];
export const THERMIQUES = [[-60, -40, 16], [385, 60, 16], [-395, 100, 16], [-150, 350, 15], [205, 390, 15], [20, 210, 17], [ILES[5].x, ILES[5].z, 31, 6.4, 122], [-16, -390, 14], [20, 565, 16], [-440, 345, 15], [440, 372, 15]];   // x, z, rayon, force, plafond
export const BANCS = [[-20, 48], [70, 78], [300, 150], [-290, 120], [-140, 262], [120, 330], [10, 200], [250, -30], [-230, 20], [228, -262], [-222, -228], [40, -300], [120, -520], [-60, 500], [105, 545], [-402, 540], [400, 520]];
function objetGeo(f, id0) { const B = new Build(); let k = 0; f((g, [x, y, z, rx = 0, rz = 0], color, e = [1, 1, 1]) => B.add(g, { m: T(x, y, z, 0, ...e, rx, rz), color, id: 1940 + (id0 + k++ % 4 - 1940) % 104 })); return B.geometry(); }

// ── monde ─────────────────────────────────────────────────────────
// range les triangles du plus grand au plus petit : de loin, on ne dessine pas ceux qui feraient moins d'un pixel
const LOINS = [70, 130, 210, 310, 450], AIRES = LOINS.map(d => (d * .0009) ** 2);
function range(g) {
  const p = g.attributes.position.array, nt = p.length / 9, cl = new Uint8Array(nt), n = new Uint32Array(7); for (let i = 0; i < nt; i++) { const o = i * 9, a = p[o + 3] - p[o], b = p[o + 4] - p[o + 1], c = p[o + 5] - p[o + 2], d = p[o + 6] - p[o], e = p[o + 7] - p[o + 1], f = p[o + 8] - p[o + 2], s = Math.hypot(b * f - c * e, c * d - a * f, a * e - b * d) / 2; let k = 0; while (k < 5 && s < AIRES[4 - k]) k++; cl[i] = k; n[k + 1]++; }
  for (let k = 1; k < 7; k++) n[k] += n[k - 1]; const w = n.slice(), q = new Uint32Array(nt); for (let i = 0; i < nt; i++) q[i] = w[cl[i]]++;
  for (const a of Object.values(g.attributes)) { const v = a.itemSize * 3, s = a.array, d = new Float32Array(s.length); for (let i = 0; i < nt; i++) for (let j = 0, o = i * v, u = q[i] * v; j < v; j++) d[u + j] = s[o + j]; a.array = d; } return [...n.slice(1)].map(k => k * 3);
}
export function buildScene(material) {
  const scene = new THREE.Scene(), iles = []; let B = new Build(); const clos = k => { const m = new THREE.Mesh(B.geometry(), material); m.geometry.computeBoundingSphere(); m.userData.lots = range(m.geometry); scene.add(m); iles.push({ ...ILES[k], mesh: m }); B = new Build(); };
  sol(B, -165, -140, 320, 270, 1.03, [1, 1, 1]); couvercle(B, -165, -140, 320, 270, 1.03, [1, 1, 1]); sol(B, -230, -214, 144, 128, 3.2, [1, 1, 1], .12, (x, z) => x > -164 && x + 3.2 < 163 && z > -139 && z < 135);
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
  // îles au loin
  const loin = new Build(); for (const [a, d, w, h, c] of [[-.75, 1500, 430, 120, '#a9b8c4'], [-.1, 1750, 520, 140, '#b4c2cd'], [.62, 1500, 380, 95, '#a9b8c4'], [2.4, 1500, 560, 130, '#b4c2cd'], [3.4, 1700, 700, 165, '#b4c2cd'], [1.5, 1600, 420, 100, '#b0bfca']]) {
    const rg = [], N = 30, cx = Math.sin(a) * d, cz = Math.cos(a) * d, tx = Math.cos(a), tz = -Math.sin(a);
    for (let i = 0; i <= N; i++) { const t = i / N * 2 - 1, hh = h * (1 - Math.abs(t) ** 1.8) * (.45 + .9 * fbm(t * 3.2 + d, a * 9)) + .2; rg.push([[cx + tx * t * w - Math.sin(a) * 60, -2, cz + tz * t * w - Math.cos(a) * 30], [cx + tx * t * w, hh * .55, cz + tz * t * w], [cx + tx * t * w + Math.sin(a) * 40, hh, cz + tz * t * w + Math.cos(a) * 40]]); }
    loin.add(loft(rg, false), { mat: M.LOIN, color: c }); }
  // barques au mouillage (fixes)
  const moor = [[-18, 27, .7, '#e7b64f', '#c9523a', 1]], cols = [['#f4efe4', '#3f7fa3'], ['#5f9fb5', '#f0e4c6'], ['#f1d27a', '#b8472f'], ['#d8664a', '#f4efe4'], ['#f4efe4', '#5c8a6a'], ['#8fc0c4', '#2f5f80']];
  for (let k = 0; k < 7; k++) moor.push([-8 + k * 6.3 + R(-.6, .6), .8 + R(-.4, .6), R(-.12, .12), ...cols[k % 6], k % 3 === 0]);
  moor.push([33, 21, 1.5, ...cols[2], 1], [36, 14, 1.7, ...cols[1], 0]);
  for (const [X, Z, r, c, s, cab] of moor) pointu(B, T(X, 0, Z, r), { color: c, stripe: s, cabin: cab });
  
  // quai : casiers, filets, bornes
  for (let k = 0; k < 16; k++) { const X = R(-10, 40), g = rnd(); if (g < .4) B.add(box(.9, .6, .7), { m: T(X, QY + .3, R(-6, -4.5), R(0, 1)), mat: M.BOIS, color: '#b88455' }); else if (g < .7) B.add(cyl(.22, .28, .7, 10), { m: T(X, QY + .35, -3.7), color: '#5a5a58' }); else B.add(pick(BLOBL), { m: T(X, QY + .15, R(-7, -5), 0, .9, .4, .7), mat: M.FEUILLE, color: pick(['#d98d55', '#6fa7a8']) }); }

  for (const X of LAMPES) { B.add(cyl(.07, .11, 4.2, 8), { m: T(X, QY + 2.1, -4.4), color: '#3f4a4c' }); B.add(cyl(.26, .15, .5, 8), { m: T(X, QY + 4.4, -4.4), mat: M.LAMPE, color: '#f3e6c0' }); B.add(cyl(.05, .34, .2, 8), { m: T(X, QY + 4.75, -4.4), color: '#3f4a4c' }); }

  // végétation du versant caché (le hasard est remis en place après, pour ne rien changer au reste)
  { const g = seed; let a = 0, b = 0; for (let k = 0; k < 6000 && (a < 60 || b < 240); k++) { const X = R(-215, 215), Z = R(-205, 10), y = height(X, Z); if (Math.abs(X) < 125 && Z > -115) continue; if (y < 4 || Math.abs(height(X + 1, Z) - y) > .8 || Math.abs(height(X, Z + 1) - y) > .8) continue; if (a < 60 && k % 3 === 0) { pine(B, X, Z, R(.9, 1.4)); a++; } else if (b < 240) { bush(B, X, Z, R(.6, 1.6)); b++; } } seed = g; }

  meuble(0, B); clos(0); [salins, blanches, arches, oiseaux, () => {}, () => {}, () => {}, () => {}, () => {}, () => {}].forEach((f, k) => { const I = ILES[k + 1], c = 1.35, n = Math.ceil((I.r * 1.25 + 40) * 2 / c); sol(B, I.x - n * c / 2, I.z - n * c / 2, n, n, c, I.teinte); couvercle(B, I.x - n * c / 2, I.z - n * c / 2, n, n, c, I.teinte); f(B, I); meuble(k + 1, B); clos(k + 1); });
  { const m = new THREE.Mesh(loin.geometry(), material); m.frustumCulled = false; scene.add(m); }
  const b2 = new Build(); pointu(b2, new THREE.Matrix4(), { color: '#f6f1e6', stripe: '#c9523a', sail: '#f3e3bf', sailor: 1 });
  const boat = new THREE.Mesh(b2.geometry(), material); boat.frustumCulled = false; scene.add(boat);
  const gabian = gabianObj(material); scene.add(gabian);
  const inst = (g, n) => { const m = new THREE.InstancedMesh(g, material, n); m.frustumCulled = false; scene.add(m); return m; };
  const bancs = inst(fishGeo('#c9d6da', '#7f97a6', .9), BANCS.length * 16), F = [...Array(BANCS.length * 16)].map(() => [R(0, 6.28), R(.5, 3.2), R(.3, .7), R(.7, 1.2)]);
  // les autres gabians tournent dans les ascendances et au-dessus des îles
  const NG = 54, gulls = inst(gullGeo(), NG), G = [...Array(NG)].map((_, k) => { const v = k > 45, c = v ? THERMIQUES[6] : k < 18 ? THERMIQUES[k % 6] : (I => [I.x + R(-30, 30), I.z + R(20, 90)])(ILES[k % 5]), y = Math.max(0, height(c[0], c[1])); if (v) return [R(0, 6.28), R(9, 20), 42 + (k - 46) * 9, R(.2, .35), ...c]; return [R(0, 6.28), k < 18 ? R(6, 13) : R(14, 42), k < 18 ? y + 14 + (k / 6 | 0) * 11 + R(0, 5) : y + R(12, 26), R(.1, .2) * (k < 18 ? 2 : 1), c[0], c[1]]; });
  // dauphins au large ; flamants dérangés, qui font un tour et reviennent
  const ND = 7, dauphins = inst(dauphinGeo(), ND), NE = 26, roses = inst((() => { const g = gullGeo(), c = g.attributes.aCol.array; for (let k = 0; k < c.length; k += 3) { const n = c[k] < .9; c[k] = .95; c[k + 1] = n ? .5 : .66; c[k + 2] = n ? .52 : .64; } return g; })(), NE); roses.visible = false; let envolee = -99;
  // fumerolles : des bouffées qui montent, gonflent et s'effacent ; quand le volcan se réveille, elles doublent
  const NF = FUMEES.reduce((a, f) => a + f.n, 0), fumees = inst((() => { const b = new Build(); b.add(BLOB[1], { color: '#f6f1ea', id: 2042 }); return b.geometry(); })(), NF); let reveil = -99;
  // papillons de la serre (ils suivent celui qui entre) et jets d'eau, muets tant que personne n'a trouvé le déclic
  const NP = 16, papillons = ['#f08a3a', '#5f9fd0', '#f4e6a0'].map(c => inst(papillonGeo(c), NP)), PC = new THREE.Vector3(ILES[6].x + SERRE[0], 0, ILES[6].z + SERRE[1]), PV = new THREE.Vector3(); PC.y = height(PC.x, PC.z) + 2; PV.copy(PC); const NJ = 26, gouttes = inst((() => { const b = new Build(); b.add(sph(1, 7, 5), { color: '#e2f3f2', id: 2044 }); return b.geometry(); })(), NJ * JETS.length); let jets = 0;
  // trois baleines, bien vivantes, à l'est de l'île du Nord ; leur souffle
  const NB = 3, baleines = inst(baleineGeo(), NB), BA = [...Array(NB)].map(() => new THREE.Vector3(0, -99, 0)), NS = 12, souffles = inst((() => { const b = new Build(); b.add(BLOB[2], { color: '#f4f8fa', id: 2042 }); return b.geometry(); })(), NB * NS);
  // l'eau des cascades : des traînées qui tombent ; les lucioles de la jungle, qui dessinent un gabian quand il arrive
  const NC = 46, traines = inst((() => { const b = new Build(); b.add(sph(1, 7, 6), { color: '#fbfefe', id: 1858 }); return b.geometry(); })(), NC * CHUTES.length), NL = 150, lucioles = inst((() => { const b = new Build(); b.add(sph(1, 6, 5), { color: '#ffe27a', mat: M.LAMPE, id: 1936 }); return b.geometry(); })(), NL), JX = ILES[9].x - 4, JZ = ILES[9].z + 8; let essaim = 0;
  const oiseauL = [...Array(NL)].map((_, i) => { if (i < 104) { const s = i % 2 ? 1 : -1, u = (i >> 1) / 51, y = u < .45 ? 3.4 * Math.sin(u / .45 * 1.4) : 3.35 - (u - .45) * 7.5 * (u - .1); return [s * (.6 + u * 11), y, -Math.abs(u - .4) * 1.6 + (i % 4 < 2 ? .5 : -.5), u]; } const a = (i - 104) / 46 * 6.283; return [Math.cos(a) * .9, Math.sin(a) * .8 - .1, (i % 5 - 2) * 1, 0]; });
  const mob = mobiles(material); mob.l.forEach(m => scene.add(m)); let tav = 0;
  // trouvailles : un petit objet et son étoile
  const etoile = (() => { const b = new Build(), p = []; for (let k = 0; k < 8; k++) { const a = k / 8 * 6.2832, c = a + .3927, d = a - .3927, l = k % 2 ? .16 : .42; p.push(Math.cos(a) * l, Math.sin(a) * l, 0, Math.cos(c) * .09, Math.sin(c) * .09, 0, 0, 0, .03, Math.cos(a) * l, Math.sin(a) * l, 0, 0, 0, .03, Math.cos(d) * .09, Math.sin(d) * .09, 0); } b.add(tris(p), { color: '#fff3b8', mat: M.LAMPE, id: 1931 }); return b.geometry(); })();
  const objets = TROUVAILLES.map(([nom, k, dx, dz, mot, f], i) => { const g = new THREE.Group(), o = new THREE.Mesh(objetGeo(f, 1940 + i * 4), material), e = new THREE.Mesh(etoile, material); o.scale.setScalar(1.35); g.add(o, e); g.position.set(ILES[k].x + dx, 0, ILES[k].z + dz); g.userData = { nom, mot, ile: k, objet: o, etoile: e }; scene.add(g); return g; });

  // bateau : une boucle au large ; plongeur : aller-retour au-dessus de l'herbier
  const eu = new THREE.Euler(), q = new THREE.Quaternion(), one = new THREE.Vector3(), mm = new THREE.Matrix4(), pos = new THREE.Vector3();
  function update(t, wave, oeil) {
    if (oeil) for (const { mesh: m, x, z, r } of iles) { const d = Math.hypot(oeil.x - x, oeil.z - z) - r * 1.2; let k = 5; for (const l of LOINS) if (d > l) k--; m.geometry.setDrawRange(0, m.userData.lots[k]); }
    const a = t * .055 + 2.3, bx = 8 + Math.cos(a) * 30, bz = 72 + Math.sin(a) * 26, dx = -Math.sin(a) * 30, dz = Math.cos(a) * 26, l = Math.hypot(dx, dz), ry = Math.atan2(dx, dz);
    const f = wave(bx + dx / l * 2, bz + dz / l * 2, t), k = wave(bx - dx / l * 2, bz - dz / l * 2, t), sx = wave(bx + dz / l, bz - dx / l, t) - wave(bx - dz / l, bz + dx / l, t);
    boat.position.set(bx, (f + k) / 2 + .05, bz); boat.rotation.set(-Math.atan2(f - k, 4), ry, sx * .35 - .13, 'YXZ'); boat.userData.dir = [dx / l, dz / l];
    F.forEach(([p, r, y, k], i) => { const c = BANCS[i >> 4], a = p + t * .5 / r; pos.set(c[0] + Math.cos(a) * r, -y - .15 + Math.sin(t + p) * .1, c[1] + Math.sin(a) * r); eu.set(0, Math.atan2(-Math.sin(a), Math.cos(a)), 0); mm.compose(pos, q.setFromEuler(eu), one.setScalar(k)); bancs.setMatrixAt(i, mm); }); bancs.instanceMatrix.needsUpdate = true;
    G.forEach(([p, r, h, v, x, z], i) => { const a = p + t * v; pos.set(x + Math.cos(a) * r, h + Math.sin(t * .5 + p) * 1.2, z + Math.sin(a) * r); eu.set(0, Math.atan2(-Math.sin(a), Math.cos(a)), -.25, 'YXZ'); mm.compose(pos, q.setFromEuler(eu), one.setScalar(1.1)); gulls.setMatrixAt(i, mm); }); gulls.instanceMatrix.needsUpdate = true;
    for (const g of objets) if (g.visible) { const { objet, etoile } = g.userData; objet.rotation.y = t * .6; etoile.position.y = 1.5 + Math.sin(t * 2 + g.position.x) * .12; if (oeil) { etoile.rotation.y = Math.atan2(oeil.x - g.position.x, oeil.z - g.position.z); etoile.scale.setScalar(clamp(oeil.distanceTo(g.position) * .05, .8, 4)); } etoile.rotation.z = Math.sin(t * 1.3 + g.position.z) * .25; }
    for (let i = 0; i < ND; i++) { const a = t * .055 - (i % 3) * .035 - (i / 3 | 0) * .06 + 3, r = 104 + (i % 3 - 1) * 3.5 + Math.sin(i * 7) * 1.5, f = t * 1.25 + i * 1.9, y = Math.sin(f) * 1.7 - .75; pos.set(20 + Math.cos(a) * r, y, 218 + Math.sin(a) * r); eu.set(-Math.cos(f) * .75, Math.atan2(-Math.sin(a), Math.cos(a)), 0, 'YXZ'); mm.compose(pos, q.setFromEuler(eu), one.setScalar(1.25)); dauphins.setMatrixAt(i, mm); } dauphins.instanceMatrix.needsUpdate = true;
    { const u = (t - envolee) / 34; roses.visible = u >= 0 && u < 1; if (roses.visible) { const I = ILES[1]; for (let i = 0; i < NE; i++) { const w = clamp(u * 1.12 - i * .004), h = Math.sin(w * Math.PI) ** .6, a = w * 11 + i * .16, r = 8 + 34 * h + (i % 5) * 1.6; pos.set(I.x - 12 + Math.cos(a) * r, 1.3 + h * (19 + i % 4 * 1.8), I.z + 4 + Math.sin(a) * r); eu.set(0, Math.atan2(-Math.sin(a), Math.cos(a)), -.3, 'YXZ'); mm.compose(pos, q.setFromEuler(eu), one.setScalar(1.9)); roses.setMatrixAt(i, mm); } roses.instanceMatrix.needsUpdate = true; } }
    { const w = t - reveil, b = w > 0 && w < 16 ? smooth(0, 1.2, w) * smooth(16, 8, w) : 0; monde.tremble = w > 0 && w < 5 ? smooth(0, .6, w) * smooth(5, 1.5, w) : 0; let i = 0; for (const f of FUMEES) for (let k = 0; k < f.n; k++) { const j = k / f.n, c = t / f.T + j, u = c - Math.floor(c), n = h2(k, Math.floor(c)), g = f.geyser ? b : 1 + b * .9, s = f.s * g * (.35 + u * 1.3) * smooth(0, .12, u) * smooth(1, .55, u), a = n * 6.28; pos.set(f.x + Math.cos(a) * f.s * .5 + u * u * f.h * .32, f.y + u * f.h * (.55 + g * .45), f.z + Math.sin(a) * f.s * .5 + u * u * f.h * .1); eu.set(a, a * 2 + t * .1, 0); mm.compose(pos, q.setFromEuler(eu), one.set(s, s * .85, s)); fumees.setMatrixAt(i++, mm); } fumees.instanceMatrix.needsUpdate = true; }
    { const pres = gabian.position.distanceTo(PC) < 11, dt = clamp(t - tav, 0, .1); PV.lerp(pres ? gabian.position : PC, 1 - Math.exp(-(pres ? 1.6 : .5) * dt)); papillons.forEach((m, c) => { for (let i = 0; i < NP; i++) { const j = i + c * 20, v = .5 + h2(j, 1) * .7, a = t * v * (j % 2 ? 1 : -1) + j * 2.4, r = (pres ? .7 : 1.4) + h2(j, 2) * (pres ? 1.8 : 4.4); pos.set(PV.x + Math.cos(a) * r * (pres ? 1 : 1.7), PV.y + .3 + Math.sin(t * 1.3 + j) * .7 + h2(j, 3) * 1.4 - .4, PV.z + Math.sin(a) * r * (pres ? 1 : .7)); eu.set(-.25, Math.atan2(-Math.sin(a), Math.cos(a)) + (j % 2 ? 0 : Math.PI), 0, 'YXZ'); mm.compose(pos, q.setFromEuler(eu), one.setScalar(.15 + h2(j, 4) * .08)); m.setMatrixAt(i, mm); } m.instanceMatrix.needsUpdate = true; });
      jets = clamp(jets + (monde.jets ? .35 : -1) * dt); gouttes.visible = jets > .01; if (gouttes.visible) { let i = 0; for (const [x, y, z, h, r] of JETS) for (let k = 0; k < NJ; k++) { const c = t * .75 + k * .618, u = c - Math.floor(c), a = k * 2.4; pos.set(x + Math.cos(a) * r * u, y + 4 * u * (1 - u) * h * jets + .1 - u * .8, z + Math.sin(a) * r * u); mm.compose(pos, q.identity(), one.setScalar(.09 + .08 * (1 - u))); gouttes.setMatrixAt(i++, mm); } gouttes.instanceMatrix.needsUpdate = true; } }
    for (let i = 0; i < NB; i++) { const c = t / 19 + i * .37, u = c - Math.floor(c), a = t * .045 + i * 2.1, r = 36 + i * 5, y = -2.35 + 2.15 * Math.sin(Math.PI * clamp(u / .6)) ** .7 - 2.6 * smooth(.6, .8, u) * smooth(1, .85, u), pi = (u < .12 ? -.22 : u > .42 && u < .72 ? .42 * Math.sin((u - .42) / .3 * Math.PI) : 0); BA[i].set(188 + Math.cos(a) * r, y, -440 + Math.sin(a) * r); eu.set(pi, Math.atan2(-Math.sin(a), Math.cos(a)), 0, 'YXZ'); mm.compose(BA[i], q.setFromEuler(eu), one.setScalar(1)); baleines.setMatrixAt(i, mm); const w = clamp((u - .13) / .17), sx = -Math.sin(a) * 3.2, sz = Math.cos(a) * 3.2; for (let k = 0; k < NS; k++) { const v = clamp(w * 1.5 - k / NS * .5), g = v > 0 && v < 1 ? .55 * smooth(0, .15, v) * smooth(1, .4, v) * (.5 + k / NS) : 0; pos.set(BA[i].x + sx + (h2(k, i) - .5) * 2.4 * v, 1.2 + v * (1.5 + k / NS * 4), BA[i].z + sz + (h2(k, i + 9) - .5) * 2.4 * v); mm.compose(pos, q.identity(), one.setScalar(g)); souffles.setMatrixAt(i * NS + k, mm); } } baleines.instanceMatrix.needsUpdate = souffles.instanceMatrix.needsUpdate = true;
    { let i = 0; for (const [x, z, y, el, w] of CHUTES) for (let k = 0; k < NC; k++) { const c = t / 1.75 + k * .618, u = (c - Math.floor(c)), v = u * u * .75 + u * .25, a = h2(k, Math.floor(c)), s = smooth(0, .08, u) * smooth(1, .93, u); pos.set(x + (a - .5) * w * (1 + v * .12), y * (1 - v), z + el * Math.sqrt(v) + .3); mm.compose(pos, q.identity(), one.set(.09 + .1 * a, (.5 + v * 1.7) * s, .06)); traines.setMatrixAt(i++, mm); } traines.instanceMatrix.needsUpdate = true; }
    lucioles.visible = !!monde.nuit; if (lucioles.visible) { const g = gabian.position, d = Math.hypot(g.x - JX, g.z - JZ), dt = clamp(t - tav, 0, .1); essaim = clamp(essaim + (d < 52 ? .22 : -.3) * dt); const k = smooth(0, 1, essaim), bat = Math.sin(t * 1.5), ca = Math.cos(t * .1), sa = Math.sin(t * .1); for (let i = 0; i < NL; i++) { const r = 5 + 40 * Math.sqrt(h2(i, 1)), a = h2(i, 2) * 6.283 + t * (h2(i, 3) - .5) * .12, x = JX + Math.cos(a) * r + Math.sin(t * .7 + i) * 1.2, z = JZ + Math.sin(a) * r * .8 + Math.cos(t * .6 + i * 2) * 1.2, y = Math.max(0, height(x, z)) + .9 + h2(i, 4) * 6 + Math.sin(t + i * 3) * .5, [ox, oy, oz, ou] = oiseauL[i], u = clamp(k * 1.6 - h2(i, 5) * .6), w = i % 3 ? smooth(0, 1, u) : 0, by = oy + bat * ou * ou * 5; pos.set(lerp(x, JX + ox * ca - oz * sa + Math.sin(t * 2 + i) * .15, w), lerp(y, 12 + by, w), lerp(z, JZ + ox * sa + oz * ca, w)); mm.compose(pos, q.identity(), one.setScalar((.09 + .07 * w) * (.55 + .45 * Math.sin(t * 2.2 + i * 1.7)) + .02)); lucioles.setMatrixAt(i, mm); } lucioles.instanceMatrix.needsUpdate = true; } else essaim = 0;
    for (const m of mob.l) { if (m.userData.nuit) m.visible = !!monde.nuit; m.userData.anime(t, clamp(t - tav, 0, .1)); m.updateMatrixWorld(); } tav = t;
    boat.updateMatrixWorld();
  }
  const prise = new THREE.Mesh(fishGeo('#c9d6da', '#7f97a6', .9), material); prise.frustumCulled = false; prise.visible = false; prise.scale.set(.17, .19, .20); prise.position.set(.022, -.034, .238); prise.rotation.set(0, Math.PI / 2, .10, 'ZYX');   // en travers, pincé au bout du bec : la mandibule du haut reste visible
  gabian.tete.add(prise);
  const monde = { nuit: 0, baleines: BA, horloge: mob.horloge, statue: mob.statue, vaisseau: mob.vaisseau, cloche: mob.cloche, brume: 1, tremble: 0, jets: false, scene, iles, boat, gabian, objets, update, mobiles: mob.l, porte: mob.porte, ballon: mob.ballon, prise, envole: t => { if (t - envolee > 34) envolee = t; }, gronde: t => { if (t - reveil > 16) reveil = t; } }; return monde;
}

// carte du relief : hauteur + distance à la côte (pour l'écume et les traits parallèles au rivage)
export const CARTE = 1240, CARTE_Z = 35;
export function coastMap() {
  const N = 992, S = CARTE, d = new Float32Array(N * N * 4), D = new Float32Array(N * N).fill(1e9), H = new Float32Array(N * N), c = S / N;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = height((i + .5) * c - S / 2, (j + .5) * c - S / 2 + CARTE_Z);
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const h = H[j * N + i]; for (const o of [1, N, -1, -N]) { const q = H[j * N + i + o]; if (h * q < 0) D[j * N + i] = Math.min(D[j * N + i], Math.abs(h) / Math.abs(h - q)); } }
  const rel = (k, o, w) => { if (D[k + o] + w < D[k]) D[k] = D[k + o] + w; };
  for (let r = 0; r < 2; r++) { for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; rel(k, -1, 1); rel(k, -N, 1); rel(k, -N - 1, 1.41); rel(k, -N + 1, 1.41); } for (let j = N - 2; j > 0; j--) for (let i = N - 2; i > 0; i--) { const k = j * N + i; rel(k, 1, 1); rel(k, N, 1); rel(k, N + 1, 1.41); rel(k, N - 1, 1.41); } }
  for (let k = 0; k < N * N; k++) { d[k * 4] = H[k]; d[k * 4 + 1] = Math.min(D[k] * c, 200) * (H[k] > 0 ? -1 : 1); d[k * 4 + 3] = 1; }
  for (let i = 0; i < N; i++) for (const k of [i, (N - 1) * N + i, i * N, i * N + N - 1]) d[k * 4 + 1] = 150;
  { const V = ILES[8]; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + .5) * c - S / 2, z = (j + .5) * c - S / 2 + CARTE_Z, r = Math.hypot(x - V.x, z - V.z); if (r > 130) continue; let q = Math.max(9, r - 58); for (const [a, b, w, e] of ILOTS) q = Math.min(q, Math.max(.9, Math.hypot(Math.max(0, Math.abs(x - V.x - a) - w / 2), Math.max(0, Math.abs(z - V.z - b) - e / 2)) + .9)); const o = (j * N + i) * 4 + 1; d[o] = Math.min(d[o], q); } }   // les quais calment l'eau
  for (const g of GROTTES) for (let j = Math.floor((g.b[1] - CARTE_Z + S / 2) / c); j <= (g.b[3] - CARTE_Z + S / 2) / c; j++) for (let i = Math.floor((g.b[0] + S / 2) / c); i <= (g.b[2] + S / 2) / c; i++) H[j * N + i] = pleine((i + .5) * c - S / 2, (j + .5) * c - S / 2 + CARTE_Z);   // la carte du carnet ne trahit pas les grottes
  coastMap.H = H; coastMap.N = N; const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
// bruit répétable : R, G nuages doux · B grain fin · A blanc
export function noiseTex() {
  const N = 512, d = new Uint8Array(N * N * 4), G = (s, f) => { const g = new Float32Array(f * f); for (let i = 0; i < f * f; i++) g[i] = rnd(); return (x, y) => { x = x / N * f; y = y / N * f; const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const q = (a, b) => g[(a % f) + (b % f) * f]; return lerp(lerp(q(i, j), q(i + 1, j), u), lerp(q(i, j + 1), q(i + 1, j + 1), u), v); }; };
  const a = [8, 16, 32, 64, 128].map(f => G(0, f)), b = [8, 16, 32, 64, 128].map(f => G(1, f)), c = [128, 256].map(f => G(2, f)), W = [.42, .26, .16, .1, .06];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = (y * N + x) * 4; let r = 0, g = 0; for (let i = 0; i < 5; i++) { r += a[i](x, y) * W[i]; g += b[i](x, y) * W[i]; } d[k] = clamp((r - .5) * 1.7 + .5) * 255; d[k + 1] = clamp((g - .5) * 1.7 + .5) * 255; d[k + 2] = (c[0](x, y) * .5 + c[1](x, y) * .5) * 255; d[k + 3] = rnd() * 255; }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
export { seme, rochers, windowAt, T, mul, box, cyl, sph, cone, tore, tris, between, loft, prism, BLOB, BLOBL, ROCK, R, pick, pente, house, pine, cypress, bush, perche, newId, VOUTE };
