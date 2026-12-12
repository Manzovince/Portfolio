// Illustrations SVG des cartes (viewBox 100×140, format carte 5:7).
// Faces : la tige passe toujours par x=50 en y=140 et y=70, pour se prolonger
// d'une carte à l'autre quand on les superpose à moitié.
import { FACES, WEATHERS } from './engine.js?v=17';

const STEM = '#4f8f3a', STEM_D = '#2f5a22', STEM_L = '#9fd27a';
const EDGE = '#2f5a22';

const MULT_COL = { fanee: '#8f8572', feuille: '#3f8a35', fleur: '#d4507f', fruit: '#cf3a2a', tournesol: '#d99211' };
const HALO = { fanee: '#e8dcc4', feuille: '#d3eec2', fleur: '#ffd6e6', fruit: '#ffd9cc', tournesol: '#ffeaa0' };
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
    <text x="15" y="15" dy=".36em" text-anchor="middle" font-size="10.5" font-weight="800" fill="${c}" font-family="ui-rounded, system-ui, sans-serif">×${F.mult}</text>`;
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
    ${bottomLeaves(c.id)}
    ${SOMMET[c.face](c.id)}
    ${badge(c.face)}
    ${FRAME}
  </svg>`;
}

// ---------- dos : météo ----------
// Nuage en trois tons : ombre, corps, reflet sur le haut des bosses.
function cloud(cx, cy, s, fill, shade, light = '#ffffff') {
  const body = `<circle cx="-12" cy="2" r="10"/><circle cx="2" cy="-5" r="14"/><circle cx="16" cy="3" r="9"/><rect x="-22" y="2" width="47" height="10" rx="5"/>`;
  return `<g transform="translate(${cx} ${cy}) scale(${s})">
    ${shade ? `<g fill="${shade}" transform="translate(1.5 2.5)">${body}</g>` : ''}
    <g fill="${fill}">${body}</g>
    <path d="M-19 0 A10 10 0 0 1 -7 -6 M-6 -11 A14 14 0 0 1 10 -14" fill="none" stroke="${light}" stroke-opacity=".7" stroke-width="2.2" stroke-linecap="round"/></g>`;
}
function sun(cx, cy, r, fill, ray, n = 12, id = 'sun') {
  return `<circle cx="${cx}" cy="${cy}" r="${r * 2.2}" fill="url(#bk-glow-${id})"/>
    <g>${Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2, r1 = r + 3.5, r2 = r + (i % 2 ? 9 : 14), w = i % 2 ? .1 : .13;
    return `<path d="M${f1(cx + Math.cos(a - w) * r1)} ${f1(cy + Math.sin(a - w) * r1)} L${f1(cx + Math.cos(a) * r2)} ${f1(cy + Math.sin(a) * r2)} L${f1(cx + Math.cos(a + w) * r1)} ${f1(cy + Math.sin(a + w) * r1)}Z" fill="${ray}" stroke="${ray}" stroke-width="1.2" stroke-linejoin="round"/>`;
  }).join('')}<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#bk-sun-${id})" stroke="${ray}" stroke-width="1.5"/>
    <path d="M${cx - r * .6} ${cy - r * .35} A${r * .7} ${r * .7} 0 0 1 ${cx - r * .1} ${cy - r * .68}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="2" stroke-linecap="round"/></g>`;
}
function flake(x, y, r, op = 1) {
  return `<g transform="translate(${x} ${y})" stroke="#fff" stroke-opacity="${op}" stroke-width="1.6" stroke-linecap="round">${[0, 60, 120].map(a =>
    `<g transform="rotate(${a})"><line x1="0" y1="${-r}" x2="0" y2="${r}"/><path d="M-2.6 ${-r + 3} L0 ${-r + 5.6} L2.6 ${-r + 3} M-2.6 ${r - 3} L0 ${r - 5.6} L2.6 ${r - 3}" fill="none"/></g>`).join('')}<circle r="1.8" fill="#fff" stroke="none"/></g>`;
}
const drop = (x, y, s = 1, fill = '#2b63b8') => `<path d="M${x} ${y} c-2.4 ${3.6 * s} -3.4 ${5.6 * s} -3.4 ${7.2 * s} a3.4 3.4 0 0 0 6.8 0 c0 ${-1.6 * s} -1 ${-3.6 * s} -3.4 ${-7.2 * s}Z" fill="${fill}"/><ellipse cx="${x - 1.2}" cy="${y + 6 * s}" rx=".8" ry="1.4" fill="#fff" opacity=".6"/>`;

