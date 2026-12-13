'use strict';
// ─────────────────────────────────────────────────────────────
// Dimensions — niveau 1.
// Le monde est 4D (x, y, z, w). Le personnage « vit » en dimension d :
// il ne bouge que sur les d premiers axes et ne voit que la coupe
// du monde à sa position sur les autres. y = gravité (dès la 2D).
// ─────────────────────────────────────────────────────────────

const INK = '#1d1d1f', ACC = '#e4572e', BG = '#f2f0eb';
const PS = 0.6, SPEED = 5, GRAV = 26, JUMP = 10;
const ZH = 4, WH = 4;                 // demi-largeur du couloir en z et w
const ALLZ = [-ZH, ZH], ALLW = [-WH, WH];
const XMIN = -2, XMAX = 62.5;

function B(x0, x1, y0, y1, z = ALLZ, w = ALLW, extra = {}) {
  return { min: [x0, y0, z[0], w[0]], max: [x1, y1, z[1], w[1]], ...extra };
}

// ── le niveau ───────────────────────────────────────────────
const LEVEL = [
  // sols (épaisseur 1, dessus à y = 0)
  B(-2, 17, -1, 0, ALLZ, ALLW, { floor: 1 }),
  B(19, 30, -1, 0, ALLZ, ALLW, { floor: 1 }),
  B(30, 33, -1, 0, [0.5, ZH], ALLW, { floor: 1 }),
  B(33, 36, -1, 0, [-ZH, 1.5], ALLW, { floor: 1 }),
  B(36, 40, -1, 0, ALLZ, ALLW, { floor: 1 }),
  B(39.5, 45.5, -1, 0, ALLZ, [-WH, -1.5], { floor: 1 }),   // pont, seulement en w < −1,5
  B(45, 48, -1, 0, ALLZ, ALLW, { floor: 1 }),
  B(56, 62.5, -1, 0, ALLZ, ALLW, { floor: 1 }),
  // obstacles
  B(10, 11, 0, 1.2, ALLZ, ALLW, { unlock: 2 }),             // mur bas : il faut sauter
  B(13, 15, 0, 0.8),                                         // marche
  B(24, 25, 0, 8, [-ZH, 1.5], ALLW, { unlock: 3 }),          // mur haut, ouvert en z > 1,5
  B(37, 38, 0, 8, ALLZ, [-WH, 1], { unlock: 4 }),            // mur total en 3D, ouvert en w > 1
];
const GOAL = B(59, 60.5, 0, 1.5, [-1, 1], [-1, 1], { goal: 1 });
const CHECKPOINTS = [12, 26, 38.6, 46];

// ── état ────────────────────────────────────────────────────
const G = {};
function reset() {
  Object.assign(G, {
    p: [0, 0, 0, 0], vy: 0, ground: true, d: 1, unlocked: 1,
    prevD: 1, switchT: -1, cp: null, cpIndex: -1,
    t: 0, started: false, won: false, deaths: 0, flash: 0,
    cam: null,
  });
  G.cp = { p: G.p.slice(), d: 1 };
}
reset();

function pbox(p = G.p) {
  return { min: [p[0] - PS / 2, p[1], p[2] - PS / 2, p[3] - PS / 2], max: [p[0] + PS / 2, p[1] + PS, p[2] + PS / 2, p[3] + PS / 2] };
}
function overlap(a, b) {
  for (let i = 0; i < 4; i++) if (!(a.min[i] < b.max[i] && a.max[i] > b.min[i])) return false;
  return true;
}

function moveAxis(i, dv) {
  if (!dv) return true;
  const p = G.p;
  p[i] += dv;
  let free = true;
  const lim = i === 0 ? [XMIN + PS / 2, XMAX - PS / 2] : i === 2 ? [-ZH + PS / 2, ZH - PS / 2] : i === 3 ? [-WH + PS / 2, WH - PS / 2] : null;
  if (lim) { if (p[i] < lim[0]) { p[i] = lim[0]; free = false; } if (p[i] > lim[1]) { p[i] = lim[1]; free = false; } }
  for (const b of LEVEL) {
    if (!overlap(pbox(), b)) continue;
    const lo = i === 1 ? 0 : PS / 2, hi = i === 1 ? PS : PS / 2;
    p[i] = dv > 0 ? b.min[i] - hi - 1e-4 : b.max[i] + lo + 1e-4;
    free = false;
    if (b.unlock && b.unlock > G.unlocked && i === 0) { G.unlocked = b.unlock; G.flash = 1; }
  }
  return free;
}

