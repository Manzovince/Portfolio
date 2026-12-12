// La pluie et le beau temps — moteur de jeu (pur, testable sous Node)

export const SLOTS = 4;      // emplacements du jardin
export const HAND = 5;       // main de départ
export const HAND_MAX = 7;   // main maximum en fin de tour
export const MAXH = 8;       // hauteur max d'une plante (nombre de cartes)

// Chaque carte plante = une tige (moitié basse) + un sommet (moitié haute).
// En posant une carte sur la précédente, on recouvre son sommet : seul le sommet du haut compte.
export const FACES = {
  graine:    { name: 'Graine',    emoji: '🌰', n: 12, text: 'Se pose à tout moment sur un emplacement vide.' },
  fanee:     { name: 'Fanée',     emoji: '🥀', n: 6,  mult: 0, text: 'Sommet ×0 : à recouvrir !' },
  feuille:   { name: 'Feuille',   emoji: '🍃', n: 14, mult: 1, text: 'Sommet ×1.' },
  fleur:     { name: 'Fleur',     emoji: '🌸', n: 16, mult: 2, text: 'Sommet ×2. Gèle avec la Neige.' },
  fruit:     { name: 'Fruit',     emoji: '🍎', n: 8,  mult: 3, text: 'Sommet ×3. Tombe avec la Grêle.' },
  tournesol: { name: 'Tournesol', emoji: '🌻', n: 4,  mult: 4, text: 'Sommet ×4. Rare.' },
};
export const isPlant = c => c.face !== 'graine';

export const WEATHERS = {
  soleil:   { name: 'Soleil',      emoji: '☀️', n: 16, event: false, text: 'Fais grandir 2 plantes : pose 1 carte sur chacune.' },
  pluie:    { name: 'Pluie',       emoji: '🌧️', n: 15, event: false, text: 'Plante : pose 1 carte sur chaque emplacement vide que tu veux.' },
  nuageux:  { name: 'Nuageux',     emoji: '☁️', n: 10,  event: false, text: 'Fais grandir 1 plante : pose 1 carte dessus.' },
  vent:     { name: 'Vent',        emoji: '💨', n: 6,  event: false, text: 'Fais grandir 1 plante, ou remplace une Fleur par un Fruit de ta main.' },
  arc:      { name: 'Arc-en-ciel', emoji: '🌈', n: 3,  event: false, text: '2 actions au choix : Soleil ou Pluie.' },
  canicule: { name: 'Canicule',    emoji: '🔥', n: 2,  event: true,  text: 'Une plante en Fleur fane : elle perd sa carte du haut.' },
  tempete:  { name: 'Tempête',     emoji: '🌪️', n: 2,  event: true,  text: 'La plus haute plante de chaque joueur perd sa carte du haut (le sommet d’en dessous réapparaît).' },
  orage:    { name: 'Orage',       emoji: '⛈️', n: 2,  event: true,  text: 'La foudre frappe ta plus haute plante (−2 cartes). Puis la Pluie : plante sur tes emplacements vides.' },
  neige:    { name: 'Neige',       emoji: '❄️', n: 2,  event: true,  text: 'Les sommets Fleur gèlent et tombent. Rien ne pousse, tu pioches 2.' },
  grele:    { name: 'Grêle',       emoji: '🧊', n: 2,  event: true,  text: 'Les sommets Fruit tombent.' },
};

// Variantes de règles (testées en simulation) : nuages et vent peuvent aussi faire grandir,
// les nuages peuvent perdre leurs prévisions.
// « Toutes les graines » : chaque graine ne reçoit qu'une carte, la limite réelle est le nombre de graines.
export const SPROUT_ALL = 99;

// seeds : true = règle actuelle (une graine démarre une plante). false = pas de graine :
//   start 'pluie'  → seule la Pluie (et l'Orage, l'Arc) pose une carte sur chaque emplacement vide
//   start 'action' → toute action de croissance peut aussi démarrer une plante
//   start 'libre'  → en plus, 1 plantation libre par tour
// seedCards : sans graine, ce que deviennent les 12 cartes Graine ('feuille', 'fanee'… ou 'retirer').
export const DEFAULT_RULES = { cloudGrow: true, windGrow: true, forecast: false, seeds: false, start: 'pluie', seedCards: 'feuille' }; // 2026-11-22, sans graine depuis le 2026-12-12

