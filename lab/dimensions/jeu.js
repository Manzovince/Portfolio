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
// vitesses +20 % ; saut plus vif (JUMP ×1,2, GRAV ×1,44) : même hauteur et même portée qu'avant
const PS = 0.6, SPEED = 6, HOLD = 0.1, GRAV = 37.44, JUMP = 12, BIG = 50, ZB = 4, WB = 4, WSPEED = 4.8, VB = 4; // VB : la 5e dimension, v ∈ [-4, 4]
const UNLOCK = { 2: 4, 3: 7, 4: 9, 5: 35 }; // index du niveau qui débloque chaque dimension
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
const unlockedD = () => done(UNLOCK[5]) ? 5 : done(UNLOCK[4]) ? 4 : done(UNLOCK[3]) ? 3 : done(UNLOCK[2]) ? 2 : 1;

// ---------- objets ----------
// Chaque objet occupe [a,b] sur x, [y0,y1] sur y (le sol est à y = 0), [z0,z1] sur z (profondeur).
// wall · door périodique (period, open, phase) ou pilotée (id, dur) · blink danger intermittent (period, on, phase)
// spike danger permanent · floor (sol, top) · wind (fz : pousse en profondeur, seulement en 3D)
// sw x → ouvre door id · cp x point de reprise · goal [a,b]
// only: [d…] l'objet n'existe que dans ces dimensions · seuil x, d : le franchir impose la dimension d
// lock [a,b] : verrou, on ne peut pas changer de dimension dedans · jeton x, y : un changement de plus (niveaux à budget)
// move: { ax, amp, period, phase } : l'objet oscille le long d'un axe (x, y, z ou w) et porte le joueur posé dessus
const DEF = {
  wall: [-BIG, BIG], door: [-BIG, BIG], blink: [0, 0.5], spike: [0, 0.5], goal: [0, 1.2], wind: [0, 3], seuil: [-BIG, BIG], lock: [-BIG, BIG],
};
function norm(it) {
  if (it.t === 'floor') { it.y0 = -BIG; it.y1 = it.top || 0; }
  else if (DEF[it.t]) { if (it.y0 == null) it.y0 = DEF[it.t][0]; if (it.y1 == null) it.y1 = DEF[it.t][1]; }
  if (it.z0 == null) it.z0 = -ZB;
  if (it.z1 == null) it.z1 = ZB;
  if (it.w0 == null) it.w0 = -WB;
  if (it.w1 == null) it.w1 = WB;
  if (it.v0 == null) it.v0 = -VB;
  if (it.v1 == null) it.v1 = VB;
  if (it.y == null) it.y = 0;
  if (it.t === 'jeton' || it.t === 'key') { if (it.z == null) it.z = 0; if (it.w == null) it.w = 0; if (it.v == null) it.v = 0; }
  if (it.move) it.base = { a: it.a, b: it.b, y0: it.y0, y1: it.y1, z0: it.z0, z1: it.z1, w0: it.w0, w1: it.w1, v0: it.v0, v1: it.v1 };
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


// ---------- niveaux rythmiques, deuxième vague ----------
// Un niveau = une partition d'actions, en temps (beats). Chaque action pose son repère (touche + « ping ») et l'obstacle qui va avec.
// La vitesse reste ~7,5 u/s quel que soit le tempo : plus c'est rapide, plus les temps sont serrés.
function makeRhythm(o) {
  const bpm = o.bpm, U = o.U, start = 1.5, speed = U * bpm / 60, X = b => start + b * U;
  const jb = JUMP / GRAV * bpm / 60; // un saut lancé sur le temps b passe son sommet à b + jb
  const items = [], cues = [], pits = [], bot = [];
  const EDGE = 0.45, ZT = o.zt || 1.4, WT = o.wt || 1.4;
  const cue = (b, k, act) => { items.push({ t: 'cue', x: X(b), k }); cues.push(b); bot.push([b, act || k]); };
  const half = (ax, to) => to > 0 ? { [ax + '0']: -4, [ax + '1']: EDGE } : { [ax + '0']: -EDGE, [ax + '1']: 4 };
  const zLead = Math.max(1.5, 0.62 * bpm / 60), wLead = Math.max(2, 0.8 * bpm / 60);
  const lane = (b, ax, to, at) => { // deux couloirs qui clignotent en alternance, sur le temps : à l'instant où on passe, seul le bon est éteint
    const c = X(at) + 0.3, T = (c - start) / speed, P = 120 / bpm, ph = ((0.25 - T / P) % 1 + 1) % 1;
    const bad = half(ax, to), good = { [ax + '0']: bad[ax + '0'] === -4 ? EDGE : -4, [ax + '1']: bad[ax + '0'] === -4 ? 4 : -EDGE };
    items.push({ t: 'blink', a: c - 0.3, b: c + 0.3, y0: 0, y1: 2.4, period: P, on: 0.5, phase: ph, ...bad });
    items.push({ t: 'blink', a: c - 0.3, b: c + 0.3, y0: 0, y1: 2.4, period: P, on: 0.5, phase: (ph + 0.5) % 1, ...good });
  };
  const A = {
    X, jb,
    jump(b) { cue(b, 'espace', 'jump'); const c = X(b + jb); items.push({ t: 'spike', a: c - 0.6, b: c + 0.6 }); },
    // un vide qu'on ne traverse qu'en 1D
    gap(b1, b2) { cue(b1, '1', 1); cue(b2, '2', 2); pits.push([X(b1 + 0.4), X(b2 - 0.3)]); },
    // sauter, puis passer en 1D au sommet : on reste suspendu au-dessus des pics, jusqu'au « 2 »
    float(b1, b2) {
      cue(b1, 'espace', 'jump'); cue(b1 + Math.round(jb * 4) / 4, '1', 1); cue(b2, '2', 2);
      items.push({ t: 'spike', a: X(b1) + 1.6, b: X(b2) + 0.3 });
    },
    dim(b, d) { cue(b, String(d), d); },
    z(b, to, at = b + zLead) { to = to * ZT; cue(b, to > 0 ? '↑' : '↓', ['z', to]); items.push({ t: 'wall', a: X(at), b: X(at) + 0.6, y0: 0, ...half('z', to) }); },
    w(b, to, at = b + wLead) { to = to * WT; cue(b, to > 0 ? 'E' : 'A', ['w', to]); items.push({ t: 'wall', a: X(at), b: X(at) + 0.6, y0: 0, ...half('w', to) }); },
    // un coin de l'hyper-espace : un mur sur z et un mur sur w, au même endroit
    quad(b, zt, wt, at = b + wLead) {
      zt *= ZT; wt *= WT;
      cue(b, (zt > 0 ? '↑' : '↓') + ' ' + (wt > 0 ? 'E' : 'A'), ['zw', zt, wt]);
      items.push({ t: 'wall', a: X(at), b: X(at) + 0.6, y0: 0, ...half('z', zt) }, { t: 'wall', a: X(at), b: X(at) + 0.6, y0: 0, ...half('w', wt) });
    },
    zb(b, to, at = b + zLead) { to = to * ZT; cue(b, to > 0 ? '↑' : '↓', ['z', to]); lane(b, 'z', to, at); },
    wb(b, to, at = b + wLead) { to = to * WT; cue(b, to > 0 ? 'E' : 'A', ['w', to]); lane(b, 'w', to, at); },
    // changer de dimension pour qu'un mur disparaisse (il n'existe que dans les dimensions `only`)
    alt(b, d, only, at = 1.25) { cue(b, String(d), d); items.push({ t: 'wall', a: X(b + at), b: X(b + at) + 0.6, y0: 0, y1: 3, only }); },
    seuil(b, d) { items.push({ t: 'seuil', x: X(b), d }); },
    lock(b1, b2) { items.push({ t: 'lock', a: X(b1), b: X(b2) }); },
    pit(b1, b2) { pits.push([X(b1), X(b2)]); },
    cp(b) { items.push({ t: 'cp', x: X(b) }); },
    goal(b1, b2) { items.push({ t: 'goal', a: X(b1), b: X(b2) }); },
  };
  o.build(A);
  // les sols, troués là où il faut
  pits.sort((p, q) => p[0] - q[0]);
  let x = -1;
  for (const [a, b] of pits) { items.push({ t: 'floor', a: x, b: a }); x = b; }
  items.push({ t: 'floor', a: x, b: X(o.beats) });
  bot.sort((p, q) => p[0] - q[0]);
  return { BPM: bpm, U, start, speed, X, items, sections: o.sections, song: o.song, len: X(o.beats), bot, cueSteps: new Set(cues.map(b => Math.round(b * 4))) };
}
function rhythmLevel(name, R, o) {
  return { name, start: R.start, len: R.len, dims: o.dims, startD: o.startD, auto: R.speed, bpm: R.BPM, rhythm: R, song: richSong,
    hints: o.hints.map(([b, t, k]) => [b >= 9999 ? 9999 : R.X(b), t, k]), items: R.items };
}
const MINOR = [0, 2, 3, 5, 7, 8, 10], DORIAN = [0, 2, 3, 5, 7, 9, 10], PHRYG = [0, 1, 3, 5, 7, 8, 10];

const RH_CONTRETEMPS = makeRhythm({
  bpm: 112, U: 4, beats: 130,
  build(A) {
    for (const b of [8, 10.5, 13, 15.5, 18, 20, 22.5, 25, 27.5]) A.jump(b);
    A.cp(29); A.float(31, 37); A.jump(39.5); A.gap(42, 46); A.float(48, 56); A.jump(58.5); A.jump(61);
    A.cp(63); A.dim(65, 3); A.z(67, 1); A.z(69.5, -1); A.z(72, 1); A.z(74.5, -1);
    A.z(77, 1); A.jump(79); A.z(81.5, -1); A.jump(83.5);
    A.cp(86); A.alt(88, 2, [3]); A.alt(90, 3, [2]); A.alt(92, 2, [3]); A.alt(94, 3, [2]); A.alt(96, 2, [3]); A.alt(98, 3, [2]);
    A.z(100, 1); A.jump(102.5); A.dim(104.5, 2); A.float(106, 112);
    A.cp(113); A.dim(114, 3); A.z(115.5, -1); A.z(118, 1); A.jump(120.5);
    A.goal(123, 126);
  },
  sections: [[0, 2, 'intro'], [2, 7, 'groove'], [7, 9, 'float'], [9, 12, 'half'], [12, 14, 'float'], [14, 16, 'build'], [16, 22, 'drop'], [22, 26, 'syn'], [26, 28, 'float', 3], [28, 31, 'drop', 3], [31, 99, 'end', 3]],
  song: {
    key: 55, scale: MINOR, prog: [0, 5, 2, 6], cb: 2, swing: 0.16, arp: [0, 2, 4, 2, 7, 4, 2, 4],
    motif: [null, null, 4, null, null, 2, null, 4, null, null, 7, null, 6, null, 4, null, null, null, 2, null, null, 0, null, 2, null, null, 4, null, null, 2, 1, null],
  },
});
const RH_SYNCOPE = makeRhythm({
  bpm: 136, U: 3.3, beats: 176,
  build(A) {
    for (const b of [8, 10, 12.5, 14.5, 17]) A.jump(b);
    A.gap(19, 23); A.jump(24.5); A.jump(26.5);
    A.cp(28.5); A.dim(30, 3); A.z(31, 1); A.z(33, -1); A.z(35, 1); A.jump(37); A.z(39, -1);
    A.alt(41, 2, [3, 4]); A.alt(43, 3, [2]); A.alt(45, 2, [3, 4]); A.alt(47, 3, [2]);
    A.cp(49); A.seuil(51, 4); A.lock(51, 75);
    A.w(52, 1); A.w(55, -1); A.quad(58, 1, 1); A.jump(61); A.quad(63, -1, -1); A.w(66, 1); A.z(68, 1); A.jump(71);
    A.seuil(75, 1); A.lock(75, 81); A.pit(76, 80); A.seuil(81, 2);
    for (const b of [83, 85, 87, 89]) A.gap(b, b + 1);
    A.cp(92); A.float(94, 100); A.jump(102); A.jump(104);
    A.dim(106, 3); A.z(107, -1); A.dim(109, 4); A.w(110, 1); A.dim(113, 2); A.jump(114.5); A.gap(116.5, 119);
    A.dim(120, 4); A.w(121, -1); A.quad(124, 1, 1);
    A.cp(128); A.seuil(130, 3); A.lock(130, 142); A.z(131, -1); A.z(133, 1); A.jump(135); A.z(137, -1); A.jump(139);
    A.seuil(142, 2); A.alt(144, 3, [2]); A.alt(146, 2, [3, 4]); A.alt(148, 3, [2]); A.alt(150, 2, [3, 4]);
    A.jump(152); A.gap(154, 158); A.jump(160); A.float(162, 167);
    A.goal(170, 173);
  },
  sections: [[0, 2, 'intro'], [2, 7, 'groove'], [7, 12, 'drive'], [12, 19, '4d'], [19, 23, 'syn'], [23, 25, 'float'], [25, 30, 'drop'], [30, 32, 'build'], [32, 40, 'drop', 2], [40, 42, 'float', 2], [42, 99, 'end', 2]],
  song: {
    key: 41.2, scale: DORIAN, prog: [0, 3, 5, 4], cb: 2, swing: 0.05, arp: [0, 4, 7, 4, 2, 4, 9, 4],
    motif: [0, null, null, 2, null, null, 4, null, null, 3, null, 2, null, null, 0, null, null, null, 4, null, null, 5, null, null, 7, null, 6, null, 4, null, 2, null],
  },
});
const RH_TRANSE = makeRhythm({
  bpm: 120, U: 3.75, beats: 274,
  build(A) {
    A.seuil(8, 2); for (const b of [10, 12, 14, 16]) A.jump(b);
    A.gap(18, 22); A.jump(24); A.gap(26, 28); A.jump(30);
    A.cp(32); A.dim(33, 3); A.z(34, 1); A.z(36, -1); A.z(38, 1); A.z(40, -1);
    A.zb(43, -1); A.zb(45, 1); A.zb(47, -1); A.zb(49, 1); A.jump(51.5);
    A.cp(54); A.seuil(56, 4); A.w(57, 1); A.w(60, -1); A.w(63, 1); A.quad(66, -1, 1); A.jump(69); A.w(71, -1);
    A.cp(74); A.dim(76, 2); A.float(78, 84); A.jump(86); A.jump(88); A.gap(90, 94); A.float(96, 104);
    A.cp(106); A.alt(108, 3, [2]); A.alt(110, 2, [3, 4]); A.alt(112, 3, [2]); A.alt(114, 2, [3, 4]); A.alt(116, 4, [2, 3]); A.alt(118, 2, [3, 4]);
    for (const b of [122, 126, 130, 134]) A.jump(b);
    A.cp(137); A.seuil(139, 1); A.pit(140, 142.5); A.seuil(143, 2); A.seuil(145, 3); A.seuil(147, 4); A.lock(147, 165);
    A.w(148, 1); A.quad(151, 1, -1); A.quad(154, -1, 1); A.jump(157); A.w(159, -1); A.z(162, 1);
    A.seuil(165, 2); A.jump(166.5); A.jump(168.5);
    A.cp(171); A.dim(173, 3); A.z(174, -1); A.jump(176); A.z(178, 1); A.jump(180); A.gap(182, 187);
    A.alt(189, 3, [2]); A.alt(191, 2, [3, 4]);
    A.cp(194); A.float(196, 202); A.jump(204); A.gap(206, 208); A.jump(210); A.gap(212, 214); A.jump(216);
    A.cp(219); A.dim(221, 4); A.w(222, 1); A.w(225, -1); A.quad(228, 1, 1); A.quad(231, -1, -1); A.jump(234); A.w(236, 1);
    A.gap(240, 248); A.jump(250); A.jump(252); A.float(254, 262);
    A.goal(266, 269);
  },
  sections: [[0, 2, 'intro'], [2, 4, 'build'], [4, 8, 'groove'], [8, 13, 'drive'], [13, 14, 'build'], [14, 19, '4d'], [19, 26, 'float'], [26, 30, 'drop'], [30, 34, 'half'],
    [34, 36, 'build', 2], [36, 42, '4d', 2], [42, 48, 'drop', 2], [48, 54, 'groove', 2], [54, 55, 'build', 2], [55, 63, 'drop', 5], [63, 66, 'float', 5], [66, 99, 'end', 5]],
  song: {
    key: 46.25, scale: MINOR, prog: [0, 5, 3, 4], cb: 2, swing: 0, arp: [0, 2, 4, 7, 4, 2, 4, 9, 7, 4, 2, 4, 0, 2, 4, 2],
    motif: [7, null, null, 6, null, null, 4, null, 4, null, 2, null, 4, null, null, null, 7, null, null, 9, null, null, 8, null, 7, null, 6, null, 4, null, 2, null],
  },
});
const RH_POLY = makeRhythm({
  bpm: 150, U: 3, beats: 208, zt: 1.25, wt: 1.25,
  build(A) {
    for (const b of [8, 11, 14, 17]) A.jump(b);
    A.gap(19.5, 21); A.jump(22.5); A.gap(24.5, 26); A.jump(27.5);
    A.cp(29.5); A.dim(31, 3); A.z(32, 1); A.z(34, -1); A.z(36, 1); A.z(38, -1);
    A.zb(40, 1); A.zb(42, -1); A.zb(44, 1);
    A.cp(46.2); A.alt(47, 2, [3], 0.9); A.alt(48.5, 3, [2], 0.9); A.alt(50, 2, [3], 0.9); A.alt(51.5, 3, [2], 0.9); A.dim(53, 2); A.jump(54);
    A.seuil(56.5, 4); A.lock(56.5, 81);
    A.wb(57.5, 1, 59); A.wb(59.5, -1, 61); A.wb(61.5, 1, 63); A.quad(63.5, -1, 1); A.jump(66); A.quad(67.5, 1, -1); A.w(69.5, 1); A.z(71, -1); A.jump(73.5); A.quad(75.5, 1, 1); A.w(78, -1);
    A.seuil(81, 1); A.lock(81, 87); A.pit(82, 86); A.seuil(87, 2);
    A.cp(88); for (const b of [90, 91.5, 93, 94.5, 96]) A.gap(b, b + 1);
    A.jump(98.5); A.float(101, 107);
    A.cp(108); A.dim(110, 3); A.z(111, -1); A.jump(113); A.z(114.5, 1); A.jump(116.5);
    A.alt(118, 2, [3, 4], 0.9); A.alt(119.5, 3, [2], 0.9); A.alt(121, 4, [2, 3], 0.9); A.alt(122.5, 2, [3, 4], 0.9); A.gap(124, 127);
    A.cp(128.5); A.float(130, 134); A.jump(136); A.float(138, 144);
    A.seuil(146, 3); A.lock(146, 160); A.zb(147, 1); A.zb(149, -1); A.jump(151); A.zb(152.5, 1); A.zb(154.5, -1); A.jump(156.5); A.z(158, 1);
    A.seuil(160, 4); A.lock(160, 172); A.quad(161, -1, -1); A.w(163.5, 1); A.quad(165.5, 1, -1); A.jump(168); A.quad(169.5, -1, 1);
    A.seuil(172, 2); A.cp(173.5); A.jump(175); A.gap(177, 178); A.jump(179.5); A.gap(181.5, 182.5);
    A.alt(184, 3, [2], 0.9); A.alt(185.5, 2, [3], 0.9); A.float(188, 196);
    A.goal(200, 203);
  },
  sections: [[0, 2, 'intro'], [2, 7, 'poly'], [7, 11, 'drive'], [11, 14, 'syn'], [14, 20, '4d'], [20, 22, 'build'], [22, 27, 'drop'], [27, 29, 'half'], [29, 32, 'float'],
    [32, 36, 'poly', 1], [36, 40, '4d', 1], [40, 44, 'drop', 3], [44, 47, 'float', 3], [47, 99, 'end', 3]],
  song: {
    key: 49, scale: PHRYG, prog: [0, 1, 5, 4], cb: 2, swing: 0, arp: [0, 4, 7], poly: true,
    motif: [0, null, null, 1, null, null, 4, null, null, 3, null, null, 1, null, 0, null, 0, null, null, 1, null, null, 4, null, null, 7, null, null, 8, null, 7, 4],
  },
});

// les sections : quelles couches jouent
const SECT = {
  intro: 'k4 h8 pad', groove: 'k4 h8 oh cl bs arp pad', build: 'k4 h16 arp pad riser fill', drop: 'k4 h16 oh cl bs arp lead pad',
  half: 'kh cl2 bsl pad lead h8', syn: 'ks h16 cl bss lead arp', float: 'pad arpS h8s lead2', '4d': 'k4 h16 oh cl bs arp lead',
  drive: 'k4 h16 cl bsr arp', poly: 'kp hp cl bsr arp lead',
};
const sectSets = {};
// partition « riche » : accords qui tournent, basse, arpèges, mélodie, montées et roulements avant les refrains
function richSong(i, at) {
  const M = Music, R = G.L.rhythm, S = R.song, bar = i >> 4, st = i & 15;
  if (R.cueSteps.has(i)) M.blip(at, 1760, 0.05, 0.08, 'triangle'); // le « ping » : c'est le moment d'agir
  const sec = R.sections.find(x => bar >= x[0] && bar < x[1]) || R.sections[R.sections.length - 1];
  const kind = sec[2], tr = sec[3] || 0, last = bar === sec[1] - 1;
  const L = sectSets[kind] || (sectSets[kind] = new Set((SECT[kind] || '').split(' ')));
  if (st & 1) at += (S.swing || 0) * M.S;
  const root = S.prog[Math.floor(bar / S.cb) % S.prog.length];
  const sc = S.scale, note = (deg, oct = 0) => { const n = deg + root, o = Math.floor(n / 7); return S.key * Math.pow(2, (sc[((n % 7) + 7) % 7] + 12 * (o + oct) + tr) / 12); };
  if (kind === 'end') {
    if (bar === sec[0] && st === 0) { M.kick(at); M.hat(at, true); for (const d of [0, 2, 4]) M.pad(at, note(d, 2), 3.5); M.lead(at, note(7, 2), 2.5); M.sub(at, note(0), 2); }
    return;
  }
  // percussions
  if (L.has('k4') && st % 4 === 0) M.kick(at);
  if (L.has('kh') && (st === 0 || st === 10)) M.kick(at);
  if (L.has('ks') && (st === 0 || st === 3 || st === 6 || st === 10 || st === 13)) M.kick(at);
  if (L.has('kp') && (st % 4 === 0 || st === 6 || st === 14)) M.kick(at, st % 4 ? 0.7 : 1);
  if (L.has('h8') && st % 2 === 0) M.hat(at, false, st % 4 ? 0.11 : 0.05);
  if (L.has('h8s') && st % 4 === 2) M.hat(at, false, 0.05);
  if (L.has('h16')) M.hat(at, false, st % 4 === 2 ? 0.12 : st % 2 ? 0.04 : 0.07);
  if (L.has('hp') && (i % 3 === 0)) M.hat(at, false, 0.1); // des groupes de 3 sur une mesure de 4
  if (L.has('oh') && st % 4 === 2) M.hat(at, true);
  if (L.has('cl') && (st === 4 || st === 12)) M.clap(at);
  if (L.has('cl2') && st === 8) M.clap(at);
  // basse
  if (L.has('bs') && (st % 4 === 2 || st === 3 || st === 11)) M.bass(at, note(0, st === 11 ? 1 : 0));
  if (L.has('bsr') && st % 4 !== 0) M.bass(at, note(st % 4 === 3 ? 4 : 0, st === 7 || st === 15 ? 1 : 0), 0.12);
  if (L.has('bss') && (st === 3 || st === 6 || st === 10 || st === 14)) M.bass(at, note(st === 10 ? 4 : 0));
  if (L.has('bsl') && (st === 0 || st === 10)) M.sub(at, note(0), st ? 0.5 : 0.9);
  // harmonie
  if (L.has('pad') && st === 0 && bar % S.cb === 0) for (const d of [0, 2, 4]) M.pad(at, note(d, 2), S.cb * 16 * M.S * 0.95);
  const prog = (bar - sec[0] + st / 16) / Math.max(1, sec[1] - sec[0]); // avance dans la section : le filtre s'ouvre
  if (L.has('arp')) {
    const a = S.arp, k = S.poly ? i % a.length : (st % a.length);
    if (!S.poly || st % 1 === 0) M.pluck(at, note(a[k], 2), 0.045, 500 + 3500 * prog);
  }
  if (L.has('arpS') && st % 3 === 0) M.blip(at, note(S.arp[(i / 3 | 0) % S.arp.length], 3), 0.025, 0.3, 'triangle');
  const m = S.motif[(bar % 2) * 16 + st];
  if (m != null && (L.has('lead') || (L.has('lead2') && bar % 4 >= 2))) M.lead(at, note(m, 2), L.has('lead2') ? 0.5 : 0.22, L.has('lead2') ? 0.04 : 0.06);
  // transitions
  if (last && L.has('riser') && st === 0) M.riser(at, 16 * M.S);
  if (last && L.has('fill') && st >= 8) M.snare(at, 0.08 + (st - 8) * 0.025);
  if (last && !L.has('fill') && kind !== 'float' && st === 14) M.snare(at, 0.12);
}

// ---------- niveaux-espaces : une grille vue de dessus (x → colonnes, z ↓ lignes) ----------
// Pas de couloir : on circule sur x, z (et w, et en hauteur), on cherche les clés, on choisit son chemin.
function mergeRuns(items) {
  const keep = [], groups = new Map();
  for (const it of items) {
    if ((it.t !== 'floor' && it.t !== 'wall') || it.move) { keep.push(it); continue; }
    const k = JSON.stringify({ ...it, a: 0, b: 0 });
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(it);
  }
  const out = [];
  for (const g of groups.values()) {
    g.sort((p, q) => p.a - q.a);
    let cur = g[0];
    for (let n = 1; n < g.length; n++) { if (Math.abs(g[n].a - cur.b) < 1e-9) cur.b = g[n].b; else { out.push(cur); cur = g[n]; } }
    out.push(cur);
  }
  items.length = 0; items.push(...out, ...keep);
}
function gridWorld(o) {
  const C = o.C || 2.5, R = o.rows, nr = R.length, nc = R[0].length, zTop = nr * C / 2;
  const items = [], cells = {};
  const HS = '0123456789AB';
  for (let j = 0; j < nr; j++) for (let i = 0; i < nc; i++) {
    const ch = R[j][i];
    const c = { i, j, C, a: i * C, b: (i + 1) * C, x: (i + 0.5) * C, z0: zTop - (j + 1) * C, z1: zTop - j * C, z: zTop - (j + 0.5) * C, h: o.heights ? Math.max(0, HS.indexOf(o.heights[j][i])) : 0 };
    (cells[ch] = cells[ch] || []).push(c);
    const f = o.legend[ch];
    if (f) items.push(...[].concat(f(c) || []));
  }
  mergeRuns(items);
  const at = (i, j) => ({ x: (i + 0.5) * C, z: zTop - (j + 0.5) * C });
  return { items, cells, C, zb: zTop, len: nc * C, at, near: (i, j, r = 1) => Math.abs(G.x - at(i, j).x) < C * r && Math.abs(G.z - at(i, j).z) < C * r };
}
const gF = (c, extra) => ({ t: 'floor', a: c.a, b: c.b, z0: c.z0, z1: c.z1, top: c.h, ...extra });
const gW = (c, extra) => ({ t: 'wall', a: c.a, b: c.b, z0: c.z0, z1: c.z1, y0: -0.8, y1: 2, ...extra });
const gGoal = (c, extra) => ({ t: 'goal', a: c.a + 0.4, b: c.b - 0.4, z0: c.z0 + 0.4, z1: c.z1 - 0.4, y0: c.h, y1: c.h + 1.2, ...extra });
const gKey = (c, w = 0) => ({ t: 'key', x: c.x, y: c.h, z: c.z, w });
const gCp = c => ({ t: 'cp', x: c.x, y: c.h, z: c.z });
const BAND = [-3, -1.5, 0, 1.5, 3], bandW = b => ({ w0: BAND[b] - 1.1, w1: BAND[b] + 1.1 });
const LAYER = { a: [-4, -1.4], b: [-1.4, 1.4], c: [1.4, 4], x: [-4, 1.4], y: [-1.4, 4] };

// 27 · dédale (3D) : deux clés, une porte ; un mur qui n'existe qu'en 3D, un vide trop long pour sauter
const W_DEDALE = gridWorld({
  rows: [
    '###############',
    '#k..#.o..__DG.#',
    '#.#.#.##.######',
    '#.#...#..#....#',
    '#######.##.##.#',
    '#S..|.....#k..#',
    '#.#####.#####.#',
    '#......o......#',
    '###############',
  ],
  legend: {
    '#': c => gW(c), '.': c => gF(c), 'S': c => gF(c), 'o': c => [gF(c), gCp(c)], 'k': c => [gF(c), gKey(c)],
    '|': c => [gF(c), { t: 'wall', a: c.x - 0.3, b: c.x + 0.3, z0: c.z0, z1: c.z1, y0: 0, y1: 2.4, only: [3] }],
    'D': c => [gF(c), { t: 'door', a: c.a, b: c.b, z0: c.z0, z1: c.z1, y0: 0, y1: 2.4, keys: 2 }],
    'G': c => [gF(c), gGoal(c)],
  },
});
// 28 · belvédère (3D) : une spirale qui monte ; un pont mobile, une passerelle 2D, un vide à franchir en 1D
const W_BELV = gridWorld({
  rows: [
    'F__FFF===FF',
    'F         F',
    'F    FFFF F',
    'F    F  F F',
    'F    G  F m',
    'F       F m',
    'FFFFoFFFF F',
    '          F',
    'SFFoF FFFFF',
  ],
  heights: [
    '5  55444444',
    '6         4',
    '6    AAAA 4',
    '6    B  A 3',
    '7    B  A  ',
    '7       9  ',
    '777788899 3',
    '          3',
    '00011 12222',
  ],
  legend: {
    'F': c => gF(c), 'S': c => gF(c), 'o': c => [gF(c), gCp(c)], '=': c => gF(c, { only: [2] }), 'G': c => [gF(c), gGoal(c)],
  },
});
{
  const C = W_BELV.C, zb = W_BELV.zb, m = W_BELV.cells.m[0];
  W_BELV.items.push({ t: 'floor', a: m.a, b: m.b, z0: zb - 5.5 * C, z1: zb - 4.5 * C, top: 3, move: { ax: 'z', amp: C / 2, period: 4, phase: 0.75 } });
  // points de reprise sur la spirale
  for (const [i, j] of [[10, 2], [0, 0], [0, 3]]) { const c = W_BELV.at(i, j), h = W_BELV.cells.F.find(f => f.i === i && f.j === j).h; W_BELV.items.push({ t: 'cp', x: c.x, y: h, z: c.z }); }
}
// 29 · hyperdédale (4D) : chaque mur n'existe que dans une tranche de w (a, b, c) — on passe en changeant de tranche
const W_HYPER = gridWorld({
  rows: [
    '#############',
    '#S..a.#k..b.#',
    '#.##y.#.#.#.#',
    '#..b..a.#c..#',
    '###.#z#.##x.#',
    '#k.c.....a..#',
    '#.#x###y##y##',
    '#..a..o.c.DG#',
    '#############',
  ],
  legend: {
    '#': c => gW(c), '.': c => gF(c), 'S': c => gF(c), 'o': c => [gF(c), gCp(c)], 'k': c => [gF(c), { ...gKey(c, 0), aw: true }], // une clé qui traverse tout w
    'a': c => [gF(c), gW(c, { w0: -4, w1: -1.4 })], 'b': c => [gF(c), gW(c, { w0: -1.4, w1: 1.4 })], 'c': c => [gF(c), gW(c, { w0: 1.4, w1: 4 })],
    'x': c => [gF(c), gW(c, { w0: -4, w1: 1.4 })], 'y': c => [gF(c), gW(c, { w0: -1.4, w1: 4 })],
    'z': c => [gF(c), gW(c, { w0: -4, w1: -1.4 }), gW(c, { w0: 1.4, w1: 4 })],
    'D': c => [gF(c), { t: 'door', a: c.a, b: c.b, z0: c.z0, z1: c.z1, y0: 0, y1: 2.4, keys: 2 }],
    'G': c => [gF(c), gGoal(c, { w0: 1.6, w1: 4 })],
  },
});
// 30 · tesseract (4D) : une place, quatre bras, quatre clés ; chaque dalle n'existe que dans une bande de w
const W_TESS = gridWorld({
  rows: [
    '      0      ',
    '      0      ',
    '      1      ',
    '      2      ',
    '      3      ',
    '     PPP     ',
    '0  01PKP234 4',
    '     SPP     ',
    '      2      ',
    '      ~      ',
    '      ~      ',
    '      4      ',
    '      4      ',
  ],
  heights: [
    '      4      ',
    '      4      ',
    '      3      ',
    '      2      ',
    '      1      ',
    '     000     ',
    '0  0000000101',
    '     000     ',
    '      0      ',
    '      0      ',
    '      0      ',
    '      0      ',
    '      0      ',
  ],
  legend: {
    '0': c => gF(c, bandW(0)), '1': c => gF(c, bandW(1)), '2': c => gF(c, bandW(2)), '3': c => gF(c, bandW(3)), '4': c => gF(c, bandW(4)),
    'P': c => gF(c), 'S': c => gF(c),
    'K': c => {
      const t = 0.3, d = { t: 'door', y0: 0, y1: 2.4, keys: 4 };
      return [gF(c), gGoal(c, { a: c.a + 0.7, b: c.b - 0.7, z0: c.z0 + 0.7, z1: c.z1 - 0.7 }),
        { ...d, a: c.a, b: c.a + t, z0: c.z0, z1: c.z1 }, { ...d, a: c.b - t, b: c.b, z0: c.z0, z1: c.z1 },
        { ...d, a: c.a + t, b: c.b - t, z0: c.z0, z1: c.z0 + t }, { ...d, a: c.a + t, b: c.b - t, z0: c.z1 - t, z1: c.z1 }];
    },
  },
});
{
  const T = W_TESS, C = T.C, zb = T.zb, b = T.at(6, 9);
  T.items.push({ t: 'floor', a: b.x - C / 2, b: b.x + C / 2, z0: zb - 11 * C, z1: zb - 9 * C, top: 0, ...bandW(2), move: { ax: 'w', amp: 1.9, period: 5, phase: 0 } });
  const key = (i, j, band) => { const c = T.at(i, j); const h = T.cells[String(band)].find(f => f.i === i && f.j === j).h; T.items.push({ t: 'key', x: c.x, y: h, z: c.z, w: BAND[band] }); };
  key(12, 6, 4); key(0, 6, 0); key(6, 0, 0); key(6, 12, 4);
  for (const [i, j] of [[5, 5], [7, 7]]) { const c = T.at(i, j); T.items.push({ t: 'cp', x: c.x, y: 0, z: c.z }); }
}
function gridLevel(name, Wd, o) {
  const s = Wd.at(...o.startCell);
  return { name, start: s.x, sz: s.z, sw: o.sw || 0, sy: o.sy || 0, len: Wd.len, zb: Wd.zb, dims: o.dims, startD: o.startD, keepD: true,
    minD: o.minD, pitch: o.pitch, dist: o.dist, camYk: o.camYk, keysN: o.keysN, hintFn: o.hint, items: Wd.items };
}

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
  // ----- les hauteurs (2D) -----
  {
    name: 'apparences', start: 1.5, len: 50, dims: 2, startD: 2, keepD: true,
    hints: [
      [5, 'L’étiquette dit où un objet existe. Ce mur n’existe qu’en 2D.', ['1']],
      [16.5, 'Celui-là n’existe qu’en 1D. Repasse en 2D sur la terre ferme.', ['2']],
      [23, 'Saute, et passe en 1D au sommet : tu resteras à cette hauteur.', ['espace', '1']],
      [37.5, 'Alterne : 2D pour le mur 1D, 1D pour les murs 2D.', ['2', '1']],
      [40, 'Atterris en 2D.', ['2']],
      [99, 'Des pointes, seulement en 2D.', []],
    ],
    items: [
      { t: 'floor', a: -1, b: 11 },
      { t: 'wall', a: 6, b: 6.6, y0: 0, y1: 3.5, only: [2] },
      { t: 'floor', a: 17, b: 23 },
      { t: 'wall', a: 19, b: 19.6, only: [1] },
      { t: 'cp', x: 20.6 },
      { t: 'wall', a: 26, b: 26.4, only: [2] },
      { t: 'wall', a: 30, b: 30.4, only: [1] },
      { t: 'wall', a: 34, b: 34.4, only: [2] },
      { t: 'floor', a: 38, b: 51 },
      { t: 'spike', a: 40.5, b: 42, only: [2] },
      { t: 'goal', a: 45, b: 46.5 },
    ],
  },
  {
    name: 'seuils', start: 1.5, len: 70, dims: 2, startD: 2, keepD: true,
    hints: [
      [4.8, 'Un seuil impose sa dimension. Dans un verrou, on ne peut plus en changer.', ['→']],
      [15, 'Attends que les dents dorment.', []],
      [17.7, 'Le prochain verrou cache un vide : entre-y dans la bonne dimension.', ['1']],
      [34, 'En sortant, change de dimension.', ['2']],
      [40.8, 'Le seuil te figera à ta hauteur : saute avant, et passe au-dessus.', ['espace']],
      [53.8, 'Encore un seuil.', ['→']],
      [99, 'Saute le muret.', ['espace']],
    ],
    items: [
      { t: 'floor', a: -1, b: 20 },
      { t: 'seuil', x: 5, d: 1 }, { t: 'lock', a: 5, b: 15 },
      { t: 'blink', a: 9, b: 10.5, period: 2, on: 0.45, phase: 0 },
      { t: 'seuil', x: 15, d: 2 },
      { t: 'cp', x: 16.5 },
      { t: 'lock', a: 18, b: 34 },
      { t: 'floor', a: 32, b: 40 },
      { t: 'cp', x: 37.5 },
      { t: 'seuil', x: 41, d: 1 }, { t: 'lock', a: 41, b: 49 },
      { t: 'spike', a: 43, b: 47, y0: -BIG, y1: 1 },
      { t: 'seuil', x: 49, d: 2 },
      { t: 'floor', a: 50, b: 71 },
      { t: 'cp', x: 51.5 },
      { t: 'seuil', x: 54, d: 1 }, { t: 'lock', a: 54, b: 60 },
      { t: 'door', a: 57, b: 57.8, period: 2.4, open: 0.45, phase: 0 },
      { t: 'seuil', x: 60, d: 2 },
      { t: 'wall', a: 63, b: 63.6, y0: 0, y1: 1.2 },
      { t: 'goal', a: 66, b: 67.5 },
    ],
  },
  {
    name: 'parcimonie', start: 1.5, len: 70, dims: 2, startD: 2, keepD: true, budget: 1,
    hints: [
      [5.5, 'Chaque changement de dimension coûte un carré. Les losanges en rendent un.', ['1']],
      [14, 'Un muret : il faut la 2D.', ['2']],
      [19, 'Ce trou-là se saute : garde tes changements.', ['espace']],
      [27, 'Le losange est en l’air.', ['espace']],
      [41, 'Toujours compter.', []],
      [52.5, 'Un seuil ne coûte rien.', []],
      [99, 'Le dernier muret. Il te reste de quoi ?', ['2']],
    ],
    items: [
      { t: 'floor', a: -1, b: 6 },
      { t: 'jeton', x: 9.5, y: 0 },
      { t: 'floor', a: 13, b: 19 },
      { t: 'wall', a: 16, b: 16.6, y0: 0, y1: 1.2 },
      { t: 'floor', a: 22.3, b: 30 },
      { t: 'jeton', x: 25, y: 1.5 },
      { t: 'cp', x: 27.5 },
      { t: 'jeton', x: 34, y: 0 },
      { t: 'floor', a: 38, b: 44 },
      { t: 'wall', a: 41, b: 41.6, y0: 0, y1: 1.2 },
      { t: 'floor', a: 47.3, b: 53 },
      { t: 'jeton', x: 50, y: 1.5 },
      { t: 'seuil', x: 52.5, d: 1 },
      { t: 'floor', a: 60, b: 71 },
      { t: 'cp', x: 61 },
      { t: 'wall', a: 63, b: 63.6, y0: 0, y1: 1.2 },
      { t: 'goal', a: 66, b: 67.5 },
    ],
  },
  // ----- le large (3D) -----
  {
    name: 'marées', start: 1.5, len: 56, dims: 3, startD: 3, keepD: true,
    hints: [
      [26.5, 'Les plateformes vont et viennent en profondeur. En 3D, elles te portent.', ['↑', '↓']],
      [39.5, 'Des lames balaient la profondeur. Esquive-les, ou en 2D, passe quand elles ne sont pas là.', ['↑', '↓']],
      [46, 'Un ascenseur. Laisse-le te monter, puis saute.', ['espace']],
      [99, 'La zone est de côté.', ['↑']],
    ],
    items: [
      { t: 'floor', a: -1, b: 6 },
      { t: 'floor', a: 6, b: 10, z0: -1, z1: 1, move: { ax: 'z', amp: 2.5, period: 4, phase: 0 } },
      { t: 'floor', a: 10, b: 14.5, z0: -1, z1: 1, move: { ax: 'z', amp: 2.5, period: 4, phase: 0.5 } },
      { t: 'wall', a: 12, b: 12.4, only: [1] },
      { t: 'floor', a: 14.5, b: 19.5, z0: 2.5, z1: 4 },
      { t: 'floor', a: 19.5, b: 26, z0: -1, z1: 1, move: { ax: 'z', amp: 3, period: 5, phase: 0.25 } },
      { t: 'wall', a: 23, b: 23.4, only: [1] },
      { t: 'floor', a: 26, b: 43 },
      { t: 'cp', x: 27 },
      { t: 'spike', a: 30, b: 30.8, y1: 2.4, z0: -1.25, z1: 1.25, move: { ax: 'z', amp: 2.75, period: 3, phase: 0 } },
      { t: 'spike', a: 33.5, b: 34.3, y1: 2.4, z0: -1.25, z1: 1.25, move: { ax: 'z', amp: 2.75, period: 3, phase: 0.5 } },
      { t: 'spike', a: 37, b: 37.8, y1: 2.4, z0: -1.25, z1: 1.25, move: { ax: 'z', amp: 2.75, period: 2.4, phase: 0.25 } },
      { t: 'cp', x: 39.5 },
      { t: 'floor', a: 43, b: 46, top: 1.5, move: { ax: 'y', amp: 1.5, period: 4, phase: 0.75 } },
      { t: 'floor', a: 46, b: 57, top: 3.5 },
      { t: 'goal', a: 51, b: 52.5, y0: 3.5, y1: 4.7, z0: 1.5, z1: 3.5 },
    ],
  },
  {
    name: 'trompe-l’œil', start: 1.5, len: 51, dims: 3, startD: 3, keepD: true,
    hints: [
      [17, 'Le pont n’existe qu’en 2D, et un mur le coupe. Contourne-le en 3D, puis traverse en 2D.', ['↑', '2']],
      [33, 'Cette passerelle n’existe qu’en 3D, et le vent pousse.', ['3', '↓']],
      [42, 'Ce mur n’existe qu’en 3D. Puis saute.', ['2', 'espace']],
      [45, 'Celui-ci, qu’en 2D.', ['3']],
      [99, 'La zone est de côté.', ['↑']],
    ],
    items: [
      { t: 'floor', a: -1, b: 7 },
      { t: 'floor', a: 7, b: 17, only: [2] },
      { t: 'wall', a: 9, b: 9.4, only: [1] },
      { t: 'wall', a: 11.5, b: 12.1, y0: 0, y1: 3.5, z0: -4, z1: 1.5 },
      { t: 'floor', a: 17, b: 21 },
      { t: 'cp', x: 18 },
      { t: 'floor', a: 21, b: 33, z0: -4, z1: -2, only: [3] },
      { t: 'wind', a: 22, b: 32, fz: 2.5 },
      { t: 'wall', a: 27, b: 27.4, only: [1] },
      { t: 'floor', a: 33, b: 52 },
      { t: 'cp', x: 34 },
      { t: 'wall', a: 37, b: 37.6, y0: 0, y1: 3.5, only: [3] },
      { t: 'spike', a: 40, b: 41.5 },
      { t: 'wall', a: 44, b: 44.6, y0: 0, y1: 3.5, only: [2] },
      { t: 'goal', a: 47, b: 48.5, z0: 1.5, z1: 3.5 },
    ],
  },
  // ----- l'annexe du large (4D) -----
  {
    name: 'respiration', start: 1.5, len: 47, dims: 4, startD: 4, keepD: true,
    hints: [
      [24.5, 'Ces plateformes respirent le long de w. En 4D, elles te portent ; en 3D, elles clignotent.', ['E', 'A']],
      [39, 'Des murs balaient w. Glisse hors de leur chemin.', ['E', 'A']],
      [99, 'La zone est loin sur w.', ['E']],
    ],
    items: [
      { t: 'floor', a: -1, b: 6 },
      { t: 'floor', a: 6, b: 12, w0: -0.8, w1: 0.8, move: { ax: 'w', amp: 2.6, period: 4, phase: 0 } },
      { t: 'wall', a: 11, b: 11.4, only: [1] },
      { t: 'floor', a: 12, b: 18, w0: -0.8, w1: 0.8, move: { ax: 'w', amp: 2.6, period: 4, phase: 0.5 } },
      { t: 'floor', a: 18, b: 24, w0: 2.4, w1: 4 },
      { t: 'wall', a: 20, b: 20.4, only: [1] },
      { t: 'floor', a: 24, b: 48 },
      { t: 'cp', x: 25 },
      { t: 'wall', a: 29, b: 29.6, y0: 0, w0: -1.4, w1: 1.4, move: { ax: 'w', amp: 2.6, period: 3, phase: 0 } },
      { t: 'wall', a: 33, b: 33.6, y0: 0, w0: -1.4, w1: 1.4, move: { ax: 'w', amp: 2.6, period: 3, phase: 0.5 } },
      { t: 'wall', a: 37, b: 37.6, y0: 0, w0: -1.4, w1: 1.4, move: { ax: 'w', amp: 2.6, period: 2.2, phase: 0.25 } },
      { t: 'cp', x: 39 },
      { t: 'goal', a: 43, b: 44.5, w0: 2.5, w1: 4 },
    ],
  },
  {
    name: 'synthèse', start: 1.5, len: 62, dims: 4, startD: 2, keepD: true, budget: 1,
    hints: [
      [9.6, 'Tout à la fois, et un seul changement. Ce mur n’existe qu’en 2D.', ['3']],
      [20.5, 'En 3D, les plateformes te portent.', ['↑', '↓']],
      [24, 'Un losange, sur le côté.', ['↓']],
      [34, 'Seuil vers la 4D : les murs balaient w.', ['E', 'A']],
      [44, 'Seuil vers la 1D : attends les dents.', []],
      [56.5, 'Saute. Ce mur existe en 3D et en 4D : passe-le en 2D.', ['espace']],
      [99, 'La zone : de côté, et loin sur w.', ['4', '↑', 'A']],
    ],
    items: [
      { t: 'floor', a: -1, b: 10 },
      { t: 'wall', a: 6, b: 6.6, y0: 0, y1: 3.5, only: [2] },
      { t: 'floor', a: 10, b: 15, z0: -1, z1: 1, move: { ax: 'z', amp: 2.5, period: 4, phase: 0 } },
      { t: 'floor', a: 15, b: 20, z0: -1, z1: 1, move: { ax: 'z', amp: 2.5, period: 4, phase: 0.5 } },
      { t: 'wall', a: 15, b: 15.4, only: [1] },
      { t: 'floor', a: 20, b: 41 },
      { t: 'cp', x: 21 },
      { t: 'jeton', x: 22.5, y: 0, z: -3 },
      { t: 'seuil', x: 24, d: 4 }, { t: 'lock', a: 24, b: 34 },
      { t: 'wall', a: 27, b: 27.6, y0: 0, w0: -1.4, w1: 1.4, move: { ax: 'w', amp: 2.6, period: 3, phase: 0 } },
      { t: 'wall', a: 31, b: 31.6, y0: 0, w0: -1.4, w1: 1.4, move: { ax: 'w', amp: 2.6, period: 3, phase: 0.5 } },
      { t: 'seuil', x: 34, d: 1 }, { t: 'lock', a: 34, b: 44 },
      { t: 'blink', a: 39, b: 40, period: 2, on: 0.45, phase: 0 },
      { t: 'seuil', x: 44, d: 2 },
      { t: 'floor', a: 43, b: 63 },
      { t: 'cp', x: 45.5 },
      { t: 'wall', a: 48, b: 48.6, y0: 0, y1: 1.2 },
      { t: 'wall', a: 51.5, b: 52.1, y0: 0, y1: 3.5, only: [3, 4] },
      { t: 'spike', a: 54.5, b: 55.5 },
      { t: 'goal', a: 58, b: 59.5, z0: 2, z1: 3.8, w0: -4, w1: -2.5 },
    ],
  },
];
LEVELS.push(
  rhythmLevel('contretemps', RH_CONTRETEMPS, { dims: 3, startD: 2, hints: [
    [7, 'Des sauts à contretemps : écoute le « ping ».', ['espace']],
    [30, 'Saute, puis 1 au sommet : en 1D, tu restes en l’air.', ['espace', '1']],
    [40, '2 pour retomber, après les pics.', ['2']],
    [64, 'Le vide, puis suspendu encore, plus longtemps.', ['1', '2']],
    [86, 'En 3D, esquive et saute.', ['3', '↑', '↓', 'espace']],
    [100, 'Un mur n’existe qu’en 2D, l’autre qu’en 3D : alterne.', ['2', '3']],
    [9999, 'Dernier passage.', ['3', '↑', '↓']],
  ] }),
  rhythmLevel('syncope', RH_SYNCOPE, { dims: 4, startD: 2, hints: [
    [28, 'Plus vite. Saute et traverse le vide.', ['espace', '1', '2']],
    [50, 'En 3D, esquive, puis alterne 2 et 3.', ['3', '↑', '↓', '2']],
    [76, 'Un seuil t’impose la 4D, verrouillée : glisse sur w, sur z, dans les coins.', ['E', 'A', '↑', '↓']],
    [92, 'Des vides sur chaque temps : 1, 2, 1, 2…', ['1', '2']],
    [128, 'Toutes les dimensions, à la suite.', ['1', '2', '3', '4']],
    [9999, 'Le final : verrou en 3D, puis tout ce que tu sais.', ['↑', '↓', 'espace', '2', '3']],
  ] }),
  rhythmLevel('transe', RH_TRANSE, { dims: 4, startD: 1, hints: [
    [9, 'Un long voyage. Laisse-toi porter.', []],
    [32, 'Saute, et passe le vide en 1D.', ['espace', '1', '2']],
    [42, 'En 3D, esquive en profondeur.', ['3', '↑', '↓']],
    [54, 'Les couloirs clignotent sur le temps : prends celui qui s’éteint.', ['↑', '↓']],
    [74, 'En 4D, glisse sur w.', ['E', 'A']],
    [106, 'Saute, et suspends-toi en 1D.', ['espace', '1', '2']],
    [120, 'Des murs propres à une dimension : change pour les effacer.', ['2', '3', '4']],
    [137, 'Respire.', ['espace']],
    [171, 'L’escalier des dimensions, puis la 4D verrouillée.', ['E', 'A', '↑', '↓']],
    [219, 'Tout, encore une fois.', []],
    [9999, 'La dernière montée.', ['E', 'A', '1', '2']],
  ] }),
  rhythmLevel('polyrythmie', RH_POLY, { dims: 4, startD: 2, hints: [
    [29, 'Trois contre quatre : les actions tombent tous les temps et demi.', ['espace', '1', '2']],
    [44, 'En 3D, esquive serrée, puis les couloirs qui clignotent.', ['3', '↑', '↓']],
    [56, '2, 3, 2, 3 : vite.', ['2', '3']],
    [87, '4D verrouillée : couloirs sur w et coins de l’hyper-espace.', ['E', 'A', '↑', '↓']],
    [108, 'Cinq vides de suite.', ['1', '2']],
    [128, 'Esquive, saute, puis 2, 3, 4, 2.', ['↑', '↓', 'espace', '2', '3', '4']],
    [146, 'Suspendu deux fois.', ['espace', '1', '2']],
    [173, 'Verrou 3D, puis verrou 4D.', ['↑', '↓', 'E', 'A', 'espace']],
    [9999, 'Le final.', ['espace', '1', '2', '3']],
  ] }),
);
LEVELS.push(
  gridLevel('dédale', W_DEDALE, { dims: 3, startD: 3, startCell: [1, 5], pitch: 1.0, dist: 26, keysN: 2, hint: () => {
    const Wd = W_DEDALE;
    if (G.keys.size >= 2) return [0, 'La porte est ouverte.', []];
    if (Wd.near(4, 5, 1.3) && G.d >= 2) return [0, 'Ce mur n’existe qu’en 3D. En 2D, on n’avance que sur x.', ['2', '←', '→', '3']];
    if (G.z > Wd.at(0, 2).z && G.x > Wd.at(7, 1).x) return [0, 'Trop long pour sauter : en 1D, rien ne tombe.', ['1', '→']];
    return [0, 'Un labyrinthe. Deux clés ouvrent la porte du but.', ['←', '→', '↑', '↓']];
  } }),
  gridLevel('belvédère', W_BELV, { dims: 3, startD: 3, startCell: [0, 8], pitch: 0.75, dist: 22, camYk: 0.9, hint: () => {
    const Wd = W_BELV;
    if (G.x > Wd.at(9, 0).x - 1.3 && G.z < Wd.at(10, 7).z + 1 && G.y < 3.5) return [0, 'Monte : un pas à la fois.', ['espace', '→', '↑']];
    if (G.x > Wd.at(10, 0).x - 1.3 && G.z < Wd.at(10, 3).z - 1.3) return [0, 'Le pont va et vient : attends-le.', ['↑']];
    if (G.z > Wd.at(0, 1).z && G.x > Wd.at(5, 0).x) return [0, 'La passerelle n’existe qu’en 2D.', ['2', '←', '3']];
    if (G.z > Wd.at(0, 1).z && G.x > Wd.at(0, 0).x + 1.3) return [0, 'Le vide : en 1D, rien ne tombe.', ['1', '←', '3']];
    if (G.y >= 6.9 && G.x > Wd.at(1, 6).x) return [0, 'Plus haut, jusqu’au sommet.', ['espace', '↑', '←']];
    if (G.x < Wd.at(1, 0).x) return [0, 'Redescends le long du bord, vers le centre.', ['↓', 'espace']];
    return [0, 'Grimpe la tour jusqu’en haut.', ['espace', '↑', '↓', '←', '→']];
  } }),
  gridLevel('hyperdédale', W_HYPER, { dims: 4, startD: 4, startCell: [1, 1], pitch: 1.0, dist: 24, keysN: 2, hint: () => {
    if (G.keys.size >= 2) return [0, 'Le but n’existe que tout en haut de w.', ['E']];
    if (G.t < 8) return [0, 'Chaque mur n’existe que dans une tranche de w : change de tranche pour passer.', ['E', 'A', '↑', '↓']];
    return [0, 'Deux clés. Les fantômes montrent les murs des autres tranches.', ['E', 'A']];
  } }),
  gridLevel('tesseract', W_TESS, { dims: 4, startD: 4, startCell: [5, 7], pitch: 0.9, dist: 24, camYk: 0.8, keysN: 4, hint: () => {
    const Wd = W_TESS, c = Wd.at(6, 6), dx = G.x - c.x, dz = G.z - c.z;
    if (G.keys.size >= 4) return [0, 'La cage s’ouvre.', []];
    if (Math.abs(dx) < 4 && Math.abs(dz) < 4) return [0, 'Quatre bras, quatre clés. Chaque dalle n’existe qu’à certains w.', ['E', 'A', '↑', '↓', '←', '→']];
    if (dx < -4) return [0, 'Le vide, à l’ouest : en 1D.', ['1', '←']];
    if (dz < -4) return [0, 'Le pont glisse sur w : monte dessus et laisse-toi porter.', ['↓', 'E']];
    if (dz > 4) return [0, 'Monte, en changeant de bande à chaque marche.', ['espace', '↑', 'A']];
    return [0, 'Saute, et glisse sur w.', ['espace', '→', 'E']];
  } }),
);
// ---------- 4D en hauteur, et la 5D ----------
const bandV = b => ({ v0: BAND[b] - 1.1, v1: BAND[b] + 1.1 });
const cellAt = (Wd, i, j) => Object.values(Wd.cells).flat().find(c => c.i === i && c.j === j);
const cpAt = (Wd, i, j) => { const c = cellAt(Wd, i, j); Wd.items.push({ t: 'cp', x: c.x, y: c.h, z: c.z }); };
const BANDS = { '0': c => gF(c, bandW(0)), '1': c => gF(c, bandW(1)), '2': c => gF(c, bandW(2)), '3': c => gF(c, bandW(3)), '4': c => gF(c, bandW(4)) };
// 31 · ascension (4D) : une spirale qui monte ; chaque marche n'existe que dans une bande de w
const W_ASC = gridWorld({
  rows: [
    '4310124',
    'G     4',
    '      3',
    '      2',
    '      0',
    '      0',
    'S234421',
  ],
  heights: [
    'AA99887',
    'A     7',
    '      6',
    '      5',
    '      5',
    '      5',
    '0012334',
  ],
  legend: { ...BANDS, 'S': c => gF(c), 'G': c => [gF(c), gGoal(c)] },
});
cpAt(W_ASC, 4, 6); cpAt(W_ASC, 6, 4); cpAt(W_ASC, 4, 0);
// 32 · puits (4D) : un escalier tourne autour d'un puits ; dans le puits, des dalles empilées, chacune dans sa bande de w
const W_PUITS = gridWorld({
  C: 3,
  rows: ['PPP', 'PKP', 'SPP'],
  heights: ['654', '703', '012'],
  legend: {
    'P': c => gF(c), 'S': c => gF(c),
    'K': c => {
      const t = 0.3, d = { t: 'door', y0: 0, y1: 2, keys: 3 };
      return [gF(c), gGoal(c, { a: c.a + 0.8, b: c.b - 0.8, z0: c.z0 + 0.8, z1: c.z1 - 0.8 }),
        { ...d, a: c.a, b: c.a + t, z0: c.z0, z1: c.z1 }, { ...d, a: c.b - t, b: c.b, z0: c.z0, z1: c.z1 },
        { ...d, a: c.a + t, b: c.b - t, z0: c.z0, z1: c.z0 + t }, { ...d, a: c.a + t, b: c.b - t, z0: c.z1 - t, z1: c.z1 },
        { ...d, a: c.a + t, b: c.b - t, z0: c.z0 + t, z1: c.z1 - t, y0: 1.7 }]; // un couvercle : on ne tombe pas dedans par le haut
    },
  },
});
{
  const c = cellAt(W_PUITS, 1, 1);
  for (const [h, b] of [[7, 0], [5.2, 4], [3.2, 2]]) {
    W_PUITS.items.push({ t: 'wall', ledge: 1, a: c.a, b: c.b, z0: c.z0, z1: c.z1, y0: h - 0.4, y1: h, ...bandW(b) });
    W_PUITS.items.push({ t: 'key', x: c.x, y: h, z: c.z, w: BAND[b] });
  }
  cpAt(W_PUITS, 2, 1);
}
// 33 · ascenseurs (4D) : des plateformes montent et descendent, chacune dans sa bande ; on change de bande en haut
const W_ASCE = gridWorld({
  rows: ['     G', '  b31c', 'Sa2   '],
  heights: ['     B', '  0880', '004000'],
  legend: { ...BANDS, 'S': c => gF(c), 'G': c => [gF(c), gGoal(c)] },
});
{
  const el = (ch, base, amp, period, band) => { const c = W_ASCE.cells[ch][0]; W_ASCE.items.push({ t: 'floor', a: c.a, b: c.b, z0: c.z0, z1: c.z1, top: base, ...bandW(band), move: { ax: 'y', amp, period, phase: 0.75 } }); };
  el('a', 2, 2, 5, 1); el('b', 6, 2, 5, 4); el('c', 9.5, 1.5, 4, 0);
  cpAt(W_ASCE, 2, 2); cpAt(W_ASCE, 3, 1);
}
// 34 · la cinquième (5D) : un mur qui couvre tout w, mais pas tout v ; puis des dalles sur v, et sur w et v à la fois
const W_CINQ = gridWorld({
  rows: ['SPWPdbaoXYZPGP'],
  legend: {
    'P': c => gF(c), 'S': c => gF(c), 'o': c => [gF(c), gCp(c)],
    'W': c => [gF(c), { t: 'wall', a: c.x - 0.3, b: c.x + 0.3, z0: c.z0, z1: c.z1, y0: 0, y1: 3, v0: -VB, v1: 1.4 }],
    'd': c => gF(c, bandV(3)), 'b': c => gF(c, bandV(1)), 'a': c => gF(c, bandV(0)),
    'X': c => gF(c, { ...bandW(4), ...bandV(4) }), 'Y': c => gF(c, { ...bandW(3), ...bandV(4) }), 'Z': c => gF(c, { ...bandW(3), ...bandV(2) }),
    'G': c => [gF(c), gGoal(c, { w0: 1.5, w1: 4, v0: -4, v1: -1.5 })],
  },
});
// 35 · ailleurs (5D, le premier) : un mur partout sur w, mais pas partout sur v ; puis un pont qui n'existe qu'en bas de v
const W_AILL = gridWorld({
  rows: ['SPPWPPBBPPGP'],
  legend: {
    'P': c => gF(c), 'S': c => gF(c),
    'W': c => [gF(c), { t: 'wall', a: c.x - 0.3, b: c.x + 0.3, z0: c.z0, z1: c.z1, y0: 0, y1: 3, v0: -VB, v1: 1.4 }],
    'B': c => gF(c, { v0: -VB, v1: -1.5 }),
    'G': c => [gF(c), gGoal(c)],
  },
});
// 36 · carrefour (5D) : chaque obstacle demande sa dimension — v, puis la 1D, la 2D, la 3D, w, et v encore
const W_CARR = gridWorld({
  rows: ['GYX.......', '         .', 'S.V__.==..'],
  heights: ['2222222222', '         1', '0000000000'],
  legend: {
    '.': c => gF(c), 'S': c => gF(c),
    'V': c => [gF(c), { t: 'wall', a: c.x - 0.3, b: c.x + 0.3, z0: c.z0, z1: c.z1, y0: 0, y1: 3, v0: -VB, v1: 1.4 }],
    '=': c => gF(c, { only: [2] }),
    'X': c => gF(c, bandW(4)), 'Y': c => gF(c, bandV(0)),
    'G': c => [gF(c), gGoal(c)],
  },
});
// 37 · pentatope (5D) : une place, cinq bras, cinq clés ; chaque bras se franchit dans une dimension
const W_PENTA = gridWorld({
  rows: [
    '     k     ',
    '     0     ',
    '     2     ',
    '     4  k  ',
    '    ...ss  ',
    'k===.C..__k',
    '    .S.    ',
    '     p     ',
    '     q     ',
    '     r     ',
    '     k     ',
  ],
  heights: [
    '     4     ',
    '     3     ',
    '     2     ',
    '     1  3  ',
    '    00012  ',
    '00000000000',
    '    000    ',
    '     0     ',
    '     0     ',
    '     0     ',
    '     0     ',
  ],
  legend: {
    '.': c => gF(c), 'S': c => gF(c), 's': c => gF(c), '=': c => gF(c, { only: [2] }),
    '0': c => gF(c, bandW(0)), '2': c => gF(c, bandW(2)), '4': c => gF(c, bandW(4)),
    'p': c => gF(c, bandV(4)), 'q': c => gF(c, bandV(2)), 'r': c => gF(c, bandV(0)),
    'k': c => [gF(c), { t: 'key', x: c.x, y: c.h, z: c.z, aw: true, av: true }],
    'C': c => {
      const t = 0.3, d = { t: 'door', y0: 0, y1: 2, keys: 5 };
      return [gF(c), gGoal(c, { a: c.a + 0.8, b: c.b - 0.8, z0: c.z0 + 0.8, z1: c.z1 - 0.8 }),
        { ...d, a: c.a, b: c.a + t, z0: c.z0, z1: c.z1 }, { ...d, a: c.b - t, b: c.b, z0: c.z0, z1: c.z1 },
        { ...d, a: c.a + t, b: c.b - t, z0: c.z0, z1: c.z0 + t }, { ...d, a: c.a + t, b: c.b - t, z0: c.z1 - t, z1: c.z1 },
        { ...d, a: c.a + t, b: c.b - t, z0: c.z0 + t, z1: c.z1 - t, y0: 1.7 }];
    },
  },
});
cpAt(W_CARR, 5, 2); cpAt(W_CARR, 9, 0); // après le vide, et en haut
for (const [i, j] of [[7, 5], [4, 5], [5, 4], [5, 6], [6, 4]]) cpAt(W_PENTA, i, j); // un point de reprise au pied de chaque bras
LEVELS.push(
  gridLevel('ascension', W_ASC, { dims: 4, minD: 2, startD: 4, startCell: [0, 6], pitch: 0.8, dist: 24, camYk: 0.9, hint: () => {
    if (G.t < 6) return [0, 'Chaque marche n’existe que dans une bande de w. Les fantômes montrent les autres.', ['E', 'A', 'espace']];
    return [0, 'Deux bandes voisines se chevauchent ; sinon, saute et glisse sur w en l’air.', ['espace', 'E', 'A']];
  } }),
  gridLevel('puits', W_PUITS, { dims: 4, minD: 2, startD: 4, startCell: [0, 2], pitch: 0.75, dist: 25, camYk: 0.9, keysN: 3, hint: () => {
    if (G.keys.size >= 3) return [0, 'La cage s’ouvre : laisse-toi tomber.', ['E', 'A']];
    if (G.t < 8) return [0, 'Trois dalles au même endroit, à trois hauteurs, chacune dans sa bande de w.', ['espace', 'E', 'A']];
    return [0, 'Sur une dalle, glisse sur w : elle disparaît, et tu tombes sur celle du dessous.', ['E', 'A']];
  } }),
  gridLevel('ascenseurs', W_ASCE, { dims: 4, minD: 2, startD: 4, startCell: [0, 2], pitch: 0.8, dist: 22, camYk: 0.9, hint: () => {
    if (G.t < 6) return [0, 'Monte sur la plateforme quand elle est en bas.', ['→', 'A']];
    return [0, 'En haut, passe dans la bande voisine. Trop loin ? Saute et glisse.', ['espace', 'E', 'A']];
  } }),
  gridLevel('la cinquième', W_CINQ, { dims: 5, minD: 4, startD: 4, startCell: [0, 0], pitch: 0.6, dist: 20, hint: () => {
    const X = i => W_CINQ.at(i, 0).x;
    if (G.x < X(2) + 0.5) return G.d < 5 ? [0, 'Ce mur couvre tout w : la 4D ne suffit plus. Appuie sur 5.', ['5']] : [0, 'Un cinquième axe, v : W et X, juste sous A et E. Le mur n’existe pas partout sur v.', ['W', 'X']];
    if (G.x < X(7) - 1) return [0, 'Des dalles sur v : même chose que w, sur un autre axe.', ['W', 'X', 'espace']];
    if (G.x < X(11) - 1) return [0, 'Ces dalles n’existent qu’à un w ET un v précis : regarde le carré.', ['A', 'E', 'W', 'X']];
    return [0, 'La sortie : w en haut (E), v en bas (W).', ['E', 'W']];
  } }),
  gridLevel('ailleurs', W_AILL, { dims: 5, minD: 4, startD: 4, startCell: [0, 0], pitch: 0.6, dist: 18, hint: () => {
    const X = i => W_AILL.at(i, 0).x;
    if (G.x < X(3) + 0.5) return G.d < 5 ? [0, 'Ce mur est partout sur w : E et A n’y peuvent rien. Il manque un axe : appuie sur 5.', ['5']]
      : [0, 'Voici v, un cinquième axe : X et W, juste sous E et A. Le mur n’existe que d’un côté de v.', ['X', 'W']];
    if (G.x < X(6) - 0.5) return [0, 'Le pont, en pointillés serrés : il n’existe qu’en bas de v.', ['W']];
    return [0, 'v, c’est comme w : un axe de plus, où les choses existent ou non.', ['→']];
  } }),
  gridLevel('carrefour', W_CARR, { dims: 5, startD: 5, startCell: [0, 2], pitch: 0.7, dist: 22, camYk: 0.8, hint: () => {
    const X = i => W_CARR.at(i, 0).x, row0 = G.z > W_CARR.at(0, 1).z;
    if (row0) return G.x > X(3) - 1 ? [0, 'Ces deux dalles : la première n’existe qu’en haut de w, la suivante qu’en bas de v.', ['E', 'W']] : [0, 'Le but.', ['←']];
    if (G.x < X(2) + 0.5) return [0, 'Chaque obstacle demande sa dimension. Le premier : v.', ['X', 'W']];
    if (G.x < X(5) - 0.5) return [0, 'Trop long pour sauter : en 1D, rien ne tombe.', ['1', '→', '5']];
    if (G.x < X(8) - 0.5) return [0, 'Ce pont n’existe qu’en 2D.', ['2', '→', '5']];
    return [0, 'Puis tourne, et monte : il faut la profondeur.', ['↑', 'espace']];
  } }),
  gridLevel('pentatope', W_PENTA, { dims: 5, startD: 5, startCell: [5, 6], pitch: 0.95, dist: 30, camYk: 0.7, keysN: 5, hint: () => {
    const c = W_PENTA.at(5, 5), dx = G.x - c.x, dz = G.z - c.z, C = W_PENTA.C;
    if (G.keys.size >= 5) return [0, 'La cage s’ouvre.', []];
    if (Math.abs(dx) < 1.6 * C && Math.abs(dz) < 1.6 * C && !(dx > 0.9 * C && dz > 0.9 * C)) return [0, 'Cinq bras, cinq clés : chacun se franchit dans une dimension.', ['1', '2', '3', '4', '5']];
    if (dx > 1.5 * C && Math.abs(dz) < C / 2) return [0, 'Le vide : en 1D.', ['1', '→', '5']];
    if (dx < -1.5 * C) return [0, 'Le pont n’existe qu’en 2D.', ['2', '←', '5']];
    if (dx > C / 2 && dz > C / 2) return [0, 'Des marches, de biais : la profondeur.', ['↑', '→', 'espace']];
    if (dz > 1.5 * C) return [0, 'Monte, en changeant de bande de w à chaque marche.', ['espace', 'E', 'A']];
    return [0, 'Des dalles sur v : saute et glisse.', ['espace', 'X', 'W']];
  } }),
);
for (const L of LEVELS) { if (L.zb) for (const it of L.items) { if (it.z0 == null) it.z0 = -L.zb; if (it.z1 == null) it.z1 = L.zb; } L.items.forEach(norm); L.movers = L.items.filter(it => it.move); }

