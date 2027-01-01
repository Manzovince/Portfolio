// Le massif de Cluse : lacs, rivières (une suite de sections), sentiers, navette, lieux et défis. x vers l'est, z vers le sud, en mètres
export const LIEU = { nom: 'Massif de Cluse', bas: 'Port-Sauge' };
// y : niveau de l'eau ; r × (ax, az) : taille ; teinte : 0 glaciaire, 1 forêt, 2 émeraude
export const LACS = [
  { id: 'blanc', nom: 'Lac Blanc', x: 250, z: 112, r: 40, ax: 1.15, az: 0.95, y: 56, teinte: [1, 0, 0], prof: 5 },
  { id: 'plan', nom: 'Grand Lac du Plan', x: 560, z: 415, r: 70, ax: 1.36, az: 0.86, y: 28, teinte: [0.25, 0, 0.75], prof: 8 },
  { id: 'melezes', nom: 'Lac des Mélèzes', x: 930, z: 322, r: 47, ax: 1.1, az: 0.95, y: 22, teinte: [0, 1, 0], prof: 6 },
  { id: 'sauge', nom: 'Lac de Port-Sauge', x: 592, z: 1046, r: 60, ax: 1.75, az: 0.76, y: 2, teinte: [0.1, 0.3, 0.6], prof: 6, fond: true },
  // au sud : deux lacs d'où partent les rivières de la côte, puis la mer (forme dans cote.js)
  { id: 'brumes', nom: 'Lac des Brumes', x: 212, z: 1286, r: 40, ax: 1.2, az: 0.9, y: 16, teinte: [0.45, 0.15, 0.4], prof: 6, neuf: 1 },
  { id: 'rennes', nom: 'Lac aux Rennes', x: 952, z: 1478, r: 33, ax: 1.25, az: 0.95, y: 5, teinte: [0.1, 0.6, 0.3], prof: 4, neuf: 1 },
  { id: 'mer', nom: 'Le fjord', x: 576, z: 2010, r: 330, ax: 2.2, az: 1.1, y: -14, teinte: [0, 0, 0, 1], prof: 11, neuf: 1, mer: 1 },
];
// lignes de crête : [x, z, hauteur, largeur de versant]
export const CRETES = [
  [[-60, 60, 170, 110], [60, 20, 230, 110], [170, -10, 285, 105], [290, 4, 262, 95], [400, 70, 232, 95], [500, 120, 248, 100], [610, 90, 300, 110], [720, 60, 268, 105], [840, 90, 236, 105], [960, 130, 214, 105], [1080, 190, 190, 110], [1210, 260, 160, 110]],
  [[500, 120, 236, 90], [470, 210, 168, 80], [430, 280, 104, 62]],
  [[720, 60, 262, 100], [750, 190, 176, 90], [770, 290, 118, 78], [800, 380, 84, 66]],
];
// crêtes du sud, de part et d'autre du fjord
export const CRETES_SUD = [
  [[-60, 1180, 190, 110], [50, 1240, 205, 90], [70, 1400, 225, 100], [140, 1560, 235, 95], [240, 1700, 215, 80], [330, 1860, 175, 68], [340, 1990, 105, 58], [250, 2050, 36, 50]],
  [[-80, 1500, 210, 100], [40, 1720, 165, 80], [96, 1880, 120, 66], [110, 1990, 74, 52]],
  [[400, 1250, 52, 60], [450, 1400, 92, 58], [482, 1530, 138, 56], [462, 1640, 158, 44], [440, 1720, 132, 38]],
  [[880, 1150, 120, 90], [880, 1300, 128, 72], [740, 1560, 70, 50], [690, 1660, 140, 46], [694, 1780, 128, 42], [676, 1880, 58, 40]],
  [[1210, 1200, 200, 110], [1100, 1300, 190, 90], [1085, 1450, 205, 78], [1050, 1600, 195, 80], [1030, 1760, 172, 74], [1010, 1900, 118, 64], [1020, 1990, 48, 50]],
  [[1240, 1700, 200, 100], [1160, 1880, 150, 80], [1130, 1990, 88, 56]],
];
// Une rivière : tracé, puis sections de l'amont vers l'aval. Longueurs et dénivelés sont mis à l'échelle pour relier exactement les deux lacs.
// w : demi-largeur ; q : débit visé (m³/s) ; teinte de l'eau ; mu : grosseur des blocs
// Section : [genre, longueur, { p : pente, dy : hauteur d'un seuil, v : côté du passage (-1 droite … 1 gauche), c : côté, d : décor à partir d'ici, m : repère }]
//   calme, rapide, chicane, seuil, marches, chute, toboggan, vagues, ile, tresses, arbre, anse, plage
//   gradins : n chutes de suite, une vasque ronde entre chaque ; passes : une large cascade à trois passages (glissade à gauche, saut au milieu, escalier à droite) ; rideau : chute assez haute pour que l'eau se détache de la roche
// Décors : a alpin, f forêt, g gorge, p prairie, s dalles
export const RIVIERES = [
  { id: 'laiteuse', nom: 'La Laiteuse', c: 'rouge', de: 'blanc', a: 'plan', w: 4.7, q: 19, teinte: [1, 0, 0], mu: 1.1, meandre: [6, 74], d: 'Un torrent de glacier, de bassin en bassin entre les blocs de granit.',
    pts: [[262, 128], [285, 165], [336, 200], [306, 268], [236, 318], [268, 382], [348, 372], [402, 420], [462, 424], [488, 424]],
    S: [['calme', 24, { d: 'a' }], ['rapide', 34, { p: 0.03 }], ['anse', 14, { c: 1 }], ['seuil', 14, { dy: 0.8, v: -0.3 }], ['rapide', 40, { p: 0.045 }], ['marches', 34, { n: 3, dy: 0.65, m: 'marches' }], ['plage', 20, { c: -1, m: 'moraine' }],
      ['chicane', 52, { p: 0.035 }], ['chute', 24, { dy: 1.9, m: 'verrou' }], ['rapide', 44, { p: 0.05 }], ['anse', 14, { c: -1 }], ['seuil', 14, { dy: 1, v: 0.35 }], ['ile', 44, { p: 0.03 }], ['rapide', 38, { p: 0.05 }], ['plage', 18, { c: 1, m: 'nevé' }], ['marches', 26, { n: 2, dy: 0.8 }],
      ['chicane', 46, { p: 0.04 }], ['seuil', 14, { dy: 0.9, v: 0 }], ['rapide', 40, { p: 0.04, d: 'f' }], ['vagues', 36, { p: 0.03 }], ['calme', 34, {}]] },
  { id: 'vagabonde', nom: 'La Vagabonde', c: 'bleue', de: 'blanc', a: 'sauge', w: 5, q: 19, teinte: [0.55, 0.1, 0.35], mu: 0.9, meandre: [13, 96], d: 'La plus longue : une grande chute, des méandres d’alpage, des bras de gravier, un vieux moulin.',
    pts: [[232, 118], [196, 128], [140, 166], [92, 248], [120, 338], [80, 428], [130, 520], [98, 618], [160, 700], [138, 790], [210, 862], [292, 900], [334, 968], [428, 1010], [500, 1036], [528, 1042]],
    S: [['calme', 30, { d: 'a' }], ['rapide', 50, { p: 0.045 }], ['seuil', 14, { dy: 0.8, v: 0.3 }], ['chicane', 48, { p: 0.045 }], ['anse', 14, { c: 1 }], ['marches', 34, { n: 3, dy: 0.7 }], ['rapide', 48, { p: 0.055 }], ['plage', 20, { c: -1, m: 'voile' }], ['chute', 26, { dy: 3, m: 'grandechute' }], ['calme', 26, {}], ['rapide', 44, { p: 0.05 }], ['seuil', 14, { dy: 1, v: -0.3 }],
      ['calme', 66, { d: 'p', p: 0.006 }], ['plage', 24, { c: 1, m: 'alpage' }], ['calme', 60, { p: 0.008 }], ['tresses', 110, { p: 0.014, m: 'tresses' }], ['vagues', 40, { p: 0.028 }],
      ['rapide', 56, { p: 0.045, d: 'f' }], ['arbre', 16, { c: -1 }], ['chicane', 56, { p: 0.045 }], ['seuil', 14, { dy: 1.1, v: 0.3 }], ['anse', 14, { c: -1 }], ['marches', 46, { n: 4, dy: 0.8 }], ['rapide', 50, { p: 0.055 }], ['plage', 22, { c: 1, m: 'moulin' }],
      ['toboggan', 26, { p: 0.16, d: 'g' }], ['vagues', 54, { p: 0.035 }], ['chute', 24, { dy: 2, m: 'marmites' }], ['rapide', 40, { p: 0.045 }], ['ile', 48, { p: 0.03, d: 'f' }], ['rapide', 44, { p: 0.04 }], ['calme', 40, { d: 'p' }], ['seuil', 16, { dy: 1.1, v: 0.35, droit: 1, m: 'digue' }], ['vagues', 44, { p: 0.025 }], ['calme', 66, {}]] },
  { id: 'cluse', nom: 'La Cluse', c: 'rouge', de: 'plan', a: 'sauge', w: 7, q: 36, teinte: [0, 0, 1], mu: 1.15, meandre: [5, 90], d: 'La grande gorge calcaire : de l’eau verte et puissante entre deux murs, sous l’arche.',
    pts: [[546, 440], [536, 482], [518, 542], [560, 612], [622, 664], [592, 742], [520, 772], [500, 842], [560, 892], [588, 950], [586, 1004], [588, 1026]],
    S: [['calme', 34, { d: 'f' }], ['vagues', 40, { p: 0.025 }], ['anse', 16, { c: 1 }], ['rapide', 44, { p: 0.032 }], ['seuil', 16, { dy: 0.9, v: -0.35 }], ['plage', 22, { c: -1, m: 'passeur' }], ['chicane', 56, { p: 0.032, d: 'g' }], ['vagues', 46, { p: 0.035 }], ['anse', 16, { c: -1, m: 'grotte' }], ['seuil', 16, { dy: 1.1, v: 0.3 }], ['rapide', 40, { p: 0.035 }],
      ['chute', 26, { dy: 2, m: 'arche' }], ['calme', 26, { m: 'vasque' }], ['vagues', 60, { p: 0.04 }], ['chicane', 44, { p: 0.035 }], ['anse', 16, { c: 1 }], ['marches', 40, { n: 3, dy: 0.85 }], ['vagues', 50, { p: 0.035 }], ['seuil', 16, { dy: 1.2, v: 0, m: 'sortie' }], ['plage', 26, { c: 1, d: 'f' }], ['rapide', 40, { p: 0.03 }], ['calme', 40, { d: 'p' }]] },
  { id: 'sombre', nom: 'La Sombre', c: 'verte', de: 'melezes', a: 'sauge', w: 5.8, q: 21, teinte: [0, 1, 0], mu: 0.8, meandre: [9, 84], conf: { w: 8.2 }, d: 'Une rivière de forêt, des arbres couchés et des îles. Plus bas, les Dalles la rejoignent et elle devient large.',
    pts: [[934, 340], [938, 376], [962, 440], [908, 500], [950, 572], [902, 632], [842, 664], [850, 742], [792, 802], [812, 880], [742, 930], [694, 986], [650, 1020], [630, 1034]],
    S: [['calme', 40, { d: 'f' }], ['rapide', 40, { p: 0.02 }], ['plage', 22, { c: 1, m: 'castors' }], ['arbre', 18, { c: 1 }], ['calme', 30, {}], ['ile', 52, { p: 0.018 }], ['seuil', 14, { dy: 0.7, v: 0.3 }], ['calme', 26, {}], ['arbre', 18, { c: -1 }], ['rapide', 48, { p: 0.028 }], ['anse', 14, { c: 1 }], ['vagues', 36, { p: 0.024 }], ['calme', 30, {}],
      ['rapide', 42, { p: 0.026, m: 'confluent' }], ['plage', 24, { c: -1, m: 'confluence' }], ['vagues', 70, { p: 0.026 }], ['ile', 60, { p: 0.02 }], ['seuil', 18, { dy: 0.8, v: -0.3 }], ['vagues', 60, { p: 0.026, m: 'pontsusp' }], ['anse', 16, { c: -1 }], ['rapide', 46, { p: 0.024, d: 'p' }], ['vagues', 60, { p: 0.024 }], ['calme', 60, {}]] },
  { id: 'dalles', nom: 'Les Dalles', c: 'noire', de: 'plan', a: 'sombre', w: 4.5, q: 16, teinte: [0.2, 0.1, 0.7], mu: 0.9, meandre: [5, 70], d: 'De grands toboggans de roche lisse, l’un après l’autre, avec une vasque au bas de chacun.',
    pts: [[628, 424], [662, 428], [722, 442], [762, 502], [720, 572], [768, 632], [826, 652], [846, 668]],
    S: [['calme', 40, { d: 'f' }], ['rapide', 38, { p: 0.022 }], ['toboggan', 22, { p: 0.14, d: 's' }], ['calme', 20, {}], ['seuil', 14, { dy: 0.6, v: 0.3 }], ['plage', 20, { c: 1, m: 'dalles' }], ['toboggan', 30, { p: 0.14, m: 'grandtoboggan' }], ['calme', 22, {}], ['rapide', 34, { p: 0.02 }], ['anse', 14, { c: -1 }], ['toboggan', 20, { p: 0.15 }], ['calme', 16, {}], ['chute', 24, { dy: 1.8 }], ['rapide', 40, { p: 0.022, d: 'f' }], ['vagues', 30, { p: 0.02 }], ['calme', 18, {}]] },
  // les rivières de la côte, toujours à la fin : leur rang sert de graine
  { id: 'lente', nom: 'La Lente', c: 'verte', de: 'sauge', a: 'mer', w: 8.4, q: 34, teinte: [0.1, 0.45, 0.45], mu: 0.8, meandre: [17, 150], neuf: 1, d: 'Large et tranquille, elle prend tout son temps entre les prés et les bois, puis s’ouvre sur le fjord.',
    pts: [[662, 1076], [686, 1112], [716, 1180], [672, 1250], [586, 1284], [536, 1352], [580, 1432], [662, 1474], [678, 1550], [612, 1606], [566, 1660], [556, 1716]],
    S: [['calme', 60, { d: 'p' }], ['vagues', 40, { p: 0.02 }], ['calme', 60, { p: 0.008 }], ['plage', 26, { c: 1, m: 'verger' }], ['ile', 70, { p: 0.012, d: 'f' }], ['calme', 60, { p: 0.008 }], ['arbre', 18, { c: -1 }], ['rapide', 44, { p: 0.02 }], ['anse', 18, { c: 1 }], ['calme', 50, { d: 'p', p: 0.008 }], ['tresses', 110, { p: 0.012, m: 'bancs' }], ['calme', 40, {}],
      ['passes', 46, { dy: 5, d: 'f', m: 'passes', nom: 'Les Trois Passes' }], ['vagues', 24, { p: 0.022 }], ['plage', 26, { c: -1, m: 'sauna' }], ['ile', 70, { p: 0.014 }], ['calme', 50, { p: 0.008 }], ['arbre', 18, { c: 1 }], ['vagues', 60, { p: 0.024 }], ['calme', 40, { d: 'p', p: 0.008 }], ['plage', 26, { c: 1, m: 'estuaire' }], ['calme', 90, { p: 0.004 }]] },
  { id: 'fendue', nom: 'La Fendue', c: 'noire', de: 'brumes', a: 'mer', w: 5, q: 20, teinte: [0.3, 0.05, 0.65], mu: 1.15, meandre: [5, 80], neuf: 1, d: 'Une fente dans le granit, des chutes, des marches et peu de repos. La mer est au bout.',
    pts: [[238, 1306], [262, 1348], [244, 1420], [300, 1482], [374, 1500], [398, 1576], [346, 1650], [352, 1730], [418, 1786], [470, 1822], [502, 1836]],
    S: [['calme', 34, { d: 'f' }], ['rapide', 36, { p: 0.03 }], ['seuil', 14, { dy: 0.8, v: 0.3 }], ['anse', 14, { c: -1 }], ['chicane', 44, { p: 0.032, d: 'g' }], ['marches', 40, { n: 3, dy: 0.8 }], ['vagues', 36, { p: 0.03 }], ['anse', 14, { c: 1 }], ['chute', 26, { dy: 2.2, m: 'fente' }], ['calme', 22, {}], ['rapide', 40, { p: 0.04 }], ['seuil', 14, { dy: 1.1, v: -0.3 }], ['plage', 20, { c: 1, m: 'stabbur' }], ['chicane', 48, { p: 0.038 }],
      ['toboggan', 24, { p: 0.14, d: 's' }], ['vagues', 34, { p: 0.03, d: 'g' }], ['anse', 14, { c: -1 }], ['marches', 48, { n: 4, dy: 0.85 }], ['chute', 26, { dy: 12, m: 'dernierechute', rideau: 1, nom: 'La Chute des Brumes' }], ['calme', 24, {}], ['rapide', 40, { p: 0.036 }], ['vagues', 40, { p: 0.026, d: 'f' }], ['calme', 44, {}]] },
  { id: 'breve', nom: 'La Brève', c: 'bleue', de: 'rennes', a: 'mer', w: 4.8, q: 17, teinte: [0.15, 0.55, 0.3], mu: 0.95, meandre: [7, 76], neuf: 1, d: 'Courte et rapide, elle dévale la lande et saute dans la baie.',
    pts: [[934, 1498], [926, 1548], [884, 1600], [904, 1668], [856, 1730], [874, 1800], [826, 1862], [818, 1920], [806, 1972], [804, 1990]],
    S: [['calme', 28, { d: 'p' }], ['rapide', 40, { p: 0.032 }], ['seuil', 14, { dy: 0.7, v: -0.3 }], ['vagues', 34, { p: 0.03 }], ['plage', 20, { c: -1, m: 'rennes' }], ['chicane', 46, { p: 0.032, d: 's' }], ['toboggan', 22, { p: 0.13 }], ['calme', 18, {}], ['rapide', 44, { p: 0.035, d: 'f' }], ['anse', 14, { c: 1 }], ['gradins', 34, { n: 3, dy: 2.1, m: 'gradins', nom: 'Les Gradins' }], ['vagues', 44, { p: 0.03 }], ['seuil', 14, { dy: 0.8, v: 0.3, m: 'saut' }], ['rapide', 40, { p: 0.028, d: 'p' }], ['calme', 44, {}]] },
];

