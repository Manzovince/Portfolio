import { DEPART, PLEIN } from '../config.js';
import { ZONES } from '../data/zones.js';

export const K = (zone, node) => `${zone}/${node}`;

export function nouvellePartie() {
  const s = {
    v: 1,
    nom: 'UA-04',
    zone: 'resurgence', node: 'r1',
    ox: DEPART.ox, en: DEPART.en,
    cap: 90, cible: null,
    soute: [],
    vus: {}, visites: {},
    sigVues: {}, sigPris: {},
    apercus: {}, fiches: {},
    systemes: {}, flags: {}, beats: {},
    t: 0, fin: null,
  };
  reveleAutour(s, 'resurgence', 'r1');
  s.visites[K('resurgence', 'r1')] = true;
  return s;
}

/** Le nœud courant est toujours connu, ainsi que ses voisins immédiats. */
export function reveleAutour(s, zoneId, nodeId) {
  s.vus[K(zoneId, nodeId)] = true;
  for (const [a, b] of ZONES[zoneId].edges) {
    if (a === nodeId) s.vus[K(zoneId, b)] = true;
    if (b === nodeId) s.vus[K(zoneId, a)] = true;
  }
}

export const zoneCourante = (s) => ZONES[s.zone];
export const nodeCourant = (s) => ZONES[s.zone].nodes.find((n) => n.id === s.node);

export const capaciteSoute = (s) => DEPART.soute + (s.systemes.soute ? 2 : 0);
export const souteLibre = (s) => capaciteSoute(s) - s.soute.length;

export const aVu = (s, zoneId, nodeId) => !!s.vus[K(zoneId, nodeId)];
export const aVisite = (s, zoneId, nodeId) => !!s.visites[K(zoneId, nodeId)];

/** Un secteur est atteint dès qu'un de ses nœuds a été visité. */
export const zoneOuverte = (s, zoneId) =>
  ZONES[zoneId].nodes.some((n) => s.visites[K(zoneId, n.id)]);

export function depense(s, { en = 0, ox = 0, min = 0 }) {
  s.en = Math.max(0, Math.min(PLEIN, s.en - en));
  s.ox = Math.max(0, Math.min(PLEIN, s.ox - ox));
  s.t += min;
}

export function refaitLePlein(s) {
  s.ox = PLEIN;
  s.en = PLEIN;
}

export const horloge = (s) => {
  const h = Math.floor(s.t / 60);
  const m = Math.floor(s.t % 60);
  return `T+${String(h).padStart(3, '0')}:${String(m).padStart(2, '0')}`;
};
