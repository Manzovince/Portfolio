// Thème « Géométrie » — couleurs = formes, ordonnées par nombre de côtés : ▲ 3 < ■ 4 < ⬢ 6 < ● ∞.
// Cartes 1–10 : N formes posées sur les sommets d'un polygone à N côtés.
// Figures : V « Passeur » (forme coupée qui glisse), D « Gardienne » (anneaux), R « Souverain » (rayons).

import { FACE_POWER } from '../powers.js';

export const id = 'geo';
export const name = 'Géométrie';
export const suitNames = ['Triangle', 'Carré', 'Hexagone', 'Cercle'];
export const suitChars = ['▲', '■', '⬢', '●'];
export const colors = ['#d4502f', '#2a5c9e', '#d99b14', '#2b2a27'];
export const textColors = ['#d4502f', '#2a5c9e', '#b98309', '#2b2a27'];
export const orderNote = 'selon le nombre de côtés';
export const mini = su => glyph(su, 0, 0, 10, `fill="${colors[su]}"`);
export const figureNames = { 11: 'Passeur', 12: 'Gardienne', 13: 'Souverain' };
export const labels = ['', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'V', 'D', 'R'];

const PAPER = '#f6f2e9', EDGE = '#dcd4c4', INK = '#2b2a27';
const FONT = `'Futura','Avenir Next','Century Gothic','Trebuchet MS',Arial,sans-serif`;
const f = n => Math.round(n * 100) / 100;
const TAU = Math.PI * 2;

export function glyph(su, cx, cy, r, attr = '') {
  if (su === 0) {
    const R = r * 1.16, pts = [];
    for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i * TAU / 3; pts.push(f(cx + R * Math.cos(a)) + ',' + f(cy + r * 0.16 + R * Math.sin(a))); }
    return `<polygon points="${pts.join(' ')}" ${attr}/>`;
  }
  if (su === 1) { const s = r * 1.5; return `<rect x="${f(cx - s / 2)}" y="${f(cy - s / 2)}" width="${f(s)}" height="${f(s)}" ${attr}/>`; }
  if (su === 2) {
    const R = r * 0.98, pts = [];
    for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + i * TAU / 6; pts.push(f(cx + R * Math.cos(a)) + ',' + f(cy + R * Math.sin(a))); }
    return `<polygon points="${pts.join(' ')}" ${attr}/>`;
  }
  return `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r * 0.86)}" ${attr}/>`;
}

function corner(r, su, c) {
  const lab = labels[r], fs = lab.length > 1 ? 36 : 42;
  const g = `<text x="31" y="56" font-family="${FONT}" font-weight="700" font-size="${fs}" fill="${c}" text-anchor="middle" letter-spacing="-2">${lab}</text>${glyph(su, 31, 80, 9, `fill="${c}"`)}`;
  return `<g>${g}</g><g transform="rotate(180 125 175)">${g}</g>`;
}

const CX = 125, CY = 162;

function pointsArt(n, su, c) {
  const line = `stroke="${INK}" stroke-opacity=".32" stroke-width="1.6" fill="none"`;
  if (n === 1) {
    return `<circle cx="${CX}" cy="${CY}" r="74" ${line}/><circle cx="${CX}" cy="${CY}" r="86" stroke="${INK}" stroke-opacity=".12" stroke-width="1" fill="none"/>`
      + glyph(su, CX, CY, 46, `fill="${c}"`);
  }
  if (n === 2) {
    return `<line x1="${CX}" y1="${CY - 58}" x2="${CX}" y2="${CY + 58}" ${line}/>`
      + glyph(su, CX, CY - 58, 28, `fill="${c}"`) + glyph(su, CX, CY + 58, 28, `fill="${c}"`);
  }
  const R = n <= 4 ? 60 : n <= 7 ? 66 : 70;
  const off = -Math.PI / 2 + (n % 2 === 0 ? Math.PI / n : 0);
  const V = [];
  for (let i = 0; i < n; i++) V.push([CX + R * Math.cos(off + i * TAU / n), CY + R * Math.sin(off + i * TAU / n)]);
  const poly = V.map(v => f(v[0]) + ',' + f(v[1])).join(' ');
  const sr = Math.min(24, R * Math.sin(Math.PI / n) * 0.6);
  return `<polygon points="${poly}" fill="${c}" fill-opacity=".07" stroke="${INK}" stroke-opacity=".32" stroke-width="1.6"/>`
    + `<circle cx="${CX}" cy="${CY}" r="2.6" fill="${INK}" fill-opacity=".45"/>`
    + V.map(v => glyph(su, v[0], v[1], sr, `fill="${c}"`)).join('');
}

function label(txt) {
  return `<text x="${CX}" y="40" font-family="${FONT}" font-size="12" font-weight="600" letter-spacing="3.5" fill="${INK}" fill-opacity=".5" text-anchor="middle">${txt.toUpperCase()}</text>`;
}

// pouvoir de la carte, en bas, à l'écart de l'index du coin bas-droit
function power(r) {
  const lines = FACE_POWER[r], x = 112, maxW = 150;
  const t = (txt, y) => {
    const fs = Math.min(19, maxW / (txt.length * 0.6)).toFixed(1);
    return `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${fs}" font-weight="600" fill="${INK}" text-anchor="middle">${txt}</text>`;
  };
  return `<line x1="${x - 22}" y1="268" x2="${x + 22}" y2="268" stroke="${INK}" stroke-opacity=".25" stroke-width="1.5"/>`
    + t(lines[0], 296) + t(lines[1], 319);
}