export function weatherText(w, rules = DEFAULT_RULES) {
  const r = { ...DEFAULT_RULES, ...rules };
  if (w === 'nuageux') {
    if (r.cloudGrow && r.forecast) return 'Fais grandir 1 plante. Regarde les 3 météos suivantes et réordonne-les.';
    if (!r.cloudGrow) return 'Prévisions : regarde les 3 météos suivantes et réordonne-les.';
  }
  if (r.seeds !== false && w === 'pluie') return 'Fais émerger tes plantes : pose 1 carte sur chaque graine que tu veux.';
  if (r.seeds !== false && w === 'orage') return 'La foudre frappe ta plus haute plante (−2 cartes). Puis la Pluie fait émerger tes graines.';
  if (w === 'vent' && !r.windGrow) return 'Pollinisation : remplace une Fleur par un Fruit de ta main.';
  return WEATHERS[w].text;
}

export function actionsFor(w, rules = DEFAULT_RULES) {
  const r = { ...DEFAULT_RULES, ...rules };
  const a = { grow: 0, sprout: 0, any: 0, pollinate: 0, forecast: 0 };
  if (w === 'soleil') a.grow = 2; // sur 2 plantes différentes
  if (w === 'pluie' || w === 'orage') a.sprout = SPROUT_ALL; // une carte sur chaque graine voulue
  if (w === 'arc') a.any = 2;
  if (w === 'vent') { a.pollinate = 1; if (r.windGrow) a.grow = 1; }
  if (w === 'nuageux') { a.forecast = r.forecast ? 1 : 0; if (r.cloudGrow) a.grow = 1; }
  return a;
}

// ---------- utilitaires ----------
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(arr, r) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Le dos est lié à la face : chaque météo cache surtout certains sommets… mais pas toujours.
// (lignes = météo du dos, valeurs = nombre de cartes de chaque face)
export const DECK = {
  soleil:   { fruit: 5, tournesol: 3, fanee: 3, fleur: 2, feuille: 3 },
  pluie:    { graine: 9, feuille: 4, fleur: 2 },
  nuageux:  { feuille: 6, graine: 2, fleur: 2 },
  vent:     { fleur: 4, fanee: 1, feuille: 1 },
  arc:      { tournesol: 1, fruit: 1, fleur: 1 },
  canicule: { fanee: 1, fruit: 1 },
  tempete:  { graine: 1, fanee: 1 },
  orage:    { fleur: 2 },
  neige:    { fleur: 2 },
  grele:    { fruit: 1, fleur: 1 },
};

// Composition réelle du paquet (les Graines deviennent des Feuilles quand on joue sans graine).
export function deckTable(rules = DEFAULT_RULES) {
  const out = {};
  for (const [w, faces] of Object.entries(DECK)) {
    out[w] = {};
    for (const [f, n] of Object.entries(faces)) {
      const g = f === 'graine' && rules.seeds === false ? (rules.seedCards === 'retirer' ? null : rules.seedCards || 'feuille') : f;
      if (g) out[w][g] = (out[w][g] || 0) + n;
    }
  }
  return out;
}
export function faceCounts(rules = DEFAULT_RULES) {
  const out = {};
  for (const faces of Object.values(deckTable(rules))) for (const [f, n] of Object.entries(faces)) out[f] = (out[f] || 0) + n;
  return out;
}

export function buildDeck(r, rules = DEFAULT_RULES) {
  const cards = [];
  for (const [w, faces] of Object.entries(DECK))
    for (const [f0, n] of Object.entries(faces)) {
      let f = f0;
      if (f === 'graine' && rules.seeds === false) { if (rules.seedCards === 'retirer') continue; f = rules.seedCards || 'feuille'; }
      for (let i = 0; i < n; i++) cards.push({ id: cards.length, face: f, weather: w });
    }
  return shuffle(cards, r);
}

