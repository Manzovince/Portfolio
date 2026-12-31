// Le Grand Adret : crêtes, lacs, torrents, remontées, sentiers, modules et défis (x vers l'est, z vers le sud, en mètres)
export const LIEU = { nom: 'Grand Adret', village: 'Les Clarines' };
export const CRETES = [   // [x, z, hauteur, largeur de versant]
  [[-40, 300, 150, 130], [110, 215, 190, 120], [230, 150, 238, 130], [340, 190, 196, 110], [450, 150, 232, 110], [540, 95, 282, 110], [622, 62, 348, 125], [712, 100, 272, 110], [800, 160, 228, 110], [890, 110, 300, 120], [985, 150, 246, 110], [1080, 220, 196, 120], [1200, 300, 160, 130]],
  [[230, 150, 230, 140], [262, 240, 198, 120], [225, 330, 170, 125], [252, 440, 138, 120], [205, 560, 104, 120], [225, 680, 74, 110], [180, 780, 50, 100]],
  [[622, 62, 330, 110], [600, 155, 236, 105], [628, 260, 196, 110], [588, 370, 160, 115], [612, 480, 126, 110], [598, 590, 102, 105], [570, 700, 66, 100]],
  [[890, 110, 285, 110], [898, 218, 208, 105], [935, 320, 172, 110], [915, 440, 138, 110], [968, 560, 106, 110], [935, 690, 72, 100]],
];
export const VILLAGE = [560, 1015, 52];
export const LACS = [
  { id: 'gentianes', nom: 'Lac des Gentianes', x: 770, z: 432, r: 40, ax: 1.2, az: 0.9 },
  { id: 'aulnes', nom: 'Lac des Aulnes', x: 792, z: 1012, r: 50, ax: 1.45, az: 0.8 },
];
export const TORRENTS = [
  { nom: 'Torrent des Gentianes', l: 2.6, pts: [[766, 468], [742, 520], [760, 590], [738, 660], [752, 740], [732, 810], [764, 880], [776, 950], [784, 985]] },
  { nom: 'Ruisseau de l’Adret', l: 1.9, pts: [[446, 250], [432, 340], [446, 430], [430, 520], [420, 600], [352, 690], [330, 790], [346, 880], [330, 980], [342, 1060], [364, 1151]] },
];
export const PLATS = [];
// r : étoiles nécessaires (forfait), type : siège ou cabine
export const REMONTEES = [
  { id: 'village', nom: 'Télésiège des Clarines', type: 'siege', bas: [500, 962], haut: [470, 650], r: 0 },
  { id: 'bois', nom: 'Télésiège du Bois', type: 'siege', bas: [612, 952], haut: [622, 606], r: 4 },
  { id: 'alpage', nom: 'Télésiège de l’Alpage', type: 'siege', bas: [330, 640], haut: [268, 238], r: 9 },
  { id: 'gentianes', nom: 'Télécabine des Gentianes', type: 'cabine', bas: [566, 640], haut: [600, 152], r: 16 },
  { id: 'roc', nom: 'Télésiège du Roc', type: 'siege', bas: [858, 640], haut: [898, 218], r: 26 },
  { id: 'vallon', nom: 'Télésiège du Vallon', type: 'siege', bas: [1102, 1036], haut: [1130, 590], r: 12, tard: true },   // tard : posé après la forêt, avec La Cabriole (freestyle.js)
];
// n : longueur nominale (modules et défis sont placés par rapport à elle, puis mis à l'échelle du tracé réel)
// c : couleur ; g : genre (flow, tech, saut, balade) ; l : largeur ; lac : [amplitude, longueur d'onde] des virages ajoutés au tracé ; b : hauteur des virages relevés
export const PISTES = [
  // Clarines
  { id: 'marmottes', n: 472, nom: 'Les Marmottes', c: 'verte', g: 'flow', l: 3.8, b: 1.3, lac: [22, 112], pts: [[456, 658], [418, 690], [398, 750], [414, 820], [430, 880], [440, 930], [484, 978]] },
  { id: 'clarines', n: 388, nom: 'La Clarine', c: 'bleue', g: 'flow', l: 3.2, b: 1.6, lac: [19, 82], pts: [[480, 662], [497, 715], [488, 780], [498, 840], [500, 900], [510, 966]] },
  { id: 'mousses', n: 408, nom: 'Les Mousses', c: 'bleue', g: 'tech', l: 2.2, b: 0.55, lac: [13, 62], pts: [[484, 648], [535, 684], [556, 750], [550, 815], [556, 880], [594, 956]] },
  // Bois
  { id: 'bucheron', n: 370, nom: 'La Ligne du Bûcheron', c: 'parc', g: 'saut', l: 4.4, b: 1.8, lac: [13, 128], pts: [[632, 616], [664, 680], [656, 760], [668, 840], [654, 900], [628, 958]] },
  { id: 'racines', n: 408, nom: 'Les Racines', c: 'rouge', g: 'tech', l: 2, b: 0.55, lac: [13, 60], pts: [[612, 616], [606, 680], [612, 750], [602, 815], [608, 880], [606, 940]] },
  { id: 'scierie', n: 414, nom: 'Dirt de la Scierie', c: 'parc', g: 'saut', l: 5, b: 1.6, lac: [10, 150], pts: [[640, 606], [692, 640], [712, 710], [702, 780], [712, 850], [694, 915], [642, 956]] },
  // Alpage
  { id: 'balcon', n: 658, nom: 'Sentier du Balcon', c: 'verte', g: 'balade', l: 1.7, b: 0.25, lac: [17, 104], pts: [[258, 246], [180, 280], [112, 350], [122, 450], [98, 540], [140, 620], [230, 650], [318, 648]] },
  { id: 'adret', n: 558, nom: 'L’Adret', c: 'bleue', g: 'flow', l: 3.2, b: 1.7, lac: [28, 108], pts: [[278, 250], [306, 320], [302, 400], [312, 480], [304, 560], [326, 632]] },
  { id: 'moutons', n: 522, nom: 'La Crête des Moutons', c: 'rouge', g: 'tech', l: 1.9, b: 0.45, lac: [17, 74], pts: [[260, 250], [216, 330], [206, 410], [204, 490], [214, 560], [264, 606], [320, 652]] },
  // Gentianes
  { id: 'gentiane', n: 574, nom: 'La Gentiane', c: 'rouge', g: 'flow', l: 2.8, b: 1.7, lac: [26, 104], pts: [[610, 166], [644, 220], [650, 300], [644, 380], [652, 460], [646, 540], [630, 594]] },
  { id: 'lac', n: 686, nom: 'Le Tour du lac', c: 'bleue', g: 'balade', l: 2, b: 0.45, lac: [13, 84], pts: [[614, 154], [696, 172], [764, 222], [826, 290], [850, 372], [842, 460], [796, 512], [806, 580], [852, 630]] },
  { id: 'couloir', n: 604, nom: 'Le Couloir', c: 'noire', g: 'tech', l: 2, b: 0.6, lac: [19, 72], pts: [[590, 164], [554, 230], [536, 310], [540, 390], [526, 470], [536, 550], [560, 628]] },
  // Roc
  { id: 'roc', n: 538, nom: 'Le Roc noir', c: 'noire', g: 'tech', l: 1.9, b: 0.55, lac: [18, 70], pts: [[890, 230], [888, 300], [900, 380], [892, 460], [896, 540], [866, 630]] },
  { id: 'vertigineuse', n: 540, nom: 'La Vertigineuse', c: 'parc', g: 'saut', l: 4.6, b: 1.9, lac: [18, 140], pts: [[910, 230], [966, 290], [992, 380], [998, 470], [988, 560], [935, 622], [872, 648]] },
  { id: 'retour', n: 504, nom: 'Retour des Aulnes', c: 'verte', g: 'balade', l: 2.4, b: 0.8, lac: [16, 96], pts: [[852, 652], [884, 720], [856, 790], [806, 834], [748, 856], [728, 910], [680, 958], [626, 970]] },
  // lignes secrètes : sans balises, absentes du plan tant qu'on ne les a pas roulées
  { id: 's1', n: 506, nom: 'La Combe aux loups', c: 'secret', g: 'flow', l: 2, b: 1.4, lac: [15, 72], pts: [[372, 240], [380, 330], [374, 420], [382, 510], [372, 590], [340, 632]] },
  { id: 's2', n: 532, nom: 'Le Bois des lutins', c: 'secret', g: 'tech', l: 1.6, b: 0.5, lac: [12, 58], pts: [[206, 676], [240, 740], [256, 810], [286, 880], [370, 940], [452, 980]] },
  { id: 's3', n: 466, nom: 'La Voie du chamois', c: 'secret', g: 'saut', l: 2.6, b: 1.2, lac: [12, 100], pts: [[708, 216], [722, 270], [714, 330], [712, 400], [710, 480], [696, 560], [648, 598]] },
  { id: 's4', n: 740, nom: 'Le Bout du monde', c: 'secret', g: 'balade', l: 1.6, b: 0.6, lac: [15, 84], pts: [[1016, 236], [1066, 330], [1078, 430], [1064, 520], [1072, 610], [1020, 700], [950, 750], [892, 790]] },
];

