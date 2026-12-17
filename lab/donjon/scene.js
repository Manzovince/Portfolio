// Vue subjective minimaliste : trait noir sur papier (SVG 400×300).
const R = [[0, 0, 400, 300], [70, 52, 330, 248], [125, 94, 275, 206], [158, 118, 242, 182], [178, 133, 222, 167]];
export const P = '#fbfaf6';           // papier
export const L = (x1, y1, x2, y2, w = 1.6, o = 1) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="${w}" opacity="${o}"/>`;
const rect = (r, fill = 'none', w = 1.6) => `<rect x="${r[0]}" y="${r[1]}" width="${r[2] - r[0]}" height="${r[3] - r[1]}" fill="${fill}" stroke-width="${w}"/>`;
const ep = i => Math.max(.7, 1.8 - i * .3);   // trait plus fin au loin

function segment(i, { g = 'mur', d = 'mur' } = {}) {
  const a = R[i], b = R[i + 1], w = ep(i);
  let s = '';
  if (g === 'mur') s += L(a[0], a[1], b[0], b[1], w) + L(a[0], a[3], b[0], b[3], w);
  else s += L(a[0], b[1], b[0], b[1], w) + L(a[0], b[3], b[0], b[3], w) + L(a[0], a[1], b[0], b[1], w * .5, .5) + L(a[0], a[3], b[0], b[3], w * .5, .5);
  if (d === 'mur') s += L(a[2], a[1], b[2], b[1], w) + L(a[2], a[3], b[2], b[3], w);
  else s += L(a[2], b[1], b[2], b[1], w) + L(a[2], b[3], b[2], b[3], w) + L(a[2], a[1], b[2], b[1], w * .5, .5) + L(a[2], a[3], b[2], b[3], w * .5, .5);
  s += L(b[0], b[1], b[0], b[3], w) + L(b[2], b[1], b[2], b[3], w);
  s += L((a[0] + b[0]) / 2, (a[3] + b[3]) / 2, (a[2] + b[2]) / 2, (a[3] + b[3]) / 2, .6, .35);
  return s;
}
const vide = k => rect(R[k], '#1d1d1b', ep(k));
const MUR = '#efe6d6', SOLD = '#ddd0b8', VOUTE = '#e8dfcf', FOND = '#e9dfcc';
const face = k => rect(R[k], FOND, ep(k)) + L(R[k][0], (R[k][1] + R[k][3]) / 2, R[k][2], (R[k][1] + R[k][3]) / 2, .6, .3);

function porte(k, verrou, double) {
  const [x0, , x1, y1] = R[k], w = (x1 - x0) * (double ? .6 : .4), cx = (x0 + x1) / 2, h = (R[k][3] - R[k][1]) * .8;
  const px = cx - w / 2, py = y1 - h;
  let s = `<path d="M${px},${y1} V${py + w / 2} A${w / 2},${w / 2} 0 0 1 ${px + w},${py + w / 2} V${y1}" fill="${P}" stroke-width="1.6"/>`;
  if (double) s += L(cx, py, cx, y1, 1.2);
  else s += `<circle cx="${px + w * .8}" cy="${py + h * .58}" r="2.5" fill="#1d1d1b"/>`;
  if (verrou) s += `<rect x="${cx - 7}" y="${py + h * .5}" width="14" height="18" rx="2" fill="${P}" stroke-width="1.4"/><circle cx="${cx}" cy="${py + h * .5 + 7}" r="2.2" fill="#1d1d1b"/>`;
  if (double) for (const x of [cx - w * .25, cx + w * .25]) s += `<path d="M${x - 6},${py + h * .45} l6,-8 l6,8 l-6,8 Z" fill="none" stroke-width="1"/>`;
  return s;
}

function herse(k) {
  const [x0, y0, x1, y1] = R[k];
  let s = '';
  for (let x = x0 + 10; x < x1; x += 14) s += L(x, y0, x, y1, 1.4);
  for (let y = y0 + 16; y < y1; y += 24) s += L(x0, y, x1, y, 1);
  return s;
}

function salle() {
  const B = [45, 60, 355, 228];
  let s = L(0, 0, B[0], B[1]) + L(400, 0, B[2], B[1]) + L(0, 300, B[0], B[3]) + L(400, 300, B[2], B[3]) + rect(B, FOND, 1.4);
  s += `<path d="M180,${B[3]} V152 A20,20 0 0 1 220,152 V${B[3]}" fill="#1d1d1b" stroke-width="1.2"/>`;
  for (const x of [100, 300]) s += rect([x - 9, B[1], x + 9, B[3]], P, 1.2);
  for (const t of [.33, .66]) s += L(B[0] * (1 - t), B[3] + (300 - B[3]) * t, 400 - B[0] * (1 - t), B[3] + (300 - B[3]) * t, .6, .35);
  return s;
}


// Escalier : une porte ouverte dans le mur du fond ; derrière, des marches qui montent vers la droite.
export function escalier() {
  let s = segment(0) + face(1);
  const x0 = 150, x1 = 262, yH = 96, yB = 248;
  s += `<rect x="${x0}" y="${yH}" width="${x1 - x0}" height="${yB - yH}" fill="${P}" stroke-width="1.6"/>`;
  // battant ouvert vers nous, hachuré
  s += `<polygon points="${x0},${yH} 104,${yH - 10} 104,${yB + 18} ${x0},${yB}" fill="${P}" stroke-width="1.6"/>`;
  for (let k = 0; k < 13; k++) { const y = yH + 4 + k * 13; s += L(108, y + 10, 146, y - 4, .8, .7); }
  s += `<circle cx="140" cy="176" r="2.5" fill="#1d1d1b"/>`;
  // marches : nez horizontaux, profil en escalier qui recule vers la gauche en montant
  const n = 11, h = (yB - yH - 6) / n;
  let prof = `M${x1 - 10},${yB}`;
  for (let k = 0; k < n; k++) {
    const y = yB - k * h, xr = x1 - 10 - k * 7;
    s += L(x0, y, xr, y, 1.2);
    prof += ` L${xr},${y} L${xr - 7},${y - h * .4} L${xr - 7},${y - h}`;
  }
  s += `<path d="${prof}" fill="none" stroke-width="1.4"/>` + L(x1 - 12, yH, x1 - 12, yB, 1.2);
  return s;
}

const CHEMIN = {
  couloir: () => segment(0) + segment(1) + segment(2) + segment(3) + vide(4),
  virageG: () => segment(0) + segment(1, { g: 'trou' }) + face(2),
  virageD: () => segment(0) + segment(1, { d: 'trou' }) + face(2),
  te: () => segment(0) + segment(1, { g: 'trou', d: 'trou' }) + face(2),
  carrefour: () => segment(0) + segment(1, { g: 'trou', d: 'trou' }) + segment(2) + segment(3) + vide(4),
  porte: () => segment(0) + segment(1) + face(2) + porte(2),
  verrou: () => segment(0) + segment(1) + face(2) + porte(2, true),
  herse: () => segment(0) + segment(1) + segment(2) + vide(3) + herse(2),
  salle,
  impasse: () => segment(0) + face(1),
  escalier: () => escalier(),
  gouffre: () => segment(0) + segment(1) + segment(2) + segment(3) + vide(4) +
    `<polygon points="70,248 330,248 242,182 158,182" fill="#1d1d1b"/>` +
    `<polygon points="190,248 210,248 203,182 197,182" fill="${P}" stroke-width="1.2"/>`,
  puits: () => segment(0) + segment(1) + segment(2) + segment(3) + vide(4) +
    `<ellipse cx="200" cy="234" rx="80" ry="15" fill="#1d1d1b"/>`,
  eau: () => segment(0) + segment(1) + segment(2) + segment(3) + vide(4) + `<polygon points="0,300 400,300 330,210 70,210" fill="#cfe2e8" stroke="none"/>` +
    [214, 226, 240, 258, 280].map((y, k) => `<path d="M${40 + k * -8},${y} q20,-5 40,0 t40,0 t40,0 t40,0 t40,0 t40,0 t40,0 t40,0 t40,0" fill="none" stroke-width="${.8 + k * .2}" opacity=".7"/>`).join(''),
};

export const yeux = (x, y, e, r = 2.2) => `<circle cx="${x - e}" cy="${y}" r="${r}" fill="#1d1d1b"/><circle cx="${x + e}" cy="${y}" r="${r}" fill="#1d1d1b"/>`;
export const ombre = (cx, cy, rx) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${rx / 8}" fill="#1d1d1b" opacity=".12" stroke="none"/>`;
function coffreOuvert() {
  return ombre(200, 252, 56) + `<rect x="150" y="206" width="100" height="44" fill="${P}"/><path d="M150,206 L160,170 L240,170 L250,206" fill="${P}"/>
    <path d="M156,206 q20,-14 44,-8 q24,-8 44,8" fill="none" stroke-width="1"/>`;
}
export const DESSIN = {
  gobelin: () => ombre(200, 248, 34) + `<path d="M182,246 L186,206 Q200,196 214,206 L218,246 Z" fill="${P}"/>
    <path d="M184,186 L160,174 L186,194 Z M216,186 L240,174 L214,194 Z" fill="${P}"/><circle cx="200" cy="188" r="16" fill="${P}"/>${yeux(200, 186, 6)}
    ${L(218, 214, 240, 194, 1.6)}`,
  squelette: () => ombre(200, 238, 28) + `<g fill="none" stroke-linecap="round">
    <path d="M200,172 V206 M187,181 Q200,177 213,181 M188,189 Q200,185 212,189 M189,197 Q200,193 211,197 M200,172 L182,186 L178,204 M200,172 L218,184 L230,170 M200,206 L190,236 M200,206 L210,236"/>
    ${L(230, 170, 244, 134, 1.6)}</g><circle cx="200" cy="159" r="12" fill="${P}"/>${yeux(200, 158, 4.5, 2.8)}`,
  ogre: () => ombre(200, 268, 80) + `<path d="M140,270 Q130,170 200,150 Q270,170 260,270" fill="${P}"/>
    <path d="M142,204 Q112,232 120,262 M258,204 Q288,232 280,262" fill="none"/><circle cx="200" cy="138" r="28" fill="${P}"/>${yeux(200, 134, 10)}
    <path d="M186,152 l5,-5 l5,5 l5,-5 l5,5 l5,-5" fill="none" stroke-width="1.2"/>`,
  araignee: () => {
    let w = '<g fill="none" opacity=".55">';
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; w += L(200, 150, 200 + Math.cos(a) * 170, 150 + Math.sin(a) * 130, .7); }
    for (const r of [25, 50, 80, 115]) w += `<ellipse cx="200" cy="150" rx="${r * 1.3}" ry="${r}" stroke-width=".7"/>`;
    return w + `</g>${[-1, 1].map(s => [0, 1, 2, 3].map(k => `<path d="M${200 + s * 8},${150 + k * 3} q${s * 18},${-12 + k * 6} ${s * 28},${8 + k * 6}" fill="none" stroke-width="1.6"/>`).join('')).join('')}
      <circle cx="200" cy="160" r="13" fill="#1d1d1b"/><circle cx="200" cy="145" r="8" fill="#1d1d1b"/>`;
  },
  rats: () => [[150, 236], [200, 244], [250, 234], [178, 220], [226, 222]].map(([x, y]) => ombre(x, y + 4, 16) +
    `<path d="M${x - 14},${y} q4,-12 16,-10 q10,2 12,10 Z" fill="${P}"/><path d="M${x - 14},${y} q-14,2 -20,-6" fill="none" stroke-width="1"/><circle cx="${x + 9}" cy="${y - 5}" r="1.5" fill="#1d1d1b"/>`).join(''),
  spectre: () => `<path d="M170,250 Q166,170 200,150 Q234,170 230,250 l-10,-10 l-10,10 l-10,-10 l-10,10 l-10,-10 Z" fill="${P}" stroke-dasharray="4 3"/>${yeux(200, 182, 8, 3.5)}<ellipse cx="200" cy="200" rx="5" ry="8" fill="#1d1d1b"/>`,
  golem: () => ombre(200, 272, 110) + `<path d="M120,272 L130,170 L165,130 L235,130 L270,170 L280,272" fill="${P}" stroke-width="2"/>
    <path d="M130,170 L92,250 L118,262 L150,190 M270,170 L308,250 L282,262 L250,190" fill="${P}" stroke-width="2"/>
    ${rect([172, 88, 228, 134], P, 2)}${L(182, 108, 218, 108, 3)}<path d="M200,162 l-14,20 l14,20 l14,-20 Z" fill="#1d1d1b"/>`,
  statue: () => ombre(200, 250, 40) + `${rect([170, 226, 230, 250], P)}<path d="M180,226 L184,170 Q200,160 216,170 L220,226" fill="${P}"/><circle cx="200" cy="152" r="14" fill="${P}"/>${yeux(204, 150, 4, 1.8)}`,
  coffre: () => ombre(200, 252, 56) + `<rect x="150" y="206" width="100" height="44" fill="${P}"/><path d="M150,206 Q150,182 200,182 Q250,182 250,206 Z" fill="${P}"/>
    ${L(166, 184, 166, 250, 1.2)}${L(234, 184, 234, 250, 1.2)}<rect x="194" y="200" width="12" height="14" fill="#1d1d1b"/>`,
  tresor: () => coffreOuvert() + [[130, 250], [270, 252], [160, 262], [240, 264], [200, 268], [110, 266], [290, 268]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="9" ry="3.5" fill="${P}" stroke-width="1.2"/>`).join(''),
  sac: () => ombre(200, 196, 30) + `<path d="M178,194 Q172,160 192,150 L188,140 L212,140 L208,150 Q228,160 222,194 Z" fill="${P}"/>${L(188, 150, 212, 150, 1.2)}`,
  fontaine: () => ombre(200, 246, 70) + `<path d="M140,214 L150,244 L250,244 L260,214" fill="${P}"/><ellipse cx="200" cy="214" rx="60" ry="10" fill="${P}"/>
    <rect x="193" y="162" width="14" height="52" fill="${P}"/><ellipse cx="200" cy="162" rx="22" ry="6" fill="${P}"/>
    <path d="M200,158 q-10,-14 -24,52 M200,158 q10,-14 24,52" fill="none" stroke-width=".8" stroke-dasharray="3 3"/>`,
  autel: () => `<rect x="188" y="120" width="24" height="70" fill="${P}"/><circle cx="200" cy="108" r="14" fill="${P}"/>
    <rect x="150" y="196" width="100" height="44" fill="${P}"/>${L(144, 196, 256, 196, 2)}
    ${[162, 178, 222, 238].map(x => `<rect x="${x - 2.5}" y="180" width="5" height="16" fill="${P}" stroke-width="1"/><path d="M${x},171 q3,5 0,8 q-3,-3 0,-8" fill="#1d1d1b"/>`).join('')}`,
  feu: () => ombre(200, 246, 40) + `<path d="M170,246 L230,232 M170,232 L230,246" stroke-width="3"/><path d="M200,236 q-16,-18 -2,-38 q2,14 10,10 q8,16 -8,28 Z" fill="${P}"/>
    ${rect([250, 230, 330, 252], P)}`,
  marchand: () => ombre(200, 254, 70) + `<path d="M166,226 L176,168 Q200,140 224,168 L234,226" fill="${P}"/><path d="M182,172 Q200,154 218,172 L214,194 L186,194 Z" fill="#1d1d1b"/>
    <circle cx="194" cy="182" r="1.8" fill="${P}" stroke="none"/><circle cx="206" cy="182" r="1.8" fill="${P}" stroke="none"/>
    ${rect([128, 226, 272, 254], P)}<circle cx="146" cy="220" r="6" fill="${P}"/><circle cx="162" cy="219" r="7" fill="${P}"/>
    ${L(252, 160, 252, 196, 1.2)}<rect x="245" y="196" width="14" height="18" fill="${P}"/>${L(245, 205, 259, 205, .8)}`,
  prisonnier: () => `<path d="M186,210 L188,170 Q200,160 212,170 L214,210" fill="${P}"/><circle cx="200" cy="156" r="11" fill="${P}"/>${yeux(200, 155, 4, 1.6)}
    ${L(190, 178, 160, 140, 1.4)}${L(210, 178, 240, 140, 1.4)}`,
  cadavre: () => ombre(128, 254, 40) + `<path d="M104,250 L110,206 Q124,196 138,206 L144,250" fill="${P}"/>
    <circle cx="124" cy="192" r="11" fill="${P}"/>${yeux(124, 191, 4, 2.2)}<path d="M144,240 L176,252 M110,236 L92,256" fill="none" stroke-width="2.5" stroke-linecap="round"/>`,
  dalles: () => [[178, 226], [214, 226], [196, 208], [160, 248], [232, 248], [196, 192]].map(([x, y]) =>
    `<rect x="${x - 14}" y="${y - 5}" width="28" height="10" fill="${P}" stroke-width="1"/>${[-7, 0, 7].map(dx => `<circle cx="${x + dx}" cy="${y}" r="1.2" fill="#1d1d1b"/>`).join('')}`).join(''),
  rochers: () => [[150, 238, 26], [210, 246, 34], [262, 236, 20], [184, 216, 16], [236, 214, 12]].map(([x, y, r]) =>
    `<path d="M${x - r},${y} l${r * .3},${-r * .8} l${r},${-r * .3} l${r * .7},${r * .6} l${-r * .1},${r * .5} Z" fill="${P}"/>`).join('') +
    `<path d="M150,30 l10,30 l-6,20 M240,20 l-8,40 l10,26" fill="none" stroke-width="1"/>`,
  livres: () => [70, 310].map(x0 => [0, 1, 2, 3].map(r => L(x0 - 50, 100 + r * 34, x0 + 30, 100 + r * 34, 1.2) +
    [0, 1, 2, 3, 4, 5].map(k => `<rect x="${x0 - 46 + k * 12}" y="${78 + r * 34 + (k % 3) * 2}" width="9" height="${22 - (k % 3) * 2}" fill="${P}" stroke-width=".9"/>`).join('')).join('')).join('') +
    `${rect([175, 220, 225, 246], P)}<path d="M180,218 l20,-6 l20,6" fill="${P}" stroke-width="1"/>`,
  armes: () => [130, 170, 230, 270].map((x, k) => L(x, 120, x + (k % 2 ? 10 : -10), 230, 1.4) + `<path d="M${x - 8},132 l8,-16 l8,16" fill="none" stroke-width="1.2"/>`).join('') + L(110, 230, 290, 230, 2),
  fresques: () => [[[8, 66], [60, 92], [60, 196], [8, 222]], [[392, 66], [340, 92], [340, 196], [392, 222]]].map(q =>
    `<polygon points="${q.join(' ')}" fill="${P}" stroke-width="1.4"/>` +
    `<path d="M${q[0][0] + (q[1][0] - q[0][0]) * .2},${q[0][1] + 60} q14,-24 26,-4 q8,12 18,-10 M${q[0][0] + (q[1][0] - q[0][0]) * .25},${q[0][1] + 108} l10,-22 l10,22 m-10,-22 v-8" fill="none" stroke-width="1"/>`).join(''),
  leviers: () => [130, 200, 270].map((x, k) => `<rect x="${x - 12}" y="150" width="24" height="14" fill="${P}" stroke-width="1.4"/>` +
    L(x, 152, x + [-18, 0, 18][k], 104, 2.4) + `<circle cx="${x + [-18, 0, 18][k]}" cy="102" r="5" fill="#1d1d1b"/>`).join(''),
  runes: () => `<g fill="none" stroke-width="2.2" stroke-linecap="round">
    <path d="M130,110 l12,30 l12,-30 M170,108 v36 m-10,-26 h20 M210,108 l14,18 l-14,18 M246,110 v34 l14,-12 M140,170 h30 m-15,-12 v30 M196,168 l20,24 m0,-24 l-20,24 M236,170 a12,12 0 1 0 1,0"/></g>`,
  miroir: () => `<ellipse cx="200" cy="150" rx="46" ry="70" fill="${P}" stroke-width="2.5"/><ellipse cx="200" cy="150" rx="38" ry="62" fill="none" stroke-width=".8"/>
    <path d="M200,196 L186,172 Q200,160 214,172 Z" fill="none" stroke-width="1" opacity=".6"/><circle cx="200" cy="148" r="12" fill="none" stroke-width="1" opacity=".6"/>`,
};

const TEINTE = {
  gobelin: '#a9c27d', squelette: '#f1ead9', ogre: '#b8c48e', araignee: '#d9d6cf', rats: '#c9c3bb', spectre: '#dfe9f4', golem: '#cfcac0',
  statue: '#d8d4cc', coffre: '#cfa36e', tresor: '#f1cf6b', sac: '#d9bd8e', fontaine: '#c9e0e8', autel: '#d8d4cc', feu: '#f2a654',
  marchand: '#c9a0c8', prisonnier: '#e5c9a6', cadavre: '#d8cdb7', dalles: '#cfcac0', rochers: '#d6d0c4', livres: '#c98a6e', armes: '#c6cbd0',
  fresques: '#e9c9a0', leviers: '#c98a6e', runes: '#e2d8c4', miroir: '#cfe3ee',
};
const teinter = (svg, c) => (c ? svg.split(`fill="${P}"`).join(`fill="${c}"`) : svg);
// aplats : murs, sol, voûte (le sol de la salle est plus large)
const fond = f => f.chemin === 'salle'
  ? `<rect width="400" height="300" fill="${MUR}" stroke="none"/><polygon points="0,300 400,300 355,228 45,228" fill="${SOLD}" stroke="none"/><polygon points="0,0 400,0 355,60 45,60" fill="${VOUTE}" stroke="none"/>`
  : `<rect width="400" height="300" fill="${MUR}" stroke="none"/><polygon points="0,300 400,300 222,167 178,167" fill="${SOLD}" stroke="none"/><polygon points="0,0 400,0 222,133 178,133" fill="${VOUTE}" stroke="none"/>`;

export function scene(f) {
  const contenu = () => teinter((DESSIN[f.dessin] || (() => ''))(), TEINTE[f.dessin]);
  const chemin = f.id === 'grandePorte'
    ? () => segment(0) + segment(1) + face(2) + porte(2, false, true)
    : (CHEMIN[f.chemin] || CHEMIN.couloir);
  return `<svg viewBox="0 0 400 300" xmlns="http://www.w3.org/2000/svg" class="scene">
  <g stroke="#1d1d1b" stroke-linejoin="round" fill="none">${fond(f)}${chemin()}${contenu()}</g></svg>`;
}
