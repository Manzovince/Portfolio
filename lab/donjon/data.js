// Deck « Donjon » — 52 cartes, chaque carte a un RECTO et un VERSO (deux lieux).
// On pioche les cartes côté recto. Certains résultats retournent la carte (flip) :
// on découvre alors le verso, qui n'a pas forcément de lien avec le recto.
//
// Une face = un lieu vu à la 1re personne : chemin (forme) + contenu + actions.
// Une action a soit `auto` (pas de jet), soit `table` = 4 résultats du d6 : [ 1 , 2-3 , 4-5 , 6 ]
// Résultat E(texte, effets) :
//   go:true → carte suivante · flip:true → retourner la carte · sinon on reste
//   pv, torche, or : variation · gain : objet(s) · bonus : +N au prochain jet
//   boss : dégâts au boss · skip : défausse N cartes
// Options d'action : once (une fois par face), use (objet consommé), need (objet requis, gardé), prix (or requis)

export const NOM = 'Donjon';
export const E = (t, o = {}) => ({ t, ...o });

export const CHEMINS = {
  couloir: 'Couloir', virageG: 'Virage', virageD: 'Virage', te: 'Embranchement', carrefour: 'Carrefour',
  porte: 'Porte', verrou: 'Serrure', herse: 'Herse', salle: 'Salle', gouffre: 'Gouffre', puits: 'Puits',
  impasse: 'Cul-de-sac', escalier: 'Escalier', eau: 'Eau',
};
export const CONTENUS = {
  vide: '', monstre: 'Monstre', piege: 'Piège', tresor: 'Trésor', soin: 'Repos',
  pnj: 'Personnage', enigme: 'Énigme', boss: 'Boss', reste: 'Restes',
};
export const OBJETS = {
  potion: { nom: 'Potion', aide: '+4 PV', abrev: 'pot', val: 3 },
  torche: { nom: 'Torche', aide: '+6 lumière', abrev: 'tor', val: 2.2 },
  cle: { nom: 'Clé', aide: 'ouvre une serrure', abrev: 'clé', val: 1.6 },
  corde: { nom: 'Corde', aide: 'gouffres et puits', abrev: 'cor', val: 1.4 },
  crochets: { nom: 'Crochets', aide: 'serrures (gardés)', abrev: 'cro', val: 1.8 },
  pied: { nom: 'Pied-de-biche', aide: 'forcer (gardé)', abrev: 'pied', val: 1.6 },
  amulette: { nom: 'Amulette', aide: 'magie et morts', abrev: 'am', val: 2.2 },
};

// Sac : grille de 5 colonnes × 4 lignes. Chaque objet a une forme ([ligne, colonne]) à y dessiner.
export const SAC = { cols: 5, lignes: 4 };
export const FORMES = {
  potion: [[0, 0], [1, 0]],                       // 2 cases
  torche: [[0, 0], [1, 0], [2, 0]],               // 3 cases en ligne
  cle: [[0, 0], [0, 1], [1, 0]],                  // petit L
  corde: [[0, 0], [0, 1], [1, 0], [1, 1]],        // carré
  crochets: [[0, 0], [0, 1]],                     // 2 cases
  pied: [[0, 0], [1, 0], [2, 0], [2, 1]],         // grand L
  amulette: [[0, 0]],                             // 1 case
};

const avancer = { label: 'Avancer', auto: E('Tu avances.', { go: true }) };
const passer = { label: 'Passer', auto: E('Tu passes ton chemin.', { go: true }) };
const detour = { label: 'Faire un détour', auto: E('Long détour : la torche s’use.', { torche: -2, go: true }) };

function combat(nom, f, butin) {
  return [
    { label: 'Attaquer', table: [
      E(`Le ${nom} te blesse gravement.`, { pv: -(f + 1) }),
      E('Échange de coups.', { pv: -f }),
      E(`Tu abats le ${nom}.`, { pv: f >= 3 ? -1 : 0, or: butin, go: true }),
      E(`Coup parfait.`, { or: butin + 2, go: true }),
    ] },
    { label: 'Fuir', table: [
      E('Il te rattrape.', { pv: -(f + 1), go: true }),
      E('Tu fuis, blessé.', { pv: -f, go: true }),
      E('Tu le sèmes.', { go: true }),
      E('Tu le sèmes.', { go: true }),
    ] },
    { label: 'Se cacher', table: [
      E('Repéré !', { pv: -f }),
      E('Il cherche… tu restes figé.'),
      E('Il passe sans te voir.', { go: true }),
      E('Il passe ; tu lui fais les poches.', { or: 2, go: true }),
    ] },
  ];
}

