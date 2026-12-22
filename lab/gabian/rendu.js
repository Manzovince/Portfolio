// Rendu : scène → (couleur, forme, lumière) → fusion avec l'eau et le ciel → style → écran.
import * as THREE from 'three';
import * as K from './commun.js?v=2';
import { STYLES } from './styles.js?v=2';
import { ILES, buildScene, coastMap, noiseTex } from './scene.js?v=2';
THREE.ColorManagement.enabled = false;
const V3 = (...a) => new THREE.Vector3(...a), col = h => { const c = new THREE.Color(h); return V3(c.r, c.g, c.b); };

export const LUMIERES = [
  { nom: 'Jour', sun: V3(-.52, .62, .58), sunC: V3(.60, .54, .42), amb: V3(.50, .58, .72), skyT: '#4f97cf', skyH: '#d3e8ee', deep: '#1f6592', shal: '#6fc7c2', fog: '#c3dbe6' },
  { nom: 'Couchant', sun: V3(-.74, .27, .50), sunC: V3(.80, .44, .16), amb: V3(.52, .43, .55), skyT: '#6f7db4', skyH: '#ffc083', deep: '#3a4f7c', shal: '#c99a92', fog: '#e8b49a', dusk: 1 },
  { nom: 'Nuit', sun: V3(.50, .52, .46), sunC: V3(.26, .34, .44), amb: V3(.25, .33, .52), skyT: '#122450', skyH: '#3c5f86', deep: '#123058', shal: '#2f7189', fog: '#2f4a70', night: 1 },
];
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.autoClear = false; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.getContext().getExtension('EXT_color_buffer_float'); renderer.getContext().getExtension('OES_texture_float_linear');
export const camera = new THREE.PerspectiveCamera(40, 1, .15, 4200);

const u = v => ({ value: v });
export const U = { uT: u(0), uSun: u(V3()), uSunC: u(V3()), uAmb: u(V3()), uSkyT: u(V3()), uSkyH: u(V3()), uDeep: u(V3()), uShal: u(V3()), uFog: u(V3()), uNight: u(0), uDusk: u(0),
  uSM: u(new THREE.Matrix4()), tSh: u(null), tN: u(noiseTex()), tMap: u(null), uC: u(V3()), uCam: u(V3()), uIPV: u(new THREE.Matrix4()), uPV: u(new THREE.Matrix4()), uRes: u(new THREE.Vector2()), uK: u(1), uPx: u(1), uBoat: u(new THREE.Vector4()),
  gA: u(null), gB: u(null), gC: u(null), tW: u(null), tF: u(null), tS: u(null), tH: u(null), uPal: u([...Array(8)].map(() => V3())), uSz: u(new THREE.Vector4()), uWild: u(1), uNb: u(1), uNw: u(1), tS0: u(null), tH0: u(null), uPV0: u(new THREE.Matrix4()), uCam0: u(V3()), uMel: u(0), uMob: u(new THREE.Vector4()), uBrume: u(new THREE.Vector4()), uBord: u(0) };
const G3 = THREE.GLSL3, mat = (vs, fs, o = {}) => new THREE.ShaderMaterial({ glslVersion: G3, vertexShader: vs, fragmentShader: fs, uniforms: U, side: THREE.DoubleSide, ...o });
const gMat = mat(K.GV, K.GF), shMat = mat(K.GV, 'precision highp float; layout(location=0) out vec4 o; void main(){ o = vec4(1); }');
export const W = buildScene(gMat); U.tMap.value = coastMap();

// eau : anneaux serrés près de la caméra, larges au loin
const wg = new THREE.BufferGeometry(); { const p = [], ix = [], A = 260, N = 210; for (let i = 0; i <= N; i++) { const r = .2 * Math.pow(20000, i / N) + i * .06; for (let j = 0; j < A; j++) { const a = j / A * 6.28319; p.push(Math.cos(a) * r, 0, Math.sin(a) * r); if (i < N) { const q = i * A + j, s = i * A + (j + 1) % A; ix.push(q, s, q + A, s, s + A, q + A); } } } wg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); wg.setIndex(ix); }
const wScene = new THREE.Scene(), wMesh = new THREE.Mesh(wg, mat(K.WV, K.WF)); wMesh.frustumCulled = false; wScene.add(wMesh);
const sCam = new THREE.OrthographicCamera(-105, 105, 105, -105, 1, 420), shRT = new THREE.WebGLRenderTarget(2048, 2048, { depthTexture: new THREE.DepthTexture(2048, 2048, THREE.FloatType) });

const qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; qs.add(quad);
const P = (fs, o) => mat(K.QV, fs, { depthTest: false, depthWrite: false, ...o });
const mergeMat = P(K.MERGE);
const compiled = new Map(), prog = (k, body) => { if (!compiled.has(k)) compiled.set(k, P(`${K.STYLE}\nvoid main(){ oX = vec4(.3);\n${body}\n}`)); return compiled.get(k); };
const underMat = P(`${K.STYLE}\nvoid main(){ o = vec4(texture(tF, vUv).rgb, 1.); oX = vec4(.3, .3, .3, 1.); }`);
const outMat = P(`in vec2 vUv; precision highp float; uniform sampler2D tF; uniform vec2 uRes; layout(location=0) out vec4 o; uniform sampler2D gB, tN; uniform vec4 uBrume; uniform mat4 uIPV; uniform vec3 uCam, uFog, uPal[8]; uniform float uT, uPx, uNight, uBord;
// la brume du cimetière, posée par-dessus le dessin : les traits s'effacent avec le reste
float brume(){ if (uBrume.w < .01 || distance(uCam.xz, uBrume.xy) > 700.) return 0.; vec4 q = uIPV * vec4(vUv * 2. - 1., .5, 1.); vec3 rd = normalize(q.xyz / q.w - uCam); vec2 c = uCam.xz - uBrume.xy; float a = dot(rd.xz, rd.xz), b = dot(c, rd.xz), k = b * b - a * (dot(c, c) - uBrume.z * uBrume.z); if (k < 0.) return 0.; k = sqrt(k); float t0 = max(0., (-b - k) / a), t1 = min(texture(gB, vUv).w, (-b + k) / a), H = 30.; if (rd.y > 0.) t1 = min(t1, (H - uCam.y) / rd.y); else if (uCam.y > H) t0 = max(t0, (H - uCam.y) / rd.y); if (t1 <= t0) return 0.;
  float s = 0.; for (int i = 0; i < 12; i++) { vec3 p = uCam + rd * mix(t0, t1, (float(i) + .5) / 12.); float n = texture(tN, p.xz * .0035 + vec2(uT * .0016, p.y * .004)).r; s += smoothstep(1., .62, distance(p.xz, uBrume.xy) / uBrume.z) * smoothstep(H, 2., p.y + (n - .5) * 16.) * smoothstep(.22, .72, n); }
  float f = 1. - exp(-s / 12. * (t1 - t0) * .034 * uBrume.w); vec2 w = vUv * uRes / uPx; float g = texture(tN, w * vec2(.0009, .0026) + uT * vec2(.003, 0.)).g; float z = f * 6. + (g - .5) * 1.6, m = (floor(z) + smoothstep(.3, .7, fract(z))) / 6.; f = clamp(mix(f, m, .7), 0., .97) * smoothstep(0., .06, f); if (uBord > .5) { vec2 e = min(w, uRes / uPx - w); f *= smoothstep(16., 40., min(e.x, e.y)); } return f; }
void main(){ vec2 e = .35 / uRes; float f = brume(); vec3 bc = mix(mix(uFog, vec3(.92, .94, .93), .45 * (1. - uNight)), uPal[0], .3 * (1. - uNight * .8)); o = vec4(mix((texture(tF, vUv + e).rgb + texture(tF, vUv - e).rgb + texture(tF, vUv + e * vec2(1, -1)).rgb + texture(tF, vUv + e * vec2(-1, 1)).rgb) * .25, bc, f), 1.); }`.replace('in vec2 vUv; precision highp float;', 'precision highp float; in vec2 vUv;'));

const flou = d => P(`precision highp float; in vec2 vUv; uniform sampler2D tF; uniform vec2 uRes; uniform float uPx; layout(location=0) out vec4 o; void main(){ vec4 s = vec4(0); float w = 0.; for (int i = -6; i <= 6; i++) { float f = float(i) / 6., g = exp(-f * f * 2.5); s += texture(tF, vUv + vec2(${d}) * f * 11. * uPx / uRes) * g; w += g; } o = s / w; }`), flouH = flou('1., 0.'), flouV = flou('0., 1.');

