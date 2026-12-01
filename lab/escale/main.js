// ──── 00-base.js
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// ════════════════════════════════════════════════════════════════════
//  Escale : une île méditerranéenne, la mer autour, les fonds dessous.
//  Base : bruit, aléatoire, petites aides, et le brouillard « eau / air » commun à tous les matériaux.
// ════════════════════════════════════════════════════════════════════
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let rnd = mulberry32(1937);
const R = (a = 0, b = 1) => a + (b - a) * rnd();
const RI = (a, b) => Math.floor(R(a, b + 1));
const pick = arr => arr[Math.floor(rnd() * arr.length)];
const perm = new Uint8Array(512);
function seedNoise(seed) {
  const r = mulberry32(seed * 7 + 3), p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
}
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function g2(h, x, y) { switch (h & 7) { case 0: return x + y; case 1: return -x + y; case 2: return x - y; case 3: return -x - y; case 4: return x; case 5: return -x; case 6: return y; default: return -y; } }
function noise(x, y) {
  const fx = Math.floor(x), fy = Math.floor(y), X = fx & 255, Y = fy & 255; x -= fx; y -= fy;
  const u = fade(x), v = fade(y), a = perm[X] + Y, b = perm[X + 1] + Y;
  return lerp(lerp(g2(perm[a], x, y), g2(perm[b], x - 1, y), u), lerp(g2(perm[a + 1], x, y - 1), g2(perm[b + 1], x - 1, y - 1), u), v) * 0.75;
}
function fbm(x, y, o = 4) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * noise(x * f, y * f); f *= 2.03; a *= 0.5; } return s * 1.6; }
function ridged(x, y, o = 4) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * (1 - Math.abs(noise(x * f, y * f) * 1.6)); f *= 2.03; a *= 0.5; } return s; }
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const $ = id => document.getElementById(id);
const TAU = Math.PI * 2;
const segDist = (px, pz, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = clamp(((px - ax) * dx + (pz - az) * dz) / l2);
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
};
seedNoise(11);

// ── Uniforms partagés par tous les matériaux (temps, soleil, état sous l'eau)
const U = {
  wfTime: { value: 0 }, wfSun: { value: new THREE.Vector3(0.4, 0.7, 0.3) }, wfSunCol: { value: new THREE.Color(1, 1, 1) },
  wfWindK: { value: 1 }, wfUnder: { value: 0 }, wfDeep: { value: new THREE.Color(0.02, 0.15, 0.25) }, wfWind: { value: new THREE.Vector2(1, 0) },
};
// Coefficients de l'eau de Méditerranée (par mètre) : le rouge disparaît vite, le bleu porte loin.
// WABS : lumière du soleil qui descend · WEXT : extinction le long du regard sous l'eau
const WATER_GLSL = /* glsl */`
const vec3 WABS = vec3(0.30, 0.060, 0.032);
const vec3 WEXT = vec3(0.30, 0.052, 0.038);
float wHash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
// caustiques : motif itératif tuilable (période 4π/s), deux couches pour casser la répétition
float causL(vec2 p, float t){
  p = mod(p, 6.28318) - 250.;
  vec2 i = p; float c = 1.;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1. - 3.5 / float(n + 1));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1. / length(vec2(p.x / (sin(i.x + tt) / 0.005), p.y / (cos(i.y + tt) / 0.005)));
  }
  c /= 4.; c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.);
}
// direction du soleil vue sous l'eau (réfractée : plus verticale, cône de Snell)
vec3 sunUnder(vec3 s){ float h = length(s.xz), sw = clamp(h / 1.333, 0., 0.75); return vec3(s.x / (h + 1e-4) * sw, sqrt(1. - sw * sw), s.z / (h + 1e-4) * sw); }
// lumière diffusée par l'eau vers l'œil : plus claire vers la surface, halo vers le soleil, plus sombre et plus bleue en profondeur
vec3 uwScatter(vec3 rd, float y, vec3 deep, vec3 sun, vec3 sunCol){
  float up = smoothstep(-0.85, 0.95, rd.y);
  vec3 c = deep * (0.3 + 1.3 * up * up * up);
  float m = max(dot(rd, sunUnder(sun)), 0.);
  c += deep * (pow(m, 6.) * 1.1 + pow(m, 48.) * 2.2) * clamp(sunCol.g, 0., 1.5);
  return c * exp(WABS * min(y, 0.) * 0.85);
}
float caustics(vec2 p, float t){ return causL(p * 0.42, t * 0.55) * 0.65 + causL(p * 0.7 + 3.1, t * 0.7 + 2.) * 0.45; }
`;
// ── Brouillard remplacé : dans l'air une brume de chaleur, dans l'eau une absorption par canal.
//    Sous la surface, la lumière du jour s'atténue avec la profondeur et les caustiques dansent sur tout ce qui est éclairé.
THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
  varying float vFogDepth; varying vec3 vFogWP;
#endif`;
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  { vec4 fwp = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      fwp = instanceMatrix * fwp;
    #endif
    vFogWP = (modelMatrix * fwp).xyz; }
#endif`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogWP;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear; uniform float fogFar;
  #endif
  uniform float wfTime, wfUnder; uniform vec3 wfSun, wfSunCol, wfDeep;
  ${WATER_GLSL}
#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
{
  vec3 col = gl_FragColor.rgb;
  float wy = vFogWP.y;
  if (wy < 0.15) {
    float dd = max(-wy, 0.);
    #ifdef WCAUS
    {
      vec2 cp = vFogWP.xz - wfSun.xz / max(wfSun.y, 0.2) * dd * 0.75;
      float nl = max(dot(normal, normalize((viewMatrix * vec4(wfSun, 0.)).xyz)), 0.);
      float k = caustics(cp, wfTime) * smoothstep(0.15, -0.35, wy) * exp(-dd * 0.045) * (0.35 + 0.65 * nl);
      col += diffuseColor.rgb * wfSunCol * k * 1.5;
    }
    #endif
    col *= exp(-WABS * dd);
  }
  vec3 ray = vFogWP - cameraPosition; float L = length(ray);
  if (wfUnder > 0.5) {
    float Lw = L;
    if (wy > 0.) Lw = L * clamp(-cameraPosition.y / max(wy - cameraPosition.y, 1e-3), 0., 1.);
    vec3 T = exp(-WEXT * Lw), rd = ray / max(L, 1e-3);
    float ym = min(cameraPosition.y + (min(wy, 0.) - cameraPosition.y) * min(0.5, 8. / max(L, 1.)), 0.);   // la diffusion vient surtout des premiers mètres
    col = col * T + uwScatter(rd, ym, wfDeep, wfSun, wfSunCol) * (1. - T);
  } else if (wy > -0.3) {
    #ifdef FOG_EXP2
      float f = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      float f = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    col = mix(col, fogColor, f);
  }
  gl_FragColor.rgb = col;
}
#endif`;

// ──── 01-monde.js
// ════════════════════════════════════════════════════════════════════
//  Le monde : une grande île calcaire (calanques au sud, crique de sable au nord-est),
//  quelques îlots, et les fonds : plage en pente douce, herbiers de posidonie, roches, tombant au large.
//  Tout est calculé une fois dans une grille de 1 m (HN × HN), lue ensuite par interpolation.
// ════════════════════════════════════════════════════════════════════
const HN = 1024, HO = -512, HC = 1;        // grille : HN cases de HC m à partir de HO
const DEEP = -62;                           // fond du large
const WADE = -0.95;                         // plus profond : on nage
const HMAP = new Float32Array(HN * HN);     // hauteur du sol (0 = niveau moyen de la mer)
const ROCK = new Uint8Array(HN * HN);       // 0..255 : roche (sous l'eau surtout)
const POSI = new Uint8Array(HN * HN);       // 0..255 : herbier de posidonie
const PATH = new Uint8Array(HN * HN);       // 0..255 : sentier
const COVE = { x: 64, z: -112, r: 34 };     // la crique de départ (nord-est)
const ISLETS = [
  { id: 'phare', x: 252, z: -26, r: 24, h: 10, cliff: 1 },
  { id: 'moine1', x: 58, z: 158, r: 7, h: 13, cliff: 1 },
  { id: 'moine2', x: 79, z: 171, r: 5, h: 9, cliff: 1 },
  { id: 'sable', x: -238, z: -128, r: 30, h: 2.6, cliff: 0 },
  { id: 'roc', x: -176, z: 146, r: 17, h: 7, cliff: 0.8 },
  { id: 'ecueil', x: 196, z: 112, r: 4, h: 1.2, cliff: 0.6 },
];
// calanques : bras de mer étroits creusés dans les falaises du sud (du large vers l'intérieur)
const CALANQUES = [
  { pts: [[-72, 150], [-66, 110], [-57, 78], [-61, 50], [-55, 34]], w: [24, 15, 10, 7, 4] },
  { pts: [[14, 150], [20, 112], [12, 82], [5, 62]], w: [20, 12, 8, 4] },
  { pts: [[122, 132], [110, 96], [97, 72], [90, 58]], w: [18, 11, 7, 4] },
];
const hIdx = (i, j) => j * HN + i;
function sampleGrid(A, x, z) {
  const fx = (x - HO) / HC - 0.5, fz = (z - HO) / HC - 0.5;
  let i = Math.floor(fx), j = Math.floor(fz); const tx = fx - i, tz = fz - j;
  if (i < 0 || j < 0 || i >= HN - 1 || j >= HN - 1) return null;
  const k = j * HN + i;
  return lerp(lerp(A[k], A[k + 1], tx), lerp(A[k + HN], A[k + HN + 1], tx), tz);
}
function maskAt(A, x, z) { const v = sampleGrid(A, x, z); return v === null ? 0 : v / 255; }
function normalAt(x, z, e = 0.6) {
  const hx = terrainH(x + e, z) - terrainH(x - e, z), hz = terrainH(x, z + e) - terrainH(x, z - e);
  return V(-hx, 2 * e, -hz).normalize();
}

// ── champ « terre » de l'île principale : > 0 sur la terre (≈ distance au rivage en mètres)
// distance (m) au bord d'un bras de calanque : négative dedans (de l'eau), le chenal serpente un peu
function calanqueCut(x, z) {
  let best = 1e9;
  const mx = x + noise(x * 0.03 + 7, z * 0.03) * 6;
  for (const c of CALANQUES) for (let s = 0; s < c.pts.length - 1; s++) {
    const [ax, az] = c.pts[s], [bx, bz] = c.pts[s + 1];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = clamp(((mx - ax) * dx + (z - az) * dz) / l2);
    const d = Math.hypot(mx - ax - dx * t, z - az - dz * t), w = lerp(c.w[s], c.w[s + 1], t) * (1 + 0.22 * noise(x * 0.07, z * 0.07));
    best = Math.min(best, d - w);
  }
  return best;
}
function islandField(x, z) {
  const wx = x + fbm(x * 0.006 + 3.1, z * 0.006 - 1.7, 3) * 38, wz = z + fbm(x * 0.006 - 5.3, z * 0.006 + 2.2, 3) * 38;
  const ex = wx / 172, ez = (wz + 8) / 112;
  let d = (1 - Math.sqrt(ex * ex + ez * ez)) * 120;
  d += fbm(x * 0.028, z * 0.028, 3) * 9;
  // crique de départ : une baie ronde ouverte vers le nord
  const cd = Math.hypot(x - COVE.x, (z - COVE.z) * 1.15);
  d = Math.min(d, (cd - COVE.r) * 1.2 + fbm(x * 0.05, z * 0.05, 2) * 4);
  d = Math.min(d, calanqueCut(x, z) * 1.1);
  return d;
}
// falaise (1) ou côte douce (0) : falaises au sud et à l'ouest, plages et criques au nord-est
function cliffAt(x, z) {
  let c = smooth(-30, 70, z * 0.9 - x * 0.35 + fbm(x * 0.01 + 9, z * 0.01, 2) * 60);
  c = Math.max(c, smooth(-90, -150, x) * 0.8);
  c *= smooth(COVE.r + 4, COVE.r + 40, Math.hypot(x - COVE.x, z - COVE.z));
  return clamp(c);
}
function islandH(x, z) {
  const d = islandField(x, z), cf = cliffAt(x, z);
  const n = fbm(x * 0.02 + 7, z * 0.02 - 3, 4), rg = ridged(x * 0.012, z * 0.012, 3);
  if (d > 0) {
    // massif calcaire : collines arrondies, crêtes, petit plateau
    const hill = 46 * Math.pow(smooth(0, 95, d), 1.15) * (0.55 + 0.5 * rg) + n * 4 * smooth(0, 20, d);
    const beach = Math.min(d * 0.09, 1.3) + smooth(6, 34, d) * 2.5;
    // falaise : le pied avance et recule (contreforts, couloirs), la paroi monte par ressauts séparés de vires
    const jag = cf * ((ridged(x * 0.05 + 3, z * 0.05 - 2, 3) - 0.55) * 10 + noise(x * 0.19, z * 0.19) * 2.4);
    const dc = d + jag, W = 2.2 + (1 - cf) * 4 + cf * 6;
    const u = clamp(dc / W), K = 3;
    const uu = u * K + noise(x * 0.08 + 1, z * 0.08) * 0.35, fl = Math.floor(uu);
    const stair = clamp((fl + smooth(0.62, 1, uu - fl)) / K);
    const prof = lerp(smooth(0, 1, u), stair, smooth(0.4, 0.8, cf));
    const top = 9 + 9 * rg + n * 4;
    let cliff = top * prof + smooth(4 + W, 26 + W, dc) * 4;
    // éboulis au pied : un cône de blocs adossé à la paroi
    const talus = cf * Math.max(0, 1 - Math.max(dc, 0) / 5) * (1.4 + 1.6 * (0.5 + 0.5 * noise(x * 0.23 + 4, z * 0.23))) * smooth(-2, 0.5, dc);
    cliff = Math.max(cliff, talus);
    return lerp(beach, cliff, cf) + hill;
  }
  const t = -d;
  const beachSea = -Math.min(t * 0.075, 2.2) - smooth(14, 80, t) * 9 - smooth(60, 140, t) * 6;
  let cliffSea = -(3.5 + t * 0.9) - smooth(0, 4, t) * 4;
  // sous l'eau : ici la paroi plonge, là un talus d'éboulis descend en pente (30–35°)
  const scree = smooth(-0.15, 0.25, noise(x * 0.03 + 5, z * 0.03 - 1));
  if (scree > 0) cliffSea = Math.max(cliffSea, lerp(-60, -0.9 - t * 0.62 + noise(x * 0.3, z * 0.3) * 1.2, scree));
  return lerp(beachSea, cliffSea, cf);
}
function isletH(it, x, z) {
  const dx = x - it.x, dz = z - it.z, a = Math.atan2(dz, dx);
  const rr = it.r * (1 + 0.22 * noise(Math.cos(a) * 1.3 + it.x, Math.sin(a) * 1.3 + it.z) + 0.08 * noise(x * 0.15, z * 0.15));
  const d = Math.hypot(dx, dz) / rr;           // 1 = rivage
  if (it.cliff > 0.5) {
    const top = it.h * (1 - 0.35 * smooth(0.2, 1, d)) + noise(x * 0.2, z * 0.2) * 1.2;
    if (d < 1) return lerp(top, 1.5, smooth(0.86, 1, d) * 0.3) ;
    return -5 - (d - 1) * it.r * 0.9 - Math.max(0, d - 2.5) * it.r;
  }
  // îlot bas : plage tout autour
  if (d < 1) return it.h * (1 - d * d) + 0.2 + noise(x * 0.1, z * 0.1) * 0.4;
  return 0.2 - (d - 1) * it.r * 0.35 - Math.max(0, d - 2.5) * it.r * 0.5;
}
function seaFloor(x, z) {
  // plateau entre −13 et −24 m, ondulé ; tombant vers le large
  const r = Math.hypot(x / 1.25, z);
  let f = -15 - fbm(x * 0.008, z * 0.008, 3) * 6;
  f -= smooth(230, 360, r + fbm(x * 0.01, z * 0.01, 2) * 40) * 10;
  return Math.max(f, DEEP);
}
function generateWorld() {
  const t0 = performance.now();
  for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) {
    const x = HO + (i + 0.5) * HC, z = HO + (j + 0.5) * HC, k = j * HN + i;
    let h = islandH(x, z);
    for (const it of ISLETS) if (Math.abs(x - it.x) < it.r * 7 + 40 && Math.abs(z - it.z) < it.r * 7 + 40) h = Math.max(h, isletH(it, x, z));
    const floor = seaFloor(x, z);
    // récifs : crêtes rocheuses sur le plateau, plus nombreuses au pied des falaises
    let rock = 0;
    if (h < -3) {
      const rn = ridged(x * 0.035 + 4, z * 0.035, 3), patch = smooth(0.05, 0.35, fbm(x * 0.012 - 6, z * 0.012 + 2, 2) + cliffAt(x, z) * 0.3);
      const bump = Math.max(0, rn - 0.62) * 22 * patch;
      h = Math.max(h, floor) + bump;
      rock = clamp(bump * 0.6 + patch * 0.15);
    } else h = Math.max(h, floor);
    // pied des falaises sous l'eau : éboulis rocheux
    if (h < 0 && h > -20) rock = Math.max(rock, cliffAt(x, z) * smooth(0, -6, h) * smooth(-30, -8, h));
    ROCK[k] = rock * 255;
    // posidonie : prairies entre −3 et −28 m sur le sable, découpées par des chenaux (« intermattes »)
    if (h < -2.5 && h > -30 && rock < 0.4) {
      const m = fbm(x * 0.03 + 11, z * 0.03 - 4, 3) + fbm(x * 0.11, z * 0.11, 2) * 0.25;
      const p = smooth(0.0, 0.12, m) * smooth(-2.5, -5, h) * smooth(-30, -24, h);
      POSI[k] = p * 255;
      h += p * 0.7;   // la « matte » surélève l'herbier
    }
    HMAP[k] = h;
  }
  // l'île de départ se fond dans le monde généré (même relief et mêmes masques au-delà de 490 m)
  for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) {
    const x = HO + (i + 0.5) * HC, z = HO + (j + 0.5) * HC, r = Math.hypot(x, z), k = j * HN + i;
    if (r < START_R0) continue;
    const t = smooth(START_R0, START_R1, r), p = procSample(x, z);
    HMAP[k] = lerp(HMAP[k], p.h, t); ROCK[k] = lerp(ROCK[k], p.rock * 255, t); POSI[k] = lerp(POSI[k], p.posi * 255, t);
  }
  planSites();
  console.log(`monde : ${Math.round(performance.now() - t0)} ms`);
}
// ── aplanir un disque (maison, chapelle) : moyenne pondérée vers une hauteur cible
function flatten(cx, cz, r, y, edge = 4) {
  for (let j = Math.floor((cz - r - edge - HO) / HC); j <= Math.ceil((cz + r + edge - HO) / HC); j++)
    for (let i = Math.floor((cx - r - edge - HO) / HC); i <= Math.ceil((cx + r + edge - HO) / HC); i++) {
      if (i < 0 || j < 0 || i >= HN || j >= HN) continue;
      const x = HO + (i + 0.5) * HC, z = HO + (j + 0.5) * HC, d = Math.hypot(x - cx, z - cz), k = j * HN + i;
      const w = 1 - smooth(r, r + edge, d); HMAP[k] = lerp(HMAP[k], y, w);
    }
}
// ── lieux : plage de la crique, ponton, cabanon, chapelle au sommet, phare, épave, arche
const SITE = {};
function rayToLand(x0, z0, dx, dz, maxD = 200, minH = 0.25) {
  for (let t = 0; t < maxD; t += 0.5) { const x = x0 + dx * t, z = z0 + dz * t; if (terrainH(x, z) > minH) return { x, z, t }; }
  return null;
}
function planSites() {
  // plage de la crique : du centre de la baie vers le sud-ouest (vers l'intérieur de l'île)
  const dir = V(-COVE.x * 0.4, 0, -COVE.z).normalize();
  const b = rayToLand(COVE.x, COVE.z, dir.x, dir.z);
  SITE.beach = b;
  // ponton : part de la plage vers le large, un peu sur le côté
  const side = V(-dir.z, 0, dir.x);
  const j0 = { x: b.x + side.x * 9 - dir.x * 1, z: b.z + side.z * 9 - dir.z * 1 };
  const j0b = rayToLand(j0.x - dir.x * 20, j0.z - dir.z * 20, dir.x, dir.z) || j0;
  SITE.jetty = { a: { x: j0b.x - dir.x * 2, z: j0b.z - dir.z * 2 }, b: { x: j0b.x - dir.x * 24, z: j0b.z - dir.z * 24 }, dir: { x: -dir.x, z: -dir.z }, y: 0.85 };
  // cabanon : derrière la plage
  const hx = b.x + dir.x * 16 - side.x * 6, hz = b.z + dir.z * 16 - side.z * 6;
  flatten(hx, hz, 5, Math.max(1.6, terrainH(hx, hz)));
  SITE.house = { x: hx, z: hz, y: terrainH(hx, hz), ry: Math.atan2(-dir.x, -dir.z) };
  // chapelle : point le plus haut de l'île principale
  let best = { h: -1 };
  for (let z = -90; z < 90; z += 2) for (let x = -150; x < 150; x += 2) { const h = terrainH(x, z); if (h > best.h) best = { x, z, h }; }
  flatten(best.x, best.z, 6, best.h - 0.6, 6);
  SITE.chapel = { x: best.x, z: best.z, y: terrainH(best.x, best.z) };
  // sentier : de la plage à la chapelle, en lacets doux (descente de gradient sur la pente)
  const path = [{ x: b.x + dir.x * 4, z: b.z + dir.z * 4 }];
  let p = { ...path[0] };
  for (let s = 0; s < 400; s++) {
    const tx = SITE.chapel.x - p.x, tz = SITE.chapel.z - p.z, L = Math.hypot(tx, tz); if (L < 5) break;
    // on cherche la direction qui monte doucement vers la chapelle
    let bestA = 0, bestS = 1e9; const base = Math.atan2(tz, tx), h0 = terrainH(p.x, p.z);
    for (let k = -6; k <= 6; k++) {
      const a = base + k * 0.18, nx = p.x + Math.cos(a) * 3, nz = p.z + Math.sin(a) * 3;
      const sl = Math.abs(terrainH(nx, nz) - h0) / 3, sc = Math.max(0, sl - 0.16) * 10 + Math.abs(k) * 0.05 + (terrainH(nx, nz) < 0.6 ? 9 : 0);
      if (sc < bestS) { bestS = sc; bestA = a; }
    }
    p = { x: p.x + Math.cos(bestA) * 3, z: p.z + Math.sin(bestA) * 3 }; path.push(p);
  }
  path.push({ x: SITE.chapel.x, z: SITE.chapel.z });
  SITE.path = path;
  // creuse légèrement le sentier et marque-le
  for (let s = 0; s < path.length - 1; s++) {
    const a = path[s], c = path[s + 1];
    for (let t = 0; t <= 1; t += 0.2) {
      const x = lerp(a.x, c.x, t), z = lerp(a.z, c.z, t);
      for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) {
        const i = Math.floor((x - HO) / HC) + di, j = Math.floor((z - HO) / HC) + dj; if (i < 0 || j < 0 || i >= HN || j >= HN) continue;
        const d = Math.hypot(HO + (i + 0.5) * HC - x, HO + (j + 0.5) * HC - z), k = j * HN + i;
        PATH[k] = Math.max(PATH[k], smooth(2.6, 0.6, d) * 255);
      }
    }
  }
  // phare sur l'îlot est, épave au fond, arche près des falaises
  const ph = ISLETS[0]; let pb = { h: -1 };
  for (let z = ph.z - 10; z < ph.z + 10; z += 1) for (let x = ph.x - 10; x < ph.x + 10; x += 1) { const h = terrainH(x, z); if (h > pb.h) pb = { x, z, h }; }
  flatten(pb.x, pb.z, 3, pb.h, 3);
  SITE.lighthouse = { x: pb.x, z: pb.z, y: terrainH(pb.x, pb.z) };
  SITE.wreck = findSpot(150, 70, -26, -17, 160) || findSpot(150, 70, -30, -12, 200) || { x: 160, z: 60 };
  SITE.wreck.y = terrainH(SITE.wreck.x, SITE.wreck.z);
  SITE.arch = findSpot(-20, 138, -13, -7, 50) || { x: -20, z: 150 };
  SITE.arch.y = terrainH(SITE.arch.x, SITE.arch.z);
  SITE.amphoras = findSpot(-130, -60, -20, -12, 80) || { x: -150, z: -90 };
}
// cherche près de (x, z) un fond entre hMin et hMax, sur du sable plat
function findSpot(x, z, hMin, hMax, rad) {
  for (let r = 0; r < rad; r += 2) for (let a = 0; a < TAU; a += 0.4) {
    const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, h = terrainH(px, pz);
    if (h > hMin && h < hMax && normalAt(px, pz, 2).y > 0.96 && maskAt(ROCK, px, pz) < 0.2) return { x: px, z: pz };
  }
  return null;
}

// ──── 01b-procedural.js
// ════════════════════════════════════════════════════════════════════
//  Le monde autour de l'île de départ : généré à partir d'une graine (?graine=1234), sans limite.
//  • Îles : une cellule de 520 m sur deux environ en porte une (petite, moyenne ou grande), parfois entourée
//    d'îlots. Quatre caractères : sable (basse, plages), roc (falaises), mont (sommet pointu), plateau (table à falaises).
//  • Fonds : profondeur de fond qui ondule à grande échelle, puis des « provinces » qui se mélangent :
//    dorsales rocheuses, canyons, terrasses en gradins, champs de dunes, récifs, pitons isolés qui montent
//    presque à la surface, hauts-fonds.
//  L'île de départ (grille fixe de 01-monde) se fond dans ce monde entre 400 et 490 m du centre.
// ════════════════════════════════════════════════════════════════════
const SEED = (() => { const g = new URLSearchParams(location.search).get('graine'); const n = parseInt(g, 10); return Number.isFinite(n) ? n : 1937; })();
const perm2 = new Uint8Array(512);
{ const r = mulberry32(SEED * 13 + 7), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) perm2[i] = p[i & 255]; }
function pn(x, y) {
  const fx = Math.floor(x), fy = Math.floor(y), X = fx & 255, Y = fy & 255; x -= fx; y -= fy;
  const u = fade(x), v = fade(y), a = perm2[X] + Y, b = perm2[X + 1] + Y;
  return lerp(lerp(g2(perm2[a], x, y), g2(perm2[b], x - 1, y), u), lerp(g2(perm2[a + 1], x, y - 1), g2(perm2[b + 1], x - 1, y - 1), u), v) * 0.75;
}
function pfbm(x, y, o = 4) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * pn(x * f, y * f); f *= 2.03; a *= 0.5; } return s * 1.6; }
function pridged(x, y, o = 3) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * (1 - Math.abs(pn(x * f, y * f) * 1.6)); f *= 2.03; a *= 0.5; } return s; }
const hashI = (i, j, k = 0) => { let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(k + SEED | 0, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
const START_R0 = 330, START_R1 = 480;     // fondu entre l'île de départ et le monde généré

// ── îles (une par cellule au plus, plus ses îlots satellites)
const CI = 520, ICELLS = new Map();
function cellIslands(i, j) {
  const k = i * 65536 + j; let L = ICELLS.get(k); if (L) return L;
  L = []; const r = mulberry32(hashI(i, j, 1));
  const cx = (i + 0.5) * CI, cz = (j + 0.5) * CI;
  if (Math.hypot(cx, cz) > 820 && r() < 0.62) {
    const u = r(), R = u < 0.55 ? 18 + r() * 28 : u < 0.88 ? 50 + r() * 70 : 130 + r() * 70;
    const t = r(), type = R < 48 ? (t < 0.45 ? 'roc' : t < 0.75 ? 'sable' : 'mont') : R < 125 ? (t < 0.3 ? 'roc' : t < 0.55 ? 'sable' : t < 0.8 ? 'mont' : 'plateau') : (t < 0.45 ? 'mont' : t < 0.75 ? 'plateau' : 'roc');
    const x = (i + 0.25 + r() * 0.5) * CI, z = (j + 0.25 + r() * 0.5) * CI;
    const isl = mkIsland(x, z, R, type, r); L.push(isl);
    // îlots autour des îles moyennes et grandes
    if (R > 45) for (let n = Math.floor(r() * 4); n > 0; n--) {
      const a = r() * TAU, d = R * (1.7 + r() * 1.1), rr = 8 + r() * Math.min(26, R * 0.25);
      L.push(mkIsland(x + Math.cos(a) * d, z + Math.sin(a) * d, rr, r() < 0.6 ? 'roc' : 'sable', r));
    }
  }
  ICELLS.set(k, L); return L;
}
function mkIsland(x, z, R, type, r) {
  const H = type === 'sable' ? 1.6 + R * 0.03 + r() * 1.5 : type === 'roc' ? 6 + R * 0.12 + r() * 6 : type === 'mont' ? 12 + R * 0.42 * (0.7 + r() * 0.5) : 10 + R * 0.16 + r() * 8;
  const asp = 0.5 + r() * 0.5, rot = r() * Math.PI;   // allongement et orientation
  return { x, z, R, type, H, s: r() * 100, asp, ca: Math.cos(rot), sa: Math.sin(rot), reach: R * 2.8, cliff: type === 'roc' || type === 'plateau' ? 1 : type === 'mont' ? 0.45 : 0 };
}
// hauteur d'une île en (x, z) ; -999 hors d'influence. Le dessous continue en pente jusqu'au fond.
function islandAt(it, x, z) {
  const ux = x - it.x, uz = z - it.z;
  if (Math.abs(ux) > it.reach || Math.abs(uz) > it.reach) return -999;
  // repère de l'île : on étire selon son grand axe (îles longues, presqu'îles)
  const dx = ux * it.ca + uz * it.sa, dz = (-ux * it.sa + uz * it.ca) / it.asp, d = Math.hypot(dx, dz);
  if (d > it.reach) return -999;
  const a = Math.atan2(dz, dx), s = it.s;
  const Rt = it.R * (1 + 0.3 * pn(Math.cos(a) * 1.3 + s, Math.sin(a) * 1.3 - s) + 0.12 * pn(Math.cos(a) * 3.1 - s, Math.sin(a) * 3.1 + s) + 0.06 * pn(x * 0.03 + s, z * 0.03));
  const t = d / Rt, H = it.H;
  let h;
  if (t < 1) {
    const q = 1 - t, rg = pridged(x * 0.012 + s, z * 0.012, 3), n = pfbm(x * 0.03 + s, z * 0.03 - s, 3);
    if (it.type === 'sable') h = H * (1 - t * t) * (0.8 + 0.3 * n) + 0.25 + Math.min(q * Rt * 0.08, 0.6);
    else if (it.type === 'roc') h = H * Math.pow(smooth(0, 0.22, q), 0.6) * (0.65 + 0.45 * rg) + n * 1.2;
    else if (it.type === 'mont') h = Math.min(q * Rt * 0.07, 1.2) + H * Math.pow(smooth(0.04, 1, q), 1.35) * (0.7 + 0.45 * rg) + n * 1.5;
    else h = H * smooth(0, 0.14, q) * (0.92 + 0.08 * n) + Math.max(0, rg - 0.7) * 6;
  } else {
    const e = t - 1;
    h = it.cliff > 0.5 ? -(3 + e * Rt * 0.9) : it.type === 'mont' ? -(1 + e * Rt * 0.45) : -(e * Rt * 0.12 + e * e * Rt * 0.35);
  }
  return lerp(h, -200, smooth(it.reach * 0.75, it.reach, d));
}
// pitons : une cellule de 300 m sur quatre a un pic sous-marin
const CP = 300;
function pinnacleAt(x, z) {
  const i = Math.floor(x / CP), j = Math.floor(z / CP); let best = -999, rock = 0;
  for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
    const r = mulberry32(hashI(a, b, 2)); if (r() > 0.27) continue;
    const px = (a + 0.2 + r() * 0.6) * CP, pz = (b + 0.2 + r() * 0.6) * CP, top = -(1.5 + r() * 12), rad = 14 + r() * 30;
    const d = Math.hypot(x - px, z - pz) / (rad * (1 + 0.3 * pn(x * 0.05 + a, z * 0.05 + b)));
    if (d > 4) continue;
    const h = top - Math.pow(d, 1.6) * rad * 0.55;
    if (h > best) { best = h; rock = smooth(3, 0.5, d); }
  }
  return [best, rock];
}
// échantillon complet : hauteur + masques (roche, posidonie, falaise)
const PS = { h: 0, rock: 0, posi: 0, cliff: 0 };
function procSample(x, z, out = PS) {
  // fond du large : profondeur de base qui ondule très lentement
  const wx = x + pfbm(x * 0.0012 + 3, z * 0.0012, 2) * 260, wz = z + pfbm(x * 0.0012 - 4, z * 0.0012 + 9, 2) * 260;
  const b0 = pfbm(wx * 0.0006, wz * 0.0006, 3) + pfbm(wx * 0.0021 + 7, wz * 0.0021, 2) * 0.35;
  const base = -18 + b0 * 62;                                                        // ≈ −2 … −60 : hauts plateaux et fosses
  const prov = pfbm(wx * 0.0011 + 50, wz * 0.0011, 2), prov2 = pfbm(wx * 0.0011 - 30, wz * 0.0011 + 70, 2);
  let h = base, rock = 0;
  // terrasses en gradins (quand prov ≈ 0)
  const kT = smooth(0.28, 0.05, Math.abs(prov));
  if (kT > 0) { const st = 7, f = h / st, q = Math.floor(f), fr = f - q; h = lerp(h, (q + Math.pow(smooth(0.25, 0.75, fr), 3)) * st, kT); }
  // dorsales rocheuses (prov > 0)
  const kR = smooth(0.05, 0.35, prov);
  if (kR > 0) { const rg = pridged(wx * 0.0042, wz * 0.0042, 4); const up = smooth(0.55, 0.95, rg) * 22 * kR; h += up; rock = Math.max(rock, smooth(4, 12, up)); }
  // canyons sinueux (prov < 0)
  const kC = smooth(-0.05, -0.35, prov);
  if (kC > 0) { const v = Math.abs(pn(wx * 0.0026 + 9, wz * 0.0026)); h -= smooth(0.09, 0.0, v) * 18 * kC; rock = Math.max(rock, smooth(0.07, 0.03, v) * kC * 0.7); }
  // champs de dunes (prov2 > 0) : rides régulières de 20–30 m, crêtes asymétriques
  const kD = smooth(0.0, 0.3, prov2) * (1 - kR);
  if (kD > 0) { const ang = 0.7 + pn(x * 0.002, z * 0.002) * 0.8, u = (x * Math.cos(ang) + z * Math.sin(ang)) / 24 + pn(x * 0.01, z * 0.01) * 1.5; const s = u - Math.floor(u); h += (Math.pow(s, 2.2) - 0.35) * 2.6 * kD; }
  // récifs : bosses rocheuses de petite taille (prov2 < 0)
  const kF = smooth(-0.05, -0.35, prov2);
  if (kF > 0) { const b = Math.max(0, pridged(x * 0.03 + 4, z * 0.03, 3) - 0.64) * 16 * kF; h += b; rock = Math.max(rock, smooth(0.2, 1.5, b)); }
  // grain général du fond
  h += pfbm(x * 0.02, z * 0.02, 3) * 1.4;
  // pitons
  const [ph, pr] = pinnacleAt(x, z); if (ph > h) { h = ph; rock = Math.max(rock, pr); }
  if (h > -7) h = -7 + 5.6 * (1 - Math.exp(-(h + 7) / 5.6));   // hauts-fonds : le fond s'approche de −1,4 m sans jamais percer ni s'aplatir
  // îles
  let cliff = 0;
  const ci = Math.floor(x / CI), cj = Math.floor(z / CI);
  for (let a = ci - 1; a <= ci + 1; a++) for (let b = cj - 1; b <= cj + 1; b++) for (const it of cellIslands(a, b)) {
    if (Math.abs(x - it.x) > it.reach || Math.abs(z - it.z) > it.reach) continue;
    const ih = islandAt(it, x, z);
    if (ih > h) { h = ih; cliff = it.cliff; if (ih < 0) rock = Math.max(rock, it.cliff * smooth(-25, -3, ih)); }
  }
  h = Math.max(h, -80);
  // posidonie : prairies sur le sable entre −3 et −28 m
  const pm = pfbm(x * 0.025 + 11, z * 0.025 - 4, 3) + pfbm(x * 0.09, z * 0.09, 2) * 0.25;
  out.posi = h < -2.5 && h > -30 ? smooth(0.0, 0.14, pm) * smooth(-2.5, -5, h) * smooth(-30, -24, h) * (1 - rock) : 0;
  out.h = h + out.posi * 0.6; out.rock = clamp(rock); out.cliff = cliff;
  return out;
}
const procH = (x, z) => procSample(x, z).h;
// le monde entier : grille de l'île de départ au centre, monde généré ailleurs
const inStart = (x, z) => Math.abs(x) < HN / 2 - 3 && Math.abs(z) < HN / 2 - 3;
function worldH(x, z) { return inStart(x, z) ? sampleGrid(HMAP, x, z) : procH(x, z); }

// ════════════════════════════════════════════════════════════════════
//  Fenêtre « eau » qui suit le joueur : profondeur et distance au rivage tous les 2 m sur 1 024 m,
//  adressée en tore (texel = coordonnée modulo 512) : un tronçon qui arrive écrase celui qui part.
//  Sert au shader de l'eau (amortissement, rouleaux) et à la physique (shoreDist).
// ════════════════════════════════════════════════════════════════════
const WN = 512, WR = 2, WSPAN = WN * WR;
const WIN_H = new Float32Array(WN * WN).fill(-60), WIN_S = new Float32Array(WN * WN).fill(64), WIN_OWN = new Int32Array((WSPAN / 64) ** 2).fill(-1e9);
const winData = new Uint16Array(WN * WN * 4);
const tWorld = new THREE.DataTexture(winData, WN, WN, THREE.RGBAFormat, THREE.HalfFloatType);
tWorld.wrapS = tWorld.wrapT = THREE.RepeatWrapping; tWorld.minFilter = tWorld.magFilter = THREE.LinearFilter;
let winDirty = true;
{ const toH = THREE.DataUtils.toHalfFloat, a = toH(-60), b = toH(64), one = toH(1); for (let k = 0; k < WN * WN; k++) { winData[k * 4] = a; winData[k * 4 + 1] = b; winData[k * 4 + 3] = one; } }
const wmod = (n) => ((n % WN) + WN) % WN;
// remplit la fenêtre pour le tronçon (ci, cj) de 64 m : hauteurs à 2 m + distance au rivage (chanfrein, marge 32 m)
function fillWindow(ci, cj) {
  const M = 16, N = 32 + 2 * M, H = new Float32Array(N * N), D = new Float32Array(N * N);
  const tx0 = ci * 32 - M, tz0 = cj * 32 - M;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const h = worldH((tx0 + i + 0.5) * WR, (tz0 + j + 0.5) * WR); H[j * N + i] = h; D[j * N + i] = h > 0 ? 0 : 1e4; }
  const a = WR, b = WR * Math.SQRT2;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i; let d = D[k]; if (!d) continue; if (i) d = Math.min(d, D[k - 1] + a); if (j) { d = Math.min(d, D[k - N] + a); if (i) d = Math.min(d, D[k - N - 1] + b); if (i < N - 1) d = Math.min(d, D[k - N + 1] + b); } D[k] = d; }
  for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) { const k = j * N + i; let d = D[k]; if (!d) continue; if (i < N - 1) d = Math.min(d, D[k + 1] + a); if (j < N - 1) { d = Math.min(d, D[k + N] + a); if (i < N - 1) d = Math.min(d, D[k + N + 1] + b); if (i) d = Math.min(d, D[k + N - 1] + b); } D[k] = d; }
  const toH = THREE.DataUtils.toHalfFloat;
  for (let j = M; j < M + 32; j++) for (let i = M; i < M + 32; i++) {
    const k = j * N + i, w = wmod(tz0 + j) * WN + wmod(tx0 + i), s = Math.min(D[k], 64);
    WIN_H[w] = H[k]; WIN_S[w] = s; winData[w * 4] = toH(H[k]); winData[w * 4 + 1] = toH(s);
  }
  WIN_OWN[wmodC(cj) * (WSPAN / 64) + wmodC(ci)] = ci * 65536 + cj; winDirty = true;
}
const wmodC = (n) => { const m = WSPAN / 64; return ((n % m) + m) % m; };
function winHas(x, z) { const ci = Math.floor(x / 64), cj = Math.floor(z / 64); return WIN_OWN[wmodC(cj) * (WSPAN / 64) + wmodC(ci)] === ci * 65536 + cj; }
function winSample(A, x, z) {
  const fx = x / WR - 0.5, fz = z / WR - 0.5, i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
  const i0 = wmod(i), i1 = wmod(i + 1), j0 = wmod(j) * WN, j1 = wmod(j + 1) * WN;
  return lerp(lerp(A[j0 + i0], A[j0 + i1], tx), lerp(A[j1 + i0], A[j1 + i1], tx), tz);
}
// ── accès au sol pour tout le jeu
const NEAR = new Map();   // tronçons proches : grille de hauteur à 1 m (65²)
function terrainH(x, z) {
  if (inStart(x, z)) return sampleGrid(HMAP, x, z);
  const c = NEAR.get(Math.floor(x / 64) * 65536 + Math.floor(z / 64));
  if (c) {
    const fx = x - c.x0, fz = z - c.z0, i = Math.min(63, Math.floor(fx)), j = Math.min(63, Math.floor(fz)), tx = fx - i, tz = fz - j, g = c.g, k = j * 65 + i;
    return lerp(lerp(g[k], g[k + 1], tx), lerp(g[k + 65], g[k + 66], tx), tz);
  }
  return procH(x, z);
}
function shoreDist(x, z) { return winHas(x, z) ? winSample(WIN_S, x, z) : 64; }