function setDim(d) {
  if (d < 1 || d > G.unlocked || d === G.d || G.won) return;
  G.prevD = G.d; G.d = d; G.switchT = 0;
  if (d === 1) G.vy = 0;               // en 1D, y est figé : plus de chute
}

function respawn() {
  G.p = G.cp.p.slice(); G.d = G.cp.d; G.vy = 0; G.deaths++;
  G.prevD = G.d; G.switchT = -1;
}

const keys = new Set();
function step(dt) {
  if (G.won) return;
  const k = c => keys.has(c);
  const kx = (k('arrowright') || k('d') ? 1 : 0) - (k('arrowleft') || k('q') ? 1 : 0);
  const up = k('arrowup') || k('z'), dn = k('arrowdown') || k('s');
  const kz = (up ? 1 : 0) - (dn ? 1 : 0);
  const kw = (k('e') ? 1 : 0) - (k('a') ? 1 : 0);
  const d = G.d;
  if (kx || kz || kw || k(' ')) G.started = true;
  if (G.started) G.t += dt;

  moveAxis(0, kx * SPEED * dt);
  if (d >= 3) moveAxis(2, kz * SPEED * dt);
  if (d >= 4) moveAxis(3, kw * SPEED * 0.8 * dt);
  if (d >= 2) {
    const jump = k(' ') || (d === 2 && up);
    if (jump && G.ground) { G.vy = JUMP; G.ground = false; }
    G.vy -= GRAV * dt;
    const falling = G.vy < 0;
    G.ground = false;
    if (!moveAxis(1, G.vy * dt)) { if (falling) G.ground = true; G.vy = 0; }
  }
  if (G.p[1] < -5) respawn();

  for (let i = G.cpIndex + 1; i < CHECKPOINTS.length; i++)
    if (G.p[0] > CHECKPOINTS[i] && G.ground) { G.cpIndex = i; G.cp = { p: G.p.slice(), d: G.d }; }

  if (overlap(pbox(), GOAL)) G.won = true;
  if (G.switchT >= 0) { G.switchT += dt; if (G.switchT > 0.35) G.switchT = -1; }
  G.flash = Math.max(0, G.flash - dt * 0.8);
}

addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (/^[1-4]$/.test(k)) { setDim(+k); return; }
  if (k === 'r') { reset(); return; }
  if (k.startsWith('arrow') || k === ' ') e.preventDefault();
  keys.add(k);
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());

// ── consignes ───────────────────────────────────────────────
function hint() {
  const x = G.p[0], d = G.d, u = G.unlocked;
  if (G.won) return `Arrivé. ${G.t.toFixed(1)} s · ${G.deaths} chute${G.deaths > 1 ? 's' : ''} · R pour recommencer`;
  if (x < 8 && d === 1 && u === 1) return 'Une ligne. Avance : →';
  if (u === 2 && d === 1 && x < 12) return 'Un mur. Passe en 2D : touche 2';
  if (d === 2 && x < 12) return 'Saute : espace';
  if (u === 3 && d < 3 && x < 26) return 'Trop haut. Passe en 3D : touche 3';
  if (d === 3 && x > 24 && x < 31 && u === 3) return 'En 3D, ↑ ↓ bougent en profondeur';
  if (u === 4 && d < 4 && x < 39) return 'Plus aucune issue en 3D. Passe en 4D : touche 4';
  if (d === 4 && x < 39) return 'A et E bougent sur w. Cherche le passage';
  if (x > 38.6 && x < 45.5) return d === 4 ? 'Les fantômes sont ailleurs sur w. Trouve le pont' : 'Il manque un pont… sur cette tranche';
  if (x >= 45.5 && x < 49) return 'Trop large pour sauter. Mais en 1D, rien ne tombe';
  if (x >= 49 && x < 56 && d === 1) return 'Avance… puis reviens en 2D pour atterrir';
  if (x >= 56) return d === 4 ? 'Le portail est quelque part en z et en w' : 'Le portail n’est pas sur cette tranche';
  return '';
}

// ── rendu ───────────────────────────────────────────────────
const cv = document.getElementById('c'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;
function resize() { DPR = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * DPR; cv.height = H * DPR; }
addEventListener('resize', resize); resize();
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; };