export const cur = s => s.players[s.cur];
export const weather = s => s.deck[0]?.weather || null;
export const height = pl => pl.stack.length;
export const topCard = pl => pl.stack[pl.stack.length - 1];
export const plantValue = pl => (pl && pl.stack.length ? pl.stack.length * FACES[topCard(pl).face].mult : 0);
// Score d'un jardin : (somme des hauteur × multiplicateur) × nombre de plantes (graines seules exclues, en variante).
export function gardenScore(p) {
  const plants = p.garden.filter(pl => pl && pl.stack.length);
  const sum = plants.reduce((acc, pl) => acc + plantValue(pl), 0);
  return { sum, n: plants.length, total: sum * plants.length };
}

function log(s, txt, kind = 'info') { s.log.push({ txt, kind, n: s.log.length }); }

// ---------- partie ----------
export function newGame(players, seed = (Math.random() * 2 ** 31) | 0, opts = {}) {
  const r = rng(seed);
  const rules = { ...DEFAULT_RULES, ...(opts.rules || {}) };
  const deck = buildDeck(r, rules);
  const s = {
    ncards: deck.length,
    v: 1, seed, deck, discard: [],
    players: players.map(p => ({ name: p.name, bot: !!p.bot, hand: [], garden: Array(SLOTS).fill(null), })),
    cur: 0, turnNo: 1, turn: null, hitMode: opts.hitMode || 'tour', impose: !!opts.impose, rules, season: 1, seasons: players.length >= 3 ? 2 : 1, rngState: seed, log: [], over: false, pendingDiscard: 0, final: null,
  };
  for (let i = 0; i < HAND; i++) for (const p of s.players) p.hand.push(s.deck.shift());
  // Chacun commence avec au moins une graine : sinon on échange sa dernière carte avec la prochaine graine de la pioche.
  for (const p of s.players) {
    if (rules.seeds === false || p.hand.some(c => c.face === 'graine')) continue;
    const j = s.deck.findIndex(c => c.face === 'graine');
    if (j < 0) continue;
    [p.hand[HAND - 1], s.deck[j]] = [s.deck[j], p.hand[HAND - 1]];
  }
  log(s, 'La partie commence.', 'info');
  reveal(s);
  startTurn(s);
  return s;
}

function startTurn(s) {
  s.turn = { actions: actionsFor(weather(s), s.rules), placed: false, composted: false, grown: [], planted: false };
  log(s, `Au tour de ${cur(s).name}.`, 'turn');
  // mode « tour » : la météo-événement frappe le jardin du joueur qui la subit
  if (s.hitMode !== 'tous') applyEvent(s, [s.cur]);
}

function strip(s, pl, n) {
  let lost = 0;
  while (n-- > 0 && pl.stack.length) { s.discard.push(pl.stack.pop()); lost++; }
  pl.topAt = 0; // le sommet réapparu est ancien
  return lost;
}

// Une carte arrive sur le dessus de la pioche : les météos « événement » frappent tout le monde.
function reveal(s) {
  const c = s.deck[0];
  if (!c) return;
  const w = c.weather, W = WEATHERS[w];
  log(s, `${W.emoji} Météo : ${W.name}`, 'weather');
  if (W.event && s.hitMode === 'tous') applyEvent(s, s.players.map((_, i) => i));
}

// Applique une météo-événement aux jardins des joueurs ciblés.
function applyEvent(s, targets) {
  const w = weather(s), W = WEATHERS[w];
  if (!W || !W.event) return;
  const losses = s.players.map(() => 0);
  const each = fn => targets.forEach(pi => s.players[pi].garden.forEach(pl => { if (pl) losses[pi] += fn(pl); }));
  if (w === 'tempete') targets.forEach(pi => { const p = s.players[pi];
    // une seule plante par joueur : la plus haute (à égalité, celle qui vaut le plus)
    const pl = p.garden.filter(x => x && x.stack.length)
      .sort((x, y) => height(y) - height(x) || plantValue(y) - plantValue(x))[0];
    if (pl) losses[pi] += strip(s, pl, 1);
  });
  if (w === 'neige') each(pl => (pl.stack.length && topCard(pl).face === 'fleur' ? strip(s, pl, 1) : 0));
  if (w === 'grele') each(pl => (pl.stack.length && topCard(pl).face === 'fruit' ? strip(s, pl, 1) : 0));
  if (w === 'canicule') targets.forEach(pi => {
    // une seule plante en Fleur fane (la plus haute)
    const pl = s.players[pi].garden.filter(x => x && x.stack.length && topCard(x).face === 'fleur')
      .sort((x, y) => height(y) - height(x))[0];
    if (pl) losses[pi] += strip(s, pl, 1);
  });
  if (w === 'orage') {
    let maxH = 0;
    targets.forEach(pi => s.players[pi].garden.forEach(pl => { if (pl) maxH = Math.max(maxH, height(pl)); }));
    if (maxH > 0) each(pl => (height(pl) === maxH ? strip(s, pl, 2) : 0));
  }
  // sans graine, une plante qui perd toutes ses cartes disparaît
  if (s.rules.seeds === false) s.players.forEach(p => p.garden.forEach((pl, i) => { if (pl && !pl.seed && !pl.stack.length) p.garden[i] = null; }));
  const parts = targets.filter(i => losses[i]).map(i => `${s.players[i].name} −${losses[i]}`);
  log(s, `${W.emoji} ${W.name} ! ${parts.length ? parts.join(', ') : 'aucun dégât'}`, 'event');
}

