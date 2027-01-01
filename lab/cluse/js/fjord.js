// Le plan du fjord : port de Havre-Rouge (maisons sur pilotis, quai de bois, jetée, bateaux, habitants), plafonds des grottes marines, abords des lieux isolés. Sans dépendance graphique ; les volumes sont dans havre.js.
// Comme le bourg, il est posé en dernier : il ne déplace rien ailleurs
import { clamp, lerp, noise, smooth } from './util.js?v=14';
import * as R from './relief.js?v=14';
import { GROTTES, MERY, nue } from './cote.js?v=14';
export const NIV = MERY + 1.35;   // dessus du quai de bois
// le quai suit la grève ; n : vers l'eau
const A = [698, 2012.6], B = [718.6, 2000.7], L = Math.hypot(B[0] - A[0], B[1] - A[1]), T = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], N = [-T[1], T[0]];
export const CAP = Math.atan2(N[0], N[1]), QUAI = { x: A[0], z: A[1], L, t: T, n: N, w: 4 };
const sur = (u, v) => [A[0] + T[0] * u + N[0] * v, A[1] + T[1] * u + N[1] * v]; export { sur };
const deck = (u0, u1, v0, v1) => { const [x, z] = sur((u0 + u1) / 2, v0); return { t: 'brygge', x, z, dx: N[0], dz: N[1], L: v1 - v0, w: u1 - u0, y: () => NIV }; };
export const JETEE = { u: L - 1.2, w: 2.4, v0: 2, v1: 19 };
export const TABLIERS = [deck(0, L, -2, 2), deck(JETEE.u - JETEE.w / 2, JETEE.u + JETEE.w / 2, 2, JETEE.v1), deck(JETEE.u - 5.6, JETEE.u - 1, 15.6, 18.4)];
const pose = (u, v, a = 0) => { const [x, z] = sur(u, v); return { x, z, a: CAP + a }; };
// maisons : pilotis = sur l'eau, pignon vers le large ; e : niveaux ; les autres sont sur la terrasse, au-dessus
export const MAISONS = [
  { id: 'rorbu1', ...pose(3.2, 6.2), W: 5.4, D: 7.4, e: 1, c: '#a8322a', toit: '#5f666c', pilotis: 1, herbe: 1 },
  { id: 'sjohus', ...pose(10.9, 6.6), W: 6.8, D: 8.4, e: 2, c: '#9c2c26', toit: '#4f565c', pilotis: 1, nom: 'HAVRE-ROUGE', palan: 1 },
  { id: 'rorbu2', ...pose(17.9, 5.7), W: 4.6, D: 6.6, e: 1, c: '#b5402f', toit: '#5f666c', pilotis: 1 },
  { id: 'blanche', x: 698.4, z: 1993.2, a: 0.62, W: 6.6, D: 6.2, e: 2, c: '#efe9dc', coin: '#c9cfd0', toit: '#7a3f36', perron: 1, fume: 1 },
  { id: 'ocre', x: 706.6, z: 1996.6, a: 0.56, W: 6, D: 5.6, e: 1, c: '#d8a03c', toit: '#5f666c', perron: 1, fume: 1 },
  { id: 'naust', x: 733, z: 1978.8, a: 0.42, W: 4.8, D: 6.6, e: 0, c: '#a8322a', toit: '#5a5148', herbe: 1 },
];
export const BATEAUX = [
  { x: 0, z: 0, u: JETEE.u + 2.2, v: 8, a: 0.03, k: 'barque', c: '#efe6d2', l: '#a8322a' }, { u: JETEE.u + 2.3, v: 13, a: -0.06, k: 'barque', c: '#2f5f7a', l: '#efe6d2' },
  { u: JETEE.u - 3.6, v: 20.6, a: Math.PI / 2, k: 'chalutier', c: '#2f6f8a' }, { x: 743, z: 1981.4, a: 2.3, k: 'barque', c: '#3f7a5a', l: '#e8c86a', sec: 1 }, { x: 573.6, z: 1918.4, a: -2.4, k: 'barque', c: '#a8322a', l: '#efe6d2', sec: 1 },
].map(b => { if (b.u !== undefined) [b.x, b.z] = sur(b.u, b.v); if (b.u !== undefined) b.a += CAP; return b; });
export const SECHOIRS = [{ ...pose(6.4, -5.6, 0), W: 5 }, { x: 724.6, z: 1980.4, a: 1.1, W: 5.4 }];
export const LAMPES = [sur(0.6, 1.5), sur(7.2, -1.6), sur(14.6, -1.6), sur(JETEE.u - 0.95, 9), sur(JETEE.u + 0.95, 18.6)], MAT = sur(JETEE.u + 3, -3.4);
export const GENS = [
  { p: sur(JETEE.u + 0.5, 18.2), cap: CAP + 0.4, k: 8, peau: 0, fixe: 1, peche: 1 }, { p: sur(8.4, -0.9), cap: CAP - 2.6, k: 3, peau: 0 }, { p: sur(7.3, -0.2), cap: CAP + 1.1, k: 6, peau: 2 }, { p: sur(JETEE.u - 3.4, 16.6), cap: CAP + 0.2, k: 1, peau: 1 },
  { T: [sur(1.2, -0.4), sur(9, 0.4), sur(L - 1.4, 0), sur(JETEE.u, 8), sur(JETEE.u, 14)], k: 5, peau: 1, vit: 1 },
].map(({ p, ...g }) => p ? { x: p[0], z: p[1], ...g } : g);
export const BETES = [['chat', ...sur(12.6, 0.8)], ['chat', 700.6, 2000.4], ['chien', 712.6, 1990.6]];
export const surQuai = (x, z) => TABLIERS.some(k => { const X = x - k.x, Z = z - k.z, u = X * k.dx + Z * k.dz, v = Math.abs(X * k.dz - Z * k.dx); return u > 0.3 && u < k.L - 0.35 && v < k.w / 2 - 0.3; });
// ── grottes : un plafond de roche entre deux murs. u : le long du chenal, v : en travers
const PLAFONDS = { creuse: { u0: 15, u1: 75, h: 8.2, max: 22 }, fjord: { u0: 14.5, u1: 58, h: 7.6, max: 27 } };
export const PLAFOND = GROTTES.map(g => { const P = PLAFONDS[g.id], l = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]), dx = (g.b[0] - g.a[0]) / l, dz = (g.b[1] - g.a[1]) / l, xz = (u, v) => [g.a[0] + dx * u - dz * v, g.a[1] + dz * u + dx * v], bord = u => { const e = clamp(Math.min(u - P.u0, P.u1 - u) / 7); return Math.sqrt(e * (2 - e)); };
  const dedans = (u, v) => MERY + P.h + 1.2 * noise(u * 0.09 + 3, v * 0.1) + 0.7 * noise(u * 0.3, v * 0.35 + 8) - 1.9 * Math.pow(Math.abs(v) / 9, 2) + 1.4 * (1 - bord(u));
  const dehors = (u, v) => { let y = 0; for (const s of [-1, 1]) y += (0.5 + s * clamp(v / 26, -0.5, 0.5)) * Math.min(MERY + P.max, Math.max(MERY + 9, R.sol(...xz(u, s * 14.5)))); return Math.max(dedans(u, v) + 0.9, lerp(MERY + P.h + 2.2, y + 1.3 * noise(u * 0.12, v * 0.13 + 5) + 0.6 * noise(u * 0.35, v * 0.4), bord(u))); };
  const levre = v => MERY + P.h + 2 + 1.1 * noise(v * 0.19, P.h) - 2.6 * Math.pow(Math.abs(v) / 12, 2);   // au bord, les deux faces se rejoignent
  return { ...P, id: g.id, l, xz, dedans, dehors, levre }; });