// tranche : visible si l'objet contient la position du joueur sur les axes figés
function inSlice(b, d) {
  const c = [G.p[0], G.p[1] + PS / 2, G.p[2], G.p[3]];
  for (let i = d; i < 4; i++) {
    const ax = i === 1 ? 1 : i;            // axes figés : y (si d=1), z (si d≤2), w (si d≤3)
    if (c[ax] < b.min[ax] || c[ax] > b.max[ax]) return false;
  }
  return true;
}
// ordre des axes par dimension : 1D = x ; 2D = x,y ; 3D = x,y,z ; 4D = x,y,z,w
// (inSlice teste les indices d..3, qui sont exactement les axes figés)

const SC = () => Math.max(28, Math.min(W, H) / 16);

function view1(cam) {
  const s = SC(), cy = H / 2, ox = W / 2 - cam.x * s;
  ctx.strokeStyle = rgba(INK, 0.25); ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(ox + XMIN * s, cy); ctx.lineTo(ox + XMAX * s, cy); ctx.stroke();
  for (const b of LEVEL) if (inSlice(b, 1)) { ctx.fillStyle = INK; ctx.fillRect(ox + b.min[0] * s, cy - 5, (b.max[0] - b.min[0]) * s, 10); }
  if (inSlice(GOAL, 1)) { ctx.strokeStyle = ACC; ctx.lineWidth = 2; ctx.strokeRect(ox + GOAL.min[0] * s, cy - 5, (GOAL.max[0] - GOAL.min[0]) * s, 10); }
  ctx.fillStyle = ACC; ctx.fillRect(ox + (G.p[0] - PS / 2) * s, cy - 5, PS * s, 10);
}

function view2(cam) {
  const s = SC(), ox = W / 2 - cam.x * s, oy = H * 0.62 + cam.y * s;
  const X = x => ox + x * s, Y = y => oy - y * s;
  for (const b of LEVEL) if (inSlice(b, 2)) { ctx.fillStyle = INK; ctx.fillRect(X(b.min[0]), Y(b.max[1]), (b.max[0] - b.min[0]) * s, (b.max[1] - b.min[1]) * s); }
  if (inSlice(GOAL, 2)) { ctx.strokeStyle = ACC; ctx.lineWidth = 2; ctx.strokeRect(X(GOAL.min[0]), Y(GOAL.max[1]), (GOAL.max[0] - GOAL.min[0]) * s, (GOAL.max[1] - GOAL.min[1]) * s); }
  ctx.fillStyle = ACC; ctx.fillRect(X(G.p[0] - PS / 2), Y(G.p[1] + PS), PS * s, PS * s);
}

