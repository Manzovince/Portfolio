// Dimensions — jeu : carte de sélection (hub) + niveaux.
// Le hub est lui-même un monde : on y marche, chaque zone lance un niveau,
// chaque niveau réussi ouvre la barrière suivante. Les dimensions se débloquent en chemin.
// Règle commune : le monde est en 3D (x, y, z). Jouer en dimension d fige les axes au-delà :
// en 1D, ni gravité ni profondeur (rien ne tombe) ; en 2D, pas de profondeur (le vent n'a pas prise) ;
// en 3D, tout est libre (on peut contourner).
// ?admin dans l'URL : tout est ouvert.

// thèmes : clair / sombre (suit le système, ou M / bouton ◐ ; mémorisé)
const THEMES = {
  light: { INK: '#1d1d1f', BG: '#f2f0eb', ACC: '#e4572e', SHADE: ['#d6d2c8', '#f2f0eb', '#e3e0d8'], PEDGE: '#b23c18' },
  dark: { INK: '#e8e6e1', BG: '#141416', ACC: '#f0643a', SHADE: ['#2b2b2f', '#3b3b40', '#333337'], PEDGE: '#ffb08f' },
};
let INK, BG, ACC, SHADE, PEDGE, theme;
function setTheme(t) {
  theme = t; ({ INK, BG, ACC, SHADE, PEDGE } = THEMES[t]);
  document.documentElement.classList.toggle('dark', t === 'dark');
  try { localStorage.setItem('dimensions.theme', t); } catch (e) {}
}
setTheme((() => { try { const t = localStorage.getItem('dimensions.theme'); if (THEMES[t]) return t; } catch (e) {} return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; })());
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
const FONT = '13px ui-monospace, "SF Mono", Menlo, monospace';
const SWT = 0.6; // durée d'une transition de dimension (s)
const PS = 0.6, SPEED = 5, HOLD = 0.1, GRAV = 26, JUMP = 10, BIG = 50, ZB = 4, WB = 4, WSPEED = 4;
const UNLOCK = { 2: 4, 3: 7, 4: 9 }; // index du niveau qui débloque chaque dimension
const ADMIN = new URLSearchParams(location.search).has('admin');

const cv = document.getElementById('c'), ctx = cv.getContext('2d');
const goBtn = document.getElementById('go');
let W = 0, H = 0, DPR = 1;
function resize() { DPR = devicePixelRatio || 1; W = innerWidth; H = innerHeight; cv.width = W * DPR; cv.height = H * DPR; }
addEventListener('resize', resize); resize();

// ---------- sauvegarde ----------
const KEY = 'dimensions.save.v1';
let save = { done: {}, best: {}, tut: {} };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) {}
const tutDone = k => { if (!save.tut[k]) { save.tut[k] = true; persist(); } };
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} };
const done = n => ADMIN || !!save.done[n];
const unlockedD = () => done(UNLOCK[4]) ? 4 : done(UNLOCK[3]) ? 3 : done(UNLOCK[2]) ? 2 : 1;

// ---------- objets ----------
// Chaque objet occupe [a,b] sur x, [y0,y1] sur y (le sol est à y = 0), [z0,z1] sur z (profondeur).
// wall · door périodique (period, open, phase) ou pilotée (id, dur) · blink danger intermittent (period, on, phase)
// spike danger permanent · floor (sol, top) · wind (fz : pousse en profondeur, seulement en 3D)
// sw x → ouvre door id · cp x point de reprise · goal [a,b]
const DEF = {
  wall: [-BIG, BIG], door: [-BIG, BIG], blink: [0, 0.5], spike: [0, 0.5], goal: [0, 1.2], wind: [0, 3],
};
function norm(it) {
  if (it.t === 'floor') { it.y0 = -BIG; it.y1 = it.top || 0; }
  else if (DEF[it.t]) { if (it.y0 == null) it.y0 = DEF[it.t][0]; if (it.y1 == null) it.y1 = DEF[it.t][1]; }
  if (it.z0 == null) it.z0 = -ZB;
  if (it.z1 == null) it.z1 = ZB;
  if (it.w0 == null) it.w0 = -WB;
  if (it.w1 == null) it.w1 = WB;
  if (it.y == null) it.y = 0;
  return it;
}
// une vague : des dents qui s'éteignent l'une après l'autre, à la vitesse du joueur
function wave(x0, n, step, period, on) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const c = x0 + i * step;
    out.push({ t: 'blink', a: c - 0.5, b: c + 0.5, period, on, phase: ((((on + 1) / 2 - c / (SPEED * period)) % 1) + 1) % 1 });
  }
  return out;
}

// ---------- niveau rythmique ----------
// Le monde défile seul, au tempo. Une unité de temps (un « temps » à 128 BPM) = U unités de distance.
// Chaque obstacle tombe sur un temps : on saute, on change de dimension, on glisse… en rythme.
const RHYTHM = (() => {
  const BPM = 128, U = 3.5, start = 1.5, speed = U * BPM / 60, X = b => start + b * U;
  const items = [], cues = [];
  const cue = (b, k) => { items.push({ t: 'cue', x: X(b), k }); cues.push(b); };
  const spike = b => items.push({ t: 'spike', a: X(b + 0.8) - 0.6, b: X(b + 0.8) + 0.6 }); // sauter sur le temps b
  // sols, avec deux vides qu'on ne franchit qu'en 1D (rien n'y tombe)
  items.push({ t: 'floor', a: -1, b: X(26) }, { t: 'floor', a: X(30), b: X(90) }, { t: 'floor', a: X(94), b: X(101) });
  // A · 2D : sauter sur les temps
  cue(6, 'espace'); for (const b of [8, 10, 12, 14, 16, 18, 20, 22]) spike(b);
  // B · le vide : 1D
  cue(24, '1'); cue(30, '2');
  items.push({ t: 'cp', x: X(23.5) });
  for (const b of [34, 36, 38]) spike(b);
  // C · 3D : murs, esquive en profondeur
  items.push({ t: 'cp', x: X(39.5) });
  cue(40, '3'); cue(42, '↑'); cue(46, '↓'); cue(50, '↑'); cue(54, '↓');
  [[44, -4, 0.5], [48, -0.5, 4], [52, -4, 0.5], [56, -0.5, 4]].forEach(([b, z0, z1]) => items.push({ t: 'wall', a: X(b), b: X(b) + 0.6, y0: 0, z0, z1 }));
  // D · 4D : glisser entre les tranches de w
  items.push({ t: 'cp', x: X(57.5) });
  cue(58, '4'); cue(61, 'E'); cue(65, 'A'); cue(69, 'E'); cue(73, 'A');
  [[64, -4, 0.5], [68, -0.5, 4], [72, -4, 0.5], [76, -0.5, 4]].forEach(([b, w0, w1]) => items.push({ t: 'wall', a: X(b), b: X(b) + 0.6, y0: 0, w0, w1 }));
  // E · final : sauts puis le dernier vide
  items.push({ t: 'cp', x: X(77.5) });
  cue(79, 'espace'); for (const b of [80, 82, 84, 86]) spike(b);
  cue(88, '1');
  items.push({ t: 'goal', a: X(95.5), b: X(98.5) });
  // la partition suit les sections (en mesures de 4 temps)
  const sections = [[0, 2, 'intro'], [2, 6, 'full'], [6, 8, 'float'], [8, 10, 'full'], [10, 15, '3d'], [15, 20, '4d'], [20, 22, 'full'], [22, 24, 'float'], [24, 99, 'end']];
  return { BPM, U, start, speed, X, items, sections, cueSteps: new Set(cues.map(b => b * 4)) };
})();

