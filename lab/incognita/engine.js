// Terra Incognita — world generation, rules and the auto-captain. No DOM here,
// so the same code runs the page, the offline catch-up and node tests.
(function (G) {
'use strict';

// ---------- Hex grid (flat-top, axial q/r) ----------
const R3 = Math.sqrt(3);
// Heading die: 1 N, 2 NE, 3 SE, 4 S, 5 SW, 6 NW (same compass as Voyages).
const DIRS = [null, [0, -1], [1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0]];
const NB = DIRS.slice(1);
const K = (q, r) => (q + 32768) * 65536 + (r + 32768);
const UK = k => [Math.floor(k / 65536) - 32768, (k % 65536) - 32768];
const hdist = (a, b) => { const dq = a[0] - b[0], dr = a[1] - b[1]; return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2; };
function disk(q, r, rad, fn) {
  for (let dq = -rad; dq <= rad; dq++)
    for (let dr = Math.max(-rad, -dq - rad); dr <= Math.min(rad, -dq + rad); dr++) fn(q + dq, r + dr);
}

// ---------- Noise ----------
function mix(h) { h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return h ^ (h >>> 16); }
function h32(x, y, s) { return (mix(mix(s + Math.imul(x, 0x27d4eb2d)) + Math.imul(y, 0x165667b1)) >>> 0) / 4294967296; }
function vn(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y); let xf = x - xi, yf = y - yi;
  xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf);
  const a = h32(xi, yi, s), b = h32(xi + 1, yi, s), c = h32(xi, yi + 1, s), d = h32(xi + 1, yi + 1, s);
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
}
function fbm(x, y, s, o) { let t = 0, amp = 1, n = 0, f = 1; for (let i = 0; i < o; i++) { t += vn(x * f, y * f, s + i * 1013) * amp; n += amp; amp *= .5; f *= 2.03; } return t / n; }
function rng(seed) { let s = seed >>> 0 || 1; return () => { s = mix(s + 0x9e3779b9 | 0) >>> 0; return s / 4294967296; }; }

// ---------- Terrain ----------
// 0 deep · 1 sea · 2 shallows · 3 reef · 4 beach · 5 grass · 6 forest · 7 jungle
// 8 desert · 9 hills · 10 mountain · 11 snow · 12 tundra
const T = { DEEP: 0, SEA: 1, SHALLOW: 2, REEF: 3, BEACH: 4, GRASS: 5, FOREST: 6, JUNGLE: 7, DESERT: 8, HILLS: 9, MOUNTAIN: 10, SNOW: 11, TUNDRA: 12 };
const isLandT = t => t >= 4;

