// Cuttle à 2 joueurs — moteur de règles pur (navigateur + node).
// Carte = entier 0..51 : rang = (id>>2)+1 (1..13 ; 11 V, 12 D, 13 R), couleur = id&3 (0 < 1 < 2 < 3).

export const rank = id => (id >> 2) + 1;
export const suit = id => id & 3;
export const GOALS = [21, 14, 10, 5, 0];
export const HAND_LIMIT = 8;

export function shuffle(a, rng = Math.random) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function newGame({ first = 0, rng = Math.random } = {}) {
  const deck = shuffle([...Array(52).keys()], rng);
  const s = {
    deck, scrap: [], hands: [[], []],
    points: [],   // { card, orig, jacks: [{ id, by }] } — contrôlé par le dernier valet posé, sinon par orig
    effects: [],  // { card, owner } — 8 (lunettes), D, R
    turn: first, phase: 'main', pending: null, frozen: {},
    passes: 0, winner: null, turnNo: 0, events: [],
  };
  for (let i = 0; i < 6; i++) s.hands[first].push(s.deck.pop());
  for (let i = 0; i < 5; i++) s.hands[1 - first].push(s.deck.pop());
  return s;
}

export function clone(s) {
  return {
    deck: s.deck.slice(), scrap: s.scrap.slice(), hands: [s.hands[0].slice(), s.hands[1].slice()],
    points: s.points.map(e => ({ card: e.card, orig: e.orig, jacks: e.jacks.map(j => ({ id: j.id, by: j.by })) })),
    effects: s.effects.map(e => ({ card: e.card, owner: e.owner })),
    turn: s.turn, phase: s.phase, pending: s.pending ? JSON.parse(JSON.stringify(s.pending)) : null,
    frozen: { ...s.frozen }, passes: s.passes, winner: s.winner, turnNo: s.turnNo, events: [],
  };
}

// ---------- lectures ----------
export const controller = e => e.jacks.length ? e.jacks[e.jacks.length - 1].by : e.orig;
export const pts = (s, p) => s.points.reduce((t, e) => t + (controller(e) === p ? rank(e.card) : 0), 0);
export const kings = (s, p) => s.effects.filter(e => e.owner === p && rank(e.card) === 13).length;
export const goal = (s, p) => GOALS[Math.min(4, kings(s, p))];
export const queens = (s, p) => s.effects.filter(e => e.owner === p && rank(e.card) === 12).map(e => e.card);
export const hasGlasses = (s, p) => s.effects.some(e => e.owner === p && rank(e.card) === 8);
export const isFrozen = (s, c) => s.frozen[c] !== undefined && s.frozen[c] >= s.turnNo;

// Une Dame protège les autres cartes de son camp ; deux Dames se protègent mutuellement.
export function isProtected(s, owner, c) {
  const q = queens(s, owner);
  if (!q.length) return false;
  if (q.length === 1) return q[0] !== c;
  return true;
}

// permanents ciblables par un 2 (effets + valet du dessus de chaque tas contrôlé)
function permTargets(s, p) {
  const o = 1 - p, t = [];
  for (const e of s.effects) if (e.owner === o) t.push(e.card);
  for (const e of s.points) if (e.jacks.length && controller(e) === o) t.push(e.jacks[e.jacks.length - 1].id);
  return t.filter(c => !isProtected(s, o, c));
}
function pointTargets(s, p) {
  const o = 1 - p;
  return s.points.filter(e => controller(e) === o && !isProtected(s, o, e.card)).map(e => e.card);
}

export function actor(s) {
  if (s.winner !== null) return null;
  if (s.phase === 'counter') {
    const ch = s.pending.chain;
    return 1 - (ch.length ? ch[ch.length - 1].by : s.pending.by);
  }
  if (s.phase === 'discard') return 1 - s.turn;
  return s.turn;
}