// caméra 3D : derrière, un peu à gauche et au-dessus
const YAW = 0.3, PITCH = 0.5, DIST = 14, NEAR = 0.2;
function camera3(cam) {
  const T = [cam.x + 2.5, cam.y + 0.4, cam.z * 0.5];
  const sy = Math.sin(YAW), cy = Math.cos(YAW);
  const eye = [T[0] - sy * DIST * Math.cos(PITCH), T[1] + DIST * Math.sin(PITCH), T[2] - cy * DIST * Math.cos(PITCH)];
  let F = [T[0] - eye[0], T[1] - eye[1], T[2] - eye[2]];
  const n = Math.hypot(...F); F = F.map(v => v / n);
  const R = [cy, 0, -sy];
  const U = [F[1] * R[2] - F[2] * R[1], F[2] * R[0] - F[0] * R[2], F[0] * R[1] - F[1] * R[0]];
  const foc = Math.min(W, H) * 1.05;
  return {
    eye,
    view: q => { const d = [q[0] - eye[0], q[1] - eye[1], q[2] - eye[2]]; return [d[0] * R[0] + d[1] * R[1] + d[2] * R[2], d[0] * U[0] + d[1] * U[1] + d[2] * U[2], d[0] * F[0] + d[1] * F[1] + d[2] * F[2]]; },
    scr: v => [W / 2 + v[0] / v[2] * foc, H * 0.5 - v[1] / v[2] * foc],
  };
}
function clipPoly(vs) {
  const out = [];
  for (let i = 0; i < vs.length; i++) {
    const a = vs[i], b = vs[(i + 1) % vs.length], ia = a[2] >= NEAR, ib = b[2] >= NEAR;
    if (ia) out.push(a);
    if (ia !== ib) { const t = (NEAR - a[2]) / (b[2] - a[2]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]); }
  }
  return out;
}
// teinte par orientation de face : [côtés x, dessus/dessous y, faces z]
const SHADE = ['#d6d2c8', '#f2f0eb', '#e3e0d8'];
const FACES = [[0, 2, 6, 4, 0, -1], [1, 3, 7, 5, 0, 1], [0, 1, 5, 4, 1, -1], [2, 3, 7, 6, 1, 1], [0, 1, 3, 2, 2, -1], [4, 5, 7, 6, 2, 1]];
function corners(b) {
  const c = [];
  for (let m = 0; m < 8; m++) c.push([m & 1 ? b.max[0] : b.min[0], m & 2 ? b.max[1] : b.min[1], m & 4 ? b.max[2] : b.min[2]]);
  return c;
}
function drawBox3(C, b, fill, stroke, lw) {
  const c = corners(b), v = c.map(C.view);
  for (const f of FACES) {
    const ax = f[4], sg = f[5];
    const fc = sg > 0 ? b.max[ax] : b.min[ax];
    if ((C.eye[ax] - fc) * sg <= 0) continue;          // face de dos
    const poly = clipPoly([v[f[0]], v[f[1]], v[f[2]], v[f[3]]]);
    if (poly.length < 3) continue;
    ctx.beginPath();
    poly.forEach((p, i) => { const s = C.scr(p); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); });
    ctx.closePath();
    ctx.fillStyle = Array.isArray(fill) ? fill[ax] : fill; ctx.fill();
    ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke();
  }
}
function edges3(C, b) {
  const c = corners(b).map(C.view);
  ctx.beginPath();
  for (let m = 0; m < 8; m++) for (let k = 1; k < 8; k <<= 1) if (!(m & k)) {
    let a = c[m], e = c[m | k];
    if (a[2] < NEAR && e[2] < NEAR) continue;
    if (a[2] < NEAR || e[2] < NEAR) { const t = (NEAR - a[2]) / (e[2] - a[2]), q = [a[0] + (e[0] - a[0]) * t, a[1] + (e[1] - a[1]) * t, NEAR]; if (a[2] < NEAR) a = q; else e = q; }
    const A = C.scr(a), E = C.scr(e); ctx.moveTo(A[0], A[1]); ctx.lineTo(E[0], E[1]);
  }
  ctx.stroke();
}

function view3(cam, d) {
  const C = camera3(cam);
  const dist = b => { const m = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2]; return Math.hypot(m[0] - C.eye[0], m[1] - C.eye[1], m[2] - C.eye[2]); };
  const near = b => b.max[0] > G.p[0] - 14 && b.min[0] < G.p[0] + 22;
  const vis = LEVEL.filter(b => near(b) && inSlice(b, 3));   // l'écran est 3D : en 4D, on voit la tranche w

  const floors = vis.filter(b => b.floor).sort((a, b) => dist(b) - dist(a));
  for (const b of floors) drawBox3(C, b, SHADE, INK, 1.2);

  // ombre du joueur sur le support le plus haut
  let top = -Infinity;
  const pb = pbox();
  for (const b of vis) if (b.max[1] <= G.p[1] + 0.01 && pb.min[0] < b.max[0] && pb.max[0] > b.min[0] && pb.min[2] < b.max[2] && pb.max[2] > b.min[2]) top = Math.max(top, b.max[1]);
  if (top > -Infinity) {
    const sh = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => C.view([G.p[0] + a * PS * 0.5, top, G.p[2] + c * PS * 0.5]));
    if (sh.every(v => v[2] > NEAR)) { ctx.fillStyle = rgba(INK, 0.22); ctx.beginPath(); sh.forEach((v, i) => { const s = C.scr(v); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); }); ctx.fill(); }
  }

  const solids = vis.filter(b => !b.floor).map(b => ({ b, k: dist(b), f: SHADE, s: INK, lw: 1.2 }));
  if (inSlice(GOAL, 3)) solids.push({ b: GOAL, k: dist(GOAL), f: rgba(ACC, 0.12), s: ACC, lw: 2 });
  const P = pbox();
  solids.push({ b: P, k: dist(P), f: ['#c9461f', '#f07a55', '#e4572e'], s: '#b23c18', lw: 1 });
  solids.sort((a, b) => b.k - a.k);
  for (const o of solids) drawBox3(C, o.b, o.f, o.s, o.lw);

  // 4D : les objets des tranches voisines, en fantômes
  if (d === 4) {
    ctx.setLineDash([4, 5]); ctx.lineWidth = 1;
    for (const b of [...LEVEL, GOAL]) {
      if (!near(b) || inSlice(b, 3)) continue;
      const g = Math.max(b.min[3] - G.p[3], G.p[3] - b.max[3]);
      if (g > 7) continue;
      ctx.strokeStyle = rgba(b.goal ? ACC : INK, 0.15 + 0.5 * (1 - g / 7));
      edges3(C, b);
    }
    ctx.setLineDash([]);
  }
  if (d === 4) gaugeW();
}