// ── coups de pinceau : accrochés aux surfaces (et à des directions fixes pour l'eau et le ciel)
const SV = /* glsl */`${K.STYLE.replace('in vec2 vUv;', '').replace(/layout\(location=\d\) out vec4 oX?;/g, '')}
in vec3 iP, iN; in vec4 iS; in vec2 iM; uniform vec4 uSz; uniform float uWild, uNb, uNw; uniform mat4 uObj; flat out float vId, vF; out vec2 vB; out vec3 vCol; flat out vec4 vD;
void main(){
  gl_Position = vec4(9., 9., 9., 1.); vId = 0.; vF = 0.; vB = vec2(0); vCol = vec3(0); vD = vec4(0);
  // trois familles : surfaces (iS.w > 0), ciel (-1, une direction), eau (-2, un point fixe de la mer, par anneaux de taille croissante)
  bool mer = iS.w < -1.5, dl = iS.w < 0. && !mer; vec3 iQ = dl ? uCam + iP * 500. : (uObj * vec4(iP, 1.)).xyz; float D, lod = 1.;
  if (mer) { vec2 g = (fract(iP.xy - uCam.xz / iP.z) - .5) * iP.z; iQ = vec3(uCam.x + g.x, 0., uCam.z + g.y); D = distance(iQ, uCam); float l = log2(D / iP.z); lod = (iP.z < 17. ? 1. : smoothstep(-2.7, -2.2, l)) * (1. - smoothstep(-1.5, -1.05, l)); if (lod < .02) return; }
  vec4 q = uPV * vec4(iQ, 1.); if (q.w < .1) return; vec2 u = q.xy / q.w * .5 + .5; if (u.x < -.02 || u.y < -.02 || u.x > 1.02 || u.y > 1.02) return; vec2 uc = clamp(u, .002, .998); if (!dl) D = distance(iQ, uCam);
  // taille et densité d'abord : la plupart des touches s'arrêtent ici
  float m = mer ? 20. : dl ? 30. : iM.y; if (dl) D = 500.; vF = 1.; float L = uSz.x * uPx, fine = m == 8. || m == 10. || m == 12. || m == 0. ? .30 : m == 4. || m == 7. ? .38 : m == 2. || m == 3. || m == 11. ? .60 : m == 9. ? .8 : m > 19. ? 1.25 : 1.; L *= fine * (.7 + .7 * iS.y); if (!dl) L *= mix(1., .55, smoothstep(40., 180., D)); if (m == 1. && iN.y < .75) L *= 1.25; float Wd = L * uSz.y; if (m > 19.5 && m < 21.5) { L *= 1.45; Wd *= .62; }
  float f = uRes.y / uK / uRes.y * uPx, ap = (dl ? 12.566 / uNb : mer ? iP.z * iP.z / uNw * abs(uCam.y) / (D * D * D) : iS.w / (D * D)) * f * f; float kp = ap / (L * Wd * .17), rang = (iS.x - 1. + kp * 1.15) / max(kp * .4, 1e-4); if (rang <= 0.) return; vF *= min(rang, 1.); if (kp > 1.) { float g = min(dl ? 2.2 : 3.6, sqrt(kp)); L *= g; Wd *= g; }
  // visibilité et couleur : moyenne de cinq points, pour que la touche se fonde au lieu de surgir
  vec4 b = vec4(0), c = vec4(0), sc = vec4(0); float vis = 0., gid = 0.; vec3 teinte = vec3(0);
  for (int i = 0; i < 5; i++) { vec2 v = uc + (i == 0 ? vec2(0) : vec2(i < 3 ? -1. : 1., (i & 1) == 0 ? -1. : 1.) * 2.6) * uPx * PX; vec4 bi = B(v), ci = C(v); float idi = A(v).a;
    bool ok = mer ? ci.b > 19.5 && ci.b < 21.5 : dl ? ci.b > 29.5 : abs(bi.w - D) < .03 * D + .25 && (iM.y == 1. ? ci.b == 1. : abs(idi - iM.x) < .1);
    if (ok) { if (vis == 0.) { gid = idi; c = ci; b = bi; } else if (abs(idi - gid) > .1) continue; vis += 1.; teinte += texture(tF, v).rgb; } }
  if (vis < 1.) return; teinte /= vis; vF *= lod * smoothstep(0., .7, vis / 5.); vId = gid; m = c.b; vec3 p, n = b.xyz; if (dl) { D = b.w; p = uCam + ray(uc) * D; } else p = iQ;
  vec3 up = vec3(0, 1, 0), hz = normalize(cross(n, up) + 1e-4), dn = normalize(cross(n, hz) + 1e-4), t3; float r = iS.z - .5, nf = texture(tN, p.xz * .02).r - .5; vec3 rt = normalize(vec3(-ray(uc).z, 0, ray(uc).x)); float an = 0.; vec2 dir;
  if (m > 29.) { vec3 d = ray(uc); float az = atan(d.x, -d.z); float sw = (texture(tN, vec2(az * .35, d.y * .7)).r - .5) * uWild * 2.6 * (uNight > .5 ? 1.8 : 1.); if (m == 31.) { dir = vec2(-dot(n, up), dot(n, rt)); an = r * .8; if (length(dir) < .1) dir = vec2(1, 0); } else { dir = vec2(1, 0); an = sw + r * .5; } }
  else if (m > 19.) { dir = vec2(1, 0); an = r * .35 * uWild + b.x * .9 * exp(-D / 30.); if (UNDER) an += (texture(tN, uc * .4).r - .5) * uWild * 2.; }
  else { t3 = m == 1. ? (n.y > .72 ? normalize(hz + dn * nf * 2.) : mix(dn, hz, step(.45, iS.y))) : m == 2. ? (iS.y > .5 ? up : hz) : m == 3. ? dn : m == 9. ? normalize(up + vec3(r, 0, nf)) : m == 5. ? normalize(hz + dn * r * 3.) : normalize(hz + dn * r); vec4 q2 = uPV * vec4(p + t3 * D * .02, 1.); dir = (q2.xy / q2.w - q.xy / q.w) * uRes; if (length(dir) < 1e-3) dir = vec2(1, 0); an = r * .3 * uWild; }
  dir = normalize(dir); float cs = cos(an), sn = sin(an); dir = mat2(cs, sn, -sn, cs) * dir;
  vCol = teinte; float j = fract(iS.x * 91.7) - .5, j2 = fract(iS.y * 57.3) - .5; vCol *= 1. + j * uSz.z * 1.6; vCol += vec3(j2, -j2 * .4, -j2) * uSz.z * .5; vD = vec4(D, iS.y, iS.z, m); vB = position.xy * 2.; vec2 o2 = dir * position.x * L + vec2(-dir.y, dir.x) * (position.y + (position.x * position.x * 4. - .5) * r * .35) * Wd; gl_Position = vec4(q.xy / q.w + o2 / uRes * 2., 0., 1.);
}`;
const SF = /* glsl */`precision highp float; in vec2 vB; in vec3 vCol; flat in vec4 vD; flat in float vId, vF; uniform sampler2D gA, gB, tN; uniform vec2 uRes; uniform float uPx; uniform vec4 uSz; layout(location=0) out vec4 o; layout(location=1) out vec4 oX;
vec2 warp(vec2 u, float amp, float fr, float s){ vec4 n = texture(tN, (u * uRes / uPx * fr + s * 37.7) / 512.); return u + (n.rg - .5) * amp * uPx / uRes; }
void main(){ vec2 uf = warp(gl_FragCoord.xy / uRes, 5., .7, 6.); if (abs(texture(gA, uf).a - vId) > .1) discard; float br = texture(tN, vec2(vB.x * .035 + vD.y * 7., vB.y * .11 + vD.z * 5.)).b, bl = texture(tN, vec2(vB.x * .06 + vD.z * 3., vB.y * .05 + vD.y * 9.)).r; float ex = abs(vB.x) + (br - .5) * .42, ey = abs(vB.y) + (bl - .5) * .28; float a = (1. - smoothstep(.78, .92, ex)) * (1. - smoothstep(.72 - .25 * vB.x * vB.x, .9 - .2 * vB.x * vB.x, ey)); a *= smoothstep(.16, .34, br + .42 - max(vB.x, 0.) * .42); a *= vF; if (a < .02) discard;
  float h = .35 + br * .5 + smoothstep(.45, .8, abs(vB.y)) * .2 + vB.x * .08; o = vec4(vCol * (1. + (br - .5) * .10), a); oX = vec4(vec3(h), a); }`;
