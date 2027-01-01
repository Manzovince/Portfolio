// Rendu : moteur, uniformes partagés, matériaux « patchés », post-traitement (ciel, brume, étalonnage, tilt-shift) — d'après Lisière. Le sol d'été (herbe, terre, forêt, roche) est peint par le shader du terrain
import * as THREE from 'three';
import { clamp } from './util.js?v=13';
export const canvas = document.getElementById('c');
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.info.autoReset = false;
export const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 2, 1.5, 2600);
export const hemi = new THREE.HemisphereLight(0x9ec8ff, 0x8a9a60, 1.2); scene.add(hemi);
export const sun = new THREE.DirectionalLight(0xfff1d0, 3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
let SH = 62, cran = 0; Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 1, far: 260 }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05; sun.shadow.radius = 2.2; scene.add(sun, sun.target);
export const sunDir = new THREE.Vector3(0, 1, 0);

const px = (a) => { const t = new THREE.DataTexture(new Uint8Array(a), 1, 1); t.needsUpdate = true; return t; };
import { COUCHE_TETE, COUCHE_CORPS, CREUX_TETE, creuxUniform, reglerCreux, creerPassage } from './details.js?v=13'; import { creerReflets } from './reflets.js?v=13'; import { bordMer } from './cote.js?v=13'; import { LACS } from './domaine.js?v=13';
export const passage = creerPassage(1.05);   // l'herbe couchée par le joueur (voir commun/js/details.js)
export const U = { uT: { value: 0 }, uVent: { value: 1 }, uNuage: { value: 0.2 }, uNuit: { value: 0 }, uMouille: { value: 0 }, uPluie: { value: 0 }, uSoleil: { value: new THREE.Vector3(0, 1, 0) }, uSoleilC: { value: new THREE.Color() }, uCiel: { value: new THREE.Color() },
  tA: { value: px([0, 0, 0, 0]) }, tN: { value: px([0, 0, 0, 0]) }, tOmbre: { value: px([255, 255, 255, 255]) }, tG: { value: px([0, 255, 0, 0]) }, uMonde: { value: new THREE.Vector2(1153, 2305) }, uJoueur: { value: new THREE.Vector3(-999, -999, 0) }, uRev: { value: 60 }, uCam: { value: new THREE.Vector3() }, uPied: { value: new THREE.Vector3() }, uHerbe: { value: 1 }, uPhare: { value: new THREE.Vector3(0, -999, 0) }, uPhareD: { value: new THREE.Vector3(0, 0, 1) }, uPhareI: { value: 0 }, uTapis: { value: new THREE.Vector3(0, 0, 40) } };