// ──── 02-rendu.js
// ════════════════════════════════════════════════════════════════════
//  Rendu : scène, lumières, ciel, et le patch commun des matériaux (vent, ondulation sous l'eau)
// ════════════════════════════════════════════════════════════════════
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.autoClear = false;
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xcfe0ea, 0.0022);
const waterScene = new THREE.Scene();            // surface de l'eau, sillage, bulles : dessinés après la scène opaque
const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.3, 1400);
const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x9c8a6a, 1.2); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d6, 3.0);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
const SH = 46;
Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 1, far: 260 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; sun.shadow.radius = 2;
scene.add(sun, sun.target);
const sunDir = U.wfSun.value;

const NOISE_GLSL = /* glsl */`
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }`;
// Patch des matériaux Lambert :
//   wind  : balancement au vent (proportionnel à la hauteur dans l'objet)
//   sway  : ondulation sous l'eau (herbiers, gorgones) — la houle pousse d'avant en arrière
//   fish  : nage (ondulation latérale le long du corps, phase par instance)
//   caus  : caustiques (par défaut)
// vent façon Lisière : balancement proportionnel à la hauteur, rafales qui traversent la carte, frémissement des feuilles
const lwGLSL = (amp, flutter) => /* glsl */`{
  vec3 lip = vec3(0.);
  #ifdef USE_INSTANCING
    lip = instanceMatrix[3].xyz;
  #endif
  float hh = max(transformed.y, 0.), ph = lip.x * 0.21 + lip.z * 0.17;
  float gust = 0.55 + 0.45 * sin(dot(lip.xz, vec2(0.09, 0.05)) - wfTime * 1.4);
  float sw = (sin(wfTime * 1.1 + ph) * 0.6 + sin(wfTime * 2.3 + ph * 1.7 + transformed.x * 0.8) * 0.4) * gust + gust * 0.5;
  transformed.x += sw * hh * ${amp.toFixed(4)} * wfWindK;
  transformed.z += cos(wfTime * 0.9 + ph * 1.3) * 0.5 * hh * ${amp.toFixed(4)} * wfWindK;
  ${flutter ? 'transformed += normal * sin(wfTime * 3.7 + dot(transformed, vec3(3.1, 2.3, 1.7))) * 0.035 * wfWindK;' : ''}
}`;
// ombre portée des cartes de feuillage (trouées par la texture, agitées par le même vent)
function depthMat(map, alphaTest, amp, flutter) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.wfTime = U.wfTime; sh.uniforms.wfWindK = U.wfWindK;
    sh.vertexShader = 'uniform float wfTime, wfWindK;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + lwGLSL(amp, flutter));
  };
  m.customProgramCacheKey = () => `d${amp}${flutter}`;
  return m;
}
function patch(mat, o = {}) {
  const { wind = 0, sway = 0, fish = 0, caus = true, vary = 0, lw = 0, flutter = false, fakeNormal = false } = o;
  mat.fog = true;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    if (caus) sh.defines = { ...(sh.defines || {}), WCAUS: 1 };
    sh.vertexShader = 'uniform float wfTime, wfWindK; uniform vec2 wfWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      ${lw ? lwGLSL(lw, flutter) : ''}
      { vec3 ip = vec3(0.); float iph = 0.;
        #ifdef USE_INSTANCING
          ip = instanceMatrix[3].xyz; iph = fract(sin(dot(ip.xz, vec2(12.9898, 78.233))) * 43758.5453) * 6.283;
        #endif
        ${wind ? `{ float hh = max(transformed.y, 0.); float ph = ip.x * 0.11 + ip.z * 0.13;
          float gust = 0.55 + 0.45 * sin(dot(ip.xz, wfWind) * 0.05 - wfTime * 1.1);
          vec2 w = wfWind * (sin(wfTime * 1.4 + ph) * 0.5 + 0.6) * gust * hh * hh * ${wind.toFixed(4)};
          #ifdef USE_INSTANCING
            w = (inverse(mat3(instanceMatrix)) * vec3(w.x, 0., w.y)).xz;
          #endif
          transformed.xz += w; }` : ''}
        ${sway ? `{ float hh = max(transformed.y, 0.);
          float ph = dot(ip.xz, vec2(0.21, 0.13));
          float s = sin(wfTime * 1.05 - ph) + 0.35 * sin(wfTime * 2.3 - ph * 1.7 + iph);
          vec2 w = vec2(0.8, 0.5) * s * hh * hh * ${sway.toFixed(4)};
          #ifdef USE_INSTANCING
            w = (inverse(mat3(instanceMatrix)) * vec3(w.x, 0., w.y)).xz;
          #endif
          transformed.xz += w; }` : ''}
        ${fish ? `{ float sp = 9. + iph; float tl = clamp(-transformed.z * 1.6 + 0.4, 0., 1.6);
          transformed.x += sin(wfTime * sp + transformed.z * 4. + iph) * 0.09 * tl * tl; }` : ''}
      }`);
    if (fakeNormal) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    if (vary) sh.fragmentShader = NOISE_GLSL + '\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 wp = vFogWP; float v = vn(wp.xz * 0.7 + wp.y * 0.5) * 0.6 + vn(wp.xz * 2.3 - wp.y) * 0.4;
        diffuseColor.rgb *= 1. + (v - 0.5) * ${vary.toFixed(2)}; }`);
  };
  mat.customProgramCacheKey = () => `p${wind}|${sway}|${fish}|${caus}|${vary}|${lw}|${flutter}|${fakeNormal}`;
  return mat;
}
const lam = (o = {}, p = {}) => patch(new THREE.MeshLambertMaterial(o), p);
const propMat = lam({ vertexColors: true }, { vary: 0.16 });
const flatMat = lam({ vertexColors: true, flatShading: true }, { vary: 0.12 });

// ── ciel : dégradé, soleil, halo, petits nuages peints ; la nuit, des étoiles
const skyU = {
  top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, low: { value: new THREE.Color() }, sunC: { value: new THREE.Color() },
  sunD: { value: new THREE.Vector3(0, 1, 0) }, moonD: { value: new THREE.Vector3(0, 1, 0) }, moonK: { value: 0 }, uTime: U.wfTime, night: { value: 0 }, cloud: { value: new THREE.Color() },
  skUnder: U.wfUnder, skDeep: U.wfDeep,
};
const SKY_GLSL = /* glsl */`
uniform vec3 top, hor, low, sunC, sunD, moonD, cloud; uniform float night, moonK;
vec3 skyCol(vec3 d){
  float y = d.y;
  vec3 c = mix(hor, top, pow(smoothstep(0., 0.62, y), 0.75));
  c = mix(c, low, smoothstep(0.02, -0.25, y));
  float s = max(dot(d, sunD), 0.);
  c += sunC * (pow(s, 6.) * 0.22 + pow(s, 64.) * 0.5) * (1. - night * 0.8) * mix(0.45, 1., smoothstep(0.0, 0.25, sunD.y));
  // lueur rasante du côté du soleil, avant qu'il se lève et après qu'il se couche
  float az = max(dot(normalize(d.xz + 1e-5), normalize(sunD.xz + 1e-5)), 0.);
  c += sunC * exp(-abs(y) * 9.) * pow(az, 6.) * smoothstep(-0.16, -0.01, sunD.y) * smoothstep(0.35, 0.03, sunD.y) * 0.45;
  // disque : un peu plus gros et aplati près de l'horizon, coupé par la ligne d'horizon (il émerge de la mer)
  vec3 dd = normalize(vec3(d.x, sunD.y + (d.y - sunD.y) * (1. + 0.6 * smoothstep(0.12, 0., sunD.y)), d.z));
  float sd = dot(dd, sunD), big = smoothstep(0.15, 0., sunD.y) * 0.00025;
  // bas sur l'horizon, le disque est rouge orangé et moins éblouissant
  vec3 discC = mix(sunC * vec3(1.5, 0.42, 0.12) * 2.2, sunC * 12., smoothstep(0.03, 0.3, sunD.y));
  c += discC * smoothstep(0.9993 - big, 0.99965 - big, sd) * smoothstep(-0.001, 0.003, y);
  // lune
  c += vec3(0.85, 0.88, 1.) * (smoothstep(0.99955, 0.99978, dot(d, moonD)) * 1.6 + pow(max(dot(d, moonD), 0.), 300.) * 0.15) * moonK * smoothstep(0., 0.01, y);
  return c;
}`;
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1300, 48, 24), new THREE.ShaderMaterial({
  uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p.xyww; }',
  fragmentShader: /* glsl */`uniform float uTime, skUnder; uniform vec3 skDeep; varying vec3 vD;
    ${SKY_GLSL}
    ${NOISE_GLSL}
    ${WATER_GLSL}
    void main(){
      vec3 d = normalize(vD), c = skyCol(d);
      // nuages : bancs étirés au-dessus de l'horizon
      if (d.y > 0.) {
        vec2 q = d.xz / (d.y + 0.12) * 2.2 + vec2(uTime * 0.006, 0.);
        float n = vn(q * 0.8) * 0.55 + vn(q * 1.9 + 3.) * 0.3 + vn(q * 4.7) * 0.15;
        float k = smoothstep(0.58, 0.8, n) * smoothstep(0.0, 0.25, d.y) * 0.8;
        c = mix(c, cloud, k);
      }
      // étoiles
      if (night > 0.01 && d.y > 0.) { vec2 g = floor(d.xz / (d.y + 0.3) * 260.); float st = step(0.9965, h21(g)); c += vec3(st) * night * smoothstep(0., 0.3, d.y) * (0.6 + 0.4 * sin(uTime * 2. + h21(g + 1.) * 40.)); }
      if (skUnder > 0.5) c = uwScatter(d, cameraPosition.y * 0.6, skDeep, sunD, sunC * 0.32);
      gl_FragColor = vec4(c, 1.);
    }`,
}));
skyDome.frustumCulled = false; skyDome.renderOrder = -10; scene.add(skyDome);

// ── assemblage de petits objets en gros maillages par case de 48 m (peu d'appels de dessin)
const BATCH = new Map();
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
function mat4(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return _m4.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));
}
function colorGeo(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (g.attributes.uv) g.deleteAttribute('uv');
  const n = g.attributes.position.count, c = new Float32Array(n * 3), col = color.isColor ? color : new THREE.Color(color);
  for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
function put(geo, m, color, { shadow = true, flat = false } = {}) {
  const g = geo.attributes.color ? (geo.index ? geo.toNonIndexed() : geo.clone()) : colorGeo(geo, color);
  if (g.attributes.uv) g.deleteAttribute('uv');
  g.applyMatrix4(m);
  const p = g.attributes.position, k = Math.floor(p.getX(0) / 48) + ':' + Math.floor(p.getZ(0) / 48) + (shadow ? 's' : 'n') + (flat ? 'f' : 'v');
  if (!BATCH.has(k)) BATCH.set(k, []); BATCH.get(k).push(g);
}
function flushBatches() {
  for (const [k, geos] of BATCH) {
    const me = new THREE.Mesh(mergeGeometries(geos), k.endsWith('f') ? flatMat : propMat);
    me.castShadow = k.includes('s'); me.receiveShadow = true; scene.add(me);
    geos.forEach(g => g.dispose());
  }
  BATCH.clear();
}
// variation de teinte
const tone = (hex, k = 0.08) => { const c = new THREE.Color(hex); const f = 1 + R(-k, k); return c.multiplyScalar(f); };
// déformation low-poly (les sommets partagés bougent ensemble)
function jitter(geo, amt, seed = 1) {
  const p = geo.attributes.position, h = (x, y, z, k) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + k * 19.3 + seed * 7.1) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
  for (let i = 0; i < p.count; i++) {
    const x = +p.getX(i).toFixed(4), y = +p.getY(i).toFixed(4), z = +p.getZ(i).toFixed(4);
    p.setXYZ(i, x + h(x, y, z, 1) * amt, y + h(x, y, z, 2) * amt, z + h(x, y, z, 3) * amt);
  }
  geo.computeVertexNormals(); return geo;
}
// instanciation découpée en cases de 64 m (le découpage permet d'écarter ce qui est hors champ)
const _o3 = new THREE.Object3D();
function scatter(geo, mat, list, { shadow = false, receive = true, depth = null } = {}) {
  const cells = new Map();
  for (const o of list) { const k = Math.floor(o.x / 64) + ':' + Math.floor(o.z / 64); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(o); }
  for (const l of cells.values()) {
    const im = new THREE.InstancedMesh(geo, mat, l.length);
    l.forEach((o, i) => {
      _o3.position.set(o.x, o.y, o.z); _o3.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ');
      _o3.scale.set(o.s * (o.sx ?? 1), o.s * (o.sy ?? 1), o.s * (o.sz ?? 1)); _o3.updateMatrix();
      im.setMatrixAt(i, _o3.matrix); if (o.c) im.setColorAt(i, o.c);
    });
    im.castShadow = shadow; im.receiveShadow = receive; if (depth) im.customDepthMaterial = depth; im.computeBoundingSphere(); scene.add(im);
  }
}

