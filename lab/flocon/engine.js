// Moteur : une grille d'hexagones, deux règles possibles.
//
// Les deux règles sont locales et ne connaissent ni gauche ni droite : partant d'un
// seul grain, les six branches (et leurs reflets) restent identiques. On ne calcule donc
// qu'un douzième de la grille. tools/test.mjs vérifie que le résultat est le même
// que sur la grille entière.
//
// Case = (d, m) : d est la distance au centre, m l'écart à la branche la plus proche.

const grids = new Map();
export function grid(N) {
  if (grids.has(N)) return grids.get(N);
  const off = new Int32Array(N + 2);
  for (let d = 0; d <= N; d++) off[d + 1] = off[d] + (d >> 1) + 1;
  const n = off[N + 1], D = new Int16Array(n), M = new Int16Array(n), nb = new Int32Array(n * 6);
  const dirs = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
  for (let d = 0; d <= N; d++) for (let m = 0; m <= d >> 1; m++) {
    const i = off[d] + m; D[i] = d; M[i] = m;
    dirs.forEach(([a, b], k) => {
      const [e, f] = fold(d - m + a, m + b);
      nb[i * 6 + k] = e > N ? n : off[e] + f;       // n = dehors, l'air du nuage
    });
  }
  const g = {N, n, off, D, M, nb};
  grids.set(N, g);
  return g;
}
export function fold(q, r) {
  const a = Math.abs(q), b = Math.abs(r), c = Math.abs(q + r);
  return [Math.max(a, b, c), Math.min(a, b, c)];
}

const NEVER = 1e9;

// Règle 1 — Gel. Une case gèle si son nombre de voisines gelées est dans la règle.
export class Gel {
  constructor(p, R) {
    this.p = p; this.R = R; this.g = grid(R + 2);
    this.t = new Float32Array(this.g.n + 1).fill(NEVER);
    this.t[0] = 0; this.step = 0; this.r = 0; this.done = false;
  }
  count(i, at = this.step) { let c = 0; for (let k = 0; k < 6; k++) if (this.t[this.g.nb[i * 6 + k]] <= at) c++; return c; }
  advance() {
    if (this.done) return;
    const {g, t} = this, now = this.step, lim = g.off[Math.min(g.N, this.r + 1) + 1];
    let grew = false;
    for (let i = 0; i < lim; i++) if (t[i] > now && this.p.rule[this.count(i, now)]) {
      t[i] = now + 1; grew = true; if (g.D[i] > this.r) this.r = g.D[i];
    }
    if (!grew || this.r >= this.R) this.done = true;
    if (grew) this.step++;
  }
  save() { return {step: this.step, r: this.r, done: this.done, t: this.t.slice()}; }
  load(c) { this.step = c.step; this.r = c.r; this.done = c.done; this.t.set(c.t); }
}

