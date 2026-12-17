import { OPPOSITE, PORT_DELTA, inBounds } from './geometry.js';
import { portAt, portKey, cellKey } from './board.js';

/**
 * Walk one tentacle outward from a head port.
 *
 * status:
 *   'capped'  - ends on a tentacle tip          (scores)
 *   'closed'  - runs back into a head port      (scores, consumes two ports)
 *   'open'    - ends on a free arm end
 *   'burrow'  - dives into a hole with no pair yet
 *   'offgrid' - points off the table
 *   'cyclic'  - safety valve, should not happen
 *
 * A "loop" is the tentacle re-entering a cell it already passes through, i.e.
 * curling back over a card placed earlier in the same arm.
 */
export function traceArm(board, head, headPort) {
  const cells = [];
  const seen = new Set();
  const guard = new Set();
  let loops = 0;

  const visit = (x, y) => {
    const k = cellKey(x, y);
    if (seen.has(k)) loops++;
    else seen.add(k);
  };

  const done = (status, extra = {}) => ({ status, cells, length: cells.length, loops, ...extra });

  let x = head.x;
  let y = head.y;
  let port = headPort;

  for (let steps = 0; steps < 4096; steps++) {
    const [dx, dy] = PORT_DELTA[port];
    const nx = x + dx;
    const ny = y + dy;
    if (!inBounds(board, nx, ny)) return done('offgrid');

    const occ = portAt(board, nx, ny, OPPOSITE[port]);
    if (!occ) return done('open', { end: { x: nx, y: ny, port: OPPOSITE[port] } });

    const card = board.byId.get(occ.cardId);
    if (card.kind === 'head') {
      return done('closed', { endHead: { x: nx, y: ny, port: OPPOSITE[port], ownerId: card.ownerId } });
    }

    visit(nx, ny);
    cells.push({ x: nx, y: ny, cardId: card.id });

    if (card.kind === 'cap') return done('capped', { tip: { x: nx, y: ny, cardId: card.id } });

    if (card.kind === 'hole') {
      const partner = card.holePartnerId ? board.byId.get(card.holePartnerId) : null;
      if (!partner) return done('burrow', { burrow: { x: nx, y: ny, cardId: card.id } });
      visit(partner.x, partner.y);
      cells.push({ x: partner.x, y: partner.y, cardId: partner.id });
      x = partner.x;
      y = partner.y;
      port = partner.hole;
    } else {
      const seg = card.arms[occ.armIdx];
      const other = seg[0] === OPPOSITE[port] ? seg[1] : seg[0];
      x = nx;
      y = ny;
      port = other;
    }

    const g = portKey(x, y, port);
    if (guard.has(g)) return done('cyclic');
    guard.add(g);
  }
  return done('cyclic');
}

/** All eight tentacles of one head, deduplicated across closed arms. */
export function traceOctopus(board, head) {
  const arms = [];
  const consumed = new Set();
  for (let p = 0; p < 8; p++) {
    if (consumed.has(p)) continue;
    const t = traceArm(board, head, p);
    consumed.add(p);
    if (t.status === 'closed' && t.endHead.x === head.x && t.endHead.y === head.y) {
      consumed.add(t.endHead.port);
      t.portsUsed = 2;
    } else {
      t.portsUsed = 1;
    }
    t.startPort = p;
    arms.push(t);
  }
  return arms;
}
