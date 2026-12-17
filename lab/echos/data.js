// Échos — all game content. Pure data: the app (game.js) and the printable
// version (print.html) both read it.
//
// Scene choice: { t, go | to, if?, dir? }   go = move to a scene, to = open an entry
// Entry:        { t, test?, fx?, then? }    test = { a: attribute, n: successes, ok, ko }
// fx:           air, gain[], lose[], cond['+x'|'-x'], flag[], pflag[], doc, go, goAny[],
//               deposit, win, special
// Conditions (all must hold, "!" negates): item:x  flag:x  pflag:x  doc:x  cond:x
//               mission:M1  anyitem:a,b  docs>=n

export const ATTRS = { souffle: 'Souffle', oeil: 'Œil', main: 'Main', calme: 'Calme' };

export const DEPTHS = {
  1: { name: 'Zone éclairée', m: '0 – 40 m' },
  2: { name: 'Zone crépusculaire', m: '40 – 200 m' },
  3: { name: 'Zone de minuit', m: '200 – 1000 m' },
  4: { name: 'Abysses', m: 'au-delà de 1000 m' },
};

export const DIVERS = [
  { id: 'maia', name: 'Maïa', role: 'Biologiste', a: { souffle: 2, oeil: 3, main: 1, calme: 2 }, air: 12, items: [],
    perk: 'Chaque espèce photographiée lui rend 1 air.' },
  { id: 'tomas', name: 'Tomas', role: 'Soudeur', a: { souffle: 2, oeil: 1, main: 3, calme: 2 }, air: 12, items: ['chalumeau'],
    perk: 'Part avec un chalumeau sous-marin.' },
  { id: 'nour', name: 'Nour', role: 'Apnéiste', a: { souffle: 3, oeil: 2, main: 1, calme: 2 }, air: 15, items: [],
    perk: 'Réserve d’air de 15 au lieu de 12.' },
  { id: 'bastien', name: 'Bastien', role: 'Technicien', a: { souffle: 1, oeil: 2, main: 2, calme: 3 }, air: 12, items: ['badge'],
    perk: 'Part avec son badge d’accès de la station.' },
];

export const ITEMS = {
  fusee: { n: 'Fusée éclairante', d: 'Réussite automatique au prochain test d’Œil.', use: true },
  bouteille: { n: 'Bouteille de secours', d: '+6 air.', use: true },
  trousse: { n: 'Trousse de secours', d: 'Soigne la blessure.', use: true },
  corde: { n: 'Corde', d: 'Permet certaines descentes.' },
  badge: { n: 'Badge d’accès', d: 'Ouvre les portes de la station.' },
  chalumeau: { n: 'Chalumeau', d: 'Découpe l’acier.' },
  antenne: { n: 'Antenne de balise', d: 'Pièce de la balise.', piece: true },
  boitier: { n: 'Boîtier de balise', d: 'Pièce de la balise.', piece: true },
  batterie: { n: 'Batterie', d: 'Alimente la balise ou la cloche.', piece: true },
};

export const CONDS = {
  blesse: { n: 'Blessé', d: '−1 dé à tous les tests.' },
  froid: { n: 'Transi', d: '+1 air par action.' },
};

export const SPECIES = {
  seiche: 'Seiche', tortue: 'Tortue verte', murene: 'Murène léopard', manta: 'Raie manta',
  siphono: 'Siphonophore', eponge: 'Corbeille de Vénus', requin: 'Requin dormeur', chimere: 'Chimère',
  ver: 'Vers géants des sources', holothurie: 'Holothurie nageuse', dumbo: 'Poulpe dumbo', inconnu: 'Forme inconnue',
};

export const PINGS = [
  { s: '◉', t: 'Je suis là' },
  { s: '!', t: 'Danger' },
  { s: '★', t: 'J’ai trouvé' },
  { s: '+', t: 'Besoin d’air' },
  { s: '↓', t: 'Je descends' },
  { s: '↑', t: 'Je remonte' },
  { s: '⌂', t: 'Je vais à la station' },
];

export const INTRO = 'Station Thétis, 80 mètres de fond. Une secousse, le noir, puis l’eau froide. ' +
  'Tu reprends conscience quelque part au-dessus de la station, sans personne autour. ' +
  'Ton sonar marche encore. Les autres sont là, quelque part.';

// rounds: available hours for 1, 2, 3 and 4 divers (tuned with tools/sim.mjs)
export const MISSIONS = {
  M1: { name: 'La balise', rounds: [20, 17, 14, 13],
    brief: 'La balise de détresse de la station a été arrachée en trois morceaux : l’antenne, le boîtier et la batterie. ' +
      'Rapportez-les sur l’établi de la station Thétis, puis assemblez-la et allumez-la avant que les secours ne lèvent le camp.' },
  M2: { name: 'Inventaire', rounds: [20, 16, 14, 13], docs: 5,
    brief: 'Le programme de la station ne survivra que s’il prouve ce qu’il vaut. Photographiez cinq espèces différentes, ' +
      'puis transmettez les images depuis le relais de la station.' },
  M3: { name: 'La cloche', rounds: [12, 14, 15, 17],
    brief: 'La cloche de plongée peut tous vous ramener à la surface, mais elle n’a plus de courant. Trouvez une batterie, ' +
      'branchez-la sur la cloche, puis réunissez-vous tous à la station pour lancer la remontée.' },
};

