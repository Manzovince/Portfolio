// Sauvegarde : médailles, records, faune observée, lieux et secrets, réglages
import { ADM, admin } from './adm.js?v=24';
import { DEFIS, REMONTEES } from './domaine.js?v=24';
import { LIEUX, BONSHOMMES } from './lieux.js?v=24'; import { PERCHE } from './est.js?v=24';
const CLE = 'schuss.1'; const neuf = () => ({ defis: {}, vus: [], lieux: [], trouves: [], bonshommes: [], rec: { v: 0, air: 0, vol: 0, combo: 0, chutes: 0, dist: 0 }, prises: [], pos: [], traineau: [], attele: 0, vols: 0, pieces: [], repare: false, refuge: false, veillees: 0, reg: { son: true, vol: 0.7, duree: 24, cam: 1.35, cadre: 0, vue: 'derriere', qual: 'auto', tenue: 0, mat: 'skis', tilt: true, temps: 'auto', heure: 'defile' }, tuto: 0, joue: false });
export const E = neuf(); try { const s = JSON.parse(localStorage.getItem(CLE)); if (s) for (const k in E) if (s[k] !== undefined) E[k] = typeof E[k] === 'object' && !Array.isArray(E[k]) ? { ...E[k], ...s[k] } : s[k]; } catch {}
if (!admin) { const { temps, heure, duree } = neuf().reg; Object.assign(E.reg, { temps, heure, duree }); }   // heure et météo ne se fixent que dans le panneau admin
if (E.reg.qual === 'eco') E.reg.qual = 'moyenne';   // ancien nom
if (!E.reg.cadre) { E.reg.cadre = 1; E.reg.cam = { 1: 1.35, 1.35: 1.35, 2.1: 2.1 }[E.reg.cam] || E.reg.cam; }   // décembre 2026 : tous les jeux commencent de loin ; l'ancien cadrage de départ (1) passe à « Loin », une fois
export const sauver = () => { try { localStorage.setItem(CLE, JSON.stringify(E)); } catch {} }; export const effacer = () => { const r = { ...E.reg }; Object.assign(E, neuf()); E.reg = r; sauver(); };
export const flocons = () => DEFIS.reduce((a, d) => a + (E.defis[d.id]?.m || 0), 0), ouverte = L => ADM.tout || (L.type === 'perche' ? E.repare : flocons() >= L.r), lift = id => [...REMONTEES, PERCHE].find(L => L.id === id), accessible = p => ouverte(lift(p));
// tenues 9 et 10 : les récompenses des secrets et des bonshommes de neige
export const LIBRES = 8, tenueOk = i => i < LIBRES || (i == LIBRES ? E.trouves.length >= LIEUX.length : E.bonshommes.length >= BONSHOMMES.length), GAIN = ['10 secrets', '15 bonshommes'];