// mémoire des images précédentes, recalée sur le décor : ce qui change encore se fond en un dixième de seconde
const memoire = P(`${K.STYLE}\nuniform sampler2D tS0, tH0; uniform mat4 uPV0; uniform vec3 uCam0; uniform float uMel; uniform vec4 uMob;
void main(){ vec4 a = A(vUv); float m = C(vUv).b, id = a.a, cle = m == 1. ? .5 : fract(id * .137); vec3 c = texture(tS, vUv).rgb; float h = texture(tH, vUv).r, w = uMel; vec3 rd = ray(vUv); vec4 q = uPV0 * vec4(m > 29. ? uCam0 + rd * 900. : uCam + rd * B(vUv).w, 1.); vec2 v = q.xy / q.w * .5 + .5;
  if (m < 19. && ((id >= 1909. && id < 2045.) || (id >= uMob.x && id < uMob.y) || (id >= uMob.z && id < uMob.w))) w = 0.; if (q.w <= 0. || v.x < 0. || v.y < 0. || v.x > 1. || v.y > 1.) w = 0.;
  if (w > 0.) { vec4 h0 = texture(tH0, v); if (abs(h0.a - cle) > .02) w = 0.; else { vec3 lo = c, hi = c; for (int i = 0; i < 8; i++) { float an = float(i) * .7854; vec3 k = texture(tS, vUv + vec2(cos(an), sin(an)) * ((i & 1) == 0 ? 3. : 9.) * uPx * PX).rgb; lo = min(lo, k); hi = max(hi, k); } c = mix(c, clamp(texture(tS0, v).rgb, lo - .02, hi + .02), w); h = mix(h, h0.r, w); } }
  o = vec4(c, 1.); oX = vec4(h, h, h, cle); }`);
{ const etendue = me => { const i = me.geometry.attributes.aInf.array; let a = 1e9, b = 0; for (let k = 0; k < i.length; k += 3) { a = Math.min(a, i[k]); b = Math.max(b, i[k]); } return [a, b + 1]; }; U.uMob.value.set(...etendue(W.boat), 0, 0); }
const sMat = M => new THREE.ShaderMaterial({ glslVersion: G3, vertexShader: SV, fragmentShader: SF, uniforms: { ...U, uObj: u(M) }, side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false });
const fixe = sMat(new THREE.Matrix4());
const strokes = (() => {
  const a = V3(), b = V3(), c = V3(), e = V3(), rn = Math.random;
  const ND = 110000, make = (P, N, S, O, ma = fixe) => { const q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); q.setIndex([0, 1, 2, 0, 2, 3]); q.setAttribute('iP', new THREE.InstancedBufferAttribute(P, 3)); q.setAttribute('iN', new THREE.InstancedBufferAttribute(N, 3)); q.setAttribute('iS', new THREE.InstancedBufferAttribute(S, 4)); q.setAttribute('iM', new THREE.InstancedBufferAttribute(O, 2)); q.instanceCount = S.length / 4; const m = new THREE.Mesh(q, ma); m.frustumCulled = false; const s = new THREE.Scene(); s.add(m); return s; };
  const pose = (I, NS) => { const g = I.mesh.geometry, p = g.attributes.position.array, nn = g.attributes.normal.array, inf = g.attributes.aInf.array, nt = p.length / 9, cum = new Float32Array(nt), wt = new Float32Array(nt), foyers = I.foyers || [[I.x, I.z]]; let tot = 0;
  for (let i = 0; i < nt; i++) { a.fromArray(p, i * 9); b.fromArray(p, i * 9 + 3); c.fromArray(p, i * 9 + 6); const m = inf[i * 9 + 1], ar = e.crossVectors(b.sub(a), c.sub(a)).length() / 2, r = Math.min(...foyers.map(f => Math.hypot(a.x - f[0], a.z - f[1]))); wt[i] = (m === 13 ? .0002 : m === 1 ? .3 : m === 9 ? .5 : m === 0 || m === 8 || m === 7 || m === 4 || m === 12 ? 6 : 1.4) * Math.exp(-Math.max(0, r - (I.foyers ? 0 : 60)) / 60) + 1e-6; tot += ar * wt[i]; cum[i] = tot; }
  const P1 = new Float32Array(NS * 3), N1 = new Float32Array(NS * 3), S1 = new Float32Array(NS * 4), O1 = new Float32Array(NS * 2), FIN = new Uint8Array(NS);
  for (let k = 0; k < NS; k++) { const v = rn() * tot; let lo = 0, hi = nt - 1; while (lo < hi) { const q = lo + hi >> 1; cum[q] < v ? lo = q + 1 : hi = q; } let s = rn(), t = rn(); if (s + t > 1) { s = 1 - s; t = 1 - t; } for (let q = 0; q < 3; q++) { P1[k * 3 + q] = p[lo * 9 + q] * (1 - s - t) + p[lo * 9 + 3 + q] * s + p[lo * 9 + 6 + q] * t; N1[k * 3 + q] = nn[lo * 9 + q]; } S1.set([rn(), rn(), rn(), tot / NS / wt[lo]], k * 4); const m = inf[lo * 9 + 1]; O1[k * 2] = inf[lo * 9]; O1[k * 2 + 1] = m; FIN[k] = m === 0 || m === 4 || m === 7 || m === 8 || m === 12 ? 1 : 0; }
  const fin = [], gros = []; for (let k = 0; k < NS; k++) (FIN[k] ? fin : gros).push(k); const sel = l => { const p = new Float32Array(l.length * 3), n = p.slice(), s = new Float32Array(l.length * 4), o = new Float32Array(l.length * 2); l.forEach((k, i) => { p.set(P1.subarray(k * 3, k * 3 + 3), i * 3); n.set(N1.subarray(k * 3, k * 3 + 3), i * 3); s.set(S1.subarray(k * 4, k * 4 + 4), i * 4); o.set(O1.subarray(k * 2, k * 2 + 2), i * 2); }); return make(p, n, s, o); }; const l = [sel(gros), sel(fin)]; for (const q of l) q.ile = I; return l; };
  const P2 = new Float32Array(ND * 3), S2 = new Float32Array(ND * 4); for (let k = 0; k < ND; k++) { const z = rn() * 2 - 1, f = rn() * 6.28319, r = Math.sqrt(1 - z * z); P2.set([Math.cos(f) * r, z, Math.sin(f) * r], k * 3); S2.set([rn(), rn(), rn(), -1], k * 4); }
  U.uNb.value = ND;
  // mer : neuf nappes de points répétées à l'infini, de 16 m à 4 km
  const NW = 15000, P3 = new Float32Array(NW * 27), S3 = new Float32Array(NW * 36); for (let l = 0; l < 9; l++) for (let k = 0; k < NW; k++) { const i = l * NW + k; P3.set([rn(), rn(), 16 * 2 ** l], i * 3); S3.set([rn(), rn(), rn(), -2], i * 4); } U.uNw.value = NW;
  // voilier et plongeur : mêmes touches, qui suivent l'objet
  const mobile = (me, N) => { const p = me.geometry.attributes.position.array, inf = me.geometry.attributes.aInf.array, nt = p.length / 9, cu = new Float32Array(nt); let to = 0; for (let i = 0; i < nt; i++) { a.fromArray(p, i * 9); b.fromArray(p, i * 9 + 3); c.fromArray(p, i * 9 + 6); to += e.crossVectors(b.sub(a), c.sub(a)).length() / 2; cu[i] = to; }
    const P = new Float32Array(N * 3), S = new Float32Array(N * 4), O = new Float32Array(N * 2); for (let k = 0; k < N; k++) { const v = rn() * to; let lo = 0, hi = nt - 1; while (lo < hi) { const q = lo + hi >> 1; cu[q] < v ? lo = q + 1 : hi = q; } let s = rn(), t = rn(); if (s + t > 1) { s = 1 - s; t = 1 - t; } for (let q = 0; q < 3; q++) P[k * 3 + q] = p[lo * 9 + q] * (1 - s - t) + p[lo * 9 + 3 + q] * s + p[lo * 9 + 6 + q] * t; S.set([rn(), rn(), rn(), to / N], k * 4); O.set([inf[lo * 9], inf[lo * 9 + 1]], k * 2); }
    return make(P, P, S, O, sMat(me.matrixWorld)); };
  const ailes = []; W.gabian.traverse(o => { if (o.isMesh) { const s = mobile(o, 1500); s.porteur = o; ailes.push(s); } });
  const vifs = W.mobiles.map(m => { const s = mobile(m, m.userData.n); s.mobile = m; return s; });
  return [make(P2, P2, S2, new Float32Array(ND * 2)), make(P3, P3, S3, new Float32Array(NW * 18)), ...W.iles.flatMap((I, k) => pose(I, k ? 140000 : 330000)), mobile(W.boat, 24000), ...vifs, ...ailes];
})();

