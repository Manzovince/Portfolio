// ──── 00-base.js
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// ════════════════════════════════════════════════════════════════════
//  Escale : une île méditerranéenne, la mer autour, les fonds dessous.
//  Base : bruit, aléatoire, petites aides, et le brouillard « eau / air » commun à tous les matériaux.
// ════════════════════════════════════════════════════════════════════
// ⟦ouvrier
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let rnd = mulberry32(1937);
// ouvrier⟧
const ASSETS = document.body.dataset.mode === 'assets';
const ADMIN = new URLSearchParams(location.search).has('admin');   // panneau de réglages / debug : seulement avec ?admin dans l'adresse   // page assets.html : même moteur, galerie au lieu du jeu
const R = (a = 0, b = 1) => a + (b - a) * rnd();
const RI = (a, b) => Math.floor(R(a, b + 1));
const pick = arr => arr[Math.floor(rnd() * arr.length)];
// ⟦ouvrier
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
// ouvrier⟧
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const $ = id => document.getElementById(id);
// ⟦ouvrier
const TAU = Math.PI * 2;
const segDist = (px, pz, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = clamp(((px - ax) * dx + (pz - az) * dz) / l2);
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
};
seedNoise(11);
// ouvrier⟧

// ── Uniforms partagés par tous les matériaux (temps, soleil, état sous l'eau)
const U = {
  wfTime: { value: 0 }, wfSun: { value: new THREE.Vector3(0.4, 0.7, 0.3) }, wfSunCol: { value: new THREE.Color(1, 1, 1) },
  wfWindK: { value: 1 }, wfUnder: { value: 0 }, wfDeep: { value: new THREE.Color(0.02, 0.15, 0.25) }, wfWind: { value: new THREE.Vector2(1, 0) },
  wfDry: { value: 0 }, wfCloud: { value: new THREE.Vector4(0, 0, 0.1, 0) },   // ombres des nuages au sol : décalage (vent), couverture, force
  wfLake: { value: new THREE.Vector4(0, 0, 0, 0) }, wfLakeR: { value: new Float32Array(72) }, wfCamLvl: { value: 0 },   // lac proche de la caméra (x, z, rayon, niveau) ; niveau de l'eau où est la caméra   // page assets : fonds marins vus « à sec » (ni absorption ni diffusion)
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
  uniform vec4 wfCloud;
  float cldH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float cldN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(cldH(i), cldH(i + vec2(1., 0.)), f.x), mix(cldH(i + vec2(0., 1.)), cldH(i + vec2(1., 1.)), f.x), f.y); }
  uniform float wfTime, wfUnder, wfDry, wfCamLvl; uniform vec4 wfLake; uniform float wfLakeR[72];
  // niveau de l'eau en p : celui du lac proche (contour lobé, 72 rayons) ou la mer
  float lakeLvl(vec2 p){ if (wfLake.z <= 0.) return 0.; vec2 d = p - wfLake.xy; float dist = length(d); if (dist > wfLake.z) return 0.;
    float f = (atan(d.y, d.x) / 6.2831853 + 1.) * 72.; int i0 = int(floor(f)) % 72, i1 = (i0 + 1) % 72;
    return dist < mix(wfLakeR[i0], wfLakeR[i1], fract(f)) ? wfLake.w : 0.; } uniform vec3 wfSun, wfSunCol, wfDeep;
  ${WATER_GLSL}
#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
{
  vec3 col = gl_FragColor.rgb;
  float wy = vFogWP.y - lakeLvl(vFogWP.xz);   // hauteur par rapport à l'eau (lac ou mer)
  if (wy < 0.15 && wfDry < 0.5) {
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
  if (wfDry > 0.5) {}
  else if (wfUnder > 0.5) {
    float Lw = L;
    float cy = cameraPosition.y - wfCamLvl;
    if (wy > 0.) Lw = L * clamp(-cy / max(wy - cy, 1e-3), 0., 1.);
    vec3 T = exp(-WEXT * Lw), rd = ray / max(L, 1e-3);
    float ym = min(cy + (min(wy, 0.) - cy) * min(0.5, 8. / max(L, 1.)), 0.);   // la diffusion vient surtout des premiers mètres
    col = col * T + uwScatter(rd, ym, wfDeep, wfSun, wfSunCol) * (1. - T);
  } else if (wy > -0.3) {
    // ombres des nuages qui passent (nuageux, voilé)
    if (wfCloud.w > 0.) {
      vec2 cp = vFogWP.xz * 0.011 + wfCloud.xy;
      float n = cldN(cp) * 0.6 + cldN(cp * 2.3 + 5.) * 0.28 + cldN(cp * 5.1 - 3.) * 0.12;
      float th = mix(0.72, 0.3, wfCloud.z);
      col *= 1. - wfCloud.w * smoothstep(th, th + 0.12, n);
    }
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
// ⟦ouvrier : tout jusqu'à « ouvrier⟧ » est aussi copié dans monde-worker.js (voir tools/build.mjs)
const HN = 1024, HO = -512, HC = 1;        // grille : HN cases de HC m à partir de HO
const DEEP = -62;                           // fond du large
const WADE = -0.95;                         // plus profond : on nage
const HMAP = new Float32Array(HN * HN);     // hauteur du sol (0 = niveau moyen de la mer)
const ROCK = new Uint8Array(HN * HN);       // 0..255 : roche (sous l'eau surtout)
const POSI = new Uint8Array(HN * HN);       // 0..255 : herbier de posidonie
const PATH = new Uint8Array(HN * HN);       // 0..255 : sentier
const COVE = { x: 64, z: -112, r: 34 };     // la crique de départ (nord-est)
const ISLETS = [
  { id: 'phare', x: 252, z: -26, r: 24, h: 10, cliff: 1, rot: Math.PI },   // rot : l'îlot et tout ce qu'il porte pivotent autour de son centre
  { id: 'moine1', x: 57, z: 157, r: 9, h: 19, cliff: 1, peak: { e: 1.15, rot: 0.55, ax: -0.12, az: 0.05 } },   // les deux frères : pyramides de roche nue
  { id: 'moine2', x: 81, z: 172, r: 8.5, h: 15, cliff: 1, peak: { e: 1.45, rot: 0.55, ax: -0.3, az: -0.05 } },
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
  if (it.rot) { const c = Math.cos(it.rot), sn = Math.sin(it.rot), rx = x - it.x, rz = z - it.z; x = it.x + rx * c + rz * sn; z = it.z - rx * sn + rz * c; }   // forme lue dans le repère tourné
  const dx = x - it.x, dz = z - it.z, a = Math.atan2(dz, dx);
  const rr = it.r * (1 + 0.22 * noise(Math.cos(a) * 1.3 + it.x, Math.sin(a) * 1.3 + it.z) + 0.08 * noise(x * 0.15, z * 0.15));
  const d = Math.hypot(dx, dz) / rr;           // 1 = rivage
  if (it.peak) {   // piton pyramidal : faces raides et ravinées, sommet décentré, socle de roche découpé au ras de l'eau
    const P = it.peak, c = Math.cos(P.rot), sn = Math.sin(P.rot), lx = (dx * c + dz * sn) / P.e, lz = -dx * sn + dz * c;
    const wx = lx + fbm(x * 0.08 + 7, z * 0.08, 2) * it.r * 0.28, wz = lz + fbm(x * 0.08, z * 0.08 - 5, 2) * it.r * 0.28;   // flancs déformés : arêtes, épaules, creux
    const d2 = Math.hypot(lx, lz) / rr, dp = Math.hypot(wx - P.ax * it.r, wz - P.az * it.r) / (rr * 0.92);
    const sub = (ox, oz, rs, hs) => { const q = Math.max(0, 1 - Math.hypot(wx - ox * it.r, wz - oz * it.r) / (rr * rs)); return it.h * hs * Math.pow(q, 1.1); };
    const ang = Math.atan2(wz, wx), gully = 1 - 0.22 * Math.abs(noise(ang * 2.6 + it.x, dp * 2.2)) - 0.12 * Math.abs(noise(ang * 6 + it.z, dp * 4));   // ravines verticales
    let cone = Math.max(sub(P.ax, P.az, 0.92, 1), sub(P.ax + 0.45, P.az - 0.25, 0.6, 0.62), sub(P.ax - 0.3, P.az + 0.4, 0.55, 0.5), sub(P.ax + 0.15, P.az + 0.35, 0.5, 0.42)) * gully;
    cone = cone > 0.05 ? cone + fbm(x * 0.3, z * 0.3, 3) * 1.6 * Math.min(1, cone / 3) : -99;
    if (cone > 0) cone = Math.floor(cone / 1.6) * 1.6 + (cone % 1.6) * 0.45 + smooth(0, 1.6, cone % 1.6) * 0.7;   // gradins de strates
    const base = d2 < 1 ? 0.6 + Math.max(0, noise(x * 0.45 + 3, z * 0.45) * 1.4) * smooth(1, 0.7, d2) : -1;
    if (d2 < 1) return Math.max(cone, base);
    return Math.max(cone, -1.2 - (d2 - 1) * it.r * 1.1 - Math.max(0, d2 - 2.2) * it.r);
  }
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
// lignes j0..j1 de la grille (hauteur, roche, posidonie) : calculées en parallèle dans des Workers (monde-worker.js),
// ou ici même si les Workers ne sont pas disponibles
function genRows(j0, j1, H, Rk, Po) {
  for (let j = j0; j < j1; j++) for (let i = 0; i < HN; i++) {
    const x = HO + (i + 0.5) * HC, z = HO + (j + 0.5) * HC, k = (j - j0) * HN + i, r = Math.hypot(x, z);
    if (r >= START_R1) { const p = procSample(x, z); H[k] = p.h; Rk[k] = p.rock * 255; Po[k] = p.posi * 255; continue; }   // au-delà du fondu : seulement le monde généré
    let h = islandH(x, z);
    for (const it of ISLETS) if (Math.abs(x - it.x) < it.r * 7 + 40 && Math.abs(z - it.z) < it.r * 7 + 40) h = Math.max(h, isletH(it, x, z));
    const floor = seaFloor(x, z);
    { const A = ISLETS[1], B = ISLETS[2], ux = B.x - A.x, uz = B.z - A.z, L = Math.hypot(ux, uz), t = ((x - A.x) * ux + (z - A.z) * uz) / L - L * 0.5, q = Math.abs((x - A.x) * uz - (z - A.z) * ux) / L;
      if (Math.abs(t) < 7 && q < 26) h = Math.min(h, lerp(h, -9 + noise(x * 0.3, z * 0.3) * 1.5, (1 - smooth(1.6, 5.5, Math.abs(t + noise(x * 0.12, z * 0.12) * 1.5))) * smooth(26, 16, q))); }   // faille profonde entre les deux frères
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
    for (const it of ISLETS) if (it.peak && h > -3 && Math.hypot(x - it.x, z - it.z) < it.r * 1.8) rock = 1;   // les deux frères : roche nue jusqu'au socle
    Rk[k] = rock * 255;
    // posidonie : prairies entre −3 et −28 m sur le sable, découpées par des chenaux (« intermattes »)
    if (h < -2.5 && h > -30 && rock < 0.4) {
      const m = fbm(x * 0.03 + 11, z * 0.03 - 4, 3) + fbm(x * 0.11, z * 0.11, 2) * 0.25;
      const p = smooth(0.0, 0.12, m) * smooth(-2.5, -5, h) * smooth(-30, -24, h);
      Po[k] = p * 255;
      h += p * 0.7;   // la « matte » surélève l'herbier
    }
    H[k] = h;
    if (r >= START_R0) { const t = smooth(START_R0, START_R1, r), p = procSample(x, z); H[k] = lerp(H[k], p.h, t); Rk[k] = lerp(Rk[k], p.rock * 255, t); Po[k] = lerp(Po[k], p.posi * 255, t); }   // l'île de départ se fond dans le monde généré
  }
}
// ouvrier⟧
async function generateWorld() {
  const t0 = performance.now();
  let ok = false;
  try { ok = await genWorkers(); } catch (e) { console.warn('monde : Workers indisponibles', e); }
  if (!ok) genRows(0, HN, HMAP, ROCK, POSI);
  planSites();
  console.log(`monde : ${Math.round(performance.now() - t0)} ms${ok ? ' (Workers)' : ''}`);
}
function genWorkers() {
  if (typeof Worker === 'undefined' || ASSETS || /[?&]mono\b/.test(location.search)) return Promise.resolve(false);   // ?mono : calcul sur le thread principal (comparaison)
  const n = clamp(navigator.hardwareConcurrency || 4, 2, 8), band = Math.ceil(HN / (n * 4));
  const jobs = []; for (let j = 0; j < HN; j += band) jobs.push([j, Math.min(HN, j + band)]);
  return new Promise((res, rej) => {
    let left = jobs.length, done = false;
    const ws = [];
    const fail = e => { if (done) return; done = true; ws.forEach(w => w.terminate()); rej(e); };
    const tm = setTimeout(() => fail(new Error('délai dépassé')), 20000);
    for (let w = 0; w < n; w++) {
      const wk = new Worker(new URL('monde-worker.js' + location.search, location.href)); ws.push(wk);
      wk.onerror = fail;
      wk.onmessage = ({ data: d }) => {
        const o = d.j0 * HN; HMAP.set(d.H, o); ROCK.set(d.R, o); POSI.set(d.P, o);
        if (--left === 0) { done = true; clearTimeout(tm); ws.forEach(x => x.terminate()); res(true); }
        else if (jobs.length) wk.postMessage(jobs.shift());
      };
      if (jobs.length) wk.postMessage(jobs.shift());
    }
  });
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
const LH_DOOR = () => -0.32 + (ISLETS[0].rot || 0);   // angle (x = cos, z = sin) de la porte du phare et de l'escalier de l'îlot
function rayToLand(x0, z0, dx, dz, maxD = 200, minH = 0.25) {
  for (let t = 0; t < maxD; t += 0.5) { const x = x0 + dx * t, z = z0 + dz * t; if (terrainH(x, z) > minH) return { x, z, t }; }
  return null;
}
// plus court chemin (A*, grille de 2 m, 16 directions) : coût = longueur × (1 + pente²×…), interdit dans l'eau
function aStarPath(A, B) {
  const G = 2, x0 = Math.min(A.x, B.x) - 90, z0 = Math.min(A.z, B.z) - 90, nx = Math.ceil((Math.abs(A.x - B.x) + 180) / G), nz = Math.ceil((Math.abs(A.z - B.z) + 180) / G);
  const H = new Float32Array(nx * nz); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) H[j * nx + i] = terrainH(x0 + i * G, z0 + j * G);
  // relief adouci (flou ±2 m) : le chemin suit la tendance du terrain, pas ses bosses (qu'on nivellera ensuite)
  for (let it = 0; it < 1; it++) for (const ax of [0, 1]) { const q = H.slice(); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let sm = 0, n = 0; for (let k = -1; k <= 1; k++) { const ii = ax ? i : i + k, jj = ax ? j + k : j; if (ii >= 0 && jj >= 0 && ii < nx && jj < nz) { sm += q[jj * nx + ii]; n++; } } H[j * nx + i] = Math.min(q[j * nx + i] < 0.7 ? q[j * nx + i] : 99, sm / n); } }
  const id = (x, z) => Math.round((z - z0) / G) * nx + Math.round((x - x0) / G), si = id(A.x, A.z), gi = id(B.x, B.z), gx = gi % nx, gz = (gi / nx) | 0;
  const D = []; for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) if ((di || dj) && (Math.abs(di) === 1 || Math.abs(dj) === 1)) D.push([di, dj, Math.hypot(di, dj) * G]);   // 16 directions
  const heap = [], push = (k, f) => { heap.push([f, k]); let n = heap.length - 1; while (n) { const p = (n - 1) >> 1; if (heap[p][0] <= heap[n][0]) break; [heap[p], heap[n]] = [heap[n], heap[p]]; n = p; } };
  const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let n = 0; for (;;) { const a = 2 * n + 1, c = a + 1; let m = n; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === n) break; [heap[m], heap[n]] = [heap[n], heap[m]]; n = m; } } return t; };
  // états = (case, direction d'arrivée) : tourner coûte → de longs bords de lacet droits, pas de dents de scie
  const ND = D.length, cost = new Float32Array(nx * nz * ND).fill(1e9), from = new Int32Array(nx * nz * ND).fill(-1), done = new Uint8Array(nx * nz * ND);
  const ang = D.map(([di, dj]) => Math.atan2(dj, di));
  for (let d = 0; d < ND; d++) { cost[si * ND + d] = 0; push(si * ND + d, 0); }
  let end = -1;
  while (heap.length) {
    const [, st] = pop(); if (done[st]) continue; done[st] = 1;
    const k = (st / ND) | 0, d0 = st % ND; if (k === gi) { end = st; break; }
    const i = k % nx, j = (k / nx) | 0;
    for (let d = 0; d < ND; d++) {
      const [di, dj, L] = D[d], ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
      const n = jj * nx + ii, h = H[n]; if (h < 0.7 && n !== gi) continue;
      const sl = Math.abs(h - H[k]) / L, turn = Math.abs(angDiff(ang[d], ang[d0]));
      const c = cost[st] + L * (1 + 1500 * Math.max(0, sl - 0.1) ** 2 + (sl > 0.2 ? 40 : 0)) + turn * 4 + (turn > 1.7 ? 30 : 0);
      const ns = n * ND + d;
      if (c < cost[ns]) { cost[ns] = c; from[ns] = st; push(ns, c + Math.hypot(ii - gx, jj - gz) * G); }
    }
  }
  const out = []; for (let st = end; st >= 0; st = from[st]) out.push({ x: x0 + (((st / ND) | 0) % nx) * G, z: z0 + ((((st / ND) | 0) / nx) | 0) * G });
  out.reverse(); out[0] = { ...A }; out[out.length - 1] = { ...B };
  // simplification : depuis chaque point on file en ligne droite vers le point le plus lointain du tracé
  // atteignable en pente douce (≤ 13 %, sans creux ni bosse de plus de 1,5 m) → plus de dents de scie
  const ok = (a, c, mx) => {
    const L = Math.hypot(c.x - a.x, c.z - a.z), ha = terrainH(a.x, a.z), hc = terrainH(c.x, c.z);
    if (Math.abs(hc - ha) / L > mx) return false;
    for (let t = 1; t < L; t += 1.5) { const x = lerp(a.x, c.x, t / L), z = lerp(a.z, c.z, t / L), h = terrainH(x, z); if (h < 0.7 || Math.abs(h - lerp(ha, hc, t / L)) > 1.5) return false; }
    return true;
  };
  const simp = [out[0]];
  for (let i = 0; i < out.length - 1;) {
    let nx = i + 1;
    for (const mx of [0.13, 0.15]) { for (let j = Math.min(out.length - 1, i + 60); j > i + 1; j--) if (ok(out[i], out[j], mx)) { nx = j; break; } if (nx > i + 1) break; }
    simp.push(out[nx]); i = nx;
  }
  // rééchantillonné tous les 3 m puis moyenné : les derniers crans de la grille disparaissent
  const rs = [simp[0]]; let carry = 0;
  for (let s = 0; s < simp.length - 1; s++) { const a = simp[s], c = simp[s + 1], l = Math.hypot(c.x - a.x, c.z - a.z); let t = 3 - carry; for (; t <= l; t += 3) rs.push({ x: lerp(a.x, c.x, t / l), z: lerp(a.z, c.z, t / l) }); carry = l - (t - 3); }
  rs.push(simp[simp.length - 1]);
  let sm = rs;
  for (let it = 0; it < 1; it++) sm = sm.map((p, i) => (i === 0 || i === sm.length - 1) ? p : { x: (sm[i - 1].x + p.x * 2 + sm[i + 1].x) / 4, z: (sm[i - 1].z + p.z * 2 + sm[i + 1].z) / 4 });
  return sm;
}
// nivelle le sentier : profil en long lissé (≈ ±20 m), puis déblai/remblai sur ~2,5 m de part et d'autre
function gradePath(path, keep) {
  // points tous les 1 m le long du tracé (abscisse curviligne)
  const pts = [{ ...path[0] }]; let carry = 0;
  for (let s = 0; s < path.length - 1; s++) { const a = path[s], c = path[s + 1], l = Math.hypot(c.x - a.x, c.z - a.z); let t = 1 - carry; for (; t <= l; t += 1) pts.push({ x: a.x + (c.x - a.x) * t / l, z: a.z + (c.z - a.z) * t / l }); carry = l - (t - 1); }
  pts.push({ ...path[path.length - 1] });
  let h = pts.map(p => terrainH(p.x, p.z)); const h0 = h.slice();
  const N = h.length, at = i => h[Math.max(0, Math.min(N - 1, i))];
  for (let it = 0; it < 8; it++) { const q = new Array(N); for (let i = 0; i < N; i++) { let sm = 0; for (let k = -12; k <= 12; k++) sm += at(i + k); q[i] = sm / 25; } h = q; }
  h = h.map((v, n) => lerp(v, h0[n], smooth(22, 12, Math.hypot(pts[n].x - keep.x, pts[n].z - keep.z))));   // arrivée raccordée au parvis
  const bd = new Float32Array(HN * HN).fill(99), tg = new Float32Array(HN * HN);
  pts.forEach((p, n) => {
    if (h[n] < 0.9) return;   // pas sur la plage
    for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) {
      const i = Math.floor((p.x - HO) / HC) + di, j = Math.floor((p.z - HO) / HC) + dj; if (i < 0 || j < 0 || i >= HN || j >= HN) continue;
      const k = j * HN + i, d = Math.hypot(HO + (i + 0.5) * HC - p.x, HO + (j + 0.5) * HC - p.z);
      if (d < bd[k]) { bd[k] = d; tg[k] = h[n]; }
    }
  });
  for (let k = 0; k < HN * HN; k++) if (bd[k] < 3.2) {
    const x = HO + (k % HN + 0.5) * HC, z = HO + (Math.floor(k / HN) + 0.5) * HC;
    const w = smooth(3.2, 1.2, bd[k]) * smooth(9, 14, Math.hypot(x - keep.x, z - keep.z));
    HMAP[k] = lerp(HMAP[k], tg[k], w);
  }
}
// petite plage au fond d'une calanque : profil de sable en pente douce le long de l'axe mer → terre (u)
function cove(cx, cz, ux, uz, r = 5.5) {
  for (let j = Math.floor(cz - r - HO - 2); j <= Math.ceil(cz + r - HO + 2); j++) for (let i = Math.floor(cx - r - HO - 2); i <= Math.ceil(cx + r - HO + 2); i++) {
    const x = HO + (i + 0.5) * HC, z = HO + (j + 0.5) * HC, k = j * HN + i, d = Math.hypot(x - cx, z - cz);
    const w = smooth(r, r * 0.55, d); if (w <= 0) continue;
    const s = (x - cx) * ux + (z - cz) * uz, t = clamp(s, -5, 4), h = -0.6 + (t + 5) * 0.16;   // de −0,6 m dans l'eau à +0,85 m en haut
    HMAP[k] = lerp(HMAP[k], h, w); ROCK[k] *= 1 - w;
  }
}
function planSites() {
  cove(89.4, 55.2, -0.32, -0.95);   // calanque au sud-est de l'île (demande)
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
  flatten(hx, hz, 8, Math.max(1.6, terrainH(hx, hz)));   // maison + terrasse
  SITE.house = { x: hx, z: hz, y: terrainH(hx, hz), ry: Math.atan2(-dir.x, -dir.z) };
  // chapelle : point le plus haut de l'île principale
  let best = { h: -1 };
  for (let z = -90; z < 90; z += 2) for (let x = -150; x < 150; x += 2) { const h = terrainH(x, z); if (h > best.h) best = { x, z, h }; }
  flatten(best.x, best.z, 11, best.h - 0.6, 14);   // parvis de la chapelle (raccord en pente douce, sans talus)
  SITE.chapel = { x: best.x, z: best.z, y: terrainH(best.x, best.z) };
  // orientation : la chapelle tourne sa façade vers le flanc le plus doux du sommet (un peu vers la crique)
  { const bd = Math.atan2(b.z - best.z, b.x - best.x); let ba = bd, bs = 1e9;
    for (let k = 0; k < 24; k++) {
      const a = k / 24 * TAU; let drop = 0;
      for (let r = 12; r <= 40; r += 4) drop = Math.max(drop, (best.h - terrainH(best.x + Math.cos(a) * r, best.z + Math.sin(a) * r)) / r);
      const sc = drop + Math.abs(angDiff(a, bd)) * 0.04 + (terrainH(best.x + Math.cos(a) * 30, best.z + Math.sin(a) * 30) < 1 ? 9 : 0);
      if (sc < bs) { bs = sc; ba = a; }
    }
    ba += Math.PI;   // demande : façade tournée de 180° par rapport au flanc le plus doux
    SITE.chapelFwd = { x: Math.cos(ba), z: Math.sin(ba) }; }
  const cf = SITE.chapelFwd;
  // sentier : plus court chemin sur une grille de 2 m où la pente coûte cher → il contourne le sommet
  // en écharpe plutôt que de monter droit, quitte à être bien plus long
  const gf = { x: -cf.x, z: -cf.z };   // le sentier monte par le flanc doux (derrière la chapelle) puis en fait le tour
  const goal = { x: best.x + gf.x * 17, z: best.z + gf.z * 17 }, start = { x: b.x + dir.x * 4, z: b.z + dir.z * 4 };
  let path = aStarPath(start, goal);
  { // si le tracé passe devant la façade, on le coupe là et il monte droit à la porte ; sinon il fait le tour du parvis
    const F = { x: best.x + cf.x * 16, z: best.z + cf.z * 16 }; let bi = -1, bd = 14;
    path.forEach((p, i) => { const d = Math.hypot(p.x - F.x, p.z - F.z); if (d < bd) { bd = d; bi = i; } });
    if (bi > 0) path = path.slice(0, bi + 1).concat([F, { x: best.x + cf.x * 11, z: best.z + cf.z * 11 }]);
    else { const a0 = Math.atan2(gf.z, gf.x), sd = angDiff(Math.atan2(start.z - best.z, start.x - best.x), a0) > 0 ? 1 : -1;
      for (let t = 0; t <= Math.PI + 1e-3; t += 0.3) { const r = t < 0.01 ? 12.5 : 11, a = a0 + sd * t; path.push({ x: best.x + Math.cos(a) * r, z: best.z + Math.sin(a) * r }); } }
    path.push({ x: best.x + cf.x * 7.4, z: best.z + cf.z * 7.4 }); }
  // lissage (Chaikin) : les lacets deviennent des courbes, les extrémités restent en place
  for (let it = 0; it < 3; it++) {
    const q = [path[0]];
    for (let s = 0; s < path.length - 1; s++) { const a = path[s], c = path[s + 1]; q.push({ x: a.x * 0.75 + c.x * 0.25, z: a.z * 0.75 + c.z * 0.25 }, { x: a.x * 0.25 + c.x * 0.75, z: a.z * 0.25 + c.z * 0.75 }); }
    q.push(path[path.length - 1]); path = q;
  }
  SITE.path = path;
  gradePath(path, SITE.chapel);
  // un vrai petit sentier : bande de terre battue étroite (≈ 1,6 m) aux bords nets, légèrement creusée
  for (let s = 0; s < path.length - 1; s++) {
    const a = path[s], c = path[s + 1], n = Math.max(1, Math.ceil(Math.hypot(c.x - a.x, c.z - a.z) / 0.4));
    for (let t = 0; t <= n; t++) {
      const x = lerp(a.x, c.x, t / n), z = lerp(a.z, c.z, t / n);
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
        const i = Math.floor((x - HO) / HC) + di, j = Math.floor((z - HO) / HC) + dj; if (i < 0 || j < 0 || i >= HN || j >= HN) continue;
        const d = Math.hypot(HO + (i + 0.5) * HC - x, HO + (j + 0.5) * HC - z), k = j * HN + i;
        PATH[k] = Math.max(PATH[k], smooth(1.45, 0.6, d) * 255);
      }
    }
  }
  // petit sentier de la maison (demande) : part du sentier de la chapelle au-dessus de la plage, monte en écharpe
  // sur le replat à l'est de la maison et arrive de plain-pied sur sa terrasse ; pente régulière, marches de rondins
  { const H = SITE.house; let s0 = path[0], bd = 1e9;
    for (const p of path) { const d = Math.hypot(p.x - H.x - 18.7, p.z - H.z + 10.6); if (d < bd) { bd = d; s0 = p; } }
    let hp = [{ x: s0.x, z: s0.z }, ...[[21.2, -7.6], [19.7, -5.1], [14.7, -3.1], [10.2, -1.6], [6.7, -1.1]].map(([dx, dz]) => ({ x: H.x + dx, z: H.z + dz }))];
    for (let it = 0; it < 3; it++) {
      const q = [hp[0]];
      for (let k = 0; k < hp.length - 1; k++) { const a = hp[k], c = hp[k + 1]; q.push({ x: a.x * 0.75 + c.x * 0.25, z: a.z * 0.75 + c.z * 0.25 }, { x: a.x * 0.25 + c.x * 0.75, z: a.z * 0.25 + c.z * 0.75 }); }
      q.push(hp[hp.length - 1]); hp = q;
    }
    SITE.housePath = hp;
    // profil en long à pente constante, du sentier de la chapelle jusqu'au niveau de la terrasse
    const pts = []; let Ltot = 0;
    for (let k = 0; k < hp.length - 1; k++) { const a = hp[k], c = hp[k + 1], l = Math.hypot(c.x - a.x, c.z - a.z);
      for (let t = 0; t < l; t += 0.4) pts.push({ x: lerp(a.x, c.x, t / l), z: lerp(a.z, c.z, t / l), s: Ltot + t }); Ltot += l; }
    pts.push({ ...hp[hp.length - 1], s: Ltot });
    const h0 = terrainH(hp[0].x, hp[0].z), h1 = H.y;
    const bd2 = new Float32Array(HN * HN).fill(99), tg = new Float32Array(HN * HN);
    for (const p of pts) for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) {
      const i = Math.floor(p.x - HO) + di, j = Math.floor(p.z - HO) + dj, k = j * HN + i, d = Math.hypot(HO + i + 0.5 - p.x, HO + j + 0.5 - p.z);
      if (d < bd2[k]) { bd2[k] = d; tg[k] = lerp(h0, h1, p.s / Ltot); }
    }
    for (let k = 0; k < HN * HN; k++) if (bd2[k] < 2.6) { const w = smooth(2.6, 1.0, bd2[k]); HMAP[k] = lerp(HMAP[k], tg[k], w); ROCK[k] *= 1 - w; }
    for (const p of pts) for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      const i = Math.floor(p.x - HO) + di, j = Math.floor(p.z - HO) + dj, k = j * HN + i;
      PATH[k] = Math.max(PATH[k], smooth(1.25, 0.5, Math.hypot(HO + i + 0.5 - p.x, HO + j + 0.5 - p.z)) * 255);
    } }
  // phare sur l'îlot est, épave au fond, arche près des falaises
  const ph = ISLETS[0]; let pb = { h: -1 };
  for (let z = ph.z - 10; z < ph.z + 10; z += 1) for (let x = ph.x - 10; x < ph.x + 10; x += 1) { const h = terrainH(x, z); if (h > pb.h) pb = { x, z, h }; }
  flatten(pb.x, pb.z, 9, pb.h, 4);   // phare + maison du gardien
  SITE.lighthouse = { x: pb.x, z: pb.z, y: terrainH(pb.x, pb.z) };
  // escalier taillé dans la falaise côté porte (est-sud-est) jusqu'à un petit palier au ras de l'eau, et sentier droit jusqu'à la porte
  { const ux = Math.cos(LH_DOOR()), uz = Math.sin(LH_DOOR()); let tE = 4; while (tE < 40 && terrainH(pb.x + ux * tE, pb.z + uz * tE) > pb.h - 1.2) tE += 0.5;
    const s0 = tE - 2.5, L = (pb.h - 0.45) / 0.7, s1 = s0 + L;
    for (let j = Math.floor(pb.z - 50 - HO); j <= Math.ceil(pb.z + 50 - HO); j++) for (let i = Math.floor(pb.x - 50 - HO); i <= Math.ceil(pb.x + 50 - HO); i++) {
      if (i < 0 || j < 0 || i >= HN || j >= HN) continue;
      const x = HO + (i + 0.5) * HC - pb.x, z = HO + (j + 0.5) * HC - pb.z, a = x * ux + z * uz, q = Math.abs(-x * uz + z * ux);
      const k0 = j * HN + i, pd = Math.hypot((a - s1 - 2.6) / 1.1, q / 1.6);   // replat de roche au pied de l'escalier (≈ 6 × 4 m)
      if (a > s1 - 0.3 && pd < 4.2) { const w = 1 - smooth(3.0, 4.2, pd); HMAP[k0] = lerp(HMAP[k0], 0.5 + Math.sin(x * 1.7 + z * 2.3) * 0.06, w); ROCK[k0] = Math.max(ROCK[k0], 220 * w); }
      if (a < s0 - 1 || a > s1 + 3.5 || q > 2.4) continue;
      const tgt = a < s0 ? pb.h : a > s1 ? 0.45 : Math.max(0.45, pb.h - Math.ceil((a - s0) * 0.7 / 0.45) * 0.45), w = 1 - smooth(1.2, 2.2, q), k = j * HN + i;
      HMAP[k] = lerp(HMAP[k], tgt, w); if (a > s0) ROCK[k] = Math.max(ROCK[k], 200 * w);
    }
    SITE.lhStairs = { x: pb.x + ux * s0, z: pb.z + uz * s0, ux, uz, L, h: pb.h };
    for (let t = 2.6; t <= s0; t += 0.4) { const x = pb.x + ux * t, z = pb.z + uz * t;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const i = Math.floor(x - HO) + di, j = Math.floor(z - HO) + dj, k = j * HN + i;
        PATH[k] = Math.max(PATH[k], smooth(1.3, 0.5, Math.hypot(HO + i + 0.5 - x, HO + j + 0.5 - z)) * 255); } } }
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
// ⟦ouvrier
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
const PROC_ISLANDS = false;   // îles générées (petites + grandes îles à biome) : désactivées pour l'instant, le large n'est qu'un océan
const CI = 520, ICELLS = new Map();
function cellIslands(i, j) {
  const k = i * 65536 + j; let L = ICELLS.get(k); if (L) return L;
  if (!PROC_ISLANDS) { ICELLS.set(k, L = []); return L; }
  L = []; const r = mulberry32(hashI(i, j, 1));
  const cx = (i + 0.5) * CI, cz = (j + 0.5) * CI;
  if (Math.hypot(cx, cz) > 820 && r() < 0.62) {
    const u = r(), R = u < 0.55 ? 18 + r() * 28 : u < 0.88 ? 50 + r() * 70 : 130 + r() * 70;
    const t = r(), type = R < 48 ? (t < 0.45 ? 'roc' : t < 0.75 ? 'sable' : 'mont') : R < 125 ? (t < 0.3 ? 'roc' : t < 0.55 ? 'sable' : t < 0.8 ? 'mont' : 'plateau') : (t < 0.45 ? 'mont' : t < 0.75 ? 'plateau' : 'roc');
    const x = (i + 0.25 + r() * 0.5) * CI, z = (j + 0.25 + r() * 0.5) * CI;
    if (biomeNear(x, z, R * 2.8 + 80)) { ICELLS.set(k, L); return L; }   // place aux grandes îles à biome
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

// ════════════════════════════════════════════════════════════════════
//  Grandes îles à biome (rares) : une case de 1 700 m sur 2,4 environ, jamais près du départ.
//   tropicale : île haute au centre, lagon de sable, récif-barrière avec des motus, tombant au large
//   montagne  : sommets enneigés à 150–210 m, crêtes, 2 ou 3 lacs d'altitude (eau douce, au-dessus de la mer)
//   jungle    : collines couvertes de forêt, large ceinture de vasières à mangrove coupée de chenaux
// ════════════════════════════════════════════════════════════════════
const CB = 1700, BCELLS = new Map(), BIOMES = ['tropicale', 'montagne', 'jungle'];
function biomeCell(i, j) {
  const k = i * 65536 + j; if (BCELLS.has(k)) return BCELLS.get(k);
  if (!PROC_ISLANDS) { BCELLS.set(k, null); return null; }
  let it = null; const r = mulberry32(hashI(i, j, 9));
  const x = (i + 0.3 + r() * 0.4) * CB, z = (j + 0.3 + r() * 0.4) * CB;
  if (Math.hypot(x, z) > 1500 && r() < 0.42) {
    const type = BIOMES[Math.floor(r() * 3)], R = 230 + r() * 120, asp = 0.7 + r() * 0.3, rot = r() * Math.PI;
    it = { x, z, R, type, bi: BIOMES.indexOf(type), s: r() * 100, asp, ca: Math.cos(rot), sa: Math.sin(rot), reach: R * 1.7, lakes: [],
      H: type === 'montagne' ? 150 + r() * 60 : type === 'tropicale' ? 40 + r() * 30 : 30 + r() * 20 };
    BCELLS.set(k, it);
    if (type === 'montagne') {   // lacs : dans des creux à mi-pente, assez loin les uns des autres
      const n = 2 + Math.floor(r() * 2);
      for (let q = 0; q < 60 && it.lakes.length < n; q++) {
        const a = r() * TAU, t = 0.28 + r() * 0.34, px = Math.cos(a) * t * R, dz = Math.sin(a) * t * R;
        const lx = x + px * it.ca - dz * it.asp * it.sa, lz = z + px * it.sa + dz * it.asp * it.ca, rl = 22 + r() * 20;
        const hb = bShape(it, lx, lz, null, true);
        if (hb < 18 || hb > 120 || it.lakes.some(o => Math.hypot(o.x - lx, o.z - lz) < o.r + rl + 60)) continue;
        // un replat : le relief autour ne doit pas trop varier (sinon la cuvette ferait une falaise)
        // niveau du lac : la moyenne du relief autour ; le lac creuse son propre replat (un cirque)
        let sum = 0; for (let k = 0; k < 8; k++) { const b = k / 8 * TAU; sum += bShape(it, lx + Math.cos(b) * rl * 1.8, lz + Math.sin(b) * rl * 1.8, null, true); }
        const Lv = (sum / 8 + hb) / 2 - 1; if (Lv < 12) continue;
        const rot = r() * Math.PI;
        it.lakes.push({ x: lx, z: lz, r: rl, L: Lv, d: 8 + rl * 0.15 + r() * 3, e: 0.55 + r() * 0.4, ca: Math.cos(rot), sa: Math.sin(rot), sd: r() * 50 });   // profondeur 10–17 m, forme allongée et lobée
      }
    }
  }
  BCELLS.set(k, it); return it;
}
function biomeNear(x, z, m) {
  const i0 = Math.floor(x / CB), j0 = Math.floor(z / CB);
  for (let a = i0 - 1; a <= i0 + 1; a++) for (let b = j0 - 1; b <= j0 + 1; b++) { const it = biomeCell(a, b); if (it && Math.hypot(x - it.x, z - it.z) < it.reach + m) return it; }
  return null;
}
// relief d'une île à biome ; o (facultatif) reçoit les masques. noLake : relief sans les lacs (pour placer les lacs).
function bShape(it, x, z, o, noLake = false) {
  const ux = x - it.x, uz = z - it.z, dx = ux * it.ca + uz * it.sa, dz = (-ux * it.sa + uz * it.ca) / it.asp, d = Math.hypot(dx, dz);
  if (d > it.reach) return -999;
  const a = Math.atan2(dz, dx), s = it.s;
  const Rt = it.R * (1 + 0.22 * pn(Math.cos(a) * 1.3 + s, Math.sin(a) * 1.3 - s) + 0.1 * pn(Math.cos(a) * 3.1 - s, Math.sin(a) * 3.1 + s) + 0.05 * pn(x * 0.02 + s, z * 0.02));
  const t = d / Rt; let h, rock = 0, cliff = 0, lake = 0;
  if (it.type === 'tropicale') {
    const n = pfbm(x * 0.02 + s, z * 0.02 - s, 3), rg = pridged(x * 0.008 + s, z * 0.008, 3);
    h = t < 0.93 ? -2.6 + n * 0.6 : -2.6 - (t - 0.93) * Rt * 0.55;                        // lagon, puis tombant
    const motu = smooth(0.2, 0.55, pfbm(x * 0.012 + s * 2, z * 0.012, 2)), reef = Math.exp(-Math.pow((t - 0.9) / 0.032, 2));
    h += reef * (2.25 + motu * 2.0); rock = reef * (1 - motu * 0.9);                       // récif-barrière, motus de sable
    const land = -2.6 + (it.H + 2.6) * Math.pow(smooth(0.5, 0.0, t * (1 + 0.18 * n)), 1.2) * (0.72 + 0.4 * rg) + n * 1.5 * smooth(0.45, 0.2, t);
    h = Math.max(h, land);
  } else if (it.type === 'montagne') {
    const rg = pridged(x * 0.006 + s, z * 0.006 - s, 4), n = pfbm(x * 0.015 + s, z * 0.015, 3), q = 1 - t;
    h = t < 1 ? Math.min(q * Rt * 0.12, 2) + it.H * Math.pow(smooth(0.0, 1, q), 1.3) * (0.42 + 0.78 * rg) + n * 4 * smooth(0, 0.1, q) : -(2 + (t - 1) * Rt * 0.7);
    cliff = 0.6;
    if (!noLake) for (const L of it.lakes) {
      if ((x - L.x) ** 2 + (z - L.z) ** 2 > (L.r * 4.2) ** 2) continue;
      const sl = lakeS(L, x, z); if (sl > 2.9) continue;
      if (sl < 1) {
        // cuvette : faible pente près du bord, fond irrégulier
        const k = 0.8 + 0.25 * pfbm(x * 0.04 + L.sd, z * 0.04 - L.sd, 2);
        h = L.L - 0.15 - L.d * (1 - Math.pow(sl, 1.6)) * k;
      } else {
        // rive : là où le relief est plus haut, il s'adoucit vers l'eau (grève, puis la pente) ;
        // là où il est plus bas (côté aval), une moraine retient le lac puis rejoint le relief
        const bank = L.L + 0.05 + (sl - 1) * L.r * 0.08;
        h = h > bank ? bank + (h - bank) * smooth(1.0, 2.3, sl) : lerp(bank, h, smooth(1.5, 2.9, sl));
      }
      lake = Math.max(lake, smooth(1.25, 0.95, sl));
    }
  } else {
    const n = pfbm(x * 0.01 + s, z * 0.01, 4), hills = pridged(x * 0.005, z * 0.005 + s, 3);
    const land = -1.5 + (2.1 + it.H * (0.45 + 0.65 * hills)) * Math.pow(smooth(0.86, 0.12, t), 0.8) + n * 2.5 * smooth(0.8, 0.5, t);
    const ch = Math.abs(pn(x * 0.018 + s, z * 0.018 - s));
    let flat = -0.3 + n * 0.5 - smooth(0.1, 0.0, ch) * 1.8;                                // vasières et chenaux
    if (t > 1.1) flat -= (t - 1.1) * Rt * 0.25;
    h = Math.max(land, flat);
  }
  h = lerp(h, -200, smooth(it.reach * 0.8, it.reach, d));
  if (o) { o.rock = rock; o.cliff = cliff; o.lake = lake; o.w = smooth(it.reach, it.reach * 0.78, d); }
  return h;
}
const _bo = { rock: 0, cliff: 0, lake: 0, w: 0 };
// lac d'eau douce en (x, z) (disque d'eau), sinon null ; seaLevel : niveau d'eau calme (lac ou mer)
// forme d'un lac : ellipse tournée, bord lobé (anses, presqu'îles) ; lakeS < 1 dans l'eau
function lakeF(L, a) { return clamp(1 + 0.3 * pn(Math.cos(a) * 1.1 + L.sd, Math.sin(a) * 1.1 - L.sd) + 0.14 * pn(Math.cos(a) * 2.6 - L.sd, Math.sin(a) * 2.6 + L.sd) + 0.05 * pn(Math.cos(a) * 6 + L.sd, Math.sin(a) * 6), 0.55, 1.6); }
function lakeS(L, x, z) {
  const ux = x - L.x, uz = z - L.z, lx = ux * L.ca + uz * L.sa, lz = (-ux * L.sa + uz * L.ca) / L.e;
  return Math.hypot(lx, lz) / (L.r * lakeF(L, Math.atan2(lz, lx)));
}
// contour du plan d'eau (un peu au-delà de la rive, que la berge recouvre), en coordonnées du monde
function lakePoly(L) {
  if (L.poly) return L.poly;
  const P = [];
  for (let k = 0; k < 72; k++) {
    const a = k / 72 * TAU, rr = L.r * lakeF(L, a) * 1.04, lx = Math.cos(a) * rr, lz = Math.sin(a) * rr * L.e;
    P.push(L.x + lx * L.ca - lz * L.sa, L.z + lx * L.sa + lz * L.ca);
  }
  return (L.poly = P);
}
// rayon du plan d'eau par direction (72 secteurs, angle dans le monde) : pour le shader
function lakeRadii(L) {
  if (L.wr) return L.wr;
  const A = new Float32Array(72); let mx = 0;
  for (let k = 0; k < 72; k++) {
    const a = k / 72 * TAU, c = Math.cos(a), s = Math.sin(a); let lo = 0, hi = L.r * 2.2;
    for (let it = 0; it < 14; it++) { const m = (lo + hi) / 2; if (lakeS(L, L.x + c * m, L.z + s * m) < 1.04) lo = m; else hi = m; }
    A[k] = lo; mx = Math.max(mx, lo);
  }
  L.wrMax = mx; return (L.wr = A);
}
function lakeAt(x, z, m = 1) {
  if (Math.abs(x) < 1400 && Math.abs(z) < 1400) return null;   // pas de grande île près du départ
  const it = biomeNear(x, z, 0); if (!it || !it.lakes.length) return null;
  for (const L of it.lakes) if ((x - L.x) ** 2 + (z - L.z) ** 2 < (L.r * 1.7 * m) ** 2 && lakeS(L, x, z) < m) return L;
  return null;
}
const seaLevel = (x, z) => { const L = lakeAt(x, z); return L ? L.L : 0; };
// lacs dont le disque touche une zone carrée (pour les cartes)
function lakesIn(cx, cz, half) {
  const out = [];
  for (let i = Math.floor((cx - half) / CB) - 1; i <= Math.floor((cx + half) / CB) + 1; i++) for (let j = Math.floor((cz - half) / CB) - 1; j <= Math.floor((cz + half) / CB) + 1; j++) {
    const it = biomeCell(i, j); if (it) for (const L of it.lakes) if (Math.abs(L.x - cx) < half + L.r * 1.7 && Math.abs(L.z - cz) < half + L.r * 1.7) out.push(L);
  }
  return out;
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
const PS = { h: 0, rock: 0, posi: 0, cliff: 0, bt: 0, bm: 0, bj: 0, lake: 0 };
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
  // grande île à biome
  out.bt = out.bm = out.bj = out.lake = 0;
  const bi = biomeNear(x, z, 0);
  if (bi) {
    const bh = bShape(bi, x, z, _bo);
    if (bh > h) { h = bh; cliff = _bo.cliff; rock = Math.max(rock * (1 - _bo.w), _bo.rock); }
    const w = _bo.w; if (bi.bi === 0) out.bt = w; else if (bi.bi === 1) out.bm = w; else out.bj = w;
    out.lake = _bo.lake;
  }
  h = Math.max(h, -80);
  // posidonie : prairies sur le sable entre −3 et −28 m
  const pm = pfbm(x * 0.025 + 11, z * 0.025 - 4, 3) + pfbm(x * 0.09, z * 0.09, 2) * 0.25;
  out.posi = h < -2.5 && h > -30 ? smooth(0.0, 0.14, pm) * smooth(-2.5, -5, h) * smooth(-30, -24, h) * (1 - rock) * (1 - out.bt) : 0;   // pas de posidonie sous les tropiques
  out.h = h + out.posi * 0.6; out.rock = clamp(rock); out.cliff = cliff;
  return out;
}
const procH = (x, z) => procSample(x, z).h;
// le monde entier : grille de l'île de départ au centre, monde généré ailleurs
const inStart = (x, z) => Math.abs(x) < HN / 2 - 3 && Math.abs(z) < HN / 2 - 3;
function worldH(x, z) { return inStart(x, z) ? sampleGrid(HMAP, x, z) : procH(x, z); }
// ouvrier⟧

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
  skUnder: U.wfUnder, skDeep: U.wfDeep, skLvl: U.wfCamLvl,
  uW2G: { value: new THREE.Matrix3() }, mwK: { value: 0 }, cover: { value: 0.1 }, cOff: { value: new THREE.Vector2() }, metA: { value: new THREE.Vector3(0, 1, 0) }, metB: { value: new THREE.Vector3(0, 1, 0) }, metK: { value: 0 },
};
const SKY_GLSL = /* glsl */`
uniform vec3 top, hor, low, sunC, sunD, moonD, cloud, metA, metB; uniform float night, moonK, mwK, metK; uniform mat3 uW2G;
float mwH(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 17853.37); }
float mwN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mwH(i), mwH(i + vec2(1, 0)), f.x), mix(mwH(i + vec2(0, 1)), mwH(i + vec2(1, 1)), f.x), f.y); }
// Voie lactée : bande le long du plan galactique, bulbe vers le Sagittaire, grumeaux, Grand Rift (poussières) du Cygne au Sagittaire
vec3 milkyWay(vec3 d){
  vec3 g = uW2G * d; float b = asin(clamp(g.z, -1., 1.)), l = atan(g.y, g.x);
  float bulge = exp(-l * l / 0.22), w = 0.075 + 0.11 * bulge;
  float band = exp(-b * b / (w * w));
  if (band < 0.01) return vec3(0.);
  float n = mwN(vec2(l * 7., b * 16.)) * 0.55 + mwN(vec2(l * 19., b * 40.)) * 0.3 + mwN(vec2(l * 46., b * 90.)) * 0.15;
  float lane = exp(-pow((b - 0.012 - 0.03 * sin(l * 3.)) / (0.022 + 0.02 * n), 2.)) * smoothstep(-0.35, -0.05, l) * smoothstep(1.55, 1.1, l);
  float dust = smoothstep(0.55, 0.8, mwN(vec2(l * 11., b * 22.) + 7.)) * 0.5;
  float I = band * (0.35 + 0.9 * n * n) * (0.45 + 1.4 * bulge) * (1. - 0.8 * lane) * (1. - dust * band);
  return mix(vec3(0.72, 0.8, 1.), vec3(1., 0.86, 0.68), bulge) * I;
}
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
  if (mwK > 0.001 && y > 0.) c += milkyWay(d) * mwK * 0.07 * smoothstep(0., 0.3, y);
  // étoile filante : un trait qui s'efface par la queue
  if (metK > 0.) { vec3 ab = metB - metA; float tt = clamp(dot(d - metA, ab) / max(dot(ab, ab), 1e-6), 0., 1.);
    c += vec3(1., 0.95, 0.85) * smoothstep(0.0025, 0., length(d - metA - ab * tt)) * tt * tt * metK; }
  return c;
}`;
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1300, 48, 24), new THREE.ShaderMaterial({
  uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p.xyww; }',
  fragmentShader: /* glsl */`uniform float uTime, skUnder, skLvl, cover; uniform vec3 skDeep; uniform vec2 cOff; varying vec3 vD;
    ${SKY_GLSL}
    ${NOISE_GLSL}
    ${WATER_GLSL}
    void main(){
      vec3 d = normalize(vD), c = skyCol(d);
      // nuages : bancs étirés au-dessus de l'horizon
      if (d.y > 0.) {
        vec2 q = d.xz / (d.y + 0.12) * 2.2 - cOff;   // les bancs dérivent avec le vent
        float n = vn(q * 0.8) * 0.55 + vn(q * 1.9 + 3.) * 0.3 + vn(q * 4.7) * 0.15;
        // couverture : le seuil descend, les bancs s'élargissent et finissent par fermer le ciel
        float th = mix(0.6, 0.2, cover);
        float k = smoothstep(th, th + mix(0.22, 0.32, cover), n) * smoothstep(0.0, mix(0.25, 0.08, cover), d.y) * mix(0.8, 0.97, cover);
        vec3 cc = cloud * mix(1.08, 0.86, smoothstep(0.45, 0.95, n) * cover);   // dessous des nuages plus sombre
        c = mix(c, cc, k);
      }
      // étoiles : voir 02d-ciel-etoiles.js (vraie voûte céleste en points)
      if (skUnder > 0.5) c = uwScatter(d, (cameraPosition.y - skLvl) * 0.6, skDeep, sunD, sunC * 0.32);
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

// ──── 02c-biomes-modeles.js
// ════════════════════════════════════════════════════════════════════
//  Modèles des îles à biome, repris de Lisière : cocotier, palétuvier, géant de la jungle, fougère arborescente,
//  sapin (enneigé ou non), mélèze, fougère au sol, corail cerveau. Construits une seule fois (getBio()).
// ════════════════════════════════════════════════════════════════════
const palmTex = canvasTex(64, 256, (g, w, h) => {   // palme : nervure centrale, folioles qui retombent
  const r = mulberry32(91);
  g.strokeStyle = 'rgb(170,165,140)'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(32, 0); g.lineTo(32, h); g.stroke();
  for (let y = 6; y < h - 4; y += 4.5) {
    const L = 30 * (0.35 + 0.65 * Math.sin(Math.PI * (1 - y / h) * 0.9 + 0.2));
    for (const sd of [-1, 1]) { const v = 150 + r() * 90 | 0; g.fillStyle = `rgb(${v},${v},${v - 10})`; leafShape(g, 32, y, L, 2.2, sd * (1.2 + r() * 0.25)); }
  }
});
const fernTex = canvasTex(32, 128, (g, w, h) => {
  g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, 4); g.stroke();
  for (let y = 10; y < h - 6; y += 7) { const s = 0.35 + 0.65 * Math.sin(Math.PI * (h - y) / h); leafShape(g, w / 2, y, 14 * s, 3, -1.25); leafShape(g, w / 2, y, 14 * s, 3, 1.25); }
});
Object.assign(PAL, { tropic: ['#0f3018', '#2a6228', '#6aa83a'], mangrove: ['#1f4a28', '#3f7a3a', '#8ab45a'], lush: ['#1c4a1e', '#3f8a32', '#9cc84e'] });
Object.assign(BARK, { fir: { c0: '#24180f', c1: '#56402e', ridges: 8, ridgeAmp: 0.07 }, fern: { c0: '#2a2018', c1: '#5a4634', knob: 0.08 } });
Object.assign(LM, {
  palm: lam({ map: palmTex, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true }, { lw: 0.012, flutter: true, fakeNormal: true }),
  fernTree: lam({ map: fernTex, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true }, { lw: 0.03, flutter: true, fakeNormal: true }),
  fern: lam({ map: fernTex, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true }, { lw: 0.06, fakeNormal: true }),
});
LM.palm.shadowSide = LM.fernTree.shadowSide = THREE.DoubleSide;
Object.assign(LDM, { palm: depthMat(palmTex, 0.42, 0.012, true), fern: depthMat(fernTex, 0.5, 0.03, false) });

function bentPath(a, dir, L, k = 4, wob = 0.15, up = 0.15) {
  const pts = [a.clone()]; let p = a.clone(), d = dir.clone().normalize();
  for (let i = 1; i <= k; i++) { d.add(randUnit().multiplyScalar(wob)).add(V(0, up, 0)).normalize(); p = p.clone().addScaledVector(d, L / k); pts.push(p); }
  return pts;
}
function ribbon(gb, pts, w, c0, c1) {
  const b = gb.p.length / 3, n = pts.length;
  for (let k = 0; k < n; k++) {
    const p = pts[k], q = pts[Math.min(n - 1, k + 1)], o = pts[Math.max(0, k - 1)];
    const dir = q.clone().sub(o).normalize();
    let side = V(0, 1, 0).cross(dir); if (side.lengthSq() < 1e-4) side = V(1, 0, 0); side.normalize();
    const nrm = dir.clone().cross(side).normalize(); if (nrm.y < 0) nrm.negate();
    const f = k / (n - 1), c = c0.clone().lerp(c1, f), ww = w * (1 - f * 0.35);
    for (const sg of [-1, 1]) {
      const v = p.clone().addScaledVector(side, sg * ww / 2);
      gb.p.push(v.x, v.y, v.z);
      const nn = nrm.clone().multiplyScalar(0.6).add(V(0, 0.45, 0)).normalize();
      gb.n.push(nn.x, nn.y, nn.z); gb.uv.push(sg < 0 ? 0 : 1, 1 - f); gb.c.push(c.r, c.g, c.b);
    }
  }
  for (let k = 0; k < n - 1; k++) { const a = b + k * 2; gb.i.push(a, a + 1, a + 3, a, a + 3, a + 2); }
}
// cocotier : stipe arqué à anneaux, couronne de gaines fibreuses d'où partent les palmes (elles naissent DANS la couronne),
// jeunes palmes dressées au centre, palmes adultes qui retombent, grappe de noix sous la couronne
function makePalm() {
  const gb = new GB(), parts = [], H = R(5, 7.5), bend = V(R(-1, 1), 0, R(-1, 1)).normalize().multiplyScalar(R(1.0, 2.2));
  const pts = []; for (let i = 0; i <= 6; i++) { const f = i / 6; pts.push(V(bend.x * f * f, -0.25 + (H + 0.25) * f, bend.z * f * f)); }
  parts.push(barkTube(pts, t => 0.17 + 0.09 * Math.pow(1 - t, 6) - 0.02 * t, { seg: 9, n: 30, c0: '#7a654c', c1: '#a8916e', ridges: 0, knob: 0.03, seed: R(0, 50) }));
  const top = pts[6], tg = top.clone().sub(pts[5]).normalize();
  // couronne : renflement fibreux qui coiffe le stipe
  const crown = new THREE.SphereGeometry(0.26, 10, 8); crown.scale(1, 1.25, 1); crown.translate(top.x, top.y + 0.12, top.z); parts.push(colorize(crown, col('#6a5636')));
  for (let k = 0; k < 7; k++) { const a = k / 7 * 6.28, out = V(Math.cos(a), 0, Math.sin(a)), s0 = top.clone().addScaledVector(out, 0.12).add(V(0, -0.05, 0));
    parts.push(barkTube([s0, s0.clone().addScaledVector(out, 0.2).add(V(0, 0.18, 0)), s0.clone().addScaledVector(out, 0.3).add(V(0, 0.42, 0))], t => 0.07 * (1 - t * 0.6), { seg: 4, n: 3, c0: '#5e4a30', c1: '#8a7048', seed: k })); }
  for (let k = 0; k < 6; k++) { const a = k * 1.1 + R(-.3, .3); const b = new THREE.IcosahedronGeometry(0.14, 1); b.translate(top.x + Math.cos(a) * 0.24, top.y - 0.12 - (k % 2) * 0.12, top.z + Math.sin(a) * 0.24); parts.push(colorize(b, col(k % 2 ? '#5a4a2a' : '#7a6a30'))); }
  const dk = col('#3a6428'), lt = col('#8cb04a');
  const frond = (a, L, lift, droop, w, base) => {
    const out = V(Math.cos(a), 0, Math.sin(a)), p2 = [], s0 = top.clone().add(V(0, base, 0)).addScaledVector(out, 0.06);
    for (let j = 0; j <= 9; j++) { const t = j / 9; p2.push(s0.clone().addScaledVector(out, L * t).add(V(0, lift * Math.sin(t * 2.4) - t * t * droop, 0))); }
    ribbon(gb, p2, w, dk.clone().lerp(lt, 0.25), lt.clone());
    parts.push(barkTube(p2.slice(0, 4), t => 0.04 * (1 - t * 0.7), { seg: 4, n: 4, c0: '#6a7a3a', c1: '#9aaa5a', seed: a }));   // rachis
  };
  for (let k = 0; k < 14; k++) frond(k / 14 * 6.28 + R(-.15, .15), R(2.6, 3.3), R(0.5, 0.9), R(1.7, 2.4), R(0.75, 0.95), 0.18);   // palmes adultes
  for (let k = 0; k < 5; k++) frond(k / 5 * 6.28 + 0.3, R(1.4, 1.9), R(1.0, 1.4), R(0.2, 0.5), 0.55, 0.32);                       // jeunes palmes dressées
  parts.forEach(p => { if (p.attributes.uv) p.deleteAttribute('uv'); });
  return scaled({ trunk: mergeNI(parts), leaves: gb.build(), leafMat: LM.palm, leafDepth: LDM.palm });
}
// palétuvier : tronc court perché sur des racines-échasses arquées, houppier dense et bas
function makeMangrove() {
  const gb = new GB(), parts = [], H = R(2.4, 3.4), top = V(R(-.2, .2), H, R(-.2, .2));
  const look = { c0: '#463c30', c1: '#7a6a56', lichen: '#9a9a80', ridges: 4, ridgeAmp: 0.06 };
  parts.push(trunkGeo(wobble(V(0, 0.6, 0), top, 3, 0.15), 0.17, 0.1, look, { flare: 0 }));
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * 6.283 + R(-0.2, 0.2), y0 = R(0.55, 1.5), r = R(0.9, 1.8);
    const p0 = V(Math.cos(a) * 0.08, y0, Math.sin(a) * 0.08), mid = V(Math.cos(a) * r * 0.55, y0 + R(0.1, 0.35), Math.sin(a) * r * 0.55), p1 = V(Math.cos(a) * r, -0.45, Math.sin(a) * r);
    parts.push(barkTube([p0, mid, p1], t => lerp(0.065, 0.035, t), { seg: 5, n: 6, ...look, flare: 0, knob: 0.04, lichen: null }));
  }
  const clumps = [{ c: top.clone().add(V(0, 0.7, 0)), r: R(1.4, 1.7) }];
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * 6.283 + R(-0.3, 0.3), d = R(1.0, 1.6), c = V(top.x + Math.cos(a) * d, H + R(0.1, 0.6), top.z + Math.sin(a) * d);
    parts.push(limbGeo(top.clone().add(V(0, -0.3, 0)), c.clone().multiplyScalar(0.85), 0.08, 0.03, look, 0.2));
    clumps.push({ c, r: R(1.0, 1.3) });
  }
  const before = gb.p.length; canopy(gb, clumps, PAL.mangrove, 0.62, 22);
  const cy = H + 0.5; for (let j = before; j < gb.p.length; j += 3) gb.p[j + 1] = cy + (gb.p[j + 1] - cy) * 0.6;
  return scaled({ trunk: mergeNI(parts), leaves: gb.build() });
}
// géant tropical : fût élancé à contreforts, lianes, couronne haute
function makeJungleTree() {
  const gb = new GB(), parts = [], H = R(9, 13), seed = R(0, 50), lean = V(R(-.3, .3), 0, R(-.3, .3));
  const pts = [V(0, -0.35, 0), V(lean.x * 0.2, H * 0.3, lean.z * 0.2), V(lean.x * 0.6, H * 0.65, lean.z * 0.6), V(lean.x, H, lean.z)];
  const bark = { c0: '#5a4632', c1: '#9c8264', lichen: '#b4b08c', seed };
  parts.push(barkTube(pts, t => 0.62 - 0.28 * t, { ...bark, seg: 14, n: 16, flare: 2.4, flareN: 5, flareH: 0.16, ridges: 14, ridgeAmp: 0.03, knob: 0.05 }));
  const top = pts[3], clumps = [{ c: top.clone().add(V(0, 1.6, 0)), r: R(2.4, 2.9) }], ends = [];
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * 6.28 + R(-.3, .3), out = V(Math.cos(a), 0, Math.sin(a)), s0 = V(lean.x * 0.85, H * R(0.8, 0.9), lean.z * 0.85);
    const p = bentPath(s0, out.clone().add(V(0, 0.55, 0)), R(2.8, 3.8), 4, 0.12, 0.12);
    parts.push(barkTube(p, t => 0.2 * (1 - t * 0.6), { ...bark, seg: 6, n: 5 }));
    const e = p[p.length - 1]; clumps.push({ c: e.clone().add(V(0, 0.5, 0)), r: R(1.8, 2.3) }); ends.push(e);
  }
  for (const e of ends) {   // lianes
    const s0 = e.clone().add(V(R(-.6, .6), 0, R(-.6, .6))), g0 = V(s0.x * R(0.6, 1.1), -0.2, s0.z * R(0.6, 1.1)), lp = [];
    for (let j = 0; j <= 5; j++) { const t = j / 5; lp.push(s0.clone().lerp(g0, t).add(V(Math.sin(t * Math.PI) * R(0.2, 0.5), 0, 0))); }
    parts.push(barkTube(lp, () => 0.032, { seg: 4, n: 8, c0: '#2e4a22', c1: '#4e6a32', knob: 0.3 }));
  }
  canopy(gb, clumps, PAL.tropic, 1.25, 13);
  return scaled({ trunk: mergeNI(parts), leaves: gb.build() });
}
// fougère arborescente : stipe fibreux, couronne de crosses au sommet, frondes en arc qui naissent de la couronne
function makeTreeFern() {
  const gb = new GB(), parts = [], H = R(2.4, 4.2);
  const tip = V(R(-.3, .3), H, R(-.3, .3));
  parts.push(trunkGeo(wobble(V(0, -0.3, 0), tip, 3, 0.1), 0.2, 0.15, BARK.fern, { n: 10, flare: 0.9, flareN: 6, flareH: 0.2 }));
  const knob = new THREE.SphereGeometry(0.2, 9, 7); knob.scale(1, 0.8, 1); knob.translate(tip.x, tip.y + 0.04, tip.z); parts.push(colorize(knob, col('#4a3a26')));
  for (let k = 0; k < 4; k++) {   // crosses (jeunes frondes enroulées)
    const a = k * 1.6, c = tip.clone().add(V(Math.cos(a) * 0.1, 0.22, Math.sin(a) * 0.1)), t = new THREE.TorusGeometry(0.06, 0.022, 5, 10, Math.PI * 1.5);
    t.rotateY(a); t.translate(c.x, c.y, c.z); parts.push(colorize(t, col('#7a9a3a')));
  }
  const g0 = col('#3e7228'), g1 = col('#7ab048');
  const frond = (a, L, lift, droop, w) => {
    const out = V(Math.cos(a), 0, Math.sin(a)), s0 = tip.clone().add(V(0, 0.1, 0)).addScaledVector(out, 0.08), p2 = [];
    for (let j = 0; j <= 8; j++) { const t = j / 8; p2.push(s0.clone().addScaledVector(out, L * t).add(V(0, lift * Math.sin(t * 2.2) - t * t * droop, 0))); }
    ribbon(gb, p2, w, g0, g1);
  };
  for (let i = 0; i < 13; i++) frond(i / 13 * 6.28 + R(-.15, .15), R(1.6, 2.2), R(0.35, 0.6), R(0.9, 1.4), R(0.95, 1.15));
  for (let i = 0; i < 6; i++) frond(i / 6 * 6.28 + 0.5, R(1.0, 1.3), R(0.7, 0.9), R(0.1, 0.3), 0.75);
  parts.forEach(p => { if (p.attributes.uv) p.deleteAttribute('uv'); });
  return scaled({ trunk: mergeNI(parts), leaves: gb.build(), leafMat: LM.fernTree, leafDepth: LDM.fern });
}
function makeFir(snowy, larch = false) {
  const gb = new GB(), H = R(6.5, 9.5);
  const trunk = trunkGeo([V(0, -0.3, 0), V(0, H * 0.5, 0), V(0, H + 0.5, 0)], 0.25, 0.04, BARK.fir, { n: 8, flare: 0.9, flareN: 5 });
  const tiers = 14 + (rnd() * 4 | 0), dk = col(larch ? '#3e5222' : '#10241c'), md = col(larch ? '#6e8a30' : '#1e3e2e'), lt = col(larch ? '#b8c45a' : '#4a7050'), snow = col('#eef2f6');
  for (let k = 0; k < tiers; k++) {
    const f = k / (tiers - 1), y = 0.9 + f * (H - 0.6), rad = 1.55 * Math.pow(1 - f, 0.95) * R(0.9, 1.08) + 0.12;
    const n = Math.round((12 + rad * 22) * (larch ? 0.85 : 1));   // feuillage dense
    for (let i = 0; i < n; i++) {
      const a = R(0, 6.28), rr = rad * Math.sqrt(R(0.05, 1));   // jusqu'au tronc : on ne voit plus au travers
      const p = V(Math.cos(a) * rr, y + R(-0.2, 0.12) - rr * 0.38, Math.sin(a) * rr);
      const nrm = V(Math.cos(a) * 0.6, 0.8, Math.sin(a) * 0.6).normalize();
      const cn = V(Math.cos(a) * 0.45 + R(-.25, .25), 1, Math.sin(a) * 0.45 + R(-.25, .25)).normalize();
      const t = 0.12 + 0.45 * (rr / rad) + 0.2 * f + R(-0.1, 0.1);
      let c = t < 0.5 ? dk.clone().lerp(md, t * 2) : md.clone().lerp(lt, (t - 0.5) * 2);
      if (snowy && rr / rad > 0.45 && nrm.y > 0.6 && rnd() < 0.45) c = c.lerp(snow, R(0.35, 0.65));
      card(gb, p, cn, nrm, (larch ? 0.62 : 0.6) * R(0.85, 1.2), c);
    }
  }
  return scaled({ trunk, leaves: gb.build(), needles: true });
}
function makeFern() {
  const gb = new GB(), c = col('#6aa83c'), k = 7;
  for (let i = 0; i < k; i++) {
    const a = i / k * Math.PI * 2 + R(-.2, .2), el = R(0.3, 0.7), L = R(0.55, 0.75);
    const dir = V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), side = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(0.16);
    gb.quad(dir.clone().multiplyScalar(L), side, dir.clone().multiplyScalar(L), V(0, 1, 0), [c.clone().multiplyScalar(.5), c.clone().multiplyScalar(.5), c, c]);
  }
  const g = gb.build(); g.scale(1.8, 1.8, 1.8); return g;
}
function makeBrainCoral() {
  const g = new THREE.IcosahedronGeometry(0.3, 3), P = g.attributes.position, c = new Float32Array(P.count * 3), o = R(0, 50);
  for (let i = 0; i < P.count; i++) {
    let x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const ridge = Math.abs(Math.sin(noise(x * 4 + o, z * 4 + y * 3) * 9)), k = 1 + ridge * 0.06;
    x *= k; z *= k; y = (y < -0.05 ? -0.05 : y) * 0.7 * k;
    P.setXYZ(i, x, y, z); const v = 0.6 + ridge * 0.4; c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = v;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); g.computeVertexNormals(); return g.scale(2.2, 2.2, 2.2);
}
const CORAL_TROP = ['#e86a5a', '#f0a040', '#b65ad0', '#4ab8c8', '#f0d050', '#e8508a', '#7ad070'];
// prototypes (construits une fois, à la demande)
let BIO = null;
function getBio() {
  if (BIO) return BIO;
  const s0 = rnd; rnd = mulberry32(4242);
  BIO = {
    palm: [0, 1, 2].map(makePalm), jungle: [0, 1].map(makeJungleTree), treefern: [0, 1].map(makeTreeFern), mangrove: [0, 1, 2].map(makeMangrove),
    fir: [0, 1, 2].map(() => makeFir(false)), firSnow: [0, 1].map(() => makeFir(true)), larch: [0, 1].map(() => makeFir(false, true)),
    tbush: [makeBush(PAL.tropic, 0.7, 1.1), makeBush(PAL.lush, 0.6, 0.9)], fern: makeFern(), brain: makeBrainCoral(), branch: makeBranchCoral(), fan: makeFanCoral(),
  };
  rnd = s0; return BIO;
}

// ──── 02d-ciel-etoiles.js
// ════════════════════════════════════════════════════════════════════
//  Ciel étoilé : la vraie voûte vue de Méditerranée (~43° N), à la date et à l'heure du jeu.
//  • ~170 étoiles brillantes du catalogue (positions, magnitudes et couleurs réelles : Orion, la Grande Ourse,
//    Cassiopée, le triangle d'été, le Scorpion, la Polaire…) + ~9 000 étoiles faibles tirées au sort,
//    deux fois plus serrées dans la Voie lactée ;
//  • la Voie lactée elle-même (lueur, bulbe vers le Sagittaire, Grand Rift sombre) est peinte dans skyCol,
//    donc elle se reflète aussi dans l'eau ;
//  • la voûte tourne autour de la Polaire (temps sidéral) ; les étoiles s'allument une à une au crépuscule,
//    les plus brillantes d'abord ; elles scintillent et rougissent près de l'horizon, s'éteignent derrière
//    les nuages ; la lune noie les plus faibles ; étoiles filantes (bien plus nombreuses pendant les
//    Perséides en août et les Géminides en décembre).
// ════════════════════════════════════════════════════════════════════
const STARS = { lat: 43 * Math.PI / 180, day: 0, lastH: null, base: new Date(), met: null, metT: 20, lst: 0 };
// [ascension droite (h), déclinaison (°), magnitude, indice de couleur B-V]
const STAR_CAT = [
  [6.752, -16.72, -1.46, 0.0], [6.399, -52.70, -0.74, 0.15], [14.261, 19.18, -0.05, 1.23], [18.616, 38.78, 0.03, 0.0], [5.278, 46.0, 0.08, 0.8],
  [5.242, -8.20, 0.13, -0.03], [7.655, 5.22, 0.34, 0.42], [5.919, 7.41, 0.5, 1.85], [19.846, 8.87, 0.77, 0.22], [4.599, 16.51, 0.85, 1.54],
  [16.490, -26.43, 1.0, 1.83], [13.420, -11.16, 0.97, -0.23], [7.755, 28.03, 1.14, 1.0], [22.961, -29.62, 1.16, 0.09], [20.690, 45.28, 1.25, 0.09],
  [10.139, 11.97, 1.35, -0.11], [7.577, 31.89, 1.58, 0.03], [2.530, 89.26, 1.98, 0.6],
  // Grande Ourse
  [11.062, 61.75, 1.8, 1.07], [11.031, 56.38, 2.37, -0.02], [11.897, 53.69, 2.44, 0.0], [12.257, 57.03, 3.31, 0.08], [12.900, 55.96, 1.77, -0.02], [13.399, 54.93, 2.27, 0.02], [13.792, 49.31, 1.86, -0.1], [13.420, 54.99, 4.0, 0.16],
  [9.525, 51.68, 3.17, 0.46], [8.987, 48.04, 3.14, 0.19], [11.161, 44.5, 3.0, 1.14], [10.372, 41.5, 3.05, 1.6], [11.308, 33.09, 3.48, 1.4],
  // Orion
  [5.679, -1.94, 1.77, -0.21], [5.604, -1.20, 1.69, -0.18], [5.533, -0.30, 2.23, -0.22], [5.419, 6.35, 1.64, -0.22], [5.796, -9.67, 2.06, -0.17], [5.585, 9.93, 3.39, -0.16], [5.590, -5.91, 2.77, -0.24],
  // Cassiopée, Céphée
  [0.675, 56.54, 2.24, 1.17], [0.153, 59.15, 2.28, 0.34], [0.945, 60.72, 2.15, -0.15], [1.430, 60.24, 2.66, 0.13], [1.907, 63.67, 3.35, -0.15], [21.310, 62.59, 2.45, 0.22], [21.478, 70.56, 3.23, -0.22],
  // Cygne, Lyre, Aigle
  [20.370, 40.26, 2.23, 0.67], [20.770, 33.97, 2.48, 1.03], [19.750, 45.13, 2.87, -0.03], [19.512, 27.96, 3.08, 1.13], [18.835, 33.36, 3.52, 0.0], [18.982, 32.69, 3.25, -0.05], [18.746, 37.6, 4.3, 0.2],
  [19.771, 10.61, 2.72, 1.5], [19.922, 6.41, 3.71, 0.86], [19.425, 3.11, 3.36, 0.32], [19.090, 13.86, 2.99, 0.01],
  // Scorpion
  [17.560, -37.10, 1.62, -0.22], [17.622, -43.0, 1.86, 0.4], [16.006, -22.62, 2.29, -0.12], [16.091, -19.81, 2.62, -0.07], [16.836, -34.29, 2.29, 1.15], [17.708, -39.03, 2.39, -0.22],
  [16.598, -28.22, 2.82, -0.25], [16.353, -25.59, 2.89, 0.13], [15.981, -26.11, 2.89, -0.19], [16.864, -38.05, 3.0, -0.2], [17.202, -43.24, 3.33, 0.41], [17.793, -40.13, 3.03, 0.51], [16.910, -42.36, 3.62, 1.37],
  // Sagittaire (la théière)
  [18.403, -34.38, 1.85, -0.03], [18.921, -26.30, 2.05, -0.13], [19.044, -29.88, 2.6, 0.08], [18.350, -29.83, 2.7, 1.38], [18.466, -25.42, 2.81, 1.04], [18.097, -30.42, 2.99, 1.0], [18.761, -26.99, 3.17, -0.11], [19.116, -27.67, 3.32, 1.19],
  // Pégase, Andromède, Persée, Bélier, Baleine
  [23.079, 15.21, 2.48, -0.04], [23.063, 28.08, 2.42, 1.67], [0.221, 15.18, 2.83, -0.23], [0.140, 29.09, 2.06, -0.11], [21.736, 9.88, 2.38, 1.53], [22.717, 30.22, 2.94, 0.86],
  [1.162, 35.62, 2.05, 1.58], [2.065, 42.33, 2.1, 1.37], [0.656, 30.86, 3.27, 1.27], [3.405, 49.86, 1.8, 0.48], [3.136, 40.96, 2.1, -0.05], [3.964, 40.01, 2.89, -0.2], [3.715, 47.79, 3.0, -0.12],
  [2.120, 23.46, 2.0, 1.15], [1.911, 20.81, 2.64, 0.13], [0.727, -17.99, 2.04, 1.02], [3.038, 4.09, 2.54, 1.64],
  // Pléiades, Hyades, Taureau, Cocher, Gémeaux
  [3.791, 24.11, 2.87, -0.09], [3.819, 24.05, 3.62, -0.08], [3.749, 24.11, 3.7, -0.11], [3.763, 24.37, 3.87, -0.07], [3.772, 23.95, 4.18, -0.06], [3.753, 24.47, 4.3, -0.11], [3.822, 24.14, 5.05, -0.04],
  [4.477, 15.87, 3.53, 0.98], [4.382, 17.54, 3.76, 0.98], [4.330, 15.63, 3.65, 0.99], [5.438, 28.61, 1.65, -0.13], [5.627, 21.14, 3.0, -0.19],
  [5.992, 44.95, 1.9, 0.08], [5.995, 37.21, 2.62, -0.08], [5.033, 43.82, 2.99, 0.54], [5.109, 41.23, 3.17, 1.53],
  [6.629, 16.40, 1.93, 0.0], [6.383, 22.51, 2.88, 1.6], [7.335, 21.98, 3.53, 0.34], [6.732, 25.13, 2.98, 1.4], [7.068, 20.57, 3.79, 0.79],
  // Grand et Petit Chien, Hydre, Licorne
  [6.977, -28.97, 1.5, -0.21], [7.140, -26.39, 1.83, 0.68], [6.378, -17.96, 1.98, -0.23], [7.401, -29.30, 2.45, -0.08], [7.063, -23.83, 3.0, -0.11], [7.453, 8.29, 2.89, -0.1], [9.460, -8.66, 1.98, 1.44],
  // Lion, Vierge, Corbeau, Balance, Bouvier, Couronne
  [11.818, 14.57, 2.13, 0.09], [10.333, 19.84, 2.0, 1.13], [11.235, 20.52, 2.56, 0.12], [9.764, 23.77, 2.98, 0.8], [10.278, 23.42, 3.43, 0.31], [11.237, 15.43, 3.33, 0.0],
  [12.694, -1.45, 2.74, 0.36], [13.036, 10.96, 2.85, 0.94], [12.263, -17.54, 2.59, -0.11], [12.498, -23.40, 2.65, 0.89], [12.573, -23.40, 2.95, 1.33], [12.140, -22.62, 3.0, -0.05],
  [14.848, -16.04, 2.75, 0.15], [15.283, -9.38, 2.61, -0.11], [14.750, 27.07, 2.37, 0.97], [14.534, 38.31, 3.03, 0.19], [15.578, 26.71, 2.22, -0.02], [14.686, 13.73, 3.78, 0.05],
  // Hercule, Ophiuchus, Serpent, Dragon, Petite Ourse
  [16.504, 21.49, 2.77, 0.94], [16.688, 31.6, 2.81, 0.65], [17.244, 14.39, 3.48, 1.16], [17.251, 36.81, 3.16, 1.44], [16.715, 38.92, 3.48, 0.92],
  [17.582, 12.56, 2.08, 0.15], [17.173, -15.72, 2.43, 0.06], [16.239, -3.69, 2.73, 1.58], [16.619, -10.57, 2.56, 0.02], [17.725, 4.57, 2.77, 1.16], [15.738, 6.43, 2.63, 1.17],
  [17.943, 51.49, 2.23, 1.52], [17.507, 52.30, 2.79, 0.98], [19.209, 67.66, 3.07, 1.0], [16.400, 61.51, 2.74, 0.91], [14.073, 64.38, 3.65, -0.05], [12.558, 69.79, 3.85, -0.12],
  [14.845, 74.16, 2.08, 1.47], [15.345, 71.83, 3.0, 0.05], [16.766, 82.04, 4.23, 0.02], [17.537, 86.59, 4.36, 0.0], [15.734, 77.79, 4.32, 0.04],
  // Verseau, Capricorne, Poisson austral, Grue
  [21.526, -5.57, 2.9, 0.83], [22.096, -0.32, 2.95, 0.98], [21.784, -16.13, 2.85, 0.29], [20.350, -14.78, 3.05, 0.79], [22.137, -46.96, 1.74, -0.07], [22.711, -46.88, 2.1, 1.6],
  // Petit Lion, Lynx, Girafe, Lézard (pour remplir le nord)
  [9.351, 34.39, 3.14, 1.55], [10.889, 34.21, 3.83, 0.9], [4.901, 66.34, 4.03, 0.27],
];
const _r = Math.PI / 180, eqV = (raH, de) => V(Math.cos(de * _r) * Math.cos(raH * 15 * _r), Math.cos(de * _r) * Math.sin(raH * 15 * _r), Math.sin(de * _r));
const GAL = (() => {   // repère galactique (en coordonnées équatoriales) : centre, l = 90°, pôle nord
  const n = eqV(192.859 / 15, 27.128), c = eqV(266.405 / 15, -28.936), y = V().crossVectors(n, c);
  return new THREE.Matrix3().set(c.x, y.x, n.x, c.y, y.y, n.y, c.z, y.z, n.z);
})();
// B-V → couleur (température du corps noir), adoucie : à l'œil, seules les plus brillantes ont une teinte franche
function starRGB(bv, keep) {
  const T = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)), t = T / 100;
  let r = t <= 66 ? 1 : clamp(1.293 * Math.pow(t - 60, -0.1332)), g = t <= 66 ? clamp(0.39 * Math.log(t) - 0.632) : clamp(1.13 * Math.pow(t - 60, -0.0755)), b = t >= 66 ? 1 : t <= 19 ? 0 : clamp(0.543 * Math.log(t - 10) - 1.196);
  const m = Math.max(r, g, b); r /= m; g /= m; b /= m;
  return [lerp(1, r, keep), lerp(1, g, keep), lerp(1, b, keep)];
}
const starPts = (() => {
  const pos = [], col = [], mag = [], seed = [], rnd = mulberry32(4242), gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(TAU * rnd());
  const add = (v, m, bv, keep) => { pos.push(v.x, v.y, v.z); col.push(...starRGB(bv, keep)); mag.push(m); seed.push(rnd()); };
  for (const [ra, de, m, bv] of STAR_CAT) add(eqV(ra, de), m, bv, clamp(0.75 - m * 0.12, 0.35, 0.85));
  const _g = V();
  for (let i = 0; i < 9000; i++) {
    const m = 6.6 + Math.log10(lerp(Math.pow(10, -0.5 * 3.3), 1, rnd())) / 0.5;   // N(<m) ∝ 10^(0.5 m) : beaucoup de faibles, peu de brillantes
    let v;
    if (rnd() < 0.45) {   // dans le disque de la Voie lactée, plus épais vers le bulbe
      let l; do { l = (rnd() * 2 - 1) * Math.PI; } while (rnd() > 0.45 + 0.55 * Math.exp(-l * l / 0.5));
      const b = gauss() * (0.1 + 0.1 * Math.exp(-l * l / 0.35));
      v = _g.set(Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b)).applyMatrix3(GAL).clone();
    } else { const z = rnd() * 2 - 1, a = rnd() * TAU, s = Math.sqrt(1 - z * z); v = V(s * Math.cos(a), s * Math.sin(a), z); }
    add(v, m, clamp(0.6 + gauss() * 0.42, -0.3, 1.9), 0.4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('mag', new THREE.Float32BufferAttribute(mag, 1)); g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.wfTime, uLim: { value: -2 }, uK: { value: 0 }, uPx: { value: 1 } },
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, fog: false, vertexColors: true,
    vertexShader: /* glsl */`attribute float mag, seed; uniform float uTime, uLim, uK, uPx; varying vec3 vC; varying float vA, vHalo, vSz;
      ${NOISE_GLSL}
      void main(){
        vec3 d = normalize((modelMatrix * vec4(position, 0.)).xyz);
        float alt = d.y; vA = 0.;
        gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + d * 1000., 1.); gl_Position.z = gl_Position.w * 0.99999;
        if (alt < -0.01 || uK < 0.01) { gl_PointSize = 0.; return; }
        // extinction atmosphérique (masse d'air) : plus faibles et plus rouges vers l'horizon
        float air = 1. / (max(alt, 0.) + 0.025), m = mag + 0.22 * (min(air, 40.) - 1.);
        float vis = smoothstep(uLim + 0.4, uLim - 0.6, m) * smoothstep(-0.01, 0.04, alt);
        // nuages (mêmes bancs que le dôme)
        vec2 q = d.xz / (d.y + 0.12) * 2.2 + vec2(uTime * 0.006, 0.);
        float n = vn(q * 0.8) * 0.55 + vn(q * 1.9 + 3.) * 0.3 + vn(q * 4.7) * 0.15;
        vis *= 1. - smoothstep(0.5, 0.72, n) * smoothstep(0.0, 0.25, d.y);
        // scintillement : faible au zénith, fort près de l'horizon
        float amp = 0.12 + 0.5 * (1. - smoothstep(0.05, 0.6, alt));
        float tw = 1. + amp * ((vn(vec2(seed * 97., uTime * (6. + seed * 5.))) - 0.5) * 2.2);
        float f = pow(10., -0.4 * (m - 6.5));   // flux relatif à une étoile de magnitude 6,5
        vA = clamp(0.22 * pow(f, 0.45), 0., 3.) * vis * tw * uK;
        vHalo = smoothstep(2.5, -1.5, m);
        gl_PointSize = clamp(1.3 + 0.75 * (4.8 - m), 1.3, 7.) * uPx; vSz = gl_PointSize;
        vC = color * mix(vec3(1.), vec3(1., 0.8, 0.62), smoothstep(0.35, 0.02, alt));
      }`,
    fragmentShader: /* glsl */`varying vec3 vC; varying float vA, vHalo, vSz;
      void main(){ if (vA < 0.004) discard; vec2 p = gl_PointCoord - 0.5; float r2 = dot(p, p) * 4.;
        // petits points (1-2 px) : pleins ; gros : cœur gaussien + halo
        float a = mix(1., exp(-r2 * 4.5), smoothstep(2., 4.5, vSz)) + vHalo * 0.2 * exp(-r2 * 1.8);
        gl_FragColor = vec4(vC * a * vA, 1.); }`,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = -9; pts.matrixAutoUpdate = false; scene.add(pts);
  return pts;
})();
// Milky Way + étoiles filantes : uniformes du dôme (skyCol les lit aussi dans les reflets de l'eau)
const _stM = new THREE.Matrix4(), _stM3 = new THREE.Matrix3(), _stW2G = new THREE.Matrix3();
const _stP = V(), _stQ = V(), _stE = V(1, 0, 0), _stC1 = V(), _stC2 = V();
function updateStars(dt) {
  // date du jeu : aujourd'hui, + un jour à chaque minuit passé
  if (STARS.lastH !== null && TIME.h < STARS.lastH - 12) STARS.day++;
  if (STARS.lastH !== null && TIME.h > STARS.lastH + 12) STARS.day--;
  STARS.lastH = TIME.h;
  const date = new Date(STARS.base.getTime() + STARS.day * 864e5), y = date.getFullYear();
  const dEq = (Date.UTC(y, date.getMonth(), date.getDate()) - Date.UTC(y, 2, 20)) / 864e5;   // jours depuis l'équinoxe de printemps
  // temps sidéral local (h) : au soleil de midi de l'équinoxe, le point vernal est au méridien
  STARS.lst = ((TIME.h + 12 + dEq * 0.065710) % 24 + 24) % 24;
  const L = STARS.lst * 15 * _r, phi = STARS.lat;
  _stP.set(0, Math.sin(phi), -Math.cos(phi));   // pôle céleste : au nord (−z), à 43° de hauteur
  _stQ.set(0, Math.cos(phi), Math.sin(phi));    // équateur céleste au méridien, côté sud (+z)
  _stC1.copy(_stQ).multiplyScalar(Math.cos(L)).addScaledVector(_stE, -Math.sin(L));
  _stC2.copy(_stQ).multiplyScalar(Math.sin(L)).addScaledVector(_stE, Math.cos(L));
  _stM.makeBasis(_stC1, _stC2, _stP);   // équatorial → monde
  starPts.matrix.copy(_stM).setPosition(0, 0, 0); starPts.matrixWorld.copy(starPts.matrix);
  _stM3.setFromMatrix4(_stM); _stW2G.multiplyMatrices(_stM3, GAL).transpose(); skyU.uW2G.value.copy(_stW2G);
  // les étoiles s'allument au crépuscule, les plus brillantes d'abord ; la lune efface les plus faibles
  const nt = LIGHT.night, moon = skyU.moonK.value, under = U.wfUnder.value > 0.5;
  const mat = starPts.material.uniforms;
  mat.uK.value = under ? 0 : smooth(0.05, 0.35, nt);
  mat.uLim.value = lerp(-0.5, 6.4, Math.pow(nt, 1.6)) - moon * 0.6;
  try { mat.uPx.value = clamp(innerHeight * (S.quality / S.pixel) / 900, 0.7, 1.6); } catch (e) {}
  skyU.mwK.value = Math.pow(smooth(0.6, 1, nt), 2) * (1 - moon * 0.4);
  // étoiles filantes : rares, beaucoup plus vers le 12 août (Perséides) et le 14 décembre (Géminides)
  const near = (m, d) => { const t = Date.UTC(y, m, d), x = Math.abs(Date.UTC(y, date.getMonth(), date.getDate()) - t) / 864e5; return Math.exp(-x * x / 18); };
  const rate = 1 + 5 * Math.max(near(7, 12), near(11, 14));
  if (!STARS.met && nt > 0.8 && !under && (STARS.metT -= dt * rate) <= 0) {
    STARS.metT = 25 + Math.random() * 70;
    const az = Math.random() * TAU, el = 0.35 + Math.random() * 0.6, da = (Math.random() - 0.5) + (Math.random() < 0.5 ? 0 : Math.PI);
    const a = V(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    const dir = V(Math.cos(az + Math.PI / 2 + da), -0.3 - Math.random() * 0.4, Math.sin(az + Math.PI / 2 + da)).normalize();
    STARS.met = { a, dir, L: 0.15 + Math.random() * 0.3, T: 0.4 + Math.random() * 0.6, f: 0 };
  }
  if (STARS.met) {
    const m = STARS.met; m.f += dt / m.T;
    if (m.f >= 1 || under) { STARS.met = null; skyU.metK.value = 0; }
    else {
      skyU.metA.value.copy(m.a).addScaledVector(m.dir, m.L * Math.max(0, m.f - 0.35)).normalize();
      skyU.metB.value.copy(m.a).addScaledVector(m.dir, m.L * m.f).normalize();
      skyU.metK.value = Math.sin(Math.PI * m.f) * 1.4;
    }
  }
}

// ──── 02e-fonds-marins.js
// ════════════════════════════════════════════════════════════════════
//  Fonds marins de Méditerranée : modèles des êtres fixés et des coquillages.
//  Géométries claires (blanc + nuances en couleurs de sommets) : la teinte vient de chaque instance,
//  sauf pour la grande nacre et les coquillages qui portent leurs propres couleurs.
//  • étoile de mer (échinaster : bras ronds effilés, tubercules), • grande nacre (Pinna nobilis : deux valves
//    en éventail, côtes et écailles), • éponges (tubes bosselés à lèvre, et axinelles ramifiées),
//  • corail rouge (petit buisson, polypes clairs), • gorgone (éventail dense dans un plan, qui ondule),
//  • coquillages : coquille Saint-Jacques, rocher épineux (murex), cérithe, porcelaine, patelle, palourde.
// ════════════════════════════════════════════════════════════════════
// tube le long d'une polyligne, rayon variable ; pointe fermée si le dernier rayon vaut 0
function tubeGeo(pts, rads, seg = 6, colFn = null) {
  const pos = [], cl = [], idx = [], N = pts.length, up = V(0, 1, 0), T = V(), Nn = V(), B = V(), q = V();
  for (let i = 0; i < N; i++) {
    T.copy(pts[Math.min(N - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]).normalize();
    Nn.crossVectors(T, Math.abs(T.y) > 0.95 ? V(1, 0, 0) : up).normalize(); B.crossVectors(Nn, T);
    for (let k = 0; k < seg; k++) {
      const a = k / seg * TAU; q.copy(pts[i]).addScaledVector(Nn, Math.cos(a) * rads[i]).addScaledVector(B, Math.sin(a) * rads[i]);
      pos.push(q.x, q.y, q.z); const c = colFn ? colFn(i / (N - 1), a, q) : 1; cl.push(...(typeof c === 'number' ? [c, c, c] : [c.r, c.g, c.b]));
    }
  }
  for (let i = 0; i < N - 1; i++) for (let k = 0; k < seg; k++) { const a = i * seg + k, b = i * seg + (k + 1) % seg, c = a + seg, d = b + seg; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setIndex(idx);
  g.computeVertexNormals(); return g;
}
// géométrie paramétrique (u, v ∈ [0, 1]) → { p, c }
function paramGeo(nu, nv, f) {
  const pos = [], cl = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const r = f(i / nu, j / nv); pos.push(r.p.x, r.p.y, r.p.z); cl.push(r.c.r, r.c.g, r.c.b); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setIndex(idx);
  g.computeVertexNormals(); return g;
}
const shadeGeo = (g, fn) => { g = g.index ? g.toNonIndexed() : g; if (g.attributes.uv) g.deleteAttribute('uv'); const p = g.attributes.position, a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const c = fn(p.getX(i), p.getY(i), p.getZ(i)); const v = typeof c === 'number' ? [c, c, c] : [c.r, c.g, c.b]; a[i * 3] = v[0]; a[i * 3 + 1] = v[1]; a[i * 3 + 2] = v[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const mergeAll = parts => mergeNI(parts.map(g => { if (g.attributes.uv) g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; }));
const _gc = (r, g, b) => new THREE.Color(r, g, b);
LM.gorg = lam({ vertexColors: true }, { sway: 0.035 });

// ── étoile de mer : disque bombé + 5 bras ronds qui s'effilent, pointes un peu relevées, tubercules plus clairs
function makeStarfish() {
  const parts = [shadeGeo(new THREE.SphereGeometry(0.05, 12, 6, 0, TAU, 0, Math.PI / 2).scale(1, 0.55, 1), (x, y, z) => 0.92 + (noise(x * 90, z * 90) > 0.25 ? 0.22 : 0))];
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * TAU + R(-0.12, 0.12), L = R(0.15, 0.19), bend = R(-0.5, 0.5), curl = R(0, 0.04), pts = [], rads = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8, aa = a + bend * t * t * 0.6, d = 0.02 + L * t;
      pts.push(V(Math.cos(aa) * d, 0.016 + 0.006 * Math.sin(Math.PI * t) + curl * t * t * t, Math.sin(aa) * d)); rads.push(i === 8 ? 0.004 : 0.03 * (1 - 0.72 * t) + 0.004); }
    parts.push(tubeGeo(pts, rads, 7, (t, an, q) => { const dorsal = Math.sin(an) > -0.2; return (dorsal ? 0.95 : 0.55) * (noise(q.x * 120, q.z * 120 + k) > 0.3 && dorsal ? 1.18 : 1) * (1 + t * 0.08); }));
  }
  return mergeAll(parts).scale(1.5, 1.2, 1.5);
}
// ── grande nacre (Pinna nobilis) : deux valves en éventail plantées dans le sable, pointe en bas, bord arrondi,
//    côtes rayonnantes à écailles, bandes de croissance ; brun-orangé, intérieur nacré au bâillement
function nacreGeo() {
  const H = 0.62, brownD = col('#5a3a28'), brownL = col('#a8724a'), rim = col('#c89a6a'), nacre = col('#d8cfc0');
  const valve = side => paramGeo(16, 18, (u, v) => {
    const w = 2 * v - 1, W = 0.17 * Math.pow(Math.sin(Math.min(1, u * 1.1) * Math.PI / 2), 0.75), y = u * H * (1 - 0.16 * w * w);
    const bul = 0.05 * Math.sqrt(Math.max(0, 1 - w * w)) * Math.pow(u, 0.6), rib = 0.005 * Math.abs(Math.sin(w * 11)) * u, scale = 0.004 * Math.max(0, Math.sin(u * 46)) * u;
    const z = side * (0.005 + bul + rib + scale);
    const band = 0.5 + 0.5 * Math.sin(u * 46 + w * 2), c = brownD.clone().lerp(brownL, band * 0.6 + u * 0.3).lerp(rim, Math.pow(u, 6) * 0.7);
    if (u > 0.96) c.lerp(nacre, 0.5);
    return { p: V(w * W, y, z), c };
  });
  const a = valve(1), b = valve(-1); { const ix = b.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } b.computeVertexNormals(); }
  return mergeAll([a, b]).translate(0, -0.08, 0);
}
// ── éponges : tubes bosselés évasés en lèvre, creux sombres, surface piquetée de pores ; buissons d'axinelles
function makeTubeSponge() {
  const parts = [shadeGeo(new THREE.SphereGeometry(0.13, 10, 6, 0, TAU, 0, Math.PI / 2).scale(1, 0.4, 1), () => 0.8)];
  for (let i = 0, n = 3 + (rnd() * 4 | 0); i < n; i++) {
    const a = R(0, TAU), d = i ? R(0.05, 0.13) : 0, h = R(0.22, 0.55), r = R(0.04, 0.07), x = Math.cos(a) * d, z = Math.sin(a) * d, ph = R(0, TAU), prof = [];
    for (let k = 0; k <= 8; k++) { const t = k / 8; prof.push(new THREE.Vector2(r * (1 + 0.14 * Math.sin(t * 9 + ph) + 0.18 * t * t) * (k === 0 ? 1.2 : 1), t * h)); }
    prof.push(new THREE.Vector2(r * 1.05, h + 0.01), new THREE.Vector2(r * 0.72, h - 0.005), new THREE.Vector2(r * 0.6, h - 0.08));   // lèvre puis paroi intérieure
    const t = new THREE.LatheGeometry(prof, 10).rotateZ(R(-0.18, 0.18)).translate(x, -0.03, z);
    parts.push(shadeGeo(t, (px, py, pz) => { const inner = Math.hypot(px - x, pz - z) < r * 0.75 && py > h - 0.1; return inner ? 0.28 : (0.82 + 0.12 * py / h) * (noise(px * 160, py * 160 + pz * 90) > 0.35 ? 0.78 : 1); }));
  }
  return mergeAll(parts).scale(1.4, 1.4, 1.4);
}
function makeBranchSponge() {   // axinelle : branches cylindriques souples, bouts arrondis
  const parts = [];
  const grow = (p, d, L, r, lvl) => {
    const pts = [p.clone()], rads = [r]; let q = p.clone(), dd = d.clone();
    for (let i = 1; i <= 4; i++) { dd.add(V(R(-0.15, 0.15), 0.12, R(-0.15, 0.15))).normalize(); q = q.clone().addScaledVector(dd, L / 4); pts.push(q); rads.push(r * (1 - i * 0.04)); }
    if (lvl >= 2 || rnd() < 0.2) { pts.push(q.clone().addScaledVector(dd, r * 0.8)); rads.push(0.002); }
    parts.push(tubeGeo(pts, rads, 6, (t, an, v) => 0.8 + 0.2 * t * (noise(v.x * 140, v.y * 140) > 0.3 ? 0.7 : 1)));
    if (lvl < 2 && rads[rads.length - 1] > 0.003) for (const s of [-1, 1]) grow(q, dd.clone().add(V(s * R(0.3, 0.6), 0.3, R(-0.3, 0.3))).normalize(), L * R(0.65, 0.85), r * 0.85, lvl + 1);
  };
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + R(-0.4, 0.4); grow(V(Math.cos(a) * 0.03, -0.03, Math.sin(a) * 0.03), V(Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35).normalize(), R(0.2, 0.28), 0.028, 0); }
  return mergeAll(parts).scale(1.4, 1.4, 1.4);
}
// ── corail rouge : buisson trapu à rameaux tortueux, polypes blancs (couleur > 1 : ils ressortent rose pâle)
function makeBranchCoral() {
  const parts = [];
  const grow = (p, d, L, r, lvl) => {
    const pts = [p.clone()], rads = [r]; let q = p.clone(), dd = d.clone();
    for (let i = 1; i <= 3; i++) { dd.add(V(R(-0.3, 0.3), 0.1, R(-0.3, 0.3))).normalize(); q = q.clone().addScaledVector(dd, L / 3); pts.push(q); rads.push(r * (1 - i * 0.09)); }
    parts.push(tubeGeo(pts, rads, 5, t => 0.72 + 0.1 * lvl + 0.08 * t));
    for (let i = 0; i < 2; i++) { const pp = pts[1 + i].clone().add(randUnit().multiplyScalar(r * 1.1)); parts.push(shadeGeo(new THREE.OctahedronGeometry(r * 0.55, 0).translate(pp.x, pp.y, pp.z), () => 2.6)); }
    if (lvl >= 3) { parts.push(shadeGeo(new THREE.OctahedronGeometry(r * 0.9, 0).translate(q.x, q.y, q.z), () => 2.4)); return; }
    for (let i = 0, n = 2 + (rnd() < 0.35 ? 1 : 0); i < n; i++) grow(q, dd.clone().add(randUnit().multiplyScalar(0.8)).add(V(0, 0.35, 0)).normalize(), L * R(0.6, 0.85), r * 0.72, lvl + 1);
  };
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + R(-.4, .4); grow(V(0, -0.04, 0), V(Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5).normalize(), R(0.1, 0.16), 0.022, 0); }
  return mergeAll(parts).scale(1.3, 1.3, 1.3);
}
// ── gorgone (Paramuricea) : éventail dense dans un plan, rameaux fins qui se courbent vers le haut,
//    tronc sombre à la base, bouts plus clairs (polypes)
function makeFanCoral() {
  const parts = [];
  const grow = (p, a, L, r, lvl) => {
    const pts = [p.clone()], rads = [r]; let q = p.clone(), aa = a;
    for (let i = 1; i <= 2; i++) { aa += (0 - aa) * 0.04 + R(-0.08, 0.08); q = q.clone().add(V(Math.sin(aa) * L / 2, Math.cos(aa) * L / 2, R(-0.012, 0.012))); pts.push(q); rads.push(r * (1 - i * 0.1)); }
    const last = lvl >= 6;
    if (last) { pts.push(q.clone().add(V(Math.sin(aa) * 0.02, Math.cos(aa) * 0.02, 0))); rads.push(0.001); }
    parts.push(tubeGeo(pts, rads, 4, t => lvl === 0 ? 0.55 + 0.2 * t : last ? 0.95 + 0.25 * t : 0.75 + 0.035 * (lvl + t)));
    if (last) return;
    const spread = lvl < 3 ? R(0.55, 0.8) : R(0.2, 0.35);
    for (const s of [-1, 1]) grow(q, aa + s * spread, L * R(0.78, 0.9), r * 0.8, lvl + 1);
  };
  grow(V(0, -0.05, 0), R(-0.1, 0.1), 0.09, 0.012, 0);
  return mergeAll(parts).scale(2.3, 2.3, 2.3);
}

// ════════════════════════════════════════════════════════════════════
//  Coquillages (vides ou habités, couleurs propres ; l'instance n'apporte qu'une nuance)
// ════════════════════════════════════════════════════════════════════
// coquille Saint-Jacques : valve en éventail à côtes rayonnantes, deux oreillettes, bandes de couleur
function shellPecten() {
  const cA = col('#e8b89a'), cB = col('#b8583a'), cC = col('#f4e4d0');
  const v = paramGeo(18, 10, (u, s) => {
    const th = (u * 2 - 1) * 1.15, r = s * 0.1, rib = 0.0045 * Math.pow(Math.abs(Math.cos(th * 8)), 0.6) * s;
    const p = V(Math.sin(th) * r, 0.014 * Math.sqrt(Math.max(0, 1 - s * s * 0.95)) * (1 - Math.abs(th) * 0.25) + rib, -Math.cos(th) * r + 0.06);
    const c = cA.clone().lerp(cB, (Math.sin(s * 22) > 0.4 ? 0.6 : 0.1) + Math.abs(Math.cos(th * 8)) * 0.15).lerp(cC, s < 0.15 ? 0.5 : 0);
    return { p, c };
  });
  const ear = s => shadeGeo(new THREE.BufferGeometry().setFromPoints([V(0, 0.004, 0.06), V(s * 0.035, 0.002, 0.065), V(s * 0.03, 0.003, 0.045)]).toNonIndexed(), () => col('#d8a080'));
  const e1 = ear(1), e2 = ear(-1); e1.computeVertexNormals(); e2.computeVertexNormals();
  return mergeAll([v, e1, e2]).translate(0, 0, -0.03);
}
// coquille en spirale le long d'un axe : murex (épines), cérithe (haute, tours étagés)
function spiralShell({ turns = 5, H = 0.12, R0 = 0.035, taper = 0.85, spines = 0, c0 = '#d8c4a8', c1 = '#8a6a50', bands = 0, canal = 0.9 }) {
  const pts = [], rads = [], N = turns * 12, A = col(c0), B = col(c1);
  let y = 0;   // chaque tour monte d'un peu moins que l'épaisseur du tube : les tours se touchent, jusqu'à la pointe
  for (let i = 0; i <= N; i++) { const t = i / N, a = t * turns * TAU, rr = R0 * Math.pow(1 - t, taper) + 0.0012;
    if (i) y += rr * 1.15 / 12; pts.push(V(Math.cos(a) * rr * 0.75, y, Math.sin(a) * rr * 0.75)); rads.push(rr * 0.66); }
  const parts = [tubeGeo(pts, rads, 7, (t, an, q) => A.clone().lerp(B, bands ? 0.5 + 0.5 * Math.sin(an * 2 + t * bands) : t * 0.6).multiplyScalar(0.9 + 0.2 * (noise(q.x * 200, q.y * 200) > 0.3 ? 1 : 0)))];
  parts.push(tubeGeo([V(0, 0.002, 0), V(0, -R0 * canal * 0.5, R0 * 0.1), V(0, -R0 * canal, R0 * 0.25)], [R0 * 0.38, R0 * 0.2, 0.002], 6, () => A));   // canal siphonal
  for (let k = 0; k < spines; k++) { const t = 0.1 + 0.5 * k / spines, a = t * turns * TAU + 0.6, rr = R0 * Math.pow(1 - t, taper);
    const b = V(Math.cos(a) * rr * 1.1, pts[Math.round(t * N)].y, Math.sin(a) * rr * 1.1), e = b.clone().add(V(Math.cos(a) * rr * 0.9, rr * 0.5, Math.sin(a) * rr * 0.9));
    parts.push(tubeGeo([b, e], [rr * 0.18, 0.001], 4, () => B)); }
  return mergeAll(parts).rotateX(-Math.PI / 2 + 0.25).translate(0, 0.02, 0);
}
// porcelaine : ovoïde lisse et brillante, tachetée, fente dentée dessous
function shellCowrie() {
  const g = new THREE.SphereGeometry(0.035, 14, 10).scale(1.45, 0.8, 1);
  return shadeGeo(g, (x, y, z) => y < -0.018 ? (Math.abs(z) < 0.004 ? col('#3a2a20') : col('#f0e4d0')) : col('#c8955a').lerp(col('#f2e0c4'), noise(x * 220, z * 220) > 0.25 ? 0.8 : 0.1).lerp(col('#7a4a2a'), Math.abs(z) < 0.006 && y > 0.02 ? 0.5 : 0)).translate(0, 0.022, 0);
}
// patelle : cône bas à côtes, sur les rochers peu profonds
function shellLimpet() {
  const g = new THREE.ConeGeometry(0.045, 0.028, 16, 2).translate(0.006, 0.012, 0);
  { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), d = Math.hypot(p.getX(i), p.getZ(i)); const k = 1 + 0.12 * Math.abs(Math.sin(a * 8)); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); if (d > 0.04) p.setY(i, p.getY(i) + 0.002 * Math.sin(a * 8)); } }
  return shadeGeo(g, (x, y, z) => col('#9a9080').lerp(col('#5a5048'), Math.abs(Math.sin(Math.atan2(z, x) * 8)) * 0.5).lerp(col('#d8d0c0'), y > 0.022 ? 0.6 : 0));
}
// palourde / tellines : petite valve ovale lisse, stries concentriques
function shellClam() {
  const A = col('#e8dcc8'), B = col('#a8886a');
  return paramGeo(14, 8, (u, s) => {
    const th = u * TAU, r = s, x = Math.cos(th) * r * 0.045, z = Math.sin(th) * r * 0.035;
    return { p: V(x, 0.012 * (1 - r * r), z), c: A.clone().lerp(B, Math.sin(r * 26) > 0.5 ? 0.5 : 0.1) };
  });
}
const SHELLS = (() => { let k = null; return () => k || (k = {
  pecten: shellPecten(), murex: spiralShell({ turns: 4, H: 0.08, R0: 0.034, taper: 1.3, spines: 7, canal: 2.4, c0: '#d6c2a4', c1: '#8a6a4a' }),
  cerithe: spiralShell({ turns: 9, H: 0.12, R0: 0.022, taper: 0.9, c0: '#b8a890', c1: '#5a4a3a', bands: 9 }),
  cowrie: shellCowrie(), limpet: shellLimpet(), clam: shellClam(),
}); })();
// ── dessus des rochers immergés : carte des hauteurs de chaque modèle (y max par case, en local), pour y poser
//  des cystoseires, des étoiles de mer, et y faire vivre des crabes (SEA_TOPS, voir 07b)
const SEA_TOPS = [];
function rockTopMap(geo) {
  if (geo.userData.top) return geo.userData.top;
  geo.computeBoundingBox(); const b = geo.boundingBox, N = 10, m = new Float32Array(N * N).fill(-1e9), p = geo.attributes.position;
  const W = b.max.x - b.min.x + 1e-6, D = b.max.z - b.min.z + 1e-6;
  for (let i = 0; i < p.count; i++) { const u = Math.min(N - 1, Math.floor((p.getX(i) - b.min.x) / W * N)), v = Math.min(N - 1, Math.floor((p.getZ(i) - b.min.z) / D * N)), k = v * N + u; if (p.getY(i) > m[k]) m[k] = p.getY(i); }
  return (geo.userData.top = { b, N, m, W, D });
}
// hauteur (monde) du dessus du rocher o (instance de geo) en (x, z), ou null hors du rocher
function rockTopAt(geo, o, x, z) {
  const T = rockTopMap(geo), dx = (x - o.x) / o.s, dz = (z - o.z) / o.s, c = Math.cos(o.ry || 0), sn = Math.sin(o.ry || 0);
  const lx = dx * c - dz * sn, lz = dx * sn + dz * c, u = Math.floor((lx - T.b.min.x) / T.W * T.N), v = Math.floor((lz - T.b.min.z) / T.D * T.N);
  if (u < 1 || v < 1 || u > T.N - 2 || v > T.N - 2) return null;
  const y = T.m[v * T.N + u]; return y < -1e8 ? null : o.y + y * o.s * (o.sy ?? 1);
}
// décor posé sur les rochers d'une liste (par modèle) ; keep : retenir les dessus pour les crabes
function seaRockDecor(lists, geos, rand, out, keep) {
  lists.forEach((l, i) => { const geo = geos[i]; for (const o of l) {
    if (o.s < 0.8 || rand() > 0.6) continue;
    const top = rockTopAt(geo, o, o.x, o.z); if (top == null || top > -1.2) continue;
    if (keep && o.s > 1.1) SEA_TOPS.push({ x: o.x, y: top, z: o.z, r: o.s * 0.42, o, geo });
    const n = 1 + Math.floor(rand() * 4);
    for (let k = 0; k < n; k++) {
      const a = rand() * TAU, d = rand() * o.s * 0.45, x = o.x + Math.cos(a) * d, z = o.z + Math.sin(a) * d, y = rockTopAt(geo, o, x, z);
      if (y == null || y < top - o.s * 0.35) continue;
      if (rand() < 0.72) out.algae.push({ x, y: y - 0.03, z, s: 0.6 + rand() * 0.6, ry: rand() * TAU, c: tone('#ffffff', 0.15) });
      else out.stars.push({ x, y: y + 0.005, z, s: 0.8 + rand() * 0.45, ry: rand() * TAU, c: C(CORAL_MED.etoile[Math.floor(rand() * 4)]).multiplyScalar(0.85 + rand() * 0.25) });
    }
  } });
}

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
    sh.vertexShader = 'varying vec3 vWN; attribute vec4 aMask, aBio; varying vec4 vM, vB;\n' + sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vWN = objectNormal; vM = aMask; vB = aBio;');
    sh.fragmentShader = `varying vec3 vWN; varying vec4 vM, vB; uniform sampler2D tVeg, tDetail; uniform vec3 uMap; uniform float uBump;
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
        veg = mix(veg, cDry, smoothstep(0.5, 0.85, n2 * 0.7 + n3 * 0.3) * 0.75 * (1. - vB.x - vB.z));
        // biomes : tropiques (vert franc), montagne (alpages), jungle (vert sombre, humide)
        veg = mix(veg, mix(vec3(0.42, 0.6, 0.24), vec3(0.28, 0.46, 0.16), smoothstep(0.3, 0.7, n1)), vB.x);
        veg = mix(veg, mix(vec3(0.46, 0.56, 0.28), vec3(0.32, 0.42, 0.2), smoothstep(0.35, 0.75, n1 * 0.6 + n2 * 0.4)), vB.y);
        veg = mix(veg, mix(vec3(0.2, 0.34, 0.13), vec3(0.13, 0.25, 0.1), smoothstep(0.3, 0.7, n1)), vB.z);
        vec3 L = mix(cSoil, veg, smoothstep(0.16, 0.42, n1 * 0.45 + n2 * 0.55 + 0.05));
        // sous les arbres : litière d'aiguilles, plus sombre
        float lit = clamp(VG.r * 1.6, 0., 1.);
        L = mix(L, cNeedle * (0.9 + 0.2 * n3), lit * 0.75);
        L = mix(L, cPath * (0.92 + 0.12 * n4), M.b);
        float beach = smoothstep(2.0 + vB.x * 1.2, 0.9, h + (n2 - 0.5) * 1.2) * (1. - M.a * 0.85) * (1. - vB.w);
        vec3 sandC = mix(cSand, vec3(0.96, 0.92, 0.82), vB.x);
        sandC = mix(sandC, vec3(0.36, 0.3, 0.22), vB.z);   // vase de mangrove
        sandC = mix(sandC, vec3(0.62, 0.6, 0.56), vB.y);   // galets
        L = mix(L, sandC * (0.94 + 0.1 * n3), beach);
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
        lime = mix(lime, vec3(0.36, 0.33, 0.31) * (0.85 + 0.3 * n3), vB.x);                  // basalte
        lime = mix(lime, mix(vec3(0.6, 0.59, 0.57), vec3(0.4, 0.4, 0.4), smoothstep(0.4, 0.8, strata)), vB.y);   // granite
        lime = mix(lime, mix(vec3(0.33, 0.36, 0.27), vec3(0.24, 0.3, 0.18), n3), vB.z);   // roche moussue
        float rk = smoothstep(0.3, 0.52, slope + (n2 - 0.5) * 0.2 + M.a * 0.08) * (1. - M.b * 0.9);   // le sentier reste en terre battue
        L = mix(L, lime, rk);
        // neige au-dessus de ~115 m (moins sur les parois raides) ; fond des lacs vaseux
        float snow = vB.y * smoothstep(108., 126., h + (n1 - 0.5) * 14.) * (1. - smoothstep(0.55, 0.85, slope) * 0.7);
        L = mix(L, vec3(0.93, 0.95, 0.97) * (0.94 + 0.06 * n3), snow);
        L = mix(L, vec3(0.3, 0.32, 0.26) * (0.9 + 0.2 * n2), smoothstep(0.6, 1., vB.w));
        // masque du détail : gravier (sentier, sable, calcaire), litière (sous les arbres)
        gM = vec4(clamp(max(max(M.b, beach * 0.55), rk * 0.6), 0., 1.), lit, 0., 0.);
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
        rock = mix(rock, mix(mix(vec3(0.85, 0.52, 0.48), vec3(0.92, 0.74, 0.5), n2), vec3(0.62, 0.5, 0.66), smoothstep(0.6, 0.9, n4)), vB.x);   // corail
        S = mix(S, vec3(0.97, 0.94, 0.86) * (0.92 + 0.1 * n2), vB.x * (1. - rr));      // sable corallien
        S = mix(S, vec3(0.45, 0.4, 0.3) * (0.9 + 0.2 * n2), vB.z * smoothstep(-4., -0.5, h) * (1. - rr));   // vase
        S = mix(S, rock, rr);
        S = mix(S, cMatte * (0.8 + 0.4 * n3), M.g * (1. - rr));
        S *= 0.93 + 0.14 * texture2D(tDetail, wp.xz * 0.2).g;   // grains et graviers sur le sable
        // ── plage : rides de vent, grains, laisse de posidonie en haut de plage, sable mouillé qui suit le va-et-vient
        { float sb = beach * (1. - rk) * (1. - M.b), fl = smoothstep(0.22, 0.06, slope), bm = vB.y + vB.z;
          float dry = smoothstep(0.45, 0.85, h);
          float rw = sin(dot(wp.xz, vec2(0.62, 0.78)) * 6.8 + n2 * 9. + n3 * 1.8) * 0.5 + 0.5;
          L *= 1. + sb * fl * dry * (rw - 0.5) * 0.09 * smoothstep(0.25, 0.6, n1 + 0.15);
          float gr = vn(wp.xz * 19.), gr2 = vn(wp.xz * 43. + 5.);
          L *= 1. + sb * (smoothstep(0.74, 0.86, gr) * 0.09 - smoothstep(0.24, 0.12, gr2) * 0.12);
          L = mix(L, vec3(0.97, 0.95, 0.9), sb * smoothstep(0.88, 0.96, gr2) * 0.4 * (1. - bm));   // éclats de coquillages
          float wr = smoothstep(0.16, 0.02, abs(h - 0.82 - (n2 - 0.5) * 0.35)) * smoothstep(0.42, 0.7, n3 * 0.55 + vn(wp.xz * 0.8 + 3.) * 0.45);
          L = mix(L, mix(vec3(0.3, 0.24, 0.17), vec3(0.46, 0.38, 0.26), n4) , sb * fl * wr * 0.8 * (1. - bm));
          float sw = 0.34 + 0.09 * sin(wfTime * 0.5 + n1 * 5.) + 0.05 * sin(wfTime * 1.27 + n2 * 4.);
          float wet = smoothstep(sw + 0.16, sw - 0.02, h);
          float line = smoothstep(0.05, 0., abs(h - sw - 0.03)) * sb;   // liseré plus sombre au bout du dernier jet
          L = mix(L, L * mix(vec3(0.72, 0.68, 0.62), vec3(0.66, 0.64, 0.62), sb), wet * (1. - rk * 0.5));
          L *= 1. - line * 0.08; }
        diffuseColor.rgb = mix(S, L, smoothstep(-0.45, 0.2, h));
      }`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec2 dx = dFdx(vFogWP.xz), dy = dFdy(vFogWP.xz);
        float h0 = gH(vFogWP.xz);
        vec2 dh = vec2(gH(vFogWP.xz + dx) - h0, gH(vFogWP.xz + dy) - h0) * uBump * (1. + gM.r * 0.8) * gLand;
        normal = gPerturb(-vViewPosition, normal, dh, faceDirection); }`);
  };
  groundMat.customProgramCacheKey = () => 'ground5';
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
const _ps = { h: 0, rock: 0, posi: 0, cliff: 0, bt: 0, bm: 0, bj: 0, lake: 0 };
// hauteur + masques (roche, posidonie, sentier, falaise) en un point du monde
function sampleAll(x, z, out) {
  if (inStart(x, z)) {
    out.h = sampleGrid(HMAP, x, z); out.rock = maskAt(ROCK, x, z); out.posi = maskAt(POSI, x, z); out.path = maskAt(PATH, x, z);
    const r = Math.hypot(x, z); out.cliff = r < START_R0 ? cliffAt(x, z) : lerp(cliffAt(x, z), procSample(x, z, _ps).cliff, smooth(START_R0, START_R1, r));
    out.bt = out.bm = out.bj = out.lake = 0;
  } else { procSample(x, z, _ps); out.h = _ps.h; out.rock = _ps.rock; out.posi = _ps.posi; out.path = 0; out.cliff = _ps.cliff; out.bt = _ps.bt; out.bm = _ps.bm; out.bj = _ps.bj; out.lake = _ps.lake; }
  return out;
}
const _sa = { h: 0, rock: 0, posi: 0, path: 0, cliff: 0, bt: 0, bm: 0, bj: 0, lake: 0 };
function buildChunkMesh(ci, cj, step) {
  const x0 = ci * CHK, z0 = cj * CHK, n = CHK / step, N1 = n + 1, G = n + 3;
  // hauteurs avec une marge d'un pas (normales par différences centrées, sans couture)
  const Hg = new Float32Array(G * G), Mk = new Float32Array(N1 * N1 * 4), Bk = new Float32Array(N1 * N1 * 4);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const x = x0 + (i - 1) * step, z = z0 + (j - 1) * step, inner = i >= 1 && j >= 1 && i <= N1 && j <= N1;
    if (inner) { sampleAll(x, z, _sa); Hg[j * G + i] = _sa.h; const m = ((j - 1) * N1 + (i - 1)) * 4; Mk[m] = _sa.rock; Mk[m + 1] = _sa.posi; Mk[m + 2] = _sa.path; Mk[m + 3] = _sa.cliff; Bk[m] = _sa.bt; Bk[m + 1] = _sa.bm; Bk[m + 2] = _sa.bj; Bk[m + 3] = _sa.lake; }
    else Hg[j * G + i] = worldH(x, z);
  }
  const pos = [], nor = [], msk = [], bio = [], idx = [];
  for (let j = 0; j < N1; j++) for (let i = 0; i < N1; i++) {
    const k = (j + 1) * G + (i + 1), hx = Hg[k + 1] - Hg[k - 1], hz = Hg[k + G] - Hg[k - G], l = Math.hypot(hx, 2 * step, hz);
    pos.push(x0 + i * step, Hg[k], z0 + j * step); nor.push(-hx / l, 2 * step / l, -hz / l);
    const m = (j * N1 + i) * 4; msk.push(Mk[m], Mk[m + 1], Mk[m + 2], Mk[m + 3]); bio.push(Bk[m], Bk[m + 1], Bk[m + 2], Bk[m + 3]);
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
  for (const k of ring) { pos.push(pos[k * 3], pos[k * 3 + 1] - drop, pos[k * 3 + 2]); nor.push(nor[k * 3], nor[k * 3 + 1], nor[k * 3 + 2]); msk.push(msk[k * 4], msk[k * 4 + 1], msk[k * 4 + 2], msk[k * 4 + 3]); bio.push(bio[k * 4], bio[k * 4 + 1], bio[k * 4 + 2], bio[k * 4 + 3]); }
  for (let s2 = 0; s2 < ring.length - 1; s2++) { const a = ring[s2], b = ring[s2 + 1], c = base + s2, d = base + s2 + 1; idx.push(a, b, c, b, d, c); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('aMask', new THREE.Float32BufferAttribute(msk, 4));
  geo.setAttribute('aBio', new THREE.Float32BufferAttribute(bio, 4));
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
function dropMesh(c) { if (c.mesh) { scene.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh.children.forEach(k => k.geometry.dispose()); TERRAIN.delete(c.mesh); c.mesh = null; } }
function setLod(c, lod) {
  const old = c.mesh;
  if (lod === 8 && !hasLand(c.ci, c.cj)) { c.mesh = null; }
  else { c.mesh = buildChunkMesh(c.ci, c.cj, lod); scene.add(c.mesh); if (lod <= 4) TERRAIN.add(c.mesh); addLakes(c); }
  if (old) { scene.remove(old); old.geometry.dispose(); old.children.forEach(k => k.geometry.dispose()); TERRAIN.delete(old); }
  if (lod !== 1) NEAR.delete(ckey(c.ci, c.cj));
  c.lod = lod;
}
const LOD_R = [2, 7, 14], DECO_R = 4;
// lacs de montagne : un disque d'eau douce accroché au tronçon qui contient le centre du lac
const lakeMat = lam({ color: 0x2c6c80, transparent: true, opacity: 0.86, depthWrite: true, side: THREE.DoubleSide }, { caus: false });
function addLakes(c) {
  const x = c.ci * CHK + 32, z = c.cj * CHK + 32, it = biomeNear(x, z, 0); if (!it || !it.lakes.length) return;
  for (const L of it.lakes) {
    if (Math.floor(L.x / CHK) !== c.ci || Math.floor(L.z / CHK) !== c.cj) continue;
    // plan d'eau : éventail suivant le contour lobé du lac
    const P = lakePoly(L), pos = [0, 0, 0], idx = [];
    for (let k = 0; k < P.length; k += 2) pos.push(P[k] - L.x, 0, P[k + 1] - L.z);
    const n = P.length / 2; for (let k = 0; k < n; k++) idx.push(0, 1 + (k + 1) % n, 1 + k);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, lakeMat);
    m.position.set(L.x, L.L, L.z); m.receiveShadow = true; c.mesh.add(m);
  }
}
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
  const lk = lakeAt(x, z, 1.06); if (lk) return lk.L + Math.sin(t * 1.3 + x * 0.4) * Math.sin(t * 1.1 + z * 0.37) * 0.025;   // lac : eau calme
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
  for (let i = 0; i < n; i++) { BUBS[bubI] = { x: x + R(-spread, spread), y: y + R(-spread, spread), z: z + R(-spread, spread), s: R(0.5, 1.3), v: R(0.4, 0.8), ph: R(0, TAU), lv: seaLevel(x, z) }; bubI = (bubI + 1) % BUBN; }
}
function updateBubbles(dt) {
  const t = U.wfTime.value;
  for (let i = 0; i < BUBN; i++) {
    const b = BUBS[i];
    if (b && b.y < b.lv - 0.05) {
      b.y += b.v * dt; b.v = Math.min(b.v + dt * 0.5, 1.6);
      const grow = Math.cbrt((10 + 1.5) / (10 + Math.max(0, b.lv - b.y)));   // le volume double entre 10 m et la surface
      _o3.position.set(b.x + Math.sin(t * 6 + b.ph) * 0.04, b.y, b.z + Math.cos(t * 5 + b.ph) * 0.04);
      _o3.scale.setScalar(b.s * grow); _o3.updateMatrix(); bubMesh.setMatrixAt(i, _o3.matrix);
      if (b.y >= b.lv - 0.05) { spawnRing(b.x, b.z, 0.5, 0.8); }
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

// ── bioluminescence : la nuit, le plancton (noctiluques) s'allume là où l'eau est remuée — nage, palmes, sillage du bateau,
//    et quelques étincelles éparses au ras de l'eau. Points additifs bleu-vert qui s'allument vite et s'éteignent en ~1–2 s
const BIO_N = 2400;
const bioGeo = new THREE.BufferGeometry();
bioGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BIO_N * 3).fill(-999), 3));
bioGeo.setAttribute('aB', new THREE.BufferAttribute(new Float32Array(BIO_N * 3), 3));   // naissance, durée, taille
const bioMat = new THREE.ShaderMaterial({
  uniforms: { uTime: U.wfTime, uNight: { value: 0 }, uPx: { value: 1 }, uUnder: U.wfUnder },
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: /* glsl */`uniform float uTime, uPx; attribute vec3 aB; varying float vA;
    void main(){
      float age = uTime - aB.x, k = age / aB.y;
      vA = (k < 0. || k > 1.) ? 0. : smoothstep(0., 0.06, age) * pow(1. - k, 1.6) * (0.75 + 0.25 * sin(age * 23. + aB.z * 40.));
      vec3 p = position + vec3(0., age * 0.03, 0.);
      vec4 mv = viewMatrix * vec4(p, 1.); float d = max(0.5, -mv.z);
      gl_PointSize = vA > 0. ? clamp(aB.z * 70. / d * uPx, 2.5, 16.) : 0.;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */`uniform float uNight, uUnder; varying float vA;
    void main(){
      if (vA < 0.01) discard;
      float r = length(gl_PointCoord - 0.5) * 2., k = 1.; float core = exp(-r * r * 5.);
      gl_FragColor = vec4(vec3(0.05, 0.75, 1.) * core * vA * uNight * k * 2.4 + vec3(0.35, 0.95, 1.) * smoothstep(0.25, 0., r) * vA * uNight * k * 0.5, 1.);
    }`,
});
const bio = new THREE.Points(bioGeo, bioMat); bio.frustumCulled = false; bio.renderOrder = 5; waterScene.add(bio);
let bioI = 0, bioDirty = false;
function bioEmit(x, y, z, n, spread = 0.5, ySpread = 0, life = 1.4) {
  const P3 = bioGeo.attributes.position.array, B = bioGeo.attributes.aB.array, t = U.wfTime.value;
  for (let i = 0; i < n; i++) {
    const a = R(0, TAU), r = Math.sqrt(rnd()) * spread, j = bioI * 3, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    P3[j] = px; P3[j + 1] = y === null ? waterH(px, pz) + 0.03 : y + R(-ySpread, ySpread); P3[j + 2] = pz;
    B[j] = t + R(0, 0.15); B[j + 1] = life * R(0.6, 1.4); B[j + 2] = R(0.05, 0.16);
    bioI = (bioI + 1) % BIO_N;
  }
  bioDirty = true;
}
let bioAcc = 0;
function updateBio(dt, px) {
  const night = smooth(0.25, 0.75, LIGHT.night); bioMat.uniforms.uNight.value = night; bioMat.uniforms.uPx.value = px; bio.visible = night > 0.01;
  if (night > 0.01) {
    bioAcc += dt * 60; const steps = Math.min(4, Math.floor(bioAcc)); bioAcc -= steps;
    for (let s = 0; s < steps; s++) {
      const sp = Math.hypot(P.vx || 0, P.vz || 0);
      if (P.mode === 'swim') { if (sp > 0.2 || rnd() < 0.15) bioEmit(P.x - (P.vx || 0) * 0.3, null, P.z - (P.vz || 0) * 0.3, 1 + Math.round(sp * 1.5), 0.8); }
      else if (P.mode === 'dive' && typeof diver !== 'undefined') { const d = diver.root.position; if (sp > 0.1 || rnd() < 0.2) bioEmit(d.x, d.y - 0.3, d.z, 2 + Math.round(sp * 3), 0.8, 0.5, 1.8); }
      if (BOAT.speed > 0.3) { const sx = Math.sin(BOAT.yaw), sz = Math.cos(BOAT.yaw), side = rnd() < 0.5 ? -1 : 1, b = R(-2.5, 3.5);
        bioEmit(BOAT.x + sx * b + sz * side * 1.2, null, BOAT.z + sz * b - sx * side * 1.2, Math.min(6, 2 + Math.round(BOAT.speed * 1.5)), 0.6, 0, 2.2); }
      if (rnd() < 0.25) { const a = R(0, TAU), r = R(3, 30), x = camera.position.x + Math.cos(a) * r, z = camera.position.z + Math.sin(a) * r;   // étincelles éparses
        if (terrainH(x, z) < -0.6) bioEmit(x, null, z, RI(1, 4), 0.4, 0, 1.1); }
    }
  }
  if (bioDirty) { bioGeo.attributes.position.needsUpdate = true; bioGeo.attributes.aB.needsUpdate = true; bioDirty = false; }
}

// ──── 05-objets.js
// ════════════════════════════════════════════════════════════════════
//  Objets : rochers calcaires, cabanon, ponton, chapelle, phare, arche sous-marine, amphores, bouées.
//  Collisions : cercles pour la marche, sphères pour la nage ; DECKS = surfaces praticables (ponton).
// ════════════════════════════════════════════════════════════════════
const COLL = [], CGRID = new Map(), SPH = [], SGRID = new Map();
const gkey = (i, j) => i * 4096 + j;
function addColl(x, z, r, y0 = -1e9, y1 = 1e9) {   // y0..y1 : hauteurs où l'obstacle existe (tour, galerie du phare)
  const c = { x, z, r, y0, y1 }; COLL.push(c);
  for (let i = Math.floor((x - r) / 8); i <= Math.floor((x + r) / 8); i++) for (let j = Math.floor((z - r) / 8); j <= Math.floor((z + r) / 8); j++) {
    const k = gkey(i, j); if (!CGRID.has(k)) CGRID.set(k, []); CGRID.get(k).push(c);
  }
}
// sphères (nage, plongée) : rangées dans la même grille de 8 m, on ne teste que la case du plongeur
function addSph(s) {
  SPH.push(s); const r = s.r + 0.5;
  for (let i = Math.floor((s.x - r) / 8); i <= Math.floor((s.x + r) / 8); i++) for (let j = Math.floor((s.z - r) / 8); j <= Math.floor((s.z + r) / 8); j++) {
    const k = gkey(i, j); let l = SGRID.get(k); if (!l) SGRID.set(k, l = []); l.push(s);
  }
}
const sphNear = (x, z) => SGRID.get(gkey(Math.floor(x / 8), Math.floor(z / 8))) || SPH_NONE;
const SPH_NONE = [];
function collides(x, z, pr = 0.3, y) {
  const l = CGRID.get(gkey(Math.floor(x / 8), Math.floor(z / 8))); if (!l) return false;
  for (const c of l) if (Math.hypot(c.x - x, c.z - z) < c.r + pr && (y === undefined || (y >= c.y0 && y <= c.y1))) return true;
  return false;
}
const DECKS = [];
// y0 → y1 sur les « ramp » premiers mètres (rampe d'accès depuis la plage)
function addDeck(a, b, hw, y, y0 = y, ramp = 0) { const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz); DECKS.push({ a, b, hw, y, y0, ramp, L, dir: { x: dx / L, z: dz / L } }); }
const deckY = (d, al) => d.ramp > 0 && al < d.ramp ? lerp(d.y0, d.y, al / d.ramp) : d.y;
// yRef : hauteur où l'on se trouve ; on ne prend alors que les surfaces atteignables (pas le palier du dessus d'un escalier)
function deckAt(x, z, yRef) {
  let by = -99;
  for (const d of DECKS) {
    const px = x - d.a.x, pz = z - d.a.z, al = px * d.dir.x + pz * d.dir.z;
    if (al < -0.1 || al > d.L + 0.1 || Math.abs(-px * d.dir.z + pz * d.dir.x) > d.hw) continue;
    const y = deckY(d, clamp(al, 0, d.L));
    if (yRef !== undefined && y > yRef + 0.6) continue;
    by = Math.max(by, y);
  }
  return by;
}
function groundAt(x, z, yRef) { return Math.max(terrainH(x, z), deckAt(x, z, yRef)); }

// ── rochers : modèle de Lisière (lsRock, voir 02b)
const rockMat = LM.stone, ROCKG = {};
function buildRocks() {
  const V1 = ['boulder', 'slab', 'round', 'spire'].map(k => lsRock(k, false, true, 3)), V2 = ['boulder', 'slab', 'round'].map(k => lsRock(k, true, false, 2, true));
  ROCKG.land = V1; ROCKG.sea = V2;
  const L1 = [[], [], [], []], L2 = [[], [], []]; ROCKG.seaLists = L2;
  for (let n = 0; n < 9000; n++) {
    const x = R(-440, 440), z = R(-440, 440), h = terrainH(x, z); if (Math.hypot(x, z) > 460) continue;
    const nn = normalAt(x, z, 1.2), slope = 1 - nn.y;
    if (h > 0.3) {
      // sur terre : là où le calcaire affleure, et au bord de l'eau au pied des falaises
      if (slope < 0.12 && rnd() > 0.12) continue;
      if (slope > 0.3 || cliffAt(x, z) > 0.4) continue;   // pas de rochers posés sur les falaises
      if (maskAt(PATH, x, z) > 0.2 || nearSite(x, z, 9)) continue;
      const s = R(0.4, 1.6) * (rnd() < 0.08 ? 2.2 : 1);
      L1[RI(0, 3)].push({ x, y: h - s * 0.15, z, s, sy: R(0.6, 1.1), ry: R(0, TAU), rx: (nn.z) * 0.6, rz: -nn.x * 0.6, c: tone('#ffffff', 0.07) });
      if (s > 1.2) addColl(x, z, s * 0.8);
    } else if (h < -0.6) {
      const rk = maskAt(ROCK, x, z) + slope * 0.8;
      if (rnd() > rk * 0.9) continue;
      const s = R(0.5, 2.6) * (rnd() < 0.1 ? 2 : 1);
      L2[RI(0, 2)].push({ x, y: h - s * 0.2, z, s, sy: R(0.5, 1), ry: R(0, TAU), c: tone('#ffffff', 0.1) });
      if (s > 1.2) addSph({ x, y: h + s * 0.2, z, r: s * 0.85 });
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
  if (sites.some(s => Math.hypot(s.x - x, s.z - z) < r + (s === SITE.chapel ? 7 : s === SITE.house ? 2 : 0))) return true;   // chapelle et maison : emprises plus grandes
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
// maison et chapelle : voir 05b-batiments.js (on peut y entrer)
function buildJetty() {
  const j = SITE.jetty, dir = j.dir, y = j.y;
  // le ponton reste à plat jusqu'à la plage et s'y enfonce : on recule vers la terre jusqu'à ce que le sable
  // dépasse le plancher, puis encore un peu pour que les premières planches disparaissent dans le sol
  let back = 0; while (back < 14 && terrainH(j.a.x - dir.x * back, j.a.z - dir.z * back) < y + 0.08) back += 0.25;
  back = Math.min(16, back + 1.4);
  const a = { x: j.a.x - dir.x * back, z: j.a.z - dir.z * back }, b = j.b;
  const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz), ry = Math.atan2(dx, dz);
  addDeck(a, b, 1.25, y + 0.08);
  const dk = DECKS[DECKS.length - 1];
  for (let t = 0; t < L; t += 0.42) {
    const x = a.x + dx / L * t, z = a.z + dz / L * t;
    if (terrainH(x, z) > y + 0.3) continue;   // planche entièrement sous le sable
    put(box(2.4, 0.08, 0.36), mat4(x, y + 0.06, z, 0, ry, R(-0.01, 0.01)), tone('#b08a5e', 0.1));
  }
  for (let t = 3; t <= L; t += 3) for (const s of [-1, 1]) {
    const x = a.x + dx / L * t + Math.cos(ry) * s * 1.1, z = a.z + dz / L * t - Math.sin(ry) * s * 1.1, g = terrainH(x, z), top = deckY(dk, t);
    if (top - g < 0.25) continue;
    const h = top - g + 0.25; put(cyl(0.12, 0.13, h, 7).translate(0, h / 2, 0), mat4(x, g - 0.1, z), '#6f5a43');
    if (t > L - 4) addSph({ x, y: g + h / 2, z, r: 0.4 });
  }
  // bitte d'amarrage et échelle de bain au bout
  const bx = b.x - dx / L * 1.2, bz = b.z - dz / L * 1.2;
  put(cyl(0.14, 0.18, 0.5, 8).translate(0, 0.3, 0), mat4(bx + Math.cos(ry) * 0.9, y, bz - Math.sin(ry) * 0.9), '#3b3d40');
  for (const s of [-0.3, 0.3]) put(cyl(0.03, 0.03, 2.2, 6).translate(0, -0.9, 0), mat4(b.x + Math.cos(ry) * s, y, b.z - Math.sin(ry) * s), '#c9ccd0');
  for (let k = 0; k < 4; k++) put(box(0.62, 0.04, 0.06), mat4(b.x, y - 0.3 - k * 0.45, b.z, 0, ry), '#c9ccd0');
}
// phare : voir 05b-batiments.js (tour, escalier, galerie, maison du gardien)
// ── arche sous-marine : un arc de roche posé sur le sable, qu'on traverse en apnée
function buildArch() {
  const s = SITE.arch, ry = R(0, TAU), span = 5.5, g = [];
  for (let i = 0; i <= 14; i++) {
    const a = i / 14 * Math.PI, x = Math.cos(a) * span, y = Math.sin(a) * span * 1.15;
    const r = 1.6 + (1 - Math.sin(a)) * 1.3;
    const geo = lsRock(pick(['boulder', 'round']), true, false, 2, true).scale(r, r, r * 1.2).translate(x, y, 0);
    g.push(geo);
    const wx = s.x + Math.cos(ry) * x, wz = s.z - Math.sin(ry) * x;
    addSph({ x: wx, y: s.y + y, z: wz, r: r * 0.85 });
  }
  const m = new THREE.Mesh(mergeGeometries(g), rockMat); m.position.set(s.x, s.y - 0.6, s.z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; scene.add(m);
  SITE.arch.ry = ry;
}
// ── amphores : le chargement d'un navire antique. Trois modèles : Dressel 1 (vin italien, longue, pied
//  en pointe, épaule vive), gauloise (ventrue, fond plat) et punique (fuselée, petites anses rondes).
//  Couleurs par sommet : terre cuite, engobe plus clair au col, concrétions blanches et taches d'algues.
function amphora(kind = 0, broken = false) {
  const P = [
    [[0, -0.2], [0.035, -0.12], [0.05, -0.02], [0.1, 0.1], [0.15, 0.35], [0.17, 0.62], [0.17, 0.74], [0.12, 0.8], [0.07, 0.84], [0.065, 1.12], [0.085, 1.15], [0.085, 1.2], [0.06, 1.2]],
    [[0, 0], [0.07, 0.0], [0.12, 0.06], [0.22, 0.25], [0.26, 0.45], [0.24, 0.62], [0.16, 0.74], [0.08, 0.8], [0.07, 0.92], [0.09, 0.95], [0.09, 0.98], [0.065, 0.98]],
    [[0, -0.1], [0.05, -0.04], [0.12, 0.12], [0.17, 0.4], [0.17, 0.75], [0.13, 0.95], [0.07, 1.02], [0.075, 1.07], [0.06, 1.07]],
  ][kind];
  const g = new THREE.LatheGeometry(P.map(([r, y]) => new THREE.Vector2(r, y)), 14, 0, broken ? TAU * 0.68 : TAU).toNonIndexed();
  const parts = [g];
  // anses : tubes du col à l'épaule
  const hs = [[[0.065, 1.06], [0.15, 1.08], [0.16, 0.95], [0.15, 0.8]], [[0.07, 0.9], [0.14, 0.92], [0.17, 0.8], [0.17, 0.7]], [[0.15, 0.9], [0.2, 0.86], [0.2, 0.78], [0.16, 0.74]]][kind];
  for (const sx of [-1, 1]) if (!(broken && sx > 0)) {
    const curve = new THREE.CatmullRomCurve3(hs.map(([x, y]) => new THREE.Vector3(x * sx, y, 0)));
    parts.push(new THREE.TubeGeometry(curve, 8, kind === 2 ? 0.018 : 0.022, 5).toNonIndexed());
  }
  const geo = mergeGeometries(parts.map(q => { if (q.attributes.uv) q.deleteAttribute('uv'); return q; }));
  const p = geo.attributes.position, col = new Float32Array(p.count * 3), base = C(['#b8673f', '#c98a5a', '#a85a3c'][kind]), cc = new THREE.Color(), seed = rnd() * 50;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = Math.sin(x * 23 + seed) * Math.cos(z * 19 + y * 11) + Math.sin(y * 31 + seed * 2) * 0.5;
    cc.copy(base).multiplyScalar(0.92 + 0.12 * Math.sin(y * 9 + seed));
    if (y > (kind === 1 ? 0.78 : 0.82)) cc.lerp(C('#d8b08a'), 0.35);                         // col plus clair
    if (n > 0.75) cc.lerp(C('#ece6d8'), 0.75);                                              // concrétions blanches
    else if (n < -0.9) cc.lerp(C('#5e7a46'), 0.5);                                          // algues
    col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  return geo;
}
function buildAmphoras() {
  const G = [0, 1, 2].map(k => amphora(k)), GB = [0, 1, 2].map(k => amphora(k, true));
  // le gisement antique : rangées de Dressel couchées comme dans la cale, à moitié dans le sable, puis l'éboulis autour
  { const s = SITE.amphoras, ry = R(0, TAU), c = Math.cos(ry), sn = Math.sin(ry);
    for (let r = 0; r < 4; r++) for (let k = 0; k < 7; k++) {
      if (rnd() < 0.2) continue;
      const lx = (k - 3) * 0.42 + (r % 2) * 0.21, lz = (r - 1.5) * 1.05, x = s.x + lx * c + lz * sn, z = s.z - lx * sn + lz * c, h = terrainH(x, z);
      put(rnd() < 0.15 ? GB[0] : G[0], mat4(x, h + 0.04 + (r % 2) * 0.12, z, Math.PI / 2 + R(-0.08, 0.08), ry + (r % 2 ? Math.PI : 0) + R(-0.1, 0.1), R(-0.15, 0.15), 1), '#fff', { shadow: true });
    }
    for (const sd of [-1, 1]) for (let k = 0; k < 6; k++) { const lx = (k - 2.5) * 0.9, lz = sd * 2.6, x = s.x + lx * c + lz * sn, z = s.z - lx * sn + lz * c;
      put(cyl(0.07, 0.09, R(0.4, 0.9), 5).translate(0, 0.2, 0), mat4(x, terrainH(x, z) - 0.1, z, sd * 0.35, ry, 0), tone('#3a2e24', 0.1), { shadow: true }); }
  }
  for (const [cx, cz, n, sp] of [[SITE.amphoras.x, SITE.amphoras.z, 16, 7], [SITE.wreck.x, SITE.wreck.z, 7, 6]]) {
    for (let i = 0; i < n; i++) {
      const x = cx + R(-sp, sp), z = cz + R(-sp, sp), h = terrainH(x, z), k = RI(0, 2), lying = rnd() < 0.75, br = rnd() < 0.25;
      put((br ? GB : G)[k], mat4(x, h + (lying ? 0.1 : -0.15), z, lying ? Math.PI / 2 + R(-0.25, 0.25) : R(-0.3, 0.3), R(0, TAU), R(-0.3, 0.3), R(0.85, 1.05)), '#fff', { shadow: true });
    }
    // tessons
    for (let i = 0; i < 14; i++) { const x = cx + R(-sp, sp), z = cz + R(-sp, sp); put(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 6, 1, true, 0, R(0.6, 1.4)), mat4(x, terrainH(x, z) + 0.03, z, R(-0.4, 0.4), R(0, TAU), Math.PI / 2 + R(-0.3, 0.3)), tone('#b8704c', 0.12), { shadow: false }); }
  }
  // ancre antique à jas de plomb, près du gisement
  { const s = SITE.amphoras, x = s.x + 5.5, z = s.z - 3; ancreJas(x, terrainH(x, z), z, R(0, TAU)); }
}
// ancre romaine : verge et bras en bois (sombres), jas de plomb gris, collet
function ancreJas(x, y, z, ry) {
  const wood = '#4a3a2c', lead = '#7c8288', m = mat4(x, y + 0.12, z, Math.PI / 2 - 0.1, ry, 0.15);
  put(box(0.1, 1.8, 0.1), m, wood);
  const arm = new THREE.TorusGeometry(0.55, 0.05, 5, 12, Math.PI * 0.75).rotateZ(Math.PI + Math.PI * 0.125).translate(0, -0.35, 0);
  put(arm, m, wood);
  put(box(1.5, 0.12, 0.12).translate(0, 0.8, 0), m, lead);
  put(box(0.22, 0.2, 0.18).translate(0, 0.8, 0), m, '#6a7076');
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
        if (h < -0.5) addSph({ x: o.x, y: o.y, z: o.z, r: s * 0.7 });
      } else if (false) {   // contrefort / gros bloc encastré dans la paroi
        const s = R(1.3, 3.2), k = R(0.05, 0.35) * s;
        const o = { x: px + ox * k, y: h - s * 0.4, z: pz + oz * k, s, sy: R(0.8, 1.4), ry: R(0, TAU), c: tone('#d6cfc0', 0.1) };
        (h < -0.5 ? L.sButt : L.butt[RI(0, 1)]).push(o);
        if (h < -0.5) addSph({ x: o.x, y: o.y + s * 0.4, z: o.z, r: s * 0.75 });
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
    if (false) {
      let up = 0; for (let a = 0; a < 6; a++) up = Math.max(up, terrainH(px + Math.cos(a * 1.05) * 7, pz + Math.sin(a * 1.05) * 7) - h);
      if (up > 6) for (let k = RI(3, 8); k > 0; k--) {
        const qx = px + R(-2.5, 2.5), qz = pz + R(-2.5, 2.5), qh = terrainH(qx, qz), s = R(0.3, 1.4) * (rnd() < 0.15 ? 2 : 1);
        const o = { x: qx, y: qh - s * 0.25, z: qz, s, sy: R(0.5, 0.9), ry: R(0, TAU), rx: R(-0.3, 0.3), c: tone('#e2dccf', 0.12) };
        if (qh < -0.4) { L.sScree.push(o); if (s > 1) addSph({ x: qx, y: qh + s * 0.2, z: qz, r: s * 0.8 }); }
        else { L.scree[RI(0, 1)].push(o); if (s > 0.9) addColl(qx, qz, s * 0.7); }
      }
    }
  }
  L.shelf.forEach((l, i) => scatter(shelfG[i], LM.stone, l, { shadow: true }));
  const onPeak = o => ISLETS.some(it => it.peak && Math.hypot(o.x - it.x, o.z - it.z) < it.r * 1.7);   // les deux frères : roche nue
  for (const k of ['pin', 'bush', 'drape', 'agave', 'grass']) if (L[k]) L[k] = L[k].filter(o => !onPeak(o));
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

// ──── 05b-batiments.js
// ════════════════════════════════════════════════════════════════════
//  Bâtiments où l'on entre : la maison de la crique et la chapelle Notre-Dame-de-la-Mer.
//  Chaque bâtiment est un groupe tourné : murs percés (portes, fenêtres) découpés en « bas » (jusqu'à 1 m)
//  et « haut », toit, intérieur meublé. Quand le personnage entre, le toit et le haut des murs disparaissent
//  (vue en coupe) et la caméra se rapproche. Le sol intérieur est une surface praticable (DECKS),
//  les murs et les meubles des cercles de collision.
// ════════════════════════════════════════════════════════════════════
const BLDS = [], CUT = 1.0;
let HOUSE_B = null, CHAPEL_B = null;
const bW = (b, lx, lz) => ({ x: b.x + lx * b.cos + lz * b.sin, z: b.z - lx * b.sin + lz * b.cos });
function bNew(o) {
  const b = { ...o, cos: Math.cos(o.ry), sin: Math.sin(o.ry), P: { low: [], up: [], roof: [], inside: [], flat: [] }, X: { up: [], roof: [], inside: [] } };
  // vue en coupe « maison de poupée » : le haut des murs est rangé par façade (avant, arrière, gauche, droite) ;
  // dedans, seules les façades tournées vers la caméra s'effacent, les autres montent jusqu'au toit
  b.sides = { upF: [0, 1], upB: [0, -1], upL: [-1, 0], upR: [1, 0] };
  for (const k in b.sides) { b.P[k] = []; b.X[k] = []; }
  // plancher au-dessus du point le plus haut de l'emprise (soubassement de pierre en dessous)
  let mx = -99, mn = 99;
  for (let i = -1; i <= 1.001; i += 0.25) for (let j = -1; j <= 1.001; j += 0.25) { const p = bW(b, i * o.W / 2, j * o.D / 2), h = terrainH(p.x, p.z); mx = Math.max(mx, h); mn = Math.min(mn, h); }
  b.fy = mx + 0.15; b.low0 = mn - b.fy - 0.4;
  return b;
}
// géométrie en repère local (x, y, z, rotation y) dans une partie
// façade à laquelle appartient un point du haut des murs (repère local)
const sideKey = (b, x, z) => Math.abs(z) / (b.D / 2) >= Math.abs(x) / (b.W / 2) ? (z > 0 ? 'upF' : 'upB') : (x > 0 ? 'upR' : 'upL');
function bAdd(b, part, geo, color, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
  if (part === 'up' && b.sides) part = sideKey(b, x, z);
  let g = geo.attributes.color ? (geo.index ? geo.toNonIndexed() : geo.clone()) : colorGeo(geo, color);
  if (g.attributes.uv) g.deleteAttribute('uv');
  g.applyMatrix4(mat4(x, y, z, rx, ry, rz)); b.P[part].push(g);
}
// boîte coupée à la hauteur CUT : le bas reste, le haut disparaît en vue intérieure
function bBox(b, w, h, d, x, y0, z, ry, col, flat = false) {
  const y1 = y0 + h;
  if (y0 < CUT) { const t = Math.min(y1, CUT); bAdd(b, flat ? 'flat' : 'low', box(w, t - y0, d), col, x, (y0 + t) / 2, z, ry); }
  if (y1 > CUT) { const t = Math.max(y0, CUT); bAdd(b, b.upPart || 'up', box(w, y1 - t, d), col, x, (t + y1) / 2, z, ry); }
}
// mur de (x0, z0) à (x1, z1), hauteur H, épaisseur th, percé de trous { c (position le long du mur), w, y0, y1 }
function bWall(b, x0, z0, x1, z1, H, th, col, holes = [], coll = true) {
  const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, ry = Math.atan2(-dz, dx);
  const seg = (s0, s1, y0, y1) => { if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return; const s = (s0 + s1) / 2; bBox(b, s1 - s0, y1 - y0, th, x0 + ux * s, y0, z0 + uz * s, ry, col); };
  let s = 0;
  for (const h of holes.slice().sort((p, q) => p.c - q.c)) { seg(s, h.c - h.w / 2, 0, H); seg(h.c - h.w / 2, h.c + h.w / 2, 0, h.y0); seg(h.c - h.w / 2, h.c + h.w / 2, h.y1, H); s = h.c + h.w / 2; }
  seg(s, L, 0, H);
  if (coll) for (let t = 0.15; t < L; t += 0.32) {
    if (holes.some(h => h.y0 < 0.3 && Math.abs(t - h.c) < h.w / 2 + th / 2 + 0.08)) continue;   // la porte reste libre (les cercles du mur n'empiètent pas sur l'ouverture)
    const p = bW(b, x0 + ux * t, z0 + uz * t); addColl(p.x, p.z, th / 2 + 0.1);
  }
}
const bColl = (b, lx, lz, r) => { const p = bW(b, lx, lz); addColl(p.x, p.z, r); };
// fenêtre : encadrement, appui de pierre, volets ouverts (côté extérieur = +n le long de la normale du mur)
function bWindow(b, x, z, ry, w, y0, y1, out = 1, col = '#3f73a4', shut = '#4a85b8') {
  const fr = 0.07, h = y1 - y0, P = (lx, lz) => [x + Math.cos(ry) * lx + Math.sin(ry) * lz, z - Math.sin(ry) * lx + Math.cos(ry) * lz];
  const at = (lx, y, lz, gw, gh, gd, c, part) => { const [px, pz] = P(lx, lz); bAdd(b, part || (y + gh / 2 > CUT ? 'up' : 'low'), box(gw, gh, gd), c, px, y, pz, ry); };
  at(0, y0 - 0.05, out * 0.18, w + 0.2, 0.08, 0.16, '#d8cfbe');                  // appui
  at(-w / 2 - 0.12, y0 + h / 2, out * 0.15, 0.14, h + 0.1, 0.02, '#f7f0e2'); at(w / 2 + 0.12, y0 + h / 2, out * 0.15, 0.14, h + 0.1, 0.02, '#f7f0e2'); at(0, y1 + 0.12, out * 0.15, w + 0.38, 0.16, 0.02, '#f7f0e2');   // encadrement peint
  at(-w / 2 - fr / 2, y0 + h / 2, out * 0.12, fr, h, 0.06, col); at(w / 2 + fr / 2, y0 + h / 2, out * 0.12, fr, h, 0.06, col);
  at(0, y1 + fr / 2, out * 0.12, w + fr * 2, fr, 0.06, col); at(0, y0 + h / 2, out * 0.12, 0.04, h, 0.04, col);
  if (shut) for (const sd of [-1, 1]) at(sd * (w / 2 + w / 4 + 0.08), y0 + h / 2, out * 0.16, w / 2, h, 0.04, shut);
}
function bFinish(b) {
  const g = new THREE.Group(); g.position.set(b.x, b.fy, b.z); g.rotation.y = b.ry; scene.add(g); b.g = g; b.m = {};
  for (const k in b.P) {
    if (!b.P[k].length) continue;
    const me = new THREE.Mesh(mergeGeometries(b.P[k]), k === 'flat' ? flatMat : propMat); me.castShadow = me.receiveShadow = true; g.add(me); b.m[k] = me;
    b.P[k].forEach(q => q.dispose());
  }
  for (const k in b.X) for (const m of b.X[k]) g.add(m);
  addDeck(bW(b, -b.W / 2 + 0.1, 0), bW(b, b.W / 2 - 0.1, 0), b.D / 2 - 0.1, b.fy);
  BLDS.push(b); return b;
}
// un lit à portée (pour dormir)
function bedNear() {
  if (P.mode !== 'walk') return null;
  for (const b of BLDS) for (const bd of b.beds || []) { const p = bW(b, bd.x, bd.z); if (Math.hypot(P.x - p.x, P.z - p.z) < 1.7 && Math.abs(P.y - b.fy) < 0.6) return b; }
  return null;
}
function setCut(b, on) {
  for (const k of ['up', 'roof', ...Object.keys(b.sides || {})]) { if (b.m[k]) b.m[k].visible = !on; for (const m of b.X[k] || []) m.visible = !on; }
  b.cut = on;
}
// vue en coupe « maison de poupée » : seuls les murs tournés vers la caméra disparaissent
function bSides(b) {
  const ux = camera.position.x - b.x, uz = camera.position.z - b.z, l = Math.hypot(ux, uz) || 1, lx = (ux * b.cos - uz * b.sin) / l, lz = (ux * b.sin + uz * b.cos) / l;
  for (const k in b.sides) { const n = b.sides[k], v = n[0] * lx + n[1] * lz < 0.3; if (b.m[k]) b.m[k].visible = v; for (const m of b.X[k]) m.visible = v; }
}
// le personnage est-il dedans ? (vue en coupe, caméra plus proche)
let bldIn = null, bldCam = null;
// la nuit, une lampe chaude éclaire l'intérieur du bâtiment le plus proche (une seule lumière pour tout le jeu)
const inLight = new THREE.PointLight(0xffb565, 0, 11, 1.4); scene.add(inLight);
const lampMat = lam({ color: 0xfff0c8, emissive: 0xffc070, emissiveIntensity: 0.1 }, { caus: false });
function bLamp(b, x, y, z, k = 1) { b.lamp = { x, y, z, k }; }
function updateInLight() {
  const night = smooth(0.2, 0.8, LIGHT.night); let best = null, bd = 40;
  for (const b of BLDS) { if (!b.lamp) continue; const d = Math.hypot(P.x - b.x, P.z - b.z); if (d < bd) { bd = d; best = b; } }
  if (LH.top && LH.inside) { inLight.position.set(LH.x, P.y + 1.6, LH.z); inLight.intensity = night * 6; inLight.distance = 7; return; }
  if (!best || night < 0.01) { inLight.intensity = 0; return; }
  const p = bW(best, best.lamp.x, best.lamp.z); inLight.position.set(p.x, best.fy + best.lamp.y, p.z); inLight.distance = 12 * best.lamp.k; inLight.intensity = night * 9 * best.lamp.k;
}
function updateBuildings() {
  updateInLight();
  let cur = null;
  if (P.mode === 'walk') for (const b of BLDS) {
    const ux = P.x - b.x, uz = P.z - b.z, lx = ux * b.cos - uz * b.sin, lz = ux * b.sin + uz * b.cos;
    if (Math.abs(lx) < b.W / 2 - 0.05 && lz < b.D / 2 - 0.05 && lz > -b.D / 2 - (b.apse && Math.abs(lx) < b.apse ? b.apse : 0) + 0.05) cur = b;
  }
  if (cur === bldIn) { if (bldIn && bldIn.sides) bSides(bldIn); return; }
  if (bldIn) setCut(bldIn, false);
  if (cur) setCut(cur, true);
  if (cur && !bldIn) { bldCam = { d: camDistT, p: camPitchT }; camDistT = Math.min(camDistT, cur.camD); camPitchT = Math.max(camPitchT, 0.85); }
  else if (!cur && bldCam) { camDistT = bldCam.d; camPitchT = bldCam.p; bldCam = null; }
  bldIn = cur; if (cur && cur.sides) bSides(cur);
}
// petits meubles
const leg4 = (b, x, z, w, d, h, col, part = 'inside') => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) bAdd(b, part, box(0.06, h, 0.06), col, x + sx * (w / 2 - 0.05), h / 2, z + sz * (d / 2 - 0.05)); };
function bChair(b, x, z, ry, wood = '#8a6040', seat = '#d8b870') {
  const P = (lx, lz) => [x + Math.cos(ry) * lx + Math.sin(ry) * lz, z - Math.sin(ry) * lx + Math.cos(ry) * lz];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const [px, pz] = P(sx * 0.18, sz * 0.18); bAdd(b, 'inside', box(0.04, sz < 0 ? 0.95 : 0.45, 0.04), wood, px, sz < 0 ? 0.475 : 0.225, pz, ry); }
  { const [px, pz] = P(0, 0); bAdd(b, 'inside', box(0.42, 0.05, 0.42), seat, px, 0.46, pz, ry); }
  for (const y of [0.7, 0.85]) { const [px, pz] = P(0, -0.18); bAdd(b, 'inside', box(0.4, 0.05, 0.03), wood, px, y, pz, ry); }
}
function bPot(b, part, x, y, z, s = 1, flower = '#d2402e') {
  bAdd(b, part, cyl(0.2 * s, 0.14 * s, 0.32 * s, 10), '#b8643c', x, y + 0.16 * s, z);
  for (let i = 0; i < 7; i++) bAdd(b, 'flat', new THREE.IcosahedronGeometry(0.11 * s, 0), i < 4 ? tone('#4e7a30', 0.15) : tone(flower, 0.1), x + R(-0.13, 0.13) * s, y + (0.38 + R(0, 0.15)) * s, z + R(-0.13, 0.13) * s);
}
// texte peint (plaque)
function textMesh(txt, w, h, fg = '#2c3e5c', bg = '#f2ead8') {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = Math.round(512 * h / w); const g = cv.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, cv.width, cv.height); g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(8, 8, cv.width - 16, cv.height - 16);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${cv.height * 0.42}px Georgia, serif`; g.fillText(txt, cv.width / 2, cv.height / 2 + 2, cv.width - 40);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), lam({ map: t }, { caus: false }));
}

// ── feu de camp près de la cabane (repris de Lisière, simplifié) : cercle de pierres, cendres, bûches en tipi au bout
//    charbonneux, braises, flammes qui dansent, halo orangé au sol et lumière la nuit, un rondin-banc et une petite réserve de bois
let CAMPFIRE = null;
function buildCampfire() {
  const c = SITE.cabin; if (!c) return;
  const dx = c.door.x - c.x, dz = c.door.z - c.z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
  let spot = null;
  for (const [f, sd] of [[2.6, 1.6], [2.6, -1.6], [3.2, 2.4], [3.2, -2.4], [3.8, 0.8], [3.8, -0.8], [2.2, 2.6], [2.2, -2.6]]) {
    const x = c.door.x + ux * f - uz * sd, z = c.door.z + uz * f + ux * sd, h = terrainH(x, z);
    if (h < 0.4 || collides(x, z, 2.1)) continue;
    let mn = h, mx = h; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, hh = terrainH(x + Math.cos(a) * 1.8, z + Math.sin(a) * 1.8); mn = Math.min(mn, hh); mx = Math.max(mx, hh); }
    if (mx - mn < 0.6 && mn > 0.25) { spot = { x, z, y: h }; break; }
  }
  if (!spot) return;
  const g = new THREE.Group(); g.position.set(spot.x, spot.y, spot.z); g.rotation.y = Math.atan2(ux, uz); scene.add(g);
  const F = c => lam({ color: c, flatShading: true }), add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const stone = F(0xb5aea2), stone2 = F(0x9c958a), ash = F(0x3a3430), char = F(0x1e1a18), bark = F(0x5a4230), barkL = F(0x6e5236), endM = F(0xd9b27a);
  const ember = new THREE.MeshBasicMaterial({ color: 0xff7a2a });
  const rod = (m, a, b, r, seg = 7) => { const d = b.clone().sub(a), len = d.length(), o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), m); o.position.copy(a).add(b).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); o.castShadow = true; g.add(o); return o; };
  for (let i = 0; i < 11; i++) { const a = i / 11 * TAU + R(-0.1, 0.1); add(new THREE.DodecahedronGeometry(1, 0).scale(R(0.13, 0.18), R(0.09, 0.13), R(0.13, 0.18)), rnd() < 0.4 ? stone2 : stone, Math.cos(a) * 0.62, 0.02, Math.sin(a) * 0.62, R(0, 3), R(0, 3), 0); }
  add(new THREE.CircleGeometry(0.55, 14).rotateX(-Math.PI / 2), ash, 0, 0.015, 0);
  for (const a of [0.35, 1.92]) { const d = V(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.38); rod(barkL, V(0, 0.06, 0).sub(d), V(0, 0.06, 0).add(d), 0.058); }
  for (let i = 0; i < 6; i++) {   // bûches en tipi, bout carbonisé vers le cœur
    const a = i / 6 * TAU + 0.2, p0 = V(Math.cos(a) * 0.44, 0.04, Math.sin(a) * 0.44), p1 = V(Math.cos(a) * 0.05, 0.46, Math.sin(a) * 0.05), pm = p0.clone().lerp(p1, 0.6), r = 0.05 + 0.012 * (i % 3);
    rod(i % 2 ? bark : barkL, p0, pm, r); rod(char, pm, p1, r * 0.82); rod(endM, p0, p0.clone().add(p0.clone().sub(p1).normalize().multiplyScalar(0.014)), r * 0.88);
  }
  for (let i = 0; i < 9; i++) add(new THREE.DodecahedronGeometry(R(0.03, 0.055), 0), i % 3 ? ember : char, R(-0.24, 0.24), 0.03, R(-0.24, 0.24), R(0, 3), R(0, 3), 0);
  // rondin-banc tangent au cercle, et petite réserve de bois
  { const a = 0.9, r = 0.2, lg = new THREE.Group(); lg.position.set(Math.cos(a) * 1.75, r * 0.92, Math.sin(a) * 1.75); lg.rotation.y = -a - Math.PI / 2; g.add(lg);   // rondin couché, tangent au cercle
    g.updateMatrixWorld(); { let mn = 1e9; for (const t of [-0.6, 0, 0.6]) { const w = g.localToWorld(lg.position.clone().add(V(-Math.sin(a) * t, 0, Math.cos(a) * t))); mn = Math.min(mn, terrainH(w.x, w.z)); } lg.position.y = mn - spot.y + r * 0.8; }   // posé au sol (le terrain descend autour du feu)
    const l = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1.4, 9).rotateZ(Math.PI / 2), bark); l.castShadow = l.receiveShadow = true; lg.add(l);
    for (const e of [-1, 1]) { const cap = new THREE.Mesh(new THREE.CircleGeometry(r * 0.95, 9).rotateY(e * Math.PI / 2), endM); cap.position.x = e * 0.702; lg.add(cap); } }
  for (let r = 0; r < 3; r++) for (let q = 0; q < 4 - r; q++) add(new THREE.CylinderGeometry(0.085, 0.085, 0.62, 8), q % 2 ? bark : barkL, -1.55 + (q - (3 - r) / 2) * 0.19, 0.09 + r * 0.16, -1.25, Math.PI / 2, 0, 0);
  // flammes, halo, lumière
  const fm1 = new THREE.MeshBasicMaterial({ color: 0xff9a3c }), fm2 = new THREE.MeshBasicMaterial({ color: 0xffe07a });
  const flame = new THREE.Group(); flame.position.y = 0.05; g.add(flame);
  const f1 = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.7, 7).translate(0, 0.35, 0), fm1), f2 = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.45, 6).translate(0, 0.23, 0), fm2), f3 = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.38, 5).translate(0.12, 0.19, 0.05), fm1);
  flame.add(f1, f2, f3);
  const glowM = new THREE.MeshBasicMaterial({ color: 0xff8a3a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const glow = new THREE.Mesh(new THREE.CircleGeometry(2.6, 24).rotateX(-Math.PI / 2), glowM); glow.position.y = 0.04; glow.renderOrder = 4; g.add(glow);
  const light = new THREE.PointLight(0xff9a4a, 0, 9, 1.6); light.position.set(0, 0.8, 0); g.add(light);
  addColl(spot.x, spot.z, 0.75);
  g.updateMatrixWorld(); { const w = g.localToWorld(V(Math.cos(0.9) * 1.75, 0, Math.sin(0.9) * 1.75)); addColl(w.x, w.z, 0.3); }
  CAMPFIRE = { g, flame, parts: [f1, f2, f3], glowM, light, x: spot.x, z: spot.z };
}
function updateCampfire(t) {
  if (!CAMPFIRE) return;
  const F = CAMPFIRE, n = smooth(0.1, 0.8, LIGHT.night), fl = 0.85 + Math.sin(t * 11) * 0.06 + Math.sin(t * 17.3) * 0.05 + Math.sin(t * 6.1) * 0.05;
  F.parts.forEach((p, i) => { p.scale.set(1 + Math.sin(t * (9 + i * 3) + i) * 0.08, fl + Math.sin(t * (13 + i * 4) + i * 2) * 0.14, 1 + Math.cos(t * (8 + i * 2)) * 0.08); p.rotation.y = t * (0.6 + i * 0.4); });
  F.flame.rotation.z = Math.sin(t * 2.3) * 0.06;
  F.glowM.opacity = (0.04 + n * 0.5) * fl; F.light.intensity = n * 6 * fl;
}
// panneau de bois « Chapelle » : poteau et planche en flèche (orientée à l’opposé du départ du sentier, à la demande)
function buildChapelSign() {
  if (!SITE.path) return;
  const t = SITE.path[0], x = 90.2, z = -70.0, y = terrainH(x, z), a = Math.atan2(t.z - z, t.x - x) + Math.PI;
  const grp = new THREE.Group(); grp.position.set(x, y, z); grp.rotation.y = -a; scene.add(grp);
  const wood = lam({ color: 0x8a6440, flatShading: true }), dark = lam({ color: 0x5e4630, flatShading: true });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.55, 6).translate(0, 0.72, 0), dark); post.castShadow = true; grp.add(post);
  const sh = new THREE.Shape([[-0.12, -0.15], [0.62, -0.15], [0.8, 0], [0.62, 0.15], [-0.12, 0.15]].map(([u, v]) => new THREE.Vector2(u, v)));
  const board = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: false }).translate(0, 0, -0.02), wood); board.position.y = 1.28; board.castShadow = true; grp.add(board);
  for (const sd of [1, -1]) { const m = textMesh('Chapelle', 0.66, 0.24, '#f2ead8', '#7a5638'); m.position.set(0.3, 1.28, sd * 0.022); if (sd < 0) m.rotation.y = Math.PI; grp.add(m); }
  addColl(x, z, 0.2);
}
// ════════════════════════════════════════════════════════════════════
//  La maison de la crique : maison de pêcheur crépie ocre clair, toit de tuiles à génoise, volets bleus,
//  terrasse sous treille avec table, pots de géraniums. Dedans : tomettes, lit, table, cuisine, cheminée.
// ════════════════════════════════════════════════════════════════════
function buildHouse() {
  const s = SITE.house, W = 7.2, D = 5.2, H = 2.9, th = 0.28, wall = '#ebcf9e', wood = '#8a6040';   // crépi ocre chaud
  const b = HOUSE_B = bNew({ x: s.x, z: s.z, ry: s.ry, W, D, camD: 15 });
  // soubassement et sol
  bAdd(b, 'low', box(W + 0.3, -b.low0, D + 0.3), '#bdb19a', 0, b.low0 / 2 - 0.02, 0);
  for (let i = 0; i < 14; i++) for (let j = 0; j < 10; j++) bAdd(b, 'inside', box(0.47, 0.04, 0.47), tone((i + j) % 2 ? '#b86a48' : '#c47a52', 0.07), -W / 2 + 0.3 + i * 0.475, 0.0, -D / 2 + 0.3 + j * 0.475);
  // murs : porte et fenêtres
  const doorX = -1.4;
  bWall(b, -W / 2, D / 2 - th / 2, W / 2, D / 2 - th / 2, H, th, wall, [{ c: W / 2 + doorX, w: 1.0, y0: 0, y1: 2.15 }, { c: W / 2 + 1.5, w: 1.1, y0: 1.0, y1: 2.05 }]);
  bWall(b, -W / 2, -D / 2 + th / 2, W / 2, -D / 2 + th / 2, H, th, wall, [{ c: W / 2 - 0.3, w: 0.9, y0: 1.05, y1: 1.95 }]);
  bWall(b, -W / 2 + th / 2, -D / 2 + th, -W / 2 + th / 2, D / 2 - th, H, th, wall, [{ c: (D - 2 * th) / 2, w: 0.8, y0: 1.05, y1: 1.9 }]);
  bWall(b, W / 2 - th / 2, -D / 2 + th, W / 2 - th / 2, D / 2 - th, H, th, wall, []);
  // bandeau de pierre en pied de mur, chaînes d'angle
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let k = 0; k < 6; k++) bBox(b, 0.36 + (k % 2) * 0.12, 0.42, 0.36 + ((k + 1) % 2) * 0.12, sx * (W / 2 - 0.12), k * 0.47, sz * (D / 2 - 0.12), 0, tone('#d6ccb8', 0.05));
  // porte (ouverte vers l'intérieur), linteau
  bAdd(b, 'up', box(1.3, 0.22, th + 0.04), '#cfc3aa', doorX, 2.26, D / 2 - th / 2);
  bAdd(b, 'inside', box(0.95, 2.08, 0.05), '#3f73a4', doorX - 0.5 + Math.cos(1.35) * 0.475, 1.06, D / 2 - th - Math.sin(1.35) * 0.475, 1.35);
  bAdd(b, 'low', box(1.2, 0.12, 0.5), '#cfc3aa', doorX, -0.05, D / 2 + 0.1);   // seuil
  bDoorGlow(b, doorX, D / 2 - th - 0.02, 0.98, 2.13);
  // fenêtres
  bWindow(b, 1.5, D / 2 - th / 2, 0, 1.1, 1.0, 2.05);
  bWindow(b, W / 2 - 0.3 - W / 2, -D / 2 + th / 2, Math.PI, 0.9, 1.05, 1.95);
  bWindow(b, -W / 2 + th / 2, 0, -Math.PI / 2, 0.8, 1.05, 1.9);
  bGlass(b, 1.5, D / 2 - th / 2, 0, 1.1, 1.0, 2.05); bGlass(b, -0.3, -D / 2 + th / 2, Math.PI, 0.9, 1.05, 1.95); bGlass(b, -W / 2 + th / 2, 0, -Math.PI / 2, 0.8, 1.05, 1.9);
  // toit à deux pans (faîtage parallèle à la façade), génoise, cheminée
  bAdd(b, 'roof', roof(D + 0.6, W + 0.7, 1.45, '#c56b46'), '#c56b46', 0, H - 0.05, 0, Math.PI / 2);
  for (const sz of [-1, 1]) { bAdd(b, 'roof', box(W + 0.6, 0.1, 0.36), '#c97a52', 0, H - 0.08, sz * (D / 2 + 0.14)); bAdd(b, 'roof', box(W + 0.5, 0.1, 0.24), '#efe2c8', 0, H - 0.18, sz * (D / 2 + 0.08)); }
  bAdd(b, 'roof', box(0.62, 1.7, 0.62), '#ebcf9e', 2.5, H + 0.6, -1.2); bAdd(b, 'roof', box(0.8, 0.12, 0.8), '#c56b46', 2.5, H + 1.48, -1.2);
  for (const sx of [-0.18, 0.18]) bAdd(b, 'roof', cyl(0.1, 0.1, 0.3, 8, 1, true).rotateZ(Math.PI / 2), '#b85e3c', 2.5 + sx, H + 1.62, -1.2);   // mitron
  for (let i = 0; i < 18; i++) bAdd(b, 'roof', new THREE.CylinderGeometry(0.13, 0.13, 0.46, 8, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), tone('#b85e3c', 0.08), -W / 2 - 0.25 + i * 0.44, H + 1.38, 0);   // tuiles faîtières
  // lanterne près de la porte (allumée la nuit), plaque, banc, bougainvillier qui grimpe à côté de la porte
  bAdd(b, 'up', box(0.08, 0.3, 0.12), '#2e3034', doorX + 0.78, 2.18, D / 2 + 0.06);
  { const lt = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.16), lampMat); lt.position.set(doorX + 0.78, 1.98, D / 2 + 0.16); b.X.up.push(lt); }
  bAdd(b, 'up', box(0.22, 0.16, 0.02), '#3f73a4', doorX - 0.75, 1.75, D / 2 + 0.02); bAdd(b, 'up', box(0.16, 0.1, 0.022), '#f4f1ea', doorX - 0.75, 1.75, D / 2 + 0.02);
  bAdd(b, 'low', box(1.4, 0.06, 0.38), '#8a6040', 2.55, 0.46, D / 2 + 0.3); for (const dx of [-0.55, 0.55]) bAdd(b, 'low', box(0.07, 0.44, 0.32), '#6a4a30', 2.55 + dx, 0.22, D / 2 + 0.3);
  { const gb = new GB(), clumps = []; for (let k = 0; k < 6; k++) clumps.push({ c: V(doorX - 1.1 + R(-0.25, 0.25), 0.6 + k * 0.42, D / 2 + 0.25), r: R(0.4, 0.55) });
    clumps.push({ c: V(doorX - 0.6, H - 0.15, D / 2 + 0.3), r: 0.55 }, { c: V(doorX, H - 0.05, D / 2 + 0.35), r: 0.5 });
    const before = gb.p.length; canopy(gb, clumps, ['#5a1e48', '#c2357e', '#f08ac0'], 0.36, 30);
    for (let j = before; j < gb.p.length; j += 3) gb.p[j + 2] = D / 2 + 0.2 + (gb.p[j + 2] - D / 2 - 0.2) * 0.35;   // plaqué contre le mur
    const bg = new THREE.Mesh(gb.build(), LM.bush); bg.customDepthMaterial = LDM.bush; bg.castShadow = true; b.X.up.push(bg);
    bAdd(b, 'low', barkTube([V(doorX - 1.1, -0.1, D / 2 + 0.2), V(doorX - 1.15, 1.2, D / 2 + 0.18), V(doorX - 0.9, 2.3, D / 2 + 0.2)], t => 0.05 - 0.02 * t, { seg: 5, n: 8, c0: '#4e3a28', c1: '#7a6248', twist: 3 }), '#ffffff'); }
  // appentis sur le côté : toit en pente sur poteaux, bois de chauffage empilé
  { const ax = W / 2 + 0.75; bAdd(b, 'roof', box(1.7, 0.1, 3.0).rotateZ(-0.32), '#c56b46', ax, 2.15, -0.6);
    for (const z of [-1.95, 0.75]) { bAdd(b, 'low', cyl(0.06, 0.07, 1.0, 6), '#6a4a30', W / 2 + 1.45, 0.5, z); bAdd(b, 'up', cyl(0.06, 0.07, 0.95, 6), '#6a4a30', W / 2 + 1.45, 1.47, z); bColl(b, W / 2 + 1.45, z, 0.12); }
    for (let r = 0; r < 5; r++) for (let i = 0; i < 9; i++) bAdd(b, 'low', cyl(0.09, 0.09, 0.55, 7).rotateX(Math.PI / 2), tone(i % 3 ? '#8a6a48' : '#a8865e', 0.1), W / 2 + 0.3 + (i % 3) * 0.19 + (r % 2) * 0.09, 0.1 + r * 0.17, -1.8 + Math.floor(i / 3) * 0.6);
    bColl(b, W / 2 + 0.5, -1.2, 0.6); }
  // ── intérieur
  const iw = W / 2 - th, idp = D / 2 - th;
  // lit (fond gauche)
  bAdd(b, 'inside', box(1.1, 0.32, 2.05), wood, -iw + 0.6, 0.16, -idp + 1.05); bAdd(b, 'inside', box(1.0, 0.16, 1.95), '#f4f1ea', -iw + 0.6, 0.4, -idp + 1.05);
  bAdd(b, 'inside', box(1.06, 0.1, 1.4), '#3f6fa8', -iw + 0.6, 0.52, -idp + 1.35); bAdd(b, 'inside', box(0.7, 0.12, 0.35), '#ffffff', -iw + 0.6, 0.53, -idp + 0.3);
  bAdd(b, 'inside', box(1.12, 0.9, 0.08), wood, -iw + 0.6, 0.45, -idp + 0.04);
  bAdd(b, 'inside', box(0.9, 0.45, 0.5), '#7a5234', -iw + 0.6, 0.23, -idp + 2.35);    // coffre
  bColl(b, -iw + 0.6, -idp + 0.7, 0.55); bColl(b, -iw + 0.6, -idp + 1.6, 0.55);
  b.beds = [{ x: -iw + 0.6, z: -idp + 1.05 }];
  // armoire (mur gauche, près de la façade)
  bAdd(b, 'inside', box(0.55, 0.95, 1.1), '#6e8aa0', -iw + 0.3, 0.475, idp - 0.75); bColl(b, -iw + 0.3, idp - 0.75, 0.5);
  // tapis, table et chaises
  bAdd(b, 'inside', box(1.8, 0.02, 1.2), '#b4483a', 0.4, 0.03, 0.2); bAdd(b, 'inside', box(1.5, 0.025, 0.9), '#e8d6a8', 0.4, 0.035, 0.2);
  bAdd(b, 'inside', box(1.2, 0.06, 0.8), '#9a7048', 0.4, 0.76, 0.2); leg4(b, 0.4, 0.2, 1.2, 0.8, 0.73, wood);
  bAdd(b, 'inside', box(0.5, 0.01, 0.5), '#f4f1ea', 0.6, 0.795, 0.2); bAdd(b, 'inside', cyl(0.07, 0.06, 0.12, 8), '#2f6f9a', 0.2, 0.85, 0.1);
  bChair(b, 0.4, -0.45, 0); bChair(b, 0.4, 0.85, Math.PI); bColl(b, 0.4, 0.2, 0.75);
  { const sh = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.22, 12, 1, true), lam({ color: 0xc87a4a, side: THREE.DoubleSide }, {})); sh.position.set(0.4, 1.95, 0.2); b.X.up.push(sh);
    const bu = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), lampMat); bu.position.set(0.4, 1.86, 0.2); b.X.up.push(bu);
    const lp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), lampMat); lp.position.set(-iw + 0.6, 0.95, -idp + 2.35); b.X.inside.push(lp); }   // suspension, veilleuse sur le coffre
  bLamp(b, 0.2, 1.7, 0.1);
  // cuisine (fond droit) : plan de travail, évier, carreaux bleus ; étagère au-dessus (partie haute)
  bAdd(b, 'inside', box(2.2, 0.86, 0.6), '#f2ece0', 1.75, 0.43, -idp + 0.3); bAdd(b, 'inside', box(2.25, 0.06, 0.64), '#9a7048', 1.75, 0.89, -idp + 0.3);
  bAdd(b, 'inside', box(0.5, 0.02, 0.4), '#5a6470', 1.3, 0.925, -idp + 0.3);
  for (let i = 0; i < 4; i++) bAdd(b, 'inside', box(0.55, 0.02, 0.01), '#3f6fa8', 0.98 + i * 0.52, 0.6, -idp + 0.61);
  bAdd(b, 'up', box(1.8, 0.05, 0.25), wood, 1.9, 1.6, -idp + 0.13);
  for (let i = 0; i < 6; i++) bAdd(b, 'up', cyl(0.06, 0.06, 0.16 + (i % 3) * 0.04, 8), ['#c8a050', '#a84a3a', '#5a8a50', '#e8e0c8'][i % 4], 1.15 + i * 0.28, 1.71 + (i % 3) * 0.02, -idp + 0.13);
  bAdd(b, 'inside', cyl(0.16, 0.13, 0.2, 10), '#b8643c', 2.3, 1.02, -idp + 0.3);   // marmite
  bColl(b, 1.3, -idp + 0.3, 0.45); bColl(b, 2.2, -idp + 0.3, 0.45);
  // cheminée (mur droit)
  bAdd(b, 'inside', box(0.5, 0.9, 1.3), '#e6dccb', iw - 0.25, 0.45, -0.3); bAdd(b, 'inside', box(0.42, 0.6, 0.9), '#2a2622', iw - 0.22, 0.32, -0.3);
  for (let i = 0; i < 3; i++) bAdd(b, 'inside', cyl(0.05, 0.05, 0.6, 6), '#6a4a30', iw - 0.3, 0.1 + i * 0.05, -0.3 + (i - 1) * 0.12, 0, 0, Math.PI / 2);
  bAdd(b, 'up', box(0.6, 1.8, 1.4), '#e6dccb', iw - 0.3, 1.9, -0.3); bColl(b, iw - 0.3, -0.3, 0.6);
  bPot(b, 'inside', iw - 0.35, 0, idp - 0.35, 1.2, '#e0c040');
  // ── terrasse sous treille
  const tz = D / 2 + 1.55;
  bAdd(b, 'low', box(W + 1.4, -b.low0, 3.1), '#cdbd9c', 0, b.low0 / 2 - 0.04, tz);
  bAdd(b, 'low', box(W + 1.3, 0.06, 3.0), '#d9c7a6', 0, -0.03, tz);
  // murets : plus de muret du côté où arrive le petit sentier (demande), on entre de plain-pied sur la terrasse
  const hpEnd = SITE.housePath && SITE.housePath[SITE.housePath.length - 1];
  for (const sx of [-1, 1]) { const m = bW(b, sx * (W / 2 + 0.55), tz), o = bW(b, -sx * (W / 2 + 0.55), tz);
    if (hpEnd && Math.hypot(m.x - hpEnd.x, m.z - hpEnd.z) < Math.hypot(o.x - hpEnd.x, o.z - hpEnd.z)) continue;
    bAdd(b, 'low', box(0.3, 0.45, 3.1), '#cbbfa6', sx * (W / 2 + 0.55), 0.2, tz); }
  for (const px of [-W / 2 - 0.3, -1, 1.6, W / 2 + 0.3]) { bAdd(b, 'up', cyl(0.07, 0.08, 2.45, 6), wood, px, 1.22, D / 2 + 2.9); bAdd(b, 'low', cyl(0.07, 0.08, 1.0, 6), wood, px, 0.5, D / 2 + 2.9); bColl(b, px, D / 2 + 2.9, 0.12); }
  for (let i = 0; i < 8; i++) bAdd(b, 'roof', box(0.08, 0.08, 3.2), wood, -W / 2 - 0.3 + i * (W + 0.6) / 7, 2.45, tz);
  bAdd(b, 'roof', box(W + 0.8, 0.1, 0.1), wood, 0, 2.42, D / 2 + 2.9);
  // treille : feuillage de vigne en cartes (comme les arbres), cep tordu le long d'un poteau, quelques grappes
  { const gb = new GB(), clumps = [];
    for (let x = -W / 2 - 0.1; x <= W / 2 + 0.1; x += 1.05) for (const z of [D / 2 + 0.6, D / 2 + 1.6, D / 2 + 2.6]) if (rnd() < 0.85) clumps.push({ c: V(x + R(-.3, .3), 2.62, z + R(-.2, .2)), r: R(0.65, 0.9) });
    const before = gb.p.length; canopy(gb, clumps, ['#2e4a1e', '#5e8a32', '#a6c45a'], 0.5, 22);
    for (let j = before; j < gb.p.length; j += 3) gb.p[j + 1] = 2.62 + (gb.p[j + 1] - 2.62) * 0.3;   // nappe aplatie posée sur les poutres
    const vine = new THREE.Mesh(gb.build(), LM.bush); vine.customDepthMaterial = LDM.bush; vine.castShadow = vine.receiveShadow = true; b.X.roof.push(vine); }
  { const px = W / 2 + 0.3, pz = D / 2 + 2.9, pts = [V(px - 0.25, -0.2, pz - 0.15), V(px - 0.3, 0.8, pz - 0.05), V(px - 0.15, 1.7, pz - 0.2), V(px - 0.4, 2.45, pz - 0.6), V(px - 1.6, 2.55, pz - 0.9)];
    bAdd(b, 'inside', barkTube(pts, t => 0.07 - 0.035 * t, { seg: 6, n: 12, c0: '#4e3a28', c1: '#7a6248', ridges: 5, ridgeAmp: 0.15, twist: 4, knob: 0.12 }), '#ffffff'); }
  for (let k = 0; k < 9; k++) { const gx = R(-W / 2, W / 2), gz = D / 2 + R(0.4, 2.8);
    for (let i = 0; i < 7; i++) b.P.roof.push(colorGeo(new THREE.IcosahedronGeometry(0.06, 0), tone(k % 3 ? '#4a2a4e' : '#8a9a3a', 0.12)).applyMatrix4(mat4(gx + R(-0.08, 0.08), 2.42 - i * 0.045, gz + R(-0.08, 0.08)))); }
  // table de terrasse, chaises, pots
  bAdd(b, 'inside', cyl(0.55, 0.55, 0.05, 16), '#f0ece2', 1.3, 0.74, tz); bAdd(b, 'inside', cyl(0.05, 0.08, 0.72, 8), '#4a4a4a', 1.3, 0.36, tz);
  bChair(b, 0.55, tz, Math.PI / 2, '#5a7aa0', '#5a7aa0'); bChair(b, 2.05, tz, -Math.PI / 2, '#5a7aa0', '#5a7aa0'); bColl(b, 1.3, tz, 0.65);
  bPot(b, 'low', doorX - 0.9, 0, D / 2 + 0.35, 1.1); bPot(b, 'low', doorX + 0.85, 0, D / 2 + 0.35, 0.9, '#e8e0f0'); bPot(b, 'low', -W / 2 - 0.4, 0.45, D / 2 + 0.6, 1, '#d2402e');
  // marches vers le terrain
  const st = Math.min(0.9, Math.max(0, -b.low0 - 0.4));
  for (let k = 0; k < 3; k++) bAdd(b, 'low', box(2.2, 0.16, 0.42), '#cbbfa6', -1.5, -st * (k + 1) / 3.2, D / 2 + 3.2 + k * 0.4);
  bFinish(b);
  // terrasse et marches praticables (rampe douce vers le sol)
  addDeck(bW(b, -W / 2 - 0.6, tz), bW(b, W / 2 + 0.6, tz), 1.5, b.fy);
  const a = bW(b, -1.5, D / 2 + 4.9), e = bW(b, -1.5, D / 2 + 3.0);
  addDeck(a, e, 1.1, b.fy, terrainH(a.x, a.z) + 0.03, 1.9);
}

// ════════════════════════════════════════════════════════════════════
//  La cabane de l'île à l'ouest (demande) : planches verticales, toit à deux pans en planches, sur pierres de
//  calage. On y entre : plancher, petit lit, bureau sous la fenêtre avec chaise, lampe à pétrole, carte et
//  livres, étagère. Dehors : billot avec sa hache, tas de bûches. Elle se pose sur le replat le plus proche de
//  (−231, −121), porte tournée vers la mer ; rien s'il n'y a pas de terre (autre graine).
// ════════════════════════════════════════════════════════════════════
function buildCabin() {
  let best = null;
  for (let r = 0; r < 40; r++) for (let a = 0; a < TAU; a += 0.2) {
    const x = -231 + Math.cos(a) * r, z = -121 + Math.sin(a) * r; if (terrainH(x, z) < 1.5) continue;
    let mx = -99, mn = 99; for (let i = -3.5; i <= 3.5; i += 1.75) for (let j = -3.5; j <= 3.5; j += 1.75) { const h = terrainH(x + i, z + j); mx = Math.max(mx, h); mn = Math.min(mn, h); }
    const sc = mx - mn + r * 0.02; if (mn > 1.2 && (!best || sc < best.sc)) best = { x, z, sc };
  }
  if (!best) return;
  let ry = 0, lo = 1e9; for (let a = 0; a < TAU; a += TAU / 16) { const h = terrainH(best.x + Math.sin(a) * 30, best.z + Math.cos(a) * 30); if (h < lo) { lo = h; ry = a; } }
  const W = 3.6, D = 3.2, H = 2.3, th = 0.12, RH = 1.1;
  const b = bNew({ x: best.x, z: best.z, ry, W, D, camD: 11 });
  const wood = () => tone('#8a6a48', 0.12), dark = '#5e4430';
  // pierres de calage, plancher
  for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) bAdd(b, 'low', jitter(box(0.42, -b.low0 + 0.1, 0.42), 0.04, sx * 3 + sz), tone('#b8b0a0', 0.1), sx * (W / 2 - 0.25), b.low0 / 2, sz * (D / 2 - 0.25));
  bAdd(b, 'low', box(W, 0.1, D), '#6e5236', 0, -0.06, 0);
  for (let i = 0; i < Math.floor((W - 0.2) / 0.2); i++) bAdd(b, 'inside', box(0.19, 0.02, D - 0.3), tone('#9a7650', 0.08), -W / 2 + 0.2 + i * 0.2, 0.0, 0);
  // murs (porte en façade +z, fenêtre côté +x), puis planches verticales et couvre-joints dehors
  const doorX = -0.7;
  bWall(b, -W / 2, D / 2 - th / 2, W / 2, D / 2 - th / 2, H, th, '#8a6a48', [{ c: W / 2 + doorX, w: 1.0, y0: 0, y1: 1.95 }]);
  bWall(b, -W / 2, -D / 2 + th / 2, W / 2, -D / 2 + th / 2, H, th, '#8a6a48', []);
  bWall(b, -W / 2 + th / 2, -D / 2 + th, -W / 2 + th / 2, D / 2 - th, H, th, '#8a6a48', []);
  bWall(b, W / 2 - th / 2, -D / 2 + th, W / 2 - th / 2, D / 2 - th, H, th, '#8a6a48', [{ c: D / 2 - th, w: 0.8, y0: 1.0, y1: 1.65 }]);
  for (let lx = -W / 2 + 0.2; lx < W / 2 - 0.1; lx += 0.2) {
    if (Math.abs(lx - doorX) > 0.55) bBox(b, 0.04, H, 0.03, lx, 0, D / 2 + 0.01, 0, dark); else bBox(b, 0.04, H - 1.95, 0.03, lx, 1.95, D / 2 + 0.01, 0, dark);
    bBox(b, 0.04, H, 0.03, lx, 0, -D / 2 - 0.01, 0, dark);
  }
  for (let lz = -D / 2 + 0.2; lz < D / 2 - 0.1; lz += 0.2) for (const sx of [-1, 1]) {
    if (sx > 0 && Math.abs(lz) < 0.5) { bBox(b, 0.03, 1.0, 0.04, sx * (W / 2 + 0.01), 0, lz, 0, dark); bBox(b, 0.03, H - 1.65, 0.04, sx * (W / 2 + 0.01), 1.65, lz, 0, dark); continue; }
    bBox(b, 0.03, H, 0.04, sx * (W / 2 + 0.01), 0, lz, 0, dark);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bBox(b, 0.14, H, 0.14, sx * (W / 2 - 0.02), 0, sz * (D / 2 - 0.02), 0, '#6a4c30');   // poteaux d'angle
  // fenêtre : cadre, vitre, petits volets ; porte entrouverte
  bGlass(b, W / 2 - th / 2, 0, Math.PI / 2, 0.8, 1.0, 1.65);
  for (const o of [-1, 1]) { bBox(b, 0.05, 0.75, 0.06, W / 2 + 0.03, 0.95, o * 0.43, 0, '#6a4c30'); }
  bBox(b, 0.1, 0.06, 0.95, W / 2 + 0.04, 0.95, 0, 0, '#6a4c30'); bBox(b, 0.05, 0.07, 0.95, W / 2 + 0.03, 1.66, 0, 0, '#6a4c30');
  for (const o of [-1, 1]) bBox(b, 0.03, 0.66, 0.42, W / 2 + 0.06, 1.0, o * 0.65, 0, '#5a7a6a');
  { const a = 2.8, ddx = Math.cos(a), ddz = Math.sin(a), hx = doorX - 0.5, hz = D / 2 + 0.03;   // porte ouverte vers l'extérieur, rabattue contre la façade
    bAdd(b, 'inside', box(0.82, 1.92, 0.05), '#6e5236', hx + ddx * 0.41, 0.97, hz + ddz * 0.41, Math.atan2(-ddz, ddx));
    for (const y of [0.4, 1.5]) bAdd(b, 'inside', box(0.7, 0.08, 0.03), '#5a4430', hx + ddx * 0.41 - ddz * 0.04, y, hz + ddz * 0.41 + ddx * 0.04 * -1 + 0.05, Math.atan2(-ddz, ddx)); }
  bDoorGlow(b, doorX, D / 2 - th - 0.02, 0.98, 1.93);
  // toit à deux pans en planches (faîtage selon x), pignons en planches
  const sl = Math.atan2(RH, D / 2), L = Math.hypot(D / 2 + 0.35, RH * (D / 2 + 0.35) / (D / 2));
  for (const sz of [-1, 1]) for (let i = 0; i < (W + 0.6) / 0.25; i++) bAdd(b, 'roof', box(0.24, 0.05, L), tone('#6e5a44', 0.12), -W / 2 - 0.3 + 0.12 + i * 0.25, H + RH / 2 + 0.02, sz * (D / 4 + 0.08), 0, sz * sl);
  bAdd(b, 'roof', box(W + 0.7, 0.1, 0.16), '#5a4632', 0, H + RH + 0.04, 0);
  // mousse : nappes de feuillage en cartes (comme les arbres), petites feuilles vert sombre, plaquées sur les pans
  { const gb = new GB(), clumps = [], top = H + RH + 0.1, ry = z => top - Math.abs(z) * Math.tan(sl);
    for (const sz of [-1, 1]) for (let c = 0; c < 11; c++) { const cx = R(-W / 2, W / 2), cz = sz * (c < 3 ? R(0.1, 0.4) : R(0.45, 1) * (D / 2 + 0.2)); clumps.push({ c: V(cx, ry(cz), cz), r: R(0.35, 0.6) }); }
    const before = gb.p.length; canopy(gb, clumps, ['#2c4219', '#4a6626', '#7c943a'], 0.15, 110);
    for (let j = before; j < gb.p.length; j += 3) { const x = gb.p[j], z = gb.p[j + 2]; gb.p[j] = clamp(x, -W / 2 - 0.25, W / 2 + 0.25); gb.p[j + 2] = clamp(z, -D / 2 - 0.4, D / 2 + 0.4); gb.p[j + 1] = ry(gb.p[j + 2]) + Math.max(0, gb.p[j + 1] - ry(z)) * 0.07; }   // aplatie sur la pente
    const moss = new THREE.Mesh(gb.build(), LM.bush); moss.customDepthMaterial = LDM.bush; moss.castShadow = moss.receiveShadow = true; b.X.roof.push(moss); }
  { const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -D / 2, 0, 0, D / 2, 0, RH, 0], 3)); tri.computeVertexNormals();
    for (const sx of [-1, 1]) { const t = tri.clone(); if (sx > 0) t.rotateY(Math.PI); bAdd(b, 'roof', t.toNonIndexed(), '#7e6044', sx * W / 2, H, 0); } }
  // ── intérieur : petit lit au fond à gauche
  const iw = W / 2 - th, idp = D / 2 - th;
  bAdd(b, 'inside', box(0.95, 0.3, 1.95), '#7a5634', -iw + 0.52, 0.15, -idp + 1.0);
  bAdd(b, 'inside', box(0.88, 0.14, 1.88), '#ece6d8', -iw + 0.52, 0.37, -idp + 1.0);
  bAdd(b, 'inside', box(0.92, 0.08, 1.25), '#b5543e', -iw + 0.52, 0.46, -idp + 1.3);   // couverture
  bAdd(b, 'inside', box(0.92, 0.09, 0.12), '#e6c06a', -iw + 0.52, 0.47, -idp + 0.7);   // liseré
  bAdd(b, 'inside', box(0.6, 0.12, 0.3), '#ffffff', -iw + 0.52, 0.5, -idp + 0.28);     // oreiller
  bAdd(b, 'inside', box(0.98, 0.7, 0.07), '#6a4a2e', -iw + 0.52, 0.35, -idp + 0.04);   // tête de lit
  bColl(b, -iw + 0.52, -idp + 0.55, 0.5); bColl(b, -iw + 0.52, -idp + 1.45, 0.5);
  b.beds = [{ x: -iw + 0.52, z: -idp + 1.0 }];
  // bureau sous la fenêtre, chaise, lampe à pétrole, carte, livres, encrier
  const dx = iw - 0.38;
  bAdd(b, 'inside', box(0.66, 0.05, 1.2), '#8a6440', dx, 0.76, 0); leg4(b, dx, 0, 0.66, 1.2, 0.74, '#6a4a2e');
  bAdd(b, 'inside', box(0.5, 0.18, 0.4), '#7a5634', dx, 0.6, 0.35);   // tiroir
  bAdd(b, 'inside', box(0.4, 0.005, 0.55), '#e8dcb8', dx - 0.02, 0.79, -0.05, 0.2);   // carte marine
  for (let k = 0; k < 3; k++) bAdd(b, 'inside', box(0.16, 0.04, 0.22), ['#2f5a8a', '#8a3a2a', '#3a6a3a'][k], dx + 0.15, 0.81 + k * 0.04, 0.42, k * 0.2);
  bAdd(b, 'inside', cyl(0.03, 0.035, 0.05, 8), '#20242a', dx - 0.2, 0.81, 0.3);
  bAdd(b, 'inside', cyl(0.06, 0.07, 0.08, 10), '#8a6a3a', dx + 0.12, 0.83, -0.42); bAdd(b, 'inside', cyl(0.04, 0.05, 0.14, 10), '#e8e4d8', dx + 0.12, 0.94, -0.42);
  { const f = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), lampMat); f.position.set(dx + 0.12, 0.98, -0.42); b.X.inside.push(f); }
  bChair(b, dx - 0.6, 0.05, -Math.PI / 2); bColl(b, dx, 0, 0.55);
  // étagère au-dessus du lit, coffre, ciré accroché près de la porte
  bAdd(b, 'inside', box(0.9, 0.04, 0.22), '#7a5634', -iw + 0.55, 1.35, -idp + 0.14);
  for (let k = 0; k < 5; k++) bAdd(b, 'inside', box(0.07, 0.2, 0.15), ['#6a3a2a', '#2f4a6a', '#a08040', '#3a5a3a', '#7a2a3a'][k], -iw + 0.25 + k * 0.1, 1.47, -idp + 0.14);
  bAdd(b, 'inside', box(0.75, 0.45, 0.45), '#6a4a2e', -iw + 0.45, 0.23, idp - 0.65); bColl(b, -iw + 0.45, idp - 0.65, 0.4);
  bAdd(b, 'inside', box(0.4, 0.8, 0.08), '#e0b030', doorX - 0.7, 1.1, idp - 0.06);
  bLamp(b, dx, 1.3, -0.4, 0.6);
  bFinish(b);
  // dehors : marche, billot avec hache, tas de bûches
  const at = (geo, lx, ly, lz, col, rx = 0, ryy = 0, rz = 0) => { const p = bW(b, lx, lz); put(geo, mat4(p.x, b.fy + ly, p.z, rx, ry + ryy, rz), col, { shadow: true }); };
  at(box(1.0, 0.2, 0.5), doorX, -0.2, D / 2 + 0.3, '#7a6a58');
  { const a = bW(b, doorX, D / 2 + 1.0), e = bW(b, doorX, D / 2 + 0.05); addDeck(a, e, 0.5, b.fy, terrainH(a.x, a.z) + 0.03, 0.8); }
  const gy = (lx, lz) => { const p = bW(b, lx, lz); return terrainH(p.x, p.z) - b.fy; };
  at(cyl(0.25, 0.28, 0.45, 10), 1.3, gy(1.3, D / 2 + 1.2) + 0.2, D / 2 + 1.2, tone('#7a5a3a', 0.05));
  at(box(0.05, 0.55, 0.05), 1.3, gy(1.3, D / 2 + 1.2) + 0.65, D / 2 + 1.2, '#5a4430', 0.5);
  at(box(0.2, 0.12, 0.03), 1.3, gy(1.3, D / 2 + 1.2) + 0.86, D / 2 + 1.06, '#6a6e72', 0.5);
  bColl(b, 1.3, D / 2 + 1.2, 0.35);
  for (let r = 0; r < 3; r++) for (let k = 0; k < 4 - r; k++) at(cyl(0.11, 0.11, 0.9, 7), -W / 2 - 0.45, gy(-W / 2 - 0.45, 0) + 0.1 + r * 0.19, -0.6 + (k + r * 0.5) * 0.23, tone('#8a6a48', 0.12), Math.PI / 2, 0, Math.PI / 2);
  bColl(b, -W / 2 - 0.45, -0.3, 0.45); bColl(b, -W / 2 - 0.45, 0.3, 0.45);
  SITE.cabin = { x: best.x, z: best.z, y: b.fy, door: bW(b, doorX, D / 2 + 1.6) };
}
// ════════════════════════════════════════════════════════════════════
//  Notre-Dame-de-la-Mer : chapelle de marins au sommet. Nef avec contreforts, abside en hémicycle, clocher-mur
//  à cloche, oculus, plaque au-dessus de la porte. Dedans : bancs, autel, statue de la Vierge,
//  ex-voto de bateaux et maquette suspendue.
// ════════════════════════════════════════════════════════════════════
function buildChapel() {
  const s = SITE.chapel, ry = Math.atan2(SITE.chapelFwd.x, SITE.chapelFwd.z), W = 6.8, D = 11.5, H = 5.6, th = 0.45, wall = '#f4eee2', stone = '#d6ccb8', stoneD = '#c4b89f';
  const b = CHAPEL_B = bNew({ x: s.x, z: s.z, ry, W, D, camD: 22, apse: 2.6 });
  // vue en coupe : chaque mur est une partie à part ; dedans, on ne cache que ceux tournés vers la caméra
  // (les autres restent entiers, on voit leurs vitraux de l'intérieur)
  bAdd(b, 'low', box(W + 0.6, -b.low0, D + 0.6), '#c8bca4', 0, b.low0 / 2 - 0.02, 0);
  bAdd(b, 'low', cyl(3.0, 3.0, -b.low0, 20), '#c8bca4', 0, b.low0 / 2 - 0.02, -D / 2);
  // dallage : calcaire clair, allée centrale plus ocre
  const ni = Math.floor((W - 0.2) / 0.6), nj = Math.floor((D - 0.1) / 0.5);
  for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) bAdd(b, 'inside', box(0.58, 0.04, 0.48), tone(i === (ni >> 1) ? '#c9b48e' : '#ddd3c0', 0.05), -(ni - 1) * 0.3 + i * 0.6, 0.0, -D / 2 + 0.3 + j * 0.5);
  for (let k = 0; k < 9; k++) for (let j = 0; j < 5; j++) { const a = Math.PI + k / 8 * Math.PI, r = 0.4 + j * 0.45; bAdd(b, 'inside', box(0.42, 0.04, 0.42), tone('#d6ccb8', 0.05), Math.cos(a) * r, 0, -D / 2 + Math.sin(a) * r); }
  // ── murs. Façade : porte en plein cintre, rosace percée
  const WZ = [-3.5, 0, 3.5], wy0 = 1.4, wy1 = 4.25, ww = 1.05, ROY = 4.85, ROR = 0.62;
  b.upPart = 'upF';
  // (une seule ouverture haute : bWall ne sait pas empiler deux trous au même endroit ; on rebouche entre porte et rosace)
  bWall(b, -W / 2, D / 2 - th / 2, W / 2, D / 2 - th / 2, H, th, wall, [{ c: W / 2, w: 1.5, y0: 0, y1: ROY + ROR }]);
  bBox(b, 1.5, ROY - ROR - 2.9, th, 0, 2.9, D / 2 - th / 2, 0, wall);
  for (const sx of [-1, 1]) bBox(b, (1.5 - ROR * 2) / 2 + 0.01, ROR * 2, th, sx * (ROR + (1.5 - ROR * 2) / 4), ROY - ROR, D / 2 - th / 2, 0, wall);
  { const ro = new THREE.Mesh(new THREE.PlaneGeometry(ROR * 2, ROR * 2), vitrailMat(11, 'rose')); ro.position.set(0, ROY, D / 2 - th / 2); b.X.upF.push(ro); }
  // côtés : trois grands vitraux en plein cintre, encadrés de pierre dedans et dehors
  for (const sx of [-1, 1]) {
    const k = sx < 0 ? 'upL' : 'upR', xw = sx * (W / 2 - th / 2); b.upPart = k;
    bWall(b, xw, -D / 2 + th, xw, D / 2 - th, H, th, wall, WZ.map(z => ({ c: z + D / 2 - th, w: ww, y0: wy0, y1: wy1 })));
    WZ.forEach((z, i) => {
      bGlass(b, xw, z, Math.PI / 2, ww, wy0, wy1, vitrailMat(i + (sx > 0 ? 3 : 0)), k);
      for (const o of [-1, 1]) {
        const x = xw + o * (th / 2 + 0.03);
        for (const e of [-1, 1]) bAdd(b, k, box(0.06, wy1 - wy0 + 0.1, 0.16), stone, x, (wy0 + wy1) / 2, z + e * (ww / 2 + 0.08));
        bAdd(b, k, box(o * sx > 0 ? 0.2 : 0.08, 0.1, ww + 0.36), stone, x + o * (o * sx > 0 ? 0.07 : 0), wy0 - 0.05, z);   // appui
        bAdd(b, k, box(0.08, 0.2, ww + 0.36), stone, x, wy1 + 0.1, z);   // linteau
        bAdd(b, k, box(0.1, 0.32, 0.22), stoneD, x + o * 0.02, wy1 + 0.16, z);   // clé
      }
      // tache de lumière colorée au sol, sous le vitrail
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(ww * 1.1, 2.2).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), poolMat(i + (sx > 0 ? 3 : 0)));
      pool.position.set(sx * (W / 2 - th - 1.25), 0.035, z + 0.25); pool.renderOrder = 1; b.X.inside.push(pool);
    });
    // contreforts à ressaut entre les vitraux et aux angles
    for (const z of [-D / 2 + 0.4, -1.75, 1.75, D / 2 - 0.4]) { bBox(b, 0.55, 2.4, 0.65, sx * (W / 2 + 0.22), 0, z, 0, stone); bBox(b, 0.4, 1.5, 0.55, sx * (W / 2 + 0.15), 2.4, z, 0, stone); bAdd(b, k, box(0.46, 0.12, 0.6), stoneD, sx * (W / 2 + 0.16), 3.95, z); }
    // génoise sous l'avant-toit (deux rangs de tuiles)
    bAdd(b, 'roof', box(0.3, 0.1, D + 0.3), '#b8603e', sx * (W / 2 + 0.1), H - 0.2, 0); bAdd(b, 'roof', box(0.42, 0.1, D + 0.4), '#c46a45', sx * (W / 2 + 0.16), H - 0.06, 0);
  }
  // fond de nef : grande arcade vers l'abside
  b.upPart = 'upB';
  bWall(b, -W / 2, -D / 2 + th / 2, W / 2, -D / 2 + th / 2, H, th, wall, [{ c: W / 2, w: 4.4, y0: 0, y1: 4.1 }]);
  bAdd(b, 'upB', box(4.7, 0.3, th + 0.12), stone, 0, 4.25, -D / 2 + th / 2);
  // abside : hémicycle de murs, deux vitraux étroits, toit en demi-cône de tuiles
  const AR = 2.7, NS = 12;
  for (let k = 0; k < NS; k++) {
    const a0 = Math.PI + k / NS * Math.PI, a1 = Math.PI + (k + 1) / NS * Math.PI;
    const x0 = Math.cos(a0) * AR, z0 = -D / 2 + Math.sin(a0) * AR, x1 = Math.cos(a1) * AR, z1 = -D / 2 + Math.sin(a1) * AR, L = Math.hypot(x1 - x0, z1 - z0);
    const win = k === 3 || k === 8;
    bWall(b, x0, z0, x1, z1, 4.2, 0.42, wall, win ? [{ c: L / 2, w: 0.5, y0: 1.5, y1: 3.5 }] : []);
    if (win) bGlass(b, (x0 + x1) / 2, (z0 + z1) / 2, Math.atan2(-(z1 - z0), x1 - x0), 0.5, 1.5, 3.5, vitrailMat(7 + k), 'upB');
  }
  bAdd(b, 'roof', new THREE.ConeGeometry(AR + 0.45, 1.6, 18, 1, false, Math.PI / 2, Math.PI), '#c97250', 0, 4.2 + 0.78, -D / 2);
  b.upPart = null;
  // toit, clocher-mur à deux cloches, croix
  bAdd(b, 'roof', roof(W + 0.8, D + 0.5, 2.3, '#c97250'), '#c97250', 0, H - 0.05, 0);
  const cz = D / 2 - 0.25;
  bAdd(b, 'roof', box(3.2, 2.6, 0.5), wall, 0, H + 2.5, cz);
  bAdd(b, 'roof', new THREE.CylinderGeometry(1.6, 1.6, 0.5, 20, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2), wall, 0, H + 3.8, cz);
  for (const sx of [-0.75, 0.75]) {
    bAdd(b, 'roof', box(0.7, 1.0, 0.56), '#5e5446', sx, H + 2.75, cz); bAdd(b, 'roof', new THREE.CylinderGeometry(0.35, 0.35, 0.56, 12, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2), '#5e5446', sx, H + 3.25, cz);
    bAdd(b, 'roof', new THREE.SphereGeometry(0.28, 12, 8, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI), '#b08a3e', sx, H + 3.2, cz);
  }
  bAdd(b, 'roof', box(3.5, 0.14, 0.62), stone, 0, H + 1.2, cz);
  bAdd(b, 'roof', box(0.12, 1.0, 0.12), '#e8e2d6', 0, H + 5.85, cz); bAdd(b, 'roof', box(0.6, 0.12, 0.12), '#e8e2d6', 0, H + 6.05, cz);
  // façade : soubassement, chaînes d'angle, porte en plein cintre (tympan), plaque, marches
  for (const sx of [-1, 1]) for (let k = 0; k < 9; k++) bBox(b, 0.34 + (k % 2) * 0.14, 0.55, 0.1, sx * (W / 2 - 0.24 - (k % 2) * 0.07), k * 0.6, D / 2 + 0.01, 0, tone(stone, 0.04));
  b.upPart = 'upF';
  for (const sx of [-1, 1]) bBox(b, 0.3, 2.9, 0.14, sx * 0.9, 0, D / 2 + 0.02, 0, stone);
  b.upPart = null;
  bAdd(b, 'upF', new THREE.TorusGeometry(0.9, 0.15, 6, 18, Math.PI), stone, 0, 2.9, D / 2 + 0.03);
  bAdd(b, 'upF', new THREE.CircleGeometry(0.75, 18, 0, Math.PI), '#e6dcc8', 0, 2.9, D / 2 + 0.01);
  bAdd(b, 'upF', new THREE.TorusGeometry(ROR + 0.08, 0.12, 6, 24), stone, 0, ROY, D / 2 + 0.03);
  const plaque = textMesh('NOTRE-DAME-DE-LA-MER', 2.6, 0.34); plaque.position.set(0, 3.98, D / 2 + 0.03); b.X.upF.push(plaque);
  for (let k = 0; k < 3; k++) bAdd(b, 'low', box(2.6 - k * 0.2, 0.16, 0.45), stone, 0, -0.08 - k * 0.16, D / 2 + 0.3 + k * 0.42);
  bDoorGlow(b, 0, D / 2 - th - 0.02, 1.48, 2.88);
  // vantaux ouverts
  // la porte : deux battants de planches cloutées, pentures de fer, anneau ; entrouverts vers l'intérieur
  for (const sx of [-1, 1]) {
    const a = 0.75, hx = sx * 0.74, hz = D / 2 - th + 0.04, ux = -sx * Math.cos(a), uz = -Math.sin(a), ry = sx > 0 ? Math.PI - a : a;
    const at = (u, y, n, w, h, d, c) => bAdd(b, 'inside', box(w, h, d), c, hx + ux * u - uz * n * sx, y, hz + uz * u + ux * n * sx, ry);
    for (let k = 0; k < 4; k++) at(0.09 + k * 0.18, 1.42, 0, 0.17, 2.84, 0.07, tone('#7a5232', 0.08));   // planches
    for (const y of [0.45, 1.45, 2.45]) { at(0.36, y, 0.05, 0.7, 0.11, 0.03, '#5a3e26'); at(0.22, y, -0.05, 0.42, 0.06, 0.02, '#2e2a26'); }   // traverses + pentures
    at(0.62, 1.15, -0.06, 0.05, 0.12, 0.05, '#2e2a26');   // anneau
  }
  // ── intérieur : bancs de part et d'autre de l'allée
  for (let r = 0; r < 6; r++) for (const sx of [-1, 1]) {
    const x = sx * 1.75, z = D / 2 - 2.4 - r * 1.15;
    bAdd(b, 'inside', box(2.1, 0.06, 0.42), '#7a5636', x, 0.45, z); bAdd(b, 'inside', box(2.1, 0.5, 0.05), '#6a4a2e', x, 0.75, z + 0.22);
    for (const e of [-1, 1]) bAdd(b, 'inside', box(0.06, 0.95, 0.5), '#6a4a2e', x + e * 1.02, 0.47, z + 0.03);
    bColl(b, x - 0.6, z, 0.32); bColl(b, x + 0.6, z, 0.32);
  }
  // chœur : marche, autel nappé, cierges, fleurs ; statue de la Vierge au fond de l'abside
  bAdd(b, 'inside', new THREE.CylinderGeometry(2.3, 2.3, 0.15, 20, 1, false, Math.PI / 2, Math.PI), '#e2d8c4', 0, 0.075, -D / 2 + 0.6);
  bAdd(b, 'inside', box(1.8, 0.95, 0.8), '#e8e0cf', 0, 0.62, -D / 2 - 0.3); bAdd(b, 'inside', box(1.95, 0.04, 0.9), '#ffffff', 0, 1.11, -D / 2 - 0.3);
  bAdd(b, 'inside', box(1.95, 0.35, 0.01), '#ffffff', 0, 0.95, -D / 2 + 0.16);
  for (const sx of [-0.7, 0.7]) { bAdd(b, 'inside', cyl(0.04, 0.04, 0.35, 8), '#f6f0e0', sx, 1.3, -D / 2 - 0.3); bAdd(b, 'inside', cyl(0.07, 0.05, 0.06, 8), '#b08a3e', sx, 1.14, -D / 2 - 0.3); { const f = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), lampMat); f.position.set(sx, 1.5, -D / 2 - 0.3); b.X.inside.push(f); } }
  bPot(b, 'inside', -0.25, 1.13, -D / 2 - 0.35, 0.6, '#f4f0ff'); bPot(b, 'inside', 0.25, 1.13, -D / 2 - 0.35, 0.6, '#e8b0c0');
  bColl(b, 0, -D / 2 - 0.3, 0.9);
  // lampions entre les vitraux (veilleuses de marins)
  for (const sx of [-1, 1]) for (const z of [-1.75, 1.75]) { const f = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.14, 8), lampMat); f.position.set(sx * (W / 2 - th - 0.12), 1.05, z); b.X.inside.push(f); }
  bLamp(b, 0, 2.2, -1.5, 1.5);
  // la Vierge : socle, robe bleue, voile blanc, auréole dorée, l'Enfant dans les bras
  const vz = -D / 2 - 2.0;
  bAdd(b, 'inside', box(0.7, 0.7, 0.5), '#d6ccb8', 0, 0.35, vz); bAdd(b, 'inside', new THREE.ConeGeometry(0.34, 1.25, 12), '#3f6fb8', 0, 1.32, vz);
  bAdd(b, 'inside', new THREE.SphereGeometry(0.14, 12, 8), '#f0d6c0', 0, 2.03, vz); bAdd(b, 'inside', new THREE.SphereGeometry(0.17, 12, 8, 0, TAU, 0, Math.PI * 0.6), '#f6f2ea', 0, 2.06, vz - 0.02);
  bAdd(b, 'inside', new THREE.TorusGeometry(0.22, 0.02, 6, 20), '#e0b84a', 0, 2.12, vz - 0.12); bAdd(b, 'inside', new THREE.SphereGeometry(0.08, 10, 8), '#f0d6c0', 0.13, 1.72, vz + 0.18);
  bColl(b, 0, vz, 0.45);
  // ex-voto : petits bateaux sur une console sous chaque vitrail, et une maquette suspendue au-dessus de la nef
  for (const sx of [-1, 1]) for (const z of WZ) {
    bAdd(b, 'inside', box(0.25, 0.04, 0.8), '#8a6a48', sx * (W / 2 - th - 0.12), 0.95, z);
    bAdd(b, 'inside', hullGeo(0.7, 0.22, 0.14, '#f4f1ea', z > 0 ? '#c0453a' : '#2f6fa8', '#3a3530', 0.1), '#ffffff', sx * (W / 2 - th - 0.12), 1.0, z, Math.PI / 2 * sx);
  }
  const ship = new THREE.Group(), hm = new THREE.Mesh(hullGeo(1.5, 0.45, 0.32, '#3a2c22', '#c8a050', '#2a2420', 0.25), lam({ vertexColors: true, side: THREE.DoubleSide })); ship.add(hm);
  for (const [z, h] of [[-0.35, 1.0], [0.25, 1.2]]) { const m = new THREE.Mesh(cyl(0.015, 0.02, h, 5), lam({ color: 0x5a4636 })); m.position.set(0, h / 2 + 0.2, z); ship.add(m); const sl = new THREE.Mesh(box(0.02, h * 0.55, 0.42), lam({ color: 0xf2ead8 })); sl.position.set(0, h * 0.55 + 0.2, z); ship.add(sl); }
  const cord = new THREE.Mesh(cyl(0.006, 0.006, 1.6, 3), lam({ color: 0x555049 })); cord.position.set(0, 2.0, 0); ship.add(cord);
  ship.position.set(0, 2.9, 0.8); ship.rotation.y = 0.4; ship.traverse(o => { if (o.isMesh) o.castShadow = true; }); b.X.inside.push(ship);
  bFinish(b);
  // abside et parvis praticables
  addDeck(bW(b, 0, -D / 2 + 0.3), bW(b, 0, -D / 2 - AR + 0.2), AR - 0.2, b.fy);
  const a = bW(b, 0, D / 2 + 2.2), e = bW(b, 0, D / 2 + 0.05);
  addDeck(a, e, 1.25, b.fy, terrainH(a.x, a.z) + 0.03, 1.4);
  const fork = SITE.housePath ? [SITE.housePath[0]] : [];   // embranchement : pas de marche autour, on y passe de plain-pied
  pathDetails(SITE.path, 0.22, fork); if (SITE.housePath) pathDetails(SITE.housePath, 0.5, fork);
}
// ── sentiers (crique → chapelle, plage → maison) : pierres de bordure, marches de rondins dans les raidillons
const PATH_LOGS = [];   // rondins déjà posés (tous sentiers) : à un embranchement, pas deux marches en travers l'une de l'autre
const _dSeg = (px, pz, L) => { const dx = L.bx - L.ax, dz = L.bz - L.az, t = clamp(((px - L.ax) * dx + (pz - L.az) * dz) / (dx * dx + dz * dz), 0, 1); return Math.hypot(L.ax + dx * t - px, L.az + dz * t - pz); };
function pathDetails(P, riser = 0.22, avoid = []) {
  let acc = 0, nextStone = 0, nextStep = 0;
  for (let s = 0; s < P.length - 1; s++) {
    const a = P[s], c = P[s + 1], L = Math.hypot(c.x - a.x, c.z - a.z); if (L < 1e-3) continue;
    const ux = (c.x - a.x) / L, uz = (c.z - a.z) / L, ang = Math.atan2(-uz, ux);
    for (let t = 0; t < L; t += 0.25) {
      const d = acc + t, x = a.x + ux * t, z = a.z + uz * t;
      if (terrainH(x, z) < 1.2) continue;   // pas sur la plage
      if (d >= nextStone) {   // pierres plates à demi enterrées sur les bords, irrégulières
        nextStone = d + R(0.7, 1.6);
        for (const sd of [-1, 1]) {
          if (rnd() < 0.3) continue;
          const o = R(0.85, 1.05), px = x - uz * o * sd, pz = z + ux * o * sd, sc = R(0.7, 1.3);
          put(jitter(new THREE.IcosahedronGeometry(0.22, 0).scale(1.4 * sc, 0.55 * sc, sc), 0.03, d * 3 + sd), mat4(px, terrainH(px, pz) - 0.04, pz, 0, R(0, TAU)), tone('#cfc6b4', 0.12), { flat: true, shadow: false });
        }
      }
      // marches de rondins là où ça grimpe
      const sl = Math.abs(terrainH(x + ux * 0.8, z + uz * 0.8) - terrainH(x - ux * 0.8, z - uz * 0.8)) / 1.6;
      if (sl > 0.17 && d >= nextStep) {
        nextStep = d + clamp(riser / sl, 0.9, riser > 0.3 ? 2.2 : 1.8);
        const lg = { ax: x - uz * 0.85, az: z + ux * 0.85, bx: x + uz * 0.85, bz: z - ux * 0.85 };
        let hit = avoid.some(q => Math.hypot(q.x - x, q.z - z) < 3);
        for (const o of PATH_LOGS) for (let k = 0; k <= 8 && !hit; k++) { const f = k / 8; if (_dSeg(lg.ax + (lg.bx - lg.ax) * f, lg.az + (lg.bz - lg.az) * f, o) < 0.45) hit = true; }
        if (hit) continue;
        PATH_LOGS.push(lg);
        const h = terrainH(x, z);
        put(new THREE.CylinderGeometry(0.09, 0.09, 1.6, 7).rotateX(Math.PI / 2), mat4(x, h + 0.03, z, 0, ang), tone("#7a5a3a", 0.1), { shadow: false });
        for (const sd of [-1, 1]) put(cyl(0.035, 0.035, 0.3, 5), mat4(x - uz * 0.8 * sd + ux * 0.1, h, z + ux * 0.8 * sd + uz * 0.1), '#5a4430', { shadow: false });
      }
    }
    acc += L;
  }
}

// ════════════════════════════════════════════════════════════════════
//  Vitres qui s'allument la nuit (vues du dehors) et vitraux de la chapelle
// ════════════════════════════════════════════════════════════════════
const NIGHT_MATS = [];   // matériaux émissifs : { m, day, night } — réglés par updateLight selon LIGHT.night
const winGlass = lam({ color: 0x33414c, emissive: 0xffbf6a, emissiveIntensity: 0, side: THREE.DoubleSide }, { caus: false });
NIGHT_MATS.push({ m: winGlass, day: 0.02, night: 1.5 });
// vitrail en plein cintre (ou rosace) : losanges de bleus, bordure perlée rouge et or, médaillon au centre
// (étoile de la mer, barque, poisson, ancre, soleil sur les vagues, colombe). Deux textures : la couleur,
// et la lumière (les écoinçons de pierre autour de l'arc ne s'allument pas).
const VCOL = ['#1f4fa8', '#2a6cc8', '#c8322c', '#e8b030', '#2f8a4a', '#7a3a9a', '#e8e0c0', '#3aa0b8'];
function vitrailDraw(g, w, h, seed, kind, em) {
  const r = mulberry32(seed * 7 + 3), lead = '#1a1a1a';
  g.fillStyle = lead; g.fillRect(0, 0, w, h);
  g.save(); g.beginPath();
  if (kind === 'rose') g.arc(w / 2, h / 2, w / 2 - 1, 0, TAU); else { g.moveTo(0, h); g.lineTo(0, w / 2); g.arc(w / 2, w / 2, w / 2, Math.PI, 0); g.lineTo(w, h); g.closePath(); }
  g.clip();
  if (kind === 'rose') {   // rosace : deux couronnes de pétales, cœur d'or, rayons de plomb
    const cx = w / 2, cy = h / 2, R0 = w / 2;
    g.fillStyle = VCOL[0]; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; g.fillStyle = VCOL[k % 2 ? 1 : 7]; g.beginPath(); g.ellipse(cx + Math.cos(a) * R0 * 0.72, cy + Math.sin(a) * R0 * 0.72, R0 * 0.2, R0 * 0.13, a, 0, TAU); g.fill(); }
    for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * TAU; g.fillStyle = VCOL[k % 2 ? 2 : 5]; g.beginPath(); g.ellipse(cx + Math.cos(a) * R0 * 0.38, cy + Math.sin(a) * R0 * 0.38, R0 * 0.2, R0 * 0.12, a, 0, TAU); g.fill(); }
    g.strokeStyle = lead; g.lineWidth = 2.5; for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R0, cy + Math.sin(a) * R0); g.stroke(); }
    for (const rr of [0.55, 0.92]) { g.beginPath(); g.arc(cx, cy, R0 * rr, 0, TAU); g.stroke(); }
    g.fillStyle = VCOL[3]; g.beginPath(); g.arc(cx, cy, R0 * 0.17, 0, TAU); g.fill(); g.stroke();
  } else {
    // fond : losanges, du bleu profond (haut) au bleu-vert (bas)
    const cs = w / 6;
    for (let y = -cs; y < h + cs; y += cs) for (let x = -cs; x < w + cs; x += cs) {
      const t = y / h, q = r();
      g.fillStyle = q < 0.12 ? VCOL[3] : q < 0.2 ? VCOL[2] : q < 0.26 ? VCOL[6] : t < 0.5 ? (q < 0.6 ? VCOL[0] : VCOL[1]) : (q < 0.6 ? VCOL[1] : VCOL[7]);
      g.beginPath(); g.moveTo(x + cs / 2, y); g.lineTo(x + cs, y + cs / 2); g.lineTo(x + cs / 2, y + cs); g.lineTo(x, y + cs / 2); g.closePath(); g.fill();
      g.strokeStyle = lead; g.lineWidth = 1.6; g.stroke();
    }
    // bordure perlée
    const bw = w * 0.1; g.lineWidth = bw; g.strokeStyle = VCOL[2];
    g.beginPath(); g.moveTo(bw / 2, h); g.lineTo(bw / 2, w / 2); g.arc(w / 2, w / 2, w / 2 - bw / 2, Math.PI, 0); g.lineTo(w - bw / 2, h); g.stroke();
    g.fillStyle = VCOL[3]; for (let y = w / 2; y < h; y += bw * 1.6) for (const x of [bw / 2, w - bw / 2]) { g.beginPath(); g.arc(x, y, bw * 0.28, 0, TAU); g.fill(); }
    for (let k = 1; k < 8; k++) { const a = Math.PI + k / 8 * Math.PI; g.beginPath(); g.arc(w / 2 + Math.cos(a) * (w / 2 - bw / 2), w / 2 + Math.sin(a) * (w / 2 - bw / 2), bw * 0.28, 0, TAU); g.fill(); }
    g.lineWidth = 2; g.strokeStyle = lead; for (const o of [0, bw]) { g.beginPath(); g.moveTo(o, h); g.lineTo(o, w / 2); g.arc(w / 2, w / 2, w / 2 - o, Math.PI, 0); g.lineTo(w - o, h); g.stroke(); }
    // médaillon
    const mx = w / 2, my = h * 0.5, mr = w * 0.3;
    g.fillStyle = VCOL[6]; g.beginPath(); g.arc(mx, my, mr, 0, TAU); g.fill();
    g.lineWidth = 3; g.strokeStyle = VCOL[3]; g.stroke(); g.lineWidth = 1.5; g.strokeStyle = lead; g.beginPath(); g.arc(mx, my, mr + 2, 0, TAU); g.stroke();
    g.fillStyle = VCOL[3]; g.strokeStyle = lead; g.lineWidth = 2; const m = seed % 6, u = mr / 16;
    if (m === 0) { g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k / 10 * TAU, rr = (k % 2 ? 5 : 12) * u; g.lineTo(mx + Math.cos(a) * rr, my + Math.sin(a) * rr); } g.closePath(); g.fill(); g.stroke(); }
    else if (m === 1) { g.fillStyle = '#8a4a2a'; g.beginPath(); g.moveTo(mx - 11 * u, my + 5 * u); g.lineTo(mx + 11 * u, my + 5 * u); g.lineTo(mx + 7 * u, my + 10 * u); g.lineTo(mx - 7 * u, my + 10 * u); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#f4f0e0'; g.beginPath(); g.moveTo(mx, my - 11 * u); g.lineTo(mx, my + 4 * u); g.lineTo(mx + 9 * u, my + 4 * u); g.closePath(); g.fill(); g.stroke(); g.fillStyle = VCOL[1]; g.fillRect(mx - mr, my + 10 * u, mr * 2, mr); }
    else if (m === 2) { g.fillStyle = VCOL[7]; g.beginPath(); g.ellipse(mx - 2 * u, my, 10 * u, 5 * u, 0, 0, TAU); g.fill(); g.stroke(); g.beginPath(); g.moveTo(mx + 7 * u, my); g.lineTo(mx + 13 * u, my - 5 * u); g.lineTo(mx + 13 * u, my + 5 * u); g.closePath(); g.fill(); g.stroke(); g.fillStyle = lead; g.beginPath(); g.arc(mx - 8 * u, my - u, u, 0, TAU); g.fill(); }
    else if (m === 3) { g.lineWidth = 3 * u; g.strokeStyle = '#3a3a48'; g.beginPath(); g.moveTo(mx, my - 10 * u); g.lineTo(mx, my + 9 * u); g.moveTo(mx - 6 * u, my - 5 * u); g.lineTo(mx + 6 * u, my - 5 * u); g.stroke(); g.beginPath(); g.arc(mx, my + 2 * u, 8 * u, 0.2, Math.PI - 0.2); g.stroke(); g.beginPath(); g.arc(mx, my - 12 * u, 2.5 * u, 0, TAU); g.stroke(); }
    else if (m === 4) { g.beginPath(); g.arc(mx, my, 6 * u, Math.PI, 0); g.fill(); g.stroke(); g.fillStyle = VCOL[1]; for (let k = 0; k < 2; k++) { g.beginPath(); g.moveTo(mx - mr, my + (2 + k * 5) * u); for (let x = -16; x <= 16; x += 4) g.quadraticCurveTo(mx + (x - 2) * u, my + (k * 5 - 1) * u, mx + x * u, my + (2 + k * 5) * u); g.lineTo(mx + mr, my + mr); g.lineTo(mx - mr, my + mr); g.fill(); g.stroke(); } }
    else { g.fillStyle = '#f8f6f0'; g.beginPath(); g.ellipse(mx, my, 7 * u, 4 * u, -0.3, 0, TAU); g.fill(); g.stroke(); for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(mx, my - u); g.quadraticCurveTo(mx + sd * 6 * u, my - 14 * u, mx + sd * 13 * u, my - 8 * u); g.lineTo(mx + sd * 2 * u, my + u); g.closePath(); g.fill(); g.stroke(); } }
    // petits médaillons en haut et en bas
    for (const [yy, c] of [[w * 0.55, VCOL[2]], [h * 0.84, VCOL[4]]]) { g.fillStyle = c; g.beginPath(); g.arc(mx, yy, w * 0.12, 0, TAU); g.fill(); g.strokeStyle = lead; g.lineWidth = 2; g.stroke(); g.fillStyle = VCOL[3]; g.beginPath(); g.arc(mx, yy, w * 0.045, 0, TAU); g.fill(); }
  }
  g.restore();
  // hors de l'arc : pierre (couleur) ou noir (lumière)
  g.save(); g.beginPath(); g.rect(0, 0, w, h);
  if (kind === 'rose') g.arc(w / 2, h / 2, w / 2 - 1, 0, TAU, true); else { g.moveTo(0, h); g.lineTo(w, h); g.lineTo(w, w / 2); g.arc(w / 2, w / 2, w / 2, 0, Math.PI, true); g.closePath(); }
  g.clip('evenodd'); g.fillStyle = em ? '#000' : '#e4dccb'; g.fillRect(0, 0, w, h); g.restore();
  if (em) { g.globalCompositeOperation = 'multiply'; g.fillStyle = '#ddd'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over'; }
}
function vitrailMat(seed, kind) {
  const w = kind === 'rose' ? 128 : 96, h = kind === 'rose' ? 128 : 256;
  const t = canvasTex(w, h, (g, W, H) => vitrailDraw(g, W, H, seed, kind, false)), te = canvasTex(w, h, (g, W, H) => vitrailDraw(g, W, H, seed, kind, true));
  const m = lam({ map: t, emissive: 0xffffff, emissiveMap: te, emissiveIntensity: 0.4, side: THREE.DoubleSide }, { caus: false });
  NIGHT_MATS.push({ m, day: 0.45, night: 1.4 }); return m;
}
// lumière colorée projetée au sol par un vitrail (le jour seulement)
const POOLS = [];
function poolMat(seed) {
  const t = canvasTex(96, 256, (g, W, H) => { vitrailDraw(g, W, H, seed, 'arc', true); });
  const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.3, fog: false });
  POOLS.push(m); return m;
}
// vitre dans un trou de mur : plan au milieu de l'épaisseur (repère local du bâtiment)
function bGlass(b, x, z, ry, w, y0, y1, mat = winGlass, part = 'up') {
  if (part === 'up' && b.sides) part = sideKey(b, x, z);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, y1 - y0), mat); m.position.set(x, (y0 + y1) / 2, z); m.rotation.y = ry; b.X[part].push(m); return m;
}
const doorGlow = new THREE.MeshBasicMaterial({ color: 0xffb860, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false });
// lueur chaude dans l'embrasure d'une porte (la nuit seulement)
function bDoorGlow(b, x, z, w, h) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), doorGlow); m.position.set(x, h / 2, z); m.renderOrder = 2; b.X[b.sides ? sideKey(b, x, z) : 'up'].push(m); }
function updateNightGlass() { lampMat.emissiveIntensity = lerp(0.1, 2.2, LIGHT.night); for (const o of NIGHT_MATS) o.m.emissiveIntensity = lerp(o.day, o.night, LIGHT.night); for (const m of POOLS) m.opacity = 0.32 * (1 - smooth(0.1, 0.6, LIGHT.night)); doorGlow.opacity = smooth(0.35, 0.9, LIGHT.night) * 0.55; doorGlow.visible = doorGlow.opacity > 0.01; }

// ════════════════════════════════════════════════════════════════════
//  Le phare de l'îlot : tour blanche à fût conique sur un socle de pierre, escalier en colimaçon intérieur
//  jusqu'à la galerie, lanterne vitrée à coupole rouge. La tour est faite d'anneaux de 1 m : quand on y monte,
//  ceux au-dessus de la tête disparaissent (on voit le personnage dans l'escalier). Maison du gardien à côté.
// ════════════════════════════════════════════════════════════════════
const LAMP = { mesh: null, beam: null, lens: null, pt: null, glare: null };
const LH = { bands: [], top: null, TH: 14, Rb: 2.7, Rt: 1.95, wall: 0.36, rw: 0.95, inside: false, cam: null };
const lhR = y => lerp(LH.Rb, LH.Rt, clamp(y / LH.TH));
function flipGeo(g) { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i += 3) for (const A of [p, n]) { const t = [A.getX(i + 1), A.getY(i + 1), A.getZ(i + 1)]; A.setXYZ(i + 1, A.getX(i + 2), A.getY(i + 2), A.getZ(i + 2)); A.setXYZ(i + 2, ...t); }
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); return g; }
function buildLighthouse() {
  const s = SITE.lighthouse, TH = LH.TH, wl = LH.wall;
  let fy = -99; for (let a = 0; a < TAU; a += 0.4) for (const r of [0, 1.5, 2.8]) fy = Math.max(fy, terrainH(s.x + Math.cos(a) * r, s.z + Math.sin(a) * r)); fy += 0.15;
  LH.x = s.x; LH.z = s.z; LH.fy = fy;
  // porte de la tour à l'est-sud-est (côté d'où l'on arrive par la pointe) ; maison du gardien collée par son
  // pignon contre la tour, à 90° de la porte, sa propre entrée tournée du même côté
  const doorA = LH_DOOR(), dx = Math.cos(doorA), dz = Math.sin(doorA), thD = Math.atan2(dx, dz);   // angle « three » (x = sin, z = cos) de la porte
  const hA = doorA + Math.PI / 2, HR = LH.Rb + 0.45 + 2.8;
  const hx = s.x + Math.cos(hA) * HR - dx * 0.6, hz = s.z + Math.sin(hA) * HR - dz * 0.6;
  LH.doorA = doorA;
  if (SITE.lhStairs) { const S = SITE.lhStairs, n = Math.ceil(S.L * 0.7 / 0.45), ry = Math.atan2(S.ux, S.uz);   // marches de pierre de l'escalier taillé
    for (let k = 1; k <= n; k++) { const a = (k - 0.5) * 0.643, y = Math.max(0.45, S.h - k * 0.45);
      put(box(2.1 + R(-0.1, 0.1), 0.5, 0.72), mat4(S.x + S.ux * a, y - 0.24, S.z + S.uz * a, 0, ry + R(-0.03, 0.03)), tone('#cfc2a6', 0.06)); } }
  const g0 = new THREE.Group(); g0.position.set(s.x, fy, s.z); scene.add(g0);
  const white = C('#f4f0e8'), stone = C('#cfc4ae');
  // anneaux de la tour (extérieur + intérieur + dessus), porte percée dans les deux premiers
  for (let k = 0; k < TH; k++) {
    const r0 = lhR(k), r1 = lhR(k + 1), gap = k < 2 ? 1.05 / r0 : 0, ts = thD + gap / 2, tl = TAU - gap, col = k === 0 ? stone : white;
    const parts = [colorGeo(new THREE.CylinderGeometry(r1, r0, 1, 28, 1, true, ts, tl).translate(0, k + 0.5, 0), col),
      colorGeo(flipGeo(new THREE.CylinderGeometry(r1 - wl, r0 - wl, 1, 28, 1, true, ts, tl)).translate(0, k + 0.5, 0), C('#e8e0d0')),
      colorGeo(new THREE.RingGeometry(r1 - wl, r1, 28, 1, ts - Math.PI / 2, tl).rotateX(-Math.PI / 2).translate(0, k + 1, 0), C('#ddd5c4'))];
    const band = new THREE.Mesh(mergeGeometries(parts), propMat); band.castShadow = band.receiveShadow = true; band.userData.k = k; g0.add(band); LH.bands.push(band);
  }
  // socle, encadrement de porte, petites fenêtres le long de l'escalier (vitres éclairées la nuit)
  const base = new THREE.Mesh(colorGeo(new THREE.CylinderGeometry(LH.Rb + 0.35, LH.Rb + 0.55, 1.2, 28).translate(0, -0.45, 0), stone), propMat); base.receiveShadow = true; g0.add(base);
  const deco = [];
  for (const sd of [-1, 1]) { const a = doorA + sd * 0.56 / LH.Rb; deco.push(colorGeo(box(0.22, 2.2, 0.2).translate(0, 1.1, 0).applyMatrix4(mat4(Math.cos(a) * (LH.Rb + 0.03), 0, Math.sin(a) * (LH.Rb + 0.03), 0, thD)), stone)); }
  deco.push(colorGeo(box(1.35, 0.25, 0.22).applyMatrix4(mat4(dx * (LH.Rb + 0.03), 2.15, dz * (LH.Rb + 0.03), 0, thD)), stone));
  const winA = [doorA + 2.2, doorA + 3.9, doorA + 5.6, doorA + 1.2], winY = [3.6, 6.8, 9.8, 12.3];
  winA.forEach((a, i) => {
    const y = winY[i], r = lhR(y), ta = Math.atan2(Math.cos(a), Math.sin(a));
    { const fr = new THREE.Mesh(colorGeo(box(0.55, 0.95, 0.14).applyMatrix4(mat4(Math.cos(a) * (r + 0.02), y, Math.sin(a) * (r + 0.02), 0, ta)), C('#3f73a4')), propMat); fr.castShadow = true; fr.position.sub(LH.bands[Math.floor(y)].position); LH.bands[Math.floor(y)].add(fr); }   // cadre rangé avec son anneau : caché avec lui vu de l'intérieur
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.75), winGlass); gl.position.set(Math.cos(a) * (r + 0.1), y, Math.sin(a) * (r + 0.1)); gl.rotation.y = ta; LH.bands[Math.floor(y)].add(gl); gl.position.y -= 0; gl.position.sub(LH.bands[Math.floor(y)].position);
  });
  { const m = new THREE.Mesh(mergeGeometries(deco), propMat); m.castShadow = true; g0.add(m); }
  // intérieur : un bureau de gardien avec cartes marines, et le départ de l'escalier qui monte dans l'ombre
  // (on monte au sommet en posant le pied sur les premières marches) ; plus de colimaçon praticable ni de noyau central
  const steps = [], IR = LH.Rb - wl, SB = [...Array(TH)].map(() => []), wood = tone('#a8865e', 0.06);
  steps.push(colorGeo(new THREE.CylinderGeometry(IR, IR, 0.1, 28).translate(0, -0.05, 0), C('#c9b896')));   // dallage du bas
  const a0 = doorA + Math.PI * 0.55, NS = 9; LH.stairA = a0 + (NS * 0.24) / 2; LH.steps = [];
  for (let k = 0; k < NS; k++) {   // marches scellées dans le mur, qui tournent et montent vers la trappe
    const a = a0 + k * 0.24, y = (k + 1) * 0.24;
    SB[Math.min(TH - 1, Math.floor(y))].push(colorGeo(box(0.95, 0.12, 0.5).translate(IR - 0.48, 0, 0).applyMatrix4(mat4(0, y - 0.06, 0, 0, -a)), wood));
    SB[Math.min(TH - 1, Math.floor(y))].push(colorGeo(box(0.95, y, 0.5).translate(IR - 0.48, 0, 0).applyMatrix4(mat4(0, y / 2 - 0.06, 0, 0, -a)), tone('#e3dccb', 0.03)));   // maçonnerie dessous
    if (k % 2 === 0) SB[Math.min(TH - 1, Math.floor(y))].push(colorGeo(cyl(0.02, 0.02, 0.9, 4).translate(0, 0.45, 0).applyMatrix4(mat4(Math.cos(a) * (IR - 0.93), y, Math.sin(a) * (IR - 0.93))), C('#3a3d42')));
    if (k < 2) LH.steps.push({ x: s.x + Math.cos(a) * (IR - 0.48), z: s.z + Math.sin(a) * (IR - 0.48) });   // premières marches libres : y poser le pied fait monter
    else addColl(s.x + Math.cos(a) * (IR - 0.45), s.z + Math.sin(a) * (IR - 0.45), 0.32, -1e9, fy + 3);
  }
  // bureau contre le mur, côté opposé à l'escalier : plateau, cartes marines étalées, règle, compas, lampe ; chaise, étagère de rouleaux
  { const da = doorA - Math.PI * 0.6, dr = IR - 0.58, dx2 = Math.cos(da) * dr, dz2 = Math.sin(da) * dr, ry = -da + Math.PI / 2;
    const P2 = (u, v) => [dx2 + Math.cos(da) * v - Math.sin(da) * u, dz2 + Math.sin(da) * v + Math.cos(da) * u];   // u le long du mur, v vers le mur
    const put2 = (geo, col, u, y, v, rot = 0) => { const [x, z] = P2(u, v); steps.push(colorGeo(geo, col).applyMatrix4(mat4(x, y, z, 0, ry + rot))); };
    put2(box(1.5, 0.06, 0.75), C('#8a6040'), 0, 0.78, 0);
    for (const [u, v] of [[-0.68, -0.3], [0.68, -0.3], [-0.68, 0.3], [0.68, 0.3]]) put2(box(0.06, 0.76, 0.06), C('#5e4128'), u, 0.38, v);
    put2(box(1.45, 0.5, 0.05), C('#7a5638'), 0, 0.5, 0.33);   // fond
    put2(box(0.07, 0.04, 0.07), C('#b08a3e'), 0.55, 0.83, 0.15); put2(cyl(0.05, 0.06, 0.14, 8), C('#b08a3e'), 0.55, 0.88, 0.15);   // lampe
    put2(box(0.42, 0.012, 0.03), C('#c9b07a'), -0.1, 0.82, -0.12, 0.4);   // règle de Cras
    put2(cyl(0.004, 0.004, 0.16, 3), C('#3a3d42'), 0.18, 0.86, -0.18);   // compas à pointes
    const lampF = new THREE.Mesh(cyl(0.05, 0.045, 0.16, 10), lampMat); { const [x, z] = P2(0.55, 0.15); lampF.position.set(s.x + x, fy + 1.0, s.z + z); scene.add(lampF); }
    const chart = (w, h, seed) => { const cv = document.createElement('canvas'); cv.width = 256; cv.height = Math.round(256 * h / w); const g = cv.getContext('2d');
      g.fillStyle = '#e8eedc'; g.fillRect(0, 0, cv.width, cv.height); const rr = mulberry32(seed);
      for (let i = 0; i < 4; i++) { g.strokeStyle = `rgba(70,120,170,${0.25 + i * 0.12})`; g.lineWidth = 1.2; g.beginPath(); const cx = cv.width * (0.3 + rr() * 0.4), cy = cv.height * (0.3 + rr() * 0.4); g.ellipse(cx, cy, 30 + i * 22, 20 + i * 16, rr(), 0, TAU); g.stroke(); }
      g.fillStyle = '#e2c98f'; g.beginPath(); g.ellipse(cv.width * 0.35, cv.height * 0.45, 34, 22, 0.4, 0, TAU); g.fill(); g.strokeStyle = '#8a6a3a'; g.stroke();
      g.fillStyle = '#5a7fa8'; g.font = '9px Georgia'; for (let i = 0; i < 18; i++) g.fillText(String(5 + Math.floor(rr() * 40)), rr() * cv.width, rr() * cv.height);
      g.strokeStyle = '#a0423a'; g.lineWidth = 1; g.beginPath(); g.arc(cv.width * 0.8, cv.height * 0.75, 18, 0, TAU); for (let i = 0; i < 8; i++) { const t = i * TAU / 8; g.moveTo(cv.width * 0.8, cv.height * 0.75); g.lineTo(cv.width * 0.8 + Math.cos(t) * (i % 2 ? 12 : 22), cv.height * 0.75 + Math.sin(t) * (i % 2 ? 12 : 22)); } g.stroke();
      g.strokeStyle = '#2c3e5c'; g.lineWidth = 3; g.strokeRect(2, 2, cv.width - 4, cv.height - 4);
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshLambertMaterial({ map: t }); };
    for (const [u, v, w, h, rot, sd] of [[-0.25, -0.02, 0.62, 0.44, 0.08, 3], [0.12, 0.05, 0.5, 0.36, -0.15, 7]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), chart(w, h, sd)); const [x, z] = P2(u, v);
      m.position.set(s.x + x, fy + 0.815 + (sd === 7 ? 0.003 : 0), s.z + z); m.rotation.y = ry + rot; m.receiveShadow = true; scene.add(m); }
    // chaise
    put2(box(0.44, 0.05, 0.44), C('#7a5638'), 0, 0.46, -0.75); for (const [u, v] of [[-0.19, -0.56], [0.19, -0.56], [-0.19, -0.94], [0.19, -0.94]]) put2(box(0.04, 0.46, 0.04), C('#5e4128'), u, 0.23, v);
    put2(box(0.44, 0.5, 0.04), C('#7a5638'), 0, 0.72, -0.96);
    // étagère murale à côté, rouleaux de cartes
    put2(box(0.8, 1.4, 0.3), C("#6e5236"), 1.0, 0.7, -0.05, 0.45);
    for (let i = 0; i < 5; i++) put2(cyl(0.035, 0.035, 0.28, 8).rotateZ(Math.PI / 2), C(i % 2 ? '#efe6cf' : '#e2d6b4'), 0.87 + (i % 3) * 0.1, 0.95 + Math.floor(i / 3) * 0.3, -0.13 + (i % 2) * 0.05, 0.45);
    for (const [u, v, r] of [[0, 0, 0.75], [1.0, -0.05, 0.45], [0, -0.75, 0.35]]) { const [x, z] = P2(u, v); addColl(s.x + x, s.z + z, r, -1e9, fy + 2); }
  }
  { const m = new THREE.Mesh(mergeGeometries(steps), propMat); m.receiveShadow = true; m.castShadow = true; g0.add(m); }
  SB.forEach((l, k) => { if (!l.length) return; const m = new THREE.Mesh(mergeGeometries(l), propMat); m.castShadow = m.receiveShadow = true; LH.bands[k].add(m); });
  // sol du bas
  addDeck({ x: s.x - LH.Rb, z: s.z }, { x: s.x + LH.Rb, z: s.z }, LH.Rb, fy);
  // ── sommet (masqué quand on monte) : corniche sur consoles, galerie à garde-corps, chambre de veille,
  // lanterne polygonale à montants hélicoïdaux, lentille de Fresnel, dôme en cuivre vert-de-gris, boule d'aération, paratonnerre
  const top = new THREE.Group(); top.position.y = TH; g0.add(top); LH.top = top;
  const tp = [], GR = 2.95, iron = C('#2b3335'), ironL = C('#3b4547'), cream = C('#f2ede2'), cuivre = C('#4f7a6e');
  const bar = (a, b, r, col, seg = 5) => { const v = b.clone().sub(a), L = v.length(), g = new THREE.CylinderGeometry(r, r, L, seg, 1, false).translate(0, L / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), v.normalize())); g.translate(a.x, a.y, a.z); return colorGeo(g, col); };
  // corniche moulurée et consoles sous la galerie
  tp.push(colorGeo(new THREE.CylinderGeometry(LH.Rt + 0.32, LH.Rt + 0.02, 0.4, 32).translate(0, -0.2, 0), cream));
  tp.push(colorGeo(new THREE.CylinderGeometry(LH.Rt + 0.06, LH.Rt + 0.06, 0.14, 32).translate(0, -0.62, 0), cream));
  for (let k = 0; k < 20; k++) { const a = k / 20 * TAU, g = new THREE.BoxGeometry(0.2, 0.7, 0.62), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setZ(i, p.getZ(i) < 0 ? -0.31 : -0.05);   // console : profil en équerre, plus courte en bas
    tp.push(colorGeo(g.translate(0, -0.35, 0).applyMatrix4(mat4(Math.cos(a) * (LH.Rt + 0.45), 0, Math.sin(a) * (LH.Rt + 0.45), 0, Math.atan2(Math.cos(a), Math.sin(a)) + Math.PI)), cream)); }
  // plancher de la galerie (dalle de pierre, chant sombre)
  tp.push(colorGeo(new THREE.CylinderGeometry(GR, GR - 0.05, 0.3, 40).translate(0, 0.15, 0), C('#d8d0c0')));
  tp.push(colorGeo(new THREE.CylinderGeometry(GR + 0.02, GR + 0.02, 0.1, 40, 1, true).translate(0, 0.27, 0), iron));
  // garde-corps : balustres fins, lisse basse, main courante
  for (let k = 0; k < 56; k++) { const a = k / 56 * TAU, x = Math.cos(a) * (GR - 0.1), z = Math.sin(a) * (GR - 0.1);
    tp.push(colorGeo(cyl(0.018, 0.022, 1.02, 4).translate(x, 0.81, z), iron)); }
  for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; tp.push(colorGeo(box(0.07, 1.05, 0.07).translate(Math.cos(a) * (GR - 0.1), 0.82, Math.sin(a) * (GR - 0.1)), iron)); }
  tp.push(colorGeo(new THREE.TorusGeometry(GR - 0.1, 0.022, 4, 56).rotateX(Math.PI / 2).translate(0, 0.62, 0), iron));
  tp.push(colorGeo(new THREE.TorusGeometry(GR - 0.1, 0.045, 6, 56).rotateX(Math.PI / 2).translate(0, 1.33, 0), iron));
  // chambre de veille : tambour maçonné blanc, petite porte vers la galerie, hublots
  tp.push(colorGeo(new THREE.CylinderGeometry(1.5, 1.55, 1.2, 28).translate(0, 0.9, 0), cream));
  tp.push(colorGeo(new THREE.CylinderGeometry(1.62, 1.62, 0.12, 28).translate(0, 1.54, 0), ironL));
  { const da = doorA; tp.push(colorGeo(box(0.62, 1.0, 0.08).applyMatrix4(mat4(Math.cos(da) * 1.53, 0.82, Math.sin(da) * 1.53, 0, thD)), iron));
    for (const off of [1.6, -1.6, Math.PI]) { const a = da + off; tp.push(colorGeo(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 12).rotateX(Math.PI / 2).applyMatrix4(mat4(Math.cos(a) * 1.53, 1.0, Math.sin(a) * 1.53, 0, Math.atan2(Math.cos(a), Math.sin(a)))), iron)); } }
  // lanterne : 12 pans, soubassement métallique, montants verticaux + barres hélicoïdales (croisillons en losange)
  const NP = 12, LR = 1.22, y0 = 1.6, y1 = 1.95, y2 = 3.75, pr = a => V(Math.cos(a) * LR, 0, Math.sin(a) * LR);
  tp.push(colorGeo(new THREE.CylinderGeometry(LR + 0.04, LR + 0.08, y1 - y0, NP).translate(0, (y0 + y1) / 2, 0), iron));
  for (let k = 0; k < NP; k++) {
    const a0 = (k + 0.5) / NP * TAU, a1 = (k + 1.5) / NP * TAU, p0 = pr(a0), p1 = pr(a1);
    tp.push(bar(p0.clone().setY(y1), p0.clone().setY(y2), 0.035, iron));
    tp.push(bar(p0.clone().setY(y1), p1.clone().setY(y2), 0.018, iron), bar(p1.clone().setY(y1), p0.clone().setY(y2), 0.018, iron));
    tp.push(bar(p0.clone().setY((y1 + y2) / 2), p1.clone().setY((y1 + y2) / 2), 0.02, iron));
  }
  tp.push(colorGeo(new THREE.CylinderGeometry(LR + 0.12, LR + 0.05, 0.16, NP).translate(0, y2 + 0.08, 0), iron));
  // dôme à pans (cuivre patiné), boule d'aération, paratonnerre, girouette
  { const d = new THREE.SphereGeometry(LR + 0.16, NP, 6, 0, TAU, 0, Math.PI / 2); d.scale(1, 0.62, 1); tp.push(colorGeo(d.translate(0, y2 + 0.15, 0), cuivre)); }
  tp.push(colorGeo(cyl(0.12, 0.16, 0.3, 10).translate(0, y2 + 1.0, 0), cuivre), colorGeo(new THREE.SphereGeometry(0.26, 12, 8).translate(0, y2 + 1.3, 0), cuivre));
  tp.push(colorGeo(cyl(0.025, 0.035, 1.3, 5).translate(0, y2 + 2.1, 0), iron), colorGeo(new THREE.ConeGeometry(0.05, 0.18, 5).translate(0, y2 + 2.85, 0), C('#b08a3e')));
  tp.push(colorGeo(box(0.7, 0.2, 0.015).translate(0.3, y2 + 2.45, 0), iron), colorGeo(box(0.5, 0.015, 0.015).translate(0, y2 + 2.25, 0), iron), colorGeo(box(0.015, 0.015, 0.5).translate(0, y2 + 2.25, 0), iron));
  { const m = new THREE.Mesh(mergeGeometries(tp), propMat); m.castShadow = true; m.receiveShadow = true; top.add(m); }
  // vitrage : légèrement teinté, s'éclaire de l'intérieur la nuit
  LAMP.mesh = new THREE.Mesh(new THREE.CylinderGeometry(LR - 0.02, LR - 0.02, y2 - y1, NP, 1, true), new THREE.MeshLambertMaterial({ color: 0xcfe2e6, emissive: 0xffd590, emissiveIntensity: 0, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false }));
  LAMP.mesh.rotation.y = Math.PI / NP; LAMP.mesh.position.y = (y1 + y2) / 2; top.add(LAMP.mesh);
  // lentille de Fresnel sur son piédestal de laiton : anneaux de prismes en verre, ceinture centrale et deux « œils de bœuf »
  // (deux panneaux opposés → deux faisceaux) ; elle tourne avec les faisceaux
  { const ped = new THREE.Mesh(mergeGeometries([colorGeo(cyl(0.3, 0.42, 0.25, 12).translate(0, y1 + 0.12, 0), C('#9a7a34')), colorGeo(cyl(0.16, 0.2, 0.35, 10).translate(0, y1 + 0.42, 0), C('#b8963e'))]), propMat); top.add(ped); }
  const LCY = y1 + 1.0;   // centre optique
  LAMP.lens = new THREE.Group(); LAMP.lens.position.y = LCY; top.add(LAMP.lens);
  LAMP.lensMat = new THREE.MeshLambertMaterial({ color: 0xe9f2ea, emissive: 0xffe2a0, emissiveIntensity: 0.15, transparent: true, opacity: 0.85 });
  { const rings = [];
    for (let i = -5; i <= 5; i++) { if (Math.abs(i) < 1) continue; const y = i * 0.075 + Math.sign(i) * 0.12, r = 0.5 * Math.cos(i * 0.16), dr = 0.05;
      rings.push(new THREE.CylinderGeometry(r - dr * Math.sign(i), r, 0.06, 20, 1, true).translate(0, y, 0)); }
    rings.push(new THREE.CylinderGeometry(0.52, 0.52, 0.22, 20, 1, true));
    for (const g of rings) LAMP.lens.add(new THREE.Mesh(g, LAMP.lensMat));
    const frame = [colorGeo(new THREE.TorusGeometry(0.52, 0.015, 4, 24).rotateX(Math.PI / 2).translate(0, 0.12, 0), C('#9a7a34')), colorGeo(new THREE.TorusGeometry(0.52, 0.015, 4, 24).rotateX(Math.PI / 2).translate(0, -0.12, 0), C('#9a7a34'))];
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; frame.push(colorGeo(box(0.02, 0.85, 0.02).translate(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5), C('#9a7a34'))); }
    LAMP.lens.add(new THREE.Mesh(mergeGeometries(frame), propMat));
    LAMP.eyeMat = new THREE.MeshBasicMaterial({ color: 0xfff4d8, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    for (const sd of [1, -1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10).scale(0.35, 1, 1), LAMP.eyeMat); e.position.x = sd * 0.5; LAMP.lens.add(e); }
    LAMP.core = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff2d0, fog: false })); LAMP.lens.add(LAMP.core); }
  // lumière : lueur chaude qui éclaire la lanterne, la galerie et le haut de la tour
  LAMP.pt = new THREE.PointLight(0xffdca0, 0, 16, 1.6); LAMP.pt.position.set(s.x, fy + TH + LCY, s.z); scene.add(LAMP.pt);
  // faisceaux : deux cônes opposés, volume lumineux doux (plus dense au cœur, s'atténue au loin), poussière qui dérive
  LAMP.beamU = { uOn: { value: 0 }, uTime: U.wfTime };
  const beamMat = new THREE.ShaderMaterial({
    uniforms: LAMP.beamU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: /* glsl */`attribute float bx; varying vec3 vN, vW, vAx; varying float vL;
      void main(){ vL = bx; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
        vAx = normalize(mat3(modelMatrix) * normalize(position - vec3(0., 0., 0.))); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`uniform float uOn, uTime, uK; varying vec3 vN, vW, vAx; varying float vL;
      ${NOISE_GLSL}
      void main(){
        vec3 v = normalize(cameraPosition - vW);
        float th = pow(abs(dot(normalize(vN), v)), 2.4);              // épaisseur de volume traversée (bords doux)
        float d = vL, att = exp(-d / 38.) * smoothstep(0.6, 3.5, d);    // s'atténue au loin, naît dans la lentille
        float dust = 0.75 + 0.5 * vn(vec2(d * 0.12 - uTime * 0.25, vW.y * 0.6 + uTime * 0.05));
        gl_FragColor = vec4(vec3(1., 0.93, 0.76) * th * att * dust * uOn * uK * 0.3, 1.);
      }`,
  });
  LAMP.beam = new THREE.Group(); LAMP.beam.position.set(s.x, fy + TH + LCY, s.z); scene.add(LAMP.beam);
  for (const sd of [0, Math.PI]) { const g = new THREE.CylinderGeometry(4.5, 0.55, 110, 28, 12, true); g.rotateZ(-Math.PI / 2);   // après rotation : le haut (large) part au loin, la pointe (étroite) dans la lentille
    g.translate(55, 0, 0);
    { const p = g.attributes.position, bx = new Float32Array(p.count); for (let i = 0; i < p.count; i++) bx[i] = p.getX(i); g.setAttribute('bx', new THREE.BufferAttribute(bx, 1)); }
    g.rotateY(sd);
    const mt = beamMat.clone(); mt.uniforms = { uOn: LAMP.beamU.uOn, uTime: U.wfTime, uK: { value: 1 } };   // uK : estompé vu dans l'axe
    const m = new THREE.Mesh(g, mt); m.userData.sd = sd; m.frustumCulled = false; m.renderOrder = 5; LAMP.beam.add(m); }
  // éclat : halo vu de loin quand un faisceau balaie vers nous
  { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,250,235,1)'); gr.addColorStop(0.12, 'rgba(255,236,190,.75)'); gr.addColorStop(0.4, 'rgba(255,210,140,.18)'); gr.addColorStop(1, 'rgba(255,200,120,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    for (let k = 0; k < 4; k++) { g.save(); g.translate(64, 64); g.rotate(k * Math.PI / 4); const sg = g.createLinearGradient(-64, 0, 64, 0); sg.addColorStop(0, 'rgba(255,230,180,0)'); sg.addColorStop(0.5, 'rgba(255,240,210,.35)'); sg.addColorStop(1, 'rgba(255,230,180,0)'); g.fillStyle = sg; g.fillRect(-64, -0.8, 128, 1.6); g.restore(); }
    LAMP.glare = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    LAMP.glare.position.copy(LAMP.beam.position); LAMP.glare.renderOrder = 6; scene.add(LAMP.glare); }
  addDeck({ x: s.x - GR, z: s.z }, { x: s.x + GR, z: s.z }, GR, fy + TH + 0.32);
  // collisions par hauteur : mur de la tour (porte libre en bas), noyau, balustrade de la galerie
  for (let a = 0; a < TAU; a += 0.13) for (let L = 0; L < 4; L++) {
    const y0 = L * 3.5, r = lhR(y0 + 1.7) - wl / 2;
    if (L === 0 && Math.abs(angDiff(a, doorA)) < 0.5 / LH.Rb + 0.12) continue;
    addColl(s.x + Math.cos(a) * r, s.z + Math.sin(a) * r, 0.24, L ? fy + y0 : -1e9, L === 3 ? fy + TH - 0.3 : fy + y0 + 3.5);
  }
  for (let a = 0; a < TAU; a += 0.12) addColl(s.x + Math.cos(a) * (GR + 0.05), s.z + Math.sin(a) * (GR + 0.05), 0.2, fy + TH - 0.2, 1e9);
  // ── maison du gardien
  buildKeeperHouse(hx, hz, thD);   // façade (+z) du même côté que la porte du phare, pignon droit (+x) contre la tour
}
// feu du phare : deux éclats toutes les 10 s (lentille qui tourne en 20 s, deux panneaux opposés)
const _lhV = V();
function updateLamp(on) {
  if (!LAMP.lens) return;
  const t = U.wfTime.value, a = (t / 20) * TAU, under = U.wfUnder.value > 0.5;
  LAMP.lens.rotation.y = -a; LAMP.beam.rotation.y = -a;
  LAMP.beamU.uOn.value = under ? 0 : on;
  LAMP.lensMat.emissiveIntensity = 0.15 + on * 1.6; LAMP.eyeMat.opacity = 0.15 + on * 1.4; LAMP.core.visible = on > 0.05;
  LAMP.mesh.material.emissiveIntensity = on * 0.5;
  LAMP.pt.intensity = on * 9;
  // alignement d'un faisceau avec la caméra (plan horizontal) : éclat bref et intense ; sinon simple lueur de la lanterne
  _lhV.set(camera.position.x - LAMP.beam.position.x, 0, camera.position.z - LAMP.beam.position.z).normalize();
  const al = Math.abs(Math.cos(a) * _lhV.x + Math.sin(a) * _lhV.z), fl = Math.pow(al, 90);
  const dist = camera.position.distanceTo(LAMP.beam.position);
  LAMP.glare.material.opacity = under ? 0 : on * (0.22 + 0.9 * fl);
  LAMP.glare.scale.setScalar((2.2 + fl * 7) * clamp(dist / 40, 0.6, 4));
  LAMP.glare.visible = LAMP.glare.material.opacity > 0.005;
  // un faisceau qui pointe vers la caméra (ou juste à l'opposé) se réduirait à un disque : on l'estompe, l'éclat prend le relais
  _lhV.copy(camera.position).sub(LAMP.beam.position).normalize();
  for (const m of LAMP.beam.children) { const b = a + m.userData.sd, ax = Math.cos(b) * _lhV.x + Math.sin(b) * _lhV.z;
    m.material.uniforms.uK.value = 1 - smooth(0.55, 0.93, Math.abs(ax)); }
}
// dans la tour : les anneaux au-dessus de la tête et le sommet disparaissent ; la caméra plonge dans la tour
function updateLighthouse() {
  if (!LH.top) return;
  const r = Math.hypot(P.x - LH.x, P.z - LH.z), yl = P.y - LH.fy;
  const inT = P.mode === 'walk' && r < lhR(Math.max(0, yl)) - 0.1 && yl > -0.5 && yl < LH.TH - 0.2;
  for (const b of LH.bands) b.visible = !inT || b.userData.k < yl + 1.3;
  LH.top.visible = !inT;
  if (inT && !LH.inside) { LH.cam = { d: camDistT, p: camPitchT }; camDistT = Math.min(camDistT, 13); camPitchT = Math.max(camPitchT, 1.05); }
  else if (!inT && LH.inside && LH.cam) { camDistT = LH.cam.d; camPitchT = LH.cam.p; LH.cam = null; }
  LH.inside = inT;
  // on avance sur les premières marches : fondu, et on arrive sur la galerie
  if (inT && yl < 1 && !LH.climbing && LH.steps.some(p => Math.hypot(P.x - p.x, P.z - p.z) < 0.42)) climbLighthouse();
}
function climbLighthouse() {
  LH.climbing = true; moveTo = null; const f = $('fade'); f.classList.add('on');
  setTimeout(() => {
    const a = LH.doorA; P.x = LH.x + Math.cos(a) * 2.3; P.z = LH.z + Math.sin(a) * 2.3; P.y = P.gY = LH.fy + LH.TH + 0.32; diver.root.position.set(P.x, P.y, P.z);
    setTimeout(() => { f.classList.remove('on'); LH.climbing = false; toast('La galerie du phare. Entrée pour redescendre.'); }, 250);
  }, 450);
}
// raccourci : on monte en marchant sur les premières marches (updateLighthouse) ; Entrée sur la galerie pour redescendre
function lighthouseAction() {
  if (!LH.top || P.mode !== 'walk') return null;
  const r = Math.hypot(P.x - LH.x, P.z - LH.z), yl = P.y - LH.fy;
  if (yl > LH.TH - 0.2 && r < 3.1) return { label: 'Redescendre', run: () => { const a = LH.doorA; P.x = LH.x + Math.cos(a) * 1.7; P.z = LH.z + Math.sin(a) * 1.7; P.y = P.gY = LH.fy; diver.root.position.set(P.x, P.y, P.z); } };
  return null;
}
// maison du gardien : petite maison crépie, volets verts ; dedans lit, bureau avec registre et lampe, poêle, table à cartes
function buildKeeperHouse(x, z, ry) {
  const W = 5.6, D = 4.4, H = 2.7, th = 0.26, wall = '#f1e6d2', wood = '#7a5638';
  const b = bNew({ x, z, ry, W, D, camD: 13 });
  bAdd(b, 'low', box(W + 0.3, -b.low0, D + 0.3), '#bdb19a', 0, b.low0 / 2 - 0.02, 0);
  for (let i = 0; i < 11; i++) for (let j = 0; j < 9; j++) bAdd(b, 'inside', box(0.47, 0.04, 0.47), tone((i + j) % 2 ? '#d8cdb8' : '#b8a888', 0.05), -W / 2 + 0.3 + i * 0.48, 0, -D / 2 + 0.3 + j * 0.48);
  const doorX = 1.2;
  bWall(b, -W / 2, D / 2 - th / 2, W / 2, D / 2 - th / 2, H, th, wall, [{ c: W / 2 + doorX, w: 0.95, y0: 0, y1: 2.1 }, { c: W / 2 - 1.2, w: 0.9, y0: 1.0, y1: 1.9 }]);
  bWall(b, -W / 2, -D / 2 + th / 2, W / 2, -D / 2 + th / 2, H, th, wall, [{ c: W / 2 - 0.9, w: 0.8, y0: 1.0, y1: 1.85 }]);
  bWall(b, -W / 2 + th / 2, -D / 2 + th, -W / 2 + th / 2, D / 2 - th, H, th, wall, [{ c: (D - 2 * th) / 2, w: 0.8, y0: 1.0, y1: 1.85 }]);
  bWall(b, W / 2 - th / 2, -D / 2 + th, W / 2 - th / 2, D / 2 - th, H, th, wall, []);   // pignon contre la tour : aveugle
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let k = 0; k < 6; k++) bBox(b, 0.34 + (k % 2) * 0.1, 0.42, 0.34 + ((k + 1) % 2) * 0.1, sx * (W / 2 - 0.12), k * 0.45, sz * (D / 2 - 0.12), 0, tone('#d6ccb8', 0.05));
  bAdd(b, 'up', box(1.2, 0.2, th + 0.04), '#cfc3aa', doorX, 2.2, D / 2 - th / 2);
  bAdd(b, 'inside', box(0.9, 2.04, 0.05), '#4a7a5a', doorX - 0.47 + Math.cos(1.35) * 0.45, 1.03, D / 2 - th - Math.sin(1.35) * 0.45, 1.35);
  bAdd(b, 'low', box(1.1, 0.12, 0.5), '#cfc3aa', doorX, -0.05, D / 2 + 0.1);
  bDoorGlow(b, doorX, D / 2 - th - 0.02, 0.93, 2.08);
  bWindow(b, -1.2, D / 2 - th / 2, 0, 0.9, 1.0, 1.9, 1, '#4a7a5a', '#5e9a6e'); bGlass(b, -1.2, D / 2 - th / 2, 0, 0.9, 1.0, 1.9);
  bWindow(b, -W / 2 + th / 2, 0, -Math.PI / 2, 0.8, 1.0, 1.85, 1, '#4a7a5a', '#5e9a6e'); bGlass(b, -W / 2 + th / 2, 0, -Math.PI / 2, 0.8, 1.0, 1.85);
  bWindow(b, -0.9, -D / 2 + th / 2, Math.PI, 0.8, 1.0, 1.85, 1, '#4a7a5a', '#5e9a6e'); bGlass(b, -0.9, -D / 2 + th / 2, Math.PI, 0.8, 1.0, 1.85);
  bAdd(b, 'roof', roof(D + 0.5, W + 0.6, 1.2, '#c46a45'), '#c46a45', 0, H - 0.05, 0, Math.PI / 2);
  for (const sz of [-1, 1]) bAdd(b, 'roof', box(W + 0.5, 0.1, 0.3), '#c97a52', 0, H - 0.08, sz * (D / 2 + 0.12));
  bAdd(b, 'roof', box(0.5, 1.3, 0.5), '#e9dcc4', -1.8, H + 0.5, -0.9);
  const iw = W / 2 - th, idp = D / 2 - th;
  // lit (coin gauche du fond), coffre
  bAdd(b, 'inside', box(0.95, 0.3, 1.95), wood, -iw + 0.5, 0.15, -idp + 1.0); bAdd(b, 'inside', box(0.88, 0.14, 1.85), '#f4f1ea', -iw + 0.5, 0.37, -idp + 1.0);
  bAdd(b, 'inside', box(0.92, 0.08, 1.2), '#8a3a32', -iw + 0.5, 0.48, -idp + 1.3); bAdd(b, 'inside', box(0.6, 0.1, 0.3), '#ffffff', -iw + 0.5, 0.49, -idp + 0.25);
  bColl(b, -iw + 0.5, -idp + 0.6, 0.5); bColl(b, -iw + 0.5, -idp + 1.5, 0.5);
  b.beds = [{ x: -iw + 0.5, z: -idp + 1.0 }];
  // bureau du gardien : registre ouvert, lampe à pétrole, chaise
  bAdd(b, 'inside', box(1.2, 0.05, 0.6), '#8a6040', 0.9, 0.76, -idp + 0.32); leg4(b, 0.9, -idp + 0.32, 1.2, 0.6, 0.74, wood);
  bAdd(b, 'inside', box(0.42, 0.03, 0.3), '#f2ead8', 0.75, 0.8, -idp + 0.35); bAdd(b, 'inside', box(0.02, 0.035, 0.3), '#6a2a22', 0.75, 0.81, -idp + 0.35);
  bAdd(b, 'inside', cyl(0.07, 0.09, 0.08, 10), '#b08a3e', 1.3, 0.83, -idp + 0.3); { const f = new THREE.Mesh(cyl(0.06, 0.05, 0.2, 10), lampMat); f.position.set(1.3, 0.97, -idp + 0.3); b.X.inside.push(f); }
  bChair(b, 0.9, -idp + 0.85, Math.PI, wood, '#c8a870'); bColl(b, 0.9, -idp + 0.4, 0.55);
  // table à cartes au centre, avec une carte marine dépliée
  bAdd(b, 'inside', box(1.1, 0.05, 0.75), '#9a7048', 0.3, 0.8, 0.5); leg4(b, 0.3, 0.5, 1.1, 0.75, 0.78, wood);
  bAdd(b, 'inside', box(0.8, 0.01, 0.55), '#e8ecd8', 0.3, 0.83, 0.5); bAdd(b, 'inside', box(0.35, 0.012, 0.25), '#a8cde0', 0.42, 0.835, 0.45);
  bColl(b, 0.3, 0.5, 0.6);
  // poêle en fonte et sa pipe, bidons d'huile pour la lampe
  bAdd(b, 'inside', cyl(0.28, 0.3, 0.7, 12), '#2e2c2a', iw - 0.4, 0.35, -0.6); bAdd(b, 'inside', cyl(0.06, 0.06, 0.6, 8), '#2e2c2a', iw - 0.4, 0.95, -0.6); bColl(b, iw - 0.4, -0.6, 0.4);
  for (let i = 0; i < 3; i++) bAdd(b, 'inside', cyl(0.16, 0.16, 0.45, 10), i % 2 ? '#8a3a32' : '#5a6a4a', iw - 0.3, 0.225, idp - 0.4 - i * 0.36);
  bColl(b, iw - 0.3, idp - 0.75, 0.45);
  bPot(b, 'low', doorX + 0.75, 0, D / 2 + 0.3, 0.9, '#e04060');
  bLamp(b, 0.9, 1.4, -0.6);
  bFinish(b);
  b.XHB = true; KEEPER_B = b;
}
let KEEPER_B = null;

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
function freeSpot(x, z, m = 1) { return !collides(x, z, m) && !nearSite(x, z, 7) && maskAt(PATH, x, z) < 0.15 && pathClear(x, z, 1.5); }
// rien sur le sentier ni juste au bord (le masque est échantillonné autour du point)
function pathClear(x, z, r) { for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; if (maskAt(PATH, x + Math.cos(a) * r, z + Math.sin(a) * r) > 0.08) return false; } return true; }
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
const TREES = [];   // troncs (pins, oliviers) où se posent les cigales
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
  // allée de cyprès : par paires, régulières, de part et d'autre de la dernière montée vers la chapelle
  // (placée avant le reste pour que les arbres au hasard s'en écartent)
  { const P = SITE.path; let d = 0, next = 1.5, pairs = 0, a0 = null;
    for (let i = P.length - 1; i > 0 && pairs < 7; i--) {
      const p = P[i], q = P[i - 1], l = Math.hypot(q.x - p.x, q.z - p.z); if (l < 1e-3) continue;
      const ux = (q.x - p.x) / l, uz = (q.z - p.z) / l; if (a0 === null) a0 = Math.atan2(uz, ux); else if (Math.abs(angDiff(Math.atan2(uz, ux), a0)) > 1.6) break;   // l'allée s'arrête au premier vrai virage
      while (next <= d + l) {
        const t = next - d, cx = p.x + ux * t, cz = p.z + uz * t; next += 5.2;
        let ok = 0;
        for (const s of [-1, 1]) {
          const x = cx - uz * 3.0 * s, z = cz + ux * 3.0 * s, h = terrainH(x, z);
          if (h < 1.5 || normalAt(x, z, 1).y < 0.7 || maskAt(PATH, x, z) > 0.05 || collides(x, z, 0.8) || Math.hypot(x - SITE.chapel.x, z - SITE.chapel.z) < 11) continue;
          add('cypres', { x, y: h - 0.05, z, s: 0.95 + (pairs % 2) * 0.08 + R(-0.03, 0.03), ry: R(0, TAU), c: tone('#fff', 0.04) }, 1.2); addColl(x, z, 0.45); ok++;
        }
        if (ok) pairs++;
      }
      d += l;
    }
  }
  for (let n = 0; n < 90000; n++) {
    const x = R(-300, 300), z = R(-200, 200), h = terrainH(x, z);
    if (h < 1.1) continue;
    if (ISLETS.some(it => it.peak && Math.hypot(x - it.x, z - it.z) < it.r * 1.7)) continue;   // les deux frères : roche nue (pas même une touffe au sommet)
    const nn = normalAt(x, z, 1), slope = 1 - nn.y; if (slope > 0.34) { if (slope < 0.6 && rnd() < 0.004) agaves.push({ x, y: h - 0.1, z, s: R(0.8, 1.3), ry: R(0, TAU), c: tone('#ffffff', 0.08) }); continue; }
    if (!freeSpot(x, z, 0.8)) continue;
    const forest = smooth(-0.05, 0.35, fbm(x * 0.012 + 5, z * 0.012 - 8, 3)) * smooth(1.5, 6, h);
    const maquis = smooth(-0.2, 0.3, fbm(x * 0.03 - 2, z * 0.03 + 4, 2));
    const r = rnd();
    const wood = smooth(58, 22, Math.hypot(x + 104, z + 24) + (fbm(x * 0.05, z * 0.05, 2) - 0.5) * 20);   // bois plus dense à l'ouest de l'île (demande)
    if (r < 0.013 * forest + 0.05 * wood && pathClear(x, z, 3.2)) { add(rnd() < 0.85 ? 'alep' : 'parasol', { x, y: h, z, s: R(0.85, 1.15), ry: R(0, TAU), c: tone('#ffffff', 0.08) }); addColl(x, z, 0.5); }
    else if (r < 0.085 * maquis + 0.01) { const k = pick(['lent', 'lent', 'lent', 'ciste', 'genet', 'romarin', 'sauge']); addB(k, { x, y: h - 0.15, z, s: R(0.7, 1.3), ry: R(0, TAU), c: tone('#ffffff', 0.1) }); }
    else if (r < 0.2 && h > 1.4) tufts.push({ x, y: h - 0.05, z, s: R(0.7, 1.4), ry: R(0, TAU), c: _c.set('#d6c27a').lerp(C('#9aa456'), rnd() * 0.75).clone() });
  }
  for (let i = 0; i < 4; i++) { const a = R(0, TAU), x = SITE.house.x + Math.cos(a) * R(9, 16), z = SITE.house.z + Math.sin(a) * R(9, 16), h = terrainH(x, z); if (h > 1.2 && freeSpot(x, z, 2)) { add('parasol', { x, y: h, z, s: R(0.9, 1.1), ry: R(0, TAU), c: tone('#fff', 0.05) }, 4); addColl(x, z, 0.6); } }
  for (let i = 0; i < 40; i++) { const x = SITE.house.x + R(-40, 40), z = SITE.house.z + R(-10, 50), h = terrainH(x, z); if (h > 2 && normalAt(x, z).y > 0.85 && freeSpot(x, z, 2)) { add('olivier', { x, y: h, z, s: R(0.8, 1.1), ry: R(0, TAU), c: tone('#fff', 0.06) }, 2.6); addColl(x, z, 0.5); } }
  { const it = ISLETS[3]; add('parasol', { x: it.x + 2, y: terrainH(it.x + 2, it.z), z: it.z, s: 1.05, ry: 1, c: tone('#fff', 0) }, 4); addColl(it.x + 2, it.z, 0.6); }
  for (const k in kinds) kinds[k].forEach((t, i) => {
    const l = L[k][i]; if (!l.length) return;
    if (k !== 'cypres' && t.trunk) for (const o of l) TREES.push({ x: o.x, y: o.y, z: o.z, s: o.s, ry: o.ry || 0, geo: t.trunk, k });   // pour les cigales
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
const CORAL_MED = { gorgone: ['#c8323c', '#b8283a', '#d8503a', '#e0b030'], eponge: ['#f0a030', '#e8c040', '#d86a2a', '#c84a5a'], corail: ['#d83a2a', '#e0503a'], etoile: ['#d9562f', '#e8643a', '#c8402e', '#9a5ac8'] };
function buildSeaLife() {
  const posi = [], gorg = [[], []], ours = [], stars = [], spong = [[], []], nacres = [], coral = [], algae = [], SH = { pecten: [], murex: [], cerithe: [], cowrie: [], limpet: [], clam: [] };
  const shellAt = (k, x, z, h, s = R(0.9, 1.4)) => SH[k].push({ x, y: h + 0.005, z, s, ry: R(0, TAU), rz: k === 'murex' || k === 'cerithe' || k === 'cowrie' ? R(-0.25, 0.25) : 0, c: tone('#ffffff', 0.12) });
  const SAND_SH = ['pecten', 'pecten', 'murex', 'cerithe', 'cerithe', 'cowrie', 'clam', 'clam'];
  const pc = k => C(pick(CORAL_MED[k])).multiplyScalar(R(0.85, 1.1));
  for (let n = 0; n < 240000; n++) {
    const x = R(-440, 440), z = R(-440, 440), h = terrainH(x, z);
    if (h > -1.5 || h < -40) continue;
    const p = maskAt(POSI, x, z);
    if (p > 0.3 && rnd() < p * 1.3) { posi.push({ x, y: h - 0.05, z, s: R(0.8, 1.3), sy: R(0.8, 1.3), ry: R(0, TAU), c: tone('#ffffff', 0.15) }); if (rnd() < 0.004) nacres.push({ x, y: h - 0.02, z, s: R(0.8, 1.25), ry: R(0, TAU), rx: R(-0.15, 0.15), c: tone('#ffffff', 0.1) }); continue; }
    const rk = maskAt(ROCK, x, z), nn = normalAt(x, z, 0.8);
    if (rk > 0.3 || nn.y < 0.7) {
      const r = rnd();
      if (h < -14 && r < 0.05) gorg[RI(0, 1)].push({ x, y: h - 0.1, z, s: R(0.8, 1.6), ry: Math.atan2(nn.x, nn.z) + Math.PI / 2 + R(-0.4, 0.4), c: pc('gorgone') });
      else if (h < -20 && r < 0.07) coral.push({ x, y: h - 0.05, z, s: R(0.6, 1.1), ry: R(0, TAU), c: pc('corail') });
      else if (r < 0.11) ours.push({ x, y: h, z, s: R(0.8, 1.2), ry: R(0, TAU), c: C('#3a2440').multiplyScalar(R(0.8, 1.3)) });
      else if (r < 0.14) spong[h < -8 && rnd() < 0.4 ? 1 : 0].push({ x, y: h - 0.05, z, s: R(0.8, 1.5), ry: R(0, TAU), c: pc('eponge') });
      else if (h > -6 && r < 0.17) shellAt('limpet', x, z, h - 0.004, R(0.8, 1.3));
      else if (h > -10 && r < 0.3) algae.push({ x, y: h - 0.05, z, s: R(0.7, 1.2), ry: R(0, TAU), c: tone('#ffffff', 0.15) });
    } else { const q = rnd(); if (q < 0.002) stars.push({ x, y: h + 0.02, z, s: R(0.8, 1.3), ry: R(0, TAU), c: pc('etoile') }); else if (q < 0.008) shellAt(pick(SAND_SH), x, z, h); }
  }
  const ph = ISLETS[0];
  for (let i = 0; i < 260; i++) {
    const a = R(0, TAU), d = R(ph.r * 1.2, ph.r * 2.4), x = ph.x + Math.cos(a) * d, z = ph.z + Math.sin(a) * d, h = terrainH(x, z);
    if (h < -12 && h > -45) gorg[RI(0, 1)].push({ x, y: h - 0.1, z, s: R(1, 2), ry: a + Math.PI / 2 + R(-0.3, 0.3), c: pc('gorgone') });
  }
  // posidonie = herbier de Lisière en rubans plus longs ; algues brunes (cystoseires) sur les roches peu profondes
  // sur le dessus des rochers immergés : cystoseires et étoiles de mer (et des crabes, voir 07b)
  if (ROCKG.seaLists) seaRockDecor(ROCKG.seaLists, ROCKG.sea, rnd, { algae, stars }, true);
  DECO.posi = makeKelp(12, 0.45, 1.05, 0.04, '#2c5228', '#8fb04c');
  scatter(DECO.posi, LM.algae, posi);
  DECO.cysto = makeKelp(7, 0.25, 0.6, 0.06, '#4a4a1e', '#a49440'); DECO.star = makeStarfish();
  scatter(DECO.cysto, LM.algae, algae);
  // coquillages échoués sur les plages (valves vides, porcelaines, cérithes)
  for (let n = 0; n < 90000; n++) {
    const x = R(-440, 440), z = R(-440, 440), h = terrainH(x, z);
    if (h < 0.2 || h > 1.3 || maskAt(ROCK, x, z) > 0.2 || normalAt(x, z, 1).y < 0.94 || rnd() > 0.35) continue;
    shellAt(pick(['pecten', 'pecten', 'clam', 'clam', 'clam', 'cowrie', 'cerithe']), x, z, h - 0.01, R(0.9, 1.3));
  }
  [makeFanCoral(), makeFanCoral()].forEach((g, i) => scatter(g, LM.gorg, gorg[i]));
  const SG = SHELLS(); for (const k in SH) scatter(SG[k], LM.coral, SH[k]);
  scatter(makeBranchCoral(), LM.coral, coral);
  scatter(makeUrchin(), LM.coral, ours); scatter(DECO.star, LM.coral, stars); scatter(makeTubeSponge(), LM.coral, spong[0]); scatter(makeBranchSponge(), LM.coral, spong[1]); scatter(nacreGeo(), LM.coral, nacres);
  console.log(`vie fixée : ${posi.length} touffes de posidonie, ${SEA_TOPS.length} dessus de rochers, ${gorg[0].length + gorg[1].length} gorgones, ${Object.values(SH).reduce((a, l) => a + l.length, 0)} coquillages`);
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
  const BL = {};   // décor des îles à biome : listes par prototype
  for (let n = 0; n < 900; n++) {
    const x = x0 + r() * CHK, z = z0 + r() * CHK, p = procSample(x, z, _ps), h = p.h;
    if (p.bt + p.bm + p.bj > 0.5) { bioDeco(BL, p, x, z, r, first, n); continue; }
    if (h > 0.5) {
      if (n > 520) continue;
      if (SITE.cabin && Math.hypot(x - SITE.cabin.x, z - SITE.cabin.z) < 5.5) continue;   // dégagé autour de la cabane
      if (ISLETS.some(it => it.peak && Math.hypot(x - it.x, z - it.z) < it.r * 1.6)) continue;   // les deux frères : roche nue
      const nn = normalAt(x, z, 1), slope = 1 - nn.y, forest = smooth(-0.1, 0.35, pfbm(x * 0.015 + 5, z * 0.015 - 8, 2)) * smooth(1, 5, h);
      const q = r();
      if (slope > 0.4 || (p.cliff > 0.5 && slope > 0.3)) continue;   // falaises : pas de rochers posés dessus
      if (q < 0.02 * forest) { const k = r() < 0.75 ? 'alep' : r() < 0.6 ? 'parasol' : 'olivier'; (T[k] = T[k] || []).push({ x, y: h, z, s: 0.8 + r() * 0.35, ry: r() * TAU, c: tone('#ffffff', 0.08), i: Math.floor(r() * 4) }); if (first) addColl(x, z, 0.5); }
      else if (q < 0.1 + 0.08 * forest) { const k = pk(['lent', 'lent', 'lent', 'ciste', 'genet', 'romarin', 'sauge']); (B[k] = B[k] || []).push({ x, y: h - 0.15, z, s: 0.7 + r() * 0.6, ry: r() * TAU, c: tone('#ffffff', 0.1) }); }
      else if (q < 0.3 && h > 1) grass.push({ x, y: h - 0.05, z, s: 0.7 + r() * 0.7, ry: r() * TAU, c: _c.set('#d6c27a').lerp(C('#9aa456'), r() * 0.75).clone() });
      else if (q < 0.33) { const s = 0.4 + r() * 1.2; rl[Math.floor(r() * 4)].push({ x, y: h - s * 0.2, z, s, sy: 0.6 + r() * 0.4, ry: r() * TAU, c: tone('#ffffff', 0.08) }); if (first && s > 1.1) addColl(x, z, s * 0.75); }
    } else if (h < -1.2) {
      if (p.rock > 0.3 && r() < p.rock * 0.25) { const s = 0.5 + r() * 2.2; rs[Math.floor(r() * 3)].push({ x, y: h - s * 0.2, z, s, sy: 0.5 + r() * 0.5, ry: r() * TAU, c: tone('#ffffff', 0.1) }); if (first && s > 1.2) addSph({ x, y: h + s * 0.2, z, r: s * 0.85 }); }
      else if (p.posi > 0.3 && r() < p.posi) posi.push({ x, y: h - 0.05, z, s: 0.8 + r() * 0.5, sy: 0.8 + r() * 0.5, ry: r() * TAU, c: tone('#ffffff', 0.15) });
    } else if (h > -1.2 && h < 0.5 && r() < 0.02) { const s = 0.5 + r() * 1.4; rl[Math.floor(r() * 4)].push({ x, y: h - s * 0.2, z, s, sy: 0.5 + r() * 0.5, ry: r() * TAU, c: tone('#f0f0f0', 0.08) }); }
  }
  for (const k in T) {
    const byV = {}; for (const o of T[k]) { const v = o.i % DECO.kinds[k].length; (byV[v] = byV[v] || []).push(o); }
    for (const v in byV) { const t = DECO.kinds[k][v]; if (first && k !== 'cypres' && t.trunk) for (const o of byV[v]) TREES.push({ x: o.x, y: o.y, z: o.z, s: o.s, ry: o.ry || 0, geo: t.trunk, k }); if (t.trunk) decoInst(g, t.trunk, LM.bark, byV[v], { shadow: true }); decoInst(g, t.leaves, t.needles ? LM.needles : LM.leaves, byV[v], { shadow: true, depth: t.needles ? LDM.needles : LDM.leaves }); }
  }
  for (const k in B) decoInst(g, DECO.bushes[k][0], LM.bush, B[k], { shadow: true, depth: LDM.bush });
  decoInst(g, DECO.grass, LM.grass, grass);
  rl.forEach((l, i) => decoInst(g, ROCKG.land[i], LM.stone, l, { shadow: true }));
  rs.forEach((l, i) => decoInst(g, ROCKG.sea[i], LM.stone, l));
  { const top = { algae: [], stars: [] }; seaRockDecor(rs, ROCKG.sea, r, top, first); if (DECO.cysto) decoInst(g, DECO.cysto, LM.algae, top.algae); if (DECO.star) decoInst(g, DECO.star, LM.coral, top.stars); }
  decoInst(g, DECO.posi, LM.algae, posi);
  bioInst(g, BL);
  scene.add(g); return g;
}
// ── décor d'une île à biome, point par point (même tirage que le reste du tronçon)
function bioDeco(BL, p, x, z, r, first, n) {
  const B = getBio(), h = p.h, add = (k, o) => (BL[k] = BL[k] || []).push(o);
  const T = (k, o, coll = 0.5) => { add(k, o); if (first && coll) addColl(x, z, coll); };
  const nn = h > 0.3 ? normalAt(x, z, 1) : null, slope = nn ? 1 - nn.y : 0, q = r();
  const one = (s, extra) => ({ x, y: h, z, s, ry: r() * TAU, c: tone('#ffffff', 0.08), i: Math.floor(r() * 8), ...extra });
  if (p.bt > 0.5) {   // ── tropiques
    if (h > 0.4) {
      if (n > 600) return;
      const coast = smooth(9, 2, h);
      if (slope > 0.45) return;
      if (q < 0.05 * coast + 0.006) T('palm', one(0.85 + r() * 0.35, { y: h - 0.1 }), 0.4);
      else if (q < 0.065 && h > 6) T('treefern', one(0.8 + r() * 0.4));
      else if (q < 0.16 && h > 2.5) add('tbush', one(0.8 + r() * 0.7, { y: h - 0.15 }));
      else if (q < 0.4 && h > 1.4) add('grass', one(0.8 + r() * 0.6, { y: h - 0.05, c: _c.set('#8ab048').lerp(C('#5e8a34'), r()).clone() }));
    } else if (h < -0.5 && h > -12) {
      const reef = p.rock;
      if (reef > 0.3 && q < 0.5) { const k = r(); const c = C(CORAL_TROP[Math.floor(r() * CORAL_TROP.length)]).multiplyScalar(0.85 + r() * 0.3); add(k < 0.45 ? 'brain' : k < 0.8 ? 'branch' : 'fan', one(0.7 + r() * 0.8, { y: h - 0.08, c })); }
      else if (q < 0.035) { const c = C(CORAL_TROP[Math.floor(r() * CORAL_TROP.length)]).multiplyScalar(0.85 + r() * 0.3); add(r() < 0.6 ? 'brain' : 'branch', one(0.5 + r() * 0.7, { y: h - 0.08, c })); }
      else if (q < 0.05) add('rockS', one(0.4 + r() * 1.2, { y: h - 0.3, sy: 0.6 }));
    }
  } else if (p.bm > 0.5) {   // ── montagne
    if (h > 0.4) {
      if (n > 650 || p.lake > 0.9) return;
      if (p.lake > 0.15) { if (q < 0.5) add('reed', one(1.1 + r() * 0.6, { y: h - 0.05, c: _c.set('#7a9a3c').lerp(C('#a8b45a'), r()).clone() })); return; }   // roseaux sur les rives
      const forest = smooth(-0.1, 0.3, pfbm(x * 0.012 + 3, z * 0.012 - 5, 2));
      if (slope > 0.5) return;
      if (h < 95 && q < 0.03 * forest + 0.004) T(r() < 0.25 ? 'larch' : 'fir', one(0.75 + r() * 0.45));
      else if (h >= 95 && h < 125 && q < 0.012) T('firSnow', one(0.6 + r() * 0.35));
      else if (q < 0.06 && h > 40) add('rockL', one(0.5 + r() * 1.4, { y: h - 0.3, sy: 0.6 }));
      else if (q < 0.3 && h < 115) add('grass', one(0.7 + r() * 0.6, { y: h - 0.05, c: _c.set('#8a9c50').lerp(C('#c2b878'), r() * 0.6).clone() }));
    } else if (h < -1.2 && p.rock > 0.3 && q < 0.2) add('rockS', one(0.6 + r() * 2, { y: h - 0.4, sy: 0.6 }));
  } else {   // ── jungle et mangrove
    if (h > 0.7) {
      if (n > 650) return;
      if (slope > 0.5) return;
      if (q < 0.028) T('jungle', one(0.75 + r() * 0.4, { y: h - 0.2 }), 0.9);
      else if (q < 0.06) T('treefern', one(0.8 + r() * 0.5));
      else if (q < 0.085 && h < 6) T('palm', one(0.8 + r() * 0.3));
      else if (q < 0.26) add('tbush', one(0.9 + r() * 0.8, { y: h - 0.2 }));
      else if (q < 0.45) add('fern', one(0.8 + r() * 0.6, { y: h - 0.05, c: tone('#ffffff', 0.15) }));
    } else if (h > -1.1) {   // vasières : palétuviers
      if (q < 0.07) T('mangrove', one(0.85 + r() * 0.35, { y: Math.max(h, -0.6) }), 0);
    } else if (h > -6 && q < 0.25) add('posi', one(0.8 + r() * 0.5, { y: h - 0.05, sy: 0.8 + r() * 0.5, c: tone('#ffffff', 0.15) }));
  }
}
function bioInst(g, BL) {
  if (!Object.keys(BL).length) return;
  const B = getBio();
  const trees = (k, arr) => { const byV = {}; for (const o of BL[k] || []) (byV[o.i % arr.length] = byV[o.i % arr.length] || []).push(o);
    for (const v in byV) { const t = arr[v]; if (t.trunk) decoInst(g, t.trunk, LM.bark, byV[v], { shadow: true }); decoInst(g, t.leaves, t.leafMat || (t.needles ? LM.needles : LM.leaves), byV[v], { shadow: true, depth: t.leafDepth || (t.needles ? LDM.needles : LDM.leaves) }); } };
  for (const k of ['palm', 'jungle', 'treefern', 'mangrove', 'fir', 'firSnow', 'larch']) trees(k, B[k]);
  if (BL.tbush) { const a = BL.tbush.filter(o => o.i % 2), b = BL.tbush.filter(o => !(o.i % 2)); decoInst(g, B.tbush[0], LM.bush, a, { shadow: true, depth: LDM.bush }); decoInst(g, B.tbush[1], LM.bush, b, { shadow: true, depth: LDM.bush }); }
  if (BL.grass) decoInst(g, DECO.grass, LM.grass, BL.grass);
  if (BL.reed) decoInst(g, DECO.grass, LM.grass, BL.reed.map(o => ({ ...o, sy: 2.2 })));
  if (BL.fern) decoInst(g, B.fern, LM.fern, BL.fern);
  if (BL.posi) decoInst(g, DECO.posi, LM.algae, BL.posi);
  if (BL.brain) decoInst(g, B.brain, LM.coral, BL.brain);
  if (BL.branch) decoInst(g, B.branch, LM.coral, BL.branch);
  if (BL.fan) decoInst(g, B.fan, LM.coral, BL.fan);
  if (BL.rockL) for (let i = 0; i < 4; i++) decoInst(g, ROCKG.land[i], LM.stone, BL.rockL.filter(o => o.i % 4 === i), { shadow: true });
  if (BL.rockS) for (let i = 0; i < 3; i++) decoInst(g, ROCKG.sea[i], LM.stone, BL.rockS.filter(o => o.i % 3 === i));
}
function disposeDeco(g) { scene.remove(g); g.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); }

// ──── 07-faune.js
// ════════════════════════════════════════════════════════════════════
//  Faune : bancs de poissons (saupes, castagnoles, sars, barracudas, girelles, corbs), mérous et serrans solitaires, gabians.
//  Le serran écriture est curieux : il vient voir le plongeur au lieu de s'écarter.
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
  // corb : haut, brun doré, ventre et nageoires sombres liserés de blanc ; en petits groupes presque immobiles dans l'ombre
  corb: { geo: () => fishGeo(0.36, 0.16, 0.06, (c, y, z) => { c.set('#c4a060').lerp(C('#5a4428'), smooth(-0.1, 0.45, y)); if (y < -0.3) c.lerp(C('#2a2018'), 0.8); if (y < -0.44) c.set('#e8e2d4'); if (z < -0.5) { c.set('#2c241c'); if (z < -0.68) c.set('#e8e2d4'); } }), n: 6, speed: 0.15, depth: [-25, -4], bottom: true },
  // serran écriture : beige à bandes brunes, « écriture » bleue sur la tête, tache bleue au ventre ; seul, curieux
  serran: { geo: () => fishGeo(0.22, 0.075, 0.035, (c, y, z, x) => { c.set('#d2b07c'); if (Math.sin(z * 30) > 0.45 && z < 0.3) c.lerp(C('#6a4628'), 0.7); if (z > 0.22 && Math.sin(z * 90 + y * 60) * Math.sin(y * 70 - z * 30) > 0.25) c.set('#3a68c8'); if (y < -0.15 && Math.abs(z) < 0.12) c.lerp(C('#3050c0'), 0.7); if (y < -0.4) c.set('#f0e4cc'); }), n: 1, speed: 0.35, depth: [-15, -2], bottom: true, curious: true },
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
    if (!home || waterH(home.x, home.z) - terrainH(home.x, home.z) < 1.2) return null;   // jamais de banc posé sur la terre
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
  // corbs sous l'arche et contre quelques roches, serrans un peu partout sur les roches
  make('corb', { x: SITE.arch.x, z: SITE.arch.z, h: SITE.arch.y }, { roam: 1.5, rad: 0.9, n: 8 });
  for (let i = 0; i < 6; i++) { const h = findHome(-22, -5, true); if (h) make('corb', h, { roam: 1.5, rad: 0.8, n: 4 + RI(0, 4) }); }
  for (let i = 0; i < 16; i++) { const h = findHome(-14, -2, true); if (h) make('serran', h, { roam: 3, rad: 0.5 }); }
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
    // promenade raccourcie vers le coin du banc tant qu'elle passerait sur la terre ou en eau trop maigre
    let ox = Math.cos(a) * s.roam, oz = Math.sin(a * 1.3) * s.roam * 0.7, cx = s.home.x, cz = s.home.z;
    for (const k of [1, 0.75, 0.5, 0.25, 0]) { const x = s.home.x + ox * k, z = s.home.z + oz * k; if (waterH(x, z) - terrainH(x, z) > 1.6 + s.rad * 0.5 || k === 0) { cx = x; cz = z; break; } }
    const fl = terrainH(cx, cz), sf = waterH(cx, cz);
    let cy = S.bottom ? fl + 1 + Math.sin(a * 2) * 0.4 : lerp(Math.max(fl + 2, S.depth[0]), Math.min(sf - 1.2, S.depth[1]), 0.5 + 0.35 * Math.sin(a * 0.7));
    cy = clamp(cy, fl + 0.6, sf - 0.8);
    s.c.set(cx, cy, cz);
    // le plongeur fait s'écarter le banc
    let fx = 0, fy = 0, fz = 0;
    if (diver) { const dx = s.c.x - diver.x, dy = s.c.y - diver.y, dz = s.c.z - diver.z, d = Math.hypot(dx, dy, dz); if (d < 7) { const k = S.curious ? (d < 1.4 ? (1.4 - d) * 1.5 : -(Math.min(d, 6) - 1.4) * 0.35) : (7 - d) / 7 * (s.sp === 'merou' ? 0.4 : s.sp === 'corb' ? 0.8 : 3); fx = dx / d * k; fy = dy / d * k * 0.3; fz = dz / d * k; } }
    const ang = t * 0.4 + s.ph;
    for (const f of s.fish) {
      const o = f.o, rx = o.ox * Math.cos(ang * 0.3) - o.oz * Math.sin(ang * 0.3), rz = o.ox * Math.sin(ang * 0.3) + o.oz * Math.cos(ang * 0.3);
      _fv.set(s.c.x + rx * s.rad + fx, s.c.y + o.oy * s.rad * 0.6 + fy, s.c.z + rz * s.rad + fz);
      if (diver) { const dx = f.p.x - diver.x, dy = f.p.y - diver.y, dz = f.p.z - diver.z, d = Math.hypot(dx, dy, dz), rr = S.curious ? 1 : 2.5; if (d < rr) { _fv.x += dx / d * (rr - d) * 2; _fv.y += dy / d * (rr - d); _fv.z += dz / d * (rr - d) * 2; } }
      // ressort vers sa place + amortissement → mouvements souples
      f.v.x += ((_fv.x - f.p.x) * 1.6 - f.v.x * 1.2) * dt; f.v.y += ((_fv.y - f.p.y) * 1.6 - f.v.y * 1.6) * dt; f.v.z += ((_fv.z - f.p.z) * 1.6 - f.v.z * 1.2) * dt;
      // un minimum d'allure dans le sens de la promenade
      const sp = Math.hypot(f.v.x, f.v.z);
      f.p.addScaledVector(f.v, dt);
      let fl2 = terrainH(f.p.x, f.p.z) + 0.25, sf2 = waterH(f.p.x, f.p.z) - 0.3;
      if (sf2 - fl2 < 0.3) { f.p.x = lerp(f.p.x, s.c.x, 0.5); f.p.z = lerp(f.p.z, s.c.z, 0.5); f.v.x *= -0.3; f.v.z *= -0.3; fl2 = terrainH(f.p.x, f.p.z) + 0.25; sf2 = waterH(f.p.x, f.p.z) - 0.3; }   // jamais sur la terre
      f.p.y = clamp(f.p.y, fl2, Math.max(fl2, sf2));
      const dry = sf2 - fl2 < 0.15;   // encore à sec (le coin du banc est trop près du bord) : on le cache
      if (sp > 0.02) f.yaw = Math.atan2(f.v.x, f.v.z) + Math.sin(t * 3 + f.i) * 0.05;
      const pitch = clamp(-f.v.y / Math.max(sp, 0.1), -0.6, 0.6) * 0.6;
      _fq.setFromEuler(_fe.set(pitch, f.yaw ?? 0, 0, 'YXZ'));
      _m4.compose(f.p, _fq, _fs.setScalar(dry ? 0 : f.s));
      f.im.setMatrixAt(f.i, _m4);
    }
    S.im.instanceMatrix.needsUpdate = true;
  }
}
// ── gabians (goélands leucophées) : corps blanc, manteau gris, bouts d'ailes noirs à miroirs blancs,
//  bec jaune à tache rouge, pattes jaunes. Ils volent (plané + battements), choisissent un endroit où se poser
//  (rocher, plage, prairie ou l'eau), s'y posent en freinant, marchent un peu, se lissent les plumes ou flottent
//  sur la houle, puis repartent. Si le joueur (ou le bateau) approche à moins de ~9 m, ils s'envolent en criant.
const GULLS = [];
function gabianModel() {
  // low poly : facettes nettes (ombrage plat), peu de sommets, aplats de couleur du goéland leucophée
  const F = (c, side) => lam({ color: c, flatShading: true, ...(side ? { side: THREE.DoubleSide } : {}) }, { caus: false });
  const white = F(0xf7f5ef), grey = F(0x9aa5b1), greyW = F(0x9aa5b1, 1), whiteW = F(0xf7f5ef, 1), black = F(0x1c1e22, 1), yellow = F(0xf2c230), pink = F(0xe8b25a);
  const g = new THREE.Group(), M = (geo, m, x = 0, y = 0, z = 0, par = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); par.add(o); return o; };
  const poly = (pts, s) => { const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(s * x, -z))); return new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2); };
  const body = new THREE.Group(); g.add(body);
  // corps en fuseau à 6 pans : poitrail rond devant, effilé vers la queue
  const prof = [[0, -0.3], [0.045, -0.24], [0.1, -0.1], [0.125, 0.03], [0.11, 0.14], [0.06, 0.23], [0, 0.26]].map(([r, z]) => new THREE.Vector2(r, z));
  M(new THREE.LatheGeometry(prof, 6).rotateX(Math.PI / 2).rotateZ(Math.PI / 6).scale(1, 0.85, 1), white, 0, 0, 0, body);
  M(new THREE.LatheGeometry(prof.slice(1, 6).map(v => new THREE.Vector2(v.x * 0.8, v.y * 0.95)), 5, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).scale(1, 0.55, 1), grey, 0, 0.035, -0.04, body);   // manteau gris
  M(poly([[-0.07, 0], [0.07, 0], [0.06, -0.13], [-0.06, -0.13]], 1), whiteW, 0, 0.015, -0.26, body);   // queue carrée
  M(poly([[-0.06, -0.1], [0.06, -0.1], [0.055, -0.135], [-0.055, -0.135]], 1), black, 0, 0.018, -0.26, body);   // liseré
  const head = new THREE.Group(); head.position.set(0, 0.065, 0.2); body.add(head);
  M(new THREE.CylinderGeometry(0.05, 0.075, 0.1, 6).rotateX(-0.5), white, 0, 0.06, 0.17, body);   // cou
  M(new THREE.IcosahedronGeometry(0.078, 0).scale(0.85, 0.95, 1.15), white, 0, 0.045, 0.03, head);
  M(new THREE.ConeGeometry(0.024, 0.13, 4).rotateY(Math.PI / 4).rotateX(Math.PI / 2).scale(0.75, 1, 1), yellow, 0, 0.03, 0.15, head);
  for (const s of [-1, 1]) { M(new THREE.OctahedronGeometry(0.012, 0), black, s * 0.052, 0.07, 0.07, head); }
  const wings = [];
  for (const s of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(s * 0.09, 0.07, 0.06); body.add(w);
    M(poly([[0, 0.07], [0.37, 0.05], [0.37, -0.09], [0.2, -0.11], [0, -0.12]], s), greyW, 0, 0, 0, w);              // bras
    M(poly([[0, -0.12], [0.2, -0.11], [0.37, -0.09], [0.37, -0.115], [0.2, -0.14], [0, -0.15]], s), whiteW, 0, -0.002, 0, w);   // bord de fuite blanc
    const tip = new THREE.Group(); tip.position.x = s * 0.37; w.add(tip);
    M(poly([[0, 0.05], [0.15, 0.03], [0.15, -0.08], [0, -0.115]], s), greyW, 0, 0, 0, tip);
    M(poly([[0.15, 0.03], [0.37, -0.03], [0.31, -0.07], [0.15, -0.08]], s), black, 0, 0, 0, tip);                    // pointe noire
    M(poly([[0.27, -0.02], [0.32, -0.035], [0.28, -0.055]], s), whiteW, 0, 0.003, 0, tip);                           // miroir
    wings.push({ w, tip, s });
  }
  const legs = new THREE.Group(); body.add(legs);
  for (const s of [-1, 1]) { M(new THREE.CylinderGeometry(0.009, 0.009, 0.16, 3).translate(0, -0.08, 0), pink, s * 0.045, -0.07, 0.02, legs); M(new THREE.ConeGeometry(0.04, 0.07, 3).rotateX(Math.PI / 2).scale(1, 0.15, 1), pink, s * 0.045, -0.23, 0.05, legs); }
  // ailes repliées : plaquées contre le flanc, bras raccourci pour que les rémiges noires croisent juste au-dessus de la queue
  const foldWings = on => { for (const { w, tip, s } of wings) {
    w.position.set(s * (on ? 0.1 : 0.09), on ? 0.045 : 0.07, 0.06); w.scale.x = on ? 0.5 : 1; tip.scale.x = on ? 2 : 1;
    if (on) { w.rotation.set(-1.3, s * 1.52, 0, 'YXZ'); tip.rotation.set(0, 0, 0); } } };
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { g, body, head, wings, legs, foldWings };
}
// endroit où se poser autour de (cx, cz) : terre peu pentue (pas dans les bâtiments) ou eau calme près de la côte
function gabianSpot(cx, cz) {
  for (let k = 0; k < 30; k++) {
    const x = cx + R(-70, 70), z = cz + R(-70, 70), h = terrainH(x, z);
    if (h > 0.6) { if (normalAt(x, z, 1).y > 0.85 && !collides(x, z, 0.6) && !nearSite(x, z, 4)) return { x, z, water: false }; }
    else if (h < -0.8 && h > -30) return { x, z, water: true };
  }
  return null;
}
function buildGulls() {
  for (let i = 0; i < 12; i++) {
    const m = gabianModel(); scene.add(m.g);
    const cx = R(-170, 200), cz = R(-130, 130);
    GULLS.push({ ...m, st: 'fly', cx, cz, x: cx, z: cz, y: R(20, 35), yaw: R(0, TAU), v: 7, bank: 0, wp: null, T: R(10, 40), fl: R(0, TAU), flapK: 0, tgt: null, sp: R(0, 9), pitch: 0 });
    m.g.scale.setScalar(0.8);
  }
  // un gabian posé au bout du ponton, face au large, qui attend qu'on s'approche
  const J = SITE.jetty; if (J) { const b = GULLS[0], x = J.b.x - J.dir.x * 0.6, z = J.b.z - J.dir.z * 0.6;
    Object.assign(b, { st: 'ground', x, z, cx: x, cz: z, y: groundAt(x, z, 2), perchY: groundAt(x, z, 2), yaw: Math.atan2(J.dir.x, J.dir.z), T: 1e9 }); }
}
const _gTo = (b, x, y, z, k, dt) => { b.x += (x - b.x) * Math.min(1, k * dt); b.y += (y - b.y) * Math.min(1, k * dt); b.z += (z - b.z) * Math.min(1, k * dt); };
function updateGulls(dt, t) {
  dt = Math.min(dt, 0.05);
  const px = P.x, pz = P.z, py = P.y;
  for (const b of GULLS) {
    const dP = Math.hypot(b.x - px, b.z - pz), near = dP < 9 && Math.abs(b.y - py) < 6, nearBoat = Math.hypot(b.x - BOAT.x, b.z - BOAT.z) < 7 && BOAT.speed > 0.8;
    let flap = 0, glide = 1, fold = 0, legsOut = 0, headNod = 0;
    if (b.st === 'fly' || b.st === 'land' || b.st === 'up') {
      // cap vers le point visé (planer en cercles, ou approche), virages inclinés
      if (b.st === 'fly') {
        if (!b.wp || Math.hypot(b.wp.x - b.x, b.wp.z - b.z) < 8) { const a = R(0, TAU), r = R(15, 60); b.wp = { x: b.cx + Math.cos(a) * r, z: b.cz + Math.sin(a) * r }; b.wp.y = Math.max(terrainH(b.wp.x, b.wp.z), 0) + R(12, 34); }
        if ((b.T -= dt) < 0) { const s = gabianSpot(b.cx, b.cz); if (s) { b.tgt = s; b.st = 'land'; } else b.T = 10; }
      }
      if (!b.wp) b.wp = { x: b.cx + R(-30, 30), z: b.cz + R(-30, 30), y: b.y + 10 };   // garde-fou : jamais sans cap
      const tg = b.st === 'land' ? b.tgt : b.wp;
      let ty = tg.y;
      if (b.st === 'land') { tg.y = tg.water ? waterH(tg.x, tg.z) : terrainH(tg.x, tg.z); const dh = Math.hypot(tg.x - b.x, tg.z - b.z); ty = tg.y + Math.min(30, dh * 0.35); }
      if (b.st === 'up') { ty = b.y + 6; if ((b.T -= dt) < 0) { b.st = 'fly'; b.T = R(15, 45); b.wp = null; } }
      const want = Math.atan2(tg.x - b.x, tg.z - b.z), turn = clamp(angDiff(want, b.yaw), -1, 1);
      b.yaw += turn * dt * (b.st === 'up' ? 1.2 : 0.8); b.bank = lerp(b.bank, -turn * 0.9, Math.min(1, dt * 2));
      const dh = Math.hypot(tg.x - b.x, tg.z - b.z);
      let v = b.st === 'up' ? 9 : b.st === 'land' ? clamp(dh * 0.5, 2.5, 8) : 7.5;
      b.v = lerp(b.v, v, Math.min(1, dt));
      b.x += Math.sin(b.yaw) * b.v * dt; b.z += Math.cos(b.yaw) * b.v * dt;
      const vy = clamp((ty - b.y) * 0.8, -3, b.st === 'up' ? 4 : 2.5); b.y += vy * dt;
      b.y = Math.max(b.y, (b.st === 'land' && dh < 3 ? -99 : Math.max(terrainH(b.x, b.z), waterH(b.x, b.z)) + (b.st === 'land' ? 0.3 : 3)));
      b.pitch = lerp(b.pitch, -vy * 0.08 + (b.st === 'land' && dh < 6 ? -0.5 : 0), Math.min(1, dt * 3));
      // battements : en montée, en approche finale, et par moments en vol
      const flapping = b.st === 'up' || (b.st === 'land' && dh < 7) || vy > 0.8 || Math.sin(t * 0.35 + b.sp) > 0.75;
      b.flapK = lerp(b.flapK, flapping ? 1 : 0, Math.min(1, dt * 4));
      b.fl += dt * (b.st === 'up' ? 13 : b.st === 'land' ? 11 : 8);
      flap = Math.sin(b.fl) * b.flapK; legsOut = b.st === 'land' && dh < 10 ? 1 : 0;
      if (b.st === 'land' && dh < 0.6) { b.st = b.tgt.water ? 'swim' : 'ground'; b.x = b.tgt.x; b.z = b.tgt.z; b.T = R(12, 45); b.pitch = 0; b.bank = 0; }
    } else {
      // posé : marche à petits pas sur terre, dérive sur l'eau ; tête qui pique, lissage des plumes
      fold = 1; glide = 0; legsOut = b.st === 'ground' ? 1 : 0;
      if (b.st === 'ground') {
        if (b.perchY == null && Math.sin(t * 0.5 + b.sp) > 0.85) { const nx = b.x + Math.sin(b.yaw) * 0.35 * dt, nz = b.z + Math.cos(b.yaw) * 0.35 * dt; if (normalAt(nx, nz, 1).y > 0.8 && terrainH(nx, nz) > 0.4) { b.x = nx; b.z = nz; } else b.yaw += 1.5 * dt; }
        if (Math.sin(t * 0.21 + b.sp * 2) > 0.9) b.yaw += dt * 0.8;
        b.y = b.perchY ?? terrainH(b.x, b.z);
        headNod = Math.max(0, Math.sin(t * 1.7 + b.sp)) > 0.9 ? 0.6 : 0;
      } else {
        b.x += Math.cos(WIND.a) * 0.08 * dt; b.z += Math.sin(WIND.a) * 0.08 * dt; b.yaw += angDiff(Math.atan2(-Math.cos(WIND.a), -Math.sin(WIND.a)), b.yaw) * dt * 0.3;
        b.y = waterH(b.x, b.z) - 0.04;
        if (terrainH(b.x, b.z) > -0.4) b.T = 0;   // dérivé à la côte : repart
      }
      if ((b.T -= dt) < 0 || near || nearBoat) {
        b.st = 'up'; b.T = R(3, 5); b.v = 3; b.y += 0.2; b.perchY = null;
        if (near || nearBoat) { b.yaw = Math.atan2(b.x - (near ? px : BOAT.x), b.z - (near ? pz : BOAT.z)) + R(-0.5, 0.5); if (typeof audio !== 'undefined' && audio.gull && dP < 40) audio.gull(); }
        b.wp = { x: b.x + Math.sin(b.yaw) * 50, z: b.z + Math.cos(b.yaw) * 50, y: b.y + 18 };   // file droit devant en montant, puis reprend ses ronds
      }
    }
    // pose
    b.g.position.set(b.x, b.y + (fold ? (b.st === 'swim' ? 0.05 : 0.26) : 0), b.z);
    const wob = b.st === 'swim' ? (waterH(b.x + 0.3, b.z) - waterH(b.x - 0.3, b.z)) * 0.8 : 0;
    b.g.rotation.set(fold ? (b.st === 'swim' ? 0 : -0.15) : b.pitch, b.yaw, fold ? wob : b.bank, 'YXZ');
    b.head.rotation.x = lerp(b.head.rotation.x, headNod, Math.min(1, dt * 6)); b.head.rotation.y = fold ? Math.sin(t * 0.6 + b.sp) * 0.5 : 0;
    b.legs.visible = legsOut > 0; b.legs.rotation.x = fold ? 0 : 0.9;
    for (const { w, tip, s } of b.wings) {
      if (fold) { if (!b.folded) { b.foldWings(true); b.folded = true; } }   // repliée à plat contre le flanc
      else { if (b.folded) { b.foldWings(false); b.folded = false; } w.rotation.set(0, 0, s * (flap * 0.75 + 0.12 * glide), 'XYZ'); tip.rotation.set(0, s * 0.12 * glide, s * (-flap * 0.45 - 0.22 * glide * (1 - b.flapK))); }
    }
  }
}

// ──── 07b-petites-betes.js
// ════════════════════════════════════════════════════════════════════
//  Petites bêtes (reprises de Lisière) : crabes marbrés sur les rochers du bord de l'eau, papillons au-dessus
//  du maquis, lézards (des murailles, ocellé) sur les pierres chaudes, libellules près des lacs et des prés
//  au bord de la mer. Quelques groupes vivent autour du joueur : quand on s'éloigne, chacun réapparaît plus
//  loin, dans un endroit qui lui convient. Modèles low poly à facettes, une géométrie fusionnée par partie animée.
// ════════════════════════════════════════════════════════════════════
const CRM = {
  solid: lam({ vertexColors: true, flatShading: true }),
  thin: lam({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }, { caus: false }),
  glass: lam({ color: 0xdcecf1, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false }, { caus: false }),
};
const crC = c => c instanceof THREE.Color ? c : new THREE.Color(c);
const CRG = new Map();
const crGeo = (key, make) => { let g = CRG.get(key); if (!g) { g = make(); CRG.set(key, g); } return g; };
// une pièce : non indexée, sans uv, tournée/placée, d'une couleur
function crPart(g, c, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  if (g.index) g = g.toNonIndexed(); if (g.attributes.uv) g.deleteAttribute('uv'); if (g.attributes.normal) g.deleteAttribute('normal');
  if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); g.translate(x, y, z);
  return c === null ? g : colorize(g, crC(c));
}
const crEll = (x, y, z, d = 1) => new THREE.IcosahedronGeometry(1, d).scale(x, y, z);
const crMerge = parts => { const g = mergeGeometries(parts.map(q => crPart(q, null))); g.computeVertexNormals(); return g; };
// teinte par sommet (marbrures, ventre clair) : fn(x, y, z, couleur) modifie la couleur
function crShade(g, fn) {
  const p = g.attributes.position, c = g.attributes.color, k = new THREE.Color();
  for (let i = 0; i < p.count; i++) { k.setRGB(c.getX(i), c.getY(i), c.getZ(i)); fn(p.getX(i), p.getY(i), p.getZ(i), k); c.setXYZ(i, k.r, k.g, k.b); }
  return g;
}
// lissage par sections (comme loft de Lisière) : anneaux { z, w, h | ht/hb, y, x }, dessus c → dessous cb
function crLoft(rings, sides, c, cb) {
  const pos = [], col = [], C0 = crC(c), C1 = crC(cb || c), n = rings.length;
  const pts = rings.map(r => { const out = []; for (let k = 0; k < sides; k++) { const a = k / sides * Math.PI * 2 + Math.PI / 2, sn = Math.sin(a); out.push([(r.x || 0) + Math.cos(a) * r.w, r.y + sn * (sn > 0 ? (r.ht ?? r.h) : (r.hb ?? r.h)), r.z, a]); } return out; });
  const Pt = q => { pos.push(q[0], q[1], q[2]); const cc = C0.clone().lerp(C1, smooth(0.42, 0.78, (1 - Math.sin(q[3])) / 2)); col.push(cc.r, cc.g, cc.b); };
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
    const k2 = (k + 1) % sides, A = pts[i][k], B = pts[i][k2], Cq = pts[i + 1][k], D = pts[i + 1][k2];
    Pt(A); Pt(B); Pt(Cq); Pt(B); Pt(D); Pt(Cq);
  }
  for (const [ri, front] of [[0, true], [n - 1, false]]) {
    const r = rings[ri], ctr = [r.x || 0, r.y, r.z, Math.PI / 2];
    for (let k = 0; k < sides; k++) { const A = pts[ri][k], B = pts[ri][(k + 1) % sides]; if (front) { Pt(ctr); Pt(B); Pt(A); } else { Pt(ctr); Pt(A); Pt(B); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
const crMesh = (geo, mat, parent, x = 0, y = 0, z = 0, shadow = false) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; parent.add(m); return m; };
const crPiv = (parent, x = 0, y = 0, z = 0) => { const p = new THREE.Group(); p.position.set(x, y, z); parent.add(p); return p; };

// ── Crabe marbré (Pachygrapsus) : carapace carrée marbrée, yeux pédonculés, 4 paires de pattes, pinces claires
function crabModel(dark = '#3e3a2e', light = '#7e7258', claw = '#8a6248') {
  const g = new THREE.Group(), body = crPiv(g, 0, 0.034, 0), D = crC(dark), L = crC(light);
  const geo = crGeo('crab' + dark, () => {
    const cara = crEll(0.066, 0.024, 0.058);
    { const p = cara.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (z < -0.028) z = -0.028 + (z + 0.028) * 0.35; x *= 1 + Math.max(0, -z) * 2.5; if (y < 0) y *= 0.6; p.setXYZ(i, x, y, z); } }
    const parts = [crPart(cara, D)];
    for (const sx of [-1, 1]) {
      parts.push(cylBetween(V(sx * 0.022, 0.012, -0.044), V(sx * 0.027, 0.03, -0.05), 0.0035, 0.003, crC(light), 4));
      parts.push(crPart(crEll(0.0065, 0.0065, 0.0065, 0), '#121010', sx * 0.027, 0.032, -0.05));
    }
    const g2 = crMerge(parts);
    return crShade(g2, (x, y, z, k) => { if (y < 0.004) k.lerp(crC('#b8a888'), 0.6); else if (Math.abs(x) < 0.07) { const m = smooth(-0.1, 0.5, noise(x * 70 + 3, z * 70)); k.copy(D).lerp(L, m * 0.8); } });
  });
  crMesh(geo, CRM.solid, body, 0, 0, 0, true);
  // pattes : deux groupes par côté (paires alternées), qui marchent en décalé
  const legs = [];
  for (const sx of [-1, 1]) for (const par of [0, 1]) {
    const p = crPiv(body, sx * 0.054, 0, 0);
    p.add(new THREE.Mesh(crGeo('crl' + sx + par + dark, () => {
      const parts = [];
      for (let i = par; i < 4; i += 2) {
        const z0 = -0.026 + i * 0.019, a = V(0, 0, z0), b = V(sx * 0.045, 0.026, z0 * 1.3 + 0.004 * i), c = V(sx * 0.075, -0.03, z0 * 1.45 + 0.008 * i);
        parts.push(cylBetween(a, b, 0.0078, 0.0064, crC(dark), 5), cylBetween(b, c, 0.0064, 0.0028, crC(dark).lerp(crC(light), 0.35), 5));
      }
      return crMerge(parts);
    }), CRM.solid));
    p.userData.side = sx; p.userData.par = par; legs.push(p);
  }
  const claws = [];
  for (const sx of [-1, 1]) {
    const p = crPiv(body, sx * 0.04, 0.002, -0.046);
    p.add(new THREE.Mesh(crGeo('crc' + sx + claw, () => crMerge([
      cylBetween(V(0, 0, 0), V(sx * 0.018, 0.004, -0.024), 0.007, 0.006, crC(dark), 5),
      crPart(crEll(0.015, 0.011, 0.021, 0), claw, sx * 0.024, 0.006, -0.04, 0, -sx * 0.3),
      crPart(new THREE.ConeGeometry(0.006, 0.026, 4).rotateX(-Math.PI / 2), '#e8d8c0', sx * 0.02, 0.002, -0.066),
      crPart(new THREE.ConeGeometry(0.005, 0.024, 4).rotateX(-Math.PI / 2), '#e8d8c0', sx * 0.031, 0.01, -0.063),
    ])), CRM.solid));
    claws.push(p);
  }
  return { g, body, legs, claws };
}
// ── Papillon : ailes antérieures + postérieures d'une pièce, bordure sombre, taches ; corps velu, antennes
const BUTTERFLIES = [
  { c: '#f0c84a', e: '#2a2420', s: '#f6ecc0' },   // citron / machaon
  { c: '#f4f0e6', e: '#3a3a3a', s: '#2a2a2a' },   // piéride
  { c: '#e8782e', e: '#2a1e18', s: '#f4e8d0' },   // vulcain / petite tortue
  { c: '#5a8ae8', e: '#2a3a5a', s: '#e8f0ff' },   // azuré
  { c: '#c8742a', e: '#4a2a1a', s: '#f0d27a' },   // jason (pacha à deux queues)
];
function butterflyModel(k = 0) {
  const B = BUTTERFLIES[k % BUTTERFLIES.length], g = new THREE.Group(), body = crPiv(g);
  crMesh(crGeo('bfb', () => crMerge([crPart(crEll(0.006, 0.006, 0.03, 0), '#2a2420'), crPart(crEll(0.006, 0.006, 0.006, 0), '#2a2420', 0, 0.002, -0.032),
    cylBetween(V(0.002, 0.004, -0.034), V(0.012, 0.012, -0.062), 0.0008, 0.0008, crC('#2a2420'), 3), cylBetween(V(-0.002, 0.004, -0.034), V(-0.012, 0.012, -0.062), 0.0008, 0.0008, crC('#2a2420'), 3)])), CRM.solid, body);
  const wings = [];
  for (const sx of [-1, 1]) {
    const w = crPiv(body);
    w.add(new THREE.Mesh(crGeo('bfw' + k + sx, () => {
      const shp = (s, ox = 0) => { const sh = new THREE.Shape(), X = v => sx * (ox + v * s), Y = v => v * s;
        sh.moveTo(X(0), Y(0.02)); sh.bezierCurveTo(X(0.06), Y(0.075), X(0.095), Y(0.0), X(0.05), Y(-0.018)); sh.bezierCurveTo(X(0.075), Y(-0.065), X(0.022), Y(-0.065), X(0), Y(-0.02)); return sh; };
      const parts = [crPart(new THREE.ShapeGeometry(shp(1), 6), B.e, 0, 0, 0, -Math.PI / 2),
        crPart(new THREE.ShapeGeometry(shp(0.74, 0.008), 6), B.c, 0, 0.0012, 0, -Math.PI / 2)];
      for (const [x, z, r] of [[0.062, -0.03, 0.006], [0.072, -0.016, 0.005], [0.04, 0.028, 0.005]]) parts.push(crPart(new THREE.CircleGeometry(r, 6), B.s, sx * x, 0.0018, z, -Math.PI / 2));
      return crMerge(parts);
    }), CRM.thin));
    wings.push(w);
  }
  return { g, body, wings };
}
// ── Libellule : thorax, gros yeux, abdomen annelé coloré, deux paires d'ailes translucides
function dragonflyModel(c = '#d8402a') {
  const g = new THREE.Group(), body = crPiv(g), s = 1.5;
  crMesh(crGeo('dfb' + c, () => {
    const parts = [crPart(crEll(0.009 * s, 0.009 * s, 0.013 * s, 0), '#4a3a2e', 0, 0, -0.012 * s)];
    for (const sx of [-1, 1]) parts.push(crPart(crEll(0.0078 * s, 0.0078 * s, 0.0078 * s, 1), c === '#3a7ad8' ? '#2a5a8a' : '#7a2a22', sx * 0.0055 * s, 0.002 * s, -0.026 * s));
    for (let i = 0; i < 7; i++) parts.push(crPart(crEll((0.0042 - i * 0.00025) * s, (0.0042 - i * 0.00025) * s, 0.0058 * s, 0), i % 2 ? c : new THREE.Color(c).multiplyScalar(0.7), 0, 0, (0.004 + i * 0.0085) * s));
    return crMerge(parts);
  }), CRM.solid, body);
  const wings = [];
  for (const sx of [-1, 1]) {
    const w = crPiv(body, 0, 0.006 * s, 0);
    w.add(new THREE.Mesh(crGeo('dfw' + sx, () => mergeGeometries([[-0.016, 0.05], [-0.005, 0.045]].map(([z, L]) => {
      const sh = new THREE.Shape(); for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI * 2, X = sx * (L / 2 + Math.cos(a) * L / 2) * s, Y = Math.sin(a) * (0.0062 + 0.0015 * Math.cos(a)) * s; i ? sh.lineTo(X, Y) : sh.moveTo(X, Y); }
      return new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, 0, z * s);
    }))), CRM.glass));
    wings.push(w);
  }
  return { g, body, wings };
}
// ── Lézard : corps plat taillé, tête en coin, pattes écartées, longue queue articulée (des murailles ou ocellé)
function lizardModel(ocel = false) {
  const c = ocel ? '#5a8a3a' : '#8a7a5a', cB = ocel ? '#d8d890' : '#e8dcc0', spot = ocel ? '#3a7ad0' : '#3a3024', s = ocel ? 2 : 1.3;
  const g = new THREE.Group(), body = crPiv(g, 0, 0.022 * s, 0), k = (ocel ? 'o' : 'm');
  crMesh(crGeo('lzb' + k, () => {
    const parts = [crLoft([{ z: -0.06 * s, w: 0.015 * s, h: 0.011 * s, y: 0 }, { z: -0.035 * s, w: 0.026 * s, h: 0.017 * s, y: 0.002 * s }, { z: 0.02 * s, w: 0.029 * s, h: 0.018 * s, y: 0.002 * s }, { z: 0.06 * s, w: 0.016 * s, h: 0.012 * s, y: 0 }], 6, c, cB)];
    for (const [x, z] of [[0.012, -0.03], [-0.014, -0.01], [0.01, 0.015], [-0.008, 0.035], [0.016, 0.042], [-0.018, 0.022], [0.019, -0.012], [-0.004, -0.04]]) parts.push(crPart(crEll(0.0048 * s, 0.002 * s, 0.0048 * s, 0), spot, x * s, 0.0175 * s, z * s));
    return crMerge(parts);
  }), CRM.solid, body, 0, 0, 0, true);
  const head = crPiv(body, 0, 0.003 * s, -0.058 * s);
  crMesh(crGeo('lzh' + k, () => crMerge([crLoft([{ z: -0.042 * s, w: 0.006 * s, h: 0.005 * s, y: -0.002 * s }, { z: -0.022 * s, w: 0.015 * s, h: 0.01 * s, y: 0 }, { z: 0.0, w: 0.017 * s, h: 0.012 * s, y: 0.001 * s }], 6, c, cB),
    crPart(crEll(0.0045 * s, 0.0045 * s, 0.0045 * s, 0), '#141210', 0.012 * s, 0.005 * s, -0.016 * s), crPart(crEll(0.0045 * s, 0.0045 * s, 0.0045 * s, 0), '#141210', -0.012 * s, 0.005 * s, -0.016 * s)])), CRM.solid, head);
  const tail = []; let p = crPiv(body, 0, 0, 0.058 * s);
  [[0.012, 0.007, 0.06], [0.007, 0.004, 0.065], [0.004, 0.0012, 0.08]].forEach(([r0, r1, L], i) => {
    crMesh(crGeo('lzt' + k + i, () => crPart(new THREE.CylinderGeometry(r1 * s, r0 * s, L * s, 5).rotateX(Math.PI / 2), c, 0, 0, L * s / 2)), CRM.solid, p); tail.push(p); p = crPiv(p, 0, 0, L * s);
  });
  const legs = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const l = crPiv(body, sx * 0.022 * s, -0.004 * s, sz * 0.034 * s);
    crMesh(crGeo('lzl' + k + sx + sz, () => crMerge([crPart(new THREE.BoxGeometry(0.03 * s, 0.006 * s, 0.008 * s), c, sx * 0.015 * s, 0, 0, 0, sz * sx * 0.5),
      crPart(new THREE.BoxGeometry(0.006 * s, 0.018 * s, 0.006 * s), c, sx * 0.026 * s * Math.cos(0.5), -0.008 * s, -sz * 0.026 * s * Math.sin(0.5))])), CRM.solid, l);
    legs.push(l);
  }
  return { g, body, head, tail, legs };
}

// ── Cigale (Cicada orni) : corps trapu gris-brun, tête large aux yeux écartés, ailes de verre en toit
//  qui dépassent l'abdomen. Modèle à plat (tête vers −z, dos vers +y), posé ensuite à la verticale sur le tronc.
function cicadaModel() {
  const g = new THREE.Group(), body = crPiv(g), k = 2.2;
  crMesh(crGeo('cic', () => {
    const parts = [crPart(crEll(0.0078, 0.0062, 0.0095, 1), '#7a6e5a', 0, 0, -0.004),
      crPart(crEll(0.0092, 0.0048, 0.0042, 1), '#6a604e', 0, 0.0005, -0.0155)];
    for (const sx of [-1, 1]) {
      parts.push(crPart(crEll(0.0032, 0.0032, 0.0032, 0), '#2e2a24', sx * 0.0088, 0.0012, -0.0158));
      for (const [z, ang] of [[-0.009, -0.6], [-0.003, 0], [0.003, 0.6]]) parts.push(cylBetween(V(sx * 0.004, -0.004, z), V(sx * 0.011, -0.007, z + Math.sin(ang) * 0.007), 0.0009, 0.0007, crC('#3a3228'), 3));
    }
    for (const [x, z] of [[0.004, -0.007], [-0.004, -0.007], [0, -0.001]]) parts.push(crPart(crEll(0.0014, 0.0008, 0.0014, 0), '#9a8a6a', x, 0.0058, z));   // taches claires du thorax
    return crMerge(parts);
  }), CRM.solid, body);
  const abd = crPiv(body, 0, 0, 0.004);
  crMesh(crGeo('cica', () => crShade(crMerge([crLoft([{ z: 0, w: 0.0068, h: 0.0056, y: 0 }, { z: 0.01, w: 0.0066, h: 0.0054, y: -0.0004 }, { z: 0.02, w: 0.0036, h: 0.0034, y: -0.001 }, { z: 0.026, w: 0.001, h: 0.001, y: -0.0012 }], 7, '#746a56', '#a8987a')]),
    (x, y, z, c) => { if (Math.sin(z * 520) > 0.55) c.multiplyScalar(0.8); })), CRM.solid, abd);
  const wings = crPiv(body, 0, 0.0055, -0.008);
  wings.add(new THREE.Mesh(crGeo('cicw', () => mergeGeometries([-1, 1].map(sx => {
    const sh = new THREE.Shape(); sh.moveTo(sx * 0.001, 0); sh.bezierCurveTo(sx * 0.009, -0.004, sx * 0.012, -0.022, sx * 0.007, -0.04); sh.bezierCurveTo(sx * 0.004, -0.044, sx * 0.001, -0.03, sx * 0.001, 0);
    return new THREE.ShapeGeometry(sh, 5).rotateX(-Math.PI / 2).rotateZ(-sx * 0.42);
  }))), CRM.glass));
  wings.add(new THREE.Mesh(crGeo('cicv', () => crMerge([-1, 1].flatMap(sx => [cylBetween(V(sx * 0.0012, 0, 0), V(sx * 0.0105, -0.004 * sx * 0.42 * sx, 0.022), 0.0006, 0.0005, crC('#2e2a24'), 3).rotateZ(-sx * 0.42),
    cylBetween(V(sx * 0.0105, 0, 0.022), V(sx * 0.007, 0, 0.04), 0.0005, 0.0004, crC('#2e2a24'), 3).rotateZ(-sx * 0.42)]))), CRM.solid));
  g.scale.setScalar(k);
  return { g, body, abd, wings };
}
// centre et rayon (en local) du tronc d'un modèle d'arbre à la hauteur y
function trunkSlice(geo, y) {
  const S = geo.userData.slice || (geo.userData.slice = {}), key = Math.round(y * 20);
  if (S[key]) return S[key];
  const p = geo.attributes.position; let cx = 0, cz = 0, n = 0, md = 1e9; const pts = [];
  for (let i = 0; i < p.count; i++) md = Math.min(md, Math.abs(p.getY(i) - y));   // anneau de sommets le plus proche (les anneaux sont espacés)
  if (md > 0.6) return (S[key] = null);
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - y) < md + 0.06) { pts.push(p.getX(i), p.getZ(i)); cx += p.getX(i); cz += p.getZ(i); n++; }
  if (!n) return (S[key] = null);
  cx /= n; cz /= n; let r = 0; for (let i = 0; i < pts.length; i += 2) r += Math.hypot(pts[i] - cx, pts[i + 1] - cz); r /= n;
  return (S[key] = { cx, cz, r: Math.min(r, 0.45) });
}
// pose d'une cigale sur le tronc T à la hauteur locale hy, côté ang
function cicadaOn(a, T, hy, ang) {
  const sl = trunkSlice(T.geo, hy); if (!sl) return false;
  const c = Math.cos(T.ry), sn = Math.sin(T.ry), lx = sl.cx + Math.cos(ang) * sl.r, lz = sl.cz + Math.sin(ang) * sl.r;
  const ox = Math.cos(ang) * c + Math.sin(ang) * sn, oz = -Math.cos(ang) * sn + Math.sin(ang) * c;
  a.x = T.x + (lx * c + lz * sn) * T.s + ox * 0.012; a.z = T.z + (-lx * sn + lz * c) * T.s + oz * 0.012; a.y = T.y + hy * T.s;
  a.dir = Math.atan2(ox, oz); a.hy = hy; a.ang = ang; return true;
}
let CIC_LOUD = 0;   // chant des cigales proches (lu par le son)

// ── où vivent-ils
const crRock = (x, z) => inStart(x, z) ? maskAt(ROCK, x, z) : procSample(x, z, {}).rock;
const CR_SP = {
  crab:      { groups: 5, n: [2, 4], kind: 'crab', flee: 2.2, make: i => crabModel(),
               ok: (x, z) => { const h = terrainH(x, z); return h > -0.3 && h < 0.9 && (crRock(x, z) > 0.25 || normalAt(x, z, 0.6).y < 0.9) && !collides(x, z, 0.1); } },
  crabSea:   { groups: 4, n: [1, 3], kind: 'crab', flee: 1.6, sea: 1, make: i => crabModel('#7a4630', '#c0744a', '#d08058'),
               ok: (x, z) => { const h = terrainH(x, z); return h < -1.5 && h > -24 && crRock(x, z) > 0.4; } },
  butterfly: { groups: 4, n: [1, 3], kind: 'flutter', day: 1, make: () => butterflyModel(rnd() * BUTTERFLIES.length | 0),
               ok: (x, z) => { const h = terrainH(x, z); return h > 1.2 && normalAt(x, z, 1).y > 0.8 && crRock(x, z) < 0.5; } },
  lizard:    { groups: 4, n: [1, 2], kind: 'lizard', day: 1, flee: 3, make: i => lizardModel(rnd() < 0.25),
               ok: (x, z) => { const h = terrainH(x, z); return h > 1 && (crRock(x, z) > 0.2 || normalAt(x, z, 0.8).y < 0.93) && normalAt(x, z, 0.5).y > 0.6 && !collides(x, z, 0.1); } },
  cicada:    { groups: 7, n: [1, 3], kind: 'cling', day: 1, make: () => cicadaModel(), ok: () => false },
  dragonfly: { groups: 3, n: [1, 3], kind: 'dart', day: 1, flee: 2, make: i => dragonflyModel(['#d8402a', '#3a7ad8', '#d8402a'][i % 3]),
               ok: (x, z) => { if (lakeAt(x, z, 1.5)) return true; const h = terrainH(x, z); return h > 0.4 && h < 3 && normalAt(x, z, 1).y > 0.9; } },
};
const CRITS = [], CR_STUDIO = [];
function buildCritters() {
  for (const id in CR_SP) { const sp = CR_SP[id]; for (let k = 0; k < sp.groups; k++) {
    const G = { id, sp, hx: 0, hz: 0, on: false, wait: R(0, 1), list: [], ok: sp.ok, gr: terrainH, top: null };
    const n = sp.n[1];
    for (let i = 0; i < n; i++) { const m = sp.make(i); m.g.visible = false; scene.add(m.g); G.list.push({ m, x: 0, y: 0, z: 0, dir: R(0, TAU), t: R(0, 2), ph: R(0, TAU), walkT: 0, slot: i, use: false }); }
    CRITS.push(G);
  } }
}
// cherche un coin qui convient autour du joueur (anneau 10–50 m, devant de préférence)
function critterHome(G, px, pz) {
  G.ok = G.sp.ok; G.gr = terrainH; G.top = null; G.tree = null;
  if (G.id === 'cicada') {   // sur un tronc de pin ou d'olivier pas trop loin
    const near = TREES.filter(T => { const d = Math.hypot(T.x - px, T.z - pz); return d > 6 && d < 32 && !CRITS.some(o => o.tree === T); });
    if (!near.length) return false;
    const T = pick(near); G.tree = T; G.hx = T.x; G.hz = T.z; G.on = true;
    const n = RI(G.sp.n[0], G.sp.n[1]), top = T.k === 'olivier' ? 1.05 : 2.4;
    G.list.forEach((a, i) => { a.use = i < n; a.m.g.visible = false; a.fly = 0; if (!a.use) return; if (!cicadaOn(a, T, R(0.6, top), R(0, TAU))) a.use = false; a.sing = rnd() < 0.6; a.t = R(1, 6); a.e = 0; });
    return true;
  }
  if (G.id === 'crabSea' && rnd() < 0.75) {   // sur le dessus d'un rocher immergé
    const near = SEA_TOPS.filter(T => { const d = Math.hypot(T.x - px, T.z - pz); return d > 4 && d < 35 && !CRITS.some(o => o.top === T); });
    if (near.length) {
      const T = pick(near); G.top = T; G.hx = T.x; G.hz = T.z; G.on = true;
      G.gr = (x, z) => rockTopAt(T.geo, T.o, x, z) ?? T.y;
      G.ok = (x, z) => { const y = rockTopAt(T.geo, T.o, x, z); return y != null && y > T.y - T.o.s * 0.3 && Math.hypot(x - T.x, z - T.z) < T.r; };
      const n = RI(1, Math.min(G.sp.n[1], T.o.s > 1.8 ? 3 : 2));
      G.list.forEach((a, i) => { a.use = i < n; a.m.g.visible = false; if (!a.use) return; a.x = T.x + R(-0.2, 0.2) * T.r; a.z = T.z + R(-0.2, 0.2) * T.r; a.y = G.gr(a.x, a.z); a.t = R(0, 2); a.go = 0; });
      return true;
    }
  }
  for (let q = 0; q < 6; q++) {
    const a = R(0, TAU), r = R(G.sp.sea ? 6 : 10, G.sp.sea ? 35 : 50), x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r;
    if (!G.sp.ok(x, z)) continue;
    if (CRITS.some(o => o !== G && o.on && o.id === G.id && Math.hypot(o.hx - x, o.hz - z) < 12)) continue;
    G.hx = x; G.hz = z; G.on = true;
    const n = RI(G.sp.n[0], G.sp.n[1]);
    G.list.forEach((a, i) => {
      a.use = i < n; a.m.g.visible = false; if (!a.use) return;
      for (let k = 0; k < 6; k++) { const ax = x + R(-1.2, 1.2), az = z + R(-1.2, 1.2); if (k === 5 || G.sp.ok(ax, az)) { a.x = ax; a.z = az; break; } }
      a.y = terrainH(a.x, a.z); a.t = R(0, 2); a.tx = undefined; a.run = 0; a.bob = 0; a.go = 0;
    });
    return true;
  }
  return false;
}
// pas en avant (dir : 0 → −z) si le sol convient et qu'on reste près de chez soi
function crStep(G, a, dt, v) {
  const nx = a.x - Math.sin(a.dir) * v * dt, nz = a.z - Math.cos(a.dir) * v * dt;
  if (Math.hypot(nx - G.hx, nz - G.hz) < 6 && G.ok(nx, nz)) { a.x = nx; a.z = nz; return true; }
  a.dir += Math.PI * R(0.5, 1); return false;
}
function updateCritters(dt, t) {
  dt = Math.min(dt, 0.05); CIC_LOUD = 0;
  const px = P.x, pz = P.z, py = P.y, day = LIGHT.elev > 3, under = P.mode === 'dive' || P.mode === 'swim';
  for (const G of CRITS) {
    const sp = G.sp, dH = Math.hypot(G.hx - px, G.hz - pz);
    const want = (!sp.day || day) && (!sp.sea || under || dH < 30);
    if (!G.on || dH > 70 || !want) {
      if (G.on && (dH > 70 || !want)) { G.on = false; G.tree = null; G.list.forEach(a => { a.m.g.visible = false; }); }
      if (want && (G.wait -= dt) < 0) { G.wait = 0.3 + R(0, 0.4); critterHome(G, px, pz); }
      continue;
    }
    if (!G.list.some(a => a.use)) { G.on = false; G.tree = null; G.wait = R(3, 8); continue; }   // tous envolés : le groupe ira ailleurs
    for (const a of G.list) {
      if (!a.use) continue;
      const m = a.m, dx = px - a.x, dz = pz - a.z, dP = Math.hypot(dx, dz), fleeing = sp.flee && dP < sp.flee && Math.abs(py - a.y) < 2.5;
      m.g.visible = dP < 45;
      if (!m.g.visible) continue;
      a.t -= dt;
      const kind = sp.kind;
      if (kind === 'crab') {   // crabe : de côté, par à-coups ; pinces qui grattent les algues
        if (fleeing) { a.dir = Math.atan2(dx, dz) - Math.PI / 2; a.t = 0.6; a.go = 1; }
        else if (a.t <= 0) { a.t = R(0.6, 3); a.go = rnd() < 0.5 ? (rnd() < 0.5 ? 1 : -1) : 0; if (!a.go && rnd() < 0.3) a.dir += R(-1, 1); }
        if (a.go) { const d0 = a.dir; a.dir = d0 + Math.PI / 2 * a.go; const ok = crStep(G, a, dt, fleeing ? 1.4 : 0.35); a.dir = ok ? d0 : a.dir - Math.PI / 2 * a.go; a.walkT += dt * 20; }
        m.legs.forEach(l => { const ph = a.walkT + l.userData.par * Math.PI, on = a.go ? 1 : 0; l.rotation.y = Math.sin(ph) * 0.3 * on; l.rotation.z = l.userData.side * Math.max(0, Math.cos(ph)) * 0.25 * on; });
        const feed = a.go ? 0 : Math.max(0, Math.sin(t * 1.3 + a.ph));
        m.claws.forEach((c, i) => { c.rotation.x = -Math.max(0, Math.sin(t * 5 + a.ph + i * 1.6)) * 0.5 * feed; c.rotation.y = (i ? -1 : 1) * 0.15 * feed; });
        a.y = G.gr(a.x, a.z);
      } else if (kind === 'flutter') {   // papillon : vol erratique au-dessus des fleurs, se pose parfois
        if (a.rest === undefined) a.rest = 0;
        if (a.rest > 0) { a.rest -= dt; const f = Math.sin(t * 2 + a.ph) * 0.3; m.wings[0].rotation.z = 1.25 + f; m.wings[1].rotation.z = -1.25 - f; a.y = terrainH(a.x, a.z) + 0.32; }
        else {
          a.ang = (a.ang ?? R(0, TAU)) + dt * (0.6 + Math.sin(t * 0.7 + a.ph) * 0.9);
          a.x += Math.cos(a.ang) * dt * 0.75 + Math.sin(t * 2.3 + a.ph) * dt * 0.3; a.z += Math.sin(a.ang) * dt * 0.75;
          if (Math.hypot(a.x - G.hx, a.z - G.hz) > 5) a.ang = Math.atan2(G.hz - a.z, G.hx - a.x);
          a.y = Math.max(terrainH(a.x, a.z), 0) + 0.55 + Math.sin(t * 1.7 + a.ph) * 0.3 + Math.abs(Math.sin(t * 9 + a.ph)) * 0.06;
          a.dir = Math.atan2(-Math.cos(a.ang), -Math.sin(a.ang));
          const f = Math.sin(t * 22 + a.ph); m.wings[0].rotation.z = 0.2 + f * 1.1; m.wings[1].rotation.z = -0.2 - f * 1.1;
          if (a.t <= 0) { a.t = R(4, 12); if (rnd() < 0.3 && terrainH(a.x, a.z) > 1) a.rest = R(2, 6); }
        }
        if (dP < 1.2) a.rest = 0;
      } else if (kind === 'dart') {   // libellule : surplace en vibrant, brusques élans
        if (a.tx === undefined) { a.tx = a.x; a.tz = a.z; a.ty = 0.8; a.cy = 0.8; }
        if (a.t <= 0 || (fleeing && rnd() < dt * 4)) {
          a.t = R(0.5, 2.8);
          for (let k = 0; k < 6; k++) { const nx = G.hx + R(-3.5, 3.5), nz = G.hz + R(-3.5, 3.5); if (sp.ok(nx, nz)) { a.tx = nx; a.tz = nz; break; } }
          a.ty = rnd() < 0.15 ? 0.3 : R(0.5, 1.3);
        }
        const vx = a.tx - a.x, vz = a.tz - a.z, v = Math.hypot(vx, vz);
        a.x += vx * Math.min(1, dt * 5); a.z += vz * Math.min(1, dt * 5); a.cy += (a.ty - a.cy) * Math.min(1, dt * 4);
        if (v > 0.05) a.dir = Math.atan2(-vx, -vz);
        const L = lakeAt(a.x, a.z, 1); a.y = Math.max(terrainH(a.x, a.z), L ? L.L : 0) + a.cy + Math.sin(t * 3 + a.ph) * 0.02;
        m.wings.forEach((w, i) => { w.rotation.z = Math.sin(t * 70 + i * 1.7) * 0.35 * (i ? -1 : 1); });
        m.body.rotation.x = -clamp(v * 0.5) * 0.4;
      } else if (kind === 'cling') {   // cigale : chante par phrases (abdomen qui vibre), se tait si on approche trop, s'envole
        if (a.fly > 0) {
          a.fly += dt; a.x += a.vx * dt; a.z += a.vz * dt; a.y += (1.2 - a.fly * 0.3) * dt;
          m.wings.rotation.x = 0; m.wings.scale.x = 1 + Math.sin(t * 80) * 0.6;
          if (a.fly > 2.5) { a.use = false; m.g.visible = false; continue; }
        } else {
          if (dP < 1.7 && Math.abs(py - a.y) < 3) { a.fly = 0.01; const l = Math.hypot(dx, dz) || 1; a.vx = -dx / l * 3 + Math.sin(a.dir) * 1.5; a.vz = -dz / l * 3 + Math.cos(a.dir) * 1.5; a.sing = false; a.dir = Math.atan2(-a.vx, -a.vz); }
          else if (dP < 4) a.sing = false;   // méfiante : se tait quand on s'approche
          else if (a.t <= 0) { a.sing = !a.sing; a.t = a.sing ? R(4, 14) : R(2, 9); if (!a.sing && rnd() < 0.25) cicadaOn(a, G.tree, clamp(a.hy + R(-0.3, 0.3), 0.5, G.tree.k === 'olivier' ? 1.05 : 2.4), a.ang + R(-0.5, 0.5)); }
          a.e += ((a.sing ? 1 : 0) - a.e) * Math.min(1, dt * (a.sing ? 1.5 : 4));
          m.abd.scale.y = 1 + a.e * Math.max(0, Math.sin(t * 95 + a.ph)) * 0.12; m.wings.scale.x = 1;
          CIC_LOUD += a.e * (0.7 + 0.3 * Math.sin(t * 7 + a.ph)) / (1 + (dP / 7) ** 2);
        }
      } else if (kind === 'lizard') {   // lézard : se chauffe immobile, fait des « pompes », file par à-coups
        if (fleeing && !(a.run > 0)) { a.dir = Math.atan2(dx, dz) + R(-0.6, 0.6); a.run = 0.7; }
        else if (a.t <= 0) { a.t = R(1.5, 6); const q = rnd(); if (q < 0.35) { a.run = R(0.25, 0.6); a.dir += R(-2, 2); } else if (q < 0.65) a.bob = 1; }
        const running = a.run > 0;
        if (running) { a.run -= dt; if (!crStep(G, a, dt, 2.4)) a.run = 0; a.walkT += dt * 32; }
        if (a.bob > 0) a.bob = Math.max(0, a.bob - dt * 1.1);
        const pu = a.bob > 0 ? Math.abs(Math.sin(a.bob * Math.PI * 3)) : 0, s0 = m.body.userData.y0 ?? (m.body.userData.y0 = m.body.position.y);
        m.body.position.y = s0 + pu * 0.02; m.body.rotation.x = pu * 0.25;
        m.legs.forEach((l, i) => { l.rotation.y = running ? Math.sin(a.walkT + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.6 : 0; l.rotation.z = (i % 2 ? 1 : -1) * pu * -0.4; });
        m.tail.forEach((s2, i) => { s2.rotation.y = running ? Math.sin(a.walkT * 0.5 - i) * 0.35 : Math.sin(t * 0.4 + a.ph + i) * 0.12; });
        m.head.rotation.y = running ? 0 : Math.sin(t * 0.5 + a.ph) * 0.35;
        a.y = terrainH(a.x, a.z);
      }
      m.g.position.set(a.x, a.y, a.z);
      if (kind === 'crab' || kind === 'lizard') {   // suit la pente : tangage selon le cap, roulis de côté
        const H = G.gr, fx = -Math.sin(a.dir) * 0.08, fz = -Math.cos(a.dir) * 0.08, pitch = clamp(Math.atan((H(a.x + fx, a.z + fz) - H(a.x - fx, a.z - fz)) / 0.16), -0.6, 0.6), roll = clamp(Math.atan((H(a.x - fz, a.z + fx) - H(a.x + fz, a.z - fx)) / 0.16), -0.6, 0.6);
        a.pt = lerp(a.pt ?? pitch, pitch, Math.min(1, dt * 8)); a.rl = lerp(a.rl ?? roll, roll, Math.min(1, dt * 8));
        m.g.rotation.set(a.pt, a.dir, a.rl, 'YXZ');
      } else if (kind === 'cling') m.g.rotation.set(a.fly > 0 ? 0.3 : Math.PI / 2, a.dir, 0, 'YXZ');
      else m.g.rotation.set(0, a.dir, 0, 'YXZ');
    }
  }
}

// ──── 07c-poulpe.js
// ════════════════════════════════════════════════════════════════════
//  Poulpe (Octopus vulgaris). Il vit dans un trou au pied d'un rocher immergé. Devant l'entrée, il y a
//  quelques galets qu'il a rapportés et un tas de coquilles vides (les restes de ses repas).
//  • Dans son abri (blocs et dalle), il se tient à l'entrée, la tête dehors. Ses couleurs se fondent dans le fond.
//    Si on reste à quelques mètres, il sort un peu pour regarder ; si on s'approche trop, il se renfonce et fonce.
//  • Il sort parfois chasser (plus souvent la nuit) et rampe autour de chez lui en tâtant le fond.
//    Si on s'approche, il s'arrête et nous observe ; trop près, il lâche un nuage d'encre et file à reculons,
//    le manteau devant et les bras derrière. Il se pose plus loin, plat et camouflé, puis rentre chez lui.
//  Les bras sont des tubes recalculés à chaque image : une courbe qui part de la tête, s'enroule vers le bout,
//  ondule, et reste au-dessus du fond (ils s'y étalent). La couleur de la peau est celle du matériau ;
//  chaque poulpe a le sien, ce qui lui permet de changer de couleur.
// ════════════════════════════════════════════════════════════════════
const OCTO = [], INK = [];
const OC_ARMS = 8, OC_N = 14, OC_SIDES = 6, OC_L = 0.55;
const OC_EYE = lam({ vertexColors: true, flatShading: true });
const OC_POSE = {
  den:   { curl: 2.4, reach: 0.5, lift: 0.6, trail: 0, sway: 0.25, wave: 0.15, ws: 1.2, crawl: 0, cs: 2.4, floor: 0 },
  look:  { curl: 0.85, reach: 0.85, lift: 0.5, trail: 0, sway: 0.35, wave: 0.25, ws: 1.4, crawl: 0, cs: 2.4, floor: 0.006 },
  crawl: { curl: 0.7, reach: 0.95, lift: 0.35, trail: 0, sway: 0.5, wave: 0.3, ws: 1.5, crawl: 1, cs: 2.6, floor: 0.006 },
  flee:  { curl: 0.1, reach: 1.05, lift: 0, trail: 1, sway: 0.05, wave: 0.7, ws: 9, crawl: 0, cs: 2.4, floor: -9 },
  flat:  { curl: 0.5, reach: 0.9, lift: 0.15, trail: 0, sway: 0.15, wave: 0.1, ws: 1, crawl: 0, cs: 2.4, floor: 0.006 },
};
const OC_COL = { calm: C('#c86e4a'), dark: C('#6a2a22'), pale: C('#ece2d2'), rock: C('#857d6c'), posi: C('#6e6c48'), sand: C('#bba57e') };

// ── modèle : tête aux gros yeux, manteau en sac piqueté de papilles, 8 bras (tubes à ventouses claires)
function octoArmsGeo(seed) {
  const nv = OC_ARMS * OC_N * OC_SIDES, pos = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = [];
  for (let a = 0; a < OC_ARMS; a++) for (let k = 0; k < OC_N; k++) for (let j = 0; j < OC_SIDES; j++) {
    const v = (a * OC_N + k) * OC_SIDES + j, an = j / OC_SIDES * TAU;
    let r, g, b;
    if (Math.sin(an) < -0.2) { const su = k % 2 ? 1.28 : 1.06; r = su; g = su * 0.92; b = su * 0.84; }   // dessous : ventouses claires
    else { const m = 0.6 + 0.4 * noise(a * 3.1 + k * 0.7 + seed, j * 1.3); r = m; g = m * 0.96; b = m * 0.92; }
    col.set([r, g, b], v * 3);
    if (k < OC_N - 1) { const j2 = (j + 1) % OC_SIDES, a0 = v, a1 = (a * OC_N + k) * OC_SIDES + j2, b0 = a0 + OC_SIDES, b1 = a1 + OC_SIDES; idx.push(a0, b0, a1, a1, b0, b1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx);
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));   // ombrage plat : la normale vient des dérivées
  return g;
}
function octoModel(seed = rnd() * 100) {
  const mat = lam({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  mat.color.copy(OC_COL.calm);
  const g = new THREE.Group(), body = crPiv(g);
  const mott = (x, y, z, k) => { const n = noise(x * 55 + seed, z * 55 + y * 40); k.multiplyScalar(0.58 + 0.42 * smooth(0.25, 0.75, n)); if (noise(x * 140 - seed, z * 140 + y * 90) > 0.78) k.setRGB(1.2, 1.12, 1.02); };
  // tête : large, deux bosses pour les yeux, deux petites cornes (papilles) au-dessus
  const headGeo = crGeo('octoHead', () => {
    const parts = [crPart(crEll(0.068, 0.056, 0.074, 1), '#ffffff', 0, 0.072, 0.012)];
    for (const s of [-1, 1]) parts.push(crPart(new THREE.ConeGeometry(0.008, 0.03, 4), '#ffffff', s * 0.034, 0.142, 0.03, 0, 0, -s * 0.3));
    return crShade(crMerge(parts), mott);
  });
  crMesh(headGeo, mat, body, 0, 0, 0, true);
  const eyeGeo = crGeo('octoEye', () => {
    const parts = [];
    for (const s of [-1, 1]) {
      parts.push(crPart(crEll(0.021, 0.025, 0.022, 1), '#d6c48c', s * 0.044, 0.112, 0.036));
      parts.push(crPart(new THREE.BoxGeometry(0.004, 0.0045, 0.02), '#151010', s * 0.064, 0.113, 0.038));   // pupille en fente
    }
    return crMerge(parts);
  });
  crMesh(eyeGeo, OC_EYE, body, 0, 0, 0, false);
  // manteau : sac ovoïde qui part derrière la tête ; papilles (bosses) et marbrures
  const mantle = crPiv(body, 0, 0.09, -0.02);
  const mGeo = crGeo('octoMantle', () => {
    const e = crEll(0.082, 0.088, 0.125, 2), p = e.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = noise(x * 70 + 5, z * 70 + y * 50), k = 1 + (n - 0.5) * 0.12 + (z < 0 ? -z * 0.6 : 0);
      p.setXYZ(i, x * k, y * k, z * (1 + (z < 0 ? -z * 1.4 : 0)));
    }
    return crShade(crMerge([crPart(e, '#ffffff', 0, 0.02, -0.105)]), mott);
  });
  const mMesh = crMesh(mGeo, mat, mantle, 0, 0, 0, true);
  // bras
  const arms = new THREE.Mesh(octoArmsGeo(seed), mat); arms.frustumCulled = false; arms.castShadow = true; arms.receiveShadow = true; g.add(arms);
  const len = Array.from({ length: OC_ARMS }, () => 0.85 + rnd() * 0.3);
  return { g, body, mantle, mMesh, arms, mat, seed, len };
}
// ── pose des bras : P = { curl, reach, lift, trail, sway, wave, ws, crawl, cs, floor } (repère local, sol en y = floor)
const _oa = V(), _od = V(), _os = V(), _on = V(), _oh = V(), _oUp = V(0, 1, 0), _oT = V(0, 0.1, 1).normalize();
function octoArms(m, P, t) {
  const attr = m.arms.geometry.attributes.position, pos = attr.array;
  for (let a = 0; a < OC_ARMS; a++) {
    const th = (a + 0.5) / OC_ARMS * TAU, ph = a * 2.39 + m.seed;
    _od.set(Math.sin(th), 0, Math.cos(th));
    _oa.set(_od.x * 0.045, 0.035, _od.z * 0.045 + 0.01);
    _od.multiplyScalar(1 - P.trail * 0.85).addScaledVector(_oT, P.trail).normalize();   // en fuite, les bras se rassemblent derrière
    _oh.set(_od.x, 0, _od.z); if (_oh.lengthSq() < 1e-6) _oh.set(0, 0, 1); _oh.normalize();
    _os.crossVectors(_oh, _oUp).normalize();
    const stp = Math.sin(t * P.cs + ph);   // en marchant, chaque bras tend en avant puis tire, en décalé
    _od.applyAxisAngle(_os, -(P.lift + P.crawl * 0.35 * Math.max(0, stp)));
    const L = OC_L * P.reach * (1 + P.crawl * 0.12 * stp) * m.len[a], seg = L / (OC_N - 1);
    for (let k = 0; k < OC_N; k++) {
      const s = k / (OC_N - 1), r = (0.022 * Math.pow(1 - s, 0.85) + 0.0025) * (1 - P.trail * 0.25);
      _on.crossVectors(_os, _od);
      for (let j = 0; j < OC_SIDES; j++) {
        const an = j / OC_SIDES * TAU, c = Math.cos(an) * r, sn = Math.sin(an) * r, v = ((a * OC_N + k) * OC_SIDES + j) * 3;
        pos[v] = _oa.x + _os.x * c + _on.x * sn; pos[v + 1] = _oa.y + _os.y * c + _on.y * sn; pos[v + 2] = _oa.z + _os.z * c + _on.z * sn;
      }
      // le bout s'enroule (vers le haut), le bras ondule et se balance de côté
      const cu = (P.curl * (0.25 + 2.2 * s * s) + P.wave * Math.sin(t * P.ws + ph - s * 5)) * 2.2 / (OC_N - 1);
      _od.applyAxisAngle(_os, cu);
      const sw = P.sway * Math.sin(t * 0.8 + ph * 1.3 + s * 3) * 1.5 / (OC_N - 1);
      if (sw) { _od.applyAxisAngle(_oUp, sw); _os.applyAxisAngle(_oUp, sw); }
      _oa.addScaledVector(_od, seg);
      if (_oa.y < P.floor) { _oa.y = P.floor; if (_od.y < 0) { _od.y = 0; _od.normalize(); } }   // s'étale sur le fond
    }
  }
  attr.needsUpdate = true;
}
// teinte du fond sous (x, z), pour le camouflage
function octoCamo(x, z, out) {
  const rk = maskAt(ROCK, x, z), po = maskAt(POSI, x, z);
  return out.copy(OC_COL.sand).lerp(OC_COL.posi, smooth(0.2, 0.6, po)).lerp(OC_COL.rock, smooth(0.2, 0.5, rk));
}

// ── abri de pierres (poulpe, murène) : deux blocs de côté, un au fond, une dalle en toit ; l'entrée en (x, z),
//  ouverte vers yaw, le creux derrière. k : taille. Les pièces sont posées une à une sur le fond.
function stoneShelter(x, z, yaw, k = 1, col = '#7e786a') {
  const c = Math.cos(yaw), sn = Math.sin(yaw), W = (lx, lz) => [x + lx * c + lz * sn, z - lx * sn + lz * c];
  const block = (lx, ly, lz, sx, sy, sz, ry = 0, rx = 0) => { const [px, pz] = W(lx * k, lz * k); const geo = jitter(new THREE.IcosahedronGeometry(1, 1), 0.12, px * 3.1 + pz); put(geo, mat4(px, terrainH(px, pz) + ly * k, pz, rx, yaw + ry, 0, sx * k, sy * k, sz * k), tone(col, 0.1), { shadow: true, flat: true }); };
  for (const sd of [-1, 1]) block(sd * 0.31, 0.12, -0.2, 0.17, 0.21, 0.34, sd * 0.15);
  block(0, 0.13, -0.52, 0.34, 0.22, 0.16);
  { const [px, pz] = W(0, -0.22 * k), g0 = Math.max(...[[-0.31, -0.2], [0.31, -0.2], [0, -0.52]].map(([a, b]) => { const [qx, qz] = W(a * k, b * k); return terrainH(qx, qz); }));
    put(jitter(new THREE.IcosahedronGeometry(1, 1), 0.1, px + pz), mat4(px, g0 + 0.33 * k, pz, -0.08, yaw + R(-0.2, 0.2), R(-0.06, 0.06), 0.47 * k, 0.085 * k, 0.43 * k), tone(col, 0.1), { shadow: true, flat: true }); }
  { const [px, pz] = W(0, -0.24 * k); put(new THREE.CircleGeometry(0.24 * k, 8).rotateX(-Math.PI / 2).scale(1, 1, 1.2), mat4(px, terrainH(px, pz) + 0.012, pz, 0, yaw, 0), C('#16120f'), { shadow: false, flat: true }); }   // le creux, dans l'ombre
}
// ── le trou : abri de pierres, galets rapportés devant, coquilles vides
function octoDen(x, z, yaw) {
  const h = terrainH(x, z), ox = Math.sin(yaw), oz = Math.cos(yaw), SG = SHELLS(), keys = ['pecten', 'clam', 'clam', 'murex', 'cerithe', 'pecten', 'cowrie'];
  stoneShelter(x, z, yaw, 1.15);
  for (let i = 0; i < 5; i++) {   // galets en arc devant l'entrée
    const a = yaw + (i - 2) * 0.45, d = R(0.32, 0.42), px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d;
    put(jitter(new THREE.IcosahedronGeometry(R(0.045, 0.08), 0), 0.012, i + x), mat4(px, terrainH(px, pz) + 0.02, pz, R(0, 3), R(0, 3), 0, 1, 0.7, 1), tone('#8a8476', 0.15), { shadow: true, flat: true });
  }
  for (let i = 0; i < 9; i++) {   // les restes des repas, surtout devant
    const a = yaw + R(-1.1, 1.1), d = R(0.35, 0.9), px = x + Math.sin(a) * d + R(-0.1, 0.1), pz = z + Math.cos(a) * d + R(-0.1, 0.1);
    put(SG[keys[i % keys.length]], mat4(px, terrainH(px, pz) + 0.01, pz, R(-0.3, 0.3) + (rnd() < 0.4 ? Math.PI : 0), R(0, TAU), 0, R(1, 1.5)), '#fff', { shadow: false });
  }
  return { x, z, y: h, yaw, ox, oz };
}
function buildOctopus() {
  const dens = [], ok = (x, z) => { const h = terrainH(x, z); return waterH(x, z) - h > 2 && h > -24 && !nearSite(x, z, 3) && dens.every(d => Math.hypot(d.x - x, d.z - z) > 25); };
  // au pied des rochers immergés de l'île de départ
  const tops = SEA_TOPS.filter(T => T.y < -2.5 && T.y > -18 && Math.abs(T.x) < 450 && Math.abs(T.z) < 450);
  for (let i = tops.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [tops[i], tops[j]] = [tops[j], tops[i]]; }
  for (const T of tops) {
    if (dens.length >= 9) break;
    const rr = T.o.s * 0.62 + 0.85, a0 = R(0, TAU);
    for (let k = 0; k < 8; k++) {
      const a = a0 + k / 8 * TAU, ox = Math.cos(a), oz = Math.sin(a), x = T.x + ox * rr, z = T.z + oz * rr;
      if (!ok(x, z) || terrainH(x, z) > T.y - 0.3) continue;
      dens.push(octoDen(x, z, Math.atan2(ox, oz))); break;
    }
  }
  // et un au gisement d'amphores, dans le sable
  { const s = SITE.amphoras, x = s.x + 3.2, z = s.z - 2.4; if (waterH(x, z) - terrainH(x, z) > 2) dens.push(octoDen(x, z, R(0, TAU))); }
  for (const den of dens) {
    const m = octoModel(); scene.add(m.g); m.g.scale.setScalar(R(0.85, 1.05));
    const o = { m, den, st: 'den', T: R(10, 40), x: den.x, z: den.z, y: den.y, yaw: den.yaw, sink: 0.02, back: 0.1, beta: 0.35, vx: 0, vz: 0, vy: 0, inkT: -99, tgt: null,
      pose: { ...OC_POSE.den }, col: OC_COL.calm.clone(), want: OC_COL.calm.clone(), flash: 0 };
    octoCamo(den.x, den.z, o.col); o.want.copy(o.col); m.mat.color.copy(o.col);
    OCTO.push(o); octoPlace(o, 0, 0);
  }
  // nuage d'encre : bouffées réutilisées
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  { const x = cv.getContext('2d'); for (let k = 0; k < 6; k++) {   // tache floue, un peu irrégulière
      const cx = 32 + (k ? (rnd() - 0.5) * 22 : 0), cy = 32 + (k ? (rnd() - 0.5) * 22 : 0), r = k ? 12 + rnd() * 8 : 26, gr = x.createRadialGradient(cx, cy, 0, cx, cy, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); } }
  const tex = new THREE.CanvasTexture(cv);
  for (let i = 0; i < 30; i++) { const me = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0x1a1418, transparent: true, opacity: 0, depthWrite: false, fog: false })); me.material.rotation = rnd() * TAU; me.visible = false; scene.add(me); INK.push({ me, life: 0, v: V() }); }
}
function octoInk(x, y, z, vx, vz) {
  let n = 0;
  for (const p of INK) {
    if (p.life > 0) continue;
    p.life = p.T = R(5, 8); p.s0 = R(0.15, 0.25); p.s1 = R(0.9, 1.6);
    p.me.position.set(x + R(-0.15, 0.15), y + R(0, 0.2), z + R(-0.15, 0.15)); p.v.set(vx * R(0.1, 0.3) + R(-0.15, 0.15), R(0.03, 0.12), vz * R(0.1, 0.3) + R(-0.15, 0.15));
    p.me.visible = true; if (++n >= 10) break;
  }
}
function updateInk(dt) {
  for (const p of INK) {
    if (p.life <= 0) continue;
    p.life -= dt; const k = 1 - p.life / p.T;
    p.me.position.addScaledVector(p.v, dt); p.v.multiplyScalar(Math.exp(-dt * 0.8));
    p.me.scale.setScalar(lerp(p.s0, p.s1, 1 - (1 - k) ** 3)); p.me.material.opacity = 0.9 * smooth(0, 0.04, k) * (1 - smooth(0.2, 1, k));
    if (p.life <= 0) p.me.visible = false;
  }
}
// pose dans le monde : collé au fond (penché comme la pente) ou libre en nageant
const _oq = new THREE.Quaternion(), _oq2 = new THREE.Quaternion(), _onm = V();
function octoPlace(o, t, dt) {
  const g = o.m.g;
  g.position.set(o.x, o.y - o.sink * g.scale.x, o.z);
  _oq2.setFromAxisAngle(_oUp, o.yaw);
  if (o.st === 'flee') g.quaternion.copy(_oq2);
  else { const n = normalAt(o.x, o.z, 0.6); _onm.set(n.x, n.y, n.z).normalize(); g.quaternion.setFromUnitVectors(_oUp, _onm).multiply(_oq2); }
  o.m.mantle.rotation.x = o.beta;
  const br = 1 + 0.045 * Math.sin(t * 1.7 + o.m.seed) + (o.st === 'flee' ? 0.12 * Math.sin(t * 9) : 0);   // respiration ; en fuite, le manteau pompe
  o.m.mMesh.scale.set(br, br, 1 + (br - 1) * 0.5);
  octoArms(o.m, o.pose, t);
}
function updateOctopus(dt, t, who) {
  dt = Math.min(dt, 0.05);
  updateInk(dt);
  const night = TIME.h < 6.5 || TIME.h > 19.5;
  for (const o of OCTO) {
    const g = o.m.g, dC = Math.hypot(o.x - camera.position.x, o.z - camera.position.z);
    g.visible = dC < 70; if (!g.visible && o.st === 'den') continue;
    const dD = who ? Math.hypot(o.x - who.x, o.y + 0.1 - who.y, o.z - who.z) : 99, den = o.den;
    const toW = who ? Math.atan2(who.x - o.x, who.z - o.z) : o.yaw;
    let pose = OC_POSE.den, sink = 0.07, beta = 0.7, turnTo = null, turnK = 1;
    o.T -= dt; o.flash = Math.max(0, o.flash - dt);
    const flee = () => {   // jet à reculons, loin du plongeur ; encre si la dernière date un peu
      const a = who ? Math.atan2(o.x - who.x, o.z - who.z) + R(-0.4, 0.4) : R(0, TAU);
      o.vx = Math.sin(a) * 4.2; o.vz = Math.cos(a) * 4.2; o.vy = 0.5; o.yaw = a + Math.PI;
      if (t - o.inkT > 15) { o.inkT = t; octoInk(o.x, o.y + 0.15, o.z, -o.vx, -o.vz); }
      o.flash = 0.35; o.st = 'flee'; o.T = R(1.4, 1.9);
    };
    if (o.st === 'den') {
      // caché : sort la tête si on reste à distance, se renfonce si on vient trop près
      // dans l'abri : à l'entrée, la tête dehors ; recule au fond si on vient trop près
      sink = 0.02; beta = 0.35;
      const backT = dD < 1.8 ? 0.34 : dD < 8 ? -0.03 : 0.08;
      o.back = lerp(o.back, backT, 1 - Math.exp(-dt * (backT > o.back ? 5 : 1.2)));
      o.x = den.x - den.ox * o.back; o.z = den.z - den.oz * o.back; o.y = terrainH(o.x, o.z);
      if (dD < 1.8) o.want.copy(OC_COL.dark); else { octoCamo(o.x, o.z, o.want); if (dD < 8) o.want.lerp(OC_COL.calm, 0.35); }
      turnTo = dD < 8 ? den.yaw + clamp(angDiff(toW, den.yaw), -0.6, 0.6) : den.yaw;
      turnK = 0.8;
      if (o.T < 0 && dD > 7) { o.st = 'out'; o.T = R(15, 40); o.tgt = null; }
      else if (o.T < 0) o.T = R(5, 10);
    } else if (o.st === 'out' || o.st === 'home') {
      sink = 0; beta = 0.55;
      if (dD < 3.2) flee();
      else if (dD < 6.5) { pose = OC_POSE.look; beta = 0.95; turnTo = toW; o.want.copy(OC_COL.calm).lerp(OC_COL.pale, 0.25 + 0.2 * Math.sin(t * 3)); }   // curieux : s'arrête et regarde
      else {
        if (o.st === 'out' && (!o.tgt || Math.hypot(o.tgt.x - o.x, o.tgt.z - o.z) < 0.2)) {
          for (let k = 0; k < 10; k++) { const a = den.yaw + R(-1.2, 1.2), r = R(1, 4.5), x = den.x + Math.sin(a) * r, z = den.z + Math.cos(a) * r; if (waterH(x, z) - terrainH(x, z) > 1.5) { o.tgt = { x, z }; break; } }
          if (!o.tgt) o.tgt = { x: den.x, z: den.z };
        }
        if (o.st === 'out' && o.T < 0) o.st = 'home';
        if (o.st === 'home') o.tgt = { x: den.x + den.ox * 0.02, z: den.z + den.oz * 0.02 };
        const dx = o.tgt.x - o.x, dz = o.tgt.z - o.z, d = Math.hypot(dx, dz);
        turnTo = Math.atan2(dx, dz); turnK = 1.5;
        if (Math.abs(angDiff(turnTo, o.yaw)) < 1) { const v = Math.min(d, 0.16 * dt); o.x += dx / (d || 1) * v; o.z += dz / (d || 1) * v; }
        pose = OC_POSE.crawl;
        // en chasse : la peau passe par vagues du roux au brun sombre
        o.want.copy(OC_COL.calm).lerp(OC_COL.dark, 0.3 * smooth(0.3, 1, Math.sin(t * 1.3 + o.m.seed)));
        if (o.st === 'home' && d < 0.1) { o.st = 'den'; o.T = night ? R(8, 20) : R(25, 70); o.back = 0; }
      }
      o.y = terrainH(o.x, o.z);
    } else if (o.st === 'flee') {
      pose = OC_POSE.flee; sink = 0; beta = 0;
      const k = Math.exp(-dt * 1.1); o.vx *= k; o.vz *= k; o.vy *= k;
      const nx = o.x + o.vx * dt, nz = o.z + o.vz * dt, fl = terrainH(nx, nz), sf = waterH(nx, nz);
      if (sf - fl > 1) { o.x = nx; o.z = nz; } else { o.vx *= -0.3; o.vz *= -0.3; }   // jamais vers le bord ou la terre
      o.y = clamp(o.y + o.vy * dt + (fl + 0.6 - o.y) * dt * 1.5, fl + 0.05, sf - 0.5);
      o.want.copy(OC_COL.dark);
      if (o.T < 0) { o.st = 'settle'; o.T = R(5, 9); }
    } else if (o.st === 'settle') {
      // se pose, s'aplatit et prend la couleur du fond, puis rentre
      pose = OC_POSE.flat; sink = 0; beta = 0.35;
      const fl = terrainH(o.x, o.z); o.y = Math.max(fl, o.y - dt * 0.8);
      octoCamo(o.x, o.z, o.want);
      if (dD < 2.6 && o.y - fl < 0.05) flee();
      else if (o.T < 0 && dD > 5) { o.st = 'home'; o.T = 0; }
    }
    // approche lente des valeurs voulues
    const kp = 1 - Math.exp(-dt * (o.st === 'flee' ? 8 : 3));
    for (const key in pose) o.pose[key] = key === 'floor' ? pose.floor : lerp(o.pose[key], pose[key], kp);
    o.sink = lerp(o.sink, sink, 1 - Math.exp(-dt * (sink > o.sink ? 6 : 1.5)));
    o.beta = lerp(o.beta, beta, 1 - Math.exp(-dt * 3));
    if (turnTo != null) o.yaw += clamp(angDiff(turnTo, o.yaw), -1, 1) * dt * turnK;
    o.col.lerp(o.want, 1 - Math.exp(-dt * 2.2));
    o.m.mat.color.copy(o.col); if (o.flash > 0) o.m.mat.color.lerp(OC_COL.pale, Math.min(1, o.flash * 3));   // éclair blanc avant de foncer
    if (dC < 45 || o.st === 'flee') octoPlace(o, t, dt);
    else { g.position.set(o.x, o.y - o.sink * g.scale.x, o.z); }
  }
}

// ──── 07d-fond-vivant.js
// ════════════════════════════════════════════════════════════════════
//  Habitants du fond et de la pleine eau :
//  • rascasses : posées sur le dessus des rochers immergés, immobiles et marbrées comme la roche ; si on les
//    frôle, elles font un bond d'un mètre et se reposent.
//  • murènes : la tête sort d'une faille entre des blocs, la bouche s'ouvre et se ferme (elles respirent ainsi).
//    Curieuses à distance, elles sortent un peu plus et nous suivent ; trop près, elles rentrent d'un coup.
//  • méduses : pélagie (mauve, longs filaments, qui pique et luit la nuit), Cotylorhiza « œuf au plat »,
//    rhizostome (grosse cloche blanche bordée de violet). Elles dérivent entre deux eaux autour du joueur
//    et réapparaissent plus loin quand on s'éloigne. La cloche pulse et les filaments traînent derrière.
// ════════════════════════════════════════════════════════════════════
const RASC = [], MUREN = [], JELLY = [];
// nageoire plate dans le plan (z, y) : pts [[z, y], …]
const finYZ = pts => new THREE.ShapeGeometry(new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)))).rotateY(-Math.PI / 2);

// ── rascasse (Scorpaena porcus ; rouge : S. scrofa) : grosse tête, nageoire dorsale épineuse, pectorales en
//    éventail sur lesquelles elle s'appuie, lambeaux de peau au-dessus des yeux ; marbrée
function rascasseModel(red = false) {
  const g = new THREE.Group(), base = red ? '#b8463a' : '#7a4c34', belly = red ? '#e8b0a0' : '#c8a488';
  const body = crGeo('rasc' + red, () => {
    const loft = crLoft([
      { z: -0.15, w: 0.01, h: 0.024, y: 0.035 }, { z: -0.09, w: 0.028, ht: 0.042, hb: 0.03, y: 0.04 }, { z: -0.01, w: 0.044, ht: 0.058, hb: 0.036, y: 0.045 },
      { z: 0.06, w: 0.055, ht: 0.054, hb: 0.036, y: 0.045 }, { z: 0.115, w: 0.042, ht: 0.038, hb: 0.03, y: 0.04 }, { z: 0.15, w: 0.02, ht: 0.016, hb: 0.016, y: 0.036 },
    ], 8, base, belly);
    crShade(loft, (x, y, z, k) => { const n = noise(x * 60 + z * 40, y * 70 + z * 20); k.multiplyScalar(0.6 + 0.6 * smooth(0.3, 0.7, n)); if (noise(x * 160, z * 160 + y * 90) > 0.8) k.lerp(crC('#f0e6d8'), 0.7); });
    const parts = [loft];
    for (const s of [-1, 1]) {
      parts.push(crPart(crEll(0.011, 0.011, 0.011, 1), '#5a1810', s * 0.036, 0.085, 0.085));   // yeux
      parts.push(crPart(new THREE.ConeGeometry(0.006, 0.022, 3), base, s * 0.03, 0.105, 0.085, 0, 0, -s * 0.4));   // lambeaux
      parts.push(crPart(new THREE.ConeGeometry(0.005, 0.014, 3), base, s * 0.05, 0.06, 0.12, 0, 0, -s * 1));
    }
    return crMerge(parts);
  });
  const fins = crGeo('rascFin' + red, () => {
    const dk = crC(base).multiplyScalar(0.75), parts = [];
    // dorsale : épines et membrane en dents de scie
    const d = []; for (let i = 0; i <= 12; i++) { const z = 0.08 - i * 0.017; d.push([z, i % 2 ? 0.12 - i * 0.002 : 0.145 - i * 0.003]); } d.push([-0.13, 0.07], [0.08, 0.09]);
    parts.push(crPart(finYZ(d), dk));
    parts.push(crPart(finYZ([[-0.14, 0.035], [-0.21, 0.075], [-0.225, 0.035], [-0.21, -0.005]]), dk));   // queue arrondie
    for (const s of [-1, 1]) {   // pectorales : éventail posé sur le fond
      const sh = new THREE.Shape([[0, 0.02], [0.08, 0.03], [0.1, -0.02], [0.085, -0.07], [0.03, -0.06], [0, -0.02]].map(([a, b]) => new THREE.Vector2(a, b)));
      parts.push(crPart(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).rotateZ(-s * 0.35).scale(s, 1, 1), dk, s * 0.04, 0.03, 0.04));
    }
    return crShade(crMerge(parts), (x, y, z, k) => { if (noise(x * 90 + z * 80, y * 90) > 0.6) k.multiplyScalar(0.55); });
  });
  crMesh(body, CRM.solid, g, 0, 0, 0, true); crMesh(fins, CRM.thin, g, 0, 0, 0, true);
  if (red) g.scale.setScalar(1.35);
  return { g };
}

// ── murène (Muraena helena) : long corps brun foncé semé de taches jaunes, tête aux narines en tubes,
//    mâchoire inférieure articulée. Repère : tête vers +z ; seuls les ~70 cm de devant existent (le reste est dans la faille).
function mureneModel() {
  const g = new THREE.Group(), neck = crPiv(g), jaw = crPiv(neck, 0, 0.012, 0.03);
  const spots = (x, y, z, k) => { const n = noise(x * 120 + z * 50, y * 120 - z * 30); if (n > 0.62) k.lerp(crC('#d8b048'), 0.85); else if (noise(x * 260 + 7, z * 260 + y * 100) > 0.82) k.lerp(crC('#f0ead8'), 0.7); };
  const body = crGeo('muren', () => {
    const loft = crLoft([
      { z: -0.56, w: 0.03, ht: 0.042, hb: 0.038, y: 0 }, { z: -0.3, w: 0.038, ht: 0.05, hb: 0.044, y: 0 }, { z: -0.08, w: 0.037, ht: 0.05, hb: 0.04, y: 0.002 },
      { z: 0.03, w: 0.031, ht: 0.044, hb: 0.022, y: 0.012 }, { z: 0.1, w: 0.021, ht: 0.03, hb: 0.01, y: 0.014 }, { z: 0.14, w: 0.011, ht: 0.016, hb: 0.006, y: 0.014 },
    ], 8, '#3c2a1c', '#4a3a28');
    crShade(loft, spots);
    const crest = crPart(finYZ([[-0.56, 0.035], [-0.06, 0.044], [-0.04, 0.062], [-0.56, 0.066]]), '#3a2a1a');   // nageoire dorsale en ruban
    const parts = [loft, crest];
    for (const s of [-1, 1]) {
      parts.push(crPart(crEll(0.008, 0.008, 0.008, 1), '#cfe2e6', s * 0.022, 0.04, 0.075), crPart(crEll(0.004, 0.005, 0.004, 0), '#101010', s * 0.029, 0.041, 0.077));
      parts.push(crPart(new THREE.CylinderGeometry(0.003, 0.004, 0.016, 4), '#d8b048', s * 0.009, 0.026, 0.142, 0.9));   // narines en tubes
    }
    return crMerge(parts);
  });
  crMesh(body, CRM.solid, neck, 0, 0, 0, true);
  const jg = crGeo('murenJaw', () => {
    const l = crLoft([{ z: 0, w: 0.026, ht: 0.006, hb: 0.016, y: -0.012 }, { z: 0.06, w: 0.018, ht: 0.005, hb: 0.012, y: -0.012 }, { z: 0.105, w: 0.008, ht: 0.004, hb: 0.005, y: -0.01 }], 6, '#e0d8c8', '#3c2a1c');
    const teeth = []; for (let i = 0; i < 6; i++) for (const s of [-1, 1]) teeth.push(crPart(new THREE.ConeGeometry(0.0022, 0.009, 3), '#f4f0e6', s * (0.016 - i * 0.002), -0.002, 0.012 + i * 0.015));
    return crShade(crMerge([l, ...teeth]), (x, y, z, k) => { if (y < -0.018) spots(x, y, z, k); });
  });
  crMesh(jg, CRM.solid, jaw, 0, -0.012, -0.03, true);
  // intérieur de la bouche, sombre
  crMesh(crGeo('murenMouth', () => crMerge([crPart(finYZ([[0.0, 0.012], [0.12, 0.012], [0.0, -0.016]]), '#4a1814')])), CRM.thin, neck, 0, 0, 0, false);
  return { g, neck, jaw };
}

// ── méduses
const JELLY_SP = {
  pelagie:  { R: 0.08, H: 0.065, col: '#eea0d8', rim: '#c05aa8', op: 0.82, tent: 8, tl: 0.9, w: 2.4, glow: '#ff58c8', sting: true, name: 'pélagie' },
  cotylo:   { R: 0.13, H: 0.04, col: '#dcc66c', rim: '#a08838', op: 0.85, tent: 0, w: 1.5, name: 'Cotylorhiza' },
  rhizo:    { R: 0.19, H: 0.17, col: '#e4ecf4', rim: '#5a48c8', op: 0.75, tent: 0, w: 1.3, name: 'rhizostome' },
};
const JMAT = {};
function jellyMat(k) {
  if (JMAT[k]) return JMAT[k];
  const S = JELLY_SP[k];
  return (JMAT[k] = lam({ vertexColors: true, transparent: true, opacity: S.op, depthWrite: false, side: THREE.DoubleSide, emissive: new THREE.Color(S.glow || '#000000'), emissiveIntensity: 0 }, { caus: false }));
}
function jellyModel(k) {
  const S = JELLY_SP[k], g = new THREE.Group(), bell = crPiv(g), arms = crPiv(g);
  const bellGeo = crGeo('jb' + k, () => {
    const pts = []; for (let i = 0; i <= 9; i++) { const a = i / 9 * Math.PI / 2 * 1.08; pts.push(new THREE.Vector2(Math.max(0.0005, S.R * Math.sin(a)), S.H * Math.cos(a))); }
    const geo = new THREE.LatheGeometry(pts, 18).toNonIndexed(); geo.deleteAttribute('uv');
    const p = geo.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, z) / S.R, th = Math.atan2(z, x);
      if (y < S.H * 0.15) p.setY(i, y - Math.max(0, Math.sin(th * 8)) * S.H * 0.18 * r);   // bord festonné
      c.set(S.col).lerp(C(S.rim), smooth(0.75, 1, r) * (k === 'rhizo' ? 1 : 0.6));
      if (k === 'pelagie' && noise(x * 260, z * 260 + y * 200) > 0.7) c.lerp(C('#8a3070'), 0.6);   // verrues
      if (k === 'cotylo' && r < 0.45) c.set('#e89a30');   // le jaune de l'œuf
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals(); return geo;
  });
  crMesh(bellGeo, jellyMat(k), bell);
  if (k === 'cotylo') crMesh(crGeo('jcKnob', () => crMerge([crPart(crEll(0.05, 0.035, 0.05, 1), '#f0a838', 0, S.H * 0.9, 0)])), jellyMat(k), bell);
  // bras buccaux
  const armGeo = crGeo('ja' + k, () => {
    const parts = [];
    if (k === 'pelagie') for (let i = 0; i < 4; i++) {
      const a = i / 4 * TAU + 0.4, pts = [], rads = [];
      for (let j = 0; j <= 8; j++) { const s = j / 8; pts.push(V(Math.cos(a) * (0.008 + s * 0.02) + Math.sin(s * 9 + i) * 0.006, -s * 0.2, Math.sin(a) * (0.008 + s * 0.02))); rads.push(0.01 * (1 - s * 0.7)); }
      parts.push(crPart(tubeGeo(pts, rads, 5, () => C('#eab0dc')), null));
    }
    if (k === 'cotylo') for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU, x = Math.cos(a) * 0.035, z = Math.sin(a) * 0.035;
      parts.push(cylBetween(V(x * 0.5, 0, z * 0.5), V(x, -0.07, z), 0.012, 0.009, C('#d8c890'), 5));
      parts.push(crPart(crEll(0.016, 0.016, 0.016, 0), i % 2 ? '#6c64d8' : '#f2f0ea', x * 1.1, -0.08, z * 1.1));
      if (i % 2) parts.push(crPart(crEll(0.011, 0.011, 0.011, 0), '#f2f0ea', x * 0.7, -0.05, z * 0.7));
    }
    if (k === 'rhizo') {
      parts.push(crPart(new THREE.CylinderGeometry(0.075, 0.06, 0.05, 10), '#eef2f8', 0, -0.02, 0));
      for (let i = 0; i < 4; i++) {
        const a = i / 4 * TAU + 0.78, pts = [], rads = [];
        for (let j = 0; j <= 7; j++) { const s = j / 7; pts.push(V(Math.cos(a) * 0.04 * (1 - s * 0.4), -0.04 - s * 0.36, Math.sin(a) * 0.04 * (1 - s * 0.4))); rads.push(0.026 * (1 - s * 0.6) + (j % 2) * 0.004); }
        parts.push(crPart(tubeGeo(pts, rads, 6, s => C('#eaf0f6').lerp(C('#b8c0e8'), s)), null));
      }
    }
    return crMerge(parts);
  });
  crMesh(armGeo, jellyMat(k), arms);
  // filaments : chaînes de points dans le repère de la méduse
  let lines = null, tent = null;
  if (S.tent) {
    const n = 8, buf = new Float32Array(S.tent * (n - 1) * 2 * 3), geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(buf, 3).setUsage(THREE.DynamicDrawUsage));
    lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xf0a8dc, transparent: true, opacity: 0.55, fog: false }));
    lines.frustumCulled = false; g.add(lines);
    tent = Array.from({ length: S.tent }, (_, i) => { const a = i / S.tent * TAU; return Array.from({ length: n }, (_, j) => V(Math.cos(a) * S.R * 0.9, -j * S.tl / (n - 1), Math.sin(a) * S.R * 0.9)); });
  }
  return { g, bell, arms, lines, tent, k, S, ph: rnd() * TAU, seed: rnd() * 10 };
}
// pulsation et filaments ; lag : vitesse dans le repère de la méduse (les filaments traînent derrière)
const _jt = V();
function jellyAnim(m, t, dt, lag) {
  const S = m.S; m.ph += dt * S.w;
  const c = Math.max(0, Math.sin(m.ph)) ** 1.5;   // contraction
  m.bell.scale.set(1 - 0.16 * c, 1 + 0.12 * c, 1 - 0.16 * c);
  m.arms.rotation.set(Math.sin(t * 0.7 + m.seed) * 0.12, t * 0.05, Math.cos(t * 0.6 + m.seed) * 0.12);
  m.arms.position.y = 0.012 * c;
  if (!m.tent) return c;
  const pos = m.lines.geometry.attributes.position.array, n = m.tent[0].length, seg = S.tl / (n - 1); let w = 0;
  m.tent.forEach((ch, i) => {
    const a = i / S.tent * TAU, r = S.R * (0.92 - 0.16 * c);
    ch[0].set(Math.cos(a) * r, -0.004, Math.sin(a) * r);
    for (let j = 1; j < n; j++) {
      const p = ch[j], q = ch[j - 1];
      _jt.set(q.x - (lag ? lag.x : 0) * 0.4 + Math.sin(t * 0.9 + i + j * 0.7 + m.seed) * 0.02, q.y - seg, q.z - (lag ? lag.z : 0) * 0.4 + Math.cos(t * 0.8 + i * 1.3 + j * 0.6) * 0.02);
      p.lerp(_jt, Math.min(1, dt * 3));
      _jt.subVectors(p, q); const L = _jt.length() || 1; p.copy(q).addScaledVector(_jt, seg / L);   // longueur fixe
      pos[w++] = q.x; pos[w++] = q.y; pos[w++] = q.z; pos[w++] = p.x; pos[w++] = p.y; pos[w++] = p.z;
    }
  });
  m.lines.geometry.attributes.position.needsUpdate = true;
  return c;
}

// ── mise en place
function buildBottomLife() {
  const used = OCTO.map(o => o.den);
  const tops = SEA_TOPS.filter(T => T.y < -3 && T.y > -25 && Math.abs(T.x) < 450 && Math.abs(T.z) < 450);
  for (let i = tops.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [tops[i], tops[j]] = [tops[j], tops[i]]; }
  // rascasses sur le dessus des rochers
  for (const T of tops) {
    if (RASC.length >= 16) break;
    if (RASC.some(r => Math.hypot(r.x - T.x, r.z - T.z) < 12)) continue;
    const a = R(0, TAU), d = R(0, T.o.s * 0.25), x = T.x + Math.cos(a) * d, z = T.z + Math.sin(a) * d, y = rockTopAt(T.geo, T.o, x, z);
    if (y == null || waterH(x, z) - y < 2) continue;
    const red = rnd() < 0.25, m = rascasseModel(red); scene.add(m.g);
    const r = { m, T, x, y, z, yaw: R(0, TAU), hop: null, cool: 0, sp: rnd() * 9 };
    m.g.position.set(x, y, z); m.g.rotation.y = r.yaw; RASC.push(r);
  }
  // murènes dans une faille entre des blocs, au pied des rochers (loin des poulpes)
  for (const T of tops) {
    if (MUREN.length >= 7) break;
    const rr = T.o.s * 0.62 + 0.8, a0 = R(0, TAU);
    for (let k = 0; k < 8; k++) {
      const a = a0 + k / 8 * TAU, ox = Math.cos(a), oz = Math.sin(a), x = T.x + ox * rr, z = T.z + oz * rr, h = terrainH(x, z);
      if (waterH(x, z) - h < 2.5 || h > T.y - 0.3 || nearSite(x, z, 3) || used.some(d => Math.hypot(d.x - x, d.z - z) < 15)) continue;
      const yaw = Math.atan2(ox, oz); stoneShelter(x, z, yaw, 1.05, '#6f6a5e');
      const m = mureneModel(); scene.add(m.g); m.g.scale.setScalar(R(0.9, 1.2));
      MUREN.push({ m, x, z, y: h, yaw, out: 0, look: 0, sp: rnd() * 9, cool: 0 }); used.push({ x, z }); break;
    }
  }
  // méduses
  for (let i = 0; i < 14; i++) { const k = rnd() < 0.6 ? 'pelagie' : rnd() < 0.6 ? 'cotylo' : 'rhizo', m = jellyModel(k); scene.add(m.g); JELLY.push({ m, k, on: false, v: V(), tilt: V(), sting: 0 }); }
  updateBottomLife(0.016, 0, null);
}
function jellySpawn(j, near) {
  const cx = camTarget.x, cz = camTarget.z;
  for (let n = 0; n < 20; n++) {
    const a = R(0, TAU), r = near ? R(6, 45) : R(30, 55), x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r, dep = waterH(x, z) - terrainH(x, z);
    if (dep < 3) continue;
    j.x = x; j.z = z; j.y = waterH(x, z) - R(0.6, Math.min(12, dep - 1.5)); j.on = true; j.m.g.visible = true;
    j.head = R(0, TAU); j.m.g.scale.setScalar(R(0.8, 1.25)); return;
  }
  j.on = false; j.m.g.visible = false;
}
function updateBottomLife(dt, t, who) {
  dt = Math.min(dt, 0.05);
  const cx = camera.position.x, cz = camera.position.z;
  // rascasses : immobiles ; bond si on les frôle
  for (const r of RASC) {
    const g = r.m.g; g.visible = Math.hypot(r.x - cx, r.z - cz) < 60; if (!g.visible) continue;
    r.cool -= dt;
    const dD = who ? Math.hypot(r.x - who.x, r.y + 0.05 - who.y, r.z - who.z) : 99;
    if (!r.hop && dD < 0.9 && r.cool < 0) {
      for (let k = 0; k < 8; k++) {
        const a = (who ? Math.atan2(r.x - who.x, r.z - who.z) : 0) + R(-0.8, 0.8), d = R(0.8, 1.5), x = r.x + Math.sin(a) * d, z = r.z + Math.cos(a) * d;
        const y = rockTopAt(r.T.geo, r.T.o, x, z) ?? terrainH(x, z);
        if (waterH(x, z) - y > 1) { r.hop = { x0: r.x, y0: r.y, z0: r.z, x, y: Math.max(y, terrainH(x, z)), z, k: 0, yaw: a }; break; }
      }
      r.cool = 3;
    }
    if (r.hop) {
      const H = r.hop; H.k = Math.min(1, H.k + dt * 1.6); const e = 1 - (1 - H.k) ** 2;
      r.x = lerp(H.x0, H.x, e); r.z = lerp(H.z0, H.z, e); r.y = lerp(H.y0, H.y, e) + Math.sin(H.k * Math.PI) * 0.35;
      r.yaw += angDiff(H.yaw, r.yaw) * Math.min(1, dt * 8);
      if (H.k >= 1) r.hop = null;
    }
    g.position.set(r.x, r.y, r.z); g.rotation.set(r.hop ? -0.2 : 0, r.yaw, 0);
    g.scale.x = (g.scale.y) * (1 + 0.035 * Math.sin(t * 2.2 + r.sp));   // les ouïes
  }
  // murènes
  for (const u of MUREN) {
    const g = u.m.g; g.visible = Math.hypot(u.x - cx, u.z - cz) < 60; if (!g.visible) continue;
    const dD = who ? Math.hypot(u.x - who.x, u.y + 0.2 - who.y, u.z - who.z) : 99, toW = who ? Math.atan2(who.x - u.x, who.z - u.z) : u.yaw;
    let outT = Math.sin(t * 0.13 + u.sp) > 0.6 ? 0.12 : 0, mouth = 0.18 + 0.22 * Math.max(0, Math.sin(t * 2.4 + u.sp)), lookT = Math.sin(t * 0.4 + u.sp) * 0.35;
    if (dD < 1.3) { outT = -0.5; u.cool = 4; }
    else if (u.cool > 0) { u.cool -= dt; outT = -0.5; }
    else if (dD < 5) { outT = 0.16; mouth += 0.15; lookT = clamp(angDiff(toW, u.yaw), -0.6, 0.6); }
    u.out = lerp(u.out, outT, 1 - Math.exp(-dt * (outT < u.out ? 7 : 0.8)));
    u.look = lerp(u.look, lookT, 1 - Math.exp(-dt * 2));
    const s = g.scale.x;
    g.position.set(u.x + Math.sin(u.yaw) * u.out * s, u.y + 0.11 * s, u.z + Math.cos(u.yaw) * u.out * s);
    g.rotation.set(-0.2, u.yaw, 0, 'YXZ');
    u.m.neck.rotation.y = u.look * smooth(-0.3, 0.1, u.out); u.m.neck.rotation.x = Math.sin(t * 0.5 + u.sp) * 0.05;
    u.m.jaw.rotation.x = mouth;
  }
  // méduses
  for (const j of JELLY) {
    if (!j.on || Math.hypot(j.x - camTarget.x, j.z - camTarget.z) > 70) { jellySpawn(j, !j.init); j.init = true; if (!j.on) continue; }
    const m = j.m, S = m.S;
    j.head += Math.sin(t * 0.05 + m.seed) * dt * 0.1;
    const c = jellyAnim(m, t, dt, j.v);
    // poussée le long de l'axe (un peu penché), courant faible, on coule doucement entre deux battements
    const sf = waterH(j.x, j.z), fl = terrainH(j.x, j.z);
    let tiltT = 0.25; if (j.y > sf - 0.6) tiltT = 2.6; else if (j.y < fl + 1.2) tiltT = -0.1;   // trop haut : se retourne et redescend
    j.tilt.x = lerp(j.tilt.x, tiltT, dt * 0.4);
    const up = Math.cos(j.tilt.x), fw = Math.sin(j.tilt.x), th = 0.12 * c;
    j.v.set(Math.sin(j.head) * fw * th + Math.cos(WIND.a) * 0.03, up * th - 0.025, Math.cos(j.head) * fw * th + Math.sin(WIND.a) * 0.03);
    j.x += j.v.x * dt; j.y += j.v.y * dt; j.z += j.v.z * dt;
    if (waterH(j.x, j.z) - terrainH(j.x, j.z) < 1.5) { j.head += Math.PI; j.x -= j.v.x * dt * 3; j.z -= j.v.z * dt * 3; }
    j.y = clamp(j.y, fl + 0.4, sf - 0.25);
    m.g.position.set(j.x, j.y, j.z); m.g.rotation.set(j.tilt.x, j.head, 0, 'YXZ');
    if (S.glow) jellyMat(j.k).emissiveIntensity = LIGHT.night * 0.9;
    // les filaments (lignes sans brouillard) s'effacent avec la distance et la profondeur, comme le chapeau ;
    // sinon on ne voyait plus qu'eux de loin ou depuis la surface
    if (m.lines) {
      const cp = camera.position, d = cp.distanceTo(m.g.position);
      let k = 1 - smooth(4, 12, d);
      if (cp.y > waterH(cp.x, cp.z)) k *= 1 - smooth(0.4, 2.5, sf - j.y);
      m.lines.material.opacity = 0.55 * k; m.lines.visible = k > 0.01;
    }
    // la pélagie pique
    if (S.sting && who && (j.sting -= dt) < 0) {
      const dx = who.x - j.x, dz = who.z - j.z, dy = who.y - j.y;
      if (Math.hypot(dx, dz) < S.R * 2 + 0.25 && dy < 0.2 && dy > -S.tl - 0.2) { j.sting = 12; if (typeof toast === 'function') toast('Aïe ! Une pélagie, ça pique.', 3); }
    }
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
const HIP = 0.6;
const _ikV = new THREE.Vector3();
function makeDiver() {
  const root = new THREE.Group(), body = new THREE.Group(); body.position.y = HIP; root.add(body);
  const skin = lam({ color: 0xf0c3a0 }), navy = lam({ color: 0x24375e }), red = lam({ color: 0xc7372f }), dark = lam({ color: 0x1d2026 }),
    glass = lam({ color: 0x2a4f66, emissive: 0x1a3c55, emissiveIntensity: 0.2 }), yellow = lam({ color: 0xf0c330 }), finM = lam({ color: 0x2f6fb0 });
  // marinière : rayures en couleurs de sommets
  const striped = lam({ vertexColors: true });
  const stripes = (geo, y0, y1, n) => {
    const g = geo.toNonIndexed(), P = g.attributes.position, c = new Float32Array(P.count * 3), w = C('#f6f3ec'), b = C('#2b4c8c');
    for (let i = 0; i < P.count; i += 3) { const t = ((P.getY(i) + P.getY(i + 1) + P.getY(i + 2)) / 3 - y0) / (y1 - y0); const k = Math.floor(t * n + 1e-6) % 2 === 0 ? w : b; for (let j = 0; j < 3; j++) c.set([k.r, k.g, k.b], (i + j) * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
  };
  // révolution d'un profil [rayon, y] (buste, short, mollets), aplati d'avant en arrière
  const lathe = (pts, seg = 16, sz = 1, step = 0) => {
    if (step) { const o = [pts[0]]; for (let i = 1; i < pts.length; i++) { const [r0, y0] = pts[i - 1], [r1, y1] = pts[i], n = Math.max(1, Math.ceil(Math.abs(y1 - y0) / step)); for (let k = 1; k <= n; k++) o.push([r0 + (r1 - r0) * k / n, y0 + (y1 - y0) * k / n]); } pts = o; }
    if (pts[pts.length - 1][1] < pts[0][1]) pts = pts.slice().reverse();   // profil de bas en haut, sinon faces et normales à l'envers
    const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg); g.scale(1, 1, sz); return g; };
  const add = (geo, m, x, y, z, parent) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.castShadow = true; me.receiveShadow = true; parent.add(me); return me; };
  // buste, tête
  const torso = new THREE.Group(); body.add(torso);
  // buste : hanches, taille un peu marquée, poitrine plus large, épaules arrondies jusqu'à l'encolure
  // (rangées du profil calées sur les bords des rayures pour qu'elles restent nettes)
  const bustP = [[0.158, -0.01], [0.16, 0.05], [0.15, 0.14], [0.163, 0.25], [0.175, 0.34], [0.172, 0.4], [0.155, 0.46], [0.115, 0.51], [0.07, 0.535]];
  const rAt = y => { for (let i = 1; i < bustP.length; i++) if (y <= bustP[i][1]) { const [r0, y0] = bustP[i - 1], [r1, y1] = bustP[i]; return r0 + (r1 - r0) * (y - y0) / (y1 - y0); } return bustP[bustP.length - 1][0]; };
  const ys = new Set(); for (let y = -0.01; y < 0.535; y += 0.0122) ys.add(+y.toFixed(4)); for (let k = 0; k <= 11; k++) ys.add(+(k * 0.44 / 9).toFixed(4)); ys.add(0.535);
  const bust = lathe([[0.001, -0.01], ...[...ys].filter(y => y >= -0.01 && y <= 0.535).sort((a, b) => a - b).map(y => [rAt(y), y]), [0.001, 0.54]], 22, 0.8);
  add(stripes(bust, 0, 0.44, 9), striped, 0, 0, 0, torso);
  add(lathe([[0.072, 0.47], [0.082, 0.535], [0.07, 0.548]], 14, 0.85), lam({ color: 0xf6f3ec }), 0, 0, 0, torso);   // col bateau
  add(new THREE.CylinderGeometry(0.05, 0.056, 0.1, 10).translate(0, 0.57, 0), skin, 0, 0, 0, torso);   // cou
  // short : ceinture, fesses, ouvertures de jambes évasées (sur les hanches, voir plus bas)
  add(lathe([[0.001, -0.12], [0.15, -0.12], [0.172, -0.08], [0.172, 0.0], [0.163, 0.05], [0.001, 0.05]], 18, 0.85), navy, 0, 0, 0, torso);
  add(new THREE.TorusGeometry(0.158, 0.012, 4, 22).rotateX(Math.PI / 2).scale(1, 1, 0.85), lam({ color: 0xd9c49a }), 0, 0.045, 0, torso);   // cordelette
  const head = new THREE.Group(); head.position.set(0, 0.6, 0); torso.add(head);
  add(new THREE.SphereGeometry(0.17, 16, 12), skin, 0, 0.02, 0, head);
  add(new THREE.SphereGeometry(0.18, 16, 10, 0, TAU, 0, Math.PI * 0.55), red, 0, 0.04, 0.01, head);
  add(new THREE.TorusGeometry(0.17, 0.035, 6, 18).rotateX(Math.PI / 2), red, 0, 0.05, 0.01, head);
  const eyes = [];
  for (const s of [-1, 1]) { eyes.push(add(new THREE.SphereGeometry(0.022, 8, 6), dark, s * 0.065, 0.0, -0.155, head)); add(new THREE.SphereGeometry(0.025, 8, 6), lam({ color: 0xe9988a }), s * 0.1, -0.05, -0.135, head).scale.set(1.3, 0.6, 0.5); }
  add(new THREE.SphereGeometry(0.028, 8, 6).scale(0.9, 1, 1.1), skin, 0, -0.025, -0.168, head);
  for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.036, 8, 6).scale(0.45, 1, 0.8), skin, s * 0.166, -0.01, 0.01, head);   // oreilles
  add(new THREE.SphereGeometry(0.176, 24, 8, Math.PI * 0.12, Math.PI * 0.76, Math.PI * 0.42, Math.PI * 0.2), lam({ color: 0x5a3b26 }), 0, 0.03, 0.03, head);   // cheveux sur la nuque
  add(new THREE.SphereGeometry(0.035, 8, 6), red, 0, 0.2, 0.01, head);   // pompon du bonnet
  // équipement d'apnée
  const gear = new THREE.Group(); head.add(gear);
  add(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 16).rotateX(Math.PI / 2).scale(1.35, 0.85, 1), glass, 0, 0.01, -0.16, gear);
  add(new THREE.TorusGeometry(0.175, 0.014, 4, 20).rotateX(Math.PI / 2).rotateZ(0.2), dark, 0, 0.02, 0, gear);
  const snork = new THREE.Group(); snork.position.set(0.15, 0, -0.05); gear.add(snork);
  add(new THREE.CylinderGeometry(0.018, 0.018, 0.38, 6).translate(0, 0.17, 0), yellow, 0, 0, 0, snork);
  // embout : le tube descend, se recourbe vers l'avant, puis rentre vers la bouche
  add(new THREE.TorusGeometry(0.05, 0.018, 4, 8, Math.PI / 2).rotateX(Math.PI).rotateY(-Math.PI / 2), yellow, 0, 0, -0.05, snork);
  add(new THREE.CylinderGeometry(0.016, 0.016, 0.11, 6).rotateZ(Math.PI / 2), yellow, -0.055, -0.05, -0.1, snork);
  // bras
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * 0.2, 0.4, 0); torso.add(sh);
    add(stripes(new THREE.CapsuleGeometry(0.058, 0.13, 3, 10, 12).translate(0, -0.095, 0), -0.2, 0.0, 3), striped, 0, 0, 0, sh);
    const el = new THREE.Group(); el.position.y = -0.21; sh.add(el);
    add(lathe([[0.001, 0.035], [0.03, 0.03], [0.044, 0.005], [0.046, -0.04], [0.036, -0.15], [0.031, -0.19], [0.022, -0.215], [0.001, -0.22]], 12), skin, 0, 0, 0, el);   // avant-bras
    add(new THREE.SphereGeometry(0.041, 12, 10), skin, 0, 0, 0, el);   // coude (rotule cachée sous la manche)
    add(new THREE.SphereGeometry(0.042, 12, 10).scale(0.78, 1.2, 0.98), skin, 0, -0.212, -0.004, el);   // main
    add(new THREE.SphereGeometry(0.018, 6, 5).scale(1, 1.4, 1), skin, s * -0.022, -0.19, -0.03, el);    // pouce
    arms.push({ sh, el, s });
  }
  // jambes et palmes
  const legs = [];
  for (const s of [-1, 1]) {
    const hp = new THREE.Group(); hp.position.set(s * 0.085, -0.04, 0); body.add(hp);
    add(lathe([[0.001, 0.02], [0.07, 0.0], [0.068, -0.12], [0.056, -0.24], [0.054, -0.27], [0.03, -0.31], [0.001, -0.315]], 14), skin, 0, 0, 0, hp);   // cuisse
    add(lathe([[0.078, 0.06], [0.082, -0.02], [0.084, -0.09], [0.072, -0.09]], 14).translate(s * 0.008, 0, 0), navy, 0, 0, 0, hp);   // jambe du short
    const kn = new THREE.Group(); kn.position.y = -0.27; hp.add(kn);
    add(lathe([[0.001, 0.045], [0.03, 0.04], [0.054, 0.0], [0.058, -0.07], [0.042, -0.18], [0.034, -0.23], [0.001, -0.24]], 14), skin, 0, 0, 0, kn);   // mollet
    add(new THREE.SphereGeometry(0.051, 14, 10), skin, 0, 0, 0, kn);   // rotule
    const ft = new THREE.Group(); ft.position.y = -0.24; kn.add(ft);
    // espadrille : semelle de corde, toile bleue arrondie sur le dessus
    add(new THREE.CylinderGeometry(0.048, 0.05, 0.026, 14).scale(1, 1, 2.05), lam({ color: 0xd9c49a }), 0, -0.038, -0.038, ft);
    add(new THREE.SphereGeometry(0.049, 12, 8, 0, TAU, 0, Math.PI / 2).scale(0.98, 0.78, 2), lam({ color: 0x2b4c8c }), 0, -0.026, -0.04, ft);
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
  function animate(mode, dt, t, v, kick = 0, gnd = null) {
    const L = (a, b, k) => a + (b - a) * Math.min(1, dt * k);
    let bodyPitch = 0, headX = 0, hipX = [0, 0], knee = [0, 0], armX = [0, 0], armZ = [0.12, 0.12], elb = [0.08, 0.08], footX = [0, 0], bob = 0, twist = 0, roll = 0;
    if (mode === 'walk') {
      // cycle de marche : la jambe d'appui reste tendue, celle qui avance plie le genou à mi-course, le pied
      // déroule (talon puis pointe) ; bras opposés aux jambes, coudes pliés vers l'avant ; épaules qui
      // contre-tournent les hanches, léger roulis d'un pied sur l'autre ; plus penché et plus ample en courant
      st.walkPh += dt * (3 + v * 6.5);
      const ph = st.walkPh, a = Math.min(1, v * 1.6), run = clamp((v - 0.55) / 0.4);
      const A = (0.42 + run * 0.2) * a;
      for (let i = 0; i < 2; i++) {
        const p = ph + i * Math.PI, sw = Math.cos(p);   // sw > 0 : la jambe passe vers l'avant
        hipX[i] = Math.sin(p) * A;
        knee[i] = -(Math.pow(Math.max(0, sw), 1.4) * (0.85 + run * 0.6) + 0.08) * a;
        footX[i] = clamp(-(hipX[i] + knee[i]) * 0.7 + Math.max(0, sw) * 0.25 * a - Math.max(0, -Math.sin(p)) * Math.max(0, -sw) * 0.5 * a, -0.9, 0.6);
        armX[i] = -Math.sin(p) * (0.38 + run * 0.35) * a;
        elb[i] = 0.18 + run * 0.9 * a + Math.max(0, armX[i]) * 0.5;
      }
      armZ = [0.1, 0.1];
      bob = Math.abs(Math.cos(ph)) * (0.03 + run * 0.03) * a;
      bodyPitch = -(0.05 + run * 0.16) * a;
      twist = Math.sin(ph) * 0.12 * a; roll = Math.cos(ph) * 0.035 * a;
      headX = Math.sin(t * 0.8) * 0.03 + run * 0.1 * a;
      // en l'air (saut) : genoux repliés, bras qui montent pour l'élan
      const air = st.air || 0;
      if (air > 0) for (let i = 0; i < 2; i++) {
        hipX[i] = lerp(hipX[i], -0.55 + i * 0.25, air); knee[i] = lerp(knee[i], -1.0 + i * 0.3, air); footX[i] = lerp(footX[i], 0.35, air);
        armX[i] = lerp(armX[i], -0.9, air); armZ[i] = lerp(armZ[i], 0.45, air); elb[i] = lerp(elb[i], 0.5, air);
      }
    } else if (mode === 'surface') {
      st.kickPh += dt * (2 + v * 5);
      const s = Math.sin(st.kickPh);
      bodyPitch = -1.45; headX = 0.9 * (1 - v * 0.6) - 0.1;   // le visage dans l'eau quand on avance, la tête relevée à l'arrêt
      hipX = [s * 0.35 * (0.3 + v), -s * 0.35 * (0.3 + v)]; knee = [-0.15, -0.15];
      armX = [-0.1, -0.1]; armZ = [0.07, 0.07]; elb = [0, 0];   // bras le long du corps, comme en apnée (on nage aux palmes)
      if (v < 0.15) { armX = [0.65 + Math.sin(t * 0.9) * 0.1, 0.65 + Math.sin(t * 0.9 + 1.3) * 0.1]; armZ = [1.15 + Math.sin(t * 0.7) * 0.1, 1.15 + Math.sin(t * 0.7 + 2) * 0.1]; elb = [0.75, 0.75]; hipX = [0.3 + Math.sin(t) * 0.15, 0.3 - Math.sin(t) * 0.15]; knee = [-0.6, -0.6]; bodyPitch = -0.55; }
      footX = [-0.9, -0.9];
    } else if (mode === 'dive') {
      st.kickPh += dt * (1.2 + kick * 3.2);
      const s = Math.sin(st.kickPh), amp = 0.12 + kick * 0.42;
      bodyPitch = -Math.PI / 2; headX = 0.1;
      hipX = [s * amp, -s * amp]; knee = [-Math.max(0, s) * amp * 0.5, -Math.max(0, -s) * amp * 0.5];
      armX = [-0.1, -0.1]; armZ = [0.06, 0.06]; elb = [0, 0]; footX = [-1.25, -1.25];
    } else if (mode === 'sit') {
      bodyPitch = 0.1; hipX = [1.45, 1.3]; knee = [-1.4, -1.3]; armX = [-0.6, -0.2]; armZ = [0.2, 0.3]; elb = [0.6, 0.3]; headX = 0.05;
    }
    body.rotation.x = L(body.rotation.x, bodyPitch, 8); st.by = L(st.by ?? HIP, (mode === 'dive' || mode === 'surface') ? 0 : HIP + bob, 10); body.position.y = st.by;
    head.rotation.x = L(head.rotation.x, headX, 6);
    torso.rotation.y = L(torso.rotation.y, twist, 10); head.rotation.y = L(head.rotation.y, -twist * 0.8, 10); body.rotation.z = L(body.rotation.z, roll, 8);
    legs.forEach((l, i) => {
      l.bh = L(l.bh ?? 0, hipX[i], 14); l.bk = L(l.bk ?? 0, knee[i], 14); l.bf = L(l.bf ?? 0, footX[i], 8);
      l.hp.rotation.x = l.bh; l.kn.rotation.x = l.bk; l.ft.rotation.x = l.bf;
    });
    // pieds posés sur le relief : on mesure le sol sous chaque pied ; le bassin descend vers le pied le plus bas,
    // l'autre jambe se raccourcit en pliant le genou (la ligne hanche-cheville garde sa direction), semelle à plat sur la pente
    const ik = mode === 'walk' && gnd;
    if (ik) root.updateMatrixWorld(true);
    const gy = [0, 0], sl = [0, 0];
    legs.forEach((l, i) => {
      if (!ik) return;
      l.ft.getWorldPosition(_ikV); const g = gnd(_ikV.x, _ikV.z);
      gy[i] = clamp(g - root.position.y, -0.25, 0.25);
      const fx = -Math.sin(root.rotation.y), fz = -Math.cos(root.rotation.y);   // vers l'avant du perso
      sl[i] = Math.atan2(gnd(_ikV.x + fx * 0.15, _ikV.z + fz * 0.15) - gnd(_ikV.x - fx * 0.15, _ikV.z - fz * 0.15), 0.3);
    });
    st.drop = L(st.drop ?? 0, ik ? Math.min(gy[0], gy[1], 0) : 0, 12);
    body.position.y += st.drop;
    legs.forEach((l, i) => {
      l.ik = L(l.ik ?? 0, ik ? Math.max(0, gy[i] - st.drop) : 0, 14);
      l.sl = L(l.sl ?? 0, ik ? clamp(sl[i], -0.6, 0.6) : 0, 10);
      if (l.ik < 0.002 && Math.abs(l.sl) < 0.002) return;
      const a = 0.27, b = 0.29, k0 = -l.bk;
      const d0 = Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(k0)), d1 = Math.max(0.3, d0 - l.ik);
      const k1 = Math.acos(clamp((d1 * d1 - a * a - b * b) / (2 * a * b), -1, 1));
      const al = k => Math.atan2(b * Math.sin(k), a + b * Math.cos(k));
      const dh = al(k1) - al(k0), dk = -(k1 - k0);
      l.hp.rotation.x = l.bh + dh; l.kn.rotation.x = l.bk + dk;
      l.ft.rotation.x = l.bf - dh - dk + l.sl;
    });
    if (mode === 'dive' || mode === 'surface') legs.forEach((l, i) => bendBlade(l, Math.cos(st.kickPh) * (i ? -1 : 1) * (0.25 + kick * 0.9)));
    arms.forEach((a, i) => { a.sh.rotation.x = L(a.sh.rotation.x, armX[i], 10); a.sh.rotation.z = L(a.sh.rotation.z, armZ[i] * a.s, 10); a.el.rotation.x = L(a.el.rotation.x, elb[i], 10); });
    // clignement
    st.blink -= dt; const closed = st.blink < 0.12; if (st.blink < 0) st.blink = R(2, 5); eyes.forEach(e => e.scale.y = closed && !st.gear ? 0.2 : 1);
  }
  return { root, body, head, legs, setGear, animate, st };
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
// voile : laizes cousues, lattes, bande de renfort, deux bandes de couleur près de la bordure, un emblème (soleil sur la vague)
const sailTex = canvasTex(256, 512, (g, w, h) => {
  g.fillStyle = '#f6efe0'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(120,110,90,.28)'; g.lineWidth = 2; for (let y = 22; y < h; y += 34) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + 6); g.stroke(); }   // laizes
  g.fillStyle = '#2f6fb0'; g.fillRect(0, h - 62, w, 24); g.fillStyle = '#d2513a'; g.fillRect(0, h - 34, w, 14);              // bandes (près de la bôme)
  g.fillStyle = 'rgba(80,70,55,.55)'; for (const v of [0.22, 0.42, 0.62, 0.8]) g.fillRect(w * 0.35, h * (1 - v), w * 0.65, 5);   // lattes (côté chute)
  g.fillStyle = 'rgba(230,220,200,1)'; g.fillRect(0, 0, 10, h);                                                              // gaine de mât
  const cx = w * 0.42, cy = h * 0.42; g.fillStyle = '#f0b43a'; g.beginPath(); g.arc(cx, cy, 30, Math.PI, 0); g.fill();       // emblème
  g.strokeStyle = '#2f6fb0'; g.lineWidth = 9; g.beginPath(); g.moveTo(cx - 44, cy + 10); g.quadraticCurveTo(cx - 22, cy - 6, cx, cy + 10); g.quadraticCurveTo(cx + 22, cy + 26, cx + 44, cy + 10); g.stroke();
});
const sailMat = lam({ map: sailTex, side: THREE.DoubleSide }, { caus: false });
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
  const hull = new THREE.Mesh(hullGeo(D.L, D.B, 0.42, '#1f4a78', '#f4f1ea', '#b8463a', 0.32), lam({ vertexColors: true, side: THREE.DoubleSide }, { vary: 0.05 }));   // coque bleu marine, liston blanc, carène rouge
  hull.castShadow = hull.receiveShadow = true; boatG.add(hull);
  const add = (geo, color, x, y, z, parent = boatG) => { const m = new THREE.Mesh(geo, lam({ color })); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  // pont en lattes de teck (joints sombres), cockpit creux bordé d'une hiloire vernie, sangles de rappel, listons
  for (let i = -3; i <= 3; i++) add(new THREE.BoxGeometry(0.012, 0.01, D.L * (0.78 - Math.abs(i) * 0.06)), 0x4a3424, i * 0.1, D.deck - 0.005, -0.15);
  add(new THREE.BoxGeometry(0.82, 0.06, 1.15), 0xe8e2d4, 0, D.deck - 0.14, 0.75);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.05, 0.1, 1.2), 0xa8784a, s * 0.43, D.deck + 0.02, 0.75);
  add(new THREE.BoxGeometry(0.9, 0.1, 0.05), 0xa8784a, 0, D.deck + 0.02, 0.15);
  for (const s of [-0.18, 0.18]) add(new THREE.BoxGeometry(0.05, 0.015, 0.95), 0x2a3440, s, D.deck - 0.1, 0.8);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.06, 0.05, D.L * 0.82), 0x9a7650, s * (D.B / 2 - 0.04), D.deck + 0.03, 0.1);
  // ferrures : anneau d'étrave, rail d'écoute, poulies ; nom au tableau arrière
  add(new THREE.TorusGeometry(0.04, 0.012, 5, 10), 0xc8ccd0, 0, D.deck + 0.02, -D.L / 2 + 0.12);
  add(new THREE.BoxGeometry(0.9, 0.03, 0.05), 0xb8bcc2, 0, D.deck + 0.03, D.L / 2 - 0.22);
  add(new THREE.SphereGeometry(0.035, 8, 6), 0x2a2a2a, 0, D.deck + 0.07, D.L / 2 - 0.22);
  { const nm = textMesh('ESCALE', 0.7, 0.14, '#f4f1ea', '#1f4a78'); nm.position.set(0, D.deck - 0.12, D.L / 2 + 0.005); boatG.add(nm); }
  // dérive et safran
  add(new THREE.BoxGeometry(0.04, 0.85, 0.32), 0xf0ece4, 0, -0.42, -0.2);
  const rud = add(new THREE.BoxGeometry(0.04, 0.6, 0.26).translate(0, -0.2, 0.08), 0xf0ece4, 0, 0, D.L / 2 + 0.02);
  tillerG = new THREE.Group(); tillerG.position.set(0, D.deck + 0.1, D.L / 2); boatG.add(tillerG);
  add(new THREE.BoxGeometry(0.04, 0.04, 0.85).translate(0, 0, -0.42), 0x8a5f3c, 0, 0, 0, tillerG);
  add(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 4).rotateZ(Math.PI / 2).translate(0.3, 0, -0.8), 0x2a2a2a, 0, 0, 0, tillerG);   // stick
  tillerG.userData.rud = rud;
  // mât et bôme
  add(new THREE.CylinderGeometry(0.03, 0.04, 4.9, 8).translate(0, 2.45, 0), 0xd9dde2, 0, D.deck - 0.05, D.mastZ);
  add(new THREE.BoxGeometry(0.5, 0.02, 0.03), 0xd9dde2, 0, D.deck + 3.2, D.mastZ);   // barres de flèche
  add(new THREE.CylinderGeometry(0.05, 0.06, 0.08, 8), 0x3a3d42, 0, D.deck + 0.02, D.mastZ);   // pied de mât
  boomG = new THREE.Group(); boomG.position.set(0, D.deck + D.boomY - 0.3, D.mastZ); boatG.add(boomG);
  add(new THREE.CylinderGeometry(0.03, 0.03, D.foot + 0.1, 6).rotateX(Math.PI / 2).translate(0, 0, (D.foot + 0.1) / 2), 0xd9dde2, 0, 0, 0, boomG);
  // la voile (lattée, un panneau de couleur) et sa version affalée, roulée sur la bôme
  sailMesh = new THREE.Mesh(sailGeo(D.foot, D.luff), sailMat); sailMesh.castShadow = true; sailMesh.position.set(0, 0.04, 0); sailMesh.rotation.y = Math.PI; boomG.add(sailMesh);
  furl = add(new THREE.CylinderGeometry(0.07, 0.05, D.foot * 0.9, 8).rotateX(Math.PI / 2).translate(0, 0.08, D.foot * 0.47), 0xf2ead8, 0, 0, 0, boomG);
  const rope = (a, b) => { const d = b.clone().sub(a), m = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, d.length(), 3).translate(0, d.length() / 2, 0), lam({ color: 0x9aa0a6 }, { caus: false }));
    m.position.copy(a); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); boatG.add(m); };
  rope(V(0, D.deck + 0.05, -D.L / 2 + 0.2), V(0, D.deck + 4.3, D.mastZ));
  for (const s of [-1, 1]) { rope(V(s * (D.B / 2 - 0.08), D.deck + 0.04, D.mastZ + 0.25), V(s * 0.25, D.deck + 3.2, D.mastZ)); rope(V(s * 0.25, D.deck + 3.2, D.mastZ), V(0, D.deck + 4.3, D.mastZ)); }   // haubans
  { const v = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.8, 3), lam({ color: 0x3a3d42 }, { caus: false })); v.position.set(0, -0.3, 0.28); v.rotation.x = 0.85; boomG.add(v); }   // hale-bas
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
// ancre à jas (type amirauté) : verge, organeau, jas perpendiculaire aux bras, bras courbes et pattes,
// rouille et concrétions. Origine au milieu de la verge, verge selon y. (épave + page des assets)
function makeAnchor() {
  const an = new THREE.Group(), am = lam({ color: 0x5a4a40 }, { vary: 0.35 }), rust = lam({ color: 0x8a4a2a }, { vary: 0.3 });
  const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); an.add(o); return o; };
  add(new THREE.CylinderGeometry(0.07, 0.09, 1.9, 7), am, 0, 0, 0);                                                     // verge
  add(new THREE.TorusGeometry(0.16, 0.035, 5, 12), rust, 0, 1.08, 0, 0, Math.PI / 2, 0);                              // organeau
  add(new THREE.CylinderGeometry(0.045, 0.06, 1.5, 6), am, 0, 0.82, 0, Math.PI / 2, 0, 0);                             // jas
  for (const e of [-1, 1]) add(new THREE.SphereGeometry(0.07, 6, 5), am, 0, 0.82, e * 0.75);
  add(new THREE.TorusGeometry(0.62, 0.075, 6, 14, Math.PI * 0.8).rotateZ(Math.PI + Math.PI * 0.1), am, 0, -0.32, 0);  // bras
  for (const e of [-1, 1]) { const a = Math.PI + (e < 0 ? 0.1 : 0.9) * Math.PI, fx = Math.cos(a) * 0.62, fy = -0.32 + Math.sin(a) * 0.62;
    const f = add(new THREE.ConeGeometry(0.2, 0.42, 3), rust, fx + e * 0.04, fy + 0.18, 0, 0, 0, -e * 0.5); f.scale.z = 0.35; }   // pattes
  for (let k = 0; k < 6; k++) add(jitter(new THREE.IcosahedronGeometry(0.05 + (k % 3) * 0.02, 0), 0.02, k), lam({ color: C(['#e8e2d4', '#c8643a', '#d8b040'][k % 3]) }), ((k * 37) % 10 - 5) * 0.01, -0.8 + k * 0.3, 0.07);   // concrétions
  an.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  // posée : bras à plat sur le fond, jas dressé (un quart de tour autour de la verge)
  const w = new THREE.Group(); an.rotation.y = Math.PI / 2; w.add(an); return w;
}
// ── épave d'un chalutier en bois, cassée en deux, couchée sur le sable
//  Partie avant : coque entière, pont troué, timonerie effondrée. À la cassure : membrures et quille à nu,
//  quelques bordages. Le tableau arrière avec son gouvernail a roulé plus loin. Autour : mât couché, filet,
//  caisses, bidon, ancre et chaîne. Le tout colonisé : algues, éponges, gorgones, concrétions.
function buildWreck() {
  const s = SITE.wreck, g = new THREE.Group();
  const wood = c => lam({ color: c }, { vary: 0.25 }), dark = wood(0x3a2e24), mid = wood(0x5c4634), pale = wood(0x7a6650);
  const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0, par = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); par.add(o); return o; };
  const L = 8.5, B = 3.0, D = 1.5, SH = 0.6;
  // coque avant (étrave en −z, cassure en +z)
  add(hullGeo(L, B, D, '#6a5644', '#3f5560', '#4a3a2c', SH), lam({ vertexColors: true, side: THREE.DoubleSide }, { vary: 0.3 }), 0, 0, 0);
  // pont : bordages avec des trous
  for (let i = 0; i < 16; i++) { if ([3, 4, 9, 13].includes(i) || rnd() < 0.15) continue; const z = -L / 2 + 1.2 + i * 0.45, w = B * (z < -1.5 ? 0.55 + (z + L / 2) * 0.12 : 0.95); add(new THREE.BoxGeometry(w, 0.06, 0.4), i % 2 ? mid : pale, R(-0.05, 0.05), SH + 0.02, z, 0, R(-0.04, 0.04), R(-0.03, 0.03)); }
  for (const [z, w] of [[-L / 2 + 2.6, 0.8], [-L / 2 + 5.4, 0.6]]) add(new THREE.BoxGeometry(w, 0.02, 0.5), wood(0x120e0b), 0.2, SH + 0.01, z);   // trous sombres
  // plat-bord et chandeliers cassés
  for (const sx of [-1, 1]) { add(new THREE.BoxGeometry(0.1, 0.12, L * 0.8), dark, sx * B * 0.47, SH + 0.12, 0.3); for (let k = 0; k < 6; k++) if (rnd() < 0.7) add(new THREE.CylinderGeometry(0.03, 0.03, R(0.2, 0.5), 5), dark, sx * B * 0.47, SH + 0.3, -2 + k * 1.1, R(-0.4, 0.4), 0, R(-0.4, 0.4)); }
  // timonerie effondrée : trois murs, toit glissé, fenêtres vides
  { const t = new THREE.Group(); t.position.set(0, SH + 0.05, 1.8); t.rotation.set(0, 0, -0.12); g.add(t);
    const wm = lam({ color: 0xb8ab90 }, { vary: 0.3 });
    add(new THREE.BoxGeometry(1.8, 1.3, 0.08), wm, 0, 0.65, -0.8, 0, 0, 0, t);
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.08, sx < 0 ? 1.3 : 0.8, 1.6), wm, sx * 0.9, sx < 0 ? 0.65 : 0.4, 0, 0, 0, sx > 0 ? 0.15 : 0, t);
    for (const x of [-0.45, 0.45]) add(new THREE.BoxGeometry(0.5, 0.4, 0.1), wood(0x101418), x, 0.9, -0.82, 0, 0, 0, t);   // fenêtres
    add(new THREE.BoxGeometry(2.0, 0.08, 1.8), pale, 0.5, 1.15, 0.3, 0.25, 0, -0.35, t);   // toit glissé
    add(new THREE.TorusGeometry(0.28, 0.04, 5, 14), dark, -0.2, 0.75, -0.6, 0.3, 0, 0, t);   // barre à roue
    for (let k = 0; k < 6; k++) add(new THREE.BoxGeometry(0.03, 0.03, 0.55), dark, -0.2, 0.75, -0.6, 0.3, 0, k / 6 * Math.PI, t); }
  // à la cassure : quille, membrures (demi-cercles), quelques bordages qui pendent
  const z0 = L / 2;
  add(new THREE.BoxGeometry(0.22, 0.25, 3.6), dark, 0, -D * 0.9, z0 + 1.6, 0.08, 0, 0);
  for (let k = 0; k < 6; k++) { if (k === 4) continue; const z = z0 + 0.15 + k * 0.55, r = B / 2 * (1 - k * 0.04), h = 1 - (k > 2 ? (k - 2) * 0.18 : 0);
    const rib = add(new THREE.TorusGeometry(r, 0.07, 4, 12, Math.PI * h), mid, 0, SH - 0.1 - k * 0.05, z, 0, 0, Math.PI + (1 - h) * Math.PI / 2); rib.scale.y = (D + SH) / r * 0.85; }
  for (const [sx, a, len] of [[-1, 0.5, 2.2], [-1, 1.0, 1.6], [1, 0.7, 1.9]]) add(new THREE.BoxGeometry(0.06, 0.28, len), pale, sx * Math.cos(a) * B * 0.5, SH - Math.sin(a) * (D + SH) * 0.85, z0 + len / 2 - 0.1, R(-0.2, 0.1), 0, sx * a);
  g.position.set(s.x, s.y + 0.55, s.z); g.rotation.set(0.04, R(0, TAU), 0.38, 'YXZ');
  g.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } }); scene.add(g);
  g.updateMatrixWorld();
  for (let z = -3.5; z <= 3.5; z += 1.4) { const p = g.localToWorld(V(0, -0.3, z)); addSph({ x: p.x, y: p.y, z: p.z, r: 1.4 }); }
  // concrétions sur la coque : éponges, gorgones, algues (posées sur le dessus du flanc, en coordonnées locales)
  const enc = (x, y, z, k) => {
    if (k === 0) { const c = C(pick(CORAL_MED.eponge)); add(jitter(new THREE.IcosahedronGeometry(R(0.12, 0.25), 1), 0.04, rnd() * 9), lam({ color: c }), x, y, z); }
    else if (k === 1) { const f = add(new THREE.CircleGeometry(R(0.25, 0.45), 7, 0, Math.PI), lam({ color: C(pick(CORAL_MED.gorgone)), side: THREE.DoubleSide }), x, y, z, 0, R(0, TAU), 0); f.scale.y = 1.3; }
    else { for (let q = 0; q < 4; q++) add(new THREE.ConeGeometry(0.04, R(0.25, 0.55), 4), lam({ color: C(pick(['#4f7a3a', '#6a8a3a', '#3f6a4a'])) }), x + R(-0.15, 0.15), y + 0.15, z + R(-0.15, 0.15), R(-0.3, 0.3), 0, R(-0.3, 0.3)); }
  };
  for (let n = 0; n < 46; n++) { const z = R(-L / 2 + 0.8, L / 2 + 0.4), on = rnd(); if (on < 0.55) enc(R(-B * 0.45, B * 0.45), SH + 0.06, z, RI(0, 2)); else enc(-B * 0.48, SH * R(-0.6, 0.9), z, RI(0, 2)); }
  // le tableau arrière, avec gouvernail, a roulé à quelques mètres
  const st = new THREE.Group(), sp = g.localToWorld(V(-1.5, 0, L / 2 + 4.6)); st.position.set(sp.x, terrainH(sp.x, sp.z) + 0.45, sp.z); st.rotation.set(0.3, g.rotation.y + 0.6, 1.1); scene.add(st);
  add(new THREE.CylinderGeometry(1.2, 1.2, 0.12, 12, 1, false, Math.PI / 2, Math.PI).rotateX(Math.PI / 2), mid, 0, 0, 0, 0, 0, 0, st);
  add(new THREE.BoxGeometry(0.1, 1.6, 0.7), dark, 0, -0.7, 0.25, 0, 0, 0, st);   // gouvernail
  // mât couché avec ses haubans, filet de pêche drapé sur le sable
  const mp = g.localToWorld(V(3.2, 0, -0.6)), mh = terrainH(mp.x, mp.z);
  const mast = add(new THREE.CylinderGeometry(0.1, 0.13, 7, 7), mid, mp.x, mh + 0.15, mp.z, Math.PI / 2, g.rotation.y + 0.5, 0, scene);
  const net = new THREE.PlaneGeometry(4, 3, 8, 6), np = net.attributes.position; for (let i = 0; i < np.count; i++) np.setZ(i, Math.sin(np.getX(i) * 2.1) * 0.15 + Math.cos(np.getY(i) * 2.7) * 0.12);
  net.computeVertexNormals();
  const ntx = canvasTex(64, 64, (c, w, h) => { c.clearRect(0, 0, w, h); c.strokeStyle = '#4a5a52'; c.lineWidth = 2; for (let k = -64; k < 128; k += 10) { c.beginPath(); c.moveTo(k, 0); c.lineTo(k + 64, 64); c.stroke(); c.beginPath(); c.moveTo(k, 64); c.lineTo(k + 64, 0); c.stroke(); } });
  ntx.wrapS = ntx.wrapT = THREE.RepeatWrapping; ntx.repeat.set(4, 3);
  const np2 = g.localToWorld(V(2.8, 0, 2.5)); add(net, lam({ map: ntx, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }), np2.x, terrainH(np2.x, np2.z) + 0.25, np2.z, -Math.PI / 2 + 0.15, 0, R(0, TAU), scene);
  // flotteurs du filet, caisses, bidon
  for (let k = 0; k < 5; k++) { const p = g.localToWorld(V(R(1.5, 4.2), 0, R(1, 4))); add(new THREE.SphereGeometry(0.13, 8, 6), lam({ color: k % 2 ? 0xc8643a : 0xd8b040 }), p.x, terrainH(p.x, p.z) + 0.12, p.z, 0, 0, 0, scene); }
  for (let k = 0; k < 3; k++) { const p = g.localToWorld(V(R(-4, -2), 0, R(-2, 3))); add(new THREE.BoxGeometry(0.6, 0.35, 0.45), pale, p.x, terrainH(p.x, p.z) + 0.12, p.z, R(-0.3, 0.3), R(0, TAU), R(-0.3, 0.3), scene); }
  { const p = g.localToWorld(V(-3, 0, -3)); add(new THREE.CylinderGeometry(0.3, 0.3, 0.85, 12), lam({ color: 0x6a4a3a }, { vary: 0.3 }), p.x, terrainH(p.x, p.z) + 0.3, p.z, Math.PI / 2, R(0, TAU), 0, scene); }
  // ancre à jas (type amirauté) : verge, organeau, jas perpendiculaire, bras courbes terminés par des pattes,
  // rouille et concrétions ; couchée sur un bras, une patte plantée dans le sable
  const ap = { x: s.x + 6, z: s.z + 2.5 }, am = lam({ color: 0x5a4a40 }, { vary: 0.35 }), an = makeAnchor();
  an.position.set(ap.x, terrainH(ap.x, ap.z) + 0.14, ap.z); an.rotation.set(Math.PI / 2, 0.7, 0.2); scene.add(an);
  const bow = g.localToWorld(V(0, SH, -L / 2 + 0.3));
  for (let k = 0; k < 22; k++) { const t = k / 21, x = lerp(bow.x, ap.x, t) + Math.sin(t * 9) * 0.3, z = lerp(bow.z, ap.z, t) + Math.cos(t * 7) * 0.3, y = Math.max(terrainH(x, z) + 0.05, lerp(bow.y, 0, Math.min(1, t * 3)) + terrainH(x, z) * Math.min(1, t * 3));
    add(new THREE.TorusGeometry(0.09, 0.025, 4, 8), am, x, y, z, k % 2 ? Math.PI / 2 : 0, t * 3, 0, scene); }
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
  if (ASSETS || typing(e)) return;
  if (sleepOn()) { if (e.code === 'Escape') closeSleep(); else if (e.code === 'Digit1' || e.code === 'Numpad1') sleepTo(7); else if (e.code === 'Digit2' || e.code === 'Numpad2') sleepTo(12); else if (e.code === 'Digit3' || e.code === 'Numpad3') sleepTo(19); return; }
  if (TITLE.on && !introOn()) { if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); startFromTitle(); } else if (e.code === 'KeyH') openIntro(); return; }
  if (introOn()) { if (e.code === 'Escape' || e.code === 'Enter' || e.code === 'KeyH' || e.code === 'Space') { e.preventDefault(); closeIntro(); } return; }
  if (setOn() && e.code === 'Escape') { closeSettings(); return; }
  if (e.code === 'KeyH' && !e.repeat) { closeSettings(); openIntro(); return; }
  keys.add(e.code); camKeys.add(e.key.toLowerCase());
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat) action();
  if (e.code === 'Space' && !e.repeat && P.mode === 'walk' && !DBG.free) P.jumpQ = true;   // saut à terre
  if (e.code === 'KeyR' && !e.repeat && P.mode === 'boat') action2();
  if (e.code === 'KeyM' && !e.repeat) toggleBigMap();
  if (e.code === 'Escape') closeBigMap();
  if (e.code === 'KeyL' && !e.repeat) toggleLog();
  if (e.code === 'Escape') closeLog();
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
  if (P.mode === 'boat') return BOAT.anchored ? 'Se mettre à l’eau' : nearJettyEnd(7) ? 'Accoster au ponton' : 'Mouiller';
  { const lh = lighthouseAction(); if (lh) return lh.label; }
  if (bedNear()) return 'Dormir';
  if ((P.mode === 'walk' && nearBoat(6.5) && deckAt(P.x, P.z) > -50) || ((P.mode === 'swim') && nearBoat(2.8))) return 'Monter à bord';
  return null;
}
function nearJettyEnd(r) { const j = SITE.jetty; return segDist(BOAT.x, BOAT.z, j.a.x, j.a.z, j.b.x, j.b.z) < r; }
function action() {
  const a = actionLabel(); if (!a) return;
  { const lh = lighthouseAction(); if (lh && lh.label === a) { lh.run(); return; } }
  if (a === 'Dormir') { openSleep(); return; }
  if (a === 'Monter à bord') boardBoat();
  else if (a === 'Accoster au ponton') leaveBoat(true);
  else if (a === 'Mouiller') dropAnchor();
  else if (a === 'Se mettre à l’eau') leaveBoat(false);
}
// second geste, à bord au mouillage : lever l'ancre et repartir (touche R ou bouton)
function action2Label() { return P.mode === 'boat' && BOAT.anchored ? 'Lever l’ancre' : null; }
function action2() { if (action2Label()) raiseAnchor(); }
function dropAnchor() {
  BOAT.anchored = true; BOAT.moored = false; BOAT.vx *= 0.2; BOAT.vz *= 0.2;
  const f = bFwd(); BOAT.anchorX = BOAT.x + f.x * 4; BOAT.anchorZ = BOAT.z + f.z * 4;
  splash(BOAT.anchorX, BOAT.anchorZ, 0.5);
  toast('Ancre mouillée · Entrée : se mettre à l’eau · R : lever l’ancre');
}
function raiseAnchor() {
  BOAT.anchored = false; BOAT.moored = false;
  toast('Ancre levée · ←→ barrer · ↑↓ régler l’écoute');
}
function boardBoat() {
  P.mode = 'boat'; boatG.add(diver.root); diver.setGear(false); BOAT.hike = 1;
  moveTo = null; camDistT = Math.max(camDistT, 26);
  if (BOAT.moored) { BOAT.anchored = false; BOAT.moored = false; toast('À la barre · ←→ barrer · ↑↓ régler l’écoute · C : écoute auto/main · Entrée : mouiller'); }
  else if (BOAT.anchored) toast('À bord, au mouillage · R : lever l’ancre · Entrée : se remettre à l’eau');   // on remonte depuis l'eau : le bateau reste ancré
  else toast('À la barre · ←→ barrer · ↑↓ régler l’écoute · C : écoute auto/main · Entrée : mouiller');
}
function leaveBoat(dock) {
  scene.add(diver.root); diver.root.rotation.set(0, 0, 0);
  if (!dock && !BOAT.anchored) dropAnchor();   // (téléportation en route : on mouille d'abord)
  BOAT.anchored = true; BOAT.moored = dock; BOAT.vx *= 0.2; BOAT.vz *= 0.2;
  if (dock) {
    // on monte sur le ponton, au plus près
    const j = SITE.jetty, dx = j.b.x - j.a.x, dz = j.b.z - j.a.z, L = Math.hypot(dx, dz), t = clamp(((BOAT.x - j.a.x) * dx + (BOAT.z - j.a.z) * dz) / (L * L), 0.05, 0.98);
    P.x = j.a.x + dx * t; P.z = j.a.z + dz * t; P.gY = P.y = deckAt(P.x, P.z); P.mode = 'walk';
    BOAT.anchorX = BOAT.x; BOAT.anchorZ = BOAT.z;
    toast('Amarré au ponton');
  } else {
    const r = bRight(); P.x = BOAT.x + r.x * 1.4; P.z = BOAT.z + r.z * 1.4; P.y = waterH(P.x, P.z) - 0.2; P.vx = r.x * 1.2; P.vz = r.z * 1.2; P.vy = 0;
    P.mode = 'swim'; P.yaw = BOAT.yaw; splash(P.x, P.z, 1.2);
    toast('À l’eau · Espace : canard pour plonger · Entrée près du bord : remonter à bord');
  }
}
function splash(x, z, k = 1) { for (let i = 0; i < 3; i++) setTimeout(() => spawnRing(x + R(-0.3, 0.3), z + R(-0.3, 0.3), 1.6 * k, 1.8), i * 120); spawnBubbles(x, seaLevel(x, z) - 0.4, z, 10 * k, 0.4); audio.splash(k); }
// ── itinéraire à pied (A* sur une grille de 0,5 m autour du trajet) : contourne rochers, arbres, murs, meubles
//  et marches trop hautes ; l'eau est praticable (on s'y met à nager). Renvoie des points de passage, ou null
//  si la ligne droite est libre ou s'il n'y a pas de chemin (on va alors tout droit, comme avant).
function walkPath(tx, tz) {
  const G = Math.hypot(tx - P.x, tz - P.z) < 25 ? 0.25 : 0.5, M = 6, x0 = Math.min(P.x, tx) - M, z0 = Math.min(P.z, tz) - M;   // plus fin sur les courts trajets (portes)
  const nx = Math.ceil((Math.abs(P.x - tx) + 2 * M) / G), nz = Math.ceil((Math.abs(P.z - tz) + 2 * M) / G);
  if (nx * nz > 90000) return null;
  const N = nx * nz, H = new Float32Array(N), B = new Uint8Array(N), D = new Uint8Array(N);   // B : 1 = bloqué, 2 = eau profonde ; D : ponton, escalier
  let yRef = P.gY;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * G, z = z0 + j * G, k = j * nx + i, g = groundAt(x, z, yRef + 1);
    H[k] = g; D[k] = onDeck(x, z, yRef) ? 1 : 0; if (g - seaLevel(x, z) < WADE) B[k] = 2; else if (collides(x, z, 0.3, g)) B[k] = 1;
  }
  const step = (a, b, L) => B[b] === 2 || (B[b] === 0 && H[b] - H[a] <= (D[a] || D[b] ? 0.42 * L / G : MAX_GRADE * L * 0.95) && H[a] - H[b] <= 1.2);
  // la ligne droite passe-t-elle ? (échantillons tous les 0,25 m)
  const free = (ax, az, bx, bz) => {
    const L = Math.hypot(bx - ax, bz - az); let pk = -1;
    for (let t = 0; t <= L; t += 0.25) {
      const i = Math.round((ax + (bx - ax) * t / L - x0) / G), j = Math.round((az + (bz - az) * t / L - z0) / G), k = j * nx + i;
      if (i < 0 || j < 0 || i >= nx || j >= nz) return false;
      if (pk >= 0 && k !== pk && !step(pk, k, G)) return false; pk = k;
    }
    return true;
  };
  if (free(P.x, P.z, tx, tz)) return null;
  const id = (x, z) => clamp(Math.round((z - z0) / G), 0, nz - 1) * nx + clamp(Math.round((x - x0) / G), 0, nx - 1);
  const s = id(P.x, P.z), e = id(tx, tz), ex = e % nx, ez = (e / nx) | 0;
  const cost = new Float32Array(N).fill(1e9), from = new Int32Array(N).fill(-1), done = new Uint8Array(N), heap = [];
  const push = (k, f) => { heap.push([f, k]); let n = heap.length - 1; while (n) { const q = (n - 1) >> 1; if (heap[q][0] <= heap[n][0]) break; [heap[q], heap[n]] = [heap[n], heap[q]]; n = q; } };
  const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let n = 0; for (;;) { const a = 2 * n + 1, c = a + 1; let m = n; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === n) break; [heap[m], heap[n]] = [heap[n], heap[m]]; n = m; } } return t; };
  cost[s] = 0; push(s, 0); B[s] = B[s] === 1 ? 0 : B[s];
  let found = false, it = 0;
  while (heap.length && it++ < 60000) {
    const [, k] = pop(); if (done[k]) continue; done[k] = 1; if (k === e) { found = true; break; }
    const i = k % nx, j = (k / nx) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue; const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
      const n = jj * nx + ii, L = di && dj ? 1.414 : 1; if (!step(k, n, G * L)) continue;
      if (di && dj && (B[j * nx + ii] === 1 || B[jj * nx + i] === 1)) continue;   // pas de coin coupé contre un obstacle
      const c = cost[k] + L * (B[n] === 2 ? 1.6 : 1); if (c < cost[n]) { cost[n] = c; from[n] = k; push(n, c + Math.hypot(ii - ex, jj - ez)); }
    }
  }
  if (!found) return null;
  const pts = []; for (let k = e; k >= 0 && k !== s; k = from[k]) pts.push({ x: x0 + (k % nx) * G, z: z0 + ((k / nx) | 0) * G });
  pts.reverse();
  // on tend la ficelle : on ne garde que les points nécessaires pour contourner
  const out = []; let ax = P.x, az = P.z, i = 0;
  while (i < pts.length) { let j = pts.length - 1; while (j > i && !free(ax, az, pts[j].x, pts[j].z)) j--; out.push(pts[j]); ax = pts[j].x; az = pts[j].z; i = j + 1; }
  return out;
}
// ── peut-on se tenir là ?
// pente maximale qu'on gravit à pied hors ponton / escaliers / rampes (1,05 ≈ 46°)
const MAX_GRADE = 1.05;
const onDeck = (x, z, y) => deckAt(x, z, y + 0.5) > -50;
// la pente monte-t-elle trop devant nous (mesurée sur 35 cm au-delà du pas) ?
function tooSteep(x0, z0, x, z, fromY) {
  const dx = x - x0, dz = z - z0, l = Math.hypot(dx, dz) || 1, ax = x + dx / l * 0.35, az = z + dz / l * 0.35;
  const ga = groundAt(ax, az, fromY + 0.5);
  return (ga - fromY) / (l + 0.35) > MAX_GRADE && !onDeck(ax, az, fromY) && !onDeck(x0, z0, fromY);
}
function canStand(x, z, fromY, step) {
  const g = groundAt(x, z, fromY);
  if (g - seaLevel(x, z) < WADE) return { deep: true, g };
  if (g - fromY > Math.max(0.42, step * 1.4)) return null;            // marche trop haute
  if (g > fromY && tooSteep(P.x, P.z, x, z, fromY)) return null;     // pente trop raide pour monter
  if (fromY - g > 2.5 && !P.air) return null;                        // on ne tombe pas d'une falaise en marchant ; en sautant, si
  if (collides(x, z, 0.28, g)) return null;
  return { g };
}
function updateWalk(dt) {
  const inp = moveInput(); let mx = 0, mz = 0, want = 0;
  const run = K('ShiftLeft', 'ShiftRight');
  if (inp) { moveTo = null; mx = inp.x; mz = inp.z; want = inp.l; }
  else if (moveTo) {
    // itinéraire calculé au clic : on suit les points de passage, puis la cible
    const pth = moveTo.path; while (pth && pth.length && Math.hypot(pth[0].x - P.x, pth[0].z - P.z) < 0.45) pth.shift();
    const tg = pth && pth.length ? pth[0] : moveTo, last = !(pth && pth.length);
    const dx = tg.x - P.x, dz = tg.z - P.z, d = Math.hypot(dx, dz);
    if (last && d < 0.3) moveTo = null; else { mx = dx / d; mz = dz / d; want = last ? Math.min(1, d / 0.8) : 1; }
  }
  const wl = waterH(P.x, P.z), wet = clamp((wl - P.gY) / 0.9);
  // pente dans le sens de la marche : on ralentit en montée, on va un peu plus vite en descente
  let grade = 0;
  if (mx || mz) { const l = Math.hypot(mx, mz), ux = mx / l * 0.6, uz = mz / l * 0.6; grade = (groundAt(P.x + ux, P.z + uz, P.gY + 0.4) - groundAt(P.x - ux, P.z - uz, P.gY + 0.4)) / 1.2; }
  // en montée : de plus en plus lent, très lent au-delà de 45 % (on grimpe presque à quatre pattes)
  const slopeK = grade > 0 ? Math.max(0.18, 1 - grade * 1.0 - Math.max(0, grade - 0.45) * 1.4) : 1 + Math.min(-grade, 0.6) * 0.45;
  const spd = (run || (moveTo && moveTo.run) ? 6.2 : 3.2) * want * (1 - wet * 0.55) * slopeK;
  speedNow += (spd - speedNow) * Math.min(1, dt * 8);
  if (speedNow > 0.02 && (mx || mz)) {
    const st = speedNow * dt; let ok = false, fromY = P.air ? Math.max(P.gY, P.y) : P.gY;   // en l'air, on peut se poser sur une marche plus haute
    for (const [ax, az] of [[mx, mz], [mx, 0], [0, mz]]) {
      if (!ax && !az) continue;
      const l = Math.hypot(ax, az), nx = P.x + ax / l * st, nz = P.z + az / l * st, c = canStand(nx, nz, fromY, st);
      if (!c) continue;
      if (c.deep) {   // on entre dans l'eau profonde : à la nage (depuis le ponton, on saute)
        P.x = nx; P.z = nz; P.mode = 'swim'; P.vx = mx * 1.2; P.vz = mz * 1.2; P.air = false; diver.st.air = 0;
        if (P.gY > wl + 0.5) { P.jump = 0.6; splash(nx, nz, 1.3); } else spawnRing(nx, nz, 1.5);
        diver.setGear(true); moveTo = moveTo && { ...moveTo, swim: true }; return;
      }
      P.x = nx; P.z = nz; P.gY = c.g; ok = true; break;
    }
    if (!ok && moveTo && (stuckT += dt) > 0.4) moveTo = null; else if (ok) stuckT = 0;
    P.yaw += angDiff(Math.atan2(-mx, -mz), P.yaw) * Math.min(1, dt * 10);
  } else speedNow *= 0.8;
  // saut (espace) : impulsion verticale puis gravité ; on retombe sur le sol (ou la marche) sous soi
  if (P.jumpQ) { if (!P.air) { P.air = true; P.jvy = 4.6; } P.jumpQ = false; }
  if (P.air) {
    P.jvy -= 13 * dt; P.y += P.jvy * dt;
    if (P.jvy < 0 && P.y <= P.gY) { P.y = P.gY; P.air = false; speedNow *= 0.6; if (wl > P.gY + 0.05) spawnRing(P.x, P.z, 1.4); }
  } else P.y += (P.gY - P.y) * Math.min(1, dt * 14);
  diver.st.air = lerp(diver.st.air || 0, P.air ? 1 : 0, Math.min(1, dt * (P.air ? 12 : 8)));
  // ronds dans l'eau quand on marche dedans
  if (wl > P.gY + 0.08) { ringT -= dt * (0.4 + speedNow * 0.5); if (ringT <= 0) { ringT = 0.4; spawnRing(P.x, P.z, 1.2 + wet); } }
  diver.setGear(false);
  diver.root.position.set(P.x, P.y, P.z); diver.root.rotation.set(0, P.yaw, 0);
  diver.animate('walk', dt, U.wfTime.value, speedNow / 6.2, 0, P.air ? null : (x, z) => groundAt(x, z, P.y + 0.4));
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
  const lv = seaLevel(nx, nz);
  if (g - lv > WADE + 0.15 && !collides(nx, nz, 0.3) && g < waterH(nx, nz) + 0.3) {   // on reprend pied
    P.x = nx; P.z = nz; P.gY = g; P.y = g; P.mode = 'walk'; diver.setGear(false); return;
  }
  if (g - lv < WADE + 0.15 && !collides(nx, nz, 0.3) && !inBoat(nx, nz)) { P.x = nx; P.z = nz; } else { P.vx *= -0.3; P.vz *= -0.3; }
  const hsp = Math.hypot(P.vx, P.vz);
  if (hsp > 0.05) P.yaw += angDiff(Math.atan2(-P.vx, -P.vz), P.yaw) * Math.min(1, dt * 4);
  // on flotte : le corps suit la surface (avec un peu de retard), saut depuis le ponton
  const wl = waterH(P.x, P.z);
  if (P.jump > 0) { P.jump -= dt; P.y = lerp(P.y, wl - 0.5, Math.min(1, dt * 5)); }
  else P.y += (wl - 0.24 - P.y) * Math.min(1, dt * 6);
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
  P.mode = 'dive'; P.vy = -0.9; P.dive = { t: 0, max: 0, x: P.x, z: P.z, at: Date.now(), prof: [0], sT: 0 }; P.y -= 0.3;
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
  const depth = Math.max(0, seaLevel(P.x, P.z) - P.y);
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
  for (const s of sphNear(nx, nz)) {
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
  P.dive.t += dt; P.dive.max = Math.max(P.dive.max, depth);
  if ((P.dive.sT += dt) >= LOG_STEP) { P.dive.sT -= LOG_STEP; P.dive.prof.push(+depth.toFixed(1)); }   // profil pour le carnet P.maxDepth = Math.max(P.maxDepth, depth);
  // quelques bulles qui s'échappent du tuba et du nez
  bubT -= dt; if (bubT <= 0) { bubT = R(1.2, 3.5); const hp = diver.head.getWorldPosition(V()); spawnBubbles(hp.x, hp.y, hp.z, RI(1, 3), 0.05); }
  if (P.o2 <= 0) { blackout(); return; }
  // retour en surface
  const wl = waterH(P.x, P.z);
  if (P.y > wl - 0.25 && P.vy > -0.05) {
    P.mode = 'swim'; P.vy = 0; P.y = wl - 0.24; P.pitch = 0; P.last = { ...P.dive }; P.dive = null; logDive(P.last);
    spawnRing(P.x, P.z, 1.6); spawnBubbles(P.x, seaLevel(P.x, P.z) - 0.3, P.z, 6, 0.3); audio.breath();
    showDiveSummary(P.last);
  }
}
function blackout() {
  P.mode = 'black'; P.black = 0; audio.blackout();
  P.last = { ...P.dive, black: true }; P.dive = null; logDive(P.last);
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
const WAKE_T = 3.6;   // durée du réveil (paupières)
function updateBlack(dt) {
  P.black += dt;
  if (P.black > 3.2) {
    // perte de connaissance : on se réveille allongé sur la plage la plus proche
    const b = nearestBeach(P.x, P.z);
    P.x = b.x; P.z = b.z; P.y = P.gY = groundAt(b.x, b.z); P.vx = P.vy = P.vz = 0; P.pitch = 0;
    P.mode = 'walk'; P.o2 = 0.5; moveTo = null; diver.setGear(false);
    // face à la mer
    const nn = normalAt(b.x, b.z, 3); P.yaw = Math.atan2(-nn.x, -nn.z);
    camYawT = camYaw = P.yaw; P.wake = WAKE_T;
    diver.root.position.set(P.x, P.y, P.z); placeCamera(0, true);
    setTimeout(() => toast('On a été ramené sur la côte. Est-ce le courant, ou quelque chose d’autre… ?', 7), 2300);
  }
}
// repère discret là où l'on a cliqué : un petit anneau clair qui épouse le relief (chaque sommet est posé sur
// le sol ou sur l'eau) et respire doucement ; il s'efface à l'arrivée
const moveMark = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.23, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide }));
moveMark.renderOrder = 3; moveMark.frustumCulled = false; scene.add(moveMark);
const markBase = moveMark.geometry.attributes.position.array.slice();
let markA = 0, markKey = null;
function updateMoveMark(dt) {
  const on = !!moveTo && (P.mode === 'walk' || P.mode === 'swim');
  if (on && moveTo !== markKey) { markKey = moveTo; markA = 0; }
  markA = on ? Math.min(1, markA + dt * 4) : Math.max(0, markA - dt * 3);
  moveMark.visible = markA > 0.01; if (!moveMark.visible) return;
  const t = U.wfTime.value;
  if (moveTo) moveMark.position.set(moveTo.x, 0, moveTo.z);
  const k = clamp(camera.position.distanceTo(V(moveMark.position.x, P.y, moveMark.position.z)) / 14, 1, 4.5) * (1 + Math.sin(t * 4) * 0.08);   // même taille à l'écran de près comme de loin
  const pa = moveMark.geometry.attributes.position, A = pa.array, cx = moveMark.position.x, cz = moveMark.position.z, yr = P.gY + 1;
  for (let i = 0; i < A.length; i += 3) {
    const x = markBase[i] * k, z = markBase[i + 2] * k, wx = cx + x, wz = cz + z;
    A[i] = x; A[i + 2] = z; A[i + 1] = Math.max(groundAt(wx, wz, yr), waterH(wx, wz)) + 0.06;
  }
  pa.needsUpdate = true;
  moveMark.material.opacity = markA * 0.55;
}
function updatePlayer(dt) {
  updateMoveMark(dt);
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
    const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, g = groundAt(px, pz, terrainH(px, pz) + 2.5);   // au niveau du sol (pas en haut du phare)
    if (g > seaLevel(px, pz) + 0.1 && !collides(px, pz, 0.5, g)) { P.x = px; P.z = pz; P.y = P.gY = g; P.mode = 'walk'; moveTo = null; return; }
    if (g - seaLevel(px, pz) < WADE - 1 && r < 2) { P.x = px; P.z = pz; P.y = waterH(px, pz) - 0.24; P.mode = 'swim'; P.vx = P.vz = 0; moveTo = null; return; }
  }
}

// ──── 10b-empreintes.js
// ════════════════════════════════════════════════════════════════════
//  Empreintes dans le sable (reprises de Lisière) : à chaque pas sur la plage, l'espadrille laisse une
//  semelle en creux (tressage de corde) avec un léger bourrelet. Décalcomanie posée sur le relief, rendue en
//  mélange multiplicatif (juste de jour comme de nuit). Sur le sable sec elles restent un moment puis
//  s'estompent ; sur le sable mouillé elles s'effacent plus vite, et d'un coup quand le jet de rive passe dessus.
// ════════════════════════════════════════════════════════════════════
const PRINT_N = 320;
const PRINT_K = { sand: { tint: [0.58, 0.5, 0.4], rim: 1.4, life: 150 }, wet: { tint: [0.5, 0.47, 0.44], rim: 0.5, life: 50 } };
const printTex = (() => {   // R = creux de la semelle, G = bourrelet autour (pied droit, bout vers le haut)
  const W = 64, H = 128, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const sole = grow => { g.beginPath();   // semelle : avant large côté gros orteil, cambrure, talon rond
    g.moveTo(30, 6 - grow); g.bezierCurveTo(46 + grow, 6 - grow, 52 + grow, 30, 48 + grow, 52); g.bezierCurveTo(45 + grow, 66, 44 + grow, 78, 45 + grow, 92);
    g.bezierCurveTo(46 + grow, 114 + grow, 20 - grow, 122 + grow, 18 - grow, 98); g.bezierCurveTo(17 - grow, 80, 13 - grow, 60, 11 - grow, 42); g.bezierCurveTo(9 - grow, 18, 16 - grow, 6 - grow, 30, 6 - grow); g.fill(); };
  g.globalCompositeOperation = 'lighter'; g.filter = 'blur(3px)'; g.fillStyle = '#00ff00'; sole(4);
  g.globalCompositeOperation = 'source-over'; g.filter = 'blur(0.8px)'; g.fillStyle = '#000'; sole(1.5);
  g.filter = 'blur(1px)'; g.fillStyle = '#ff0000'; sole(0);
  // tressage de corde : stries un peu moins creuses en travers de la semelle
  g.globalCompositeOperation = 'source-atop'; g.filter = 'blur(0.6px)'; g.strokeStyle = 'rgba(0,0,0,0.42)'; g.lineWidth = 2.2;
  for (let y = 12; y < 118; y += 6.5) { g.beginPath(); g.moveTo(4, y + 2); g.quadraticCurveTo(32, y - 2, 60, y + 2); g.stroke(); }
  g.beginPath(); g.moveTo(30, 6); g.lineTo(31, 118); g.stroke();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; return t;
})();
const prints = (() => {
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const aData = new THREE.InstancedBufferAttribute(new Float32Array(PRINT_N * 4), 4), aTint = new THREE.InstancedBufferAttribute(new Float32Array(PRINT_N * 3), 3);
  aData.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aData', aData); geo.setAttribute('aTint', aTint);
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: printTex } },
    vertexShader: `attribute vec4 aData; attribute vec3 aTint; varying vec2 vUv; varying vec4 vD; varying vec3 vT;
      void main() { vUv = uv; vD = aData; vT = aTint;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying vec4 vD; varying vec3 vT;
      void main() { if (vD.y <= 0.001) discard; vec4 t = texture2D(map, vUv);
        gl_FragColor = vec4(mix(vec3(1.), vT, t.r * vD.y) * (1. + t.g * (1. - t.r) * vD.z * vD.y * 0.18), 1.); }`,
    transparent: true, depthWrite: false, blending: THREE.MultiplyBlending, premultipliedAlpha: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, PRINT_N);
  mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = false; mesh.renderOrder = 1; mesh.count = 0;
  if (!ASSETS) scene.add(mesh);
  return { mesh, aData, aTint, list: [], head: 0 };
})();
const _fpQ = new THREE.Quaternion(), _fpQ2 = new THREE.Quaternion(), _fpM = new THREE.Matrix4(), _fpV = new THREE.Vector3(), _fpS = new THREE.Vector3(), _fpUp = new THREE.Vector3(0, 1, 0), _fpN = new THREE.Vector3();
// sable sous le pied ? (même idée que la plage du shader du sol : bas, peu pentu, pas de roche ni de sentier)
function sandAt(x, z, y) {
  const h = terrainH(x, z);
  if (h > 0.95 || h < -0.7) return null;
  if (deckAt(x, z, y) > h + 0.05) return null;
  if (normalAt(x, z, 0.5).y < 0.9 || crRock(x, z) > 0.3) return null;
  if (inStart(x, z) && maskAt(PATH, x, z) > 0.3) return null;
  return h < 0.48 ? 'wet' : 'sand';
}
function addPrint(x, z, yaw, side, kind) {
  const K = PRINT_K[kind]; if (!K) return;
  const i = prints.head; prints.head = (i + 1) % PRINT_N; prints.mesh.count = Math.max(prints.mesh.count, i + 1);
  const e = 0.2, h = terrainH(x, z);
  _fpN.set(terrainH(x - e, z) - terrainH(x + e, z), 2 * e, terrainH(x, z - e) - terrainH(x, z + e)).normalize();
  _fpQ.setFromUnitVectors(_fpUp, _fpN); _fpQ2.setFromAxisAngle(_fpUp, yaw); _fpQ.multiply(_fpQ2);
  _fpM.compose(_fpV.set(x, h + 0.015, z), _fpQ, _fpS.set(0.115 * side, 1, 0.24));   // pied gauche : image retournée
  prints.mesh.setMatrixAt(i, _fpM); prints.mesh.instanceMatrix.needsUpdate = true;
  prints.aTint.setXYZ(i, ...K.tint); prints.aTint.needsUpdate = true;
  prints.list[i] = { x, z, h, kind, age: 0, k: R(0.85, 1), wash: 0, n1: (noise(x * 0.06, z * 0.06) * 0.5 + 0.5) * 5, n2: (noise(x * 0.35 + 7, z * 0.35 + 7) * 0.5 + 0.5) * 4 };
}
function clearPrints() { prints.list.length = 0; prints.head = 0; prints.mesh.count = 0; }
let _fpT = 0;
function updatePrints(dt) {
  const L = prints.list, D = prints.aData, px = P.x, pz = P.z, t = U.wfTime.value;
  const chk = (_fpT += dt) > 0.12; if (chk) _fpT = 0;
  for (let i = 0; i < prints.mesh.count; i++) {
    const p = L[i]; if (!p || p.k <= 0) { D.setXYZW(i, 0, 0, 0, 0); continue; }
    const K = PRINT_K[p.kind];
    p.age += dt;
    // le jet de rive passe dessus : l'empreinte se lisse en une ou deux vagues
    if (chk && !p.wash && p.h < 0.75) {   // même va-et-vient que la bande de sable mouillé du shader du sol
      const sw = 0.34 + 0.09 * Math.sin(t * 0.5 + p.n1) + 0.05 * Math.sin(t * 1.27 + p.n2);
      if (p.h < sw + 0.02 || waterH(p.x, p.z, t) > p.h + 0.015) p.wash = 1;
    }
    if (p.wash) p.k -= dt * 0.9;
    const f = p.k * (1 - smooth(K.life * 0.45, K.life, p.age));
    if (f <= 0.005 || Math.abs(p.x - px) > 120 || Math.abs(p.z - pz) > 120) { p.k = 0; D.setXYZW(i, 0, 0, 0, 0); continue; }
    D.setXYZW(i, 0, f, K.rim, 0);
  }
  D.needsUpdate = true;
}
// ── un pas à chaque demi-cycle de la démarche (phase de l'animation du personnage)
const steps = { idx: null, side: 1, lx: 0, lz: 0, mv: 0 };
function updateSteps(dt) {
  if (ASSETS) return;
  const d = Math.hypot(P.x - steps.lx, P.z - steps.lz);
  steps.lx = P.x; steps.lz = P.z;
  if (d > 20) clearPrints();   // téléportation
  steps.mv = lerp(steps.mv, dt > 0 ? d / dt : 0, Math.min(1, dt * 8));
  updatePrints(dt);
  if (P.mode !== 'walk' || (P.jump || 0) > 0.02) { steps.idx = null; return; }
  const idx = Math.floor(diver.st.walkPh / Math.PI);
  if (steps.idx === null || steps.mv < 0.3) { steps.idx = idx; return; }
  if (idx === steps.idx) return;
  steps.idx = idx; steps.side = -steps.side;
  const c = Math.cos(P.yaw), s = Math.sin(P.yaw), off = steps.side * 0.085, fx = P.x + c * off, fz = P.z - s * off;
  const kind = sandAt(fx, fz, P.y); if (!kind) return;
  if (waterH(fx, fz) > terrainH(fx, fz) + 0.12) return;   // on patauge : pas de trace sous l'eau
  addPrint(fx, fz, P.yaw - steps.side * 0.08, steps.side, kind);
}

// ──── 11-camera-lumiere.js
// ════════════════════════════════════════════════════════════════════
//  Caméra orbitale (comme Lisière : on tourne autour du personnage, pas de panoramique)
//  et lumière du jour : la course du soleil donne le ciel, l'eau, la brume et l'étalonnage.
// ════════════════════════════════════════════════════════════════════
let camYaw = 0.6, camYawT = camYaw, camPitch = 0.5, camPitchT = camPitch, camDist = 30, camDistT = 30, camUnder = 0;
const camTarget = V();
const _lakeTint = new THREE.Color();
const CAMLIM = { min: 10, max: 90 };   // zoom (le panneau peut lever la limite)
const _ct = V();
// écran titre : orbite lente au-dessus de l'île de départ, puis descente jusqu'au personnage (fly 0 → 1)
const TITLE = { on: !ASSETS, fly: 1, t: 0, yaw: 0.9, from: null };
const _tc = V(), _tc0 = V(10, 4, 10);
function titleCam(dt) {
  if (!TITLE.on && TITLE.fly >= 1) return false;
  TITLE.t += dt;
  const oy = TITLE.yaw + TITLE.t * 0.035, od = 380, op = 0.5;
  if (TITLE.on) { camTarget.copy(_tc0); camYaw = oy; camPitch = op + Math.sin(TITLE.t * 0.05) * 0.03; camDist = od; }
  else {
    TITLE.fly = Math.min(1, TITLE.fly + dt / 3.4);
    const u = TITLE.fly, e = u * u * (3 - 2 * u), F = TITLE.from;
    _tc.set(P.x, P.y + 0.8, P.z); camTarget.copy(F.tg).lerp(_tc, e);
    camYaw = F.yaw + angDiff(camYawT, F.yaw) * e; camPitch = lerp(F.pitch, camPitchT, e);
    camDist = Math.exp(lerp(Math.log(F.dist), Math.log(camDistT), Math.pow(e, 0.8)));   // le zoom suit une courbe logarithmique : descente régulière
    return true;
  }
  camYawT = camYaw; camPitchT = 0.5; camDistT = 30;
  return true;
}
function leaveTitle() {
  if (!TITLE.on) return;
  TITLE.on = false; TITLE.fly = 0;
  TITLE.from = { tg: camTarget.clone(), yaw: camYaw, pitch: camPitch, dist: camDist };
  camYawT = P.yaw + Math.PI - 0.5; camPitchT = 0.5; camDistT = 30;
}
function placeCamera(dt, snap = false) {
  const k = snap ? 1 : 1 - Math.pow(0.0015, dt);
  // option : la caméra se replace peu à peu derrière le perso (ou le voilier) quand il avance, toujours en vue 3e personne
  if (DBG.follow && !DBG.free && !snap) {
    const boat = P.mode === 'boat', ref = boat ? BOAT.yaw : P.yaw, sp = boat ? BOAT.speed : P.mode === 'walk' ? speedNow : Math.hypot(P.vx || 0, P.vz || 0);
    camYawT += angDiff(ref, camYawT) * Math.min(1, dt * 1.6 * Math.min(1, sp / 1.2));
  }
  camYaw += angDiff(camYawT, camYaw) * k; camPitch += (camPitchT - camPitch) * k; camDist += (camDistT - camDist) * k;
  const free = DBG.free, diving = free ? FREECAM.y < waterH(FREECAM.x, FREECAM.z) - 0.3 : P.mode === 'dive' || (P.mode === 'black');
  camUnder += ((diving ? 1 : 0) - camUnder) * (snap ? 1 : Math.min(1, dt * 2.2));
  if (free) _ct.copy(FREECAM);
  else if (P.mode === 'boat') _ct.set(BOAT.x, BOAT.y + 1.6, BOAT.z);
  else _ct.set(P.x, P.y + (diving ? 0 : 0.8), P.z);
  if (snap) camTarget.copy(_ct); else camTarget.lerp(_ct, 1 - Math.pow(free ? 1e-6 : diving ? 0.02 : 0.004, dt));
  if (!ASSETS && !snap && titleCam(dt)) {}   // écran titre / descente : la caméra est menée à la main
  // sous l'eau on se rapproche par défaut (visibilité d'une trentaine de mètres), mais on peut dézoomer et sortir la tête de l'eau
  const dist = lerp(camDist, camDist * 0.45, camUnder), pitch = camPitch;
  camera.position.set(camTarget.x + Math.sin(camYaw) * Math.cos(pitch) * dist, camTarget.y + Math.sin(pitch) * dist, camTarget.z + Math.cos(camYaw) * Math.cos(pitch) * dist);
  const wl = waterH(camera.position.x, camera.position.z), fl = terrainH(camera.position.x, camera.position.z);
  if (free) camera.position.y = Math.max(camera.position.y, fl + 0.5);
  else if (diving) {
    // jamais à cheval sur la surface (le plan d'eau couperait l'image) : juste dessous ou juste dessus
    if (camera.position.y > wl - 0.45 && camera.position.y < wl + 0.6) camera.position.y = camera.position.y < wl + 0.08 ? wl - 0.45 : wl + 0.6;
    camera.position.y = Math.max(camera.position.y, fl + 0.7);
  } else {
    camera.position.y = Math.max(camera.position.y, fl + 1.6, wl + 0.7);
  }
  camera.lookAt(camTarget);
  skyDome.position.copy(camera.position);
  const under = camera.position.y < waterH(camera.position.x, camera.position.z) - 0.02;
  U.wfUnder.value = under ? 1 : 0;
  // lac d'eau douce près de la caméra : le brouillard « sous l'eau » se cale sur son niveau
  const lk = lakeAt(camera.position.x, camera.position.z, 3) || lakeAt(camTarget.x, camTarget.z, 3), inLk = lk && lakeS(lk, camera.position.x, camera.position.z) < 1.04;
  if (lk) { U.wfLakeR.value.set(lakeRadii(lk)); U.wfLake.value.set(lk.x, lk.z, lk.wrMax + 0.5, lk.L); } else U.wfLake.value.z = 0;
  U.wfCamLvl.value = inLk ? lk.L : 0;
  if (inLk) U.wfDeep.value.lerp(_lakeTint.setRGB(0.04, 0.16, 0.13).multiplyScalar(1.6), 0.6);   // eau douce : plus verte que la mer
  if (waterMesh) waterMesh.visible = !(inLk && under);   // sous un lac, la mer (bien plus bas) ne se dessine pas
  updateWaterCenter(camTarget.x, camTarget.z);
  // la zone d'ombre suit le personnage, calée sur les texels (pas de scintillement)
  const tg = camTarget.clone(), texel = 2 * SH / sun.shadow.mapSize.x;
  const lr = V(0, 1, 0).cross(sunDir).normalize(), lu = sunDir.clone().cross(lr).normalize();
  const a = tg.dot(lr), b = tg.dot(lu), c = tg.dot(sunDir);
  tg.copy(lr).multiplyScalar(Math.round(a / texel) * texel).addScaledVector(lu, Math.round(b / texel) * texel).addScaledVector(sunDir, c);
  sun.target.position.copy(tg); sun.position.copy(tg).addScaledVector(sunDir, 120);
}
// ── molette, glisser (tourner / incliner), pincer (zoom), clic court (aller)
canvas.addEventListener('wheel', e => { camDistT = clamp(camDistT * (1 + e.deltaY * 0.001), CAMLIM.min, CAMLIM.max); e.preventDefault(); }, { passive: false });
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
    if (pinch0 > 0) camDistT = clamp(camDistT * pinch0 / d, CAMLIM.min, CAMLIM.max); pinch0 = d;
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
      if (p) { moveTo = { x: p.x, z: p.z, run: Math.hypot(p.x - P.x, p.z - P.z) > 14, path: P.mode === 'walk' ? walkPath(p.x, p.z) : null }; stuckT = 0; }
    }
    drag = null; canvas.style.cursor = '';
  }
}
canvas.addEventListener('pointerup', endPtr); canvas.addEventListener('pointercancel', endPtr);
// caméra au clavier : touches imprimées (Z/Q/S/D en AZERTY), A/E zoom
function updateCamKeys(dt) {
  if (camKeys.has('q')) camYawT += dt * 1.6; if (camKeys.has('d')) camYawT -= dt * 1.6;
  if (camKeys.has('z')) camPitchT = clamp(camPitchT + dt * 0.9, 0.05, 1.4); if (camKeys.has('s')) camPitchT = clamp(camPitchT - dt * 0.9, 0.05, 1.4);
  if (camKeys.has('a')) camDistT = clamp(camDistT * (1 - dt * 0.9), CAMLIM.min, CAMLIM.max); if (camKeys.has('e')) camDistT = clamp(camDistT * (1 + dt * 0.9), CAMLIM.min, CAMLIM.max);
}

// ════════════════════════════════════════════════════════════════════
//  Heure du jour → soleil, ciel, eau, brume, étalonnage
// ════════════════════════════════════════════════════════════════════
const TIME = { h: 10.5, run: false, speed: 1 / 60 };   // 1 heure de jeu par minute quand le temps défile
const LK = [
  { e: -14, top: '#050b1d', hor: '#142038', low: '#0a1222', sun: '#7088c4', si: 0.35, hs: '#2c3d66', hg: '#10141c', hi: 0.55, fog: '#141f36', fd: 0.0026, scat: '#021524', deep: '#010a12', exp: 1.35, cloud: '#1c2740', tint: '#28325a' },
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
  scene.fog.color.copy(LC.fog); scene.fog.density = fd * lerp(1, 0.5, TITLE.on ? 1 : 1 - smooth(0, 1, TITLE.fly));   // écran titre : air plus clair, l'île se voit en entier
  skyU.top.value.copy(LC.top); skyU.hor.value.copy(LC.hor); skyU.low.value.copy(LC.low); skyU.sunC.value.copy(LC.sun).multiplyScalar(lerp(0.25, 1, smooth(-12, -4, elev))); skyU.cloud.value.copy(LC.cloud); skyU.night.value = LIGHT.night;
  U.wfSunCol.value.copy(LC.sun).multiplyScalar(si * 0.32 * kL);
  waterU.uScat.value.copy(LC.scat).multiplyScalar(0.5 + si * 0.12);
  waterU.uFogCol.value.copy(LC.fog); waterU.uFogD.value = fd;
  // sous l'eau : la couleur ambiante s'assombrit et bleuit avec la profondeur de la caméra
  const cd = Math.max(0, -camera.position.y);
  U.wfDeep.value.copy(LC.deep).multiplyScalar(1.5 + si * 0.25);
  updateStars(dt);
  // phare : allumé la nuit
  updateNightGlass();
  if (LAMP.mesh) updateLamp(smooth(-2, -8, elev));
  applyWeather(dt);

}

// ──── 11b-meteo.js
// ════════════════════════════════════════════════════════════════════
//  Météo : grand beau, voilé, nuageux, couvert, mistral, brume de mer, pluie, orage.
//  Chaque temps règle la couverture nuageuse, le gris du ciel, la lumière directe, la brume, la
//  saturation, la pluie, les éclairs, et pousse le vent et la houle vers ses valeurs. Les
//  changements se font en fondu (~6 s). Admin : boutons dans « Temps et météo » ; sinon, quand le
//  temps passe, la météo évolue toutes les 4 heures de jeu (selon la saison).
// ════════════════════════════════════════════════════════════════════
const WEATHERS = {
  //          nuages  gris  sombre  soleil  ciel   brume  satur.  pluie  éclairs  vent m/s  venant  houle
  beau:    { n: 'Grand beau', cover: 0.1, grey: 0, dark: 0, sun: 1, hemi: 1, fog: 1, sat: 1, rain: 0, bolt: 0, wind: 5.5, from: null, sea: 0.7, dT: 0 },
  voile:   { n: 'Voilé', cover: 0.38, grey: 0.25, dark: 0, sun: 0.72, hemi: 1.05, fog: 1.7, sat: 0.9, rain: 0, bolt: 0, wind: 4.5, from: null, sea: 0.6, dT: -1 },
  nuages:  { n: 'Nuageux', cover: 0.62, grey: 0.18, dark: 0.15, sun: 0.85, hemi: 1, fog: 1.2, sat: 0.95, rain: 0, bolt: 0, wind: 6.5, from: null, sea: 0.9, dT: -1 },
  couvert: { n: 'Couvert', cover: 1, grey: 0.8, dark: 0.2, sun: 0.22, hemi: 1.12, fog: 1.8, sat: 0.72, rain: 0, bolt: 0, wind: 5, from: null, sea: 0.8, dT: -2 },
  mistral: { n: 'Mistral', cover: 0.04, grey: 0, dark: 0, sun: 1.05, hemi: 1, fog: 0.45, sat: 1.12, rain: 0, bolt: 0, wind: 12, from: 320, sea: 1.75, dT: -4 },
  brume:   { n: 'Brume de mer', cover: 0.7, grey: 0.55, dark: 0, sun: 0.45, hemi: 1.1, fog: 5.5, sat: 0.7, rain: 0, bolt: 0, wind: 1.5, from: null, sea: 0.25, dT: -2 },
  pluie:   { n: 'Pluie', cover: 1, grey: 0.9, dark: 0.45, sun: 0.12, hemi: 0.95, fog: 2.8, sat: 0.62, rain: 0.55, bolt: 0, wind: 6.5, from: 150, sea: 1.1, dT: -4 },
  orage:   { n: 'Orage', cover: 1, grey: 1, dark: 0.8, sun: 0.05, hemi: 0.72, fog: 2.3, sat: 0.55, rain: 1, bolt: 1, wind: 10, from: 200, sea: 1.85, dT: -6 },
};
const WKEYS = ['cover', 'grey', 'dark', 'sun', 'hemi', 'fog', 'sat', 'rain', 'bolt', 'dT'];
const METEO = { k: 'beau', auto: true, c: {}, flash: 0, boltT: 6, slot: null, fadeWS: 0 };
for (const key of WKEYS) METEO.c[key] = WEATHERS.beau[key];

// probabilités par saison (mois 0..11) : l'été est sec, l'automne orageux, l'hiver venté
function rollWeather(mo, cur) {
  const sum = mo >= 5 && mo <= 7 ? { beau: 6, voile: 2, nuages: 1.5, mistral: 1.2, brume: 0.6, couvert: 0.3, pluie: 0.2, orage: 0.4 }
    : mo >= 8 && mo <= 10 ? { beau: 3, voile: 1.5, nuages: 2, mistral: 1, brume: 0.8, couvert: 1.2, pluie: 1.2, orage: 1 }
    : { beau: 2.5, voile: 1.2, nuages: 2, mistral: 2, brume: 0.7, couvert: 1.5, pluie: 1.4, orage: 0.4 };
  if (cur && rnd() < 0.55) return cur;   // le temps tient souvent
  let s = 0; for (const k in sum) s += sum[k];
  let r = rnd() * s; for (const k in sum) if ((r -= sum[k]) <= 0) return k;
  return 'beau';
}
// fixer un temps (admin : auto = false) ; le vent et la houle suivent en fondu
function setWeather(k, { auto = METEO.auto, now = false } = {}) {
  if (!WEATHERS[k]) return;
  METEO.k = k; METEO.auto = auto; const T = WEATHERS[k];
  METEO.wind0 = WIND.base; METEO.sea0 = SEA.level; METEO.fadeWS = 1;
  if (T.from !== null) setWindFrom(T.from);
  if (now) { for (const key of WKEYS) METEO.c[key] = T[key]; METEO.fadeWS = 0; WIND.base = T.wind; SEA.level = T.sea; syncWaveUniforms(); }
  if (typeof syncWeatherUI === 'function') syncWeatherUI();
}
const _wOv = new THREE.Color(), _wG = new THREE.Color(), _wF = new THREE.Color();
// appelé à la fin de updateLight : la météo module ce que l'heure a posé
function applyWeather(dt) {
  const T = WEATHERS[METEO.k], C = METEO.c, f = dt > 0 ? 1 - Math.exp(-dt * 0.45) : 1;
  for (const key of WKEYS) C[key] += (T[key] - C[key]) * f;
  // vent et houle : vers les valeurs du temps choisi (les curseurs suivent)
  if (METEO.fadeWS > 0 && dt > 0) {
    METEO.fadeWS = Math.max(0, METEO.fadeWS - dt / 6); const u = smooth(1, 0, METEO.fadeWS);
    WIND.base = lerp(METEO.wind0, T.wind, u); SEA.level = lerp(METEO.sea0, T.sea, u); syncWaveUniforms();
    if ((frameN & 7) === 0 || METEO.fadeWS === 0) for (const id of ['sWind', 'sSea', 'sWDir']) { const el = $(id); if (el && UIDEF.length) { const d = UIDEF.find(q => q.el === el); el.value = id === 'sWind' ? WIND.base : id === 'sSea' ? SEA.level : windFrom(); if (d) { const out = $(id + 'v'); if (out) out.textContent = id === 'sWind' ? `${Math.round(WIND.base * 1.94)} nds` : id === 'sSea' ? SEA_TXT[Math.min(3, Math.floor(SEA.level / 0.55))] : `${compass(windFrom())} ${windFrom()}°`; } } }
  }
  // éclairs : 2 ou 3 battements, le tonnerre suit avec le retard de la distance
  if (C.bolt > 0.5 && dt > 0 && U.wfUnder.value < 0.5) {
    if ((METEO.boltT -= dt) <= 0) {
      METEO.boltT = R(5, 16); const dist = R(0.4, 3.5), n = RI(2, 3);
      for (let i = 0; i < n; i++) setTimeout(() => { METEO.flash = Math.max(METEO.flash, R(0.6, 1) * (1.2 - dist * 0.2)); }, i * R(70, 160));
      setTimeout(() => audio.thunder && audio.thunder(1.3 - dist * 0.25), dist * 1000);
    }
  }
  METEO.flash = Math.max(0, METEO.flash - dt * 7);
  const fl = METEO.flash * C.bolt;
  // gris de la couche nuageuse : suit la luminosité de l'heure
  const lum = LC.hor.r * 0.3 + LC.hor.g * 0.59 + LC.hor.b * 0.11;
  _wOv.setRGB(0.66, 0.7, 0.74).multiplyScalar(clamp(lum * 1.05, 0.03, 1) * (1 - 0.55 * C.dark));
  const g = C.grey;
  skyU.top.value.lerp(_wG.copy(_wOv).multiplyScalar(0.92), g); skyU.hor.value.lerp(_wOv, g); skyU.low.value.lerp(_wG.copy(_wOv).multiplyScalar(0.8), g);
  skyU.cloud.value.lerp(_wG.copy(_wOv).multiplyScalar(0.82), Math.min(1, g * 1.1 + C.dark * 0.3));
  skyU.sunC.value.multiplyScalar(1 - g * 0.88);
  if (fl > 0) { _wF.setRGB(0.85, 0.88, 1).multiplyScalar(fl * 0.9); skyU.top.value.add(_wF); skyU.hor.value.add(_wF); skyU.cloud.value.add(_wF); }
  skyU.cover.value = C.cover;
  // ombres des nuages au sol : elles filent avec le vent (≈ 1,5 × sa vitesse), seulement quand le ciel est en partie ouvert
  { const cw = U.wfCloud.value, sp = (2 + WIND.s * 1.5) * 0.011 * dt;
    cw.x -= Math.cos(WIND.a) * sp; cw.y -= Math.sin(WIND.a) * sp; cw.z = C.cover;
    cw.w = 0.42 * smooth(0.2, 0.5, C.cover) * (1 - smooth(0.75, 0.98, C.cover)) * smooth(-2, 12, LIGHT.elev) * Math.min(1, C.sun * 1.2); }
  skyU.cOff.value.x += Math.cos(WIND.a) * (0.002 + WIND.s * 0.0011) * dt; skyU.cOff.value.y += Math.sin(WIND.a) * (0.002 + WIND.s * 0.0011) * dt;
  // lumière : moins de soleil direct, ciel plus présent et plus gris
  sun.intensity *= C.sun; U.wfSunCol.value.multiplyScalar(C.sun);
  hemi.intensity = hemi.intensity * C.hemi + fl * 2.2;
  hemi.color.lerp(_wG.copy(_wOv).multiplyScalar(1.25), g * 0.6);
  LIGHT.exp *= 1 + g * 0.12;
  // brume : plus dense, plus grise
  _wF.copy(_wOv).multiplyScalar(1.1);
  scene.fog.color.lerp(_wF, g * 0.85); scene.fog.density *= C.fog;
  waterU.uFogCol.value.copy(scene.fog.color); waterU.uFogD.value *= C.fog;
  if (fl > 0) scene.fog.color.add(_wF.setRGB(0.3, 0.32, 0.38).multiplyScalar(fl));
  // ciel étoilé caché par les nuages
  const clear = 1 - smooth(0.35, 0.9, C.cover);
  starPts.material.uniforms.uK.value *= clear; skyU.mwK.value *= clear; skyU.moonK.value *= 1 - smooth(0.6, 1, C.cover) * 0.85;
  updateRain(dt);
  if (dt > 0 && !ASSETS) updateWeatherAuto();
}
// évolution automatique : toutes les 4 heures de jeu, quand le temps passe
function updateWeatherAuto() {
  if (!METEO.auto || !TIME.run) { METEO.slot = null; return; }
  const slot = WX.day * 6 + Math.floor(TIME.h / 4);
  if (METEO.slot === null) { METEO.slot = slot; return; }
  if (slot === METEO.slot) return;
  METEO.slot = slot;
  const k = rollWeather(new Date(WX.t0 + WX.day * 864e5).getMonth(), METEO.k);
  if (k !== METEO.k) setWeather(k, { auto: true });
}

// ── pluie : traits qui tombent dans une boîte autour de la scène vue, poussés par le vent
const RAIN_N = 7000;
const rain = (() => {
  const pos = new Float32Array(RAIN_N * 6), end = new Float32Array(RAIN_N * 2), seed = new Float32Array(RAIN_N * 2);
  for (let i = 0; i < RAIN_N; i++) {
    const x = Math.random() * 2 - 1, y = Math.random(), z = Math.random() * 2 - 1, s = (i + Math.random()) / RAIN_N;   // graines croissantes : on ne dessine que les gouttes utiles (drawRange)
    for (let j = 0; j < 2; j++) { pos.set([x, y, z], i * 6 + j * 3); end[i * 2 + j] = j; seed[i * 2 + j] = s; }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1)); geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uC: { value: V() }, uR: { value: 30 }, uH: { value: 30 }, uT: { value: 0 }, uWind: { value: new THREE.Vector2() }, uK: { value: 0 }, uCol: { value: new THREE.Color() }, uLen: { value: 0.9 } },
    vertexShader: /* glsl */`attribute float aEnd, aSeed; uniform vec3 uC; uniform float uR, uH, uT, uK, uLen; uniform vec2 uWind; varying float vA;
      void main(){
        if (aSeed > uK) { gl_Position = vec4(2., 2., 2., 1.); vA = 0.; return; }
        float r = fract(aSeed * 7919.37 + position.x * 13.1);     // aléa propre à la goutte (les graines sont triées)
        float fall = 13. + r * 4.;
        float y = mod(position.y * uH - uT * fall, uH);           // hauteur dans la boîte
        vec2 w = uWind * (0.75 + 0.5 * fract(r * 97.13));         // chaque goutte a sa dérive : pas de rideau qui glisse d'un bloc
        vec2 drift = w * uT;
        vec2 xz = position.xz * uR + drift - uC.xz; xz = mod(xz + uR, 2. * uR) - uR;   // boîte qui suit la vue
        vec3 p = vec3(uC.x + xz.x, uC.y - uH * 0.35 + y, uC.z + xz.y);
        vec3 v = normalize(vec3(w.x, -fall, w.y));
        p -= v * uLen * aEnd;
        vA = (1. - aEnd * 0.7) * smoothstep(0., uH * 0.15, y) * smoothstep(uH, uH * 0.8, y);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `uniform vec3 uCol; varying float vA; void main(){ gl_FragColor = vec4(uCol, vA * 0.38); }`,
    transparent: true, depthWrite: false, fog: false,
  });
  const mesh = new THREE.LineSegments(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.visible = false;
  if (!ASSETS) scene.add(mesh);
  return { mesh, u: mat.uniforms };
})();
function updateRain(dt) {
  const k = METEO.c.rain, under = U.wfUnder.value > 0.5;
  rain.mesh.visible = k > 0.01 && !under;
  if (!rain.mesh.visible) return;
  const u = rain.u, d = Math.max(camDist || 20, 8);
  // boîte entre la caméra et le personnage : assez grande pour la vue de loin
  u.uC.value.copy(camera.position).lerp(camTarget, 0.55);
  u.uR.value = clamp(d * 0.75, 14, 70); u.uH.value = clamp(d * 0.9, 16, 60); u.uLen.value = 0.6 + d * 0.012;
  u.uT.value = U.wfTime.value; u.uK.value = k;
  rain.mesh.geometry.setDrawRange(0, 2 * Math.ceil(RAIN_N * k * (0.4 + 0.6 * S.quality)));   // averse légère : moins de gouttes envoyées à la carte graphique
  u.uWind.value.set(Math.cos(WIND.a), Math.sin(WIND.a)).multiplyScalar(WIND.s * 0.55);
  u.uCol.value.copy(scene.fog.color).multiplyScalar(1.15).addScalar(0.08 + METEO.flash * 0.5);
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
const S = { pixel: 1, tilt: 1, rays: 0.9, outline: 0.35, quality: 1, sat: 1.08 };
// qualité choisie dans les réglages : « auto » s'adapte à la fluidité, les autres sont fixes
const QUAL = { auto: { q: 1, sh: 2, map: 2048 }, haute: { q: 1, sh: 2, map: 2048 }, moyenne: { q: 0.8, sh: 4, map: 2048 }, basse: { q: 0.6, sh: 6, map: 1024 } };
let qualMode = (() => { try { const v = localStorage.getItem('escale.qualite'); return QUAL[v] ? v : 'auto'; } catch (e) { return 'auto'; } })();
function setQuality(m) {
  if (!QUAL[m]) return; qualMode = m; const Q = QUAL[m]; S.quality = Q.q;
  if (sun.shadow.mapSize.x !== Q.map) { sun.shadow.mapSize.set(Q.map, Q.map); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  renderer.shadowMap.needsUpdate = true;
  try { localStorage.setItem('escale.qualite', m); } catch (e) {}
}
setQuality(qualMode);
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
    exposure: { value: 1 }, sat: { value: 1.08 }, outline: { value: 0.35 }, rays: { value: 0.9 }, rayCol: { value: new THREE.Color() }, tint: { value: new THREE.Color() },
    under: U.wfUnder, hyp: { value: 0 }, black: { value: 0 }, blur: { value: 0 }, lid: { value: 1 }, uTime: U.wfTime,
  },
  vertexShader: VS, depthTest: false, depthWrite: false,
  fragmentShader: /* glsl */`
    uniform sampler2D tCol, tDepth, tRays; uniform vec2 res; uniform float near, far, exposure, sat, outline, rays, under, hyp, black, blur, lid, uTime; uniform vec3 rayCol, tint;
    varying vec2 vUv;
    float lin(float d){ float z = d * 2. - 1.; return 2. * near * far / (far + near - z * (far - near)); }
    vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0., 1.); }
    vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - 0.055, step(0.0031308, c)); }
    const float B[16] = float[](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
    void main(){
      vec2 px = 1. / res;
      vec4 C0 = texture2D(tCol, vUv); vec3 c = C0.rgb; float isWater = C0.a;
      // manque d'air / réveil : l'image se brouille, davantage sur les bords, avec un léger dédoublement qui ondule
      if (blur > 0.01) {
        vec2 q0 = vUv - 0.5; float rad = blur * (3. + 22. * dot(q0, q0) * 4.) + blur * 4.;
        vec2 dbl = vec2(sin(uTime * 1.3), cos(uTime * 0.9)) * blur * 5. * px;
        vec3 acc = c * 0.5; float wsum = 0.5;
        for (int i = 0; i < 14; i++) { float fi = float(i), a = fi * 2.39996, rr = sqrt((fi + 0.5) / 14.) * rad;
          acc += texture2D(tCol, vUv + vec2(cos(a), sin(a)) * rr * px + (mod(fi, 2.) < 1. ? dbl : -dbl)).rgb; wsum += 1.; }
        c = acc / wsum;
      }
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
      if (hyp > 0.) {
        // vision en tunnel : un cercle de plus en plus étroit, noir autour ; couleurs qui s'éteignent ; le cœur cogne
        float rad = mix(0.95, 0.07, pow(hyp, 1.2)), soft = mix(0.35, 0.12, hyp), dd = length(q * vec2(res.x / res.y, 1.)) * 1.15;
        float beat = pow(0.5 + 0.5 * sin(uTime * mix(5., 3., hyp)), 6.);
        float v = smoothstep(rad + soft * 0.3, rad - soft, dd + beat * 0.04 * hyp);
        c = mix(c, vec3(l) * vec3(0.85, 0.9, 1.), hyp * 0.85);
        c *= v * (1. - hyp * 0.35 * beat);
      }
      c *= 1. - black;
      // paupières (réveil) : une fente en amande qui s'ouvre
      if (lid < 0.999) { float hh = lid * 0.62 * sqrt(max(0., 1. - pow((vUv.x - 0.5) * 1.7, 2.))); c *= smoothstep(hh, hh - 0.08, abs(vUv.y - 0.5)); }
      // vignette douce, dithering ordonné léger (texture « pixel » de Lisière)
      c *= 1. - r2 * 0.45;
      ivec2 ip = ivec2(mod(gl_FragCoord.xy, 4.)); float bay = (B[ip.x + ip.y * 4] + 0.5) / 16. - 0.5;
      c += bay / 96.; c = floor(c * 96. + 0.5) / 96.;
      gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
    }`,
});
const blurMat = new THREE.ShaderMaterial({
  uniforms: { t: { value: null }, tDepth: { value: null }, dir: { value: new THREE.Vector2() }, res: { value: new THREE.Vector2() }, focus: { value: 0.5 }, band: { value: 0.2 }, maxR: { value: 4 } },
  vertexShader: VS, depthTest: false, depthWrite: false,
  fragmentShader: /* glsl */`
    uniform sampler2D t, tDepth; uniform vec2 dir, res; uniform float focus, band, maxR; varying vec2 vUv;
    void main(){
      float k = smoothstep(band, band + 0.32, abs(vUv.y - focus)), r = k * k * maxR;
      if (texture2D(tDepth, vUv).r > 0.999999) r = 0.;   // le ciel reste net : étoiles en pointes fines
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
const _bioClk = new THREE.Clock();
function renderFrame(W = innerWidth, H = innerHeight) {
  frameN++;
  const sc = S.quality / S.pixel;
  const lw = Math.max(64, Math.round(W * sc)), lh = Math.max(64, Math.round(H * sc)), T = targets(lw, lh);
  camera.aspect = W / H; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  // ombres : une image sur deux, ou quand le soleil a bougé
  if (frameN % (qualMode === 'auto' ? (S.quality < 0.85 ? 4 : 2) : QUAL[qualMode].sh) === 0 || shadowPos.distanceToSquared(sun.position) > 0.5)   // qualité réduite : ombres recalculées moins souvent
  { renderer.shadowMap.needsUpdate = true; shadowPos.copy(sun.position); }
  renderer.setRenderTarget(T.scene); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, camera);
  // eau
  renderer.setRenderTarget(T.water);
  copyMat.uniforms.tCol.value = T.scene.texture; copyMat.uniforms.tDepth.value = T.scene.depthTexture;
  quad.material = copyMat; renderer.render(postScene, postCam);
  _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); _ipv.copy(_pv).invert();
  const Wu = waterU; Wu.tScene.value = T.scene.texture; Wu.tDepth.value = T.scene.depthTexture; Wu.uRes.value.set(lw, lh);
  Wu.uNear.value = camera.near; Wu.uFar.value = camera.far; Wu.uVP.value.copy(_pv); Wu.uInvVP.value.copy(_ipv);
  updateSnow(Math.min(lw / 900, 1.6)); updateBio(Math.min(0.05, _bioClk.getDelta()), Math.min(lw / 900, 1.6)); renderer.render(waterScene, camera);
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
  Gu.near.value = camera.near; Gu.far.value = camera.far; Gu.outline.value = S.outline; Gu.sat.value = S.sat * METEO.c.sat; Gu.rays.value = S.rays * (S.rays > 0 ? 1 : 0);
  Gu.exposure.value = LIGHT.exp * (U.wfUnder.value > 0.5 ? 0.95 + Math.min(U.wfCamLvl.value - camera.position.y, 30) * 0.045 : 1);   // l'œil s'habitue
  Gu.tint.value.copy(LIGHT.tint);
  Gu.rayCol.value.copy(U.wfUnder.value > 0.5 ? _lc.set('#bfefff') : sun.color).multiplyScalar(sun.intensity * (1 - LIGHT.night * 0.85));
  // manque d'air (O₂ < 30 %) : tunnel, flou, puis noir complet ; au réveil, les paupières s'ouvrent, battent, l'image se précise
  const waking = P.wake > 0, Wk = WAKE_T - P.wake;
  const hT = P.mode === 'dive' ? clamp((0.3 - P.o2) / 0.3) : P.mode === 'black' ? 1 : 0;
  if (waking) hypNow = 0; else hypNow += (hT - hypNow) * 0.05;
  Gu.hyp.value = hypNow;
  Gu.blur.value = P.mode === 'black' ? 1 : waking ? 1 - smooth(0.9, WAKE_T - 0.2, Wk) : Math.pow(hypNow, 1.5) * 0.85;
  Gu.black.value = P.mode === 'black' ? smooth(0.0, 1.6, P.black) : 0;
  Gu.lid.value = !waking ? 1 : Wk < 0.9 ? lerp(0, 0.3, smooth(0, 0.9, Wk)) : Wk < 1.25 ? lerp(0.3, 0.04, smooth(0.9, 1.25, Wk)) : smooth(1.25, 2.9, Wk);
  quad.material = gradeMat; renderer.setRenderTarget(T.a); renderer.render(postScene, postCam);
  let src = T.a, dst = T.b; const swap = () => { const x = src; src = dst; dst = x; };
  if (S.tilt > 0.02) {
    _fp.copy(camTarget).project(camera);
    const B = blurMat.uniforms; B.tDepth.value = T.scene.depthTexture; B.res.value.set(lw, lh); B.maxR.value = 4.5 * S.tilt * sc * (U.wfUnder.value > 0.5 ? 0.6 : 1); B.band.value = 0.12 / Math.max(0.4, S.tilt); B.focus.value = clamp(_fp.y * 0.5 + 0.5, 0.2, 0.8);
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
const BIGMAP_HALF = 650;   // grande carte : demi-largeur en mètres (1 300 m de côté)
const _mc = new THREE.Color(), MC = { deep: C('#1d4f7a'), mid: C('#2f86b0'), shal: C('#6fd0d6'), sand: C('#efe0bc'), green: C('#8e9a5a'), hill: C('#c9bf9c'), rock: C('#dcd6c8') };
function startMapJob(kind, cx, cz, half, N) {
  const cv = document.createElement('canvas'); cv.width = cv.height = N;
  MAPS[kind + 'Next'] = { cv, g: cv.getContext('2d'), img: cv.getContext('2d').createImageData(N, N), cx, cz, half, N, row: 0, prev: new Float32Array(N + 1), cur: new Float32Array(N + 1),
    H: new Float32Array(N * N), chart: MAPCFG.chart, snd: [], peaks: [], lakes: lakesIn(cx, cz, half) };
}
// ── carte marine (style SHOM) : terre chamois et courbes de niveau, mer par teintes de profondeur, isobathes, sondes
const MAPCFG = { chart: (() => { try { return localStorage.getItem('escale.carte') !== 'relief'; } catch (e) { return true; } })() };
// mer : plus c'est profond, plus c'est foncé
const CH_C = { land: C('#f2e3b6'), sea5: C('#e2f2f9'), sea10: C('#c5e3f2'), sea20: C('#a3cfe8'), sea50: C('#80b8db'), sea: C('#5f9fcb'), dry: C('#cfd9a8') };
const CH_DEEP = '#5f9fcb';
const ISO = [-2, -5, -10, -20, -30, -50];
function chartColor(h) {
  if (h >= 0) return _mc.copy(CH_C.land).multiplyScalar(1 - smooth(0, 120, h) * 0.12);
  const d = -h; return _mc.copy(d < 1 ? CH_C.dry : d < 5 ? CH_C.sea5 : d < 10 ? CH_C.sea10 : d < 20 ? CH_C.sea20 : d < 50 ? CH_C.sea50 : CH_C.sea);
}
// lissage d'un champ N×N (flou 3×3 répété)
function blurField(H, N, passes) {
  for (let pass = 0; pass < passes; pass++) {
    const O = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let s = 0, n = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < N && y < N) { s += H[y * N + x]; n++; } } O[j * N + i] = s / n; }
    H = O;
  }
  return H;
}
// courbe de niveau L (carrés marchants) : segments en coordonnées du monde, interpolés entre les cases
function contour(H, N, L, J) {
  const st = J.half * 2 / N, x0 = J.cx - J.half + st / 2, z0 = J.cz - J.half + st / 2, out = [];
  const ip = (a, b) => (L - a) / (b - a);
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const a = H[j * N + i], b = H[j * N + i + 1], c = H[(j + 1) * N + i + 1], d = H[(j + 1) * N + i];
    const k = (a > L ? 8 : 0) | (b > L ? 4 : 0) | (c > L ? 2 : 0) | (d > L ? 1 : 0);
    if (k === 0 || k === 15) continue;
    // points sur les arêtes : haut (a-b), droite (b-c), bas (d-c), gauche (a-d)
    const T = () => [i + ip(a, b), j], Rr = () => [i + 1, j + ip(b, c)], B = () => [i + ip(d, c), j + 1], Le = () => [i, j + ip(a, d)];
    const seg = (p, q) => out.push(x0 + p[0] * st, z0 + p[1] * st, x0 + q[0] * st, z0 + q[1] * st);
    switch (k) {
      case 1: case 14: seg(Le(), B()); break;
      case 2: case 13: seg(B(), Rr()); break;
      case 3: case 12: seg(Le(), Rr()); break;
      case 4: case 11: seg(T(), Rr()); break;
      case 6: case 9: seg(T(), B()); break;
      case 7: case 8: seg(Le(), T()); break;
      case 5: seg(Le(), T()); seg(B(), Rr()); break;
      case 10: seg(T(), Rr()); seg(Le(), B()); break;
    }
  }
  return new Float32Array(out);
}
function finishChart(J) {
  const N = J.N, H0 = J.H, st = J.half * 2 / N;
  // courbes tracées en vectoriel (nettes à toute taille) sur un relief lissé ; trait de côte légèrement lissé
  const Hs = blurField(H0, N, 4), Hc = blurField(H0, N, 1);
  J.lines = [{ segs: contour(Hc, N, 0, J), col: 'rgba(70,62,48,.95)', w: 1.3 }];
  for (const L of ISO) J.lines.push({ segs: contour(Hs, N, L, J), col: L <= -20 ? 'rgba(232,244,252,.75)' : 'rgba(52,104,156,.8)', w: 0.9 });
  let top = 0; for (let k = 0; k < N * N; k++) top = Math.max(top, Hs[k]);
  for (let L = 10; L < top; L += 10) J.lines.push({ segs: contour(Hs, N, L, J), col: L % 50 === 0 ? 'rgba(150,108,62,.9)' : 'rgba(185,140,95,.75)', w: L % 50 === 0 ? 1.1 : 0.7 });
  // sondes : seulement là où la profondeur change (pentes, abords des isobathes), bien espacées ; sommets : points cotés
  const g = Math.max(4, Math.round(N * 18 / (2 * J.half))), minD = J.half > 400 ? 85 : 45, kept = [];
  const hh = (A, a, b) => A[Math.min(N - 1, Math.max(0, b | 0)) * N + Math.min(N - 1, Math.max(0, a | 0))];
  const cand = [];
  for (let j = g / 2; j < N; j += g) for (let i = g / 2; i < N; i += g) {
    const jx = i + (wHashJ(i, j) - 0.5) * g * 0.6, jz = j + (wHashJ(j, i) - 0.5) * g * 0.6, h = hh(H0, jx, jz);
    const x = J.cx - J.half + (jx + 0.5) * st, z = J.cz - J.half + (jz + 0.5) * st;
    if (h < -0.6) {
      const hs = hh(Hs, jx, jz), gx = (hh(Hs, jx + 2, jz) - hh(Hs, jx - 2, jz)) / (4 * st), gz = (hh(Hs, jx, jz + 2) - hh(Hs, jx, jz - 2)) / (4 * st);
      const slope = Math.hypot(gx, gz), nearIso = ISO.some(L => Math.abs(hs - L) < Math.max(0.4, -L * 0.06));
      if (slope > 0.12 || nearIso) cand.push({ x, z, d: -h, k: slope + (nearIso ? 0.2 : 0) });
    }
    else if (h > 4) { let top = true; for (let a = -2; a <= 2 && top; a++) for (let b = -2; b <= 2; b++) if (hh(H0, jx + a * g / 4, jz + b * g / 4) > h + 0.01) { top = false; break; } if (top) J.peaks.push({ x, z, h }); }
  }
  // les points où ça change le plus d'abord, puis on écarte ceux trop proches
  cand.sort((a, b) => b.k - a.k);
  for (const c of cand) if (kept.every(o => (o.x - c.x) ** 2 + (o.z - c.z) ** 2 > minD * minD)) { kept.push(c); J.snd.push(c); }
  { const pk = J.peaks.sort((a, b) => b.h - a.h); J.peaks = []; for (const p of pk) if (J.peaks.every(o => (o.x - p.x) ** 2 + (o.z - p.z) ** 2 > 80 * 80)) J.peaks.push(p); }   // un point coté par sommet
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
  g.fillStyle = M.chart ? CH_DEEP : '#1d4f7a'; g.fillRect(0, 0, S, S);
  // vue : petite carte = 160 m autour du joueur ; grande = toute l'image
  const vh = big ? M.half : 160, vx = big ? M.cx : P.x, vz = big ? M.cz : P.z;
  const w2m = (x, z) => [((x - vx) / vh * 0.5 + 0.5) * S, ((z - vz) / vh * 0.5 + 0.5) * S];
  const [ox, oz] = w2m(M.cx - M.half, M.cz - M.half), [ex] = w2m(M.cx + M.half, M.cz + M.half);
  g.imageSmoothingEnabled = true; g.drawImage(M.cv, ox, oz, ex - ox, ex - ox);
  if (M.chart && M.lines) {
    // courbes : segments en coordonnées du monde, tracés nets à la taille de l'écran
    const k = 0.5 * S / vh, ox2 = S / 2 - vx * k, oz2 = S / 2 - vz * k, lw = Math.max(1, S / 700);
    g.lineCap = 'round';
    for (const ln of M.lines) {
      const a = ln.segs; if (!a.length) continue;
      g.strokeStyle = ln.col; g.lineWidth = ln.w * lw * (big ? 1 : 1.4); g.beginPath();
      for (let i = 0; i < a.length; i += 4) { g.moveTo(ox2 + a[i] * k, oz2 + a[i + 1] * k); g.lineTo(ox2 + a[i + 2] * k, oz2 + a[i + 3] * k); }
      g.stroke();
    }
  }
  // lacs d'eau douce (disques, au-dessus du relief peint)
  if (M.lakes && M.lakes.length) {
    const k = 0.5 * S / vh;
    for (const L of M.lakes) {
      const [lx, lz] = w2m(L.x, L.z), rr = L.r * k, P = lakePoly(L);
      g.beginPath(); for (let i = 0; i < P.length; i += 2) { const [px, pz] = w2m(P[i], P[i + 1]); if (i) g.lineTo(px, pz); else g.moveTo(px, pz); } g.closePath();
      g.fillStyle = M.chart ? '#cfe8f5' : '#4f9cc0'; g.fill();
      g.lineWidth = Math.max(1, S / 600) * (big ? 1 : 1.5); g.strokeStyle = M.chart ? 'rgba(52,104,156,.9)' : 'rgba(30,70,100,.6)'; g.stroke();
      if (M.chart && big && rr > 8) { g.fillStyle = 'rgba(30,60,110,.85)'; g.font = `italic 500 ${S * 0.014}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(`${Math.round(L.L)} m`, lx, lz); }
    }
  }
  if (M.chart) {
    // sondes (en mètres, décimale en indice sous 20 m) et sommets cotés, dessinés nets à la taille de l'écran
    const fs = big ? S * 0.018 : S * 0.046;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const o of M.snd) {
      const [mx, mz] = w2m(o.x, o.z); if (mx < -20 || mz < -20 || mx > S + 20 || mz > S + 20) continue;
      const n = Math.floor(o.d), dec = Math.floor((o.d - n) * 10);
      g.fillStyle = 'rgba(12,30,58,.92)'; g.strokeStyle = 'rgba(240,248,253,.75)'; g.lineWidth = fs * 0.28; g.lineJoin = 'round';   // encre foncée, liseré clair : lisible sur toutes les teintes g.font = `italic 500 ${fs}px Georgia, 'Times New Roman', serif`;
      g.strokeText(String(n), mx, mz); g.fillText(String(n), mx, mz);
      if (o.d < 20) { const w = g.measureText(String(n)).width; g.font = `italic 500 ${fs * 0.68}px Georgia, serif`; g.strokeText(String(dec), mx + w * 0.5 + fs * 0.25, mz + fs * 0.3); g.fillText(String(dec), mx + w * 0.5 + fs * 0.25, mz + fs * 0.3); }
    }
    g.font = `500 ${fs * 0.95}px Georgia, serif`; g.fillStyle = 'rgba(110,72,36,.9)';
    for (const o of M.peaks) { const [mx, mz] = w2m(o.x, o.z); g.beginPath(); g.arc(mx, mz, fs * 0.16, 0, TAU); g.fill(); g.fillText(String(Math.round(o.h)), mx, mz - fs * 0.75); }
    if (big) {   // échelle
      const m = 500, w = m / vh * 0.5 * S, x0 = S / 2 - w / 2, y0 = S * 0.9;
      g.fillStyle = 'rgba(30,40,60,.85)'; g.fillRect(x0, y0, w, S * 0.004); g.fillRect(x0, y0 - S * 0.008, S * 0.003, S * 0.012); g.fillRect(x0 + w, y0 - S * 0.008, S * 0.003, S * 0.012);
      g.font = `500 ${S * 0.014}px Georgia, serif`; g.fillText('500 m', S / 2, y0 - S * 0.014);
    }
  }
  // (lieux non signalés sur la carte : ni noms ni icônes)
  { // voilier vu du dessus : coque effilée cerclée de sombre, sillage, mât et bôme orientée comme la voile
    const [bx, bz] = w2m(BOAT.x, BOAT.z), u = S * 0.012; g.save(); g.translate(bx, bz); g.rotate(-BOAT.yaw); g.lineJoin = g.lineCap = 'round';
    if (Math.abs(BOAT.speed) > 0.3) { g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = u * 0.35; g.beginPath(); g.moveTo(-u * 0.6, u * 1.5); g.lineTo(-u * 1.3, u * 3.4); g.moveTo(u * 0.6, u * 1.5); g.lineTo(u * 1.3, u * 3.4); g.stroke(); }
    g.beginPath(); g.moveTo(0, -u * 2); g.bezierCurveTo(u * 1.05, -u * 0.9, u * 1.0, u * 0.9, u * 0.62, u * 1.55); g.lineTo(-u * 0.62, u * 1.55); g.bezierCurveTo(-u * 1.0, u * 0.9, -u * 1.05, -u * 0.9, 0, -u * 2); g.closePath();
    g.fillStyle = '#fbf8f0'; g.fill(); g.strokeStyle = '#16324a'; g.lineWidth = u * 0.3; g.stroke();
    g.strokeStyle = '#c7372f'; g.lineWidth = u * 0.28; g.beginPath(); g.moveTo(0, -u * 0.55); g.lineTo(Math.sin(BOAT.boom || 0) * u * 1.6, -u * 0.55 + Math.cos(BOAT.boom || 0) * u * 1.6); g.stroke();   // bôme
    g.fillStyle = '#16324a'; g.beginPath(); g.arc(0, -u * 0.55, u * 0.28, 0, TAU); g.fill();   // mât
    g.restore(); }
  const [px, pz] = w2m(P.x, P.z);
  g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = S * 0.006; g.beginPath(); g.moveTo(px, pz); g.lineTo(px - Math.sin(camYaw) * S * 0.07, pz - Math.cos(camYaw) * S * 0.07); g.stroke();
  g.fillStyle = '#e8463a'; g.beginPath(); g.arc(px, pz, S * (big ? 0.012 : 0.03), 0, TAU); g.fill();
  g.restore();
}
// noms des lieux, façon carte marine : symbole à l'emplacement, nom au-dessus avec un liseré ;
// à terre en petites capitales espacées, en mer en italique bleu
function drawPlaceNames(g, S, w2m, chart) {
  const fs = S * 0.021, halo = chart ? 'rgba(252,249,240,.92)' : 'rgba(16,34,52,.62)';
  const ink = { land: chart ? '#3a2e1e' : '#fbf6ea', sea: chart ? '#1e4f86' : '#e6f4ff' };
  const sym = (k, x, y) => {
    const r = S * 0.0095; g.save(); g.translate(x, y); g.lineWidth = S * 0.0028; g.lineCap = 'round';
    g.strokeStyle = halo; g.fillStyle = halo;
    const draw = (stroke, fill) => {
      g.strokeStyle = stroke; g.fillStyle = fill;
      if (k === 'chapelle') { g.beginPath(); g.moveTo(0, -r * 1.5); g.lineTo(0, r * 1.5); g.moveTo(-r * 0.9, -r * 0.5); g.lineTo(r * 0.9, -r * 0.5); g.stroke(); }
      else if (k === 'phare') { g.beginPath(); g.arc(0, 0, r * 0.55, 0, TAU); g.fill(); g.beginPath(); for (let a = 0; a < 8; a++) { const c = Math.cos(a * Math.PI / 4), s2 = Math.sin(a * Math.PI / 4); g.moveTo(c * r * 0.9, s2 * r * 0.9); g.lineTo(c * r * 1.6, s2 * r * 1.6); } g.stroke(); }
      else if (k === 'crique') { g.beginPath(); g.moveTo(0, -r * 1.3); g.lineTo(0, r * 1.2); g.moveTo(-r * 0.7, -r * 0.6); g.lineTo(r * 0.7, -r * 0.6); g.moveTo(-r * 1.1, r * 0.3); g.quadraticCurveTo(-r * 0.9, r * 1.5, 0, r * 1.3); g.quadraticCurveTo(r * 0.9, r * 1.5, r * 1.1, r * 0.3); g.stroke(); g.beginPath(); g.arc(0, -r * 1.55, r * 0.3, 0, TAU); g.stroke(); }
      else if (k === 'epave') { g.beginPath(); g.moveTo(-r * 1.5, 0); g.lineTo(r * 1.5, 0); for (const dx of [-0.75, 0, 0.75]) { g.moveTo(dx * r, -r * 0.8); g.lineTo(dx * r, r * 0.8); } g.stroke(); }
      else if (k === 'arche') { g.beginPath(); g.arc(0, r * 0.6, r * 1.1, Math.PI, 0); g.stroke(); g.beginPath(); g.moveTo(-r * 1.5, r * 0.6); g.lineTo(r * 1.5, r * 0.6); g.stroke(); }
    };
    g.lineWidth = S * 0.0075; draw(halo, halo); g.lineWidth = S * 0.0028; draw(k === 'epave' || k === 'arche' ? ink.sea : ink.land, k === 'phare' ? (chart ? '#c0367a' : '#ffd35a') : ink.land);
    g.restore();
  };
  const label = (txt, x, y, sea) => {
    g.font = sea ? `italic 500 ${fs * 1.05}px Georgia, 'Times New Roman', serif` : `600 ${fs * 0.86}px Georgia, 'Times New Roman', serif`;
    try { g.letterSpacing = sea ? '0.02em' : '0.16em'; } catch (e) {}
    const t = sea ? txt : txt.toUpperCase();
    g.textAlign = 'center'; g.textBaseline = 'bottom'; g.lineJoin = 'round';
    g.lineWidth = fs * 0.34; g.strokeStyle = halo; g.strokeText(t, x, y);
    g.fillStyle = sea ? ink.sea : ink.land; g.fillText(t, x, y);
    try { g.letterSpacing = '0px'; } catch (e) {}
  };
  for (const [n, k, s2, sea] of [['Crique', 'crique', SITE.beach, false], ['Chapelle', 'chapelle', SITE.chapel, false], ['Phare', 'phare', SITE.lighthouse, false], ['Épave', 'epave', SITE.wreck, true], ['Arche', 'arche', SITE.arch, true]]) {
    if (!s2) continue; const [mx, mz] = w2m(s2.x, s2.z);
    sym(k, mx, mz);   // icônes seules, sans nom
  }
}
function toggleBigMap() { $('bigmap').classList.toggle('on'); if ($('bigmap').classList.contains('on')) { MAPS.big = null; startMapJob('big', Math.round(P.x), Math.round(P.z), BIGMAP_HALF, 480); $('seedLbl').textContent = 'Graine ' + SEED; } }
function closeBigMap() { $('bigmap').classList.remove('on'); }
let toastT = null;
function toast(msg, sec = 4) { const el = $('toast'); el.textContent = msg; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), sec * 1000); }
const fmtT = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function showDiveSummary(d) { if (!d || d.t < 2) return; toast(`Plongée : −${d.max.toFixed(1).replace('.', ',')} m · ${fmtT(d.t)}`, 5); }
function setupUI() {
  document.body.classList.toggle('admin', ADMIN);
  // chaque réglage retient sa valeur de départ (bouton « Réglages par défaut »)
  const bind = (id, get, set, fmt) => { const el = $(id), out = $(id + 'v'); el.value = get(); const upd = () => { set(+el.value); if (out) out.textContent = fmt(+el.value); }; el.addEventListener('input', upd); upd(); UIDEF.push({ el, v: el.value, upd }); return upd; };
  const check = (id, get, set) => { const el = $(id); el.checked = get(); const upd = () => set(el.checked); el.addEventListener('change', upd); UIDEF.push({ el, c: el.checked, upd }); return upd; };
  bind('sHour', () => TIME.h, v => TIME.h = v, v => `${Math.floor(v)}h${String(Math.floor((v % 1) * 60)).padStart(2, '0')}`);
  check('sRun', () => TIME.run, v => TIME.run = v);
  bind('sTSpeed', () => TSPEEDS.indexOf(1), v => TIME.speed = TSPEEDS[v] / 60, v => TSPEEDS[v] < 1 ? `1 h / ${Math.round(1 / TSPEEDS[v])} min` : `${TSPEEDS[v]} h / min`);
  setupWeatherUI();
  bind('sSea', () => SEA.level, v => { SEA.level = v; syncWaveUniforms(); }, v => ['calme', 'belle', 'peu agitée', 'agitée'][Math.min(3, Math.floor(v / 0.55))]);
  bind('sWind', () => WIND.base, v => WIND.base = v, v => `${Math.round(v * 1.94)} nds`);
  bind('sWDir', () => windFrom(), v => setWindFrom(v), v => `${compass(v)} ${v}°`);
  bind('sBreath', () => BREATH.k, v => BREATH.k = v, v => v < 0.85 ? 'débutant' : v < 1.4 ? 'confirmé' : 'apnéiste');
  bind('sNeutral', () => Math.round(neutralDepth()), v => DIVE.W = (DIVE.VL + DIVE.VN) / (1 + v / 10), v => `${v} m`);
  check('sO2', () => DBG.o2, v => DBG.o2 = v);
  check('sFree', () => DBG.free, v => setFreeCam(v));
  bind('sFreeV', () => DBG.freeV, v => DBG.freeV = v, v => `×${v}`);
  check('sFollow', () => !!DBG.follow, v => { DBG.follow = v; });
  check('sZoom', () => DBG.zoom, v => { DBG.zoom = v; CAMLIM.min = v ? 1.5 : 10; CAMLIM.max = v ? 600 : 90; camDistT = clamp(camDistT, CAMLIM.min, CAMLIM.max); });
  bind('sFov', () => camera.fov, v => { camera.fov = v; camera.updateProjectionMatrix(); }, v => `${v}°`);
  check('sStats', () => DBG.stats, v => { DBG.stats = v; renderer.info.autoReset = !v; $('stats').classList.toggle('on', v); });
  bind('sPixel', () => S.pixel, v => S.pixel = v, v => v + ' px');
  bind('sTilt', () => S.tilt, v => S.tilt = v, v => Math.round(v * 100) + ' %');
  bind('sRays', () => S.rays, v => S.rays = v, v => Math.round(v * 100) + ' %');
  bind('sOutline', () => S.outline, v => S.outline = v, v => Math.round(v * 100) + ' %');
  bind('sSat', () => S.sat, v => S.sat = v, v => Math.round(v * 100) + ' %');
  $('sChart').value = MAPCFG.chart ? 'marine' : 'relief';
  $('sChart').addEventListener('change', e => { MAPCFG.chart = e.target.value === 'marine'; try { localStorage.setItem('escale.carte', e.target.value); } catch (er) {} MAPS.mini = null; MAPS.miniNext = null; if ($('bigmap').classList.contains('on')) { MAPS.big = null; startMapJob('big', Math.round(P.x), Math.round(P.z), BIGMAP_HALF, 480); } });
  bind('sVol', () => audio.vol, v => audio.setVol(v), v => Math.round(v * 100) + ' %');
  // graine du monde : on recharge la page avec ?graine=…
  $('sSeed').value = SEED;
  const go = v => { const u = new URL(location.href); u.searchParams.set('graine', v); location.href = u.toString(); };
  $('sSeed').addEventListener('change', e => { const v = parseInt(e.target.value, 10); if (Number.isFinite(v)) go(v); });
  $('bNew').addEventListener('click', () => go(Math.floor(Math.random() * 99999)));
  setupAdmin(); setupLog(); setupSettings();
  $('introGo').addEventListener('click', closeIntro); $('introX').addEventListener('click', closeIntro);
  for (const [id, h] of [['slMorning', 7], ['slNoon', 12], ['slEvening', 19]]) $(id).addEventListener('click', () => sleepTo(h));
  $('slCancel').addEventListener('click', closeSleep); $('sleep').addEventListener('click', e => { if (e.target.id === 'sleep') closeSleep(); });
  $('intro').addEventListener('click', e => { if (e.target.id === 'intro') closeIntro(); });
  $('tGo').addEventListener('click', startFromTitle);
  $('tHelp').addEventListener('click', () => openIntro());
  $('title').addEventListener('click', () => { $('ui').classList.toggle('closed'); $('ui').classList.toggle('opened'); });
  $('minimap').addEventListener('click', toggleBigMap);
  $('bigcv').addEventListener('dblclick', e => {
    const M = MAPS.big; if (!M) return;
    const r = e.target.getBoundingClientRect(), x = M.cx + ((e.clientX - r.left) / r.width - 0.5) * 2 * M.half, z = M.cz + ((e.clientY - r.top) / r.height - 0.5) * 2 * M.half;
    teleport(x, z); closeBigMap(); placeCamera(0, true);
  });
  $('bigmap').addEventListener('click', e => { if (e.target.id === 'bigmap') closeBigMap(); });
  $('act').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; audio.start(); b.dataset.k === '2' ? action2() : action(); });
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
// ── météo (admin) : un bouton par temps + « Auto » (évolue quand le temps passe)
function setupWeatherUI() {
  const box = $('wxBtns'); if (!box) return;
  for (const k of [...Object.keys(WEATHERS), 'auto']) {
    const b = document.createElement('button'); b.dataset.w = k; b.textContent = k === 'auto' ? 'Auto' : WEATHERS[k].n;
    b.title = k === 'auto' ? 'La météo change toute seule quand le temps passe (toutes les 4 h de jeu)' : '';
    b.addEventListener('click', () => {
      if (k === 'auto') { METEO.auto = !METEO.auto; METEO.slot = null; syncWeatherUI(); toast(METEO.auto ? 'Météo automatique (quand le temps passe)' : 'Météo figée'); return; }
      setWeather(k, { auto: false }); toast(WEATHERS[k].n);
    });
    box.appendChild(b);
  }
  syncWeatherUI();
}
function syncWeatherUI() { for (const b of document.querySelectorAll('#wxBtns button')) b.classList.toggle('on', b.dataset.w === 'auto' ? METEO.auto : b.dataset.w === METEO.k); }
let lastMode = '', wxT = 0;
// ── récapitulatif : date du jeu (part d'aujourd'hui, avance quand l'heure passe minuit), heure, ciel, vent, mer
const WX = { day: 0, lastH: TIME.h, t0: (() => { const d = new Date(); d.setHours(12, 0, 0, 0); return d.getTime(); })() };
const BEAUFORT = [1, 4, 7, 11, 17, 22, 28, 34, 41, 48, 56, 64];
const SEA_T = [14, 13, 14, 15, 18, 22, 25, 26, 24, 21, 18, 15];   // eau de surface en Méditerranée, par mois (°C)
const ICO = {
  sun: '<circle cx="20" cy="20" r="7.5" fill="#f2b33d"/><g stroke="#f2b33d" stroke-width="2.4" stroke-linecap="round">' + [0, 45, 90, 135, 180, 225, 270, 315].map(a => { const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180); return `<line x1="${20 + c * 11.5}" y1="${20 + s * 11.5}" x2="${20 + c * 15.5}" y2="${20 + s * 15.5}"/>`; }).join('') + '</g>',
  low: '<path d="M6 27 A14 14 0 0 1 34 27Z" fill="#f29a4a"/><line x1="3" y1="29.5" x2="37" y2="29.5" stroke="#2a7fb0" stroke-width="2.4" stroke-linecap="round"/><line x1="9" y1="34" x2="31" y2="34" stroke="#2a7fb0" stroke-width="2" stroke-linecap="round" opacity=".5"/>',
  moon: '<path d="M25 7 A13 13 0 1 0 33 27 A10.5 10.5 0 1 1 25 7Z" fill="#8ea6d8"/><circle cx="9" cy="10" r="1.2" fill="#8ea6d8"/><circle cx="31" cy="12" r="1" fill="#8ea6d8"/>',
};
// nuages pour les icônes de météo (boîte 40 × 40)
const cloudSvg = (dx, dy, sc, fill, stroke) => `<path transform="translate(${dx} ${dy}) scale(${sc})" d="M11 30 a7 7 0 0 1 0.5 -14 a9 9 0 0 1 17 2.5 a6 6 0 0 1 1 11.5Z" fill="${fill}" stroke="${stroke}" stroke-width="${2 / sc}" stroke-linejoin="round"/>`;
const smallSun = '<circle cx="26" cy="13" r="6.5" fill="#f2b33d"/><g stroke="#f2b33d" stroke-width="2" stroke-linecap="round">' + [200, 245, 290, 335, 20, 65, 110].map(a => { const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180); return `<line x1="${26 + c * 9.5}" y1="${13 + s * 9.5}" x2="${26 + c * 12.5}" y2="${13 + s * 12.5}"/>`; }).join('') + '</g>';
const smallMoon = '<path d="M27 5 A9 9 0 1 0 34 20 A7 7 0 1 1 27 5Z" fill="#8ea6d8"/>';
Object.assign(ICO, {
  nuages: smallSun + cloudSvg(-3, 4, 1, '#eef2f6', '#8796a5'),
  nuagesN: smallMoon + cloudSvg(-3, 4, 1, '#c9d2de', '#6f7f95'),
  voile: '<g opacity=".75">' + ICO.sun + '</g><g stroke="#9fb0c0" stroke-width="2.4" stroke-linecap="round"><line x1="4" y1="24" x2="36" y2="24"/><line x1="9" y1="30" x2="31" y2="30"/></g>',
  voileN: '<g opacity=".7">' + ICO.moon + '</g><g stroke="#8a97ab" stroke-width="2.4" stroke-linecap="round"><line x1="4" y1="26" x2="36" y2="26"/><line x1="9" y1="32" x2="31" y2="32"/></g>',
  couvert: cloudSvg(4, -5, 0.85, '#c8d0d8', '#7d8a98') + cloudSvg(-2, 3, 1, '#dfe5eb', '#7d8a98'),
  pluie: cloudSvg(-1, -4, 1, '#cdd5dd', '#6f7d8c') + '<g stroke="#3d8fc8" stroke-width="2.2" stroke-linecap="round"><line x1="13" y1="30" x2="11" y2="36"/><line x1="20" y1="30" x2="18" y2="36"/><line x1="27" y1="30" x2="25" y2="36"/></g>',
  orage: cloudSvg(-1, -5, 1, '#8f99a6', '#4f5a68') + '<path d="M21 24 L15 33 H20 L17 39 L26 29 H21 L24 24Z" fill="#f2c53d" stroke="#c98d12" stroke-width="1" stroke-linejoin="round"/>',
  brume: '<g stroke="#9aa8b6" stroke-width="2.6" stroke-linecap="round"><line x1="6" y1="12" x2="30" y2="12"/><line x1="10" y1="19" x2="35" y2="19"/><line x1="4" y1="26" x2="28" y2="26"/><line x1="12" y1="33" x2="34" y2="33"/></g>',
  mistral: '<g fill="none" stroke="#3d8fc8" stroke-width="2.4" stroke-linecap="round"><path d="M4 15 H24 a4.5 4.5 0 1 0 -4.5 -4.5"/><path d="M4 22 H31 a4.5 4.5 0 1 1 -4.5 4.5"/><path d="M8 29 H18"/></g>',
});
const AIR_T = [12, 12, 14, 16, 20, 24, 27, 27, 24, 20, 16, 13];   // air, moyenne par mois (°C) ; ±4° entre l'aube et 15 h
const SEA_ICO = [   // calme, belle, peu agitée, agitée
  '<path d="M1.5 9.5 q3.25 -1 6.5 0 t6.5 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  '<path d="M1 6.5 q3.5 -2.4 7 0 t7 0 M1 11 q3.5 -2.4 7 0 t7 0" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  '<path d="M1 6 q2.3 -4 4.6 0 t4.6 0 t4.6 0 M1 11.5 q2.3 -4 4.6 0 t4.6 0 t4.6 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  '<path d="M1 12.5 C3 12.5 4 5 8.5 3.5 C12 2.5 14.5 5 13.5 7.5 C12.8 5.8 10.5 5.5 9.6 7.2 C8.6 9.2 10.5 11.5 15 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
];
const SEA_TXT = ['calme', 'belle', 'peu agitée', 'agitée'];
const pad2 = n => String(n).padStart(2, '0');
function updateWx() {
  if (TIME.h < WX.lastH - 12) WX.day++; WX.lastH = TIME.h;
  const d = new Date(WX.t0 + WX.day * 864e5), mo = d.getMonth();
  $('wxD').textContent = `${pad2(d.getDate())}/${pad2(mo + 1)}/${d.getFullYear()}`;
  $('wxH').textContent = `${pad2(Math.floor(TIME.h))}:${pad2(Math.floor((TIME.h % 1) * 60))}`;
  const air = Math.round(AIR_T[mo] + METEO.c.dT + 4 * (1 - 0.6 * METEO.c.cover) * Math.cos((TIME.h - 15) / 24 * Math.PI * 2));
  const nt = LIGHT.night > 0.5, wk = METEO.k;
  const k = wk === 'beau' ? (nt ? 'moon' : LIGHT.elev < 8 ? 'low' : 'sun') : (wk === 'nuages' || wk === 'voile') && nt ? wk + 'N' : wk === 'mistral' && nt ? 'moon' : wk;
  if ($('wxIco').dataset.k !== k) { $('wxIco').dataset.k = k; $('wxIco').innerHTML = ICO[k]; }
  const wTxt = wk === 'beau' ? (k === 'moon' ? 'Nuit claire' : k === 'low' ? 'Soleil bas' : 'Grand soleil') : WEATHERS[wk].n;
  $('wxAir').textContent = air + '°'; $('cAir').title = `${wTxt}, ${air} °C dans l’air`;
  const kn = WIND.base * 1.94, bf = BEAUFORT.findIndex(v => kn < v), f = bf < 0 ? 12 : bf, from = windFrom();
  $('wxKn').textContent = Math.round(kn); $('cWind').title = `Vent de ${compass(from)}, ${Math.round(kn)} nœuds, force ${f}`;
  const sl = Math.min(3, Math.floor(SEA.level / 0.55));
  if ($('wxSeaIco').dataset.k !== String(sl)) { $('wxSeaIco').dataset.k = sl; $('wxSeaIco').innerHTML = SEA_ICO[sl]; }
  $('wxT').textContent = SEA_T[mo] + '°'; $('cSea').title = `Mer ${SEA_TXT[sl]}, eau à ${SEA_T[mo]} °C`;
  const w = $('wx').offsetWidth, h = $('wx').offsetHeight; if (w && (w !== WX.w || h !== WX.h)) { WX.w = w; WX.h = h; $('left').style.setProperty('--wxw', w + 'px'); $('left').style.setProperty('--wxh', h + 'px'); }
}
// ── dormir : choix de l'heure du réveil, fondu au noir, le temps avance (jour suivant si besoin)
const sleepOn = () => $('sleep').classList.contains('on');
function openSleep() { $('sleep').classList.add('on'); }
function closeSleep() { $('sleep').classList.remove('on'); }
function sleepTo(h) {
  closeSleep(); const f = $('fade'); f.classList.add('on');
  setTimeout(() => {
    if (h <= TIME.h + 0.25) WX.day++;            // on se réveille le lendemain
    TIME.h = h; WX.lastH = h; updateLight(0); renderer.shadowMap.needsUpdate = true; P.o2 = 1;
    setTimeout(() => { f.classList.remove('on'); toast(h < 10 ? 'Bonjour ! Le jour se lève sur la crique.' : h < 15 ? 'Une bonne sieste… il est midi.' : 'Réveil en fin de journée. Belle lumière du soir.', 5); }, 700);
  }, 1100);
}
// ── réglages (roue crantée en haut à droite de la carte infos) : son, graine, revoir l'intro
function setupSettings() {
  const p = $('setp'), g = $('gear'), vol = $('pVol'), seed = $('pSeed');
  const showVol = () => { vol.value = audio.vol; $('pVolv').textContent = Math.round(audio.vol * 100) + ' %'; p.classList.toggle('muted', audio.muted); $('pMute').title = audio.muted ? 'Remettre le son' : 'Couper le son'; };
  g.addEventListener('click', e => { e.stopPropagation(); setOn() ? closeSettings() : openSettings(); });
  vol.addEventListener('input', () => { audio.setVol(+vol.value); if (audio.muted && +vol.value > 0) audio.setMuted(false); if ($('sVol')) { $('sVol').value = vol.value; $('sVolv').textContent = Math.round(vol.value * 100) + ' %'; } showVol(); });
  $('pMute').addEventListener('click', () => { audio.start(); audio.setMuted(!audio.muted); showVol(); });
  const go = v => { const u = new URL(location.href); u.searchParams.set('graine', v); location.href = u.toString(); };
  const apply = () => { const v = parseInt(seed.value, 10); if (Number.isFinite(v) && v !== SEED) go(Math.max(0, v)); else closeSettings(); };
  $('pSeedGo').addEventListener('click', apply);
  seed.addEventListener('keydown', e => { if (e.key === 'Enter') apply(); else if (e.key === 'Escape') { seed.blur(); closeSettings(); } });
  $('pSeedRnd').addEventListener('click', () => go(Math.floor(Math.random() * 99999)));
  $('pHelp').addEventListener('click', () => { closeSettings(); openIntro(); });
  const QN = { auto: 'S’ajuste toute seule si l’image saccade.', haute: 'Image nette, ombres fines. Pour un ordinateur récent.', moyenne: 'Image un peu plus douce, ombres moins souvent recalculées.', basse: 'Pour les téléphones et les vieux portables : pixels plus gros, ombres plus simples.' };
  const showQual = () => { $('pQual').querySelectorAll('button').forEach(b => { const on = b.dataset.q === qualMode; b.classList.toggle('on', on); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', on); }); $('pQualN').textContent = QN[qualMode] + (qualMode === 'auto' ? ` (actuellement ${Math.round(S.quality * 100)} %)` : ''); };
  $('pQual').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; setQuality(b.dataset.q); showQual(); });
  addEventListener('pointerdown', e => { if (setOn() && !p.contains(e.target) && !g.contains(e.target)) closeSettings(); }, true);
  openSettings.sync = () => { showVol(); showQual(); seed.value = SEED; };
}
function openSettings() {
  const p = $('setp'), g = $('gear'); openSettings.sync && openSettings.sync();
  const card = [...$('left').children].find(el => el !== g && el.offsetParent !== null);
  const r = (card || g).getBoundingClientRect();
  p.style.top = (r.bottom + 8) + 'px'; p.style.left = r.left + 'px'; if (card) p.style.width = r.width + 'px';   // même largeur que la carte infos
  p.classList.add('on'); g.classList.add('on'); g.setAttribute('aria-expanded', 'true');
}
function closeSettings() { $('setp').classList.remove('on'); $('gear').classList.remove('on'); $('gear').setAttribute('aria-expanded', 'false'); }
const setOn = () => $('setp').classList.contains('on');
// ── écran titre : « Débarquer » lance la descente de la caméra ; l'aide s'ouvre à la première visite
function startFromTitle() {
  if (!TITLE.on) return;
  closeIntro(true); leaveTitle(); audio.start();
  $('titre').classList.add('out');
  setTimeout(() => { document.body.classList.remove('titre'); $('titre').style.display = 'none'; }, 1300);
  let first = false; try { first = !localStorage.getItem('escale.intro'); } catch (e) { first = true; }
  setTimeout(() => { if (first) openIntro(); else toast('Bienvenue dans la crique. Le voilier attend au bout du ponton.', 6); }, 3500);
}
// ── écran d'intro (première visite, puis H ou la roue crantée)
function openIntro() { $('intro').classList.add('on'); }
function closeIntro(silent) { if (!$('intro').classList.contains('on')) return; $('intro').classList.remove('on'); if (silent === true) return; if (TITLE.on) { try { localStorage.setItem('escale.intro', '1'); } catch (e) {} return; } if (!closeIntro.done) { closeIntro.done = true; setTimeout(() => toast('Bienvenue dans la crique. Le voilier attend au bout du ponton.', 6), 400); } try { localStorage.setItem('escale.intro', '1'); } catch (e) {} }
const introOn = () => $('intro').classList.contains('on');
function updateHUD(dt) {
  const m = P.mode;
  if (m !== lastMode) { lastMode = m; document.body.dataset.mode = m; }
  { const nt = LIGHT.night > 0.5; if (nt !== document.body.classList.contains('night')) document.body.classList.toggle('night', nt); }
  if (m !== 'swim' && m !== 'dive' && m !== 'black' && (wxT -= dt) <= 0) { wxT = 0.5; updateWx(); }
  // rose : en haut = devant la caméra (ou l'étrave à la barre) ; le nord tourne avec la vue, la flèche du vent aussi
  { const up = m === 'boat' ? Math.atan2(-Math.sin(BOAT.yaw), Math.cos(BOAT.yaw)) * 180 / Math.PI : Math.atan2(-Math.sin(camYaw), Math.cos(camYaw)) * 180 / Math.PI;
    $('roseN').style.transform = `rotate(${-up}deg)`; $('wxArrow').style.transform = `rotate(${windFrom() + 180 - up}deg)`; }
  const a = actionLabel(); const act = $('act');
  { const a2 = action2Label(), key = a + '|' + a2;   // second bouton (au mouillage : lever l'ancre)
    if (key !== act.dataset.key) { act.dataset.key = key; act.innerHTML = (a ? `<button data-k="1"><kbd>Entrée</kbd> ${a}</button>` : '') + (a2 ? `<button data-k="2"><kbd>R</kbd> ${a2}</button>` : ''); }
    act.style.display = a || a2 ? 'flex' : 'none'; }
  // ordinateur d'apnée
  if (m === 'swim' || m === 'dive' || m === 'black') {
    const depth = Math.max(0, seaLevel(P.x, P.z) - P.y), o2 = clamp(P.o2);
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

// ──── 13b-admin.js
// ════════════════════════════════════════════════════════════════════
//  Panneau d'admin / debug : sections pliables (mémorisées), téléportation, caméra libre,
//  oxygène infini, lest, infos à l'écran, retour aux réglages par défaut.
// ════════════════════════════════════════════════════════════════════
const DBG = { free: false, freeV: 1, zoom: false, o2: false, stats: false };
const FREECAM = V();
const UIDEF = [];                                   // réglages du panneau et leur valeur de départ
const TSPEEDS = [0.25, 0.5, 1, 2, 5, 10, 30];       // heures de jeu par minute
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
const compass = deg => COMPASS[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
// le vent : WIND.a0 = direction VERS laquelle il souffle (plan xz, nord = −z) ; le panneau parle d'où il vient
const windFrom = () => Math.round(((Math.atan2(-Math.cos(WIND.a0), Math.sin(WIND.a0)) * 180 / Math.PI) + 360) % 360);
function setWindFrom(deg) { const b = deg * Math.PI / 180; WIND.a0 = Math.atan2(Math.cos(b), -Math.sin(b)); }
const neutralDepth = () => 10 * ((DIVE.VL + DIVE.VN) / DIVE.W - 1);
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

function setFreeCam(on) {
  DBG.free = on; $('sFree').checked = on;
  if (on) { FREECAM.copy(camTarget); moveTo = null; toast('Caméra libre · flèches : avancer · Espace / Maj : descendre / monter · F : revenir', 5); }
  document.body.classList.toggle('freecam', on);
}
// en caméra libre, le personnage reste où il est ; les flèches déplacent le point visé
function updateFreeCam(dt) {
  const inp = moveInput(), sp = (8 + camDist * 0.6) * DBG.freeV * (K('ShiftLeft', 'ShiftRight') && inp ? 2.5 : 1);
  if (inp) { FREECAM.x += inp.x * inp.l * sp * dt; FREECAM.z += inp.z * inp.l * sp * dt; }
  if (K('Space') || touchBtn.down) FREECAM.y -= sp * 0.5 * dt;
  if ((K('ShiftLeft', 'ShiftRight') && !inp) || touchBtn.up) FREECAM.y += sp * 0.5 * dt;
  FREECAM.y = Math.max(FREECAM.y, terrainH(FREECAM.x, FREECAM.z) + 0.6);
  updateBoat(dt, U.wfTime.value, P.mode === 'boat' ? { rudder: 0, sheet: 0 } : null);
  updateRings(); updateBubbles(dt);
}
function updateAdmin(dt) {
  if (DBG.o2 && P.mode !== 'black') P.o2 = 1;
  // le curseur d'heure suit le temps qui passe (quand le panneau est ouvert)
  if (TIME.run && (frameN & 7) === 0) { const el = $('sHour'); if (document.activeElement !== el) { el.value = TIME.h; $('sHourv').textContent = `${Math.floor(TIME.h)}h${String(Math.floor((TIME.h % 1) * 60)).padStart(2, '0')}`; } }
  $('bDive').disabled = P.mode !== 'swim'; $('bBoard').disabled = P.mode === 'boat';
}
let statT = 0, statN = 0, statFps = 0;
function updateStats(dt) {
  statT += dt; statN++; if (statT < 0.25) return;
  statFps = statN / statT; statT = statN = 0;
  const t = DBG.free ? FREECAM : P, g = terrainH(t.x, t.z), w = waterH(t.x, t.z);
  const ri = renderer.info.render, mem = renderer.info.memory;
  $('stats').textContent = [
    `${statFps.toFixed(0).padStart(3)} i/s · qualité ${Math.round(S.quality * 100)} %`,
    `x ${t.x.toFixed(1)}  z ${t.z.toFixed(1)}  y ${t.y.toFixed(1)}`,
    `sol ${g.toFixed(1)} m · ${t.y < w ? 'prof. ' + (w - t.y).toFixed(1) + ' m' : 'surface'}`,
    `mode ${DBG.free ? 'caméra libre (' + P.mode + ')' : P.mode} · O₂ ${Math.round(P.o2 * 100)} %`,
    `vent ${Math.round(WIND.s * 1.94)} nds du ${compass(windFrom())} · houle ${SEA.level.toFixed(2)}`,
    `bateau ${(Math.abs(BOAT.speed) * 1.944).toFixed(1)} nds · ${BOAT.moored ? 'amarré' : BOAT.anchored ? 'mouillé' : 'libre'}`,
    `caméra ${camDist.toFixed(0)} m · ${camera.fov}°`,
    `appels ${ri.calls} · tri. ${(ri.triangles / 1000).toFixed(0)} k · géo ${mem.geometries}`,
  ].join('\n');
}
// l'île à biome la plus proche d'un type donné
function findBiome(type) {
  const i0 = Math.floor(P.x / CB), j0 = Math.floor(P.z / CB); let best = null, bd = 1e12;
  for (let r = 0; r <= 8; r++) for (let i = i0 - r; i <= i0 + r; i++) for (let j = j0 - r; j <= j0 + r; j++) {
    if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r) continue;
    const it = biomeCell(i, j); if (!it || it.type !== type) continue;
    const d = Math.hypot(it.x - P.x, it.z - P.z); if (d < bd) { bd = d; best = it; }
  }
  return best;
}
// le bateau vient près du joueur, dans au moins 1,2 m d'eau, sans rocher
function boatHere() {
  if (P.mode === 'boat') return;
  for (let r = 6; r < 80; r += 1.5) for (let a = 0; a < TAU; a += 0.35) {
    const x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r;
    if (terrainH(x, z) < -1.2 && !collides(x, z, 2.2)) {
      Object.assign(BOAT, { x, z, vx: 0, vz: 0, rot: 0, anchored: true, moored: false, anchorX: x, anchorZ: z, yaw: Math.atan2(-(P.x - x), -(P.z - z)) });
      toast('Le voilier est au mouillage, tout près.'); return;
    }
  }
  toast('Pas assez d’eau par ici pour le bateau.');
}
function setupAdmin() {
  // sections pliables : on retient lesquelles sont ouvertes
  const open = lsGet('escale.sections', null);
  for (const d of document.querySelectorAll('#ui details.sec')) {
    if (open) d.open = open.includes(d.dataset.k);
    d.addEventListener('toggle', () => lsSet('escale.sections', [...document.querySelectorAll('#ui details.sec[open]')].map(e => e.dataset.k)));
  }
  // téléportation vers les lieux de l'île
  const go = (x, z) => { if (DBG.free) setFreeCam(false); teleport(x, z); placeCamera(0, true); };
  const places = [['Crique', SITE.beach], ['Ponton', SITE.jetty.a], ['Maison', SITE.house], ['Chapelle', SITE.chapel], ['Phare', SITE.lighthouse], ['Épave', SITE.wreck], ['Arche', SITE.arch], ['Amphores', SITE.amphoras]];
  for (const [n, s] of places) { if (!s) continue; const b = document.createElement('button'); b.textContent = n; b.addEventListener('click', () => go(s.x, s.z)); $('tpBtns').appendChild(b); }
  { const b = document.createElement('button'); b.textContent = 'Bateau'; b.addEventListener('click', () => { if (P.mode !== 'boat') { teleport(BOAT.x, BOAT.z); placeCamera(0, true); } }); $('tpBtns').appendChild(b); }
  $('bBoatHere').addEventListener('click', boatHere);
  if (!PROC_ISLANDS) { $("bioBtns").remove(); document.getElementById("bioLbl")?.remove(); }
  if (PROC_ISLANDS) for (const [n, k] of [['Tropicale', 'tropicale'], ['Montagne', 'montagne'], ['Jungle', 'jungle']]) {
    const b = document.createElement('button'); b.textContent = n; $('bioBtns').appendChild(b);
    b.addEventListener('click', () => {
      const it = findBiome(k); if (!it) { toast('Aucune île de ce type par ici.'); return; }
      const L = it.lakes && it.lakes[0], x = L ? L.x + L.r * 1.4 : it.x, z = L ? L.z : it.z;
      go(x, z); toast(`Île ${k} · à ${Math.round(Math.hypot(it.x, it.z))} m du départ`);
    });
  }
  $('bBoard').addEventListener('click', () => { if (DBG.free) setFreeCam(false); if (P.mode === 'dive') return; if (!nearBoat(6)) { teleport(BOAT.x, BOAT.z); } boardBoat(); placeCamera(0, true); });
  $('bO2').addEventListener('click', () => { P.o2 = 1; toast('Poumons pleins'); });
  $('bDive').addEventListener('click', () => { if (P.mode === 'swim') startDive(); });
  $('bReset').addEventListener('click', () => {
    for (const d of UIDEF) { if ('c' in d) d.el.checked = d.c; else d.el.value = d.v; d.upd(); }
    toast('Réglages par défaut');
  });
  addEventListener('keydown', e => { if (typing(e) || e.repeat) return; if (e.code === 'KeyF' && ADMIN) setFreeCam(!DBG.free); });
}

// ──── 13c-carnet.js
// ════════════════════════════════════════════════════════════════════
//  Carnet de plongée : chaque apnée est notée (date, lieu, durée, profondeur max, profil),
//  gardée dans le navigateur (localStorage), et affichée dans une fenêtre (touche L ou bouton du panneau).
// ════════════════════════════════════════════════════════════════════
const LOG_STEP = 0.5;                 // un point de profil toutes les 0,5 s
const LOG_KEY = 'escale.carnet', LOG_MAX = 200;
const LOG = (() => { try { const a = JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } })();
const saveLog = () => { try { localStorage.setItem(LOG_KEY, JSON.stringify(LOG)); } catch (e) {} };
// le lieu le plus proche (pour donner un nom à la plongée)
function placeName(x, z) {
  if (lakeAt(x, z, 1.1)) return 'Lac de montagne';
  let best = null, bd = 90;
  for (const [n, s] of [['l’épave', SITE.wreck], ['l’arche', SITE.arch], ['les amphores', SITE.amphoras], ['la crique', SITE.beach], ['le phare', SITE.lighthouse], ['le ponton', SITE.jetty && SITE.jetty.b]]) {
    if (!s) continue; const d = Math.hypot(x - s.x, z - s.z); if (d < bd) { bd = d; best = n; }
  }
  if (best) return 'Près de ' + best;
  return Math.hypot(x, z) < 260 ? 'Autour de l’île' : 'Au large';
}
function logDive(d) {
  if (!d || d.t < 3) return;   // un simple canard ne compte pas
  const prof = d.prof || []; prof.push(0);
  LOG.push({ n: (LOG.length ? LOG[LOG.length - 1].n : 0) + 1, at: d.at || Date.now(), x: Math.round(d.x), z: Math.round(d.z), seed: SEED, t: +d.t.toFixed(1), max: +d.max.toFixed(1), black: !!d.black, prof, where: placeName(d.x, d.z) });
  while (LOG.length > LOG_MAX) LOG.shift();
  saveLog();
  if ($('log').classList.contains('on')) renderLog();
}
// profil : temps vers la droite, profondeur vers le bas
function profileSVG(e) {
  const W = 520, H = 84, p = e.prof, n = Math.max(2, p.length), maxD = Math.max(5, Math.ceil(e.max / 5) * 5);
  const X = i => (i / (n - 1) * W).toFixed(1), Y = d => (4 + d / maxD * (H - 8)).toFixed(1);
  const pts = p.map((d, i) => `${X(i)},${Y(d)}`).join(' ');
  let grid = ''; for (let d = 5; d < maxD; d += maxD > 20 ? 10 : 5) grid += `<line x1="0" x2="${W}" y1="${Y(d)}" y2="${Y(d)}" class="g"/><text x="${W - 2}" y="${+Y(d) - 2}" class="gt">${d}</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="prof">
    <rect x="0" y="0" width="${W}" height="${H}" class="bg"/>${grid}
    <polygon points="0,4 ${pts} ${W},4" class="area"/><polyline points="${pts}" class="ln${e.black ? ' black' : ''}"/>
    <text x="${W - 2}" y="${H - 3}" class="gt">${maxD} m</text></svg>`;
}
const fmtDate = ms => new Date(ms).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const fmtM = v => v.toFixed(1).replace('.', ',');
function renderLog() {
  const box = $('logList');
  if (!LOG.length) { box.innerHTML = '<p class="empty">Pas encore de plongée. Nage, puis Espace pour faire un canard.</p>'; $('logSum').textContent = ''; return; }
  const best = LOG.reduce((a, e) => Math.max(a, e.max), 0), longest = LOG.reduce((a, e) => Math.max(a, e.t), 0);
  $('logSum').textContent = `${LOG.length} plongée${LOG.length > 1 ? 's' : ''} · record −${fmtM(best)} m · plus longue ${fmtT(longest)}`;
  box.innerHTML = LOG.slice().reverse().map(e => `<article class="dv">
      <header><b>N° ${e.n}</b><span>${fmtDate(e.at)}</span>${e.black ? '<em>syncope</em>' : ''}</header>
      <div class="nums"><span><i>Max</i>−${fmtM(e.max)} m</span><span><i>Durée</i>${fmtT(e.t)}</span><span><i>Lieu</i>${e.where}</span></div>
      ${profileSVG(e)}
      <footer>x ${e.x} · z ${e.z}${e.seed !== SEED ? ` · graine ${e.seed}` : ''}${e.seed === SEED ? ` <button data-go="${e.x},${e.z}">Y retourner</button>` : ''}</footer>
    </article>`).join('');
}
function toggleLog() { if ($('log').classList.contains('on')) closeLog(); else { renderLog(); $('log').classList.add('on'); } }
function closeLog() { $('log').classList.remove('on'); }
function setupLog() {
  $('bLog').addEventListener('click', toggleLog);
  $('logClose').addEventListener('click', closeLog);
  $('log').addEventListener('click', e => {
    if (e.target.id === 'log') closeLog();
    const go = e.target.dataset && e.target.dataset.go;
    if (go) { const [x, z] = go.split(',').map(Number); closeLog(); teleport(x, z); placeCamera(0, true); }
  });
  $('logClear').addEventListener('click', () => { if (!LOG.length || !confirm('Effacer tout le carnet de plongée ?')) return; LOG.length = 0; saveLog(); renderLog(); });
}

// ──── 14-son.js
// ════════════════════════════════════════════════════════════════════
//  Son (Web Audio, tout synthétisé) : ressac, vent et voile qui faseye, cigales l'après-midi, gabians ;
//  sous l'eau tout s'étouffe (passe-bas), bulles, souffle à la remontée, cœur qui bat en hypoxie.
// ════════════════════════════════════════════════════════════════════
const audio = (() => {
  let ctx = null, master, lp, rainG, rainF, surf, surfG, wind, windG, cic, cicG, cicLfo, under, underG, ok = false, hbT = 0, gullT = 6;
  const LS = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } };
  const A = { vol: Math.min(1, Math.max(0, +LS('escale.vol', 0.6) || 0)), muted: LS('escale.muet', '1') === '1', start, setVol, setMuted, update, thunder, splash, breath, blackout, bubble, gull };
  const gainNow = () => A.muted ? 0 : A.vol;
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
    master = ctx.createGain(); master.gain.value = gainNow(); lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 18000;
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
    // pluie : bruit blanc adouci (crépitement), plus fort et plus grave sous l'orage
    { const r = loop(white), hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900; rainF = ctx.createBiquadFilter(); rainF.type = 'lowpass'; rainF.frequency.value = 6000;
      rainG = ctx.createGain(); rainG.gain.value = 0; r.connect(hp).connect(rainF).connect(rainG).connect(lp); }
    // sous l'eau : grondement sourd
    under = loop(brown); const uf = ctx.createBiquadFilter(); uf.type = 'lowpass'; uf.frequency.value = 160; underG = ctx.createGain(); underG.gain.value = 0;
    under.connect(uf).connect(underG).connect(master);
  }
  function setVol(v) { A.vol = v; if (ok) master.gain.value = gainNow(); try { localStorage.setItem('escale.vol', String(v)); } catch (e) {} }
  function setMuted(m) { A.muted = !!m; if (ok) master.gain.value = gainNow(); try { localStorage.setItem('escale.muet', A.muted ? '1' : '0'); } catch (e) {} }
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
  // cri du gabian qui s'envole
  function gull() { if (!ok) return; const f = R(1150, 1450); blip(f, f * 0.65, 0.22, 0.06, 'triangle'); setTimeout(() => blip(f * 1.08, f * 0.6, 0.3, 0.05, 'triangle'), 220); }
  // tonnerre : craquement proche puis grondement qui roule
  function thunder(k = 1) {
    if (!ok) return; k = Math.max(0.2, Math.min(1.3, k));
    const s = ctx.createBufferSource(); s.buffer = noiseBuf('brown'); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 180 + k * 260; const g = ctx.createGain(), t0 = ctx.currentTime;
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.9 * k, t0 + 0.08 + (1.3 - k) * 0.3);
    for (let i = 1; i < 6; i++) g.gain.linearRampToValueAtTime(0.9 * k * R(0.35, 0.9) / Math.sqrt(i), t0 + 0.3 + i * R(0.3, 0.6));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 4.5 + k);
    s.connect(f).connect(g).connect(lp); s.start(); s.stop(t0 + 6 + k);
    if (k > 0.9) noiseHit(2200, 0.4, 0.35, 0.35 * k);
  }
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
    const day = smooth(8, 25, LIGHT.elev) * (1 - METEO.c.grey * 0.85) * (1 - METEO.c.rain), cv = underW ? 0 : day * ((onLand ? 0.006 : 0.002) + 0.06 * Math.min(1.2, CIC_LOUD));   // chœur lointain + les cigales visibles qui chantent près de soi
    cicG.gain.value += (cv - cicG.gain.value) * k;
    underG.gain.value += ((underW ? 0.5 : 0) - underG.gain.value) * k;
    const rv = METEO.c.rain * (underW ? 0.04 : 0.22 + METEO.c.rain * 0.12); rainG.gain.value += (rv - rainG.gain.value) * k; rainF.frequency.value = underW ? 800 : 7000 - METEO.c.rain * 2500;
    // gabians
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
let ready = false, mapT = 0, fpsT = 0, fpsN = 0, warmT = 0;
const LOADT = []; let _lt = 0;
const step = (msg) => new Promise(r => { const n = performance.now(); if (_lt) LOADT.push([LOADT.msg, Math.round(n - _lt)]); _lt = n; LOADT.msg = msg; $('loadmsg').textContent = msg; setTimeout(r, 16); });
async function generate() {
  const t0 = performance.now();
  await step('le relief de l’île…'); await generateWorld();
  await step('les fonds…'); buildWater();
  await step('les rochers et les maisons…'); buildRocks(); buildHouse(); buildCabin(); buildCampfire(); buildJetty(); buildChapel(); buildChapelSign(); buildLighthouse(); buildArch(); buildAmphoras(); buildBuoys();
  await step('les pins et la posidonie…'); buildVegetation(); buildCliffs();
  await step('les poissons…'); buildFauna(); buildCritters(); buildOctopus(); buildBottomLife(); buildBoat(); buildWreck(); flushBatches();
  // départ : sur la plage de la crique, le bateau au ponton
  const b = SITE.beach; teleport(b.x + (SITE.jetty.a.x - b.x) * 0.5, b.z + (SITE.jetty.a.z - b.z) * 0.5);
  await step('le monde autour…'); updateChunks(P.x, P.z, 1e9, 3);
  P.yaw = Math.atan2(-(COVE.x - P.x), -(COVE.z - P.z));
  camYawT = camYaw = P.yaw + Math.PI - 0.5;
  updateLight(0); placeCamera(0, true);
  if (ASSETS) { setupAssets(); $('loading').classList.add('gone'); ready = true; return; }
  await step('fin'); setupUI(); resize();
  console.log(`Escale : ${Math.round(performance.now() - t0)} ms`);
  $('loading').classList.add('gone'); ready = true;
}
function resize() { if (ASSETS) return; renderer.setSize(innerWidth, innerHeight, false); }
addEventListener('resize', resize);
function frame() {
  requestAnimationFrame(frame);
  if (!ready) return;
  try {
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    U.wfTime.value = t; waterU.uTime.value = t;
    if (ASSETS) { assetsFrame(dt, t); return; }
    updateWind(dt, t); updateCamKeys(dt); updateAdmin(dt); if (TITLE.on) {} else if (DBG.free) updateFreeCam(dt); else updatePlayer(dt);
    updateBuildings(); updateLighthouse();
    updateLight(dt); placeCamera(dt);
    updateFauna(dt, t, P.mode === 'dive' ? diver.root.position : null); updateGulls(dt, t); updateCritters(dt, t); updateOctopus(dt, t, P.mode === 'dive' ? diver.root.position : P); updateBottomLife(dt, t, P.mode === 'dive' ? diver.root.position : P); updateSteps(dt); updateCampfire(t); updateBuoys(t);
    updateHUD(dt); audio.update(dt);
    updateMaps();
    if ((mapT -= dt) <= 0) { mapT = 0.2; drawMap($('minimap'), false); if ($('bigmap').classList.contains('on')) drawMap($('bigcv'), true); }
    updateChunks(camTarget.x, camTarget.z, 4);
    if (winDirty) { tWorld.needsUpdate = true; winDirty = false; }
    if (DBG.stats) renderer.info.reset();
    renderFrame();
    if (DBG.stats) updateStats(dt);
    // qualité adaptative : si on rame, on grossit un peu les pixels
    if ((warmT += dt) > 4) { fpsT += dt; fpsN++; }   // on laisse passer les premières secondes (fin du chargement des tronçons)
    if (fpsT > 3 && qualMode === 'auto') { const fps = fpsN / fpsT; fpsT = 0; fpsN = 0; if (fps < 28 && S.quality > 0.6) S.quality -= 0.1; else if (fps > 55 && S.quality < 1) S.quality = Math.min(1, S.quality + 0.05); }
  } catch (e) { console.error(e); }
}
setTimeout(() => generate().catch(e => { $('loadmsg').textContent = 'Erreur : ' + e.message; console.error(e); }), 30);
frame();
window.escale = { biomeCell, CB, MAPS, DBG, METEO, setWeather, FREECAM, P, BOAT, WIND, SEA, TIME, S, SITE, teleport, cam(y, p, d) { if (y !== undefined) camYawT = y; if (p !== undefined) camPitchT = p; if (d !== undefined) camDistT = d; }, board: boardBoat, dive: startDive, go(x, z) { moveTo = { x, z, run: false, path: walkPath(x, z) }; stuckT = 0; return moveTo.path; }, dbg: () => ({ SPH, sphNear, renderer, LOADT, HMAP, ROCK, POSI, diver, groundAt, LH, SCHOOLS, CRITS, SEA_TOPS, prints, steps, sandAt, waterH, GULLS, OCTO, RASC, MUREN, JELLY, pinnacleAt, CHUNKS, winHas, NEAR, cellIslands, procSample, CI, groundScore, terrainH, deckAt, collides, bFwd, bRight, waterMesh, scene, waterScene, groundU, waterU, sun, hemi, camera, LIGHT, U }) };

// ──── 16-assets.js
// ════════════════════════════════════════════════════════════════════
//  Page « assets » (assets.html) : chaque élément du jeu rendu seul, avec le même pipeline que le jeu.
//  Deux sortes de vues :
//    studio : l'objet est posé dans un « studio » loin de l'île (sol de garrigue, ou fond de sable sous l'eau) ;
//    lieu   : la caméra va voir l'objet à sa vraie place sur l'île (maison, chapelle, épave…).
//  Vignettes : survol = rotation et animation, glisser = tourner, molette = zoom, double-clic = vue d'origine,
//  clic = grande vue (← → pour passer d'un élément à l'autre, Échap pour fermer).
// ════════════════════════════════════════════════════════════════════
const AS = { dry: (() => { try { return localStorage.getItem('escale.assets.sec') === '1'; } catch (e) { return false; } })(), shots: [], dirty: [], hover: -1, open: -1, CW: 400, CH: 300, size: [0, 0], studio: null, envs: {}, q: '', t: 0 };
const _ab = new THREE.Box3(), _av = V();

// un coin de mer profonde, loin de tout, pour le studio
function findStudio() {
  for (let r = 3000; r < 9000; r += 250) for (let a = 0; a < TAU; a += 0.4) {
    const x = Math.cos(a) * r, z = Math.sin(a) * r; let ok = true;
    for (let k = 0; k < 16 && ok; k++) { const b = k / 16 * TAU; for (const d of [0, 60, 140]) if (procH(x + Math.cos(b) * d, z + Math.sin(b) * d) > -30) { ok = false; break; } }
    if (ok) return { x: Math.round(x), z: Math.round(z) };
  }
  return { x: 6000, z: 6000 };
}
function buildStudio() {
  const s = AS.studio = findStudio(), root = new THREE.Group(); root.position.set(s.x, 0, s.z); scene.add(root);
  // sol de garrigue (au-dessus de l'eau) et fond de sable (sous l'eau), légèrement bosselés
  const disc = (r, y, c0, c1, bump) => {
    const g = new THREE.CircleGeometry(r, 72, 0, TAU).rotateX(-Math.PI / 2), p = g.attributes.position, col = new Float32Array(p.count * 3), a = C(c0), b = C(c1), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), n = fbm(x * 0.08, z * 0.08, 3); p.setY(i, y + n * bump * smooth(6, 30, Math.hypot(x, z))); c.copy(a).lerp(b, clamp(n * 0.8 + 0.5)); col.set([c.r, c.g, c.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, propMat); m.receiveShadow = true; root.add(m); return m;
  };
  AS.envs.terre = disc(400, 1.4, '#cdbb8a', '#a8a464', 0.8);
  AS.envs.fond = disc(260, -3.4, '#e2d3a8', '#c9b88c', 0.6);
  AS.root = root;
}
// ── fabrique d'éléments du studio
const one = (o = {}) => ({ x: 0, y: 0, z: 0, s: 1, ry: 0.6, c: new THREE.Color(1, 1, 1), ...o });
const row = (n, gap, f) => Array.from({ length: n }, (_, i) => f((i - (n - 1) / 2) * gap, i));
function tree(g, t, list, shadow = true) {
  if (t.trunk) decoInst(g, t.trunk, LM.bark, list, { shadow });
  decoInst(g, t.leaves, t.needles ? LM.needles : LM.leaves, list, { shadow, depth: t.needles ? LDM.needles : LDM.leaves });
}
function scatterAround(n, r, f) { const out = []; for (let i = 0; i < n; i++) { const a = R(0, TAU), d = r * Math.sqrt(rnd()); out.push(f(Math.cos(a) * d, Math.sin(a) * d, i)); } return out; }
function makeStudioDiver(mode) {
  const d = makeDiver(); d.setGear(mode !== 'walk');
  for (let i = 0; i < 40; i++) d.animate(mode, 0.05, i * 0.05, mode === 'walk' ? 0.5 : 0.6, 0.6);
  d.root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return d;
}

// ── catalogue
function assetList() {
  const L = [];
  const studio = (cat, name, env, build, o = {}) => L.push({ cat, name, env, build, kind: 'studio', ...o });
  const site = (cat, name, env, at, dist, o = {}) => L.push({ cat, name, env, at, dist, kind: 'site', ...o });
  const K = DECO.kinds, B = DECO.bushes;
  // lieux de l'île (vus sur place)
  const jm = { x: (SITE.jetty.a.x + SITE.jetty.b.x) / 2, y: 1, z: (SITE.jetty.a.z + SITE.jetty.b.z) / 2 };
  site('Lieux', 'La crique', 'air', () => ({ x: SITE.beach.x, y: 1, z: SITE.beach.z }), 95, { pitch: 0.75, desc: 'La plage de départ, le ponton et le voilier' });
  site('Lieux', 'Maison', 'air', () => ({ x: SITE.house.x, y: HOUSE_B.fy + 2, z: SITE.house.z }), 26, { yaw: SITE.house.ry + 0.5, desc: 'Terrasse, treille et vigne' });
  site('Lieux', 'Maison (intérieur)', 'air', () => ({ x: SITE.house.x, y: HOUSE_B.fy + 0.5, z: SITE.house.z }), 13, { yaw: SITE.house.ry + 0.3, pitch: 0.95, cut: () => HOUSE_B, desc: 'Tomettes, lit, cuisine, cheminée' });
  site('Lieux', 'Notre-Dame-de-la-Mer', 'air', () => ({ x: SITE.chapel.x, y: CHAPEL_B.fy + 4, z: SITE.chapel.z }), 40, { desc: 'Chapelle de marins : abside, clocher-mur, contreforts' });
  site('Lieux', 'Notre-Dame-de-la-Mer (intérieur)', 'air', () => ({ x: SITE.chapel.x, y: CHAPEL_B.fy + 0.5, z: SITE.chapel.z }), 20, { pitch: 1.0, cut: () => CHAPEL_B, desc: 'Bancs, autel, Vierge, ex-voto' });
  site('Lieux', 'Phare', 'air', () => ({ x: SITE.lighthouse.x + 2, y: SITE.lighthouse.y + 6, z: SITE.lighthouse.z + 1 }), 42, { desc: 'Avec la maison du gardien' });
  site('Lieux', 'Ponton', 'air', () => jm, 38, { desc: 'Rampe depuis la plage, bitte et échelle de bain' });
  site('Lieux', 'Bouée d’amarrage', 'air', () => BUOYS[0] ? { x: BUOYS[0].x, y: 0, z: BUOYS[0].z } : jm, 9, { pitch: 0.45 });
  site('Lieux', 'Épave', 'eau', () => ({ x: SITE.wreck.x, y: terrainH(SITE.wreck.x, SITE.wreck.z) + 1.5, z: SITE.wreck.z }), 18, { pitch: 0.35, desc: 'Chalutier en bois cassé en deux, mât et filet au sol, ancre et chaîne' });
  site('Lieux', 'Arche', 'eau', () => ({ x: SITE.arch.x, y: terrainH(SITE.arch.x, SITE.arch.z) + 4, z: SITE.arch.z }), 20, { pitch: 0.2, yaw: (SITE.arch.ry || 0) + Math.PI / 2, desc: 'Un arc de roche qu’on traverse en apnée' });
  site('Lieux', 'Gisement d’amphores', 'eau', () => ({ x: SITE.amphoras.x, y: terrainH(SITE.amphoras.x, SITE.amphoras.z) + 1, z: SITE.amphoras.z }), 15, { pitch: 0.45 });
  // bateaux
  site('Bateaux', 'Dériveur au ponton', 'air', () => ({ x: BOAT.x, y: 1.2, z: BOAT.z }), 11, { desc: 'Le voilier de départ, amarré', pitch: 0.32, yaw: BOAT.yaw + 1.2 });
  studio('Bateaux', 'Dériveur', 'mer', g => { const b = boatG.clone(true); b.position.set(0, 0, 0); b.rotation.set(0, 0, 0.08); b.traverse(o => { if (o.isMesh && o.geometry === sailMesh.geometry) o.visible = true; if (o.isMesh && o.geometry === furl.geometry) o.visible = false; }); g.add(b); }, { desc: '3,7 m, un mât, une voile lattée', look: [0, 1.9, 0], d: 12, yaw: 1.9, pitch: 0.2 });
  studio('Bateaux', 'Ancre', 'fond', g => { const a = makeAnchor(); a.position.set(0, -3.12, 0); a.rotation.set(Math.PI / 2, 0.7, 0.2); g.add(a); }, { desc: 'Ancre à jas rouillée, pattes et organeau' });
  // arbres
  studio('Arbres', 'Pin d’Alep', 'terre', g => tree(g, K.alep[0], [one()]), { variants: K.alep.length, vbuild: (g, i) => tree(g, K.alep[i], [one()]) });
  studio('Arbres', 'Pin parasol', 'terre', g => tree(g, K.parasol[0], [one()]), { variants: K.parasol.length, vbuild: (g, i) => tree(g, K.parasol[i], [one()]) });
  studio('Arbres', 'Cyprès', 'terre', g => tree(g, K.cypres[0], [one()]), { variants: K.cypres.length, vbuild: (g, i) => tree(g, K.cypres[i], [one()]) });
  studio('Arbres', 'Olivier', 'terre', g => tree(g, K.olivier[0], [one()]), { variants: K.olivier.length, vbuild: (g, i) => tree(g, K.olivier[i], [one()]) });
  studio('Arbres', 'Bosquet', 'terre', g => { tree(g, K.alep[1], [one({ x: -5, z: -2 })]); tree(g, K.parasol[0], [one({ x: 4, z: -4 })]); tree(g, K.olivier[0], [one({ x: 1, z: 3 })]); decoInst(g, B.lent[0], LM.bush, [one({ x: -2, z: 3, s: 1.1 }), one({ x: 6, z: 1, s: 0.9 })], { shadow: true, depth: LDM.bush }); }, { desc: 'Pins, olivier et lentisques ensemble' });
  // îles rares (tropicale, montagne, jungle)
  const BI = getBio(), bt = (name, arr, desc) => studio('Îles rares', name, 'terre', g => tree(g, arr[0], [one()]), { desc, variants: arr.length, vbuild: (g, i) => tree(g, arr[i], [one()]) });
  bt('Cocotier', BI.palm, 'Îles tropicales et jungle'); bt('Arbre de la jungle', BI.jungle, 'Contreforts et lianes'); bt('Fougère arborescente', BI.treefern);
  bt('Palétuvier', BI.mangrove, 'Sur ses racines-échasses, dans les vasières'); bt('Sapin', BI.fir, 'Îles de montagne'); bt('Sapin enneigé', BI.firSnow, 'Au-dessus de 95 m'); bt('Mélèze', BI.larch);
  studio('Îles rares', 'Buissons tropicaux', 'terre', g => { decoInst(g, BI.tbush[0], LM.bush, [one({ x: -1.4 })], { shadow: true, depth: LDM.bush }); decoInst(g, BI.tbush[1], LM.bush, [one({ x: 1.4, ry: 2 })], { shadow: true, depth: LDM.bush }); });
  studio('Îles rares', 'Fougères', 'terre', g => decoInst(g, BI.fern, LM.fern, scatterAround(6, 1.6, (x, z) => one({ x, z, s: R(0.8, 1.3), ry: R(0, TAU) }))));
  studio('Îles rares', 'Coraux tropicaux', 'fond', g => { const P = [[BI.brain, -1.2, 0], [BI.branch, 0.2, 0.4], [BI.fan, 1.3, -0.3], [BI.brain, 0.4, -1]]; P.forEach(([geo, x, z], i) => decoInst(g, geo, LM.coral, [one({ x, z, y: -3.45, s: 1.1, ry: i, c: C(CORAL_TROP[i * 2 % CORAL_TROP.length]) })])); }, { desc: 'Lagons et récifs-barrières' });
  // maquis
  const bush = (name, arr, desc) => studio('Maquis', name, 'terre', g => decoInst(g, arr[0], LM.bush, [one({ x: -1.4, s: 1.1 }), one({ x: 1.3, z: 0.6, s: 0.8, ry: 2 })], { shadow: true, depth: LDM.bush }), { desc });
  bush('Lentisque', B.lent); bush('Ciste', B.ciste); bush('Genêt', B.genet); bush('Romarin', B.romarin); bush('Sauge', B.sauge);
  studio('Maquis', 'Herbes sèches', 'terre', g => decoInst(g, DECO.grass, LM.grass, scatterAround(40, 2.6, (x, z) => one({ x, z, s: R(0.8, 1.4), ry: R(0, TAU), c: C('#d6c27a').lerp(C('#9aa456'), rnd() * 0.75) }))));
  studio('Maquis', 'Agave', 'terre', g => decoInst(g, agave(), vegMat, [one({ x: -1, s: 1.2 }), one({ x: 1.2, z: 0.5, s: 0.9, ry: 2 })], { shadow: true }));
  studio('Maquis', 'Câprier', 'terre', g => { decoInst(g, ROCKG.land[1], LM.stone, [one({ y: 0.8, s: 2.6, sy: 1.6, z: -1.2 })], { shadow: true }); decoInst(g, makeDrape(), LM.bush, [one({ y: 3.6, z: 0.2, ry: 0 })], { shadow: true, depth: LDM.bush }); }, { desc: 'Pend le long des parois des calanques' });
  // rochers
  ['Bloc', 'Dalle', 'Galet', 'Aiguille'].forEach((n, i) => studio('Rochers', n, 'terre', g => decoInst(g, ROCKG.land[i], LM.stone, [one({ y: -0.3, s: 1.6 })], { shadow: true }), { desc: 'Calcaire à terre' }));
  ['Bloc moussu', 'Dalle moussue', 'Galet moussu'].forEach((n, i) => studio('Rochers', n, 'fond', g => decoInst(g, ROCKG.sea[i], LM.stone, [one({ y: -3.7, s: 1.6 })], { shadow: true }), { desc: 'Sous l’eau' }));
  // fonds marins
  const fy = -3.4;
  studio('Fonds', 'Posidonie', 'fond', g => decoInst(g, DECO.posi, LM.algae, scatterAround(70, 2.4, (x, z) => one({ x, y: fy - 0.05, z, s: R(0.8, 1.3), sy: R(0.8, 1.3), ry: R(0, TAU), c: tone('#ffffff', 0.15) }))), { desc: 'Herbier, ondule avec la houle' });
  studio('Fonds', 'Cystoseire', 'fond', g => decoInst(g, makeKelp(7, 0.25, 0.6, 0.06, '#4a4a1e', '#a49440'), LM.algae, scatterAround(24, 1.4, (x, z) => one({ x, y: fy - 0.05, z, s: R(0.8, 1.2), ry: R(0, TAU) }))), { desc: 'Algue brune des roches peu profondes' });
  studio('Fonds', 'Gorgone', 'fond', g => { const geo = makeFanCoral(); decoInst(g, geo, LM.gorg, [one({ x: -0.8, y: fy - 0.1, s: 1.5, c: C('#c8323c') }), one({ x: 0.9, y: fy - 0.1, z: 0.4, s: 1.1, ry: 1.2, c: C('#e0b030') })]); }, { desc: 'Rouge ou jaune, sur les tombants' });
  studio('Fonds', 'Corail rouge', 'fond', g => decoInst(g, makeBranchCoral(), LM.coral, [one({ y: fy - 0.05, s: 1.4, c: C('#d83a2a') })]));
  studio('Fonds', 'Éponges', 'fond', g => { decoInst(g, makeTubeSponge(), LM.coral, CORAL_MED.eponge.slice(0, 2).map((c, i) => one({ x: (i - 1) * 0.9, y: fy - 0.05, z: (i % 2) * 0.5, s: 1.2, ry: i, c: C(c) }))); decoInst(g, makeBranchSponge(), LM.coral, CORAL_MED.eponge.slice(2).map((c, i) => one({ x: i * 0.9 + 0.3, y: fy - 0.05, z: -0.3 + (i % 2) * 0.6, s: 1.2, ry: i, c: C(c) }))); });
  studio('Fonds', 'Oursins', 'fond', g => decoInst(g, makeUrchin(), LM.coral, scatterAround(7, 1.1, (x, z) => one({ x, y: fy, z, s: R(0.9, 1.3), ry: R(0, TAU), c: C('#3a2440').multiplyScalar(R(0.8, 1.3)) }))));
  studio('Fonds', 'Étoiles de mer', 'fond', g => decoInst(g, makeStarfish(), LM.coral, CORAL_MED.etoile.map((c, i) => one({ x: (i - 1.5) * 0.7, y: fy + 0.02, z: (i % 2) * 0.4, s: 1.2, ry: i * 1.3, c: C(c) }))));
  studio('Fonds', 'Grande nacre', 'fond', g => decoInst(g, nacreGeo(), LM.coral, [one({ y: fy - 0.1, s: 1.4, rx: 0.1 }), one({ x: 0.7, y: fy - 0.1, z: 0.3, s: 1, ry: 2 })]));
  studio('Fonds', 'Coquillages', 'fond', g => { const SG = SHELLS(); ['pecten', 'murex', 'cerithe', 'cowrie', 'limpet', 'clam'].forEach((k, i) => decoInst(g, SG[k], LM.coral, [one({ x: (i % 3 - 1) * 0.62, y: fy + 0.005, z: (Math.floor(i / 3) - 0.5) * 0.6, s: 3, ry: i * 0.8 })])); }, { desc: 'Saint-Jacques, murex, cérithe, porcelaine, patelle, palourde' });
  studio('Fonds', 'Amphores', 'fond', g => { const geo = amphora(); const m = lam({ vertexColors: false, color: 0xb8704c }); decoInst(g, geo, m, [one({ y: fy - 0.1, s: 1, ry: 0.3 }), one({ x: 1, y: fy + 0.18, z: 0.4, s: 0.9, rx: Math.PI / 2, ry: 1.2 })], { shadow: true }); });
  // faune
  const fish = (name, sp, n, r, desc, d) => studio('Faune', name, 'fond', g => {
    const s = SPECIES[sp], geo = s.geo(), list = n === 1 ? [one({ y: fy + 1.1, ry: 1.2 })] : scatterAround(n, r, (x, z) => one({ x, y: fy + 1.1 + R(-0.3, 0.3) * r * 0.4, z, ry: 1.2 + R(-0.25, 0.25), c: s.blue && rnd() < s.blue ? C('#3c7cff').multiplyScalar(2.2) : tone('#ffffff', 0.12) }));
    decoInst(g, geo, fishMat, list);
  }, { desc, fish: true, d, pitch: 0.18 });
  fish('Saupes', 'saupe', 9, 0.7, 'En banc dans la crique', 2.6); fish('Castagnoles', 'castagnole', 18, 0.5, 'Petits poissons noirs, les jeunes sont bleu électrique', 1.8);
  fish('Sars', 'sar', 4, 0.5, 'Sur les roches', 2.2); fish('Barracudas', 'barracuda', 5, 1.2, 'Au large du phare', 4.2); fish('Girelles', 'girelle', 3, 0.3, 'Vives, près du fond', 1.3); fish('Mérou', 'merou', 1, 0, 'Solitaire, à l’arche et à l’épave', 2.8);
  fish('Corbs', 'corb', 5, 0.5, 'En petits groupes presque immobiles, sous l’arche et dans l’ombre des roches', 2.4); fish('Serran écriture', 'serran', 1, 0, 'Solitaire et curieux : il vient voir le plongeur', 1.2);
  studio('Faune', 'Gabian', 'terre', g => { const b = gabianModel(); b.g.position.set(-0.5, 1.4, -0.2); b.g.rotation.set(0, 0.5, -0.3, 'YXZ'); b.legs.visible = false; for (const { w, tip, s } of b.wings) { w.rotation.z = s * 0.15; tip.rotation.z = -s * 0.2; } g.add(b.g); const c = gabianModel(); c.g.position.set(0.6, 0.27, 0.4); c.g.rotation.set(-0.15, -0.8, 0); c.foldWings(true); g.add(c.g); }, { look: [0, 0.75, 0.1], d: 3, pitch: 0.2, desc: 'Goéland leucophée : plane, se pose sur la terre ou l’eau, s’envole si on approche' });
  studio('Faune', 'Poulpe', 'fond', g => { const m = octoModel(7), P = { ...OC_POSE.look }; m.g.position.set(0, fy, 0); m.g.rotation.y = 0.5; m.g.scale.setScalar(1.6); m.mantle.rotation.x = 0.8; g.add(m.g);
    CR_STUDIO.push(t => { octoArms(m, P, t); const b = 1 + 0.045 * Math.sin(t * 1.7); m.mMesh.scale.set(b, b, 1 + (b - 1) * 0.5); m.mat.color.copy(OC_COL.calm).lerp(OC_COL.dark, 0.35 * smooth(0.3, 1, Math.sin(t * 1.3))); }); },
    { look: [0, fy + 0.2, 0], d: 2.6, pitch: 0.45, desc: 'Poulpe commun : vit dans un trou au pied des rochers, change de couleur, file en lâchant de l’encre si on approche trop' });
  studio('Faune', 'Rascasses', 'fond', g => { const a = rascasseModel(false), b = rascasseModel(true); a.g.position.set(-0.25, fy, 0.1); a.g.rotation.y = 0.9; b.g.position.set(0.25, fy, -0.1); b.g.rotation.y = -0.5; g.add(a.g, b.g); }, { look: [0, fy + 0.08, 0], d: 1.4, pitch: 0.4, desc: 'Rascasse brune et rascasse rouge : immobiles sur les rochers, elles bondissent un peu plus loin si on les frôle' });
  studio('Faune', 'Murène', 'fond', g => { decoInst(g, ROCKG.sea[0], LM.stone, [one({ y: fy - 0.2, z: -0.9, s: 1.3 })], { shadow: true }); const m = mureneModel(); m.g.position.set(0, fy + 0.12, -0.2); m.g.rotation.set(-0.2, 0, 0, 'YXZ'); m.g.scale.setScalar(1.2); g.add(m.g);
    CR_STUDIO.push(t => { m.jaw.rotation.x = 0.18 + 0.25 * Math.max(0, Math.sin(t * 2.4)); m.neck.rotation.y = Math.sin(t * 0.4) * 0.3; }); }, { look: [0, fy + 0.15, 0], d: 1.6, pitch: 0.25, yaw: 0.6, desc: 'Murène de Méditerranée : la tête sort d’une faille entre des blocs ; curieuse, elle rentre d’un coup si on vient trop près' });
  studio('Faune', 'Méduses', 'fond', g => { [['pelagie', -0.55, 0.1], ['cotylo', 0, -0.2], ['rhizo', 0.6, 0.15]].forEach(([k, x, z], i) => { const m = jellyModel(k); m.g.position.set(x, fy + 1.1 + i * 0.1, z); g.add(m.g); CR_STUDIO.push(t => jellyAnim(m, t, 1 / 60, null)); }); }, { look: [0, fy + 1, 0], d: 3, pitch: 0.1, desc: 'Pélagie (pique, luit la nuit), Cotylorhiza « œuf au plat », rhizostome : dérivent entre deux eaux' });
  // personnage
  // petites bêtes (reprises de Lisière) : posées, ailes et pattes animées
  studio('Faune', 'Crabes', 'terre', g => { const a = crabModel(), b = crabModel(), c = crabModel('#7a4630', '#c0744a', '#d08058'); a.g.position.set(-0.22, 0, 0); a.g.rotation.y = 0.5; b.g.position.set(0.16, 0, 0.18); b.g.rotation.y = -0.7; c.g.position.set(0.12, 0, -0.22); c.g.rotation.y = 2.4; [a, b, c].forEach((m, i) => { g.add(m.g); CR_STUDIO.push(t => { m.legs.forEach(l => { const ph = t * 9 + l.userData.par * Math.PI; l.rotation.y = Math.sin(ph) * 0.3; l.rotation.z = l.userData.side * Math.max(0, Math.cos(ph)) * 0.25; }); m.claws.forEach((c2, j) => { c2.rotation.x = -Math.max(0, Math.sin(t * 5 + i + j * 1.6)) * 0.5; }); }); }); }, { look: [0, 0.05, 0], d: 1.3, pitch: 0.45, desc: 'Crabe marbré sur les rochers du bord ; crabe rouge sur les roches du fond' });
  studio('Faune', 'Papillons', 'terre', g => { BUTTERFLIES.forEach((_, i) => { const m = butterflyModel(i); m.g.position.set((i - 2) * 0.16, 0.18 + (i % 2) * 0.08, (i % 2) * 0.1); m.g.rotation.y = i * 0.7; g.add(m.g); CR_STUDIO.push(t => { const f = Math.sin(t * (i % 2 ? 3 : 18) + i); m.wings[0].rotation.z = 0.3 + f * (i % 2 ? 0.3 : 1); m.wings[1].rotation.z = -0.3 - f * (i % 2 ? 0.3 : 1); }); }); }, { look: [0, 0.2, 0], d: 1.2, pitch: 0.5, desc: 'Citron, piéride, vulcain, azuré, jason : au-dessus du maquis, le jour' });
  studio('Faune', 'Lézards', 'terre', g => { const a = lizardModel(false), b = lizardModel(true); a.g.position.set(-0.15, 0, 0.2); a.g.rotation.y = 0.8; b.g.position.set(0.25, 0, -0.1); b.g.rotation.y = -0.6; [a, b].forEach((m, i) => { g.add(m.g); CR_STUDIO.push(t => { m.head.rotation.y = Math.sin(t * 0.5 + i) * 0.35; m.tail.forEach((s2, j) => { s2.rotation.y = Math.sin(t * 0.6 + i + j) * 0.15; }); const pu = Math.max(0, Math.sin(t * 2 + i * 2)) ** 4; m.body.position.y = (m.body.userData.y0 ?? (m.body.userData.y0 = m.body.position.y)) + pu * 0.02; m.body.rotation.x = pu * 0.25; }); }); }, { look: [0, 0.05, 0], d: 1.6, pitch: 0.5, desc: 'Lézard des murailles et lézard ocellé, sur les pierres chaudes' });
  studio('Faune', 'Cigales', 'terre', g => { const tr = K.alep[0]; tree(g, tr, [one()]); const T = { x: 0, y: 0, z: 0, s: 1, ry: 0.6, geo: tr.trunk, k: 'alep' };
    [[1.1, 0.4], [1.45, 2.2], [0.8, 4]].forEach(([hy, ang], i) => { const m = cicadaModel(), a = {}; cicadaOn(a, T, hy, ang); m.g.position.set(a.x, a.y, a.z); m.g.rotation.set(Math.PI / 2, a.dir, 0, 'YXZ'); g.add(m.g); CR_STUDIO.push(t => { const on = Math.sin(t * 0.4 + i * 2) > -0.2 ? 1 : 0; m.abd.scale.y = 1 + on * Math.max(0, Math.sin(t * 95 + i)) * 0.12; }); }); },
    { look: [0, 1.1, 0], d: 1.6, pitch: 0.15, desc: 'Cigales grises sur les troncs des pins et des oliviers ; chantent aux heures chaudes, se taisent si on approche' });
  studio('Faune', 'Libellules', 'terre', g => { ['#d8402a', '#3a7ad8'].forEach((c, i) => { const m = dragonflyModel(c); m.g.position.set((i - 0.5) * 0.22, 0.25 + i * 0.06, i * 0.08); m.g.rotation.y = 0.6 - i * 1.4; g.add(m.g); CR_STUDIO.push(t => { m.wings.forEach((w, j) => { w.rotation.z = Math.sin(t * 70 + j * 1.7) * 0.35 * (j ? -1 : 1); }); m.g.position.y = 0.25 + i * 0.06 + Math.sin(t * 3 + i) * 0.01; }); }); }, { look: [0, 0.27, 0], d: 0.9, pitch: 0.3, desc: 'Sympétrum rouge, anax bleu : près des lacs et des prés du bord de mer' });
  studio('Personnage', 'À terre', 'terre', g => { const d = makeStudioDiver('walk'); d.root.position.set(0, 0, 0); g.add(d.root); g.userData.diver = d; }, { pose: 'walk', yaw: 3.7, look: [0, 0.85, 0], d: 5.5, desc: 'Marinière et bonnet rouge' });
  studio('Personnage', 'Nage en surface', 'mer', g => { const d = makeStudioDiver('surface'); d.root.position.set(0, -0.12, 0); g.add(d.root); g.userData.diver = d; }, { pose: 'surface', yaw: 2.3, look: [0, -0.1, 0], d: 6, pitch: 0.55, desc: 'Masque, tuba, palmes longues' });
  studio('Personnage', 'En apnée', 'fond', g => { const d = makeStudioDiver('dive'); d.root.position.set(0, -1.9, 0); g.add(d.root); g.userData.diver = d; }, { pose: 'dive', yaw: 2.1, look: [0, -1.9, 0], d: 5, pitch: 0.12 });
  return L;
}

// ── caméra d'une vue
function shotCam(s) {
  const yaw = s.yaw, pitch = s.pitch, d = s.dist * s.zoom, t = s.target;
  camTarget.copy(t);
  camera.position.set(t.x + Math.sin(yaw) * Math.cos(pitch) * d, t.y + Math.sin(pitch) * d, t.z + Math.cos(yaw) * Math.cos(pitch) * d);
  const dry = AS.dry && s.kind === 'studio' && s.env === 'fond';   // « à sec » : on retire l'eau pour voir les vraies couleurs
  U.wfDry.value = dry ? 1 : 0; waterScene.visible = !dry;
  const wl = waterH(camera.position.x, camera.position.z), under = !dry && (s.env === 'eau' || s.env === 'fond');
  const fl = s.kind === 'site' ? terrainH(camera.position.x, camera.position.z) : s.env === 'fond' ? -3 : s.env === 'terre' ? 2.2 : -99;
  if (under) camera.position.y = Math.min(camera.position.y, wl - 0.6);
  else if (!dry) camera.position.y = Math.max(camera.position.y, wl + 0.8);
  camera.position.y = Math.max(camera.position.y, fl + 0.6);
  camera.lookAt(t); skyDome.position.copy(camera.position);
  U.wfUnder.value = !dry && camera.position.y < wl - 0.02 ? 1 : 0;
  updateWaterCenter(t.x, t.z);
  const lr = V(0, 1, 0).cross(sunDir).normalize(), lu = sunDir.clone().cross(lr).normalize(), texel = 2 * SH / sun.shadow.mapSize.x;
  const tg = V().copy(lr).multiplyScalar(Math.round(t.dot(lr) / texel) * texel).addScaledVector(lu, Math.round(t.dot(lu) / texel) * texel).addScaledVector(sunDir, t.dot(sunDir));
  sun.target.position.copy(tg); sun.position.copy(tg).addScaledVector(sunDir, 120); sun.target.updateMatrixWorld();
}
// ── prépare une vue : le groupe du studio, la cible et la distance
function prepShot(s, i) {
  s.i = i; s.zoom = 1; s.variant = 0;
  if (s.kind === 'studio') {
    s.g = new THREE.Group(); s.g.visible = false; AS.root.add(s.g);
    if (s.env === 'terre') s.g.position.y = 1.4;   // le sol de garrigue est à 1,4 m (au-dessus de la houle)
    s.build(s.g);
    AS.root.updateMatrixWorld(true);
    if (s.look) s.target = V(AS.studio.x + s.look[0], s.look[1] + s.g.position.y, AS.studio.z + s.look[2]);
    else {
      _ab.makeEmpty(); s.g.traverse(o => { if (o.isInstancedMesh) { if (!o.boundingBox) o.computeBoundingBox(); _ab.union(o.boundingBox.clone().applyMatrix4(o.matrixWorld)); } else if (o.isMesh) _ab.expandByObject(o); });
      s.target = _ab.getCenter(V()); s.rad = Math.max(0.6, _ab.getSize(_av).length() / 2);
    }
    s.dist = s.d || Math.max(2.6, (s.rad || 2) * 2.7);
    s.pitch0 = s.pitch ?? (s.env === 'fond' ? 0.3 : 0.38); s.yaw0 = s.yaw ?? 0.7;
  } else {
    s.target = V(); const p = s.at(); s.target.set(p.x, p.y, p.z);
    s.pitch0 = s.pitch ?? 0.5; s.yaw0 = s.yaw ?? (Math.atan2(s.target.x - SITE.beach.x, s.target.z - SITE.beach.z) + 0.4);
  }
  s.yaw = s.yaw0; s.pitch = s.pitch0;
}
function setVariant(s, v) {
  if (!s.variants || s.kind !== 'studio') return;
  s.variant = (v + s.variants) % s.variants;
  s.g.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); s.g.clear();
  s.vbuild(s.g, s.variant);
}
let curShot = null;
function showShot(s) {
  if (curShot === s) return;
  if (curShot && curShot.g) curShot.g.visible = false;
  curShot = s;
  if (s.g) s.g.visible = true;
  AS.envs.terre.visible = s.kind === 'studio' && s.env === 'terre';
  AS.envs.fond.visible = s.kind === 'studio' && (s.env === 'fond' || s.env === 'mer');
  // les lieux : on s'assure que le terrain autour est chargé
  if (s.kind === 'site' && !s.loaded) { updateChunks(s.target.x, s.target.z, 1e9, 2); s.loaded = true; }
}
function renderShot(s, w, h, t, dt) {
  showShot(s);
  if (s.g && s.g.userData.diver) s.g.userData.diver.animate(s.pose, dt, t, s.pose === 'walk' ? 0.45 : 0.6, 0.6);
  if (AS.size[0] !== w || AS.size[1] !== h) { renderer.setSize(w, h, false); AS.size = [w, h]; }
  shotCam(s);
  if (s.cut) setCut(s.cut(), true);
  renderer.shadowMap.needsUpdate = true;
  renderFrame(w, h);
  if (s.cut) setCut(s.cut(), false);
}

// ── la page
function setupAssets() {
  diver.root.visible = false;
  S.pixel = 1; S.quality = 1; S.tilt = 0.2; S.rays = 0.6;
  buildStudio();
  AS.shots = assetList();
  AS.shots.forEach(prepShot);
  window.escaleAssets = AS;
  const gal = $('gallery'), nav = $('cats'), cats = [...new Set(AS.shots.map(s => s.cat))];
  AS.heads = [];
  for (const c of cats) {
    const list = AS.shots.filter(s => s.cat === c);
    const sec = document.createElement('section'); sec.dataset.cat = c;
    const h = document.createElement('h2'); h.innerHTML = `${c} <small>${list.length}</small>`; sec.appendChild(h);
    const grid = document.createElement('div'); grid.className = 'grid'; sec.appendChild(grid);
    for (const s of list) {
      const card = document.createElement('figure'); card.className = 'card'; card.tabIndex = 0;
      const cv = document.createElement('canvas'); cv.width = AS.CW; cv.height = AS.CH; s.ctx = cv.getContext('2d');
      const cap = document.createElement('figcaption');
      cap.innerHTML = `<b>${s.name}</b>${s.variants ? ` <i>${s.variants} variantes</i>` : ''}${s.desc ? `<span>${s.desc}</span>` : ''}`;
      card.append(cv, cap); grid.appendChild(card); s.card = card;
      s.key = s.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') + ' ' + c.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      cardEvents(cv, card, s);
    }
    gal.appendChild(sec);
    const b = document.createElement('button'); b.innerHTML = `${c} <i>${list.length}</i>`; b.onclick = () => { sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    nav.appendChild(b); AS.heads.push({ sec, b });
  }
  $('count').textContent = `${AS.shots.length} éléments`;
  // recherche
  $('q').addEventListener('input', e => filter(e.target.value));
  // fonds marins : sous l'eau (comme en jeu) ou à sec (vraies couleurs)
  const setDry = v => { AS.dry = v; try { localStorage.setItem('escale.assets.sec', v ? '1' : '0'); } catch (e) {} $('wet').classList.toggle('on', !v); $('dry').classList.toggle('on', v); AS.shots.forEach(s => { if (s.env === 'fond') markDirty(s); }); };
  $('wet').onclick = () => setDry(false); $('dry').onclick = () => setDry(true); setDry(AS.dry);
  AS.setDry = setDry;
  // heure de la lumière : toutes les vignettes sont redessinées
  const hr = $('hour'), fmtH = v => `${Math.floor(v)}h${String(Math.round((v % 1) * 60)).padStart(2, '0')}`;
  hr.value = TIME.h; $('hourv').textContent = fmtH(TIME.h);
  hr.addEventListener('input', () => { TIME.h = +hr.value; $('hourv').textContent = fmtH(TIME.h); updateLight(0); redrawAll(); });
  // section visible → bouton allumé
  const spy = () => { let k = 0; AS.heads.forEach((x, j) => { if (x.sec.style.display !== 'none' && x.sec.getBoundingClientRect().top < 160) k = j; }); AS.heads.forEach((x, j) => x.b.classList.toggle('on', j === k)); };
  addEventListener('scroll', spy, { passive: true }); spy();
  // visibles d'abord
  AS.vis = new Set();
  const io = new IntersectionObserver(es => es.forEach(e => { const s = AS.shots.find(x => x.card === e.target); if (e.isIntersecting) AS.vis.add(s); else AS.vis.delete(s); }), { rootMargin: '200px' });
  AS.shots.forEach(s => io.observe(s.card));
  // grande vue
  setupViewer();
  updateLight(0);
  redrawAll();
  // lien direct : assets.html#Phare
  const h = decodeURIComponent(location.hash.slice(1)); if (h) { const i = AS.shots.findIndex(s => s.name === h); if (i >= 0) openViewer(i); }
}
const redrawAll = () => { AS.dirty = AS.shots.slice(); };
function filter(q) {
  AS.q = q.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  let n = 0;
  for (const s of AS.shots) { const on = !AS.q || AS.q.split(/\s+/).every(w => s.key.includes(w)); s.card.style.display = on ? '' : 'none'; if (on) n++; }
  for (const h of AS.heads) { const any = AS.shots.some(s => s.cat === h.sec.dataset.cat && s.card.style.display !== 'none'); h.sec.style.display = any ? '' : 'none'; h.b.style.display = any ? '' : 'none'; }
  $('count').textContent = AS.q ? `${n} sur ${AS.shots.length}` : `${AS.shots.length} éléments`;
  $('empty').style.display = n ? 'none' : 'block';
}
// vignette : survol = rotation lente, glisser = tourner, molette = zoom (quand on a déjà cliqué dessus), clic = grande vue
function cardEvents(cv, card, s) {
  let drag = null;
  card.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') AS.hover = s.i; });
  card.addEventListener('pointerleave', e => { if (AS.hover === s.i) AS.hover = -1; });
  cv.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') return; drag = { x: e.clientX, y: e.clientY, moved: false }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => {
    if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true; s.manual = true; s.yaw -= dx * 0.012; s.pitch = clamp(s.pitch + dy * 0.008, -0.3, 1.45); drag.x = e.clientX; drag.y = e.clientY; markDirty(s);
  });
  cv.addEventListener('pointerup', () => { const d = drag; drag = null; if (d && !d.moved) openViewer(s.i); });
  let lastType = 'mouse'; card.addEventListener('pointerdown', e => { lastType = e.pointerType; }, true);
  card.addEventListener('click', e => { if (lastType !== 'mouse' || e.target !== cv) openViewer(s.i); });
  card.addEventListener('keydown', e => { if (e.key === 'Enter') openViewer(s.i); });
  cv.addEventListener('wheel', e => { if (!e.altKey && !e.ctrlKey) return; e.preventDefault(); s.zoom = clamp(s.zoom * Math.exp(e.deltaY * 0.0015), 0.3, 3); s.manual = true; markDirty(s); }, { passive: false });
  cv.addEventListener('dblclick', e => { e.preventDefault(); resetShot(s); });
}
const markDirty = s => { if (!AS.dirty.includes(s)) AS.dirty.unshift(s); };
function resetShot(s) { s.yaw = s.yaw0; s.pitch = s.pitch0; s.zoom = 1; s.manual = false; markDirty(s); }

// ── grande vue
const VW = { cv: null, ctx: null, auto: true, drag: null, pinch: 0, ptrs: new Map() };
function setupViewer() {
  VW.cv = $('vcv'); VW.ctx = VW.cv.getContext('2d');
  $('vclose').onclick = closeViewer; $('vprev').onclick = () => stepViewer(-1); $('vnext').onclick = () => stepViewer(1);
  $('vreset').onclick = () => { const s = AS.shots[AS.open]; resetShot(s); };
  $('vauto').onclick = () => { VW.auto = !VW.auto; $('vauto').classList.toggle('on', VW.auto); };
  $('vwet').onclick = () => AS.setDry(!AS.dry);
  $('vvar').onclick = () => { const s = AS.shots[AS.open]; setVariant(s, s.variant + 1); viewerInfo(); markDirty(s); };
  $('viewer').addEventListener('click', e => { if (e.target.id === 'viewer') closeViewer(); });
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') { if (e.key === 'Escape') { e.target.value = ''; filter(''); e.target.blur(); } return; }
    if (e.key === '/' ) { e.preventDefault(); $('q').focus(); return; }
    if (AS.open < 0) return;
    if (e.key === 'Escape') closeViewer();
    else if (e.key === 'ArrowRight') stepViewer(1);
    else if (e.key === 'ArrowLeft') stepViewer(-1);
    else if (e.key === ' ') { e.preventDefault(); $('vauto').click(); }
    else if (e.key === 'v' || e.key === 'V') $('vvar').click();
    else if (e.key === '0') $('vreset').click();
    else if (e.key === 'e' || e.key === 'E') AS.setDry(!AS.dry);
  });
  const cv = VW.cv;
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); VW.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (VW.ptrs.size === 2) { const [a, b] = [...VW.ptrs.values()]; VW.pinch = Math.hypot(a.x - b.x, a.y - b.y); } });
  cv.addEventListener('pointermove', e => {
    const p = VW.ptrs.get(e.pointerId); if (!p) return; const s = AS.shots[AS.open];
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (VW.ptrs.size === 2) { const [a, b] = [...VW.ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (VW.pinch) s.zoom = clamp(s.zoom * VW.pinch / d, 0.3, 3); VW.pinch = d; return; }
    s.yaw -= dx * 0.008; s.pitch = clamp(s.pitch + dy * 0.006, -0.3, 1.45); s.manual = true;
  });
  const up = e => { VW.ptrs.delete(e.pointerId); VW.pinch = 0; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { e.preventDefault(); const s = AS.shots[AS.open]; s.zoom = clamp(s.zoom * Math.exp(e.deltaY * 0.0012), 0.3, 3); }, { passive: false });
  cv.addEventListener('dblclick', () => $('vreset').click());
}
function visibleShots() { return AS.shots.filter(s => s.card.style.display !== 'none'); }
function openViewer(i) {
  AS.open = i; $('viewer').classList.add('on'); document.body.classList.add('viewing');
  viewerInfo(); history.replaceState(null, '', '#' + encodeURIComponent(AS.shots[i].name));
}
function viewerInfo() {
  const s = AS.shots[AS.open], vis = visibleShots(), k = vis.indexOf(s);
  $('vtitle').textContent = s.name; $('vcat').textContent = s.cat + (s.kind === 'site' ? ' · vu sur l’île' : '');
  $('vdesc').textContent = s.desc || '';
  $('vwet').style.display = s.env === 'fond' ? '' : 'none';
  $('vnum').textContent = `${k + 1} / ${vis.length}`;
  $('vvar').style.display = s.variants ? '' : 'none';
  $('vvar').textContent = s.variants ? `Variante ${s.variant + 1} / ${s.variants}` : '';
}
function stepViewer(d) {
  const vis = visibleShots(); if (!vis.length) return; const k = vis.indexOf(AS.shots[AS.open]);
  openViewer(vis[(k + d + vis.length) % vis.length].i);
}
function closeViewer() {
  const s = AS.shots[AS.open]; AS.open = -1; $('viewer').classList.remove('on'); document.body.classList.remove('viewing');
  history.replaceState(null, '', location.pathname + location.search);
  if (s) { markDirty(s); s.card.focus({ preventScroll: true }); }
}

// ── à chaque image
function assetsFrame(dt, t) {
  updateWind(dt, t); updateFauna(dt, t, null); updateGulls(dt, t); for (const f of CR_STUDIO) f(t); updateOctopus(dt, t, null); updateBottomLife(dt, t, null); updateBuoys(t); updateBoat(dt, t, null);
  if (AS.open >= 0) {
    const s = AS.shots[AS.open], r = VW.cv.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 1.5);
    const w = Math.max(64, Math.round(r.width * k)), h = Math.max(64, Math.round(r.height * k));
    if (VW.cv.width !== w || VW.cv.height !== h) { VW.cv.width = w; VW.cv.height = h; }
    if (VW.auto && !VW.ptrs.size) s.yaw += dt * 0.25;
    renderShot(s, w, h, t, dt);
    VW.ctx.drawImage(renderer.domElement, 0, 0, w, h);
    return;
  }
  // survol : la vignette tourne doucement et s'anime
  if (AS.hover >= 0) { const s = AS.shots[AS.hover]; if (!s.manual) s.yaw += dt * 0.5; draw(s, t, dt); }
  // puis les vignettes à redessiner, les visibles d'abord (2 par image)
  for (let n = 0; n < 2 && AS.dirty.length; n++) {
    let k = AS.dirty.findIndex(s => AS.vis.has(s) && s.card.style.display !== 'none');
    if (k < 0) k = AS.dirty.findIndex(s => s.card.style.display !== 'none');
    if (k < 0) { AS.dirty.length = 0; break; }
    const s = AS.dirty.splice(k, 1)[0]; if (s.i !== AS.hover) draw(s, t, 0.016);
  }
}
function draw(s, t, dt) { renderShot(s, AS.CW, AS.CH, t, dt); s.ctx.drawImage(renderer.domElement, 0, 0, AS.CW, AS.CH); }