function gaugeW() {
  const x0 = 24, y0 = H - 40, tw = 200, X = w => x0 + 18 + (w + WH) / (2 * WH) * tw;
  ctx.font = '12px ui-monospace, "SF Mono", Menlo, monospace';
  ctx.fillStyle = rgba(INK, 0.5); ctx.fillText('w', x0, y0 + 4);
  ctx.fillStyle = rgba(INK, 0.15); ctx.fillRect(X(-WH), y0, tw, 1);
  for (const b of [...LEVEL, GOAL]) {
    if (b.max[0] < G.p[0] - 6 || b.min[0] > G.p[0] + 10) continue;
    if (b.min[3] <= -WH && b.max[3] >= WH) continue;
    ctx.fillStyle = b.goal ? ACC : rgba(INK, 0.5);
    ctx.fillRect(X(b.min[3]), y0 - 3, X(b.max[3]) - X(b.min[3]), 7);
  }
  ctx.fillStyle = ACC; ctx.fillRect(X(G.p[3]) - 1.5, y0 - 7, 3, 15);
}

function drawView(d, cam) { if (d === 1) view1(cam); else if (d === 2) view2(cam); else view3(cam, d); }

function hud() {
  ctx.font = '13px ui-monospace, "SF Mono", Menlo, monospace';
  ctx.textBaseline = 'middle';
  for (let i = 1; i <= 4; i++) {
    const x = 24 + (i - 1) * 40, y = 30, on = i === G.d, ok = i <= G.unlocked;
    if (on) { ctx.fillStyle = INK; ctx.fillRect(x - 6, y - 12, 34, 24); }
    else if (ok && G.flash > 0 && i === G.unlocked) { ctx.strokeStyle = rgba(ACC, G.flash); ctx.lineWidth = 2; ctx.strokeRect(x - 6, y - 12, 34, 24); }
    ctx.fillStyle = on ? BG : ok ? INK : rgba(INK, 0.2);
    ctx.fillText(ok ? i + 'D' : ' ·', x, y);
  }
  ctx.textAlign = 'right'; ctx.fillStyle = rgba(INK, 0.5);
  ctx.fillText(G.t.toFixed(1) + ' s', W - 24, 30);
  ctx.textAlign = 'center';
  const h = hint();
  if (h) { ctx.fillStyle = G.won ? ACC : INK; ctx.fillText(h, W / 2, 30); }
  ctx.fillStyle = rgba(INK, 0.35);
  const keysTxt = ['', '← → avancer', '← → avancer · espace sauter', '← → ↑ ↓ / ZQSD · espace sauter', '← → ↑ ↓ / ZQSD · espace sauter · A E w'][G.d];
  ctx.fillText(keysTxt + ' · 1–' + G.unlocked + ' dimension · R recommencer', W / 2, H - 24);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
}

function render(dt) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
  // caméra lissée
  const tgt = { x: G.p[0], y: Math.max(0, G.p[1]) * 0.6, z: G.p[2] };
  if (!G.cam) G.cam = { ...tgt };
  const k = 1 - Math.exp(-dt * 8);
  for (const a of ['x', 'y', 'z']) G.cam[a] += (tgt[a] - G.cam[a]) * k;

  if (G.switchT >= 0) {
    const t = G.switchT / 0.35;
    ctx.globalAlpha = 1 - t; drawView(G.prevD, G.cam);
    ctx.globalAlpha = t; drawView(G.d, G.cam);
    ctx.globalAlpha = 1;
  } else drawView(G.d, G.cam);
  hud();
}

let last = performance.now();
function frame(t) {
  const dt = Math.min(1 / 30, (t - last) / 1000); last = t;
  step(dt / 2); step(dt / 2);
  render(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