// ──── 02b-lisiere.js
// ════════════════════════════════════════════════════════════════════
//  Repris de Lisière (05-geometries, 04-textures, 08-monde) : le dessin des arbres, des rochers,
//  des herbes, du détail du sol et des fonds marins. Adapté : échelle ×1,5 (personnage plus grand),
//  rochers nommés lsRock, matériaux branchés sur le patch d'Escale (brouillard d'eau, caustiques).
// ════════════════════════════════════════════════════════════════════
function canvasTex(w, h, draw, { srgb = true, mip = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = mip; if (!mip) t.minFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  return t;
}
function leafShape(g, x, y, len, wid, ang) {
  g.save(); g.translate(x, y); g.rotate(ang);
  g.beginPath(); g.moveTo(0, 0);
  g.quadraticCurveTo(wid, len * 0.45, 0, len);
  g.quadraticCurveTo(-wid, len * 0.45, 0, 0);
  g.fill(); g.restore();
}
const leafTex = canvasTex(128, 128, (g, w) => {
  const r = mulberry32(99);
  for (let i = 0; i < 46; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 38, v = 150 + r() * 105 | 0;
    g.fillStyle = `rgb(${v},${v},${v})`;
    leafShape(g, w / 2 + Math.cos(a) * d * 0.6, w / 2 + Math.sin(a) * d * 0.6, 16 + r() * 16, 6 + r() * 4, a - Math.PI / 2 + (r() - 0.5));
  }
});
const grassTex = canvasTex(128, 128, (g, w, h) => {
  const r = mulberry32(5);
  for (let i = 0; i < 52; i++) {
    const x = 6 + r() * 116, lean = (r() - 0.5) * 34 * (0.4 + r()), top = 4 + r() * r() * 70, wd = 1.1 + r() * 1.6;
    const grd = g.createLinearGradient(0, h, 0, top), v0 = 196 + r() * 30 | 0, v1 = 238 + r() * 17 | 0;
    grd.addColorStop(0, `rgb(${v0},${v0},${v0})`); grd.addColorStop(1, `rgb(${v1},${v1},${v1 - 10})`);
    g.fillStyle = grd;
    g.beginPath(); g.moveTo(x - wd, h); g.quadraticCurveTo(x + lean * 0.2, (h + top) * 0.55, x + lean, top);
    g.quadraticCurveTo(x + lean * 0.2 + wd * 0.5, (h + top) * 0.55, x + wd, h); g.fill();
  }
});
const needleTex = canvasTex(128, 128, (g, w) => {
  const r = mulberry32(51);
  g.lineCap = 'round';
  for (let k = 0; k < 7; k++) {
    const a = k / 7 * Math.PI * 2 + r() * 0.5, L = 34 + r() * 22, x0 = w / 2, y0 = w / 2, v = 150 + r() * 100 | 0;
    g.strokeStyle = `rgb(${v},${v},${v})`;
    g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + Math.cos(a) * L, y0 + Math.sin(a) * L); g.stroke();
    g.lineWidth = 1.6;
    for (let t = 6; t < L; t += 3) {
      const px = x0 + Math.cos(a) * t, py = y0 + Math.sin(a) * t, n = 9 * (1 - t / L * 0.5);
      for (const sd of [-1, 1]) { const b = a + sd * 0.9; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(b) * n, py + Math.sin(b) * n); g.stroke(); }
    }
  }
});
// détail du sol (tuilable) : R brins d'herbe couchée, G gravier, B feuilles / aiguilles tombées — sert de relief et de modulation
const groundDetail = (() => {
  const N = 256, r = mulberry32(77), H = [new Float32Array(N * N), new Float32Array(N * N), new Float32Array(N * N)];
  const W = (x, y) => ((y % N + N) % N) * N + ((x % N + N) % N);
  for (let i = 0; i < 2600; i++) {
    const cx = r() * N, cy = r() * N, len = 8 + r() * 16, ang = -1.9 + (r() - 0.5) * 1.6, amp = 0.35 + r() * 0.65;
    for (let t = 0; t < len; t += 0.6) {
      const x = Math.round(cx + Math.cos(ang) * t), y = Math.round(cy + Math.sin(ang) * t), v = amp * (0.4 + 0.6 * t / len);
      for (let k = -1; k <= 1; k++) { const id = W(x + k, y); H[0][id] = Math.max(H[0][id], v * (k ? 0.6 : 1)); }
    }
  }
  for (let i = 0; i < 40; i++) {
    const cx = r() * N, cy = r() * N, rad = 6 + r() * 14;
    for (let y = -rad; y <= rad; y++) for (let x = -rad; x <= rad; x++) { const d = Math.hypot(x, y) / rad; if (d < 1) H[0][W(cx + x | 0, cy + y | 0)] *= 0.55 + 0.45 * d; }
  }
  for (let i = 0; i < 420; i++) {
    const cx = r() * N, cy = r() * N, rad = 2.5 + r() * r() * 9, amp = 0.5 + r() * 0.5, sq = 0.6 + r() * 0.4, rot = r() * 3.14, cr = Math.cos(rot), sn = Math.sin(rot);
    for (let y = -rad; y <= rad; y++) for (let x = -rad; x <= rad; x++) {
      const u = (x * cr + y * sn), v = (-x * sn + y * cr) / sq, d = Math.hypot(u, v) / rad;
      if (d < 1) { const id = W(cx + x | 0, cy + y | 0); H[1][id] = Math.max(H[1][id], amp * Math.sqrt(1 - d * d)); }
    }
  }
  for (let i = 0; i < 520; i++) {
    const cx = r() * N, cy = r() * N, L = 6 + r() * 10, Wd = L * (0.3 + r() * 0.2), rot = r() * 6.28, base = r(), cr = Math.cos(rot), sn = Math.sin(rot);
    for (let y = -L; y <= L; y++) for (let x = -L; x <= L; x++) {
      const u = (x * cr + y * sn) / L, v = (-x * sn + y * cr) / Wd, e = u * u + v * v * (1 + Math.abs(u));
      if (e < 1) { const id = W(cx + x | 0, cy + y | 0); H[2][id] = base * 0.6 + 0.4 * (1 - e) + (Math.abs(v) < 0.12 ? -0.15 : 0); }
    }
  }
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N);
  for (let i = 0; i < N * N; i++) { img.data[i * 4] = clamp(H[0][i]) * 255; img.data[i * 4 + 1] = clamp(H[1][i]) * 255; img.data[i * 4 + 2] = clamp(H[2][i]) * 255; img.data[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
})();

// ── géométries
const col = (hex) => new THREE.Color(hex);
class GB { // constructeur de quads (cartes de feuillage)
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; }
  quad(ctr, r, u, nrm, c, nrm2) {
    const b = this.p.length / 3, pts = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]];
    pts.forEach(([a, bb, s, t], k) => {
      this.p.push(ctr.x + r.x * a + u.x * bb, ctr.y + r.y * a + u.y * bb, ctr.z + r.z * a + u.z * bb);
      const nn = (nrm2 && k >= 2) ? nrm2 : nrm;
      this.n.push(nn.x, nn.y, nn.z); this.uv.push(s, t);
      const cc = Array.isArray(c) ? c[k] : c; this.c.push(cc.r, cc.g, cc.b);
    });
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i); return g;
  }
}
function colorize(g, c) {
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
function cylBetween(a, b, r0, r1, c, seg = 6) {
  const len = a.distanceTo(b), g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, true);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize())); g.translate(a.x, a.y, a.z);
  return colorize(g, c);
}
function randUnit() { const z = R(-1, 1), a = R(0, Math.PI * 2), s = Math.sqrt(1 - z * z); return V(s * Math.cos(a), z, s * Math.sin(a)); }
function canopy(gb, clumps, pal, cardSize, density) {
  const cc = V(0, 0, 0); clumps.forEach(k => cc.add(k.c)); cc.divideScalar(clumps.length);
  let minY = Infinity, maxY = -Infinity;
  clumps.forEach(k => { minY = Math.min(minY, k.c.y - k.r); maxY = Math.max(maxY, k.c.y + k.r); });
  const [dk, md, lt] = pal.map(col);
  for (const k of clumps) {
    const n = Math.round(density * k.r * k.r);
    for (let i = 0; i < n; i++) {
      const d = randUnit(); if (d.y < -0.2 && rnd() < 0.6) d.y = -d.y;
      const depth = 0.5 + 0.5 * Math.sqrt(rnd());
      const p = k.c.clone().addScaledVector(d, k.r * depth);
      const nrm = d.clone().multiplyScalar(0.55).add(p.clone().sub(cc).normalize().multiplyScalar(0.45)).add(V(0, 0.25, 0)).normalize();
      const cn = d.clone().add(randUnit().multiplyScalar(0.6)).normalize();
      let rt = V(0, 1, 0).cross(cn); if (rt.lengthSq() < 1e-3) rt = V(1, 0, 0); rt.normalize();
      rt.applyAxisAngle(cn, R(0, Math.PI * 2));
      const up = cn.clone().cross(rt).normalize(), s = cardSize * R(0.75, 1.2);
      let t = 0.12 + 0.5 * (nrm.y * 0.5 + 0.5) + 0.3 * (p.y - minY) / (maxY - minY) + R(-0.12, 0.12) - (1 - depth) * 0.5;
      t = clamp(t);
      const c = t < 0.5 ? dk.clone().lerp(md, t * 2) : md.clone().lerp(lt, (t - 0.5) * 2);
      gb.quad(p, rt.multiplyScalar(s), up.multiplyScalar(s), nrm, c);
    }
  }
}
const PAL = {
  pine: ['#16302a', '#28503e', '#6a9458'], alep: ['#1f3a26', '#3c6234', '#86a65a'],
  olive: ['#3a4630', '#7d8c62', '#c2cca4'], cypress: ['#14281a', '#27442a', '#557548'], parasol: ['#1e3a26', '#3f6a3a', '#8cae62'],
  maquis: ['#22381c', '#46622e', '#8aa250'], sage: ['#5a6450', '#8c9478', '#c2c6a8'], gorse: ['#3c4a1c', '#b8a426', '#f6e05a'],
  lavender: ['#3e3460', '#8468b8', '#c9acec'], heather: ['#3a2442', '#7a4a8c', '#cf96d2'], bush: ['#24461f', '#4a7a2e', '#9cbc4a'],
};
const BARK = {
  pine: { c0: '#33231a', c1: '#8a5636', ridges: 6, ridgeAmp: 0.1 },
  parasol: { c0: '#3e2c20', c1: '#a26e4a', ridges: 5, ridgeAmp: 0.13 },
  olive: { c0: '#4e463a', c1: '#9c8e7a', lichen: '#b8b49a', ridges: 4, ridgeAmp: 0.22, twist: 3.2, knob: 0.15 },
  cypress: { c0: '#33251a', c1: '#6a5240', ridges: 6, ridgeAmp: 0.08 },
};
// tronc organique : tube lissé le long d'une courbe, côtes et sillons, empattement, lichen
function barkTube(pts, rad, o = {}) {
  const { seg = 9, n = 14, c0 = '#6a5a48', c1 = '#8a7a66', ridges = 0, ridgeAmp = 0.1, twist = 0, knob = 0.06,
    flare = 0, flareN = 5, flareH = 0.15, lichen = null, seed = R(0, 100) } = o;
  const curve = new THREE.CatmullRomCurve3(pts), len = curve.getLength();
  const A = col(c0), Bc = col(c1), Lc = lichen && col(lichen);
  const pos = [], cl = [], uv = [], idx = [];
  let nrm = null, prevT = null; const N = [], Bn = [], P = [], ts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n; ts.push(t);
    const p = curve.getPointAt(t), tg = curve.getTangentAt(t).normalize();
    if (!nrm) nrm = Math.abs(tg.y) < 0.9 ? V(0, 1, 0).cross(tg).normalize() : V(1, 0, 0).cross(tg).normalize();
    else { const ax = prevT.clone().cross(tg); if (ax.lengthSq() > 1e-10) nrm.applyAxisAngle(ax.normalize(), Math.acos(clamp(prevT.dot(tg), -1, 1))); }
    prevT = tg; N.push(nrm.clone()); Bn.push(tg.clone().cross(nrm).normalize()); P.push(p);
  }
  for (let i = 0; i <= n; i++) {
    const t = ts[i], r0 = rad(t), h = t * len;
    for (let j = 0; j <= seg; j++) {
      const th = j / seg * Math.PI * 2 + twist * t;
      const rid = ridges ? Math.pow(Math.abs(Math.cos(th * ridges / 2)), 0.6) : 0.5;
      const kn = noise(Math.cos(th) * 1.7 + seed, h * 1.3 + Math.sin(th) * 1.7) * knob;
      const fl = flare ? flare * Math.pow(clamp(1 - t / flareH), 2.2) * Math.pow(0.5 + 0.5 * Math.cos(th * flareN + seed), 3) : 0;
      const r = r0 * (1 + (rid - 0.5) * ridgeAmp * 2 + kn) + r0 * fl;
      const d = N[i].clone().multiplyScalar(Math.cos(th)).addScaledVector(Bn[i], Math.sin(th)), p = P[i].clone().addScaledVector(d, r);
      pos.push(p.x, p.y, p.z); uv.push(j / seg, h);
      const fine = noise(th * 2.3 + seed * 3, h * 4.1) * 0.5 + 0.5;
      const c = A.clone().lerp(Bc, clamp(rid * 0.75 + fine * 0.45 - 0.1));
      if (Lc) { const l = noise(th * 1.1 + seed, h * 0.9 - seed); if (l > 0.25) c.lerp(Lc, clamp((l - 0.25) * 2.5) * 0.8); }
      cl.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g.toNonIndexed();
}
const mergeNI = parts => mergeGeometries(parts.map(q => q.index ? q.toNonIndexed() : q));
function trunkGeo(pts, r0, r1, look, o = {}) { return barkTube(pts, t => lerp(r0, r1, t), { seg: 7, n: 7, knob: 0.06, flare: 0.7, flareN: 4, flareH: 0.16, ...look, ...o }); }
function limbGeo(a, b, r0, r1, look, bend = 0.25) {
  const m = a.clone().lerp(b, 0.5).add(V(R(-bend, bend), bend, R(-bend, bend)));
  return barkTube([a, m, b], t => lerp(r0, r1, t), { seg: 5, n: 4, knob: 0.04, ...look, flare: 0, lichen: null });
}
const wobble = (a, b, k = 3, w = 0.12) => { const pts = [a]; for (let i = 1; i < k; i++) pts.push(a.clone().lerp(b, i / k).add(V(R(-w, w), 0, R(-w, w)))); pts.push(b); return pts; };
function card(gb, p, cn, nrm, s, c) {
  let rt = V(0, 1, 0).cross(cn); if (rt.lengthSq() < 1e-3) rt = V(1, 0, 0); rt.normalize();
  rt.applyAxisAngle(cn, R(0, Math.PI * 2));
  const up = cn.clone().cross(rt).normalize();
  gb.quad(p, rt.multiplyScalar(s), up.multiplyScalar(s), nrm, c);
}
function palCol(pal, t) { const [a, b, c] = pal.map(col); t = clamp(t); return t < 0.5 ? a.lerp(b, t * 2) : b.lerp(c, (t - 0.5) * 2); }
// chaque arbre renvoie { trunk, leaves, needles } à l'échelle de Lisière ; on les agrandit ici
const TREE_SCALE = 1.5;
function scaled(o) { const k = TREE_SCALE; if (o.trunk) o.trunk.scale(k, k, k); o.leaves.scale(k, k, k); return o; }
// pin d'Alep : tronc qui se tord et penche, couronne irrégulière en plateaux d'aiguilles
function makeAlep() {
  const gb = new GB(), parts = [], H = R(4.6, 6.2), lean = V(R(-1.4, 1.4), 0, R(-1.4, 1.4));
  const top = V(lean.x, H, lean.z), mid = V(lean.x * 0.3 + R(-.4, .4), H * 0.5, lean.z * 0.3 + R(-.4, .4));
  parts.push(trunkGeo([V(0, -0.3, 0), V(lean.x * 0.08, H * 0.2, lean.z * 0.08), mid, top], 0.24, 0.1, BARK.pine, { n: 9 }));
  const clumps = [];
  for (let i = 0, k = 4 + (rnd() * 3 | 0); i < k; i++) {
    const a = i / k * 6.28 + R(-.4, .4), d = R(0.8, 1.9), c = V(top.x + Math.cos(a) * d, H - R(0.6, 1.6) + d * 0.3, top.z + Math.sin(a) * d);
    parts.push(limbGeo(mid.clone().lerp(top, R(0.4, 0.9)), c.clone().add(V(0, -0.25, 0)), 0.08, 0.03, BARK.pine, 0.3));
    clumps.push({ c, r: R(0.8, 1.15) });
  }
  clumps.push({ c: top.clone().add(V(0, 0.35, 0)), r: 1.1 });
  const before = gb.p.length; canopy(gb, clumps, PAL.alep, 0.6, 22);
  for (let j = before; j < gb.p.length; j += 3) { const cy = clumps.reduce((m, k) => Math.abs(k.c.y - gb.p[j + 1]) < Math.abs(m - gb.p[j + 1]) ? k.c.y : m, clumps[0].c.y); gb.p[j + 1] = cy + (gb.p[j + 1] - cy) * 0.55; }
  return scaled({ trunk: mergeNI(parts), leaves: gb.build(), needles: true });
}
function makeParasol() {
  const gb = new GB(), parts = [];
  const lean = V(R(-1.2, 1.2), 0, R(-1.2, 1.2)), H = R(5.2, 6.4), top = V(lean.x, H, lean.z);
  const mid = V(lean.x * 0.35 + R(-.3, .3), H * 0.55, lean.z * 0.35 + R(-.3, .3));
  parts.push(trunkGeo([V(0, -0.3, 0), V(lean.x * 0.12, H * 0.25, lean.z * 0.12), mid, top], 0.3, 0.14, BARK.parasol, { n: 9 }));
  const k = 9 + (rnd() * 3 | 0);
  for (let i = 0; i < k; i++) {
    const a = i / k * 6.28 + R(-.25, .25), d = R(1.6, 3.0), c = V(top.x + Math.cos(a) * d, H + R(0.2, 0.6), top.z + Math.sin(a) * d);
    parts.push(limbGeo(top.clone().add(V(0, -0.4, 0)), c.clone().add(V(0, -0.3, 0)), 0.1, 0.04, BARK.parasol, 0.3));
    const before = gb.p.length; canopy(gb, [{ c, r: R(1.0, 1.35) }], PAL.parasol, 0.62, 20);
    for (let j = before; j < gb.p.length; j += 3) gb.p[j + 1] = c.y + (gb.p[j + 1] - c.y) * 0.28;
  }
  const before = gb.p.length; canopy(gb, [{ c: V(top.x, H + 0.6, top.z), r: 1.9 }], PAL.parasol, 0.62, 18);
  for (let j = before; j < gb.p.length; j += 3) gb.p[j + 1] = H + 0.6 + (gb.p[j + 1] - H - 0.6) * 0.28;
  return scaled({ trunk: mergeNI(parts), leaves: gb.build(), needles: true });
}
function makeOlive() {
  const gb = new GB(), parts = [];
  const base = V(0, -0.3, 0), H = R(1.3, 1.8), crotch = V(R(-.3, .3), H, R(-.3, .3));
  parts.push(trunkGeo([base, crotch.clone().multiplyScalar(0.45).add(V(R(-.25, .25), 0, R(-.25, .25))), crotch], 0.4, 0.24, BARK.olive, { seg: 9, flare: 1.3, flareN: 3 }));
  const clumps = [];
  for (let i = 0; i < 4; i++) {
    const a = i * 1.6 + R(-.4, .4), end = crotch.clone().add(V(Math.cos(a) * R(0.9, 1.5), R(0.9, 1.6), Math.sin(a) * R(0.9, 1.5)));
    parts.push(limbGeo(crotch.clone().add(V(0, -0.1, 0)), end, 0.16, 0.05, BARK.olive, 0.3));
    clumps.push({ c: end.clone().add(V(0, 0.35, 0)), r: R(0.8, 1.1) });
  }
  clumps.push({ c: crotch.clone().add(V(0, 1.9, 0)), r: 1.0 });
  canopy(gb, clumps, PAL.olive, 0.5, 26);
  return scaled({ trunk: mergeNI(parts), leaves: gb.build() });
}
function makeCypress() {
  const gb = new GB(), H = R(6, 8.5), clumps = [];
  const trunk = trunkGeo([V(0, -0.3, 0), V(R(-.05, .05), 0.6, 0), V(0, 1.6, 0)], 0.2, 0.1, BARK.cypress, { n: 4 });
  for (let y = 0.9; y < H; y += 0.55) { const f = y / H, r = 0.75 * Math.sin(Math.PI * Math.pow(f, 0.8)) * (1 - f * 0.35) + 0.18; clumps.push({ c: V(R(-.05, .05), y, R(-.05, .05)), r }); }
  canopy(gb, clumps, PAL.cypress, 0.42, 30);
  return scaled({ trunk, leaves: gb.build() });
}
function makeBush(pal = PAL.maquis, cardSz = 0.6, sc = 1) {
  const gb = new GB(), clumps = [];
  for (let i = 0, k = 2 + (rnd() * 2 | 0); i < k; i++) clumps.push({ c: V(R(-.6, .6) * sc, R(0.45, 0.8) * sc, R(-.6, .6) * sc), r: R(0.7, 1.0) * sc });
  canopy(gb, clumps, pal, cardSz, 22);
  const g = gb.build(); g.scale(1.3, 1.3, 1.3); return g;
}
function makeGrass() {
  const gb = new GB(), lo = col('#ffffff').multiplyScalar(0.72), hi = col('#ffffff').multiplyScalar(1.08);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI + R(-0.25, 0.25), lean = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(R(-0.12, 0.12));
    const r = V(Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36), u = V(0, 0.27, 0).add(lean);
    const n1 = V(0, 1, 0), n2 = V(0, 1, 0).add(lean.clone().multiplyScalar(0.8)).normalize();
    gb.quad(V(0, 0.27, 0).add(lean), r, u, n1, [lo, lo, hi, hi], n2);
  }
  const g = gb.build(); g.scale(1.5, 1.6, 1.5); return g;
}
// rochers : icosaèdre déformé, union de lobes, taillé par des plans (facettes nettes), fissures, cavités sombres,
// arêtes claires, lichen ; « mossy » = mousse (ici : algues pour les roches immergées)
function lsRock(shape, mossy, pale = false, detail = 3, under = false) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const pos = g.attributes.position, idx = g.index.array, o = R(0, 100);
  const S = { boulder: [1.15, 0.8, 1], slab: [1.6, 0.45, 1.2], spire: [0.75, 1.45, 0.7], round: [1, 0.75, 1] }[shape];
  const lobes = [{ c: V(0, 0, 0), r: 1 }];
  for (let k = 0, n = 1 + (rnd() * 2 | 0); k < n; k++) { const d = randUnit(); d.y = Math.abs(d.y) * 0.4; lobes.push({ c: d.normalize().multiplyScalar(R(0.35, 0.6)), r: R(0.55, 0.8) }); }
  const cuts = [];
  for (let k = 0; k < 10; k++) { const n = randUnit(); if (n.y < -0.2) n.y = -n.y * 0.4; cuts.push([n.normalize(), R(0.55, 0.82)]); }
  const p = V(0, 0, 0), plane = new Int8Array(pos.count).fill(-1), crack = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const d = p.fromBufferAttribute(pos, i).normalize().clone();
    let rr = 0.3;
    for (const L of lobes) { const b = d.dot(L.c), disc = b * b - L.c.lengthSq() + L.r * L.r; if (disc > 0) rr = Math.max(rr, b + Math.sqrt(disc)); }
    const nz = 0.2 * noise(d.x * 1.5 + o, d.y * 1.5 + d.z) + 0.13 * noise(d.y * 2.6 - d.x, d.z * 2.6 + o) + 0.06 * noise(d.z * 6 + d.y, d.x * 6 - o);
    const cr = noise(d.x * 3.1 + d.z * 1.7 + o, d.y * 3.4 - o);
    crack[i] = 1 - smooth(0, 0.05, Math.abs(cr));
    p.copy(d).multiplyScalar(rr * (1 + nz) - crack[i] * 0.05);
    let be = 0.04; cuts.forEach(([n, c], k) => { const e = p.dot(n) - c; if (e > 0) { p.addScaledVector(n, -e); if (e > be) { be = e; plane[i] = k; } } });
    p.set(p.x * S[0], p.y * S[1], p.z * S[2]);
    if (p.y < -0.25 * S[1]) p.y = -0.25 * S[1] - (p.y + 0.25 * S[1]) * 0.15;
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  g.computeVertexNormals();
  const nrm = g.attributes.normal, sn = V(0, 0, 0);
  for (let i = 0; i < pos.count; i++) if (plane[i] >= 0) {
    const n = cuts[plane[i]][0]; sn.set(n.x / S[0], n.y / S[1], n.z / S[2]).normalize();
    const cur = V(nrm.getX(i), nrm.getY(i), nrm.getZ(i)).lerp(sn, 0.97).normalize(); nrm.setXYZ(i, cur.x, cur.y, cur.z);
  }
  const acc = new Float32Array(pos.count * 3), cnt = new Uint16Array(pos.count), edge = new Uint8Array(pos.count);
  for (let t = 0; t < idx.length; t += 3) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (a !== b) {
    const va = idx[t + a], vb = idx[t + b]; if (plane[va] !== plane[vb]) edge[va] = 1; acc[va * 3] += pos.getX(vb); acc[va * 3 + 1] += pos.getY(vb); acc[va * 3 + 2] += pos.getZ(vb); cnt[va]++;
  }
  const cols = new Float32Array(pos.count * 3);
  const grey = under ? [col('#a89a82'), col('#9a8e7a'), col('#b0a28a')][rnd() * 3 | 0] : pale ? [col('#d9d2c0'), col('#cfc6b0'), col('#e2dccb')][rnd() * 3 | 0] : [col('#9a9384'), col('#8e8c84'), col('#a39682')][rnd() * 3 | 0];
  const cool = grey.clone().lerp(col('#6e7680'), 0.35);
  const moss = under ? col('#6f7e34') : col('#3e5a26'), mossL = under ? col('#9aa448') : col('#5c7a30'), mossD = under ? col('#4e5a28') : col('#2a401c');
  const lich = under ? [col('#c2665a'), col('#d88a6a'), col('#b0504e')] : [col('#d2cfa2'), col('#c2a84c'), col('#aab49a')], dark = col('#3a3832');
  const top = S[1];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ny = nrm.getY(i);
    const ax = acc[i * 3] / cnt[i] - x, ay = acc[i * 3 + 1] / cnt[i] - y, az = acc[i * 3 + 2] / cnt[i] - z;
    const concave = clamp((ax * nrm.getX(i) + ay * ny + az * nrm.getZ(i)) * 30);
    const c = cool.clone().lerp(grey, clamp(ny * 0.8 + 0.4));
    c.multiplyScalar(0.88 + 0.22 * noise(x * 1.3 + o, z * 1.3 + y));
    c.lerp(dark, clamp(0.5 - (y + 0.25 * top) / (1.2 * top)) * 0.85);
    c.multiplyScalar(1 - concave * 0.45 - crack[i] * 0.35);
    if (noise(y * 7 + o, x * 0.3) > 0.3) c.multiplyScalar(0.9);
    if (edge[i] && plane[i] >= 0 && concave < 0.2) c.multiplyScalar(1.13);
    if (mossy) {
      const mz = ny * 1.2 + noise(x * 2.1 + o, z * 2.1 - y) * 0.8 + noise(x * 9 - o, z * 9) * 0.25 + concave * 0.6 - 0.7;
      const k = smooth(0, 0.08, mz);
      if (k > 0) { const t2 = noise(x * 7, z * 7 + o); c.lerp(t2 > 0.2 ? mossL : t2 < -0.2 ? mossD : moss, k * 0.92); }
    }
    const li = noise(x * 4.3 - o, z * 4.3 + y * 2), lt = mossy ? 0.3 : 0.18;
    if (li > lt && concave < 0.4) c.lerp(lich[(Math.abs(Math.floor(li * 9)) % 3)], smooth(lt, lt + 0.08, li) * 0.75);
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}
// ── fonds marins (géométries claires : la couleur vient de chaque instance)
function makeFanCoral() {
  const parts = [];
  const grow = (p, a, L, r, lvl) => {
    const e = p.clone().add(V(Math.sin(a) * L, Math.cos(a) * L, 0));
    parts.push(cylBetween(p, e, r, r * 0.8, col('#ffffff').multiplyScalar(0.75 + 0.06 * lvl), 3));
    if (lvl >= 4) return;
    for (const s of [-1, 1]) grow(e, a + s * R(0.2, 0.45), L * R(0.7, 0.85), r * 0.8, lvl + 1);
  };
  grow(V(0, -0.05, 0), R(-0.15, 0.15), 0.22, 0.02, 0);
  return mergeNI(parts).scale(2.4, 2.4, 2.4);
}
function makeBranchCoral() {
  const parts = [];
  const grow = (p, d, L, r, lvl) => {
    const e = p.clone().addScaledVector(d, L);
    parts.push(cylBetween(p, e, r, r * 0.72, col('#ffffff').multiplyScalar(0.62 + 0.13 * lvl), 5));
    if (lvl >= 2) return;
    for (let i = 0, n = 2 + (rnd() < 0.4 ? 1 : 0); i < n; i++) grow(e, d.clone().add(randUnit().multiplyScalar(0.75)).add(V(0, 0.4, 0)).normalize(), L * R(0.6, 0.85), r * 0.72, lvl + 1);
  };
  for (let i = 0; i < 4; i++) { const a = i / 4 * 6.28 + R(-.4, .4); grow(V(0, -0.05, 0), V(Math.cos(a) * 0.55, 1, Math.sin(a) * 0.55).normalize(), R(0.18, 0.28), 0.05, 0); }
  return mergeNI(parts).scale(1.3, 1.3, 1.3);
}
function makeTubeSponge() {
  const parts = [];
  for (let i = 0, n = 3 + (rnd() * 3 | 0); i < n; i++) {
    const a = R(0, 6.28), d = i ? R(0.06, 0.16) : 0, h = R(0.25, 0.6), r = R(0.045, 0.08), x = Math.cos(a) * d, z = Math.sin(a) * d;
    const t = new THREE.CylinderGeometry(r, r * 0.8, h, 8, 1, true); t.translate(x, h / 2 - 0.03, z); parts.push(colorize(t, col('#ffffff')));
    const cap = new THREE.CircleGeometry(r * 0.92, 8).rotateX(-Math.PI / 2); cap.translate(x, h - 0.08, z); parts.push(colorize(cap, col('#3a3030')));
  }
  return mergeNI(parts).scale(1.4, 1.4, 1.4);
}
function makeKelp(blades = 6, hMin = 0.5, hMax = 1.6, w = 0.09, c0 = '#3a4a1c', c1 = '#8a9a3a') {
  const pos = [], cl = [], A = col(c0), B = col(c1);
  for (let b = 0; b < blades; b++) {
    const a = R(0, 6.28), d = R(0, 0.18), bx = Math.cos(a) * d, bz = Math.sin(a) * d, H = R(hMin, hMax), ry = R(0, 6.28), lean = R(-0.25, 0.25), N = 6;
    const pt = (t, s) => { const y = t * H, off = Math.sin(t * 5 + b) * 0.06 + lean * t * t, ww = w * (0.5 + Math.sin(Math.PI * Math.min(1, t * 1.3)) * 0.7) * s; return [bx + Math.cos(ry) * ww + Math.sin(ry) * off, y, bz - Math.sin(ry) * ww + Math.cos(ry) * off]; };
    for (let i = 0; i < N; i++) {
      const t0 = i / N, t1 = (i + 1) / N, q = [pt(t0, -1), pt(t0, 1), pt(t1, -1), pt(t1, 1)], c = [A.clone().lerp(B, t0), A.clone().lerp(B, t1)];
      for (const [k, ci] of [[0, 0], [1, 0], [2, 1], [1, 0], [3, 1], [2, 1]]) { pos.push(...q[k]); cl.push(c[ci].r, c[ci].g, c[ci].b); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
  g.computeVertexNormals(); return g;
}
function makeStarfish() {
  const sh = new THREE.Shape();
  for (let i = 0; i <= 10; i++) { const a = i / 10 * 6.283, r = i % 2 ? 0.045 : 0.13; i ? sh.lineTo(Math.sin(a) * r, Math.cos(a) * r) : sh.moveTo(0, r); }
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1 }).rotateX(-Math.PI / 2);
  g.deleteAttribute('uv'); return colorize(g, col('#ffffff')).scale(1.6, 1.6, 1.6);
}
function makeUrchin() {
  const parts = [colorize(new THREE.SphereGeometry(0.06, 8, 6).scale(1, 0.7, 1), col('#ffffff'))];
  for (let i = 0; i < 18; i++) { const d = randUnit(); if (d.y < -0.2) d.y = -d.y; parts.push(cylBetween(d.clone().multiplyScalar(0.04), d.clone().multiplyScalar(0.13), 0.008, 0.001, col('#ffffff'), 3)); }
  parts.forEach(p => p.deleteAttribute('uv'));
  return mergeNI(parts).scale(1.5, 1.5, 1.5);
}
// ── matériaux
const LM = {
  leaves: lam({ map: leafTex, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true }, { lw: 0.011, flutter: true, fakeNormal: true }),
  needles: lam({ map: needleTex, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true }, { lw: 0.008, flutter: true, fakeNormal: true }),
  bush: lam({ map: leafTex, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true }, { lw: 0.03, flutter: true, fakeNormal: true }),
  bark: lam({ vertexColors: true }, { lw: 0.011 }),
  grass: lam({ map: grassTex, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true }, { lw: 0.12, fakeNormal: true }),
  stone: lam({ vertexColors: true }, {}),
  coral: lam({ vertexColors: true }, {}),
  algae: lam({ vertexColors: true, side: THREE.DoubleSide }, { sway: 0.07, fakeNormal: true }),
};
LM.leaves.shadowSide = LM.needles.shadowSide = LM.bush.shadowSide = THREE.DoubleSide;
const LDM = { leaves: depthMat(leafTex, 0.42, 0.011, true), needles: depthMat(needleTex, 0.42, 0.008, true), bush: depthMat(leafTex, 0.42, 0.03, true) };

// ──── 03-terrain.js
// ════════════════════════════════════════════════════════════════════
//  Sol : tronçons de 64 m (pas de 1 m près des côtes, plus lâche au large), couleurs calculées dans le shader
//  à partir de la hauteur, de la pente et des masques (roche, posidonie, sentier, falaise).
// ════════════════════════════════════════════════════════════════════
const C = c => new THREE.Color(c);
// Palette et rendu du sol repris de Lisière : couleur de base par zones (maquis, pinède, littoral, calcaire),
// puis texture de détail tuilable (brins d'herbe couchée, gravier, aiguilles tombées) qui module la couleur
// et donne du relief à l'éclairage ; litière et ombre douce sous les arbres (masque tVeg).
const groundU = {
  tVeg: { value: null }, tDetail: { value: groundDetail }, uBump: { value: 0.9 }, uMap: { value: new THREE.Vector3(HO, HO, HN * HC) },
  cSand: { value: C('#e8d6aa') }, cSoil: { value: C('#a07658') }, cNeedle: { value: C('#7a5c3c') }, cGar: { value: C('#9a9658') }, cGarD: { value: C('#6a7240') },
  cDry: { value: C('#c4b47a') }, cLime: { value: C('#e2dccd') }, cLimeD: { value: C('#a49c8b') }, cPath: { value: C('#d2bd96') },
  cSeaSand: { value: C('#efe3c3') }, cSeaRock: { value: C('#9a8d77') }, cAlgR: { value: C('#bd6f64') }, cAlgG: { value: C('#8b9450') }, cMatte: { value: C('#4a5630') },
};
const groundMat = patch(new THREE.MeshLambertMaterial({ color: 0xffffff }), {});
{
  const prev = groundMat.onBeforeCompile;
  groundMat.onBeforeCompile = (sh) => {
    prev(sh); Object.assign(sh.uniforms, groundU);
    sh.vertexShader = 'varying vec3 vWN; attribute vec4 aMask; varying vec4 vM;\n' + sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vWN = objectNormal; vM = aMask;');
    sh.fragmentShader = `varying vec3 vWN; varying vec4 vM; uniform sampler2D tVeg, tDetail; uniform vec3 uMap; uniform float uBump;
      uniform vec3 cSand, cSoil, cNeedle, cGar, cGarD, cDry, cLime, cLimeD, cPath, cSeaSand, cSeaRock, cAlgR, cAlgG, cMatte;
      ${NOISE_GLSL}
      vec4 gM; float gLand;
      // hauteur du détail : herbe, gravier ou litière selon le masque (comme Lisière)
      float gH(vec2 w){
        vec3 a = texture2D(tDetail, w * 0.28).rgb, b = texture2D(tDetail, w * 0.113 + vec2(0.37, 0.61)).rgb;
        float grass = a.r * 0.65 + b.r * 0.35, grav = a.g * 0.7 + b.g * 0.3, lit = a.b * 0.7 + b.b * 0.3;
        return mix(mix(grass, lit, gM.g), grav, gM.r);
      }
      vec3 gPerturb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float fd){
        vec3 sx = normalize(dFdx(surf_pos)), sy = normalize(dFdy(surf_pos));
        vec3 R1 = cross(sy, surf_norm), R2 = cross(surf_norm, sx);
        float det = dot(sx, R1) * fd;
        return normalize(abs(det) * surf_norm - sign(det) * (dHdxy.x * R1 + dHdxy.y * R2));
      }\n` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec3 wp = vFogWP; float h = wp.y; vec3 n = normalize(vWN); float slope = 1. - n.y;
        vec2 vuv = (wp.xz - uMap.xy) / uMap.z; vec4 M = vM, VG = texture2D(tVeg, vuv) * step(abs(vuv.x - 0.5), 0.49) * step(abs(vuv.y - 0.5), 0.49);
        float n1 = vn(wp.xz * 0.06), n2 = vn(wp.xz * 0.35 + 7.), n3 = vn(wp.xz * 1.6 - 3.), n4 = vn(wp.xz * 5.);
        // ── terre : maquis clair / foncé, herbes sèches, terre rouge par endroits
        vec3 veg = mix(cGar, cGarD, smoothstep(0.35, 0.75, n1 * 0.6 + n2 * 0.4));
        veg = mix(veg, cDry, smoothstep(0.5, 0.85, n2 * 0.7 + n3 * 0.3) * 0.75);
        vec3 L = mix(cSoil, veg, smoothstep(0.16, 0.42, n1 * 0.45 + n2 * 0.55 + 0.05));
        // sous les arbres : litière d'aiguilles, plus sombre
        float lit = clamp(VG.r * 1.6, 0., 1.);
        L = mix(L, cNeedle * (0.9 + 0.2 * n3), lit * 0.75);
        L = mix(L, cPath * (0.92 + 0.12 * n4), M.b);
        float beach = smoothstep(2.0, 0.9, h + (n2 - 0.5) * 1.2) * (1. - M.a * 0.85);
        L = mix(L, cSand * (0.94 + 0.1 * n3), beach);
        float strata = vn(vec2(wp.x * 0.25 + wp.z * 0.25, h * 2.6)) * 0.7 + vn(vec2(wp.x * 0.9 - wp.z * 0.7, h * 7.)) * 0.3;
        vec3 lime = mix(cLime, cLimeD, smoothstep(0.45, 0.85, strata) * 0.75);
        lime *= 0.9 + 0.12 * n3;
        // parois : coulures verticales (grises, ocre), fissures, ombre sous les vires
        { float u = dot(wp.xz, vec2(0.71, 0.71)) + dot(wp.xz, vec2(-0.6, 0.8)) * 0.3;
          float sk = vn(vec2(u * 0.9, h * 0.07)) * 0.65 + vn(vec2(u * 3.1, h * 0.18)) * 0.35;
          lime = mix(lime, lime * vec3(0.78, 0.76, 0.74), smoothstep(0.55, 0.85, sk) * 0.8);
          lime = mix(lime, lime * vec3(1.02, 0.9, 0.74), smoothstep(0.6, 0.9, vn(vec2(u * 0.5 + 9., h * 0.12))) * 0.6);
          // fissures : traits presque verticaux et interrompus
          float cr = abs(vn(vec2(u * 2.2, h * 0.16)) - 0.5), seg = smoothstep(0.55, 0.75, vn(vec2(u * 0.9 + 4., h * 0.45)));
          lime *= 1. - (1. - smoothstep(0.0, 0.025, cr)) * seg * 0.4; }
        float rk = smoothstep(0.3, 0.52, slope + (n2 - 0.5) * 0.2 + M.a * 0.08);
        L = mix(L, lime, rk);
        // masque du détail : gravier (sentier, sable, calcaire), litière (sous les arbres)
        gM = vec4(clamp(max(max(M.b, beach), rk * 0.6), 0., 1.), lit, 0., 0.);
        gLand = smoothstep(-0.2, 0.4, h);
        float gh = gH(wp.xz);
        float lumG = dot(L, vec3(0.3, 0.59, 0.11));
        L *= mix(0.66 + gh * 0.68, 0.94 + gh * 0.1, smoothstep(0.55, 0.8, lumG));
        L = mix(L, L * vec3(1.1, 1.07, 0.82), smoothstep(0.55, 0.9, gh) * (1. - gM.r) * (1. - gM.g));
        L *= 1. - lit * 0.22;   // ombre douce au pied des arbres
        // ── fond marin
        float rip = sin(dot(wp.xz, vec2(0.8, 0.6)) * 4.2 + n2 * 7. + n3 * 2.) * 0.5 + 0.5;
        vec3 S = cSeaSand * (0.9 + 0.1 * n2) * (0.93 + 0.1 * rip * smoothstep(0.3, 0.05, slope));
        float rr = max(M.r, smoothstep(0.32, 0.55, slope));
        vec3 rock = mix(cSeaRock * (0.85 + 0.25 * n3), cAlgR, smoothstep(0.55, 0.85, n2 * 0.6 + n4 * 0.4) * 0.6);
        rock = mix(rock, cAlgG, smoothstep(-6., -1., h) * smoothstep(0.4, 0.7, n3) * 0.7);
        rock = mix(rock, lime * 0.85, smoothstep(-2.5, 0., h) * 0.6);
        S = mix(S, rock, rr);
        S = mix(S, cMatte * (0.8 + 0.4 * n3), M.g * (1. - rr));
        S *= 0.93 + 0.14 * texture2D(tDetail, wp.xz * 0.2).g;   // grains et graviers sur le sable
        L = mix(L, L * vec3(0.72, 0.68, 0.62), smoothstep(0.3, 0.02, h) * (1. - rk * 0.5));
        diffuseColor.rgb = mix(S, L, smoothstep(-0.45, 0.2, h));
      }`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec2 dx = dFdx(vFogWP.xz), dy = dFdy(vFogWP.xz);
        float h0 = gH(vFogWP.xz);
        vec2 dh = vec2(gH(vFogWP.xz + dx) - h0, gH(vFogWP.xz + dy) - h0) * uBump * (1. + gM.r * 0.8) * gLand;
        normal = gPerturb(-vViewPosition, normal, dh, faceDirection); }`);
  };
  groundMat.customProgramCacheKey = () => 'ground3';
}
// ════════════════════════════════════════════════════════════════════
//  Tronçons de 64 m chargés autour du joueur, du plus proche au plus loin, avec un budget de temps par image :
//   ≤ 2 tronçons : pas de 1 m (grille gardée pour la physique), ombres portées
//   ≤ 7 tronçons : pas de 4 m (+ fenêtre « eau »)
//   ≤ 14 tronçons : pas de 8 m, seulement s'il y a une île (silhouettes à l'horizon)
//  Le décor (arbres, rochers, posidonie) des îles générées suit les tronçons ≤ 4.
// ════════════════════════════════════════════════════════════════════
const CHK = 64, CHUNKS = new Map(), TERRAIN = new Set();
const ckey = (i, j) => i * 65536 + j;
const _ps = { h: 0, rock: 0, posi: 0, cliff: 0 };
// hauteur + masques (roche, posidonie, sentier, falaise) en un point du monde
function sampleAll(x, z, out) {
  if (inStart(x, z)) {
    out.h = sampleGrid(HMAP, x, z); out.rock = maskAt(ROCK, x, z); out.posi = maskAt(POSI, x, z); out.path = maskAt(PATH, x, z);
    const r = Math.hypot(x, z); out.cliff = r < START_R0 ? cliffAt(x, z) : lerp(cliffAt(x, z), procSample(x, z, _ps).cliff, smooth(START_R0, START_R1, r));
  } else { procSample(x, z, _ps); out.h = _ps.h; out.rock = _ps.rock; out.posi = _ps.posi; out.path = 0; out.cliff = _ps.cliff; }
  return out;
}
const _sa = { h: 0, rock: 0, posi: 0, path: 0, cliff: 0 };
function buildChunkMesh(ci, cj, step) {
  const x0 = ci * CHK, z0 = cj * CHK, n = CHK / step, N1 = n + 1, G = n + 3;
  // hauteurs avec une marge d'un pas (normales par différences centrées, sans couture)
  const Hg = new Float32Array(G * G), Mk = new Float32Array(N1 * N1 * 4);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const x = x0 + (i - 1) * step, z = z0 + (j - 1) * step, inner = i >= 1 && j >= 1 && i <= N1 && j <= N1;
    if (inner) { sampleAll(x, z, _sa); Hg[j * G + i] = _sa.h; const m = ((j - 1) * N1 + (i - 1)) * 4; Mk[m] = _sa.rock; Mk[m + 1] = _sa.posi; Mk[m + 2] = _sa.path; Mk[m + 3] = _sa.cliff; }
    else Hg[j * G + i] = worldH(x, z);
  }
  const pos = [], nor = [], msk = [], idx = [];
  for (let j = 0; j < N1; j++) for (let i = 0; i < N1; i++) {
    const k = (j + 1) * G + (i + 1), hx = Hg[k + 1] - Hg[k - 1], hz = Hg[k + G] - Hg[k - G], l = Math.hypot(hx, 2 * step, hz);
    pos.push(x0 + i * step, Hg[k], z0 + j * step); nor.push(-hx / l, 2 * step / l, -hz / l);
    const m = (j * N1 + i) * 4; msk.push(Mk[m], Mk[m + 1], Mk[m + 2], Mk[m + 3]);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * N1 + i, b = a + 1, c = a + N1, d = c + 1; idx.push(a, c, b, b, c, d); }
  // jupe : masque les fentes entre tronçons de pas différents
  const ring = [];
  for (let i = 0; i <= n; i++) ring.push(i);
  for (let j = 1; j <= n; j++) ring.push(j * N1 + n);
  for (let i = n - 1; i >= 0; i--) ring.push(n * N1 + i);
  for (let j = n - 1; j >= 1; j--) ring.push(j * N1);
  ring.push(0);
  const base = pos.length / 3, drop = step * 1.5 + 2;
  for (const k of ring) { pos.push(pos[k * 3], pos[k * 3 + 1] - drop, pos[k * 3 + 2]); nor.push(nor[k * 3], nor[k * 3 + 1], nor[k * 3 + 2]); msk.push(msk[k * 4], msk[k * 4 + 1], msk[k * 4 + 2], msk[k * 4 + 3]); }
  for (let s2 = 0; s2 < ring.length - 1; s2++) { const a = ring[s2], b = ring[s2 + 1], c = base + s2, d = base + s2 + 1; idx.push(a, b, c, b, d, c); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('aMask', new THREE.Float32BufferAttribute(msk, 4));
  geo.setIndex(idx); geo.computeBoundingSphere();
  const me = new THREE.Mesh(geo, groundMat); me.receiveShadow = true; me.castShadow = step === 1;
  // grille de 1 m gardée pour la physique (terrainH)
  if (step === 1) { const g = new Float32Array(65 * 65); for (let j = 0; j < 65; j++) for (let i = 0; i < 65; i++) g[j * 65 + i] = Hg[(j + 1) * G + (i + 1)]; NEAR.set(ckey(ci, cj), { x0, z0, g }); }
  return me;
}
function hasLand(ci, cj) {
  for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) if (worldH(ci * CHK + i * 16, cj * CHK + j * 16) > -1.5) return true;
  return false;
}
function dropMesh(c) { if (c.mesh) { scene.remove(c.mesh); c.mesh.geometry.dispose(); TERRAIN.delete(c.mesh); c.mesh = null; } }
function setLod(c, lod) {
  const old = c.mesh;
  if (lod === 8 && !hasLand(c.ci, c.cj)) { c.mesh = null; }
  else { c.mesh = buildChunkMesh(c.ci, c.cj, lod); scene.add(c.mesh); if (lod <= 4) TERRAIN.add(c.mesh); }
  if (old) { scene.remove(old); old.geometry.dispose(); TERRAIN.delete(old); }
  if (lod !== 1) NEAR.delete(ckey(c.ci, c.cj));
  c.lod = lod;
}
const LOD_R = [2, 7, 14], DECO_R = 4;
function updateChunks(cx, cz, budget = 5, maxD = LOD_R[2]) {
  const t0 = performance.now(), ci0 = Math.floor(cx / CHK), cj0 = Math.floor(cz / CHK), R = LOD_R[2];
  for (let d = 0; d <= maxD; d++) {
    for (let cj = cj0 - d; cj <= cj0 + d; cj++) for (let ci = ci0 - d; ci <= ci0 + d; ci++) {
      if (Math.max(Math.abs(ci - ci0), Math.abs(cj - cj0)) !== d) continue;
      const k = ckey(ci, cj); let c = CHUNKS.get(k);
      if (!c) { c = { ci, cj, lod: 0, mesh: null, deco: null }; CHUNKS.set(k, c); }
      const want = d <= LOD_R[0] ? 1 : d <= LOD_R[1] ? 4 : 8;
      let work = false;
      if (d <= LOD_R[1] && !winHas(ci * CHK + 1, cj * CHK + 1)) { fillWindow(ci, cj); work = true; }
      if (c.lod !== want) { setLod(c, want); work = true; }
      if (d <= DECO_R && !c.deco) { c.deco = buildDeco(ci, cj); work = true; }
      if (work && performance.now() - t0 > budget) return false;
    }
  }
  // décharge ce qui est loin
  for (const [k, c] of CHUNKS) {
    const d = Math.max(Math.abs(c.ci - ci0), Math.abs(c.cj - cj0));
    if (c.deco && d > DECO_R + 1) { disposeDeco(c.deco); c.deco = null; }
    if (d > R + 1) { dropMesh(c); NEAR.delete(k); CHUNKS.delete(k); }
  }
  return true;
}

// ──── 04-eau.js
// ════════════════════════════════════════════════════════════════════
//  L'eau.
//  Houle : somme de vagues de Gerstner (dispersion des eaux profondes ω² = g·k), amorties sur les hauts-fonds,
//  plus des rouleaux qui arrivent perpendiculairement au rivage (lus dans la carte des distances) et montent sur la plage.
//  La même fonction sert au rendu (shader) et à la physique (bateau, nageur, caméra).
//  Rendu : réfraction de la scène, absorption par canal selon l'épaisseur d'eau traversée, réflexion du ciel
//  et de la côte (marche dans l'écran), Fresnel, reflet du soleil, transluminescence des crêtes, écume.
//  Vu d'en dessous : fenêtre de Snell (48,6°) et réflexion totale au-delà.
// ════════════════════════════════════════════════════════════════════
const G = 9.81, NW = 8;
const SEA = { level: 0.9, windA: 3.5 };   // houle (0 calme … 2 agitée), direction vers laquelle va la houle (rad)
const WAVES = [];
function setupWaves() {
  WAVES.length = 0;
  const r = mulberry32(77);
  const lam = [31, 19, 12.5, 8.1, 5.3, 3.6, 2.4, 1.6], st = [0.055, 0.07, 0.08, 0.085, 0.08, 0.07, 0.06, 0.05];
  for (let i = 0; i < NW; i++) {
    const a = SEA.windA + (r() - 0.5) * (i < 2 ? 0.5 : 1.3), k = TAU / lam[i];
    WAVES.push({ dx: Math.cos(a), dz: Math.sin(a), k, w: Math.sqrt(G * k), A: st[i] / k, ph: r() * TAU });
  }
}
setupWaves();
const waterU = {
  uTime: U.wfTime, uSea: { value: SEA.level }, uChop: { value: 0.85 },
  wv: { value: Array.from({ length: NW }, () => new THREE.Vector4()) }, wa: { value: Array.from({ length: NW }, () => new THREE.Vector4()) },
  tWorld: { value: null }, uMap: { value: new THREE.Vector3(0, 0, WSPAN) }, uCenter: { value: new THREE.Vector3() },
  tScene: { value: null }, tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.3 }, uFar: { value: 1400 },
  uVP: { value: new THREE.Matrix4() }, uInvVP: { value: new THREE.Matrix4() },
  uScat: { value: new THREE.Color('#0c4a6e') }, uDeep: U.wfDeep, uSunCol: U.wfSunCol, uFogCol: { value: new THREE.Color() }, uFogD: { value: 0.002 },
  uUnder: U.wfUnder,
  ...skyU,
};
function syncWaveUniforms() {
  WAVES.forEach((w, i) => { waterU.wv.value[i].set(w.dx, w.dz, w.k, w.w); waterU.wa.value[i].set(w.A, 0, w.ph, 0); });
  waterU.uSea.value = SEA.level; waterU.uChop.value = 0.85 / Math.max(1, SEA.level);
}
syncWaveUniforms();
// ── version JS (physique) : mêmes vagues, même amortissement, mêmes rouleaux
function vnJ(x, y) {
  const h = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  return lerp(lerp(h(ix, iy), h(ix + 1, iy), fx), lerp(h(ix, iy + 1), h(ix + 1, iy + 1), fx), fy);
}
function shoreWave(x, z, sd, t) {
  const env = smooth(34, 5, sd);
  if (env <= 0) return 0;
  const ph = sd * 0.42 + t * 1.25 + vnJ(x * 0.03, z * 0.03) * 4;
  const w = Math.pow(0.5 + 0.5 * Math.sin(ph), 4);
  return w * 0.3 * env * SEA.level * (0.6 + 0.4 * vnJ(x * 0.04 + t * 0.03, z * 0.04));
}
const _wd = [0, 0, 0];
function gerstner(x, z, t, att, out = _wd) {
  let dx = 0, dy = 0, dz = 0; const chop = waterU.uChop.value;
  for (const w of WAVES) {
    const th = (w.dx * x + w.dz * z) * w.k - w.w * t + w.ph, c = Math.cos(th), s = Math.sin(th), A = w.A * SEA.level * att;
    dx += chop * A * w.dx * c; dz += chop * A * w.dz * c; dy += A * s;
  }
  out[0] = dx; out[1] = dy; out[2] = dz; return out;
}
const waveAtt = depth => clamp(depth / 4, 0.25, 1);
// hauteur de la surface au point (x, z) : on remonte le déplacement horizontal (deux itérations suffisent)
function waterH(x, z, t = U.wfTime.value) {
  const att = waveAtt(-terrainH(x, z));
  let x0 = x, z0 = z;
  for (let i = 0; i < 2; i++) { gerstner(x0, z0, t, att); x0 = x - _wd[0]; z0 = z - _wd[2]; }
  gerstner(x0, z0, t, att);
  return _wd[1] + shoreWave(x, z, shoreDist(x, z), t);
}

