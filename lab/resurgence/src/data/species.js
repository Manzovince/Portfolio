/**
 * Le catalogue.
 *
 * La taxonomie n'est pas une annexe : c'est le récit. Quatre entrées — filandre,
 * pale de carrière, semeur de brume, noyau — sont les quatre stades d'un même
 * organisme, et c'est en les analysant dans n'importe quel ordre que Solène
 * finit par comprendre que le karst, la mer et la forêt sont un seul cycle.
 *
 * `outil` transforme un échantillon en clef : consommé sur place, il ouvre un
 * nœud verrouillé. `cle` déclenche une scène de journal à l'analyse.
 */

export const CLADES = [
  // le nom du clade est lui-même une révélation : il ne s'affiche qu'une fois
  // le Noyau analysé, sans quoi il annoncerait la fin dès la première fiche
  { id: 'liant',   nom: 'Le Liant',            secret: 'Affinités non résolues',
    note: 'stades d’un organisme unique' },
  { id: 'calci',   nom: 'Calcicoles',          note: 'karst noyé et zone vadose' },
  { id: 'pelag',   nom: 'Pélagiques',          note: 'marge côtière' },
  { id: 'chimio',  nom: 'Chimiotrophes',       note: 'fosse — sources chaudes' },
  { id: 'epi',     nom: 'Épiphytes et strates', note: 'canopée' },
  { id: 'vert',    nom: 'Nectoniques',         note: 'analogues de vertébrés' },
];

