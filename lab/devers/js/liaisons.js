// Fins de sentier : un chemin de terre prolonge chaque sentier jusqu'à la remontée la plus proche, de plus en plus étroit. Sans dépendance graphique.
// Posé en tout dernier : le relief ne change pas, on ne retire que ce qui pousse sur le passage.
import { lerp, clamp, smooth, noise } from './util.js?v=22';
import * as R from './relief.js?v=22';
export const liaisons = [], coins = [];
// aire d'arrivée de La Cabriole : centre, rayon ; bottes de paille en arc au fond (x, z, angle)
export const AIRE = { x: 1080, z: 1031, r: 10.5, p: 'cabriole', bottes: [] };
const peindre = (x, z, r, l, f) => { const { N, SENT, LAT, EAU } = R, i0 = Math.max(0, x - r - 3 | 0), i1 = Math.min(N - 1, x + r + 3), j1 = Math.min(N - 1, z + r + 3); for (let j = Math.max(0, z - r - 3 | 0); j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * N + i, v = f * smooth(r + 0.7, r - 0.6, Math.hypot(i - x, j - z) + noise(i * 0.4, j * 0.4) * (r > 4 ? 2.4 : 0.7)); if (v > SENT[k] && EAU[k] < -0.4) { SENT[k] = v; LAT[k] = l(i, j); } } };
export function relier({ arbres, buissons, rochers, remontees, voisins, retirer, poser }) {
  const gares = remontees.flatMap(L => [{ L, x: L.bas[0], z: L.bas[1], dx: -L.dx, dz: -L.dz, bas: true }, { L, x: L.haut[0], z: L.haut[1], dx: L.dx, dz: L.dz }]);
  for (const p of R.pistes) {
    if (p.c === 'secret' || p.g === 'route') continue; const a = p.pts[p.pts.length - 1], g = gares.reduce((m, q) => Math.hypot(q.x - a.x, q.z - a.z) - (q.bas ? 12 : 0) < Math.hypot(m.x - a.x, m.z - a.z) - (m.bas ? 12 : 0) ? q : m);
    // on arrive du côté dégagé de la gare, à l'opposé du câble ; parmi plusieurs courbes, celle qui passe le plus loin des murs
    const fx = g.x + g.dx * 3.5, fz = g.z + g.dz * 3.5, D = Math.hypot(fx - a.x, fz - a.z); let best = null;
    for (const t of [0.35, 0.55, 0.8]) for (const e of [0.15, 0.4, 0.7, 1.1]) for (const c of [0, -0.5, 0.5, -1.2, 1.2]) {
      const bx = a.x + a.dx * D * t, bz = a.z + a.dz * D * t, cx = fx + (g.dx - g.dz * c) * D * e, cz = fz + (g.dz + g.dx * c) * D * e, P = []; let long = 0, court = 1e9, vire = 0, cap = Math.atan2(a.dx, a.dz);
      for (let i = 0; i <= 40; i++) { const u = i / 40, v = 1 - u, x = v * v * v * a.x + 3 * v * v * u * bx + 3 * v * u * u * cx + u * u * u * fx, z = v * v * v * a.z + 3 * v * v * u * bz + 3 * v * u * u * cz + u * u * u * fz; if (i) { const q = P[i - 1], d = Math.hypot(x - q.x, z - q.z), n = Math.atan2(x - q.x, z - q.z); vire += Math.abs(Math.atan2(Math.sin(n - cap), Math.cos(n - cap))); cap = n; long += d; } P.push({ x, z, s: long }); for (const o of voisins(x, z, 5)) if (o.t === 'mur' || o.t === 'pylone' || o.t === 'poteau') court = Math.min(court, Math.hypot(o.x - x, o.z - z) - o.r); }
      const note = long * 0.05 + vire + (court < 1.8 ? (1.8 - court) * 6 : 0); if (!best || note < best.note) best = { note, P, long, court };
    }
    const { P, long } = best; liaisons.push({ p, g, P, long, court: best.court });
    for (let s = 0; s <= long; s += 0.6) { let i = 1; while (i < 40 && P[i].s < s) i++; const u = clamp((s - P[i - 1].s) / (P[i].s - P[i - 1].s || 1)), x = lerp(P[i - 1].x, P[i].x, u), z = lerp(P[i - 1].z, P[i].z, u), l = Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z) || 1, dx = (P[i].x - P[i - 1].x) / l, dz = (P[i].z - P[i - 1].z) / l; peindre(x, z, lerp(a.w || p.l / 2, 1.25, smooth(0, Math.min(long, 16), s)), (i, j) => -(i - x) * dz + (j - z) * dx, lerp(1, 0.88, s / long)); }
  }
  peindre(AIRE.x, AIRE.z, AIRE.r, (i, j) => i - AIRE.x, 0.95); const pc = R.pistes.find(p => p.id === AIRE.p), lc = liaisons.find(l => l.p === pc);
  const loinDe = (x, z) => Math.min(...lc.P.map(q => Math.hypot(q.x - x, q.z - z)), ...pc.pts.map(q => Math.hypot(q.x - x, q.z - z) - pc.l / 2 + 1.6));
  for (let k = 0; k < 40; k++) { const an = k / 40 * 6.2832, x = AIRE.x + Math.sin(an) * (AIRE.r + 0.8), z = AIRE.z + Math.cos(an) * (AIRE.r + 0.8); if (loinDe(x, z) < 3.2 || AIRE.bottes.some(b => Math.hypot(b.x - x, b.z - z) < 1.55)) continue; AIRE.bottes.push({ x, z, a: an, y: R.sol(x, z) }); poser({ x, z, r: 0.6, t: 'poteau' }); }
  // coin des vélos au pied de chaque remontée : l'endroit le plus à l'écart des chemins et des murs
  for (const g of gares) { if (!g.bas) continue; let m = null; for (let k = 0; k < 36; k++) { const an = k / 36 * 6.2832, x = g.x + Math.sin(an) * 8.4, z = g.z + Math.cos(an) * 8.4; let d = 6; for (const l of liaisons) for (const q of l.P) d = Math.min(d, Math.hypot(q.x - x, q.z - z)); for (const p of R.pistes) for (const q of p.pts) d = Math.min(d, Math.hypot(q.x - x, q.z - z) - p.l / 2); for (const o of voisins(x, z, 6)) if (o.t !== 'arbre') d = Math.min(d, Math.hypot(o.x - x, o.z - z) - o.r); d -= Math.abs((x - g.x) * g.dz - (z - g.z) * g.dx) < 5 && (x - g.x) * g.dx + (z - g.z) * g.dz < 0 ? 6 : 0; if (!m || d > m.d) m = { x, z, d, a: an + Math.PI }; } if (m.d > 2.4) coins.push(m); }
  const gene = (o, m) => { for (const l of liaisons) if (Math.hypot(o.x - l.g.x, o.z - l.g.z) < l.long + 20) for (const q of l.P) { const w = lerp(l.p.l / 2, 1.25, smooth(0, Math.min(l.long, 16), q.s)); if (Math.hypot(q.x - o.x, q.z - o.z) < w + m) return true; } for (const c of coins) if (Math.hypot(o.x - c.x, o.z - c.z) < 2.6 + m) return true; return Math.hypot(o.x - AIRE.x, o.z - AIRE.z) < AIRE.r + 1.8 + m; };
  for (const T of [arbres, buissons, rochers]) { let n = 0; for (const o of T) { if (gene(o, o.t === 'roc' ? o.r + 0.4 : 1.3)) { if (T !== buissons) retirer(o); continue; } T[n++] = o; } T.length = n; }
}