const WAVE_GLSL = /* glsl */`
uniform float uTime, uSea, uChop; uniform vec4 wv[${NW}], wa[${NW}];
uniform sampler2D tWorld; uniform vec3 uMap;
uniform vec3 uCenter;
// fenêtre torique (1 024 m autour du joueur) : au-delà, on considère le grand large
vec4 worldAt(vec2 xz){ vec4 w = texture2D(tWorld, (xz - uMap.xy) / uMap.z); float k = smoothstep(470., 400., max(abs(xz.x - uCenter.x), abs(xz.y - uCenter.z))); return mix(vec4(-60., 64., 0., 1.), w, k); }
float shoreW(vec2 xz, float sd, out float crest){
  float env = smoothstep(34., 5., sd);
  float ph = sd * 0.42 + uTime * 1.25 + vn(xz * 0.03) * 4.;
  float w = pow(0.5 + 0.5 * sin(ph), 4.);
  crest = w * env;
  return w * 0.3 * env * uSea * (0.6 + 0.4 * vn(xz * 0.04 + uTime * 0.03));
}`;
const waterMat = new THREE.ShaderMaterial({
  uniforms: waterU, side: THREE.DoubleSide,
  vertexShader: /* glsl */`
    ${NOISE_GLSL}
    ${WAVE_GLSL}
    varying vec3 vWP; varying vec2 vXZ; varying float vJ, vAtt, vCrest, vSd, vFar;
    void main(){
      vec2 xz = position.xz + uCenter.xz;
      vec4 W = worldAt(xz);
      float depth = -W.r, att = clamp(depth / 4., 0.25, 1.);
      float far = 1. - smoothstep(260., 1100., length(xz - cameraPosition.xz));
      vec3 d = vec3(0.); float jx = 0., jz = 0., jxz = 0.;
      for (int i = 0; i < ${NW}; i++) {
        vec4 v = wv[i], a = wa[i];
        float th = dot(v.xy, xz) * v.z - v.w * uTime + a.z, c = cos(th), s = sin(th);
        float A = a.x * uSea * att * far;
        d.x += uChop * A * v.x * c; d.z += uChop * A * v.y * c; d.y += A * s;
        float q = uChop * A * v.z * s;
        jx += q * v.x * v.x; jz += q * v.y * v.y; jxz += q * v.x * v.y;
      }
      float cr; d.y += shoreW(xz, W.g, cr) * far;
      vJ = (1. - jx) * (1. - jz) - jxz * jxz; vAtt = att; vCrest = cr; vSd = W.g; vFar = far;
      vXZ = xz; vWP = vec3(xz.x + d.x, d.y, xz.y + d.z);
      gl_Position = projectionMatrix * viewMatrix * vec4(vWP, 1.);
    }`,
  fragmentShader: /* glsl */`
    ${NOISE_GLSL}
    ${WAVE_GLSL}
    ${SKY_GLSL}
    ${WATER_GLSL}
    uniform sampler2D tScene, tDepth; uniform vec2 uRes; uniform float uNear, uFar, uFogD, uUnder;
    uniform mat4 uVP, uInvVP; uniform vec3 uScat, uDeep, uSunCol, uFogCol;
    varying vec3 vWP; varying vec2 vXZ; varying float vJ, vAtt, vCrest, vSd, vFar;
    float linD(float d){ float z = d * 2. - 1.; return 2. * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
    vec3 worldFromDepth(vec2 uv, float d){ vec4 p = uInvVP * vec4(uv * 2. - 1., d * 2. - 1., 1.); return p.xyz / p.w; }
    // normale : Gerstner analytique + rouleaux + rides de vent en détail
    vec3 waveNormal(vec2 xz, float dist){
      float nx = 0., nz = 0., ny = 1.;
      for (int i = 0; i < ${NW}; i++) {
        vec4 v = wv[i], a = wa[i];
        float th = dot(v.xy, xz) * v.z - v.w * uTime + a.z, c = cos(th), s = sin(th);
        float A = a.x * uSea * vAtt * vFar, wa_ = v.z * A;
        nx -= v.x * wa_ * c; nz -= v.y * wa_ * c; ny -= uChop * wa_ * s;
      }
      // rouleaux : gradient numérique
      float c0, c1, c2; vec4 W1 = worldAt(xz + vec2(0.5, 0.)), W2 = worldAt(xz + vec2(0., 0.5));
      float h0 = shoreW(xz, vSd, c0), h1 = shoreW(xz + vec2(0.5, 0.), W1.g, c1), h2 = shoreW(xz + vec2(0., 0.5), W2.g, c2);
      nx -= (h1 - h0) * 2.; nz -= (h2 - h0) * 2.;
      vec3 n = normalize(vec3(nx, ny, nz));
      // rides : deux couches de bruit qui défilent avec le vent, s'effacent au loin
      float e = 0.08, rf = (0.22 + 0.12 * uSea) * (1. - smoothstep(30., 160., dist));
      vec2 p1 = xz * 1.3 + vec2(uTime * 0.6, uTime * 0.25), p2 = xz * 3.1 - vec2(uTime * 0.35, -uTime * 0.7);
      float r0 = vn(p1) + vn(p2) * 0.5;
      float rx = vn(p1 + vec2(e, 0.)) + vn(p2 + vec2(e, 0.)) * 0.5, rz = vn(p1 + vec2(0., e)) + vn(p2 + vec2(0., e)) * 0.5;
      n = normalize(n + vec3(-(rx - r0) / e, 0., -(rz - r0) / e) * rf * 0.18);
      return n;
    }
    float foamTex(vec2 p){
      float f = vn(p * 1.7 + uTime * 0.25) * 0.55 + vn(p * 4.3 - uTime * 0.4) * 0.3 + vn(p * 11.) * 0.15;
      return f;
    }
    // réflexion de la côte : marche dans l'écran le long du rayon réfléchi
    vec4 ssr(vec3 S, vec3 Rd){
      float t = 1.2;
      for (int i = 0; i < 16; i++) {
        vec3 q = S + Rd * t; vec4 c = uVP * vec4(q, 1.);
        vec2 uv = c.xy / c.w * 0.5 + 0.5;
        if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1. || c.w < 0.) break;
        float sd = linD(texture2D(tDepth, uv).r);
        if (c.w > sd + 0.1 && c.w < sd + t * 0.35 + 2.) {
          float fade = smoothstep(0., 0.12, min(min(uv.x, 1. - uv.x), min(uv.y, 1. - uv.y)));
          return vec4(texture2D(tScene, uv).rgb, fade);
        }
        t *= 1.38;
      }
      return vec4(0.);
    }
    void main(){
      vec2 suv = gl_FragCoord.xy / uRes;
      vec3 toCam = cameraPosition - vWP; float dist = length(toCam); vec3 Vd = toCam / dist;
      vec3 N = waveNormal(vXZ, dist);
      vec3 col;
      if (gl_FrontFacing) {
        // ── vu d'au-dessus
        float NdV = max(dot(N, Vd), 0.);
        float F = 0.02 + 0.98 * pow(1. - NdV, 5.);
        // réfraction : décalage proportionnel à la normale, annulé si ce qu'on vise est devant l'eau
        float d0 = texture2D(tDepth, suv).r;
        float thick0 = linD(d0) - dist;
        vec2 ruv = suv + N.xz * 0.035 * clamp(thick0 * 0.25, 0., 1.) * (1. - smoothstep(60., 250., dist));
        float dr = texture2D(tDepth, ruv).r;
        if (linD(dr) < dist) { ruv = suv; dr = d0; }
        vec3 P = worldFromDepth(ruv, dr);
        float path = dr >= 0.99999 ? 400. : length(P - vWP);
        float vdep = vWP.y - P.y;
        vec3 T = exp(-WEXT * path);
        vec3 refr = texture2D(tScene, ruv).rgb * T + uScat * (1. - T);
        // réflexion : ciel + côte
        vec3 Rd = reflect(-Vd, N); Rd.y = abs(Rd.y) + 0.01;
        vec3 refl = skyCol(normalize(Rd));
        vec4 sr = ssr(vWP, normalize(Rd));
        refl = mix(refl, sr.rgb, sr.a * 0.9);
        col = mix(refr, refl, F);
        // reflet du soleil : pic net + scintillement plus large selon la houle
        vec3 H = normalize(sunD + Vd); float nh = max(dot(N, H), 0.);
        col += uSunCol * (pow(nh, 1400.) * 60. + pow(nh, 160.) * (0.8 + uSea * 0.6)) * smoothstep(-0.05, 0.1, sunD.y);
        // transluminescence : le soleil traverse les crêtes, vert d'eau
        float ht = clamp(vWP.y * 1.6, 0., 1.);
        float sss = pow(max(dot(-Vd.xz, normalize(sunD.xz + 1e-4)), 0.), 3.) * ht * (1. - NdV);
        col += vec3(0.1, 0.55, 0.5) * uSunCol * sss * 0.18;
        // écume : liseré de contact, rouleaux qui déferlent, moutons au large
        float ft = foamTex(vXZ);
        float edge = smoothstep(0.14, 0.0, vdep + (ft - 0.5) * 0.12) * (1. - step(0.99999, dr));
        float brk = smoothstep(0.6, 0.95, vCrest) * smoothstep(2.2, 0.4, vdep) * smoothstep(0.5, 0.68, ft);
        float wash = smoothstep(0.5, 0.78, ft) * smoothstep(0.6, 0.05, vdep) * smoothstep(0.1, 0.6, vCrest) * 0.7;
        float caps = smoothstep(0.3, 0.02, vJ) * smoothstep(0.55, 0.75, ft) * smoothstep(0.7, 1.3, uSea);
        float foam = clamp(max(max(edge * 0.8, brk), max(wash, caps)), 0., 1.);
        vec3 fc = vec3(0.95, 0.97, 1.) * (hor * 0.25 + uSunCol * 0.32 * max(sunD.y, 0.15) + 0.35);
        col = mix(col, fc, foam * 0.92);
        // brume de chaleur au loin
        float f = 1. - exp(-uFogD * uFogD * dist * dist);
        col = mix(col, uFogCol, f);
      } else {
        // ── vu d'en dessous : fenêtre de Snell
        vec3 I = -Vd;                         // du regard vers la surface (vers le haut)
        vec3 Nd = normalize(vec3(N.x * 1.6, N.y, N.z * 1.6));   // vue d'en dessous, les vagues paraissent plus marquées
        vec3 tr = refract(I, -Nd, 1.333);
        // réflexion totale : un plafond d'argent qui renvoie l'eau d'en dessous
        vec3 Rm = reflect(I, -Nd);
        vec3 tir = uwScatter(normalize(vec3(Rm.x, -abs(Rm.y) * 0.4, Rm.z)), 0., uDeep, sunD, uSunCol) * 3.4;
        tir += uwScatter(vec3(0., 1., 0.), 0., uDeep, sunD, uSunCol) * 0.35 * (0.6 + 0.8 * foamTex(vXZ * 1.3));
        if (dot(tr, tr) < 1e-4) col = tir;
        else {
          tr = normalize(tr);
          float cosI = abs(dot(I, Nd)), Ft = 1. - pow(1. - cosI, 5.) * 0.98;
          vec3 sky = skyCol(vec3(tr.x, max(tr.y, 0.02), tr.z)) * 1.3;
          float s = max(dot(tr, sunD), 0.);
          sky += uSunCol * (pow(s, 600.) * 40. + pow(s, 40.) * 1.2);
          // le bord de la fenêtre se fond dans le miroir, avec un liseré clair
          float edgeK = smoothstep(0.0, 0.18, tr.y);
          col = mix(tir, sky * Ft, edgeK) + uSunCol * uDeep * 6. * smoothstep(0.18, 0.02, tr.y) * smoothstep(0., 0.04, tr.y);
        }
        float brkU = smoothstep(0.55, 0.95, vCrest) * smoothstep(3.5, 0.6, vSd) * smoothstep(0.45, 0.65, foamTex(vXZ));
        col = mix(col, vec3(0.75, 0.88, 0.95) * 0.8, brkU * 0.6);
        vec3 T = exp(-WEXT * dist);
        col = col * T + uwScatter(I, cameraPosition.y * 0.5, uDeep, sunD, uSunCol) * (1. - T);
      }
      gl_FragColor = vec4(col, 1.);
    }`,
});
let waterMesh = null;
function buildWater() {
  waterU.tWorld.value = tWorld;
  // grille radiale centrée sur le joueur : anneaux serrés près de lui (0,4 m) puis espacés jusqu'au large
  const rad = [0];
  let r = 0, dr = 0.4;
  while (r < 3200) { r += dr; rad.push(r); if (r > 46) dr *= 1.075; }
  const SEG = 256, pos = [], idx = [];
  pos.push(0, 0, 0);
  for (let i = 1; i < rad.length; i++) for (let s = 0; s < SEG; s++) { const a = s / SEG * TAU; pos.push(Math.cos(a) * rad[i], 0, Math.sin(a) * rad[i]); }
  for (let s = 0; s < SEG; s++) idx.push(0, 1 + (s + 1) % SEG, 1 + s);
  for (let i = 1; i < rad.length - 1; i++) for (let s = 0; s < SEG; s++) {
    const a = 1 + (i - 1) * SEG + s, b = 1 + (i - 1) * SEG + (s + 1) % SEG, c = a + SEG, d = b + SEG;
    idx.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
  waterMesh = new THREE.Mesh(geo, waterMat); waterMesh.frustumCulled = false; waterScene.add(waterMesh);
}
function updateWaterCenter(x, z) { waterU.uCenter.value.set(Math.round(x / 0.8) * 0.8, 0, Math.round(z / 0.8) * 0.8); }

// ════════════════════════════════════════════════════════════════════
//  Écume en traînées : sillage du bateau (centre turbulent + deux bras de Kelvin à 19,5°), sillage du nageur,
//  ronds dans l'eau. Rubans posés sur la surface, recalculés chaque image.
// ════════════════════════════════════════════════════════════════════
const foamU = { uTime: U.wfTime };
const trailMat = new THREE.ShaderMaterial({
  uniforms: { ...foamU, uSunCol: U.wfSunCol, uUnder: U.wfUnder }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  vertexShader: 'attribute float aA; attribute float aU; varying float vA, vU; varying vec3 vWP; void main(){ vA = aA; vU = aU; vec4 w = modelMatrix * vec4(position, 1.); vWP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: /* glsl */`uniform float uTime, uUnder; uniform vec3 uSunCol; varying float vA, vU; varying vec3 vWP;
    ${NOISE_GLSL}
    void main(){
      float side = 1. - abs(vU * 2. - 1.);
      float n = vn(vWP.xz * 2.2 + uTime * 0.2) * 0.6 + vn(vWP.xz * 6.5) * 0.4;
      float a = smoothstep(0.35, 0.7, n * (0.55 + side * 0.6)) * vA * smoothstep(0., 0.35, side);
      if (a < 0.01) discard;
      vec3 c = vec3(0.92, 0.96, 1.) * (0.55 + 0.35 * uSunCol);
      gl_FragColor = vec4(c, a * (uUnder > 0.5 ? 0.5 : 0.9));
    }`,
});
class Trail {
  constructor(max = 90, life = 9) {
    this.max = max; this.life = life; this.pts = [];
    const n = max * 2, g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
    const u = new Float32Array(n); for (let i = 0; i < max; i++) { u[i * 2] = 0; u[i * 2 + 1] = 1; } g.setAttribute('aU', new THREE.BufferAttribute(u, 1));
    const idx = []; for (let i = 0; i < max - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, trailMat); this.mesh.frustumCulled = false; waterScene.add(this.mesh);
  }
  // o : centre, (px, pz) : perpendiculaire, w0 : demi-largeur, spread : élargissement (m/s), off : décalage latéral qui grandit (bras)
  add(x, z, px, pz, w0, spread, str, off = 0) {
    const t = U.wfTime.value, l = this.pts[this.pts.length - 1];
    if (l && Math.hypot(l.x - x, l.z - z) < 0.45 && t - l.t < 0.5) return;
    this.pts.push({ x, z, px, pz, w0, spread, str, off, t });
    if (this.pts.length > this.max) this.pts.shift();
  }
  update() {
    const t = U.wfTime.value, P = this.mesh.geometry.attributes.position, A = this.mesh.geometry.attributes.aA, n = this.pts.length;
    while (this.pts.length && t - this.pts[0].t > this.life) this.pts.shift();
    for (let i = 0; i < this.max; i++) {
      const p = this.pts[Math.min(i, n - 1)];
      if (!p || i >= n) { A.setX(i * 2, 0); A.setX(i * 2 + 1, 0); if (p) { P.setXYZ(i * 2, p.x, -50, p.z); P.setXYZ(i * 2 + 1, p.x, -50, p.z); } continue; }
      const age = t - p.t, k = age / this.life, w = p.w0 + age * p.spread, o = p.off * age;
      const cx = p.x + p.px * o, cz = p.z + p.pz * o;
      const ax = cx - p.px * w, az = cz - p.pz * w, bx = cx + p.px * w, bz = cz + p.pz * w;
      P.setXYZ(i * 2, ax, waterH(ax, az) + 0.04, az); P.setXYZ(i * 2 + 1, bx, waterH(bx, bz) + 0.04, bz);
      const fadeIn = i === n - 1 ? 0 : 1, a = p.str * (1 - k) * (1 - k) * fadeIn;
      A.setX(i * 2, a); A.setX(i * 2 + 1, a);
    }
    P.needsUpdate = true; A.needsUpdate = true;
  }
  clear() { this.pts.length = 0; }
}
// ronds dans l'eau (marche dans les vagues, nageur à l'arrêt, plongeon)
const RIPN = 48;
const ripMat = new THREE.ShaderMaterial({
  uniforms: { uSunCol: U.wfSunCol }, transparent: true, depthWrite: false,
  polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  vertexShader: 'attribute float aT; varying vec2 vUv; varying float vT; void main(){ vUv = uv; vT = aT; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform vec3 uSunCol; varying vec2 vUv; varying float vT;
    void main(){ float r = length(vUv - 0.5) * 2.; float ring = smoothstep(0.08, 0., abs(r - 0.8)) + smoothstep(0.06, 0., abs(r - 0.55)) * 0.5;
      float a = ring * (1. - vT) * (1. - vT) * 0.7; if (a < 0.01) discard; gl_FragColor = vec4(vec3(0.95, 0.98, 1.) * (0.6 + 0.3 * uSunCol), a); }`,
});
const ripGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
ripGeo.setAttribute('aT', new THREE.InstancedBufferAttribute(new Float32Array(RIPN), 1));
const ripMesh = new THREE.InstancedMesh(ripGeo, ripMat, RIPN); ripMesh.frustumCulled = false; waterScene.add(ripMesh);
const RIPS = []; let ripI = 0;
function spawnRing(x, z, size = 1.6, life = 1.6) { RIPS[ripI] = { x, z, t: U.wfTime.value, size, life }; ripI = (ripI + 1) % RIPN; }
function updateRings() {
  const t = U.wfTime.value, aT = ripGeo.attributes.aT;
  for (let i = 0; i < RIPN; i++) {
    const r = RIPS[i]; let k = 1;
    if (r) { k = (t - r.t) / r.life; if (k < 1) { const s = r.size * (0.3 + k * 1.2); _o3.position.set(r.x, waterH(r.x, r.z) + 0.05, r.z); _o3.rotation.set(0, 0, 0); _o3.scale.set(s, 1, s); _o3.updateMatrix(); ripMesh.setMatrixAt(i, _o3.matrix); } }
    if (k >= 1) { _o3.scale.set(0, 0, 0); _o3.updateMatrix(); ripMesh.setMatrixAt(i, _o3.matrix); }
    aT.setX(i, Math.min(k, 1));
  }
  ripMesh.instanceMatrix.needsUpdate = true; aT.needsUpdate = true;
}
// bulles : montent en s'élargissant (loi de Boyle), oscillent, éclatent à la surface
const BUBN = 160;
const bubMat = new THREE.MeshBasicMaterial({ color: 0xeaf8ff, transparent: true, opacity: 0.55, depthWrite: false, fog: false });
const bubMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.05, 1), bubMat, BUBN); bubMesh.frustumCulled = false; waterScene.add(bubMesh);
const BUBS = []; let bubI = 0;
function spawnBubbles(x, y, z, n = 4, spread = 0.08) {
  for (let i = 0; i < n; i++) { BUBS[bubI] = { x: x + R(-spread, spread), y: y + R(-spread, spread), z: z + R(-spread, spread), s: R(0.5, 1.3), v: R(0.4, 0.8), ph: R(0, TAU) }; bubI = (bubI + 1) % BUBN; }
}
function updateBubbles(dt) {
  const t = U.wfTime.value;
  for (let i = 0; i < BUBN; i++) {
    const b = BUBS[i];
    if (b && b.y < -0.05) {
      b.y += b.v * dt * (1 + Math.max(0, -b.y) * 0.0); b.v = Math.min(b.v + dt * 0.5, 1.6);
      const grow = Math.cbrt((10 + 1.5) / (10 + Math.max(0, -b.y)));   // le volume double entre 10 m et la surface
      _o3.position.set(b.x + Math.sin(t * 6 + b.ph) * 0.04, b.y, b.z + Math.cos(t * 5 + b.ph) * 0.04);
      _o3.scale.setScalar(b.s * grow); _o3.updateMatrix(); bubMesh.setMatrixAt(i, _o3.matrix);
      if (b.y >= -0.05) { spawnRing(b.x, b.z, 0.5, 0.8); }
    } else { _o3.scale.setScalar(0); _o3.updateMatrix(); bubMesh.setMatrixAt(i, _o3.matrix); }
  }
  bubMesh.instanceMatrix.needsUpdate = true;
}

