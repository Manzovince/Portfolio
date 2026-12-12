// Illustrations SVG des cartes (viewBox 100×140, format carte 5:7).
// Faces : la tige passe toujours par x=50 en y=140 et y=70, pour se prolonger
// d'une carte à l'autre quand on les superpose à moitié.
import { FACES, WEATHERS } from './engine.js?v=15';

const STEM = '#4f8f3a', STEM_D = '#355f27', STEM_L = '#8cc56a';

const MULT_COL = { fanee: '#8f8572', feuille: '#4f8f3a', fleur: '#d9668f', fruit: '#d4402f', tournesol: '#e0a21c' };
const HALO = { fanee: '#e6dccb', feuille: '#dcefcf', fleur: '#fbdbe7', fruit: '#fde0d6', tournesol: '#fff0b8' };

function stemPath(id, topY, bend = 0) {
  const k = [5, -5, 3, -4][id % 4];
  const b = [4, -4, -3, 3][(id >> 2) % 4];
  return `M50 140 C${50 + k} 118 ${50 - k} 92 50 70 C${50 + b} 60 ${50 - b + bend} ${topY + 12} ${50 + bend} ${topY}`;
}
function stem(id, topY, bend = 0, cols = [STEM_D, STEM, STEM_L]) {
  const d = stemPath(id, topY, bend);
  return `<path d="${d}" fill="none" stroke="${cols[0]}" stroke-width="7" stroke-linecap="round"/>
    <path d="${d}" fill="none" stroke="${cols[1]}" stroke-width="5" stroke-linecap="round"/>
    <path d="${d}" fill="none" stroke="${cols[2]}" stroke-width="1.3" stroke-linecap="round" transform="translate(-1.2 0)"/>`;
}
function leaf(x, y, dir, s = 1, col = '#64a84a', edge = '#355f27', rot = -25) {
  return `<g transform="translate(${x} ${y}) scale(${dir * s} ${s}) rotate(${rot})">
    <path d="M0 0 C8 -10 23 -10 31 0 C23 8 8 8 0 0Z" fill="${col}" stroke="${edge}" stroke-width="1"/>
    <path d="M2 0 Q15 -1 28 0" fill="none" stroke="${edge}" stroke-width=".7"/></g>`;
}
function leafUp(rot, s, col = '#6bb04d') {
  return `<g transform="rotate(${rot}) scale(${s})">
    <path d="M0 0 C-11 -8 -12 -27 0 -38 C12 -27 11 -8 0 0Z" fill="${col}" stroke="#355f27" stroke-width="1"/>
    <path d="M0 -2 L0 -33" stroke="#355f27" stroke-width=".8"/>
    <path d="M0 -12 L-5 -17 M0 -20 L5 -25 M0 -12 L5 -17 M0 -20 L-5 -25" stroke="#355f27" stroke-width=".5"/></g>`;
}

function badge(face) {
  const F = FACES[face];
  return `<circle cx="15" cy="15" r="10.5" fill="#fffaf0" stroke="${MULT_COL[face]}" stroke-width="2"/>
    <text x="15" y="15" dy=".36em" text-anchor="middle" font-size="10.5" font-weight="800" fill="${MULT_COL[face]}" font-family="ui-rounded, system-ui, sans-serif">×${F.mult}</text>`;
}

function bottomLeaves(id) {
  const dir = id % 2 ? 1 : -1;
  const k = [5, -5, 3, -4][id % 4];
  let out = leaf(50 + k * 0.4, 112, dir, 0.9);
  if (id % 3 !== 0) out += leaf(50, 90, -dir, 0.65, '#76b85a');
  return out;
}

