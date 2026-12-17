// Thème « Bestiaire » — planches de naturaliste ; dans l'ordre de la métamorphose :
// œuf < chenille < chrysalide < papillon. Cartes 1–10 : N spécimens épinglés et numérotés.
// Figures : V Coucou (pond dans le nid des autres), D Tortue (carapace), R Cerf.
import { f, TAU, CX, CY, LABELS, rowPositions, rowSize, makeFace } from './common.js';

export const id = 'nat';
export const name = 'Bestiaire';
export const suitNames = ['Œuf', 'Chenille', 'Chrysalide', 'Papillon'];
export const colors = ['#c48f2e', '#5d8a3a', '#3f6f86', '#b0442f'];
export const textColors = colors;
export const figureNames = { 11: 'Coucou', 12: 'Tortue', 13: 'Cerf' };
export const labels = LABELS;
export const orderNote = 'dans l’ordre de la métamorphose';

const PAPER = '#f4ecd8', INK = '#3b2f22';
const T = { paper: PAPER, edge: '#d9c8a2', ink: INK, colors, font: `'Baskerville','Hoefler Text','Georgia',serif`, figureNames };

export function glyph(su, cx, cy, r, c) {
  if (su === 0) { // œuf
    const P = (x, y) => `${f(cx + x * r)} ${f(cy + y * r)}`;
    return `<path d="M${P(0, -0.95)} C${P(0.6, -0.95)} ${P(0.72, -0.15)} ${P(0.72, 0.25)} C${P(0.72, 0.7)} ${P(0.4, 0.95)} ${P(0, 0.95)} C${P(-0.4, 0.95)} ${P(-0.72, 0.7)} ${P(-0.72, 0.25)} C${P(-0.72, -0.15)} ${P(-0.6, -0.95)} ${P(0, -0.95)} Z" fill="${c}"/>`
      + `<ellipse cx="${f(cx - 0.22 * r)}" cy="${f(cy - 0.35 * r)}" rx="${f(0.12 * r)}" ry="${f(0.22 * r)}" fill="#fff" fill-opacity=".35"/>`;
  }
  if (su === 1) { // chenille
    let s = '';
    for (let i = 0; i < 5; i++) {
      const x = cx - 0.78 * r + i * 0.36 * r, y = cy + 0.15 * r - Math.sin(i / 4 * Math.PI) * 0.35 * r;
      s += `<circle cx="${f(x)}" cy="${f(y)}" r="${f((i === 4 ? 0.3 : 0.25) * r)}" fill="${c}"/>`;
    }
    const hx = cx + 0.66 * r, hy = cy + 0.15 * r;
    return s + `<path d="M${f(hx - 0.05 * r)} ${f(hy - 0.25 * r)} l${f(-0.08 * r)} ${f(-0.32 * r)} M${f(hx + 0.12 * r)} ${f(hy - 0.22 * r)} l${f(0.12 * r)} ${f(-0.3 * r)}" stroke="${c}" stroke-width="${f(Math.max(0.8, 0.07 * r))}" stroke-linecap="round" fill="none"/>`;
  }
  if (su === 2) { // chrysalide suspendue
    const P = (x, y) => `${f(cx + x * r)} ${f(cy + y * r)}`;
    return `<line x1="${f(cx)}" y1="${f(cy - r)}" x2="${f(cx)}" y2="${f(cy - 0.7 * r)}" stroke="${c}" stroke-width="${f(Math.max(0.8, 0.07 * r))}"/>`
      + `<path d="M${P(0, -0.72)} C${P(0.55, -0.45)} ${P(0.48, 0.55)} ${P(0, 0.98)} C${P(-0.48, 0.55)} ${P(-0.55, -0.45)} ${P(0, -0.72)} Z" fill="${c}"/>`
      + `<path d="M${P(-0.36, -0.15)} Q${P(0, 0)} ${P(0.36, -0.15)} M${P(-0.3, 0.3)} Q${P(0, 0.45)} ${P(0.3, 0.3)}" stroke="#fff" stroke-opacity=".4" stroke-width="${f(Math.max(0.7, 0.07 * r))}" fill="none"/>`;
  }
  // papillon
  const w = (x, y, rx, ry, rot) => `<ellipse cx="${f(cx + x * r)}" cy="${f(cy + y * r)}" rx="${f(rx * r)}" ry="${f(ry * r)}" transform="rotate(${rot} ${f(cx + x * r)} ${f(cy + y * r)})" fill="${c}"/>`;
  return w(-0.45, -0.27, 0.46, 0.33, -30) + w(0.45, -0.27, 0.46, 0.33, 30) + w(-0.32, 0.38, 0.3, 0.24, 30) + w(0.32, 0.38, 0.3, 0.24, -30)
    + `<ellipse cx="${f(cx)}" cy="${f(cy + 0.05 * r)}" rx="${f(0.08 * r)}" ry="${f(0.55 * r)}" fill="${INK}"/>`;
}
T.glyph = glyph;

