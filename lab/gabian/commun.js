// Morceaux de shader partagés : bruit, houle, matières, lecture des cibles, contours, hachures.
import { GROTTES, ILES, LANTERNES } from './scene.js?v=2';
const FEUX = [...GROTTES.flatMap(g => [...(g.lampe[1] > 0 ? [g.lampe] : []), ...g.feux]), ...LANTERNES].map(l => l.map(v => v.toFixed(2)).join(','));   // lumières des grottes habitées, allumées jour et nuit
export const VOL = `vec2(${ILES[5].x.toFixed(1)}, ${ILES[5].z.toFixed(1)})`;   // le volcan : cendre, scories, lac turquoise
const JUN = `vec2(${ILES[9].x.toFixed(1)}, ${(ILES[9].z + 8).toFixed(1)})`;   // le lagon de la jungle, vert sombre
export const WAVES = /* glsl */`
float wv(vec2 p, float t){ return .17*sin(dot(p,vec2(.21,.13))+t*.9) + .11*sin(dot(p,vec2(-.17,.34))+t*1.25+1.) + .055*sin(dot(p,vec2(.72,.38))+t*1.9+2.) + .035*sin(dot(p,vec2(-.6,1.05))+t*2.5+.5); }
`;
export const waveJS = (x, z, t) => (.17 * Math.sin(x * .21 + z * .13 + t * .9) + .11 * Math.sin(x * -.17 + z * .34 + t * 1.25 + 1) + .055 * Math.sin(x * .72 + z * .38 + t * 1.9 + 2) + .035 * Math.sin(x * -.6 + z * 1.05 + t * 2.5 + .5)) * 1.5;

export const GV = /* glsl */`
precision highp float;
in vec3 aCol; in vec3 aInf; uniform float uT; out vec3 vC, vP, vN; out vec2 vU; flat out vec2 vI;
void main(){
  vec3 p = position, n = normal; float s = aInf.z; mat4 M = modelMatrix; float ph = 0.;
  #ifdef USE_INSTANCING
    M = modelMatrix * instanceMatrix; ph = float(gl_InstanceID) * 1.7;
  #endif
  if (s <= -7.) { float f = sin(uT * 5. + ph) * .5 + .2; p.y += (-s - 8.) * f * .7; }
  else if (s <= -3.) { p.y += sin(uT * 2.6 + sign(p.x) * 1.57 + p.z * .8) * (p.z + 1.2) * -.32; }
  else if (s < -.5) { p.x += sin(uT * 7. + ph + p.z * 5.) * .13 * (-s - 1.) * .7; }
  vec4 w = M * vec4(p, 1.);
  if (s > 0.) { float k = w.y < 0. ? 1. : .8; w.x += (sin(uT * .9 + w.x * .35 + w.z * .2) + .4 * sin(uT * 2.1 + w.z)) * s * k; w.z += sin(uT * .7 + w.x * .25) * s * .6 * k; }
  vP = w.xyz; vN = normalize(mat3(M) * n); vC = aCol; vU = uv; vI = aInf.xy;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const N3 = /* glsl */`
float h1(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z); }
`;
// couleur, numéro d'objet, normale, distance, lumière reçue, traits de détail
export const GF = /* glsl */`
precision highp float; precision highp int;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
in vec3 vC, vP, vN; in vec2 vU; flat in vec2 vI;
uniform vec3 uSun; uniform mat4 uSM; uniform highp sampler2D tSh; uniform float uT, uNight; uniform sampler2D tN;
${N3}
float ln(float x, float w){ float f = abs(fract(x + .5) - .5), fw = max(fwidth(x), 1e-5); return (1. - smoothstep(w, w + fw * 1.3, f)) * (1. - smoothstep(.2, .5, fw)); }
float shadow(vec3 p, vec3 n){ vec4 q = uSM * vec4(p + n * .12, 1.); vec3 s = q.xyz * .5 + .5; if (s.x<0.||s.y<0.||s.x>1.||s.y>1.||s.z>1.) return 1.; float r = 0.;
  for (int i = 0; i < 4; i++) { vec2 o = vec2(i & 1, i >> 1) - .5; r += step(s.z - .0012, texture(tSh, s.xy + o / 2048.).r); } return r * .25; }
