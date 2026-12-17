// Thème « Marin » — du rivage vers le large : coquillage < étoile de mer < poisson < baleine.
// Cartes 1–10 : un banc qui ondule sur la houle. Figures : V Corsaire, D Phare, R Gouvernail.
import { f, TAU, CX, CY, LABELS, rowPositions, rowSize, makeFace } from './common.js';

export const id = 'mer';
export const name = 'Marin';
export const suitNames = ['Coquillage', 'Étoile de mer', 'Poisson', 'Baleine'];
export const colors = ['#e0694f', '#e59a2f', '#1f9187', '#1d3a5c'];
export const textColors = colors;
export const figureNames = { 11: 'Corsaire', 12: 'Phare', 13: 'Gouvernail' };
export const labels = LABELS;
export const orderNote = 'du rivage vers le large';

const PAPER = '#f3f0e6', INK = '#1b2f40';
const T = { paper: PAPER, edge: '#d5d9d2', ink: INK, colors, font: `'Avenir Next','Avenir','Trebuchet MS',system-ui,sans-serif`, figureNames };

export function glyph(su, cx, cy, r, c) {
  if (su === 0) { // coquille Saint-Jacques
    const b = cy + 0.82 * r, top = cy - 0.15 * r;
    let ribs = '';
    for (let i = 1; i < 6; i++) {
      const a = Math.PI + i * Math.PI / 6;
      ribs += `<line x1="${f(cx)}" y1="${f(b)}" x2="${f(cx + 0.92 * r * Math.cos(a))}" y2="${f(top + 0.92 * r * Math.sin(a))}"/>`;
    }
    return `<path d="M${f(cx - 0.18 * r)} ${f(b)} L${f(cx - 0.95 * r)} ${f(top)} A${f(0.95 * r)} ${f(0.95 * r)} 0 0 1 ${f(cx + 0.95 * r)} ${f(top)} L${f(cx + 0.18 * r)} ${f(b)} Z" fill="${c}"/>`
      + `<g stroke="#fff" stroke-opacity=".45" stroke-width="${f(Math.max(0.8, r * 0.07))}">${ribs}</g>`;
  }
  if (su === 1) { // étoile de mer
    const p = [];
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * TAU / 10, R = i % 2 ? 0.4 * r : 1.0 * r; p.push(f(cx + R * Math.cos(a)) + ',' + f(cy + 0.06 * r + R * Math.sin(a))); }
    return `<polygon points="${p.join(' ')}" fill="${c}" stroke="${c}" stroke-width="${f(r * 0.16)}" stroke-linejoin="round"/>`;
  }
  if (su === 2) { // poisson
    return `<ellipse cx="${f(cx - 0.15 * r)}" cy="${f(cy)}" rx="${f(0.68 * r)}" ry="${f(0.42 * r)}" fill="${c}"/>`
      + `<polygon points="${f(cx + 0.4 * r)},${f(cy)} ${f(cx + 0.98 * r)},${f(cy - 0.45 * r)} ${f(cx + 0.98 * r)},${f(cy + 0.45 * r)}" fill="${c}"/>`
      + `<circle cx="${f(cx - 0.5 * r)}" cy="${f(cy - 0.08 * r)}" r="${f(0.09 * r)}" fill="#fff" fill-opacity=".85"/>`;
  }
  // queue de baleine
  const P = (x, y) => `${f(cx + x * r)} ${f(cy + y * r)}`;
  return `<path d="M${P(-0.12, 0.95)} L${P(-0.1, 0.15)} C${P(-0.4, 0.05)} ${P(-0.85, -0.15)} ${P(-1, -0.65)} C${P(-0.6, -0.45)} ${P(-0.25, -0.42)} ${P(0, -0.15)} C${P(0.25, -0.42)} ${P(0.6, -0.45)} ${P(1, -0.65)} C${P(0.85, -0.15)} ${P(0.4, 0.05)} ${P(0.1, 0.15)} L${P(0.12, 0.95)} Z" fill="${c}"/>`;
}
T.glyph = glyph;

export const mini = su => glyph(su, 0, 0, 10, colors[su]);

function waves(y0, n = 3, op = 0.18) {
  let s = '';
  for (let k = 0; k < n; k++) {
    const y = y0 + k * 9;
    let d = `M14 ${y}`;
    for (let x = 14; x < 236; x += 24) d += ` q6 -5 12 0 t12 0`;
    s += `<path d="${d}" fill="none" stroke="${INK}" stroke-opacity="${op - k * 0.04}" stroke-width="1.4"/>`;
  }
  return s;
}

T.art = (n, su, c) => {
  if (n === 1) return waves(214, 3) + glyph(su, CX, CY - 6, 46, c);
  const sz = rowSize(n);
  const pos = rowPositions(n, { top: 98, bottom: 228 });
  let s = '';
  // la houle : une ligne ondulée sous chaque rangée
  const rows = [...new Set(pos.map(p => p[1]))];
  for (const y of rows) s += `<path d="M20 ${f(y + sz + 4)} ${Array.from({ length: 9 }, () => 'q6.5 -5 13 0 t13 0').join(' ')}" fill="none" stroke="${INK}" stroke-opacity=".14" stroke-width="1.4"/>`;
  for (const [x, y, i] of pos) s += glyph(su, x + (i % 2 ? 9 : -9), y + Math.sin(x / 22) * 5, sz, c);
  return s;
};

