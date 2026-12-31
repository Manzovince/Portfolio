// Pagayeur automatique : suit le passage d'une rivière. Sert aux essais (tools/sim.mjs) et au pilote de l'admin
import { wrap, clamp } from './util.js?v=12'; import { COURS, sur, val } from './cours.js?v=12'; import { surface, lit } from './riviere.js?v=12';
export class Robot {
  constructor({ id = 'laiteuse', cadence = 0.44, passif = false, vise = 7 } = {}) { Object.assign(this, { id, cadence, passif, vise, t: 0, n: 0, s: 0 }); this.C = COURS[id]; }
  // avancement le long de la rivière : cherche autour du dernier point connu
  suivre(k) { const P = this.C.pts; let m = 1e9, b = this.s; for (let i = Math.max(0, Math.floor(this.s) - 8); i < Math.min(P.length, this.s + 25); i++) { const d = (P[i].x - k.x) ** 2 + (P[i].z - k.z) ** 2; if (d < m) { m = d; b = i; } } this.s = b; if (this.C.a === 'sombre' && b > this.C.n - 9) { this.C = COURS.sombre; this.s = COURS.dalles.confS; } return b; }
  // point visé : la ligne, ou le passage le plus proche si une île est dans le chemin
  libre(k, s, l) { const eau = (x, z) => surface(x, z, 0) - lit(x, z) > 0.12, C = this.C; const h = d => { const q = sur(C, s, d); return eau(q.x, q.z); };
    // de l'autre côté d'une île que la ligne : rester au milieu de son bras
    { const o = sur(C, s, 0), u = sur(C, s, 1); let m = clamp((k.x - o.x) * (u.x - o.x) + (k.z - o.z) * (u.z - o.z), -val(C, 'dro', s), val(C, 'gau', s)), pas = Math.sign(l - m) * 0.8, coupe = false; if (h(m)) { for (let d = m; (l - d) * pas > 0; d += pas) if (!h(d)) { coupe = true; break; } if (coupe) { let a = m, b = m; while (h(a - 0.8) && m - a < 20) a -= 0.8; while (h(b + 0.8) && b - m < 20) b += 0.8; l = (a + b) / 2; } } }
     for (let i = 0; i < 47; i++) { const d = l + (i & 1 ? 1 : -1) * Math.ceil(i / 2) * 0.8; if (d > val(C, 'gau', s) || d < -val(C, 'dro', s)) continue; const q = sur(C, s, d); let ok = true; for (let f = 0.15; f <= 1 && ok; f += 0.12) ok = eau(k.x + (q.x - k.x) * f, k.z + (q.z - k.z) * f); if (ok) return q; } return sur(C, s, l); }
  pas(k, dt) {
    this.t += dt; this.suivre(k); if (k.etat === 'retourne') { if (k.tE > 1.2) k.tenu[0] = k.tenu[1] = true; return; } if (this.passif || this.t < this.cadence) return; this.t = 0;
    // planté contre un nez de rocher : quelques coups en arrière, d'un côté puis de l'autre
    if (this.s > (this.max ?? -1) || this.C !== this.Cm) { this.max = this.s; this.Cm = this.C; this.nul = 0; } else this.nul += this.cadence;
    if (this.nul % 9 > 5) { const c = this.nul / 9 & 1; k.appui(c, -1); k.relache(c); return; }
    const s = Math.min(this.C.n - 1, this.s + this.vise), q = this.libre(k, s, val(this.C, 'ligne', s)), e = wrap(Math.atan2(q.x - k.x, q.z - k.z) - k.cap - k.r * 0.25), c = Math.abs(e) < 0.12 ? (this.n++ & 1) : e > 0 ? 1 : 0; k.appui(c); k.relache(c);
  }
}
export const depart = (id, s = 6) => { const C = COURS[id], q = sur(C, s, val(C, 'ligne', s)); return [q.x, q.z, Math.atan2(q.dx, q.dz)]; };
