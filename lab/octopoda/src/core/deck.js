import { ARM_SHAPES, ARM_SHAPE_KEYS, ORIENTATIONS, orientPair } from './cards.js';
import { pickWeighted, shuffle, randInt } from './rng.js';

let nextId = 1;
export const resetCardIds = () => { nextId = 1; };
const newId = () => `c${nextId++}`;

const count = (v) => Math.max(0, Math.trunc(Number(v) || 0));
const randomOrientation = (rng) => ORIENTATIONS[randInt(rng, ORIENTATIONS.length)];

function randomArm(rng, mix) {
  const key = pickWeighted(rng, mix) || 'straight';
  const o = randomOrientation(rng);
  return { pair: orientPair(ARM_SHAPES[key].pair, o.rot, o.flip), shape: key };
}

const disjoint = (a, b) => !a.some((p) => b.includes(p));

/** Two arms of the same colour on one card, guaranteed not to share a port. */
function randomDoubleArm(rng, mix) {
  const first = randomArm(rng, mix);
  for (let attempt = 0; attempt < 24; attempt++) {
    const key = pickWeighted(rng, mix) || 'straight';
    for (const o of shuffle(rng, ORIENTATIONS)) {
      const pair = orientPair(ARM_SHAPES[key].pair, o.rot, o.flip);
      if (disjoint(first.pair, pair)) return { arms: [first.pair, pair], shapes: [first.shape, key] };
    }
  }
  return { arms: [[0, 5], [1, 4]], shapes: ['straight', 'straight'] };
}

/**
 * Two-arm cards have no count of their own per shape, so their arms follow the
 * same flavour as the single-arm cards: set sameEdge to 0 and no U-turns show
 * up inside two-arm cards either. Falls back to uniform if every count is 0.
 */
function shapeMix(deckCounts) {
  const mix = {};
  let total = 0;
  for (const key of ARM_SHAPE_KEYS) { mix[key] = count(deckCounts[key]); total += mix[key]; }
  if (total === 0) for (const key of ARM_SHAPE_KEYS) mix[key] = 1;
  return mix;
}

function makeCard(kind, owner, extra) {
  return { id: newId(), kind, ownerId: owner.id, color: owner.color, arms: [], cap: null, hole: null, ...extra };
}

/** How many cards `buildDeck` will produce for the given config. */
export function deckSize(config) {
  const c = config.deckCounts;
  let n = count(c.arm2) + count(c.cap) + count(c.hole);
  for (const key of ARM_SHAPE_KEYS) n += count(c[key]);
  if (config.items.mode === 'card') for (const t of config.items.types) n += count(t.count);
  return n;
}

/** An exact multiset of cards, shuffled. */
export function buildDeck(owner, config, rng) {
  const counts = config.deckCounts;
  const mix = shapeMix(counts);
  const cards = [];
  const add = (n, make) => { for (let i = 0; i < count(n); i++) cards.push(make()); };

  for (const key of ARM_SHAPE_KEYS) {
    add(counts[key], () => {
      const o = randomOrientation(rng);
      return makeCard('arm1', owner, { arms: [orientPair(ARM_SHAPES[key].pair, o.rot, o.flip)], shapes: [key] });
    });
  }
  add(counts.arm2, () => {
    const d = randomDoubleArm(rng, mix);
    return makeCard('arm2', owner, { arms: d.arms, shapes: d.shapes });
  });
  add(counts.cap, () => makeCard('cap', owner, { cap: 0 }));
  add(counts.hole, () => makeCard('hole', owner, { hole: 0 }));

  if (config.items.mode === 'card') {
    for (const type of config.items.types) add(type.count, () => makeCard('item', owner, { item: type }));
  }
  return shuffle(rng, cards);
}

/** The reserve a player starts with in token mode: exactly the item counts. */
export function buildTokenReserve(config) {
  const tokens = [];
  if (config.items.mode !== 'token') return tokens;
  for (const type of config.items.types) for (let i = 0; i < count(type.count); i++) tokens.push(type);
  return tokens;
}

export function makeHeadCard(owner) {
  return makeCard('head', owner, {});
}
