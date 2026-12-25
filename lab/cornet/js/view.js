// Rendu : la caméra est à l'aplomb de l'écran, z = 0 coïncide exactement avec la vitre.
import * as THREE from '../vendor/three.module.min.js';
import { COMMUN } from './glsl.js?v=1';
import { PAR_ID as STY } from './styles.js?v=1';
import { PAR_ID as TAB, couleurDe, varianteDe } from './tables.js?v=1';
import { geometrie } from './geo.js?v=1';
import { atlas } from './faces.js?v=1';

const C = h => new THREE.Color(h);
const px1 = (r, g, b) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t; };
// uniformes partagés par tous les dés et la table
const U = { uT: { value: 0 }, uTab: { value: px1(90, 80, 70) }, uRes: { value: new THREE.Vector2(1, 1) }, uPx: { value: 1 }, uPix: { value: .06 }, uS: { value: new THREE.Vector2(6.5, 14) }, uSM: { value: new THREE.Matrix4() }, uTr: { value: px1(0, 0, 0) }, uRip: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 0, -99, 0)) } };

let R, scene, cam, soleil, env, table, composite, rtPix, rtK, rtN, W = 1, H = 1, dpr = 1, ppcm = 60, D = 26, courant = null;
export const dims = () => ({ W, H, ppcm, D });
let invisible;

export function init(canvas) {
  R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.toneMapping = THREE.NoToneMapping;
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(30, 1, 8, 60);
  // studio : une grande boîte à lumière en haut à gauche, un liseré à droite, un sol sombre
  const st = new THREE.Scene(), boite = (w, h, x, y, z, i, t = '#fff') => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: C(t).multiplyScalar(i), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); st.add(m); };
  st.add(new THREE.Mesh(new THREE.SphereGeometry(30, 24, 12), new THREE.MeshBasicMaterial({ color: C('#8d8b88').multiplyScalar(.62), side: 1 })));
  boite(9, 9, -7, 9, 14, 7, '#fff4e4'); boite(3, 16, 15, -3, 7, 3.4, '#dfeaff'); boite(14, 4, 2, -15, 6, 1.5); boite(5, 5, 6, 10, 15, 2.4);
  const pm = new THREE.PMREMGenerator(R); env = pm.fromScene(st, .015).texture; scene.environment = env;
  soleil = new THREE.DirectionalLight('#fff6ea', 2.1); soleil.castShadow = true; soleil.position.set(-7, 9.5, 17);
  soleil.shadow.mapSize.set(1536, 1536); soleil.shadow.bias = -.0012; soleil.shadow.normalBias = .02;
  scene.add(soleil, soleil.target);
  invisible = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  composite = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { t: { value: null }, z: { value: null }, n: { value: new THREE.Vector2() } }, transparent: false,
    vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `varying vec2 v; uniform sampler2D t,z; uniform vec2 n; void main(){ ivec2 i=ivec2(v*n); vec4 c=texelFetch(t,i,0); float d=texelFetch(z,i,0).r; vec3 k=c.rgb;
      if(c.a<.5){ k=vec3(.012,.008,.02); d=1.; ivec2 m=ivec2(n)-1; for(int a=0;a<4;a++){ ivec2 o=a==0?ivec2(1,0):a==1?ivec2(-1,0):a==2?ivec2(0,1):ivec2(0,-1); ivec2 q=clamp(i+o,ivec2(0),m); if(texelFetch(t,q,0).a>.5)d=min(d,texelFetch(z,q,0).r); } if(d>=1.)discard; }
      gl_FragDepth=d; gl_FragColor=vec4(k,1.); #include <colorspace_fragment>
    }`.replace('#include', '\n#include') }));
  composite.frustumCulled = false; composite.renderOrder = 5; composite.visible = false; scene.add(composite);
  return R;
}

