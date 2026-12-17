import { el, n, esc, poly, polar } from './svg.js';
import { ZONES } from '../data/zones.js';
import { K } from '../core/state.js';
import { cap, distance } from '../core/nav.js';
import { portee } from '../core/scan.js';
import { SYSTEMES, OUTILS } from '../config.js';
import { BY_ID } from '../data/species.js';

const W = 1000, H = 640;
const PAD = { l: 108, r: 76, t: 64, b: 78 };
const px = (x) => PAD.l + (x / 100) * (W - PAD.l - PAD.r);
const py = (y) => PAD.t + (y / 100) * (H - PAD.t - PAD.b);

/**
 * L'écran de bord. Tout est tracé à plat : ce que l'unité sait, elle le montre ;
 * ce qu'elle ignore n'existe simplement pas sur la vitre.
 */
export function dessineCarte(s, { sweep = 0 } = {}) {
  const z = ZONES[s.zone];
  const ici = z.nodes.find((x) => x.id === s.node);
  const vus = z.nodes.filter((x) => s.vus[K(z.id, x.id)]);
  const out = [];

  out.push(defs());
  out.push(el('rect', { x: 0, y: 0, width: W, height: H, fill: 'var(--bg)' }));
  out.push(el('rect', { x: PAD.l - 26, y: PAD.t - 26, width: W - PAD.l - PAD.r + 52,
    height: H - PAD.t - PAD.b + 52, fill: 'url(#grain)' }));

  out.push(reglette(z, vus));
  out.push(cadre(z));

  if (sweep > 0) out.push(balayage(ici, sweep, portee(s)));

  // arêtes connues
  for (const [a, b] of z.edges) {
    const na = z.nodes.find((x) => x.id === a), nb = z.nodes.find((x) => x.id === b);
    if (!s.vus[K(z.id, a)] || !s.vus[K(z.id, b)]) continue;
    const passe = a === s.node || b === s.node;
    out.push(el('line', {
      x1: n(px(na.x)), y1: n(py(na.y)), x2: n(px(nb.x)), y2: n(py(nb.y)),
      stroke: passe ? 'var(--dim)' : 'var(--line)', 'stroke-width': passe ? 1.4 : 1,
      'stroke-dasharray': passe ? null : '2 4',
    }));
  }

  // rayon de cap + trait vers la cible
  out.push(rayonCap(s, ici));
  if (s.cible) {
    const t = z.nodes.find((x) => x.id === s.cible);
    if (t) out.push(el('line', {
      x1: n(px(ici.x)), y1: n(py(ici.y)), x2: n(px(t.x)), y2: n(py(t.y)),
      stroke: 'var(--hot)', 'stroke-width': 1, 'stroke-dasharray': '5 4', opacity: .8,
    }));
  }

  for (const nd of vus) out.push(dessineNoeud(s, z, nd, ici));
  out.push(entete(s, z, ici, vus.length));
  return out.join('');
}

const defs = () => el('defs', {},
  el('pattern', { id: 'grain', width: 22, height: 22, patternUnits: 'userSpaceOnUse' },
    el('circle', { cx: 1, cy: 1, r: .7, fill: 'var(--line)', opacity: .55 })) +
  el('radialGradient', { id: 'sweep' },
    el('stop', { offset: '0%', 'stop-color': 'var(--hot)', 'stop-opacity': .30 }) +
    el('stop', { offset: '70%', 'stop-color': 'var(--hot)', 'stop-opacity': .06 }) +
    el('stop', { offset: '100%', 'stop-color': 'var(--hot)', 'stop-opacity': 0 })));

function cadre(z) {
  const x = PAD.l - 26, y = PAD.t - 26;
  const w = W - PAD.l - PAD.r + 52, h = H - PAD.t - PAD.b + 52;
  const c = 14, g = [];
  for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]])
    g.push(el('path', { d: `M ${cx} ${cy + sy * c} L ${cx} ${cy} L ${cx + sx * c} ${cy}`,
      stroke: 'var(--dim)', 'stroke-width': 1, fill: 'none' }));
  return g.join('');
}