// ---------- niveaux ----------
const LEVELS = [
  {
    name: 'premier pas', start: 1, len: 20,
    hint: 'Une porte s’ouvre et se ferme. Passe quand elle est ouverte.', keys: ['→'],
    items: [
      { t: 'door', a: 9, b: 10, period: 3, open: 0.55, phase: 0 },
      { t: 'goal', a: 16, b: 17.5 },
    ],
  },
  {
    name: 'clignements', start: 1, len: 40,
    hint: 'Les dents mordent par intermittence. On ne peut pas les contourner.',
    items: [
      { t: 'blink', a: 6, b: 8, period: 2, on: 0.5, phase: 0 },
      { t: 'blink', a: 11, b: 12.5, period: 1.6, on: 0.5, phase: 0.4 },
      { t: 'cp', x: 14.5 },
      { t: 'blink', a: 17, b: 21, period: 3, on: 0.45, phase: 0 },
      { t: 'cp', x: 23 },
      { t: 'blink', a: 25.5, b: 27, period: 2, on: 0.5, phase: 0 },
      { t: 'blink', a: 28.5, b: 30, period: 2, on: 0.5, phase: 1 },
      { t: 'door', a: 33, b: 33.8, period: 2.4, open: 0.45, phase: 0.3 },
      { t: 'goal', a: 36.5, b: 38 },
    ],
  },
  {
    name: 'aller-retour', start: 12, len: 34,
    hint: 'La sortie est derrière toi. Va chercher l’interrupteur, puis reviens vite.',
    items: [
      { t: 'goal', a: 1, b: 2.5 },
      { t: 'door', id: 'D', a: 4, b: 5, dur: 9 },
      { t: 'blink', a: 8, b: 9.5, period: 2, on: 0.4, phase: 0.5 },
      { t: 'door', a: 17, b: 17.8, period: 2, open: 0.5, phase: 0 },
      { t: 'blink', a: 21, b: 23, period: 2.4, on: 0.45, phase: 0 },
      { t: 'cp', x: 26.5 },
      { t: 'sw', x: 30, door: 'D' },
    ],
  },
  {
    name: 'relais', start: 6, len: 37,
    hint: 'Chaque interrupteur ouvre une porte un court instant. Enchaîne.',
    items: [
      { t: 'sw', x: 2, door: 'A' },
      { t: 'blink', a: 8, b: 9, period: 1.6, on: 0.4, phase: 0.3 },
      { t: 'door', id: 'A', a: 12, b: 13, dur: 4 },
      { t: 'cp', x: 15 },
      { t: 'sw', x: 17, door: 'B' },
      { t: 'door', a: 20, b: 20.8, period: 2, open: 0.5, phase: 0 },
      { t: 'door', id: 'B', a: 26, b: 27, dur: 3.8 },
      { t: 'blink', a: 29, b: 30.5, period: 2, on: 0.45, phase: 0.2 },
      { t: 'goal', a: 32.5, b: 34 },
    ],
  },
  {
    name: 'la vague', start: 1, len: 44,
    hint: 'Les dents s’éteignent en vague. Cours avec elle, sans t’arrêter.',
    items: [
      ...wave(6, 6, 2, 2.5, 0.7),
      { t: 'cp', x: 19 },
      { t: 'door', a: 22, b: 22.8, period: 1.8, open: 0.4, phase: 0 },
      { t: 'blink', a: 25, b: 26.5, period: 1.5, on: 0.5, phase: 0.2 },
      { t: 'door', a: 29, b: 29.8, period: 2.6, open: 0.35, phase: 0.5 },
      { t: 'blink', a: 31.5, b: 33, period: 1.2, on: 0.45, phase: 0 },
      { t: 'cp', x: 35 },
      { t: 'goal', a: 40, b: 41.5 },
    ],
  },
  {
    name: 'changer d’avis', start: 1.5, len: 40, dims: 2, startD: 2,
    hints: [
      [6, 'Un mur. En 2D, on saute.', ['espace']],
      [14.5, 'Trop large pour sauter. En 1D, rien ne tombe : passe en 1D, traverse, reviens en 2D.', ['1', '→', '2']],
      [23.5, 'Des pointes. En 1D on ne peut pas les éviter : repasse en 2D et saute.', ['2', 'espace']],
      [30, 'Un trou, puis un mur. Saute, passe en 1D en plein vol, puis atterris en 2D.', ['espace', '1', '2']],
      [99, 'Entre dans la zone orange.'],
    ],
    items: [
      { t: 'floor', a: -1, b: 8 },
      { t: 'wall', a: 5, b: 5.6, y0: 0, y1: 1.2 },
      { t: 'floor', a: 14, b: 24 },
      { t: 'cp', x: 15.2 },
      { t: 'spike', a: 18, b: 20 },
      { t: 'cp', x: 22.6 },
      { t: 'floor', a: 29, b: 41 },
      { t: 'wall', a: 29, b: 29.6, y0: 0, y1: 1.4 },
      { t: 'goal', a: 35, b: 36.5 },
    ],
  },
  {
    name: 'en suspens', start: 1.5, len: 48, dims: 2, startD: 2,
    hints: [
      [6, 'Monte : saute de marche en marche.', ['espace']],
      [13.6, 'Du vide, une porte, des dents. Passe en 1D au bord : tu resteras à cette hauteur.', ['1']],
      [25, 'En 1D, attends la porte, puis passe les dents quand elles dorment.'],
      [32, 'Redescends en 2D.', ['2']],
      [39, 'Saute les pointes.', ['espace']],
      [99, 'Entre dans la zone orange.'],
    ],
    items: [
      { t: 'floor', a: -1, b: 6 },
      { t: 'floor', a: 6, b: 9, top: 1 },
      { t: 'floor', a: 9, b: 13, top: 2 },
      { t: 'door', a: 17, b: 17.8, y0: 1.5, y1: 4, period: 2.4, open: 0.45, phase: 0 },
      { t: 'blink', a: 21, b: 22.5, y0: 2, y1: 2.5, period: 2, on: 0.45, phase: 0.5 },
      { t: 'floor', a: 25, b: 32, top: 2 },
      { t: 'cp', x: 26, y: 2 },
      { t: 'floor', a: 32, b: 49 },
      { t: 'spike', a: 36, b: 37.5 },
      { t: 'goal', a: 44, b: 45.5 },
    ],
  },
  {
    name: 'interrupteur perché', start: 8, len: 31, dims: 2, startD: 2,
    hint: 'L’interrupteur est en haut, de l’autre côté. Va le toucher, puis reviens avant que la porte se ferme.',
    items: [
      { t: 'goal', a: 1, b: 2.5 },
      { t: 'door', id: 'A', a: 4, b: 5, dur: 8 },
      { t: 'floor', a: -1, b: 15 },
      { t: 'wall', a: 11.5, b: 12.1, y0: 0, y1: 1.2 },
      { t: 'floor', a: 21, b: 31 },
      { t: 'floor', a: 23, b: 25, top: 1 },
      { t: 'floor', a: 25, b: 31, top: 1.8 },
      { t: 'sw', x: 28, y: 1.8, door: 'A' },
    ],
  },
  {
    name: 'profondeur', start: 1.5, len: 40, dims: 3, startD: 3,
    hints: [
      [6.6, 'Un mur trop haut. En 3D, fais le tour.', ['↑', '↓']],
      [13.5, 'Rejoins la passerelle, vers toi.', ['↓']],
      [24, 'Le vent pousse en profondeur. En 2D, la profondeur n’existe plus : passe en 2D.', ['2']],
      [29, 'Saute le muret.', ['espace']],
      [99, 'La zone orange est de côté : repasse en 3D.', ['3', '↑']],
    ],
    items: [
      { t: 'floor', a: -1, b: 12 },
      { t: 'wall', a: 6, b: 6.6, y0: 0, y1: 3, z0: -4, z1: 1 },
      { t: 'floor', a: 12, b: 24, z0: -3, z1: -2 },
      { t: 'wind', a: 14, b: 22, fz: 7 },
      { t: 'floor', a: 24, b: 41 },
      { t: 'cp', x: 25 },
      { t: 'wall', a: 28, b: 28.6, y0: 0, y1: 1.2 },
      { t: 'goal', a: 34, b: 35.5, z0: 1.5, z1: 3 },
    ],
  },
  {
    name: 'les trois', start: 1.5, len: 56, dims: 3, startD: 3,
    hints: [
      [5, 'Fais le tour du mur (3D).', ['↑']],
      [16, 'Trop large pour sauter : 1D.', ['1']],
      [20, 'Aligne-toi sur la passerelle en 3D, puis traverse en 2D.', ['3', '↑', '2']],
      [26.5, 'En 2D, le vent ne peut rien.'],
      [28.5, 'Change de passerelle : 3D pour te décaler, 2D pour traverser.', ['3', '↓', '2']],
      [34, 'En 2D, le vent ne peut rien.'],
      [43.6, 'Un trou puis un mur : saute, passe en 1D en vol, atterris.', ['espace', '1', '3']],
      [99, 'La zone orange est de côté.'],
    ],
    items: [
      { t: 'floor', a: -1, b: 8 },
      { t: 'wall', a: 4, b: 4.6, y0: 0, y1: 3, z0: -4, z1: 0.5 },
      { t: 'floor', a: 16, b: 20 },
      { t: 'cp', x: 17 },
      { t: 'floor', a: 20, b: 26, z0: 1, z1: 2 },
      { t: 'wind', a: 20.5, b: 25.5, fz: -7 },
      { t: 'floor', a: 26, b: 28 },
      { t: 'floor', a: 28, b: 34, z0: -2, z1: -1 },
      { t: 'wind', a: 28.5, b: 33.5, fz: 7 },
      { t: 'floor', a: 34, b: 38 },
      { t: 'cp', x: 35 },
      { t: 'floor', a: 43, b: 57 },
      { t: 'wall', a: 43, b: 43.6, y0: 0, y1: 1.4 },
      { t: 'goal', a: 50, b: 51.5, z0: 2, z1: 3.5 },
    ],
  },
  {
    name: 'la quatrième', start: 1.5, len: 36, dims: 4, startD: 3,
    hints: [
      [6.6, 'Un mur partout en 3D. Passe en 4D et glisse sur w : il n’existe pas partout.', ['4', 'E']],
      [10, 'Du vide. Une passerelle existe, mais à un autre w : cherche son fantôme.', ['A']],
      [16, 'Tu es dans la tranche de la passerelle. Traverse.', ['→']],
      [18.2, 'Trop large, et rien à aucun w : 1D.', ['1']],
      [23.2, 'Repasse en 4D.', ['4']],
      [26.6, 'La zone orange est dans une autre tranche, derrière un mur qui n’existe que de ce côté.', ['E']],
      [99, 'Entre dans la zone.', []],
    ],
    items: [
      { t: 'floor', a: -1, b: 10 },
      { t: 'wall', a: 6, b: 6.6, y0: 0, w0: -4, w1: 1 },
      { t: 'floor', a: 10, b: 16, w0: -3, w1: -2 },
      { t: 'floor', a: 16, b: 18 },
      { t: 'cp', x: 17 },
      { t: 'floor', a: 23, b: 37 },
      { t: 'cp', x: 24 },
      { t: 'wall', a: 26, b: 26.6, y0: 0, w0: -4, w1: 2 },
      { t: 'goal', a: 28.5, b: 30, z0: -0.75, z1: 0.75, w0: 2.5, w1: 4 },
    ],
  },
  {
    name: 'tranches', start: 1.5, len: 44, dims: 4, startD: 4,
    hints: [
      [12, 'Chaque mur n’existe que dans une partie de w : zigzague entre les tranches.', ['E', 'A']],
      [14.6, 'La passerelle n’existe qu’autour de w = 2.', ['E']],
      [24, 'Un vent souffle le long de w. En 3D, w est figé : il n’a plus prise.', ['3']],
      [26.5, 'Repasse en 4D.', ['4']],
      [37, 'Des pointes dans toutes les tranches, sauf une. Suis le passage.', ['E', 'A']],
      [99, 'Entre dans la zone.', []],
    ],
    items: [
      { t: 'floor', a: -1, b: 14 },
      { t: 'wall', a: 4, b: 4.6, y0: 0, w0: -4, w1: 0.5 },
      { t: 'wall', a: 7.5, b: 8.1, y0: 0, w0: -0.5, w1: 4 },
      { t: 'wall', a: 11, b: 11.6, y0: 0, w0: -4, w1: 0.5 },
      { t: 'floor', a: 14, b: 24, w0: 1.5, w1: 2.5 },
      { t: 'wind', a: 15, b: 23, fw: 6 },
      { t: 'floor', a: 24, b: 45 },
      { t: 'cp', x: 25 },
      // pointes hautes (impossible de sauter par-dessus), avec une seule tranche libre par segment
      { t: 'spike', a: 28, b: 30, y1: 2.2, w0: -4, w1: -1 }, { t: 'spike', a: 28, b: 30, y1: 2.2, w0: 0, w1: 4 },
      { t: 'spike', a: 31.2, b: 33.2, y1: 2.2, w0: -4, w1: 1 }, { t: 'spike', a: 31.2, b: 33.2, y1: 2.2, w0: 2, w1: 4 },
      { t: 'spike', a: 34.4, b: 36.4, y1: 2.2, w0: -4, w1: -2.5 }, { t: 'spike', a: 34.4, b: 36.4, y1: 2.2, w0: -1.5, w1: 4 },
      { t: 'goal', a: 40, b: 41.5, w0: -3, w1: -1.5 },
    ],
  },
  // ----- niveaux cachés (plateau secret, au bout du couloir en profondeur) -----
  {
    name: 'vu d’en haut', secret: true, start: 1.5, len: 42, dims: 3, startD: 3,
    hints: [
      [7.5, 'Le sol se tord. Reste dessus.', ['↑', '↓']],
      [33, 'Faufile-toi.', ['↑', '↓']],
      [99, 'Entre dans la zone.', []],
    ],
    items: [
      { t: 'floor', a: -1, b: 8 },
      { t: 'floor', a: 8, b: 14, z0: -4, z1: -1.5 }, // cul-de-sac
      { t: 'floor', a: 8, b: 17, z0: 1.5, z1: 4 },
      { t: 'floor', a: 15, b: 17, z0: -4, z1: 4 },
      { t: 'floor', a: 15, b: 25, z0: -4, z1: -1.5 },
      { t: 'floor', a: 23, b: 25, z0: -4, z1: 4 },
      { t: 'floor', a: 23, b: 31, z0: 1.5, z1: 4 },
      { t: 'floor', a: 31, b: 43 },
      { t: 'cp', x: 32 },
      { t: 'wall', a: 34, b: 34.6, y0: 0, z0: -4, z1: 1 },
      { t: 'wall', a: 37, b: 37.6, y0: 0, z0: -1, z1: 4 },
      { t: 'goal', a: 39.5, b: 41, z0: -3.5, z1: -2 },
    ],
  },
  {
    name: 'contre-vent', secret: true, start: 1.5, len: 34, dims: 3, startD: 3,
    hints: [
      [10.5, 'Le vent te pousse vers les pointes. Résiste.', ['↑']],
      [16.5, 'Remonte contre le vent.', ['↑']],
      [22.5, 'Besoin de souffler ? En 2D, la profondeur est figée.', ['2']],
      [99, 'Entre dans la zone.', []],
    ],
    items: [
      { t: 'floor', a: -1, b: 35 },
      { t: 'wind', a: 5, b: 27, fz: -3.5 },
      { t: 'spike', a: 7, b: 27, z0: -4, z1: -2.8 },
      { t: 'wall', a: 11, b: 11.6, y0: 0, z0: -1.2, z1: 4 },
      { t: 'wall', a: 17, b: 17.6, y0: 0, z0: -4, z1: 1.8 },
      { t: 'cp', x: 20 },
      { t: 'wall', a: 23, b: 23.6, y0: 0, z0: -1.2, z1: 4 },
      { t: 'goal', a: 30, b: 31.5, z0: 1.5, z1: 3.5 },
    ],
  },
  {
    name: 'hypercube', secret: true, start: 1.5, len: 36, dims: 4, startD: 4,
    hints: [
      [7.5, 'Le passage est dans un coin : au fond, et loin sur w.', ['↑', 'A']],
      [12.5, 'Le suivant est à l’opposé.', ['↓', 'E']],
      [17.5, 'Celui-ci est au centre, sur les deux axes.', []],
      [21.5, 'Le pont n’existe que devant, et dans une tranche de w.', ['↓', 'E']],
      [99, 'Entre dans la zone.', []],
    ],
    items: [
      { t: 'floor', a: -1, b: 22 },
      { t: 'wall', a: 8, b: 8.6, y0: 0, z0: -4, z1: 2 },
      { t: 'wall', a: 8, b: 8.6, y0: 0, z0: 2, z1: 4, w0: -2, w1: 4 },
      { t: 'wall', a: 13, b: 13.6, y0: 0, z0: -2, z1: 4 },
      { t: 'wall', a: 13, b: 13.6, y0: 0, z0: -4, z1: -2, w0: -4, w1: 2 },
      { t: 'wall', a: 18, b: 18.6, y0: 0, z0: -4, z1: -1 },
      { t: 'wall', a: 18, b: 18.6, y0: 0, z0: 1, z1: 4 },
      { t: 'wall', a: 18, b: 18.6, y0: 0, z0: -1, z1: 1, w0: -4, w1: -1 },
      { t: 'wall', a: 18, b: 18.6, y0: 0, z0: -1, z1: 1, w0: 1, w1: 4 },
      { t: 'cp', x: 20 },
      { t: 'floor', a: 22, b: 28, z0: -4, z1: -2, w0: 1.5, w1: 3 },
      { t: 'floor', a: 28, b: 37 },
      { t: 'goal', a: 32, b: 33.5, z0: -1, z1: 1, w0: -4, w1: -2.5 },
    ],
  },
  {
    name: 'pulsation', start: RHYTHM.start, len: RHYTHM.X(101), dims: 4, startD: 2, auto: RHYTHM.speed, bpm: RHYTHM.BPM,
    hints: [
      [RHYTHM.X(5), 'Le monde avance seul, au rythme. Écoute.', []],
      [RHYTHM.X(23), 'Saute sur le temps.', ['espace']],
      [RHYTHM.X(31), 'Le sol disparaît : en 1D, rien ne tombe.', ['1']],
      [RHYTHM.X(39), 'Retour en 2D, et saute.', ['2', 'espace']],
      [RHYTHM.X(57), 'Des murs : en 3D, esquive en profondeur.', ['3', '↑', '↓']],
      [RHYTHM.X(77), 'En 4D, glisse entre les tranches.', ['4', 'E', 'A']],
      [RHYTHM.X(88), 'Saute en rythme.', ['espace']],
      [9999, 'Le vide, encore. Flotte jusqu’au bout.', ['1']],
    ],
    items: RHYTHM.items,
  },
];
for (const L of LEVELS) L.items.forEach(norm);

