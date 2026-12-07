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
const ADMIN = new URLSearchParams(location.search).has('admin');   // panneau de réglages / debug : seulement avec ?admin dans l'adresse
const SKIP = /[?&]skip\b/.test(location.search);   // ?skip : pas d'écran titre, on commence directement à terre (pratique pour tester)
if (SKIP) document.body.classList.remove('titre');
// page assets.html : même moteur, galerie au lieu du jeu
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
  wfTropK: { value: 0 },   // microclimat de l'île tropicale (0 en Méditerranée, 1 près de l'île)
  wfLake: { value: new THREE.Vector4(0, 0, 0, 0) }, wfLakeR: { value: new Float32Array(72) }, wfCamLvl: { value: 0 },   // lac proche de la caméra (x, z, rayon, niveau) ; niveau de l'eau où est la caméra   // page assets : fonds marins vus « à sec » (ni absorption ni diffusion)
};
// Coefficients de l'eau de Méditerranée (par mètre) : le rouge disparaît vite, le bleu porte loin.
// WABS : lumière du soleil qui descend · WEXT : extinction le long du regard sous l'eau
// Près de l'île tropicale (wfTropK → 1), l'eau devient une eau océanique très claire : le bleu et le vert portent plus loin.
const WATER_GLSL = /* glsl */`
uniform float wfTropK;
#define WABS mix(vec3(0.30, 0.060, 0.032), vec3(0.27, 0.042, 0.019), wfTropK)
#define WEXT mix(vec3(0.30, 0.052, 0.038), vec3(0.27, 0.034, 0.022), wfTropK)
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
  // le tombant descend par gradins : vires de sable entre des ressauts rocheux
  const dq = smooth(230, 360, r + fbm(x * 0.01, z * 0.01, 2) * 40) * 10 / 2.6 + noise(x * 0.04, z * 0.04) * 0.2, df = Math.floor(dq);
  f -= (df + smooth(0.6, 0.95, dq - df)) * 2.6;
  return Math.max(f, DEEP);
}
// ── les fonds de Calanquière : reliefs creusés dans le plateau (fixes, les mêmes quelle que soit la graine)
//  trous bleus (dolines effondrées), une fosse en canyon qui file vers le large, des failles, des marmites,
//  des aiguilles près du tombant. Les tunnels, la grotte et l'arche naturelle (surplombs) sont des volumes : 05c-grottes.js
const SEA_HOLES = [
  { x: -60, z: 240, r: 12, d: -39, name: 'le trou bleu' },
  { x: 210, z: -150, r: 8.5, d: -54, name: 'le petit trou bleu' },
  { x: -300, z: 62, r: 6.5, d: -23 },
];
const SEA_CANYON = { pts: [[112, 214], [140, 250], [176, 276], [206, 302], [240, 318], [290, 336]], w: [4, 6, 8, 9, 11, 13], f: [-16, -21, -26, -30, -35, -42], name: 'la fosse' };
const SEA_NEEDLES = [{ x: 262, z: 168, r: 6.5, top: -8 }, { x: 274, z: 184, r: 4.5, top: -13 }, { x: -282, z: 158, r: 7, top: -10 }, { x: 232, z: -200, r: 5.5, top: -11 }, { x: -150, z: 282, r: 6, top: -9.5 }];
// la cité engloutie (05d-cite.js) : une cuvette au sud, à −26 m, qu'on ne voit qu'en arrivant au bord ;
//  au fond, une butte rocheuse porte le temple (le soubassement du temple est aussi dans la grille : on s'y pose)
const CITY = { x: 30, z: 282, rx: 31, rz: 44, floor: -26, mound: { z: 27, hx: 13, hz: 15, h: 2.5 }, podium: { z: 27, hx: 6.9, hz: 10.7, h: 1.35 } };
function cityRelief(x, z, h) {
  const dx = x - CITY.x, dz = z - CITY.z, e = Math.hypot(dx / CITY.rx, (dz - 3) / CITY.rz);
  if (e > 1.45) return h;
  let f = CITY.floor + noise(x * 0.08, z * 0.08) * 0.35 + noise(x * 0.3 + 4, z * 0.3) * 0.08;
  const M = CITY.mound, mx = Math.max(0, Math.abs(dx) - M.hx), mz = Math.max(0, Math.abs(dz - M.z) - M.hz), md = Math.hypot(mx, mz);
  f += M.h * smooth(6, 0, md) + Math.max(0, noise(x * 0.15, z * 0.15)) * 0.8 * smooth(3, 0, md) * smooth(0, 3, Math.abs(dz - M.z) - 5);
  const Q = CITY.podium; if (Math.abs(dx) < Q.hx - 0.5 && Math.abs(dz - Q.z) < Q.hz - 0.5) f = CITY.floor + M.h + Q.h;
  // paroi de la cuvette : un talus rocheux, plus raide au nord (on y arrive par la porte, au fond d'un col)
  const gate = smooth(9, 3, Math.abs(dx)) * smooth(-10, -25, dz);
  return lerp(f, h, smooth(1, 1.4 + gate * 0.25, e));
}
// Neptune (05e-neptune.js) : au nord-ouest, le colosse se dresse au milieu d'une large cuvette de sable à −29 m
const NEPT = { x: -130, z: -250, r: 46, floor: -29.5 };
function neptRelief(x, z, h) {
  const dx = x - NEPT.x, dz = z - NEPT.z; if (Math.abs(dx) > NEPT.r * 1.6 || Math.abs(dz) > NEPT.r * 1.6) return h;
  const a = Math.atan2(dz, dx), e = Math.hypot(dx, dz) / (NEPT.r * (1 + 0.12 * noise(Math.cos(a) * 1.4 + 20, Math.sin(a) * 1.4)));
  const f = NEPT.floor + 0.5 * noise(x * 0.06, z * 0.06) + 0.15 * noise(x * 0.25 + 3, z * 0.25) + 3.5 * smooth(0.45, 1.05, e) ** 1.5;
  return Math.min(h, lerp(f, h, smooth(0.95, 1.5, e)));
}
const neptIn = (x, z, k = 1.5) => Math.hypot(x - NEPT.x, z - NEPT.z) < NEPT.r * k;
const cityIn = (x, z, k = 1.5) => Math.hypot((x - CITY.x) / CITY.rx, (z - CITY.z - 3) / CITY.rz) < k;
const seaHash = (i, j, k) => { let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(k, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function seaRelief(x, z, h, o) {
  let rk = 0;
  // la fosse : un canyon aux parois en gradins, qui se creuse vers le large
  { const C = SEA_CANYON, mx = x + noise(x * 0.04 + 2, z * 0.04) * 4, mz = z + noise(x * 0.04, z * 0.04 - 6) * 4; let bd = 1e9, bw = 0, bf = 0;
    for (let s = 0; s < C.pts.length - 1; s++) {
      const [ax, az] = C.pts[s], [bx, bz] = C.pts[s + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = clamp(((mx - ax) * dx + (mz - az) * dz) / l2);
      const d = Math.hypot(mx - ax - dx * t, mz - az - dz * t); if (d < bd) { bd = d; bw = lerp(C.w[s], C.w[s + 1], t); bf = lerp(C.f[s], C.f[s + 1], t); }
    }
    bw *= 1 + 0.25 * noise(x * 0.06 + 9, z * 0.06);
    if (bd < bw + 9) {
      const W = 4.5, u = clamp((bd - bw) / W), st = 3, uu = u * st + noise(x * 0.15, z * 0.15) * 0.3, fl = Math.floor(uu);
      const prof = clamp((fl + smooth(0.55, 1, uu - fl)) / st);   // parois en marches : vires et ressauts
      const base = Math.min(bf, h - 9), floor = base + 1.2 * (bd / bw) ** 2 * (bd < bw ? 1 : 0) + noise(x * 0.2, z * 0.2) * 0.6;
      const hc = bd < bw ? floor : lerp(base + 1.2, h, prof);
      if (hc < h) { rk = Math.max(rk, smooth(0, 0.3, u) * smooth(1, 0.7, u)); h = hc; }
    }
  }
  // trous bleus : parois presque verticales, une lèvre rocheuse, un fond en cuvette (sable)
  for (const T of SEA_HOLES) {
    const dx = x - T.x, dz = z - T.z, D = Math.hypot(dx, dz); if (D > T.r * 2.2) continue;
    const a = Math.atan2(dz, dx), rr = T.r * (1 + 0.14 * noise(Math.cos(a) * 1.5 + T.x, Math.sin(a) * 1.5) + 0.05 * noise(x * 0.3, z * 0.3)), s = D / rr;
    const bowl = T.d + 5 * s * s;
    if (s < 1) { const hh = lerp(bowl, h, smooth(0.86, 1, s) ** 0.6); if (hh < h) h = hh; }
    rk = Math.max(rk, smooth(0.7, 0.95, s) * smooth(1.6, 1.0, s));
    if (s > 0.95 && s < 1.5) h += 0.9 * smooth(1.5, 1.1, s) * smooth(0.95, 1.1, s);   // lèvre
  }
  // aiguilles : pitons rocheux qui montent du fond près du tombant
  for (const N of SEA_NEEDLES) {
    const dx = x - N.x, dz = z - N.z; if (Math.abs(dx) > N.r * 4 || Math.abs(dz) > N.r * 4) continue;
    const a = Math.atan2(dz, dx), d = Math.hypot(dx, dz) / (N.r * (1 + 0.25 * noise(Math.cos(a) * 2 + N.x, Math.sin(a) * 2) + 0.1 * noise(x * 0.4, z * 0.4)));
    let hn = N.top + noise(x * 0.5, z * 0.5) * 0.8 - Math.pow(d, 2.2) * N.r * 1.1;
    hn = Math.floor(hn / 2.2) * 2.2 + (hn % 2.2 + 2.2) % 2.2 * 0.5;   // strates
    if (hn > h) { h = hn; rk = 1; }
  }
  h = cityRelief(x, z, h); h = neptRelief(x, z, h);
  const r = Math.hypot(x, z), deepOK = h < -7 && r < 420 && !cityIn(x, z) && !neptIn(x, z);
  // failles : fractures droites du calcaire (diaclases), un peu brisées, en familles parallèles par zone
  if (deepOK) {
    const S = 64, i = Math.floor(x / S), j = Math.floor(z / S);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
      if (seaHash(a, b, 11) > 0.42) continue;
      const fam = Math.floor(a / 3) * 7 + Math.floor(b / 3), ang = seaHash(fam, 3, 12) * Math.PI + (seaHash(a, b, 13) - 0.5) * 0.5;
      const cx = (a + 0.5) * S + (seaHash(a, b, 14) - 0.5) * 30, cz = (b + 0.5) * S + (seaHash(a, b, 15) - 0.5) * 30, L = 16 + seaHash(a, b, 16) * 30;
      const ux = Math.cos(ang), uz = Math.sin(ang), px = x - cx, pz = z - cz, al = px * ux + pz * uz;
      if (Math.abs(al) > L + 3) continue;
      const kink = Math.abs(al) * 0.12 * (seaHash(a, b, 17) - 0.5) + noise(al * 0.18 + a, b) * 0.9;   // tracé brisé
      const lat = Math.abs(-px * uz + pz * ux - kink), w = (0.9 + seaHash(a, b, 18) * 1.1) * smooth(L + 2, L - 6, Math.abs(al));
      if (lat < w + 1.2 && w > 0.05) {
        const k = smooth(w + 1.0, w * 0.6, lat), dep = (3 + seaHash(a, b, 19) * 4) * smooth(L + 2, L - 10, Math.abs(al));
        h -= k * dep; rk = Math.max(rk, smooth(w + 1.4, w, lat));
      }
    }
  }
  // marmites : petits trous ronds creusés dans la roche
  if (deepOK) {
    const S = 26, i = Math.floor(x / S), j = Math.floor(z / S);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
      if (seaHash(a, b, 1) > 0.13) continue;
      const px = (a + 0.2 + seaHash(a, b, 2) * 0.6) * S, pz = (b + 0.2 + seaHash(a, b, 3) * 0.6) * S, pr = 1.6 + seaHash(a, b, 4) * 2.4, s = Math.hypot(x - px, z - pz) / pr;
      if (s < 1.35) { h -= (2 + seaHash(a, b, 5) * 2.5) * smooth(1, 0.65, s); h += 0.35 * smooth(1, 1.15, s) * smooth(1.35, 1.15, s); rk = Math.max(rk, smooth(1.3, 0.8, s) * smooth(0.2, 0.75, s)); }
    }
  }
  if (o) o.rock = rk;
  return h;
}
// lignes j0..j1 de la grille (hauteur, roche, posidonie) : calculées en parallèle dans des Workers (monde-worker.js),
// ou ici même si les Workers ne sont pas disponibles
const _sr = {};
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
    if (h < -2) { h = seaRelief(x, z, h, _sr); rock = Math.max(rock, _sr.rock); }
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
const START_NAME = 'Calanquière';        // nom de l'île de départ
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
  if (Math.floor(TROP.x / CB) === i && Math.floor(TROP.z / CB) === j) { BCELLS.set(k, TROP); return TROP; }   // l'île tropicale (fixe, 01c)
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
function lakeF(L, a) { if (L.round) return 1; const n = L.trop ? noise : pn; return clamp(1 + 0.3 * n(Math.cos(a) * 1.1 + L.sd, Math.sin(a) * 1.1 - L.sd) + 0.14 * n(Math.cos(a) * 2.6 - L.sd, Math.sin(a) * 2.6 + L.sd) + 0.05 * n(Math.cos(a) * 6 + L.sd, Math.sin(a) * 6), 0.55, 1.6); }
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
// lac à ciel ouvert (pas celui de la grotte, caché sous la montagne) : pour les décors et la faune
const openLakeAt = (x, z, m) => { const L = lakeAt(x, z, m); return L && !L.cave ? L : null; };
const seaLevel = (x, z) => { const L = lakeAt(x, z); return L ? L.L : 0; };
// lacs dont le disque touche une zone carrée (pour les cartes)
function lakesIn(cx, cz, half) {
  const out = [];
  for (let i = Math.floor((cx - half) / CB) - 1; i <= Math.floor((cx + half) / CB) + 1; i++) for (let j = Math.floor((cz - half) / CB) - 1; j <= Math.floor((cz + half) / CB) + 1; j++) {
    const it = biomeCell(i, j); if (it) for (const L of it.lakes) if (!L.cave && Math.abs(L.x - cx) < half + L.r * 1.7 && Math.abs(L.z - cz) < half + L.r * 1.7) out.push(L);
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
  if (bi && bi.fixed) {   // l'île tropicale remplace le fond généré (son tombant doit rester profond)
    const bh = tropShape(x, z, _bo), k = _bo.rep;
    h = lerp(h, bh, k); rock = lerp(rock, _bo.rock, k); cliff *= 1 - k;
    out.bt = _bo.w; out.lake = _bo.lake;
  } else if (bi) {
    const bh = bShape(bi, x, z, _bo);
    if (bh > h) { h = bh; cliff = _bo.cliff; rock = Math.max(rock * (1 - _bo.w), _bo.rock); }
    const w = _bo.w; if (bi.bi === 0) out.bt = w; else if (bi.bi === 1) out.bm = w; else out.bj = w;
    out.lake = _bo.lake;
  }
  h = Math.max(h, -80);
  if (bi && bi.fixed) { h = tHoleCarve(x, z, h, _bo); if (_bo.hr) { rock = Math.max(rock, _bo.hr); cliff = 0; } }   // le Grand Trou Bleu (sous le plancher)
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

// ──── 01c-tropique.js
// ════════════════════════════════════════════════════════════════════
//  L'île tropicale (fixe, la même quelle que soit la graine) : à 2 km à l'ENE de l'île de départ.
//  Île haute de basalte : pitons et crêtes cannelées couverts de forêt, une grande vallée en amphithéâtre
//  avec une cascade de 30 m qui tombe dans un bassin d'eau douce, puis une rivière qui descend jusqu'au lagon.
//  Plaine côtière à cocotiers, plages blanches, lagon turquoise semé de patates de corail, récif-barrière
//  avec des motus, une passe face à l'île de départ (en face de l'embouchure : l'eau douce empêche le corail),
//  et dehors un tombant qui plonge vers le bleu.
//  Repère local : u = vers l'île de départ (la passe, l'embouchure), w = en travers. Bruit : celui de 00-base
//  (graine fixe), pour que l'île ne change jamais.
// ════════════════════════════════════════════════════════════════════
// ⟦ouvrier
const TROP = (() => {
  const x = 1820, z = -820, l = Math.hypot(x, z), ux = -x / l, uz = -z / l;   // u : vers le départ
  const T = { x, z, type: 'tropicale', bi: 0, fixed: true, name: 'Île Émeraude', ux, uz, wx: -uz, wz: ux,
    Au: 250, Aw: 285, Rr: 1.8, H: 128, s: 0, asp: 1, ca: 1, sa: 0, lakes: [] };
  T.reach = T.Aw * T.Rr * 1.3 + 230;   // au-delà du tombant, le fond rejoint celui du monde généré
  return T;
})();
const tLoc = (x, z) => { const dx = x - TROP.x, dz = z - TROP.z; return [dx * TROP.ux + dz * TROP.uz, dx * TROP.wx + dz * TROP.wz]; };
const tW = (u, w) => [TROP.x + u * TROP.ux + w * TROP.wx, TROP.z + u * TROP.uz + w * TROP.wz];
// pitons (u, w, hauteur, rayon, exposant) : le grand piton derrière la cascade, un second au sud, des épaulements
const T_PEAKS = [
  { u: -45, w: 55, h: 128, r: 215, e: 1.35, name: 'Mont Hiva' }, { u: -62, w: -132, h: 98, r: 150, e: 1.4, name: 'Pic du Sud' },
  { u: 2, w: 16, h: 95, r: 165, e: 1.15 }, { u: 38, w: 178, h: 62, r: 112, e: 1.3 }, { u: 85, w: -74, h: 58, r: 110, e: 1.3 },
  { u: -140, w: 40, h: 70, r: 120, e: 1.3 },
];
// ── la vallée : axe (u → w), fond, largeur, raideur des parois
const T_AXIS = [[-30, 30], [-10, 24], [10, 18], [30, 13], [45, 12], [53, 11], [70, 14], [90, 18], [110, 12], [130, 5], [150, -4], [170, -10], [190, -9], [210, -4], [230, 3], [250, 8], [275, 10], [300, 10]];
function tInterp(K, u) {
  if (u <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++) if (u <= K[i][0]) { const a = K[i - 1], b = K[i], t = (u - a[0]) / (b[0] - a[0]); return lerp(a[1], b[1], t * t * (3 - 2 * t) * 0.35 + t * 0.65); }
  return K[K.length - 1][1];
}
const T_LIP = 40, T_CLIFF = 3.2, T_UP0 = 44;          // rebord de la cascade (u), largeur de la chute de la paroi, altitude du rebord
const T_POOL = { u: 51, r: 10.5, L: 14.3, d: 3.4 };   // bassin au pied de la cascade (sa rive amont mord dans la falaise)
// surface de la rivière (u → m) : rapides entre 80 et 115
const T_RIV = [[62, 14.25], [72, 13.9], [82, 12.9], [92, 10.9], [102, 9.6], [115, 8.1], [140, 5.7], [175, 3.2], [210, 1.55], [238, 0.45], [252, -0.1], [290, -0.4]];
const tValleyW = u => tInterp(T_AXIS, u);
const tUpper = u => T_UP0 + (T_LIP - u) * 0.52;                              // fond de la haute vallée (au-dessus de la cascade)
const tRivS = u => tInterp(T_RIV, u);
// point d'impact de la chute (parabole : vitesse au rebord 2,2 m/s)
const T_FALL_U = T_LIP - 0.3 + 2.2 * Math.sqrt(2 * (T_UP0 - 0.2 - T_POOL.L) / 9.81);
// ── la grotte sous la cascade : repère (u, w' = w − axe de la vallée au pied de la chute, y)
//    On n'y entre qu'en plongée : un puits s'ouvre au fond du bassin, près du pied de la chute ; il descend
//    à ~8 m, file sous la falaise (intacte : rien ne se voit d'en haut) et remonte dans une immense salle
//    creusée sous la montagne, autour d'un lac intérieur (même niveau que le bassin). La grille n'est creusée
//    qu'au puits ; tout le reste est un volume de roche enfoui (06b).
const T_CAVE = { wc: 0, L: T_POOL.L,
  tube: [[49.5, -4, -4.6], [49.5, -4, -8], [44.5, -3.6, -8.4], [40.5, -3.2, -7.9], [36.5, -2.9, -6.4], [33.5, -2.6, -4.6], [31, -2.2, -2.6]],   // (u, w', y − L) ; le 1er tronçon est le puits
  tR: 1.9, tRy: 1.6, shR: 3.6, pitR: 4.6,   // siphon (rayons), puits (rayon), entonnoir dans la grille
  // salle : plusieurs chambres fondues (ellipsoïdes, y − L) — la nef, le fond haut, la galerie latérale
  halls: [{ u: 17, w: -3, rU: 17, rW: 13, y: 4, rY: 12 }, { u: 1, w: 2, rU: 10, rW: 10, y: 6, rY: 13 }, { u: 21, w: -16.5, rU: 12, rW: 6, y: 2, rY: 6.5 }],
  lake: { u: 21, w: -3, rU: 12.5, rW: 8 },                    // lac intérieur (le reste : grèves de galets, gours)
  pil: [[11, -11, 1.6], [6.5, 3.5, 1.2], [27.5, 5.5, 1], [16.5, 6.5, 0.8], [29, -12.5, 0.9], [-4, -4, 1.4]] };   // piliers (u, w', r)
T_CAVE.wc = tInterp(T_AXIS, T_FALL_U);
const tSegD = (u, w, a) => { const [u0, w0, u1, w1] = a, du = u1 - u0, dw = w1 - w0, l2 = du * du + dw * dw, t = l2 > 1e-6 ? clamp(((u - u0) * du + (w - w0) * dw) / l2) : 1; return [Math.hypot(u - u0 - du * t, w - w0 - dw * t), t]; };
// siphon : distance en plan à son axe (− rayon) et hauteur de son plancher au plus près (le plus bas à égalité : le puits)
function tTubePlan(u, wp) {
  const T = T_CAVE.tube; let best = 99, fy = 0;
  for (let k = 0; k < T.length - 1; k++) { const a = T[k], b = T[k + 1], [d, t] = tSegD(u, wp, [a[0], a[1], b[0], b[1]]), y = lerp(a[2], b[2], t); if (d < best - 0.01 || (d < best + 0.01 && y < fy)) { best = Math.min(best, d); fy = y; } }
  return [best - T_CAVE.tR, T_CAVE.L + fy - T_CAVE.tRy];
}
// siphon : distance 3D (y aplati : section ovale)
function tTubeD(u, wp, y) {
  const T = T_CAVE.tube, ky = T_CAVE.tR / T_CAVE.tRy, yy = (y - T_CAVE.L) * ky; let best = 99;
  for (let k = 0; k < T.length - 1; k++) {
    const a = T[k], b = T[k + 1], du = b[0] - a[0], dw = b[1] - a[1], dy = (b[2] - a[2]) * ky;
    const t = clamp(((u - a[0]) * du + (wp - a[1]) * dw + (yy - a[2] * ky) * dy) / (du * du + dw * dw + dy * dy));
    best = Math.min(best, Math.hypot(u - a[0] - du * t, wp - a[1] - dw * t, yy - a[2] * ky - dy * t));
  }
  return best - T_CAVE.tR;
}
// en plan : < 1 dans une des chambres
const tHallPlan = (u, wp) => { let m = 99; for (const H of T_CAVE.halls) m = Math.min(m, Math.hypot((u - H.u) / H.rU, (wp - H.w) / H.rW)); return m; };
// sol de la salle : fond du lac (−4,4 m), grèves de galets qui remontent vers les parois, gradins de gours au bord de l'eau
function tHallFloor(u, wp) {
  const K = T_CAVE.lake, d = Math.hypot((u - K.u) / K.rU, (wp - K.w) / K.rW) + noise(u * 0.11 - 3, wp * 0.11) * 0.12, k = smooth(0.55, 1.3, d);
  const gours = k > 0.85 && k < 0.999 ? (Math.floor(k * 9) / 9 - k) * 0.5 : 0;   // petits ressauts concentriques
  return T_CAVE.L + lerp(-4.4, 0.75, k) + gours + 0.25 * noise(u * 0.3 + 7, wp * 0.3) + 0.12 * noise(u * 1.1, wp * 1.1 - 4) + 0.45 * smooth(1.3, 2.3, d);
}
// le puits : distance en plan à son bord (99 loin), pour la grille (creux) et les décors (rien au-dessus)
const tCavePD = (u, w) => { const P = T_CAVE.tube[0]; return Math.abs(u - P[0]) < 8 ? Math.hypot(u - P[0], w - T_CAVE.wc - P[1]) - T_CAVE.pitR : 99; };
const tCaveNear = (u, w) => u > -15 && u < 57 && Math.abs(w - T_CAVE.wc + 5) < 22;
// sol sous la montagne (salle, siphon) pour qui s'y trouve (y sous la voûte) ; null ailleurs
function tCaveFloorAt(x, z, y) {
  if (Math.abs(x - TROP.x) > 400 || Math.abs(z - TROP.z) > 400) return null;
  if (y === undefined || y > T_CAVE.L + 22) return null;   // sans hauteur : la surface (décors, bateau)
  const [u, w] = tLoc(x, z); if (!tCaveNear(u, w)) return null;
  const wp = w - T_CAVE.wc;
  // large (la roche, c'est caveSDF) ; là où le siphon passe sous la salle ou le bassin, son plancher pour qui est dedans
  let f = tHallPlan(u, wp) < 1.12 ? tHallFloor(u, wp) : null;
  const [d, fy] = tTubePlan(u, wp);
  if (d < 1.5 && y < fy + 2 * T_CAVE.tRy + 0.2) f = f === null ? fy : Math.min(f, fy);
  const S = T_CAVE.tube[0]; if (Math.hypot(u - S[0], wp - S[1]) < T_CAVE.shR + 1.5 && y < T_CAVE.L - 1.5) f = f === null ? T_CAVE.L - 9.4 : Math.min(f, T_CAVE.L - 9.4);   // fond du puits
  return f;
}
// sol « d'avant le puits », pour le volume de roche
const _tnc = { noCave: true };
const tCaveH0 = (x, z) => tropShape(x, z, _tnc);
const tCaveRoof = () => null;   // (plus de dessus de grotte où marcher : la falaise est intacte)
function tFloor(u) {
  if (u < T_LIP) return tUpper(u) + Math.max(0, -12 - u) * 1.6;            // tête de la haute vallée : elle remonte
  if (u < T_LIP + T_CLIFF) { const k = (u - T_LIP) / T_CLIFF; return lerp(T_UP0, T_POOL.L + 0.45, k * k * (3 - 2 * k)); }   // paroi de la cascade
  if (u < 62) return T_POOL.L + 0.45;
  return tRivS(u) + lerp(1.25, 0.55, smooth(110, 250, u));
}
const tFw = u => u < T_LIP ? 8 : u < 66 ? 15 : lerp(11, 30, smooth(80, 245, u));                     // demi-largeur du fond
const tWallK = u => u < T_LIP ? 1.05 : u < 70 ? 2.3 : lerp(1.25, 0.32, smooth(90, 240, u));          // raideur des parois
// le bassin = un lac d'eau douce (même machinerie que les lacs de montagne : lakeAt, seaLevel, brouillard sous l'eau)
{
  const [px, pz] = tW(T_POOL.u, tValleyW(T_POOL.u)), rot = Math.atan2(TROP.uz, TROP.ux);
  TROP.lakes.push({ x: px, z: pz, r: T_POOL.r, L: T_POOL.L, d: T_POOL.d, e: 0.82, ca: Math.cos(rot), sa: Math.sin(rot), sd: 17.3, trop: true });
  // lac de la grotte (sous la montagne) : même niveau ; ellipse ronde qui couvre la salle et le siphon.
  // Elle déborde sous le relief : sans effet en surface (le sol y est bien plus haut), jamais sur les cartes.
  const cu = 18, cr = 32, [cx, cz] = tW(cu, T_CAVE.wc - 5);   // couvre salle et siphon (u −14..50)
  TROP.lakes.push({ x: cx, z: cz, r: cr, L: T_POOL.L, d: 0, e: 15 / cr, ca: Math.cos(rot), sa: Math.sin(rot), sd: 0, trop: true, cave: true, round: true });
}
const T_CAMP = { u: 226, w: 44 };                     // le vieux campement, sur la plaine près de l'embouchure
{ const [x, z] = tW(T_CAMP.u, T_CAMP.w); T_CAMP.x = x; T_CAMP.z = z; }
// motus : îlots de sable sur le récif (angle dans l'ellipse du récif, demi-étendue angulaire, hauteur)
const T_MOTU = [{ a: 0.95, s: 0.17, h: 1.9, name: 'Motu Iti' }, { a: 1.95, s: 0.34, h: 2.4, name: 'Motu Roa' }, { a: 2.95, s: 0.12, h: 1.6 }, { a: -1.25, s: 0.38, h: 2.6, name: 'Motu Tahi' }, { a: -2.35, s: 0.15, h: 1.8 }];
// baies (angle, demi-étendue, profondeur) et caps : la côte n'est pas un ovale
const T_BAYS = [{ a: 1.45, s: 0.3, k: 0.2, name: 'Baie des Tortues' }, { a: -2.2, s: 0.22, k: 0.17 }, { a: 2.75, s: 0.16, k: 0.12 }, { a: -0.75, s: 0.14, k: 0.1 }];
const T_CAPES = [{ a: 0.62, s: 0.1, k: 0.13 }, { a: 2.25, s: 0.12, k: 0.15, name: 'Pointe Noire' }, { a: -1.55, s: 0.11, k: 0.14 }, { a: -2.85, s: 0.1, k: 0.1 }];
const tBump = (a, B) => { let k = 0; for (const b of B) { const d = Math.abs(angDiffW(a, b.a)) / b.s; if (d < 1) k += b.k * (1 - d * d) ** 2; } return k; };
const tCoastF = a => 1 + ((0.13 * noise(Math.cos(a) * 1.7 + 3.1, Math.sin(a) * 1.7 - 1.3) + 0.07 * noise(Math.cos(a) * 4.1 - 2, Math.sin(a) * 4.1 + 7) + 0.03 * noise(Math.cos(a) * 9 + 5, Math.sin(a) * 9))
  - tBump(a, T_BAYS) + tBump(a, T_CAPES)) * smooth(0.06, 0.4, Math.abs(a));
// le récif : plus loin sous le vent (au sud-ouest), plus près au vent
const tReefF = a => 1 + 0.11 * noise(Math.cos(a) * 1.6 + 11, Math.sin(a) * 1.6 + 4) + 0.04 * noise(Math.cos(a) * 5 - 5, Math.sin(a) * 5) + 0.1 * Math.cos(a - 0.35) + 0.035 * Math.cos(2 * a + 1.1) - 0.3 * tBump(a, T_CAPES);
// distance (m, signée) à l'axe de la rivière et infos du cours d'eau en (u, w) ; null hors du lit
function tRiver(u, w) {
  if (u < -8 || u > 300) return null;
  const d = Math.abs(w - tValleyW(u));
  if (u < T_LIP) { const rw = 1.15; return d < rw + 4 ? { d, rw, S: tUpper(u) - 0.22, dp: 0.42, up: true } : null; }
  if (u < 62) return null;
  const rw = lerp(1.7, 4.6, smooth(64, 250, u));
  return d < rw + 6 ? { d, rw, S: tRivS(u), dp: lerp(0.55, 0.95, smooth(64, 250, u)), up: false } : null;
}
// creuse un lac (bassin) : copie de la cuvette / rive des lacs de montagne
function lakeCarve(L, h, x, z) {
  if ((x - L.x) ** 2 + (z - L.z) ** 2 > (L.r * 4.2) ** 2) return [h, 0];
  const sl = lakeS(L, x, z); if (sl > 2.9) return [h, 0];
  if (sl < 1) { const k = 0.8 + 0.25 * fbm(x * 0.04 + L.sd, z * 0.04 - L.sd, 2); h = L.L - 0.15 - L.d * (1 - Math.pow(sl, 1.6)) * k; }
  else { const bank = L.L + 0.05 + (sl - 1) * L.r * 0.08; h = h > bank ? bank + (h - bank) * smooth(1.0, 2.3, sl) : lerp(bank, h, smooth(1.5, 2.9, sl)); }
  return [h, smooth(1.25, 0.95, sl)];
}
// le bassin de la cascade : fosse d'érosion sous la chute, gradins de basalte, rive amont = la falaise
// (on n'adoucit que les rives basses : la falaise tombe droit dans l'eau)
function tPoolCarve(L, h, x, z, u, w) {
  if ((x - L.x) ** 2 + (z - L.z) ** 2 > (L.r * 3.4) ** 2) return [h, 0];
  const sl = lakeS(L, x, z); if (sl > 2.6) return [h, 0];
  if (sl < 1) {
    const pi = Math.hypot(u - T_FALL_U, w - T_CAVE.wc);
    let dq = L.d * (1 - Math.pow(sl, 2.2)) * (0.85 + 0.3 * fbm(x * 0.05 + 3, z * 0.05, 2)) + 3.4 * smooth(7.5, 0.5, pi) * smooth(1, 0.72, sl);
    const st = 0.7, f = dq / st, k = Math.floor(f);
    dq = lerp(dq, (k + smooth(0.55, 0.95, f - k)) * st, 0.7 * smooth(0.3, 1.4, dq));   // gradins
    return [L.L - 0.12 - dq, 1];
  }
  const low = smooth(L.L + 5, L.L + 2, h), bank = L.L + 0.05 + (sl - 1) * L.r * 0.08;
  const hb = h > bank ? bank + (h - bank) * smooth(1.0, 2.3, sl) : lerp(bank, h, smooth(1.5, 2.6, sl));
  return [lerp(h, hb, low), smooth(1.25, 0.95, sl)];
}
// ── le relief ; o reçoit rock (corail / récif), w (poids du biome), rep (part de l'île face au fond généré), lake, et e (m depuis le récif)
function tropShape(x, z, o) {
  const [u, w] = tLoc(x, z);
  const ar = Math.atan2(w / TROP.Aw, u / TROP.Au), rn = Math.hypot(u / TROP.Au, w / TROP.Aw);
  // ── la terre : plaine côtière, puis le massif
  const t = rn / tCoastF(ar);
  let land = t < 1 ? 0.35 + 2.6 * smooth(1, 0.82, t) + 0.9 * fbm(x * 0.03, z * 0.03, 2) * smooth(0.97, 0.84, t) : 0.35 - (t - 1) * TROP.Au * 0.085;
  let m = 50 * Math.pow(smooth(0.86, 0.12, t), 1.2);
  // pitons : sommet arrondi (rayon de courbure ~20 % du rayon), réunis par un max doux (cols arrondis, pas d'arêtes vives)
  for (const p of T_PEAKS) {
    const c = p.r * 0.2, d = Math.hypot(Math.hypot(u - p.u, w - p.w), c) - c, R = p.r * 1.04 - c;
    if (d < R) { const v = p.h * Math.pow(1 - d / R, p.e), kk = 14, hh = clamp(0.5 + 0.5 * (v - m) / kk); m = lerp(m, v, hh) + kk * hh * (1 - hh); }
  }
  if (m > 0.5) {
    // crêtes cannelées : sillons qui rayonnent autour du massif (moins marqués au-dessus de la cascade)
    const cu = u + 30, cw = w - 20, ang = Math.atan2(cw, cu), rr = Math.hypot(cu, cw);
    const fl = ridged(ang * 4.4 + fbm(x * 0.006, z * 0.006, 2) * 1.2, rr * 0.01 + 3.3, 2);
    const keep = smooth(25, 85, Math.hypot(u - 38, w - 12));
    m *= 1 + (fl - 0.62) * 0.38 * smooth(0.1, 0.5, t) * keep * smooth(0, 40, m) * smooth(125, 70, m);   // sillons doux, pas sur les sommets
    m += fbm(x * 0.035 + 4, z * 0.035, 2) * 1.3 * smooth(2, 15, m);
    const edge = 0.76 + 0.2 * noise(Math.cos(ar) * 1.3 + 9, Math.sin(ar) * 1.3 - 2) - 0.25 * smooth(0.5, 0.05, Math.abs(ar));   // promontoires ; pas au bout de la vallée
    m *= smooth(edge + 0.2, edge - 0.14, t);
  }
  land += m;
  // ── la vallée de la cascade
  let lake = 0, rock = 0;
  if (u > -60 && u < 300) {
    const vd = Math.abs(w - tValleyW(u)), hv = tFloor(u) + tWallK(u) * Math.pow(Math.max(0, vd - tFw(u)), 1.22);
    if (hv < land) land = hv;
    const P = TROP.lakes[0]; const [lh, lk] = tPoolCarve(P, land, x, z, u, w); land = lh; lake = lk;
    const rv = tRiver(u, w);
    if (rv) {   // lit de la rivière : creux sous la surface, berges qui remontent
      const bed = rv.d < rv.rw ? rv.S - rv.dp * (1 - (rv.d / rv.rw) ** 2) - 0.05 : rv.S + 0.18 + (rv.d - rv.rw) * (rv.up ? 0.5 : 0.32);
      if (bed < land) land = bed;
      lake = Math.max(lake, smooth(rv.rw + 0.6, rv.rw - 0.4, rv.d) * (rv.S > 0.3 ? 1 : 0));
    }
  }
  // le puits de la grotte, au fond du bassin : un entonnoir (la roche du volume enfoui en fait les parois, 06b)
  let caveRock = 0;
  if (!(o && o.noCave) && tCaveNear(u, w)) { const pd = tCavePD(u, w); if (pd < 0.8) { land = Math.min(land, lerp(T_CAVE.L - 9.8, land, smooth(-1.2, 0.8, pd))); caveRock = 1; } }
  // le campement : un replat
  { const d = Math.hypot(x - T_CAMP.x, z - T_CAMP.z); if (d < 11) land = lerp(land, 1.75 + 0.1 * noise(x * 0.3, z * 0.3), smooth(11, 6, d)); }
  // ── le lagon : sable corallien, trous bleus, patates de corail
  const lf0 = -3.3 + 1.0 * fbm(x * 0.012 + 2, z * 0.012, 3) - 2.8 * smooth(0.15, 0.55, fbm(x * 0.0045 + 5, z * 0.0045 - 3, 2));
  const bz = smooth(0.0, 0.35, fbm(x * 0.007 - 8, z * 0.007 + 1, 2)), bb = Math.max(0, ridged(x * 0.036 + 3, z * 0.036 - 1, 3) - 0.6) / 0.27;
  const bom = Math.min(Math.pow(bb, 0.7) * 3.4 * bz, -0.7 - lf0);
  const lf = lf0 + Math.max(0, bom);
  rock = smooth(0.15, 0.6, bb * bz) * smooth(0.3, 1.2, bom);
  // ── le récif-barrière
  const tr = rn / (TROP.Rr * tReefF(ar)), e = (tr - 1) * TROP.Rr * lerp(TROP.Au, TROP.Aw, Math.abs(Math.sin(ar)));
  const top = -0.5 + 0.3 * noise(x * 0.06, z * 0.06) + 0.15 * noise(x * 0.21 + 3, z * 0.21);
  let h;
  if (e > 12) {
    // dehors : pente à éperons et sillons, puis le tombant
    const groove = Math.sin(ar * 95 + noise(x * 0.02, z * 0.02) * 3) * 1.3 * smooth(12, 22, e) * smooth(44, 32, e);
    h = top - (e - 12) * 0.42 + groove;
    if (e > 37) h = Math.min(h, top - 10.5 - (e - 37) * 2.9 + noise(x * 0.04, z * 0.04) * 3);
    rock = Math.max(rock, smooth(10, 18, e) * smooth(140, 90, e));
  } else {
    const inner = Math.max(lf, land);
    const rs = e < -36 ? -99 : e < -12 ? lerp(lf, top, smooth(-36, -12, e)) : top;
    h = Math.max(inner, rs);
    rock = Math.max(rock, smooth(-30, -12, e) * (land < -0.2 ? 1 : 0));
  }
  // motus de sable sur le récif
  let motu = 0;
  for (const M of T_MOTU) {
    const k = smooth(M.s, M.s * 0.4, Math.abs(angDiffW(ar, M.a))); if (k <= 0) continue;
    const half = (12 + 14 * k) * (0.75 + 0.5 * noise(ar * 18 + M.a * 7, 3.7)), b = Math.max(0, 1 - ((e - 3) / half) ** 2);
    if (b > 0) { h = Math.max(h, -0.6 + (M.h + 0.6) * Math.pow(b, 0.55) * k + fbm(x * 0.05, z * 0.05, 2) * 0.3 * k); motu = Math.max(motu, k * b); }
  }
  rock *= 1 - smooth(0.05, 0.4, motu);
  // la passe : une brèche dans le récif face au départ, un chenal qui rejoint l'embouchure
  const pf = smooth(34, 17, Math.abs(w - 9)) * smooth(262, 300, u);
  if (pf > 0) {
    const ph = e < -12 ? lerp(-6.5, -14.5, smooth(-110, -12, e)) : -14.5 - (e + 12) * 0.2 + noise(x * 0.05, z * 0.05) * 1.5;
    const ph2 = e > 37 ? Math.min(ph, top - 10.5 - (e - 37) * 2.9) : ph;
    h = e < -12 ? Math.min(h, lerp(h, ph2, pf)) : lerp(h, ph2, pf);
    rock *= 1 - pf * 0.8;
  }
  h = Math.max(h, -80);
  rock = Math.max(rock, caveRock);
  if (o) {
    o.rock = clamp(rock); o.lake = lake; o.e = e; o.motu = motu;
    o.w = smooth(TROP.reach - 40, TROP.reach - 160, Math.hypot(x - TROP.x, z - TROP.z));
    o.rep = smooth(170, 70, e);
  }
  return h;
}
// ── le Grand Trou Bleu : un aven effondré au milieu du lagon (côté Motu Iti), rond, 64 m de large, 236 m de fond.
//  Un anneau de corail l'entoure à fleur d'eau ; dedans, la paroi tombe à pic, avec deux vires (−14 et −42 m),
//  un talus d'éboulis vers −95 m, puis un entonnoir qui se resserre jusqu'au fond de vase (le noir complet).
//  Appliqué après le plancher de −80 m du monde généré (procSample).
const T_HOLE = (() => { const a = 0.35, rn = 1.5, [x, z] = tW(TROP.Au * rn * Math.cos(a), TROP.Aw * rn * Math.sin(a)); return { x, z, R: 32, bottom: -236, name: 'le Grand Trou Bleu' }; })();
// profil (rayon relatif s → hauteur), du bord vers le centre
const T_HOLE_PROF = [[1.0, -1.8], [0.975, -13.6], [0.905, -14.6], [0.87, -41], [0.79, -42.6], [0.745, -93], [0.63, -99], [0.35, -226], [0.2, -234], [0, -236]];
const tHoleIn = (x, z, k = 1) => Math.abs(x - T_HOLE.x) < T_HOLE.R * k && Math.abs(z - T_HOLE.z) < T_HOLE.R * k && Math.hypot(x - T_HOLE.x, z - T_HOLE.z) < T_HOLE.R * k;
function tHoleCarve(x, z, h, o) {
  if (o) o.hr = 0;
  const T = T_HOLE, dx = x - T.x, dz = z - T.z; if (Math.abs(dx) > T.R * 1.6 || Math.abs(dz) > T.R * 1.6) return h;
  const D = Math.hypot(dx, dz), a = Math.atan2(dz, dx);
  const rr = T.R * (1 + 0.06 * noise(Math.cos(a) * 1.3 + 40, Math.sin(a) * 1.3 - 7) + 0.025 * noise(Math.cos(a) * 5 - 3, Math.sin(a) * 5 + 2)), s = D / rr;
  if (s >= 1) {   // l'anneau de corail : il affleure presque, découpé en têtes
    const k = smooth(1.5, 1.04, s), rim = -1.1 + 0.45 * noise(x * 0.18, z * 0.18) - 0.6 * Math.max(0, noise(x * 0.07 + 5, z * 0.07));
    if (k > 0 && rim > h) h = lerp(h, rim, k);
    if (o) o.hr = k * 0.9;
    return h;
  }
  const Pf = T_HOLE_PROF; let y = Pf[Pf.length - 1][1];
  for (let i = 1; i < Pf.length; i++) if (s >= Pf[i][0]) { const [s0, y0] = Pf[i - 1], [s1, y1] = Pf[i], t = (s0 - s) / (s0 - s1); y = lerp(y0, y1, t); break; }
  // paroi : strates et bosses ; fond : vase à peine ondulée
  if (s > 0.35) y += 0.9 * noise(x * 0.3 + y * 0.05, z * 0.3) + 0.5 * noise(a * 9, y * 0.12);
  else y += 0.4 * noise(x * 0.08, z * 0.08);
  if (o) o.hr = s > 0.33 ? 1 : 0.15;
  return Math.min(h, y);
}
const angDiffW = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
// ouvrier⟧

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
  skUnder: U.wfUnder, skDeep: U.wfDeep, skLvl: U.wfCamLvl, wfTropK: U.wfTropK,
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

// ──── 02f-tropiques-modeles.js
// ════════════════════════════════════════════════════════════════════
//  Modèles de l'île tropicale (en plus du cocotier, de la fougère arborescente et de l'arbre de la jungle de 02c) :
//  à terre : pandanus (racines-échasses, touffes de feuilles en spirale), bananier sauvage (grandes feuilles
//  déchirées, régime), buissons fleuris (hibiscus rouge, tiaré blanc), noix de coco tombées, bois flotté ;
//  au récif : corail table, corail mou (champignon plissé), porites (massif bosselé), corail doigt,
//  anémones à poissons-clowns, bénitiers (manteau bleu vif), grandes gorgones et coraux fouets du tombant.
// ════════════════════════════════════════════════════════════════════
// feuille en lanière (pandanus) : nervure centrale, bords dentés, bout effilé
const strapTex = canvasTex(32, 256, (g, w, h) => {
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(w / 2, 0);
  for (let y = 0; y <= h; y += 8) g.lineTo(w / 2 + (w * 0.42) * Math.sin(Math.PI * Math.min(1, (h - y) / h * 1.15)) * (y % 16 ? 1 : 0.9), y);
  for (let y = h; y >= 0; y -= 8) g.lineTo(w / 2 - (w * 0.42) * Math.sin(Math.PI * Math.min(1, (h - y) / h * 1.15)) * (y % 16 ? 1 : 0.9), y);
  g.fill(); g.strokeStyle = 'rgb(200,200,180)'; g.lineWidth = 2; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
});
// feuille de bananier : large, nervure claire, nervures parallèles, déchirures qui laissent passer le jour
const bananaTex = canvasTex(128, 256, (g, w, h) => {
  const r = mulberry32(5);
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(w / 2, 2);
  g.bezierCurveTo(w * 1.02, h * 0.12, w * 1.02, h * 0.85, w / 2, h - 2); g.bezierCurveTo(-w * 0.02, h * 0.85, -w * 0.02, h * 0.12, w / 2, 2); g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.08)'; g.lineWidth = 1;
  for (let y = 10; y < h - 6; y += 5) { g.beginPath(); g.moveTo(w / 2, y); g.lineTo(0, y + 14); g.moveTo(w / 2, y); g.lineTo(w, y + 14); g.stroke(); }
  g.globalCompositeOperation = 'destination-out';
  for (let k = 0; k < 9; k++) { const y = 30 + r() * (h - 60), sd = r() < 0.5 ? -1 : 1; g.lineWidth = 1.5 + r() * 2; g.beginPath(); g.moveTo(w / 2 + sd * 6, y); g.lineTo(w / 2 + sd * w * 0.6, y + 18); g.stroke(); }
  g.globalCompositeOperation = 'source-over'; g.strokeStyle = 'rgb(235,235,200)'; g.lineWidth = 4; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
});
// fleur à cinq pétales (hibiscus, tiaré) : blanc, la couleur vient des sommets
const flowerTex = canvasTex(64, 64, (g, w) => {
  g.fillStyle = '#fff'; for (let k = 0; k < 5; k++) leafShape(g, w / 2, w / 2, w * 0.46, w * 0.22, k / 5 * TAU);
  g.fillStyle = 'rgb(255,230,150)'; g.beginPath(); g.arc(w / 2, w / 2, w * 0.07, 0, TAU); g.fill();
});
Object.assign(LM, {
  strap: lam({ map: strapTex, alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true }, { lw: 0.02, flutter: true, fakeNormal: true }),
  banana: lam({ map: bananaTex, alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true }, { lw: 0.025, flutter: true, fakeNormal: true }),
  flower: lam({ map: flowerTex, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true, emissive: 0x220a00 }, { lw: 0.03, flutter: true, fakeNormal: true }),
  anem: lam({ vertexColors: true, side: THREE.DoubleSide }, { sway: 0.12 }),
  clam: lam({ vertexColors: true, emissive: 0x041828 }, {}),
});
LM.strap.shadowSide = LM.banana.shadowSide = THREE.DoubleSide;
Object.assign(LDM, { strap: depthMat(strapTex, 0.45, 0.02, true), banana: depthMat(bananaTex, 0.45, 0.025, true), flower: depthMat(flowerTex, 0.5, 0.03, true) });

// ruban large (feuille) le long de points, normale vers le haut
function leafRibbon(gb, pts, w, c0, c1, prof = f => Math.sin(Math.PI * Math.min(1, f * 1.05 + 0.04))) {
  const n = pts.length;
  for (let k = 0; k < n - 1; k++) {
    const p = pts[k], q = pts[k + 1], d = q.clone().sub(p).normalize();
    let side = V(0, 1, 0).cross(d); if (side.lengthSq() < 1e-4) side = V(1, 0, 0); side.normalize();
    const f0 = k / (n - 1), f1 = (k + 1) / (n - 1), w0 = w * Math.max(0.05, prof(f0)), w1 = w * Math.max(0.05, prof(f1));
    const nrm = d.clone().cross(side).normalize(); if (nrm.y < 0) nrm.negate();
    const nn = nrm.multiplyScalar(0.6).add(V(0, 0.5, 0)).normalize(), b = gb.p.length / 3, ca = c0.clone().lerp(c1, f0), cb = c0.clone().lerp(c1, f1);
    for (const [pp, ww, ff, cc] of [[p, w0, f0, ca], [q, w1, f1, cb]]) for (const sg of [-1, 1]) {
      const v = pp.clone().addScaledVector(side, sg * ww / 2); gb.p.push(v.x, v.y, v.z); gb.n.push(nn.x, nn.y, nn.z); gb.uv.push(sg < 0 ? 0 : 1, 1 - ff); gb.c.push(cc.r, cc.g, cc.b);
    }
    gb.i.push(b, b + 1, b + 3, b, b + 3, b + 2);
  }
}
// pandanus : tronc penché qui se ramifie, racines-échasses à la base, une touffe de lanières en spirale au bout de chaque branche
function makePandanus() {
  const gb = new GB(), parts = [], H = R(3.2, 4.6), lean = V(R(-1, 1), 0, R(-1, 1)).normalize().multiplyScalar(R(0.4, 1.1));
  const look = { c0: '#5e5244', c1: '#9a8a74', ridges: 0, knob: 0.05 };
  const top = V(lean.x, H, lean.z), pts = [V(0, 0.9, 0), V(lean.x * 0.4, H * 0.5, lean.z * 0.4), top];
  parts.push(barkTube(pts, t => lerp(0.15, 0.1, t), { seg: 7, n: 8, ...look, seed: R(0, 40) }));
  // anneaux (cicatrices des feuilles) : la couleur suffit ; racines-échasses
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * TAU + R(-0.3, 0.3), y0 = R(0.6, 1.4), r = R(0.6, 1.2), p0 = V(Math.cos(a) * 0.08, y0, Math.sin(a) * 0.08);
    parts.push(barkTube([p0, V(Math.cos(a) * r * 0.5, y0 * 0.55, Math.sin(a) * r * 0.5), V(Math.cos(a) * r, -0.3, Math.sin(a) * r)], t => lerp(0.05, 0.035, t), { seg: 5, n: 5, c0: '#7a6a52', c1: '#b0a080', knob: 0.03, seed: i }));
  }
  const ends = [top];
  for (let k = 0; k < 2 + (rnd() < 0.5 ? 1 : 0); k++) {
    const a = R(0, TAU), s0 = V(lean.x * 0.75, H * R(0.65, 0.8), lean.z * 0.75), e = s0.clone().add(V(Math.cos(a) * R(0.9, 1.5), R(0.6, 1.1), Math.sin(a) * R(0.9, 1.5)));
    parts.push(barkTube([s0, s0.clone().lerp(e, 0.5).add(V(0, 0.2, 0)), e], t => lerp(0.08, 0.06, t), { seg: 5, n: 4, ...look })); ends.push(e);
  }
  const g0 = col('#3a5a26'), g1 = col('#8aa048'), yel = col('#c0b058');
  for (const e of ends) {
    for (let i = 0; i < 18; i++) {
      const a = i * 2.4, el = lerp(0.9, -0.5, (i % 6) / 6) + R(-0.2, 0.2), L = R(1.2, 1.7), dir = V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), p = [];
      for (let j = 0; j <= 5; j++) { const f = j / 5; p.push(e.clone().addScaledVector(dir, L * f).add(V(0, -f * f * L * 0.55, 0))); }
      leafRibbon(gb, p, 0.14, g0.clone().lerp(yel, i < 3 ? 0.4 : 0), g1, f => 1 - f * 0.85);
    }
    // fruit : boule à facettes orange
    if (rnd() < 0.4) { const f = new THREE.IcosahedronGeometry(0.17, 1); f.scale(1, 1.2, 1); f.translate(e.x, e.y - 0.25, e.z); parts.push(colorize(f.toNonIndexed(), col('#d0802a'))); }
  }
  parts.forEach(p => { if (p.attributes.uv) p.deleteAttribute('uv'); });
  return scaled({ trunk: mergeNI(parts), leaves: gb.build(), leafMat: LM.strap, leafDepth: LDM.strap });
}
// bananier sauvage (fe'i) : faux tronc vert-brun, 7 à 9 grandes feuilles qui s'arquent, régime dressé et fleur pourpre
function makeBanana() {
  const gb = new GB(), parts = [], H = R(2.3, 3.2), top = V(R(-.15, .15), H, R(-.15, .15));
  parts.push(barkTube([V(0, -0.2, 0), V(top.x * 0.5, H * 0.5, top.z * 0.5), top], t => lerp(0.17, 0.11, t), { seg: 8, n: 6, c0: '#4a5a30', c1: '#8a8a50', ridges: 0, knob: 0.02, lichen: '#5a3a2a' }));
  const g0 = col('#3a7028'), g1 = col('#9ac050'), dry = col('#a08a50');
  for (let i = 0; i < 8; i++) {
    const a = i * 2.39 + R(-0.2, 0.2), el = R(0.5, 1.15), L = R(1.8, 2.5), out = V(Math.cos(a), 0, Math.sin(a)), p = [];
    for (let j = 0; j <= 7; j++) { const f = j / 7; p.push(top.clone().add(V(0, 0.1, 0)).addScaledVector(out, L * f * Math.cos(el * (1 - f))).add(V(0, L * Math.sin(el) * f - f * f * L * 0.75, 0))); }
    const old = i > 5 && rnd() < 0.6;
    leafRibbon(gb, p, R(0.55, 0.7), old ? dry : g0, old ? dry.clone().multiplyScalar(1.2) : g1, f => Math.sin(Math.PI * Math.min(1, f * 0.95 + 0.06)) * (f < 0.12 ? f / 0.12 * 0.5 + 0.5 : 1));
  }
  if (rnd() < 0.7) {   // régime de fe'i dressé + fleur pourpre
    const b = top.clone().add(V(0.25, 0.1, 0)), stem = b.clone().add(V(0.35, 0.5, 0));
    parts.push(barkTube([b, b.clone().lerp(stem, 0.5).add(V(0, 0.1, 0)), stem], () => 0.035, { seg: 5, n: 3, c0: '#5a6a30', c1: '#7a8a40', knob: 0 }));
    for (let k = 0; k < 14; k++) { const q = new THREE.CapsuleGeometry(0.035, 0.12, 2, 5), a2 = k * 1.7; q.rotateZ(0.5); q.translate(stem.x + Math.cos(a2) * 0.08, stem.y + 0.05 + (k % 5) * 0.06, stem.z + Math.sin(a2) * 0.08); parts.push(colorize(q.toNonIndexed(), col(k % 3 ? '#c87a20' : '#b06418'))); }
    const fl = new THREE.ConeGeometry(0.09, 0.28, 7); fl.translate(stem.x, stem.y + 0.45, stem.z); parts.push(colorize(fl.toNonIndexed(), col('#6a2238')));
  }
  parts.forEach(p => { if (p.attributes.uv) p.deleteAttribute('uv'); });
  return scaled({ trunk: mergeNI(parts), leaves: gb.build(), leafMat: LM.banana, leafDepth: LDM.banana });
}
// buisson fleuri : feuillage dense + fleurs posées en surface (hibiscus rouge ou tiaré blanc)
function makeFlowerBush(pal, flower, n = 26, sc = 1) {
  const leaves = makeBush(pal, 0.55, sc), gb = new GB(), c = col(flower);
  for (let i = 0; i < n; i++) {
    const d = randUnit(); if (d.y < 0) d.y = -d.y * 0.5; const p = V(d.x * R(0.8, 1.2) * sc, (0.55 + d.y * 0.75) * sc, d.z * R(0.8, 1.2) * sc).multiplyScalar(1.3);
    card(gb, p, d.clone().add(V(0, 0.4, 0)).normalize(), d.clone().add(V(0, 0.6, 0)).normalize(), R(0.09, 0.13), c.clone().multiplyScalar(R(0.85, 1.15)));
  }
  return { leaves, flowers: gb.build() };
}
// noix de coco tombée : ovoïde à trois arêtes, brune (ou verte)
function makeCoconut() {
  const g = new THREE.IcosahedronGeometry(0.14, 1).toNonIndexed(); g.scale(1, 0.85, 1.2);
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.08 * Math.cos(a * 3); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  g.deleteAttribute('uv'); g.computeVertexNormals(); return shadeGeo(g, (x, y, z) => 0.75 + 0.3 * noise(x * 30, z * 30 + y * 20));
}
// bois flotté : tronc blanchi, nœuds, une fourche
function makeDriftwood() {
  const L = R(2.5, 4), pts = [V(-L / 2, 0.12, 0), V(-L * 0.1, 0.18, R(-0.2, 0.2)), V(L / 2, 0.1, R(-0.3, 0.3))];
  const parts = [barkTube(pts, t => lerp(0.17, 0.09, t), { seg: 7, n: 8, c0: '#9a9282', c1: '#d8d2c4', ridges: 6, ridgeAmp: 0.12, knob: 0.12, seed: R(0, 30) })];
  parts.push(barkTube([V(L * 0.1, 0.16, 0), V(L * 0.3, 0.3, 0.5), V(L * 0.42, 0.25, 0.9)], t => lerp(0.06, 0.03, t), { seg: 5, n: 4, c0: '#9a9282', c1: '#d0cabc', knob: 0.1 }));
  parts.forEach(p => { if (p.attributes.uv) p.deleteAttribute('uv'); });
  return mergeNI(parts);
}

// ── coraux (géométries claires : la teinte vient de l'instance, les nuances des sommets)
// corail table (Acropora) : plateau horizontal au bord ondulé, porté par un pied court ; dessus granuleux
function makeTableCoral() {
  const parts = [], R0 = 0.55;
  const plate = paramGeo(26, 6, (u, v) => {
    const a = u * TAU, r = R0 * v * (1 + 0.12 * Math.sin(a * 5 + 1) + 0.06 * Math.sin(a * 11)), y = 0.34 + 0.05 * v * v - 0.02 * Math.sin(a * 7) * v;
    return { p: V(Math.cos(a) * r, y, Math.sin(a) * r), c: _gc(1, 1, 1).multiplyScalar(0.8 + 0.25 * v + 0.08 * noise(a * 6, v * 5)) };
  });
  const under = paramGeo(26, 3, (u, v) => { const a = u * TAU, r = R0 * (1 - v * 0.75) * (1 + 0.12 * Math.sin(a * 5 + 1) + 0.06 * Math.sin(a * 11)); return { p: V(Math.cos(a) * r, 0.34 - 0.05 - v * 0.06, -Math.sin(a) * r), c: _gc(0.55, 0.55, 0.55) }; });
  parts.push(plate, under, shadeGeo(new THREE.CylinderGeometry(0.09, 0.16, 0.36, 7).translate(0, 0.16, 0), () => 0.6));
  return mergeAll(parts).scale(1.6, 1.6, 1.6);
}
// corail mou (Sarcophyton) : pied épais, chapeau ondulé plissé, polypes en duvet (plus clair)
function makeSoftCoral() {
  const parts = [shadeGeo(new THREE.CylinderGeometry(0.13, 0.17, 0.22, 9).translate(0, 0.1, 0), () => 0.85)];
  parts.push(paramGeo(30, 5, (u, v) => {
    const a = u * TAU, r = 0.32 * v * (1 + 0.1 * Math.sin(a * 3)), y = 0.24 + 0.09 * Math.sin(a * 8) * v * v + 0.04 * v;
    return { p: V(Math.cos(a) * r, y, Math.sin(a) * r), c: _gc(1, 1, 1).multiplyScalar(1.05 + 0.15 * v) };
  }));
  return mergeAll(parts).scale(1.5, 1.5, 1.5);
}
// porites : massif arrondi bosselé (des siècles de croissance), gris-brun à lilas
function makePorites() {
  const g = new THREE.IcosahedronGeometry(0.5, 3).toNonIndexed(), p = g.attributes.position, o = R(0, 50);
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const b = 1 + 0.2 * noise(x * 3 + o, z * 3 + y * 2) + 0.08 * noise(x * 9, z * 9 - y * 4);
    y = y < -0.05 ? -0.05 : y; p.setXYZ(i, x * b * 1.3, y * b * 0.95, z * b * 1.3);
  }
  g.deleteAttribute('uv'); g.computeVertexNormals();
  return shadeGeo(g, (x, y, z) => 0.7 + 0.3 * noise(x * 8, z * 8 + y * 6) + (y < 0.05 ? -0.25 : 0));
}
// corail doigt : touffe de courtes colonnes arrondies
function makeFingerCoral() {
  const parts = [];
  for (let i = 0; i < 16; i++) {
    const a = R(0, TAU), r = Math.sqrt(rnd()) * 0.32, h = R(0.18, 0.4) * (1 - r * 1.2), x = Math.cos(a) * r, z = Math.sin(a) * r;
    parts.push(shadeGeo(new THREE.CapsuleGeometry(0.045, h, 2, 6).translate(x, h / 2, z), (px, py) => 0.75 + 0.35 * clamp(py / 0.45)));
  }
  return mergeAll(parts).scale(1.3, 1.3, 1.3);
}
// anémone (Heteractis) : disque oral et forêt de tentacules courts qui ondulent ; couleur de l'instance
function makeAnemone() {
  const parts = [shadeGeo(new THREE.CylinderGeometry(0.16, 0.2, 0.08, 12).translate(0, 0.04, 0), () => 0.5)];
  for (let i = 0; i < 70; i++) {
    const a = i * 2.39996, r = Math.sqrt((i + 0.5) / 70) * 0.27, h = R(0.07, 0.13), x = Math.cos(a) * r, z = Math.sin(a) * r;
    const g = new THREE.ConeGeometry(0.016, h, 4); g.rotateZ(-Math.cos(a) * r * 1.6); g.rotateX(Math.sin(a) * r * 1.6); g.translate(x, 0.08 + h / 2, z);
    parts.push(shadeGeo(g, (px, py) => 0.85 + 0.5 * clamp((py - 0.08) / 0.12)));
  }
  return mergeAll(parts).scale(1.4, 1.4, 1.4);
}
// bénitier (Tridacna) : deux valves à grosses côtes ondulées, bâillantes ; le manteau bleu-vert tacheté entre les deux
function makeClam() {
  const parts = [], shell = col('#d8d0bc'), mantle = [col('#1a6ad0'), col('#20b0b0'), col('#3ad080')];
  const valve = sg => paramGeo(14, 8, (u, v) => {
    const a = (u - 0.5) * 2.6, rib = 0.025 * Math.abs(Math.sin(a * 3)) * v, r = 0.32 * v;
    return { p: V(Math.sin(a) * r * 1.1, 0.02 + (Math.cos(a) * 0.5 + 0.5) * 0.2 * v + rib, sg * (0.04 + 0.13 * v * (1 - Math.abs(a) * 0.25) + rib)), c: shell.clone().multiplyScalar(0.8 + 0.2 * Math.abs(Math.sin(a * 3))) };
  });
  const a = valve(1), b = valve(-1); { const ix = b.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } b.computeVertexNormals(); }
  parts.push(a, b);
  const m = paramGeo(16, 3, (u, v) => {
    const x = (u - 0.5) * 0.66, k = 1 - Math.pow(Math.abs(u - 0.5) * 2, 3), y = 0.06 + 0.16 * k + 0.02 * Math.sin(u * 40) * v, z = (v - 0.5) * 0.11 * k;
    const c = mantle[Math.floor(noise(u * 9, v * 3) * 1.5 + 1.5) % 3].clone().multiplyScalar(0.9 + 0.5 * (noise(u * 40, v * 9) > 0.35 ? 1 : 0));
    return { p: V(x, y, z), c };
  });
  parts.push(m);
  return mergeAll(parts).scale(1.2, 1.2, 1.2);
}
// corail fouet du tombant : longue tige fine qui s'incurve
function makeWhipCoral() {
  const parts = [];
  for (let i = 0; i < 3; i++) {
    const a = R(0, TAU), pts = [], rads = []; let p = V(Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05), d = V(Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3).normalize();
    for (let j = 0; j <= 8; j++) { pts.push(p.clone()); rads.push(0.012 * (1 - j / 9)); d.add(V(R(-0.15, 0.15), 0, R(-0.15, 0.15))).normalize(); p = p.clone().addScaledVector(d, 0.22); }
    parts.push(tubeGeo(pts, rads, 4, t => 0.8 + 0.3 * t));
  }
  return mergeAll(parts).scale(1.4, 1.4, 1.4);
}
const CORAL_REEF = ['#e8946a', '#d8b05a', '#a87ac8', '#5ab0b8', '#e0d070', '#e86a8a', '#88c070', '#c88a5a', '#7088d0'];
const ANEM_COL = ['#e8d8a8', '#c86a8a', '#88a050', '#d8a0c8', '#e09060'];
// prototypes (construits une fois)
let TROPM = null;
function getTropModels() {
  if (TROPM) return TROPM;
  const s0 = rnd; rnd = mulberry32(777);
  TROPM = {
    pandanus: [0, 1, 2].map(makePandanus), banana: [0, 1, 2].map(makeBanana),
    hibiscus: makeFlowerBush(PAL.lush, '#e03a3a', 30, 1.1), tiare: makeFlowerBush(PAL.tropic, '#fbf6ea', 34, 0.8), scaevola: makeBush(['#2e5a2a', '#5a9a3e', '#b8d878'], 0.5, 0.75),
    coconut: makeCoconut(), drift: [0, 1].map(makeDriftwood),
    table: [0, 1].map(makeTableCoral), soft: makeSoftCoral(), porites: [0, 1].map(makePorites), finger: makeFingerCoral(), anemone: makeAnemone(), clam: makeClam(), whip: makeWhipCoral(),
    brain: makeBrainCoral(), branch: makeBranchCoral(), fan: makeFanCoral(), sponge: makeTubeSponge(),
  };
  rnd = s0; return TROPM;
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
        // tropiques : la forêt peinte au sol (houppiers serrés, trouées sombres) ; de loin, elle remplace les arbres
        { float cl = vn(wp.xz * 0.3 + 4.) * 0.6 + vn(wp.xz * 0.85 - 2.) * 0.3 + vn(wp.xz * 2.4) * 0.1, gap = smoothstep(0.36, 0.2, cl);
          vec3 can = mix(vec3(0.13, 0.26, 0.09), vec3(0.34, 0.54, 0.18), smoothstep(0.32, 0.82, cl)) * (1. - gap * 0.5);
          can = mix(can, vec3(0.42, 0.58, 0.22), smoothstep(0.75, 0.95, vn(wp.xz * 0.12 - 9.)) * 0.35);   // clairières, bambous
          veg = mix(veg, can, vB.x * smoothstep(3., 8., h) * smoothstep(0.75, 0.55, slope)); }
        veg = mix(veg, mix(vec3(0.46, 0.56, 0.28), vec3(0.32, 0.42, 0.2), smoothstep(0.35, 0.75, n1 * 0.6 + n2 * 0.4)), vB.y);
        veg = mix(veg, mix(vec3(0.2, 0.34, 0.13), vec3(0.13, 0.25, 0.1), smoothstep(0.3, 0.7, n1)), vB.z);
        vec3 L = mix(cSoil, veg, smoothstep(0.16, 0.42, n1 * 0.45 + n2 * 0.55 + 0.05));
        // sous les arbres : litière d'aiguilles, plus sombre
        float lit = clamp(VG.r * 1.6, 0., 1.);
        L = mix(L, cNeedle * (0.9 + 0.2 * n3), lit * 0.75);
        L = mix(L, cPath * (0.92 + 0.12 * n4), M.b);
        float beach = smoothstep(2.0 - vB.x * 0.35, 0.9 - vB.x * 0.2, h + (n2 - 0.5) * 1.2) * (1. - M.a * 0.85) * (1. - vB.w);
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
        lime = mix(lime, mix(vec3(0.3, 0.28, 0.27) * (0.85 + 0.3 * n3), vec3(0.2, 0.3, 0.14), smoothstep(0.55, 0.85, n2 * 0.6 + n4 * 0.4) * 0.55), vB.x);   // basalte, mousses et fougères accrochées
        lime = mix(lime, mix(vec3(0.6, 0.59, 0.57), vec3(0.4, 0.4, 0.4), smoothstep(0.4, 0.8, strata)), vB.y);   // granite
        lime = mix(lime, mix(vec3(0.33, 0.36, 0.27), vec3(0.24, 0.3, 0.18), n3), vB.z);   // roche moussue
        float rk = smoothstep(0.3 + vB.x * 0.3, 0.52 + vB.x * 0.3, slope + (n2 - 0.5) * 0.2 + M.a * 0.08) * (1. - M.b * 0.9);   // le sentier reste en terre battue ; sous les tropiques la forêt s'accroche aux pentes raides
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
  groundMat.customProgramCacheKey = () => 'ground6';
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
    if (L.trop) continue;   // bassin de la cascade : dessiné avec la rivière (même eau, 06b)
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
  uniforms: { uTime: U.wfTime, uBox: { value: SNOW_BOX }, uDeep: U.wfDeep, uSun: U.wfSun, uSunCol: U.wfSunCol, uPx: { value: 1 }, wfTropK: U.wfTropK },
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
  let by = -1e4;
  for (const d of DECKS) {
    const px = x - d.a.x, pz = z - d.a.z, al = px * d.dir.x + pz * d.dir.z;
    if (al < -0.1 || al > d.L + 0.1 || Math.abs(-px * d.dir.z + pz * d.dir.x) > d.hw) continue;
    const y = deckY(d, clamp(al, 0, d.L));
    if (yRef !== undefined && y > yRef + 0.6) continue;
    by = Math.max(by, y);
  }
  return by;
}
// dessus d'une grotte creusée dans le relief (la grille est en creux dessous) : on y marche quand on vient d'en haut
function roofAt(x, z, yRef) { if (yRef === undefined) return -1e4; const r = tCaveRoof(x, z); return r !== null && yRef > r - 2.5 ? r : -1e4; }
// sous la montagne (grotte de la cascade) : le sol est celui de la salle, pas le relief au-dessus
function groundAt(x, z, yRef) { const cf = tCaveFloorAt(x, z, yRef); if (cf !== null) return cf; return Math.max(terrainH(x, z), deckAt(x, z, yRef), roofAt(x, z, yRef)); }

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
//  sculptée d'un seul tenant comme les volumes des fonds (05c) : une arche de calcaire à deux piles, le passage
//  dans l'axe local z ; le sommet reste à 1,8 m sous la surface
function buildArch() {
  const s = SITE.arch, ry = R(0, TAU), cap = Math.min(8.4, -1.8 - s.y);
  addGrot({ id: 'arche-site', x: s.x, z: s.z, ry: -ry, min: [-11, -3, -6], max: [11, 10, 6],
    sdf(x, y, z) {
      const q = Math.hypot(x / 1.05, y - 0.3) - 5.4, th = 1.75 + 0.45 * Math.cos(Math.atan2(y, x) * 2) + 0.3 * smooth(3, 0, y);
      let d = Math.hypot(q, z * 1.15) - th + limeD(x, y, z, 0.55);
      d = sminG(d, sdEll(x + 6.6, y + 0.5, z - 0.4, 3, 3.6, 3) + limeD(x, y, z, 0.6), 1.6);   // piles plus épaisses au pied
      d = sminG(d, sdEll(x - 6.4, y, z + 0.3, 2.6, 3.2, 2.8) + limeD(x, y, z, 0.6), 1.4);
      return smaxG(d, y - cap + n3(x * 0.2, 0, z * 0.2), 0.8);
    } });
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
  // chambre de veille : tambour maçonné blanc, assez haut pour qu'on y entre ; une vraie porte vers la galerie
  // (ouverture dans le mur, chambranle de pierre, linteau, seuil, vantail vert ouvert contre le mur) ;
  // dedans, la cage d'escalier qui plonge dans la tour (trémie sombre et premières marches), hublots
  const DH = 1.9, DW = 0.86, DR = 1.5, dGap = DW / DR, DOH = 1.82;   // hauteur du tambour, largeur / hauteur de la porte
  { const da = doorA, ox = Math.cos(da), oz = Math.sin(da), tg = V(-oz, 0, ox), at = (r, y, side = 0) => V(ox * r + tg.x * side, y, oz * r + tg.z * side);
    tp.push(colorGeo(new THREE.CylinderGeometry(DR, DR + 0.05, DH, 32, 1, true, thD + dGap / 2, TAU - dGap).translate(0, 0.3 + DH / 2, 0), cream));
    // mur intérieur (faces tournées vers le dedans), plafond et sol de la chambre
    { const w = new THREE.CylinderGeometry(DR - 0.14, DR - 0.14, DH, 28, 1, true, thD + dGap / 2, TAU - dGap).translate(0, 0.3 + DH / 2, 0), ix = w.index.array;
      for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 2]; ix[i + 2] = t; } w.computeVertexNormals(); tp.push(colorGeo(w, C('#6e675c'))); }
    tp.push(colorGeo(new THREE.CircleGeometry(DR - 0.14, 28).rotateX(Math.PI / 2).translate(0, 0.3 + DH - 0.02, 0), C('#4e4840')));
    // linteau de mur au-dessus de la porte (le tambour est ouvert sur toute sa hauteur)
    { const g = new THREE.CylinderGeometry(DR, DR + 0.02, DH - DOH, 6, 1, true, thD - dGap / 2, dGap); tp.push(colorGeo(g.translate(0, 0.3 + DOH + (DH - DOH) / 2, 0), cream)); }
    { const g = new THREE.CylinderGeometry(DR - 0.14, DR - 0.14, DH - DOH, 6, 1, true, thD - dGap / 2, dGap), ix = g.index.array;
      for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 2]; ix[i + 2] = t; } g.computeVertexNormals(); tp.push(colorGeo(g.translate(0, 0.3 + DOH + (DH - DOH) / 2, 0), C('#6e675c'))); }
    // chambranle : deux piédroits et un linteau de pierre en saillie, seuil
    const stoneC = C('#d6ccb6');
    for (const sd of [-1, 1]) { const p = at(DR - 0.05, 0.3 + DOH / 2, sd * (DW / 2 + 0.07)); tp.push(colorGeo(box(0.16, DOH, 0.26).applyMatrix4(mat4(p.x, p.y, p.z, 0, thD)), stoneC)); }
    { const p = at(DR - 0.03, 0.3 + DOH + 0.1, 0); tp.push(colorGeo(box(DW + 0.42, 0.2, 0.3).applyMatrix4(mat4(p.x, p.y, p.z, 0, thD)), stoneC)); }
    { const p = at(DR + 0.08, 0.34, 0); tp.push(colorGeo(box(DW + 0.3, 0.08, 0.42).applyMatrix4(mat4(p.x, p.y, p.z, 0, thD)), C('#c8bea8'))); }
    // vantail : planches vertes à pentures noires, ouvert à plat contre le tambour (charnière à gauche)
    { const hingeSide = -1, h = at(DR + 0.05, 0.3 + DOH / 2, hingeSide * (DW / 2 + 0.16)), leafA = thD + hingeSide * Math.PI / 2;
      const ctr = h.clone().addScaledVector(tg, hingeSide * 0.03).addScaledVector(V(ox, 0, oz), 0.04 + DW / 2 * 0);
      const leaf = [colorGeo(box(DW - 0.04, DOH - 0.06, 0.05), C('#3f6b4f'))];
      for (let k = 0; k < 4; k++) leaf.push(colorGeo(box(0.012, DOH - 0.1, 0.055).translate(-DW / 2 + 0.1 + k * 0.21, 0, 0), C('#2f5240')));
      for (const y of [-0.6, 0.6]) leaf.push(colorGeo(box(DW * 0.7, 0.05, 0.06).translate(-0.1, y, 0), C('#1e2224')));
      leaf.push(colorGeo(new THREE.SphereGeometry(0.03, 6, 4).translate(DW / 2 - 0.12, 0, 0.04), C('#b08a3e')));
      const m = mat4(0, 0, 0, 0, leafA); for (const g of leaf) { g.translate(hingeSide * -(DW / 2), 0, 0).applyMatrix4(m).translate(ctr.x, ctr.y, ctr.z); g.translate(tg.x * hingeSide * 0, 0, 0); tp.push(g); } }
    // dedans : sol dallé, trémie sombre et premières marches de l'escalier qui descend dans la tour
    tp.push(colorGeo(new THREE.CircleGeometry(DR - 0.14, 28).rotateX(-Math.PI / 2).translate(0, 0.31, 0), C('#8a8070')));
    { const hc = at(0.55, 0.315, 0.35); tp.push(colorGeo(new THREE.CircleGeometry(0.62, 20).rotateX(-Math.PI / 2).translate(hc.x, hc.y, hc.z), C('#0c0b0a')));
      for (let k = 0; k < 4; k++) { const a = da + 0.9 + k * 0.38, r = 0.5, p = V(hc.x + Math.cos(a) * r * 0.75, 0.29 - k * 0.17, hc.z + Math.sin(a) * r * 0.75);
        tp.push(colorGeo(box(0.5, 0.06, 0.26).applyMatrix4(mat4(p.x, p.y, p.z, 0, Math.atan2(Math.cos(a), Math.sin(a)))), C('#b8ae9a'))); }
      tp.push(colorGeo(cyl(0.025, 0.025, 0.9, 5).translate(hc.x + tg.x * -0.62, 0.75, hc.z + tg.z * -0.62), iron)); }   // rampe
  }
  tp.push(colorGeo(new THREE.CylinderGeometry(1.62, 1.62, 0.12, 28).translate(0, 0.3 + DH + 0.04, 0), ironL));
  { for (const off of [1.6, -1.6, Math.PI]) { const a = doorA + off; tp.push(colorGeo(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 12).rotateX(Math.PI / 2).applyMatrix4(mat4(Math.cos(a) * 1.53, 1.35, Math.sin(a) * 1.53, 0, Math.atan2(Math.cos(a), Math.sin(a)))), iron)); } }
  // lanterne : 12 pans, soubassement métallique, montants verticaux + barres hélicoïdales (croisillons en losange)
  const NP = 12, LR = 1.22, y0 = 0.3 + DH + 0.1, y1 = y0 + 0.35, y2 = y1 + 1.8, pr = a => V(Math.cos(a) * LR, 0, Math.sin(a) * LR);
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
  for (let a = 0; a < TAU; a += 0.2) if (Math.abs(angDiff(a, doorA)) > dGap / 2 + 0.12) addColl(s.x + Math.cos(a) * DR, s.z + Math.sin(a) * DR, 0.22, fy + TH - 0.2, 1e9);   // tambour de la chambre de veille (porte libre)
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
  // sur la galerie : passer la porte de la chambre de veille, c'est prendre l'escalier pour redescendre
  if (P.mode === 'walk' && !LH.climbing && yl > LH.TH - 0.2 && r < 1.42 && Math.abs(angDiff(Math.atan2(P.z - LH.z, P.x - LH.x), LH.doorA)) < 0.4) climbLighthouse(true);
}
function climbLighthouse(down = false) {
  LH.climbing = true; moveTo = null; const f = $('fade'); f.classList.add('on');
  setTimeout(() => {
    const a = LH.doorA;
    if (down) { P.x = LH.x + Math.cos(a) * 1.7; P.z = LH.z + Math.sin(a) * 1.7; P.y = P.gY = LH.fy; }
    else { P.x = LH.x + Math.cos(a) * 2.3; P.z = LH.z + Math.sin(a) * 2.3; P.y = P.gY = LH.fy + LH.TH + 0.32; }
    diver.root.position.set(P.x, P.y, P.z);
    setTimeout(() => { f.classList.remove('on'); LH.climbing = false; if (!down) toast('La galerie du phare. La porte de la chambre de veille mène à l’escalier.'); }, 250);
  }, 450);
}
// raccourci : on monte en marchant sur les premières marches (updateLighthouse) ; Entrée sur la galerie pour redescendre
function lighthouseAction() {
  if (!LH.top || P.mode !== 'walk') return null;
  const r = Math.hypot(P.x - LH.x, P.z - LH.z), yl = P.y - LH.fy;
  if (yl > LH.TH - 0.2 && r < 3.1) return { label: 'Redescendre', run: () => { if (!LH.climbing) climbLighthouse(true); } };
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

// ──── 05c-grottes.js
// ════════════════════════════════════════════════════════════════════
//  Volumes sculptés des fonds de Calanquière : ce que la grille de hauteurs ne sait pas faire (surplombs, voûtes).
//  Le tunnel (une crête percée de part en part, avec une lucarne), la grotte (couloir, salle, cheminée de lumière),
//  l'arche naturelle. Chaque volume est une fonction de distance signée (négative dans la roche), fondue dans le fond
//  (min doux avec le sol, un peu sous la grille pour ne pas se superposer), maillée d'un seul tenant (« surface nets »).
//  Couleurs : calcaire en strates, algues sur le dessus, coralligène rouge-orangé sous les surplombs, ombre au fond des cavités.
//  La même fonction sert aux collisions de nage (caveSDF) et à la caméra.
// ════════════════════════════════════════════════════════════════════
const GROT = [];
const sminG = (a, b, k) => { const h = clamp(0.5 + 0.5 * (b - a) / k); return lerp(b, a, h) - k * h * (1 - h); };
const smaxG = (a, b, k) => -sminG(-a, -b, k);
const n3 = (x, y, z) => (noise(x + y * 0.71, z - y * 0.37) + noise(x * 0.83 - 31 + z * 0.4, y * 1.13 + 17) + noise(y * 0.9 + 5, z * 0.77 - x * 0.31 - 9)) / 3;
const sdEll = (x, y, z, a, b, c) => { const k0 = Math.hypot(x / a, y / b, z / c), k1 = Math.hypot(x / (a * a), y / (b * b), z / (c * c)); return k0 * (k0 - 1) / (k1 || 1e-6); };
// boîte arrondie (bancs de calcaire : parois raides, dessus plat), demi-tailles (a, b, c), arrondi r
function sdRB(x, y, z, a, b, c, r) { const qx = Math.abs(x) - a + r, qy = Math.abs(y) - b + r, qz = Math.abs(z) - c + r; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r; }
// déformation douce de l'espace : les bancs ne sont plus des boîtes (flancs qui ondulent, dessus qui penche)
const warpG = (x, y, z) => [x + n3(x * 0.045 + 3, y * 0.05, z * 0.045) * 6, y + n3(x * 0.06, y * 0.02 + 8, z * 0.06) * 2.2 + x * 0.06, z + n3(x * 0.045 - 7, y * 0.05, z * 0.045 + 2) * 6];
// bloc tourné autour de y (angle a)
const sdRBr = (x, y, z, cx, cy, cz, a, b, c, ang, r) => { const dx = x - cx, dz = z - cz, co = Math.cos(ang), si = Math.sin(ang); return sdRB(dx * co + dz * si, y - cy, -dx * si + dz * co, a, b, c, r); };
function sdSeg(x, y, z, a, b, ra, rb) {
  const px = x - a[0], py = y - a[1], pz = z - a[2], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const t = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz));
  return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - lerp(ra, rb, t);
}
function sdTube(x, y, z, P, Rr) { let d = 1e9; for (let i = 0; i < P.length - 1; i++) d = Math.min(d, sdSeg(x, y, z, P[i], P[i + 1], Rr[i], Rr[i + 1])); return d; }
// calcaire : bosses, strates horizontales (vires et ressauts), grain
const limeD = (x, y, z, s = 1) => {
  const big = n3(x * 0.11, y * 0.11, z * 0.11) * 2.2, crease = (0.35 - Math.abs(n3(x * 0.27 + 4, y * 0.2, z * 0.27))) * 1.6;   // bosses, et sillons de dissolution
  const grain = n3(x * 0.8 - 7, y * 0.8, z * 0.8 + 3) * 0.45, sy = y * 0.6 + n3(x * 0.12, y * 0.04, z * 0.12) * 2.2 + n3(x * 0.03, 0, z * 0.03) * 3, st = sy - Math.floor(sy);
  return (big + crease + grain) * s + (smooth(0.6, 0.9, st) - 0.5) * 0.5;   // strates : banc qui avance, joint qui rentre
};

// un volume : centre (x, z), orientation ry, boîte locale [min, max] ; la fonction reçoit (lx, ly, lz, g) avec g = sol local
function grotVol(o) {
  const V = { ...o, c: Math.cos(o.ry), s: Math.sin(o.ry) }, GK = 1.1;
  V.y0 = terrainH(o.x, o.z);
  V.g = (lx, lz) => terrainH(V.x + lx * V.c - lz * V.s, V.z + lx * V.s + lz * V.c) - V.y0;
  // chemins (tunnels) posés au-dessus du sol réel : y = sol + rayon + marge
  if (o.prep) o.prep(V);
  // boîte englobante monde (pour les collisions)
  const r = Math.hypot(Math.max(-o.min[0], o.max[0]), Math.max(-o.min[2], o.max[2]));
  V.bb = { x0: o.x - r, x1: o.x + r, z0: o.z - r, z1: o.z + r, y0: V.y0 + o.min[1], y1: V.y0 + o.max[1] };
  V.local = (x, y, z) => { const dx = x - V.x, dz = z - V.z; return [dx * V.c + dz * V.s, y - V.y0, -dx * V.s + dz * V.c]; };
  // noGround : volume enfoui (sous une montagne), sans fondu avec le fond
  V.d = o.noGround ? (lx, ly, lz) => o.sdf(lx, ly, lz, V) : (lx, ly, lz) => sminG(o.sdf(lx, ly, lz, V), ly - (V.g(lx, lz) - 0.6), GK);
  GROT.push(V); return V;
}
// distance à la roche des volumes (monde) ; 99 loin de tout
function caveSDF(x, y, z) {
  let d = 99;
  for (const V of GROT) { const b = V.bb; if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1 || y < b.y0 - 2 || y > b.y1 + 2) continue; const [lx, ly, lz] = V.local(x, y, z); d = Math.min(d, V.d(lx, ly, lz)); }
  return d;
}
function caveGrad(x, y, z, e = 0.15) {
  const gx = caveSDF(x + e, y, z) - caveSDF(x - e, y, z), gy = caveSDF(x, y + e, z) - caveSDF(x, y - e, z), gz = caveSDF(x, y, z + e) - caveSDF(x, y, z - e), l = Math.hypot(gx, gy, gz) || 1;
  return [gx / l, gy / l, gz / l];
}

// ── maillage : surface nets sur une grille de pas st
function meshVol(V, st = 0.5) {
  const [ax, ay, az] = V.min, nx = Math.ceil((V.max[0] - ax) / st), ny = Math.ceil((V.max[1] - ay) / st), nz = Math.ceil((V.max[2] - az) / st);
  const X = nx + 1, Y = ny + 1, F = new Float32Array(X * Y * (nz + 1));
  for (let k = 0; k <= nz; k++) for (let i = 0; i <= nx; i++) { const lx = ax + i * st, lz = az + k * st, g = V.g(lx, lz); for (let j = 0; j <= ny; j++) { const ly = ay + j * st; F[i + X * (j + Y * k)] = V.noGround ? V.sdf(lx, ly, lz, V) : sminG(V.sdf(lx, ly, lz, V), ly - (g - 0.6), 1.1); } }
  const f = (i, j, k) => F[i + X * (j + Y * k)];
  const vid = new Int32Array(nx * ny * nz).fill(-1), P = [];
  const E = [[0, 0, 0, 1, 0, 0], [0, 1, 0, 1, 1, 0], [0, 0, 1, 1, 0, 1], [0, 1, 1, 1, 1, 1], [0, 0, 0, 0, 1, 0], [1, 0, 0, 1, 1, 0], [0, 0, 1, 0, 1, 1], [1, 0, 1, 1, 1, 1], [0, 0, 0, 0, 0, 1], [1, 0, 0, 1, 0, 1], [0, 1, 0, 0, 1, 1], [1, 1, 0, 1, 1, 1]];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const e of E) {
      const a = f(i + e[0], j + e[1], k + e[2]), b = f(i + e[3], j + e[4], k + e[5]);
      if ((a < 0) === (b < 0)) continue;
      const t = a / (a - b); sx += e[0] + (e[3] - e[0]) * t; sy += e[1] + (e[4] - e[1]) * t; sz += e[2] + (e[5] - e[2]) * t; n++;
    }
    if (!n) continue;
    vid[i + nx * (j + ny * k)] = P.length / 3; P.push(ax + (i + sx / n) * st, ay + (j + sy / n) * st, az + (k + sz / n) * st);
  }
  const idx = [], cv = (i, j, k) => (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) ? -1 : vid[i + nx * (j + ny * k)];
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const v = f(i, j, k);
    if (i < nx) { const w = f(i + 1, j, k); if ((v < 0) !== (w < 0)) quad(cv(i, j - 1, k - 1), cv(i, j, k - 1), cv(i, j, k), cv(i, j - 1, k), v < 0); }
    if (j < ny) { const w = f(i, j + 1, k); if ((v < 0) !== (w < 0)) quad(cv(i - 1, j, k - 1), cv(i - 1, j, k), cv(i, j, k), cv(i, j, k - 1), v < 0); }
    if (k < nz) { const w = f(i, j, k + 1); if ((v < 0) !== (w < 0)) quad(cv(i - 1, j - 1, k), cv(i, j - 1, k), cv(i, j, k), cv(i - 1, j, k), v < 0); }
  }
  // normales (gradient), couleurs (strates, algues, coralligène, ombre des cavités)
  const nv = P.length / 3, N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), e = 0.2;
  // sommets jetés (sous le fond, ou V.drop) : ni normale ni couleur à calculer
  const U = new Uint8Array(nv), under = V.drop ? q => V.drop(P[q * 3], P[q * 3 + 1], P[q * 3 + 2]) : q => P[q * 3 + 1] < V.g(P[q * 3], P[q * 3 + 2]) - 0.08;
  for (let q = 0; q < nv; q++) U[q] = under(q) ? 1 : 0;
  const D = (x, y, z) => V.d(x, y, z), pl = V.pal || {}, cA = C3(pl.a || '#c4b8a2'), cB = C3(pl.b || '#8d8474'), cAlg = C3(pl.alg || '#6e7b46'), cRed = C3('#b4506a'), cOr = C3('#cf7b45'), cDark = C3(pl.dark || '#3e4a50'), tmp = new THREE.Color();   // pal : autre roche (basalte des tropiques)
  for (let q = 0; q < nv; q++) {
    if (U[q]) continue;
    const x = P[q * 3], y = P[q * 3 + 1], z = P[q * 3 + 2];
    let gx = D(x + e, y, z) - D(x - e, y, z), gy = D(x, y + e, z) - D(x, y - e, z), gz = D(x, y, z + e) - D(x, y, z - e); const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
    N[q * 3] = gx; N[q * 3 + 1] = gy; N[q * 3 + 2] = gz;
    // ouverture : rayons vers le haut et le long de la normale ; une cavité fermée reste sombre
    let open = V.open ?? 0;   // V.open : ouverture fixée (volume enfoui, tout fermé : on s'épargne les rayons)
    if (V.open === undefined) for (const [dx, dy, dz] of [[gx, gy, gz], [gx * 0.5, 0.86, gz * 0.5], [0, 1, 0], [gx + gz * 0.7, 0.3, gz - gx * 0.7], [gx - gz * 0.7, 0.3, gz + gx * 0.7]]) {
      const dl = Math.hypot(dx, dy, dz) || 1; let t = 0.6, hit = false;
      for (let s = 0; s < 9 && t < 14; s++) { const h = D(x + dx / dl * t, y + dy / dl * t, z + dz / dl * t); if (h < 0.08) { hit = true; break; } t += Math.max(h, 0.5); }
      if (!hit) open += 0.2;
    }
    let ao = 0; for (let s = 1; s <= 3; s++) ao += Math.max(0, s * 0.5 - D(x + gx * s * 0.5, y + gy * s * 0.5, z + gz * s * 0.5)) / (s * 1.5);
    const wy = y + V.y0, band = 0.5 + 0.5 * Math.sin(wy * 2.4 + n3(x * 0.2, y * 0.05, z * 0.2) * 4);
    tmp.copy(cA).lerp(cB, clamp(0.4 + n3(x * 0.1, y * 0.12, z * 0.1) * 0.9 + n3(x * 0.5, y * 0.5, z * 0.5) * 0.25 + (band - 0.5) * 0.18));
    if (gy > 0.35) tmp.lerp(cAlg, smooth(0.35, 0.8, gy) * clamp(0.45 + n3(x * 0.4 + 9, y * 0.4, z * 0.4) * 1.5) * 0.8);
    if (gy < -0.15 && !pl.dry) { const pk = clamp(0.5 + n3(x * 0.6 - 4, y * 0.6, z * 0.6 + 2) * 2); tmp.lerp(pk > 0.5 ? cRed : cOr, smooth(-0.15, -0.6, gy) * (0.45 + 0.4 * pk)); }
    tmp.lerp(cDark, clamp((1 - open) * 0.75 + ao * 0.25));
    C[q * 3] = tmp.r; C[q * 3 + 1] = tmp.g; C[q * 3 + 2] = tmp.b;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  // on retire la nappe de sol cachée sous la grille (triangles tous sous le fond réel)
  const keep = [];
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2]; if (U[a] && U[b] && U[c]) continue;
    // sens du triangle : sa normale doit suivre celle de la roche (gradient), sinon on le retourne
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const dot = fx * (N[a * 3] + N[b * 3] + N[c * 3]) + fy * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) + fz * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]);
    if (dot < 0) keep.push(a, c, b); else keep.push(a, b, c);
  }
  g.setIndex(keep);
  const m = new THREE.Mesh(g, GROT_MAT); m.position.set(V.x, V.y0, V.z); m.rotation.y = -V.ry; m.castShadow = m.receiveShadow = true;
  return m;
}
const C3 = h => new THREE.Color(h);
const GROT_MAT = lam({ vertexColors: true }, { vary: 0.06 });

// ── les trois volumes
const GROT_DEFS = [
  { id: 'tunnel', name: 'le tunnel', x: -150, z: 200, ry: 0.6, min: [-27, -3, -13], max: [27, 13, 13],
    prep(V) {   // tracé du tunnel, calé au-dessus du sol
      V.path = [[-27, 0, -1.5], [-14, 0, 1.4], [-3, 0, -1], [8, 0, 1.6], [18, 0, -0.4], [27, 0, 0.6]].map(([x, , z]) => [x, V.g(x, z) + 3.2, z]);
      V.rad = [4.2, 2.6, 2.7, 2.4, 2.7, 4.2];   // entrées évasées
    },
    sdf(x, y, z, V) {
      // une crête de récif : trois bancs aux parois raides, décalés, et deux pointes
      const [X, Y, Z] = warpG(x, y, z);
      let d = sdRBr(X, Y, Z, -12, 1.5, 0.5, 9, 6, 5.5, 0.12, 2.2);
      d = sminG(d, sdRBr(X, Y, Z, 0, 2.5, -0.5, 9, 7.5, 6, -0.08, 2.5), 2);
      d = sminG(d, sdRBr(X, Y, Z, 12, 1, 1, 8, 5.5, 5, 0.2, 2.2), 2);
      d = sminG(d, sdRBr(X, Y, Z, -3, 9, -1.5, 2.6, 3, 2.3, 0.5, 1.4), 1.2);   // pointe
      d = sminG(d, sdRBr(X, Y, Z, 14, 6, 0.5, 2.2, 2.6, 2, -0.3, 1.2), 1);
      d += limeD(x, y, z);
      d = smaxG(d, y - 9.5 - n3(x * 0.15, 0, z * 0.15) * 1.5, 1.0);                        // rien au-dessus de −5 m
      d = smaxG(d, -sdEll(x + 2, y - 1.2, z - 7.4, 15, 2.6, 3.2), 1);                     // surplomb : la base est creusée d'un côté
      const tu = sdTube(x, y, z, V.path, V.rad) - n3(x * 0.4, y * 0.4, z * 0.4) * 0.6;
      d = smaxG(d, -tu, 1.4);
      d = smaxG(d, -(sdSeg(x, y, z, [5, 4, 0.5], [6, 12, 1.4], 1.1, 1.5) - n3(x * 0.6, y * 0.6, z * 0.6) * 0.3), 0.6);   // lucarne
      return d;
    } },
  { id: 'grotte', name: 'la grotte', x: 100, z: -255, ry: 2.2, min: [-23, -3, -19], max: [22, 12, 19],
    prep(V) {
      V.path = [[-23, 0, 2.5], [-15, 0, 1.2], [-8, 0, -1], [-1, 0, 0]].map(([x, , z]) => [x, V.g(x, z) + 2.8, z]);
      V.rad = [4, 2.3, 1.9, 2.2];
      V.ch = V.g(3, 0);   // sol de la salle
    },
    sdf(x, y, z, V) {
      const [X, Y, Z] = warpG(x, y, z);
      let d = sminG(sdRBr(X, Y, Z, 1, 2, 0, 15, 8, 12, 0.1, 3.5), sdRBr(X, Y, Z, 9, 0.5, -10, 8, 6.5, 7, -0.4, 3), 3);
      d = sminG(d, sdRBr(X, Y, Z, -7, 0, 9, 7, 4.5, 6, 0.3, 2.5), 2.5);
      d = sminG(d, sdRBr(X, Y, Z, 8, 9, 4, 4, 2.5, 3.5, 0.7, 1.8), 1.5) + limeD(x, y, z, 1.2);   // un ressaut sur le dessus
      d = smaxG(d, y - 8.5 - n3(x * 0.12, 0, z * 0.12) * 2, 1.5);
      const tu = sdTube(x, y, z, V.path, V.rad) - n3(x * 0.4, y * 0.4, z * 0.4) * 0.5;
      const room = sdEll(x - 3.5, y - V.ch - 3.6, z, 6.8, 3.8, 5.8) - n3(x * 0.3, y * 0.3, z * 0.3) * 1.1;
      const nook = sdEll(x - 6, y - V.ch - 2.4, z + 5.5, 3, 2, 3.2);                               // une alcôve
      const chim = sdSeg(x, y, z, [5, V.ch + 5, 1.2], [7, 13, 2.4], 1.2, 1.7) - n3(x * 0.6, y * 0.6, z * 0.6) * 0.35;   // cheminée de lumière
      d = smaxG(d, -Math.min(tu, room, nook, chim), 1.2);
      return d;
    } },
  { id: 'arche', name: 'l’arche naturelle', x: -250, z: -40, ry: 0.3, min: [-15, -3, -9], max: [15, 12, 9],
    sdf(x, y, z) {
      const q = Math.hypot(x / 1.15, y - 0.5) - 7.2, th = 2.5 + 0.6 * Math.cos(Math.atan2(y, x) * 2);
      let d = Math.hypot(q, z * 1.1) - th + limeD(x, y, z, 0.7);
      d = sminG(d, sdEll(x + 9.5, y, z + 1, 4.5, 5.5, 4.2) + limeD(x, y, z, 0.8), 2);              // pile ouest plus massive
      d = sminG(d, sdEll(x - 9, y - 0.5, z - 0.5, 3.2, 3.2, 3.6) + limeD(x, y, z, 0.6), 1.5);
      return d;
    } },
];
function addGrot(o) {
    const V = grotVol(o); scene.add(meshVol(V, o.st));
    if (o.noGround) return V;
    // sous la roche : pas d'herbier, de la roche (pour les décors posés sur la grille)
    const r = Math.hypot(o.max[0], o.max[2]) * 0.8;
    for (let z = o.z - r; z <= o.z + r; z += 1) for (let x = o.x - r; x <= o.x + r; x += 1) {
      const [lx, ly, lz] = V.local(x, terrainH(x, z) + 0.3, z); if (o.sdf(lx, ly, lz, V) > 0.5) continue;
      const i = Math.floor(x - HO), j = Math.floor(z - HO); if (i < 0 || j < 0 || i >= HN || j >= HN) continue;
      POSI[hIdx(i, j)] = 0; ROCK[hIdx(i, j)] = 255;
    }
    return V;
}
function buildGrottes() { for (const o of GROT_DEFS) addGrot(o); }
// lieux des fonds (admin, carnet) : trous bleus, fosse, volumes
const SEA_PLACES = () => [
  CITY_PLACE(),
  ...GROT.filter(V => V.name).map(V => V.place ? V.place(V) : ({ id: V.id, name: V.name, x: V.x + V.c * V.min[0] * 0.95, z: V.z + V.s * V.min[0] * 0.95, y: V.y0 + 3, look: { x: V.x, z: V.z } })),
  ...SEA_HOLES.filter(T => T.name).map(T => ({ id: T.name, name: T.name, x: T.x + T.r * 1.3, z: T.z, y: terrainH(T.x + T.r * 1.3, T.z) + 2.5, look: { x: T.x, z: T.z } })),
  { id: 'fosse', name: SEA_CANYON.name, x: SEA_CANYON.pts[2][0], z: SEA_CANYON.pts[2][1], y: terrainH(SEA_CANYON.pts[2][0], SEA_CANYON.pts[2][1]) + 3, look: { x: SEA_CANYON.pts[4][0], z: SEA_CANYON.pts[4][1] } },
];

// ──── 05d-cite.js
// ════════════════════════════════════════════════════════════════════
//  La cité engloutie : Kalankia, l'ancien nom de Calanquière. Au sud de l'île, au fond d'une cuvette à −26 m
//  (01-monde.js → CITY, cityRelief) : on ne la voit qu'en arrivant au bord.
//  Plan (nord = côté île, par où l'on arrive) :
//   · la porte : deux tours, un arc de claveaux, l'inscription « ΚΑΛΑΓΚΙΑ », des bouts de rempart ;
//   · la rue à colonnades (portiques doriques, boutiques derrière), dallée, des tambours tombés en travers ;
//   · l'agora : fontaine octogonale, la tête colossale renversée (diadème de vagues), le pied géant sur son socle,
//     la tholos (temple rond) à l'ouest ;
//   · le grand escalier, puis le temple sur la butte : soubassement à trois degrés, péristyle de 4 × 6 colonnes,
//     un bout d'entablement et de fronton, la cella et sa mosaïque (le poulpe, frise de vagues) ;
//   · des maisons de part et d'autre : murs en assises, portes, jarres, amphores, meule, puits.
//  Tout est vieilli par sommet : sédiment et algues sur le dessus, coralligène rose, rouge sous les surplombs,
//  gorgones, éponges et corail rouge posés sur les ruines. Collisions de nage : sphères (addSph).
// ════════════════════════════════════════════════════════════════════
const CITE = { found: false };
const _I4 = new THREE.Matrix4();
let crnd = mulberry32(7121);
const cR = (a, b) => a + crnd() * (b - a);
const cW = (lx, lz) => [CITY.x + lx, CITY.z + lz];
const cG = (lx, lz) => terrainH(CITY.x + lx, CITY.z + lz);
const CM = { marble: '#ddd5c4', marbleW: '#cfc6b2', tuff: '#c2ae8c', tuffD: '#a89573', stone: '#b9ad97', terra: '#b8714a' };

// ── vieillissement : couleurs par sommet (géométrie déjà en coordonnées monde)
const _cA = new THREE.Color(), _cB = new THREE.Color();
const WC = { sed: new THREE.Color('#a49a78'), alg: new THREE.Color('#5d6c38'), algB: new THREE.Color('#7b7a3c'), pink: new THREE.Color('#c98d9c'), red: new THREE.Color('#a8475a'), dark: new THREE.Color('#5c5a50') };
function weather(g, base, k = 1) {
  const p = g.attributes.position, n = g.attributes.normal, c = new Float32Array(p.count * 3), b = _cB.set(base);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ny = n.getY(i);
    const v = noise(x * 1.7 + y * 0.9, z * 1.7 - y * 0.6), v2 = noise(x * 0.35 + 11, z * 0.35 + y * 0.4);
    _cA.copy(b).multiplyScalar(0.86 + 0.16 * v + 0.08 * v2);
    if (ny > 0.45) _cA.lerp(v2 > 0 ? WC.alg : WC.sed, smooth(0.45, 0.9, ny) * (0.35 + 0.35 * Math.abs(v2)) * k);           // dessus : dépôt, gazon d'algues
    else if (ny < -0.25) _cA.lerp(WC.red, smooth(-0.25, -0.8, ny) * 0.55 * k);                                                 // dessous : coralligène rouge
    else { const pk = noise(x * 0.9 - 3, z * 0.9 + y * 1.3); if (pk > 0.32) _cA.lerp(WC.pink, smooth(0.32, 0.5, pk) * 0.6 * k); }   // flancs : croûtes roses
    const gy = cG(x - CITY.x, z - CITY.z); _cA.lerp(WC.dark, smooth(0.7, 0, y - gy) * 0.3);                                   // pied ensablé, plus sombre
    c[i * 3] = _cA.r; c[i * 3 + 1] = _cA.g; c[i * 3 + 2] = _cA.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
// pose une pièce : transformée, vieillie, versée dans les lots (put)
function cPut(geo, m, base, k = 1) {
  let g = geo.clone(); if (!g.attributes.normal) g.computeVertexNormals();
  g.applyMatrix4(m); if (g.index) g = g.toNonIndexed(); if (g.attributes.uv) g.deleteAttribute('uv');
  weather(g, base, k); put(g, _I4, null, { shadow: true });
}
const sph = (x, y, z, r) => addSph({ x, y, z, r });
// bloc de pierre : arêtes émoussées et faces un peu bosselées
const blockG = (w, h, d, chip = 0.035, seed = 1) => jitter(new THREE.BoxGeometry(w, h, d, Math.max(1, Math.round(w / 0.5)), Math.max(1, Math.round(h / 0.5)), Math.max(1, Math.round(d / 0.5))), chip, seed);

// ── colonne dorique : fût cannelé (20 cannelures à arêtes vives), galbe, échine et abaque ; ou fût brisé
const COLG = new Map();
function shaftG(h, r, broken, seed) {
  const g = new THREE.CylinderGeometry(r * 0.8, r, h, 80, Math.max(2, Math.round(h / 0.6)));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const rr = Math.hypot(x, z);
    if (rr > 1e-4) { const th = Math.atan2(z, x), t = y / h + 0.5, k = (1 - 0.055 * Math.abs(Math.sin(th * 10))) * (1 + 0.025 * Math.sin(t * Math.PI)); x *= k; z *= k; }
    if (broken && y > h / 2 - 1e-4) y -= 0.08 + 0.45 * Math.abs(noise(x * 2.3 + seed, z * 2.3 - seed)) + 0.15 * (x / r + 1);   // cassure en biais
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals(); return g;
}
function capitalG(r) {
  const k = 'cap' + r.toFixed(2); if (COLG.has(k)) return COLG.get(k);
  const ech = new THREE.LatheGeometry([[r * 0.8, 0], [r * 0.82, 0.06], [r * 0.78, 0.08], [r * 0.8, 0.1], [r * 1.05, 0.2], [r * 1.25, 0.3], [r * 1.32, 0.36], [0, 0.36]].map(([a, b]) => new THREE.Vector2(a, b)), 40);
  const ab = new THREE.BoxGeometry(r * 2.8, r * 0.42, r * 2.8).translate(0, 0.36 + r * 0.21, 0);
  const g = mergeAll([ech, ab]); COLG.set(k, g); return g;
}
// colonne posée en (x, y0, z) ; hs = hauteur du fût (si brisée : hauteur restante)
function column(x, y0, z, h, r, { broken = false, cap = true, base = false, ry = 0 } = {}) {
  const seed = x * 3.1 + z * 1.7;
  if (base) { cPut(new THREE.CylinderGeometry(r * 1.35, r * 1.45, 0.18, 32), mat4(x, y0 + 0.09, z), CM.marble); cPut(new THREE.TorusGeometry(r * 1.12, r * 0.16, 8, 32).rotateX(Math.PI / 2), mat4(x, y0 + 0.24, z), CM.marble); y0 += 0.3; }
  cPut(shaftG(h, r, broken, seed), mat4(x, y0 + h / 2, z, 0, ry, 0), CM.marble);
  if (!broken && cap) cPut(capitalG(r), mat4(x, y0 + h - 0.005, z, 0, ry + 0.785, 0), CM.marble);
  for (let y = y0 + 0.5; y < y0 + h; y += 0.9) sph(x, y, z, r + 0.08);
  return y0 + h + (broken ? 0 : 0.36 + r * 0.42);   // haut du chapiteau
}
// tambours tombés : une colonne écroulée d'un bloc, ses tambours alignés, un peu décalés, à moitié dans le sable
function fallenColumn(x, z, ang, n, r) {
  const ux = Math.cos(ang), uz = Math.sin(ang);
  let d = 0;
  for (let i = 0; i < n; i++) {
    const L = cR(0.75, 1.05), cx = x + ux * (d + L / 2) + cR(-0.15, 0.15), cz = z + uz * (d + L / 2) + cR(-0.15, 0.15), gy = terrainH(cx, cz);
    const g = shaftG(L, r * (1 - i * 0.03), false, i);
    cPut(g, mat4(cx, gy + r * 0.62, cz, cR(-0.08, 0.08), -ang, Math.PI / 2 + cR(-0.06, 0.06)), CM.marble);
    sph(cx, gy + r * 0.6, cz, r + 0.05); d += L + cR(0.02, 0.35);
  }
  if (crnd() < 0.7) { const cx = x + ux * (d + 0.5), cz = z + uz * (d + 0.5); cPut(capitalG(r), mat4(cx, terrainH(cx, cz) - 0.12, cz, cR(1.2, 1.9), cR(0, TAU), cR(-0.3, 0.3)), CM.marble); }
}
// entablement entre deux colonnes : architrave, frise à triglyphes, corniche
function entab(ax, az, bx, bz, y, r, { frieze = true } = {}) {
  const L = Math.hypot(bx - ax, bz - az) + r * 2.7, ang = Math.atan2(bz - az, bx - ax), mx = (ax + bx) / 2, mz = (az + bz) / 2, d = r * 2.5;
  cPut(blockG(L, 0.62, d, 0.03, mx), mat4(mx, y + 0.31, mz, 0, -ang, 0), CM.marble);
  if (frieze) {
    cPut(blockG(L, 0.58, d * 0.92, 0.03, mz), mat4(mx, y + 0.91, mz, 0, -ang, 0), CM.marbleW);
    const n = Math.round(L / 0.9); for (let i = 0; i <= n; i++) { const t = (i / n - 0.5) * (L - 0.3), ox = Math.cos(ang) * t, oz = Math.sin(ang) * t;
      for (const s of [-1, 1]) cPut(new THREE.BoxGeometry(0.34, 0.52, 0.06), mat4(mx + ox - Math.sin(ang) * s * d * 0.48, y + 0.9, mz + oz + Math.cos(ang) * s * d * 0.48, 0, -ang, 0), CM.marble); }
    cPut(blockG(L + 0.3, 0.22, d * 1.15, 0.02), mat4(mx, y + 1.31, mz, 0, -ang, 0), CM.marble);
  }
  for (let t = -0.5; t <= 0.5; t += 0.9 / L) sph(mx + Math.cos(ang) * t * L, y + 0.6, mz + Math.sin(ang) * t * L, 0.6);
}
// mur en assises : blocs de 0,45 m, joints décalés ; le haut est arraché (hauteur variable), des blocs tombés au pied
function wall(ax, az, bx, bz, hMin, hMax, th = 0.62, base = CM.tuff, { door = -1, doorW = 1.2 } = {}) {
  const L = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bz - az, bx - ax), ux = (bx - ax) / L, uz = (bz - az) / L;
  const CH = 0.45, nc = Math.ceil(hMax / CH);
  for (let c = 0; c < nc; c++) {
    let s = c % 2 ? -0.5 : 0;
    while (s < L) {
      const bl = Math.min(cR(0.8, 1.35), L - Math.max(s, 0)); const s0 = Math.max(s, 0), s1 = Math.min(s + bl, L); s += bl; if (s1 - s0 < 0.25) continue;
      const t = (s0 + s1) / 2; if (door >= 0 && Math.abs(t - door) < doorW / 2 + (s1 - s0) / 2 - 0.1) continue;
      const top = hMin + (hMax - hMin) * (0.5 + 0.5 * noise(ax * 0.3 + t * 0.45, az * 0.3 + 3)); if ((c + 1) * CH > top + 0.2) continue;
      const x = ax + ux * t, z = az + uz * t, gy = terrainH(x, z) - 0.2;
      cPut(blockG(s1 - s0 - 0.03, CH - 0.02, th * cR(0.92, 1.02), 0.03, x + c), mat4(x + cR(-0.02, 0.02), gy + c * CH + CH / 2, z + cR(-0.02, 0.02), 0, -ang + cR(-0.02, 0.02), 0), c % 3 === 2 ? CM.tuffD : base);
      if (c % 2 === 0) sph(x, gy + c * CH + 0.3, z, th * 0.6 + 0.12);
    }
  }
  // éboulis : quelques blocs tombés de chaque côté
  for (let i = 0, n = Math.round(L / 3); i < n; i++) {
    const t = cR(0, L), sd = crnd() < 0.5 ? -1 : 1, off = cR(0.6, 1.8), x = ax + ux * t - uz * sd * off, z = az + uz * t + ux * sd * off;
    cPut(blockG(cR(0.6, 1.1), CH, th, 0.05, i), mat4(x, terrainH(x, z) + 0.05, z, cR(-0.3, 0.3), cR(0, TAU), cR(-0.4, 0.4)), base);
  }
}
// dallage : grandes dalles irrégulières, quelques-unes manquantes ou soulevées
function paving(x0, z0, x1, z1, base = CM.stone) {
  for (let z = z0; z < z1;) {
    const dz = cR(0.9, 1.4);
    for (let x = x0; x < x1;) {
      const dx = Math.min(cR(1.0, 1.7), x1 - x); if (crnd() > 0.08 && dx > 0.3 && Math.min(dz, z1 - z) > 0.35) {
        const cx = x + dx / 2, cz = z + dz / 2, [wx, wz] = cW(cx, cz), gy = cG(cx, cz), lift = crnd() < 0.05 ? cR(0.1, 0.35) : 0;
        cPut(blockG(dx - 0.05, 0.22, Math.min(dz, z1 - z) - 0.05, 0.02, cx * 7 + cz), mat4(wx, gy + 0.02 + lift * 0.5, wz, cR(-0.03, 0.03) + lift, cR(-0.02, 0.02), cR(-0.03, 0.03) + lift * 0.5), base, 0.7);
      }
      x += dx;
    }
    z += dz;
  }
}
// degrés (marches) en blocs : un rectangle (lx, lz) de demi-tailles hx, hz, haut de chaque degré
function stepsRect(cx, cz, hx, hz, y0, n, rise, tread, base = CM.marble) {
  for (let k = 0; k < n; k++) {
    const ex = hx - k * tread, ez = hz - k * tread, y = y0 + k * rise + rise / 2;
    for (const [ax, az, bx, bz] of [[-ex, -ez, ex, -ez], [ex, -ez, ex, ez], [ex, ez, -ex, ez], [-ex, ez, -ex, -ez]]) {
      const L = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bz - az, bx - ax);
      for (let s = 0; s < L;) { const bl = Math.min(cR(1.2, 1.9), L - s); if (crnd() > 0.06) { const t = s + bl / 2, lx = cx + ax + (bx - ax) * t / L, lz = cz + az + (bz - az) * t / L, [wx, wz] = cW(lx, lz);
        cPut(blockG(bl - 0.04, rise - 0.02, tread + 0.5, 0.03, lx + lz * 3), mat4(wx, y + cR(-0.03, 0.02), wz, 0, -ang + cR(-0.015, 0.015), 0), base); } s += bl; }
    }
  }
}

// ── la tête colossale : un visage serein, yeux mi-clos, nez cassé, cheveux bouclés, diadème de vagues ; la nuque est brisée
function headG() {
  const g = new THREE.SphereGeometry(1, 96, 72), p = g.attributes.position;
  const G2 = (x, y, cx, cy, sx, sy) => Math.exp(-(((x - cx) / sx) ** 2) - (((y - cy) / sy) ** 2));
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const fr = smooth(0.2, 0.7, z), th = Math.atan2(x, -z), ph = Math.acos(clamp(y, -1, 1)), ax = Math.abs(x);
    let d = 0;
    // profil grec : le nez prolonge le front sans creux ; le bout est cassé net
    const nose = Math.exp(-((x / (0.075 + 0.05 * smooth(0.2, -0.15, y))) ** 2)) * smooth(0.32, 0.18, y) * smooth(-0.2, -0.1, y) * (0.06 + 0.2 * smooth(0.22, -0.12, y));
    d += fr * Math.min(nose, 0.17);
    d += fr * 0.06 * Math.exp(-(((y - 0.24) / 0.055) ** 2)) * smooth(0.48, 0.1, ax);                       // arcades
    for (const sg of [-1, 1]) {
      d -= fr * 0.12 * G2(x, y, sg * 0.29, 0.1, 0.13, 0.085);                                                 // orbites profondes
      d += fr * 0.075 * G2(x, y, sg * 0.29, 0.085, 0.085, 0.042);                                              // globe, paupière baissée
      d += fr * 0.02 * Math.exp(-(((x - sg * 0.29) / 0.1) ** 2) - (((y - 0.065) / 0.012) ** 2));             // bord de la paupière
      d += fr * 0.05 * G2(x, y, sg * 0.42, -0.12, 0.14, 0.1) - fr * 0.035 * G2(x, y, sg * 0.38, -0.3, 0.12, 0.1);   // pommettes, joues creusées
    }
    d += fr * (0.07 * G2(x, y, 0, -0.39, 0.15, 0.04) + 0.06 * G2(x, y, 0, -0.475, 0.13, 0.038) - 0.045 * G2(x, y, 0, -0.432, 0.15, 0.011));   // lèvres pleines, fente
    d += fr * 0.03 * G2(x, y, 0, -0.3, 0.04, 0.06);                                                            // sillon sous le nez
    d += fr * 0.1 * G2(x, y, 0, -0.66, 0.15, 0.09);                                                            // menton
    d += 0.1 * Math.exp(-(((y + 0.04) / 0.16) ** 2) - ((z / 0.1) ** 2)) * smooth(0.72, 0.88, ax);            // oreilles
    // chevelure : des rangs de boucles en escargot, plus de volume au sommet et derrière
    const line = 0.42 + 0.05 * Math.cos(x * 4);
    const hair = Math.max(smooth(line - 0.04, line + 0.04, y) * smooth(-1, 0.1, z), smooth(0.25, -0.05, z) * smooth(-0.6, -0.35, y));
    if (hair > 0) { const c = Math.sin(th * 34) * Math.sin(ph * 30 + Math.sin(th * 34) * 0.6); d += hair * (0.09 + 0.06 * Math.pow(Math.max(0, c), 0.5) - 0.02); }
    // diadème : bandeau plat, et dessus une crête de vagues qui s'enroulent vers l'arrière
    const yb = 0.47 - 0.25 * smooth(0.7, -0.7, z), band = smooth(0.045, 0.02, Math.abs(y - yb));
    const wv = th * 9, crest = Math.max(0, Math.sin(wv) * 0.8 + 0.45 * Math.sin(wv * 2 + 1.2)) * smooth(0.14, 0.02, Math.abs(y - yb - 0.09 - 0.035 * Math.cos(wv)));
    d = Math.max(d, 0.13 * band + 0.27 * crest);
    const r = 1 + d;
    let sx = 0.76 * (1 - 0.24 * smooth(-0.2, -0.85, y)), sz = 0.9 - 0.1 * smooth(-0.3, -0.9, y);
    x *= sx * r; y *= 1.08 * r; z *= sz * r;
    z -= 0.22 * Math.max(0, z - 0.25) ** 2;   // visage plus plat (sans arête)
    if (y < -0.84) y = -0.84 + noise(x * 6, z * 6) * 0.04;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  // le cou, brisé en biais
  const nk = new THREE.CylinderGeometry(0.42, 0.48, 0.7, 40, 3), np = nk.attributes.position;
  for (let i = 0; i < np.count; i++) if (np.getY(i) < -0.34) np.setY(i, np.getY(i) - 0.12 * np.getX(i) - 0.15 * Math.abs(noise(np.getX(i) * 5, np.getZ(i) * 5)));
  nk.translate(0, -0.95, -0.12);
  const out = mergeAll([g, nk]); out.computeVertexNormals(); return out;
}
// le pied colossal sur son socle : sandale, orteils, cheville brisée
function footG() {
  const parts = [];
  const ell = (x, y, z, a, b, c, rx = 0, ry = 0) => parts.push(new THREE.SphereGeometry(1, 20, 14).scale(a, b, c).rotateX(rx).rotateY(ry).translate(x, y, z));
  ell(0, 0.42, -0.55, 0.5, 0.42, 0.52);                 // talon
  ell(0, 0.42, 0.15, 0.58, 0.38, 0.85, -0.18);           // cou-de-pied
  ell(0.05, 0.27, 0.72, 0.62, 0.22, 0.45);                // avant du pied
  const toes = [[-0.36, 1.12, 0.19, 0.33], [-0.1, 1.15, 0.13, 0.27], [0.11, 1.1, 0.12, 0.24], [0.29, 1.02, 0.11, 0.21], [0.44, 0.9, 0.095, 0.18]];
  for (const [x, z, r, L] of toes) { ell(x, 0.15 + r * 0.55, z, r, r * 0.8, L, 0.12); ell(x, 0.15 + r * 0.95, z + L * 0.45, r * 0.6, r * 0.18, r * 0.55); }   // orteil et son ongle
  const ank = new THREE.CylinderGeometry(0.4, 0.46, 0.9, 24, 2), ap = ank.attributes.position;
  for (let i = 0; i < ap.count; i++) if (ap.getY(i) > 0.44) ap.setY(i, ap.getY(i) - 0.25 * Math.abs(noise(ap.getX(i) * 4, ap.getZ(i) * 4)) - 0.1 * ap.getX(i));
  parts.push(ank.translate(0, 1.05, -0.35));
  parts.push(new THREE.BoxGeometry(1.45, 0.14, 2.75, 6, 1, 10).translate(0.05, 0.07, 0.2));   // semelle
  for (const z of [-0.2, 0.35]) parts.push(new THREE.TorusGeometry(0.62, 0.035, 6, 24, Math.PI).rotateY(Math.PI / 2).scale(1, 0.75, 1).translate(0, 0.14, z));   // lanières
  const g = mergeAll(parts); g.computeVertexNormals(); return g;
}
// jarre (pithos) : grosse panse, col court à bourrelet
function pithosG() {
  const P = [[0, 0], [0.22, 0.02], [0.45, 0.18], [0.58, 0.45], [0.6, 0.75], [0.52, 1.05], [0.34, 1.25], [0.28, 1.3], [0.33, 1.33], [0.34, 1.4], [0.26, 1.42], [0.24, 1.3]];
  return new THREE.LatheGeometry(P.map(([a, b]) => new THREE.Vector2(a, b)), 24);
}
// claveaux de l'arc : secteurs d'anneau extrudés
function voussoirG(ri, ro, a0, a1, depth) {
  const s = new THREE.Shape(); const N = 4;
  for (let i = 0; i <= N; i++) { const a = a0 + (a1 - a0) * i / N; (i ? s.lineTo : s.moveTo).call(s, Math.cos(a) * ro, Math.sin(a) * ro); }
  for (let i = N; i >= 0; i--) { const a = a0 + (a1 - a0) * i / N; s.lineTo(Math.cos(a) * ri, Math.sin(a) * ri); }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1 }).translate(0, 0, -depth / 2);
  return g;
}
// textures : inscription de la porte, mosaïque de la cella
function inscriptionTex() {
  return canvasTex(1024, 256, (g, w, h) => {
    g.fillStyle = '#d8cfbd'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${90 + Math.random() * 60},${85 + Math.random() * 50},${70 + Math.random() * 40},${Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 14, 2 + Math.random() * 8); }
    g.strokeStyle = 'rgba(70,60,48,0.55)'; g.lineWidth = 6; g.strokeRect(22, 22, w - 44, h - 44);
    g.font = '600 150px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const txt = 'ΚΑΛΑΓΚΙΑ'; g.save(); g.translate(w / 2, h / 2 + 8); g.scale(1.25, 1);
    g.fillStyle = 'rgba(255,250,235,0.55)'; g.fillText(txt, 2, 3);   // lèvre éclairée de la gravure
    g.fillStyle = 'rgba(52,44,36,0.85)'; g.fillText(txt, 0, 0); g.restore();
    // usure : éclats et dépôts verdâtres
    for (let i = 0; i < 90; i++) { g.fillStyle = Math.random() < 0.6 ? 'rgba(216,207,189,0.9)' : 'rgba(110,120,70,0.35)'; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 3 + Math.random() * 16, 0, TAU); g.fill(); }
  });
}
function mosaicTex() {
  const W = 512, H = 1024, T = 8;   // une tesselle = 8 px
  const src = document.createElement('canvas'); src.width = W; src.height = H; const g = src.getContext('2d');
  g.fillStyle = '#e6dcc6'; g.fillRect(0, 0, W, H);
  const ink = '#273c55', ochre = '#b0633a', red = '#8c2f2a', gold = '#c89a46', sea = '#4f7f8c';
  // bordure : postes (vagues qui s'enroulent), dans un double filet
  g.fillStyle = ink; g.fillRect(16, 16, W - 32, 8); g.fillRect(16, H - 24, W - 32, 8); g.fillRect(16, 16, 8, H - 32); g.fillRect(W - 24, 16, 8, H - 32);
  const wave = (x0, y0, L, horiz, flip) => {
    g.save(); g.translate(x0, y0); if (!horiz) g.rotate(Math.PI / 2); if (flip) g.scale(1, -1);
    g.fillStyle = sea; g.beginPath(); g.moveTo(0, 30);
    for (let x = 0; x <= L; x += 48) { g.lineTo(x, 30); g.bezierCurveTo(x + 10, 30, x + 14, 6, x + 30, 6); g.bezierCurveTo(x + 44, 6, x + 46, 22, x + 36, 24); g.bezierCurveTo(x + 28, 26, x + 26, 16, x + 34, 15); }
    g.lineTo(L, 34); g.lineTo(0, 34); g.closePath(); g.fill(); g.restore();
  };
  wave(32, 30, W - 64, true, false); wave(32, H - 30, W - 64, true, true);
  wave(30, 64, H - 128, false, true); wave(W - 30, 64, H - 128, false, false);
  g.fillStyle = ink; g.fillRect(64, 64, W - 128, 6); g.fillRect(64, H - 70, W - 128, 6); g.fillRect(64, 64, 6, H - 128); g.fillRect(W - 70, 64, 6, H - 128);
  // damier de petits losanges entre les deux cadres
  for (let y = 84; y < H - 84; y += 24) for (let x = 84; x < W - 84; x += 24) if ((x + y) % 48 === 12 && (x < 120 || x > W - 140 || y < 120 || y > H - 140)) { g.fillStyle = (x / 24 + y / 24) % 4 < 2 ? ochre : gold; g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillRect(-5, -5, 10, 10); g.restore(); }
  // médaillon : le poulpe, bras enroulés, et quatre poissons autour
  const cx = W / 2, cy = H / 2;
  g.fillStyle = '#d6e0dc'; g.beginPath(); g.arc(cx, cy, 175, 0, TAU); g.fill();
  g.strokeStyle = ink; g.lineWidth = 8; g.stroke(); g.lineWidth = 4; g.beginPath(); g.arc(cx, cy, 160, 0, TAU); g.stroke();
  for (let a = 0; a < 8; a++) {
    const an = a / 8 * TAU + 0.2; g.strokeStyle = red; g.lineCap = 'round'; g.beginPath();
    let px = cx + Math.cos(an) * 30, py = cy + 20 + Math.sin(an) * 22; g.moveTo(px, py);
    let dir = an, w = 16;
    for (let s = 0; s < 34; s++) { dir += 0.04 + s * 0.009 * (a % 2 ? 1 : -1); px += Math.cos(dir) * 4.2; py += Math.sin(dir) * 4.2; g.lineWidth = Math.max(2, w); w *= 0.95; g.lineTo(px, py); g.stroke(); g.beginPath(); g.moveTo(px, py); }
  }
  g.fillStyle = red; g.beginPath(); g.ellipse(cx, cy - 34, 44, 58, 0, 0, TAU); g.fill();
  g.fillStyle = ochre; g.beginPath(); g.ellipse(cx - 10, cy - 52, 16, 22, -0.3, 0, TAU); g.fill();
  for (const s of [-1, 1]) { g.fillStyle = '#f3ead6'; g.beginPath(); g.arc(cx + s * 18, cy + 4, 9, 0, TAU); g.fill(); g.fillStyle = ink; g.beginPath(); g.arc(cx + s * 18, cy + 5, 4.5, 0, TAU); g.fill(); }
  const fish = (x, y, a, c) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = c; g.beginPath(); g.ellipse(0, 0, 26, 10, 0, 0, TAU); g.fill(); g.beginPath(); g.moveTo(-22, 0); g.lineTo(-40, -12); g.lineTo(-40, 12); g.closePath(); g.fill(); g.fillStyle = '#f3ead6'; g.beginPath(); g.arc(14, -2, 3, 0, TAU); g.fill(); g.restore(); };
  fish(cx, cy - 300, 0.1, gold); fish(cx + 20, cy + 300, Math.PI + 0.1, gold); fish(cx - 150, cy - 230, 0.6, sea); fish(cx + 150, cy + 230, Math.PI + 0.6, sea);
  // deux dauphins dans les panneaux du haut et du bas
  const dolphin = (x, y, s) => { g.save(); g.translate(x, y); g.scale(s, 1); g.fillStyle = ink; g.beginPath(); g.moveTo(-70, 10); g.bezierCurveTo(-40, -40, 30, -40, 60, -6); g.lineTo(84, -10); g.lineTo(62, 4); g.bezierCurveTo(30, 20, -20, 22, -50, 14); g.lineTo(-74, 30); g.lineTo(-66, 8); g.closePath(); g.fill(); g.beginPath(); g.moveTo(-4, -28); g.lineTo(10, -52); g.lineTo(18, -24); g.fill(); g.restore(); };
  dolphin(cx, 200, 1); dolphin(cx, H - 200, -1);
  // en tesselles : on échantillonne par carrés, avec joints de mortier, teinte et position un peu irrégulières
  const out = document.createElement('canvas'); out.width = W; out.height = H; const o = out.getContext('2d');
  const d = g.getImageData(0, 0, W, H).data;
  o.fillStyle = '#9b8f7a'; o.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += T) for (let x = 0; x < W; x += T) {
    const k = ((y + T / 2) * W + x + T / 2) * 4, j = (Math.random() - 0.5) * 22;
    o.fillStyle = `rgb(${d[k] + j},${d[k + 1] + j},${d[k + 2] + j})`;
    o.fillRect(x + 1 + Math.random() * 0.8, y + 1 + Math.random() * 0.8, T - 1.8, T - 1.8);
  }
  // le temps : tesselles arrachées, voile de sable et dépôts
  for (let i = 0; i < 40; i++) { o.fillStyle = 'rgba(155,143,122,0.95)'; const x = Math.random() * W, y = Math.random() * H, r = 6 + Math.random() * 26; o.beginPath(); o.arc(x, y, r, 0, TAU); o.fill(); }
  for (let i = 0; i < 26; i++) { const x = Math.random() * W, y = Math.random() * H, r = 40 + Math.random() * 120, gr = o.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(206,192,160,0.85)'); gr.addColorStop(1, 'rgba(206,192,160,0)'); o.fillStyle = gr; o.fillRect(x - r, y - r, r * 2, r * 2); }
  const t = new THREE.CanvasTexture(out); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// vie fixée : gorgones, éponges, corail rouge, teintes multipliées
function tintGeo(geo, hex, k = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone(), c = new THREE.Color(hex), a = g.attributes.color;   // (déjà non indexée : simple copie)
  if (!a) return colorGeo(g, c);
  for (let i = 0; i < a.count; i++) a.setXYZ(i, Math.min(1.6, a.getX(i) * c.r * k), Math.min(1.6, a.getY(i) * c.g * k), Math.min(1.6, a.getZ(i) * c.b * k));
  return g;
}
const CLIFE = { fan: [], tube: [], branch: [], coral: [] };
function life(kind, x, y, z, s = 1, ry = 0, rx = 0) {
  const L = CLIFE[kind]; if (!L.length) {
    if (kind === 'fan') for (const c of ['#b8344a', '#d0573a', '#9b3a78']) L.push(tintGeo(makeFanCoral(), c));
    if (kind === 'tube') for (const c of ['#e0b23a', '#d9713a', '#c9c2a0']) L.push(tintGeo(makeTubeSponge(), c));
    if (kind === 'branch') for (const c of ['#e2892e', '#e9b44a']) L.push(tintGeo(makeBranchSponge(), c));
    if (kind === 'coral') L.push(tintGeo(makeBranchCoral(), '#d23a32'));
  }
  put(L[Math.floor(crnd() * L.length)], mat4(x, y, z, rx, ry, 0, s), null, { shadow: false });
}

function buildCity() {
  crnd = mulberry32(7121);
  const F = CITY.floor, M = CITY.mound, Q = CITY.podium, topM = F + M.h, topP = F + M.h + Q.h;
  // herbier : pas sur les dalles ni dans les maisons (seulement quelques touffes en bordure)
  for (let lz = -40; lz <= 46; lz++) for (let lx = -30; lx <= 30; lx++) { const [x, z] = cW(lx, lz); if (!cityIn(x, z, 0.92) || noise(x * 0.1, z * 0.1) > 0.45) continue; const i = Math.floor(x - HO), j = Math.floor(z - HO); POSI[hIdx(i, j)] = 0; }

  // ── la porte (au nord) : deux tours, l'arc, l'inscription, le rempart
  const gz = -30;
  for (const s of [-1, 1]) {
    const tx = s * 4.6;
    for (let c = 0, n = s < 0 ? 11 : 8; c < n; c++) for (const [ox, oz] of [[-1.35, -1.35], [0, -1.35], [1.35, -1.35], [-1.35, 0], [1.35, 0], [-1.35, 1.35], [0, 1.35], [1.35, 1.35]]) {
      if (c > 5 && crnd() < 0.18 * (c - 5)) continue;
      const [wx, wz] = cW(tx + ox + (c % 2 ? 0.2 : -0.2) * (oz ? 1 : 0), gz + oz), y = F - 0.2 + c * 0.45 + 0.225;
      cPut(blockG(1.32, 0.43, 1.32, 0.035, wx * 3 + c), mat4(wx, y, wz, 0, cR(-0.02, 0.02), 0), c % 3 ? CM.tuff : CM.tuffD);
      sph(wx, y, wz, 0.85);
    }
  }
  // arc : 11 claveaux (la clé dépasse), 2 sont tombés
  { const [ax, az] = cW(0, gz), spring = F + 3.3, ri = 2.35, ro = 3.15, N = 11;
    for (let i = 0; i < N; i++) {
      const a0 = Math.PI * i / N, a1 = Math.PI * (i + 1) / N, key = i === 5, fallen = i === 8 || i === 9;
      const geo = voussoirG(ri + cR(-0.04, 0.04), ro + (key ? 0.35 : cR(-0.05, 0.08)), a0 + 0.022, a1 - 0.022, 2.4 + (key ? 0.1 : cR(-0.1, 0.05)));
      if (fallen) { const x = ax + cR(1.5, 3.2), z = az + cR(-2.2, 2.2); cPut(geo, mat4(x, terrainH(x, z) + 0.3, z, cR(-0.4, 0.4) + Math.PI / 2, cR(0, TAU), 0), CM.tuff); continue; }
      cPut(geo, mat4(ax, spring + cR(-0.03, 0.01), az), i % 2 ? CM.tuff : CM.tuffD);
      const am = (a0 + a1) / 2; sph(ax + Math.cos(am) * 2.75, spring + Math.sin(am) * 2.75, az, 0.55);
    }
    for (const s of [-1, 1]) for (let y = 0; y < 3.3; y += 0.45) { cPut(blockG(0.8, 0.43, 2.4, 0.03, y + s), mat4(ax + s * 2.75, F - 0.2 + y + 0.225, az), CM.tuff); }   // piédroits
    // l'inscription : une plaque au-dessus de l'arc, côté extérieur (nord)
    const tex = inscriptionTex();   // face −z de la boîte : vue du nord, la texture se lit déjà dans le bon sens
    const pm = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.9, 0.22), [lam({ color: '#d8cfbd' }), lam({ color: '#d8cfbd' }), lam({ color: '#d8cfbd' }), lam({ color: '#d8cfbd' }), lam({ color: '#d8cfbd' }), lam({ map: tex })]);
    pm.position.set(ax, spring + ro + 0.95, az - 0.6); pm.castShadow = pm.receiveShadow = true; scene.add(pm);
    cPut(blockG(4.2, 0.35, 1.2, 0.03), mat4(ax, spring + ro + 0.3, az - 0.6), CM.tuff);
  }
  // rempart : de part et d'autre, très ruiné
  { const y = gz; wall(...cW(-6, y), ...cW(-24, y + 4), 0.4, 2.8, 1.4, CM.tuff); wall(...cW(6, y), ...cW(24, y + 3), 0.4, 2.2, 1.4, CM.tuff);
    wall(...cW(-24, y + 4), ...cW(-28, y + 20), 0.2, 1.6, 1.3, CM.tuff); }

  // ── la rue à colonnades : dallage, portiques, boutiques
  paving(-3.2, -28, 3.2, 6);
  const colH = 4.4, colR = 0.32, sp = 3.4;
  for (const s of [-1, 1]) {
    const tops = [];
    for (let k = 0; k < 9; k++) {
      const lz = -24 + k * sp, lx = s * 4.7, [x, z] = cW(lx, lz), y0 = cG(lx, lz) - 0.15;
      const st = noise(k * 0.9 + s * 5, 2.2), full = st > 0.0 && !(s > 0 && k === 4);
      if (s < 0 && k === 3) { fallenColumn(...cW(lx - 0.6, lz), Math.PI * 0.2 + 0.2, 4, colR); tops.push(null); continue; }   // tombée en travers de la rue
      if (s > 0 && k === 6) { fallenColumn(...cW(lx + 0.8, lz + 0.5), -0.3, 4, colR); tops.push(null); continue; }
      cPut(blockG(0.95, 0.3, 0.95, 0.02), mat4(x, y0 + 0.15, z), CM.marble);   // plinthe
      const top = column(x, y0 + 0.3, z, full ? colH : cR(0.9, 3.2), colR, { broken: !full });
      tops.push(full ? { x, z, y: top } : null);
    }
    for (let k = 0; k < tops.length - 1; k++) if (tops[k] && tops[k + 1] && noise(k * 1.3 + s, 7.7) > -0.15) entab(tops[k].x, tops[k].z, tops[k + 1].x, tops[k + 1].z, tops[k].y, colR, { frieze: false });
    // boutiques : mur du fond, refends, seuils
    wall(...cW(s * 8.6, -25), ...cW(s * 8.6, 5), 0.8, 2.6, 0.6, CM.tuff);
    for (let k = 0; k < 9; k++) { const lz = -25 + k * sp; if (k % 2 === 0) wall(...cW(s * 5.6, lz), ...cW(s * 8.6, lz), 0.4, 1.8, 0.5, CM.stone); }
  }
  // ── les maisons : deux îlots de chaque côté, pièces, portes
  for (const s of [-1, 1]) for (const [z0, z1] of [[-25, -12], [-9, 4]]) {
    const x0 = s * 9.2, x1 = s * 21;
    wall(...cW(x1, z0), ...cW(x1, z1), 0.5, 2.4, 0.6, CM.tuff);
    wall(...cW(x0, z0), ...cW(x1, z0), 0.5, 2.2, 0.6, CM.tuff, { door: 6, doorW: 1.3 });
    wall(...cW(x0, z1), ...cW(x1, z1), 0.3, 1.9, 0.6, CM.tuff);
    wall(...cW(s * 15, z0), ...cW(s * 15, z1), 0.3, 1.6, 0.5, CM.stone, { door: 4.5, doorW: 1.1 });
    wall(...cW(s * 15, (z0 + z1) / 2), ...cW(x1, (z0 + z1) / 2), 0.2, 1.4, 0.5, CM.stone, { door: 2.5 });
    // mobilier : jarres enterrées, amphores couchées, meule, puits
    for (let i = 0; i < 3; i++) { const lx = s * cR(16, 20), lz = cR(z0 + 1.5, z1 - 1.5), [x, z] = cW(lx, lz), g = terrainH(x, z); cPut(pithosG(), mat4(x, g - cR(0.3, 0.7), z, cR(-0.15, 0.15), cR(0, TAU), cR(-0.15, 0.15)), CM.terra, 0.8); sph(x, g + 0.4, z, 0.6); }
    for (let i = 0; i < 4; i++) { const [x, z] = cW(s * cR(10.5, 14), cR(z0 + 1, z1 - 1)); put(amphora(RI(0, 2), crnd() < 0.4), mat4(x, terrainH(x, z) + 0.12, z, Math.PI / 2 + cR(-0.2, 0.2), cR(0, TAU), cR(-0.3, 0.3)), '#fff'); }
  }
  { const [x, z] = cW(-12.5, -18), g = terrainH(x, z); cPut(new THREE.CylinderGeometry(0.7, 0.75, 0.35, 20), mat4(x, g + 0.17, z), CM.stone); cPut(new THREE.CylinderGeometry(0.62, 0.66, 0.28, 20).translate(0, 0.5, 0), mat4(x + 0.08, g, z, 0.06, 0, 0.1), CM.stone); }   // meule
  { const [x, z] = cW(13, -3), g = terrainH(x, z); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; cPut(blockG(0.6, 0.5, 0.35, 0.03, i), mat4(x + Math.cos(a) * 0.85, g + 0.25, z + Math.sin(a) * 0.85, 0, -a + Math.PI / 2, 0), CM.stone); } sph(x, g + 0.4, z, 1.1); }   // puits

  // ── l'agora
  paving(-14, 6, 14, 17.5);
  // fontaine octogonale, coquille au centre
  { const [x, z] = cW(0, 11), g = cG(0, 11);
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU; if (i === 5) continue; cPut(blockG(1.95, 0.75, 0.32, 0.03, i), mat4(x + Math.cos(a) * 2.35, g + 0.35, z + Math.sin(a) * 2.35, 0, -a + Math.PI / 2, 0), CM.marble); sph(x + Math.cos(a) * 2.35, g + 0.4, z + Math.sin(a) * 2.35, 0.5); }
    cPut(new THREE.CylinderGeometry(0.45, 0.6, 1.4, 16), mat4(x, g + 0.7, z), CM.marble);
    const shell = new THREE.LatheGeometry([[0, 0], [0.5, 0.05], [0.95, 0.22], [1.05, 0.32], [1.0, 0.34], [0.5, 0.15], [0, 0.12]].map(([a, b]) => new THREE.Vector2(a, b)), 24); const sp2 = shell.attributes.position;
    for (let i = 0; i < sp2.count; i++) { const th = Math.atan2(sp2.getZ(i), sp2.getX(i)), r = Math.hypot(sp2.getX(i), sp2.getZ(i)); sp2.setY(i, sp2.getY(i) + 0.05 * Math.abs(Math.sin(th * 6)) * r); }
    shell.computeVertexNormals(); cPut(shell, mat4(x, g + 1.38, z, 0.1, 0, 0.05), CM.marble); sph(x, g + 1, z, 0.9);
  }
  // la tête colossale, couchée sur la joue, le regard vers la surface
  { const [x, z] = cW(7, 10), g = cG(7, 10), S = 2.1;
    cPut(headG(), mat4(x, g + 0.95, z, -0.3, -2.6, 1.4, S), CM.marble, 0.75);   // couchée sur la joue, le visage tourné vers la rue
    sph(x, g + 1.1, z, 1.9); sph(x + 0.6, g + 1.2, z + 0.6, 1.6);
    life('fan', x + 1.8, g + 0.1, z + 1.2, 1.1, 0.4); life('tube', x + 2.2, g + 0.05, z - 0.6, 1.2);   // derrière la nuque, pas devant le visage
  }
  // le pied colossal sur son socle mouluré
  { const [x, z] = cW(-7.5, 13), g = cG(-7.5, 13);
    cPut(blockG(3.0, 1.2, 3.8, 0.03), mat4(x, g + 0.5, z), CM.marbleW); cPut(blockG(3.4, 0.25, 4.2, 0.02), mat4(x, g + 1.2, z), CM.marble); cPut(blockG(3.4, 0.3, 4.2, 0.02), mat4(x, g - 0.0, z), CM.marble);
    cPut(footG(), mat4(x, g + 1.33, z - 0.2, 0, 0.25, 0, 1.25), CM.marble, 0.8);
    sph(x, g + 0.6, z, 1.9); sph(x, g + 2.2, z, 1.2);
  }
  // la tholos : un temple rond, la moitié de ses colonnes debout, un morceau de son architrave courbe
  { const tx = -15.5, tz = 13, [x, z] = cW(tx, tz), g = cG(tx, tz);
    for (let k = 0; k < 3; k++) { const geo = jitter(new THREE.CylinderGeometry(4.3 - k * 0.45, 4.3 - k * 0.45, 0.32, 36, 1), 0.03, k); cPut(geo, mat4(x, g - 0.05 + k * 0.32 + 0.16, z), CM.marble); }
    const y0 = g + 0.91, tops = [];
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * TAU + 0.2, cx = x + Math.cos(a) * 3.1, cz = z + Math.sin(a) * 3.1;
      if ([3, 4, 7].includes(i)) { fallenColumn(x + Math.cos(a) * 5, z + Math.sin(a) * 5, a + cR(-0.5, 0.5), 3, 0.24); tops.push(null); continue; }
      const full = [0, 1, 2, 9].includes(i);
      const top = column(cx, y0, cz, full ? 3.8 : cR(0.6, 2.4), 0.24, { broken: !full, base: true });
      tops.push(full ? { x: cx, z: cz, y: top } : null);
    }
    for (const [a, b] of [[0, 1], [1, 2], [9, 0]]) if (tops[a] && tops[b]) entab(tops[a].x, tops[a].z, tops[b].x, tops[b].z, tops[a].y, 0.24, { frieze: false });
    const roof = new THREE.ConeGeometry(4.6, 1.8, 30, 2, false, 0, 1.3); cPut(jitter(roof, 0.05), mat4(x - 4.5, g + 0.4, z + 3.5, 0.9, 0.4, 0.5), CM.tuff);   // bout de toit conique tombé
  }

  // ── le grand escalier et le temple
  { const lz0 = 17.6, n = 6, rise = (topM - F) / n + 0.02;
    for (let k = 0; k < n; k++) for (let lx = -5; lx < 5;) { const bl = cR(1.2, 1.8), cx = Math.min(lx + bl / 2, 5 - 0.3); if (crnd() > 0.07) { const [x, z] = cW(cx, lz0 + k * 0.75 + 0.6); cPut(blockG(bl - 0.05, rise + 0.4, 1.4, 0.03, k * 9 + lx), mat4(x, F + k * rise + (rise - 0.4) / 2 + 0.05, z, cR(-0.02, 0.02), cR(-0.02, 0.02), 0), CM.marble); } lx += bl; }
    for (const s of [-1, 1]) { const [x, z] = cW(s * 5.6, lz0 + 2.2); cPut(blockG(0.9, topM - F + 0.6, 5, 0.04), mat4(x, F + (topM - F) / 2, z), CM.marbleW); }
  }
  stepsRect(0, Q.z, Q.hx + 1.0, Q.hz + 1.0, topM - 0.15, 3, (Q.h + 0.15) / 3, 0.5, CM.marble);
  // dallage du stylobate (quelques dalles manquent : le sable apparaît)
  for (let lz = Q.z - Q.hz + 0.6; lz < Q.z + Q.hz - 0.6; lz += 1.25) for (let lx = -Q.hx + 0.6; lx < Q.hx - 0.6; lx += 1.25) { if (crnd() < 0.12 || (Math.abs(lx) < 3.2 && Math.abs(lz - Q.z) < 6.2)) continue; const [x, z] = cW(lx + 0.6, lz + 0.6); cPut(blockG(1.2, 0.14, 1.2, 0.015, lx * 5 + lz), mat4(x, topP + 0.05, z, cR(-0.02, 0.02), 0, cR(-0.02, 0.02)), CM.marbleW, 0.6); }
  // péristyle : 4 × 6 colonnes
  { const R = 0.47, H = 6.0, xs = [-4.95, -1.65, 1.65, 4.95], zs = [-8.25, -4.95, -1.65, 1.65, 4.95, 8.25], cols = {};
    const standing = new Set(['0,0', '1,0', '2,0', '3,0', '3,1', '3,2', '0,5', '3,5', '0,1', '3,3']);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 6; j++) {
      if (i > 0 && i < 3 && j > 0 && j < 5) continue;   // pas de colonnes au milieu
      const lx = xs[i], lz = Q.z + zs[j], [x, z] = cW(lx, lz), key = i + ',' + j;
      if (key === '1,5' || key === '0,3') { fallenColumn(...cW(lx + (i ? 1.2 : -1.5), lz), key === '1,5' ? 0.25 : Math.PI - 0.2, 6, R); continue; }
      const full = standing.has(key), top = column(x, topP + 0.12, z, full ? H : cR(1.0, 3.8), R, { broken: !full });
      if (full) cols[key] = { x, z, y: top };
    }
    // entablement : la façade (côté agora, au nord) tient encore, avec un bout de fronton ; un tronçon sur le flanc est
    for (const [a, b] of [['0,0', '1,0'], ['1,0', '2,0'], ['2,0', '3,0'], ['3,0', '3,1'], ['3,1', '3,2']]) if (cols[a] && cols[b]) entab(cols[a].x, cols[a].z, cols[b].x, cols[b].z, cols[a].y, R);
    { const c0 = cols['0,0'], c3 = cols['2,0']; if (c0 && c3) {
      const yb = c0.y + 1.42, s = new THREE.Shape(); s.moveTo(-6.0, 0); s.lineTo(0.2, 2.4); s.lineTo(1.2, 2.0); s.lineTo(0.9, 1.4); s.lineTo(2.6, 0.95); s.lineTo(2.2, 0); s.closePath();   // fronton : il manque l'aile est
      const pg = new THREE.ExtrudeGeometry(s, { depth: 0.9, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1 }).translate(0, 0, -0.45);
      const [x, z] = cW(0, Q.z - 8.25); cPut(pg, mat4(x + 0.95, yb, z), CM.marble);
      for (let t = -5; t <= 1; t += 1.2) sph(x + t, yb + 0.8, z, 0.7);
      // une partie du fronton est tombée sur les marches
      const [fx, fz] = cW(4, Q.z - 12.6); cPut(new THREE.ExtrudeGeometry((() => { const q = new THREE.Shape(); q.moveTo(0, 0); q.lineTo(3.2, 0); q.lineTo(0.4, 1.1); q.closePath(); return q; })(), { depth: 0.9, bevelEnabled: false }), mat4(fx, topM + 0.2, fz, 1.2, 0.5, 0.3), CM.marble);
    } }
    // blocs d'entablement tombés le long des flancs
    for (let i = 0; i < 7; i++) { const s = crnd() < 0.5 ? -1 : 1, [x, z] = cW(s * cR(7.6, 10), Q.z + cR(-10, 10)); cPut(blockG(cR(2.2, 3.4), 0.62, 1.15, 0.05, i), mat4(x, terrainH(x, z) + 0.2, z, cR(-0.3, 0.3), cR(0, TAU), cR(-0.25, 0.25)), CM.marble); }
  }
  // la cella : murs à hauteurs inégales, porte au nord, la mosaïque au sol, le socle de la statue du culte
  { const cz = Q.z, hx = 3.1, hz = 6.1, yb = topP + 0.1;
    const cw = (a, b, c, d, h0, h1, o) => { const [ax, az] = cW(a, cz + b), [bx, bz] = cW(c, cz + d); wall(ax, az, bx, bz, h0, h1, 0.7, CM.marbleW, o); };
    cw(-hx, -hz, hx, -hz, 0.6, 2.8, { door: 3.1, doorW: 2.0 }); cw(hx, -hz, hx, hz, 0.4, 4.2); cw(hx, hz, -hx, hz, 1.2, 3.4); cw(-hx, hz, -hx, -hz, 0.3, 1.6);
    const mos = new THREE.Mesh(new THREE.PlaneGeometry(hx * 2 - 0.7, hz * 2 - 0.7).rotateX(-Math.PI / 2), lam({ map: mosaicTex() }));
    const [mx, mz] = cW(0, cz); mos.position.set(mx, yb + 0.02, mz); mos.receiveShadow = true; scene.add(mos);
    const [sx, sz] = cW(0, cz + hz - 1.6); cPut(blockG(2.2, 1.3, 1.6, 0.03), mat4(sx, yb + 0.65, sz), CM.marbleW); cPut(blockG(2.5, 0.22, 1.9, 0.02), mat4(sx, yb + 1.4, sz), CM.marble); sph(sx, yb + 0.8, sz, 1.2);
    put(amphora(1), mat4(sx + 1.6, yb + 0.15, sz - 1.4, Math.PI / 2, 0.6, 0.2), '#fff');
  }
  // ── la vie : gorgones sur les colonnes et les murs à l'ombre, éponges, corail rouge sous l'architrave
  for (let i = 0; i < 46; i++) {
    const lx = cR(-20, 20), lz = cR(-28, 38), [x, z] = cW(lx, lz), g = terrainH(x, z), k = crnd();
    if (k < 0.35) life('fan', x, g + cR(0, 0.6), z, cR(0.8, 1.5), cR(0, TAU), cR(-0.2, 0.2));
    else if (k < 0.7) life('tube', x, g, z, cR(0.8, 1.6), cR(0, TAU));
    else if (k < 0.9) life('branch', x, g, z, cR(0.8, 1.3), cR(0, TAU));
    else life('coral', x, g + 0.05, z, cR(1, 1.6), cR(0, TAU));
  }
  CITE.built = true;
}
// découverte : la première fois qu'on plonge au-dessus de la cité
const CITY_PLACE = () => { const [x, z] = cW(0, -42); return { id: 'cite', name: 'la cité engloutie', x, z, y: terrainH(x, z) + 3, look: { x: CITY.x, z: CITY.z } }; };
function cityCheck() {
  if (CITE.found || !P.dive) return;
  if (Math.hypot((P.x - CITY.x) / CITY.rx, (P.z - CITY.z - 3) / CITY.rz) < 0.75 && P.y < CITY.floor + 14) {
    CITE.found = true; audio.secret && audio.secret();
    const first = !lsGet('escale.cite', false); lsSet('escale.cite', true);
    toast(first ? 'Une cité engloutie… « ΚΑΛΑΓΚΙΑ », dit l’inscription de la porte.' : 'Kalankia, la cité engloutie.', 7);
  }
}

// ──── 05e-neptune.js
// ════════════════════════════════════════════════════════════════════
//  Neptune : un colosse de marbre de 18 m (26 m avec son trident), debout au milieu d’une cuvette de sable à −29 m,
//  au nord-ouest de Calanquière (01-monde.js → NEPT, neptRelief). Le bout du trident arrive à deux mètres
//  de la surface : on le devine depuis le bateau. Il regarde l'île, le bras gauche tendu au-dessus des flots,
//  le trident dans la main droite levée, un dauphin plongeant contre sa jambe droite (le tenon de la statue),
//  un drapé noué sur les hanches, une couronne à pointes.
//  Une seule fonction de distance (repère « humain » : 1 = 1 m d'un homme de 1,8 m, × NEP_S), maillée comme
//  les volumes des fonds (05c : grotVol / meshVol, collisions caveSDF). Couleurs par sommet : marbre,
//  gazon d'algues sur tout ce qui regarde vers le haut, coralligène sous les bras et le menton.
//  Dessus : les cystoseires des rochers (même modèle, même taille), étoiles de mer ; éponges et gorgones sur le socle.
//  Autour : beaucoup de poissons (07-faune, bancs qui contournent le colosse : NEP_AVOID).
// ════════════════════════════════════════════════════════════════════
const NEP_S = 10, NEP_FOOT = 2.55;   // échelle (m de statue par m humain), hauteur des pieds au-dessus du sol local
const NEP = { built: false, found: false, V: null };
// le dessus du socle et le haut de la tête (monde), pour les poissons
const NEP_AVOID = { x: NEPT.x, z: NEPT.z, y0: 0, yb: 0, yh: 0 };
// segment conique et ellipsoïde dans le repère humain
const nCap = (x, y, z, a, b, ra, rb) => sdSeg(x, y, z, a, b, ra, rb);
const nEll = (x, y, z, c, r) => sdEll(x - c[0], y - c[1], z - c[2], r[0], r[1], r[2]);
// distance à une boîte (borne basse d'un groupe de formes : on ne calcule le groupe que tout près)
const nBox = (x, y, z, x0, x1, y0, y1, z0, z1) => Math.hypot(Math.max(x0 - x, x - x1, 0), Math.max(y0 - y, y - y1, 0), Math.max(z0 - z, z - z1, 0));
const nAdd = (a, i, t) => [a[0] + (i[0] - a[0]) * t, a[1] + (i[1] - a[1]) * t, a[2] + (i[2] - a[2]) * t];
// le corps (repère humain : pieds en y = 0, visage vers +z, sa droite vers −x)
const NJ = {
  rHip: [-0.095, 0.965, 0], rKnee: [-0.1, 0.52, 0.03], rAnk: [-0.095, 0.09, 0],
  lHip: [0.095, 0.935, 0], lKnee: [0.14, 0.5, 0.09], lAnk: [0.2, 0.1, -0.06],
  rSh: [-0.205, 1.455, 0], rElb: [-0.335, 1.665, 0.0], rWr: [-0.36, 1.905, 0.04],
  lSh: [0.205, 1.45, 0], lElb: [0.3, 1.27, 0.13], lWr: [0.335, 1.17, 0.33],
  head: [0.004, 1.7, 0.025], tx: -0.37, tz: 0.045,
};
function neptuneHuman(x, y, z) {
  // boîte englobante (de quoi accélérer la grille et les collisions)
  const bx = Math.max(-0.66 - x, x - 0.58, 0), by = Math.max(-0.05 - y, y - 2.5, 0), bz = Math.max(-0.42 - z, z - 0.58, 0);
  if (bx + by + bz > 0.08) return Math.hypot(bx, by, bz);
  const J = NJ, k = 0.035; let d = 9, b;
  // jambes : cuisses, mollets, pieds (la droite porte, la gauche est relâchée, talon levé)
  if ((b = nBox(x, y, z, -0.21, 0.31, -0.01, 1.1, -0.17, 0.26)) > 0.1) d = Math.min(d, b); else {
  d = sminG(d, nCap(x, y, z, J.rHip, J.rKnee, 0.095, 0.056), k);
  d = sminG(d, nEll(x, y, z, nAdd(J.rHip, J.rKnee, 0.38), [0.078, 0.17, 0.08]), k);
  d = sminG(d, nCap(x, y, z, J.rKnee, J.rAnk, 0.054, 0.034), 0.02);
  d = sminG(d, nEll(x, y, z, [-0.1, 0.38, 0.0], [0.055, 0.12, 0.058]), 0.03);
  d = sminG(d, nEll(x, y, z, [-0.095, 0.035, 0.07], [0.047, 0.036, 0.12]), 0.03);
  d = sminG(d, nCap(x, y, z, J.lHip, J.lKnee, 0.093, 0.055), k);
  d = sminG(d, nEll(x, y, z, nAdd(J.lHip, J.lKnee, 0.38), [0.076, 0.17, 0.078]), k);
  d = sminG(d, nCap(x, y, z, J.lKnee, J.lAnk, 0.053, 0.034), 0.02);
  d = sminG(d, nEll(x, y, z, [0.17, 0.37, 0.05], [0.054, 0.12, 0.056]), 0.03);
  d = sminG(d, nCap(x, y, z, [0.2, 0.085, -0.07], [0.215, 0.026, 0.11], 0.042, 0.03), 0.03);
  }
  if ((b = nBox(x, y, z, -0.3, 0.3, 0.78, 1.57, -0.16, 0.2)) > 0.1) d = Math.min(d, b); else {
  // bassin, ventre, cage thoracique, pectoraux, épaules
  d = sminG(d, nEll(x, y, z, [0, 0.94, -0.03], [0.17, 0.13, 0.12]), 0.05);
  d = sminG(d, nEll(x, y, z, [0, 1.13, 0.012], [0.142, 0.16, 0.103]), 0.05);
  d = sminG(d, nEll(x, y, z, [0, 1.33, 0], [0.172, 0.2, 0.115]), 0.05);
  for (const s of [-1, 1]) {
    d = sminG(d, nEll(x, y, z, [s * 0.08, 1.4, 0.066], [0.088, 0.062, 0.05]), 0.03);
    d = sminG(d, nEll(x, y, z, [s * 0.205, 1.455, 0], [0.072, 0.082, 0.072]), 0.04);
    d = sminG(d, nEll(x, y, z, [s * 0.115, 1.12, 0.07], [0.04, 0.12, 0.03]), 0.03);   // obliques
  }
  d = sminG(d, nEll(x, y, z, [0, 1.48, -0.025], [0.17, 0.055, 0.085]), 0.04);   // trapèzes
  d = smaxG(d, -nEll(x, y, z, [0, 1.235, 0.125], [0.012, 0.07, 0.02]), 0.02);   // ligne blanche
  }
  if ((b = nBox(x, y, z, -0.45, 0.43, 1.03, 2.03, -0.11, 0.52)) > 0.1) d = Math.min(d, b); else {
  // bras droit levé (le trident), bras gauche tendu
  d = sminG(d, nCap(x, y, z, J.rSh, J.rElb, 0.055, 0.043), 0.03);
  d = sminG(d, nEll(x, y, z, nAdd(J.rSh, J.rElb, 0.5), [0.05, 0.09, 0.052]), 0.03);
  d = sminG(d, nCap(x, y, z, J.rElb, J.rWr, 0.044, 0.031), 0.02);
  d = sminG(d, nEll(x, y, z, [J.tx + 0.004, 1.945, J.tz], [0.043, 0.058, 0.047]), 0.02);   // le poing
  d = sminG(d, nCap(x, y, z, J.lSh, J.lElb, 0.054, 0.042), 0.03);
  d = sminG(d, nEll(x, y, z, nAdd(J.lSh, J.lElb, 0.5), [0.05, 0.088, 0.054]), 0.03);
  d = sminG(d, nCap(x, y, z, J.lElb, J.lWr, 0.043, 0.03), 0.02);
  { // la main gauche, paume vers le bas, doigts serrés un peu écartés du pouce
    const hx = x - 0.34, hy = y - 1.145, hz = z - 0.385;
    d = sminG(d, sdEll(hx, hy, hz, 0.046, 0.021, 0.055), 0.02);
    d = sminG(d, nCap(x, y, z, [0.34, 1.142, 0.41], [0.352, 1.1, 0.49], 0.03, 0.019), 0.012);
    d = sminG(d, nCap(x, y, z, [0.31, 1.15, 0.37], [0.3, 1.13, 0.43], 0.016, 0.012), 0.01);   // pouce
  }
  }
  if ((b = nBox(x, y, z, -0.13, 0.13, 1.45, 1.9, -0.13, 0.17)) > 0.1) d = Math.min(d, b); else {
  // cou, tête, barbe, cheveux, couronne
  d = sminG(d, nCap(x, y, z, [0, 1.49, -0.012], [0.003, 1.605, 0.012], 0.062, 0.055), 0.03);
  { const H = J.head, hx = x - H[0], hy = y - H[1], hz = z - H[2];
    let h = sdEll(hx, hy - 0.015, hz + 0.01, 0.083, 0.104, 0.098);                                       // crâne
    h = sminG(h, sdEll(hx, hy + 0.06, hz - 0.055, 0.074, 0.088, 0.062) - 0.006 * Math.sin(Math.atan2(hx, hz - 0.05) * 14 + hy * 40), 0.025);   // barbe en mèches
    h = sminG(h, sdEll(hx, hy + 0.012, hz - 0.074, 0.06, 0.02, 0.03), 0.012);                            // moustache
    h = sminG(h, nCap(hx, hy, hz, [0, 0.012, 0.087], [0, -0.03, 0.104], 0.012, 0.019), 0.01);           // nez
    h = sminG(h, sdEll(hx, hy - 0.033, hz - 0.074, 0.07, 0.018, 0.03), 0.015);                           // arcades
    for (const s of [-1, 1]) h = smaxG(h, -sdEll(hx - s * 0.033, hy - 0.007, hz - 0.093, 0.019, 0.013, 0.014), 0.008);   // orbites
    const hair = sdEll(hx, hy - 0.035, hz + 0.022, 0.094, 0.1, 0.1) - 0.007 * Math.sin(Math.atan2(hx, hz) * 11 + hy * 30);
    h = sminG(h, Math.max(hair, -(hz - 0.045) - 0.0), 0.02);                                              // chevelure (pas sur le visage)
    // couronne : un bandeau et sept pointes sur le devant
    const cy = hy - 0.09, rr = Math.hypot(hx, hz + 0.01);
    let cr = Math.max(Math.abs(rr - 0.096) - 0.011, Math.abs(cy) - 0.022);
    for (let i = 0; i < 7; i++) { const a = (i - 3) * 0.48, ax = Math.sin(a), az = Math.cos(a) - 0.1; cr = Math.min(cr, nCap(hx, cy, hz, [ax * 0.096, 0.01, az * 0.096], [ax * 0.104, 0.085, az * 0.104], 0.017, 0.004)); }
    h = Math.min(h, cr);
    d = sminG(d, h, 0.02);
  }
  }
  if ((b = nBox(x, y, z, -0.25, 0.32, 0.38, 1.56, -0.2, 0.2)) > 0.1) d = Math.min(d, b); else {
  // le drapé : noué sur les hanches, un pan qui tombe le long de la cuisse gauche, une écharpe en travers du dos
  { const a = Math.atan2(x, z), fold = 0.011 * Math.sin(a * 11 + y * 18);
    let c = sdEll(x, y - 0.9, z + 0.005, 0.192, 0.13, 0.152) + fold;
    c = smaxG(c, Math.abs(y - 0.91) - 0.085 - 0.02 * Math.sin(a * 2 + 1), 0.02);
    c = sminG(c, nCap(x, y, z, [0.17, 0.93, 0.03], [0.205, 0.44, 0.0], 0.055, 0.1) + 0.012 * Math.sin(Math.atan2(x - 0.19, z) * 7) + 0.006 * Math.sin(y * 40), 0.04);
    c = sminG(c, sdEll(x - 0.135, y - 0.93, z - 0.1, 0.05, 0.05, 0.04) - 0.006, 0.02);   // le nœud
    c = sminG(c, nCap(x, y, z, [0.17, 1.47, -0.07], [-0.13, 1.0, -0.12], 0.04, 0.05) + 0.006 * Math.sin(y * 50 + x * 30), 0.04);
    d = sminG(d, c, 0.015);
  }
  }
  if ((b = nBox(x, y, z, -0.37, -0.09, -0.01, 0.6, -0.29, 0.22)) > 0.1) d = Math.min(d, b); else {
  // le dauphin, tête en bas contre la jambe droite (il porte la statue)
  { const P = [[-0.245, 0.03, 0.17], [-0.255, 0.12, 0.13], [-0.265, 0.29, 0.03], [-0.245, 0.44, -0.08], [-0.215, 0.53, -0.18]], Rr = [0.02, 0.058, 0.082, 0.068, 0.032];
    let f = sdTube(x, y, z, P, Rr);
    f = sminG(f, sdEll(x + 0.21, y - 0.565, z + 0.215, 0.1, 0.022, 0.05), 0.02);              // nageoire caudale
    f = sminG(f, nCap(x, y, z, [-0.265, 0.3, -0.04], [-0.27, 0.27, -0.13], 0.025, 0.006), 0.02);   // dorsale
    f = sminG(f, nCap(x, y, z, [-0.28, 0.17, 0.12], [-0.33, 0.15, 0.08], 0.018, 0.005), 0.015);    // pectorale
    d = sminG(d, f, 0.03);
  }
  }
  if ((b = nBox(x, y, z, -0.56, -0.18, 0, 2.5, -0.06, 0.15)) > 0.1) d = Math.min(d, b); else {
  // le trident : hampe dans le poing, fer à trois dents barbelées
  { const tx = x - J.tx, tz = z - J.tz;
    let t = nCap(tx, y, tz, [0, 0.015, 0], [0, 2.2, 0], 0.033, 0.03);
    t = Math.min(t, sdEll(tx, y - 2.18, tz, 0.048, 0.05, 0.048));                                // virole
    t = Math.min(t, nCap(tx, y, tz, [-0.12, 2.22, 0], [0.12, 2.22, 0], 0.03, 0.03));            // traverse
    t = Math.min(t, nCap(tx, y, tz, [0, 2.2, 0], [0, 2.47, 0], 0.033, 0.016));                  // dent du milieu
    for (const s of [-1, 1]) {
      t = Math.min(t, nCap(tx, y, tz, [s * 0.12, 2.22, 0], [s * 0.13, 2.33, 0], 0.03, 0.026));
      t = Math.min(t, nCap(tx, y, tz, [s * 0.13, 2.33, 0], [s * 0.11, 2.42, 0], 0.026, 0.016));
      t = Math.min(t, nCap(tx, y, tz, [s * 0.112, 2.405, 0], [s * 0.15, 2.37, 0], 0.017, 0.012));   // barbillon
      t = Math.min(t, nCap(tx, y, tz, [s * 0.012, 2.44, 0], [s * 0.045, 2.405, 0], 0.016, 0.011));
    }
    d = Math.min(d, t);
  }
  }
  return d;
}
// le volume (repère local de grotVol : ly = hauteur au-dessus du sol au centre, en m)
const NEP_DEF = { id: 'neptune', name: 'la statue de Neptune', x: NEPT.x, z: NEPT.z, ry: Math.atan2(NEPT.x, -NEPT.z),   // visage (+z local) tourné vers l'île
  place: V => ({ id: V.id, name: V.name, x: V.x - V.s * 24, z: V.z + V.c * 24, y: V.y0 + 12, look: { x: V.x, z: V.z } }),   // arrivée : face à lui, à hauteur du torse
  min: [-7.2, -1.6, -5.8], max: [6.6, NEP_FOOT + 25.4, 6.6], st: 0.24, open: 1,
  pal: { a: '#ddd6c6', b: '#aaa395', alg: '#55703a', dark: '#3a4846' },
  sdf(x, y, z) {
    // le socle : un bloc de marbre taillé, arêtes émoussées, un angle cassé, posé sur un tas de roches
    let s = y - 4.2;   // (loin au-dessus : borne basse, on s'épargne le bruit)
    if (s < 1) {
      s = sdRB(x, y - 0.75, z, 5.1, 1.8, 4.3, 0.55) + n3(x * 0.4, y * 0.4, z * 0.4) * 0.18;
      s = smaxG(s, -sdEll(x - 5.3, y - 2.4, z - 4.5, 2.2, 1.5, 2.0), 0.4);
      s = sminG(s, sdEll(x, y + 0.4, z, 7.2, 1.6, 6.2) + limeD(x, y, z, 0.8), 0.8);               // les roches dessous
    }
    // la statue, un peu penchée (le sol a bougé), et usée par la mer
    const tl = 0.045, c = Math.cos(tl), sn = Math.sin(tl), hy = (y - NEP_FOOT) / NEP_S, hx0 = x / NEP_S, hz = z / NEP_S;
    const hx = hx0 * c + hy * sn, hyy = -hx0 * sn + hy * c;
    let d = neptuneHuman(hx, hyy, hz) * NEP_S;
    if (d < 1.2) d += n3(x * 0.9, y * 0.9, z * 0.9) * 0.06 + n3(x * 0.3 + 5, y * 0.3, z * 0.3) * 0.05;
    return Math.min(s, d);
  } };
function buildNeptune() {
  const NV = addGrot(NEP_DEF); NEP.V = NV; NEP.built = true;
  NEP_AVOID.y0 = NV.y0; NEP_AVOID.yb = NV.y0 + 2.7; NEP_AVOID.yh = NV.y0 + NEP_FOOT + 18.6;
  // la vie posée dessus : on échantillonne la surface maillée (sommets dont la normale monte)
  const mesh = scene.children[scene.children.length - 1]; mesh.updateMatrixWorld(true);
  const p = mesh.geometry.attributes.position, n = mesh.geometry.attributes.normal, idx = mesh.geometry.index, used = new Set();
  const r = mulberry32(4411), RR = (a, b) => a + r() * (b - a), v = V(), nv = V(), nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const tufts = [], stars = [];
  for (let t = 0; t < idx.count; t += 3) {
    const q = idx.getX(t); if (used.has(q)) continue; used.add(q);
    nv.set(n.getX(q), n.getY(q), n.getZ(q)).applyMatrix3(nm).normalize();
    v.set(p.getX(q), p.getY(q), p.getZ(q)).applyMatrix4(mesh.matrixWorld);
    const above = v.y - terrainH(v.x, v.z); if (above < 0.4) continue;
    const up = nv.y, k = r();
    const tilt = { rx: Math.atan2(nv.z, nv.y) * 0.8, rz: -Math.atan2(nv.x, nv.y) * 0.8 };
    if (up > 0.45 && k < 0.32) tufts.push({ x: v.x, y: v.y - 0.05, z: v.z, s: RR(0.7, 1.2), ry: RR(0, TAU), ...tilt, c: tone('#ffffff', 0.15) });   // même taille que sur les rochers
    else if (up < -0.2 && k < 0.012 && above > 2) life(r() < 0.5 ? 'fan' : 'coral', v.x + nv.x * 0.05, v.y, v.z + nv.z * 0.05, RR(0.7, 1.3), RR(0, TAU), Math.PI);   // sous les bras, le menton : coralligène
    else if (up > 0.6 && k > 0.996) stars.push({ x: v.x, y: v.y + 0.02, z: v.z, s: RR(1.2, 2), ry: RR(0, TAU), ...tilt, c: tone('#ffffff', 0.1) });
  }
  scatter(makeKelp(7, 0.25, 0.6, 0.06, '#4a4a1e', '#a49440'), LM.algae, tufts);   // les cystoseires des rochers (06-vegetation)
  scatter(makeStarfish(), LM.coral, stars);
  // le socle et le sable autour : éponges, gorgones, quelques blocs tombés (un bout de la couronne, un doigt)
  for (let i = 0; i < 40; i++) {
    const a = RR(0, TAU), d = RR(5.5, 8.5), x = NV.x + Math.cos(a) * d, z = NV.z + Math.sin(a) * d, g = terrainH(x, z), kk = r();
    life(kk < 0.35 ? 'fan' : kk < 0.7 ? 'tube' : kk < 0.9 ? 'branch' : 'coral', x, g + RR(0, 1.6), z, RR(0.9, 1.7), a + Math.PI / 2 + RR(-0.4, 0.4));
  }
  for (let i = 0; i < 9; i++) {
    const a = RR(0, TAU), d = RR(9, 20), x = NV.x + Math.cos(a) * d, z = NV.z + Math.sin(a) * d;
    put(blockG(RR(0.6, 1.4), RR(0.4, 0.8), RR(0.6, 1.2), 0.08, i), mat4(x, terrainH(x, z) + 0.2, z, RR(-0.4, 0.4), RR(0, TAU), RR(-0.4, 0.4)), '#cfc8b6');
    addSph({ x, y: terrainH(x, z) + 0.4, z, r: 0.8 });
  }
  console.log(`Neptune : ${p.count} sommets, ${tufts.length} touffes de cystoseires`);
}
// découverte : un message la première fois qu'on arrive près de lui en plongée
function neptCheck() {
  if (NEP.found || !NEP.built || !P.dive) return;
  if (Math.hypot(P.x - NEPT.x, P.z - NEPT.z) < 26) {
    NEP.found = true; audio.secret && audio.secret();
    const first = !lsGet('escale.neptune', false); lsSet('escale.neptune', true);
    toast(first ? 'Un colosse… Neptune, couronné, le trident levé. Les algues l’ont habillé.' : 'Neptune et son trident.', 7);
  }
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
  if (tropChunk(ci, cj)) return buildTropLand(ci, cj);   // l'île Émeraude a son propre décor (06b)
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

// ──── 06b-tropiques.js
// ════════════════════════════════════════════════════════════════════
//  L'île Émeraude (relief : 01c) : décor, eaux vives, campement, nuages et microclimat.
//  • À terre (tronçons ≤ 4, comme le reste du décor) : cocoteraie et pandanus sur la plaine et les motus,
//    buissons de bord de plage, forêt de grands arbres, fougères arborescentes et bananiers dans la vallée,
//    hibiscus et tiaré ; blocs de basalte. Tirage propre à l'île : il ne dépend pas de la graine.
//  • Sous l'eau (tronçons ≤ 2 autour de la caméra, gérés ici) : récif vivant (tables, branchus, doigts,
//    porites, coraux mous), anémones et bénitiers dans le lagon, grandes gorgones et fouets sur le tombant.
//  • Rivière : ruban d'eau courante qui suit le lit creusé dans le relief ; cascade = nappe qui quitte le rebord
//    en parabole, embruns et écume au pied, dans le bassin d'eau douce (un lac : on y nage, on y plonge).
//  • Un vieux campement de naufragé sous les cocotiers, près de l'embouchure.
//  • Microclimat : près de l'île l'eau s'éclaircit et bleuit (wfTropK), l'air est plus clair et plus doré,
//    l'eau et l'air plus chauds ; des nuages restent accrochés aux pitons (on les voit de loin : un repère).
// ════════════════════════════════════════════════════════════════════
const TROPA = { k: 0, near: false, built: false, fallD: 1e9, rivD: 1e9, campSeen: false, anems: [], falls: null };
const tropChunk = (ci, cj) => Math.hypot(ci * CHK + 32 - TROP.x, cj * CHK + 32 - TROP.z) < TROP.reach - 40;
const tropRng = (ci, cj, k) => mulberry32(((ci * 73856093) ^ (cj * 19349663) ^ (k * 83492791) ^ 0x5eed) >>> 0);
const T_BASALT = ['#5a5550', '#4a4642', '#6a645c'];

// ── décor à terre (appelé par buildDeco pour les tronçons de l'île)
function buildTropLand(ci, cj) {
  const x0 = ci * CHK, z0 = cj * CHK, g = new THREE.Group(), r = tropRng(ci, cj, 1), first = !DECO_COLL.has(ckey(ci, cj)); DECO_COLL.add(ckey(ci, cj));
  const M = getTropModels(), B = getBio(), L = {}, add = (k, o) => (L[k] = L[k] || []).push(o);
  const one = (x, y, z, s, extra) => ({ x, y, z, s, ry: r() * TAU, c: tone('#ffffff', 0.08), i: Math.floor(r() * 6), ...extra });
  const coll = (x, z, rr) => { if (first) addColl(x, z, rr); };
  const campD = (x, z) => Math.hypot(x - T_CAMP.x, z - T_CAMP.z);
  const TK = 0.5;   // part des arbres gardés (palmiers, pandanus, forêt, fougères arborescentes, bananiers)
  for (let n = 0; n < 1500; n++) {
    const x = x0 + r() * CHK, z = z0 + r() * CHK, p = procSample(x, z, _ps), h = p.h;
    if (h < 0.3 || p.bt < 0.5) continue;
    const motu = _bo.motu, [u, w] = tLoc(x, z), rv = tRiver(u, w), q = r();
    if (tCaveNear(u, w) && tCavePD(u, w) < 2.4) continue;   // dessus et intérieur de la grotte de la cascade
    if (rv && rv.d < rv.rw + 1.2) { if (q < 0.04) add('rock', one(x, h - 0.15, z, 0.25 + r() * 0.5, { sy: 0.6, c: C(pick(T_BASALT)) })); continue; }   // lit de la rivière : galets
    if (p.lake > 0.15 || openLakeAt(x, z, 1.6)) { if (q < 0.2) add('gfern', one(x, h - 0.05, z, 0.8 + r() * 0.5)); continue; }      // bord du bassin
    if (campD(x, z) < 8.5) continue;
    const nn = normalAt(x, z, 1), slope = 1 - nn.y, riv = rv ? rv.d : 99;
    if (slope > 0.78) continue;
    const coast = h < 3.6 || motu > 0.2;
    if (coast) {
      if (h < 1.3 && slope < 0.2) {   // haut de plage : buissons, bois flotté, cocos
        if (q < 0.05) add('scaevola', one(x, h - 0.1, z, 0.7 + r() * 0.5));
        else if (q < 0.058 && h < 0.9) add('drift', one(x, h, z, 0.8 + r() * 0.4, { ry: r() * TAU }));
        else if (q < 0.09) add('grass', one(x, h - 0.05, z, 0.6 + r() * 0.4, { c: _c.set('#9ab858').lerp(C('#c8c080'), r()).clone() }));
        if (q > 0.97) add('rock', one(x, h - 0.3, z, 0.4 + r() * 1.2, { sy: 0.7, c: C(pick(T_BASALT)) }));
        continue;
      }
      if (q < 0.085) { if (r() < TK) {   // cocotiers, avec leurs noix au pied
        add('palm', one(x, h - 0.1, z, 0.85 + r() * 0.35)); coll(x, z, 0.35);
        for (let k = Math.floor(r() * 4); k > 0; k--) { const a = r() * TAU, d = 0.5 + r() * 2.2, cx = x + Math.cos(a) * d, cz = z + Math.sin(a) * d; add('coco', one(cx, procH(cx, cz) + 0.08, cz, 0.9 + r() * 0.3, { rx: r() * 3, c: C(r() < 0.3 ? '#7a8a38' : '#6a4a2a').multiplyScalar(0.9 + r() * 0.2) })); }
      } }
      else if (q < 0.11) { if (r() < TK) add('pandanus', one(x, h - 0.1, z, 0.85 + r() * 0.3)), coll(x, z, 0.6); }
      else if (q < 0.15) add('scaevola', one(x, h - 0.1, z, 0.8 + r() * 0.5));
      else if (q < 0.17) add('tiare', one(x, h - 0.1, z, 0.8 + r() * 0.4));
      else if (q < 0.2 && !motu) add('hibiscus', one(x, h - 0.1, z, 0.8 + r() * 0.4));
      else if (q < 0.42) add('grass', one(x, h - 0.05, z, 0.7 + r() * 0.5, { c: _c.set('#8ab048').lerp(C('#5e8a34'), r()).clone() }));
      continue;
    }
    // ── forêt : la vallée (bananiers, fougères), les pentes, les crêtes (forêt de nuages)
    const valley = smooth(30, 8, riv), ridge = smooth(70, 100, h);
    if (slope < 0.55 && q < 0.024 * (1 - ridge * 0.7)) { if (r() < TK) add('jungle', one(x, h - 0.25, z, 0.75 + r() * 0.45)), coll(x, z, 0.8); }
    else if (q < 0.05 + 0.03 * ridge) { if (r() < TK) add('treefern', one(x, h - 0.1, z, 0.8 + r() * 0.5)); }
    else if (q < 0.05 + 0.03 * ridge + 0.05 * valley && slope < 0.5) { if (r() < TK) add('banana', one(x, h - 0.1, z, 0.8 + r() * 0.35)); }
    else if (q < 0.1 + 0.05 * valley && h < 30 && slope < 0.5 && r() < 0.15) add(r() < 0.6 ? 'hibiscus' : 'tiare', one(x, h - 0.1, z, 0.8 + r() * 0.4));
    else if (q < 0.17) add('tbush', one(x, h - 0.15, z, 0.8 + r() * 0.7));
    else if (q < 0.34) add('gfern', one(x, h - 0.05, z, 0.8 + r() * 0.6, { c: tone('#ffffff', 0.15) }));
    else if (q < 0.37 && slope < 0.4) add('rock', one(x, h - 0.4, z, 0.5 + r() * 1.6, { sy: 0.7, c: C(pick(T_BASALT)) }));
  }
  // instances : deux variantes au plus par espèce et par tronçon (moins d'appels de dessin)
  const vsel = (k, arr) => { const out = {}; for (const o of L[k] || []) { const v = (o.i + ci + cj) % Math.min(2, arr.length); (out[v] = out[v] || []).push(o); } return out; };
  const trees = (k, arr) => { const byV = vsel(k, arr); for (const v in byV) { const t = arr[(+v + ci * 7 + cj) % arr.length]; if (t.trunk) decoInst(g, t.trunk, LM.bark, byV[v], { shadow: true }); decoInst(g, t.leaves, t.leafMat || LM.leaves, byV[v], { shadow: true, depth: t.leafDepth || LDM.leaves }); } };
  trees('palm', B.palm); trees('jungle', B.jungle); trees('treefern', B.treefern); trees('pandanus', M.pandanus); trees('banana', M.banana);
  if (L.tbush) { decoInst(g, B.tbush[0], LM.bush, L.tbush.filter(o => o.i % 2), { shadow: true, depth: LDM.bush }); decoInst(g, B.tbush[1], LM.bush, L.tbush.filter(o => !(o.i % 2)), { shadow: true, depth: LDM.bush }); }
  if (L.scaevola) decoInst(g, M.scaevola, LM.bush, L.scaevola, { shadow: true, depth: LDM.bush });
  for (const k of ['hibiscus', 'tiare']) if (L[k]) { decoInst(g, M[k].leaves, LM.bush, L[k], { shadow: true, depth: LDM.bush }); decoInst(g, M[k].flowers, LM.flower, L[k]); }
  if (L.grass) decoInst(g, DECO.grass, LM.grass, L.grass);
  if (L.gfern) decoInst(g, B.fern, LM.fern, L.gfern);
  if (L.coco) decoInst(g, M.coconut, LM.coral, L.coco, { shadow: true });
  if (L.drift) decoInst(g, M.drift[(ci + cj) & 1], LM.bark, L.drift, { shadow: true });
  if (L.rock) for (let i = 0; i < 4; i++) decoInst(g, ROCKG.land[i], LM.stone, L.rock.filter(o => o.i % 4 === i), { shadow: true });
  scene.add(g); return g;
}

// ── décor sous l'eau : tronçons proches de la caméra seulement (le récif est dense)
const TUW = new Map(), TUW_SPH = new Set();
function buildTropUW(ci, cj) {
  const x0 = ci * CHK, z0 = cj * CHK, g = new THREE.Group(), r = tropRng(ci, cj, 2), M = getTropModels(), L = {}, add = (k, o) => (L[k] = L[k] || []).push(o);
  const cp = () => C(CORAL_REEF[Math.floor(r() * CORAL_REEF.length)]).multiplyScalar(0.85 + r() * 0.3);
  const one = (x, y, z, s, extra) => ({ x, y, z, s, ry: r() * TAU, c: cp(), i: Math.floor(r() * 4), ...extra });
  const anems = [], sph = !TUW_SPH.has(ckey(ci, cj)); TUW_SPH.add(ckey(ci, cj));
  for (let n = 0; n < 1400; n++) {
    const x = x0 + r() * CHK, z = z0 + r() * CHK, p = procSample(x, z, _ps), h = p.h;
    if (h > -0.35 || p.bt < 0.5 || openLakeAt(x, z)) continue;
    const dep = -h, q = r(), e = _bo.e;
    if (p.rock > 0.3) {
      if (dep < 3.5) {   // platier et sommets des patates : coraux branchus et tables, au ras de l'eau
        if (q < 0.05) add('table', one(x, h - 0.1, z, 0.7 + r() * 0.8));
        else if (q < 0.1) add('branch', one(x, h - 0.05, z, 2.2 + r() * 1.4));
        else if (q < 0.135) add('finger', one(x, h - 0.05, z, 0.8 + r() * 0.6));
        else if (q < 0.16) add('brain', one(x, h - 0.1, z, 0.7 + r() * 0.8));
        else if (q < 0.18) add('soft', one(x, h - 0.05, z, 0.7 + r() * 0.5));
        else if (q < 0.19 && e < 0) { const o = one(x, h - 0.02, z, 0.8 + r() * 0.5, { c: C(pick(ANEM_COL)) }); add('anemone', o); anems.push(o); }
        else if (q < 0.196 && e < 0) add('clam', one(x, h - 0.05, z, 0.8 + r() * 0.6, { c: tone('#ffffff', 0.1) }));
      } else if (dep < 14 || e < 12) {
        if (q < 0.035) add('porites', one(x, h - 0.25, z, 1.0 + r() * 1.6, { c: C(pick(['#b8a898', '#a89cb8', '#c8b088', '#98a8a0'])).multiplyScalar(0.9 + r() * 0.2) }));
        else if (q < 0.065) add('table', one(x, h - 0.1, z, 0.9 + r() * 0.9));
        else if (q < 0.085) add('brain', one(x, h - 0.1, z, 0.8 + r() * 0.9));
        else if (q < 0.105) add('soft', one(x, h - 0.05, z, 0.8 + r() * 0.6));
        else if (q < 0.12) add('branch', one(x, h - 0.05, z, 2 + r() * 1.5));
        else if (q < 0.127 && e < 0) { const o = one(x, h - 0.02, z, 0.8 + r() * 0.6, { c: C(pick(ANEM_COL)) }); add('anemone', o); anems.push(o); }
        else if (q < 0.132 && e < 0) add('clam', one(x, h - 0.05, z, 0.9 + r() * 0.7, { c: tone('#ffffff', 0.1) }));
        else if (q < 0.142) add('fan', one(x, h - 0.1, z, 1.6 + r() * 1.2, { c: C(pick(['#c8503a', '#d88a3a', '#9a4ab0'])) }));
      } else {   // le tombant : grandes gorgones face au large, fouets, éponges, coraux mous
        const nn = normalAt(x, z, 1.5), face = Math.atan2(nn.x, nn.z);
        if (q < 0.05) add('fan', one(x, h - 0.1, z, 2.4 + r() * 2.2, { ry: face + Math.PI / 2 + (r() - 0.5) * 0.5, c: C(pick(['#c8503a', '#d88a3a', '#9a4ab0', '#e0b040'])) }));
        else if (q < 0.08) add('whip', one(x, h - 0.05, z, 1.2 + r() * 1.2, { c: C(pick(['#e0c050', '#d05a3a', '#e8e0c8'])) }));
        else if (q < 0.1) add('sponge', one(x, h - 0.05, z, 1.4 + r() * 1.4, { c: C(pick(['#c86a3a', '#8a6ac0', '#d8a040'])) }));
        else if (q < 0.115) add('soft', one(x, h - 0.05, z, 0.8 + r() * 0.8));
        else if (q < 0.125) add('table', one(x, h - 0.05, z, 0.6 + r() * 0.6));
      }
    } else {   // sable du lagon : quelques têtes isolées, bénitiers, débris de corail mort
      if (q < 0.006) add('porites', one(x, h - 0.3, z, 0.6 + r() * 1.1, { c: C(pick(['#b8a898', '#a89cb8', '#c8b088'])) }));
      else if (q < 0.009 && dep < 9) add('clam', one(x, h - 0.05, z, 0.8 + r() * 0.6, { c: tone('#ffffff', 0.1) }));
      else if (q < 0.012) add('soft', one(x, h - 0.05, z, 0.6 + r() * 0.5));
      else if (q < 0.0135 && dep < 8) { const o = one(x, h - 0.02, z, 0.8 + r() * 0.4, { c: C(pick(ANEM_COL)) }); add('anemone', o); anems.push(o); }
      else if (q < 0.03 && p.rock > 0.08) add('rubble', one(x, h - 0.1, z, 0.25 + r() * 0.45, { sy: 0.5, c: C('#e8e2d4').multiplyScalar(0.85 + r() * 0.2) }));
    }
  }
  for (const k of ['table', 'porites']) if (L[k]) M[k].forEach((geo, v) => decoInst(g, geo, LM.coral, L[k].filter(o => o.i % M[k].length === v)));
  for (const k of ['brain', 'branch', 'finger', 'soft', 'sponge', 'whip']) if (L[k]) decoInst(g, M[k], LM.coral, L[k]);
  if (L.fan) decoInst(g, M.fan, LM.gorg, L.fan);
  if (L.anemone) decoInst(g, M.anemone, LM.anem, L.anemone);
  if (L.clam) decoInst(g, M.clam, LM.clam, L.clam);
  if (L.rubble) decoInst(g, ROCKG.sea[0], LM.stone, L.rubble);
  if (sph) for (const o of L.porites || []) if (o.s > 1.3) addSph({ x: o.x, y: o.y + o.s * 0.35, z: o.z, r: o.s * 0.6 });
  g.userData.anems = anems;
  scene.add(g); return g;
}
function updateTropUW(cx, cz) {
  const ci0 = Math.floor(cx / CHK), cj0 = Math.floor(cz / CHK);
  for (const [k, c] of TUW) if (!TROPA.near || Math.max(Math.abs(c.ci - ci0), Math.abs(c.cj - cj0)) > 3) { disposeDeco(c.g); TUW.delete(k); TROPA.anemDirty = true; }
  if (!TROPA.near) return;
  for (let d = 0; d <= 2; d++) for (let cj = cj0 - d; cj <= cj0 + d; cj++) for (let ci = ci0 - d; ci <= ci0 + d; ci++) {
    if (Math.max(Math.abs(ci - ci0), Math.abs(cj - cj0)) !== d) continue;
    const k = ckey(ci, cj); if (TUW.has(k) || !tropChunk(ci, cj)) continue;
    TUW.set(k, { ci, cj, g: buildTropUW(ci, cj) }); TROPA.anemDirty = true; return;   // un tronçon par image
  }
}

// ════════════════════════════════════════════════════════════════════
//  Eaux vives : rivière, ruisseau du haut, cascade, écume et embruns
// ════════════════════════════════════════════════════════════════════
const streamU = { uSkyC: { value: new THREE.Color() }, uSunC: { value: new THREE.Color() }, uSunD: { value: new THREE.Vector3(0, 1, 0) }, uRefl: { value: new THREE.Color() }, uFall: { value: new THREE.Vector2() }, uFlow: { value: new THREE.Vector2(1, 0) }, uSump: { value: 1 } };
const streamMat = new THREE.ShaderMaterial({
  uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...U, ...streamU },
  vertexShader: /* glsl */`
    attribute vec4 aW;   // x : travers (-1..1), y : abscisse le long du courant (m), z : pente (0..1), w : écume en plus
    attribute float aKind;   // 0 : rivière, 1 : nappe de la cascade, 2 : écume du bassin (radiale), 3 : bassin (aW.z profondeur, aW.w rive), 4 : lac de la grotte (aW.y distance au siphon)
    varying vec4 vW; varying float vK; varying vec3 vWP;
    #include <fog_pars_vertex>
    void main() {
      vW = aW; vK = aKind; vec3 transformed = position; vec4 wp = modelMatrix * vec4(transformed, 1.); vWP = wp.xyz;
      vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 uSkyC, uSunC, uSunD, uRefl; uniform vec2 uFall, uFlow; uniform float uSump;
    varying vec4 vW; varying float vK; varying vec3 vWP;
    #include <fog_pars_fragment>
    float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vn2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
    void main() {
      float st = vW.z, ax = abs(vW.x), t = wfTime;
      vec3 col; float a;
      if (vK > 3.5) {   // lac de la grotte : eau noire et immobile, lueur bleue au-dessus du siphon (le jour du bassin, par en dessous)
        vec2 q = vWP.xz * 0.5 + vec2(t * 0.03, -t * 0.02);
        float n = vn2(q) * 0.6 + vn2(q * 2.7 + 4.) * 0.4, g = exp(-vW.y * vW.y / 22.) * uSump;
        col = mix(vec3(0.004, 0.01, 0.012) + n * 0.01, vec3(0.06, 0.42, 0.5), g * (0.75 + 0.25 * n));
        a = mix(0.93, 0.55, g * smoothstep(0.5, 3., vW.z));
      } else if (vK > 1.5 && vK < 2.5) {   // écume au pied de la chute : anneaux qui s'éloignent
        float r = vW.y; vec2 q = vec2(atan(vW.x, vW.z) * 4., r * 1.6 - t * 1.4);
        float n = vn2(q * vec2(1., 1.)) * 0.6 + vn2(q * 2.7 + 3.) * 0.4;
        float foam = smoothstep(0.35, 0.7, n) * smoothstep(1., 0.25, r / 4.2) + smoothstep(1.3, 0., r) * 0.8;
        col = vec3(0.9, 0.95, 0.96); a = clamp(foam, 0., 0.92);
      } else if (vK > 0.5 && vK < 1.5) {   // nappe : filets blancs qui tombent vite, plus déchirée sur les bords et vers le bas
        vec2 q = vec2(vW.x * 7., vW.y * 0.9 - t * 7.5);
        float n = vn2(q) * 0.5 + vn2(q * vec2(2.1, 1.3) + 5.) * 0.3 + vn2(q * vec2(4.5, 2.2) - 3.) * 0.2;
        float f = vW.w;   // 0 en haut, 1 en bas
        col = mix(vec3(0.62, 0.74, 0.74), vec3(0.95, 0.97, 0.98), smoothstep(0.25, 0.65, n) * (0.55 + 0.45 * f));
        a = smoothstep(1., 0.55 + 0.25 * f, ax + (n - 0.5) * 0.5) * mix(0.82, 0.62, f) * (0.65 + 0.5 * n);
      } else {   // rivière, ruisseau (0) et bassin (3) : une seule et même eau ; stries dans le sens du courant
        vec2 q; float depth, edge, sv = st, fx = 0.;
        if (vK > 2.5) {   // bassin : eau calme qui dérive doucement vers l'aval (pas d'anneaux : moiré)
          vec2 rel = vWP.xz - uFall; float r = length(rel);
          vec2 fl = vec2(dot(vWP.xz, uFlow), dot(vWP.xz, vec2(-uFlow.y, uFlow.x)));
          sv = 0.3 * smoothstep(5., 2., r);
          q = vec2(fl.y * 0.8, (fl.x - t * 0.35) * 0.5) + vec2(vn2(vWP.xz * 0.15 + t * 0.03) * 2.);
          depth = vW.z; edge = smoothstep(1.04, 0.93, vW.w);
        } else {
          float v = vW.y - t * mix(1.2, 3.6, st);
          q = vec2(vW.x * 2.2, v * mix(1.1, 0.6, st));
          depth = 0.75 * (1. - ax * ax); edge = smoothstep(0., 4., vW.y); fx = vW.w;   // le courant naît en douceur dans le bassin
        }
        float n = vn2(q * vec2(1., 1.6)) * 0.55 + vn2(q * vec2(2.3, 3.9) + 5.) * 0.3 + vn2(q * vec2(5., 8.) - 3.) * 0.15;
        col = mix(vec3(0.03, 0.1, 0.09), vec3(0.12, 0.27, 0.24), n);
        float sh = smoothstep(2.2, 0.15, depth);   // peu profond : plus clair, plus transparent
        col = mix(col, vec3(0.15, 0.33, 0.29), sh * 0.55);
        float foam = clamp(sv * 1.4 + fx, 0., 1.) * smoothstep(0.34 - sv * 0.18, 0.62, n);
        if (vK < 2.5) foam = max(foam, smoothstep(0.8, 0.98, ax + (n - 0.5) * 0.35) * 0.45);
        col = mix(col, vec3(0.9, 0.94, 0.95), foam);
        a = mix(mix(0.84, 0.52, sh), 0.95, foam) * edge;
        if (vK < 2.5) a *= smoothstep(1.0, 0.8, ax + (n - 0.5) * 0.2);
      }
      vec3 irr = uSkyC + uSunC * max(uSunD.y, 0.) * 0.8;
      vec3 c = vK > 3.5 ? col : col * irr * 0.32;   // sous la montagne : ni ciel ni soleil
      c = mix(c, uRefl * 0.45, 0.14 * (1. - smoothstep(0.5, 0.9, dot(col, vec3(0.33)))));
      if (a < 0.02) discard;
      gl_FragColor = vec4(c, a);
      #include <fog_fragment>
    }`,
  fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
});
// ruban le long de la vallée, de u0 à u1 : surface S(u), demi-largeur rw(u)
function streamRibbon(pos, aw, ak, idx, u0, u1, S, rw) {
  const N = Math.ceil(u1 - u0), base0 = pos.length / 3; let L = 0, prev = null;
  for (let i = 0; i <= N; i++) {
    const u = u0 + (u1 - u0) * i / N, wc = tValleyW(u), hw = rw(u) + 0.35, s0 = S(u), st = smooth(0.03, 0.16, (S(u - 1.5) - S(u + 1.5)) / 3);
    const [cx, cz] = tW(u, wc); if (prev) L += Math.hypot(cx - prev[0], cz - prev[1]); prev = [cx, cz];
    for (const sd of [-1, 0, 1]) { const [x, z] = tW(u, wc + sd * hw); pos.push(x, s0 + 0.03 + (sd ? 0 : 0.02), z); aw.push(sd, L, st, 0); ak.push(0); }
    if (i) { const q = base0 + (i - 1) * 3; idx.push(q, q + 3, q + 1, q + 1, q + 3, q + 4, q + 1, q + 4, q + 2, q + 2, q + 4, q + 5); }
  }
}
function buildStreams() {
  const pos = [], aw = [], ak = [], idx = [];
  streamRibbon(pos, aw, ak, idx, -6, T_LIP - 0.3, u => tUpper(u) - 0.22, () => 1.15);
  streamRibbon(pos, aw, ak, idx, 59, 258, tRivS, u => lerp(1.7, 4.6, smooth(64, 250, u)));   // part de l'intérieur du bassin (fondu)
  // le bassin : la même eau, maillage polaire jusqu'à la rive (profondeur par sommet)
  { const Lk = TROP.lakes[0], Pp = lakePoly(Lk), n = Pp.length / 2, NR = 12, b = pos.length / 3;
    for (let j = 0; j <= NR; j++) { const t = j / NR; for (let k = 0; k < n; k++) { const x = Lk.x + (Pp[k * 2] - Lk.x) * t, z = Lk.z + (Pp[k * 2 + 1] - Lk.z) * t; pos.push(x, Lk.L + 0.02, z); aw.push(0, 0, Math.max(0, Lk.L - procH(x, z)), t * 1.04); ak.push(3); } }
    for (let j = 0; j < NR; j++) for (let k = 0; k < n; k++) { const a0 = b + j * n + k, a1 = b + j * n + (k + 1) % n; idx.push(a0, a0 + n, a1, a1, a0 + n, a1 + n); } }
  // la cascade : nappe en parabole (vitesse au rebord 2,2 m/s), qui s'élargit en tombant
  const wc = tValleyW(T_LIP), y0 = T_UP0 - 0.2, drop = y0 - T_POOL.L, T = Math.sqrt(2 * drop / 9.81), NV = 28, b0 = pos.length / 3;
  for (const [ofs, wk] of [[0, 1], [-0.35, 0.8]]) {   // deux nappes : de l'épaisseur
    const bb = pos.length / 3;
    for (let i = 0; i <= NV; i++) {
      const f = i / NV, s = f * T, u = T_LIP - 0.3 + 2.2 * s + ofs * f, y = y0 - 4.905 * s * s, hw = (1.1 + 1.1 * f) * wk;
      for (const sd of [-1, 0, 1]) { const [x, z] = tW(u, wc + sd * hw); pos.push(x, y, z); aw.push(sd, (y0 - y) * 1.0 + ofs * 7, 1, f); ak.push(1); }
      if (i) { const q = bb + (i - 1) * 3; idx.push(q, q + 3, q + 1, q + 1, q + 3, q + 4, q + 1, q + 4, q + 2, q + 2, q + 4, q + 5); }
    }
  }
  // écume au pied : disque sur le bassin
  const [fx, fz] = tW(T_LIP - 0.3 + 2.2 * T, wc), fy = T_POOL.L + 0.04, bF = pos.length / 3, NS = 28;
  pos.push(fx, fy, fz); aw.push(0, 0, 0, 0); ak.push(2);
  for (let i = 0; i <= NS; i++) { const a = i / NS * TAU, rr = 5; pos.push(fx + Math.cos(a) * rr, fy, fz + Math.sin(a) * rr); aw.push(Math.cos(a), rr, Math.sin(a), 0); ak.push(2); if (i) idx.push(bF, bF + i, bF + i + 1); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aW', new THREE.Float32BufferAttribute(aw, 4)); geo.setAttribute('aKind', new THREE.Float32BufferAttribute(ak, 1));
  geo.setIndex(idx); geo.computeBoundingSphere();
  const m = new THREE.Mesh(geo, streamMat); m.renderOrder = 2; m.frustumCulled = false; scene.add(m);
  TROPA.falls = { x: fx, y: fy, z: fz, top: tW(T_LIP, wc), y0 };
  streamU.uFall.value.set(fx, fz); streamU.uFlow.value.set(TROP.ux, TROP.uz);
  buildCascadeCave(); buildPoolStones();
  buildMist();
  // rochers moussus autour du pied de la chute et le long du ruisseau du haut
  const rk = [[], [], [], []];
  for (let i = 0; i < 26; i++) { const a = rnd() * TAU, d = R(4.5, 9), x = fx + Math.cos(a) * d, z = fz + Math.sin(a) * d, h = procH(x, z), s = R(0.5, 1.4), [cu, cw] = tLoc(x, z); if (tCavePD(cu, cw) > 2.4 && h > T_POOL.L - 1.2 && h < T_POOL.L + 3) rk[i % 4].push({ x, y: h - s * 0.3, z, s, sy: R(0.6, 0.9), ry: R(0, TAU), c: C(pick(T_BASALT)).multiplyScalar(0.8) }); }
  for (let u = -4; u < T_LIP; u += 2.2) for (const sd of [-1, 1]) { if (rnd() < 0.4) continue; const [x, z] = tW(u, tValleyW(u) + sd * R(1.4, 2.4)), s = R(0.3, 0.7); rk[RI(0, 3)].push({ x, y: procH(x, z) - s * 0.3, z, s, sy: R(0.5, 0.8), ry: R(0, TAU), c: C(pick(T_BASALT)) }); }
  const g = new THREE.Group(); rk.forEach((l, i) => decoInst(g, ROCKG.land[i], LM.stone, l, { shadow: true })); scene.add(g);
}
// embruns : particules qui naissent au pied de la chute, montent et dérivent
const MIST_N = 180;
let mist = null;
function buildMist() {
  const geo = new THREE.BufferGeometry(), p = new Float32Array(MIST_N * 3), s = new Float32Array(MIST_N * 2);
  for (let i = 0; i < MIST_N; i++) { s[i * 2] = rnd() * 6; s[i * 2 + 1] = rnd(); }
  geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('aS', new THREE.BufferAttribute(s, 2));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.wfTime, uO: { value: new THREE.Vector3() }, uCol: { value: new THREE.Color() }, uPx: { value: 1 } },
    transparent: true, depthWrite: false,
    vertexShader: /* glsl */`uniform float uTime, uPx; uniform vec3 uO; attribute vec2 aS; varying float vA;
      void main(){
        float life = 6., k = fract((uTime + aS.x) / life), a = aS.y * 6.2831;
        vec3 p = uO + vec3(cos(a) * (0.6 + k * 4.), k * 7. * (0.5 + aS.y), sin(a) * (0.6 + k * 4.)) + vec3(sin(uTime * 0.3 + aS.y * 9.), 0., cos(uTime * 0.25 + aS.x)) * k * 1.5;
        vA = sin(k * 3.14159) * 0.55;
        vec4 mv = viewMatrix * vec4(p, 1.); float d = max(1., -mv.z);
        gl_PointSize = clamp((3. + k * 7.) * 60. / d * uPx, 2., 140.);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`uniform vec3 uCol; varying float vA;
      void main(){ float r = length(gl_PointCoord - 0.5) * 2.; float a = exp(-r * r * 3.) * vA; if (a < 0.01) discard; gl_FragColor = vec4(uCol, a * 0.5); }`,
  });
  mist = new THREE.Points(geo, mat); mist.frustumCulled = false; scene.add(mist);
  mat.uniforms.uO.value.set(TROPA.falls.x, TROPA.falls.y, TROPA.falls.z);
}

// ════════════════════════════════════════════════════════════════════
//  Le vieux campement : un abri de bois et de palmes séchées, un foyer éteint, un banc de bois flotté,
//  une caisse, une corde tendue entre deux cocotiers, des encoches qui comptent les jours sur une planche.
// ════════════════════════════════════════════════════════════════════
function buildCamp() {
  const g = new THREE.Group(), cx = T_CAMP.x, cz = T_CAMP.z, cy = procH(cx, cz);
  const yaw = Math.atan2(TROP.ux, TROP.uz);   // l'abri ouvert vers la mer (vers +u)
  const P = (lx, lz) => [cx + Math.cos(-yaw) * lx - Math.sin(-yaw) * lz, cz + Math.sin(-yaw) * lx + Math.cos(-yaw) * lz];
  const wood = lam({ color: 0x8a7254 }, { vary: 0.2 }), parts = [], thatchGB = new GB();
  const pole = (a, b, r0, c = '#7a6448') => parts.push(barkTube([a, a.clone().lerp(b, 0.5).add(V(R(-.04, .04), 0, R(-.04, .04))), b], t => lerp(r0, r0 * 0.8, t), { seg: 6, n: 4, c0: c, c1: '#a89070', knob: 0.08, seed: R(0, 30) }));
  const W = (lx, y, lz) => { const [x, z] = P(lx, lz); return V(x - cx, y, z - cz); };
  // abri en appentis : deux poteaux fourchus à l'avant, une faîtière, des chevrons qui descendent au sol à l'arrière
  pole(W(-1.6, -0.3, 1.1), W(-1.6, 1.9, 1.1), 0.07); pole(W(1.6, -0.3, 1.1), W(1.6, 1.9, 1.1), 0.07);
  pole(W(-1.9, 1.85, 1.1), W(1.9, 1.85, 1.1), 0.06);
  for (let i = 0; i < 6; i++) { const lx = -1.6 + i * 0.64; pole(W(lx, 1.9, 1.2), W(lx, -0.1, -1.4), 0.04, '#8a7454'); }
  // chaume : palmes séchées posées en recouvrement sur la pente
  const dry = col('#a88a50'), dry2 = col('#c8aa68');
  for (let row = 0; row < 5; row++) for (let i = 0; i < 7; i++) {
    const f = row / 4, lx = -1.75 + i * 0.58 + R(-0.1, 0.1), a = W(lx, 1.95 - f * 1.85, 1.2 - f * 2.5), b = W(lx + R(-0.15, 0.15), 1.95 - f * 1.85 - 0.9, 1.2 - f * 2.5 - 1.2);
    const p = [a, a.clone().lerp(b, 0.5).add(V(0, 0.06, 0)), b];
    leafRibbon(thatchGB, p, R(0.55, 0.75), dry, dry2, () => 1);
  }
  // foyer éteint : cercle de pierres, braises noires, cendres
  const [fx, fz] = P(0, 2.9), fy = procH(fx, fz);
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, s = R(0.16, 0.24); const st = new THREE.DodecahedronGeometry(s, 0); st.scale(1, 0.6, 1); st.translate(fx - cx + Math.cos(a) * 0.55, fy - cy + 0.03, fz - cz + Math.sin(a) * 0.55); parts.push(colorize(st.toNonIndexed(), col(pick(T_BASALT)))); }
  for (let i = 0; i < 4; i++) { const a = i * 1.7, L = R(0.5, 0.75); const lg = new THREE.CylinderGeometry(0.045, 0.05, L, 6); lg.rotateZ(Math.PI / 2 - 0.15); lg.rotateY(a); lg.translate(fx - cx, fy - cy + 0.08, fz - cz); parts.push(colorize(lg.toNonIndexed(), col(i % 2 ? '#1e1814' : '#2c221a'))); }
  { const ash = new THREE.CylinderGeometry(0.42, 0.45, 0.04, 14); ash.translate(fx - cx, fy - cy + 0.01, fz - cz); parts.push(colorize(ash.toNonIndexed(), col('#6a6660'))); }
  // banc de bois flotté devant le feu, une caisse, des moitiés de coco, une pagaie cassée
  { const [bx, bz] = P(-1.4, 3.6); const d = getTropModels().drift[0].clone(); d.scale(0.6, 0.6, 0.6); d.rotateY(yaw + 0.4); d.translate(bx - cx, procH(bx, bz) - cy - 0.05, bz - cz); parts.push(d); }
  { const [kx, kz] = P(1.9, 0.2), box = new THREE.BoxGeometry(0.62, 0.48, 0.45); box.rotateY(yaw + 0.3); box.translate(kx - cx, procH(kx, kz) - cy + 0.2, kz - cz); parts.push(colorize(box.toNonIndexed(), col('#8a6a42')));
    for (const dy of [0.08, 0.32]) { const sl = new THREE.BoxGeometry(0.64, 0.05, 0.47); sl.rotateY(yaw + 0.3); sl.translate(kx - cx, procH(kx, kz) - cy + dy, kz - cz); parts.push(colorize(sl.toNonIndexed(), col('#5a4228'))); } }
  for (let i = 0; i < 3; i++) { const [hx, hz] = P(R(-0.8, 0.8), R(2.2, 3.4)), sh = new THREE.SphereGeometry(0.11, 8, 4, 0, TAU, 0, Math.PI / 2); sh.rotateX(Math.PI); sh.translate(hx - cx, procH(hx, hz) - cy + 0.1, hz - cz); parts.push(colorize(sh.toNonIndexed(), col('#5a3a22'))); }
  { const a = W(2.1, -0.2, 0.9), b = W(2.25, 1.5, 0.75); pole(a, b, 0.03, '#8a6a42'); const bl = new THREE.BoxGeometry(0.2, 0.42, 0.03); bl.translate(a.x, a.y + 0.25, a.z); parts.push(colorize(bl.toNonIndexed(), col('#8a6a42'))); }
  // la planche aux encoches, plantée près de l'abri
  const tex = canvasTex(64, 256, (cg, w, h) => {
    cg.fillStyle = '#9a8262'; cg.fillRect(0, 0, w, h); cg.strokeStyle = 'rgba(60,40,20,.35)'; for (let y = 4; y < h; y += 9) { cg.beginPath(); cg.moveTo(0, y); cg.bezierCurveTo(20, y + 3, 40, y - 3, w, y + 1); cg.stroke(); }
    cg.strokeStyle = '#2a1a0e'; cg.lineWidth = 2.2; let n = 0;
    for (let y = 14; y < h - 14 && n < 57; y += 10) for (let k = 0; k < 5 && n < 57; k++, n++) { const x = 10 + k * 9; if (k === 4) { cg.beginPath(); cg.moveTo(6, y + 7); cg.lineTo(48, y - 1); cg.stroke(); } else { cg.beginPath(); cg.moveTo(x, y); cg.lineTo(x + 1, y + 8); cg.stroke(); } }
  });
  const [px, pz] = P(-2.3, 1.6), plank = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.25, 0.05), [wood, wood, wood, wood, lam({ map: tex }), wood]);
  plank.position.set(px, procH(px, pz) + 0.55, pz); plank.rotation.set(0.06, yaw + 0.5, 0.05); plank.castShadow = true; g.add(plank);
  const m = new THREE.Mesh(mergeNI(parts.map(p => { if (p.attributes.uv) p.deleteAttribute('uv'); return p; })), lam({ vertexColors: true }, { vary: 0.15 })); m.position.set(cx, cy, cz); m.castShadow = m.receiveShadow = true; g.add(m);
  const th = new THREE.Mesh(thatchGB.build(), LM.palm); th.position.set(cx, cy, cz); th.castShadow = true; th.customDepthMaterial = LDM.palm; g.add(th);
  // corde entre deux poteaux, avec un vieux tissu délavé qui pend
  { const a = W(-1.6, 1.6, 1.1), b = W(-4.2, 1.5, 2.6), pts = []; for (let i = 0; i <= 10; i++) { const f = i / 10; pts.push(a.clone().lerp(b, f).add(V(0, -Math.sin(f * Math.PI) * 0.25, 0))); }
    pole(W(-4.2, -0.3, 2.6), W(-4.2, 1.7, 2.6), 0.05);
    const rope = new THREE.Mesh(tubeGeo(pts, pts.map(() => 0.012), 4, () => col('#b8a888')), lam({ vertexColors: true })); rope.position.set(cx, cy, cz); g.add(rope);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.9, 4, 4), lam({ color: 0x8ab0c0, side: THREE.DoubleSide }, { sway: 0.05 }));
    const mid = pts[4]; cloth.position.set(cx + mid.x, cy + mid.y - 0.45, cz + mid.z); cloth.rotation.y = Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2; cloth.castShadow = true; g.add(cloth); }
  scene.add(g);
  addColl(cx, cz, 1.6); { const [kx, kz] = P(1.9, 0.2); addColl(kx, kz, 0.4); }
  TROPA.plank = { x: px, z: pz };
}

// ════════════════════════════════════════════════════════════════════
//  Nuages accrochés aux pitons : grands plans tournés vers la caméra, qui gonflent et se défont lentement.
//  Au-delà de la portée de la caméra, on les ramène à 1 250 m en les réduisant d'autant (même taille à l'écran) :
//  depuis l'île de départ, ils marquent l'horizon dans la direction de l'île.
// ════════════════════════════════════════════════════════════════════
const cloudTex = canvasTex(128, 128, (g, w) => {
  const r = mulberry32(31);
  for (let i = 0; i < 26; i++) { const x = w * (0.2 + r() * 0.6), y = w * (0.35 + r() * 0.35), rr = w * (0.1 + r() * 0.16), gr = g.createRadialGradient(x, y, 0, x, y, rr);
    gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); }
}, { srgb: true });
const CLOUDS = [];
function buildClouds() {
  const pk = T_PEAKS.slice(0, 3);
  for (let i = 0; i < 11; i++) {
    const p = pk[i % 3], a = rnd() * TAU, d = R(10, 70), [x, z] = tW(p.u + Math.cos(a) * d, p.w + Math.sin(a) * d);
    const mat = new THREE.MeshBasicMaterial({ map: cloudTex, transparent: true, depthWrite: false, fog: false, opacity: 0 });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.6), mat); m.renderOrder = 1; scene.add(m);
    CLOUDS.push({ m, x, z, y: p.h + R(12, 45), s: R(90, 160), ph: rnd() * TAU, sp: R(0.03, 0.07) });
  }
}
const _cv = V();
function updateClouds(t) {
  const cp = camera.position, day = 0.35 + 0.65 * (1 - LIGHT.night);
  for (const c of CLOUDS) {
    const k = 0.5 + 0.5 * Math.sin(t * c.sp + c.ph), x = c.x + Math.sin(t * 0.01 + c.ph) * 25, z = c.z + Math.cos(t * 0.012 + c.ph) * 25;
    _cv.set(x - cp.x, c.y + k * 6 - cp.y, z - cp.z); let d = _cv.length(), sc = 1;
    if (d > 1250) { sc = 1250 / d; _cv.multiplyScalar(sc); d = 1250; }
    c.m.position.copy(cp).add(_cv); c.m.quaternion.copy(camera.quaternion);
    const s = c.s * (0.8 + 0.35 * k) * sc; c.m.scale.set(s, s, 1);
    const real = Math.hypot(x - cp.x, z - cp.z);
    c.m.material.opacity = (0.25 + 0.5 * k) * smooth(3200, 1500, real) * smooth(40, 120, real) * (1 - METEO.c.grey * 0.6);
    c.m.material.color.copy(skyU.cloud.value).multiplyScalar(day);
  }
}

// ════════════════════════════════════════════════════════════════════
//  La grotte sous la cascade (topologie en 01c : T_CAVE, puits, siphon, chambres, lac)
//  On n'y entre qu'en plongée : un puits s'ouvre au fond du bassin, le siphon file sous la falaise (intacte)
//  et remonte dans une immense salle creusée sous la montagne, autour d'un lac noir.
//  Un seul volume de roche enfoui (surface nets, 05c) : une coque de 2,5 m autour du vide, sous le relief.
//  Dedans : chambres fondues aux parois en vires, piliers, stalactites en grappes, stalagmites, blocs
//  effondrés, gours au bord de l'eau ; lueur bleue du siphon, vers luisants, peintures et gravures.
// ════════════════════════════════════════════════════════════════════
const CAVE_PAL = { a: '#8a8780', b: '#5a5b59', alg: '#7b7468', dark: '#2a2e31', dry: true };   // alg : galets et dépôts sur le sol
// le vide de la salle et du siphon (négatif dans l'air), en (u, w', y)
function tCaveCav(u, wp, y) {
  const C = T_CAVE, L = C.L, yl = y - L;
  let hall = 99; for (const H of C.halls) hall = sminG(hall, sdEll(u - H.u, yl - H.y, wp - H.w, H.rU, H.rY, H.rW), 3.5);
  // parois : grosses bosses, vires (strates de coulées) et cannelures au-dessus du sol
  const up = smooth(L + 0.6, L + 3, y), sy = yl * 0.4 + n3(u * 0.07, 0, wp * 0.07) * 1.6, st = sy - Math.floor(sy);
  hall += n3(u * 0.13, y * 0.11, wp * 0.13) * 3 + (n3(u * 0.5, y * 0.28, wp * 0.5) * 0.7 + (smooth(0.55, 0.85, st) - 0.5) * 0.8 + Math.abs(n3(u * 1.4, y * 0.5, wp * 1.4)) * 0.25) * up;
  hall = Math.max(hall, tHallFloor(u, wp) - y);   // le sol est exact (la marche le suit)
  let cav = sminG(hall, tTubeD(u, wp, y) + n3(u * 0.5, y * 0.5, wp * 0.5) * 0.22, 0.9);
  // le puits : large cheminée sous l'entonnoir du bassin, qui s'évase vers le haut
  { const S = C.tube[0], r = Math.hypot(u - S[0], wp - S[1]); if (r < C.shR + 5) cav = sminG(cav, Math.max(r - C.shR - 0.9 * smooth(L - 6, L - 1.5, y) + n3(u * 0.6, y * 0.4, wp * 0.6) * 0.5, L - 9.4 - y), 1.2); }
  for (const [pu, pw, r] of C.pil) { if (Math.abs(u - pu) > r + 4 || Math.abs(wp - pw) > r + 4) continue; cav = smaxG(cav, r + n3(u * 0.9, y * 0.25, wp * 0.9) * 0.4 + 0.5 * smooth(L + 4, L + 14, y) - Math.hypot(u - pu, wp - pw), 1.1); }
  const F = C.feat; if (F) for (const s of F) { if (Math.abs(u - s.u) > s.b || Math.abs(wp - s.w) > s.b) continue; cav = smaxG(cav, -s.d(u, wp, y), s.k); }
  return cav;
}
// stalactites (en grappes, sous la voûte), stalagmites (sur les grèves, souvent dessous), blocs effondrés
function tCaveFeatures() {
  const C = T_CAVE, L = C.L, F = [];
  const ceil = (u, wp) => { let y = L + 3; for (; y < L + 24; y += 0.25) if (tCaveCav(u, wp, y) > 0) return y; return null; };
  const inHall = () => { const H = C.halls[rnd() < 0.7 ? 0 : rnd() < 0.6 ? 1 : 2], a = rnd() * TAU, r = Math.sqrt(rnd()) * 0.85; return [H.u + Math.cos(a) * r * H.rU, H.w + Math.sin(a) * r * H.rW]; };
  for (let g = 0; g < 16; g++) {
    const [gu, gw] = inHall();
    for (let i = 0, n = 2 + (rnd() * 5 | 0); i < n; i++) {
      const u = gu + R(-1.6, 1.6), wp = gw + R(-1.6, 1.6), cy = ceil(u, wp); if (cy === null) continue;
      const fl = tHallFloor(u, wp), len = Math.min(R(0.8, 3.4) * (i ? 0.7 : 1), cy - Math.max(fl, L) - 2.4); if (len < 0.5) continue;
      const rb = R(0.22, 0.5) * (0.6 + len * 0.18), tip = cy - len;
      F.push({ u, w: wp, b: rb + 1, k: 0.25, d: (x, z, y) => sdSeg(x, y, z, [u, cy + 1.2, wp], [u, tip, wp], rb + 0.15, 0.04) });
      if (fl > L + 0.25 && rnd() < 0.55) {   // la goutte tombe : stalagmite dessous
        const h = R(0.5, 1.9), rm = R(0.3, 0.6);
        F.push({ u, w: wp, b: rm + 1, k: 0.35, d: (x, z, y) => sdSeg(x, y, z, [u, fl - 0.4, wp], [u, fl + h, wp], rm + 0.12, 0.13) });
      }
    }
  }
  // blocs tombés de la voûte, au pied des parois (et deux à demi noyés)
  for (let i = 0; i < 11; i++) {
    const H = C.halls[i % 3 ? 0 : 1], a = rnd() * TAU, k = i < 2 ? R(0.45, 0.6) : R(0.72, 0.92), u = H.u + Math.cos(a) * k * H.rU, wp = H.w + Math.sin(a) * k * H.rW;
    const r = R(1, 2.4), fl = tHallFloor(u, wp), sx = R(0.8, 1.3), sz = R(0.8, 1.3), ry = R(0.5, 0.85);
    F.push({ u, w: wp, b: r * 1.4 + 1, k: 0.5, d: (x, z, y) => sdEll(x - u, y - fl - r * ry * 0.45, z - wp, r * sx, r * ry, r * sz) + n3(x * 0.8, y * 0.8, z * 0.8) * 0.35 });
  }
  return F;
}
// peintures et gravures : un panneau dessiné sur un canevas (style : gravé pâle, ocre, kaolin)
function tCaveArt(kind) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 320; const c = cv.getContext('2d');
  const col = { eng: 'rgba(214,196,160,0.9)', ocre: 'rgba(158,62,34,0.92)', blanc: 'rgba(228,222,206,0.9)', noir: 'rgba(30,24,22,0.85)' };
  const ink = s => { c.strokeStyle = c.fillStyle = col[s]; c.lineWidth = s === 'eng' ? 7 : 9; c.lineCap = c.lineJoin = 'round'; };
  const P = (f) => { c.beginPath(); f(); c.stroke(); };
  const fish = (x, y, s) => { c.beginPath(); c.moveTo(x - 40 * s, y); c.quadraticCurveTo(x, y - 26 * s, x + 36 * s, y); c.quadraticCurveTo(x, y + 26 * s, x - 40 * s, y); c.lineTo(x - 58 * s, y - 16 * s); c.lineTo(x - 58 * s, y + 16 * s); c.closePath(); c.stroke(); c.beginPath(); c.arc(x + 20 * s, y - 4 * s, 4, 0, TAU); c.fill(); };
  const man = (x, y, s, arms) => { P(() => { c.arc(x, y, 11 * s, 0, TAU); }); P(() => { c.moveTo(x, y + 11 * s); c.lineTo(x, y + 55 * s); c.moveTo(x - 30 * s, y + (arms ? -10 : 40) * s); c.lineTo(x - 15 * s, y + 25 * s); c.lineTo(x + 15 * s, y + 25 * s); c.lineTo(x + 30 * s, y + (arms ? -10 : 40) * s); c.moveTo(x, y + 55 * s); c.lineTo(x - 18 * s, y + 92 * s); c.moveTo(x, y + 55 * s); c.lineTo(x + 18 * s, y + 92 * s); }); };
  const spiral = (x, y, n) => P(() => { for (let a = 0; a < n; a += 0.2) { const r = 2 + a * 2.3; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } });
  const sun = (x, y) => { P(() => c.arc(x, y, 18, 0, TAU)); for (let a = 0; a < TAU; a += TAU / 10) P(() => { c.moveTo(x + Math.cos(a) * 26, y + Math.sin(a) * 26); c.lineTo(x + Math.cos(a) * 38, y + Math.sin(a) * 38); }); };
  const hand = (x, y, s, a) => {   // main en négatif : pigment soufflé autour, la main reste nue
    c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s);
    const shape = () => { c.beginPath(); c.ellipse(0, 18, 22, 26, 0, 0, TAU); for (const [fx, fl, fa] of [[-17, 34, -0.5], [-8, 46, -0.15], [3, 50, 0.02], [13, 44, 0.18], [21, 30, 0.45]]) { c.save(); c.translate(fx, 4); c.rotate(fa); c.rect(-5, -fl, 10, fl); c.restore(); } c.ellipse(0, 46, 14, 14, 0, 0, TAU); };
    for (let i = 0; i < 260; i++) { const r = Math.sqrt(Math.random()) * 70, t = Math.random() * TAU; c.fillStyle = `rgba(158,62,34,${0.05 + Math.random() * 0.08})`; c.beginPath(); c.arc(Math.cos(t) * r * 0.9, Math.sin(t) * r - 10, 3 + Math.random() * 7, 0, TAU); c.fill(); }
    c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; shape(); c.fill(); c.globalCompositeOperation = 'source-over'; c.restore();
  };
  if (kind === 0) {   // gravure : tortue, poissons, spirales, un homme aux bras levés, le soleil
    ink('eng');
    P(() => c.ellipse(150, 170, 62, 48, 0, 0, TAU)); P(() => c.ellipse(150, 170, 30, 22, 0, 0, TAU));
    for (const a of [0.6, 2.55, 3.75, 5.7]) P(() => { c.moveTo(150 + Math.cos(a) * 55, 170 + Math.sin(a) * 42); c.quadraticCurveTo(150 + Math.cos(a) * 95, 170 + Math.sin(a) * 70, 150 + Math.cos(a + (a < 3 ? 0.3 : -0.3)) * 100, 170 + Math.sin(a) * 88); });
    P(() => c.arc(150, 98, 16, 0, TAU));
    for (const [x, y, s] of [[330, 110, 1], [400, 160, 0.8], [345, 215, 0.9]]) fish(x, y, s);
    spiral(60, 60, 16); spiral(460, 270, 16); man(255, 70, 1, true); sun(440, 50);
  } else if (kind === 1) {   // gravure : la pirogue à balancier, ses pagayeurs, les étoiles pour se guider
    ink('eng');
    P(() => { c.moveTo(70, 200); c.quadraticCurveTo(250, 250, 440, 195); c.lineTo(420, 215); c.quadraticCurveTo(250, 265, 90, 220); c.closePath(); });
    P(() => { c.moveTo(150, 205); c.lineTo(150, 270); c.moveTo(330, 205); c.lineTo(330, 270); c.moveTo(120, 272); c.lineTo(370, 272); });   // balancier
    P(() => { c.moveTo(250, 215); c.lineTo(250, 70); c.lineTo(330, 180); c.lineTo(250, 180); });   // voile
    for (const x of [130, 190, 370]) { P(() => c.arc(x, 165, 9, 0, TAU)); P(() => { c.moveTo(x, 174); c.lineTo(x, 205); c.moveTo(x, 185); c.lineTo(x + 22, 215); }); }
    for (const [x, y] of [[60, 50], [110, 30], [160, 60], [400, 40], [445, 75], [480, 30], [350, 95]]) P(() => { c.moveTo(x - 8, y); c.lineTo(x + 8, y); c.moveTo(x, y - 8); c.lineTo(x, y + 8); });
  } else if (kind === 2) {   // mains négatives à l'ocre
    for (const [x, y, s, a] of [[90, 150, 1.15, -0.3], [190, 120, 1, 0.1], [300, 170, 1.2, 0.25], [410, 120, 0.95, -0.15], [240, 250, 0.8, 0.5]]) hand(x, y, s, a);
  } else if (kind === 3) {   // peinture ocre : la raie manta et les dauphins
    ink('ocre');
    c.beginPath(); c.moveTo(250, 120); c.quadraticCurveTo(140, 80, 60, 160); c.quadraticCurveTo(170, 150, 230, 200); c.lineTo(250, 290); c.lineTo(270, 200); c.quadraticCurveTo(330, 150, 440, 160); c.quadraticCurveTo(360, 80, 250, 120); c.closePath(); c.globalAlpha = 0.85; c.fill(); c.globalAlpha = 1;
    for (const [x, y, d] of [[90, 60, 1], [400, 260, -1], [430, 50, -1]]) P(() => { c.moveTo(x - 45 * d, y + 10); c.quadraticCurveTo(x, y - 30, x + 45 * d, y); c.lineTo(x + 30 * d, y + 12); c.moveTo(x - 45 * d, y + 10); c.lineTo(x - 60 * d, y - 5); c.moveTo(x - 45 * d, y + 10); c.lineTo(x - 58 * d, y + 25); c.moveTo(x, y - 12); c.lineTo(x - 6 * d, y - 30); });
  } else if (kind === 4) {   // kaolin : danseurs autour d'un requin
    ink('blanc');
    P(() => { c.moveTo(150, 110); c.quadraticCurveTo(260, 70, 370, 115); c.quadraticCurveTo(260, 150, 150, 110); c.moveTo(250, 85); c.lineTo(275, 45); c.lineTo(295, 92); c.moveTo(150, 110); c.lineTo(110, 80); c.moveTo(150, 110); c.lineTo(115, 140); c.moveTo(240, 125); c.lineTo(255, 150); });
    for (let i = 0; i < 6; i++) man(70 + i * 75, 185 + (i % 2) * 12, 0.85, i % 2 === 0);
  } else if (kind === 5) {   // ocre et noir : le gecko, des rangées de points (un compte ?), les frégates
    ink('ocre');
    P(() => { c.moveTo(130, 60); c.quadraticCurveTo(110, 160, 140, 260); c.quadraticCurveTo(150, 300, 180, 300); });
    P(() => c.ellipse(128, 48, 15, 20, 0, 0, TAU));
    for (const [y, d] of [[110, -1], [110, 1], [210, -1], [210, 1]]) P(() => { c.moveTo(125, y); c.lineTo(125 + 50 * d, y - 25); c.lineTo(125 + 60 * d, y - 40); });
    c.fillStyle = col.noir; for (let r = 0; r < 4; r++) for (let k = 0; k < 9 - r; k++) { c.beginPath(); c.arc(250 + k * 24, 220 + r * 22, 6, 0, TAU); c.fill(); }
    ink('noir'); for (const [x, y, s] of [[300, 70, 1], [390, 50, 0.8], [440, 110, 0.7]]) P(() => { c.moveTo(x - 55 * s, y + 10 * s); c.quadraticCurveTo(x - 25 * s, y - 20 * s, x, y + 8 * s); c.quadraticCurveTo(x + 25 * s, y - 20 * s, x + 55 * s, y + 10 * s); });
  } else {   // gravure : la baleine et son petit, une ligne de vagues
    ink('eng');
    P(() => { c.moveTo(60, 150); c.quadraticCurveTo(160, 70, 330, 120); c.quadraticCurveTo(380, 135, 395, 105); c.lineTo(430, 80); c.moveTo(395, 105); c.lineTo(440, 125); c.moveTo(330, 120); c.quadraticCurveTo(200, 200, 60, 150); c.moveTo(150, 150); c.lineTo(185, 185); });
    P(() => c.arc(100, 125, 5, 0, TAU));
    P(() => { c.moveTo(180, 230); c.quadraticCurveTo(230, 200, 300, 222); c.lineTo(318, 208); c.moveTo(300, 222); c.lineTo(320, 234); c.moveTo(300, 222); c.quadraticCurveTo(240, 250, 180, 230); });
    P(() => { for (let x = 30; x < 490; x += 4) c.lineTo(x, 290 + Math.sin(x * 0.06) * 10); });
  }
  // la roche boit le dessin : on le ronge
  const im = c.getImageData(0, 0, 512, 320), d = im.data; for (let q = 0; q < d.length; q += 4) d[q + 3] *= 0.5 + 0.5 * Math.random(); c.putImageData(im, 0, 0);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; return tex;
}
function buildCascadeCave() {
  const C = T_CAVE, L = C.L, ry = Math.atan2(TROP.uz, TROP.ux);
  C.feat = null; C.feat = tCaveFeatures();
  // ── le volume : la salle et le siphon, sous la montagne et le bassin
  const U0 = 17, W0 = -5, gx0 = -33, gz0 = -22, st = 0.5, GX = 140, GZ = 86, H0 = new Float32Array(GX * GZ);   // relief d'origine (sans le puits), précalculé
  for (let k = 0; k < GZ; k++) for (let i = 0; i < GX; i++) { const [x, z] = tW(U0 + gx0 + i * st, C.wc + W0 + gz0 + k * st); H0[k * GX + i] = tCaveH0(x, z); }
  const bil = (lx, lz) => {
    const fx = clamp((lx - gx0) / st, 0, GX - 1.001), fz = clamp((lz - gz0) / st, 0, GZ - 1.001), i = Math.floor(fx), k = Math.floor(fz), tx = fx - i, tz = fz - k, q = k * GX + i;
    return lerp(lerp(H0[q], H0[q + 1], tx), lerp(H0[q + GX], H0[q + GX + 1], tx), tz);
  };
  const [ox, oz] = tW(U0, C.wc + W0), y0 = terrainH(ox, oz);
  addGrot({ id: 'grotte-cascade', x: ox, z: oz, ry, pal: CAVE_PAL, noGround: true, st: 0.75, open: 0.25,
    min: [gx0 + 0.5, L - 12 - y0, gz0 + 0.5], max: [gx0 + (GX - 2) * st, L + 25 - y0, gz0 + (GZ - 2) * st],
    sdf(lx, ly, lz, V) {
      const u = U0 + lx, wp = W0 + lz, y = V.y0 + ly, cav = tCaveCav(u, wp, y);
      return smaxG(Math.max(cav - 2.5, y - (bil(lx, lz) - 0.25)), -cav, 0.4);   // coque : 2,5 m de roche autour du vide, sous le relief
    },
    drop: (lx, ly, lz) => tCaveCav(U0 + lx, W0 + lz, ly + y0) > 1.3 });   // face extérieure de la coque : jamais vue
  // ── le lac intérieur : eau noire, immobile ; une lueur bleue monte du siphon (le jour du bassin, par en dessous)
  const S = C.tube[C.tube.length - 2], [sx, sz] = tW(S[0] - 1, C.wc + S[1]);
  { const pos = [], aw = [], ak = [], idx = [], gs = 0.6, NU = 62, NW = 42, u0 = C.lake.u - C.lake.rU - 4, w0 = C.lake.w - C.lake.rW - 4.5, id = new Int32Array((NU + 1) * (NW + 1)).fill(-1);
    for (let j = 0; j <= NW; j++) for (let i = 0; i <= NU; i++) {
      const u = u0 + i * gs, wp = w0 + j * gs; if (tHallPlan(u, wp) > 1.1 || tHallFloor(u, wp) > L + 0.5) continue;
      const [x, z] = tW(u, C.wc + wp); id[j * (NU + 1) + i] = pos.length / 3; pos.push(x, L + 0.02, z); aw.push(0, Math.hypot(x - sx, z - sz), Math.max(0, L - tHallFloor(u, wp)), 0); ak.push(4);
    }
    for (let j = 0; j < NW; j++) for (let i = 0; i < NU; i++) { const a = id[j * (NU + 1) + i], b = id[j * (NU + 1) + i + 1], c = id[(j + 1) * (NU + 1) + i], d = id[(j + 1) * (NU + 1) + i + 1]; if (a < 0 || b < 0 || c < 0 || d < 0) continue; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(aw, 4)); g.setAttribute('aKind', new THREE.Float32BufferAttribute(ak, 1)); g.setIndex(idx); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, streamMat); m.renderOrder = 2; scene.add(m); }
  { const l = new THREE.PointLight(0x48c2d4, 0, 22, 1.3); l.position.set(sx, L + 0.4, sz); scene.add(l); TROPA.sumpLight = l; }
  // vers luisants : des points bleu-vert accrochés à la voûte, qui palpitent
  { const pos = [], ph = [];
    for (let n = 0; n < 5000 && pos.length < 3300; n++) {
      const H = C.halls[n % 5 < 3 ? 0 : n % 5 < 4 ? 1 : 2], a = rnd() * TAU, rr = Math.sqrt(rnd()) * 0.95, u = H.u + Math.cos(a) * rr * H.rU, wp = H.w + Math.sin(a) * rr * H.rW, [x, z] = tW(u, C.wc + wp);
      let y = L + 2.5, hit = false; for (let s = 0; s < 50 && y < L + 26; s++) { const h = caveSDF(x, y, z); if (h < 0.05) { hit = true; break; } y += Math.max(h * 0.8, 0.12); }
      if (!hit || y < L + 6) continue;
      pos.push(x, y - 0.12, z); ph.push(rnd());
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aP', new THREE.Float32BufferAttribute(ph, 1));
    const mt = new THREE.ShaderMaterial({ uniforms: { uT: U.wfTime, uPx: { value: renderer.getPixelRatio() } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float aP; uniform float uT, uPx; varying float vA; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(34. / -mv.z, 1.2, 5.) * uPx; vA = 0.55 + 0.45 * sin(uT * (0.4 + aP * 0.5) + aP * 40.); }',
      fragmentShader: 'varying float vA; void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.1, r) * vA; gl_FragColor = vec4(vec3(0.45, 0.95, 1.) * a, 1.); }' });
    const p = new THREE.Points(g, mt); p.frustumCulled = false; p.renderOrder = 3; scene.add(p); }
  // peintures et gravures : sur les parois au bord des grèves sèches, à hauteur d'homme, espacées
  { const spots = [], cand = [];
    for (const H of C.halls) for (let a = 0; a < TAU; a += TAU / 36) cand.push([H, a + R(-0.05, 0.05)]);
    cand.sort(() => rnd() - 0.5);
    for (const [H, a] of cand) {
      if (spots.length >= 7) break;
      const du = Math.cos(a), dw = Math.sin(a); let t = 0, hit = null;
      for (; t < 30; t += 0.25) { const u = H.u + du * t, wp = H.w + dw * t, f = tHallFloor(u, wp), y = Math.max(f, L) + 1.6, [x, z] = tW(u, C.wc + wp); if (caveSDF(x, y, z) < 0.04) { hit = [u, wp, x, y, z]; break; } }
      if (!hit) continue;
      const fu = hit[0] - du * 1.4, fw = hit[1] - dw * 1.4, f = tHallFloor(fu, fw); if (f < L + 0.15 || tHallPlan(fu, fw) > 1.1) continue;   // un pied au sec devant
      if (spots.some(s => Math.hypot(s[0] - hit[0], s[1] - hit[1]) < 7)) continue;
      const [gx, gy, gz] = caveGrad(hit[2], hit[3], hit[4]); if (Math.abs(gy) > 0.55) continue;   // pas sur un surplomb
      spots.push(hit);
      const n = new THREE.Vector3(gx, gy * 0.3, gz).normalize(), hp = new THREE.Vector3(hit[2], hit[3], hit[4]), sc = R(2.3, 3);
      const pm = new THREE.Mesh(new THREE.PlaneGeometry(sc, sc * 0.625), new THREE.MeshLambertMaterial({ map: tCaveArt(spots.length - 1), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, opacity: 0.85 }));
      pm.position.copy(hp).addScaledVector(n, 0.2); pm.lookAt(hp.clone().addScaledVector(n, 2)); pm.rotateZ(R(-0.08, 0.08)); scene.add(pm);
    }
    TROPA.caveArt = spots.length; }
}
// orgues basaltiques au bord du bassin : à gauche, un escalier de colonnes d'où l'on saute dans l'eau ;
// à droite, des colonnes basses à demi noyées
function buildPoolStones() {
  const L = T_POOL.L, wc = T_CAVE.wc, ry = Math.atan2(TROP.uz, TROP.ux), r = 0.36, parts = [];
  const side = new THREE.Color(), cTop = new THREE.Color(), moss = new THREE.Color('#58702e');
  const cluster = (u0, w0, nu, nw, hf) => {
    for (let j = 0; j < nw; j++) for (let i = 0; i < nu; i++) {
      const lu = (i + (j % 2) * 0.5) * Math.sqrt(3) * r, lw = j * 1.5 * r, u = u0 + lu, w = wc + w0 + lw, [x, z] = tW(u, w);
      const g = procH(x, z), tp = hf(lu, lw, i, j); if (tp === null || tp < g + 0.12) continue;
      const bot = Math.min(g, L - 0.8) - 0.6, h = tp - bot, cg = new THREE.CylinderGeometry(r * 0.94, r * 0.98, h, 6, 1);
      cg.rotateX(R(-0.02, 0.02)); cg.rotateZ(R(-0.02, 0.02)); cg.translate(0, bot + h / 2, 0);
      // couleurs : flancs de basalte (plus sombres sous l'eau), dessus clair, mousse au-dessus des embruns
      side.set(pick(['#76726c', '#68645f', '#807a72'])); cTop.set('#8d877e').lerp(moss, tp > L + 0.6 && rnd() < 0.55 ? R(0.3, 0.75) : 0);
      const P2 = cg.attributes.position, Cc = new Float32Array(P2.count * 3);
      for (let q = 0; q < P2.count; q++) { const y = P2.getY(q), isTop = y > tp - 0.01; const c = isTop ? cTop : side; const k = isTop ? 1 : y < L ? 0.75 : 1; Cc[q * 3] = c.r * k; Cc[q * 3 + 1] = c.g * k; Cc[q * 3 + 2] = c.b * k; }
      cg.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
      // en local (u, w) : on tourne la colonne avec la grappe
      const m4 = new THREE.Matrix4().makeRotationY(-ry); cg.applyMatrix4(m4); cg.translate(x, 0, z); parts.push(cg.toNonIndexed());
      addColl(x, z, r * 0.92, -1e9, tp - 0.05);
      const ux = TROP.ux * r * 0.75, uz = TROP.uz * r * 0.75; addDeck({ x: x - ux, z: z - uz }, { x: x + ux, z: z + uz }, r * 0.75, tp);
      if (bot < L - 1) addSph({ x, y: Math.min(tp, L - 0.6) - 0.5, z, r: 0.5 });
    }
  };
  // escalier : de l'eau jusqu'à ~3 m, marches de 33 cm en s'éloignant du bassin
  cluster(45.5, 5.2, 7, 9, (lu, lw) => { const k = Math.round(clamp((lw - 0.3) / 3.1) * 8 + (lu > 1.4 && lu < 2.8 ? 0 : -1)); return k < 0 ? null : L + 0.22 + k * 0.33 + R(-0.03, 0.03); });
  // colonnes basses, à demi noyées, de l'autre côté
  cluster(48, -8.6, 6, 4, () => rnd() < 0.2 ? null : L + R(-0.35, 0.9));
  if (!parts.length) return;
  const g = mergeGeometries(parts); g.computeVertexNormals();
  const m = new THREE.Mesh(g, lam({ vertexColors: true }, { vary: 0.08 })); m.castShadow = m.receiveShadow = true; scene.add(m);
}
// le joueur est-il sous la montagne (siphon ou salle) ?
function tCaveInside() {
  if (!TROPA.built) return false;
  return tCaveFloorAt(P.x, P.z, P.y) !== null;
}
// découverte de la grotte
function tCaveCheck() {
  if (TROPA.caveFound || !TROPA.built) return;
  const [u, w] = tLoc(P.x, P.z);
  if (tCaveNear(u, w) && tHallPlan(u, w - T_CAVE.wc) < 0.95 && P.y > T_CAVE.L - 0.7 && P.y < T_CAVE.L + 16) {   // remonté à la surface du lac, ou à pied
    TROPA.caveFound = true; audio.secret && audio.secret();
    const first = !lsGet('escale.grotteCascade', false); lsSet('escale.grotteCascade', true);
    toast(first ? 'Une immense salle sous la montagne… quelqu’un est venu ici avant vous.' : 'La grande salle, sous la cascade.', 6);
  }
}

// ════════════════════════════════════════════════════════════════════
//  Mise à jour : construction à l'approche, microclimat, sons, la planche du campement
// ════════════════════════════════════════════════════════════════════
const _tcol = new THREE.Color();
function updateTropics(dt, t) {
  if (!CLOUDS.length) buildClouds();
  const cx = camTarget.x, cz = camTarget.z, d = Math.hypot(cx - TROP.x, cz - TROP.z), R0 = TROP.Aw * TROP.Rr;
  TROPA.near = d < R0 + 500;
  if (TROPA.near && !TROPA.built) { TROPA.built = true; buildStreams(); buildCamp(); }
  tCaveCheck(); if (TROPA.sumpLight) TROPA.sumpLight.intensity = 14 * (1 - 0.85 * LIGHT.night) * (tCaveInside() ? 1 : 0);   // la lueur du siphon (seulement pour qui est dedans)
  streamU.uSump.value = 1 - 0.85 * LIGHT.night;
  TROPA.k = smooth(R0 + 420, R0 + 60, d);
  U.wfTropK.value = TROPA.k;
  updateTropUW(cx, cz);
  updateClouds(t);
  // eaux vives : lumière, embruns, distances pour le son
  streamU.uSkyC.value.copy(hemi.color).multiplyScalar(hemi.intensity); streamU.uSunC.value.copy(sun.color).multiplyScalar(sun.intensity);
  streamU.uSunD.value.copy(sunDir); streamU.uRefl.value.copy(skyU.hor.value);
  if (TROPA.falls) {
    const F = TROPA.falls, cp = camera.position;
    TROPA.fallD = Math.hypot(cp.x - F.x, cp.y - F.y, cp.z - F.z);
    const [u, w] = tLoc(cp.x, cp.z), rv = u > -6 && u < 258 ? Math.abs(w - tValleyW(u)) : 1e9; TROPA.rivD = rv;
    if (mist) { mist.visible = TROPA.fallD < 260; mist.material.uniforms.uCol.value.copy(hemi.color).multiplyScalar(hemi.intensity * 0.8).add(_tcol.copy(sun.color).multiplyScalar(sun.intensity * 0.25)); mist.material.uniforms.uPx.value = renderer.getPixelRatio(); }
  }
  updateSecrets(dt, t);   // 06c
  // la planche aux encoches
  if (TROPA.plank && P.mode === 'walk') {
    const dd = Math.hypot(P.x - TROPA.plank.x, P.z - TROPA.plank.z);
    if (dd < 2.6 && !TROPA.campSeen) { TROPA.campSeen = true; discPlace('camp'); toast('Des encoches gravées dans le bois, par paquets de cinq… quelqu’un a compté ses jours ici. Cinquante-sept.', 7); }
    if (dd > 30) TROPA.campSeen = false;
  }
}
// microclimat : appelé à la fin d'updateLight (après la météo)
function tropLight() {
  const k = TROPA.k; if (k <= 0.001) return;
  U.wfDeep.value.multiply(_tcol.setRGB(lerp(1, 0.7, k), lerp(1, 1.08, k), lerp(1, 1.25, k)));       // bleu plus franc, moins vert (valeurs recalculées à chaque image)
  waterU.uScat.value.multiply(_tcol.setRGB(lerp(1, 0.8, k), lerp(1, 1.15, k), lerp(1, 1.2, k)));
  sun.color.lerp(_tcol.setRGB(1, 0.92, 0.76), 0.18 * k * (1 - LIGHT.night));                     // lumière plus dorée
  scene.fog.density *= 1 - 0.3 * k; waterU.uFogD.value *= 1 - 0.3 * k;                          // air plus limpide
}
// température de l'eau et de l'air (°C) : la Méditerranée du mois, ou le lagon
const tropSeaT = (t0) => Math.round(lerp(t0, 28, TROPA.k));
const tropAirT = (t0) => Math.round(lerp(t0, 29 + 2 * Math.sin((TIME.h - 9) / 24 * TAU), TROPA.k));
// lieux (admin, carnet)
const TROP_PLACES = (() => {
  const at = (u, w) => { const [x, z] = tW(u, w); return { x, z }; };
  const cu = T_POOL.u + T_POOL.L * 0.8, fu = T_POOL.u - T_POOL.L;
  return { grotte: { ...at(T_CAVE.tube[0][0] + 3.5, T_CAVE.wc + T_CAVE.tube[0][1]), look: at(T_CAVE.tube[0][0], T_CAVE.wc + T_CAVE.tube[0][1]) }, plage: at(232, -20), cascade: { ...at(cu, tValleyW(cu)), look: at(fu, tValleyW(fu)) }, passe: at(505, 9), campement: { x: T_CAMP.x, z: T_CAMP.z }, motu: at(Math.cos(-1.25) * TROP.Au * TROP.Rr, Math.sin(-1.25) * TROP.Aw * TROP.Rr), tombant: at(560, 90), trouBleu: { x: T_HOLE.x + T_HOLE.R * 0.8, z: T_HOLE.z, y: -8, look: { x: T_HOLE.x, z: T_HOLE.z } } };
})();
function TROPA_POOL() { return TROP.lakes[0]; }
function tropPlaceName(x, z) {
  if (Math.hypot(x - TROP.x, z - TROP.z) > TROP.reach) return null;
  { const [u, w] = tLoc(x, z), wp = w - T_CAVE.wc; if (tCaveNear(u, w) && u < 40.5 && tHallPlan(u, wp) < 1) return 'Grotte de la cascade'; }
  const L = lakeAt(x, z, 1.1); if (L && L.trop) return 'Bassin de la cascade';
  if (tHoleIn(x, z, 1.05)) return 'Le Grand Trou Bleu (île Émeraude)';
  const [u, w] = tLoc(x, z), h = procH(x, z), o = {}; tropShape(x, z, o);
  if (Math.abs(w - 9) < 40 && u > 280 && o.e > -80 && o.e < 60) return 'La passe (île Émeraude)';
  if (o.e > 25) return 'Le tombant (île Émeraude)';
  if (o.e > -15) return 'Le récif (île Émeraude)';
  if (h < -0.3) return 'Le lagon (île Émeraude)';
  return 'Île Émeraude';
}

// ──── 06c-secrets.js
// ════════════════════════════════════════════════════════════════════
//  Petits secrets de l'île Émeraude : huit choses cachées, quatre à terre et quatre sous l'eau.
//  Rien ne les signale (pas de nom, pas de marque sur la carte) ; en s'approchant, un message, un carillon
//  discret et le compte (localStorage escale.secrets). Ils tissent le mystère du naufragé et du microclimat.
//  Les places sont cherchées une fois sur le relief (procH), à l'approche de l'île.
// ════════════════════════════════════════════════════════════════════
const SECRETS = { built: false, list: [], found: new Set(), clam: null, pearl: null };
try { for (const id of JSON.parse(localStorage.getItem('escale.secrets') || '[]')) SECRETS.found.add(id); } catch (e) {}
const SECRET_N = 8;
// un point de la côte / du récif dans le repère de l'ellipse (angle a, rayon normalisé rn)
const tEll = (a, rn) => tW(rn * TROP.Au * Math.cos(a), rn * TROP.Aw * Math.sin(a));
function secretSpots() {
  const S = {}, H = procH;
  // cairn : le point le plus haut du Mont Hiva
  { let best = -1e9; for (let du = -24; du <= 24; du += 2) for (let dw = -24; dw <= 24; dw += 2) { const [x, z] = tW(-45 + du, 55 + dw), h = H(x, z); if (h > best) { best = h; S.cairn = { x, z, y: h }; } } }
  // pierre gravée : haute vallée, au bord du ruisseau, au-dessus de la cascade
  { const u = 18, [x, z] = tW(u, tValleyW(u) + 5.5); S.glyph = { x, z, y: H(x, z) }; }
  // bouteille : plage du Motu Tahi, côté lagon
  { const a = -1.25; let top = null, best = -1e9;
    for (let rn = TROP.Rr * 0.85; rn < TROP.Rr * 1.15; rn += 0.004) { const [x, z] = tEll(a, rn), h = H(x, z); if (h > best) { best = h; top = rn; } }
    let rn = top; for (; rn > top - 0.08; rn -= 0.002) { const [x, z] = tEll(a, rn); if (H(x, z) < 0.55) break; }
    const [x, z] = tEll(a, rn + 0.006); S.bottle = { x, z, y: H(x, z) }; }
  // figure de proue : plage de la Baie des Tortues
  { const a = 1.45; let rn = 1.3; for (; rn > 0.6; rn -= 0.003) { const [x, z] = tEll(a, rn); if (H(x, z) > 0.5) break; }
    const [x, z] = tEll(a, rn - 0.012); S.figure = { x, z, y: H(x, z), a: Math.atan2(TROP.ux * Math.cos(a) * TROP.Au + TROP.wx * Math.sin(a) * TROP.Aw, TROP.uz * Math.cos(a) * TROP.Au + TROP.wz * Math.sin(a) * TROP.Aw) }; }
  // bénitier à la perle : au fond du trou bleu le plus profond du lagon
  { let best = 1e9, bu = 0, bw = 0;
    for (let u = -470; u <= 470; u += 12) for (let w = -540; w <= 540; w += 12) {
      const rn = Math.hypot(u / TROP.Au, w / TROP.Aw); if (rn < 1.12 || rn > TROP.Rr * 0.86) continue;
      if (Math.abs(w - 9) < 40 && u > 200) continue;                 // pas dans le chenal de la passe
      const [x, z] = tW(u, w); if (tHoleIn(x, z, 1.6)) continue; const h = H(x, z); if (h < best) { best = h; bu = u; bw = w; } }
    for (let du = -12; du <= 12; du += 1.5) for (let dw = -12; dw <= 12; dw += 1.5) { const [x, z] = tW(bu + du, bw + dw); if (tHoleIn(x, z, 1.6)) continue; const h = H(x, z); if (h < best) { best = h; S.clam = { x, z, y: h }; } }
    if (!S.clam) { const [x, z] = tW(bu, bw); S.clam = { x, z, y: H(x, z) }; } }
  // cercle de pierres : sable plat du lagon, 3 à 6 m de fond
  { let best = 1e9; const [u0, w0] = tLoc(...tEll(-0.55, 1.42));
    for (let du = -50; du <= 50; du += 5) for (let dw = -50; dw <= 50; dw += 5) {
      const [x, z] = tW(u0 + du, w0 + dw), h = H(x, z); if (h > -3 || h < -6) continue;
      let v = 0; for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; v += Math.abs(H(x + Math.cos(a) * 4, z + Math.sin(a) * 4) - h); }
      if (v < best) { best = v; S.ring = { x, z, y: h }; } }
    if (!S.ring) { const [x, z] = tW(u0, w0); S.ring = { x, z, y: H(x, z) }; } }
  // cloche : sur le tombant, vers −28 m
  { let u = 430; for (; u < 760; u += 1.5) { const [x, z] = tW(u, 90); if (H(x, z) < -27) break; } const [x, z] = tW(u, 90); S.bell = { x, z, y: H(x, z) }; }
  // ancre : coincée dans la passe, vers −12 m
  { let u = 285; for (; u < 420; u += 1) { const [x, z] = tW(u, 4); if (H(x, z) < -12) break; } const [x, z] = tW(u, 4); S.anchor = { x, z, y: H(x, z) }; }
  return S;
}
const SECRET_TXT = {
  cairn: 'Un cairn, tout en haut. Dessous, une boîte en fer rouillée et un papier plié : « D’ici on ne voit aucune autre terre. Et pourtant, certains soirs, je vois tourner la lumière d’un phare. »',
  glyph: 'Une pierre couverte de gravures très anciennes : une tortue, une spirale, une baleine… et un petit voilier à une seule voile.',
  bottle: 'Une bouteille bouchée à la cire. Le papier, presque effacé : « …l’eau reste chaude même en décembre. Personne ne me croira. Jour 31. »',
  figure: 'Une figure de proue à demi enfouie dans le sable. Une femme aux yeux verts, peints avec soin. Le nom du navire a été gratté.',
  clam: 'Au fond du trou bleu, un bénitier géant s’entrouvre. Dedans, une perle d’un vert profond, qui semble luire toute seule.',
  ring: 'Douze pierres posées en cercle parfait sur le sable. Ni le courant ni le corail ne font ça.',
  bell: 'Une cloche de navire, mangée par le corail. On devine encore quelques lettres : É M E R A U…',
  anchor: 'Une ancre coincée dans la passe. La même que celle du dériveur, au détail près : même rouille, même nœud sur l’organeau.',
};
const SECRET_NAME = { cairn: 'Le cairn du sommet', glyph: 'La pierre gravée', bottle: 'La bouteille à la mer', figure: 'La figure de proue', clam: 'Le bénitier à la perle', ring: 'Le cercle de pierres', bell: 'La cloche du navire', anchor: 'L’ancre de la passe' };
// rayon de découverte (m, en 3D depuis le corps) et façon d'y être : à terre, dans l'eau, ou les deux
const SECRET_R = { cairn: [3.2, 'land'], glyph: [3, 'land'], bottle: [2.6, 'any'], figure: [4, 'any'], clam: [5, 'dive'], ring: [6.5, 'water'], bell: [6, 'dive'], anchor: [6, 'dive'] };

function buildSecrets() {
  SECRETS.built = true;
  const S = secretSpots(), g = new THREE.Group(), parts = [], add = (geo, c, x, y, z) => { geo.translate(x, y, z); parts.push(colorize(geo.index ? geo.toNonIndexed() : geo, col(c))); };
  const stone = (s, sy = 0.7) => { const st = new THREE.DodecahedronGeometry(s, 0); st.scale(1, sy, 1); st.rotateY(R(0, TAU)); return st; };
  // ── cairn + boîte en fer
  { const c = S.cairn; let y = c.y - 0.1; for (let i = 0; i < 7; i++) { const s = lerp(0.42, 0.14, i / 6); add(stone(s, 0.62), T_BASALT[i % 3], c.x + R(-0.05, 0.05), y + s * 0.5, c.z + R(-0.05, 0.05)); y += s * 0.75; }
    const b = new THREE.BoxGeometry(0.26, 0.11, 0.17); b.rotateY(0.6); add(b, '#7a5a3e', c.x + 0.55, c.y + 0.05, c.z + 0.2); addColl(c.x, c.z, 0.5); }
  // ── pierre gravée : dalle de basalte inclinée, gravures en texture
  { const c = S.glyph, tex = canvasTex(256, 192, (cg, w, h) => {
      cg.fillStyle = '#5d5852'; cg.fillRect(0, 0, w, h); for (let i = 0; i < 300; i++) { cg.fillStyle = `rgba(${Math.random() < 0.5 ? '30,28,26' : '120,140,90'},${R(0.05, 0.25)})`; cg.fillRect(R(0, w), R(0, h), R(1, 6), R(1, 4)); }
      cg.strokeStyle = 'rgba(190,180,160,.55)'; cg.lineWidth = 3.5; cg.lineCap = 'round';
      const ell = (x, y, rx, ry) => { cg.beginPath(); cg.ellipse(x, y, rx, ry, 0, 0, TAU); cg.stroke(); };
      ell(58, 70, 26, 20); ell(58, 42, 8, 7); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { cg.beginPath(); cg.moveTo(58 + a * 20, 70 + b * 12); cg.lineTo(58 + a * 34, 70 + b * 22); cg.stroke(); }   // tortue
      cg.beginPath(); for (let k = 0; k < 90; k++) { const a = k * 0.2, r = k * 0.38; cg.lineTo(150 + Math.cos(a) * r, 62 + Math.sin(a) * r); } cg.stroke();   // spirale
      cg.beginPath(); cg.moveTo(30, 150); cg.bezierCurveTo(70, 128, 120, 132, 150, 148); cg.lineTo(168, 132); cg.moveTo(150, 148); cg.lineTo(170, 160); cg.moveTo(30, 150); cg.quadraticCurveTo(80, 170, 150, 148); cg.stroke();   // baleine
      cg.beginPath(); cg.moveTo(196, 170); cg.lineTo(238, 170); cg.lineTo(230, 178); cg.lineTo(203, 178); cg.closePath(); cg.moveTo(216, 170); cg.lineTo(216, 128); cg.lineTo(234, 164); cg.lineTo(216, 164); cg.stroke();   // petit voilier
    });
    const sm = lam({ color: 0x5d5852 }), slab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 0.42), [sm, sm, sm, sm, lam({ map: tex }), sm]);
    const [u0] = tLoc(c.x, c.z), [vx, vz] = tW(u0, tValleyW(u0)); slab.position.set(c.x, c.y + 0.4, c.z); slab.rotation.set(-0.35, Math.atan2(vx - c.x, vz - c.z), 0.08); slab.castShadow = slab.receiveShadow = true; g.add(slab); addColl(c.x, c.z, 0.8); }
  // ── bouteille à la mer
  { const c = S.bottle, bm = new THREE.MeshStandardMaterial({ color: 0x3f7a4a, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.75 });
    const pr = [[0, 0], [0.07, 0], [0.075, 0.02], [0.075, 0.2], [0.05, 0.25], [0.025, 0.28], [0.025, 0.34], [0, 0.34]].map(([r, y]) => new THREE.Vector2(r, y));
    const b = new THREE.Mesh(new THREE.LatheGeometry(pr, 12), bm); b.position.set(c.x, c.y + 0.05, c.z); b.rotation.set(Math.PI / 2 - 0.15, 0, R(0, TAU)); g.add(b);
    const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.024, 0.05, 8), lam({ color: 0xa8743c })); cork.position.y = 0.355; b.add(cork);
    const pap = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.14, 8), lam({ color: 0xe8dcc0 })); pap.position.y = 0.11; b.add(pap); }
  // ── figure de proue
  { const c = S.figure, fg = new THREE.Group(), wood = lam({ color: 0x7a5636 }, { vary: 0.15 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 1.9, 9), wood); body.position.y = 0.95; fg.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 9), lam({ color: 0xd8c0a0 }, { vary: 0.1 })); head.position.set(0, 2.02, 0.05); fg.add(head);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8, 0, TAU, 0, Math.PI * 0.6), wood); hair.position.copy(head.position).add(V(0, 0.03, -0.03)); hair.rotation.x = -0.4; fg.add(hair);
    const eyeM = lam({ color: 0x1aa070, emissive: 0x0a6040, emissiveIntensity: 0.25 }, { caus: false });
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), eyeM); e.position.set(s * 0.075, 2.05, 0.23); fg.add(e); }
    const arm = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.06, 6, 12, Math.PI), wood); arm.position.set(0, 1.55, 0.12); arm.rotation.set(0, 0, Math.PI); fg.add(arm);
    const scroll = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.07, 6, 14, Math.PI * 1.5), lam({ color: 0x8a6a30 })); scroll.position.set(0, 0.2, 0.3); scroll.rotation.y = Math.PI / 2; fg.add(scroll);
    fg.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    fg.position.set(c.x, c.y - 0.55, c.z); fg.rotation.set(1.05, c.a + Math.PI + 0.5, 0.25); g.add(fg); addColl(c.x, c.z, 0.7); }
  // ── bénitier géant et sa perle
  { const c = S.clam, cg = new THREE.Group(), shellC = '#8e8676', mantleC = '#2a6a8a';
    const shell = (up) => { const s = new THREE.SphereGeometry(0.75, 20, 8, 0, TAU, 0, Math.PI / 2); const p = s.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), r = Math.hypot(x, z); p.setY(i, p.getY(i) * 0.5 + Math.sin(a * 6) * 0.06 * r); p.setZ(i, z * 0.62); } s.computeVertexNormals();
      if (!up) s.rotateX(Math.PI); return colorize(s.toNonIndexed(), col(shellC)); };
    const bot = new THREE.Mesh(shell(false), lam({ vertexColors: true }, { vary: 0.2 })); cg.add(bot);
    const mant = new THREE.Mesh(new THREE.CircleGeometry(0.68, 24), lam({ color: 0x3a8ab0, side: THREE.DoubleSide })); mant.rotation.x = -Math.PI / 2; mant.scale.y = 0.6; mant.position.y = -0.02; cg.add(mant);
    const hinge = new THREE.Group(); hinge.position.set(0, 0, -0.46); cg.add(hinge);
    const top = new THREE.Mesh(shell(true), bot.material); top.position.set(0, 0, 0.46); hinge.add(top);
    const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), new THREE.MeshStandardMaterial({ color: 0x9fe8c0, emissive: 0x2ad890, emissiveIntensity: 0.6, roughness: 0.15 })); pearl.position.set(0, 0.07, 0.05); cg.add(pearl);
    void mantleC; cg.traverse(o => { if (o.isMesh) o.castShadow = true; });
    cg.position.set(c.x, c.y + 0.28, c.z); cg.rotation.y = R(0, TAU); g.add(cg); SECRETS.clam = hinge; SECRETS.pearl = pearl; addSph(c.x, c.y + 0.2, c.z, 0.8); }
  // ── cercle de douze pierres
  { const c = S.ring; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, x = c.x + Math.cos(a) * 3.6, z = c.z + Math.sin(a) * 3.6, h = procH(x, z), s = 0.42;
      const st = new THREE.CylinderGeometry(s * 0.7, s, 0.9, 6); st.rotateY(R(0, 1)); add(st, T_BASALT[i % 3], x, h + 0.35, z); } }
  // ── cloche couverte de corail, couchée sur le tombant
  { const c = S.bell, pr = [[0, 0.62], [0.08, 0.62], [0.12, 0.58], [0.16, 0.45], [0.2, 0.25], [0.28, 0.06], [0.32, 0], [0.3, -0.02], [0, -0.02]].map(([r, y]) => new THREE.Vector2(r, y));
    const bell = new THREE.Mesh(new THREE.LatheGeometry(pr, 16), lam({ color: 0x5a7a5a }, { vary: 0.35 })); bell.position.set(c.x, c.y + 0.28, c.z); bell.rotation.set(Math.PI / 2 - 0.3, 0, R(0, TAU)); bell.castShadow = true; g.add(bell);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.02, 6, 10), bell.material); ring.position.y = 0.66; bell.add(ring);
    for (let i = 0; i < 10; i++) { const s = new THREE.SphereGeometry(R(0.03, 0.07), 6, 4); const a = R(0, TAU), y = R(0.05, 0.5); s.translate(Math.cos(a) * 0.2, y, Math.sin(a) * 0.2); const m = new THREE.Mesh(s, lam({ color: ['#e0604a', '#e8a040', '#c050a0', '#f0e0b0'][i % 4] })); bell.add(m); } }
  // ── l'ancre du dériveur, coincée dans la passe
  { const c = S.anchor, an = makeAnchor(); an.position.set(c.x, c.y + 0.15, c.z); an.rotation.set(Math.PI / 2 - 0.2, R(0, TAU), 0.3); g.add(an); }
  if (parts.length) { const m = new THREE.Mesh(mergeNI(parts.map(p => { if (p.attributes.uv) p.deleteAttribute('uv'); return p; })), lam({ vertexColors: true }, { vary: 0.2 })); m.castShadow = m.receiveShadow = true; g.add(m); }
  scene.add(g);
  SECRETS.list = Object.keys(SECRET_TXT).map(id => ({ id, ...S[id] }));
}
const _sp = V();
function updateSecrets(dt, t) {
  if (!TROPA.near) return;
  if (!SECRETS.built) buildSecrets();
  const dive = P.mode === 'dive' || P.mode === 'black', body = dive ? _sp.copy(diver.root.position) : _sp.set(P.x, P.y, P.z), wet = P.mode !== 'walk';
  // le bénitier s'entrouvre quand on approche, la perle respire
  if (SECRETS.clam) { const c = SECRETS.list.find(s => s.id === 'clam'), d = Math.hypot(body.x - c.x, body.y - c.y, body.z - c.z), want = dive && d < 8 ? 0.55 : 0.1;
    SECRETS.clam.rotation.x += (-want - SECRETS.clam.rotation.x) * Math.min(1, dt * 1.2); SECRETS.pearl.material.emissiveIntensity = 0.45 + 0.3 * Math.sin(t * 1.3); }
  for (const s of SECRETS.list) {
    if (SECRETS.found.has(s.id)) continue;
    const [r, how] = SECRET_R[s.id];
    if (how === 'land' && wet || how === 'dive' && !dive || how === 'water' && !wet) continue;
    if (Math.hypot(body.x - s.x, body.y - s.y, body.z - s.z) > r) continue;
    SECRETS.found.add(s.id); try { localStorage.setItem('escale.secrets', JSON.stringify([...SECRETS.found])); } catch (e) {}
    const n = SECRETS.found.size;
    toast(SECRET_TXT[s.id] + `  ✦ ${n}/${SECRET_N}`, 9); audio.secret();
    if (n === SECRET_N) setTimeout(() => toast('L’île Émeraude a livré tous ses secrets… vraiment tous ?', 6), 9500);
    break;
  }
}

// ──── 07-faune.js
// ════════════════════════════════════════════════════════════════════
//  Faune : bancs de poissons (saupes, castagnoles, sars, barracudas, girelles, corbs, sardines, bogues, loups),
//  mérous et serrans solitaires, gabians. Autour de l'île Émeraude : fusiliers, chirurgiens, carangues,
//  poissons-papillons et perroquets. Aussi : dorades, oblades, mulets, rougets, labres, dentis, sérioles,
//  thons, saint-pierre et, rarement, un poisson-lune.
//  En plus des bancs attachés à Calanquière, une réserve de bancs et de poissons seuls suit le joueur partout :
//  quand l'un d'eux est loin derrière, il réapparaît plus loin devant, sur un fond qui convient à son espèce.
//  Le serran écriture est curieux : il vient voir le plongeur au lieu de s'écarter.
//  Chaque banc suit un centre qui se promène autour de son coin ; chaque poisson rejoint sa place dans le banc
//  avec de l'inertie et s'écarte du plongeur qui approche.
// ════════════════════════════════════════════════════════════════════
// poisson orienté vers +z ; couleur selon (y, z) normalisés (y / h, z / len, x / w)
// Silhouette par espèce (o) : un corps lissé par anneaux (profil de dos et de ventre, front plus ou moins abrupt,
// pédoncule fin), une caudale à sa forme (fourchue, en croissant, tronquée, ronde, ou le « clavus » du poisson-lune),
// dorsales (épineuses en dents de scie ou molles en faucille), anale, pectorales, pelviennes, yeux cerclés.
// Les nageoires sont des voiles doubles (une face de chaque côté) ; leur bord prend la couleur edge si l'espèce en a une.
//  m : place de la plus grande hauteur (0 = pédoncule, 1 = museau) · ped : hauteur du pédoncule (part de h)
//  q : forme de la tête (1,3 pointue … 3 très ronde) · drop : museau abaissé (front bombé) · arch : dos plus voûté que le ventre
//  tail : 'fork' | 'lunate' | 'trunc' | 'round' | 'clavus' · tl / ts : longueur (part de len) et demi-envergure (part de h)
//  dors : [{ a, b, h, rear, spines, sweep }] (a → b le long du dos) · anal : idem sous le ventre · pec / pel : taille des paires
//  finC / finK : teinte des nageoires · edge / edgeK : liseré · eye / eyeC : taille et couleur de l'iris · finlets, barbels
function fishGeo(len, h, w, paint, lo, o = {}) {
  const O = { m: 0.55, ped: 0.2, q: 2, drop: 0.12, arch: 0.08, tail: 'fork', tl: 0.26, ts: 0.72, fork: 1, pec: 0.15, pel: 0.05, eye: 1, eyeS: 0.84,
    dors: [{ a: 0.3, b: 0.74, h: 0.32, rear: 0.45 }], anal: { a: 0.16, b: 0.36, h: 0.24, rear: 0.5 }, ...o };
  const Z0 = -0.42 * len, Z1 = 0.55 * len, H = h / 2;
  const zOf = s => lerp(Z0, Z1, s);
  const fP = (s, ped) => s < O.m ? ped + (1 - ped) * Math.pow(Math.sin(s / O.m * Math.PI / 2), 1.15) : Math.pow(Math.max(0, 1 - Math.pow((s - O.m) / (1 - O.m), O.q)), 1 / O.q);
  const yc = s => -O.drop * H * smooth(O.m, 1, s);
  const top = s => fP(s, O.ped) * H * (1 + O.arch), bot = s => fP(s, O.ped) * H * (1 - O.arch), hw = s => fP(s, O.ped * 0.55) * w / 2;
  const yTop = s => yc(s) + top(s), yBot = s => yc(s) - bot(s);
  const parts = [], c = new THREE.Color(), cE = new THREE.Color();
  const paintAt = (x, y, z) => { paint(c, y / h, z / len, x / w); return c; };
  // ── corps
  { const NR = lo ? 10 : 16, NS = lo ? 8 : 12, pos = [], col = [], idx = [], gill = 0.79;
    const ss = []; for (let i = 0; i < NR; i++) { const u = i / (NR - 1); ss.push(Math.min(0.985, 1 - Math.pow(1 - u, 1.25))); }
    if (!lo) { let k = 0, d = 9; ss.forEach((s, i) => { if (Math.abs(s - gill) < d) { d = Math.abs(s - gill); k = i; } }); ss[k] = gill; }
    for (const s of ss) for (let k = 0; k < NS; k++) {
      const a = k / NS * TAU, sn = Math.sin(a), cs = Math.cos(a);
      const x = cs * hw(s), y = yc(s) + (sn > 0 ? sn * top(s) : sn * bot(s)), z = zOf(s);
      pos.push(x, y, z); paintAt(x, y, z);
      if (s === gill && !lo) c.multiplyScalar(0.86);
      if (s > 0.93 && sn < 0.2 && sn > -0.6) c.multiplyScalar(0.75);   // commissure de la bouche
      col.push(c.r, c.g, c.b);
    }
    const tip = pos.length / 3; { const z = Z1 + 0.012 * len, y = yc(1) - 0.02 * h; pos.push(0, y, z); paintAt(0, y, z).multiplyScalar(0.8); col.push(c.r, c.g, c.b); }
    const back = pos.length / 3; { const y = yc(0), z = Z0 - 0.015 * len; pos.push(0, y, z); paintAt(0, y, z); col.push(c.r, c.g, c.b); }
    for (let i = 0; i < NR - 1; i++) for (let k = 0; k < NS; k++) { const k2 = (k + 1) % NS, A = i * NS + k, B = i * NS + k2, Cq = A + NS, D = B + NS; idx.push(A, B, Cq, B, D, Cq); }
    for (let k = 0; k < NS; k++) { const k2 = (k + 1) % NS; idx.push((NR - 1) * NS + k2, tip, (NR - 1) * NS + k); idx.push(k, back, k2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    parts.push(g); }
  // ── nageoires : contour 2D (u, v, bord ?) → 3D par map(u, v) ; deux faces opposées
  const fin = (pts, map, spec = {}) => {
    const v2 = pts.map(p => new THREE.Vector2(p[0], p[1])); if (THREE.ShapeUtils.isClockWise(v2)) { v2.reverse(); pts = pts.slice().reverse(); }
    const tris = THREE.ShapeUtils.triangulateShape(v2, []), pos = [], col = [], idx = [], n = pts.length;
    for (let side = 0; side < 2; side++) for (const p of pts) {
      const P3 = map(p[0], p[1]), off = side ? -1 : 1; pos.push(P3.x + (spec.nx || 0) * off * 0.0015 * len, P3.y, P3.z);
      if (spec.c) c.set(spec.c); else { const B = map(p[0], spec.baseV ?? 0); paintAt(B.x, B.y, B.z); if (O.finC) c.lerp(C(O.finC), O.finK ?? 0.5); }
      if (p[2] && (spec.edge || O.edge)) c.lerp(cE.set(spec.edge || O.edge), spec.edgeK ?? O.edgeK ?? 0.7);
      else if (p[2] && !spec.c) c.multiplyScalar(0.92);
      col.push(c.r, c.g, c.b);
    }
    for (const t of tris) { idx.push(t[0], t[1], t[2]); idx.push(n + t[0], n + t[2], n + t[1]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    parts.push(g);
  };
  const midYZ = (zz, yy) => V(0, yy, zz);
  // caudale : (z, y) en mètres, base au pédoncule
  { const pz = Z0 + 0.03 * len, ph = Math.max(top(0), 0.03 * h) * 0.92, pb = Math.max(bot(0), 0.03 * h) * 0.92, y0 = yc(0), Lt = O.tl * len, Ht = O.ts * h, z0 = Z0;
    const f = O.fork; let P;
    if (O.tail === 'fork') P = [[pz, y0 + ph], [z0 - Lt, y0 + Ht, 1], [z0 - Lt * 0.86, y0 + Ht * 0.62, 1], [z0 - Lt * (1 - 0.55 * f) , y0, 1], [z0 - Lt * 0.86, y0 - Ht * 0.62, 1], [z0 - Lt, y0 - Ht, 1], [pz, y0 - pb]];
    else if (O.tail === 'lunate') P = [[pz, y0 + ph], [z0 - Lt * 0.55, y0 + Ht * 0.55, 1], [z0 - Lt, y0 + Ht, 1], [z0 - Lt * 0.72, y0 + Ht * 0.58, 1], [z0 - Lt * 0.42, y0, 1], [z0 - Lt * 0.72, y0 - Ht * 0.58, 1], [z0 - Lt, y0 - Ht, 1], [z0 - Lt * 0.55, y0 - Ht * 0.55, 1], [pz, y0 - pb]];
    else if (O.tail === 'trunc') P = [[pz, y0 + ph], [z0 - Lt * 0.96, y0 + Ht, 1], [z0 - Lt, y0 + Ht * 0.45, 1], [z0 - Lt * (0.92 - 0.06 * f), y0, 1], [z0 - Lt, y0 - Ht * 0.45, 1], [z0 - Lt * 0.96, y0 - Ht, 1], [pz, y0 - pb]];
    else if (O.tail === 'clavus') { P = [[pz, y0 + ph]]; for (let i = 0; i <= 8; i++) { const a = Math.PI / 2 - i / 8 * Math.PI; P.push([z0 - Lt * (0.55 + 0.45 * Math.cos(a)) - (i % 2) * Lt * 0.18, y0 + Math.sin(a) * Ht, 1]); } P.push([pz, y0 - pb]); }
    else P = [[pz, y0 + ph], [z0 - Lt * 0.55, y0 + Ht * 0.92, 1], [z0 - Lt * 0.9, y0 + Ht * 0.6, 1], [z0 - Lt, y0, 1], [z0 - Lt * 0.9, y0 - Ht * 0.6, 1], [z0 - Lt * 0.55, y0 - Ht * 0.92, 1], [pz, y0 - pb]];
    fin(P, midYZ, { baseV: y0, c: O.tailC }); }
  // dorsales et anale : base le long du dos (ou du ventre), bord libre en dents de scie (épineuse) ou en faucille
  const longFin = (F, up) => {
    const ed = s => up ? yTop(s) - 0.03 * h : yBot(s) + 0.03 * h, sg = up ? 1 : -1, Hf = F.h * h, rear = F.rear ?? 0.45, sw = (F.sweep ?? 0.35) * Hf;
    const hAt = u => Hf * (u < 0.22 ? lerp(0.55, 1, u / 0.22) : lerp(1, rear, (u - 0.22) / 0.78));
    const P = [], nb = 4; for (let i = 0; i <= nb; i++) { const s = lerp(F.b, F.a, i / nb); P.push([zOf(s), ed(s)]); }   // base, de l'avant vers l'arrière
    const tp = []; const N = F.spines || (lo ? 3 : 5);
    for (let i = 0; i <= N; i++) { const u = i / N, s = lerp(F.b, F.a, u) , hh = hAt(u) * (F.spines && i % 2 ? 0.8 : 1); tp.push([zOf(s) - sw * Math.sin(Math.min(1, u * 1.5) * Math.PI / 2) * (1 - u * 0.4), ed(s) + sg * hh, 1]); }
    tp[tp.length - 1][0] = zOf(F.a) - sw * 0.35 - (F.trail ?? 0.04) * len;
    fin([...P, ...tp.reverse()], midYZ, { baseV: up ? yTop((F.a + F.b) / 2) - 0.12 * h : yBot((F.a + F.b) / 2) + 0.12 * h, edge: F.edge, c: F.c });
  };
  for (const F of O.dors || []) longFin(F, true);
  for (const F of [].concat(O.anal || []).filter(Boolean)) longFin(F, false);
  // pinnules (thons) : petits triangles jaunes entre la seconde dorsale et la queue
  if (O.finlets) for (let i = 0; i < O.finlets; i++) { const s = lerp(0.04, 0.27, i / (O.finlets - 1)), s2 = s + 0.025;
    for (const up of [1, -1]) { const e = s => up > 0 ? yTop(s) - 0.01 * h : yBot(s) + 0.01 * h; fin([[zOf(s2), e(s2)], [zOf(s) - 0.02 * len, e(s) + up * 0.07 * h, 1], [zOf(s), e(s)]], midYZ, { c: O.finletC || '#e8c040' }); } }
  // pectorales (et pelviennes) : une palette contre le flanc, tournée vers l'arrière et un peu vers le bas
  if (!lo || O.pecLo) for (const sx of [-1, 1]) {
    if (O.pec) { const s = 0.72, L = O.pec * len, W = Math.max(O.pec * 0.55 * len, 0.18 * h), bx = hw(s) * 0.8 * sx, by = yc(s) - bot(s) * 0.25, bz = zOf(s);
      const d1 = V(sx * 0.32, -0.15, -0.93).normalize(), d2 = V(0, 1, -0.15).normalize();
      fin([[0, -0.5, 0], [0.55, -0.42, 1], [1, -0.05, 1], [0.8, 0.28, 1], [0, 0.5, 0]], (u, v) => V(bx + d1.x * u * L + d2.x * v * W, by + d1.y * u * L + d2.y * v * W, bz + d1.z * u * L + d2.z * v * W), { nx: sx }); }
    if (O.pel) { const s = 0.62, L = O.pel * len, W = L * 0.45, bx = hw(s) * 0.35 * sx, by = yBot(s) + 0.02 * h, bz = zOf(s);
      const d1 = V(sx * 0.22, -0.35, -0.91).normalize(), d2 = V(0, 0, 1);
      fin([[0, -0.5, 0], [1, -0.1, 1], [0.6, 0.4, 1], [0, 0.5, 0]], (u, v) => V(bx + d1.x * u * L, by + d1.y * u * L, bz + d1.z * u * L + v * W), { nx: sx }); }
  }
  // barbillons (rougets) : deux fils sous le menton
  if (O.barbels) for (const sx of [-1, 1]) { const s = 0.96, x = sx * hw(s) * 0.5, y = yBot(s), z = zOf(s);
    fin([[0, 0], [0.004 * len, 0], [-0.03 * len, -0.13 * len, 1]], (u, v) => V(x, y + v, z - u - 0.0), { c: O.barbels }); }
  // yeux : iris cerclé + pupille, un peu enfoncés dans la tête
  { const s = O.eyeS, r = O.eye * Math.min(0.03 * len, 0.18 * h), ey = yc(s) + top(s) * 0.3, ex = hw(s) * 0.93, ez = zOf(s);
    for (const sx of [-1, 1]) {
      const iris = new THREE.SphereGeometry(r, lo ? 5 : 7, lo ? 3 : 5); iris.deleteAttribute('uv'); iris.scale(0.45, 1, 1).translate(sx * (ex - r * 0.1), ey, ez);
      const pup = new THREE.SphereGeometry(r * 0.62, lo ? 5 : 6, lo ? 3 : 4); pup.deleteAttribute('uv'); pup.scale(0.4, 1, 1).translate(sx * (ex + r * 0.12), ey, ez + r * 0.04);
      for (const [g, cc] of [[iris, O.eyeC || '#c8c0a0'], [pup, '#07080a']]) { c.set(cc); const a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); parts.push(g); }
    } }
  return mergeGeometries(parts);
}
const SPECIES = {
  saupe: { geo: () => fishGeo(0.32, 0.11, 0.05, (c, y, z) => { c.set('#c9ced0').lerp(C('#6d7b80'), smooth(0.1, 0.45, y)); if (Math.abs(Math.sin(y * 34)) > 0.75 && Math.abs(y) < 0.4) c.lerp(C('#e3b23c'), 0.7); }, false, { m: 0.55, ped: 0.2, q: 2.2, drop: 0.12, ts: 0.68, dors: [{ a: 0.3, b: 0.76, h: 0.3, rear: 0.5, spines: 9 }], eyeC: '#e8b830', finC: '#8a969c', finK: 0.3 }), n: 44, speed: 0.6, depth: [-9, -2.5] },
  castagnole: { geo: () => fishGeo(0.13, 0.06, 0.025, (c, y) => c.set('#4a3f45').lerp(C('#2b2a33'), smooth(0, 0.4, y)), false, { m: 0.55, ped: 0.18, q: 2.2, drop: 0.14, tl: 0.32, ts: 0.85, fork: 1.25, dors: [{ a: 0.24, b: 0.76, h: 0.36, rear: 0.55, spines: 9 }], anal: { a: 0.14, b: 0.36, h: 0.32, rear: 0.6 }, eyeC: '#6a6070' }), n: 90, speed: 0.5, depth: [-18, -4], blue: 0.15 },
  sar: { geo: () => fishGeo(0.26, 0.13, 0.04, (c, y, z) => { c.set('#d7dadb').lerp(C('#8c9396'), smooth(0.1, 0.45, y)); if (Math.abs(Math.sin(z * 15)) > 0.88 && z < 0.3) c.lerp(C('#2a2c30'), 0.75); if (z < -0.33 && z > -0.41) c.set('#1d1e22'); }, false, { m: 0.55, ped: 0.18, q: 2.3, drop: 0.24, arch: 0.12, ts: 0.7, dors: [{ a: 0.26, b: 0.76, h: 0.32, rear: 0.45, spines: 11 }], pec: 0.2, finC: '#9aa0a4', finK: 0.3 }), n: 10, speed: 0.8, depth: [-12, -2], bottom: true },
  barracuda: { geo: () => fishGeo(0.85, 0.11, 0.06, (c, y) => c.set('#c7d0d6').lerp(C('#5f6f7c'), smooth(0, 0.4, y)), false, { m: 0.45, ped: 0.32, q: 1.35, drop: -0.02, arch: 0.02, tl: 0.2, ts: 0.85, dors: [{ a: 0.53, b: 0.6, h: 0.42, rear: 0.4, spines: 5 }, { a: 0.18, b: 0.27, h: 0.38, rear: 0.45 }], anal: { a: 0.17, b: 0.26, h: 0.32 }, pec: 0.08, eyeS: 0.8, eyeC: '#d8d0a8' }), n: 22, speed: 0.9, depth: [-28, -14] },
  girelle: { geo: () => fishGeo(0.16, 0.045, 0.025, (c, y, z) => { c.set('#3d9b7c'); if (Math.abs(Math.sin(z * 22 + y * 8)) > 0.7) c.lerp(C('#e57a3c'), 0.6); }, false, { m: 0.5, ped: 0.32, q: 1.6, drop: 0.05, arch: 0.04, tail: 'trunc', tl: 0.18, ts: 0.55, dors: [{ a: 0.18, b: 0.78, h: 0.22, rear: 0.9 }], anal: { a: 0.12, b: 0.42, h: 0.2, rear: 0.9 }, pec: 0.14, eyeC: '#e05a3a' }), n: 5, speed: 1.0, depth: [-8, -2], bottom: true },
  // corb : haut, brun doré, ventre et nageoires sombres liserés de blanc ; en petits groupes presque immobiles dans l'ombre
  corb: { geo: () => fishGeo(0.36, 0.16, 0.06, (c, y, z) => { c.set('#c4a060').lerp(C('#5a4428'), smooth(-0.1, 0.45, y)); if (y < -0.3) c.lerp(C('#2a2018'), 0.8); if (y < -0.44) c.set('#e8e2d4'); if (z < -0.5) { c.set('#2c241c'); if (z < -0.68) c.set('#e8e2d4'); } }, false, { m: 0.55, ped: 0.24, q: 2.1, drop: 0.3, arch: 0.18, tail: 'trunc', tl: 0.22, ts: 0.62, dors: [{ a: 0.5, b: 0.74, h: 0.42, rear: 0.35, spines: 7 }, { a: 0.18, b: 0.48, h: 0.3, rear: 0.7 }], anal: { a: 0.14, b: 0.3, h: 0.32, rear: 0.6, edge: '#f0ece0' }, pec: 0.16, pel: 0.12, finC: '#2a2018', finK: 0.55, edge: '#e8e2d4', edgeK: 0.25, eyeC: '#d8b060' }), n: 6, speed: 0.15, depth: [-25, -4], bottom: true },
  // serran écriture : beige à bandes brunes, « écriture » bleue sur la tête, tache bleue au ventre ; seul, curieux
  serran: { geo: () => fishGeo(0.22, 0.075, 0.035, (c, y, z, x) => { c.set('#d2b07c'); if (Math.sin(z * 30) > 0.45 && z < 0.3) c.lerp(C('#6a4628'), 0.7); if (z > 0.22 && Math.sin(z * 90 + y * 60) * Math.sin(y * 70 - z * 30) > 0.25) c.set('#3a68c8'); if (y < -0.15 && Math.abs(z) < 0.12) c.lerp(C('#3050c0'), 0.7); if (y < -0.4) c.set('#f0e4cc'); }, false, { m: 0.55, ped: 0.28, q: 1.9, drop: 0.08, arch: 0.06, tail: 'trunc', tl: 0.22, ts: 0.6, dors: [{ a: 0.24, b: 0.76, h: 0.32, rear: 0.7, spines: 11 }], anal: { a: 0.14, b: 0.32, h: 0.28, rear: 0.7 }, pec: 0.18, eye: 1.15, eyeC: '#c86a3a', finC: '#c8a070', finK: 0.3 }), n: 1, speed: 0.35, depth: [-15, -2], bottom: true, curious: true },
  // sardines : grands bancs serrés en pleine eau, dos bleu, flancs argentés (géométrie légère : ils sont des centaines)
  sardine: { geo: () => fishGeo(0.15, 0.04, 0.022, (c, y) => { c.set('#dfe7ea').lerp(C('#2f5f86'), smooth(0.05, 0.35, y)); if (y < -0.25) c.set('#f4f7f8'); }, true, { m: 0.55, ped: 0.22, q: 1.8, drop: 0.02, arch: 0.02, tl: 0.24, ts: 0.65, dors: [{ a: 0.46, b: 0.6, h: 0.32, rear: 0.4 }], anal: null, pec: 0, eyeS: 0.86, eyeC: '#d0d8dc' }), n: 150, speed: 1.1, depth: [-18, -3], rad: 4.5 },
  // bogues : fuselées, argent jaunâtre à fines lignes dorées
  bogue: { geo: () => fishGeo(0.22, 0.06, 0.03, (c, y, z) => { c.set('#c8c6a8').lerp(C('#7a8460'), smooth(0.1, 0.45, y)); if (Math.abs(Math.sin(y * 40)) > 0.85 && Math.abs(y) < 0.35) c.lerp(C('#d8b84a'), 0.6); }, true, { m: 0.52, ped: 0.24, q: 1.8, drop: 0.04, arch: 0.03, ts: 0.65, dors: [{ a: 0.3, b: 0.72, h: 0.26, rear: 0.5 }], anal: { a: 0.15, b: 0.34, h: 0.2 }, eye: 1.3, eyeC: '#d8d0a0' }), n: 45, speed: 0.8, depth: [-14, -3] },
  // loups (bars) : gris argenté, dos sombre, petits groupes qui patrouillent
  loup: { geo: () => fishGeo(0.6, 0.15, 0.07, (c, y) => { c.set('#cfd4d6').lerp(C('#4f5a62'), smooth(0, 0.42, y)); }, false, { m: 0.52, ped: 0.26, q: 1.7, drop: 0.05, arch: 0.05, tail: 'trunc', fork: 2, tl: 0.22, ts: 0.62, dors: [{ a: 0.55, b: 0.72, h: 0.36, rear: 0.25, spines: 7 }, { a: 0.24, b: 0.47, h: 0.28, rear: 0.5 }], anal: { a: 0.15, b: 0.3, h: 0.26 }, pec: 0.13, finC: '#7a868e', finK: 0.3 }), n: 5, speed: 0.7, depth: [-15, -2] },
  // ── Émeraude ── fusiliers : bleus à dos et queue jaunes, en nuées au-dessus du récif
  fusilier: { geo: () => fishGeo(0.2, 0.06, 0.03, (c, y, z) => { c.set('#3f7fd8').lerp(C('#a9c8f0'), smooth(-0.05, -0.4, y)); if (y > 0.18 && z < 0.2) c.set('#f2c838'); if (z < -0.45) c.set('#f2c838'); }, true, { m: 0.52, ped: 0.2, q: 1.9, drop: 0.04, tl: 0.26, ts: 0.75, fork: 1.2, dors: [{ a: 0.3, b: 0.7, h: 0.24, rear: 0.5 }], anal: { a: 0.15, b: 0.33, h: 0.2 } }), n: 110, speed: 1.0, depth: [-20, -3], rad: 4 },
  // chirurgiens : hauts, bleu profond, queue jaune
  chirurgien: { geo: () => fishGeo(0.22, 0.13, 0.03, (c, y, z) => { c.set('#1f3fa8').lerp(C('#14246a'), smooth(0, 0.45, y)); if (z < -0.42) c.set('#f6d23a'); if (z > 0.3 && Math.abs(y) < 0.1) c.lerp(C('#0c1440'), 0.5); }, false, { m: 0.52, ped: 0.22, q: 2.6, drop: 0.22, arch: 0.05, tail: 'lunate', tl: 0.22, ts: 0.7, dors: [{ a: 0.14, b: 0.8, h: 0.2, rear: 1 }], anal: { a: 0.12, b: 0.56, h: 0.2, rear: 1 }, pec: 0.16, finC: '#14246a', finK: 0.5, edge: '#5a8ae8', edgeK: 0.5, eyeC: '#2a3a7a', tailC: '#f6d23a' }), n: 26, speed: 0.6, depth: [-10, -1.5], bottom: true },
  // carangues : argent bleuté, grandes, en banc tournant au tombant
  carangue: { geo: () => fishGeo(0.7, 0.26, 0.07, (c, y) => { c.set('#d4dde2').lerp(C('#4a6a86'), smooth(0.05, 0.4, y)); if (y < -0.3) c.set('#eef2f2'); }, false, { m: 0.55, ped: 0.1, q: 2.3, drop: 0.3, arch: 0.12, tail: 'lunate', tl: 0.3, ts: 0.9, dors: [{ a: 0.56, b: 0.66, h: 0.16, rear: 0.5, spines: 5 }, { a: 0.18, b: 0.52, h: 0.42, rear: 0.12, sweep: 0.6 }], anal: { a: 0.16, b: 0.44, h: 0.36, rear: 0.12, sweep: 0.6 }, pec: 0.3, eyeC: '#e0d8b0', finC: '#5a6a80', finK: 0.4 }), n: 24, speed: 0.9, depth: [-30, -8], rad: 3.2 },
  // poissons-papillons : jaunes, bande noire sur l'œil, par deux ou trois près du fond
  papillon: { geo: () => fishGeo(0.13, 0.11, 0.02, (c, y, z) => { c.set('#f6d438'); if (z > 0.18 && z < 0.3) c.set('#1c1c22'); if (z < -0.3 && y > 0) c.set('#f2f0e6'); }, false, { m: 0.5, ped: 0.3, q: 1.6, drop: 0.12, tail: 'trunc', tl: 0.16, ts: 0.42, dors: [{ a: 0.12, b: 0.78, h: 0.26, rear: 1.1, sweep: 0.2, spines: 11 }], anal: { a: 0.1, b: 0.5, h: 0.24, rear: 1.1, sweep: 0.2 }, pec: 0.16, pel: 0.12, eyeS: 0.8 }), n: 3, speed: 0.4, depth: [-8, -1.5], bottom: true },
  // perroquets : turquoise et rose, broutent le corail
  perroquet: { geo: () => fishGeo(0.45, 0.17, 0.08, (c, y, z, x) => { c.set('#2fb3a4').lerp(C('#1f7f8a'), smooth(0, 0.45, y)); if (Math.sin(z * 26 + y * 12) > 0.6) c.lerp(C('#e88aa8'), 0.55); if (z > 0.35) c.lerp(C('#e88aa8'), 0.4); }, false, { m: 0.5, ped: 0.32, q: 3, drop: 0.06, arch: 0.04, tail: 'lunate', tl: 0.22, ts: 0.6, dors: [{ a: 0.18, b: 0.78, h: 0.18, rear: 0.9 }], anal: { a: 0.14, b: 0.4, h: 0.18, rear: 0.9 }, pec: 0.16, finC: '#e88aa8', finK: 0.35, edge: '#2a8ad0', edgeK: 0.5 }), n: 4, speed: 0.35, depth: [-10, -2], bottom: true },
  // ── espèces ajoutées
  // dorade royale : argent, front doré entre les yeux, tache sombre à l'opercule ; petits groupes près du fond
  dorade: { geo: () => fishGeo(0.4, 0.16, 0.06, (c, y, z) => { c.set('#d6dadb').lerp(C('#7d8a90'), smooth(0.05, 0.45, y)); if (Math.abs(Math.sin(y * 30)) > 0.9 && Math.abs(y) < 0.35) c.lerp(C('#a8b0b4'), 0.5); if (z > 0.36 && z < 0.42 && y > -0.05) c.set('#e8b838'); if (z > 0.26 && z < 0.3 && Math.abs(y) < 0.2) c.lerp(C('#2a2c30'), 0.7); }, false, { m: 0.55, ped: 0.18, q: 2.4, drop: 0.26, arch: 0.12, ts: 0.68, dors: [{ a: 0.26, b: 0.75, h: 0.3, rear: 0.45, spines: 11 }], pec: 0.16, finC: '#8a8a90', finK: 0.35 }), n: 6, speed: 0.5, depth: [-20, -3], bottom: true },
  // oblades : argentées, grosse tache noire bordée de blanc avant la queue ; bancs entre deux eaux
  oblade: { geo: () => fishGeo(0.22, 0.08, 0.035, (c, y, z) => { c.set('#d8dcdc').lerp(C('#76848c'), smooth(0.05, 0.42, y)); if (z < -0.3 && z > -0.43) c.set(z < -0.32 && z > -0.41 ? '#15161a' : '#f2f2ee'); }, true, { m: 0.55, ped: 0.2, q: 2.1, drop: 0.1, ts: 0.7, dors: [{ a: 0.3, b: 0.74, h: 0.3, rear: 0.45 }], eye: 1.3, eyeC: '#e0e0d8' }), n: 40, speed: 0.7, depth: [-10, -2] },
  // mulets : dos olive, flancs argent rayés de gris, juste sous la surface
  mulet: { geo: () => fishGeo(0.45, 0.1, 0.07, (c, y) => { c.set('#d0d4d0').lerp(C('#5e6a58'), smooth(0, 0.4, y)); if (y > -0.1 && Math.abs(Math.sin(y * 45)) > 0.85) c.lerp(C('#6a7270'), 0.5); }, false, { m: 0.5, ped: 0.3, q: 2.8, drop: 0.02, arch: 0.02, tail: 'fork', fork: 0.55, tl: 0.22, ts: 0.6, dors: [{ a: 0.56, b: 0.63, h: 0.34, rear: 0.5, spines: 5 }, { a: 0.26, b: 0.34, h: 0.28 }], anal: { a: 0.2, b: 0.3, h: 0.24 }, pec: 0.12, eyeS: 0.86 }), n: 14, speed: 0.6, depth: [-2.5, -0.8] },
  // rougets : roses à ligne jaune, barbillons qui fouillent le sable
  rouget: { geo: () => fishGeo(0.22, 0.07, 0.04, (c, y, z) => { c.set('#e89a8a').lerp(C('#c0504a'), smooth(0, 0.4, y)); if (Math.abs(y) < 0.06 && z < 0.35) c.lerp(C('#f0c840'), 0.75); if (y < -0.3) c.set('#f6e6dc'); }, false, { m: 0.55, ped: 0.26, q: 2.5, drop: 0.36, arch: 0.08, ts: 0.62, dors: [{ a: 0.52, b: 0.68, h: 0.4, rear: 0.3, spines: 7, c: null }, { a: 0.26, b: 0.43, h: 0.28 }], anal: { a: 0.18, b: 0.34, h: 0.24 }, barbels: '#f4e8c8', eyeS: 0.82, eye: 1.2, eyeC: '#e8c060' }), n: 5, speed: 0.4, depth: [-25, -3], bottom: true, bh: 0.35 },
  // labre merle : bleu-noir, seul, près des roches
  labre: { geo: () => fishGeo(0.3, 0.1, 0.05, (c, y, z) => { c.set('#2a3c5a').lerp(C('#12182a'), smooth(-0.1, 0.4, y)); if (z > 0.3) c.lerp(C('#3a6aa8'), 0.35); }, false, { m: 0.5, ped: 0.32, q: 1.9, drop: 0.08, arch: 0.05, tail: 'round', tl: 0.2, ts: 0.5, dors: [{ a: 0.18, b: 0.78, h: 0.22, rear: 0.9, spines: 13 }], anal: { a: 0.12, b: 0.4, h: 0.2, rear: 0.9 }, pec: 0.16, edge: '#3a6aa8', edgeK: 0.4 }), n: 1, speed: 0.4, depth: [-15, -2], bottom: true },
  // denti : grand, argent rosé semé de points bleus, chasse seul au bord des tombants
  denti: { geo: () => fishGeo(0.75, 0.24, 0.09, (c, y, z, x) => { c.set('#dcc8c8').lerp(C('#8a7a88'), smooth(0.05, 0.45, y)); if (y > -0.1 && Math.sin(z * 70) * Math.sin(y * 60 + x * 20) > 0.7) c.set('#4a7ac8'); }, false, { m: 0.55, ped: 0.2, q: 2.2, drop: 0.24, arch: 0.1, ts: 0.68, dors: [{ a: 0.26, b: 0.76, h: 0.26, rear: 0.5, spines: 11 }], pec: 0.2, finC: '#b8a0b0', finK: 0.3, eyeC: '#e0c8b8' }), n: 1, speed: 0.6, depth: [-30, -8] },
  // sérioles : dos olive, ligne jaune le long du flanc, ventre argent ; bancs rapides en pleine eau
  seriole: { geo: () => fishGeo(1.0, 0.22, 0.12, (c, y) => { c.set('#e2e6e4').lerp(C('#5a6a58'), smooth(0.08, 0.4, y)); if (Math.abs(y - 0.05) < 0.04) c.set('#e8c038'); }, false, { m: 0.55, ped: 0.12, q: 1.7, drop: 0.08, arch: 0.04, tl: 0.26, ts: 0.72, dors: [{ a: 0.6, b: 0.67, h: 0.12, rear: 0.6, spines: 5 }, { a: 0.18, b: 0.57, h: 0.3, rear: 0.2, sweep: 0.5 }], anal: { a: 0.16, b: 0.36, h: 0.22, rear: 0.2, sweep: 0.5 }, pec: 0.14, finC: '#a8a040', finK: 0.3 }), n: 10, speed: 1.0, depth: [-30, -6], rad: 3 },
  // thons rouges : dos bleu nuit, ventre argent, pinnules jaunes ; au large, en bancs qui passent vite
  thon: { geo: () => fishGeo(1.5, 0.38, 0.28, (c, y, z) => { c.set('#d8dee4').lerp(C('#14244a'), smooth(-0.05, 0.3, y)); if (z < -0.3 && z > -0.45 && Math.abs(y) > 0.3) c.set('#e8c040'); }, false, { m: 0.55, ped: 0.08, q: 1.65, drop: 0.05, arch: 0.04, tail: 'lunate', tl: 0.28, ts: 1.05, dors: [{ a: 0.55, b: 0.7, h: 0.22, rear: 0.3, spines: 7 }, { a: 0.33, b: 0.42, h: 0.36, rear: 0.1, sweep: 0.7 }], anal: { a: 0.3, b: 0.38, h: 0.32, rear: 0.1, sweep: 0.7 }, finlets: 7, pec: 0.2, eyeC: '#c8c8b0', finC: '#1a2a50', finK: 0.6 }), n: 16, speed: 1.4, depth: [-30, -5], rad: 4.5 },
  // saint-pierre : haut et plat, olive, grosse tache noire cerclée au milieu du flanc ; immobile, seul
  saintpierre: { geo: () => fishGeo(0.42, 0.32, 0.05, (c, y, z) => { c.set('#a8a078').lerp(C('#6a6448'), smooth(0, 0.45, y)); const r = Math.hypot(z * 1.2, y * 0.9); if (r < 0.09) c.set('#141410'); else if (r < 0.12) c.set('#e8e0c0'); }, false, { m: 0.5, ped: 0.22, q: 2.2, drop: 0.22, arch: 0.02, tail: 'round', tl: 0.18, ts: 0.32, dors: [{ a: 0.46, b: 0.8, h: 0.42, rear: 0.5, spines: 13, sweep: 0.5, trail: 0.1 }, { a: 0.14, b: 0.44, h: 0.16, rear: 0.7 }], anal: { a: 0.12, b: 0.42, h: 0.16, rear: 0.7 }, pec: 0.12, pel: 0.2, eye: 1.4, eyeS: 0.82, eyeC: '#d8c060', finC: '#6a6448', finK: 0.4 }), n: 1, speed: 0.12, depth: [-30, -8], bottom: true, bh: 1.4 },
  // poisson-lune : énorme disque gris, rare, flâne près de la surface
  poissonlune: { geo: () => fishGeo(1.5, 1.7, 0.3, (c, y, z) => { c.set('#c8ccd0').lerp(C('#6a7480'), smooth(0, 0.45, y)); if (noise(y * 6 + 3, z * 6) > 0.25) c.lerp(C('#e6e8e6'), 0.45); }, false, { m: 0.45, ped: 0.62, q: 2.3, drop: 0.04, arch: 0, tail: 'clavus', tl: 0.2, ts: 0.46, dors: [{ a: 0.03, b: 0.2, h: 0.5, rear: 0.7, sweep: 0.22 }], anal: { a: 0.03, b: 0.2, h: 0.5, rear: 0.7, sweep: 0.22 }, pec: 0.07, pel: 0, eye: 1.05, eyeS: 0.82, eyeC: '#a0a8b0' }), n: 1, speed: 0.2, depth: [-8, -1.5] },
  merou: { geo: () => fishGeo(0.9, 0.36, 0.22, (c, y, z, x) => { c.set('#6a4c3a').lerp(C('#3a2c26'), smooth(0, 0.45, y)); if (Math.sin(z * 30) * Math.sin(y * 25 + x * 10) > 0.5) c.lerp(C('#c9b48e'), 0.5); }, false, { m: 0.5, ped: 0.34, q: 2.2, drop: 0.02, arch: 0.12, tail: 'round', tl: 0.2, ts: 0.55, dors: [{ a: 0.2, b: 0.72, h: 0.22, rear: 1, spines: 13 }], anal: { a: 0.12, b: 0.32, h: 0.24, rear: 0.9 }, pec: 0.2, pel: 0.1, edge: '#c9a070', edgeK: 0.35, eyeC: '#a08050' }), n: 1, speed: 0.25, depth: [-26, -8], bottom: true },
};
const fishMat = lam({ vertexColors: true }, { fish: 1 });
const SCHOOLS = [], POOL = [];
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
    if (!home || (!opts.pool && waterH(home.x, home.z) - terrainH(home.x, home.z) < 1.2)) return null;   // jamais de banc posé sur la terre
    const S = SPECIES[sp], n = opts.n || S.n;
    const list = []; for (let i = 0; i < n; i++) list.push({ ox: R(-1, 1), oy: R(-0.5, 0.5), oz: R(-1, 1) });
    const sch = { sp, S, home, n, avoid: !!opts.avoid, fish: [], rad: opts.rad || S.rad || (sp === 'barracuda' ? 3 : sp === 'castagnole' ? 4 : 2.2) * Math.cbrt(n / 20 + 0.4), ph: R(0, TAU), roam: opts.roam || R(8, 18), c: V(home.x, 0, home.z), y: 0 };
    for (const o of list) sch.fish.push({ o, p: V(home.x + o.ox * 3, (home.h ?? -6) + 2, home.z + o.oz * 3), v: V(), s: R(0.85, 1.15) });
    SCHOOLS.push(sch); return sch;
  };
  // saupes et castagnoles dans la crique et le long des côtes, sars et girelles sur les roches
  const cove = { x: COVE.x - 6, z: COVE.z + 4, h: terrainH(COVE.x - 6, COVE.z + 4) };
  make('saupe', cove, { roam: 10 });
  make('castagnole', { x: COVE.x + 14, z: COVE.z - 22, h: terrainH(COVE.x + 14, COVE.z - 22) }, { roam: 8, n: 50 });
  make('sar', { x: COVE.x - 16, z: COVE.z - 6, h: terrainH(COVE.x - 16, COVE.z - 6) }, { roam: 7 });
  for (let i = 0; i < 16; i++) { const h = findHome(-9, -3, false); if (h) make('saupe', h); }
  for (let i = 0; i < 18; i++) { const h = findHome(-20, -5, true); if (h) make('castagnole', h); }
  for (let i = 0; i < 22; i++) { const h = findHome(-14, -3, true); if (h) make('sar', h); }
  for (let i = 0; i < 40; i++) { const h = findHome(-10, -2, true); if (h) make('girelle', h, { roam: 6 }); }
  // barracudas au large du phare, mérous à l'arche, à l'épave et sur quelques roches
  const ph = ISLETS[0]; make('barracuda', { x: ph.x - 40, z: ph.z + 30, h: terrainH(ph.x - 40, ph.z + 30) }, { roam: 22 });
  make('merou', { x: SITE.arch.x, z: SITE.arch.z, h: SITE.arch.y }, { roam: 4, rad: 1 });
  make('merou', { x: SITE.wreck.x + 3, z: SITE.wreck.z, h: SITE.wreck.y }, { roam: 4, rad: 1 });
  for (let i = 0; i < 12; i++) { const h = findHome(-26, -8, true); if (h) make('merou', h, { roam: 5, rad: 1 }); }
  make('merou', { x: CITY.x - 6, z: CITY.z + 4, h: CITY.floor }, { roam: 6, rad: 1 });
  // corbs sous l'arche et contre quelques roches, serrans un peu partout sur les roches
  make('corb', { x: SITE.arch.x, z: SITE.arch.z, h: SITE.arch.y }, { roam: 1.5, rad: 0.9, n: 8 });
  for (let i = 0; i < 16; i++) { const h = findHome(-22, -5, true); if (h) make('corb', h, { roam: 1.5, rad: 0.8, n: 4 + RI(0, 4) }); }
  for (let i = 0; i < 70; i++) { const h = findHome(-16, -2, true); if (h) make('serran', h, { roam: 3, rad: 0.5 }); }
  // en pleine eau : grands bancs de sardines, bogues, loups, plus de barracudas au large
  for (let i = 0; i < 16; i++) { const h = findHome(-30, -6, false); if (h) make('sardine', h, { roam: R(14, 26), n: RI(90, 180) }); }
  for (let i = 0; i < 14; i++) { const h = findHome(-16, -4, false); if (h) make('bogue', h, { roam: R(10, 18) }); }
  for (let i = 0; i < 12; i++) { const h = findHome(-18, -3, true); if (h) make('loup', h, { roam: R(10, 20), n: RI(3, 7) }); }
  for (let i = 0; i < 3; i++) { const h = findHome(-34, -16, false); if (h) make('barracuda', h, { roam: 20, n: RI(14, 26) }); }
  { const h = SITE.wreck; make('castagnole', { x: h.x - 4, z: h.z + 3, h: h.y }, { roam: 4, n: 70 }); make('sar', { x: h.x + 5, z: h.z - 2, h: h.y }, { roam: 5 }); }
  make('saupe', { x: SITE.arch.x + 6, z: SITE.arch.z - 5, h: SITE.arch.y }, { roam: 8 });
  make('sardine', { x: CITY.x, z: CITY.z - 20, h: CITY.floor }, { roam: 22, n: 160 });
  make('castagnole', { x: CITY.x + 8, z: CITY.z + 10, h: CITY.floor }, { roam: 6, n: 70 });
  // Kalankia : la cité engloutie grouille de vie (ruines = abris) : bancs au-dessus des colonnades, poissons de roche dans les murs
  { const cz = (sp, dx, dz, o) => make(sp, { x: CITY.x + dx, z: CITY.z + dz, h: CITY.floor }, o);
    cz('sardine', 12, 8, { roam: 16, n: 140 }); cz('castagnole', -10, -6, { roam: 7, n: 80 }); cz('castagnole', 4, 22, { roam: 6, n: 60 });
    cz('oblade', -14, 12, { roam: 10, n: 50 }); cz('saupe', 16, -10, { roam: 10, n: 40 }); cz('bogue', -4, -24, { roam: 14, n: 50 });
    cz('sar', -6, 4, { roam: 6, n: 12 }); cz('sar', 10, -16, { roam: 6, n: 9 }); cz('dorade', 2, -8, { roam: 8, n: 8 });
    cz('barracuda', -18, -18, { roam: 18, n: 20 }); cz('seriole', 20, 20, { roam: 22, n: 10 });
    cz('merou', 6, 6, { roam: 4, rad: 1 }); cz('merou', -8, 16, { roam: 4, rad: 1 }); cz('corb', -2, 10, { roam: 1.5, rad: 0.9, n: 7 }); cz('corb', 12, -4, { roam: 1.5, rad: 0.8, n: 5 });
    cz('denti', 0, 18, { roam: 14, rad: 0.5 }); cz('saintpierre', -12, -2, { roam: 1.5, rad: 0.5 }); cz('rouget', 8, -2, { roam: 5, rad: 1, n: 6 });
    for (let i = 0; i < 10; i++) cz('serran', R(-20, 20), R(-20, 20), { roam: 3, rad: 0.5 });
    for (let i = 0; i < 6; i++) cz('labre', R(-18, 18), R(-18, 18), { roam: 4, rad: 0.5 });
    for (let i = 0; i < 6; i++) cz('girelle', R(-16, 16), R(-16, 16), { roam: 5 }); }
  // Neptune : le colosse attire les bancs (ils tournent autour de lui, de la base à la couronne), poissons de roche au socle
  { const nz = (sp, a, d, o) => make(sp, { x: NEPT.x + Math.cos(a) * d, z: NEPT.z + Math.sin(a) * d, h: NEPT.floor }, { ...o, avoid: true });
    nz('sardine', 0, 13, { roam: 12, n: 220 }); nz('sardine', 2.2, 15, { roam: 14, n: 180 }); nz('sardine', 4.1, 11, { roam: 10, n: 160 });
    nz('castagnole', 0.6, 9, { roam: 6, n: 110 }); nz('castagnole', 2.9, 9, { roam: 6, n: 90 }); nz('castagnole', 5, 8, { roam: 5, n: 80 });
    nz('bogue', 1.4, 16, { roam: 12, n: 60 }); nz('oblade', 3.6, 14, { roam: 10, n: 55 }); nz('saupe', 5.5, 15, { roam: 10, n: 45 });
    nz('barracuda', 1, 20, { roam: 16, n: 26 }); nz('barracuda', 4.2, 22, { roam: 18, n: 20 }); nz('seriole', 2.5, 22, { roam: 22, n: 12 });
    nz('thon', 3.3, 26, { roam: 28 }); nz('carangue', 0.2, 18, { roam: 16, n: 14 }); nz('denti', 5.8, 12, { roam: 12, rad: 0.5 }); nz('denti', 2.6, 10, { roam: 10, rad: 0.5 });
    nz('sar', 0.9, 7, { roam: 5, n: 14 }); nz('sar', 3.9, 7, { roam: 5, n: 10 }); nz('dorade', 2, 9, { roam: 7, n: 9 });
    nz('merou', 0.3, 6.5, { roam: 3, rad: 1 }); nz('merou', 3.4, 6.5, { roam: 3, rad: 1 }); nz('corb', 1.8, 6.2, { roam: 1.5, rad: 0.9, n: 8 }); nz('corb', 4.8, 6.2, { roam: 1.5, rad: 0.8, n: 6 });
    nz('saintpierre', 5.2, 8, { roam: 1.5, rad: 0.5 }); nz('rouget', 1.2, 10, { roam: 5, rad: 1, n: 7 });
    for (let i = 0; i < 8; i++) nz('serran', R(0, TAU), R(5.5, 8), { roam: 2.5, rad: 0.5 });
    for (let i = 0; i < 5; i++) nz('labre', R(0, TAU), R(5.5, 8), { roam: 3, rad: 0.5 }); }
  // espèces ajoutées autour de Calanquière
  make('mulet', cove, { roam: 12 }); make('oblade', { x: COVE.x + 4, z: COVE.z - 12, h: terrainH(COVE.x + 4, COVE.z - 12) }, { roam: 9 });
  for (let i = 0; i < 12; i++) { const h = findHome(-10, -2, false); if (h) make('oblade', h, { roam: R(8, 14), n: RI(25, 55) }); }
  for (let i = 0; i < 8; i++) { const h = findHome(-4, -1.5, false); if (h) make('mulet', h, { roam: R(10, 18), n: RI(8, 18) }); }
  for (let i = 0; i < 12; i++) { const h = findHome(-20, -3, false); if (h) make('dorade', h, { roam: R(6, 12), n: RI(3, 9) }); }
  for (let i = 0; i < 14; i++) { const h = findHome(-22, -3, false); if (h) make('rouget', h, { roam: R(4, 8), rad: 1, n: RI(3, 7) }); }
  for (let i = 0; i < 26; i++) { const h = findHome(-14, -2, true); if (h) make('labre', h, { roam: 4, rad: 0.5 }); }
  for (let i = 0; i < 8; i++) { const h = findHome(-30, -10, true); if (h) make('denti', h, { roam: R(12, 20), rad: 0.5 }); }
  for (let i = 0; i < 4; i++) { const h = findHome(-30, -10, false); if (h) make('seriole', h, { roam: R(18, 28), n: RI(6, 14) }); }
  for (let i = 0; i < 6; i++) { const h = findHome(-30, -10, true); if (h) make('saintpierre', h, { roam: 2, rad: 0.5 }); }
  { const h = findHome(-34, -20, false); if (h) make('thon', h, { roam: 30 }); }
  { const h = findHome(-30, -10, false); if (h) make('poissonlune', h, { roam: 14, rad: 0.5 }); }
  make('dorade', { x: SITE.wreck.x - 6, z: SITE.wreck.z - 4, h: SITE.wreck.y }, { roam: 6, n: 7 });
  make('denti', { x: SITE.arch.x + 4, z: SITE.arch.z + 6, h: SITE.arch.y }, { roam: 10, rad: 0.5 });
  make('saintpierre', { x: SITE.wreck.x + 2, z: SITE.wreck.z + 4, h: SITE.wreck.y }, { roam: 1.5, rad: 0.5 });
  // réserve qui suit le joueur au large (voir roamPool) : bancs et poissons seuls, réinstallés devant lui
  for (const [sp, n, k] of [['sardine', 150, 2], ['bogue', 45, 2], ['saupe', 40, 2], ['castagnole', 60, 2], ['oblade', 40, 2], ['mulet', 14, 1], ['dorade', 6, 2], ['rouget', 5, 2],
    ['sar', 10, 2], ['seriole', 10, 1], ['thon', 16, 1], ['barracuda', 18, 1], ['loup', 5, 1], ['denti', 1, 2], ['merou', 1, 2], ['saintpierre', 1, 1], ['labre', 1, 3], ['serran', 1, 4],
    ['corb', 5, 1], ['girelle', 5, 3], ['poissonlune', 1, 1]])
    for (let i = 0; i < k; i++) { const sch = make(sp, { x: 0, z: 0, h: -10 }, { n, rad: n === 1 ? 0.5 : undefined, roam: n === 1 ? R(3, 10) : R(8, 20), pool: true }); if (sch) { sch.pool = true; sch.parked = true; POOL.push(sch); } }
  // île Émeraude : le lagon, le récif et le tombant
  const findTrop = (dmin, dmax) => {
    for (let k = 0; k < 300; k++) {
      const a = R(0, TAU), r = R(0.6, 1.2) * TROP.Aw * TROP.Rr, x = TROP.x + Math.cos(a) * r, z = TROP.z + Math.sin(a) * r, h = terrainH(x, z);
      if (h > dmax - 1 || h < dmin - 8) continue;
      return { x, z, h };
    }
    return null;
  };
  for (let i = 0; i < 12; i++) { const h = findTrop(-22, -3); if (h) make('fusilier', h, { roam: R(10, 20), n: RI(70, 140) }); }
  for (let i = 0; i < 10; i++) { const h = findTrop(-10, -1.5); if (h) make('chirurgien', h, { roam: R(5, 10) }); }
  for (let i = 0; i < 5; i++) { const h = findTrop(-34, -10); if (h) make('carangue', h, { roam: 18 }); }
  for (let i = 0; i < 18; i++) { const h = findTrop(-9, -1.5); if (h) make('papillon', h, { roam: 3, rad: 0.5, n: RI(2, 3) }); }
  for (let i = 0; i < 8; i++) { const h = findTrop(-11, -2); if (h) make('perroquet', h, { roam: 6, rad: 1.2, n: RI(2, 5) }); }
  for (let i = 0; i < 4; i++) { const h = findTrop(-28, -8); if (h) make('barracuda', h, { roam: 20, n: RI(12, 20) }); }
  { const p = TROP_PLACES.passe; make('carangue', { x: p.x, z: p.z, h: terrainH(p.x, p.z) }, { roam: 12, n: 30 }); make('fusilier', { x: p.x + 15, z: p.z - 10, h: terrainH(p.x + 15, p.z - 10) }, { roam: 16, n: 150 }); }
  // le Grand Trou Bleu : chasseurs au bord du vide, fusiliers au-dessus de l'anneau de corail
  { const hz = (sp, a, d, o) => { const x = T_HOLE.x + Math.cos(a) * d, z = T_HOLE.z + Math.sin(a) * d; make(sp, { x, z, h: Math.max(terrainH(x, z), -30) }, o); };
    hz('carangue', 0, 30, { roam: 14, n: 20 }); hz('barracuda', 2.5, 28, { roam: 18, n: 24 }); hz('fusilier', 4, 42, { roam: 12, n: 140 }); hz('fusilier', 1.3, 44, { roam: 10, n: 110 }); }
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
// réserve : un banc à la fois, il se réinstalle 60 à 150 m autour du joueur quand il est à plus de 180 m
// (ou pas encore placé), sur un fond à la bonne profondeur (rocheux pour les espèces de roche), hors de l'île Émeraude
let poolI = 0;
function roamPool() {
  if (!POOL.length) return;
  const s = POOL[poolI = (poolI + 1) % POOL.length], px = P.x, pz = P.z;
  if (!s.parked && Math.hypot(s.home.x - px, s.home.z - pz) < 180) return;
  const S = s.S, rocky = S.bottom && !['dorade', 'rouget'].includes(s.sp);
  for (let k = 0; k < 14; k++) {
    const a = R(0, TAU), r = R(60, 150), x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r, h = terrainH(x, z);
    if (h > S.depth[1] - 1 || h < S.depth[0] - (S.bottom ? 2 : 14)) continue;
    if (s.sp === 'thon' && h > -22) continue;
    if (rocky && maskAt(ROCK, x, z) < 0.25 && normalAt(x, z, 1).y > 0.9) continue;   // (au large, pas de masque de roche : une pente suffit)
    if (typeof TROP !== 'undefined' && Math.hypot(x - TROP.x, z - TROP.z) < TROP.Aw * TROP.Rr * 1.5) continue;
    if (waterH(x, z) - h < 1.6) continue;
    s.home = { x, z, h }; s.parked = false; s.init = false; s.ph = R(0, TAU);
    for (const f of s.fish) { f.p.set(x + f.o.ox * s.rad, h + (S.bottom ? (S.bh ?? 1) : 3), z + f.o.oz * s.rad); f.v.set(0, 0, 0); }
    return;
  }
}
function updateFauna(dt, t, diver) {
  for (let i = 0; i < 3; i++) roamPool();
  for (const s of SCHOOLS) {
    if (s.parked) { if (!s.hid) { s.hid = true; for (const f of s.fish) { _m4.makeScale(0, 0, 0); f.im.setMatrixAt(f.i, _m4); } s.S.im.instanceMatrix.needsUpdate = true; } continue; }
    s.hid = false;
    const S = s.S, near = Math.hypot(s.home.x - camera.position.x, s.home.z - camera.position.z) < 140;
    if (!near && s.init) continue;
    s.init = true;
    // le centre du banc se promène (courbe de Lissajous lente) au-dessus du fond
    const a = t * S.speed * 0.06 + s.ph;
    // promenade raccourcie vers le coin du banc tant qu'elle passerait sur la terre ou en eau trop maigre
    let ox = Math.cos(a) * s.roam, oz = Math.sin(a * 1.3) * s.roam * 0.7, cx = s.home.x, cz = s.home.z;
    for (const k of [1, 0.75, 0.5, 0.25, 0]) { const x = s.home.x + ox * k, z = s.home.z + oz * k; if (waterH(x, z) - terrainH(x, z) > 1.6 + s.rad * 0.5 || k === 0) { cx = x; cz = z; break; } }
    const fl = terrainH(cx, cz), sf = waterH(cx, cz);
    let cy = S.bottom ? fl + (S.bh ?? 1) + Math.sin(a * 2) * 0.4 * Math.min(1, S.bh ?? 1) : lerp(Math.max(fl + 2, S.depth[0]), Math.min(sf - 1.2, S.depth[1]), 0.5 + 0.35 * Math.sin(a * 0.7));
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
      if (s.avoid) {   // autour de Neptune : on contourne le colosse (un cylindre pour le socle, un autre pour le corps)
        const A = NEP_AVOID, dx = f.p.x - A.x, dz = f.p.z - A.z, dd = Math.hypot(dx, dz) || 1, rr = f.p.y < A.yb ? 7.2 : f.p.y < A.yh ? 3.6 : 0;
        if (dd < rr) { f.p.x = A.x + dx / dd * rr; f.p.z = A.z + dz / dd * rr; f.v.x += dx / dd * 0.5; f.v.z += dz / dd * 0.5; }
      }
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
// version lisse : les sommets confondus sont soudés, les normales moyennées (pour un matériau sans flatShading)
const crSmooth = g => { g = g.clone(); if (g.attributes.normal) g.deleteAttribute('normal'); if (g.attributes.uv) g.deleteAttribute('uv'); g = mergeVertices(g, 1e-5); g.computeVertexNormals(); return g; };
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
  crab:      { groups: 5, n: [2, 4], kind: 'crab', flee: 3, run: 2.6, make: i => crabModel(),
               ok: (x, z) => { const h = terrainH(x, z); return h > -0.3 && h < 0.9 && (crRock(x, z) > 0.25 || normalAt(x, z, 0.6).y < 0.9) && !collides(x, z, 0.1); } },
  crabSea:   { groups: 4, n: [1, 3], kind: 'crab', flee: 2.4, run: 2, sea: 1, make: i => crabModel('#7a4630', '#c0744a', '#d08058'),
               ok: (x, z) => { const h = terrainH(x, z); return h < -1.5 && h > -24 && crRock(x, z) > 0.4; } },
  butterfly: { groups: 4, n: [1, 3], kind: 'flutter', day: 1, make: () => butterflyModel(rnd() * BUTTERFLIES.length | 0),
               ok: (x, z) => { const h = terrainH(x, z); return h > 1.2 && normalAt(x, z, 1).y > 0.8 && crRock(x, z) < 0.5; } },
  lizard:    { groups: 4, n: [1, 2], kind: 'lizard', day: 1, flee: 3, make: i => lizardModel(rnd() < 0.25),
               ok: (x, z) => { const h = terrainH(x, z); return h > 1 && (crRock(x, z) > 0.2 || normalAt(x, z, 0.8).y < 0.93) && normalAt(x, z, 0.5).y > 0.6 && !collides(x, z, 0.1); } },
  cicada:    { groups: 7, n: [1, 3], kind: 'cling', day: 1, make: () => cicadaModel(), ok: () => false },
  dragonfly: { groups: 3, n: [1, 3], kind: 'dart', day: 1, flee: 2, make: i => dragonflyModel(['#d8402a', '#3a7ad8', '#d8402a'][i % 3]),
               ok: (x, z) => { if (openLakeAt(x, z, 1.5)) return true; const h = terrainH(x, z); return h > 0.4 && h < 3 && normalAt(x, z, 1).y > 0.9; } },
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
      G.list.forEach((a, i) => { a.use = i < n; a.m.g.visible = false; if (!a.use) return; a.x = T.x + R(-0.2, 0.2) * T.r; a.z = T.z + R(-0.2, 0.2) * T.r; a.y = G.gr(a.x, a.z); a.t = R(0, 2); a.go = 0; a.flee = 0; a.hide = 0; a.vd = undefined; a.m.g.scale.setScalar(1); });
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
      a.y = terrainH(a.x, a.z); a.t = R(0, 2); a.tx = undefined; a.run = 0; a.bob = 0; a.go = 0; a.flee = 0; a.hide = 0; a.vd = undefined; a.m.g.scale.setScalar(1);
    });
    return true;
  }
  return false;
}
// pas en avant (dir : 0 → −z) si le sol convient et qu'on reste près de chez soi
function crStep(G, a, dt, v, rad = 6, turn = true) {
  const nx = a.x - Math.sin(a.dir) * v * dt, nz = a.z - Math.cos(a.dir) * v * dt;
  if (Math.hypot(nx - G.hx, nz - G.hz) < rad && G.ok(nx, nz)) { a.x = nx; a.z = nz; return true; }
  if (turn) a.dir += Math.PI * R(0.5, 1); return false;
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
        // fuite : cap choisi une fois (de côté, à l'opposé du joueur), course rapide ; bloqué → il se glisse dans une fente
        if (a.hide > 0) {
          a.hide += dt * 3; m.g.scale.setScalar(Math.max(0.01, 1 - a.hide)); a.y = G.gr(a.x, a.z) - a.hide * 0.06;
          m.g.position.set(a.x, a.y, a.z);
          if (a.hide >= 1) { a.use = false; a.hide = 0; m.g.visible = false; m.g.scale.setScalar(1); }
          continue;
        }
        if (fleeing && !(a.flee > 0)) { a.fd = Math.atan2(dx, dz) - Math.PI / 2 + R(-0.35, 0.35); a.flee = 1; a.blk = 0; a.alt = 0; a.go = 1; }
        if (a.flee > 0) { a.flee -= dt; if (fleeing) a.flee = Math.max(a.flee, 0.4); a.go = 1; a.t = R(0.8, 2); }
        else if (a.t <= 0) { a.t = R(0.6, 3); a.go = rnd() < 0.5 ? (rnd() < 0.5 ? 1 : -1) : 0; if (!a.go && rnd() < 0.3) a.dir += R(-1, 1); }
        if (a.go && a.flee > 0) {
          a.dir = a.fd + Math.PI / 2;
          if (crStep(G, a, dt, sp.run, 10, false)) a.blk = Math.max(0, a.blk - dt);
          else { a.blk += dt; if (!a.alt) { a.alt = 1; a.fd += (a.slot % 2 ? 1 : -1) * 0.7; } else if (a.blk > 0.25) a.hide = 0.01; }   // un détour, sinon il se cache
          a.dir = a.fd; a.walkT += dt * 40;
        } else if (a.go) { const d0 = a.dir; a.dir = d0 + Math.PI / 2 * a.go; const ok = crStep(G, a, dt, 0.35); a.dir = ok ? d0 : a.dir - Math.PI / 2 * a.go; a.walkT += dt * 20; }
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
        const L = openLakeAt(a.x, a.z, 1); a.y = Math.max(terrainH(a.x, a.z), L ? L.L : 0) + a.cy + Math.sin(t * 3 + a.ph) * 0.02;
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
        a.vd = a.vd === undefined ? a.dir : a.vd + angDiff(a.dir, a.vd) * Math.min(1, dt * 12);   // le corps pivote, sans à-coup
        m.g.rotation.set(a.pt, a.vd, a.rl, 'YXZ');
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
const OC_ARMS = 8, OC_N = 22, OC_SIDES = 8, OC_L = 0.55, OC_WEB = 5;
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
    if (Math.sin(an) < -0.35 && k > 1) { const su = (k + (Math.cos(an) > 0 ? 1 : 0)) % 2 ? 1.32 : 1.02; r = su; g = su * 0.9; b = su * 0.82; }   // dessous : deux rangées de ventouses claires, en quinconce
    else { const m = 0.6 + 0.4 * noise(a * 3.1 + k * 0.7 + seed, j * 1.3); r = m; g = m * 0.96; b = m * 0.92; }
    col.set([r, g, b], v * 3);
    if (k < OC_N - 1) { const j2 = (j + 1) % OC_SIDES, a0 = v, a1 = (a * OC_N + k) * OC_SIDES + j2, b0 = a0 + OC_SIDES, b1 = a1 + OC_SIDES; idx.push(a0, b0, a1, a1, b0, b1); }
  }
  // palmure : une membrane relie la base de chaque bras à son voisin (côté du bras a vers a+1 → côté opposé du voisin)
  for (let a = 0; a < OC_ARMS; a++) { const b = (a + 1) % OC_ARMS;
    for (let k = 0; k < OC_WEB; k++) { const p0 = (a * OC_N + k) * OC_SIDES + OC_SIDES / 2, p1 = p0 + OC_SIDES, q0 = (b * OC_N + k) * OC_SIDES, q1 = q0 + OC_SIDES;
      if (k < OC_WEB - 1) idx.push(p0, q0, p1, p1, q0, q1); else idx.push(p0, q0, p1); } }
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
  const headGeo = crGeo('octoHead2', () => {
    const parts = [crPart(crEll(0.068, 0.056, 0.074, 2), '#ffffff', 0, 0.072, 0.012), crPart(crEll(0.05, 0.03, 0.05, 1), '#ffffff', 0, 0.035, 0.012)];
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
  const mGeo = crGeo('octoMantle2', () => {
    const e = crEll(0.082, 0.088, 0.125, 3), p = e.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = noise(x * 70 + 5, z * 70 + y * 50), k = 1 + (n - 0.5) * 0.12 + (z < 0 ? -z * 0.6 : 0);
      p.setXYZ(i, x * k, y * k, z * (1 + (z < 0 ? -z * 1.4 : 0)));
    }
    const siphon = crPart(new THREE.CylinderGeometry(0.009, 0.014, 0.05, 7, 1, true), '#e8d8d0', 0.07, -0.035, 0.0, 0.9, 0, -0.5);   // siphon, sur le flanc
    return crShade(crMerge([crPart(e, '#ffffff', 0, 0.02, -0.105), siphon]), mott);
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
      const s = k / (OC_N - 1), r = (0.027 * Math.pow(1 - s, 1.05) + 0.0015) * (1 - P.trail * 0.25);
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
  const dens = [], ok = (x, z) => { const h = terrainH(x, z); return waterH(x, z) - h > 2 && h > -24 && !nearSite(x, z, 3) && dens.every(d => Math.hypot(d.x - x, d.z - z) > 16); };
  // au pied des rochers immergés de l'île de départ
  const tops = SEA_TOPS.filter(T => T.y < -2.5 && T.y > -18 && Math.abs(T.x) < 450 && Math.abs(T.z) < 450);
  for (let i = tops.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [tops[i], tops[j]] = [tops[j], tops[i]]; }
  for (const T of tops) {
    if (dens.length >= 20) break;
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
const RASC_MAT = lam({ vertexColors: true });   // lisse, sans la nage des bancs (la rascasse ne bouge pas)
function rascasseModel(red = false) {
  const g = new THREE.Group(), base = red ? '#c0463a' : '#7a4c34', dark = red ? '#7a2018' : '#3e2618', belly = red ? '#f0c0b0' : '#d0b090';
  const geo = crGeo('rasc3' + red, () => {
    // corps trapu, énorme tête un peu aplatie, bouche oblique ; dorsale aux épines hautes, queue ronde, pectorales en éventail
    const f = fishGeo(0.27, 0.11, 0.1, (c, y, z, x) => {
      c.set(base).lerp(C(belly), smooth(-0.05, -0.45, y));
      const n = noise(x * 11 + z * 14 + 3, y * 13 - z * 7); c.lerp(C(dark), 0.85 * smooth(-0.05, 0.25, n));
      if (noise(x * 13 - 4, z * 16 + y * 11) > 0.3) c.lerp(C('#e8d4b8'), 0.3);
      if (y > 0.5) c.lerp(C(dark), 0.3);
    }, false, { m: 0.7, ped: 0.3, q: 1.5, drop: -0.05, arch: 0.22, tail: 'round', tl: 0.2, ts: 0.5,
      dors: [{ a: 0.42, b: 0.8, h: 0.5, rear: 0.55, spines: 13, sweep: 0.15 }, { a: 0.15, b: 0.4, h: 0.38, rear: 0.7, sweep: 0.15 }], anal: { a: 0.14, b: 0.32, h: 0.34, rear: 0.7 },
      pec: 0.36, pel: 0.16, finC: dark, finK: 0.3, edge: red ? '#f0a090' : '#c8a070', edgeK: 0.35, eye: 1.6, eyeS: 0.8, eyeC: red ? '#d84a30' : '#a86a30' });
    // lambeaux de peau au-dessus des yeux et épines de la tête
    const extra = [];
    for (const s of [-1, 1]) {
      extra.push(new THREE.ConeGeometry(0.006, 0.03, 4).rotateZ(-s * 0.35).translate(s * 0.02, 0.05, 0.1));
      extra.push(new THREE.ConeGeometry(0.004, 0.02, 3).rotateZ(-s * 1.1).translate(s * 0.04, 0.02, 0.085));
      extra.push(new THREE.ConeGeometry(0.004, 0.016, 3).rotateX(0.6).rotateZ(-s * 0.5).translate(s * 0.03, 0.038, 0.06));
    }
    const cc = C(base).multiplyScalar(0.9), ex = extra.map(q => { q.deleteAttribute('uv'); const a = new Float32Array(q.attributes.position.count * 3); for (let k = 0; k < a.length; k += 3) a.set([cc.r, cc.g, cc.b], k); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); return q.index ? q : q; });
    return mergeGeometries([f, ...ex.map(q => q.index ? q : q)].map(q => q.index ? q.toNonIndexed() : q));
  });
  const m = crMesh(geo, RASC_MAT, g, 0, 0.05, 0, true); m.rotation.x = 0.06;   // posée sur ses pectorales, la tête un peu relevée
  if (red) g.scale.setScalar(1.35);
  return { g };
}

// ── murène (Muraena helena) : long corps brun foncé semé de taches jaunes, tête aux narines en tubes,
//    mâchoire inférieure articulée. Repère : tête vers +z ; seuls les ~70 cm de devant existent (le reste est dans la faille).
function mureneModel() {
  const g = new THREE.Group(), neck = crPiv(g), jaw = crPiv(neck, 0, 0.012, 0.03);
  // robe : brun chocolat semé de taches jaune crème en rosettes (un cerne sombre autour), plus fines sur la tête
  const spots = (x, y, z, k) => {
    const f = z > 0.02 ? 1.7 : 1, n = noise(z * 75 * f, Math.atan2(y, x) * 2.4 * f + z * 6);
    if (n > 0.3) k.set('#e0bc58').lerp(crC('#f4e8c0'), smooth(0.38, 0.5, n)); else if (n > 0.22) k.multiplyScalar(0.55);
    else if (noise(x * 230 + 7, z * 230 + y * 120) > 0.45) k.lerp(crC('#f0ead8'), 0.6);
  };
  const body = crGeo('muren2', () => {
    // section ovale haute (corps comprimé), tête allongée au profil bombé, museau effilé
    const R = [[-0.56, 0.028, 0.045, 0.042, 0], [-0.4, 0.033, 0.05, 0.046, 0], [-0.22, 0.036, 0.052, 0.046, 0], [-0.08, 0.035, 0.052, 0.042, 0.002], [0.0, 0.032, 0.05, 0.03, 0.008],
      [0.05, 0.028, 0.045, 0.02, 0.012], [0.09, 0.022, 0.036, 0.013, 0.014], [0.12, 0.016, 0.026, 0.009, 0.014], [0.14, 0.01, 0.016, 0.006, 0.013], [0.152, 0.004, 0.006, 0.004, 0.012]];
    const RR = []; for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < (i < R.length - 2 ? 5 : 1); j++) { const u = j / 5; RR.push(R[i].map((v, q) => lerp(v, R[i + 1][q], u))); } RR.push(R[R.length - 1]);
    const loft = crLoft(RR.map(([z, w, ht, hb, y]) => ({ z, w, ht, hb, y })), 16, '#3a2818', '#4e3c2a');
    crShade(loft, spots);
    crShade(loft, (x, y, z, k) => { if (z > 0.1 && y < 0.012) k.multiplyScalar(0.7); });   // commissure de la bouche
    const crest = crPart(finYZ([[-0.56, 0.035], [-0.12, 0.044], [-0.04, 0.056], [-0.56, 0.072]]), '#2e2014');   // nageoire dorsale en ruban
    const parts = [loft, crest];
    for (const s of [-1, 1]) {
      parts.push(crPart(crEll(0.0075, 0.0085, 0.0085, 1), '#d8e8ea', s * 0.019, 0.038, 0.085), crPart(crEll(0.0035, 0.0045, 0.004, 1), '#080808', s * 0.025, 0.039, 0.087));
      parts.push(crPart(new THREE.CylinderGeometry(0.0025, 0.0035, 0.014, 5), '#e0bc58', s * 0.007, 0.024, 0.15, 0.9));   // narines antérieures en tubes
      parts.push(crPart(new THREE.CylinderGeometry(0.002, 0.003, 0.008, 5), '#e0bc58', s * 0.012, 0.04, 0.1, -0.2));   // narines postérieures
    }
    return crSmooth(crMerge(parts));
  });
  const MUR_MAT = lam({ vertexColors: true });
  crMesh(body, MUR_MAT, neck, 0, 0, 0, true);
  const jg = crGeo('murenJaw2', () => {
    const l = crLoft([{ z: 0, w: 0.026, ht: 0.006, hb: 0.016, y: -0.012 }, { z: 0.05, w: 0.02, ht: 0.005, hb: 0.013, y: -0.012 }, { z: 0.09, w: 0.012, ht: 0.004, hb: 0.008, y: -0.011 }, { z: 0.115, w: 0.005, ht: 0.003, hb: 0.004, y: -0.009 }], 10, '#c8a8a0', '#3a2818');
    const teeth = []; for (let i = 0; i < 6; i++) for (const s of [-1, 1]) teeth.push(crPart(new THREE.ConeGeometry(0.0022, 0.009, 3), '#f4f0e6', s * (0.016 - i * 0.002), -0.002, 0.012 + i * 0.015));
    return crSmooth(crShade(crMerge([l, ...teeth]), (x, y, z, k) => { if (y < -0.018) spots(x, y, z, k); }));
  });
  crMesh(jg, MUR_MAT, jaw, 0, -0.012, -0.03, true);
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
  const bellGeo = crGeo('jb2' + k, () => {
    const pts = []; for (let i = 0; i <= 16; i++) { const a = i / 16 * Math.PI / 2 * 1.08; pts.push(new THREE.Vector2(Math.max(0.0005, S.R * Math.sin(a)), S.H * Math.cos(a))); }
    const geo = new THREE.LatheGeometry(pts, 40); geo.deleteAttribute('uv');
    const p = geo.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, z) / S.R, th = Math.atan2(z, x);
      if (y < S.H * 0.15) p.setY(i, y - Math.max(0, Math.sin(th * 8)) * S.H * 0.18 * r);   // bord festonné
      c.set(S.col).lerp(C(S.rim), smooth(0.75, 1, r) * (k === 'rhizo' ? 1 : 0.6));
      if (k === 'pelagie' && noise(x * 260, z * 260 + y * 200) > 0.7) c.lerp(C('#8a3070'), 0.6);   // verrues
      if (k === 'cotylo' && r < 0.45) c.set('#e89a30');   // le jaune de l'œuf
      if (r > 0.3 && Math.abs(Math.sin(th * 8)) < 0.12) c.multiplyScalar(k === 'rhizo' ? 0.86 : 0.8);   // canaux radiaires
      if (k === 'pelagie' && r > 0.5 && Math.abs(Math.sin(th * 16)) < 0.25 && r < 0.9) c.lerp(C('#a04090'), 0.35);   // verrues en rayons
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

// ── le trou de la murène : une faille étroite, juste à la taille de sa tête, dans un tas de blocs
//    (deux joues, un linteau, une grosse masse derrière, un chapeau et deux blocs d'épaule).
//    Un boyau noir, aux faces tournées vers l'intérieur, s'enfonce derrière l'entrée : la murène sort d'un trou
//    noir et peut s'y retirer d'un bon demi-mètre. Renvoie le plancher de l'entrée (la murène s'y pose).
//    gh : hauteur du sol ; out : où poser les pièces (put dans le jeu, un groupe dans la page assets).
function murenDen(x, z, yaw, k, col, gh = terrainH, out = put) {
  const c = Math.cos(yaw), sn = Math.sin(yaw), W = (lx, lz) => [x + lx * c + lz * sn, z - lx * sn + lz * c];
  const g0 = Math.max(...[[0, 0], [-0.3, -0.3], [0.3, -0.3], [0, -0.7]].map(([a, b]) => { const [qx, qz] = W(a * k, b * k); return gh(qx, qz); }));
  const block = (lx, ly, lz, sx, sy, sz, ry = 0, rx = 0, rz = 0, det = 1) => { const [px, pz] = W(lx * k, lz * k); out(jitter(new THREE.IcosahedronGeometry(1, det), 0.13, px * 3.1 + pz + ly), mat4(px, g0 + ly * k, pz, rx, yaw + ry, rz, sx * k, sy * k, sz * k), tone(col, 0.12), { shadow: true, flat: true }); };
  // la grosse masse derrière (elle cache le corps quand la murène se retire), un chapeau et deux épaules
  block(0, 0.26, -0.95, 0.62, 0.5, 0.6, R(-0.3, 0.3), 0, 0, 2);
  block(R(-0.08, 0.08), 0.5, -0.5, 0.42, 0.24, 0.42, R(0, 3), 0.1);
  for (const sd of [-1, 1]) block(sd * 0.62, 0.04, -0.5, 0.3, 0.26, 0.38, R(0, 3));
  // les joues de la faille, un peu penchées l'une vers l'autre, et le linteau : l'ouverture fait ~15 cm sur 25
  for (const sd of [-1, 1]) block(sd * 0.27, 0.11, -0.3, 0.2, 0.27, 0.33, sd * 0.1, 0, -sd * 0.1);
  block(0, 0.37, -0.27, 0.4, 0.15, 0.34, R(-0.2, 0.2), 0.08);
  // le boyau : faces tournées vers l'intérieur (échelle x négative), et un fond noir
  { const [px, pz] = W(0, -0.56 * k);
    out(new THREE.CylinderGeometry(1, 1, 1.1, 10, 1, true).rotateX(Math.PI / 2), mat4(px, g0 + 0.15 * k, pz, 0, yaw, 0, -0.09 * k, 0.09 * k, k), C('#0b0907'), { shadow: false, flat: true });
    const [ax, az] = W(0, -0.07 * k);   // un collier noir à l'entrée : bouche les jours entre le boyau et les blocs
    out(new THREE.RingGeometry(0.98, 2.6, 12, 1), mat4(ax, g0 + 0.15 * k, az, 0, yaw, 0, 0.09 * k, 0.09 * k, 1), C('#0b0907'), { shadow: false, flat: true });
    const [bx, bz] = W(0, -1.1 * k);
    out(new THREE.CircleGeometry(1, 10), mat4(bx, g0 + 0.15 * k, bz, 0, yaw, 0, 0.1 * k, 0.1 * k, 1), C('#070605'), { shadow: false, flat: true }); }
  // quelques galets roulés devant
  for (let i = 0; i < 3; i++) { const a = yaw + R(-1, 1), d = R(0.3, 0.55) * k, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d; out(jitter(new THREE.IcosahedronGeometry(R(0.05, 0.1), 0), 0.015, px), mat4(px, gh(px, pz) + 0.02, pz, R(0, 3), R(0, 3), 0, 1, 0.7, 1), tone(col, 0.15), { shadow: true, flat: true }); }
  return g0 + 0.05 * k;
}
// ── mise en place
function buildBottomLife() {
  const used = OCTO.map(o => o.den);
  const tops = SEA_TOPS.filter(T => T.y < -3 && T.y > -25 && Math.abs(T.x) < 450 && Math.abs(T.z) < 450);
  for (let i = tops.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [tops[i], tops[j]] = [tops[j], tops[i]]; }
  // rascasses sur le dessus des rochers
  for (const T of tops) {
    if (RASC.length >= 40) break;
    if (RASC.some(r => Math.hypot(r.x - T.x, r.z - T.z) < 6)) continue;
    const a = R(0, TAU), d = R(0, T.o.s * 0.25), x = T.x + Math.cos(a) * d, z = T.z + Math.sin(a) * d, y = rockTopAt(T.geo, T.o, x, z);
    if (y == null || waterH(x, z) - y < 2) continue;
    const red = rnd() < 0.25, m = rascasseModel(red); scene.add(m.g);
    const r = { m, T, x, y, z, red, yaw: R(0, TAU), hop: null, cool: 0, sp: rnd() * 9 };
    m.g.position.set(x, y, z); m.g.rotation.y = r.yaw; RASC.push(r);
  }
  // murènes dans une faille entre des blocs, au pied des rochers (loin des poulpes)
  for (const T of tops) {
    if (MUREN.length >= 18) break;
    const rr = T.o.s * 0.62 + 0.8, a0 = R(0, TAU);
    for (let k = 0; k < 8; k++) {
      const a = a0 + k / 8 * TAU, ox = Math.cos(a), oz = Math.sin(a), x = T.x + ox * rr, z = T.z + oz * rr, h = terrainH(x, z);
      if (waterH(x, z) - h < 2.5 || h > T.y - 0.3 || nearSite(x, z, 3) || used.some(d => Math.hypot(d.x - x, d.z - z) < 10)) continue;
      const yaw = Math.atan2(ox, oz), y0 = murenDen(x, z, yaw, R(1.05, 1.3), '#6f6a5e');
      const m = mureneModel(); scene.add(m.g); m.g.scale.setScalar(R(0.9, 1.2));
      MUREN.push({ m, x, z, y: y0, yaw, out: 0, look: 0, sp: rnd() * 9, cool: 0 }); used.push({ x, z }); break;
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

// ──── 07e-grande-faune.js
// ════════════════════════════════════════════════════════════════════
//  La grande faune de l'île Émeraude (seulement quand on en approche) :
//  • tortues vertes : elles « volent » sous l'eau à grands battements de nageoires, broutent au fond,
//    montent respirer à la surface toutes les une à deux minutes, s'écartent si on les serre de trop près ;
//  • raies manta : deux, à la passe (station de nettoyage), en grands cercles lents et parfois une boucle ;
//  • dauphins : un banc qui tourne au large du récif en sautant ; quand le bateau file, ils viennent jouer
//    à l'étrave ; si l'on plonge près d'eux, ils tournent autour de nous ;
//  • une baleine à bosse au large : longues apnées, souffles, dos qui roule, nageoire caudale qui sort
//    avant de sonder, et de temps en temps un saut ; on l'entend chanter sous l'eau ;
//  • poissons-clowns dans les anémones du récif.
//  Modèles à facettes comme les petites bêtes (crLoft…), repère : tête vers +z.
// ════════════════════════════════════════════════════════════════════
const BIGF = { on: false, turtles: [], mantas: [], dolphins: [], pod: null, whale: null, clowns: [], spray: null, songT: 6, clickT: 3 };
const flatShape = (pts, rotX = -Math.PI / 2) => new THREE.ShapeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)))).rotateX(rotX);
// nageoire en volume : le contour (a, b) extrudé avec un bord arrondi, épaisseur th au centre ; taper(a, b) l'amincit
// vers les pointes. thickFlat se pose à plat comme flatShape (épaisseur en y) ; thickYZ debout comme finYZ (épaisseur en x)
function thickShape(pts, th, edge, taper) {
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b))), { depth: th * 0.4, bevelEnabled: true, bevelThickness: th * 0.3, bevelSize: edge, bevelSegments: 2, curveSegments: 1 });
  geo.translate(0, 0, -th * 0.2);
  if (taper) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * taper(p.getX(i), p.getY(i))); }
  return geo;
}
const thickFlat = (pts, th, edge, taper) => thickShape(pts, th, edge, taper).rotateX(-Math.PI / 2);
const thickYZ = (pts, th, edge, taper) => thickShape(pts, th, edge, taper).rotateY(-Math.PI / 2);

// ── tortue verte (Chelonia mydas) : carapace en écailles dessinées (5 vertébrales, 4 costales de chaque côté,
//    marginales en couronne), chacune rayonnée brun-ambre et cernée d'un joint sombre ; plastron crème ;
//    tête à plaques claires cernées, bec corné, cou ; nageoires épaisses écaillées, bord clair
function turtleModel() {
  const g = new THREE.Group(), body = crPiv(g), head = crPiv(body, 0, 0.03, 0.36);
  // centres des écailles (x, z normalisés par la demi-largeur 0,42 et la demi-longueur 0,47)
  const SC = [[0, 0.62], [0, 0.32], [0, 0.02], [0, -0.28], [0, -0.58]];
  for (const sx of [-1, 1]) for (const z of [0.42, 0.12, -0.18, -0.48]) SC.push([sx * 0.5, z]);
  const shell = crGeo('ttShell2', () => {
    const R = []; for (let i = 0; i <= 22; i++) { const z = lerp(-0.47, 0.4, i / 22), t = (z + 0.035) / 0.435, f = Math.pow(Math.max(0, 1 - t * t), 0.45);
      R.push({ z, w: (0.4 * f + 0.02) * (1 - 0.22 * smooth(0.12, 0.4, z)), ht: 0.19 * Math.pow(f, 1.3) + 0.015, hb: 0.07 * f + 0.012, y: 0.01 }); }
    const l = crLoft(R, 44, '#5e4a2e', '#e8dca8');
    return crShade(l, (x, y, z, k) => {
      if (y < 0.012) { if (Math.abs(x) < 0.3 && Math.abs(Math.sin(z * 22)) < 0.12) k.multiplyScalar(0.85); return; }   // plastron : joints transversaux
      const nx = x / 0.42, nz = z / 0.47, rr = Math.hypot(nx, nz * 1.05);
      if (rr > 0.83) {   // marginales : couronne découpée en petites plaques
        const a = Math.atan2(nz, nx), seg = Math.abs(Math.sin(a * 12));
        k.set('#6a5232').lerp(crC('#b08a50'), 0.5 + 0.3 * noise(x * 30, z * 30)); if (seg < 0.16) k.set('#2e2416'); return;
      }
      let d1 = 9, d2 = 9, c1 = SC[0];
      for (const q of SC) { const d = Math.hypot((nx - q[0]) * 1.05, nz - q[1]); if (d < d1) { d2 = d1; d1 = d; c1 = q; } else if (d < d2) d2 = d; }
      const ang = Math.atan2(nz - c1[1], nx - c1[0]), ray = 0.5 + 0.5 * Math.sin(ang * 7 + noise(x * 9, z * 9) * 3);
      k.set('#4a3620').lerp(crC('#c09048'), smooth(0.02, 0.2, d1) * (0.35 + 0.65 * ray));   // rayonnement du centre vers les bords
      if (d2 - d1 < 0.07) k.lerp(crC('#22180e'), 0.85);   // joint entre deux écailles
    });
  });
  crMesh(shell, CRM.solid, body, 0, 0, 0, true);
  const hg = crGeo('ttHead2', () => {
    const neck = crLoft([{ z: -0.12, w: 0.07, ht: 0.05, hb: 0.06, y: -0.005 }, { z: 0.0, w: 0.068, ht: 0.055, hb: 0.05, y: 0 }], 9, '#7a6a48', '#d8cca0');
    const l = crLoft([{ z: 0.0, w: 0.068, ht: 0.055, hb: 0.05, y: 0 }, { z: 0.06, w: 0.085, ht: 0.075, hb: 0.05, y: 0.008 }, { z: 0.13, w: 0.075, ht: 0.07, hb: 0.042, y: 0.008 },
      { z: 0.19, w: 0.052, ht: 0.05, hb: 0.032, y: 0.002 }, { z: 0.225, w: 0.028, ht: 0.028, hb: 0.022, y: -0.006 }, { z: 0.24, w: 0.01, h: 0.01, y: -0.01 }], 12, '#5a4a2e', '#e0d4a0');
    // plaques de la tête : polygones clairs cernés de brun, bec corné jaune-gris
    crShade(l, (x, y, z, k) => {
      if (z > 0.2) { k.set(y < 0 ? '#c8b880' : '#8a7a58'); return; }
      if (y < -0.015) return;
      const v = Math.abs(Math.sin(x * 70 + Math.sin(z * 50))) + Math.abs(Math.sin(z * 55));
      k.set('#5a4628').lerp(crC('#b09060'), 0.6); if (v < 0.4) k.set('#2e2214');
    });
    crShade(neck, (x, y, z, k) => { if (noise(x * 60, z * 60) > 0.15) k.lerp(crC('#c8b888'), 0.4); });
    const eye = s => crPart(crEll(0.016, 0.016, 0.014, 1), '#0c0a08', s * 0.06, 0.03, 0.135);
    const lid = s => crPart(crEll(0.022, 0.012, 0.02, 1), '#4a3a22', s * 0.058, 0.044, 0.135);
    return crMerge([neck, l, eye(-1), eye(1), lid(-1), lid(1)]);
  });
  crMesh(hg, CRM.solid, head, 0, 0, 0.02, false);
  // nageoires : contour (x vers l'extérieur, z vers l'avant), épaisses au bord d'attaque, écailles claires cernées
  const fin = (key, pts, th) => crGeo(key, () => {
    const L = Math.max(...pts.map(p => p[0])), geo = thickFlat(pts, th, th * 0.25, (a, b) => 1 - 0.7 * Math.min(1, a / L));
    colorize(geo, crC('#4a3a24'));
    return crShade(geo, (x, y, z, k) => {
      const v = Math.abs(Math.sin(x * 60)) + Math.abs(Math.sin(z * 60 + x * 20));
      k.set('#5a4428').lerp(crC('#c8b080'), 0.4 * smooth(1.0, 1.7, v)); if (v < 0.3) k.set('#2a2012');
      if (z < -0.04 * (1 - x / L) - 0.01 && x > L * 0.25) k.lerp(crC('#d8c8a0'), 0.35);   // bord de fuite clair
    });
  });
  const ff = fin('ttFF2', [[0, -0.07], [0.18, -0.07], [0.38, -0.05], [0.52, 0.0], [0.58, 0.05], [0.5, 0.06], [0.32, 0.075], [0.14, 0.085], [0, 0.07]], 0.04);
  const rf = fin('ttRF2', [[0, -0.05], [0.12, -0.07], [0.22, -0.035], [0.22, 0.02], [0.12, 0.045], [0, 0.05]], 0.03);
  const mkFin = (geo, parent, side, x, z) => { const piv = crPiv(parent, x, -0.01, z), m = crMesh(geo, CRM.solid, piv); m.scale.x = side; m.castShadow = true; return piv; };
  const fl = { fl: mkFin(ff, body, -1, -0.3, 0.2), fr: mkFin(ff, body, 1, 0.3, 0.2), rl: mkFin(rf, body, -1, -0.22, -0.34), rr: mkFin(rf, body, 1, 0.22, -0.34) };
  crMesh(crGeo('ttTail', () => crMerge([crPart(new THREE.ConeGeometry(0.03, 0.1, 6).rotateX(-Math.PI / 2), '#5a4a30', 0, -0.01, -0.5)])), CRM.solid, body);
  return { g, body, head, ...fl };
}
// ── raie manta : un grand disque aux ailes en faucille (bord d'attaque bombé, bord de fuite creusé, pointes effilées),
//    corps épais au centre ; dos noir à deux taches d'épaules blanches en chevron, liseré gris au bord de fuite ;
//    ventre blanc semé de taches sombres, fentes branchiales, bout des ailes sombre ; tête large à bouche frontale
//    entre deux nageoires céphaliques roulées, yeux sur les côtés, petite dorsale et queue en fouet.
//    Les ailes battent en ondulant (sommets recalculés à chaque image, base = [x, y, z, envergure]).
const MANTA_MAT = lam({ vertexColors: true, side: THREE.DoubleSide }, { caus: false });
function mantaModel() {
  const NA = 20, NZ = 14, S = 2.1;
  const le = a => 0.95 - 1.3 * Math.pow(Math.max(0, (a - 0.28) / (S - 0.28)), 1.35);   // bord d'attaque : tête droite puis aile bombée
  const te = a => -0.8 + 0.42 * Math.pow(a / S, 0.6);                                     // bord de fuite creusé (faucille)
  const pos = [], col = [], idx = [], base = [];
  const black = crC('#121418'), grey = crC('#3c4046'), white = crC('#e8ecec'), belly = crC('#f2f4f2');
  for (const top of [1, -1]) {
    const b0 = pos.length / 3;
    for (let j = 0; j <= NZ; j++) for (let i = -NA; i <= NA; i++) {
      const u = Math.abs(i) / NA, a = Math.pow(u, 1.25) * S, f = j / NZ, z = lerp(te(a), le(a), f), x = Math.sign(i) * a;
      const prof = Math.pow(Math.sin(Math.PI * clamp(f * 1.02)), 0.6) * (1 - 0.35 * f * f);
      const th = (0.2 * Math.exp(-Math.pow(a / 0.5, 2)) + 0.028 * (1 - a / S) + 0.004) * prof;
      const y = top > 0 ? th : -th * 0.5;
      pos.push(x, y, z); base.push(x, y, z, a);
      let c;
      if (top > 0) {
        c = black.clone();
        // taches d'épaules : un chevron blanc de chaque côté, de l'arrière de la tête vers le milieu de l'aile
        const zc = le(a) - 0.25 - (a - 0.45) * 0.35, sh = smooth(0.3, 0.12, Math.abs(a - 0.78)) * smooth(0.22, 0.08, Math.abs(z - zc));
        c.lerp(white, sh * 0.92);
        if (f < 0.12 && a > 0.4) c.lerp(grey, 0.6);   // liseré du bord de fuite
        c.multiplyScalar(0.9 + 0.2 * noise(x * 4, z * 4));
      } else {
        c = belly.clone();
        if (noise(x * 4.5 + 3, z * 4.5) > 0.32 && a < 1.3) c.lerp(black, 0.8);   // taches du ventre (propres à chaque individu)
        if (a > 1.45) c.lerp(black, smooth(1.45, 1.85, a) * 0.85);               // bout des ailes sombre
        if (f < 0.06) c.lerp(grey, 0.7);
        if (a > 0.16 && a < 0.4 && z > 0.18 && z < 0.62 && Math.abs(Math.sin((z - 0.18) / 0.44 * Math.PI * 5)) < 0.3) c.lerp(crC('#2a2a30'), 0.75);   // fentes branchiales
        if (a < 0.3 && z > 0.84) c.lerp(crC('#5a5a60'), 0.5);
      }
      col.push(c.r, c.g, c.b);
    }
    const W = 2 * NA + 1;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < 2 * NA; i++) { const q = b0 + j * W + i; if (top > 0) idx.push(q, q + W, q + 1, q + 1, q + W, q + W + 1); else idx.push(q, q + 1, q + W, q + 1, q + W + 1, q + W); }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const g = new THREE.Group(), wing = new THREE.Mesh(geo, MANTA_MAT); wing.castShadow = true; wing.frustumCulled = false; g.add(wing);
  const extra = crGeo('mantaX2', () => {
    const parts = [];
    for (const s of [-1, 1]) {
      // nageoires céphaliques : deux palettes roulées vers l'intérieur, de part et d'autre de la bouche
      const cf = crLoft([{ z: 0.86, w: 0.03, h: 0.07, y: 0 }, { z: 0.98, w: 0.035, h: 0.085, y: -0.01 }, { z: 1.12, w: 0.03, h: 0.075, y: -0.03 }, { z: 1.2, w: 0.015, h: 0.04, y: -0.045 }], 7, '#1a1c20', '#c8ccce');
      parts.push(crPart(cf, null, s * 0.3, 0.0, 0, 0, s * 0.12, s * 0.5));
      parts.push(crPart(crEll(0.035, 0.032, 0.03, 1), '#0a0a0a', s * 0.39, 0.035, 0.84), crPart(crEll(0.022, 0.022, 0.018, 1), '#d8d0b0', s * 0.405, 0.036, 0.85));   // yeux sur les côtés
    }
    parts.push(crPart(crEll(0.24, 0.045, 0.05, 1), '#08080a', 0, -0.015, 0.94));   // bouche, large et frontale
    parts.push(crPart(thickYZ([[-0.6, 0.06], [-0.74, 0.15], [-0.8, 0.12], [-0.78, 0.05]], 0.02, 0.004), '#121418'));   // petite dorsale
    parts.push(crPart(new THREE.CylinderGeometry(0.004, 0.03, 1.4, 6), '#121418', 0, 0.03, -1.48, Math.PI / 2, 0, 0));   // queue en fouet
    return crMerge(parts);
  });
  crMesh(extra, CRM.solid, g);
  return { g, wing, base: new Float32Array(base), ph: rnd() * TAU };
}
function mantaFlap(m, dt, sp) {
  m.ph += dt * (0.9 + sp * 0.6);
  const P = m.wing.geometry.attributes.position, B = m.base;
  for (let i = 0; i < P.count; i++) { const a = B[i * 4 + 3], s = Math.sin(m.ph - a * 1.1); P.setY(i, B[i * 4 + 1] + 0.34 * s * Math.pow(a / 2.1, 1.5) * 2.1 + 0.03 * Math.cos(m.ph * 2 - B[i * 4 + 2] * 2) * a); }
  P.needsUpdate = true; m.wing.geometry.computeVertexNormals();
}
// ── courbure continue des cétacés : un seul maillage, plié le long de sa colonne à chaque image (plus de pivot
//    rigide entre le corps et la queue, donc plus de cassure visible au pédoncule). spec : une rampe [zCentre, demi-largeur]
//    par articulation ; angles() rend les angles de chaque articulation (ceux des pivots vides tail / fluke).
function cetBend(geo, mat, parent, spec, angles) {
  const g = geo.clone(), mesh = crMesh(g, mat, parent, 0, 0, 0, true); mesh.frustumCulled = false;
  const P = g.attributes.position, base = Float32Array.from(P.array), N = 40;
  let zMin = 0; for (let i = 2; i < base.length; i += 3) zMin = Math.min(zMin, base[i]);
  const z0 = Math.max(...spec.map(([c, h]) => c + h)), ds = (z0 - zMin) / N;
  const cy = new Float32Array(N + 1), cz = new Float32Array(N + 1), ph = new Float32Array(N + 1), last = [NaN, NaN];
  const ramp = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  mesh.onBeforeRender = () => {
    const a = angles(); if (a[0] === last[0] && a[1] === last[1]) return; last[0] = a[0]; last[1] = a[1];
    for (let i = 0; i <= N; i++) { const zr = z0 - i * ds; let p = 0; for (let j = 0; j < spec.length; j++) { const [c, h] = spec[j]; p += a[j] * ramp((c + h - zr) / (2 * h)); } ph[i] = p; }
    cy[0] = 0; cz[0] = z0;
    for (let i = 1; i <= N; i++) { const pm = (ph[i - 1] + ph[i]) / 2; cy[i] = cy[i - 1] + Math.sin(pm) * ds; cz[i] = cz[i - 1] - Math.cos(pm) * ds; }
    const A = P.array;
    for (let k = 0; k < base.length; k += 3) {
      const y = base[k + 1], z = base[k + 2], sd = z0 - z;
      if (sd <= 0) { A[k + 1] = y; A[k + 2] = z; continue; }
      const f = sd / ds, i = Math.min(Math.floor(f), N - 1), u = f - i;
      const sy = cy[i] + (cy[i + 1] - cy[i]) * u, sz = cz[i] + (cz[i + 1] - cz[i]) * u, q = ph[i] + (ph[i + 1] - ph[i]) * u;
      A[k + 1] = sy + y * Math.cos(q); A[k + 2] = sz + y * Math.sin(q);
    }
    P.needsUpdate = true;
  };
  return mesh;
}
// anneaux de lissage → anneaux intermédiaires (Catmull-Rom sur chaque grandeur), pour des corps sans cassure
const CET_MAT = lam({ vertexColors: true });
function crRings(R, sub) {
  const keys = ['z', 'w', 'ht', 'hb', 'y'], g = (r, k) => r[k] ?? (k === 'ht' || k === 'hb' ? r.h : 0), out = [];
  for (let i = 0; i < R.length - 1; i++) for (let s = 0; s < sub; s++) {
    const t = s / sub, p0 = R[Math.max(0, i - 1)], p1 = R[i], p2 = R[i + 1], p3 = R[Math.min(R.length - 1, i + 2)], o = {};
    for (const k of keys) { const a = g(p0, k), b = g(p1, k), c = g(p2, k), d = g(p3, k); o[k] = 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t); }
    out.push(o);
  }
  const L = R[R.length - 1]; out.push({ z: L.z, w: L.w, ht: g(L, 'ht'), hb: g(L, 'hb'), y: L.y || 0 }); return out;
}
// hauteur du dos (ou du ventre) d'un corps lissé, en (x, z)
const crSurfY = (RR, x, z, top = true) => { let r = RR[0]; for (const q of RR) if (Math.abs(q.z - z) < Math.abs(r.z - z)) r = q; const e = Math.sqrt(Math.max(0, 1 - (x / r.w) ** 2)); return r.y + (top ? r.ht : -r.hb) * e; };
// ── grand dauphin (Tursiops) : corps fuselé, melon bombé, rostre court séparé par un pli, cape gris foncé sur le dos,
//    flancs gris clair, ventre blanc ; dorsale en faucille, pectorales effilées ; la queue se plie (tail.rotation.x = angle)
function dolphinModel() {
  const g = new THREE.Group(), body = crPiv(g), tail = crPiv(body, 0, 0, -0.35);
  const geo = crGeo('dfBody2', () => {
    const R = [[-1.12, .02, .03, .03, 0], [-1.02, .03, .065, .06, 0], [-0.85, .055, .1, .095, 0], [-0.6, .1, .15, .145, 0], [-0.3, .16, .2, .195, 0], [0.0, .205, .235, .22, .005],
      [0.3, .21, .23, .21, .01], [0.52, .185, .205, .175, .01], [0.68, .15, .17, .13, .005], [0.78, .115, .145, .095, 0], [0.85, .085, .105, .07, -.012], [0.895, .05, .045, .05, -.042],
      [0.97, .04, .032, .036, -.05], [1.06, .024, .02, .022, -.055], [1.09, .01, .008, .01, -.055]].map(([z, w, ht, hb, y]) => ({ z, w, ht, hb, y }));
    const l = crLoft(crRings(R, 3), 20, '#3e4852', '#e6eaea');
    crShade(l, (x, y, z, k) => {
      const cape = 0.06 + 0.05 * Math.sin((z + 0.1) * 2.6) - (z > 0.6 ? 0.04 : 0);
      k.set('#7e8a95'); if (y > cape) k.lerp(crC('#36404a'), smooth(cape, cape + 0.05, y));
      k.lerp(crC('#e8ecec'), smooth(-0.04, -0.14, y + (z > 0.85 ? 0.04 : 0)));
      if (z > 0.6 && z < 0.8 && Math.abs(y - 0.01 + (z - 0.6) * 0.25) < 0.012) k.multiplyScalar(0.75);   // trait de l'œil à la pectorale
    });
    const dor = crPart(thickYZ([[0.22, 0.19], [0.12, 0.34], [0.0, 0.44], [-0.1, 0.49], [-0.08, 0.44], [-0.07, 0.34], [-0.13, 0.24], [-0.22, 0.19]], 0.045, 0.006, (z, y) => 1 - 0.6 * smooth(0.2, 0.48, y)), '#363f48');
    const parts = [l, dor, crPart(crEll(0.022, 0.006, 0.012, 1), '#1a2026', 0, 0.172, 0.6)];   // évent
    for (const s of [-1, 1]) {
      parts.push(crPart(crEll(0.014, 0.012, 0.016, 1), '#0a0a0a', s * 0.112, 0.022, 0.76), crPart(crEll(0.02, 0.016, 0.022, 1), '#4a5560', s * 0.107, 0.022, 0.758));
      parts.push(crPart(thickFlat([[0, 0.06], [0.14, 0.0], [0.27, -0.09], [0.3, -0.13], [0.22, -0.1], [0.08, -0.06], [0, -0.04]].map(([a, b]) => [a * s, b]), 0.035, 0.005, a => 1 - 0.6 * Math.abs(a) / 0.3), '#4a5560', s * 0.16, -0.12, 0.42, 0, 0, -s * 0.5));
    }
    return crSmooth(crMerge(parts));
  });
  const fg = crGeo('dfFluke2', () => {
    const fp = [[0, -0.73], [0.14, -0.8], [0.3, -0.9], [0.36, -0.98], [0.26, -0.97], [0.12, -0.92], [0, -0.87], [-0.12, -0.92], [-0.26, -0.97], [-0.36, -0.98], [-0.3, -0.9], [-0.14, -0.8]];
    const geo = crPart(thickFlat(fp.map(([x, z]) => [x, 0.35 - z]), 0.045, 0.006, a => 1 - 0.65 * Math.min(1, Math.abs(a) / 0.36)), '#363f48');
    return crSmooth(crShade(geo, (x, y, z, k) => { if (y < 0) k.lerp(crC('#9aa6ae'), 0.45); }));
  });
  const spec = [[-0.4, 0.3], [-1.0, 0.15]], ang = () => [tail.rotation.x, tail.rotation.x * 0.6];
  cetBend(geo, CET_MAT, body, spec, ang); cetBend(fg, CET_MAT, body, spec, ang);
  return { g, body, tail };
}
// ── baleine à bosse (Megaptera) : longue silhouette sombre, tête plate semée de tubercules, sillons de la gorge,
//    très longues pectorales blanches au bord bosselé, petite dorsale sur une bosse, caudale au bord dentelé, dessous tacheté.
//    fin = rorqual commun : pas de tubercules, gris ardoise, mâchoire inférieure droite blanche, dorsale en faucille plus en arrière.
//    tail / fluke sont des pivots vides : leurs rotation.x donnent la courbure du corps (cetBend)
function whaleModel(fin = false) {
  const g = new THREE.Group(), body = crPiv(g), tail = crPiv(body, 0, 0, -2.2), fluke = crPiv(tail, 0, 0, -3.6);
  const top = fin ? '#3e464e' : '#1e2228', mott = fin ? '#4e5862' : '#3a4048';
  const geo = crGeo('whBody2' + fin, () => {
    const R = [{ z: -5.9, w: 0.16, ht: 0.25, hb: 0.2, y: 0.1 }, { z: -5.2, w: 0.33, ht: 0.55, hb: 0.38, y: 0.1 }, { z: -4.0, w: 0.7, ht: 0.9, hb: 0.75, y: 0.05 }, { z: -2.3, w: 1.0, ht: 1.15, hb: 1.05, y: 0 },
      { z: -0.5, w: 1.3, ht: 1.35, hb: 1.35, y: 0 }, { z: 1.5, w: 1.35, ht: 1.3, hb: 1.45, y: -0.05 }, { z: 3.2, w: 1.18, ht: 0.95, hb: 1.3, y: -0.15 },
      { z: 4.6, w: 0.88, ht: 0.55, hb: 0.9, y: -0.3 }, { z: 5.6, w: 0.52, ht: 0.25, hb: 0.52, y: -0.45 }, { z: 6.05, w: 0.24, ht: 0.12, hb: 0.24, y: -0.5 }, { z: 6.15, w: 0.06, ht: 0.04, hb: 0.06, y: -0.5 }];
    const RR = crRings(R, 3), l = crLoft(RR, 24, top, '#d8dcdc');
    crShade(l, (x, y, z, k) => {
      if (y > -0.35) { k.set(top); if (noise(x * 2, z * 2) > 0.25) k.lerp(crC(mott), 0.5); }
      else { k.set(top).lerp(crC('#dfe3e3'), smooth(-0.35, -0.75, y));
        if (z > 1.2 && Math.abs(Math.sin(x * 9)) < 0.22) k.multiplyScalar(0.72);   // sillons de la gorge
        if (!fin && z < 1.2 && noise(x * 3, z * 3) > 0.2) k.lerp(crC(top), 0.5); }
      if (fin && x < 0 && z > 3.6 && y < 0) k.lerp(crC('#e8ecec'), 0.85);   // mâchoire droite blanche du rorqual
      if (Math.abs(y - (-0.3 + (z - 4.6) * 0.05)) < 0.05 && z > 4.3 && Math.abs(x) > 0.3) k.multiplyScalar(0.55);   // commissure
    });
    const parts = [l];
    if (!fin) for (let i = 0; i < 26; i++) {   // tubercules : bosses aplaties, posées sur le rostre et le long de la mâchoire
      const row = i % 3, z = 4.2 + Math.floor(i / 3) * 0.22, x = (row - 1) * 0.22 * (1 - (z - 4.2) / 3) + (i % 2 ? 0.05 : -0.05);
      parts.push(crPart(crEll(0.075, 0.035, 0.075, 1), '#2a2e34', x, crSurfY(RR, x, z) - 0.005, z));
    }
    for (const s of [-1, 1]) parts.push(crPart(crEll(0.08, 0.06, 0.08, 1), '#0a0a0a', s * 0.93, -0.25, 4.0), crPart(crEll(0.11, 0.09, 0.11, 1), mott, s * 0.9, -0.25, 3.98));
    parts.push(crPart(crEll(0.16, 0.03, 0.08, 1), '#101214', 0, crSurfY(RR, 0, 3.4) - 0.01, 3.4));   // évents
    parts.push(crPart(fin ? thickYZ([[-2.6, 1.05], [-2.85, 1.3], [-3.15, 1.62], [-3.1, 1.48], [-3.15, 1.2], [-3.4, 1.0]], 0.18, 0.03, (z, y) => 1 - 0.6 * smooth(1.1, 1.6, y))
      : thickYZ([[-1.9, 1.0], [-1.6, 1.45], [-1.3, 1.5], [-1.0, 1.25]], 0.22, 0.03, (z, y) => 1 - 0.6 * smooth(1.1, 1.5, y)), top));
    return crSmooth(crMerge(parts));
  });
  const fg = crGeo('whFluke2' + fin, () => {
    const half = []; for (let i = 0; i <= 10; i++) { const f = i / 10, x = f * 2.1; half.push([x, -0.35 - f * f * 0.9 - (fin ? 0 : (i % 2) * 0.1)]); }
    half.push([2.15, -1.2], [1.5, -0.4], [0.6, 0.1]);
    const all = [...half, [0, 0.2], ...half.slice(1).reverse().map(([x, z]) => [-x, z])];
    const geo = thickFlat(all.map(([x, z]) => [x, -z]), 0.26, 0.03, a => 1 - 0.7 * Math.min(1, Math.abs(a) / 2.15)); colorize(geo, crC(top));
    crShade(geo, (x, y, z, k) => { if (y < -0.01) { k.set(fin ? '#c8ccd0' : '#d8dcdc'); if (noise(x * 2.5 + 7, z * 2.5) > 0.18) k.lerp(crC('#2a2e34'), 0.8); } });
    return crSmooth(geo.translate(0, 0.1, -5.8));
  });
  const spec = [[-2.6, 1.6], [-5.8, 0.6]], ang = () => [tail.rotation.x, fluke.rotation.x];
  cetBend(geo, CET_MAT, body, spec, ang); cetBend(fg, CET_MAT, body, spec, ang);
  const pec = crGeo('whPec2' + fin, () => {
    const pts = [[0, 0.25]]; for (let i = 0; i <= 12; i++) { const f = i / 12; pts.push([f * 3.9, 0.25 - f * 0.12 + (fin ? 0 : Math.abs(Math.sin(i * 1.6)) * 0.07)]); }   // bord d'attaque bosselé
    pts.push([3.95, -0.02], [3.4, -0.12], [2, -0.3], [0.6, -0.36], [0, -0.35]);
    const geo = thickFlat(pts, 0.2, 0.03, a => 1 - 0.65 * Math.min(1, a / 3.9)); colorize(geo, crC(fin ? '#4a525a' : '#e4e8e8'));
    return crSmooth(crShade(geo, (x, y, z, k) => { if (!fin && y > 0 && x < 2.5 && noise(x * 3, z * 3) > 0.1) k.lerp(crC('#2a2e34'), 0.7); if (fin && y < 0) k.lerp(crC('#d0d4d4'), 0.6); }));
  });
  const pl = crPiv(body, -1.2, -0.7, 2.6), pr = crPiv(body, 1.2, -0.7, 2.6);
  crMesh(pec, CET_MAT, pr).rotation.y = -0.5; const ml = crMesh(pec, CET_MAT, pl); ml.scale.x = -1; ml.rotation.y = 0.5;
  return { g, body, tail, fluke, pl, pr };
}
// ── poisson-clown : orange vif, trois bandes blanches liserées de noir
function clownModel() {
  const g = new THREE.Group();
  // corps trapu, nageoires arrondies orange liserées de noir, trois bandes blanches cerclées de noir (tête, milieu, pédoncule)
  const geo = crGeo('clown', () => fishGeo(0.17, 0.075, 0.034, (c, y, z) => {
    c.set('#f27818').lerp(C('#f7a04a'), smooth(0, -0.45, y));
    for (const [b, wd] of [[0.3, 0.045], [-0.02, 0.06], [-0.34, 0.035]]) { const d = Math.abs(z - b - y * 0.05); if (d < wd) c.set('#fbfbf4'); else if (d < wd + 0.022) c.set('#141414'); }
  }, false, { m: 0.5, ped: 0.34, q: 2.4, drop: 0.08, arch: 0.04, tail: 'round', tl: 0.2, ts: 0.5, dors: [{ a: 0.2, b: 0.76, h: 0.3, rear: 0.85, spines: 9, sweep: 0.2 }], anal: { a: 0.12, b: 0.38, h: 0.3, rear: 0.85, sweep: 0.2 },
    pec: 0.2, pel: 0.12, finC: '#f07a1a', finK: 0.6, edge: '#141414', edgeK: 0.75, eye: 1.25, eyeC: '#e8902a' }));
  const m = new THREE.Mesh(geo, fishMat); m.castShadow = true; g.add(m);
  return g;
}

// ── embruns et souffles : particules blanches (souffle de la baleine, éclaboussures des sauts)
const SPRAY_N = 600;
function buildSpray() {
  const geo = new THREE.BufferGeometry(), p = new Float32Array(SPRAY_N * 3).fill(-999), a = new Float32Array(SPRAY_N * 2);
  geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('aA', new THREE.BufferAttribute(a, 2));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color(1, 1, 1) }, uPx: { value: 1 } }, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`uniform float uPx; attribute vec2 aA; varying float vA;
      void main(){ vA = aA.x; vec4 mv = viewMatrix * vec4(position, 1.); float d = max(1., -mv.z); gl_PointSize = vA > 0. ? clamp(aA.y * 90. / d * uPx, 1.5, 120.) : 0.; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`uniform vec3 uCol; varying float vA;
      void main(){ float r = length(gl_PointCoord - 0.5) * 2.; float a = exp(-r * r * 3.) * vA; if (a < 0.01) discard; gl_FragColor = vec4(uCol, a); }`,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 3; scene.add(pts);
  BIGF.spray = { pts, P: [], i: 0 };
  for (let i = 0; i < SPRAY_N; i++) BIGF.spray.P.push({ x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 1, s: 1 });
}
function sprayEmit(x, y, z, n, v, up, life, size, spread = 0.3) {
  const S = BIGF.spray; if (!S) return;
  for (let k = 0; k < n; k++) {
    const p = S.P[S.i]; S.i = (S.i + 1) % SPRAY_N; const a = rnd() * TAU, h = rnd() * v;
    Object.assign(p, { x: x + Math.cos(a) * spread * rnd(), y, z: z + Math.sin(a) * spread * rnd(), vx: Math.cos(a) * h, vy: up * R(0.6, 1.1), vz: Math.sin(a) * h, t: 0, life: life * R(0.7, 1.3), s: size * R(0.7, 1.3) });
  }
}
function updateSpray(dt) {
  const S = BIGF.spray; if (!S) return;
  const pos = S.pts.geometry.attributes.position.array, A = S.pts.geometry.attributes.aA.array;
  for (let i = 0; i < SPRAY_N; i++) {
    const p = S.P[i];
    if (p.y < -900) { A[i * 2] = 0; continue; }
    p.t += dt; if (p.t > p.life) { p.y = -999; A[i * 2] = 0; continue; }
    p.vy -= 3.5 * dt; p.vx *= 1 - dt * 0.8; p.vz *= 1 - dt * 0.8; p.x += (p.vx + Math.cos(WIND.a) * 1.2) * dt; p.y += p.vy * dt; p.z += (p.vz + Math.sin(WIND.a) * 1.2) * dt;
    const k = p.t / p.life; pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; A[i * 2] = Math.sin(Math.PI * Math.min(1, k * 1.4)) * 0.55 * (1 - k); A[i * 2 + 1] = p.s * (1 + k * 1.5);
  }
  S.pts.geometry.attributes.position.needsUpdate = true; S.pts.geometry.attributes.aA.needsUpdate = true;
  S.pts.material.uniforms.uCol.value.copy(hemi.color).multiplyScalar(hemi.intensity * 0.7).add(_tcol.copy(sun.color).multiplyScalar(sun.intensity * 0.3));
  S.pts.material.uniforms.uPx.value = renderer.getPixelRatio();
}
// splash : anneaux sur l'eau, bulles, embruns, et le son (atténué par la distance)
function bigSplash(x, z, k) {
  const y = waterH(x, z);
  for (let i = 0; i < 3; i++) setTimeout(() => spawnRing(x + R(-k, k) * 0.3, z + R(-k, k) * 0.3, 1.6 * k, 1.8 + k * 0.3), i * 140);
  sprayEmit(x, y, z, Math.round(12 * k), 1.6 * k, 2.6 * Math.sqrt(k), 1.3, 0.5 * k, 0.4 * k);
  spawnBubbles(x, y - 0.5, z, Math.round(8 * k), 0.5 * k);
  const d = Math.hypot(camera.position.x - x, camera.position.z - z); if (d < 220) audio.splash(Math.min(2, k * 0.6) * smooth(220, 20, d));
}

// ════════════════════════════════════════════════════════════════════
//  Mise en place (à l'approche de l'île) et comportements
// ════════════════════════════════════════════════════════════════════
const R0T = () => TROP.Aw * TROP.Rr;
function buildBigFauna() {
  BIGF.on = true; buildSpray();
  for (let i = 0; i < 7; i++) { const m = turtleModel(); m.g.scale.setScalar(R(0.85, 1.2)); scene.add(m.g); BIGF.turtles.push({ m, on: false, st: 'cruise', t: 0, yaw: 0, pitch: 0, sp: 0.4, ph: rnd() * TAU, breathT: R(30, 90) }); }
  const [px, pz] = tW(470, 8);
  for (let i = 0; i < 2; i++) { const m = mantaModel(); m.g.scale.setScalar(R(1.0, 1.25)); scene.add(m.g); BIGF.mantas.push({ m, cx: px, cz: pz, a: i * Math.PI, r: R(9, 16), y: -R(6, 10), loop: 0, loopT: R(20, 50), yaw: 0, pitch: 0, roll: 0, dir: i ? 1 : -1 }); }
  BIGF.pod = { a: 0.3, x: 0, z: 0, yaw: 0, sp: 3, mode: 'tour', t: 0 };
  for (let i = 0; i < 6; i++) { const m = dolphinModel(); m.g.scale.setScalar(R(0.95, 1.1)); scene.add(m.g); BIGF.dolphins.push({ m, off: V(R(-5, 5), 0, R(-6, 6)), ph: R(0, 10), per: R(3.5, 6.5), x: 0, y: -1, z: 0, yaw: 0, pitch: 0, roll: 0, leap: null, spin: 0 }); }
  { const m = whaleModel(); scene.add(m.g); BIGF.whale = { m, a: 2.2, st: 'deep', t: R(20, 50), y: -25, pitch: 0, roll: 0, yaw: 0, breaths: 0, x: 0, z: 0, blowT: 0, tailK: 0 }; }
  for (let i = 0; i < 18; i++) { const g = clownModel(); g.visible = false; scene.add(g); BIGF.clowns.push({ g, home: null, x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, t: 0, yaw: 0, hide: 0 }); }
}
const inLagoon = (x, z) => { const o = {}; tropShape(x, z, o); return o.e; };
// ── tortues
function turtleSpawn(T) {
  const cx = camTarget.x, cz = camTarget.z;
  for (let n = 0; n < 25; n++) {
    const a = R(0, TAU), r = T.init ? R(45, 80) : R(10, 70), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, fl = terrainH(x, z);
    if (fl > -2.2 || fl < -30 || Math.hypot(x - TROP.x, z - TROP.z) > R0T() + 120 || openLakeAt(x, z)) continue;
    Object.assign(T, { on: true, x, z, y: fl + R(1, Math.min(6, -fl - 1)), yaw: R(0, TAU), st: 'cruise', t: R(8, 20) });
    T.m.g.visible = true; T.init = true; return;
  }
  T.on = false; T.m.g.visible = false;
}
function updateTurtles(dt, t, who) {
  for (const T of BIGF.turtles) {
    if (!T.on || Math.hypot(T.x - camTarget.x, T.z - camTarget.z) > 110) { turtleSpawn(T); if (!T.on) continue; }
    const fl = terrainH(T.x, T.z), sf = waterH(T.x, T.z), dW = who ? Math.hypot(who.x - T.x, who.y - T.y, who.z - T.z) : 99;
    T.t -= dt; T.breathT -= dt;
    if (dW < 2.6 && T.st !== 'flee') { T.st = 'flee'; T.t = R(4, 7); T.yaw = Math.atan2(T.x - who.x, T.z - who.z) + R(-0.5, 0.5); }
    else if (T.breathT < 0 && T.st !== 'breathe' && T.st !== 'flee') { T.st = 'breathe'; T.t = 99; }
    else if (T.t < 0 && T.st !== 'breathe') { T.st = T.st === 'graze' || rnd() < 0.5 ? 'cruise' : 'graze'; T.t = T.st === 'graze' ? R(10, 25) : R(10, 22); }
    let ty = fl + 2.5, sp = 0.45, turn = Math.sin(t * 0.13 + T.ph) * 0.25;
    if (T.st === 'graze') { ty = fl + 0.32; sp = 0.04; turn *= 0.2; }
    else if (T.st === 'flee') { ty = Math.max(fl + 1, T.y - 1); sp = 1.4; turn = 0; }
    else if (T.st === 'breathe') { ty = sf - 0.12; sp = 0.35; if (T.y > sf - 0.35) { T.surfT = (T.surfT || 0) + dt; if (T.surfT > 3.5) { T.surfT = 0; T.st = 'cruise'; T.t = R(8, 15); T.breathT = R(50, 110); spawnRing(T.x, T.z, 1.2, 1.6); } else if (Math.random() < dt * 0.8) spawnRing(T.x + Math.sin(T.yaw) * 0.5, T.z + Math.cos(T.yaw) * 0.5, 0.6, 1.2); } }
    // évite les hauts-fonds et les rochers devant elle, reste près de l'île
    const ax = T.x + Math.sin(T.yaw) * 3, az = T.z + Math.cos(T.yaw) * 3;
    if (terrainH(ax, az) > Math.min(T.y, sf - 0.8) - 0.4 || Math.hypot(ax - TROP.x, az - TROP.z) > R0T() + 140) turn += 1.4;
    T.yaw += turn * dt;
    T.pitch = lerp(T.pitch, clamp((ty - T.y) * 0.6, -0.6, 0.7), dt * 1.5);
    T.sp = lerp(T.sp, sp, dt * 1.2);
    T.x += Math.sin(T.yaw) * Math.cos(T.pitch) * T.sp * dt; T.z += Math.cos(T.yaw) * Math.cos(T.pitch) * T.sp * dt;
    T.y += Math.sin(T.pitch) * T.sp * dt + (ty - T.y) * dt * 0.3; T.y = clamp(T.y, fl + 0.25, sf - 0.08);
    const m = T.m; m.g.position.set(T.x, T.y, T.z); m.g.rotation.set(-T.pitch, T.yaw, Math.sin(t * 0.7 + T.ph) * 0.05, 'YXZ');
    // battements : les nageoires avant « volent », les arrière gouvernent
    T.ph += dt * (0.6 + T.sp * 2.2); const s = Math.sin(T.ph), c = Math.cos(T.ph), amp = T.st === 'graze' ? 0.12 : 0.65;
    m.fl.rotation.set(c * 0.35 * amp, -0.5 - s * 0.25 * amp, -s * amp); m.fr.rotation.set(c * 0.35 * amp, 0.5 + s * 0.25 * amp, s * amp);
    m.rl.rotation.set(0, -0.7 - s * 0.15, 0.2); m.rr.rotation.set(0, 0.7 + s * 0.15, -0.2);
    m.head.rotation.set(T.st === 'graze' ? 0.4 + Math.max(0, Math.sin(t * 2.3 + T.ph)) * 0.3 : Math.sin(t * 0.6) * 0.1, Math.sin(t * 0.4 + T.ph) * 0.25, 0);
  }
}
// ── raies manta à la passe
function updateMantas(dt, t) {
  for (const M of BIGF.mantas) {
    const near = Math.hypot(M.cx - camTarget.x, M.cz - camTarget.z) < 160; M.m.g.visible = near; if (!near) continue;
    M.loopT -= dt;
    if (M.loop > 0) {   // boucle verticale (en se nourrissant)
      M.loop -= dt; const k = 1 - M.loop / 7;
      M.pitch = k * TAU; M.a += dt * 0.04 * M.dir;
      const ly = Math.sin(k * TAU) * 3.2; M.ly = ly;
    } else { M.pitch = lerp(M.pitch % TAU, 0, dt); M.a += dt * 0.075 * M.dir; M.ly = lerp(M.ly || 0, 0, dt); if (M.loopT < 0) { M.loop = 7; M.loopT = R(35, 80); } }
    const x = M.cx + Math.cos(M.a) * M.r, z = M.cz + Math.sin(M.a) * M.r, fl = terrainH(x, z);
    const y = clamp(M.y + Math.sin(t * 0.1 + M.r) * 1.5 + (M.ly || 0), fl + 1.5, waterH(x, z) - 1.2);
    const yaw = Math.atan2(-Math.sin(M.a) * M.dir, Math.cos(M.a) * M.dir) ;
    M.roll = lerp(M.roll, -0.35 * M.dir, dt);
    M.m.g.position.set(x, y, z); M.m.g.rotation.set(-M.pitch, yaw, M.roll, 'YXZ');
    mantaFlap(M.m, dt, 0.6);
  }
}
// ── dauphins
// (aussi utilisé pour les grands dauphins de Méditerranée, 07f : autre banc, autre centre)
function updateDolphins(dt, t, who, Pd = BIGF.pod, list = BIGF.dolphins, cx = TROP.x, cz = TROP.z, R1 = R0T() + 140) {
  const bx = BOAT.x, bz = BOAT.z, fw = bFwd();
  const boatNear = P.mode === 'boat' && Math.abs(BOAT.speed) > 1.3 && Math.hypot(bx - Pd.x, bz - Pd.z) < 220;
  const diverNear = who && P.mode === 'dive' && Math.hypot(who.x - Pd.x, who.z - Pd.z) < 140;
  Pd.mode = boatNear ? 'etrave' : diverNear ? 'curieux' : (Pd.mode === 'etrave' && (Pd.t -= dt) > 0) ? 'etrave' : 'tour';
  if (boatNear) Pd.t = 8;
  let tx, tz;
  if (Pd.mode === 'etrave') { tx = bx + fw.x * 6; tz = bz + fw.z * 6; }
  else if (Pd.mode === 'curieux') { const a = t * 0.25; tx = who.x + Math.cos(a) * 7; tz = who.z + Math.sin(a) * 7; }
  else { Pd.a += dt * Pd.sp / R1; tx = cx + Math.cos(Pd.a) * R1; tz = cz + Math.sin(Pd.a) * R1; }
  if (!Pd.init) { Pd.x = tx; Pd.z = tz; Pd.init = true; }
  const dx = tx - Pd.x, dz = tz - Pd.z, dd = Math.hypot(dx, dz), spd = Pd.mode === 'etrave' ? Math.max(3, Math.abs(BOAT.speed) + dd * 0.5) : Pd.mode === 'curieux' ? 2.2 : 3.2;
  if (dd > 0.01) { const k = Math.min(dd, spd * dt); Pd.x += dx / dd * k; Pd.z += dz / dd * k; Pd.yaw = Math.atan2(dx, dz); }
  const vis = Math.hypot(Pd.x - camTarget.x, Pd.z - camTarget.z) < 300;
  for (const D of list) {
    D.m.g.visible = vis; if (!vis) continue;
    const ca = Math.cos(Pd.yaw), sa = Math.sin(Pd.yaw), sc = Pd.mode === 'etrave' ? 0.45 : 1;
    const ox = (D.off.x * ca + D.off.z * sa) * sc, oz = (-D.off.x * sa + D.off.z * ca) * sc;
    const gx = Pd.x + ox, gz = Pd.z + oz, fl = terrainH(gx, gz), sf = waterH(gx, gz);
    D.ph += dt;
    const per = Pd.mode === 'etrave' ? D.per * 0.6 : D.per, k = (D.ph % per) / per, deep = Math.max(fl + 1, sf - (Pd.mode === 'curieux' ? 4 : 1.6));
    let y;
    // saut : la dernière part de la période, en arc ; parfois en vrille
    const leapF = Pd.mode === 'curieux' ? 0 : 0.28;
    if (k > 1 - leapF && sf - fl > 3) {
      const s = (k - (1 - leapF)) / leapF, hgt = D.big || 1.4; y = sf - 0.6 + Math.sin(s * Math.PI) * (hgt + 0.6);
      if (!D.inLeap) { D.inLeap = true; D.big = R(0.9, 2.4); D.spin = rnd() < 0.25 ? 1 : 0; bigSplash(gx, gz, 0.6); }
      D.roll = D.spin ? s * TAU * 2 : 0;
      D.pitch = Math.cos(s * Math.PI) * 0.9;
    } else {
      if (D.inLeap) { D.inLeap = false; bigSplash(gx, gz, D.big > 1.8 ? 1.3 : 0.9); }
      y = lerp(D.y, deep + Math.sin(D.ph * 0.9) * 0.4, dt * 1.5); D.roll = Math.sin(D.ph * 0.5) * 0.2; D.pitch = lerp(D.pitch, clamp((y - D.y) / Math.max(dt, 1e-3) * 0.2, -0.4, 0.4), dt * 3);
    }
    const vx = gx - D.x, vz = gz - D.z; if (Math.hypot(vx, vz) > 0.05) D.yaw = lerpAng(D.yaw, Math.atan2(vx, vz), dt * 4);
    D.x = gx; D.z = gz; D.y = y;
    D.m.g.position.set(D.x, D.y, D.z); D.m.g.rotation.set(-D.pitch, D.yaw, D.roll, 'YXZ');
    D.m.tail.rotation.x = Math.sin(t * (Pd.mode === 'etrave' ? 9 : 6) + D.ph * 3) * 0.32;
  }
}
const lerpAng = (a, b, k) => a + angDiff(b, a) * Math.min(1, k);
// ── baleine à bosse
// (aussi le rorqual commun de Méditerranée, 07f : W.breachP plus faible, W.song faux)
function updateWhale(dt, t, W = BIGF.whale, cx = TROP.x, cz = TROP.z, R1 = R0T() + 380) {
  if (!W) return;
  W.a += dt * (W.sp || 1.4) / R1;
  W.x = cx + Math.cos(W.a) * R1; W.z = cz + Math.sin(W.a) * R1;
  W.yaw = Math.atan2(-Math.sin(W.a), Math.cos(W.a));
  const sf = waterH(W.x, W.z), m = W.m; W.t -= dt;
  let ty = W.y, tp = 0, tail = 0;
  if (W.st === 'deep') { ty = -28; if (W.t < 0) { W.st = 'rise'; W.t = 14; } }
  else if (W.st === 'rise') { ty = sf - 1.6; tp = 0.15; if (W.t < 0) { W.st = rnd() < (W.breachP ?? 0.3) ? 'breach' : 'surface'; W.t = W.st === 'breach' ? 6 : 9; W.breaths = RI(3, 5); W.y0 = W.y; } }
  else if (W.st === 'surface') {
    const k = (W.t % 9) / 9; ty = sf - 1.15 + Math.sin(k * Math.PI) * 0.75; tp = Math.cos(k * Math.PI) * 0.06;
    if (k > 0.45 && !W.blown) { W.blown = true; const h = m.body.localToWorld(V(0, 1.2, 3.6)); sprayEmit(h.x, sf + 0.2, h.z, 40, 0.5, 7.5, 2.6, 1.3, 0.25); const d = Math.hypot(camera.position.x - W.x, camera.position.z - W.z); if (d < 500) audio.blow(smooth(500, 30, d)); }
    if (W.t < 0) { W.blown = false; W.breaths--; W.t = 9; if (W.breaths <= 0) { W.st = 'dive'; W.t = 9; } }
  } else if (W.st === 'dive') {   // le dos roule, la caudale sort de l'eau, elle sonde
    const k = 1 - W.t / 9; ty = sf - 1 - smooth(0.4, 1, k) * 20; tp = -smooth(0.1, 0.7, k) * 0.9; tail = smooth(0.3, 0.75, k) * (1 - smooth(0.85, 1, k));
    if (k > 0.72 && !W.splashed) { W.splashed = true; const f = m.fluke.getWorldPosition(V()); bigSplash(f.x, f.z, 1.6); }
    if (W.t < 0) { W.st = 'deep'; W.t = R(70, 140); W.splashed = false; }
  } else if (W.st === 'breach') {   // saut : jaillit aux deux tiers, bascule sur le flanc, retombe
    const k = 1 - W.t / 6;
    ty = sf - 3 + Math.sin(Math.min(1, k * 1.1) * Math.PI) * 8.5; tp = lerp(1.1, -0.2, k); W.roll = smooth(0.25, 0.8, k) * 1.4;
    if (k > 0.05 && !W.up) { W.up = true; bigSplash(W.x, W.z, 2.2); }
    if (k > 0.82 && !W.down) { W.down = true; bigSplash(W.x + Math.sin(W.yaw) * 3, W.z + Math.cos(W.yaw) * 3, 3.2); }
    if (W.t < 0) { W.st = 'surface'; W.t = 9; W.up = W.down = false; W.roll = 0; }
  }
  if (W.st !== 'breach') W.roll = lerp(W.roll, Math.sin(t * 0.1) * 0.12, dt);
  W.y = W.st === 'breach' ? ty : lerp(W.y, ty, dt * (W.st === 'dive' ? 0.8 : 0.5));
  W.pitch = lerp(W.pitch, tp, dt * (W.st === 'breach' ? 6 : 1.2));
  const vis = Math.hypot(W.x - camTarget.x, W.z - camTarget.z) < 700 && W.y > -24; m.g.visible = vis;
  m.g.position.set(W.x, W.y, W.z); m.g.rotation.set(-W.pitch, W.yaw, W.roll, 'YXZ');
  W.tailK = lerp(W.tailK, tail, dt * 2);
  m.tail.rotation.x = Math.sin(t * 0.7) * 0.12 * (1 - W.tailK) - W.tailK * 0.6; m.fluke.rotation.x = Math.sin(t * 0.7 - 0.6) * 0.18 * (1 - W.tailK) - W.tailK * 0.9;
  m.pl.rotation.z = -0.25 + Math.sin(t * 0.3) * 0.15; m.pr.rotation.z = 0.25 - Math.sin(t * 0.3) * 0.15;
  // le chant, sous l'eau, quand elle n'est pas trop loin
  if (W.song !== false && U.wfUnder.value > 0.5 && (BIGF.songT -= dt) < 0) { BIGF.songT = R(7, 18); const d = Math.hypot(camera.position.x - W.x, camera.position.z - W.z); if (d < 1400) audio.whale(smooth(1400, 100, d)); }
}
// ── poissons-clowns : chacun garde son anémone, tourne au-dessus des tentacules et s'y cache quand on approche
function updateClowns(dt, t, who) {
  if (TROPA.anemDirty) { TROPA.anemDirty = false; TROPA.anems = []; for (const c of TUW.values()) TROPA.anems.push(...(c.g.userData.anems || [])); }
  const cp = camera.position, list = TROPA.anems.filter(a => Math.hypot(a.x - cp.x, a.z - cp.z) < 28).sort((a, b) => Math.hypot(a.x - cp.x, a.z - cp.z) - Math.hypot(b.x - cp.x, b.z - cp.z)).slice(0, 7);
  let i = 0;
  for (const A of list) for (let k = 0; k < 2 + ((A.x * 7 | 0) & 1) && i < BIGF.clowns.length; k++, i++) {
    const F = BIGF.clowns[i];
    if (F.home !== A) { F.home = A; F.x = A.x; F.y = A.y + 0.3; F.z = A.z; F.t = 0; }
    F.t -= dt; const dW = who ? Math.hypot(who.x - A.x, who.y - A.y, who.z - A.z) : 99;
    F.hide = lerp(F.hide, dW < 1.4 ? 1 : 0, dt * 4);
    if (F.t < 0) { F.t = R(0.6, 1.8); const a = R(0, TAU), r = R(0.05, 0.32) * A.s; F.tx = A.x + Math.cos(a) * r; F.tz = A.z + Math.sin(a) * r; F.ty = A.y + R(0.18, 0.45) * A.s; }
    const ty = lerp(F.ty, A.y + 0.12 * A.s, F.hide), dx = F.tx - F.x, dz = F.tz - F.z;
    F.x += dx * dt * 2.2; F.z += dz * dt * 2.2; F.y += (ty - F.y) * dt * 2.5;
    if (Math.hypot(dx, dz) > 0.01) F.yaw = lerpAng(F.yaw, Math.atan2(dx, dz), dt * 8);
    F.g.visible = true; F.g.position.set(F.x, F.y, F.z); F.g.rotation.set(0, F.yaw + Math.sin(t * 9 + k) * 0.15, 0);
  }
  for (; i < BIGF.clowns.length; i++) { BIGF.clowns[i].g.visible = false; BIGF.clowns[i].home = null; }
}
function updateBigFauna(dt, t, who) {
  dt = Math.min(dt, 0.05);
  if (TROPA.near) hideCetaces(); else updateCetaces(dt, t, who);   // dauphins et rorqual de Méditerranée (07f)
  if (!BIGF.on) { if (TROPA.near) buildBigFauna(); else return; }
  const active = TROPA.near;
  for (const T of BIGF.turtles) if (!active) { T.on = false; T.m.g.visible = false; }
  if (!active) { for (const o of [...BIGF.mantas, ...BIGF.dolphins]) o.m.g.visible = false; BIGF.whale.m.g.visible = false; for (const c of BIGF.clowns) c.g.visible = false; return; }
  updateTurtles(dt, t, who); updateMantas(dt, t); updateDolphins(dt, t, who); updateWhale(dt, t); updateClowns(dt, t, who); updateSpray(dt);
  // clics et sifflements des dauphins, sous l'eau
  if (U.wfUnder.value > 0.5 && (BIGF.clickT -= dt) < 0) { BIGF.clickT = R(2, 6); const d = Math.hypot(camera.position.x - BIGF.pod.x, camera.position.z - BIGF.pod.z); if (d < 150) audio.dolphin(smooth(150, 10, d)); }
}

// ──── 07f-cetaces.js
// ════════════════════════════════════════════════════════════════════
//  Cétacés de Méditerranée, partout sauf près de l'île Émeraude (qui a déjà sa faune) :
//  • un banc de grands dauphins (Tursiops) : il tourne au large en sautant, vient jouer à l'étrave quand le
//    voilier file, et tourne autour du plongeur qui descend près de lui ;
//  • un rorqual commun (Balaenoptera physalus) : long et fin, gris ardoise, petite dorsale en faucille,
//    pectorales courtes. Longues apnées, trois à cinq souffles hauts et droits, dos qui roule, et rarement
//    un saut. Il ne chante pas (ses appels sont trop graves pour l'oreille).
//  Les deux suivent le joueur de loin : quand on s'éloigne, leur coin de mer se réinstalle plus loin, en eau
//  profonde. Comportements partagés avec 07e (updateDolphins, updateWhale).
// ════════════════════════════════════════════════════════════════════
const CET = { built: false, pod: null, dolphins: [], whale: null, pc: null, wc: null, clickT: 4, findT: 0 };
const POD_R = 45, FIN_R = 130;
function buildCetaces() {
  CET.built = true; if (!BIGF.spray) buildSpray();
  CET.pod = { a: R(0, TAU), x: 0, z: 0, yaw: 0, sp: 3.2, mode: 'tour', t: 0 };
  for (let i = 0; i < 7; i++) {
    const m = dolphinModel(); m.g.scale.setScalar(R(1.1, 1.3)); m.g.visible = false; scene.add(m.g);   // le grand dauphin est plus massif
    CET.dolphins.push({ m, off: V(R(-6, 6), 0, R(-7, 7)), ph: R(0, 10), per: R(4, 7.5), x: 0, y: -1, z: 0, yaw: 0, pitch: 0, roll: 0, leap: null, spin: 0 });
  }
  // rorqual : le modèle de la baleine, allongé et affiné, pectorales courtes ; ~1,5× plus long que la baleine à bosse
  const m = whaleModel(true); m.g.scale.set(0.85, 0.8, 1.55); m.pl.scale.set(0.28, 1, 0.5); m.pr.scale.set(0.28, 1, 0.5); m.g.visible = false; scene.add(m.g);
  CET.whale = { m, a: R(0, TAU), st: 'deep', t: R(15, 40), y: -25, pitch: 0, roll: 0, yaw: 0, breaths: 0, x: 0, z: 0, blowT: 0, tailK: 0, sp: 2.2, breachP: 0.06, song: false };
}
// un coin de mer assez profond tout autour (le cercle que suivent les bêtes ne doit pas toucher le fond)
function cetSpot(rMin, rMax, depth, ring) {
  for (let k = 0; k < 24; k++) {
    const a = R(0, TAU), r = R(rMin, rMax), x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r;
    if (terrainH(x, z) > depth) continue;
    if (typeof TROP !== 'undefined' && Math.hypot(x - TROP.x, z - TROP.z) < TROP.Aw * TROP.Rr + 700) continue;
    let ok = true; for (let i = 0; i < 10 && ok; i++) { const b = i / 10 * TAU; if (terrainH(x + Math.cos(b) * ring, z + Math.sin(b) * ring) > depth * 0.6) ok = false; }
    if (ok) return { x, z };
  }
  return null;
}
function hideCetaces() {
  if (!CET.built) return;
  for (const D of CET.dolphins) D.m.g.visible = false; CET.whale.m.g.visible = false;
}
function updateCetaces(dt, t, who) {
  if (!CET.built) buildCetaces();
  // réinstallation quand on s'est éloigné (une recherche à la fois, pas à chaque image)
  if ((CET.findT -= dt) <= 0) {
    CET.findT = 1.5;
    if (!CET.pc || Math.hypot(P.x - CET.pc.x, P.z - CET.pc.z) > 380) { const s = cetSpot(110, 240, -9, POD_R + 12); if (s || !CET.pc) { CET.pc = s; CET.pod.init = false; } }
    else if (!CET.wc || Math.hypot(P.x - CET.wc.x, P.z - CET.wc.z) > 900) { const s = cetSpot(260, 480, -28, FIN_R + 30); if (s || !CET.wc) CET.wc = s; }
  }
  if (CET.pc) {
    updateDolphins(dt, t, who, CET.pod, CET.dolphins, CET.pc.x, CET.pc.z, POD_R);
    if (U.wfUnder.value > 0.5 && (CET.clickT -= dt) < 0) { CET.clickT = R(2, 6); const d = Math.hypot(camera.position.x - CET.pod.x, camera.position.z - CET.pod.z); if (d < 150) audio.dolphin(smooth(150, 10, d)); }
  } else for (const D of CET.dolphins) D.m.g.visible = false;
  if (CET.wc) updateWhale(dt, t, CET.whale, CET.wc.x, CET.wc.z, FIN_R); else CET.whale.m.g.visible = false;
  updateSpray(dt);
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
  // matériel de plongée bouteille : bloc sur le dos (robinet, culot), stab (gilet, dosseret, sangles, direct-system),
  // ceinture de plombs, détendeur en bouche (flexible vers le robinet) et octopus jaune sur la poitrine
  const scuba = new THREE.Group(); scuba.visible = false; torso.add(scuba);
  { const tankM = lam({ color: 0xd9d6cf }), bcdM = lam({ color: 0x22262d }), blueM = lam({ color: 0x2f5f9a }), metal = lam({ color: 0x9aa3ab }), hoseM = lam({ color: 0x1b1d21 });
    const tank = new THREE.Group(); tank.position.set(0, 0.25, 0.235); scuba.add(tank);
    add(new THREE.CylinderGeometry(0.088, 0.088, 0.5, 16), tankM, 0, 0, 0, tank);
    add(new THREE.SphereGeometry(0.088, 16, 8, 0, TAU, 0, Math.PI / 2).scale(1, 0.75, 1), tankM, 0, 0.25, 0, tank);   // ogive
    add(new THREE.CylinderGeometry(0.092, 0.092, 0.07, 16), blueM, 0, 0.17, 0, tank);                              // bande
    add(new THREE.CylinderGeometry(0.094, 0.09, 0.09, 16), hoseM, 0, -0.255, 0, tank);                             // culot
    add(new THREE.CylinderGeometry(0.022, 0.026, 0.07, 8), metal, 0, 0.34, 0, tank);                               // robinet
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 10).rotateZ(Math.PI / 2), hoseM, 0.045, 0.36, 0, tank);       // volant
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 10).rotateZ(Math.PI / 2), metal, -0.04, 0.35, 0, tank);       // premier étage
    // stab : gilet sur le buste (un peu plus large que la marinière), dosseret, sangles d'épaule
    add(lathe([[0.17, 0.05], [0.172, 0.14], [0.186, 0.25], [0.196, 0.34], [0.19, 0.4], [0.166, 0.46]], 22, 0.82), bcdM, 0, 0, 0, scuba);
    add(new THREE.BoxGeometry(0.24, 0.42, 0.04), bcdM, 0, 0.24, 0.155, scuba);
    for (const sx of [-1, 1]) add(new THREE.TorusGeometry(0.11, 0.022, 5, 12, Math.PI).rotateY(Math.PI / 2), bcdM, sx * 0.1, 0.42, 0.0, scuba);
    add(new THREE.CylinderGeometry(0.013, 0.013, 0.3, 6).rotateX(0.35), hoseM, -0.13, 0.36, -0.12, scuba);         // direct-system
    add(new THREE.SphereGeometry(0.025, 8, 6), hoseM, -0.13, 0.22, -0.17, scuba);
    add(new THREE.TorusGeometry(0.168, 0.02, 4, 22).rotateX(Math.PI / 2).scale(1, 1, 0.85), hoseM, 0, 0.0, 0, scuba);   // ceinture
    for (const a of [-0.9, -0.35, 0.35, 0.9]) add(new THREE.BoxGeometry(0.05, 0.05, 0.03), metal, Math.sin(a) * 0.17, 0.0, -Math.cos(a) * 0.145, scuba);   // plombs
    add(new THREE.SphereGeometry(0.03, 8, 6), lam({ color: 0xf0c330 }), 0.09, 0.3, -0.17, scuba);                   // octopus
    // flexible du détendeur : du premier étage, par-dessus l'épaule droite, jusqu'à la bouche
    const hc = new THREE.CatmullRomCurve3([V(-0.04, 0.6, 0.235), V(-0.12, 0.66, 0.12), V(-0.14, 0.62, -0.06), V(-0.08, 0.57, -0.17)]);
    add(new THREE.TubeGeometry(hc, 12, 0.014, 5), hoseM, 0, 0, 0, scuba); }
  // deuxième étage du détendeur, dans la bouche (avec la tête)
  const reg = new THREE.Group(); reg.visible = false; head.add(reg);
  add(new THREE.CylinderGeometry(0.04, 0.04, 0.045, 12).rotateX(Math.PI / 2), dark, 0, -0.08, -0.19, reg);
  add(new THREE.BoxGeometry(0.06, 0.025, 0.03), dark, -0.02, -0.115, -0.19, reg);   // moustache d'échappement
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
  const st = { gear: true, walkPh: 0, kickPh: 0, blink: 0, scuba: false };
  function setGear(on) { if (st.gear === on) return; st.gear = on; gear.visible = on; reg.visible = on && st.scuba; legs.forEach(l => { l.fin.visible = on; }); }
  setGear(false);
  // en bouteille : bloc et stab sur le dos, détendeur à la place du tuba, palmes plus courtes
  function setScuba(on) { st.scuba = on; scuba.visible = on; reg.visible = on && st.gear; snork.visible = !on; legs.forEach(l => { l.blade.scale.z = on ? 0.62 : 1; }); }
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
  return { root, body, head, legs, setGear, setScuba, animate, st };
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
const RODE_N = 40, _rM = new THREE.Matrix4(), _rQ = new THREE.Quaternion(), _rA = V(), _rB = V(), _rD = V(), _rS = V(), _rUp = V(0, 1, 0);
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
  // mouillage : ancre posée au fond (la même ancre à jas que celle de la passe, en petit) et son câblot :
  // un bout qui descend de l'étrave en courbe jusqu'au fond, puis quelques mètres de chaîne couchés vers l'ancre
  BOAT.chain = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 5).translate(0, 0.5, 0), lam({ color: 0x4a4640 }), RODE_N);
  BOAT.chain.frustumCulled = false; BOAT.chain.castShadow = true; scene.add(BOAT.chain);
  BOAT.anchorG = new THREE.Group(); { const an = makeAnchor(); an.scale.setScalar(0.4); an.rotation.x = -Math.PI / 2 + 0.12; BOAT.anchorG.add(an); }
  BOAT.anchorG.visible = false; scene.add(BOAT.anchorG);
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
  updateRode();
}
// ── ancre au fond et câblot
function updateRode() {
  const ch = BOAT.chain, ag = BOAT.anchorG, on = BOAT.anchored && !BOAT.moored;
  ch.visible = ag.visible = on; if (!on) { BOAT.anchorYaw = null; return; }
  const ax = BOAT.anchorX, az = BOAT.anchorZ, gy = terrainH(ax, az);
  // l'ancre se pose verge vers le bateau (cap retenu au mouillage), un peu enfoncée côté pattes
  if (BOAT.anchorYaw == null) BOAT.anchorYaw = Math.atan2(-(BOAT.x - ax), -(BOAT.z - az));
  const ya = BOAT.anchorYaw, fx = -Math.sin(ya), fz = -Math.cos(ya);
  ag.position.set(ax, gy + 0.07, az); ag.rotation.set(0, ya, 0);
  const ring = V(ax + fx * 0.45, gy + 0.13, az + fz * 0.45);
  const bow = boatLocal(0, DINGHY.deck, -DINGHY.L / 2);
  // forme : la chaîne repose sur le fond depuis l'organeau jusqu'au point de contact, puis le bout remonte en
  // parabole tangente au fond jusqu'à l'étrave (plus le bateau tire, plus la partie couchée raccourcit)
  const hx = bow.x - ring.x, hz = bow.z - ring.z, h = Math.hypot(hx, hz) || 1e-3, dep = Math.max(0.2, bow.y - ring.y);
  const lie = clamp(h - dep * 1.1, 0, h * 0.7), tx = ring.x + hx / h * lie, tz = ring.z + hz / h * lie;
  const pts = [];
  const nLie = lie > 0.3 ? 12 : 0, nUp = RODE_N + 1 - nLie;
  for (let i = 0; i < nLie; i++) { const u = i / nLie, x = ring.x + (tx - ring.x) * u, z = ring.z + (tz - ring.z) * u; pts.push(V(x, Math.max(terrainH(x, z), ring.y - 0.1) + 0.04, z)); }
  for (let i = 0; i < nUp; i++) { const u = i / (nUp - 1), x = tx + (bow.x - tx) * u, z = tz + (bow.z - tz) * u, y0 = nLie ? terrainH(tx, tz) + 0.04 : ring.y;
    pts.push(V(x, Math.max(y0 + (bow.y - y0) * u * u, terrainH(x, z) + 0.04), z)); }
  for (let i = 0; i < RODE_N; i++) {
    _rA.copy(pts[i]); _rB.copy(pts[i + 1]); _rD.subVectors(_rB, _rA); const L = _rD.length() || 1e-4;
    const chain = i < nLie, r = chain ? 0.022 : 0.012;   // chaîne plus épaisse que le bout
    _rQ.setFromUnitVectors(_rUp, _rD.divideScalar(L)); _rS.set(r, L, r * (chain ? 0.6 : 1)); _rM.compose(_rA, _rQ, _rS); ch.setMatrixAt(i, _rM);
  }
  ch.instanceMatrix.needsUpdate = true;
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
const joy = { x: 0, y: 0, id: null }, touchBtn = { down: false, up: false, inf: false, def: false };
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
  if (e.code === 'KeyB' && !e.repeat && P.mode === 'boat') action3();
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
  if (scubaBoard()) return;   // en bouteille : on retire le bloc, rechargé au compresseur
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
    P.mode = 'swim'; P.yaw = BOAT.yaw;
    if (SCUBA.on) scubaEnter(); else { splash(P.x, P.z, 1.2); toast('À l’eau · Espace : canard pour plonger · Entrée près du bord : remonter à bord'); }
  }
}
function splash(x, z, k = 1) { for (let i = 0; i < 3; i++) setTimeout(() => spawnRing(x + R(-0.3, 0.3), z + R(-0.3, 0.3), 1.6 * k, 1.8), i * 120); spawnBubbles(x, seaLevel(x, z) - 0.4, z, 10 * k, 0.4); audio.splash(k); }
// ── itinéraire à pied (A* sur une grille de 0,5 m autour du trajet) : contourne rochers, arbres, murs, meubles
//  et marches trop hautes ; l'eau est praticable (on s'y met à nager). Renvoie des points de passage, ou null
//  si la ligne droite est libre ou s'il n'y a pas de chemin (on va alors tout droit, comme avant).
//  Pentes : on planifie plus prudemment que la marche (SAFE < MAX_GRADE), on préfère les montées douces, la zone
//  de recherche s'élargit avec la distance (pour contourner une colline), et s'il n'y a pas de chemin complet on va
//  au point atteignable le plus proche de la cible. Bloqué en route : on recalcule, de plus en plus prudent (strict).
function walkPath(tx, tz, strict = 0) {
  const dist = Math.hypot(tx - P.x, tz - P.z), M = clamp(dist * 0.45, 6, 45), SAFE = MAX_GRADE * (0.8 - 0.12 * strict);
  let G = dist < 25 ? 0.25 : 0.5, nx, nz;                                                     // plus fin sur les courts trajets (portes)
  for (;;) { nx = Math.ceil((Math.abs(P.x - tx) + 2 * M) / G); nz = Math.ceil((Math.abs(P.z - tz) + 2 * M) / G); if (nx * nz <= 90000 || G >= 3) break; G *= 1.5; }
  if (nx * nz > 90000) return null;
  const x0 = Math.min(P.x, tx) - M, z0 = Math.min(P.z, tz) - M;
  const N = nx * nz, H = new Float32Array(N), B = new Uint8Array(N), D = new Uint8Array(N);   // B : 1 = bloqué, 2 = eau profonde ; D : ponton, escalier
  let yRef = P.gY;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * G, z = z0 + j * G, k = j * nx + i, g = groundAt(x, z, yRef + 1);
    H[k] = g; D[k] = onDeck(x, z, yRef) ? 1 : 0; if (g - seaLevel(x, z) < WADE) B[k] = 2; else if (collides(x, z, 0.3, g)) B[k] = 1;
  }
  const step = (a, b, L) => B[b] === 2 || (B[b] === 0 && H[b] - H[a] <= (D[a] || D[b] ? 0.42 * L / G : SAFE * L) && H[a] - H[b] <= Math.max(1.2, L * 1.6));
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
  let found = false, it = 0, best = s, bestH = Math.hypot(s % nx - ex, ((s / nx) | 0) - ez);
  while (heap.length && it++ < 140000) {
    const [, k] = pop(); if (done[k]) continue; done[k] = 1; if (k === e) { found = true; break; }
    const i = k % nx, j = (k / nx) | 0, hk = Math.hypot(i - ex, j - ez); if (hk < bestH && B[k] !== 2) { bestH = hk; best = k; }
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue; const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
      const n = jj * nx + ii, L = di && dj ? 1.414 : 1; if (!step(k, n, G * L)) continue;
      if (di && dj && (B[j * nx + ii] === 1 || B[jj * nx + i] === 1)) continue;   // pas de coin coupé contre un obstacle
      const up = Math.max(0, (H[n] - H[k]) / (G * L)), c = cost[k] + L * ((B[n] === 2 ? 1.6 : 1) + up * up * 2.5); if (c < cost[n]) { cost[n] = c; from[n] = k; push(n, c + Math.hypot(ii - ex, jj - ez)); }
    }
  }
  let end = e;
  if (!found) { if (best === s) return null; end = best; }                 // pas de chemin complet : au plus près de la cible
  const pts = []; for (let k = end; k >= 0 && k !== s; k = from[k]) pts.push({ x: x0 + (k % nx) * G, z: z0 + ((k / nx) | 0) * G });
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
  if (caveSDF(x, g + 0.9, z) < 0.3 || caveSDF(x, g + 1.65, z) < 0.2) return null;   // parois et voûte d'une grotte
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
  // en montée : un peu plus lent, nettement au-delà de 60 % (jamais moins de 45 % de l'allure)
  const slopeK = grade > 0 ? Math.max(0.45, 1 - grade * 0.45 - Math.max(0, grade - 0.6) * 0.5) : 1 + Math.min(-grade, 0.6) * 0.45;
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
    if (!ok && moveTo && (stuckT += dt) > 0.4) {                     // bloqué : on recalcule l'itinéraire depuis ici, plus prudent à chaque fois
      stuckT = 0; moveTo.rp = (moveTo.rp || 0) + 1;
      if (moveTo.rp > 3) moveTo = null; else { moveTo.path = walkPath(moveTo.x, moveTo.z, moveTo.rp); if (!moveTo.path && moveTo.rp > 1) moveTo = null; }
    } else if (ok) stuckT = 0;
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
  const g = groundAt(nx, nz, P.y);   // P.y : à la surface du lac de la grotte, le sol est celui de la salle
  const lv = seaLevel(nx, nz);
  if (g - lv > WADE + 0.15 && SCUBA.on) { P.vx *= -0.3; P.vz *= -0.3; scubaShore(dt); }   // équipé : pas de sortie à terre
  else if (g - lv > WADE + 0.15 && !collides(nx, nz, 0.3) && g < waterH(nx, nz) + 0.3) {   // on reprend pied
    P.x = nx; P.z = nz; P.gY = g; P.y = g; P.mode = 'walk'; diver.setGear(false); return;
  }
  else if (g - lv < WADE + 0.15 && !collides(nx, nz, 0.3) && !inBoat(nx, nz) && caveSDF(nx, P.y + 0.25, nz) > 0.4) { P.x = nx; P.z = nz; } else { P.vx *= -0.3; P.vz *= -0.3; }
  const hsp = Math.hypot(P.vx, P.vz);
  if (hsp > 0.05) P.yaw += angDiff(Math.atan2(-P.vx, -P.vz), P.yaw) * Math.min(1, dt * 4);
  // on flotte : le corps suit la surface (avec un peu de retard), saut depuis le ponton
  const wl = waterH(P.x, P.z);
  if (P.jump > 0) { P.jump -= dt; P.y = lerp(P.y, wl - 0.5, Math.min(1, dt * 5)); }
  else P.y += (wl - 0.24 - P.y) * Math.min(1, dt * 6);
  // respiration : on récupère vite en surface (après une petite reprise)
  P.o2 = Math.min(1, P.o2 + dt * (P.o2 < 0.3 ? 0.05 : 0.09));
  // canard : on bascule tête en bas pour descendre
  if ((K('Space') || touchBtn.down || (SCUBA.on && (K('KeyV') || touchBtn.def))) && P.jump <= 0) startDive();   // en bouteille : on purge la stab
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
  if (SCUBA.on) scubaStartDive();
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
  // (en bouteille : plus lourd et moins hydrodynamique, flottabilité réglée à la stab)
  const SC = SCUBA.on, mass = SC ? SCUBA.m : DIVE.m;
  let ax = 0, ay = (SC ? scubaBuoyN(depth) : buoyancyN(depth)) / mass, az = 0;
  if (tl > 0.01) { const k = DIVE.thrust * effort / tl / mass; ax += tx * k; ay += ty * k; az += tz * k; }
  const v = Math.hypot(P.vx, P.vy, P.vz), dr = 0.5 * 1025 * (SC ? SCUBA.CdA : DIVE.CdA) * v / mass;
  ax -= P.vx * dr; ay -= P.vy * dr; az -= P.vz * dr;
  P.vx += ax * dt; P.vy += ay * dt; P.vz += az * dt;
  let nx = P.x + P.vx * dt, ny = P.y + P.vy * dt, nz = P.z + P.vz * dt;
  // fond et rochers
  const fl = groundAt(nx, nz, ny) + 0.4;   // sous la montagne : le fond de la grotte
  if (ny < fl) { ny = fl; if (P.vy < 0) P.vy *= -0.1; P.vx *= 1 - dt * 2; P.vz *= 1 - dt * 2; if (fl - P.y > 0.6) { nx = P.x; nz = P.z; } }
  for (const s of sphNear(nx, nz)) {
    const dx = nx - s.x, dy = ny - s.y, dz = nz - s.z, d2 = dx * dx + dy * dy + dz * dz, r = s.r + 0.35;
    if (d2 < r * r) { const d = Math.sqrt(d2) || 1, k = (r - d) / d; nx += dx * k; ny += dy * k; nz += dz * k; const vn = (P.vx * dx + P.vy * dy + P.vz * dz) / d; if (vn < 0) { P.vx -= dx / d * vn; P.vy -= dy / d * vn; P.vz -= dz / d * vn; } }
  }
  { // voûtes, tunnels, grotte (05c) : on glisse le long de la roche
    const d = caveSDF(nx, ny, nz), r = 0.45;
    if (d < r) { const [gx, gy, gz] = caveGrad(nx, ny, nz); nx += gx * (r - d); ny += gy * (r - d); nz += gz * (r - d); const vn = P.vx * gx + P.vy * gy + P.vz * gz; if (vn < 0) { P.vx -= gx * vn; P.vy -= gy * vn; P.vz -= gz * vn; } }
  }
  cityCheck(); neptCheck();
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
  if (SC) updateScubaDive(dt, depth, effort);
  else P.o2 -= dt * (0.0065 + effort * 0.0085 + depth * 0.00006) / BREATH.k;
  P.dive.t += dt; P.dive.max = Math.max(P.dive.max, depth);
  if ((P.dive.sT += dt) >= LOG_STEP) { P.dive.sT -= LOG_STEP; P.dive.prof.push(+depth.toFixed(1)); }   // profil pour le carnet P.maxDepth = Math.max(P.maxDepth, depth);
  // quelques bulles qui s'échappent du tuba et du nez
  if (!SC) bubT -= dt; if (bubT <= 0) { bubT = R(1.2, 3.5); const hp = diver.head.getWorldPosition(V()); spawnBubbles(hp.x, hp.y, hp.z, RI(1, 3), 0.05); }
  if (P.o2 <= 0) { blackout(); return; }
  // retour en surface
  const wl = waterH(P.x, P.z);
  if (P.y > wl - 0.25 && P.vy > -0.05) {
    P.mode = 'swim'; P.vy = 0; P.y = wl - 0.24; P.pitch = 0; P.last = { ...P.dive }; P.dive = null;
    spawnRing(P.x, P.z, 1.6); spawnBubbles(P.x, seaLevel(P.x, P.z) - 0.3, P.z, 6, 0.3);
    if (SC && P.last.scuba) scubaSurface(P.last); else { logDive(P.last); audio.breath(); showDiveSummary(P.last); }
  }
}
function blackout() {
  P.mode = 'black'; P.black = 0; audio.blackout();
  P.last = { ...P.dive, black: true }; P.dive = null;
  if (P.last.scuba) logDive({ ...P.last, t: P.last.t * SCUBA_TK, kind: 'scuba', b0: Math.round(P.last.scuba.b0), b1: 0, air: Math.round(P.last.scuba.b0 * SCUBA.cap), notes: ['empty'] }); else logDive(P.last);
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
    if (SCUBA.on) { scubaOff(); SCUBA.bar = 200; TIS.fill(inspN2(0)); }   // le matériel est retrouvé à bord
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
  updateMoveMark(dt); updateScubaTissues(dt);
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
  if (SCUBA.on) scubaOff();   // (téléportation : le matériel reste à bord)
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

// ──── 10c-scaphandre.js
// ════════════════════════════════════════════════════════════════════
//  Plongée bouteille. Le matériel est à bord du voilier : on s'équipe au mouillage (touche B), on se met à
//  l'eau en bascule arrière, et on ne se déséquipe qu'en remontant à bord, où le compresseur recharge le bloc.
//
//  Temps de plongée accéléré (SCUBA_TK) : l'air, la saturation et les paliers s'écoulent 3× plus vite que
//  le temps réel ; l'ordinateur affiche ce temps de plongée (une plongée de 30 min dure 10 min de jeu).
//
//  • Bloc de 12 L à 200 bar (2 400 L d'air). Consommation : 18 L/min au repos en surface, jusqu'à 34 L/min
//    en palmant fort, multipliée par la pression ambiante (×3 à 20 m). Réserve à 50 bar. Bloc vide : plus
//    d'air, on bascule sur l'oxygène de l'apnée (hypoxie, syncope).
//  • Flottabilité : poumons (3 L, ±0,6 L avec la respiration : le poumon-ballast), néoprène (3 L, écrasé
//    selon Boyle), stab (jusqu'à 18 L, l'air s'y dilate en remontant, la soupape vide le trop-plein), lest,
//    et l'air du bloc (2,9 kg plein, 0,7 kg à 50 bar) : neutre à 5 m en fin de plongée stab vide.
//    G : gonfler la stab (avec l'air du bloc) · V : purger.
//  • Saturation : Bühlmann ZH-L16C (azote, 16 compartiments), un seul facteur de gradient 0,85.
//    L'ordinateur donne la durée sans palier (NDL) ; au-delà, le plafond et le palier obligatoire (par 3 m).
//    Palier de sécurité de 3 min entre 3 et 6 m après toute plongée au-delà de 10 m (conseillé).
//    Vitesse de remontée : 10 m/min ; trop vite, alarme et mention au carnet.
//    Remonter en surface avec un plafond : accident de décompression → caisson, retour au bateau, plus de
//    plongée bouteille avant le lendemain (heure de jeu).
// ════════════════════════════════════════════════════════════════════
const SCUBA_TK = 3;
const SCUBA = {
  on: false, bar: 200, cap: 12, bcd: 0, bcdMax: 18,   // bcd : air dans la stab, en litres ramenés à la surface
  VL: 3, VN: 3, W: 4.27, m: 140, CdA: 0.14,           // poumons, néoprène, lest net (L d'eau), masse avec l'eau entraînée, traînée
  sac: 18, sacE: 16,                                   // L/min en surface : repos, en plus à l'effort
  lung: 0, brPh: 0, brT: 0, inh: false, exhB: 0,       // respiration
  rate: 0, ascAl: 0, warn: {}, plan: null, planT: 0, lock: -1, shoreT: 0,
};
// ── Bühlmann ZH-L16C, azote
const ZH = {
  ht: [5.0, 8.0, 12.5, 18.5, 27.0, 38.3, 54.3, 77.0, 109, 146, 187, 239, 305, 390, 498, 635],
  a: [1.1696, 1.0, 0.8618, 0.7562, 0.62, 0.5043, 0.441, 0.4, 0.375, 0.35, 0.3295, 0.3065, 0.2835, 0.261, 0.248, 0.2327],
  b: [0.5578, 0.6514, 0.7222, 0.7825, 0.8126, 0.8434, 0.8693, 0.891, 0.9092, 0.9222, 0.9319, 0.9403, 0.9477, 0.9544, 0.9602, 0.9653],
  gf: 0.85, P0: 1.013,
};
const pAmb = d => ZH.P0 + Math.max(0, d) / 10;
const inspN2 = d => (pAmb(d) - 0.0627) * 0.79;
const TIS = new Float64Array(16).fill(inspN2(0));      // tissus saturés à la surface
function tisStep(T, d, dtMin) { const pi = inspN2(d); for (let i = 0; i < 16; i++) T[i] += (pi - T[i]) * (1 - Math.exp(-dtMin * Math.LN2 / ZH.ht[i])); }
// pression ambiante tolérée par chaque compartiment (facteur de gradient gf) → plafond en mètres
function ceilingOf(T) {
  const g = ZH.gf; let c = 0;
  for (let i = 0; i < 16; i++) { const pt = (T[i] - ZH.a[i] * g) / (g / ZH.b[i] - g + 1); c = Math.max(c, (pt - ZH.P0) * 10); }
  return c;
}
// durée sans palier à la profondeur d (minutes de plongée) : premier compartiment qui atteint sa limite de surface
function ndlAt(T, d) {
  if (ceilingOf(T) > 0) return 0;
  const g = ZH.gf, pi = inspN2(d); let n = Infinity;
  for (let i = 0; i < 16; i++) {
    const pm = ZH.a[i] * g + ZH.P0 * (g / ZH.b[i] - g + 1);
    if (pi <= pm) continue; if (T[i] >= pm) return 0;
    n = Math.min(n, -ZH.ht[i] / Math.LN2 * Math.log((pi - pm) / (pi - T[i])));
  }
  return n;
}
// palier obligatoire : profondeur (multiple de 3 m) et durée jusqu'à pouvoir monter au palier suivant
function stopPlan(T) {
  const c = ceilingOf(T); if (c <= 0) return null;
  const sd = Math.max(3, Math.ceil(c / 3) * 3), next = sd - 3, U = Float64Array.from(T); let t = 0;
  while (ceilingOf(U) > next + 1e-6 && t < 99) { tisStep(U, sd, 0.1); t += 0.1; }
  return { d: sd, t, ceil: c };
}
const gameH = () => WX.day * 24 + TIME.h;
// ── à bord, au mouillage : s'équiper ou retirer le matériel (touche B)
function action3Label() {
  if (P.mode !== 'boat' || !BOAT.anchored || BOAT.moored) return null;
  return SCUBA.on ? 'Retirer l’équipement' : 'S’équiper (bouteille)';
}
function action3() {
  const a = action3Label(); if (!a) return;
  if (SCUBA.on) { scubaOff(); toast('Équipement rangé · Entrée : se mettre à l’eau en apnée'); return; }
  if (SCUBA.lock > gameH()) { toast('Après l’accident de décompression : pas de plongée bouteille avant demain.', 5); return; }
  SCUBA.on = true; SCUBA.bcd = 0; SCUBA.warn = {}; diver.setScuba(true); audio.gear();
  toast(`Équipé · bloc à ${Math.round(SCUBA.bar)} bar · Entrée : bascule arrière · B : retirer`, 6);
}
function scubaOff() { SCUBA.on = false; SCUBA.bcd = 0; diver.setScuba(false); }
// remontée à bord : on retire le bloc, le compresseur le recharge
function scubaBoard() {
  if (!SCUBA.on) { if (SCUBA.bar < 200) SCUBA.bar = 200; return false; }
  const b = Math.round(SCUBA.bar); scubaOff(); SCUBA.bar = 200;
  toast(`Bloc retiré (${b} bar) et rechargé au compresseur · B : se rééquiper · R : lever l’ancre`, 6);
  return true;
}
// mise à l'eau : bascule arrière, stab gonflée en surface
function scubaEnter() {
  SCUBA.bcd = 14; SCUBA.bar -= 14 / SCUBA.cap; splash(P.x, P.z, 1.5);
  toast('Bascule arrière · Espace : purger la stab et descendre · G : gonfler · V : purger · Entrée près du bord : remonter', 7);
}
// ── flottabilité (N, positive vers le haut)
function scubaBuoyN(d) {
  const k = 1 + Math.max(0, d) / 10, vb = Math.min(SCUBA.bcdMax, SCUBA.bcd / k), tankKg = SCUBA.bar * SCUBA.cap * 1.225 / 1000;
  return 9.81 * (SCUBA.VL + SCUBA.lung + SCUBA.VN / k + vb - SCUBA.W - tankKg);
}
// au départ d'une plongée (canard ou purge en surface)
function scubaStartDive() {
  SCUBA.bcd = 0; SCUBA.rate = 0; SCUBA.plan = null; SCUBA.warn = { ...SCUBA.warn, asc: 0 };
  P.dive.scuba = { b0: SCUBA.bar, fast: 0, stopT: 0, stopDone: false, deco: false, ndlMin: Infinity, empty: false };
  P.vy = -0.4;
}
// à chaque image, quel que soit le mode : les tissus se chargent sous l'eau et se désaturent en surface
function updateScubaTissues(dt) {
  const d = P.mode === 'dive' ? Math.max(0, seaLevel(P.x, P.z) - P.y) : 0;
  tisStep(TIS, d, dt * SCUBA_TK / 60);
}
// pendant la plongée bouteille (appelé par updateDive) : air, stab, respiration, bulles, alarmes
function updateScubaDive(dt, depth, effort) {
  const S = SCUBA, D = P.dive.scuba, k = 1 + depth / 10;
  // stab : G gonfle (air du bloc), V purge ; la soupape de surpression vide le trop-plein
  if ((K('KeyG') || touchBtn.inf) && S.bar > 0) { const add = 1.6 * k * dt; S.bcd += add; S.bar -= add / S.cap; S.inflating = true; } else S.inflating = false;
  if (K('KeyV') || touchBtn.def) { S.bcd = Math.max(0, S.bcd - 2.6 * k * dt); if (!S.purgeB || S.purgeB < 0) { S.purgeB = 0.25; const hp = diver.head.getWorldPosition(V()); spawnBubbles(hp.x, hp.y + 0.1, hp.z, 2, 0.08); } S.purgeB -= dt; }
  if (S.bcd / k > S.bcdMax) S.bcd = S.bcdMax * k;
  if (DBG.o2) S.bar = 200;
  // air respiré
  if (S.bar > 0) {
    S.bar = Math.max(0, S.bar - (S.sac + effort * S.sacE) * pAmb(depth) / ZH.P0 * SCUBA_TK / 60 * dt / S.cap);
    P.o2 = 1;
    // cycle : inspiration (sifflement du détendeur, les poumons se gonflent), expiration (panache de bulles)
    const per = 4.4 - effort * 1.6; S.brPh += dt / per;
    if (S.brPh >= 1) S.brPh -= 1;
    const inh = S.brPh < 0.4;
    if (inh && !S.inh) audio.regIn(0.6 + effort * 0.4);
    if (!inh && S.inh) { audio.regOut(0.6 + effort * 0.4); S.exhB = 0.9 + effort * 0.5; }
    S.inh = inh;
    S.lung += ((inh ? 0.6 : -0.6) - S.lung) * Math.min(1, dt * 1.8);
    if (S.exhB > 0) {   // le panache sort de l'échappement du détendeur, sur le côté de la bouche
      S.exhB -= dt; S.brT -= dt;
      if (S.brT <= 0) { S.brT = 0.07; const hp = diver.head.getWorldPosition(V()); spawnBubbles(hp.x + R(-0.08, 0.08), hp.y + 0.05, hp.z + R(-0.08, 0.08), RI(2, 4), 0.12); }
    }
    if (S.bar < 50 && !S.warn.res) { S.warn.res = 1; toast('Réserve : 50 bar. Il est temps de remonter.', 5); audio.alarm(1); }
  } else {
    if (!D.empty) { D.empty = true; toast('Bloc vide ! Plus d’air : remonte en apnée.', 6); audio.alarm(2); }
    S.lung += (0 - S.lung) * Math.min(1, dt);
    P.o2 -= dt * (0.0065 + effort * 0.0085 + depth * 0.00006) / BREATH.k * 1.6;   // hors d'haleine : moins que pour une apnée préparée
  }
  // vitesse de remontée (m/min de plongée), lissée
  const asc = Math.max(0, P.vy) * 60 / SCUBA_TK;
  S.rate += (asc - S.rate) * Math.min(1, dt * 3);
  if (S.rate > 14) { D.fast += dt; if ((S.ascAl -= dt) <= 0) { S.ascAl = 0.6; audio.alarm(0); } } else S.ascAl = 0;
  if (S.rate > 14 && !S.warn.asc) { S.warn.asc = 1; toast('Trop vite ! Remontée à 10 m/min au plus : purge la stab.', 4); }
  // paliers
  if ((S.planT -= dt) <= 0) { S.planT = 0.4; S.plan = stopPlan(TIS); S.ndl = S.plan ? 0 : ndlAt(TIS, depth); }
  if (S.plan) { if (!D.deco) { D.deco = true; toast('Palier obligatoire : l’ordinateur indique sa profondeur et sa durée.', 6); audio.alarm(1); } }
  else D.ndlMin = Math.min(D.ndlMin, S.ndl);
  if (S.plan && depth < S.plan.ceil - 0.5 && (S.ceilAl = (S.ceilAl || 0) - dt) <= 0) { S.ceilAl = 1.2; audio.alarm(0); }
  if ((P.dive.max >= 10 || D.deco) && !D.stopDone && !S.plan && depth >= 2.5 && depth <= 6.5) { D.stopT += dt * SCUBA_TK; if (D.stopT >= 180) { D.stopDone = true; toast('Palier de sécurité fait. Tu peux remonter doucement.', 4); audio.secret(); } }
}
// retour en surface en bouteille : carnet, bilan, accident éventuel
function scubaSurface(d) {
  const D = d.scuba, acc = ceilingOf(TIS) > 1;
  const air = Math.max(0, (D.b0 - SCUBA.bar) * SCUBA.cap);
  SCUBA.bcd = Math.min(SCUBA.bar > 1 ? 14 : 0, SCUBA.bcd + 14); if (SCUBA.bar > 1) SCUBA.bar -= 14 / SCUBA.cap;   // on gonfle la stab en surface
  const notes = [];
  if (acc) notes.push('accident'); else if (D.deco) notes.push('deco');
  if (D.fast > 2) notes.push('fast');
  if (d.max >= 10 && !D.stopDone && !D.deco) notes.push('nostop'); else if (D.stopDone) notes.push('stop');
  if (D.empty) notes.push('empty');
  logDive({ ...d, t: d.t * SCUBA_TK, kind: 'scuba', b0: Math.round(D.b0), b1: Math.round(SCUBA.bar), air: Math.round(air), notes });
  if (acc) { scubaAccident(); return; }
  if (d.t * SCUBA_TK < 20) return;
  const bits = [`−${fmtM(d.max)} m`, fmtT(d.t * SCUBA_TK), `${Math.round(SCUBA.bar)} bar`];
  if (notes.includes('nostop')) bits.push('palier de sécurité écourté');
  if (notes.includes('fast')) bits.push('remontée trop rapide');
  toast('Plongée bouteille : ' + bits.join(' · '), 6);
}
function scubaAccident() {
  const f = $('fade'); f.classList.add('on'); audio.blackout();
  toast('Fourmillements, douleurs aux articulations… accident de décompression.', 4);
  setTimeout(() => {
    TIS.fill(inspN2(0)); SCUBA.lock = gameH() + 24;
    if (P.mode !== 'boat') boardBoat();
    scubaOff(); SCUBA.bar = 200; placeCamera(0, true);
    setTimeout(() => { f.classList.remove('on'); toast('Recomprimé au caisson, te voilà de retour à bord. Pas de plongée bouteille avant demain.', 8); }, 900);
  }, 2600);
}
// en surface, équipé : on ne sort pas de l'eau avec le bloc (il faut retourner au bateau)
function scubaShore(dt) {
  if ((SCUBA.shoreT -= dt) > 0) return; SCUBA.shoreT = 6;
  toast('Avec le bloc sur le dos, retourne au bateau pour te déséquiper.', 4);
}
// une nuit de sommeil désature complètement
function scubaRest() { TIS.fill(inspN2(0)); }
// ── ordinateur de plongée (affichage dans #comp)
const fmtMin = m => m >= 99 ? '99+' : String(Math.max(0, Math.floor(m)));
function scubaHUD(m, depth) {
  const S = SCUBA, d = m === 'dive' ? depth : 0, bar = Math.max(0, S.bar), D = P.dive && P.dive.scuba;
  const circ = 2 * Math.PI * 26; $('o2ring').style.strokeDasharray = `${circ * clamp(bar / 200)} ${circ}`;
  $('o2ring').style.stroke = bar < 50 ? '#ff6a4f' : bar < 100 ? '#ffc65a' : '#7fe3e8';
  const rl = String(Math.round(bar)); if ($('ringL').dataset.v !== rl) { $('ringL').dataset.v = rl; $('ringL').innerHTML = `<b>${rl}</b><i>bar</i>`; }
  $('dDepth').textContent = d.toFixed(1).replace('.', ',');
  $('dTime').textContent = P.dive ? fmtT(P.dive.t * SCUBA_TK) : P.last && P.last.scuba ? fmtT(P.last.t * SCUBA_TK) : '0:00';
  $('dMax').textContent = 'max ' + (P.dive ? P.dive.max : P.last ? P.last.max : 0).toFixed(1).replace('.', ',') + ' m';
  const b = scubaBuoyN(d); $('dBuoy').textContent = m !== 'dive' ? 'surface' : Math.abs(b) < 4 ? 'neutre' : b > 0 ? '↑ flotte' : '↓ coule';
  // ligne du bas : NDL / palier, vitesse de remontée, stab
  const st = $('sNdl'); let txt, cls = '';
  const plan = m === 'dive' ? S.plan : stopPlan(TIS);
  if (plan) { txt = `PALIER ${plan.d} m · ${fmtMin(Math.ceil(plan.t))} min`; cls = d < plan.ceil - 0.5 ? 'bad' : 'warn'; }
  else if (m === 'dive' && D && (P.dive.max >= 10 || D.deco) && !D.stopDone && d <= 6.5 && d >= 2.5) { txt = `PALIER SÉCU · ${fmtT(Math.max(0, 180 - D.stopT))}`; cls = 'warn'; }
  else if (m === 'dive' && D && D.stopDone && d <= 6.5) txt = 'palier fait ✓';
  else txt = `NDL ${fmtMin(m === 'dive' ? S.ndl ?? 99 : ndlAt(TIS, 0))} min`;
  if (st.textContent !== txt) st.textContent = txt; st.className = cls;
  const r = m === 'dive' ? S.rate : 0, n = r > 14 ? 3 : r > 10 ? 2 : r > 4 ? 1 : 0;
  const asc = '▲'.repeat(n) + '<span>' + '▲'.repeat(3 - n) + '</span>';
  if ($('sAsc').dataset.v !== asc) { $('sAsc').dataset.v = asc; $('sAsc').innerHTML = asc; }
  $('sAsc').className = n === 3 ? 'bad' : n === 2 ? 'warn' : '';
  const kk = 1 + d / 10; $('sBcd').firstElementChild.style.width = `${clamp(S.bcd / kk / S.bcdMax) * 100}%`;
  $('sBcd').classList.toggle('inf', !!S.inflating);
}

// ──── 11-camera-lumiere.js
// ════════════════════════════════════════════════════════════════════
//  Caméra orbitale (comme Lisière : on tourne autour du personnage, pas de panoramique)
//  et lumière du jour : la course du soleil donne le ciel, l'eau, la brume et l'étalonnage.
// ════════════════════════════════════════════════════════════════════
let camYaw = 0.6, camYawT = camYaw, camPitch = 0.5, camPitchT = camPitch, camDist = 30, camDistT = 30, camUnder = 0;
const camTarget = V();
const _lakeTint = new THREE.Color();
// ── lampe frontale du plongeur : s'allume en descendant (dès la surface la nuit), éclaire devant le plongeur, là où il regarde.
// Toujours dans la scène (intensité 0 hors plongée) : l'allumer ne recompile aucun matériau.
// Le brouillard sous-marin absorbe la couleur comme si toute lumière venait de la surface ; la lampe compense
// cette absorption à la profondeur du plongeur, pour rendre leurs vraies couleurs (rouges, oranges) aux fonds proches.
const HEAD = { k: 0, on: 1, I: 30 };
const headLamp = new THREE.SpotLight(0xfff1dc, 0, 26, 0.68, 0.8, 1.1);
scene.add(headLamp, headLamp.target);
const _hd = V();
function updateHeadlamp(dt) {
  const d = waterH(P.x, P.z) - P.y;
  const cave = typeof tCaveInside === 'function' && tCaveInside();   // grotte de la cascade : on l'allume aussi à pied
  // en bouteille : vraie lampe de plongée, allumée dès 3 m, deux fois plus forte et qui porte plus loin
  const sc = typeof SCUBA !== 'undefined' && SCUBA.on && P.mode === 'dive';
  const want = !HEAD.on ? 0 : cave ? 1 : P.mode === 'dive' ? Math.max(sc ? smooth(2, 5, d) : smooth(7, 13, d), LIGHT.night * smooth(0.5, 2, d)) : 0;
  HEAD.k += (want - HEAD.k) * Math.min(1, dt * 2.5);
  if (HEAD.k < 0.005) { headLamp.intensity = 0; return; }
  // le faisceau suit la tête du plongeur (cap et inclinaison de nage), pas la caméra
  const pit = P.mode === 'dive' ? (P.pitch ?? 0) : -0.2, pc = Math.cos(pit);   // à pied : la tête, un peu vers le sol
  _hd.set(-Math.sin(P.yaw) * pc, Math.sin(pit), -Math.cos(P.yaw) * pc);
  if (P.mode === 'dive') headLamp.position.set(P.x, P.y + 0.15, P.z).addScaledVector(_hd, 0.8); else headLamp.position.set(P.x, P.y + 1.55, P.z).addScaledVector(_hd, 0.15);
  headLamp.target.position.copy(headLamp.position).addScaledVector(_hd, 10);
  const dd = Math.max(0, d + 1.5), tk = U.wfTropK.value, cmp = (a, b) => Math.min(220, Math.exp(lerp(a, b, tk) * dd));
  headLamp.color.setRGB(cmp(0.30, 0.27), 0.95 * cmp(0.06, 0.042), 0.85 * cmp(0.032, 0.019));
  HEAD.sc = (HEAD.sc || 0) + ((sc ? 1 : 0) - (HEAD.sc || 0)) * Math.min(1, dt * 2);
  headLamp.distance = 26 + HEAD.sc * 16; headLamp.angle = 0.68 - HEAD.sc * 0.12;
  headLamp.intensity = HEAD.k * HEAD.I * (1 + HEAD.sc * 1.3);
}
const CAMLIM = { min: 10, max: 90 };   // zoom (le panneau peut lever la limite)
const _ct = V();
// écran titre : orbite lente au-dessus de l'île de départ, puis descente jusqu'au personnage (fly 0 → 1)
const TITLE = { on: !ASSETS && !SKIP, fly: 1, t: 0, yaw: 0.9, from: null };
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
  const wl = waterH(camera.position.x, camera.position.z), fl = groundAt(camera.position.x, camera.position.z, camera.position.y);
  if (free) camera.position.y = Math.max(camera.position.y, fl + 0.5);
  else if (diving) {
    // jamais à cheval sur la surface (le plan d'eau couperait l'image) : juste dessous ou juste dessus
    if (camera.position.y > wl - 0.45 && camera.position.y < wl + 0.6) camera.position.y = camera.position.y < wl + 0.08 ? wl - 0.45 : wl + 0.6;
    camera.position.y = Math.max(camera.position.y, fl + 0.7);
  } else {
    camera.position.y = Math.max(camera.position.y, fl + 1.6, wl + 0.7);
  }
  // dans une grotte ou un tunnel (à pied, à la nage, en plongée) : la caméra ne traverse pas la roche, elle s'arrête avant
  // (sous la montagne, toujours : la caméra calculée peut être loin dehors, au-dessus du relief)
  if (!free && typeof tCaveInside === 'function' && tCaveInside() || !free && caveSDF(camera.position.x, camera.position.y, camera.position.z) < 0.35 || !free && caveSDF((camera.position.x + camTarget.x) / 2, (camera.position.y + camTarget.y) / 2, (camera.position.z + camTarget.z) / 2) < 0.2) {
    const dx = camera.position.x - camTarget.x, dy = camera.position.y - camTarget.y, dz = camera.position.z - camTarget.z, ln = Math.hypot(dx, dy, dz) || 1, ts = Math.min(0.06, 0.4 / ln);   // pas ≤ 40 cm : on ne saute pas une paroi
    let t = Math.min(0.12, 0.5 / ln);
    for (; t < 1; t += ts) if (caveSDF(camTarget.x + dx * t, camTarget.y + dy * t, camTarget.z + dz * t) < 0.35) break;
    t = Math.max(Math.min(0.1, 0.4 / ln), t - ts); camera.position.set(camTarget.x + dx * t, camTarget.y + dy * t, camTarget.z + dz * t);
  }
  camera.lookAt(camTarget);
  skyDome.position.copy(camera.position);
  const under = camera.position.y < waterH(camera.position.x, camera.position.z) - 0.02;
  U.wfUnder.value = under ? 1 : 0;
  updateHeadlamp(dt);
  // lac d'eau douce près de la caméra : le brouillard « sous l'eau » se cale sur son niveau
  // lac de la grotte seulement quand on est dessous (sinon le bassin voisin)
  const lc = lakeAt(camera.position.x, camera.position.z, 1), lkIn = lc && (!lc.cave || camera.position.y < lc.L + 14) ? lc : null;
  const lk = lkIn || openLakeAt(camera.position.x, camera.position.z, 3) || openLakeAt(camTarget.x, camTarget.z, 3), inLk = lk && lakeS(lk, camera.position.x, camera.position.z) < 1.04;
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
  tropLight();   // microclimat de l'île Émeraude (06b)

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
const S = { pixel: 1, tilt: 1, rays: 0.9, raysU: 0.45, outline: 0.35, quality: 1, sat: 1.08 };   // raysU : intensité des puits de lumière sous l'eau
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
      // sous l'eau : plafond doux (une colonne vue dans l'axe s'accumule sans fin) et pas d'amplification par l'exposition de profondeur
      if (under > 0.5) rr = 1.2 * rr / (1.2 + rr) / max(exposure, 1.);
      c += rayCol * rr * rays * (under > 0.5 ? 0.017 : 0.012);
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
  Gu.near.value = camera.near; Gu.far.value = camera.far; Gu.outline.value = S.outline; Gu.sat.value = S.sat * METEO.c.sat; Gu.rays.value = S.rays * (U.wfUnder.value > 0.5 ? S.raysU : 1);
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
  { const el = $('sRaysU'), d = el.value = S.raysU; S.raysU = lsGet('escale.raysU', d); bind('sRaysU', () => S.raysU, v => { S.raysU = v; lsSet('escale.raysU', v); }, v => Math.round(v * 100) + ' %'); UIDEF[UIDEF.length - 1].v = String(d); }
  bind('sOutline', () => S.outline, v => S.outline = v, v => Math.round(v * 100) + ' %');
  bind('sSat', () => S.sat, v => S.sat = v, v => Math.round(v * 100) + ' %');
  $('sChart').value = MAPCFG.chart ? 'marine' : 'relief';
  $('sChart').addEventListener('change', e => { MAPCFG.chart = e.target.value === 'marine'; try { localStorage.setItem('escale.carte', e.target.value); } catch (er) {} MAPS.mini = null; MAPS.miniNext = null; if ($('bigmap').classList.contains('on')) { MAPS.big = null; startMapJob('big', Math.round(P.x), Math.round(P.z), BIGMAP_HALF, 480); } });
  bind('sVol', () => audio.vol, v => audio.setVol(v), v => Math.round(v * 100) + ' %');
  // ambiances : un curseur chacune (retenu) ; « Réglages par défaut » les remet à 100 %
  for (const k in audio.MIX0) { bind('sMix_' + k, () => audio.mix[k], v => audio.setMix(k, v), v => Math.round(v * 100) + ' %'); UIDEF[UIDEF.length - 1].v = String(audio.MIX0[k]); }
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
  $('minimap').addEventListener('click', toggleBigMap);
  $('bigcv').addEventListener('dblclick', e => {
    const M = MAPS.big; if (!M) return;
    const r = e.target.getBoundingClientRect(), x = M.cx + ((e.clientX - r.left) / r.width - 0.5) * 2 * M.half, z = M.cz + ((e.clientY - r.top) / r.height - 0.5) * 2 * M.half;
    teleport(x, z); closeBigMap(); placeCamera(0, true);
  });
  $('bigmap').addEventListener('click', e => { if (e.target.id === 'bigmap') closeBigMap(); });
  $('act').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; audio.start(); b.dataset.k === '2' ? action2() : b.dataset.k === '3' ? action3() : action(); });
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
  for (const [id, k] of [['bDown', 'down'], ['bUp', 'up'], ['bInf', 'inf'], ['bDef', 'def']]) {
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
  const air = tropAirT(Math.round(AIR_T[mo] + METEO.c.dT + 4 * (1 - 0.6 * METEO.c.cover) * Math.cos((TIME.h - 15) / 24 * Math.PI * 2))), seaT = tropSeaT(SEA_T[mo]);   // près de l'île Émeraude : le lagon
  const nt = LIGHT.night > 0.5, wk = METEO.k;
  const k = wk === 'beau' ? (nt ? 'moon' : LIGHT.elev < 8 ? 'low' : 'sun') : (wk === 'nuages' || wk === 'voile') && nt ? wk + 'N' : wk === 'mistral' && nt ? 'moon' : wk;
  if ($('wxIco').dataset.k !== k) { $('wxIco').dataset.k = k; $('wxIco').innerHTML = ICO[k]; }
  const wTxt = wk === 'beau' ? (k === 'moon' ? 'Nuit claire' : k === 'low' ? 'Soleil bas' : 'Grand soleil') : WEATHERS[wk].n;
  $('wxAir').textContent = air + '°'; $('cAir').title = `${wTxt}, ${air} °C dans l’air`;
  const kn = WIND.base * 1.94, bf = BEAUFORT.findIndex(v => kn < v), f = bf < 0 ? 12 : bf, from = windFrom();
  $('wxKn').textContent = Math.round(kn); $('cWind').title = `Vent de ${compass(from)}, ${Math.round(kn)} nœuds, force ${f}`;
  const sl = Math.min(3, Math.floor(SEA.level / 0.55));
  if ($('wxSeaIco').dataset.k !== String(sl)) { $('wxSeaIco').dataset.k = sl; $('wxSeaIco').innerHTML = SEA_ICO[sl]; }
  $('wxT').textContent = seaT + '°'; $('cSea').title = `Mer ${SEA_TXT[sl]}, eau à ${seaT} °C`;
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
    TIME.h = h; WX.lastH = h; updateLight(0); renderer.shadowMap.needsUpdate = true; P.o2 = 1; scubaRest();
    setTimeout(() => { f.classList.remove('on'); toast(h < 10 ? 'Bonjour ! Le jour se lève sur la crique.' : h < 15 ? 'Une bonne sieste… il est midi.' : 'Réveil en fin de journée. Belle lumière du soir.', 5); }, 700);
  }, 1100);
}
// ── réglages (roue crantée en haut à droite de la carte infos) : son, graine, revoir l'intro
function setupSettings() {
  addEventListener('keydown', () => { if (!TITLE.on) audio.start(); });   // ?skip : pas de « Débarquer », le son part à la première touche
  // carnet et panneau de debug (ce dernier seulement avec ?admin ; ouvert ou non, retenu)
  $('tLog').addEventListener('click', e => { e.stopPropagation(); toggleLog(); });
  { const dbgOn = v => { document.body.classList.toggle('dbg', v); $('tDbg').classList.toggle('on', v); $('tDbg').setAttribute('aria-pressed', v); try { localStorage.setItem('escale.debug', v ? '1' : '0'); } catch (e) {} };
    let v0 = true; try { v0 = localStorage.getItem('escale.debug') !== '0'; } catch (e) {}
    dbgOn(v0); $('tDbg').addEventListener('click', e => { e.stopPropagation(); dbgOn(!document.body.classList.contains('dbg')); }); }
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
  if (m !== lastMode) { lastMode = m; document.body.dataset.mode = m;
    const host = m === 'swim' || m === 'dive' || m === 'black' ? $('comp') : $('wx').querySelector('.top');   // la barre d'outils suit la carte visible
    if ($('tools').parentElement !== host) host.appendChild($('tools')); }
  { const nt = LIGHT.night > 0.5; if (nt !== document.body.classList.contains('night')) document.body.classList.toggle('night', nt); }
  if (m !== 'swim' && m !== 'dive' && m !== 'black' && (wxT -= dt) <= 0) { wxT = 0.5; updateWx(); }
  // rose : en haut = devant la caméra (ou l'étrave à la barre) ; le nord tourne avec la vue, la flèche du vent aussi
  { const up = m === 'boat' ? Math.atan2(-Math.sin(BOAT.yaw), Math.cos(BOAT.yaw)) * 180 / Math.PI : Math.atan2(-Math.sin(camYaw), Math.cos(camYaw)) * 180 / Math.PI;
    $('roseN').style.transform = `rotate(${-up}deg)`; $('wxArrow').style.transform = `rotate(${windFrom() + 180 - up}deg)`; }
  const a = actionLabel(); const act = $('act');
  { const a2 = action2Label(), a3 = action3Label(), key = a + '|' + a2 + '|' + a3;   // au mouillage : lever l'ancre, s'équiper
    if (key !== act.dataset.key) { act.dataset.key = key; act.innerHTML = (a ? `<button data-k="1"><kbd>Entrée</kbd> ${a}</button>` : '') + (a3 ? `<button data-k="3"><kbd>B</kbd> ${a3}</button>` : '') + (a2 ? `<button data-k="2"><kbd>R</kbd> ${a2}</button>` : ''); }
    act.style.display = a || a2 || a3 ? 'flex' : 'none'; }
  if (SCUBA.on !== document.body.classList.contains('scuba')) { document.body.classList.toggle('scuba', SCUBA.on); if (!SCUBA.on) { $('ringL').textContent = 'O₂'; $('ringL').dataset.v = ''; } }
  // ordinateur d'apnée
  if ((m === 'swim' || m === 'dive' || m === 'black') && SCUBA.on) scubaHUD(m, Math.max(0, seaLevel(P.x, P.z) - P.y));
  else if (m === 'swim' || m === 'dive' || m === 'black') {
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
  const go = (x, z, look) => { if (DBG.free) setFreeCam(false); teleport(x, z); if (look) camYaw = camYawT = Math.atan2(P.x - look.x, P.z - look.z); placeCamera(0, true); };
  const places = [['Calanquière', SITE.beach], ['Ponton', SITE.jetty.a], ['Maison', SITE.house], ['Chapelle', SITE.chapel], ['Phare', SITE.lighthouse], ['Épave', SITE.wreck], ['Arche', SITE.arch], ['Amphores', SITE.amphoras]];
  for (const [n, s] of places) { if (!s) continue; const b = document.createElement('button'); b.textContent = n; b.addEventListener('click', () => go(s.x, s.z)); $('tpBtns').appendChild(b); }
  { const b = document.createElement('button'); b.textContent = 'Bateau'; b.addEventListener('click', () => { if (P.mode !== 'boat') { teleport(BOAT.x, BOAT.z); placeCamera(0, true); } }); $('tpBtns').appendChild(b); }
  for (const [n, s] of [['Île Émeraude', TROP_PLACES.plage], ['Cascade', TROP_PLACES.cascade], ['Grotte (cascade)', TROP_PLACES.grotte], ['Campement', TROP_PLACES.campement], ['Passe', TROP_PLACES.passe], ['Motu', TROP_PLACES.motu], ['Tombant', TROP_PLACES.tombant], ['Grand trou bleu', TROP_PLACES.trouBleu]]) { const b = document.createElement('button'); b.textContent = n; b.addEventListener('click', () => { go(s.x, s.z, s.look); if (s.y !== undefined && P.mode === 'swim') { startDive(); P.y = s.y; P.vy = 0; placeCamera(0, true); } }); $('tpBtns').appendChild(b); }
  // secrets de l'île Émeraude : téléportation (sous l'eau : on arrive en apnée, juste au-dessus)
  { const names = { cairn: 'Cairn', glyph: 'Pierre gravée', bottle: 'Bouteille', figure: 'Figure de proue', clam: 'Bénitier', ring: 'Cercle', bell: 'Cloche', anchor: 'Ancre' };
    for (const id in names) {
      const b = document.createElement('button'); b.textContent = names[id];
      b.addEventListener('click', () => {
        if (!SECRETS.built) buildSecrets();
        const s = SECRETS.list.find(q => q.id === id), wet = SECRET_R[id][1] === 'dive' || SECRET_R[id][1] === 'water';
        if (DBG.free) setFreeCam(false);
        if (wet) { teleport(s.x + 3, s.z); if (P.mode === 'swim') { startDive(); P.y = Math.min(waterH(P.x, P.z) - 1, s.y + 2.5); } }
        else teleport(s.x + 2.5, s.z);
        camYaw = camYawT = Math.atan2(P.x - s.x, P.z - s.z); placeCamera(0, true);
      });
      $('secBtns').appendChild(b);
    } }
  // fonds de Calanquière : on arrive en apnée devant l'entrée, tourné vers le lieu
  for (const s of SEA_PLACES()) {
    const b = document.createElement('button'); b.textContent = s.name[0].toUpperCase() + s.name.slice(1).replace('le petit ', 'petit ');
    b.addEventListener('click', () => { if (DBG.free) setFreeCam(false); teleport(s.x, s.z); if (P.mode === 'swim') { startDive(); P.y = Math.min(waterH(P.x, P.z) - 1, s.y); P.vy = 0; } camYaw = camYawT = Math.atan2(P.x - s.look.x, P.z - s.look.z); placeCamera(0, true); });
    $('seaBtns').appendChild(b);
  }
  // faune marine : on arrive en apnée à quelques mètres de l'individu le plus proche, tourné vers lui.
  // Les animaux de l'île Émeraude n'existent que près d'elle : on y passe d'abord, le temps qu'ils apparaissent ;
  // dauphins et rorqual vivent autour du joueur (hors Émeraude) : on attend qu'ils soient placés.
  { const near = list => { let b = null, d = 1e9; for (const o of list) { if (!o) continue; const q = Math.hypot(o.x - P.x, o.z - P.z); if (q < d) { d = q; b = o; } } return b; };
    const gp = o => o && o.visible !== false ? { x: o.position.x, y: o.position.y, z: o.position.z } : null;
    const school = sp => near(SCHOOLS.filter(s => s.sp === sp && !s.parked).map(s => ({ x: s.c.x || s.home.x, y: s.init ? s.c.y : (s.home.h ?? -6) + 2, z: s.c.z || s.home.z })));
    const away = () => typeof TROP !== 'undefined' && Math.hypot(P.x - TROP.x, P.z - TROP.z) < 1500 ? { x: 0, z: 60 } : null;   // les cétacés de Méditerranée fuient Émeraude
    const F = [
      ['Poulpe', () => near(OCTO.map(o => ({ x: o.x, y: o.y, z: o.z, yaw: o.den.yaw }))), 1.8],
      ['Murène', () => near(MUREN.map(u => ({ x: u.x, y: u.y, z: u.z, yaw: u.yaw }))), 1.6],
      ['Rascasse', () => near(RASC.map(r => ({ x: r.x, y: r.y, z: r.z }))), 1.4],
      ['Méduse', () => near(JELLY.filter(j => j.on).map(j => ({ x: j.x, y: j.y, z: j.z }))), 1.8],
      ['Mérou', () => school('merou'), 2.5], ['Corbs', () => school('corb'), 2.5], ['Saint-pierre', () => school('saintpierre'), 1.8], ['Denti', () => school('denti'), 3],
      ['Barracudas', () => school('barracuda'), 5], ['Sérioles', () => school('seriole'), 6], ['Thons', () => school('thon'), 8], ['Poisson-lune', () => school('poissonlune'), 5],
      ['Dauphins', () => CET.pc && near(CET.dolphins.map(D => D.m.g.visible ? { x: D.x, y: D.y, z: D.z } : null)), 7, 'cet'],
      ['Rorqual', () => CET.wc && CET.whale.m.g.visible ? { x: CET.whale.x, y: CET.whale.y, z: CET.whale.z } : null, 22, 'cet'],
      ['Tortue', () => near(BIGF.turtles.filter(T => T.on).map(T => ({ x: T.x, y: T.y, z: T.z }))), 2.5, 'trop'],
      ['Raie manta', () => near(BIGF.mantas.map(M => gp(M.m.g))), 7, 'trop'],
      ['Baleine à bosse', () => BIGF.whale && gp(BIGF.whale.m.g), 22, 'trop'],
      ['Poissons-clowns', () => near(BIGF.clowns.filter(c => c.home).map(c => ({ x: c.home.x, y: c.home.y, z: c.home.z }))), 1.2, 'trop'],
    ];
    const arrive = (o, d) => {
      const a = o.yaw !== undefined ? Math.atan2(Math.cos(o.yaw), Math.sin(o.yaw)) : Math.atan2(P.z - o.z, P.x - o.x) || R(0, TAU);
      const x = o.x + Math.cos(a) * d, z = o.z + Math.sin(a) * d;
      teleport(x, z);
      if (P.mode === 'swim') { startDive(); const fl = terrainH(P.x, P.z), sf = waterH(P.x, P.z); P.y = clamp(o.y + 0.4, fl + 1, sf - 1); P.vy = 0; }
      camYaw = camYawT = Math.atan2(P.x - o.x, P.z - o.z); placeCamera(0, true);
    };
    const tries = (get, d, n) => { const o = get(); if (o) { arrive(o, d); return; } if (n > 0) setTimeout(() => tries(get, d, n - 1), 400); else toast('Pas trouvé par ici.'); };
    for (const [name, get, d, where] of F) {
      const b = document.createElement('button'); b.textContent = name;
      b.addEventListener('click', () => {
        if (DBG.free) setFreeCam(false);
        if (where === 'trop') { if (!TROPA.near) { const s = TROP_PLACES.passe; teleport(s.x, s.z); placeCamera(0, true); } tries(get, d, 12); return; }
        if (where === 'cet') { const w = away(); if (w) { teleport(w.x, w.z); placeCamera(0, true); } tries(get, d, 15); return; }
        tries(get, d, 3);
      });
      $('faunaBtns').appendChild(b);
    } }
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
  { const t = tropPlaceName(x, z); if (t) return t; }
  if (openLakeAt(x, z, 1.1)) return 'Lac de montagne';
  for (const s of SEA_PLACES()) { const T = GROT.find(V => V.id === s.id); if (Math.hypot(x - (T ? T.x : s.look.x), z - (T ? T.z : s.look.z)) < 30) return (s.name[0].toUpperCase() + s.name.slice(1)) + ' (' + START_NAME + ')'; }
  let best = null, bd = 90;
  for (const [n, s] of [['l’épave', SITE.wreck], ['l’arche', SITE.arch], ['les amphores', SITE.amphoras], ['la crique', SITE.beach], ['le phare', SITE.lighthouse], ['le ponton', SITE.jetty && SITE.jetty.b]]) {
    if (!s) continue; const d = Math.hypot(x - s.x, z - s.z); if (d < bd) { bd = d; best = n; }
  }
  if (best) return 'Près de ' + best + ' (' + START_NAME + ')';
  return Math.hypot(x, z) < 260 ? 'Autour de ' + START_NAME : 'Au large';
}
function logDive(d) {
  if (!d || d.t < 3) return;   // un simple canard ne compte pas
  const prof = d.prof || []; prof.push(0);
  const e = { n: (LOG.length ? LOG[LOG.length - 1].n : 0) + 1, at: d.at || Date.now(), x: Math.round(d.x), z: Math.round(d.z), seed: SEED, t: +d.t.toFixed(1), max: +d.max.toFixed(1), black: !!d.black, prof, where: placeName(d.x, d.z) };
  if (d.kind === 'scuba') Object.assign(e, { kind: 'scuba', b0: d.b0, b1: d.b1, air: d.air, notes: d.notes || [] });   // plongée bouteille
  LOG.push(e);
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
// deux carnets dans la même liste : apnée et bouteille (onglets)
let logTab = 'apnee';
const NOTE_TXT = { accident: ['accident de décompression', 'bad'], deco: ['palier obligatoire fait', 'ok'], fast: ['remontée trop rapide', 'bad'], nostop: ['palier de sécurité écourté', 'warn'], stop: ['palier de sécurité ✓', 'ok'], empty: ['bloc vide', 'bad'] };
function renderLog() {
  const box = $('logList'), sc = logTab === 'scuba', L = LOG.filter(e => (e.kind === 'scuba') === sc);
  for (const b of document.querySelectorAll('#logTabs button')) b.classList.toggle('on', b.dataset.t === logTab);
  $('logClear').textContent = logTab === 'decouv' ? 'Oublier les découvertes' : 'Effacer le carnet';
  if (logTab === 'decouv') return renderDiscoveries(box);   // 13d
  if (!L.length) { box.innerHTML = sc ? '<p class="empty">Pas encore de plongée bouteille. Au mouillage, B pour s’équiper, puis Entrée pour la bascule arrière.</p>' : '<p class="empty">Pas encore de plongée. Nage, puis Espace pour faire un canard.</p>'; $('logSum').textContent = ''; return; }
  const best = L.reduce((a, e) => Math.max(a, e.max), 0), longest = L.reduce((a, e) => Math.max(a, e.t), 0);
  $('logSum').textContent = sc ? `${L.length} plongée${L.length > 1 ? 's' : ''} · record −${fmtM(best)} m · ${Math.round(L.reduce((a, e) => a + e.t, 0) / 60)} min sous l’eau`
    : `${L.length} plongée${L.length > 1 ? 's' : ''} · record −${fmtM(best)} m · plus longue ${fmtT(longest)}`;
  box.innerHTML = L.slice().reverse().map(e => `<article class="dv${sc ? ' sc' : ''}">
      <header><b>N° ${e.n}</b><span>${fmtDate(e.at)}</span>${e.black ? '<em>syncope</em>' : ''}</header>
      <div class="nums"><span><i>Max</i>−${fmtM(e.max)} m</span><span><i>Durée</i>${fmtT(e.t)}</span>${sc ? `<span><i>Bloc</i>${e.b0} → ${e.b1} bar</span><span><i>Air</i>${e.air} L</span>` : ''}<span><i>Lieu</i>${e.where}</span></div>
      ${sc && e.notes && e.notes.length ? `<div class="notes">${e.notes.map(k => NOTE_TXT[k] ? `<span class="${NOTE_TXT[k][1]}">${NOTE_TXT[k][0]}</span>` : '').join('')}</div>` : ''}
      ${profileSVG(e)}
      <footer>x ${e.x} · z ${e.z}${e.seed !== SEED ? ` · graine ${e.seed}` : ''}${e.seed === SEED ? ` <button data-go="${e.x},${e.z}">Y retourner</button>` : ''}</footer>
    </article>`).join('');
}
function toggleLog() { if ($('log').classList.contains('on')) closeLog(); else { logTab = SCUBA.on || (P.last && P.last.scuba) ? 'scuba' : logTab; renderLog(); $('log').classList.add('on'); } }
function closeLog() { $('log').classList.remove('on'); }
function setupLog() {
  $('bLog').addEventListener('click', toggleLog);
  $('logClose').addEventListener('click', closeLog);
  $('logTabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { logTab = b.dataset.t; renderLog(); } });
  $('log').addEventListener('click', e => {
    if (e.target.id === 'log') closeLog();
    const go = e.target.dataset && e.target.dataset.go;
    if (go) { const [x, z] = go.split(',').map(Number); closeLog(); teleport(x, z); placeCamera(0, true); }
  });
  $('logClear').addEventListener('click', () => { if (logTab === 'decouv') return clearDiscoveries(); if (!LOG.length || !confirm('Effacer tout le carnet de plongée ?')) return; LOG.length = 0; saveLog(); renderLog(); });
}

// ──── 13d-decouvertes.js
// ════════════════════════════════════════════════════════════════════
//  Découvertes (onglet du carnet de plongée) : les espèces qu'on a vues et les lieux cachés qu'on a trouvés.
//  • Une espèce compte comme vue quand une bête est assez près de la caméra et devant elle (sous l'eau pour
//    la faune marine ; à la surface aussi pour les cétacés, les tortues et les gabians).
//  • Lieux : fonds de Calanquière (en plongée, à proximité), cité engloutie, et les secrets de l'île Émeraude
//    (ceux de 06c, la grande salle sous la cascade, le campement).
//  Gardé dans localStorage (escale.decouvertes) ; les secrets gardent leur propre clé.
// ════════════════════════════════════════════════════════════════════
const DISC_KEY = 'escale.decouvertes';
const DISC = (() => { let o = {}; try { o = JSON.parse(localStorage.getItem(DISC_KEY) || '{}') || {}; } catch (e) {} return { sp: new Set(o.sp || []), pl: new Set(o.pl || []), t: 0, fresh: [] }; })();
const saveDisc = () => { try { localStorage.setItem(DISC_KEY, JSON.stringify({ sp: [...DISC.sp], pl: [...DISC.pl] })); } catch (e) {} };

// id, nom, nom latin, groupe ; r = distance (m) à laquelle on la reconnaît
const DISC_GROUPS = [['med', 'Poissons de Méditerranée'], ['fond', 'Autres habitants des fonds'], ['trop', 'Île Émeraude'], ['ceta', 'Cétacés'], ['terre', 'À terre et dans les airs']];
const DISC_SP = [
  ['saupe', 'Saupe', 'Sarpa salpa', 'med'], ['castagnole', 'Castagnole', 'Chromis chromis', 'med'], ['sar', 'Sar commun', 'Diplodus sargus', 'med'],
  ['girelle', 'Girelle', 'Coris julis', 'med'], ['serran', 'Serran écriture', 'Serranus scriba', 'med'], ['sardine', 'Sardine', 'Sardina pilchardus', 'med'],
  ['bogue', 'Bogue', 'Boops boops', 'med'], ['oblade', 'Oblade', 'Oblada melanura', 'med'], ['mulet', 'Mulet', 'Chelon labrosus', 'med'],
  ['dorade', 'Dorade royale', 'Sparus aurata', 'med'], ['rouget', 'Rouget de roche', 'Mullus surmuletus', 'med'], ['labre', 'Merle', 'Labrus merula', 'med'],
  ['corb', 'Corb', 'Sciaena umbra', 'med'], ['loup', 'Loup', 'Dicentrarchus labrax', 'med'], ['barracuda', 'Barracuda', 'Sphyraena viridensis', 'med'],
  ['denti', 'Denti', 'Dentex dentex', 'med'], ['seriole', 'Sériole', 'Seriola dumerili', 'med'], ['thon', 'Thon rouge', 'Thunnus thynnus', 'med'],
  ['saintpierre', 'Saint-pierre', 'Zeus faber', 'med'], ['merou', 'Mérou brun', 'Epinephelus marginatus', 'med'], ['poissonlune', 'Poisson-lune', 'Mola mola', 'med'],
  ['poulpe', 'Poulpe', 'Octopus vulgaris', 'fond'], ['rascasse', 'Rascasse brune', 'Scorpaena porcus', 'fond'], ['rascasseR', 'Rascasse rouge', 'Scorpaena scrofa', 'fond'],
  ['murene', 'Murène', 'Muraena helena', 'fond'], ['crabSea', 'Crabe des fonds', '', 'fond'], ['j_pelagie', 'Pélagie', 'Pelagia noctiluca', 'fond'],
  ['j_cotylo', 'Méduse œuf au plat', 'Cotylorhiza tuberculata', 'fond'], ['j_rhizo', 'Rhizostome', 'Rhizostoma pulmo', 'fond'],
  ['papillon', 'Poisson-papillon', 'Chaetodon', 'trop'], ['chirurgien', 'Poisson-chirurgien', 'Acanthuridae', 'trop'], ['perroquet', 'Poisson-perroquet', 'Scarus', 'trop'],
  ['clown', 'Poisson-clown', 'Amphiprion', 'trop'], ['fusilier', 'Fusilier', 'Caesio', 'trop'], ['carangue', 'Carangue', 'Caranx', 'trop'],
  ['tortue', 'Tortue verte', 'Chelonia mydas', 'trop'], ['manta', 'Raie manta', 'Mobula birostris', 'trop'],
  ['dauphin', 'Grand dauphin', 'Tursiops truncatus', 'ceta'], ['rorqual', 'Rorqual commun', 'Balaenoptera physalus', 'ceta'], ['bosse', 'Baleine à bosse', 'Megaptera novaeangliae', 'ceta'],
  ['gabian', 'Goéland leucophée', 'Larus michahellis', 'terre'], ['crab', 'Crabe marbré', 'Pachygrapsus marmoratus', 'terre'], ['lizard', 'Lézard', 'Podarcis, Timon', 'terre'],
  ['cicada', 'Cigale grise', 'Cicada orni', 'terre'], ['butterfly', 'Papillons', 'Lepidoptera', 'terre'], ['dragonfly', 'Libellules', 'Odonata', 'terre'],
].map(([id, n, l, g]) => ({ id, n, l, g }));
const DISC_BIGFISH = { barracuda: 1, denti: 1, seriole: 1, thon: 1, poissonlune: 1, merou: 1, carangue: 1, loup: 1, corb: 1 };

// lieux cachés : id, nom, indice ; trouvé si l'id est noté (ou par l'ancienne clé, ou un secret de 06c)
function discPlaces() {
  const L = [];
  const cap = s => s[0].toUpperCase() + s.slice(1);
  for (const [id, s, n] of [['epave', SITE.wreck, 'L’épave'], ['arche', SITE.arch, 'L’arche'], ['amphores', SITE.amphoras, 'Les amphores']]) if (s) L.push({ id, n, w: START_NAME + ' · sous l’eau', x: s.x, z: s.z, r: 16 });
  for (const s of SEA_PLACES()) L.push({ id: s.id === 'cite' ? 'cite' : 'sea:' + s.id, n: s.id === 'cite' ? 'Kalankia, la cité engloutie' : cap(s.name), w: START_NAME + ' · sous l’eau', x: s.look.x, z: s.look.z, r: s.id === 'cite' ? 0 : 22 });
  for (const id in SECRET_NAME) L.push({ id: 'sec:' + id, n: SECRET_NAME[id], w: 'Île Émeraude · ' + (SECRET_R[id][1] === 'land' ? 'à terre' : SECRET_R[id][1] === 'dive' ? 'en plongée' : 'au bord de l’eau'), r: 0 });
  L.push({ id: 'grotteCascade', n: 'La grande salle sous la cascade', w: 'Île Émeraude · sous la montagne', r: 0 });
  L.push({ id: 'camp', n: 'Le vieux campement', w: 'Île Émeraude · à terre', r: 0 });
  L.push({ id: 'trouBleu', n: 'Le Grand Trou Bleu', w: 'Île Émeraude · sous l’eau', x: T_HOLE.x, z: T_HOLE.z, r: T_HOLE.R * 0.9 });
  return L;
}
function placeFound(id) {
  if (DISC.pl.has(id)) return true;
  if (id.startsWith('sec:')) return SECRETS.found.has(id.slice(4));
  if (id === 'cite') return lsGet('escale.cite', false);
  if (id === 'sea:neptune') return lsGet('escale.neptune', false);
  if (id === 'grotteCascade') return lsGet('escale.grotteCascade', false);
  return false;
}
function discPlace(id) { if (DISC.pl.has(id)) return; DISC.pl.add(id); saveDisc(); if ($('log').classList.contains('on') && logTab === 'decouv') renderLog(); }

// ── repérage : quelques fois par seconde
const _dcF = V(), _dcP = V();
function discSpecies(id) {
  if (DISC.sp.has(id)) return; DISC.sp.add(id); saveDisc(); DISC.fresh.push(id);
  if ($('log').classList.contains('on') && logTab === 'decouv') renderLog();
}
function updateDiscoveries(dt) {
  if ((DISC.t -= dt) > 0) return; DISC.t = 0.4;
  const cam = camera.position, under = cam.y < waterH(cam.x, cam.z), wet = under || P.mode === 'swim' || P.mode === 'dive', wetCam = under || P.mode === 'dive';
  camera.getWorldDirection(_dcF);
  const B = P.mode === 'dive' || P.mode === 'black' ? diver.root.position : P;
  // une bête : assez près et devant la caméra ; sea = seulement en voyant sous l'eau, land = seulement hors de l'eau
  const see = (id, x, y, z, r, how) => {
    if (DISC.sp.has(id)) return;
    if (how === 'sea' && !wet || how === 'land' && under) return;
    if (how === 'surf' && !under && y < waterH(x, z) - 2.5) return;   // depuis la surface on ne voit que ce qui affleure
    _dcP.set(x - cam.x, y - cam.y, z - cam.z); const d = _dcP.length(), dn = Math.min(d, Math.hypot(x - B.x, y - B.y, z - B.z));   // la caméra suit derrière : on compte aussi depuis le corps
    if (dn > r * (how === 'sea' && !wetCam ? 0.6 : 1) || d > 1 && _dcP.dot(_dcF) / d < 0.45) return;
    discSpecies(id);
  };
  if (wet) {
    for (const s of SCHOOLS) { if (s.parked || !s.init || DISC.sp.has(s.sp)) continue; const f = s.fish[0].p; see(s.sp, f.x, f.y, f.z, DISC_BIGFISH[s.sp] ? 22 : 15, 'sea'); }
    for (const o of OCTO) see('poulpe', o.x, o.y, o.z, 9, 'sea');
    for (const r of RASC) see(r.red ? 'rascasseR' : 'rascasse', r.x, r.y, r.z, 6, 'sea');
    for (const m of MUREN) see('murene', m.x, m.y, m.z, 8, 'sea');
    for (const j of JELLY) if (j.on) { const p = j.m.g.position; see('j_' + j.k, p.x, p.y, p.z, 12, 'sea'); }
    for (const c of BIGF.clowns) if (c.g.visible) see('clown', c.x, c.y, c.z, 8, 'sea');
    for (const m of BIGF.mantas) if (m.m.g.visible) { const p = m.m.g.position; see('manta', p.x, p.y, p.z, 26, 'sea'); }
  }
  for (const T of BIGF.turtles) if (T.m.g.visible) { const p = T.m.g.position; see('tortue', p.x, p.y, p.z, 22, 'surf'); }
  for (const D of BIGF.dolphins.concat(CET.dolphins)) if (D.m.g.visible) { const p = D.m.g.position; see('dauphin', p.x, p.y, p.z, 45, 'surf'); }
  if (BIGF.whale && BIGF.whale.m.g.visible) { const p = BIGF.whale.m.g.position; see('bosse', p.x, p.y, p.z, 90, 'surf'); }
  if (CET.whale && CET.whale.m.g.visible) { const p = CET.whale.m.g.position; see('rorqual', p.x, p.y, p.z, 90, 'surf'); }
  for (const G of CRITS) for (const a of G.list) if (a.use && a.m.g.visible) see(G.id, a.x, a.y, a.z, G.id === 'cicada' ? 9 : 7, G.sp.sea ? 'sea' : 'land');
  if (!under) for (const g of GULLS) see('gabian', g.x, g.y, g.z, 45, 'land');
  // lieux des fonds : en plongée, à proximité
  if (P.mode === 'dive') { if (!DISC.places) DISC.places = discPlaces(); for (const L of DISC.places) if (L.r && !DISC.pl.has(L.id) && Math.hypot(P.x - L.x, P.z - L.z) < L.r) discPlace(L.id); }
  // annonce discrète (sans écraser un message en cours)
  if (DISC.fresh.length && !$('toast').classList.contains('on')) {
    const names = DISC.fresh.map(id => DISC_SP.find(s => s.id === id).n); DISC.fresh.length = 0;
    toast((names.length > 1 ? 'Nouvelles espèces au carnet : ' : 'Nouvelle espèce au carnet : ') + names.join(', '), 3.5);
  }
}

// ── l'onglet
function renderDiscoveries(box) {
  if (!DISC.places) DISC.places = discPlaces();
  const nSp = DISC_SP.filter(s => DISC.sp.has(s.id)).length, nPl = DISC.places.filter(L => placeFound(L.id)).length;
  $('logSum').textContent = `${nSp}/${DISC_SP.length} espèces · ${nPl}/${DISC.places.length} lieux cachés`;
  let h = '';
  for (const [g, title] of DISC_GROUPS) {
    const L = DISC_SP.filter(s => s.g === g), n = L.filter(s => DISC.sp.has(s.id)).length;
    h += `<section class="dc"><h4>${title}<span>${n}/${L.length}</span></h4><ul>` + L.map(s => DISC.sp.has(s.id)
      ? `<li class="on"><b>${s.n}</b><i>${s.l || '&nbsp;'}</i></li>` : `<li><b>${s.n}</b><i>pas encore vu</i></li>`).join('') + '</ul></section>';
  }
  const PL = DISC.places, nP = PL.filter(L => placeFound(L.id)).length;
  h += `<section class="dc"><h4>Lieux cachés<span>${nP}/${PL.length}</span></h4><ul>` + PL.map(L => placeFound(L.id)
    ? `<li class="on"><b>${L.n}</b><i>${L.w}</i></li>` : `<li><b>???</b><i>${L.w}</i></li>`).join('') + '</ul></section>';
  box.innerHTML = h;
}
function clearDiscoveries() {
  if (!confirm('Oublier toutes les espèces vues et les lieux trouvés ?')) return;
  DISC.sp.clear(); DISC.pl.clear(); saveDisc(); SECRETS.found.clear();
  try { for (const k of ['escale.secrets', 'escale.cite', 'escale.neptune', 'escale.grotteCascade']) localStorage.removeItem(k); } catch (e) {}
  renderLog();
}

// ──── 14-son.js
// ════════════════════════════════════════════════════════════════════
//  Son (Web Audio, tout synthétisé) : ressac, vent et voile qui faseye, cigales l'après-midi, gabians ;
//  sous l'eau tout s'étouffe (passe-bas), bulles, souffle à la remontée, cœur qui bat en hypoxie.
//  Chaque ambiance a son curseur (A.mix, panneau de debug, retenu dans le navigateur).
// ════════════════════════════════════════════════════════════════════
const audio = (() => {
  let ctx = null, master, lp, rainG, rainF, surf, surfG, wind, windG, cic, cicG, cicLfo, under, underG, fallG, rivG, rivF, ok = false, hbT = 0, gullT = 6;
  const LS = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } };
  const A = { vol: Math.min(1, Math.max(0, +LS('escale.vol', 0.6) || 0)), muted: LS('escale.muet', '1') === '1', start, setVol, setMuted, update, thunder, splash, breath, blackout, bubble, gull, whale, dolphin, blow, secret, regIn, regOut, alarm, gear };
  const gainNow = () => A.muted ? 0 : A.vol;
  // mixage des ambiances (1 = réglage d'origine)
  const MIX0 = { mer: 1, vent: 1, cigales: 1, pluie: 1, cascade: 1, sousleau: 1, gabians: 1 };
  A.mix = (() => { try { return { ...MIX0, ...JSON.parse(localStorage.getItem('escale.mix') || '{}') }; } catch (e) { return { ...MIX0 }; } })();
  A.MIX0 = MIX0;
  A.setMix = (k, v) => { A.mix[k] = v; try { localStorage.setItem('escale.mix', JSON.stringify(A.mix)); } catch (e) {} };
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
  // ── chant de Cicada orni, la cigale « tchic-tchic » des pins de Provence, calculé une fois dans un tampon :
  //  chaque cigale émet des échèmes courts (~25 ms) à ~9 par seconde ; un échème est une rafale de clics de
  //  cymbale (~420 par seconde) sur un bruit centré vers 4–6 kHz, ce qui donne le grain râpeux. Une cigale chante
  //  par phrases de quelques secondes, avec de brefs silences. Le chœur en superpose huit, chacune à son rythme.
  function cicadaBuf(chorus) {
    const sr = ctx.sampleRate, L = Math.round(sr * (chorus ? 9 : 7.5)), d = new Float32Array(L);
    const voices = chorus ? 8 : 2;
    for (let v = 0; v < voices; v++) {
      const rate = R(8.2, 10.2), duty = R(0.2, 0.3), click = R(380, 470), amp = chorus ? R(0.4, 1) : (v ? 0.35 : 1), ph0 = rnd();
      // phrases : chant / silence, calées sur la longueur du tampon pour que la boucle ne s'entende pas
      const nPh = chorus ? 3 : 2, phLen = L / nPh, gap = R(0.08, 0.2);
      let lp1 = 0, hp1 = 0, prev = 0;
      for (let i = 0; i < L; i++) {
        const tt = i / sr;
        const pp = (i % phLen) / phLen; const phrase = smooth(0, 0.04, pp) * (1 - smooth(1 - gap - 0.03, 1 - gap, pp)) * (0.85 + 0.15 * Math.sin(pp * Math.PI));
        if (phrase <= 0) continue;
        const e = (tt * rate + ph0) % 1, ech = e < duty ? Math.pow(Math.sin(Math.PI * e / duty), 0.6) : 0;   // l'échème
        if (!ech) continue;
        const c = (tt * click * (1 + 0.04 * Math.sin(tt * 3 + v))) % 1, cl = Math.exp(-c * 9);            // clics de cymbale
        const w = Math.random() * 2 - 1; lp1 += (w - lp1) * 0.55; hp1 = lp1 - prev; prev = lp1;           // bruit adouci, sans graves
        d[i] += hp1 * cl * ech * phrase * amp;
      }
    }
    // normalisation : même niveau efficace que l'ancien bruit filtré, pour garder l'équilibre du mixage
    let e2 = 0; for (let i = 0; i < L; i++) e2 += d[i] * d[i]; const k = 0.12 / Math.sqrt(e2 / L || 1);
    const b = ctx.createBuffer(1, L, sr); const o = b.getChannelData(0); for (let i = 0; i < L; i++) o[i] = d[i] * k; return b;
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
    // cigales de Provence (Cicada orni) : voir cicadaBuf ; une couche « chœur » (beaucoup de cigales désynchronisées,
    // au loin) et une couche « proche » (une ou deux cigales nettes) dont le volume suit les cigales visibles
    { const band = () => { const h = ctx.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = 2600; h.Q.value = 0.6; const b = ctx.createBiquadFilter(); b.type = 'peaking'; b.frequency.value = 4800; b.gain.value = 5; b.Q.value = 1.2; h.connect(b); return [h, b]; };
      const ch = ctx.createBufferSource(); ch.buffer = cicadaBuf(true); ch.loop = true; ch.start();
      const [h1, b1] = band(); cicG = ctx.createGain(); cicG.gain.value = 0; ch.connect(h1); b1.connect(cicG).connect(lp);
      const ne = ctx.createBufferSource(); ne.buffer = cicadaBuf(false); ne.loop = true; ne.start();
      const [h2, b2] = band(); A.cicN = ctx.createGain(); A.cicN.gain.value = 0; ne.connect(h2); b2.connect(A.cicN).connect(lp); }
    // pluie : bruit blanc adouci (crépitement), plus fort et plus grave sous l'orage
    { const r = loop(white), hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900; rainF = ctx.createBiquadFilter(); rainF.type = 'lowpass'; rainF.frequency.value = 6000;
      rainG = ctx.createGain(); rainG.gain.value = 0; r.connect(hp).connect(rainF).connect(rainG).connect(lp); }
    // sous l'eau : grondement sourd
    under = loop(brown); const uf = ctx.createBiquadFilter(); uf.type = 'lowpass'; uf.frequency.value = 160; underG = ctx.createGain(); underG.gain.value = 0;
    under.connect(uf).connect(underG).connect(master);
    // île Émeraude : grondement de la cascade (grave, large) et gargouillis de la rivière (bande médium modulée)
    { const f = loop(pink), lpf = ctx.createBiquadFilter(); lpf.type = 'lowpass'; lpf.frequency.value = 1400; fallG = ctx.createGain(); fallG.gain.value = 0; f.connect(lpf).connect(fallG).connect(lp);
      const r = loop(white); rivF = ctx.createBiquadFilter(); rivF.type = 'bandpass'; rivF.frequency.value = 1800; rivF.Q.value = 2.5; rivG = ctx.createGain(); rivG.gain.value = 0; r.connect(rivF).connect(rivG).connect(lp); }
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
  // ── détendeur (on l'entend « dans la tête » : hors du passe-bas sous-marin)
  // inspiration : sifflement d'air qui enfle puis se coupe net ; expiration : grondement grave et chapelet de bulles
  function hiss(type, f, q, a, d, vol) {
    if (!ok) return; const s = ctx.createBufferSource(); s.buffer = A.wbuf || (A.wbuf = noiseBuf('white')); const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = ctx.createGain(), t0 = ctx.currentTime; s.connect(fl).connect(g).connect(master);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + a); g.gain.setValueAtTime(vol, t0 + a + d * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
    s.start(t0, R(0, 2)); s.stop(t0 + a + d + 0.05);
  }
  function regIn(k = 1) { hiss('bandpass', 2600, 1.1, 0.55, 0.9, 0.09 * k); hiss('highpass', 5200, 0.7, 0.5, 0.8, 0.025 * k); }
  function regOut(k = 1) {
    hiss('lowpass', 260, 0.8, 0.12, 1.3, 0.22 * k);
    const n = 9 + (Math.random() * 6 | 0); for (let i = 0; i < n; i++) setTimeout(() => blip(R(180, 420), R(500, 1100), R(0.04, 0.09), 0.06 * k, 'sine', master), 40 + i * R(60, 110));
  }
  // alarme de l'ordinateur : 0 = remontée trop rapide (bips courts), 1 = avertissement, 2 = bloc vide
  function alarm(lv = 0) { if (!ok) return; const n = lv === 2 ? 4 : lv === 1 ? 2 : 1; for (let i = 0; i < n; i++) setTimeout(() => blip(lv ? 2900 : 3400, lv ? 2850 : 3350, 0.09, 0.05, 'square', master), i * 160); }
  // on s'équipe : sangles, clic du robinet, souffle d'air dans la stab
  function gear() { noiseHit(3000, 1.5, 0.12, 0.15); setTimeout(() => noiseHit(1800, 3, 0.05, 0.25), 350); setTimeout(() => noiseHit(2400, 0.8, 0.5, 0.18), 700); }
  // cri du gabian qui s'envole
  function gull() { if (!ok || !A.mix.gabians) return; const f = R(1150, 1450), gk = A.mix.gabians; blip(f, f * 0.65, 0.22, 0.06 * gk, 'triangle'); setTimeout(() => blip(f * 1.08, f * 0.6, 0.3, 0.05 * gk, 'triangle'), 220); }
  // baleine : longues plaintes glissées avec vibrato, une harmonique ; jouées hors du passe-bas (le chant porte loin sous l'eau)
  function whale(k = 1) {
    if (!ok) return; const t0 = ctx.currentTime, n = 1 + (Math.random() * 3 | 0); let t = t0;
    for (let i = 0; i < n; i++) {
      const dur = R(1.4, 3.2), f0 = R(90, 220), f1 = f0 * R(0.6, 2.2), o = ctx.createOscillator(), o2 = ctx.createOscillator(), vib = ctx.createOscillator(), vg = ctx.createGain(), g = ctx.createGain(), g2 = ctx.createGain();
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.7); o.frequency.exponentialRampToValueAtTime(f1 * R(0.7, 1.1), t + dur);
      o2.frequency.setValueAtTime(f0 * 2.01, t); o2.frequency.exponentialRampToValueAtTime(f1 * 2.01, t + dur * 0.7); o2.frequency.exponentialRampToValueAtTime(f1 * 2, t + dur);
      vib.frequency.value = R(3, 6); vg.gain.value = f0 * 0.025; vib.connect(vg); vg.connect(o.frequency); vg.connect(o2.frequency);
      g2.gain.value = 0.25; o.connect(g); o2.connect(g2).connect(g); g.connect(master);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.22 * k, t + dur * 0.3); g.gain.linearRampToValueAtTime(0.15 * k, t + dur * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.4);
      [o, o2, vib].forEach(x => { x.start(t); x.stop(t + dur + 0.5); }); t += dur + R(0.3, 1.2);
    }
  }
  // dauphins : train de clics puis un sifflement modulé
  function dolphin(k = 1) {
    if (!ok) return; const nc = 6 + (Math.random() * 14 | 0), gap = R(0.015, 0.05);
    for (let i = 0; i < nc; i++) setTimeout(() => noiseHit(R(3500, 5500), 4, 0.012, 0.18 * k, master), i * gap * 1000);
    if (Math.random() < 0.7) setTimeout(() => {
      if (!ok) return; const t = ctx.currentTime, dur = R(0.4, 1.0), o = ctx.createOscillator(), g = ctx.createGain(), f = R(5000, 8000);
      o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * R(1.3, 1.8), t + dur * 0.4); o.frequency.linearRampToValueAtTime(f * R(0.8, 1.1), t + dur);
      o.connect(g).connect(master); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05 * k, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.start(t); o.stop(t + dur + 0.05);
    }, nc * gap * 1000 + R(100, 400));
  }
  // secret trouvé : trois notes de carillon, douces, hors du passe-bas
  function secret() { if (!ok) return; [[1318, 0], [1760, 0.16], [2637, 0.34]].forEach(([f, d]) => setTimeout(() => { blip(f, f * 0.998, 1.6, 0.05, 'sine', master); blip(f * 2.76, f * 2.75, 0.5, 0.012, 'sine', master); }, d * 1000)); }
  // souffle de la baleine : expiration puissante et grave
  function blow(k = 1) { noiseHit(420, 0.6, 1.4, 0.55 * k); noiseHit(1600, 0.5, 0.8, 0.2 * k); }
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
    const surfV = A.mix.mer * (underW ? 0.18 : 0.4) * (0.35 + 0.65 * smooth(70, 0, sd)) * (0.7 + 0.3 * SEA.level) * (0.75 + 0.25 * Math.sin(t * 0.9) * Math.sin(t * 0.37));
    surfG.gain.value += (surfV - surfG.gain.value) * k;
    const wv = underW ? 0 : A.mix.vent * (0.04 + WIND.s * 0.018) * (P.mode === 'boat' ? 1.6 : 0.8) * (1 + (P.mode === 'boat' ? BOAT.luff * Math.max(0, Math.sin(t * 38)) * 1.5 : 0));
    windG.gain.value += (wv - windG.gain.value) * k; A.wf.frequency.value = 500 + WIND.s * 60;
    // cigales : en journée chaude, à terre, près des pins
    const day = smooth(8, 25, LIGHT.elev) * (1 - METEO.c.grey * 0.85) * (1 - METEO.c.rain), cm = underW ? 0 : day * A.mix.cigales;
    const cv = cm * (onLand ? 0.05 : 0.018), cn = cm * 0.11 * Math.min(1.2, CIC_LOUD);   // chœur lointain + les cigales visibles qui chantent près de soi
    cicG.gain.value += (cv - cicG.gain.value) * k; A.cicN.gain.value += (cn - A.cicN.gain.value) * k;
    underG.gain.value += ((underW ? 0.5 * A.mix.sousleau : 0) - underG.gain.value) * k;
    const rv = A.mix.pluie * METEO.c.rain * (underW ? 0.04 : 0.22 + METEO.c.rain * 0.12); rainG.gain.value += (rv - rainG.gain.value) * k; rainF.frequency.value = underW ? 800 : 7000 - METEO.c.rain * 2500;
    // cascade et rivière de l'île Émeraude
    const fv = typeof TROPA === 'undefined' ? 0 : (underW ? 0.08 : 0.55) * smooth(240, 10, TROPA.fallD) ** 1.5, rvv = typeof TROPA === 'undefined' || underW ? 0 : 0.07 * smooth(22, 2, TROPA.rivD) * (0.75 + 0.25 * Math.sin(t * 2.3) * Math.sin(t * 0.7));
    fallG.gain.value += (fv * A.mix.cascade - fallG.gain.value) * k; rivG.gain.value += (rvv * A.mix.cascade - rivG.gain.value) * k; rivF.frequency.value = 1500 + 600 * Math.sin(t * 1.7) * Math.sin(t * 0.43);
    // gabians
    if (!underW && (gullT -= dt) < 0) { gullT = R(8, 22); const f = R(1100, 1500); const gk = A.mix.gabians; if (gk > 0) { blip(f, f * 0.7, 0.25, 0.05 * gk, 'triangle'); setTimeout(() => blip(f * 1.05, f * 0.6, 0.35, 0.045 * gk, 'triangle'), 300); } }
    // cœur en hypoxie
    if (P.mode === 'dive' && P.o2 < 0.3) { hbT -= dt; if (hbT < 0) { hbT = 0.55 + P.o2 * 2; blip(70, 40, 0.18, 0.4, 'sine', master); setTimeout(() => blip(60, 35, 0.15, 0.3, 'sine', master), 180); } }
    if (P.mode === 'dive' && !SCUBA.on && Math.random() < dt * 0.8) bubble();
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
  await step('le relief de ' + START_NAME + '…'); await generateWorld();
  await step('les fonds…'); buildWater();
  await step('les rochers et les maisons…'); buildRocks(); buildHouse(); buildCabin(); buildCampfire(); buildJetty(); buildChapel(); buildChapelSign(); buildLighthouse(); buildArch(); buildGrottes(); buildCity(); buildNeptune(); buildAmphoras(); buildBuoys();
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
    updateFauna(dt, t, P.mode === 'dive' ? diver.root.position : null); updateGulls(dt, t); updateCritters(dt, t); updateOctopus(dt, t, P.mode === 'dive' ? diver.root.position : P); updateBottomLife(dt, t, P.mode === 'dive' ? diver.root.position : P); updateTropics(dt, t); updateBigFauna(dt, t, P.mode === 'dive' ? diver.root.position : P); updateSteps(dt); updateDiscoveries(dt); updateCampfire(t); updateBuoys(t);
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
window.escale = { biomeCell, SECRETS, tpSecret(id) { const s = SECRETS.list.find(q => q.id === id); if (s) { teleport(s.x + 6, s.z); placeCamera(0, true); } return s; }, CB, MAPS, DBG, METEO, setWeather, FREECAM, P, BOAT, WIND, SEA, TIME, S, SITE, teleport, cam(y, p, d) { if (y !== undefined) camYawT = y; if (p !== undefined) camPitchT = p; if (d !== undefined) camDistT = d; }, board: boardBoat, dive: startDive, fauna: { POOL, roamPool, updateFauna, CET, updateCetaces }, disc: { DISC, updateDiscoveries, renderLog, toggleLog }, SCUBA, TIS, scuba: { action, action3, dropAnchor, buoy: scubaBuoyN, ceilingOf, ndlAt, stopPlan, diver }, go(x, z) { moveTo = { x, z, run: false, path: walkPath(x, z) }; stuckT = 0; return moveTo.path; }, dbg: () => ({ camera, scene, teleport, TROP_PLACES, T_CAVE, tCavePD, TROP, tW, tLoc, tValleyW, tFloor, procH, terrainH, lakeAt, T_POOL, CRITS, P, HEAD, headLamp, GROT, caveSDF, headG, footG, CITY, SPH, sphNear, renderer, LOADT, HMAP, ROCK, POSI, diver, groundAt, LH, SCHOOLS, CRITS, SEA_TOPS, prints, steps, sandAt, waterH, GULLS, OCTO, RASC, MUREN, JELLY, pinnacleAt, CHUNKS, winHas, NEAR, cellIslands, procSample, CI, groundScore, terrainH, deckAt, collides, bFwd, bRight, waterMesh, scene, waterScene, groundU, waterU, sun, hemi, camera, LIGHT, U }) };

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
  site('Lieux', 'Kalankia, la cité engloutie', 'eau', () => ({ x: CITY.x, y: CITY.floor + 5, z: CITY.z }), 62, { pitch: 0.55, yaw: Math.PI, desc: 'Par 26 m de fond : porte gravée, rues, temple sur son podium' });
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
  fish('Dorades royales', 'dorade', 4, 0.6, 'Bandeau doré entre les yeux, près du fond', 2.4); fish('Oblades', 'oblade', 12, 0.6, 'En banc entre deux eaux, tache noire cerclée de blanc sur la queue', 2.2);
  fish('Mulets', 'mulet', 6, 0.7, 'Juste sous la surface, le long des rochers et du ponton', 2.6); fish('Rougets de roche', 'rouget', 4, 0.4, 'Fouillent le sable avec leurs barbillons', 1.6);
  fish('Merle', 'labre', 1, 0, 'Labre bleu-noir, solitaire dans les rochers', 1.4); fish('Denti', 'denti', 1, 0, 'Grand prédateur à points bleus, au large des tombants', 3);
  fish('Sérioles', 'seriole', 4, 1, 'En patrouille au large, bande jaune le long du flanc', 4.2); fish('Thons rouges', 'thon', 4, 1.4, 'En banc rapide au large, en eau profonde', 6);
  fish('Saint-pierre', 'saintpierre', 1, 0, 'Plat, une tache noire cerclée sur le flanc ; immobile au-dessus du fond', 1.8); fish('Poisson-lune', 'poissonlune', 1, 0, 'Énorme disque argenté qui dérive près de la surface', 5);
  // île Émeraude
  fish('Poissons-papillons', 'papillon', 3, 0.3, 'Île Émeraude : par deux, autour des coraux', 1.2); fish('Poissons-chirurgiens', 'chirurgien', 6, 0.5, 'Île Émeraude : en petits groupes sur le récif', 1.8);
  fish('Poissons-perroquets', 'perroquet', 2, 0.5, 'Île Émeraude : broutent le corail', 2.2); fish('Fusiliers', 'fusilier', 16, 0.6, 'Île Émeraude : grands bancs bleus et jaunes au bord du récif', 2.2);
  fish('Carangues', 'carangue', 5, 1, 'Île Émeraude : chassent en bande le long du tombant', 3.6);
  studio('Faune', 'Poissons-clowns', 'fond', g => { const TM = getTropModels(); decoInst(g, TM.anemone, LM.coral, [one({ y: fy - 0.02, s: 0.55, c: C(ANEM_COL[1]) })]);
    [0, 1, 2].forEach(i => { const c = clownModel(); g.add(c); CR_STUDIO.push(t => { const a = t * 0.8 + i * 2.1; c.position.set(Math.cos(a) * 0.32, fy + 0.3 + Math.sin(t * 1.7 + i) * 0.04, Math.sin(a) * 0.32); c.rotation.y = -a; }); }); },
    { look: [0, fy + 0.25, 0], d: 1.5, pitch: 0.4, desc: 'Île Émeraude : chacun garde son anémone et s’y cache quand on approche' });
  studio('Faune', 'Tortue verte', 'fond', g => { const m = turtleModel(); m.g.position.set(0, fy + 1, 0); m.g.rotation.y = 0.4; g.add(m.g);
    CR_STUDIO.push(t => { const s2 = Math.sin(t * 1.6), c2 = Math.cos(t * 1.6); m.fl.rotation.set(c2 * 0.35, -0.5 - s2 * 0.25, -s2); m.fr.rotation.set(c2 * 0.35, 0.5 + s2 * 0.25, s2); m.g.position.y = fy + 1 + s2 * 0.05; }); },
    { look: [0, fy + 1, 0], d: 3.2, pitch: 0.25, desc: 'Île Émeraude : « vole » à grands battements, broute au fond, monte respirer' });
  studio('Faune', 'Raie manta', 'fond', g => { const m = mantaModel(); m.g.position.set(0, fy + 1.6, 0); m.g.rotation.y = 0.5; g.add(m.g); }, { look: [0, fy + 1.6, 0], d: 8, pitch: 0.9, desc: 'Île Émeraude : deux, en grands cercles à la passe' });
  studio('Faune', 'Grands dauphins', 'fond', g => { [[-1.4, 0.3, 0.2], [1.2, -0.2, -0.9], [0.2, 0.8, 1.4]].forEach(([x, y, z], i) => { const m = dolphinModel(); m.g.scale.setScalar(1.2); m.g.position.set(x, fy + 1.8 + y, z); m.g.rotation.y = 2.2 + i * 0.15; g.add(m.g);
    CR_STUDIO.push(t => { m.tail.rotation.x = Math.sin(t * 6 + i * 2) * 0.32; m.g.position.y = fy + 1.8 + y + Math.sin(t * 6 + i * 2 - 1) * 0.04; }); }); },
    { look: [0, fy + 2, 0], d: 9, pitch: 0.2, desc: 'Un banc partout au large : sauts, jeux à l’étrave, tours autour du plongeur ; un autre banc à l’île Émeraude' });
  const whale = (name, fin, desc) => studio('Faune', name, 'fond', g => { const m = whaleModel(fin); if (fin) { m.g.scale.set(0.85, 0.8, 1.55); m.pl.scale.set(0.28, 1, 0.5); m.pr.scale.set(0.28, 1, 0.5); } m.g.position.set(0, fy + 1.4, 0); m.g.rotation.y = 2.1; g.add(m.g);
    CR_STUDIO.push(t => { m.tail.rotation.x = Math.sin(t * 0.7) * 0.12; m.fluke.rotation.x = Math.sin(t * 0.7 - 0.6) * 0.18; m.pl.rotation.z = -0.25 + Math.sin(t * 0.3) * 0.15; m.pr.rotation.z = 0.25 - Math.sin(t * 0.3) * 0.15; }); },
    { look: [0, fy + 1.2, -1.5], d: fin ? 30 : 24, pitch: 0.5, desc });
  whale('Baleine à bosse', false, 'Île Émeraude, au large : longues apnées, souffles, saut ; on l’entend chanter sous l’eau');
  whale('Rorqual commun', true, 'Partout au large en eau profonde : long et fin, petite dorsale, trois à cinq souffles avant de sonder');
  studio('Faune', 'Gabian', 'terre', g => { const b = gabianModel(); b.g.position.set(-0.5, 1.4, -0.2); b.g.rotation.set(0, 0.5, -0.3, 'YXZ'); b.legs.visible = false; for (const { w, tip, s } of b.wings) { w.rotation.z = s * 0.15; tip.rotation.z = -s * 0.2; } g.add(b.g); const c = gabianModel(); c.g.position.set(0.6, 0.27, 0.4); c.g.rotation.set(-0.15, -0.8, 0); c.foldWings(true); g.add(c.g); }, { look: [0, 0.75, 0.1], d: 3, pitch: 0.2, desc: 'Goéland leucophée : plane, se pose sur la terre ou l’eau, s’envole si on approche' });
  studio('Faune', 'Poulpe', 'fond', g => { const m = octoModel(7), P = { ...OC_POSE.look }; m.g.position.set(0, fy, 0); m.g.rotation.y = 0.5; m.g.scale.setScalar(1.6); m.mantle.rotation.x = 0.8; g.add(m.g);
    CR_STUDIO.push(t => { octoArms(m, P, t); const b = 1 + 0.045 * Math.sin(t * 1.7); m.mMesh.scale.set(b, b, 1 + (b - 1) * 0.5); m.mat.color.copy(OC_COL.calm).lerp(OC_COL.dark, 0.35 * smooth(0.3, 1, Math.sin(t * 1.3))); }); },
    { look: [0, fy + 0.2, 0], d: 2.6, pitch: 0.45, desc: 'Poulpe commun : vit dans un trou au pied des rochers, change de couleur, file en lâchant de l’encre si on approche trop' });
  studio('Faune', 'Rascasses', 'fond', g => { const a = rascasseModel(false), b = rascasseModel(true); a.g.position.set(-0.25, fy, 0.1); a.g.rotation.y = 0.9; b.g.position.set(0.25, fy, -0.1); b.g.rotation.y = -0.5; g.add(a.g, b.g); }, { look: [0, fy + 0.08, 0], d: 1.4, pitch: 0.4, desc: 'Rascasse brune et rascasse rouge : immobiles sur les rochers, elles bondissent un peu plus loin si on les frôle' });
  studio('Faune', 'Murène', 'fond', g => { const parts = [], r0 = rnd; rnd = mulberry32(31);
    const y0 = murenDen(0, 0, 0.5, 1.2, '#6f6a5e', () => fy, (geo, m, color) => { const q = geo.attributes.color ? geo.toNonIndexed() : colorGeo(geo, color); if (q.attributes.uv) q.deleteAttribute('uv'); q.applyMatrix4(m); parts.push(q); });
    rnd = r0; const den = new THREE.Mesh(mergeGeometries(parts), flatMat); den.castShadow = den.receiveShadow = true; g.add(den);
    const m = mureneModel(); m.g.position.set(Math.sin(0.5) * 0.16, y0 + 0.13, Math.cos(0.5) * 0.16); m.g.rotation.set(-0.2, 0.5, 0, 'YXZ'); m.g.scale.setScalar(1.2); g.add(m.g);
    CR_STUDIO.push(t => { m.jaw.rotation.x = 0.18 + 0.25 * Math.max(0, Math.sin(t * 2.4)); m.neck.rotation.y = Math.sin(t * 0.4) * 0.3; }); }, { look: [0, fy + 0.3, -0.2], d: 2.4, pitch: 0.3, yaw: 0.9, desc: 'Murène de Méditerranée : la tête sort d’une faille entre des blocs ; curieuse, elle rentre d’un coup si on vient trop près' });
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
  studio('Personnage', 'En bouteille', 'fond', g => { const d = makeStudioDiver('dive'); d.setScuba(true); d.root.position.set(0, -1.9, 0); g.add(d.root); g.userData.diver = d; }, { pose: 'dive', yaw: 2.6, look: [0, -1.9, 0], d: 5, pitch: 0.2, desc: 'Bloc, stab, détendeur et octopus ; s’équipe au mouillage, depuis le voilier' });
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
  $('vtitle').textContent = s.name; $('vcat').textContent = s.cat + (s.kind === 'site' ? ' · vu sur ' + START_NAME : '');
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
