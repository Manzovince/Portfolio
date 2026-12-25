// Dessin des faces : points, nombres, romains, symboles, texte/émojis, dessins au doigt. Et l'atlas de texture d'un dé.
// Symboles : tracés pleins sur une grille de 24, remplissage pair-impair. { t: trait } = tracé au trait.
const rond = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const etoile = (k, R, r, a0 = -90) => { let s = ''; for (let i = 0; i < k * 2; i++) { const a = (a0 + i * 180 / k) * Math.PI / 180, q = i % 2 ? r : R; s += (i ? 'L' : 'M') + (12 + Math.cos(a) * q).toFixed(2) + ' ' + (12 + Math.sin(a) * q).toFixed(2); } return s + 'z'; };
const fleche = 'M12 2.5L20.5 11.5H15.2V21.5H8.8V11.5H3.5z';
export const SYMBOLES = {
  coeur: ['Cœur', 'M12 21C5.5 15.8 2 12.4 2 8.3 2 5.2 4.4 3 7.2 3 9.2 3 11 4 12 5.8 13 4 14.8 3 16.8 3 19.6 3 22 5.2 22 8.3 22 12.4 18.5 15.8 12 21z'],
  carreau: ['Carreau', 'M12 1.5L20 12 12 22.5 4 12z'],
  trefle: ['Trèfle', rond(12, 7, 4.6) + rond(6.7, 14, 4.6) + rond(17.3, 14, 4.6) + 'M10.4 11h3.2l.4 6 2.4 4.5H7.6L10 17z', 'nonzero'],
  pique: ['Pique', 'M12 2C15.5 6.5 21 9.5 21 14 21 16.8 19 18.6 16.7 18.6 15.2 18.6 14 18 13.2 17L15.6 22H8.4L10.8 17C10 18 8.8 18.6 7.3 18.6 5 18.6 3 16.8 3 14 3 9.5 8.5 6.5 12 2z'],
  etoile: ['Étoile', etoile(5, 11, 4.6)],
  soleil: ['Soleil', rond(12, 12, 4.8) + [0, 45, 90, 135, 180, 225, 270, 315].map(a => { const p = (r, d) => { const q = (a + d) * Math.PI / 180; return (12 + Math.cos(q) * r).toFixed(2) + ' ' + (12 + Math.sin(q) * r).toFixed(2); }; return `M${p(6.6, -13)}L${p(11.3, 0)}L${p(6.6, 13)}z`; }).join('')],
  lune: ['Lune', 'M15 2.2A10 10 0 1 0 21.8 15.8 8.6 8.6 0 0 1 15 2.2z'],
  nuage: ['Nuage', 'M6.5 19.5A5 5 0 0 1 6 9.6 6.6 6.6 0 0 1 18.4 9.2 5.2 5.2 0 0 1 17.5 19.5z'],
  goutte: ['Goutte', 'M12 1.8C15.5 6.8 19 10.8 19 15A7 7 0 0 1 5 15C5 10.8 8.5 6.8 12 1.8z'],
  flamme: ['Flamme', 'M12.6 1.5C13.4 5.6 19.5 8.6 19.5 14.8A7.5 7.5 0 0 1 4.5 14.8C4.5 12 6 10 7.4 8.6 7.6 10.4 8.4 11.6 9.6 12 9.2 8 10 4.2 12.6 1.5zM12.4 13.2C11.6 15 9.4 15.8 9.4 18A2.8 2.8 0 0 0 15 18C15 15.9 13.2 15 12.4 13.2z'],
  eclair: ['Éclair', 'M14 1.5L4 13.8H10.8L9.4 22.5 20 9.6H13z'],
  flocon: ['Flocon', 'M12 2V22M3.3 7L20.7 17M20.7 7L3.3 17M9.4 3.8L12 6.4 14.6 3.8M9.4 20.2L12 17.6 14.6 20.2M3.6 10.4L7.1 9.2 6.4 5.4M20.4 13.6L16.9 14.8 17.6 18.6M20.4 10.4L16.9 9.2 17.6 5.4M3.6 13.6L7.1 14.8 6.4 18.6', 't'],
  haut: ['Flèche haut', fleche], droite: ['Flèche droite', fleche, 'r90'], bas: ['Flèche bas', fleche, 'r180'], gauche: ['Flèche gauche', fleche, 'r270'],
  tourne: ['Rejouer', 'M19.5 12A7.5 7.5 0 1 1 16.6 6.1M17.4 1.8V7H12.2', 't'],
  crane: ['Crâne', 'M12 2A9 9 0 0 0 3 11C3 14 4.4 16.3 6.6 17.6V21.5H17.4V17.6C19.6 16.3 21 14 21 11A9 9 0 0 0 12 2z' + rond(8.4, 11.4, 2.2) + rond(15.6, 11.4, 2.2) + 'M12 13.8L13.4 16.4H10.6z'],
  epee: ['Épée', 'M21.5 2.5L20.8 7.2 10.6 17.4 12.4 19.2 11 20.6 8 17.6 4.6 21 3 19.4 6.4 16 3.4 13 4.8 11.6 6.6 13.4 16.8 3.2z'],
  bouclier: ['Bouclier', 'M12 1.8L20.5 4.6V11.5C20.5 16.6 17 20.4 12 22.3 7 20.4 3.5 16.6 3.5 11.5V4.6zM12 5L6.4 6.8V11.5C6.4 15 8.6 17.7 12 19.2z'],
  couronne: ['Couronne', 'M2.5 6L7.5 10.5 12 3.5 16.5 10.5 21.5 6 19.6 17H4.4zM4.6 18.6H19.4V21H4.6z'],
  cle: ['Clé', 'M8 5.5A6.5 6.5 0 1 0 14 14.2H16V17H19V14.2H22.5V10.8H14.4A6.5 6.5 0 0 0 8 5.5z' + rond(7.6, 12, 2.3)],
  oeil: ['Œil', 'M1.5 12C4.5 7.2 8 5 12 5 16 5 19.5 7.2 22.5 12 19.5 16.8 16 19 12 19 8 19 4.5 16.8 1.5 12z' + rond(12, 12, 4.6) + rond(12, 12, 2)],
  poisson: ['Poisson', 'M1.8 12C4.4 7.6 8 5.8 11.6 5.8 14.6 5.8 16.8 7.4 18.4 9.8L22.4 6.6V17.4L18.4 14.2C16.8 16.6 14.6 18.2 11.6 18.2 8 18.2 4.4 16.4 1.8 12z' + rond(7.2, 10.8, 1.3)],
  chat: ['Chat', 'M4 2.5L9 6.2A11 11 0 0 1 15 6.2L20 2.5 21 13C21 18 17 21.5 12 21.5 7 21.5 3 18 3 13z' + rond(8.4, 12.6, 1.5) + rond(15.6, 12.6, 1.5) + 'M10.6 15.8H13.4L12 17.5z'],
  oiseau: ['Oiseau', 'M2 5.2C7 4.4 9.6 6.8 11 9.6 12 5.6 15 3.8 18 4.6 19 4.9 19.6 5.6 20 6.4L23 7.4 20 8.8C19.8 15 16.4 18.6 11 19L7.5 22.4 8 18.6C4.4 16.8 2.2 12.4 2 5.2z'],
  patte: ['Patte', 'M12 11.5C15 11.5 18.4 15.4 18.4 18.4 18.4 20.6 16.8 21.6 15 21.2 13 20.8 11 20.8 9 21.2 7.2 21.6 5.6 20.6 5.6 18.4 5.6 15.4 9 11.5 12 11.5z' + rond(4.2, 11.2, 2.2) + rond(8.8, 5.6, 2.5) + rond(15.2, 5.6, 2.5) + rond(19.8, 11.2, 2.2)],
  feuille: ['Feuille', 'M20.8 3.2C21.6 13.4 17.4 19.6 9.6 19 8.2 18.9 7 18.4 6.2 17.8L3.6 21.4 2 20.2 13.6 8.4 5 14.6C4.2 7 11 2.6 20.8 3.2z'],
  fleur: ['Fleur', [0, 72, 144, 216, 288].map(a => rond(+(12 + Math.sin(a * Math.PI / 180) * 5.8).toFixed(2), +(12 - Math.cos(a * Math.PI / 180) * 5.8).toFixed(2), 4.2)).join(''), 'fleur'],
  arbre: ['Arbre', 'M12 1.5L18 9H15.4L20.5 16.5H13.6V22.5H10.4V16.5H3.5L8.6 9H6z'],
  montagne: ['Montagne', 'M1 20.5L9 5.5 13.4 13.6 16 9.4 23 20.5zM9 9.4L6.8 13.6 9 12.6 11.2 13.6z'],
  vague: ['Vague', 'M2 8.5C4.5 5.5 7 5.5 9 8.5S13.500 11.5 15.500 8.500 20 5.500 22 8.500M2 16.500C4.500 13.500 7 13.500 9 16.500S13.500 19.500 15.500 16.500 20 13.500 22 16.500', 't'],
  ancre: ['Ancre', 'M12 7.400V21M7 11H17M3.500 13.500C4 18.500 8 21 12 21S20 18.500 20.500 13.500M12 2.600A2.400 2.400 0 1 0 12 7.400 2.400 2.400 0 1 0 12 2.600', 't'],
  maison: ['Maison', 'M12 2L22.500 11.500H19.500V21.500H14.200V15H9.800V21.500H4.500V11.500H1.500z'],
  fusee: ['Fusée', 'M12 1.500C16 5 17 9.500 16.600 13.500L20 17.500 18.800 21 15 18.500H9L5.200 21 4 17.500 7.400 13.500C7 9.500 8 5 12 1.500zM10.300 19.800H13.700L12 23.500z' + rond(12, 9.400, 2.200)],
  note: ['Musique', 'M9 3.500L20 1.500V16.500A3.600 3.200 0 1 1 17.400 13.500V6.200L11.600 7.300V18.800A3.600 3.200 0 1 1 9 15.800z'],
  cafe: ['Tasse', 'M3 7H17.500V8.500H18.500A4 4 0 0 1 18.500 16.500H16.900A6 6 0 0 1 11.500 20H9A6 6 0 0 1 3 14zM17.500 10.800V14.200H18.500A1.700 1.700 0 0 0 18.500 10.800zM6.500 1.800H8.300V5.200H6.500zM11.700 1.800H13.500V5.200H11.700z'],
  coche: ['Oui', 'M8.800 20.500L1.800 13.400 4.900 10.300 8.800 14.300 19.100 3.800 22.200 6.900z'],
  croix: ['Non', 'M5.300 2.200L12 8.900 18.700 2.200 21.800 5.300 15.100 12 21.800 18.700 18.700 21.800 12 15.100 5.300 21.800 2.200 18.700 8.900 12 2.200 5.300z'],
  question: ['Question', 'M6.500 8.200C6.500 4.800 9 3 12 3S17.500 4.900 17.500 7.900C17.500 11.600 12.200 11.600 12.200 15.600M12.200 20V20.600', 't'],
  cercle: ['Cercle', rond(12, 12, 9.500)], triangle: ['Triangle', 'M12 2.500L22.500 20.800H1.500z'], carre: ['Carré', 'M3.500 3.500H20.500V20.500H3.500z'],
  pile: ['Rosace', etoile(12, 11, 7.500) + rond(12, 12, 4.500)],
};
const P2 = {};
function symbole(ctx, id, s, coul) {
  const d = SYMBOLES[id] || SYMBOLES.question, mode = d[2] || '';
  P2[id] = P2[id] || new Path2D(d[1]);
  ctx.save(); if (mode[0] === 'r') ctx.rotate(+mode.slice(1) * Math.PI / 180);
  ctx.scale(s / 24, s / 24); ctx.translate(-12, -12);
  if (mode === 't') { ctx.strokeStyle = coul; ctx.lineWidth = 2.7; ctx.lineCap = ctx.lineJoin = 'round'; ctx.stroke(P2[id]); }
  else {
    ctx.fillStyle = coul; ctx.fill(P2[id], mode === 'nonzero' || mode === 'fleur' ? 'nonzero' : 'evenodd');
    if (mode === 'fleur') { ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(12, 12, 2.6, 0, 7); ctx.fill(); }
  }
  ctx.restore();
}