// ── neige marine : poussières en suspension autour de la caméra (sous l'eau seulement), donnent la profondeur
const SNOW_N = 900, SNOW_BOX = 16;
const snowGeo = new THREE.BufferGeometry();
{ const p = new Float32Array(SNOW_N * 3); for (let i = 0; i < p.length; i++) p[i] = Math.random(); snowGeo.setAttribute('position', new THREE.BufferAttribute(p, 3)); }
const snowMat = new THREE.ShaderMaterial({
  uniforms: { uTime: U.wfTime, uBox: { value: SNOW_BOX }, uDeep: U.wfDeep, uSun: U.wfSun, uSunCol: U.wfSunCol, uPx: { value: 1 } },
  transparent: true, depthWrite: false,
  vertexShader: /* glsl */`uniform float uTime, uBox, uPx; varying float vA; varying vec3 vWP;
    void main(){
      vec3 drift = vec3(sin(uTime * 0.13 + position.y * 9.) * 0.4, uTime * 0.05 + sin(uTime * 0.3 + position.x * 7.) * 0.15, uTime * 0.07);
      vec3 p = mod(position * uBox + drift - cameraPosition, uBox) + cameraPosition - uBox * 0.5;
      vWP = p; vec4 mv = viewMatrix * vec4(p, 1.);
      float d = -mv.z;
      vA = smoothstep(0.6, 2., d) * smoothstep(uBox * 0.5, uBox * 0.25, length(p - cameraPosition)) * step(p.y, -0.2);
      gl_PointSize = max(1., (fract(position.z * 91.) > 0.85 ? 2.4 : 1.4) * 6. / d * uPx);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */`${WATER_GLSL}
    uniform vec3 uDeep, uSun, uSunCol; varying float vA; varying vec3 vWP;
    void main(){
      if (vA < 0.02) discard;
      vec3 c = uDeep * 6. + uSunCol * 0.25 * exp(WABS * vWP.y);
      gl_FragColor = vec4(c, vA * 0.55);
    }`,
});
const snow = new THREE.Points(snowGeo, snowMat); snow.frustumCulled = false; waterScene.add(snow);
function updateSnow(px) { snow.visible = U.wfUnder.value > 0.5; snowMat.uniforms.uPx.value = px; }

// ──── 05-objets.js
// ════════════════════════════════════════════════════════════════════
//  Objets : rochers calcaires, cabanon, ponton, chapelle, phare, arche sous-marine, amphores, bouées.
//  Collisions : cercles pour la marche, sphères pour la nage ; DECKS = surfaces praticables (ponton).
// ════════════════════════════════════════════════════════════════════
const COLL = [], CGRID = new Map(), SPH = [];
const gkey = (i, j) => i * 4096 + j;
function addColl(x, z, r) {
  const c = { x, z, r }; COLL.push(c);
  for (let i = Math.floor((x - r) / 8); i <= Math.floor((x + r) / 8); i++) for (let j = Math.floor((z - r) / 8); j <= Math.floor((z + r) / 8); j++) {
    const k = gkey(i, j); if (!CGRID.has(k)) CGRID.set(k, []); CGRID.get(k).push(c);
  }
}
function collides(x, z, pr = 0.3) {
  const l = CGRID.get(gkey(Math.floor(x / 8), Math.floor(z / 8))); if (!l) return false;
  for (const c of l) if (Math.hypot(c.x - x, c.z - z) < c.r + pr) return true;
  return false;
}
const DECKS = [];
// y0 → y1 sur les « ramp » premiers mètres (rampe d'accès depuis la plage)
function addDeck(a, b, hw, y, y0 = y, ramp = 0) { const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz); DECKS.push({ a, b, hw, y, y0, ramp, L, dir: { x: dx / L, z: dz / L } }); }
const deckY = (d, al) => d.ramp > 0 && al < d.ramp ? lerp(d.y0, d.y, al / d.ramp) : d.y;
function deckAt(x, z) {
  let by = -99;
  for (const d of DECKS) {
    const px = x - d.a.x, pz = z - d.a.z, al = px * d.dir.x + pz * d.dir.z;
    if (al < -0.1 || al > d.L + 0.1 || Math.abs(-px * d.dir.z + pz * d.dir.x) > d.hw) continue;
    by = Math.max(by, deckY(d, clamp(al, 0, d.L)));
  }
  return by;
}
function groundAt(x, z) { return Math.max(terrainH(x, z), deckAt(x, z)); }

// ── rochers : modèle de Lisière (lsRock, voir 02b)
const rockMat = LM.stone, ROCKG = {};
function buildRocks() {
  const V1 = ['boulder', 'slab', 'round', 'spire'].map(k => lsRock(k, false, true, 3)), V2 = ['boulder', 'slab', 'round'].map(k => lsRock(k, true, false, 2, true));
  ROCKG.land = V1; ROCKG.sea = V2;
  const L1 = [[], [], [], []], L2 = [[], [], []];
  for (let n = 0; n < 9000; n++) {
    const x = R(-440, 440), z = R(-440, 440), h = terrainH(x, z); if (Math.hypot(x, z) > 460) continue;
    const nn = normalAt(x, z, 1.2), slope = 1 - nn.y;
    if (h > 0.3) {
      // sur terre : là où le calcaire affleure, et au bord de l'eau au pied des falaises
      if (slope < 0.12 && rnd() > 0.12) continue;
      if (maskAt(PATH, x, z) > 0.2 || nearSite(x, z, 9)) continue;
      const s = R(0.4, 1.6) * (slope > 0.3 ? 1.6 : 1) * (rnd() < 0.08 ? 2.2 : 1);
      L1[RI(0, 3)].push({ x, y: h - s * 0.15, z, s, sy: R(0.6, 1.1), ry: R(0, TAU), rx: (nn.z) * 0.6, rz: -nn.x * 0.6, c: tone('#ffffff', 0.07) });
      if (s > 1.2) addColl(x, z, s * 0.8);
    } else if (h < -0.6) {
      const rk = maskAt(ROCK, x, z) + slope * 0.8;
      if (rnd() > rk * 0.9) continue;
      const s = R(0.5, 2.6) * (rnd() < 0.1 ? 2 : 1);
      L2[RI(0, 2)].push({ x, y: h - s * 0.2, z, s, sy: R(0.5, 1), ry: R(0, TAU), c: tone('#ffffff', 0.1) });
      if (s > 1.2) SPH.push({ x, y: h + s * 0.2, z, r: s * 0.85 });
    }
  }
  // rochers éboulés sur la plage et dans l'eau peu profonde au pied des falaises
  for (let n = 0; n < 1600; n++) {
    const x = R(-440, 440), z = R(-440, 440), h = terrainH(x, z);
    if (h > 1.2 || h < -3.5 || cliffAt(x, z) < 0.5 || nearSite(x, z, 10)) continue;
    const s = R(0.5, 2.2);
    L1[RI(0, 3)].push({ x, y: h - s * 0.2, z, s, sy: R(0.5, 1), ry: R(0, TAU), c: tone('#f0f0f0', 0.08) });
    if (h > -0.9 && s > 1) addColl(x, z, s * 0.75);
  }
  L1.forEach((l, i) => scatter(V1[i], rockMat, l, { shadow: true }));
  L2.forEach((l, i) => scatter(V2[i], rockMat, l, { shadow: true }));
}
function nearSite(x, z, r) {
  const sites = [SITE.house, SITE.chapel, SITE.lighthouse, SITE.wreck, SITE.arch].filter(Boolean);
  if (sites.some(s => Math.hypot(s.x - x, s.z - z) < r)) return true;
  const j = SITE.jetty; return segDist(x, z, j.a.x - j.dir.x * 8, j.a.z - j.dir.z * 8, j.b.x, j.b.z) < 4;
}

// ── formes simples (en couleurs de sommets)
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r1, r2, h, s = 12) => new THREE.CylinderGeometry(r1, r2, h, s);
// toit de tuiles à deux pans (tuiles rondes simulées par des rangées)
function roof(w, d, h, color = '#c46a45') {
  const geos = [];
  const sl = Math.hypot(w / 2, h), ang = Math.atan2(h, w / 2);
  for (const sx of [-1, 1]) {
    const g = box(sl + 0.3, 0.14, d + 0.4); g.rotateZ(sx * -ang); g.translate(sx * w / 4, h / 2 + 0.05, 0); geos.push(colorGeo(g, tone(color, 0.05)));
    for (let i = 0; i < Math.floor(d / 0.36); i++) {
      const t = cyl(0.1, 0.1, sl + 0.2, 6); t.rotateZ(Math.PI / 2 + sx * -ang); t.translate(sx * w / 4, h / 2 + 0.16, -d / 2 + 0.2 + i * 0.36);
      geos.push(colorGeo(t, tone(color, 0.12)));
    }
  }
  // pignons
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-w / 2, 0, 0, w / 2, 0, 0, 0, h, 0], 3)); tri.computeVertexNormals();
  for (const sz of [-1, 1]) { const t = tri.clone(); if (sz < 0) t.rotateY(Math.PI); t.translate(0, 0, sz * d / 2); geos.push(colorGeo(t, '#efe7da')); }
  return mergeGeometries(geos);
}
function buildHouse() {
  const s = SITE.house, M = (x, y, z, ry = 0) => mat4(s.x, s.y, s.z, 0, s.ry, 0).multiply(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), V(1, 1, 1)));
  const W = 5.2, D = 4, H = 2.7;
  put(box(W, H, D).translate(0, H / 2 - 0.3, 0), M(0, 0, 0), '#f3ede2');
  put(roof(W + 0.2, D + 0.2, 1.2), M(0, H - 0.3, 0, Math.PI / 2 * 0), '#c56b46');
  put(box(0.95, 1.9, 0.1).translate(0, 0.65, D / 2 + 0.03), M(0, 0, 0), '#3f73a4');
  for (const sx of [-1.6, 1.6]) {
    put(box(0.8, 0.9, 0.08).translate(sx, 1.35, D / 2 + 0.03), M(0, 0, 0), '#284e6e');
    for (const k of [-1, 1]) put(box(0.42, 0.95, 0.06).translate(sx + k * 0.62, 1.35, D / 2 + 0.07), M(0, 0, 0), '#4a85b8');
  }
  put(box(0.5, 1.1, 0.5).translate(1.5, H + 0.7, -0.8), M(0, 0, 0), '#ece4d6');
  // terrasse et treille
  put(box(W + 1.5, 0.25, 2.6).translate(0, -0.25, D / 2 + 1.3), M(0, 0, 0), '#d9c7a6');
  for (const sx of [-2.8, 2.8]) put(cyl(0.07, 0.08, 2.3, 6).translate(sx, 0.9, D / 2 + 2.4), M(0, 0, 0), '#8a6a48');
  for (let i = 0; i < 6; i++) put(box(0.08, 0.08, 2.6).translate(-2.6 + i * 1.04, 2.05, D / 2 + 1.3), M(0, 0, 0), '#8a6a48');
  // vigne
  for (let i = 0; i < 26; i++) put(new THREE.IcosahedronGeometry(R(0.25, 0.45), 0).translate(R(-2.8, 2.8), 2.15 + R(0, 0.2), D / 2 + R(0.2, 2.6)), M(0, 0, 0), tone('#6c8a3e', 0.15), { flat: true });
  addColl(s.x, s.z, 3.2);
  const f = V(Math.sin(s.ry), 0, Math.cos(s.ry));
  addColl(s.x - f.x * 1.2 + Math.cos(s.ry) * 2, s.z - f.z * 1.2 - Math.sin(s.ry) * 2, 1.4);
}
function buildJetty() {
  const j = SITE.jetty, dir = j.dir, y = j.y;
  // le ponton commence sur le sable par une rampe douce, puis file au-dessus de l'eau
  const a = { x: j.a.x - dir.x * 7, z: j.a.z - dir.z * 7 }, b = j.b;
  const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz), ry = Math.atan2(dx, dz);
  const y0 = terrainH(a.x, a.z) + 0.1, ramp = clamp((y - y0) / 0.12, 3, 9);
  addDeck(a, b, 1.25, y + 0.08, y0 + 0.08, ramp);
  const dk = DECKS[DECKS.length - 1];
  for (let t = 0; t < L; t += 0.42) {
    const x = a.x + dx / L * t, z = a.z + dz / L * t, yy = deckY(dk, t) - 0.08, sl = t < ramp ? Math.atan2(y - y0, ramp) : 0;
    put(box(2.4, 0.08, 0.36), mat4(x, yy + 0.06, z, -sl, ry, R(-0.01, 0.01)), tone('#b08a5e', 0.1));
  }
  for (let t = 3; t <= L; t += 3) for (const s of [-1, 1]) {
    const x = a.x + dx / L * t + Math.cos(ry) * s * 1.1, z = a.z + dz / L * t - Math.sin(ry) * s * 1.1, g = terrainH(x, z), top = deckY(dk, t);
    if (top - g < 0.25) continue;
    const h = top - g + 0.25; put(cyl(0.12, 0.13, h, 7).translate(0, h / 2, 0), mat4(x, g - 0.1, z), '#6f5a43');
    if (t > L - 4) SPH.push({ x, y: g + h / 2, z, r: 0.4 });
  }
  // bitte d'amarrage et échelle de bain au bout
  const bx = b.x - dx / L * 1.2, bz = b.z - dz / L * 1.2;
  put(cyl(0.14, 0.18, 0.5, 8).translate(0, 0.3, 0), mat4(bx + Math.cos(ry) * 0.9, y, bz - Math.sin(ry) * 0.9), '#3b3d40');
  for (const s of [-0.3, 0.3]) put(cyl(0.03, 0.03, 2.2, 6).translate(0, -0.9, 0), mat4(b.x + Math.cos(ry) * s, y, b.z - Math.sin(ry) * s), '#c9ccd0');
  for (let k = 0; k < 4; k++) put(box(0.62, 0.04, 0.06), mat4(b.x, y - 0.3 - k * 0.45, b.z, 0, ry), '#c9ccd0');
}
function buildChapel() {
  const s = SITE.chapel, ry = Math.atan2(SITE.beach.x - s.x, SITE.beach.z - s.z);
  const M = (x, y, z) => mat4(s.x, s.y, s.z, 0, ry, 0).multiply(new THREE.Matrix4().makeTranslation(x, y, z));
  put(box(4.2, 3.6, 7).translate(0, 1.6, 0), M(0, 0, 0), '#f5efe4');
  put(roof(4.4, 7.2, 1.5), M(0, 3.4, 0), '#c97250');
  put(cyl(2.1, 2.1, 3.2, 16, 1).translate(0, 1.4, 0), M(0, 0, -3.5), '#f1ebdf');
  put(new THREE.SphereGeometry(2.15, 16, 8, 0, TAU, 0, Math.PI / 2), M(0, 3, -3.5), '#c97250');
  // clocher-mur avec la cloche
  put(box(2.2, 2.4, 0.6).translate(0, 5.4, 3.3), M(0, 0, 0), '#f5efe4');
  put(box(0.9, 1, 0.7).translate(0, 5.6, 3.3), M(0, 0, 0), '#6f6252');
  put(new THREE.SphereGeometry(0.34, 10, 8, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI).translate(0, 5.95, 3.3), M(0, 0, 0), '#b08a3e');
  put(box(0.1, 0.8, 0.1).translate(0, 7, 3.3), M(0, 0, 0), '#e8e2d6'); put(box(0.5, 0.1, 0.1).translate(0, 7.15, 3.3), M(0, 0, 0), '#e8e2d6');
  put(box(1.1, 2.1, 0.12).translate(0, 0.85, 3.52), M(0, 0, 0), '#3f73a4');
  addColl(s.x, s.z, 3.4); addColl(s.x - Math.sin(ry) * 3.4, s.z - Math.cos(ry) * 3.4, 2.4);
  // petit muret de pierres sèches autour
  for (let a = 0; a < TAU; a += 0.09) {
    if (Math.abs(angDiff(a, Math.atan2(SITE.beach.z - s.z, SITE.beach.x - s.x))) < 0.25) continue;
    const x = s.x + Math.cos(a) * 9, z = s.z + Math.sin(a) * 9;
    put(jitter(box(0.9, 0.6, 0.6), 0.06, a * 9).translate(0, 0.25, 0), mat4(x, terrainH(x, z), z, 0, -a), tone('#cfc6b4', 0.1), { flat: true });
  }
}
const LAMP = { mesh: null, beam: null };
function buildLighthouse() {
  const s = SITE.lighthouse;
  put(cyl(1.15, 1.6, 11, 16).translate(0, 5.5, 0), mat4(s.x, s.y, s.z), '#f4f0e8');
  put(cyl(1.18, 1.25, 1.2, 16).translate(0, 8.5, 0), mat4(s.x, s.y, s.z), '#c2463b');
  put(cyl(1.6, 1.6, 0.25, 16).translate(0, 11.1, 0), mat4(s.x, s.y, s.z), '#3a3d42');
  put(cyl(0.7, 0.8, 0.4, 12).translate(0, 13.3, 0), mat4(s.x, s.y, s.z), '#c2463b');
  put(new THREE.ConeGeometry(0.85, 0.8, 12).translate(0, 13.9, 0), mat4(s.x, s.y, s.z), '#c2463b');
  for (let a = 0; a < TAU; a += TAU / 8) put(cyl(0.035, 0.035, 2, 4).translate(Math.cos(a) * 0.82, 12.2, Math.sin(a) * 0.82), mat4(s.x, s.y, s.z), '#3a3d42');
  LAMP.mesh = new THREE.Mesh(cyl(0.78, 0.78, 1.9, 12), new THREE.MeshLambertMaterial({ color: 0xfff1c0, emissive: 0xffd98a, emissiveIntensity: 0.3, transparent: true, opacity: 0.75 }));
  LAMP.mesh.position.set(s.x, s.y + 12.2, s.z); scene.add(LAMP.mesh);
  // maison du gardien
  const hx = s.x + 5, hz = s.z + 3, hy = terrainH(hx, hz);
  put(box(4, 2.5, 3.2).translate(0, 1, 0), mat4(hx, hy, hz, 0, 0.3), '#f1eadf');
  put(roof(4.1, 3.3, 0.9), mat4(hx, hy + 2.25, hz, 0, 0.3 + Math.PI / 2), '#c46a45');
  addColl(s.x, s.z, 1.9); addColl(hx, hz, 2.4);
  // faisceau tournant (la nuit)
  const bg = new THREE.ConeGeometry(4, 60, 24, 1, true); bg.translate(0, -30, 0); bg.rotateZ(Math.PI / 2);
  LAMP.beam = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide }));
  LAMP.beam.position.copy(LAMP.mesh.position); scene.add(LAMP.beam);
}
// ── arche sous-marine : un arc de roche posé sur le sable, qu'on traverse en apnée
function buildArch() {
  const s = SITE.arch, ry = R(0, TAU), span = 5.5, g = [];
  for (let i = 0; i <= 14; i++) {
    const a = i / 14 * Math.PI, x = Math.cos(a) * span, y = Math.sin(a) * span * 1.15;
    const r = 1.6 + (1 - Math.sin(a)) * 1.3;
    const geo = lsRock(pick(['boulder', 'round']), true, false, 2, true).scale(r, r, r * 1.2).translate(x, y, 0);
    g.push(geo);
    const wx = s.x + Math.cos(ry) * x, wz = s.z - Math.sin(ry) * x;
    SPH.push({ x: wx, y: s.y + y, z: wz, r: r * 0.85 });
  }
  const m = new THREE.Mesh(mergeGeometries(g), rockMat); m.position.set(s.x, s.y - 0.6, s.z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; scene.add(m);
  SITE.arch.ry = ry;
}
// ── amphores : un vieux chargement éparpillé
function amphora() {
  const pts = [[0, -0.1], [0.06, -0.05], [0.12, 0.1], [0.22, 0.35], [0.24, 0.55], [0.2, 0.78], [0.09, 0.9], [0.06, 1.05], [0.08, 1.12], [0.07, 1.15]];
  const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 10);
  const ha = new THREE.TorusGeometry(0.09, 0.025, 4, 8, Math.PI); ha.rotateY(Math.PI / 2);
  return mergeGeometries([g, ha.clone().translate(0.1, 0.98, 0).toNonIndexed(), ha.clone().rotateY(Math.PI).translate(-0.1, 0.98, 0).toNonIndexed()].map(x => x.index ? x.toNonIndexed() : x));
}
function buildAmphoras() {
  const geo = amphora();
  for (const [cx, cz, n] of [[SITE.amphoras.x, SITE.amphoras.z, 14], [SITE.wreck.x, SITE.wreck.z, 9]]) {
    for (let i = 0; i < n; i++) {
      const x = cx + R(-6, 6), z = cz + R(-6, 6), h = terrainH(x, z);
      const lying = rnd() < 0.7;
      put(geo, mat4(x, h + (lying ? 0.18 : -0.1), z, lying ? Math.PI / 2 + R(-0.2, 0.2) : R(-0.3, 0.3), R(0, TAU), R(-0.3, 0.3), 0.9), tone('#b8704c', 0.12), { shadow: true });
    }
  }
}
// ── bouées d'amarrage (flottent sur la houle)
const BUOYS = [];
function buildBuoys() {
  const geo = mergeGeometries([colorGeo(new THREE.SphereGeometry(0.32, 12, 8), '#e8662f'), colorGeo(cyl(0.05, 0.05, 0.5, 6).translate(0, 0.4, 0), '#e8e8e8')]);
  const mat = lam({ vertexColors: true });
  const spots = [[COVE.x - 10, COVE.z + 4], [COVE.x + 6, COVE.z - 8], [COVE.x - 2, COVE.z - 18], [COVE.x + 18, COVE.z - 2]];
  for (const [x, z] of spots) {
    if (terrainH(x, z) > -1.5) continue;
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; scene.add(m);
    // le corps-mort et sa chaîne
    const h = terrainH(x, z); const block = new THREE.Mesh(box(0.6, 0.35, 0.6), lam({ color: 0x9a968c })); block.position.set(x, h + 0.1, z); scene.add(block);
    const ch = new THREE.Mesh(cyl(0.02, 0.02, 1, 4).translate(0, 0.5, 0), lam({ color: 0x5a5148 })); scene.add(ch);
    BUOYS.push({ m, x, z, h, ch });
  }
}
function updateBuoys(t) {
  for (const b of BUOYS) {
    const y = waterH(b.x, b.z), hx = waterH(b.x + 0.5, b.z) - y, hz = waterH(b.x, b.z + 0.5) - y;
    b.m.position.set(b.x, y - 0.12, b.z); b.m.rotation.set(hz * 1.2, 0, -hx * 1.2);
    const L = y - 0.3 - b.h; b.ch.position.set(b.x, b.h + 0.3, b.z); b.ch.scale.set(1, L, 1);
  }
}

// ════════════════════════════════════════════════════════════════════
//  Falaises des calanques : dalles en surplomb (des toits de roche qui avancent au-dessus du vide), contreforts
//  encastrés, éboulis au pied (dessus et dessous de l'eau), et végétation accrochée aux vires : câpriers qui
//  pendent, petits pins d'Alep penchés vers le vide, buissons, agaves, touffes d'herbe.
// ════════════════════════════════════════════════════════════════════
function makeDrape() {   // câprier / lierre : rideau de feuillage qui descend le long de la paroi, quelques fleurs
  const gb = new GB(), clumps = [];
  for (let k = 0; k < 6; k++) clumps.push({ c: V(R(-0.25, 0.25), -k * 0.42, 0.18 + k * 0.04), r: 0.55 - k * 0.05 });
  canopy(gb, clumps, ['#28401e', '#4e7a32', '#94b85a'], 0.38, 26);
  for (let i = 0; i < 9; i++) { const p = V(R(-0.5, 0.5), -R(0, 2), 0.45 + R(0, 0.2)); gb.quad(p, V(0.07, 0, 0), V(0, 0.07, 0), V(0, 0.3, 1).normalize(), col(rnd() < 0.5 ? '#f6e2ee' : '#efe9f6')); }
  const g = gb.build(); g.scale(1.4, 1.4, 1.4); return g;
}
function buildCliffs() {
  const t0 = performance.now();
  const shelfG = [lsRock('slab', false, true, 3), lsRock('slab', false, true, 3)], buttG = [lsRock('spire', false, true, 3), lsRock('boulder', false, true, 3)];
  const seaShelf = lsRock('slab', true, false, 2, true), seaButt = lsRock('boulder', true, false, 2, true);
  const screeG = [lsRock('round', false, true, 2), lsRock('boulder', false, true, 2)], screeSea = lsRock('round', true, false, 2, true);
  const L = { shelf: [[], []], butt: [[], []], sShelf: [], sButt: [], scree: [[], []], sScree: [], drape: [], pin: [], bush: [], agave: [], grass: [] };
  const outward = (nn) => { const l = Math.hypot(nn.x, nn.z) || 1; return [nn.x / l, nn.z / l]; };
  for (let z = -250; z < 250; z += 2.5) for (let x = -320; x < 320; x += 2.5) {
    const px = x + R(-1, 1), pz = z + R(-1, 1), cf = cliffAt(px, pz); if (cf < 0.35) continue;
    const h = terrainH(px, pz); if (h < -16 || h > 40) continue;
    const nn = normalAt(px, pz, 1.2), [ox, oz] = outward(nn), ry = Math.atan2(ox, oz);
    if (nn.y < 0.55) {
      // paroi raide
      const r = rnd();
      if (false) {   // (dalles en surplomb retirées à la demande) : avance de 1 à 3 m hors de la paroi
        const s = R(1.1, 2.6), k = R(0.45, 0.9) * s;
        const o = { x: px + ox * k, y: h + R(-0.3, 0.6), z: pz + oz * k, s, sy: R(0.5, 0.8), ry: ry + R(-0.4, 0.4), rx: R(-0.08, 0.15), c: tone('#d9d2c4', 0.1) };
        (h < -0.5 ? L.sShelf : L.shelf[RI(0, 1)]).push(o);
        if (h < -0.5) SPH.push({ x: o.x, y: o.y, z: o.z, r: s * 0.7 });
      } else if (r < 0.11) {   // contrefort / gros bloc encastré dans la paroi
        const s = R(1.3, 3.2), k = R(0.05, 0.35) * s;
        const o = { x: px + ox * k, y: h - s * 0.4, z: pz + oz * k, s, sy: R(0.8, 1.4), ry: R(0, TAU), c: tone('#d6cfc0', 0.1) };
        (h < -0.5 ? L.sButt : L.butt[RI(0, 1)]).push(o);
        if (h < -0.5) SPH.push({ x: o.x, y: o.y + s * 0.4, z: o.z, r: s * 0.75 });
      }
    } else if (nn.y < 0.9 && h > 1.5) {
      // vire : végétation accrochée
      const r = rnd();
      if (r < 0.16) L.drape.push({ x: px + ox * 0.4, y: h + 0.1, z: pz + oz * 0.4, s: R(0.8, 1.4), sy: R(0.9, 1.6), ry, c: tone('#ffffff', 0.12) });
      else if (r < 0.2) L.pin.push({ x: px, y: h - 0.2, z: pz, s: R(0.35, 0.6), ry, rx: R(0.25, 0.55), c: tone('#ffffff', 0.08), v: RI(0, 3) });
      else if (r < 0.34) L.bush.push({ x: px, y: h - 0.1, z: pz, s: R(0.45, 0.85), ry: R(0, TAU), c: tone('#ffffff', 0.12), k: RI(0, 3) });
      else if (r < 0.4) L.agave.push({ x: px, y: h - 0.1, z: pz, s: R(0.6, 1.1), ry: R(0, TAU), rx: R(0.1, 0.3), c: tone('#ffffff', 0.08) });
      else if (r < 0.62) L.grass.push({ x: px, y: h - 0.05, z: pz, s: R(0.6, 1.1), ry: R(0, TAU), c: _c.set('#c8b46e').lerp(C('#8e9a50'), rnd() * 0.7).clone() });
    }
    // éboulis : au pied des parois (la roche monte de plus de 6 m tout près)
    if (h < 3 && h > -12 && rnd() < 0.3) {
      let up = 0; for (let a = 0; a < 6; a++) up = Math.max(up, terrainH(px + Math.cos(a * 1.05) * 7, pz + Math.sin(a * 1.05) * 7) - h);
      if (up > 6) for (let k = RI(3, 8); k > 0; k--) {
        const qx = px + R(-2.5, 2.5), qz = pz + R(-2.5, 2.5), qh = terrainH(qx, qz), s = R(0.3, 1.4) * (rnd() < 0.15 ? 2 : 1);
        const o = { x: qx, y: qh - s * 0.25, z: qz, s, sy: R(0.5, 0.9), ry: R(0, TAU), rx: R(-0.3, 0.3), c: tone('#e2dccf', 0.12) };
        if (qh < -0.4) { L.sScree.push(o); if (s > 1) SPH.push({ x: qx, y: qh + s * 0.2, z: qz, r: s * 0.8 }); }
        else { L.scree[RI(0, 1)].push(o); if (s > 0.9) addColl(qx, qz, s * 0.7); }
      }
    }
  }
  L.shelf.forEach((l, i) => scatter(shelfG[i], LM.stone, l, { shadow: true }));
  L.butt.forEach((l, i) => scatter(buttG[i], LM.stone, l, { shadow: true }));
  L.scree.forEach((l, i) => scatter(screeG[i], LM.stone, l, { shadow: true }));
  scatter(seaShelf, LM.stone, L.sShelf, { shadow: true }); scatter(seaButt, LM.stone, L.sButt, { shadow: true }); scatter(screeSea, LM.stone, L.sScree, { shadow: true });
  scatter(makeDrape(), LM.bush, L.drape, { shadow: true, depth: LDM.bush });
  // pins accrochés : on réutilise les pins d'Alep (troncs + aiguilles) penchés vers le vide
  const byV = [[], [], [], []]; L.pin.forEach(o => byV[o.v % DECO.kinds.alep.length].push(o));
  byV.forEach((l, i) => { if (!l.length) return; const t = DECO.kinds.alep[i]; scatter(t.trunk, LM.bark, l, { shadow: true }); scatter(t.leaves, LM.needles, l, { shadow: true, depth: LDM.needles }); });
  const bk = [DECO.bushes.lent[0], DECO.bushes.sauge[0], DECO.bushes.romarin[0]], bl = [[], [], []]; L.bush.forEach(o => bl[o.k % 3].push(o));
  bl.forEach((l, i) => scatter(bk[i], LM.bush, l, { shadow: true, depth: LDM.bush }));
  scatter(agave(), vegMat, L.agave, { shadow: true });
  scatter(DECO.grass, LM.grass, L.grass);
  console.log(`falaises : ${L.shelf[0].length + L.shelf[1].length + L.sShelf.length} surplombs, ${L.butt[0].length + L.butt[1].length + L.sButt.length} contreforts, ${L.scree[0].length + L.scree[1].length + L.sScree.length} blocs d'éboulis, ${L.drape.length} câpriers — ${Math.round(performance.now() - t0)} ms`);
}

// ──── 06-vegetation.js
// ════════════════════════════════════════════════════════════════════
//  Végétation (modèles de Lisière, voir 02b) : pins d'Alep, pins parasols, cyprès, oliviers, maquis
//  (lentisque, ciste, genêt, romarin, sauge), herbes sèches, agaves.
//  Sous l'eau : posidonie, cystoseires, gorgones, corail rouge, oursins, étoiles de mer, éponges, grandes nacres.
// ════════════════════════════════════════════════════════════════════
const _c = new THREE.Color();
// houppier : grappes d'icosaèdres aplatis, couleurs de sommets (dessous plus sombre)
function agave() {
  const g = [];
  for (let k = 0; k < 11; k++) { const b = new THREE.ConeGeometry(0.09, 1.1, 3).scale(1, 1, 0.35).translate(0, 0.5, 0); b.rotateX(0.3 + (k % 3) * 0.25); b.rotateY(k * 2.4); g.push(b); }
  return colorGeo(mergeGeometries(g), '#7f9b86');
}
const vegMat = lam({ vertexColors: true, flatShading: true }, { lw: 0.004 });
const seaFlatMat = lam({ vertexColors: true, flatShading: true }, {});
function freeSpot(x, z, m = 1) { return !collides(x, z, m) && !nearSite(x, z, 7) && maskAt(PATH, x, z) < 0.15; }
// masque de végétation (512², même emprise que la carte) : R = litière et ombre douce sous les arbres, G = arbuste
const VN = 512, VEG = new Uint8Array(VN * VN * 4);
let tVeg = null;
function vegSplat(x, z, r, k, ch = 0) {
  const sc = VN / (HN * HC), cx = (x - HO) * sc, cz = (z - HO) * sc, rr = r * sc;
  for (let j = Math.floor(cz - rr); j <= Math.ceil(cz + rr); j++) for (let i = Math.floor(cx - rr); i <= Math.ceil(cx + rr); i++) {
    if (i < 0 || j < 0 || i >= VN || j >= VN) continue;
    const d = Math.hypot(i - cx, j - cz) / rr; if (d >= 1) continue;
    const id = (j * VN + i) * 4 + ch; VEG[id] = Math.min(255, VEG[id] + (1 - d * d) * k * 255);
  }
}
function buildVegetation() {
  // essences reprises de Lisière (2 à 4 variantes chacune) ; chaque arbre = tronc + houppier en cartes
  const kinds = { alep: [0, 1, 2, 3].map(makeAlep), parasol: [0, 1].map(makeParasol), cypres: [0, 1].map(makeCypress), olivier: [0, 1].map(makeOlive) };
  const bushes = { lent: [0, 1].map(() => makeBush(PAL.maquis)), ciste: [makeBush(PAL.heather, 0.5, 0.8)], genet: [makeBush(PAL.gorse, 0.55, 0.9)], romarin: [makeBush(PAL.lavender, 0.45, 0.7)], sauge: [makeBush(PAL.sage, 0.5, 0.75)] };
  DECO.kinds = kinds; DECO.bushes = bushes; DECO.grass = makeGrass();
  const L = {}; for (const k in kinds) L[k] = kinds[k].map(() => []);
  const LB = {}; for (const k in bushes) LB[k] = bushes[k].map(() => []);
  const tufts = [], agaves = [];
  const add = (k, o, r = 3.2) => { const i = RI(0, kinds[k].length - 1); L[k][i].push(o); vegSplat(o.x, o.z, r * o.s, 0.55); };
  const addB = (k, o) => { const i = RI(0, bushes[k].length - 1); LB[k][i].push(o); vegSplat(o.x, o.z, 1.4 * o.s, 0.35, 1); };
  for (let n = 0; n < 90000; n++) {
    const x = R(-300, 300), z = R(-200, 200), h = terrainH(x, z);
    if (h < 1.1) continue;
    const nn = normalAt(x, z, 1), slope = 1 - nn.y; if (slope > 0.34) { if (slope < 0.6 && rnd() < 0.004) agaves.push({ x, y: h - 0.1, z, s: R(0.8, 1.3), ry: R(0, TAU), c: tone('#ffffff', 0.08) }); continue; }
    if (!freeSpot(x, z, 0.8)) continue;
    const forest = smooth(-0.05, 0.35, fbm(x * 0.012 + 5, z * 0.012 - 8, 3)) * smooth(1.5, 6, h);
    const maquis = smooth(-0.2, 0.3, fbm(x * 0.03 - 2, z * 0.03 + 4, 2));
    const r = rnd();
    if (r < 0.013 * forest) { add(rnd() < 0.82 ? 'alep' : 'parasol', { x, y: h, z, s: R(0.85, 1.15), ry: R(0, TAU), c: tone('#ffffff', 0.08) }); addColl(x, z, 0.5); }
    else if (r < 0.085 * maquis + 0.01) { const k = pick(['lent', 'lent', 'lent', 'ciste', 'genet', 'romarin', 'sauge']); addB(k, { x, y: h - 0.15, z, s: R(0.7, 1.3), ry: R(0, TAU), c: tone('#ffffff', 0.1) }); }
    else if (r < 0.2 && h > 1.4) tufts.push({ x, y: h - 0.05, z, s: R(0.7, 1.4), ry: R(0, TAU), c: _c.set('#d6c27a').lerp(C('#9aa456'), rnd() * 0.75).clone() });
  }
  for (let i = 0; i < 4; i++) { const a = R(0, TAU), x = SITE.house.x + Math.cos(a) * R(9, 16), z = SITE.house.z + Math.sin(a) * R(9, 16), h = terrainH(x, z); if (h > 1.2 && freeSpot(x, z, 2)) { add('parasol', { x, y: h, z, s: R(0.9, 1.1), ry: R(0, TAU), c: tone('#fff', 0.05) }, 4); addColl(x, z, 0.6); } }
  const P = SITE.path;
  for (let i = Math.floor(P.length * 0.6); i < P.length - 2; i += 2) {
    const p = P[i], q = P[i + 1], dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1;
    for (const s of [-1, 1]) { const x = p.x - dz / l * 3.2 * s, z = p.z + dx / l * 3.2 * s, h = terrainH(x, z); if (!collides(x, z, 1)) { add('cypres', { x, y: h, z, s: R(0.85, 1.1), ry: R(0, TAU), c: tone('#fff', 0.06) }, 1.5); addColl(x, z, 0.5); } }
  }
  for (let i = 0; i < 40; i++) { const x = SITE.house.x + R(-40, 40), z = SITE.house.z + R(-10, 50), h = terrainH(x, z); if (h > 2 && normalAt(x, z).y > 0.85 && freeSpot(x, z, 2)) { add('olivier', { x, y: h, z, s: R(0.8, 1.1), ry: R(0, TAU), c: tone('#fff', 0.06) }, 2.6); addColl(x, z, 0.5); } }
  { const it = ISLETS[3]; add('parasol', { x: it.x + 2, y: terrainH(it.x + 2, it.z), z: it.z, s: 1.05, ry: 1, c: tone('#fff', 0) }, 4); addColl(it.x + 2, it.z, 0.6); }
  for (const k in kinds) kinds[k].forEach((t, i) => {
    const l = L[k][i]; if (!l.length) return;
    if (t.trunk) scatter(t.trunk, LM.bark, l, { shadow: true });
    scatter(t.leaves, t.needles ? LM.needles : LM.leaves, l, { shadow: true, depth: t.needles ? LDM.needles : LDM.leaves });
  });
  for (const k in bushes) bushes[k].forEach((g, i) => { if (LB[k][i].length) scatter(g, LM.bush, LB[k][i], { shadow: true, depth: LDM.bush }); });
  scatter(DECO.grass, LM.grass, tufts);
  scatter(agave(), vegMat, agaves, { shadow: true });
  tVeg = new THREE.DataTexture(VEG, VN, VN, THREE.RGBAFormat); tVeg.minFilter = tVeg.magFilter = THREE.LinearFilter; tVeg.needsUpdate = true;
  groundU.tVeg.value = tVeg;
  buildSeaLife();
}
// ── vie sous-marine fixée
function nacreGeo() { return colorGeo(new THREE.ConeGeometry(0.16, 0.7, 5).scale(1, 1, 0.35).translate(0, 0.25, 0), '#7d5a4a'); }
const CORAL_MED = { gorgone: ['#c8323c', '#b8283a', '#d8503a', '#e0b030'], eponge: ['#f0a030', '#e8c040', '#d86a2a', '#c84a5a'], corail: ['#d83a2a', '#e0503a'], etoile: ['#d9562f', '#e8643a', '#c8402e', '#9a5ac8'] };
function buildSeaLife() {
  const posi = [], gorg = [[], []], ours = [], stars = [], spong = [], nacres = [], coral = [], algae = [];
  const pc = k => C(pick(CORAL_MED[k])).multiplyScalar(R(0.85, 1.1));
  for (let n = 0; n < 240000; n++) {
    const x = R(-440, 440), z = R(-440, 440), h = terrainH(x, z);
    if (h > -1.5 || h < -40) continue;
    const p = maskAt(POSI, x, z);
    if (p > 0.3 && rnd() < p * 1.3) { posi.push({ x, y: h - 0.05, z, s: R(0.8, 1.3), sy: R(0.8, 1.3), ry: R(0, TAU), c: tone('#ffffff', 0.15) }); if (rnd() < 0.004) nacres.push({ x, y: h - 0.1, z, s: R(0.8, 1.2), ry: R(0, TAU), rx: R(-0.15, 0.15) }); continue; }
    const rk = maskAt(ROCK, x, z), nn = normalAt(x, z, 0.8);
    if (rk > 0.3 || nn.y < 0.7) {
      const r = rnd();
      if (h < -14 && r < 0.05) gorg[RI(0, 1)].push({ x, y: h - 0.1, z, s: R(0.8, 1.6), ry: Math.atan2(nn.x, nn.z) + Math.PI / 2 + R(-0.4, 0.4), c: pc('gorgone') });
      else if (h < -20 && r < 0.07) coral.push({ x, y: h - 0.05, z, s: R(0.6, 1.1), ry: R(0, TAU), c: pc('corail') });
      else if (r < 0.11) ours.push({ x, y: h, z, s: R(0.8, 1.2), ry: R(0, TAU), c: C('#3a2440').multiplyScalar(R(0.8, 1.3)) });
      else if (r < 0.14) spong.push({ x, y: h - 0.05, z, s: R(0.8, 1.5), ry: R(0, TAU), c: pc('eponge') });
      else if (h > -10 && r < 0.3) algae.push({ x, y: h - 0.05, z, s: R(0.7, 1.2), ry: R(0, TAU), c: tone('#ffffff', 0.15) });
    } else if (rnd() < 0.002) stars.push({ x, y: h + 0.02, z, s: R(0.8, 1.3), ry: R(0, TAU), c: pc('etoile') });
  }
  const ph = ISLETS[0];
  for (let i = 0; i < 260; i++) {
    const a = R(0, TAU), d = R(ph.r * 1.2, ph.r * 2.4), x = ph.x + Math.cos(a) * d, z = ph.z + Math.sin(a) * d, h = terrainH(x, z);
    if (h < -12 && h > -45) gorg[RI(0, 1)].push({ x, y: h - 0.1, z, s: R(1, 2), ry: a + Math.PI / 2 + R(-0.3, 0.3), c: pc('gorgone') });
  }
  // posidonie = herbier de Lisière en rubans plus longs ; algues brunes (cystoseires) sur les roches peu profondes
  DECO.posi = makeKelp(12, 0.45, 1.05, 0.04, '#2c5228', '#8fb04c');
  scatter(DECO.posi, LM.algae, posi);
  scatter(makeKelp(7, 0.25, 0.6, 0.06, '#4a4a1e', '#a49440'), LM.algae, algae);
  [makeFanCoral(), makeFanCoral()].forEach((g, i) => scatter(g, LM.coral, gorg[i]));
  scatter(makeBranchCoral(), LM.coral, coral);
  scatter(makeUrchin(), LM.coral, ours); scatter(makeStarfish(), LM.coral, stars); scatter(makeTubeSponge(), LM.coral, spong); scatter(nacreGeo(), seaFlatMat, nacres);
  console.log(`vie fixée : ${posi.length} touffes de posidonie, ${gorg[0].length + gorg[1].length} gorgones`);
}

// ════════════════════════════════════════════════════════════════════
//  Décor des îles générées (par tronçon de 64 m, reconstruit quand on revient) :
//  à terre pins, oliviers, maquis, herbes et rochers selon le caractère de l'île ; sous l'eau, volontairement
//  simple : rochers sur les fonds rocheux et posidonie sur le sable.
// ════════════════════════════════════════════════════════════════════
const DECO = {}, DECO_COLL = new Set();
function decoInst(group, geo, mat, list, { shadow = false, depth = null } = {}) {
  if (!list.length) return;
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((o, i) => { _o3.position.set(o.x, o.y, o.z); _o3.rotation.set(o.rx || 0, o.ry || 0, 0, 'YXZ'); _o3.scale.set(o.s, o.s * (o.sy ?? 1), o.s); _o3.updateMatrix(); im.setMatrixAt(i, _o3.matrix); if (o.c) im.setColorAt(i, o.c); });
  im.castShadow = shadow; im.receiveShadow = true; if (depth) im.customDepthMaterial = depth; im.computeBoundingSphere(); group.add(im);
}
function buildDeco(ci, cj) {
  const x0 = ci * CHK, z0 = cj * CHK;
  // l'île de départ a déjà son décor
  if (Math.max(Math.abs(x0 + 32), Math.abs(z0 + 32)) < HN / 2 + 40 && Math.hypot(x0 + 32, z0 + 32) < START_R1 + 60) return new THREE.Group();
  const g = new THREE.Group(), r = mulberry32(hashI(ci, cj, 5)), first = !DECO_COLL.has(ckey(ci, cj)); DECO_COLL.add(ckey(ci, cj));
  const T = {}, B = {}, grass = [], rl = [[], [], [], []], rs = [[], [], []], posi = [];
  const pk = (arr) => arr[Math.floor(r() * arr.length)];
  for (let n = 0; n < 900; n++) {
    const x = x0 + r() * CHK, z = z0 + r() * CHK, p = procSample(x, z, _ps), h = p.h;
    if (h > 0.5) {
      if (n > 520) continue;
      const nn = normalAt(x, z, 1), slope = 1 - nn.y, forest = smooth(-0.1, 0.35, pfbm(x * 0.015 + 5, z * 0.015 - 8, 2)) * smooth(1, 5, h);
      const q = r();
      if (slope > 0.4 || (p.cliff > 0.5 && slope > 0.3)) { if (q < 0.08) rl[Math.floor(r() * 4)].push({ x, y: h - 0.4, z, s: 0.8 + r() * 2, sy: 0.6 + r() * 0.5, ry: r() * TAU, c: tone('#ffffff', 0.08) }); continue; }
      if (q < 0.02 * forest) { const k = r() < 0.75 ? 'alep' : r() < 0.6 ? 'parasol' : 'olivier'; (T[k] = T[k] || []).push({ x, y: h, z, s: 0.8 + r() * 0.35, ry: r() * TAU, c: tone('#ffffff', 0.08), i: Math.floor(r() * 4) }); if (first) addColl(x, z, 0.5); }
      else if (q < 0.1 + 0.08 * forest) { const k = pk(['lent', 'lent', 'lent', 'ciste', 'genet', 'romarin', 'sauge']); (B[k] = B[k] || []).push({ x, y: h - 0.15, z, s: 0.7 + r() * 0.6, ry: r() * TAU, c: tone('#ffffff', 0.1) }); }
      else if (q < 0.3 && h > 1) grass.push({ x, y: h - 0.05, z, s: 0.7 + r() * 0.7, ry: r() * TAU, c: _c.set('#d6c27a').lerp(C('#9aa456'), r() * 0.75).clone() });
      else if (q < 0.33) { const s = 0.4 + r() * 1.2; rl[Math.floor(r() * 4)].push({ x, y: h - s * 0.2, z, s, sy: 0.6 + r() * 0.4, ry: r() * TAU, c: tone('#ffffff', 0.08) }); if (first && s > 1.1) addColl(x, z, s * 0.75); }
    } else if (h < -1.2) {
      if (p.rock > 0.3 && r() < p.rock * 0.25) { const s = 0.5 + r() * 2.2; rs[Math.floor(r() * 3)].push({ x, y: h - s * 0.2, z, s, sy: 0.5 + r() * 0.5, ry: r() * TAU, c: tone('#ffffff', 0.1) }); if (first && s > 1.2) SPH.push({ x, y: h + s * 0.2, z, r: s * 0.85 }); }
      else if (p.posi > 0.3 && r() < p.posi) posi.push({ x, y: h - 0.05, z, s: 0.8 + r() * 0.5, sy: 0.8 + r() * 0.5, ry: r() * TAU, c: tone('#ffffff', 0.15) });
    } else if (h > -1.2 && h < 0.5 && r() < 0.02) { const s = 0.5 + r() * 1.4; rl[Math.floor(r() * 4)].push({ x, y: h - s * 0.2, z, s, sy: 0.5 + r() * 0.5, ry: r() * TAU, c: tone('#f0f0f0', 0.08) }); }
  }
  for (const k in T) {
    const byV = {}; for (const o of T[k]) { const v = o.i % DECO.kinds[k].length; (byV[v] = byV[v] || []).push(o); }
    for (const v in byV) { const t = DECO.kinds[k][v]; if (t.trunk) decoInst(g, t.trunk, LM.bark, byV[v], { shadow: true }); decoInst(g, t.leaves, t.needles ? LM.needles : LM.leaves, byV[v], { shadow: true, depth: t.needles ? LDM.needles : LDM.leaves }); }
  }
  for (const k in B) decoInst(g, DECO.bushes[k][0], LM.bush, B[k], { shadow: true, depth: LDM.bush });
  decoInst(g, DECO.grass, LM.grass, grass);
  rl.forEach((l, i) => decoInst(g, ROCKG.land[i], LM.stone, l, { shadow: true }));
  rs.forEach((l, i) => decoInst(g, ROCKG.sea[i], LM.stone, l));
  decoInst(g, DECO.posi, LM.algae, posi);
  scene.add(g); return g;
}
function disposeDeco(g) { scene.remove(g); g.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); }

// ──── 07-faune.js
// ════════════════════════════════════════════════════════════════════
//  Faune : bancs de poissons (saupes, castagnoles, sars, barracudas, girelles), mérous solitaires, goélands.
//  Chaque banc suit un centre qui se promène autour de son coin ; chaque poisson rejoint sa place dans le banc
//  avec de l'inertie et s'écarte du plongeur qui approche.
// ════════════════════════════════════════════════════════════════════
// poisson orienté vers +z ; couleur selon (y, z) normalisés
function fishGeo(len, h, w, paint) {
  const g = new THREE.SphereGeometry(0.5, 12, 8).toNonIndexed(); g.deleteAttribute('uv');
  g.scale(w, h, len); g.translate(0, 0, 0.05 * len);
  const tail = new THREE.ConeGeometry(0.32 * h, 0.3 * len, 4).toNonIndexed(); tail.deleteAttribute('uv');
  tail.scale(0.2, 1, 1).rotateX(Math.PI / 2).translate(0, 0, -0.55 * len);
  const fin = new THREE.ConeGeometry(0.12 * h, 0.35 * len, 3).toNonIndexed(); fin.deleteAttribute('uv');
  fin.scale(0.15, 1, 1).rotateX(-1.1).translate(0, 0.42 * h, -0.05 * len);
  const geo = mergeGeometries([g, tail, fin]); geo.computeVertexNormals();
  const P = geo.attributes.position, col = new Float32Array(P.count * 3), c = new THREE.Color();
  for (let i = 0; i < P.count; i++) { paint(c, P.getY(i) / h, P.getZ(i) / len, P.getX(i) / w); col.set([c.r, c.g, c.b], i * 3); }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  // œil
  return geo;
}
const SPECIES = {
  saupe: { geo: () => fishGeo(0.32, 0.11, 0.05, (c, y, z) => { c.set('#c9ced0').lerp(C('#6d7b80'), smooth(0.1, 0.45, y)); if (Math.abs(Math.sin(y * 34)) > 0.75 && Math.abs(y) < 0.4) c.lerp(C('#e3b23c'), 0.7); }), n: 44, speed: 0.6, depth: [-9, -2.5] },
  castagnole: { geo: () => fishGeo(0.13, 0.06, 0.025, (c, y) => c.set('#4a3f45').lerp(C('#2b2a33'), smooth(0, 0.4, y))), n: 90, speed: 0.5, depth: [-18, -4], blue: 0.15 },
  sar: { geo: () => fishGeo(0.26, 0.13, 0.04, (c, y, z) => { c.set('#d7dadb').lerp(C('#8c9396'), smooth(0.1, 0.45, y)); if (Math.abs(Math.sin(z * 15)) > 0.88 && z < 0.3) c.lerp(C('#2a2c30'), 0.75); if (z < -0.42 && z > -0.5) c.set('#1d1e22'); }), n: 10, speed: 0.8, depth: [-12, -2], bottom: true },
  barracuda: { geo: () => fishGeo(0.85, 0.11, 0.06, (c, y) => c.set('#c7d0d6').lerp(C('#5f6f7c'), smooth(0, 0.4, y))), n: 22, speed: 0.9, depth: [-28, -14] },
  girelle: { geo: () => fishGeo(0.16, 0.045, 0.025, (c, y, z) => { c.set('#3d9b7c'); if (Math.abs(Math.sin(z * 22 + y * 8)) > 0.7) c.lerp(C('#e57a3c'), 0.6); }), n: 5, speed: 1.0, depth: [-8, -2], bottom: true },
  merou: { geo: () => fishGeo(0.9, 0.36, 0.22, (c, y, z, x) => { c.set('#6a4c3a').lerp(C('#3a2c26'), smooth(0, 0.45, y)); if (Math.sin(z * 30) * Math.sin(y * 25 + x * 10) > 0.5) c.lerp(C('#c9b48e'), 0.5); }), n: 1, speed: 0.25, depth: [-26, -8], bottom: true },
};
const fishMat = lam({ vertexColors: true }, { fish: 1 });
const SCHOOLS = [];
function buildFauna() {
  const homes = [];
  // les bancs vivent là où il y a des rochers ou des herbiers, à bonne profondeur
  const findHome = (dmin, dmax, rocky) => {
    for (let k = 0; k < 400; k++) {
      const x = R(-360, 360), z = R(-300, 300), h = terrainH(x, z);
      if (h > dmax - 1 || h < dmin - 8) continue;
      if (rocky && maskAt(ROCK, x, z) < 0.25 && normalAt(x, z, 1).y > 0.8) continue;
      return { x, z, h };
    }
    return null;
  };
  const make = (sp, home, opts = {}) => {
    const S = SPECIES[sp], n = opts.n || S.n;
    const list = []; for (let i = 0; i < n; i++) list.push({ ox: R(-1, 1), oy: R(-0.5, 0.5), oz: R(-1, 1) });
    const sch = { sp, S, home, n, fish: [], rad: opts.rad || (sp === 'barracuda' ? 3 : sp === 'castagnole' ? 4 : 2.2) * Math.cbrt(n / 20 + 0.4), ph: R(0, TAU), roam: opts.roam || R(8, 18), c: V(home.x, 0, home.z), y: 0 };
    for (const o of list) sch.fish.push({ o, p: V(home.x + o.ox * 3, (home.h ?? -6) + 2, home.z + o.oz * 3), v: V(), s: R(0.85, 1.15) });
    SCHOOLS.push(sch); return sch;
  };
  // saupes et castagnoles dans la crique et le long des côtes, sars et girelles sur les roches
  const cove = { x: COVE.x - 6, z: COVE.z + 4, h: terrainH(COVE.x - 6, COVE.z + 4) };
  make('saupe', cove, { roam: 10 });
  make('castagnole', { x: COVE.x + 14, z: COVE.z - 22, h: terrainH(COVE.x + 14, COVE.z - 22) }, { roam: 8, n: 50 });
  make('sar', { x: COVE.x - 16, z: COVE.z - 6, h: terrainH(COVE.x - 16, COVE.z - 6) }, { roam: 7 });
  for (let i = 0; i < 8; i++) { const h = findHome(-9, -3, false); if (h) make('saupe', h); }
  for (let i = 0; i < 9; i++) { const h = findHome(-20, -5, true); if (h) make('castagnole', h); }
  for (let i = 0; i < 12; i++) { const h = findHome(-14, -3, true); if (h) make('sar', h); }
  for (let i = 0; i < 10; i++) { const h = findHome(-10, -2, true); if (h) make('girelle', h, { roam: 6 }); }
  // barracudas au large du phare, mérous à l'arche, à l'épave et sur quelques roches
  const ph = ISLETS[0]; make('barracuda', { x: ph.x - 40, z: ph.z + 30, h: terrainH(ph.x - 40, ph.z + 30) }, { roam: 22 });
  make('merou', { x: SITE.arch.x, z: SITE.arch.z, h: SITE.arch.y }, { roam: 4, rad: 1 });
  make('merou', { x: SITE.wreck.x + 3, z: SITE.wreck.z, h: SITE.wreck.y }, { roam: 4, rad: 1 });
  for (let i = 0; i < 4; i++) { const h = findHome(-24, -10, true); if (h) make('merou', h, { roam: 5, rad: 1 }); }
  // un maillage instancié par espèce
  for (const sp in SPECIES) {
    const all = SCHOOLS.filter(s => s.sp === sp); const count = all.reduce((a, s) => a + s.n, 0); if (!count) continue;
    const im = new THREE.InstancedMesh(SPECIES[sp].geo(), fishMat, count); im.frustumCulled = false; im.castShadow = false; im.receiveShadow = true;
    let i = 0; for (const s of all) for (const f of s.fish) { f.im = im; f.i = i; im.setColorAt(i, SPECIES[sp].blue && rnd() < SPECIES[sp].blue ? C('#3c7cff').multiplyScalar(2.2) : tone('#ffffff', 0.12)); i++; }
    scene.add(im); SPECIES[sp].im = im;
  }
  buildGulls();
}
const _fq = new THREE.Quaternion(), _fe = new THREE.Euler(), _fv = V(), _fs = V();
function updateFauna(dt, t, diver) {
  for (const s of SCHOOLS) {
    const S = s.S, near = Math.hypot(s.home.x - camera.position.x, s.home.z - camera.position.z) < 140;
    if (!near && !s.init) continue;
    s.init = true;
    // le centre du banc se promène (courbe de Lissajous lente) au-dessus du fond
    const a = t * S.speed * 0.06 + s.ph;
    const cx = s.home.x + Math.cos(a) * s.roam, cz = s.home.z + Math.sin(a * 1.3) * s.roam * 0.7;
    const fl = terrainH(cx, cz), sf = waterH(cx, cz);
    let cy = S.bottom ? fl + 1 + Math.sin(a * 2) * 0.4 : lerp(Math.max(fl + 2, S.depth[0]), Math.min(sf - 1.2, S.depth[1]), 0.5 + 0.35 * Math.sin(a * 0.7));
    cy = clamp(cy, fl + 0.6, sf - 0.8);
    s.c.set(cx, cy, cz);
    // le plongeur fait s'écarter le banc
    let fx = 0, fy = 0, fz = 0;
    if (diver) { const dx = s.c.x - diver.x, dy = s.c.y - diver.y, dz = s.c.z - diver.z, d = Math.hypot(dx, dy, dz); if (d < 7) { const k = (7 - d) / 7 * (s.sp === 'merou' ? 0.4 : 3); fx = dx / d * k; fy = dy / d * k * 0.3; fz = dz / d * k; } }
    const ang = t * 0.4 + s.ph;
    for (const f of s.fish) {
      const o = f.o, rx = o.ox * Math.cos(ang * 0.3) - o.oz * Math.sin(ang * 0.3), rz = o.ox * Math.sin(ang * 0.3) + o.oz * Math.cos(ang * 0.3);
      _fv.set(s.c.x + rx * s.rad + fx, s.c.y + o.oy * s.rad * 0.6 + fy, s.c.z + rz * s.rad + fz);
      if (diver) { const dx = f.p.x - diver.x, dy = f.p.y - diver.y, dz = f.p.z - diver.z, d = Math.hypot(dx, dy, dz); if (d < 2.5) { _fv.x += dx / d * (2.5 - d) * 2; _fv.y += dy / d * (2.5 - d); _fv.z += dz / d * (2.5 - d) * 2; } }
      // ressort vers sa place + amortissement → mouvements souples
      f.v.x += ((_fv.x - f.p.x) * 1.6 - f.v.x * 1.2) * dt; f.v.y += ((_fv.y - f.p.y) * 1.6 - f.v.y * 1.6) * dt; f.v.z += ((_fv.z - f.p.z) * 1.6 - f.v.z * 1.2) * dt;
      // un minimum d'allure dans le sens de la promenade
      const sp = Math.hypot(f.v.x, f.v.z);
      f.p.addScaledVector(f.v, dt);
      const fl2 = terrainH(f.p.x, f.p.z) + 0.25, sf2 = waterH(f.p.x, f.p.z) - 0.3; f.p.y = clamp(f.p.y, fl2, Math.max(fl2, sf2));
      if (sp > 0.02) f.yaw = Math.atan2(f.v.x, f.v.z) + Math.sin(t * 3 + f.i) * 0.05;
      const pitch = clamp(-f.v.y / Math.max(sp, 0.1), -0.6, 0.6) * 0.6;
      _fq.setFromEuler(_fe.set(pitch, f.yaw ?? 0, 0, 'YXZ'));
      _m4.compose(f.p, _fq, _fs.setScalar(f.s));
      f.im.setMatrixAt(f.i, _m4);
    }
    S.im.instanceMatrix.needsUpdate = true;
  }
}
// ── goélands : tournent au-dessus des falaises en planant, battent des ailes de temps en temps
const GULLS = [];
function buildGulls() {
  const white = lam({ color: 0xf4f4f0 }, { caus: false }), grey = lam({ color: 0x9aa3ad }, { caus: false }), yellow = lam({ color: 0xe6b83a }, { caus: false });
  for (let i = 0; i < 9; i++) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6).scale(1, 0.9, 2.6), white); g.add(body);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.14, 4).rotateX(Math.PI / 2).translate(0, 0, 0.5), yellow); g.add(beak);
    const wings = [];
    for (const s of [-1, 1]) {
      const w = new THREE.Group(); g.add(w);
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.025, 0.26).translate(s * 0.38, 0, 0), grey); w.add(m);
      const tip = new THREE.Group(); tip.position.x = s * 0.75; w.add(tip);
      tip.add(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.02, 0.18).translate(s * 0.27, 0, -0.03), white));
      wings.push([w, tip, s]);
    }
    g.castShadow = true; g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    scene.add(g);
    GULLS.push({ g, wings, cx: R(-200, 260), cz: R(-160, 160), r: R(14, 40), h: R(22, 45), sp: R(0.12, 0.25) * (rnd() < 0.5 ? -1 : 1), ph: R(0, TAU) });
  }
}
function updateGulls(dt, t) {
  for (const b of GULLS) {
    const a = t * b.sp + b.ph, x = b.cx + Math.cos(a) * b.r, z = b.cz + Math.sin(a) * b.r;
    const y = Math.max(b.h + Math.sin(a * 2) * 3, terrainH(x, z) + 10);
    b.g.position.set(x, y, z);
    const sg = Math.sign(b.sp); b.g.rotation.set(0, Math.atan2(-Math.sin(a) * sg, Math.cos(a) * sg), -sg * 0.35, 'YXZ');
    const flap = Math.max(0, Math.sin(t * 0.7 + b.ph * 3)) > 0.8 ? Math.sin(t * 9) * 0.6 : Math.sin(t * 1.3 + b.ph) * 0.06;
    for (const [w, tip, s] of b.wings) { w.rotation.z = s * (flap + 0.12); tip.rotation.z = s * (-flap * 0.6 - 0.15); }
  }
}