// Cibles possibles pour une carte de la main du joueur actif.
export function cardTargets(s, card) {
  const p = cur(s), A = s.turn.actions, out = [];
  if (!card || s.over || s.pendingDiscard) return out;
  const noSeed = s.rules.seeds === false;
  p.garden.forEach((pl, i) => {
    if (card.face === 'graine') { if (!pl) out.push({ slot: i, t: 'seed' }); return; }
    if (!pl) {
      if (!noSeed) return;
      const st = s.rules.start;
      if (A.sprout || A.any || (st === 'action' && A.grow) || (st === 'libre' && !s.turn.planted)) out.push({ slot: i, t: 'plant' });
      return;
    }
    if (pl.stack.length === 0) {
      if (A.sprout || A.any) out.push({ slot: i, t: 'sprout' });
      return;
    }
    if (card.face === 'fruit' && A.pollinate && topCard(pl).face === 'fleur') { out.push({ slot: i, t: 'pollinate' }); return; }
    // sous le Soleil, chaque plante ne grandit qu'une fois par tour
    const once = weather(s) === 'soleil' && (s.turn.grown || []).includes(i) && !A.any;
    if ((A.grow || A.any) && !once && pl.stack.length < MAXH) out.push({ slot: i, t: 'grow' });
  });
  return out;
}

export function drawCount(s) {
  return !s.turn.placed || weather(s) === 'neige' ? 2 : 1;
}

function consume(A, k) { if (A[k] > 0) A[k]--; else A.any--; }