export const mini = su => glyph(su, 0, 0, 10, colors[su]);

const plate = `<rect x="34" y="66" width="182" height="188" fill="none" stroke="${INK}" stroke-opacity=".22" stroke-width="1"/><rect x="38" y="70" width="174" height="180" fill="none" stroke="${INK}" stroke-opacity=".12" stroke-width=".8"/>`;

T.art = (n, su, c) => {
  if (n === 1) return plate + `<line x1="${CX}" y1="96" x2="${CX}" y2="108" stroke="${INK}" stroke-width="1.6"/><circle cx="${CX}" cy="95" r="3" fill="${INK}"/>` + glyph(su, CX, CY, 46, c)
    + `<text x="${CX}" y="238" font-family="${T.font}" font-style="italic" font-size="12" fill="${INK}" fill-opacity=".6" text-anchor="middle">spécimen unique</text>`;
  const sz = rowSize(n);
  const pos = rowPositions(n, { top: 102, bottom: 220, gap: sz * 2.45 });
  let s = plate;
  pos.forEach(([x, y], i) => {
    s += `<circle cx="${f(x)}" cy="${f(y - sz * 0.95)}" r="1.8" fill="${INK}"/>` + glyph(su, x, y, sz * 0.9, c)
      + `<text x="${f(x)}" y="${f(y + sz + 6)}" font-family="${T.font}" font-style="italic" font-size="8" fill="${INK}" fill-opacity=".55" text-anchor="middle">${i + 1}</text>`;
  });
  return s;
};