const SOMMET = {
  feuille: id => `${stem(id, 50)}
    <g transform="translate(50 52)">${leafUp(-42, 0.95)}${leafUp(42, 0.95)}${leafUp(0, 1.15, '#76bd57')}</g>`,
  fleur: id => `${stem(id, 40)}${leaf(50, 56, 1, 0.55)}${leaf(50, 58, -1, 0.55)}
    <g>${[0, 1, 2, 3, 4].map(i => `<ellipse cx="50" cy="19" rx="8.5" ry="12.5" transform="rotate(${i * 72 + (id % 5) * 7} 50 32)" fill="#f7aac4" stroke="#d6789a" stroke-width="1"/>`).join('')}
    <circle cx="50" cy="32" r="7" fill="#f8d24a" stroke="#d9a92a" stroke-width="1"/>
    <circle cx="48" cy="30" r="1.2" fill="#d9a92a"/><circle cx="52" cy="33" r="1.2" fill="#d9a92a"/></g>`,
  fruit: id => `${stem(id, 30)}${leaf(50, 60, -1, 0.6)}
    <path d="M50 26 Q51 19 56 16" fill="none" stroke="#6b4a2a" stroke-width="2" stroke-linecap="round"/>
    ${leaf(55, 18, 1, 0.45, '#64a84a', '#355f27', -10)}
    <path d="M50 27 C39 20 31 28 32 40 C33 53 43 57 50 54 C57 57 67 53 68 40 C69 28 61 20 50 27Z" fill="url(#g-fruit)" stroke="#9c2a1f" stroke-width="1.2"/>
    <ellipse cx="41.5" cy="35" rx="3" ry="6" fill="#fff" opacity=".45" transform="rotate(15 41.5 35)"/>`,
  tournesol: id => `${stem(id, 42)}${leaf(50, 60, 1, 0.8)}${leaf(50, 62, -1, 0.75)}
    <g>${Array.from({ length: 15 }, (_, i) => `<ellipse cx="50" cy="13" rx="4.6" ry="10" transform="rotate(${i * 24} 50 32)" fill="#f7c534" stroke="#d99a12" stroke-width=".8"/>`).join('')}
    <circle cx="50" cy="32" r="10.5" fill="#6b4423" stroke="#4a2e16" stroke-width="1"/>
    ${Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4; return `<circle cx="${(50 + Math.cos(a) * 5.5).toFixed(1)}" cy="${(32 + Math.sin(a) * 5.5).toFixed(1)}" r="1.1" fill="#a8743c"/>`; }).join('')}
    <circle cx="50" cy="32" r="1.6" fill="#a8743c"/></g>`,
  fanee: id => `${stem(id, 42, 8, ['#5f5634', '#8f8550', '#b8ae78'])}
    <path d="M58 42 Q66 40 68 52" fill="none" stroke="#8f8550" stroke-width="4" stroke-linecap="round"/>
    ${leaf(50, 60, -1, 0.55, '#b5a678', '#6e6440', 30)}
    <g transform="translate(68 56)">
      <ellipse cx="-4" cy="7" rx="4" ry="9" fill="#b9a17e" stroke="#8a7050" stroke-width=".8" transform="rotate(20)"/>
      <ellipse cx="4" cy="8" rx="4" ry="9" fill="#a88f6c" stroke="#8a7050" stroke-width=".8" transform="rotate(-15)"/>
      <ellipse cx="0" cy="9" rx="4" ry="10" fill="#c4ad8a" stroke="#8a7050" stroke-width=".8"/>
      <circle cx="0" cy="0" r="3.5" fill="#7c6440"/></g>
    <ellipse cx="30" cy="62" rx="3.5" ry="7" fill="#c4ad8a" stroke="#8a7050" stroke-width=".7" transform="rotate(70 30 62)"/>`,
};

const DEFS = `<defs>
  <radialGradient id="g-fruit" cx=".38" cy=".35" r=".7"><stop offset="0" stop-color="#ff7b5c"/><stop offset=".6" stop-color="#e0402f"/><stop offset="1" stop-color="#a82a1e"/></radialGradient>
  <linearGradient id="g-paper" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset=".5" stop-color="#fbf5e6"/><stop offset="1" stop-color="#e9f1d9"/></linearGradient>
  <linearGradient id="g-soil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8d6a45"/><stop offset="1" stop-color="#5e4229"/></linearGradient>
  <linearGradient id="g-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dcecf5"/><stop offset="1" stop-color="#f7f1e2"/></linearGradient>
</defs>`;