function playsFor(s, p, c, A) {
  const r = rank(c), o = 1 - p;
  if (r <= 10) {
    A.push({ type: 'points', card: c });
    for (const e of s.points) {
      if (controller(e) !== o) continue;
      const er = rank(e.card);
      if (er < r || (er === r && suit(e.card) < suit(c))) A.push({ type: 'scuttle', card: c, target: e.card });
    }
  }
  switch (r) {
    case 1: if (s.points.length) A.push({ type: 'oneoff', card: c }); break;
    case 2: for (const t of permTargets(s, p)) A.push({ type: 'oneoff', card: c, target: t }); break;
    case 3: if (s.scrap.length) A.push({ type: 'oneoff', card: c }); break;
    case 4: if (s.hands[o].length) A.push({ type: 'oneoff', card: c }); break;
    case 5: if (s.deck.length) A.push({ type: 'oneoff', card: c }); break;
    case 6: if (s.effects.length || s.points.some(e => e.jacks.length)) A.push({ type: 'oneoff', card: c }); break;
    case 7: if (s.deck.length) A.push({ type: 'oneoff', card: c }); break;
    case 8: A.push({ type: 'effect', card: c }); break;
    case 9: for (const t of [...permTargets(s, p), ...pointTargets(s, p)]) A.push({ type: 'oneoff', card: c, target: t }); break;
    case 11: for (const t of pointTargets(s, p)) A.push({ type: 'jack', card: c, target: t }); break;
    case 12: case 13: A.push({ type: 'effect', card: c }); break;
  }
}

export function legal(s) {
  const p = actor(s);
  if (p === null) return [];
  const A = [];
  if (s.phase === 'counter') {
    A.push({ type: 'decline' });
    for (const c of s.hands[p]) if (rank(c) === 2 && !isFrozen(s, c)) A.push({ type: 'counter', card: c });
    return A;
  }
  if (s.phase === 'discard') { for (const c of s.hands[p]) A.push({ type: 'discard', card: c }); return A; }
  if (s.phase === 'pick3') { for (const c of s.scrap) A.push({ type: 'pick', card: c }); return A; }
  if (s.phase === 'seven') { playsFor(s, p, s.pending.revealed, A); return A; }
  if (s.deck.length && s.hands[p].length < HAND_LIMIT) A.push({ type: 'draw' });
  if (!s.deck.length) A.push({ type: 'pass' });
  for (const c of s.hands[p]) if (!isFrozen(s, c)) playsFor(s, p, c, A);
  if (!A.length) A.push({ type: 'pass' });
  return A;
}

// ---------- application ----------
function take(s, p, c) {
  if (s.phase === 'seven' && s.pending && s.pending.revealed === c) { s.pending = null; return; }
  const h = s.hands[p], i = h.indexOf(c);
  if (i < 0) throw new Error('carte absente de la main : ' + c);
  h.splice(i, 1);
}

function checkWin(s) {
  for (const p of [s.turn, 1 - s.turn]) {
    if (pts(s, p) >= goal(s, p)) { s.winner = p; s.events.push({ t: 'win', p }); return true; }
  }
  return false;
}

function endTurn(s, isPass = false) {
  if (!isPass) s.passes = 0;
  s.pending = null;
  if (checkWin(s)) { s.phase = 'over'; return; }
  s.turn = 1 - s.turn; s.turnNo++; s.phase = 'main';
  for (const k in s.frozen) if (s.frozen[k] < s.turnNo) delete s.frozen[k];
}

function removeTarget(s, id, toHand) {
  let i = s.effects.findIndex(e => e.card === id);
  if (i >= 0) {
    const e = s.effects.splice(i, 1)[0];
    if (toHand) { s.hands[e.owner].push(id); s.frozen[id] = s.turnNo + 1; } else s.scrap.push(id);
    return;
  }
  for (const e of s.points) {
    const j = e.jacks.findIndex(x => x.id === id);
    if (j >= 0) {
      const jk = e.jacks.splice(j, 1)[0];
      if (toHand) { s.hands[jk.by].push(id); s.frozen[id] = s.turnNo + 1; } else s.scrap.push(id);
      return;
    }
  }
  i = s.points.findIndex(e => e.card === id);
  if (i >= 0) {
    const e = s.points.splice(i, 1)[0];
    s.scrap.push(...e.jacks.map(x => x.id));
    s.hands[e.orig].push(id); s.frozen[id] = s.turnNo + 1;
  }
}