// ---------- hub ----------
// la ligne principale : zones 1D · mur bas (2D) · zones 2D · pilier (3D) · zones 3D · mur sur w (4D) · zones 4D
// et des embranchements : le chemin des hauteurs (2D, au-dessus de la ligne), le large (3D, vers toi) et son annexe (4D)
const HUB = { start: 1.5, len: 264, zones: [], gates: [], terrain: [] };
// barrières : elles s'ouvrent quand assez de niveaux de leur groupe sont réussis (en 1D : le précédent)
const gOpen = g => g.gate.pool.filter(n => done(n)).length >= g.gate.need;
const gLabel = g => g.gate.pool.length === 1 ? '🔒' : `🔒 ${g.gate.pool.filter(n => done(n)).length}/${g.gate.need}`;
{
  const T = it => { const n = norm(it); HUB.terrain.push(n); return n; };
  const fl = (a, b, top = 0, z0 = -2, z1 = 2, x = {}) => T({ t: 'floor', a, b, top, z0, z1, ...x });
  const ledge = (a, b, top, z0 = -1.5, z1 = 1.5) => T({ t: 'wall', ledge: 1, a, b, y0: top - 0.3, y1: top, z0, z1 });
  const zone = (n, a, need, o = {}) => HUB.zones.push({ n, a, b: a + 3, need, ...o });
  const gate = (a, pool, need, o = {}) => HUB.gates.push(norm({ t: 'wall', a, b: a + 0.6, y0: 0, y1: 3, z0: -4, z1: 4, ...o, gate: { pool, need } }));
  // ── 1D : la ligne, un niveau après l'autre
  fl(-2, 78, 0, -4, 4);
  [9, 24, 39, 54, 69].forEach((a, n) => { zone(n, a, 1); if (n < 4) gate(a + 8, [n], 1); });
  // ── 2D : un relief vu de profil. Deux niveaux au choix à chaque palier ; les barrières comptent les niveaux 2D réussis
  const P2 = [5, 16, 6, 17, 7, 18];
  fl(78, 86); zone(5, 80.5, 2);                                   // au sol
  fl(88, 91, 1.2); fl(91, 99, 2.4); zone(16, 93.5, 2, { zy: 2.4 }); // un vide, puis la colline
  fl(99, 108); gate(101, P2, 1, { z0: -5, z1: 5, y1: 7 });
  zone(6, 104, 2);
  ledge(109, 111.5, 1.5); ledge(112.5, 115, 3); ledge(116, 124, 4.5); zone(17, 118, 2, { zy: 4.5 }); // des corniches au-dessus d'un vide
  fl(111, 132); gate(126, P2, 3, { z0: -5, z1: 5, y1: 7 });
  zone(7, 128, 2);
  fl(132, 134, 1.2); fl(134, 136, 2.4);                           // un escalier, puis un vide :
  ledge(138, 146, 3); zone(18, 141, 2, { zy: 3 });                // en haut, la corniche ; en bas, la suite
  fl(138, 146); fl(146, 154, 0, -4, 4);
  // ── 3D : des îles, à différentes hauteurs et profondeurs
  const P3 = [8, 19, 20, 27, 9, 28];
  fl(154, 190); zone(8, 155, 3);
  fl(158, 160, 0, -8, -2); fl(154, 166, 0, -14, -8); zone(19, 158.5, 3, { zc: -11 });       // un pont vers toi, une île
  gate(166, P3, 1, { z0: -17, z1: -5, y1: 6 });
  fl(166.6, 169, 1.2, -13, -9); fl(169, 171, 2.4, -13, -9);                              // des marches…
  fl(171, 181, 2.4, -14, -8); zone(20, 174, 3, { zc: -11, zy: 2.4 });                     // …une île plus haute…
  fl(177, 181, 3.6, -16, -14); fl(171, 183, 4.8, -24, -16); zone(27, 175, 3, { zc: -20, zy: 4.8 }); // …et une autre, plus loin
  gate(168, P3, 3, { z0: -5, z1: 5, y1: 6 });
  zone(9, 172, 3);
  ledge(178, 181, 1.2, 3, 5); ledge(178, 181, 2.4, 6, 8); fl(176, 186, 3.6, 9, 15); zone(28, 179.5, 3, { zc: 12, zy: 3.6 }); // des pas suspendus, de l'autre côté
  // ── 4D : la ligne, et une île qui n'existe qu'en haut de w
  const P4 = [10, 21, 11, 22, 29, 15, 30], ISLE = { w0: 1.5, w1: 4 };
  fl(190, HUB.len); zone(10, 193, 4);
  fl(198, 200, 0, -8, -2, ISLE); fl(194, 234, 0, -18, -8, ISLE); zone(21, 198, 4, { zc: -13, isle: 1 });
  gate(205, P4, 1, { z0: -5, z1: 5, y1: 5 }); gate(205, P4, 1, { z0: -21, z1: -5, y1: 5 });
  zone(11, 210, 4); zone(22, 209, 4, { zc: -13, isle: 1 }); zone(29, 215, 4, { zc: -13, isle: 1 });
  gate(220, P4, 3, { z0: -5, z1: 5, y1: 5 }); gate(220, P4, 3, { z0: -21, z1: -5, y1: 5 });
  zone(15, 224, 4); zone(30, 226, 4, { zc: -13, isle: 1 });
  // ── les hauteurs : de l'autre côté, une île en terrasses qui n'existe que tout en bas de w (après la 2e barrière)
  const LOW = { w0: -4, w1: -1.5 }, P4H = [31, 32, 33], wl = -2.75;
  fl(222, 224, 0, 2, 8, LOW); fl(214, 232, 0, 8, 16, LOW); zone(31, 225.5, 4, { zc: 12, wl });
  gate(214, [31], 1, { z0: 7, z1: 17, y1: 6 });
  fl(212, 214, 1.2, 10, 14, LOW); fl(210, 212, 2.4, 10, 14, LOW);                 // des marches…
  fl(196, 210, 2.4, 8, 16, LOW); zone(32, 205, 4, { zc: 12, zy: 2.4, wl }); zone(33, 199, 4, { zc: 12, zy: 2.4, wl }); // …une terrasse…
  gate(199, P4H, 2, { b: 207, z0: 15.9, z1: 16.5, y1: 9 });
  fl(201.5, 204.5, 3.6, 16, 18, LOW); fl(201.5, 204.5, 4.8, 18, 20, LOW);         // …et, tout en haut, la 5D
  fl(198, 208, 6, 20, 26, LOW); zone(35, 201.5, 4, { zc: 23, zy: 6, wl });
  // ── 5D : un pont qui n'existe qu'en haut de v, vers un plateau
  fl(208, 216, 6, 22, 24, { ...LOW, v0: 1.5, v1: 4 });
  fl(216, 230, 6, 18, 28, LOW); zone(36, 225, 5, { zc: 20.5, zy: 6, wl }); zone(37, 225, 5, { zc: 25.5, zy: 6, wl });
  fl(221.5, 224.5, 6, 28, 31, { ...LOW, v0: -4, v1: -1.5 }); fl(219, 227, 7.2, 31, 37, { ...LOW, v0: -4, v1: -1.5 }); // puis, en bas de v, un belvédère
  zone(34, 221.5, 5, { zc: 34, zy: 7.2, wl, vl: -2.75 });
  // ── la piste rythmique
  gate(230, [15], 1, { z0: -5, z1: 5 }); zone(23, 233, 4); zone(24, 240, 4);
  gate(246, [23, 24], 1, { z0: -5, z1: 5 }); zone(25, 249, 4); zone(26, 256, 4);
}
HUB.isleBridge = HUB.terrain.find(it => it.a === 198 && it.w0 === 1.5);
HUB.wall2d = norm({ t: 'wall', a: 77, b: 77.6, y0: 0, y1: 1.2 });
HUB.wall3d = norm({ t: 'wall', a: 150, b: 150.6, y0: 0, y1: 9, z0: -1.5, z1: 1.5 }); // haut : pas de saut par-dessus depuis la corniche de « parcimonie »
// la barrière 4D : un mur partout en 3D, mais qui n'existe que pour w ∈ [-1.5, 1.5]
HUB.wall4d = norm({ t: 'wall', a: 190, b: 190.6, y0: 0, z0: -5, z1: 5, w0: -1.5, w1: 1.5 }); // déborde du sol : pas de contournement en sautant
const DWALLS = [[HUB.wall2d, 2], [HUB.wall3d, 3], [HUB.wall4d, 4]];
// le chemin caché : au tout début, un couloir part dans la profondeur (invisible tant qu'on n'est pas en 3D)
// et mène à un plateau avec trois niveaux secrets ; le dernier est derrière un mur qui n'existe pas partout sur w
HUB.zones.push({ n: 12, a: 2, b: 5, zc: 26, secret: true }, { n: 13, a: 10, b: 13, zc: 26, secret: true }, { n: 14, a: 21, b: 24, zc: 26, secret: true });
HUB.secret = [
  norm({ t: 'floor', a: 2.5, b: 5, z0: 4, z1: 22 }),
  norm({ t: 'floor', a: -1, b: 26, z0: 22, z1: 30 }),
  norm({ t: 'wall', a: 17, b: 17.6, y0: 0, z0: 19, z1: 33, w0: -4, w1: 1.5 }),
];
HUB.wallSecret4 = HUB.secret[HUB.secret.length - 1];

