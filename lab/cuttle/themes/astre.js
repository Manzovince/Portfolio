// Thème « Céleste » — faces de nuit ; du plus petit au plus grand astre : comète < lune < planète < soleil.
// Cartes 1–10 : une constellation de N astres. Figures : V Éclipse, D Orbite, R Zénith.
import { f, TAU, CX, CY, LABELS, rng, makeFace } from './common.js';

export const id = 'astre';
export const name = 'Céleste';
export const suitNames = ['Comète', 'Lune', 'Planète', 'Soleil'];
export const colors = ['#7cc6e8', '#d9dcea', '#c18cf2', '#f2b33d'];
export const textColors = ['#2f86b0', '#6b7088', '#8a4fc4', '#c98a10'];
export const figureNames = { 11: 'Éclipse', 12: 'Orbite', 13: 'Zénith' };
export const labels = LABELS;
export const orderNote = 'du plus petit au plus grand astre';

const NIGHT = '#19203b', INK = '#ece6d2';
const T = { paper: NIGHT, edge: '#0d1226', ink: INK, colors, font: `'Didot','Bodoni 72','Bodoni MT','Georgia',serif`, figureNames };

export function glyph(su, cx, cy, r, c) {
  if (su === 0) { // comète : tête + chevelure
    const hx = cx + 0.38 * r, hy = cy - 0.38 * r, hr = 0.4 * r, k = Math.SQRT1_2;
    return `<polygon points="${f(hx + hr * k)},${f(hy + hr * k)} ${f(hx - hr * k)},${f(hy - hr * k)} ${f(cx - 0.98 * r)},${f(cy + 0.98 * r)}" fill="${c}" fill-opacity=".5"/>`
      + `<circle cx="${f(hx)}" cy="${f(hy)}" r="${f(hr)}" fill="${c}"/>`;
  }
  if (su === 1) { // croissant
    return `<path d="M${f(cx + 0.25 * r)} ${f(cy - 0.88 * r)} A${f(0.92 * r)} ${f(0.92 * r)} 0 1 0 ${f(cx + 0.25 * r)} ${f(cy + 0.88 * r)} A${f(0.7 * r)} ${f(0.7 * r)} 0 1 1 ${f(cx + 0.25 * r)} ${f(cy - 0.88 * r)} Z" fill="${c}"/>`;
  }
  if (su === 2) { // planète à anneau
    const tr = `rotate(-22 ${f(cx)} ${f(cy)})`, w = f(0.13 * r);
    return `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(r)}" ry="${f(0.3 * r)}" fill="none" stroke="${c}" stroke-width="${w}" transform="${tr}"/>`
      + `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(0.55 * r)}" fill="${c}"/>`
      + `<path d="M${f(cx - r)} ${f(cy)} A${f(r)} ${f(0.3 * r)} 0 0 0 ${f(cx + r)} ${f(cy)}" fill="none" stroke="${c}" stroke-width="${w}" transform="${tr}"/>`;
  }
  let rays = ''; // soleil
  for (let i = 0; i < 8; i++) { const a = i * TAU / 8; rays += `<line x1="${f(cx + 0.64 * r * Math.cos(a))}" y1="${f(cy + 0.64 * r * Math.sin(a))}" x2="${f(cx + 0.98 * r * Math.cos(a))}" y2="${f(cy + 0.98 * r * Math.sin(a))}"/>`; }
  return `<g stroke="${c}" stroke-width="${f(0.14 * r)}" stroke-linecap="round">${rays}</g><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(0.46 * r)}" fill="${c}"/>`;
}
T.glyph = glyph;

export const mini = su => glyph(su, 0, 0, 10, textColors[su]);

// ciel de fond, propre à chaque carte
T.decor = id => {
  const R = rng(id * 31 + 7);
  let s = '';
  for (let i = 0; i < 34; i++) s += `<circle cx="${f(14 + R() * 222)}" cy="${f(14 + R() * 245)}" r="${f(0.5 + R() * 1.1)}" fill="${INK}" fill-opacity="${f(0.2 + R() * 0.5)}"/>`;
  return s;
};

function constellation(n, seed) {
  const sz = n === 1 ? 44 : n <= 3 ? 26 : n <= 6 ? 21 : 17;
  const R = rng(seed), pts = [];
  let tries = 0;
  while (pts.length < n && tries++ < 4000) {
    const p = [52 + R() * 146, 84 + R() * 154];
    if (pts.every(q => Math.hypot(p[0] - q[0], p[1] - q[1]) > sz * 2.3)) pts.push(p);
  }
  // relie au plus proche voisin non visité
  const order = [pts[0]], left = pts.slice(1);
  while (left.length) {
    const a = order[order.length - 1];
    let bi = 0; left.forEach((q, i) => { if (Math.hypot(q[0] - a[0], q[1] - a[1]) < Math.hypot(left[bi][0] - a[0], left[bi][1] - a[1])) bi = i; });
    order.push(left.splice(bi, 1)[0]);
  }
  return { sz, order };
}