T.figure = (r, su, c) => {
  if (r === 11) { // Corsaire : voilier, pavillon noir
    return waves(222, 3, .22)
      + `<path d="M62 196 H188 L170 220 H80 Z" fill="${INK}"/>`
      + `<line x1="125" y1="196" x2="125" y2="78" stroke="${INK}" stroke-width="3"/>`
      + `<path d="M128 84 L128 188 L180 188 Z" fill="${c}"/>`
      + `<path d="M122 96 L122 188 L74 188 Z" fill="${c}" fill-opacity=".55"/>`
      + `<path d="M125 64 h24 l-6 6 l6 6 h-24 Z" fill="${INK}"/>`
      + glyph(su, 134, 70, 4.5, PAPER);
  }
  if (r === 12) { // Phare : tour rayée, faisceaux
    let stripes = '';
    for (let i = 0; i < 4; i++) { const y = 128 + i * 24; const w0 = 18 + i * 3.2, w1 = 18 + (i + 0.5) * 3.2; stripes += `<path d="M${125 - w0} ${y} H${125 + w0} L${125 + w1} ${y + 12} H${125 - w1} Z" fill="${c}"/>`; }
    return `<path d="M125 102 L28 74 L28 112 Z" fill="${c}" fill-opacity=".16"/><path d="M125 102 L222 74 L222 112 Z" fill="${c}" fill-opacity=".16"/>`
      + `<path d="M107 124 H143 L156 224 H94 Z" fill="${PAPER}" stroke="${INK}" stroke-width="2.5"/>` + stripes
      + `<rect x="111" y="94" width="28" height="28" fill="${INK}"/><rect x="116" y="99" width="18" height="18" fill="${c}"/>`
      + `<path d="M106 94 L125 78 L144 94 Z" fill="${INK}"/>`
      + `<path d="M66 232 Q90 214 110 226 Q130 210 152 224 Q172 212 186 232 Z" fill="${INK}" fill-opacity=".8"/>`;
  }
  // Gouvernail : barre à rayons
  let spokes = '';
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8, x1 = CX + 16 * Math.cos(a), y1 = CY + 16 * Math.sin(a), x2 = CX + 84 * Math.cos(a), y2 = CY + 84 * Math.sin(a);
    spokes += `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}"/><circle cx="${f(x2)}" cy="${f(y2)}" r="7"/>`;
  }
  return `<g stroke="${INK}" stroke-width="5" stroke-linecap="round" fill="${INK}">${spokes}</g>`
    + `<circle cx="${CX}" cy="${CY}" r="58" fill="none" stroke="${c}" stroke-width="11"/>`
    + `<circle cx="${CX}" cy="${CY}" r="58" fill="none" stroke="${INK}" stroke-width="1.5" stroke-dasharray="3 9"/>`
    + `<circle cx="${CX}" cy="${CY}" r="20" fill="${c}"/>` + glyph(su, CX, CY, 9, PAPER);
};

export const face = makeFace(T);

export function back() {
  const BG = '#16344b';
  let w = '';
  for (let y = 22; y < 340; y += 14) {
    let d = `M14 ${y}`;
    for (let x = 14; x < 236; x += 22) d += ' q5.5 -4 11 0 t11 0';
    w += `<path d="${d}" fill="none" stroke="${PAPER}" stroke-opacity="${(y / 14) % 2 ? .08 : .15}" stroke-width="1.3"/>`;
  }
  let rose = '';
  for (let i = 0; i < 8; i++) {
    const a = -Math.PI / 2 + i * TAU / 8, L = i % 2 ? 34 : 56, s = 9;
    const tip = [125 + L * Math.cos(a), 175 + L * Math.sin(a)];
    const l = [125 + s * Math.cos(a - Math.PI / 2), 175 + s * Math.sin(a - Math.PI / 2)], rr = [125 + s * Math.cos(a + Math.PI / 2), 175 + s * Math.sin(a + Math.PI / 2)];
    rose += `<polygon points="${f(l[0])},${f(l[1])} ${f(tip[0])},${f(tip[1])} ${f(rr[0])},${f(rr[1])}" fill="${i % 2 ? colors[2] : PAPER}" fill-opacity="${i % 2 ? .9 : .9}"/>`;
  }
  return `<svg viewBox="0 0 250 350" xmlns="http://www.w3.org/2000/svg">`
    + `<rect x="1.5" y="1.5" width="247" height="347" rx="16" fill="${BG}" stroke="#0c1d2b" stroke-width="3"/>` + w
    + `<rect x="13" y="13" width="224" height="324" rx="10" fill="none" stroke="${PAPER}" stroke-opacity=".3" stroke-width="2"/>`
    + `<circle cx="125" cy="175" r="68" fill="${BG}" stroke="${PAPER}" stroke-opacity=".7" stroke-width="2.5"/>`
    + `<circle cx="125" cy="175" r="60" fill="none" stroke="${PAPER}" stroke-opacity=".3" stroke-width="1" stroke-dasharray="2 5"/>`
    + rose + `<circle cx="125" cy="175" r="6" fill="${colors[0]}"/></svg>`;
}

export const tableCss = { '--table': '#dfe6e3', '--table-line': 'rgba(27,47,64,.06)', '--ink': INK, '--paper': PAPER };