T.figure = (r, su, c) => {
  if (r === 11) { // Coucou sur un nid qui n'est pas le sien
    let nest = '';
    for (let i = 0; i < 6; i++) nest += `<path d="M${70 + i * 2} ${206 + i * 3} Q125 ${236 + i * 2} ${180 - i * 2} ${206 + i * 3}" fill="none" stroke="${INK}" stroke-opacity="${0.35 + i * 0.08}" stroke-width="2"/>`;
    return nest
      + `<path d="M84 186 Q96 140 140 140 Q170 140 182 160 L214 170 L184 176 Q172 202 132 204 Q100 206 84 186 Z" fill="${c}"/>`
      + `<path d="M88 186 L44 210 L56 186 L40 172 Z" fill="${c}"/>`
      + `<circle cx="170" cy="134" r="22" fill="${c}"/>`
      + `<path d="M190 130 L212 136 L190 140 Z" fill="${INK}"/>`
      + `<circle cx="176" cy="129" r="3.4" fill="${PAPER}"/><circle cx="176.6" cy="129" r="1.7" fill="${INK}"/>`
      + `<path d="M108 168 Q132 178 158 166" fill="none" stroke="${PAPER}" stroke-opacity=".5" stroke-width="2.5"/>`
      + glyph(0, 120, 214, 10, colors[0]) + glyph(0, 140, 216, 9, PAPER);
  }
  if (r === 12) { // Tortue : la carapace protège
    let scutes = '';
    for (let i = -2; i <= 2; i++) scutes += `<line x1="${CX + i * 22}" y1="${CY + 30}" x2="${CX + i * 14}" y2="${CY - 36 + Math.abs(i) * 10}"/>`;
    return `<path d="M${CX - 66} ${CY + 18} Q${CX - 92} ${CY + 2} ${CX - 98} ${CY + 14} Q${CX - 100} ${CY + 28} ${CX - 80} ${CY + 28} Z" fill="${c}" fill-opacity=".75"/><circle cx="${CX - 88}" cy="${CY + 12}" r="2.4" fill="${INK}"/>`
      + `<ellipse cx="90" cy="${CY + 42}" rx="11" ry="15" fill="${c}" fill-opacity=".75"/><ellipse cx="160" cy="${CY + 42}" rx="11" ry="15" fill="${c}" fill-opacity=".75"/>`
      + `<path d="M${CX - 72} ${CY + 30} Q${CX - 70} ${CY - 66} ${CX} ${CY - 66} Q${CX + 70} ${CY - 66} ${CX + 72} ${CY + 30} Z" fill="${c}"/>`
      + `<g stroke="${PAPER}" stroke-opacity=".55" stroke-width="2.5">${scutes}<path d="M${CX - 64} ${CY - 4} Q${CX} ${CY - 22} ${CX + 64} ${CY - 4}" fill="none"/></g>`
      + `<line x1="${CX - 80}" y1="${CY + 30}" x2="${CX + 84}" y2="${CY + 30}" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
  }
  // Cerf : ramure royale
  const antler = s => `<path d="M${CX + s * 14} 140 C${CX + s * 30} 112 ${CX + s * 36} 92 ${CX + s * 64} 66 M${CX + s * 28} 114 L${CX + s * 58} 108 M${CX + s * 38} 92 L${CX + s * 44} 62 M${CX + s * 52} 78 L${CX + s * 82} 74 M${CX + s * 22} 126 L${CX + s * 18} 98" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`;
  return antler(-1) + antler(1)
    + `<path d="M${CX - 46} 140 L${CX - 30} 152 L${CX + 30} 152 L${CX + 46} 140 L${CX + 34} 162 L${CX + 20} 168 L${CX + 12} 236 Q${CX} 248 ${CX - 12} 236 L${CX - 20} 168 L${CX - 34} 162 Z" fill="${c}"/>`
    + `<circle cx="${CX - 13}" cy="182" r="3.5" fill="${PAPER}"/><circle cx="${CX + 13}" cy="182" r="3.5" fill="${PAPER}"/>`
    + `<ellipse cx="${CX}" cy="234" rx="8" ry="6" fill="${INK}"/>`;
};

export const face = makeFace(T);

export function back() {
  const BG = '#33402c';
  let leaves = '';
  for (let y = 0; y < 13; y++) for (let x = 0; x < 9; x++) {
    const cx = 24 + x * 25.5 + (y % 2) * 12.7, cy = 24 + y * 25.5;
    leaves += `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="2.2" ry="5" transform="rotate(${(x + y) % 2 ? 40 : -40} ${f(cx)} ${f(cy)})" fill="${PAPER}" fill-opacity=".12"/>`;
  }
  return `<svg viewBox="0 0 250 350" xmlns="http://www.w3.org/2000/svg">`
    + `<rect x="1.5" y="1.5" width="247" height="347" rx="16" fill="${BG}" stroke="#1f281a" stroke-width="3"/>` + leaves
    + `<rect x="13" y="13" width="224" height="324" rx="10" fill="none" stroke="${PAPER}" stroke-opacity=".35" stroke-width="2"/>`
    + `<ellipse cx="125" cy="175" rx="62" ry="78" fill="${PAPER}" stroke="${PAPER}" stroke-opacity=".6" stroke-width="2"/>`
    + `<ellipse cx="125" cy="175" rx="55" ry="71" fill="none" stroke="${INK}" stroke-opacity=".4" stroke-width="1"/>`
    + glyph(3, 125, 168, 40, colors[3]) + `</svg>`;
}

export const tableCss = { '--table': '#e6dfcc', '--table-line': 'rgba(59,47,34,.06)', '--ink': INK, '--paper': PAPER };
