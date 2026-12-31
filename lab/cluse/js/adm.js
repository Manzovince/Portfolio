// Options d'administrateur (debug). Sans affichage : lu par l'interface et la boucle de jeu.
// onglet visible uniquement quand l'adresse contient ?admin, à chaque visite ; sans lui, aucune option gardée n'est appliquée
// tout : navettes et défis ouverts. Toujours vrai en arrivant avec ?admin, toujours faux sans : la progression normale
const loc = globalThis.location; export const admin = !!loc && new URLSearchParams(loc.search).has('admin');
const CLE = 'cluse.admin', neuf = () => ({ tp: false, tout: admin, info: false, coll: false, inv: false, vit: 1, auto: false, force: 100, vire: 100 }), GARDE = ['tp', 'info', 'coll', 'force', 'vire'];   // le reste repart à zéro au rechargement
export const ADM = neuf(); const ls = f => { try { return f(localStorage); } catch { return null; } };
const s = ls(l => JSON.parse(l.getItem(CLE))) || {};
if (admin) for (const k of GARDE) if (s[k] !== undefined) ADM[k] = s[k];
export const garder = () => ls(l => l.setItem(CLE, JSON.stringify(Object.fromEntries(GARDE.map(k => [k, ADM[k]])))));
export const remettre = () => { Object.assign(ADM, neuf()); garder(); };
export const triche = () => ADM.inv || ADM.auto || ADM.vit !== 1 || ADM.force !== 100 || ADM.vire !== 100;   // aucun chrono ni record enregistré dans ce cas
