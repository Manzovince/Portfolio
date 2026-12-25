// Options d'administrateur (debug). Sans affichage : lu par la physique, l'interface et la boucle de jeu.
const CLE = 'schuss.admin', neuf = () => ({ tp: false, tout: false, info: false, coll: false, pnj: true, inv: false, vit: 1, grav: 1, auto: false }), GARDE = ['tp', 'tout', 'info', 'coll', 'pnj'];   // le reste repart à zéro au rechargement
export const ADM = neuf(); const ls = f => { try { return f(localStorage); } catch { return null; } };
const s = ls(l => JSON.parse(l.getItem(CLE))) || {};
// onglet visible en local ; en ligne, il faut ouvrir la page une fois avec ?admin (et ?admin=0 pour le retirer)
const loc = globalThis.location, q = loc && new URLSearchParams(loc.search).get('admin'), local = loc && /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|\.local$/.test(loc.hostname);
const ouvert = q === '0' ? false : q !== null && q !== undefined ? true : !!s.ouvert; export const admin = local || ouvert; if (admin) for (const k of GARDE) if (s[k] !== undefined) ADM[k] = s[k];
export const garder = () => ls(l => l.setItem(CLE, JSON.stringify({ ...Object.fromEntries(GARDE.map(k => [k, ADM[k]])), ouvert }))); if (q !== null && q !== undefined) garder();
export const remettre = () => { Object.assign(ADM, neuf()); garder(); };
export const triche = () => ADM.inv || ADM.auto || ADM.vit !== 1 || ADM.grav !== 1;   // aucun chrono ni record enregistré dans ce cas
