import { Renderer, VIEW_HEIGHT } from './renderer.js';
import { Boat } from './boat.js';
import { Input } from './input.js';
import { seabed } from './world.js';
import { clamp, damp } from './math.js';

const canvas = document.getElementById('gl');
const fatal = document.getElementById('fatal');

let renderer;
try {
  renderer = new Renderer(canvas);
} catch (err) {
  fatal.hidden = false;
  fatal.textContent = 'Impossible de démarrer le rendu — ' + err.message;
  throw err;
}

const input = new Input(canvas);

// --- Point de départ : un mouillage assez profond, pas trop loin d'une terre.
function findStart() {
  let best = [0, 0], bestScore = -1e9;
  for (let i = 0; i < 400; i++) {
    const a = i * 2.399963, r = 40 * Math.sqrt(i);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const d = -seabed(x, z);
    if (d < 5 || d > 13) continue;
    // On favorise les abords d'île : de la terre dans un rayon de 300 m.
    let land = 0;
    for (let k = 0; k < 8; k++) {
      const b = k * Math.PI / 4;
      if (seabed(x + Math.cos(b) * 300, z + Math.sin(b) * 300) > 0) land++;
    }
    const score = land * 10 - r * 0.002;
    if (score > bestScore) { bestScore = score; best = [x, z]; }
  }
  return best;
}

const [sx, sz] = findStart();
const boat = new Boat(sx, sz);
const cam = { x: sx, z: sz };
const WIND_BASE = 2.1;
const wind = { dir: WIND_BASE, strength: 0.95 };

renderer.bakeNow(cam.x, cam.z);

// --- Résolution dynamique : on vise ~60 fps sans jamais descendre trop bas.
const MAX_DPR = 1.75;
let scale = 1.0;
let frameAvg = 16;

function resize() {
  const dpr = Math.min(devicePixelRatio || 1, MAX_DPR);
  const w = Math.round(canvas.clientWidth * dpr * scale);
  const h = Math.round(canvas.clientHeight * dpr * scale);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}
addEventListener('resize', resize);

// --- HUD
const el = {
  speed: document.getElementById('speed'),
  depth: document.getElementById('depth'),
  windArrow: document.getElementById('windArrow'),
  boatMark: document.getElementById('boatMark'),
  hint: document.getElementById('hint'),
  toast: document.getElementById('toast'),
};

let hudAcc = 0;
let toastUntil = 0;
let hintTimer = 0;

function showToast(msg, secs = 2.6) {
  if (el.toast.textContent !== msg) el.toast.textContent = msg;
  el.toast.classList.add('show');
  toastUntil = clock + secs;
}

function updateHud(dt) {
  hudAcc += dt;
  if (hudAcc > 0.1) {
    hudAcc = 0;
    el.speed.textContent = boat.speedKnots.toFixed(1);
    const c = boat.clearance;
    el.depth.textContent = c > 40 ? '40+' : Math.max(0, c).toFixed(1);
    // Le vent souffle *vers* wind.dir ; la flèche pointe dans ce sens à l'écran.
    const deg = (wind.dir * 180) / Math.PI + 90;
    el.windArrow.setAttribute('transform', `rotate(${deg.toFixed(1)})`);
    el.boatMark.setAttribute('transform', `rotate(${((boat.heading * 180) / Math.PI).toFixed(1)})`);
  }

  if (boat.aground > 0.5) showToast('Petits fonds — reviens vers le bleu');
  if (toastUntil && clock > toastUntil) {
    el.toast.classList.remove('show');
    toastUntil = 0;
  }

  if (input.anyInput) hintTimer += dt;
  if (hintTimer > 6) el.hint.classList.add('faded');
}

// --- Boucle
let clock = 0;
let last = performance.now();
let running = true;

document.addEventListener('visibilitychange', () => {
  running = !document.hidden;
  if (running) { last = performance.now(); requestAnimationFrame(frame); }
});

function frame(now) {
  if (!running) return;
  const raw = (now - last) / 1000;
  last = now;
  const dt = Math.min(raw, 1 / 20);   // pas de saut après un onglet en veille
  clock += dt;

  frameAvg = frameAvg * 0.92 + raw * 1000 * 0.08;
  if (frameAvg > 21 && scale > 0.6) scale = Math.max(0.6, scale - 0.04);
  else if (frameAvg < 13.5 && scale < 1) scale = Math.min(1, scale + 0.02);
  resize();

  // Le vent respire lentement : ça suffit à faire vivre la navigation.
  // Oscillation bornée (surtout pas d'accumulation) : la mer reste calme.
  wind.dir = WIND_BASE + 0.30 * Math.sin(clock * 0.037) + 0.14 * Math.sin(clock * 0.0115 + 2.0);
  wind.strength = 0.88 + 0.12 * Math.sin(clock * 0.043 + 1.7);

  boat.update(dt, input.compute(boat.heading, canvas), wind, clock);

  // Caméra : suivi souple avec un peu d'anticipation dans l'axe du bateau.
  const lead = clamp(boat.speed / 5, 0, 1) * VIEW_HEIGHT * 0.16;
  cam.x = damp(cam.x, boat.x + boat.fwd[0] * lead, 2.2, dt);
  cam.z = damp(cam.z, boat.z + boat.fwd[1] * lead, 2.2, dt);

  renderer.render({ boat, cam, wind, time: clock });
  updateHud(dt);

  requestAnimationFrame(frame);
}

// Poignée de mise au point : window.derive.warp(x, z) pour aller inspecter un
// coin précis du monde sans naviguer jusque-là.
globalThis.derive = {
  boat, cam, wind, renderer,
  warp(x, z) {
    boat.x = cam.x = x;
    boat.z = cam.z = z;
    boat.trail.length = 0;
    renderer.bakeNow(x, z);
  },
};

resize();
requestAnimationFrame(frame);
