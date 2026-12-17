import { PORT_COUNT } from './geometry.js';

export const cellKey = (x, y) => `${x},${y}`;
export const portKey = (x, y, p) => `${x},${y}|${p}`;

export function makeBoard(cols, rows) {
  return {
    cols,
    rows,
    cells: new Map(),   // "x,y"    -> placed[]
    ports: new Map(),   // "x,y|p"  -> { cardId, armIdx, color, ownerId, kind }
    byId: new Map(),    // cardId   -> placed
    order: [],          // placement order, for rendering and undo
  };
}

export const cardsAt = (board, x, y) => board.cells.get(cellKey(x, y)) || [];
export const portAt = (board, x, y, p) => board.ports.get(portKey(x, y, p));
export const cellOccupied = (board, x, y) => board.cells.has(cellKey(x, y));

/**
 * `placed` carries board-space geometry: { id, kind, ownerId, color, x, y,
 * rot, flip, arms, cap, hole }. Ports are exclusive per cell, which is the
 * only thing keeping superposed cards legible.
 */
export function addCard(board, placed) {
  const key = cellKey(placed.x, placed.y);
  const stack = board.cells.get(key);
  if (stack) stack.push(placed);
  else board.cells.set(key, [placed]);
  board.byId.set(placed.id, placed);
  board.order.push(placed.id);

  const claim = (p, armIdx) => board.ports.set(portKey(placed.x, placed.y, p), {
    cardId: placed.id, armIdx, color: placed.color, ownerId: placed.ownerId, kind: placed.kind,
  });

  if (placed.kind === 'head') {
    for (let p = 0; p < PORT_COUNT; p++) claim(p, -1);
    return placed;
  }
  placed.arms.forEach((seg, i) => { claim(seg[0], i); claim(seg[1], i); });
  if (placed.cap != null) claim(placed.cap, -1);
  if (placed.hole != null) claim(placed.hole, -1);
  return placed;
}