export function taille(w, h, d, p) {
  W = w; H = h; dpr = d; ppcm = p; R.setPixelRatio(d); R.setSize(w, h, false);
  const sw = w / p, sh = h / p; D = Math.max(24, Math.max(sw, sh) * 1.75);
  cam.aspect = w / h; cam.fov = 2 * Math.atan(sh / 2 / D) * 180 / Math.PI; cam.near = D - 8; cam.far = D + 2; cam.position.set(0, 0, D); cam.updateProjectionMatrix();
  U.uS.value.set(sw, sh); U.uRes.value.set(w * d, h * d); U.uPx.value = d;
  const s = soleil.shadow.camera; s.left = -sw / 2 - 2; s.right = sw / 2 + 2; s.top = sh / 2 + 2; s.bottom = -sh / 2 - 2; s.near = 5; s.far = 42; s.updateProjectionMatrix();
  const nx = Math.round(w / 2.5 / 2) * 2, pix = w / nx, ny = Math.round(h / pix / 2) * 2; U.uPix.value = pix / p;
  rtPix?.dispose(); rtPix = new THREE.WebGLRenderTarget(nx, ny, { minFilter: 1003, magFilter: 1003, type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(nx, ny, THREE.UnsignedIntType) });
  composite.material.uniforms.t.value = rtPix.texture; composite.material.uniforms.z.value = rtPix.depthTexture; composite.material.uniforms.n.value.set(nx, ny);
  traces.regle(sw, sh);
  if (courant) changeTable(courant.id, courant.coul);
}

// ————————————————— Table
const plein = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); plein.frustumCulled = false;
const orto = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const cuisson = new Map();
const FIN0 = 'return litt;';
function matCuisson(T) {
  if (cuisson.has(T.id)) return cuisson.get(T.id);
  const m = new THREE.ShaderMaterial({
    uniforms: { uS: { value: new THREE.Vector2() }, uA: { value: C('#fff') }, uB: { value: C('#fff') }, uC: { value: C('#fff') }, uV: { value: 0 }, uPix: { value: .06 }, uM: { value: 0 }, uT: { value: .6 }, uBd: { value: new THREE.Vector2() } },
    vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `varying vec2 v; uniform vec2 uS; uniform vec3 uA,uB,uC; uniform float uV,uPix,uT; uniform vec2 uBd; uniform int uM; ${COMMUN}
      float bd(vec2 p){ return min(uS.x*.5-abs(p.x),min(uS.y*.5-uBd.x-p.y,p.y+uS.y*.5-uBd.y)); }
      float ombre(vec2 p){ return 1.; } ${T.pre || ''}
      void mat(vec2 p, inout vec3 col, inout float h, inout float r){ ${T.mat} }
      vec3 fin(vec2 p, vec3 K, vec3 litt, float sh){ ${T.fin || FIN0} }
      void main(){ vec2 p=(v-.5)*uS; vec3 col=vec3(0); float h=0.,r=1.; mat(p,col,h,r);
        if(uM==0){ gl_FragColor=vec4(col,r); return; }
        vec3 b; float x,y,z,e=.012; mat(p+vec2(e,0.),b,x,z); mat(p+vec2(0.,e),b,y,z); vec2 s=vec2(x-h,y-h)/e;
        if(uM==1){ gl_FragColor=vec4(s,h,1.); return; }
        vec3 n=normalize(vec3(-s,1.)); vec3 l=col*(.42+.66*max(0.,dot(n,normalize(vec3(-7.,9.5,17.))))); l=fin(p,col,l,1.); gl_FragColor=vec4(pow(clamp(l,0.,1.),vec3(1./2.2)),1.); }`,
  });
  cuisson.set(T.id, m); return m;
}
let marges = [0, 0]; export const cadreVisible = (h, b) => { marges = [h, b]; };
function regle(m, T, coul, sw, sh, mg = [0, 0]) { m.uniforms.uBd.value.set(...mg); const c = couleurDe(T, coul), u = m.uniforms; u.uS.value.set(sw, sh); u.uA.value.set(c.a); u.uB.value.set(c.b); u.uC.value.set(c.c || c.b); u.uV.value = varianteDe(T, coul); u.uPix.value = U.uPix.value; }
function passe(m, rt) { plein.material = m; const o = R.getRenderTarget(); R.setRenderTarget(rt); const a = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false; R.render(plein, orto); R.shadowMap.autoUpdate = a; R.setRenderTarget(o); }

