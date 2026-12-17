// Deck « Forêt » — 52 cartes, même règles que le donjon : un recto, un verso, des actions.
// La lanterne remplace la torche (même mécanique : lumière qui baisse à chaque carte).
// Seuls les sentiers simples se répètent ; toutes les autres faces sont uniques.

const E = (t, o = {}) => ({ t, ...o });

export const NOM = 'Forêt';
export const CHEMINS = {
  sentier: 'Sentier', virage: 'Virage', fourche: 'Fourche', croisee: 'Croisée', clairiere: 'Clairière',
  ronces: 'Ronces', ruisseau: 'Ruisseau', tronc: 'Tronc couché', ravin: 'Ravin', grotte: 'Grotte',
  marais: 'Marais', cabane: 'Cabane', menhirs: 'Pierres levées', arbre: 'Vieil arbre', sousbois: 'Sous-bois',
};
export const CONTENUS = {
  vide: '', monstre: 'Bête', piege: 'Piège', tresor: 'Trouvaille', soin: 'Repos',
  pnj: 'Rencontre', enigme: 'Mystère', boss: 'Boss', reste: 'Restes',
};
// potion et torche gardent leur rôle (soin / lumière) sous un autre nom
export const OBJETS = {
  potion: { nom: 'Remède', abrev: 'rem', aide: '+4 PV', val: 3 },
  torche: { nom: 'Huile', abrev: 'hui', aide: '+6 lumière', val: 2.2 },
  corde: { nom: 'Corde', abrev: 'cor', aide: 'ravins, arbres, puits', val: 1.5 },
  hachette: { nom: 'Hachette', abrev: 'hach', aide: 'trancher (gardée)', val: 1.8 },
  miel: { nom: 'Miel', abrev: 'miel', aide: 'amadoue les bêtes', val: 1.8 },
  flute: { nom: 'Flûte', abrev: 'flû', aide: 'esprits des bois (gardée)', val: 2 },
};
export const SAC = { cols: 5, lignes: 4 };
export const FORMES = {
  potion: [[0, 0], [1, 0]],
  torche: [[0, 0], [1, 0], [1, 1]],                // fiole coudée
  corde: [[0, 0], [0, 1], [1, 0], [1, 1]],
  hachette: [[0, 0], [0, 1], [1, 0], [2, 0]],
  miel: [[0, 0]],
  flute: [[0, 0], [0, 1], [0, 2]],
};

const avancer = { label: 'Continuer', auto: E('Tu continues.', { go: true }) };
const passer = { label: 'Passer', auto: E('Tu passes ton chemin.', { go: true }) };
const detour = { label: 'Faire un détour', auto: E('Long détour : la lanterne baisse.', { torche: -2, go: true }) };

// nom avec article : « le loup »
function combat(nom, f, butin, miel = true) {
  const a = [
    { label: 'Se battre', table: [
      E(`${maj(nom)} te blesse gravement.`, { pv: -(f + 1) }), E('Échange de coups.', { pv: -f }),
      E(`Tu chasses ${nom}.`, { pv: f >= 3 ? -1 : 0, or: butin, go: true }), E('Il détale.', { or: butin + 1, go: true }) ] },
    { label: 'Fuir', table: [
      E('Il te rattrape.', { pv: -(f + 1), go: true }), E('Tu fuis, griffé.', { pv: -f, go: true }),
      E('Tu le sèmes.', { go: true }), E('Tu le sèmes.', { go: true }) ] },
  ];
  if (miel) a.push({ label: 'Lui jeter le miel', use: 'miel', auto: E('Il s’en régale ; tu passes.', { go: true }) });
  return a;
}
const maj = t => t[0].toUpperCase() + t.slice(1);