// ---------- état ----------
const G = {
  mode: 'hub', lv: null, L: null, x: HUB.start, y: 0, z: 0, w: 0, v: 0, cpv: 0, vy: 0, ground: true, d: 1, prevD: 1, sw: 0,
  cpx: HUB.start, cpy: 0, cpz: 0, cpw: 0, camW: 0, t: 0, deaths: 0, won: 0, dead: 0, timers: {},
  cam: HUB.start, camY: 0, camZ: 0, fade: 0, hold: 0,
};
const keys = {};
const maxD = () => G.mode === 'level' ? (G.L.dims || 1) : G.mode === 'hub' ? unlockedD() : 1;

function enterHub(fromLevel) {
  Music.stop(0.3);
  if (G.L && G.L.pitch) { orbit.yaw = YAW; orbit.pitch = PITCH; }
  G.mode = 'hub'; G.L = null; G.y = 0; G.z = 0; G.w = 0; G.v = 0; G.vy = 0; G.dead = 0; G.won = 0; G.hold = 0; G.d = 1; G.sw = 0;
  if (fromLevel != null) {
    const z = HUB.zones.find(z => z.n === fromLevel); G.x = (z.a + z.b) / 2;
    G.z = z.zc || 0; G.y = z.zy || 0;
    G.d = z.secret ? 3 : Math.min(unlockedD(), z.need); // on revient dans la dimension de la région
    if (z.isle) { G.w = 2.75; G.d = 4; } // l'île n'existe qu'en haut de w
    if (z.wl != null) { G.w = z.wl; G.d = Math.max(4, G.d); } // les hauteurs, tout en bas de w
    if (z.vl != null) { G.v = z.vl; G.d = 5; } // le belvédère, tout en bas de v
  }
  G.cam = G.x; G.camY = 0; G.camZ = G.z; G.fade = 1; G.safe = { x: G.x, y: G.y, z: G.z, w: G.w, v: G.v };
}
function startLevel(n) {
  const L = LEVELS[n];
  G.mode = 'level'; G.lv = n; G.L = L;
  G.x = G.cpx = L.start; G.y = G.cpy = 0; G.z = G.cpz = 0; G.w = G.cpw = 0; G.vy = 0;
  G.cam = L.start; G.camY = 0; G.camZ = 0;
  G.d = L.startD || 1; G.sw = 0;
  G.t = 0; G.deaths = 0; G.won = 0; G.dead = 0; G.timers = {}; G.fade = 1; G.hold = 0; G.cpd = G.d;
  G.z = G.cpz = L.sz || 0; G.w = G.cpw = L.sw || 0; G.v = G.cpv = L.sv || 0; G.y = G.cpy = L.sy || 0; G.camZ = G.z; G.cpIt = null;
  G.keys = new Set(); G.cpKeys = new Set();
  if (L.pitch) { orbit.yaw = YAW; orbit.pitch = L.pitch; }
  G.charges = G.cpCh = L.budget != null ? L.budget : null; G.taken = new Set(); G.cpTaken = new Set(); G.denied = null;
  updateMovers(0);
  goBtn.classList.remove('on');
  if (L.auto) Music.start(0, L.bpm); else Music.stop();
}
function setDim(d) {
  if (d < (G.mode === 'level' && G.L.minD || 1) || d > maxD() || d === G.d || G.dead > 0 || G.won > 0) return;
  if (G.mode === 'level') {
    const why = inLock() ? 'verrou : impossible de changer ici' : G.charges === 0 ? 'plus aucun changement' : wouldEmbed(d) ? 'un mur t’attend dans cette dimension' : '';
    if (why) { G.denied = { t: G.clock, why }; return; }
    if (G.charges != null) G.charges--;
  }
  forceDim(d);
}
function forceDim(d) { G.prevD = G.d; G.d = d; G.sw = SWT; if (d === 1) G.vy = 0; }
// un objet « only » existe-t-il dans la dimension courante ?
const active = it => !it.only || it.only.includes(G.d);
const inLock = () => G.L.items.some(it => it.t === 'lock' && overlapX(G.x, it.a, it.b) && overlapY(G.y, it) && overlapZ(G.z, it) && overlapW(G.w, it));
// passer en d ferait apparaître un solide là où se trouve le joueur : refusé
const wouldEmbed = d => G.L.items.some(it => it.only && (it.t === 'wall' || it.t === 'floor') && !it.only.includes(G.d) && it.only.includes(d) && hits(G.x, G.y, G.z, it));
// déplacer le joueur porté, sans traverser les solides
function carry(ax, dd, by) {
  const p = { x: G.x, z: G.z, w: G.w }, n = { ...p }; n[ax] += dd;
  for (const s of solids()) if (s !== by && hits(n.x, G.y, n.z, s, n.w)) {
    const [k0, k1] = AXK[ax];
    n[ax] = dd > 0 ? Math.min(n[ax], s[k0] - PS / 2) : Math.max(n[ax], s[k1] + PS / 2);
  }
  G.x = n.x; G.z = n.z; G.w = n.w;
}
// objets mobiles : position = base + amp·sin(2π(t/period + phase)) ; le joueur posé dessus suit, sur les axes libres
const AXK = { x: ['a', 'b'], y: ['y0', 'y1'], z: ['z0', 'z1'], w: ['w0', 'w1'], v: ['v0', 'v1'] };
function updateMovers(t) {
  if (G.mode !== 'level') return;
  for (const it of G.L.movers) {
    const m = it.move, [k0, k1] = AXK[m.ax];
    const off = m.amp * Math.sin(2 * Math.PI * (t / m.period + (m.phase || 0)));
    const dd = it.base[k0] + off - it[k0];
    const riding = G.d >= 2 && G.ground && G.dead <= 0 && active(it) && Math.abs(G.y - it.y1) < 0.03 && overlapX(G.x, it.a, it.b) && overlapZ(G.z, it) && overlapW(G.w, it);
    it[k0] += dd; it[k1] += dd;
    if (riding && dd) {
      if (m.ax === 'y') G.y += dd;
      else if (m.ax === 'x' || (m.ax === 'z' && G.d >= 3) || (m.ax === 'w' && G.d >= 4)) carry(m.ax, dd, it);
    }
  }
}