export const SPECIES = [

  /* ---- LE LIANT : les quatre stades ------------------------------------- */
  {
    id: 'filandre', clade: 'liant', biome: 'karst',
    nom: 'Filandre des seuils', binom: 'Limosa fibrata',
    taille: 'filaments de 4 à 60 cm', habitat: 'haloclines, eaux mêlées',
    apercu: 'Un fil translucide qui se tend en travers du courant, ancré aux deux eaux à la fois.',
    fiche: [
      "Elle ne vit ni dans l’eau douce ni dans l’eau salée : elle vit dans la frontière. Les filaments se fixent par une base calcaire dans la lame douce et laissent flotter leur extrémité dans la lame salée, où la différence de salinité entre les deux bouts suffit à faire circuler les nutriments. La plante est une pile, et la pile est un gradient.",
      "Aucun organe reproducteur n’a été trouvé sur les spécimens prélevés — ce qui, pour une espèce aussi abondante, est absurde. Sauf si la filandre n’est pas une espèce mais un moment.",
    ],
    liens: ['pale-carriere', 'noyau', 'mousse-seuil'],
    rendement: { energie: 10, oxygene: 6 },
    cle: 'liant-1',
  },
  {
    id: 'pale-carriere', clade: 'liant', biome: 'ocean',
    nom: 'Pale de carrière', binom: 'Remipinna migrans',
    taille: '18 à 30 cm', habitat: 'marge côtière, colonne d’eau',
    apercu: 'Une nageuse plate, presque une feuille, qui monte et descend sans jamais s’arrêter.',
    fiche: [
      "Elle passe sa vie sur une verticale : elle descend la nuit jusqu’au tombant, remonte au jour vers la surface, et recommence. Douze cents mètres par cycle, à raison d’un cycle par jour local, pendant peut-être trente ans. Le trajet ne mène nulle part. Il n’y a rien à manger en bas qu’elle ne trouverait en haut.",
      "Sa face ventrale est criblée de logettes calcaires. Chacune contient un corps dormant qui n’est pas d’elle : même signature isotopique que les filandres du karst. Elle ne migre pas pour se nourrir. Elle transporte.",
    ],
    liens: ['filandre', 'semeur-brume', 'noyau'],
    rendement: { energie: 14, oxygene: 10 },
    cle: 'liant-2',
  },
  {
    id: 'semeur-brume', clade: 'liant', biome: 'canopee',
    nom: 'Semeur de brume', binom: 'Nebulisemen vaurii',
    taille: 'capsules de 2 à 5 mm', habitat: 'canopée haute, plafond de nuage',
    apercu: 'Des capsules qui n’attendent pas le vent : elles attendent le brouillard.',
    fiche: [
      "La capsule s’ouvre à un seuil d’humidité, jamais à un seuil de température ni de lumière. Elle libère alors un corps qui n’est pas une graine — pas d’embryon, pas de réserve — mais un fragment vivant, capable de se diviser une fois et une seule. Il tombe avec l’eau. Il descend avec elle dans la litière, dans la fissure, dans le karst.",
      "L’espèce a été nommée avant d’être comprise. Je propose de conserver le nom : il dit exactement ce qu’elle fait, et il porte celui de la personne qui l’a vue tomber en premier.",
    ],
    liens: ['filandre', 'pale-carriere', 'voile-haute', 'noyau'],
    rendement: { energie: 8, oxygene: 12 },
    cle: 'liant-3',
  },
  {
    id: 'noyau', clade: 'liant', biome: 'ocean',
    nom: 'Le Noyau', binom: 'Vinculum profundum',
    taille: 'indéterminée — nappe continue', habitat: 'fond de fosse, 880 m',
    apercu: 'Ce n’est pas un organisme posé sur le fond. C’est le fond.',
    fiche: [
      "Une nappe unique, sans bord repérable, qui tapisse la fosse et remonte dans chaque fissure du massif. Les filandres en sont les racines, les pales de carrière les vaisseaux, les semeurs de brume les feuilles. Trois écosystèmes que nous avons décrits séparément parce que nous sommes arrivés par trois portes différentes.",
      "Le substrat que le Consortium a inscrit au registre sous la référence 4402-C — « biocalcarénite, tonnage exploitable, teneur en terres rares élevée » — n’est pas un gisement. C’est le squelette. On ne peut pas l’extraire sans couper la boucle, et la boucle ne repousse pas : il n’existe qu’un seul individu.",
    ],
    liens: ['filandre', 'pale-carriere', 'semeur-brume'],
    rendement: { energie: 0, oxygene: 0 },
    cle: 'noyau',
  },

  /* ---- CALCICOLES (karst) ----------------------------------------------- */
  {
    id: 'porte-lampe', clade: 'calci', biome: 'karst',
    nom: 'Porte-lampe', binom: 'Lychnodesma cavernicola',
    taille: 'colonies de 10 à 40 cm', habitat: 'voûtes noyées, hors courant',
    apercu: 'Une colonie qui s’allume quand on la touche, et reste allumée longtemps.',
    fiche: [
      "La luminescence n’est pas un signal : c’est un déchet. La colonie oxyde le fer dissous que lui apporte l’eau du karst et l’excédent d’énergie part en photons, faute de mieux. Détachée de son support, elle brûle sa réserve d’un coup — une heure de lumière franche, puis plus rien.",
      "Les cavernicoles d’ici n’ont pas d’yeux. La lampe n’éclaire personne. Elle éclaire.",
    ],
    liens: ['anguillon', 'orgue-blanc'],
    rendement: { energie: 16, oxygene: 4 },
    outil: { type: 'lampe', nom: 'Lampe vive', texte: 'La colonie brûle sa réserve. Le nœud s’éclaire assez pour être sondé.' },
  },
  {
    id: 'mousse-seuil', clade: 'calci', biome: 'karst',
    nom: 'Mousse de seuil', binom: 'Bryomima liminaris',
    taille: 'tapis de quelques cm', habitat: 'roche mouillée, courant faible',
    apercu: 'Un tapis vert sombre à l’endroit exact où le courant faiblit.',
    fiche: [
      "Elle marque les seuils hydrauliques avec une fidélité de niveau à bulle : là où elle pousse, la vitesse du courant est inférieure à 0,2 m/s. Les spéléologues terrestres ont mis un siècle à cartographier ce qu’elle affiche gratuitement.",
      "Utile comme repère, médiocre comme organisme : elle ne fait rien d’autre que persister.",
    ],
    liens: ['filandre'],
    rendement: { energie: 6, oxygene: 8 },
  },
  {
    id: 'perce-roche', clade: 'calci', biome: 'karst',
    nom: 'Perce-roche', binom: 'Acidiforma lithophaga',
    taille: 'rosettes de 3 à 8 cm', habitat: 'trémies, joints de strate',
    apercu: 'Une rosette pâle installée dans une cavité qu’elle a manifestement creusée elle-même.',
    fiche: [
      "Elle sécrète un acide organique faible mais continu et se loge dans le calcaire à la vitesse de deux millimètres par an. Ce n’est pas une stratégie d’abri : c’est une stratégie d’alimentation. Elle mange la roche pour le calcium et rejette le reste, ce qui fait d’elle, à l’échelle du massif, un agent d’érosion majeur.",
      "La rosette prélevée reste active plusieurs heures. On peut la poser sur un bouchon de calcite et attendre.",
    ],
    liens: ['orgue-blanc', 'cierge'],
    rendement: { energie: 12, oxygene: 3 },
    outil: { type: 'acide', nom: 'Rosette active', texte: 'La rosette attaque le bouchon. Le calcaire cède en quelques minutes.' },
  },
  {
    id: 'orgue-blanc', clade: 'calci', biome: 'karst',
    nom: 'Orgue blanc', binom: 'Calcispongia organica',
    taille: 'tuyaux de 40 cm à 3 m', habitat: 'grandes salles noyées',
    apercu: 'Des tuyaux dressés, creux, qui vibrent quand l’eau passe entre eux.',
    fiche: [
      "Chaque tuyau est un filtreur solitaire, mais leur disposition n’est pas aléatoire : les espacements suivent une série harmonique, et le courant qui les traverse produit un son de 40 à 90 Hz, sous le seuil de l’audition humaine mais très au-dessus du bruit de fond de la galerie.",
      "Les anguillons aveugles se tiennent toujours dans les creux du champ sonore, jamais dans les ventres. Ils ne s’orientent pas malgré l’orgue. Ils s’orientent avec.",
    ],
    liens: ['anguillon', 'perce-roche'],
    rendement: { energie: 9, oxygene: 7 },
  },
  {
    id: 'anguillon', clade: 'vert', biome: 'karst',
    nom: 'Anguillon aveugle', binom: 'Typhlanguilla kesseli',
    taille: '12 à 22 cm', habitat: 'galeries profondes',
    apercu: 'Sans yeux, sans pigment, et pourtant il m’évite avec une précision agaçante.',
    fiche: [
      "Ligne latérale hypertrophiée sur toute la longueur du corps, y compris la queue. Il ne nage pas dans l’eau, il nage dans le champ de pression de la salle, et l’orgue blanc lui fournit une carte permanente. Coupez le son, il perd le nord en quatre secondes.",
      "Le nom d’espèce est celui d’Irène Kessel, qui l’a décrit la première et qui, dans ses notes, l’appelait seulement « le petit ».",
    ],
    liens: ['orgue-blanc', 'porte-lampe'],
    rendement: { energie: 15, oxygene: 9 },
    cle: 'kessel-espece',
  },
  {
    id: 'cierge', clade: 'calci', biome: 'karst',
    nom: 'Cierge de l’aven', binom: 'Stalagmiphyta lenta',
    taille: 'colonnes de 1 à 4 m', habitat: 'salles exondées, air saturé',
    apercu: 'On dirait des concrétions. Elles respirent.',
    fiche: [
      "Un organisme qui a adopté la forme et la vitesse d’une stalagmite : dépôt de calcite couche par couche, quelques centaines de microns par an, cellules vivantes confinées dans la pellicule externe. L’intérieur est sa propre tombe et son propre pilier.",
      "Les stries de croissance enregistrent l’humidité de la salle. Les quatre-vingts dernières années y sont lisibles comme un graphique — dont neuf mois de sécheresse anormale, exactement contemporains de la disparition d’Irène.",
    ],
    liens: ['perce-roche', 'citerne'],
    rendement: { energie: 7, oxygene: 14 },
    cle: 'cierge-stries',
  },

  /* ---- PÉLAGIQUES (marge) ------------------------------------------------ */
  {
    id: 'ruban-double', clade: 'pelag', biome: 'ocean',
    nom: 'Ruban double', binom: 'Bilamina pelagica',
    taille: 'lames de 1 à 6 m', habitat: 'prairies de la marge, 10-40 m',
    apercu: 'Deux lames accolées qui ondulent en sens contraire.',
    fiche: [
      "Les deux lames ne sont pas le même organisme. L’une photosynthétise, l’autre filtre, et elles sont soudées sur toute leur longueur par une suture qui échange des métabolites dans les deux sens. Séparées, chacune meurt en une dizaine d’heures.",
      "Il n’existe pas de stade libre. Elles se rencontrent au stade microscopique ou pas du tout : la symbiose est ici antérieure aux symbiotes.",
    ],
    liens: ['loge-mere', 'dentelle-morte'],
    rendement: { energie: 11, oxygene: 13 },
  },
  {
    id: 'loge-mere', clade: 'pelag', biome: 'ocean',
    nom: 'Loge mère', binom: 'Domicola gregaria',
    taille: 'coques de 20 à 50 cm', habitat: 'champs de loges, fond sableux',
    apercu: 'Une coque vide, propre, ouverte. Puis mille autres, toutes vides.',
    fiche: [
      "L’animal construit une loge calcaire, y élève une portée, puis se dissout — littéralement : ses tissus sont résorbés par les juvéniles avant qu’ils ne sortent. Ce que l’on prend pour un cimetière est une nurserie qui a fonctionné.",
      "La densité des champs de loges donne une chronologie : ici, les couches sont continues sur quatre-vingts ans, puis s’interrompent net sur la dernière saison. Quelque chose a changé récemment dans la marge, et ce n’est pas la température.",
    ],
    liens: ['ruban-double', 'pale-carriere'],
    rendement: { energie: 13, oxygene: 6 },
  },
  {
    id: 'vessie-marge', clade: 'pelag', biome: 'ocean',
    nom: 'Vessie de marge', binom: 'Physalidion litorale',
    taille: '8 à 15 cm', habitat: 'colonne d’eau, toutes profondeurs',
    apercu: 'Une outre souple, gonflée d’un gaz qui n’est pas de l’air.',
    fiche: [
      "Elle règle sa profondeur en fabriquant et en résorbant un mélange à 70 % d’oxygène — sous-produit d’une photolyse interne étonnamment efficace. Comme flotteur, c’est une curiosité. Comme réserve, c’est une bouteille.",
      "Ponctionner une vessie ne la tue pas : elle se regonfle en une journée. C’est la seule espèce du relevé que je m’autorise à exploiter sans arrière-pensée.",
    ],
    liens: ['ruban-double'],
    rendement: { energie: 5, oxygene: 26 },
    outil: { type: 'ballon', nom: 'Vessie pleine', texte: 'La vessie se vide dans le circuit. La remontée se fait sans effort.' },
  },
  {
    id: 'dentelle-morte', clade: 'pelag', biome: 'ocean',
    nom: 'Dentelle morte', binom: 'Reticularia obsoleta',
    taille: 'plaques de plusieurs mètres', habitat: 'récif blanchi, 40-60 m',
    apercu: 'Une architecture magnifique, et rien de vivant dedans.',
    fiche: [
      "Le récif a été bâti par des colonies qui ont disparu bien avant notre arrivée — datation au carbonate : entre 900 et 1 100 ans. La structure tient toujours parce que personne ne la broute.",
      "L’extinction est locale, brutale, et coïncide avec un effondrement de karst daté du même siècle. Quand la boucle a été pincée une première fois, c’est ici qu’on l’a vu.",
    ],
    liens: ['loge-mere', 'noyau'],
    rendement: { energie: 4, oxygene: 4 },
    cle: 'dentelle',
  },
  {
    id: 'lest-vivant', clade: 'pelag', biome: 'ocean',
    nom: 'Lest vivant', binom: 'Barytoma sessile',
    taille: 'nodules de 5 à 12 cm', habitat: 'bord de fosse, 60-90 m',
    apercu: 'Un nodule absurdement lourd pour sa taille.',
    fiche: [
      "Il concentre le baryum et le strontium de l’eau jusqu’à former un nodule quatre fois plus dense que le sédiment qui l’entoure. L’intérêt biologique reste obscur ; l’intérêt minier, lui, est évident, et c’est cette espèce qui figure en tête du rapport de prospection 4402.",
      "Arrimé à la combinaison, un nodule permet de franchir une pycnocline sans lutter contre la poussée.",
    ],
    liens: ['noyau', 'poele-noire'],
    rendement: { energie: 18, oxygene: 2 },
    outil: { type: 'lest', nom: 'Nodule dense', texte: 'Le nodule arrimé, la combinaison traverse la couche sans batailler.' },
  },

  /* ---- CHIMIOTROPHES (fosse) --------------------------------------------- */
  {
    id: 'blanc-fumeur', clade: 'chimio', biome: 'ocean',
    nom: 'Blanc de fumeur', binom: 'Thermotrichum album',
    taille: 'tapis continus', habitat: 'sources tièdes, 400-600 m',
    apercu: 'Un tapis blanc, épais, qui suit exactement l’isotherme 24°.',
    fiche: [
      "Chimiolithotrophe strict : il tire son énergie de l’oxydation des sulfures et se moque de la lumière comme de la matière organique. C’est le seul étage du massif qui pourrait survivre sans le reste.",
      "Sauf que sa bordure est colonisée par des filandres. Elles n’y ont aucun bénéfice trophique. Elles y sont pour la chaleur, et elles y sont partout.",
    ],
    liens: ['filandre', 'poele-noire'],
    rendement: { energie: 20, oxygene: 5 },
  },
  {
    id: 'poele-noire', clade: 'chimio', biome: 'ocean',
    nom: 'Poêle noire', binom: 'Chalcanthus fumarius',
    taille: 'cheminées de 2 à 9 m', habitat: 'fumeurs, 600-880 m',
    apercu: 'Une cheminée qui crache à 340 degrés, et des choses qui vivent à trois centimètres.',
    fiche: [
      "L’organisme construit la cheminée en précipitant les sulfures métalliques du fluide sur son propre tégument. Il est à la fois le maçon et le mur. Le gradient thermique qu’il chevauche va de 340 °C à 4 °C sur la largeur d’une main.",
      "Teneur en terres rares du dépôt : la plus élevée jamais relevée par le Consortium, sur n’importe laquelle de ses concessions. C’est pour cette ligne-là qu’on nous a envoyés.",
    ],
    liens: ['blanc-fumeur', 'lest-vivant', 'noyau'],
    rendement: { energie: 24, oxygene: 3 },
    cle: 'terres-rares',
  },

  /* ---- CANOPÉE ----------------------------------------------------------- */
  {
    id: 'crampon', clade: 'epi', biome: 'canopee',
    nom: 'Crampon rhizoïde', binom: 'Rhizounguis arborea',
    taille: 'griffes de 1 à 3 cm', habitat: 'écorce, base des fûts',
    apercu: 'Des griffes vivantes plantées dans l’écorce, orientées toutes vers le haut.',
    fiche: [
      "Une racine aérienne qui a renoncé au sol. Elle s’ancre par une griffe de kératine minéralisée capable de tenir cent fois son poids, et se déplace de quelques centimètres par saison en lâchant l’arrière pour reprendre à l’avant.",
      "Greffée sur les points d’appui de la combinaison, elle fait exactement ce qu’elle fait sur l’arbre : elle tient.",
    ],
    liens: ['chanteur-fut', 'citerne'],
    rendement: { energie: 9, oxygene: 5 },
    outil: { type: 'crampons', nom: 'Griffes vivantes', texte: 'Les griffes mordent l’écorce. Le fût devient une échelle.' },
    upgrade: 'crampons',
  },
  {
    id: 'citerne', clade: 'epi', biome: 'canopee',
    nom: 'Citerne épiphyte', binom: 'Cisternaria aeria',
    taille: 'coupes de 30 à 90 cm', habitat: 'fourches, 40-80 m',
    apercu: 'Une coupe pleine d’eau, à soixante mètres du sol, avec un écosystème dedans.',
    fiche: [
      "Chaque coupe retient entre huit et quarante litres et abrite une faune complète : filtreurs, prédateurs, décomposeurs, sur un volume plus petit qu’une baignoire. Les coupes ne communiquent pas entre elles. Chacune est une île, et la canopée est un archipel.",
      "L’eau y est douce, oxygénée, et contient des corps dormants identiques à ceux des logettes de la pale de carrière. À soixante mètres du sol et à douze kilomètres de la mer.",
    ],
    liens: ['pale-carriere', 'semeur-brume', 'cierge'],
    rendement: { energie: 6, oxygene: 22 },
  },
  {
    id: 'chanteur-fut', clade: 'vert', biome: 'canopee',
    nom: 'Chanteur de fût', binom: 'Tremulus cavatus',
    taille: '30 à 45 cm', habitat: 'troncs creux, toutes hauteurs',
    apercu: 'Il frappe le tronc et écoute la réponse. Il fait ce que je fais.',
    fiche: [
      "Il percute l’écorce d’un rythme court et lit l’écho pour cartographier les cavités du bois — proies, vides, pourriture. La méthode est identique à celle de la sonde topographique de la combinaison, à ceci près qu’il a huit millions d’années d’avance.",
      "Les motifs varient d’une vallée à l’autre et se transmettent. Ce ne sont pas des cris. Ce sont des protocoles.",
    ],
    liens: ['crampon', 'orgue-blanc'],
    rendement: { energie: 16, oxygene: 8 },
  },
  {
    id: 'voile-haute', clade: 'epi', biome: 'canopee',
    nom: 'Voile haute', binom: 'Velaria nubigena',
    taille: 'nappes de plusieurs dizaines de m²', habitat: 'plafond de nuage, 90-120 m',
    apercu: 'Une nappe tendue entre les cimes, qui peigne le brouillard.',
    fiche: [
      "Elle ne capte pas la pluie : elle capte le brouillard, en le forçant à condenser sur un réseau de soies hydrophiles. Rendement mesuré : onze litres par mètre carré et par nuit. Toute l’eau du massif — la résurgence, la galerie, l’aven — commence sur cette nappe.",
      "Elle est aussi la seule surface du monde qui touche à la fois l’air libre et, par ruissellement continu, la roche profonde.",
    ],
    liens: ['semeur-brume', 'manteau', 'filandre'],
    rendement: { energie: 7, oxygene: 18 },
  },
  {
    id: 'manteau', clade: 'epi', biome: 'canopee',
    nom: 'Manteau de cime', binom: 'Pallium summum',
    taille: 'recouvrement continu', habitat: 'cimes exposées',
    apercu: 'Une croûte sombre sur les cimes, tournée vers le ciel.',
    fiche: [
      "Pigmentation extrême, tournée vers une étoile naine rouge dont le rayonnement utile est rare et les éruptions violentes. Le manteau encaisse les deux : il absorbe presque tout le visible et rejette les ultraviolets en fluorescence.",
      "Pendant une éruption, la canopée entière s’allume en rouge pendant quelques minutes. Personne ne l’avait jamais vue, sauf Irène, qui a laissé une seule ligne à ce sujet dans son carnet : « ça valait le voyage ».",
    ],
    liens: ['voile-haute', 'semeur-brume'],
    rendement: { energie: 21, oxygene: 6 },
    cle: 'manteau-note',
  },
];

export const BY_ID = Object.fromEntries(SPECIES.map((s) => [s.id, s]));
export const speciesCount = SPECIES.length;