/** Réglette de profondeur : un cran par nœud connu, à sa hauteur réelle. */
function reglette(z, vus) {
  const g = [el('line', { x1: PAD.l - 44, y1: PAD.t - 20, x2: PAD.l - 44, y2: H - PAD.b + 20,
    stroke: 'var(--line)', 'stroke-width': 1 })];
  const suffixe = z.mesure === 'altitude' ? '' : '';
  const signe = (v) => (z.mesure === 'altitude' ? (v >= 0 ? '+' : '−') + Math.abs(v) : '−' + v);
  const pris = [];
  for (const nd of [...vus].sort((a, b) => a.y - b.y)) {
    const y = py(nd.y);
    if (pris.some((p) => Math.abs(p - y) < 15)) continue;
    pris.push(y);
    g.push(el('line', { x1: PAD.l - 50, y1: n(y), x2: PAD.l - 38, y2: n(y), stroke: 'var(--dim)', 'stroke-width': 1 }));
    g.push(el('text', { x: PAD.l - 56, y: n(y + 3.5), 'text-anchor': 'end',
      fill: 'var(--dim)', 'font-family': 'var(--mono)', 'font-size': 10 }, esc(signe(nd.z) + ' m' + suffixe)));
  }
  g.push(el('text', { x: PAD.l - 56, y: PAD.t - 34, 'text-anchor': 'end', fill: 'var(--dim)',
    'font-family': 'var(--mono)', 'font-size': 8, 'letter-spacing': 1.6 },
    esc(z.mesure === 'altitude' ? 'ALTITUDE' : 'PROFONDEUR')));
  return g.join('');
}

function entete(s, z, ici, nbVus) {
  const g = [];
  g.push(el('text', { x: PAD.l - 26, y: 34, fill: 'var(--dim)', 'font-family': 'var(--mono)',
    'font-size': 9, 'letter-spacing': 2 }, esc(z.sous.toUpperCase())));
  g.push(el('text', { x: W - PAD.r + 26, y: 34, 'text-anchor': 'end', fill: 'var(--dim)',
    'font-family': 'var(--mono)', 'font-size': 9, 'letter-spacing': 2 },
    esc(`${nbVus}/${z.nodes.length} RÉFLECTEURS · PORTÉE ${portee(s)}`)));
  return g.join('');
}

function balayage(ici, t, rad) {
  const r = (rad / 100) * (W - PAD.l - PAD.r) * t;
  return el('circle', { cx: n(px(ici.x)), cy: n(py(ici.y)), r: n(r), fill: 'url(#sweep)',
    stroke: 'var(--hot)', 'stroke-width': 1, opacity: n(1 - t * 0.75) });
}

function rayonCap(s, ici) {
  const [x2, y2] = polar(px(ici.x), py(ici.y), 300, s.cap);
  return el('line', { x1: n(px(ici.x)), y1: n(py(ici.y)), x2: n(x2), y2: n(y2),
    stroke: 'var(--cool)', 'stroke-width': 1, opacity: .5, 'stroke-dasharray': '1 5' });
}

function dessineNoeud(s, z, nd, ici) {
  const x = px(nd.x), y = py(nd.y);
  const est = nd.id === s.node;
  const cible = nd.id === s.cible;
  const visite = !!s.visites[K(z.id, nd.id)];
  const verrouille = (nd.requis && !s.systemes[nd.requis]) ||
                     (nd.verrou && !s.flags['ouvert:' + K(z.id, nd.id)]);
  const g = [];

  if (est) {
    g.push(el('circle', { cx: n(x), cy: n(y), r: 21, fill: 'none', stroke: 'var(--hot)',
      'stroke-width': 1, opacity: .35 }, el('animate', {
        attributeName: 'r', values: '15;27;15', dur: '3.4s', repeatCount: 'indefinite' })));
    g.push(el('circle', { cx: n(x), cy: n(y), r: 13, fill: 'none', stroke: 'var(--hot)', 'stroke-width': 1 }));
  }
  if (cible && !est) {
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]])
      g.push(el('path', { d: `M ${n(x + sx * 17)} ${n(y + sy * 10)} L ${n(x + sx * 17)} ${n(y + sy * 17)} L ${n(x + sx * 10)} ${n(y + sy * 17)}`,
        stroke: 'var(--hot)', 'stroke-width': 1.4, fill: 'none' }));
  }

  const teinte = est ? 'var(--hot)' : visite ? 'var(--ink)' : 'var(--dim)';
  const plein = est ? 'var(--hot)' : visite ? 'color-mix(in srgb, var(--ink) 22%, transparent)' : 'none';

  if (nd.lien) {
    g.push(el('polygon', { points: poly(x, y, 8.5, 4), fill: plein, stroke: teinte, 'stroke-width': 1.4 }));
    g.push(el('polygon', { points: poly(x, y, 4, 4), fill: teinte, opacity: .8 }));
  } else if (nd.relais) {
    g.push(el('circle', { cx: n(x), cy: n(y), r: 9, fill: plein, stroke: teinte, 'stroke-width': 1.4 }));
    g.push(el('circle', { cx: n(x), cy: n(y), r: 3.4, fill: teinte }));
  } else {
    g.push(el('polygon', { points: poly(x, y, 9, 3), fill: plein, stroke: teinte, 'stroke-width': 1.4 }));
  }

  if (verrouille)
    g.push(el('line', { x1: n(x - 12), y1: n(y + 12), x2: n(x + 12), y2: n(y - 12),
      stroke: 'var(--bad)', 'stroke-width': 1.4 }));
  if (nd.sombre && !s.flags['eclaire:' + K(z.id, nd.id)])
    g.push(el('circle', { cx: n(x), cy: n(y), r: 15, fill: 'none', stroke: 'var(--dim)',
      'stroke-width': 1, 'stroke-dasharray': '2 3', opacity: .7 }));

  // signatures : de petits cercles en orbite, pleins une fois prélevés
  const sig = nd.sig ? nd.sig.filter((sg) => s.sigVues[sg.id]) : [];
  sig.forEach((sg, i) => {
    const [sx, sy] = polar(x, y, 18, -40 + i * 34);
    const pris = !!s.sigPris[sg.id];
    g.push(el('circle', { cx: n(sx), cy: n(sy), r: 3.4,
      fill: pris ? 'var(--dim)' : 'var(--cool)', stroke: 'var(--cool)', 'stroke-width': 1,
      opacity: pris ? .45 : 1 }));
  });

  const nom = visite || est ? nd.nom : '·  ·  ·';
  g.push(el('text', { x: n(x), y: n(y + 26), 'text-anchor': 'middle',
    fill: est ? 'var(--hot)' : visite ? 'var(--ink)' : 'var(--dim)',
    'font-family': 'var(--mono)', 'font-size': 10, 'letter-spacing': .4 }, esc(nom)));

  return el('g', { class: 'nd', 'data-node': nd.id, style: 'cursor:pointer' },
    el('circle', { cx: n(x), cy: n(y), r: 24, fill: 'transparent' }) + g.join(''));
}

