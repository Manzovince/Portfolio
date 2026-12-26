// Sauvegarde : médailles, records, faune observée, réglages
import { ADM } from './adm.js?v=3';
import { DEFIS, REMONTEES } from './domaine.js?v=3';
const CLE = 'schuss.1'; const neuf = () => ({ defis: {}, vus: [], rec: { v: 0, air: 0, combo: 0, chutes: 0, dist: 0 }, prises: [], reg: { son: true, cam: 1, vue: 'derriere', qual: 'auto', tenue: 0, tilt: true, temps: 'auto', heure: 'defile' }, tuto: 0, joue: false });
export const E = neuf(); try { const s = JSON.parse(localStorage.getItem(CLE)); if (s) for (const k in E) if (s[k] !== undefined) E[k] = typeof E[k] === 'object' && !Array.isArray(E[k]) ? { ...E[k], ...s[k] } : s[k]; } catch {}
export const sauver = () => { try { localStorage.setItem(CLE, JSON.stringify(E)); } catch {} }; export const effacer = () => { const r = { ...E.reg }; Object.assign(E, neuf()); E.reg = r; sauver(); };
export const flocons = () => DEFIS.reduce((a, d) => a + (E.defis[d.id]?.m || 0), 0), ouverte = L => ADM.tout || flocons() >= L.r, lift = id => REMONTEES.find(L => L.id === id), accessible = p => ouverte(lift(p));
