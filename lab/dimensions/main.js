'use strict';
// ─────────────────────────────────────────────────────────────
// Dimensions — simulateur de déplacement de 0 à N dimensions.
// Axe 1 (y) = gravité. Les autres axes sont horizontaux et libres.
// ─────────────────────────────────────────────────────────────

const AX = ['x', 'y', 'z', 'w', 'v', 'u', 't', 's', 'r'];
const MAXN = 9;
const L = 8;          // demi-taille du monde sur les axes horizontaux
const HMAX = 6;       // hauteur affichée
const PS = 0.6;       // taille du personnage
const SPEED = 5, G = 26, JUMP = 10;
const D4 = 5;         // distance de projection pour les axes cachés
const MOV = [0, 2, 3, 4, 5, 6, 7, 8];               // axes déplaçables
const PAIRS = [[0, 2], [3, 4], [5, 6], [7, 8]];

const INK = '#1d1d1f', ACC = '#e4572e', BG = '#f2f0eb';

// ── état ─────────────────────────────────────────────────────
const S = {
  layout: 'grille',      // 'grille' | 'simple'
  focusN: 3,             // monde sélectionné
  viewM: 3,              // vue en mode simple
  mode: 'coupe',         // 'coupe' | 'projection'
  cam: '3p',             // '3p' | 'pov'
  pair: 0,
  yaw: 0, pitch: 0.38,
  axes: {},              // "N,M" → tableau d'axes affichés
};

// ── monde ────────────────────────────────────────────────────
function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

function playerBox(w) {
  const min = [], max = [];
  for (let i = 0; i < w.N; i++) {
    if (i === 1) { min.push(w.p[1]); max.push(w.p[1] + PS); }
    else { min.push(w.p[i] - PS / 2); max.push(w.p[i] + PS / 2); }
  }
  return { min, max };
}
function center(w) { const c = w.p.slice(); if (w.N > 1) c[1] += PS / 2; return c; }

function overlap(a, b, m) {
  for (let i = 0; i < a.min.length; i++)
    if (!(a.min[i] < b.max[i] + m && a.max[i] > b.min[i] - m)) return false;
  return true;
}

function makeWorld(N) {
  const w = { N, p: new Array(N).fill(0), vy: 0, ground: true, boxes: [] };
  if (!N) return w;
  // l'objet témoin : un hypercube de côté 1,6
  const min = [], max = [];
  for (let i = 0; i < N; i++) {
    if (i === 0) { min.push(2.4); max.push(4); }
    else if (i === 1) { min.push(0); max.push(1.6); }
    else { min.push(-0.8); max.push(0.8); }
  }
  w.boxes.push({ min, max, witness: true });
  if (N < 2) return w;
  const r = rng(N * 7919 + 13), want = Math.min(3 + N, 9);
  for (let t = 0; t < 400 && w.boxes.length < want; t++) {
    const mn = [], mx = [];
    for (let i = 0; i < N; i++) {
      if (i === 1) {
        const fl = r() < 0.45, y0 = fl ? 1.2 + r() * 1.6 : 0, h = fl ? 0.3 + r() * 0.4 : 0.6 + r() * 1.4;
        mn.push(y0); mx.push(y0 + h);
      } else {
        const c = (r() * 2 - 1) * (L - 1.5), s = 0.8 + r() * 1.8;
        mn.push(c - s / 2); mx.push(c + s / 2);
      }
    }
    if (N >= 4 && r() < 0.35) { const h = 2 + Math.floor(r() * (N - 2)); mn[h] = -L; mx[h] = L; }
    const b = { min: mn, max: mx };
    if (overlap(b, playerBox(w), 0.9)) continue;
    if (w.boxes.some(o => overlap(b, o, 0.3))) continue;
    w.boxes.push(b);
  }
  return w;
}

function moveAxis(w, i, d) {
  w.p[i] += d;
  let blocked = false;
  if (i === 1) { if (w.p[1] < 0) { w.p[1] = 0; blocked = true; } }
  else {
    const lim = L - PS / 2;
    if (w.p[i] > lim) { w.p[i] = lim; blocked = true; }
    if (w.p[i] < -lim) { w.p[i] = -lim; blocked = true; }
  }
  for (const b of w.boxes) {
    if (!overlap(playerBox(w), b, 0)) continue;
    const lo = i === 1 ? 0 : PS / 2, hi = i === 1 ? PS : PS / 2;
    w.p[i] = d > 0 ? b.min[i] - hi - 1e-4 : b.max[i] + lo + 1e-4;
    blocked = true;
  }
  return !blocked;
}

