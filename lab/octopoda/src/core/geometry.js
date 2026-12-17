// Every card is a unit square with 8 ports - two per edge - numbered clockwise
// from the top-left slot. Two-per-edge is what lets the octopus head push two
// arms out of one side, and what forces players to superpose cards.
//
//         0     1
//      +-----------+
//    7 |           | 2
//      |           |
//    6 |           | 3
//      +-----------+
//         5     4

export const PORT_COUNT = 8;

/** Mirror across the vertical axis. */
export const MIRROR_X = [1, 0, 7, 6, 5, 4, 3, 2];

/** The port a given port docks against in the neighbouring cell. */
export const OPPOSITE = [5, 4, 7, 6, 1, 0, 3, 2];

/** Grid step taken when leaving through a port. */
export const PORT_DELTA = [[0, -1], [0, -1], [1, 0], [1, 0], [0, 1], [0, 1], [-1, 0], [-1, 0]];

/** 0=N 1=E 2=S 3=W */
export const EDGE_OF_PORT = [0, 0, 1, 1, 2, 2, 3, 3];

export const NEIGHBOUR_DELTAS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export const rotatePort = (p, rot) => (p + 2 * (rot & 3)) & 7;

/** Mirror first, then rotate - the order the UI applies them. */
export const transformPort = (p, rot, flip) => rotatePort(flip ? MIRROR_X[p] : p, rot);

/** Port anchor in card-local coordinates, at 1/3 and 2/3 of each edge. */
export function portPoint(p, size) {
  const u = size / 3;
  const v = (size * 2) / 3;
  switch (p) {
    case 0: return [u, 0];
    case 1: return [v, 0];
    case 2: return [size, u];
    case 3: return [size, v];
    case 4: return [v, size];
    case 5: return [u, size];
    case 6: return [0, v];
    default: return [0, u];
  }
}

/** Unit vector pointing from the port into the card. */
export function portNormal(p) {
  switch (EDGE_OF_PORT[p]) {
    case 0: return [0, 1];
    case 1: return [-1, 0];
    case 2: return [0, -1];
    default: return [1, 0];
  }
}

export const inBounds = (b, x, y) => x >= 0 && y >= 0 && x < b.cols && y < b.rows;
