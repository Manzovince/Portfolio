// Le vallon des Aubiers (carré de 1 152 m, x vers l'est, z vers le sud) : tout ce qui est dessiné à la main. Sans dépendance graphique.
// Pour le grand monde : d'autres feuilles comme celle-ci, posées côte à côte (voir README).
import { NOMS_VILLE, TRAILS_VILLE, ORIENTATIONS_VILLE, LEURRES_VILLE } from './plan-ville.js?v=1';   // la ville, au sud : un fichier à part
export const NOM = 'Le vallon des Aubiers';
// crêtes : [x, z, hauteur, largeur]
export const CRETES = [
  [[120, 1010, 58, 80], [120, 820, 104, 88], [118, 620, 142, 92], [190, 400, 176, 98], [310, 210, 214, 104], [470, 96, 268, 112], [640, 118, 206, 92], [800, 178, 232, 104], [940, 320, 192, 100], [1000, 540, 158, 92], [985, 760, 108, 88], [1010, 960, 66, 80]],
  [[640, 118, 206, 74], [690, 290, 158, 60], [716, 440, 138, 56], [690, 590, 88, 48]],   // l'échine du Merle, entre le lac et la combe
];
export const LACS = [{ x: 452, z: 372, r: 34, ax: 1.25, az: 0.9 }, { x: 733, z: 1452, r: 9, ax: 1.2, az: 1, bassin: 1 }];
export const TORRENTS = [{ nom: 'Le Miroir', l: 3.4, pts: [[486, 398], [545, 470], [528, 600], [560, 740], [640, 860], [668, 990], [676, 1148]] }, { nom: 'La Combe', l: 2.4, pts: [[842, 380], [838, 520], [800, 640], [738, 770], [668, 878]] }];
// sentiers : g = balade (large) ou tech (étroit) ; l : largeur ; pmin négatif : il peut remonter
export const COUL = { rouge: '#c8402c', jaune: '#e8b23a', bleu: '#2f7fb8', vert: '#3f8a5c' };
export const PISTES = [
  { id: 'lac', nom: 'Chemin du lac', c: 'jaune', g: 'balade', l: 1.9, lac: [5, 90], pmin: -0.12, pts: [[520, 344], [580, 440], [500, 540], [446, 660], [470, 790], [540, 900], [572, 958]] },
  { id: 'cretes', nom: 'Sente des crêtes', c: 'rouge', g: 'tech', l: 1.2, lac: [3, 60], pmin: -0.42, pmax: 0.45, pts: [[468, 109], [320, 212], [205, 390], [132, 610], [140, 800], [270, 900], [420, 930], [560, 968]] },
  { id: 'lacets', nom: 'Lacets du berger', c: 'rouge', g: 'tech', l: 1.2, lac: [0], pmin: -0.1, pmax: 0.5, pts: [[469, 109], [560, 142], [572, 162], [440, 196], [428, 218], [570, 236], [584, 256], [470, 284], [462, 302], [520, 340]] },
  { id: 'combe', nom: 'Combe aux marmottes', c: 'bleu', g: 'balade', l: 1.6, lac: [4, 80], pmin: -0.36, pmax: 0.4, pts: [[524, 338], [610, 352], [708, 420], [780, 470], [812, 590], [748, 700], [700, 800], [640, 910], [584, 962]] },
  { id: 'raidillon', nom: 'Le raidillon', c: 'rouge', g: 'tech', l: 1.1, lac: [2, 50], pmin: -0.1, pmax: 0.6, pts: [[196, 408], [300, 470], [390, 560], [452, 640]] },
  { id: 'foret', nom: 'Sentier des charbonniers', c: 'vert', g: 'tech', l: 1.3, lac: [4, 60], pmin: -0.3, pts: [[760, 686], [660, 700], [560, 690], [462, 745], [330, 760], [262, 892]] },
  { id: 'est', nom: 'Balcon du levant', c: 'vert', g: 'tech', l: 1.2, lac: [3, 70], pmin: -0.35, pmax: 0.42, pts: [[716, 423], [860, 330], [940, 420], [992, 560], [950, 720], [820, 850], [640, 930], [586, 966]] },
];
export const MODULES = [
  { p: 'cretes', t: 'pierrier', s: 190, L: 34 }, { p: 'cretes', t: 'pierrier', s: 420, L: 28 }, { p: 'cretes', t: 'racines', s: 900, L: 40 }, { p: 'raidillon', t: 'racines', s: 210, L: 60 }, { p: 'raidillon', t: 'pierrier', s: 60, L: 40 },
  { p: 'lacets', t: 'pierrier', s: 120, L: 26 }, { p: 'lacets', t: 'pierrier', s: 420, L: 24 }, { p: 'foret', t: 'racines', s: 130, L: 50 }, { p: 'foret', t: 'racines', s: 330, L: 44 }, { p: 'est', t: 'pierrier', s: 300, L: 40 }, { p: 'est', t: 'racines', s: 760, L: 50 }];