// ---------- hub ----------
// 1D : zones 1–5 · mur bas (2D) · zones 6–8 · pilier (3D) · zones 9–10
const HUB = { start: 1.5, len: 202, zones: [], gates: [] };
const zoneAt = { 0: 9, 1: 24, 2: 39, 3: 54, 4: 69, 5: 85, 6: 100, 7: 115, 8: 131, 9: 146, 10: 162, 11: 177, 15: 192 };
for (const n in zoneAt) {
  const a = zoneAt[n];
  HUB.zones.push({ n: +n, a, b: a + 3 });
  if (n != 4 && n != 7 && n != 9 && n != 15) HUB.gates.push(norm({ t: 'wall', after: +n, a: a + 8, b: a + 8.6 }));
}
HUB.wall2d = norm({ t: 'wall', a: 77, b: 77.6, y0: 0, y1: 1.2 });
HUB.wall3d = norm({ t: 'wall', a: 123, b: 123.6, y0: 0, y1: 3, z0: -1.5, z1: 1.5 });
// la barrière 4D : un mur partout en 3D, mais qui n'existe que pour w ∈ [-1.5, 1.5]
HUB.wall4d = norm({ t: 'wall', a: 154, b: 154.6, y0: 0, w0: -1.5, w1: 1.5 });
const DWALLS = [[HUB.wall2d, 2], [HUB.wall3d, 3], [HUB.wall4d, 4]];
// le chemin caché : au tout début, un couloir part dans la profondeur (invisible tant qu'on n'est pas en 3D)
// et mène à un plateau avec trois niveaux secrets ; le dernier est derrière un mur qui n'existe pas partout sur w
HUB.zones.push({ n: 12, a: 2, b: 5, zc: 26, secret: true }, { n: 13, a: 10, b: 13, zc: 26, secret: true }, { n: 14, a: 21, b: 24, zc: 26, secret: true });
HUB.secret = [
  norm({ t: 'floor', a: 2.5, b: 5, z0: 4, z1: 22 }),
  norm({ t: 'floor', a: -1, b: 26, z0: 22, z1: 30 }),
  norm({ t: 'wall', rim: 1, a: 1.5, b: 2.5, z0: 6, z1: 22 }), norm({ t: 'wall', rim: 1, a: 5, b: 6, z0: 6, z1: 20 }),
  norm({ t: 'wall', rim: 1, a: -2, b: -1, z0: 20, z1: 32 }), norm({ t: 'wall', rim: 1, a: 26, b: 27, z0: 20, z1: 32 }),
  norm({ t: 'wall', rim: 1, a: -2, b: 27, z0: 30, z1: 32 }),
  norm({ t: 'wall', rim: 1, a: -2, b: 2.5, z0: 20, z1: 22 }), norm({ t: 'wall', rim: 1, a: 5, b: 27, z0: 20, z1: 22 }),
  norm({ t: 'wall', a: 17, b: 17.6, y0: 0, z0: 22, z1: 30, w0: -4, w1: 1.5 }),
];
HUB.wallSecret4 = HUB.secret[HUB.secret.length - 1];

// ---------- état ----------
const G = {
  mode: 'hub', lv: null, L: null, x: HUB.start, y: 0, z: 0, w: 0, vy: 0, ground: true, d: 1, prevD: 1, sw: 0,
  cpx: HUB.start, cpy: 0, cpz: 0, cpw: 0, camW: 0, t: 0, deaths: 0, won: 0, dead: 0, timers: {},
  cam: HUB.start, camY: 0, camZ: 0, fade: 0, hold: 0,
};
const keys = {};
const maxD = () => G.mode === 'level' ? (G.L.dims || 1) : G.mode === 'hub' ? unlockedD() : 1;

function enterHub(fromLevel) {
  Music.stop(0.3);
  G.mode = 'hub'; G.L = null; G.y = 0; G.z = 0; G.w = 0; G.vy = 0; G.dead = 0; G.won = 0; G.hold = 0; G.d = 1; G.sw = 0;
  if (fromLevel != null) { const z = HUB.zones.find(z => z.n === fromLevel); G.x = (z.a + z.b) / 2; if (z.secret) { G.z = z.zc; G.d = 3; } }
  G.cam = G.x; G.camY = 0; G.camZ = G.z; G.fade = 1;
}
function startLevel(n) {
  const L = LEVELS[n];
  G.mode = 'level'; G.lv = n; G.L = L;
  G.x = G.cpx = L.start; G.y = G.cpy = 0; G.z = G.cpz = 0; G.w = G.cpw = 0; G.vy = 0;
  G.cam = L.start; G.camY = 0; G.camZ = 0;
  G.d = L.startD || 1; G.sw = 0;
  G.t = 0; G.deaths = 0; G.won = 0; G.dead = 0; G.timers = {}; G.fade = 1; G.hold = 0; G.cpd = G.d;
  goBtn.classList.remove('on');
  if (L.auto) Music.start(0, L.bpm); else Music.stop();
}
function setDim(d) {
  if (d < 1 || d > maxD() || d === G.d || G.dead > 0 || G.won > 0) return;
  G.prevD = G.d; G.d = d; G.sw = SWT;
  if (d === 1) G.vy = 0;
}

// ---------- monde courant ----------
function phaseOf(it, t) { return (((t + it.phase * it.period) % it.period) + it.period) % it.period / it.period; }
function doorOpen(it) { return it.id ? (G.timers[it.id] || 0) > 0 : phaseOf(it, G.t) < it.open; }
function blinkOn(it) { return phaseOf(it, G.t) < it.on; }
const BOUNDS = len => [
  norm({ t: 'wall', a: -2, b: 0 }), norm({ t: 'wall', a: len, b: len + 2 }),
  norm({ t: 'wall', a: -BIG, b: BIG * 9, z0: ZB, z1: ZB + 2 }), norm({ t: 'wall', a: -BIG, b: BIG * 9, z0: -ZB - 2, z1: -ZB }),
  norm({ t: 'wall', a: -BIG, b: BIG * 9, z0: -BIG, z1: BIG, w0: WB, w1: WB + 2 }), norm({ t: 'wall', a: -BIG, b: BIG * 9, z0: -BIG, z1: BIG, w0: -WB - 2, w1: -WB }),
];
const HUB_FLOOR = norm({ t: 'floor', a: -2, b: 200 });
const HUB_BOUNDS = BOUNDS(HUB.len).filter(b => b.z0 !== ZB);
HUB_BOUNDS.push(norm({ t: 'wall', a: -BIG, b: 2.5, z0: ZB, z1: ZB + 2 }), norm({ t: 'wall', a: 5, b: BIG * 9, z0: ZB, z1: ZB + 2 }));
function solids() {
  if (G.mode === 'hub') {
    const s = [...HUB_BOUNDS, HUB_FLOOR, HUB.wall2d, HUB.wall3d, HUB.wall4d, ...HUB.secret];
    for (const g of HUB.gates) if (!done(g.after)) s.push(g);
    return s;
  }
  if (!G.L.bounds) G.L.bounds = BOUNDS(G.L.len);
  const s = [...G.L.bounds];
  for (const it of G.L.items) if (it.t === 'wall' || it.t === 'floor' || (it.t === 'door' && !doorOpen(it))) s.push(it);
  return s;
}
const ov = (p0, p1, q0, q1) => p1 > q0 + 1e-6 && p0 < q1 - 1e-6;
// zone de niveau sur la carte : il faut être entièrement dedans (son cadre 3D fait z ∈ [-1.5, 1.5])
const inZone = z => G.x - PS / 2 >= z.a - 0.01 && G.x + PS / 2 <= z.b + 0.01 && G.y < 1 && Math.abs(G.z - (z.zc || 0)) + PS / 2 <= 1.51;
const overlapX = (x, a, b) => x + PS / 2 > a && x - PS / 2 < b;
const overlapY = (y, it) => ov(y, y + PS, it.y0, it.y1);
const overlapZ = (z, it) => ov(z - PS / 2, z + PS / 2, it.z0, it.z1);
const overlapW = (w, it) => ov(w - PS / 2, w + PS / 2, it.w0, it.w1);
const hits = (x, y, z, it, w = G.w) => ov(x - PS / 2, x + PS / 2, it.a, it.b) && overlapY(y, it) && overlapZ(z, it) && overlapW(w, it);
// ce que montre une vue de dimension d : la tranche à la position du joueur sur les axes figés
// (l'écran montre au plus 3 axes : la vue 4D est la tranche 3D à la position w du joueur)
const inSlice = (it, d) => overlapW(G.w, it) && (d >= 3 || overlapZ(G.z, it)) && (d >= 2 || overlapY(G.y, it));

