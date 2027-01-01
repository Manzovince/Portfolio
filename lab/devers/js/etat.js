// Sauvegarde : médailles, records, clarines, lignes secrètes, faune observée, réglages
import { ADM, admin } from './adm.js?v=24';
import { DEFIS, REMONTEES, ROUTIER } from './domaine.js?v=24'; import { LIEUX } from './lieux.js?v=24';
const CLE = 'devers.1'; const neuf = () => ({ defis: {}, vus: [], clarines: [], secrets: [], lieux: [], trouves: [], rec: { v: 0, air: 0, combo: 0, pompes: 0, chutes: 0, dist: 0 }, prises: [], pos: [], reg: { son: true, vol: 0.7, duree: 26, cam: 1.85, cadre: 0, vue: 'derriere', qual: 'auto', tenue: 0, velo: 'enduro', tilt: true, temps: 'auto', heure: 'defile' }, tuto: 0, joue: false });
export const E = neuf(); try { const s = JSON.parse(localStorage.getItem(CLE)); if (s) for (const k in E) if (s[k] !== undefined) E[k] = typeof E[k] === 'object' && !Array.isArray(E[k]) ? { ...E[k], ...s[k] } : s[k]; } catch {}
if (!admin) { const { temps, heure, duree } = neuf().reg; Object.assign(E.reg, { temps, heure, duree }); }   // heure et météo ne se fixent que dans le panneau admin
if (E.reg.qual === 'eco') E.reg.qual = 'moyenne';   // ancien nom
if (!E.reg.cadre) { E.reg.cadre = 1; E.reg.cam = { 1: 1.85, 1.35: 1.85, 2.1: 2.8 }[E.reg.cam] || E.reg.cam; }   // décembre 2026 : tous les jeux commencent de loin ; l'ancien cadrage de départ (1) passe à « Loin », une fois
export const sauver = () => { try { localStorage.setItem(CLE, JSON.stringify(E)); } catch {} }; export const effacer = () => { const r = { ...E.reg, tenue: 0 }; Object.assign(E, neuf()); E.reg = r; sauver(); };
export const etoiles = () => DEFIS.reduce((a, d) => a + (E.defis[d.id]?.m || 0), 0), ouverte = L => ADM.tout || etoiles() >= L.r, lift = id => id === 'routes' ? ROUTIER : REMONTEES.find(L => L.id === id), accessible = p => ouverte(lift(p));
export const PALIERS = [8, 16, 24], tenueOk = i => i < 5 || ADM.tout || (i < 8 ? E.clarines.length >= PALIERS[i - 5] : E.trouves.length >= LIEUX.length), GAIN = i => i < 8 ? `${PALIERS[i - 5]} clarines` : `${LIEUX.length} secrets`;   // trois tenues à gagner avec les clarines, une avec les lieux spéciaux
