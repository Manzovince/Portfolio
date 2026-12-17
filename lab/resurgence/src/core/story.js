import { BEATS } from '../data/story.js';
import { ZONES, neighbours } from '../data/zones.js';
import { SPECIES, BY_ID } from '../data/species.js';
import { COUT } from '../config.js';
import { K, refaitLePlein, reveleAutour, souteLibre } from './state.js';
import { blocage } from './nav.js';
import { signaturesVisibles, prelevable } from './scan.js';

export const nbFiches = (s) => Object.keys(s.fiches).length;
export const nbApercus = (s) => Object.keys(s.apercus).length;
export const totalEspeces = SPECIES.length;

/** Scènes déclenchées par l'état, dans l'ordre où elles doivent passer. */
export function declencheurs(s) {
  const out = [];
  const once = (id, cond) => { if (cond && !s.beats[id]) out.push(id); };

  once('intro', true);
  once('nom', nbFiches(s) >= 4);
  once('consortium-1', nbApercus(s) >= 6);

  for (const z of Object.keys(ZONES)) {
    if (z === 'resurgence') continue;
    once(`z-${z}`, ZONES[z].nodes.some((n) => s.visites[K(z, n.id)]));
  }
  once('camp', s.visites[K('aven', 'a2')]);
  once('paroi', s.visites[K('aven', 'a3')]);
  once('carter', !s.systemes.carter && nbFiches(s) >= 5 && s.visites[K('marge', 'm7')] && estAuRelais(s));
  once('finale', s.visites[K('canopee', 'c5')] && s.fiches.noyau);

  return out;
}

export function estAuRelais(s) {
  const n = ZONES[s.zone].nodes.find((x) => x.id === s.node);
  return !!(n && n.relais);
}

export const scenesDe = (id) => (BEATS[id] ? BEATS[id].scenes : null);

/** Applique les effets d'un choix. */
export function applique(s, eff = {}) {
  if (eff.nom) s.nom = eff.nom;
  if (eff.flag) s.flags[eff.flag] = true;
  if (eff.systeme) s.systemes[eff.systeme] = true;
  if (typeof eff.energie === 'number') s.en = Math.max(0, Math.min(100, s.en + eff.energie));
  if (typeof eff.oxygene === 'number') s.ox = Math.max(0, Math.min(100, s.ox + eff.oxygene));
  if (eff.fin) s.fin = eff.fin;
}

export function choixDisponible(s, opt) {
  if (!opt.requis) return true;
  if (typeof opt.requis.analyses === 'number' && nbFiches(s) < opt.requis.analyses) return false;
  return true;
}

/**
 * Immobilisée : plus de quoi bouger, rien à brûler, aucun relais sous le pied.
 *
 * Le zéro n'est pas le vrai seuil de détresse. On peut très bien s'arrêter à
 * 1 % d'énergie, soute vide : plus aucune dépense n'est payable, donc le zéro
 * n'arrive jamais, donc le repli ne se déclenche jamais et la partie se termine
 * sans le dire. C'est cet état-là qu'il faut détecter, pas la réserve à sec.
 */
export function estBloque(s) {
  if (s.fin) return false;
  const z = ZONES[s.zone];
  const ici = z.nodes.find((n) => n.id === s.node);
  if (!ici) return false;

  if (ici.relais) return false;                                  // on recharge sur place
  if (ici.lien && s.en >= COUT.transit.en && s.ox >= COUT.transit.ox) return false;

  for (const vid of neighbours(s.zone, s.node))
    if (!blocage(s, z.nodes.find((n) => n.id === vid))) return false;

  // brûler ce qu'on porte peut suffire à repartir
  for (const e of s.soute) {
    const r = BY_ID[e.sp].rendement;
    if (r.energie > 0 || r.oxygene > 0) return false;
  }
  // ou aller chercher de quoi brûler, ici même
  if (souteLibre(s) > 0 && s.en >= COUT.prelevement.en && s.ox >= COUT.prelevement.ox &&
      signaturesVisibles(s, ici).some((sg) => prelevable(s, sg) && BY_ID[sg.sp].rendement.energie > 0))
    return false;

  return true;
}

/**
 * Réserve épuisée : la combinaison rapatrie au dernier relais connu du secteur
 * et purge la soute pour y arriver. Rien n'est perdu du catalogue.
 */
export function repli(s) {
  const z = ZONES[s.zone];
  const relais = z.nodes.filter((n) => n.relais && s.visites[K(z.id, n.id)]);
  let cible = relais[0];
  if (!cible) {
    // aucun relais atteint dans ce secteur : on ressort par l'entrée
    cible = z.nodes.find((n) => n.id === z.entree);
  }
  s.node = cible.id;
  s.cible = null;
  const perdus = s.soute.length;
  s.soute = [];
  s.visites[K(s.zone, s.node)] = true;
  reveleAutour(s, s.zone, s.node);
  refaitLePlein(s);
  s.t += 180;
  return { cible, perdus };
}
