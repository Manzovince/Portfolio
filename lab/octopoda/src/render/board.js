import { el, n, alpha } from './svg.js';
import { cardBody } from './card.js';
import { itemGlyph } from './glyphs.js';
import { resolveCard } from '../core/cards.js';
import { cellKey } from '../core/board.js';

function backdrop(cols, rows, S) {
  const w = cols * S;
  const h = rows * S;
  let grid = '';
  for (let x = 0; x <= cols; x++) grid += el('line', { x1: n(x * S), y1: 0, x2: n(x * S), y2: n(h) });
  for (let y = 0; y <= rows; y++) grid += el('line', { x1: 0, y1: n(y * S), x2: n(w), y2: n(y * S) });

  return el('g', { class: 'backdrop' },
    el('rect', { x: 0, y: 0, width: n(w), height: n(h), rx: n(S * 0.2), fill: 'url(#sand)' })
    + el('g', { class: 'grid' }, grid));
}

function defs(S) {
  return el('defs', {},
    el('radialGradient', { id: 'sand', cx: '50%', cy: '38%', r: '78%' },
      el('stop', { offset: '0%', 'stop-color': '#f2e9d8' })
      + el('stop', { offset: '62%', 'stop-color': '#e7dcc6' })
      + el('stop', { offset: '100%', 'stop-color': '#d8caae' }))
    + el('filter', { id: 'soft', x: '-30%', y: '-30%', width: '160%', height: '160%' },
      el('feDropShadow', { dx: 0, dy: n(S * 0.03), stdDeviation: n(S * 0.05), 'flood-color': '#40584f', 'flood-opacity': '.16' })));
}

/** Faint dashed line joining the two halves of a burrow pair. */
function burrowLinks(game, S) {
  let out = '';
  const seen = new Set();
  for (const id of game.board.order) {
    const c = game.board.byId.get(id);
    if (c.kind !== 'hole' || !c.holePartnerId || seen.has(id)) continue;
    const other = game.board.byId.get(c.holePartnerId);
    if (!other) continue;
    seen.add(id); seen.add(other.id);
    out += el('path', {
      d: `M ${n(c.x * S + S / 2)} ${n(c.y * S + S / 2)} L ${n(other.x * S + S / 2)} ${n(other.y * S + S / 2)}`,
      fill: 'none', stroke: alpha(c.color, 0.42), 'stroke-width': n(S * 0.035),
      'stroke-dasharray': `${n(S * 0.09)} ${n(S * 0.12)}`, 'stroke-linecap': 'round',
    });
  }
  return el('g', { class: 'burrow-links' }, out);
}

function itemsLayer(game, S) {
  let out = '';
  const perCell = new Map();
  for (const [capCardId, entry] of game.items) {
    const cap = game.board.byId.get(capCardId);
    if (!cap) continue;
    const key = cellKey(cap.x, cap.y);
    const seat = perCell.get(key) || 0;
    perCell.set(key, seat + 1);

    // fan out slightly when more than one item shares a square
    const off = seat === 0 ? [0, 0] : [Math.cos(seat * 2.4) * S * 0.2, Math.sin(seat * 2.4) * S * 0.2];
    const cx = cap.x * S + S / 2 + off[0];
    const cy = cap.y * S + S / 2 + off[1];
    const owner = game.playerById(entry.ownerId);
    const ring = owner ? owner.color : '#3a534f';
    const bx = cx + S * 0.21;
    const by = cy + S * 0.21;

    out += el('g', { filter: 'url(#soft)' },
      el('circle', { cx: n(cx), cy: n(cy), r: n(S * 0.27), fill: 'rgba(253,249,241,.9)', stroke: alpha(ring, 0.7), 'stroke-width': n(S * 0.03) })
      + itemGlyph(entry.type.key, '#3a534f', cx, cy, S * 0.36)
      + el('circle', { cx: n(bx), cy: n(by), r: n(S * 0.125), fill: '#a87b28' })
      + el('text', {
        x: n(bx), y: n(by + S * 0.048), 'text-anchor': 'middle',
        class: 'mult', 'font-size': n(S * 0.135),
      }, `\u00d7${entry.type.multiplier}`));
  }
  return el('g', { class: 'items' }, out);
}

/**
 * @param {object} view
 *   { S, legal:Set<string>, hover:{x,y}|null, ghost:{card,rot,flip,ok}|null,
 *     tips:Array<{x,y,cardId}>, mode:'card'|'item' }
 */
export function renderBoard(game, view) {
  const S = view.S;
  const { cols, rows } = game.board;

  let cards = '';
  for (const id of game.board.order) {
    const c = game.board.byId.get(id);
    cards += el('g', { transform: `translate(${n(c.x * S)} ${n(c.y * S)})`, class: 'card' }, cardBody(c, S, {}));
  }

  let hints = '';
  if (view.mode === 'card' && view.legal) {
    for (const key of view.legal) {
      const [x, y] = key.split(',').map(Number);
      hints += el('rect', {
        x: n(x * S + S * 0.08), y: n(y * S + S * 0.08), width: n(S * 0.84), height: n(S * 0.84),
        rx: n(S * 0.1), fill: 'rgba(70,140,124,.09)', stroke: 'rgba(58,124,110,.42)',
        'stroke-width': n(S * 0.022), 'stroke-dasharray': `${n(S * 0.08)} ${n(S * 0.07)}`,
      });
    }
  }
  if (view.mode === 'item') {
    for (const t of view.tips || []) {
      hints += el('circle', {
        cx: n(t.x * S + S / 2), cy: n(t.y * S + S / 2), r: n(S * 0.33),
        fill: 'rgba(185,140,48,.14)', stroke: 'rgba(160,118,36,.6)', 'stroke-width': n(S * 0.028),
        'stroke-dasharray': `${n(S * 0.1)} ${n(S * 0.08)}`,
      });
    }
  }

  let ghost = '';
  if (view.ghost && view.hover) {
    const { card, rot, flip, ok } = view.ghost;
    const geo = resolveCard(card, rot, flip);
    ghost = el('g', {
      transform: `translate(${n(view.hover.x * S)} ${n(view.hover.y * S)})`,
      class: `ghost ${ok ? 'ok' : 'no'}`, opacity: ok ? 0.85 : 0.4,
    }, el('rect', {
      x: n(S * 0.05), y: n(S * 0.05), width: n(S * 0.9), height: n(S * 0.9), rx: n(S * 0.11),
      fill: ok ? 'rgba(96,164,140,.16)' : 'rgba(178,90,75,.14)',
      stroke: ok ? 'rgba(58,124,110,.8)' : 'rgba(178,90,75,.7)', 'stroke-width': n(S * 0.026),
    }) + cardBody({ ...card, ...geo }, S, { noFrame: true, blend: false }));
  }

  return defs(S)
    + backdrop(cols, rows, S)
    + el('g', { class: 'hints' }, hints)
    + burrowLinks(game, S)
    + el('g', { class: 'cards' }, cards)
    + itemsLayer(game, S)
    + ghost;
}
