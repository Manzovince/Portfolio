// Illustrations SVG des cartes (viewBox 100×140, format carte 5:7).
// Faces : la tige passe toujours par x=50 en y=140 et y=70, pour se prolonger
// d'une carte à l'autre quand on les superpose à moitié.
import { FACES, WEATHERS } from './engine.js?v=22';

const STEM = '#4f8f3a', STEM_D = '#2f5a22', STEM_L = '#9fd27a';
const EDGE = '#2f5a22';

const MULT_COL = { branche: '#6f8f3a', fanee: '#8f8572', feuille: '#3f8a35', fleur: '#d4507f', fruit: '#cf3a2a', tournesol: '#d99211' };
const HALO = { branche: '#e3f0cf', fanee: '#e8dcc4', feuille: '#d3eec2', fleur: '#ffd6e6', fruit: '#ffd9cc', tournesol: '#ffeaa0' };
const f1 = n => n.toFixed(1);

// ---------- éléments végétaux ----------
function stemPath(id, topY, bend = 0) {
  const k = [5, -5, 3, -4][id % 4];
  const b = [4, -4, -3, 3][(id >> 2) % 4];
  return `M50 140 C${50 + k} 118 ${50 - k} 92 50 70 C${50 + b} 60 ${50 - b + bend} ${topY + 12} ${50 + bend} ${topY}`;
}
function stem(id, topY, bend = 0, cols = [STEM_D, STEM, STEM_L]) {
  const d = stemPath(id, topY, bend);
  return `<path d="${d}" fill="none" stroke="${cols[0]}" stroke-width="7.2" stroke-linecap="round"/>
    <path d="${d}" fill="none" stroke="${cols[1]}" stroke-width="5.2" stroke-linecap="round"/>
    <path d="${d}" fill="none" stroke="${cols[2]}" stroke-width="1.4" stroke-linecap="round" stroke-opacity=".8" transform="translate(-1.3 0)"/>`;
}
// Feuille latérale, nervures et reflet.
function leaf(x, y, dir, s = 1, fill = 'url(#g-leaf)', edge = EDGE, rot = -25) {
  return `<g transform="translate(${x} ${y}) scale(${dir * s} ${s}) rotate(${rot})">
    <path d="M0 0 C7 -11 22 -12 32 -1 C23 8 8 9 0 0Z" fill="${fill}" stroke="${edge}" stroke-width=".9" stroke-linejoin="round"/>
    <path d="M1 0 Q16 -2 30 -1" fill="none" stroke="${edge}" stroke-width=".7" stroke-opacity=".8"/>
    <path d="M9 -1 l3.5 -5 M15 -1.5 l3.5 -5.5 M21 -1.5 l3 -4.5 M9 -1 l3.5 4 M15 -1.5 l3.5 4.5 M21 -1.5 l3 3.5" fill="none" stroke="${edge}" stroke-width=".45" stroke-opacity=".55"/>
    <path d="M5 -3 C11 -8.5 19 -9.5 25 -6.5" fill="none" stroke="#fff" stroke-opacity=".38" stroke-width="1.3" stroke-linecap="round"/></g>`;
}
// Feuille dressée (bouquet de la carte Feuille).
function leafUp(rot, s, fill = 'url(#g-leaf)') {
  return `<g transform="rotate(${rot}) scale(${s})">
    <path d="M0 0 C-12 -8 -13 -28 0 -40 C13 -28 12 -8 0 0Z" fill="${fill}" stroke="${EDGE}" stroke-width="1" stroke-linejoin="round"/>
    <path d="M0 -2 L0 -35" stroke="${EDGE}" stroke-width=".8" stroke-opacity=".85"/>
    <path d="M0 -9 L-6 -15 M0 -17 L-6.5 -23 M0 -25 L-5 -30 M0 -9 L6 -15 M0 -17 L6.5 -23 M0 -25 L5 -30" fill="none" stroke="${EDGE}" stroke-width=".5" stroke-opacity=".6"/>
    <path d="M-4 -8 C-9 -16 -8 -26 -2 -33" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.4" stroke-linecap="round"/></g>`;
}
const dew = (x, y, r = 1.6) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#e8f6ff" fill-opacity=".85" stroke="#9cc7de" stroke-width=".4"/><circle cx="${x - r * .35}" cy="${y - r * .35}" r="${r * .35}" fill="#fff"/>`;

function badge(face) {
  const F = FACES[face], c = MULT_COL[face];
  return `<circle cx="15.5" cy="16" r="11" fill="#0000" stroke="#00000018" stroke-width="2.4"/>
    <circle cx="15" cy="15" r="10.5" fill="#fffdf7" stroke="${c}" stroke-width="2"/>
    <circle cx="15" cy="15" r="8" fill="none" stroke="${c}" stroke-width=".5" stroke-opacity=".5"/>
    ${face === 'branche'
      ? `<path d="M15 21 V14 M15 15.5 Q15 11 11 8.5 M15 14 Q16 10.5 19.5 9" fill="none" stroke="${c}" stroke-width="1.9" stroke-linecap="round"/>`
      : `<text x="15" y="15" dy=".36em" text-anchor="middle" font-size="10.5" font-weight="800" fill="${c}" font-family="ui-rounded, system-ui, sans-serif">×${F.mult}</text>`}`;
}