function step(w, dt, inp) {
  const N = w.N;
  if (!N) return;
  for (let i = 0; i < N; i++) if (i !== 1 && inp.mv[i]) moveAxis(w, i, inp.mv[i] * SPEED * dt);
  if (N < 2) return;
  const jump = inp.jump || (N === 2 && inp.up && S.pair === 0);
  if (jump && w.ground) { w.vy = JUMP; w.ground = false; }
  w.vy -= G * dt;
  const falling = w.vy < 0;
  w.ground = false;
  if (!moveAxis(w, 1, w.vy * dt)) { if (falling) w.ground = true; w.vy = 0; }
}

const worlds = [];
for (let n = 0; n <= MAXN; n++) worlds.push(makeWorld(n));

// ── entrées ─────────────────────────────────────────────────
const keys = new Set();
function input() {
  const k = c => keys.has(c);
  const kx = (k('arrowright') || k('d') ? 1 : 0) - (k('arrowleft') || k('q') || k('a') ? 1 : 0);
  const up = k('arrowup') || k('z') || k('w');
  const ky = (up ? 1 : 0) - (k('arrowdown') || k('s') ? 1 : 0);
  const mv = new Array(MAXN).fill(0);
  let [a, b] = PAIRS[S.pair];
  let x = kx, y = ky;
  const n = Math.hypot(x, y); if (n > 1) { x /= n; y /= n; }
  if (S.pair === 0 && S.layout === 'simple' && S.viewM === 3) {
    const c = Math.cos(S.yaw), s = Math.sin(S.yaw);
    mv[0] = x * c + y * s; mv[2] = -x * s + y * c;
  } else { mv[a] = x; mv[b] = y; }
  return { mv, up, jump: k(' ') };
}

function maxDimShown() { return S.layout === 'grille' ? gridRows() : S.focusN; }
function gridRows() { return Math.max(5, S.focusN); }
function pairCount() { const D = maxDimShown(); return Math.max(1, PAIRS.filter(p => p[0] < D).length); }

addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (k === 'tab') { e.preventDefault(); S.pair = (S.pair + 1) % pairCount(); ui(); return; }
  if (/^[0-9]$/.test(k)) { S.focusN = +k; S.pair = Math.min(S.pair, pairCount() - 1); ui(); return; }
  if (k === 'g') { S.layout = S.layout === 'grille' ? 'simple' : 'grille'; ui(); return; }
  if (k === 'escape') { S.layout = 'grille'; ui(); return; }
  if (k === 'c') { S.mode = S.mode === 'coupe' ? 'projection' : 'coupe'; ui(); return; }
  if (k === 'p') { S.cam = S.cam === '3p' ? 'pov' : '3p'; ui(); return; }
  if (k === 'v') { S.viewM = (S.viewM + 1) % 4; ui(); return; }
  if (k.startsWith('arrow') || k === ' ') e.preventDefault();
  keys.add(k);
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());

// ── axes affichés ───────────────────────────────────────────
function viewAxes(N, M) {
  const key = N + ',' + M;
  if (!S.axes[key]) { const a = []; for (let i = 0; i < M; i++) a.push(i < N ? i : null); S.axes[key] = a; }
  return S.axes[key];
}
function cycleAxis(N, M, k) {
  const A = viewAxes(N, M);
  let a = A[k];
  for (let t = 0; t < N; t++) { a = (a + 1) % N; if (!A.some((o, j) => j !== k && o === a)) break; }
  A[k] = a;
}

