import { COMMON } from './common.js';

export const TRAIL_MAX = 24;

export const OCEAN_VS = /* glsl */ `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const OCEAN_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

#define TRAIL_MAX ${TRAIL_MAX}

out vec4 outColor;

uniform vec2  uRes;
uniform float uTime;

uniform vec3  uCamPos;
uniform vec3  uCamFwd;
uniform vec3  uCamRight;
uniform vec3  uCamUp;
uniform float uTanHalf;

uniform sampler2D uField;
uniform vec2  uFieldOrigin;
uniform float uFieldSize;
uniform float uFieldTexel;
uniform vec2  uDecode;

uniform vec3  uSunDir;
uniform float uSwellDir;

uniform vec2  uBoatPos;
uniform vec2  uBoatFwd;
uniform vec4  uTrail[TRAIL_MAX];   // xz, âge 0→1, largeur (m)
uniform int   uTrailCount;
uniform float uWake;               // intensité liée à la vitesse

uniform float uViewRange;

${COMMON}

vec4 field(vec2 p) {
  vec4 f = texture(uField, (p - uFieldOrigin) / uFieldSize);
  f.r = (f.r - uDecode.y) * uDecode.x;   // r = altitude du fond (m)
  return f;
}
float elevAt(vec2 p) { return field(p).r; }

// --- Caustiques -------------------------------------------------------
// Somme de sinusoïdes : les lignes de lumière sont les lignes de niveau zéro,
// isolées par pow(1-|k|, n). Beaucoup moins cher qu'un Voronoï animé.
float causticWeb(vec2 p, float t) {
  float k = 0.0;
  for (int i = 0; i < 5; i++) {
    float a = float(i) * 2.399963;
    vec2 d = vec2(cos(a), sin(a));
    float f = 0.42 * (1.0 + 0.45 * float(i));
    k += sin(dot(p, d) * f + t * (0.9 + 0.23 * float(i)));
  }
  k *= 0.2;
  float c = max(0.0, 1.0 - abs(k));
  c *= c; c *= c; c *= c;          // ≈ pow(c, 8)
  return c;
}

float caustics(vec2 p, float t) {
  return causticWeb(p * 0.42, t) + 0.5 * causticWeb(p * 1.05 + vec2(13.7, -4.2), -t * 0.7);
}

// --- Sillage ----------------------------------------------------------
float wakeAt(vec2 p) {
  vec2 rel = p - uBoatPos;
  if (dot(rel, rel) > 2500.0) return 0.0;   // ~50 m : le reste de l'écran sort tôt

  float w = 0.0;
  for (int i = 0; i < TRAIL_MAX; i++) {
    if (i >= uTrailCount) break;
    vec4 tr = uTrail[i];
    vec2 d = p - tr.xy;
    float r2 = dot(d, d);
    float s = tr.w;
    w += (1.0 - tr.z) * exp(-r2 / (s * s));
  }

  // Moustaches d'étrave : deux lobes en V qui s'ouvrent vers l'arrière.
  vec2 loc = vec2(dot(rel, vec2(uBoatFwd.y, -uBoatFwd.x)), dot(rel, uBoatFwd));
  float aft = -loc.y;
  float d = abs(abs(loc.x) - (0.9 + max(aft, 0.0) * 0.34));
  float bow = exp(-d * d * 1.9) * smoothstep(-1.2, 1.8, aft) * exp(-max(aft, 0.0) * 0.15);
  w += bow * 0.8 * uWake;

  return clamp(w, 0.0, 1.0);
}

// Ombre portée de la coque, décalée à l'opposé du soleil.
float hullShadow(vec2 p, float depth) {
  vec2 off = uSunDir.xz / max(uSunDir.y, 0.2) * min(depth, 6.0);
  vec2 rel = p - uBoatPos - off;
  vec2 loc = vec2(dot(rel, vec2(uBoatFwd.y, -uBoatFwd.x)), dot(rel, uBoatFwd));
  float d = length(loc / vec2(1.5, 3.6));
  return smoothstep(1.35, 0.35, d) * smoothstep(0.0, 1.2, depth);
}

// --- Terre ------------------------------------------------------------
vec3 landColor(vec2 p, float e, vec4 F, out vec3 nrm) {
  float eps = uFieldTexel * 1.5;
  float ex = elevAt(p + vec2(eps, 0.0)) - elevAt(p - vec2(eps, 0.0));
  float ez = elevAt(p + vec2(0.0, eps)) - elevAt(p - vec2(0.0, eps));
  nrm = normalize(vec3(-ex, 2.0 * eps, -ez));

  // Micro-relief : la carte de champ s'arrête vers 0,4 m, on ajoute la
  // rugosité fine directement ici (peu de pixels sont à terre).
  float m  = fbm(p * 0.55, 3);
  float mx = fbm(p * 0.55 + vec2(0.30, 0.0), 3) - m;
  float mz = fbm(p * 0.55 + vec2(0.0, 0.30), 3) - m;
  nrm = normalize(nrm + vec3(-mx, 0.0, -mz) * 3.2);

  float slope = 1.0 - nrm.y;
  float biome = F.y;
  float grain = mix(F.z, m, 0.6);

  vec3 sand  = mix(vec3(0.93, 0.87, 0.71), vec3(0.83, 0.75, 0.57), grain);
  vec3 grass = mix(vec3(0.42, 0.53, 0.27), vec3(0.26, 0.44, 0.29), biome);
  vec3 dry   = vec3(0.68, 0.64, 0.36);
  grass = mix(dry, grass, smoothstep(0.34, 0.60, biome));
  vec3 rock  = mix(vec3(0.50, 0.47, 0.43), vec3(0.36, 0.34, 0.33), grain);

  float sandEdge = 0.5 + grain * 1.3;
  vec3 c = mix(sand, grass, smoothstep(sandEdge, sandEdge + 1.6, e));
  c = mix(c, rock, smoothstep(0.16, 0.42, slope));

  // Végétation : moucheté haute fréquence sur les pentes douces.
  float veg = vnoise(p * 1.15);
  float canopy = smoothstep(0.60, 0.76, veg)
               * smoothstep(1.2, 3.5, e)
               * smoothstep(0.34, 0.14, slope)
               * smoothstep(0.30, 0.48, biome);
  c = mix(c, mix(vec3(0.19, 0.33, 0.19), vec3(0.10, 0.23, 0.14), grain), canopy * 0.9);

  float lam = max(0.0, dot(nrm, uSunDir));
  float sky = 0.45 + 0.55 * nrm.y;
  return c * (0.30 * sky + 0.80 * lam);
}

// --- Eau --------------------------------------------------------------
vec3 waterColor(vec2 P, vec3 rd, float e, float dist) {
  float depth = max(0.0, -e);

  float h; vec2 grad;
  waveSurface(P, uTime, uSwellDir, h, grad);

  // Les vagues s'aplatissent sur les hauts-fonds.
  grad *= mix(0.30, 1.0, smoothstep(0.0, 3.0, depth));
  vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));

  // Réfraction vers le fond.
  vec3 R = refract(rd, N, 1.0 / 1.33);
  vec2 Pb = P + R.xz / max(-R.y, 0.25) * depth;
  vec4 Fb = field(Pb);
  float depthB = max(0.0, -Fb.r);

  // Substrat : sable clair près du bord, roche/herbiers en profondeur.
  vec3 sand = mix(vec3(0.92, 0.86, 0.68), vec3(0.78, 0.74, 0.58), Fb.z);
  vec3 reef = mix(vec3(0.34, 0.40, 0.32), vec3(0.24, 0.30, 0.32), Fb.y);
  vec3 bed = mix(sand, reef, smoothstep(5.0, 20.0, depthB));

  // Caustiques : atténuées avec la profondeur, distordues par la houle.
  float ca = caustics(Pb + grad * 6.0, uTime * 0.32);
  float caStr = exp(-depthB * 0.11) * smoothstep(0.1, 1.2, depthB);
  bed *= 0.72 + 1.15 * ca * caStr;

  float shadow = hullShadow(Pb, depthB);
  bed *= 1.0 - 0.55 * shadow;

  // Absorption Beer-Lambert (aller-retour), puis diffusion du volume d'eau.
  vec3 sigma = vec3(0.245, 0.072, 0.048);
  vec3 T = exp(-sigma * depthB * 1.7);
  vec3 scatter = mix(vec3(0.07, 0.34, 0.37), vec3(0.012, 0.075, 0.155),
                     smoothstep(4.0, 26.0, depthB));
  vec3 col = bed * T + scatter * (1.0 - T);

  // Ciel + soleil.
  vec3 V = -rd;
  vec3 refl = reflect(rd, N);
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
  vec3 sky = mix(vec3(0.52, 0.70, 0.86), vec3(0.16, 0.36, 0.62),
                 clamp(refl.y, 0.0, 1.0));
  col = mix(col, sky, clamp(fres * 1.6 + 0.055, 0.0, 1.0));

  float sd = max(dot(refl, uSunDir), 0.0);
  col += vec3(1.0, 0.97, 0.90) * (pow(sd, 900.0) * 2.2 + pow(sd, 70.0) * 0.045);

  // Écume : ressac sur le rivage + sillage.
  float swash = 0.5 + 0.5 * sin(uTime * 0.6 + P.x * 0.021 + P.y * 0.017);
  float edge = 0.28 + 0.50 * swash + h * 0.55;
  float foam = smoothstep(edge, edge - 0.55, depth) * smoothstep(-0.02, 0.14, depth);
  foam *= 0.45 + 0.85 * vnoise(P * 1.1 + vec2(uTime * 0.12, 0.0));
  foam += smoothstep(0.30, 0.02, depth) * 0.35;   // liseré sur le trait de côte

  float wake = wakeAt(P);
  float white = clamp(foam * 0.9 + wake, 0.0, 1.0);
  col = mix(col, vec3(0.93, 0.97, 0.98), white * 0.88);

  return col;
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  vec3 rd = normalize(uCamFwd + (uv.x * uCamRight + uv.y * uCamUp) * 2.0 * uTanHalf);

  float tPlane = -uCamPos.y / min(rd.y, -1e-3);
  vec2 P = uCamPos.xz + rd.xz * tPlane;

  float e = elevAt(P);

  // Près du trait de côte on raffine l'intersection avec le relief : les îles
  // se soulèvent réellement au lieu d'être peintes à plat.
  vec2 Pl = P;
  float el = e;
  if (e > -0.6) {
    for (int i = 0; i < 3; i++) {
      float tt = (el - uCamPos.y) / min(rd.y, -1e-3);
      Pl = uCamPos.xz + rd.xz * tt;
      el = elevAt(Pl);
    }
  }

  float dist = length(P - uCamPos.xz);
  vec3 col = waterColor(P, rd, e, dist);

  if (el > -0.05) {
    vec3 nrm;
    vec3 land = landColor(Pl, el, field(Pl), nrm);
    col = mix(col, land, smoothstep(-0.02, 0.12, el));
  }

  // Brume de distance : masque le bord de la fenêtre de champ.
  float fog = smoothstep(uViewRange * 0.55, uViewRange * 1.1, dist);
  col = mix(col, vec3(0.60, 0.74, 0.83), fog * 0.6);

  // Étalonnage : les couleurs sont écrites en sRGB, on se contente d'un
  // écrêtage doux des hautes lumières et d'un vignettage.
  col = max(vec3(0.0), col);
  col = col / (1.0 + 0.30 * col);
  col *= 1.0 - 0.26 * dot(uv, uv);

  outColor = vec4(col, 1.0);
}
`;