void main(){
  vec3 V = cameraPosition - vP; float d = length(V); vec3 n = normalize(vN); if (dot(n, V) < 0.) n = -n;
  vec3 c = vC; float id = vI.x, m = vI.y, ink = 0., em = 0.; vec2 u = vU; int M = int(m + .5);
  float a = n3(vP * .35), b = n3(vP * 1.7 + 9.);
  if (M == 1) {   // relief : calcaire, sable, garrigue, fonds
    float sl = n.y + (b - .5) * .12, y = vP.y + (a - .5) * 1.2;
    float sed = (n3(vec3(vP.xz * .09, 3.)) * .7 + b * .3);
    bool vol = vC.r < .5, nord = vC.b > 1.2, jun = vC.g > 1.1, cim = !nord && vC.r < .85 && vC.b > .84; vec3 roc = nord ? vec3(.60,.62,.68) : jun ? vec3(.62,.60,.52) : vC;
    if (vol && y < -.4 && sl > .55 && vI.x != 7. && distance(vP.xz, ${VOL}) < 30.) { c = vec3(.86,.86,.66); id = 2.; }
    else if (y < -2.2 && sl > .7 && vI.x != 7.) { bool po = sed > .5; c = po ? vec3(.47,.56,.38) : vec3(.86,.81,.62); id = po ? 3. : 2.; ink = po ? step(.7, n3(vP * 5.)) * .5 : ln(vP.z * 1.1 + sin(vP.x * .6) * .5 + a * 2., .05) * .5 * step(.45, b); if (vol) c *= .66; }
    else if (sl < (vI.x == 7. ? .6 : .74)) { c = mix(vec3(.93,.89,.81), vec3(.83,.77,.68), step(.55, a)); c *= roc; if (y < 1.) c *= vec3(.86,.85,.82); bool glace = nord && vI.x == 7.; if (glace) c = mix(vec3(.60,.84,.95), vec3(.80,.94,.98), step(.5, a)); else if (nord && y > 15. && n3(vec3(vP.xz * .16, vP.y * .7)) > .54) { c = vec3(.94,.96,1.); id = 2.; } if (vol && vI.x != 7.) c = mix(c, vec3(.60,.33,.25), smoothstep(16., 46., y) * step(.42, n3(vec3(vP.xz * .06, vP.y * .13 + 5.))) * .85); if (jun && y > .6 && n3(vec3(vP.xz * .22, vP.y * .09)) > .5) c = mix(c, vec3(.34,.50,.28), .8); if (id != 2. || !nord) id = 4.;
      ink = ln(vP.y * .8 + a * 1.6 + b * .25, .06) * step(.42, n3(vec3(vP.xz * .5, vP.y * .2))) + ln((vP.x + vP.z) * .16 + b * .8, .02) * step(.62, a) * .8; }
    else if (y < 1.5 || vI.x == 7.) { c = vol ? vec3(.40,.37,.39) : nord ? (vI.x == 7. ? vec3(.86,.95,.98) : vec3(.62,.64,.67)) : jun && vI.x == 7. ? vec3(.62,.58,.46) : cim ? vec3(.80,.77,.68) : vec3(.95,.87,.68); id = 2.; ink = step(.86, n3(vP * 7.)) * .4 * step(d, 45.); }
    else { float g = n3(vec3(vP.xz * .07, 1.)) * .65 + b * .35; bool dry = g > .56; c = dry ? vec3(.83,.76,.47) : vec3(.66,.71,.42); c *= mix(vec3(1), vC, .35); id = dry ? 5. : 6.; if (vol) { float hh = y + (g - .5) * 26.; c = hh > 33. ? (dry ? vec3(.62,.38,.30) : vec3(.47,.36,.35)) : dry ? vec3(.47,.42,.41) : vec3(.60,.68,.38); if (hh > 33.) id = dry ? 8. : 9.; } if (jun) c = dry ? vec3(.47,.60,.29) : vec3(.32,.50,.27); if (cim) c = dry ? vec3(.74,.70,.54) : vec3(.60,.63,.50); bool neige = nord && y + (g - .5) * 30. > 11.; if (nord) c = neige ? vec3(.95,.97,1.) : dry ? vec3(.74,.66,.42) : vec3(.56,.64,.43); if (neige) id = 2.; vec2 q = vP.xz * 1.3; float r = h1(vec3(floor(q), 2.)); vec2 f = fract(q) - .5; ink = step(neige ? .95 : .72, r) * (1. - smoothstep(.03, .07, abs(f.x + f.y * .3 * sign(r - .86)))) * step(abs(f.y), .25) * (1. - smoothstep(25., 60., d)); }
  } else if (M == 2) { ink = step(.8, n3(vec3(floor(u * vec2(2.5, 5.)), id))) * ln(u.y * 2.5 + .5, .03) * .6; c *= .97 + .06 * step(.55, n3(vP * .9 + id)); }
  else if (M == 3) { ink = max(ln(u.x * 2.7, .07) * .9, ln(u.y * 1.6 + floor(u.x * 2.7) * .5, .04) * .5 * step(.4, h1(vec3(floor(u.x * 2.7), floor(u.y * 1.6), 1.)))); c *= .9 + .2 * h1(vec3(floor(u.x * 2.7 + .5), floor(u.y * 1.6), id)); }
  else if (M == 4) ink = ln(u.x * 5., .05) * .7;
  else if (M == 5) { float f = n3(vP * 2.1 + id); ink = (1. - smoothstep(.0, .035 + fwidth(f), abs(f - .55))) * (1. - smoothstep(.1, .25, fwidth(f))); c *= .88 + .22 * step(.5, f); }
  else if (M == 6) ink = ln(vP.y * 1.7 + b * 1.4, .04) * step(.55, a) * .8;
  else if (M == 7) ink = ln(u.x * 1.1, .02) * .8;
  else if (M == 8) { ink = max(ln(u.x * 1.4 + .5, .04), ln(u.y * 2., .04)); em = uNight * step(.3, h1(vec3(floor(id), 3., 1.))); }
  else if (M == 11) { float r = floor(u.y * 1.6); ink = max(ln(u.y * 1.6, .03), ln(u.x * .8 + r * .5, .02)) * .8; c *= .94 + .1 * h1(vec3(floor(u.x * .8 + r * .5 + .5), r, 2.)); }
  else if (M == 12) em = id == 1936. ? 1. : id == 1937. ? .84 : uNight;
  if (uNight > .5 && em < .5) { float e = 0.; for (int i = 0; i < 5; i++) { vec3 l = vec3(-7. + 12. * float(i) - (i == 4 ? 1. : 0.), 5.6, -4.4) - vP; float q = dot(l, l); e += (.35 + .65 * max(dot(n, l) / sqrt(q), 0.)) / (1. + q * .05); } em = min(e * 1.05, .8); }
  ${FEUX.map(f => `{ vec3 l = vec3(${f}) - vP; float q = dot(l, l); if (q < 230. && em < .85) em = max(em, min(.75, (.3 + .7 * max(dot(n, l) / sqrt(q), 0.)) * 1.1 / (1. + q * .035) * smoothstep(230., 90., q))); }`).join('\n  ')}
  float nl = dot(n, uSun), t = smoothstep(-.05, .55, nl) * shadow(vP, n);
  if (M == 7) t = max(t, .5);
  if (M == 13) t = .5 + .5 * step(.5, a);
  if (M == 9) { n = normalize(n + vec3(0, 1.4, 0)); t = .45 + .5 * smoothstep(-6.8, -5.8, vP.y + b); }
  if (vP.y < .05) { vec2 q = (vP.xz - uSun.xz * vP.y) * .5; float f = texture(tN, q * .13 + uT * .006).r + texture(tN, q * .17 - uT * .008 + .3).g; float k = 1. - smoothstep(.0, .055, abs(f - 1.)); t = t * .62 + k * .38 * step(.0, nl) * min(1., t + .3); }
  o0 = vec4(c, id); o1 = vec4(n, d); o2 = vec4(t, ink, m, em);
}`;

export const WV = /* glsl */`
precision highp float; uniform float uT; uniform vec3 uC; uniform sampler2D tMap; out vec3 vP; out vec4 vW;
${WAVES}
void main(){ vec2 p = position.xz + uC.xz; float sd = texture(tMap, (p - vec2(0., 35.)) / 1240. + .5).g; float am = 1.5 * mix(.12, 1., smoothstep(2., 34., sd)) * (1. - smoothstep(200., 600., length(position.xz)));
  float h = wv(p, uT) * am, e = .3; vW = vec4((wv(p - vec2(e,0), uT) - wv(p + vec2(e,0), uT)) * am / (2.*e), (wv(p - vec2(0,e), uT) - wv(p + vec2(0,e), uT)) * am / (2.*e), h, sd);
  vP = vec3(p.x, h, p.y); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`;
export const WF = `precision highp float; in vec3 vP; in vec4 vW; layout(location=0) out vec4 o; void main(){ o = vec4(vW.xyz, distance(vP, cameraPosition)); }`;

export const QV = `out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
const HEAD = /* glsl */`
precision highp float; precision highp int; in vec2 vUv;
uniform sampler2D gA, gB, gC, tMap, tN; uniform mat4 uIPV, uPV; uniform vec3 uCam, uSun, uSunC, uAmb, uSkyT, uSkyH, uDeep, uShal, uFog; uniform vec2 uRes; uniform float uT, uK, uNight, uDusk, uPx; uniform vec4 uBoat;
#define PX (1. / uRes)
#define UNDER (uCam.y < 0.)
vec3 ray(vec2 u){ vec4 p = uIPV * vec4(u * 2. - 1., .5, 1.); return normalize(p.xyz / p.w - uCam); }
float lum(vec3 c){ return dot(c, vec3(.3, .59, .11)); }
${N3}`;
// fusion : objets + eau + ciel → mêmes trois cibles, prêtes à être dessinées par chaque style
export const MERGE = /* glsl */`${HEAD}
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
uniform sampler2D tW;
vec3 lit(vec4 a, vec4 b, vec4 c){ return c.a > .85 ? vec3(1., .76, .36) : a.rgb * (uAmb * (.8 + .2 * b.y) + uSunC * c.r + vec3(1., .60, .26) * c.a); }
vec3 sky(vec3 d){ float e = max(d.y, 0.); vec3 c = mix(uSkyH, uSkyT, pow(smoothstep(0., .62, e), .7)); float s = max(dot(d, uSun), 0.); return c + uSunC * pow(s, 12.) * .28 * (1. - uNight * .7); }
// nuages : amas de boules à base plate, pour avoir des contours francs et une vraie face éclairée
vec4 cloud(vec3 d){ float az = atan(d.x, -d.z), el = asin(clamp(d.y, -1., 1.)); vec4 best = vec4(0); float bz = 0.;
  for (int l = 0; l < 2; l++) { float w = l == 0 ? .62 : .36, off = l == 0 ? 0. : 2.1; float A = az - .45 + uT * (l == 0 ? .0022 : .0012) + off; float ce = floor(A / w);
    for (int k = -1; k <= 1; k++) { float i = ce + float(k); float n = floor(6.2832 / w + .5); vec3 h = vec3(h1(vec3(i, l, 1)), h1(vec3(i, l, 2)), h1(vec3(i, l, 3))); if (h.x < (l == 0 ? .3 : .4)) continue;
      float base = l == 0 ? .17 + h.y * .24 : .045 + h.y * .05, sz = (l == 0 ? .085 : .04) * (.7 + .6 * h.z); vec2 c = vec2((i + .3 + .4 * h.z) * w, base);
      if (el < base - .002 + .004 * sin(A * 60.)) continue;
      for (int j = 0; j < 8; j++) { float f = float(j); vec3 q = vec3(h1(vec3(i, f, l)), h1(vec3(i, f, l + 5)), h1(vec3(i, f, l + 9))); vec2 pc = c + vec2((f / 7. * 2. - 1.) * sz * 1.6 + (q.x - .5) * sz * .3, q.y * sz * .75 * (1. - pow(abs(f / 7. * 2. - 1.), 2.))); float r = sz * (.55 + .3 * q.z) * (1. - .4 * abs(f / 7. * 2. - 1.));
        vec2 v = (vec2(A, el) - pc) / r; float rr = dot(v, v); if (rr < 1.) { float z = sqrt(1. - rr) * r + (l == 0 ? 1. : 0.) + q.x * .01; if (z > bz) { bz = z; best = vec4(v.x, v.y, sqrt(1. - rr), 210. + mod(i * 9. + f + float(l) * 77., 60.) * .01 + float(l)); } } } } }
  return best; }
vec4 skyAll(vec3 d, out vec3 n, out float tone, out float mt){ n = vec3(0, 0, 1); tone = .5; mt = 30.; vec3 c = sky(d); float id = 200.;
  vec3 sd = uDusk > .5 ? normalize(uSun * vec3(1, .55, 1)) : uSun; float s = dot(d, sd); float R = uNight > .5 ? .9990 : uDusk > .5 ? .9982 : .9993;
  if (s > R) { c = uNight > .5 ? vec3(.98, .96, .84) : uDusk > .5 ? vec3(1., .86, .55) : vec3(1., .98, .86); id = 205.; tone = 1.; mt = 32.; }
  vec4 k = cloud(d); if (k.w > 0.) { vec3 rt = normalize(vec3(-d.z, 0, d.x)); n = normalize(rt * k.x + vec3(0, 1, 0) * k.y - d * k.z); tone = smoothstep(-.35, .75, dot(n, normalize(uSun + vec3(0, .25, 0)))); mt = 31.; id = k.w; c = mix(mix(uSkyH, uSkyT, .35) * .95 + .02, mix(vec3(1), uSunC / max(uSunC.r, .01), .45) * mix(1., .42, uNight), .25 + .75 * tone); }
  return vec4(c, id); }
void main(){
  vec3 rd = ray(vUv); vec4 a = texture(gA, vUv), b = texture(gB, vUv), c = texture(gC, vUv), w = texture(tW, vUv);
  float dO = b.w > 0. ? b.w : 9e3, dW = w.w > 0. ? w.w : 9e5;
  if (dW < dO) {
    vec3 P = uCam + rd * dW, n = normalize(vec3(w.x, 1., w.y)); vec2 mp = texture(tMap, (P.xz - vec2(0., 35.)) / 1240. + .5).rg; vec2 r = P.xz - uBoat.xy; float al = dot(r, uBoat.zw), ac = abs(dot(r, vec2(-uBoat.w, uBoat.z)));
    // fines rides ajoutées à la houle
    float g = 1. / (1. + dW * .03); n = normalize(n + vec3(texture(tN, P.xz * .06 + uT * .012).r - .5, 0., texture(tN, P.xz * .07 - uT * .014).g - .5) * .5 * g);
    if (!UNDER) {
      float dep = max(w.z - mp.x, 0.), lac = 1. - smoothstep(24., 34., distance(P.xz, ${VOL})), ver = 1. - smoothstep(38., 74., distance(P.xz, ${JUN})); vec3 jour = min(uAmb + uSunC, 1.05), sh = mix(uShal, vec3(.30,.90,.74) * jour, lac), dp = mix(uDeep, vec3(.04,.60,.56) * jour, lac); sh = mix(sh, vec3(.42,.72,.50) * jour, ver); dp = mix(dp, vec3(.10,.38,.30) * jour, ver); vec2 ru = vUv + n.xz * vec2(1., .6) * .035 * min(dep * .5, 1.); vec4 a2 = texture(gA, ru), b2 = texture(gB, ru), c2 = texture(gC, ru); if (b2.w > 0. && b2.w < dW) { a2 = a; b2 = b; c2 = c; }
      float th = max(b2.w - dW, 0.); vec3 bed = lit(a2, b2, c2); float k = b2.w > 0. ? exp(-dep * .2 - th * .055) : 0.;
      vec3 wc = mix(dp, sh, exp(-dep * .17)); vec3 col = mix(wc, bed * mix(vec3(1), sh * 1.25, .55), k * mix(.8, .5, lac));
      float fr = .03 + .97 * pow(1. - max(dot(-rd, n), 0.), 5.); fr = clamp(fr, 0., 1.) * .62;
      vec3 R = reflect(rd, normalize(mix(vec3(0, 1, 0), n, .35))); R.y = abs(R.y) + .01; R = normalize(R); vec3 rc = sky(R); float s = 1.5; vec4 kk = cloud(R); if (kk.w > 0.) rc = mix(rc, vec3(1) * mix(1., .35, uNight), .6);
      if (dW < 220.) for (int i = 0; i < 26; i++) { vec3 q = P + R * s; vec4 cp = uPV * vec4(q, 1.); if (cp.w < 0.) break; vec2 su = cp.xy / cp.w * .5 + .5; if (su.x < 0. || su.x > 1. || su.y > 1. || su.y < 0.) break; vec4 qb = texture(gB, su); float qd = distance(q, uCam); if (qb.w > 0. && qb.w < qd && qd - qb.w < 2. + s * .35) { rc = lit(texture(gA, su), qb, texture(gC, su)); fr = min(fr * 1.5 + .1, .8); break; } s *= 1.19; }
      col = mix(col, rc, fr);
      float sp = pow(max(dot(reflect(-uSun, n), -rd), 0.), 90.) * smoothstep(.45, .6, texture(tN, P.xz * vec2(.2, .5) + uT * .01).r);
      float bruit = texture(tN, P.xz * .045 + uT * .004).r, band = mp.y + sin(uT * .55 + bruit * 9.) * .5;
      float foam = max(smoothstep(1.3 + bruit, .7 + bruit, band) * step(.0, mp.y), (1. - smoothstep(.1, .3, abs(band - 3.6 - bruit * 2.5))) * step(.5, bruit) * .8);
      if (al < 2.8 && al > -34.) { float hw = .55 + (2.8 - al) * .17; foam = max(foam, 1. - smoothstep(.0, .12, abs(ac - hw) - (.42 * smoothstep(-32., -4., al) * (.5 + bruit) - .06))); foam = max(foam, step(al, -2.6) * (1. - smoothstep(.0, .12, ac - (.55 * smoothstep(-14., -3., al) * (.5 + bruit) - .06)))); }
      float mt2 = texture(tN, P.xz * vec2(.11, .3) + uT * .006).g; foam = max(foam, smoothstep(.34, .44, w.z) * smoothstep(.60, .64, mt2) * step(.5, bruit));
      col = mix(col, uFog, (1. - exp(-dW / 1500.)) * .6);
      float tone = clamp(.5 + dot(n.xz, normalize(uSun.xz)) * 1.6 + sp, 0., 1.);
      o0 = vec4(col, 201.); o1 = vec4(n, dW); o2 = vec4(tone, sp, 20., clamp(foam, 0., 1.)); return;
    }
    // surface vue d'en dessous
    float f = exp(-dW * .03), win = smoothstep(.45, .75, rd.y + dot(n.xz, vec2(.5, .3)) * .8); vec3 col = mix(uShal * .85, uSkyT * .3 + .7 * mix(vec3(1), uSunC / max(uSunC.r, .01), .4) * (1. - .6 * uNight), win);
    o0 = vec4(mix(uDeep * 1.1, col, f * .9 + .1), 202.); o1 = vec4(-n, dW); o2 = vec4(win, 0., 21., 0.); return;
  }
  if (b.w <= 0.) {
    if (UNDER) { vec3 col = mix(uDeep * .95, mix(uDeep, uShal, .95), smoothstep(-.35, .4, rd.y)); o0 = vec4(col, 203.); o1 = vec4(-rd, 300.); o2 = vec4(.5, 0., 33., 0.); return; }
    vec3 n; float t, m; o0 = skyAll(rd, n, t, m); o1 = vec4(n, 5000.); o2 = vec4(t, 0., m, 0.); return;
  }
  o0 = a; o1 = b; o2 = c;
}`;

export const STYLE = /* glsl */`${HEAD}
uniform sampler2D tF, tS, tH; uniform vec3 uPal[8]; layout(location=0) out vec4 o; layout(location=1) out vec4 oX;
vec4 A(vec2 u){ return texture(gA, u); } vec4 B(vec2 u){ return texture(gB, u); } vec4 C(vec2 u){ return texture(gC, u); }
vec3 pos(vec2 u){ return uCam + ray(u) * B(u).w; }
vec4 N(vec2 p){ return texture(tN, p / 512.); }                 // bruit en « pixels de feuille »
vec2 sheet(vec2 u){ return u * uRes / uPx; }                    // coordonnées de feuille, hauteur ≈ 900
vec2 warp(vec2 u, float amp, float fr, float s){ vec4 n = N(sheet(u) * fr + s * 37.7); return u + (n.rg - .5) * amp * uPx * PX; }
// brume : part du lointain (air) ou de l'eau traversée (dessous)
float haze(float d){ return UNDER ? 1. - exp(-pow(d * .036, 1.35)) : 1. - exp(-pow(d / 620., 1.3)); }
vec3 hazeCol(vec2 u){ return UNDER ? mix(uDeep * .95, mix(uDeep, uShal, .95), smoothstep(-.35, .4, ray(u).y)) : uFog; }
// couleur « naturelle » d'un point, lumière réglable (t)
vec3 shadeT(vec4 a, vec4 b, vec4 c, float t, vec2 u){ if (c.b > 19.) return mix(a.rgb, vec3(1) * mix(1., .5, uNight), c.b < 20.5 ? c.a * .85 : 0.); vec3 k = a.rgb * (uAmb * (.8 + .2 * b.y) + uSunC * t + vec3(1., .60, .26) * c.a * step(c.a, .85)); if (UNDER) k *= mix(vec3(1), vec3(1.0, 1.32, 1.3), .85); if (c.a > .85) k = vec3(1., .78, .40); return mix(k, hazeCol(u), haze(b.w)); }
vec3 shade(vec2 u){ vec4 c = C(u); return shadeT(A(u), B(u), c, c.r, u); }
// contours : x = séparation d'objets, y = arête, z = distance
vec3 edges(vec2 u, float r){ vec4 b = B(u); float id = A(u).a, s = 0., k = 0.; vec3 p = uCam + ray(u) * b.w; vec2 e = r * uPx * PX; bool po = C(u).b == 9.;
  for (int i = 0; i < 8; i++) { float a = float(i) * .7854; vec2 v = u + vec2(cos(a), sin(a)) * e; vec4 q = B(v); float j = A(v).a; vec3 pq = uCam + ray(v) * q.w;
    float gap = abs(dot(pq - p, b.xyz)); bool bl = j == 202. || id == 202.;
    s += max(step(.1, abs(j - id)), step(.05 * b.w + .35, gap) * step(b.w, 900.)) * (bl ? .5 : 1.) * (po && C(v).b == 9. ? smoothstep(14., 5., b.w) : 1.); k += smoothstep(.5, .9, 1. - dot(b.xyz, q.xyz)); }
  return vec3(smoothstep(.12, .5, s / 8.), smoothstep(.12, .5, k / 8.), b.w); }
vec2 sproj(vec3 p, vec3 n, float an){ vec3 m = abs(n); vec2 q = m.y > .75 ? p.xz : m.x > m.z ? p.zy : p.xy; float c = cos(an), s = sin(an); return mat2(c, s, -s, c) * q; }
// bruit accroché aux surfaces (et non à l'écran) : même grain partout, sans scintiller quand on bouge
vec4 NA(vec2 u, vec2 fr){ vec4 b = B(u); if (C(u).b > 29.) return N(sheet(u) * fr); vec3 p = uCam + ray(u) * b.w; vec2 q = sproj(p, b.xyz, 0.) * fr; float lv = log2(max(b.w, .3) * uK), fl = floor(lv), f = lv - fl, st = exp2(fl); return clamp((mix(N(q / st), N(q / st * .5 + 71.), f) - .5) / sqrt(f * f + (1. - f) * (1. - f)) + .5, 0., 1.); }
// hachures accrochées aux surfaces : espacement constant à l'écran, sans glisser quand on bouge
float hatchW(vec2 q, float s, float w, float dist){ float lv = log2(s), fl = floor(lv), f = lv - fl, st = exp2(fl); q /= st; q.y += (texture(tN, q * vec2(.012, .02)).r - .5) * .9; float k = floor(q.y + .5), od = mod(abs(k), 2.); float ww = w * (od > .5 ? 1. - f : 1.) * mix(1., 2., f) * .5; float x = abs(q.y - k), aa = .75 / max(uPx * 4., 1.); float br = texture(tN, vec2(q.x * .006, k * .137)).g; ww *= smoothstep(.2, .42, br + w * .6); return 1. - smoothstep(ww - aa, ww + aa, x); }
float hatch(vec2 u, vec3 p, vec3 n, float d, float an, float sp, float w){ if (w <= .02) return 0.; if (d > 900.) { vec2 q = sheet(u) / sp; float c = cos(an), s = sin(an); return hatchW(mat2(c, s, -s, c) * q, 1., w, d); } return hatchW(sproj(p, n, an), max(d, .5) * max(sp, 3.8 / uPx) * uK, w, d); }
// vaguelettes : traits courts horizontaux accrochés à l'eau
float ripples(vec3 p, float d, float sp, float w){ float s = max(d, .5) * sp * uK * (1. + 14. / (1. + abs(uCam.y))); vec2 q = p.xz; vec3 r = p - uCam;  float lv = log2(s), fl = floor(lv), st = exp2(fl); vec2 g = q / st; g.y += sin(g.x * .8 + uT * .7) * .22 + (texture(tN, g * .02 + uT * .002).r - .5) * 1.6; float k = floor(g.y + .5), od = mod(abs(k), 2.), ff = lv - fl; float on = smoothstep(.52, .62, texture(tN, vec2(g.x * .012 + uT * .004, k * .173)).r); return on * (1. - smoothstep(w * .5, w, abs(g.y - k) * (od > .5 ? 1. + ff * 4. : 1.))); }
float shafts(vec2 u){ if (!UNDER) return 0.; vec2 v = u - vec2(.28, 1.55); float a = atan(v.x, -v.y); float f = texture(tN, vec2(a * .3 + uT * .0025, .3)).r * .6 + texture(tN, vec2(a * .8 - uT * .004, .7)).g * .4; return smoothstep(.5, .64, f) * smoothstep(1.75, .35, length(v)) * (1. - .7 * uNight); }
float paper(vec2 s){ return N(s * 1.6).b * .6 + N(s * .8 + 90.).b * .4 - .5; }
float vign(vec2 u, float m, float r){ vec2 s = u * uRes / uPx, z = uRes / uPx; float e = min(min(s.x, z.x - s.x), min(s.y, z.y - s.y)); return smoothstep(m, m + r, e + (N(s * .7).r - .5) * m * 1.4 + (N(s * 3.).g - .5) * 9.); }
`;