// ── géométrie : boîte N-D → points M-D ──────────────────────
function boxGeom(w, box, A, mode, c) {
  const N = w.N, hidden = [];
  for (let i = 0; i < N; i++) if (!A.includes(i)) hidden.push(i);
  const verts = [], edges = [];
  if (mode === 'coupe') {
    for (const h of hidden) if (c[h] < box.min[h] || c[h] > box.max[h]) return null;
    const ax = []; A.forEach((a, j) => { if (a !== null) ax.push(j); });
    const k = ax.length;
    for (let m = 0; m < (1 << k); m++) {
      const q = A.map(() => 0);
      ax.forEach((j, b) => { q[j] = (m >> b & 1) ? box.max[A[j]] : box.min[A[j]]; });
      verts.push(q);
      for (let b = 0; b < k; b++) if (!(m >> b & 1)) edges.push([m, m | 1 << b]);
    }
    return { verts, edges, alpha: 1 };
  }
  // projection : perspective le long des axes cachés, centrée sur le personnage
  let d2 = 0;
  for (const h of hidden) { const g = Math.max(0, box.min[h] - c[h], c[h] - box.max[h]); d2 += g * g; }
  const alpha = 1 / (1 + Math.sqrt(d2) * 0.35);
  const v = new Array(N);
  for (let m = 0; m < (1 << N); m++) {
    for (let i = 0; i < N; i++) v[i] = (m >> i & 1) ? box.max[i] : box.min[i];
    let s = 1;
    for (const h of hidden) s *= D4 / (D4 + Math.max(-3, Math.min(30, v[h] - c[h])));
    verts.push(A.map(a => a === null ? 0 : c[a] + (v[a] - c[a]) * s));
    for (let b = 0; b < N; b++) if (!(m >> b & 1)) edges.push([m, m | 1 << b]);
  }
  return { verts, edges, alpha };
}

// ── rendu ────────────────────────────────────────────────────
const cv = document.getElementById('c'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(2, devicePixelRatio || 1);
  W = cv.clientWidth; H = cv.clientHeight;
  cv.width = W * DPR; cv.height = H * DPR;
}
addEventListener('resize', resize); resize();

