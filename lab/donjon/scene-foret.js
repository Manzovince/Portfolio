// Vues de la forêt, même trait que le donjon (SVG 400×300, horizon vers y=150).
import { P, L, yeux, ombre, DESSIN as D } from './scene.js';

const N = '#1d1d1b';
// palette douce, posée en aplats sous le trait
const BOIS = '#e4d3b8', FEUILLE = '#c9dbb4', SOL = '#eef0dc', CIEL = '#f6f4ea', EAU = '#cfe2e8', TERRE = '#ecdcbf', ROCHE = '#e2ded6';
const TEINTE = {
  loup: '#d3d2cc', sanglier: '#b9a48c', ours: '#c49a72', cerf: '#d2ad84', renard: '#eaa865', champignons: '#e0705a', source: ROCHE,
  ruche: '#f0c968', nid: '#d8c09a', puits: ROCHE, lanterne: '#f7dc8a', epouvantail: '#ead9a2', bucheron: '#c46a54', chasseur: '#9fb07d',
  vieille: '#a89cc4', carriole: BOIS, panneau: BOIS, racines: '#c8b294', ruines: ROCHE, hibou: '#cdb08a', terrier: TERRE, lit: '#d8c7a0',
  sorciere: '#9dc79a', fees: '#f5e38a', serpent: '#a7c27a', lutins: '#e47f66', moulin: BOIS, tour: BOIS, tumulus: '#bfd2a2', barque: BOIS,
  lune: '#f8eaa4', tonneaux: '#d1a878', chapelle: ROCHE, grenouille: '#9cc57b', enfant: '#9fbede', armure: '#c6cbd0', saule: BOIS,
  sables: TERRE, peaux: '#d6b28a', cascade: EAU, pommier: '#b8d39a', potager: '#f0c968', hutte: '#cbb38d', cristaux: '#c4e1ee',
  grandChene: BOIS, ancien: '#c8b08c', feu: '#f2b562', tresor: '#f1cf6b', statue: ROCHE, autel: ROCHE, spectre: '#e8eef6', ogre: '#b3c08e',
  araignee: '#d9d6cf', cadavre: '#d8cdb7', rochers: ROCHE, marchand: '#c9a0c8', runes: ROCHE, squelette: '#efe9da', brume: '#eceee9', machoire: '#c6cbd0',
};
const teinter = (svg, c) => (c ? svg.split(`fill="${P}"`).join(`fill="${c}"`) : svg);
const tronc = ([x, b, w]) => `<path d="M${x - w / 2},-4 V${b - w * .2} q${-w * .25},${w * .25} ${-w * .45},${w * .2} H${x + w * .95} q${-w * .2},0 ${-w * .45},${-w * .2} V-4" fill="${BOIS}" stroke-width="${Math.max(.8, w / 22)}"/>` +
  (w > 20 ? [.3, .6].map(t => `<path d="M${x - w / 2 + w * t},${b * .2} q4,${b * .2} 0,${b * .4}" fill="none" stroke-width=".7" opacity=".5"/>`).join('') : '');
const arbres = l => l.sort((a, b) => a[1] - b[1]).map(tronc).join('');
const GAUCHE = [[22, 302, 48], [98, 248, 24], [142, 204, 12], [166, 180, 7], [180, 166, 4]];
const miroir = l => l.map(([x, b, w]) => [400 - x + (x % 7), b + (x % 5), w]);
const bord = (k = 1) => arbres([...GAUCHE, ...miroir(GAUCHE)].filter((_, i) => i % 5 < 5 * k + 1));
const canopee = (y = 34) => `<path d="M-5,-5 V${y} ${Array.from({ length: 9 }, (_, i) => `q${22},${16 + (i % 3) * 6} 46,${(i % 2 ? -1 : 1) * 4}`).join(' ')} V-5 Z" fill="${FEUILLE}" stroke-width="1.2"/>`;
const horizon = (o = .35) => L(0, 152, 400, 152, .6, o);
const piste = (g = [120, 300], d = [280, 300], f = [194, 206], y = 152) => `<path d="M${g[0]},${g[1]} L${f[0]},${y} L${f[1]},${y} L${d[0]},${d[1]} Z" fill="${TERRE}" stroke="none"/>` + L(g[0], g[1], f[0], y, 1.3) + L(d[0], d[1], f[1], y, 1.3);
const herbe = (x, y, s = 1) => `<path d="M${x},${y} l${-3 * s},${-8 * s} M${x},${y} l0,${-10 * s} M${x},${y} l${3 * s},${-8 * s}" fill="none" stroke-width=".9"/>`;
const herbes = (n = 9, y0 = 262) => Array.from({ length: n }, (_, i) => herbe(30 + i * 42 + (i % 3) * 7, y0 + (i % 4) * 9, 1 + (i % 3) * .2)).join('');
const clairiere = () => horizon(.5) + arbres([[12, 236, 30], [60, 186, 14], [88, 168, 8], [388, 240, 34], [340, 190, 14], [314, 170, 8], [130, 160, 5], [270, 160, 5]]) +
  `<ellipse cx="200" cy="232" rx="170" ry="52" fill="#e2ebc8" stroke-width=".6" opacity=".35"/>` + herbes(6);
