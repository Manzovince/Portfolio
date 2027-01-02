import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// ════════════════════════════════════════════════════════════════════
//  Hameau : un jouet de construction contemplatif. On façonne une île ou une parcelle,
//  on trace des murs, des maisons, des chemins ; tout se construit pierre par pierre.
//  Arbres, plantes, rochers et faune viennent de Lisière ; l'eau vient d'Escale.
//  Sources dans src/, assemblées par tools/build.mjs en main.js (ne jamais éditer main.js).
// ════════════════════════════════════════════════════════════════════
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let rnd = mulberry32(1);
const R = (a = 0, b = 1) => a + (b - a) * rnd();
let perm = new Uint8Array(512);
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
seedNoise(7);
const TAU = Math.PI * 2;
const $ = id => document.getElementById(id);
const RI = (a, b) => Math.floor(R(a, b + 1));
const pick = arr => arr[Math.floor(rnd() * arr.length)];
const hash2 = (x, z, k = 0) => { const s = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
const segDist = (px, pz, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = clamp(((px - ax) * dx + (pz - az) * dz) / l2);
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
};

// ════════════════════════════════════════════════════════════════════
//  Rendu : scène, lumières, ciel, et le patch commun des matériaux (vent, ombres de nuages, sol peint)
//  Le patch accepte les options de Lisière (wind, flutter, fakeNormal…) et ignore les autres (saisons, météo).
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
scene.fog = new THREE.FogExp2(0xd4e5ef, 0.0035);
const waterScene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.5, 2600);
const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x8f8060, 1.2); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d6, 3.0);
sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04; sun.shadow.radius = 2;
scene.add(sun, sun.target);
function fitShadow(ext) {
  const h = ext * 0.62;
  Object.assign(sun.shadow.camera, { left: -h, right: h, top: h, bottom: -h, near: 1, far: ext * 3 + 120 });
  sun.shadow.camera.updateProjectionMatrix();
}

const U = {
  uTime: { value: 0 }, uCloud: { value: 0.22 }, uWind: { value: 1 }, uNight: { value: 0 },
  uSun: { value: new THREE.Vector3(0.4, 0.7, 0.3) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
  uCur: { value: new THREE.Vector4(0, 0, 0, 0) }, uCurC: { value: new THREE.Color('#fff6d8') },
  tWorld: { value: null }, uMap: { value: new THREE.Vector4(0, 0, 0.5, 2) },   // (x0, z0, pas de la grille, N)
  uParcel: { value: new THREE.Vector3(0, 0, 0) },   // demi-côté de la parcelle (0 = île)
};
const NOISE_GLSL = /* glsl */`
float h21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }`;
const CLOUD_GLSL = /* glsl */`
float cloudMask(vec2 p){
  if (uCloud <= 0.) return 1.;
  vec2 q = p*0.02 + vec2(uTime*0.012, uTime*0.006);
  float n = vn(q)*0.55 + vn(q*2.07+3.1)*0.3 + vn(q*4.3+7.)*0.15;
  return 1. - uCloud * smoothstep(0.45, 0.66, n);
}`;
// carte du monde (r = hauteur du sol, g = distance au rivage) lue par le sol et par l'eau
const WORLD_GLSL = /* glsl */`
uniform sampler2D tWorld; uniform vec4 uMap; uniform vec3 uParcel;
vec4 worldAt(vec2 xz){
  vec2 uv = ((xz - uMap.xy) / uMap.z + 0.5) / uMap.w;
  if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) return vec4(-14., 60., 0., 0.);
  return texture2D(tWorld, uv);
}`;
const windGLSL = (amp, flutter) => /* glsl */`
  { vec3 ip = vec3(0.);
  #ifdef USE_INSTANCING
    ip = instanceMatrix[3].xyz;
  #endif
  float hh = max(transformed.y, 0.);
  float ph = ip.x*0.21 + ip.z*0.17;
  float gust = 0.55 + 0.45 * sin(dot(ip.xz, vec2(0.09, 0.05)) - uTime * 1.4);
  float sw = (sin(uTime*1.1 + ph)*0.6 + sin(uTime*2.3 + ph*1.7 + transformed.x*0.8)*0.4) * gust + gust * 0.5;
  transformed.x += sw * hh * ${amp.toFixed(4)} * uWind;
  transformed.z += cos(uTime*0.9 + ph*1.3) * 0.5 * hh * ${amp.toFixed(4)} * uWind;
  ${flutter === 'weep' ? `float dg = clamp(5.2 - transformed.y, 0., 5.);
  transformed.x += sin(uTime*1.25 + ph + transformed.y*0.6) * (0.6 + gust * 0.6) * dg * 0.05 * uWind;
  transformed.z += cos(uTime*1.05 + ph*1.4 + transformed.y*0.45) * dg * 0.035 * uWind;` : flutter ? 'transformed += normal * sin(uTime*3.7 + dot(transformed, vec3(3.1,2.3,1.7))) * 0.035 * uWind;' : ''}
  }`;
// couleur du sol : herbe (deux verts + taches), terre, roche dans les pentes, sable près de l'eau, vase sous l'eau,
// pavés dessinés en cellules de Voronoï là où l'on a peint un chemin
const GROUND_GLSL = /* glsl */`
vec2 vor(vec2 p, out vec2 id){
  vec2 i = floor(p), f = fract(p); float d1 = 9., d2 = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), o = vec2(h21(i + g), h21(i + g + 17.3)) * 0.8 + 0.1, r = g + o - f; float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = i + g; } else if (d < d2) d2 = d;
  }
  return vec2(sqrt(d1), sqrt(d2));
}
vec3 groundCol(vec3 wp, vec3 wn, float path, float dirt, out float cobble){
  vec4 W = worldAt(wp.xz); float shore = W.g;
  float n1 = vn(wp.xz * 0.07), n2 = vn(wp.xz * 0.45 + 3.), n3 = vn(wp.xz * 2.3);
  vec3 gA = vec3(0.20, 0.36, 0.07), gB = vec3(0.42, 0.56, 0.13), gC = vec3(0.62, 0.62, 0.22);
  vec3 c = mix(gA, gB, smoothstep(0.25, 0.75, n1 * 0.7 + n2 * 0.3));
  c = mix(c, gC, smoothstep(0.68, 0.86, n2 * 0.6 + n1 * 0.4) * 0.55);
  c *= 0.88 + 0.24 * n3;
  float slope = 1. - wn.y;
  vec3 earth = mix(vec3(0.36, 0.25, 0.15), vec3(0.48, 0.36, 0.22), n3);
  vec3 rock = mix(vec3(0.42, 0.40, 0.36), vec3(0.62, 0.60, 0.55), vn(vec2(wp.y * 3.1, n2 * 4.)) * 0.6 + n3 * 0.4);
  c = mix(c, earth, smoothstep(0.30, 0.42, slope + (n2 - 0.5) * 0.12));
  c = mix(c, rock, smoothstep(0.48, 0.62, slope + (n3 - 0.5) * 0.1));
  // rivage : sable clair, puis sable mouillé, puis fond vaseux qui verdit et s'assombrit
  vec3 sand = mix(vec3(0.78, 0.70, 0.52), vec3(0.88, 0.82, 0.64), n3);
  float sk = smoothstep(1.9, 0.6, shore + (n2 - 0.5) * 1.2) * smoothstep(1.3, 0.35, wp.y) * (1. - smoothstep(0.55, 0.7, slope));
  if (wp.y < 0.05) sk = 1.;
  c = mix(c, sand, sk);
  if (wp.y < 0.) { c = mix(c * vec3(0.8, 0.78, 0.72), mix(vec3(0.34, 0.36, 0.22), vec3(0.24, 0.3, 0.2), n2), smoothstep(-0.3, -2.2, wp.y)); }
  // terre battue (autour des maisons, bord des chemins)
  float dk = clamp(dirt + path * 0.9, 0., 1.);
  c = mix(c, earth * vec3(1.05, 1.0, 0.92), smoothstep(0.25, 0.6, dk + (n3 - 0.5) * 0.35) * 0.85);
  // pavés
  vec2 id; vec2 v = vor(wp.xz * 2.6, id);
  float stone = smoothstep(0.02, 0.1, v.y - v.x);
  float pk = smoothstep(0.45, 0.7, path + (vn(wp.xz * 1.3) - 0.5) * 0.35);
  vec3 pc = mix(vec3(0.55, 0.52, 0.47), vec3(0.74, 0.70, 0.62), h21(id)) * (0.88 + 0.2 * h21(id + 5.1));
  pc = mix(pc, pc * vec3(0.95, 1.0, 0.85), h21(id + 9.) * 0.3);
  vec3 joint = mix(earth * 0.7, gA * 1.2, smoothstep(0.6, 0.9, h21(id + 2.)) * (1. - pk * 0.6));
  c = mix(c, mix(joint, pc, stone), pk);
  cobble = pk * stone;
  return c;
}`;
function patch(mat, o = {}) {
  const { wind = 0, flutter = false, fakeNormal = false, ground = false } = o;
  mat.fog = true;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: U.uTime, uWind: U.uWind, uCloud: U.uCloud, uNight: U.uNight });
    if (ground) Object.assign(sh.uniforms, { uCur: U.uCur, uCurC: U.uCurC, tWorld: U.tWorld, uMap: U.uMap, uParcel: U.uParcel, uSun: U.uSun });
    sh.vertexShader = 'uniform float uTime, uWind;\nvarying vec3 vWP;\n' + (ground ? 'attribute vec2 aPaint; varying vec2 vPaint; varying vec3 vWN;\n' : '') + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (wind ? windGLSL(wind, flutter) : ''))
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 wpp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wpp = instanceMatrix * wpp;
          #endif
          vWP = (modelMatrix * wpp).xyz; }
        ${ground ? 'vPaint = aPaint; vWN = normalize(mat3(modelMatrix) * objectNormal);' : ''}`);
    let fs = 'uniform float uTime, uCloud, uNight;\nvarying vec3 vWP;\n' + NOISE_GLSL + CLOUD_GLSL + '\n' + sh.fragmentShader
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= cloudMask(vWP.xz);`);
    if (fakeNormal) fs = fs.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    if (ground) fs = 'uniform vec4 uCur; uniform vec3 uCurC, uSun; varying vec2 vPaint; varying vec3 vWN;\n' + WORLD_GLSL + '\n' + fs
      .replace('#include <color_fragment>', `#include <color_fragment>
        float cobble; diffuseColor.rgb = groundCol(vWP, normalize(vWN), vPaint.x, vPaint.y, cobble);`)
      .replace('reflectedLight.directDiffuse *= cloudMask(vWP.xz);', `reflectedLight.directDiffuse *= cloudMask(vWP.xz);
        if (vWP.y < 0.) {   // caustiques au fond de l'eau
          vec2 q = vWP.xz * 1.4; float ca = 0.;
          for (int i = 0; i < 3; i++) { q += vec2(sin(q.y * 1.3 + uTime * 0.7), cos(q.x * 1.1 - uTime * 0.6)); ca += 1. / (1. + 8. * abs(sin(q.x) * sin(q.y))); }
          ca = pow(ca / 3., 2.5);
          float k = smoothstep(0., -0.25, vWP.y) * exp(vWP.y * 0.35);
          reflectedLight.directDiffuse *= (0.7 + ca * 2.4 * k) * exp(vec3(0.3, 0.06, 0.035) * vWP.y * 1.6);
          reflectedLight.indirectDiffuse *= exp(vec3(0.3, 0.06, 0.035) * vWP.y * 1.6);
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (uCur.w > 0.) {   // pinceau : cercle lumineux posé sur le sol
          float d = length(vWP.xz - uCur.xy), r = uCur.z;
          float ring = smoothstep(0.09, 0.0, abs(d - r) - 0.02) * 0.9 + smoothstep(r, r * 0.2, d) * 0.07;
          totalEmissiveRadiance += uCurC * ring * uCur.w;
        }`)
      .replace('void main() {', GROUND_GLSL + '\nvoid main() {');
    sh.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => `h${wind}|${flutter}|${fakeNormal}|${ground}`;
  return mat;
}
function depthMat(map, alphaTest, wind, flutter) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uWind = U.uWind;
    sh.vertexShader = 'uniform float uTime;\nuniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + windGLSL(wind, flutter));
  };
  m.customProgramCacheKey = () => `d${wind}${flutter}`;
  return m;
}
const lam = (o = {}, p = {}) => patch(new THREE.MeshLambertMaterial(o), p);
const stoneMat = lam({ vertexColors: true, flatShading: true });          // pierres, tuiles, bois (facettes)
const smoothMat = lam({ vertexColors: true });                           // enduits
const glassMat = new THREE.MeshLambertMaterial({ color: 0x1c2630, emissive: 0xffb45a, emissiveIntensity: 0 });   // fenêtres : s'allument le soir
patch(glassMat);

// ── ciel : dégradé, soleil, halo, bancs de nuages (d'Escale)
const skyU = {
  top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, low: { value: new THREE.Color() }, sunC: { value: new THREE.Color() },
  sunD: { value: new THREE.Vector3(0, 1, 0) }, uTime: U.uTime, night: { value: 0 }, cloud: { value: new THREE.Color() }, cover: { value: 0.22 },
};
const SKY_GLSL = /* glsl */`
uniform vec3 top, hor, low, sunC, sunD, cloud; uniform float night;
vec3 skyCol(vec3 d){
  float y = d.y;
  vec3 c = mix(hor, top, pow(smoothstep(0., 0.62, y), 0.75));
  c = mix(c, low, smoothstep(0.02, -0.25, y));
  float s = max(dot(d, sunD), 0.);
  c += sunC * (pow(s, 6.) * 0.22 + pow(s, 64.) * 0.5) * (1. - night * 0.8) * mix(0.45, 1., smoothstep(0.0, 0.25, sunD.y));
  float az = max(dot(normalize(d.xz + 1e-5), normalize(sunD.xz + 1e-5)), 0.);
  c += sunC * exp(-abs(y) * 9.) * pow(az, 6.) * smoothstep(-0.16, -0.01, sunD.y) * smoothstep(0.35, 0.03, sunD.y) * 0.45;
  float sd = dot(d, sunD);
  vec3 discC = mix(sunC * vec3(1.5, 0.42, 0.12) * 2.2, sunC * 12., smoothstep(0.03, 0.3, sunD.y));
  c += discC * smoothstep(0.9993, 0.99965, sd) * smoothstep(-0.001, 0.003, y);
  return c;
}`;
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(2400, 48, 24), new THREE.ShaderMaterial({
  uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p.xyww; }',
  fragmentShader: /* glsl */`uniform float uTime, cover; varying vec3 vD;
    ${SKY_GLSL}
    ${NOISE_GLSL}
    void main(){
      vec3 d = normalize(vD), c = skyCol(d);
      if (d.y > 0.) {
        vec2 q = d.xz / (d.y + 0.12) * 2.2 - vec2(uTime * 0.004, uTime * 0.002);
        float n = vn(q * 0.8) * 0.55 + vn(q * 1.9 + 3.) * 0.3 + vn(q * 4.7) * 0.15;
        float th = mix(0.6, 0.2, cover);
        float k = smoothstep(th, th + mix(0.22, 0.32, cover), n) * smoothstep(0.0, mix(0.25, 0.08, cover), d.y) * mix(0.8, 0.97, cover);
        c = mix(c, cloud * mix(1.08, 0.86, smoothstep(0.45, 0.95, n) * cover), k);
      }
      // étoiles discrètes la nuit
      if (night > 0.01 && d.y > 0.) { vec2 sp = floor(d.xz / (d.y + 0.3) * 260.); float st = step(0.9965, h21(sp)); c += vec3(0.9, 0.92, 1.) * st * night * smoothstep(0., 0.3, d.y) * (0.5 + 0.5 * sin(uTime * 2. + h21(sp + 3.) * 40.)); }
      gl_FragColor = vec4(c, 1.);
    }`,
}));
skyDome.frustumCulled = false; skyDome.renderOrder = -10; scene.add(skyDome);

// ── heure du jour (table de lumière d'Escale)
const TIME = { h: 16.2 };
const LK = [
  { e: -14, top: '#0a1530', hor: '#1e2c4c', low: '#0e1828', sun: '#8aa0d8', si: 0.6, hs: '#3c5288', hg: '#1a2030', hi: 1.0, fog: '#1c2a46', fd: 0.0030, exp: 1.9, cloud: '#1c2740', tint: '#28325a', scat: '#021524' },
  { e: -4, top: '#273a6c', hor: '#c98c84', low: '#383853', sun: '#ff8456', si: 0.35, hs: '#6a72a6', hg: '#352c32', hi: 0.8, fog: '#8b7d90', fd: 0.0028, exp: 1.15, cloud: '#8a6c80', tint: '#5a4a6a', scat: '#072e46' },
  { e: 2, top: '#4a70ae', hor: '#ffae74', low: '#6b6a80', sun: '#ff9a58', si: 2.3, hs: '#a6b2d8', hg: '#6a4f3e', hi: 1.0, fog: '#e7b593', fd: 0.0026, exp: 1.0, cloud: '#ffc29a', tint: '#ff9e70', scat: '#0a3c5c' },
  { e: 10, top: '#5c92d0', hor: '#ffd5a4', low: '#8a9cb0', sun: '#ffcc90', si: 2.9, hs: '#b6cff0', hg: '#8a6f50', hi: 1.15, fog: '#f0dac0', fd: 0.0024, exp: 1.0, cloud: '#fff0dc', tint: '#ffd8a8', scat: '#0a4a6e' },
  { e: 30, top: '#4a8ed8', hor: '#cde5f5', low: '#9ab6c8', sun: '#fff0d6', si: 3.2, hs: '#c4def8', hg: '#8f8060', hi: 1.25, fog: '#d4e5ef', fd: 0.0022, exp: 0.95, cloud: '#ffffff', tint: '#ffffff', scat: '#0a4f78' },
  { e: 65, top: '#3d84d6', hor: '#d2e9f7', low: '#a2bfd0', sun: '#fff6e8', si: 3.4, hs: '#c8e2fb', hg: '#958566', hi: 1.3, fog: '#daeaf3', fd: 0.0021, exp: 0.92, cloud: '#ffffff', tint: '#ffffff', scat: '#0a5480' },
];
const LC = {}; for (const k of ['top', 'hor', 'low', 'sun', 'hs', 'hg', 'fog', 'cloud', 'tint', 'scat']) LC[k] = new THREE.Color();
const _lc = new THREE.Color();
const LIGHT = { exp: 1, elev: 30, night: 0, tint: new THREE.Color(1, 1, 1) };
function sunFromHour(h) {
  const az = (h - 6) / 12 * Math.PI, el = Math.sin((h - 6) / 12 * Math.PI) * 1.0 - 0.06;
  return new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el) * 0.8 + 0.35).normalize();
}
let lightDirty = true;
function updateLight() {
  const sd = sunFromHour(TIME.h), elev = Math.asin(sd.y) * 180 / Math.PI;
  LIGHT.elev = elev;
  let i = 0; while (i < LK.length - 2 && elev > LK[i + 1].e) i++;
  const A = LK[i], B = LK[i + 1], k = smooth(A.e, B.e, elev);
  for (const key in LC) LC[key].copy(_lc.set(A[key])).lerp(_lc.set(B[key]), k);
  const si = lerp(A.si, B.si, k), hi = lerp(A.hi, B.hi, k), fd = lerp(A.fd, B.fd, k);
  LIGHT.exp = lerp(A.exp, B.exp, k); LIGHT.night = smooth(1, -10, elev); LIGHT.tint.copy(LC.tint);
  skyU.sunD.value.copy(sd);
  const moon = sd.clone().multiplyScalar(-1).setY(Math.max(0.35, -sd.y)).normalize();
  const kSun = smooth(-5, -0.5, elev), kMoon = smooth(-5, -11, elev);
  const dir = U.uSun.value;
  if (elev > -5) dir.copy(sd).setY(Math.max(sd.y, 0.06)).normalize(); else dir.copy(moon);
  sun.color.copy(LC.sun); sun.intensity = si * (elev > -5 ? kSun : kMoon); hemi.color.copy(LC.hs); hemi.groundColor.copy(LC.hg); hemi.intensity = hi;
  scene.fog.color.copy(LC.fog); scene.fog.density = fd;
  skyU.top.value.copy(LC.top); skyU.hor.value.copy(LC.hor); skyU.low.value.copy(LC.low); skyU.sunC.value.copy(LC.sun).multiplyScalar(lerp(0.25, 1, smooth(-12, -4, elev)));
  skyU.cloud.value.copy(LC.cloud); skyU.night.value = LIGHT.night;
  U.uSunCol.value.copy(LC.sun).multiplyScalar(si * 0.32 * (elev > -5 ? kSun : kMoon));
  U.uNight.value = smooth(4, -6, elev);
  glassMat.emissiveIntensity = U.uNight.value * 2.2;
  if (typeof waterU !== 'undefined') { waterU.uScat.value.copy(LC.scat).multiplyScalar(0.5 + si * 0.12); waterU.uFogCol.value.copy(LC.fog); waterU.uFogD.value = fd; }
  lightDirty = false; renderer.shadowMap.needsUpdate = true;
}
function placeSun(target) {
  const ext = W.ext || 80;
  sun.position.copy(target).addScaledVector(U.uSun.value, ext * 1.4 + 40);
  sun.target.position.copy(target); sun.target.updateMatrixWorld();
}

// ── petits outils de géométrie : un tampon où l'on empile des pierres, des tuiles, des poutres (couleur par sommet, facettes)
const _gv = new THREE.Vector3(), _ga = new THREE.Vector3(), _gb = new THREE.Vector3(), _gc = new THREE.Vector3(), _gn = new THREE.Vector3();
class Buf {
  constructor() { this.p = []; this.c = []; }
  tri(a, b, c, col, ctr) {   // a, b, c : [x,y,z] ; si ctr est donné, la face est retournée vers l'extérieur
    _ga.fromArray(a); _gb.fromArray(b); _gc.fromArray(c);
    if (ctr) { _gn.subVectors(_gb, _ga).cross(_gv.subVectors(_gc, _ga)); const cx = (a[0] + b[0] + c[0]) / 3 - ctr[0], cy = (a[1] + b[1] + c[1]) / 3 - ctr[1], cz = (a[2] + b[2] + c[2]) / 3 - ctr[2]; if (_gn.x * cx + _gn.y * cy + _gn.z * cz < 0) { const t = b; b = c; c = t; } }
    this.p.push(...a, ...b, ...c);
    const cc = Array.isArray(col) ? col : null;
    for (let k = 0; k < 3; k++) { const q = cc ? cc[k] : col; this.c.push(q.r, q.g, q.b); }
  }
  quad(a, b, c, d, col, ctr) { this.tri(a, b, c, col, ctr); this.tri(a, c, d, col, ctr); }
  // pavé à arêtes chanfreinées, repère (u, v, w) quelconque ; demi-tailles hu, hv, hw ; chanfrein b
  stone(cx, cy, cz, u, v, w, hu, hv, hw, col, b = 0.05) {
    b = Math.min(b, hu * 0.45, hv * 0.45, hw * 0.45);
    const H = [hu, hv, hw], ax = [u, v, w], ctr = [cx, cy, cz];
    const P = (s, axis) => {   // coin (signes s) avec l'axe « axis » à pleine taille, les autres en retrait du chanfrein
      let x = cx, y = cy, z = cz;
      for (let a = 0; a < 3; a++) { const e = (a === axis ? H[a] : H[a] - b) * s[a]; x += ax[a][0] * e; y += ax[a][1] * e; z += ax[a][2] * e; }
      return [x, y, z];
    };
    const cs = [-1, 1];
    for (let a = 0; a < 3; a++) for (const sa of cs) {   // faces principales
      const o1 = (a + 1) % 3, o2 = (a + 2) % 3, q = [];
      for (const [s1, s2] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const s = [0, 0, 0]; s[a] = sa; s[o1] = s1; s[o2] = s2; q.push(P(s, a)); }
      const k = a === 1 ? (sa > 0 ? 1.06 : 0.8) : 0.94 + 0.04 * sa;
      this.quad(q[0], q[1], q[2], q[3], shade(col, k), ctr);
    }
    for (let a = 0; a < 3; a++) { const c2 = (a + 1) % 3, o = (a + 2) % 3;   // arêtes
      for (const sa of cs) for (const sc of cs) {
        const s0 = [0, 0, 0], s1 = [0, 0, 0]; s0[a] = s1[a] = sa; s0[c2] = s1[c2] = sc; s0[o] = -1; s1[o] = 1;
        this.quad(P(s0, a), P(s1, a), P(s1, c2), P(s0, c2), shade(col, 0.97), ctr);
      } }
    for (const sx of cs) for (const sy of cs) for (const sz of cs) { const s = [sx, sy, sz]; this.tri(P(s, 0), P(s, 1), P(s, 2), shade(col, 0.95), ctr); }
  }
  box(cx, cy, cz, u, v, w, hu, hv, hw, col) {   // pavé simple (tuiles, planches)
    const ctr = [cx, cy, cz], C = (a, b, c) => [cx + u[0] * a * hu + v[0] * b * hv + w[0] * c * hw, cy + u[1] * a * hu + v[1] * b * hv + w[1] * c * hw, cz + u[2] * a * hu + v[2] * b * hv + w[2] * c * hw];
    const F = [[[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]], [[-1, -1, -1], [-1, 1, -1], [-1, 1, 1], [-1, -1, 1]], [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]],
      [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]]];
    F.forEach((f, i) => this.quad(...f.map(s => C(...s)), shade(col, i === 2 ? 1.05 : i === 3 ? 0.8 : 0.95), ctr));
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals(); return g;
  }
  get empty() { return this.p.length === 0; }
}
const _sh = new THREE.Color();
function shade(c, k) { return new THREE.Color(c.r * k, c.g * k, c.b * k); }
const tint = (hex, k = 0.08) => { const c = new THREE.Color(hex); const f = 1 + R(-k, k); return c.multiplyScalar(f); };
// ════════════════════════════════════════════════════════════════════
//  Repris tel quel de Lisière (src/04-textures-procedurales.js)
// ════════════════════════════════════════════════════════════════════
// ════════════════════════════════════════════════════════════════════
//  Textures procédurales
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
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 38;
    const v = 150 + r() * 105 | 0;
    g.fillStyle = `rgb(${v},${v},${v})`;
    leafShape(g, w / 2 + Math.cos(a) * d * 0.6, w / 2 + Math.sin(a) * d * 0.6, 16 + r() * 16, 6 + r() * 4, a - Math.PI / 2 + (r() - 0.5));
  }
});
const grassTex = canvasTex(128, 128, (g, w, h) => {
  const r = mulberry32(5);
  for (let i = 0; i < 52; i++) {
    const x = 6 + r() * 116, lean = (r() - 0.5) * 34 * (0.4 + r()), top = 4 + r() * r() * 70, wd = 1.1 + r() * 1.6;
    const grd = g.createLinearGradient(0, h, 0, top);
    const v0 = 196 + r() * 30 | 0, v1 = 238 + r() * 17 | 0;
    grd.addColorStop(0, `rgb(${v0},${v0},${v0})`); grd.addColorStop(1, `rgb(${v1},${v1},${v1 - 10})`);
    g.fillStyle = grd;
    g.beginPath(); g.moveTo(x - wd, h); g.quadraticCurveTo(x + lean * 0.2, (h + top) * 0.55, x + lean, top);
    g.quadraticCurveTo(x + lean * 0.2 + wd * 0.5, (h + top) * 0.55, x + wd, h); g.fill();
  }
});
const fernTex = canvasTex(32, 128, (g, w, h) => {
  g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, 4); g.stroke();
  for (let y = 10; y < h - 6; y += 7) {
    const s = 0.35 + 0.65 * Math.sin(Math.PI * (h - y) / h);
    leafShape(g, w / 2, y, 14 * s, 3, -1.25); leafShape(g, w / 2, y, 14 * s, 3, 1.25);
  }
});
const needleTex = canvasTex(128, 128, (g, w) => {
  const r = mulberry32(51);
  g.lineCap = 'round';
  for (let k = 0; k < 7; k++) {   // rameaux d'aiguilles en éventail
    const a = k / 7 * Math.PI * 2 + r() * 0.5, L = 34 + r() * 22, x0 = w / 2, y0 = w / 2;
    const v = 150 + r() * 100 | 0; g.strokeStyle = `rgb(${v},${v},${v})`;
    g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + Math.cos(a) * L, y0 + Math.sin(a) * L); g.stroke();
    g.lineWidth = 1.6;
    for (let t = 6; t < L; t += 3) {
      const px = x0 + Math.cos(a) * t, py = y0 + Math.sin(a) * t, n = 9 * (1 - t / L * 0.5);
      for (const sd of [-1, 1]) { const b = a + sd * 0.9; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(b) * n, py + Math.sin(b) * n); g.stroke(); }
    }
  }
});
const willowTex = canvasTex(32, 256, (g, w, h) => {
  const r = mulberry32(61);
  g.strokeStyle = 'rgb(150,150,140)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(16, 0);
  for (let y = 0; y <= h; y += 16) g.lineTo(16 + Math.sin(y * 0.05) * 2, y); g.stroke();
  for (let y = 4; y < h - 4; y += 3.2) {
    for (const sd of [-1, 1]) {
      if (r() < 0.05) continue;
      const v = 165 + r() * 90 | 0, L = 10 + r() * 8;
      g.fillStyle = `rgb(${v},${v},${v - 8})`;
      leafShape(g, 16 + Math.sin(y * 0.05) * 2, y, L, 3.2, sd * (0.3 + r() * 0.45));   // pointe vers le bas, légèrement écartée
    }
  }
});
const palmTex = canvasTex(64, 256, (g, w, h) => {   // palme : nervure centrale, folioles qui retombent
  const r = mulberry32(91);
  g.strokeStyle = 'rgb(170,165,140)'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(32, 0); g.lineTo(32, h); g.stroke();
  for (let y = 6; y < h - 4; y += 4.5) {
    const L = 30 * (0.35 + 0.65 * Math.sin(Math.PI * (1 - y / h) * 0.9 + 0.2));
    for (const sd of [-1, 1]) { const v = 150 + r() * 90 | 0; g.fillStyle = `rgb(${v},${v},${v - 10})`; leafShape(g, 32, y, L, 2.2, sd * (1.2 + r() * 0.25)); }
  }
});
const bambooTex = canvasTex(128, 128, (g, w) => {   // éventails de feuilles lancéolées, longues et étroites
  const r = mulberry32(83);
  for (let k = 0; k < 5; k++) {
    const cx = 30 + r() * 68, cy = 30 + r() * 50, n = 4 + (r() * 3 | 0), a0 = Math.PI * 0.35 + r() * 0.3;
    for (let i = 0; i < n; i++) {
      const v = 150 + r() * 100 | 0; g.fillStyle = `rgb(${v},${v},${v - 6})`;
      leafShape(g, cx, cy, 34 + r() * 18, 4.2, a0 + (i - n / 2) * 0.32 + (r() - 0.5) * 0.2);
    }
  }
});
const birchTex = canvasTex(64, 256, (g, w, h) => {
  const r = mulberry32(17);
  g.fillStyle = '#ebe7dc'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 60; i++) {
    g.fillStyle = r() < 0.75 ? '#2c2925' : '#8d867a';
    g.fillRect(r() * w, r() * h, 4 + r() * 14, 1.5 + r() * 3);
  }
});
birchTex.wrapS = birchTex.wrapT = THREE.RepeatWrapping;

// Repris tel quel de Lisière (src/05-geometries.js) : arbres, buissons, herbes, fleurs, rochers
// ════════════════════════════════════════════════════════════════════
//  Géométries
// ════════════════════════════════════════════════════════════════════
const col = (hex) => new THREE.Color(hex);
class GB { // constructeur de quads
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
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, true);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  g.applyQuaternion(q); g.translate(a.x, a.y, a.z);
  return colorize(g, c);
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function randUnit() { const z = R(-1, 1), a = R(0, Math.PI * 2), s = Math.sqrt(1 - z * z); return V(s * Math.cos(a), z, s * Math.sin(a)); }

function canopy(gb, clumps, pal, cardSize, density) {
  const cc = V(0, 0, 0); clumps.forEach(k => cc.add(k.c)); cc.divideScalar(clumps.length);
  let minY = Infinity, maxY = -Infinity;
  clumps.forEach(k => { minY = Math.min(minY, k.c.y - k.r); maxY = Math.max(maxY, k.c.y + k.r); });
  const [dk, md, lt] = pal.map(col);
  for (const k of clumps) {
    const n = Math.round(density * k.r * k.r);
    for (let i = 0; i < n; i++) {
      const d = randUnit(); if (d.y < -0.2 && rnd() < 0.6) d.y = -d.y; // plus de cartes au-dessus
      const depth = 0.5 + 0.5 * Math.sqrt(rnd());
      const p = k.c.clone().addScaledVector(d, k.r * depth);
      const nrm = d.clone().multiplyScalar(0.55).add(p.clone().sub(cc).normalize().multiplyScalar(0.45)).add(V(0, 0.25, 0)).normalize();
      const cn = d.clone().add(randUnit().multiplyScalar(0.6)).normalize();
      let rt = V(0, 1, 0).cross(cn); if (rt.lengthSq() < 1e-3) rt = V(1, 0, 0); rt.normalize();
      rt.applyAxisAngle(cn, R(0, Math.PI * 2));
      const up = cn.clone().cross(rt).normalize();
      const s = cardSize * R(0.75, 1.2);
      let t = 0.12 + 0.5 * (nrm.y * 0.5 + 0.5) + 0.3 * (p.y - minY) / (maxY - minY) + R(-0.12, 0.12) - (1 - depth) * 0.5;
      t = clamp(t);
      const c = t < 0.5 ? dk.clone().lerp(md, t * 2) : md.clone().lerp(lt, (t - 0.5) * 2);
      gb.quad(p, rt.multiplyScalar(s), up.multiplyScalar(s), nrm, c);
    }
  }
}

const PAL = {
  acacia: ['#3a5226', '#6a8240', '#a8b462'],
  baobab: ['#3a5a26', '#6a8a3a', '#a8b85a'],
  tropic: ['#0f3018', '#2a6228', '#6aa83a'],
  poplar: ['#2e5a26', '#6a9a3e', '#c8d68a'],
  sage: ['#5a6450', '#8c9478', '#c2c6a8'],
  bamboo: ['#2e4e1e', '#5f8e2e', '#b8d064'],
  gold: ['#5a4214', '#c2902a', '#f6d662'],
  pine: ['#16302a', '#28503e', '#6a9458'],
  willow: ['#3c5a26', '#7f9e44', '#cddc84'],
  heather: ['#3a2442', '#7a4a8c', '#cf96d2'],
  gorse: ['#3c4a1c', '#b8a426', '#f6e05a'],
  lavender: ['#3e3460', '#8468b8', '#c9acec'],
  olive: ['#3a4630', '#7d8c62', '#c2cca4'],
  cypress: ['#14281a', '#27442a', '#557548'],
  parasol: ['#1e3a26', '#3f6a3a', '#8cae62'],
  maquis: ['#22381c', '#46622e', '#8aa250'],
  oak: ['#2a5022', '#5a8a30', '#c8d85e'],
  birch: ['#3e6026', '#86a63e', '#e2e67c'],
  mangrove: ['#1f4a28', '#3f7a3a', '#8ab45a'],
  bush: ['#24461f', '#4a7a2e', '#9cbc4a'],
  red: ['#4a2a16', '#9c5a24', '#e0a24a'],
};
// troncs et branches légers (arbres instanciés par centaines) : courbe douce, écorce peinte, empattement
const BARK = {
  oak: { c0: '#33251a', c1: '#5e4836', lichen: '#7d8a62', ridges: 7, ridgeAmp: 0.08 },
  acacia: { c0: '#3e3024', c1: '#6e5a44', ridges: 5, ridgeAmp: 0.1 },
  poplar: { c0: '#5e574c', c1: '#9a9282', lichen: '#b4b894', ridges: 8, ridgeAmp: 0.05 },
  fir: { c0: '#24180f', c1: '#56402e', ridges: 8, ridgeAmp: 0.07 },
  pine: { c0: '#33231a', c1: '#8a5636', ridges: 6, ridgeAmp: 0.1 },
  parasol: { c0: '#3e2c20', c1: '#a26e4a', ridges: 5, ridgeAmp: 0.13 },
  olive: { c0: '#4e463a', c1: '#9c8e7a', lichen: '#b8b49a', ridges: 4, ridgeAmp: 0.22, twist: 3.2, knob: 0.15 },
  cypress: { c0: '#33251a', c1: '#6a5240', ridges: 6, ridgeAmp: 0.08 },
  willow: { c0: '#382d24', c1: '#6e604e', moss: '#4a5a2a', mossH: 0.25, ridges: 5, ridgeAmp: 0.16, twist: 1.2, knob: 0.13 },
  fern: { c0: '#2a2018', c1: '#5a4634', rings: 11, ringAmp: 0.16, ringCol: '#1e1610', knob: 0.08 },
};
function trunkGeo(pts, r0, r1, look, o = {}) { return barkTube(pts, t => lerp(r0, r1, t), { seg: 7, n: 7, knob: 0.06, flare: 0.7, flareN: 4, flareH: 0.16, ...look, ...o }); }
function limbGeo(a, b, r0, r1, look, bend = 0.25) {   // branche légèrement arquée (vers le haut)
  const m = a.clone().lerp(b, 0.5).add(V(R(-bend, bend), bend, R(-bend, bend)));
  return barkTube([a, m, b], t => lerp(r0, r1, t), { seg: 5, n: 4, knob: 0.04, ...look, flare: 0, lichen: null, moss: null, rings: 0 });
}
const wobble = (a, b, k = 3, w = 0.12) => { const pts = [a]; for (let i = 1; i < k; i++) pts.push(a.clone().lerp(b, i / k).add(V(R(-w, w), 0, R(-w, w)))); pts.push(b); return pts; };
function makeMangrove() {   // palétuvier : tronc court perché sur des racines-échasses arquées, houppier dense et bas
  const gb = new GB(), parts = [], H = R(2.4, 3.4), top = V(R(-.2, .2), H, R(-.2, .2));
  const look = { c0: '#463c30', c1: '#7a6a56', lichen: '#9a9a80', ridges: 4, ridgeAmp: 0.06 };
  parts.push(trunkGeo(wobble(V(0, 0.6, 0), top, 3, 0.15), 0.17, 0.1, look, { flare: 0 }));
  for (let i = 0; i < 10; i++) {   // racines-échasses
    const a = i / 10 * 6.283 + R(-0.2, 0.2), y0 = R(0.55, 1.5), r = R(0.9, 1.8);
    const p0 = V(Math.cos(a) * 0.08, y0, Math.sin(a) * 0.08), mid = V(Math.cos(a) * r * 0.55, y0 + R(0.1, 0.35), Math.sin(a) * r * 0.55), p1 = V(Math.cos(a) * r, -0.45, Math.sin(a) * r);
    parts.push(barkTube([p0, mid, p1], t => lerp(0.065, 0.035, t), { seg: 5, n: 6, ...look, flare: 0, knob: 0.04, lichen: null }));
  }
  const clumps = [{ c: top.clone().add(V(0, 0.7, 0)), r: R(1.4, 1.7) }];
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * 6.283 + R(-0.3, 0.3), d = R(1.0, 1.6), c = V(top.x + Math.cos(a) * d, H + R(0.1, 0.6), top.z + Math.sin(a) * d);
    parts.push(limbGeo(top.clone().add(V(0, -0.3, 0)), c.clone().multiplyScalar(0.85), 0.08, 0.03, look, 0.2));
    clumps.push({ c, r: R(1.0, 1.3) });
    if (rnd() < 0.5) parts.push(barkTube([c.clone().multiplyScalar(0.8), c.clone().multiplyScalar(0.8).setY(-0.4)], () => 0.02, { seg: 4, n: 2, ...look, flare: 0, lichen: null }));   // racine aérienne
  }
  const before = gb.p.length; canopy(gb, clumps, PAL.mangrove, 0.62, 22);
  const cy = H + 0.5; for (let j = before; j < gb.p.length; j += 3) gb.p[j + 1] = cy + (gb.p[j + 1] - cy) * 0.6;   // houppier aplati
  return { trunk: mergeNI(parts), leaves: gb.build(), birch: false, r: 0.3, ao: 2.6 };
}
function makeOak(red, pal) {
  const gb = new GB(), clumps = [], parts = [];
  const H = R(2.8, 3.6), bark = col('#4b3627');
  parts.push(trunkGeo(wobble(V(0, -0.3, 0), V(R(-.2, .2), H, R(-.2, .2)), 3, 0.15), 0.3, 0.15, BARK.oak, { flare: 1.0 }));
  const top = V(R(-.2, .2), H + 1.6, R(-.2, .2));
  clumps.push({ c: top, r: R(1.7, 2.1) });
  const k = 4 + (rnd() * 2 | 0);
  for (let i = 0; i < k; i++) {
    const a = i / k * Math.PI * 2 + R(-.3, .3), d = R(1.3, 1.9);
    const c = V(Math.cos(a) * d, H + R(0.6, 1.6), Math.sin(a) * d);
    clumps.push({ c, r: R(1.1, 1.5) });
    parts.push(limbGeo(V(0, H * R(0.65, 0.85), 0), c.clone().multiplyScalar(0.7), 0.12, 0.04, BARK.oak, 0.3));
  }
  clumps.push({ c: top.clone().add(V(R(-.5, .5), 1.1, R(-.5, .5))), r: R(1.0, 1.3) });
  canopy(gb, clumps, pal || (red ? PAL.red : PAL.oak), 0.95, 17);
  return { trunk: mergeNI(parts), leaves: gb.build(), birch: false, r: 0.35, ao: 2.8 };
}
function makeBirch() {
  const gb = new GB(), clumps = [];
  const H = R(5, 6.5), lean = V(R(-.4, .4), H, R(-.4, .4));
  const t = trunkGeo(wobble(V(0, -0.3, 0), lean, 3, 0.1), 0.16, 0.07, { c0: '#ffffff', c1: '#ffffff' }, { knob: 0.04, flare: 0.5 });
  const uv = t.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) / 3);   // le motif de l'écorce suit la hauteur
  for (let i = 0; i < 6; i++) {
    const y = H * R(0.5, 1.05), a = R(0, Math.PI * 2), d = R(0.3, 0.9);
    clumps.push({ c: V(lean.x * y / H + Math.cos(a) * d, y + 0.5, lean.z * y / H + Math.sin(a) * d), r: R(0.75, 1.05) });
  }
  canopy(gb, clumps, PAL.birch, 0.72, 22);
  return { trunk: t, leaves: gb.build(), birch: true, r: 0.22, ao: 1.8 };
}
function makeBush(pal = PAL.bush, card = 0.6, sc = 1) {
  const gb = new GB(), clumps = [];
  const k = 2 + (rnd() * 2 | 0);
  for (let i = 0; i < k; i++) clumps.push({ c: V(R(-.6, .6) * sc, R(0.45, 0.8) * sc, R(-.6, .6) * sc), r: R(0.7, 1.0) * sc });
  canopy(gb, clumps, pal, card, 22);
  return { trunk: null, leaves: gb.build(), birch: false, r: 0.5, ao: 1.4 };
}
function card(gb, p, cn, nrm, s, c) {
  let rt = V(0, 1, 0).cross(cn); if (rt.lengthSq() < 1e-3) rt = V(1, 0, 0); rt.normalize();
  rt.applyAxisAngle(cn, R(0, Math.PI * 2));
  const up = cn.clone().cross(rt).normalize();
  gb.quad(p, rt.multiplyScalar(s), up.multiplyScalar(s), nrm, c);
}
function palCol(pal, t) { const [a, b, c] = pal.map(col); t = clamp(t); return t < 0.5 ? a.lerp(b, t * 2) : b.lerp(c, (t - 0.5) * 2); }
// sapin : flèche étroite et sombre, étages serrés aux branches tombantes ; version enneigée = dessus des cartes blanchis
// Touffe de bambou : une douzaine de chaumes fins et droits, segmentés par des nœuds, qui s'évasent
// légèrement ; le feuillage en éventails ne garnit que le haut, où les tiges ploient un peu.
// Cactus : colonne cannelée (côtes) avec bras coudés, ou petit cactus-tonneau
function makeCactus(vi) {
  const parts = [], green = col('#557a42'), dark = col('#3c5a32'), tip = col('#7a9a5a');
  const fluted = (h, r, ribs = 10) => {   // cylindre à côtes : les sommets alternent rayon plein / creux
    const g = new THREE.CylinderGeometry(r, r * 1.05, h, ribs * 2, 6), p = g.attributes.position, cols = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), y = p.getY(i), a = Math.atan2(z, x), rib = 0.5 + 0.5 * Math.cos(a * ribs);
      const k = 0.88 + rib * 0.12, top = y > h / 2 - 0.01 ? 0.55 : 1;
      p.setX(i, x * k * top); p.setZ(i, z * k * top);
      const c = dark.clone().lerp(green, rib).lerp(tip, smooth(h * 0.3, h * 0.5, y) * 0.4);
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3)); g.computeVertexNormals(); return g;
  };
  const cap = (r, y, x = 0, z = 0) => colorize(new THREE.SphereGeometry(r, 12, 6, 0, 6.29, 0, Math.PI / 2).translate(x, y, z), tip);
  if (vi % 3 === 2) {   // tonneau
    const r = R(0.35, 0.5), g = fluted(r * 1.3, r, 14); g.translate(0, r * 0.6, 0); g.scale(1, 1, 1);
    parts.push(g, cap(r * 0.62, r * 1.25));
    return { trunk: mergeGeometries(parts.map(q => q.index ? q.toNonIndexed() : q)), leaves: null, r: r, ao: 1, trunkMat: M.cactus };
  }
  const H = R(2.4, 4.2), r = R(0.18, 0.26);
  const main = fluted(H, r); main.translate(0, H / 2 - 0.2, 0); parts.push(main, cap(r, H - 0.2));
  const arms = vi % 3 === 0 ? 2 : 1 + (rnd() * 2 | 0);
  for (let k = 0; k < arms; k++) {
    const a = k * Math.PI + R(-0.5, 0.5), y0 = H * R(0.35, 0.6), reach = R(0.45, 0.7), up = R(0.7, 1.4), ar = r * 0.72;
    const out = V(Math.cos(a), 0, Math.sin(a));
    const elbow = fluted(reach, ar, 8); elbow.rotateZ(Math.PI / 2); elbow.rotateY(-a); elbow.translate(out.x * (r + reach / 2), y0, out.z * (r + reach / 2));
    const fore = fluted(up, ar, 8); fore.translate(out.x * (r + reach), y0 + up / 2, out.z * (r + reach));
    parts.push(elbow, fore, cap(ar, y0 + up, out.x * (r + reach), out.z * (r + reach)));
  }
  return { trunk: mergeGeometries(parts.map(q => q.index ? q.toNonIndexed() : q)), leaves: null, r: r + 0.15, ao: 1.4, trunkMat: M.cactus };
}
// arbre mort : branches nues, grises, tordues
// ── Tronc organique : tube lissé le long d'une courbe, section irrégulière (côtes, sillons, contreforts),
// couleurs d'écorce (sillons sombres, crêtes claires, lichen, mousse au pied). Renvoie une géométrie non indexée.
function barkTube(pts, rad, o = {}) {
  const { seg = 9, n = 14, c0 = '#6a5a48', c1 = '#8a7a66', ridges = 0, ridgeAmp = 0.1, twist = 0, knob = 0.06,
    flare = 0, flareN = 5, flareH = 0.15, rings = 0, ringAmp = 0, ringCol = null, lichen = null, moss = null, mossH = 0.12,
    capCol = null, tPow = 1, seed = R(0, 100) } = o;
  const curve = new THREE.CatmullRomCurve3(pts), len = curve.getLength();
  const A = col(c0), Bc = col(c1), Lc = lichen && col(lichen), Mc = moss && col(moss), Rc = ringCol && col(ringCol), Cc = col(capCol || c1);
  const pos = [], cl = [], uv = [], idx = [];
  // repère transporté le long de la courbe (pas de vrille parasite)
  let nrm = null, prevT = null;
  const T = [], N = [], Bn = [], P = [], ts = [];
  for (let i = 0; i <= n; i++) {
    const t = Math.pow(i / n, tPow); ts.push(t);
    const p = curve.getPointAt(t), tg = curve.getTangentAt(t).normalize();
    if (!nrm) { nrm = Math.abs(tg.y) < 0.9 ? V(0, 1, 0).cross(tg).normalize() : V(1, 0, 0).cross(tg).normalize(); }
    else { const ax = prevT.clone().cross(tg); if (ax.lengthSq() > 1e-10) nrm.applyAxisAngle(ax.normalize(), Math.acos(clamp(prevT.dot(tg), -1, 1))); }
    prevT = tg; T.push(tg); N.push(nrm.clone()); Bn.push(tg.clone().cross(nrm).normalize()); P.push(p);
  }
  for (let i = 0; i <= n; i++) {
    const t = ts[i], r0 = rad(t), h = t * len;
    for (let j = 0; j <= seg; j++) {
      const th = j / seg * Math.PI * 2 + twist * t;
      const rid = ridges ? Math.pow(Math.abs(Math.cos(th * ridges / 2)), 0.6) : 0.5;            // côtes arrondies, sillons étroits
      const kn = noise(Math.cos(th) * 1.7 + seed, h * 1.3 + Math.sin(th) * 1.7) * knob;
      const fl = flare ? flare * Math.pow(clamp(1 - t / flareH), 2.2) * Math.pow(0.5 + 0.5 * Math.cos(th * flareN + seed), 3) : 0;
      const rg = rings ? Math.pow((t * rings) % 1, 3) * ringAmp : 0;                             // anneaux en dents de scie (cicatrices des palmes)
      const r = r0 * (1 + (rid - 0.5) * ridgeAmp * 2 + kn + rg) + r0 * fl;
      const dx = Math.cos(th), dy = Math.sin(th), d = N[i].clone().multiplyScalar(dx).addScaledVector(Bn[i], dy);
      const p = P[i].clone().addScaledVector(d, r);
      pos.push(p.x, p.y, p.z); uv.push(j / seg, h);
      const fine = noise(th * 2.3 + seed * 3, h * 4.1) * 0.5 + 0.5;
      let c = A.clone().lerp(Bc, clamp(rid * 0.75 + fine * 0.45 - 0.1));
      if (Rc && rings && (t * rings) % 1 > 0.82) c.lerp(Rc, 0.7);
      if (Lc) { const l = noise(th * 1.1 + seed, h * 0.9 - seed); if (l > 0.25) c.lerp(Lc, clamp((l - 0.25) * 2.5) * 0.8); }
      if (Mc && h < mossH * len + 0.5) { const up = 0.5 + 0.5 * d.y + noise(th * 3, h * 5) * 0.4; c.lerp(Mc, clamp((1 - h / (mossH * len + 0.5)) * up * 1.4)); }
      cl.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  // bout : bouchon (bois clair pour une branche cassée)
  if (capCol) {
    const ci = pos.length / 3, pe = P[n]; pos.push(pe.x + T[n].x * 0.02, pe.y + T[n].y * 0.02, pe.z + T[n].z * 0.02); cl.push(Cc.r, Cc.g, Cc.b); uv.push(0.5, len);
    const e0 = n * (seg + 1);
    for (let j = 0; j <= seg; j++) { const k = e0 + j; pos.push(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]); cl.push(Cc.r * 0.85, Cc.g * 0.85, Cc.b * 0.85); uv.push(j / seg, len); }
    for (let j = 0; j < seg; j++) idx.push(ci, ci + 1 + j, ci + 2 + j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g.toNonIndexed();
}
const mergeNI = parts => mergeGeometries(parts.map(q => q.index ? q.toNonIndexed() : q));
// courbe qui s'élève en se penchant : utile pour branches et troncs
function bentPath(a, dir, L, k = 4, wob = 0.15, up = 0.15) {
  const pts = [a.clone()]; let p = a.clone(), d = dir.clone().normalize();
  for (let i = 1; i <= k; i++) { d.add(randUnit().multiplyScalar(wob)).add(V(0, up, 0)).normalize(); p = p.clone().addScaledVector(d, L / k); pts.push(p); }
  return pts;
}

function makeMound() {   // termitière cathédrale : flèches cannelées soudées, terre rouge en strates, bourrelets et trous d'aération
  const parts = [], seed = R(0, 50);
  const spire = (x, z, H, r, lean, sd) => {
    const top = V(x + lean.x * H, H, z + lean.z * H), pts = [V(x, -0.1, z), V(x + lean.x * H * 0.3, H * 0.4, z + lean.z * H * 0.3), V(x + lean.x * H * 0.75, H * 0.8, z + lean.z * H * 0.75), top];
    parts.push(barkTube(pts, t => r * (1 - Math.pow(t, 1.6) * 0.86) * (t > 0.92 ? 0.55 + 0.45 * Math.cos((t - 0.92) / 0.08 * Math.PI / 2) : 1),
      { seg: 11, n: 16, c0: '#8a4a2c', c1: '#c4784a', ridges: 7 + (sd | 0) % 3, ridgeAmp: 0.16, knob: 0.22, rings: 9, ringAmp: 0.05, ringCol: '#a85e38', twist: R(-0.6, 0.6), seed: seed + sd }));
  };
  spire(0, 0, 1.25, 0.5, V(R(-.05, .05), 0, R(-.05, .05)), 1);
  const k = 2 + (rnd() * 3 | 0);
  for (let i = 0; i < k; i++) { const a = i / k * 6.28 + R(-.4, .4), d = R(0.25, 0.4); spire(Math.cos(a) * d, Math.sin(a) * d, R(0.55, 0.95), R(0.2, 0.3), V(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12), i + 2); }
  // socle évasé, plus sombre (terre remaniée)
  parts.push(barkTube([V(0, -0.15, 0), V(0, 0.12, 0), V(0, 0.28, 0)], t => 0.78 - t * 0.3, { seg: 14, n: 4, c0: '#6e3c24', c1: '#9a5a36', knob: 0.18, seed }));
  return mergeNI(parts);
}
function makeDeadTree() {   // bois mort argenté, fibres torsadées, fentes sombres, moignons cassés
  const parts = [], seed = R(0, 50);
  const grow = (a, dir, len, r, depth) => {
    const pts = bentPath(a, dir, len, 4, 0.22, 0.06), broken = depth > 0 && rnd() < 0.18;
    const L2 = broken ? 0.55 : 1, pp = broken ? pts.slice(0, 3) : pts;
    parts.push(barkTube(pp, t => r * (1 - t * (broken ? 0.25 : 0.55)), { seg: depth >= 2 ? 8 : 5, n: depth >= 2 ? 8 : 4, c0: '#5e564c', c1: '#b0a898', ridges: 6, ridgeAmp: 0.12, twist: R(1.5, 3), knob: 0.08, capCol: broken || depth <= 0 ? '#c8b89a' : null, seed: seed + depth }));
    if (depth <= 0 || broken) return;
    const b = pp[pp.length - 1], nb = 2 + (rnd() < 0.4 ? 1 : 0);
    for (let k = 0; k < nb; k++) {
      const nd = dir.clone().add(randUnit().multiplyScalar(0.9)).add(V(0, 0.2, 0)).normalize();
      grow(b, nd, len * R(0.5, 0.72) * L2, r * 0.6, depth - 1);
    }
    if (depth >= 2 && rnd() < 0.7) {   // moignon de branche tombée
      const m = pts[2], sd = randUnit(); sd.y = Math.abs(sd.y) * 0.3; sd.normalize();
      parts.push(barkTube([m, m.clone().addScaledVector(sd, r * 2.2)], t => r * 0.5 * (1 - t * 0.3), { seg: 5, n: 2, c0: '#5e564c', c1: '#a8a090', capCol: '#c8b89a', seed }));
    }
  };
  const H = R(1.7, 2.5), r0 = R(0.15, 0.21);
  // pied évasé en racines
  parts.push(barkTube([V(0, -0.35, 0), V(0, 0.1, 0), V(0, 0.4, 0)], t => r0 * (1.15 - t * 0.15), { seg: 10, n: 6, c0: '#5e564c', c1: '#aaa294', flare: 1.6, flareN: 4, flareH: 0.7, ridges: 6, ridgeAmp: 0.1, twist: 1, seed }));
  grow(V(0, 0.35, 0), V(R(-.25, .25), 1, R(-.25, .25)), H, r0, 3);
  return { trunk: mergeNI(parts), leaves: null, r: 0.25, ao: 1.2 };
}
// palmier d'oasis : stipe arqué à anneaux en écailles, pied renflé, gaines de palmes sèches et régimes de dattes
function makePalm() {
  const gb = new GB(), parts = [], H = R(4.5, 6.5), bend = V(R(-1, 1), 0, R(-1, 1)).normalize().multiplyScalar(R(0.8, 1.6));
  const pts = []; for (let i = 0; i <= 5; i++) { const f = i / 5; pts.push(V(bend.x * f * f, -0.25 + (H + 0.25) * f, bend.z * f * f)); }
  parts.push(barkTube(pts, t => 0.18 + 0.1 * Math.pow(1 - t, 6) - 0.03 * t + 0.03 * smooth(0.85, 1, t), { seg: 10, n: 40, c0: '#6a553f', c1: '#9c8466', rings: 26, ringAmp: 0.16, ringCol: '#4e3e2e', knob: 0.03, seed: R(0, 50) }));
  const top = pts[5], dk = col('#3f6a2a'), lt = col('#8cb04a'), boot = col('#8a6e48');
  // gaines sèches pendantes sous la couronne
  for (let k = 0; k < 9; k++) {
    const a = k / 9 * 6.28 + R(-.2, .2), out = V(Math.cos(a), 0, Math.sin(a)), s0 = top.clone().add(V(0, -0.35 - (k % 3) * 0.12, 0)).addScaledVector(out, 0.14);
    parts.push(barkTube([s0, s0.clone().addScaledVector(out, 0.28).add(V(0, -0.05, 0)), s0.clone().addScaledVector(out, 0.42).add(V(0, -0.35, 0))], t => 0.06 * (1 - t * 0.7), { seg: 4, n: 3, c0: '#6e5636', c1: '#a88a5a', seed: k }));
  }
  // régimes de dattes
  for (let k = 0; k < 3; k++) {
    const a = k * 2.1 + R(-.3, .3), out = V(Math.cos(a), 0, Math.sin(a)), c = top.clone().add(V(0, -0.45, 0)).addScaledVector(out, 0.32);
    for (let j = 0; j < 7; j++) { const b = new THREE.IcosahedronGeometry(0.06, 0); b.translate(c.x + R(-.09, .09), c.y - j * 0.04 + R(-.03, .03), c.z + R(-.09, .09)); parts.push(colorize(b, col(['#c2782e', '#a0522a', '#d89a3a'][j % 3]))); }
  }
  for (let k = 0; k < 13; k++) {
    const a = k / 13 * 6.28 + R(-.2, .2), out = V(Math.cos(a), 0, Math.sin(a)), L = R(2.2, 3), lift = R(0.4, 0.9) * (k % 4 === 0 ? 0.3 : 1), p2 = [];
    for (let j = 0; j <= 8; j++) { const t = j / 8; p2.push(top.clone().addScaledVector(out, L * t).add(V(0, lift * Math.sin(t * 2.2) - t * t * (k % 4 === 0 ? 2.2 : 1.6), 0))); }
    ribbon(gb, p2, R(0.7, 0.9), dk.clone().lerp(lt, 0.3), lt.clone());
    // rachis : nervure visible à la base de la palme
    parts.push(barkTube(p2.slice(0, 4), t => 0.045 * (1 - t * 0.7), { seg: 4, n: 4, c0: '#7a8a46', c1: '#a8b46a', seed: k }));
  }
  return { trunk: mergeNI(parts), leaves: gb.build(), r: 0.3, ao: 2.4, leafMat: M.palm, leafDepth: DM.palm };
}
// Acacia : tronc fin qui se divise en fourche, couronne large et plate comme un parasol
function makeAcacia() {
  const gb = new GB(), parts = [], bark = col('#5a4632'), H = R(2.6, 3.6);
  const fork = V(R(-.3, .3), H * 0.55, R(-.3, .3));
  parts.push(trunkGeo(wobble(V(0, -0.3, 0), fork, 3, 0.18), 0.22, 0.15, BARK.acacia, { twist: 1.5 }));
  const tops = [];
  for (let k = 0; k < 3; k++) {
    const a = k * 2.1 + R(-.4, .4), end = V(Math.cos(a) * R(1.4, 2.2), H + R(0, 0.5), Math.sin(a) * R(1.4, 2.2));
    parts.push(limbGeo(fork, end, 0.13, 0.05, BARK.acacia, 0.35)); tops.push(end);
  }
  const clumps = tops.map(t => ({ c: t.clone().add(V(0, 0.3, 0)), r: R(1.5, 2.0) }));
  clumps.push({ c: V(0, H + 0.5, 0), r: 1.8 });
  const before = gb.p.length; canopy(gb, clumps, PAL.acacia, 0.5, 22);
  const cy = H + 0.45; for (let j = before; j < gb.p.length; j += 3) gb.p[j + 1] = cy + (gb.p[j + 1] - cy) * 0.18;   // aplatie
  return { trunk: mergeNI(parts), leaves: gb.build(), r: 0.3, ao: 3.4 };
}
// Baobab : tronc-bouteille cannelé, écorce lisse gris rosé, couronne de branches trapues qui se ramifient comme des racines
function makeBaobab() {
  const gb = new GB(), parts = [], H = R(4.2, 5.4), R0 = R(0.95, 1.25), seed = R(0, 50), lean = V(R(-.15, .15), 0, R(-.15, .15));
  const prof = t => R0 * (0.95 + 0.1 * Math.sin(Math.PI * Math.min(1, t * 1.3)) - 0.28 * smooth(0.55, 1, t)) * (1 + 0.22 * Math.pow(1 - t, 8));   // fût massif, à peine resserré en haut
  const pts = [V(0, -0.45, 0), V(lean.x * 0.3, H * 0.35, lean.z * 0.3), V(lean.x * 0.7, H * 0.75, lean.z * 0.7), V(lean.x, H, lean.z)];
  const bark = { c0: '#7a6656', c1: '#ad9580', ridges: 11, ridgeAmp: 0.07, knob: 0.09, lichen: '#c0b296', seed };
  parts.push(barkTube(pts, prof, { ...bark, seg: 18, n: 14, flare: 0.25, flareN: 6, flareH: 0.12, twist: 0.25, capCol: '#8a7462' }));
  const top = pts[3], rTop = prof(1), clumps = [];
  const branch = (a, d, L, r, depth) => {
    const p = bentPath(a, d, L, 3, 0.25, 0.28);
    parts.push(barkTube(p, t => r * (1 - t * 0.45), { ...bark, seg: depth ? 8 : 5, n: depth ? 6 : 3, ridges: 5, capCol: depth ? null : '#a89484' }));
    const e = p[p.length - 1];
    if (!depth) { if (rnd() < 0.75) clumps.push({ c: e.clone().add(V(0, 0.15, 0)), r: R(0.45, 0.7) }); return; }
    for (let k = 0; k < 2 + (rnd() < 0.5 ? 1 : 0); k++) branch(e, d.clone().add(randUnit().multiplyScalar(0.7)).add(V(0, 0.4, 0)), L * R(0.5, 0.7), r * 0.5, depth - 1);
  };
  const nb = 5 + (rnd() * 3 | 0);
  for (let k = 0; k < nb; k++) {
    const a = k / nb * 6.28 + R(-.3, .3), out = V(Math.cos(a), 0, Math.sin(a));
    branch(top.clone().addScaledVector(out, rTop * 0.5).add(V(0, -0.25, 0)), out.clone().add(V(0, R(0.35, 0.8), 0)), R(1.5, 2.3), rTop * R(0.34, 0.44), 1);
  }
  canopy(gb, clumps, PAL.baobab, 0.42, 20);
  return { trunk: mergeNI(parts), leaves: gb.build(), r: R0 + 0.2, ao: 3.2 };
}
// Géant tropical : fût élancé à contreforts en lames, écorce claire tachée de lichens, mousse au pied, lianes
function makeJungleTree() {
  const gb = new GB(), parts = [], liana = col('#3e5a2a'), H = R(9, 13), seed = R(0, 50);
  const lean = V(R(-.3, .3), 0, R(-.3, .3));
  const pts = [V(0, -0.35, 0), V(lean.x * 0.2, H * 0.3, lean.z * 0.2), V(lean.x * 0.6, H * 0.65, lean.z * 0.6), V(lean.x, H, lean.z)];
  const bark = { c0: '#5a4632', c1: '#9c8264', lichen: '#b4b08c', seed };
  parts.push(barkTube(pts, t => 0.62 - 0.28 * t, { ...bark, seg: 20, n: 26, tPow: 1.7, flare: 2.4, flareN: 5, flareH: 0.16, ridges: 14, ridgeAmp: 0.03, knob: 0.05, moss: '#4a6a2a', mossH: 0.1 }));
  const top = pts[3], clumps = [{ c: top.clone().add(V(0, 1.6, 0)), r: R(2.4, 2.9) }], ends = [];
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * 6.28 + R(-.3, .3), out = V(Math.cos(a), 0, Math.sin(a)), s0 = V(lean.x * 0.85, H * R(0.8, 0.9), lean.z * 0.85);
    const p = bentPath(s0, out.clone().add(V(0, 0.55, 0)), R(2.8, 3.8), 4, 0.12, 0.12);
    parts.push(barkTube(p, t => 0.2 * (1 - t * 0.6), { ...bark, seg: 7, n: 6 }));
    const e = p[p.length - 1]; clumps.push({ c: e.clone().add(V(0, 0.5, 0)), r: R(1.8, 2.3) }); ends.push(e);
  }
  for (const e of ends) for (let k = 0; k < 2; k++) {   // lianes : tombent en légère courbe jusqu'au sol
    const s0 = e.clone().add(V(R(-.6, .6), 0, R(-.6, .6))), g0 = V(s0.x * R(0.6, 1.1), -0.2, s0.z * R(0.6, 1.1)), lp = [];
    for (let j = 0; j <= 5; j++) { const t = j / 5; lp.push(s0.clone().lerp(g0, t).add(V(Math.sin(t * Math.PI) * R(0.2, 0.5), 0, 0))); }
    parts.push(barkTube(lp, () => 0.032, { seg: 4, n: 8, c0: '#2e4a22', c1: '#4e6a32', knob: 0.3 }));
  }
  canopy(gb, clumps, PAL.tropic, 1.25, 13);
  return { trunk: mergeNI(parts), leaves: gb.build(), r: 0.8, ao: 4 };
}
// Fougère arborescente : stipe fibreux et une couronne de grandes frondes arquées
function makeTreeFern() {
  const gb = new GB(), H = R(2.4, 4.2), c = col('#ffffff');
  const tip = V(R(-.3, .3), H, R(-.3, .3)), trunk = trunkGeo(wobble(V(0, -0.3, 0), tip, 3, 0.1), 0.2, 0.13, BARK.fern, { n: 10, flare: 0.9, flareN: 6, flareH: 0.2 });
  const top = tip.clone(), k = 12;
  for (let i = 0; i < k; i++) {
    const a = i / k * 6.28 + R(-.2, .2), L = R(1.4, 2.0), out = V(Math.cos(a), 0, Math.sin(a)), side = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(0.32);
    const mid = top.clone().addScaledVector(out, L * 0.5).add(V(0, R(0.1, 0.35), 0)), dir = out.clone().multiplyScalar(L * 0.5).add(V(0, -0.15, 0));
    gb.quad(mid, side, dir, V(Math.cos(a) * 0.4, 0.9, Math.sin(a) * 0.4).normalize(), [c.clone().multiplyScalar(0.6), c.clone().multiplyScalar(0.6), c, c]);
  }
  return { trunk, leaves: gb.build(), r: 0.25, ao: 1.8, leafMat: M.fernTree, leafDepth: DM.fern };
}
// Peuplier des berges : colonne étroite et haute, feuillage clair qui frémit
function makePoplar() {
  const gb = new GB(), H = R(8, 11);
  const trunk = trunkGeo(wobble(V(0, -0.3, 0), V(0, H * 0.85, 0), 3, 0.06), 0.24, 0.07, BARK.poplar, { n: 8 });
  const clumps = [];
  for (let y = 1.6; y < H; y += 0.7) { const f = y / H; clumps.push({ c: V(R(-.1, .1), y, R(-.1, .1)), r: 0.95 * Math.sin(Math.PI * Math.pow(f, 0.7)) + 0.25 }); }
  canopy(gb, clumps, PAL.poplar, 0.6, 26);
  return { trunk, leaves: gb.build(), r: 0.25, ao: 1.6 };
}
function makeBamboo() {
  const gb = new GB(), parts = [];
  const n = 5 + (rnd() * 6 | 0), green = col('#6f9a34'), yel = col('#a8b44a'), node = col('#4e6a24');
  for (let k = 0; k < n; k++) {
    const a = R(0, 6.28), d = Math.sqrt(rnd()) * 0.75, H = R(6.5, 10.5), r0 = R(0.05, 0.085);
    const base = V(Math.cos(a) * d, -0.2, Math.sin(a) * d), lean = V(Math.cos(a), 0, Math.sin(a)).multiplyScalar(R(0.04, 0.12) + d * 0.08);
    const segs = Math.round(H / R(0.55, 0.75)), tone = green.clone().lerp(yel, R(0, 0.6));
    let prev = base.clone();
    for (let i = 1; i <= segs; i++) {
      const f = i / segs, p = base.clone().add(V(lean.x * H * f * f * 1.3, H * f, lean.z * H * f * f * 1.3));
      const r = r0 * (1 - f * 0.55);
      parts.push(cylBetween(prev, p, r * 1.02, r, tone.clone().multiplyScalar(R(0.9, 1.05)), 5));
      if (i < segs) parts.push(cylBetween(p.clone().add(V(0, -0.025, 0)), p.clone().add(V(0, 0.025, 0)), r * 1.25, r * 1.25, node, 5));   // nœud
      if (f > 0.55) {   // un éventail de feuilles à chaque nœud du haut
        const m = 2 + (rnd() * 2 | 0);
        for (let j = 0; j < m; j++) {
          const b = R(0, 6.28), out = V(Math.cos(b), 0, Math.sin(b)), L = R(0.5, 0.9) * (1.2 - f * 0.4);
          const c = p.clone().addScaledVector(out, L * 0.6).add(V(0, -L * 0.15, 0));
          const nrm = out.clone().multiplyScalar(0.55).add(V(0, 0.8, 0)).normalize();
          const cn = out.clone().multiplyScalar(0.6).add(V(R(-.3, .3), 0.8, R(-.3, .3))).normalize();
          card(gb, c, cn, nrm, L, palCol(PAL.bamboo, 0.25 + 0.55 * f + R(-0.15, 0.15)));
        }
      }
      prev = p;
    }
  }
  return { trunk: mergeGeometries(parts), leaves: gb.build(), birch: false, r: 0.95, ao: 2.6, culm: true };
}
function makeFir(snowy, larch = false) {   // larch : mélèze, aiguilles claires et houppier plus aéré
  const gb = new GB(), H = R(6.5, 9.5);
  const trunk = trunkGeo([V(0, -0.3, 0), V(0, H * 0.5, 0), V(0, H + 0.5, 0)], 0.25, 0.04, BARK.fir, { n: 8, flare: 0.9, flareN: 5 });
  const tiers = 11 + (rnd() * 4 | 0), dk = col(larch ? '#3e5222' : '#10241c'), md = col(larch ? '#6e8a30' : '#1e3e2e'), lt = col(larch ? '#b8c45a' : '#4a7050'), snow = col('#eef2f6');
  for (let k = 0; k < tiers; k++) {
    const f = k / (tiers - 1), y = 0.9 + f * (H - 0.6), rad = 1.55 * Math.pow(1 - f, 0.95) * R(0.9, 1.08) + 0.12;
    const n = Math.round((7 + rad * 12) * (larch ? 0.55 : 1));
    for (let i = 0; i < n; i++) {
      const a = R(0, 6.28), rr = rad * Math.sqrt(R(0.15, 1));
      const p = V(Math.cos(a) * rr, y + R(-0.15, 0.1) - rr * 0.38, Math.sin(a) * rr);
      const nrm = V(Math.cos(a) * 0.6, 0.8, Math.sin(a) * 0.6).normalize();
      const cn = V(Math.cos(a) * 0.45 + R(-.25, .25), 1, Math.sin(a) * 0.45 + R(-.25, .25)).normalize();
      const t = 0.12 + 0.45 * (rr / rad) + 0.2 * f + R(-0.1, 0.1);
      let c = t < 0.5 ? dk.clone().lerp(md, t * 2) : md.clone().lerp(lt, (t - 0.5) * 2);
      if (snowy && rr / rad > 0.45 && nrm.y > 0.6 && rnd() < 0.45) c = c.lerp(snow, R(0.35, 0.65));
      card(gb, p, cn, nrm, 0.55 * R(0.8, 1.2), c);
    }
  }
  return { trunk, leaves: gb.build(), birch: false, r: 0.3, ao: 2.2, needles: true };
}
function makePine() {
  const gb = new GB(), H = R(5.5, 7.8);
  const trunk = trunkGeo(wobble(V(0, -0.3, 0), V(R(-.15, .15), H + 0.6, R(-.15, .15)), 3, 0.1), 0.26, 0.05, BARK.pine, { n: 8 });
  const tiers = 7 + (rnd() * 3 | 0);
  for (let k = 0; k < tiers; k++) {
    const f = k / (tiers - 1), y = 1.3 + f * (H - 0.9), rad = 2.1 * Math.pow(1 - f, 1.1) * R(0.85, 1.1) + 0.3;
    const n = Math.round(8 + rad * 13);
    for (let i = 0; i < n; i++) {
      const a = R(0, 6.28), rr = rad * Math.sqrt(R(0.12, 1));
      const p = V(Math.cos(a) * rr, y + R(-0.2, 0.15) - rr * 0.28, Math.sin(a) * rr);
      const nrm = V(Math.cos(a) * 0.65, 0.75, Math.sin(a) * 0.65).normalize();
      const cn = V(Math.cos(a) * 0.55 + R(-.3, .3), 1, Math.sin(a) * 0.55 + R(-.3, .3)).normalize();
      card(gb, p, cn, nrm, 0.62 * R(0.8, 1.2), palCol(PAL.pine, 0.15 + 0.4 * (rr / rad) + 0.3 * f + R(-0.12, 0.12)));
    }
  }
  return { trunk, leaves: gb.build(), birch: false, r: 0.3, ao: 2.4, needles: true };
}
function makeParasol() {   // pin parasol : long fût incliné, couronne large et plate
  const gb = new GB(), parts = [], bark = col('#6a4a34');
  const lean = V(R(-1.2, 1.2), 0, R(-1.2, 1.2)), H = R(5.2, 6.4), top = V(lean.x, H, lean.z);
  const mid = V(lean.x * 0.35 + R(-.3, .3), H * 0.55, lean.z * 0.35 + R(-.3, .3));
  parts.push(trunkGeo([V(0, -0.3, 0), V(lean.x * 0.12, H * 0.25, lean.z * 0.12), mid, top], 0.3, 0.14, BARK.parasol, { n: 9 }));
  const k = 9 + (rnd() * 3 | 0);
  for (let i = 0; i < k; i++) {
    const a = i / k * 6.28 + R(-.25, .25), d = R(1.6, 3.0), c = V(top.x + Math.cos(a) * d, H + R(0.2, 0.6), top.z + Math.sin(a) * d);
    parts.push(limbGeo(top.clone().add(V(0, -0.4, 0)), c.clone().add(V(0, -0.3, 0)), 0.1, 0.04, BARK.parasol, 0.3));
    // touffes aplaties : on écrase les cartes verticalement
    const before = gb.p.length; canopy(gb, [{ c, r: R(1.0, 1.35) }], PAL.parasol, 0.62, 20);
    for (let j = before; j < gb.p.length; j += 3) gb.p[j + 1] = c.y + (gb.p[j + 1] - c.y) * 0.28;
  }
  const before = gb.p.length; canopy(gb, [{ c: V(top.x, H + 0.6, top.z), r: 1.9 }], PAL.parasol, 0.62, 18);
  for (let j = before; j < gb.p.length; j += 3) gb.p[j + 1] = H + 0.6 + (gb.p[j + 1] - H - 0.6) * 0.28;
  return { trunk: mergeNI(parts), leaves: gb.build(), birch: false, r: 0.3, ao: 3.2, needles: true };
}
function makeOlive() {   // olivier : tronc tors et creusé, plusieurs branches, feuillage gris-vert léger
  const gb = new GB(), parts = [], bark = col('#7a6a58');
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
  return { trunk: mergeNI(parts), leaves: gb.build(), birch: false, r: 0.4, ao: 2.6 };
}
function makeCypress() {   // cyprès : colonne sombre et effilée
  const gb = new GB(), H = R(6, 8.5), clumps = [];
  const trunk = trunkGeo([V(0, -0.3, 0), V(R(-.05, .05), 0.6, 0), V(0, 1.6, 0)], 0.2, 0.1, BARK.cypress, { n: 4 });
  for (let y = 0.9; y < H; y += 0.55) { const f = y / H, r = 0.75 * Math.sin(Math.PI * Math.pow(f, 0.8)) * (1 - f * 0.35) + 0.18; clumps.push({ c: V(R(-.05, .05), y, R(-.05, .05)), r }); }
  canopy(gb, clumps, PAL.cypress, 0.42, 30);
  return { trunk, leaves: gb.build(), birch: false, r: 0.25, ao: 1.6 };
}
// Saule pleureur : tronc court et noueux, grosses charpentières, puis des centaines de rameaux souples
// qui montent en arche au-dessus de la couronne et retombent en rideau presque jusqu'au sol.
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
      const nn = nrm.clone().multiplyScalar(0.6).add(V(dir.z, 0.5, -dir.x).multiplyScalar(0.0)).add(V(0, 0.45, 0)).normalize();
      gb.n.push(nn.x, nn.y, nn.z); gb.uv.push(sg < 0 ? 0 : 1, 1 - f); gb.c.push(c.r, c.g, c.b);
    }
  }
  for (let k = 0; k < n - 1; k++) { const a = b + k * 2; gb.i.push(a, a + 1, a + 3, a, a + 3, a + 2); }
}
function makeWillow() {
  const gb = new GB(), parts = [], bark = col('#5a4a3a');
  const H = R(1.7, 2.3), top = V(R(-.3, .3), H, R(-.3, .3));
  parts.push(trunkGeo([V(0, -0.4, 0), V(top.x * 0.5 + R(-.1, .1), H * 0.5, top.z * 0.5 + R(-.1, .1)), top], 0.56, 0.36, BARK.willow, { seg: 10, flare: 1.0, flareN: 5, capCol: '#4a3c2e' }));
  const crownY = H + R(1.6, 2.1), anchors = [];
  const nl = 3 + (rnd() * 2 | 0);
  for (let i = 0; i < nl; i++) {             // charpentières qui montent en éventail
    const a = i / nl * 6.28 + R(-.35, .35), rr = R(0.9, 1.5);
    const mid = top.clone().add(V(Math.cos(a) * rr * 0.45, R(0.7, 1.0), Math.sin(a) * rr * 0.45));
    const end = top.clone().add(V(Math.cos(a) * rr, crownY - H - R(0.35, 0.6), Math.sin(a) * rr));
    parts.push(barkTube([top.clone().add(V(0, -0.2, 0)), mid, end], t => lerp(0.26, 0.07, t), { seg: 6, n: 5, knob: 0.06, ...BARK.willow, moss: null }));
    anchors.push(end, mid.clone().lerp(end, 0.5));
  }
  const dark = col('#4f6e2a'), light = col('#c3d27a'), mid = col('#86a444');
  const N = 300;
  for (let s = 0; s < N; s++) {
    const fromTop = s < 70;   // une partie part du cœur de la couronne pour la couvrir
    const an = fromTop ? top.clone().add(V(R(-.5, .5), crownY - H - 0.2, R(-.5, .5))) : anchors[rnd() * anchors.length | 0].clone().add(V(R(-.35, .35), R(-.15, .2), R(-.35, .35)));
    const a = Math.atan2(an.z - top.z, an.x - top.x) + R(-0.9, 0.9);
    const out = V(Math.cos(a), 0, Math.sin(a)), tan = V(-out.z, 0, out.x);
    const r0 = Math.hypot(an.x - top.x, an.z - top.z), R1 = R(2.3, 3.3), rise = R(0.5, 0.95), curl = R(-0.3, 0.3);
    const groundY = R(0.25, 0.9) + (rnd() < 0.25 ? R(0.6, 1.4) : 0);   // certains rideaux s'arrêtent plus haut
    const pts = [];
    for (let k = 0; k <= 5; k++) {           // arche au-dessus de la couronne
      const t = k / 5, rad = r0 + (R1 - r0) * Math.sin(t * Math.PI / 2);
      pts.push(V(top.x + out.x * rad + tan.x * curl * t, an.y + rise * Math.sin(t * Math.PI) - t * 0.5, top.z + out.z * rad + tan.z * curl * t));
    }
    const last = pts[pts.length - 1], drop = last.y - groundY;
    for (let k = 1; k <= 7; k++) {           // chute verticale, un peu évasée
      const t = k / 7;
      pts.push(V(last.x + out.x * 0.25 * t + tan.x * curl * 0.3 * t, last.y - drop * t, last.z + out.z * 0.25 * t + tan.z * curl * 0.3 * t));
    }
    const shade = R(0, 1), c0 = dark.clone().lerp(mid, shade * 0.6), c1 = mid.clone().lerp(light, 0.4 + shade * 0.6);
    ribbon(gb, pts, R(0.36, 0.5), c0, c1);
  }
  return { trunk: mergeNI(parts), leaves: gb.build(), birch: false, r: 0.55, ao: 3.4, willow: true };
}
function makeReeds() {
  const gb = new GB(), lo = col('#ffffff').multiplyScalar(0.7), hi = col('#ffffff'), up = V(0, 1, 0);
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI + 0.3; gb.quad(V(0, 0.6, 0), V(Math.cos(a) * 0.32, 0, Math.sin(a) * 0.32), V(0, 0.6, 0), up, [lo, lo, hi, hi]); }
  return setTile(gb.build(), 6);
}
function makeLily() {
  const gb = new GB(); gb.quad(V(0, 0, 0), V(0.3, 0, 0), V(0, 0, 0.3), V(0, 1, 0), col('#ffffff'));
  return setTile(gb.build(), 7);
}
// Rochers : icosaèdre déformé par du bruit puis « taillé » par des plans aléatoires (facettes nettes),
// base aplatie et enterrée ; couleurs par facette : mousse sur le dessus, lichen, pied plus sombre.
function makeRock(shape, mossy, pale = false, snowy = false, red = false, detail = 4) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const pos = g.attributes.position, idx = g.index.array, o = R(0, 100);
  const S = { boulder: [1.15, 0.8, 1], slab: [1.6, 0.45, 1.2], spire: [0.75, 1.45, 0.7], round: [1, 0.75, 1] }[shape];
  // silhouette : union de 2 à 3 lobes (rayon exact le long de chaque direction)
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
    const cr = noise(d.x * 3.1 + d.z * 1.7 + o, d.y * 3.4 - o);        // fissures : creux étroits le long d'une ligne de niveau du bruit
    crack[i] = 1 - smooth(0, 0.05, Math.abs(cr));
    p.copy(d).multiplyScalar(rr * (1 + nz) - crack[i] * 0.05);
    let be = 0.04; cuts.forEach(([n, c], k) => { const e = p.dot(n) - c; if (e > 0) { p.addScaledVector(n, -e); if (e > be) { be = e; plane[i] = k; } } });
    p.set(p.x * S[0], p.y * S[1], p.z * S[2]);
    if (p.y < -0.25 * S[1]) p.y = -0.25 * S[1] - (p.y + 0.25 * S[1]) * 0.15;
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  g.computeVertexNormals();
  const nrm = g.attributes.normal;
  const sn = V(0, 0, 0);
  for (let i = 0; i < pos.count; i++) if (plane[i] >= 0) {
    const n = cuts[plane[i]][0]; sn.set(n.x / S[0], n.y / S[1], n.z / S[2]).normalize();
    const cur = V(nrm.getX(i), nrm.getY(i), nrm.getZ(i)).lerp(sn, 0.97).normalize(); nrm.setXYZ(i, cur.x, cur.y, cur.z);
  }
  // occlusion de cavité : un sommet en creux par rapport à ses voisins est assombri
  const acc = new Float32Array(pos.count * 3), cnt = new Uint16Array(pos.count), edge = new Uint8Array(pos.count);
  for (let t = 0; t < idx.length; t += 3) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (a !== b) {
    const va = idx[t + a], vb = idx[t + b]; if (plane[va] !== plane[vb]) edge[va] = 1; acc[va * 3] += pos.getX(vb); acc[va * 3 + 1] += pos.getY(vb); acc[va * 3 + 2] += pos.getZ(vb); cnt[va]++;
  }
  const cols = new Float32Array(pos.count * 3);
  const grey = red ? [col('#b8724a'), col('#c88a5a'), col('#a8643e')][rnd() * 3 | 0] : pale ? [col('#d9d2c0'), col('#cfc6b0'), col('#e2dccb')][rnd() * 3 | 0] : [col('#9a9384'), col('#8e8c84'), col('#a39682'), col('#8a8474'), col('#96907e')][rnd() * 5 | 0];
  const cool = grey.clone().lerp(col('#6e7680'), 0.35);
  const moss = col('#3e5a26'), mossL = col('#5c7a30'), mossD = col('#2a401c'), lich = [col('#d2cfa2'), col('#c2a84c'), col('#aab49a')], dark = col('#3a3832');
  const top = S[1];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ny = nrm.getY(i);
    const ax = acc[i * 3] / cnt[i] - x, ay = acc[i * 3 + 1] / cnt[i] - y, az = acc[i * 3 + 2] / cnt[i] - z;
    const concave = clamp((ax * nrm.getX(i) + ay * ny + az * nrm.getZ(i)) * 30);
    const c = cool.clone().lerp(grey, clamp(ny * 0.8 + 0.4));                                   // flancs plus froids, dessus chauds
    c.multiplyScalar(0.88 + 0.22 * noise(x * 1.3 + o, z * 1.3 + y));
    c.lerp(dark, clamp(0.5 - (y + 0.25 * top) / (1.2 * top)) * 0.85);
    c.multiplyScalar(1 - concave * 0.45 - crack[i] * 0.35);
    if (noise(y * 7 + o, x * 0.3) > 0.3) c.multiplyScalar(0.9);                                    // strates
    if (edge[i] && plane[i] >= 0 && concave < 0.2) c.multiplyScalar(1.13);                        // arêtes usées, plus claires
    if (mossy) {                                                                                  // mousse : plaques nettes sur le dessus, qui coulent un peu sur les flancs
      const mz = ny * 1.2 + noise(x * 2.1 + o, z * 2.1 - y) * 0.8 + noise(x * 9 - o, z * 9) * 0.25 + concave * 0.6 - 0.7;
      const k = smooth(0, 0.08, mz);
      if (k > 0) { const t2 = noise(x * 7, z * 7 + o); c.lerp(t2 > 0.2 ? mossL : t2 < -0.2 ? mossD : moss, k * 0.92); }
    }
    if (snowy) { const sk = smooth(0.25, 0.5, ny + noise(x * 3 + o, z * 3) * 0.25); if (sk > 0) c.lerp(col('#f2f5f9'), sk * 0.95); }
    const li = noise(x * 4.3 - o, z * 4.3 + y * 2), lt = mossy ? 0.36 : 0.18;
    if (li > lt && concave < 0.4) c.lerp(lich[(Math.abs(Math.floor(li * 9)) % 3)], smooth(lt, lt + 0.08, li) * 0.75);
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return { geo: g, base: 0.25 * S[1], foot: Math.max(S[0], S[2]) };
}
function makeGrass() {
  const gb = new GB(), lo = col('#ffffff').multiplyScalar(0.72), hi = col('#ffffff').multiplyScalar(1.08);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI + R(-0.25, 0.25), lean = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(R(-0.12, 0.12));
    const r = V(Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36), u = V(0, 0.27, 0).add(lean);
    const n1 = V(0, 1, 0), n2 = V(0, 1, 0).add(lean.clone().multiplyScalar(0.8)).normalize();
    gb.quad(V(0, 0.27, 0).add(lean), r, u, n1, [lo, lo, hi, hi], n2);
  }
  return gb.build();
}
function makeFern() {
  const gb = new GB(), c = col('#ffffff'), k = 7;
  for (let i = 0; i < k; i++) {
    const a = i / k * Math.PI * 2 + R(-.2, .2), el = R(0.3, 0.7), L = R(0.55, 0.75);
    const dir = V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
    const side = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(0.16);
    gb.quad(dir.clone().multiplyScalar(L), side, dir.clone().multiplyScalar(L), V(0, 1, 0), [c.clone().multiplyScalar(.5), c.clone().multiplyScalar(.5), c, c]);
  }
  return gb.build();
}

// atlas de fleurs : 0 marguerite · 1 bouton d'or · 2 campanule · 3 coquelicot · 4 trèfle · 5 feuille (rosette)
const FT = 8;
const floraTex = canvasTex(64 * FT, 64, (g) => {
  const r = mulberry32(31);
  const stem = (x0, x1, y1, w = 1.6) => { g.strokeStyle = '#3f7a2a'; g.lineWidth = w; g.beginPath(); g.moveTo(x0, 64); g.quadraticCurveTo(x0, (64 + y1) / 2, x1, y1); g.stroke(); };
  const leafs = (ox, n) => { g.fillStyle = '#4e8a30'; for (let i = 0; i < n; i++) leafShape(g, ox + 10 + r() * 44, 64, 14 + r() * 10, 4, (r() - 0.5) * 1.6 + Math.PI); };
  const petals = (x, y, n, rad, w, colr) => { g.fillStyle = colr; for (let i = 0; i < n; i++) leafShape(g, x, y, rad, w, i / n * Math.PI * 2); };
  // 0 marguerites
  leafs(0, 4);
  for (let i = 0; i < 4; i++) { const x = 12 + r() * 40, y = 12 + r() * 22; stem(x + (r() - .5) * 8, x, y); petals(x, y, 10, 8, 2.6, '#fbfaf2'); g.fillStyle = '#f1c232'; g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); }
  // 1 boutons d'or
  leafs(64, 5);
  for (let i = 0; i < 6; i++) { const x = 64 + 10 + r() * 44, y = 10 + r() * 30; stem(x + (r() - .5) * 10, x, y, 1.2); petals(x, y, 5, 5.5, 3.2, '#ffd83a'); g.fillStyle = '#d99a10'; g.beginPath(); g.arc(x, y, 1.4, 0, 7); g.fill(); }
  // 2 campanules
  leafs(128, 4);
  for (let i = 0; i < 3; i++) {
    const x = 128 + 14 + r() * 36; stem(x, x + 4, 6, 1.4);
    for (let k = 0; k < 4; k++) { const by = 10 + k * 9, bx = x + 4 - k + (k % 2 ? 4 : -3); g.fillStyle = k % 2 ? '#8c6fe0' : '#7258cc'; g.beginPath(); g.moveTo(bx - 3.5, by + 5); g.quadraticCurveTo(bx, by - 4, bx + 3.5, by + 5); g.closePath(); g.fill(); }
  }
  // 3 coquelicots
  leafs(192, 3);
  for (let i = 0; i < 3; i++) { const x = 192 + 12 + r() * 40, y = 8 + r() * 16; stem(x + (r() - .5) * 12, x, y, 1.3); g.fillStyle = '#e0392b'; g.beginPath(); g.arc(x, y, 6.5, 0, 7); g.fill(); g.fillStyle = '#ff6a4a'; g.beginPath(); g.arc(x - 1.5, y - 1.5, 3.5, 0, 7); g.fill(); g.fillStyle = '#2a1a1a'; g.beginPath(); g.arc(x, y, 1.6, 0, 7); g.fill(); }
  // 4 trèfle
  for (let i = 0; i < 9; i++) { const x = 256 + 6 + r() * 52, y = 30 + r() * 28; g.fillStyle = i % 2 ? '#5a9a38' : '#4b8a32'; for (let k = 0; k < 3; k++) { const a = k * 2.1 + r(); g.beginPath(); g.arc(x + Math.cos(a) * 3.5, y + Math.sin(a) * 3.5, 3.6, 0, 7); g.fill(); } }
  for (let i = 0; i < 4; i++) { const x = 256 + 10 + r() * 44, y = 14 + r() * 18; stem(x, x, y, 1.1); g.fillStyle = '#f4efe6'; g.beginPath(); g.arc(x, y, 4.2, 0, 7); g.fill(); g.fillStyle = '#e7b8c8'; g.beginPath(); g.arc(x + 1, y + 1.5, 2.2, 0, 7); g.fill(); }
  // 5 feuille large (teintée par instance)
  g.fillStyle = '#e8e8e8'; leafShape(g, 320 + 32, 64, 60, 22, Math.PI);
  g.strokeStyle = '#a8a8a8'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(352, 64); g.lineTo(352, 10); g.stroke();
  // 6 roseaux / massettes
  for (let i = 0; i < 9; i++) {
    const x = 384 + 6 + r() * 52, top = 4 + r() * 18, lean = (r() - 0.5) * 10;
    g.fillStyle = i % 3 ? '#6f9a3e' : '#557f32';
    g.beginPath(); g.moveTo(x - 1.8, 64); g.quadraticCurveTo(x, 40, x + lean, top); g.quadraticCurveTo(x + 0.6, 40, x + 1.8, 64); g.fill();
  }
  for (let i = 0; i < 3; i++) {
    const x = 384 + 16 + r() * 32, y = 8 + r() * 10;
    g.strokeStyle = '#6a7a3a'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, 64); g.lineTo(x, y - 6); g.stroke();
    g.fillStyle = '#6b3f22'; g.beginPath(); g.ellipse(x, y + 5, 2.6, 7, 0, 0, 7); g.fill();
  }
  // 7 nénuphar (vu de dessus)
  g.fillStyle = '#4f8a3a'; g.beginPath(); g.moveTo(448 + 32, 32); g.arc(448 + 32, 32, 28, 0.35, Math.PI * 2 - 0.05); g.closePath(); g.fill();
  g.strokeStyle = '#3c6e2e'; g.lineWidth = 1.2;
  for (let k = 0; k < 9; k++) { const a = 0.5 + k * 0.62; g.beginPath(); g.moveTo(480, 32); g.lineTo(480 + Math.cos(a) * 25, 32 + Math.sin(a) * 25); g.stroke(); }
  g.fillStyle = '#6aa04a'; g.beginPath(); g.arc(472, 26, 9, 0, 7); g.fill();
});
function setTile(geo, k) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (k + uv.getX(i) * 0.98 + 0.01) / FT); return geo; }
function makeFlowerTuft(k) {
  const gb = new GB(), lo = col('#ffffff').multiplyScalar(0.7), hi = col('#ffffff'), up = V(0, 1, 0);
  for (let i = 0; i < 2; i++) { const a = i * Math.PI / 2 + 0.4; gb.quad(V(0, 0.24, 0), V(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3), V(0, 0.24, 0), up, [lo, lo, hi, hi]); }
  return setTile(gb.build(), k);
}
function makeRosette() {
  const gb = new GB(), n = 7, c0 = col('#ffffff').multiplyScalar(0.75), c1 = col('#ffffff');
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 + R(-.25, .25), el = R(0.15, 0.45), L = R(0.32, 0.5);
    const dir = V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
    const side = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(L * 0.42);
    gb.quad(dir.clone().multiplyScalar(L / 2).add(V(0, 0.02, 0)), side, dir.clone().multiplyScalar(L / 2), V(0, 1, 0), [c0, c0, c1, c1]);
  }
  return setTile(gb.build(), 5);
}
function makeDeadLeaf() {
  const gb = new GB(), c = col('#ffffff');
  gb.quad(V(0, 0.012, 0), V(0.09, 0, 0), V(0, 0, 0.14), V(0, 1, 0), c);
  return setTile(gb.build(), 5);
}
// ── champignons : amanite (chapeau rouge à points blancs, anneau, bulbe), cèpe (pied ventru, chapeau brun), mycènes en touffe
const prep = (g, hex) => { colorize(g, col(hex)); if (g.index) g = g.toNonIndexed(); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; };
function makeMushroom(type) {
  const parts = [];
  if (type === 'amanite' || type === '#c23b2a') {
    parts.push(prep(lathe([[0, 0], [0.07, 0], [0.075, 0.03], [0.05, 0.065], [0.04, 0.2], [0.045, 0.24], [0, 0.245]], 10), '#f1ebdc'));
    parts.push(prep(lathe([[0.042, 0.19], [0.075, 0.16], [0.07, 0.15], [0.04, 0.17]], 10), '#e9e1cc'));               // anneau
    parts.push(prep(lathe([[0, 0.205], [0.14, 0.205], [0.16, 0.215], [0.15, 0.25], [0.11, 0.29], [0.06, 0.31], [0, 0.315]], 14), '#c8321f'));
    parts.push(prep(new THREE.CircleGeometry(0.14, 14).rotateX(Math.PI / 2).translate(0, 0.207, 0), '#efe2c4'));      // lamelles
    for (let k = 0; k < 9; k++) { const a = R(0, 6.28), d = R(0.02, 0.12), y = 0.315 - d * d * 4.5; parts.push(prep(new THREE.SphereGeometry(0.024, 5, 3).scale(1, 0.45, 1).translate(Math.cos(a) * d, y, Math.sin(a) * d), '#fbf7ee')); }
  } else if (type === 'cepe' || type === '#8a5c38') {
    parts.push(prep(lathe([[0, 0], [0.07, 0], [0.095, 0.05], [0.09, 0.11], [0.065, 0.18], [0.06, 0.2], [0, 0.205]], 10), '#e6d6b4'));
    parts.push(prep(new THREE.CircleGeometry(0.15, 14).rotateX(Math.PI / 2).translate(0, 0.19, 0), '#c9b25e'));      // tubes jaune-olive
    parts.push(prep(lathe([[0, 0.185], [0.15, 0.185], [0.17, 0.205], [0.16, 0.25], [0.11, 0.29], [0, 0.3]], 14), '#7a4524'));
    parts.push(prep(lathe([[0.14, 0.2], [0.168, 0.205], [0.16, 0.23]], 14), '#a8723e'));                             // bord plus clair
  } else {   // mycènes : touffe de petits chapeaux coniques sur pieds fins
    for (let k = 0; k < 6; k++) {
      const a = k * 1.05 + R(-0.3, 0.3), d = R(0.02, 0.09), x = Math.cos(a) * d, z = Math.sin(a) * d, h = R(0.12, 0.24), lean = R(-0.25, 0.25);
      const st = new THREE.CylinderGeometry(0.008, 0.011, h, 5).translate(0, h / 2, 0).rotateZ(lean).translate(x, 0, z);
      parts.push(prep(st, '#d9c9a8'));
      parts.push(prep(new THREE.ConeGeometry(0.035, 0.045, 10).translate(0, h + 0.012, 0).rotateZ(lean).translate(x, 0, z), k % 2 ? '#b98a56' : '#c99a62'));
    }
  }
  return mergeGeometries(parts);
}
// ── pissenlits : tige fine + tête en cartes croisées (aigrette blanche ou fleur jaune), dont une horizontale visible du dessus
const dandTex = canvasTex(128, 64, (g) => {
  const r = mulberry32(13);
  g.strokeStyle = 'rgba(255,255,255,0.95)'; g.fillStyle = '#fff';
  for (let k = 0; k < 70; k++) { const a = r() * 6.28, L = 24 + r() * 5; g.lineWidth = 0.8; g.beginPath(); g.moveTo(32, 32); g.lineTo(32 + Math.cos(a) * L, 32 + Math.sin(a) * L); g.stroke(); g.beginPath(); g.arc(32 + Math.cos(a) * L, 32 + Math.sin(a) * L, 1.6, 0, 7); g.fill(); }
  g.fillStyle = '#8a7a5a'; g.beginPath(); g.arc(32, 32, 3.5, 0, 7); g.fill();
  for (let layer = 0; layer < 3; layer++) for (let k = 0; k < 34; k++) {
    const a = k / 34 * 6.28 + layer * 0.09, L = 26 - layer * 7;
    g.fillStyle = ['#f2b51c', '#f8cc2c', '#ffe066'][layer]; leafShape(g, 96, 32, L, 2.4, a - Math.PI / 2);
  }
  g.fillStyle = '#e09a10'; g.beginPath(); g.arc(96, 32, 4, 0, 7); g.fill();
});
function makeDandelionHead(bloom) {
  const gb = new GB(), c = col('#ffffff'), sz = bloom ? 0.1 : 0.15, H = bloom ? 0.3 : 0.42;
  for (let i = 0; i < 2; i++) { const a = i * Math.PI / 2 + 0.3; gb.quad(V(0, H, 0), V(Math.cos(a) * sz, 0, Math.sin(a) * sz), V(0, sz, 0), V(0, 1, 0), c); }
  gb.quad(V(0, H + 0.01, 0), V(sz, 0, 0), V(0, 0, sz), V(0, 1, 0), c);
  const g = gb.build(), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, (bloom ? 0.5 : 0) + uv.getX(i) * 0.5);
  return g;
}
function makeDandelionStem(bloom) {
  const H = bloom ? 0.3 : 0.42;
  const st = new THREE.CylinderGeometry(0.008, 0.013, H, 5, 3); st.translate(0, H / 2, 0);
  const p = st.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + Math.sin(y / H * 1.6) * 0.03); }
  st.computeVertexNormals();
  return colorize(st, col('#6f9a3a'));
}
// ── tronc couché : écorce à sillons + mousse sur le dessus, cernes aux extrémités
const barkTex = canvasTex(64, 128, (g, w, h) => {
  const r = mulberry32(21);
  g.fillStyle = '#6b5038'; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 40; k++) { const x = r() * w, v = ['#4a3626', '#80644a', '#5a4430', '#927456'][r() * 4 | 0]; g.strokeStyle = v; g.lineWidth = 0.8 + r() * 2; g.beginPath(); let xx = x; g.moveTo(xx, 0); for (let y = 0; y <= h; y += 6) { xx += (r() - 0.5) * 1.6; g.lineTo(xx, y); } g.stroke(); }
  for (let k = 0; k < 14; k++) { g.fillStyle = '#3c2c20'; g.fillRect(r() * w, r() * h, 2 + r() * 6, 1 + r() * 2); }
});
barkTex.wrapS = barkTex.wrapT = THREE.RepeatWrapping; barkTex.repeat.set(3, 2);
const ringTex = canvasTex(64, 64, (g) => {
  g.fillStyle = '#c9a678'; g.fillRect(0, 0, 64, 64);
  for (let k = 3; k < 30; k += 2.6) { g.strokeStyle = k % 5.2 < 2.6 ? '#a8845a' : '#b8946a'; g.lineWidth = 1.2; g.beginPath(); g.arc(32 + Math.sin(k) * 0.8, 32, k, 0, 7); g.stroke(); }
  g.strokeStyle = '#5a4030'; g.lineWidth = 3; g.beginPath(); g.arc(32, 32, 30, 0, 7); g.stroke();
  g.strokeStyle = '#7a5a3e'; g.lineWidth = 1; g.beginPath(); g.moveTo(32, 32); g.lineTo(52, 18); g.stroke();
});
function makeLog() {
  const g = new THREE.CylinderGeometry(0.21, 0.27, 1, 12, 8);
  const p = g.attributes.position, o = R(0, 50), cols = new Float32Array(p.count * 3), moss = new THREE.Color(0.95, 1.7, 0.6), base = col('#ffffff');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
    const k = 1 + noise(a * 1.5 + o, y * 3) * 0.12;
    p.setXYZ(i, x * k + Math.sin(y * 2.4) * 0.03, y, z * k);
    // le tronc est couché par une rotation de 90° autour de z : le dessus du monde est le côté +x local
    const top = smooth(0.1, 0.35, (x / 0.25) * 1.2 - 0.3 + noise(a * 3 + o, y * 6) * 0.7);
    const c = base.clone().lerp(moss, top * 0.85);
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.computeVertexNormals();
  return g;
}
// Repris de Lisière (src/06-materiaux.js) ; le patch() de Hameau ignore les options qu'il ne gère pas (saisons, météo…)
// ════════════════════════════════════════════════════════════════════
//  Matériaux
// ════════════════════════════════════════════════════════════════════
const ALPHA = 0.42;
const M = {
  leaves: patch(new THREE.MeshLambertMaterial({ map: leafTex, alphaTest: ALPHA, side: THREE.DoubleSide, vertexColors: true }), { wind: 0.011, flutter: true, fakeNormal: true, reveal: true, season: 'leaf' }),
  bush: patch(new THREE.MeshLambertMaterial({ map: leafTex, alphaTest: ALPHA, side: THREE.DoubleSide, vertexColors: true }), { wind: 0.03, flutter: true, fakeNormal: true, reveal: true, season: 'bush' }),
  bark: patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { wind: 0.011, reveal: true }),
  culm: patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { wind: 0.02, reveal: true }),
  cactus: patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { reveal: true }),
  far: patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { farHole: true, season: 'ground' }),
  birch: patch(new THREE.MeshLambertMaterial({ map: birchTex, vertexColors: true }), { wind: 0.011, reveal: true }),
  grass: patch(new THREE.MeshLambertMaterial({ map: grassTex, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true }), { wind: 0.12, fakeNormal: true, season: 'grass' }),
  fern: patch(new THREE.MeshLambertMaterial({ map: fernTex, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true }), { wind: 0.06, fakeNormal: true, reveal: true, season: 'grass' }),
  rock: patch(new THREE.MeshLambertMaterial({ color: 0x8c8c76, flatShading: true }), { reveal: true }),
  stone: patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { reveal: true, stone: true }),
  log: [patch(new THREE.MeshLambertMaterial({ map: barkTex, vertexColors: true }), { reveal: true }), patch(new THREE.MeshLambertMaterial({ map: ringTex }), { reveal: true }), patch(new THREE.MeshLambertMaterial({ map: ringTex }), { reveal: true })],
  dand: patch(new THREE.MeshLambertMaterial({ map: dandTex, alphaTest: 0.35, side: THREE.DoubleSide, emissive: 0x222218 }), { wind: 0.25, fakeNormal: true, season: 'flora' }),
  puff: patch(new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x555550 }), { weather: false }),
  flora: patch(new THREE.MeshLambertMaterial({ map: floraTex, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true }), { wind: 0.1, fakeNormal: true, season: 'flora' }),
  mush: patch(new THREE.MeshLambertMaterial({ vertexColors: true })),
};
M.willow = patch(new THREE.MeshLambertMaterial({ map: willowTex, alphaTest: 0.4, side: THREE.DoubleSide, vertexColors: true }), { wind: 0.006, flutter: 'weep', fakeNormal: true, reveal: true, season: 'leaf' });
M.bambooLeaf = patch(new THREE.MeshLambertMaterial({ map: bambooTex, alphaTest: ALPHA, side: THREE.DoubleSide, vertexColors: true }), { wind: 0.02, flutter: true, fakeNormal: true, reveal: true });
M.bambooLeaf.shadowSide = THREE.DoubleSide;
M.palm = patch(new THREE.MeshLambertMaterial({ map: palmTex, alphaTest: ALPHA, side: THREE.DoubleSide, vertexColors: true }), { wind: 0.012, flutter: true, fakeNormal: true, reveal: true });
M.palm.shadowSide = THREE.DoubleSide;
M.fernTree = patch(new THREE.MeshLambertMaterial({ map: fernTex, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true, color: 0x4f8a2c }), { wind: 0.03, flutter: true, fakeNormal: true, reveal: true });
M.fernTree.shadowSide = THREE.DoubleSide;
M.needles = patch(new THREE.MeshLambertMaterial({ map: needleTex, alphaTest: ALPHA, side: THREE.DoubleSide, vertexColors: true }), { wind: 0.008, flutter: true, fakeNormal: true, reveal: true });
M.water = patch(new THREE.MeshPhongMaterial({ color: 0x2a5a5c, specular: 0x5c5a52, shininess: 260, transparent: true, opacity: 1, depthWrite: false }), { water: true });
M.riverW = patch(new THREE.MeshPhongMaterial({ color: 0x2a5a5c, specular: 0x5c5a52, shininess: 260, transparent: true, opacity: 1, depthWrite: false }), { water: true });   // rubans des rivières (au-dessus du niveau de la mer)
M.riverW.defines = { RIBBON: '' };
M.coral = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), { weather: false });
M.algae = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { wind: 0.09, fakeNormal: true, weather: false });
M.leaves.shadowSide = M.bush.shadowSide = M.needles.shadowSide = M.willow.shadowSide = THREE.DoubleSide;
const DM = {
  leaves: depthMat(leafTex, ALPHA, 0.011, true, true),
  bamboo: depthMat(bambooTex, ALPHA, 0.02, true),
  palm: depthMat(palmTex, ALPHA, 0.012, true),
  willow: depthMat(willowTex, 0.4, 0.006, 'weep', true),
  needles: depthMat(needleTex, ALPHA, 0.008, true),
  bush: depthMat(leafTex, ALPHA, 0.03, true),
  fern: depthMat(fernTex, 0.5, 0.06, false),
};

// Repris de Lisière (src/18c-faune.js, modèles + table FAUNA) ; le comportement est réécrit dans 14-faune.js
// ════════════════════════════════════════════════════════════════════
//  Faune : animaux typiques de chaque biome, chacun avec son comportement (sans interaction, sinon garder
//  ses distances). Modèles low-poly animés par parties (pattes, cou, tête, queue, ailes), géométries partagées.
// ════════════════════════════════════════════════════════════════════
const FMAT = new Map();
const fMat = (hex, opt = {}) => { const k = hex + (opt.map ? opt.map.uuid : '') + (opt.side || '') + (opt.vertexColors ? 'v' : ''); let m = FMAT.get(k); if (!m) { m = patch(new THREE.MeshLambertMaterial({ color: hex, flatShading: true, ...opt }), { reveal: false, weather: false }); FMAT.set(k, m); } return m; };   // facettes (low poly)
const FGEO = new Map();
const fg = (key, make) => { let g = FGEO.get(key); if (!g) { g = make(); FGEO.set(key, g); } return g; };
const ell = (x, y, z, seg = 10) => fg(`e${x},${y},${z},${seg}`, () => new THREE.IcosahedronGeometry(1, seg >= 10 ? 1 : 0).scale(x, y, z));   // volume à facettes
const VC = (opt = {}) => fMat('#ffffff', { vertexColors: true, ...opt });
// Lissage par sections : une suite d'anneaux polygonaux (z croissant, de l'avant vers l'arrière) → volume à facettes.
// anneau : { z, w, h (ou ht dessus / hb dessous), y, x, ct, cb } ; couleur : dessus → dessous (ventre)
function loft(rings, sides = 7, { c = '#ffffff', cb = null } = {}) {
  const pos = [], col = [], uv = [], C0 = new THREE.Color(c), C1 = new THREE.Color(cb || c), n = rings.length;
  const pts = rings.map(r => { const out = []; for (let k = 0; k < sides; k++) { const a = k / sides * Math.PI * 2 + Math.PI / 2, sn = Math.sin(a); out.push([(r.x || 0) + Math.cos(a) * r.w, r.y + sn * (sn > 0 ? (r.ht ?? r.h) : (r.hb ?? r.h)), r.z, a]); } return out; });
  const colAt = (r, a) => { const t = (1 - Math.sin(a)) / 2; return (r.ct ? new THREE.Color(r.ct) : C0).clone().lerp(r.cb ? new THREE.Color(r.cb) : C1, smooth(0.42, 0.78, t)); };
  const P = (q, r, u, v) => { pos.push(q[0], q[1], q[2]); const cc = colAt(r, q[3]); col.push(cc.r, cc.g, cc.b); uv.push(u, v); };
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
    const k2 = (k + 1) % sides, A = pts[i][k], B = pts[i][k2], Cq = pts[i + 1][k], D = pts[i + 1][k2], u0 = i / (n - 1), u1 = (i + 1) / (n - 1), v0 = k / sides, v1 = (k + 1) / sides;
    P(A, rings[i], u0, v0); P(B, rings[i], u0, v1); P(Cq, rings[i + 1], u1, v0);
    P(B, rings[i], u0, v1); P(D, rings[i + 1], u1, v1); P(Cq, rings[i + 1], u1, v0);
  }
  for (const [ri, front] of [[0, true], [n - 1, false]]) {   // bouchons
    const r = rings[ri], ctr = [r.x || 0, r.y, r.z, Math.PI / 2];
    for (let k = 0; k < sides; k++) { const A = pts[ri][k], B = pts[ri][(k + 1) % sides]; if (front) { P(ctr, r, 0, 0.5); P(B, r, 0, 0); P(A, r, 0, 1); } else { P(ctr, r, 1, 0.5); P(A, r, 1, 1); P(B, r, 1, 0); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}
const lofted = (key, rings, sides, opt) => fg('lo' + key, () => loft(rings, sides, opt));
const limb = (r0, r1, h, seg = 6) => fg(`l${r0},${r1},${h},${seg}`, () => new THREE.CylinderGeometry(r0, r1, h, seg).translate(0, -h / 2, 0));   // pend sous son pivot (r0 en haut)
const upc = (r0, r1, h, seg = 6) => fg(`u${r0},${r1},${h},${seg}`, () => new THREE.CylinderGeometry(r1, r0, h, seg).translate(0, h / 2, 0));                    // monte au-dessus de son pivot
const cone = (r, h, seg = 6) => fg(`c${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg).translate(0, h / 2, 0));
function fm(geo, mat, parent, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, cast = true) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = cast; m.receiveShadow = true; m.userData.shared = true; parent.add(m); return m;
}
const piv = (parent, x = 0, y = 0, z = 0) => { const p = new THREE.Group(); p.position.set(x, y, z); parent.add(p); return p; };
// pelages : rayures, taches, plaques
const FTEX = {};
function furTex(kind) {
  if (FTEX[kind]) return FTEX[kind];
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d');
  if (kind === 'zebra') { g.fillStyle = '#f2efe6'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#1e1c1a'; for (let i = 0; i < 18; i++) { const x = i * 7.2 + 2; g.beginPath(); g.moveTo(x, 0); g.quadraticCurveTo(x + 5, 32, x - 1, 64); g.lineTo(x + 3.2, 64); g.quadraticCurveTo(x + 8, 32, x + 3.6, 0); g.fill(); } }
  else if (kind === 'giraffe') { g.fillStyle = '#efdcae'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#b8682e'; for (let j = 0; j < 4; j++) for (let i = 0; i < 9; i++) { const x = i * 14.5 + (j % 2) * 7 + 3, y = j * 16 + 3; g.beginPath(); g.roundRect ? g.roundRect(x, y, 11, 11, 3) : g.rect(x, y, 11, 11); g.fill(); } }
  else if (kind === 'cow') { g.fillStyle = '#f4f0e6'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#2a2420'; for (let i = 0; i < 7; i++) { g.beginPath(); g.ellipse(R(0, 128), R(0, 64), R(8, 18), R(6, 12), R(0, 3), 0, 7); g.fill(); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; FTEX[kind] = t; return t;
}
// toison : un nuage de petites boucles à facettes posées sur un ellipsoïde (comme les touffes des feuillages), ombrée vers le ventre
function fleeceGeo(W, Rr, L, c) {
  const parts = [], C0 = new THREE.Color(c), C1 = C0.clone().multiplyScalar(0.72).lerp(new THREE.Color('#b8a888'), 0.25), N = 110, rr = mulberry32(77);
  const ax = W * 0.98, ay = Rr * 0.92, az = L * 0.5, base = Math.min(W, Rr) * 0.34;
  parts.push(colorize(new THREE.IcosahedronGeometry(1, 1).scale(ax * 0.9, ay * 0.88, az * 0.9), C1.clone()));   // cœur (bouche les trous)
  for (let i = 0; i < N; i++) {
    const yy = 1 - 2 * (i + 0.5) / N, rad = Math.sqrt(1 - yy * yy), th = i * 2.39996;   // spirale de Fibonacci
    const nx = Math.cos(th) * rad, ny = yy, nz = Math.sin(th) * rad;
    if (ny < -0.75) continue;   // pas de laine sous le ventre
    const k = base * (0.75 + rr() * 0.5), g = new THREE.IcosahedronGeometry(k, 0);
    const pa = g.attributes.position; for (let j = 0; j < pa.count; j++) { const f = 0.85 + rr() * 0.3; pa.setXYZ(j, pa.getX(j) * f, pa.getY(j) * f, pa.getZ(j) * f); }   // boucles irrégulières
    g.rotateX(rr() * 3).rotateY(rr() * 3).translate(nx * ax, ny * ay + Rr * 0.04, nz * az);
    const sh = clamp(0.55 + ny * 0.5) * (0.92 + rr() * 0.08);
    parts.push(colorize(g, C1.clone().lerp(C0, sh)));
  }
  const geo = mergeNI(parts); geo.computeVertexNormals(); return geo;
}
// ── Quadrupède générique, low poly : torse taillé par sections (poitrail, taille, croupe, bosse), tête taillée
//    (crâne → chanfrein → museau), cou à facettes, pattes à genou, sabots, oreilles en pointe, queue
const PROF = [[-0.5, 0.42, 0.48, 0.12], [-0.36, 0.95, 1, 0.06], [-0.12, 0.9, 0.94, 0], [0.12, 0.84, 0.88, 0], [0.34, 0.95, 0.96, 0.04], [0.5, 0.42, 0.5, 0.14]];
function quadruped(o) {
  const g = new THREE.Group(), body = piv(g, 0, o.leg + o.R * 0.55, 0), id = JSON.stringify([o.L, o.W, o.R, o.c, o.cB, o.tex, o.prof]);
  const M2 = fMat(o.c2 || o.c), M3 = fMat(o.c3 || '#2a2420'), MS = fMat(o.sock || o.c2 || o.c), hc = o.headC || (o.tex ? '#f2efe6' : o.c);
  const bodyMat = o.tex ? VC({ map: furTex(o.tex) }) : VC(), texMat = o.tex ? fMat('#ffffff', { map: furTex(o.tex) }) : null;   // texMat : pièces sans couleurs de sommets (cou, cuisses)
  if (o.fluffy) {   // laine : grosses touffes à facettes
    fm(fg('fleece' + id, () => fleeceGeo(o.W, o.R, o.L, o.c)), VC(), body);
  } else {
    const rings = (o.prof || PROF).map(([z, w, h, y, ht, hb]) => ({ z: z * o.L, w: w * o.W, h: h * o.R, y: y * o.R, ht: ht !== undefined ? ht * o.R : undefined, hb: hb !== undefined ? hb * o.R : undefined }));
    fm(lofted('t' + id, rings, o.sides || 7, { c: o.tex ? '#ffffff' : o.c, cb: o.tex ? '#f6f2ea' : (o.cB || o.c) }), bodyMat, body);
    if (o.rump) fm(ell(o.W * 0.55, o.R * 0.5, o.L * 0.06, 6), fMat(o.rump), body, 0, o.R * 0.18, o.L * 0.47);
  }
  if (o.stripe) fm(fg('stripe' + id, () => new THREE.BoxGeometry(0.035, 0.02, o.L * 0.78).translate(0, o.R * 0.99, o.L * 0.02)), fMat(o.stripe), body, 0, 0, 0, 0, 0, 0, false);   // raie de mulet
  if (o.crest) fm(fg('crest' + id, () => new THREE.BoxGeometry(0.03, o.R * 0.35, o.L * 0.55).translate(0, o.R * 1.02, -o.L * 0.1)), fMat(o.maneC || o.c3), body);   // soies dressées sur l'échine
  const neck = piv(body, 0, o.R * 0.4, -o.L * 0.38); neck.rotation.x = o.neckA;
  fm(upc(o.nR * 1.35, o.nR * 0.85, o.neckL + o.nR * 0.5, 6), o.tex ? texMat : fMat(o.neckC || o.c), neck, 0, -o.nR * 0.5, 0);
  if (o.mane === 'throat') fm(fg('manet' + o.neckL + o.nR, () => new THREE.BoxGeometry(o.nR * 1.1, o.neckL * 0.8, o.nR * 0.9).translate(0, o.neckL * 0.35, -o.nR * 0.8)), fMat(o.maneC || '#e8e2d6'), neck);   // fanon de poils (renne)
  else if (o.mane === 'long') { fm(fg('manel' + o.neckL + o.nR, () => new THREE.BoxGeometry(o.nR * 1.5, o.neckL * 1.0, o.nR * 0.7).translate(0, o.neckL * 0.5, o.nR * 0.8)), fMat(o.maneC || '#2a2420'), neck); }   // crinière tombante (poney)
  else if (o.mane) fm(fg('mane' + o.neckL + o.nR, () => new THREE.BoxGeometry(0.04, o.neckL * 0.95, o.nR * 0.9).translate(0, o.neckL / 2, o.nR * 0.75)), fMat(o.maneC || o.c3 || '#2a2420'), neck);
  if (o.beard) fm(cone(0.04, 0.14, 4), fMat(o.c3 || '#3a3028'), neck, 0, o.neckL * 0.95, -o.nR * 0.6, Math.PI, 0, 0);
  const head = piv(neck, 0, o.neckL, 0); head.rotation.x = -o.neckA;
  const mL = o.snout || o.hL * 0.5, mW = o.hW * (o.muzzle || 0.62), mc = o.muzzleC || hc;
  fm(lofted('h' + JSON.stringify([o.hW, o.hH, o.hL, mL, mW, hc, mc]), [
    { z: -o.hL * 0.42 - mL, w: mW * 0.72, h: o.hH * 0.4, y: -o.hH * 0.3, ct: mc, cb: mc },
    { z: -o.hL * 0.42 - mL * 0.4, w: mW, h: o.hH * 0.55, y: -o.hH * 0.22, ct: mc, cb: mc },
    { z: -o.hL * 0.25, w: o.hW * 0.92, h: o.hH * 0.86, y: -o.hH * 0.04 },
    { z: o.hL * 0.05, w: o.hW, h: o.hH, y: o.hH * 0.06 },
    { z: o.hL * 0.3, w: o.hW * 0.62, h: o.hH * 0.7, y: 0 },
  ], 6, { c: hc, cb: hc }), VC(), head);
  fm(ell(mW * 0.6, o.hH * 0.3, 0.015, 6), fMat(o.noseC || '#1e1a18'), head, 0, -o.hH * 0.28, -o.hL * 0.42 - mL - 0.005);   // truffe
  if (o.forelock) fm(fg('flk' + o.hW + o.hH, () => new THREE.ConeGeometry(o.hW * 0.55, o.hH * 0.9, 4).rotateX(-1.2).scale(1, 1, 0.5)), fMat(o.maneC || '#2a2420'), head, 0, o.hH * 0.75, -o.hL * 0.12);   // toupet
  for (const sx of [-1, 1]) {
    const er = Math.max(0.012, o.hW * 0.15), ex = sx * o.hW * 0.86, ey = o.hH * 0.3, ez = -o.hL * 0.18;
    fm(ell(er, er, er, 6), fMat('#141210'), head, ex, ey, ez, 0, 0, 0, false);
    fm(ell(er * 0.35, er * 0.35, er * 0.35, 6), fMat('#f4f4f0'), head, ex + sx * er * 0.4, ey + er * 0.4, ez - er * 0.5, 0, 0, 0, false);
    if (o.ear) {
      const ea = piv(head, sx * o.hW * 0.6, o.hH * 0.72, o.hL * 0.12); ea.rotation.set(-0.2, 0, -sx * (o.earOut ?? 0.7));
      fm(fg(`ear${o.ear}`, () => new THREE.ConeGeometry(o.ear[0], o.ear[1], 4).translate(0, o.ear[1] / 2, 0).scale(1, 1, 0.45)), fMat(o.earC || hc), ea);
      fm(fg(`eari${o.ear}`, () => new THREE.ConeGeometry(o.ear[0] * 0.6, o.ear[1] * 0.8, 3).translate(0, o.ear[1] * 0.42, 0).scale(1, 1, 0.3)), fMat(o.earIn || '#e8c8b0'), ea, 0, 0, -o.ear[0] * 0.12, 0, 0, 0, false);
    }
  }
  const legs = [], knees = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const hind = sz > 0, p = piv(g, sx * o.W * 0.55, o.leg, sz * o.L * 0.31), up = o.leg * 0.5, lo = o.leg * 0.5, ls = o.legSides || 5;
    fm(limb(o.legR * (hind ? 1.7 : 1.4), o.legR * 0.85, up + o.R * 0.3, ls), o.tex ? texMat : fMat(o.legC || o.c), p, 0, o.R * 0.3, 0);   // cuisse / épaule (dans le corps)
    const k = piv(p, 0, -up, 0);
    fm(limb(o.legR * 0.85, o.legR * 0.62, lo, ls), MS, k);
    fm(limb(o.legR * 0.8, o.legR * 0.95, o.legR * 0.7, ls), M3, k, 0, -lo + o.legR * 0.7, 0, 0, 0, 0, false);   // sabot
    legs.push(p); knees.push(k);
  }
  const tail = piv(body, 0, o.R * 0.35, o.L * 0.47); tail.rotation.x = -(o.tailA ?? 0.45); tail.userData.base = tail.rotation.x;
  if (o.tailLoft) {   // queue touffue taillée par sections : renflée au milieu, retombante, bout sombre
    const [Lt, rt] = o.tailLoft, rings = [];
    for (let i = 0; i <= 7; i++) { const u = i / 7, w = rt * (u < 0.98 ? 0.45 + 0.75 * Math.sin(Math.PI * Math.min(1, u * 0.95 + 0.08)) : 0.15), tip = u > 0.78;
      rings.push({ z: u * Lt, y: -0.32 * Lt * u * u, w, h: w * 1.05, ct: tip ? o.tailTip : undefined, cb: tip ? o.tailTip : undefined }); }
    fm(lofted('tl' + id + Lt + rt, rings, 6, { c: o.tailC || o.c, cb: o.tailCB || o.tailC || o.c }), VC(), tail);
    tail.rotation.x = tail.userData.base = o.tailDroop ?? 0.55;
  } else if (o.tail) {
    if (o.tailBush) { fm(fg(`tb${o.tail}`, () => new THREE.ConeGeometry(o.tail[1] * 1.6, o.tail[0], 5).translate(0, -o.tail[0] / 2, 0).rotateX(Math.PI)), fMat(o.tailC || o.c), tail, 0, -o.tail[0], 0); if (o.tailTip) fm(cone(o.tail[1] * 1.1, o.tail[0] * 0.22, 5), fMat(o.tailTip), tail, 0, -o.tail[0] * 1.02, 0, Math.PI, 0, 0); }
    else { fm(limb(o.tail[1], o.tail[1] * 0.5, o.tail[0], 4), fMat(o.tailC || o.c), tail); if (o.tailTuft) fm(cone(o.tail[1] * 2, o.tail[0] * 0.25, 4), fMat(o.tailTuft), tail, 0, -o.tail[0] * 1.1, 0, Math.PI, 0, 0); }
  }
  return { g, body, neck, head, legs, knees, tail, o };
}
// bois de cerf : merrain qui part vers l'arrière, andouillers qui montent
function antlers(head, sx, size = 1) {
  const M = fMat('#d8c8a8'), a = piv(head, sx * 0.05, 0.09, -0.02);
  let p = V(0, 0, 0), d = V(sx * 0.45, 1, 0.35).normalize(), r = 0.016 * size;
  for (let i = 0; i < 4; i++) {
    const L = (0.16 - i * 0.015) * size, q = p.clone().addScaledVector(d, L);
    a.add(Object.assign(new THREE.Mesh(cylBetween(p, q, r, r * 0.85, col('#ffffff'), 5), M), { castShadow: true }));
    const tip = q.clone().add(V(sx * 0.02, 0.12 * size, -0.05 - i * 0.01));   // andouiller
    if (i < 3) a.add(Object.assign(new THREE.Mesh(cylBetween(q, tip, r * 0.75, r * 0.3, col('#ffffff'), 4), M), { castShadow: true }));
    p = q; d.add(V(sx * 0.08, 0.05, 0.12)).normalize(); r *= 0.85;
  }
  a.traverse(o => { if (o.isMesh) o.userData.shared = false; });
  return a;
}
// ── Oiseau générique : corps en goutte, tête, bec, ailes en deux parties (rémiges sombres), queue en éventail
function birdModel(o) {
  const g = new THREE.Group(), body = piv(g, 0, o.legs ? o.legs : 0, 0), M1 = fMat(o.c), M2 = fMat(o.c2 || o.c);
  fm(fg('bbody' + o.s, () => new THREE.SphereGeometry(1, 12, 9).scale(o.s * 0.5, o.s * 0.46, o.s).translate(0, 0, 0.05 * o.s)), M1, body);
  if (o.chestC) fm(ell(o.s * 0.42, o.s * 0.36, o.s * 0.55), fMat(o.chestC), body, 0, -o.s * 0.1, -o.s * 0.4);
  const head = piv(body, 0, o.s * 0.42, -o.s * 0.85); fm(ell(o.s * 0.4, o.s * 0.4, o.s * 0.44, 10), fMat(o.headC || o.c), head);
  if (o.collar) fm(fg('collar' + o.s, () => new THREE.TorusGeometry(o.s * 0.3, o.s * 0.05, 5, 12)), fMat(o.collar), head, 0, -o.s * 0.3, o.s * 0.1, Math.PI / 2 - 0.4, 0, 0, false);
  fm(fg('beak' + o.s + (o.beak || 1), () => new THREE.ConeGeometry(o.s * 0.13, o.s * 0.6 * (o.beak || 1), 6).rotateX(-Math.PI / 2).translate(0, 0, -o.s * 0.3 * (o.beak || 1))), fMat(o.beakC || '#e8a23a'), head, 0, -o.s * 0.06, -o.s * 0.36);
  for (const sx of [-1, 1]) { fm(ell(o.s * 0.07, o.s * 0.07, o.s * 0.07, 6), fMat('#141210'), head, sx * o.s * 0.3, o.s * 0.1, -o.s * 0.2, 0, 0, 0, false); }
  const wings = [];
  for (const sx of [-1, 1]) {
    const w = piv(body, sx * o.s * 0.38, o.s * 0.18, -o.s * 0.1); w.userData.drop = o.s * 0.3;
    const sh = new THREE.Shape(); sh.moveTo(0, 0.35); sh.lineTo(sx * 1.5, 0.3); sh.lineTo(sx * 1.4, -0.5); sh.lineTo(0, -0.75); sh.closePath();
    fm(fg('wingA' + sx + o.s, () => new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).scale(o.s, o.s, o.s)), fMat(o.c2 || o.c, { side: THREE.DoubleSide }), w);
    const tip = new THREE.Shape(); tip.moveTo(sx * 1.45, 0.3); tip.lineTo(sx * 2.6, 0.05); tip.lineTo(sx * 2.3, -0.3); tip.lineTo(sx * 1.4, -0.5); tip.closePath();   // rémiges
    fm(fg('wingB' + sx + o.s, () => new THREE.ShapeGeometry(tip).rotateX(-Math.PI / 2).scale(o.s, o.s, o.s)), fMat(o.tipC || o.c2 || o.c, { side: THREE.DoubleSide }), w);
    wings.push(w);
  }
  const fan = new THREE.Shape(); fan.moveTo(0, 0); fan.lineTo(-0.35, 0.9); fan.quadraticCurveTo(0, 1.05, 0.35, 0.9); fan.closePath();
  fm(fg('btail' + o.s, () => new THREE.ShapeGeometry(fan).rotateX(Math.PI / 2).scale(o.s, o.s, o.s).translate(0, 0.02, o.s * 0.75)), fMat(o.tailC || o.c2 || o.c, { side: THREE.DoubleSide }), body);
  const legs = [];
  if (o.legs) for (const sx of [-1, 1]) { const p = piv(g, sx * o.s * 0.15, o.legs, 0.05); fm(limb(0.012, 0.01, o.legs, 4), fMat(o.legC || '#c8a060'), p); legs.push(p); }
  return { g, body, head, wings, legs, o };
}
// ── Petits modèles spécifiques
function rabbitModel(c = '#b8a088') {   // lapin : corps en œuf taillé, grandes oreilles, pattes arrière en coin, queue pompon
  const g = new THREE.Group(), body = piv(g, 0, 0.11, 0), cB = '#f0e8dc', kk = c + 'r';
  fm(lofted('rab' + kk, [{ z: -0.13, w: 0.05, h: 0.05, y: 0.02 }, { z: -0.08, w: 0.085, h: 0.085, y: 0.02 }, { z: 0.02, w: 0.1, h: 0.1, y: 0.01 }, { z: 0.11, w: 0.085, h: 0.09, y: 0 }, { z: 0.15, w: 0.04, h: 0.045, y: 0.01 }], 7, { c, cb: cB }), VC(), body);
  fm(ell(0.035, 0.035, 0.03, 6), fMat('#f6f2ea'), body, 0, 0.05, 0.15);
  const head = piv(body, 0, 0.08, -0.12);
  fm(lofted('rabh' + kk, [{ z: -0.08, w: 0.03, h: 0.03, y: -0.015, ct: '#d8c0b0' }, { z: -0.05, w: 0.055, h: 0.05, y: -0.005 }, { z: 0.0, w: 0.065, h: 0.065, y: 0.005 }, { z: 0.05, w: 0.04, h: 0.045, y: 0 }], 6, { c, cb: cB }), VC(), head);
  fm(ell(0.012, 0.008, 0.006, 6), fMat('#c87a7a'), head, 0, -0.012, -0.082);
  for (const sx of [-1, 1]) {
    const ea = piv(head, sx * 0.025, 0.045, 0.02); ea.rotation.set(0.25, 0, -sx * 0.18);
    fm(fg('rear2', () => new THREE.ConeGeometry(0.03, 0.16, 4).translate(0, 0.08, 0).scale(1, 1, 0.35)), fMat(c), ea);
    fm(fg('reari', () => new THREE.ConeGeometry(0.018, 0.12, 3).translate(0, 0.065, 0).scale(1, 1, 0.25)), fMat('#e8b8b0'), ea, 0, 0, -0.006, 0, 0, 0, false);
    fm(ell(0.011, 0.011, 0.011, 6), fMat('#141210'), head, sx * 0.05, 0.012, -0.03, 0, 0, 0, false);
  }
  const legs = [piv(g, -0.07, 0.07, 0.07), piv(g, 0.07, 0.07, 0.07)];
  for (const l of legs) { fm(fg('rhind', () => new THREE.BoxGeometry(0.05, 0.06, 0.1).translate(0, -0.01, 0)), fMat(c), l, 0, 0, 0, 0.3, 0, 0); fm(fg('rfoot', () => new THREE.BoxGeometry(0.035, 0.02, 0.1)), fMat(cB), l, 0, -0.06, -0.03); }
  for (const sx of [-1, 1]) fm(fg('rfront', () => new THREE.BoxGeometry(0.025, 0.07, 0.03)), fMat(c), body, sx * 0.045, -0.07, -0.08);
  return { g, body, head, legs };
}
function squirrelModel() {   // écureuil roux : corps taillé, oreilles à pinceaux, grande queue en panache qui s'enroule
  const g = new THREE.Group(), body = piv(g, 0, 0.07, 0), c = '#b4582c', cB = '#f2e2cc';
  fm(lofted('sqb', [{ z: -0.1, w: 0.035, h: 0.035, y: 0.02 }, { z: -0.06, w: 0.05, h: 0.055, y: 0.015 }, { z: 0.03, w: 0.055, h: 0.06, y: 0 }, { z: 0.09, w: 0.035, h: 0.04, y: 0.005 }], 6, { c, cb: cB }), VC(), body);
  const head = piv(body, 0, 0.04, -0.09);
  fm(lofted('sqh', [{ z: -0.06, w: 0.018, h: 0.018, y: -0.01 }, { z: -0.035, w: 0.036, h: 0.032, y: -0.003 }, { z: 0.0, w: 0.042, h: 0.042, y: 0.004 }, { z: 0.03, w: 0.025, h: 0.03, y: 0 }], 6, { c, cb: cB }), VC(), head);
  for (const sx of [-1, 1]) { fm(cone(0.014, 0.045, 4), fMat(c), head, sx * 0.022, 0.03, 0.005, 0, 0, -sx * 0.2); fm(cone(0.006, 0.02, 3), fMat('#5a2a14'), head, sx * 0.024, 0.07, 0.005); fm(ell(0.008, 0.008, 0.008, 6), fMat('#141210'), head, sx * 0.032, 0.012, -0.015, 0, 0, 0, false); }
  const tail = piv(body, 0, 0.02, 0.09); tail.rotation.x = -0.2;
  const curve = [[0, 0.03, 0.02, 0.035], [0, 0.09, 0.05, 0.045], [0, 0.16, 0.05, 0.05], [0, 0.21, 0.0, 0.045], [0, 0.22, -0.05, 0.035]];   // panache en S, touffes à facettes
  curve.forEach(([x, y, z, r], i) => fm(ell(r, r * 1.1, r, 6), fMat(i % 2 ? '#c4683a' : '#b85e30'), tail, x, y, z, i, i * 0.7, 0));
  for (const sx of [-1, 1]) fm(fg('sqleg', () => new THREE.BoxGeometry(0.02, 0.05, 0.06)), fMat(c), body, sx * 0.04, -0.045, 0.04, 0.4, 0, 0);
  return { g, body, head, tail };
}
function frogModel() {   // grenouille : corps plat taillé, gros yeux, pattes arrière repliées
  const g = new THREE.Group(), body = piv(g, 0, 0.025, 0);
  fm(lofted('frb', [{ z: -0.055, w: 0.025, h: 0.012, y: 0.0 }, { z: -0.03, w: 0.045, h: 0.022, y: 0.004 }, { z: 0.02, w: 0.05, h: 0.026, y: 0.006 }, { z: 0.055, w: 0.03, h: 0.018, y: 0.004 }], 6, { c: '#5a8a3a', cb: '#e8d890' }), VC(), body);
  for (const sx of [-1, 1]) {
    fm(ell(0.014, 0.013, 0.014, 6), fMat('#6a9a44'), body, sx * 0.025, 0.026, -0.025); fm(ell(0.009, 0.009, 0.006, 6), fMat('#141210'), body, sx * 0.03, 0.03, -0.034, 0, 0, 0, false);
    fm(fg('frth', () => new THREE.BoxGeometry(0.02, 0.016, 0.05)), fMat('#4e7a32'), body, sx * 0.05, -0.006, 0.035, 0, sx * 0.5, 0);
    fm(fg('frsh', () => new THREE.BoxGeometry(0.014, 0.012, 0.045)), fMat('#4e7a32'), body, sx * 0.065, -0.016, 0.01, 0, -sx * 0.4, 0);
    fm(fg('frft', () => new THREE.BoxGeometry(0.03, 0.005, 0.03)), fMat('#6a9a44'), body, sx * 0.06, -0.022, -0.012, 0, sx * 0.3, 0);
    fm(fg('frfr', () => new THREE.BoxGeometry(0.01, 0.025, 0.01)), fMat('#4e7a32'), body, sx * 0.03, -0.012, -0.035);
  }
  return { g, body };
}
function crabModel() {
  const g = new THREE.Group(), body = piv(g, 0, 0.04, 0), M = fMat('#d8643a');
  fm(ell(0.08, 0.03, 0.06), M, body);
  const legs = [];
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) { const p = piv(body, sx * 0.07, 0, -0.03 + i * 0.03); fm(fg('crl', () => new THREE.CylinderGeometry(0.006, 0.006, 0.08, 4).rotateZ(Math.PI / 2).translate(0.04, -0.015, 0)), M, p, 0, 0, 0, 0, sx > 0 ? 0 : Math.PI, 0.5, false); legs.push(p); }
    const cl = piv(body, sx * 0.05, 0.01, -0.06); fm(ell(0.025, 0.018, 0.03), fMat('#e8784a'), cl); legs.push(cl);
    fm(ell(0.008, 0.02, 0.008, 5), fMat('#1a1614'), body, sx * 0.025, 0.035, -0.04, 0, 0, 0, false);
  }
  return { g, body, legs };
}
function butterflyModel(c) {
  const g = new THREE.Group(), body = piv(g, 0, 0, 0); fm(ell(0.008, 0.008, 0.035, 5), fMat('#2a2420'), body, 0, 0, 0, 0, 0, 0, false);
  const wings = [];
  for (const sx of [-1, 1]) { const w = piv(body, 0, 0, 0); const sh = new THREE.Shape(); sh.moveTo(0, 0.02); sh.bezierCurveTo(sx * 0.06, 0.07, sx * 0.09, 0.0, sx * 0.05, -0.02); sh.bezierCurveTo(sx * 0.07, -0.06, sx * 0.02, -0.06, 0, -0.02); fm(fg('bfw' + sx, () => new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2)), fMat(c, { side: THREE.DoubleSide }), w, 0, 0, 0, 0, 0, 0, false); wings.push(w); }
  return { g, body, wings };
}
function marmotModel() {   // marmotte : poire dressée taillée à facettes, museau clair, petites pattes
  const g = new THREE.Group(), body = piv(g, 0, 0.0, 0), c = '#8a6a48', cB = '#c8a880';
  fm(fg('mrb2', () => loft([{ z: 0.0, w: 0.07, h: 0.06, y: 0 }, { z: 0.08, w: 0.1, h: 0.085, y: 0 }, { z: 0.18, w: 0.09, h: 0.08, y: 0 }, { z: 0.26, w: 0.06, h: 0.055, y: 0 }], 7, { c, cb: cB }).rotateX(-Math.PI / 2)), VC(), body);
  const head = piv(body, 0, 0.29, -0.01);
  fm(lofted('mrh', [{ z: -0.07, w: 0.03, h: 0.022, y: -0.012, ct: '#c8b090', cb: '#c8b090' }, { z: -0.04, w: 0.05, h: 0.04, y: -0.004 }, { z: 0.01, w: 0.06, h: 0.055, y: 0.004 }, { z: 0.045, w: 0.04, h: 0.04, y: 0 }], 6, { c: '#6a5038', cb: c }), VC(), head);
  for (const sx of [-1, 1]) { fm(ell(0.009, 0.009, 0.009, 6), fMat('#141210'), head, sx * 0.04, 0.015, -0.03, 0, 0, 0, false); fm(ell(0.016, 0.014, 0.008, 6), fMat('#6a5038'), head, sx * 0.045, 0.045, 0.02); fm(fg('mrpaw', () => new THREE.BoxGeometry(0.022, 0.05, 0.025)), fMat('#5a4430'), body, sx * 0.05, 0.2, -0.07, 0.6, 0, 0); }
  fm(cone(0.03, 0.1, 4), fMat('#4a3a2a'), body, 0, 0.03, 0.08, -2.2, 0, 0);
  return { g, body, head };
}
function heronModel() {
  const g = new THREE.Group(), body = piv(g, 0, 0.75, 0), M = fMat('#9aa0a6'), W = fMat('#e8e8e2');
  fm(ell(0.11, 0.12, 0.24), M, body, 0, 0, 0, -0.35);
  const neck = piv(body, 0, 0.08, -0.16); neck.rotation.x = -0.25; fm(upc(0.028, 0.022, 0.36), W, neck);
  const head = piv(neck, 0, 0.36, 0); fm(ell(0.04, 0.04, 0.06), W, head); fm(fg('hbeak', () => new THREE.ConeGeometry(0.018, 0.2, 5).rotateX(-Math.PI / 2).translate(0, 0, -0.13)), fMat('#d8a83a'), head);
  fm(fg('hcrest', () => new THREE.BoxGeometry(0.008, 0.008, 0.12).translate(0, 0.03, 0.08)), fMat('#2a2a30'), head);
  const legs = []; for (const sx of [-1, 1]) { const p = piv(g, sx * 0.04, 0.72, 0.04); fm(limb(0.01, 0.008, 0.72, 4), fMat('#7a6a40'), p); legs.push(p); }
  return { g, body, neck, head, legs };
}
function dolphinModel() {   // dauphin : fuseau taillé, dos gris, ventre clair, rostre, aileron, nageoires, caudale
  const g = new THREE.Group(), body = piv(g, 0, 0, 0), top = '#5a6a7a', bel = '#dfe3e6';
  fm(lofted('dlb2', [{ z: -1.0, w: 0.05, h: 0.045, y: -0.04 }, { z: -0.82, w: 0.07, h: 0.06, y: -0.03 }, { z: -0.7, w: 0.14, h: 0.15, y: 0.02 }, { z: -0.35, w: 0.22, h: 0.21, y: 0.02 }, { z: 0.1, w: 0.2, h: 0.19, y: 0.02 }, { z: 0.5, w: 0.11, h: 0.11, y: 0.03 }, { z: 0.82, w: 0.045, h: 0.05, y: 0.03 }], 8, { c: top, cb: bel }), VC(), body);
  const fin = new THREE.Shape(); fin.moveTo(0, 0); fin.lineTo(0.28, 0); fin.quadraticCurveTo(0.1, 0.12, -0.02, 0.3); fin.closePath();
  fm(fg('dlfin', () => new THREE.ExtrudeGeometry(fin, { depth: 0.03, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-0.015, 0.17, 0.1)), fMat(top), body);
  for (const sx of [-1, 1]) fm(fg('dlfl' + sx, () => { const f = new THREE.Shape(); f.moveTo(0, 0); f.lineTo(sx * 0.25, -0.1); f.lineTo(sx * 0.18, 0.05); f.closePath(); return new THREE.ExtrudeGeometry(f, { depth: 0.02, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(sx * 0.12, -0.1, -0.35); }), fMat(top), body);
  const tail = piv(body, 0, 0.03, 0.8);
  fm(fg('dlfluke', () => { const f = new THREE.Shape(); f.moveTo(0, 0); f.lineTo(0.3, 0.18); f.lineTo(0.18, 0.02); f.lineTo(0, 0.1); f.lineTo(-0.18, 0.02); f.lineTo(-0.3, 0.18); f.closePath(); return new THREE.ExtrudeGeometry(f, { depth: 0.02, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, 0.01, 0); }), fMat(top), tail);
  for (const sx of [-1, 1]) fm(ell(0.014, 0.014, 0.014, 6), fMat('#141210'), body, sx * 0.1, 0.03, -0.68, 0, 0, 0, false);
  return { g, body, tail };
}
function duckModel(male) {   // colvert : coque de bateau taillée, tête à facettes, bec plat, ailes repliées, queue relevée
  const g = new THREE.Group(), body = piv(g, 0, 0.02, 0), top = male ? '#a8a4a0' : '#8a6a4a', chest = male ? '#7a4a34' : '#9a7a58', head = male ? '#2f6a3a' : '#8a6a4a';
  fm(lofted('dkb' + male, [{ z: -0.13, w: 0.05, h: 0.045, y: 0.03, ct: chest, cb: chest }, { z: -0.09, w: 0.085, h: 0.07, y: 0.025, ct: chest, cb: chest }, { z: 0.0, w: 0.095, h: 0.065, y: 0.02 }, { z: 0.09, w: 0.075, h: 0.055, y: 0.03 }, { z: 0.15, w: 0.03, h: 0.03, y: 0.06, ct: male ? '#2a2a2e' : top, cb: male ? '#2a2a2e' : top }], 7, { c: top, cb: male ? '#e8e4dc' : '#b89a78' }), VC(), body);
  const hd = piv(body, 0, 0.1, -0.11);
  fm(fg('dkneck' + male, () => new THREE.CylinderGeometry(0.025, 0.035, 0.07, 6).translate(0, -0.03, 0)), fMat(head), hd);
  fm(ell(0.04, 0.038, 0.048, 6), fMat(head), hd, 0, 0.01, 0);
  if (male) fm(fg('dkcol', () => new THREE.CylinderGeometry(0.03, 0.03, 0.008, 6)), fMat('#f4f0e8'), hd, 0, -0.035, 0.005);
  fm(fg('dkbill', () => new THREE.BoxGeometry(0.03, 0.012, 0.06).translate(0, 0, -0.03)), fMat(male ? '#e8c23a' : '#c88a3a'), hd, 0, -0.005, -0.04, 0.12, 0, 0);
  for (const sx of [-1, 1]) {
    fm(ell(0.007, 0.007, 0.007, 6), fMat('#141210'), hd, sx * 0.032, 0.015, -0.015, 0, 0, 0, false);
    fm(fg('dkwing' + sx, () => new THREE.BoxGeometry(0.02, 0.05, 0.16).translate(0, 0, 0.02)), fMat(male ? '#8a8682' : '#7a5c40'), body, sx * 0.085, 0.04, 0.02, 0.1, sx * -0.12, 0);
    fm(fg('dkspec', () => new THREE.BoxGeometry(0.004, 0.018, 0.05)), fMat('#3a4a9a'), body, sx * 0.097, 0.03, 0.04, 0.1, sx * -0.12, 0);
  }
  return { g, body, head: hd, wings: [], legs: [] };
}
// ══ Faune, deuxième vague : modèles ══════════════════════════════════════════════════════════════════════════
// tube à facettes le long d'une polyligne (cornes, bois, cous), fusionné et mis en cache
const tubeGeo = (key, pts, r0, r1, seg = 5) => fg('tube' + key, () => {
  const parts = [], n = pts.length - 1;
  for (let i = 0; i < n; i++) parts.push(cylBetween(pts[i], pts[i + 1], lerp(r0, r1, i / n), lerp(r0, r1, (i + 1) / n), col('#ffffff'), seg));
  for (let i = 1; i < n; i++) parts.push(colorize(new THREE.IcosahedronGeometry(lerp(r0, r1, i / n), 0).translate(pts[i].x, pts[i].y, pts[i].z), col('#ffffff')));   // rotules : pas de jour aux coudes
  parts.push(colorize(new THREE.IcosahedronGeometry(r1 * 1.05, 0).translate(pts[n].x, pts[n].y, pts[n].z), col('#ffffff')));
  return mergeNI(parts);
});
const flatShape = (key, pts, opt = {}) => fg('fs' + key, () => { const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]); sh.closePath(); const g = opt.depth ? new THREE.ExtrudeGeometry(sh, { depth: opt.depth, bevelEnabled: false }).translate(0, 0, -opt.depth / 2) : new THREE.ShapeGeometry(sh); return g.rotateX(-Math.PI / 2); });   // plaque horizontale (y du tracé → avant)
// replie les ailes d'un oiseau le long du dos (k = 1) ou les déploie (k = 0)
function foldWings(m, k) {   // ordre YXZ : battement (z), puis roulis autour de l'envergure (x) qui rabat l'aile le long du flanc, puis repli vers l'arrière (y)
  m.wings.forEach((w, i) => { const sx = i ? 1 : -1, u = w.userData; if (u.y0 === undefined) u.y0 = w.position.y; w.position.y = u.y0 - k * (u.drop || 0); w.rotation.order = 'YXZ'; w.rotation.x = 1.3 * k; w.rotation.y = -sx * 1.45 * k; w.scale.x = lerp(1, 0.4, k); if (k > 0.5) w.rotation.z = -sx * 0.08; });
}
// bois palmés de l'élan : merrain court, puis une large palette dentelée, relevée en coupe
function palmAntler(head, sx, s = 1) {
  const M = fMat('#d6c6a2'), a = piv(head, sx * 0.07 * s, 0.11 * s, 0.05 * s);
  fm(tubeGeo('mbeam' + sx + s, [V(0, 0, 0), V(sx * 0.1 * s, 0.035 * s, 0.01 * s), V(sx * 0.19 * s, 0.07 * s, 0)], 0.03 * s, 0.026 * s, 6), M, a);
  fm(fg('mpalm' + sx + s, () => {
    const P = [[0, -0.05]], N = 15;
    for (let i = 0; i <= N; i++) { const u = i / N, ang = lerp(-1.35, 1.25, u), base = 0.12 + 0.2 * Math.sin(Math.PI * Math.min(1, u * 1.25)), r = i % 2 ? base * 0.8 : base + 0.07; P.push([Math.cos(ang) * r, Math.sin(ang) * r]); }
    P.push([0, 0.045]);
    const sh = new THREE.Shape(); sh.moveTo(sx * P[0][0], P[0][1]); P.slice(1).forEach(([x, y]) => sh.lineTo(sx * x, y)); sh.closePath();
    return new THREE.ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: false }).translate(0, 0, -0.011).rotateX(-Math.PI / 2).rotateZ(sx * 0.55).scale(s, s, s).translate(sx * 0.18 * s, 0.07 * s, 0);
  }), M, a);
  return a;
}
// cornes : lyre (gazelle), recourbées (chèvre), enroulées (mouflon)
function hornPts(kind, sx) {
  const pts = [];
  if (kind === 'lyre') for (let i = 0; i <= 7; i++) { const u = i / 7; pts.push(V(sx * (0.012 + 0.04 * Math.sin(u * 2.4)), 0.25 * u, 0.1 * Math.sin(u * 2.3) - 0.035 * u * u)); }
  else if (kind === 'goat') for (let i = 0; i <= 6; i++) { const u = i / 6; pts.push(V(sx * 0.03 * u, 0.11 * Math.sin(u * 1.5), 0.13 * (1 - Math.cos(u * 1.7)))); }
  else for (let i = 0; i <= 16; i++) { const u = i / 16, a = u * Math.PI * 1.7, r = 0.12 * (1 - 0.32 * u); pts.push(V(sx * 0.1 * u, r * Math.sin(a) * 0.95, r * (1 - Math.cos(a)))); }   // spirale autour de l'oreille
  return pts;
}
function addHorns(m, kind, c, r0, r1, at) { for (const sx of [-1, 1]) fm(tubeGeo('h' + kind + sx, hornPts(kind, sx), r0, r1, 6), fMat(c), m.head, sx * at[0], at[1], at[2]); }
// ── Singe : assis sur une branche, longs bras, face claire, queue qui s'enroule
function monkeyModel(c = '#5a3e2a', face = '#d8b89a') {
  const g = new THREE.Group(), body = piv(g, 0, 0.02, 0), cB = '#8a6a4e', k = c + face;
  fm(fg('mkb' + k, () => loft([{ z: 0, w: 0.075, h: 0.065, y: 0 }, { z: 0.08, w: 0.09, h: 0.075, y: 0.006 }, { z: 0.17, w: 0.085, h: 0.068, y: 0.01 }, { z: 0.25, w: 0.055, h: 0.05, y: 0.004 }], 7, { c: cB, cb: c }).rotateX(-Math.PI / 2)), VC(), body);
  const head = piv(body, 0, 0.3, -0.01), Mf = fMat(face), Mc = fMat(c);
  fm(ell(0.068, 0.066, 0.062, 10), Mc, head);
  fm(ell(0.052, 0.056, 0.026, 6), Mf, head, 0, -0.006, -0.046);   // masque
  fm(ell(0.034, 0.024, 0.024, 6), Mf, head, 0, -0.03, -0.066);    // museau
  fm(ell(0.012, 0.006, 0.004, 6), fMat('#3a2a22'), head, 0, -0.026, -0.09, 0, 0, 0, false);
  for (const sx of [-1, 1]) {
    fm(ell(0.01, 0.01, 0.008, 6), fMat('#141210'), head, sx * 0.022, 0.012, -0.068, 0, 0, 0, false);
    fm(ell(0.004, 0.004, 0.003, 6), fMat('#f4f4f0'), head, sx * 0.025, 0.016, -0.075, 0, 0, 0, false);
    fm(ell(0.02, 0.024, 0.008, 6), Mf, head, sx * 0.066, 0.008, 0.0, 0, sx * 0.4, 0);   // oreilles
  }
  fm(ell(0.05, 0.022, 0.05, 6), Mc, head, 0, 0.055, 0.008);   // calotte
  const arms = [], fore = [], legs = [];
  for (const sx of [-1, 1]) {
    const sh = piv(body, sx * 0.08, 0.22, -0.005); sh.rotation.set(0.55, 0, sx * 0.12);
    fm(limb(0.022, 0.018, 0.15, 5), Mc, sh);
    const el = piv(sh, 0, -0.15, 0); el.rotation.x = 0.6; fm(limb(0.018, 0.015, 0.14, 5), Mc, el); fm(ell(0.018, 0.022, 0.014, 6), Mf, el, 0, -0.15, 0);
    arms.push(sh); fore.push(el);
    const hp = piv(body, sx * 0.055, 0.03, -0.02); hp.rotation.x = 1.45;
    fm(limb(0.028, 0.022, 0.14, 5), Mc, hp);
    const kn = piv(hp, 0, -0.14, 0); kn.rotation.x = -1.45; fm(limb(0.02, 0.017, 0.13, 5), Mc, kn); fm(ell(0.02, 0.012, 0.03, 6), Mf, kn, 0, -0.135, -0.012);
    legs.push(hp);
  }
  const tail = []; let p = piv(body, 0, 0.03, 0.055); p.rotation.x = -0.35;
  for (let i = 0; i < 9; i++) { fm(limb(0.014 - i * 0.001, 0.013 - i * 0.001, 0.075, 5), Mc, p); tail.push(p); p = piv(p, 0, -0.07, 0); }
  return { g, body, head, arms, fore, legs, tail };
}
// ── Grand échassier : corps en goutte, cou en deux segments (S), ailes repliées qui s'ouvrent, longues pattes fines
function waderModel(o) {
  const s = o.s, g = new THREE.Group(), body = piv(g, 0, o.leg * s, 0), k = JSON.stringify(o);
  body.rotation.x = o.tilt || 0;
  fm(lofted('wd' + k, [{ z: -0.2 * s, w: 0.06 * s, h: 0.06 * s, y: 0.03 * s }, { z: -0.1 * s, w: 0.12 * s, h: 0.115 * s, y: 0.012 * s }, { z: 0.08 * s, w: 0.12 * s, h: 0.11 * s, y: 0 }, { z: 0.24 * s, w: 0.06 * s, h: 0.05 * s, y: -0.015 * s, ct: o.tailC || o.c, cb: o.tailC || o.c }], 7, { c: o.c, cb: o.cB || o.c }), VC(), body);
  if (o.bustle) fm(fg('wdb' + s, () => new THREE.ConeGeometry(0.075 * s, 0.24 * s, 6).translate(0, 0.12 * s, 0).scale(1.3, 1, 0.7)), fMat(o.bustle), body, 0, 0.02 * s, 0.16 * s, 2.05, 0, 0);   // « tournure » de plumes noires (grue)
  const wings = [];
  for (const sx of [-1, 1]) {
    const w = piv(body, sx * 0.1 * s, 0.07 * s, -0.08 * s), ws = 0.4 * s; w.userData.drop = 0.3 * ws;
    fm(flatShape('wdwA' + sx + ws, [[0, 0.35], [sx * 1.5, 0.3], [sx * 1.4, -0.5], [0, -0.75]].map(([x, y]) => [x * ws, y * ws])), fMat(o.wingC || o.c, { side: THREE.DoubleSide }), w);
    fm(flatShape('wdwB' + sx + ws, [[sx * 1.45, 0.3], [sx * 2.6, 0.05], [sx * 2.35, -0.35], [sx * 1.4, -0.5]].map(([x, y]) => [x * ws, y * ws])), fMat(o.tipC || o.wingC || o.c, { side: THREE.DoubleSide }), w);
    if (o.second) fm(flatShape('wdwC' + sx + ws, [[sx * 0.2, -0.55], [sx * 1.4, -0.45], [sx * 1.3, -0.85], [sx * 0.2, -0.9]].map(([x, y]) => [x * ws, y * ws])), fMat(o.second, { side: THREE.DoubleSide }), w, 0, -0.003, 0);   // rémiges secondaires
    wings.push(w);
  }
  const neck = piv(body, 0, 0.07 * s, -0.17 * s); neck.rotation.x = o.neckA;
  fm(upc(0.04 * s, 0.03 * s, o.n1 * s, 6), fMat(o.neckC || o.c), neck);
  const neck2 = piv(neck, 0, o.n1 * s, 0); neck2.rotation.x = o.neck2A;
  fm(upc(0.03 * s, 0.024 * s, o.n2 * s, 6), fMat(o.neck2C || o.neckC || o.c), neck2);
  const head = piv(neck2, 0, o.n2 * s, 0); head.rotation.x = -(o.neckA + o.neck2A) + (o.headA || 0);
  fm(ell(0.035 * s, 0.038 * s, 0.05 * s, 10), fMat(o.headC || o.neck2C || o.c), head);
  if (o.crown) fm(ell(0.024 * s, 0.012 * s, 0.026 * s, 6), fMat(o.crown), head, 0, 0.034 * s, 0.004 * s, 0, 0, 0, false);
  if (o.cheek) for (const sx of [-1, 1]) fm(ell(0.008 * s, 0.024 * s, 0.03 * s, 6), fMat(o.cheek), head, sx * 0.03 * s, -0.004 * s, 0.012 * s, 0, 0, 0, false);
  fm(fg('wdbk' + s + o.beak, () => new THREE.ConeGeometry(0.016 * s, o.beak * s, 5).rotateX(-Math.PI / 2).translate(0, 0, -o.beak * s / 2)), fMat(o.beakC), head, 0, -0.008 * s, -0.035 * s);
  for (const sx of [-1, 1]) fm(ell(0.008 * s, 0.008 * s, 0.008 * s, 6), fMat(o.eyeC || '#141210'), head, sx * 0.029 * s, 0.01 * s, -0.018 * s, 0, 0, 0, false);
  if (o.plume) fm(fg('wdpl' + s, () => new THREE.BoxGeometry(0.004 * s, 0.004 * s, 0.14 * s).translate(0, 0, 0.07 * s)), fMat(o.plume), head, 0, 0.02 * s, 0.03 * s, 0.35, 0, 0);
  const legs = [], Ml = fMat(o.legC), L = o.leg * s;
  for (const sx of [-1, 1]) {
    const p = piv(g, sx * 0.045 * s, L, 0.03 * s);
    fm(limb(0.012 * s, 0.009 * s, L * 0.5, 4), Ml, p);
    const kn = piv(p, 0, -L * 0.5, 0); fm(ell(0.012 * s, 0.012 * s, 0.012 * s, 6), Ml, kn, 0, 0, 0, 0, 0, 0, false);
    fm(limb(0.009 * s, 0.008 * s, L * 0.5, 4), Ml, kn);
    for (const a of [-0.5, 0, 0.5]) fm(fg('wdtoe' + s, () => new THREE.BoxGeometry(0.008 * s, 0.006 * s, 0.07 * s).translate(0, 0, -0.03 * s)), fMat(o.footC || o.legC), kn, 0, -L * 0.5 + 0.003, 0, 0, a, 0, false);
    legs.push(p);
  }
  return { g, body, neck, neck2, head, wings, legs, o };
}
// ── Cygne : coque de bateau, ailes relevées, cou en S d'une pièce, bec orange à tubercule noir
function swanModel() {
  const g = new THREE.Group(), body = piv(g, 0, 0.03, 0), W = '#f6f4ee', MW = fMat(W);
  fm(lofted('swb', [{ z: -0.3, w: 0.09, h: 0.07, y: 0.06 }, { z: -0.2, w: 0.19, h: 0.13, y: 0.05 }, { z: 0.04, w: 0.23, h: 0.14, ht: 0.2, y: 0.05 }, { z: 0.27, w: 0.17, h: 0.11, ht: 0.17, y: 0.08 }, { z: 0.42, w: 0.05, h: 0.05, y: 0.17 }], 8, { c: W, cb: '#e2ded4' }), VC(), body);
  for (const sx of [-1, 1]) fm(ell(0.07, 0.055, 0.26, 6), MW, body, sx * 0.13, 0.17, 0.1, -0.22, 0, sx * 0.28);   // ailes arquées
  fm(tubeGeo('swneck', [V(0, 0.12, -0.2), V(0, 0.27, -0.31), V(0, 0.42, -0.31), V(0, 0.54, -0.25), V(0, 0.6, -0.19)], 0.055, 0.034, 7), MW, body);
  const head = piv(body, 0, 0.6, -0.19);
  fm(ell(0.04, 0.042, 0.06, 10), MW, head, 0, 0, -0.03);
  fm(fg('swbill', () => new THREE.ConeGeometry(0.022, 0.1, 6).rotateX(-Math.PI / 2 - 0.35).translate(0, -0.02, -0.1)), fMat('#e8782e'), head);
  fm(ell(0.016, 0.014, 0.014, 6), fMat('#1a1816'), head, 0, 0.002, -0.07, 0, 0, 0, false);   // tubercule
  for (const sx of [-1, 1]) fm(ell(0.012, 0.018, 0.022, 6), fMat('#1a1816'), head, sx * 0.03, -0.004, -0.06, 0, 0, 0, false);   // masque noir + œil
  return { g, body, head, wings: [], legs: [] };
}
// ── Truite : fuseau argenté et vert, bande rosée, nageoires, queue fourchue
function troutModel() {
  const g = new THREE.Group(), body = piv(g, 0, 0, 0);
  fm(lofted('trout', [{ z: -0.17, w: 0.012, h: 0.014, y: -0.004 }, { z: -0.12, w: 0.027, h: 0.032, y: 0 }, { z: -0.02, w: 0.034, h: 0.044, y: 0.004 }, { z: 0.08, w: 0.025, h: 0.032, y: 0.002 }, { z: 0.15, w: 0.009, h: 0.014, y: 0 }], 7, { c: '#4e6a52', cb: '#ece8dc' }), VC(), body);
  for (const sx of [-1, 1]) { fm(ell(0.004, 0.011, 0.1, 6), fMat('#d88a8e'), body, sx * 0.03, -0.002, -0.01, 0, 0, 0, false); fm(ell(0.008, 0.008, 0.005, 6), fMat('#141210'), body, sx * 0.018, 0.006, -0.135, 0, 0, 0, false); }
  fm(flatShape('trdor', [[0, 0], [0, 0.06], [0.04, 0.03]], { depth: 0.004 }), fMat('#3e5a42'), body, 0, 0.04, -0.02, 0, 0, Math.PI / 2);
  const tail = piv(body, 0, 0, 0.145);
  fm(flatShape('trtail', [[0, 0.01], [0.05, -0.05], [0.015, -0.03], [0, -0.04], [-0.015, -0.03], [-0.05, -0.05]], { depth: 0.004 }), fMat('#4e6a52'), tail, 0, 0, 0, 0, 0, Math.PI / 2);
  return { g, body, tail };
}
// ── Libellule : thorax, gros yeux, abdomen fin coloré, deux paires d'ailes translucides
function dragonflyModel(c = '#2a8ad8') {
  const g = new THREE.Group(), body = piv(g, 0, 0, 0), s = 1.5, MW = fMat('#dcecf1', { transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false });
  fm(ell(0.009 * s, 0.009 * s, 0.013 * s, 6), fMat('#2e4a5e'), body, 0, 0, -0.012 * s, 0, 0, 0, false);
  for (const sx of [-1, 1]) fm(ell(0.0075 * s, 0.0075 * s, 0.0075 * s, 6), fMat('#2a5a7a'), body, sx * 0.0055 * s, 0.002 * s, -0.026 * s, 0, 0, 0, false);
  fm(fg('dfab' + c, () => new THREE.CylinderGeometry(0.0028 * s, 0.0045 * s, 0.062 * s, 5).rotateX(Math.PI / 2).translate(0, 0, 0.03 * s)), fMat(c), body, 0, 0, 0, 0, 0, 0, false);
  const wings = [];
  for (const [z, L] of [[-0.016, 0.048], [-0.006, 0.044]]) for (const sx of [-1, 1]) {
    const w = piv(body, 0, 0.006 * s, z * s), pts = [];
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; pts.push([sx * (L / 2 + Math.cos(a) * L / 2) * s, Math.sin(a) * 0.0065 * s]); }
    fm(flatShape('dfw' + sx + L, pts), MW, w, 0, 0, 0, 0, 0, 0, false); wings.push(w);
  }
  return { g, body, wings };
}
// ── Chauve-souris : petit corps velu, oreilles, ailes membraneuses festonnées
function batModel() {
  const g = new THREE.Group(), body = piv(g, 0, 0, 0), M = fMat('#4a3a32');
  fm(ell(0.026, 0.024, 0.048, 6), M, body);
  fm(ell(0.02, 0.019, 0.02, 6), fMat('#3a2e28'), body, 0, 0.008, -0.05);
  for (const sx of [-1, 1]) fm(cone(0.009, 0.026, 4), fMat('#3a2e28'), body, sx * 0.011, 0.02, -0.05, -0.2, 0, -sx * 0.3, false);
  const wings = [];
  for (const sx of [-1, 1]) { const w = piv(body, sx * 0.018, 0.006, -0.012); fm(flatShape('batw' + sx, [[0, 0.03], [sx * 0.09, 0.05], [sx * 0.18, 0.025], [sx * 0.155, -0.02], [sx * 0.125, -0.005], [sx * 0.1, -0.05], [sx * 0.07, -0.03], [sx * 0.045, -0.06], [0, -0.045]]), fMat('#2e2420', { side: THREE.DoubleSide }), w, 0, 0, 0, 0, 0, 0, false); wings.push(w); }
  return { g, body, wings };
}
// ── Morpho : grandes ailes bleu électrique bordées de noir
function morphoModel() {
  const g = new THREE.Group(), body = piv(g, 0, 0, 0), s = 1.7; fm(ell(0.008 * s, 0.008 * s, 0.035 * s, 5), fMat('#1e1a16'), body, 0, 0, 0, 0, 0, 0, false);
  const wings = [];
  for (const sx of [-1, 1]) {
    const w = piv(body, 0, 0, 0), path = k => { const sh = new THREE.Shape(), X = v => sx * v * s * k, Y = v => v * s * k; sh.moveTo(X(0), Y(0.02)); sh.bezierCurveTo(X(0.06), Y(0.075), X(0.095), Y(0.0), X(0.05), Y(-0.02)); sh.bezierCurveTo(X(0.07), Y(-0.06), X(0.02), Y(-0.06), X(0), Y(-0.02)); return sh; };
    fm(fg('mpw' + sx, () => new THREE.ShapeGeometry(path(1)).rotateX(-Math.PI / 2)), fMat('#16141a', { side: THREE.DoubleSide }), w, 0, 0, 0, 0, 0, 0, false);
    fm(fg('mpwi' + sx, () => new THREE.ShapeGeometry(path(0.8)).rotateX(-Math.PI / 2).translate(sx * 0.009 * s, 0.0015, 0.0)), fMat('#2a86ff', { side: THREE.DoubleSide, emissive: '#0a2a80' }), w, 0, 0, 0, 0, 0, 0, false);
    wings.push(w);
  }
  return { g, body, wings };
}
// ── Phoque veau-marin : fuseau gris tacheté, tête ronde, grands yeux, nageoires
function sealModel(c = '#8e8c86') {
  const g = new THREE.Group(), body = piv(g, 0, 0.17, 0), cB = '#cfc8b8', Mc = fMat(c);
  fm(lofted('seal' + c, [{ z: -0.4, w: 0.08, h: 0.08, y: 0.02 }, { z: -0.3, w: 0.15, h: 0.14, y: 0.01 }, { z: -0.05, w: 0.21, h: 0.18, y: 0 }, { z: 0.2, w: 0.17, h: 0.14, y: -0.02 }, { z: 0.38, w: 0.08, h: 0.07, y: -0.04 }, { z: 0.48, w: 0.04, h: 0.04, y: -0.05 }], 8, { c, cb: cB }), VC(), body);
  for (const [x, y, z] of [[0.08, 0.15, -0.1], [-0.1, 0.13, 0.05], [0.05, 0.14, 0.12], [-0.04, 0.17, -0.2], [0.11, 0.1, 0.22], [-0.12, 0.07, -0.25]]) fm(ell(0.025, 0.006, 0.02, 6), fMat('#5a5650'), body, x, y, z, 0, R(0, 3), 0, false);
  const head = piv(body, 0, 0.03, -0.38); head.rotation.x = 0.15;
  fm(ell(0.1, 0.095, 0.11, 10), Mc, head, 0, 0.03, -0.04);
  fm(ell(0.06, 0.05, 0.06, 6), fMat('#a8a296'), head, 0, 0.0, -0.13);
  fm(ell(0.022, 0.016, 0.01, 6), fMat('#1e1a18'), head, 0, 0.012, -0.19, 0, 0, 0, false);
  for (const sx of [-1, 1]) { fm(ell(0.022, 0.022, 0.016, 6), fMat('#141210'), head, sx * 0.055, 0.055, -0.11, 0, 0, 0, false); fm(ell(0.007, 0.007, 0.004, 6), fMat('#f4f4f0'), head, sx * 0.06, 0.064, -0.124, 0, 0, 0, false); }
  const fl = [];
  for (const sx of [-1, 1]) { const f = piv(body, sx * 0.17, -0.11, -0.2); f.rotation.set(0.3, 0, sx * 0.5); fm(fg('sealfl', () => new THREE.BoxGeometry(0.035, 0.12, 0.07).translate(0, -0.05, 0)), Mc, f); fl.push(f); }
  const tail = piv(body, 0, -0.04, 0.46);
  for (const sx of [-1, 1]) fm(flatShape('sealt' + sx, [[0, 0], [sx * 0.08, -0.14], [sx * 0.02, -0.16]], { depth: 0.015 }), fMat('#6e6a64'), tail, 0, 0, 0, 0, 0, 0);
  return { g, body, head, tail, fl };
}
// ── Tortue marine : carapace en dôme à écailles hexagonales, plastron clair, longues nageoires avant
function turtleModel() {
  const g = new THREE.Group(), body = piv(g, 0, 0, 0), Ms = fMat('#7a6440'), Mk = fMat('#8a7c54');
  fm(fg('tshell', () => new THREE.IcosahedronGeometry(1, 1).scale(0.26, 0.11, 0.34)), Ms, body, 0, 0.03, 0);
  fm(ell(0.24, 0.045, 0.31, 6), fMat('#e4d4a4'), body, 0, -0.01, 0);
  for (const [x, z] of [[0, -0.15], [0, 0], [0, 0.15], [-0.13, -0.07], [0.13, -0.07], [-0.13, 0.08], [0.13, 0.08]]) {
    const e = 1 - (x / 0.27) ** 2 - (z / 0.35) ** 2, y = 0.03 + 0.11 * Math.sqrt(Math.max(0.02, e));
    fm(fg('tscute', () => new THREE.CylinderGeometry(0.068, 0.072, 0.018, 6)), fMat('#5a4a2e'), body, x, y - 0.004, z, (z / 0.34) * 0.75, 0, -(x / 0.26) * 0.75);
  }
  const head = piv(body, 0, 0.0, -0.32);
  fm(ell(0.055, 0.048, 0.075, 6), Mk, head, 0, 0.01, -0.05);
  for (const sx of [-1, 1]) fm(ell(0.012, 0.012, 0.012, 6), fMat('#141210'), head, sx * 0.04, 0.025, -0.08, 0, 0, 0, false);
  const fl = [], rl = [];
  for (const sx of [-1, 1]) {
    const f = piv(body, sx * 0.19, -0.005, -0.17); fm(flatShape('tfl' + sx, [[0, 0.04], [sx * 0.34, -0.1], [sx * 0.32, -0.16], [0, -0.05]], { depth: 0.014 }), Mk, f); fl.push(f);
    const r = piv(body, sx * 0.13, -0.005, 0.27); fm(flatShape('trl' + sx, [[0, 0.02], [sx * 0.12, -0.08], [sx * 0.05, -0.12], [0, -0.04]], { depth: 0.012 }), Mk, r); rl.push(r);
  }
  return { g, body, head, fl, rl };
}
// ── Raie léopard : losange aplati, ailes en deux segments qui ondulent, longue queue fouet, dos tacheté
function rayModel() {
  const g = new THREE.Group(), body = piv(g, 0, 0, 0), top = '#262c34', Mt = fMat(top, { side: THREE.DoubleSide }), Mdot = fMat('#f4f6f2');
  fm(lofted('raybody', [{ z: -0.34, w: 0.05, h: 0.03, y: 0 }, { z: -0.24, w: 0.11, h: 0.06, y: 0.01 }, { z: -0.04, w: 0.15, h: 0.065, y: 0.012 }, { z: 0.16, w: 0.1, h: 0.04, y: 0.005 }, { z: 0.26, w: 0.03, h: 0.02, y: 0 }], 7, { c: top, cb: '#e8ecee' }), VC(), body);
  const wings = [];
  for (const sx of [-1, 1]) {
    const inn = piv(body, sx * 0.13, 0, -0.04), out = piv(inn, sx * 0.3, 0, 0.02);
    fm(flatShape('rayi' + sx, [[0, 0.24], [sx * 0.31, 0.03], [sx * 0.3, -0.1], [0, -0.18]], { depth: 0.012 }), Mt, inn);
    fm(flatShape('rayo' + sx, [[0, 0.01], [sx * 0.27, -0.14], [0, -0.12]], { depth: 0.008 }), Mt, out);
    for (const [x, z] of [[0.08, -0.05], [0.18, 0.02], [0.12, 0.1], [0.22, -0.06]]) fm(ell(0.014, 0.004, 0.014, 6), Mdot, inn, sx * x, 0.007, z, 0, 0, 0, false);
    fm(ell(0.012, 0.004, 0.012, 6), Mdot, out, sx * 0.07, 0.005, -0.03, 0, 0, 0, false);
    wings.push([inn, out]);
  }
  for (const [x, z] of [[0, -0.1], [0.05, 0.06], [-0.05, 0.06]]) fm(ell(0.014, 0.004, 0.014, 6), Mdot, body, x, 0.07, z, 0, 0, 0, false);
  for (const sx of [-1, 1]) fm(ell(0.014, 0.014, 0.014, 6), fMat('#141210'), body, sx * 0.05, 0.035, -0.26, 0, 0, 0, false);
  const tail = piv(body, 0, 0, 0.25); fm(fg('raytail', () => new THREE.CylinderGeometry(0.006, 0.0015, 0.75, 4).rotateX(Math.PI / 2).translate(0, 0, 0.375)), fMat('#2a3440'), tail, 0, 0, 0, 0, 0, 0, false);
  return { g, body, wings, tail };
}
// ── Lézard : corps plat taillé, tête en coin, pattes écartées, longue queue articulée
function lizardModel(c, cB, spot) {
  const g = new THREE.Group(), body = piv(g, 0, 0.024, 0), k = c + spot, Mc = fMat(c), s = 1.4;
  fm(lofted('lzb' + k, [{ z: -0.06 * s, w: 0.015 * s, h: 0.011 * s, y: 0 }, { z: -0.035 * s, w: 0.026 * s, h: 0.017 * s, y: 0.002 * s }, { z: 0.02 * s, w: 0.029 * s, h: 0.018 * s, y: 0.002 * s }, { z: 0.06 * s, w: 0.016 * s, h: 0.012 * s, y: 0 }], 6, { c, cb: cB }), VC(), body);
  const head = piv(body, 0, 0.003 * s, -0.058 * s);
  fm(lofted('lzh' + k, [{ z: -0.042 * s, w: 0.006 * s, h: 0.005 * s, y: -0.002 * s }, { z: -0.022 * s, w: 0.015 * s, h: 0.01 * s, y: 0 }, { z: 0.0, w: 0.017 * s, h: 0.012 * s, y: 0.001 * s }], 6, { c, cb: cB }), VC(), head);
  for (const sx of [-1, 1]) fm(ell(0.0045 * s, 0.0045 * s, 0.0045 * s, 6), fMat('#141210'), head, sx * 0.012 * s, 0.005 * s, -0.016 * s, 0, 0, 0, false);
  if (spot) for (const [x, z] of [[0.012, -0.03], [-0.014, -0.01], [0.01, 0.015], [-0.008, 0.035], [0.016, 0.042], [-0.018, 0.022]]) fm(ell(0.005 * s, 0.002 * s, 0.005 * s, 6), fMat(spot), body, x * s, 0.017 * s, z * s, 0, 0, 0, false);
  const tail = []; let p = piv(body, 0, 0, 0.058 * s);
  [[0.012, 0.007, 0.06], [0.007, 0.004, 0.065], [0.004, 0.0012, 0.075]].forEach(([r0, r1, L], i) => { fm(fg('lzt' + i + s, () => new THREE.CylinderGeometry(r1 * s, r0 * s, L * s, 5).rotateX(Math.PI / 2).translate(0, 0, L * s / 2)), Mc, p); tail.push(p); p = piv(p, 0, 0, L * s); });
  const legs = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const l = piv(body, sx * 0.022 * s, -0.004 * s, sz * 0.034 * s);
    fm(fg('lzl' + sx + s, () => new THREE.BoxGeometry(0.03 * s, 0.006 * s, 0.008 * s).translate(sx * 0.015 * s, 0, 0)), Mc, l, 0, 0, 0, 0, sz * sx * 0.5, 0, false);
    fm(fg('lzf' + s, () => new THREE.BoxGeometry(0.006 * s, 0.018 * s, 0.006 * s)), Mc, l, sx * 0.026 * s * Math.cos(0.5), -0.008 * s, -sz * 0.026 * s * Math.sin(0.5), 0, 0, 0, false);
    legs.push(l);
  }
  return { g, body, head, tail, legs };
}
// ── Catalogue : biomes (poids), rareté par tronçon, taille des groupes, habitat, comportement, cris
const FAUNA = {
  deer:     { name: 'Cerf & biches', biomes: { foret: 1, automne: 1, clairiere: 1.2, taiga: 0.5 }, p: 0.32, n: [2, 5], hab: 'land', time: 'day', flee: 10, walk: 1.1, run: 6.5, call: 'deer',
              make: i => { const m = quadruped({ L: 1.08, R: 0.29, W: 0.23, leg: 0.74, legR: 0.042, neckL: 0.5, nR: 0.075, neckA: -0.5, hW: 0.095, hH: 0.1, hL: 0.3, snout: 0.15, muzzle: 0.55, c: '#9a6640', cB: '#e2cfb0', c2: '#8a5c3a', c3: '#2a2420', sock: '#7a5236', rump: '#f2ece0', noseC: '#2a2420', ear: [0.055, 0.15], earIn: '#e8d0b8', tail: [0.1, 0.035], tailC: '#f4f0e6', tailA: 0.9 });
                if (i === 0) for (const sx of [-1, 1]) antlers(m.head, sx, 1.1); return m; } },
  rabbit:   { name: 'Lapin', biomes: { prairie: 1, clairiere: 1.2, foret: 0.4, lande: 0.6, alpage: 0.5 }, p: 0.5, n: [1, 3], hab: 'land', time: 'day', flee: 6, walk: 0.8, run: 5, kind: 'hop', make: () => rabbitModel(rnd() < 0.3 ? '#8a7a6a' : '#b8a088') },
  squirrel: { name: 'Écureuil', biomes: { foret: 1, automne: 1.2, pinede: 0.8, taiga: 0.6, clairiere: 0.5 }, p: 0.42, n: [1, 2], hab: 'tree', time: 'day', flee: 4, kind: 'climb', make: squirrelModel },
  fox:      { name: 'Renard', biomes: { foret: 0.8, clairiere: 1, prairie: 0.6, pinede: 0.6, taiga: 0.6, steppe: 0.5 }, p: 0.15, n: [1, 1], hab: 'land', time: 'dusk', flee: 7, walk: 1.4, run: 5.5,
              make: () => quadruped({ L: 0.66, R: 0.12, W: 0.1, leg: 0.22, legR: 0.022, neckL: 0.14, nR: 0.055, neckA: -1.0, hW: 0.085, hH: 0.075, hL: 0.17, snout: 0.12, muzzle: 0.5, c: '#d4702a', cB: '#f2ece2', muzzleC: '#dc7a3a', c2: '#c8662a', sock: '#1e1a18', c3: '#141210', ear: [0.04, 0.1], earC: '#2a2420', earIn: '#f2e2d0', earOut: 0.35, tail: [0.38, 0.05], tailBush: 1, tailC: '#d8782e', tailTip: '#f4f0e8', tailA: 1.15 }) },
  boar:     { name: 'Sanglier', biomes: { automne: 1, foret: 0.6, maquis: 1, clairiere: 0.4 }, p: 0.12, n: [2, 4], hab: 'land', time: 'any', flee: 5, walk: 0.8, run: 4.5,
              make: () => { const m = quadruped({ prof: [[-0.5, 0.5, 0.6, 0.15], [-0.32, 1.0, 1.1, 0.12, 1.32, 0.95], [-0.08, 0.95, 1.0, 0.06, 1.15, 0.9], [0.18, 0.85, 0.85, 0, 0.9, 0.85], [0.38, 0.85, 0.8, 0], [0.5, 0.42, 0.45, 0.05]], sides: 6, L: 0.9, R: 0.3, W: 0.2, leg: 0.3, legR: 0.04, neckL: 0.12, nR: 0.15, neckA: -1.3, hW: 0.12, hH: 0.14, hL: 0.3, snout: 0.22, muzzle: 0.55, c: '#4a3a2e', cB: '#5a4838', c2: '#3a2e24', c3: '#1a1614', muzzleC: '#5a4a3e', noseC: '#8a6a60', ear: [0.04, 0.09], earIn: '#6a5040', earOut: 0.4, mane: 1, maneC: '#2a2018', crest: 1, tail: [0.15, 0.014], tailTuft: '#1a1614' });
                for (const sx of [-1, 1]) fm(fg('tusk2', () => new THREE.ConeGeometry(0.012, 0.07, 5).translate(0, 0.035, 0)), fMat('#f0e8d8'), m.head, sx * 0.06, -0.08, -0.38, -0.3, 0, sx * 0.4, false); return m; } },
  sheep:    { name: 'Mouton', biomes: { lande: 1.2, prairie: 0.6, alpage: 0.6, steppe: 0.5 }, p: 0.27, n: [3, 7], hab: 'land', time: 'day', flee: 4, walk: 0.6, run: 3, call: 'sheep',
              make: () => { const m = quadruped({ L: 0.78, R: 0.28, W: 0.25, leg: 0.32, legR: 0.028, neckL: 0.1, nR: 0.08, neckA: -1.0, hW: 0.075, hH: 0.085, hL: 0.2, snout: 0.09, c: '#eeeae0', c2: '#2a2622', c3: '#141210', headC: '#2a2622', ear: [0.035, 0.09], earC: '#2a2622', earIn: '#4a3e38', earOut: 1.3, fluffy: 1, tail: [0.1, 0.035], tailC: '#eeeae0' });
                fm(fg('woolcap', () => new THREE.IcosahedronGeometry(1, 1).scale(0.075, 0.05, 0.08)), fMat('#eeeae0'), m.head, 0, 0.07, -0.02); return m; } },
  cow:      { name: 'Vache à cloche', biomes: {}, near: 'chalet', p: 0.6, n: [2, 4], hab: 'land', time: 'any', flee: 2.5, walk: 0.5, run: 1.2, call: 'cow',
              make: () => { const m = quadruped({ L: 1.4, R: 0.42, W: 0.35, leg: 0.58, legR: 0.065, neckL: 0.28, nR: 0.16, neckA: -1.1, hW: 0.15, hH: 0.15, hL: 0.36, snout: 0.16, muzzle: 0.85, muzzleC: '#e0b4a8', noseC: '#b87a70', c: '#ffffff', tex: 'cow', cB: '#f4f0e6', c2: '#f0ece2', c3: '#2a2420', headC: '#f0ece2', ear: [0.07, 0.1], earOut: 1.5, earIn: '#e0b4a8', tail: [0.6, 0.022], tailC: '#f0ece2', tailTuft: '#2a2420', tailA: 0.15 });
                for (const sx of [-1, 1]) fm(fg('cowhorn', () => new THREE.ConeGeometry(0.022, 0.13, 6).translate(0, 0.065, 0)), fMat('#e8dcc0'), m.head, sx * 0.11, 0.11, 0, 0, 0, -sx * 1.1, false);
                fm(ell(0.11, 0.07, 0.12), fMat('#e8b4a8'), m.body, 0, -0.42, 0.25);   // pis
                const bell = piv(m.neck, 0, 0.12, -0.15); fm(fg('bell', () => new THREE.CylinderGeometry(0.035, 0.065, 0.11, 10)), fMat('#c8a040'), bell, 0, -0.07, 0); fm(fg('strap', () => new THREE.TorusGeometry(0.16, 0.018, 4, 14)), fMat('#6a3a2a'), m.neck, 0, 0.12, 0, Math.PI / 2, 0, 0, false); m.bell = bell; return m; } },
  marmot:   { name: 'Marmotte', biomes: { alpage: 1.2, montagne: 1 }, p: 0.46, n: [1, 3], hab: 'land', time: 'day', flee: 8, kind: 'marmot', call: 'marmot', make: marmotModel },
  ibex:     { name: 'Bouquetin', biomes: { montagne: 1.2, alpage: 0.3 }, p: 0.2, n: [1, 4], hab: 'rock', time: 'day', flee: 8, walk: 0.7, run: 3.5,
              make: () => { const m = quadruped({ L: 0.88, R: 0.28, W: 0.21, leg: 0.5, legR: 0.04, neckL: 0.26, nR: 0.1, neckA: -0.75, hW: 0.085, hH: 0.1, hL: 0.24, snout: 0.1, c: '#8a7a66', cB: '#d8ccb8', c2: '#6a5a48', sock: '#4a3e32', c3: '#2a2420', ear: [0.03, 0.08], earOut: 1.0, beard: 1, tail: [0.08, 0.025], tailC: '#3a3028' });
                const H = fMat('#5a4e40'); for (const sx of [-1, 1]) { const h = piv(m.head, sx * 0.04, 0.09, 0.02); let prev = V(0, 0, 0); for (let i = 1; i <= 8; i++) { const an = i / 8 * 2.4, q = V(sx * i * 0.008, Math.sin(an) * 0.3, (1 - Math.cos(an)) * 0.3), r0 = 0.03 - (i - 1) * 0.003; h.add(Object.assign(new THREE.Mesh(cylBetween(prev, q, r0, r0 - 0.003, col('#ffffff'), 5), H), { castShadow: true })); if (i % 2 === 0) h.add(Object.assign(new THREE.Mesh(cylBetween(prev.clone().lerp(q, 0.5), prev.clone().lerp(q, 0.55), r0 * 1.25, r0 * 1.25, col('#ffffff'), 5), fMat('#4a3e32')), {})); prev = q; } } return m; } },   // cornes annelées continues
  heron:    { name: 'Héron cendré', biomes: { marais: 1.3, mangrove: 0.9 }, water: 'shallow', p: 0.38, n: [1, 1], hab: 'shallow', time: 'day', flee: 5, kind: 'wader', make: heronModel },
  duck:     { name: 'Canard', biomes: { marais: 1.2 }, water: 'fresh', p: 0.48, n: [2, 5], hab: 'water', time: 'day', flee: 4, kind: 'duck', call: 'duck',
              make: () => duckModel(rnd() < 0.5) },
  frog:     { name: 'Grenouille', biomes: { marais: 1.5, mangrove: 0.6 }, water: 'fresh', p: 0.56, n: [2, 5], hab: 'shore', time: 'any', flee: 2.5, kind: 'hop', make: frogModel },
  gull:     { name: 'Mouette', biomes: { littoral: 1.3, mangrove: 0.4 }, p: 0.55, n: [2, 5], hab: 'shore', time: 'day', flee: 4, kind: 'bird', call: 'gull', make: () => birdModel({ s: 0.14, c: '#f4f4f0', c2: '#a8b0b8', tipC: '#1e1e22', tailC: '#f4f4f0', beakC: '#e8c23a', legs: 0.1, legC: '#e8a23a' }) },
  crab:     { name: 'Crabe', biomes: { littoral: 1.2, mangrove: 1.4 }, p: 0.4, n: [2, 5], hab: 'shore', time: 'any', flee: 2.5, kind: 'crab', make: crabModel },
  dolphin:  { name: 'Dauphin', biomes: { littoral: 1 }, p: 0.22, n: [2, 5], hab: 'sea', time: 'day', kind: 'dolphin', make: dolphinModel },
  giraffe:  { name: 'Girafe', biomes: { savane: 1.2 }, p: 0.14, n: [1, 3], hab: 'land', time: 'any', flee: 9, walk: 0.9, run: 4,
              make: () => { const m = quadruped({ L: 1.3, R: 0.37, W: 0.27, leg: 1.5, legR: 0.05, neckL: 1.75, nR: 0.1, neckA: -0.32, hW: 0.1, hH: 0.11, hL: 0.34, snout: 0.16, muzzle: 0.7, c: '#ffffff', tex: 'giraffe', cB: '#efdcae', c2: '#e8d6a8', sock: '#efdcae', c3: '#3a2a20', headC: '#d8a050', muzzleC: '#d8a050', noseC: '#3a2a20', ear: [0.035, 0.1], earOut: 1.2, mane: 1, maneC: '#8a5230', tail: [0.65, 0.018], tailC: '#d8a050', tailTuft: '#2a1e18', tailA: 0.2 });
                for (const sx of [-1, 1]) { fm(upc(0.016, 0.014, 0.12, 6), fMat('#8a5a34'), m.head, sx * 0.045, 0.09, 0.02); fm(ell(0.022, 0.022, 0.022, 6), fMat('#2a1e18'), m.head, sx * 0.045, 0.21, 0.02, 0, 0, 0, false); } return m; } },
  zebra:    { name: 'Zèbre', biomes: { savane: 1.2 }, p: 0.18, n: [3, 6], hab: 'land', time: 'any', flee: 9, walk: 1, run: 6,
              make: () => quadruped({ sides: 7, L: 1.12, R: 0.34, W: 0.26, leg: 0.66, legR: 0.045, neckL: 0.46, nR: 0.11, neckA: -0.65, hW: 0.1, hH: 0.12, hL: 0.36, snout: 0.2, muzzle: 0.75, c: '#ffffff', tex: 'zebra', cB: '#f2efe6', c2: '#e8e4da', sock: '#f2efe6', c3: '#1a1816', headC: '#f2efe6', muzzleC: '#2a2622', ear: [0.04, 0.12], earC: '#f2efe6', earIn: '#2a2622', earOut: 0.5, mane: 1, maneC: '#1a1816', tail: [0.42, 0.02], tailC: '#f2efe6', tailTuft: '#1a1816', tailA: 0.2 }) },
  elephant: { name: 'Éléphant', biomes: { savane: 1 }, p: 0.07, n: [2, 4], hab: 'land', time: 'any', flee: 6, walk: 0.7, run: 2, call: 'elephant',
              make: () => { const m = quadruped({ prof: [[-0.5, 0.6, 0.6, 0.1], [-0.34, 0.98, 1, 0.08, 1.05, 1], [-0.05, 1.0, 1.02, 0.08, 1.1, 0.95], [0.25, 0.97, 0.98, 0.05], [0.42, 0.85, 0.85, 0.02], [0.5, 0.5, 0.5, 0.02]], sides: 8, legSides: 7, L: 2.1, R: 0.85, W: 0.72, leg: 1.0, legR: 0.2, neckL: 0.22, nR: 0.42, neckA: -1.3, hW: 0.45, hH: 0.5, hL: 0.8, snout: 0.25, muzzle: 0.6, c: '#8a8680', cB: '#7e7a74', c2: '#7a7670', c3: '#cfc8b8', ear: null, tail: [0.6, 0.03], tailTuft: '#3a3630', tailA: 0.15 });
                const M = fMat('#8a8680'); for (const sx of [-1, 1]) { const e = piv(m.head, sx * 0.42, 0.12, 0.02); e.rotation.y = sx * 0.5; fm(fg('elear4', () => { const f = new THREE.Shape(); f.moveTo(0, 0.25); f.lineTo(0.32, 0.3); f.lineTo(0.55, 0.05); f.lineTo(0.5, -0.4); f.lineTo(0.2, -0.62); f.lineTo(0.02, -0.4); f.closePath(); return new THREE.ExtrudeGeometry(f, { depth: 0.05, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(0.025, -0.05, 0); }), M, e); fm(fg('elear5', () => { const f = new THREE.Shape(); f.moveTo(0.06, 0.15); f.lineTo(0.3, 0.2); f.lineTo(0.45, 0.02); f.lineTo(0.4, -0.3); f.lineTo(0.18, -0.48); f.lineTo(0.06, -0.3); f.closePath(); return new THREE.ExtrudeGeometry(f, { depth: 0.01, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(-0.035, -0.05, 0); }), fMat('#a08e88'), e, 0, 0, 0, 0, sx > 0 ? Math.PI : 0, 0); m.ears = (m.ears || []).concat(e); }
                fm(tubeGeo('eltrunkbase', [V(0, -0.02, -0.38), V(0, -0.1, -0.56), V(0, -0.18, -0.68)], 0.2, 0.115, 7), M, m.head);   // la trompe sort du front, sans jointure
                let p = piv(m.head, 0, -0.18, -0.68); m.trunk = []; for (let i = 0; i < 5; i++) { fm(limb(0.11 - i * 0.017, 0.095 - i * 0.017, 0.26), M, p); m.trunk.push(p); p = piv(p, 0, -0.25, 0); p.rotation.x = -0.12; }
                for (const sx of [-1, 1]) fm(fg('tusk', () => new THREE.ConeGeometry(0.035, 0.55, 6).rotateX(-1.9).translate(0, -0.15, -0.2)), fMat('#f2eadc'), m.head, sx * 0.2, -0.25, -0.5, 0, 0, 0, false); return m; } },
  camel:    { name: 'Dromadaire', biomes: { desert: 1.3, badlands: 0.4 }, p: 0.12, n: [3, 5], hab: 'land', time: 'any', flee: 3, walk: 0.9, run: 2.5, caravan: 1,
              make: () => quadruped({ prof: [[-0.5, 0.45, 0.5, 0.05], [-0.35, 0.9, 0.95, 0.05], [-0.12, 0.85, 0.9, 0.05, 1.75, 0.9], [0.1, 0.85, 0.9, 0.05, 1.9, 0.85], [0.3, 0.9, 0.95, 0.04], [0.5, 0.42, 0.5, 0.1]], sides: 7, L: 1.4, R: 0.38, W: 0.29, leg: 1.12, legR: 0.055, neckL: 0.72, nR: 0.1, neckA: -0.9, hW: 0.11, hH: 0.12, hL: 0.36, snout: 0.2, muzzle: 0.75, c: '#c8a06a', cB: '#d8b884', c2: '#b88e5a', c3: '#6a5a4a', noseC: '#5a4a3a', ear: [0.03, 0.06], earOut: 1.0, hump: 1, tail: [0.38, 0.022], tailTuft: '#6a5038', tailA: 0.2 }) },
  parrot:   { name: 'Perroquets', biomes: { tropic: 1.4, mangrove: 0.5 }, p: 0.35, n: [3, 6], hab: 'air', time: 'day', kind: 'bird', call: 'parrot',
              make: i => { const cs = [['#d8302a', '#2a5ad8', '#e8c23a'], ['#2a9a3a', '#e8c23a', '#2a5ad8'], ['#2a6ad8', '#e8c23a', '#d8302a']][i % 3]; return birdModel({ s: 0.1, c: cs[0], c2: cs[1], tipC: cs[2], tailC: cs[0], beakC: '#e8e0c8', beak: 0.8 }); } },
  butterfly: { name: 'Papillons', biomes: { prairie: 1.2, clairiere: 1.4, alpage: 1, tropic: 0.8, foret: 0.3, maquis: 0.6 }, p: 0.7, n: [2, 5], hab: 'land', time: 'day', kind: 'flutter',
              make: () => butterflyModel(['#f0c84a', '#f4f0e6', '#e8782e', '#5a8ae8', '#c85ad8', '#2a6ad8'][rnd() * 6 | 0]) },
  // ── deuxième vague ──
  moose:    { name: 'Élan', grp: 'Mammifères', biomes: { taiga: 1.3, marais: 0.15 }, p: 0.14, n: [1, 2], hab: 'land', time: 'any', flee: 9, walk: 0.9, run: 4.5, call: 'moose',
              make: i => { const m = quadruped({ prof: [[-0.5, 0.5, 0.6, 0.15], [-0.34, 0.95, 1.05, 0.12, 1.4, 0.95], [-0.1, 0.92, 1.0, 0.06, 1.18, 0.95], [0.15, 0.85, 0.9, 0], [0.36, 0.88, 0.9, 0], [0.5, 0.45, 0.5, 0.08]], sides: 7, L: 1.5, R: 0.42, W: 0.3, leg: 1.0, legR: 0.055, neckL: 0.3, nR: 0.14, neckA: -0.45, hW: 0.12, hH: 0.14, hL: 0.48, snout: 0.3, muzzle: 0.95, c: '#4a3628', cB: '#3a2a20', c2: '#3e2e22', sock: '#b8a88e', c3: '#1e1a16', muzzleC: '#3e2e22', noseC: '#2a221c', ear: [0.06, 0.17], earIn: '#6a5444', earOut: 1.1, tail: [0.08, 0.03] });
                fm(fg('mdewl', () => new THREE.ConeGeometry(0.035, 0.16, 4).scale(0.5, 1, 1).translate(0, -0.08, 0)), fMat('#3a2a20'), m.head, 0, -0.1, 0.06, 0.1, 0, 0);   // fanon
                if (i === 0) for (const sx of [-1, 1]) palmAntler(m.head, sx, 1); return m; } },
  panda:    { name: 'Panda géant', grp: 'Mammifères', biomes: { bambou: 1.4 }, p: 0.28, n: [1, 2], hab: 'land', time: 'day', flee: 3, walk: 0.4, run: 1.3, sitter: 1,
              make: () => { const m = quadruped({ prof: [[-0.5, 0.55, 0.6, 0.12], [-0.34, 0.98, 1.0, 0.08], [-0.08, 1.0, 1.0, 0.04], [0.18, 0.98, 0.96, 0.02], [0.38, 0.88, 0.85, 0.02], [0.5, 0.5, 0.5, 0.06]], sides: 8, legSides: 6, L: 0.95, R: 0.36, W: 0.31, leg: 0.3, legR: 0.07, neckL: 0.08, nR: 0.17, neckA: -1.0, hW: 0.17, hH: 0.16, hL: 0.26, snout: 0.09, muzzle: 0.5, c: '#f2efe6', cB: '#e6e2d8', legC: '#1e1c1c', sock: '#1e1c1c', c3: '#141212', headC: '#f4f2ea', muzzleC: '#f4f2ea', noseC: '#141212', ear: [0.06, 0.08], earC: '#1e1c1c', earIn: '#1e1c1c', earOut: 0.9, tail: [0.07, 0.04], tailC: '#f2efe6' });
                fm(ell(0.31 * 1.16, 0.36 * 1.14, 0.95 * 0.15, 8), fMat('#1e1c1c'), m.body, 0, 0.03, -0.95 * 0.27);   // ceinture noire des épaules
                for (const sx of [-1, 1]) { fm(ell(0.032, 0.045, 0.042, 6), fMat('#1e1c1c'), m.head, sx * 0.14, 0.04, -0.06, 0, 0, sx * 0.5, false); fm(ell(0.012, 0.012, 0.012, 6), fMat('#f4f4f0'), m.head, sx * 0.168, 0.05, -0.07, 0, 0, 0, false); }   // « lunettes » et reflet
                const b = piv(m.head, 0.05, -0.12, -0.16); b.rotation.set(0.25, 0, 0.5); fm(limb(0.012, 0.011, 0.5, 5), fMat('#8ab04a'), b, 0, 0.32, 0); for (let k = 0; k < 3; k++) fm(cone(0.025, 0.12, 3), fMat('#6a9a3a'), b, (k - 1) * 0.02, 0.3 - k * 0.06, 0, 0.3, k, (k - 1) * 0.9, false);
                m.bamboo = b; b.visible = false; return m; } },
  crane:    { name: 'Grues du Japon', grp: 'Oiseaux', biomes: { bambou: 1, marais: 0.4 }, p: 0.26, n: [2, 4], hab: 'land', time: 'day', flee: 7, kind: 'stalk', walk: 0.35, run: 1.6, dance: 1, call: 'crane',
              make: () => waderModel({ s: 1.15, leg: 0.62, c: '#f4f2ec', wingC: '#f4f2ec', second: '#1e1e22', bustle: '#1e1e22', neckC: '#1e1e22', neck2C: '#1e1e22', headC: '#1e1e22', crown: '#d8302a', cheek: '#f4f2ec', beakC: '#c8b88a', beak: 0.13, legC: '#2a2a2e', n1: 0.2, n2: 0.22, neckA: -0.25, neck2A: 0.25 }) },
  monkey:   { name: 'Singes', grp: 'Mammifères', biomes: { tropic: 1.3 }, p: 0.4, n: [2, 5], hab: 'canopy', time: 'day', kind: 'canopy', call: 'monkey',
              make: i => i % 3 === 2 ? monkeyModel('#2a2420', '#e8d8c0') : monkeyModel('#6a4a30', '#d8b89a') },
  morpho:   { name: 'Morphos bleus', grp: 'Petites bêtes', biomes: { tropic: 1.4 }, p: 0.45, n: [2, 4], hab: 'land', time: 'day', kind: 'flutter', hi: 0.6, make: morphoModel },
  eagle:    { name: 'Aigle royal', grp: 'Oiseaux', biomes: { montagne: 1.2, alpage: 0.4 }, p: 0.16, n: [1, 1], hab: 'air', time: 'day', kind: 'soar', alt: [16, 26], rad: [18, 30], speed: 6.5, call: 'eagle',
              make: () => birdModel({ s: 0.3, c: '#5a4030', c2: '#4a3426', tipC: '#1e1814', headC: '#b8884a', tailC: '#3a2c22', beakC: '#3a3430', chestC: '#4a3426' }) },
  reindeer: { name: 'Rennes', grp: 'Mammifères', biomes: { steppe: 1.2, taiga: 0.5 }, p: 0.18, n: [3, 7], hab: 'land', time: 'any', flee: 9, walk: 0.9, run: 6, call: 'deer',
              make: i => { const m = quadruped({ L: 1.0, R: 0.3, W: 0.23, leg: 0.6, legR: 0.045, neckL: 0.38, nR: 0.095, neckA: -0.62, hW: 0.09, hH: 0.1, hL: 0.3, snout: 0.14, muzzle: 0.72, c: '#7a6a5a', cB: '#e6ded0', c2: '#6a5a4a', sock: '#5a4a3a', neckC: '#d8d0c0', c3: '#2a2420', muzzleC: '#8a7a6a', noseC: '#2a2420', mane: 'throat', rump: '#f2ece0', ear: [0.04, 0.09], earIn: '#c8b8a8', earOut: 1.0, tail: [0.08, 0.035], tailC: '#f2ece0', tailA: 0.9 });
                for (const sx of [-1, 1]) antlers(m.head, sx, i === 0 ? 1.25 : 0.9); return m; } },
  horse:    { name: 'Chevaux sauvages', grp: 'Mammifères', biomes: { steppe: 1.2 }, p: 0.16, n: [3, 6], hab: 'land', time: 'any', flee: 12, walk: 1.1, run: 7.5, call: 'horse',
              make: () => quadruped({ L: 1.15, R: 0.33, W: 0.25, leg: 0.68, legR: 0.045, neckL: 0.5, nR: 0.12, neckA: -0.72, hW: 0.1, hH: 0.12, hL: 0.4, snout: 0.22, muzzle: 0.8, c: '#c8a06a', cB: '#e8d4ae', c2: '#b88e5a', sock: '#3a2c22', c3: '#1e1814', muzzleC: '#ece0c8', noseC: '#4a3a30', ear: [0.035, 0.1], earOut: 0.3, mane: 1, maneC: '#2a2018', stripe: '#4a3628', tail: [0.5, 0.05], tailC: '#2a2018', tailA: 0.25 }) },
  kestrel:  { name: 'Crécerelle', grp: 'Oiseaux', biomes: { steppe: 1, prairie: 0.4, lande: 0.4 }, p: 0.25, n: [1, 1], hab: 'air', time: 'day', kind: 'soar', hover: 1, alt: [7, 11], rad: [8, 14], speed: 5, call: 'kestrel',
              make: () => birdModel({ s: 0.1, c: '#b8683a', c2: '#a85a30', tipC: '#2a2018', headC: '#8a8a94', tailC: '#8a8a94', chestC: '#ead2a8', beakC: '#3a3430' }) },
  pony:     { name: 'Poneys sauvages', grp: 'Mammifères', biomes: { lande: 1.2 }, p: 0.18, n: [2, 5], hab: 'land', time: 'any', flee: 8, walk: 0.8, run: 5, call: 'horse',
              make: i => { const [c, cB, mc] = [['#5a3a26', '#7a5a42', '#2a1e16'], ['#2a2420', '#3a322c', '#141210'], ['#8a6a4a', '#a88a6a', '#4a3424'], ['#9a948c', '#b8b2a8', '#3a3632']][i % 4];
                return quadruped({ L: 0.9, R: 0.3, W: 0.24, leg: 0.44, legR: 0.045, neckL: 0.34, nR: 0.12, neckA: -0.78, hW: 0.1, hH: 0.12, hL: 0.34, snout: 0.17, muzzle: 0.8, c, cB, c2: c, sock: mc, c3: '#141210', muzzleC: '#3a302a', noseC: '#1e1a18', ear: [0.035, 0.08], earOut: 0.35, mane: 'long', maneC: mc, forelock: 1, tail: [0.45, 0.065], tailC: mc, tailA: 0.12 }); } },
  crow:     { name: 'Corneilles', grp: 'Oiseaux', biomes: { lande: 1.2, steppe: 0.3, prairie: 0.3 }, p: 0.48, n: [2, 5], hab: 'land', time: 'day', flee: 5, kind: 'bird', perch: 1, call: 'crow',
              make: () => birdModel({ s: 0.12, c: '#1e1e24', c2: '#16161a', tipC: '#101014', tailC: '#16161a', beakC: '#2a2a2e', legs: 0.075, legC: '#1e1e22' }) },
  stork:    { name: 'Cigognes', grp: 'Oiseaux', biomes: { prairie: 1, marais: 0.3, clairiere: 0.3 }, p: 0.22, n: [1, 3], hab: 'land', time: 'day', flee: 8, kind: 'stalk', walk: 0.3, run: 1.4,
              make: () => waderModel({ s: 0.95, leg: 0.6, c: '#f4f2ec', wingC: '#f4f2ec', tipC: '#1e1e22', second: '#1e1e22', beakC: '#d8402a', beak: 0.2, legC: '#d8503a', n1: 0.13, n2: 0.14, neckA: -0.15, neck2A: 0.1, headA: 0.25 }) },
  goat:     { name: 'Chèvres', grp: 'Mammifères', biomes: { maquis: 1.2, montagne: 0.25 }, p: 0.2, n: [2, 5], hab: 'land', steep: 1, time: 'day', flee: 5, walk: 0.6, run: 3.5, call: 'goat',
              make: i => { const [c, cB] = [['#f0ece2', '#f8f4ec'], ['#2a2420', '#3a322c'], ['#8a5a3a', '#c8a07a'], ['#c8a878', '#e8d4b4']][i % 4];
                const m = quadruped({ L: 0.72, R: 0.22, W: 0.17, leg: 0.4, legR: 0.03, neckL: 0.22, nR: 0.08, neckA: -0.8, hW: 0.07, hH: 0.085, hL: 0.22, snout: 0.1, c, cB, c2: c, sock: c, c3: '#2a2420', noseC: '#2a2420', ear: [0.03, 0.1], earOut: 1.6, beard: 1, tail: [0.08, 0.025], tailC: c, tailA: -0.7 });
                addHorns(m, 'goat', '#8a7a68', 0.017, 0.004, [0.03, 0.08, 0.01]); return m; } },
  lizard:   { name: 'Lézards', grp: 'Petites bêtes', biomes: { maquis: 1.2, desert: 1, badlands: 0.6 }, p: 0.62, n: [1, 3], hab: 'land', time: 'day', flee: 3, kind: 'lizard',
              make: i => i % 2 ? lizardModel('#c8a46a', '#ece0c0', '#8a6a3a') : lizardModel('#5a8a3a', '#d8d890', '#3a7ad0') },
  vulture:  { name: 'Vautours', grp: 'Oiseaux', biomes: { savane: 1, badlands: 1 }, p: 0.2, n: [3, 6], hab: 'air', time: 'day', kind: 'soar', alt: [18, 30], rad: [10, 20], speed: 5,
              make: () => birdModel({ s: 0.32, c: '#4a3a30', c2: '#3e3028', tipC: '#1e1814', headC: '#d0aaa0', collar: '#ece4d4', tailC: '#2e241e', beakC: '#d8c8a0' }) },
  gazelle:  { name: 'Gazelles', grp: 'Mammifères', biomes: { savane: 1.3 }, p: 0.2, n: [4, 8], hab: 'land', time: 'any', flee: 12, walk: 0.9, run: 8.5, pronk: 1,
              make: () => { const m = quadruped({ L: 0.8, R: 0.21, W: 0.15, leg: 0.6, legR: 0.026, neckL: 0.36, nR: 0.062, neckA: -0.68, hW: 0.062, hH: 0.075, hL: 0.24, snout: 0.1, muzzle: 0.55, c: '#c8884a', cB: '#f4efe4', c2: '#b87a40', sock: '#d8a870', c3: '#1e1a16', muzzleC: '#c8884a', noseC: '#1e1a16', rump: '#f4efe4', ear: [0.035, 0.11], earIn: '#f0e0d0', earOut: 0.7, tail: [0.12, 0.02], tailC: '#1e1a16', tailA: 0.5 });
                for (const sx of [-1, 1]) fm(fg('gzstripe', () => new THREE.BoxGeometry(0.006, 0.026, 0.8 * 0.5).translate(0, 0, 0)), fMat('#3a2a1e'), m.body, sx * 0.15 * 0.965, -0.21 * 0.28, 0.0, 0, 0, sx * 0.25, false);   // bande noire du flanc
                for (const sx of [-1, 1]) fm(ell(0.008, 0.035, 0.008, 6), fMat('#f4efe4'), m.head, sx * 0.04, -0.005, -0.1, 0.3, 0, 0, false);
                addHorns(m, 'lyre', '#2a2420', 0.015, 0.004, [0.028, 0.075, 0.02]); return m; } },
  fennec:   { name: 'Fennec', grp: 'Mammifères', biomes: { desert: 1.3 }, p: 0.22, n: [1, 2], hab: 'land', time: 'night', flee: 6, walk: 1, run: 5,
              make: () => quadruped({ L: 0.4, R: 0.08, W: 0.07, leg: 0.14, legR: 0.015, neckL: 0.08, nR: 0.04, neckA: -1.0, hW: 0.06, hH: 0.055, hL: 0.11, snout: 0.07, muzzle: 0.5, c: '#e8cc9a', cB: '#f8f2e6', c2: '#e0c090', sock: '#e8cc9a', c3: '#5a4a3a', muzzleC: '#f2e2c4', noseC: '#1e1a18', ear: [0.05, 0.17], earIn: '#f0d2c0', earOut: 0.5, tail: [0.22, 0.035], tailBush: 1, tailC: '#e0c08a', tailTip: '#2a2420', tailA: 1.2 }) },
  mouflon:  { name: 'Mouflons', grp: 'Mammifères', biomes: { badlands: 1.3, montagne: 0.3 }, p: 0.22, n: [2, 5], hab: 'ledge', steep: 1, time: 'day', flee: 9, walk: 0.6, run: 4,
              make: i => { const m = quadruped({ L: 0.85, R: 0.26, W: 0.2, leg: 0.44, legR: 0.035, neckL: 0.22, nR: 0.1, neckA: -0.75, hW: 0.08, hH: 0.1, hL: 0.24, snout: 0.1, c: '#8a5a36', cB: '#ece4d4', c2: '#7a4e30', sock: '#e8e0d0', c3: '#2a2420', muzzleC: '#e8e0d0', noseC: '#2a2420', rump: '#f2ece0', ear: [0.03, 0.07], earOut: 1.0, tail: [0.08, 0.025], tailC: '#3a2a20' });
                for (const sx of [-1, 1]) fm(ell(0.012, 0.07, 0.1, 6), fMat('#efe8da'), m.body, sx * 0.19, 0.06, -0.05, 0, 0, 0, false);   // « selle » claire
                if (i < 2) addHorns(m, 'curl', '#a89878', 0.034, 0.01, [0.05, 0.08, 0.0]); else addHorns(m, 'goat', '#a89878', 0.014, 0.004, [0.03, 0.08, 0.01]); return m; } },
  coyote:   { name: 'Coyote', grp: 'Mammifères', biomes: { badlands: 1.2, desert: 0.3, steppe: 0.3 }, p: 0.14, n: [1, 2], hab: 'land', time: 'dusk', flee: 9, walk: 1.2, run: 6, howl: 1,
              make: () => quadruped({ L: 0.78, R: 0.14, W: 0.11, leg: 0.3, legR: 0.024, neckL: 0.16, nR: 0.065, neckA: -0.9, hW: 0.09, hH: 0.08, hL: 0.2, snout: 0.14, muzzle: 0.5, c: '#9a8a72', cB: '#e2d8c4', c2: '#8a7a62', sock: '#b0986e', c3: '#2a2420', muzzleC: '#c8a070', ear: [0.045, 0.11], earIn: '#e8d8c0', earOut: 0.35, tailLoft: [0.36, 0.055], tailC: '#8a7a66', tailCB: '#cbbb9c', tailTip: '#2a2420', tailDroop: 0.75 }) },
  swan:     { name: 'Cygnes', grp: 'Oiseaux', biomes: {}, water: 'fresh', p: 0.3, n: [2, 3], hab: 'water', time: 'day', flee: 4, kind: 'duck', make: swanModel },
  fish:     { name: 'Poissons sauteurs', grp: 'Animaux aquatiques', biomes: {}, water: 'fresh', p: 0.55, n: [2, 4], hab: 'water', time: 'any', kind: 'leap', make: troutModel },
  dragonfly: { name: 'Libellules', grp: 'Petites bêtes', biomes: { marais: 1.3 }, water: 'fresh', p: 0.5, n: [2, 4], hab: 'shore', time: 'day', kind: 'dart',
              make: i => dragonflyModel(['#2a8ad8', '#d8402a', '#3aa85a'][i % 3]) },
  egret:    { name: 'Aigrettes', grp: 'Oiseaux', biomes: { mangrove: 1.4, marais: 0.3 }, water: 'shallow', p: 0.35, n: [1, 3], hab: 'shallow', time: 'day', flee: 5, kind: 'stalk', walk: 0.3, run: 0.9,
              make: () => waderModel({ s: 0.62, leg: 0.62, c: '#f8f8f4', beakC: '#1e1e22', beak: 0.16, legC: '#1e1e22', footC: '#e8c83a', plume: '#f8f8f4', n1: 0.2, n2: 0.2, neckA: -0.1, neck2A: 0.5, headA: 0.1 }) },
  kingfisher: { name: 'Martin-pêcheur', grp: 'Oiseaux', biomes: { mangrove: 1.2, marais: 0.4 }, water: 'shallow', p: 0.3, n: [1, 1], hab: 'shallow', time: 'day', kind: 'kingfisher',
              make: () => birdModel({ s: 0.055, c: '#1e7ab8', c2: '#2a9ad8', tipC: '#1a5a8a', headC: '#2a8ac8', chestC: '#e07a2e', tailC: '#1a6aa8', beakC: '#1e1e20', beak: 1.6, legs: 0.03, legC: '#e06a3a' }),
              onSpawn: (a, g) => { const y0 = height(a.x, a.z) - 0.1, py = a.py ?? (a.py = WL + 0.92), st = new THREE.Group(), M = fMat('#5a4632'); st.position.set(a.x, 0, a.z); g.add(st);
                st.add(Object.assign(new THREE.Mesh(cylBetween(V(0, y0, 0), V(0.03, py, 0.02), 0.03, 0.017, col('#ffffff'), 5), M), { castShadow: true }));
                st.add(Object.assign(new THREE.Mesh(cylBetween(V(0.02, py - 0.12, 0.01), V(0.22, py + 0.06, -0.06), 0.012, 0.005, col('#ffffff'), 4), M), { castShadow: true })); a.stick = st; } },
  seal:     { name: 'Phoques', grp: 'Animaux aquatiques', biomes: { littoral: 1.2 }, p: 0.25, n: [2, 4], hab: 'rockshore', time: 'any', flee: 6, kind: 'seal',
              make: i => sealModel(['#8e8c86', '#6e6a64', '#a8a49a'][i % 3]) },
  turtle:   { name: 'Tortues marines', grp: 'Animaux aquatiques', biomes: { littoral: 1.2 }, p: 0.35, n: [1, 2], hab: 'reef', time: 'any', kind: 'swim', speed: 0.45, depth: 0.75, breathe: 1, make: turtleModel },
  ray:      { name: 'Raies léopards', grp: 'Animaux aquatiques', biomes: { littoral: 1.2 }, p: 0.3, n: [1, 2], hab: 'reef', time: 'any', kind: 'swim', speed: 0.7, bottom: 1, make: rayModel },
  bat:      { name: 'Chauves-souris', grp: 'Petites bêtes', biomes: { foret: 1, clairiere: 1, automne: 1, prairie: 0.6, marais: 0.8, maquis: 0.6, pinede: 0.6 }, p: 0.35, n: [3, 6], hab: 'air', time: 'dusk', kind: 'bat', make: batModel },
};

// ════════════════════════════════════════════════════════════════════
//  Terrain : une grille de hauteurs (H), un masque de chemins (P) et de terre battue (D).
//  Niveau de l'eau : 0 partout. Tout ce qu'on creuse sous 0 se remplit.
// ════════════════════════════════════════════════════════════════════
const SEA_FLOOR = -12;
const W = { mode: 'parcelle', S: 80, ext: 80, cell: 0.5, N: 0, x0: 0, H: null, P: null, D: null, shore: null, mesh: null, geo: null, tex: null, skirt: null, skirtW: null, seabed: null, seed: 1 };
const gi = (i, j) => j * W.N + i;
const gx = i => W.x0 + i * W.cell;
function inGrid(x, z) { const h = W.ext / 2; return x > -h && x < h && z > -h && z < h; }
function inPlay(x, z) {   // là où l'on peut construire
  if (W.mode === 'parcelle') { const h = W.S / 2 - 0.3; return Math.abs(x) < h && Math.abs(z) < h; }
  return inGrid(x, z) && Math.hypot(x, z) < W.ext / 2 - 2;
}
function sampleGrid(A, x, z, out = 0) {
  const fx = (x - W.x0) / W.cell, fz = (z - W.x0) / W.cell;
  if (fx < 0 || fz < 0 || fx > W.N - 1 || fz > W.N - 1) return out;
  const i = Math.min(W.N - 2, Math.floor(fx)), j = Math.min(W.N - 2, Math.floor(fz)), u = fx - i, v = fz - j;
  const a = A[gi(i, j)], b = A[gi(i + 1, j)], c = A[gi(i, j + 1)], d = A[gi(i + 1, j + 1)];
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
const hAt = (x, z) => sampleGrid(W.H, x, z, W.mode === 'ile' ? SEA_FLOOR : -9);
const pathAt = (x, z) => sampleGrid(W.P, x, z, 0);
function normalAt(x, z, e = 0.5) { return new THREE.Vector3(hAt(x - e, z) - hAt(x + e, z), 2 * e, hAt(x, z - e) - hAt(x, z + e)).normalize(); }
const isWater = (x, z) => hAt(x, z) < -0.05;
function isSea(x, z) { if (!inGrid(x, z)) return W.mode === 'ile'; if (!W.sea) return false; const i = Math.round((x - W.x0) / W.cell), j = Math.round((z - W.x0) / W.cell); return W.sea[gi(clamp(i, 0, W.N - 1), clamp(j, 0, W.N - 1))] === 1; }

// ── génération du relief de départ
function genTerrain() {
  const { N, H, S } = W; seedNoise(W.seed);
  if (W.mode === 'ile') {
    const r0 = S * 0.43;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = gx(i), z = gx(j), d = Math.hypot(x, z), a = Math.atan2(z, x);
      const rr = r0 * (1 + 0.2 * fbm(Math.cos(a) * 1.2 + 5, Math.sin(a) * 1.2 + 5, 3) + 0.05 * noise(Math.cos(a) * 4, Math.sin(a) * 4)), t = d / rr;
      const land = 1.3 + 1.4 * fbm(x * 0.03 + 3, z * 0.03 - 2, 4) + 4.5 * Math.exp(-Math.pow(Math.hypot(x - S * 0.08, z + S * 0.05) / (rr * 0.42), 2));
      H[gi(i, j)] = t < 1 ? lerp(Math.max(land, 0.6), 0.3, smooth(0.72, 1.0, t)) : lerp(0.3, SEA_FLOOR, smooth(1.0, 1.5, t));
    }
  } else {
    const px = S * 0.2, pz = -S * 0.14, pr = Math.max(4.5, S * 0.085);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = gx(i), z = gx(j);
      let h = 1.4 + 1.0 * fbm(x * 0.03 + 1, z * 0.03 - 4, 4) + 2.2 * smooth(S * 0.1, -S * 0.45, x + z * 0.4) * (0.6 + 0.4 * noise(x * 0.05, z * 0.05));
      const pd = Math.hypot(x - px, (z - pz) * 1.3) / pr + 0.18 * noise(x * 0.3, z * 0.3);
      h = lerp(h, -1.6, smooth(1.15, 0.45, pd));
      H[gi(i, j)] = h;
    }
  }
}

// ── maillage
const groundMat = lam({ color: 0xffffff }, { ground: true });
const skirtMat = lam({ vertexColors: true });
const skirtWMat = new THREE.MeshBasicMaterial({ color: 0x3f8f98, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
function buildTerrainMesh() {
  const N = W.N, n = N * N;
  if (W.mesh) { scene.remove(W.mesh); W.geo.dispose(); }
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), paint = new Float32Array(n * 2);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = gi(i, j); pos[k * 3] = gx(i); pos[k * 3 + 2] = gx(j); }
  const idx = new Uint32Array((N - 1) * (N - 1) * 6); let t = 0;
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const a = gi(i, j), b = gi(i + 1, j), c = gi(i, j + 1), d = gi(i + 1, j + 1);
    if ((i + j) & 1) { idx[t++] = a; idx[t++] = c; idx[t++] = b; idx[t++] = b; idx[t++] = c; idx[t++] = d; }
    else { idx[t++] = a; idx[t++] = c; idx[t++] = d; idx[t++] = a; idx[t++] = d; idx[t++] = b; }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('aPaint', new THREE.BufferAttribute(paint, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  W.geo = geo; W.mesh = new THREE.Mesh(geo, groundMat);
  W.mesh.receiveShadow = true; W.mesh.castShadow = true; W.mesh.frustumCulled = false;
  scene.add(W.mesh);
  refreshTerrain(0, 0, N - 1, N - 1);
  // fond de la mer autour de l'île
  if (W.seabed) { scene.remove(W.seabed); W.seabed.geometry.dispose(); W.seabed = null; }
  if (W.mode === 'ile') {
    const g = new THREE.PlaneGeometry(5000, 5000, 1, 1).rotateX(-Math.PI / 2); g.translate(0, SEA_FLOOR - 0.05, 0);
    g.setAttribute('aPaint', new THREE.BufferAttribute(new Float32Array(8), 2));
    W.seabed = new THREE.Mesh(g, groundMat); W.seabed.receiveShadow = true; scene.add(W.seabed);
  }
}
function refreshTerrain(i0, j0, i1, j1) {
  const N = W.N, H = W.H, c = W.cell;
  i0 = Math.max(0, i0); j0 = Math.max(0, j0); i1 = Math.min(N - 1, i1); j1 = Math.min(N - 1, j1);
  const pos = W.geo.attributes.position.array, nor = W.geo.attributes.normal.array, pa = W.geo.attributes.aPaint.array;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = gi(i, j);
    pos[k * 3 + 1] = H[k];
    const hl = H[gi(Math.max(0, i - 1), j)], hr = H[gi(Math.min(N - 1, i + 1), j)], hd = H[gi(i, Math.max(0, j - 1))], hu = H[gi(i, Math.min(N - 1, j + 1))];
    let nx = hl - hr, ny = 2 * c, nz = hd - hu; const l = Math.hypot(nx, ny, nz); nor[k * 3] = nx / l; nor[k * 3 + 1] = ny / l; nor[k * 3 + 2] = nz / l;
    pa[k * 2] = W.P[k]; pa[k * 2 + 1] = W.D[k];
  }
  W.geo.attributes.position.needsUpdate = true; W.geo.attributes.normal.needsUpdate = true; W.geo.attributes.aPaint.needsUpdate = true;
  W.geo.computeBoundingSphere();
  worldTexDirty = true;
  renderer.shadowMap.needsUpdate = true;
  if (W.mode === 'parcelle' && (i0 === 0 || j0 === 0 || i1 === N - 1 || j1 === N - 1)) buildSkirt();
}
// ── bord de la parcelle : une tranche de terre (herbe, terre, pierre), et l'eau vue de côté
function buildSkirt() {
  for (const k of ['skirt', 'skirtW']) if (W[k]) { W[k].parent.remove(W[k]); W[k].geometry.dispose(); W[k] = null; }
  if (W.mode !== 'parcelle') return;
  const N = W.N, base = -9, pos = [], cols = [], wpos = [];
  const layers = [[0, '#5d7f2c'], [0.22, '#4a3424'], [1.4, '#6e5236'], [3.4, '#8a7660'], [99, '#7c7a72']];
  const colAt = (h, y) => { const d = h - y; let a = layers[0], b = layers[1]; for (let i = 0; i < layers.length - 1; i++) if (d >= layers[i][0]) { a = layers[i]; b = layers[i + 1]; } const t = clamp((d - a[0]) / (b[0] - a[0])); return new THREE.Color(a[1]).lerp(new THREE.Color(b[1]), t); };
  const side = (pts) => {   // pts : [x, z, h] le long d'un côté, dans l'ordre
    for (let s = 0; s < pts.length - 1; s++) {
      const [ax, az, ah] = pts[s], [bx, bz, bh] = pts[s + 1];
      const ys = [0, 0.22, 1.4, 3.4, 99];
      for (let r = 0; r < ys.length - 1; r++) {
        const a0 = Math.max(ah - ys[r], base), b0 = Math.max(bh - ys[r], base), A0 = Math.max(ah - ys[r + 1], base), B0 = Math.max(bh - ys[r + 1], base);
        if (a0 <= base && b0 <= base) break;
        const q = [[ax, a0, az], [bx, b0, bz], [bx, B0, bz], [ax, A0, az]], cc = [colAt(ah, a0), colAt(bh, b0), colAt(bh, B0), colAt(ah, A0)];
        for (const t of [[0, 1, 2], [0, 2, 3]]) for (const v of t) { pos.push(...q[v]); cols.push(cc[v].r, cc[v].g, cc[v].b); }
      }
      if (ah < 0 || bh < 0) { const q = [[ax, 0, az], [bx, 0, bz], [bx, Math.min(bh, 0), bz], [ax, Math.min(ah, 0), az]]; for (const t of [[0, 1, 2], [0, 2, 3]]) for (const v of t) wpos.push(...q[v]); }
    }
  };
  const L = (i0, j0, di, dj) => { const p = []; for (let k = 0; k < N; k++) { const i = i0 + di * k, j = j0 + dj * k; p.push([gx(i), gx(j), W.H[gi(i, j)]]); } return p; };
  side(L(0, 0, 1, 0)); side(L(N - 1, N - 1, -1, 0)); side(L(N - 1, 0, 0, 1)); side(L(0, N - 1, 0, -1));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); g.computeVertexNormals();
  skirtMat.side = THREE.DoubleSide;
  W.skirt = new THREE.Mesh(g, skirtMat); W.skirt.receiveShadow = true; scene.add(W.skirt);
  if (wpos.length) { const gw = new THREE.BufferGeometry(); gw.setAttribute('position', new THREE.Float32BufferAttribute(wpos, 3)); W.skirtW = new THREE.Mesh(gw, skirtWMat); waterScene.add(W.skirtW); }
}

// ── carte du monde pour les shaders : hauteur + distance au rivage (chanfrein 2 passes)
let worldTexDirty = true, shoreDirty = true;
function computeShore() {
  const N = W.N, H = W.H, D = W.shore, BIG = 1e4, c = W.cell, d2 = c * Math.SQRT2;
  for (let k = 0; k < N * N; k++) D[k] = BIG;
  // les cellules au bord d'un changement terre / eau sont à distance 0
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = gi(i, j), w = H[k] < 0;
    if ((i < N - 1 && (H[gi(i + 1, j)] < 0) !== w) || (j < N - 1 && (H[gi(i, j + 1)] < 0) !== w) || (i > 0 && (H[gi(i - 1, j)] < 0) !== w) || (j > 0 && (H[gi(i, j - 1)] < 0) !== w)) D[k] = c * 0.5;
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = gi(i, j); let v = D[k];
    if (i > 0) v = Math.min(v, D[k - 1] + c); if (j > 0) v = Math.min(v, D[k - N] + c);
    if (i > 0 && j > 0) v = Math.min(v, D[k - N - 1] + d2); if (i < N - 1 && j > 0) v = Math.min(v, D[k - N + 1] + d2); D[k] = v; }
  for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) { const k = gi(i, j); let v = D[k];
    if (i < N - 1) v = Math.min(v, D[k + 1] + c); if (j < N - 1) v = Math.min(v, D[k + N] + c);
    if (i < N - 1 && j < N - 1) v = Math.min(v, D[k + N + 1] + d2); if (i > 0 && j < N - 1) v = Math.min(v, D[k + N - 1] + d2); D[k] = v; }
  for (let k = 0; k < N * N; k++) D[k] = Math.min(D[k], 60);
  // mer : l'eau reliée au bord de la carte (dans l'île) ; le reste, ce sont des étangs
  const sea = W.sea || (W.sea = new Uint8Array(N * N)); sea.fill(0);
  if (W.mode === 'ile') {
    const q = []; for (let i = 0; i < N; i++) for (const k of [gi(i, 0), gi(i, N - 1), gi(0, i), gi(N - 1, i)]) if (H[k] < 0 && !sea[k]) { sea[k] = 1; q.push(k); }
    while (q.length) { const k = q.pop(), i = k % N, j = (k / N) | 0;
      for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { if (a < 0 || b < 0 || a >= N || b >= N) continue; const kk = gi(a, b); if (!sea[kk] && H[kk] < 0) { sea[kk] = 1; q.push(kk); } } }
  }
  shoreDirty = false;
}
function updateWorldTex() {
  if (!worldTexDirty) return;
  if (shoreDirty) computeShore();
  const N = W.N, d = W.tex.image.data;
  for (let k = 0; k < N * N; k++) { d[k * 4] = W.H[k]; d[k * 4 + 1] = W.shore[k]; }
  W.tex.needsUpdate = true; worldTexDirty = false;
}

// ── pinceaux de terrain
const brushAcc = { target: 0 };
function brushRegion(x, z, r) {
  const c = W.cell, i0 = Math.floor((x - r - W.x0) / c), i1 = Math.ceil((x + r - W.x0) / c), j0 = Math.floor((z - r - W.x0) / c), j1 = Math.ceil((z + r - W.x0) / c);
  return [Math.max(0, i0), Math.max(0, j0), Math.min(W.N - 1, i1), Math.min(W.N - 1, j1)];
}
function terraform(op, x, z, r, dt) {
  const [i0, j0, i1, j1] = brushRegion(x, z, r), H = W.H, N = W.N;
  const rate = op === 'smooth' ? 6 : op === 'flat' ? 5 : 2.4 + r * 0.12;
  const src = op === 'smooth' ? H.slice() : null;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const px = gx(i), pz = gx(j), d = Math.hypot(px - x, pz - z) / r;
    if (d >= 1) continue;
    if (!inPlay(px, pz) && W.mode === 'parcelle' && (i === 0 || j === 0 || i === N - 1 || j === N - 1)) { /* le bord suit quand même */ }
    const f = smooth(1, 0.35, d), k = gi(i, j);
    if (op === 'up') H[k] = Math.min(28, H[k] + rate * dt * f);
    else if (op === 'down') H[k] = Math.max(-5.5, H[k] - rate * dt * f);
    else if (op === 'flat') H[k] = lerp(H[k], brushAcc.target, clamp(rate * dt * f));
    else if (op === 'smooth') {
      let s = 0, n = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue; s += src[gi(ii, jj)]; n++; }
      H[k] = lerp(H[k], s / n, clamp(rate * dt * f));
    }
  }
  shoreDirty = true;
  refreshTerrain(i0 - 1, j0 - 1, i1 + 1, j1 + 1);
}
// chemin : masque peint + léger aplanissement en travers
function paintPath(x, z, r, erase = false) {
  const [i0, j0, i1, j1] = brushRegion(x, z, r + 1), H = W.H;
  let hs = 0, n = 0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(gx(i) - x, gx(j) - z); if (d < r) { hs += H[gi(i, j)]; n++; } }
  const hm = n ? hs / n : 0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const d = Math.hypot(gx(i) - x, gx(j) - z), k = gi(i, j);
    if (erase) { if (d < r + 0.5) { W.P[k] *= smooth(r * 0.4, r + 0.5, d); W.D[k] *= smooth(r * 0.4, r + 0.5, d); } continue; }
    const f = smooth(r + 0.5, r * 0.55, d);
    if (f <= 0) continue;
    W.P[k] = Math.max(W.P[k], f);
    if (H[k] > 0.05 && hm > 0.05) H[k] = lerp(H[k], hm, f * 0.18);
  }
  refreshTerrain(i0 - 1, j0 - 1, i1 + 1, j1 + 1);
}
function paintDirt(x, z, r, k0 = 0.8) {
  const [i0, j0, i1, j1] = brushRegion(x, z, r);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(gx(i) - x, gx(j) - z), k = gi(i, j); W.D[k] = Math.max(W.D[k], smooth(r, r * 0.4, d) * k0); }
}

function initWorld(mode, S, saved) {
  W.mode = mode; W.S = S;
  W.ext = mode === 'ile' ? S * 1.5 : S;
  W.N = Math.min(321, Math.round(W.ext / 0.5) + 1); W.cell = W.ext / (W.N - 1); W.x0 = -W.ext / 2;
  const n = W.N * W.N;
  W.H = new Float32Array(n); W.P = new Float32Array(n); W.D = new Float32Array(n); W.shore = new Float32Array(n);
  if (saved && saved.H && saved.H.length === n) { W.H.set(saved.H); W.P.set(saved.P); W.D.set(saved.D); } else genTerrain();
  if (W.tex) W.tex.dispose();
  W.tex = new THREE.DataTexture(new Float32Array(n * 4), W.N, W.N, THREE.RGBAFormat, THREE.FloatType);
  W.tex.minFilter = W.tex.magFilter = THREE.LinearFilter; W.tex.needsUpdate = true;
  U.tWorld.value = W.tex; U.uMap.value.set(W.x0, W.x0, W.cell, W.N); U.uParcel.value.set(mode === 'parcelle' ? S / 2 : 0, 0, 0);
  shoreDirty = worldTexDirty = true;
  buildTerrainMesh(); buildSkirt(); updateWorldTex();
  fitShadow(W.ext);
}
// rayon souris → sol (marche le long du rayon puis dichotomie)
function rayGround(ro, rd, maxT = 3000) {
  let t = 0, prev = ro.y - hAt(ro.x, ro.z);
  if (prev < 0) return null;
  const step0 = Math.max(0.25, W.cell * 0.6);
  while (t < maxT) {
    const p = ro.y + rd.y * t, h = hAt(ro.x + rd.x * t, ro.z + rd.z * t), d = p - h;
    if (d < 0) {
      let a = t - Math.max(step0, prev * 0.5), b = t;
      for (let k = 0; k < 18; k++) { const m = (a + b) / 2, q = ro.y + rd.y * m - hAt(ro.x + rd.x * m, ro.z + rd.z * m); if (q > 0) a = m; else b = m; }
      return new THREE.Vector3(ro.x + rd.x * b, 0, ro.z + rd.z * b).setY(hAt(ro.x + rd.x * b, ro.z + rd.z * b));
    }
    prev = d; t += Math.max(step0, d * 0.5);
    if (rd.y >= 0 && d > 60) return null;
  }
  return null;
}

// ════════════════════════════════════════════════════════════════════
//  Eau : reprise d'Escale (04-eau.js). Vagues de Gerstner amorties par la profondeur, rouleaux près du rivage,
//  réfraction de la scène (absorption par canal), reflets du ciel et de la côte, reflet du soleil, écume de contact.
//  Un seul niveau d'eau (0) : la mer autour de l'île, et tout ce qu'on creuse.
// ════════════════════════════════════════════════════════════════════
const NW = 8, GRAV = 9.81;
const SEA = { level: 0.4, windA: 3.5 };
const WAVES = [];
(function setupWaves() {
  const r = mulberry32(77);
  const lam = [31, 19, 12.5, 8.1, 5.3, 3.6, 2.4, 1.6], st = [0.055, 0.07, 0.08, 0.085, 0.08, 0.07, 0.06, 0.05];
  for (let i = 0; i < NW; i++) {
    const a = SEA.windA + (r() - 0.5) * (i < 2 ? 0.5 : 1.3), k = TAU / lam[i];
    WAVES.push({ dx: Math.cos(a), dz: Math.sin(a), k, w: Math.sqrt(GRAV * k), A: st[i] / k, ph: r() * TAU });
  }
})();
const WATER_GLSL = /* glsl */`
#define WEXT vec3(0.30, 0.052, 0.038)
`;
const waterU = {
  uTime: U.uTime, uSea: { value: SEA.level }, uChop: { value: 0.85 },
  wv: { value: WAVES.map(w => new THREE.Vector4(w.dx, w.dz, w.k, w.w)) }, wa: { value: WAVES.map(w => new THREE.Vector4(w.A, 0, w.ph, 0)) },
  tWorld: U.tWorld, uMap: U.uMap, uParcel: U.uParcel,
  tScene: { value: null }, tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.5 }, uFar: { value: 2600 },
  uVP: { value: new THREE.Matrix4() }, uInvVP: { value: new THREE.Matrix4() },
  uScat: { value: new THREE.Color('#0c4a6e') }, uSunCol: U.uSunCol, uFogCol: { value: new THREE.Color() }, uFogD: { value: 0.002 },
  ...skyU, uTime: U.uTime,
};
const WAVE_GLSL = /* glsl */`
uniform float uTime, uSea, uChop; uniform vec4 wv[${NW}], wa[${NW}];
${WORLD_GLSL}
float shoreW(vec2 xz, float sd, out float crest){
  float env = smoothstep(18., 3., sd);
  float ph = sd * 0.42 + uTime * 1.25 + vn(xz * 0.03) * 4.;
  float w = pow(0.5 + 0.5 * sin(ph), 4.);
  crest = w * env;
  return w * 0.22 * env * uSea * (0.6 + 0.4 * vn(xz * 0.04 + uTime * 0.03));
}`;
const waterMat = new THREE.ShaderMaterial({
  uniforms: waterU,
  vertexShader: /* glsl */`
    ${NOISE_GLSL}
    ${WAVE_GLSL}
    varying vec3 vWP; varying vec2 vXZ; varying float vJ, vAtt, vCrest, vSd, vFar;
    void main(){
      vec2 xz = (modelMatrix * vec4(position, 1.)).xz;
      vec4 W = worldAt(xz);
      float depth = -W.r, att = clamp(depth / 4., 0.0, 1.) * smoothstep(0., 2.5, W.g + depth);
      float far = 1. - smoothstep(260., 1400., length(xz - cameraPosition.xz));
      vec3 d = vec3(0.); float jx = 0., jz = 0., jxz = 0.;
      for (int i = 0; i < ${NW}; i++) {
        vec4 v = wv[i], a = wa[i];
        float th = dot(v.xy, xz) * v.z - v.w * uTime + a.z, c = cos(th), s = sin(th);
        float A = a.x * uSea * att * far;
        d.x += uChop * A * v.x * c; d.z += uChop * A * v.y * c; d.y += A * s;
        float q = uChop * A * v.z * s;
        jx += q * v.x * v.x; jz += q * v.y * v.y; jxz += q * v.x * v.y;
      }
      float cr; d.y += shoreW(xz, W.g, cr) * far * step(0., depth);
      vJ = (1. - jx) * (1. - jz) - jxz * jxz; vAtt = att; vCrest = cr; vSd = W.g; vFar = far;
      vXZ = xz; vWP = vec3(xz.x + d.x, d.y, xz.y + d.z);
      gl_Position = projectionMatrix * viewMatrix * vec4(vWP, 1.);
    }`,
  fragmentShader: /* glsl */`
    ${NOISE_GLSL}
    ${WAVE_GLSL}
    ${SKY_GLSL}
    ${WATER_GLSL}
    uniform sampler2D tScene, tDepth; uniform vec2 uRes; uniform float uNear, uFar, uFogD;
    uniform mat4 uVP, uInvVP; uniform vec3 uScat, uSunCol, uFogCol;
    varying vec3 vWP; varying vec2 vXZ; varying float vJ, vAtt, vCrest, vSd, vFar;
    float linD(float d){ float z = d * 2. - 1.; return 2. * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
    vec3 worldFromDepth(vec2 uv, float d){ vec4 p = uInvVP * vec4(uv * 2. - 1., d * 2. - 1., 1.); return p.xyz / p.w; }
    vec3 waveNormal(vec2 xz, float dist){
      float nx = 0., nz = 0., ny = 1.;
      for (int i = 0; i < ${NW}; i++) {
        vec4 v = wv[i], a = wa[i];
        float th = dot(v.xy, xz) * v.z - v.w * uTime + a.z, c = cos(th), s = sin(th);
        float A = a.x * uSea * vAtt * vFar, wa_ = v.z * A;
        nx -= v.x * wa_ * c; nz -= v.y * wa_ * c; ny -= uChop * wa_ * s;
      }
      float c0, c1, c2; vec4 W1 = worldAt(xz + vec2(0.5, 0.)), W2 = worldAt(xz + vec2(0., 0.5));
      float h0 = shoreW(xz, vSd, c0), h1 = shoreW(xz + vec2(0.5, 0.), W1.g, c1), h2 = shoreW(xz + vec2(0., 0.5), W2.g, c2);
      nx -= (h1 - h0) * 2.; nz -= (h2 - h0) * 2.;
      vec3 n = normalize(vec3(nx, ny, nz));
      float e = 0.08, rf = (0.22 + 0.12 * uSea) * (1. - smoothstep(30., 160., dist));
      vec2 p1 = xz * 1.3 + vec2(uTime * 0.6, uTime * 0.25), p2 = xz * 3.1 - vec2(uTime * 0.35, -uTime * 0.7);
      float r0 = vn(p1) + vn(p2) * 0.5;
      float rx = vn(p1 + vec2(e, 0.)) + vn(p2 + vec2(e, 0.)) * 0.5, rz = vn(p1 + vec2(0., e)) + vn(p2 + vec2(0., e)) * 0.5;
      return normalize(n + vec3(-(rx - r0) / e, 0., -(rz - r0) / e) * rf * 0.18);
    }
    float foamTex(vec2 p){ return vn(p * 1.7 + uTime * 0.25) * 0.55 + vn(p * 4.3 - uTime * 0.4) * 0.3 + vn(p * 11.) * 0.15; }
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
      if (uParcel.x > 0. && (abs(vXZ.x) > uParcel.x || abs(vXZ.y) > uParcel.x)) discard;
      vec2 suv = gl_FragCoord.xy / uRes;
      vec3 toCam = cameraPosition - vWP; float dist = length(toCam); vec3 Vd = toCam / dist;
      vec3 N = waveNormal(vXZ, dist);
      float NdV = max(dot(N, Vd), 0.);
      float F = 0.02 + 0.98 * pow(1. - NdV, 5.);
      float d0 = texture2D(tDepth, suv).r;
      float thick0 = linD(d0) - dist;
      vec2 ruv = suv + N.xz * 0.035 * clamp(thick0 * 0.25, 0., 1.) * (1. - smoothstep(60., 250., dist));
      float dr = texture2D(tDepth, ruv).r;
      if (linD(dr) < dist) { ruv = suv; dr = d0; }
      vec3 P = worldFromDepth(ruv, dr);
      float path = dr >= 0.99999 ? 400. : length(P - vWP);
      float vdep = vWP.y - P.y;
      vec3 T = exp(-WEXT * path * 1.25);
      vec3 refr = texture2D(tScene, ruv).rgb * T + uScat * (1. - T);
      vec3 Rd = reflect(-Vd, N); Rd.y = abs(Rd.y) + 0.01;
      vec3 refl = skyCol(normalize(Rd));
      vec4 sr = ssr(vWP, normalize(Rd));
      refl = mix(refl, sr.rgb, sr.a * 0.9);
      vec3 col = mix(refr, refl, F);
      vec3 H = normalize(sunD + Vd); float nh = max(dot(N, H), 0.);
      col += uSunCol * (pow(nh, 1400.) * 60. + pow(nh, 160.) * (0.8 + uSea * 0.6)) * smoothstep(-0.05, 0.1, sunD.y);
      float ht = clamp(vWP.y * 1.6, 0., 1.);
      float sss = pow(max(dot(-Vd.xz, normalize(sunD.xz + 1e-4)), 0.), 3.) * ht * (1. - NdV);
      col += vec3(0.1, 0.55, 0.5) * uSunCol * sss * 0.18;
      float ft = foamTex(vXZ);
      float edge = smoothstep(0.12, 0.0, vdep + (ft - 0.5) * 0.1) * (1. - step(0.99999, dr));
      float brk = smoothstep(0.6, 0.95, vCrest) * smoothstep(2.2, 0.4, vdep) * smoothstep(0.5, 0.68, ft);
      float wash = smoothstep(0.5, 0.78, ft) * smoothstep(0.6, 0.05, vdep) * smoothstep(0.1, 0.6, vCrest) * 0.7;
      float foam = clamp(max(edge * 0.75, max(brk, wash)), 0., 1.);
      vec3 fc = vec3(0.95, 0.97, 1.) * (hor * 0.25 + uSunCol * 0.32 * max(sunD.y, 0.15) + 0.35);
      col = mix(col, fc, foam * 0.9);
      float f = 1. - exp(-uFogD * uFogD * dist * dist);
      col = mix(col, uFogCol, f);
      gl_FragColor = vec4(col, 1.);
    }`,
});
let waterMesh = null;
function buildWater() {
  if (waterMesh) { waterScene.remove(waterMesh); waterMesh.geometry.dispose(); }
  let geo;
  if (W.mode === 'parcelle') {
    const n = Math.round(W.S / 0.5);
    geo = new THREE.PlaneGeometry(W.S, W.S, n, n).rotateX(-Math.PI / 2);
  } else {
    const rad = [0]; let r = 0, dr = 0.4;
    while (r < 2400) { r += dr; rad.push(r); if (r > W.ext * 0.55) dr *= 1.07; }
    const SEG = 360, pos = [], idx = [];
    pos.push(0, 0, 0);
    for (let i = 1; i < rad.length; i++) for (let s = 0; s < SEG; s++) { const a = s / SEG * TAU; pos.push(Math.cos(a) * rad[i], 0, Math.sin(a) * rad[i]); }
    for (let s = 0; s < SEG; s++) idx.push(0, 1 + (s + 1) % SEG, 1 + s);
    for (let i = 1; i < rad.length - 1; i++) for (let s = 0; s < SEG; s++) {
      const a = 1 + (i - 1) * SEG + s, b = 1 + (i - 1) * SEG + (s + 1) % SEG, c = a + SEG, d = b + SEG;
      idx.push(a, b, c, b, d, c);
    }
    geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
  }
  waterMesh = new THREE.Mesh(geo, waterMat); waterMesh.frustumCulled = false; waterScene.add(waterMesh);
  SEA.level = W.mode === 'ile' ? 0.45 : 0.12; waterU.uSea.value = SEA.level; waterU.uChop.value = 0.85 / Math.max(1, SEA.level);
}

// ════════════════════════════════════════════════════════════════════
//  Maçonnerie : murs montés pierre par pierre le long d'une ligne (assises décalées, pierres chanfreinées,
//  ouvertures en arc avec claveaux), tours rondes, toits coniques en anneaux de tuiles.
//  Sert aux murs, aux tours, aux ponts et aux soubassements des maisons.
// ════════════════════════════════════════════════════════════════════
const STONE_PAL = ['#b8ab96', '#a89c88', '#c4b8a2', '#9a9080', '#b0a68e', '#cfc3ab', '#bdb09a', '#a49a8a'];
const MOSS = new THREE.Color('#7f8a52');
function stoneCol(rng, pal = STONE_PAL, moss = 0) {
  const c = new THREE.Color(pal[Math.floor(rng() * pal.length)]).multiplyScalar(0.9 + rng() * 0.18);
  if (moss > 0 && rng() < moss) c.lerp(MOSS, 0.35 + rng() * 0.3);
  return c;
}
// échantillonne une polyligne [[x,z],…] tous les ds : points, tangentes, abscisse curviligne
function sampleLine(pts, ds = 0.25) {
  const out = []; let s = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 1e-4) continue;
    const n = Math.max(1, Math.ceil(L / ds));
    for (let k = 0; k < n; k++) { const t = k / n; out.push({ x: lerp(ax, bx, t), z: lerp(az, bz, t), s: s + L * t }); }
    s += L;
  }
  const l = pts[pts.length - 1]; out.push({ x: l[0], z: l[1], s });
  for (let i = 0; i < out.length; i++) {   // tangentes lissées
    const a = out[Math.max(0, i - 2)], b = out[Math.min(out.length - 1, i + 2)], dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1;
    out[i].tx = dx / L; out[i].tz = dz / L;
  }
  out.L = s; return out;
}
function lineAt(sm, s) {   // point de la ligne à l'abscisse s
  if (s <= 0) return sm[0]; if (s >= sm.L) return sm[sm.length - 1];
  let a = 0, b = sm.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (sm[m].s <= s) a = m; else b = m; }
  const p = sm[a], q = sm[b], t = (s - p.s) / Math.max(1e-6, q.s - p.s);
  return { x: lerp(p.x, q.x, t), z: lerp(p.z, q.z, t), tx: lerp(p.tx, q.tx, t), tz: lerp(p.tz, q.tz, t), s };
}
const UP = [0, 1, 0];
// mur : o = { thick, bot(s), top(s), course, len:[a,b], pal, moss, openings:[{s0,s1,ys}], seed, bevel, cap }
function stoneWall(buf, sm, o) {
  const rng = mulberry32(o.seed || 1), L = sm.L, ch0 = o.course || 0.3, [la, lb] = o.len || [0.45, 0.85], th = o.thick;
  if (L < 0.2) return;
  let yMin = Infinity, yMax = -Infinity;
  for (let s = 0; s <= L; s += 0.5) { yMin = Math.min(yMin, o.bot(s)); yMax = Math.max(yMax, o.top(s)); }
  yMin = Math.min(yMin, o.bot(L)); yMax = Math.max(yMax, o.top(L));
  const ops = o.openings || [], ring = 0.42;
  const inOpen = (s, y) => { for (const p of ops) { const sc = (p.s0 + p.s1) / 2, r = (p.s1 - p.s0) / 2, d = s - sc;
    if (Math.abs(d) < r && y < p.ys) return true; if (!p.flat && y >= p.ys && d * d + (y - p.ys) * (y - p.ys) < (r + ring) * (r + ring)) return true; } return false; };
  let y = Math.floor(yMin / ch0) * ch0, k = 0;
  while (y < yMax - 0.02) {
    const ch = ch0 * (0.82 + rng() * 0.36), y1 = y + ch;
    const breaks = []; for (const p of ops) if (y < p.ys + 0.05) breaks.push(p.s0, p.s1);
    let s = -(k % 2) * (la + lb) * 0.25 - rng() * 0.2;
    while (s < L) {
      let l = la + rng() * (lb - la); for (const b of breaks) if (b > s + 0.12 && b < s + l) l = b - s;
      const sa = Math.max(0, s), sb = Math.min(L, s + l); s += l;
      if (sb - sa < 0.12) continue;
      const smid = (sa + sb) / 2, bt = o.bot(smid), tp = o.top(smid);
      let ya = y, yb = y1;
      if (yb < bt - 0.05 || ya >= tp - 0.06) continue;
      if (yb > tp) yb = tp;
      if (yb - ya < 0.08) continue;
      if (inOpen(smid, (ya + yb) / 2) || inOpen(sa + 0.06, ya + 0.04) || inOpen(sb - 0.06, ya + 0.04)) continue;
      const p = lineAt(sm, smid), u = [p.tx, 0, p.tz], w = [-p.tz, 0, p.tx], off = (rng() - 0.5) * 0.05;
      const c = stoneCol(rng, o.pal, (o.moss || 0) * smooth(bt + 1.2, bt, ya));
      if (o.plain) buf.box(p.x + w[0] * off, (ya + yb) / 2, p.z + w[2] * off, u, UP, w, (sb - sa) / 2 - 0.012, (yb - ya) / 2 - 0.012, th / 2 * (0.97 + rng() * 0.06), c);
      else buf.stone(p.x + w[0] * off, (ya + yb) / 2, p.z + w[2] * off, u, UP, w, (sb - sa) / 2 - 0.012, (yb - ya) / 2 - 0.012, th / 2 * (0.97 + rng() * 0.06), c, o.bevel ?? 0.05);
    }
    y = y1; k++;
  }
  // claveaux des arcs
  for (const p of ops) {
    if (p.flat || p.ys > 50) continue;
    const sc = (p.s0 + p.s1) / 2, r = (p.s1 - p.s0) / 2, q = lineAt(sm, sc), T = [q.tx, 0, q.tz], w = [-q.tz, 0, q.tx];
    const n = Math.max(5, Math.round(Math.PI * (r + ring / 2) / 0.3)) | 1;
    for (let i = 0; i < n; i++) {
      const a = Math.PI * (1 - (i + 0.5) / n), ca = Math.cos(a), sa = Math.sin(a), rr = r + ring / 2;
      const rad = [T[0] * ca, sa, T[2] * ca], tan = [-T[0] * sa, ca, -T[2] * sa];
      buf.stone(q.x + T[0] * ca * rr, p.ys + sa * rr, q.z + T[2] * ca * rr, rad, tan, w, ring / 2 - 0.015, Math.PI * rr / n / 2 - 0.015, th / 2 + 0.03, stoneCol(rng, o.pal).multiplyScalar(1.06), 0.04);
    }
  }
}
// merlons de part et d'autre du chemin de ronde
function crenels(buf, sm, o) {
  const rng = mulberry32((o.seed || 1) + 7), step = 1.15, wid = 0.62, h = 0.62, side = 0.24;
  for (let s = 0.4; s < sm.L - 0.3; s += step) {
    const sb = Math.min(sm.L - 0.05, s + wid), smid = (s + sb) / 2, p = lineAt(sm, smid), tp = o.top(smid);
    if ((o.skip && o.skip(smid))) continue;
    const u = [p.tx, 0, p.tz], w = [-p.tz, 0, p.tx];
    for (const sd of [-1, 1]) {
      const off = sd * (o.thick / 2 - side / 2);
      buf.stone(p.x + w[0] * off, tp + h / 2, p.z + w[2] * off, u, UP, w, (sb - s) / 2 - 0.015, h / 2, side / 2, stoneCol(rng, o.pal), 0.05);
    }
  }
}
// tour ronde en assises, avec créneaux ; renvoie la hauteur du sommet
function stoneTower(buf, cx, cz, R, bot, top, o = {}) {
  const rng = mulberry32(o.seed || 3), th = 0.55, ch0 = 0.32;
  let y = Math.floor(bot / ch0) * ch0, k = 0;
  while (y < top - 0.02) {
    const ch = ch0 * (0.85 + rng() * 0.3), y1 = Math.min(top, y + ch), n = Math.max(9, Math.round(TAU * R / 0.62)), a0 = (k % 2) * 0.5 / n * TAU + rng() * 0.1;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i + 0.5) / n * TAU, rc = R - th / 2, ca = Math.cos(a), sa = Math.sin(a);
      if (o.door && y < bot + 2.2 && Math.abs(angDiff(a, o.door)) < 0.32) continue;
      buf.stone(cx + ca * rc, (y + y1) / 2, cz + sa * rc, [-sa, 0, ca], UP, [ca, 0, sa], TAU * R / n / 2 - 0.015, (y1 - y) / 2 - 0.012, th / 2, stoneCol(rng, o.pal, 0.25 * smooth(bot + 1.5, bot, y)), 0.05);
    }
    // meurtrières
    if (k % 6 === 4 && y > bot + 1.5) for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + k; buf.box(cx + Math.cos(a) * (R + 0.005), y + 0.35, cz + Math.sin(a) * (R + 0.005), [-Math.sin(a), 0, Math.cos(a)], UP, [Math.cos(a), 0, Math.sin(a)], 0.07, 0.35, 0.02, new THREE.Color('#1a1714')); }
    y = y1; k++;
  }
  // plancher et cordon
  buf.box(cx, top - 0.05, cz, [1, 0, 0], UP, [0, 0, 1], R - 0.2, 0.05, R - 0.2, new THREE.Color('#8a7f6e'));
  const n = Math.round(TAU * R / 0.8);
  for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU, ca = Math.cos(a), sa = Math.sin(a);
    buf.stone(cx + ca * (R + 0.04), top + 0.08, cz + sa * (R + 0.04), [-sa, 0, ca], UP, [ca, 0, sa], TAU * R / n / 2 - 0.01, 0.09, 0.32, stoneCol(rng, o.pal).multiplyScalar(1.05), 0.04); }
  if (o.crenels !== false) {
    const m = Math.max(6, Math.round(TAU * R / 1.1));
    for (let i = 0; i < m; i++) { const a = i / m * TAU, ca = Math.cos(a), sa = Math.sin(a);
      buf.stone(cx + ca * (R - 0.12), top + 0.5, cz + sa * (R - 0.12), [-sa, 0, ca], UP, [ca, 0, sa], TAU * R / m * 0.28, 0.32, 0.14, stoneCol(rng, o.pal), 0.05); }
  }
  return top;
}
// toit conique : anneaux de tuiles qui se chevauchent (comme des écailles), épi au sommet
function coneRoof(buf, cx, y0, cz, R, H, col, seed = 5) {
  const rng = mulberry32(seed), rows = Math.max(5, Math.round(H / 0.32)), seg = Math.max(14, Math.round(TAU * R / 0.5));
  for (let i = 0; i < rows; i++) {
    const t0 = i / rows, t1 = Math.min(1, (i + 1.35) / rows), r0 = R * (1 - t0), r1 = R * (1 - t1), ya = y0 + H * t0, yb = y0 + H * t1;
    for (let k = 0; k < seg; k++) {
      const a0 = (k + (i % 2) * 0.5) / seg * TAU, a1 = (k + 1 + (i % 2) * 0.5) / seg * TAU;
      const c = col.clone().multiplyScalar(0.84 + rng() * 0.26 - t0 * 0.08);
      const P = (r, a, yy) => [cx + Math.cos(a) * r, yy, cz + Math.sin(a) * r], lip = 0.06;
      buf.quad(P(r0 + lip, a0, ya - lip * 0.6), P(r0 + lip, a1, ya - lip * 0.6), P(r1, a1, yb), P(r1, a0, yb), c, [cx, y0 + H * 0.3, cz]);
      buf.quad(P(r0 + lip, a0, ya - lip * 0.6), P(r0 + lip, a1, ya - lip * 0.6), P(r0 - 0.04, a1, ya + 0.04), P(r0 - 0.04, a0, ya + 0.04), shade(c, 0.6), [cx, ya + 1, cz]);
    }
  }
  buf.stone(cx, y0 + H + 0.25, cz, [1, 0, 0], UP, [0, 0, 1], 0.06, 0.35, 0.06, new THREE.Color('#5a4a3a'), 0.02);
  buf.stone(cx, y0 + H + 0.62, cz, [0.7, 0, 0.7], [0, 1, 0], [-0.7, 0, 0.7], 0.08, 0.08, 0.08, new THREE.Color('#c8a040'), 0.03);
}
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

// ════════════════════════════════════════════════════════════════════
//  Murs : rempart (créneaux, tours aux bouts et aux angles), muret (pierres sèches, couvertine), clôture (bois).
//  Un chemin qui traverse un mur y ouvre une porte en arc (rempart) ou un passage (muret, clôture).
// ════════════════════════════════════════════════════════════════════
const STATE = { walls: [], houses: [], plants: [], bridges: [], nextId: 1 };
const WALL_T = {
  rempart: { thick: 1.0, h: 3.3, course: 0.3, len: [0.45, 0.85], moss: 0.5 },
  muret: { thick: 0.55, h: 0.95, course: 0.2, len: [0.28, 0.6], moss: 0.6 },
  cloture: { thick: 0.12, h: 1.05 },
};
const ROOF_COLS = ['#a4513a', '#4e5d73', '#8c4a32', '#5a6a7e', '#b0603e'];
const wallGroup = new THREE.Group(); scene.add(wallGroup);
const towerGroup = new THREE.Group(); scene.add(towerGroup);
const WMESH = new Map();
const woodCol = () => new THREE.Color('#6b4c33').multiplyScalar(0.85 + rnd() * 0.25);

function wallProfile(w) {
  const T = WALL_T[w.type], sm = sampleLine(w.pts, 0.25), n = Math.max(2, Math.ceil(sm.L / 0.25) + 1), G = new Float32Array(n), Bt = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = lineAt(sm, i * 0.25), wx = -p.tz * T.thick / 2, wz = p.tx * T.thick / 2;
    const h0 = hAt(p.x, p.z), h1 = hAt(p.x + wx, p.z + wz), h2 = hAt(p.x - wx, p.z - wz);
    G[i] = (h0 + h1 + h2) / 3; Bt[i] = Math.min(h0, h1, h2) - 0.35;
  }
  const S = new Float32Array(n), win = w.type === 'cloture' ? 2 : 6;   // ligne de faîte lissée
  for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = -win; k <= win; k++) { const j = clamp(i + k, 0, n - 1); s += G[j]; c++; } S[i] = Math.max(s / c, G[i] - 0.25); }
  const at = (A, s) => { const f = clamp(s / 0.25, 0, n - 1), i = Math.min(n - 2, Math.floor(f)), t = f - i; return lerp(A[i], A[i + 1], t); };
  // ouvertures : là où un chemin croise la ligne du mur
  const openings = [];
  let run = -1;
  for (let i = 0; i <= n; i++) {
    const p = i < n ? lineAt(sm, i * 0.25) : null, onPath = p && pathAt(p.x, p.z) > 0.45 && hAt(p.x, p.z) > -0.05;
    if (onPath && run < 0) run = i;
    if (!onPath && run >= 0) {
      const s0 = run * 0.25, s1 = (i - 1) * 0.25, sc = (s0 + s1) / 2, half = clamp((s1 - s0) / 2 + 0.3, 0.9, 1.6);
      if (sc - half > 0.4 && sc + half < sm.L - 0.4) openings.push({ s0: sc - half, s1: sc + half });
      run = -1;
    }
  }
  return { T, sm, top: s => at(S, s) + T.h, ground: s => at(G, s), bot: s => at(Bt, s), openings };
}
function buildWallMesh(w) {
  const buf = new Buf(), pr = wallProfile(w), T = pr.T, seed = w.id * 13 + 1;
  if (pr.sm.L < 0.3) return null;
  if (w.type === 'cloture') {
    const rng = mulberry32(seed), sm = pr.sm, L = sm.L, n = Math.max(1, Math.round(L / 1.7));
    const gate = s => pr.openings.some(o => s > o.s0 + 0.2 && s < o.s1 - 0.2);
    for (let i = 0; i <= n; i++) {
      const s = i / n * L, p = lineAt(sm, s), g = hAt(p.x, p.z), u = [p.tx, 0, p.tz], wv = [-p.tz, 0, p.tx];
      buf.stone(p.x, g + 0.5, p.z, u, UP, wv, 0.075, 0.62, 0.075, new THREE.Color('#5c4230').multiplyScalar(0.85 + rng() * 0.3), 0.02);
      if (i === n) break;
      for (const ry of [0.42, 0.85]) {   // lisses (une planche par travée)
        const s2 = (i + 1) / n * L, q = lineAt(sm, s2);
        if (gate((s + s2) / 2)) continue;
        const g2 = hAt(q.x, q.z), mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2, dy = (g2 - g), len = Math.hypot(q.x - p.x, q.z - p.z);
        const dir = [(q.x - p.x) / len, dy / Math.hypot(len, dy), (q.z - p.z) / len]; const dl = Math.hypot(dir[0], dir[1], dir[2]); dir[0] /= dl; dir[1] /= dl; dir[2] /= dl;
        const upv = [-dir[0] * dir[1], 1 - dir[1] * dir[1], -dir[2] * dir[1]], ul = Math.hypot(...upv); upv[0] /= ul; upv[1] /= ul; upv[2] /= ul;
        buf.box(mx + wv[0] * 0.06, (g + g2) / 2 + ry, mz + wv[2] * 0.06, dir, upv, wv, Math.hypot(len, dy) / 2 + 0.06, 0.05, 0.025, new THREE.Color('#8a6a48').multiplyScalar(0.85 + rng() * 0.3));
      }
    }
  } else {
    // les ouvertures du rempart sont en arc ; celles du muret vont jusqu'en haut
    const ops = pr.openings.map(o => {
      if (w.type === 'muret') return { s0: o.s0, s1: o.s1, ys: 99 };
      const sc = (o.s0 + o.s1) / 2, r = (o.s1 - o.s0) / 2, g = pr.ground(sc);
      return { s0: o.s0, s1: o.s1, ys: Math.min(g + 1.75, pr.top(sc) - r - 0.6) };
    });
    stoneWall(buf, pr.sm, { thick: T.thick, bot: pr.bot, top: pr.top, course: T.course, len: T.len, openings: ops, moss: T.moss, seed });
    if (w.type === 'rempart') crenels(buf, pr.sm, { thick: T.thick, top: pr.top, seed });
    else {   // couvertine : pierres plates posées sur la tranche
      const rng = mulberry32(seed + 5);
      for (let s = 0; s < pr.sm.L; ) {
        const l = 0.35 + rng() * 0.35, sb = Math.min(pr.sm.L, s + l), sc = (s + sb) / 2, p = lineAt(pr.sm, sc);
        if (!ops.some(o => sc > o.s0 && sc < o.s1) && sb - s > 0.12) buf.stone(p.x, pr.top(sc) + 0.07, p.z, [p.tx, 0, p.tz], UP, [-p.tz, 0, p.tx], (sb - s) / 2 - 0.01, 0.07 + rng() * 0.03, T.thick / 2 + 0.06, stoneCol(rng).multiplyScalar(1.05), 0.03);
        s = sb;
      }
      for (const o of ops) for (const s of [o.s0 - 0.25, o.s1 + 0.25]) {   // piliers de part et d'autre du passage
        const p = lineAt(pr.sm, s), g = pr.ground(s);
        stoneWall(buf, sampleLine([[p.x - p.tx * 0.3, p.z - p.tz * 0.3], [p.x + p.tx * 0.3, p.z + p.tz * 0.3]], 0.1), { thick: T.thick + 0.12, bot: () => pr.bot(s), top: () => g + T.h + 0.35, course: 0.22, len: [0.25, 0.35], seed: seed + s * 10 | 0 });
        buf.stone(p.x, g + T.h + 0.45, p.z, [p.tx, 0, p.tz], UP, [-p.tz, 0, p.tx], 0.36, 0.08, T.thick / 2 + 0.12, stoneCol(rng).multiplyScalar(1.08), 0.04);
      }
    }
  }
  const m = new THREE.Mesh(buf.geo(), stoneMat); m.castShadow = m.receiveShadow = true;
  return m;
}
function rebuildWall(w) {
  const old = WMESH.get(w.id); if (old) { wallGroup.remove(old); old.geometry.dispose(); WMESH.delete(w.id); }
  const m = buildWallMesh(w); if (m) { wallGroup.add(m); WMESH.set(w.id, m); }
}
function removeWallMesh(id) { const old = WMESH.get(id); if (old) { wallGroup.remove(old); old.geometry.dispose(); WMESH.delete(id); } }
// tours : bouts et angles marqués des remparts (fusionnées si proches)
function towerSpots() {
  const T = [];
  const add = (x, z) => { for (const t of T) if (Math.hypot(t.x - x, t.z - z) < 3) { t.x = (t.x + x) / 2; t.z = (t.z + z) / 2; return; } T.push({ x, z }); };
  for (const w of STATE.walls) {
    if (w.type !== 'rempart') continue;
    const sm = sampleLine(w.pts, 0.5); if (sm.L < 1) continue;
    const a = w.pts[0], b = w.pts[w.pts.length - 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1.2 && sm.L > 6) {} else { add(a[0], a[1]); add(b[0], b[1]); }
    let last = -99;
    for (let s = 2; s < sm.L - 2; s += 0.5) {
      const p = lineAt(sm, s - 2), q = lineAt(sm, s + 2), turn = Math.abs(angDiff(Math.atan2(p.tz, p.tx), Math.atan2(q.tz, q.tx)));
      if (turn > 1.0 && s - last > 6) { const c = lineAt(sm, s); add(c.x, c.z); last = s; }
    }
  }
  return T;
}
function rebuildTowers() {
  towerGroup.children.forEach(c => c.geometry.dispose()); towerGroup.clear();
  const spots = towerSpots(); if (!spots.length) return;
  const buf = new Buf();
  spots.forEach((t, i) => {
    const R = 1.75, seed = Math.round(t.x * 7 + t.z * 13);
    let g = Infinity, gm = 0; for (let k = 0; k < 8; k++) { const a = k / 8 * TAU, h = hAt(t.x + Math.cos(a) * R, t.z + Math.sin(a) * R); g = Math.min(g, h); gm += h / 8; }
    const top = gm + WALL_T.rempart.h + 2.4;
    stoneTower(buf, t.x, t.z, R, g - 0.4, top, { seed });
    const rc = new THREE.Color(ROOF_COLS[Math.abs(seed) % ROOF_COLS.length]);
    // la toiture repose sur un anneau de corbeaux
    coneRoof(buf, t.x, top + 0.75, t.z, R + 0.35, R * 2.1, rc, seed);
    for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; buf.box(t.x + Math.cos(a) * (R - 0.1), top + 0.62, t.z + Math.sin(a) * (R - 0.1), [Math.cos(a), 0, Math.sin(a)], UP, [-Math.sin(a), 0, Math.cos(a)], 0.08, 0.14, 0.08, new THREE.Color('#4e3a2a')); }
  });
  const m = new THREE.Mesh(buf.geo(), stoneMat); m.castShadow = m.receiveShadow = true; towerGroup.add(m);
}
function wallBBox(w, pad = 2) { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, z] of w.pts) { a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z); } return [a - pad, b - pad, c + pad, d + pad]; }
const bbHit = (A, B) => A[0] <= B[2] && A[2] >= B[0] && A[1] <= B[3] && A[3] >= B[1];
// distance d'un point à un mur
function wallDist(w, x, z) { let d = Infinity; for (let i = 0; i < w.pts.length - 1; i++) d = Math.min(d, segDist(x, z, ...w.pts[i], ...w.pts[i + 1])); return w.pts.length === 1 ? Math.hypot(x - w.pts[0][0], z - w.pts[0][1]) : d; }
// gomme : retire les points dans le rayon et coupe la polyligne
function eraseWalls(x, z, r) {
  let changed = false; const out = [];
  for (const w of STATE.walls) {
    if (wallDist(w, x, z) > r + 0.6) { out.push(w); continue; }
    changed = true; removeWallMesh(w.id);
    const fine = []; for (let i = 0; i < w.pts.length - 1; i++) { const [ax, az] = w.pts[i], [bx, bz] = w.pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.4)); for (let k = 0; k < n; k++) fine.push([lerp(ax, bx, k / n), lerp(az, bz, k / n)]); }
    fine.push(w.pts[w.pts.length - 1]);
    let cur = [];
    const flush = () => { if (cur.length >= 2 && sampleLine(cur, 1).L > 0.8) { const nw = { id: STATE.nextId++, type: w.type, pts: simplifyLine(cur, 0.05) }; out.push(nw); rebuildWall(nw); } cur = []; };
    for (const p of fine) { if (Math.hypot(p[0] - x, p[1] - z) < r) flush(); else cur.push(p); }
    flush();
  }
  if (changed) { STATE.walls = out; rebuildTowers(); }
  return changed;
}
function simplifyLine(pts, tol) {   // Douglas-Peucker
  if (pts.length < 3) return pts.slice();
  let dm = 0, im = 0; const [ax, az] = pts[0], [bx, bz] = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) { const d = segDist(pts[i][0], pts[i][1], ax, az, bx, bz); if (d > dm) { dm = d; im = i; } }
  if (dm < tol) return [pts[0], pts[pts.length - 1]];
  return simplifyLine(pts.slice(0, im + 1), tol).slice(0, -1).concat(simplifyLine(pts.slice(im), tol));
}
function chaikin(pts, it = 2) {
  for (let k = 0; k < it; k++) {
    if (pts.length < 3) return pts;
    const o = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1]; o.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]); }
    o.push(pts[pts.length - 1]); pts = o;
  }
  return pts;
}
// accroche les bouts d'un nouveau mur aux bouts des murs existants du même type
function snapWallEnds(pts, type) {
  for (const end of [0, pts.length - 1]) {
    let best = null, bd = 1.6;
    for (const w of STATE.walls) { if (w.type !== type) continue; for (const e of [w.pts[0], w.pts[w.pts.length - 1]]) { const d = Math.hypot(e[0] - pts[end][0], e[1] - pts[end][1]); if (d < bd) { bd = d; best = e; } } }
    if (best) pts[end] = [best[0], best[1]];
  }
  return pts;
}

// ════════════════════════════════════════════════════════════════════
//  Maisons : on trace la longueur (le faîtage) au sol, la maison se construit.
//  Soubassement de pierre qui épouse la pente, étages (1 à 3), fenêtres à volets, porte, toit de tuiles, cheminée.
//  Styles : pierre, colombages, enduit.
// ════════════════════════════════════════════════════════════════════
const houseGroup = new THREE.Group(); scene.add(houseGroup);
const HMESH = new Map();
const PLASTER = ['#efe6d2', '#f2dfc0', '#e9d3b4', '#f4ede0', '#e7c9a8', '#dfe4dc', '#ecd7c6'];
const SHUTTER = ['#5b7f8c', '#7a8f5a', '#a8553e', '#3f5f7a', '#c9a24a', '#6e8f86', '#8a4f5c'];
const FLOOR_H = 2.7;
function houseFrame(h) {
  const u = [Math.cos(h.a), 0, Math.sin(h.a)], w = [-Math.sin(h.a), 0, Math.cos(h.a)];
  const P = (su, sw, y = 0) => [h.x + u[0] * su + w[0] * sw, y, h.z + u[2] * su + w[2] * sw];
  return { u, w, P };
}
function houseGround(h) {
  const { P } = houseFrame(h); let gmin = Infinity, gmax = -Infinity;
  for (let a = -1; a <= 1.001; a += 0.25) for (let b = -1; b <= 1.001; b += 0.5) { const p = P(a * h.L / 2, b * h.Wd / 2), g = hAt(p[0], p[2]); gmin = Math.min(gmin, g); gmax = Math.max(gmax, g); }
  return { gmin, gmax, floor0: Math.max(gmax, 0.1) + 0.3 };
}
function houseContains(h, x, z, pad = 0) {
  const dx = x - h.x, dz = z - h.z, lu = dx * Math.cos(h.a) + dz * Math.sin(h.a), lw = -dx * Math.sin(h.a) + dz * Math.cos(h.a);
  return Math.abs(lu) < h.L / 2 + pad && Math.abs(lw) < h.Wd / 2 + pad;
}
function buildHouse(h) {
  const rng = mulberry32(h.seed), buf = new Buf(), glass = new Buf();
  const { u, w, P } = houseFrame(h), { floor0 } = houseGround(h);
  const L = h.L, Wd = h.Wd, nf = h.floors, ytop = floor0 + nf * FLOOR_H;
  const plaster = new THREE.Color(PLASTER[Math.floor(rng() * PLASTER.length)]), shut = new THREE.Color(SHUTTER[Math.floor(rng() * SHUTTER.length)]);
  const roofC = new THREE.Color(h.style === 'pierre' ? pick2(rng, ['#4e5d73', '#5a6a7e', '#a4513a']) : pick2(rng, ['#a4513a', '#b0603e', '#8c4a32', '#4e5d73']));
  const wood = new THREE.Color('#5a3e2a'), frameC = new THREE.Color(rng() < 0.5 ? '#efe9da' : '#7a5a3c'), dark = new THREE.Color('#2a2018');
  const off = (p, d, k) => [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k];
  // ── soubassement (et murs entiers pour le style pierre)
  const ring = [P(-L / 2 + 0.2, -Wd / 2 + 0.2), P(L / 2 - 0.2, -Wd / 2 + 0.2), P(L / 2 - 0.2, Wd / 2 - 0.2), P(-L / 2 + 0.2, Wd / 2 - 0.2), P(-L / 2 + 0.2, -Wd / 2 + 0.2)].map(p => [p[0], p[2]]);
  const smR = sampleLine(ring, 0.25);
  const stoneTop = h.style === 'pierre' ? ytop : h.style === 'colombage' ? floor0 + FLOOR_H : floor0 + 0.45;
  const doorSu = (rng() - 0.5) * Math.max(0, L - 3.2), doorS = (L - 0.4) + (Wd - 0.4) + (L / 2 - 0.2 - doorSu), arched = h.style !== 'enduit';
  const doorOp = arched ? { s0: doorS - 0.55, s1: doorS + 0.55, ys: floor0 + 1.55 } : { s0: doorS - 0.52, s1: doorS + 0.52, ys: floor0 + 0.6, flat: true };
  stoneWall(buf, smR, { thick: 0.5, bot: s => { const p = lineAt(smR, s); return hAt(p.x, p.z) - 0.4; }, top: () => stoneTop, course: 0.28, len: [0.4, 0.75], seed: h.seed, plain: true, moss: 0.4, openings: [doorOp] });
  // ── murs enduits : un volume par étage au-dessus du soubassement
  const plasterFrom = stoneTop;
  if (plasterFrom < ytop - 0.05) {
    const jet = h.style === 'colombage' ? 0.12 : 0;
    for (let f = 0; f < nf; f++) {
      const y0 = Math.max(plasterFrom, floor0 + f * FLOOR_H), y1 = floor0 + (f + 1) * FLOOR_H; if (y1 <= y0 + 0.05) continue;
      const ex = jet;
      const c = [h.x, (y0 + y1) / 2, h.z];
      buf.box(c[0], c[1], c[2], u, UP, w, L / 2 - 0.15 + ex, (y1 - y0) / 2, Wd / 2 - 0.15 + ex, plaster.clone().multiplyScalar(0.97 + rng() * 0.05));
      if (h.style === 'colombage') {   // pans de bois
        const hu = L / 2 - 0.12 + ex, hw = Wd / 2 - 0.12 + ex;
        for (const sw of [-1, 1]) {
          const face = (su) => P(su, sw * hw);
          const fb = face(0);
          buf.box(fb[0], y0 + 0.08, fb[2], u, UP, w, hu, 0.08, 0.05, wood); buf.box(fb[0], y1 - 0.08, fb[2], u, UP, w, hu, 0.08, 0.05, wood);   // sablières
          const np = Math.max(2, Math.round(L / 1.3));
          for (let i = 0; i <= np; i++) { const su = -hu + i / np * hu * 2, p = face(su); buf.box(p[0], (y0 + y1) / 2, p[2], u, UP, w, 0.07, (y1 - y0) / 2, 0.05, wood);
            if (i < np && (i + f) % 2 === 0) { const su2 = -hu + (i + 1) / np * hu * 2, q = face((su + su2) / 2), dl = Math.hypot(su2 - su, y1 - y0 - 0.3), dir = [u[0] * (su2 - su) / dl, (y1 - y0 - 0.3) / dl, u[2] * (su2 - su) / dl];
              const up2 = [-dir[0] * dir[1], 1 - dir[1] * dir[1], -dir[2] * dir[1]], ul = Math.hypot(...up2);
              buf.box(q[0], (y0 + y1) / 2, q[2], dir, up2.map(v => v / ul), w, dl / 2, 0.06, 0.045, wood); }
          }
        }
        for (const su of [-1, 1]) { const p = P(su * hu, 0); buf.box(p[0], y0 + 0.08, p[2], w, UP, u, hw, 0.08, 0.05, wood); buf.box(p[0], y1 - 0.08, p[2], w, UP, u, hw, 0.08, 0.05, wood); }
      }
    }
    if (h.style === 'enduit') {   // chaînages d'angle en pierre
      for (const [su, sw] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) for (let y = plasterFrom, k = 0; y < ytop - 0.1; y += 0.34, k++) {
        const big = k % 2 === 0, p = P(su * (L / 2 - 0.15 - (big ? 0.18 : 0.1)), sw * (Wd / 2 - 0.13));
        const q = P(su * (L / 2 - 0.13), sw * (Wd / 2 - 0.15 - (big ? 0.1 : 0.18)));
        buf.stone(p[0], y + 0.16, p[2], u, UP, w, big ? 0.22 : 0.12, 0.15, 0.05, stoneCol(rng), 0.02);
        buf.stone(q[0], y + 0.16, q[2], w, UP, u, big ? 0.12 : 0.22, 0.15, 0.05, stoneCol(rng), 0.02);
      }
    }
  }
  // ── fenêtres, volets, jardinières ; porte sur la façade avant (+w)
  const windowAt = (fx, fy, fz, nrm, along, big = 1, shutters = true) => {
    const ww = 0.36 * big, hh = 0.5 * big, P0 = [fx, fy, fz];
    glass.box(...off(P0, nrm, 0.02), along, UP, nrm, ww, hh, 0.03, new THREE.Color('#ffffff'));
    for (const [dy, hy, dx, hx] of [[hh + 0.05, 0.05, 0, ww + 0.1], [-hh - 0.05, 0.06, 0, ww + 0.14], [0, hh, ww + 0.05, 0.05], [0, hh, -ww - 0.05, 0.05], [0, hh, 0, 0.025]]) {
      const p = [fx + along[0] * dx, fy + dy, fz + along[2] * dx];
      buf.box(...off(p, nrm, 0.05), along, UP, nrm, hx, hy, dy < -0.1 ? 0.09 : 0.04, dy < -0.1 ? stoneCol(rng).multiplyScalar(1.1) : frameC);
    }
    if (shutters) for (const sd of [-1, 1]) { const p = [fx + along[0] * sd * (ww * 1.55 + 0.05), fy, fz + along[2] * sd * (ww * 1.55 + 0.05)]; buf.box(...off(p, nrm, 0.07), along, UP, nrm, ww * 0.52, hh + 0.02, 0.025, shut.clone().multiplyScalar(0.9 + rng() * 0.15)); }
    if (shutters && rng() < 0.45 && fy < floor0 + FLOOR_H * 2) {   // jardinière fleurie
      const p = [fx, fy - hh - 0.16, fz]; buf.box(...off(p, nrm, 0.16), along, UP, nrm, ww + 0.05, 0.08, 0.1, wood);
      const fc = [new THREE.Color('#d8443a'), new THREE.Color('#f2c84a'), new THREE.Color('#e88ab0'), new THREE.Color('#f4f0e8')][Math.floor(rng() * 4)];
      for (let k = 0; k < 5; k++) { const dx = (k / 4 - 0.5) * ww * 1.8, q = [p[0] + along[0] * dx, p[1] + 0.12 + rng() * 0.05, p[2] + along[2] * dx]; buf.stone(...off(q, nrm, 0.17), along, UP, nrm, 0.07, 0.06, 0.06, k % 2 ? new THREE.Color('#4e7a30') : fc, 0.03); }
    }
  };
  for (let f = 0; f < nf; f++) {
    const fy = floor0 + f * FLOOR_H + 1.45;
    for (const sw of [-1, 1]) {
      const nw = Math.max(1, Math.floor((L - 1.0) / 2.1)), nrm = [w[0] * sw, 0, w[2] * sw], hw = Wd / 2 - 0.15 + (h.style === 'colombage' && fy > stoneTop ? 0.12 : 0) + (fy < stoneTop ? 0.2 : 0);
      for (let i = 0; i < nw; i++) {
        const su = (i + 0.5) / nw * (L - 1.2) - (L - 1.2) / 2;
        if (f === 0 && sw === 1 && Math.abs(su - doorSu) < 1.1) continue;
        const p = P(su, sw * hw); windowAt(p[0], fy, p[2], nrm, u);
      }
    }
    for (const su of [-1, 1]) { if (Wd < 3.6) continue; const nrm = [u[0] * su, 0, u[2] * su], p = P(su * (L / 2 - 0.15 + (h.style === 'colombage' && fy > stoneTop ? 0.12 : 0) + (fy < stoneTop ? 0.2 : 0)), 0); windowAt(p[0], fy, p[2], nrm, w, 0.85); }
  }
  {   // porte
    const hw = arched ? Wd / 2 - 0.2 : Wd / 2 - 0.15, p = P(doorSu, hw), nrm = w, gy = floor0, dh = arched ? 1.85 : 2.0;
    if (arched) buf.box(...off([p[0], gy + 1.2, p[2]], nrm, -0.12), u, UP, nrm, 0.62, 1.2, 0.04, dark);   // fond sombre sous l'arc
    buf.box(...off([p[0], gy + dh / 2, p[2]], nrm, 0.03), u, UP, nrm, 0.5, dh / 2, 0.05, wood.clone().multiplyScalar(1.15));
    for (let k = -2; k <= 2; k++) buf.box(...off([p[0] + u[0] * k * 0.2, gy + dh / 2, p[2] + u[2] * k * 0.2], nrm, 0.07), u, UP, nrm, 0.012, dh / 2 - 0.05, 0.01, dark);
    if (!arched) {
      const lintel = stoneCol(rng).multiplyScalar(1.08);
      buf.stone(...off([p[0], gy + 2.12, p[2]], nrm, 0.07), u, UP, nrm, 0.72, 0.12, 0.08, lintel, 0.03);
      for (const sd of [-1, 1]) buf.stone(...off([p[0] + u[0] * sd * 0.62, gy + 1.0, p[2] + u[2] * sd * 0.62], nrm, 0.07), u, UP, nrm, 0.1, 1.0, 0.08, lintel, 0.03);
    }
    // marches jusqu'au sol
    const step = off([p[0], 0, p[2]], nrm, 0.6), g = hAt(step[0], step[2]);
    for (let y = gy - 0.2, k = 0; y > g - 0.25 && k < 6; y -= 0.2, k++) buf.stone(...off([p[0], y + 0.1, p[2]], nrm, (arched ? 0.5 : 0.35) + k * 0.3), u, UP, nrm, 0.65 + k * 0.05, 0.11, 0.2 + k * 0.02, stoneCol(rng), 0.03);
    // lanterne
    const lp = off([p[0] + u[0] * 0.95, gy + 1.9, p[2] + u[2] * 0.95], nrm, arched ? 0.4 : 0.18);
    buf.box(lp[0], lp[1] + 0.2, lp[2], u, UP, nrm, 0.11, 0.025, 0.11, dark);
    glass.box(lp[0], lp[1], lp[2], u, UP, nrm, 0.08, 0.13, 0.08, new THREE.Color('#ffffff'));
    h.door = off([p[0], 0, p[2]], nrm, 1.2);
  }
  // ── pignons et toit
  const rh = Wd / 2 * 1.05, ovS = 0.42, ovG = 0.32, hu = L / 2 - 0.15, hwd = Wd / 2 - 0.15;
  const gableC = h.style === 'pierre' ? null : plaster;
  for (const su of [-1, 1]) {
    const a = P(su * hu, -hwd, ytop), b = P(su * hu, hwd, ytop), c = P(su * hu, 0, ytop + rh * (hwd / (Wd / 2)));
    const ctr = P(0, 0, ytop + rh * 0.3);
    if (gableC) { buf.tri(a, b, c, gableC.clone().multiplyScalar(0.95), ctr); }
    else {   // pignon de pierre en assises
      for (let y = ytop, k = 0; y < c[1] - 0.1; y += 0.28, k++) { const t = (y + 0.14 - ytop) / (c[1] - ytop), half = hwd * (1 - t); if (half < 0.15) break;
        for (let s = -half; s < half - 0.1; ) { const l = Math.min(half - s, 0.4 + rng() * 0.35); const p = P(su * (hu - 0.12), s + l / 2, 0); buf.box(p[0], y + 0.14, p[2], w, UP, u, l / 2 - 0.01, 0.13, 0.26, stoneCol(rng)); s += l; } }
    }
    if (h.style !== 'pierre' && nf > 0) { const p = P(su * (hu + 0.02), 0); windowAt(p[0], ytop + rh * 0.38, p[2], [u[0] * su, 0, u[2] * su], w, 0.6, false); }
  }
  const slopeLen = Math.hypot(Wd / 2 + ovS, rh + ovS * rh / (Wd / 2)), rows = Math.ceil(slopeLen / 0.27);
  const segN = Math.ceil((L + 2 * ovG) / 0.5);
  for (const sw of [-1, 1]) {
    const eave = [0, ytop - ovS * rh / (Wd / 2), sw * (Wd / 2 + ovS)], ridge = [0, ytop + rh, 0];
    const dl = Math.hypot(eave[1] - ridge[1], eave[2] - ridge[2]), dn = [(eave[2] - ridge[2]) / dl, (eave[1] - ridge[1]) / dl];   // vers le bas de pente (w, y)
    const down = [w[0] * dn[0], dn[1], w[2] * dn[0]];
    const n3 = [w[0] * -dn[1] * Math.sign(dn[0]), Math.abs(dn[0]), w[2] * -dn[1] * Math.sign(dn[0])];   // normale de la pente
    const nl = Math.hypot(...n3); n3[0] /= nl; n3[1] /= nl; n3[2] /= nl;
    // volige sous les tuiles (ferme le toit)
    const R0 = P(-(L / 2 + ovG), 0, ridge[1]), R1 = P(L / 2 + ovG, 0, ridge[1]), E0 = P(-(L / 2 + ovG), eave[2], eave[1]), E1 = P(L / 2 + ovG, eave[2], eave[1]);
    buf.quad(R0, R1, E1, E0, roofC.clone().multiplyScalar(0.55), P(0, 0, ytop));
    for (let r = 0; r < rows; r++) {
      const t = (r + 0.5) / rows, rowL = dl / rows;
      const cw = ridge[2] + (eave[2] - ridge[2]) * t, cy = ridge[1] + (eave[1] - ridge[1]) * t;
      const stag = (r % 2) * 0.5;
      for (let k = 0; k < segN + 1; k++) {
        const a0 = Math.max(0, (k - stag)) / segN, a1 = Math.min(1, (k + 1 - stag) / segN); if (a1 <= a0) continue;
        const su0 = -(L / 2 + ovG) + a0 * (L + 2 * ovG), su1 = -(L / 2 + ovG) + a1 * (L + 2 * ovG), p = P((su0 + su1) / 2, cw, cy);
        const c = roofC.clone().multiplyScalar(0.82 + rng() * 0.28 + t * 0.06);
        buf.box(p[0] + n3[0] * (0.05 + t * 0.02), p[1] + n3[1] * (0.05 + t * 0.02), p[2] + n3[2] * (0.05 + t * 0.02), u, n3, down, (su1 - su0) / 2 - 0.01, 0.035, rowL * 0.68, c);
      }
    }
  }
  for (let k = 0; k < Math.ceil((L + 2 * ovG) / 0.36); k++) {   // faîtières
    const su = -(L / 2 + ovG) + (k + 0.5) * 0.36, p = P(su, 0, ytop + rh + 0.07);
    buf.box(p[0], p[1], p[2], u, [w[0] * 0.7, 0.7, w[2] * 0.7], [-w[0] * 0.7, 0.7, -w[2] * 0.7], 0.17, 0.11, 0.11, roofC.clone().multiplyScalar(0.75 + rng() * 0.15));
  }
  {   // cheminée
    const su = (rng() < 0.5 ? -1 : 1) * (L / 2 - 0.9), sw = (rng() - 0.5) * 0.6, p = P(su, sw), base = ytop + rh * (1 - Math.abs(sw) / (Wd / 2)) - 0.4, top = ytop + rh + 0.9;
    stoneWall(buf, sampleLine([[p[0] - u[0] * 0.35, p[2] - u[2] * 0.35], [p[0] + u[0] * 0.35, p[2] + u[2] * 0.35]], 0.1), { thick: 0.7, bot: () => base, top: () => top, course: 0.22, len: [0.25, 0.4], seed: h.seed + 3, plain: true });
    buf.box(p[0], top + 0.06, p[2], u, UP, w, 0.45, 0.06, 0.45, stoneCol(rng).multiplyScalar(0.9));
    h.chimney = [p[0], top + 0.2, p[2]];
  }
  const g = new THREE.Group();
  const m = new THREE.Mesh(buf.geo(), stoneMat); m.castShadow = m.receiveShadow = true; g.add(m);
  if (!glass.empty) { const gm = new THREE.Mesh(glass.geo(), glassMat); g.add(gm); }
  g.userData.house = h;
  return g;
}
function pick2(rng, a) { return a[Math.floor(rng() * a.length)]; }
function rebuildHouse(h) {
  removeHouseMesh(h.id);
  const g = buildHouse(h); houseGroup.add(g); HMESH.set(h.id, g);
}
function removeHouseMesh(id) { const g = HMESH.get(id); if (g) { houseGroup.remove(g); g.traverse(o => o.geometry && o.geometry.dispose()); HMESH.delete(id); } }
function houseBBox(h) { const r = Math.hypot(h.L, h.Wd) / 2 + 1; return [h.x - r, h.z - r, h.x + r, h.z + r]; }
const houseAtPoint = (x, z) => STATE.houses.find(h => houseContains(h, x, z, 0.3));
function blockedByBuilding(x, z, pad = 0.4) {
  for (const h of STATE.houses) if (houseContains(h, x, z, pad)) return true;
  for (const w of STATE.walls) if (wallDist(w, x, z) < WALL_T[w.type].thick / 2 + pad) return true;
  for (const b of STATE.bridges) if (segDist(x, z, b.ax, b.az, b.bx, b.bz) < 1.6 + pad) return true;
  return false;
}
// fumée des cheminées : petites bouffées qui montent et s'étirent avec le vent
const SMOKE_N = 260;
const smokeMat = new THREE.MeshLambertMaterial({ color: 0xe8e6e0, transparent: true, opacity: 0.5, depthWrite: false });
const smokeMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.3, 1), smokeMat, SMOKE_N);
smokeMesh.frustumCulled = false; smokeMesh.count = 0; scene.add(smokeMesh);
const PUFFS = []; let puffAcc = 0;
const _so = new THREE.Object3D();
function updateSmoke(dt) {
  puffAcc += dt;
  if (puffAcc > 0.35) { puffAcc = 0; for (const h of STATE.houses) if (h.chimney && rnd() < 0.7 && PUFFS.length < SMOKE_N) PUFFS.push({ x: h.chimney[0], y: h.chimney[1], z: h.chimney[2], t: 0, life: 5 + rnd() * 3, s: 0.6 + rnd() * 0.5 }); }
  let n = 0;
  for (let i = PUFFS.length - 1; i >= 0; i--) {
    const p = PUFFS[i]; p.t += dt; if (p.t > p.life) { PUFFS.splice(i, 1); continue; }
    p.y += dt * (0.55 - p.t * 0.04); p.x += dt * 0.45; p.z += dt * 0.18;
    const k = p.t / p.life, s = p.s * (0.4 + k * 2.2) * Math.min(1, p.t * 3) * (1 - k * k);
    _so.position.set(p.x, p.y, p.z); _so.scale.setScalar(Math.max(0.01, s)); _so.rotation.set(p.t * 0.3, p.t * 0.2, 0); _so.updateMatrix();
    smokeMesh.setMatrixAt(n++, _so.matrix);
  }
  smokeMesh.count = n; smokeMesh.instanceMatrix.needsUpdate = true;
}

// ════════════════════════════════════════════════════════════════════
//  Ponts : quand un chemin traverse l'eau, un pont de pierre en dos d'âne relie les deux rives.
//  Corps plein percé d'arches au-dessus de l'eau, parapets avec couvertine.
// ════════════════════════════════════════════════════════════════════
const bridgeGroup = new THREE.Group(); scene.add(bridgeGroup);
const BMESH = new Map();
const BRIDGE_W = 2.6;
function buildBridge(b) {
  const buf = new Buf(), seed = b.id * 31 + 7, rng = mulberry32(seed);
  const sm = sampleLine([[b.ax, b.az], [b.bx, b.bz]], 0.25), L = sm.L;
  const ya = Math.max(hAt(b.ax, b.az), 0.35) + 0.2, yb = Math.max(hAt(b.bx, b.bz), 0.35) + 0.2, hump = Math.min(1.6, 0.5 + L * 0.07);
  const deck = s => lerp(ya, yb, s / L) + hump * Math.sin(Math.PI * clamp(s / L));
  const ground = s => { const p = lineAt(sm, s); let m = Infinity; for (const o of [-1, 0, 1]) m = Math.min(m, hAt(p.x - p.tz * o * BRIDGE_W / 2, p.z + p.tx * o * BRIDGE_W / 2)); return m - 0.3; };
  // arches au-dessus de l'eau
  let w0 = -1, w1 = -1; for (let s = 0; s <= L; s += 0.25) { const p = lineAt(sm, s); if (hAt(p.x, p.z) < -0.1) { if (w0 < 0) w0 = s; w1 = s; } }
  const ops = [];
  if (w0 >= 0) {
    const span = w1 - w0 + 1.2, n = Math.max(1, Math.ceil(span / 6.5)), pier = n > 1 ? 1.2 : 0, aw = (span - pier * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      const s0 = w0 - 0.6 + i * (aw + pier), s1 = s0 + aw, sc = (s0 + s1) / 2, r = aw / 2;
      const ys = Math.min(0.25, deck(sc) - r - 0.75);
      ops.push({ s0, s1, ys });
    }
  }
  stoneWall(buf, sm, { thick: BRIDGE_W, bot: ground, top: deck, course: 0.3, len: [0.45, 0.8], openings: ops, moss: 0.6, seed });
  for (const sd of [-1, 1]) {   // parapets
    const off = sd * (BRIDGE_W / 2 - 0.17), pts = [[b.ax - sm[0].tz * off, b.az + sm[0].tx * off], [b.bx - sm[0].tz * off, b.bz + sm[0].tx * off]];
    const sp = sampleLine(pts, 0.25);
    stoneWall(buf, sp, { thick: 0.34, bot: s => deck(s) - 0.05, top: s => deck(s) + 0.6, course: 0.2, len: [0.3, 0.55], seed: seed + sd * 5 + 10 });
    for (let s = 0; s < sp.L; ) { const l = 0.4 + rng() * 0.3, sb = Math.min(sp.L, s + l), sc = (s + sb) / 2, p = lineAt(sp, sc);
      if (sb - s > 0.1) buf.stone(p.x, deck(sc) + 0.66, p.z, [p.tx, 0, p.tz], UP, [-p.tz, 0, p.tx], (sb - s) / 2 - 0.01, 0.07, 0.22, stoneCol(rng).multiplyScalar(1.06), 0.03); s = sb; }
  }
  // pavage du tablier
  for (let s = 0.2; s < L - 0.2; s += 0.42) for (let k = -2; k <= 2; k++) {
    const p = lineAt(sm, s + (k & 1) * 0.2), o = k * 0.42 + (rng() - 0.5) * 0.06;
    buf.stone(p.x - p.tz * o, deck(s) + 0.02, p.z + p.tx * o, [p.tx, 0, p.tz], UP, [-p.tz, 0, p.tx], 0.19, 0.05, 0.19, stoneCol(rng).multiplyScalar(0.95), 0.03);
  }
  const m = new THREE.Mesh(buf.geo(), stoneMat); m.castShadow = m.receiveShadow = true; return m;
}
function rebuildBridge(b) { removeBridgeMesh(b.id); const m = buildBridge(b); bridgeGroup.add(m); BMESH.set(b.id, m); }
function removeBridgeMesh(id) { const m = BMESH.get(id); if (m) { bridgeGroup.remove(m); m.geometry.dispose(); BMESH.delete(id); } }
// un trait de chemin : cherche les traversées d'eau et pose des ponts
function bridgesForStroke(pts) {
  if (pts.length < 2) return [];
  const sm = sampleLine(pts, 0.25), out = [];
  let lastLand = null, inWater = false;
  for (let s = 0; s <= sm.L; s += 0.25) {
    const p = lineAt(sm, s), wet = hAt(p.x, p.z) < -0.05;
    if (!wet) { if (inWater && lastLand) { const a = lastLand, d = Math.hypot(p.x - a.x, p.z - a.z);
        if (d > 1.2 && d < 34 && !STATE.bridges.some(b => segDist(a.x, a.z, b.ax, b.az, b.bx, b.bz) < 2 && segDist(p.x, p.z, b.ax, b.az, b.bx, b.bz) < 2)) {
          // prolonge un peu sur la terre ferme de chaque côté
          const ux = (p.x - a.x) / d, uz = (p.z - a.z) / d;
          out.push({ id: STATE.nextId++, ax: a.x - ux * 0.8, az: a.z - uz * 0.8, bx: p.x + ux * 0.8, bz: p.z + uz * 0.8 });
        } }
      inWater = false; lastLand = { x: p.x, z: p.z };
    } else inWater = true;
  }
  return out;
}

// ════════════════════════════════════════════════════════════════════
//  Végétation : modèles de Lisière (chênes, bouleaux, peupliers, saules, sapins, pins, buissons, fleurs, rochers).
//  Les arbres, buissons, rochers et massifs de fleurs se plantent au pinceau ; l'herbe, les fleurs sauvages,
//  les roseaux et les nénuphars poussent tout seuls là où il fait bon (ni chemin, ni pente, ni bâtiment).
// ════════════════════════════════════════════════════════════════════
let PROTO = null;
const BLOOM = ['#7a3a5a', '#d68aa8', '#f6d0de'];
function buildProtos() {
  rnd = mulberry32(4242);
  const mk = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const RSH = ['boulder', 'slab', 'round', 'boulder'];
  PROTO = {
    oak: mk(4, () => makeOak(false)), birch: mk(3, makeBirch), poplar: mk(2, makePoplar), willow: mk(2, makeWillow),
    bloom: mk(3, () => makeOak(false, BLOOM)), red: mk(2, () => makeOak(true)),
    fir: mk(3, () => makeFir(false)), pine: mk(3, makePine),
    bush: mk(3, () => makeBush()), heather: mk(2, () => makeBush(PAL.heather, 0.42, 0.55)), gorse: mk(2, () => makeBush(PAL.gorse, 0.45, 0.75)), lavender: mk(2, () => makeBush(PAL.lavender, 0.32, 0.5)),
    rock: mk(8, i => { const r = makeRock(RSH[i % 4], i < 6); return { trunk: r.geo, leaves: null, trunkMat: M.stone, r: r.foot * 0.8, rock: true }; }),
    grass: makeGrass(), flowers: [0, 1, 2, 3, 4].map(k => makeFlowerTuft(k)), reeds: makeReeds(), lily: makeLily(), fern: makeFern(),
  };
  rnd = mulberry32(Date.now() & 0xffff);
}
const SOFT = new Set(['bush', 'heather', 'gorse', 'lavender']);
function protoMats(kind, pr) {
  const soft = SOFT.has(kind);
  return { trunk: pr.trunkMat || (pr.birch ? M.birch : M.bark),
    leaves: pr.leafMat || (pr.willow ? M.willow : pr.needles ? M.needles : soft ? M.bush : M.leaves),
    depth: pr.leafDepth || (pr.willow ? DM.willow : pr.needles ? DM.needles : soft ? DM.bush : DM.leaves) };
}
// pinceaux de nature : quels modèles, quel espacement, quelle taille
const NATURE = {
  feuillus: { kinds: [['oak', 4], ['birch', 2], ['bloom', 1.2], ['poplar', 0.8], ['red', 0.5]], gap: 3.4, s: [1.1, 1.6], rate: 7 },
  coniferes: { kinds: [['fir', 3], ['pine', 2]], gap: 2.6, s: [1.0, 1.55], rate: 8 },
  buissons: { kinds: [['bush', 3], ['heather', 1], ['gorse', 1], ['lavender', 1]], gap: 1.3, s: [0.6, 1.05], rate: 14 },
  fleurs: { kinds: [['flower', 1]], gap: 0.32, s: [0.8, 1.3], rate: 120 },
  rochers: { kinds: [['rock', 1]], gap: 1.6, s: [0.35, 1.1], rate: 6 },
};
const SPACING = { oak: 3.2, birch: 2.4, bloom: 3, poplar: 2.2, red: 3, willow: 3.6, fir: 2.4, pine: 2.6, bush: 1.2, heather: 0.9, gorse: 1, lavender: 0.8, rock: 1.4, flower: 0.3 };
function weighted(list) { let t = 0; for (const [, w] of list) t += w; let r = rnd() * t; for (const [k, w] of list) { r -= w; if (r <= 0) return k; } return list[0][0]; }
function plantOk(x, z, kind, s) {
  if (!inPlay(x, z)) return false;
  const h = hAt(x, z);
  if (kind === 'rock' ? h < -1.2 : h < 0.12) return false;
  if (normalAt(x, z).y < (kind === 'rock' ? 0.3 : 0.78)) return false;
  if (kind !== 'rock' && pathAt(x, z) > 0.3) return false;
  if (blockedByBuilding(x, z, kind === 'flower' ? 0.1 : 0.6)) return false;
  const gap = SPACING[kind] * s, near = PGRID.near(x, z, Math.max(gap, 3.6));
  for (const p of near) { const d = Math.hypot(p.x - x, p.z - z), g2 = Math.max(gap, SPACING[p.k] * p.s) * (p.k === 'flower' || kind === 'flower' ? (p.k === kind ? 1 : 0.4) : 0.8); if (d < g2) return false; }
  return true;
}
// grille d'accès rapide aux plantes
const PGRID = {
  cell: 4, m: new Map(),
  key(x, z) { return Math.floor(x / this.cell) * 4096 + Math.floor(z / this.cell); },
  rebuild() { this.m.clear(); for (const p of STATE.plants) this.add(p); },
  add(p) { const k = this.key(p.x, p.z); let a = this.m.get(k); if (!a) this.m.set(k, a = []); a.push(p); },
  near(x, z, r) { const out = []; const c = this.cell, i0 = Math.floor((x - r) / c), i1 = Math.floor((x + r) / c), j0 = Math.floor((z - r) / c), j1 = Math.floor((z + r) / c);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const a = this.m.get(i * 4096 + j); if (a) out.push(...a); } return out; },
};
function brushNature(mode, x, z, r, dt) {
  const N = NATURE[mode]; let n = 0, tries = N.rate * dt * Math.max(1, r * r / 9) + (rnd() < (N.rate * dt) % 1 ? 1 : 0);
  for (let t = 0; t < tries * 3 && n < tries; t++) {
    const a = rnd() * TAU, d = Math.sqrt(rnd()) * r, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    let k = weighted(N.kinds), s = R(...N.s);
    if (mode === 'feuillus' && hAt(px, pz) < 0.9 && W.shore[0] !== undefined && sampleGrid(W.shore, px, pz, 60) < 3 && rnd() < 0.6) k = 'willow';
    if (!plantOk(px, pz, k, s)) continue;
    const p = { k, v: k === 'flower' ? Math.floor(noise(px * 0.15, pz * 0.15) * 2.5 + 2.5) % 5 : Math.floor(rnd() * PROTO[k].length), x: px, z: pz, s, ry: rnd() * TAU };
    STATE.plants.push(p); PGRID.add(p); n++;
  }
  if (n) vegDirty = true;
  return n;
}
function erasePlants(x, z, r) {
  const before = STATE.plants.length;
  STATE.plants = STATE.plants.filter(p => Math.hypot(p.x - x, p.z - z) > r);
  if (STATE.plants.length !== before) { PGRID.rebuild(); vegDirty = true; return true; }
  return false;
}
function clearPlantsWhere(test) {
  const before = STATE.plants.length; STATE.plants = STATE.plants.filter(p => !test(p));
  if (before !== STATE.plants.length) { PGRID.rebuild(); vegDirty = true; }
}
// ── instanciation
const vegGroup = new THREE.Group(); scene.add(vegGroup);
let vegDirty = true, grassDirty = true;
const _vo = new THREE.Object3D(), _vc = new THREE.Color();
function instanced(geo, mat, list, setup, { shadow = true, depth = null, group = vegGroup } = {}) {
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((p, i) => { setup(p, _vo, i, im); _vo.updateMatrix(); im.setMatrixAt(i, _vo.matrix); });
  im.castShadow = shadow; im.receiveShadow = true; if (depth) im.customDepthMaterial = depth;
  im.computeBoundingSphere(); group.add(im); return im;
}
function rebuildVegetation() {
  vegGroup.children.forEach(c => c.dispose()); vegGroup.clear();
  const groups = new Map();
  for (const p of STATE.plants) { const key = p.k + ':' + p.v; let a = groups.get(key); if (!a) groups.set(key, a = []); a.push(p); }
  const seat = (p, o) => { o.position.set(p.x, hAt(p.x, p.z), p.z); o.rotation.set(0, p.ry, 0); o.scale.setScalar(p.s); };
  for (const [key, list] of groups) {
    const [k, v] = key.split(':'); const vi = +v;
    if (k === 'flower') {
      instanced(PROTO.flowers[vi], M.flora, list, (p, o, i, im) => { seat(p, o); o.position.y -= 0.03; im.setColorAt(i, _vc.setScalar(0.9 + hash2(p.x, p.z) * 0.2)); }, { shadow: false });
      continue;
    }
    const pr = PROTO[k][vi], mats = protoMats(k, pr);
    if (pr.rock) {
      instanced(pr.trunk, M.stone, list, (p, o) => { seat(p, o); o.position.y -= 0.18 * p.s; o.rotation.set(0, p.ry, 0); });
      continue;
    }
    if (pr.trunk) instanced(pr.trunk, mats.trunk, list, seat);
    if (pr.leaves) instanced(pr.leaves, mats.leaves, list, seat, { depth: mats.depth });
  }
  vegDirty = false; renderer.shadowMap.needsUpdate = true;
}
// ── herbe, fleurs sauvages, roseaux, nénuphars (automatiques)
const autoGroup = new THREE.Group(); scene.add(autoGroup);
function grassColor(x, z, out) {
  const n1 = noise(x * 0.07, z * 0.07) * 0.5 + 0.5, n2 = noise(x * 0.45 + 3, z * 0.45) * 0.5 + 0.5;
  out.setRGB(0.20, 0.36, 0.07).lerp(_c2.setRGB(0.42, 0.56, 0.13), smooth(0.25, 0.75, n1 * 0.7 + n2 * 0.3));
  out.multiplyScalar(1.02 + hash2(x, z, 3) * 0.28);
  return out;
}
const _c2 = new THREE.Color();
function rebuildGrass() {
  autoGroup.children.forEach(c => c.dispose()); autoGroup.clear();
  const grass = [], flow = [[], [], [], [], []], reeds = [], lilies = [];
  const half = W.mode === 'parcelle' ? W.S / 2 : W.ext / 2, step = W.S > 100 ? 0.62 : 0.5;
  for (let z = -half; z < half; z += step) for (let x = -half; x < half; x += step) {
    const jx = x + (hash2(x, z) - 0.5) * step, jz = z + (hash2(z, x, 1) - 0.5) * step;
    if (!inPlay(jx, jz)) continue;
    const h = hAt(jx, jz);
    if (h < -0.25) {
      if (h > -1.6 && h < -0.35 && !isSea(jx, jz) && noise(jx * 0.25 + 9, jz * 0.25) > 0.18 && hash2(jx, jz, 5) < 0.18) lilies.push({ x: jx, z: jz, y: 0.02, s: 0.8 + hash2(jx, jz, 6) * 0.9 });
      continue;
    }
    const n = normalAt(jx, jz, 0.4); if (n.y < 0.74) continue;
    if (pathAt(jx, jz) > 0.22 || sampleGrid(W.D, jx, jz, 0) > 0.35) continue;
    if (blockedByBuilding(jx, jz, 0.05)) continue;
    const shore = sampleGrid(W.shore, jx, jz, 60);
    if (h < 0.35 && shore < 2.6 && noise(jx * 0.3, jz * 0.3) > -0.1 && hash2(jx, jz, 7) < 0.55) { reeds.push({ x: jx, z: jz, y: h, s: 0.9 + hash2(jx, jz, 8) * 0.8 }); continue; }
    if (h < 0.2 && shore < 1.2) continue;   // sable du rivage
    const dens = 0.55 + 0.45 * smooth(-0.3, 0.4, noise(jx * 0.11 + 2, jz * 0.11));
    if (hash2(jx, jz, 2) > dens) continue;
    const s = (0.6 + hash2(jx, jz, 4) * 0.7) * (1 + 0.5 * smooth(3, 0.5, shore));
    grass.push({ x: jx, z: jz, y: h, s, ry: hash2(jx, jz, 9) * TAU });
    const fz = noise(jx * 0.09 + 7, jz * 0.09 - 3);
    if (fz > 0.12 && hash2(jx, jz, 11) < 0.05 + fz * 0.15) { const k = Math.floor((noise(jx * 0.05, jz * 0.05) * 0.5 + 0.5) * 5) % 5; flow[k].push({ x: jx, z: jz, y: h, s: 0.7 + hash2(jx, jz, 12) * 0.5, ry: hash2(jx, jz, 13) * TAU }); }
  }
  const seat = (p, o) => { o.position.set(p.x, p.y - 0.02, p.z); o.rotation.set(0, p.ry || 0, 0); o.scale.setScalar(p.s); };
  if (grass.length) instanced(PROTO.grass, M.grass, grass, (p, o, i, im) => { seat(p, o); im.setColorAt(i, grassColor(p.x, p.z, _vc)); }, { shadow: false, group: autoGroup });
  flow.forEach((l, k) => { if (l.length) instanced(PROTO.flowers[k], M.flora, l, (p, o, i, im) => { seat(p, o); im.setColorAt(i, _vc.setScalar(1)); }, { shadow: false, group: autoGroup }); });
  if (reeds.length) instanced(PROTO.reeds, M.flora, reeds, (p, o, i, im) => { seat(p, o); im.setColorAt(i, _vc.setScalar(0.9 + hash2(p.x, p.z) * 0.2)); }, { shadow: false, group: autoGroup });
  if (lilies.length) instanced(PROTO.lily, M.flora, lilies, (p, o, i, im) => { o.position.set(p.x, 0.03, p.z); o.rotation.set(0, hash2(p.x, p.z) * TAU, 0); o.scale.setScalar(p.s); im.setColorAt(i, _vc.setScalar(1)); }, { shadow: false, group: autoGroup });
  grassDirty = false;
}

// ════════════════════════════════════════════════════════════════════
//  Faune : les modèles de Lisière, un comportement simple (flâner, brouter, nager, voleter).
//  Les animaux arrivent d'eux-mêmes selon ce qu'on a construit : prés → moutons, lapins ; bois → cerfs, renard ;
//  eau → canards, cygnes, héron ; fleurs → papillons.
// ════════════════════════════════════════════════════════════════════
const faunaGroup = new THREE.Group(); scene.add(faunaGroup);
const ANIMALS = [];
const SPEC = {
  sheep: { hab: 'land', walk: 0.55, group: [3, 6], graze: 0.7 },
  rabbit: { hab: 'land', walk: 0.9, group: [1, 2], hop: 1, graze: 0.5 },
  deer: { hab: 'land', walk: 0.9, group: [2, 3], graze: 0.6, near: 'trees' },
  fox: { hab: 'land', walk: 1.2, group: [1, 1], graze: 0.2, near: 'trees' },
  pony: { hab: 'land', walk: 0.8, group: [2, 3], graze: 0.7 },
  duck: { hab: 'water', walk: 0.35, group: [2, 4] },
  swan: { hab: 'water', walk: 0.28, group: [2, 2] },
  heron: { hab: 'shore', walk: 0.25, group: [1, 1] },
  butterfly: { hab: 'air', walk: 0.9, group: [1, 1] },
};
function landOk(x, z) { return inPlay(x, z) && hAt(x, z) > 0.2 && normalAt(x, z).y > 0.8 && !blockedByBuilding(x, z, 0.5); }
function waterOk(x, z) { return inPlay(x, z) && hAt(x, z) < -0.45 && !isSea(x, z) && !STATE.bridges.some(b => segDist(x, z, b.ax, b.az, b.bx, b.bz) < 2); }
function shoreOk(x, z) { const h = hAt(x, z); return inPlay(x, z) && h < -0.05 && h > -0.45; }
const habOk = { land: landOk, water: waterOk, shore: shoreOk, air: (x, z) => inPlay(x, z) && hAt(x, z) > 0.1 };
function randomSpot(test, near, r = 12, tries = 60) {
  for (let i = 0; i < tries; i++) {
    let x, z;
    if (near) { const a = rnd() * TAU, d = Math.sqrt(rnd()) * r; x = near.x + Math.cos(a) * d; z = near.z + Math.sin(a) * d; }
    else { const h = W.mode === 'parcelle' ? W.S / 2 : W.ext / 2; x = R(-h, h); z = R(-h, h); }
    if (test(x, z)) return { x, z };
  }
  return null;
}
function spawn(kind, at) {
  const sp = SPEC[kind], m = FAUNA[kind].make(rnd() < 0.3 ? 0 : 1 + (rnd() * 3 | 0));
  m.g.traverse(o => { if (o.isMesh) { o.castShadow = kind !== 'butterfly'; o.receiveShadow = true; } });
  faunaGroup.add(m.g);
  const a = { kind, sp, m, x: at.x, z: at.z, y: 0, ang: rnd() * TAU, tx: at.x, tz: at.z, mode: 'idle', t: rnd() * 3, ph: rnd() * TAU, grz: 0, mv: 0 };
  if (kind === 'butterfly') a.alt = 0.8;
  ANIMALS.push(a); return a;
}
function despawn(a) { faunaGroup.remove(a.m.g); ANIMALS.splice(ANIMALS.indexOf(a), 1); }
// recensement : combien de chaque espèce le lieu peut accueillir
let censusT = 0;
function census() {
  let land = 0, water = 0, shore = 0; const half = W.mode === 'parcelle' ? W.S / 2 : W.ext / 2;
  for (let z = -half; z < half; z += 2) for (let x = -half; x < half; x += 2) { if (!inPlay(x, z)) continue; const h = hAt(x, z); if (h > 0.2) land += 4; else if (isSea(x, z)) continue; else if (h < -0.45) water += 4; else if (h < -0.05) shore += 4; }
  const trees = STATE.plants.filter(p => !SOFT.has(p.k) && p.k !== 'flower' && p.k !== 'rock').length, flowers = STATE.plants.filter(p => p.k === 'flower').length;
  const want = {
    sheep: land > 600 ? Math.min(7, Math.round(land / 900) + 2) : 0, rabbit: land > 200 ? Math.min(5, Math.round(land / 1200) + 1) : 0, pony: land > 2500 ? 2 : 0,
    deer: trees >= 8 ? Math.min(3, 1 + Math.floor(trees / 14)) : 0, fox: trees >= 5 ? 1 : 0,
    duck: water > 40 ? Math.min(6, 2 + Math.floor(water / 300)) : 0, swan: water > 220 ? 2 : 0, heron: shore > 30 ? 1 : 0,
    butterfly: Math.min(14, 3 + Math.floor(flowers / 25)),
  };
  for (const k in want) {
    const have = ANIMALS.filter(a => a.kind === k);
    if (have.length > want[k]) have.slice(want[k]).forEach(despawn);
    let need = want[k] - have.length;
    while (need > 0) {
      const sp = SPEC[k], test = habOk[sp.hab];
      let center = null;
      if (sp.near === 'trees') { const t = STATE.plants.filter(p => !SOFT.has(p.k) && p.k !== 'flower' && p.k !== 'rock'); if (t.length) { const p = t[rnd() * t.length | 0]; center = randomSpot(test, p, 8); } }
      else if (k === 'butterfly') { const f = STATE.plants.filter(p => p.k === 'flower'); center = f.length && rnd() < 0.8 ? randomSpot(test, f[rnd() * f.length | 0], 3) : randomSpot(test); }
      else center = randomSpot(test);
      if (!center) break;
      const n = Math.min(need, RI(...sp.group));
      for (let i = 0; i < n; i++) { const p = randomSpot(test, center, 3, 20) || center; spawn(k, p); need--; }
    }
  }
}
const _fwd = new THREE.Vector3();
function updateFauna(dt, t) {
  censusT -= dt; if (censusT < 0) { censusT = 8; census(); }
  for (const a of [...ANIMALS]) {
    const sp = a.sp, test = habOk[sp.hab], m = a.m;
    if (!test(a.x, a.z) && sp.hab !== 'air') {   // le monde a changé sous ses pattes
      const p = randomSpot(test, a, 6, 30); if (p) { a.x = p.x; a.z = p.z; a.tx = p.x; a.tz = p.z; } else { despawn(a); continue; }
    }
    a.t -= dt;
    if (a.mode === 'idle' && a.t <= 0) {
      const p = randomSpot(test, a, sp.hab === 'air' ? 5 : 9, 12);
      if (p && segClear(a, p, test)) { a.tx = p.x; a.tz = p.z; a.mode = 'walk'; } else a.t = 1;
    }
    let moving = 0;
    if (a.mode === 'walk') {
      const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz);
      if (d < 0.2) { a.mode = 'idle'; a.t = sp.hab === 'air' ? R(0.3, 2) : R(2, 9); a.grz = rnd() < (sp.graze || 0) ? 1 : 0; }
      else {
        const want = Math.atan2(-dx, -dz); a.ang += angDiff(want, a.ang) * Math.min(1, dt * 3);
        const fwd = Math.cos(angDiff(want, a.ang)); moving = Math.max(0, fwd);
        const v = sp.walk * (0.3 + 0.7 * moving) * dt, nx = a.x - Math.sin(a.ang) * v, nz = a.z - Math.cos(a.ang) * v;
        if (test(nx, nz) || sp.hab === 'air') { a.x = nx; a.z = nz; } else { a.mode = 'idle'; a.t = 0.5; }
      }
    }
    a.mv += (moving - a.mv) * Math.min(1, dt * 6); a.ph += dt * (sp.hop ? 9 : 7) * (0.4 + a.mv) * (sp.walk < 0.6 ? 0.8 : 1.2);
    const g = m.g, ground = hAt(a.x, a.z);
    if (sp.hab === 'water') { a.y = 0.0 + Math.sin(t * 1.6 + a.ph) * 0.015; }
    else if (sp.hab === 'shore') a.y = ground;
    else if (sp.hab === 'air') { a.alt += (0.6 + Math.sin(t * 0.7 + a.ph) * 0.5 - a.alt) * dt; a.y = Math.max(ground, 0) + a.alt + Math.sin(t * 5 + a.ph) * 0.08; }
    else a.y = ground;
    g.position.set(a.x, a.y, a.z); g.rotation.y = a.ang;
    // pattes, tête, ailes
    if (a.kind === 'butterfly') { const f = Math.sin(t * 22 + a.ph) * 0.95; m.wings[0].rotation.z = f; m.wings[1].rotation.z = -f; continue; }
    if (sp.hop) { m.body.position.y = 0.11 + Math.max(0, Math.sin(a.ph)) * 0.16 * a.mv; if (m.legs) m.legs.forEach(l => l.rotation.x = -Math.max(0, Math.sin(a.ph)) * 0.8 * a.mv); }
    else if (m.knees) {
      const off = [0, Math.PI, Math.PI, 0];
      m.legs.forEach((l, i) => { const s = Math.sin(a.ph + off[i]); l.rotation.x = s * 0.45 * a.mv; m.knees[i].rotation.x = Math.max(0, -s) * 0.7 * a.mv; });
      m.body.position.y = m.o.leg + m.o.R * 0.55 + Math.abs(Math.sin(a.ph)) * 0.02 * a.mv;
      if (m.tail) m.tail.rotation.z = Math.sin(t * 3 + a.ph) * 0.15;
    }
    if (m.neck && m.o) {
      a.grzK = (a.grzK || 0) + ((a.mode === 'idle' && a.grz ? 1 : 0) - (a.grzK || 0)) * Math.min(1, dt * 2);
      m.neck.rotation.x = m.o.neckA + a.grzK * 1.25 + Math.sin(t * 0.8 + a.ph) * 0.04;
      m.head.rotation.x = -m.o.neckA - a.grzK * 0.2 + (a.grzK > 0.5 ? Math.sin(t * 6 + a.ph) * 0.06 : 0);
    } else if (m.head) m.head.rotation.x = Math.sin(t * 1.3 + a.ph) * 0.12 * (a.mode === 'idle' ? 1 : 0.3);
  }
}
function segClear(a, p, test) { const n = Math.ceil(Math.hypot(p.x - a.x, p.z - a.z) / 0.8); for (let i = 1; i <= n; i++) if (!test(lerp(a.x, p.x, i / n), lerp(a.z, p.z, i / n))) return false; return true; }
function clearFauna() { while (ANIMALS.length) despawn(ANIMALS[0]); censusT = 1.5; }

// ════════════════════════════════════════════════════════════════════
//  Rendu en passes (d'Escale) : scène → cible (couleur + profondeur) ; recopie, puis l'eau qui lit la 1re cible ;
//  étalonnage (ACES, teintes, contours, vignette) ; flou de maquette (tilt-shift) ; agrandissement.
// ════════════════════════════════════════════════════════════════════
const postScene = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; postScene.add(quad);
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const POST = { tilt: 1, outline: 0.4, quality: 1, sat: 1.1 };
const copyMat = new THREE.ShaderMaterial({
  uniforms: { tCol: { value: null }, tDepth: { value: null } }, vertexShader: VS, depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth,
  fragmentShader: `uniform sampler2D tCol, tDepth; varying vec2 vUv;
    void main(){ gl_FragColor = vec4(texture2D(tCol, vUv).rgb, 0.); gl_FragDepth = texture2D(tDepth, vUv).r; }`,
});
const gradeMat = new THREE.ShaderMaterial({
  uniforms: { tCol: { value: null }, tDepth: { value: null }, res: { value: new THREE.Vector2() }, near: { value: 0.5 }, far: { value: 2600 },
    exposure: { value: 1 }, sat: { value: 1.1 }, outline: { value: 0.4 }, tint: { value: new THREE.Color() } },
  vertexShader: VS, depthTest: false, depthWrite: false,
  fragmentShader: /* glsl */`
    uniform sampler2D tCol, tDepth; uniform vec2 res; uniform float near, far, exposure, sat, outline; uniform vec3 tint;
    varying vec2 vUv;
    float lin(float d){ float z = d * 2. - 1.; return 2. * near * far / (far + near - z * (far - near)); }
    vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0., 1.); }
    vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - 0.055, step(0.0031308, c)); }
    const float B[16] = float[](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
    void main(){
      vec2 px = 1. / res;
      vec4 C0 = texture2D(tCol, vUv); vec3 c = C0.rgb; float isWater = C0.a;
      if (outline > 0.) {
        float d = lin(texture2D(tDepth, vUv).r), e = 0.;
        e = max(e, lin(texture2D(tDepth, vUv + vec2(px.x, 0.)).r) - d);
        e = max(e, lin(texture2D(tDepth, vUv - vec2(px.x, 0.)).r) - d);
        e = max(e, lin(texture2D(tDepth, vUv + vec2(0., px.y)).r) - d);
        e = max(e, lin(texture2D(tDepth, vUv - vec2(0., px.y)).r) - d);
        float edge = smoothstep(0.03, 0.09, e / d) * (1. - isWater) * smoothstep(400., 80., d);
        c *= 1. - outline * edge * 0.5;
      }
      c = aces(c * exposure);
      c = toSRGB(c);
      float l = dot(c, vec3(.299, .587, .114));
      c = mix(c, c * tint, smoothstep(0.35, 1., l) * 0.14);
      c += vec3(-0.012, 0.0, 0.028) * (1. - l) * (1. - l);
      l = dot(c, vec3(.299, .587, .114)); c = mix(vec3(l), c, sat);
      vec2 q = vUv - 0.5; c *= 1. - dot(q, q) * 0.5;
      ivec2 ip = ivec2(mod(gl_FragCoord.xy, 4.)); float bay = (B[ip.x + ip.y * 4] + 0.5) / 16. - 0.5;
      c += bay / 128.;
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
      if (r < 0.15) { gl_FragColor = texture2D(t, vUv); return; }
      vec3 s = vec3(0.); float w = 0.;
      for (int i = -6; i <= 6; i++) { float f = float(i) / 6., g = exp(-f * f * 2.); s += texture2D(t, vUv + dir * f * r / res).rgb * g; w += g; }
      gl_FragColor = vec4(s / w, 1.);
    }`,
});
const finalMat = new THREE.ShaderMaterial({
  uniforms: { t: { value: null } }, vertexShader: VS, depthTest: false, depthWrite: false,
  fragmentShader: `uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(t, vUv).rgb, 1.); }`,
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
  };
  T.scene.depthTexture.type = THREE.FloatType;
  RTS.set(k, T); return T;
}
let frameN = 0;
const _pv = new THREE.Matrix4(), _ipv = new THREE.Matrix4(), _fp = new THREE.Vector3();
function renderFrame() {
  frameN++;
  const Wd = innerWidth, Ht = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2) * POST.quality;
  const lw = Math.max(64, Math.round(Wd * dpr)), lh = Math.max(64, Math.round(Ht * dpr)), T = targets(lw, lh);
  if (canvas.width !== lw || canvas.height !== lh) renderer.setSize(lw, lh, false);
  camera.aspect = Wd / Ht; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  if (frameN % 3 === 0) renderer.shadowMap.needsUpdate = true;   // animaux, vent
  renderer.setRenderTarget(T.scene); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, camera);
  renderer.setRenderTarget(T.water);
  copyMat.uniforms.tCol.value = T.scene.texture; copyMat.uniforms.tDepth.value = T.scene.depthTexture;
  quad.material = copyMat; renderer.render(postScene, postCam);
  _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); _ipv.copy(_pv).invert();
  const Wu = waterU; Wu.tScene.value = T.scene.texture; Wu.tDepth.value = T.scene.depthTexture; Wu.uRes.value.set(lw, lh);
  Wu.uNear.value = camera.near; Wu.uFar.value = camera.far; Wu.uVP.value.copy(_pv); Wu.uInvVP.value.copy(_ipv);
  renderer.render(waterScene, camera);
  const Gu = gradeMat.uniforms;
  Gu.tCol.value = T.water.texture; Gu.tDepth.value = T.scene.depthTexture; Gu.res.value.set(lw, lh);
  Gu.near.value = camera.near; Gu.far.value = camera.far; Gu.outline.value = POST.outline; Gu.sat.value = POST.sat; Gu.exposure.value = LIGHT.exp; Gu.tint.value.copy(LIGHT.tint);
  quad.material = gradeMat; renderer.setRenderTarget(T.a); renderer.render(postScene, postCam);
  let src = T.a, dst = T.b; const swap = () => { const x = src; src = dst; dst = x; };
  if (POST.tilt > 0.02) {
    _fp.copy(CAM.target).project(camera);
    const B = blurMat.uniforms; B.tDepth.value = T.scene.depthTexture; B.res.value.set(lw, lh); B.maxR.value = 5 * POST.tilt * dpr; B.band.value = 0.16; B.focus.value = clamp(_fp.y * 0.5 + 0.5, 0.25, 0.75);
    quad.material = blurMat;
    B.t.value = src.texture; B.dir.value.set(1, 0); renderer.setRenderTarget(dst); renderer.render(postScene, postCam); swap();
    B.t.value = src.texture; B.dir.value.set(0, 1); renderer.setRenderTarget(dst); renderer.render(postScene, postCam); swap();
  }
  finalMat.uniforms.t.value = src.texture;
  quad.material = finalMat; renderer.setRenderTarget(null); renderer.render(postScene, postCam);
}

// ════════════════════════════════════════════════════════════════════
//  Caméra (orbite autour d'un point au sol), outils, annuler / rétablir.
// ════════════════════════════════════════════════════════════════════
const CAM = { target: new THREE.Vector3(), yaw: 0.75, pitch: 0.62, dist: 70, yawT: 0.75, pitchT: 0.62, distT: 70, tx: 0, tz: 0 };
function placeCamera(dt) {
  const k = Math.min(1, dt * 7);
  CAM.yaw += (CAM.yawT - CAM.yaw) * k; CAM.pitch += (CAM.pitchT - CAM.pitch) * k; CAM.dist += (CAM.distT - CAM.dist) * k;
  const lim = W.mode === 'parcelle' ? W.S / 2 + 6 : W.ext / 2;
  CAM.tx = clamp(CAM.tx, -lim, lim); CAM.tz = clamp(CAM.tz, -lim, lim);
  CAM.target.x += (CAM.tx - CAM.target.x) * k; CAM.target.z += (CAM.tz - CAM.target.z) * k;
  const gy = Math.max(0, hAt(CAM.target.x, CAM.target.z));
  CAM.target.y += (gy - CAM.target.y) * Math.min(1, dt * 3);
  const cp = Math.cos(CAM.pitch);
  camera.position.set(CAM.target.x + Math.sin(CAM.yaw) * cp * CAM.dist, CAM.target.y + Math.sin(CAM.pitch) * CAM.dist, CAM.target.z + Math.cos(CAM.yaw) * cp * CAM.dist);
  const floor = Math.max(hAt(camera.position.x, camera.position.z), 0) + 1.5;
  if (camera.position.y < floor) camera.position.y = floor;
  camera.lookAt(CAM.target);
}
// ── outils
const TOOL = { cur: 'terrain', terrain: 'up', mur: 'rempart', maison: 'enduit', floors: 1, nature: 'feuillus', size: { terrain: 5, chemin: 1.1, nature: 4, gomme: 2.5 }, houseW: 4.6 };
const SUBS = {
  terrain: [['up', 'Monter'], ['down', 'Creuser'], ['flat', 'Aplanir'], ['smooth', 'Adoucir']],
  mur: [['rempart', 'Rempart'], ['muret', 'Muret'], ['cloture', 'Clôture']],
  maison: [['enduit', 'Enduit'], ['colombage', 'Colombages'], ['pierre', 'Pierre']],
  nature: [['feuillus', 'Feuillus'], ['coniferes', 'Conifères'], ['buissons', 'Buissons'], ['fleurs', 'Fleurs'], ['rochers', 'Rochers']],
};
const HINTS = {
  terrain: { up: '<b>Monter</b> : glisse pour soulever la terre.', down: '<b>Creuser</b> : sous le niveau de l\'eau, la terre se remplit d\'eau.', flat: '<b>Aplanir</b> : ramène le sol à la hauteur du premier clic.', smooth: '<b>Adoucir</b> : arrondit les reliefs.' },
  chemin: '<b>Chemin</b> : trace des pavés. Au-dessus de l\'eau, un pont se construit ; à travers un mur, une porte s\'ouvre.',
  mur: { rempart: '<b>Rempart</b> : trace une ligne ; des tours se dressent aux bouts et aux angles.', muret: '<b>Muret</b> : pierres sèches, pour les enclos.', cloture: '<b>Clôture</b> : piquets et lisses de bois.' },
  maison: 'Glisse pour la <b>longueur</b> du toit, molette pour la <b>largeur</b>. Clique sur une maison pour ajouter un <b>étage</b>.',
  nature: { feuillus: '<b>Feuillus</b> : chênes, bouleaux, arbres en fleurs ; des saules près de l\'eau.', coniferes: '<b>Conifères</b> : sapins et pins.', buissons: '<b>Buissons</b> : bruyère, genêt, lavande.', fleurs: '<b>Fleurs</b> : massifs de fleurs des prés.', rochers: '<b>Rochers</b> moussus.' },
  gomme: '<b>Gomme</b> : efface murs, maisons, ponts, plantes et chemins sous le pinceau.',
};
function hintFor() { const h = HINTS[TOOL.cur]; return typeof h === 'string' ? h : h[TOOL[TOOL.cur]]; }
function brushR() { return TOOL.size[TOOL.cur] || 1; }

// ── annuler / rétablir : instantanés complets (terrain + objets)
const UNDO = [], REDO = [];
function snapshot() { return { H: W.H.slice(), P: W.P.slice(), D: W.D.slice(), S: JSON.stringify({ walls: STATE.walls, houses: STATE.houses.map(h => ({ ...h, door: undefined, chimney: undefined })), plants: STATE.plants, bridges: STATE.bridges, nextId: STATE.nextId }) }; }
function pushUndo() { UNDO.push(snapshot()); if (UNDO.length > 30) UNDO.shift(); REDO.length = 0; updUndoBtns(); }
function restore(s) {
  W.H.set(s.H); W.P.set(s.P); W.D.set(s.D);
  const o = JSON.parse(s.S); Object.assign(STATE, o);
  shoreDirty = true; refreshTerrain(0, 0, W.N - 1, W.N - 1); buildSkirt();
  rebuildAll();
}
function undo() { if (!UNDO.length) return; REDO.push(snapshot()); restore(UNDO.pop()); updUndoBtns(); scheduleSave(); }
function redo() { if (!REDO.length) return; UNDO.push(snapshot()); restore(REDO.pop()); updUndoBtns(); scheduleSave(); }
function updUndoBtns() { $('undo').disabled = !UNDO.length; $('redo').disabled = !REDO.length; }
function rebuildAll() {
  for (const id of [...WMESH.keys()]) removeWallMesh(id);
  for (const id of [...HMESH.keys()]) removeHouseMesh(id);
  for (const id of [...BMESH.keys()]) removeBridgeMesh(id);
  STATE.walls.forEach(rebuildWall); rebuildTowers();
  STATE.houses.forEach(rebuildHouse); STATE.bridges.forEach(rebuildBridge);
  PGRID.rebuild(); vegDirty = true; grassDirty = true; censusT = 1;
}
// après un changement dans une zone : tout ce qui touche la zone se reconstruit
function refreshRegion(bb) {
  let towers = false;
  for (const w of STATE.walls) if (bbHit(wallBBox(w), bb)) { rebuildWall(w); if (w.type === 'rempart') towers = true; }
  if (towers) rebuildTowers();
  for (const h of STATE.houses) if (bbHit(houseBBox(h), bb)) rebuildHouse(h);
  for (const b of STATE.bridges) if (bbHit([Math.min(b.ax, b.bx) - 2, Math.min(b.az, b.bz) - 2, Math.max(b.ax, b.bx) + 2, Math.max(b.az, b.bz) + 2], bb)) rebuildBridge(b);
  clearPlantsWhere(p => p.k !== 'rock' && hAt(p.x, p.z) < 0.08);
  vegDirty = true; grassDirty = true; censusT = Math.min(censusT, 1.5);
}

// ── saisie
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const PTR = { x: 0, y: 0, ground: null, down: false, btn: -1, lx: 0, ly: 0 };
const STROKE = { active: false, pts: [], bb: null, start: null, last: null, preview: null, lastPrev: 0, flat: 0, moved: 0 };
function screenGround(cx, cy) {
  ndc.set(cx / innerWidth * 2 - 1, -cy / innerHeight * 2 + 1); ray.setFromCamera(ndc, camera);
  return rayGround(ray.ray.origin, ray.ray.direction);
}
function growBB(x, z, r) { const b = STROKE.bb; if (!b) STROKE.bb = [x - r, z - r, x + r, z + r]; else { b[0] = Math.min(b[0], x - r); b[1] = Math.min(b[1], z - r); b[2] = Math.max(b[2], x + r); b[3] = Math.max(b[3], z + r); } }
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  PTR.btn = e.button; PTR.lx = e.clientX; PTR.ly = e.clientY; PTR.down = true;
  if (e.button === 2 || e.button === 1) { canvas.classList.add('grab'); return; }
  if (e.button !== 0) return;
  const g = screenGround(e.clientX, e.clientY); if (!g) return;
  beginStroke(g);
});
canvas.addEventListener('pointermove', e => {
  PTR.x = e.clientX; PTR.y = e.clientY;
  if (PTR.down && (PTR.btn === 2 || (PTR.btn === 0 && e.altKey))) {
    CAM.yawT -= (e.clientX - PTR.lx) * 0.006; CAM.pitchT = clamp(CAM.pitchT + (e.clientY - PTR.ly) * 0.004, 0.12, 1.45);
  } else if (PTR.down && PTR.btn === 1) {
    const k = CAM.dist * 0.0016, dx = e.clientX - PTR.lx, dy = e.clientY - PTR.ly, cy = Math.cos(CAM.yaw), sy = Math.sin(CAM.yaw);
    CAM.tx -= (dx * cy + dy * sy) * k; CAM.tz -= (-dx * sy + dy * cy) * k;
  }
  PTR.lx = e.clientX; PTR.ly = e.clientY;
});
const endPtr = e => {
  if (!PTR.down) return; PTR.down = false; canvas.classList.remove('grab');
  if (PTR.btn === 0 && STROKE.active) endStroke();
};
canvas.addEventListener('pointerup', endPtr); canvas.addEventListener('pointercancel', endPtr);
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  if (STROKE.active && TOOL.cur === 'maison') { TOOL.houseW = clamp(TOOL.houseW - Math.sign(e.deltaY) * 0.3, 3.4, 7); STROKE.lastPrev = 0; return; }
  if (e.shiftKey && TOOL.size[TOOL.cur] !== undefined) { const d = e.deltaY || e.deltaX; setSize(TOOL.size[TOOL.cur] * (d > 0 ? 0.9 : 1.1)); return; }
  CAM.distT = clamp(CAM.distT * Math.pow(1.0012, e.deltaY), 8, W.ext * 2.4 + 40);
}, { passive: false });
const KEYS = new Set();
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if ((e.metaKey || e.ctrlKey) && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if ((e.metaKey || e.ctrlKey) && k === 'y') { e.preventDefault(); redo(); return; }
  if (e.metaKey || e.ctrlKey) return;
  if (k >= '1' && k <= '6') setTool(['terrain', 'chemin', 'mur', 'maison', 'nature', 'gomme'][+k - 1]);
  if (k === 'h') document.body.classList.toggle('noui'), ['bar', 'top', 'hint'].forEach(id => $(id).style.display = document.body.classList.contains('noui') ? 'none' : '');
  KEYS.add(e.code);
});
addEventListener('keyup', e => KEYS.delete(e.code));
addEventListener('blur', () => KEYS.clear());
function updateCamKeys(dt) {
  let f = 0, s = 0;
  if (KEYS.has('KeyW') || KEYS.has('ArrowUp')) f += 1; if (KEYS.has('KeyS') || KEYS.has('ArrowDown')) f -= 1;
  if (KEYS.has('KeyA') || KEYS.has('ArrowLeft')) s -= 1; if (KEYS.has('KeyD') || KEYS.has('ArrowRight')) s += 1;
  // (sur un clavier AZERTY, Z et Q occupent les places de W et A : e.code les donne déjà comme KeyW / KeyA)
  if (KEYS.has('KeyQ')) CAM.yawT += dt * 1.4; if (KEYS.has('KeyE')) CAM.yawT -= dt * 1.4;
  if (!f && !s) return;
  const v = CAM.dist * 0.9 * dt, cy = Math.cos(CAM.yaw), sy = Math.sin(CAM.yaw);
  CAM.tx += (-sy * f + cy * s) * v; CAM.tz += (-cy * f - sy * s) * v;
}

// ── traits
function beginStroke(g) {
  const T = TOOL.cur;
  pushUndo();
  Object.assign(STROKE, { active: true, pts: [[g.x, g.z]], bb: null, start: g.clone(), last: g.clone(), lastPrev: 0, moved: 0, flat: g.y, house: null });
  growBB(g.x, g.z, brushR() + 1);
  if (T === 'chemin') paintPath(g.x, g.z, brushR());
  if (T === 'maison') {
    const h = houseAtPoint(g.x, g.z);
    if (h) { STROKE.house = h; }
  }
}
function strokeStep(dt) {
  if (!STROKE.active) return;
  const g = PTR.ground; if (!g) return;
  const T = TOOL.cur, r = brushR();
  STROKE.moved = Math.max(STROKE.moved, Math.hypot(g.x - STROKE.start.x, g.z - STROKE.start.z));
  if (T === 'terrain') { brushAcc.target = STROKE.flat; terraform(TOOL.terrain, g.x, g.z, r, dt); growBB(g.x, g.z, r + 1); }
  else if (T === 'chemin') {
    const l = STROKE.last, d = Math.hypot(g.x - l.x, g.z - l.z);
    if (d > 0.3) { const n = Math.ceil(d / 0.3); for (let i = 1; i <= n; i++) paintPath(lerp(l.x, g.x, i / n), lerp(l.z, g.z, i / n), r); STROKE.pts.push([g.x, g.z]); STROKE.last.copy(g); growBB(g.x, g.z, r + 2); }
  }
  else if (T === 'nature') { brushNature(TOOL.nature, g.x, g.z, r, dt); growBB(g.x, g.z, r); if (vegDirty && performance.now() - STROKE.lastPrev > 120) { rebuildVegetation(); STROKE.lastPrev = performance.now(); } }
  else if (T === 'gomme') eraseAt(g.x, g.z, r);
  else if (T === 'mur') {
    const l = STROKE.pts[STROKE.pts.length - 1], d = Math.hypot(g.x - l[0], g.z - l[1]);
    if (d > 0.7) { STROKE.pts.push([g.x, g.z]); growBB(g.x, g.z, 3); }
    if (performance.now() - STROKE.lastPrev > 90 && STROKE.pts.length > 1) { STROKE.lastPrev = performance.now(); previewWall(); }
  }
  else if (T === 'maison' && !STROKE.house) {
    if (performance.now() - STROKE.lastPrev > 70) { STROKE.lastPrev = performance.now(); previewHouse(g); }
  }
}
function clearPreview() { if (STROKE.preview) { STROKE.preview.parent.remove(STROKE.preview); STROKE.preview.traverse(o => o.geometry && o.geometry.dispose()); STROKE.preview = null; } }
function finalWallPts() { return snapWallEnds(chaikin(simplifyLine(STROKE.pts.concat(PTR.ground ? [[PTR.ground.x, PTR.ground.z]] : []), 0.25), 2), TOOL.mur); }
function previewWall() {
  clearPreview();
  const w = { id: 999999, type: TOOL.mur, pts: finalWallPts() };
  const m = buildWallMesh(w); if (m) { m.material = previewMat(m.material); scene.add(m); STROKE.preview = m; }
}
let _pm = null; function previewMat(m) { return m; }
function houseFromStroke(g) {
  const a = STROKE.start, d = Math.hypot(g.x - a.x, g.z - a.z);
  let L, ang, cx, cz;
  if (d < 1.5) { L = 7; ang = -CAM.yaw; cx = a.x; cz = a.z; } else { L = clamp(d, 4.2, 16); ang = Math.atan2(g.z - a.z, g.x - a.x); cx = a.x + Math.cos(ang) * L / 2; cz = a.z + Math.sin(ang) * L / 2; }
  return { id: STATE.nextId, x: cx, z: cz, a: ang, L, Wd: TOOL.houseW, floors: TOOL.floors, style: TOOL.maison, seed: (Math.random() * 1e6) | 0 };
}
let previewSeed = 1;
function previewHouse(g) {
  clearPreview();
  const h = houseFromStroke(g); h.seed = previewSeed; h.floors = TOOL.floors;
  const m = buildHouse(h); scene.add(m); STROKE.preview = m;
}
function houseOk(h) {
  if (!inPlay(h.x, h.z)) return false;
  const { P } = houseFrame(h);
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) { const p = P(a * h.L / 2, b * h.Wd / 2); if (!inPlay(p[0], p[2]) || hAt(p[0], p[2]) < -0.2) return false; }
  return true;
}
function endStroke() {
  const T = TOOL.cur; STROKE.active = false;
  const g = PTR.ground || STROKE.last;
  if (T === 'terrain' || T === 'gomme') { refreshRegion(STROKE.bb); }
  else if (T === 'chemin') {
    const br = bridgesForStroke(STROKE.pts);
    for (const b of br) { STATE.bridges.push(b); rebuildBridge(b); growBB(b.ax, b.az, 3); growBB(b.bx, b.bz, 3); }
    if (br.length) toast(br.length > 1 ? `${br.length} ponts construits` : 'Un pont a été construit');
    refreshRegion(STROKE.bb);
  }
  else if (T === 'nature') { rebuildVegetation(); censusT = Math.min(censusT, 2); }
  else if (T === 'mur') {
    clearPreview();
    const pts = finalWallPts();
    if (sampleLine(pts, 1).L > 1.2) {
      const w = { id: STATE.nextId++, type: TOOL.mur, pts };
      STATE.walls.push(w); rebuildWall(w); if (w.type === 'rempart') rebuildTowers();
      clearPlantsWhere(p => p.k !== 'flower' ? wallDist(w, p.x, p.z) < WALL_T[w.type].thick / 2 + 0.9 : wallDist(w, p.x, p.z) < 0.5);
      grassDirty = true; censusT = Math.min(censusT, 1);
    } else UNDO.pop();
  }
  else if (T === 'maison') {
    clearPreview();
    if (STROKE.house && STROKE.moved < 1.2) {
      const h = STROKE.house; h.floors = h.floors % 3 + 1; rebuildHouse(h); toast(h.floors === 1 ? 'Plain-pied' : h.floors + ' étages');
    } else {
      const h = houseFromStroke(g); h.seed = previewSeed; previewSeed = (Math.random() * 1e6) | 0;
      if (houseOk(h)) {
        h.id = STATE.nextId++; STATE.houses.push(h); rebuildHouse(h);
        clearPlantsWhere(p => houseContains(h, p.x, p.z, p.k === 'flower' ? 0.2 : 1.2));
        if (h.door) paintDirt(h.door[0], h.door[2], 1.4, 0.7); refreshTerrain(0, 0, W.N - 1, W.N - 1);
        grassDirty = true; censusT = Math.min(censusT, 1);
      } else { UNDO.pop(); toast('Pas de place ici'); }
    }
    STROKE.house = null;
  }
  updUndoBtns(); scheduleSave();
}
function eraseAt(x, z, r) {
  let changed = false;
  if (erasePlants(x, z, r)) { rebuildVegetation(); changed = true; }
  if (eraseWalls(x, z, r)) changed = true;
  for (const h of [...STATE.houses]) if (houseContains(h, x, z, r * 0.5)) { removeHouseMesh(h.id); STATE.houses.splice(STATE.houses.indexOf(h), 1); changed = true; }
  for (const b of [...STATE.bridges]) if (segDist(x, z, b.ax, b.az, b.bx, b.bz) < r + 0.8) { removeBridgeMesh(b.id); STATE.bridges.splice(STATE.bridges.indexOf(b), 1); changed = true; }
  if (pathAt(x, z) > 0.02 || sampleGrid(W.D, x, z, 0) > 0.02) { paintPath(x, z, r, true); changed = true; }
  if (changed) { growBB(x, z, r + 2); grassDirty = true; }
}
// curseur : cercle peint sur le sol
function updateCursor() {
  const over = !PTR.down || PTR.btn === 0;
  PTR.ground = over ? screenGround(PTR.x, PTR.y) || PTR.ground : PTR.ground;
  const g = PTR.ground, c = U.uCur.value;
  if (!g || document.body.classList.contains('noui')) { c.w = 0; return; }
  const T = TOOL.cur, r = T === 'mur' ? WALL_T[TOOL.mur].thick / 2 + 0.25 : T === 'maison' ? 0.6 : brushR();
  c.set(g.x, g.z, r, 1);
  U.uCurC.value.set(T === 'gomme' ? '#ff9a7a' : T === 'terrain' && TOOL.terrain === 'down' ? '#bfe6ff' : '#fff3d0');
}

// ════════════════════════════════════════════════════════════════════
//  Interface : barre d'outils, options, taille du pinceau, heure, accueil, sauvegarde.
// ════════════════════════════════════════════════════════════════════
function setTool(t) {
  TOOL.cur = t;
  document.querySelectorAll('.tool').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  const sub = $('sub'); sub.innerHTML = '';
  const opts = SUBS[t] || [];
  for (const [k, label] of opts) {
    const b = document.createElement('button'); b.className = 'opt' + (TOOL[t] === k ? ' on' : ''); b.textContent = label;
    b.onclick = () => { TOOL[t] = k; setTool(t); }; sub.appendChild(b);
  }
  if (t === 'maison') {
    sub.appendChild(Object.assign(document.createElement('div'), { className: 'sep' }));
    for (const n of [1, 2, 3]) { const b = document.createElement('button'); b.className = 'opt' + (TOOL.floors === n ? ' on' : ''); b.textContent = n === 1 ? 'Plain-pied' : n + ' étages'; b.onclick = () => { TOOL.floors = n; setTool(t); }; sub.appendChild(b); }
  }
  if (TOOL.size[t] !== undefined) {
    if (opts.length) sub.appendChild(Object.assign(document.createElement('div'), { className: 'sep' }));
    const d = document.createElement('label'); d.className = 'size';
    const mx = t === 'chemin' ? 3 : 14, mn = t === 'chemin' ? 0.6 : 1;
    d.innerHTML = `${t === 'chemin' ? 'Largeur' : 'Taille'} <input type="range" min="${mn}" max="${mx}" step="0.1" value="${TOOL.size[t]}">`;
    d.querySelector('input').oninput = e => { TOOL.size[t] = +e.target.value; };
    sub.appendChild(d);
  }
  $('hint').innerHTML = hintFor();
}
function setSize(v) {
  const t = TOOL.cur, mx = t === 'chemin' ? 3 : 14, mn = t === 'chemin' ? 0.6 : 1;
  TOOL.size[t] = clamp(v, mn, mx); const i = $('sub').querySelector('input[type=range]'); if (i) i.value = TOOL.size[t];
}
document.querySelectorAll('.tool').forEach(b => b.onclick = () => setTool(b.dataset.tool));
$('undo').onclick = undo; $('redo').onclick = redo;
$('hour').oninput = e => { TIME.h = +e.target.value; lightDirty = true; scheduleSave(); };
$('helpBtn').onclick = () => $('help').classList.toggle('on');
$('newBtn').onclick = () => openStart(true);
let toastT = 0;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 1800); }

// ── accueil
const START = { mode: 'parcelle', size: 80 };
function openStart(fromGame) {
  $('start').classList.remove('hide');
  $('resume').style.display = fromGame ? 'inline-block' : (loadSave() ? 'inline-block' : 'none');
  $('resume').textContent = fromGame ? 'Retour' : 'Reprendre';
  $('resume').onclick = () => { if (fromGame) { $('start').classList.add('hide'); return; } const s = loadSave(); if (s) startWorld(s.mode, s.S, s); };
  syncStart();
}
function syncStart() {
  document.querySelectorAll('.mode').forEach(b => b.classList.toggle('on', b.dataset.mode === START.mode));
  document.querySelectorAll('#sizes .opt').forEach(b => b.classList.toggle('on', +b.dataset.size === START.size));
}
document.querySelectorAll('.mode').forEach(b => b.onclick = () => { START.mode = b.dataset.mode; syncStart(); });
document.querySelectorAll('#sizes .opt').forEach(b => b.onclick = () => { START.size = +b.dataset.size; syncStart(); });
$('go').onclick = () => { if (STATE.walls.length + STATE.houses.length + STATE.plants.length > 0 && !confirm('Commencer un nouveau lieu ? Le lieu actuel sera remplacé.')) return; startWorld(START.mode, START.size, null); };

// ── sauvegarde locale
const SAVE_KEY = 'hameau.v1';
const f32ToB64 = a => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); };
const b64ToF32 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Float32Array(u.buffer); };
let saveT = 0;
function scheduleSave() { clearTimeout(saveT); saveT = setTimeout(saveNow, 800); }
function saveNow() {
  if (!W.H) return;
  try {
    const st = { walls: STATE.walls, houses: STATE.houses.map(h => ({ ...h, door: undefined, chimney: undefined })), plants: STATE.plants.map(p => ({ ...p, x: +p.x.toFixed(2), z: +p.z.toFixed(2), s: +p.s.toFixed(2), ry: +p.ry.toFixed(2) })), bridges: STATE.bridges, nextId: STATE.nextId };
    localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 1, mode: W.mode, S: W.S, seed: W.seed, h: TIME.h, H: f32ToB64(W.H), P: f32ToB64(W.P), D: f32ToB64(W.D), st, cam: [CAM.tx, CAM.tz, CAM.yawT, CAM.pitchT, CAM.distT] }));
  } catch (e) { console.warn('sauvegarde impossible', e); }
}
function loadSave() {
  try { const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); if (!s || s.v !== 1) return null;
    return { ...s, H: b64ToF32(s.H), P: b64ToF32(s.P), D: b64ToF32(s.D) }; } catch (e) { return null; }
}

// ════════════════════════════════════════════════════════════════════
//  Démarrage d'un lieu, boucle d'animation.
// ════════════════════════════════════════════════════════════════════
function startWorld(mode, S, saved) {
  clearFauna(); clearPreview();
  for (const id of [...WMESH.keys()]) removeWallMesh(id);
  for (const id of [...HMESH.keys()]) removeHouseMesh(id);
  for (const id of [...BMESH.keys()]) removeBridgeMesh(id);
  Object.assign(STATE, { walls: [], houses: [], plants: [], bridges: [], nextId: 1 });
  UNDO.length = REDO.length = 0; updUndoBtns();
  W.seed = saved ? saved.seed || 1 : (Math.random() * 9999) | 0;
  initWorld(mode, S, saved);
  buildWater();
  if (saved) { Object.assign(STATE, saved.st); TIME.h = saved.h ?? TIME.h; $('hour').value = TIME.h; }
  else seedNature();
  rebuildAll();
  const c = saved && saved.cam;
  if (c) { [CAM.tx, CAM.tz, CAM.yawT, CAM.pitchT, CAM.distT] = c; }
  else { CAM.tx = CAM.tz = 0; CAM.yawT = 0.75; CAM.pitchT = 0.6; CAM.distT = S * (mode === 'ile' ? 1.25 : 1.05) + 10; }
  CAM.target.set(CAM.tx, 0, CAM.tz); CAM.yaw = CAM.yawT; CAM.pitch = CAM.pitchT; CAM.dist = CAM.distT * 1.35;
  lightDirty = true;
  $('start').classList.add('hide');
  setTool(TOOL.cur);
  saveNow();
}
// un peu de nature au départ : quelques bosquets, des rochers, des fleurs
function seedNature() {
  const half = W.mode === 'parcelle' ? W.S / 2 : W.S * 0.45, groves = Math.round(W.S / 16);
  for (let g = 0; g < groves; g++) {
    const cx = R(-half, half) * 0.85, cz = R(-half, half) * 0.85;
    if (hAt(cx, cz) < 0.4) continue;
    const mode = rnd() < 0.3 ? 'coniferes' : 'feuillus';
    for (let i = 0; i < 8; i++) brushNature(mode, cx, cz, R(4, 7), 0.4);
    for (let i = 0; i < 3; i++) brushNature('buissons', cx + R(-5, 5), cz + R(-5, 5), 4, 0.3);
  }
  for (let i = 0; i < W.S / 10; i++) brushNature('rochers', R(-half, half), R(-half, half), 3, 0.5);
  for (let i = 0; i < W.S / 20; i++) { const x = R(-half, half) * 0.8, z = R(-half, half) * 0.8; for (let k = 0; k < 4; k++) brushNature('fleurs', x, z, 2.5, 0.3); }
}
const clock = new THREE.Clock();
let fpsAcc = 0, fpsN = 0;
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime;
  U.uTime.value = t;
  if (!W.H) return;
  try {
    updateCamKeys(dt); placeCamera(dt); updateCursor(); strokeStep(dt);
    if (vegDirty && !STROKE.active) rebuildVegetation();
    if (grassDirty && !STROKE.active) rebuildGrass();
    if (lightDirty) updateLight();
    if (shoreDirty && !STROKE.active) worldTexDirty = true;
    if (!STROKE.active || frameN % 8 === 0) updateWorldTex();
    placeSun(CAM.target);
    updateFauna(dt, t); updateSmoke(dt);
    renderFrame();
    // qualité adaptative : on baisse la résolution si l'image rame
    fpsAcc += dt; fpsN++;
    if (fpsAcc > 2) { const fps = fpsN / fpsAcc; if (fps < 38 && POST.quality > 0.55) POST.quality -= 0.1; else if (fps > 57 && POST.quality < 1) POST.quality = Math.min(1, POST.quality + 0.05); fpsAcc = fpsN = 0; }
  } catch (e) { console.error(e); }
}
buildProtos();
updateLight();
{
  const s = loadSave();
  if (s) startWorld(s.mode, s.S, s);
  else { startWorld('parcelle', 80, null); openStart(false); }
}
setTool('terrain');
loop();
addEventListener('beforeunload', saveNow);
// accès de débogage depuis la console
window.__hameau = { CAM, STATE, W, TOOL, TIME, POST, ANIMALS, startWorld, setTool, rebuildAll, hAt, beginStroke: g => beginStroke(g), PTR, STROKE, endStroke, strokeStep, updateLight, THREE, camera, renderer };