// modules : s = distance depuis le départ (recalée sur la portion la plus droite), d = décalage latéral
// saut (tremplin seul), table (bosse pleine), double (trou à franchir), drop (marche en bois), bosses (à pomper), poutre / tronc (équilibre), racines / pierrier
export const MODULES = [];
const m = (p, t, s, o = {}) => MODULES.push({ p, t, s, d: 0, ...o });
const bosses = (p, s, n, h = 0.5, e = 7) => m(p, 'bosses', s, { n, h, e, L: n * e }), table = (p, s, h = 1.2, G = 4, o = {}) => m(p, 'table', s, { h, L: 4.5 + h * 1.6, G, R: 5 + h * 2.4, ...o }), double = (p, s, h = 1.6, G = 5, o = {}) => m(p, 'double', s, { h, L: 4.5 + h * 1.6, G, R: 6 + h * 2.4, ...o });
bosses('marmottes', 60, 4, 0.42); bosses('marmottes', 210, 5, 0.45); table('marmottes', 300, 0.7, 2.5); bosses('marmottes', 372, 4, 0.45);
table('clarines', 46, 0.8, 2.5); bosses('clarines', 120, 5, 0.5); table('clarines', 205, 1.0, 3.5); bosses('clarines', 262, 4, 0.5); table('clarines', 330, 1.1, 4);
m('mousses', 'racines', 70, { L: 20 }); m('mousses', 'tronc', 130, { L: 9, h: 0.5, d: 0.2 }); m('mousses', 'racines', 180, { L: 26 }); m('mousses', 'drop', 250, { h: 0.7, L: 4.5 }); m('mousses', 'racines', 300, { L: 20 });
table('bucheron', 30, 1.3, 4.5); table('bucheron', 88, 1.6, 5.5); double('bucheron', 136, 1.7, 5.5); m('bucheron', 'drop', 180, { h: 1.4, L: 7, l: 3 }); table('bucheron', 226, 1.9, 6.5); double('bucheron', 280, 1.9, 6.5); table('bucheron', 330, 1.5, 5);
m('racines', 'racines', 40, { L: 26 }); m('racines', 'pierrier', 95, { L: 20 }); m('racines', 'drop', 140, { h: 0.9, L: 5 }); m('racines', 'racines', 185, { L: 34 }); m('racines', 'poutre', 245, { L: 11, h: 0.6 }); m('racines', 'pierrier', 290, { L: 24 }); m('racines', 'racines', 340, { L: 20 });
table('scierie', 34, 1.4, 4.5); table('scierie', 82, 1.8, 5.5); double('scierie', 134, 1.9, 6); table('scierie', 188, 2.1, 6.5); double('scierie', 242, 2.1, 6.5); table('scierie', 298, 2.2, 7); bosses('scierie', 345, 4, 0.55);
bosses('balcon', 330, 3, 0.35); m('balcon', 'pierrier', 180, { L: 14 }); m('balcon', 'poutre', 420, { L: 10, h: 0.45, d: 0.1 });
bosses('adret', 56, 5, 0.5); table('adret', 140, 1.2, 4); bosses('adret', 215, 5, 0.55); table('adret', 300, 1.3, 4.5); table('adret', 380, 1.4, 5); bosses('adret', 440, 5, 0.55);
m('moutons', 'pierrier', 60, { L: 28 }); m('moutons', 'drop', 125, { h: 0.9, L: 5 }); m('moutons', 'pierrier', 190, { L: 24 }); m('moutons', 'racines', 290, { L: 28 }); m('moutons', 'drop', 350, { h: 1.1, L: 5.5 }); m('moutons', 'racines', 410, { L: 20 });
table('gentiane', 60, 1.3, 4.5); bosses('gentiane', 120, 4, 0.55); table('gentiane', 190, 1.5, 5.5); m('gentiane', 'drop', 260, { h: 1.3, L: 6 }); bosses('gentiane', 320, 5, 0.55); table('gentiane', 400, 1.6, 5.5); double('gentiane', 470, 1.6, 5.5);
m('lac', 'pierrier', 120, { L: 16 }); bosses('lac', 230, 4, 0.4); m('lac', 'poutre', 420, { L: 10, h: 0.45 });
m('couloir', 'pierrier', 40, { L: 34 }); m('couloir', 'drop', 104, { h: 1, L: 6 }); m('couloir', 'pierrier', 160, { L: 34 }); m('couloir', 'drop', 240, { h: 1.6, L: 6.5 }); m('couloir', 'pierrier', 300, { L: 26 }); m('couloir', 'racines', 390, { L: 34 }); m('couloir', 'drop', 455, { h: 1.2, L: 5.5 }); m('couloir', 'racines', 500, { L: 20 });
m('roc', 'pierrier', 30, { L: 40 }); m('roc', 'drop', 100, { h: 1.6, L: 6.5 }); m('roc', 'pierrier', 150, { L: 36 }); m('roc', 'poutre', 225, { L: 13, h: 0.8 }); m('roc', 'pierrier', 270, { L: 34 }); m('roc', 'drop', 335, { h: 1.8, L: 7 }); m('roc', 'racines', 390, { L: 30 }); m('roc', 'pierrier', 440, { L: 20 });
table('vertigineuse', 46, 1.8, 6); double('vertigineuse', 106, 2, 7); m('vertigineuse', 'drop', 182, { h: 2, L: 8, l: 3.4 }); table('vertigineuse', 220, 2.3, 7.5); double('vertigineuse', 285, 2.3, 7.5); m('vertigineuse', 'drop', 345, { h: 1.8, L: 8, l: 3.4 }); table('vertigineuse', 400, 2.4, 8); double('vertigineuse', 460, 2, 7);
bosses('retour', 90, 5, 0.42); table('retour', 220, 0.8, 3); bosses('retour', 330, 4, 0.42);
bosses('s1', 70, 6, 0.6); table('s1', 180, 1.5, 5); bosses('s1', 260, 6, 0.6); m('s2', 'tronc', 90, { L: 12, h: 0.6 }); m('s2', 'racines', 170, { L: 30 }); m('s2', 'tronc', 260, { L: 14, h: 0.7 }); m('s2', 'drop', 330, { h: 1, L: 5 });
table('s3', 62, 1.4, 5); m('s3', 'drop', 150, { h: 1.5, L: 7, l: 2.4 }); double('s3', 230, 2, 7); m('s3', 'poutre', 310, { L: 14, h: 0.8 }); m('s4', 'pierrier', 110, { L: 24 }); bosses('s4', 260, 6, 0.5); m('s4', 'poutre', 420, { L: 12, h: 0.6 });

