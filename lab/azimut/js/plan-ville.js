// Pontmiroir, la petite ville au sud du vallon : tout ce qui est dessiné à la main (rivière, rues, places, sentiers, épreuves) et la forme générale de son bassin.
// Sans dépendance : relief.js y prend la hauteur du terrain, ville.js construit le reste.
import { fbm, lerp, smooth, clamp } from './util.js?v=1';
export const NOM_VILLE = 'Pontmiroir', NORD = 1152;   // au nord de cette ligne, c'est le vallon : rien n'y bouge
// la rivière : le Miroir sort du vallon par une gorge et traverse la ville entre deux quais
export const RIVIERE = { nom: 'Le Miroir', l: 10, pts: [[676, 1146.8], [674, 1172], [664, 1200], [640, 1240], [620, 1290], [608, 1345], [606, 1400], [614, 1455], [632, 1510], [646, 1565], [648, 1625], [630, 1690], [606, 1750], [622, 1815], [664, 1870], [690, 1922]] };
export const QUAIS = { z0: 1272, z1: 1632, haut: 2.7 };   // hauteur du quai au-dessus de l'eau
const P = RIVIERE.pts; export const xRiv = z => { z = clamp(z, P[0][1], P.at(-1)[1] - 0.01); let i = 0; while (P[i + 1][1] <= z) i++; const t = (z - P[i][1]) / (P[i + 1][1] - P[i][1]), q = k => P[clamp(k, 0, P.length - 1)][0]; return 0.5 * (2 * q(i) + (q(i + 1) - q(i - 1)) * t + (2 * q(i - 1) - 5 * q(i) + 4 * q(i + 1) - q(i + 2)) * t * t + (3 * q(i) - q(i - 1) - 3 * q(i + 1) + q(i + 2)) * t * t * t); };
export const eauRiv = z => 6.78 - 3.1 * smooth(1148, 1240, z) - clamp((z - 1190) / 730) * 2.9;
export const BUTTE = { x: 444, z: 1390, h: 23, r: 60 }, STADE = { x: 884, z: 1478, R: 36.5, L: 84.39, l: 8 }, PARC = [702, 1415, 764, 1490];
// la forme du bassin ; plus haut que z = 1250, elle se fond dans l'ancien bord du vallon (voir relief.js)
export function bassin(x, z) {
  const d = Math.abs(x - xRiv(z)), wx = x + fbm(x * 0.007, z * 0.007, 2) * 34, camp = 1 - smooth(120, 40, Math.max(Math.abs(x - 665) - 240, Math.abs(z - 1440) - 190, 0));
  let h = eauRiv(z) + QUAIS.haut + 0.016 * d + fbm(x * 0.011, z * 0.011, 2) * 5 * camp * smooth(8, 60, d);
  h += 66 * smooth(350, 110, wx + 90 * smooth(1650, 1880, z) * -1) + 74 * smooth(950, 1130, wx + 150 * smooth(1660, 1880, z));
  h += 26 * smooth(1870, 1925, z) * smooth(20, 90, d);
  h += Math.exp(-(((x - 1040) / 60) ** 2 + ((z - 1318) / 60) ** 2)) * 20 + Math.exp(-(((x - 185) / 60) ** 2 + ((z - 1345) / 60) ** 2)) * 14;
  const b = Math.hypot(x - BUTTE.x, z - BUTTE.z) / BUTTE.r; return h + BUTTE.h * Math.exp(-b * b);
}
// rues : [points, largeur, sol (0 pavés, 1 dalles), côtés bâtis [gauche, droite] dans le sens du tracé, genre des maisons, nom]. bati : 0 rien, 1 maisons
export const RUES = [
  { id: 'grande', nom: 'Grande Rue', l: 6, sol: 0, g: 'vieux', e: 2, com: 1, pts: [[592, 1248], [578, 1290], [560, 1340], [548, 1376]] },
  { id: 'grande2', nom: 'Grande Rue', l: 6, sol: 0, g: 'vieux', e: 2, com: 1, pts: [[546, 1424], [552, 1468], [570, 1528], [590, 1590], [604, 1652]] },
  { id: 'quaio', nom: 'Quai des Tanneurs', l: 7, sol: 1, g: 'vieux', e: 2, quai: -1, z: [1268, 1636], cote: [0, 1] },
  { id: 'quaie', nom: 'Quai Neuf', l: 7, sol: 1, g: 'neuf', e: 2, quai: 1, z: [1268, 1636], cote: [1, 0] },
  { id: 'pont', nom: 'Rue du Pont', l: 6, sol: 0, g: 'vieux', e: 2, com: 1, pts: [[560, 1401], [596, 1401]] },
  { id: 'avenue', nom: 'Avenue des Tilleuls', l: 11, sol: 0, g: 'neuf', e: 2, com: 1, arbres: 1, pts: [[616, 1401], [700, 1403], [780, 1406], [822, 1410]] },
  { id: 'montee', nom: 'Montée du Château', l: 4, sol: 0, g: 'vieux', e: 1, pts: [[532, 1386], [512, 1352], [472, 1330], [428, 1342], [404, 1378], [412, 1412], [440, 1420], [456, 1406]] },
  { id: 'rempart', nom: 'Rue du Rempart', l: 4, sol: 0, g: 'vieux', e: 1, pts: [[573, 1300], [534, 1300], [500, 1312], [478, 1329]] },
  { id: 'jardins', nom: 'Rue des Jardins', l: 4.4, sol: 0, g: 'vieux', e: 1, pts: [[551, 1460], [514, 1470], [470, 1470], [428, 1450], [402, 1424]] },
  { id: 'lavoir', nom: 'Rue du Lavoir', l: 4.4, sol: 0, g: 'vieux', e: 1, pts: [[572, 1534], [530, 1540], [482, 1524], [462, 1472]] },
  { id: 'tilleuls', nom: 'Rue de l’École', l: 6, sol: 0, g: 'neuf', e: 1, pts: [[688, 1290], [690, 1340], [692, 1403], [694, 1500], [700, 1560], [702, 1622]] },
  { id: 'stade', nom: 'Rue du Stade', l: 6, sol: 0, g: 'neuf', e: 1, pts: [[766, 1296], [770, 1350], [774, 1406], [776, 1500], [778, 1560], [776, 1622]] },
  { id: 'nord', nom: 'Rue des Vergers', l: 5, sol: 0, g: 'pav', e: 1, pts: [[630, 1284], [688, 1290], [766, 1296], [830, 1330], [842, 1384]] },
  { id: 'mil', nom: 'Rue Neuve', l: 5, sol: 0, g: 'neuf', e: 1, pts: [[618, 1348], [690, 1348], [770, 1350]] },
  { id: 'sud', nom: 'Rue du Marais', l: 5, sol: 0, g: 'neuf', e: 1, pts: [[640, 1504], [694, 1500], [776, 1500]] },
  { id: 'fond', nom: 'Rue des Peupliers', l: 5, sol: 0, g: 'pav', e: 1, pts: [[658, 1620], [702, 1622], [776, 1622], [812, 1600], [822, 1560]] },
  { id: 'sud2', nom: 'Rue du Moulin', l: 5, sol: 0, g: 'neuf', e: 1, pts: [[656, 1560], [700, 1560], [778, 1560], [822, 1560]] },
  // ruelles entre la Grande Rue et le quai : des raccourcis
  ...[[[566, 1326], [598, 1330]], [[555, 1358], [592, 1364]], [[549, 1444], [598, 1440]], [[560, 1496], [612, 1492]], [[580, 1560], [628, 1556]], [[600, 1630], [632, 1622]]].map((pts, i) => ({ id: 'r' + i, nom: '', l: 2.6, sol: 0, g: '', cote: [0, 0], pts })),
  { id: 'escalier', nom: 'Grand Escalier', l: 3.4, sol: 0, g: '', cote: [0, 0], marches: 1, pts: [[529, 1400], [505, 1398], [470, 1396], [457, 1398]] },
];
export const MARCHE = [520, 1376, 566, 1426], PARVIS = { x: 820, z: 1396, r: 0 }, FONTAINE = { x: 532, z: 1412, r: 2 };
export const PONTS_VILLE = [{ id: 'vieux', nom: 'Le Vieux Pont', z: 1401, w: 7, L: 25, h: 1.5, pierre: 1 }, { id: 'passerelle', nom: 'La passerelle', z: 1318, w: 2.8, L: 23, h: 0.9 }, { id: 'moulin', nom: 'Le pont du Moulin', z: 1556, w: 5, L: 24, h: 1.2, pierre: 1 }];
export const EGLISE = { x: 503, z: 1440, a: 1.35, s: 1.75 }, MAIRIE = { x: 543, z: 1366 }, HALLE = { x: 549, z: 1393, a: 0, l: 9, p: 15 }, ECOLE = { x: 728, z: 1384 }, KIOSQUE = { x: 751, z: 1475, r: 2.9 };
// sentiers : comme ceux du vallon (voir domaine.js)
export const PISTES_VILLE = [
  { id: 'bourg', nom: 'Chemin de Pontmiroir', c: 'jaune', g: 'balade', l: 2.1, lac: [0], pmin: -0.3, pts: [[579, 986], [589, 1012], [604, 1050], [630, 1100], [642, 1150], [634, 1195], [610, 1230], [592, 1254]] },
  { id: 'guet', nom: 'Sentier du Guet', c: 'vert', g: 'tech', l: 1.2, lac: [3, 60], pmin: -0.45, pmax: 0.5, pts: [[843, 1386], [900, 1372], [958, 1392], [1010, 1440], [1056, 1412], [1062, 1352], [1040, 1296], [1005, 1236], [950, 1170], [870, 1122], [780, 1092], [700, 1072], [640, 1070], [613, 1065]] },
  { id: 'vignes', nom: 'Montée des vignes', c: 'rouge', g: 'tech', l: 1.2, lac: [3, 50], pmin: -0.45, pmax: 0.5, pts: [[402, 1424], [345, 1440], [282, 1470], [228, 1430], [190, 1352], [232, 1260], [330, 1200], [440, 1152], [530, 1100], [604, 1052]] },
  { id: 'bords', nom: 'Les bords du Miroir', c: 'bleu', g: 'balade', l: 1.8, lac: [3, 80], pmin: -0.2, pts: [[604, 1650], [596, 1700], [566, 1762], [590, 1822], [650, 1826], [720, 1800], [770, 1740], [790, 1680], [778, 1624]] },
];
export const BELVEDERES_VILLE = [{ id: 'chateau', nom: 'La tour de Pontmiroir', x: 453, z: 1396, tour: 1 }, { id: 'guet', nom: 'Le Guet', x: 1040, z: 1318 }, { id: 'chapelle', nom: 'La chapelle des vignes', x: 185, z: 1345, chapelle: 1 }];
export const NOMS_VILLE = [['Pontmiroir', 590, 1236, 1.35], ['Place du Marché', 534, 1410, 0.85], ['Jardin public', 733, 1452, 0.8], ['Stade', 884, 1478, 0.9], ['Coteau des vignes', 300, 1540, 0.9], ['Prés du Miroir', 700, 1740, 0.9]];
// épreuves : dep = [x, z, cap, nom]. La piste d'athlétisme : 400 m à la corde
const S = STADE, tour = [[1, 1], [0.707, 1.35], [0, 1.707], [-0.707, 1.35], [-1, 1], [-1, -1], [-0.707, -1.35], [0, -1.707], [0.707, -1.35], [1, -1]].map(([a, b]) => { const r = S.R + 2.2, u = Math.max(0, Math.abs(b) - 1) / 0.707; return [S.x + a * r, S.z + Math.sign(b) * (S.L / 2 + u * r)]; });
export const TRAILS_VILLE = [
  { id: 'bourg', nom: 'L’aller-retour de Pontmiroir', t: 'Hameau, tour du château, hameau. Le grand escalier coupe la montée.', pts: [['La tour de Pontmiroir', 455, 1398]], med: [390, 325, 284] },
  { id: 'piste', nom: 'Un tour de piste', t: 'Un tour complet à la corde, sur la piste du stade.', dep: [S.x + S.R + 2.2, S.z, 0, 'Le stade'], pts: tour.map((p, i) => [`${[40, 70, 100, 130, 160, 240, 270, 300, 330, 360][i]} mètres`, ...p]), med: [100, 85, 75], piste: 1 }];
export const ORIENTATIONS_VILLE = [
  { id: 'sprint', nom: 'Le sprint de Pontmiroir', t: 'Huit balises dans les rues et les ruelles. Tout se joue sur le choix d’itinéraire.', dep: [546, 1412, 0.4, 'Place du Marché'], med: [465, 360, 285], postes: [[51, 604, 1330, 'Bout de la ruelle, côté quai'], [52, 506, 1322, 'Coude de la rue du Rempart'], [53, 440, 1416, 'Pied des remparts'], [54, 481, 1482, 'Croisement, côté sud'], [55, 596, 1493, 'Ruelle, côté quai'], [56, 733, 1438, 'Bord du bassin'], [57, 768, 1360, 'Coin de rue'], [58, 640, 1356, 'Quai Neuf, coin de rue']] }];
export const LEURRES_VILLE = [[61, 560, 1536], [62, 704, 1508], [63, 414, 1356]];