export function changeTable(id, coul) {
  const T = TAB[id] || TAB.feutre; courant = { id: T.id, coul };
  const m = matCuisson(T), k = Math.min(dpr, 2.5), w = Math.round(W * k), h = Math.round(H * k), sw = W / ppcm, sh = H / ppcm; regle(m, T, coul, sw, sh, marges);
  if (!rtK || rtK.width !== w || rtK.height !== h) {
    rtK?.dispose(); rtN?.dispose(); const o = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    rtK = new THREE.WebGLRenderTarget(w, h, o); rtN = new THREE.WebGLRenderTarget(w, h, o);
  }
  m.uniforms.uM.value = 0; passe(m, rtK); m.uniforms.uM.value = 1; passe(m, rtN);
  U.uTab.value = rtK.texture;
  if (table) { scene.remove(table); table.geometry.dispose(); table.material.dispose(); }
  const M = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: T.poli ? .8 : .42 });
  M.defines = { ...M.defines }; if (T.trace) M.defines.TRACE = 1; if (T.eau) M.defines.EAU = 1;
  M.customProgramCacheKey = () => 'table-' + T.id;
  const c = couleurDe(T, coul);
  M.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uK: { value: rtK.texture }, uN: { value: rtN.texture }, uS: U.uS, uT: U.uT, uPix: U.uPix, uSM: U.uSM, uTr: U.uTr, uRip: U.uRip, uV: { value: varianteDe(T, coul) }, uA: { value: C(c.a) }, uB: { value: C(c.b) }, uC: { value: C(c.c || c.b) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPt=position.xy;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vPt; uniform sampler2D uK,uN,uTr; uniform vec2 uS; uniform float uT,uPix,uV; uniform mat4 uSM; uniform vec3 uA,uB,uC; uniform vec4 uRip[12]; ${COMMUN}
        vec3 K; vec2 pente; float rug;
        #ifdef TRACE
        void trait(vec2 p, inout vec3 col, inout float h){ vec4 t=texture2D(uTr,p/uS+.5); float TR=t.r, TB=t.g*(1.-t.r); ${T.trait || ''} }
        #endif
        #ifdef EAU
        vec2 onde(vec2 p){ vec2 g=vec2(0.); for(int i=0;i<5;i++){ float f=float(i),a=f*2.1+.4; vec2 d=vec2(cos(a),sin(a)); g+=d*cos(dot(p,d)*(1.3+f*.7)+uT*(1.1+f*.35)+f*4.)*.035; }
          for(int i=0;i<12;i++){ vec4 r=uRip[i]; float t=uT-r.z; if(t>2.6||t<0.)continue; vec2 v=p-r.xy; float d=length(v)+.001,x=d-t*4.2; g+=v/d*sin(x*7.)*exp(-x*x*2.2)*r.w*exp(-t*1.7)*.75; } return g; }
        #endif`)
      .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>
        float ombre(vec2 p){ return getShadow(directionalShadowMap[0],directionalLightShadows[0].shadowMapSize,directionalLightShadows[0].shadowBias,directionalLightShadows[0].shadowRadius,uSM*vec4(p,0.,1.)); }
        ${T.pre || ''}
        vec3 fin(vec2 p, vec3 K, vec3 litt, float sh){ ${T.fin || FIN0} }`)
      .replace('#include <map_fragment>', `vec2 uvt=vPt/uS+.5; float eclat=0.; vec4 nn=texture2D(uN,uvt); pente=nn.xy;
        #ifdef EAU
        pente=onde(vPt); uvt+=pente*.05; vec2 ca=vPt+pente*1.6; float w1=abs(sin(ca.x*2.3+1.7*sin(ca.y*1.6+uT*.8))+sin(ca.y*2.6-uT*.6+1.4*sin(ca.x*1.9)))*.5; eclat=pow(1.-w1,7.);
        #endif
        vec4 kk=texture2D(uK,uvt); K=kk.rgb; rug=kk.a;
        #ifdef EAU
        K+=uC*eclat*.24;
        #endif
        #ifdef TRACE
        { float a=0.,b=0.,c=0.; vec3 z=K,o=K; float e=.045; trait(vPt,K,a); trait(vPt+vec2(e,0.),z,b); trait(vPt+vec2(0.,e),o,c); pente+=vec2(b-a,c-a)/e; }
        #endif
        diffuseColor.rgb=K;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rug;')
      .replace('#include <normal_fragment_maps>', 'normal=normalize(vec3(-pente,1.));')
      .replace('#include <opaque_fragment>', `outgoingLight=fin(vPt,K,outgoingLight,ombre(vPt));\n#include <opaque_fragment>`);
  };
  table = new THREE.Mesh(new THREE.PlaneGeometry(sw * 1.02, sh * 1.02), M); table.receiveShadow = true; scene.add(table);
  soleil.intensity = T.sombre ? 1.2 : 2.3; soleil.shadow.radius = T.plat ? 1.6 : 4.2;
  traces.efface(); return T;
}
// Les vignettes sont rendues dans un coin du canevas principal puis copiées aussitôt : à appeler avant dessine(), dans la même image.
function coin(w, h, f) {
  const cc = R.getClearColor(new THREE.Color()), ca = R.getClearAlpha(), a = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false;
  R.setClearColor(0, 0); R.setViewport(0, 0, w / dpr, h / dpr); R.clear(); f(); R.setViewport(0, 0, W, H); R.setClearColor(cc, ca); R.shadowMap.autoUpdate = a;
  const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(R.domElement, 0, R.domElement.height - h, w, h, 0, 0, w, h); return c;
}
export function vignetteTable(id, coul, w, h) {
  const T = TAB[id], m = matCuisson(T); regle(m, T, coul, 6.4, 6.4 * h / w); m.uniforms.uPix.value = .1; m.uniforms.uM.value = 2;
  return coin(w, h, () => { plein.material = m; R.render(plein, orto); });
}