// ───────────── Faces ─────────────
export const FACES = {
  // — sentiers simples (les seules faces répétées) : des choix de direction —
  sentier: { chemin: 'sentier', contenu: 'vide', titre: 'Sentier', texte: 'Le sentier file entre les troncs.',
    actions: [avancer,
      { label: 'Marcher sans bruit', auto: E('Lent, mais aux aguets.', { torche: -1, bonus: 1, go: true }) },
      { label: 'Fouiller les fourrés', once: true, table: [
        E('Des orties.', { pv: -1 }), E('Rien.'),
        E('Un passage derrière les branches…', { flip: true }), E('Une bourse perdue, et un passage.', { or: 2, flip: true }) ] }] },
  virage: { chemin: 'virage', contenu: 'vide', titre: 'Virage', texte: 'Le chemin tourne. Une sente de biche file tout droit.',
    actions: [
      { label: 'Suivre le chemin', auto: E('Tu tournes.', { go: true }) },
      { label: 'Prendre la sente', table: [
        E('Tu t’égares dans les épines.', { pv: -2, go: true }), E('Ça rejoint le chemin.', { go: true }),
        E('Un raccourci.', { skip: 1, go: true }), E('Un raccourci.', { skip: 1, go: true }) ] }] },
  fourche: { chemin: 'fourche', contenu: 'vide', titre: 'Fourche', texte: 'Le chemin se sépare. À gauche ça descend, à droite ça monte.',
    actions: [
      { label: 'À gauche', auto: E('La pente t’emporte vite.', { torche: -1, skip: 1, go: true }) },
      { label: 'À droite', auto: E('Une montée tranquille.', { go: true }) },
      { label: 'Couper entre les deux', once: true, table: [
        E('Un fossé caché.', { pv: -1 }), E('Trop dense.'),
        E('Une trouée…', { flip: true }), E('Une trouée…', { flip: true }) ] }] },
  croisee: { chemin: 'croisee', contenu: 'vide', titre: 'Croisée', texte: 'Deux chemins se croisent. Une odeur de fumée à droite.',
    actions: [
      { label: 'Tout droit', auto: E('Tu gardes le cap.', { go: true }) },
      { label: 'À gauche', auto: E('Long, mais tu ramasses de la résine.', { torche: 1, go: true }) },
      { label: 'Vers la fumée', table: [
        E('Des brigands !', { pv: -3, go: true }), E('Un feu éteint.', { go: true }),
        E('Un feu de berger : il partage.', { pv: 2, go: true }), E('Un feu de berger : il te donne un remède.', { gain: 'potion', go: true }) ] }] },

  // — rectos uniques —
  ronces: { chemin: 'ronces', contenu: 'vide', titre: 'Ronces', texte: 'Un mur de ronces barre le sentier.',
    actions: [
      { label: 'Tailler (hachette)', need: 'hachette', auto: E('Tu te fraies un passage.', { go: true }) },
      { label: 'Passer en force', table: [
        E('Tu t’y déchires.', { pv: -3, go: true }), E('Griffé de partout.', { pv: -1, go: true }),
        E('Ça passe.', { go: true }), E('Derrière, un abri caché…', { flip: true }) ] },
      detour] },
  ruisseau: { chemin: 'ruisseau', contenu: 'vide', titre: 'Ruisseau', texte: 'Une eau vive coupe le chemin.',
    actions: [
      { label: 'Boire', once: true, auto: E('L’eau est fraîche.', { pv: 1 }) },
      { label: 'Sauter de pierre en pierre', table: [
        E('Tu glisses ; la lanterne prend l’eau.', { pv: -1, torche: -3, go: true }), E('Les pieds mouillés.', { go: true }),
        E('Tu passes.', { go: true }), E('Tu passes ; un éclat sous l’eau.', { or: 2, go: true }) ] },
      { label: 'Remonter le courant', auto: E('Long, mais à sec.', { torche: -2, go: true }) }] },
  tronc: { chemin: 'tronc', contenu: 'vide', titre: 'Tronc sur le ravin', texte: 'Un arbre tombé fait un pont au-dessus du vide.',
    actions: [
      { label: 'Marcher dessus', table: [
        E('L’écorce cède sous toi.', { pv: -3, go: true }), E('Tu vacilles.', { pv: -1, go: true }),
        E('Tu traverses.', { go: true }), E('Tu traverses d’un trait.', { bonus: 1, go: true }) ] },
      { label: 'Ramper à califourchon', auto: E('Lent mais sûr.', { torche: -1, go: true }) },
      { label: 'S’assurer (corde)', need: 'corde', auto: E('Attaché au tronc, tu passes.', { go: true }) }] },
  ravin: { chemin: 'ravin', contenu: 'vide', titre: 'Ravin', texte: 'Le sol s’ouvre. On entend de l’eau tout au fond.',
    actions: [
      { label: 'Descendre en rappel (corde)', use: 'corde', auto: E('En bas, un passage plus court.', { skip: 1, go: true }) },
      { label: 'Désescalader', table: [
        E('Tu dévisses.', { pv: -3, go: true }), E('Mains écorchées.', { pv: -1, go: true }),
        E('Tu passes.', { go: true }), E('Une corniche cachée…', { flip: true }) ] },
      detour] },
  grotte: { chemin: 'grotte', contenu: 'vide', titre: 'Grotte', texte: 'Une bouche noire dans la colline. Un souffle tiède en sort.',
    actions: [
      { label: 'Entrer', table: [
        E('Ta tête cogne la voûte.', { pv: -1, torche: -1 }), E('Tu hésites.', { torche: -1 }),
        E('Tu entres…', { flip: true }), E('Tu entres…', { flip: true }) ] },
      passer] },
  marais: { chemin: 'marais', contenu: 'piege', titre: 'Marais', texte: 'L’eau noire monte aux chevilles. Des bulles crèvent.',
    actions: [
      { label: 'Patauger droit devant', table: [
        E('Tu t’enfonces jusqu’à la taille.', { pv: -2, torche: -2, go: true }), E('Lourd et froid.', { torche: -1, go: true }),
        E('Tu trouves un gué.', { go: true }), E('Tu trouves un gué.', { go: true }) ] },
      { label: 'Sauter de touffe en touffe', table: [
        E('Plouf.', { pv: -2, go: true }), E('Plouf, mais tu ressors.', { pv: -1, go: true }),
        E('Tu passes.', { go: true }), E('Une touffe creuse : un trésor noyé.', { or: 4, go: true }) ] }] },
  cabane: { chemin: 'cabane', contenu: 'vide', titre: 'Cabane close', texte: 'Une cabane de rondins, volets fermés.',
    actions: [
      { label: 'Frapper', table: [
        E('Un chien jaillit de dessous.', { pv: -2 }), E('Pas de réponse.'),
        E('La porte s’entrouvre…', { flip: true }), E('« Entre, voyageur. »', { flip: true }) ] },
      { label: 'Forcer le volet (hachette)', need: 'hachette', auto: E('Le volet cède.', { flip: true }) },
      passer] },
  menhirs: { chemin: 'menhirs', contenu: 'enigme', titre: 'Pierres levées', texte: 'Cinq pierres en cercle, couvertes de lichen.',
    actions: [
      { label: 'Poser la main sur la plus haute', once: true, table: [
        E('Une décharge glacée.', { pv: -2 }), E('Rien.'),
        E('Le cercle s’ouvre…', { flip: true }), E('Une chaleur t’envahit.', { pv: 3 }) ] },
      { label: 'Jouer de la flûte au centre', need: 'flute', auto: E('Les pierres chantent ; le chemin se raccourcit.', { skip: 2, go: true }) },
      passer] },
  arbreCreux: { chemin: 'arbre', contenu: 'vide', titre: 'Arbre creux', texte: 'Un chêne énorme, ouvert comme une porte.',
    actions: [
      { label: 'Fouiller le creux', once: true, table: [
        E('Des frelons !', { pv: -2 }), E('Des feuilles mortes.'),
        E('Un rayon de miel.', { gain: 'miel' }), E('Le fond descend…', { flip: true }) ] },
      avancer] },
  loup: { chemin: 'sentier', contenu: 'monstre', dessin: 'loup', titre: 'Loup', texte: 'Un loup maigre, babines retroussées.',
    actions: combat('le loup', 2, 1) },
  sanglier: { chemin: 'sousbois', contenu: 'monstre', dessin: 'sanglier', titre: 'Sanglier', texte: 'Il gratte le sol, tête basse.',
    actions: [...combat('le sanglier', 2, 0, false),
      { label: 'Grimper à un arbre', table: [
        E('Trop tard : il charge.', { pv: -3, go: true }), E('Il te tient là longtemps.', { torche: -2, go: true }),
        E('Il s’en va.', { go: true }), E('Il s’en va.', { go: true }) ] }] },
  ours: { chemin: 'clairiere', contenu: 'monstre', dessin: 'ours', titre: 'Ours', texte: 'Un ours se dresse sur ses pattes.',
    actions: [...combat('l’ours', 3, 2),
      { label: 'Faire le mort', table: [
        E('Il te retourne d’un coup de patte.', { pv: -3, go: true }), E('Il te renifle longtemps.', { pv: -1, go: true }),
        E('Il s’éloigne.', { go: true }), E('Il s’éloigne.', { go: true }) ] }] },
  toile: { chemin: 'sousbois', contenu: 'piege', dessin: 'araignee', titre: 'Toile', texte: 'Une toile immense tendue entre deux troncs.',
    actions: [
      { label: 'Trancher (hachette)', need: 'hachette', auto: E('Les fils cèdent.', { go: true }) },
      { label: 'Brûler (huile)', use: 'torche', auto: E('La toile flambe.', { go: true }) },
      { label: 'Se glisser dessous', table: [
        E('Collé ! Elle descend.', { pv: -3, go: true }), E('Un fil te retient.', { pv: -1, go: true }),
        E('Tu passes.', { go: true }), E('Tu passes ; un cocon contient une bourse.', { or: 3, go: true }) ] }] },
  machoire: { chemin: 'sentier', contenu: 'piege', dessin: 'machoire', titre: 'Piège à loup', texte: 'Des dents de fer, à moitié sous les feuilles.',
    actions: [
      { label: 'L’enjamber', table: [
        E('Clac ! Ta cheville.', { pv: -3, go: true }), E('Il te frôle.', { go: true }),
        E('Tu passes.', { go: true }), E('Tu passes.', { go: true }) ] },
      { label: 'Le désarmer avec un bâton', auto: E('Clac. Le chemin est libre.', { torche: -1, go: true }) }] },
  fosse: { chemin: 'sentier', contenu: 'piege', titre: 'Feuilles mortes', texte: 'Un tapis de feuilles bien trop épais.',
    actions: [
      { label: 'Sonder avec un bâton', auto: E('Une fosse ! Tu la contournes.', { torche: -1, go: true }) },
      { label: 'Foncer', table: [
        E('Tu tombes dans une fosse à pieux.', { pv: -4, go: true }), E('Tu tombes, sans pieux.', { pv: -1, go: true }),
        E('Le bord tient.', { go: true }), E('Le bord tient.', { go: true }) ] }] },
  champignons: { chemin: 'clairiere', contenu: 'enigme', dessin: 'champignons', titre: 'Champignons', texte: 'Des chapeaux rouges, des bleus, des pâles.',
    actions: [
      { label: 'En goûter un', once: true, table: [
        E('Poison !', { pv: -3 }), E('Rien.'),
        E('Revigorant.', { pv: 2 }), E('Tu vois dans le noir.', { torche: 6 }) ] },
      { label: 'Cueillir les bleus', once: true, auto: E('De quoi faire un remède.', { gain: 'potion' }) },
      avancer] },
  source: { chemin: 'clairiere', contenu: 'soin', dessin: 'source', titre: 'Source', texte: 'Une source sort d’un rocher moussu.',
    actions: [
      { label: 'Boire et se reposer', auto: E('Tu reprends des forces.', { pv: 3, torche: -1, go: true }) },
      { label: 'Y jeter une pièce', prix: 1, once: true, table: [
        E('Rien ne se passe.', { or: -1 }), E('Rien ne se passe.', { or: -1 }),
        E('L’eau scintille.', { or: -1, pv: 2 }), E('Le rocher s’ouvre…', { or: -1, flip: true }) ] }] },
  bucheron: { chemin: 'clairiere', contenu: 'pnj', dessin: 'bucheron', titre: 'Bûcheron', texte: 'Il fend des bûches. « T’as de quoi payer ? »',
    actions: [
      { label: 'Acheter une hachette (4 or)', prix: 4, auto: E('Bien affûtée.', { or: -4, gain: 'hachette', go: true }) },
      { label: 'Acheter de l’huile (2 or)', prix: 2, auto: E('Une fiole d’huile.', { or: -2, gain: 'torche', go: true }) },
      { label: 'Lui demander le chemin', auto: E('« Suis la mousse. »', { bonus: 1, go: true }) }] },
  chasseur: { chemin: 'sentier', contenu: 'pnj', dessin: 'chasseur', titre: 'Chasseur', texte: 'Un chasseur guette, arc tendu.',
    actions: [
      { label: 'Échanger ton miel', use: 'miel', auto: E('Contre une corde solide.', { gain: 'corde', go: true }) },
      { label: 'L’accompagner', table: [
        E('Il te prend pour du gibier.', { pv: -2, go: true }), E('Bredouilles.', { torche: -1, go: true }),
        E('Il connaît un raccourci.', { skip: 1, go: true }), E('Il connaît un raccourci.', { skip: 2, go: true }) ] },
      passer] },
  corbeaux: { chemin: 'sentier', contenu: 'vide', dessin: 'corbeaux', titre: 'Corbeaux', texte: 'Des corbeaux croassent sur une branche, puis s’envolent.',
    actions: [
      { label: 'Suivre leur vol', table: [
        E('Ils te mènent à une charogne… et ses loups.', { pv: -2, go: true }), E('Tu les perds.', { go: true }),
        E('Ils te guident.', { skip: 1, go: true }), E('Ils te mènent à un lieu caché…', { flip: true }) ] },
      avancer] },
  nid: { chemin: 'arbre', contenu: 'tresor', dessin: 'nid', titre: 'Nid de pie', texte: 'Quelque chose brille dans un nid, tout là-haut.',
    actions: [
      { label: 'Grimper', table: [
        E('La branche casse.', { pv: -3, go: true }), E('Trop haut.', { go: true }),
        E('Des bagues volées.', { or: 4, go: true }), E('Des bagues et une flûte.', { or: 3, gain: 'flute', go: true }) ] },
      { label: 'Grimper (corde)', need: 'corde', auto: E('Tu montes sans risque : des bagues.', { or: 4, go: true }) },
      passer] },
  ruche: { chemin: 'arbre', contenu: 'tresor', dessin: 'ruche', titre: 'Ruche sauvage', texte: 'Un bourdonnement sort d’un tronc.',
    actions: [
      { label: 'Prendre le miel', table: [
        E('Un essaim entier.', { pv: -3, go: true }), E('Piqué, mais tu l’as.', { pv: -2, gain: 'miel', go: true }),
        E('Tu l’as.', { gain: 'miel', go: true }), E('Tu l’as, sans une piqûre.', { gain: 'miel', pv: 1, go: true }) ] },
      { label: 'Enfumer (huile)', use: 'torche', auto: E('Les abeilles dorment : tu te sers.', { gain: 'miel', go: true }) },
      passer] },
  puits: { chemin: 'clairiere', contenu: 'vide', dessin: 'puits', titre: 'Vieux puits', texte: 'Un puits de pierre, sans seau. On voit des marches au fond.',
    actions: [
      { label: 'Descendre (corde)', need: 'corde', auto: E('Tu descends…', { flip: true }) },
      { label: 'Descendre à mains nues', table: [
        E('Tu chutes.', { pv: -3, go: true }), E('Trop glissant.', { go: true }),
        E('Tu descends…', { flip: true }), E('Tu descends…', { flip: true }) ] },
      passer] },
  lanterne: { chemin: 'sentier', contenu: 'tresor', dessin: 'lanterne', titre: 'Lanterne pendue', texte: 'Une lanterne allumée pend à une branche. Personne.',
    actions: [
      { label: 'Prendre son huile', once: true, table: [
        E('C’était un appât : un filet tombe.', { pv: -2 }), E('Presque vide.', { torche: 1 }),
        E('Pleine.', { torche: 4 }), E('Pleine, et une fiole de réserve.', { torche: 3, gain: 'torche' }) ] },
      avancer] },
  epouvantail: { chemin: 'clairiere', contenu: 'reste', dessin: 'epouvantail', titre: 'Épouvantail', texte: 'Un épouvantail dans un champ retourné à la friche.',
    actions: [
      { label: 'Fouiller ses poches', once: true, table: [
        E('Il te griffe ! Il bouge !', { pv: -2, go: true }), E('Paille.'),
        E('Quelques pièces.', { or: 3 }), E('Une flûte de saule.', { gain: 'flute' }) ] },
      avancer] },
  brume: { chemin: 'sentier', contenu: 'piege', dessin: 'brume', titre: 'Brume', texte: 'Un brouillard épais tombe d’un coup.',
    actions: [
      { label: 'Avancer à l’aveugle', table: [
        E('Tu tombes dans un fossé.', { pv: -2, go: true }), E('Tu tournes en rond.', { torche: -2, go: true }),
        E('Tu en sors.', { go: true }), E('Tu en sors… ailleurs.', { skip: 1, go: true }) ] },
      { label: 'Attendre qu’elle se lève', auto: E('La nuit avance.', { torche: -3, go: true }) }] },
  eboulis: { chemin: 'sousbois', contenu: 'vide', dessin: 'rochers', titre: 'Éboulis', texte: 'Des blocs ont dévalé la pente sur le chemin.',
    actions: [
      { label: 'Escalader', table: [
        E('Un bloc roule sur ta jambe.', { pv: -3, go: true }), E('Glissant.', { pv: -1, go: true }),
        E('Tu passes.', { go: true }), E('Sous un bloc, une niche…', { flip: true }) ] },
      detour] },
  cerf: { chemin: 'clairiere', contenu: 'pnj', dessin: 'cerf', titre: 'Cerf', texte: 'Un grand cerf te regarde, immobile.',
    actions: [
      { label: 'Le suivre', table: [
        E('Il te mène dans les ronces.', { pv: -1, go: true }), E('Il disparaît.', { go: true }),
        E('Il te montre le chemin.', { skip: 1, go: true }), E('Il te mène à un lieu secret…', { flip: true }) ] },
      { label: 'Le regarder partir', auto: E('Tu te sens apaisé.', { pv: 1, go: true }) }] },
  renard: { chemin: 'sentier', contenu: 'pnj', dessin: 'renard', titre: 'Renard', texte: 'Un renard trotte devant toi et se retourne.',
    actions: [
      { label: 'Lui donner du miel', use: 'miel', auto: E('Il te mène à sa cachette de rapines.', { or: 5, go: true }) },
      { label: 'Le suivre', table: [
        E('Il t’a mené dans un piège.', { pv: -2, go: true }), E('Il file.', { go: true }),
        E('Un raccourci.', { skip: 1, go: true }), E('Un terrier plein de choses volées.', { or: 4, go: true }) ] },
      passer] },
  carriole: { chemin: 'sentier', contenu: 'reste', dessin: 'carriole', titre: 'Carriole renversée', texte: 'Une carriole couchée dans le fossé. Pas de cheval.',
    actions: [
      { label: 'Fouiller', once: true, table: [
        E('Un serpent dans la paille.', { pv: -2 }), E('Des sacs vides.'),
        E('Une corde et quelques pièces.', { gain: 'corde', or: 2 }), E('Une hachette et un remède.', { gain: ['hachette', 'potion'] }) ] },
      avancer] },
  campement: { chemin: 'clairiere', contenu: 'soin', dessin: 'feu', titre: 'Campement', texte: 'Des braises encore chaudes. Personne.',
    actions: [
      { label: 'Dormir un peu', auto: E('Tu dors d’un œil.', { pv: 3, torche: -2, go: true }) },
      { label: 'Raviver la lanterne', auto: E('Tu fais le plein de flamme.', { torche: 5, go: true }) }] },
  voyageur: { chemin: 'sousbois', contenu: 'reste', dessin: 'cadavre', titre: 'Voyageur', texte: 'Un voyageur assis contre un arbre. Il ne respire plus.',
    actions: [
      { label: 'Fouiller son sac', once: true, table: [
        E('Ce qui l’a tué rôde encore.', { pv: -3 }), E('Rien d’utile.'),
        E('De l’huile.', { gain: 'torche' }), E('Un remède et de l’or.', { gain: 'potion', or: 3 }) ] },
      { label: 'L’enterrer', auto: E('Long, mais tu te sens en paix.', { torche: -2, bonus: 2, go: true }) },
      passer] },
  vieille: { chemin: 'sentier', contenu: 'pnj', dessin: 'vieille', titre: 'Vieille femme', texte: 'Une vieille ploie sous un fagot. « Un coup de main ? »',
    actions: [
      { label: 'Porter son fagot', table: [
        E('Ton dos lâche.', { pv: -2, go: true }), E('Elle te remercie.', { go: true }),
        E('Elle te donne un remède.', { gain: 'potion', go: true }), E('« Tu as bon cœur. » Elle ouvre une porte dans l’écorce…', { flip: true }) ] },
      passer] },
  panneau: { chemin: 'fourche', contenu: 'enigme', dessin: 'panneau', titre: 'Poteau indicateur', texte: 'Trois flèches. Les noms sont effacés.',
    actions: [
      { label: 'Gratter la mousse', once: true, auto: E('Une flèche dit « Gouffre ». Tu l’éviteras.', { bonus: 2 }) },
      { label: 'Prendre au hasard', table: [
        E('Un cul-de-sac épineux.', { pv: -1, torche: -1, go: true }), E('Ça va.', { go: true }),
        E('Le bon chemin.', { skip: 1, go: true }), E('Le bon chemin.', { skip: 1, go: true }) ] }] },
  racines: { chemin: 'sentier', contenu: 'piege', dessin: 'racines', titre: 'Racines', texte: 'Des racines courent sur le chemin… et bougent.',
    actions: [
      { label: 'Courir', table: [
        E('Elles t’enserrent la jambe.', { pv: -3, go: true }), E('Tu trébuches.', { pv: -1, go: true }),
        E('Tu passes.', { go: true }), E('Tu passes.', { go: true }) ] },
      { label: 'Trancher (hachette)', need: 'hachette', auto: E('Elles se rétractent.', { go: true }) },
      { label: 'Jouer de la flûte', need: 'flute', auto: E('Elles s’écartent, comme endormies.', { go: true }) }] },
  orage: { chemin: 'sousbois', contenu: 'piege', dessin: 'eclair', titre: 'Orage', texte: 'Le ciel craque. La pluie tombe en rideau.',
    actions: [
      { label: 'S’abriter sous un chêne', table: [
        E('La foudre frappe l’arbre.', { pv: -4, go: true }), E('Trempé, ta lanterne vacille.', { torche: -2, go: true }),
        E('Ça passe.', { go: true }), E('Ça passe.', { go: true }) ] },
      { label: 'Continuer sous la pluie', auto: E('Trempé jusqu’aux os.', { pv: -1, torche: -1, go: true }) }] },
  braconnier: { chemin: 'sentier', contenu: 'monstre', dessin: 'chasseur', titre: 'Braconnier', texte: '« La bourse ou la vie. »',
    actions: [
      { label: 'Payer (3 or)', prix: 3, auto: E('Il compte, il part.', { or: -3, go: true }) },
      ...combat('le braconnier', 2, 3, false)] },
  ruines: { chemin: 'clairiere', contenu: 'vide', dessin: 'ruines', titre: 'Ruines', texte: 'Des pans de murs mangés par le lierre.',
    actions: [
      { label: 'Fouiller les gravats', once: true, table: [
        E('Un mur s’écroule.', { pv: -2 }), E('Rien.'),
        E('Un escalier sous les dalles…', { flip: true }), E('Une cassette.', { or: 4 }) ] },
      avancer] },
  hibou: { chemin: 'arbre', contenu: 'enigme', dessin: 'hibou', titre: 'Hibou', texte: '« Qui marche sans pieds et pleure sans yeux ? »',
    actions: [
      { label: '« La pluie. »', auto: E('« Bien. » Il t’indique un passage.', { flip: true }) },
      { label: '« Le vent. »', auto: E('Il ferme les yeux. Tu repars.', { go: true }) },
      { label: '« Le ruisseau. »', auto: E('Il hulule de mépris.', { torche: -1, go: true }) }] },
  terrier: { chemin: 'sousbois', contenu: 'vide', dessin: 'terrier', titre: 'Terrier', texte: 'Un trou assez large pour se glisser dedans.',
    actions: [
      { label: 'Ramper dedans', table: [
        E('Un blaireau, furieux.', { pv: -2, go: true }), E('Coincé, tu ressors.', { torche: -1 }),
        E('Il débouche plus loin.', { skip: 1, go: true }), E('Il s’élargit…', { flip: true }) ] },
      avancer] },

  // — versos —
  tresor: { chemin: 'clairiere', contenu: 'tresor', dessin: 'tresor', titre: 'Coffre enterré', texte: 'Un coffre à moitié déterré, couvercle ouvert.',
    actions: [{ label: 'Se servir', auto: E('De l’or, et un remède.', { or: 6, gain: 'potion', go: true }) }] },
  taniere: { chemin: 'grotte', contenu: 'monstre', dessin: 'ours', titre: 'Tanière', texte: 'Tu es entré chez l’ourse. Elle se réveille.',
    actions: combat('l’ourse', 3, 3) },
  cabaneInt: { chemin: 'cabane', contenu: 'soin', dessin: 'lit', titre: 'Dans la cabane', texte: 'Un lit de fougères, une étagère, un poêle froid.',
    actions: [
      { label: 'Dormir', auto: E('Une vraie nuit.', { pv: 4, torche: -2, go: true }) },
      { label: 'Fouiller l’étagère', once: true, table: [
        E('Un rat te mord.', { pv: -1 }), E('Des bocaux vides.'),
        E('De l’huile.', { gain: 'torche' }), E('Une corde et un remède.', { gain: ['corde', 'potion'] }) ] }] },
  sorciere: { noire: true, chemin: 'cabane', contenu: 'pnj', dessin: 'sorciere', titre: 'La sorcière', texte: 'Un chaudron bout. « Tu veux un marché ? »',
    actions: [
      { label: 'Boire son bouillon', table: [
        E('Tu es changé… pour un temps.', { pv: -3, go: true }), E('Amer.', { pv: 1, go: true }),
        E('Tu vois loin.', { torche: 6, go: true }), E('Tu te sens neuf.', { pv: 5, go: true }) ] },
      { label: 'Lui vendre ton miel', use: 'miel', auto: E('Contre de l’or et un remède.', { or: 3, gain: 'potion', go: true }) },
      { label: 'Fuir', auto: E('Son rire te suit longtemps.', { torche: -1, go: true }) }] },
  fees: { noire: true, chemin: 'clairiere', contenu: 'enigme', dessin: 'fees', titre: 'Ronde des fées', texte: 'Des lumières dansent en cercle et t’invitent.',
    actions: [
      { label: 'Danser avec elles', table: [
        E('Tu danses des heures.', { torche: -5, go: true }), E('Tu t’épuises.', { pv: -1, go: true }),
        E('Elles rient et te soignent.', { pv: 3, go: true }), E('Elles te portent plus loin.', { pv: 2, skip: 2, go: true }) ] },
      { label: 'Jouer de la flûte', need: 'flute', auto: E('Elles t’offrent de la lumière.', { torche: 6, pv: 2, go: true }) },
      passer] },
  dameBlanche: { noire: true, chemin: 'sentier', contenu: 'pnj', dessin: 'spectre', titre: 'Dame blanche', texte: 'Une femme pâle barre le chemin. « Me laisses-tu passer ? »',
    actions: [
      { label: '« Oui. »', auto: E('Elle te traverse. Tu as froid jusqu’à l’aube.', { pv: -1, bonus: 2, go: true }) },
      { label: '« Non. »', table: [
        E('Elle hurle.', { pv: -4, go: true }), E('Elle pleure et s’efface.', { pv: -1, go: true }),
        E('Elle s’efface.', { go: true }), E('Elle te laisse une bague.', { or: 5, go: true }) ] }] },
  cerfBlanc: { noire: true, chemin: 'clairiere', contenu: 'soin', dessin: 'cerf', titre: 'Cerf blanc', texte: 'Un cerf tout blanc, la ramure pleine de lucioles.',
    actions: [
      { label: 'S’agenouiller', auto: E('Sa lumière te soigne.', { pv: 4, torche: 3, go: true }) },
      { label: 'Le chasser', table: [
        E('La forêt se venge.', { pv: -4, go: true }), E('Il disparaît.', { torche: -3, go: true }),
        E('Il disparaît.', { torche: -3, go: true }), E('Il disparaît.', { torche: -3, go: true }) ] }] },
  cercleChampi: { noire: true, chemin: 'clairiere', contenu: 'piege', dessin: 'champignons', titre: 'Cercle de champignons', texte: 'Tu as mis le pied dans un rond de champignons.',
    actions: [
      { label: 'En sortir', table: [
        E('Tu ressors… des heures plus tard.', { torche: -5, go: true }), E('La tête tourne.', { pv: -1, go: true }),
        E('Tu sors.', { go: true }), E('Tu sors, et tu sais où aller.', { skip: 1, go: true }) ] },
      { label: 'Jouer de la flûte', need: 'flute', auto: E('Le cercle te relâche.', { go: true }) }] },
  ombreBois: { noire: true, chemin: 'sousbois', contenu: 'monstre', dessin: 'ombre', titre: 'L’ombre des bois', texte: 'Une ombre sans corps glisse entre les troncs.',
    actions: [
      { label: 'Brandir la lanterne', table: [
        E('Elle souffle ta flamme.', { torche: -6, go: true }), E('Elle recule à peine.', { torche: -2, go: true }),
        E('Elle fuit.', { go: true }), E('Elle fuit.', { go: true }) ] },
      { label: 'Courir', table: [
        E('Elle te traverse.', { pv: -3, go: true }), E('Froid mordant.', { pv: -2, go: true }),
        E('Tu la sèmes.', { go: true }), E('Tu la sèmes.', { go: true }) ] }] },
  autelMousse: { noire: true, chemin: 'menhirs', contenu: 'enigme', dessin: 'autel', titre: 'Autel de mousse', texte: 'Une pierre plate, des offrandes de baies et d’os.',
    actions: [
      { label: 'Offrir du miel', use: 'miel', auto: E('La forêt t’accepte.', { pv: 3, bonus: 2, go: true }) },
      { label: 'Offrir 3 or', prix: 3, auto: E('Les pièces s’enfoncent dans la mousse.', { or: -3, pv: 2, go: true }) },
      { label: 'Prendre une offrande', table: [
        E('Malédiction.', { pv: -3, go: true }), E('Rien ne se passe.', { or: 2, go: true }),
        E('Rien ne se passe.', { or: 2, go: true }), E('Une pierre de lune.', { or: 5, go: true }) ] }] },
  puitsEtoiles: { noire: true, chemin: 'grotte', contenu: 'soin', dessin: 'etoiles', titre: 'Puits d’étoiles', texte: 'Sous terre, une voûte constellée de vers luisants.',
    actions: [
      { label: 'Contempler', auto: E('Tes yeux s’habituent au noir.', { torche: 6, go: true }) },
      { label: 'Dormir dessous', auto: E('Un sommeil sans rêve.', { pv: 3, go: true }) }] },
  lutins: { chemin: 'sousbois', contenu: 'monstre', dessin: 'lutins', titre: 'Lutins', texte: 'Des petits rires. Des doigts dans ton sac !',
    actions: [
      { label: 'Les attraper', table: [
        E('Ils te mordent et filent avec ton or.', { pv: -1, or: -4, go: true }), E('Ils filent avec ton or.', { or: -3, go: true }),
        E('Tu en tiens un : il rend tout.', { go: true }), E('Tu en tiens un : rançon !', { or: 4, go: true }) ] },
      { label: 'Leur lancer le miel', use: 'miel', auto: E('Ils se battent pour le miel.', { go: true }) }] },
  troll: { chemin: 'ruisseau', contenu: 'monstre', dessin: 'ogre', titre: 'Troll du gué', texte: '« Péage. Ou je te mange. »',
    actions: [
      { label: 'Payer (4 or)', prix: 4, auto: E('Il grogne et s’écarte.', { or: -4, go: true }) },
      ...combat('le troll', 3, 4, false)] },
  serpent: { chemin: 'sousbois', contenu: 'monstre', dessin: 'serpent', titre: 'Vipère', texte: 'Une vipère se dresse dans les feuilles.',
    actions: [
      { label: 'Reculer doucement', table: [
        E('Elle mord.', { pv: -3, go: true }), E('Elle siffle.', { go: true }),
        E('Elle s’en va.', { go: true }), E('Elle s’en va.', { go: true }) ] },
      { label: 'L’écraser', table: [
        E('Mordu !', { pv: -3, go: true }), E('Mordu.', { pv: -2, go: true }),
        E('C’est fait.', { go: true }), E('C’est fait.', { bonus: 1, go: true }) ] }] },
  frelons: { chemin: 'arbre', contenu: 'piege', dessin: 'ruche', titre: 'Frelons', texte: 'Ton pied a heurté un nid. Ça vrombit.',
    actions: [
      { label: 'Courir', table: [
        E('Des dizaines de piqûres.', { pv: -4, go: true }), E('Quelques piqûres.', { pv: -2, go: true }),
        E('Une ou deux.', { pv: -1, go: true }), E('Aucune.', { go: true }) ] },
      { label: 'Enfumer (huile)', use: 'torche', auto: E('Ils tombent, engourdis.', { go: true }) }] },
  meute: { chemin: 'sousbois', contenu: 'monstre', dessin: 'loup', titre: 'Meute', texte: 'Des yeux partout entre les troncs.',
    actions: [
      { label: 'Agiter la lanterne', table: [
        E('Ils attaquent quand même.', { pv: -4, torche: -2, go: true }), E('Ils reculent.', { torche: -3, go: true }),
        E('Ils reculent.', { torche: -2, go: true }), E('Ils s’enfuient.', { go: true }) ] },
      { label: 'Monter dans un arbre (corde)', need: 'corde', auto: E('Tu attends qu’ils partent.', { torche: -3, go: true }) },
      { label: 'Courir', table: [
        E('Ils te rattrapent.', { pv: -5, go: true }), E('Morsures.', { pv: -3, go: true }),
        E('Tu passes un ruisseau : ils perdent ta trace.', { pv: -1, go: true }), E('Tu les sèmes.', { go: true }) ] }] },
  brigands: { chemin: 'clairiere', contenu: 'monstre', dessin: 'brigands', titre: 'Repaire de brigands', texte: 'Trois brigands jouent aux dés autour d’un feu.',
    actions: [
      { label: 'Jouer avec eux (2 or)', prix: 2, table: [
        E('Ils trichent et te rossent.', { or: -2, pv: -2, go: true }), E('Perdu.', { or: -2, go: true }),
        E('Gagné.', { or: 3, go: true }), E('Gros gain !', { or: 7, go: true }) ] },
      { label: 'Se glisser derrière', table: [
        E('Repéré.', { pv: -3, go: true }), E('Tu passes.', { go: true }),
        E('Tu passes et chipes une corde.', { gain: 'corde', go: true }), E('Tu chipes leur butin.', { or: 5, go: true }) ] }] },
  chouette: { chemin: 'arbre', contenu: 'enigme', dessin: 'hibou', titre: 'Chouette', texte: '« Plus j’ai de gardiens, moins je suis gardé. Qui suis-je ? »',
    actions: [
      { label: '« Un secret. »', auto: E('« Bien. » Elle laisse tomber une flûte.', { gain: 'flute', go: true }) },
      { label: '« Un trésor. »', auto: E('Elle t’ignore.', { go: true }) },
      { label: '« Un roi. »', auto: E('Elle te crache une pelote.', { torche: -1, go: true }) }] },
  sanctuaire: { chemin: 'menhirs', contenu: 'soin', dessin: 'statue', titre: 'Sanctuaire', texte: 'Une statue de femme en pierre, couronnée de lierre.',
    actions: [
      { label: 'Prier', auto: E('Une douce chaleur.', { pv: 3, go: true }) },
      { label: 'Déposer 2 or', prix: 2, auto: E('Sa main s’ouvre : un remède.', { or: -2, gain: 'potion', go: true }) }] },
  sourceChaude: { chemin: 'grotte', contenu: 'soin', dessin: 'source', titre: 'Source chaude', texte: 'Un bassin fumant dans la roche.',
    actions: [{ label: 'Se baigner', auto: E('Tes plaies se ferment.', { pv: 4, torche: -2, go: true }) }, passer] },
  herboriste: { chemin: 'cabane', contenu: 'pnj', dessin: 'vieille', titre: 'Herboriste', texte: 'Des bouquets sèchent au plafond. « Je vends, je soigne. »',
    actions: [
      { label: 'Remède (3 or)', prix: 3, auto: E('Elle te le prépare.', { or: -3, gain: 'potion', go: true }) },
      { label: 'Se faire soigner (2 or)', prix: 2, auto: E('Cataplasme.', { or: -2, pv: 3, go: true }) },
      passer] },
  colporteur: { chemin: 'sentier', contenu: 'pnj', dessin: 'marchand', titre: 'Colporteur', texte: 'Une hotte pleine de bricoles. « Tout doit partir ! »',
    actions: [
      { label: 'Corde (2 or)', prix: 2, auto: E('Solide.', { or: -2, gain: 'corde', go: true }) },
      { label: 'Huile (2 or)', prix: 2, auto: E('Bien claire.', { or: -2, gain: 'torche', go: true }) },
      { label: 'Flûte (4 or)', prix: 4, auto: E('« Elle charme les esprits. »', { or: -4, gain: 'flute', go: true }) }] },
  moulin: { chemin: 'ruisseau', contenu: 'vide', dessin: 'moulin', titre: 'Moulin abandonné', texte: 'La roue tourne encore, à vide.',
    actions: [
      { label: 'Fouiller le grenier', once: true, table: [
        E('Le plancher cède.', { pv: -3 }), E('De la farine moisie.'),
        E('Une hachette rouillée.', { gain: 'hachette' }), E('Un pot de miel et de l’or.', { gain: 'miel', or: 3 }) ] },
      avancer] },
  tour: { chemin: 'clairiere', contenu: 'vide', dessin: 'tour', titre: 'Tour de guet', texte: 'Une tour de bois, branlante.',
    actions: [
      { label: 'Monter voir', table: [
        E('Un barreau casse.', { pv: -3, go: true }), E('Trop de brume.', { go: true }),
        E('Tu vois le chemin.', { skip: 1, go: true }), E('Tu vois le cœur de la forêt.', { skip: 2, go: true }) ] },
      avancer] },
  tumulus: { chemin: 'menhirs', contenu: 'reste', dessin: 'tumulus', titre: 'Tumulus', texte: 'Une butte herbeuse, une dalle entrouverte.',
    actions: [
      { label: 'Piller', table: [
        E('Le mort se lève.', { pv: -4, go: true }), E('Des os, rien d’autre.', { go: true }),
        E('Une coupe d’or.', { or: 5, go: true }), E('Un torque d’or.', { or: 7, go: true }) ] },
      { label: 'Refermer la dalle', auto: E('Tu laisses dormir les morts.', { bonus: 1, go: true }) }] },
  barque: { chemin: 'marais', contenu: 'vide', dessin: 'barque', titre: 'Barque', texte: 'Une barque amarrée, une perche dedans.',
    actions: [
      { label: 'La prendre', table: [
        E('Elle prend l’eau.', { pv: -1, torche: -3, go: true }), E('Lent.', { torche: -1, go: true }),
        E('Le courant t’aide.', { skip: 1, go: true }), E('Le courant t’aide.', { skip: 2, go: true }) ] },
      avancer] },
  clairiereLune: { chemin: 'clairiere', contenu: 'soin', dessin: 'lune', titre: 'Clairière de lune', texte: 'La lune éclaire une herbe douce.',
    actions: [{ label: 'Se reposer', auto: E('Tu dors sous la lune.', { pv: 3, torche: 2, go: true }) }] },
  statueMousse: { chemin: 'sousbois', contenu: 'enigme', dessin: 'statue', titre: 'Statue moussue', texte: 'Un guerrier de pierre tend la main, paume ouverte.',
    actions: [
      { label: 'Y poser une pièce', prix: 1, auto: E('Sa main se referme. Tu te sens protégé.', { or: -1, bonus: 2, go: true }) },
      { label: 'Lui serrer la main', table: [
        E('Il serre fort.', { pv: -3, go: true }), E('Rien.', { go: true }),
        E('Rien.', { go: true }), E('Il te bénit.', { pv: 3, go: true }) ] }] },
  pierreRunique: { chemin: 'sentier', contenu: 'enigme', dessin: 'runes', titre: 'Pierre runique', texte: 'Des signes gravés, qui luisent quand tu approches.',
    actions: [
      { label: 'Suivre les signes du doigt', table: [
        E('Une brûlure.', { pv: -2, go: true }), E('Rien.', { go: true }),
        E('Ta lanterne se ravive.', { torche: 5, go: true }), E('Le chemin s’ouvre.', { skip: 2, go: true }) ] },
      passer] },
  nidAigle: { chemin: 'ravin', contenu: 'tresor', dessin: 'nid', titre: 'Nid d’aigle', texte: 'Au bord du vide, un nid géant plein de choses brillantes.',
    actions: [
      { label: 'Se pencher pour prendre', table: [
        E('L’aigle revient.', { pv: -4, go: true }), E('Trop loin.', { go: true }),
        E('Des pièces.', { or: 5, go: true }), E('Des pièces et une flûte d’os.', { or: 4, gain: 'flute', go: true }) ] },
      { label: 'S’assurer (corde)', need: 'corde', auto: E('Tu prends tout sans risque.', { or: 5, go: true }) }] },
  cellier: { chemin: 'grotte', contenu: 'tresor', dessin: 'tonneaux', titre: 'Cellier secret', texte: 'Des tonneaux et des jarres, cachés sous terre.',
    actions: [{ label: 'Se servir', auto: E('Miel, huile et un peu d’or.', { gain: ['miel', 'torche'], or: 2, go: true }) }] },
  charbonnier: { chemin: 'clairiere', contenu: 'pnj', dessin: 'feu', titre: 'Charbonnier', texte: 'Une meule fume. Un homme noir de suie.',
    actions: [
      { label: 'L’aider à la meule', auto: E('Il te paie et te remplit la lanterne.', { torche: 6, or: 1, go: true }) },
      { label: 'Acheter une hachette (3 or)', prix: 3, auto: E('Il te la cède.', { or: -3, gain: 'hachette', go: true }) }] },
  chapelle: { chemin: 'clairiere', contenu: 'soin', dessin: 'chapelle', titre: 'Chapelle', texte: 'Une chapelle sans toit. Un banc, un bénitier.',
    actions: [
      { label: 'Se recueillir', auto: E('Tu reprends courage.', { pv: 2, bonus: 1, go: true }) },
      { label: 'Fouiller le tronc', table: [
        E('Remords : tu te blesses en le forçant.', { pv: -2, go: true }), E('Vide.', { go: true }),
        E('Quelques pièces.', { or: 3, go: true }), E('Quelques pièces.', { or: 4, go: true }) ] }] },
  mare: { chemin: 'marais', contenu: 'enigme', dessin: 'grenouille', titre: 'Mare', texte: 'Une grenouille coiffée d’une couronne. « Embrasse-moi. »',
    actions: [
      { label: 'L’embrasser', table: [
        E('Elle te crache du venin.', { pv: -2, go: true }), E('Elle reste grenouille.', { go: true }),
        E('Elle reste grenouille, mais te donne sa couronne.', { or: 6, go: true }), E('Un prince ! Il te donne tout.', { or: 5, gain: 'potion', go: true }) ] },
      passer] },
  enfant: { chemin: 'sentier', contenu: 'pnj', dessin: 'enfant', titre: 'Enfant perdu', texte: 'Un enfant pleure, assis sur une souche.',
    actions: [
      { label: 'Le raccompagner', auto: E('Long détour ; sa mère te donne un remède.', { torche: -3, gain: 'potion', go: true }) },
      { label: 'Lui demander le chemin', table: [
        E('Il te mène au marais.', { pv: -1, go: true }), E('Il ne sait pas.', { go: true }),
        E('Il connaît un raccourci.', { skip: 1, go: true }), E('Il connaît un raccourci.', { skip: 1, go: true }) ] }] },
  armure: { chemin: 'sousbois', contenu: 'reste', dessin: 'armure', titre: 'Armure moussue', texte: 'Une armure vide, prise dans les racines.',
    actions: [
      { label: 'Fouiller', once: true, table: [
        E('Un nid de guêpes dans le heaume.', { pv: -2 }), E('Rouillée.'),
        E('Une bourse.', { or: 4 }), E('Une bourse et une corde.', { or: 3, gain: 'corde' }) ] },
      avancer] },
  saule: { chemin: 'ruisseau', contenu: 'piege', dessin: 'saule', titre: 'Saule', texte: 'Ses branches pendent jusqu’à l’eau… et se referment.',
    actions: [
      { label: 'Se débattre', table: [
        E('Il t’étouffe.', { pv: -4, go: true }), E('Tu t’arraches.', { pv: -2, go: true }),
        E('Tu glisses dehors.', { go: true }), E('Tu glisses dehors.', { go: true }) ] },
      { label: 'Trancher (hachette)', need: 'hachette', auto: E('Il te lâche.', { go: true }) }] },
  sables: { chemin: 'marais', contenu: 'piege', dessin: 'sables', titre: 'Sables mouvants', texte: 'Le sol avale tes jambes.',
    actions: [
      { label: 'Se lancer une corde', use: 'corde', auto: E('Tu te hisses.', { go: true }) },
      { label: 'Ne plus bouger, s’allonger', table: [
        E('Ça t’aspire.', { pv: -4, go: true }), E('Long et froid.', { pv: -1, torche: -2, go: true }),
        E('Tu t’en sors.', { torche: -1, go: true }), E('Tu t’en sors.', { go: true }) ] }] },
  trappeur: { chemin: 'cabane', contenu: 'tresor', dessin: 'peaux', titre: 'Cabane du trappeur', texte: 'Des peaux tendues, des pièges pendus, personne.',
    actions: [{ label: 'Se servir', auto: E('Une corde et de l’huile.', { gain: ['corde', 'torche'], go: true }) }, passer] },
  lucioles: { chemin: 'sousbois', contenu: 'soin', dessin: 'lucioles', titre: 'Lucioles', texte: 'Des milliers de lucioles.',
    actions: [{ label: 'En emplir ta lanterne', auto: E('Une lumière verte et douce.', { torche: 6, go: true }) }] },
  passage: { chemin: 'grotte', contenu: 'vide', titre: 'Passage secret', texte: 'Un boyau de terre file sous les racines.',
    actions: [{ label: 'Le suivre', auto: E('Il ressort loin devant.', { skip: 2, go: true }) }] },
  sanglierGeant: { chemin: 'sousbois', contenu: 'monstre', dessin: 'sanglier', titre: 'Grand sanglier', texte: 'Une bête énorme, couverte de cicatrices.',
    actions: combat('le grand sanglier', 3, 3) },
  cascade: { chemin: 'ruisseau', contenu: 'tresor', dessin: 'cascade', titre: 'Derrière la cascade', texte: 'Une niche sèche derrière le rideau d’eau.',
    actions: [{ label: 'Fouiller la niche', auto: E('Une bourse et une fiole d’huile.', { or: 4, gain: 'torche', go: true }) }] },
  ossuaire: { chemin: 'grotte', contenu: 'reste', dessin: 'squelette', titre: 'Ossuaire', texte: 'Des os rangés en piles. L’un d’eux bouge.',
    actions: [...combat('le squelette', 2, 2, false),
      { label: 'Jouer de la flûte', need: 'flute', auto: E('Les os se rendorment.', { go: true }) }] },
  pommier: { chemin: 'clairiere', contenu: 'soin', dessin: 'pommier', titre: 'Pommier sauvage', texte: 'Des pommes rouges au milieu de nulle part.',
    actions: [
      { label: 'Manger', auto: E('Sucrées.', { pv: 2, go: true }) },
      { label: 'Secouer l’arbre', table: [
        E('Une branche te tombe dessus.', { pv: -2, go: true }), E('Des pommes.', { pv: 2, go: true }),
        E('Des pommes et un nid de pie.', { pv: 2, or: 2, go: true }), E('Une pomme d’or ?', { or: 6, go: true }) ] }] },
  potager: { chemin: 'clairiere', contenu: 'tresor', dessin: 'potager', titre: 'Jardin oublié', texte: 'Un potager redevenu sauvage. Des simples, des ruches.',
    actions: [{ label: 'Cueillir', auto: E('Des herbes et du miel.', { gain: ['potion', 'miel'], go: true }) }] },
  tisserande: { noire: true, chemin: 'sousbois', contenu: 'pnj', dessin: 'araignee', titre: 'La tisserande', texte: 'Une araignée géante parle doucement. « Une histoire, ou ta vie. »',
    actions: [
      { label: 'Raconter une histoire', table: [
        E('Elle s’ennuie.', { pv: -4, go: true }), E('Elle bâille, te laisse.', { go: true }),
        E('Elle rit : un fil d’argent.', { or: 5, go: true }), E('Elle t’offre une corde de soie.', { gain: 'corde', or: 3, go: true }) ] },
      { label: 'Jouer de la flûte', need: 'flute', auto: E('Elle s’endort.', { go: true }) }] },
  sentinelle: { chemin: 'clairiere', contenu: 'monstre', dessin: 'epouvantail', titre: 'Épouvantail vivant', texte: 'Il tourne la tête vers toi. Puis le reste.',
    actions: [
      { label: 'Brûler (huile)', use: 'torche', auto: E('Il flambe comme une torche.', { go: true }) },
      ...combat('l’épouvantail', 2, 1, false)] },
  feuFollet: { noire: true, chemin: 'marais', contenu: 'piege', dessin: 'feuxFollets', titre: 'Feux follets', texte: 'Des flammes bleues flottent sur l’eau et t’attirent.',
    actions: [
      { label: 'Les suivre', table: [
        E('Ils te noient presque.', { pv: -4, go: true }), E('Tu t’égares.', { torche: -3, go: true }),
        E('Ils te guident !', { skip: 1, go: true }), E('Ils te guident !', { skip: 2, go: true }) ] },
      { label: 'Fermer les yeux et avancer', auto: E('Lent, mais sûr.', { torche: -2, go: true }) }] },
  hutte: { chemin: 'sousbois', contenu: 'soin', dessin: 'hutte', titre: 'Hutte de branches', texte: 'Un abri de branchages, sec et caché.',
    actions: [{ label: 'S’y abriter', auto: E('Tu te reposes au sec.', { pv: 3, go: true }) }] },
  cristaux: { chemin: 'grotte', contenu: 'tresor', dessin: 'cristaux', titre: 'Grotte de cristaux', texte: 'Des cristaux clairs, qui renvoient ta flamme.',
    actions: [
      { label: 'Détacher un cristal (hachette)', need: 'hachette', auto: E('Il vaut cher.', { or: 6, go: true }) },
      { label: 'Le casser à la main', table: [
        E('Il t’entaille.', { pv: -2, go: true }), E('Il s’effrite.', { go: true }),
        E('Un éclat.', { or: 3, go: true }), E('Un beau morceau.', { or: 5, go: true }) ] }] },

  // — carte boss —
  coeur: { noire: true, chemin: 'arbre', contenu: 'boss', dessin: 'grandChene', titre: 'Cœur de la forêt', texte: 'Un chêne immense. Son écorce s’ouvre comme une porte.',
    actions: [{ label: 'Entrer', auto: E('L’écorce se referme derrière toi.', { flip: true }) }] },
  ancien: { noire: true, chemin: 'clairiere', contenu: 'boss', dessin: 'ancien', titre: 'L’Ancien', texte: 'L’arbre se lève. Ses yeux sont deux nœuds de braise.', bossPv: 3,
    actions: [
      { label: 'Frapper', table: [
        E('Une branche te fauche.', { pv: -3 }), E('Écorce trop dure.', { pv: -1 }),
        E('L’écorce éclate.', { boss: -1 }), E('Au cœur !', { boss: -2 }) ] },
      { label: 'Frapper (hachette)', need: 'hachette', table: [
        E('Une branche te fauche.', { pv: -3 }), E('L’écorce éclate.', { pv: -1, boss: -1 }),
        E('L’écorce éclate.', { boss: -1 }), E('Au cœur !', { boss: -2 }) ] },
      { label: 'Jouer de la flûte', need: 'flute', table: [
        E('Il t’écrase de colère.', { pv: -3 }), E('Il hésite.', { bonus: 1 }),
        E('Il s’apaise un peu.', { boss: -1 }), E('Il s’endort.', { boss: -3 }) ] },
      { label: 'Esquiver, observer', table: [
        E('Trop lent.', { pv: -3 }), E('De justesse.', { pv: -1 }),
        E('Tu vois sa faille.', { bonus: 1 }), E('Tu vois sa faille.', { bonus: 2 }) ] }] },
};
for (const [id, f] of Object.entries(FACES)) f.id = id;