// ---------- monde courant ----------
function phaseOf(it, t) { return (((t + it.phase * it.period) % it.period) + it.period) % it.period / it.period; }
function doorOpen(it) { return it.keys ? G.keys.size >= it.keys : it.id ? (G.timers[it.id] || 0) > 0 : phaseOf(it, G.t) < it.open; }
function blinkOn(it) { return phaseOf(it, G.t) < it.on; }
const BOUNDS = (len, zb = ZB) => [
  norm({ t: 'wall', a: -2, b: 0 }), norm({ t: 'wall', a: len, b: len + 2 }),
  norm({ t: 'wall', a: -BIG, b: BIG * 9, z0: zb, z1: zb + 2 }), norm({ t: 'wall', a: -BIG, b: BIG * 9, z0: -zb - 2, z1: -zb }),
  norm({ t: 'wall', a: -BIG, b: BIG * 9, z0: -BIG, z1: BIG, w0: WB, w1: WB + 2 }), norm({ t: 'wall', a: -BIG, b: BIG * 9, z0: -BIG, z1: BIG, w0: -WB - 2, w1: -WB }),
  norm({ t: 'wall', a: -BIG, b: BIG * 9, z0: -BIG, z1: BIG, w0: -BIG, w1: BIG, v0: VB, v1: VB + 2 }), norm({ t: 'wall', a: -BIG, b: BIG * 9, z0: -BIG, z1: BIG, w0: -BIG, w1: BIG, v0: -VB - 2, v1: -VB }),
];
// plus de bords invisibles : seulement les deux bouts de la ligne, et les limites de w
const HUB_BOUNDS = BOUNDS(HUB.len).filter(b => b.z0 !== ZB && b.z1 !== -ZB);
function solids() {
  if (G.mode === 'hub') {
    // pas de murs aux deux bouts de la ligne : on tombe (en 2D+) ou on rétrécit d'un coup (en 1D)
    const s = [...HUB_BOUNDS.filter(b => b.w0 >= WB || b.w1 <= -WB || b.v0 >= VB || b.v1 <= -VB), ...HUB.terrain, HUB.wall2d, HUB.wall3d, HUB.wall4d, ...HUB.secret];
    for (const g of HUB.gates) if (!gOpen(g)) s.push(g);
    return s;
  }
  if (!G.L.bounds) G.L.bounds = BOUNDS(G.L.len, G.L.zb);
  const s = [...G.L.bounds];
  for (const it of G.L.items) if ((it.t === 'wall' || it.t === 'floor' || (it.t === 'door' && !doorOpen(it))) && active(it)) s.push(it);
  return s;
}
const ov = (p0, p1, q0, q1) => p1 > q0 + 1e-6 && p0 < q1 - 1e-6;
// zone de niveau sur la carte : il faut être entièrement dedans (son cadre 3D fait z ∈ [-1.5, 1.5])
// en 1D et en 2D, on ne peut pas bouger en z : une zone compte dès qu'on est sur sa ligne (à 4 près), sinon on resterait bloqué à côté
const zoneLane = () => G.d >= 3 ? 1.51 - PS / 2 : 4;
const inZone = z => G.x - PS / 2 >= z.a - 0.01 && G.x + PS / 2 <= z.b + 0.01 && G.y >= (z.zy || 0) - 0.1 && G.y < (z.zy || 0) + 1 && Math.abs(G.z - (z.zc || 0)) <= zoneLane();
const overlapX = (x, a, b) => x + PS / 2 > a && x - PS / 2 < b;
const overlapY = (y, it) => ov(y, y + PS, it.y0, it.y1);
const overlapZ = (z, it) => ov(z - PS / 2, z + PS / 2, it.z0, it.z1);
const overlapW = (w, it) => ov(w - PS / 2, w + PS / 2, it.w0, it.w1);
const overlapV = (v, it) => it.v0 == null || ov(v - PS / 2, v + PS / 2, it.v0, it.v1);
const hits = (x, y, z, it, w = G.w, v = G.v) => ov(x - PS / 2, x + PS / 2, it.a, it.b) && overlapY(y, it) && overlapZ(z, it) && overlapW(w, it) && overlapV(v, it);
// ce que montre une vue de dimension d : la tranche à la position du joueur sur les axes figés
// (l'écran montre au plus 3 axes : la vue 4D est la tranche 3D à la position w du joueur)
const inSlice = (it, d) => overlapW(G.w, it) && overlapV(G.v, it) && (d >= 3 || overlapZ(G.z, it)) && (d >= 2 || overlapY(G.y, it));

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
  if (G.mode === 'hub' && G.shrink > 0) {
    G.shrink -= dt;
    if (G.shrink <= 0) { const p = G.safe || { x: HUB.start, y: 0, z: 0, w: 0 }; G.shrink = 0; G.x = p.x; G.y = p.y; G.z = p.z; G.w = p.w; G.v = p.v || 0; G.vy = 0; G.fade = 0.7; G.fell = G.clock; G.cam = G.x; }
    return;
  }
  if (G.dead > 0) {
    G.dead -= dt;
    if (G.dead <= 0) {
      G.x = G.cpx; G.y = G.cpy; G.z = G.cpz; G.w = G.cpw; G.v = G.cpv || 0; G.vy = 0; G.d = G.L.startD || 1; G.cam = G.x; G.camY = 0;
      if (G.L.keepD) G.d = G.cpd || G.d; // niveaux à seuils : on reprend dans la dimension du point de reprise
      if (G.charges != null) { G.charges = G.cpCh; G.taken = new Set(G.cpTaken); }
      if (G.keys) G.keys = new Set(G.cpKeys);
      if (G.L.auto) { G.d = G.cpd || G.d; G.t = (G.cpx - G.L.start) / G.L.auto; Music.start(G.t, G.L.bpm); } // la musique reprend au bon temps
    }
    return;
  }
  if (G.won > 0) { G.won -= dt; if (G.won <= 0) enterHub(G.lv); return; }
  if (G.mode === 'level') {
    G.t += dt;
    if (G.L.auto) Music.tick(G.t, G.L.song || rhythmSong);
    for (const k in G.timers) G.timers[k] = Math.max(0, G.timers[k] - dt);
  }
  updateMovers(G.t);
  const S = solids();
  // x
  const auto = G.mode === 'level' && G.L.auto;
  const dir = auto ? 1 : (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const want = G.x + dir * (auto || SPEED) * dt;
  let nx = want;
  for (const s of S) if (hits(nx, G.y, G.z, s)) nx = dir > 0 ? s.a - PS / 2 : dir < 0 ? s.b + PS / 2 : nx;
  // une porte qui se referme sur le joueur le repousse du côté le plus proche
  for (const s of S) if ((s.t === 'door' || s.move) && hits(nx, G.y, G.z, s)) nx = (nx < (s.a + s.b) / 2) ? s.a - PS / 2 - 0.001 : s.b + PS / 2 + 0.001;
  const ox = G.x;
  G.x = nx;
  if (auto && nx < want - 1e-4) { die(); return; } // course auto : un obstacle de face, c'est la chute
  // seuils : les franchir impose leur dimension (même dans un verrou, et sans coûter de changement)
  if (G.mode === 'level') for (const it of G.L.items) if (it.t === 'seuil' && (ox < it.x) !== (G.x < it.x) && G.d !== it.d && overlapY(G.y, it) && overlapZ(G.z, it) && overlapW(G.w, it)) forceDim(it.d);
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
  // v : seulement en 5D (X / W, sous E / A)
  if (G.d >= 5) {
    const vv = ((keys.vp ? 1 : 0) - (keys.vm ? 1 : 0)) * WSPEED;
    let nv = G.v + vv * dt;
    for (const s of S) if (hits(G.x, G.y, G.z, s, G.w, nv)) nv = vv > 0 ? s.v0 - PS / 2 : vv < 0 ? s.v1 + PS / 2 : nv;
    G.v = nv;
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
    // pas de bords invisibles : on peut tomber… et on revient là où on était avant de tomber
    if (G.d === 1 && (G.x < -2 || G.x > HUB.len)) { G.shrink = SHRINK; return; } // au-delà du bout de la ligne : plus rien sous soi
    if ((G.d === 1 || G.ground) && solids().some(s => !s.move && Math.abs(s.y1 - G.y) < 0.02 && G.x >= s.a && G.x <= s.b && G.z >= s.z0 && G.z <= s.z1 && G.w >= s.w0 && G.w <= s.w1 && G.v >= s.v0 && G.v <= s.v1)) G.safe = { x: G.x, y: G.y, z: G.z, w: G.w, v: G.v };
    if (G.safe && G.y < G.safe.y - 6) { G.x = G.safe.x; G.y = G.safe.y; G.z = G.safe.z; G.w = G.safe.w; G.v = G.safe.v || 0; G.vy = 0; G.fade = 0.7; G.fell = G.clock; G.cam = G.x; G.camZ = G.z; }
    if (Math.abs(G.x - HUB.start) > 2) tutDone('move');
    if (G.x > 18.5 && done(0)) tutDone('gate');
    if (G.x > 78) tutDone('wall2d');
    if (G.x > 151) tutDone('wall3d');
    if (G.x > 191) tutDone('wall4d');
    if (G.x > 88 && G.y > 1) tutDone('road');
    if (G.x > 102) tutDone('count');
    if (G.z < -6 && G.x > 150 && G.x < 190) tutDone('large');
    if (G.z < -6 && G.x > 190) tutDone('isle');
    if (G.z > 6 && G.x > 190) tutDone('heights');
    const z = HUB.zones.find(inZone);
    if (z) { goBtn.textContent = `▶ ${LEVELS[z.n].name}  (Entrée)`; goBtn.dataset.n = z.n; goBtn.classList.add('on'); }
    else goBtn.classList.remove('on');
    return;
  }
  if (G.y < -6) { die(); return; }
  for (const it of G.L.items) {
    const hit = hits(G.x, G.y, G.z, it);
    if (it.t === 'blink' && hit && blinkOn(it) && active(it)) { die(); return; }
    if (it.t === 'spike' && hit && active(it)) { die(); return; }
    if (it.t === 'cp' && Math.abs(G.x - it.x) < 0.5 && Math.abs(G.y - it.y) < 1 && (it.z == null || Math.abs(G.z - it.z) < 1.25) && (G.cpIt !== it || G.keys.size > G.cpKeys.size)) { G.cpIt = it; G.cpKeys = new Set(G.keys); G.cpx = it.x; G.cpy = it.y; G.cpz = it.z != null ? it.z : G.z; G.cpw = G.w; G.cpv = G.v; G.cpd = G.d; G.cpCh = G.charges; G.cpTaken = new Set(G.taken); }
    if (it.t === 'key' && !G.keys.has(it) && keyHit(it)) { G.keys.add(it); G.gotKey = G.clock; }
    if (it.t === 'jeton' && !G.taken.has(it) && jetonHit(it)) { G.taken.add(it); G.charges++; G.gotJeton = G.clock; }
    if (it.t === 'sw' && Math.abs(G.x - it.x) < 0.5 && Math.abs(G.y - it.y) < 1) { const d = G.L.items.find(o => o.id === it.door); G.timers[it.door] = d.dur; }
    if (it.t === 'goal') {
      const inside = G.x - PS / 2 >= it.a - 0.01 && G.x + PS / 2 <= it.b + 0.01 && G.y >= it.y0 - 0.01 && G.y + PS <= it.y1 + 0.01
        && G.z - PS / 2 >= it.z0 - 0.01 && G.z + PS / 2 <= it.z1 + 0.01
        && G.w - PS / 2 >= it.w0 - 0.01 && G.w + PS / 2 <= it.w1 + 0.01
        && G.v - PS / 2 >= it.v0 - 0.01 && G.v + PS / 2 <= it.v1 + 0.01; // entièrement dedans, sur tous les axes
      G.hold = inside ? G.hold + dt : 0;
      if (G.hold >= HOLD) { win(); return; }
    }
  }
}
const keyHit = it => Math.abs(G.x - it.x) < 0.7 && G.y - 0.3 < it.y + 0.4 && it.y < G.y + PS + 0.3 && Math.abs(G.z - it.z) < 0.7 && (it.aw || Math.abs(G.w - it.w) < 1.2) && (it.av || Math.abs(G.v - it.v) < 1.2);
const jetonHit = it => Math.abs(G.x - it.x) < 0.55 && G.y - 0.25 < it.y && it.y < G.y + PS + 0.25 && Math.abs(G.z - it.z) < 0.55 && Math.abs(G.w - it.w) < 0.55 && Math.abs(G.v - it.v) < 0.55;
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
  kick(at, v = 1) { const o = this.ac.createOscillator(); o.frequency.setValueAtTime(140, at); o.frequency.exponentialRampToValueAtTime(42, at + 0.11); this.env(o, at, v, 0.32); o.start(at); o.stop(at + 0.35); },
  hat(at, open, vol) {
    const src = this.ac.createBufferSource(); src.buffer = this.noise;
    const f = this.ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7500; src.connect(f);
    this.env(f, at, vol || (open ? 0.16 : 0.12), open ? 0.22 : 0.045); src.start(at, Math.random() * 0.5); src.stop(at + 0.3);
  },
  clap(at) {
    const src = this.ac.createBufferSource(); src.buffer = this.noise;
    const f = this.ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 0.9; src.connect(f);
    this.env(f, at, 0.35, 0.16); src.start(at, Math.random() * 0.5); src.stop(at + 0.2);
  },
  bass(at, hz, dur = 0.2) {
    const o = this.ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz;
    const f = this.ac.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 6; f.frequency.setValueAtTime(900, at); f.frequency.exponentialRampToValueAtTime(140, at + 0.14); o.connect(f);
    this.env(f, at, 0.32, dur); o.start(at); o.stop(at + dur + 0.02);
  },
  blip(at, hz, vol = 0.07, dur = 0.12, type = 'square') { if (!this.bus) return; const o = this.ac.createOscillator(); o.type = type; o.frequency.value = hz; this.env(o, at, vol, dur); o.start(at); o.stop(at + dur + 0.02); },
  sub(at, hz, dur) { const o = this.ac.createOscillator(); o.type = 'sine'; o.frequency.value = hz; this.env(o, at, 0.5, dur, 0.01); o.start(at); o.stop(at + dur + 0.02); },
  pluck(at, hz, vol, cut) {
    const o = this.ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz;
    const f = this.ac.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 4; f.frequency.setValueAtTime(cut, at); f.frequency.exponentialRampToValueAtTime(Math.max(200, cut * 0.3), at + 0.12); o.connect(f);
    this.env(f, at, vol, 0.14); o.start(at); o.stop(at + 0.16);
  },
  lead(at, hz, dur = 0.22, vol = 0.06) {
    const f = this.ac.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2; f.frequency.setValueAtTime(2400, at); f.frequency.exponentialRampToValueAtTime(900, at + dur);
    for (const dt of [-7, 7]) { const o = this.ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.detune.value = dt; o.connect(f); o.start(at); o.stop(at + dur + 0.05); }
    this.env(f, at, vol, dur, 0.01);
  },
  snare(at, vol = 0.15) {
    const src = this.ac.createBufferSource(); src.buffer = this.noise;
    const f = this.ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2200; f.Q.value = 0.7; src.connect(f);
    this.env(f, at, vol, 0.1); src.start(at, Math.random() * 0.5); src.stop(at + 0.14);
    const o = this.ac.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(220, at); o.frequency.exponentialRampToValueAtTime(150, at + 0.06); this.env(o, at, vol * 0.8, 0.07); o.start(at); o.stop(at + 0.1);
  },
  riser(at, dur) {
    const src = this.ac.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = this.ac.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 3; f.frequency.setValueAtTime(400, at); f.frequency.exponentialRampToValueAtTime(7000, at + dur); src.connect(f);
    const g = this.ac.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.12, at + dur * 0.95); g.gain.linearRampToValueAtTime(0, at + dur);
    f.connect(g); g.connect(this.bus); src.start(at); src.stop(at + dur + 0.02);
  },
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
  const out = [...HUB.terrain, HUB.wall2d, HUB.wall3d, HUB.wall4d, ...HUB.secret];
  for (const g of HUB.gates) out.push(gOpen(g) ? { ...g, t: 'gateOpen' } : g);
  return out;
}
const lenNow = () => G.mode === 'level' ? G.L.len : HUB.len;

