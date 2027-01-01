// Sauvegarde et réglages
import { admin } from './adm.js?v=2';
const VRAIE = 'azimut-1', CLE = admin ? 'azimut-1-admin' : VRAIE; let fige = false;   // avec ?admin : une copie de la vraie partie, gardée à part
export const E = { vu: '', bel: [], lieux: [], trouves: [], coins: [], nuits: 0, lettre: false, rec: {}, dist: 0, dplus: 0, pos: null, reg: { vol: 0.7, son: true, vue: 'derriere', sentier: true, vitesse: 1, souffle: 1, virage: 1 }, dit: {} };
try { const s = JSON.parse(localStorage.getItem(CLE) || localStorage.getItem(VRAIE) || '{}'); Object.assign(E, s, { reg: { ...E.reg, ...s.reg } }); } catch {}
export const sauver = () => { if (fige) return; try { localStorage.setItem(CLE, JSON.stringify(E)); } catch {} };
export const recopier = () => { if (!admin) return; fige = true; try { localStorage.removeItem(CLE); } catch {} location.reload(); };   // la partie d'essai repart de la vraie
export const chrono = s => `${s / 60 | 0}:${String(s % 60 | 0).padStart(2, '0')}`;
export const medaille = (med, t) => t <= med[2] ? 3 : t <= med[1] ? 2 : t <= med[0] ? 1 : 0; export const NOM_MED = ['Terminé', 'Bronze', 'Argent', 'Or'];
