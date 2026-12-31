// Les Hautes Brises : crêtes, lacs, torrents, remontées, chemins, décollages, atterrissages, défis et lieux (x vers l'est, z vers le sud, en mètres)
export const LIEU = { nom: 'Les Hautes Brises', village: 'Saint-Aure' };
export const CRETES = [   // [x, z, hauteur, largeur de versant]
  // grande chaîne du nord, face au sud
  [[-160, 760, 420, 330], [150, 600, 560, 340], [420, 470, 640, 330], [700, 430, 575, 320], [960, 330, 720, 340], [1240, 250, 850, 380], [1500, 330, 700, 340], [1760, 420, 610, 320], [2040, 330, 740, 340], [2320, 440, 600, 320], [2720, 560, 480, 330]],
  // éperons vers la vallée
  [[420, 470, 630, 260], [470, 720, 520, 230], [450, 930, 400, 220], [400, 1130, 210, 200]],
  [[1240, 250, 830, 300], [1200, 520, 640, 250], [1130, 760, 470, 235], [1110, 960, 300, 210]],
  [[2040, 330, 720, 280], [2010, 600, 560, 240], [1930, 840, 420, 230], [1900, 1060, 230, 210]],
  // massif du sud, face au nord et à l'ouest
  [[560, 2700, 380, 300], [900, 2480, 470, 300], [1240, 2380, 520, 300], [1560, 2300, 470, 290], [1880, 2160, 590, 310], [2160, 1980, 640, 320], [2440, 1760, 520, 310], [2760, 1640, 420, 300]],
  [[1880, 2160, 575, 240], [1800, 1980, 380, 200], [1740, 1850, 210, 170]],
];
// falaises : [x, z, rayon, force] ; le relief y est taillé en paliers
export const FALAISES = [[470, 830, 250, 1], [300, 640, 200, 0.7], [1240, 420, 260, 0.75], [2020, 520, 230, 0.9], [2160, 1900, 260, 1], [1130, 800, 150, 0.6], [900, 2400, 220, 0.7]];
export const VILLAGE = [1330, 1500, 78];
export const LACS = [
  { id: 'aure', nom: 'Lac d’Aure', x: 560, z: 1640, r: 215, ax: 1.35, az: 0.9, niv: 7, fond: 9 },
  { id: 'miroir', nom: 'Lac Miroir', x: 1660, z: 830, r: 56, ax: 1.2, az: 0.9 },
];
export const TORRENTS = [
  { nom: 'L’Aurette', l: 7, pts: [[2559, 1330], [2380, 1390], [2200, 1420], [2010, 1470], [1840, 1540], [1660, 1590], [1500, 1625], [1330, 1640], [1160, 1625], [1010, 1650], [850, 1640]] },
  { nom: 'Torrent du Miroir', l: 4, droit: 46, pts: [[1650, 880], [1630, 980], [1660, 1090], [1640, 1210], [1660, 1330], [1640, 1450], [1650, 1570]] },
  { nom: 'Ruisseau des Choucas', l: 3.4, pts: [[770, 700], [790, 840], [770, 980], [800, 1120], [760, 1260], [740, 1400], [720, 1450]] },
];
// r : étoiles nécessaires, type : siège ou cabine
export const REMONTEES = [
  { id: 'cretets', nom: 'Télésiège des Crêtets', type: 'siege', bas: [1230, 1390], haut: [1122, 925], r: 0 },
  { id: 'dent', nom: 'Télécabine de la Dent', type: 'cabine', bas: [880, 1420], haut: [452, 712], r: 5 },
  { id: 'miroir', nom: 'Télésiège du Miroir', type: 'siege', bas: [1760, 1400], haut: [1905, 870], r: 12 },
  { id: 'corneilles', nom: 'Télécabine des Corneilles', type: 'cabine', bas: [1620, 1690], haut: [2110, 2010], r: 20 },
  { id: 'aure', nom: 'Télécabine du Pic d’Aure', type: 'cabine', bas: [1380, 1330], haut: [1326, 352], r: 30 },
];
// décollages : a = cap (0 : sud, +π/2 : est), l : longueur de la pente préparée
export const DECOS = [
  { id: 'cretets', nom: 'Les Crêtets', x: 1098, z: 966, a: 0.1, lift: 'cretets', d: 'Pente école, plein sud' },
  { id: 'dent', nom: 'La Dent', x: 512, z: 748, a: 0.55, lift: 'dent', d: 'Face au lac, au-dessus des falaises' },
  { id: 'miroir', nom: 'Le Miroir', x: 1932, z: 902, a: -0.25, lift: 'miroir', d: 'Croupe herbeuse, thermiques dès midi' },
  { id: 'corneilles', nom: 'Les Corneilles', x: 2070, z: 2026, a: -1.85, lift: 'corneilles', d: 'Face au nord-ouest, pour le soir' },
  { id: 'aure', nom: 'Pic d’Aure', x: 1262, z: 384, a: 0.0, lift: 'aure', d: 'Le toit du massif' },
];
// points de saut, en wingsuit ou en base jump : a = cap du vide ; base : la paroi suffit pour une chute sans ailes
export const SAUTS = [
  { id: 'cretets', nom: 'Balcon des Crêtets', x: 1054, z: 854, a: 5.89, lift: 'cretets', base: 0, d: 'Le saut pour débuter, juste au-dessus du décollage' },
  { id: 'dent', nom: 'Le Plongeoir', x: 504, z: 704, a: 0.3, lift: 'dent', base: 1, d: 'La grande paroi de la Dent, le lac en face' },
  { id: 'miroir', nom: 'Le Bec du Miroir', x: 1948, z: 930, a: 0.39, lift: 'miroir', base: 1, d: 'Au bout de la croupe, la vallée entière sous les pieds' },
  { id: 'corneilles', nom: 'Le Nid des Corneilles', x: 1982, z: 1978, a: 4.32, lift: 'corneilles', base: 1, d: 'Le plus grand vide du massif' },
  { id: 'aure', nom: 'La Marche du Géant', x: 1202, z: 472, a: 0.79, lift: 'aure', base: 1, d: 'Le plus haut, pour les plus longues lignes' },
];
// highlines : sangles tendues au-dessus du vide, trouvées avec tools/highlines.mjs. A, B : pieds des chevalets ; v : pas (m/s) ; k : vitesse à laquelle on bascule ; trouble : petits déséquilibres ; vent, rafales : prise au vent ; plat : [x, z, rayon, hauteur ôtée], pointe rabotée pour y tenir debout
export const HIGHLINES = [
  { id: 'aure', nom: 'La Passerelle', A: [1214, 314], B: [1248, 348], coul: '#2fb3a8', v: 1.25, k: 1.35, trouble: 0.55, vent: 0.5, rafales: 0, d: 'La plus courte, à deux pas du décollage du Pic d’Aure. Pour apprendre' },
  { id: 'miroir', nom: 'Le Grand Écart', A: [1882, 526], B: [1950, 615], coul: '#e0457a', v: 1.6, k: 1.6, trouble: 0.7, vent: 1, rafales: 1, d: 'D’un bord à l’autre de la grande faille. Le vent y souffle par rafales' },
  { id: 'aiguille', nom: 'Le Fil de l’Aiguille', A: [2190, 1948], B: [2302.3, 1887], plat: [2304.4, 1886, 3.6, 5], coul: '#f2b21f', v: 1.7, k: 1.65, trouble: 0.72, vent: 1.1, rafales: 1.15, d: 'Du Roc de Vesse à la pointe de l’aiguille, où l’on tient tout juste. Pour en repartir : la sangle, ou le vide' },
];
// atterrissages : grands prés plats, avec leur cible
export const ATTERROS = [
  { id: 'village', nom: 'Pré du village', x: 1130, z: 1480, r: 62 },
  { id: 'plage', nom: 'Plage du lac', x: 905, z: 1520, r: 44 },
  { id: 'scierie', nom: 'Pré de la Scierie', x: 1830, z: 1440, r: 52 },
  { id: 'granges', nom: 'Les Granges', x: 1480, z: 1740, r: 46 },
  { id: 'alpage', nom: 'Replat de l’Alpage', x: 1420, z: 960, r: 34 },
];
// lieux où se poser : r = rayon de validation, plat = rayon aplani
export const LIEUX = [
  { id: 'place', nom: 'Place de Saint-Aure', x: 1330, z: 1508, r: 16, plat: 0, d: 'Au milieu des maisons, à côté de la fontaine.' },
  { id: 'ilot', nom: 'L’îlot du lac', x: 470, z: 1610, r: 15, plat: 0, ile: 17, d: 'Un pré minuscule entouré d’eau.' },
  { id: 'pic', nom: 'Sommet du Pic d’Aure', x: 1240, z: 262, r: 15, plat: 9, d: 'Le point le plus haut : il faut y monter en thermique.' },
  { id: 'refuge', nom: 'Refuge du Miroir', x: 1585, z: 800, r: 18, plat: 14, chalet: 1, d: 'Au bord du petit lac d’altitude.' },
  { id: 'dent', nom: 'Pointe de la Dent', x: 424, z: 486, r: 14, plat: 8, d: 'Une crête étroite au-dessus du vide.' },
  { id: 'vire', nom: 'La Vire aux chamois', x: 640, z: 860, r: 15, plat: 12, d: 'Un balcon d’herbe sous les falaises.' },
  { id: 'cabane', nom: 'Cabane du berger', x: 860, z: 620, r: 17, plat: 13, chalet: 1, d: 'Dans la combe, à l’écart de tout.' },
  { id: 'corneilles', nom: 'Crête des Corneilles', x: 1245, z: 2376, r: 15, plat: 9, d: 'De l’autre côté de la vallée.' },
  { id: 'clairiere', nom: 'La Clairière perdue', x: 1010, z: 2110, r: 16, plat: 13, d: 'Un trou de lumière dans la forêt du sud.' },
  { id: 'observatoire', nom: 'Le Vieil Observatoire', x: 2050, z: 338, r: 16, plat: 12, chalet: 1, d: 'Une coupole fermée depuis longtemps.' },
  { id: 'chapelle', nom: 'Chapelle Saint-Vent', x: 1880, z: 1180, r: 16, plat: 13, chalet: 1, d: 'Sur son mamelon, face au couchant.' },
  { id: 'roc', nom: 'Roc de Vesse', x: 2164, z: 1972, r: 14, plat: 8, d: 'Le sommet du massif du sud.' },
  { id: 'moulin', nom: 'Le Moulin d’en haut', x: 2290, z: 1290, r: 17, plat: 15, chalet: 1, d: 'Au bout de la vallée, là où l’air du soir porte.' },
  { id: 'selle', nom: 'Selle des Vautours', x: 712, z: 432, r: 16, plat: 11, d: 'Un col où les vautours viennent dormir.' },
];
// chemins de randonnée : l = largeur, via = points de passage (le tracé à flanc est cherché par tools/sentiers.mjs, à relancer si on les change)
// sans via : pts dessinés à la main, lac = [amplitude, longueur d'onde] de l'ondulation
export const PISTES = [
  { id: 'cretets', nom: 'Sentier des Crêtets', l: 3.2, via: [[1097, 952], [1225, 1405]] },
  { id: 'dent', nom: 'Sentier de la Dent', l: 3, via: [[504, 736], [640, 885], [860, 1420]] },
  { id: 'miroir', nom: 'Tour du Miroir', l: 3, via: [[1905, 884], [1610, 790], [1445, 950], [1385, 1322]] },
  { id: 'chapelle', nom: 'Chemin de la chapelle', l: 3, via: [[1936, 888], [1868, 1190], [1770, 1390]] },
  { id: 'corneilles', nom: 'Sentier des Corneilles', l: 3, via: [[2096, 1998], [1625, 1700]] },
  { id: 'rive', nom: 'Chemin de la vallée', l: 3.4, lac: [10, 180], pts: [[905, 1470], [1000, 1530], [1130, 1550], [1260, 1545], [1400, 1555], [1560, 1520], [1720, 1470], [1900, 1400], [2100, 1360], [2280, 1305]] },
  { id: 'aure', nom: 'Voie du Pic', l: 2.8, via: [[1262, 370], [1425, 945]] },
];