function makeWorld(seed) {
  const cache = new Map();
  function elev(x, y) {
    const wx = x + 14 * (fbm(x / 50, y / 50, seed + 5, 2) - .5), wy = y + 14 * (fbm(x / 50, y / 50, seed + 9, 2) - .5);
    const cont = fbm(wx / 160, wy / 160, seed + 1, 3);
    const isl = fbm(wx / 18, wy / 18, seed + 2, 4);
    const det = fbm(wx / 5, wy / 5, seed + 3, 2);
    return Math.max(0, cont - .52) * 3.2 + (isl - .5) * 1.1 + (det - .5) * .25 - .34;
  }
  function terr(q, r) {
    const k = K(q, r); let t = cache.get(k);
    if (t !== undefined) return t;
    if (cache.size > 400000) cache.clear();
    const x = 1.5 * q, y = R3 * (r + q / 2);
    const e = elev(x, y);
    const temp = fbm(x / 260, y / 260, seed + 11, 2), moist = fbm(x / 40, y / 40, seed + 12, 3);
    if (e < 0) {
      t = e < -.28 ? T.DEEP : e < -.1 ? T.SEA : (h32(q, r, seed + 21) < .13 ? T.REEF : T.SHALLOW);
    } else if (temp < .36) t = e > .3 ? T.SNOW : T.TUNDRA;
    else if (e < .04) t = T.BEACH;
    else if (e > .58) t = T.SNOW;
    else if (e > .4) t = T.MOUNTAIN;
    else if (e > .26) t = T.HILLS;
    else if (temp > .6 && moist < .44) t = T.DESERT;
    else if (temp > .57 && moist > .54) t = T.JUNGLE;
    else if (moist > .5) t = T.FOREST;
    else t = T.GRASS;
    cache.set(k, t); return t;
  }
  const isLand = (q, r) => isLandT(terr(q, r));
  const coastal = (q, r) => NB.some(([a, b]) => !isLand(q + a, r + b));

  // Points of interest are a pure function of the seed and the hex.
  // Sea: wreck, flotsam, whale, kraken, whirlpool, bottle · Land: port, ruins, statue, volcano
  function poi(q, r) {
    if (hdist([q, r], [0, 0]) < 3 && !(home && q === home[0] && r === home[1])) return null;
    if (home && q === home[0] && r === home[1]) return 'port';
    const t = terr(q, r), h = h32(q, r, seed + 77);
    if (!isLandT(t)) {
      if (t === T.REEF) return h < .05 ? 'wreck' : null;
      if (h < .010) return 'wreck';
      if (h < .019) return 'flotsam';
      if (h < .026) return 'bottle';
      if (t === T.DEEP) {
        if (h < .032) return 'whale';
        if (h < .038) return 'kraken';
        if (h < .041) return 'whirl';
      }
      return null;
    }
    if (t === T.MOUNTAIN || t === T.SNOW) { if (h < .02 && t === T.MOUNTAIN) return 'volcano'; }
    if (coastal(q, r) && t !== T.SNOW && t !== T.MOUNTAIN && h < .045) return 'port';
    if (h > .9 && h < .912) return 'ruins';
    if (h > .95 && h < .954) return 'statue';
    if (h > .93 && h < .945 && t !== T.SNOW && t !== T.DESERT) return 'village';
    if (h > .97 && h < .99 && (t === T.FOREST || t === T.JUNGLE)) return 'fruit';
    if (h > .86 && h < .88 && (t === T.HILLS || t === T.MOUNTAIN || t === T.DESERT)) return 'mine';
    return null;
  }

  const landOf = new Map(); // hex key → landmass id (memo of finished floods)
  // Home port: the nearest coastal hex of a modest island to the origin.
  let home = null;
  for (let rad = 0; rad < 200 && !home; rad++) {
    const cand = [];
    disk(0, 0, rad, (q, r) => { if (hdist([q, r], [0, 0]) === rad) cand.push([q, r]); });
    for (const [q, r] of cand) {
      const t = terr(q, r);
      if (!isLandT(t) || t === T.SNOW || t === T.MOUNTAIN || t === T.TUNDRA || !coastal(q, r)) continue;
      const sea = NB.find(([a, b]) => { const tt = terr(q + a, r + b); return tt === T.SEA || tt === T.SHALLOW || tt === T.DEEP; });
      if (!sea) continue;
      const comp = landmass(q, r, 400);
      if (comp.size < 4 || comp.capped) continue;
      home = [q, r]; break;
    }
  }

  // Connected land: islet, island, large island or continent.
  function landmass(q, r, cap = 6000) {
    const k0 = K(q, r);
    if (landOf.has(k0)) return landOf.get(k0);
    const seen = new Set([k0]), stack = [[q, r]]; let minK = k0, capped = false;
    while (stack.length) {
      const [a, b] = stack.pop();
      for (const [dq, dr] of NB) {
        const k = K(a + dq, b + dr);
        if (seen.has(k) || !isLand(a + dq, b + dr)) continue;
        seen.add(k); if (k < minK) minK = k; stack.push([a + dq, b + dr]);
        if (seen.size >= cap) { capped = true; stack.length = 0; break; }
      }
    }
    const info = { id: capped ? null : minK, size: seen.size, capped, hexes: seen };
    if (cap >= 6000) seen.forEach(k => landOf.set(k, info));
    return info;
  }
  const cat = (size, capped) => capped || size >= 900 ? 'continent' : size >= 120 ? 'large' : size >= 12 ? 'island' : 'islet';

  return { seed, terr, isLand, coastal, poi, home, landmass, cat };
}