// ---------- intro : du néant au point (0D), puis à la ligne (1D) ----------
// Jouée à la première visite, ou avec ?intro dans l'URL. Échap ou Entrée pour passer.
const INTRO = [
  { t: 'Au commencement, il n’y avait rien.', d: 3 },
  { t: 'Puis un point.', d: 2.8 },
  { t: 'Un point n’a ni avant, ni après.', d: 3.2 },
  { t: 'Il ne peut aller nulle part.', d: 7, tryMove: true },
  { t: 'Alors il s’étire…', d: 2.4, stretch: true },
  { t: '… et devient une ligne.', d: 3, line: true },
  { t: 'Chaque dimension s’ouvre à son tour.', d: 3, toHub: true },
];
function startIntro() {
  G.mode = 'intro'; G.intro = { i: 0, t: 0, tried: 0, jit: 0, end: INTRO[0].d };
  G.x = G.cam = HUB.start; G.y = G.z = 0; G.d = 1; G.fade = 0;
  goBtn.classList.remove('on');
}
function finishIntro() {
  tutDone('intro');
  G.mode = 'hub'; G.x = G.cam = HUB.start; G.d = 1; G.fade = G.intro && G.intro.i === INTRO.length ? 0 : 1;
}
function stepIntro(dt) {
  const I = G.intro, ph = INTRO[I.i];
  I.t += dt;
  if (ph.tryMove && (keys.left || keys.right)) { if (!I.tried) I.tried = I.t; I.jit = 1; }
  I.jit = Math.max(0, I.jit - dt * 3);
  I.end = ph.tryMove && I.tried ? Math.min(ph.d, I.tried + 1.8) : ph.d;
  if (I.t >= I.end) {
    I.i++; I.t = 0;
    if (I.i >= INTRO.length) finishIntro();
    else I.end = INTRO[I.i].d;
  }
}
function renderIntro() {
  const I = G.intro, ph = INTRO[I.i], s = SC(), cx = W / 2, cy = H / 2;
  const p = Math.min(1, I.t / I.end), fadeTxt = Math.min(1, I.t / 0.6, (I.end - I.t) / 0.6);
  ctx.font = FONT; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  // la carte 1D apparaît sous la ligne à la fin
  if (ph.toHub) {
    ctx.globalAlpha = ease(p);
    const ox = W / 2 - G.cam * s; view1(x => ox + x * s, s, cy);
    ctx.globalAlpha = 1;
  }
  // la ligne
  if (I.i >= 5) {
    const half = (ph.line ? ease(p) : 1) * (W / 2 + 20);
    ctx.strokeStyle = rgba(INK, 0.25); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx - half, cy); ctx.lineTo(cx + half, cy); ctx.stroke();
  }
  // le point
  if (I.i >= 1) {
    const a = I.i === 1 ? ease(Math.min(1, I.t / 1.2)) : 1;
    const jx = Math.sin((G.clock || 0) * 70) * I.jit * 5;
    const breathe = I.i < 4 ? 1 + 0.15 * Math.sin((G.clock || 0) * 2.5) : 1;
    ctx.fillStyle = rgba(ACC, a);
    if (I.i < 4) { ctx.beginPath(); ctx.arc(cx + jx, cy, 4.5 * breathe, 0, Math.PI * 2); ctx.fill(); }
    else {
      const e = I.i === 4 ? ease(p) : 1, w = 9 + (PS * s - 9) * e, h = 9 + (10 - 9) * e;
      ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
    }
  }
  // le texte
  ctx.fillStyle = rgba(INK, 0.8 * Math.max(0, fadeTxt));
  ctx.fillText(ph.t, cx, cy + 70);
  if (ph.tryMove && I.t > 1) { ctx.globalAlpha = Math.max(0, fadeTxt); keyRow(['←', '→'], cx, cy + 112, ''); ctx.globalAlpha = 1; }
  // la dimension : 0D, puis 1D quand la ligne naît
  const b = DIMBOX(1), oneD = I.i >= 5;
  ctx.textAlign = 'left';
  if (I.i >= 1) {
    ctx.globalAlpha = I.i === 1 ? ease(Math.min(1, I.t / 1.2)) : 1;
    ctx.fillStyle = INK; ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = BG; ctx.textAlign = 'center'; ctx.fillText(oneD ? '1D' : '0D', b.x + b.w / 2, b.y + b.h / 2 + 1); ctx.textAlign = 'left';
    if (ph.line && I.t < 0.8) { const k = I.t / 0.8, g = k * 12; ctx.strokeStyle = rgba(ACC, 1 - k); ctx.lineWidth = 2; ctx.strokeRect(b.x - g, b.y - g, b.w + 2 * g, b.h + 2 * g); }
    ctx.globalAlpha = 1;
  }
  ctx.textAlign = 'right'; ctx.fillStyle = rgba(INK, 0.25);
  ctx.fillText('Échap pour passer', W - 24, 30);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
}

// ---------- simulation ----------
function step(dt) {
  G.clock = (G.clock || 0) + dt;
  if (G.mode === 'intro') { stepIntro(dt); return; }
  if (G.fade > 0) G.fade = Math.max(0, G.fade - dt * 3);
  if (G.sw > 0) G.sw = Math.max(0, G.sw - dt);
  if (G.dead > 0) {
    G.dead -= dt;
    if (G.dead <= 0) {
      G.x = G.cpx; G.y = G.cpy; G.z = G.cpz; G.w = G.cpw; G.vy = 0; G.d = G.L.startD || 1; G.cam = G.x; G.camY = 0;
      if (G.L.auto) { G.d = G.cpd || G.d; G.t = (G.cpx - G.L.start) / G.L.auto; Music.start(G.t, G.L.bpm); } // la musique reprend au bon temps
    }
    return;
  }
  if (G.won > 0) { G.won -= dt; if (G.won <= 0) enterHub(G.lv); return; }
  if (G.mode === 'level') {
    G.t += dt;
    if (G.L.auto) Music.tick(G.t, rhythmSong);
    for (const k in G.timers) G.timers[k] = Math.max(0, G.timers[k] - dt);
  }
  const S = solids();
  // x
  const auto = G.mode === 'level' && G.L.auto;
  const dir = auto ? 1 : (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const want = G.x + dir * (auto || SPEED) * dt;
  let nx = want;
  for (const s of S) if (hits(nx, G.y, G.z, s)) nx = dir > 0 ? s.a - PS / 2 : dir < 0 ? s.b + PS / 2 : nx;
  // une porte qui se referme sur le joueur le repousse du côté le plus proche
  for (const s of S) if (hits(nx, G.y, G.z, s)) nx = (nx < (s.a + s.b) / 2) ? s.a - PS / 2 - 0.001 : s.b + PS / 2 + 0.001;
  G.x = nx;
  if (auto && nx < want - 1e-4) { die(); return; } // course auto : un obstacle de face, c'est la chute
  // z : seulement en 3D (le vent aussi)
  if (G.d >= 3) {
    let vz = ((keys.up ? 1 : 0) - (keys.down ? 1 : 0)) * SPEED;
    if (G.mode === 'level') for (const it of G.L.items) if (it.t === 'wind' && hits(G.x, G.y, G.z, it)) vz += it.fz || 0;
    let nz = G.z + vz * dt;
    for (const s of S) if (hits(G.x, G.y, nz, s)) nz = vz > 0 ? s.z0 - PS / 2 : vz < 0 ? s.z1 + PS / 2 : nz;
    G.z = nz;
  }
  // w : seulement en 4D (E / A)
  if (G.d >= 4) {
    let vw = ((keys.wp ? 1 : 0) - (keys.wm ? 1 : 0)) * WSPEED;
    if (G.mode === 'level') for (const it of G.L.items) if (it.t === 'wind' && hits(G.x, G.y, G.z, it)) vw += it.fw || 0;
    let nw = G.w + vw * dt;
    for (const s of S) if (hits(G.x, G.y, G.z, s, nw)) nw = vw > 0 ? s.w0 - PS / 2 : vw < 0 ? s.w1 + PS / 2 : nw;
    G.w = nw;
  }
  // y : à partir de la 2D (en 1D, la hauteur est figée : rien ne tombe)
  if (G.d >= 2) {
    const wantJump = keys.space || (G.d === 2 && keys.up);
    if (wantJump && G.ground) { G.vy = JUMP; keys.space = false; if (G.d === 2) keys.up = false; }
    G.vy -= GRAV * dt;
    let ny = G.y + G.vy * dt; G.ground = false;
    for (const s of S) if (hits(G.x, ny, G.z, s)) {
      if (G.vy <= 0) { ny = s.y1; G.ground = true; } else ny = s.y0 - PS;
      G.vy = 0;
    }
    G.y = ny;
  } else { G.vy = 0; G.ground = false; }

  if (G.mode === 'hub') {
    if (Math.abs(G.x - HUB.start) > 2) tutDone('move');
    if (G.x > 18.5 && done(0)) tutDone('gate');
    if (G.x > 78) tutDone('wall2d');
    if (G.x > 124) tutDone('wall3d');
    if (G.x > 155) tutDone('wall4d');
    const z = HUB.zones.find(inZone);
    if (z) { goBtn.textContent = `▶ ${LEVELS[z.n].name}  (Entrée)`; goBtn.dataset.n = z.n; goBtn.classList.add('on'); }
    else goBtn.classList.remove('on');
    return;
  }
  if (G.y < -6) { die(); return; }
  for (const it of G.L.items) {
    const hit = hits(G.x, G.y, G.z, it);
    if (it.t === 'blink' && hit && blinkOn(it)) { die(); return; }
    if (it.t === 'spike' && hit) { die(); return; }
    if (it.t === 'cp' && Math.abs(G.x - it.x) < 0.5 && Math.abs(G.y - it.y) < 1 && G.cpx !== it.x) { G.cpx = it.x; G.cpy = it.y; G.cpz = G.z; G.cpw = G.w; G.cpd = G.d; }
    if (it.t === 'sw' && Math.abs(G.x - it.x) < 0.5 && Math.abs(G.y - it.y) < 1) { const d = G.L.items.find(o => o.id === it.door); G.timers[it.door] = d.dur; }
    if (it.t === 'goal') {
      const inside = G.x - PS / 2 >= it.a - 0.01 && G.x + PS / 2 <= it.b + 0.01 && G.y >= it.y0 - 0.01 && G.y + PS <= it.y1 + 0.01
        && G.z - PS / 2 >= it.z0 - 0.01 && G.z + PS / 2 <= it.z1 + 0.01
        && G.w - PS / 2 >= it.w0 - 0.01 && G.w + PS / 2 <= it.w1 + 0.01; // entièrement dedans, sur les 4 axes
      G.hold = inside ? G.hold + dt : 0;
      if (G.hold >= HOLD) { win(); return; }
    }
  }
}
function die() { G.lastDeath = G.clock; G.hold = 0; G.dead = 0.6; G.deaths++; G.timers = {}; if (G.L && G.L.auto) Music.stop(0.05); }
// ---------- musique : techno minimale synthétisée (Web Audio), calée sur l'horloge du niveau ----------
const Music = {
  ac: null, bus: null, on: false, t0: 0, next: 0, bpm: 128, noise: null, mute: false,
  get S() { return 60 / this.bpm / 4; }, // une double-croche
  init() {
    if (this.ac) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ac = new AC();
    const comp = this.ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    this.out = this.ac.createGain(); this.out.gain.value = 0.55;
    this.out.connect(comp); comp.connect(this.ac.destination);
    const n = this.ac.createBuffer(1, this.ac.sampleRate, this.ac.sampleRate), d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = n;
    return true;
  },
  start(gt, bpm) {
    if (this.mute || !this.init()) return;
    this.ac.resume();
    this.stop(0.02);
    this.bpm = bpm; this.bus = this.ac.createGain(); this.bus.connect(this.out);
    this.t0 = this.ac.currentTime + 0.03 - gt; this.next = Math.max(0, Math.ceil(gt / this.S)); this.on = true;
  },
  stop(fade = 0.08) {
    this.on = false;
    if (!this.bus) return;
    const b = this.bus, t = this.ac.currentTime;
    b.gain.setValueAtTime(b.gain.value, t); b.gain.linearRampToValueAtTime(0, t + fade);
    setTimeout(() => b.disconnect(), fade * 1000 + 400);
    this.bus = null;
  },
  tick(gt, song) {
    if (!this.on) return;
    const now = this.ac.currentTime;
    // l'horloge du jeu fait foi : si l'audio dérive (onglet ralenti…), on recale
    if (Math.abs(now - this.t0 - gt) > 0.08) { this.t0 = now - gt; this.next = Math.max(this.next, Math.ceil(gt / this.S)); }
    while (this.t0 + this.next * this.S < now + 0.12) {
      const at = this.t0 + this.next * this.S;
      if (at >= now - 0.02) song(this.next, at);
      this.next++;
    }
  },
  env(node, at, peak, dur, a = 0.003) { const g = this.ac.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak, at + a); g.gain.exponentialRampToValueAtTime(0.0001, at + dur); node.connect(g); g.connect(this.bus); return g; },
  kick(at) { const o = this.ac.createOscillator(); o.frequency.setValueAtTime(140, at); o.frequency.exponentialRampToValueAtTime(42, at + 0.11); this.env(o, at, 1, 0.32); o.start(at); o.stop(at + 0.35); },
  hat(at, open) {
    const src = this.ac.createBufferSource(); src.buffer = this.noise;
    const f = this.ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7500; src.connect(f);
    this.env(f, at, open ? 0.16 : 0.12, open ? 0.22 : 0.045); src.start(at, Math.random() * 0.5); src.stop(at + 0.3);
  },
  clap(at) {
    const src = this.ac.createBufferSource(); src.buffer = this.noise;
    const f = this.ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 0.9; src.connect(f);
    this.env(f, at, 0.35, 0.16); src.start(at, Math.random() * 0.5); src.stop(at + 0.2);
  },
  bass(at, hz) {
    const o = this.ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz;
    const f = this.ac.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 6; f.frequency.setValueAtTime(900, at); f.frequency.exponentialRampToValueAtTime(140, at + 0.14); o.connect(f);
    this.env(f, at, 0.32, 0.2); o.start(at); o.stop(at + 0.22);
  },
  blip(at, hz, vol = 0.07, dur = 0.12, type = 'square') { if (!this.bus) return; const o = this.ac.createOscillator(); o.type = type; o.frequency.value = hz; this.env(o, at, vol, dur); o.start(at); o.stop(at + dur + 0.02); },
  pad(at, hz, dur) {
    for (const k of [1, 1.5, 2.003]) { const o = this.ac.createOscillator(); o.type = 'triangle'; o.frequency.value = hz * k; this.env(o, at, 0.035, dur, dur * 0.4); o.start(at); o.stop(at + dur + 0.05); }
  },
};
// la partition du niveau rythmique : sections calées sur le niveau (voir RHYTHM)
function rhythmSong(i, at) {
  const M = Music, bar = Math.floor(i / 16), st = i % 16, R = RHYTHM;
  const sec = R.sections.find(x => bar >= x[0] && bar < x[1]) || [0, 0, 'full'];
  const kind = sec[2], root = [55, 55, 43.65, 49][Math.floor(bar / 2) % 4];
  if (R.cueSteps.has(i)) M.blip(at, 1760, 0.06, 0.09, 'triangle'); // un « ping » : c'est le moment d'agir
  if (kind === 'end') { if (st === 0 && bar === sec[0]) { M.kick(at); M.pad(at, 110, 3); M.hat(at, true); } return; }
  if (kind === 'float') { // en 1D, plus de basse ni de kick : on flotte
    if (st === 0) M.pad(at, root * 2, 1.7);
    if (st % 4 === 2) M.hat(at);
    if (st % 3 === 0) M.blip(at, [440, 523.3, 659.3, 784][(i / 3 | 0) % 4], 0.03, 0.25, 'triangle');
    return;
  }
  if (st % 4 === 0) M.kick(at);
  if (st % 4 === 2) M.hat(at, kind === '4d' && st === 14);
  if (kind !== 'intro' && (st === 4 || st === 12)) M.clap(at);
  if (kind !== 'intro' && (st % 4 === 2 || st === 3 || st === 11)) M.bass(at, root);
  if (kind === '3d' && st % 2 === 0) M.blip(at, [220, 261.6, 329.6, 392, 440][(i * 3) % 5], 0.045, 0.09);
  if (kind === '4d' && st % 2 === 1) M.blip(at, [440, 523.3, 659.3, 784, 880][(i * 2) % 5], 0.04, 0.08, 'sawtooth');
}