Object.assign(U, passage.uniforms);
export const BRUIT = /* glsl */`
float h21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }`;
// Le même bruit, lu dans une texture : un sol en lit des dizaines par pixel, et le hachage prenait un quart du temps de l'image. Remplie avec les valeurs de h21, les grandes taches ne bougent donc pas ; elle se répète tous les 256 pas
const BRUIT_TEX = BRUIT.replace(/float vn\(.*$/, 'uniform highp sampler2D tBruit;\nfloat vn(vec2 p){ vec2 i=floor(p), f=p-i; f=f*f*(3.-2.*f); return textureLod(tBruit, (i+f+0.5)/256., 0.).r; }');
{ const N = 256, d = new Uint16Array(N * N), fr = v => v - Math.floor(v);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = fr(i * 0.1031), y = fr(j * 0.1031), k = x * (y + 33.33) + y * (x + 33.33) + x * (x + 33.33); d[j * N + i] = THREE.DataUtils.toHalfFloat(fr((x + k + y + k) * (x + k))); }
  const t = new THREE.DataTexture(d, N, N, THREE.RedFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; U.tBruit = { value: t }; }
const lin = h => { const c = new THREE.Color(h); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };
// couleur de l'herbe : prés tendres en bas, alpage doré puis ras en altitude ; la même pour le sol et les brins
export const HERBE = `
vec3 herbe(vec2 p, float h){ float a = vn(p*0.021 + 4.), b = vn(p*0.083 + 9.), c = vn(p*0.4);
  vec3 bas = mix(${lin('#6d8f45')}, ${lin('#9ab25c')}, a*0.65 + b*0.35); bas = mix(bas, ${lin('#b9bd72')}, smoothstep(0.6, 0.85, b)*0.55);
  vec3 alp = mix(${lin('#879a54')}, ${lin('#b8b473')}, b*0.6 + a*0.4); alp = mix(alp, ${lin('#a09a6c')}, smoothstep(205., 300., h));
  return mix(bas, alp, smoothstep(105., 205., h + (a - 0.5)*70.))*(0.88 + 0.24*c); }`;
const VENT = (a) => /* glsl */`
  { vec3 ip = vec3(0.);
  #ifdef USE_INSTANCING
    ip = instanceMatrix[3].xyz;
  #endif
  float hh = max(transformed.y, 0.), ph = ip.x*0.21 + ip.z*0.17, gust = 0.55 + 0.45*sin(dot(ip.xz, vec2(0.05, 0.03)) - uT*1.3);
  transformed.x += (sin(uT*1.1+ph)*0.6 + sin(uT*2.3+ph*1.7+transformed.x*0.8)*0.4 + 0.5)*gust*hh*${a}*uVent; transformed.z += cos(uT*0.9+ph*1.3)*0.5*hh*${a}*uVent;
  transformed += normal*sin(uT*3.7 + dot(transformed, vec3(3.1,2.3,1.7)))*0.03*uVent; }`;
// o : vent, fnorm (normale des cartes telle quelle), rev (trame de transparence devant le joueur), neige (dépôt sur le dessus), sol (terrain), proc (rondins, bardeaux…)
// les ombres portées s'estompent au bord de leur zone au lieu de s'arrêter net
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/return shadow;(?=\s*\}[\s\S]*vec2 cubeToUV)/, 'vec2 bo = abs(shadowCoord.xy - 0.5)*2.; return mix(shadow, 1., smoothstep(0.78, 1., max(bo.x, bo.y)));');
// lod : fondu tramé entre deux niveaux de détail, chacun ayant sa plage de distances (mat.plage : début et fin d'entrée, début et fin de sortie) ; retrait [a, b, max] : l'objet rapetisse avant sa distance limite a + b × taille.
// Distance au joueur, ou à la caméra si elle est plus proche : zoomer ne change donc presque rien au décor
const PRES = 'min(distance(instanceMatrix[3].xyz, uPied), distance(instanceMatrix[3].xyz, uCam))';
export function patch(mat, o = {}) {
  mat.onBeforeCompile = sh => {
    for (const k in U) sh.uniforms[k] = U[k];
    const arb = o.rev && o.vent;   // arbre ou buisson : s'efface d'un bloc, selon la distance de son pied
    sh.vertexShader = 'uniform float uT, uVent; varying vec3 vW; varying float vD;\n' + (arb ? 'varying float vArb;\n' : '') + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (o.vent ? VENT(o.vent.toFixed(4)) : ''))
      .replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 w4 = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          w4 = instanceMatrix * w4;
        #endif
        vW = (modelMatrix * w4).xyz; vD = -mvPosition.z; }` + (arb ? `\n#ifdef USE_INSTANCING\n vArb = -(viewMatrix * vec4(instanceMatrix[3].xyz + vec3(0., 2., 0.), 1.)).z;\n#else\n vArb = 1e4;\n#endif` : ''));
    if (o.tapis) sh.vertexShader = ('uniform vec3 uTapis; uniform float uHerbe; varying vec3 vRac;\n' + sh.vertexShader).replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec3 ra = instanceMatrix[3].xyz; vRac = ra; transformed *= uHerbe*smoothstep(uTapis.z, uTapis.z*0.72, distance(ra.xz, uTapis.xy)); }').replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);').replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalize((viewMatrix*vec4(0., 1., 0., 0.)).xyz);');
    if (o.tapis) sh.vertexShader = COUCHE_TETE + sh.vertexShader.replace('#include <project_vertex>', COUCHE_CORPS + '#include <project_vertex>');
    if (o.lod || o.retrait) sh.vertexShader = 'uniform vec3 uCam, uPied;\n' + sh.vertexShader;
    if (o.lod) { sh.uniforms.uPlage = mat.plage; sh.vertexShader = 'uniform vec4 uPlage; varying float vEnt, vSor;\n' + sh.vertexShader.replace('#include <project_vertex>', `vEnt = 1.; vSor = 0.;
      #ifdef USE_INSTANCING
      { vec3 ra = instanceMatrix[3].xyz; float di = ${PRES}, ha = fract(sin(dot(ra.xz, vec2(12.9898, 78.233)))*43758.5453); vec2 la = (uPlage.yw - uPlage.xz)*0.3, de = mix(uPlage.xz, uPlage.yw - la, ha); vEnt = uPlage.y > 0. ? smoothstep(de.x, de.x + la.x, di) : 1.; vSor = smoothstep(de.y, de.y + la.y, di); if (vEnt <= 0. || vSor >= 1.) transformed *= 0.; }
      #endif
      #include <project_vertex>`); }
    if (o.retrait) sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      { float fe = min(${o.retrait[0].toFixed(1)} + ${o.retrait[1].toFixed(1)}*length(instanceMatrix[0].xyz), ${o.retrait[2].toFixed(1)}); transformed *= smoothstep(fe, fe*0.78, ${PRES}); }
      #endif`);
    if (o.sol) sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);');
    let f = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { vec2 wu = (vW.xz + .5)/uMonde; float om = texture2D(tOmbre, wu).r;
        float nq = vn(vW.xz*0.012 + vec2(uT*0.018, uT*0.009))*0.65 + vn(vW.xz*0.031 + 3.1 + uT*0.013)*0.35; om *= 1. - uNuage*smoothstep(0.42, 0.68, nq);
        reflectedLight.directDiffuse *= om;
        #ifdef SOL
          reflectedLight.directDiffuse += glint * om * uSoleilC;
        #endif
      }`);
    f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (uNuit > 0.) { float la = texture2D(tA, (vW.xz + .5)/uMonde).a; totalEmissiveRadiance += diffuseColor.rgb * vec3(1., 0.66, 0.34) * la * uNuit * 0.6 * ${o.sol ? '1.' : '0.8'}; }
      if (uPhareI > 0.) { vec3 lp = vW - uPhare; float dp = length(lp); totalEmissiveRadiance += diffuseColor.rgb*vec3(1., 0.93, 0.8)*uPhareI*smoothstep(0.80, 0.97, dot(lp/dp, uPhareD))*1.5/(1. + dp*dp*0.006)*smoothstep(0.6, 2.2, dp); }`);
    if (o.mousse) f = f.replace('#include <emissivemap_fragment>', `{ vec3 wn = normalize((vec4(normal, 0.) * viewMatrix).xyz); float nz = vn(vW.xz*2.1 + vW.y)*0.6 + vn(vW.xz*6.7)*0.4, fo = texture2D(tN, (vW.xz + .5)/uMonde).a; float s = smoothstep(0.72, 1.05, wn.y + (nz - 0.5)*0.7 + fo*0.35 - smoothstep(120., 210., vW.y)*0.5); diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#5f7a34')}*(0.75 + 0.5*nz), s*0.9); diffuseColor.rgb *= 1. - uMouille*0.3; }\n#include <emissivemap_fragment>`);
    if (o.lum) f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb*' + o.lum.toFixed(2) + '*(1. - uNuit*0.6);');
    if (o.rev) f = f.replace('void main() {', `void main() {
      { vec2 dq = gl_FragCoord.xy - uJoueur.xy; dq.y *= 0.82; float q = length(dq), k = 0., pr = max(uJoueur.z*0.52, 0.02);
        ${o.rev === 2 ? '' : 'if (q < uRev && vD < uJoueur.z - 0.35) k = smoothstep(1., 0.5, q/uRev);'}   // 2 : seulement tout près de la caméra
        k = max(k, ${arb ? '1. - min(smoothstep(pr*0.3, pr*0.5, vD), smoothstep(pr*0.78, pr*1.08, vArb))' : '1. - smoothstep(pr*0.68, pr, vD)'});   // tout près de la caméra : s'efface, sinon une branche ou un pylône traversé remplit l'écran
        if (k > 0.) { float b = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); if (b < k*1.01) discard; } }`);
    if (o.brin) f = f.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = herbe(vRac.xz, vRac.y)*mix(0.9, 1.85, vMapUv.y)*diffuseColor.r;').replace('void main() {', HERBE + '\nvarying vec3 vRac;\nvoid main() {');
    if (o.fnorm) f = f.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    if (o.proc) f = f.replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 fn = cross(dFdx(vW), dFdy(vW)); vec2 nh = fn.xz; float ln = length(nh), al = vW.x + vW.z; if (ln > 0.25*length(fn)) al = dot(vW.xz, vec2(-nh.y, nh.x)/ln);
        ${o.proc === 'rondins' ? `float r = fract(vW.y/0.3), row = floor(vW.y/0.3); diffuseColor.rgb *= (0.6 + 0.4*sin(r*3.1416))*(0.82 + 0.3*vn(vec2(al*2.5 + row*7.1, vW.y*30.)))*(0.9 + 0.2*h21(vec2(row, floor(al*0.4))))*mix(0.4, 1., smoothstep(0., 0.08, r)*smoothstep(1., 0.92, r));` : ''}
        ${o.proc === 'planches' ? `float u = al/0.22, ci = floor(u), cu = fract(u); diffuseColor.rgb *= (0.8 + 0.3*h21(vec2(ci, 3.)))*(0.86 + 0.24*vn(vec2(ci*3., vW.y*18.)))*mix(0.5, 1., smoothstep(0., 0.08, cu));` : ''}
        ${o.proc === 'pierre' ? `vec2 q = vec2(al, vW.y*1.6)*1.7, i = floor(q), g = fract(q); diffuseColor.rgb *= 0.72 + 0.4*h21(i + floor(q.y)*0.5) ; diffuseColor.rgb *= mix(0.6, 1., smoothstep(0., 0.1, min(min(g.x, 1.-g.x), min(g.y, 1.-g.y)))) * (0.88 + 0.2*vn(q*6.));` : ''}
        ${o.proc === 'bardeaux' ? `vec2 q = vec2(al*2.6, vW.y*4.2); float ra = floor(q.y); q.x += fract(ra*0.37)*3.; vec2 g = fract(q); diffuseColor.rgb *= (0.72 + 0.42*h21(vec2(floor(q.x), ra)))*mix(0.55, 1., smoothstep(0., 0.16, g.x))*mix(0.6, 1., smoothstep(0., 0.3, g.y))*(0.9 + 0.2*vn(vW.xz*0.8));` : ''}
        ${o.proc === 'terre' ? `float t = vn(vW.xz*1.4)*0.5 + vn(vW.xz*5.3 + vW.y*3.)*0.5; diffuseColor.rgb *= (0.8 + 0.4*t)*(1. - uMouille*0.42);` : ''}
        ${o.proc === 'crepi' ? `diffuseColor.rgb *= (0.9 + 0.12*vn(vec2(al, vW.y)*1.3) + 0.08*vn(vec2(al, vW.y)*9.))*(1. - uMouille*0.12);` : ''}
        ${o.proc === 'paves' ? `vec2 q = mat2(0.92, -0.39, 0.39, 0.92)*vW.xz*vec2(2.1, 3.1); q.x += floor(q.y)*0.5 + vn(vec2(floor(q.y), 1.))*0.3; vec2 i = floor(q), g = fract(q); float j = smoothstep(0., 0.13, min(min(g.x, 1. - g.x)*1.4, min(g.y, 1. - g.y))), lo = smoothstep(25., 70., vD); diffuseColor.rgb *= mix((0.8 + 0.34*h21(i))*mix(0.56, 1., j)*(0.9 + 0.2*vn(q*2.3)), 0.9 + 0.14*(vn(vW.xz*0.9) - 0.5), lo)*(0.92 + 0.16*vn(vW.xz*0.35))*(1. - uMouille*0.3);` : ''}
        ${o.proc === 'bassin' ? `float w = vn(vW.xz*5. + vec2(uT*0.7, uT*0.4))*0.6 + vn(vW.xz*11. - uT*vec2(0.9, 1.1) + vW.y*4.)*0.4; diffuseColor.rgb *= 0.78 + 0.6*smoothstep(0.3, 0.85, w);` : ''}
        ${o.proc === 'roche' ? `float g = vn(vW.xz*4. + vW.y*2.3)*0.55 + vn(vW.zy*9. - vW.x*2.1)*0.45; diffuseColor.rgb *= 0.78 + g*0.44;` : ''} }`);
    if (o.depot) { // neige, boue ou poussière déposée sur un personnage : une quantité par pièce, dessinée avec un bruit fixé à la pièce
      sh.vertexShader = ('attribute vec2 aDep; varying vec2 vDep; varying vec3 vLo;\n' + sh.vertexShader).replace('#include <begin_vertex>', '#include <begin_vertex>\nvDep = aDep; vLo = position*vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)) + instanceMatrix[0].w;');
      f = f.replace('void main() {', 'varying vec2 vDep; varying vec3 vLo;\nvoid main() {').replace('#include <emissivemap_fragment>', `if (vDep.x + vDep.y > 0.01) { float na = vn(vLo.xy*15. + vLo.z*11.), nb = vn(vLo.zy*47. + vLo.x*37.), nz = na*0.62 + nb*0.38; diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#a8916c')}*(0.85 + 0.3*nb), vDep.y*(0.35 + 0.5*na)); float s = smoothstep(1.02 - vDep.x*0.85, 1.12 - vDep.x*0.85, nz); diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#5a4029')}*(0.75 + 0.5*nb), s*0.92); }\n#include <emissivemap_fragment>`); }
    if (o.lod) f = 'varying float vEnt, vSor;\n' + f.replace('void main() {', 'void main() { if (vEnt < 1. || vSor > 0.) { float b = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); if (b >= vEnt || b < vSor) discard; }');
    if (o.sol) f = solGLSL(f);
    sh.fragmentShader = (o.sol ? '#define SOL\n' : '') + `uniform float uT, uNuage, uNuit, uMouille, uRev, uPhareI; uniform vec2 uMonde; uniform vec3 uSoleil, uSoleilC, uCiel, uJoueur, uCam, uPhare, uPhareD; uniform sampler2D tA, tN, tG, tOmbre; varying vec3 vW; varying float vD;\n` + (arb ? 'varying float vArb;\n' : '') + BRUIT_TEX + '\n' + f;
  };
  mat.customProgramCacheKey = () => 'p' + JSON.stringify(o); return mat;
}
// ── terrain : herbe, sentier de terre, sous-bois, roche, fond des lacs ; la normale vient d'une texture (indépendante du niveau de détail)
function solGLSL(f) {
  return f.replace('void main() {', `${HERBE}
    vec3 glint = vec3(0.); vec4 gA, gN, gG; float gRoc, gTer, gEau, gBoi, gMur, gPar, gHum; vec2 gGal = vec2(0.);
    float crev(vec2 p){ vec2 i = floor(p), g = fract(p); float d1 = 8., d2 = 8.; for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++){ vec2 o = vec2(x,y), c = o + vec2(h21(i+o), h21(i+o+7.7)) - g; float d = dot(c,c); if (d<d1){d2=d1;d1=d;} else if (d<d2) d2=d; } return sqrt(d2)-sqrt(d1); }
    // une couche de galets par-dessus la précédente : k par mètre, part des cases occupées ; n reçoit la pente du galet
    vec3 galets(vec2 p, float k, float part, vec3 fond, inout vec2 n){ p *= k; vec2 i = floor(p), g = p - i; float m = 9., id = 0.; vec2 v = vec2(0.); for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++){ vec2 o = vec2(x,y), q = i + o; vec4 r = fract(sin(dot(q, vec2(127.1, 311.7)) + vec4(0., 1.7, 3.1, 4.9))*43758.5453); if (r.w > part) continue; float a = r.z; vec2 c = o + .22 + .56*r.xy - g; float t = a*6.28, ct = cos(t), st = sin(t); c = vec2(c.x*ct + c.y*st, (c.y*ct - c.x*st)*(1.1 + a*.7))/(.62 + .42*fract(a*37.7)); float d = dot(c, c); if (d < m){ m = d; id = a; c.y /= 1.1 + a*.7; v = vec2(c.x*ct - c.y*st, c.x*st + c.y*ct); } }
      float b = smoothstep(.36, .29, m), h = 1. - m*2.6; vec3 c = mix(vec3(.17, .17, .155), vec3(.52, .49, .41), fract(id*7.3)); c = mix(c, c*vec3(1.16, .88, .72), step(.78, id)); c = mix(c, vec3(.66, .64, .58), step(.95, id)); n = mix(n, -v*1.5, b); return mix(fond*mix(1., .55, smoothstep(.75, .3, m)), c*(.62 + .46*h), b); }
    // sur une paroi, le bruit se lit dans le plan vertical, sinon il s'étire de haut en bas
    float mur(float s, float k){ return mix(vn(vec2(vW.x, vW.y)*s + k), vn(vec2(vW.z, vW.y)*s + k + 5.), gMur); }
    float mur3(vec3 p){ vec2 a = mix(p.xy, p.zy, step(.5, gMur)); float f = vn(a*vec2(.55, .32) + 9.), j = abs(vn(a*vec2(.9, .22) + 3.) - .5), b = vn(vec2(p.y*1.5 + vn(p.xz*.11)*3., .5)), c = vn(vec2(p.y*4.2 + vn(p.xz*.2)*3., 7.)); return f*.5 + smoothstep(0., .09, j)*.24 + smoothstep(.35, .6, b)*.34 + c*.12 + vn(a*2.6)*.16; }
    float hSol(vec2 p, float det){   // micro-relief : mottes d'herbe, terre tassée au milieu du sentier, plus rugueuse sur les bords
      float r = (1. - gTer)*(vn(p*1.7)*0.09 + vn(p*5.1)*0.05*det); if (gTer > 0.01) { float l = texture2D(tA, (p + .5)/uMonde).r; r += gTer*(vn(p*1.1)*0.04 + vn(p*6.3)*0.03*det*(0.5 + smoothstep(0.2, 1.2, abs(l))) - 0.05*exp(-l*l*5.)); } return r; }
    void main() { gA = texture2D(tA, (vW.xz + .5)/uMonde); gN = texture2D(tN, (vW.xz + .5)/uMonde); gG = texture2D(tG, (vW.xz + .5)/uMonde); gBoi = gN.a; { float nb = vn(vW.xz*1.9)*0.6 + vn(vW.xz*5.7)*0.4; gTer = smoothstep(0.3, 0.62, gA.g + (nb - 0.5)*0.42); gEau = gA.b; }`)
    .replace('#include <map_fragment>', `
      vec3 nB; nB.xz = gN.rg; nB.y = sqrt(max(0.05, 1. - dot(gN.rg, gN.rg)));
      float pen = length(gN.rg)/nB.y, det = 1. - smoothstep(35., 90., vD);
      gMur = smoothstep(.35, .65, nB.x*nB.x/max(1e-4, dot(nB.xz, nB.xz))); gPar = smoothstep(.95, 1.7, pen); float n1 = vn(vW.xz*0.05 + 11.), n2 = vn(vW.xz*0.31 + vW.y*0.4), n3 = vn(vec2(vW.x + vW.z, vW.y*3.)*0.5), n4 = vn(vW.xz*2.7), n5 = vn(vW.xz*8.3); if (gPar > 0.) { n4 = mix(n4, mur(2.7, 0.), gPar); n5 = mix(n5, mur(8.3, 2.), gPar); }
      gRoc = smoothstep(0.92, 1.1, pen + (n1 - 0.5)*0.4 + (n2 - 0.5)*0.42 + (n3 - 0.5)*0.22 + smoothstep(225., 330., vW.y)*0.3)*(1. - gTer);
      vec3 pre = herbe(vW.xz, vW.y); pre *= mix(1., 0.72 + 0.5*vn(vW.xz*vec2(7., 3.1)), det*0.7);
      float fl = smoothstep(0.62, 0.8, vn(vW.xz*0.13 + 21.))*step(0.9, h21(floor(vW.xz*3.1)))*smoothstep(0.42, 0.2, length(fract(vW.xz*3.1) - 0.5)); vec3 fc = mix(mix(${lin('#f4efe0')}, ${lin('#f0c63a')}, step(0.5, h21(floor(vW.xz*3.1) + 5.))), ${lin('#9a78c8')}, step(0.72, h21(floor(vW.xz*0.09))));
      pre = mix(pre, fc, fl*0.8*(1. - gBoi)*smoothstep(30., 55., vD));                                                              // semis de fleurs
      vec3 bois = mix(${lin('#5c4a2c')}, ${lin('#4c6a2c')}, smoothstep(0.35, 0.7, n2*0.6 + n1*0.4)); bois *= 0.8 + 0.4*n4;   // litière et mousse
      pre = mix(pre, bois, smoothstep(0.12, 0.62, gBoi + (n2 - 0.5)*0.3)*0.9); pre *= 1. - gBoi*vec3(0.34, 0.3, 0.36);
      pre *= 1. - smoothstep(0.02, 0.6, gN.b)*0.16;
      float he = smoothstep(196., 300., vW.y + (n1 - 0.5)*70. + (n2 - 0.5)*40.); vec3 ebou = mix(${lin('#8d877c')}, ${lin('#6e6963')}, n4)*(0.8 + 0.4*n5); pre = mix(pre, ebou, he*smoothstep(0.35, 0.65, n2*0.5 + n4*0.3 + he*0.35));   // éboulis d'altitude
      float ro = smoothstep(1.4, 0.2, abs(gA.r)); vec3 ter = mix(${lin('#a58a68')}, ${lin('#8a6f52')}, n2*0.6 + n1*0.4); ter = mix(ter, ${lin('#c2a981')}, ro*0.55); ter = mix(ter, ${lin('#ada38f')}, smoothstep(150., 260., vW.y + (n1 - 0.5)*50.)*0.75);
      ter *= (0.84 + 0.3*n4)*(0.9 + 0.2*n5*det); ter = mix(ter, ${lin('#b9ab95')}, det*smoothstep(0.80, 0.9, vn(vW.xz*4.6 + 3.))*0.28); ter *= 1. - gBoi*vec3(0.26, 0.28, 0.3);
      gRoc = max(gRoc, gG.r*smoothstep(0.5, 0.85, pen + (n2 - 0.5)*0.4)); gRoc = max(gRoc, gG.b*smoothstep(0.38, 0.62, pen*0.35 + n1*0.35 + n2*0.5)*smoothstep(13., 3., gG.g)*0.9*(1. - gTer)); gRoc = max(gRoc, gG.a*smoothstep(12. - n1*7., 5. - n1*5., gG.g + n2*3.)*(1. - gTer));   // blocs de granit et dalles lisses au bord de l'eau
      float str = vn(vec2(vW.y*1.7 + n1*4., (vW.x - vW.z)*0.07)); vec3 roc = mix(${lin('#6b6560')}, ${lin('#a39a8c')}, str*0.6 + n2*0.4); roc *= 0.78 + 0.45*vn(vW.xz*3.1 + vW.y*2.); roc = mix(roc, ${lin('#8f8a4e')}, smoothstep(0.66, 0.8, vn(vW.xz*0.9 + vW.y))*0.4);
      { float ha = vW.y + n1*2.2 + (vW.x*0.05 - vW.z*0.03), b1 = vn(vec2(ha*0.9, 3.)), b2 = vn(vec2(ha*3.3, (vW.x - vW.z)*0.05)), fi = smoothstep(0.10, 0.02, abs(vn(vec2((vW.x + vW.z)*0.35, vW.y*0.07)) - 0.5)); vec3 cal = mix(mix(vec3(0.4508, 0.3813, 0.2502), vec3(0.7454, 0.6724, 0.5089), b1), vec3(0.5271, 0.2747, 0.1119), smoothstep(0.62, 0.82, b2)*0.45); cal *= (0.72 + 0.4*b2)*(1. - fi*0.35)*(0.85 + 0.3*n5); cal = mix(cal, vec3(0.1590, 0.1746, 0.1384), smoothstep(0.55, 0.8, vn(vec2((vW.x - vW.z)*0.5, vW.y*0.12)))*0.5); cal = mix(cal, vec3(0.1095, 0.1946, 0.0331), smoothstep(0.62, 0.78, n2*0.5 + n4*0.5)*smoothstep(2.2, 0.9, pen)*0.75);   // calcaire en bancs, coulures sombres, mousse sur les replats
        roc = mix(roc, cal, gG.r); vec3 gr = mix(vec3(0.2122, 0.2232, 0.2346), vec3(0.4564, 0.4621, 0.4342), n2*0.5 + n4*0.35)*(0.75 + 0.45*n5); gr = mix(gr, vec3(0.3763, 0.2747, 0.1500), smoothstep(0.7, 0.85, n2)*0.4); roc = mix(roc, gr, gG.b); vec3 da = mix(vec3(0.3968, 0.3613, 0.2961), vec3(0.6240, 0.5647, 0.4452), vn(vW.xz*0.22 + 3.)*0.7 + n4*0.3); da *= 1. - 0.42*smoothstep(0.12, 0.02, abs(vn(vW.xz*vec2(0.3, 0.12)) - 0.5)); roc = mix(roc, da, gG.a); }
      float nev = smoothstep(0.5, 0.56, vn(vW.xz*0.035 + 60.)*0.6 + vn(vW.xz*0.12)*0.2 + smoothstep(255., 345., vW.y)*0.22 + clamp(gN.b, -0.2, 0.6)*0.35 - nB.z*0.22)*smoothstep(238., 262., vW.y)*(1. - gTer);   // névés dans les creux au nord
      diffuseColor.rgb = mix(mix(pre, ter, gTer), roc, gRoc); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.84, 0.9)*(0.92 + 0.1*n4), nev);
      // bord de l'eau : par endroits l'herbe descend jusqu'à l'eau, ailleurs une grève de galets de trois tailles ; terre nue à la limite de l'herbe, mousse en haut, pierre sombre et luisante en bas
      float ber = 1. - max(gG.a*0.85, gRoc*0.8), gre = smoothstep(0.36, 0.66, vn(vW.xz*0.055 + 40.)*0.7 + n1*0.3), lim = mix(0.0, 0.52, gre), riv = smoothstep(-lim - 0.16, -lim + 0.14, gEau + (n4 - 0.5)*0.26 + (n2 - 0.5)*0.34 + (n5 - 0.5)*0.12);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(0.66, 0.86, 0.6), smoothstep(5., 0.6, gG.g + n2*2.)*(1. - gTer)*(1. - gRoc)*(1. - riv)*0.8);   // herbe plus grasse près de l'eau
      if (riv > 0.004) {
        vec3 sab = mix(${lin('#a0937a')}, ${lin('#6f6350')}, n4*0.6 + n2*0.4)*(0.8 + 0.4*n5), gal = sab; float mel = vn(vW.xz*0.42 + 9.)*0.65 + n4*0.35;
        if (det > 0.02 && gEau < 1.3) { vec2 ny = vec2(0.); gal = sab*0.9; if (vD < 42. && gEau < .7) gal = mix(gal, galets(vW.xz, 7.5, 0.95, sab, ny), smoothstep(42., 26., vD)); gal = galets(vW.xz + 31., 3.1, 0.8, gal, ny); float pg = smoothstep(0.42, 0.62, mel)*0.62; if (pg > .01) gal = galets(vW.xz + 77., 1.45, pg, gal, ny); gGal = ny*det*riv*ber; }
        vec3 gra = mix(sab*0.92, gal, det*(0.35 + 0.65*smoothstep(0.24, 0.42, mel)));
        gra = mix(gra, mix(${lin('#4d5c26')}, ${lin('#7d8a3a')}, n5), smoothstep(0.5, 0.68, n2*0.55 + n4*0.45)*smoothstep(-0.12, -0.4, gEau)*0.7);   // mousse
        float lis = smoothstep(0.35, 0.75, riv); vec3 hum = mix(${lin('#5a4730')}, ${lin('#3f3524')}, n4)*(0.8 + 0.4*n5);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(hum, gra, lis), smoothstep(0.02, 0.4, riv)*ber);
      }
      gHum = smoothstep(-0.13 - n2*0.16 - n4*0.06, -0.03, gEau); diffuseColor.rgb = mix(diffuseColor.rgb, pow(diffuseColor.rgb, vec3(1.12))*0.56, gHum); diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#1f4038')}*0.7, smoothstep(0.7, 4., gEau));
      float fla = uMouille*smoothstep(0.55, 0.72, vn(vW.xz*0.55 + 30.)*0.7 + n4*0.15 + clamp(gN.b, -0.3, 0.5)*0.5 + (1. - smoothstep(0.02, 0.2, pen))*0.12)*gTer;   // flaques
      diffuseColor.rgb *= 1. - uMouille*mix(0.2, 0.46, gTer); diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#4a3a28')}, fla*0.7);
      vec3 vv = normalize(uCam - vW); float fr = pow(1. - max(dot(vv, nB), 0.), 3.);`)
    .replace('#include <normal_fragment_begin>', `
      float faceDirection = 1.; vec3 nW = nB;
      { float e = 0.12 + vD*0.004, h0 = hSol(vW.xz, det); vec2 g2 = vec2(hSol(vW.xz + vec2(e, 0.), det) - h0, hSol(vW.xz + vec2(0., e), det) - h0)/e * (1. - smoothstep(60., 260., vD)*0.8)*(1. - nev*0.7)*(1. - fla);
        if (gRoc > 0.) { float r0 = vn(vW.xz*0.9 + vW.y) + crev(vW.xz*0.35)*0.6; g2 += gRoc*vec2(vn((vW.xz + vec2(e,0.))*0.9 + vW.y) + crev((vW.xz + vec2(e,0.))*0.35)*0.6 - r0, vn((vW.xz + vec2(0.,e))*0.9 + vW.y) + crev((vW.xz + vec2(0.,e))*0.35)*0.6 - r0)/e*0.9; }
        g2 += gGal; nW = normalize(vec3(nB.x - g2.x*(1. - gPar), nB.y, nB.z - g2.y*(1. - gPar)));
        float pa = gPar*gRoc*(1. - smoothstep(70., 200., vD)); if (pa > .01) { vec2 th = vec2(-nB.z, nB.x)/max(1e-3, length(nB.xz)); float ee = .07 + vD*.004, a0 = mur3(vW), ah = mur3(vW + vec3(th.x, 0., th.y)*ee) - a0, av = mur3(vW + vec3(0., ee, 0.)) - a0; nW = normalize(nW - (vec3(th.x, 0., th.y)*ah + vec3(0., 1., 0.)*av)/ee*.55*pa); diffuseColor.rgb *= mix(1., .62 + .62*a0, pa*.8); } }
      vec3 normal = normalize((viewMatrix*vec4(nW, 0.)).xyz); vec3 nonPerturbedNormal = normal;
      { vec3 hv = normalize(vv + uSoleil); float sp = max(dot(nW, hv), 0.); glint = vec3(pow(sp, 40.)*0.09*uMouille*(0.4 + gTer) + pow(sp, 160.)*0.5*fla + pow(sp, 14.)*0.03*nev + (pow(sp, 30.)*0.10 + pow(sp, 120.)*0.22)*gHum*(1. - smoothstep(0., .12, gEau))*det); }`)
    .replace('#include <normal_fragment_maps>', '')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uCiel*(fr*0.5 + 0.12)*fla;');
}
export const lam = (o = {}, p = {}) => patch(new THREE.MeshLambertMaterial({ vertexColors: true, ...o }), p);