// ──── 08-personnage.js
// ════════════════════════════════════════════════════════════════════
//  Personnage : petite silhouette en marinière et bonnet rouge.
//  Dans l'eau apparaissent masque, tuba et palmes longues d'apnée.
//  Poses : marche, nage en surface (à plat, respire au tuba), apnée (gainé, bras le long du corps, battements
//  des palmes depuis les hanches), assis à la barre du voilier.
//  L'avant regarde vers −z.
// ════════════════════════════════════════════════════════════════════
const HIP = 0.56;
function makeDiver() {
  const root = new THREE.Group(), body = new THREE.Group(); body.position.y = HIP; root.add(body);
  const skin = lam({ color: 0xf0c3a0 }), navy = lam({ color: 0x24375e }), red = lam({ color: 0xc7372f }), dark = lam({ color: 0x1d2026 }),
    glass = lam({ color: 0x2a4f66, emissive: 0x1a3c55, emissiveIntensity: 0.2 }), yellow = lam({ color: 0xf0c330 }), finM = lam({ color: 0x2f6fb0 });
  // marinière : rayures en couleurs de sommets
  const striped = lam({ vertexColors: true });
  const stripes = (geo, y0, y1, n) => {
    const g = geo.toNonIndexed(), P = g.attributes.position, c = new Float32Array(P.count * 3), w = C('#f6f3ec'), b = C('#2b4c8c');
    for (let i = 0; i < P.count; i++) { const t = (P.getY(i) - y0) / (y1 - y0); const k = Math.floor(t * n) % 2 === 0 ? w : b; c.set([k.r, k.g, k.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
  };
  const add = (geo, m, x, y, z, parent) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.castShadow = true; me.receiveShadow = true; parent.add(me); return me; };
  // buste, tête
  const torso = new THREE.Group(); body.add(torso);
  add(stripes(new THREE.CylinderGeometry(0.15, 0.17, 0.44, 14, 10).translate(0, 0.22, 0), 0, 0.44, 9), striped, 0, 0, 0, torso);
  add(new THREE.SphereGeometry(0.15, 12, 8, 0, TAU, 0, Math.PI / 2), striped, 0, 0.43, 0, torso).geometry = stripes(new THREE.SphereGeometry(0.15, 12, 8, 0, TAU, 0, Math.PI / 2), 0, 0.15, 3);
  add(new THREE.CylinderGeometry(0.175, 0.17, 0.14, 14).translate(0, -0.04, 0), navy, 0, 0, 0, torso);   // short
  const head = new THREE.Group(); head.position.set(0, 0.6, 0); torso.add(head);
  add(new THREE.SphereGeometry(0.17, 16, 12), skin, 0, 0.02, 0, head);
  add(new THREE.SphereGeometry(0.18, 16, 10, 0, TAU, 0, Math.PI * 0.55), red, 0, 0.04, 0.01, head);
  add(new THREE.TorusGeometry(0.17, 0.035, 6, 18).rotateX(Math.PI / 2), red, 0, 0.05, 0.01, head);
  const eyes = [];
  for (const s of [-1, 1]) { eyes.push(add(new THREE.SphereGeometry(0.022, 8, 6), dark, s * 0.065, 0.0, -0.155, head)); add(new THREE.SphereGeometry(0.025, 8, 6), lam({ color: 0xe9988a }), s * 0.1, -0.05, -0.135, head).scale.set(1.3, 0.6, 0.5); }
  add(new THREE.SphereGeometry(0.026, 8, 6), skin, 0, -0.03, -0.17, head);
  // équipement d'apnée
  const gear = new THREE.Group(); head.add(gear);
  add(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 16).rotateX(Math.PI / 2).scale(1.35, 0.85, 1), glass, 0, 0.01, -0.16, gear);
  add(new THREE.TorusGeometry(0.175, 0.014, 4, 20).rotateX(Math.PI / 2).rotateZ(0.2), dark, 0, 0.02, 0, gear);
  const snork = new THREE.Group(); snork.position.set(0.15, 0, -0.05); gear.add(snork);
  add(new THREE.CylinderGeometry(0.018, 0.018, 0.38, 6).translate(0, 0.17, 0), yellow, 0, 0, 0, snork);
  add(new THREE.TorusGeometry(0.05, 0.018, 4, 8, Math.PI / 2).rotateY(Math.PI / 2), yellow, 0, -0.03, -0.05, snork);
  // bras
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * 0.2, 0.4, 0); torso.add(sh);
    add(stripes(new THREE.CapsuleGeometry(0.055, 0.14, 3, 8).translate(0, -0.1, 0), -0.2, 0.0, 3), striped, 0, 0, 0, sh);
    const el = new THREE.Group(); el.position.y = -0.21; sh.add(el);
    add(new THREE.CapsuleGeometry(0.048, 0.14, 3, 8).translate(0, -0.09, 0), skin, 0, 0, 0, el);
    arms.push({ sh, el, s });
  }
  // jambes et palmes
  const legs = [];
  for (const s of [-1, 1]) {
    const hp = new THREE.Group(); hp.position.set(s * 0.085, -0.04, 0); body.add(hp);
    add(new THREE.CapsuleGeometry(0.068, 0.16, 3, 8).translate(0, -0.13, 0), skin, 0, 0, 0, hp);
    const kn = new THREE.Group(); kn.position.y = -0.27; hp.add(kn);
    add(new THREE.CapsuleGeometry(0.058, 0.15, 3, 8).translate(0, -0.11, 0), skin, 0, 0, 0, kn);
    const ft = new THREE.Group(); ft.position.y = -0.24; kn.add(ft);
    add(new THREE.BoxGeometry(0.09, 0.06, 0.18).translate(0, -0.02, -0.04), dark, 0, 0, 0, ft);
    // palme longue (environ 70 cm, voilure souple)
    const fin = new THREE.Group(); ft.add(fin);
    add(new THREE.BoxGeometry(0.11, 0.08, 0.22).translate(0, -0.02, -0.02), dark, 0, 0, 0, fin);
    const blade = new THREE.Group(); blade.position.set(0, -0.02, -0.12); fin.add(blade);
    const bg = new THREE.PlaneGeometry(0.2, 0.62, 1, 6).rotateX(-Math.PI / 2).translate(0, 0, -0.31);
    const bm = add(bg, lam({ color: 0x2f6fb0, side: THREE.DoubleSide }), 0, 0, 0, blade);
    legs.push({ hp, kn, ft, fin, blade, bm, s });
  }
  const st = { gear: true, walkPh: 0, kickPh: 0, blink: 0 };
  function setGear(on) { if (st.gear === on) return; st.gear = on; gear.visible = on; legs.forEach(l => { l.fin.visible = on; }); }
  setGear(false);
  // la palme se courbe : on plie le maillage de la lame selon la vitesse du battement
  function bendBlade(l, k) {
    const P = l.bm.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) { const z = P.getZ(i); P.setY(i, -k * z * z * 0.9); }
    P.needsUpdate = true;
  }
  // anim : mode ('walk' | 'surface' | 'dive' | 'sit'), v = vitesse normalisée, kick = intensité du palmage
  function animate(mode, dt, t, v, kick = 0) {
    const L = (a, b, k) => a + (b - a) * Math.min(1, dt * k);
    let bodyPitch = 0, headX = 0, hipX = [0, 0], knee = [0, 0], armX = [0, 0], armZ = [0.12, 0.12], elb = [0, 0], footX = [0, 0], bob = 0;
    if (mode === 'walk') {
      st.walkPh += dt * (3 + v * 6.5);
      const s = Math.sin(st.walkPh), a = Math.min(1, v * 1.6);
      hipX = [s * 0.55 * a, -s * 0.55 * a]; knee = [-Math.max(0, -Math.cos(st.walkPh)) * 0.9 * a, -Math.max(0, Math.cos(st.walkPh)) * 0.9 * a];
      armX = [-s * 0.5 * a, s * 0.5 * a]; elb = [-0.3 * a, -0.3 * a]; bob = Math.abs(Math.cos(st.walkPh)) * 0.04 * a; bodyPitch = -0.06 * a;
      headX = Math.sin(t * 0.8) * 0.03;
    } else if (mode === 'surface') {
      st.kickPh += dt * (2 + v * 5);
      const s = Math.sin(st.kickPh);
      bodyPitch = -1.45; headX = 0.9 * (1 - v * 0.6) - 0.1;   // le visage dans l'eau quand on avance, la tête relevée à l'arrêt
      hipX = [s * 0.35 * (0.3 + v), -s * 0.35 * (0.3 + v)]; knee = [-0.15, -0.15];
      armX = [-2.6 + Math.sin(t * 0.7) * 0.1, -2.6 + Math.cos(t * 0.7) * 0.1]; armZ = [0.5, 0.5]; elb = [-0.2, -0.2];
      if (v < 0.15) { armX = [-1.2 + Math.sin(t * 1.4) * 0.3, -1.2 - Math.sin(t * 1.4) * 0.3]; armZ = [0.9, 0.9]; elb = [-0.6, -0.6]; hipX = [0.3 + Math.sin(t) * 0.15, 0.3 - Math.sin(t) * 0.15]; knee = [-0.6, -0.6]; bodyPitch = -0.55; }
      footX = [-0.9, -0.9];
    } else if (mode === 'dive') {
      st.kickPh += dt * (1.2 + kick * 3.2);
      const s = Math.sin(st.kickPh), amp = 0.12 + kick * 0.42;
      bodyPitch = -Math.PI / 2; headX = 0.1;
      hipX = [s * amp, -s * amp]; knee = [-Math.max(0, s) * amp * 0.5, -Math.max(0, -s) * amp * 0.5];
      armX = [-0.1, -0.1]; armZ = [0.06, 0.06]; elb = [0, 0]; footX = [-1.25, -1.25];
    } else if (mode === 'sit') {
      bodyPitch = 0.1; hipX = [1.45, 1.3]; knee = [-1.4, -1.3]; armX = [-0.6, -0.2]; armZ = [0.2, 0.3]; elb = [-0.6, -0.3]; headX = 0.05;
    }
    body.rotation.x = L(body.rotation.x, bodyPitch, 8); body.position.y = L(body.position.y, (mode === 'dive' || mode === 'surface') ? 0 : HIP + bob, 10);
    head.rotation.x = L(head.rotation.x, headX, 6);
    legs.forEach((l, i) => {
      l.hp.rotation.x = L(l.hp.rotation.x, hipX[i], 14); l.kn.rotation.x = L(l.kn.rotation.x, knee[i], 14); l.ft.rotation.x = L(l.ft.rotation.x, footX[i], 8);
    });
    if (mode === 'dive' || mode === 'surface') legs.forEach((l, i) => bendBlade(l, Math.cos(st.kickPh) * (i ? -1 : 1) * (0.25 + kick * 0.9)));
    arms.forEach((a, i) => { a.sh.rotation.x = L(a.sh.rotation.x, armX[i], 10); a.sh.rotation.z = L(a.sh.rotation.z, armZ[i] * a.s, 10); a.el.rotation.x = L(a.el.rotation.x, elb[i], 10); });
    // clignement
    st.blink -= dt; const closed = st.blink < 0.12; if (st.blink < 0) st.blink = R(2, 5); eyes.forEach(e => e.scale.y = closed && !st.gear ? 0.2 : 1);
  }
  return { root, body, head, setGear, animate, st };
}

// ──── 09-bateau.js
// ════════════════════════════════════════════════════════════════════
//  Voilier (petit sloop de 5,5 m) et épave.
//  Physique :
//   • vent réel (direction et force qui varient lentement, rafales) → vent apparent = vent réel − vitesse du bateau
//   • la grand-voile se place sous le vent, retenue par l'écoute (↑ border, ↓ choquer, ou écoute automatique)
//   • force aérodynamique (portance + traînée selon l'incidence, décrochage), projetée sur l'axe du bateau :
//     propulsion vers l'avant, force latérale reprise par la quille (petite dérive) et la gîte
//   • face au vent (± 40°) la voile faseye et le bateau s'arrête
//   • flottaison : 4 points d'échantillonnage de la houle → pilonnement, tangage, roulis amortis
// ════════════════════════════════════════════════════════════════════
const WIND = { a: 3.5, base: 6.5, s: 6.5, gust: 0, auto: true };  // a = direction VERS laquelle souffle le vent (rad, plan xz)
const windVec = () => V(Math.cos(WIND.a) * WIND.s, 0, Math.sin(WIND.a) * WIND.s);
function updateWind(dt, t) {
  WIND.gust = 0.75 + 0.25 * Math.sin(t * 0.21) + 0.18 * Math.sin(t * 0.83 + 1.3) + 0.1 * Math.sin(t * 2.1);
  WIND.s = WIND.base * WIND.gust;
  WIND.dir = WIND.a0 + Math.sin(t * 0.017) * 0.35 + Math.sin(t * 0.053) * 0.12;
  WIND.a = WIND.dir;
  U.wfWind.value.set(Math.cos(WIND.a), Math.sin(WIND.a)).multiplyScalar(0.4 + WIND.s * 0.1);
  U.wfWindK.value = 0.35 + WIND.s * 0.11;
}
WIND.a0 = WIND.a;

// coque : sections lofées (largeur et creux selon la position), étrave fine, tableau arrière
function hullGeo(L = 5.5, B = 2, D = 0.95, col = '#f4f1ea', stripe = '#2f5f9a', bottom = '#b23b31', SH = 0.55) {
  const NS = 18, NP = 10, pos = [], idx = [], cols = [];
  const cTop = C(col), cStr = C(stripe), cBot = C(bottom), c = new THREE.Color();
  for (let i = 0; i <= NS; i++) {
    const u = i / NS, z = (u - 0.5) * L;                    // u = 0 : arrière (+z), u = 1 : étrave (−z) → on inverse z plus bas
    const bw = u < 0.55 ? lerp(0.8, 1, Math.sin(u / 0.55 * Math.PI / 2)) : Math.pow(Math.max(0, 1 - (u - 0.55) / 0.45), 0.7);
    const beam = B / 2 * bw + 0.01;
    const sheer = SH + SH * 0.33 * Math.pow(Math.abs(u - 0.45) * 2, 2);
    const keelD = D * (u > 0.85 ? lerp(1, 0.25, (u - 0.85) / 0.15) : 1);
    for (let k = 0; k <= NP; k++) {
      const a = k / NP * Math.PI;                             // de bâbord (0) à tribord (π) par le dessous
      const x = -Math.cos(a) * beam, y = sheer - Math.sin(a) * (keelD + sheer) * (0.35 + 0.65 * Math.pow(Math.sin(a), 0.6));
      pos.push(x, y, -z);
      const yy = y; c.copy(yy > sheer - SH * 0.33 ? cStr : yy > -0.02 ? cTop : cBot); if (yy > sheer - SH * 0.11) c.copy(cTop);
      cols.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < NS; i++) for (let k = 0; k < NP; k++) { const a = i * (NP + 1) + k, b = a + 1, cc = a + NP + 1, d = cc + 1; idx.push(a, cc, b, b, cc, d); }
  // pont : bande entre les deux livets
  const dk = pos.length / 3, cDeck = C('#c49a68');
  for (let i = 0; i <= NS; i++) for (const k of [0, NP]) { const id = i * (NP + 1) + k; pos.push(pos[id * 3], pos[id * 3 + 1] - 0.03, pos[id * 3 + 2]); cols.push(cDeck.r, cDeck.g, cDeck.b); }
  for (let i = 0; i < NS; i++) { const a = dk + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  // tableau arrière
  const base = pos.length / 3; for (let k = 0; k <= NP; k++) { pos.push(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]); cols.push(cTop.r, cTop.g, cTop.b); }
  pos.push(0, pos[1], pos[2]); cols.push(cTop.r, cTop.g, cTop.b);
  for (let k = 0; k < NP; k++) idx.push(base + NP + 1, base + k + 1, base + k);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); g.setIndex(idx);
  g.computeVertexNormals(); return g;
}
const BOAT = { x: 0, z: 0, yaw: 0, vx: 0, vz: 0, rot: 0, heel: 0, heelV: 0, pitch: 0, roll: 0, y: 0, vy: 0, sheet: 0.55, rudder: 0, boom: 0.3, luff: 0, anchored: true, moored: true, speed: 0 };
let boatG = null, sailMesh = null, boomG = null, tillerG = null, flagG = null;
const sailMat = lam({ color: 0xf6efe0, side: THREE.DoubleSide }, { caus: false });
function sailGeo(foot, luff, nx = 6, ny = 10) {
  const g = new THREE.PlaneGeometry(1, 1, nx, ny), P = g.attributes.position;
  // triangle : guindant le long du mât (x = 0), bordure sur la bôme (y = 0) ; on garde les sommets en « éventail »
  for (let i = 0; i < P.count; i++) { const u = P.getX(i) + 0.5, v = P.getY(i) + 0.5; P.setXYZ(i, 0, v * luff, -u * (1 - v) * foot); }
  g.computeVertexNormals(); g.userData = { base: Float32Array.from(P.array), foot, luff };
  return g;
}
// Petit dériveur (3,7 m, un mât, une voile, dérive et safran relevables), comme un Laser.
const DINGHY = { L: 3.7, B: 1.5, deck: 0.34, mastZ: -0.75, boomY: 0.95, foot: 2.3, luff: 3.9, seatZ: 0.75 };
let furl = null;
function buildBoat() {
  boatG = new THREE.Group(); scene.add(boatG);
  const D = DINGHY;
  const hull = new THREE.Mesh(hullGeo(D.L, D.B, 0.42, '#f6f3ec', '#2f78b8', '#e9e4da', 0.32), lam({ vertexColors: true, side: THREE.DoubleSide }));
  hull.castShadow = hull.receiveShadow = true; boatG.add(hull);
  const add = (geo, color, x, y, z, parent = boatG) => { const m = new THREE.Mesh(geo, lam({ color })); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  // cockpit creux et listons
  add(new THREE.BoxGeometry(0.8, 0.06, 1.1), 0xd8d2c6, 0, D.deck - 0.12, 0.75);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.06, 0.05, D.L * 0.82), 0x9a7650, s * (D.B / 2 - 0.04), D.deck + 0.03, 0.1);
  // dérive et safran
  add(new THREE.BoxGeometry(0.04, 0.85, 0.32), 0xf0ece4, 0, -0.42, -0.2);
  const rud = add(new THREE.BoxGeometry(0.04, 0.6, 0.26).translate(0, -0.2, 0.08), 0xf0ece4, 0, 0, D.L / 2 + 0.02);
  tillerG = new THREE.Group(); tillerG.position.set(0, D.deck + 0.1, D.L / 2); boatG.add(tillerG);
  add(new THREE.BoxGeometry(0.04, 0.04, 0.85).translate(0, 0, -0.42), 0x8a5f3c, 0, 0, 0, tillerG);
  add(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 4).rotateZ(Math.PI / 2).translate(0.3, 0, -0.8), 0x2a2a2a, 0, 0, 0, tillerG);   // stick
  tillerG.userData.rud = rud;
  // mât et bôme
  add(new THREE.CylinderGeometry(0.03, 0.04, 4.9, 8).translate(0, 2.45, 0), 0xd9dde2, 0, D.deck - 0.05, D.mastZ);
  boomG = new THREE.Group(); boomG.position.set(0, D.deck + D.boomY - 0.3, D.mastZ); boatG.add(boomG);
  add(new THREE.CylinderGeometry(0.03, 0.03, D.foot + 0.1, 6).rotateX(Math.PI / 2).translate(0, 0, (D.foot + 0.1) / 2), 0xd9dde2, 0, 0, 0, boomG);
  // la voile (lattée, un panneau de couleur) et sa version affalée, roulée sur la bôme
  sailMesh = new THREE.Mesh(sailGeo(D.foot, D.luff), sailMat); sailMesh.castShadow = true; sailMesh.position.set(0, 0.04, 0); sailMesh.rotation.y = Math.PI; boomG.add(sailMesh);
  furl = add(new THREE.CylinderGeometry(0.07, 0.05, D.foot * 0.9, 8).rotateX(Math.PI / 2).translate(0, 0.08, D.foot * 0.47), 0xf2ead8, 0, 0, 0, boomG);
  const rope = (a, b) => { const d = b.clone().sub(a), m = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, d.length(), 3).translate(0, d.length() / 2, 0), lam({ color: 0x9aa0a6 }, { caus: false }));
    m.position.copy(a); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); boatG.add(m); };
  rope(V(0, D.deck + 0.05, -D.L / 2 + 0.2), V(0, D.deck + 4.3, D.mastZ));
  flagG = new THREE.Group(); flagG.position.set(0, D.deck + 4.95, D.mastZ); boatG.add(flagG);
  add(new THREE.PlaneGeometry(0.3, 0.07).translate(0.15, 0, 0), 0xd23a2c, 0, 0, 0, flagG).material.side = THREE.DoubleSide;
  BOAT.chain = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1, 4).translate(0, -0.5, 0), lam({ color: 0x55504a })); scene.add(BOAT.chain);
  // amarré le long du ponton, près du bout, l'étrave vers le large
  const j = SITE.jetty, px = -j.dir.z, pz = j.dir.x, off = 1.25 + D.B / 2 + 0.12;
  let side = 1; const tx = j.b.x - j.dir.x * 3.5, tz = j.b.z - j.dir.z * 3.5;
  if (terrainH(tx + px * off, tz + pz * off) > terrainH(tx - px * off, tz - pz * off)) side = -1;
  BOAT.x = tx + px * off * side; BOAT.z = tz + pz * off * side;
  BOAT.yaw = BOAT.mooredYaw = Math.atan2(-j.dir.x, -j.dir.z);
  BOAT.anchorX = BOAT.x; BOAT.anchorZ = BOAT.z; BOAT.boom = 0;
  BOAT.wake = new Trail(90, 9); BOAT.armL = new Trail(60, 6); BOAT.armR = new Trail(60, 6);
  updateBoatPose(0, 0);
}
// repère du bateau
const bFwd = () => V(-Math.sin(BOAT.yaw), 0, -Math.cos(BOAT.yaw));
const bRight = () => V(Math.cos(BOAT.yaw), 0, -Math.sin(BOAT.yaw));
function boatLocal(x, y, z) { return boatG.localToWorld(V(x, y, z)); }
function updateBoat(dt, t, ctl) {
  const f = bFwd(), r = bRight();
  let vF = BOAT.vx * f.x + BOAT.vz * f.z, vS = BOAT.vx * r.x + BOAT.vz * r.z;
  // vent apparent (dans le repère du bateau)
  const W = windVec(), ax = W.x - BOAT.vx, az = W.z - BOAT.vz, aws = Math.hypot(ax, az) || 1e-3;
  const awF = (ax * f.x + az * f.z) / aws, awS = (ax * r.x + az * r.z) / aws;    // composantes unitaires du vent apparent
  const awa = Math.atan2(awS, -awF);       // 0 = vent de face, ±π = vent arrière ; signe = côté d'où vient le vent… (vers où il va)
  // la bôme se range sous le vent, limitée par l'écoute
  if (ctl) {
    if (ctl.sheet) { WIND.auto = false; BOAT.sheet = clamp(BOAT.sheet + ctl.sheet * dt * 0.45, 0.05, 1.3); }
    BOAT.rudder += (clamp(ctl.rudder, -1, 1) * 0.6 - BOAT.rudder) * Math.min(1, dt * 5);
  } else BOAT.rudder *= 0.95;
  const side = Math.sign(awS) || 1;          // le vent pousse la bôme de ce côté
  const free = Math.abs(awa);                // angle où la voile serait dans le lit du vent
  if (WIND.auto && ctl) BOAT.sheet = clamp(free - 0.38, 0.06, 1.35);   // réglage optimal : incidence ~ 20°
  const boomT = BOAT.anchored ? 0 : side * Math.min(free, BOAT.sheet);
  BOAT.boom += (boomT - BOAT.boom) * Math.min(1, dt * 2.2);
  // incidence de la voile sur le vent apparent
  const aoa = free - Math.abs(BOAT.boom);
  const luff = aoa < 0.05;
  BOAT.luff += ((luff ? 1 : 0) - BOAT.luff) * Math.min(1, dt * 4);
  // coefficients de portance et de traînée (avec décrochage au-delà de ~25°)
  const a = clamp(aoa, 0, Math.PI);
  const CL = a < 0.42 ? Math.sin(a * 3.6) * 1.3 : Math.max(0.35, 1.3 - (a - 0.42) * 1.2);
  const CD = 0.08 + 1.2 * Math.sin(a) * Math.sin(a);
  const q = 0.5 * 1.2 * aws * aws * 6.5;     // pression dynamique × surface de voilure (m²)
  // portance ⟂ au vent apparent, traînée dans son axe → repère bateau
  const dF = awF, dS = awS, lF = dS * side, lS = -dF * side;
  let FF = q * (CL * lF + CD * dF) * (1 - BOAT.luff * 0.92), FS = q * (CL * lS + CD * dS) * (1 - BOAT.luff * 0.8);
  if (BOAT.anchored) { FF = 0; FS *= 0.1; }
  BOAT.FF = FF; BOAT.FS = FS; BOAT.aoa = aoa;
  // hydrodynamique : résistance de carène (croît vite vers la vitesse de coque ~ 3 m/s), quille contre la dérive
  const M = 170, hullR = 13 * vF * Math.abs(vF) + 5 * vF + (Math.abs(vF) > 2.3 ? 55 * (Math.abs(vF) - 2.3) ** 2 * Math.sign(vF) : 0);
  const keelR = 1100 * vS * Math.abs(vS) + 650 * vS;
  vF += (FF - hullR) / M * dt;
  vS += (FS - keelR) / M * dt;
  // gouvernail : efficace avec la vitesse ; un peu de rotation même à l'arrêt (godille)
  const steer = BOAT.rudder * (vF * 0.55 + 0.12 * Math.sign(vF || 1));
  BOAT.rot += (steer - BOAT.rot) * Math.min(1, dt * 2.5);
  // mouillage : l'ancre retient le bateau, qui évite face au vent
  if (BOAT.anchored) {
    const dx = BOAT.anchorX - BOAT.x, dz = BOAT.anchorZ - BOAT.z, d = Math.hypot(dx, dz), slack = BOAT.moored ? 0.4 : 6;
    if (d > slack) { const k = (d - slack) * 0.8; vF += (dx * f.x + dz * f.z) / d * k * dt; vS += (dx * r.x + dz * r.z) / d * k * dt; }
    vF *= 1 - dt * 0.8; vS *= 1 - dt * 0.8;
    // face au vent
    const wantYaw = Math.atan2(W.x, W.z);
    if (BOAT.moored) { BOAT.rot = angDiff(BOAT.mooredYaw, BOAT.yaw) * 2; }
    else { BOAT.rot += angDiff(wantYaw, BOAT.yaw) * dt * 0.08; BOAT.rot *= 1 - dt * 0.6; }
  }
  BOAT.yaw += BOAT.rot * dt;
  const f2 = bFwd(), r2 = bRight();
  // échouage et ponton : on essaie le mouvement complet, puis sans la dérive, puis sans l'avance (on glisse le long)
  const g0 = groundScore(BOAT.x, BOAT.z, f2, r2);
  let moved = false;
  for (const [kF, kS] of [[1, 1], [1, 0], [0, 1]]) {
    const vx = f2.x * vF * kF + r2.x * vS * kS, vz = f2.z * vF * kF + r2.z * vS * kS, nx = BOAT.x + vx * dt, nz = BOAT.z + vz * dt;
    const gs = groundScore(nx, nz, f2, r2);
    if (gs <= g0 + 1e-4) { BOAT.x = nx; BOAT.z = nz; if (!kS) vS *= 0.5; if (!kF) vF *= 0.5; if (gs > 0) { vF *= 1 - dt * 3; vS *= 1 - dt * 3; } moved = true; break; }
  }
  if (!moved) { vF *= -0.2; vS *= -0.2; }
  BOAT.vx = f2.x * vF + r2.x * vS; BOAT.vz = f2.z * vF + r2.z * vS;
  BOAT.speed = vF; BOAT.awa = awa; BOAT.aws = aws;
  // gîte : couple de la force latérale contre le lest
  const heelT = clamp(-FS / 650, -0.5, 0.5) * (BOAT.anchored ? 0 : 1);
  BOAT.heelV += ((heelT - BOAT.heel) * 6 - BOAT.heelV * 2.2) * dt; BOAT.heel += BOAT.heelV * dt;
  updateBoatPose(dt, t);
  // sillages
  if (Math.abs(vF) > 0.35) {
    const sp = Math.abs(vF), st = clamp((sp - 0.3) / 2.2), stern = V(BOAT.x, 0, BOAT.z).addScaledVector(f2, -1.85), bow = V(BOAT.x, 0, BOAT.z).addScaledVector(f2, 1.6);
    BOAT.wake.add(stern.x, stern.z, r2.x, r2.z, 0.4, 0.2, 0.85 * st);
    BOAT.armL.add(bow.x - r2.x * 0.5, bow.z - r2.z * 0.5, r2.x, r2.z, 0.25, 0.06, 0.6 * st, -sp * 0.36);
    BOAT.armR.add(bow.x + r2.x * 0.5, bow.z + r2.z * 0.5, r2.x, r2.z, 0.25, 0.06, 0.6 * st, sp * 0.36);
  }
  BOAT.wake.update(); BOAT.armL.update(); BOAT.armR.update();
}
function groundScore(x, z, f, r) {
  let s = 0;
  for (const [sx, sz] of [[0, -1.75], [0, 1.75], [0.65, -0.7], [-0.65, -0.7], [0.65, 0.8], [-0.65, 0.8]]) {
    const px = x + r.x * sx + f.x * -sz, pz = z + r.z * sx + f.z * -sz;
    s += Math.max(0, terrainH(px, pz) + (BOAT.anchored ? 0.4 : 0.85)) + (deckAt(px, pz) > -50 ? 1 : 0) + (collides(px, pz, 0.2) ? 1 : 0);
  }
  return s;
}
function updateBoatPose(dt, t) {
  const f = bFwd(), r = bRight();
  // flottaison : moyenne des hauteurs d'eau sous la coque → pilonnement ; différences → tangage et roulis
  const hF = waterH(BOAT.x + f.x * 1.6, BOAT.z + f.z * 1.6), hB = waterH(BOAT.x - f.x * 1.6, BOAT.z - f.z * 1.6);
  const hL = waterH(BOAT.x - r.x * 0.7, BOAT.z - r.z * 0.7), hR = waterH(BOAT.x + r.x * 0.7, BOAT.z + r.z * 0.7);
  const yT = (hF + hB + hL + hR) / 4 - 0.06, pT = Math.atan2(hF - hB, 3.2) * 0.85, rT = Math.atan2(hR - hL, 1.4) * 0.7;
  if (dt > 0) {
    BOAT.vy += ((yT - BOAT.y) * 22 - BOAT.vy * 5) * dt; BOAT.y += BOAT.vy * dt;
    BOAT.pitch += (pT - BOAT.pitch) * Math.min(1, dt * 3); BOAT.roll += (rT - BOAT.roll) * Math.min(1, dt * 3);
  } else { BOAT.y = yT; BOAT.pitch = pT; BOAT.roll = rT; }
  boatG.position.set(BOAT.x, BOAT.y, BOAT.z);
  boatG.rotation.set(BOAT.pitch, BOAT.yaw, -BOAT.roll + BOAT.heel, 'YXZ');
  boatG.updateMatrixWorld();
  // gréement
  boomG.rotation.y = BOAT.boom;
  tillerG.rotation.y = -BOAT.rudder * 0.8; tillerG.userData.rud.rotation.y = -BOAT.rudder * 0.8;
  const up = !BOAT.anchored; sailMesh.visible = up; furl.visible = !up;
  if (up) shapeSail(sailMesh, BOAT.boom, BOAT.luff, t, 0.32);
  // pavillon : dans le vent apparent
  const W = windVec(), ax = W.x - BOAT.vx, az = W.z - BOAT.vz, la = Math.atan2(-az, ax) - BOAT.yaw;
  flagG.rotation.y = la + Math.sin(t * 9) * 0.1;
  // chaîne d'ancre
  const ch = BOAT.chain; ch.visible = BOAT.anchored && !BOAT.moored;
  if (ch.visible) { const bow = boatLocal(0, DINGHY.deck, -DINGHY.L / 2), bot = V(BOAT.anchorX, terrainH(BOAT.anchorX, BOAT.anchorZ), BOAT.anchorZ); ch.position.copy(bow); ch.scale.set(1, bow.distanceTo(bot), 1); ch.lookAt(bot); ch.rotateX(-Math.PI / 2); }
}
// la voile se creuse sous le vent (creux ∝ incidence), faseye quand elle prend le vent par le guindant
function shapeSail(mesh, boom, luff, t, depth) {
  const g = mesh.geometry, P = g.attributes.position, B = g.userData.base, side = Math.sign(boom) || 1;
  for (let i = 0; i < P.count; i++) {
    const y = B[i * 3 + 1] / g.userData.luff, z = B[i * 3 + 2], u = -z / g.userData.foot / Math.max(1 - y, 0.01);
    const belly = Math.sin(clamp(u) * Math.PI) * (1 - y * 0.6) * depth * (1 - luff) * side;
    const flap = luff * Math.sin(t * 13 + u * 5 + y * 4) * 0.12 * clamp(u) * (1 - y * 0.5);
    P.setX(i, -(belly + flap));
  }
  P.needsUpdate = true; g.computeVertexNormals();
}
// ── épave d'un pointu, couchée sur le sable
function buildWreck() {
  const s = SITE.wreck, g = new THREE.Group();
  const hull = new THREE.Mesh(hullGeo(7, 2.4, 1.1, '#6e5440', '#4d3b2d', '#3f3328'), lam({ vertexColors: true, side: THREE.DoubleSide }, { vary: 0.3 }));
  g.add(hull);
  for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.05, 0.25), lam({ color: 0x5c4634 })); m.position.set(R(-0.3, 0.3), 0.55, -2.8 + i * 0.7); m.rotation.y = R(-0.1, 0.1); if (rnd() < 0.3) continue; g.add(m); }
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 5, 6), lam({ color: 0x5a4636 })); mast.position.set(2.6, -0.2, -0.8); mast.rotation.set(Math.PI / 2, 0.4, 0); g.add(mast);
  g.position.set(s.x, s.y + 0.35, s.z); g.rotation.set(0.05, R(0, TAU), 0.42, 'YXZ');
  g.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } }); scene.add(g);
  // dans la coque : collision pour le plongeur
  g.updateMatrixWorld();
  for (let z = -3; z <= 3; z += 1.5) { const p = g.localToWorld(V(0, -0.2, z)); SPH.push({ x: p.x, y: p.y, z: p.z, r: 1.1 }); }
  // une vieille ancre
  const an = new THREE.Group();
  an.add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.4, 6), lam({ color: 0x5f4a3c })));
  const arm = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.06, 5, 10, Math.PI), lam({ color: 0x5f4a3c })); arm.rotation.z = Math.PI; arm.position.y = -0.3; an.add(arm);
  an.position.set(s.x + 5, terrainH(s.x + 5, s.z + 2) + 0.12, s.z + 2); an.rotation.set(Math.PI / 2, 0.7, 0.2); scene.add(an);
}