function win() {
  const n = G.lv, first = !save.done[n];
  save.done[n] = true;
  if (!save.best[n] || G.t < save.best[n]) save.best[n] = +G.t.toFixed(2);
  persist();
  G.won = 1.8; G.firstWin = first;
  if (G.L.auto) { Music.next = Infinity; Music.stop(1.6); }
}

// ---------- rendu ----------
const SC = () => Math.min(W / 22, 46);
function items() {
  if (G.mode === 'level') return G.L.items;
  const out = [HUB_FLOOR, HUB.wall2d, HUB.wall3d, HUB.wall4d, ...HUB.secret.filter(it => !it.rim)]; // les bords restent invisibles
  for (const g of HUB.gates) out.push(done(g.after) ? { ...g, t: 'gateOpen' } : g);
  return out;
}
const lenNow = () => G.mode === 'level' ? G.L.len : HUB.len;

// vue 1D : une ligne = la tranche du monde à la hauteur et à la profondeur du joueur
function view1(X, s, cy) {
  const len = lenNow();
  ctx.strokeStyle = rgba(INK, 0.25); ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(X(0), cy); ctx.lineTo(X(len), cy); ctx.stroke();
  ctx.fillStyle = INK; ctx.fillRect(X(-1), cy - 5, s, 10); ctx.fillRect(X(len), cy - 5, s, 10);
  if (G.mode !== 'level') hubDecor(X, s, cy, 1);
  for (const it of items()) {
    if (it.t === 'cue') { drawCue(it, X(it.x), cy - 46); continue; }
    if (it.t === 'cp') { if (Math.abs(it.y - G.y) < 1) drawCp(it, X(it.x), cy - 14, cy + 14); continue; }
    if (it.t === 'sw') { if (Math.abs(it.y - G.y) < 1) drawSw(it, X(it.x), cy); continue; }
    if (it.t === 'gateOpen') { ctx.strokeStyle = rgba(INK, 0.15); ctx.setLineDash([3, 4]); ctx.strokeRect(X(it.a), cy - 5, (it.b - it.a) * s, 10); ctx.setLineDash([]); continue; }
    if (it.t === 'floor' || it.t === 'wind' || !inSlice(it, 1)) continue;
    const x = X(it.a), w = (it.b - it.a) * s;
    if (it.t === 'wall') { ctx.fillStyle = INK; ctx.fillRect(x, cy - 5, w, 10); }
    else if (it.t === 'door') drawDoor(it, x, w, cy - 5, 10, cy - 22);
    else if (it.t === 'blink' || it.t === 'spike') drawTeeth(it, X, cy, 9, 4);
    else if (it.t === 'goal') drawGoal(it, x, w, cy - 5, 10, cy - 22);
  }
}

// vue 2D : de profil, la tranche à la profondeur du joueur
function view2(X, s, cy) {
  const Y = y => cy + G.camY * s - y * s, bottom = H + 10, top = -10;
  const cl = v => Math.max(top, Math.min(bottom, v));
  if (G.mode === 'hub') hubDecor(X, s, Y(0), 2, Y);
  for (const it of items()) {
    if (it.t === 'cue') { drawCue(it, X(it.x), Y(2.9)); continue; }
    if (it.t === 'cp') { drawCp(it, X(it.x), Y(it.y + 1), Y(it.y)); continue; }
    if (it.t === 'sw') { drawSw(it, X(it.x), Y(it.y + 0.3)); continue; }
    if (it.t === 'wind' || (it.t !== 'gateOpen' && !inSlice(it, 2))) continue;
    const x = X(it.a), w = (it.b - it.a) * s, y0 = cl(Y(it.y1)), y1 = cl(Y(it.y0));
    if (it.t === 'gateOpen') { ctx.strokeStyle = rgba(INK, 0.15); ctx.setLineDash([3, 4]); ctx.strokeRect(x, y0, w, y1 - y0); ctx.setLineDash([]); }
    else if (it.t === 'floor') { ctx.fillStyle = rgba(INK, 0.07); ctx.fillRect(x, y0, w, y1 - y0); ctx.fillStyle = INK; ctx.fillRect(x, y0, w, 2); }
    else if (it.t === 'wall') { ctx.fillStyle = INK; ctx.fillRect(x, y0, w, y1 - y0); }
    else if (it.t === 'door') drawDoor(it, x, w, y0, y1 - y0, Y(it.y1 > 10 ? 1.6 : it.y1 + 0.4));
    else if (it.t === 'blink' || it.t === 'spike') drawTeeth(it, X, 0, (Y(it.y0) - Y(it.y1)) / 2, 2, Y(it.y0));
    else if (it.t === 'goal') drawGoal(it, x, w, y0, y1 - y0, y0 - 16);
  }
  const len = lenNow();
  ctx.fillStyle = INK; ctx.fillRect(X(-1), top, s, bottom); ctx.fillRect(X(len), top, s, bottom);
}