T.art = (n, su, c, id) => {
  if (n === 1) return `<circle cx="${CX}" cy="${CY}" r="72" fill="none" stroke="${INK}" stroke-opacity=".25" stroke-width="1" stroke-dasharray="2 6"/>` + glyph(su, CX, CY, 44, c);
  const { sz, order } = constellation(n, n * 13 + (id & 3) * 101);
  const path = order.map((p, i) => (i ? 'L' : 'M') + f(p[0]) + ' ' + f(p[1])).join(' ');
  return `<path d="${path}" fill="none" stroke="${INK}" stroke-opacity=".35" stroke-width="1.2"/>`
    + order.map(p => `<circle cx="${f(p[0])}" cy="${f(p[1])}" r="${f(sz * 0.95)}" fill="${NIGHT}"/>` + glyph(su, p[0], p[1], sz, c)).join('');
};

T.figure = (r, su, c) => {
  if (r === 11) { // Éclipse : un disque vole la lumière de l'astre
    let corona = '';
    for (let i = 0; i < 36; i++) { const a = i * TAU / 36, L = 70 + (i % 3) * 9; corona += `<line x1="${f(CX + 62 * Math.cos(a))}" y1="${f(CY + 62 * Math.sin(a))}" x2="${f(CX + L * Math.cos(a))}" y2="${f(CY + L * Math.sin(a))}"/>`; }
    return `<g stroke="${c}" stroke-opacity=".7" stroke-width="1.6">${corona}</g>`
      + `<circle cx="${CX}" cy="${CY}" r="58" fill="${c}"/>`
      + `<circle cx="${CX + 14}" cy="${CY - 8}" r="54" fill="${NIGHT}"/>`
      + glyph(su, CX + 14, CY - 8, 12, c);
  }
  if (r === 12) { // Orbite : satellites gardiens
    let s = '';
    [[-25, 86, 30], [35, 80, 26], [90, 70, 24]].forEach(([rot, rx, ry], i) => {
      s += `<ellipse cx="${CX}" cy="${CY}" rx="${rx}" ry="${ry}" fill="none" stroke="${INK}" stroke-opacity=".5" stroke-width="1.4" transform="rotate(${rot} ${CX} ${CY})"/>`;
      const a = [0.6, 2.4, 4.2][i], x = CX + rx * Math.cos(a), y = CY + ry * Math.sin(a);
      s += `<circle cx="${f(x)}" cy="${f(y)}" r="6" fill="${c}" transform="rotate(${rot} ${CX} ${CY})"/>`;
    });
    return s + glyph(su, CX, CY, 30, c);
  }
  // Zénith : l'astre au sommet de sa course
  return `<path d="M20 250 A140 60 0 0 1 230 250" fill="none" stroke="${INK}" stroke-opacity=".4" stroke-width="1.5"/>`
    + `<path d="M34 238 Q125 20 216 238" fill="none" stroke="${c}" stroke-opacity=".7" stroke-width="2" stroke-dasharray="3 7"/>`
    + `<line x1="${CX}" y1="80" x2="${CX}" y2="238" stroke="${INK}" stroke-opacity=".2" stroke-width="1"/>`
    + `<circle cx="${CX}" cy="128" r="46" fill="${c}" fill-opacity=".12"/>`
    + glyph(su, CX, 128, 36, c);
};

export const face = makeFace(T);

export function back() {
  const R = rng(99);
  let stars = '';
  for (let i = 0; i < 90; i++) stars += `<circle cx="${f(16 + R() * 218)}" cy="${f(16 + R() * 318)}" r="${f(0.5 + R() * 1.3)}" fill="${INK}" fill-opacity="${f(0.2 + R() * 0.6)}"/>`;
  const ring = [0, 1, 2, 3].map(su => { const a = -Math.PI / 2 + su * TAU / 4; return glyph(su, 125 + 52 * Math.cos(a), 175 + 52 * Math.sin(a), 13, colors[su]); }).join('');
  return `<svg viewBox="0 0 250 350" xmlns="http://www.w3.org/2000/svg">`
    + `<rect x="1.5" y="1.5" width="247" height="347" rx="16" fill="#121831" stroke="#080c1c" stroke-width="3"/>` + stars
    + `<rect x="13" y="13" width="224" height="324" rx="10" fill="none" stroke="${INK}" stroke-opacity=".3" stroke-width="1.5"/>`
    + `<circle cx="125" cy="175" r="52" fill="none" stroke="${INK}" stroke-opacity=".45" stroke-width="1.2"/>`
    + `<circle cx="125" cy="175" r="76" fill="none" stroke="${INK}" stroke-opacity=".25" stroke-width="1" stroke-dasharray="2 5"/>`
    + ring + `<circle cx="125" cy="175" r="5" fill="${INK}"/></svg>`;
}

export const tableCss = { '--table': '#dcdde6', '--table-line': 'rgba(25,32,59,.06)', '--ink': '#1d2236', '--paper': '#f4f2ea' };
