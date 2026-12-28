// L'air : vent, brise, dynamique le long des pentes, thermiques qui naissent, dérivent et meurent, douceur du soir. Sans dépendance graphique.
import { clamp, lerp, smooth, mulberry32, noise, wrap } from './util.js?v=11';
import * as R from './relief.js?v=11';

export const AIR = { dir: 0, f: 2, dirV: 0, fV: 2, plafond: 1080, activite: 0, soir: 0, h: 12, soleil: 1, humide: 0, turb: 0, t: 0 };   // dir : cap vers lequel souffle le vent ; f : m/s
export const thermiques = [];
// relief lissé tous les 32 m : le vent suit les grandes formes, pas les cailloux
const PG = 32, NG = R.TAILLE / PG + 1, HG = new Float32Array(NG * NG), gx = new Float32Array(NG * NG), gz = new Float32Array(NG * NG);
const lireG = (A, x, z) => { x = clamp(x / PG, 0, NG - 1.001); z = clamp(z / PG, 0, NG - 1.001); const i = x | 0, j = z | 0, u = x - i, v = z - j, k = j * NG + i; return lerp(lerp(A[k], A[k + 1], u), lerp(A[k + NG], A[k + NG + 1], u), v); };
export const lisse = (x, z) => lireG(HG, x, z);
export function preparer() {
  for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) { let s = 0, w = 0; for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const g = Math.exp(-(a * a + b * b) * 0.16); s += R.hauteurBrute(i * PG + a * 16, j * PG + b * 16) * g; w += g; } HG[j * NG + i] = s / w; }
  for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) { const a = Math.max(0, i - 1), b = Math.min(NG - 1, i + 1), c = Math.max(0, j - 1), d = Math.min(NG - 1, j + 1); gx[j * NG + i] = (HG[j * NG + b] - HG[j * NG + a]) / ((b - a) * PG); gz[j * NG + i] = (HG[d * NG + i] - HG[c * NG + i]) / ((d - c) * PG); }
  // sources de thermiques : versants bien exposés au sud, ruptures de pente, écartés d'au moins 260 m ; quelques-unes placées à la main près des décollages
  const r = mulberry32(31), S = [[1150, 1130, 1.1], [610, 930, 1.15], [1850, 1010, 1.15], [1330, 560, 1.2], [1420, 1090, 1], [1880, 1750, 1.05], [2020, 720, 1.1], [860, 760, 1], [1700, 1500, 0.8], [980, 1420, 0.75]].map(([x, z, f]) => ({ x, z, f }));
  for (let k = 0; k < 6000 && S.length < 40; k++) { const x = 120 + r() * (R.TAILLE - 240), z = 160 + r() * (R.TAILLE - 320), sud = -lireG(gz, x, z), h = lisse(x, z), v = r(); if (R.eau(x, z) > -1 || h > 760 || S.some(o => Math.hypot(o.x - x, o.z - z) < 270)) continue; if (v > 0.1 + smooth(0.05, 0.7, sud) * 0.9) continue; S.push({ x, z, f: 0.7 + smooth(0, 0.7, sud) * 0.45 + r() * 0.15 }); }
  S.forEach((o, i) => thermiques.push({ ...o, y0: R.sol(o.x, o.z), i, ph: i < 10 ? 0.25 + i * 0.031 : r(), per: 300 + r() * 260, r: 36 + r() * 16, vie: 0, w: 0 }));
}
// force au fil de la vie : montée, plateau, déclin ; les sources proches des décollages restent presque toujours actives
const vie = (T, t) => { const u = (t / T.per + T.ph) % 1; return T.i < 10 ? 0.72 + 0.28 * Math.sin(u * 6.28) : smooth(0, 0.12, u) * smooth(0.82, 0.66, u); };
export function majAir(dt, ciel) {
  const A = AIR; A.t += dt; const h = A.h = ciel.heure, w = ciel.w; A.soleil = (1 - w.couv * 0.92) * (1 - Math.min(1, w.brume) * 0.8);
  // la météo donne le vent général, l'heure donne la brise : montante le jour (vers le nord), descendante la nuit
  A.fV = lerp(0.6, 5.6, clamp(w.vent / 2.2)); A.f += (A.fV - A.f) * Math.min(1, dt * 0.12); A.dirV = Math.PI + Math.sin(A.t * 0.0021) * 0.9 + Math.sin(A.t * 0.0007 + 2) * 0.7 + (w.foudre > 0.5 ? 0.8 : 0); A.dir = wrap(A.dir + wrap(A.dirV - A.dir) * Math.min(1, dt * 0.05));
  A.activite = smooth(8.6, 12, h) * smooth(19.6, 16.5, h) * A.soleil * (1 - w.pluie); A.soir = smooth(17, 18.8, h) * smooth(21.8, 20.4, h) * (1 - w.pluie) * (1 - w.couv * 0.6); A.brise = (smooth(9, 13, h) * smooth(20, 17, h) * A.soleil - 0.35 * smooth(20.5, 22, h) - 0.35 * smooth(7, 5, h)) * 1.7; A.humide = w.pluie; A.plafond = lerp(900, 1130, smooth(10, 15, h)) - w.couv * 170; A.turb = A.activite * 0.55 + clamp((A.f - 3) / 3) * 0.5 + w.foudre * 1.1;
  A.vx = Math.sin(A.dir) * A.f; A.vz = Math.cos(A.dir) * A.f; for (const T of thermiques) { T.vie = vie(T, A.t); T.w = 4.3 * T.f * T.vie * A.activite; }
}
// axe du thermique à l'altitude y : il penche avec le vent
export const axe = (T, y, o) => { const d = Math.max(0, y - T.y0) / 3.6 * 0.62; o.x = T.x + AIR.vx * d; o.z = T.z + AIR.vz * d; o.r = T.r * lerp(0.75, 1.5, clamp((y - T.y0) / 700)); return o; };
const ax = {};
// vitesse de l'air au point (x, y, z), dans o ; o.th : part thermique, o.dyn : part de pente
export function air(x, y, z, o) {
  const A = AIR, s = R.sol(x, z), hs = Math.max(0, y - s), gr = 0.45 + 0.55 * smooth(0, 60, hs), alt = 1 + smooth(300, 1000, y) * 0.35, dx = lireG(gx, x, z), dz = lireG(gz, x, z);
  // brise : elle remonte les pentes, freinée loin du relief
  const pr = Math.exp(-hs / 95), pl = Math.hypot(dx, dz) || 1e-3, br = A.brise * pr * smooth(0.06, 0.4, pl); const wx = A.vx * gr * alt + dx / pl * br, wz = A.vz * gr * alt + dz / pl * br;
  // dynamique : l'air suit la pente, au vent il monte, sous le vent il descend (adouci)
  let dyn = (wx * dx + wz * dz) * Math.exp(-hs / 150) * 1.05; dyn = dyn > 0 ? Math.min(dyn, 4.2) : Math.max(dyn * 0.55, -2);
  let th = 0; for (const T of thermiques) { if (T.w < 0.05) continue; const ex = x - T.x, ez = z - T.z; if (ex * ex + ez * ez > 640000) continue; axe(T, y, ax); const d = Math.hypot(x - ax.x, z - ax.z) / ax.r; if (d > 2.6) continue; const v = smooth(-10, 70, y - T.y0) * smooth(A.plafond + 40, A.plafond - 90, y); th += T.w * (Math.exp(-d * d * 1.5) - 0.17 * smooth(0.8, 1.5, d) * smooth(2.6, 1.7, d)) * v; }
  const so = A.soir * 1.35 * smooth(10, 90, hs) * smooth(1000, 500, y) * (0.75 + 0.35 * noise(x * 0.004, z * 0.004));
  o.x = wx; o.z = wz; o.th = th; o.dyn = dyn; o.y = th + dyn + so - A.humide * 0.45 - A.activite * 0.1; return o;
}
// l'air ne bouge pas de la même façon partout : petites secousses, surtout dans les thermiques et sous le vent
export const secousse = (x, y, z, t, o) => { const k = AIR.turb * (0.35 + Math.min(1, Math.abs(o.th) * 0.35) + (o.dyn < -0.4 ? 0.6 : 0)); return k * (noise(x * 0.045 + t * 0.35, z * 0.045 + y * 0.03) + 0.6 * noise(x * 0.11 - t * 0.6, z * 0.11 + 9)); };
export { lireG, gx, gz };