// t : descente | bigair | slopestyle | course | propre ; a→b : portion du sentier ; m : [bronze, argent, or], réglés avec tools/sim.mjs
export const DEFIS = [
  { id: 'd1', t: 'descente', nom: 'Descente des Marmottes', p: 'marmottes', a: 14, b: 420, pas: 52, m: [41.5, 34.5, 30] },
  { id: 'd2', t: 'propre', nom: 'Les Mousses sans poser le pied', p: 'mousses', a: 40, b: 340, m: [60, 78, 92] },
  { id: 'd3', t: 'course', nom: 'Course des Clarines', p: 'clarines', a: 16, b: 350, riv: [0.8, 0.86, 0.92], m: [3, 2, 1] },
  { id: 'd4', t: 'bigair', nom: 'Saut de la Clarine', p: 'clarines', a: 150, b: 300, saut: 205, m: [100, 350, 600] },
  { id: 'd5', t: 'descente', nom: 'Chrono de la Clarine', p: 'clarines', a: 190, b: 350, pas: 40, m: [17.5, 14.5, 12.8] },
  { id: 'd6', t: 'slopestyle', nom: 'Dirt de la Scierie', p: 'scierie', a: 12, b: 385, m: [600, 2000, 4000] },
  { id: 'd7', t: 'bigair', nom: 'Big air du Bûcheron', p: 'bucheron', a: 186, b: 322, saut: 226, m: [150, 550, 1000] },
  { id: 'd8', t: 'propre', nom: 'Les Racines sans poser le pied', p: 'racines', a: 14, b: 370, m: [45, 65, 82] },
  { id: 'd9', t: 'course', nom: 'Course du Bûcheron', p: 'bucheron', a: 12, b: 370, riv: [0.84, 0.9, 0.96], m: [3, 2, 1] },
  { id: 'd10', t: 'descente', nom: 'Chrono de l’Adret', p: 'adret', a: 14, b: 500, pas: 48, m: [47, 39, 34] },
  { id: 'd11', t: 'course', nom: 'Course de l’Adret', p: 'adret', a: 60, b: 520, riv: [0.86, 0.92, 0.98, 1], m: [3, 2, 1] },
  { id: 'd12', t: 'propre', nom: 'La Crête sans poser le pied', p: 'moutons', a: 20, b: 430, m: [40, 60, 78] },
  { id: 'd13', t: 'descente', nom: 'Le Balcon au chrono', p: 'balcon', a: 14, b: 560, pas: 60, m: [73, 61, 53.5] },
  { id: 'd14', t: 'descente', nom: 'Chrono de la Gentiane', p: 'gentiane', a: 14, b: 500, pas: 50, m: [45.5, 38, 33.5] },
  { id: 'd15', t: 'bigair', nom: 'Saut des Gentianes', p: 'gentiane', a: 145, b: 290, saut: 190, m: [200, 700, 1300] },
  { id: 'd16', t: 'propre', nom: 'Le Couloir sans poser le pied', p: 'couloir', a: 16, b: 520, m: [30, 50, 70] },
  { id: 'd17', t: 'course', nom: 'Course du Lac', p: 'lac', a: 14, b: 560, riv: [0.92, 0.98, 1.03, 1.07], m: [3, 2, 1] },
  { id: 'd18', t: 'descente', nom: 'Le Roc noir d’une traite', p: 'roc', a: 14, b: 440, pas: 44, m: [55, 46, 39.5] },
  { id: 'd19', t: 'slopestyle', nom: 'La Vertigineuse', p: 'vertigineuse', a: 14, b: 500, m: [900, 3200, 6500] },
  { id: 'd20', t: 'course', nom: 'Finale du Roc', p: 'vertigineuse', a: 60, b: 520, riv: [0.96, 1.02, 1.07, 1.12], m: [3, 2, 1] },
  { id: 'd21', t: 'slopestyle', nom: 'La Cabriole', p: 'cabriole', a: 26, b: 428, m: [1000, 3500, 7500] },
  { id: 'd22', t: 'halfpipe', nom: 'Half-pipe du Vallon', p: 'cabriole', a: 210, b: 336, m: [300, 1200, 3000] },
  // sur le goudron, au vélo de route (velo : pris d'office au départ). sens -1 : la route est prise en montant, a et b comptés depuis le bas
  { id: 'd23', t: 'descente', nom: 'La descente du Grand Adret', p: 'grandadret', velo: 'route', a: 84, b: 1544, pas: 130, m: [131, 110, 96.5] },
  { id: 'd24', t: 'course', nom: 'Course des Lacets', p: 'lacets', velo: 'route', a: 26, b: 925, riv: [0.72, 0.8, 0.88, 0.95], m: [3, 2, 1] },
  { id: 'd25', t: 'descente', nom: 'Contre-la-montre du lac', p: 'tourlac', velo: 'route', a: 88, b: 928, pas: 120, m: [69, 58, 52.5] },
  { id: 'd26', t: 'propre', nom: 'Les épingles sans une faute', p: 'lacets', velo: 'route', a: 210, b: 670, m: [60, 78, 92] },
  { id: 'd27', t: 'descente', nom: 'La montée du Vallon', p: 'lacets', velo: 'route', sens: -1, a: 60, b: 700, pas: 90, m: [78, 66, 58] },
  { id: 'd28', t: 'course', nom: 'Critérium des Aulnes', p: 'tourlac', velo: 'route', a: 208, b: 918, riv: [0.54, 0.62, 0.7, 0.78], m: [3, 2, 1] },
];