function drawDoor(it, x, w, y, h, ly) {
  if (doorOpen(it)) {
    ctx.strokeStyle = rgba(INK, 0.3); ctx.setLineDash([3, 4]); ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h); ctx.setLineDash([]);
  } else { ctx.fillStyle = INK; ctx.fillRect(x, y, w, h); }
  if (it.id) { // porte pilotée : jauge du temps restant
    const r = (G.timers[it.id] || 0) / it.dur;
    ctx.fillStyle = rgba(INK, 0.15); ctx.fillRect(x - 8, ly + 2, w + 16, 3);
    ctx.fillStyle = ACC; ctx.fillRect(x - 8, ly + 2, (w + 16) * r, 3);
  } else { // porte périodique : petit cadran
    const p = phaseOf(it, G.t);
    ctx.strokeStyle = rgba(INK, 0.3); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(x + w / 2, ly, 5, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); ctx.stroke();
  }
}
function blinkState(it) {
  if (it.t !== 'blink') return { on: true, warn: 0 };
  const on = blinkOn(it), until = (1 - phaseOf(it, G.t)) * it.period;
  return { on, warn: !on && until < 0.35 ? 1 - until / 0.35 : 0 }; // annonce : les dents se dressent juste avant
}
function drawTeeth(it, X, cy, amp, minAmp, base) {
  const { on, warn } = blinkState(it);
  const a = on ? 1 : 0.12 + warn * 0.4, hgt = on ? amp : Math.min(amp, minAmp + warn * 4);
  ctx.strokeStyle = rgba(INK, a); ctx.lineWidth = on ? 1.6 : 1;
  ctx.beginPath();
  const n = Math.max(2, Math.round((it.b - it.a) * 3));
  for (let i = 0; i <= n * 2; i++) {
    const x = X(it.a + (it.b - it.a) * i / (n * 2));
    const y = base != null ? (i % 2 ? base - hgt * 2 : base) : cy + (i % 2 ? -hgt : hgt);
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.stroke();
}
function drawGoal(it, x, w, y, h, ly) {
  const r = Math.min(1, G.hold / HOLD);
  if (r > 0) { ctx.fillStyle = ACC; ctx.fillRect(x, y + h * (1 - r), w, h * r); }
  ctx.strokeStyle = ACC; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
}
function drawCp(it, x, y0, y1) {
  const got = G.cpx === it.x;
  ctx.strokeStyle = got ? ACC : rgba(INK, 0.35); ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke();
  ctx.fillStyle = got ? ACC : rgba(INK, 0.35); ctx.fillRect(x, y0, 7, 5);
}
function drawSw(it, x, y) {
  ctx.strokeStyle = ACC; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.stroke();
  if ((G.timers[it.door] || 0) > 0) { ctx.fillStyle = ACC; ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill(); }
}

// textes du hub : zones, verrous, murs de dimension
function wallText(D) {
  const ok = unlockedD() >= D;
  if (!ok) return [{ 2: '2D · termine les 5 niveaux 1D', 3: '3D · termine les niveaux 2D', 4: '4D · termine les niveaux 3D' }[D], false];
  if (G.d < D) return [`${D}D débloquée · appuie sur ${D}`, true];
  return [{ 2: 'saute : espace ou ↑', 3: 'fais le tour : ↑ ↓ (ou Z S)', 4: 'glisse sur w : E A' }[D], true];
}
function zoneLabel(z) {
  const reach = z.secret || z.n < 5 || unlockedD() >= (z.n < 8 ? 2 : z.n < 10 ? 3 : 4);
  const L = LEVELS[z.n];
  return { reach, num: `${z.n + 1}`, name: L.name };
}
function hubDecor(X, s, base, d, Y) {
  for (const z of HUB.zones) {
    if (Math.abs(G.z - (z.zc || 0)) > 1.5) continue;
    const here = inZone(z), cx = X((z.a + z.b) / 2), lab = zoneLabel(z);
    const top = d === 1 ? base - 22 : Y(1.8), bot = d === 1 ? base + 22 : Y(0);
    ctx.strokeStyle = here ? ACC : rgba(INK, done(z.n) ? 0.7 : lab.reach ? 0.35 : 0.15); ctx.lineWidth = here ? 2 : 1;
    ctx.strokeRect(X(z.a), top, (z.b - z.a) * s, bot - top);
    ctx.fillStyle = here ? ACC : rgba(INK, lab.reach ? 0.6 : 0.25);
    ctx.fillText(lab.name, cx, top - 18);
    if (here && save.best[z.n]) { ctx.fillStyle = rgba(INK, 0.45); ctx.fillText(`✓ ${save.best[z.n].toFixed(1)} s`, cx, bot + 18); } // meilleur temps : seulement dans la zone
  }
  for (const g of HUB.gates) if (!done(g.after)) { ctx.fillStyle = rgba(INK, 0.35); ctx.fillText('🔒', X((g.a + g.b) / 2), (d === 1 ? base : Y(1.5)) - 26); }
  ctx.textAlign = 'left';
  for (const [w, which] of DWALLS) {
    const [txt, ok] = wallText(which);
    ctx.fillStyle = ok ? ACC : rgba(INK, 0.4);
    ctx.fillText(txt, X(w.b) + 8, (d === 1 ? base : Y(w.y1)) - 26);
  }
  ctx.textAlign = 'center';
}

function drawPlayer(X, s, cy, d) {
  const py = d === 1 ? cy - 5 : cy + G.camY * s - (G.y + PS) * s, ph = d === 1 ? 10 : PS * s;
  if (G.dead > 0) {
    const k = 1 - G.dead / 0.6;
    ctx.fillStyle = rgba(ACC, 1 - k);
    for (const dx of [-1, 1]) for (const dy of d === 1 ? [0] : [-1, 1]) ctx.fillRect(X(G.x) + dx * k * 30 - 3, py + ph / 2 + dy * k * 30 - 3, 6, 6);
  } else { ctx.fillStyle = ACC; ctx.fillRect(X(G.x - PS / 2), py, PS * s, ph); }
}

// ---------- vue 3D : caméra derrière, un peu à gauche et au-dessus ----------
const YAW = 0.3, PITCH = 0.5, DIST = 14, NEAR = 0.2, FLAT = 90;
// u = 1 : caméra 3D normale. u = 0 : caméra de profil, très loin, au même cadrage que la vue 2D.
// Entre les deux, la caméra pivote : le plan 2D prend de la profondeur.
function camera3(u = 1) {
  const lerp = (a, b) => a + (b - a) * u, lerpLog = (a, b) => Math.exp(lerp(Math.log(a), Math.log(b)));
  const tz = Math.abs(G.camZ) <= ZB ? G.camZ * 0.5 : G.camZ - Math.sign(G.camZ) * ZB / 2;
  const T = [G.cam + 2.5 * u, G.camY + 0.4 * u, lerp(G.z, tz)];
  const yaw = orbit.yaw * u, pitch = orbit.pitch * u, DIST_ = lerpLog(FLAT, DIST);
  const sy = Math.sin(yaw), cy = Math.cos(yaw);
  const eye = [T[0] - sy * DIST_ * Math.cos(pitch), T[1] + DIST_ * Math.sin(pitch), T[2] - cy * DIST_ * Math.cos(pitch)];
  let F = [T[0] - eye[0], T[1] - eye[1], T[2] - eye[2]];
  const n = Math.hypot(...F); F = F.map(v => v / n);
  const R = [cy, 0, -sy];
  const U = [F[1] * R[2] - F[2] * R[1], F[2] * R[0] - F[0] * R[2], F[0] * R[1] - F[1] * R[0]];
  const foc = DIST_ * lerpLog(SC(), Math.min(W, H) * 1.05 / DIST);
  const view = q => { const d = [q[0] - eye[0], q[1] - eye[1], q[2] - eye[2]]; return [d[0] * R[0] + d[1] * R[1] + d[2] * R[2], d[0] * U[0] + d[1] * U[1] + d[2] * U[2], d[0] * F[0] + d[1] * F[1] + d[2] * F[2]]; };
  const scr = v => [W / 2 + v[0] / v[2] * foc, H * 0.5 - v[1] / v[2] * foc];
  return { eye, view, scr, pt: q => { const v = view(q); return v[2] > NEAR ? scr(v) : null; } };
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
const PSHADE = ['#c9461f', '#f07a55', '#e4572e'];
const FACES = [[0, 2, 6, 4, 0, -1], [1, 3, 7, 5, 0, 1], [0, 1, 5, 4, 1, -1], [2, 3, 7, 6, 1, 1], [0, 1, 3, 2, 2, -1], [4, 5, 7, 6, 2, 1]];
function corners(b) {
  const c = [];
  for (let m = 0; m < 8; m++) c.push([m & 1 ? b.max[0] : b.min[0], m & 2 ? b.max[1] : b.min[1], m & 4 ? b.max[2] : b.min[2]]);
  return c;
}
function drawBox3(C, b, fill, stroke, lw) {
  const w = corners(b), v = w.map(C.view);
  // b.cut[k] = [min, max] : faces de découpe (intérieures à un autre solide), ni dessinées ni cernées
  const onCut = (p, q) => { if (!b.cut) return false; for (let m = 0; m < 3; m++) if (p[m] === q[m] && ((p[m] === b.min[m] && b.cut[m][0]) || (p[m] === b.max[m] && b.cut[m][1]))) return true; return false; };
  for (const f of FACES) {
    const ax = f[4], sg = f[5], fc = sg > 0 ? b.max[ax] : b.min[ax];
    if ((C.eye[ax] - fc) * sg <= 0) continue; // face de dos
    if (b.cut && b.cut[ax][sg > 0 ? 1 : 0]) continue;
    const poly = clipPoly([v[f[0]], v[f[1]], v[f[2]], v[f[3]]]);
    if (poly.length < 3) continue;
    ctx.beginPath();
    poly.forEach((p, i) => { const s = C.scr(p); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); });
    ctx.closePath();
    if (fill) { ctx.fillStyle = Array.isArray(fill) ? fill[ax] : fill; ctx.fill(); }
    ctx.strokeStyle = stroke; ctx.lineWidth = lw;
    if (!b.cut) { ctx.stroke(); continue; }
    ctx.beginPath();
    for (let e = 0; e < 4; e++) {
      const i = f[e], j = f[(e + 1) % 4];
      if (onCut(w[i], w[j])) continue;
      let a = v[i], c = v[j];
      if (a[2] < NEAR && c[2] < NEAR) continue;
      if (a[2] < NEAR || c[2] < NEAR) { const t = (NEAR - a[2]) / (c[2] - a[2]), q = [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, NEAR]; if (a[2] < NEAR) a = q; else c = q; }
      const A = C.scr(a), E = C.scr(c); ctx.moveTo(A[0], A[1]); ctx.lineTo(E[0], E[1]);
    }
    ctx.stroke();
  }
}
// deux solides qui s'interpénètrent n'ont pas d'ordre de dessin : on découpe le second hors du premier
const interpenetrate = (A, B) => [0, 1, 2].every(k => A.min[k] < B.max[k] - 1e-6 && B.min[k] < A.max[k] - 1e-6);
function subtractBox(B, A) {
  const cl = x => ({ min: [...x.min], max: [...x.max], cut: x.cut.map(c => [...c]) });
  const rest = cl({ min: B.min, max: B.max, cut: B.cut || [[0, 0], [0, 0], [0, 0]] }), out = [];
  for (let k = 0; k < 3; k++) {
    if (rest.min[k] < A.min[k]) { const p = cl(rest); p.max[k] = A.min[k]; p.cut[k][1] = 1; out.push(p); rest.min[k] = A.min[k]; rest.cut[k][0] = 1; }
    if (rest.max[k] > A.max[k]) { const p = cl(rest); p.min[k] = A.max[k]; p.cut[k][0] = 1; out.push(p); rest.max[k] = A.max[k]; rest.cut[k][1] = 1; }
  }
  return out;
}
function disjoint(L, dist) {
  const solid = [], rest = [];
  for (const e of L) (e.solid ? solid : rest).push(e);
  const kept = [];
  for (const e of solid) {
    let parts = [e.b];
    for (const o of kept) parts = parts.flatMap(p => interpenetrate(p, o.b) ? subtractBox(p, o.b) : [p]);
    for (const p of parts) kept.push({ ...e, b: p, k: dist(p) });
  }
  return [...kept, ...rest];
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
const box = (it, y0, y1) => ({ min: [it.a, y0 != null ? y0 : it.y0, it.z0], max: [it.b, y1 != null ? y1 : it.y1, it.z1] });
// Ordre de dessin des boîtes (algorithme du peintre exact pour des boîtes alignées) :
// si deux boîtes sont séparées sur un axe et que l'œil est du côté de B, A est derrière B.
// Tri topologique ; en cas d'égalité ou de cycle, la plus lointaine d'abord.
function behind(A, B, eye) {
  for (let k = 0; k < 3; k++) {
    if (A.max[k] <= B.min[k] + 1e-6) { if (eye[k] >= B.min[k]) return -1; if (eye[k] <= A.max[k]) return 1; }
    if (B.max[k] <= A.min[k] + 1e-6) { if (eye[k] >= A.min[k]) return 1; if (eye[k] <= B.max[k]) return -1; }
  }
  return 0;
}
function convexHull(P) {
  P = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of P) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
// deux polygones convexes se recouvrent-ils (d'au moins un demi-pixel) ? théorème de l'axe séparateur
function hullsOverlap(A, B) {
  for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
    const p = P[i], q = P[(i + 1) % P.length], nx = q[1] - p[1], ny = p[0] - q[0], l = Math.hypot(nx, ny) || 1;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const v of A) { const d = (v[0] * nx + v[1] * ny) / l; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
    for (const v of B) { const d = (v[0] * nx + v[1] * ny) / l; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
    if (a1 <= b0 + 0.5 || b1 <= a0 + 0.5) return false;
  }
  return true;
}
function depthOrder(L, C) {
  const eye = C.eye, n = L.length, after = L.map(() => []), indeg = new Array(n).fill(0);
  // rectangle à l'écran de chaque boîte : on n'ordonne que les paires qui se recouvrent vraiment à l'écran
  // (sinon des contraintes inutiles créent des cycles, et le repli par distance dessine mal)
  const hull = L.map(e => {
    // coins devant le plan proche + intersections des arêtes avec ce plan (la partie visible de la boîte)
    const v = corners(e.b).map(C.view), pts = v.filter(p => p[2] >= NEAR);
    for (let m = 0; m < 8; m++) for (let k = 1; k < 8; k <<= 1) if (!(m & k)) {
      const a = v[m], c = v[m | k];
      if ((a[2] < NEAR) !== (c[2] < NEAR)) { const t = (NEAR - a[2]) / (c[2] - a[2]); pts.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, NEAR]); }
    }
    if (!pts.length) return [];
    let h = convexHull(pts.map(C.scr));
    if (h.length < 3) h = convexHull(h.flatMap(([x, y]) => [[x - 2, y - 2], [x + 2, y - 2], [x + 2, y + 2], [x - 2, y + 2]])); // trait ou point : un peu d'épaisseur
    return h;
  });
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (hull[i].length < 3 || hull[j].length < 3 || !hullsOverlap(hull[i], hull[j])) continue;
    const c = behind(L[i].b, L[j].b, eye);
    if (c < 0) { after[i].push(j); indeg[j]++; } else if (c > 0) { after[j].push(i); indeg[i]++; }
  }
  const out = [], done = new Array(n).fill(false);
  for (let step = 0; step < n; step++) {
    let pick = -1;
    for (let i = 0; i < n; i++) if (!done[i] && indeg[i] === 0 && (pick < 0 || L[i].k > L[pick].k)) pick = i;
    if (pick < 0) for (let i = 0; i < n; i++) if (!done[i] && (pick < 0 || L[i].k > L[pick].k)) pick = i; // cycle
    done[pick] = true; out.push(L[pick]);
    for (const j of after[pick]) indeg[j]--;
  }
  return out;
}