// village et route de la navette ; les ponts sont posés là où la route passe une rivière
export const VILLAGE = [512, 962, 26];
export const ROUTES = [
  { id: 'ouest', w: 2.1, pts: [[520, 976], [478, 938], [432, 880], [396, 806], [352, 742], [300, 690], [252, 612], [214, 520], [186, 430], [196, 340], [172, 268], [190, 206], [214, 164]] },
  { id: 'plan', w: 2.1, pts: [[352, 742], [404, 690], [430, 610], [440, 536], [462, 484], [482, 458]] },
  { id: 'est', w: 2.1, pts: [[520, 976], [560, 972], [588, 968], [632, 958], [690, 926], [752, 948], [820, 936], [876, 868], [904, 780], [952, 700], [1010, 610], [1024, 500], [1012, 410], [988, 352]] },
  // la route de la côte ; tard : tracée après la forêt du nord, qui garde ainsi ses arbres
  { id: 'lien', w: 2.1, tard: 1, pts: [[752, 948], [762, 1000], [772, 1060], [786, 1120], [796, 1172]] },
  { id: 'mer', w: 2.1, bas: -10.9, pts: [[796, 1172], [806, 1260], [786, 1350], [786, 1440], [812, 1520], [786, 1600], [772, 1680], [798, 1756], [766, 1830], [757, 1870], [764, 1904], [775, 1940], [768, 1962], [748, 1971], [728, 1973], [711, 1980]] },
  { id: 'brumes', w: 2.1, pts: [[782, 1104], [758, 1115], [728, 1117], [664, 1138], [622, 1118], [584, 1126], [504, 1138], [424, 1148], [376, 1172], [332, 1226], [296, 1252], [270, 1262]] },
  { id: 'rennes', w: 2.1, pts: [[806, 1506], [828, 1490], [844, 1460], [860, 1440], [884, 1430], [908, 1446]] },
];
// arrêts de la navette. r : étoiles qu'il faut pour que la navette y aille (les défis qui partent de ce lac s'ouvrent avec) ; x, z du quai, cap du bateau posé sur la plage ; bx, bz : le bateau à l'eau
export const HALTES = [
  { id: 'sauge', nom: 'Port-Sauge', r: 0, x: 540, z: 990, lac: 'sauge' }, { id: 'blanc', nom: 'Lac Blanc', r: 0, x: 217, z: 150, lac: 'blanc' }, { id: 'plan', nom: 'Grand Lac du Plan', r: 7, x: 486, z: 452, lac: 'plan' }, { id: 'melezes', nom: 'Lac des Mélèzes', r: 3, x: 978, z: 346, lac: 'melezes' },
  { id: 'havre', nom: 'Havre-Rouge', r: 10, x: 712, z: 1986, lac: 'mer', vers: [752, 2016], neuf: 1 }, { id: 'brumes', nom: 'Lac des Brumes', r: 20, x: 268, z: 1268, lac: 'brumes', neuf: 1 }, { id: 'rennes', nom: 'Lac aux Rennes', r: 14, x: 906, z: 1456, lac: 'rennes', neuf: 1 },
];

