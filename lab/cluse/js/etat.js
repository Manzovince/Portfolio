// Sauvegarde : médailles, descentes, lieux, faune observée, position, réglages
import { DEFIS, HALTES } from './domaine.js?v=14'; import { ADM, admin } from './adm.js?v=14';
const CLE = 'cluse.1'; const neuf = () => ({ defis: {}, vus: [], lieux: [], riv: {}, barques: null, tutoPied: 0, tutoSup: 0, rec: { v: 0, eau: 0, pied: 0, bains: 0, esq: 0 }, pos: null, reg: { son: true, vol: 0.7, duree: 26, cam: 1.8, cadre: 0, qual: 'auto', tilt: true, temps: 'auto', heure: 'defile', bateau: 'riviere', inverse: false }, tuto: 0, joue: false });
export const E = neuf(); try { const s = JSON.parse(localStorage.getItem(CLE)); if (s) for (const k in E) if (s[k] !== undefined && s[k] !== null) E[k] = typeof E[k] === 'object' && E[k] && !Array.isArray(E[k]) ? { ...E[k], ...s[k] } : s[k]; } catch {}
if (!admin) { const { temps, heure, duree } = neuf().reg; Object.assign(E.reg, { temps, heure, duree }); }   // heure et météo ne se fixent que dans le panneau admin
if (E.reg.qual === 'eco') E.reg.qual = 'moyenne';   // ancien nom
if (!E.reg.cadre) { E.reg.cadre = 1; E.reg.cam = { 1: 1.8, 1.35: 1.8, 2.1: 2.6 }[E.reg.cam] || E.reg.cam; }   // décembre 2026 : tous les jeux commencent de loin ; l'ancien cadrage de départ (1) passe à « Loin », une fois
export const sauver = () => { try { localStorage.setItem(CLE, JSON.stringify(E)); } catch {} }; export const effacer = () => { const r = E.reg, p = E.pos; Object.assign(E, neuf()); E.reg = r; E.pos = p; sauver(); };
// une étoile par bronze, deux par argent, trois par or ; un arrêt s'ouvre à h.r étoiles
export const etoiles = () => DEFIS.reduce((a, d) => a + (E.defis[d.id]?.m || 0), 0), ouverte = h => ADM.tout || etoiles() >= h.r, arret = lac => HALTES.find(h => h.lac === lac), nEt = n => `${n} étoile${n > 1 ? 's' : ''}`;
