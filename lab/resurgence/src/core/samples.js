import { COUT, PLEIN, SYSTEMES } from '../config.js';
import { BY_ID } from '../data/species.js';
import { ZONES, nodeOf } from '../data/zones.js';
import { K, depense, souteLibre } from './state.js';

let compteur = 0;
const uid = () => `e${++compteur}`;

/** Prélève une signature. L'échantillon ne porte pas encore de nom d'espèce. */
export function preleve(s, sg) {
  if (souteLibre(s) <= 0) return { err: 'soute pleine' };
  if (s.sigPris[sg.id]) return { err: 'déjà prélevé' };
  const sp = BY_ID[sg.sp];
  depense(s, COUT.prelevement);
  if (!sg.renouv) s.sigPris[sg.id] = true;
  s.apercus[sg.sp] = true;
  s.soute.push({ uid: uid(), sp: sg.sp, outil: sp.outil ? sp.outil.type : null });
  return { sp };
}

/** L'analyse verse la fiche au catalogue et consomme l'échantillon. */
export function analyse(s, uidEch) {
  const i = s.soute.findIndex((e) => e.uid === uidEch);
  if (i < 0) return { err: 'introuvable' };
  const e = s.soute[i];
  if (COUT.analyse.en > s.en) return { err: 'énergie insuffisante' };
  const sp = BY_ID[e.sp];
  const deja = !!s.fiches[e.sp];
  depense(s, COUT.analyse);
  s.soute.splice(i, 1);
  s.fiches[e.sp] = true;
  const systeme = Object.entries(SYSTEMES).find(([, v]) => v.par === e.sp);
  let debloque = null;
  if (systeme && !s.systemes[systeme[0]]) { s.systemes[systeme[0]] = true; debloque = systeme[0]; }
  return { sp, deja, debloque, cle: deja ? null : sp.cle || null };
}

/** Brûler un échantillon : de l'énergie, de l'oxygène, et une fiche en moins. */
export function convertit(s, uidEch, vers) {
  const i = s.soute.findIndex((e) => e.uid === uidEch);
  if (i < 0) return { err: 'introuvable' };
  const e = s.soute[i];
  const sp = BY_ID[e.sp];
  const gain = vers === 'ox' ? sp.rendement.oxygene : sp.rendement.energie;
  if (gain <= 0) return { err: 'rendement nul' };
  depense(s, COUT.conversion);
  s.soute.splice(i, 1);
  if (vers === 'ox') s.ox = Math.min(PLEIN, s.ox + gain);
  else s.en = Math.min(PLEIN, s.en + gain);
  return { sp, gain, vers };
}

/**
 * Emploi d'un outil sur le nœud courant ou sur une cible adjacente.
 * `lampe` éclaire, les autres ouvrent un verrou du même type.
 */
export function utilise(s, uidEch, cibleId) {
  const i = s.soute.findIndex((e) => e.uid === uidEch);
  if (i < 0) return { err: 'introuvable' };
  const e = s.soute[i];
  const sp = BY_ID[e.sp];
  if (!sp.outil) return { err: 'pas un outil' };
  const t = sp.outil.type;

  if (t === 'crampons') {
    depense(s, COUT.outil);
    s.soute.splice(i, 1);
    s.systemes.crampons = true;
    return { sp, effet: 'systeme', txt: sp.outil.texte };
  }

  const cible = nodeOf(s.zone, cibleId || s.node);
  if (!cible) return { err: 'aucune cible' };

  if (t === 'lampe') {
    if (!cible.sombre) return { err: 'ce nœud n’est pas aveugle' };
    if (s.flags['eclaire:' + K(s.zone, cible.id)]) return { err: 'déjà éclairé' };
    depense(s, COUT.outil);
    s.soute.splice(i, 1);
    s.flags['eclaire:' + K(s.zone, cible.id)] = true;
    return { sp, effet: 'eclaire', cible, txt: sp.outil.texte };
  }

  if (t === 'ballon' && !(cible.verrou && cible.verrou.outil === 'ballon')) {
    // pas de verrou à forcer : la vessie sert simplement de réserve
    depense(s, COUT.outil);
    s.soute.splice(i, 1);
    s.ox = Math.min(PLEIN, s.ox + BY_ID[e.sp].rendement.oxygene);
    return { sp, effet: 'oxygene', txt: 'La vessie se vide dans le circuit.' };
  }

  if (!cible.verrou || cible.verrou.outil !== t) return { err: 'rien à forcer ici' };
  if (s.flags['ouvert:' + K(s.zone, cible.id)]) return { err: 'déjà ouvert' };
  depense(s, COUT.outil);
  s.soute.splice(i, 1);
  s.flags['ouvert:' + K(s.zone, cible.id)] = true;
  return { sp, effet: 'ouvre', cible, txt: sp.outil.texte };
}

/** Verrous et obscurités que l'on peut lever depuis la position courante. */
export function ciblesOutil(s, type) {
  const z = ZONES[s.zone];
  const ici = s.node;
  const voisins = new Set(z.edges.flatMap(([a, b]) => (a === ici ? [b] : b === ici ? [a] : [])));
  voisins.add(ici);
  return z.nodes.filter((n) => {
    if (!voisins.has(n.id)) return false;
    if (type === 'lampe') return n.sombre && !s.flags['eclaire:' + K(z.id, n.id)];
    return n.verrou && n.verrou.outil === type && !s.flags['ouvert:' + K(z.id, n.id)];
  });
}
