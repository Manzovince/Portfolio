// Dessin : une seule passe WebGL qui déplie le douzième calculé sur tout le plan.
// De loin, une surface lisse éclairée ; de près, les hexagones de la grille.
const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
const FS = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D T; uniform int N; uniform vec2 res, cam;
uniform float px, dpr, now, R, vap, night, hum;
out vec4 o;
// x : rayon du flocon quand la case a gelé (−1 : pas gelée) ; y : eau ; z : 1 si elle gèle au pas suivant
vec4 cell(ivec2 a){ ivec3 c = abs(ivec3(a, a.x + a.y)); int d = max(c.x, max(c.y, c.z)), m = min(c.x, min(c.y, c.z));
  return d > N ? vec4(-1., hum, 0., 0.) : texelFetch(T, ivec2(d, m), 0); }
const ivec2 E[6] = ivec2[6](ivec2(1,0), ivec2(0,1), ivec2(-1,1), ivec2(-1,0), ivec2(0,-1), ivec2(1,-1));
vec2 at(vec2 a){ return vec2(a.x + a.y * .5, a.y * .8660254); }
// Pente de l'âge : elle pointe vers où la glace avançait, et dessine les facettes.
vec2 slope(ivec2 a){ vec4 me = cell(a); if (me.x < 0.) return vec2(0.); vec2 g = vec2(0.);
  for (int k = 0; k < 6; k++) { vec4 c = cell(a + E[k]); g += at(vec2(E[k])) * (c.x < 0. ? 0. : clamp(c.x - me.x, -6., 6.)); } return g / 3.; }