const BACK_BG = {
  soleil: ['#fff4b8', '#f7b23b'], pluie: ['#c3dcf3', '#4677bd'], nuageux: ['#f1f3f6', '#97a3b2'],
  vent: ['#e9faf5', '#6fc3b6'], arc: ['#eaf6ff', '#9fcdf3'], canicule: ['#ffd895', '#d6432b'],
  tempete: ['#8f95b0', '#353b5a'], orage: ['#6f739f', '#1f2139'], neige: ['#ffffff', '#9fbfe3'], grele: ['#f0f5f8', '#8aa5b5'],
};

const BACK_ART = {
  soleil: () => sun(50, 40, 17, '#ffd84a', '#f39c1f', 14, 'soleil'),
  pluie: () => `${cloud(50, 30, 1.12, '#f5f8fc', '#90acd6')}
    ${[[31, 50, 1], [43, 57, 1.1], [56, 50, .95], [68, 57, 1], [36, 68, .9], [61, 70, 1]].map(([x, y, s]) => drop(x, y, s)).join('')}`,
  nuageux: () => `${cloud(64, 27, 0.8, '#c9d0da', '#8f9aa8', '#eef2f6')}${cloud(44, 46, 1.15, '#ffffff', '#a3aebc')}${cloud(78, 58, .5, '#e3e8ee', '#a3aebc')}`,
  vent: () => `<g fill="none" stroke-linecap="round">
    <path d="M10 30 H60 a10 10 0 1 0 -10 -10" stroke="#fff" stroke-width="3.6"/><path d="M6 46 H74 a9 9 0 1 1 -9 9" stroke="#fff" stroke-width="3.2"/><path d="M16 62 H50 a7 7 0 1 0 -7 -7" stroke="#fff" stroke-width="2.6"/>
    <path d="M20 38 H34 M28 54 H40 M8 70 H22" stroke="#fff" stroke-opacity=".55" stroke-width="1.6"/></g>
    ${leaf(77, 30, 1, 0.45, 'url(#g-leaf)', EDGE, 30)}${leaf(24, 72, -1, 0.4, 'url(#g-leaf2)', EDGE, -40)}${leaf(86, 64, 1, 0.3, 'url(#g-leaf2)', EDGE, 120)}`,
  arc: () => `${sun(78, 26, 8, '#ffe066', '#f6b23a', 10, 'arc')}<g fill="none" stroke-width="5">${['#e8574e', '#f39a3c', '#f6d04a', '#6cc06a', '#4b9be0', '#8a6ad8'].map((c, i) =>
      `<path d="M${14 + i * 5} 66 A${36 - i * 5} ${36 - i * 5} 0 0 1 ${86 - i * 5} 66" stroke="${c}"/>`).join('')}</g>
    <path d="M16 66 A34 34 0 0 1 84 66" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1"/>
    ${cloud(20, 64, 0.62, '#fff', '#c4dcf0')}${cloud(82, 64, 0.62, '#fff', '#c4dcf0')}`,
  canicule: () => `${sun(50, 36, 18, '#ffb347', '#e0552b', 16, 'canicule')}
    <g fill="none" stroke="#fff3d6" stroke-width="2.4" stroke-linecap="round">
    <path d="M20 68 q5 -4 10 0 t10 0 t10 0 t10 0 t10 0 t10 0"/><path d="M28 76 q5 -4 10 0 t10 0 t10 0 t10 0"/></g>`,
  tempete: () => `<g stroke="#5b6182" stroke-width="1">
    ${[[50, 16, 31, 6.5], [52, 26, 25, 5.5], [49, 35, 19, 5], [53, 44, 14, 4.2], [50, 52, 10, 3.6], [54, 60, 6.5, 3], [52, 67, 4, 2.4], [55, 73, 2, 1.6]].map(([x, y, rx, ry], i) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${i % 2 ? '#c3c8db' : '#dfe2ee'}"/>`).join('')}</g>
    <g fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1" stroke-linecap="round">${[[50, 16, 31], [52, 26, 25], [49, 35, 19], [53, 44, 14]].map(([x, y, rx]) => `<path d="M${x - rx * .7} ${y - 2} Q${x} ${y - 6} ${x + rx * .5} ${y - 3}"/>`).join('')}</g>
    ${leaf(18, 40, 1, 0.42, 'url(#g-leaf)', EDGE, 60)}${leaf(82, 54, -1, 0.36, 'url(#g-leaf2)', EDGE, -30)}${leaf(26, 66, 1, 0.3, 'url(#g-leaf2)', EDGE, 150)}`,
  orage: () => `<circle cx="51" cy="56" r="22" fill="url(#bk-flash)"/>${cloud(50, 30, 1.18, '#7d82a8', '#2c2f4d', '#a7abcb')}
    <path d="M52 40 L40 60 H50 L44 78 L64 52 H53 L60 40Z" fill="#ffd43b" stroke="#c99a10" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="M51 43 L44 56" stroke="#fff6c0" stroke-width="1.2" stroke-linecap="round"/>
    ${drop(27, 50, .8, '#a9c3ee')}${drop(74, 47, .8, '#a9c3ee')}${drop(32, 66, .7, '#a9c3ee')}`,
  neige: () => `${flake(50, 40, 15)}${flake(24, 24, 8, .9)}${flake(78, 28, 9, .9)}${flake(27, 64, 7, .85)}${flake(74, 66, 8, .85)}
    <g fill="#fff">${[[40, 20], [62, 60], [16, 46], [86, 48], [50, 70], [64, 14], [36, 50]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${1.4 + (i % 3) * .5}"/>`).join('')}</g>`,
  grele: () => `${cloud(50, 28, 1.12, '#d9e2e8', '#728b9b')}
    ${[[32, 52, 4], [46, 60, 5], [60, 52, 4], [70, 64, 4.5], [38, 70, 4], [56, 74, 3.5]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#bk-ice)" stroke="#6f8a9b" stroke-width=".9"/><circle cx="${x - r * .35}" cy="${y - r * .35}" r="${r * .3}" fill="#fff"/>`).join('')}`,
};

const SUN_COL = { soleil: ['#fff3a0', '#ffc72c'], arc: ['#fff6b0', '#ffd23a'], canicule: ['#ffd27a', '#ff8a2a'] };
const BACK_DEFS = `<defs>
  ${Object.entries(SUN_COL).map(([k, [a, b]]) => `<radialGradient id="bk-sun-${k}" cx=".4" cy=".38" r=".7"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>
  <radialGradient id="bk-glow-${k}"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".5" stop-color="#fff6c8" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`).join('')}
  <radialGradient id="bk-flash"><stop offset="0" stop-color="#ffe680" stop-opacity=".55"/><stop offset="1" stop-color="#ffe680" stop-opacity="0"/></radialGradient>
  <radialGradient id="bk-ice" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#cfe2ee"/></radialGradient>
  <radialGradient id="bk-light" cx=".5" cy=".3" r=".55"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <linearGradient id="g-leaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#97d46f"/><stop offset="1" stop-color="#3f8a32"/></linearGradient>
  <linearGradient id="g-leaf2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b3e286"/><stop offset="1" stop-color="#58a443"/></linearGradient>
  ${grain('bk-grain', '#ffffff', .18)}