// Empreintes (sable, neige) : rouge = creux, vert = bourrelet
export const traces = {
  c: document.createElement('canvas'), k: 26, sw: 1, sh: 1, sale: false,
  regle(sw, sh) { this.sw = sw; this.sh = sh; this.c.width = Math.ceil(sw * this.k); this.c.height = Math.ceil(sh * this.k); this.x = this.c.getContext('2d'); U.uTr.value.dispose(); U.uTr.value = new THREE.CanvasTexture(this.c); this.efface(); },
  efface() { this.x.globalCompositeOperation = 'source-over'; this.x.fillStyle = '#000'; this.x.fillRect(0, 0, this.c.width, this.c.height); U.uTr.value.needsUpdate = true; },
  estompe(a) { this.x.globalCompositeOperation = 'source-over'; this.x.fillStyle = `rgba(0,0,0,${a})`; this.x.fillRect(0, 0, this.c.width, this.c.height); this.sale = true; },
  marque(px, py, r, f) {
    const x = (px / this.sw + .5) * this.c.width, y = (.5 - py / this.sh) * this.c.height, q = r * this.k, X = this.x; X.globalCompositeOperation = 'lighten';
    let g = X.createRadialGradient(x, y, q * .75, x, y, q * 1.7); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(.4, `rgba(0,${200 * f | 0},0,1)`); g.addColorStop(1, 'rgba(0,0,0,1)'); X.fillStyle = g; X.fillRect(x - q * 1.7, y - q * 1.7, q * 3.4, q * 3.4);
    g = X.createRadialGradient(x, y, q * .45, x, y, q * 1.15); g.addColorStop(0, `rgba(${255 * f | 0},0,0,1)`); g.addColorStop(1, 'rgba(0,0,0,1)'); X.fillStyle = g; X.fillRect(x - q * 1.2, y - q * 1.2, q * 2.4, q * 2.4); this.sale = true;
  },
  envoie() { if (this.sale) { U.uTr.value.needsUpdate = true; this.sale = false; } },
};
let ir = 0;
export function ride(x, y, f) { U.uRip.value[ir].set(x, y, U.uT.value, f); ir = (ir + 1) % 12; }