// Règle 2 — Vapeur (d'après Reiter, 2005). Chaque case contient de l'eau, et gèle à 1.
//   loin de la glace : la vapeur se partage avec les voisines ;
//   contre la glace  : la case garde tout ce qui arrive, plus un petit apport.
export class Vapeur {
  constructor(p, R) {
    this.p = p; this.R = R; this.g = grid(R + 30);
    const n = this.g.n;
    this.t = new Float32Array(n + 1).fill(NEVER);
    this.u = new Float32Array(n + 1);               // vapeur libre
    this.w = new Float32Array(n + 1);               // reçue à cette étape
    this.v = new Float32Array(n + 1);               // eau retenue contre la glace
    this.b = new Uint8Array(n + 1);                 // touche la glace (ou gelée)
    this.step = 0; this.r = 0; this.done = false;
    this.h = p.hum(0); this.a = p.app(0);
    this.u.fill(this.h);
    this.freeze(0); this.v[0] = 1; this.t[0] = 0;
  }
  freeze(i) {
    const {g, b, u, v} = this;
    if (!b[i]) { b[i] = 1; v[i] = u[i]; u[i] = 0; }
    for (let k = 0; k < 6; k++) { const j = g.nb[i * 6 + k]; if (j < g.n && !b[j]) { b[j] = 1; v[j] = u[j]; u[j] = 0; } }
  }
  weather() {                                        // le flocon entre dans un autre air
    const h = this.p.hum(this.r / this.R), k = h / this.h;
    this.a = this.p.app(this.r / this.R);
    if (k !== 1) { const u = this.u; for (let i = 0; i < u.length; i++) u[i] *= k; this.h = h; }
  }
  advance() {
    if (this.done) return;
    const {g, u, v, w, b, t} = this, nb = g.nb, n = g.n, c = this.p.dif / 12, keep = 1 - this.p.dif / 2, a = this.a;
    for (let i = 0, j = 0; i < n; i++, j += 6)
      w[i] = c * (u[nb[j]] + u[nb[j + 1]] + u[nb[j + 2]] + u[nb[j + 3]] + u[nb[j + 4]] + u[nb[j + 5]]);
    const now = ++this.step, fresh = [];
    for (let i = 0; i < n; i++) {
      if (b[i]) { v[i] += w[i] + a; if (v[i] >= 1 && t[i] === NEVER) { t[i] = now; fresh.push(i); } }
      else u[i] = u[i] * keep + w[i];
    }
    if (fresh.length) {
      const r = this.r;
      for (const i of fresh) { this.freeze(i); if (g.D[i] > this.r) this.r = g.D[i]; }
      if (this.r !== r) this.weather();
      if (this.r >= this.R) this.done = true;
    }
  }
  save() { return {step: this.step, r: this.r, done: this.done, h: this.h, a: this.a, t: this.t.slice(), u: this.u.slice(), v: this.v.slice(), b: this.b.slice()}; }
  load(c) { Object.assign(this, {step: c.step, r: c.r, done: c.done, h: c.h, a: c.a}); this.t.set(c.t); this.u.set(c.u); this.v.set(c.v); this.b.set(c.b); }
}

// ---- Réglages -------------------------------------------------------------
const lerp = (a, b, x) => a + (b - a) * x, cut = (x, k) => Math.round(x * k) / k;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const humOf = x => cut(lerp(0.3, 0.8, clamp(x)), 1e4);
export const appOf = x => cut(0.0001 * Math.pow(1000, clamp(x)), 1e6);
export const difOf = x => cut(lerp(0.4, 2, clamp(x)), 1e3);

export function rng(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// Une météo : deux suites de paliers (humidité, apport) entre −1 et 1, reliés en douceur.
export function weather(seed) {
  const R = rng(seed + 7919), track = () => {
    const k = 3 + Math.floor(R() * 4), pts = [];
    for (let i = 0; i <= k; i++) pts.push([i ? clamp((i + (R() - .5) * .7) / (k + .3)) : 0, R() * 2 - 1]);
    return x => {
      let i = 0; while (i < k && x >= pts[i + 1][0]) i++;
      if (i === k) return pts[k][1];
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      let f = clamp(((x - x0) / (x1 - x0) - .55) / .45); f = f * f * (3 - 2 * f);
      return lerp(y0, y1, f);
    };
  };
  return {hum: track(), app: track()};
}
export function vapeurParams({h, a, d, w, seed}) {
  const m = weather(seed), H = x => clamp(h + m.hum(x) * w * .35), A = x => clamp(a + m.app(x) * w * .5);
  return {hum: x => humOf(H(x)), app: x => appOf(A(x)), dif: difOf(d), H, A};
}
export function randomVapeur(seed) {
  const R = rng(seed);
  return {seed, h: cut(.05 + R() * .5, 100), a: cut(.08 + R() * .47, 100), d: cut(.3 + R() * .5, 100), w: cut(.5 + R() * .5, 100)};
}