// ──── 10-joueur.js
// ════════════════════════════════════════════════════════════════════
//  Le joueur : à pied, à la nage en surface, en apnée, à la barre du voilier.
//
//  Apnée (modèle physique simplifié mais honnête) :
//   • flottabilité = volume des poumons (6 L) + néoprène (3 L), comprimés selon Boyle : V / (1 + p/10)
//     moins le lest (≈ 4 kg) → on flotte en surface, flottabilité nulle vers 12 m, on coule au-delà (chute libre)
//   • traînée quadratique d'un corps gainé ; poussée des palmes ≈ 55 N
//   • oxygène : consommation au repos + effort de palmage ; récupération à la surface ;
//     sous 25 % la vision se resserre ; à 0 → syncope, on est remonté (jamais plonger seul !)
// ════════════════════════════════════════════════════════════════════
const diver = makeDiver(); scene.add(diver.root);
const P = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, mode: 'walk', gY: 0, o2: 1, dive: null, last: null, maxDepth: 0, black: 0, jump: 0 };
const BREATH = { k: 1 };   // multiplicateur de souffle (réglages)
const keys = new Set(), camKeys = new Set();
let moveTo = null, stuckT = 0, speedNow = 0, ringT = 0, bubT = 0;
const joy = { x: 0, y: 0, id: null }, touchBtn = { down: false, up: false };
const typing = e => e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT';
addEventListener('keydown', e => {
  if (typing(e)) return; keys.add(e.code); camKeys.add(e.key.toLowerCase());
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat) action();
  if (e.code === 'KeyM' && !e.repeat) toggleBigMap();
  if (e.code === 'Escape') closeBigMap();
  if (e.code === 'KeyC' && !e.repeat) { WIND.auto = !WIND.auto; toast(WIND.auto ? 'Écoute automatique' : 'Écoute à la main (↑ border · ↓ choquer)'); }
});
addEventListener('keyup', e => { keys.delete(e.code); camKeys.delete(e.key.toLowerCase()); });
addEventListener('blur', () => { keys.clear(); camKeys.clear(); });
const K = (...c) => c.some(k => keys.has(k));
// entrée de déplacement (flèches + joystick), relative à la caméra
function moveInput() {
  let ix = 0, iz = 0;
  if (K('ArrowUp')) iz -= 1; if (K('ArrowDown')) iz += 1; if (K('ArrowLeft')) ix -= 1; if (K('ArrowRight')) ix += 1;
  if (joy.id !== null) { ix += joy.x; iz += joy.y; }
  const l = Math.min(1, Math.hypot(ix, iz)); if (l < 0.05) return null;
  const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = -fz, rz = fx;
  let mx = fx * -iz + rx * ix, mz = fz * -iz + rz * ix; const m = Math.hypot(mx, mz) || 1;
  return { x: mx / m, z: mz / m, l };
}
// ── actions (Entrée / bouton)
function nearBoat(r) { return Math.hypot(P.x - BOAT.x, P.z - BOAT.z) < r; }
function actionLabel() {
  if (P.mode === 'boat') return nearJettyEnd(7) ? 'Accoster au ponton' : 'Mouiller et plonger';
  if ((P.mode === 'walk' && nearBoat(6.5) && deckAt(P.x, P.z) > -50) || ((P.mode === 'swim') && nearBoat(2.8))) return 'Monter à bord';
  return null;
}
function nearJettyEnd(r) { const j = SITE.jetty; return segDist(BOAT.x, BOAT.z, j.a.x, j.a.z, j.b.x, j.b.z) < r; }
function action() {
  const a = actionLabel(); if (!a) return;
  if (a === 'Monter à bord') boardBoat();
  else if (a === 'Accoster au ponton') leaveBoat(true);
  else if (a === 'Mouiller et plonger') leaveBoat(false);
}
function boardBoat() {
  P.mode = 'boat'; boatG.add(diver.root); diver.setGear(false); BOAT.hike = 1;
  BOAT.anchored = false; BOAT.moored = false; moveTo = null;
  camDistT = Math.max(camDistT, 26);
  toast('À la barre · ←→ barrer · ↑↓ régler l’écoute · C : écoute auto/main · Entrée : mouiller');
}
function leaveBoat(dock) {
  scene.add(diver.root); diver.root.rotation.set(0, 0, 0);
  BOAT.anchored = true; BOAT.moored = dock; BOAT.vx *= 0.2; BOAT.vz *= 0.2;
  if (dock) {
    // on monte sur le ponton, au plus près
    const j = SITE.jetty, dx = j.b.x - j.a.x, dz = j.b.z - j.a.z, L = Math.hypot(dx, dz), t = clamp(((BOAT.x - j.a.x) * dx + (BOAT.z - j.a.z) * dz) / (L * L), 0.05, 0.98);
    P.x = j.a.x + dx * t; P.z = j.a.z + dz * t; P.gY = P.y = deckAt(P.x, P.z); P.mode = 'walk';
    BOAT.anchorX = BOAT.x; BOAT.anchorZ = BOAT.z;
    toast('Amarré au ponton');
  } else {
    const f = bFwd(); BOAT.anchorX = BOAT.x + f.x * 4; BOAT.anchorZ = BOAT.z + f.z * 4;
    const r = bRight(); P.x = BOAT.x + r.x * 1.4; P.z = BOAT.z + r.z * 1.4; P.y = waterH(P.x, P.z) - 0.2; P.vx = r.x * 1.2; P.vz = r.z * 1.2; P.vy = 0;
    P.mode = 'swim'; P.yaw = BOAT.yaw; splash(P.x, P.z, 1.2);
    toast('Ancre mouillée · Espace : canard pour plonger');
  }
}
function splash(x, z, k = 1) { for (let i = 0; i < 3; i++) setTimeout(() => spawnRing(x + R(-0.3, 0.3), z + R(-0.3, 0.3), 1.6 * k, 1.8), i * 120); spawnBubbles(x, -0.4, z, 10 * k, 0.4); audio.splash(k); }
// ── peut-on se tenir là ?
function canStand(x, z, fromY, step) {
  const g = groundAt(x, z);
  if (g < WADE) return { deep: true, g };
  if (g - fromY > Math.max(0.42, step * 1.4)) return null;            // trop raide pour monter
  if (fromY - g > 2.5) return null;                                  // ne saute pas d'une falaise
  if (collides(x, z, 0.28)) return null;
  return { g };
}
function updateWalk(dt) {
  const inp = moveInput(); let mx = 0, mz = 0, want = 0;
  const run = K('ShiftLeft', 'ShiftRight');
  if (inp) { moveTo = null; mx = inp.x; mz = inp.z; want = inp.l; }
  else if (moveTo) {
    const dx = moveTo.x - P.x, dz = moveTo.z - P.z, d = Math.hypot(dx, dz);
    if (d < 0.3) moveTo = null; else { mx = dx / d; mz = dz / d; want = Math.min(1, d / 0.8); }
  }
  const wl = waterH(P.x, P.z), wet = clamp((wl - P.gY) / 0.9);
  const spd = (run || (moveTo && moveTo.run) ? 6.2 : 3.2) * want * (1 - wet * 0.55);
  speedNow += (spd - speedNow) * Math.min(1, dt * 8);
  if (speedNow > 0.02 && (mx || mz)) {
    const st = speedNow * dt; let ok = false;
    for (const [ax, az] of [[mx, mz], [mx, 0], [0, mz]]) {
      if (!ax && !az) continue;
      const l = Math.hypot(ax, az), nx = P.x + ax / l * st, nz = P.z + az / l * st, c = canStand(nx, nz, P.gY, st);
      if (!c) continue;
      if (c.deep) {   // on entre dans l'eau profonde : à la nage (depuis le ponton, on saute)
        P.x = nx; P.z = nz; P.mode = 'swim'; P.vx = mx * 1.2; P.vz = mz * 1.2;
        if (P.gY > wl + 0.5) { P.jump = 0.6; splash(nx, nz, 1.3); } else spawnRing(nx, nz, 1.5);
        diver.setGear(true); moveTo = moveTo && { ...moveTo, swim: true }; return;
      }
      P.x = nx; P.z = nz; P.gY = c.g; ok = true; break;
    }
    if (!ok && moveTo && (stuckT += dt) > 0.4) moveTo = null; else if (ok) stuckT = 0;
    P.yaw += angDiff(Math.atan2(-mx, -mz), P.yaw) * Math.min(1, dt * 10);
  } else speedNow *= 0.8;
  P.y += (P.gY - P.y) * Math.min(1, dt * 14);
  // ronds dans l'eau quand on marche dedans
  if (wl > P.gY + 0.08) { ringT -= dt * (0.4 + speedNow * 0.5); if (ringT <= 0) { ringT = 0.4; spawnRing(P.x, P.z, 1.2 + wet); } }
  diver.setGear(false);
  diver.root.position.set(P.x, P.y, P.z); diver.root.rotation.set(0, P.yaw, 0);
  diver.animate('walk', dt, U.wfTime.value, speedNow / 6.2);
  P.o2 = Math.min(1, P.o2 + dt * 0.08);
}
function updateSwim(dt) {
  const t = U.wfTime.value, inp = moveInput(), fast = K('ShiftLeft', 'ShiftRight');
  let mx = 0, mz = 0, want = 0;
  if (inp) { moveTo = null; mx = inp.x; mz = inp.z; want = inp.l; }
  else if (moveTo) { const dx = moveTo.x - P.x, dz = moveTo.z - P.z, d = Math.hypot(dx, dz); if (d < 0.6) moveTo = null; else { mx = dx / d; mz = dz / d; want = Math.min(1, d / 1.5); } }
  const sp = (fast ? 1.5 : 0.95) * want;
  P.vx += (mx * sp - P.vx) * Math.min(1, dt * 1.6); P.vz += (mz * sp - P.vz) * Math.min(1, dt * 1.6);
  const nx = P.x + P.vx * dt, nz = P.z + P.vz * dt;
  const g = groundAt(nx, nz);
  if (g > WADE + 0.15 && !collides(nx, nz, 0.3) && g < waterH(nx, nz) + 0.3) {   // on reprend pied
    P.x = nx; P.z = nz; P.gY = g; P.y = g; P.mode = 'walk'; diver.setGear(false); return;
  }
  if (g < WADE + 0.15 && !collides(nx, nz, 0.3) && !inBoat(nx, nz)) { P.x = nx; P.z = nz; } else { P.vx *= -0.3; P.vz *= -0.3; }
  const hsp = Math.hypot(P.vx, P.vz);
  if (hsp > 0.05) P.yaw += angDiff(Math.atan2(-P.vx, -P.vz), P.yaw) * Math.min(1, dt * 4);
  // on flotte : le corps suit la surface (avec un peu de retard), saut depuis le ponton
  const wl = waterH(P.x, P.z);
  if (P.jump > 0) { P.jump -= dt; P.y = lerp(P.y, wl - 0.5, Math.min(1, dt * 5)); }
  else P.y += (wl - 0.12 - P.y) * Math.min(1, dt * 6);
  // respiration : on récupère vite en surface (après une petite reprise)
  P.o2 = Math.min(1, P.o2 + dt * (P.o2 < 0.3 ? 0.05 : 0.09));
  // canard : on bascule tête en bas pour descendre
  if ((K('Space') || touchBtn.down) && P.jump <= 0) startDive();
  diver.setGear(true);
  diver.root.position.set(P.x, P.y, P.z);
  diver.root.rotation.set(0, P.yaw, Math.sin(t * 1.3) * 0.05, 'YXZ');
  diver.animate('surface', dt, t, hsp / 1.5);
  if (hsp > 0.3) { if (!P.trail) P.trail = new Trail(40, 4); const r = V(Math.cos(P.yaw), 0, -Math.sin(P.yaw)); P.trail.add(P.x, P.z, r.x, r.z, 0.25, 0.18, 0.5 * hsp); }
  ringT -= dt * (0.25 + hsp * 0.4); if (ringT <= 0) { ringT = 0.9; spawnRing(P.x, P.z, 1.1); }
}
function inBoat(x, z) {
  const f = bFwd(), dx = x - BOAT.x, dz = z - BOAT.z, al = dx * f.x + dz * f.z, lat = Math.abs(dx * -f.z + dz * f.x);
  return Math.abs(al) < 1.9 && lat < 0.8 * (1 - Math.abs(al) / 2.6);
}
function startDive() {
  P.mode = 'dive'; P.vy = -0.9; P.dive = { t: 0, max: 0, x: P.x, z: P.z }; P.y -= 0.3;
  spawnRing(P.x, P.z, 1.8, 1.6); audio.splash(0.5);
  setTimeout(() => spawnRing(P.x, P.z, 1.2, 1.2), 200);
}
const DIVE = { VL: 6, VN: 3, W: 4.1, CdA: 0.09, thrust: 58, m: 115 };
function buoyancyN(depth) { return 9.81 * ((DIVE.VL + DIVE.VN) / (1 + Math.max(0, depth) / 10) - DIVE.W); }
function updateDive(dt) {
  if (P.freeze) { diver.root.position.set(P.x, P.y, P.z); diver.root.rotation.set(P.pitch ?? 0, P.yaw, 0, 'YXZ'); diver.animate('dive', dt, U.wfTime.value, 0.3, 0.3); updateRings(); updateBubbles(dt); return; }   // tests
  const t = U.wfTime.value, inp = moveInput(), down = K('Space') || touchBtn.down, up = K('ShiftLeft', 'ShiftRight') || touchBtn.up;
  let tx = 0, ty = 0, tz = 0;
  if (inp) { tx = inp.x * inp.l; tz = inp.z * inp.l; }
  if (down) ty -= 1; if (up) ty += 1;
  if (moveTo && !inp && !down && !up) moveTo = null;
  const tl = Math.hypot(tx, ty, tz), effort = Math.min(1, tl);
  const depth = Math.max(0, -P.y);
  // forces : palmes + flottabilité + traînée
  let ax = 0, ay = buoyancyN(depth) / DIVE.m, az = 0;
  if (tl > 0.01) { const k = DIVE.thrust * effort / tl / DIVE.m; ax += tx * k; ay += ty * k; az += tz * k; }
  const v = Math.hypot(P.vx, P.vy, P.vz), dr = 0.5 * 1025 * DIVE.CdA * v / DIVE.m;
  ax -= P.vx * dr; ay -= P.vy * dr; az -= P.vz * dr;
  P.vx += ax * dt; P.vy += ay * dt; P.vz += az * dt;
  let nx = P.x + P.vx * dt, ny = P.y + P.vy * dt, nz = P.z + P.vz * dt;
  // fond et rochers
  const fl = terrainH(nx, nz) + 0.4;
  if (ny < fl) { ny = fl; if (P.vy < 0) P.vy *= -0.1; P.vx *= 1 - dt * 2; P.vz *= 1 - dt * 2; if (fl - P.y > 0.6) { nx = P.x; nz = P.z; } }
  for (const s of SPH) {
    const dx = nx - s.x, dy = ny - s.y, dz = nz - s.z, d2 = dx * dx + dy * dy + dz * dz, r = s.r + 0.35;
    if (d2 < r * r) { const d = Math.sqrt(d2) || 1, k = (r - d) / d; nx += dx * k; ny += dy * k; nz += dz * k; const vn = (P.vx * dx + P.vy * dy + P.vz * dz) / d; if (vn < 0) { P.vx -= dx / d * vn; P.vy -= dy / d * vn; P.vz -= dz / d * vn; } }
  }
  if (inBoat(nx, nz) && ny > -0.9) { ny = -0.9; if (P.vy > 0) P.vy = 0; }
  P.x = nx; P.y = ny; P.z = nz;
  // orientation : le corps suit la direction de nage
  const hs = Math.hypot(P.vx, P.vz);
  if (hs > 0.08 || tl > 0.1) { const yx = tl > 0.1 && (tx || tz) ? tx : P.vx, yz = tl > 0.1 && (tx || tz) ? tz : P.vz; if (Math.hypot(yx, yz) > 0.01) P.yaw += angDiff(Math.atan2(-yx, -yz), P.yaw) * Math.min(1, dt * 2.5); }
  const pitchT = clamp(Math.atan2(P.vy, Math.max(hs, 0.15)), -1.45, 1.45);
  P.pitch = (P.pitch ?? 0) + (pitchT - (P.pitch ?? 0)) * Math.min(1, dt * 3);
  diver.setGear(true);
  diver.root.position.set(P.x, P.y, P.z);
  diver.root.rotation.set(P.pitch, P.yaw, 0, 'YXZ');
  diver.animate('dive', dt, t, v, effort);
  // oxygène, ordinateur de plongée
  P.o2 -= dt * (0.0065 + effort * 0.0085 + depth * 0.00006) / BREATH.k;
  P.dive.t += dt; P.dive.max = Math.max(P.dive.max, depth); P.maxDepth = Math.max(P.maxDepth, depth);
  // quelques bulles qui s'échappent du tuba et du nez
  bubT -= dt; if (bubT <= 0) { bubT = R(1.2, 3.5); const hp = diver.head.getWorldPosition(V()); spawnBubbles(hp.x, hp.y, hp.z, RI(1, 3), 0.05); }
  if (P.o2 <= 0) { blackout(); return; }
  // retour en surface
  const wl = waterH(P.x, P.z);
  if (P.y > wl - 0.25 && P.vy > -0.05) {
    P.mode = 'swim'; P.vy = 0; P.y = wl - 0.12; P.pitch = 0; P.last = { ...P.dive }; P.dive = null;
    spawnRing(P.x, P.z, 1.6); spawnBubbles(P.x, -0.3, P.z, 6, 0.3); audio.breath();
    showDiveSummary(P.last);
  }
}
function blackout() {
  P.mode = 'black'; P.black = 0; audio.blackout();
  P.last = { ...P.dive, black: true }; P.dive = null;
}
// plage la plus proche : sol bas et sableux, en pente douce, hors falaises, sans obstacle
function nearestBeach(x0, z0) {
  for (let r = 0; r < 520; r += 3) {
    let best = null, bd = 1e9;
    const n = Math.max(8, Math.round(r * 2.1));
    for (let k = 0; k < n; k++) {
      const a = k / n * TAU, x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r, h = terrainH(x, z);
      if (h < 0.35 || h > 1.6 || cliffAt(x, z) > 0.45 || normalAt(x, z, 1).y < 0.93 || collides(x, z, 0.6) || deckAt(x, z) > -50) continue;
      const d = Math.hypot(x - x0, z - z0); if (d < bd) { bd = d; best = { x, z, h }; }
    }
    if (best) return best;
  }
  return SITE.beach;
}
function updateBlack(dt) {
  P.black += dt;
  if (P.black > 2.6) {
    // perte de connaissance : on se réveille allongé sur la plage la plus proche
    const b = nearestBeach(P.x, P.z);
    P.x = b.x; P.z = b.z; P.y = P.gY = groundAt(b.x, b.z); P.vx = P.vy = P.vz = 0; P.pitch = 0;
    P.mode = 'walk'; P.o2 = 0.5; moveTo = null; diver.setGear(false);
    // face à la mer
    const nn = normalAt(b.x, b.z, 3); P.yaw = Math.atan2(-nn.x, -nn.z);
    camYawT = camYaw = P.yaw; P.wake = 2.2;
    diver.root.position.set(P.x, P.y, P.z); placeCamera(0, true);
    toast('Tu as perdu connaissance… et tu te réveilles sur la plage. Ne plonge jamais seul.', 6);
  }
}
function updatePlayer(dt) {
  if (P.wake > 0) P.wake -= dt;
  if (P.mode === 'walk') updateWalk(dt);
  else if (P.mode === 'swim') updateSwim(dt);
  else if (P.mode === 'dive') updateDive(dt);
  else if (P.mode === 'black') updateBlack(dt);
  else if (P.mode === 'boat') {
    let rud = 0, sheet = 0;
    if (K('ArrowLeft')) rud += 1; if (K('ArrowRight')) rud -= 1; if (K('ArrowUp')) sheet -= 1; if (K('ArrowDown')) sheet += 1;
    if (joy.id !== null) { rud -= joy.x; sheet += joy.y; }
    // le barreur s'assoit au vent, sur le plat-bord, et se penche dehors quand ça gîte
    const ws = -Math.sign(BOAT.boom || 1); BOAT.hike += (ws - BOAT.hike) * Math.min(1, dt * 2);
    diver.root.position.set(BOAT.hike * (DINGHY.B / 2 - 0.12), DINGHY.deck + 0.02 - HIP, DINGHY.seatZ);
    diver.root.rotation.set(0, BOAT.hike * Math.PI / 2 * 0.75, 0);
    diver.animate('sit', dt, U.wfTime.value, 0);
    const p = boatLocal(0, 0, 0); P.x = BOAT.x; P.z = BOAT.z; P.y = p.y;
    updateBoat(dt, U.wfTime.value, { rudder: rud, sheet: Math.abs(sheet) > 0.2 ? sheet : 0 });
  }
  if (P.mode !== 'boat') updateBoat(dt, U.wfTime.value, null);
  if (P.trail) P.trail.update();
  updateRings(); updateBubbles(dt);
}
// téléportation (carte) : à terre si possible, sinon à la nage
function teleport(x, z) {
  if (P.mode === 'boat') leaveBoat(false);
  for (let r = 0; r < 30; r += 0.8) for (let a = 0; a < TAU; a += 0.5) {
    const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, g = groundAt(px, pz);
    if (g > 0.1 && !collides(px, pz, 0.5)) { P.x = px; P.z = pz; P.y = P.gY = g; P.mode = 'walk'; moveTo = null; return; }
    if (g < WADE - 1 && r < 2) { P.x = px; P.z = pz; P.y = waterH(px, pz) - 0.12; P.mode = 'swim'; P.vx = P.vz = 0; moveTo = null; return; }
  }
}

// ──── 11-camera-lumiere.js
// ════════════════════════════════════════════════════════════════════
//  Caméra orbitale (comme Lisière : on tourne autour du personnage, pas de panoramique)
//  et lumière du jour : la course du soleil donne le ciel, l'eau, la brume et l'étalonnage.
// ════════════════════════════════════════════════════════════════════
let camYaw = 0.6, camYawT = camYaw, camPitch = 0.5, camPitchT = camPitch, camDist = 30, camDistT = 30, camUnder = 0;
const camTarget = V();
const _ct = V();
function placeCamera(dt, snap = false) {
  const k = snap ? 1 : 1 - Math.pow(0.0015, dt);
  camYaw += angDiff(camYawT, camYaw) * k; camPitch += (camPitchT - camPitch) * k; camDist += (camDistT - camDist) * k;
  const diving = P.mode === 'dive' || (P.mode === 'black');
  camUnder += ((diving ? 1 : 0) - camUnder) * (snap ? 1 : Math.min(1, dt * 2.2));
  if (P.mode === 'boat') _ct.set(BOAT.x, BOAT.y + 1.6, BOAT.z);
  else _ct.set(P.x, P.y + (diving ? 0 : 0.8), P.z);
  if (snap) camTarget.copy(_ct); else camTarget.lerp(_ct, 1 - Math.pow(diving ? 0.02 : 0.004, dt));
  // sous l'eau on se rapproche (la visibilité est d'une trentaine de mètres) et l'angle s'adoucit
  const dist = lerp(camDist, Math.min(camDist * 0.34, 13), camUnder), pitch = lerp(camPitch, Math.min(camPitch, 0.55), camUnder);
  camera.position.set(camTarget.x + Math.sin(camYaw) * Math.cos(pitch) * dist, camTarget.y + Math.sin(pitch) * dist, camTarget.z + Math.cos(camYaw) * Math.cos(pitch) * dist);
  const wl = waterH(camera.position.x, camera.position.z), fl = terrainH(camera.position.x, camera.position.z);
  if (diving) {
    if (camera.position.y > wl - 0.45) camera.position.y = wl - 0.45;
    camera.position.y = Math.max(camera.position.y, fl + 0.7);
  } else {
    camera.position.y = Math.max(camera.position.y, fl + 1.6, wl + 0.7);
  }
  camera.lookAt(camTarget);
  skyDome.position.copy(camera.position);
  const under = camera.position.y < waterH(camera.position.x, camera.position.z) - 0.02;
  U.wfUnder.value = under ? 1 : 0;
  updateWaterCenter(camTarget.x, camTarget.z);
  // la zone d'ombre suit le personnage, calée sur les texels (pas de scintillement)
  const tg = camTarget.clone(), texel = 2 * SH / sun.shadow.mapSize.x;
  const lr = V(0, 1, 0).cross(sunDir).normalize(), lu = sunDir.clone().cross(lr).normalize();
  const a = tg.dot(lr), b = tg.dot(lu), c = tg.dot(sunDir);
  tg.copy(lr).multiplyScalar(Math.round(a / texel) * texel).addScaledVector(lu, Math.round(b / texel) * texel).addScaledVector(sunDir, c);
  sun.target.position.copy(tg); sun.position.copy(tg).addScaledVector(sunDir, 120);
}
// ── molette, glisser (tourner / incliner), pincer (zoom), clic court (aller)
canvas.addEventListener('wheel', e => { camDistT = clamp(camDistT * (1 + e.deltaY * 0.001), 10, 90); e.preventDefault(); }, { passive: false });
const ptrs = new Map(); let drag = null, pinch0 = 0;
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => {
  audio.start();
  canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 1) drag = { x0: e.clientX, y0: e.clientY, moved: false, t0: performance.now() };
  else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); if (drag) drag.moved = true; }
});
canvas.addEventListener('pointermove', e => {
  const pp = ptrs.get(e.pointerId); if (!pp || !drag) return;
  const dx = e.clientX - pp.x, dy = e.clientY - pp.y; pp.x = e.clientX; pp.y = e.clientY;
  if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch0 > 0) camDistT = clamp(camDistT * pinch0 / d, 10, 90); pinch0 = d;
    camYawT -= dx * 0.003; camPitchT = clamp(camPitchT + dy * 0.002, 0.05, 1.4); return;
  }
  if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 6) return;
  drag.moved = true; canvas.style.cursor = 'grabbing';
  camYawT -= dx * 0.006; camPitchT = clamp(camPitchT + dy * 0.004, 0.05, 1.4);
});
function endPtr(e) {
  if (!ptrs.has(e.pointerId)) return; ptrs.delete(e.pointerId);
  if (ptrs.size === 0) {
    if (drag && !drag.moved && e.button === 0 && (P.mode === 'walk' || P.mode === 'swim')) {
      ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
      // le sol, sinon la surface de l'eau
      const hit = ray.intersectObjects([...TERRAIN], false)[0];
      let p = hit ? hit.point : null;
      if (ray.ray.direction.y < 0) { const t = -ray.ray.origin.y / ray.ray.direction.y; const w = ray.ray.at(t, V()); if (!p || p.y < 0) p = w; }
      if (p) { moveTo = { x: p.x, z: p.z, run: Math.hypot(p.x - P.x, p.z - P.z) > 14 }; stuckT = 0; }
    }
    drag = null; canvas.style.cursor = '';
  }
}
canvas.addEventListener('pointerup', endPtr); canvas.addEventListener('pointercancel', endPtr);
// caméra au clavier : touches imprimées (Z/Q/S/D en AZERTY), A/E zoom
function updateCamKeys(dt) {
  if (camKeys.has('q')) camYawT += dt * 1.6; if (camKeys.has('d')) camYawT -= dt * 1.6;
  if (camKeys.has('z')) camPitchT = clamp(camPitchT + dt * 0.9, 0.05, 1.4); if (camKeys.has('s')) camPitchT = clamp(camPitchT - dt * 0.9, 0.05, 1.4);
  if (camKeys.has('a')) camDistT = clamp(camDistT * (1 - dt * 0.9), 10, 90); if (camKeys.has('e')) camDistT = clamp(camDistT * (1 + dt * 0.9), 10, 90);
}

// ════════════════════════════════════════════════════════════════════
//  Heure du jour → soleil, ciel, eau, brume, étalonnage
// ════════════════════════════════════════════════════════════════════
const TIME = { h: 10.5, run: false, speed: 1 / 60 };   // 1 heure de jeu par minute quand le temps défile
const LK = [
  { e: -14, top: '#081228', hor: '#16243f', low: '#0a1222', sun: '#7088c4', si: 0.35, hs: '#2c3d66', hg: '#10141c', hi: 0.55, fog: '#141f36', fd: 0.0026, scat: '#021524', deep: '#010a12', exp: 1.35, cloud: '#1c2740', tint: '#28325a' },
  { e: -4, top: '#273a6c', hor: '#c98c84', low: '#383853', sun: '#ff8456', si: 0.35, hs: '#6a72a6', hg: '#352c32', hi: 0.8, fog: '#8b7d90', fd: 0.0024, scat: '#072e46', deep: '#03192a', exp: 1.15, cloud: '#8a6c80', tint: '#5a4a6a' },
  { e: 2, top: '#4a70ae', hor: '#ffae74', low: '#6b6a80', sun: '#ff9a58', si: 2.3, hs: '#a6b2d8', hg: '#6a4f3e', hi: 1.0, fog: '#e7b593', fd: 0.0021, scat: '#0a3c5c', deep: '#042538', exp: 1.0, cloud: '#ffc29a', tint: '#ff9e70' },
  { e: 10, top: '#5c92d0', hor: '#ffd5a4', low: '#8a9cb0', sun: '#ffcc90', si: 2.9, hs: '#b6cff0', hg: '#8a6f50', hi: 1.15, fog: '#f0dac0', fd: 0.0019, scat: '#0a4a6e', deep: '#053248', exp: 1.0, cloud: '#fff0dc', tint: '#ffd8a8' },
  { e: 30, top: '#4a8ed8', hor: '#cde5f5', low: '#9ab6c8', sun: '#fff0d6', si: 3.2, hs: '#c4def8', hg: '#8f8060', hi: 1.25, fog: '#d4e5ef', fd: 0.0017, scat: '#0a4f78', deep: '#063a55', exp: 0.95, cloud: '#ffffff', tint: '#ffffff' },
  { e: 65, top: '#3d84d6', hor: '#d2e9f7', low: '#a2bfd0', sun: '#fff6e8', si: 3.4, hs: '#c8e2fb', hg: '#958566', hi: 1.3, fog: '#daeaf3', fd: 0.0016, scat: '#0a5480', deep: '#073f5c', exp: 0.92, cloud: '#ffffff', tint: '#ffffff' },
];
const LC = {}; for (const k of ['top', 'hor', 'low', 'sun', 'hs', 'hg', 'fog', 'scat', 'deep', 'cloud', 'tint']) LC[k] = new THREE.Color();
const _lc = new THREE.Color();
const LIGHT = { exp: 1, elev: 30, night: 0, tint: new THREE.Color(1, 1, 1) };
function sunFromHour(h) {
  const az = (h - 6) / 12 * Math.PI, el = Math.sin((h - 6) / 12 * Math.PI) * 1.08 - 0.06;
  return V(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el) * 0.8 + 0.25).normalize();
}
function updateLight(dt) {
  if (TIME.run) TIME.h = (TIME.h + dt * TIME.speed) % 24;
  const sd = sunFromHour(TIME.h), elev = Math.asin(sd.y) * 180 / Math.PI;
  LIGHT.elev = elev;
  let i = 0; while (i < LK.length - 2 && elev > LK[i + 1].e) i++;
  const A = LK[i], B = LK[i + 1], k = smooth(A.e, B.e, elev);
  for (const key in LC) LC[key].copy(_lc.set(A[key])).lerp(_lc.set(B[key]), k);
  const si = lerp(A.si, B.si, k), hi = lerp(A.hi, B.hi, k), fd = lerp(A.fd, B.fd, k);
  LIGHT.exp = lerp(A.exp, B.exp, k); LIGHT.night = smooth(1, -10, elev); LIGHT.tint.copy(LC.tint);
  // la nuit, c'est la lune qui éclaire (de l'autre côté)
  // le vrai soleil (ciel, reflets) peut être sous l'horizon ; la lumière directionnelle passe du soleil à la lune
  // en s'éteignant (aucun basculement visible des ombres)
  skyU.sunD.value.copy(sd);
  const moon = skyU.moonD.value.copy(sd).multiplyScalar(-1).setY(Math.max(0.35, -sd.y)).normalize();
  const kSun = smooth(-5, -0.5, elev), kMoon = smooth(-5, -11, elev);
  skyU.moonK.value = kMoon;
  if (elev > -5) sunDir.copy(sd).setY(Math.max(sd.y, 0.05)).normalize(); else sunDir.copy(moon);
  const kL = elev > -5 ? kSun : kMoon;
  sun.color.copy(LC.sun); sun.intensity = si * kL; hemi.color.copy(LC.hs); hemi.groundColor.copy(LC.hg); hemi.intensity = hi;
  scene.fog.color.copy(LC.fog); scene.fog.density = fd;
  skyU.top.value.copy(LC.top); skyU.hor.value.copy(LC.hor); skyU.low.value.copy(LC.low); skyU.sunC.value.copy(LC.sun).multiplyScalar(lerp(0.25, 1, smooth(-12, -4, elev))); skyU.cloud.value.copy(LC.cloud); skyU.night.value = LIGHT.night;
  U.wfSunCol.value.copy(LC.sun).multiplyScalar(si * 0.32 * kL);
  waterU.uScat.value.copy(LC.scat).multiplyScalar(0.5 + si * 0.12);
  waterU.uFogCol.value.copy(LC.fog); waterU.uFogD.value = fd;
  // sous l'eau : la couleur ambiante s'assombrit et bleuit avec la profondeur de la caméra
  const cd = Math.max(0, -camera.position.y);
  U.wfDeep.value.copy(LC.deep).multiplyScalar(1.5 + si * 0.25);
  // phare : allumé la nuit
  if (LAMP.mesh) {
    const on = smooth(-2, -8, elev);
    LAMP.mesh.material.emissiveIntensity = 0.3 + on * 3; LAMP.beam.material.opacity = on * 0.16;
    LAMP.beam.rotation.y = U.wfTime.value * 0.9;
  }
}

