// Les lieux secrets du vallon et les beaux endroits où dormir. Rien que des données : les règles sont dans secrets.js et bivouac.js, les modèles dans modeles.js.
// r : distance de découverte ; nu : rayon sans arbre ni rocher ; dur : obstacles [dx, dz, rayon] ; s : [nom du secret, indice une fois sur place, réussite]
export const BOITE = { x: 373, z: 481 };   // 100 m au nord-ouest de la borne
export const LIEUX = [
  { id: 'cercle', nom: 'Le cercle des vents', x: 732, z: 326, a: 0, r: 13, nu: 12, indice: 'Des pierres debout, dans l’alpage au-dessus du refuge.', s: ['La ronde des vents', 'Touche la pierre du nord, puis l’est, le sud et l’ouest.', 'Les quatre pierres se sont allumées'] },
  { id: 'borne', nom: 'La borne du géomètre', x: 444, z: 552, a: 0.75, r: 7, nu: 4, dur: [[0, 0, 0.28]], indice: 'Une borne taillée, à l’ouest du chemin du lac.', s: ['Le coffre du géomètre', 'La borne dit : nord-ouest, 100 m. Suis la boussole.', 'Sa vieille boussole était encore dedans'] },
  { id: 'meule', nom: 'La meule des charbonniers', x: 380, z: 822, a: 0.6, r: 14, nu: 9, dur: [[0, 0, 2.3]], indice: 'Un filet de fumée au milieu des bois, au sud-ouest.', s: ['Les braises', 'Reviens de nuit, tout près.', 'Le charbon rougeoie encore sous la terre'] },
  { id: 'marmottes', nom: 'Le village des marmottes', x: 774, z: 604, a: 0, r: 34, nu: 8, indice: 'Ça siffle dans la combe qui porte leur nom.', s: ['Assis chez elles', 'De jour, approche en marchant et reste sans bouger.', 'Elles t’ont laissé venir'] },
  { id: 'facteur', nom: 'Le vélo du facteur', x: 978, z: 452, a: 2.2, r: 9, nu: 4, dur: [[0, 0, 0.5]], indice: 'Un éclat jaune, tout en haut du balcon du levant.', s: ['La lettre en retard', 'Prends la lettre et porte-la au refuge du Miroir.', 'La lettre est arrivée, avec quelques années de retard'] },
  { id: 'orri', nom: 'L’orri du berger', x: 356, z: 286, a: 0.9, r: 10, nu: 7, dur: [[0, 0, 2.05]], indice: 'Une cabane de pierres sèches, au-dessus du lac, côté couchant.', s: ['Une nuit à l’orri', 'Passe la nuit à sa porte.', 'La pierre a gardé la chaleur du feu'] },
];
// où dormir : partout où c'est plat, mais ces quatre-là entrent dans le carnet
export const COINS = [
  { id: 'lac', nom: 'La rive du Miroir', x: 452, z: 372, r: 62, texte: 'Le lac fume un peu au lever du jour.', indice: 'Au bord de l’eau.' },
  { id: 'dent', nom: 'Sous la Dent du Berger', x: 480, z: 81, r: 46, texte: 'Le soleil touche la Dent avant tout le reste.', indice: 'Le plus haut possible.' },
  { id: 'levant', nom: 'Le balcon du levant', x: 992, z: 532, r: 46, texte: 'Aux premières loges pour le lever du soleil.', indice: 'Là où le jour arrive en premier.' },
  { id: 'clairiere', nom: 'La clairière des charbonniers', x: 380, z: 822, r: 24, texte: 'La meule fume dans le noir, les hiboux répondent.', indice: 'Au milieu des bois, près de la fumée.' },
];
// huit pierres en cercle : la première au nord (z négatif), puis dans le sens du soleil ; une sur deux est un point cardinal
export const PIERRES = Array.from({ length: 8 }, (_, i) => { const l = LIEUX[0], a = i * Math.PI / 4; return { x: l.x + Math.sin(a) * 6.4, z: l.z - Math.cos(a) * 6.4, a, k: i % 2 ? -1 : i / 2 }; });