// aérodrome : piste en herbe entre le chemin de la vallée et l'Aurette. a : axe (vers l'est), l : longueur, d : demi-largeur. L'avion décolle vers l'ouest, au-dessus du lac, puis monte en virant à droite autour du point tour
export const AERO = { id: 'aero', nom: 'Aérodrome de Saint-Aure', x: 1100, z: 1588, a: 1.7, l: 200, d: 9, avion: [0, 17], hangar: [31, 25], tour: { x: 880, z: 1287, r: 330 }, haut: 1650, d_: 'Un petit avion y attend les parachutistes' };

// ── défis. t : cible | balises | course | voltige | proxi | altitude | distance | highline (hl : laquelle) | enchaine (highline, saut, figure, cible c) ; deco : décollage (ou largage en l'air)
// b : balises [x, z, hauteur au-dessus du sol (ou altitude si alt)], c : atterrissage visé, m : [bronze, argent, or], réglés avec tools/sim.mjs
export const DEFIS = [
  { id: 'c1', t: 'cible', nom: 'Premier vol', deco: 'cretets', c: 'village', m: [25, 12, 4] },
  { id: 'b1', t: 'balises', nom: 'Tour des Crêtets', deco: 'cretets', c: 'village', b: [[1040, 1110], [1230, 1200], [1200, 1400], [1010, 1430]], m: [85, 66, 54] },
  { id: 'a1', t: 'altitude', nom: 'Première ascendance', deco: 'cretets', tmax: 150, m: [40, 110, 200] },
  { id: 'v1', t: 'voltige', nom: 'Balancier sur le lac', largue: [600, 1600, 420], tmax: 75, m: [800, 2000, 3800] },
  { id: 'p1', t: 'proxi', nom: 'Au ras des sapins', largue: [1550, 1050, 28, 0.52], b: [[1595, 1116, 32], [1665, 1182, 28], [1717, 1261, 23], [1733, 1356, 30], [1704, 1440, 31], [1610, 1453, 23]], m: [360, 550, 800] },
  { id: 'c2', t: 'cible', nom: 'La plage en douceur', deco: 'dent', c: 'plage', m: [22, 10, 3.5] },
  { id: 'b2', t: 'balises', nom: 'Descente de la Dent', deco: 'dent', c: 'plage', b: [[600, 900], [480, 1060], [620, 1230], [880, 1180], [760, 1400], [560, 1540], [760, 1600]], m: [170, 132, 108] },
  { id: 'r1', t: 'course', nom: 'Course du lac', deco: 'dent', c: 'plage', b: [[560, 900], [400, 1100], [560, 1330], [800, 1250], [900, 1420]], riv: [0.8, 0.9, 0.98], m: [3, 2, 1] },
  { id: 'v2', t: 'voltige', nom: 'Grand spectacle du lac', largue: [620, 1640, 620], tmax: 100, m: [1500, 3200, 6000] },
  { id: 'd1', t: 'distance', nom: 'Le plus loin possible', deco: 'dent', tmax: 300, m: [1000, 1500, 1900] },
  { id: 'c3', t: 'cible', nom: 'Le pré de la Scierie', deco: 'miroir', c: 'scierie', m: [20, 9, 3] },
  { id: 'a2', t: 'altitude', nom: 'Le thermique du Miroir', deco: 'miroir', tmax: 180, m: [120, 260, 420] },
  { id: 'p2', t: 'proxi', nom: 'La croupe du Miroir', largue: [2200, 1025, 20, 5.76], b: [[2145, 1083, 45], [2073, 1146, 48], [2010, 1218, 46], [1965, 1302, 56], [1881, 1347, 53], [1804, 1403, 53], [1727, 1460, 46]], m: [380, 650, 950] },
  { id: 'r2', t: 'course', nom: 'Course du Miroir', deco: 'miroir', c: 'scierie', b: [[1800, 1040], [1640, 1000], [1500, 1150], [1660, 1300], [1880, 1330]], riv: [0.86, 0.93, 1, 1.02], m: [3, 2, 1] },
  { id: 'c4', t: 'cible', nom: 'Les Granges au couchant', deco: 'corneilles', c: 'granges', m: [16, 7, 2.5] },
  { id: 'b3', t: 'balises', nom: 'Traversée des Corneilles', deco: 'corneilles', c: 'granges', b: [[1880, 1960], [1700, 1900], [1540, 2000], [1350, 1900], [1240, 1720], [1440, 1600], [1640, 1660]], m: [140, 108, 90] },
  { id: 'v3', t: 'voltige', nom: 'Voltige des Corneilles', largue: [1700, 1700, 760], tmax: 110, m: [2500, 5000, 8500] },
  { id: 'p3', t: 'proxi', nom: 'Le flanc des Corneilles', largue: [2075, 1875, 19, 4.71], b: [[1996, 1881, 77], [1927, 1944, 62], [1848, 1998, 20], [1757, 2028, 38], [1670, 2070, 20], [1591, 2125, 23], [1515, 2181, 18], [1423, 2205, 28]], m: [450, 750, 1100] },
  { id: 'd2', t: 'distance', nom: 'Traverser le massif', deco: 'aure', tmax: 420, m: [1300, 1900, 2200] },
  { id: 'r3', t: 'course', nom: 'Finale des Hautes Brises', deco: 'aure', c: 'village', b: [[1300, 580], [1530, 660], [1620, 880], [1440, 1040], [1180, 1100], [980, 900], [900, 1150], [1120, 1320]], riv: [0.9, 0.97, 1.03, 1.06], m: [3, 2, 1] },
  { id: 'h1', t: 'highline', nom: 'Premiers pas dans le vide', hl: 'aure', m: [75, 52, 36] },
  { id: 'h2', t: 'highline', nom: 'Le Grand Écart d’une traite', hl: 'miroir', m: [180, 110, 70] },
  { id: 'h3', t: 'highline', nom: 'Jusqu’à la pointe', hl: 'aiguille', m: [210, 125, 78] },
  { id: 'e1', t: 'enchaine', nom: 'Le grand enchaînement', hl: 'aiguille', c: 'scierie', m: [25, 11, 4] },
  { id: 's1', t: 'parachute', nom: 'Le pré vu d’en haut', avion: 1, c: 'village', m: [25, 11, 5] },
  { id: 's2', t: 'colonne', nom: 'La colonne d’anneaux', avion: 1, chute: [800, 1490, 1600, 1.2], b: [[816, 1500, 1450], [831, 1489, 1320], [827, 1468, 1190], [844, 1456, 1060], [865, 1463, 930], [871, 1485, 800], [892, 1494, 670], [908, 1479, 540]], m: [32, 27, 23.5] },
  { id: 's3', t: 'chute', nom: 'Ballet avant l’ouverture', avion: 1, chute: [760, 1420, 1650, 1.2], m: [800, 2200, 4200] },
];
export const COUL = { deco: '#d8572a', atterro: '#2f7fb8', chemin: '#a8743f' };
export const TYPES = {
  cible: { n: 'Précision', r: 'Pose-toi au plus près du centre de la cible. Un atterrissage dur coûte 3 m.' },
  balises: { n: 'Parcours', r: 'Passe dans tous les anneaux le plus vite possible. Le chrono part au décollage. Anneau manqué : 5 s de pénalité.' },
  course: { n: 'Course', r: 'Départ groupé, mêmes anneaux pour tout le monde. Premier au dernier anneau pour l’or.' },
  voltige: { n: 'Voltige', r: 'Largage en montgolfière. Enchaîne les figures avant la fin du temps. Rien ne compte sous 60 m.' },
  proxi: { n: 'Rase-mottes', r: 'Plus tu voles près du relief et vite, plus tu marques. Les portes donnent un bonus. Toucher arrête tout.' },
  altitude: { n: 'Altitude', r: 'Gagne le plus de hauteur au-dessus du décollage. Cherche les nuages, les rapaces et les pentes au vent.' },
  distance: { n: 'Distance', r: 'Pose-toi le plus loin possible du décollage. Garde de la finesse, évite l’air qui descend.' },
  highline: { n: 'Highline', r: 'Traverse la sangle le plus vite possible. Chaque chute à la longe coûte 10 s, en plus du temps pour remonter.' },
  enchaine: { n: 'Enchaînement', r: 'Traverse la sangle, saute de l’autre bout, fais au moins une figure, puis pose-toi au plus près de la cible. Chaque chute à la longe coûte 2 m, un atterrissage dur 3 m.' },
  parachute: { n: 'Parachute', r: 'Choisis quand sauter, puis quand ouvrir. Pose-toi au plus près du centre de la cible. Un atterrissage dur coûte 3 m.' },
  colonne: { n: 'Anneaux en chute', r: 'Traverse la colonne d’anneaux en chute libre, le plus vite possible. Anneau manqué : 3 s de pénalité. Ouvre ensuite ta voile.' },
  chute: { n: 'Figures en chute', r: 'Enchaîne vrilles et saltos, puis ouvre à plus de 300 m du sol. Plus bas, tout est perdu.' } };
