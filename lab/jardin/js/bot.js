// Bot jardinier : heuristiques simples, un coup à la fois.
import { FACES, WEATHERS, cur, cardTargets, height, topCard, plantValue, gardenScore, scoreGarden, afterMove, apply } from './engine.js?v=22';

const FACE_VALUE = { graine: 1, fanee: 0.5, branche: 2, feuille: 1.5, fleur: 2.5, fruit: 3.5, tournesol: 4.5 };
const WEATHER_GOOD = { arc: 4, soleil: 3, canicule: -1, pluie: 2, vent: 1, nuageux: 1, orage: 0, grele: -1, neige: -1, tempete: -2 };

const worth = (p, s) => gardenScore(p, s && s.rules).total;

function faceValue(p, c) {
  if (c.face === 'graine') {
    // une graine vaut cher tant qu'il reste des emplacements à remplir
    const free = p.garden.filter(x => !x).length;
    const seeds = p.hand.filter(x => x.face === 'graine').length;
    return seeds > free ? 0 : 3 + free;
  }
  return FACE_VALUE[c.face];
}

// Le meilleur coup « plante ». Émerger une nouvelle plante augmente le multiplicateur final,
// grandir avec un petit sommet prépare la plante, les gros sommets sont gardés pour la fin.
function bestPlay(s, p, opts) {
  const keep = opts.keep ?? 1.5;
  const endgame = s.deck.length <= s.players.length * 2 + 1 && s.season >= s.seasons;
  const plants = p.hand.filter(c => c.face !== 'graine');
  if (!plants.length) return null;
  const before = gardenScore(p, s.rules);
  let best = null, bestGain = -Infinity;
  for (const c of plants) {
    const mc = FACES[c.face].mult;
    for (const t of cardTargets(s, c)) {
      const pl = p.garden[t.slot];
      const h = !pl ? 0 : t.b ? pl.branch.stack.length : t.t === 'branch' ? 0 : height(pl);
      const fresh = t.t === 'sprout' || t.t === 'plant' || t.t === 'branch';
      // le jardin après le coup, évalué avec la vraie règle de score
      const g2 = p.garden.slice();
      g2[t.slot] = afterMove(pl, t, c);
      let gain = scoreGarden(g2, s.rules).total - before.total;
      if (!endgame) gain += h * 0.8 + (fresh ? (opts.branchBonus ?? 3) : 0) - mc * keep * (t.t === 'pollinate' ? 0 : 1);
      if (gain > bestGain) { bestGain = gain; best = { t: t.t, card: c.id, slot: t.slot, b: t.b || 0 }; }
    }
  }
  return best && bestGain > -3 ? best : null;
}

function forecastOrder(s) {
  const k = Math.min(3, s.deck.length - 1);
  const cards = s.deck.slice(1, 1 + k);
  const sorted = [...cards].sort((a, b) => WEATHER_GOOD[a.weather] - WEATHER_GOOD[b.weather]); // pire d'abord
  const mine = Math.min(s.players.length, k) - 1; // position approximative de mon prochain tour
  const best = sorted.pop();
  sorted.splice(mine, 0, best);
  return sorted.map(c => c.id);
}

function compostChoice(s, p) {
  if (p.hand.length < 2) return null;
  // 1) offensif : une météo-événement qui fait plus mal aux autres qu'à moi
  let best = null, bestGain = 2.5;
  for (const c of p.hand) {
    if (!WEATHERS[c.weather].event) continue;
    const sim = structuredClone(s);
    const before = sim.players.map(q => worth(q, sim));
    apply(sim, { t: 'compost', card: c.id });
    const loss = sim.players.map((q, i) => before[i] - worth(q, sim));
    const me = s.cur;
    const opp = Math.max(...loss.filter((_, i) => i !== me));
    const gain = opp - loss[me] - faceValue(p, c) * 0.5;
    if (gain > bestGain) { bestGain = gain; best = c; }
  }
  if (best) return best;
  // 2) utilitaire : je n'ai rien à faire, je m'offre une météo utile
  const A = s.turn.actions;
  if (A.grow || A.sprout || A.any || A.pollinate) return null;
  const cands = p.hand.filter(c => ['soleil', 'pluie', 'arc', 'orage'].includes(c.weather))
    .sort((a, b) => faceValue(p, a) - faceValue(p, b));
  for (const c of cands) {
    const sim = structuredClone(s);
    apply(sim, { t: 'compost', card: c.id });
    if (bestPlay(sim, cur(sim), {})) return c;
  }
  return null;
}

export function chooseDiscards(p, n) {
  return [...p.hand].sort((a, b) => faceValue(p, a) - faceValue(p, b)).slice(0, n).map(c => c.id);
}

export function botMove(s, opts = {}) {
  const p = cur(s), A = s.turn.actions;
  
  if (s.pendingDiscard) return { t: 'discard', cards: chooseDiscards(p, s.pendingDiscard) };
  if (A.forecast && s.deck.length > 1) return { t: 'forecast', order: forecastOrder(s) };
  // graines (sans trop en semer si c'est le seul coup du tour → bêcher)
  const seed = p.hand.find(c => c.face === 'graine');
  const free = p.garden.findIndex(x => !x);
  const bare = p.garden.filter(pl => pl && pl.stack.length === 0).length;
  if (seed && free >= 0 && (bare < 1 || s.turn.placed)) return { t: 'seed', card: seed.id, slot: free };
  const play = bestPlay(s, p, opts);
  if (play) return play;
  if (s.impose && !s.turn.composted) {
    const c = compostChoice(s, p);
    if (c) return { t: 'compost', card: c.id };
  }
  return { t: 'end' };
}