void main(){
  vec2 w = (gl_FragCoord.xy - res * .5) / px + cam;
  vec2 u = w.yx;                                   // une branche vers le haut
  vec2 a; a.y = u.y / .8660254; a.x = u.x - a.y * .5;
  vec2 b = floor(a), f = a - b; ivec2 B = ivec2(b); ivec2 P0, P1 = B + ivec2(1,0), P2 = B + ivec2(0,1); vec3 k;
  if (f.x + f.y < 1.) { P0 = B; k = vec3(1. - f.x - f.y, f.x, f.y); }
  else { P0 = B + ivec2(1,1); k = vec3(f.x + f.y - 1., 1. - f.y, 1. - f.x); }
  vec4 c0 = cell(P0), c1 = cell(P1), c2 = cell(P2);
  vec3 F = vec3(greaterThanEqual(vec3(c0.x, c1.x, c2.x), vec3(0.)));
  float cov = dot(F, k), s = px / dpr, aa = min(.5, .75 / px * 1.2);
  float ice = smoothstep(.5 - aa, .5 + aa, cov);
  vec2 g = slope(P0) * k.x + slope(P1) * k.y + slope(P2) * k.z; g = g.yx;
  vec3 kf = k * F; float rho = dot(kf, vec3(c0.x, c1.x, c2.x)) / max(dot(kf, vec3(1.)), 1e-4);
  float wat = dot(k * (1. - F), vec3(c0.y, c1.y, c2.y)) / max(dot(k, 1. - F), 1e-4);
  float m = length(g), lit = dot(g / (m + .6), normalize(vec2(-.5, .8))) * .5 + .5;
  float ring = smoothstep(.80, 1., abs(fract(rho / 10.) - .5) * 2.) * smoothstep(1.2, 2.2, s);
  float old = clamp((now - rho) / R, 0., 1.), wide = min(.42, .75 / s);
  float edge = 1. - smoothstep(.5 + wide * .5, .5 + wide * .5 + .22, cov);
  vec3 bg = mix(vec3(.957, .968, .972), vec3(.027, .055, .110), night);
  vec3 ink = vec3(.075, .196, .322), hot = mix(vec3(.80, .27, .10), vec3(1., .70, .36), night);
  vec3 wet = mix(vec3(.60, .76, .86), vec3(.10, .24, .42), night);
  float v = clamp(wat, 0., 1.);
  vec3 air = mix(bg, wet, vap * v * mix(.95, 1., night));

  // de loin
  vec3 day = mix(vec3(.80, .875, .92), vec3(.52, .66, .77), clamp(old * .45 + (1. - lit) * .55, 0., 1.));
  day = mix(day, ink, max(edge * .88, ring * .30));
  float glow = 1. - smoothstep(.5, 1., cov);
  vec3 dark = mix(vec3(.045, .12, .23), vec3(.55, .79, .95), clamp(pow(lit, 1.5) * 1.15 + .06 - old * .30, 0., 1.));
  dark = mix(dark, vec3(.93, .98, 1.), max(max(edge, glow * .75), ring * .30));
  vec3 far = mix(air, mix(day, dark, night), ice);

  // de près : l'hexagone le plus proche
  ivec2 H = k.x > k.y && k.x > k.z ? P0 : k.y > k.z ? P1 : P2; vec4 c = cell(H); vec2 l = u - at(vec2(H));
  float hd = max(abs(l.x), max(abs(dot(l, vec2(.5, .8660254))), abs(dot(l, vec2(-.5, .8660254)))));
  float inside = 1. - smoothstep(.465 - .8 / px, .465 + .8 / px, hd);
  float age = clamp((now - c.x) / (now + 1.), 0., 1.);
  vec3 iced = mix(mix(ink * 1.25 + .06, vec3(.36, .55, .70), age), mix(vec3(.90, .97, 1.), vec3(.30, .52, .72), age), night);
  vec3 empty = mix(bg, wet, .10 + .90 * clamp(c.y, 0., 1.));
  vec3 near = c.x >= 0. ? iced : empty;
  float rim = smoothstep(.36 - .8 / px, .36 + .8 / px, hd);
  if (c.z > .5) near = mix(near, hot, rim * .9);
  near = mix(bg, near, inside);
  o = vec4(mix(far, near, smoothstep(9., 16., s)), 1.);
}`;

export class Renderer {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', {antialias: false, preserveDrawingBuffer: true, alpha: false});
    if (!gl) throw new Error('webgl2');
    this.canvas = canvas;
    const pr = this.pr = this.program(VS, FS); gl.useProgram(pr);
    this.loc = {}; for (const n of ['N', 'res', 'cam', 'px', 'dpr', 'now', 'R', 'vap', 'night', 'hum']) this.loc[n] = gl.getUniformLocation(pr, n);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  }
  program(vs, fs) {
    const gl = this.gl, pr = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(pr, s);
    }
    gl.bindAttribLocation(pr, 0, 'p'); gl.linkProgram(pr);
    return pr;
  }
  // rho(t) : rayon du flocon à l'étape t
  upload(sim, rho) {
    const {g, t} = sim, W = g.N + 1, Hh = (g.N >> 1) + 1, gl = this.gl;
    if (!this.buf || this.buf.length !== W * Hh * 4) this.buf = new Float32Array(W * Hh * 4);
    const B = this.buf; this.N = g.N; this.hum = sim.v ? sim.h : 0; this.R = sim.R;
    for (let i = 0; i < g.n; i++) {
      const j = (g.M[i] * W + g.D[i]) * 4, ice = t[i] <= sim.step;
      B[j] = ice ? rho(t[i]) : -1;
      B[j + 1] = ice || !sim.v ? 0 : sim.b[i] ? sim.v[i] : sim.u[i];
      B[j + 2] = !ice && !sim.v && !sim.done && sim.p.rule[sim.count(i)] ? 1 : 0;
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, W, Hh, 0, gl.RGBA, gl.FLOAT, B);
  }
  draw({x = 0, y = 0, scale, dpr = 1, now, vap = 0, night = 0}) {
    const {gl, loc, canvas} = this;
    gl.useProgram(this.pr); gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform1i(loc.N, this.N); gl.uniform2f(loc.res, canvas.width, canvas.height); gl.uniform2f(loc.cam, x, y);
    gl.uniform1f(loc.px, scale * dpr); gl.uniform1f(loc.dpr, dpr); gl.uniform1f(loc.now, now); gl.uniform1f(loc.R, this.R);
    gl.uniform1f(loc.vap, vap); gl.uniform1f(loc.night, night); gl.uniform1f(loc.hum, this.hum);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