// remontée qui dessert chaque sentier
export const ACCES = { marmottes: 'village', clarines: 'village', mousses: 'village', s2: 'village', bucheron: 'bois', racines: 'bois', scierie: 'bois', balcon: 'alpage', adret: 'alpage', moutons: 'alpage', s1: 'alpage', gentiane: 'gentianes', lac: 'gentianes', couloir: 'gentianes', s3: 'gentianes', roc: 'roc', vertigineuse: 'roc', retour: 'roc', s4: 'roc', cabriole: 'vallon', grandadret: 'routes', lacets: 'routes', tourlac: 'routes', gare: 'routes' };
// les routes n'ont pas de remontée : elles sont ouvertes dès le début
export const ROUTIER = { id: 'routes', nom: 'Routes', r: 0 };
export const COUL = { verte: '#3b8f4e', bleue: '#2b72c4', rouge: '#d0382c', noire: '#24252a', parc: '#e8821c', route: '#6d7178', secret: '#8b4fb0' };
export const TYPES = {
  descente: { n: 'Chrono', r: 'Passe toutes les portes le plus vite possible. Porte manquée : 3 s de pénalité.' }, bigair: { n: 'Big air', r: 'Un seul saut compte : la figure la mieux notée possible, bien posée.' },
  slopestyle: { n: 'Slopestyle', r: 'Enchaîne les figures jusqu’en bas. Une chute fait perdre le combo en cours.' }, halfpipe: { n: 'Half-pipe', r: 'D’un mur à l’autre : monte jusqu’à la lèvre, décolle, retombe dans la courbe.' }, course: { n: 'Course', r: 'Départ groupé. Termine sur le podium, premier pour l’or.' }, propre: { n: 'Sans poser le pied', r: 'Ni chute, ni arrêt. Chaque dérapage, secousse ou sortie du sentier coûte des points.' } };