export function faceSVG(c) {
  if (c.face === 'graine') {
    const pebbles = [[20, 88], [78, 96], [30, 126], [70, 124], [62, 80], [15, 112], [85, 118]];
    return `<svg class="art" viewBox="0 0 100 140" aria-hidden="true">${DEFS}
      <rect x="0" y="0" width="100" height="140" rx="8" fill="url(#g-sky)"/>
      <path d="M0 70 H100 V132 a8 8 0 0 1 -8 8 H8 a8 8 0 0 1 -8 -8Z" fill="url(#g-soil)"/>
      ${pebbles.map(([x, y], i) => `<ellipse cx="${x}" cy="${y}" rx="${2 + (i % 3)}" ry="${1.5 + (i % 2)}" fill="#4a3320" opacity=".45"/>`).join('')}
      <path d="M8 70 l2 -6 l2 6 M24 70 l1.5 -5 l2 5 M74 70 l2 -7 l2 7 M88 70 l1.5 -5 l2 5" stroke="#5fa046" stroke-width="1.6" fill="none" stroke-linecap="round"/>
      <path d="M50 92 C47 84 52 78 50 70" fill="none" stroke="#e9f2c8" stroke-width="1.6" stroke-dasharray="2 2"/>
      <path d="M46 112 q-4 8 -10 10 M52 114 q2 8 8 12 M49 115 q0 6 -2 12" stroke="#d8c19c" stroke-width="1" fill="none"/>
      <ellipse cx="50" cy="103" rx="9" ry="12" transform="rotate(20 50 103)" fill="#b07a45" stroke="#6b4a2a" stroke-width="1.4"/>
      <path d="M46 96 Q50 103 47 111" fill="none" stroke="#6b4a2a" stroke-width="1" transform="rotate(20 50 103)"/>
      <ellipse cx="46" cy="98" rx="2" ry="4" fill="#fff" opacity=".35" transform="rotate(20 50 103)"/>
      <text x="50" y="28" text-anchor="middle" font-size="9" letter-spacing="2" font-weight="700" fill="#8b9a86" font-family="ui-rounded, system-ui, sans-serif">GRAINE</text>
      <circle cx="80" cy="18" r="6" fill="#ffe27a" opacity=".8"/>
      <rect x="3.5" y="3.5" width="93" height="133" rx="6" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1"/>
    </svg>`;
  }
  return `<svg class="art" viewBox="0 0 100 140" aria-hidden="true">${DEFS}
    <rect x="0" y="0" width="100" height="140" rx="8" fill="url(#g-paper)"/>
    <circle cx="50" cy="34" r="30" fill="${HALO[c.face]}" opacity=".9"/>
    <path d="M10 140 Q50 128 90 140" fill="#dfe9c8" opacity=".6"/>
    ${bottomLeaves(c.id)}
    ${SOMMET[c.face](c.id)}
    ${badge(c.face)}
    <rect x="3.5" y="3.5" width="93" height="133" rx="6" fill="none" stroke="#d9cdb0" stroke-width="1"/>
  </svg>`;
}

// ---------- dos : météo ----------
function cloud(cx, cy, s, fill, shade) {
  const g = (f, dx, dy) => `<g transform="translate(${cx + dx} ${cy + dy}) scale(${s})" fill="${f}">
    <circle cx="-12" cy="2" r="10"/><circle cx="2" cy="-5" r="14"/><circle cx="16" cy="3" r="9"/><rect x="-22" y="2" width="47" height="10" rx="5"/></g>`;
  return (shade ? g(shade, 1.5, 2) : '') + g(fill, 0, 0);
}
function sun(cx, cy, r, fill, ray, n = 12) {
  return `<g>${Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2, r1 = r + 4, r2 = r + (i % 2 ? 9 : 13);
    return `<line x1="${(cx + Math.cos(a) * r1).toFixed(1)}" y1="${(cy + Math.sin(a) * r1).toFixed(1)}" x2="${(cx + Math.cos(a) * r2).toFixed(1)}" y2="${(cy + Math.sin(a) * r2).toFixed(1)}" stroke="${ray}" stroke-width="3" stroke-linecap="round"/>`;
  }).join('')}<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${ray}" stroke-width="1.5"/></g>`;
}
function flake(x, y, r) {
  return `<g transform="translate(${x} ${y})" stroke="#fff" stroke-width="1.6" stroke-linecap="round">${[0, 60, 120].map(a =>
    `<g transform="rotate(${a})"><line x1="0" y1="${-r}" x2="0" y2="${r}"/><path d="M-2.5 ${-r + 3} L0 ${-r + 5.5} L2.5 ${-r + 3} M-2.5 ${r - 3} L0 ${r - 5.5} L2.5 ${r - 3}" fill="none"/></g>`).join('')}</g>`;
}

const BACK_BG = {
  soleil: ['#fff1a6', '#f9b93f'], pluie: ['#b7d3f0', '#4f7fc4'], nuageux: ['#eef1f4', '#9aa6b4'],
  vent: ['#e5f7f3', '#7ccbc0'], arc: ['#e6f4ff', '#a9d3f5'], canicule: ['#ffd08a', '#d9482e'],
  tempete: ['#8a90ab', '#3a4060'], orage: ['#6a6e9a', '#23253f'], neige: ['#ffffff', '#c3d9ef'], grele: ['#eef4f7', '#8fa9b8'],
};