// Extra air for a lone diver, who has to do everything alone.
export const SOLO_AIR = 8;

export const STARTS = ['S01', 'S02', 'S03', 'S05'];

const LOCAL = [
  { t: 'Recharger ta bouteille au compresseur', to: '06m', if: ['!pflag:compresseur'] },
  { t: 'Fouiller l’armoire', to: '06n', if: ['!flag:armoire'] },
  { t: 'Ressortir', to: '06o' },
];

const MODULE = [
  { t: 'Prendre une bouteille du rack', to: '11d', if: ['!pflag:rack'] },
  { t: 'Débrancher la batterie', to: '11e', if: ['!flag:batterie'] },
  { t: 'Respirer l’air du module', to: '11f', if: ['!pflag:module'] },
  { t: 'Ressortir', to: '11g' },
];

export const SCENES = {
  S01: { name: 'Jardin de corail', depth: 1, art: 'recif',
    t: 'Un lit de sable blanc entre des massifs de corail cerveau. La surface danse à une dizaine de mètres. ' +
      'Des labres viennent nettoyer ton gant comme si rien ne s’était passé.',
    choices: [
      { t: 'Fouiller le sable au pied du grand massif', to: '01a', if: ['!flag:s01'] },
      { t: 'Suivre les labres vers les grandes algues', go: 'S02' },
      { t: 'Longer le récif vers l’herbier qui ondule', go: 'S03' },
      { t: 'Nager vers le bleu, là où le fond disparaît', go: 'S05', dir: 'down' },
    ] },
  S02: { name: 'Forêt de kelp', depth: 1, art: 'kelp',
    t: 'De grandes lanières dorées montent vers la surface comme les colonnes d’une cathédrale. La lumière arrive en rayons hachés. ' +
      'Entre deux tiges, quelque chose change de couleur.',
    choices: [
      { t: 'Approcher la chose qui change de couleur', to: '02a', if: ['!doc:seiche'] },
      { t: 'Tresser des lanières de kelp en corde', to: '02d', if: ['!item:corde'] },
      { t: 'Revenir vers le sable blanc', go: 'S01' },
      { t: 'Suivre la pente vers une longue ombre couchée', go: 'S04', dir: 'down' },
      { t: 'Te laisser porter par le courant qui file vers le large', go: 'S08' },
    ] },
  S03: { name: 'Herbier aux tortues', depth: 1, art: 'herbier',
    t: 'Une prairie de posidonies couchée par la houle. Des tortues broutent, indifférentes. ' +
      'Au loin, une tôle tordue brille dans les herbes : un morceau de la station, arraché.',
    choices: [
      { t: 'Photographier une tortue', to: '03a', if: ['!doc:tortue'] },
      { t: 'Inspecter le morceau de métal', to: '03b', if: ['!flag:s03'] },
      { t: 'Revenir vers le corail', go: 'S01' },
      { t: 'Suivre le sillage des tortues vers le nord', go: 'S04', dir: 'down' },
      { t: 'Descendre vers une arche de roche sombre', go: 'S09', dir: 'down' },
    ] },
  S04: { name: 'Épave du Cormoran', depth: 2, art: 'epave',
    t: 'Un vieux navire de ravitaillement couché sur le flanc, couvert d’anémones. La coque est éventrée. ' +
      'Un câble électrique part de la proue et s’enfonce dans le bleu.',
    extra: [{ if: ['mission:M1', '!flag:antenne'], t: 'Sur le pont, l’antenne de la balise s’est prise dans le gréement, comme un cerf-volant dans un arbre.' }],
    choices: [
      { t: 'Découper le gréement au chalumeau', to: '04c', if: ['mission:M1', '!flag:antenne', 'item:chalumeau'] },
      { t: 'Décrocher l’antenne à la main', to: '04a', if: ['mission:M1', '!flag:antenne', '!item:chalumeau'] },
      { t: 'Entrer dans la coque éventrée', to: '04e' },
      { t: 'Remonter vers les algues', go: 'S02', dir: 'up' },
      { t: 'Remonter vers l’herbier', go: 'S03', dir: 'up' },
      { t: 'Suivre le câble électrique', go: 'S06' },
    ] },
  S05: { name: 'Tombant bleu', depth: 2, art: 'tombant',
    t: 'La falaise plonge à la verticale dans un bleu qui vire au noir. Des gorgones grandes comme des éventails. ' +
      'Une ombre immense passe au-dessus de toi, sans un bruit.',
    extra: [{ if: ['flag:corde05'], t: 'Une corde est amarrée à une grosse gorgone et file vers le bas.' }],
    choices: [
      { t: 'Photographier la grande ombre', to: '05a', if: ['!doc:manta'] },
      { t: 'Descendre le long de la corde en place', go: 'S10', if: ['flag:corde05'], dir: 'down' },
      { t: 'Descendre en rappel avec ta corde', to: '05e', if: ['!flag:corde05', 'item:corde'], dir: 'down' },
      { t: 'Descendre le long de la paroi', to: '05d', if: ['!flag:corde05'], dir: 'down' },
      { t: 'Remonter vers le sable clair', go: 'S01', dir: 'up' },
      { t: 'Suivre la corniche vers des lumières', go: 'S06' },
    ] },
  S06: { name: 'Station Thétis', depth: 2, art: 'station',
    t: 'Trois modules cylindriques sur leurs pieds d’acier, dont un s’est effondré dans un nuage de vase. Les feux de secours clignotent. ' +
      'Sous l’auvent : un établi, la cloche de plongée pendue à son portique, et une porte étanche marquée ACCÈS RÉSERVÉ.',
    extra: [
      { if: ['mission:M1', 'flag:pose_antenne'], t: 'L’antenne est posée sur l’établi.' },
      { if: ['mission:M1', 'flag:pose_boitier'], t: 'Le boîtier est posé sur l’établi.' },
      { if: ['mission:M1', 'flag:pose_batterie'], t: 'La batterie est posée sur l’établi.' },
      { if: ['mission:M3', 'flag:cloche_on'], t: 'La cloche est allumée, son treuil ronronne.' },
      { if: ['flag:porte'], t: 'La porte étanche est ouverte.' },
    ],
    choices: [
      { t: 'Poser tes pièces de balise sur l’établi', to: '06a', if: ['mission:M1', 'anyitem:antenne,boitier,batterie'] },
      { t: 'Assembler la balise et l’allumer', to: '06b', if: ['mission:M1', 'flag:pose_antenne', 'flag:pose_boitier', 'flag:pose_batterie'] },
      { t: 'Brancher la batterie sur la cloche', to: '06e', if: ['mission:M3', 'item:batterie', '!flag:cloche_on'] },
      { t: 'Monter dans la cloche et lancer la remontée', to: '06f', if: ['mission:M3', 'flag:cloche_on'] },
      { t: 'Transmettre tes photos au relais', to: '06h', if: ['mission:M2', 'docs>=5'] },
      { t: 'Entrer dans le local technique', to: '06i', if: ['flag:porte'] },
      { t: 'Ouvrir la porte avec ton badge', to: '06j', if: ['!flag:porte', 'item:badge'] },
      { t: 'Découper la serrure au chalumeau', to: '06j', if: ['!flag:porte', '!item:badge', 'item:chalumeau'] },
      { t: 'Forcer la porte', to: '06k', if: ['!flag:porte', '!item:badge', '!item:chalumeau'] },
      { t: 'Prendre la nacelle qui descend le long du câble', go: 'S11', dir: 'down' },
      { t: 'Suivre le câble jusqu’à l’épave', go: 'S04' },
      { t: 'Rejoindre la corniche du tombant', go: 'S05' },
      { t: 'Nager vers une fissure lumineuse', go: 'S07' },
    ] },
  S07: { name: 'Grotte des miroirs', depth: 2, art: 'grotte',
    t: 'Une cavité dont le plafond est une nappe d’air prisonnière. Vue d’en dessous, elle brille comme du mercure. ' +
      'Au fond, un boyau étroit s’enfonce dans la roche.',
    choices: [
      { t: 'Respirer dans la poche d’air', to: '07a', if: ['!pflag:grotte'] },
      { t: 'Explorer le fond de la grotte', to: '07b', if: ['!flag:s07'] },
      { t: 'Ressortir vers les lumières de la station', go: 'S06' },
      { t: 'T’engager dans le boyau', to: '07e' },
    ] },
  S08: { name: 'Le Tourbillon', depth: 2, art: 'banc',
    t: 'Un banc de sardines tourne en colonne : des millions d’éclats d’argent qui changent de forme à chaque seconde. ' +
      'Le courant tire fort, et pas toujours dans le même sens.',
    choices: [
      { t: 'Traverser le banc', to: '08a' },
      { t: 'Lâcher prise et te laisser emporter', to: '08d' },
      { t: 'Remonter vers la forêt d’algues', go: 'S02', dir: 'up' },
    ] },
  S09: { name: 'Arche de basalte', depth: 2, art: 'arche',
    t: 'Une arche de roche noire, assez large pour laisser passer un camion. Ses colonnes sont hexagonales, comme taillées. ' +
      'De l’autre côté, la pente s’enfonce dans la nuit.',
    choices: [
      { t: 'Examiner les colonnes', to: '09a', if: ['!pflag:fleches'] },
      { t: 'Passer sous l’arche et descendre', go: 'S12', dir: 'down' },
      { t: 'Remonter vers l’herbier', go: 'S03', dir: 'up' },
      { t: 'Entrer dans une fissure qui brille', go: 'S07' },
      { t: 'Aller vers le grondement d’un banc de poissons', go: 'S08' },
    ] },
  S10: { name: 'Canyon des lueurs', depth: 3, art: 'canyon',
    t: 'Plus de soleil. Ta lampe découpe un couloir de roche et, tout autour, des choses s’allument et s’éteignent : ' +
      'bleu, vert, une respiration de lumière. Il fait froid.',
    extra: [{ if: ['mission:M1', '!flag:boitier'], t: 'Le boîtier de la balise est tombé quelque part ici. Avant l’effondrement, il émettait encore.' }],
    choices: [
      { t: 'Suivre une longue guirlande de lumière', to: '10a', if: ['!doc:siphono'] },
      { t: 'Chercher le boîtier de la balise', to: '10d', if: ['mission:M1', '!flag:boitier'] },
      { t: 'Remonter la paroi', go: 'S05', dir: 'up' },
      { t: 'Suivre une lumière fixe, artificielle', go: 'S11' },
      { t: 'Aller vers une masse blanche au fond', go: 'S13' },
      { t: 'Descendre dans la faille où l’eau tremble de chaleur', go: 'S15', dir: 'down' },
    ] },
  S11: { name: 'Module de survie', depth: 3, art: 'module',
    t: 'Un module de secours largué par la station, posé de travers sur un lit de vase. Sa lumière de détresse bat comme un cœur. ' +
      'Par le hublot, tu vois un rack de bouteilles.',
    extra: [{ if: ['!flag:batterie'], t: 'Derrière le hublot, une grosse batterie est encore branchée.' }],
    choices: [
      { t: 'Entrer par le sas', to: '11i', if: ['flag:sas'] },
      { t: 'Ouvrir le sas avec ton badge', to: '11a', if: ['!flag:sas', 'item:badge'] },
      { t: 'Découper le verrou au chalumeau', to: '11a', if: ['!flag:sas', '!item:badge', 'item:chalumeau'] },
      { t: 'Tourner la manivelle de secours', to: '11b', if: ['!flag:sas', '!item:badge', '!item:chalumeau'] },
      { t: 'Prendre la nacelle vers la station', go: 'S06', dir: 'up' },
      { t: 'Retourner au canyon', go: 'S10' },
      { t: 'Suivre la conduite vers un lac qui n’en est pas un', go: 'S14' },
    ] },
  S12: { name: 'Jardin de verre', depth: 3, art: 'eponges',
    t: 'Des éponges translucides, des tubes de dentelle de verre plus hauts que toi. Ta lampe les fait briller. ' +
      'Elles sont fragiles comme un souffle.',
    choices: [
      { t: 'Photographier une éponge de verre', to: '12a', if: ['!doc:eponge'] },
      { t: 'Suivre les flèches gravées', go: 'S11', if: ['pflag:fleches'] },
      { t: 'Remonter vers l’arche', go: 'S09', dir: 'up' },
      { t: 'Aller vers une masse blanche, plus loin', go: 'S13' },
      { t: 'Descendre vers une plaine immense', go: 'S16', dir: 'down' },
    ] },
  S13: { name: 'Carcasse de baleine', depth: 3, art: 'baleine',
    t: 'Le squelette d’une baleine, blanc dans le noir, long comme une maison. Des milliers de petites bêtes s’affairent dessus. ' +
      'Un requin dormeur, lent et gris, tourne autour comme un gardien.',
    extra: [{ if: ['flag:corde13'], t: 'Une corde est amarrée à une vertèbre et file dans le brouillard.' }],
    choices: [
      { t: 'Photographier le requin', to: '13a', if: ['!doc:requin'] },
      { t: 'Fouiller entre les côtes', to: '13d', if: ['!flag:s13'] },
      { t: 'Descendre le long de la corde en place', go: 'S17', if: ['flag:corde13'], dir: 'down' },
      { t: 'Descendre en rappel avec ta corde', to: '13h', if: ['!flag:corde13', 'item:corde'], dir: 'down' },
      { t: 'Descendre la pente de vase vers le noir absolu', to: '13g', if: ['!flag:corde13'], dir: 'down' },
      { t: 'Retourner vers les lueurs du canyon', go: 'S10' },
      { t: 'Aller vers le jardin de verre', go: 'S12' },
    ] },
  S14: { name: 'Lac de saumure', depth: 3, art: 'saumure',
    t: 'Un lac au fond de la mer : une nappe d’eau si salée qu’elle ne se mélange pas au reste. Sa surface ondule comme du mercure. ' +
      'Sur ses bords, des poissons morts, intacts, et des moules qui vivent de ce poison.',
    choices: [
      { t: 'Guetter la silhouette pâle au bord du lac', to: '14a', if: ['!doc:chimere'] },
      { t: 'Traverser au ras de la surface du lac', to: '14d' },
      { t: 'Retourner au module', go: 'S11' },
    ] },
  S15: { name: 'Cheminées noires', depth: 4, art: 'fumeur',
    t: 'Des cheminées crachent une fumée noire et brûlante. Autour, la vie explose : vers rouges dans des tubes blancs, ' +
      'crabes pâles, crevettes aveugles. Il fait chaud ici, presque bon.',
    choices: [
      { t: 'Photographier les vers géants', to: '15a', if: ['!doc:ver'] },
      { t: 'Te réchauffer près d’une cheminée', to: '15d', if: ['cond:froid'] },
      { t: 'Remonter la faille', go: 'S10', dir: 'up' },
      { t: 'Longer le lac de saumure', go: 'S14', dir: 'up' },
      { t: 'Partir vers une plaine semée de galets noirs', go: 'S16' },
    ] },
  S16: { name: 'Plaine des nodules', depth: 4, art: 'plaine',
    t: 'Une plaine sans fin, couverte de galets noirs et ronds. Silence total. Tes traces de palmes resteront là pendant des siècles. ' +
      'Plus loin, deux sillons parallèles dans la vase.',
    choices: [
      { t: 'Suivre les sillons', to: '16a', if: ['!flag:s16'] },
      { t: 'Remonter vers le jardin de verre', go: 'S12', dir: 'up' },
      { t: 'Aller vers des colonnes de fumée', go: 'S15' },
      { t: 'Marcher vers le bord, là où la plaine s’arrête net', go: 'S17' },
    ] },
  S17: { name: 'La Fosse', depth: 4, art: 'fosse',
    t: 'Le bord d’une fosse. En dessous, le noir, sans fond. L’eau est d’un froid qui ne pardonne pas. ' +
      'Devant ta lampe, un poulpe minuscule aux oreilles de dessin animé flotte, paisible.',
    choices: [
      { t: 'Photographier le petit poulpe', to: '17a', if: ['!doc:dumbo'] },
      { t: 'Descendre dans la fosse', to: '17d', if: ['!doc:inconnu'], dir: 'down' },
      { t: 'Remonter vers la baleine', go: 'S13', dir: 'up' },
      { t: 'Longer le bord vers la plaine', go: 'S16' },
    ] },
};