</defs>`;


// ---------- dos : médaillon central + motifs en symétrie circulaire ----------
// Tout est construit autour du centre (50, 70) : la carte se lit dans tous les sens.
const ring = (n, fn, off = 0) => Array.from({ length: n }, (_, i) => `<g transform="rotate(${f1(off + i * 360 / n)})">${fn(i)}</g>`).join('');
const M = {
  ray: (r1, r2, w, fill, op) => `<path d="M${-w} ${-r1} L0 ${-r2} L${w} ${-r1}Z" fill="${fill}" fill-opacity="${op}"/>`,
  dot: (r, s, fill, op, stroke = '') => `<circle cx="0" cy="${-r}" r="${s}" fill="${fill}" fill-opacity="${op}"${stroke ? ` stroke="${stroke}" stroke-width=".6"` : ''}/>`,
  drop: (r, s, fill, op) => `<path d="M0 ${-r - 4 * s} C${-2.6 * s} ${-r - 1 * s} ${-3 * s} ${-r + 1.6 * s} 0 ${-r + 2.6 * s} C${3 * s} ${-r + 1.6 * s} ${2.6 * s} ${-r - 1 * s} 0 ${-r - 4 * s}Z" fill="${fill}" fill-opacity="${op}"/>`,
  arm: (r1, r2, sw, col, op, bend = 14) => `<path d="M0 ${-r1} C${bend * .6} ${-r1 - (r2 - r1) * .3} ${bend} ${-r1 - (r2 - r1) * .65} ${bend * .35} ${-r2}" fill="none" stroke="${col}" stroke-opacity="${op}" stroke-width="${sw}" stroke-linecap="round"/>`,
  zig: (r1, r2, col, op) => { const h = (r2 - r1) / 4; return `<path d="M0 ${-r1} L4 ${-r1 - h} L-2 ${-r1 - 2 * h} L5 ${-r1 - 3 * h} L1 ${-r2}" fill="none" stroke="${col}" stroke-opacity="${op}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`; },
  crystal: (r1, r2, col, op) => `<g stroke="${col}" stroke-opacity="${op}" stroke-width="1.6" stroke-linecap="round" fill="none"><path d="M0 ${-r1} V${-r2}"/>${[.35, .55, .75].map(t => { const y = -(r1 + (r2 - r1) * t), l = 4 + t * 4; return `<path d="M${-l} ${y - l} L0 ${y} L${l} ${y - l}"/>`; }).join('')}</g>`,
  flake: (r, s, col, op) => `<g transform="translate(0 ${-r})" stroke="${col}" stroke-opacity="${op}" stroke-width="1.1" stroke-linecap="round">${[0, 60, 120].map(a => `<line x1="0" y1="${-s}" x2="0" y2="${s}" transform="rotate(${a})"/>`).join('')}</g>`,
  leafy: (r, s, op) => `<g transform="translate(0 ${-r}) rotate(35) scale(${s})" opacity="${op}"><path d="M0 0 C-4 -3 -4 -9 0 -12 C4 -9 4 -3 0 0Z" fill="url(#g-leaf2)" stroke="${EDGE}" stroke-width=".5"/></g>`,
};
const circ = (r, col, op, sw = 1.2, dash = '') => `<circle r="${r}" fill="none" stroke="${col}" stroke-opacity="${op}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
const wavy = (R, a, k, col, op, sw = 1.6) => {
  const pts = Array.from({ length: 145 }, (_, i) => { const t = i / 144 * Math.PI * 2, r = R + a * Math.sin(k * t); return `${f1(Math.cos(t) * r)} ${f1(Math.sin(t) * r)}`; });
  return `<path d="M${pts.join(' L')}Z" fill="none" stroke="${col}" stroke-opacity="${op}" stroke-width="${sw}"/>`;
};
const WH = '#ffffff';
const PATTERN = {
  soleil: () => `${wavy(31, 1.8, 12, WH, .75)}${ring(12, () => M.ray(33, 62, 5, WH, .5))}${ring(12, () => M.ray(34, 49, 3, '#f08a12', .4), 15)}
    ${ring(24, () => M.dot(69, 1.8, WH, .75))}${ring(24, () => M.ray(75, 95, 2.6, '#f08a12', .28), 7.5)}${circ(84, WH, .35, .8, '1 3')}`,
  pluie: () => `${circ(29, WH, .65)}${circ(34, WH, .4)}${ring(12, () => M.drop(46, 1.2, WH, .75))}${ring(12, () => M.drop(60, 1, '#1f4f9c', .45), 15)}
    ${ring(24, () => M.dot(72, 1.3, WH, .6))}${ring(24, () => M.drop(84, .85, WH, .45), 7.5)}`,
  nuageux: () => `${ring(14, () => M.dot(33, 6.5, WH, .7))}${ring(14, () => M.dot(45, 4, '#7d8a9b', .28), 12.9)}
    ${ring(20, () => M.dot(59, 5, WH, .5))}${ring(28, () => M.dot(73, 3, WH, .55))}${ring(28, () => M.dot(84, 4.6, '#7d8a9b', .2), 6.4)}`,
  vent: () => `${circ(28, WH, .6)}${ring(8, () => M.arm(29, 90, 2.4, WH, .7, 18))}${ring(8, () => M.arm(31, 80, 1.3, '#2f8f80', .45, 14), 22.5)}
    ${ring(8, () => M.leafy(58, 1, .85), 11)}${ring(16, () => M.dot(76, 1.4, WH, .7), 5)}`,
  arc: () => `${['#e8574e', '#f39a3c', '#f6d04a', '#6cc06a', '#4b9be0', '#8a6ad8'].map((c, i) => circ(30 + i * 4, c, .5, 3.2)).join('')}
    ${ring(16, () => M.dot(62, 2.2, WH, .8))}${ring(32, () => M.ray(70, 92, 2, WH, .5), 5.6)}${circ(88, WH, .4, .8, '1 3')}`,
  canicule: () => `${wavy(30, 2.4, 10, WH, .75, 1.8)}${ring(16, () => M.ray(34, 64, 4, '#ffe08a', .55))}${wavy(52, 3, 14, WH, .45)}
    ${ring(16, () => M.ray(56, 70, 2.4, '#fff3d6', .4), 11.25)}${wavy(76, 3, 18, WH, .35)}${wavy(88, 3, 22, '#ffe08a', .3)}`,
  tempete: () => `${circ(28, WH, .45)}${ring(10, () => M.arm(29, 95, 2.6, WH, .45, 30))}${ring(10, () => M.arm(31, 75, 1.3, '#c3c8db', .5, 22), 18)}
    ${ring(10, i => M.leafy(48 + (i % 3) * 14, .9, .75), 9)}${ring(20, () => M.dot(84, 1.3, WH, .5))}`,
  orage: () => `${circ(28, '#ffd43b', .45)}${ring(8, () => M.zig(30, 78, '#ffd43b', .75))}${ring(8, () => M.drop(52, 1, '#a9c3ee', .6), 22.5)}
    ${ring(16, () => M.dot(70, 1.4, WH, .45), 11.25)}${ring(8, () => M.drop(86, .9, '#a9c3ee', .45), 22.5)}${circ(92, '#ffd43b', .25, 1, '2 4')}`,
  neige: () => `${circ(28, WH, .7)}${ring(6, () => M.crystal(29, 90, WH, .6))}${ring(12, () => M.flake(56, 4.5, WH, .85), 15)}
    ${ring(24, () => M.dot(72, 1.5, WH, .85))}${ring(12, () => M.flake(84, 3.5, WH, .7))}`,
  grele: () => `${circ(28, WH, .6)}${ring(10, () => M.dot(37, 3.4, 'url(#bk-ice)', 1, '#6f8a9b'))}${ring(15, () => M.dot(51, 2.8, 'url(#bk-ice)', .95, '#6f8a9b'), 12)}
    ${ring(20, () => M.dot(65, 2.3, 'url(#bk-ice)', .9, '#6f8a9b'))}${ring(26, () => M.dot(79, 2, WH, .8), 7)}${ring(32, () => M.dot(90, 1.6, WH, .6))}`,
};

export const isDark = w => w === 'tempete' || w === 'orage' || w === 'canicule';

// Dos complet en SVG. Le nom, petit et discret, est écrit en haut et en bas (retourné).
export function backSVG(w, { text = true } = {}) {
  const [a, b] = BACK_BG[w];
  const W = WEATHERS[w], ink = isDark(w) ? '#ffffff' : '#2a2a2a';
  const name = (W.event ? '⚡ ' : '') + W.name.toUpperCase();
  const tw = name.length * 4.1 + (W.event ? 15 : 10);
  const label = `<rect x="${f1(50 - tw / 2)}" y="8" width="${f1(tw)}" height="9" rx="4.5" fill="${a}" fill-opacity=".85"/>
    <text x="50" y="12.5" dy=".36em" text-anchor="middle" font-size="5.6" font-weight="800" letter-spacing="1.1" fill="${ink}" fill-opacity=".8" font-family="ui-rounded, 'SF Pro Rounded', system-ui, sans-serif">${name}</text>`;
  return `<svg class="art" viewBox="0 0 100 140" aria-hidden="true">${BACK_DEFS}
    <defs>
      <linearGradient id="bk-${w}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${a}"/></linearGradient>
      <radialGradient id="bk-med-${w}" cx=".5" cy=".3" r=".75"><stop offset="0" stop-color="${b}" stop-opacity=".75"/><stop offset="1" stop-color="${b}"/></radialGradient>
    </defs>
    <rect x="0" y="0" width="100" height="140" rx="8" fill="url(#bk-${w})"/>
    <rect x="0" y="0" width="100" height="140" rx="8" fill="url(#bk-grain)"/>
    <g transform="translate(50 70)">${PATTERN[w]()}
      <circle r="25" fill="${b}" fill-opacity=".35"/>
      <circle r="24" fill="${a}"/>
      <circle r="24" fill="url(#bk-med-${w})" stroke="#fff" stroke-width="1.8"/>
      <circle r="21.4" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width=".6"/>
      <ellipse cx="0" cy="-13" rx="15" ry="7" fill="#fff" fill-opacity=".18"/>
      <g transform="scale(.48) translate(-50 -45)">${BACK_ART[w]()}</g></g>
    <rect x="4" y="4" width="92" height="132" rx="6" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="1.3"/>
    ${text ? `${label}<g transform="rotate(180 50 70)">${label}</g>` : ''}
  </svg>`;
}

export { WEATHERS };