// vue 1D : une ligne = la tranche du monde à la hauteur et à la profondeur du joueur
function view1(X, s, cy) {
  const len = lenNow();
  ctx.strokeStyle = rgba(INK, 0.25); ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(X(G.mode !== 'level' ? -2 : 0), cy); ctx.lineTo(X(len), cy); ctx.stroke();
  if (G.mode === 'level') { ctx.fillStyle = INK; ctx.fillRect(X(-1), cy - 5, s, 10); ctx.fillRect(X(len), cy - 5, s, 10); }
  if (G.mode !== 'level') hubDecor(X, s, cy, 1);
  for (const it of items()) {
    if (it.t === 'cue') { drawCue(it, X(it.x), cy - 46); continue; }
    if (it.t === 'cp') { if (Math.abs(it.y - G.y) < 1) drawCp(it, X(it.x), cy - 14, cy + 14); continue; }
    if (it.t === 'sw') { if (Math.abs(it.y - G.y) < 1) drawSw(it, X(it.x), cy); continue; }
    if (it.t === 'gateOpen') { if (inSlice(it, 1)) { ctx.strokeStyle = rgba(INK, 0.15); ctx.setLineDash([3, 4]); ctx.strokeRect(X(it.a), cy - 5, (it.b - it.a) * s, 10); ctx.setLineDash([]); } continue; }
    if (it.t === 'jeton') { if (!G.taken.has(it) && Math.abs(it.y - G.y) < 1 && Math.abs(it.z - G.z) < 0.6 && Math.abs(it.w - G.w) < 0.6) drawJeton(X(it.x), cy); continue; }
    if (it.t === 'key') { if (!G.keys.has(it) && Math.abs(it.y - G.y) < 1 && Math.abs(it.z - G.z) < 0.7 && (it.aw || Math.abs(it.w - G.w) < 1.2)) drawKey(X(it.x), cy); continue; }
    if (it.t === 'wind' || !inSlice(it, 1)) continue;
    const x = X(it.a), w = (it.b - it.a) * s;
    if (it.t === 'floor') { if (active(it)) { ctx.fillStyle = INK; ctx.fillRect(x, cy - 5, w, 10); } else ghostRect(x, cy - 5, w, 10); continue; } // un sol plus haut que soi : en 1D, c'est un mur
    if (it.t === 'seuil') { drawSeuil(it, X(it.x), cy - 26, cy + 26); continue; }
    if (it.t === 'lock') { drawLock(x, cy - 16, w, 32); continue; }
    if (it.only) dimTag(it, x + w / 2, cy - 30);
    if (it.only && !active(it)) { ghostRect(x, cy - 5, w, 10); continue; }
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
    if (it.t === 'jeton') { if (!G.taken.has(it) && Math.abs(it.z - G.z) < 0.6 && Math.abs(it.w - G.w) < 0.6) drawJeton(X(it.x), Y(it.y + 0.3)); continue; }
    if (it.t === 'key') { if (!G.keys.has(it) && Math.abs(it.z - G.z) < 0.7 && (it.aw || Math.abs(it.w - G.w) < 1.2)) drawKey(X(it.x), Y(it.y + 0.4)); continue; }
    if (it.t === 'wind' || !inSlice(it, 2)) continue;
    const x = X(it.a), w = (it.b - it.a) * s, y0 = cl(Y(it.y1)), y1 = cl(Y(it.y0));
    if (it.t === 'seuil') { drawSeuil(it, X(it.x), cl(Y(Math.min(it.y1, 4))), cl(Y(Math.max(it.y0, -1)))); continue; }
    if (it.t === 'lock') { drawLock(x, cl(Y(Math.min(it.y1, 4))), w, cl(Y(Math.max(it.y0, -1))) - cl(Y(Math.min(it.y1, 4)))); continue; }
    if (it.only) dimTag(it, x + w / 2, (it.t === 'floor' ? y0 + 14 : y0 - 12));
    if (it.only && !active(it)) { if (it.t === 'floor') { ctx.strokeStyle = rgba(INK, 0.3); ctx.setLineDash([4, 4]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x + w, y0); ctx.stroke(); ctx.setLineDash([]); } else ghostRect(x, y0, w, y1 - y0); continue; }
    if (it.t === 'gateOpen') { ctx.strokeStyle = rgba(INK, 0.15); ctx.setLineDash([3, 4]); ctx.strokeRect(x, y0, w, y1 - y0); ctx.setLineDash([]); }
    else if (it.t === 'floor') { ctx.fillStyle = rgba(INK, 0.07); ctx.fillRect(x, y0, w, y1 - y0); ctx.fillStyle = INK; ctx.fillRect(x, y0, w, 2); }
    else if (it.t === 'wall') { ctx.fillStyle = INK; ctx.fillRect(x, y0, w, y1 - y0); }
    else if (it.t === 'door') drawDoor(it, x, w, y0, y1 - y0, Y(it.y1 > 10 ? 1.6 : it.y1 + 0.4));
    else if (it.t === 'blink' || it.t === 'spike') drawTeeth(it, X, 0, (Y(it.y0) - Y(it.y1)) / 2, 2, Y(it.y0));
    else if (it.t === 'goal') drawGoal(it, x, w, y0, y1 - y0, y0 - 16);
  }
  const len = lenNow();
  if (G.mode === 'level') { ctx.fillStyle = INK; ctx.fillRect(X(-1), top, s, bottom); ctx.fillRect(X(len), top, s, bottom); } // sur la carte, les bouts sont du vide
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
// objet absent dans cette dimension : un contour en tirets
function ghostRect(x, y, w, h) { ctx.strokeStyle = rgba(INK, 0.3); ctx.setLineDash([3, 4]); ctx.lineWidth = 1; ctx.strokeRect(x, y, w, h); ctx.setLineDash([]); }
// étiquette des dimensions où l'objet existe
function dimTag(it, x, y) {
  const t = it.only.map(d => d + 'D').join(' '), on = active(it);
  ctx.font = '10px ui-monospace, "SF Mono", Menlo, monospace';
  const w = ctx.measureText(t).width + 8;
  ctx.fillStyle = on ? INK : BG; ctx.fillRect(x - w / 2, y - 7, w, 14);
  ctx.strokeStyle = rgba(INK, on ? 1 : 0.4); ctx.lineWidth = 1; ctx.strokeRect(x - w / 2 + 0.5, y - 6.5, w - 1, 13);
  ctx.fillStyle = on ? BG : rgba(INK, 0.5); ctx.fillText(t, x, y + 1);
  ctx.font = FONT;
}
function drawSeuil(it, x, y0, y1) {
  ctx.strokeStyle = rgba(ACC, G.d === it.d ? 0.35 : 0.9); ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
  ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = ACC; ctx.fillText('→' + it.d + 'D', x, y0 - 10);
}
function drawLock(x, y, w, h) {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.strokeStyle = rgba(INK, 0.12); ctx.lineWidth = 1; ctx.beginPath();
  for (let k = -h; k < w; k += 9) { ctx.moveTo(x + k, y + h); ctx.lineTo(x + k + h, y); }
  ctx.stroke(); ctx.restore();
  ctx.strokeStyle = rgba(INK, 0.25); ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.fillStyle = rgba(INK, 0.4); ctx.fillText('verrou', x + w / 2, y - 10);
}
function drawJeton(x, y) {
  const r = 6 + Math.sin((G.clock || 0) * 4) * 1;
  ctx.fillStyle = ACC; ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); ctx.fill();
}
function drawKey(x, y) {
  const r = 7, k = (G.clock || 0) * 2;
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4 + Math.sin(k) * 0.2);
  ctx.strokeStyle = ACC; ctx.lineWidth = 2; ctx.strokeRect(-r / 1.4, -r / 1.4, r * 1.4, r * 1.4);
  ctx.fillStyle = ACC; ctx.fillRect(-r / 3.5, -r / 3.5, r / 1.75, r / 1.75);
  ctx.restore();
}
function drawSw(it, x, y) {
  ctx.strokeStyle = ACC; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.stroke();
  if ((G.timers[it.door] || 0) > 0) { ctx.fillStyle = ACC; ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill(); }
}