// Lieux à trouver à pied. m : repère de rivière d'où part le sentier (débarquement), ou lac + angle ; r : distance visée ; vise : 'plat', 'haut' ou 'paroi'
export const LIEUX = [
  { id: 'voile', nom: 'Le Voile', m: 'voile', cote: -1, r: [28, 60], vise: 'paroi', t: 'cascade', d: 'Une cascade mince comme un rideau. On peut passer derrière en se mouillant un peu.' },
  { id: 'glace', nom: 'La Grotte bleue', m: 'nevé', cote: 1, r: [24, 55], vise: 'plat', t: 'glace', d: 'Le torrent a creusé une voûte sous le vieux névé. La lumière y est bleue, même à midi.' },
  { id: 'moraine', nom: 'La cabane de la Moraine', m: 'moraine', cote: -1, r: [34, 70], vise: 'haut', t: 'refuge', d: 'Quatre murs de pierre, un poêle, un carnet de passage. La porte n’est jamais fermée.' },
  { id: 'bergerie', nom: 'La bergerie', m: 'alpage', cote: 1, r: [36, 70], vise: 'plat', t: 'bergerie', d: 'Le fromage est affiné sous le plancher. Les vaches, elles, préfèrent le bord de la rivière.' },
  { id: 'moulin', nom: 'Le vieux moulin', m: 'moulin', cote: 1, r: [10, 24], vise: 'plat', t: 'moulin', d: 'Sa roue tourne encore, pour personne. Le meunier a laissé ses initiales sur la poutre.' },
  { id: 'belvedere', nom: 'Le belvédère du Passeur', m: 'passeur', cote: -1, r: [30, 75], vise: 'haut', t: 'belvedere', d: 'Tout en bas, la gorge. D’ici on voit les rapides avant de les entendre.' },
  { id: 'castors', nom: 'La hutte des castors', m: 'castors', cote: 1, r: [16, 40], vise: 'plat', t: 'castors', d: 'Des branches rongées en biseau, un toit de boue. Personne en journée, mais tout est entretenu.' },
  { id: 'chene', nom: 'Le chêne du confluent', m: 'confluence', cote: -1, r: [22, 50], vise: 'plat', t: 'chene', d: 'Il a vu passer les flotteurs de bois. Quelqu’un y a accroché une balançoire.' },
  { id: 'perchee', nom: 'La cabane perchée', m: 'dalles', cote: 1, r: [24, 55], vise: 'plat', t: 'perchee', d: 'Une cabane sur pilotis, avec vue sur les toboggans de roche.' },
  { id: 'chapelle', nom: 'La chapelle du Plan', lac: 'plan', a: -1.35, r: [26, 60], vise: 'haut', t: 'chapelle', d: 'Une seule cloche, et l’écho du lac qui la fait sonner deux fois.' },
  { id: 'cairn', nom: 'Le grand cairn', lac: 'blanc', a: -2.4, r: [30, 60], vise: 'haut', t: 'cairn', d: 'Chacun ajoute une pierre. Il est plus haut que toi, maintenant.' },
  { id: 'ponton', nom: 'Le ponton des Mélèzes', lac: 'melezes', a: -0.6, r: [2, 14], vise: 'plat', t: 'ponton', d: 'Deux planches, un banc, et les mélèzes à l’envers dans l’eau.' },
  { id: 'eglise', nom: 'L’église en bois debout', m: 'estuaire', cote: 1, r: [16, 46], vise: 'plat', t: 'eglise', d: 'Des toits en écailles, des têtes de dragon, et l’odeur du goudron de pin. Elle a l’âge des drakkars.' },
  { id: 'sauna', nom: 'Le sauna de la Lente', m: 'sauna', cote: -1, r: [8, 26], vise: 'plat', t: 'sauna', d: 'Il chauffe au bouleau. Le bain froid est juste devant.' },
  { id: 'grenier', nom: 'Le grenier sur pilotis', m: 'stabbur', cote: -1, r: [18, 74], vise: 'plat', t: 'grenier', d: 'Perché sur des pieds de pierre pour que les souris restent dehors. Elles ont essayé.' },
  { id: 'tente', nom: 'La tente des éleveurs', m: 'rennes', cote: -1, r: [26, 62], vise: 'plat', t: 'tente', d: 'Le feu fume encore. Les rennes, eux, n’ont pas besoin qu’on les garde.' },
  { id: 'phare', nom: 'Le phare de la Dernière Roche', pos: [768, 2186], dep: [758, 2160], cap: Math.PI, t: 'phare', d: 'Le gardien a tout laissé en ordre : la longue-vue, la bouilloire, et une chaise tournée vers le large.' },
  { id: 'cabane', nom: 'La cabane de l’îlot', pos: [578, 1912], cap: 2.4, t: 'cabane', d: 'Une seule pièce, une seule fenêtre, et le fjord tout autour.' },
  { id: 'creuse', nom: 'La Roche creuse', pos: [409, 2177], dep: [452, 2190], mer: 9, t: 'arche', d: 'La houle a percé l’île de part en part. On entend respirer la mer dans le noir.' },
  { id: 'voute', nom: 'La Voûte verte', pos: [486, 1958], dep: [518, 1967], mer: 9, t: 'voute', d: 'Au pied de la falaise, l’eau s’allume par en dessous. Il faut entrer pour le voir.' },
  { id: 'macareux', nom: 'Le rocher aux macareux', pos: [948, 2186], dep: [926, 2166], mer: 46, t: 'oiseaux', d: 'Ils reviennent chaque été, au même terrier, avec du poisson plein le bec.' },
  { id: 'phoques', nom: 'La dalle aux phoques', pos: [596, 2146], dep: [596, 2130], mer: 26, t: 'phoques', d: 'Ils font la sieste à marée haute comme à marée basse. Passe doucement, ils ouvriront un œil.' },
];
// Défis. a, b : départ et arrivée, en part de la rivière ; t : chrono, portes (chaque porte manquée coûte 5 s), arrets (tenir 2 s dans chaque arrêt), propre (sans dessaler) ; n : portes ou arrêts ; med : temps or, argent, bronze (secondes)
export const DEFIS = [
  { id: 'laiteuse', nom: 'La Laiteuse', r: 'laiteuse', a: 0.05, b: 0.95, t: 'chrono', d: 'Du Lac Blanc au Grand Lac, le plus vite possible.' },
  { id: 'bassins', nom: 'De bassin en bassin', r: 'laiteuse', a: 0.05, b: 0.52, t: 'arrets', n: 4, d: 'Arrête-toi deux secondes dans chaque contre-courant.' },
  { id: 'grandsaut', nom: 'Le Grand Saut', r: 'vagabonde', a: 0.03, b: 0.33, t: 'propre', d: 'Passe la grande chute et reste à l’endroit jusqu’à l’alpage.' },
  { id: 'gravier', nom: 'Les bras de gravier', r: 'vagabonde', a: 0.34, b: 0.58, t: 'portes', n: 9, d: 'Choisis le bon bras et passe les portes.' },
  { id: 'meunier', nom: 'La ligne du meunier', r: 'vagabonde', a: 0.55, b: 0.96, t: 'chrono', d: 'Du bois au lac, en passant par les marmites et la digue.' },
  { id: 'gorge', nom: 'La Cluse', r: 'cluse', a: 0.05, b: 0.96, t: 'chrono', d: 'Toute la gorge, d’un lac à l’autre.' },
  { id: 'slalom', nom: 'Slalom sous l’arche', r: 'cluse', a: 0.3, b: 0.76, t: 'portes', n: 10, d: 'Dix portes entre les murs. L’eau pousse fort.' },
  { id: 'cluseprop', nom: 'Sans un plouf', r: 'cluse', a: 0.08, b: 0.94, t: 'propre', d: 'La gorge entière sans dessaler.' },
  { id: 'foret', nom: 'Sous les arbres', r: 'sombre', a: 0.04, b: 0.52, t: 'portes', n: 10, d: 'Contourne les troncs couchés et les îles.' },
  { id: 'confluent', nom: 'Le grand volume', r: 'sombre', a: 0.55, b: 0.96, t: 'chrono', d: 'Après le confluent, la rivière double. Lance-toi.' },
  { id: 'toboggans', nom: 'Les trois toboggans', r: 'dalles', a: 0.08, b: 0.95, t: 'chrono', d: 'Trois glissades sur la roche lisse, d’une traite.' },
  { id: 'vasques', nom: 'De vasque en vasque', r: 'dalles', a: 0.08, b: 0.88, t: 'arrets', n: 3, plus: [[368, 1]], d: 'Glisse, puis arrête-toi à l’abri.' },
  { id: 'lente', nom: 'De lac en fjord', r: 'lente', a: 0.05, b: 0.95, t: 'chrono', d: 'Toute la Lente, de Port-Sauge à la mer. Cherche la veine d’eau la plus rapide.' },
  { id: 'bancs', nom: 'Entre les bancs', r: 'lente', a: 0.4, b: 0.64, t: 'portes', n: 9, d: 'Les bancs de sable cachent le bon bras. Les portes te le montrent.' },
  { id: 'fendue', nom: 'La Fendue', r: 'fendue', a: 0.05, b: 0.95, t: 'chrono', d: 'Du Lac des Brumes au fjord, sans reprendre ton souffle.' },
  { id: 'marches', nom: 'Les dernières marches', r: 'fendue', a: 0.5, b: 0.95, t: 'propre', d: 'Le toboggan, les marches et la Chute des Brumes, la tête hors de l’eau.' },
  { id: 'breve', nom: 'Droit à la mer', r: 'breve', a: 0.05, b: 0.95, t: 'chrono', d: 'Courte et nerveuse : tout se joue sur la première moitié.' },
  { id: 'lande', nom: 'Slalom de la lande', r: 'breve', a: 0.36, b: 0.92, t: 'portes', n: 8, d: 'Huit portes entre la lande et la baie.' },
];
// secondes pour l'or, l'argent, le bronze
const MED = { laiteuse: [110, 135, 180], bassins: [90, 115, 155], grandsaut: [95, 120, 160], gravier: [92, 115, 150], meunier: [120, 150, 200], gorge: [135, 165, 220], slalom: [65, 82, 110], cluseprop: [130, 160, 220], foret: [110, 135, 180], confluent: [83, 103, 137], toboggans: [88, 110, 145], vasques: [102, 128, 170], lente: [230, 280, 360], bancs: [72, 89, 120], fendue: [150, 186, 245], marches: [72, 92, 125], breve: [118, 146, 192], lande: [70, 87, 116] };
for (const d of DEFIS) d.med = MED[d.id];
export const COUL = { verte: '#4f9a58', bleue: '#2f7fb8', rouge: '#d0453a', noire: '#2b3036' };