function bottomLeaves(id) {
  const dir = id % 2 ? 1 : -1;
  const k = [5, -5, 3, -4][id % 4];
  let out = leaf(50 + k * 0.4, 112, dir, 0.92);
  if (id % 3 !== 0) out += leaf(50, 90, -dir, 0.66, 'url(#g-leaf2)');
  if (id % 5 === 2) out += dew(50 + k * 0.4 + dir * 18, 106);
  return out;
}

// Pétales d'une fleur à 5 branches autour de (cx, cy).
function petals(cx, cy, n, len, w, rot, fill, stroke, sw = .9) {
  return Array.from({ length: n }, (_, i) =>
    `<path d="M${cx} ${cy} C${cx - w} ${cy - len * .35} ${cx - w * .8} ${cy - len} ${cx} ${cy - len} C${cx + w * .8} ${cy - len} ${cx + w} ${cy - len * .35} ${cx} ${cy}Z" transform="rotate(${f1(rot + i * 360 / n)} ${cx} ${cy})" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>`).join('');
}

const SOMMET = {
  feuille: id => `${stem(id, 52)}
    <g transform="translate(50 54)">${leafUp(-46, 0.92)}${leafUp(46, 0.92)}${leafUp(0, 1.12, 'url(#g-leaf2)')}
      <g transform="translate(0 -40)"><path d="M0 2 C-5 -2 -4 -8 0 -9 C4 -8 5 -2 0 2Z" fill="#b6e38f" stroke="${EDGE}" stroke-width=".7"/></g></g>
    ${dew(36, 30, 1.8)}`,
  fleur: id => {
    const r = (id % 5) * 7;
    return `${stem(id, 40)}${leaf(50, 57, 1, 0.55)}${leaf(50, 60, -1, 0.55, 'url(#g-leaf2)')}
    <path d="M51 56 Q60 50 66 42" fill="none" stroke="${STEM}" stroke-width="2" stroke-linecap="round"/>
    <g transform="translate(66 42) rotate(30)"><path d="M0 0 C-4 -3 -4 -9 0 -12 C4 -9 4 -3 0 0Z" fill="url(#g-petal)" stroke="#c45583" stroke-width=".7"/><path d="M-2.5 -1 L0 -4 L2.5 -1" fill="${STEM}"/></g>
    <circle cx="50" cy="32" r="22" fill="url(#g-glow-fleur)"/>
    ${petals(50, 32, 5, 19, 10, r + 36, 'url(#g-petal-b)', '#b8466f')}
    ${petals(50, 32, 5, 17, 10, r, 'url(#g-petal)', '#c45583')}
    ${Array.from({ length: 5 }, (_, i) => `<path d="M50 32 L50 19" stroke="#d76a95" stroke-width=".6" stroke-opacity=".6" transform="rotate(${r + i * 72} 50 32)"/>`).join('')}
    <circle cx="50" cy="32" r="6.5" fill="url(#g-heart)" stroke="#c48a14" stroke-width=".8"/>
    ${Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4 + .3; return `<circle cx="${f1(50 + Math.cos(a) * 4)}" cy="${f1(32 + Math.sin(a) * 4)}" r=".8" fill="#a8700d"/>`; }).join('')}
    <circle cx="48.5" cy="30.5" r="1.6" fill="#fff6c8" opacity=".8"/>`;
  },
  fruit: id => `${stem(id, 30)}${leaf(50, 60, -1, 0.6)}
    <ellipse cx="51" cy="56" rx="15" ry="3" fill="#7a2a1a" opacity=".12"/>
    <path d="M50 27 Q51 19 56 15" fill="none" stroke="#6b4a2a" stroke-width="2.2" stroke-linecap="round"/>
    ${leaf(55, 17, 1, 0.5, 'url(#g-leaf)', EDGE, -12)}
    <path d="M50 27 C39 20 30 28 31.5 40 C33 53 43 58 50 54.5 C57 58 67 53 68.5 40 C70 28 61 20 50 27Z" fill="url(#g-fruit)" stroke="#8e2418" stroke-width="1.2"/>
    <path d="M50 28 C47 26 44 26 42 27" fill="none" stroke="#8e2418" stroke-width=".8" stroke-opacity=".6"/>
    <path d="M60 30 C65 34 66 42 63 49" fill="none" stroke="#ffb199" stroke-width="1.2" stroke-opacity=".5" stroke-linecap="round"/>
    <ellipse cx="41" cy="35" rx="3.2" ry="6.5" fill="#fff" opacity=".55" transform="rotate(18 41 35)"/>
    <circle cx="44" cy="45" r="1.1" fill="#fff" opacity=".4"/>
    ${id % 3 === 1 ? `<g transform="translate(64 21) rotate(-20)"><ellipse cx="0" cy="0" rx="3.2" ry="2.6" fill="#d62f22" stroke="#5a1410" stroke-width=".5"/><path d="M0 -2.6 V2.6" stroke="#5a1410" stroke-width=".5"/><circle cx="-1.4" cy="-.8" r=".55" fill="#2a0e0a"/><circle cx="1.4" cy=".9" r=".55" fill="#2a0e0a"/><circle cx="-3.2" cy="0" r="1.2" fill="#2a0e0a"/></g>` : ''}`,
  tournesol: id => {
    // cœur en spirale de Fibonacci
    const seeds = Array.from({ length: 46 }, (_, i) => {
      const a = i * 2.39996, rr = Math.sqrt(i + .5) * 1.48;
      return `<circle cx="${f1(50 + Math.cos(a) * rr)}" cy="${f1(32 + Math.sin(a) * rr)}" r="${f1(.55 + rr * .05)}" fill="${i % 3 ? '#3e2410' : '#8a5a2b'}"/>`;
    }).join('');
    return `${stem(id, 42)}${leaf(50, 60, 1, 0.82)}${leaf(50, 63, -1, 0.78, 'url(#g-leaf2)')}
    <circle cx="50" cy="32" r="27" fill="url(#g-glow-sun)"/>
    ${petals(50, 32, 16, 22, 4.4, 11.25, '#e8a316', '#b9780c', .7)}
    ${petals(50, 32, 16, 20.5, 4.6, 0, 'url(#g-sun-petal)', '#cf8d10', .7)}
    <circle cx="50" cy="32" r="11.5" fill="url(#g-sun-heart)" stroke="#3a2210" stroke-width="1"/>
    ${seeds}
    <path d="M42.5 26 A10 10 0 0 1 50 22.5" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="1.4" stroke-linecap="round"/>`;
  },
  branche: id => {
    const d = 'M-12 126 C8 122 30 112 41 98 C49 88 51 80 50 70 C49 62 52 56 55 50';
    const st = (w, c, o = 1, t = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-opacity="${o}" ${t}/>`;
    return `${st(7.2, STEM_D)}${st(5.2, STEM)}${st(1.4, STEM_L, .8, 'transform="translate(-1.3 0)"')}
    <path d="M20 117 q-2 -6 -8 -8" fill="none" stroke="${STEM_D}" stroke-width="1" stroke-opacity=".5"/>
    ${leaf(41, 98, 1, 0.62, 'url(#g-leaf2)', EDGE, -40)}
    ${leaf(50, 76, -1, 0.5)}
    <!-- vrille et bourgeon -->
    <path d="M55 50 C60 42 66 42 66 48 C66 53 60 53 60 49 C60 46 63 46 63 48" fill="none" stroke="${STEM}" stroke-width="1.6" stroke-linecap="round"/>
    <g transform="translate(55 50) rotate(18)">
      <path d="M0 0 C-7 -4 -6 -16 0 -22 C6 -16 7 -4 0 0Z" fill="url(#g-leaf2)" stroke="${EDGE}" stroke-width=".9"/>
      <path d="M0 -2 C-3 -8 -3 -14 0 -19" fill="none" stroke="${EDGE}" stroke-width=".6" stroke-opacity=".7"/>
      <path d="M0 0 C5 -3 10 -10 8 -16 C4 -12 1 -6 0 0Z" fill="url(#g-leaf)" stroke="${EDGE}" stroke-width=".7"/>
      <path d="M-2.5 -6 C-4 -10 -3.5 -14 -1.5 -17" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="1.1" stroke-linecap="round"/></g>
    ${dew(44, 40, 1.5)}`;
  },
  fanee: id => `${stem(id, 42, 8, ['#57502e', '#8f8550', '#c4ba86'])}
    <path d="M58 42 Q67 39 69 52" fill="none" stroke="#57502e" stroke-width="5.4" stroke-linecap="round"/>
    <path d="M58 42 Q67 39 69 52" fill="none" stroke="#8f8550" stroke-width="3.6" stroke-linecap="round"/>
    ${leaf(50, 60, -1, 0.58, 'url(#g-leaf-dry)', '#6e6440', 34)}
    <g transform="translate(69 55)">
      <path d="M0 0 C-6 4 -9 12 -7 19 C-4 15 -2 9 0 0Z" fill="url(#g-dry-petal)" stroke="#7a6142" stroke-width=".7"/>
      <path d="M0 0 C6 4 9 12 6 18 C3 14 1 8 0 0Z" fill="url(#g-dry-petal)" stroke="#7a6142" stroke-width=".7"/>
      <path d="M0 0 C-2 6 -2 14 0 21 C2 14 2 6 0 0Z" fill="#c9b48f" stroke="#7a6142" stroke-width=".7"/>
      <ellipse cx="0" cy="0" rx="4.2" ry="3.4" fill="#6e5430" stroke="#4a3820" stroke-width=".7"/></g>
    <g transform="translate(30 68) rotate(70)"><path d="M0 -6 C-4 -2 -3 4 0 6 C3 4 4 -2 0 -6Z" fill="#c9b48f" stroke="#7a6142" stroke-width=".6"/></g>
    <g transform="translate(78 84) rotate(-30)"><path d="M0 -5 C-3 -2 -3 3 0 5 C3 3 3 -2 0 -5Z" fill="#bca47c" stroke="#7a6142" stroke-width=".6"/></g>
`,
};

const grain = (id, col, op) => `<pattern id="${id}" width="7" height="7" patternUnits="userSpaceOnUse">
    <circle cx="1.2" cy="1.5" r=".45" fill="${col}" fill-opacity="${op}"/><circle cx="4.6" cy="4.8" r=".35" fill="${col}" fill-opacity="${op}"/><circle cx="5.5" cy="1" r=".25" fill="${col}" fill-opacity="${op}"/></pattern>`;
const halo = f => `<radialGradient id="g-halo-${f}"><stop offset="0" stop-color="${HALO[f]}"/><stop offset=".65" stop-color="${HALO[f]}" stop-opacity=".8"/><stop offset="1" stop-color="${HALO[f]}" stop-opacity="0"/></radialGradient>`;

const DEFS = `<defs>
  <radialGradient id="g-fruit" cx=".36" cy=".34" r=".72"><stop offset="0" stop-color="#ff8a66"/><stop offset=".55" stop-color="#e0402f"/><stop offset="1" stop-color="#9c2419"/></radialGradient>
  <radialGradient id="g-paper" cx=".5" cy=".3" r=".9"><stop offset="0" stop-color="#fffdf6"/><stop offset=".7" stop-color="#fbf4e3"/><stop offset="1" stop-color="#efe5cc"/></radialGradient>
  <linearGradient id="g-foot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e2edcb" stop-opacity="0"/><stop offset="1" stop-color="#d4e4b6" stop-opacity=".85"/></linearGradient>
  <linearGradient id="g-leaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#97d46f"/><stop offset="1" stop-color="#3f8a32"/></linearGradient>
  <linearGradient id="g-leaf2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b3e286"/><stop offset="1" stop-color="#58a443"/></linearGradient>
  <linearGradient id="g-leaf-dry" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d4c597"/><stop offset="1" stop-color="#9a8757"/></linearGradient>
  <linearGradient id="g-dry-petal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a88a64"/><stop offset="1" stop-color="#d6c29c"/></linearGradient>
  <radialGradient id="g-petal" cx=".5" cy=".95" r="1"><stop offset="0" stop-color="#ffe9f1"/><stop offset=".55" stop-color="#f8a9c6"/><stop offset="1" stop-color="#e77aa3"/></radialGradient>
  <radialGradient id="g-petal-b" cx=".5" cy=".95" r="1"><stop offset="0" stop-color="#f7b3cb"/><stop offset="1" stop-color="#cf5a88"/></radialGradient>
  <radialGradient id="g-heart" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#ffe98a"/><stop offset="1" stop-color="#f0b52a"/></radialGradient>
  <linearGradient id="g-sun-petal" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ffd23f"/><stop offset="1" stop-color="#ffe98c"/></linearGradient>
  <radialGradient id="g-sun-heart" cx=".42" cy=".38" r=".7"><stop offset="0" stop-color="#8a5a2b"/><stop offset="1" stop-color="#4a2c12"/></radialGradient>
  <radialGradient id="g-glow-fleur"><stop offset="0" stop-color="#fff" stop-opacity=".7"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <radialGradient id="g-glow-sun"><stop offset="0" stop-color="#fff6c4" stop-opacity=".9"/><stop offset="1" stop-color="#fff6c4" stop-opacity="0"/></radialGradient>
  ${Object.keys(HALO).map(halo).join('')}
  ${grain('p-grain', '#9c8a5c', .22)}
  ${grain('p-soil', '#2c1d10', .35)}
  <linearGradient id="g-soil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8f6b45"/><stop offset=".5" stop-color="#74543a"/><stop offset="1" stop-color="#553b25"/></linearGradient>
  <linearGradient id="g-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe6f4"/><stop offset="1" stop-color="#f6f1e0"/></linearGradient>
  <radialGradient id="g-seed" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#d9a066"/><stop offset=".6" stop-color="#a86e3a"/><stop offset="1" stop-color="#6e4422"/></radialGradient>
</defs>`;

const FRAME = `<rect x="3.5" y="3.5" width="93" height="133" rx="6" fill="none" stroke="#cdbf9c" stroke-width=".9"/>
  <rect x="5.5" y="5.5" width="89" height="129" rx="4.6" fill="none" stroke="#e6dbbf" stroke-width=".5"/>`;

export function faceSVG(c) {
  if (c.face === 'graine') {
    const pebbles = [[20, 86], [79, 95], [30, 127], [71, 125], [62, 79], [14, 110], [86, 117], [40, 80]];
    return `<svg class="art" viewBox="0 0 100 140" aria-hidden="true">${DEFS}
      <rect x="0" y="0" width="100" height="140" rx="8" fill="url(#g-sky)"/>
      <circle cx="80" cy="20" r="11" fill="#fff4b0" opacity=".5"/><circle cx="80" cy="20" r="6.5" fill="#ffe27a"/>
      <path d="M0 62 Q25 55 50 61 T100 58 V70 H0Z" fill="#b9d89a" opacity=".7"/>
      <path d="M0 70 H100 V132 a8 8 0 0 1 -8 8 H8 a8 8 0 0 1 -8 -8Z" fill="url(#g-soil)"/>
      <path d="M0 70 H100 V132 a8 8 0 0 1 -8 8 H8 a8 8 0 0 1 -8 -8Z" fill="url(#p-soil)"/>
      <path d="M0 96 Q30 92 55 97 T100 94" fill="none" stroke="#4a321e" stroke-width="1" stroke-opacity=".35"/>
      <path d="M0 118 Q25 114 50 119 T100 116" fill="none" stroke="#3a2616" stroke-width="1" stroke-opacity=".3"/>
      ${pebbles.map(([x, y], i) => `<ellipse cx="${x}" cy="${y}" rx="${2.2 + (i % 3)}" ry="${1.6 + (i % 2)}" fill="${i % 2 ? '#a08a70' : '#8c7660'}"/><ellipse cx="${x - .8}" cy="${y - .6}" rx="${.9 + (i % 3) * .4}" ry=".6" fill="#fff" opacity=".35"/>`).join('')}
      <path d="M72 108 c3 -3 6 3 9 0 s5 -2 6 1" fill="none" stroke="#d98a8a" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M2 70 h96" stroke="#5a8f3a" stroke-width="1.4"/>
      <path d="M6 70 l2 -7 l2 7 M9 70 l3 -5 M22 70 l1.5 -6 l2 6 M70 70 l2 -8 l2 8 M73 70 l3 -5 M86 70 l1.5 -6 l2 6 M38 70 l1 -4 l1.5 4" stroke="#4f9038" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M50 91 C47 84 52 78 50 70" fill="none" stroke="#e9f2c8" stroke-width="1.6" stroke-dasharray="2 2"/>
      <path d="M46 112 q-4 8 -10 10 M52 114 q2 8 8 12 M49 115 q0 6 -2 12 M40 121 q-3 1 -5 4" stroke="#e3cfa8" stroke-width="1" fill="none" stroke-linecap="round"/>
      <g transform="rotate(20 50 103)">
        <ellipse cx="50" cy="103" rx="9.5" ry="12.5" fill="url(#g-seed)" stroke="#5a3a1c" stroke-width="1.3"/>
        <path d="M46 95.5 Q50 103 47 111" fill="none" stroke="#5a3a1c" stroke-width="1"/>
        <ellipse cx="45.5" cy="98" rx="2" ry="4.2" fill="#fff" opacity=".4"/></g>
      <path d="M51 91 C49 88 50 85 52 84" fill="none" stroke="#7fbf55" stroke-width="2" stroke-linecap="round"/>
      <path d="M52 84 C55 81 59 82 58 85 C56 86 54 85 52 84Z" fill="#9fd27a" stroke="${EDGE}" stroke-width=".5"/>
      <text x="50" y="30" text-anchor="middle" font-size="9" letter-spacing="2.4" font-weight="800" fill="#7f9384" font-family="ui-rounded, system-ui, sans-serif">GRAINE</text>
      <rect x="3.5" y="3.5" width="93" height="133" rx="6" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1"/>
    </svg>`;
  }
  return `<svg class="art" viewBox="0 0 100 140" aria-hidden="true">${DEFS}
    <rect x="0" y="0" width="100" height="140" rx="8" fill="url(#g-paper)"/>
    <rect x="0" y="0" width="100" height="140" rx="8" fill="url(#p-grain)"/>
    <rect x="0" y="104" width="100" height="36" fill="url(#g-foot)"/>
    <circle cx="50" cy="34" r="33" fill="url(#g-halo-${c.face})"/>
    ${c.face === 'branche' ? '' : bottomLeaves(c.id)}
    ${SOMMET[c.face](c.id)}
    ${badge(c.face)}
    ${FRAME}
  </svg>`;
}

// ---------- dos : gravure duotone en symétrie circulaire ----------
// Chaque météo a son fond (clair au centre, sombre aux bords) et son encre.
// Tout est construit autour du centre (50, 70) : la carte se lit dans tous les sens.
const PAL = {
  soleil:   ['#f2a93b', '#b8601a', '#fff4cf'],
  pluie:    ['#3471bb', '#14345f', '#d6eaff'],
  nuageux:  ['#f3f5f8', '#c3ccd8', '#4a586b'],
  vent:     ['#2c9887', '#13534a', '#dcf7ee'],
  arc:      ['#8462c2', '#3f2872', '#ffe3f1'],
  canicule: ['#da4c2e', '#7d1d10', '#ffdcae'],
  tempete:  ['#4c5380', '#1c1f37', '#cdd3f3'],
  orage:    ['#2e3152', '#0c0d1b', '#ffd84a'],
  neige:    ['#f6fbff', '#c9dcf0', '#3a68a3'],
  grele:    ['#527587', '#20343f', '#e2f3fb'],
};
export const isDark = w => w !== 'nuageux' && w !== 'neige';

const ring = (n, fn, off = 0) => Array.from({ length: n }, (_, i) => `<g transform="rotate(${f1(off + i * 360 / n)})">${fn(i)}</g>`).join('');
const st = (I, op = 1, sw = 1) => `fill="none" stroke="${I}" stroke-opacity="${op}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"`;
const C = (r, I, op, sw = .8, dash = '') => `<circle r="${r}" ${st(I, op, sw)}${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
const wav = (R0, a, k, ph, I, op, sw = .6) => {
  const pts = Array.from({ length: 181 }, (_, i) => { const t = i / 180 * Math.PI * 2, r = R0 + a * Math.sin(k * t + ph); return `${f1(Math.cos(t) * r)} ${f1(Math.sin(t) * r)}`; });
  return `<path d="M${pts.join(' L')}Z" ${st(I, op, sw)}/>`;
};
// guillochis : plusieurs ondes décalées qui s'entrelacent
const guil = (R0, a, k, n, I, op, sw = .5) => Array.from({ length: n }, (_, j) => wav(R0, a, k, j * Math.PI * 2 / n, I, op, sw)).join('');
const beads = (r, n, s, I, op = 1, off = 0) => ring(n, () => `<circle cy="${-r}" r="${s}" fill="${I}" fill-opacity="${op}"/>`, off);

// motifs, dessinés vers l'extérieur (axe −y)
const lens = (r1, r2, w, I, fo = .25) => `<path d="M0 ${-r1} Q${w} ${-(r1 + r2) / 2} 0 ${-r2} Q${-w} ${-(r1 + r2) / 2} 0 ${-r1}Z" fill="${I}" fill-opacity="${fo}" ${st(I, .9, .6)}/><path d="M0 ${-r1 - 2} V${-r2 + 2}" ${st(I, .5, .4)}/>`;
const rline = (r1, r2, I, op = 1, sw = .7) => `<path d="M0 ${-r1} V${-r2}" ${st(I, op, sw)}/>`;
const rtri = (r1, r2, w, I, op = 1) => `<path d="M${-w} ${-r1} L0 ${-r2} L${w} ${-r1}Z" fill="${I}" fill-opacity="${op}"/>`;
const drop = (r, s, I, fo = .3) => `<path d="M0 ${-r - 4 * s} C${-2.6 * s} ${-r - s} ${-3 * s} ${-r + 1.6 * s} 0 ${-r + 2.6 * s} C${3 * s} ${-r + 1.6 * s} ${2.6 * s} ${-r - s} 0 ${-r - 4 * s}Z" fill="${I}" fill-opacity="${fo}" ${st(I, .95, .55)}/>`;
const curl = (r, s, I, op = 1, sw = .7) => `<path d="M0 ${-r} c${s * .9} ${-s * .2} ${s * 1.3} ${-s * 1.3} ${s * .4} ${-s * 1.9} c${-s * .7} ${-s * .4} ${-s * 1.2} ${s * .3} ${-s * .7} ${s * .8} c${s * .3} ${s * .3} ${s * .7} 0 ${s * .5} ${-s * .4}" ${st(I, op, sw)}/>`;
const leafL = (r, s, I, rot = 30) => `<g transform="translate(0 ${-r}) rotate(${rot}) scale(${s})"><path d="M0 0 C-4 -3 -4 -9 0 -12 C4 -9 4 -3 0 0Z" fill="${I}" fill-opacity=".25" ${st(I, .9, .5 / s)}/><path d="M0 -1 V-10" ${st(I, .7, .35 / s)}/></g>`;
const bolt = (r1, r2, I, fo = .9) => { const h = (r2 - r1); return `<path d="M-1.5 ${-r1} L2.5 ${-r1 - h * .45} L0 ${-r1 - h * .45} L2 ${-r2} L-2.5 ${-r1 - h * .55} L0 ${-r1 - h * .55}Z" fill="${I}" fill-opacity="${fo}" ${st(I, 1, .4)}/>`; };
const flakeL = (r, s, I, op = 1) => `<g transform="translate(0 ${-r})">${[0, 60, 120, 180, 240, 300].map(a => `<g transform="rotate(${a})"><path d="M0 0 V${-s} M0 ${-s * .55} l${-s * .28} ${-s * .28} M0 ${-s * .55} l${s * .28} ${-s * .28}" ${st(I, op, .5)}/></g>`).join('')}</g>`;
const crystal = (r1, r2, I, op = 1) => `<path d="M0 ${-r1} V${-r2}" ${st(I, op, 1)}/>${[.25, .45, .65, .82].map(t => { const y = -(r1 + (r2 - r1) * t), l = 3 + t * 6; return `<path d="M${-l} ${y - l} L0 ${y} L${l} ${y - l}" ${st(I, op, .6)}/>`; }).join('')}`;
const scallops = (r, n, I, op = 1, sw = .7) => { const h = r * Math.sin(Math.PI / n); return ring(n, () => `<path d="M${f1(-h)} ${f1(-r * Math.cos(Math.PI / n))} A${f1(h)} ${f1(h)} 0 0 1 ${f1(h)} ${f1(-r * Math.cos(Math.PI / n))}" ${st(I, op, sw)}/>`, 180 / n); };
const hail = (r, s, I) => `<circle cy="${-r}" r="${s}" fill="${I}" fill-opacity=".18" ${st(I, .95, .55)}/><circle cx="${-s * .35}" cy="${-r - s * .35}" r="${s * .28}" fill="${I}"/>`;
const flame = (r1, r2, w, I) => `<path d="M0 ${-r2} C${w} ${-r2 + 5} ${w * 1.1} ${-r1 - 3} 0 ${-r1} C${-w * 1.1} ${-r1 - 3} ${-w} ${-r2 + 5} 0 ${-r2}Z" fill="${I}" fill-opacity=".22" ${st(I, .9, .55)}/><path d="M0 ${-r1 - 2} C${w * .4} ${-r1 - 5} ${w * .3} ${-r2 + 6} 0 ${-r2 + 4}" ${st(I, .6, .4)}/>`;
const arm = (r1, r2, bend, I, op = 1, sw = .8) => `<path d="M0 ${-r1} C${bend * .6} ${-r1 - (r2 - r1) * .3} ${bend} ${-r1 - (r2 - r1) * .65} ${bend * .35} ${-r2}" ${st(I, op, sw)}/>`;
const cloudPath = 'M-13 5 C-18 5 -18 -3 -12 -3 C-12 -10 -3 -12 0 -6 C3 -12 13 -10 12 -3 C18 -3 18 5 13 5Z';
const cloudL = (x, y, s, I, fill, fo = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="${cloudPath}" fill="${fill}" fill-opacity="${fo}" ${st(I, 1, 1.1 / s)}/><path d="M-9 -1 C-8 -5 -4 -6 -2 -4" ${st(I, .6, .7 / s)}/></g>`;

// emblèmes du médaillon (rayon ~18), au trait, avec D = fond sombre
const EMB = {
  soleil: (I, D) => `${ring(16, i => rtri(9.5, i % 2 ? 14 : 17, 1.8, I))}<circle r="8" fill="${I}"/><circle r="5.6" ${st(D, .6, .6)}/>${beads(3, 6, .6, D, .6)}`,
  pluie: (I, D) => `${cloudL(0, -4, .85, I, D)}${[-7, 0, 7].map((x, i) => `<g transform="translate(${x} ${i === 1 ? 14 : 11})">${drop(0, .7, I, .9)}</g>`).join('')}`,
  nuageux: (I, D) => `${cloudL(5, -5, .6, I, D)}${cloudL(-2, 3, .85, I, D)}`,
  vent: (I, D) => `<path d="M-15 -6 H5 a5 5 0 1 0 -5 -5 M-15 1 H10 a5 5 0 1 1 -5 5 M-11 8 H0" ${st(I, 1, 1.4)}/><path d="M-15 -2 H-6 M3 4 H8" ${st(I, .5, .6)}/>`,
  arc: (I, D) => `${[14, 11, 8, 5].map((r, i) => `<path d="M${-r} 6 A${r} ${r} 0 0 1 ${r} 6" ${st(I, 1 - i * .15, 1.5)}/>`).join('')}${cloudL(-12, 6, .35, I, D)}${cloudL(12, 6, .35, I, D)}`,
  canicule: (I, D) => `<g transform="translate(0 -3)">${ring(12, i => rtri(7.5, i % 2 ? 11 : 13, 1.6, I))}<circle r="6.5" fill="${I}"/></g><path d="M-12 12 q3 -2.5 6 0 t6 0 t6 0 t6 0" ${st(I, 1, 1)}/>`,
  tempete: (I, D) => [[-12, 15, 3.2], [-8, 11, 2.8], [-3, 7.5, 2.4], [2, 5, 2], [6, 3, 1.6], [10, 1.6, 1.2], [13, .8, .8]].map(([y, rx, ry], i) => `<ellipse cx="${[0, 1, -1, 1.5, -.5, 1, 0][i]}" cy="${y}" rx="${rx}" ry="${ry}" fill="${D}" ${st(I, 1, .8)}/>`).join(''),
  orage: (I, D) => `${cloudL(0, -6, .85, I, D)}<path d="M2 -2 L-5 9 H0 L-3 17 L7 4 H2 L5 -2Z" fill="${I}" ${st(I, 1, .6)}/>`,
  neige: (I, D) => `${ring(6, () => crystal(2, 16, I))}<circle r="2.2" fill="${I}"/>`,
  grele: (I, D) => `${cloudL(0, -6, .85, I, D)}${[[-7, 8, 2], [0, 12, 2.4], [7, 8, 2], [-3, 16, 1.6], [4, 16, 1.6]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${D}" ${st(I, 1, .7)}/>`).join('')}`,
};

// rosaces : couronnes de motifs du centre vers les bords
const ROSE = {
  soleil: (I, D) => `${ring(16, () => lens(30, 47, 5, I))}${ring(16, () => rline(32, 42, I, .6, .5), 11.25)}${guil(52, 2, 16, 3, I, .45)}
    ${ring(32, i => rline(58, i % 2 ? 70 : 76, I, .8, i % 2 ? .5 : .9))}${beads(80, 32, .9, I, .9, 5.6)}${ring(16, () => rtri(84, 104, 3.2, I, .3))}${ring(16, () => rline(84, 100, I, .5, .4), 11.25)}`,
  pluie: (I, D) => `${ring(12, () => drop(40, 1.3, I))}${beads(33, 24, .7, I, .8)}${ring(12, () => rline(30, 48, I, .35, .4), 15)}${guil(52, 1.6, 12, 2, I, .45)}
    ${ring(24, i => drop(62 + (i % 2) * 6, .8, I, i % 2 ? .9 : .2), 7.5)}${ring(36, () => `<path d="M0 -76 L-1.2 -82" ${st(I, .7, .6)}/>`)}${C(86, I, .5, .6, '1 2.5')}${C(91, I, .35, .5)}${ring(24, () => drop(96, .7, I, .5))}`,
  nuageux: (I, D) => `${scallops(31, 14, I, .9, .8)}${scallops(37, 14, I, .5, .5)}${beads(42, 28, .6, I, .7)}${guil(50, 1.8, 14, 2, I, .4)}
    ${ring(12, () => cloudL(0, -64, .38, I, '#0000'))}${ring(12, () => `<circle cy="-64" r="1.2" fill="${I}" fill-opacity=".6"/>`, 15)}${scallops(78, 28, I, .7, .6)}${scallops(84, 28, I, .4, .5)}${scallops(93, 32, I, .35, .5)}`,
  vent: (I, D) => `${ring(12, () => curl(31, 4.5, I))}${beads(44, 24, .6, I, .8)}${guil(50, 2.2, 8, 3, I, .4)}
    ${ring(8, () => arm(54, 100, 20, I, .9, 1))}${ring(8, () => arm(57, 92, 16, I, .45, .5), 7)}${ring(8, () => leafL(72, .9, I, 50), 24)}${ring(16, () => `<path d="M-3 -84 H3" ${st(I, .6, .6)}/>`, 11)}`,
  arc: (I, D) => `${[29, 32.5, 36, 39.5, 43].map((r, i) => C(r, I, .9 - i * .12, 1.1, i % 2 ? '' : '3 1.5')).join('')}${guil(50, 2, 18, 2, I, .4)}
    ${ring(12, () => `<g transform="translate(0 -64)">${[6, 4.2, 2.4].map(r => `<path d="M${-r} 2 A${r} ${r} 0 0 1 ${r} 2" ${st(I, .9, .7)}/>`).join('')}</g>`)}${beads(64, 12, .8, I, .8, 15)}
    ${ring(48, i => rline(76, i % 2 ? 86 : 94, I, .6, .5))}${beads(98, 24, 1, I, .7)}`,
  canicule: (I, D) => `${ring(16, () => flame(29, 47, 5, I))}${guil(52, 2.6, 10, 3, I, .45)}${wav(60, 1.6, 20, 0, I, .7, .7)}${wav(66, 1.6, 20, Math.PI, I, .5, .6)}
    ${ring(24, () => rtri(71, 84, 2, I, .55))}${wav(88, 2, 26, 0, I, .45, .6)}${ring(24, () => rline(92, 104, I, .4, .5), 7.5)}`,
  tempete: (I, D) => `${ring(10, () => arm(27, 62, 26, I, .9, .9))}${ring(10, () => arm(30, 58, 18, I, .4, .5), 18)}${guil(48, 2, 10, 2, I, .3)}
    ${ring(10, () => arm(50, 105, 34, I, .7, 1))}${ring(10, i => leafL(62 + (i % 3) * 11, .75, I, 80 + i * 20), 14)}${beads(90, 20, .8, I, .6, 9)}`,
  orage: (I, D) => `${C(29, I, .6, .6)}${ring(8, () => bolt(30, 50, I))}${ring(16, () => drop(40, .7, I, .4), 11.25)}${guil(55, 2, 16, 2, I, .4)}
    ${ring(16, () => drop(64, .8, I, .25), 11.25)}${ring(8, () => bolt(68, 96, I, .75), 22.5)}${C(84, I, .35, .5, '2 3')}${beads(100, 16, 1, I, .6)}`,
  neige: (I, D) => `${ring(6, () => crystal(28, 58, I, .95))}${ring(6, () => flakeL(42, 4.5, I), 30)}${guil(62, 1.6, 12, 2, I, .35)}
    ${beads(66, 36, .6, I, .8)}${ring(6, () => crystal(70, 104, I, .7), 30)}${ring(6, () => flakeL(82, 6, I, .8))}${ring(12, () => flakeL(96, 3, I, .6), 15)}`,
  grele: (I, D) => `${C(29, I, .5, .5)}${ring(10, () => hail(35, 3.2, I))}${ring(15, () => hail(47, 2.6, I), 12)}${guil(55, 1.6, 15, 2, I, .35)}
    ${ring(20, () => hail(63, 2.2, I))}${ring(26, () => hail(75, 1.9, I), 7)}${ring(32, () => hail(87, 1.6, I))}${ring(40, () => hail(98, 1.3, I), 4.5)}`,
};

// Dos complet en SVG. Le nom, petit et discret, est écrit en haut et en bas (retourné).
export function backSVG(w, { text = true } = {}) {
  const [L, D, I] = PAL[w];
  const W = WEATHERS[w];
  const name = (W.event ? '⚡ ' : '') + W.name.toUpperCase();
  const tw = name.length * 4.1 + (W.event ? 15 : 10);
  const label = `<rect x="${f1(50 - tw / 2)}" y="8" width="${f1(tw)}" height="9" rx="4.5" fill="${D}" ${st(I, .6, .5)}/>
    <text x="50" y="12.5" dy=".36em" text-anchor="middle" font-size="5.4" font-weight="800" letter-spacing="1.1" fill="${I}" font-family="ui-rounded, 'SF Pro Rounded', system-ui, sans-serif">${name}</text>`;
  const rosette = (x, y) => `<g transform="translate(${x} ${y})">${beads(2.2, 6, .55, I, .8)}<circle r=".8" fill="${I}"/></g>`;
  return `<svg class="art" viewBox="0 0 100 140" aria-hidden="true">
    <defs><radialGradient id="bk-bg-${w}" cx=".5" cy=".5" r=".62"><stop offset="0" stop-color="${L}"/><stop offset=".55" stop-color="${L}"/><stop offset="1" stop-color="${D}"/></radialGradient></defs>
    <rect x="0" y="0" width="100" height="140" rx="8" fill="url(#bk-bg-${w})"/>
    <g transform="translate(50 70)">
      ${Array.from({ length: 29 }, (_, i) => C(27 + i * 2.6, I, .07, .35)).join('')}
      ${ROSE[w](I, D)}
      ${beads(27.6, 36, .55, I, .9)}
      <circle r="25" fill="${D}" ${st(I, 1, 1.1)}/>
      <circle r="22.6" ${st(I, .5, .45)}/>
      ${EMB[w](I, D)}
    </g>
    <rect x="3.5" y="3.5" width="93" height="133" rx="6" ${st(I, .8, .8)}/>
    <rect x="5.6" y="5.6" width="88.8" height="128.8" rx="4.5" ${st(I, .4, .45)}/>
    ${rosette(9.5, 9.5)}${rosette(90.5, 9.5)}${rosette(9.5, 130.5)}${rosette(90.5, 130.5)}
    ${text ? `${label}<g transform="rotate(180 50 70)">${label}</g>` : ''}
  </svg>`;
}

export { WEATHERS };
