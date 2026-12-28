// Sauvegarde : médailles, records, clarines, lignes secrètes, faune observée, réglages
import { ADM } from './adm.js?v=10';
import { DEFIS, REMONTEES } from './domaine.js?v=10';
const CLE = 'devers.1'; const neuf = () => ({ defis: {}, vus: [], clarines: [], secrets: [], rec: { v: 0, air: 0, combo: 0, pompes: 0, chutes: 0, dist: 0 }, prises: [], reg: { son: true, cam: 1, vue: 'derriere', qual: 'auto', tenue: 0, velo: 'enduro', tilt: true, temps: 'auto', heure: 'defile' }, tuto: 0, joue: false });
export const E = neuf(); try { const s = JSON.parse(localStorage.getItem(CLE)); if (s) for (const k in E) if (s[k] !== undefined) E[k] = typeof E[k] === 'object' && !Array.isArray(E[k]) ? { ...E[k], ...s[k] } : s[k]; } catch {}
export const sauver = () => { try { localStorage.setItem(CLE, JSON.stringify(E)); } catch {} }; export const effacer = () => { const r = { ...E.reg, tenue: 0 }; Object.assign(E, neuf()); E.reg = r; sauver(); };
export const etoiles = () => DEFIS.reduce((a, d) => a + (E.defis[d.id]?.m || 0), 0), ouverte = L => ADM.tout || etoiles() >= L.r, lift = id => REMONTEES.find(L => L.id === id), accessible = p => ouverte(lift(p));
export const PALIERS = [8, 16, 24], tenueOk = i => i < 5 || ADM.tout || E.clarines.length >= PALIERS[i - 5];   // trois tenues à gagner avec les clarines