export const REMONTEES = [], PLATS = [[528, 330, 13], [356, 286, 6]];   // le refuge, l'orri
export const VILLAGE = [576, 978, 42];
export const REFUGE = { x: 540, z: 322, a: 2.6, nom: 'Refuge du Miroir' };
// points hauts : y monter découvre tout ce qu'on voit de là
export const BELVEDERES = [
  { id: 'dent', nom: 'La Dent du Berger', x: 468, z: 99 }, { id: 'merle', nom: 'L’échine du Merle', x: 712, z: 408 }, { id: 'epaule', nom: 'L’épaule des Moutons', x: 122, z: 640 }, { id: 'levant', nom: 'Le Balcon du levant', x: 1000, z: 556 }, { id: 'souche', nom: 'Le Rocher de la souche', x: 352, z: 700 }];
// noms écrits sur la carte, une fois l'endroit découvert
export const NOMS = [['Les Aubiers', 576, 1026, 1.2], ['Lac du Miroir', 452, 420, 1], ['Combe aux marmottes', 868, 620, 0.9], ['Bois des Charbonniers', 330, 820, 0.9], ...NOMS_VILLE];
// épreuves. Trails : on passe où l'on veut entre les pointages. Médailles en secondes : [bronze, argent, or].
export const TRAILS = [
  { id: 'miroir', nom: 'L’aller-retour du Miroir', t: 'Hameau, refuge, hameau. À toi de choisir par où.', pts: [['Refuge du Miroir', 520, 341]], med: [525, 440, 383] },
  { id: 'dent', nom: 'Le tour de la Dent', t: 'Le refuge, la Dent du Berger, puis retour au hameau.', pts: [['Refuge du Miroir', 520, 341], ['La Dent du Berger', 466, 106]], med: [1215, 1045, 945] }, ...TRAILS_VILLE];
// course d'orientation : [code, x, z, définition]. Le poste est recalé sur un endroit accessible au chargement.
export const DEPART = [571, 955];
export const ORIENTATIONS = [
  { id: 'aubiers', nom: 'L’orientation des Aubiers', t: 'Sept balises entre le hameau et l’échine du Merle. Carte et boussole, sans ta position.', med: [960, 745, 590], postes: [[31, 636, 846, 'Confluent des torrents'], [32, 760, 742, 'Lisière du bois'], [33, 692, 610, 'Bout de l’échine'], [34, 545, 556, 'Rive est du torrent'], [35, 392, 612, 'Croupe au-dessus du chemin'], [36, 352, 700, 'Rocher de la souche'], [37, 440, 860, 'Vallon boisé']] }, ...ORIENTATIONS_VILLE];
export const LEURRES = [[41, 600, 690], [42, 500, 700], [43, 820, 660], [44, 300, 640], ...LEURRES_VILLE];   // d'autres balises, qui ne sont pas les bonnes