function view3(u = 1, ghost = 0) {
  const C = camera3(u);
  const dist = b => Math.hypot((b.min[0] + b.max[0]) / 2 - C.eye[0], (b.min[1] + b.max[1]) / 2 - C.eye[1], (b.min[2] + b.max[2]) / 2 - C.eye[2]);
  const near = it => it.b > G.cam - 16 && it.a < G.cam + 24;
  const nearby = items().filter(it => it.a == null || near(it));
  const all = nearby.filter(it => it.w0 == null || overlapW(G.w, it));
  const len = lenNow();
  const L = [];
  const add = (b, draw, solid) => L.push({ k: dist(b), b, draw, solid });
  // sols : une dalle sous la surface
  for (const it of all) if (it.t === 'floor')
    add({ min: [Math.max(it.a, -1), it.y1 - 0.8, it.z0], max: [Math.min(it.b, len + 1), it.y1, it.z1] }, b => drawBox3(C, b, SHADE, INK, 1.2), true);
  // ombre du joueur, posée sur le support le plus haut
  let top = -Infinity;
  for (const it of all) if (it.t === 'floor' || it.t === 'wall') if (it.y1 <= G.y + 0.01 && overlapX(G.x, it.a, it.b) && overlapZ(G.z, it)) top = Math.max(top, it.y1);
  if (top > -Infinity && G.dead <= 0) add({ min: [G.x - PS / 2, top, G.z - PS / 2], max: [G.x + PS / 2, top, G.z + PS / 2] }, () => {
    const sh = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => C.view([G.x + a * PS * 0.5, top, G.z + c * PS * 0.5]));
    if (sh.every(v => v[2] > NEAR)) { ctx.fillStyle = rgba(INK, 0.22); ctx.beginPath(); sh.forEach((v, i) => { const s = C.scr(v); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); }); ctx.fill(); }
  });
  for (const it of all) {
    const y0 = Math.max(it.y0, 0), y1 = Math.min(it.y1, it.y1 > 10 ? 3 : it.y1);
    if (it.t === 'wall') add(box(it, y0, it.rim ? 0.35 : y1), b => drawBox3(C, b, SHADE, INK, 1.2), true);
    else if (it.t === 'gateOpen') add(box(it, 0, 3), b => { ctx.setLineDash([3, 4]); ctx.strokeStyle = rgba(INK, 0.2); ctx.lineWidth = 1; edges3(C, b); ctx.setLineDash([]); });
    else if (it.t === 'door') add(box(it, Math.max(y0, 0), y1), b => {
      if (doorOpen(it)) { ctx.setLineDash([3, 4]); ctx.strokeStyle = rgba(INK, 0.35); ctx.lineWidth = 1; edges3(C, b); ctx.setLineDash([]); }
      else drawBox3(C, b, SHADE, INK, 1.2);
    });
    else if (it.t === 'blink' || it.t === 'spike') add(box(it), b => {
      const { on, warn } = blinkState(it);
      if (on) {
        drawBox3(C, b, rgba(INK, 0.3), INK, 1.2);
        // des dents sur l'arête avant du dessus : c'est dangereux
        const n = Math.max(2, Math.round((b.max[0] - b.min[0]) * 3)), zf = C.eye[2] < b.min[2] ? b.min[2] : b.max[2];
        ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.beginPath(); let ok = true;
        for (let i = 0; i <= n * 2; i++) {
          const p = C.pt([b.min[0] + (b.max[0] - b.min[0]) * i / (n * 2), b.max[1] + (i % 2 ? 0.3 : 0), zf]);
          if (!p) { ok = false; break; }
          i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]);
        }
        if (ok) ctx.stroke();
      }
      else { ctx.strokeStyle = rgba(INK, 0.15 + warn * 0.5); ctx.setLineDash([2, 3]); ctx.lineWidth = 1; edges3(C, b); ctx.setLineDash([]); }
    });
    else if (it.t === 'goal') add(box(it), b => { const r = Math.min(1, G.hold / HOLD); drawBox3(C, b, rgba(ACC, 0.12 + 0.5 * r), ACC, 2); });
    else if (it.t === 'sw') add({ min: [it.x - 0.25, it.y, -0.25], max: [it.x + 0.25, it.y + 0.25, 0.25] }, b => drawBox3(C, b, (G.timers[it.door] || 0) > 0 ? ACC : rgba(ACC, 0.25), ACC, 1.5));
    else if (it.t === 'cp') add({ min: [it.x, it.y, 0], max: [it.x, it.y + 1, 0] }, () => {
      const p0 = C.pt([it.x, it.y, 0]), p1 = C.pt([it.x, it.y + 1, 0]);
      if (!p0 || !p1) return;
      ctx.strokeStyle = G.cpx === it.x ? ACC : rgba(INK, 0.4); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle; ctx.fillRect(p1[0], p1[1], 8, 5);
    });
  }
  if (G.mode === 'hub') for (const z of HUB.zones) if (near(z) && (!z.secret || G.z > 8)) {
    const here = inZone(z);
    const zc = z.zc || 0;
    add({ min: [z.a, 0, zc - 1.5], max: [z.b, 1.8, zc + 1.5] }, b => { ctx.strokeStyle = here ? ACC : rgba(INK, 0.4); ctx.lineWidth = here ? 2 : 1; edges3(C, b); });
  }
  if (G.dead <= 0) add({ min: [G.x - PS / 2, G.y, G.z - PS / 2], max: [G.x + PS / 2, G.y + PS, G.z + PS / 2] }, b => drawBox3(C, b, PSHADE, PEDGE, 1));
  for (const o of depthOrder(disjoint(L, dist), C)) o.draw(o.b);
  // le vent : des traits qui filent en profondeur
  if (G.mode === 'level') for (const it of all) if (it.t === 'wind' && it.fw && G.d >= 4) {
    // vent sur w : invisible en 3D ; en 4D, des tirets qui clignotent (ils viennent d'ailleurs)
    ctx.lineWidth = 1;
    for (let i = 0; i < 30; i++) {
      const x = it.a + ((i * 0.618) % 1) * (it.b - it.a), y = 0.2 + ((i * 0.377) % 1) * 1.8, z = it.z0 + ((i * 0.53) % 1) * (it.z1 - it.z0);
      const a = Math.max(0, Math.sin(G.t * 5 + i * 1.7));
      const p0 = C.pt([x - 0.25, y, z]), p1 = C.pt([x + 0.25, y, z]);
      if (p0 && p1) { ctx.strokeStyle = rgba(INK, 0.35 * a); ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke(); }
    }
  }
  if (G.mode === 'level') for (const it of all) if (it.t === 'wind' && it.fz) {
    ctx.strokeStyle = rgba(INK, 0.3); ctx.lineWidth = 1; ctx.beginPath();
    for (let i = 0; i < 26; i++) {
      const x = it.a + ((i * 0.618) % 1) * (it.b - it.a), y = 0.2 + ((i * 0.377) % 1) * 1.8;
      const span = it.z1 - it.z0, z = it.z0 + ((((i * 0.29 + G.t * it.fz / span) % 1) + 1) % 1) * span;
      const p0 = C.pt([x, y, z]), p1 = C.pt([x, y, z + Math.sign(it.fz) * 0.6]);
      if (p0 && p1) { ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); }
    }
    ctx.stroke();
  }
  // 4D : les objets des tranches voisines de w, en fantômes
  if (ghost > 0) {
    ctx.setLineDash([4, 5]); ctx.lineWidth = 1;
    for (const it of nearby) {
      if (it.w0 == null || overlapW(G.w, it) || it.t === 'gateOpen') continue;
      const g = Math.max(it.w0 - (G.w + PS / 2), (G.w - PS / 2) - it.w1);
      if (g > 6) continue;
      ctx.strokeStyle = rgba(it.t === 'goal' ? ACC : INK, ghost * (0.12 + 0.55 * (1 - g / 6)));
      const y0 = it.t === 'floor' ? it.y1 - 0.8 : Math.max(it.y0, -0.8), y1 = Math.min(it.y1, it.y1 > 10 ? 3 : it.y1);
      edges3(C, { min: [Math.max(it.a, -1), y0, it.z0], max: [Math.min(it.b, len + 1), y1, it.z1] });
    }
    ctx.setLineDash([]);
    gaugeW(nearby, ghost);
  }
  // morceaux d'explosion
  if (G.dead > 0) {
    const k = 1 - G.dead / 0.6, p = C.pt([G.x, G.y + PS / 2, G.z]);
    if (p) { ctx.fillStyle = rgba(ACC, 1 - k); for (const dx of [-1, 1]) for (const dy of [-1, 1]) ctx.fillRect(p[0] + dx * k * 30 - 3, p[1] + dy * k * 30 - 3, 6, 6); }
  }
  if (G.mode === 'level') for (const it of all) if (it.t === 'cue' && it.x > G.cam - 6 && it.x < G.cam + 24) { const p = C.pt([it.x, 2.9, G.z]); if (p) drawCue(it, p[0], p[1]); }
  // textes : hub
  if (G.mode === 'hub') {
    for (const z of HUB.zones) if (near(z) && (!z.secret || G.z > 8)) {
      const lab = zoneLabel(z), here = inZone(z), p = C.pt([(z.a + z.b) / 2, 2.4, z.zc || 0]);
      if (!p) continue;
      ctx.fillStyle = here ? ACC : rgba(INK, lab.reach ? 0.6 : 0.25); ctx.fillText(lab.name, p[0], p[1]);
      if (here && save.best[z.n]) { const q = C.pt([(z.a + z.b) / 2, 0, (z.zc || 0) - 1.5]); if (q) { ctx.fillStyle = rgba(INK, 0.45); ctx.fillText(`✓ ${save.best[z.n].toFixed(1)} s`, q[0], q[1] + 18); } }
    }
    if (near(HUB.wallSecret4) && G.z > 20 && unlockedD() >= 4) { const p = C.pt([17.6, 3.8, 26]); if (p) { ctx.fillStyle = rgba(INK, 0.4); ctx.fillText(G.d >= 4 ? 'glisse sur w : E A' : 'ce mur ne traverse pas tout w', p[0], p[1]); } }
    for (const [w, which] of DWALLS) if (near(w)) {
      const [txt, ok] = wallText(which), p = C.pt([w.b, w.y1 + 0.8, 0]);
      if (p) { ctx.fillStyle = ok ? ACC : rgba(INK, 0.4); ctx.fillText(txt, p[0], p[1]); }
    }
  }
}

// jauge w : où sont les objets (près du joueur) sur le 4e axe
function gaugeW(list, a) {
  const x0 = 24, y0 = H - 40, tw = 200, X = w => x0 + 18 + (w + WB) / (2 * WB) * tw;
  ctx.globalAlpha = a; ctx.textAlign = 'left'; ctx.font = FONT;
  ctx.fillStyle = rgba(INK, 0.5); ctx.fillText('w', x0, y0 + 1);
  ctx.fillStyle = rgba(INK, 0.15); ctx.fillRect(X(-WB), y0, tw, 1);
  for (const it of list) {
    if (it.w0 == null || it.t === 'gateOpen' || it.b < G.x - 6 || it.a > G.x + 12) continue;
    if (it.w0 <= -WB && it.w1 >= WB) continue;
    ctx.fillStyle = it.t === 'goal' ? ACC : rgba(INK, 0.5);
    ctx.fillRect(X(it.w0), y0 - 3, X(it.w1) - X(it.w0), 7);
  }
  ctx.fillStyle = ACC; ctx.fillRect(X(G.w) - 1.5, y0 - 8, 3, 17);
  ctx.globalAlpha = 1; ctx.textAlign = 'center';
}

function drawView(d, X, s, cy) {
  if (d >= 3) { view3(1, d === 4 ? 1 : 0); return; }
  if (d === 1) view1(X, s, cy); else view2(X, s, cy);
  drawPlayer(X, s, cy, d);
}

function render() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
  if (G.mode === 'intro') { renderIntro(); return; }
  G.cam += (G.x - G.cam) * 0.15;
  G.camY += (Math.max(0, G.y) * 0.5 - G.camY) * 0.1;
  G.camZ += (G.z - G.camZ) * 0.15;
  const s = SC(), cy = H / 2, ox = W / 2 - G.cam * s, X = x => ox + x * s;
  ctx.font = FONT; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  if (G.sw > 0) transition(X, s, cy);
  else drawView(G.d, X, s, cy);
  if (G.mode === 'level' && G.L.auto && G.dead <= 0 && G.won <= 0) {
    const ph = (G.t * G.L.bpm / 60) % 1; // battement : un léger flash à chaque temps
    ctx.fillStyle = rgba(ACC, 0.07 * Math.pow(1 - ph, 3)); ctx.fillRect(0, 0, W, H);
  }
  hud();
  if (G.fade > 0) { ctx.fillStyle = rgba(BG, G.fade); ctx.fillRect(0, 0, W, H); }
}