// ---------- Names ----------
const SYL = ['ka', 'lo', 'mi', 'ra', 'ven', 'tor', 'sel', 'an', 'dor', 'mar', 'is', 'ul', 'zen', 'bra', 'qua', 'tes', 'nor', 'vi', 'el', 'sa', 'cor', 'thal', 'ny', 'ro', 'ga', 'lin', 'mo', 'per', 'ash', 'ki'];
function genName(k, salt) {
  const r = rng(mix(k + salt * 7919));
  const n = 2 + (r() < .35 ? 1 : 0); let s = '';
  for (let i = 0; i < n; i++) s += SYL[Math.floor(r() * SYL.length)];
  return s[0].toUpperCase() + s.slice(1);
}

// ---------- Game state ----------
const UP = ['hold', 'glass', 'crew', 'hull', 'sails'];
const upCost = lv => Math.round(20 * Math.pow(1.75, lv));
// Sails add a die to the pool: every die not on heading or lookout can join the speed.
const costOf = (key, lv) => key === 'sails' ? Math.round(120 * Math.pow(2.2, lv)) : upCost(lv);
const UP_MAX = { hold: 12, glass: 5, crew: 6, hull: 3, sails: 2 };
const diceCount = s => 3 + (s.up.sails || 0);
const maxSupplies = s => 10 + 3 * s.up.hold;
const maxCrew = s => 2 + s.up.crew;
const sight = s => 1 + s.up.glass;
const RANKS = [0, 60, 180, 450, 1100, 2600, 6000, 14000];

function newGame(seed) {
  seed = seed >>> 0;
  const w = makeWorld(seed);
  const start = seaNextTo(w, w.home);
  const s = {
    v: 1, seed, gold: 0, renown: 0, up: { hold: 0, glass: 0, crew: 0, hull: 0, sails: 0 },
    revealed: new Set(), taken: new Set(), foraged: new Set(), lands: {}, ports: {}, sights: {},
    ship: { pos: start, port: start.slice(), supplies: 10, crew: 2, carry: 0, trail: [start.slice()] },
    voyage: freshVoyage(), voyages: 0, rounds: 0, charted: 0, log: [],
  };
  const g = { s, w };
  registerPort(g, w.home, true);
  s.ship.docked = K(w.home[0], w.home[1]);
  reveal(g, start[0], start[1], 3, null);
  return g;
}
function freshVoyage() { return { rounds: 0, charted: 0, gold: 0, finds: 0 }; }
function seaNextTo(w, [q, r]) {
  let best = null;
  NB.forEach(([a, b]) => { const t = w.terr(q + a, r + b); if (!isLandT(t) && t !== T.REEF && (!best || t < best.t)) best = { p: [q + a, r + b], t }; });
  return best ? best.p : [q, r + 1];
}
function load(data) {
  const s = data; s.revealed = new Set(s.revealed); s.taken = new Set(s.taken); s.foraged = new Set(s.foraged || []);
  if (s.up.sails == null) s.up.sails = 0;
  return { s, w: makeWorld(s.seed) };
}
function serialize(s) { return Object.assign({}, s, { revealed: [...s.revealed], taken: [...s.taken], foraged: [...s.foraged] }); }

// ---------- Effects ----------
function ev(out, k, a) { if (out) out.push(Object.assign({ k }, a || {})); }
function registerPort(g, [q, r], isHome) {
  const k = K(q, r);
  if (g.s.ports[k]) return false;
  g.s.ports[k] = { n: genName(k, 3), q, r, home: !!isHome };
  return true;
}
// Reveal a disk; newly charted hexes give renown (1 per 10) and ports/landmarks get logged.
function reveal(g, q, r, rad, out) {
  const { s, w } = g; let n = 0;
  disk(q, r, rad, (a, b) => {
    const k = K(a, b); if (s.revealed.has(k)) return;
    s.revealed.add(k); n++;
    const p = w.poi(a, b);
    if (p === 'port' && registerPort(g, [a, b])) { addRenown(s, 5); ev(out, 'portSeen', { n: s.ports[k].n, q: a, r: b }); }
  });
  s.charted += n; s.voyage.charted += n;
  const before = Math.floor((s.charted - n) / 10), after = Math.floor(s.charted / 10);
  addRenown(s, after - before);
  if (out) { s.chartBits = (s.chartBits || 0) + n; const gg = Math.floor(s.chartBits / 4); if (gg) { s.chartBits -= gg * 4; addGold(s, gg); } }
  return n;
}
function addRenown(s, n) { s.renown += n; }
function addGold(s, n) { s.ship.carry += n; s.voyage.gold += n; s.earned = (s.earned || 0) + n; }