let T = null; const BR = ILES[10];
function targets(w, h) {
  if (T && T.w === w && T.h === h) return T; if (T) for (const k of ['G', 'M', 'S', 'W', 'F', 'O', 'B1', 'B2', 'H1', 'H2']) T[k].dispose();
  const near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }, H = { type: THREE.HalfFloatType }, L = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const three = d => { const r = new THREE.WebGLMultipleRenderTargets(w, h, 3, { ...near, ...H, depthBuffer: d }); r.texture[1].type = THREE.FloatType; return r; };
  const demi = () => new THREE.WebGLRenderTarget(Math.ceil(w / 2), Math.ceil(h / 2), { ...L, depthBuffer: false });
  const mem = () => new THREE.WebGLMultipleRenderTargets(w, h, 2, { ...L, ...H, depthBuffer: false });
  T = { w, h, vu: 0, H1: mem(), H2: mem(), B1: demi(), B2: demi(), G: three(true), M: three(false), W: new THREE.WebGLRenderTarget(w, h, { ...near, type: THREE.FloatType }), F: new THREE.WebGLRenderTarget(w, h, { ...L, depthBuffer: false }), S: new THREE.WebGLMultipleRenderTargets(w, h, 2, { ...L, depthBuffer: false }), O: new THREE.WebGLRenderTarget(w, h, { ...L, depthBuffer: false }) };
  return T;
}
const pass = (m, rt) => { quad.material = m; renderer.setRenderTarget(rt); renderer.render(qs, qc); };
let lum = 0; export function setLumiere(i) { lum = i; const l = LUMIERES[i]; U.uSun.value.copy(l.sun).normalize(); U.uSunC.value.copy(l.sunC); U.uAmb.value.copy(l.amb); for (const [a, b] of [['uSkyT', 'skyT'], ['uSkyH', 'skyH'], ['uDeep', 'deep'], ['uShal', 'shal'], ['uFog', 'fog']]) U[a].value.copy(col(l[b])); U.uNight.value = l.night || 0; U.uDusk.value = l.dusk || 0; }
const vp = new THREE.Vector2(), focus = V3(), bias = new THREE.Matrix4();
const NOIR = new THREE.Color(0);
// prépare la scène vue de la caméra, en w × h
function prepare(t, w, h, target) {
  const R = targets(w, h); U.uT.value = t; W.update(t, K.waveJS, camera.position); U.uBoat.value.set(W.boat.position.x, W.boat.position.z, ...W.boat.userData.dir);
  camera.aspect = w / h; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  focus.set(Math.round(target.x / 4) * 4, 0, Math.round(target.z / 4) * 4); sCam.position.copy(focus).addScaledVector(U.uSun.value, 210); sCam.up.set(0, 1, 0); sCam.lookAt(focus); sCam.updateMatrixWorld(); U.uSM.value.multiplyMatrices(sCam.projectionMatrix, sCam.matrixWorldInverse);
  renderer.setClearColor(NOIR, 0); U.tSh.value = null; W.scene.overrideMaterial = shMat; renderer.setRenderTarget(shRT); renderer.clear(); renderer.render(W.scene, sCam); W.scene.overrideMaterial = null; U.tSh.value = shRT.depthTexture;
  U.uCam.value.copy(camera.position); U.uC.value.copy(camera.position); U.uPV.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); U.uIPV.value.copy(U.uPV.value).invert(); U.uRes.value.set(w, h); U.uPx.value = h / 900; U.uK.value = 2 * Math.tan(camera.fov * Math.PI / 360) / 900;
  for (const k of ['gA', 'gB', 'gC', 'tW', 'tF', 'tS', 'tH']) U[k].value = null;
  renderer.setRenderTarget(R.G); renderer.clear(); renderer.render(W.scene, camera); renderer.setRenderTarget(R.W); renderer.clear(); renderer.render(wScene, camera);
  [U.gA.value, U.gB.value, U.gC.value] = R.G.texture; U.tW.value = R.W.texture; pass(mergeMat, R.M); [U.gA.value, U.gB.value, U.gC.value] = R.M.texture;
}
function style(i, x, y, w, h) {
  const S = STYLES[i]; S.pal[lum].forEach((c, k) => U.uPal.value[k].copy(col(c)));
  if (S.touches) { const q = S.touches; U.uSz.value.set(q.L, q.W, q.jit, 0); U.uWild.value = q.wild; pass(prog(S.id + '-', S.pre), T.F); U.tF.value = T.F.texture; pass(underMat, T.S); for (const s of strokes) if (s.ile ? Math.hypot(camera.position.x - s.ile.x, camera.position.z - s.ile.z) < s.ile.r + 250 : s.mobile ? s.mobile.visible && camera.position.distanceTo(s.mobile.position) < s.mobile.userData.loin : !s.porteur || (W.gabian.visible && s.porteur.visible)) renderer.render(s, camera); [U.tS.value, U.tH.value] = T.S.texture;
    const n = performance.now(), dt = (n - T.vu) / 1000, suite = memo && dt < .3 && T.cle === i + '/' + lum && camera.position.distanceTo(U.uCam0.value) < 6; U.uMel.value = suite ? Math.min(.8, Math.exp(-dt / .11)) : 0; [U.tS0.value, U.tH0.value] = T.H1.texture; pass(memoire, T.H2); U.tS0.value = U.tH0.value = null; [T.H1, T.H2] = [T.H2, T.H1]; [U.tS.value, U.tH.value] = T.H1.texture; T.vu = n; T.cle = i + '/' + lum; U.uPV0.value.copy(U.uPV.value); U.uCam0.value.copy(U.uCam.value); }
  if (S.diffuse) { pass(prog(S.id + '-', S.pre), T.F); U.tF.value = T.F.texture; pass(flouH, T.B1); U.tF.value = T.B1.texture; pass(flouV, T.B2); U.tF.value = T.F.texture; U.tS.value = T.B2.texture; }
  pass(prog(S.id, S.code), T.O); U.tF.value = T.O.texture; U.tS.value = U.tH.value = null;
  U.uBrume.value.set(BR.x, BR.z, 142, W.brume * (lum === 2 ? .5 : 1)); U.uBord.value = /aquarelle|plume|gouache|estampe/.test(S.id) ? 1 : 0; quad.material = outMat; renderer.setRenderTarget(null); renderer.setViewport(x, y, w, h); renderer.render(qs, qc); U.tF.value = null;
}
let memo = true; export let qualite = 1; let lent = 0;
export function dessine(t, dt, choix, target) {
  const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2); renderer.getDrawingBufferSize(vp); if (vp.x !== Math.floor(w * dpr) || vp.y !== Math.floor(h * dpr)) { renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); }
  memo = choix >= 0;   // sur la planche, toutes les vignettes partagent les mêmes cibles
  const base = Math.max(1.25, Math.min(dpr, 1900 / w)) * qualite * (choix >= 0 && STYLES[choix].touches ? .8 : 1);   // la peinture supporte un dessin un peu plus petit
  if (choix < 0) { const cw = Math.floor(w / 3), ch = Math.floor(h / 3); prepare(t, Math.round(cw * base), Math.round(ch * base), target); renderer.setRenderTarget(null); renderer.setViewport(0, 0, w, h); renderer.setClearColor(0xe9e2d2, 1); renderer.clear(); for (let i = 0; i < STYLES.length; i++) style(i, Math.round((i % 3) * w / 3), Math.round(h - (Math.floor(i / 3) + 1) * h / 3), Math.ceil(w / 3), Math.ceil(h / 3)); }
  else { prepare(t, Math.round(w * base), Math.round(h * base), target); style(choix, 0, 0, w, h); }
  // si la machine rame, on dessine un peu plus petit
  if (dt > 1 / 24 && dt < .5) lent++; else lent = Math.max(0, lent - .5); if (lent > 45 && qualite > .6) { qualite -= .12; lent = 0; }
}