// ───────────── Faces ─────────────
export const FACES = {
  // — lieux « de surface » (surtout au recto) —
  // — couloirs simples : les seules faces répétées. Des choix de direction, peu de dés. —
  couloir: { chemin: 'couloir', contenu: 'vide', titre: 'Couloir', texte: 'Le couloir file droit dans le noir.',
    actions: [avancer,
      { label: 'Avancer à pas lents', auto: E('Prudent, tu ménages ta flamme… et tes nerfs.', { torche: -1, bonus: 1, go: true }) },
      { label: 'Fouiller les murs', once: true, table: [
        E('Une dalle s’enfonce : fléchettes.', { pv: -2 }), E('Rien.'),
        E('Une pierre pivote…', { flip: true }), E('Une pierre pivote, des pièces tombent.', { or: 2, flip: true }) ] }] },

  virage: { chemin: 'virageG', contenu: 'vide', titre: 'Virage', texte: 'Le passage tourne à gauche. Une fissure continue tout droit.',
    actions: [
      { label: 'Suivre le virage', auto: E('Tu tournes.', { go: true }) },
      { label: 'Se glisser dans la fissure', table: [
        E('Coincé, tu t’écorches.', { pv: -2, go: true }), E('Étroit, mais ça passe.', { go: true }),
        E('Un raccourci.', { skip: 1, go: true }), E('Un raccourci.', { skip: 1, go: true }) ] }] },

  te: { chemin: 'te', contenu: 'vide', titre: 'Embranchement', texte: 'Un mur. À gauche, un courant d’air. À droite, le silence.',
    actions: [
      { label: 'À gauche', auto: E('Le courant d’air te guide.', { torche: -1, skip: 1, go: true }) },
      { label: 'À droite', auto: E('Un passage tranquille.', { go: true }) },
      { label: 'Sonder le mur', once: true, table: [
        E('Tu te blesses la main.', { pv: -1 }), E('Plein.'),
        E('Creux !', { flip: true }), E('Creux !', { flip: true }) ] }] },

  carrefour: { chemin: 'carrefour', contenu: 'vide', titre: 'Carrefour', texte: 'Quatre voies. Une brise vient de devant.',
    actions: [
      { label: 'Tout droit', auto: E('Tu suis la brise.', { go: true }) },
      { label: 'À gauche', auto: E('Une voie longue, mais tu ramasses du bois.', { torche: 1, go: true }) },
      { label: 'À droite', table: [
        E('Une meute de rats.', { pv: -3, go: true }), E('Rien de notable.', { go: true }),
        E('Une petite cache.', { or: 4, go: true }), E('Un trésor oublié.', { or: 5, gain: 'potion', go: true }) ] }] },

  traces: { chemin: 'virageD', contenu: 'vide', titre: 'Traces', texte: 'Des griffures au sol, qui tournent à droite.',
    actions: [avancer,
      { label: 'Suivre les traces', once: true, table: [
        E('Un nid. Morsures.', { pv: -2 }), E('Elles se perdent.'),
        E('Elles mènent derrière une tenture…', { flip: true }), E('Une cachette : une potion.', { gain: 'potion', go: true }) ] }] },

  porte: { chemin: 'porte', contenu: 'vide', titre: 'Porte', texte: 'Une porte épaisse, sans serrure.',
    actions: [
      { label: 'Ouvrir', table: [
        E('Une lame dans le chambranle.', { pv: -2 }), E('Coincée.'),
        E('Elle s’ouvre.', { flip: true }), E('Elle s’ouvre en silence.', { bonus: 1, flip: true }) ] },
      { label: 'Enfoncer', table: [
        E('Ton épaule craque.', { pv: -2 }), E('Elle tient bon.', { pv: -1 }),
        E('Elle vole en éclats.', { flip: true }), E('Elle vole en éclats.', { flip: true }) ] },
      detour] },

  verrou: { chemin: 'verrou', contenu: 'vide', titre: 'Serrure', texte: 'Une lourde porte verrouillée.',
    actions: [
      { label: 'Utiliser la clé', use: 'cle', auto: E('Clic. Une bourse sur le seuil.', { or: 4, flip: true }) },
      { label: 'Crocheter (crochets)', need: 'crochets', auto: E('Clic, sans un bruit.', { flip: true }) },
      { label: 'Crocheter', table: [
        E('L’outil casse et t’entaille.', { pv: -1, torche: -1 }), E('Pas encore…', { torche: -1 }),
        E('Clic !', { flip: true }), E('Clic ! Des pièces derrière.', { or: 3, flip: true }) ] },
      detour] },

  herse: { chemin: 'herse', contenu: 'vide', titre: 'Herse', texte: 'Une grille de fer barre le passage.',
    actions: [
      { label: 'Soulever', table: [
        E('Elle retombe sur ta main.', { pv: -3 }), E('Trop lourde.', { pv: -1 }),
        E('Tu passes de justesse.', { go: true }), E('Tu passes.', { go: true }) ] },
      { label: 'Chercher le levier', once: true, table: [
        E('Mauvais levier : un piège.', { pv: -2 }), E('Introuvable.', { torche: -1 }),
        E('Un pan de mur bascule…', { flip: true }), E('La herse remonte.', { or: 3, go: true }) ] },
      detour] },

  impasse: { chemin: 'impasse', contenu: 'vide', titre: 'Cul-de-sac', texte: 'Un mur. Pourtant l’air circule.',
    actions: [
      { label: 'Chercher un passage', once: true, table: [
        E('Une pierre te tombe sur le pied.', { pv: -2 }), E('Rien. Il faudra faire demi-tour.'),
        E('Un mur pivotant !', { flip: true }), E('Un mur pivotant, et une cache.', { or: 3, flip: true }) ] },
      detour] },

  puits: { chemin: 'puits', contenu: 'vide', titre: 'Puits', texte: 'Un trou dans le sol. On devine un niveau en dessous.',
    actions: [
      { label: 'Descendre à la corde', use: 'corde', auto: E('Tu descends en douceur.', { flip: true }) },
      { label: 'Sauter dedans', table: [
        E('La chute est terrible.', { pv: -3, flip: true }), E('Tu te tords la cheville.', { pv: -2, flip: true }),
        E('Roulade.', { pv: -1, flip: true }), E('Tu atterris dans du foin.', { flip: true }) ] },
      { label: 'Contourner', auto: E('Tu longes le bord.', { go: true }) }] },

  escalier: { chemin: 'escalier', contenu: 'vide', titre: 'Escalier', texte: 'Des marches montent dans la roche.',
    actions: [
      { label: 'Monter', table: [
        E('Une marche cède.', { pv: -2, go: true }), E('Tu montes.', { go: true }),
        E('Il mène loin.', { skip: 1, go: true }), E('Il mène loin.', { skip: 1, bonus: 1, go: true }) ] },
      { label: 'Explorer le palier', once: true, table: [
        E('Des rats !', { pv: -1 }), E('Rien.'),
        E('Une porte dérobée…', { flip: true }), E('Une torche oubliée.', { gain: 'torche' }) ] }] },

  gouffre: { chemin: 'gouffre', contenu: 'vide', titre: 'Passerelle', texte: 'Une planche au-dessus du vide.',
    actions: [
      { label: 'Traverser', table: [
        E('Elle craque.', { pv: -3, go: true }), E('Tu glisses.', { pv: -1, go: true }),
        E('Tu passes.', { go: true }), E('Tu passes sans trembler.', { go: true }) ] },
      { label: 'Assurer à la corde', use: 'corde', auto: E('Tu passes en sécurité.', { go: true }) },
      { label: 'Sauter', table: [
        E('Trop court !', { pv: -4, go: true }), E('Mauvaise réception.', { pv: -2, go: true }),
        E('Ça passe.', { go: true }), E('Avec panache.', { bonus: 1, go: true }) ] }] },

  gobelin: { chemin: 'salle', contenu: 'monstre', dessin: 'gobelin', titre: 'Gobelin', texte: 'Un gobelin maigre, dague en main.',
    actions: combat('gobelin', 1, 2) },
  squelette: { chemin: 'couloir', contenu: 'monstre', dessin: 'squelette', titre: 'Squelette', texte: 'Des os s’assemblent en claquant.',
    actions: combat('squelette', 2, 3) },
  ogre: { chemin: 'salle', contenu: 'monstre', dessin: 'ogre', titre: 'Ogre', texte: 'Un ogre ronfle. Un œil s’ouvre.',
    actions: [...combat('ogre', 3, 6), { label: 'Payer le passage', prix: 5, auto: E('Il empoche et s’écarte.', { or: -5, go: true }) }] },
  araignee: { chemin: 'couloir', contenu: 'monstre', dessin: 'araignee', titre: 'Toiles', texte: 'Des toiles épaisses. Quelque chose bouge.',
    actions: [
      { label: 'Brûler les toiles', auto: E('Elles flambent.', { torche: -2, go: true }) },
      { label: 'Trancher', table: [
        E('Morsure venimeuse.', { pv: -3 }), E('Tu t’empêtres.', { pv: -1 }),
        E('Tu passes.', { go: true }), E('Un cocon plein d’or.', { or: 4, go: true }) ] }] },

  dalles: { chemin: 'couloir', contenu: 'piege', dessin: 'dalles', titre: 'Dalles', texte: 'Certaines dalles sont trop propres.',
    actions: [
      { label: 'Désamorcer', table: [
        E('Les piques jaillissent.', { pv: -3, go: true }), E('Tu en déclenches une.', { pv: -1, go: true }),
        E('Bloqué.', { go: true }), E('Bloqué ; tu récupères des pièces.', { or: 3, go: true }) ] },
      { label: 'Sauter par-dessus', table: [
        E('Mauvaise réception.', { pv: -2, go: true }), E('Tu glisses.', { pv: -1, go: true }),
        E('Parfait.', { go: true }), E('Parfait.', { go: true }) ] },
      detour] },

  coffre: { chemin: 'salle', contenu: 'tresor', dessin: 'coffre', titre: 'Coffre', texte: 'Un coffre bardé de fer.',
    actions: [
      { label: 'Ouvrir', table: [
        E('Une aiguille empoisonnée.', { pv: -3, go: true }), E('Vide.', { go: true }),
        E('De l’or.', { or: 5, go: true }), E('Or et potion.', { or: 6, gain: 'potion', go: true }) ] },
      { label: 'Examiner', table: [
        E('Il mord.', { pv: -1, go: true }), E('Un peu d’or.', { or: 2, go: true }),
        E('Un double fond, qui donne sur…', { flip: true }), E('Clé et or.', { or: 3, gain: 'cle', go: true }) ] },
      passer] },

  fontaine: { chemin: 'salle', contenu: 'soin', dessin: 'fontaine', titre: 'Fontaine', texte: 'Une eau claire, qui luit faiblement.',
    actions: [
      { label: 'Boire', table: [
        E('Eau croupie.', { pv: -2, go: true }), E('Fraîche.', { pv: 1, go: true }),
        E('Revigorante.', { pv: 3, go: true }), E('Miraculeuse.', { pv: 5, go: true }) ] },
      { label: 'Remplir une fiole', table: [
        E('La fiole se brise.', { go: true }), E('L’eau perd son éclat.', { go: true }),
        E('Une potion.', { gain: 'potion', go: true }), E('Une potion.', { gain: 'potion', pv: 2, go: true }) ] },
      { label: 'Regarder au fond', once: true, table: [
        E('Quelque chose te pince.', { pv: -1 }), E('Ton reflet.'),
        E('Un passage noyé…', { flip: true }), E('Des pièces, et un passage.', { or: 2, flip: true }) ] }] },

  autel: { chemin: 'salle', contenu: 'soin', dessin: 'autel', titre: 'Autel', texte: 'Un autel couvert de cire.',
    actions: [
      { label: 'Prier', table: [
        E('La statue désapprouve.', { pv: -2, go: true }), E('Rien.', { go: true }),
        E('Une chaleur t’envahit.', { pv: 2, go: true }), E('Béni.', { pv: 4, bonus: 1, go: true }) ] },
      { label: 'Offrande', prix: 3, auto: E('Les bougies s’allument seules.', { or: -3, pv: 3, torche: 3, go: true }) },
      { label: 'Pousser l’autel', once: true, table: [
        E('Il t’écrase la main.', { pv: -2 }), E('Il ne bouge pas.'),
        E('Un escalier caché…', { flip: true }), E('Un escalier caché…', { flip: true, bonus: 1 }) ] }] },

  marchand: { chemin: 'salle', contenu: 'pnj', dessin: 'marchand', titre: 'Marchand', texte: '« On achète ? »',
    actions: [
      { label: 'Potion', prix: 5, auto: E('Une potion.', { or: -5, gain: 'potion' }) },
      { label: 'Torche', prix: 3, auto: E('Une torche.', { or: -3, gain: 'torche' }) },
      { label: 'Clé', prix: 4, auto: E('Une clé.', { or: -4, gain: 'cle' }) },
      { label: 'Corde', prix: 3, auto: E('Une corde.', { or: -3, gain: 'corde' }) },
      { label: 'Partir', auto: E('« Bonne route… »', { go: true }) }] },

  cadavre: { chemin: 'couloir', contenu: 'reste', dessin: 'cadavre', titre: 'Aventurier', texte: 'Un squelette en armure, adossé au mur.',
    actions: [
      { label: 'Fouiller le corps', table: [
        E('Des rats en sortent.', { pv: -2, go: true }), E('Quelques pièces.', { or: 2, go: true }),
        E('Une clé.', { gain: 'cle', go: true }), E('Corde et potion.', { gain: ['corde', 'potion'], go: true }) ] },
      passer] },

  runes: { chemin: 'impasse', contenu: 'enigme', dessin: 'runes', titre: 'Runes', texte: 'Des runes pulsent sur le mur du fond.',
    actions: [
      { label: 'Déchiffrer', table: [
        E('Une malédiction.', { pv: -2, go: true }), E('Incompréhensible.', { go: true }),
        E('Une bénédiction de lumière.', { torche: 3, bonus: 1, go: true }), E('Une carte du donjon.', { skip: 2, go: true }) ] },
      { label: 'Toucher', table: [
        E('Brûlure.', { pv: -3 }), E('Rien.'),
        E('Le mur se dissout…', { flip: true }), E('Le mur se dissout…', { flip: true, bonus: 1 }) ] },
      passer] },

  // — lieux « cachés » (surtout au verso) —
  tresor: { chemin: 'salle', contenu: 'tresor', dessin: 'tresor', titre: 'Salle au trésor', texte: 'Des pièces partout.',
    actions: [
      { label: 'Ramasser', table: [
        E('Un piège à fosse.', { pv: -2, or: 3, go: true }), E('Une poignée.', { or: 3, go: true }),
        E('Les poches pleines.', { or: 5, go: true }), E('Une fortune.', { or: 8, go: true }) ] },
      { label: 'Prendre et filer', auto: E('Une poignée, vite.', { or: 2, go: true }) }] },

  secret: { chemin: 'couloir', contenu: 'vide', titre: 'Passage secret', texte: 'Un boyau étroit, poussiéreux.',
    actions: [
      { label: 'Le suivre', auto: E('Il coupe à travers le donjon.', { skip: 1, go: true }) },
      { label: 'Fouiller', once: true, table: [
        E('Un éboulis.', { pv: -1 }), E('Rien.'),
        E('Une torche.', { gain: 'torche' }), E('Une clé.', { gain: 'cle' }) ] }] },

  rats: { chemin: 'couloir', contenu: 'monstre', dessin: 'rats', titre: 'Rats', texte: 'Des dizaines d’yeux rouges.',
    actions: combat('rat géant', 1, 0) },
  mimique: { chemin: 'salle', contenu: 'monstre', dessin: 'coffre', titre: 'Mimique', texte: 'Le coffre a des dents.',
    actions: combat('mimique', 2, 5).slice(0, 2) },
  orque: { chemin: 'salle', contenu: 'monstre', dessin: 'ogre', titre: 'Orque', texte: 'Un garde orque, hache levée.',
    actions: combat('orque', 2, 4) },
  spectre: { noire: true, chemin: 'couloir', contenu: 'monstre', dessin: 'spectre', titre: 'Spectre', texte: 'Une forme pâle traverse les murs.',
    actions: [
      { label: 'Brandir la torche', auto: E('Il recule devant la flamme.', { torche: -3, go: true }) },
      { label: 'Passer au travers', table: [
        E('Un froid mortel.', { pv: -3, go: true }), E('Ton cœur gèle.', { pv: -2, go: true }),
        E('Un frisson.', { pv: -1, go: true }), E('Il t’ignore.', { go: true }) ] }] },

  cachette: { chemin: 'impasse', contenu: 'tresor', dessin: 'sac', titre: 'Cachette', texte: 'Un sac oublié dans une niche.',
    actions: [
      { label: 'Fouiller le sac', table: [
        E('Un serpent.', { pv: -1, go: true }), E('Une torche.', { gain: 'torche', go: true }),
        E('Une potion.', { gain: 'potion', go: true }), E('Potion et clé.', { gain: ['potion', 'cle'], go: true }) ] }] },

  oubliettes: { chemin: 'puits', contenu: 'piege', titre: 'Oubliettes', texte: 'Tu es au fond d’un trou.',
    actions: [
      { label: 'Grimper', table: [
        E('Tu retombes lourdement.', { pv: -2 }), E('Tu glisses.', { pv: -1 }),
        E('Tu t’extirpes.', { go: true }), E('Tu t’extirpes.', { go: true }) ] },
      { label: 'Lancer la corde', use: 'corde', auto: E('Tu sors sans peine.', { go: true }) }] },

  crypte: { chemin: 'salle', contenu: 'monstre', dessin: 'squelette', titre: 'Crypte', texte: 'Un gisant se redresse.',
    actions: combat('mort-vivant', 2, 5) },

  sanctuaire: { chemin: 'salle', contenu: 'soin', dessin: 'feu', titre: 'Sanctuaire', texte: 'Un foyer éteint, une paillasse.',
    actions: [
      { label: 'Se reposer', table: [
        E('Réveillé en sursaut.', { pv: -1, torche: -2, go: true }), E('Sommeil agité.', { pv: 2, torche: -1, go: true }),
        E('Bon repos.', { pv: 3, go: true }), E('Repos parfait, feu ravivé.', { pv: 4, torche: 2, go: true }) ] },
      passer] },

  armurerie: { chemin: 'salle', contenu: 'tresor', dessin: 'armes', titre: 'Armurerie', texte: 'Des râteliers à moitié vides.',
    actions: [
      { label: 'Prendre une lame', auto: E('Bien équilibrée.', { bonus: 2, go: true }) },
      { label: 'Prendre une torche', auto: E('Une torche de rechange.', { gain: 'torche', go: true }) }] },

  eboulement: { chemin: 'couloir', contenu: 'piege', dessin: 'rochers', titre: 'Éboulement', texte: 'Le plafond craque.',
    actions: [
      { label: 'Courir', table: [
        E('Un bloc te percute.', { pv: -3, go: true }), E('Des pierres.', { pv: -1, go: true }),
        E('Tu passes.', { go: true }), E('Tu passes.', { go: true }) ] },
      { label: 'Se protéger', table: [
        E('Enseveli à moitié.', { pv: -2, torche: -2, go: true }), E('Ta torche en souffre.', { torche: -2, go: true }),
        E('Tu attends la fin.', { torche: -1, go: true }), E('Abri parfait.', { go: true }) ] }] },

  bibliotheque: { chemin: 'salle', contenu: 'enigme', dessin: 'livres', titre: 'Bibliothèque', texte: 'Des grimoires moisis.',
    actions: [
      { label: 'Lire', table: [
        E('Tu perds la notion du temps.', { torche: -3, go: true }), E('Rien d’utile.', { go: true }),
        E('Un sort de lumière.', { torche: 3, bonus: 1, go: true }), E('Un plan du donjon.', { skip: 2, go: true }) ] },
      passer] },

  lac: { chemin: 'eau', contenu: 'vide', titre: 'Lac souterrain', texte: 'Une eau noire et immobile.',
    actions: [
      { label: 'Nager', table: [
        E('La torche s’éteint presque.', { pv: -2, torche: -3, go: true }), E('Ta torche grésille.', { torche: -2, go: true }),
        E('Tu traverses.', { go: true }), E('Des pièces au fond.', { or: 3, go: true }) ] },
      { label: 'Longer la rive', auto: E('Long détour.', { torche: -2, go: true }) }] },

  prisonnier: { chemin: 'herse', contenu: 'pnj', dessin: 'prisonnier', titre: 'Prisonnier', texte: '« Sors-moi de là ! »',
    actions: [
      { label: 'Le libérer', table: [
        E('C’était un piège.', { pv: -2, go: true }), E('Il s’enfuit sans un mot.', { go: true }),
        E('Il te donne une clé.', { gain: 'cle', go: true }), E('Il te donne ses affaires.', { gain: ['cle', 'potion'], go: true }) ] },
      passer] },

  statue: { noire: true, chemin: 'salle', contenu: 'monstre', dessin: 'statue', titre: 'Statue', texte: 'La statue tourne la tête.',
    actions: combat('statue', 3, 5).slice(0, 2) },

  miroir: { noire: true, chemin: 'impasse', contenu: 'enigme', dessin: 'miroir', titre: 'Miroir', texte: 'Ton reflet ne bouge pas comme toi.',
    actions: [
      { label: 'Traverser le miroir', auto: E('De l’autre côté…', { flip: true }) },
      { label: 'Le briser', table: [
        E('Sept ans de malheur.', { pv: -2, go: true }), E('Des éclats.', { pv: -1, go: true }),
        E('Un passage derrière.', { go: true }), E('Un passage et des pièces.', { or: 3, go: true }) ] }] },

  // — nouvelles faces (moins de doublons) —
  galerie: { chemin: 'couloir', contenu: 'vide', titre: 'Galerie', texte: 'Des torches murales, presque toutes éteintes.',
    actions: [avancer,
      { label: 'Prendre une torche', once: true, table: [
        E('Elle s’effrite et te brûle.', { pv: -1 }), E('Elle est morte.'),
        E('Elle brûle encore.', { gain: 'torche' }), E('Derrière le support, un levier…', { flip: true }) ] }] },
  boyau: { chemin: 'couloir', contenu: 'vide', titre: 'Boyau', texte: 'Le plafond descend. Il faudra ramper.',
    actions: [
      { label: 'Ramper', table: [
        E('Coincé, tu t’écorches.', { pv: -2, go: true }), E('Lent et pénible.', { torche: -1, go: true }),
        E('Tu passes.', { go: true }), E('Une niche, un trou dans la paroi…', { flip: true }) ] },
      detour] },
  croisee: { chemin: 'carrefour', contenu: 'vide', titre: 'Croisée', texte: 'Des flèches gravées, effacées par le temps.',
    actions: [
      { label: 'Suivre les flèches', table: [
        E('Elles mentaient.', { torche: -3, go: true }), E('Rien de spécial.', { go: true }),
        E('Un raccourci.', { skip: 1, go: true }), E('Une cache sous la dernière flèche.', { or: 4, skip: 1, go: true }) ] },
      { label: 'Au hasard', auto: E('Tu choisis une voie.', { go: true }) }] },
  porteRouillee: { chemin: 'porte', contenu: 'vide', titre: 'Porte rouillée', texte: 'Les gonds sont soudés par la rouille.',
    actions: [
      { label: 'Forcer', table: [
        E('Elle s’abat sur toi.', { pv: -3 }), E('Elle grince sans bouger.', { pv: -1 }),
        E('Elle cède.', { flip: true }), E('Elle cède d’un coup.', { flip: true, bonus: 1 }) ] },
      { label: 'Faire levier', need: 'pied', auto: E('Les gonds sautent.', { flip: true }) },
      { label: 'Huiler les gonds', auto: E('Un peu d’huile de ta torche…', { torche: -2, flip: true }) }] },
  grille: { chemin: 'herse', contenu: 'vide', titre: 'Grille d’égout', texte: 'Une grille, et de l’eau qui coule dessous.',
    actions: [
      { label: 'Passer dessous', table: [
        E('Tu bois la tasse.', { pv: -2, torche: -2, go: true }), E('Trempé.', { torche: -2, go: true }),
        E('Tu passes.', { go: true }), E('L’égout débouche plus loin.', { skip: 1, go: true }) ] },
      detour] },
  kobold: { chemin: 'salle', contenu: 'monstre', dessin: 'gobelin', titre: 'Kobold', texte: 'Petit, rapide, et il a une fronde.',
    actions: combat('kobold', 1, 3) },
  chauvesouris: { chemin: 'couloir', contenu: 'monstre', dessin: 'rats', titre: 'Chauves-souris', texte: 'Un nuage d’ailes s’abat sur ta flamme.',
    actions: [
      { label: 'Courir', table: [
        E('Morsures partout.', { pv: -2, torche: -1, go: true }), E('Ta torche vacille.', { torche: -2, go: true }),
        E('Tu passes.', { go: true }), E('Tu passes.', { go: true }) ] },
      { label: 'Se baisser, attendre', auto: E('Elles finissent par passer.', { torche: -1, go: true }) }] },
  lames: { chemin: 'couloir', contenu: 'piege', dessin: 'dalles', titre: 'Lames', texte: 'Des lames balancent d’un mur à l’autre.',
    actions: [
      { label: 'Foncer', table: [
        E('Tranché.', { pv: -4, go: true }), E('Entaillé.', { pv: -2, go: true }),
        E('Tu passes.', { go: true }), E('Tu passes.', { go: true }) ] },
      { label: 'Compter le rythme', table: [
        E('Mauvais compte.', { pv: -2, go: true }), E('Tu attends longtemps.', { torche: -2, go: true }),
        E('Tu passes.', { go: true }), E('Tu passes, et tu bloques le mécanisme.', { or: 2, go: true }) ] }] },
  fosse: { chemin: 'puits', contenu: 'piege', titre: 'Fosse', texte: 'Le sol s’arrête. Des pieux au fond.',
    actions: [
      { label: 'Sauter', table: [
        E('Tu tombes sur les pieux.', { pv: -4, go: true }), E('Tu te rattrapes au bord.', { pv: -1, go: true }),
        E('Ça passe.', { go: true }), E('Ça passe.', { go: true }) ] },
      { label: 'Descendre dedans', use: 'corde', auto: E('Au fond, un passage…', { flip: true }) },
      detour] },
  pontCorde: { chemin: 'gouffre', contenu: 'vide', titre: 'Planche vermoulue', texte: 'Une vieille planche, rongée par l’humidité.',
    actions: [
      { label: 'Traverser', table: [
        E('Elle se fend sous toi.', { pv: -3, go: true }), E('Elle plie.', { pv: -1, go: true }),
        E('Tu passes.', { go: true }), E('Une corde oubliée de l’autre côté.', { gain: 'corde', go: true }) ] },
      detour] },
  riviere: { chemin: 'eau', contenu: 'vide', titre: 'Rivière', texte: 'Un courant noir traverse la galerie.',
    actions: [
      { label: 'Passer à gué', table: [
        E('Le courant t’emporte.', { pv: -2, torche: -2, skip: 1, go: true }), E('Trempé.', { torche: -2, go: true }),
        E('Tu passes.', { go: true }), E('Des pièces dans le lit.', { or: 3, go: true }) ] },
      { label: 'Se laisser porter', auto: E('Le courant t’emmène loin.', { torche: -3, skip: 2, go: true }) }] },
  puitsVoeux: { chemin: 'salle', contenu: 'enigme', dessin: 'fontaine', titre: 'Puits à vœux', texte: 'Le fond scintille de pièces.',
    actions: [
      { label: 'Jeter une pièce', prix: 1, table: [
        E('Rien. Il a pris ta pièce.', { or: -1, go: true }), E('Un écho.', { or: -1, go: true }),
        E('Un vœu exaucé.', { or: -1, pv: 3, go: true }), E('Le fond s’ouvre…', { or: -1, flip: true }) ] },
      { label: 'Repêcher les pièces', table: [
        E('Malédiction.', { pv: -3, go: true }), E('Trop profond.', { go: true }),
        E('Quelques pièces.', { or: 4, go: true }), E('Une poignée.', { or: 6, go: true }) ] }] },
  salleGardes: { chemin: 'salle', contenu: 'vide', dessin: 'armes', titre: 'Salle des gardes', texte: 'Des tabourets renversés, des râteliers vides.',
    actions: [
      { label: 'Fouiller', table: [
        E('Une alarme sonne.', { pv: -2, go: true }), E('Rien.', { go: true }),
        E('Une clé au crochet.', { gain: 'cle', go: true }), E('Clé et bourse.', { gain: 'cle', or: 3, go: true }) ] },
      passer] },
  goule: { chemin: 'couloir', contenu: 'monstre', dessin: 'spectre', titre: 'Goule', texte: 'Elle mâche quelque chose. Elle s’arrête.',
    actions: combat('goule', 2, 2) },
  troll: { chemin: 'salle', contenu: 'monstre', dessin: 'ogre', titre: 'Troll', texte: 'Énorme, et il se régénère.',
    actions: [...combat('troll', 3, 8).slice(0, 2), { label: 'Lui jeter la torche', use: 'torche', auto: E('Il hurle et s’enfuit.', { go: true }) }] },
  coffret: { chemin: 'impasse', contenu: 'tresor', dessin: 'coffre', titre: 'Coffret', texte: 'Un petit coffret posé dans une niche.',
    actions: [
      { label: 'Ouvrir', table: [
        E('Gaz !', { pv: -2, go: true }), E('Des babioles.', { or: 1, go: true }),
        E('Une potion.', { gain: 'potion', go: true }), E('Une potion et de l’or.', { gain: 'potion', or: 3, go: true }) ] },
      passer] },
  sarcophage: { chemin: 'salle', contenu: 'reste', dessin: 'autel', titre: 'Sarcophage', texte: 'Un couvercle de pierre gravé.',
    actions: [
      { label: 'Ouvrir', table: [
        E('Le mort se réveille.', { pv: -3, go: true }), E('Poussière.', { go: true }),
        E('Des bijoux.', { or: 6, go: true }), E('Une amulette.', { or: 4, bonus: 2, go: true }) ] },
      passer] },
  herboriste: { chemin: 'salle', contenu: 'pnj', dessin: 'marchand', titre: 'Herboriste', texte: '« Des herbes, des onguents. »',
    actions: [
      { label: 'Potion', prix: 4, auto: E('Une potion.', { or: -4, gain: 'potion' }) },
      { label: 'Se faire soigner', prix: 2, auto: E('Elle panse tes plaies.', { or: -2, pv: 2 }) },
      { label: 'Partir', auto: E('Elle retourne à ses herbes.', { go: true }) }] },
  ermite: { chemin: 'impasse', contenu: 'pnj', dessin: 'prisonnier', titre: 'Ermite', texte: 'Un vieil homme assis contre le mur.',
    actions: [
      { label: 'Parler', table: [
        E('Il te vole en partant.', { or: -3, go: true }), E('Il radote.', { go: true }),
        E('Il t’indique le chemin.', { skip: 1, go: true }), E('Il te bénit.', { pv: 2, bonus: 1, go: true }) ] },
      passer] },
  cristaux: { chemin: 'impasse', contenu: 'enigme', dessin: 'runes', titre: 'Cristaux', texte: 'Des cristaux qui luisent faiblement.',
    actions: [
      { label: 'En détacher un', table: [
        E('Il explose.', { pv: -2, go: true }), E('Il s’éteint.', { go: true }),
        E('Il éclaire.', { torche: 4, go: true }), E('Il éclaire, et il vaut cher.', { torche: 4, or: 3, go: true }) ] },
      passer] },
  cuisine: { chemin: 'salle', contenu: 'soin', dessin: 'feu', titre: 'Cuisine', texte: 'Une marmite froide, du pain dur.',
    actions: [
      { label: 'Manger', table: [
        E('Avarié.', { pv: -2, go: true }), E('Ça cale.', { pv: 1, go: true }),
        E('Bon repas.', { pv: 3, go: true }), E('Festin.', { pv: 4, go: true }) ] },
      { label: 'Rallumer le feu', auto: E('Tu ravives ta torche.', { torche: 3, go: true }) }] },
  chapelle: { chemin: 'salle', contenu: 'soin', dessin: 'autel', titre: 'Chapelle', texte: 'Des bancs, un vitrail sans lumière.',
    actions: [
      { label: 'Se recueillir', table: [
        E('Un froid t’envahit.', { pv: -1, go: true }), E('Silence.', { pv: 1, go: true }),
        E('Apaisé.', { pv: 3, go: true }), E('Béni.', { pv: 3, torche: 3, go: true }) ] },
      passer] },
  portail: { chemin: 'impasse', contenu: 'enigme', dessin: 'miroir', titre: 'Portail', noire: true, texte: 'Un cercle de pierre où l’air ondule.',
    actions: [
      { label: 'Entrer', table: [
        E('Tu es recraché, sonné.', { pv: -2, go: true }), E('Tu ressors plus loin.', { skip: 1, go: true }),
        E('Tu ressors bien plus loin.', { skip: 2, go: true }), E('Bien plus loin, et en forme.', { skip: 2, pv: 2, go: true }) ] },
      passer] },

  // — faces uniques : choix sans dé, objets spéciaux (crochets, pied-de-biche, amulette), or, sacrifices —
  serrureRunique: { chemin: 'verrou', contenu: 'enigme', titre: 'Sceau runique', texte: 'Pas de serrure : un sceau qui brille.',
    actions: [
      { label: 'Poser l’amulette', use: 'amulette', auto: E('Le sceau se brise.', { flip: true }) },
      { label: 'Toucher le sceau', table: [
        E('Il te foudroie.', { pv: -3 }), E('Il te repousse.', { pv: -1 }),
        E('Il s’éteint.', { flip: true }), E('Il s’éteint, et t’éclaire.', { torche: 3, flip: true }) ] },
      detour] },
  murmures: { chemin: 'couloir', contenu: 'vide', titre: 'Murmures', texte: 'Des voix chuchotent ton nom.',
    actions: [
      { label: 'Répondre', table: [
        E('Elles hurlent.', { pv: -2, go: true }), E('Elles se taisent.', { go: true }),
        E('Elles te guident.', { skip: 1, go: true }), E('Elles te bénissent.', { bonus: 2, pv: 1, go: true }) ] },
      { label: 'Se boucher les oreilles', auto: E('Tu avances à l’aveugle.', { torche: -1, go: true }) }] },
  fresques: { chemin: 'couloir', contenu: 'enigme', dessin: 'fresques', titre: 'Fresques', texte: 'Des peintures racontent le Gardien.',
    actions: [
      { label: 'Les étudier', auto: E('Tu connais sa faiblesse.', { torche: -1, bonus: 2, go: true }) },
      { label: 'Gratter la dorure', table: [
        E('La fresque saigne.', { pv: -2, go: true }), E('Des écailles de peinture.', { go: true }),
        E('De l’or fin.', { or: 4, go: true }), E('Beaucoup d’or fin.', { or: 7, go: true }) ] },
      avancer] },
  trappe: { chemin: 'couloir', contenu: 'piege', dessin: 'dalles', titre: 'Trappe', texte: 'Une trappe de bois au milieu du passage.',
    actions: [
      { label: 'La soulever au pied-de-biche', need: 'pied', auto: E('Dessous, un passage…', { flip: true }) },
      { label: 'Sauter par-dessus', table: [
        E('Elle s’ouvre sous toi.', { pv: -3, flip: true }), E('Tu trébuches.', { pv: -1, go: true }),
        E('Tu passes.', { go: true }), E('Tu passes.', { go: true }) ] },
      { label: 'Marcher dessus', auto: E('Elle s’ouvre. Tu tombes.', { pv: -2, flip: true }) }] },
  leviers: { chemin: 'impasse', contenu: 'enigme', dessin: 'leviers', titre: 'Trois leviers', texte: 'Un mur nu, trois leviers de fer.',
    actions: [
      { label: 'Levier de gauche', auto: E('Une porte s’ouvre à côté.', { go: true }) },
      { label: 'Levier du milieu', table: [
        E('Une herse tombe, tu es pris.', { pv: -3, go: true }), E('Rien.', { torche: -1, go: true }),
        E('Le mur pivote.', { flip: true }), E('Le mur pivote ; un coffre derrière.', { or: 4, flip: true }) ] },
      { label: 'Levier de droite', auto: E('Le sol bascule : tu glisses loin, durement.', { pv: -2, skip: 2, go: true }) }] },
  pontLevis: { chemin: 'gouffre', contenu: 'vide', titre: 'Planche sur le vide', texte: 'Une planche jetée au-dessus d’un trou.',
    actions: [
      { label: 'Lancer la corde', use: 'corde', auto: E('Tu te hisses de l’autre côté.', { go: true }) },
      { label: 'Sauter', table: [
        E('Dans le vide…', { pv: -4, go: true }), E('Tu t’agrippes.', { pv: -2, go: true }),
        E('Tu atterris.', { go: true }), E('Tu atterris sans un bruit.', { go: true }) ] },
      detour] },
  vase: { chemin: 'couloir', contenu: 'monstre', dessin: 'spectre', titre: 'Vase', texte: 'Une gelée verte remplit le passage.',
    actions: [
      { label: 'La brûler', use: 'torche', auto: E('Elle grésille et fond.', { go: true }) },
      { label: 'Passer au travers', table: [
        E('Elle te ronge.', { pv: -3, go: true }), E('Elle brûle ta peau.', { pv: -2, go: true }),
        E('Tu passes, gluant.', { pv: -1, go: true }), E('Tu passes.', { go: true }) ] },
      detour] },
  mine: { chemin: 'couloir', contenu: 'vide', dessin: 'rochers', titre: 'Mine', texte: 'Des rails, des wagonnets, un filon.',
    actions: [
      { label: 'Creuser au pied-de-biche', need: 'pied', table: [
        E('Un éboulement.', { pv: -2, go: true }), E('Du gravier.', { or: 1, go: true }),
        E('Une pépite.', { or: 5, go: true }), E('Un beau filon.', { or: 8, go: true }) ] },
      { label: 'Prendre une lampe', auto: E('Une lampe de mineur.', { torche: 4, go: true }) },
      { label: 'Monter dans un wagonnet', auto: E('Il dévale la pente !', { pv: -1, skip: 2, go: true }) }] },
  gardeEndormi: { chemin: 'salle', contenu: 'monstre', dessin: 'gobelin', titre: 'Garde endormi', texte: 'Il ronfle, une clé à la ceinture.',
    actions: [
      { label: 'Passer sans bruit', table: [
        E('Il se réveille et frappe.', { pv: -3, go: true }), E('Il ouvre un œil ; tu fuis, griffé.', { pv: -1, go: true }),
        E('Il ne bouge pas.', { go: true }), E('Il ne bouge pas.', { go: true }) ] },
      { label: 'Voler la clé', table: [
        E('Il se réveille et frappe.', { pv: -3, go: true }), E('Il grogne, tu renonces.', { go: true }),
        E('La clé est à toi.', { gain: 'cle', go: true }), E('Clé et crochets.', { gain: ['cle', 'crochets'], go: true }) ] }] },

  forge: { chemin: 'salle', contenu: 'tresor', dessin: 'feu', titre: 'Forge', texte: 'Une enclume, des braises encore chaudes.',
    actions: [
      { label: 'Aiguiser ta lame', prix: 2, auto: E('Elle coupe mieux.', { or: -2, bonus: 2, go: true }) },
      { label: 'Prendre un pied-de-biche', auto: E('Lourd, mais utile.', { gain: 'pied', go: true }) },
      { label: 'Rallumer ta torche', auto: E('Aux braises de la forge.', { torche: 4, go: true }) }] },
  coffreFort: { chemin: 'impasse', contenu: 'tresor', dessin: 'coffre', titre: 'Coffre-fort', texte: 'Scellé dans le mur. Une serrure fine.',
    actions: [
      { label: 'Crocheter', need: 'crochets', auto: E('Il s’ouvre : une fortune.', { or: 9, go: true }) },
      { label: 'Forcer au pied-de-biche', need: 'pied', auto: E('Il cède, à moitié écrasé.', { or: 5, go: true }) },
      { label: 'Ouvrir avec la clé', use: 'cle', auto: E('Il s’ouvre.', { or: 7, go: true }) },
      passer] },
  nain: { chemin: 'salle', contenu: 'pnj', dessin: 'marchand', titre: 'Forgeron nain', texte: '« J’ai des outils. Pas gratuits. »',
    actions: [
      { label: 'Crochets', prix: 4, auto: E('Des crochets fins.', { or: -4, gain: 'crochets' }) },
      { label: 'Pied-de-biche', prix: 3, auto: E('Un pied-de-biche.', { or: -3, gain: 'pied' }) },
      { label: 'Amulette', prix: 6, auto: E('Une amulette gravée.', { or: -6, gain: 'amulette' }) },
      { label: 'Partir', auto: E('Il retourne à son enclume.', { go: true }) }] },
  autelSang: { chemin: 'salle', contenu: 'enigme', dessin: 'autel', titre: 'Autel de sang', noire: true, texte: 'Une coupe vide attend ton sang.',
    actions: [
      { label: 'Verser ton sang', auto: E('Une amulette se forme dans la coupe.', { pv: -3, gain: 'amulette', go: true }) },
      { label: 'Verser un peu', auto: E('La flamme de l’autel ravive la tienne.', { pv: -1, torche: 4, go: true }) },
      passer] },
  cellier: { chemin: 'salle', contenu: 'soin', dessin: 'sac', titre: 'Cellier', texte: 'Des tonneaux, des jarres, des toiles d’araignée.',
    actions: [
      { label: 'Percer un tonneau', table: [
        E('Du vinaigre, et des rats.', { pv: -1, go: true }), E('Du vin. Ça va mieux.', { pv: 1, go: true }),
        E('De l’huile pour ta torche.', { torche: 4, go: true }), E('Une cache de contrebandier.', { or: 6, go: true }) ] },
      { label: 'Manger un morceau', auto: E('Du lard sec.', { pv: 2, torche: -1, go: true }) }] },
  carteMurale: { chemin: 'impasse', contenu: 'enigme', dessin: 'livres', titre: 'Carte murale', texte: 'Le plan du donjon, gravé dans la pierre.',
    actions: [
      { label: 'La mémoriser', auto: E('Tu sais par où couper.', { torche: -2, skip: 2, go: true }) },
      { label: 'Y jeter un œil', auto: E('Un raccourci évident.', { skip: 1, go: true }) }] },
  monteCharge: { chemin: 'puits', contenu: 'vide', titre: 'Monte-charge', texte: 'Une plate-forme de bois, une manivelle.',
    actions: [
      { label: 'Tourner la manivelle', table: [
        E('La corde casse !', { pv: -3, go: true }), E('Ça grince, ça descend.', { go: true }),
        E('Il descend loin.', { skip: 1, go: true }), E('Il descend très loin.', { skip: 2, go: true }) ] },
      { label: 'Bloquer au pied-de-biche', need: 'pied', auto: E('Tu descends en douceur, très loin.', { skip: 2, go: true }) },
      passer] },
  faille: { chemin: 'impasse', contenu: 'vide', titre: 'Faille', texte: 'Une fente dans le sol. De l’air monte d’en bas.',
    actions: [
      { label: 'Descendre à la corde', need: 'corde', auto: E('Une galerie, plus bas…', { flip: true }) },
      { label: 'Désescalader', table: [
        E('Tu glisses.', { pv: -3, flip: true }), E('Les mains en sang.', { pv: -1, flip: true }),
        E('Tu descends.', { flip: true }), E('Tu descends.', { flip: true }) ] },
      detour] },
  idole: { chemin: 'salle', contenu: 'tresor', dessin: 'statue', titre: 'Idole d’or', texte: 'Une idole sur un socle. Trop facile.',
    actions: [
      { label: 'La prendre', table: [
        E('Un rocher roule vers toi !', { pv: -4, or: 8, go: true }), E('Des fléchettes.', { pv: -2, or: 8, go: true }),
        E('Rien ne se passe.', { or: 8, go: true }), E('Rien ne se passe.', { or: 10, go: true }) ] },
      { label: 'L’échanger contre ta bourse', prix: 5, auto: E('Le poids est le même. Rien ne bouge.', { or: 5, go: true }) },
      passer] },
  champignons: { chemin: 'couloir', contenu: 'soin', dessin: 'rochers', titre: 'Champignons', texte: 'Des champignons pâles, partout.',
    actions: [
      { label: 'En manger', table: [
        E('Poison.', { pv: -3, go: true }), E('Nausée.', { pv: -1, go: true }),
        E('Nourrissant.', { pv: 3, go: true }), E('Ils luisent en toi.', { pv: 3, torche: 3, go: true }) ] },
      { label: 'En cueillir pour plus tard', auto: E('De quoi faire une potion.', { torche: -2, gain: 'potion', go: true }) },
      passer] },
  scorpions: { chemin: 'couloir', contenu: 'monstre', dessin: 'rats', titre: 'Scorpions', texte: 'Le sol grouille de scorpions.',
    actions: [
      { label: 'Écraser et foncer', table: [
        E('Piqûres multiples.', { pv: -4, go: true }), E('Une piqûre.', { pv: -2, go: true }),
        E('Tu passes.', { go: true }), E('Tu passes.', { go: true }) ] },
      { label: 'Les chasser avec la flamme', auto: E('Ils fuient la chaleur.', { torche: -3, go: true }) }] },
  ombre: { chemin: 'couloir', contenu: 'monstre', dessin: 'spectre', titre: 'Ombre', noire: true, texte: 'Ton ombre se détache du mur.',
    actions: [
      { label: 'Brandir l’amulette', use: 'amulette', auto: E('Elle se dissout.', { go: true }) },
      { label: 'Raviver la flamme', auto: E('Elle recule, mais boit ta lumière.', { torche: -4, go: true }) },
      { label: 'La combattre', table: [
        E('Elle te traverse.', { pv: -3 }), E('Elle te glace.', { pv: -2 }),
        E('Elle se disperse.', { go: true }), E('Elle se disperse.', { go: true }) ] }] },
  chevalier: { chemin: 'salle', contenu: 'monstre', dessin: 'statue', titre: 'Chevalier noir', noire: true, texte: '« Nul ne passe. »',
    actions: [
      { label: 'Duel', table: [
        E('Sa lame te fend.', { pv: -4 }), E('Il pare et riposte.', { pv: -2 }),
        E('Tu le désarmes.', { go: true, or: 5 }), E('Il s’incline.', { go: true, or: 8 }) ] },
      { label: 'Montrer l’amulette', need: 'amulette', auto: E('Il reconnaît le sceau et s’écarte.', { go: true }) },
      { label: 'Payer un droit de passage', prix: 6, auto: E('Il compte, et s’écarte.', { or: -6, go: true }) }] },
  sphinx: { chemin: 'salle', contenu: 'enigme', dessin: 'statue', titre: 'Sphinx', noire: true, texte: '« Réponds, ou paie. »',
    actions: [
      { label: 'Répondre à l’énigme', table: [
        E('Mauvaise réponse.', { pv: -3, go: true }), E('Presque. Il te laisse passer.', { go: true }),
        E('Juste ! Il t’ouvre un raccourci.', { skip: 2, go: true }), E('Juste ! Il te récompense.', { skip: 2, gain: 'amulette', go: true }) ] },
      { label: 'Payer le tribut', prix: 4, auto: E('Il s’écarte.', { or: -4, go: true }) }] },
  joueur: { chemin: 'salle', contenu: 'pnj', dessin: 'marchand', titre: 'Joueur de dés', texte: '« Une partie ? Mise trois pièces. »',
    actions: [
      { label: 'Miser 3 or', prix: 3, table: [
        E('Perdu.', { or: -3 }), E('Perdu.', { or: -3 }),
        E('Gagné !', { or: 3 }), E('Jackpot !', { or: 9 }) ] },
      { label: 'Partir', auto: E('« Dommage. »', { go: true }) }] },
  laboratoire: { chemin: 'salle', contenu: 'enigme', dessin: 'livres', titre: 'Laboratoire', texte: 'Des fioles de toutes les couleurs.',
    actions: [
      { label: 'Boire une fiole au hasard', table: [
        E('Acide.', { pv: -3, go: true }), E('Rien.', { go: true }),
        E('Revigorant.', { pv: 4, go: true }), E('Tu vois dans le noir.', { torche: 6, go: true }) ] },
      { label: 'Voler une fiole étiquetée', auto: E('« Soin », dit l’étiquette.', { gain: 'potion', go: true }) }] },
  aqueduc: { chemin: 'eau', contenu: 'vide', titre: 'Aqueduc', texte: 'Un canal d’eau claire, une margelle étroite.',
    actions: [
      { label: 'Longer la margelle', auto: E('Lentement.', { torche: -1, go: true }) },
      { label: 'Plonger', table: [
        E('Le courant te cogne.', { pv: -2, torche: -3, go: true }), E('Ta torche s’éteint presque.', { torche: -3, go: true }),
        E('Un passage sous l’eau…', { torche: -1, flip: true }), E('Un passage, et des pièces.', { or: 3, flip: true }) ] }] },
  tombeau: { chemin: 'salle', contenu: 'tresor', dessin: 'autel', titre: 'Tombeau du roi', noire: true, texte: 'Le roi repose sous un dais d’or.',
    actions: [
      { label: 'Apaiser le roi (amulette)', use: 'amulette', auto: E('Il te cède son trésor.', { or: 12, go: true }) },
      { label: 'Piller', table: [
        E('Le roi se lève.', { pv: -4, or: 3, go: true }), E('Une malédiction.', { pv: -2, or: 5, go: true }),
        E('De l’or.', { or: 6, go: true }), E('Beaucoup d’or.', { or: 9, go: true }) ] },
      passer] },
  braises: { chemin: 'salle', contenu: 'piege', dessin: 'feu', titre: 'Salle des braises', texte: 'Le sol est couvert de braises.',
    actions: [
      { label: 'Traverser vite', table: [
        E('Brûlé aux pieds.', { pv: -3, go: true }), E('Ça chauffe.', { pv: -1, go: true }),
        E('Tu passes.', { go: true }), E('Tu passes.', { go: true }) ] },
      { label: 'Rallumer ta torche et faire le tour', auto: E('Long, mais ta flamme est neuve.', { torche: 6, go: true }) }] },
  puitsLumiere: { chemin: 'salle', contenu: 'soin', titre: 'Puits de lumière', texte: 'Un rayon de jour tombe d’une fente.',
    actions: [
      { label: 'Se reposer au soleil', auto: E('Tu reprends des forces.', { pv: 3, go: true }) },
      { label: 'Grimper vers la fente', table: [
        E('Tu retombes.', { pv: -2, go: true }), E('Trop haut.', { go: true }),
        E('Un passage en hauteur.', { skip: 1, go: true }), E('Un passage en hauteur.', { skip: 2, go: true }) ] }] },
  cocon: { chemin: 'couloir', contenu: 'reste', dessin: 'araignee', titre: 'Cocon', texte: 'Un cocon gigote. Quelqu’un est dedans.',
    actions: [
      { label: 'L’ouvrir', table: [
        E('L’araignée revient.', { pv: -3, go: true }), E('Trop tard pour lui.', { or: 2, go: true }),
        E('Il te remercie : des crochets.', { gain: 'crochets', go: true }), E('Il te donne tout.', { gain: ['crochets', 'potion'], go: true }) ] },
      { label: 'Le brûler', use: 'torche', auto: E('Tu passes vite.', { go: true }) },
      passer] },
  trone: { chemin: 'salle', contenu: 'enigme', dessin: 'statue', titre: 'Salle du trône', texte: 'Un trône vide, couvert de poussière.',
    actions: [
      { label: 'S’asseoir', table: [
        E('Des pics jaillissent.', { pv: -3, go: true }), E('Rien.', { go: true }),
        E('Le trône pivote…', { flip: true }), E('Tu te sens roi.', { pv: 3, bonus: 1, go: true }) ] },
      { label: 'Desceller les gemmes', need: 'pied', auto: E('Trois gemmes.', { or: 6, go: true }) },
      passer] },
  cage: { chemin: 'herse', contenu: 'pnj', dessin: 'prisonnier', titre: 'Cage suspendue', texte: 'Un voleur dans une cage. « Aide-moi ! »',
    actions: [
      { label: 'Crocheter la cage', need: 'crochets', auto: E('Libre, il te donne une carte.', { skip: 2, go: true }) },
      { label: 'Forcer les barreaux', table: [
        E('La cage tombe sur toi.', { pv: -3, go: true }), E('Impossible.', { go: true }),
        E('Libre, il te donne ses crochets.', { gain: 'crochets', go: true }), E('Libre ! Crochets et or.', { gain: 'crochets', or: 3, go: true }) ] },
      passer] },

  // — carte du Gardien —
  grandePorte: { noire: true, chemin: 'porte', contenu: 'boss', titre: 'Grande porte', texte: 'Des runes ardentes sur deux battants de pierre.',
    actions: [{ label: 'Pousser', auto: E('Les battants s’ouvrent.', { flip: true }) }] },
  gardien: { noire: true, chemin: 'salle', contenu: 'boss', dessin: 'golem', titre: 'Le Gardien', texte: 'Un golem de pierre se dresse.', bossPv: 3,
    actions: [
      { label: 'Attaquer', table: [
        E('Son poing t’écrase.', { pv: -3 }), E('Tu ricoches.', { pv: -1 }),
        E('Une rune se fissure.', { boss: -1 }), E('Coup au cœur !', { boss: -2 }) ] },
      { label: 'Esquiver, observer', table: [
        E('Trop lent.', { pv: -3 }), E('De justesse.', { pv: -1 }),
        E('Tu vois sa faille.', { bonus: 1 }), E('Tu vois sa faille.', { bonus: 2 }) ] }] },
};
for (const [id, f] of Object.entries(FACES)) f.id = id;