// ————————————————— Dés
const geos = new Map();
function geoThree(g, cle) {
  if (geos.has(cle)) return geos.get(cle);
  const b = new THREE.BufferGeometry(), a = (n, k) => new THREE.BufferAttribute(n, k);
  b.setAttribute('position', a(g.position, 3)); b.setAttribute('normal', a(g.normal, 3)); b.setAttribute('uv', a(g.uv, 2)); b.setAttribute('aE', a(g.edge, 1)); b.setAttribute('aF', a(g.face, 1)); b.computeBoundingSphere();
  geos.set(cle, b); return b;
}
export const geoDe = (n, sty) => geometrie(n, STY[sty].arrondi);

const encres = new Map();
function textureFaces(type, sty) { // une seule texture par couple dé + style
  const S = STY[sty], cle = JSON.stringify([type.n, type.faces, sty]);
  let e = encres.get(cle);
  if (!e) {
    if (encres.size > 40) for (const [k, v] of encres) if (!v.n) { v.t.dispose(); encres.delete(k); }
    const t = new THREE.CanvasTexture(atlas(type.faces, geoDe(type.n, sty), S.look, Math.min(210, ppcm * dpr * 1.15)));
    t.premultiplyAlpha = true; t.anisotropy = 4; encres.set(cle, e = { t, n: 0 });
  }
  return e;
}
function matiere(S, coul, tex) {
  const k = S.coul[coul] || S.coul[0];
  const M = S.brillant ? new THREE.MeshPhysicalMaterial({ clearcoat: S.id === 'gelee' || S.id === 'glacon' ? 1 : .7, clearcoatRoughness: .06 }) : new THREE.MeshStandardMaterial();
  M.envMapIntensity = S.env || .85; M.defines = { ...M.defines }; if (S.mou) M.defines.MOU = 1;
  M.customProgramCacheKey = () => 'de-' + S.id;
  const u = { uAt: { value: tex }, uA: { value: C(k.a) }, uB: { value: C(k.b) }, uI: { value: C(k.i) }, uW: { value: new THREE.Vector4(0, 0, 1, 0) }, uT: U.uT, uTab: U.uTab, uRes: U.uRes, uPx: U.uPx };
  M.userData.u = u;
  M.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aE,aF; varying vec3 vP,vN; varying float vE,vF; varying vec2 vUA; uniform vec4 uW;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vP=position; vN=normal; vE=aE; vF=aF; vUA=uv;
        #ifdef MOU
        { vec3 a=uW.xyz; float d=dot(transformed,a); transformed+=a*d*uW.w-(transformed-a*d)*uW.w*.5; }
        #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vP,vN; varying float vE,vF; varying vec2 vUA; uniform sampler2D uAt,uTab; uniform vec3 uA,uB,uI; uniform float uT,uPx; uniform vec2 uRes; ${COMMUN}
        struct Surf{ vec3 col; float rough; float metal; float h; vec3 emit; };
        vec3 N; float L,LB,LO,F,EA; vec3 EM; Surf s;
        vec3 refr(float k){ return texture2D(uTab,clamp(gl_FragCoord.xy/uRes-N.xy*k,.002,.998)).rgb; }
        void surf(){ ${S.surf} }
        vec3 fin(vec3 litt, vec3 NW){ ${S.fin || 'return litt;'} }
        vec3 bosse(vec3 n, float h){ vec3 X=dFdx(-vViewPosition),Y=dFdy(-vViewPosition); vec2 d=clamp(vec2(dFdx(h),dFdy(h)),-.03,.03); vec3 a=cross(Y,n),b=cross(n,X); float t=dot(X,a); vec3 g=sign(t)*(d.x*a+d.y*b); return normalize(abs(t)*n-g); }`)
      .replace('#include <map_fragment>', `N=normalize(vNormal); F=floor(vF+.5); { vec4 t=texture2D(uAt,vUA); vec3 q=t.a>.004?t.rgb/t.a:vec3(1.,0.,1.); float m=step(.86,q.r)*step(q.g,.2)*step(.86,q.b); L=t.a*m; EA=t.a*(1.-m); EM=pow(q,vec3(2.2)); LB=texture2D(uAt,vUA,2.6).a; LO=clamp(texture2D(uAt,vUA,3.8).a*1.7,0.,1.); }
        s.col=uA; s.rough=.6; s.metal=0.; s.h=0.; s.emit=vec3(0.); surf(); s.col=mix(s.col,EM,EA); s.metal*=1.-EA; s.emit*=1.-EA; diffuseColor.rgb=s.col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=s.rough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=s.metal;')
      .replace('#include <normal_fragment_maps>', S.fin ? '' : 'normal=bosse(normal,s.h);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance=s.emit;')
      .replace('#include <opaque_fragment>', `${S.fin ? 'outgoingLight=mix(fin(outgoingLight,N),EM,EA);' : ''}\n#include <opaque_fragment>`);
  };
  return M;
}
const contours = new Map();
function matContour([coul, e]) {
  const k = coul + e; if (contours.has(k)) return contours.get(k);
  const m = new THREE.MeshBasicMaterial({ color: coul, side: THREE.BackSide }); m.customProgramCacheKey = () => 'contour';
  m.onBeforeCompile = s => { s.uniforms.ep = { value: e }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float ep;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed+=normalize(position)*ep*1.25;'); };
  contours.set(k, m); return m;
}
let halo;
function texHalo() { if (halo) return halo; const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 8, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(.35, 'rgba(255,255,255,.28)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return halo = new THREE.CanvasTexture(c); }

export function creeMesh(type, sty, coul, k = 1) {
  const S = STY[sty], g = geoDe(type.n, sty), e = textureFaces(type, sty), M = matiere(S, coul, e.t), grp = new THREE.Group(); e.n++;
  const m = new THREE.Mesh(geoThree(g, type.n + '|' + S.arrondi), M); m.castShadow = !S.lueur; grp.add(m); grp.scale.setScalar(k);
  if (S.contour && !S.pixel) { const c0 = S.coul[coul] || S.coul[0], sombre = S.id === 'encre' ? c0.i : S.contour[0]; const o = new THREE.Mesh(m.geometry, matContour([sombre, S.contour[1]])); grp.add(o); }
  grp.userData = { m, M, e, S, pixel: !!S.pixel };
  if (S.lueur) { const h = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: texHalo(), color: C((S.coul[coul] || S.coul[0]).a), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .8 })); h.scale.setScalar(g.rayon * k * 4.4); grp.userData.halo = h; }
  return grp;
}
export function montre(g) { scene.add(g); if (g.userData.halo) scene.add(g.userData.halo); if (g.userData.pixel) g.userData.m.material = invisible; }
export function cache(g) { scene.remove(g); if (g.userData.halo) { scene.remove(g.userData.halo); g.userData.halo.geometry.dispose(); g.userData.halo.material.dispose(); } if (g.userData.anneau) scene.remove(g.userData.anneau); g.userData.M.dispose(); g.userData.e.n--; }

