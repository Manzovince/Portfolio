import { resolveCard } from './cards.js';
import { OPPOSITE, PORT_DELTA, NEIGHBOUR_DELTAS, inBounds } from './geometry.js';
import { portAt, cellOccupied } from './board.js';

/**
 * A hole card placed while its owner already has an unpaired burrow open is a
 * surfacing point: it skips adjacency and connection entirely.
 */
export const isSurfacingHole = (card, config, unpairedHoleId) =>
  card.kind === 'hole' && config.rules.holeExitAnywhere && !!unpairedHoleId;

/**
 * @returns {{ok:boolean, reason?:string, connections?:number, surfacing?:boolean}}
 */
export function evaluatePlacement(board, card, rot, flip, x, y, config, unpairedHoleId) {
  if (!inBounds(board, x, y)) return { ok: false, reason: 'Off the table' };
  if (card.kind === 'item') return { ok: false, reason: 'Items are placed on a tentacle tip' };

  const geo = resolveCard(card, rot, flip);
  if (!geo.ports.length) return { ok: false, reason: 'Nothing to connect' };

  for (const p of geo.ports) {
    if (portAt(board, x, y, p)) return { ok: false, reason: 'A card here already uses that slot' };
  }

  const surfacing = isSurfacingHole(card, config, unpairedHoleId);
  let connections = 0;

  for (const p of geo.ports) {
    const [dx, dy] = PORT_DELTA[p];
    const nx = x + dx;
    const ny = y + dy;
    if (!inBounds(board, nx, ny)) {
      if (!config.rules.allowOffBoardEnds) return { ok: false, reason: 'An arm would run off the table' };
      continue;
    }
    const occ = portAt(board, nx, ny, OPPOSITE[p]);
    if (!occ) continue;
    if (config.rules.strictColorMatch && occ.color !== card.color) {
      return { ok: false, reason: 'That arm belongs to another octopus' };
    }
    connections++;
  }

  if (!surfacing) {
    if (config.rules.requireConnection && connections === 0) {
      return { ok: false, reason: 'Must extend one of your open arms' };
    }
    if (config.rules.requireAdjacency && !touchesTangle(board, x, y)) {
      return { ok: false, reason: 'Must be placed next to a card already on the table' };
    }
  }

  return { ok: true, connections, surfacing };
}

function touchesTangle(board, x, y) {
  if (cellOccupied(board, x, y)) return true;
  return NEIGHBOUR_DELTAS.some(([dx, dy]) => cellOccupied(board, x + dx, y + dy));
}

/** Legal cells for one specific orientation - cheap enough to run on hover. */
export function legalCells(board, card, rot, flip, config, unpairedHoleId) {
  const out = [];
  for (let y = 0; y < board.rows; y++) {
    for (let x = 0; x < board.cols; x++) {
      const r = evaluatePlacement(board, card, rot, flip, x, y, config, unpairedHoleId);
      if (r.ok) out.push({ x, y, surfacing: r.surfacing });
    }
  }
  return out;
}

/** Does this card have any legal placement at all, in any orientation? */
export function hasAnyPlacement(board, card, config, unpairedHoleId) {
  for (let rot = 0; rot < 4; rot++) {
    for (const flip of [false, true]) {
      for (let y = 0; y < board.rows; y++) {
        for (let x = 0; x < board.cols; x++) {
          if (evaluatePlacement(board, card, rot, flip, x, y, config, unpairedHoleId).ok) return true;
        }
      }
    }
  }
  return false;
}
