import { transformPort } from './geometry.js';

/**
 * Canonical arm shapes. Every other arm on a card is one of these under some
 * rotation/mirror, so weighting these six keys is the same as weighting
 * "arm configurations".
 */
export const ARM_SHAPES = {
  straight:  { pair: [0, 5], label: 'Straight' },
  shift:     { pair: [0, 4], label: 'Offset' },
  turnMed:   { pair: [0, 2], label: 'Turn' },
  turnWide:  { pair: [0, 3], label: 'Wide turn' },
  turnTight: { pair: [1, 2], label: 'Tight turn' },
  sameEdge:  { pair: [0, 1], label: 'U-turn' },
};

export const ARM_SHAPE_KEYS = Object.keys(ARM_SHAPES);

export const ORIENTATIONS = (() => {
  const out = [];
  for (let rot = 0; rot < 4; rot++) for (const flip of [false, true]) out.push({ rot, flip });
  return out;
})();

export const orientPair = ([a, b], rot, flip) => [transformPort(a, rot, flip), transformPort(b, rot, flip)];

/**
 * Resolve a card's canonical geometry into board-space ports.
 * `arms` are through-arms, `cap` is a terminated tip, `hole` is an arm that
 * dives into a burrow and resurfaces at this card's partner.
 */
export function resolveCard(card, rot, flip) {
  const t = (p) => transformPort(p, rot, flip);
  const arms = (card.arms || []).map((seg) => [t(seg[0]), t(seg[1])]);
  const cap = card.cap == null ? null : t(card.cap);
  const hole = card.hole == null ? null : t(card.hole);
  const ports = [];
  for (const seg of arms) ports.push(seg[0], seg[1]);
  if (cap != null) ports.push(cap);
  if (hole != null) ports.push(hole);
  return { arms, cap, hole, ports };
}
