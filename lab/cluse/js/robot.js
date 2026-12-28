// Pagayeur automatique : suit le passage d'une rivière. Sert aux essais (tools/sim.mjs) et au pilote de l'admin
import { wrap } from './util.js?v=1'; import { COURS, sur, val } from './cours.js?v=1'; import { surface, lit } from './riviere.js?v=1';
export class Robot {
  constructor({ id = 'laiteuse', cadence = 0.44, passif = false, vise = 7 } = {}) { Object.assign(this, { id, cadence, passif, vise, t: 0, n: 0, s: 0 }); this.C = COURS[id]; }
  // avancement le long de la rivière : cherche autour du dernier point connu
  suivre(k) { const P = this.C.pts; let m = 1e9, b = this.s; for (let i = Math.max(0, Math.floor(this.s) - 8); i < Math.min(P.length, this.s + 25); i++) { const d = (P[i].x - k.x) ** 2 + (P[i].z - k.z) ** 2; if (d < m) { m = d; b = i; } } this.s = b; if (this.C.a === 'sombre' && b > this.C.n - 9) { this.C = COURS.sombre; this.s = COURS.dalles.confS; } return b; }
  // point visé : la ligne, ou le passage le plus proche si une île est dans le chemin
  libre(k, s, l) { const eau = (x, z) => surface(x, z, 0) - lit(x, z) > 0.12, C = this.C; for (let i = 0; i < 25; i++) { const d = l + (i & 1 ? 1 : -1) * Math.ceil(i / 2) * 0.8; if (d > val(C, 'gau', s) || d < -val(C, 'dro', s)) continue; const q = sur(C, s, d); let ok = true; for (let f = 0.15; f <= 1 && ok; f += 0.12) ok = eau(k.x + (q.x - k.x) * f, k.z + (q.z - k.z) * f); if (ok) return q; } return sur(C, s, l); }
  pas(k, dt) {
    this.t += dt; this.suivre(k); if (k.etat === 'retourne') { if (k.tE > 1.2) k.tenu[0] = k.tenu[1] = true; return; } if (this.passif || this.t < this.cadence) return; this.t = 0;
    const s = Math.min(this.C.n - 1, this.s + this.vise), q = this.libre(k, s, val(this.C, 'ligne', s)), e = wrap(Math.atan2(q.x - k.x, q.z - k.z) - k.cap - k.r * 0.25), c = Math.abs(e) < 0.12 ? (this.n++ & 1) : e > 0 ? 1 : 0; k.appui(c); k.relache(c);
  }
}
export const depart = (id, s = 6) => { const C = COURS[id], q = sur(C, s, val(C, 'ligne', s)); return [q.x, q.z, Math.atan2(q.dx, q.dz)]; };