export const ENTRIES = {
  // Jardin de corail
  '01a': { t: 'Tu creuses à deux mains. Le sable se soulève en nuage, puis retombe lentement.', test: { a: 'oeil', n: 1, ok: '01b', ko: '01c' } },
  '01b': { t: 'Tes doigts butent sur un tube orange : une fusée éclairante, tombée d’un gilet de la station. Encore scellée.', fx: { gain: ['fusee'], flag: ['s01'] } },
  '01c': { t: 'Rien que du sable, et un oursin qui te pique le gant. Il y a forcément quelque chose quelque part. Pas ici.' },

  // Forêt de kelp
  '02a': { t: 'Tu glisses entre deux tiges sans un battement de palme. La chose s’immobilise et te fixe.', test: { a: 'calme', n: 1, ok: '02b', ko: '02c' } },
  '02b': { t: 'Une seiche, longue comme ton bras. Des vagues de couleur roulent sur sa peau, du brun au blanc, puis un rouge qui pulse. ' +
      'Elle te laisse prendre trois photos et repart, digne.', fx: { doc: 'seiche' } },
  '02c': { t: 'Ton geste est trop brusque. Un nuage d’encre, et plus rien. Elle reviendra peut-être, si tu sais attendre.' },
  '02d': { t: 'Tu arraches trois lanières et tu les tresses, les doigts gourds. Ça ne vaut pas une vraie corde, mais ça tiendra une descente.', fx: { gain: ['corde'] } },

  // Herbier
  '03a': { t: 'Elle lève la tête, mâchonne une feuille, te laisse approcher à un mètre. Une vieille cicatrice d’hélice barre sa carapace. ' +
      'Une image parfaite.', fx: { doc: 'tortue' } },
  '03b': { t: 'Un panneau de la station, plié en deux comme une feuille de papier. Dessous dépasse la sangle d’un sac étanche.', test: { a: 'main', n: 1, ok: '03c', ko: '03d' } },
  '03c': { t: 'Tu soulèves le panneau et tu tires le sac. Dedans : une petite bouteille de secours, pleine.', fx: { gain: ['bouteille'], flag: ['s03'] } },
  '03d': { t: 'Le panneau glisse et retombe sur ta main. Tu la dégages en serrant les dents.', fx: { cond: ['+blesse'] } },

  // Épave
  '04a': { t: 'Tu cales tes palmes contre le mât et tu tires sur les câbles emmêlés.', test: { a: 'main', n: 1, ok: '04b', ko: '04d' } },
  '04b': { t: 'Un câble cède, puis l’autre. L’antenne bascule dans tes bras, plus légère que prévu. Tu la sangles sur ta bouteille.', fx: { gain: ['antenne'], flag: ['antenne'] } },
  '04c': { t: 'La flamme bleue mord l’acier dans un nuage de bulles. Trente secondes, et l’antenne est libre.', fx: { gain: ['antenne'], flag: ['antenne'] } },
  '04d': { t: 'Les câbles se tendent, l’antenne ne bouge pas d’un centimètre. Tu t’arrêtes, le souffle court.', fx: { air: -1 } },
  '04e': { t: 'Noir complet. Ta lampe éclaire des caisses renversées, une chaussure, et deux yeux. Une murène énorme sort la tête d’un hublot ' +
      'et ouvre la gueule, lentement, comme pour te montrer ses dents.',
    then: [
      { t: 'La photographier sans bouger', to: '04f', if: ['!doc:murene'] },
      { t: 'Fouiller les caisses derrière elle', to: '04j', if: ['!flag:s04'] },
      { t: 'Reculer doucement', to: '04i' },
    ] },
  '04f': { t: 'Tu lèves l’appareil, très lentement.', test: { a: 'calme', n: 1, ok: '04g', ko: '04h' } },
  '04g': { t: 'Le flash éclaire sa peau tachetée comme celle d’un léopard. Elle ne bouge pas. Tu ressors avec la photo, le cœur à cent à l’heure.', fx: { doc: 'murene' } },
  '04h': { t: 'Elle se jette sur toi. Ses dents se referment sur ton gant, puis te lâchent. Tu ressors en saignant un peu.', fx: { cond: ['+blesse'] } },
  '04i': { t: 'Tu ressors à reculons. Elle te regarde partir sans ciller. C’est chez elle, après tout.' },
  '04j': { t: 'Tu passes sous son nez, très lentement.', test: { a: 'calme', n: 2, ok: '04k', ko: '04h' } },
  '04k': { t: 'Dans une caisse de matériel : une trousse de secours étanche. Ici, ça vaut de l’or.', fx: { gain: ['trousse'], flag: ['s04'] } },

  // Tombant
  '05a': { t: 'Tu te stabilises contre la paroi et tu attends qu’elle revienne.', test: { a: 'calme', n: 1, ok: '05b', ko: '05c' } },
  '05b': { t: 'Une raie manta, quatre mètres d’envergure. Elle fait un looping au-dessus de toi, la bouche grande ouverte, puis repasse ' +
      'comme pour poser. Tu as la photo.', fx: { doc: 'manta' } },
  '05c': { t: 'Tu palmes vers elle, trop vite. Elle s’éloigne en deux battements d’ailes et le bleu l’avale.' },
  '05d': { t: 'La falaise défile. Trente mètres, cinquante. Le bleu devient violet, et ta tête se met à tourner.', test: { a: 'souffle', n: 1, ok: '05f', ko: '05g' } },
  '05e': { t: 'Tu amarres la corde à une gorgone épaisse comme un tronc et tu te laisses glisser, une main après l’autre, jusqu’au fond du canyon. ' +
      'Tu la laisses en place pour les autres.', fx: { lose: ['corde'], flag: ['corde05'], go: 'S10' } },
  '05f': { t: 'Tu respires lentement, tu te forces à compter. L’ivresse passe. Sous toi, la paroi s’ouvre sur un canyon plein de petites lueurs.', fx: { go: 'S10' } },
  '05g': { t: 'L’ivresse des profondeurs te prend. Tu ris dans ton détendeur, et tu remontes de dix mètres pour retrouver tes esprits.', fx: { air: -1 } },

  // Station
  '06a': { t: 'Tu poses ce que tu rapportes sur l’établi, à côté des outils.', fx: { deposit: true } },
  '06b': { t: 'Tu visses l’antenne sur le boîtier, tu branches la batterie. Tes mains tremblent.', test: { a: 'main', n: 1, ok: '06c', ko: '06d' } },
  '06c': { t: 'Une diode verte. Puis un bip, et un autre, régulier. Là-haut, quelqu’un va l’entendre.', fx: { win: true } },
  '06d': { t: 'Un faux contact, une étincelle, plus rien. Tu démontes et tu recommences : il faudra un autre essai.', fx: { air: -1 } },
  '06e': { t: 'Tu branches la batterie sur le portique. La cloche s’éclaire de l’intérieur et son treuil se met à ronronner.', fx: { lose: ['batterie'], flag: ['cloche_on'] } },
  '06f': { t: 'Tu te hisses dans la cloche. L’air y est sec, la lumière chaude.', fx: { special: 'cloche' } },
  '06h': { t: 'Le relais accepte la connexion. Les photos partent une à une vers la surface : la preuve qu’il y a quelqu’un en bas, vivant, ' +
      'qui travaille encore.', fx: { win: true } },
  '06i': { t: 'Le local technique sent l’huile chaude. Un compresseur tourne encore, quelque part dans le mur.', then: LOCAL },
  '06j': { t: 'La porte s’ouvre en soupirant. Derrière : le local technique, et un compresseur qui tourne encore.', fx: { flag: ['porte'] }, then: LOCAL },
  '06k': { t: 'Tu cales ton épaule et tu pèses sur le volant de la porte.', test: { a: 'main', n: 2, ok: '06j', ko: '06l' } },
  '06l': { t: 'Le volant lâche d’un coup et ta main part contre l’acier.', fx: { cond: ['+blesse'] } },
  '06m': { t: 'Le manomètre remonte doucement. Tu fermes les yeux en écoutant l’air siffler, et la chaleur du local te revient dans les doigts.', fx: { air: 5, cond: ['-froid'], pflag: ['compresseur'] } },
  '06n': { t: 'Dans l’armoire, une corde neuve et une fusée éclairante, rangées comme pour une inspection.', fx: { gain: ['corde', 'fusee'], flag: ['armoire'] } },
  '06o': { t: 'Tu refermes derrière toi.' },

  // Grotte
  '07a': { t: 'Tu passes la tête hors de l’eau. L’air sent le soufre et le renfermé, mais c’est de l’air. Tu restes là à écouter ton cœur ralentir.', fx: { air: 4, cond: ['-froid'], pflag: ['grotte'] } },
  '07b': { t: 'Au fond, la roche se couvre de cristaux. Ta lampe allume mille reflets.', test: { a: 'oeil', n: 1, ok: '07c', ko: '07d' } },
  '07c': { t: 'Un gilet de plongée est coincé sous une corniche. Dans sa poche, le badge magnétique d’un technicien de la station.', fx: { gain: ['badge'], flag: ['s07'] } },
  '07d': { t: 'Les reflets te trompent, tu tournes en rond. Tu ressors sans rien, sans plus savoir d’où tu venais.' },
  '07e': { t: 'Le boyau se resserre. Il faut retirer ta bouteille et la pousser devant toi.', test: { a: 'souffle', n: 1, ok: '07f', ko: '07g' } },
  '07f': { t: 'Tu ressors de l’autre côté, sous une arche de roche noire.', fx: { go: 'S09' } },
  '07g': { t: 'Ta bouteille se coince. Tu recules centimètre par centimètre, en raclant la roche.', fx: { air: -1 } },

  // Tourbillon
  '08a': { t: 'Tu fonces dans le mur argenté.', test: { a: 'souffle', n: 1, ok: '08b', ko: '08c' } },
  '08b': { t: 'Les sardines s’écartent autour de toi comme un rideau. Tu ressors de l’autre côté, devant une arche de roche noire.', fx: { go: 'S09' } },
  '08c': { t: 'Le courant te prend par les jambes. Tu tournoies, tu perds le haut et le bas, et quand tout s’arrête enfin, tu ne reconnais rien.', fx: { air: -1, goAny: ['S05', 'S09', 'S12'] } },
  '08d': { t: 'Tu cesses de palmer. Le courant t’emporte, vite et loin, puis te dépose sans douceur.', fx: { goAny: ['S04', 'S09', 'S12'] } },

  // Arche
  '09a': { t: 'Quelqu’un a gravé des flèches dans la roche à la pointe du couteau, avec un seul mot : AIR. Elles pointent vers le bas. ' +
      'Tu les mémorises.', fx: { pflag: ['fleches'] } },

  // Canyon
  '10a': { t: 'Une ligne de lueurs bleues ondule dans le noir. Tu la suis.', test: { a: 'oeil', n: 1, ok: '10b', ko: '10c' } },
  '10b': { t: 'Un siphonophore : pas un animal, mais une colonie entière enchaînée sur vingt mètres, qui pulse comme un collier vivant. ' +
      'Ta photo ne lui rendra pas justice.', fx: { doc: 'siphono' } },
  '10c': { t: 'Tu suis la lueur jusqu’à ce qu’elle s’éteigne. Ce n’était peut-être qu’un reflet.' },
  '10d': { t: 'Tu éteins ta lampe et tu attends que tes yeux s’habituent. Il faut trouver une lueur qui ne bouge pas.', test: { a: 'oeil', n: 1, ok: '10f', ko: '10e' } },
  '10e': { t: 'Rien que des lueurs qui dansent, et le froid qui te mord à travers la combinaison.', fx: { cond: ['+froid'] } },
  '10f': { t: 'Là, coincée entre deux rochers : une petite diode rouge, fixe. Le boîtier. Tu le dégages et tu l’arrimes à ta ceinture.', fx: { gain: ['boitier'], flag: ['boitier'] } },

  // Module
  '11a': { t: 'Le sas se vide en gargouillant et la porte intérieure s’ouvre. Dedans, l’air est sec, la lumière jaune.', fx: { flag: ['sas'] }, then: MODULE },
  '11b': { t: 'La manivelle est dure, rouillée. Tu t’y mets à deux mains.', test: { a: 'main', n: 1, ok: '11a', ko: '11c' } },
  '11c': { t: 'Elle ne tourne que d’un quart de tour. Tu lâches, les bras en feu.', fx: { air: -1 } },
  '11d': { t: 'Tu décroches une bouteille de secours et tu la clipses à ton harnais.', fx: { gain: ['bouteille'], pflag: ['rack'] } },
  '11e': { t: 'Tu débranches la batterie. Les lumières du module passent au rouge, puis s’éteignent.', fx: { gain: ['batterie'], flag: ['batterie'] } },
  '11f': { t: 'Tu retires ton masque. L’air est confiné, mais tu respires à pleins poumons et tu te réchauffes.', fx: { air: 4, cond: ['-froid'], pflag: ['module'] } },
  '11g': { t: 'Tu refermes le sas derrière toi.' },
  '11i': { t: 'Tu repasses par le sas. Rien n’a bougé à l’intérieur.', then: MODULE },

  // Jardin de verre
  '12a': { t: 'Tu t’approches sans un battement de palme.', test: { a: 'calme', n: 1, ok: '12b', ko: '12c' } },
  '12b': { t: 'Une corbeille de Vénus, un tube de dentelle de verre. Dedans, deux petites crevettes, entrées jeunes et trop grosses aujourd’hui pour sortir. ' +
      'Elles y passeront leur vie à deux.', fx: { doc: 'eponge' } },
  '12c': { t: 'Ta palme effleure une éponge, qui s’effondre en poussière brillante. Tu restes un long moment sans bouger.' },

  // Baleine
  '13a': { t: 'Tu attends qu’il passe de profil.', test: { a: 'calme', n: 2, ok: '13b', ko: '13c' } },
  '13b': { t: 'Il passe à deux mètres, sans se presser, un œil vert fixé sur toi. Il est vieux, peut-être plus vieux que la station. Clic.', fx: { doc: 'requin' } },
  '13c': { t: 'Il se retourne d’un coup de queue. Tu bats en retraite, et son flanc rugueux te râpe le bras.', fx: { cond: ['+blesse'] } },
  '13d': { t: 'Tu te glisses entre deux côtes géantes, au milieu des vers et des crabes.', test: { a: 'oeil', n: 1, ok: '13e', ko: '13f' } },
  '13e': { t: 'Au fond de la cage thoracique, une bouteille de secours, perdue par quelqu’un avant toi.', fx: { gain: ['bouteille'], flag: ['s13'] } },
  '13f': { t: 'Des os, des vers, de la vase. Le requin repasse ; tu préfères ne pas insister.' },
  '13g': { t: 'La pente est molle. La vase se soulève à chaque mouvement et ta lampe n’éclaire plus qu’un brouillard.', test: { a: 'calme', n: 1, ok: '13i', ko: '13j' } },
  '13h': { t: 'Tu amarres ta corde à une vertèbre et tu descends dans le brouillard, la corde pour seul repère. Tu la laisses en place pour les autres.', fx: { lose: ['corde'], flag: ['corde13'], go: 'S17' } },
  '13i': { t: 'Tu gardes ton cap, tu comptes tes respirations. La pente s’arrête net au bord d’un gouffre.', fx: { go: 'S17' } },
  '13j': { t: 'Dans le brouillard, tu perds le haut et le bas. Tu remontes vers le squelette pour te raccrocher à quelque chose.', fx: { air: -1 } },

  // Lac de saumure
  '14a': { t: 'Tu baisses ta lampe et tu attends.', test: { a: 'oeil', n: 1, ok: '14b', ko: '14c' } },
  '14b': { t: 'Une chimère aux grands yeux verts, à la peau de porcelaine, glisse le long de la rive comme un fantôme. ' +
      'Elle a l’air d’une bête d’avant les dinosaures. C’en est une.', fx: { doc: 'chimere' } },
  '14c': { t: 'La silhouette s’est évanouie. Tu doutes même de l’avoir vue.' },
  '14d': { t: 'Tu palmes au-dessus du lac. Sous toi, la surface miroite. Si tu la touches, elle te glacera.', test: { a: 'souffle', n: 1, ok: '14e', ko: '14f' } },
  '14e': { t: 'Tu passes sans la toucher. De l’autre côté, la roche se fend et une fumée noire monte en colonnes.', fx: { go: 'S15' } },
  '14f': { t: 'Un coup de palme de trop et ta jambe plonge dans la saumure. Le froid te remonte jusqu’aux dents. Tu fais demi-tour.', fx: { cond: ['+froid'] } },

  // Cheminées
  '15a': { t: 'Tu t’approches de la colonne de fumée.', test: { a: 'calme', n: 1, ok: '15b', ko: '15c' } },
  '15b': { t: 'Des vers rouges dans des tubes blancs, longs comme ton bras, rentrent leurs panaches quand ta lampe les touche. ' +
      'Ils vivent sans soleil, de la chimie de la Terre.', fx: { doc: 'ver' } },
  '15c': { t: 'La fumée change de direction et t’enveloppe. Tu recules, la combinaison roussie.', fx: { cond: ['+blesse'] } },
  '15d': { t: 'Tu restes à bonne distance de la cheminée, dans l’eau tiède. La chaleur te rentre dans les os.', fx: { cond: ['-froid'] } },

  // Plaine
  '16a': { t: 'Les sillons mènent au rover de prospection de la station, immobile, une chenille arrachée.',
    then: [
      { t: 'Récupérer les images de sa caméra', to: '16b', if: ['!doc:holothurie'] },
      { t: 'Vider sa réserve d’air comprimé', to: '16c' },
    ] },
  '16b': { t: 'Sur la carte mémoire, une seule séquence nette : une holothurie nageuse, rose et translucide, qui ondule au-dessus du fond comme une écharpe.', fx: { doc: 'holothurie', flag: ['s16'] } },
  '16c': { t: 'Le rover a un réservoir pour ses vérins. Avec un bout de tuyau, tu en tires de quoi respirer un moment.', fx: { air: 3, flag: ['s16'] } },

  // Fosse
  '17a': { t: 'Un poulpe dumbo, de la taille d’une main, bat doucement de ses deux nageoires en forme d’oreilles. ' +
      'Il ne te craint pas : personne n’est jamais descendu le déranger.', fx: { doc: 'dumbo' } },
  '17d': { t: 'Tu descends. Dix mètres. Vingt. La combinaison craque, ta bouteille aussi. Puis quelque chose passe sous toi, très grand, ' +
      'et ta lampe ne trouve pas ses bords.', test: { a: 'calme', n: 2, ok: '17e', ko: '17f' } },
  '17e': { t: 'Tu ne paniques pas. Tu déclenches. Sur l’écran, une forme que tu ne sais pas nommer, et que personne ne nommera avant longtemps. ' +
      'Tu remontes au bord, les mains tremblantes.', fx: { doc: 'inconnu' } },
  '17f': { t: 'La panique te prend. Tu remontes trop vite, tu avales l’air à grandes goulées, et le froid te mord.', fx: { air: -2, cond: ['+froid'] } },
};