export function apply(s, m) {
  if (s.over || !m) return false;
  const p = cur(s), A = s.turn.actions;
  if (s.pendingDiscard) {
    if (m.t !== 'discard' || !Array.isArray(m.cards) || m.cards.length !== s.pendingDiscard) return false;
    if (!m.cards.every(id => p.hand.some(c => c.id === id))) return false;
    for (const id of m.cards) { const i = p.hand.findIndex(c => c.id === id); s.discard.push(p.hand.splice(i, 1)[0]); }
    log(s, `${p.name} défausse ${m.cards.length} carte(s).`);
    s.pendingDiscard = 0;
    nextPlayer(s);
    return true;
  }
  switch (m.t) {
    case 'plant': {
      const card = p.hand.find(c => c.id === m.card);
      if (!card || !cardTargets(s, card).some(x => x.slot === m.slot && x.t === 'plant')) return false;
      p.hand.splice(p.hand.indexOf(card), 1);
      p.garden[m.slot] = { seed: null, stack: [card], topAt: s.turnNo };
      // ce qui paie la plantation : la Pluie, puis l'Arc, puis une croissance, sinon la plantation libre
      if (A.sprout) A.sprout--; else if (A.any) A.any--; else if (s.rules.start === 'action' && A.grow) A.grow--; else s.turn.planted = true;
      s.turn.placed = true;
      log(s, `${p.name} plante ${FACES[card.face].emoji}.`);
      return true;
    }
    case 'seed': case 'sprout': case 'grow': case 'pollinate': {
      const card = p.hand.find(c => c.id === m.card);
      if (!card || !cardTargets(s, card).some(x => x.slot === m.slot && x.t === m.t)) return false;
      p.hand.splice(p.hand.indexOf(card), 1);
      const F = FACES[card.face];
      if (m.t === 'seed') {
        p.garden[m.slot] = { seed: card, stack: [], topAt: 0 };
        log(s, `${p.name} plante une graine.`);
      } else {
        const pl = p.garden[m.slot];
        if (m.t === 'pollinate') {
          s.discard.push(pl.stack.pop());
          pl.stack.push(card); A.pollinate--; pl.topAt = s.turnNo;
          if (weather(s) === 'vent') A.grow = 0; // le Vent : polliniser OU grandir
          log(s, `${p.name} pollinise : 🌸 → 🍎`);
        } else {
          pl.stack.push(card);
          consume(A, m.t);
          if (m.t === 'grow') (s.turn.grown ||= []).push(m.slot);
          if (weather(s) === 'vent' && m.t === 'grow') A.pollinate = 0;
          pl.topAt = s.turnNo;
          log(s, `${p.name} ${m.t === 'sprout' ? 'fait émerger' : 'fait grandir'} une plante → ${F.emoji} hauteur ${pl.stack.length}.`);
        }
      }
      s.turn.placed = true;
      return true;
    }
    case 'compost': {
      if (!s.impose || s.turn.composted) return false; // « imposer la météo » désactivé par défaut
      const i = p.hand.findIndex(c => c.id === m.card);
      if (i < 0) return false;
      const card = p.hand.splice(i, 1)[0];
      s.deck.unshift(card);
      s.turn.composted = true;
      log(s, `${p.name} impose la météo !`, 'info');
      reveal(s);
      s.turn.actions = actionsFor(card.weather, s.rules);
      return true;
    }
    case 'forecast': {
      if (!A.forecast) return false;
      const k = Math.min(3, s.deck.length - 1);
      const ids = s.deck.slice(1, 1 + k).map(c => c.id);
      if (!Array.isArray(m.order) || m.order.length !== k || !ids.every(id => m.order.includes(id))) return false;
      const reordered = m.order.map(id => s.deck.find(c => c.id === id));
      s.deck.splice(1, k, ...reordered);
      A.forecast = 0;
      log(s, `${p.name} consulte les prévisions.`);
      return true;
    }
    case 'end': endTurn(s); return true;
  }
  return false;
}

function endTurn(s) {
  const p = cur(s);
  const n = drawCount(s);
  let drawn = 0;
  for (let i = 0; i < n; i++) {
    const idx = s.turn.composted && s.deck.length > 1 ? 1 : 0;
    if (!s.deck.length) break;
    const [c] = s.deck.splice(idx, 1);
    p.hand.push(c); drawn++;
    if (idx === 0) reveal(s);
  }
  log(s, `${p.name} pioche ${drawn} carte${drawn > 1 ? 's' : ''}.`);
  if (p.hand.length > HAND_MAX) { s.pendingDiscard = p.hand.length - HAND_MAX; return; }
  nextPlayer(s);
}

function nextPlayer(s) {
  if (!s.deck.length && s.season < s.seasons && s.discard.length) {
    // nouvelle saison : la défausse est mélangée et devient la pioche
    s.season++;
    const r = rng(s.seed + s.season * 7919);
    s.deck = shuffle(s.discard.splice(0), r);
    log(s, `🍂 Saison ${s.season} : la défausse redevient la pioche.`, 'event');
    s.cur = (s.cur + 1) % s.players.length;
    s.turnNo++;
    reveal(s);
    startTurn(s);
    return;
  }
  if (!s.deck.length) { finish(s); return; }
  s.cur = (s.cur + 1) % s.players.length;
  s.turnNo++;
  startTurn(s);
}

function finish(s) {
  s.over = true;
  s.final = s.players.map((p, i) => {
    const g = gardenScore(p);
    return { i, name: p.name, sum: g.sum, n: g.n, total: g.total };
  }).sort((a, b) => b.total - a.total || b.n - a.n);
  log(s, `Fin de partie ! ${s.final[0].name} gagne avec ${s.final[0].total} pts.`, 'event');
}

// Nombre total de cartes (contrôle d'intégrité).
export function countCards(s) {
  let n = s.deck.length + s.discard.length;
  for (const p of s.players) {
    n += p.hand.length;
    for (const pl of p.garden) if (pl) n += (pl.seed ? 1 : 0) + pl.stack.length;
  }
  return n;
}