// ───────────── Les 52 cartes ─────────────
// 51 cartes + le Gardien. Les versos sont répartis une fois pour toutes (graine fixe).
// Seuls les couloirs simples se répètent ; toutes les autres faces sont uniques.
const RECTOS = {
  couloir: 3, virage: 3, te: 3, carrefour: 2,
  traces: 1, porte: 1, verrou: 1, herse: 1, impasse: 1, puits: 1, escalier: 1, gouffre: 1, gobelin: 1, squelette: 1,
  ogre: 1, araignee: 1, dalles: 1, coffre: 1, fontaine: 1, autel: 1, marchand: 1, cadavre: 1, runes: 1, galerie: 1,
  boyau: 1, croisee: 1, porteRouillee: 1, grille: 1, kobold: 1, chauvesouris: 1, lames: 1, fosse: 1, pontCorde: 1,
  riviere: 1, puitsVoeux: 1, serrureRunique: 1, murmures: 1, fresques: 1, trappe: 1, leviers: 1, pontLevis: 1,
  vase: 1, mine: 1, gardeEndormi: 1,
};
const VERSOS = Object.fromEntries(('tresor secret rats mimique orque spectre cachette oubliettes crypte sanctuaire armurerie ' +
  'eboulement bibliotheque lac prisonnier statue miroir salleGardes goule troll coffret sarcophage herboriste ermite ' +
  'cristaux cuisine chapelle portail forge coffreFort nain autelSang cellier carteMurale monteCharge faille idole ' +
  'champignons scorpions ombre chevalier sphinx joueur laboratoire aqueduc tombeau braises puitsLumiere cocon trone cage')
  .split(' ').map(k => [k, 1]));
