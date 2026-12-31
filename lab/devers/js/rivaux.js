// Course contre d'autres pilotes : même physique que le joueur, conduits par le pilote automatique
import { Pilote } from './velo.js?v=22'; import { conduire, neuf } from './pilote.js?v=22'; import * as M from './monde.js?v=22'; import * as R from './relief.js?v=22'; import { dessiner, TENUES } from './perso.js?v=22'; import { gerbe } from './effets.js?v=22'; import { mulberry32, clamp } from './util.js?v=22'; import { MET } from './velo.js?v=22';
let L = []; export const NOMS = ['Lou', 'Sacha', 'Noa', 'Charlie'];
export const avance = (p, x, z, s) => { const q = M.surPiste(p, s); return s + clamp((x - q.x) * q.dx + (z - q.z) * q.dz, -2, 2); };
export function aligner(D, tenue) { L = []; let k = 0; D.riv.forEach((niv, i) => { if (k === tenue) k++; const v = (i % 2 ? 1 : -1) * 0.75, s = D.a - 1.6 - (i >> 1) * 2.6 - (i % 2) * 0.7, q = M.surPiste(D.piste, Math.max(1, s), v), S = new Pilote({ x: q.x, z: q.z, cap: Math.atan2(q.dx, q.dz), ia: true, velo: D.velo || 'enduro' }); const c = neuf(niv, v * 0.8, mulberry32(i * 7 + 3)); c.s = Math.max(1, s); L.push({ S, c, D, A: { tenue: TENUES[k], peau: i % 3 }, nom: NOMS[i], fini: 0, s: s }); k++; }); return L; }
// à l'abri dans la roue de quelqu'un, l'air freine moins (vélo de route)
export const abri = (S, T) => { let a = 0; const fx = Math.sin(S.cap), fz = Math.cos(S.cap); for (const u of T) { const dx = u.x - S.x, dz = u.z - S.z, av = dx * fx + dz * fz, la = Math.abs(dx * fz - dz * fx); if (av > 0.8 && av < 9 && la < 1.1 && u.v > 4) a = Math.max(a, (1 - la / 1.3) * clamp((10 - av) / 5)); } return a; };
// sur route, on prend la roue, puis on déboîte du côté libre pour doubler
function deboiter(o, T, dt) {
  const { S, c, D } = o, q = M.surPiste(D.piste, c.s), r = M.surPiste(D.piste, c.s, 1), lx = r.x - q.x, lz = r.z - q.z, lat = u => (u.x - q.x) * lx + (u.z - q.z) * lz, fx = Math.sin(S.cap), fz = Math.cos(S.cap); c.v0 ??= c.voie; let but = c.v0, d0 = 3.6;
  for (const u of T) { const dx = u.x - S.x, dz = u.z - S.z, av = dx * fx + dz * fz, l = lat(u); if (av > -0.6 && av < d0 && Math.abs(l - lat(S)) < 1.35) { d0 = av; c.cote ||= l > 0.2 ? -1 : l < -0.2 ? 1 : c.v0 > 0 ? 1 : -1; but = clamp(l + c.cote * 1.5, -2.2, 2.2); } } if (d0 === 3.6) c.cote = 0;
  c.voie += clamp(but - c.voie, -1.6 * dt, 1.6 * dt);
}
export const vider = () => { L = []; }; export const rivaux = () => L;
export function majRivaux(dt, t, J, sj, parti) {
  for (const o of L) { const { S, c, D } = o; if (parti) { const ec = sj - o.s; S.force = D.velo === 'route' ? 0.72 + c.niv * 0.4 + clamp(ec / 60, -0.05, 0.2) : 1 + clamp(ec / 60, -0.12, 0.16); c.sec = 1 - MET.mouille * 0.22; const n = Math.max(1, Math.ceil(dt / 0.012)); for (let k = 0; k < n; k++) S.step(dt / n, conduire(S, D.piste, c, dt / n)); S.ev.length = 0; if (D.velo === 'route') { const T = [J, ...L.filter(u => u !== o).map(u => u.S)]; S.abri = abri(S, T); deboiter(o, T, dt); } o.s = avance(D.piste, S.x, S.z, c.s); if (S.etat === 'sol' && !(S.gou > 0.5) && S.v > 5 && Math.random() < dt * 22 * (MET.mouille < 0.3 ? 1 : 0.4)) gerbe(S.x - Math.sin(S.cap) * 0.7, S.y + 0.1, S.z - Math.cos(S.cap) * 0.7, S.vx * 0.2, 0.7, S.vz * 0.2, 0.35, 0.8, 0.5, MET.mouille < 0.3 ? 0 : 1);
      // épaule contre épaule : on se repousse, sans se faire tomber
      for (const u of [J, ...L.filter(u => u !== o).map(u => u.S)]) { const dx = S.x - u.x, dz = S.z - u.z, d = Math.hypot(dx, dz) || 0.01; if (d < 0.95 && Math.abs(S.y - u.y) < 1.2 && u.etat !== 'chute') { const f = (0.95 - d) * 5; S.vx += dx / d * f; S.vz += dz / d * f; if (u === J) { u.vx -= dx / d * f * 0.5; u.vz -= dz / d * f * 0.5; } } } }
    if (Math.hypot(S.x - J.x, S.z - J.z) < 230) dessiner(S, o.A, dt, t); }
}