// textes du hub : zones, verrous, murs de dimension
function wallText(D) {
  const ok = unlockedD() >= D;
  if (!ok) return [{ 2: '2D · termine les 5 niveaux 1D', 3: `3D · termine « ${LEVELS[UNLOCK[3]].name} »`, 4: `4D · termine « ${LEVELS[UNLOCK[4]].name} »` }[D], false];
  if (G.d < D) return [`${D}D débloquée · appuie sur ${D}`, true];
  return [{ 2: 'saute : espace ou ↑', 3: 'fais le tour : ↑ ↓ (ou Z S)', 4: 'glisse sur w : E A' }[D], true];
}
function zoneLabel(z) {
  const reach = z.secret || unlockedD() >= z.need;
  const L = LEVELS[z.n];
  return { reach, num: `${z.n + 1}`, name: L.name };
}
function hubDecor(X, s, base, d, Y) {
  for (const z of HUB.zones) {
    if (Math.abs(G.z - (z.zc || 0)) > Math.max(1.5, zoneLane())) continue;
    if (d === 1 && Math.abs(G.y - (z.zy || 0)) > 1) continue; // en 1D, on ne voit que sa propre hauteur
    const here = inZone(z), cx = X((z.a + z.b) / 2), lab = zoneLabel(z), zy = z.zy || 0;
    const top = d === 1 ? base - 22 : Y(zy + 1.8), bot = d === 1 ? base + 22 : Y(zy);
    ctx.strokeStyle = here ? ACC : rgba(INK, done(z.n) ? 0.7 : lab.reach ? 0.35 : 0.15); ctx.lineWidth = here ? 2 : 1;
    ctx.strokeRect(X(z.a), top, (z.b - z.a) * s, bot - top);
    ctx.fillStyle = here ? ACC : rgba(INK, lab.reach ? 0.6 : 0.25);
    ctx.fillText(lab.name, cx, top - 18);
    if (here && save.best[z.n]) { ctx.fillStyle = rgba(INK, 0.45); ctx.fillText(`✓ ${save.best[z.n].toFixed(1)} s`, cx, bot + 18); } // meilleur temps : seulement dans la zone
  }
  for (const g of HUB.gates) if (!gOpen(g) && inSlice(g, d)) { ctx.fillStyle = rgba(INK, 0.45); ctx.fillText(gLabel(g), X((g.a + g.b) / 2), (d === 1 ? base : Y(Math.min(g.y1, 3.2))) - 26); }
  if (Math.abs(G.z) > ZB || (d === 1 && G.y > 1)) return; // loin de la ligne principale
  ctx.textAlign = 'left';
  for (const [w, which] of DWALLS) {
    const [txt, ok] = wallText(which);
    ctx.fillStyle = ok ? ACC : rgba(INK, 0.4);
    ctx.fillText(txt, X(w.b) + 8, (d === 1 ? base : Y(w.y1)) - 26);
  }
  ctx.textAlign = 'center';
}