const loc = (o, u, v) => [o.x + Math.cos(o.a) * u + Math.sin(o.a) * v, o.z - Math.sin(o.a) * u + Math.cos(o.a) * v];
export const occupe = (x, z, m = 0) => { for (const o of MAISONS) { const ex = x - o.x, ez = z - o.z, u = ex * Math.cos(o.a) - ez * Math.sin(o.a), v = ex * Math.sin(o.a) + ez * Math.cos(o.a); if (Math.abs(u) < o.W / 2 + 0.9 + m && Math.abs(v) < o.D / 2 + 1.4 + m) return true; } for (const s of SECHOIRS) if (Math.hypot(x - s.x, z - s.z) < 3 + m) return true; const X = x - A[0], Z = z - A[1], u = X * T[0] + Z * T[1], v = X * N[0] + Z * N[1]; return u > -1.5 - m && u < L + 1.5 + m && v > -3 - m && v < 3 + m; };
// arbres et buissons gênants : le port et la vue sur l'eau ; une clairière autour des lieux
const vide = (x, z, L) => occupe(x, z, 1.4) || (x > 690 && x < 752 && z > 1973 && z < 2018 && !(x < 696 && z < 1990)) || L.some(l => Math.hypot(l.x - x, l.z - z) < l.r);
export function poserFjord(M) {
  const { poser, retirer, tabliers, lieux } = M, C = lieux.filter(l => ['eglise', 'sauna', 'grenier', 'tente', 'phare', 'cabane'].includes(l.t)).map(l => ({ x: l.sx, z: l.sz, r: { eglise: 13, tente: 11, phare: 9 }[l.t] || 8 }));
  for (const k of ['arbres', 'buissons', 'rochers', 'cailloux', 'roseaux', 'flottes', 'racines']) { const P = M[k], G = P.filter(o => { if (o.z < 1450) return true; const non = nue(o.x, o.z) > 0.2 ? k !== 'rochers' : k === 'arbres' ? vide(o.x, o.z, C) : occupe(o.x, o.z, 0.2) || C.some(l => Math.hypot(l.x - o.x, l.z - o.z) < l.r * 0.62); if (non) retirer(o); return !non; }); if (G.length < P.length) { P.length = 0; for (const o of G) P.push(o); } }
  const rond = (x, z, r) => poser({ x, z, r, t: 'mur' });
  for (const o of MAISONS) { if (o.pilotis) o.y = NIV; else o.y = Math.max(R.sol(...loc(o, 0, o.D / 2)) + 0.1, R.sol(...loc(o, 0, -o.D / 2)) - 1.3); if (o.id === 'naust') o.y = R.sol(...loc(o, 0, o.D / 2 - 1)) + 0.12;
    for (let v = -o.D / 2 + 0.9; v <= o.D / 2 - 0.85; v += 1.1) for (let u = -o.W / 2 + 0.9; u <= o.W / 2 - 0.85; u += 1.1) if (Math.abs(u) > o.W / 2 - 1.95 || Math.abs(v) > o.D / 2 - 1.95) rond(...loc(o, u, v), 0.95);
    if (o.pilotis) { const c = Math.cos(o.a), s = -Math.sin(o.a); R.ajouterBloc({ x: o.x, z: o.z, c, s, rx: o.W / 2 + 0.7, rz: o.D / 2 + 1, y: MERY - 2, h: 3 }); } }
  for (const k of TABLIERS) tabliers.push(k);
  { const c = Math.cos(CAP), s = -Math.sin(CAP); for (let v = 3; v < JETEE.v1; v += 1.4) { const [x, z] = sur(JETEE.u, v); R.ajouterBloc({ x, z, c, s, rx: 1.25, rz: 1.2, y: MERY - 2, h: 2.6 }); } const [x, z] = sur(JETEE.u - 3.4, 17); R.ajouterBloc({ x, z, c, s, rx: 2.6, rz: 1.6, y: MERY - 2, h: 2.6 }); }
  for (const b of BATEAUX) { const c = Math.cos(b.a), s = -Math.sin(b.a), g = b.k === 'chalutier'; if (b.sec) { b.y = R.sol(b.x, b.z) + 0.2; for (const u of [-1.1, 0, 1.1]) rond(b.x + Math.sin(b.a) * u, b.z + Math.cos(b.a) * u, 0.75); } else R.ajouterBloc({ x: b.x, z: b.z, c, s, rx: g ? 1.7 : 0.85, rz: g ? 4.2 : 2.3, y: MERY - 2, h: 2.5 }); }
  for (const p of LAMPES) rond(...p, 0.12); for (const q of SECHOIRS) for (let u = -q.W / 2; u <= q.W / 2; u += 0.9) rond(...loc(q, u, 0), 0.45);
  // buissons ras sur le toit des grottes : la roche s'y fond dans la falaise
  for (const P of PLAFOND) for (let i = 0; i < 16; i++) { const u = lerp(P.u0 + 8, P.u1 - 8, (i * 0.618) % 1), v = ((i * 0.377) % 1 - 0.5) * 20, [x, z] = P.xz(u, v); if (R.sol(x, z) < P.dehors(u, v)) M.buissons.push({ x, z, y: P.dehors(u, v) - 0.1, s: 0.5 + (i % 4) * 0.13, a: i, v: i % 3 ? 0 : 1 }); }
  R.sentierPieton([[707.4, 1979], [706.6, 1986], [711.8, 1994], [710.8, 2001], sur(12.6, -2.6)], 0.85); R.sentierPieton([[709, 1984.6], [718, 1987.4], [727, 1985.6], [735.4, 1983.4]], 0.7); R.sentierPieton([[702.4, 1997.6], [704.2, 2003.6], sur(5.4, -2.6)], 0.7);
  R.eclairer([...LAMPES.map(([x, z]) => [x, z, 9]), ...MAISONS.map(o => [...loc(o, 0, o.D / 2 + 1.5), 8])]);
}
export { loc, smooth };
