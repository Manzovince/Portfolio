// Monde procédural : relief des fonds marins + houle.
// Miroir CPU de src/shaders/common.js — garder les deux synchronisés.

import { fbm } from './noise.js';

export const SEA_LEVEL = 0;

/** Altitude du fond en mètres. Négatif = sous l'eau, positif = terre émergée. */
export function seabed(x, z) {
  const qx0 = x * 0.0016, qz0 = z * 0.0016;

  // Déformation du domaine : casse la régularité du fbm, crée des archipels.
  const w1 = fbm(qx0 * 0.55 + 17.3, qz0 * 0.55 + 5.1, 3);
  const w2 = fbm(qx0 * 0.55 - 9.2, qz0 * 0.55 + 31.7, 3);
  const qx = qx0 + (w1 - 0.5) * 0.85;
  const qz = qz0 + (w2 - 0.5) * 0.85;

  const n = fbm(qx, qz, 5);
  const t = n - 0.62;

  // Courbes distinctes de part et d'autre du trait de côte :
  // pentes douces près du rivage, fosses profondes au large.
  let e = t > 0 ? t * t * 300 : -Math.pow(-t, 1.25) * 135;

  // Bancs de sable et récifs, atténués loin du niveau de la mer.
  const d = fbm(x * 0.006 + 3.0, z * 0.006 - 2.0, 4) - 0.5;
  e += d * 6.0 * Math.exp(-Math.abs(e) * 0.06);

  // Relief propre aux terres émergées : collines puis dunes.
  const t2 = clamp01(e / 8);
  const land = t2 * t2 * (3 - 2 * t2);
  e += (fbm(x * 0.028 - 31.0, z * 0.028 + 12.0, 4) - 0.5) * 11.0 * land;
  e += (fbm(x * 0.115 + 5.0, z * 0.115 + 44.0, 3) - 0.5) * 2.4 * land;
  return e;
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

/** Profondeur d'eau en mètres (0 sur la terre ferme). */
export function depthAt(x, z) {
  return Math.max(0, -seabed(x, z));
}

// --- Houle -------------------------------------------------------------
// Somme de 6 trains de vagues, dispersion en eau profonde (ω = √(g·k)).
//
// La direction de houle est CONSTANTE, et volontairement décorrélée du vent.
// La phase vaut dot(direction, position_monde) : si la direction bougeait,
// le déphasage croîtrait avec la distance à l'origine et la mer semblerait
// s'agiter de plus en plus au fil de la navigation.
export const SWELL_DIR = 2.35;

export const WAVE_COUNT = 6;
const G = 9.81;

/** Hauteur de la surface libre en (x, z) à l'instant t, direction du vent windDir. */
export function waveHeight(x, z, t, windDir) {
  let amp = 0.32, freq = 0.20, h = 0;
  for (let i = 0; i < WAVE_COUNT; i++) {
    const a = windDir + (((i * 0.618034) % 1) * 2 - 1) * 1.25;
    const dx = Math.cos(a), dz = Math.sin(a);
    const w = Math.sqrt(G * freq) * 0.8;
    h += amp * Math.sin((dx * x + dz * z) * freq + t * w);
    amp *= 0.60;
    freq *= 1.78;
  }
  return h;
}

/** Pente de la surface (∂h/∂x, ∂h/∂z), utilisée pour le roulis du bateau. */
export function waveSlope(x, z, t, windDir) {
  let amp = 0.32, freq = 0.20, gx = 0, gz = 0;
  for (let i = 0; i < WAVE_COUNT; i++) {
    const a = windDir + (((i * 0.618034) % 1) * 2 - 1) * 1.25;
    const dx = Math.cos(a), dz = Math.sin(a);
    const w = Math.sqrt(G * freq) * 0.8;
    const c = Math.cos((dx * x + dz * z) * freq + t * w) * amp * freq;
    gx += dx * c;
    gz += dz * c;
    amp *= 0.60;
    freq *= 1.78;
  }
  return [gx, gz];
}
