// Le domaine des Arolles : crêtes, lacs, remontées, pistes et défis (x vers l'est, z vers le sud, en mètres)
export const CRETES = [   // [x, z, hauteur, largeur de versant]
  [[40, 430, 150, 130], [200, 350, 235, 150], [350, 290, 305, 190], [540, 300, 222, 140], [640, 260, 300, 130], [760, 215, 400, 165], [890, 240, 300, 130], [985, 270, 262, 130], [1080, 280, 290, 120], [1180, 300, 352, 130], [1300, 370, 250, 130], [1490, 450, 190, 130]],
  [[350, 290, 300, 170], [310, 500, 215, 150], [250, 700, 120, 130], [220, 860, 60, 110]],
  [[760, 215, 395, 150], [750, 400, 300, 120], [705, 590, 205, 120], [690, 760, 130, 120], [700, 880, 70, 110]],
  [[1180, 300, 345, 120], [1210, 480, 262, 110], [1250, 680, 175, 120], [1230, 870, 92, 120], [1190, 990, 45, 110]],
];
export const VILLAGE = [770, 1255, 62];
export const LACS = [
  { id: 'cirque', nom: 'Lac du Cirque', x: 985, z: 640, r: 58, ax: 1.15, az: 0.9 },
  { id: 'vallee', nom: 'Lac des Aulnes', x: 1020, z: 1215, r: 66, ax: 1.35, az: 0.8 },
];
export const PLATS = [];
// r : flocons nécessaires (forfait), v : vitesse de la remontée (m/s)
export const REMONTEES = [
  { id: 'village', nom: 'Télésiège du Village', type: 'siege', bas: [708, 1192], haut: [628, 850], r: 0 },
  { id: 'stade', nom: 'Télésiège du Stade', type: 'siege', bas: [828, 1186], haut: [850, 772], r: 3 },
  { id: 'dome', nom: 'Télésiège du Dôme', type: 'siege', bas: [470, 940], haut: [365, 345], r: 7 },
  { id: 'cirque', nom: 'Télésiège du Cirque', type: 'siege', bas: [905, 738], haut: [905, 330], r: 13 },
  { id: 'pic', nom: 'Télécabine du Pic', type: 'cabine', bas: [596, 838], haut: [742, 262], r: 20 },
  { id: 'aiguille', nom: 'Téléphérique de l’Aiguille', type: 'cabine', bas: [1130, 930], haut: [1160, 352], r: 28 },
];
// c : couleur, l : largeur
export const PISTES = [
  { id: 'perdrix', nom: 'Les Perdrix', c: 'verte', l: 34, pts: [[628, 862], [560, 905], [530, 975], [575, 1040], [640, 1080], [650, 1135], [680, 1180], [712, 1206]] },
  { id: 'lievre', nom: 'Le Lièvre blanc', c: 'bleue', l: 28, pts: [[642, 862], [700, 912], [742, 985], [752, 1055], [742, 1120], [738, 1184]] },
  { id: 'stade', nom: 'Stade de slalom', c: 'rouge', l: 34, pts: [[905, 942], [892, 1000], [886, 1070], [880, 1130], [866, 1180]], },
  { id: 'park', nom: 'Snowpark des Aulnes', c: 'parc', l: 40, pts: [[915, 938], [965, 985], [985, 1050], [958, 1115], [905, 1160], [850, 1192]] },
  { id: 'lagopede', nom: 'Le Lagopède', c: 'bleue', l: 32, pts: [[360, 358], [290, 420], [262, 510], [300, 600], [380, 660], [405, 740], [390, 830], [430, 900], [468, 942]] },
  { id: 'edelweiss', nom: 'L’Edelweiss', c: 'rouge', l: 28, pts: [[374, 358], [420, 430], [430, 520], [480, 600], [500, 700], [475, 800], [468, 870], [470, 930]] },
  { id: 'arolles', nom: 'Traverse des Arolles', c: 'verte', l: 24, pts: [[474, 950], [520, 990], [560, 1035], [620, 1075]] },
  { id: 'cirque', nom: 'Le Cirque', c: 'rouge', l: 30, pts: [[912, 344], [960, 400], [940, 470], [885, 530], [880, 610], [900, 680], [902, 728]] },
  { id: 'retour', nom: 'Retour du Cirque', c: 'bleue', l: 26, pts: [[856, 784], [822, 818], [812, 865], [840, 900], [905, 935]] },
  { id: 'bouquetin', nom: 'Face du Bouquetin', c: 'noire', l: 26, pts: [[738, 278], [690, 340], [660, 420], [610, 500], [580, 590], [578, 690], [592, 826]] },
  { id: 'gypaete', nom: 'Le Gypaète', c: 'rouge', l: 28, pts: [[752, 274], [812, 340], [830, 420], [800, 500], [790, 590], [812, 680], [896, 730]] },
  { id: 'aiguille', nom: 'L’Aiguille noire', c: 'noire', l: 24, pts: [[1156, 366], [1120, 440], [1130, 520], [1160, 600], [1140, 690], [1100, 770], [1105, 860], [1128, 922]] },
  { id: 'chamois', nom: 'Combe des Chamois', c: 'rouge', l: 26, pts: [[1170, 364], [1250, 430], [1310, 520], [1320, 620], [1290, 740], [1270, 850], [1200, 910], [1138, 934]] },
  { id: 'liaison', nom: 'Liaison du Dôme', c: 'verte', l: 22, pts: [[620, 860], [570, 893], [520, 920], [478, 934]] },
  { id: 'lac', nom: 'Traversée du Lac', c: 'bleue', l: 24, pts: [[912, 748], [975, 768], [1040, 815], [1090, 875], [1124, 924]] },
  { id: 'aulnes', nom: 'Les Aulnes', c: 'bleue', l: 28, pts: [[1126, 940], [1080, 985], [1050, 1040], [1010, 1080], [955, 1118]] },
];

