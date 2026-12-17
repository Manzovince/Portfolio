// Briques communes aux thèmes : cadre, index de coin, pouvoir, nom de figure, hasard déterministe.
import { FACE_POWER } from '../powers.js';

export const f = n => Math.round(n * 100) / 100;
export const TAU = Math.PI * 2;
export const LABELS = ['', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'V', 'D', 'R'];
export const CX = 125, CY = 162;

export function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

export function frame(t, inner) {
  return `<svg viewBox="0 0 250 350" xmlns="http://www.w3.org/2000/svg">`
    + `<rect x="1.5" y="1.5" width="247" height="347" rx="16" fill="${t.paper}" stroke="${t.edge}" stroke-width="3"/>${inner}</svg>`;
}

// glyph(su, cx, cy, r, couleur) → svg
export function corner(t, r, su) {
  const c = t.colors[su], lab = LABELS[r], fs = lab.length > 1 ? 34 : 40;
  const g = `<text x="31" y="55" font-family="${t.font}" font-weight="700" font-size="${fs}" fill="${c}" text-anchor="middle" letter-spacing="-2">${lab}</text>${t.glyph(su, 31, 79, 10, c)}`;
  return `<g>${g}</g><g transform="rotate(180 125 175)">${g}</g>`;
}

export function power(t, r) {
  const lines = FACE_POWER[r], x = 112, maxW = 150;
  const line = (txt, y) => {
    const fs = Math.min(19, maxW / (txt.length * 0.6)).toFixed(1);
    return `<text x="${x}" y="${y}" font-family="${t.font}" font-size="${fs}" font-weight="600" fill="${t.ink}" text-anchor="middle">${txt}</text>`;
  };
  return `<line x1="${x - 22}" y1="268" x2="${x + 22}" y2="268" stroke="${t.ink}" stroke-opacity=".25" stroke-width="1.5"/>`
    + line(lines[0], 296) + line(lines[1], 319);
}

export function nameLabel(t, txt) {
  return `<text x="${CX}" y="40" font-family="${t.font}" font-size="12" font-weight="600" letter-spacing="3.5" fill="${t.ink}" fill-opacity=".55" text-anchor="middle">${txt.toUpperCase()}</text>`;
}

// positions en rangées (planche, banc) — nombre d'éléments par rangée selon le rang
export const ROWS = { 1: [1], 2: [1, 1], 3: [2, 1], 4: [2, 2], 5: [2, 1, 2], 6: [2, 2, 2], 7: [2, 3, 2], 8: [3, 2, 3], 9: [3, 3, 3], 10: [3, 4, 3] };
export function rowSize(n) { return n === 1 ? 46 : n <= 4 ? 27 : n <= 7 ? 22 : 19; }
export function rowPositions(n, { top = 92, bottom = 232, gap } = {}) {
  const rows = ROWS[n], out = [], sz = rowSize(n), g = gap || sz * 2.35;
  const H = bottom - top;
  rows.forEach((k, i) => {
    const y = rows.length === 1 ? CY : top + H * i / (rows.length - 1);
    for (let j = 0; j < k; j++) out.push([CX + (j - (k - 1) / 2) * g, y, i, j]);
  });
  return out;
}

// assemble une face complète à partir d'un thème { art(n, su, c, id), figure(r, su, c, id), ... }
export function makeFace(t) {
  return id => {
    const r = (id >> 2) + 1, su = id & 3, c = t.colors[su];
    const body = r <= 10 ? t.art(r, su, c, id) : t.figure(r, su, c, id) + nameLabel(t, t.figureNames[r]);
    return frame(t, (t.decor ? t.decor(id) : '') + body + power(t, r) + corner(t, r, su));
  };
}
