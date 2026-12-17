// Le voilier est dessiné en SDF sur un quad posé dans le plan du pont : pas de
// modèle 3D ni de texture, et le quad suit assiette et gîte via son repère.

export const BOAT_VS = /* glsl */ `#version 300 es
in vec2 aPos;                 // quad unitaire [-1, 1]

uniform mat4 uViewProj;
uniform vec3 uOrigin;         // position du pont (monde)
uniform vec3 uRight;          // tribord, incliné par la gîte
uniform vec3 uFwd;            // proue, inclinée par l'assiette
uniform vec2 uHalf;           // demi-dimensions du quad (m)

out vec2 vLocal;

void main() {
  vLocal = aPos * uHalf;
  vec3 world = uOrigin + uRight * vLocal.x + uFwd * vLocal.y;
  gl_Position = uViewProj * vec4(world, 1.0);
}
`;

export const BOAT_FS = /* glsl */ `#version 300 es
precision highp float;

in vec2 vLocal;
out vec4 outColor;

uniform float uSheet;      // angle d'écoute signé (rad) : + = voile à tribord
uniform vec3  uSunDir;
uniform float uHeel;       // gîte normalisée -1..1

const float PI = 3.141592653589793;

float hullSDF(vec2 p) {
  float Lf = 3.35, Lb = 2.55, W = 1.02;
  float ty = p.y > 0.0 ? p.y / Lf : p.y / Lb;
  float k  = p.y > 0.0 ? 0.56 : 0.32;
  float w  = W * pow(max(0.0, 1.0 - ty * ty), k);
  return max(abs(p.x) - w, (abs(ty) - 1.0) * 2.5);
}

// Voile vue de dessus : lentille entre la corde (mât → point d'écoute) et le
// creux sous le vent.
float sailSDF(vec2 p, vec2 A, vec2 B, float side, float camber) {
  vec2 ab = B - A;
  float L = length(ab);
  vec2 dir = ab / L;
  vec2 nrm = vec2(-dir.y, dir.x) * side;
  vec2 q = p - A;
  float t = dot(q, dir) / L;
  float u = dot(q, nrm);
  float bulge = camber * L * sin(clamp(t, 0.0, 1.0) * PI);
  float d = max(-u, u - bulge);
  return max(d, max(-t, t - 1.0) * L);
}

float segSDF(vec2 p, vec2 a, vec2 b, float r) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

vec4 over(vec4 dst, vec3 src, float a) {
  return vec4(mix(dst.rgb, src, a), dst.a + (1.0 - dst.a) * a);
}

float fill(float d) {
  float w = max(fwidth(d), 1e-4);
  return 1.0 - smoothstep(-w, w, d);
}

void main() {
  vec2 p = vLocal;
  vec4 col = vec4(0.0);

  float sheet = uSheet;
  float side = sheet >= 0.0 ? 1.0 : -1.0;
  sheet = side * max(abs(sheet), 0.16);

  vec2 mast = vec2(0.0, 0.95);
  vec2 clew = mast + 3.15 * vec2(sin(sheet), -cos(sheet));
  vec2 tack = vec2(0.0, 3.25);
  float js = sheet * 0.82;
  vec2 jclew = tack + 2.25 * vec2(sin(js), -cos(js));

  // Ombre au sol, projetée à l'opposé du soleil.
  vec2 shOff = -uSunDir.xz / max(uSunDir.y, 0.3) * 1.1;
  float shadow = fill(hullSDF(p - shOff) - 0.25);
  shadow = max(shadow, fill(sailSDF(p - shOff * 1.9, mast, clew, side, 0.30) - 0.2));
  col = over(col, vec3(0.03, 0.10, 0.14), shadow * 0.30);

  // Coque : bordé clair, liston sombre, pont teck.
  float hull = hullSDF(p);
  col = over(col, vec3(0.09, 0.13, 0.17), fill(hull + 0.02));
  col = over(col, vec3(0.93, 0.93, 0.90), fill(hull + 0.10));
  vec3 deck = mix(vec3(0.74, 0.57, 0.36), vec3(0.66, 0.49, 0.30), 0.5 + 0.5 * sin(p.y * 9.0));
  col = over(col, deck, fill(hull + 0.34));
  // Cockpit
  col = over(col, vec3(0.30, 0.26, 0.22), fill(max(hull + 0.55, abs(p.y + 1.30) - 0.80)));
  // Rouf
  col = over(col, vec3(0.88, 0.88, 0.85), fill(max(hull + 0.50, abs(p.y - 0.10) - 1.00)));

  // Bôme puis voiles.
  col = over(col, vec3(0.22, 0.20, 0.18), fill(segSDF(p, mast, clew, 0.055)));

  float main_ = sailSDF(p, mast, clew, side, 0.30);
  float jib   = sailSDF(p, tack, jclew, side, 0.26);
  float shade = 0.5 + 0.5 * dot(normalize(vec3(side * 0.55, 0.83, 0.0)), uSunDir);
  vec3 canvas = mix(vec3(0.80, 0.83, 0.85), vec3(1.0, 0.99, 0.96), shade);

  col = over(col, canvas * 0.94, fill(jib));
  col = over(col, vec3(0.55, 0.58, 0.60), fill(abs(jib) - 0.025));
  col = over(col, canvas, fill(main_));
  col = over(col, vec3(0.52, 0.55, 0.58), fill(abs(main_) - 0.028));

  // Mât
  col = over(col, vec3(0.86, 0.87, 0.88), fill(length(p - mast) - 0.13));
  col = over(col, vec3(0.20, 0.22, 0.24), fill(length(p - mast) - 0.055));

  if (col.a < 0.004) discard;
  outColor = vec4(col.rgb, col.a);
}
`;