function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`;
}
function axisRange(a) { return a === null ? [-1, 1] : a === 1 ? [0, HMAX] : [-L, L]; }

// renvoie un projecteur M-D → écran pour la cellule
function projector(w, M, A, r) {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  if (M === 0) return { kind: 0, f: () => [cx, cy, 1] };
  if (M === 1) {
    const [a0, a1] = axisRange(A[0]), s = (r.w * 0.88) / (a1 - a0), mid = (a0 + a1) / 2;
    return { kind: 1, s, f: q => [cx + (q[0] - mid) * s, cy, 1] };
  }
  if (M === 2) {
    const rx = axisRange(A[0]), ry = axisRange(A[1]);
    const s = Math.min((r.w * 0.9) / (rx[1] - rx[0]), (r.h * 0.82) / (ry[1] - ry[0]));
    const mx = (rx[0] + rx[1]) / 2, my = (ry[0] + ry[1]) / 2;
    return { kind: 2, s, rx, ry, f: q => [cx + (q[0] - mx) * s, cy - (q[1] - my) * s, 1] };
  }
  // M === 3 : caméra
  const c = center(w), T = A.map(a => a === null ? 0 : c[a]);
  const cy_ = Math.cos(S.yaw), sy = Math.sin(S.yaw);
  const R = [cy_, 0, -sy];
  let eye, F;
  if (S.cam === 'pov') {
    eye = [T[0], T[1] + 0.25, T[2]];
    const pp = 0.12;
    F = [sy * Math.cos(pp), -Math.sin(pp), cy_ * Math.cos(pp)];
  } else {
    const dist = 7, p = S.pitch;
    eye = [T[0] - sy * dist * Math.cos(p), T[1] + dist * Math.sin(p), T[2] - cy_ * dist * Math.cos(p)];
    F = [T[0] - eye[0], T[1] - eye[1], T[2] - eye[2]];
    const n = Math.hypot(...F); F = F.map(x => x / n);
  }
  const U = [F[1] * R[2] - F[2] * R[1], F[2] * R[0] - F[0] * R[2], F[0] * R[1] - F[1] * R[0]];
  const foc = Math.min(r.w, r.h) * 1.0;
  const view = q => {
    const d = [q[0] - eye[0], q[1] - eye[1], q[2] - eye[2]];
    return [d[0] * R[0] + d[1] * R[1] + d[2] * R[2], d[0] * U[0] + d[1] * U[1] + d[2] * U[2], d[0] * F[0] + d[1] * F[1] + d[2] * F[2]];
  };
  const scr = v => [cx + v[0] / v[2] * foc, cy - v[1] / v[2] * foc, v[2]];
  return { kind: 3, view, scr, T };
}

const NEAR = 0.15;
function line3(P, a, b) {
  let va = P.view(a), vb = P.view(b);
  if (va[2] < NEAR && vb[2] < NEAR) return;
  if (va[2] < NEAR || vb[2] < NEAR) {
    const t = (NEAR - va[2]) / (vb[2] - va[2]);
    const m = [va[0] + (vb[0] - va[0]) * t, va[1] + (vb[1] - va[1]) * t, NEAR];
    if (va[2] < NEAR) va = m; else vb = m;
  }
  const A = P.scr(va), B = P.scr(vb);
  ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]);
}

function drawGeom(P, g, color, solid, lw) {
  if (!g) return;
  ctx.globalAlpha = g.alpha;
  if (P.kind === 3) {
    ctx.strokeStyle = color; ctx.lineWidth = lw;
    ctx.beginPath();
    for (const [i, j] of g.edges) line3(P, g.verts[i], g.verts[j]);
    ctx.stroke();
  } else {
    const pts = g.verts.map(P.f);
    if (P.kind === 1 || solid) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
      ctx.fillStyle = color;
      if (P.kind === 1) ctx.fillRect(x0, y0 - 4, Math.max(2, x1 - x0), 8);
      else ctx.fillRect(x0, y0, Math.max(1.5, x1 - x0), Math.max(1.5, y1 - y0));
    } else {
      ctx.strokeStyle = color; ctx.lineWidth = lw;
      ctx.beginPath();
      for (const [i, j] of g.edges) { ctx.moveTo(pts[i][0], pts[i][1]); ctx.lineTo(pts[j][0], pts[j][1]); }
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

function drawFrame(P, A) {
  ctx.strokeStyle = rgba(INK, 0.16); ctx.lineWidth = 1;
  ctx.beginPath();
  if (P.kind === 1) {
    const [a, b] = axisRange(A[0]), p = P.f([a]), q = P.f([b]);
    ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]);
  } else if (P.kind === 2) {
    const a = P.f([P.rx[0], P.ry[0]]), b = P.f([P.rx[1], P.ry[1]]);
    ctx.rect(a[0], b[1], b[0] - a[0], a[1] - b[1]);
    ctx.stroke(); ctx.beginPath();
    if (A[1] === 1) { ctx.strokeStyle = rgba(INK, 0.7); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], a[1]); }
  } else if (P.kind === 3) {
    const ex = a => a === null ? [0, 0] : a === 1 ? [0, HMAX] : [-L, L];
    const X = ex(A[0]), Z = ex(A[2]);
    if (A[1] === 1 || A[1] === null) {
      for (let x = X[0]; x <= X[1] + 1e-6; x += 2) line3(P, [x, 0, Z[0]], [x, 0, Z[1]]);
      for (let z = Z[0]; z <= Z[1] + 1e-6; z += 2) line3(P, [X[0], 0, z], [X[1], 0, z]);
    } else {
      const Y = ex(A[1]);
      for (const y of Y) for (const z of Z) line3(P, [X[0], y, z], [X[1], y, z]);
      for (const x of X) for (const z of Z) line3(P, [x, Y[0], z], [x, Y[1], z]);
      for (const x of X) for (const y of Y) line3(P, [x, y, Z[0]], [x, y, Z[1]]);
    }
  }
  ctx.stroke();
}

// distance (Chebyshev) entre le personnage et l'objet le plus proche
function nearest(w) {
  const pb = playerBox(w); let best = Infinity;
  for (const b of w.boxes) {
    let g = 0;
    for (let i = 0; i < w.N; i++) g = Math.max(g, b.min[i] - pb.max[i], pb.min[i] - b.max[i]);
    best = Math.min(best, Math.max(0, g));
  }
  return best;
}

function drawView(w, M, r, big) {
  const A = viewAxes(w.N, M);
  const P = projector(w, M, A, r);
  ctx.save();
  ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();

  if (M === 0 || w.N === 0) {
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2, rad = big ? 7 : 4;
    if (w.N > 0) {
      const d = nearest(w);
      const k = S.mode === 'coupe' ? (d < 0.02 ? 1 : 0) : Math.exp(-d * 0.5);
      if (k > 0.01) {
        ctx.strokeStyle = rgba(INK, k * 0.8); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(cx, cy, rad + 4 + (1 - k) * (big ? 40 : 14), 0, 7); ctx.stroke();
      }
    }
    ctx.fillStyle = w.N === 0 ? INK : ACC;
    ctx.beginPath(); ctx.arc(cx, cy, rad, 0, 7); ctx.fill();
    ctx.restore();
    return;
  }

  drawFrame(P, A);
  const c = center(w), solid = S.mode === 'coupe';
  const lw = big ? 1.6 : 1.1;
  if (P.kind === 3 && A[1] === 1) {                // ombre au sol
    const s = P.view([P.T[0], 0, P.T[2]]);
    if (s[2] > NEAR) { const p = P.scr(s); ctx.fillStyle = rgba(INK, 0.18); ctx.beginPath(); ctx.ellipse(p[0], p[1], 0.35 * Math.min(r.w, r.h) / s[2], 0.12 * Math.min(r.w, r.h) / s[2], 0, 0, 7); ctx.fill(); }
  }
  for (const b of w.boxes) drawGeom(P, boxGeom(w, b, A, S.mode, c), b.witness ? INK : rgba(INK, 0.5), solid, b.witness ? lw * 1.3 : lw);
  if (!(P.kind === 3 && S.cam === 'pov')) drawGeom(P, boxGeom(w, playerBox(w), A, S.mode, c), ACC, solid, lw * 1.6);
  ctx.restore();
}

function hiddenGauges(w, M, x, y) {
  const A = viewAxes(w.N, M), c = center(w);
  const hid = []; for (let i = 0; i < w.N; i++) if (!A.includes(i)) hid.push(i);
  const tw = 160;
  hid.forEach((h, k) => {
    const yy = y - (hid.length - 1 - k) * 18;
    const [a, b] = axisRange(h), X = v => x + 16 + (v - a) / (b - a) * tw;
    ctx.fillStyle = rgba(INK, 0.5); ctx.fillText(AX[h], x, yy + 4);
    ctx.fillStyle = rgba(INK, 0.15); ctx.fillRect(X(a), yy, tw, 1);
    for (const bx of w.boxes) { ctx.fillStyle = rgba(INK, bx.witness ? 0.6 : 0.25); ctx.fillRect(X(Math.max(a, bx.min[h])), yy - 2, Math.max(1, X(Math.min(b, bx.max[h])) - X(Math.max(a, bx.min[h]))), 5); }
    ctx.fillStyle = ACC; ctx.fillRect(X(c[h]) - 1, yy - 5, 3, 11);
  });
}

// ── mise en page ────────────────────────────────────────────
let cells = [], rowLabels = [];
function layoutGrid() {
  const rows = gridRows() + 1, cols = 4;
  const ml = 64, mt = 30, gap = 6, pad = 12;
  const cw = (W - ml - pad - gap * (cols - 1)) / cols;
  const ch = (H - mt - pad - gap * (rows - 1)) / rows;
  cells = []; rowLabels = [];
  for (let n = 0; n < rows; n++) {
    const y = mt + n * (ch + gap);
    rowLabels.push({ n, x: 0, y, w: ml, h: ch });
    for (let m = 0; m < cols; m++) cells.push({ n, m, x: ml + m * (cw + gap), y, w: cw, h: ch });
  }
  return { ml, mt, cw, gap };
}

function tag(n, m) { return m === n ? 'naturel' : m > n ? 'plongé' : S.mode; }

function render() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
  ctx.font = '11px ui-monospace, "SF Mono", Menlo, monospace';
  ctx.textBaseline = 'alphabetic';

  if (S.layout === 'grille') {
    const g = layoutGrid();
    ctx.fillStyle = rgba(INK, 0.5);
    for (let m = 0; m < 4; m++) ctx.fillText('vue ' + m + 'D', g.ml + m * (g.cw + g.gap), 18);
    for (const rl of rowLabels) {
      const on = rl.n === S.focusN;
      ctx.fillStyle = on ? INK : rgba(INK, 0.5);
      ctx.fillText((on ? '› ' : '  ') + 'monde ' + rl.n + 'D', 2, rl.y + rl.h / 2 + 4);
    }
    for (const c of cells) {
      const w = worlds[c.n], diag = c.m === Math.min(c.n, 3);
      ctx.strokeStyle = rgba(INK, diag ? 0.55 : 0.12); ctx.lineWidth = 1;
      if (c.m > c.n) ctx.setLineDash([3, 4]);
      ctx.strokeRect(c.x + 0.5, c.y + 0.5, c.w - 1, c.h - 1);
      ctx.setLineDash([]);
      drawView(w, c.m, { x: c.x + 1, y: c.y + 1, w: c.w - 2, h: c.h - 2 }, false);
      ctx.fillStyle = rgba(INK, 0.38);
      ctx.fillText(c.n + '→' + c.m + ' ' + tag(c.n, c.m), c.x + 6, c.y + 14);
    }
  } else {
    const w = worlds[S.focusN], M = S.viewM;
    drawView(w, M, { x: 0, y: 0, w: W, h: H }, true);
    ctx.fillStyle = INK;
    const A = viewAxes(w.N, M).filter(a => a !== null).map(a => AX[a]).join(' ');
    ctx.fillText(`monde ${w.N}D · vue ${M}D · ${tag(w.N, M)}${A ? ' · axes ' + A : ''}`, 16, 24);
    if (w.N === 0) {
      ctx.fillStyle = rgba(INK, 0.5); ctx.textAlign = 'center';
      ctx.fillText('0D — un point. Rien ne bouge.', W / 2, H / 2 + 40);
      ctx.fillText('appuie sur 1', W / 2, H / 2 + 58);
      ctx.textAlign = 'left';
    } else if (M > 0 && M < w.N) hiddenGauges(w, M, 16, H - 20);
  }
}

// ── souris ──────────────────────────────────────────────────
let drag = null;
cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, moved: false }; cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 4) return;
  drag.moved = true;
  S.yaw -= dx * 0.008;
  S.pitch = Math.max(0.05, Math.min(1.3, S.pitch + dy * 0.005));
  drag.x = e.clientX; drag.y = e.clientY;
});
cv.addEventListener('pointerup', e => {
  const d = drag; drag = null;
  if (!d || d.moved || S.layout !== 'grille') return;
  const x = e.clientX, y = e.clientY, hit = o => x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h;
  const c = cells.find(hit);
  if (c) { S.focusN = c.n; S.viewM = c.m; S.layout = 'simple'; ui(); return; }
  const r = rowLabels.find(hit);
  if (r) { S.focusN = r.n; ui(); }
});

// ── barre ───────────────────────────────────────────────────
const $ = id => document.getElementById(id);
function btn(label, on, fn, cls) {
  const b = document.createElement('button');
  b.textContent = label; if (on) b.classList.add('on'); if (cls) b.classList.add(cls);
  b.onclick = () => { fn(); ui(); b.blur(); };
  return b;
}
function ui() {
  S.pair = Math.min(S.pair, pairCount() - 1);
  $('bLayout').textContent = S.layout === 'grille' ? 'grille' : 'simple';
  $('bLayout').onclick = () => { S.layout = S.layout === 'grille' ? 'simple' : 'grille'; ui(); $('bLayout').blur(); };
  const gw = $('gWorld'); gw.replaceChildren();
  for (let n = 0; n <= MAXN; n++) gw.append(btn(String(n), n === S.focusN, () => { S.focusN = n; }));
  $('grpView').classList.toggle('hide', S.layout === 'grille');
  const gv = $('gView'); gv.replaceChildren();
  for (let m = 0; m < 4; m++) gv.append(btn(m + 'D', m === S.viewM, () => { S.viewM = m; }));
  $('bMode').textContent = S.mode;
  $('bMode').onclick = () => { S.mode = S.mode === 'coupe' ? 'projection' : 'coupe'; ui(); $('bMode').blur(); };
  $('bCam').textContent = S.cam === '3p' ? '3e personne' : 'POV';
  $('bCam').onclick = () => { S.cam = S.cam === '3p' ? 'pov' : '3p'; ui(); $('bCam').blur(); };
  const ga = $('gAxes'); ga.replaceChildren();
  const showAxes = S.layout === 'simple' && S.focusN > 1 && S.viewM > 0;
  $('grpAxes').classList.toggle('hide', !showAxes);
  if (showAxes) viewAxes(S.focusN, S.viewM).forEach((a, k) => {
    if (a !== null) ga.append(btn(AX[a], false, () => cycleAxis(S.focusN, S.viewM, k)));
  });
  $('bPair').textContent = PAIRS[S.pair].map(a => AX[a]).join('·');
  $('bPair').onclick = () => { S.pair = (S.pair + 1) % pairCount(); ui(); $('bPair').blur(); };
}
ui();

// ── boucle ──────────────────────────────────────────────────
let last = performance.now();
function frame(t) {
  const dt = Math.min(1 / 30, (t - last) / 1000); last = t;
  const inp = input();
  for (const w of worlds) { step(w, dt / 2, inp); step(w, dt / 2, inp); }
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