const eau = (y, h, x0 = -10, x1 = 410) => `<path d="M${x0},${y} Q100,${y - 6} 200,${y} T${x1},${y} V${y + h} Q300,${y + h + 6} 200,${y + h} T${x0},${y + h} Z" fill="${EAU}" stroke-width="1.2"/>` +
  [.35, .7].map(t => `<path d="M${60 + t * 80},${y + h * t} q12,-4 24,0 t24,0 M${220 + t * 60},${y + h * t} q12,-4 24,0" fill="none" stroke-width=".7" opacity=".6"/>`).join('');
const roseau = (x, y, h = 30) => L(x, y, x + 2, y - h, 1) + `<ellipse cx="${x + 2}" cy="${y - h + 4}" rx="2.5" ry="6" fill="${N}"/>`;

const CHEMIN = {
  sentier: () => bord() + canopee() + piste() + herbes(5),
  virage: () => bord() + canopee() + `<path d="M120,300 Q170,200 110,160 M280,300 Q230,190 140,156" fill="none" stroke-width="1.3"/>` + herbes(5),
  fourche: () => bord() + canopee() + `<path d="M120,300 L176,200 L130,156 M280,300 L224,200 L270,156 M188,206 L200,186 L212,206" fill="none" stroke-width="1.3"/>` + arbres([[200, 176, 9]]),
  croisee: () => bord() + canopee() + piste() + L(0, 196, 160, 190, 1.2) + L(0, 214, 150, 206, 1.2) + L(400, 196, 240, 190, 1.2) + L(400, 214, 250, 206, 1.2),
  clairiere,
  sousbois: () => arbres([...GAUCHE, ...miroir(GAUCHE), [60, 200, 16], [330, 196, 18], [200, 170, 8], [240, 186, 12], [118, 176, 8]]) + canopee(52) +
    Array.from({ length: 6 }, (_, i) => `<path d="M${20 + i * 70},290 q10,-30 30,-36 M${30 + i * 70},290 q-8,-24 -26,-28" fill="none" stroke-width="1"/>`).join(''),
  ronces: () => CHEMIN.sentier() + `<path d="M60,250 ${Array.from({ length: 14 }, (_, i) => `c10,-${26 + (i % 3) * 8} 26,-${10 + (i % 2) * 20} ${20},${4 + (i % 3) * 3}`).join(' ')}" fill="none" stroke-width="1.4"/>` +
    Array.from({ length: 14 }, (_, i) => `<path d="M${76 + i * 19},${216 + (i % 3) * 8} l4,-5" stroke-width="1"/>`).join(''),
  ruisseau: () => bord() + canopee() + piste() + eau(204, 26) + [[150, 222], [196, 214], [244, 224]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="14" ry="5" fill="${ROCHE}" stroke-width="1.2"/>`).join(''),
  tronc: () => bord() + canopee() + piste() + `<path d="M-5,196 L120,190 L160,200 L240,192 L290,202 L405,196 V226 L300,232 L230,222 L170,234 L100,224 L-5,230 Z" fill="${N}"/>` +
    `<path d="M150,300 L186,176 L214,176 L250,300 Z" fill="${BOIS}" stroke-width="1.6"/><ellipse cx="200" cy="176" rx="14" ry="4" fill="${TERRE}" stroke-width="1.2"/>` + L(176, 260, 200, 190, .7, .5) + L(220, 270, 206, 200, .7, .5),
  ravin: () => bord() + canopee() + piste() + `<path d="M-5,190 L90,184 L130,196 L200,186 L260,198 L330,186 L405,192 V236 L320,244 L250,230 L180,246 L110,232 L-5,240 Z" fill="${N}"/>`,
  grotte: () => horizon() + arbres([[16, 280, 36], [384, 284, 40]]) + `<path d="M40,260 Q90,90 200,80 Q320,90 370,260 Z" fill="${ROCHE}" stroke-width="1.6"/>` +
    `<path d="M150,258 V200 Q150,150 200,148 Q250,150 250,200 V258 Z" fill="${N}"/>` + [[100, 200], [300, 180], [260, 120]].map(([x, y]) => `<path d="M${x},${y} l12,-6 l10,8" fill="none" stroke-width=".8"/>`).join('') + herbes(4, 268),
  marais: () => horizon(.5) + arbres([[60, 170, 8], [330, 172, 10]]) + L(60, 120, 40, 96, 1) + L(330, 110, 352, 90, 1) + eau(176, 110) +
    [[40, 280], [70, 270], [330, 276], [360, 266], [120, 214], [290, 208]].map(([x, y], i) => roseau(x, y, 24 + i * 3)).join(''),
  cabane: () => clairiere() + `<path d="M140,234 V176 L200,138 L260,176 V234 Z" fill="${BOIS}" stroke-width="1.6"/>` + L(130, 182, 200, 132, 2) + L(270, 182, 200, 132, 2) +
    [190, 204, 218].map(y => L(144, y, 256, y, .6, .5)).join('') + `<rect x="186" y="196" width="28" height="38" fill="${P}" stroke-width="1.3"/><rect x="226" y="190" width="18" height="16" fill="${N}"/>`,
  menhirs: () => clairiere() + [[110, 236, 20, 70], [160, 208, 14, 54], [200, 200, 12, 50], [240, 208, 14, 56], [290, 238, 22, 74]].map(([x, b, w, h]) =>
    `<path d="M${x - w},${b} L${x - w * .8},${b - h} Q${x},${b - h - 12} ${x + w * .8},${b - h + 4} L${x + w},${b} Z" fill="${ROCHE}" stroke-width="1.4"/>`).join(''),
  arbre: () => canopee(20) + bord(.5) + `<path d="M120,300 Q150,250 146,-5 H254 Q250,250 280,300 Z" fill="${BOIS}" stroke-width="2"/>` +
    `<path d="M178,262 Q172,200 200,184 Q228,200 222,262 Z" fill="${N}"/>` + [160, 236].map(x => `<path d="M${x},40 q6,60 0,120" fill="none" stroke-width=".8" opacity=".6"/>`).join(''),
};

const bete = (x, y, l, h, tete, fill = P) => ombre(x, y + 4, l * .6) + `<path d="M${x - l / 2},${y - h * .3} Q${x - l / 2},${y - h} ${x},${y - h} Q${x + l / 2},${y - h} ${x + l / 2},${y - h * .4} Z" fill="${fill}"/>` +
  [-.35, -.15, .15, .35].map(t => L(x + l * t, y - h * .35, x + l * t, y, 2)).join('') + tete;
const perso = (x = 200, y = 250, chapeau = '') => ombre(x, y + 2, 26) + `<path d="M${x - 16},${y} L${x - 12},${y - 52} Q${x},${y - 62} ${x + 12},${y - 52} L${x + 16},${y} Z" fill="${P}"/><circle cx="${x}" cy="${y - 68}" r="11" fill="${P}"/>${yeux(x, y - 69, 4, 1.6)}${chapeau}`;
const etoile = (x, y, r = 3) => `<path d="M${x - r},${y} H${x + r} M${x},${y - r} V${y + r}" stroke-width="1"/>`;

const DESSIN = {
  ...D,
  loup: () => bete(200, 248, 90, 46, `<path d="M244,214 l22,-6 l-4,-14 l-8,6 l-6,-10 l-8,12 Z" fill="${P}"/><circle cx="252" cy="208" r="2" fill="${N}"/><path d="M155,222 q-22,4 -30,20" fill="none" stroke-width="2"/>`),
  sanglier: () => bete(200, 252, 110, 56, `<path d="M254,206 l30,18 l-6,12 l-24,-4 Z" fill="${P}"/><circle cx="262" cy="214" r="2" fill="${N}"/><path d="M278,230 q8,-2 6,-12" fill="none" stroke-width="1.6"/>` +
    Array.from({ length: 8 }, (_, i) => L(160 + i * 11, 198 - (i % 2) * 2, 162 + i * 11, 190, 1)).join('')),
  ours: () => ombre(200, 268, 70) + `<path d="M150,270 Q140,170 200,130 Q260,170 250,270 Z" fill="${P}"/><circle cx="200" cy="120" r="26" fill="${P}"/><circle cx="180" cy="98" r="8" fill="${P}"/><circle cx="220" cy="98" r="8" fill="${P}"/>` +
    yeux(200, 116, 9) + `<ellipse cx="200" cy="130" rx="7" ry="5" fill="${N}"/><path d="M156,170 Q120,160 110,130 M244,170 Q280,160 290,130" fill="none" stroke-width="10" stroke-linecap="round"/><path d="M156,170 Q120,160 110,130 M244,170 Q280,160 290,130" fill="none" stroke="${P}" stroke-width="7" stroke-linecap="round"/>`,
  machoire: () => ombre(200, 246, 50) + `<ellipse cx="200" cy="240" rx="46" ry="10" fill="${P}" stroke-width="1.6"/>` +
    `<path d="M156,238 ${Array.from({ length: 11 }, () => 'l4,-10 l4,10').join(' ')}" fill="none" stroke-width="1.3"/>` + L(246, 240, 280, 250, 1.4) + `<circle cx="284" cy="252" r="4" fill="none"/>`,
  champignons: () => [[120, 262, 22], [170, 250, 14], [230, 266, 26], [280, 248, 12], [200, 236, 9], [90, 244, 10], [320, 262, 16]].map(([x, y, r]) =>
    ombre(x, y + 2, r) + `<rect x="${x - r * .25}" y="${y - r * 1.1}" width="${r * .5}" height="${r * 1.1}" fill="${P}" stroke-width="1"/><path d="M${x - r},${y - r} Q${x},${y - r * 2.2} ${x + r},${y - r} Z" fill="${P}" stroke-width="1.3"/>` +
    `<circle cx="${x - r * .3}" cy="${y - r * 1.4}" r="${r * .12}" fill="${N}"/><circle cx="${x + r * .35}" cy="${y - r * 1.3}" r="${r * .1}" fill="${N}"/>`).join(''),
  source: () => `<path d="M140,250 Q130,180 180,170 Q240,160 260,200 L270,250 Z" fill="${P}" stroke-width="1.6"/>` + `<path d="M196,196 q-4,30 6,54" fill="none" stroke-width="1" stroke-dasharray="4 3"/>` +
    `<ellipse cx="204" cy="256" rx="54" ry="9" fill="${P}" stroke-width="1.2"/>` + herbe(150, 176) + herbe(240, 172),
  bucheron: () => perso(170, 254, `<path d="M156,186 h28 l-4,-12 h-20 Z" fill="${N}"/>`) + `<rect x="226" y="230" width="44" height="26" fill="${P}"/><ellipse cx="248" cy="230" rx="22" ry="6" fill="${P}"/>` + L(186, 210, 230, 168, 2) + `<path d="M224,164 l14,-4 l-2,16 Z" fill="${N}"/>`,
  chasseur: () => perso(200, 254, `<path d="M184,180 L200,164 L216,180 Z" fill="${P}"/>`) + `<path d="M226,160 Q250,200 226,240" fill="none" stroke-width="1.6"/>` + L(226, 160, 226, 240, .7) + L(206, 200, 250, 200, 1.2),
  corbeaux: () => L(60, 110, 280, 96, 2) + [[110, 104], [160, 100], [220, 98]].map(([x, y]) => `<path d="M${x - 10},${y} Q${x - 8},${y - 18} ${x + 4},${y - 18} l8,3 l-8,2 Q${x + 4},${y - 6} ${x - 2},${y} Z" fill="${N}"/>`).join('') +
    [[290, 60], [320, 40], [250, 46]].map(([x, y]) => `<path d="M${x - 12},${y} q6,-8 12,0 q6,-8 12,0" fill="none" stroke-width="1.6"/>`).join(''),
  nid: () => `<path d="M150,90 Q200,120 250,90 Q240,70 200,72 Q160,70 150,90 Z" fill="${P}" stroke-width="1.4"/>` + Array.from({ length: 8 }, (_, i) => L(154 + i * 12, 86 + (i % 2) * 6, 166 + i * 12, 94 - (i % 2) * 6, .8)).join('') + etoile(186, 70, 5) + etoile(214, 66, 4) + L(100, 120, 300, 100, 3),
  ruche: () => `<ellipse cx="200" cy="140" rx="26" ry="34" fill="${P}" stroke-width="1.5"/>` + [120, 132, 144, 156].map(y => L(178, y, 222, y, .8)).join('') + `<ellipse cx="200" cy="160" rx="5" ry="4" fill="${N}"/>` +
    Array.from({ length: 9 }, (_, i) => `<circle cx="${150 + (i * 37) % 110}" cy="${100 + (i * 23) % 90}" r="2" fill="${N}"/>`).join(''),
  puits: () => ombre(200, 256, 60) + `<path d="M150,210 V252 Q200,264 250,252 V210" fill="${P}"/><ellipse cx="200" cy="210" rx="50" ry="10" fill="${N}"/>` + L(158, 210, 158, 150, 1.8) + L(242, 210, 242, 150, 1.8) +
    `<path d="M146,154 L200,128 L254,154" fill="none" stroke-width="2"/>` + [220, 232, 244].map(y => L(150, y, 250, y + 2, .6, .5)).join(''),
  lanterne: () => L(120, 60, 280, 76, 3) + L(210, 72, 210, 110, 1) + `<path d="M196,110 h28 l-4,34 h-20 Z" fill="${P}" stroke-width="1.4"/><path d="M210,120 q-6,10 0,18 q6,-8 0,-18" fill="${N}"/>` +
    [0, 1, 2, 3].map(k => `<circle cx="210" cy="127" r="${30 + k * 16}" fill="none" stroke-width=".5" opacity="${.5 - k * .1}" stroke-dasharray="2 5"/>`).join(''),
  epouvantail: () => ombre(200, 262, 30) + L(200, 262, 200, 130, 2.2) + L(140, 160, 260, 160, 2.2) + `<path d="M180,160 L176,226 L224,226 L220,160 Z" fill="${P}"/><circle cx="200" cy="138" r="16" fill="${P}"/>` +
    `<path d="M180,128 L200,104 L220,128 Z" fill="${N}"/><path d="M193,134 l4,4 m0,-4 l-4,4 M203,134 l4,4 m0,-4 l-4,4 M192,146 q8,4 16,0" fill="none" stroke-width="1.2"/>` + [140, 260].map(x => `<path d="M${x},160 l-6,6 m6,-6 l-6,-4 m6,4 l0,8" fill="none" stroke-width="1"/>`).join(''),
  brume: () => Array.from({ length: 7 }, (_, i) => `<path d="M${-20 + (i % 2) * 40},${120 + i * 22} q50,-12 100,0 t100,0 t100,0 t100,0" fill="${P}" stroke-width="1" opacity=".85"/>`).join(''),
  cerf: () => bete(200, 250, 100, 60, `<path d="M248,190 l6,-34 l14,4 l-4,30 Z" fill="${P}"/><circle cx="258" cy="164" r="2" fill="${N}"/>` +
    `<path d="M256,156 l-8,-30 l-12,-6 m12,6 l4,-16 m-4,16 l-16,-8 M264,156 l10,-28 l12,-6 m-12,6 l-2,-16 m2,16 l14,-4" fill="none" stroke-width="1.6"/>`) + L(150, 210, 150, 250, 2) + L(250, 216, 250, 250, 2),
  renard: () => bete(196, 250, 70, 32, `<path d="M226,226 l24,-2 l-10,-16 l-4,8 l-6,-8 Z" fill="${P}"/><circle cx="238" cy="222" r="1.8" fill="${N}"/><path d="M162,236 q-36,-6 -40,-30 q16,10 34,14" fill="${P}"/>`),
  carriole: () => ombre(200, 262, 90) + `<path d="M110,250 L140,190 L290,206 L270,262 Z" fill="${P}" stroke-width="1.6"/><circle cx="130" cy="186" r="26" fill="none" stroke-width="2"/>` +
    [0, 1, 2, 3].map(k => L(130 + 26 * Math.cos(k * .8), 186 + 26 * Math.sin(k * .8), 130 - 26 * Math.cos(k * .8), 186 - 26 * Math.sin(k * .8), 1)).join('') + `<path d="M290,206 L340,190" stroke-width="2"/>`,
  vieille: () => perso(200, 256, `<path d="M186,186 Q200,166 214,186" fill="${N}"/>`) + L(220, 256, 232, 196, 1.6) + `<path d="M150,166 l90,-20 l4,14 l-90,20 Z" fill="${P}" stroke-width="1.2"/>`,
  panneau: () => L(200, 262, 200, 110, 3) + [[120, 'M196,122 h-70 l-10,10 l10,10 h70'], [0, 'M204,148 h70 l10,10 l-10,10 h-70'], [0, 'M196,176 h-60 l-10,10 l10,10 h60']].map(([, d]) => `<path d="${d} Z" fill="${P}" stroke-width="1.4"/>`).join('') +
    `<path d="M140,132 q10,-4 20,0 M220,158 q14,-4 28,0 M150,186 q8,-4 16,0" fill="none" stroke-width="1" opacity=".5"/>`,
  racines: () => Array.from({ length: 6 }, (_, i) => `<path d="M${-10 + i * 20},${220 + i * 10} C${100 + i * 10},${180 + i * 14} ${300 - i * 20},${260 - i * 8} ${410},${210 + i * 12}" fill="none" stroke-width="${3 - i * .3}"/>`).join(''),
  eclair: () => `<path d="M230,-2 L196,90 L222,90 L180,190 L250,72 L222,72 L250,-2 Z" fill="${N}"/>` + Array.from({ length: 30 }, (_, i) => L(20 + (i * 53) % 380, (i * 37) % 280, 14 + (i * 53) % 380, (i * 37) % 280 + 14, .8, .5)).join(''),
  ruines: () => `<path d="M90,250 V170 L110,160 L120,180 V150 L150,150 V250 Z M250,250 V140 H280 L290,170 L310,150 V250 Z" fill="${P}" stroke-width="1.6"/>` +
    [[100, 200], [130, 220], [260, 190], [290, 220]].map(([x, y]) => `<rect x="${x}" y="${y}" width="16" height="9" fill="none" stroke-width=".8"/>`).join('') + `<path d="M120,150 q20,30 10,60 M300,150 q-14,40 4,80" fill="none" stroke-width="1" stroke-dasharray="3 4"/>`,
  hibou: () => L(110, 170, 300, 158, 3) + `<path d="M180,164 Q172,110 200,100 Q228,110 220,164 Z" fill="${P}" stroke-width="1.6"/><path d="M184,108 l-4,-14 l12,10 M216,108 l4,-14 l-12,10" fill="${P}"/>` +
    `<circle cx="190" cy="118" r="8" fill="${P}"/><circle cx="210" cy="118" r="8" fill="${P}"/>${yeux(200, 118, 10, 3.5)}<path d="M197,128 l3,6 l3,-6 Z" fill="${N}"/>`,
  terrier: () => `<path d="M120,262 Q130,190 200,186 Q270,190 280,262 Z" fill="${P}" stroke-width="1.4"/><ellipse cx="200" cy="246" rx="44" ry="30" fill="${N}"/>` + herbes(5, 272),
  lit: () => `<path d="M110,250 L130,206 H290 L300,250 Z" fill="${P}" stroke-width="1.5"/><ellipse cx="150" cy="210" rx="22" ry="8" fill="${P}"/>` + `<rect x="300" y="90" width="80" height="6" fill="${P}"/>` +
    [310, 330, 352].map(x => `<rect x="${x}" y="72" width="12" height="18" rx="3" fill="${P}" stroke-width="1"/>`).join(''),
  sorciere: () => ombre(200, 264, 70) + `<path d="M150,264 L160,226 H240 L250,264 Z" fill="${N}"/><ellipse cx="200" cy="226" rx="42" ry="8" fill="${P}"/>` +
    [0, 1, 2].map(k => `<circle cx="${186 + k * 14}" cy="${206 - k * 12}" r="${5 + k}" fill="none" stroke-width="1"/>`).join('') +
    `<path d="M120,226 L126,150 Q140,136 154,150 L160,226 Z" fill="${P}"/><circle cx="140" cy="132" r="10" fill="${P}"/><path d="M118,126 H162 L146,118 L134,84 L134,118 Z" fill="${N}"/>`,
  fees: () => Array.from({ length: 9 }, (_, i) => { const a = i / 9 * Math.PI * 2, x = 200 + Math.cos(a) * 90, y = 200 + Math.sin(a) * 30;
    return `<circle cx="${x}" cy="${y - 30}" r="4" fill="${N}"/><circle cx="${x}" cy="${y - 30}" r="10" fill="none" stroke-width=".6" stroke-dasharray="2 3"/>` + `<path d="M${x - 8},${y - 34} q-6,-8 0,-10 M${x + 8},${y - 34} q6,-8 0,-10" fill="none" stroke-width=".8"/>`; }).join(''),
  serpent: () => `<path d="M120,254 C160,230 180,270 220,250 S260,220 236,190" fill="none" stroke-width="7" stroke-linecap="round"/><path d="M120,254 C160,230 180,270 220,250 S260,220 236,190" fill="none" stroke="${P}" stroke-width="4" stroke-linecap="round"/>` +
    `<path d="M226,192 Q236,172 250,186 Q246,196 236,196 Z" fill="${P}"/><circle cx="242" cy="184" r="1.6" fill="${N}"/><path d="M250,188 l8,2 l4,-3 m-4,3 l4,3" fill="none" stroke-width=".8"/>`,
  lutins: () => [[140, 250], [200, 262], [260, 246], [300, 230]].map(([x, y]) => ombre(x, y + 2, 12) + `<path d="M${x - 9},${y} L${x - 6},${y - 22} H${x + 6} L${x + 9},${y} Z" fill="${P}"/><circle cx="${x}" cy="${y - 30}" r="8" fill="${P}"/>` +
    `<path d="M${x - 9},${y - 34} L${x},${y - 56} L${x + 9},${y - 34} Z" fill="${N}"/>${yeux(x, y - 30, 3, 1.4)}`).join(''),
  brigands: () => D.feu() + [140, 260].map((x, i) => perso(x, 244, `<path d="M${x - 12},${176} h24" stroke-width="5"/>`)).join(''),
  moulin: () => `<path d="M150,250 V140 L200,104 L250,140 V250 Z" fill="${P}" stroke-width="1.6"/><circle cx="250" cy="210" r="44" fill="none" stroke-width="2"/>` +
    [0, 1, 2, 3, 4, 5].map(k => L(250, 210, 250 + 44 * Math.cos(k * 1.05), 210 + 44 * Math.sin(k * 1.05), 1.2)).join('') + `<rect x="180" y="200" width="22" height="50" fill="${N}"/>`,
  tour: () => L(170, 260, 186, 70, 2) + L(230, 260, 214, 70, 2) + [240, 200, 160, 120].map(y => L(172 + (260 - y) * .06, y, 228 - (260 - y) * .06, y, 1.2)).join('') +
    `<path d="M172,70 H228 V50 L200,30 L172,50 Z" fill="${P}" stroke-width="1.6"/>`,
  tumulus: () => `<path d="M40,250 Q200,120 360,250 Z" fill="${P}" stroke-width="1.6"/><path d="M170,250 V214 H230 V250 Z" fill="${N}"/><path d="M234,252 L272,226 L276,236 L240,262 Z" fill="${P}" stroke-width="1.2"/>` + herbes(6, 260),
  barque: () => `<path d="M120,226 Q200,252 290,226 L278,214 H132 Z" fill="${P}" stroke-width="1.6"/>` + L(240, 214, 280, 120, 1.8) + L(110, 220, 80, 260, 1),
  lune: () => `<circle cx="300" cy="66" r="22" fill="${P}" stroke-width="1.4"/>` + [[80, 40], [140, 70], [240, 30], [360, 110], [40, 90]].map(([x, y]) => etoile(x, y)).join(''),
  tonneaux: () => [[140, 250], [200, 256], [260, 248], [170, 206]].map(([x, y]) => `<path d="M${x - 22},${y} Q${x - 28},${y - 22} ${x - 22},${y - 44} H${x + 22} Q${x + 28},${y - 22} ${x + 22},${y} Z" fill="${P}"/>` +
    L(x - 25, y - 12, x + 25, y - 12, 1) + L(x - 25, y - 32, x + 25, y - 32, 1)).join(''),
  chapelle: () => `<path d="M130,250 V150 L200,100 L270,150 V250 Z" fill="${P}" stroke-width="1.6"/><path d="M182,250 V196 Q200,176 218,196 V250 Z" fill="${N}"/>` + L(200, 100, 200, 70, 1.6) + L(188, 80, 212, 80, 1.6) +
    `<path d="M150,150 L170,130 L176,146 L196,120" fill="none" stroke-width="1" opacity=".6"/>`,
  grenouille: () => `<ellipse cx="200" cy="240" rx="80" ry="12" fill="${P}" stroke-width="1"/>` + `<path d="M170,236 Q170,200 200,200 Q230,200 230,236 Z" fill="${P}"/><circle cx="188" cy="200" r="7" fill="${P}"/><circle cx="212" cy="200" r="7" fill="${P}"/>` +
    yeux(200, 200, 12, 2.4) + `<path d="M186,192 l4,-12 l5,8 l5,-10 l5,10 l5,-8 l4,12 Z" fill="${N}"/><path d="M188,218 q12,6 24,0" fill="none" stroke-width="1"/>`,
  enfant: () => ombre(200, 256, 40) + `<path d="M170,256 L176,232 H224 L230,256 Z" fill="${P}"/>` + `<path d="M188,232 L190,204 Q200,198 210,204 L212,232 Z" fill="${P}"/><circle cx="200" cy="192" r="9" fill="${P}"/>` +
    `<path d="M196,194 v4 M204,194 v4" stroke-width="1"/>`,
  armure: () => ombre(200, 262, 46) + `<path d="M176,250 L180,190 Q200,180 220,190 L224,250 Z" fill="${P}" stroke-width="1.6"/><path d="M184,184 V156 Q200,140 216,156 V184 Z" fill="${P}" stroke-width="1.6"/>` +
    L(188, 166, 212, 166, 2),
  saule: () => `<path d="M186,300 Q190,200 180,120 H222 Q212,200 216,300 Z" fill="${P}" stroke-width="1.6"/>` + Array.from({ length: 16 }, (_, i) => `<path d="M${200 + (i - 8) * 6},110 Q${200 + (i - 8) * 22},${100} ${200 + (i - 8) * 24},${200 + (i % 4) * 16}" fill="none" stroke-width=".9"/>`).join(''),
  sables: () => Array.from({ length: 5 }, (_, i) => `<ellipse cx="200" cy="240" rx="${30 + i * 26}" ry="${8 + i * 6}" fill="none" stroke-width=".8" opacity="${1 - i * .15}"/>`).join('') +
    `<path d="M170,240 q4,-20 20,-30 M230,240 q-4,-22 -16,-36" fill="none" stroke-width="2"/>`,
  peaux: () => [[120, 90], [200, 80], [280, 92]].map(([x, y]) => L(x, y - 20, x, y, 1) + `<path d="M${x - 20},${y} Q${x},${y - 6} ${x + 20},${y} L${x + 16},${y + 50} Q${x},${y + 60} ${x - 16},${y + 50} Z" fill="${P}"/>`).join('') + L(80, 70, 320, 70, 2),
  lucioles: () => Array.from({ length: 40 }, (_, i) => `<circle cx="${30 + (i * 83) % 340}" cy="${60 + (i * 47) % 200}" r="${1 + i % 3}" fill="${N}"/>`).join(''),
  cascade: () => `<path d="M100,-4 V260 H300 V-4" fill="${P}" stroke-width="1.4"/>` + Array.from({ length: 14 }, (_, i) => L(108 + i * 14, -4, 108 + i * 14 + (i % 2) * 3, 260, .8, .6)).join('') + `<path d="M150,180 Q200,140 250,180 V260 H150 Z" fill="${N}"/>`,
  pommier: () => `<path d="M190,262 Q196,200 180,160 H220 Q204,200 210,262 Z" fill="${P}" stroke-width="1.6"/><path d="M100,160 Q90,80 200,70 Q310,80 300,160 Q200,190 100,160 Z" fill="${P}" stroke-width="1.6"/>` +
    [[140, 120], [180, 100], [230, 130], [260, 104], [200, 146], [120, 150]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" fill="${N}"/>`).join(''),
  potager: () => [210, 236, 262].map(y => `<path d="M60,${y} Q200,${y - 8} 340,${y}" fill="none" stroke-width="1"/>` + Array.from({ length: 7 }, (_, i) => herbe(80 + i * 40, y - 2, .8)).join('')).join('') + DESSIN.ruche(),
  feuxFollets: () => [[120, 170], [200, 140], [280, 180], [240, 110]].map(([x, y]) => `<path d="M${x},${y + 14} q-10,-12 0,-26 q4,12 8,8 q4,12 -8,18 Z" fill="${N}"/><circle cx="${x + 2}" cy="${y + 4}" r="18" fill="none" stroke-width=".5" stroke-dasharray="2 4"/>`).join(''),
  hutte: () => `<path d="M110,252 L200,120 L290,252 Z" fill="${P}" stroke-width="1.6"/>` + Array.from({ length: 9 }, (_, i) => L(200, 116, 120 + i * 20, 254, .8)).join('') + `<path d="M180,252 L200,210 L220,252 Z" fill="${N}"/>`,
  cristaux: () => [[120, 260, 20, 70], [170, 250, 14, 90], [220, 262, 22, 110], [280, 256, 16, 76], [320, 264, 12, 50]].map(([x, y, w, h]) =>
    `<path d="M${x - w},${y} L${x - w * .7},${y - h * .7} L${x},${y - h} L${x + w * .7},${y - h * .7} L${x + w},${y} Z" fill="${P}" stroke-width="1.3"/>` + L(x, y - h, x, y, .7, .5)).join(''),
  etoiles: () => Array.from({ length: 30 }, (_, i) => etoile(20 + (i * 71) % 360, 20 + (i * 29) % 150, 2 + i % 3)).join(''),
  grandChene: () => `<path d="M90,300 Q140,240 130,-5 H270 Q260,240 310,300 Z" fill="${P}" stroke-width="2.4"/><path d="M170,280 V200 Q170,160 200,150 Q230,160 230,200 V280 Z" fill="${N}"/>` +
    [150, 250].map(x => `<path d="M${x},20 q8,60 0,140" fill="none" stroke-width="1" opacity=".6"/>`).join('') + `<path d="M180,190 l20,-26 l20,26" fill="none" stroke="${P}" stroke-width="1.2"/>`,
  ancien: () => ombre(200, 280, 130) + `<path d="M110,290 Q140,200 140,90 Q200,60 260,90 Q260,200 290,290 Z" fill="${P}" stroke-width="2.4"/>` +
    `<path d="M142,120 Q90,100 60,40 M80,70 l-20,6 M258,120 Q310,100 340,40 M320,70 l20,6 M140,180 Q90,190 70,240 M260,180 Q310,190 330,240" fill="none" stroke-width="5" stroke-linecap="round"/>` +
    `<ellipse cx="176" cy="130" rx="12" ry="8" fill="${N}"/><ellipse cx="224" cy="130" rx="12" ry="8" fill="${N}"/><circle cx="176" cy="130" r="3" fill="${P}" stroke="none"/><circle cx="224" cy="130" r="3" fill="${P}" stroke="none"/>` +
    `<path d="M170,180 Q200,196 230,180 Q200,210 170,180 Z" fill="${N}"/>` + [[150, 230], [240, 220], [200, 250]].map(([x, y]) => `<path d="M${x},${y} q6,-14 0,-28" fill="none" stroke-width=".9" opacity=".6"/>`).join(''),
};

export function sceneForet(f) {
  const fond = CHEMIN[f.chemin] || CHEMIN.sentier;
  const dessin = () => teinter((DESSIN[f.dessin] || (() => ''))(), TEINTE[f.dessin]);
  const sol = `<rect width="400" height="152" fill="${CIEL}" stroke="none"/><rect y="152" width="400" height="148" fill="${SOL}" stroke="none"/>`;
  return `<svg viewBox="0 0 400 300" xmlns="http://www.w3.org/2000/svg" class="scene">
  <g stroke="${N}" stroke-linejoin="round" fill="none">${sol}${fond()}${dessin()}</g></svg>`;
}