// ── post-traitement
const post = new THREE.Scene(), pcam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; post.add(quad);
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', V3 = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) }), C = () => ({ value: new THREE.Color() }), F = (v = 0) => ({ value: v });
export const G = { uCreux: creuxUniform(), tCol: F(null), tDepth: F(null), res: { value: new THREE.Vector2() }, near: F(1), far: F(1500), invPV: { value: new THREE.Matrix4() }, cam: V3(), uT: U.uT, sunD: U.uSoleil, sunC: C(), zenith: C(), horizon: C(), brume: C(), brumeD: F(0.001), nappeY: F(-50), nappeA: F(0), nappeD: F(45), nuages: F(0.3), etoiles: F(0), lune: V3(0, 1, 0),
  expo: F(1), contraste: F(1), sat: F(1), tOmb: V3(), tHaut: V3(), bloom: F(0.3), trait: F(0.5), vig: F(0.25), jr: F(0), jp: { value: new THREE.Vector2() } };
const grade = new THREE.ShaderMaterial({ uniforms: G, vertexShader: VS, depthTest: false, depthWrite: false, fragmentShader: /* glsl */`
  ${CREUX_TETE} uniform sampler2D tCol, tDepth; uniform vec2 res, jp; uniform float near, far, uT, brumeD, nappeY, nappeA, nappeD, nuages, etoiles, expo, contraste, sat, bloom, trait, vig, jr; uniform mat4 invPV; uniform vec3 cam, sunD, sunC, zenith, horizon, brume, tOmb, tHaut, lune; varying vec2 vUv;
  ${BRUIT}
  float lin(float d){ float z = d*2.-1.; return 2.*near*far/(far+near-z*(far-near)); }
  vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0., 1.); }
  float crete(float a, float k, float s){ return (vn(vec2(a*3.*k + s, s))*0.6 + vn(vec2(a*8.*k + s, 4.))*0.28 + vn(vec2(a*21.*k, s))*0.12); }
  vec3 ciel(vec3 d){
    float y = max(d.y, 0.); vec3 c = mix(horizon, zenith, pow(smoothstep(0., 0.5, y), 0.7)); float s = max(dot(d, sunD), 0.);
    if (etoiles > 0.) { vec3 sp = d*80., ce = floor(sp), fr = fract(sp) - 0.5; vec2 ck = ce.xy + ce.z*vec2(17.31, 41.7); float hs = h21(ck), st = step(0.982, hs)*smoothstep(0.2, 0., length(fr)); c += vec3(0.85, 0.9, 1.)*st*etoiles*(0.6 + 0.4*sin(uT*2. + hs*60.))*smoothstep(0.05, 0.2, d.y);
      float m = dot(d, lune); c += vec3(0.9, 0.93, 1.)*(smoothstep(0.9994, 0.9996, m)*0.9 + pow(max(m, 0.), 300.)*0.12)*etoiles; }
    c += sunC*(smoothstep(0.9993, 0.9997, s)*2.5 + pow(s, 260.)*0.35 + pow(s, 14.)*0.1);
    vec2 q = d.xz/(y + 0.14)*1.5 + vec2(uT*0.006, uT*0.002); float k = vn(q)*0.55 + vn(q*2.3)*0.3 + vn(q*5.1)*0.15, cl = smoothstep(0.66 - nuages*0.4, 0.9 - nuages*0.25, k)*smoothstep(0.01, 0.2, y); c = mix(c, mix(horizon, vec3(1.)*max(max(horizon.r, horizon.g), horizon.b), 0.4)*(0.85 + 0.3*s), cl*(0.45 + nuages*0.45)*(1. - etoiles*0.6));
    float a = atan(d.x, d.z);                                        // chaînes lointaines
    for (int i = 0; i < 3; i++) { float fi = float(i), h = 0.115 - fi*0.034 + (cam.y - 200.)*-0.00006; float r = crete(a, 1. + fi*0.5, 7.3 + fi*13.7)*(0.17 - fi*0.03) + h - 0.115; r = mix(r, -0.2, smoothstep(0.1, 0.75 - fi*0.12, d.z/max(1e-3, length(d.xz))));   /* au sud, la mer */ float e = smoothstep(r + 0.0015, r - 0.0015, d.y);
      vec3 mc = mix(mix(zenith*0.7 + sunC*0.03, horizon, 0.62 - fi*0.17), horizon, smoothstep(r - 0.01, r - 0.11, d.y)); mc += sunC*0.05*smoothstep(0.35, 0.65, crete(a*3., 2., fi)); c = mix(c, mc, e); }
    return c; }
  void main(){
    vec2 p = 1./res; vec3 c = texture2D(tCol, vUv).rgb; float dz = texture2D(tDepth, vUv).r;
    vec4 h = invPV*vec4(vUv*2.-1., min(dz, 0.99999)*2.-1., 1.); vec3 w = h.xyz/h.w, rd = w - cam; float L = length(rd); rd /= L;
    if (dz >= 0.99999) { c = ciel(rd); L = 2600.; }
    else {
      float sec = texture2D(tCol, vUv).a; sec *= sec; c *= mix(1., creux(tDepth, vUv, res, near, far), sec);   // sec : 1 hors de l'eau, moins sous une eau opaque
      if (trait > 0.) { float d = lin(dz), e = max(max(lin(texture2D(tDepth, vUv+vec2(p.x,0)).r), lin(texture2D(tDepth, vUv-vec2(p.x,0)).r)), max(lin(texture2D(tDepth, vUv+vec2(0,p.y)).r), lin(texture2D(tDepth, vUv-vec2(0,p.y)).r))) - d; c *= 1. - sec*trait*0.42*smoothstep(0.018, 0.07, e/d)*smoothstep(400., 120., d); }
      float f = 1. - exp(-pow(L*brumeD, 1.5)); vec3 fc = mix(brume, horizon, 0.3) + sunC*pow(max(dot(rd, sunD), 0.), 6.)*0.09; c = mix(c, fc, f);
    }
    if (nappeA > 0.) { // mer de nuages : densité exponentielle sous une altitude, intégrée le long du rayon à partir de nappeD : autour du bateau, l'air reste clair
      float b = 0.075, k = rd.y*b, l0 = min(L, nappeD), l = L - l0, i0 = exp(-clamp((cam.y + rd.y*l0 - nappeY)*b, -4., 30.)), t = abs(k) < 1e-4 ? l : (1. - exp(-clamp(k*l, -30., 30.)))/k; float on = vn((cam.xz + rd.xz*min(L, 600.))*0.018 + uT*0.03); float f = 1. - exp(-nappeA*i0*max(t, 0.)*(0.6 + on*0.8)*0.02); if (dz >= 0.99999 && rd.y > 0.) f *= 0.8; c = mix(c, mix(brume, horizon, 0.45)*1.06 + sunC*0.05, clamp(f, 0., 1.)); }
    if (bloom > 0.) { vec3 s = vec3(0.); for (int i=0;i<8;i++){ float a = float(i)*0.785, r = i%2==0 ? 2.5 : 6.; s += max(texture2D(tCol, vUv + vec2(cos(a), sin(a))*p*r).rgb - 1.05, 0.); } c += min(s/8., 1.5)*bloom; }
    c = aces(c*expo); c = mix(c*12.92, 1.055*pow(c, vec3(1./2.4))-0.055, step(0.0031308, c)); float l = dot(c, vec3(.299,.587,.114)); c += tOmb*(1.-l)*(1.-l) + tHaut*l*l; c = (c-0.5)*contraste + 0.5; l = dot(c, vec3(.299,.587,.114)); c = mix(vec3(l), c, sat);
    vec2 q = vUv - 0.5; c *= 1. - vig*dot(q,q)*1.5; c += (h21(gl_FragCoord.xy + fract(uT)*61.) - 0.5)/255.;
    gl_FragColor = vec4(clamp(c, 0., 1.), 1.); }` });
