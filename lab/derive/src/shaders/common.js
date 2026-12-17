// Bloc GLSL partagé : bruit + relief + houle.
// Miroir exact de src/noise.js et src/world.js — garder les deux synchronisés.

export const COMMON = /* glsl */ `
const float PI  = 3.141592653589793;
const float TAU = 6.283185307179586;
const float G   = 9.81;

uint uhash(uvec2 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * 1664525u; v.y += v.x * 1664525u;
  v ^= v >> 16u;
  v.x += v.y * 1664525u; v.y += v.x * 1664525u;
  v ^= v >> 16u;
  return v.x;
}

float h01(vec2 i) {
  return float(uhash(uvec2(ivec2(i))) & 0xffffffu) * (1.0 / 16777215.0);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = h01(i);
  float b = h01(i + vec2(1.0, 0.0));
  float c = h01(i + vec2(0.0, 1.0));
  float d = h01(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

const mat2 M2 = mat2(0.80, 0.60, -0.60, 0.80);

float fbm(vec2 p, int oct) {
  float amp = 0.5, sum = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= oct) break;
    sum += amp * vnoise(p);
    p = M2 * p * 2.03;
    amp *= 0.5;
  }
  return sum;
}

// Altitude du fond, en mètres. Négatif = immergé.
float seabed(vec2 p) {
  vec2 q0 = p * 0.0016;
  float w1 = fbm(q0 * 0.55 + vec2( 17.3,  5.1), 3);
  float w2 = fbm(q0 * 0.55 + vec2( -9.2, 31.7), 3);
  vec2 q = q0 + vec2(w1 - 0.5, w2 - 0.5) * 0.85;

  float n = fbm(q, 5);
  float t = n - 0.62;
  float e = t > 0.0 ? t * t * 300.0 : -pow(-t, 1.25) * 135.0;

  float d = fbm(p * 0.006 + vec2(3.0, -2.0), 4) - 0.5;
  e += d * 6.0 * exp(-abs(e) * 0.06);

  // Relief propre aux terres émergées : collines puis dunes.
  float land = smoothstep(0.0, 8.0, e);
  e += (fbm(p * 0.028 + vec2(-31.0, 12.0), 4) - 0.5) * 11.0 * land;
  e += (fbm(p * 0.115 + vec2(5.0, 44.0), 3) - 0.5) * 2.4 * land;
  return e;
}

// Houle : hauteur + pente analytique.
void waveSurface(vec2 p, float t, float swellDir, out float h, out vec2 grad) {
  h = 0.0;
  grad = vec2(0.0);
  float amp = 0.32, freq = 0.20;
  for (int i = 0; i < 6; i++) {
    float a = swellDir + (fract(float(i) * 0.618034) * 2.0 - 1.0) * 1.25;
    vec2 d = vec2(cos(a), sin(a));
    float w = sqrt(G * freq) * 0.8;
    float ph = dot(d, p) * freq + t * w;
    h += amp * sin(ph);
    grad += d * (amp * freq * cos(ph));
    amp *= 0.60;
    freq *= 1.78;
  }
}
`;