const PTS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]] };
PTS[5] = [...PTS[4], [0, 0]]; PTS[6] = [...PTS[4], [-1, 0], [1, 0]]; PTS[7] = [...PTS[6], [0, 0]]; PTS[8] = [...PTS[6], [0, -1], [0, 1]]; PTS[9] = [...PTS[8], [0, 0]];
function points(v, rho, carre) { // positions + rayon
  if (v <= 9) { const e = rho * (carre ? .54 : .47); return { p: PTS[v].map(([x, y]) => [x * e, y * e]), r: rho * (carre ? .185 : v > 6 ? .15 : .17) }; }
  const p = [], c = Math.sqrt(v); for (let i = 0; i < v; i++) { const r = Math.sqrt((i + .5) / v) * rho * .8, a = i * 2.39996; p.push([Math.cos(a) * r, Math.sin(a) * r]); }
  return { p, r: rho * .62 / c };
}
const ROM = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
export const romain = v => { let s = ''; for (const [n, r] of ROM) while (v >= n) { s += r; v -= n; } return s; };
export const valeur = f => f.k === 'pts' || f.k === 'num' || f.k === 'rom' ? +f.v : f.k === 'txt' && /^[+-]?\d+$/.test(String(f.v).trim()) ? +f.v : null;
export const nomFace = f => f.k === 'sym' ? (SYMBOLES[f.v]?.[0] || '?') : f.k === 'des' ? 'dessin' : f.k === 'vide' ? 'vide' : f.k === 'rom' ? romain(f.v) : String(f.v);

