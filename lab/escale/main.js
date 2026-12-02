// ──── 00-base.js
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// ════════════════════════════════════════════════════════════════════
//  Escale : une île méditerranéenne, la mer autour, les fonds dessous.
//  Base : bruit, aléatoire, petites aides, et le brouillard « eau / air » commun à tous les matériaux.
// ════════════════════════════════════════════════════════════════════
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let rnd = mulberry32(1937);
const ASSETS = document.body.dataset.mode === 'assets';
const ADMIN = new URLSearchParams(location.search).has('admin');   // panneau de réglages / debug : seulement avec ?admin dans l'adresse   // page assets.html : même moteur, galerie au lieu du jeu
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
  wfDry: { value: 0 },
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
function generateWorld() {
  const t0 = performance.now();
  for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) {
    const x = HO + (i + 0.5) * HC, z = HO + (j + 0.5) * HC, k = j * HN + i;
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
  fragmentShader: /* glsl */`uniform float uTime, skUnder, skLvl; uniform vec3 skDeep; varying vec3 vD;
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
        rock = mix(rock, mix(mix(vec3(0.85, 0.52, 0.48), vec3(0.92, 0.74, 0.5), n2), vec3(0.62, 0.5, 0.66), smoothstep(0.6, 0.9, n4)), vB.x);   // corail
        S = mix(S, vec3(0.97, 0.94, 0.86) * (0.92 + 0.1 * n2), vB.x * (1. - rr));      // sable corallien
        S = mix(S, vec3(0.45, 0.4, 0.3) * (0.9 + 0.2 * n2), vB.z * smoothstep(-4., -0.5, h) * (1. - rr));   // vase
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
  groundMat.customProgramCacheKey = () => 'ground4';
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
const COLL = [], CGRID = new Map(), SPH = [];
const gkey = (i, j) => i * 4096 + j;
function addColl(x, z, r, y0 = -1e9, y1 = 1e9) {   // y0..y1 : hauteurs où l'obstacle existe (tour, galerie du phare)
  const c = { x, z, r, y0, y1 }; COLL.push(c);
  for (let i = Math.floor((x - r) / 8); i <= Math.floor((x + r) / 8); i++) for (let j = Math.floor((z - r) / 8); j <= Math.floor((z + r) / 8); j++) {
    const k = gkey(i, j); if (!CGRID.has(k)) CGRID.set(k, []); CGRID.get(k).push(c);
  }
}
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
  const L1 = [[], [], [], []], L2 = [[], [], []];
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
    SPH.push({ x: wx, y: s.y + y, z: wz, r: r * 0.85 });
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
        if (h < -0.5) SPH.push({ x: o.x, y: o.y, z: o.z, r: s * 0.7 });
      } else if (false) {   // contrefort / gros bloc encastré dans la paroi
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
    if (false) {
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
  for (const sx of [-1, 1]) bAdd(b, 'low', box(0.3, 0.45, 3.1), '#cbbfa6', sx * (W / 2 + 0.55), 0.2, tz);   // murets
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
  pathDetails();
}
// ── le sentier de la crique à la chapelle : pierres de bordure, marches de rondins dans les raidillons
function pathDetails() {
  const P = SITE.path; let acc = 0, nextStone = 0, nextStep = 0;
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
        nextStep = d + clamp(0.22 / sl, 0.9, 1.8);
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
const LAMP = { mesh: null, beam: null };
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
    const r0 = lhR(k), r1 = lhR(k + 1), gap = k < 2 ? 1.05 / r0 : 0, ts = thD + gap / 2, tl = TAU - gap, col = k === 0 ? stone : k === TH - 1 ? C('#c2463b') : white;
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
  // (Entrée près des marches pour monter au sommet) ; plus de colimaçon praticable ni de noyau central
  const steps = [], IR = LH.Rb - wl, SB = [...Array(TH)].map(() => []), wood = tone('#a8865e', 0.06);
  steps.push(colorGeo(new THREE.CylinderGeometry(IR, IR, 0.1, 28).translate(0, -0.05, 0), C('#c9b896')));   // dallage du bas
  const a0 = doorA + Math.PI * 0.55, NS = 9; LH.stairA = a0 + (NS * 0.24) / 2;
  for (let k = 0; k < NS; k++) {   // marches scellées dans le mur, qui tournent et montent vers la trappe
    const a = a0 + k * 0.24, y = (k + 1) * 0.24;
    SB[Math.min(TH - 1, Math.floor(y))].push(colorGeo(box(0.95, 0.12, 0.5).translate(IR - 0.48, 0, 0).applyMatrix4(mat4(0, y - 0.06, 0, 0, -a)), wood));
    SB[Math.min(TH - 1, Math.floor(y))].push(colorGeo(box(0.95, y, 0.5).translate(IR - 0.48, 0, 0).applyMatrix4(mat4(0, y / 2 - 0.06, 0, 0, -a)), tone('#e3dccb', 0.03)));   // maçonnerie dessous
    if (k % 2 === 0) SB[Math.min(TH - 1, Math.floor(y))].push(colorGeo(cyl(0.02, 0.02, 0.9, 4).translate(0, 0.45, 0).applyMatrix4(mat4(Math.cos(a) * (IR - 0.93), y, Math.sin(a) * (IR - 0.93))), C('#3a3d42')));
    addColl(s.x + Math.cos(a) * (IR - 0.45), s.z + Math.sin(a) * (IR - 0.45), 0.32, -1e9, fy + 3);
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
  // ── sommet : galerie à balustrade, lanterne vitrée, coupole rouge, girouette (masqué quand on monte)
  const top = new THREE.Group(); top.position.y = TH; g0.add(top); LH.top = top;
  const tp = [], GR = 2.95;
  tp.push(colorGeo(new THREE.CylinderGeometry(GR, LH.Rt + 0.1, 0.32, 32).translate(0, 0.16, 0), C('#3a3d42')));
  for (let a = 0; a < TAU; a += TAU / 28) tp.push(colorGeo(cyl(0.025, 0.025, 1.0, 4).translate(Math.cos(a) * (GR - 0.08), 0.82, Math.sin(a) * (GR - 0.08)), C('#3a3d42')));
  tp.push(colorGeo(new THREE.TorusGeometry(GR - 0.08, 0.035, 4, 40).rotateX(Math.PI / 2).translate(0, 1.32, 0), C('#3a3d42')));
  tp.push(colorGeo(new THREE.CylinderGeometry(1.25, 1.25, 0.7, 20).translate(0, 0.67, 0), C('#f4f0e8')));
  for (let a = 0; a < TAU; a += TAU / 10) tp.push(colorGeo(box(0.06, 1.9, 0.06).translate(Math.cos(a) * 1.18, 1.97, Math.sin(a) * 1.18), C('#3a3d42')));
  tp.push(colorGeo(new THREE.CylinderGeometry(1.35, 1.35, 0.14, 20).translate(0, 2.98, 0), C('#3a3d42')));
  tp.push(colorGeo(new THREE.SphereGeometry(1.3, 20, 10, 0, TAU, 0, Math.PI / 2).translate(0, 3.0, 0), C('#c2463b')));
  tp.push(colorGeo(cyl(0.05, 0.05, 0.9, 6).translate(0, 4.6, 0), C('#3a3d42')), colorGeo(new THREE.SphereGeometry(0.16, 10, 8).translate(0, 4.35, 0), C('#3a3d42')));
  tp.push(colorGeo(box(0.6, 0.18, 0.02).translate(0.25, 4.85, 0), C('#3a3d42')));
  { const m = new THREE.Mesh(mergeGeometries(tp), propMat); m.castShadow = true; top.add(m); }
  LAMP.mesh = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.12, 1.9, 20, 1, true), new THREE.MeshLambertMaterial({ color: 0xfff1c0, emissive: 0xffd98a, emissiveIntensity: 0.3, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
  LAMP.mesh.position.y = 1.97; top.add(LAMP.mesh);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.0, 12), new THREE.MeshLambertMaterial({ color: 0xffe8a0, emissive: 0xffd070, emissiveIntensity: 0.4 })); lens.position.y = 1.7; top.add(lens);
  NIGHT_MATS.push({ m: lens.material, day: 0.4, night: 3 });
  const bg = new THREE.ConeGeometry(4, 60, 24, 1, true); bg.translate(0, -30, 0); bg.rotateZ(Math.PI / 2);
  LAMP.beam = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide }));
  LAMP.beam.position.set(s.x, fy + TH + 1.9, s.z); scene.add(LAMP.beam);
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
}
// raccourci : Entrée au pied de l'escalier pour monter au sommet, sur la galerie pour redescendre
function lighthouseAction() {
  if (!LH.top || P.mode !== 'walk') return null;
  const r = Math.hypot(P.x - LH.x, P.z - LH.z), yl = P.y - LH.fy;
  const nearStair = Math.hypot(P.x - (LH.x + Math.cos(LH.stairA) * 1.6), P.z - (LH.z + Math.sin(LH.stairA) * 1.6)) < 1.3;
  if (r < LH.Rb - 0.3 && yl < 1 && nearStair) return { label: 'Monter en haut du phare', run: () => { const a = LH.doorA; P.x = LH.x + Math.cos(a) * 2.3; P.z = LH.z + Math.sin(a) * 2.3; P.y = P.gY = LH.fy + LH.TH + 0.32; diver.root.position.set(P.x, P.y, P.z); toast('La galerie du phare. Entrée pour redescendre.'); } };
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
//  Faune : bancs de poissons (saupes, castagnoles, sars, barracudas, girelles), mérous solitaires, gabians.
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
  for (let z = -3.5; z <= 3.5; z += 1.4) { const p = g.localToWorld(V(0, -0.3, z)); SPH.push({ x: p.x, y: p.y, z: p.z, r: 1.4 }); }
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
  if (introOn()) { if (e.code === 'Escape' || e.code === 'Enter' || e.code === 'KeyH' || e.code === 'Space') { e.preventDefault(); closeIntro(); } return; }
  if (e.code === 'KeyH' && !e.repeat) { openIntro(); return; }
  keys.add(e.code); camKeys.add(e.key.toLowerCase());
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat) action();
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
  if (P.mode === 'boat') return nearJettyEnd(7) ? 'Accoster au ponton' : 'Mouiller et plonger';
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
function splash(x, z, k = 1) { for (let i = 0; i < 3; i++) setTimeout(() => spawnRing(x + R(-0.3, 0.3), z + R(-0.3, 0.3), 1.6 * k, 1.8), i * 120); spawnBubbles(x, seaLevel(x, z) - 0.4, z, 10 * k, 0.4); audio.splash(k); }
// ── itinéraire à pied (A* sur une grille de 0,5 m autour du trajet) : contourne rochers, arbres, murs, meubles
//  et marches trop hautes ; l'eau est praticable (on s'y met à nager). Renvoie des points de passage, ou null
//  si la ligne droite est libre ou s'il n'y a pas de chemin (on va alors tout droit, comme avant).
function walkPath(tx, tz) {
  const G = Math.hypot(tx - P.x, tz - P.z) < 25 ? 0.25 : 0.5, M = 6, x0 = Math.min(P.x, tx) - M, z0 = Math.min(P.z, tz) - M;   // plus fin sur les courts trajets (portes)
  const nx = Math.ceil((Math.abs(P.x - tx) + 2 * M) / G), nz = Math.ceil((Math.abs(P.z - tz) + 2 * M) / G);
  if (nx * nz > 90000) return null;
  const N = nx * nz, H = new Float32Array(N), B = new Uint8Array(N);   // B : 1 = bloqué, 2 = eau profonde
  let yRef = P.gY;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * G, z = z0 + j * G, k = j * nx + i, g = groundAt(x, z, yRef + 1);
    H[k] = g; if (g - seaLevel(x, z) < WADE) B[k] = 2; else if (collides(x, z, 0.3, g)) B[k] = 1;
  }
  const step = (a, b, L) => B[b] === 2 || (B[b] === 0 && H[b] - H[a] <= 0.42 * L / G && H[a] - H[b] <= 1.2);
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
function canStand(x, z, fromY, step) {
  const g = groundAt(x, z, fromY);
  if (g - seaLevel(x, z) < WADE) return { deep: true, g };
  if (g - fromY > Math.max(0.42, step * 1.4)) return null;            // trop raide pour monter
  if (fromY - g > 2.5) return null;                                  // ne saute pas d'une falaise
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
  P.dive.t += dt; P.dive.max = Math.max(P.dive.max, depth);
  if ((P.dive.sT += dt) >= LOG_STEP) { P.dive.sT -= LOG_STEP; P.dive.prof.push(+depth.toFixed(1)); }   // profil pour le carnet P.maxDepth = Math.max(P.maxDepth, depth);
  // quelques bulles qui s'échappent du tuba et du nez
  bubT -= dt; if (bubT <= 0) { bubT = R(1.2, 3.5); const hp = diver.head.getWorldPosition(V()); spawnBubbles(hp.x, hp.y, hp.z, RI(1, 3), 0.05); }
  if (P.o2 <= 0) { blackout(); return; }
  // retour en surface
  const wl = waterH(P.x, P.z);
  if (P.y > wl - 0.25 && P.vy > -0.05) {
    P.mode = 'swim'; P.vy = 0; P.y = wl - 0.12; P.pitch = 0; P.last = { ...P.dive }; P.dive = null; logDive(P.last);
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
    if (g - seaLevel(px, pz) < WADE - 1 && r < 2) { P.x = px; P.z = pz; P.y = waterH(px, pz) - 0.12; P.mode = 'swim'; P.vx = P.vz = 0; moveTo = null; return; }
  }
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
  updateNightGlass();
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
const S = { pixel: 1, tilt: 1, rays: 0.9, outline: 0.35, quality: 1, sat: 1.08 };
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
const _bioClk = new THREE.Clock();
function renderFrame(W = innerWidth, H = innerHeight) {
  frameN++;
  const sc = S.quality / S.pixel;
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
  Gu.near.value = camera.near; Gu.far.value = camera.far; Gu.outline.value = S.outline; Gu.sat.value = S.sat; Gu.rays.value = S.rays * (S.rays > 0 ? 1 : 0);
  Gu.exposure.value = LIGHT.exp * (U.wfUnder.value > 0.5 ? 0.95 + Math.min(U.wfCamLvl.value - camera.position.y, 30) * 0.045 : 1);   // l'œil s'habitue Gu.tint.value.copy(LIGHT.tint);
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
const BIGMAP_HALF = 650;   // grande carte : demi-largeur en mètres (1 300 m de côté)
const _mc = new THREE.Color(), MC = { deep: C('#1d4f7a'), mid: C('#2f86b0'), shal: C('#6fd0d6'), sand: C('#efe0bc'), green: C('#8e9a5a'), hill: C('#c9bf9c'), rock: C('#dcd6c8') };
function startMapJob(kind, cx, cz, half, N) {
  const cv = document.createElement('canvas'); cv.width = cv.height = N;
  MAPS[kind + 'Next'] = { cv, g: cv.getContext('2d'), img: cv.getContext('2d').createImageData(N, N), cx, cz, half, N, row: 0, prev: new Float32Array(N + 1), cur: new Float32Array(N + 1),
    H: new Float32Array(N * N), chart: MAPCFG.chart, snd: [], peaks: [], lakes: lakesIn(cx, cz, half) };
}
// ── carte marine (style SHOM) : terre chamois et courbes de niveau, mer par teintes de profondeur, isobathes, sondes
const MAPCFG = { chart: (() => { try { return localStorage.getItem('escale.carte') === 'marine'; } catch (e) { return false; } })() };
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
  setupAdmin(); setupLog();
  $('introGo').addEventListener('click', closeIntro);
  for (const [id, h] of [['slMorning', 7], ['slNoon', 12], ['slEvening', 19]]) $(id).addEventListener('click', () => sleepTo(h));
  $('slCancel').addEventListener('click', closeSleep); $('sleep').addEventListener('click', e => { if (e.target.id === 'sleep') closeSleep(); }); $('helpBtn').addEventListener('click', openIntro);
  $('intro').addEventListener('click', e => { if (e.target.id === 'intro') closeIntro(); });
  try { if (!localStorage.getItem('escale.intro')) openIntro(); } catch (e) { openIntro(); }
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
function updateWx() {
  if (TIME.h < WX.lastH - 12) WX.day++; WX.lastH = TIME.h;
  const d = new Date(WX.t0 + WX.day * 864e5);
  $('wxH').textContent = `${Math.floor(TIME.h)}h${String(Math.floor((TIME.h % 1) * 60)).padStart(2, '0')}`;
  const kn = WIND.base * 1.94, bf = BEAUFORT.findIndex(v => kn < v), f = bf < 0 ? 12 : bf, from = windFrom();
  $('wxKn').textContent = Math.round(kn); $('wxDir').textContent = 'nds ' + compass(from);
  $('wxArrow').style.transform = `rotate(${from + 180}deg)`;   // la flèche va dans le sens du vent (nord en haut)
  if ($('wxBf').dataset.f !== String(f)) { $('wxBf').dataset.f = f; $('wxBf').innerHTML = [...Array(6)].map((_, i) => `<i class="${i < Math.ceil(f / 2) ? 'on' : ''}" style="height:${4 + i * 1.2}px"></i>`).join(''); $('wxBf').parentNode.title = `Vent de ${compass(from)}, ${Math.round(kn)} nœuds, force ${f}`; }
  $('wxSea').textContent = ['calme', 'belle', 'peu agitée', 'agitée'][Math.min(3, Math.floor(SEA.level / 0.55))];
  $('wxT').textContent = SEA_T[d.getMonth()] + '°';
  const k = LIGHT.night > 0.5 ? 'moon' : LIGHT.elev < 8 ? 'low' : 'sun';
  if ($('wxIco').dataset.k !== k) { $('wxIco').dataset.k = k; $('wxIco').innerHTML = ICO[k]; }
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
// ── écran d'intro (première visite, puis H ou « ? »)
function openIntro() { $('intro').classList.add('on'); }
function closeIntro() { if (!$('intro').classList.contains('on')) return; $('intro').classList.remove('on'); if (!closeIntro.done) { closeIntro.done = true; setTimeout(() => toast('Bienvenue dans la crique. Le voilier attend au bout du ponton.', 6), 400); } try { localStorage.setItem('escale.intro', '1'); } catch (e) {} }
const introOn = () => $('intro').classList.contains('on');
function updateHUD(dt) {
  const m = P.mode;
  if (m !== lastMode) { lastMode = m; document.body.dataset.mode = m; }
  { const nt = LIGHT.night > 0.5; if (nt !== document.body.classList.contains('night')) document.body.classList.toggle('night', nt); }
  if (m !== 'swim' && m !== 'dive' && m !== 'black' && (wxT -= dt) <= 0) { wxT = 0.5; updateWx(); }
  // rose : en haut = devant la caméra ; à pied la flèche montre d'où vient le vent, à la barre le vent apparent sur l'étrave
  if (m !== 'boat') { const up = Math.atan2(-Math.sin(camYaw), Math.cos(camYaw)) * 180 / Math.PI;
    $('windArrow').style.transform = `rotate(${windFrom() - up}deg)`; $('roseN').style.transform = `rotate(${-up}deg)`; }
  else $('roseN').style.transform = `rotate(${-(Math.atan2(-Math.sin(BOAT.yaw), Math.cos(BOAT.yaw)) * 180 / Math.PI)}deg)`;
  const a = actionLabel(); const act = $('act');
  if (a) { act.style.display = 'block'; act.innerHTML = `<kbd>Entrée</kbd> ${a}`; } else act.style.display = 'none';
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
  let ctx = null, master, lp, surf, surfG, wind, windG, cic, cicG, cicLfo, under, underG, ok = false, hbT = 0, gullT = 6;
  const A = { vol: 0.6, start, setVol, update, splash, breath, blackout, bubble, gull };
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
  // cri du gabian qui s'envole
  function gull() { if (!ok) return; const f = R(1150, 1450); blip(f, f * 0.65, 0.22, 0.06, 'triangle'); setTimeout(() => blip(f * 1.08, f * 0.6, 0.3, 0.05, 'triangle'), 220); }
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
let ready = false, mapT = 0, fpsT = 0, fpsN = 0;
const step = (msg) => new Promise(r => { $('loadmsg').textContent = msg; setTimeout(r, 16); });
async function generate() {
  const t0 = performance.now();
  await step('le relief de l’île…'); generateWorld();
  await step('les fonds…'); buildWater();
  await step('les rochers et les maisons…'); buildRocks(); buildHouse(); buildCabin(); buildCampfire(); buildJetty(); buildChapel(); buildChapelSign(); buildLighthouse(); buildArch(); buildAmphoras(); buildBuoys();
  await step('les pins et la posidonie…'); buildVegetation(); buildCliffs();
  await step('les poissons…'); buildFauna(); buildBoat(); buildWreck(); flushBatches();
  // départ : sur la plage de la crique, le bateau au ponton
  const b = SITE.beach; teleport(b.x + (SITE.jetty.a.x - b.x) * 0.5, b.z + (SITE.jetty.a.z - b.z) * 0.5);
  await step('le monde autour…'); updateChunks(P.x, P.z, 1e9, 3);
  P.yaw = Math.atan2(-(COVE.x - P.x), -(COVE.z - P.z));
  camYawT = camYaw = P.yaw + Math.PI - 0.5;
  updateLight(0); placeCamera(0, true);
  if (ASSETS) { setupAssets(); $('loading').classList.add('gone'); ready = true; return; }
  setupUI(); resize();
  console.log(`Escale : ${Math.round(performance.now() - t0)} ms`);
  $('loading').classList.add('gone'); ready = true;
  setTimeout(() => { if (!introOn()) toast('Bienvenue dans la crique. Le voilier attend au bout du ponton.', 6); }, 800);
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
    updateWind(dt, t); updateCamKeys(dt); updateAdmin(dt); if (DBG.free) updateFreeCam(dt); else updatePlayer(dt);
    updateBuildings(); updateLighthouse();
    updateLight(dt); placeCamera(dt);
    updateFauna(dt, t, P.mode === 'dive' ? diver.root.position : null); updateGulls(dt, t); updateCampfire(t); updateBuoys(t);
    updateHUD(dt); audio.update(dt);
    updateMaps();
    if ((mapT -= dt) <= 0) { mapT = 0.2; drawMap($('minimap'), false); if ($('bigmap').classList.contains('on')) drawMap($('bigcv'), true); }
    updateChunks(camTarget.x, camTarget.z, 4);
    if (winDirty) { tWorld.needsUpdate = true; winDirty = false; }
    if (DBG.stats) renderer.info.reset();
    renderFrame();
    if (DBG.stats) updateStats(dt);
    // qualité adaptative : si on rame, on grossit un peu les pixels
    fpsT += dt; fpsN++;
    if (fpsT > 3) { const fps = fpsN / fpsT; fpsT = 0; fpsN = 0; if (fps < 28 && S.quality > 0.6) S.quality -= 0.1; else if (fps > 55 && S.quality < 1) S.quality = Math.min(1, S.quality + 0.05); }
  } catch (e) { console.error(e); }
}
setTimeout(() => generate().catch(e => { $('loadmsg').textContent = 'Erreur : ' + e.message; console.error(e); }), 30);
frame();
window.escale = { biomeCell, CB, MAPS, DBG, FREECAM, P, BOAT, WIND, SEA, TIME, S, SITE, teleport, cam(y, p, d) { if (y !== undefined) camYawT = y; if (p !== undefined) camPitchT = p; if (d !== undefined) camDistT = d; }, board: boardBoat, dive: startDive, go(x, z) { moveTo = { x, z, run: false, path: walkPath(x, z) }; stuckT = 0; return moveTo.path; }, dbg: () => ({ GULLS, pinnacleAt, CHUNKS, winHas, NEAR, cellIslands, procSample, CI, groundScore, terrainH, deckAt, collides, bFwd, bRight, waterMesh, scene, waterScene, groundU, waterU, sun, hemi, camera, LIGHT, U }) };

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
  studio('Fonds', 'Gorgone', 'fond', g => { const geo = makeFanCoral(); decoInst(g, geo, LM.coral, [one({ x: -0.8, y: fy - 0.1, s: 1.5, c: C('#c8323c') }), one({ x: 0.9, y: fy - 0.1, z: 0.4, s: 1.1, ry: 1.2, c: C('#e0b030') })]); }, { desc: 'Rouge ou jaune, sur les tombants' });
  studio('Fonds', 'Corail rouge', 'fond', g => decoInst(g, makeBranchCoral(), LM.coral, [one({ y: fy - 0.05, s: 1.4, c: C('#d83a2a') })]));
  studio('Fonds', 'Éponges', 'fond', g => decoInst(g, makeTubeSponge(), LM.coral, CORAL_MED.eponge.map((c, i) => one({ x: (i - 1.5) * 0.9, y: fy - 0.05, z: (i % 2) * 0.5, s: 1.2, ry: i, c: C(c) }))));
  studio('Fonds', 'Oursins', 'fond', g => decoInst(g, makeUrchin(), LM.coral, scatterAround(7, 1.1, (x, z) => one({ x, y: fy, z, s: R(0.9, 1.3), ry: R(0, TAU), c: C('#3a2440').multiplyScalar(R(0.8, 1.3)) }))));
  studio('Fonds', 'Étoiles de mer', 'fond', g => decoInst(g, makeStarfish(), LM.coral, CORAL_MED.etoile.map((c, i) => one({ x: (i - 1.5) * 0.7, y: fy + 0.02, z: (i % 2) * 0.4, s: 1.2, ry: i * 1.3, c: C(c) }))));
  studio('Fonds', 'Grande nacre', 'fond', g => decoInst(g, nacreGeo(), seaFlatMat, [one({ y: fy - 0.1, s: 1.4, rx: 0.1 }), one({ x: 0.7, y: fy - 0.1, z: 0.3, s: 1, ry: 2 })]));
  studio('Fonds', 'Amphores', 'fond', g => { const geo = amphora(); const m = lam({ vertexColors: false, color: 0xb8704c }); decoInst(g, geo, m, [one({ y: fy - 0.1, s: 1, ry: 0.3 }), one({ x: 1, y: fy + 0.18, z: 0.4, s: 0.9, rx: Math.PI / 2, ry: 1.2 })], { shadow: true }); });
  // faune
  const fish = (name, sp, n, r, desc, d) => studio('Faune', name, 'fond', g => {
    const s = SPECIES[sp], geo = s.geo(), list = n === 1 ? [one({ y: fy + 1.1, ry: 1.2 })] : scatterAround(n, r, (x, z) => one({ x, y: fy + 1.1 + R(-0.3, 0.3) * r * 0.4, z, ry: 1.2 + R(-0.25, 0.25), c: s.blue && rnd() < s.blue ? C('#3c7cff').multiplyScalar(2.2) : tone('#ffffff', 0.12) }));
    decoInst(g, geo, fishMat, list);
  }, { desc, fish: true, d, pitch: 0.18 });
  fish('Saupes', 'saupe', 9, 0.7, 'En banc dans la crique', 2.6); fish('Castagnoles', 'castagnole', 18, 0.5, 'Petits poissons noirs, les jeunes sont bleu électrique', 1.8);
  fish('Sars', 'sar', 4, 0.5, 'Sur les roches', 2.2); fish('Barracudas', 'barracuda', 5, 1.2, 'Au large du phare', 4.2); fish('Girelles', 'girelle', 3, 0.3, 'Vives, près du fond', 1.3); fish('Mérou', 'merou', 1, 0, 'Solitaire, à l’arche et à l’épave', 2.8);
  studio('Faune', 'Gabian', 'terre', g => { const b = gabianModel(); b.g.position.set(-0.5, 1.4, -0.2); b.g.rotation.set(0, 0.5, -0.3, 'YXZ'); b.legs.visible = false; for (const { w, tip, s } of b.wings) { w.rotation.z = s * 0.15; tip.rotation.z = -s * 0.2; } g.add(b.g); const c = gabianModel(); c.g.position.set(0.6, 0.27, 0.4); c.g.rotation.set(-0.15, -0.8, 0); c.foldWings(true); g.add(c.g); }, { look: [0, 0.75, 0.1], d: 3, pitch: 0.2, desc: 'Goéland leucophée : plane, se pose sur la terre ou l’eau, s’envole si on approche' });
  // personnage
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
  updateWind(dt, t); updateFauna(dt, t, null); updateGulls(dt, t); updateBuoys(t); updateBoat(dt, t, null);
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
