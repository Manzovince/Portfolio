// Pilotage automatique : adversaires des courses, robot d'essai et réglage des chronos. Anticipe les virages, freine, pompe.
import { clamp, wrap, lerp } from './util.js?v=23'; import * as R from './relief.js?v=23'; import { surPiste } from './monde.js?v=23';
// c : { s, voie, niv, r } mémoire du pilote ; niv : 0.7 prudent … 1.05 très rapide
export function conduire(S, p, c, dt) {
  const n = p.pts.length; let b = clamp(c.s / R.PP | 0, 0, n - 1), m = 1e9, i0 = b; for (let i = Math.max(0, i0 - 4); i < Math.min(n, i0 + 14); i++) { const d = Math.hypot(p.pts[i].x - S.x, p.pts[i].z - S.z); if (d < m) { m = d; b = i; } } c.s = b * R.PP; c.ecart = m;
  // vitesse permise par les virages à venir
  const M = p.mods ? p.mods.filter(m => m.s + m.o.T + 14 > c.s && m.s < c.s + 52) : [], vol = s => { let l = 0; for (const m of M) if (s > m.s) l += Math.min(s - Math.max(m.s, c.s), Math.max(m.o.T, m.L + S.v * (m.t === 'drop' ? 0.85 : 1.3)) + 5); return l; }; let vmax = 30; for (const m of M) if (c.s < m.s + m.L) vmax = Math.min(vmax, Math.sqrt(Math.pow(10.4 + m.h * 1.7 + c.niv, 2) + 6 * Math.max(0, m.s - c.s))); const mu = 7 * S.velo.grip * c.niv * (c.sec ?? 1); for (let i = b; i < Math.min(n, b + 26); i++) { const q = p.pts[i], k = Math.max(Math.abs(q.k), 0.004), vc = Math.sqrt((mu * 0.97 + q.b * 3.4) / k), d = Math.max(0, (i - b) * R.PP - 1 - vol(i * R.PP)); vmax = Math.min(vmax, Math.sqrt(vc * vc + 2 * 2.9 * c.niv * d)); }
  const av = 3.2 + S.v * 0.52, q0 = p.pts[Math.min(n - 1, b + (av / R.PP | 0))], ext = Math.sign(q0.k) * Math.min(1, q0.b) * p.l * 0.22, q = surPiste(p, Math.min(p.len - 0.5, c.s + av), clamp(c.voie + ext, -p.l * 0.42, p.l * 0.42)), e = wrap(Math.atan2(q.x - S.x, q.z - S.z) - S.cap);
  const I = { x: clamp(-e * 2.9, -1, 1), y: 0, saut: false, pompe: false, rx: 0, ry: 0, grab: null }; if (S.etat !== 'sol') return I;
  I.y = S.v > vmax + 0.6 ? -clamp((S.v - vmax) / 1.5, 0.3, 1) : S.v < vmax - 0.4 ? 1 : 0; if (S.rug > 0.3 && c.niv < 1.2 && S.v > 7.5 + c.niv * 5) I.y = Math.min(I.y, -0.3); if (S.equil < 0.45 && S.rug > 0.2) I.y = -0.35; I.annule = true; if (S.rug > 0.3) I.saut = true;
  if (S.arret) I.y = 1; c.tp = (c.tp || 0) - dt; if (S.fen > 0.6 && c.tp <= 0) { c.tp = 0.5; if ((c.r ? c.r() : 0.5) < c.niv * 0.8) I.pompe = true; } return I;
}
export const neuf = (niv, voie = 0, r = null) => ({ s: 0, niv, voie, r, tp: 0, ecart: 0 });
