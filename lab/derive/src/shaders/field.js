import { COMMON } from './common.js';

// Passe "champ" : on précalcule le relief dans une texture 16F qui suit la
// caméra. Le shader océan n'a alors qu'un fetch à faire au lieu de ~10 octaves
// de bruit par pixel — c'est ce qui rend le rendu plein écran abordable.

export const FIELD_VS = /* glsl */ `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const FIELD_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

out vec4 outColor;

uniform vec2  uOrigin;   // coin monde (m) de la fenêtre
uniform float uSize;     // côté de la fenêtre (m)
uniform float uTexSize;  // résolution de la texture (px)
uniform vec2  uEncode;   // (échelle, biais) — identité en 16F, normalisé en 8 bits

${COMMON}

void main() {
  vec2 p = uOrigin + (gl_FragCoord.xy / uTexSize) * uSize;

  float e      = seabed(p);
  float biome  = fbm(p * 0.0009 + vec2(101.0, -57.0), 3);
  float detail = fbm(p * 0.085 + vec2(-11.0, 7.0), 2);

  outColor = vec4(e * uEncode.x + uEncode.y, biome, detail, 1.0);
}
`;
