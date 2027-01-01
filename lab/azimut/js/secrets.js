// Les règles des lieux secrets. Pur calcul : modeles.js dessine l'état, main.js annonce. quand(quoi, valeur) : 'son' ou 'dit' (une ligne d'aide), 'trouve' (secret réussi).
import { LIEUX, BOITE, PIERRES } from './lieux.js?v=2'; import { REFUGE } from './domaine.js?v=2';
export const lieu = id => LIEUX.find(l => l.id === id);
// marmottes : un terrier chacune ; sor : 1 dehors, 0 rentrée
export const MARMOTTES = [[0, 0, 0.4], [3.4, -2.2, 2], [-3.8, -1.4, 4.6], [1.6, 4.2, 1], [-2.6, 4.4, 3.2]].map(([x, z, a], i) => { const l = lieu('marmottes'); return { x: l.x + x, z: l.z + z, a, sor: 1, t: i * 1.7, guet: i === 0 }; });
export const PORTE = { x: REFUGE.x + Math.sin(REFUGE.a) * 6.4, z: REFUGE.z + Math.cos(REFUGE.a) * 6.4 };   // la boîte aux lettres du refuge
export const etat = { vents: 0, touche: -1, borne: false, metres: 0, cache: 0, assis: 0 };
const D = (S, p) => Math.hypot(p.x - S.x, p.z - S.z);
export function majSecrets(S, nuit, E, dt, quand) {
  const deja = id => E.trouves.includes(id), gagne = id => { if (deja(id)) return; E.trouves.push(id); quand('trouve', lieu(id)); };
  // le cercle des vents : toucher nord, est, sud, ouest ; une mauvaise pierre remet à zéro
  if (!deja('cercle') && D(S, lieu('cercle')) < 14) { const i = PIERRES.findIndex(p => D(S, p) < 1.25); if (i !== etat.touche) { etat.touche = i; if (i >= 0) { const k = PIERRES[i].k; if (k === etat.vents) { etat.vents++; quand('son', 'pierre'); if (etat.vents === 4) gagne('cercle'); } else if (k !== etat.vents - 1) { if (etat.vents) quand('son', 'rate'); etat.vents = k === 0 ? 1 : 0; if (k === 0) quand('son', 'pierre'); } } } }
  // la borne : une fois lue, on compte les mètres jusqu'au coffre
  if (!deja('borne')) { const d = D(S, lieu('borne')); if (d < 2.6) etat.borne = true; else if (d > 150) etat.borne = false; etat.metres = etat.borne ? Math.round(d) : 0; if (D(S, BOITE) < 2.2) gagne('borne'); } else etat.metres = 0;
  if (!deja('meule') && nuit > 0.75 && D(S, lieu('meule')) < 5.5) gagne('meule');
  // les marmottes : elles rentrent si l'on court, et la nuit ; il faut rester trois secondes tout près sans bouger
  { const m = Math.min(...MARMOTTES.map(q => D(S, q))), peur = S.v > 2.5 && m < 24 || S.v > 1.2 && m < 2.2 || S.air && m < 12; if (peur) { if (etat.cache <= 0 && nuit < 0.6) quand('son', 'sifflet'); etat.cache = 12; } else etat.cache -= dt; const dehors = etat.cache <= 0 && nuit < 0.6; for (const q of MARMOTTES) { q.t += dt; q.sor += ((dehors ? 1 : 0) - q.sor) * Math.min(1, dt * (dehors ? 1.4 : 9)); }
    if (dehors && m < 7 && S.v < 0.3) { if ((etat.assis += dt) > 3) gagne('marmottes'); } else etat.assis = 0; }
  // la lettre : prise au vélo, portée au refuge
  if (!deja('facteur')) { if (!E.lettre && D(S, lieu('facteur')) < 2.3) { E.lettre = true; quand('son', 'papier'); quand('dit', 'La lettre est dans ta poche. Le refuge du Miroir est au bout de l’adresse'); } else if (E.lettre && D(S, PORTE) < 3.2) { E.lettre = false; gagne('facteur'); } }
}
export const effacerSecrets = () => { Object.assign(etat, { vents: 0, touche: -1, borne: false, metres: 0, cache: 0, assis: 0 }); };