const BACK_ART = {
  soleil: () => sun(50, 40, 17, '#ffd84a', '#f39c1f'),
  pluie: () => `${cloud(50, 32, 1.1, '#f5f8fc', '#9db7da')}
    ${[[30, 52], [42, 58], [54, 52], [66, 58], [36, 68], [60, 70]].map(([x, y]) => `<path d="M${x} ${y} l-3 8" stroke="#1f4f9c" stroke-width="2.4" stroke-linecap="round"/>`).join('')}`,
  nuageux: () => `${cloud(60, 30, 0.85, '#c4ccd6', '#8f9aa8')}${cloud(44, 46, 1.1, '#ffffff', '#a8b2bf')}`,
  vent: () => `<g fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round">
    <path d="M12 30 H60 a10 10 0 1 0 -10 -10"/><path d="M8 46 H74 a9 9 0 1 1 -9 9"/><path d="M18 62 H50 a7 7 0 1 0 -7 -7"/></g>
    ${leaf(76, 30, 1, 0.45, '#7cbf5a', '#355f27', 30)}${leaf(24, 70, -1, 0.4, '#a3cf6a', '#355f27', -40)}`,
  arc: () => `<g fill="none" stroke-width="5">${['#e8574e', '#f39a3c', '#f6d04a', '#6cc06a', '#4b9be0', '#8a6ad8'].map((c, i) =>
      `<path d="M${14 + i * 5} 66 A${36 - i * 5} ${36 - i * 5} 0 0 1 ${86 - i * 5} 66" stroke="${c}"/>`).join('')}</g>
    ${cloud(20, 64, 0.6, '#fff')}${cloud(82, 64, 0.6, '#fff')}`,
  canicule: () => `${sun(50, 36, 18, '#ffb347', '#e0552b', 14)}
    <g fill="none" stroke="#fff3d6" stroke-width="2.4" stroke-linecap="round">
    <path d="M22 68 q5 -4 10 0 t10 0 t10 0 t10 0 t10 0 t10 0"/><path d="M28 76 q5 -4 10 0 t10 0 t10 0 t10 0"/></g>`,
  tempete: () => `<g fill="#cfd3e3" stroke="#6b718f" stroke-width="1">
    ${[[50, 18, 30, 6], [52, 28, 24, 5], [49, 37, 18, 4.5], [53, 46, 13, 4], [50, 54, 9, 3.5], [54, 62, 6, 3], [52, 69, 3.5, 2.5]].map(([x, y, rx, ry]) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"/>`).join('')}</g>
    ${leaf(20, 40, 1, 0.4, '#7cbf5a', '#355f27', 60)}${leaf(80, 56, -1, 0.35, '#a3cf6a', '#355f27', -30)}`,
  orage: () => `${cloud(50, 30, 1.15, '#7d82a8', '#2c2f4d')}
    <path d="M52 40 L40 60 H50 L44 78 L64 52 H53 L60 40Z" fill="#ffd43b" stroke="#c99a10" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="M28 50 l-3 8 M74 48 l-3 8" stroke="#a9c3ee" stroke-width="2.2" stroke-linecap="round"/>`,
  neige: () => `${flake(50, 40, 15)}${flake(24, 24, 8)}${flake(78, 28, 9)}${flake(28, 64, 7)}${flake(74, 66, 8)}
    <g fill="#fff">${[[40, 20], [62, 60], [16, 46], [86, 48], [50, 70]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.8"/>`).join('')}</g>`,
  grele: () => `${cloud(50, 28, 1.1, '#d9e2e8', '#7d95a5')}
    <g fill="#fff" stroke="#7d95a5" stroke-width="1">${[[32, 52, 4], [46, 60, 5], [60, 52, 4], [70, 64, 4.5], [38, 70, 4], [56, 74, 3.5]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>`,
};

// Dos complet en SVG (le texte est ajouté en HTML par l'interface).
export function backSVG(w) {
  const [a, b] = BACK_BG[w];
  return `<svg class="art" viewBox="0 0 100 140" aria-hidden="true">
    <defs><linearGradient id="bk-${w}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
    <rect x="0" y="0" width="100" height="140" rx="8" fill="url(#bk-${w})"/>
    <rect x="4" y="4" width="92" height="132" rx="6" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1.4"/>
    <g transform="translate(0 4)">${BACK_ART[w]()}</g>
  </svg>`;
}

export const isDark = w => w === 'tempete' || w === 'orage' || w === 'canicule';
export { WEATHERS };