let matA, matB;
export function anneau(g, on, r) { // dé gardé : double cercle, visible sur toutes les tables
  if (g.userData.anneau) { scene.remove(g.userData.anneau); g.userData.anneau.children.forEach(c => c.geometry.dispose()); g.userData.anneau = null; }
  if (!on) return;
  matA = matA || new THREE.MeshBasicMaterial({ color: '#0b0b0d' }); matB = matB || new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const a = new THREE.Group(); const f = new THREE.Mesh(new THREE.RingGeometry(r * 1.02, r * 1.02 + .17, 64), matA), b = new THREE.Mesh(new THREE.RingGeometry(r * 1.02 + .045, r * 1.02 + .125, 64), matB); f.position.z = .02; b.position.z = .03; a.add(f, b); g.userData.anneau = a; scene.add(a);
}

export function dessine(t, groupes) {
  U.uT.value = t; let pix = false;
  for (const g of groupes) {
    const u = g.userData; if (u.pixel) pix = true;
    if (u.halo) u.halo.position.set(g.position.x, g.position.y, .04);
    if (u.anneau) u.anneau.position.set(g.position.x, g.position.y, 0);
  }
  traces.envoie(); soleil.updateMatrixWorld(); soleil.target.updateMatrixWorld();
  composite.visible = false;
  if (pix) {
    const vis = []; for (const o of scene.children) { if (o.isLight) continue; vis.push([o, o.visible]); o.visible = !!o.userData.pixel; if (o.visible) o.userData.m.material = o.userData.M; }
    R.shadowMap.autoUpdate = false; const cc = R.getClearColor(new THREE.Color()), ca = R.getClearAlpha(); R.setClearColor(0, 0); R.setRenderTarget(rtPix); R.clear(); R.render(scene, cam); R.setRenderTarget(null); R.setClearColor(cc, ca); R.shadowMap.autoUpdate = true;
    for (const [o, v] of vis) { o.visible = v; if (o.userData.pixel) o.userData.m.material = invisible; } composite.visible = true;
  }
  soleil.shadow.updateMatrices(soleil); U.uSM.value.copy(soleil.shadow.matrix);
  R.render(scene, cam);
}

