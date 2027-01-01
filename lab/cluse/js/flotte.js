// Les cinq bateaux : conduite et forme. Sans affichage (utilisable dans Node). Le kayak de rivière est la référence validée : tout y vaut 1, ne pas y toucher
// conduite, en multiples du kayak de rivière. force : poussée d'un coup ; vire : rotation d'un coup et de la pagaie plantée ; av : frein de l'eau vers l'avant ; lat : prise de l'eau de côté ; axe : tendance à garder son cap ; gite : penche sous le courant ; seuil : jusqu'où il penche avant de dessaler ; rebond : renvoi contre la roche ; roule : vitesse pour se redresser ; long : longueur ; tir : eau qu'il lui faut (m)
// j : jauges du menu, de 0 à 1 (vitesse, pivot, stabilité), tirées des essais de tools/flotte.mjs
const base = { force: 1, vire: 1, av: 1, lat: 1, axe: 1, gite: 1, seuil: 1, rebond: 1, roule: 1, long: 1, tir: 0.2 };
export const BATEAUX = {
  riviere: { ...base, n: 'Kayak de rivière', mon: 'Ton kayak', le: 'le kayak', d: 'L’équilibré : il passe partout, sans surprise.', j: [0.55, 0.55, 0.55],
    forme: { L: 1.36, l: 0.345, av: 2.35, ar: 2.6, livet: 0.2, fond: 0.33 }, teintes: {} },
  joueur: { ...base, n: 'Kayak court', mon: 'Ton kayak court', le: 'le kayak court', d: 'Il pivote en un coup et se glisse derrière chaque rocher, mais il traîne sur les lacs.', j: [0.3, 0.95, 0.4],
    force: 0.96, vire: 1.32, av: 1.3, axe: 0.86, gite: 1.08, rebond: 1.1, roule: 1.35, long: 0.76, tir: 0.18, forme: { L: 1.05, l: 0.365, av: 3.6, ar: 3.4, livet: 0.17, fond: 0.36 }, teintes: { pont: '#c2346b', fonce: '#8f2450', bande: '#ffd45e', petrole: '#3a2b52' } },
  long: { ...base, n: 'Kayak long', mon: 'Ton kayak long', le: 'le kayak long', d: 'Le plus rapide : il file droit et garde son élan. À anticiper dans les virages.', j: [0.92, 0.25, 0.6],
    force: 1.08, vire: 0.8, av: 0.72, axe: 1.16, gite: 0.94, roule: 0.85, long: 1.28, tir: 0.2, forme: { L: 1.82, l: 0.318, av: 1.85, ar: 2.0, livet: 0.21, fond: 0.34 }, teintes: { pont: '#2b5f9e', fonce: '#1d4577', bande: '#f3ead6', petrole: '#d8402f' } },
  packraft: { ...base, n: 'Packraft', mon: 'Ton packraft', le: 'le packraft', d: 'Gonflable et très stable, il rebondit sur les rochers. À pied, il se plie et se porte sur le dos.', j: [0.28, 0.68, 0.95],
    force: 0.94, vire: 1.06, av: 1.32, lat: 0.88, axe: 1.05, gite: 0.62, seuil: 1.08, rebond: 1.45, roule: 0.95, long: 0.88, tir: 0.12, porte: true, forme: { L: 1.18, l: 0.47, r: 0.145 }, teintes: { pont: '#f0b93a', fonce: '#d8931f', bande: '#f7ecd2', petrole: '#2d3a42' } },
  // sup : on est sur la planche, pas dedans. debout et genoux : [penche sous le courant, jusqu'où avant la chute, force d'un coup, vitesse du choc de face qui fait tomber (m/s)]
  paddle: { ...base, n: 'Paddle', mon: 'Ton paddle', le: 'le paddle', d: 'Une planche et une pagaie simple, debout ou à genoux. Dans les gros rapides on tombe, mais le leash la retient. À pied, elle se dégonfle et se porte sur le dos.', j: [0.45, 0.6, 0.2],
    force: 0.96, vire: 0.98, av: 1.12, lat: 0.8, axe: 1, rebond: 1.25, long: 1.12, tir: 0.14, porte: true, sup: true, debout: [1.15, 0.88, 1, 2.5], genoux: [1.03, 0.98, 0.84, 3.2], forme: { L: 1.6, l: 0.4, av: 2.5, ar: 3.6, plat: 0.066 }, teintes: { pont: '#f4ecd8', fonce: '#2a7f86', bande: '#ee5f28', petrole: '#1f5f68' } },
};
export const bateau = k => BATEAUX[k] || BATEAUX.riviere;
// demi-largeur d'un bateau à la position f, de -1 (arrière) à 1 (avant)
export const demiLargeur = ({ l, av, ar, r }, f) => { const a = Math.abs(f); return r ? l * Math.pow(Math.max(0, 1 - Math.pow(a, f > 0 ? 2.7 : 3.4)), 0.48) : l * Math.pow(Math.max(0, 1 - Math.pow(a, f > 0 ? av : ar)), 0.66) + 0.012; };