const flou = new THREE.ShaderMaterial({ uniforms: { t: F(null), dir: { value: new THREE.Vector2() } }, vertexShader: VS, depthTest: false, depthWrite: false, fragmentShader: `uniform sampler2D t; uniform vec2 dir; varying vec2 vUv; void main(){ vec3 s = vec3(0.); float w = 0.; for (int i=-4;i<=4;i++){ float f = float(i), g = exp(-f*f*0.11); s += texture2D(t, vUv + dir*f).rgb*g; w += g; } gl_FragColor = vec4(s/w, 1.); }` });
const fin = new THREE.ShaderMaterial({ uniforms: { t: F(null), b: F(null), foyer: F(0.45), bande: F(0.24), tilt: F(1) }, vertexShader: VS, depthTest: false, depthWrite: false, fragmentShader: `uniform sampler2D t, b; uniform float foyer, bande, tilt; varying vec2 vUv; void main(){ float k = smoothstep(bande, bande + 0.3, abs(vUv.y - foyer))*tilt; gl_FragColor = vec4(mix(texture2D(t, vUv).rgb, texture2D(b, vUv).rgb, k), 1.); }` });
export const FIN = fin.uniforms;
let RT = null; export const Q = { creux: 0.5, k: 1, msaa: 2, tilt: 1, dpr: Math.min(window.devicePixelRatio || 1, 2), w: 0, h: 0 };
export function dimensionner() {
  const W = Math.max(64, innerWidth), H = Math.max(64, innerHeight), k = Q.dpr * Q.k * Math.min(1, Math.sqrt(2.2e6 / (W * H * Q.dpr * Q.dpr))), w = Math.round(W * k), h = Math.round(H * k);   // au plus 2,2 millions de pixels : la fluidité d'abord
  if (RT && RT.w === w && RT.h === h && RT.m === Q.msaa) return;
  if (RT) { RT.s.depthTexture.dispose(); RT.s.dispose(); RT.a.dispose(); RT.b.dispose(); RT.c.dispose(); }
  const o = { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }, dt = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
  RT = { w, h, m: Q.msaa, s: new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, samples: Q.msaa, depthTexture: dt }), a: new THREE.WebGLRenderTarget(w, h, o), b: new THREE.WebGLRenderTarget(w >> 1, h >> 1, o), c: new THREE.WebGLRenderTarget(w >> 1, h >> 1, o) };
  renderer.setSize(w, h, false); Q.w = w; Q.h = h; camera.aspect = W / H; camera.updateProjectionMatrix();
}
const passe = (m, rt) => { quad.material = m; renderer.setRenderTarget(rt); renderer.render(post, pcam); };
// reflets des lacs, coupés quand la qualité est réduite
export let reflets = null; const brR = new THREE.Color();
export function rendre() {
  dimensionner(); renderer.info.reset(); camera.updateMatrixWorld(); U.uCam.value.copy(camera.position);
  (reflets ||= creerReflets({ renderer, scene, camera, lacs: LACS.map(L => L.mer ? { ...L, bord: p => Math.max(0, bordMer(p.x, p.z)) } : L), portee: 260, joueur: U.uJoueur })).rendre(!!Q.msaa, RT.w, RT.h, brR.copy(G.brume.value).lerp(G.horizon.value, 0.3), 1 - Math.exp(-Math.pow(500 * G.brumeD.value, 1.5)));
  renderer.setRenderTarget(RT.s); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, camera);
  G.tCol.value = RT.s.texture; G.tDepth.value = RT.s.depthTexture; G.res.value.set(RT.w, RT.h); G.near.value = camera.near; G.far.value = camera.far; G.invPV.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); G.cam.value.copy(camera.position); reglerCreux(G.uCreux, camera.fov, Q.msaa ? Q.creux : 0);   // qualité réduite : sans ombre de contact
  passe(grade, RT.a); const u = flou.uniforms, r = 1.05 * RT.h / 400;
  if (Q.tilt > 0) { u.t.value = RT.a.texture; u.dir.value.set(r / RT.w, 0); passe(flou, RT.b); u.t.value = RT.b.texture; u.dir.value.set(0, r / RT.h); passe(flou, RT.c); }
  FIN.t.value = RT.a.texture; FIN.b.value = RT.c.texture; FIN.tilt.value = Q.tilt; passe(fin, null);
}
// vue de loin : les ombres couvrent une zone plus large
// portée des ombres selon le recul de la caméra (m), par petits crans et avec du jeu : l'ancien passage d'un coup de 62 à 125 m se voyait sur tous les arbres
const CRANS = [62, 80, 102, 130], SEUIL = [0, 50, 64, 82];
export function porteeOmbres(d) { let n = cran; while (n < 3 && d > SEUIL[n + 1]) n++; while (n && d < SEUIL[n] * 0.86) n--; if (n === cran) return; cran = n; SH = CRANS[n]; Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, far: SH * 1.9 + 145 }); sun.shadow.camera.updateProjectionMatrix(); }
// ombres calées sur la grille de la shadow map : pas de scintillement quand la caméra avance
const lr = new THREE.Vector3(), lu = new THREE.Vector3(), tg = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
export function calerOmbres(c) {
  const tx = 2 * SH / sun.shadow.mapSize.x; lr.crossVectors(UP, sunDir).normalize(); lu.crossVectors(sunDir, lr).normalize(); const a = Math.round(c.dot(lr) / tx) * tx, b = Math.round(c.dot(lu) / tx) * tx, d = c.dot(sunDir);
  tg.copy(lr).multiplyScalar(a).addScaledVector(lu, b).addScaledVector(sunDir, d); sun.target.position.copy(tg); sun.position.copy(tg).addScaledVector(sunDir, SH + 72); sun.target.updateMatrixWorld(); sun.updateMatrixWorld(); renderer.shadowMap.needsUpdate = true;
}
