// Vue 3D : le flocon devient une plaque de verre dépoli.
// 1. le douzième calculé est déplié en carte d'épaisseur (plus la glace est vieille, plus elle est épaisse) ;
// 2. chaque pixel lance un rayon dans cette plaque, et regarde le décor flouté et dévié au travers.
const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
const CARTE = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D T; uniform int N; uniform float size, E, now;
out vec4 o;
vec4 cell(ivec2 a){ ivec3 c = abs(ivec3(a, a.x + a.y)); int d = max(c.x, max(c.y, c.z)), m = min(c.x, min(c.y, c.z));
  return d > N ? vec4(-1.) : texelFetch(T, ivec2(d, m), 0); }
void main(){
  vec2 u = ((gl_FragCoord.xy / size) * 2. - 1.).yx * E, a; a.y = u.y / .8660254; a.x = u.x - a.y * .5;
  ivec2 B = ivec2(floor(a + .5)); float W = 0., F = 0., A = 0., Q = 0.;
  for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) {
    ivec2 c = B + ivec2(i, j); vec2 l = vec2(float(c.x) + float(c.y) * .5, float(c.y) * .8660254) - u;
    float w = max(0., 1. - dot(l, l) / 2.6); w *= w; if (w <= 0.) continue;
    vec4 k = cell(c); W += w; if (k.x >= 0.) { F += w; A += w * sqrt(clamp((now - k.x) / max(now, 1.), 0., 1.)); Q += w * k.x; } }
  float cov = F / W, th = mix(.15, .37, smoothstep(0., 3., now)), x = clamp((cov - th) / .36, 0., 1.), age = A / max(F, 1e-4);
  o = vec4(sqrt(1. - (1. - x) * (1. - x)) * (.26 + E * (.0145 + .0035 * age)), smoothstep(th - .03, th + .05, cov), Q / max(F, 1e-4), 1.);
}`;
const SCENE = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D M; uniform vec2 res; uniform mat3 rot; uniform float E, V, zoom, night, size, tick;
out vec4 o;
const float D = 3.4;
float unit;
vec2 uvOf(vec2 p){ return p * V / E * .5 + .5; }
float high(vec2 p){ vec2 t = uvOf(p); return any(greaterThan(abs(t - .5), vec2(.499))) ? 0. : textureLod(M, t, 0.).x / V; }

// Le décor : quelques disques colorés. « b » est le flou.
vec3 orb(vec3 c, vec2 p, vec2 at, float r, float b, vec3 A, vec3 B, float k){
  vec2 l = p - at; float m = smoothstep(r + b, r - b, length(l)); return mix(c, mix(A, B, clamp(.5 + dot(l, vec2(.55, -.75)) / r * .6, 0., 1.)), m * k); }
vec3 decor(vec2 p, float b){
  vec2 s = vec2(rot[0].z, rot[1].z) * .22;          // léger décalage quand on tourne
  vec3 c = mix(mix(vec3(.90, .935, .965), vec3(.965, .975, .985), p.y * .4 + .5), mix(vec3(.020, .035, .085), vec3(.045, .075, .155), p.y * .4 + .5), night);
  c = orb(c, p, vec2(-.40, .30) + s, .56, b, mix(vec3(.44, .78, .98), vec3(.16, .74, 1.), night), mix(vec3(.30, .48, .93), vec3(.15, .26, .88), night), .95);
  c = orb(c, p, vec2(.44, -.30) + s * 1.5, .60, b, mix(vec3(.76, .66, .98), vec3(.70, .40, 1.), night), mix(vec3(.45, .40, .90), vec3(.32, .16, .74), night), .92);
  c = orb(c, p, vec2(.47, .52) + s * .7, .27, b, mix(vec3(1., .80, .62), vec3(1., .70, .42), night), mix(vec3(.98, .56, .50), vec3(.86, .32, .36), night), .95);
  c = orb(c, p, vec2(-.50, -.56) + s * 1.2, .24, b, mix(vec3(.66, .93, .92), vec3(.30, .86, .84), night), mix(vec3(.30, .72, .80), vec3(.07, .42, .55), night), .95);
  return c; }

vec4 ray(vec2 uv){
  vec3 ro = vec3(0., 0., D) * rot, rd = normalize(vec3(uv, -D)) * rot;   // v * M = transposée
  float Z = (.28 + E * .0185) / V, sg = sign(ro.z);
  vec3 bg = decor(uv, .004);
  // ombre douce sur le fond, à travers le plan situé derrière
  float tb = (-sg * .50 - ro.z) / rd.z; vec2 q = (ro + rd * tb).xy + (vec3(.10, -.16, 0.) * rot).xy; vec2 tq = uvOf(q);
  if (tb > 0. && abs(rd.z) > .05) { float k = textureLod(M, clamp(tq, 0., 1.), log2(size) - 4.6).y * step(abs(tq.x - .5), .5) * step(abs(tq.y - .5), .5); bg *= 1. - k * mix(vec3(.26, .20, .13), vec3(.45, .42, .34), night); }
  if (abs(rd.z) < 1e-4) return vec4(bg, 0.);
  float a = (sg * Z - ro.z) / rd.z, z = (-sg * Z - ro.z) / rd.z, t = min(a, z), e = max(a, z), dt = (e - t) / 60.;
  float hit = -1.;
  for (int i = 0; i < 61; i++) { vec3 p = ro + rd * t; if (abs(p.z) < high(p.xy) - 1e-5) { hit = t; break; } t += dt; }
  if (hit < 0.) return vec4(bg, 0.);
  float lo = max(hit - dt, min(a, z)), hi = hit; for (int i = 0; i < 6; i++) { float m = (lo + hi) * .5; vec3 p = ro + rd * m; if (abs(p.z) < high(p.xy)) hi = m; else lo = m; }
  vec3 p = ro + rd * hi; float s = p.z == 0. ? sg : sign(p.z), w = max(2.2 * E / V / size, .22 / V);
  vec2 g = vec2(high(p.xy + vec2(w, 0.)) - high(p.xy - vec2(w, 0.)), high(p.xy + vec2(0., w)) - high(p.xy - vec2(0., w))) / (2. * w);
  vec3 no = normalize(vec3(-g, s)), n = rot * no, v = -normalize(rot * rd);
  float h = high(p.xy), nv = clamp(dot(n, v), 0., 1.), fr = pow(1. - nv, 3.);

  // au travers : la sortie du rayon, elle aussi courbée
  vec3 r2 = refract(rd, no, 1. / 1.31); vec2 x = p.xy + r2.xy / max(abs(r2.z), .3) * h * 2.;
  vec2 g2 = vec2(high(x + vec2(w, 0.)) - high(x - vec2(w, 0.)), high(x + vec2(0., w)) - high(x - vec2(0., w))) / (2. * w);
  vec2 bend = (rot * vec3(-g, 0.)).xy * -.10 + (rot * vec3(-g2, 0.)).xy * -.05;
  bend = clamp(bend, -.30, .30);
  float bl = .13;
  vec3 c = vec3(decor(uv + bend * .90, bl).r, decor(uv + bend, bl).g, decor(uv + bend * 1.12, bl).b);

  // le verre : voile léger, liseré clair, reflet large
  vec3 L = normalize(vec3(-.5, .75, .65)), H = normalize(L + v), rl = reflect(-v, n);
  float dif = dot(n, L) * .5 + .5, slant = length(g), edge = smoothstep(.35, 1.6, slant), back = smoothstep(.5, 2., length(g2)) * (1. - edge);
  float grey = dot(c, vec3(.3, .55, .15)); c = max(mix(vec3(grey), c, mix(1.30, 1.25, night)), 0.);
  float sheen = smoothstep(-.9, .9, dot(p.xy, normalize(vec2(-.5, .85))) + rl.x * .5);   // la lumière glisse sur la plaque
  c = mix(c, mix(vec3(1.), vec3(.80, .92, 1.), night), mix(.16, .10, night) + mix(.26, .20, night) * sheen);
  c = mix(c, c * mix(vec3(.72, .80, .93), vec3(.55, .62, .85), night), edge * (1. - dif));
  c = mix(c, vec3(1.), back * mix(.16, .10, night));
  float rim = smoothstep(.25, .75, slant) * smoothstep(3.2, 1., slant);                    // arête du dessus
  c = mix(c, vec3(1.), rim * (.16 + .74 * smoothstep(.42, .86, dif)) * mix(.95, .85, night));
  c = mix(c, vec3(1.), fr * mix(.30, .22, night) + pow(max(dot(n, H), 0.), 60.) * .45);
  float rho = textureLod(M, uvOf(p.xy), 0.).z;
  c = mix(c, vec3(1.), smoothstep(.86, 1., abs(fract(rho / 10.) - .5) * 2.) * (1. - edge) * mix(.28, .13, night));
  return vec4(c, 1.); }

void main(){
  float k = min(res.x / .9, res.y) * .5 * zoom; vec2 f = gl_FragCoord.xy - res * .5;
  vec3 c = ray((f + vec2(-.25, .25)) / k).rgb + ray((f + vec2(.25, -.25)) / k).rgb;
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  o = vec4(c * .5 + (n - .5) / 160., 1.);
}`;

