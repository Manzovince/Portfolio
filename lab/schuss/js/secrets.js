// Règles des secrets et des bonshommes de neige. Sans dépendance graphique : bijoux.js lit l'état, tools/secrets.mjs les vérifie
import { LIEUX, BONSHOMMES, QUILLES, PIERRES, IGLOOS, BASSIN, TUNNEL, TANIERE, lieu, local } from './lieux.js?v=24';
import { clamp, wrap } from './util.js?v=24';
export const ETAT = { quilles: [], tombees: 0, bain: 0, pierres: new Set(), tour: false, yeti: 0, glas: -99, tunnel: null };
const VMIN = 50 / 3.6, relever = () => { ETAT.quilles = QUILLES.map(([u, v]) => ({ u, v, vu: 0, vv: 0, t: 0, a: 0 })); ETAT.tombees = 0; ETAT.fin = 0; ETAT.dit = false; }; relever();
export function raz() { relever(); ETAT.pierres.clear(); ETAT.tour = false; ETAT.bain = 0; ETAT.tunnel = null; av.clear(); }
const av = new Map(), passe = (l, u) => { const a = av.get(l.id); av.set(l.id, u); return a !== undefined && a < 0 && u >= 0 && u - a < 4 ? 1 : a !== undefined && a > 0 && u <= 0 && a - u < 4 ? -1 : 0; };
// quilles : des disques qui se poussent les uns les autres et tombent dès qu'ils bougent
function quilles(dt, S, u, v, sin, cos, dit) {
  const Q = ETAT.quilles, vu = S.vx * sin + S.vz * cos, vv = S.vx * cos - S.vz * sin, frappe = (q, a, b) => { if (!q.t) { q.t = 0.001; q.a = Math.atan2(b, a); ETAT.tombees++; dit('quille', q); } q.vu += a; q.vv += b; };
  if (S.y < lieu('bowling').y + 3.5) for (const q of Q) { const du = q.u - u, dv = q.v - v, d = Math.hypot(du, dv); if (d < 0.95 && S.v > 1.5 && q.t < 0.25 && du * vu + dv * vv > 0) { const f = Math.max(2, S.v * 0.85), n = d || 1; frappe(q, (du / n * 0.62 + vu / S.v * 0.5) * f, (dv / n * 0.8 + vv / S.v * 0.4) * f); } }
  for (const q of Q) { if (!q.t) continue; q.t += dt; q.u += q.vu * dt; q.v += q.vv * dt; const f = Math.exp(-1.5 * dt); q.vu *= f; q.vv *= f; if (q.t > 1.6) q.vu = q.vv = 0; if (Math.hypot(q.vu, q.vv) < 0.9) continue;
    for (const p of Q) { if (p === q || p.t > 0.3) continue; const du = p.u - q.u, dv = p.v - q.v, d = Math.hypot(du, dv); if (d > 1.15) continue; const n = d || 1, w = Math.max(1.4, (q.vu * du + q.vv * dv) / n); frappe(p, du / n * w * 0.92 + q.vu * 0.1, dv / n * w * 0.92 + q.vv * 0.1); q.vu -= du / n * w * 0.35; q.vv -= dv / n * w * 0.35; } }
  if (ETAT.tombees) { ETAT.fin += dt; if (!ETAT.dit && ETAT.fin > 1.7) { ETAT.dit = true; if (ETAT.tombees === 10) dit('strike'); else dit('score', ETAT.tombees); } if (ETAT.fin > 5 && Math.hypot(u, v) > 16) relever(); }
}
// dit(quoi, valeur) : 'trouve' (id du lieu), 'quille', 'strike', 'score', 'pierre', 'cloche', 'tunnel', 'bonhomme'
export function regles(dt, S, ciel, E, dit) {
  if (S.assis) { av.clear(); return; } const nuit = ciel.nuit > 0.5, neige = ciel.w.neige > 0.3; let y = 0;
  for (const l of LIEUX) {
    if (Math.abs(S.x - l.x) > 75 || Math.abs(S.z - l.z) > 75) { av.delete(l.id); if (l.id === 'cercle') ETAT.pierres.clear(); if (l.id === 'tunnel') ETAT.tunnel = null; continue; }
    const { u, v } = local(l, S.x, S.z), d = Math.hypot(u, v), sin = Math.sin(l.a), cos = Math.cos(l.a), p = passe(l, u), debout = S.etat !== 'chute';
    if (l.id === 'bowling') quilles(dt, S, u, v, sin, cos, (k, q) => { if (k === 'strike') dit('trouve', l.id); dit(k, q); });
    else if (l.id === 'source') { ETAT.bain = d < BASSIN && S.v < 0.8 && debout ? ETAT.bain + dt : 0; if (ETAT.bain > 2.2) dit('trouve', l.id); }
    else if (l.id === 'teleski') { if (S.etat === 'rail' && S.rail?.secret === 'teleski' && S.u > 7) dit('trouve', l.id); }
    else if (l.id === 'igloos') { if (nuit && d < 13) dit('trouve', l.id); }
    else if (l.id === 'avion') { if (p === 1 && S.etat === 'air' && v > -2 && v < 7 && S.y > l.y + 1.2) ETAT.vol = true; if (ETAT.vol && S.etat === 'sol') { ETAT.vol = false; dit('trouve', l.id); } if (!debout) ETAT.vol = false; }
    else if (l.id === 'tunnel') { const T = ETAT.tunnel; if (p === 1 && Math.abs(v) < TUNNEL) ETAT.tunnel = { m: S.v }; else if (T) { T.m = Math.min(T.m, S.v); if (!debout || u < -1) ETAT.tunnel = null; else if (u > l.long) { ETAT.tunnel = null; if (T.m >= VMIN) dit('trouve', l.id); else dit('tunnel', Math.round(T.m * 3.6)); } } }
    else if (l.id === 'cercle') { if (d > 15 || !debout) ETAT.pierres.clear(); else PIERRES.forEach((q, i) => { if (!ETAT.pierres.has(i) && Math.hypot(q.u - u, q.v - v) < 2.7) { ETAT.pierres.add(i); dit('pierre', ETAT.pierres.size); if (ETAT.pierres.size === 7) dit('trouve', l.id); } }); }
    else if (l.id === 'arche') { if (p && Math.abs(v) < 4.4 && debout && (S.sw || S.etat === 'air' && Math.abs(wrap(S.lacet)) > 2.2)) dit('trouve', l.id); }
    else if (l.id === 'cloche') { if (p && Math.abs(v) < 2.6 && S.y < l.y + 4) { dit('cloche'); dit('trouve', l.id); } }
    else if (l.id === 'taniere') { const t = Math.hypot(u - TANIERE.u, v - TANIERE.v); if (nuit || neige) { y = t < 6.5 ? 0 : t < 30 ? 1 : 0.4; if (d < 17 && ETAT.yeti > 0.8) dit('trouve', l.id); } }
  }
  ETAT.yeti += clamp(y - ETAT.yeti, -dt * 2.4, dt * 0.8);
  if (S.etat !== 'chute') BONSHOMMES.forEach((b, i) => { if (!E.bonshommes.includes(i) && Math.hypot(b.x - S.x, b.z - S.z) < 1.35 && S.y < b.y + 2.6) dit('bonhomme', i); });
}
export { IGLOOS };
