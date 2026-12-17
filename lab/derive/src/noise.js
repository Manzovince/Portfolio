// Bruit procédural — miroir CPU exact de src/shaders/common.js (GLSL).
// Toute modification ici doit être reportée à l'identique côté shader,
// sinon la physique du bateau et le rendu divergent.

// Hash entier (PCG-like) : reproductible bit à bit entre JS et GLSL ES 3.0.
function uhash(x, y) {
  let vx = (Math.imul(x >>> 0, 1664525) + 1013904223) >>> 0;
  let vy = (Math.imul(y >>> 0, 1664525) + 1013904223) >>> 0;
  vx = (vx + Math.imul(vy, 1664525)) >>> 0;
  vy = (vy + Math.imul(vx, 1664525)) >>> 0;
  vx = (vx ^ (vx >>> 16)) >>> 0;
  vy = (vy ^ (vy >>> 16)) >>> 0;
  vx = (vx + Math.imul(vy, 1664525)) >>> 0;
  vy = (vy + Math.imul(vx, 1664525)) >>> 0;
  vx = (vx ^ (vx >>> 16)) >>> 0;
  return vx >>> 0;
}

// 24 bits seulement : exactement représentable en float32 comme en float64.
function h01(x, y) {
  return (uhash(x | 0, y | 0) & 0xffffff) / 16777215;
}

export function vnoise(px, py) {
  const ix = Math.floor(px), iy = Math.floor(py);
  const fx = px - ix, fy = py - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = h01(ix, iy);
  const b = h01(ix + 1, iy);
  const c = h01(ix, iy + 1);
  const d = h01(ix + 1, iy + 1);
  const top = a + (b - a) * ux;
  const bot = c + (d - c) * ux;
  return top + (bot - top) * uy;
}

// mat2(0.80, 0.60, -0.60, 0.80) en GLSL (colonnes) → rotation ci-dessous.
export function fbm(px, py, oct) {
  let amp = 0.5, sum = 0, x = px, y = py;
  for (let i = 0; i < oct; i++) {
    sum += amp * vnoise(x, y);
    const nx = (0.8 * x - 0.6 * y) * 2.03;
    const ny = (0.6 * x + 0.8 * y) * 2.03;
    x = nx; y = ny;
    amp *= 0.5;
  }
  return sum;
}