const SHRINK = 0.35;
function drawPlayer(X, s, cy, d) {
  if (G.shrink > 0) { const k = G.shrink / SHRINK, c = X(G.x), py = d === 1 ? cy : cy + G.camY * s - (G.y + PS / 2) * s, r = Math.pow(k, 3) * (d === 1 ? 5 : PS * s / 2); ctx.fillStyle = ACC; ctx.fillRect(c - r * (d === 1 ? PS * s / 10 : 1), py - r, 2 * r * (d === 1 ? PS * s / 10 : 1), 2 * r); return; }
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
  const yaw = orbit.yaw * u, pitch = orbit.pitch * u, DIST_ = lerpLog(FLAT, G.mode === 'level' && G.L.dist || DIST);
  const sy = Math.sin(yaw), cy = Math.cos(yaw);
  const eye = [T[0] - sy * DIST_ * Math.cos(pitch), T[1] + DIST_ * Math.sin(pitch), T[2] - cy * DIST_ * Math.cos(pitch)];
  let F = [T[0] - eye[0], T[1] - eye[1], T[2] - eye[2]];
  const n = Math.hypot(...F); F = F.map(v => v / n);
  const R = [cy, 0, -sy];
  const U = [F[1] * R[2] - F[2] * R[1], F[2] * R[0] - F[0] * R[2], F[0] * R[1] - F[1] * R[0]];
  const foc = DIST_ * lerpLog(SC(), Math.min(W, H) * 1.05 / (G.mode === 'level' && G.L.dist || DIST));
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

function view3(u = 1, ghost = 0, ghost5 = 0) {
  const C = camera3(u);
  const dist = b => Math.hypot((b.min[0] + b.max[0]) / 2 - C.eye[0], (b.min[1] + b.max[1]) / 2 - C.eye[1], (b.min[2] + b.max[2]) / 2 - C.eye[2]);
  const near = it => (G.mode === 'level' && G.L.dist) || (it.b > G.cam - 16 && it.a < G.cam + 24); // niveaux-espaces : tout est visible
  const nearby = items().filter(it => it.a == null || near(it));
  const all = nearby.filter(it => it.w0 == null || overlapW(G.w, it) && overlapV(G.v, it));
  const len = lenNow();
  const L = [];
  const add = (b, draw, solid) => L.push({ k: dist(b), b, draw, solid });
  // sols : une dalle sous la surface
  const dashed = (a, w = [3, 4]) => b => { ctx.setLineDash(w); ctx.strokeStyle = rgba(INK, a); ctx.lineWidth = 1; edges3(C, b); ctx.setLineDash([]); };
  for (const it of all) if (it.t === 'floor') {
    const b = { min: [Math.max(it.a, -1), it.y1 - 0.8, it.z0], max: [Math.min(it.b, len + 1), it.y1, it.z1] };
    if (!active(it)) add(b, dashed(0.3)); else add(b, b => drawBox3(C, b, SHADE, INK, 1.2), true);
  }
  // ombre du joueur, posée sur le support le plus haut
  let top = -Infinity;
  for (const it of all) if (it.t === 'floor' || it.t === 'wall') if (it.y1 <= G.y + 0.01 && overlapX(G.x, it.a, it.b) && overlapZ(G.z, it)) top = Math.max(top, it.y1);
  if (top > -Infinity && G.dead <= 0) add({ min: [G.x - PS / 2, top, G.z - PS / 2], max: [G.x + PS / 2, top, G.z + PS / 2] }, () => {
    const sh = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => C.view([G.x + a * PS * 0.5, top, G.z + c * PS * 0.5]));
    if (sh.every(v => v[2] > NEAR)) { ctx.fillStyle = rgba(INK, 0.22); ctx.beginPath(); sh.forEach((v, i) => { const s = C.scr(v); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); }); ctx.fill(); }
  });
  for (const it of all) {
    const y0 = Math.max(it.y0, 0), y1 = Math.min(it.y1, it.y1 > 10 ? 3 : it.y1);
    if (it.t === 'wall' && (!active(it) || (it.ledge && it.y0 >= G.y + 1))) add(box(it, y0, y1), dashed(0.3)); // absent ici, ou au-dessus du joueur (on voit à travers)
    else if (it.t === 'wall') add(box(it, y0, y1), b => drawBox3(C, b, SHADE, INK, 1.2), true);
    else if (it.t === 'seuil') { const zz0 = Math.max(it.z0, -ZB), zz1 = Math.min(it.z1, ZB); add({ min: [it.x, 0, zz0], max: [it.x, 2.6, zz1] }, b => { ctx.setLineDash([6, 4]); ctx.strokeStyle = rgba(ACC, G.d === it.d ? 0.35 : 0.9); ctx.lineWidth = 2; edges3(C, b); ctx.setLineDash([]); }); }
    else if (it.t === 'lock') add({ min: [it.a, 0, Math.max(it.z0, -ZB)], max: [it.b, 2.6, Math.min(it.z1, ZB)] }, dashed(0.25, [1, 4]));
    else if (it.t === 'key') { if (!G.keys.has(it)) add({ min: [it.x - 0.2, it.y, it.z - 0.2], max: [it.x + 0.2, it.y + 0.5, it.z + 0.2] }, () => { const p = C.pt([it.x, it.y + 0.45, it.z]); if (p) { ctx.globalAlpha = G.d < 4 || it.aw || Math.abs(it.w - G.w) < 1.2 ? 1 : 0.3; drawKey(p[0], p[1]); ctx.globalAlpha = 1; } }); }
    else if (it.t === 'jeton') { if (!G.taken.has(it)) add({ min: [it.x - 0.2, it.y, it.z - 0.2], max: [it.x + 0.2, it.y + 0.4, it.z + 0.2] }, () => { const p = C.pt([it.x, it.y + 0.3, it.z]); if (p) drawJeton(p[0], p[1]); }); }
    else if (!active(it)) add(box(it), dashed(0.3, [2, 3]));
    else if (it.t === 'gateOpen') add(box(it, it.y0, Math.min(it.y1, 6)), b => { ctx.setLineDash([3, 4]); ctx.strokeStyle = rgba(INK, 0.2); ctx.lineWidth = 1; edges3(C, b); ctx.setLineDash([]); });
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
    else if (it.t === 'cp') add({ min: [it.x, it.y, it.z || 0], max: [it.x, it.y + 1, it.z || 0] }, () => {
      const p0 = C.pt([it.x, it.y, it.z || 0]), p1 = C.pt([it.x, it.y + 1, it.z || 0]);
      if (!p0 || !p1) return;
      ctx.strokeStyle = G.cpx === it.x ? ACC : rgba(INK, 0.4); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle; ctx.fillRect(p1[0], p1[1], 8, 5);
    });
  }
  if (G.mode === 'hub') for (const z of HUB.zones) if (near(z) && (!z.secret || G.z > 8)) {
    const here = inZone(z);
    const zc = z.zc || 0, zy = z.zy || 0;
    add({ min: [z.a, zy, zc - 1.5], max: [z.b, zy + 1.8, zc + 1.5] }, b => { ctx.strokeStyle = here ? ACC : rgba(INK, 0.4); ctx.lineWidth = here ? 2 : 1; edges3(C, b); });
  }
  if (G.dead <= 0) add({ min: [G.x - PS / 2, G.y, G.z - PS / 2], max: [G.x + PS / 2, G.y + PS, G.z + PS / 2] }, b => drawBox3(C, b, PSHADE, PEDGE, 1));
  for (const o of depthOrder(disjoint(L, dist), C)) o.draw(o.b);
  // étiquettes : dimensions d'existence, seuils, verrous
  for (const it of all) {
    if (it.only && it.t !== 'floor') { const p = C.pt([(it.a + it.b) / 2, Math.min(it.y1, 3) + 0.35, (Math.max(it.z0, -ZB) + Math.min(it.z1, ZB)) / 2]); if (p) dimTag(it, p[0], p[1]); }
    else if (it.only) { const p = C.pt([(it.a + it.b) / 2, it.y1, (Math.max(it.z0, -ZB) + Math.min(it.z1, ZB)) / 2]); if (p) dimTag(it, p[0], p[1]); }
    else if (it.t === 'seuil') { const p = C.pt([it.x, 2.6, Math.min(it.z1, ZB)]); if (p) { ctx.fillStyle = ACC; ctx.fillText('→' + it.d + 'D', p[0], p[1] - 10); } }
    else if (it.t === 'lock') { const p = C.pt([(it.a + it.b) / 2, 2.6, Math.min(it.z1, ZB)]); if (p) { ctx.fillStyle = rgba(INK, 0.4); ctx.fillText('verrou', p[0], p[1] - 10); } }
  }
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
      if (it.w0 == null || it.t === 'gateOpen') continue;
      const gw = Math.max(0, it.w0 - (G.w + PS / 2), (G.w - PS / 2) - it.w1);
      const gv = it.v0 == null ? 0 : Math.max(0, it.v0 - (G.v + PS / 2), (G.v - PS / 2) - it.v1);
      if ((gw <= 0 && gv <= 0) || (gv > 0 && ghost5 <= 0)) continue;
      const g = Math.max(gw, gv);
      if (g > 6) continue;
      ctx.setLineDash(gv > 0 ? [1.5, 4] : [4, 5]); // pointillés serrés : une autre tranche de v
      ctx.strokeStyle = rgba(it.t === 'goal' ? ACC : INK, ghost * (0.12 + 0.55 * (1 - g / 6)));
      const y0 = it.t === 'floor' ? it.y1 - 0.8 : Math.max(it.y0, -0.8), y1 = Math.min(it.y1, it.y1 > 10 ? 3 : it.y1);
      edges3(C, { min: [Math.max(it.a, -1), y0, it.z0], max: [Math.min(it.b, len + 1), y1, it.z1] });
    }
    ctx.setLineDash([]);
    if (ghost5 > 0) gaugeWV(nearby, ghost5); else gaugeW(nearby, ghost);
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
      const lab = zoneLabel(z), here = inZone(z), p = C.pt([(z.a + z.b) / 2, (z.zy || 0) + 2.4, z.zc || 0]);
      if (!p) continue;
      ctx.fillStyle = here ? ACC : rgba(INK, lab.reach ? 0.6 : 0.25); ctx.fillText(lab.name, p[0], p[1]);
      if (here && save.best[z.n]) { const q = C.pt([(z.a + z.b) / 2, z.zy || 0, (z.zc || 0) - 1.5]); if (q) { ctx.fillStyle = rgba(INK, 0.45); ctx.fillText(`✓ ${save.best[z.n].toFixed(1)} s`, q[0], q[1] + 18); } }
    }
    for (const g of HUB.gates) if (!gOpen(g) && near(g)) { const p = C.pt([(g.a + g.b) / 2, Math.min(g.y1, 6) + 0.5, (g.z0 + g.z1) / 2]); if (p) { ctx.fillStyle = rgba(INK, 0.5); ctx.fillText(gLabel(g), p[0], p[1]); } }
    if (G.x > 204 && G.x < 216 && G.z > 19 && G.z < 27 && G.y > 5) { const p = C.pt([212, 7.5, 23]); if (p) { ctx.fillStyle = rgba(INK, 0.45); ctx.fillText(unlockedD() < 5 ? 'au-delà : la 5D' : G.d < 5 ? 'un pont n’existe qu’en 5D : appuie sur 5' : G.v < 1.8 ? 'le pont n’existe qu’en haut de v : X' : '', p[0], p[1]); } }
    if (G.x > 216 && G.x < 230 && G.z > 22 && G.z < 29 && G.y > 5 && G.d >= 5 && G.v > -1.8) { const p = C.pt([223, 8, 29]); if (p) { ctx.fillStyle = rgba(INK, 0.45); ctx.fillText('et en bas de v, un belvédère : W', p[0], p[1]); } }
    if (G.x > 216 && G.x < 230 && G.z > -2 && G.z < 8 && G.w > -1.5 && G.d >= 4 && done(15) + done(22) + done(11) + done(10) + done(21) + done(29) + done(30) >= 3 && !save.tut.heights) { const p = C.pt([223, 1.5, 5]); if (p) { ctx.fillStyle = rgba(INK, 0.45); ctx.fillText('des hauteurs, tout en bas de w : A', p[0], p[1]); } }
    if (G.x > 192 && G.x < 206 && G.z > -8 && G.w < 1.5) { const p = C.pt([199, 1.5, -5]); if (p) { ctx.fillStyle = rgba(INK, 0.45); ctx.fillText(unlockedD() < 4 ? 'au-delà : la 4D' : G.d >= 4 ? 'une île n’existe qu’en haut de w : E' : 'ici, quelque chose n’existe qu’en 4D', p[0], p[1]); } }
    if (near(HUB.wallSecret4) && G.z > 20 && unlockedD() >= 4) { const p = C.pt([17.6, 3.8, 26]); if (p) { ctx.fillStyle = rgba(INK, 0.4); ctx.fillText(G.d >= 4 ? 'glisse sur w : E A' : 'ce mur ne traverse pas tout w', p[0], p[1]); } }
    for (const [w, which] of DWALLS) if (near(w) && Math.abs(G.z) <= ZB) {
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

// 5D : la jauge devient un carré, w en largeur et v en hauteur
function gaugeWV(list, a) {
  const sz = 110, x0 = 34, y0 = H - 30 - sz, X = w => x0 + (w + WB) / (2 * WB) * sz, Y = v => y0 + sz - (v + VB) / (2 * VB) * sz;
  ctx.globalAlpha = a; ctx.font = FONT; ctx.textAlign = 'center';
  ctx.strokeStyle = rgba(INK, 0.2); ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, y0 + 0.5, sz, sz);
  ctx.fillStyle = rgba(INK, 0.5); ctx.fillText('w  A ← → E', x0 + sz / 2, y0 + sz + 14); ctx.save(); ctx.translate(x0 - 12, y0 + sz / 2); ctx.rotate(-Math.PI / 2); ctx.fillText('v  W ← → X', 0, 0); ctx.restore();
  for (const it of list) {
    if (it.w0 == null || it.t === 'gateOpen' || it.b < G.x - 6 || it.a > G.x + 12) continue;
    const v0 = it.v0 == null ? -VB : it.v0, v1 = it.v1 == null ? VB : it.v1;
    if (it.w0 <= -WB && it.w1 >= WB && v0 <= -VB && v1 >= VB) continue;
    const goal = it.t === 'goal';
    ctx.fillStyle = goal ? rgba(ACC, 0.35) : rgba(INK, 0.12); ctx.strokeStyle = goal ? ACC : rgba(INK, 0.45);
    const x = X(Math.max(-WB, it.w0)), y = Y(Math.min(VB, v1)), w = X(Math.min(WB, it.w1)) - x, h = Y(Math.max(-VB, v0)) - y;
    ctx.fillRect(x, y, w, h); ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }
  ctx.fillStyle = ACC; ctx.fillRect(X(G.w) - 4, Y(G.v) - 4, 8, 8);
  ctx.globalAlpha = 1;
}