// modules posés sur les pistes : s = distance depuis le départ, d = décalage latéral
export const MODULES = [
  { t: 'saut', p: 'perdrix', s: 352, d: 0, w: 7, L: 8, h: 1.7 },
  { t: 'saut', p: 'lievre', s: 150, d: -8, w: 5, L: 6, h: 1.1 },
  { t: 'saut', p: 'stade', s: 60, d: 12, w: 4.5, L: 6, h: 1.1 },
  { t: 'saut', p: 'retour', s: 128, d: 0, w: 8, L: 11, h: 2.6 },
  // snowpark
  { t: 'rail', p: 'park', s: 48, d: -7, L: 11, h: 0.55 }, { t: 'box', p: 'park', s: 48, d: 6, L: 10, h: 0.5 },
  { t: 'saut', p: 'park', s: 96, d: -7, w: 6, L: 7, h: 1.5 }, { t: 'saut', p: 'park', s: 96, d: 7, w: 6, L: 9, h: 2.1 },
  { t: 'saut', p: 'park', s: 152, d: 0, w: 9, L: 9, h: 2.1 },
  { t: 'rail', p: 'park', s: 202, d: 7, L: 14, h: 0.6 }, { t: 'box', p: 'park', s: 202, d: -6, L: 12, h: 0.5 },
  { t: 'saut', p: 'park', s: 252, d: 0, w: 10, L: 10, h: 2.4 },
  // Dôme
  { t: 'saut', p: 'lagopede', s: 250, d: 0, w: 9, L: 12, h: 2.8 }, { t: 'saut', p: 'lagopede', s: 520, d: 8, w: 5, L: 7, h: 1.4 },
  { t: 'saut', p: 'edelweiss', s: 120, d: -8, w: 5, L: 7, h: 1.5 }, { t: 'tronc', p: 'edelweiss', s: 330, d: 10, L: 11, h: 0.6 },
  { t: 'tronc', p: 'arolles', s: 60, d: 7, L: 10, h: 0.55 }, { t: 'saut', p: 'edelweiss', s: 480, d: 0, w: 8, L: 9, h: 2 },
  { t: 'saut', p: 'edelweiss', s: 400, d: -7, w: 5, L: 7, h: 1.5 }, { t: 'rail', p: 'edelweiss', s: 440, d: 7, L: 12, h: 0.55 },
  // Cirque
  { t: 'saut', p: 'cirque', s: 290, d: 0, w: 9, L: 12, h: 3 }, { t: 'saut', p: 'cirque', s: 150, d: 9, w: 5, L: 7, h: 1.4 },
  { t: 'tronc', p: 'lac', s: 120, d: -6, L: 12, h: 0.6 }, { t: 'saut', p: 'lac', s: 200, d: 0, w: 7, L: 8, h: 1.7 },
  // Pic
  { t: 'saut', p: 'gypaete', s: 170, d: 0, w: 9, L: 10, h: 2 }, { t: 'saut', p: 'bouquetin', s: 380, d: 8, w: 6, L: 8, h: 1.8 },
  // Aiguille
  { t: 'saut', p: 'chamois', s: 150, d: 0, w: 9, L: 10, h: 2.3 }, { t: 'rail', p: 'chamois', s: 235, d: -7, L: 14, h: 0.6 }, { t: 'box', p: 'chamois', s: 235, d: 6, L: 12, h: 0.5 },
  { t: 'saut', p: 'chamois', s: 320, d: 0, w: 9, L: 11, h: 2.7 }, { t: 'tronc', p: 'chamois', s: 400, d: 6, L: 13, h: 0.65 }, { t: 'saut', p: 'chamois', s: 480, d: 0, w: 10, L: 12, h: 3 },
];
// t : slalom | descente | bigair | slopestyle | halfpipe | tremplin ; a→b : portion de piste ; or/argent/bronze réglés par tools/sim.mjs
export const DEFIS = [
  { id: 'd1', t: 'slalom', nom: 'Premier slalom', p: 'lievre', a: 40, b: 335, pas: 26, amp: 5.5, lp: 7, m: [33, 27, 23] },
  { id: 'd2', t: 'descente', nom: 'Descente des Perdrix', p: 'perdrix', a: 30, b: 470, pas: 62, amp: 5, lp: 11, m: [46.5, 38.5, 33] },
  { id: 'd3', t: 'bigair', nom: 'Saut des Perdrix', p: 'perdrix', a: 215, b: 470, saut: 352, m: [60, 180, 350] },
  { id: 'd4', t: 'slalom', nom: 'Slalom du Stade', p: 'stade', a: 14, b: 226, pas: 17, amp: 5.5, lp: 6, m: [36.5, 30.5, 27] },
  { id: 'd5', t: 'slopestyle', nom: 'Snowpark des Aulnes', p: 'park', a: 8, b: 320, m: [400, 1200, 2600] },
  { id: 'd6', t: 'bigair', nom: 'Big air du Retour', p: 'retour', a: 8, b: 240, saut: 128, m: [150, 400, 700] },
  { id: 'd7', t: 'descente', nom: 'Descente du Lagopède', p: 'lagopede', a: 14, b: 690, pas: 75, amp: 6, lp: 11, m: [55, 44, 36] },
  { id: 'd8', t: 'slalom', nom: 'Géant de l’Edelweiss', p: 'edelweiss', a: 14, b: 385, pas: 30, amp: 6.5, lp: 7, m: [38.5, 31.5, 26] },
  { id: 'd9', t: 'bigair', nom: 'Saut du Dôme', p: 'lagopede', a: 120, b: 400, saut: 250, m: [250, 600, 1000] },
  { id: 'd10', t: 'slopestyle', nom: 'Rodéo de l’Edelweiss', p: 'edelweiss', a: 300, b: 596, m: [300, 900, 1900] },
  { id: 'd11', t: 'slalom', nom: 'Géant du Cirque', p: 'cirque', a: 12, b: 420, pas: 28, amp: 7, lp: 7, m: [48, 40, 33.5] },
  { id: 'd12', t: 'bigair', nom: 'Saut du Cirque', p: 'cirque', a: 150, b: 430, saut: 290, m: [300, 800, 1400] },
  { id: 'd13', t: 'descente', nom: 'Traversée du Lac', p: 'lac', a: 8, b: 285, pas: 52, amp: 5, lp: 10, m: [36, 29, 24.5] },
  { id: 'd14', t: 'descente', nom: 'Face du Bouquetin', p: 'bouquetin', a: 12, b: 545, pas: 66, amp: 7, lp: 10, m: [45, 34, 26] },
  { id: 'd15', t: 'slalom', nom: 'Super-G du Gypaète', p: 'gypaete', a: 12, b: 505, pas: 38, amp: 8, lp: 7.5, m: [47, 37, 29.5] },
  { id: 'd16', t: 'descente', nom: 'L’Aiguille d’une traite', p: 'aiguille', a: 12, b: 575, pas: 60, amp: 7, lp: 9.5, m: [47, 36, 27.5] },
  { id: 'd17', t: 'slopestyle', nom: 'Freestyle des Chamois', p: 'chamois', a: 90, b: 560, m: [800, 2400, 4800] },
  { id: 'd18', t: 'slalom', nom: 'Slalom de l’Aiguille', p: 'aiguille', a: 300, b: 575, pas: 19, amp: 6, lp: 6, m: [38.5, 32.5, 28.5] },
  // piste freestyle, tracée après les autres (voir freestyle.js)
  { id: 'd19', t: 'slopestyle', nom: 'La Voltige', p: 'voltige', a: 34, b: 440, m: [1000, 3500, 7500] },
  { id: 'd20', t: 'halfpipe', nom: 'Half-pipe des Arolles', p: 'voltige', a: 304, b: 422, m: [400, 1500, 3800] },
  // saut à ski : la note est la distance (voir tremplin.js)
  { id: 'd21', t: 'tremplin', nom: 'Le Grand Tremplin', p: 'tremplin', a: 84, b: 350, saut: 172, centre: true, metres: true, m: [60, 80, 100] },
  // versant est : une note sur 100 (voir est.js)
  { id: 'd22', t: 'freeride', nom: 'La Face oubliée', p: 'face', a: 30, b: 520, centre: true, m: [40, 60, 80] },
  // piste de bobsleigh : un chrono, sans portes (voir bob.js)
  { id: 'd23', t: 'bobsleigh', nom: 'La Couleuvre', p: 'bob', a: 16, b: 900, centre: true, chrono: true, m: [58, 48.5, 45.5] },
];

