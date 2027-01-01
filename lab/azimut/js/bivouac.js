// Le bivouac : trouver où planter la tente, puis laisser passer la nuit. Pur calcul ; modeles.js dessine le camp, main.js tient la caméra et les annonces.
import * as R from './relief.js?v=2'; import * as M from './monde.js?v=2'; import { VILLAGE, REFUGE } from './domaine.js?v=2'; import { enVille } from './ville.js?v=2'; import { LIEUX, COINS } from './lieux.js?v=2'; import { smooth } from './util.js?v=2';
export const AUBE = 6.7, LEVANT = 1.7;   // heure du réveil ; cap du soleil à cette heure-là
const libre = (x, z, r) => { if (R.eau(x, z) > -0.35 || M.hSaut(x, z) > 0) return false; for (const o of M.voisins(x, z, r + 3)) if (o.r && Math.hypot(o.x - x, o.z - z) < o.r + r) return false; return true; };
// S : { x, z } ; rend { x, z, cap, feu, rondin, tente } ou null quand le terrain ne va pas
export function emplacement(S) {
  const o = LIEUX.find(l => l.id === 'orri'); if (Math.hypot(o.x - S.x, o.z - S.z) < 6.5) { const p = (d, c) => [o.x + Math.sin(o.a) * d + Math.cos(o.a) * c, o.z + Math.cos(o.a) * d - Math.sin(o.a) * c], a = p(3.4, 1.3), f = p(4.9, 0.5), cap = Math.atan2(f[0] - a[0], f[1] - a[1]); return { x: a[0], z: a[1], cap, feu: f, rondin: [...a, cap], tente: null, cote: 1, orri: true }; }
  if (enVille(S.x, S.z) || Math.hypot(VILLAGE[0] - S.x, VILLAGE[1] - S.z) < VILLAGE[2] + 14 || Math.hypot(REFUGE.x - S.x, REFUGE.z - S.z) < 20 || !libre(S.x, S.z, 0.3)) return null; const y = R.sol(S.x, S.z);
  for (const e of [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6]) for (const s of [1, -1]) { const c = LEVANT + e, fx = Math.sin(c), fz = Math.cos(c), f = [S.x + fx * 1.55, S.z + fz * 1.55], tx = S.x + fx * 0.5 + fz * s * 2.5, tz = S.z + fz * 0.5 - fx * s * 2.5;
    if (!libre(...f, 0.45) || !libre(tx, tz, 1.35) || Math.abs(R.sol(...f) - y) > 0.42 || Math.abs(R.sol(tx, tz) - y) > 0.8 || R.pente(tx, tz) > 0.36 || R.sentier(tx, tz) > 0.4) continue;
    return { x: S.x, z: S.z, cap: c, feu: f, rondin: [S.x, S.z, c], tente: [tx, tz, c + (s > 0 ? Math.PI : 0)], cote: s }; }
  return null;
}
export const coinDe = (x, z) => COINS.find(c => Math.hypot(c.x - x, c.z - z) < c.r) || null;
// une nuit : l'heure file jusqu'à l'aube, en ralentissant au début et à la fin
export class Nuit {
  constructor(p, heure) { this.p = p; this.t = 0; this.h0 = heure; this.H = (AUBE - heure + 24) % 24; if (this.H < 1) this.H += 24; this.T = 9 + this.H * 0.4; this.matin = false; this.coin = p.orri ? null : coinDe(p.x, p.z); }
  get part() { return smooth(0, 1, Math.min(1, this.t / this.T)); }
  get montee() { return Math.min(1, this.t / 1.6); }
  pas(dt) { this.t += dt; return (this.h0 + this.H * this.part) % 24; }   // rend l'heure qu'il est
}