export class Verre {
  constructor(R) {
    const gl = this.gl = R.gl; this.R = R;
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('16F');
    this.size = Math.min(screen.width, screen.height) < 700 ? 768 : 1024;
    this.map = this.prog(CARTE, ['N', 'size', 'E', 'now', 'T']);
    this.scene = this.prog(SCENE, ['res', 'rot', 'E', 'V', 'zoom', 'night', 'size', 'M']);
    this.tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(this.size)) + 1, gl.RGBA16F, this.size, this.size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    this.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0);
    if (!ok) throw new Error('framebuffer');
  }
  prog(fs, names) {
    const p = this.R.program(VS, fs), loc = {}; for (const n of names) loc[n] = this.gl.getUniformLocation(p, n);
    return {p, loc};
  }
  // À refaire seulement quand le flocon change.
  shape(now) {
    const {gl, size} = this, {p, loc} = this.map; this.E = now * 1.12 + 3.5;   // marge pour l’ombre floue
    gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.viewport(0, 0, size, size);
    gl.uniform1i(loc.T, 0); gl.uniform1i(loc.N, this.R.N); gl.uniform1f(loc.size, size); gl.uniform1f(loc.E, this.E); gl.uniform1f(loc.now, now);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE1); gl.generateMipmap(gl.TEXTURE_2D); gl.activeTexture(gl.TEXTURE0);
  }
  draw({yaw, pitch, zoom, view, night}) {
    const {gl} = this, {p, loc} = this.scene, c = this.R.canvas, a = Math.cos(yaw), b = Math.sin(yaw), d = Math.cos(pitch), e = Math.sin(pitch);
    gl.useProgram(p); gl.viewport(0, 0, c.width, c.height);
    // Rx(pitch) · Ry(yaw), par colonnes
    gl.uniformMatrix3fv(loc.rot, false, [a, e * b, -d * b, 0, d, e, b, -e * a, d * a]);
    gl.uniform1i(loc.M, 1); gl.uniform2f(loc.res, c.width, c.height); gl.uniform1f(loc.E, this.E); gl.uniform1f(loc.V, view);
    gl.uniform1f(loc.zoom, zoom); gl.uniform1f(loc.night, night); gl.uniform1f(loc.size, this.size);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