// Paragraph numbers (§) and place numbers, shuffled once with a fixed seed so the
// printed booklet and the app agree, and the numbers give nothing away.
function seeded(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
function deal(keys, lo, hi, seed) {
  const r = seeded(seed), pool = [];
  for (let n = lo; n <= hi; n++) pool.push(n);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return Object.fromEntries(keys.map((k, i) => [k, pool[i]]));
}
export const PARA = deal(Object.keys(ENTRIES), 100, 399, 7);
export const LIEU = deal(Object.keys(SCENES), 1, Object.keys(SCENES).length, 11);

// Labels for the boxes ticked on paper (shared expedition sheet / personal sheet).
export const FLAGS = {
  s01: 'Sable fouillé', s03: 'Sac étanche récupéré', s04: 'Caisses de l’épave', s07: 'Gilet de la grotte', s13: 'Côtes de la baleine',
  s16: 'Rover visité', antenne: 'Antenne récupérée', boitier: 'Boîtier récupéré', batterie: 'Batterie débranchée',
  pose_antenne: 'Antenne sur l’établi', pose_boitier: 'Boîtier sur l’établi', pose_batterie: 'Batterie sur l’établi',
  cloche_on: 'Cloche alimentée', porte: 'Porte du local ouverte', armoire: 'Armoire vidée', sas: 'Sas du module ouvert',
  corde05: 'Corde au tombant', corde13: 'Corde à la baleine',
};
export const PFLAGS = { grotte: 'Poche d’air', compresseur: 'Compresseur', rack: 'Bouteille du rack', module: 'Air du module', fleches: 'Flèches mémorisées' };