// ---------- transitions entre dimensions ----------
// 1D ↔ 2D : la ligne se déplie verticalement autour du joueur.
// 2D ↔ 3D (et 1D ↔ 3D) : la caméra pivote du profil vers la vue en perspective.
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function transition(X, s, cy) {
  const t = ease(1 - G.sw / SWT), a = G.prevD, b = G.d, lo = Math.min(a, b), hi = Math.max(a, b);
  const u = b > a ? t : 1 - t; // 0 = dimension basse, 1 = dimension haute
  const pivot = cy + G.camY * s - (G.y + PS / 2) * s;
  if (hi === 4 && lo === 3) { view3(1, u); return; } // 3D ↔ 4D : les fantômes apparaissent
  if (hi >= 3) {
    view3(u, hi === 4 ? u : 0);
    const k = Math.max(0, 1 - u * 2.5); // la vue plate s'efface au début de la rotation
    if (k > 0) {
      ctx.globalAlpha = k; ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
      if (lo === 2) drawView(2, X, s, cy);
      else { ctx.save(); ctx.translate(0, pivot - cy); drawView(1, X, s, cy); ctx.restore(); }
      ctx.globalAlpha = 1;
    }
    return;
  }
  // 1D ↔ 2D
  ctx.save();
  ctx.translate(0, pivot); ctx.scale(1, Math.max(u, 0.02)); ctx.translate(0, -pivot);
  ctx.globalAlpha = Math.min(1, u * 1.6); drawView(2, X, s, cy);
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = Math.max(0, 1 - u * 1.6); ctx.translate(0, pivot - cy); drawView(1, X, s, cy);
  ctx.restore();
  ctx.globalAlpha = 1;
}

// ---------- tutoriel : des touches dessinées, au bon moment ----------
function hubTip() {
  if (goBtn.classList.contains('on')) return null; // le bouton de la zone suffit
  const m = unlockedD();
  if (!save.tut.move) return { k: ['←', '→'], t: 'tu es un point sur une ligne · avance', alt: 'ou Q D' };
  if (!done(0) && G.x > 3 && G.x < 9) return { k: ['→'], t: 'chaque cadre est un niveau' };
  if (done(0) && !save.tut.gate && G.x > 12 && G.x < 18.5) return { k: ['→'], t: 'un niveau réussi ouvre la barrière suivante' };
  if (m >= 2 && !save.tut.wall2d && G.x > 70 && G.x < 78) return G.d < 2 ? { k: ['2'], t: 'passe en 2D' } : { k: ['espace'], t: 'saute par-dessus', alt: 'ou ↑ Z' };
  if (m >= 3 && !save.tut.wall3d && G.x > 116 && G.x < 124) return G.d < 3 ? { k: ['3'], t: 'passe en 3D' } : { k: ['↑', '↓'], t: 'fais le tour du pilier', alt: 'ou Z S' };
  if (m >= 4 && !save.tut.wall4d && G.x > 148 && G.x < 155) return G.d < 4 ? { k: ['4'], t: 'passe en 4D' } : { k: ['E', 'A'], t: 'glisse sur w : le mur n’existe pas partout' };
  return null;
}
// repère de rythme : la touche à presser, qui s'allume quand c'est le moment
function drawCue(it, x, y) {
  const d = it.x - G.x; // distance devant le joueur
  if (d < -2 || x < -40 || x > W + 40) return;
  const k = Math.max(0, 1 - Math.abs(d) / 4);
  ctx.globalAlpha = 0.35 + 0.65 * k;
  keycap(it.k, x, y);
  if (k > 0.5) { ctx.strokeStyle = ACC; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x - 18, y - 18, 36, 36, 6); ctx.stroke(); }
  ctx.globalAlpha = 1;
}
function keycap(label, x, y) {
  ctx.font = FONT;
  const w = Math.max(28, ctx.measureText(label).width + 16), h = 28, r = 4;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, r);
  ctx.fillStyle = BG; ctx.fill();
  ctx.strokeStyle = rgba(INK, 0.55); ctx.lineWidth = 1; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - w / 2 + r, y + h / 2 + 2); ctx.lineTo(x + w / 2 - r, y + h / 2 + 2); ctx.stroke(); // épaisseur de la touche
  ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.fillText(label, x, y + 1);
  return w;
}
function keyRow(keys, cx, y, alt) {
  ctx.font = FONT;
  const ws = keys.map(k => Math.max(28, ctx.measureText(k).width + 16)), gap = 8;
  let x = cx - (ws.reduce((a, b) => a + b, 0) + gap * (keys.length - 1)) / 2;
  const pulse = 0.55 + 0.45 * Math.sin((G.clock || 0) * 4);
  ctx.globalAlpha *= pulse * 0.4 + 0.6;
  keys.forEach((k, i) => { keycap(k, x + ws[i] / 2, y); x += ws[i] + gap; });
  ctx.globalAlpha = 1;
  if (alt) { ctx.fillStyle = rgba(INK, 0.35); ctx.fillText(alt, cx, y + 28); }
}
function drawTip(tip) {
  const y = H / 2 + 86;
  ctx.font = FONT; ctx.textAlign = 'center';
  const tw = ctx.measureText(tip.t).width;
  ctx.fillStyle = rgba(BG, 0.85); ctx.fillRect(W / 2 - tw / 2 - 8, y - 42, tw + 16, 24);
  ctx.fillStyle = rgba(INK, 0.6); ctx.fillText(tip.t, W / 2, y - 30);
  keyRow(tip.k, W / 2, y, tip.alt);
}

const DIMBOX = i => ({ x: 18 + (i - 1) * 40, y: 18, w: 34, h: 24 });
function hud() {
  ctx.font = FONT; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const m = maxD();
  for (let i = 1; i <= 4; i++) {
    const b = DIMBOX(i), on = i === G.d, ok = i <= m;
    if (on) { ctx.fillStyle = INK; ctx.fillRect(b.x, b.y, b.w, b.h);
      if (G.sw > 0) { const k = 1 - G.sw / SWT, g = k * 10; ctx.strokeStyle = rgba(ACC, 1 - k); ctx.lineWidth = 2; ctx.strokeRect(b.x - g, b.y - g, b.w + 2 * g, b.h + 2 * g); } }
    else if (ok) { ctx.strokeStyle = rgba(INK, 0.3); ctx.lineWidth = 1; ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1); }
    ctx.fillStyle = on ? BG : ok ? INK : rgba(INK, 0.2);
    ctx.textAlign = 'center'; ctx.fillText(ok ? i + 'D' : '·', b.x + b.w / 2, b.y + b.h / 2 + 1); ctx.textAlign = 'left';
  }
  ctx.textAlign = 'center';
  if (G.mode === 'hub') {
    ctx.fillStyle = INK; ctx.fillText('DIMENSIONS' + (ADMIN ? ' · admin' : ''), W / 2, 30);
    const tip = hubTip();
    if (tip && !G.fade) drawTip(tip);
  } else {
    const L = G.L;
    ctx.fillStyle = INK; ctx.fillText(L.name, W / 2, 30);
    ctx.fillStyle = rgba(INK, 0.5);
    const h = L.hints ? L.hints.find(h => G.x < h[0]) : [0, L.hint, L.keys];
    if (!G.won) { ctx.fillText(h[1], W / 2, 58); if (h[2]) keyRow(h[2], W / 2, 92, ''); }
    ctx.textAlign = 'right';
    ctx.fillText(`${G.t.toFixed(1)} s` + (G.deaths ? ` · ✕${G.deaths}` : ''), W - 24, 30);
    ctx.textAlign = 'center';
    if (G.deaths && G.clock - G.lastDeath < 3.5 && !G.won) drawTip({ k: ['R', 'Échap'], t: 'recommencer le niveau · revenir à la carte' });
    if (G.won > 0) {
      const unl = G.firstWin && (G.lv === UNLOCK[2] ? ' — la 2D se débloque' : G.lv === UNLOCK[3] ? ' — la 3D se débloque' : '');
      ctx.fillStyle = ACC;
      ctx.fillText(`terminé en ${G.t.toFixed(1)} s` + (unl || ''), W / 2, H / 2 - 110);
    }
  }
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
}

// ---------- entrées ----------
function launchHere() { if (G.mode === 'hub' && goBtn.classList.contains('on')) startLevel(+goBtn.dataset.n); }
goBtn.addEventListener('click', () => { launchHere(); goBtn.blur(); });
// cliquer-glisser en 3D / 4D : tourner la caméra (double-clic pour revenir à la vue par défaut)
const orbit = { yaw: YAW, pitch: PITCH };
let drag = null, dragged = false;
cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; dragged = false; });
addEventListener('pointermove', e => {
  if (!drag) { cv.style.cursor = G.d >= 3 && G.mode !== 'intro' ? 'grab' : ''; return; }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 3) dragged = true;
  if (dragged && G.d >= 3 && G.mode !== 'intro') {
    orbit.yaw = Math.max(YAW - 1.3, Math.min(YAW + 1.3, orbit.yaw + dx * 0.004));
    orbit.pitch = Math.max(0.08, Math.min(1.35, orbit.pitch + dy * 0.004));
    cv.style.cursor = 'grabbing';
  }
  drag = { x: e.clientX, y: e.clientY };
});
addEventListener('pointerup', () => { drag = null; cv.style.cursor = ''; });
cv.addEventListener('dblclick', () => { orbit.yaw = YAW; orbit.pitch = PITCH; });
cv.addEventListener('click', e => {
  if (dragged) return;
  for (let i = 1; i <= 4; i++) { const b = DIMBOX(i); if (e.clientX >= b.x && e.clientX <= b.x + b.w && e.clientY >= b.y && e.clientY <= b.y + b.h) setDim(i); }
});
const KMAP = { e: 'wp', a: 'wm', arrowleft: 'left', q: 'left', arrowright: 'right', d: 'right', arrowup: 'up', z: 'up', arrowdown: 'down', s: 'down', ' ': 'space' };
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (KMAP[k]) { if (!e.repeat || KMAP[k] === 'left' || KMAP[k] === 'right' || G.d >= 3) keys[KMAP[k]] = true; e.preventDefault(); }
  else if (G.mode === 'intro' && (k === 'enter' || k === 'escape')) finishIntro();
  else if (k === 'enter') launchHere();
  else if (k === 'm') setTheme(theme === 'dark' ? 'light' : 'dark');
  else if (e.code.startsWith('Digit')) setDim(+e.code.slice(5));
  else if (k === 'escape' && G.mode === 'level') enterHub(G.lv);
  else if (k === 'r' && G.mode === 'level') startLevel(G.lv);
});
addEventListener('keyup', e => { const k = KMAP[e.key.toLowerCase()]; if (k) keys[k] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
document.getElementById('theme').addEventListener('click', e => { setTheme(theme === 'dark' ? 'light' : 'dark'); e.currentTarget.blur(); });

if (!save.tut.intro || new URLSearchParams(location.search).has('intro')) startIntro();

let last = performance.now();
function frame(t) {
  const dt = Math.min(1 / 30, (t - last) / 1000); last = t;
  step(dt / 2); step(dt / 2);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- admin : se téléporter devant un niveau (?admin) ----------
if (ADMIN) {
  const sel = document.createElement('select');
  sel.className = 'adm'; sel.title = 'se téléporter devant un niveau';
  sel.innerHTML = '<option value="">↦ niveau…</option>' + HUB.zones.slice().sort((a, b) => (a.secret ? 1 : 0) - (b.secret ? 1 : 0) || a.a - b.a)
    .map(z => `<option value="${z.n}">${z.secret ? '◇ ' : ''}${LEVELS[z.n].name}</option>`).join('');
  sel.addEventListener('change', () => {
    const n = +sel.value;
    if (sel.value !== '') {
      if (G.mode === 'intro') finishIntro();
      enterHub(n); G.fade = 0.6;
      const need = HUB.zones.find(z => z.n === n).secret ? 3 : 1;
      G.d = Math.max(G.d, need); G.prevD = G.d; G.sw = 0;
    }
    sel.value = ''; sel.blur();
  });
  document.getElementById('corner').prepend(sel);
}
