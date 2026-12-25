// Ce qu'il y a à découvrir : curiosités à repérer du ciel, secrets, marmottes sculptées, pages du carnet de l'aéronaute. Données seules, sans dépendance graphique.
// r : rayon dégagé (arbres, buissons, rochers), v : distance d'où on la remarque, hy : hauteur visée, i : indice tant qu'elle n'est pas trouvée, d : texte une fois trouvée
export const CURIO = [
  { id: 'arche', nom: 'L’Arche des Vents', x: 1972, z: 628, r: 20, v: 260, hy: 16, i: 'Une crête percée, sous le Vieil Observatoire.', d: 'Un pont de roche que le vent a creusé. On dit qu’il y a la place de passer.' },
  { id: 'cercle', nom: 'Le Cercle des Anciens', x: 460, z: 820, r: 19, v: 190, hy: 3, i: 'Des pierres debout, sur le replat au-dessus des falaises de l’ouest.', d: 'Onze pierres levées. Personne ne sait qui les a montées si haut.' },
  { id: 'tour', nom: 'La Tour du Guet', x: 1108, z: 880, r: 11, v: 210, hy: 8, i: 'Une ruine sur l’éperon qui domine les Crêtets.', d: 'Elle prévenait la vallée des orages. Sa cloche est toujours là.' },
  { id: 'labyrinthe', nom: 'Le Labyrinthe de buis', x: 424, z: 1864, r: 40, v: 270, hy: 2, i: 'Un drôle de jardin, au sud du lac.', d: 'Planté par un jardinier du village qui aimait perdre ses invités.' },
  { id: 'oiseau', nom: 'Le Grand Oiseau blanc', x: 1460, z: 690, r: 64, v: 700, hy: 2, i: 'Un dessin trop grand pour être vu du sol, dans une clairière sous le Pic d’Aure.', d: 'Tracé à la craie face à la vallée. On ne le voit entier que du ciel.' },
  { id: 'avion', nom: 'L’avion disparu', x: 604, z: 2212, r: 12, v: 170, hy: 2, i: 'Deux ailes de toile dans la forêt du sud-ouest.', d: 'Un biplan postal, parti un soir de brume et jamais arrivé.' },
  { id: 'cascade', nom: 'Le Saut du Miroir', x: 1640, z: 897, r: 0, v: 230, hy: -8, i: 'Là où l’eau du petit lac tombe dans le vide.', d: 'Près de quarante mètres de chute d’un seul élan.' },
  { id: 'accroc', nom: 'La voile oubliée', x: 1540, z: 532, r: 0, v: 130, hy: 8, i: 'Quelqu’un s’est posé trop haut, entre le Pic et le Miroir.', d: 'Son pilote est redescendu à pied. La voile, elle, est restée.' },
  { id: 'nid', nom: 'Le nid du vieil arbre', x: 2140, z: 1768, r: 9, v: 130, hy: 8, i: 'Un arbre mort foudroyé, sur les pentes du Roc de Vesse.', d: 'Un aigle y revient chaque printemps. Garde tes distances.' },
  { id: 'sages', nom: 'Les Trois Sages', x: 856, z: 2416, r: 11, v: 230, hy: 4, i: 'Trois silhouettes sur la crête, tout au sud-ouest.', d: 'Trois géants de pierres empilées. Ils regardent vers le nord.' },
];
export const SECRETS = [
  { id: 'arche', nom: 'Sous l’arche', i: 'Le vent n’a pas creusé cette porte pour rien.', d: 'Tu es passé en vol sous l’Arche des Vents.' },
  { id: 'cloche', nom: 'La cloche du guet', i: 'Frôle la vieille tour : le souffle d’une aile suffit.', d: 'La cloche a sonné, pour la première fois depuis longtemps.' },
  { id: 'buis', nom: 'Le cœur du labyrinthe', i: 'Se poser à côté, puis marcher jusqu’au milieu.', d: 'Au centre, un cadran solaire et un banc pour souffler.' },
  { id: 'pierres', nom: 'La nuit des pierres', i: 'Les Anciens ne parlent que la nuit, à qui se tient au milieu d’eux.', d: 'Les signes gravés se sont allumés autour de toi.' },
  { id: 'coupole', nom: 'La coupole ouverte', i: 'Le Vieil Observatoire est fermé depuis longtemps. Le jour, en tout cas.', d: 'La nuit, quelqu’un ouvre encore la coupole.' },
  { id: 'bete', nom: 'La Bête du lac', i: 'Les pêcheurs ne sortent pas sur le lac d’Aure par temps de brume.', d: 'Trois bosses, un long cou, puis plus rien. Personne ne te croira.' },
];
// base et distance : la place exacte est cherchée au chargement, là où le sol est praticable
export const CACHETTES = [[1330, 1500, 27, 2.2], [905, 1520, 47, 3.6], [1830, 1440, 50, 0.7], [1480, 1740, 44, 5.2], [1420, 960, 32, 1.4], [1585, 800, 17, 4.1], [860, 620, 16, 3.3], [2050, 338, 17, 1.9], [1010, 2110, 15, 5.6], [1880, 1180, 15, 2.6], [2290, 1290, 17, 3.9], [640, 860, 13, 0.4]];
// pages du carnet : t, ce qui est écrit ; i, où chercher la suivante
export const PAGES = [
  { x: 1585, z: 800, l: 9, a: 0.9, t: '« 12 juin. J’ai dormi au refuge. Demain je vole vers le sud, avec le courrier et mon secret. »' },
  { x: 604, z: 2212, l: 6.5, a: 2.4, t: '« Mes deux ailes sont restées dans les arbres. Je suis sain et sauf. Je monte vers la crête, trois vieux messieurs m’y attendent. »' },
  { x: 856, z: 2416, l: 5, a: 3.3, t: '« Ils n’ont rien dit, mais de là-haut j’ai vu l’endroit parfait : un pré minuscule que l’eau garde de tous côtés. »' },
  { x: 470, z: 1610, l: 6, a: 4.6, t: '« Trop facile à trouver en barque. J’ai repris mon secret et remonté la vallée jusqu’au dernier moulin. »' },
  { x: 2290, z: 1290, l: 9, a: 5.4, t: '« C’est décidé. Je le confie à l’aigle, au pied du vieil arbre que la foudre a choisi. Qui sait voler le trouvera. »' },
];
export const INDICES = ['On raconte qu’un aéronaute a laissé son carnet au refuge du Miroir.', 'Son avion est tombé avec le courrier, dans la forêt du sud-ouest.', 'Trois vieux messieurs l’attendaient sur une crête.', 'Un pré minuscule, entouré d’eau.', 'Le dernier moulin, au bout de la vallée.', 'Un vieil arbre foudroyé, gardé par un aigle. Creuse à son pied.'];
export const COFFRE = { x: 2140, z: 1768, l: 4.5, a: 0.6 };
export const ANNEAUX = [[34, [0.3]], [28, [3.6]], [22, [1.5]], [16, [4.9]], [10, [2.9]]], CLOISONS = [[28, 34, 0.9], [28, 34, 3.1], [22, 28, 3.0], [22, 28, 0.6], [16, 22, 2.2], [16, 22, 5.5], [10, 16, 4.2], [10, 16, 2.4]];   // haies du labyrinthe : rayon et ouvertures ; cloisons : de, à, angle
