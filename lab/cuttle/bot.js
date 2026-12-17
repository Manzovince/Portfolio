// IA du Cuttle : évaluation heuristique + déterminisation de l'information cachée.
import * as E from './engine.js';

// valeur d'une carte gardée en main, par rang
const HV = [0, 5, 6, 3, 3.5, 4, 3, 3, 4, 6, 5, 7, 5.5, 8];

export function evaluate(s, p) {
  if (s.winner === p) return 1e5;
  if (s.winner === 1 - p) return -1e5;
  if (s.winner === 'draw') return 0;
  const o = 1 - p;
  const md = Math.max(0, E.goal(s, p) - E.pts(s, p));
  const od = Math.max(0, E.goal(s, o) - E.pts(s, o));
  let v = 12 * (od - md);
  if (od <= 3) v -= 30; else if (od <= 6) v -= 12;
  if (md <= 3) v += 14;
  for (const c of s.hands[p]) v += 0.8 * HV[E.rank(c)];
  v -= 3.8 * s.hands[o].length;
  const q = E.queens(s, p).length, oq = E.queens(s, o).length;
  v += (q ? 7 : 0) + (q > 1 ? 3 : 0) - (oq ? 7 : 0) - (oq > 1 ? 3 : 0);
  if (E.hasGlasses(s, p)) v += 4;
  if (E.hasGlasses(s, o)) v -= 4;
  return v;
}

// joue les phases intermédiaires (contre, défausse, 3, 7) avec une politique gloutonne
function settle(s, depth = 2) {
  let guard = 30;
  while (s.winner === null && s.phase !== 'main' && guard--) {
    const A = E.legal(s), p = E.actor(s);
    let best = A[0];
    if (depth > 0 && A.length > 1) {
      let bv = -Infinity;
      for (const a of A) {
        const t = E.clone(s); E.apply(t, a); settle(t, depth - 1);
        const v = evaluate(t, p);
        if (v > bv) { bv = v; best = a; }
      }
    } else if (s.phase === 'discard') {
      best = A.reduce((m, a) => HV[E.rank(a.card)] < HV[E.rank(m.card)] ? a : m, A[0]);
    }
    E.apply(s, best);
  }
  return s;
}

// remplace l'information cachée par un tirage plausible
function determinize(s, p, rng) {
  const t = E.clone(s), o = 1 - p;
  if (E.hasGlasses(t, p)) { E.shuffle(t.deck, rng); return t; }
  const pool = E.shuffle(t.deck.concat(t.hands[o]), rng);
  t.hands[o] = pool.splice(0, t.hands[o].length);
  t.deck = pool;
  return t;
}

export const LEVELS = { facile: 'Facile', normal: 'Normal', difficile: 'Difficile' };

export function choose(s, level = 'normal', rng = Math.random) {
  const p = E.actor(s), A = E.legal(s);
  if (A.length === 1) return A[0];
  if (level === 'facile' && rng() < 0.4) {
    const nice = A.filter(a => a.type !== 'decline' || s.phase !== 'counter');
    return nice[Math.floor(rng() * nice.length)] || A[0];
  }
  if (level === 'difficile') return monteCarlo(s, p, A, rng);
  const samples = level === 'normal' ? 3 : 1;
  const worlds = Array.from({ length: samples }, () => determinize(s, p, rng));
  let best = A[0], bv = -Infinity;
  for (const a of A) {
    let tot = 0;
    for (const w of worlds) {
      let t = E.clone(w); E.apply(t, a); settle(t, 2);
      tot += evaluate(t, p);
    }
    const v = tot / samples + (level === 'facile' ? rng() * 20 : rng() * 0.5);
    if (v > bv) { bv = v; best = a; }
  }
  return best;
}

// ---------- difficile : Monte-Carlo à plat (parties simulées jusqu'au bout) ----------
function greedy(t, rng) {
  const A = E.legal(t), p = E.actor(t);
  if (A.length === 1) return A[0];
  let best = A[0], bv = -Infinity;
  for (const a of A) {
    const u = E.clone(t); E.apply(u, a); settle(u, 1);
    const v = evaluate(u, p) + rng() * 6;
    if (v > bv) { bv = v; best = a; }
  }
  return best;
}

function playout(t, p, rng) {
  let n = 0;
  while (t.winner === null && n++ < 80) E.apply(t, greedy(t, rng));
  if (t.winner === p) return 1;
  if (t.winner === 1 - p) return 0;
  if (t.winner === 'draw') return 0.5;
  return 1 / (1 + Math.exp(-evaluate(t, p) / 60));
}

function monteCarlo(s, p, A, rng) {
  const budget = +(globalThis.process?.env?.MC ?? 300);
  const R = Math.max(4, Math.round(budget / A.length));
  let best = A[0], bv = -Infinity;
  for (const a of A) {
    let tot = 0;
    for (let i = 0; i < R; i++) {
      const t = determinize(s, p, rng); E.apply(t, a);
      tot += playout(t, p, rng);
    }
    if (tot / R > bv) { bv = tot / R; best = a; }
  }
  return best;
}
