/** Constantes de bord. Tout ce qui se règle se règle ici. */

export const DEPART = { ox: 100, en: 100, soute: 6 };
export const PLEIN = 100;

/** Coûts fixes, en points de réserve, et en minutes de mission. */
export const COUT = {
  sondeTopo:  { en: 4,  ox: 0.5, min: 4 },
  sondeBio:   { en: 7,  ox: 1.0, min: 7 },
  prelevement:{ en: 3,  ox: 2.0, min: 12 },
  analyse:    { en: 9,  ox: 0.0, min: 45 },
  conversion: { en: 0,  ox: 0.0, min: 20 },
  outil:      { en: 2,  ox: 1.0, min: 15 },
  transit:    { en: 6,  ox: 3.0, min: 30 },
};

/** Trajet : part fixe + part proportionnelle à la distance sur la carte. */
export const VOYAGE = {
  enFixe: 2.0, enParUnite: 0.14,
  oxFixe: 1.5, oxParUnite: 0.10,
  courantFacteur: 0.35,   // ×(1 + cour·f) sur l'énergie
  monteeParMetre: 0.09,   // énergie, en milieu aérien, par mètre gagné
  minParUnite: 1.6,
};

export const PORTEE_SONDE = { base: 36, large: 58 };

export const SEUIL_BAS = 22;      // les jauges passent au rouge
export const REDUCTION_FILTRE = 0.35;

export const SYSTEMES = {
  filtre:   { nom: 'Filtre branchial',   desc: 'Consommation d’oxygène −35 %.',       par: 'vessie-marge' },
  sonde:    { nom: 'Sonde large',        desc: 'Portée des sondes +60 %.',            par: 'chanteur-fut' },
  soute:    { nom: 'Soute étendue',      desc: 'Deux emplacements supplémentaires.',  par: 'loge-mere' },
  crampons: { nom: 'Crampons rhizoïdes', desc: 'Ascension des fûts — accès canopée.', par: 'crampon' },
  carter:   { nom: 'Carter renforcé',    desc: 'Profondeur admissible 900 m.',        par: null },
};

/** Outils : type porté par un échantillon → ce qu'il ouvre. */
export const OUTILS = {
  lampe:  { nom: 'Lampe vive',     usage: 'éclaire un nœud aveugle' },
  acide:  { nom: 'Rosette active', usage: 'dissout un bouchon de calcite' },
  ballon: { nom: 'Vessie pleine',  usage: 'franchit un vide, recharge l’oxygène' },
  lest:   { nom: 'Nodule dense',   usage: 'traverse une pycnocline' },
  crampons: { nom: 'Griffes vives', usage: 'greffe les appuis d’ascension' },
};

export const TOLERANCE_CAP = 7;   // degrés
export const CLE_SAUVEGARDE = 'resurgence.v1';
