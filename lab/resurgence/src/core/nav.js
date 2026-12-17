import { VOYAGE, COUT, TOLERANCE_CAP, REDUCTION_FILTRE, SYSTEMES } from '../config.js';
import { ZONES, nodeOf, neighbours } from '../data/zones.js';
import { K, depense, reveleAutour } from './state.js';

/** Cap en degrés, 0 = nord (haut de l'écran), sens horaire. */
export function cap(from, to) {
  const d = (Math.atan2(to.x - from.x, from.y - to.y) * 180) / Math.PI;
  return (d + 360) % 360;
}

export const ecartCap = (a, b) => {
  const d = Math.abs(((a - b + 540) % 360) - 180);
  return d;
};

export const aligne = (s, from, to) => ecartCap(s.cap, cap(from, to)) <= TOLERANCE_CAP;

export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Ce que coûte un déplacement, avant dépense. Le milieu aérien peut rendre de l'O₂. */
export function coutVoyage(s, from, to) {
  const z = ZONES[s.zone];
  const d = distance(from, to);
  let en = (VOYAGE.enFixe + d * VOYAGE.enParUnite) * z.energie;
  en *= 1 + (to.cour || 0) * VOYAGE.courantFacteur;
  if (z.mesure === 'altitude') {
    const monte = Math.max(0, (to.z || 0) - (from.z || 0));
    en += monte * VOYAGE.monteeParMetre;
  }
  let ox = (VOYAGE.oxFixe + d * VOYAGE.oxParUnite) * z.o2;
  if (ox > 0 && s.systemes.filtre) ox *= 1 - REDUCTION_FILTRE;
  return { en: r(en), ox: r(ox), min: Math.round(6 + d * VOYAGE.minParUnite) };
}

const r = (v) => Math.round(v * 10) / 10;

/** Pourquoi on ne peut pas y aller — null si on peut. */
export function blocage(s, to) {
  if (!neighbours(s.zone, s.node).includes(to.id)) return 'hors de portée directe';
  if (to.requis && !s.systemes[to.requis]) return `${SYSTEMES[to.requis].nom.toLowerCase()} requis`;
  if (to.verrou && !s.flags['ouvert:' + K(s.zone, to.id)]) return 'passage obstrué';
  const c = coutVoyage(s, nodeOf(s.zone, s.node), to);
  if (c.en > s.en) return 'énergie insuffisante';
  if (c.ox > 0 && c.ox > s.ox) return 'oxygène insuffisant';
  return null;
}

export function voyage(s, toId) {
  const from = nodeOf(s.zone, s.node);
  const to = nodeOf(s.zone, toId);
  depense(s, coutVoyage(s, from, to));
  s.node = toId;
  s.cible = null;
  s.visites[K(s.zone, toId)] = true;
  reveleAutour(s, s.zone, toId);
  return to;
}

/** Franchit un lien inter-secteur. Renvoie le nouveau secteur. */
export function transit(s) {
  const n = nodeOf(s.zone, s.node);
  if (!n.lien) return null;
  depense(s, COUT.transit);
  s.zone = n.lien.zone;
  s.node = n.lien.node;
  s.cible = null;
  s.visites[K(s.zone, s.node)] = true;
  reveleAutour(s, s.zone, s.node);
  return ZONES[s.zone];
}