// ───────────── Les 52 cartes ─────────────
const RECTOS = {
  sentier: 3, virage: 3, fourche: 3, croisee: 2,
  ...Object.fromEntries(('ronces ruisseau tronc ravin grotte marais cabane menhirs arbreCreux loup sanglier ours toile machoire ' +
    'fosse champignons source bucheron chasseur corbeaux nid ruche puits lanterne epouvantail brume eboulis cerf renard ' +
    'carriole campement voyageur vieille panneau racines orage braconnier ruines hibou terrier').split(' ').map(k => [k, 1])),
};
const VERSOS = Object.fromEntries(('tresor taniere cabaneInt sorciere fees dameBlanche cerfBlanc cercleChampi ombreBois autelMousse ' +
  'puitsEtoiles lutins troll serpent frelons meute brigands chouette sanctuaire sourceChaude herboriste colporteur moulin tour ' +
  'tumulus barque clairiereLune statueMousse pierreRunique nidAigle cellier charbonnier chapelle mare enfant armure saule sables ' +
  'trappeur lucioles passage sanglierGeant cascade ossuaire pommier potager tisserande sentinelle feuFollet hutte cristaux')
  .split(' ').map(k => [k, 1]));
const etale = o => Object.entries(o).flatMap(([k, n]) => Array(n).fill(k));
function melange(a, seed) {
  let x = seed;
  const r = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const rectos = etale(RECTOS), versos = melange(etale(VERSOS), 31);
if (rectos.length !== 51 || versos.length !== 51) console.warn('Deck forêt : il faut 51 + 1 cartes', rectos.length, versos.length);
for (const k of [...rectos, ...versos]) if (!FACES[k]) console.warn('Face manquante', k);

export const CARTES = rectos.map((r, i) => ({ num: i + 1, recto: r, verso: versos[i] }));
export const BOSS = { num: 52, recto: 'coeur', verso: 'ancien', boss: true };
export const DECK = [...CARTES, BOSS];

export const REGLES = {
  pv: 7, pvMax: 10, torche: 10, torcheMax: 12, or: 0,
  objets: { potion: 1, torche: 1 },
  longueur: 20, potionSoin: 4, torcheRecharge: 6,
  noir: -1, noirPv: 1, usureTorche: 1,
  bossNom: 'L’Ancien', lumiere: 'lanterne',
};