// ————————————————— Vignettes et aperçu 3D (rendus à part, dans une petite scène)
let sc2, cam2, sol2, fond2;
function petite() {
  if (sc2) return; sc2 = new THREE.Scene(); sc2.environment = env; const l = new THREE.DirectionalLight('#fff6ea', 2.3); l.position.set(-7, 9.5, 17); sc2.add(l); cam2 = new THREE.PerspectiveCamera(22, 1, 1, 30);
  const n = 64, b = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { const v = 190 + ((i % n >> 3) + (i / n >> 3)) % 2 * 40; b.set([v, v, v, 255], i * 4); } fond2 = new THREE.DataTexture(b, n, n); fond2.magFilter = fond2.minFilter = THREE.LinearFilter; fond2.needsUpdate = true;
}
// orientation : la face `slot` vers l'œil, légèrement tournée pour montrer le volume
export function pose(g, slot, rx = -.42, ry = .5) {
  const d = new THREE.Vector3(...g.slots[slot].dir), q = new THREE.Quaternion().setFromUnitVectors(d, new THREE.Vector3(0, 0, 1));
  const lab = g.labels[slot]?.[0], f = g.faces[slot]; // remet la marque droite
  let rz = 0; if (lab && f && g.labels[slot].length === 1) { const a = lab.a + Math.PI / 2, h = new THREE.Vector3(...[0, 1, 2].map(i => f.u[i] * Math.cos(a) + f.v[i] * Math.sin(a))).applyQuaternion(q); rz = Math.PI / 2 - Math.atan2(h.y, h.x); }
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rz)).multiply(q);
}
export function portrait(grp, w, q) {
  petite(); const u = grp.userData, pw = u.pixel ? 44 : w;
  const g = u.m.geometry.boundingSphere.radius * grp.scale.x; cam2.position.set(0, 0, g / Math.sin(11 * Math.PI / 180) * 1.05); cam2.near = .5; cam2.far = 40; cam2.updateProjectionMatrix();
  const sv = [U.uTab.value, U.uRes.value.clone(), U.uPx.value, u.m.material]; U.uTab.value = fond2; U.uRes.value.set(pw, pw); U.uPx.value = pw / 60; u.m.material = u.M; grp.quaternion.copy(q); grp.position.set(0, 0, 0); sc2.add(grp);
  const c = coin(pw, pw, () => R.render(sc2, cam2));
  sc2.remove(grp); u.m.material = sv[3]; U.uTab.value = sv[0]; U.uRes.value.copy(sv[1]); U.uPx.value = sv[2];
  if (!u.pixel) return c;
  const b = document.createElement('canvas'); b.width = b.height = w; const y = b.getContext('2d'); y.imageSmoothingEnabled = false; y.drawImage(c, 0, 0, w, w); return b;
}
export function vignetteDe(type, sty, coul, w = 120) {
  const m = creeMesh(type, sty, coul), g = geoDe(type.n, sty), slot = Math.max(0, g.slots.findIndex(s => s.value === (type.n === 6 ? 4 : type.n - 1)));
  const c = portrait(m, w, type.n === 4 ? new THREE.Quaternion().setFromEuler(new THREE.Euler(-.5, .35, 0)).multiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(...g.slots[3].dir), new THREE.Vector3(0, .25, 1).normalize())) : pose(g, slot)); m.userData.M.dispose(); m.userData.e.n--; return c;
}
export { THREE };
