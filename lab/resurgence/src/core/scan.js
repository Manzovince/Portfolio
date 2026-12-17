import { COUT, PORTEE_SONDE } from '../config.js';
import { ZONES } from '../data/zones.js';
import { K, depense } from './state.js';
import { distance } from './nav.js';

export const portee = (s) => (s.systemes.sonde ? PORTEE_SONDE.large : PORTEE_SONDE.base);

/** Sonde topographique : révèle les nœuds dans le rayon. */
export function sondeTopo(s) {
  const z = ZONES[s.zone];
  const ici = z.nodes.find((n) => n.id === s.node);
  depense(s, COUT.sondeTopo);
  const neufs = [];
  for (const n of z.nodes) {
    if (s.vus[K(z.id, n.id)]) continue;
    if (distance(ici, n) <= portee(s)) { s.vus[K(z.id, n.id)] = true; neufs.push(n); }
  }
  return neufs;
}

/**
 * Sonde biologique : révèle les signatures des nœuds déjà vus et à portée.
 * Un nœud `sombre` refuse de rendre ses signatures tant qu'il n'est pas éclairé.
 */
export function sondeBio(s) {
  const z = ZONES[s.zone];
  const ici = z.nodes.find((n) => n.id === s.node);
  depense(s, COUT.sondeBio);
  const neuves = [];
  const aveugles = [];
  for (const n of z.nodes) {
    if (!s.vus[K(z.id, n.id)] || !n.sig) continue;
    if (distance(ici, n) > portee(s)) continue;
    if (n.sombre && !s.flags['eclaire:' + K(z.id, n.id)]) { aveugles.push(n); continue; }
    for (const sg of n.sig) {
      if (s.sigVues[sg.id]) continue;
      s.sigVues[sg.id] = true;
      neuves.push({ node: n, sig: sg });
    }
  }
  return { neuves, aveugles };
}

export const signaturesVisibles = (s, n) => {
  if (!n.sig) return [];
  if (n.sombre && !s.flags['eclaire:' + K(s.zone, n.id)]) return [];
  return n.sig.filter((sg) => s.sigVues[sg.id]);
};

export const prelevable = (s, sg) => !s.sigPris[sg.id];
