/**
 * La topographie.
 *
 * Sept secteurs, un seul massif. L'eau tombe sur la canopée, s'infiltre dans le
 * karst, ressort à la résurgence, gagne la fosse et remonte en brume : la carte
 * est un circuit, pas une arborescence, et le joueur finit par en faire le tour.
 *
 * Repère : x,y dans un espace 0-100 propre au secteur ; y croît vers le bas,
 * donc vers le profond. `z` est en mètres, lu comme profondeur ou altitude
 * selon `mesure`.
 */

export const ZONES = {

  /* ======================= 1. LA RÉSURGENCE ============================== */
  resurgence: {
    id: 'resurgence', nom: 'La Résurgence', biome: 'karst', mesure: 'profondeur',
    sous: 'Exutoire du massif — eau douce sous eau salée',
    milieu: 'noye', entree: 'r1',
    resume: 'Là où la rivière souterraine rend son eau à la mer. Tout commence et finit ici.',
    o2: 1.1, energie: 1.0,
    nodes: [
      { id: 'r1', nom: 'Vasque amont', x: 30, y: 12, z: 14, relais: true,
        t: 9.4, ph: 7.9, sal: 0.4, lux: 240, cour: 0.9, sub: 'calcite polie',
        arrivee: "Vasque d'entrée. Eau douce, claire à en perdre l'échelle. La balise du campement est à quatre mètres au-dessus de ma tête et je la vois comme si elle était à quarante centimètres." },
      { id: 'r2', nom: 'Seuil de calcite', x: 52, y: 22, z: 22,
        t: 9.6, ph: 7.8, sal: 0.5, lux: 90, cour: 1.4, sub: 'gours étagés',
        sig: [{ id: 'r2a', sp: 'mousse-seuil', renouv: true }] },
      { id: 'r3', nom: 'Voile halin', x: 68, y: 40, z: 28,
        t: 11.2, ph: 7.9, sal: 14.0, lux: 42, cour: 0.3, sub: 'aucun — pleine eau',
        arrivee: "Le halocline. L'eau douce glisse sur l'eau salée sans se mélanger et la frontière tremble comme une vitre sale. Tu vois ça ? Non, pardon. Tu le mesures.",
        sig: [{ id: 'r3a', sp: 'filandre' }] },
      { id: 'r4', nom: 'Éboulis clair', x: 40, y: 44, z: 26,
        t: 10.1, ph: 7.7, sal: 2.1, lux: 55, cour: 0.6, sub: 'blocs calcaires',
        sig: [{ id: 'r4a', sp: 'mousse-seuil', renouv: true }] },
      { id: 'r5', nom: 'La Bouche', x: 84, y: 62, z: 34,
        t: 13.8, ph: 8.0, sal: 31.2, lux: 130, cour: 1.9, sub: 'porche, sable coquillier',
        lien: { zone: 'marge', node: 'm1' },
        arrivee: "Le porche. De l'autre côté, c'est la mer ouverte. On dirait une bouche, et je n'arrive pas à décider si elle avale ou si elle parle." },
      { id: 'r6', nom: 'Fissure nord', x: 18, y: 40, z: 31,
        t: 9.2, ph: 7.8, sal: 0.3, lux: 6, cour: 1.1, sub: 'diaclase ouverte',
        lien: { zone: 'galerie', node: 'g1' },
        arrivee: "La fissure remonte le courant. C'est par là que l'eau arrive, donc c'est par là qu'on remonte le massif." },
      { id: 'r7', nom: 'Banc de graviers', x: 46, y: 8, z: 19,
        t: 9.3, ph: 7.9, sal: 0.4, lux: 190, cour: 0.7, sub: 'graviers triés',
        sig: [{ id: 'r7a', sp: 'porte-lampe', renouv: true }] },
      { id: 'r8', nom: 'Ombre du surplomb', x: 62, y: 78, z: 40, sombre: true,
        t: 12.4, ph: 7.6, sal: 22.0, lux: 0, cour: 0.2, sub: 'voûte, sédiment fin',
        sig: [{ id: 'r8a', sp: 'porte-lampe', renouv: true }, { id: 'r8b', sp: 'filandre' }] },
    ],
    edges: [['r1','r2'],['r1','r7'],['r2','r3'],['r2','r4'],['r4','r6'],['r3','r5'],['r3','r8'],['r4','r3'],['r8','r5'],['r7','r2']],
  },

  /* ======================= 2. LA GALERIE NOYÉE =========================== */
  galerie: {
    id: 'galerie', nom: 'La Galerie noyée', biome: 'karst', mesure: 'profondeur',
    sous: 'Réseau actif — noyé sur toute sa longueur',
    milieu: 'noye', entree: 'g1',
    resume: 'Une conduite forcée de deux kilomètres, sans surface libre, sans lumière, sans indulgence.',
    o2: 1.5, energie: 1.15,
    nodes: [
      { id: 'g1', nom: 'Entrée basse', x: 14, y: 10, z: 44,
        t: 9.1, ph: 7.8, sal: 0.3, lux: 3, cour: 1.2, sub: 'calcaire corrodé',
        lien: { zone: 'resurgence', node: 'r6' },
        arrivee: "Plus de lumière du tout. À partir d'ici, ce que je sais du monde, c'est toi qui me le dis." },
      { id: 'g2', nom: 'Méandre', x: 32, y: 26, z: 52,
        t: 9.0, ph: 7.8, sal: 0.3, lux: 0, cour: 1.6, sub: 'coups de gouge',
        sig: [{ id: 'g2a', sp: 'perce-roche', renouv: true }] },
      { id: 'g3', nom: 'La Trémie', x: 52, y: 34, z: 61,
        t: 8.9, ph: 7.7, sal: 0.3, lux: 0, cour: 0.4, sub: 'effondrement colmaté',
        verrou: { outil: 'acide', txt: "Bouchon de calcite. Épaisseur estimée : quarante centimètres. Je ne passe pas au chausse-pied." },
        sig: [{ id: 'g3a', sp: 'perce-roche' }] },
      { id: 'g4', nom: 'Le Puits', x: 70, y: 62, z: 78, sombre: true,
        t: 8.7, ph: 7.7, sal: 0.4, lux: 0, cour: 0.2, sub: 'puits noyé, parois lisses',
        sig: [{ id: 'g4a', sp: 'anguillon' }] },
      { id: 'g5', nom: 'Salle des orgues', x: 46, y: 58, z: 71,
        t: 8.8, ph: 7.8, sal: 0.3, lux: 0, cour: 0.9, sub: 'grande salle, fond plat',
        arrivee: "Il y a un son. Quarante hertz, peut-être moins. Je ne l'entends pas, je le sens dans le plastron. La salle chante.",
        sig: [{ id: 'g5a', sp: 'orgue-blanc' }, { id: 'g5b', sp: 'anguillon' }] },
      { id: 'g6', nom: 'Siphon aval', x: 86, y: 84, z: 88, sombre: true,
        t: 8.6, ph: 7.6, sal: 0.5, lux: 0, cour: 0.1, sub: 'point bas, argile',
        sig: [{ id: 'g6a', sp: 'porte-lampe', renouv: true }, { id: 'g6b', sp: 'orgue-blanc' }] },
      { id: 'g7', nom: 'Diaclase', x: 24, y: 54, z: 66,
        t: 8.9, ph: 7.8, sal: 0.3, lux: 0, cour: 0.7, sub: 'fracture verticale',
        sig: [{ id: 'g7a', sp: 'mousse-seuil', renouv: true }] },
      { id: 'g8', nom: 'La Cheminée', x: 60, y: 16, z: 55,
        t: 9.3, ph: 7.9, sal: 0.2, lux: 0, cour: 0.5, sub: 'conduit ascendant',
        lien: { zone: 'aven', node: 'a1' },
        arrivee: "Le conduit monte. Franchement, il monte : soixante degrés sur quarante mètres. Et il y a de l'air au-dessus — la sonde me donne une interface eau-air à moins vingt." },
    ],
    edges: [['g1','g2'],['g2','g7'],['g2','g3'],['g3','g5'],['g7','g5'],['g5','g4'],['g4','g6'],['g5','g6'],['g3','g8'],['g2','g8']],
  },

  /* ======================= 3. L'AVEN ===================================== */
  aven: {
    id: 'aven', nom: 'L’Aven', biome: 'karst', mesure: 'profondeur',
    sous: 'Salle exondée — atmosphère respirable',
    milieu: 'aerien', entree: 'a1',
    resume: 'Une cloche d’air à soixante mètres sous la forêt. Quelqu’un y a vécu.',
    o2: -3.2, energie: 0.9,
    nodes: [
      { id: 'a1', nom: 'Plage de galets', x: 22, y: 74, z: 58, relais: true,
        t: 11.0, ph: 7.9, sal: 0.1, lux: 0, cour: 0.0, sub: 'galets, air saturé',
        lien: { zone: 'galerie', node: 'g8' },
        arrivee: "J'ai enlevé le casque. L'air sent la pierre mouillée et quelque chose de sucré. Il fait onze degrés. Je peux rester ici aussi longtemps que je veux." },
      { id: 'a2', nom: 'Camp Kessel', x: 46, y: 62, z: 56,
        t: 11.1, ph: 7.9, sal: 0.1, lux: 0, cour: 0.0, sub: 'sol aménagé',
        arrivee: "Un campement. Bâché, rangé, propre. Deux cent quatre-vingts jours d'affilée quelqu'un a plié ses affaires ici avant de dormir." },
      { id: 'a3', nom: 'Paroi gravée', x: 68, y: 46, z: 52,
        t: 11.0, ph: 7.9, sal: 0.1, lux: 0, cour: 0.0, sub: 'calcite, gravures fraîches',
        sig: [{ id: 'a3a', sp: 'cierge' }] },
      { id: 'a4', nom: 'Puits de jour', x: 78, y: 18, z: 22,
        t: 13.6, ph: 7.8, sal: 0.1, lux: 1400, cour: 0.0, sub: 'cheminée d’effondrement',
        lien: { zone: 'racines', node: 's1' },
        arrivee: "De la lumière. Une colonne de jour qui tombe de vingt-deux mètres et où la poussière tourne. Il y a une forêt là-haut." },
      { id: 'a5', nom: 'Lac suspendu', x: 34, y: 34, z: 46,
        t: 10.4, ph: 8.1, sal: 0.1, lux: 12, cour: 0.0, sub: 'vasque perchée',
        sig: [{ id: 'a5a', sp: 'cierge' }, { id: 'a5b', sp: 'filandre' }] },
    ],
    edges: [['a1','a2'],['a2','a3'],['a2','a5'],['a3','a4'],['a5','a4'],['a1','a5']],
  },

  /* ======================= 4. LA MARGE =================================== */
  marge: {
    id: 'marge', nom: 'La Marge', biome: 'ocean', mesure: 'profondeur',
    sous: 'Plateau côtier — jusqu’au tombant',
    milieu: 'noye', entree: 'm1',
    resume: 'Le plateau, la prairie, les champs de loges, et le bord du vide.',
    o2: 1.0, energie: 1.0,
    nodes: [
      { id: 'm1', nom: 'Sortie de bouche', x: 10, y: 16, z: 18,
        t: 14.1, ph: 8.1, sal: 33.8, lux: 4200, cour: 1.5, sub: 'sable coquillier',
        lien: { zone: 'resurgence', node: 'r5' },
        arrivee: "Mer ouverte. Après trois jours de plafond, le ciel me fait un effet physique désagréable." },
      { id: 'm2', nom: 'Prairie de rubans', x: 28, y: 10, z: 24,
        t: 13.9, ph: 8.1, sal: 34.0, lux: 3100, cour: 0.8, sub: 'herbier dense',
        sig: [{ id: 'm2a', sp: 'ruban-double' }, { id: 'm2b', sp: 'vessie-marge', renouv: true }] },
      { id: 'm3', nom: 'Balise 2', x: 20, y: 40, z: 30, relais: true,
        t: 13.4, ph: 8.1, sal: 34.1, lux: 1900, cour: 0.9, sub: 'ancrage, fond mixte',
        arrivee: "La deuxième balise du Consortium. Elle recharge, elle enregistre, et elle transmet — même ce que je ne lui demande pas." },
      { id: 'm4', nom: 'Champ de loges', x: 46, y: 34, z: 38,
        t: 12.8, ph: 8.0, sal: 34.2, lux: 900, cour: 0.5, sub: 'pavage de coques',
        sig: [{ id: 'm4a', sp: 'loge-mere' }, { id: 'm4b', sp: 'ruban-double' }] },
      { id: 'm5', nom: 'Courant du sud', x: 34, y: 62, z: 30,
        t: 12.2, ph: 8.0, sal: 34.6, lux: 1100, cour: 2.6, sub: 'pleine eau, veine rapide',
        sig: [{ id: 'm5a', sp: 'pale-carriere' }] },
      { id: 'm6', nom: 'Récif mort', x: 64, y: 56, z: 44,
        t: 12.0, ph: 7.9, sal: 34.4, lux: 420, cour: 0.6, sub: 'squelette carbonaté',
        sig: [{ id: 'm6a', sp: 'dentelle-morte' }, { id: 'm6b', sp: 'vessie-marge', renouv: true }] },
      { id: 'm7', nom: 'Le Tombant', x: 78, y: 74, z: 70,
        t: 10.9, ph: 7.9, sal: 34.7, lux: 60, cour: 1.2, sub: 'rupture de pente',
        sig: [{ id: 'm7a', sp: 'lest-vivant', renouv: true }, { id: 'm7b', sp: 'pale-carriere' }],
        arrivee: "Le plateau s'arrête. D'un pas à l'autre on passe de soixante-dix mètres à huit cents. Le sondeur met une seconde et demie à répondre et cette seconde et demie me retourne l'estomac." },
      { id: 'm8', nom: 'Bord de fosse', x: 90, y: 90, z: 96,
        t: 9.8, ph: 7.9, sal: 34.8, lux: 4, cour: 0.4, sub: 'palier, sédiment',
        requis: 'carter',
        lien: { zone: 'fosse', node: 'f1' } },
    ],
    edges: [['m1','m2'],['m1','m3'],['m2','m4'],['m3','m4'],['m3','m5'],['m5','m6'],['m4','m6'],['m6','m7'],['m5','m7'],['m7','m8']],
  },

  /* ======================= 5. LA FOSSE =================================== */
  fosse: {
    id: 'fosse', nom: 'La Fosse', biome: 'ocean', mesure: 'profondeur',
    sous: 'Bassin d’effondrement — sources hydrothermales',
    milieu: 'noye', entree: 'f1',
    resume: 'Huit cents mètres de noir, chauffés par en dessous.',
    o2: 1.35, energie: 1.3,
    nodes: [
      { id: 'f1', nom: 'Palier 300', x: 12, y: 12, z: 300, relais: true,
        t: 6.2, ph: 7.8, sal: 34.9, lux: 0, cour: 0.3, sub: 'paroi verticale',
        lien: { zone: 'marge', node: 'm8' },
        arrivee: "Trois cents mètres. Le carter grince à chaque palier et je préfère croire que c'est normal." },
      { id: 'f2', nom: 'Fumeur tiède', x: 34, y: 34, z: 480,
        t: 24.0, ph: 6.9, sal: 35.1, lux: 0, cour: 0.6, sub: 'anhydrite, diffuseurs',
        sig: [{ id: 'f2a', sp: 'blanc-fumeur' }, { id: 'f2b', sp: 'filandre' }] },
      { id: 'f3', nom: 'Tapis blanc', x: 20, y: 56, z: 510,
        t: 22.4, ph: 7.0, sal: 35.0, lux: 0, cour: 0.2, sub: 'tapis microbien',
        sig: [{ id: 'f3a', sp: 'blanc-fumeur' }] },
      { id: 'f4', nom: 'Cheminée noire', x: 56, y: 60, z: 640,
        t: 41.0, ph: 5.4, sal: 35.4, lux: 0, cour: 1.0, sub: 'sulfures massifs',
        sig: [{ id: 'f4a', sp: 'poele-noire' }, { id: 'f4b', sp: 'lest-vivant', renouv: true }] },
      { id: 'f5', nom: 'Plaine de boue', x: 40, y: 80, z: 700, sombre: true,
        t: 5.1, ph: 7.7, sal: 34.9, lux: 0, cour: 0.1, sub: 'boue à foraminifères',
        sig: [{ id: 'f5a', sp: 'porte-lampe', renouv: true }] },
      { id: 'f6', nom: 'Le Noyau', x: 76, y: 92, z: 880,
        t: 8.8, ph: 7.4, sal: 35.0, lux: 0, cour: 0.0, sub: 'indéterminé',
        verrou: { outil: 'lest', txt: "Une pycnocline très nette à huit cent quarante. Je flotte dessus comme sur un plancher. Il me faut du poids." },
        sig: [{ id: 'f6a', sp: 'noyau' }],
        arrivee: "Le fond est chaud, et il est régulier. Pas « à peu près » régulier. Régulier au centimètre, sur toute la portée du sondeur." },
    ],
    edges: [['f1','f2'],['f1','f3'],['f2','f3'],['f2','f4'],['f3','f5'],['f4','f5'],['f4','f6'],['f5','f6']],
  },

  /* ======================= 6. LES RACINES ================================ */
  racines: {
    id: 'racines', nom: 'Les Racines', biome: 'canopee', mesure: 'altitude',
    sous: 'Sol forestier et contreforts — sous la canopée',
    milieu: 'aerien', entree: 's1',
    resume: 'Le plancher de la forêt : litière, contreforts, et la première branche à trente mètres.',
    o2: -2.4, energie: 1.5,
    nodes: [
      { id: 's1', nom: 'Sortie de l’aven', x: 16, y: 82, z: 2, relais: true,
        t: 18.2, ph: 6.4, sal: 0.0, lux: 900, cour: 0.0, sub: 'éboulis, fougères',
        lien: { zone: 'aven', node: 'a4' },
        arrivee: "Dehors. Enfin, dehors sous cent mètres de feuillage — la lumière arrive verte et il pleut alors qu'il ne pleut pas." },
      { id: 's2', nom: 'Litière', x: 36, y: 88, z: 1,
        t: 18.6, ph: 6.1, sal: 0.0, lux: 420, cour: 0.0, sub: 'humus profond',
        sig: [{ id: 's2a', sp: 'crampon', renouv: true }] },
      { id: 's3', nom: 'Contrefort', x: 56, y: 66, z: 12,
        t: 18.1, ph: 6.3, sal: 0.0, lux: 610, cour: 0.0, sub: 'racine-planche',
        sig: [{ id: 's3a', sp: 'chanteur-fut' }, { id: 's3b', sp: 'crampon', renouv: true }] },
      { id: 's4', nom: 'Gouffre secondaire', x: 30, y: 52, z: -8, sombre: true,
        t: 14.0, ph: 6.8, sal: 0.0, lux: 0, cour: 0.0, sub: 'aven bouché',
        sig: [{ id: 's4a', sp: 'cierge' }, { id: 's4b', sp: 'filandre' }] },
      { id: 's5', nom: 'Souche creuse', x: 70, y: 40, z: 4,
        t: 17.4, ph: 6.2, sal: 0.0, lux: 300, cour: 0.0, sub: 'bois mort debout',
        sig: [{ id: 's5a', sp: 'chanteur-fut' }] },
      { id: 's6', nom: 'Fût maître', x: 84, y: 16, z: 30,
        t: 17.9, ph: 6.3, sal: 0.0, lux: 1200, cour: 0.0, sub: 'écorce fissurée',
        requis: 'crampons',
        lien: { zone: 'canopee', node: 'c1' },
        arrivee: "Le tronc fait onze mètres de diamètre à la base. La première branche est à quarante-huit mètres. Je ne monte pas ça avec les mains." },
    ],
    edges: [['s1','s2'],['s1','s4'],['s2','s3'],['s4','s3'],['s3','s5'],['s5','s6'],['s3','s6']],
  },

  /* ======================= 7. LA CANOPÉE ================================= */
  canopee: {
    id: 'canopee', nom: 'La Canopée', biome: 'canopee', mesure: 'altitude',
    sous: 'Strates hautes — jusqu’au plafond de nuage',
    milieu: 'aerien', entree: 'c1',
    resume: 'Un archipel suspendu. Chaque fourche est une île, et le brouillard est la mer.',
    o2: -1.8, energie: 1.7,
    nodes: [
      { id: 'c1', nom: 'Première fourche', x: 18, y: 84, z: 48, relais: true,
        t: 17.0, ph: 6.4, sal: 0.0, lux: 2400, cour: 0.4, sub: 'bois vif, mousses',
        lien: { zone: 'racines', node: 's6' },
        arrivee: "Quarante-huit mètres. Je suis assise dans une fourche large comme une chambre et il y a un lac de trente litres à ma gauche." },
      { id: 'c2', nom: 'Terrasse d’épiphytes', x: 40, y: 68, z: 62,
        t: 16.4, ph: 6.5, sal: 0.0, lux: 5200, cour: 0.7, sub: 'tapis épiphyte',
        sig: [{ id: 'c2a', sp: 'citerne' }, { id: 'c2b', sp: 'crampon', renouv: true }] },
      { id: 'c3', nom: 'Réservoir suspendu', x: 22, y: 48, z: 70, relais: true,
        t: 16.0, ph: 6.6, sal: 0.0, lux: 3800, cour: 0.3, sub: 'coupes pleines',
        arrivee: "Quarante litres d'eau douce et saturée d'oxygène, à soixante-dix mètres du sol. Je peux boire, remplir, souffler. Je ne vais pas m'excuser d'appeler ça un relais.",
        sig: [{ id: 'c3a', sp: 'citerne' }, { id: 'c3b', sp: 'semeur-brume' }] },
      { id: 'c4', nom: 'Voile de brume', x: 58, y: 34, z: 85,
        t: 14.2, ph: 6.7, sal: 0.0, lux: 6100, cour: 1.8, sub: 'nappe de soies',
        verrou: { outil: 'ballon', txt: "Il manque huit mètres de vide entre la branche et la nappe. Huit mètres que je ne saute pas." },
        sig: [{ id: 'c4a', sp: 'voile-haute' }, { id: 'c4b', sp: 'semeur-brume' }] },
      { id: 'c5', nom: 'La Cime', x: 84, y: 12, z: 118,
        t: 12.8, ph: 6.8, sal: 0.0, lux: 9400, cour: 3.1, sub: 'cime exposée',
        sig: [{ id: 'c5a', sp: 'manteau' }, { id: 'c5b', sp: 'voile-haute' }],
        arrivee: "Cent dix-huit mètres. Plus rien au-dessus que le nuage, et le nuage est à trois mètres. Je vois le massif entier d'ici. Je vois où on est allés." },
    ],
    edges: [['c1','c2'],['c1','c3'],['c2','c3'],['c2','c4'],['c3','c4'],['c4','c5']],
  },
};

