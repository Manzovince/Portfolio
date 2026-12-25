// Options d'administrateur (debug). Sans affichage : lu par la physique, l'interface et la boucle de jeu.
const CLE = 'ascendance.admin', neuf = () => ({ tp: false, tout: false, info: false, coll: false, pnj: true, inv: false, vit: 1, grav: 1, auto: false }), GARDE = ['tp', 'tout', 'info', 'coll', 'pnj'];   // le reste repart à zéro au rechargement
export const ADM = neuf(); const ls = f => { try { return f(localStorage); } catch { return null; } };
const s = ls(l => JSON.parse(l.getItem(CLE))) || {};
// onglet visible uniquement quand l'adresse contient ?admin, à chaque visite ; sans lui, aucune option gardée n'est appliquée
const loc = globalThis.location; export const admin = !!loc && new URLSearchParams(loc.search).has('admin'); if (admin) for (const k of GARDE) if (s[k] !== undefined) ADM[k] = s[k];
export const garder = () => ls(l => l.setItem(CLE, JSON.stringify(Object.fromEntries(GARDE.map(k => [k, ADM[k]])))));
export const remettre = () => { Object.assign(ADM, neuf()); garder(); };
export const triche = () => ADM.inv || ADM.auto || ADM.vit !== 1 || ADM.grav !== 1;   // aucun chrono ni record enregistré dans ce cas