// remontée qui dessert chaque piste
export const ACCES = { perdrix: 'village', lievre: 'village', liaison: 'village', arolles: 'village', stade: 'stade', park: 'stade', voltige: 'stade', retour: 'stade', lagopede: 'dome', edelweiss: 'dome', cirque: 'cirque', lac: 'cirque', bouquetin: 'pic', gypaete: 'pic', aiguille: 'aiguille', chamois: 'aiguille', tremplin: 'aiguille', face: 'perche', bob: 'dome', flambeaux: 'village', aulnes: 'aiguille' };
export const COUL = { verte: '#2f8f5b', bleue: '#2e6fc2', rouge: '#d23b32', noire: '#22252b', parc: '#e58a1f', glace: '#3a9cc6' };
export const TYPES = { freeride: { n: 'Freeride', r: 'Une note sur 100 : 40 pour la ligne (barres sautées, couloir choisi), 35 pour les sauts, 25 pour la fluidité. Une chute coûte 9 points.' }, slalom: { n: 'Slalom', r: 'Passe entre les piquets. Porte manquée : 3 s de pénalité.' }, descente: { n: 'Descente', r: 'Franchis les larges portes le plus vite possible.' }, bigair: { n: 'Big air', r: 'Un seul saut, la plus belle figure, et on se pose.' }, slopestyle: { n: 'Slopestyle', r: 'Enchaîne sauts et rails jusqu’à l’arrivée. Une chute efface le combo en cours.' }, halfpipe: { n: 'Half-pipe', r: 'D’un mur à l’autre : monte jusqu’à la lèvre, décolle, retombe dans la courbe.' }, tremplin: { n: 'Saut à ski', r: 'Saute au bord de la table, garde les deux côtés appuyés pour planer (Maj au clavier), relâche avant de toucher la neige. Seule la distance compte.' }, bobsleigh: { n: 'Bobsleigh', r: 'Pousse au départ, puis tiens la trajectoire. Rester bas dans les virages et diriger peu fait gagner du temps.' } };