// ---------- Movement ----------
function computeMove(g, from, dir, dist) {
  const [dq, dr] = DIRS[dir]; const path = [from.slice()]; let cur = from.slice(), stop = null, landfall = null;
  for (let i = 0; i < dist; i++) {
    const n = [cur[0] + dq, cur[1] + dr];
    if (g.w.isLand(...n)) { landfall = n; stop = 'land'; break; }
    path.push(n); cur = n;
    if (g.w.terr(...n) === T.REEF) { stop = 'reef'; break; }
  }
  return { path, end: cur, stop, landfall };
}
const pathSight = s => 1 + (s.up.glass >= 3 ? 1 : 0);
const lookoutRad = (s, die) => sight(s) + Math.floor(die / 2);

function adjacentPort(g, [q, r]) {
  for (const [a, b] of NB) { const k = K(q + a, r + b); if (g.s.ports[k]) return g.s.ports[k]; }
  return null;
}

// One full round: dice [heading, speed, lookout] already chosen. Returns events + move for animation.
function playRound(g, dice, crewUsed) {
  const { s, w } = g, out = [];
  const [hd, sp, lk] = dice;
  s.ship.crew = Math.max(0, s.ship.crew - (crewUsed || 0));
  const mv = computeMove(g, s.ship.pos, hd, sp);
  s.rounds++; s.voyage.rounds++;
  const ps = pathSight(s);
  mv.path.forEach(([q, r]) => reveal(g, q, r, ps, out));
  s.ship.pos = mv.end.slice();
  s.ship.trail.push(mv.end.slice()); if (s.ship.trail.length > 400) s.ship.trail.splice(0, s.ship.trail.length - 400);
  reveal(g, mv.end[0], mv.end[1], lookoutRad(s, lk), out);
  if (mv.stop === 'reef') {
    if (s.up.hull >= 1) ev(out, 'reefSafe'); else { s.ship.supplies--; ev(out, 'reef'); }
  }
  // Landfall: a shore party walks inland, names the land and finds what's there.
  if (mv.landfall) {
    const [lq, lr] = mv.landfall;
    disk(lq, lr, 2, (a, b) => { if (w.isLand(a, b)) { const k = K(a, b); if (!s.revealed.has(k)) { s.revealed.add(k); s.charted++; s.voyage.charted++; } } });
    discoverLand(g, lq, lr, out);
    forage(g, lq, lr, out);
    disk(lq, lr, 2, (a, b) => landPoi(g, a, b, out));
  } else seaPoi(g, mv.end, out);
  s.ship.supplies--;
  const port = adjacentPort(g, s.ship.pos) || (mv.landfall && s.ports[K(...mv.landfall)]);
  if (port) dock(g, port, out);
  else if (s.ship.supplies <= 0) strand(g, out);
  return { mv, out };
}
function discoverLand(g, q, r, out) {
  const { s, w } = g;
  const info = w.landmass(q, r);
  let id = info.id;
  if (info.capped) { // a continent too big to flood: match a known coast if this flood reached its anchor
    const known = Object.entries(s.lands).find(([, L]) => L.c === 'continent' && info.hexes.has(K(L.q, L.r)));
    id = known ? known[0] : K(q, r);
  }
  if (s.lands[id]) { ev(out, 'landAgain', { n: s.lands[id].n, c: s.lands[id].c }); return; }
  const c = w.cat(info.size, info.capped);
  const L = s.lands[id] = { n: genName(+id, 1), c, size: info.capped ? null : info.size, q, r };
  const pay = { islet: [2, 3], island: [6, 6], large: [14, 12], continent: [35, 30] }[c];
  addGold(s, pay[0]); addRenown(s, pay[1]); s.voyage.finds++;
  const water = c === 'islet' ? 0 : Math.min(c === 'island' ? 2 : 4, maxSupplies(s) - s.ship.supplies);
  s.ship.supplies += water;
  ev(out, 'land', { n: L.n, c, g: pay[0], w: water, q, r });
}
// What a shore party gathers where it lands, once per hex, depending on the terrain.
const capSup = (s, n) => { const v = Math.max(0, Math.min(n, maxSupplies(s) - s.ship.supplies)); s.ship.supplies += v; return v; };
const capCrew = (s, n) => { const v = Math.max(0, Math.min(n, maxCrew(s) - s.ship.crew)); s.ship.crew += v; return v; };
function forageYield(t, R) {
  const i = (a, b) => a + Math.floor(R() * (b - a + 1));
  switch (t) {
    case T.BEACH: return { s: i(1, 2) };
    case T.GRASS: return { s: i(1, 3), c: R() < .15 ? 1 : 0 };
    case T.FOREST: return { s: i(2, 3), c: R() < .1 ? 1 : 0 };
    case T.JUNGLE: return { s: i(2, 4), g: R() < .25 ? i(2, 6) : 0 };
    case T.DESERT: return { g: R() < .5 ? i(3, 8) : 0 };
    case T.HILLS: return { s: i(0, 1), g: i(2, 5) };
    case T.MOUNTAIN: return { g: i(3, 9) };
    case T.TUNDRA: return { s: i(0, 2) };
    default: return {};
  }
}
function forage(g, q, r, out) {
  const { s, w } = g, k = K(q, r);
  if (s.foraged.has(k)) return;
  s.foraged.add(k);
  const y = forageYield(w.terr(q, r), rng(mix(k ^ s.seed)));
  const sup = capSup(s, y.s || 0), crew = capCrew(s, y.c || 0), gold = y.g || 0;
  if (gold) addGold(s, gold);
  const full = (y.s && !sup) || (y.c && !crew); // found something the ship had no room for
  if (sup || crew || gold || full) ev(out, 'forage', { s: sup, c: crew, g: gold, full, t: w.terr(q, r) });
  else ev(out, 'forageNone', { t: w.terr(q, r) });
}
function landPoi(g, q, r, out) {
  const { s, w } = g, k = K(q, r), p = w.poi(q, r);
  if (!p || s.taken.has(k)) return;
  if (p === 'ruins') { s.taken.add(k); const v = 10 + Math.floor(h32(q, r, s.seed + 5) * 20); addGold(s, v); addRenown(s, 4); s.voyage.finds++; ev(out, 'ruins', { g: v }); }
  else if (p === 'statue' || p === 'volcano') { s.taken.add(k); addRenown(s, 8); s.voyage.finds++; s.sights[k] = p; ev(out, p, {}); }
  else if (p === 'village') { s.taken.add(k); const c = capCrew(s, 2), v = capSup(s, 3); addRenown(s, 2); s.voyage.finds++; ev(out, 'village', { c, s: v }); }
  else if (p === 'fruit') { s.taken.add(k); ev(out, 'fruit', { s: capSup(s, 5) }); }
  else if (p === 'mine') { s.taken.add(k); const v = 12 + Math.floor(h32(q, r, s.seed + 6) * 18); addGold(s, v); s.voyage.finds++; ev(out, 'mine', { g: v }); }
}
function seaPoi(g, [q, r], out) {
  const { s, w } = g, k = K(q, r), p = w.poi(q, r);
  if (!p || s.taken.has(k)) return;
  const R = rng(mix(k ^ s.rounds));
  if (p === 'wreck') { s.taken.add(k); const v = 8 + Math.floor(R() * 14); addGold(s, v); s.voyage.finds++; ev(out, 'wreck', { g: v }); }
  else if (p === 'flotsam') { s.taken.add(k); const v = Math.min(3, maxSupplies(s) - s.ship.supplies + 1); s.ship.supplies += v; ev(out, 'flotsam', { n: v }); }
  else if (p === 'whale') { s.taken.add(k); addRenown(s, 3); s.sights[k] = 'whale'; ev(out, 'whale'); }
  else if (p === 'bottle') {
    s.taken.add(k); const d = 1 + Math.floor(R() * 6), far = 9 + Math.floor(R() * 8);
    const tq = q + DIRS[d][0] * far, tr = r + DIRS[d][1] * far;
    reveal(g, tq, tr, 3, out); addRenown(s, 1); ev(out, 'bottle', { q: tq, r: tr });
  }
  else if (p === 'kraken') {
    const loss = Math.max(0, 3 - s.up.hull); s.ship.supplies -= loss;
    const crew = s.ship.crew > 0 && s.up.hull < 2 ? 1 : 0; s.ship.crew -= crew;
    ev(out, 'kraken', { n: loss, c: crew });
  }
  else if (p === 'whirl') {
    const d = 1 + Math.floor(R() * 6); let cur = [q, r];
    for (let i = 0, n = 3 + Math.floor(R() * 4); i < n; i++) { const nx = [cur[0] + DIRS[d][0], cur[1] + DIRS[d][1]]; if (w.isLand(...nx)) break; cur = nx; }
    s.ship.pos = cur; s.ship.trail.push(null, cur.slice()); reveal(g, cur[0], cur[1], sight(s), out);
    ev(out, 'whirl', { q: cur[0], r: cur[1] });
  }
}
function dock(g, port, out) {
  const { s } = g;
  const banked = s.ship.carry, wasOut = s.voyage.rounds > 1 || s.voyage.charted > 0;
  s.gold += banked; s.ship.carry = 0;
  s.ship.supplies = maxSupplies(s); s.ship.crew = maxCrew(s); s.ship.port = s.ship.pos.slice();
  s.ship.docked = K(port.q, port.r);
  if (wasOut) { s.voyages++; ev(out, 'dock', { n: port.n, g: banked, v: Object.assign({}, s.voyage) }); s.voyage = freshVoyage(); }
  else ev(out, 'dockQuiet', { n: port.n });
}
function strand(g, out) {
  const { s } = g;
  const lost = s.ship.carry; s.ship.carry = 0;
  s.voyages++; ev(out, 'strand', { g: lost, v: Object.assign({}, s.voyage) }); s.voyage = freshVoyage();
  s.ship.pos = s.ship.port.slice(); s.ship.trail.push(null, s.ship.pos.slice());
  s.ship.supplies = maxSupplies(s); s.ship.crew = maxCrew(s);
  const p = adjacentPort(g, s.ship.pos); s.ship.docked = p ? K(p.q, p.r) : null;
}
function departed(g) { g.s.ship.docked = null; }

