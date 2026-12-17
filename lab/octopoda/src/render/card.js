import { portPoint, portNormal, EDGE_OF_PORT, PORT_COUNT } from '../core/geometry.js';
import { resolveCard } from '../core/cards.js';
import { el, n, alpha } from './svg.js';
import { itemGlyph } from './glyphs.js';

const P = (p, S) => portPoint(p, S);

/** A through-arm: cubic curve pulled inward along both port normals. */
export function armD(a, b, S) {
  const A = P(a, S);
  const B = P(b, S);
  const NA = portNormal(a);
  const NB = portNormal(b);
  const k = S * (EDGE_OF_PORT[a] === EDGE_OF_PORT[b] ? 0.64 : 0.44);
  return `M ${n(A[0])} ${n(A[1])} C ${n(A[0] + NA[0] * k)} ${n(A[1] + NA[1] * k)} `
       + `${n(B[0] + NB[0] * k)} ${n(B[1] + NB[1] * k)} ${n(B[0])} ${n(B[1])}`;
}

/** A tentacle tip: curls toward the middle and stops. */
export function capD(a, S) {
  const A = P(a, S);
  const N = portNormal(a);
  const T = [-N[1], N[0]];
  const tip = [S / 2 + T[0] * S * 0.17 + N[0] * S * 0.06, S / 2 + T[1] * S * 0.17 + N[1] * S * 0.06];
  const c1 = [A[0] + N[0] * S * 0.42, A[1] + N[1] * S * 0.42];
  const c2 = [tip[0] - N[0] * S * 0.06 - T[0] * S * 0.26, tip[1] - N[1] * S * 0.06 - T[1] * S * 0.26];
  return { d: `M ${n(A[0])} ${n(A[1])} C ${n(c1[0])} ${n(c1[1])} ${n(c2[0])} ${n(c2[1])} ${n(tip[0])} ${n(tip[1])}`, tip };
}

/** A burrow: the arm dives into a hole in the middle of the card. */
export function holeD(a, S) {
  const A = P(a, S);
  const N = portNormal(a);
  const c = [S / 2, S / 2];
  const r = S * 0.2;
  const end = [c[0] - N[0] * r, c[1] - N[1] * r];
  const k = S * 0.3;
  return {
    d: `M ${n(A[0])} ${n(A[1])} C ${n(A[0] + N[0] * k)} ${n(A[1] + N[1] * k)} `
     + `${n(end[0] - N[0] * k * 0.55)} ${n(end[1] - N[1] * k * 0.55)} ${n(end[0])} ${n(end[1])}`,
    c, r,
  };
}

const armStroke = (color, S, extra = {}) => ({
  fill: 'none', stroke: color, 'stroke-width': n(S * 0.125),
  'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra,
});

function frame(S, opts) {
  return el('rect', {
    x: n(S * 0.03), y: n(S * 0.03), width: n(S * 0.94), height: n(S * 0.94), rx: n(S * 0.11),
    fill: opts.frameFill ?? 'rgba(255,255,255,.26)',
    stroke: opts.frameStroke ?? 'rgba(58,86,84,.28)',
    'stroke-width': n(S * 0.018),
  });
}

/** The octopus head: body, eyes, and eight stubs reaching the eight ports. */
function headBody(S, color) {
  const c = S / 2;
  const rx = S * 0.215;
  const ry = S * 0.2;
  let stubs = '';
  for (let p = 0; p < PORT_COUNT; p++) {
    const A = P(p, S);
    const N = portNormal(p);
    const T = [-N[1], N[0]];
    const bend = (p % 2 === 0 ? 1 : -1) * S * 0.07;
    const end = [c - N[0] * rx * 0.95, c - N[1] * ry * 0.95];
    const c1 = [A[0] + N[0] * S * 0.2 + T[0] * bend, A[1] + N[1] * S * 0.2 + T[1] * bend];
    const c2 = [end[0] - N[0] * S * 0.1 + T[0] * bend * 0.6, end[1] - N[1] * S * 0.1 + T[1] * bend * 0.6];
    stubs += el('path', { d: `M ${n(A[0])} ${n(A[1])} C ${n(c1[0])} ${n(c1[1])} ${n(c2[0])} ${n(c2[1])} ${n(end[0])} ${n(end[1])}`, ...armStroke(color, S) });
  }
  const eye = (dx) => el('circle', { cx: n(c + dx), cy: n(c - S * 0.03), r: n(S * 0.028), fill: 'rgba(255,255,255,.9)' })
    + el('circle', { cx: n(c + dx), cy: n(c - S * 0.03), r: n(S * 0.014), fill: 'rgba(30,50,48,.9)' });
  return stubs
    + el('ellipse', { cx: n(c), cy: n(c), rx: n(rx), ry: n(ry), fill: color, opacity: '.92' })
    + eye(-S * 0.075) + eye(S * 0.075);
}

/**
 * Draw one placed card in card-local coordinates.
 * `opts.blend` turns on multiply blending so superposed arms darken where
 * they overlap - which is what makes the transparency read as transparency.
 */
export function cardBody(card, S, opts = {}) {
  const color = opts.color ?? card.color;
  const blend = opts.blend === false ? '' : 'mix-blend-mode:multiply';
  const style = blend ? { style: blend } : {};
  let out = opts.noFrame ? '' : frame(S, opts);

  if (card.kind === 'head') return out + headBody(S, color);

  if (card.kind === 'item') {
    return out + itemGlyph(card.item.key, color, S / 2, S / 2, S * 0.5);
  }

  for (const seg of card.arms || []) {
    out += el('path', { d: armD(seg[0], seg[1], S), ...armStroke(color, S), ...style });
  }

  if (card.cap != null) {
    const { d, tip } = capD(card.cap, S);
    out += el('path', { d, ...armStroke(color, S), ...style });
    out += el('circle', { cx: n(tip[0]), cy: n(tip[1]), r: n(S * 0.055), fill: color, ...style });
  }

  if (card.hole != null) {
    const { d, c, r } = holeD(card.hole, S);
    out += el('path', { d, ...armStroke(color, S), ...style });
    out += el('ellipse', { cx: n(c[0]), cy: n(c[1]), rx: n(r), ry: n(r * 0.82), fill: 'rgba(38,58,60,.78)' });
    out += el('ellipse', {
      cx: n(c[0]), cy: n(c[1]), rx: n(r), ry: n(r * 0.82), fill: 'none',
      stroke: color, 'stroke-width': n(S * 0.045),
      'stroke-dasharray': card.holePartnerId ? null : `${n(S * 0.07)} ${n(S * 0.06)}`,
    });
  }
  return out;
}

/** Standalone card thumbnail used by the hand tray. */
export function cardThumb(card, rot, flip, S, opts = {}) {
  const geo = card.kind === 'item' ? { arms: [], cap: null, hole: null } : resolveCard(card, rot, flip);
  const shown = { ...card, ...geo };
  return el('svg', {
    viewBox: `0 0 ${S} ${S}`, width: S, height: S, class: opts.class || 'thumb',
    xmlns: 'http://www.w3.org/2000/svg',
  }, el('rect', {
    x: 0, y: 0, width: S, height: S, rx: n(S * 0.12),
    fill: alpha(card.color, 0.06), stroke: alpha(card.color, 0.3), 'stroke-width': n(S * 0.02),
  }) + cardBody(shown, S, { ...opts, noFrame: true, blend: false }));
}