const etale = o => Object.entries(o).flatMap(([k, n]) => Array(n).fill(k));
function melange(a, seed) {
  let x = seed;
  const r = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const rectos = etale(RECTOS), versos = melange(etale(VERSOS), 52);
// pas deux cartes identiques : on échange les versos en double
for (let i = 0; i < versos.length; i++) {
  const vu = j => j !== i && rectos[j] === rectos[i] && versos[j] === versos[i];
  if (!versos.some((_, j) => vu(j))) continue;
  const k = versos.findIndex((v, j) => j !== i && v !== versos[i] && rectos[j] !== rectos[i]);
  [versos[i], versos[k]] = [versos[k], versos[i]];
}
if (rectos.length !== 51 || versos.length !== 51) console.warn('Deck : il faut 51 + 1 cartes', rectos.length, versos.length);

export const CARTES = rectos.map((r, i) => ({ num: i + 1, recto: r, verso: versos[i] }));
export const BOSS = { num: 52, recto: 'grandePorte', verso: 'gardien', boss: true };
export const DECK = [...CARTES, BOSS];

export const REGLES = {
  pv: 8, pvMax: 10, torche: 12, torcheMax: 12, or: 0,
  objets: { potion: 1, torche: 1, cle: 0, corde: 0 },
  longueur: 20,          // cartes piochées avant le Gardien
  potionSoin: 4, torcheRecharge: 6,
  noir: -1,              // malus aux jets quand la torche est éteinte
  noirPv: 1,             // PV perdu en avançant dans le noir
  usureTorche: 1,        // lumière perdue à chaque carte
  bossNom: 'Gardien', lumiere: 'torche',
};