// ──── 12-post.js
// ════════════════════════════════════════════════════════════════════
//  Rendu en passes :
//   1. scène opaque → cible basse résolution (couleur + profondeur), ombres mises à jour une image sur deux
//   2. recopie couleur + profondeur dans une 2e cible, puis l'eau (qui lit la 1re : réfraction, épaisseur) et
//      ce qui flotte dessus (sillages, ronds, bulles)
//   3. rayons de lumière en quart de résolution : dans l'air (brume dorée, ombre des pins et des falaises)
//      ou sous l'eau (puits de lumière découpés par la houle, coupés par les ombres)
//   4. étalonnage (ACES, teinte des ombres et des lumières, contours, dithering léger), hypoxie
//   5. flou de maquette (tilt-shift) → agrandissement au pixel près
// ════════════════════════════════════════════════════════════════════
const postScene = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; postScene.add(quad);
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const S = { pixel: 1, tilt: 0.45, rays: 1, outline: 0.35, quality: 1, sat: 1.08 };
const copyMat = new THREE.ShaderMaterial({
  uniforms: { tCol: { value: null }, tDepth: { value: null } }, vertexShader: VS, depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth,
  fragmentShader: `uniform sampler2D tCol, tDepth; varying vec2 vUv;
    void main(){ gl_FragColor = vec4(texture2D(tCol, vUv).rgb, 0.); gl_FragDepthEXT = texture2D(tDepth, vUv).r; }`,
});
const raysMat = new THREE.ShaderMaterial({
  uniforms: { tDepth: { value: null }, tShadow: { value: null }, shadowMat: { value: new THREE.Matrix4() }, invPV: { value: new THREE.Matrix4() },
    camPos: { value: V() }, uTime: U.wfTime, under: U.wfUnder, sunW: { value: sunDir }, focusY: { value: 0 } },
  vertexShader: VS, depthTest: false, depthWrite: false,
  fragmentShader: /* glsl */`
    uniform sampler2D tDepth, tShadow; uniform mat4 shadowMat, invPV; uniform vec3 camPos, sunW; uniform float uTime, under, focusY;
    varying vec2 vUv;
    #include <packing>
    ${NOISE_GLSL}
    float litAt(vec3 p){
      vec4 sc = shadowMat * vec4(p, 1.); sc.xyz /= sc.w;
      if (sc.x < 0. || sc.x > 1. || sc.y < 0. || sc.y > 1. || sc.z > 1.) return 1.;
      return step(sc.z - 0.002, unpackRGBAToDepth(texture2D(tShadow, sc.xy)));
    }
    const float B[16] = float[](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
    void main(){
      ivec2 ip = ivec2(mod(gl_FragCoord.xy, 4.));
      float bay = (B[ip.x + ip.y * 4] + 0.5) / 16.;
      float dz = texture2D(tDepth, vUv).r;
      vec4 wp4 = invPV * vec4(vUv * 2. - 1., dz * 2. - 1., 1.); vec3 wp = wp4.xyz / wp4.w;
      vec3 rd = wp - camPos; float L = min(length(rd), under > 0.5 ? 32. : 140.); rd = normalize(rd);
      float acc = 0.;
      const int N = 28; float st = L / float(N);
      if (under > 0.5) {
        // puits de lumière : la houle concentre la lumière en colonnes qui ondulent, inclinées comme le soleil réfracté
        vec3 sr = normalize(vec3(sunW.x * 0.75, sunW.y + 0.5, sunW.z * 0.75));
        for (int i = 0; i < N; i++) {
          vec3 q = camPos + rd * (float(i) + 0.5 + (bay - 0.5) * 0.25) * st;
          if (q.y > 0.) continue;
          vec2 s = q.xz + sr.xz / sr.y * q.y;          // remonte jusqu'à la surface le long du rayon de soleil
          float n1 = vn(s * 1.3 + vec2(uTime * 0.16, uTime * 0.07)), n2 = vn(s * 0.6 - vec2(uTime * 0.05, uTime * 0.09));
          float sh = pow(smoothstep(0.45, 0.95, n1 * 0.6 + n2 * 0.4), 2.) * (0.35 + 0.65 * smoothstep(0.3, 0.7, vn(s * 0.1 + 3.))) * 2.2;
          acc += litAt(q) * sh * exp(q.y * 0.05) * exp(-float(i) * st * 0.04);
        }
        acc *= st * 0.5;
      } else {
        float yHi = 14., yLo = -0.5;
        for (int i = 0; i < N; i++) {
          vec3 q = camPos + rd * (float(i) + bay) * st;
          if (q.y > yHi || q.y < yLo) continue;
          float dens = 0.006 + pow(vn(q.xz * 0.12 + vec2(q.y * 0.2, uTime * 0.05)), 3.) * 0.16;
          acc += litAt(q) * dens * smoothstep(yHi, yHi - 6., q.y);
        }
        acc *= st;
      }
      gl_FragColor = vec4(acc, 0., 0., 1.);
    }`,
});
const gradeMat = new THREE.ShaderMaterial({
  uniforms: {
    tCol: { value: null }, tDepth: { value: null }, tRays: { value: null }, res: { value: new THREE.Vector2() }, near: { value: 0.3 }, far: { value: 1400 },
    exposure: { value: 1 }, sat: { value: 1.08 }, outline: { value: 0.35 }, rays: { value: 1 }, rayCol: { value: new THREE.Color() }, tint: { value: new THREE.Color() },
    under: U.wfUnder, hyp: { value: 0 }, black: { value: 0 }, uTime: U.wfTime,
  },
  vertexShader: VS, depthTest: false, depthWrite: false,
  fragmentShader: /* glsl */`
    uniform sampler2D tCol, tDepth, tRays; uniform vec2 res; uniform float near, far, exposure, sat, outline, rays, under, hyp, black, uTime; uniform vec3 rayCol, tint;
    varying vec2 vUv;
    float lin(float d){ float z = d * 2. - 1.; return 2. * near * far / (far + near - z * (far - near)); }
    vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0., 1.); }
    vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - 0.055, step(0.0031308, c)); }
    const float B[16] = float[](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
    void main(){
      vec2 px = 1. / res;
      vec4 C0 = texture2D(tCol, vUv); vec3 c = C0.rgb; float isWater = C0.a;
      // contours : là où la profondeur saute (pas sur l'eau vue d'au-dessus)
      if (outline > 0.) {
        float d = lin(texture2D(tDepth, vUv).r), e = 0.;
        e = max(e, lin(texture2D(tDepth, vUv + vec2(px.x, 0.)).r) - d);
        e = max(e, lin(texture2D(tDepth, vUv - vec2(px.x, 0.)).r) - d);
        e = max(e, lin(texture2D(tDepth, vUv + vec2(0., px.y)).r) - d);
        e = max(e, lin(texture2D(tDepth, vUv - vec2(0., px.y)).r) - d);
        float edge = smoothstep(0.025, 0.08, e / d) * (1. - isWater * (1. - under)) * (under > 0.5 ? smoothstep(32., 10., d) : smoothstep(300., 60., d));
        c *= 1. - outline * edge * 0.55;
      }
      float rr = texture2D(tRays, vUv).r * 0.4 + (texture2D(tRays, vUv + px * vec2(3., 1.)).r + texture2D(tRays, vUv - px * vec2(3., 1.)).r + texture2D(tRays, vUv + px * vec2(-1., 3.)).r + texture2D(tRays, vUv - px * vec2(-1., 3.)).r) * 0.15;
      c += rayCol * rr * rays * (under > 0.5 ? 0.045 : 0.012);
      c = aces(c * exposure);
      c = toSRGB(c);
      // teinte : ombres froides, lumières de l'heure
      float l = dot(c, vec3(.299, .587, .114));
      c = mix(c, c * tint, smoothstep(0.35, 1., l) * 0.12);
      c += vec3(-0.01, 0.0, 0.025) * (1. - l) * (1. - l);
      if (under > 0.5) c = mix(c, c * c * (3. - 2. * c), 0.45);
      l = dot(c, vec3(.299, .587, .114)); c = mix(vec3(l), c, sat * (under > 0.5 ? 1.18 : 1.));
      // hypoxie : la vision se resserre et se désature
      vec2 q = vUv - 0.5; float r2 = dot(q, q);
      if (hyp > 0.) { float v = smoothstep(0.55 - hyp * 0.45, 0.1, r2 * (1. + hyp * 2.5)); c = mix(c, vec3(l) * 0.8, hyp * 0.6); c *= mix(1., v, hyp); c *= 1. - hyp * 0.25 * (0.5 + 0.5 * sin(uTime * 4.)); }
      c *= 1. - black;
      // vignette douce, dithering ordonné léger (texture « pixel » de Lisière)
      c *= 1. - r2 * 0.45;
      ivec2 ip = ivec2(mod(gl_FragCoord.xy, 4.)); float bay = (B[ip.x + ip.y * 4] + 0.5) / 16. - 0.5;
      c += bay / 96.; c = floor(c * 96. + 0.5) / 96.;
      gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
    }`,
});
const blurMat = new THREE.ShaderMaterial({
  uniforms: { t: { value: null }, dir: { value: new THREE.Vector2() }, res: { value: new THREE.Vector2() }, focus: { value: 0.5 }, band: { value: 0.2 }, maxR: { value: 4 } },
  vertexShader: VS, depthTest: false, depthWrite: false,
  fragmentShader: /* glsl */`
    uniform sampler2D t; uniform vec2 dir, res; uniform float focus, band, maxR; varying vec2 vUv;
    void main(){
      float k = smoothstep(band, band + 0.32, abs(vUv.y - focus)), r = k * k * maxR;
      if (r < 0.15) { gl_FragColor = texture2D(t, vUv); return; }
      vec3 s = vec3(0.); float w = 0.;
      for (int i = -6; i <= 6; i++) { float f = float(i) / 6., g = exp(-f * f * 2.); s += texture2D(t, vUv + dir * f * r / res).rgb * g; w += g; }
      gl_FragColor = vec4(s / w, 1.);
    }`,
});
const finalMat = new THREE.ShaderMaterial({
  uniforms: { t: { value: null }, res: { value: new THREE.Vector2() } }, vertexShader: VS, depthTest: false, depthWrite: false,
  fragmentShader: `uniform sampler2D t; uniform vec2 res; varying vec2 vUv;
    void main(){ vec2 uv = (floor(vUv * res) + 0.5) / res; gl_FragColor = vec4(texture2D(t, uv).rgb, 1.); }`,
});
const RTS = new Map();
function targets(w, h) {
  const k = w + 'x' + h; if (RTS.has(k)) return RTS.get(k);
  for (const v of RTS.values()) Object.values(v).forEach(r => r.dispose()); RTS.clear();
  const lin = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const T = {
    scene: new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, ...lin, depthTexture: new THREE.DepthTexture(w, h) }),
    water: new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, ...lin, depthBuffer: true }),
    a: new THREE.WebGLRenderTarget(w, h, { ...lin, depthBuffer: false }), b: new THREE.WebGLRenderTarget(w, h, { ...lin, depthBuffer: false }),
    r: new THREE.WebGLRenderTarget(Math.max(16, w >> 2), Math.max(16, h >> 2), { ...lin, type: THREE.HalfFloatType, depthBuffer: false }),
  };
  T.scene.depthTexture.type = THREE.FloatType;
  RTS.set(k, T); return T;
}
let frameN = 0, shadowPos = V(), hypNow = 0;
const _pv = new THREE.Matrix4(), _ipv = new THREE.Matrix4(), _fp = V();
function renderFrame() {
  frameN++;
  const W = innerWidth, H = innerHeight, sc = S.quality / S.pixel;
  const lw = Math.max(64, Math.round(W * sc)), lh = Math.max(64, Math.round(H * sc)), T = targets(lw, lh);
  camera.aspect = W / H; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  // ombres : une image sur deux, ou quand le soleil a bougé
  if (frameN % 2 === 0 || shadowPos.distanceToSquared(sun.position) > 0.5) { renderer.shadowMap.needsUpdate = true; shadowPos.copy(sun.position); }
  renderer.setRenderTarget(T.scene); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, camera);
  // eau
  renderer.setRenderTarget(T.water);
  copyMat.uniforms.tCol.value = T.scene.texture; copyMat.uniforms.tDepth.value = T.scene.depthTexture;
  quad.material = copyMat; renderer.render(postScene, postCam);
  _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); _ipv.copy(_pv).invert();
  const Wu = waterU; Wu.tScene.value = T.scene.texture; Wu.tDepth.value = T.scene.depthTexture; Wu.uRes.value.set(lw, lh);
  Wu.uNear.value = camera.near; Wu.uFar.value = camera.far; Wu.uVP.value.copy(_pv); Wu.uInvVP.value.copy(_ipv);
  updateSnow(Math.min(lw / 900, 1.6)); renderer.render(waterScene, camera);
  // rayons
  const Ru = raysMat.uniforms;
  if (S.rays > 0 && sun.shadow.map) {
    Ru.tDepth.value = T.scene.depthTexture; Ru.tShadow.value = sun.shadow.map.texture; Ru.invPV.value.copy(_ipv); Ru.camPos.value.copy(camera.position);
    Ru.shadowMat.value.copy(sun.shadow.matrix);
    quad.material = raysMat; renderer.setRenderTarget(T.r); renderer.render(postScene, postCam);
  }
  // étalonnage
  const Gu = gradeMat.uniforms;
  Gu.tCol.value = T.water.texture; Gu.tDepth.value = T.scene.depthTexture; Gu.tRays.value = T.r.texture; Gu.res.value.set(lw, lh);
  Gu.near.value = camera.near; Gu.far.value = camera.far; Gu.outline.value = S.outline; Gu.sat.value = S.sat; Gu.rays.value = S.rays * (S.rays > 0 ? 1 : 0);
  Gu.exposure.value = LIGHT.exp * (U.wfUnder.value > 0.5 ? 0.95 + Math.min(-camera.position.y, 30) * 0.045 : 1);   // l'œil s'habitue Gu.tint.value.copy(LIGHT.tint);
  Gu.rayCol.value.copy(U.wfUnder.value > 0.5 ? _lc.set('#bfefff') : sun.color).multiplyScalar(sun.intensity * (1 - LIGHT.night * 0.85));
  const hT = P.mode === 'dive' ? clamp((0.25 - P.o2) / 0.25) : P.mode === 'black' ? 1 : 0; hypNow += (hT - hypNow) * 0.05;
  Gu.hyp.value = hypNow; Gu.black.value = P.mode === 'black' ? smooth(0.2, 1.4, P.black) : P.wake > 0 ? smooth(0, 2.2, P.wake) : 0;   // noir, puis réveil
  quad.material = gradeMat; renderer.setRenderTarget(T.a); renderer.render(postScene, postCam);
  let src = T.a, dst = T.b; const swap = () => { const x = src; src = dst; dst = x; };
  if (S.tilt > 0.02) {
    _fp.copy(camTarget).project(camera);
    const B = blurMat.uniforms; B.res.value.set(lw, lh); B.maxR.value = 4.5 * S.tilt * sc * (U.wfUnder.value > 0.5 ? 0.6 : 1); B.band.value = 0.12 / Math.max(0.4, S.tilt); B.focus.value = clamp(_fp.y * 0.5 + 0.5, 0.2, 0.8);
    quad.material = blurMat;
    B.t.value = src.texture; B.dir.value.set(1, 0); renderer.setRenderTarget(dst); renderer.render(postScene, postCam); swap();
    B.t.value = src.texture; B.dir.value.set(0, 1); renderer.setRenderTarget(dst); renderer.render(postScene, postCam); swap();
  }
  finalMat.uniforms.t.value = src.texture; finalMat.uniforms.res.value.set(lw, lh);
  quad.material = finalMat; renderer.setRenderTarget(null); renderer.render(postScene, postCam);
}

// ──── 13-interface.js
// ════════════════════════════════════════════════════════════════════
//  Interface : panneau de réglages, carte (petite et grande), ordinateur d'apnée, compas du voilier,
//  invite d'action, messages, commandes tactiles.
// ════════════════════════════════════════════════════════════════════
// ── cartes : peintes à partir du relief (île de départ + monde généré), par bandes de lignes à chaque image
const MAPS = { mini: null, big: null };
const _mc = new THREE.Color(), MC = { deep: C('#1d4f7a'), mid: C('#2f86b0'), shal: C('#6fd0d6'), sand: C('#efe0bc'), green: C('#8e9a5a'), hill: C('#c9bf9c'), rock: C('#dcd6c8') };
function startMapJob(kind, cx, cz, half, N) {
  const cv = document.createElement('canvas'); cv.width = cv.height = N;
  MAPS[kind + 'Next'] = { cv, g: cv.getContext('2d'), img: cv.getContext('2d').createImageData(N, N), cx, cz, half, N, row: 0, prev: new Float32Array(N + 1), cur: new Float32Array(N + 1),
    H: new Float32Array(N * N), chart: MAPCFG.chart, snd: [], peaks: [] };
}
// ── carte marine (style SHOM) : terre chamois et courbes de niveau, mer par teintes de profondeur, isobathes, sondes
const MAPCFG = { chart: (() => { try { return localStorage.getItem('escale.carte') === 'marine'; } catch (e) { return false; } })() };
const CH_C = { land: C('#f2e3b6'), sea5: C('#9fd0ea'), sea10: C('#c4e3f3'), sea20: C('#e3f1f9'), sea: C('#fbfdfe'), dry: C('#cfd9a8') };
const ISO = [-2, -5, -10, -20, -30, -50];
function chartColor(h) {
  if (h >= 0) return _mc.copy(CH_C.land).multiplyScalar(1 - smooth(0, 120, h) * 0.12);
  const d = -h; return _mc.copy(d < 1 ? CH_C.dry : d < 5 ? CH_C.sea5 : d < 10 ? CH_C.sea10 : d < 20 ? CH_C.sea20 : CH_C.sea);
}
function finishChart(J) {
  const N = J.N, H0 = J.H, D = J.img.data, st = J.half * 2 / N;
  // lignes tracées sur un relief lissé (pas de dentelle due au grain du fond) ; le trait de côte reste exact
  let H = H0;
  for (let pass = 0; pass < 2; pass++) {
    const O = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let s = 0, n = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < N && y < N) { s += H[y * N + x]; n++; } } O[j * N + i] = s / n; }
    H = O;
  }
  const put = (k, r, g, b) => { D[k] = r; D[k + 1] = g; D[k + 2] = b; };
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const k = j * N + i, h = H[k], hr = H[k + 1], hd = H[k + N], px = k * 4;
    const cross = L => (h - L) * (hr - L) < 0 || (h - L) * (hd - L) < 0;
    if ((H0[k] * H0[k + 1] < 0) || (H0[k] * H0[k + N] < 0)) { put(px, 70, 62, 48); continue; }                                   // trait de côte
    if (h < 0) { for (const L of ISO) if (cross(L)) { put(px, 74, 128, 178); break; } }   // isobathes
    else for (let L = 10; L < 400; L += 10) if (cross(L)) { const m = L % 50 === 0; put(px, m ? 150 : 185, m ? 108 : 140, m ? 62 : 95); break; }   // courbes de niveau
  }
  // sondes : une grille irrégulière de profondeurs ; sommets : points cotés
  const g = Math.max(8, Math.round(N / (J.half > 600 ? 30 : 13)));
  for (let j = g / 2; j < N; j += g) for (let i = g / 2; i < N; i += g) {
    const hh = (a, b) => H0[Math.min(N - 1, Math.max(0, b | 0)) * N + Math.min(N - 1, Math.max(0, a | 0))];
    const jx = i + (wHashJ(i, j) - 0.5) * g * 0.6, jz = j + (wHashJ(j, i) - 0.5) * g * 0.6, h = hh(jx, jz);
    const x = J.cx - J.half + (jx + 0.5) * st, z = J.cz - J.half + (jz + 0.5) * st;
    if (h < -0.6) J.snd.push({ x, z, d: -h });
    else if (h > 4) { let top = true; for (let a = -2; a <= 2 && top; a++) for (let b = -2; b <= 2; b++) if (hh(jx + a * g / 4, jz + b * g / 4) > h + 0.01) { top = false; break; } if (top) J.peaks.push({ x, z, h }); }
  }
  J.g.putImageData(J.img, 0, 0);
}
const wHashJ = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
function stepMapJob(kind, budget) {
  const J = MAPS[kind + 'Next']; if (!J) return;
  const t0 = performance.now(), D = J.img.data, st = J.half * 2 / J.N, o = {};
  while (J.row < J.N && performance.now() - t0 < budget) {
    const j = J.row, z = J.cz - J.half + (j + 0.5) * st;
    for (let i = 0; i <= J.N; i++) J.cur[i] = worldH(J.cx - J.half + (i + 0.5) * st, z);
    for (let i = 0; i < J.N; i++) {
      const h = J.cur[i], k = (j * J.N + i) * 4; J.H[j * J.N + i] = h;
      if (J.chart) chartColor(h);
      else if (h < 0) _mc.copy(MC.shal).lerp(MC.mid, smooth(0, 8, -h)).lerp(MC.deep, smooth(8, 45, -h));
      else {
        const gx = (J.cur[i + 1] - h) / st, gz = j ? (h - J.prev[i]) / st : 0, sh = clamp(0.8 - gx * 0.9 - gz * 0.6, 0.4, 1.3);
        _mc.copy(MC.sand).lerp(MC.green, smooth(0.8, 3, h)).lerp(MC.hill, smooth(15, 50, h)).lerp(MC.rock, smooth(0.5, 1.2, Math.hypot(gx, gz))).multiplyScalar(sh);
      }
      _mc.getRGB(o, THREE.SRGBColorSpace); D[k] = o.r * 255; D[k + 1] = o.g * 255; D[k + 2] = o.b * 255; D[k + 3] = 255;
    }
    J.prev.set(J.cur); J.row++;
  }
  if (kind === 'big' || J.row >= J.N) J.g.putImageData(J.img, 0, 0);
  if (J.row >= J.N) { if (J.chart) finishChart(J); MAPS[kind] = J; MAPS[kind + 'Next'] = null; }
}
// à chaque image : la petite carte se repeint quand on s'éloigne de son centre ; la grande quand on l'ouvre
function updateMaps() {
  const m = MAPS.mini;
  if (!MAPS.miniNext && (!m || Math.hypot(P.x - m.cx, P.z - m.cz) > 70)) startMapJob('mini', Math.round(P.x), Math.round(P.z), 320, 220);
  stepMapJob('mini', 2.5);
  if ($('bigmap').classList.contains('on')) stepMapJob('big', 22);
}
function drawMap(cv, big) {
  const M = big ? (MAPS.big || MAPS.bigNext) : MAPS.mini; if (!M) return;
  const g = cv.getContext('2d'), S = cv.width;
  g.clearRect(0, 0, S, S); g.save();
  g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, TAU); g.clip();
  g.fillStyle = M.chart ? '#fbfdfe' : '#1d4f7a'; g.fillRect(0, 0, S, S);
  // vue : petite carte = 160 m autour du joueur ; grande = toute l'image
  const vh = big ? M.half : 160, vx = big ? M.cx : P.x, vz = big ? M.cz : P.z;
  const w2m = (x, z) => [((x - vx) / vh * 0.5 + 0.5) * S, ((z - vz) / vh * 0.5 + 0.5) * S];
  const [ox, oz] = w2m(M.cx - M.half, M.cz - M.half), [ex] = w2m(M.cx + M.half, M.cz + M.half);
  g.imageSmoothingEnabled = true; g.drawImage(M.cv, ox, oz, ex - ox, ex - ox);
  if (M.chart) {
    // sondes (en mètres, décimale en indice sous 20 m) et sommets cotés, dessinés nets à la taille de l'écran
    const fs = big ? S * 0.0125 : S * 0.042;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const o of M.snd) {
      const [mx, mz] = w2m(o.x, o.z); if (mx < -20 || mz < -20 || mx > S + 20 || mz > S + 20) continue;
      const n = Math.floor(o.d), dec = Math.floor((o.d - n) * 10);
      g.fillStyle = o.d < 5 ? 'rgba(20,40,70,.9)' : 'rgba(40,60,90,.72)'; g.font = `italic 500 ${fs}px Georgia, 'Times New Roman', serif`;
      g.fillText(String(n), mx, mz);
      if (o.d < 20) { const w = g.measureText(String(n)).width; g.font = `italic 500 ${fs * 0.68}px Georgia, serif`; g.fillText(String(dec), mx + w * 0.5 + fs * 0.25, mz + fs * 0.3); }
    }
    g.font = `500 ${fs * 0.95}px Georgia, serif`; g.fillStyle = 'rgba(110,72,36,.9)';
    for (const o of M.peaks) { const [mx, mz] = w2m(o.x, o.z); g.beginPath(); g.arc(mx, mz, fs * 0.16, 0, TAU); g.fill(); g.fillText(String(Math.round(o.h)), mx, mz - fs * 0.75); }
    if (big) {   // échelle
      const m = 500, w = m / vh * 0.5 * S, x0 = S / 2 - w / 2, y0 = S * 0.9;
      g.fillStyle = 'rgba(30,40,60,.85)'; g.fillRect(x0, y0, w, S * 0.004); g.fillRect(x0, y0 - S * 0.008, S * 0.003, S * 0.012); g.fillRect(x0 + w, y0 - S * 0.008, S * 0.003, S * 0.012);
      g.font = `500 ${S * 0.014}px Georgia, serif`; g.fillText('500 m', S / 2, y0 - S * 0.014);
    }
  }
  if (big) {
    g.font = `600 ${S * 0.018}px ui-rounded, system-ui`; g.textAlign = 'center';
    g.fillStyle = 'rgba(40,40,60,.75)';
    for (const [n, x, z] of [['Crique', SITE.beach.x, SITE.beach.z + 14], ['Chapelle', SITE.chapel.x, SITE.chapel.z - 10], ['Phare', SITE.lighthouse.x, SITE.lighthouse.z - 14]]) { const [mx, mz] = w2m(x, z); g.fillText(n, mx, mz); }
    g.fillStyle = M.chart ? 'rgba(30,60,110,.85)' : 'rgba(255,255,255,.8)';
    for (const [n, x, z] of [['Épave', SITE.wreck.x, SITE.wreck.z + 14], ['Arche', SITE.arch.x, SITE.arch.z + 14]]) { const [mx, mz] = w2m(x, z); g.fillText(n, mx, mz); }
  }
  { const [bx, bz] = w2m(BOAT.x, BOAT.z); g.save(); g.translate(bx, bz); g.rotate(-BOAT.yaw); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -S * 0.022); g.lineTo(S * 0.009, S * 0.012); g.lineTo(-S * 0.009, S * 0.012); g.closePath(); g.fill(); g.restore(); }
  const [px, pz] = w2m(P.x, P.z);
  g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = S * 0.006; g.beginPath(); g.moveTo(px, pz); g.lineTo(px - Math.sin(camYaw) * S * 0.07, pz - Math.cos(camYaw) * S * 0.07); g.stroke();
  g.fillStyle = '#e8463a'; g.beginPath(); g.arc(px, pz, S * (big ? 0.012 : 0.03), 0, TAU); g.fill();
  g.restore();
}
function toggleBigMap() { $('bigmap').classList.toggle('on'); if ($('bigmap').classList.contains('on')) { MAPS.big = null; startMapJob('big', Math.round(P.x), Math.round(P.z), 1400, 420); $('seedLbl').textContent = 'Graine ' + SEED; } }
function closeBigMap() { $('bigmap').classList.remove('on'); }
let toastT = null;
function toast(msg, sec = 4) { const el = $('toast'); el.textContent = msg; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), sec * 1000); }
const fmtT = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function showDiveSummary(d) { if (!d || d.t < 2) return; toast(`Plongée : −${d.max.toFixed(1).replace('.', ',')} m · ${fmtT(d.t)}`, 5); }
function setupUI() {
  const bind = (id, get, set, fmt) => { const el = $(id), out = $(id + 'v'); el.value = get(); const upd = () => { set(+el.value); if (out) out.textContent = fmt(+el.value); }; el.addEventListener('input', upd); upd(); };
  bind('sHour', () => TIME.h, v => TIME.h = v, v => `${Math.floor(v)}h${String(Math.floor((v % 1) * 60)).padStart(2, '0')}`);
  $('sRun').checked = TIME.run; $('sRun').addEventListener('change', e => TIME.run = e.target.checked);
  bind('sSea', () => SEA.level, v => { SEA.level = v; syncWaveUniforms(); }, v => ['calme', 'belle', 'peu agitée', 'agitée'][Math.min(3, Math.floor(v / 0.55))]);
  bind('sWind', () => WIND.base, v => WIND.base = v, v => `${Math.round(v * 1.94)} nds`);
  bind('sBreath', () => BREATH.k, v => BREATH.k = v, v => v < 0.85 ? 'débutant' : v < 1.4 ? 'confirmé' : 'apnéiste');
  bind('sPixel', () => S.pixel, v => S.pixel = v, v => v + ' px');
  bind('sTilt', () => S.tilt, v => S.tilt = v, v => Math.round(v * 100) + ' %');
  bind('sRays', () => S.rays, v => S.rays = v, v => Math.round(v * 100) + ' %');
  $('sChart').value = MAPCFG.chart ? 'marine' : 'relief';
  $('sChart').addEventListener('change', e => { MAPCFG.chart = e.target.value === 'marine'; try { localStorage.setItem('escale.carte', e.target.value); } catch (er) {} MAPS.mini = null; MAPS.miniNext = null; if ($('bigmap').classList.contains('on')) { MAPS.big = null; startMapJob('big', Math.round(P.x), Math.round(P.z), 1400, 420); } });
  bind('sVol', () => audio.vol, v => audio.setVol(v), v => Math.round(v * 100) + ' %');
  // graine du monde : on recharge la page avec ?graine=…
  $('sSeed').value = SEED;
  const go = v => { const u = new URL(location.href); u.searchParams.set('graine', v); location.href = u.toString(); };
  $('sSeed').addEventListener('change', e => { const v = parseInt(e.target.value, 10); if (Number.isFinite(v)) go(v); });
  $('bNew').addEventListener('click', () => go(Math.floor(Math.random() * 99999)));
  $('title').addEventListener('click', () => { $('ui').classList.toggle('closed'); $('ui').classList.toggle('opened'); });
  $('minimap').addEventListener('click', toggleBigMap);
  $('bigcv').addEventListener('dblclick', e => {
    const M = MAPS.big; if (!M) return;
    const r = e.target.getBoundingClientRect(), x = M.cx + ((e.clientX - r.left) / r.width - 0.5) * 2 * M.half, z = M.cz + ((e.clientY - r.top) / r.height - 0.5) * 2 * M.half;
    teleport(x, z); closeBigMap(); placeCamera(0, true);
  });
  $('bigmap').addEventListener('click', e => { if (e.target.id === 'bigmap') closeBigMap(); });
  $('act').addEventListener('click', () => { audio.start(); action(); });
  // joystick + boutons tactiles
  const pad = $('joy'), knob = $('knob');
  if (matchMedia('(pointer:coarse)').matches) document.body.classList.add('touch');
  const setK = (e) => {
    const r = pad.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, R0 = r.width / 2;
    let dx = (e.clientX - cx) / R0, dy = (e.clientY - cy) / R0; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
    joy.x = dx; joy.y = dy; knob.style.transform = `translate(${dx * R0 * 0.55}px, ${dy * R0 * 0.55}px)`;
  };
  pad.addEventListener('pointerdown', e => { e.preventDefault(); audio.start(); pad.setPointerCapture(e.pointerId); joy.id = e.pointerId; moveTo = null; setK(e); });
  pad.addEventListener('pointermove', e => { if (e.pointerId === joy.id) setK(e); });
  const end = e => { if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; knob.style.transform = ''; };
  pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
  for (const [id, k] of [['bDown', 'down'], ['bUp', 'up']]) {
    const b = $(id);
    b.addEventListener('pointerdown', e => { e.preventDefault(); audio.start(); b.setPointerCapture(e.pointerId); touchBtn[k] = true; });
    const off = () => { touchBtn[k] = false; }; b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off);
  }
}
const HINTS = {
  walk: 'Flèches : marcher · Maj : courir · clic : aller · glisser : tourner · Z/S incliner · molette : zoom · M : carte',
  swim: 'Flèches : nager · Maj : plus vite · Espace : canard (plonger) · Entrée près du bateau : monter à bord',
  dive: 'Flèches : palmer · Espace : descendre · Maj : remonter · on flotte jusqu’à ~12 m, on coule au-delà',
  boat: '← → : barre · ↑ border · ↓ choquer · C : écoute auto/main · Entrée : mouiller ou accoster',
  black: '…',
};
let lastMode = '';
function updateHUD(dt) {
  const m = P.mode;
  if (m !== lastMode) { lastMode = m; $('hint').textContent = HINTS[m] || ''; document.body.dataset.mode = m; }
  const a = actionLabel(); const act = $('act');
  if (a) { act.style.display = 'block'; act.innerHTML = `<kbd>Entrée</kbd> ${a}`; } else act.style.display = 'none';
  // ordinateur d'apnée
  if (m === 'swim' || m === 'dive' || m === 'black') {
    const depth = Math.max(0, -P.y), o2 = clamp(P.o2);
    $('dDepth').textContent = (m === 'dive' ? depth : 0).toFixed(1).replace('.', ',');
    $('dTime').textContent = P.dive ? fmtT(P.dive.t) : P.last ? fmtT(P.last.t) : '0:00';
    $('dMax').textContent = 'max ' + (P.dive ? P.dive.max : P.last ? P.last.max : 0).toFixed(1).replace('.', ',') + ' m';
    const circ = 2 * Math.PI * 26; $('o2ring').style.strokeDasharray = `${circ * o2} ${circ}`;
    $('o2ring').style.stroke = o2 < 0.25 ? '#ff6a4f' : o2 < 0.5 ? '#ffc65a' : '#7fe3e8';
    // flottabilité indiquée
    const b = buoyancyN(depth); $('dBuoy').textContent = m !== 'dive' ? 'surface' : Math.abs(b) < 4 ? 'neutre' : b > 0 ? '↑ flotte' : '↓ coule';
  }
  // compas du voilier
  if (m === 'boat') {
    const kn = Math.abs(BOAT.speed) * 1.944; $('bSpeed').textContent = kn.toFixed(1).replace('.', ',');
    // vent apparent relatif à l'étrave : flèche qui montre d'où il vient
    $('windArrow').style.transform = `rotate(${(-BOAT.awa) * 180 / Math.PI}deg)`;
    $('bWind').textContent = `${Math.round(BOAT.aws * 1.944)} nds`;
    const ab = Math.abs(BOAT.awa) * 180 / Math.PI;
    $('bPoint').textContent = BOAT.luff > 0.5 && ab < 45 ? 'face au vent' : ab < 60 ? 'au près' : ab < 110 ? 'travers' : ab < 150 ? 'largue' : 'vent arrière';
    $('bSheet').style.width = `${clamp(BOAT.sheet / 1.35) * 100}%`; $('bAuto').textContent = WIND.auto ? 'auto' : 'main';
    $('bLuff').style.opacity = BOAT.luff > 0.4 ? 1 : 0;
  }
}

// ──── 14-son.js
// ════════════════════════════════════════════════════════════════════
//  Son (Web Audio, tout synthétisé) : ressac, vent et voile qui faseye, cigales l'après-midi, goélands ;
//  sous l'eau tout s'étouffe (passe-bas), bulles, souffle à la remontée, cœur qui bat en hypoxie.
// ════════════════════════════════════════════════════════════════════
const audio = (() => {
  let ctx = null, master, lp, surf, surfG, wind, windG, cic, cicG, cicLfo, under, underG, ok = false, hbT = 0, gullT = 6;
  const A = { vol: 0.6, start, setVol, update, splash, breath, blackout, bubble };
  function noiseBuf(kind) {
    const n = ctx.sampleRate * 3, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); let last = 0, p0 = 0, p1 = 0, p2 = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
      else if (kind === 'pink') { p0 = 0.997 * p0 + w * 0.029591; p1 = 0.985 * p1 + w * 0.032534; p2 = 0.95 * p2 + w * 0.048056; d[i] = (p0 + p1 + p2 + w * 0.05) * 0.9; }
      else d[i] = w;
    }
    return b;
  }
  const loop = (buf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };
  function start() {
    if (ok) { if (ctx.state === 'suspended') ctx.resume(); return; }
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    ok = true;
    master = ctx.createGain(); master.gain.value = A.vol; lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 18000;
    lp.connect(master); master.connect(ctx.destination);
    const brown = noiseBuf('brown'), pink = noiseBuf('pink'), white = noiseBuf('white');
    // ressac
    surf = loop(brown); const sf = ctx.createBiquadFilter(); sf.type = 'lowpass'; sf.frequency.value = 900; surfG = ctx.createGain(); surfG.gain.value = 0;
    surf.connect(sf).connect(surfG).connect(lp);
    // vent
    wind = loop(pink); const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 700; wf.Q.value = 0.6; windG = ctx.createGain(); windG.gain.value = 0;
    wind.connect(wf).connect(windG).connect(lp); A.wf = wf;
    // cigales : bruit filtré haut, modulé en amplitude à ~50 Hz
    cic = loop(white); const cf = ctx.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = 5200; cf.Q.value = 3;
    const am = ctx.createGain(); am.gain.value = 0; cicLfo = ctx.createOscillator(); cicLfo.frequency.value = 48; const lfoG = ctx.createGain(); lfoG.gain.value = 1; cicLfo.connect(lfoG).connect(am.gain); cicLfo.start();
    cicG = ctx.createGain(); cicG.gain.value = 0; cic.connect(cf).connect(am).connect(cicG).connect(lp);
    // sous l'eau : grondement sourd
    under = loop(brown); const uf = ctx.createBiquadFilter(); uf.type = 'lowpass'; uf.frequency.value = 160; underG = ctx.createGain(); underG.gain.value = 0;
    under.connect(uf).connect(underG).connect(master);
  }
  function setVol(v) { A.vol = v; if (ok) master.gain.value = v; }
  const env = (g, a, d, peak, t0 = ctx.currentTime) => { g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(peak, t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d); };
  function blip(f0, f1, dur, vol, type = 'sine', dest = lp) {
    if (!ok) return; const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, ctx.currentTime); o.frequency.exponentialRampToValueAtTime(f1, ctx.currentTime + dur);
    o.connect(g).connect(dest); env(g, 0.01, dur, vol); o.start(); o.stop(ctx.currentTime + dur + 0.05);
  }
  function noiseHit(freq, q, dur, vol, dest = lp) {
    if (!ok) return; const s = ctx.createBufferSource(); s.buffer = noiseBuf('white'); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; const g = ctx.createGain();
    s.connect(f).connect(g).connect(dest); env(g, 0.02, dur, vol); s.start(); s.stop(ctx.currentTime + dur + 0.1);
  }
  function splash(k = 1) { noiseHit(900, 0.7, 0.6 * k, 0.5 * k); for (let i = 0; i < 4; i++) setTimeout(() => bubble(), 60 + i * 70); }
  function bubble() { blip(R(300, 600), R(900, 1600), R(0.05, 0.12), 0.08); }
  function breath() { noiseHit(1400, 0.5, 0.9, 0.35); setTimeout(() => noiseHit(700, 0.6, 1.4, 0.25), 900); }
  function blackout() { blip(220, 60, 2.2, 0.3, 'sine', master); }
  function update(dt) {
    if (!ok) return;
    const t = ctx.currentTime, k = 1 - Math.exp(-dt * 3);
    const underW = U.wfUnder.value > 0.5, sd = shoreDist(camTarget.x, camTarget.z), onLand = terrainH(P.x, P.z) > 0.5 && P.mode === 'walk';
    lp.frequency.value += ((underW ? 520 : 18000) - lp.frequency.value) * k;
    const surfV = (underW ? 0.25 : 0.55) * (0.35 + 0.65 * smooth(70, 0, sd)) * (0.7 + 0.3 * SEA.level) * (0.75 + 0.25 * Math.sin(t * 0.9) * Math.sin(t * 0.37));
    surfG.gain.value += (surfV - surfG.gain.value) * k;
    const wv = underW ? 0 : (0.04 + WIND.s * 0.018) * (P.mode === 'boat' ? 1.6 : 0.8) * (1 + (P.mode === 'boat' ? BOAT.luff * Math.max(0, Math.sin(t * 38)) * 1.5 : 0));
    windG.gain.value += (wv - windG.gain.value) * k; A.wf.frequency.value = 500 + WIND.s * 60;
    // cigales : en journée chaude, à terre, près des pins
    const day = smooth(8, 25, LIGHT.elev), cv = underW ? 0 : day * (onLand ? 0.05 : 0.012) * (0.6 + 0.4 * Math.sin(t * 0.13));
    cicG.gain.value += (cv - cicG.gain.value) * k;
    underG.gain.value += ((underW ? 0.5 : 0) - underG.gain.value) * k;
    // goélands
    if (!underW && (gullT -= dt) < 0) { gullT = R(8, 22); const f = R(1100, 1500); blip(f, f * 0.7, 0.25, 0.05, 'triangle'); setTimeout(() => blip(f * 1.05, f * 0.6, 0.35, 0.045, 'triangle'), 300); }
    // cœur en hypoxie
    if (P.mode === 'dive' && P.o2 < 0.3) { hbT -= dt; if (hbT < 0) { hbT = 0.55 + P.o2 * 2; blip(70, 40, 0.18, 0.4, 'sine', master); setTimeout(() => blip(60, 35, 0.15, 0.3, 'sine', master), 180); } }
    if (P.mode === 'dive' && Math.random() < dt * 0.8) bubble();
  }
  return A;
})();

// ──── 15-boucle.js
// ════════════════════════════════════════════════════════════════════
//  Génération puis boucle
// ════════════════════════════════════════════════════════════════════
const clock = new THREE.Clock();
let ready = false, mapT = 0, fpsT = 0, fpsN = 0;
const step = (msg) => new Promise(r => { $('loadmsg').textContent = msg; setTimeout(r, 16); });
async function generate() {
  const t0 = performance.now();
  await step('le relief de l’île…'); generateWorld();
  await step('les fonds…'); buildWater();
  await step('les rochers et les maisons…'); buildRocks(); buildHouse(); buildJetty(); buildChapel(); buildLighthouse(); buildArch(); buildAmphoras(); buildBuoys();
  await step('les pins et la posidonie…'); buildVegetation(); buildCliffs();
  await step('les poissons…'); buildFauna(); buildBoat(); buildWreck(); flushBatches();
  // départ : sur la plage de la crique, le bateau au ponton
  const b = SITE.beach; teleport(b.x + (SITE.jetty.a.x - b.x) * 0.5, b.z + (SITE.jetty.a.z - b.z) * 0.5);
  await step('le monde autour…'); updateChunks(P.x, P.z, 1e9, 3);
  P.yaw = Math.atan2(-(COVE.x - P.x), -(COVE.z - P.z));
  camYawT = camYaw = P.yaw + Math.PI - 0.5;
  updateLight(0); placeCamera(0, true);
  setupUI(); resize();
  console.log(`Escale : ${Math.round(performance.now() - t0)} ms`);
  $('loading').classList.add('gone'); ready = true;
  setTimeout(() => toast('Bienvenue dans la crique. Le voilier attend au bout du ponton.', 6), 800);
}
function resize() { renderer.setSize(innerWidth, innerHeight, false); }
addEventListener('resize', resize);
function frame() {
  requestAnimationFrame(frame);
  if (!ready) return;
  try {
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    U.wfTime.value = t; waterU.uTime.value = t;
    updateWind(dt, t); updateCamKeys(dt); updatePlayer(dt);
    updateLight(dt); placeCamera(dt);
    updateFauna(dt, t, P.mode === 'dive' ? diver.root.position : null); updateGulls(dt, t); updateBuoys(t);
    updateHUD(dt); audio.update(dt);
    updateMaps();
    if ((mapT -= dt) <= 0) { mapT = 0.2; drawMap($('minimap'), false); if ($('bigmap').classList.contains('on')) drawMap($('bigcv'), true); }
    updateChunks(camTarget.x, camTarget.z, 4);
    if (winDirty) { tWorld.needsUpdate = true; winDirty = false; }
    renderFrame();
    // qualité adaptative : si on rame, on grossit un peu les pixels
    fpsT += dt; fpsN++;
    if (fpsT > 3) { const fps = fpsN / fpsT; fpsT = 0; fpsN = 0; if (fps < 28 && S.quality > 0.6) S.quality -= 0.1; else if (fps > 55 && S.quality < 1) S.quality = Math.min(1, S.quality + 0.05); }
  } catch (e) { console.error(e); }
}
setTimeout(() => generate().catch(e => { $('loadmsg').textContent = 'Erreur : ' + e.message; console.error(e); }), 30);
frame();
window.escale = { P, BOAT, WIND, SEA, TIME, S, SITE, teleport, cam(y, p, d) { if (y !== undefined) camYawT = y; if (p !== undefined) camPitchT = p; if (d !== undefined) camDistT = d; }, board: boardBoat, dive: startDive, dbg: () => ({ pinnacleAt, CHUNKS, winHas, NEAR, cellIslands, procSample, CI, groundScore, terrainH, deckAt, collides, bFwd, bRight, waterMesh, scene, waterScene, groundU, waterU, sun, hemi, camera, LIGHT, U }) };
