// État enregistré sur l'appareil
import { PAR_ID as STY, STYLES } from './styles.js?v=1';
import { PAR_ID as TAB } from './tables.js?v=1';
const CLE = 'cornet.v1';
export const MAX = 24;
const suite = (n, k = 'num', d = 1) => Array.from({ length: n }, (_, i) => ({ k, v: i + d }));
export const BASE = [
  { id: 'd6', nom: 'Six à points', n: 6, faces: suite(6, 'pts') },
  { id: 'd2', nom: 'Pièce', n: 2, faces: [{ k: 'txt', v: 'Pile' }, { k: 'txt', v: 'Face' }] },
  { id: 'd3', nom: 'Trois', n: 3, faces: suite(3) },
  { id: 'd4', nom: 'Quatre', n: 4, faces: suite(4) },
  { id: 'd6n', nom: 'Six à chiffres', n: 6, faces: suite(6) },
  { id: 'd8', nom: 'Huit', n: 8, faces: suite(8) },
  { id: 'd10', nom: 'Dix', n: 10, faces: suite(10) },
  { id: 'd12', nom: 'Douze', n: 12, faces: suite(12) },
  { id: 'd20', nom: 'Vingt', n: 20, faces: suite(20) },
  { id: 'd30', nom: 'Trente', n: 30, faces: suite(30) },
  { id: 'cartes', nom: 'Couleurs', n: 4, faces: ['coeur', 'carreau', 'trefle', 'pique'].map(v => ({ k: 'sym', v })) },
  { id: 'fleches', nom: 'Directions', n: 6, faces: ['haut', 'droite', 'bas', 'gauche', 'tourne', 'croix'].map(v => ({ k: 'sym', v })) },
];
const d = (t, s, c = 0) => ({ t, s, c });
export const JEUX = [
  { nom: 'Deux dés', des: [d('d6', 'resine'), d('d6', 'resine')], table: ['feutre', 0] },
  { nom: 'Yams', des: Array.from({ length: 5 }, () => d('d6', 'casino')), table: ['feutre', 2] },
  { nom: '421', des: Array.from({ length: 3 }, () => d('d6', 'os')), table: ['chene', 1] },
  { nom: 'Jeu de rôle', des: ['d4', 'd6n', 'd8', 'd10', 'd12', 'd20'].map(t => d(t, 'nebuleuse')), table: ['ardoise', 0] },
  { nom: 'Pile ou face', des: [d('d2', 'laiton')], table: ['cuir', 0] },
  { nom: 'Goûter', des: [d('d6', 'fromage'), d('d6', 'pasteque'), d('d6', 'sucre'), d('d8', 'gelee')], table: ['nappe', 0] },
  { nom: 'Arcade', des: [d('d6', 'pixel'), d('d6', 'pixel', 2), d('d20', 'pixel', 4)], table: ['prairie', 2] },
];
const defaut = () => ({ types: [], des: JEUX[0].des.map(x => ({ ...x })), table: ['feutre', 0], sty: ['resine', 0], jeux: [], histo: [], perso: {}, reg: { son: true, total: true, taille: 1, force: 1 } });
export const E = (() => { try { const x = JSON.parse(localStorage.getItem(CLE)); if (x && x.des) return { ...defaut(), ...x, reg: { ...defaut().reg, ...x.reg } }; } catch { } return defaut(); })();
if (!TAB[E.table[0]]) E.table = ['feutre', 0]; if (!STY[E.sty[0]]) E.sty = ['resine', 0];
let t = 0;
export const sauve = () => { clearTimeout(t); t = setTimeout(ecrit, 150); };
export const ecrit = () => { try { localStorage.setItem(CLE, JSON.stringify(E)); } catch { } };
addEventListener('pagehide', ecrit);
export const type = id => E.types.find(t => t.id === id) || BASE.find(t => t.id === id) || BASE[0];
export const valide = x => (E.types.some(t => t.id === x.t) || BASE.some(t => t.id === x.t)) && STY[x.s];
E.des = E.des.filter(valide);
export { STYLES };