function drawView(d, X, s, cy) {
  if (d >= 3) { view3(1, d >= 4 ? 1 : 0, d >= 5 ? 1 : 0); return; }
  if (d === 1) view1(X, s, cy); else view2(X, s, cy);
  drawPlayer(X, s, cy, d);
}

function render() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
  if (G.mode === 'intro') { renderIntro(); return; }
  G.cam += (G.x - G.cam) * 0.15;
  G.camY += (Math.max(0, G.y) * (G.mode === 'level' ? G.L.camYk || 0.5 : 0.85) - G.camY) * 0.1; // sur la carte, on suit bien la hauteur (terrasses, plateau 5D)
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
  if (hi === 5 && lo === 4) { view3(1, 1, u); return; } // 4D ↔ 5D : la jauge devient un carré
  if (hi >= 4 && lo === 3) { view3(1, u, hi === 5 ? u : 0); return; } // 3D ↔ 4D : les fantômes apparaissent
  if (hi >= 3) {
    view3(u, hi >= 4 ? u : 0, hi === 5 ? u : 0);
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
  if (G.fell && G.clock - G.fell < 2.5) return { k: [], t: 'tombé : retour au dernier endroit sûr' };
  if (m >= 2 && save.tut.wall2d && !save.tut.road && G.x > 84 && G.x < 88 && G.y < 1) return G.d < 2 ? { k: ['2'], t: 'en 2D, le monde a du relief' } : { k: ['espace'], t: 'saute par-dessus le vide' };
  if (m >= 2 && !save.tut.count && G.x > 97 && G.x < 101) return { k: [], t: 'cette barrière s’ouvre au premier niveau 2D réussi, n’importe lequel' };
  if (m >= 3 && !save.tut.wall3d && G.x > 143 && G.x < 150) return G.d < 3 ? { k: ['3'], t: 'passe en 3D' } : { k: ['↑', '↓'], t: 'fais le tour du pilier', alt: 'ou Z S' };
  if (m >= 3 && save.tut.wall3d && !save.tut.large && G.x > 154 && G.x < 162 && G.z > -2.5) return G.d < 3 ? { k: ['3'], t: 'en 3D, un pont part vers toi' } : { k: ['↓'], t: 'un pont part vers toi' };
  if (m >= 4 && !save.tut.wall4d && G.x > 184 && G.x < 190) return G.d < 4 ? { k: ['4'], t: 'passe en 4D' } : { k: ['E', 'A'], t: 'glisse sur w : le mur n’existe pas partout' };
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
  const den = G.mode === 'level' && G.denied && G.clock - G.denied.t < 1.4 ? G.denied : null;
  const shake = den && G.clock - den.t < 0.3 ? Math.sin(G.clock * 90) * 4 * (1 - (G.clock - den.t) / 0.3) : 0;
  ctx.save(); ctx.translate(shake, 0);
  for (let i = 1; i <= Math.max(4, m); i++) {
    const b = DIMBOX(i), on = i === G.d, ok = i <= m && i >= (G.mode === 'level' && G.L.minD || 1);
    if (on) { ctx.fillStyle = INK; ctx.fillRect(b.x, b.y, b.w, b.h);
      if (G.sw > 0) { const k = 1 - G.sw / SWT, g = k * 10; ctx.strokeStyle = rgba(ACC, 1 - k); ctx.lineWidth = 2; ctx.strokeRect(b.x - g, b.y - g, b.w + 2 * g, b.h + 2 * g); } }
    else if (ok) { ctx.strokeStyle = rgba(INK, 0.3); ctx.lineWidth = 1; ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1); }
    ctx.fillStyle = on ? BG : ok ? INK : rgba(INK, 0.2);
    ctx.textAlign = 'center'; ctx.fillText(ok ? i + 'D' : '·', b.x + b.w / 2, b.y + b.h / 2 + 1); ctx.textAlign = 'left';
  }
  ctx.restore();
  // budget de changements : un carré par changement restant
  if (G.mode === 'level' && G.charges != null) {
    const flash = G.gotJeton && G.clock - G.gotJeton < 0.5;
    for (let i = 0; i < Math.max(G.charges, G.L.budget); i++) {
      const x = 18 + i * 12, y = 52;
      if (i < G.charges) { ctx.fillStyle = flash && i === G.charges - 1 ? INK : ACC; ctx.fillRect(x, y, 8, 8); }
      else { ctx.strokeStyle = rgba(INK, 0.3); ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, 7, 7); }
    }
    ctx.fillStyle = rgba(INK, 0.45); ctx.fillText('changements', 22 + Math.max(G.charges, G.L.budget) * 12, 57);
  }
  if (G.mode === 'level' && G.L.keysN) {
    const flash = G.gotKey && G.clock - G.gotKey < 0.6;
    for (let i = 0; i < G.L.keysN; i++) {
      const x = 22 + i * 16, y = 57;
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4);
      if (i < G.keys.size) { ctx.fillStyle = flash && i === G.keys.size - 1 ? INK : ACC; ctx.fillRect(-4, -4, 8, 8); }
      else { ctx.strokeStyle = rgba(INK, 0.3); ctx.lineWidth = 1; ctx.strokeRect(-4, -4, 8, 8); }
      ctx.restore();
    }
    ctx.fillStyle = rgba(INK, 0.45); ctx.fillText('clés', 22 + G.L.keysN * 16, 57);
  }
  if (den) { ctx.fillStyle = ACC; ctx.fillText(den.why, 18, G.charges != null ? 78 : 58); }
  ctx.textAlign = 'center';
  if (G.mode === 'hub') {
    ctx.fillStyle = INK; ctx.fillText('DIMENSIONS' + (ADMIN ? ' · admin' : ''), W / 2, 30);
    const tip = hubTip();
    if (tip && !G.fade) drawTip(tip);
  } else {
    const L = G.L;
    ctx.fillStyle = INK; ctx.fillText(L.name, W / 2, 30);
    ctx.fillStyle = rgba(INK, 0.5);
    const h = L.hintFn ? L.hintFn() : L.hints ? L.hints.find(h => G.x < h[0]) : [0, L.hint, L.keys];
    if (!G.won) { ctx.fillText(h[1], W / 2, 58); if (h[2]) keyRow(h[2], W / 2, 92, ''); }
    ctx.textAlign = 'right';
    ctx.fillText(`${G.t.toFixed(1)} s` + (G.deaths ? ` · ✕${G.deaths}` : ''), W - 24, 30);
    ctx.textAlign = 'center';
    if (G.deaths && G.clock - G.lastDeath < 3.5 && !G.won) drawTip({ k: ['R', 'Échap'], t: 'recommencer le niveau · revenir à la carte' });
    if (G.won > 0) {
      const unl = G.firstWin && (G.lv === UNLOCK[2] ? ' — la 2D se débloque' : G.lv === UNLOCK[3] ? ' — la 3D se débloque' : G.lv === UNLOCK[5] ? ' — la 5D se débloque' : '');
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
  for (let i = 1; i <= Math.max(4, maxD()); i++) { const b = DIMBOX(i); if (e.clientX >= b.x && e.clientX <= b.x + b.w && e.clientY >= b.y && e.clientY <= b.y + b.h) setDim(i); }
});
const KMAP = { e: 'wp', a: 'wm', x: 'vp', w: 'vm', v: 'vp', c: 'vm', arrowleft: 'left', q: 'left', arrowright: 'right', d: 'right', arrowup: 'up', z: 'up', arrowdown: 'down', s: 'down', ' ': 'space' };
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
  const grp = z => z.secret ? 5 : z.n === UNLOCK[5] || z.need === 5 ? 6 : LEVELS[z.n].auto && z.n !== 15 ? 4 : z.need - 1;
  sel.innerHTML = '<option value="">↦ niveau…</option>' + HUB.zones.slice().sort((a, b) => grp(a) - grp(b) || a.a - b.a)
    .map(z => `<option value="${z.n}">${['1D · ', '2D · ', '3D · ', '4D · ', '♪ ', '◇ ', '5D · '][grp(z)]}${LEVELS[z.n].name}</option>`).join('');
  sel.addEventListener('change', () => {
    const n = +sel.value;
    if (sel.value !== '') {
      if (G.mode === 'intro') finishIntro();
      enterHub(n); G.fade = 0.6;
      G.prevD = G.d; G.sw = 0;
    }
    sel.value = ''; sel.blur();
  });
  document.getElementById('corner').prepend(sel);
}