/** Trace une face centrée sur (0,0), haut vers -y, dans un cercle de rayon rho. */
export function trace(ctx, face, rho, look, coul, opt = {}) {
  const { k, v } = face, larg = opt.l || 0;
  if (k === 'vide') return;
  if (k === 'pts') {
    const { p, r } = points(Math.max(1, Math.min(30, v | 0)), rho, opt.carre), R = r * (look.pt || 1);
    for (const [x, y] of p) {
      ctx.save(); ctx.translate(x, y); ctx.fillStyle = ctx.strokeStyle = coul; ctx.beginPath();
      if (look.pips === 'carre') ctx.rect(-R, -R, 2 * R, 2 * R);
      else if (look.pips === 'graine') { ctx.rotate(Math.atan2(y, x) + Math.PI / 2 + (x || y ? 0 : .4)); ctx.moveTo(0, -R * 1.35); ctx.bezierCurveTo(R * 1.1, 0, R * .9, R * 1.2, 0, R * 1.2); ctx.bezierCurveTo(-R * .9, R * 1.2, -R * 1.1, 0, 0, -R * 1.35); }
      else ctx.arc(0, 0, R, 0, 7);
      if (look.pips === 'anneau') { ctx.lineWidth = R * .34; ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, R * .36, 0, 7); }
      if (look.pips === 'cerne') { ctx.lineWidth = R * .3; ctx.stroke(); } else ctx.fill();
      ctx.restore();
    }
    return;
  }
  if (k === 'sym') return symbole(ctx, v, rho * 1.42 * Math.min(1.25, look.taille || 1), coul);
  if (k === 'des') {
    ctx.strokeStyle = ctx.fillStyle = coul; ctx.lineCap = ctx.lineJoin = 'round';
    for (const t of v || []) {
      ctx.lineWidth = t.w * rho; ctx.beginPath();
      if (t.p.length < 3) { ctx.arc(t.p[0] * rho, t.p[1] * rho, t.w * rho / 2, 0, 7); ctx.fill(); continue; }
      ctx.moveTo(t.p[0] * rho, t.p[1] * rho);
      for (let i = 2; i < t.p.length - 2; i += 2) ctx.quadraticCurveTo(t.p[i] * rho, t.p[i + 1] * rho, (t.p[i] + t.p[i + 2]) / 2 * rho, (t.p[i + 1] + t.p[i + 3]) / 2 * rho);
      ctx.lineTo(t.p[t.p.length - 2] * rho, t.p[t.p.length - 1] * rho); ctx.stroke();
    }
    return;
  }
  let s = k === 'rom' ? romain(v) : String(v).trim(); if (!s) return;
  let lignes = [s]; if (k === 'txt' && s.length > 6 && s.includes(' ')) { const m = s.split(' '); let b = 1, e = 99; for (let i = 1; i < m.length; i++) { const d = Math.abs(m.slice(0, i).join(' ').length - m.slice(i).join(' ').length); if (d < e) { e = d; b = i; } } lignes = [m.slice(0, b).join(' '), m.slice(b).join(' ')]; }
  const emo = /\p{Extended_Pictographic}/u.test(s), fam = (look.police || '"Avenir Next", "Helvetica Neue", Arial, sans-serif') + ', "Apple Color Emoji"', gr = look.gras || 700;
  ctx.font = `${gr} 100px ${fam}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = coul;
  const m = lignes.map(l => ctx.measureText(l)), w = Math.max(...m.map(q => q.width)), ref = ctx.measureText(emo ? s : '0'), cap = Math.max(40, ref.actualBoundingBoxAscent + (emo ? ref.actualBoundingBoxDescent : 0));
  const pas = cap * 1.35, h = cap + pas * (lignes.length - 1), T = k === 'txt' ? Math.min(1.1, look.taille || 1) : look.taille || 1;
  const e = larg ? Math.min(rho * 1.75 / h, larg / w) : Math.min(rho * (emo ? 1.05 : .9) / Math.hypot(w / 2, h / 2), rho * (emo ? 1.45 : 1.02) / h) * T;
  ctx.save(); ctx.scale(e, e);
  lignes.forEach((l, i) => ctx.fillText(l, 0, -h / 2 + cap + i * pas - (emo ? ref.actualBoundingBoxDescent : 0)));
  if (k === 'num' && (v === 6 || v === 9) && opt.n > 8) ctx.fillRect(-w * .5, h / 2 + cap * .14, w, cap * .12);
  ctx.restore();
}

export const MONO = '#ff00ff'; // couleur-clé : le shader la remplace par l'encre du style, les émojis gardent leurs couleurs
export function atlas(faces, g, look, ppcm = 190) {
  const F = g.marked, cell = Math.min(Math.floor(2048 / g.cols), Math.max(64, Math.round(2 * g.circ * ppcm))), c = document.createElement('canvas');
  c.width = cell * g.cols; c.height = cell * g.rows;
  const x = c.getContext('2d'), k = cell / 2 / g.circ;
  for (let i = 0; i < F; i++) {
    const cx = (i % g.cols + .5) * cell, cy = (Math.floor(i / g.cols) + .5) * cell, f = g.faces[i];
    x.save(); x.beginPath(); x.rect(cx - cell / 2, cy - cell / 2, cell, cell); x.clip();
    for (const l of g.labels[i]) {
      x.save(); x.translate(cx + (l.x - f.c[0]) * k, cy - (l.y - f.c[1]) * k); x.rotate(-l.a);
      trace(x, faces[l.value] || { k: 'vide' }, l.r * k * (l.l || g.labels[i].length > 1 ? 1 : .94), g.labels[i].length > 1 ? { ...look, taille: 1 } : look, MONO, { n: g.n, l: l.l ? l.l * k : 0, carre: g.n === 6 });
      x.restore();
    }
    x.restore();
  }
  return c;
}
/** Petite image d'une face pour l'interface. */
export function vignette(face, px, coul, look = {}) {
  const d = Math.min(3, devicePixelRatio || 1), c = document.createElement('canvas'); c.width = c.height = px * d; c.style.width = c.style.height = px + 'px';
  const x = c.getContext('2d'); x.translate(px * d / 2, px * d / 2); trace(x, face, px * d * .5, { ...look, taille: 1.1 }, coul, { carre: true });
  return c;
}