export const ZONE_ORDER = ['racines', 'canopee', 'aven', 'resurgence', 'galerie', 'marge', 'fosse'];

/** Ordre vertical réel, pour la carte générale : de la cime au fond de fosse. */
export const STRATA = [
  { zone: 'canopee',    ecart: '+48 à +118 m' },
  { zone: 'racines',    ecart: '−8 à +30 m' },
  { zone: 'aven',       ecart: '−22 à −58 m' },
  { zone: 'resurgence', ecart: '−14 à −40 m' },
  { zone: 'galerie',    ecart: '−44 à −88 m' },
  { zone: 'marge',      ecart: '−18 à −96 m' },
  { zone: 'fosse',      ecart: '−300 à −880 m' },
];

export function nodeOf(zoneId, nodeId) {
  return ZONES[zoneId].nodes.find((n) => n.id === nodeId) || null;
}

/** Voisins directs d'un nœud dans son secteur. */
export function neighbours(zoneId, nodeId) {
  const z = ZONES[zoneId];
  const out = [];
  for (const [a, b] of z.edges) {
    if (a === nodeId) out.push(b);
    else if (b === nodeId) out.push(a);
  }
  return out;
}

export const allSignatures = () =>
  Object.values(ZONES).flatMap((z) => z.nodes.flatMap((n) => n.sig || []));