function resolve(s) {
  const P = s.pending, p = P.by, o = 1 - p;
  for (const c of P.chain) s.scrap.push(c.card);
  if (P.chain.length % 2) { s.scrap.push(P.card); s.events.push({ t: 'fizzle', p, card: P.card }); return endTurn(s); }
  const r = rank(P.card);
  s.events.push({ t: 'resolve', p, card: P.card, target: P.target });
  switch (r) {
    case 1:
      for (const e of s.points) s.scrap.push(e.card, ...e.jacks.map(j => j.id));
      s.points = []; break;
    case 2: removeTarget(s, P.target, false); break;
    case 3: s.phase = 'pick3'; s.pending = { card: P.card }; return;
    case 4: {
      s.scrap.push(P.card);
      const n = Math.min(2, s.hands[o].length);
      if (!n) return endTurn(s);
      s.phase = 'discard'; s.pending = { left: n }; return;
    }
    case 5: {
      let n = 0;
      while (n < 2 && s.deck.length && s.hands[p].length < HAND_LIMIT) { s.hands[p].push(s.deck.pop()); n++; }
      s.events.push({ t: 'draw', p, n }); break;
    }
    case 6:
      for (const e of s.effects) s.scrap.push(e.card);
      s.effects = [];
      for (const e of s.points) { s.scrap.push(...e.jacks.map(j => j.id)); e.jacks = []; }
      break;
    case 7: {
      s.scrap.push(P.card);
      if (!s.deck.length) return endTurn(s);
      const c = s.deck.pop();
      s.phase = 'seven'; s.pending = { revealed: c };
      s.events.push({ t: 'reveal', p, card: c });
      if (!legal(s).length) { s.scrap.push(c); s.events.push({ t: 'unplayable', p, card: c }); return endTurn(s); }
      return;
    }
    case 9: removeTarget(s, P.target, true); break;
  }
  s.scrap.push(P.card);
  return endTurn(s);
}

export function apply(s, a) {
  const p = actor(s);
  const ev = o => s.events.push({ p, ...o });
  switch (a.type) {
    case 'draw': s.hands[p].push(s.deck.pop()); ev({ t: 'draw', n: 1 }); return endTurn(s);
    case 'pass':
      s.passes++; ev({ t: 'pass' });
      if (s.passes >= 3) { s.winner = 'draw'; s.phase = 'over'; ev({ t: 'stalemate' }); return; }
      return endTurn(s, true);
    case 'points':
      take(s, p, a.card); s.points.push({ card: a.card, orig: p, jacks: [] });
      ev({ t: 'points', card: a.card }); return endTurn(s);
    case 'scuttle': {
      take(s, p, a.card);
      const e = s.points.splice(s.points.findIndex(x => x.card === a.target), 1)[0];
      s.scrap.push(a.card, e.card, ...e.jacks.map(j => j.id));
      ev({ t: 'scuttle', card: a.card, target: a.target }); return endTurn(s);
    }
    case 'effect':
      take(s, p, a.card); s.effects.push({ card: a.card, owner: p });
      ev({ t: 'effect', card: a.card }); return endTurn(s);
    case 'jack':
      take(s, p, a.card); s.points.find(x => x.card === a.target).jacks.push({ id: a.card, by: p });
      ev({ t: 'jack', card: a.card, target: a.target }); return endTurn(s);
    case 'oneoff':
      take(s, p, a.card);
      s.pending = { card: a.card, target: a.target ?? null, by: p, chain: [] };
      s.phase = 'counter';
      ev({ t: 'oneoff', card: a.card, target: a.target ?? null }); return;
    case 'counter':
      take(s, p, a.card); s.pending.chain.push({ card: a.card, by: p });
      ev({ t: 'counter', card: a.card }); return;
    case 'decline': return resolve(s);
    case 'pick': {
      s.scrap.splice(s.scrap.indexOf(a.card), 1);
      s.scrap.push(s.pending.card);
      s.hands[p].push(a.card);
      ev({ t: 'pick', card: a.card }); return endTurn(s);
    }
    case 'discard': {
      const h = s.hands[p]; h.splice(h.indexOf(a.card), 1); s.scrap.push(a.card);
      ev({ t: 'discard', card: a.card });
      s.pending.left--;
      if (s.pending.left <= 0 || !h.length) return endTurn(s);
      return;
    }
  }
  throw new Error('action inconnue ' + a.type);
}

// toutes les cartes, où qu'elles soient (contrôle d'intégrité)
export function allCards(s) {
  const out = [...s.deck, ...s.scrap, ...s.hands[0], ...s.hands[1], ...s.effects.map(e => e.card)];
  for (const e of s.points) out.push(e.card, ...e.jacks.map(j => j.id));
  const P = s.pending;
  if (P) {
    if (P.revealed !== undefined) out.push(P.revealed);
    if (s.phase === 'counter') out.push(P.card, ...P.chain.map(c => c.card));
    if (s.phase === 'pick3') out.push(P.card);
  }
  return out;
}