function passeur(su, c, id) {
  // forme coupée en diagonale : la moitié haute glisse hors de sa place
  const lo = `cgl${id}`, hi = `cgh${id}`;
  const dx = 15, dy = -15;
  return `<defs><clipPath id="${lo}"><polygon points="0,${CY + CX} 250,${CY - CX} 250,350 0,350"/></clipPath>`
    + `<clipPath id="${hi}"><polygon points="0,0 250,0 250,${CY - CX} 0,${CY + CX}"/></clipPath></defs>`
    + `<g clip-path="url(#${lo})">${glyph(su, CX, CY, 62, `fill="${c}"`)}</g>`
    + `<g clip-path="url(#${hi})"><g transform="translate(${dx} ${dy})">${glyph(su, CX, CY, 62, `fill="none" stroke="${c}" stroke-width="5" stroke-linejoin="round"`)}</g></g>`
    + `<line x1="${CX - 88}" y1="${CY + 88}" x2="${CX + 88}" y2="${CY - 88}" stroke="${INK}" stroke-opacity=".45" stroke-width="1.6" stroke-dasharray="5 6"/>`
    + `<path d="M${CX + 62} ${CY - 92} l14 -14 m0 0 h-11 m11 0 v11" stroke="${INK}" stroke-opacity=".6" stroke-width="2" fill="none" stroke-linecap="round"/>`
    + label(figureNames[11]);
}

function gardienne(su, c) {
  const ring = (r, o) => glyph(su, CX, CY, r, `fill="none" stroke="${c}" stroke-opacity="${o}" stroke-width="5" stroke-linejoin="round"`);
  const m = 80, L = 16, tick = (x, y, sx, sy) => `<path d="M${x} ${y + sy * L} V${y} H${x + sx * L}" stroke="${INK}" stroke-opacity=".55" stroke-width="2" fill="none"/>`;
  return ring(70, 1) + ring(53, .65) + ring(36, .38) + glyph(su, CX, CY, 18, `fill="${c}"`)
    + tick(CX - m, CY - m, 1, 1) + tick(CX + m, CY - m, -1, 1) + tick(CX - m, CY + m, 1, -1) + tick(CX + m, CY + m, -1, -1)
    + label(figureNames[12]);
}

function souverain(su, c) {
  let rays = '';
  for (let i = 0; i < 24; i++) {
    const a = i * TAU / 24, r1 = 70, r2 = i % 2 ? 82 : 94;
    rays += `<line x1="${f(CX + r1 * Math.cos(a))}" y1="${f(CY + r1 * Math.sin(a))}" x2="${f(CX + r2 * Math.cos(a))}" y2="${f(CY + r2 * Math.sin(a))}"/>`;
  }
  return `<g stroke="${INK}" stroke-opacity=".55" stroke-width="2.4" stroke-linecap="round">${rays}</g>`
    + glyph(su, CX, CY, 54, `fill="${c}"`)
    + glyph(su, CX, CY, 20, `fill="${PAPER}"`)
    + label(figureNames[13]);
}

function frame(inner) {
  return `<svg viewBox="0 0 250 350" xmlns="http://www.w3.org/2000/svg">`
    + `<rect x="1.5" y="1.5" width="247" height="347" rx="16" fill="${PAPER}" stroke="${EDGE}" stroke-width="3"/>${inner}</svg>`;
}

export function face(id) {
  const r = (id >> 2) + 1, su = id & 3, c = colors[su];
  let body;
  if (r <= 10) body = pointsArt(r, su, c);
  else if (r === 11) body = passeur(su, c, id);
  else if (r === 12) body = gardienne(su, c);
  else body = souverain(su, c);
  return frame(body + power(r) + corner(r, su, c));
}

export function back() {
  const BG = '#24272c';
  let marks = '';
  for (let y = 0; y < 15; y++) for (let x = 0; x < 11; x++) {
    const su = (x + y * 2) & 3, cx = 21 + x * 20.8, cy = 22 + y * 21.8;
    marks += glyph(su, cx, cy, 2.6, `fill="${PAPER}" fill-opacity=".13"`);
  }
  return `<svg viewBox="0 0 250 350" xmlns="http://www.w3.org/2000/svg">`
    + `<rect x="1.5" y="1.5" width="247" height="347" rx="16" fill="${BG}" stroke="#14161a" stroke-width="3"/>`
    + marks
    + `<rect x="13" y="13" width="224" height="324" rx="10" fill="none" stroke="${PAPER}" stroke-opacity=".3" stroke-width="2"/>`
    + `<circle cx="125" cy="175" r="66" fill="${BG}"/>`
    + glyph(3, 125, 175, 70, `fill="none" stroke="${PAPER}" stroke-opacity=".75" stroke-width="3"`)
    + glyph(2, 125, 175, 50, `fill="${colors[2]}"`)
    + glyph(1, 125, 175, 27, `fill="${colors[1]}"`)
    + glyph(0, 125, 175, 13, `fill="${colors[0]}"`)
    + `</svg>`;
}

// fond de table propre au thème
export const tableCss = { '--table': '#e8e3d9', '--table-line': 'rgba(43,42,39,.06)', '--ink': INK, '--paper': PAPER };