/* ---------------------------------------------------------------- le cadran */

export function dessineCadran(s, bearing, verrouille) {
  const cx = 70, cy = 70, R = 54;
  const g = [];
  g.push(el('circle', { cx, cy, r: R, fill: 'none', stroke: 'var(--line)', 'stroke-width': 1 }));
  g.push(el('circle', { cx, cy, r: R - 9, fill: 'none', stroke: 'var(--line)', 'stroke-width': 1, opacity: .5 }));

  for (let d = 0; d < 360; d += 15) {
    const long = d % 45 === 0;
    const [x1, y1] = polar(cx, cy, R, d);
    const [x2, y2] = polar(cx, cy, R - (long ? 9 : 5), d);
    g.push(el('line', { x1: n(x1), y1: n(y1), x2: n(x2), y2: n(y2),
      stroke: long ? 'var(--dim)' : 'var(--line)', 'stroke-width': 1 }));
  }
  [['N', 0], ['E', 90], ['S', 180], ['O', 270]].forEach(([l, d]) => {
    const [tx, ty] = polar(cx, cy, R - 19, d);
    g.push(el('text', { x: n(tx), y: n(ty + 3.5), 'text-anchor': 'middle', fill: 'var(--dim)',
      'font-family': 'var(--mono)', 'font-size': 9 }, l));
  });

  if (bearing !== null) {
    const [bx, by] = polar(cx, cy, R + 6, bearing);
    const [bx2, by2] = polar(cx, cy, R - 13, bearing);
    g.push(el('line', { x1: n(bx), y1: n(by), x2: n(bx2), y2: n(by2),
      stroke: 'var(--hot)', 'stroke-width': 2 }));
  }

  const [nx, ny] = polar(cx, cy, R - 15, s.cap);
  const [tx1, ty1] = polar(cx, cy, 7, s.cap + 90);
  const [tx2, ty2] = polar(cx, cy, 7, s.cap - 90);
  g.push(el('polygon', { points: `${n(nx)},${n(ny)} ${n(tx1)},${n(ty1)} ${n(tx2)},${n(ty2)}`,
    fill: verrouille ? 'var(--hot)' : 'var(--cool)' }));
  g.push(el('circle', { cx, cy, r: 3, fill: 'var(--bg)', stroke: 'var(--dim)', 'stroke-width': 1 }));

  g.push(el('text', { x: cx, y: cy + 34, 'text-anchor': 'middle',
    fill: verrouille ? 'var(--hot)' : 'var(--ink)',
    'font-family': 'var(--mono)', 'font-size': 13, 'letter-spacing': 1 },
    esc(String(Math.round(s.cap)).padStart(3, '0') + '°')));
  g.push(el('text', { x: cx, y: cy + 46, 'text-anchor': 'middle',
    fill: verrouille ? 'var(--hot)' : 'var(--dim)',
    'font-family': 'var(--mono)', 'font-size': 7, 'letter-spacing': 2 },
    bearing === null ? 'LIBRE' : verrouille ? 'ALIGNÉ' : 'ÉCART ' + Math.round(Math.abs(((s.cap - bearing + 540) % 360) - 180)) + '°'));
  return g.join('');
}

export { px, py, W, H };