function buy(g, key) {
  const s = g.s, lv = s.up[key], c = costOf(key, lv);
  if (lv >= UP_MAX[key] || s.gold < c) return false;
  s.gold -= c; s.up[key]++;
  if (key === 'hold') s.ship.supplies = maxSupplies(s);
  if (key === 'crew') s.ship.crew = maxCrew(s);
  return true;
}

// ---------- Auto-captain ----------
const wrap = v => ((v - 1 + 6) % 6) + 1;
// Every way to give one die to heading, one to lookout and any non-empty rest to speed,
// plus single-crew nudges; deduplicated on the resulting [heading, speed, lookout].
// a = which die goes where; mod = [slot, ±1, die index].
function candidates(dice, crew) {
  const n = dice.length, best = new Map();
  const add = c => { const k = c.d.join(','), o = best.get(k); if (!o || o.crew > c.crew) best.set(k, c); };
  for (let h = 0; h < n; h++) for (let l = 0; l < n; l++) {
    if (l === h) continue;
    const rest = []; for (let i = 0; i < n; i++) if (i !== h && i !== l) rest.push(i);
    for (let mask = 1; mask < 1 << rest.length; mask++) {
      const S = rest.filter((_, b) => mask >> b & 1), sp = S.reduce((t, i) => t + dice[i], 0), a = { h, l, s: S };
      add({ d: [dice[h], sp, dice[l]], crew: 0, a });
      if (crew <= 0) continue;
      for (const m of [-1, 1]) {
        add({ d: [wrap(dice[h] + m), sp, dice[l]], crew: 1, a, mod: [0, m, h] });
        add({ d: [dice[h], sp, wrap(dice[l] + m)], crew: 1, a, mod: [2, m, l] });
        const i = S.find(i => m > 0 ? dice[i] < 6 : dice[i] > 1);
        if (i != null) add({ d: [dice[h], sp + m, dice[l]], crew: 1, a, mod: [1, m, i] });
      }
    }
  }
  return [...best.values()];
}
function nearestPort(g, pos, list) {
  let best = null;
  for (const p of list || Object.values(g.s.ports)) { const d = hdist(pos, [p.q, p.r]); if (!best || d < best.d) best = { d, p }; }
  return best;
}
// Ports that can be nearest to anywhere this round's move can reach (a move is ≤ 30 hexes).
function portsNear(g) {
  const pos = g.s.ship.pos, all = Object.values(g.s.ports).map(p => ({ p, d: hdist(pos, [p.q, p.r]) }));
  const d0 = Math.min(...all.map(x => x.d));
  return all.filter(x => x.d <= d0 + 60).map(x => x.p);
}
function unseenAround(g, [q, r], rad) { let n = 0; disk(q, r, rad, (a, b) => { if (!g.s.revealed.has(K(a, b))) n++; }); return n; }
// Long-range aim: the nearest uncharted water by sea route, and a distance field back
// from it, so the captain sails around land instead of dithering in known seas.
function seaBfs(g, from, limit, stopFn) {
  const w = g.w, dist = new Map([[K(from[0], from[1]), 0]]), q = [from]; let found = null;
  for (let i = 0; i < q.length && dist.size < limit; i++) {
    const [a, b] = q[i], d = dist.get(K(a, b));
    if (stopFn && stopFn(a, b, d)) { found = [a, b]; break; }
    for (const [dq, dr] of NB) {
      const n = [a + dq, b + dr], k = K(n[0], n[1]);
      if (dist.has(k) || w.isLand(n[0], n[1])) continue;
      dist.set(k, d + 1); q.push(n);
    }
  }
  return { dist, found };
}
function goal(g) {
  const s = g.s, gl = s.ship.goal, k = gl && K(gl[0], gl[1]);
  if (gl && !s.revealed.has(k) && g.field && g.fieldKey === k && (s.ship.goalAt || 0) + 60 > s.rounds) return;
  const skip = Math.floor(h32(s.rounds, 1, s.seed) * 4);
  let seen = 0;
  const { found } = seaBfs(g, s.ship.pos, 40000, (a, b) => !s.revealed.has(K(a, b)) && seen++ >= skip);
  s.ship.goal = found; s.ship.goalAt = s.rounds;
  if (found) { g.field = seaBfs(g, found, 40000, (a, b) => a === s.ship.pos[0] && b === s.ship.pos[1] ? false : false).dist; g.fieldKey = K(found[0], found[1]); }
  else g.field = null;
}
function evaluate(g, c) {
  const { s, w } = g, [hd, sp, lk] = c.d;
  const mv = computeMove(g, s.ship.pos, hd, sp);
  const end = mv.end; let v = 0;
  // fresh hexes seen this round
  const seen = new Set(), ps = pathSight(s);
  mv.path.forEach(([q, r]) => disk(q, r, ps, (a, b) => { const k = K(a, b); if (!s.revealed.has(k)) seen.add(k); }));
  disk(end[0], end[1], lookoutRad(s, lk), (a, b) => { const k = K(a, b); if (!s.revealed.has(k)) seen.add(k); });
  v += seen.size * 1.0;
  v += unseenAround(g, end, 7) * .12; // pull toward the frontier
  if (g.field) { const fd = g.field.get(K(end[0], end[1])); v -= (fd != null ? fd : hdist(end, g.s.ship.goal) * 2 + 40) * .9; }
  if (mv.landfall) {
    const L = w.landmass(...mv.landfall);
    const known = L.id != null ? s.lands[L.id] : Object.values(s.lands).some(x => x.c === 'continent' && L.hexes.has(K(x.q, x.r)));
    if (!known) v += { islet: 8, island: 18, large: 30, continent: 45 }[w.cat(L.size, L.capped)];
    const hungry = s.ship.supplies < maxSupplies(s) * .6, short = s.ship.crew < maxCrew(s);
    disk(mv.landfall[0], mv.landfall[1], 2, (a, b) => {
      const p = w.poi(a, b); if (!p || s.taken.has(K(a, b))) return;
      v += { ruins: 14, statue: 12, volcano: 12, mine: 14, village: (short ? 8 : 2) + (hungry ? 8 : 2), fruit: hungry ? 12 : 2 }[p] || 0;
    });
    if (!s.foraged.has(K(mv.landfall[0], mv.landfall[1]))) {
      const t = w.terr(mv.landfall[0], mv.landfall[1]);
      v += (t === T.FOREST || t === T.JUNGLE || t === T.GRASS ? (hungry ? 8 : 2) : 0) + (t === T.MOUNTAIN || t === T.HILLS || t === T.DESERT ? 4 : 0);
    }
  } else {
    const p = w.poi(...end), k = K(...end);
    if (p && !s.taken.has(k)) v += { wreck: 16, flotsam: s.ship.supplies < maxSupplies(s) - 2 ? 10 : 2, whale: 6, bottle: 9, kraken: -25 + s.up.hull * 7, whirl: 1 }[p] || 0;
    if (p === 'kraken' && s.taken.has(k)) v -= 25;
  }
  if (mv.stop === 'reef' && s.up.hull < 1) v -= 6;
  if (end[0] === s.ship.pos[0] && end[1] === s.ship.pos[1]) v -= 8;
  // supplies: head for a port when the margin gets thin
  const after = s.ship.supplies - 1;
  const port = adjacentPort(g, end);
  if (port) v += Math.min(30, s.ship.carry * .4) + (after < maxSupplies(s) / 2 ? 30 : 0);
  else {
    const np = nearestPort(g, end, g.near), d = np ? np.d : 0;
    const need = d / 2.4 + 2;
    if (after <= need) v -= 60 + d * 6;
    else if (after <= need + 3) v -= d * 2.5;
    if (after <= 0) v -= 200;
  }
  v -= c.crew * 4;
  return v;
}
function choose(g, dice) {
  let best = null; goal(g); g.near = portsNear(g);
  candidates(dice, g.s.ship.crew).forEach(c => { const v = evaluate(g, c); if (!best || v > best.v) best = Object.assign({ v }, c); });
  return best;
}
function autoBuy(g) {
  const s = g.s; let bought = [];
  for (let guard = 0; guard < 20; guard++) {
    // cheapest affordable upgrade, preferring hold and glass early
    const opts = UP.filter(k => s.up[k] < UP_MAX[k]).map(k => ({ k, c: costOf(k, s.up[k]) * (k === 'hull' ? 1.3 : k === 'crew' ? 1.15 : 1) })).sort((a, b) => a.c - b.c);
    if (!opts.length || !buy(g, opts[0].k)) break;
    bought.push(opts[0].k);
  }
  return bought;
}
const roll = (n = 3, R) => Array.from({ length: n }, () => 1 + Math.floor((R || Math.random)() * 6));

G.TI = { R3, DIRS, NB, K, UK, T, hdist, disk, isLandT, makeWorld, newGame, load, serialize, computeMove, playRound, choose, autoBuy, buy, departed,
  candidates, roll, wrap, upCost, costOf, diceCount, UP, UP_MAX, maxSupplies, maxCrew, sight, lookoutRad, pathSight, RANKS, adjacentPort, nearestPort, h32, genName };
})(typeof window !== 'undefined' ? window : globalThis);
