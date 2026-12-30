// La côte : forme de la mer (un bras de fjord, puis le large semé d'îlots), falaises et plages, houle. Sans affichage.
import { noise, lerp, clamp, smooth } from './util.js?v=10';
export const MERY = -14;
// bras du fjord : [x, z, demi-largeur]
const BRAS = [[557, 1722, 34], [548, 1768, 52], [560, 1832, 60], [588, 1900, 66], [574, 1976, 74], [562, 2070, 100]];
// trait de côte du large, d'ouest en est : [x, z]
const TRAIT = [[-400, 2050], [0, 2064], [110, 2084], [230, 2100], [340, 2084], [450, 2046], [560, 2010], [650, 2040], [700, 2012], [740, 1988], [810, 1972], [880, 1996], [950, 2044], [1050, 2066], [1152, 2050], [1600, 2040]];
// îlots : [x, z, rayon, hauteur, aplati]
export const ILOTS = [
  { id: 'phare', x: 768, z: 2186, r: 31, h: 11 }, { id: 'creuse', x: 408, z: 2176, r: 36, h: 27 }, { id: 'macareux', x: 948, z: 2186, r: 27, h: 31 }, { id: 'cabane', x: 578, z: 1912, r: 14, h: 4.5 },
  { id: 'phoques', x: 596, z: 2146, r: 12, h: 1.9 }, { x: 620, z: 2162, r: 8, h: 1.5 }, { x: 572, z: 2168, r: 7, h: 1.3 }, { x: 512, z: 2236, r: 17, h: 8 }, { x: 868, z: 2116, r: 14, h: 5 }, { x: 292, z: 2232, r: 25, h: 15 }, { x: 1052, z: 2140, r: 18, h: 9 }, { x: 684, z: 2246, r: 14, h: 4 }, { x: 196, z: 2164, r: 13, h: 6 }, { x: 90, z: 2200, r: 22, h: 13 }, { x: 836, z: 2250, r: 10, h: 2.5 },
];
// passages creusés dans la roche : grottes marines [x0, z0, x1, z1, demi-largeur]
export const GROTTES = [{ id: 'creuse', a: [366, 2164], b: [452, 2190], l: 4.6 }, { id: 'fjord', a: [514, 1966], b: [470, 1954], l: 4.4 }];
// rives douces : [x, z, rayon]
export const PLAGES = [[557, 1712, 62], [806, 1978, 44], [722, 2000, 40], [236, 2100, 52], [902, 2010, 34], [648, 1884, 20], [488, 1834, 20], [768, 2186, 40], [596, 2152, 40], [578, 1912, 24], [512, 2224, 14]];
const cap = (x, z, a, b) => { const ux = b[0] - a[0], uz = b[1] - a[1], t = clamp(((x - a[0]) * ux + (z - a[1]) * uz) / (ux * ux + uz * uz)); return Math.hypot(x - a[0] - ux * t, z - a[1] - uz * t) - (a.length > 2 ? lerp(a[2], b[2], t) : 0); };
const trait = x => { let i = 0; while (i < TRAIT.length - 2 && TRAIT[i + 1][0] < x) i++; const [a, u] = TRAIT[i], [b, v] = TRAIT[i + 1]; return lerp(u, v, smooth(0, 1, clamp((x - a) / (b - a)))); };
// mètres jusqu'à la rive, négatif dans l'eau
export function bordMer(x, z) {
  if (z < 1560) return 400; let d = 0.9 * (trait(x) - z); let m = 1e9; for (let i = 0; i < BRAS.length - 1; i++) m = Math.min(m, cap(x, z, BRAS[i], BRAS[i + 1])); const h = clamp(0.5 + (d - m) / 28); d = lerp(d, m, h) - 14 * h * (1 - h); if (d > 150) return d;
  const br = noise(x * 0.021 + 5, z * 0.021) * lerp(9, 22, smooth(1960, 2060, z)) + noise(x * 0.055, z * 0.055 + 9) * 7 + noise(x * 0.17, z * 0.17) * 1.3; d += br * smooth(1700, 1760, z);
  if (z > 1880) for (const I of ILOTS) { const ex = x - I.x, ez = z - I.z; if (Math.abs(ex) > I.r + 40 || Math.abs(ez) > I.r + 40) continue; const c = Math.cos(I.x), s = Math.sin(I.x), u = (ex * c + ez * s) / 1.22, v = (-ex * s + ez * c) * 1.12; d = Math.max(d, I.r * (1 + 0.55 * noise(x * 1.6 / I.r + I.x, z * 1.6 / I.r) + 0.2 * noise(x * 4 / I.r, z * 4 / I.r + I.x)) - Math.hypot(u, v)); }
  for (const G of GROTTES) { const e = cap(x, z, G.a, G.b) - G.l; if (e < 14) d = Math.min(d, e + noise(x * 0.3, z * 0.3) * 0.6); } return d;
}
export const ilot = (x, z, m = 0) => ILOTS.find(I => Math.hypot(x - I.x, z - I.z) < I.r + m);
// îlots ras : roche nue, ni herbe ni buisson (dalle aux phoques)
const RAS = ILOTS.filter(I => I.h < 2.6); export const nue = (x, z) => { let m = 0; if (z > 2110) for (const I of RAS) m = Math.max(m, smooth(I.r + 9, I.r + 3, Math.hypot(x - I.x, z - I.z))); return m; };
// 0 : grève en pente douce, 1 : falaise dans l'eau
export function falaise(x, z) { const I = ilot(x, z, 9); let f = I ? smooth(3, 20, I.h) * 0.95 : z < 2030 && x > 440 && x < 690 ? 0.95 : 0.55 + noise(x * 0.012 + 3, z * 0.012) * 0.5; for (const [a, b, r] of PLAGES) f = Math.min(f, smooth(r * 0.75, r * 1.3, Math.hypot(x - a, z - b))); return clamp(f); }
// ── houle : trois trains de vagues venus du sud-ouest ; la même somme est dans le shader de la mer (eau.js)
export const ONDES = [[0.13, 0.21, 0.24], [-0.21, 0.36, 0.11], [0.42, 0.29, 0.055]].map(([kx, kz, a]) => [kx, kz, a, Math.sqrt(9.81 * Math.hypot(kx, kz))]);
const CALMES = [[556, 1716], [502, 1836], [804, 1990]];   // embouchures : là, l'eau est tenue par les rivières
export const forceHoule = (x, z) => { const d = bordMer(x, z); if (d > -2) return 0; let f = smooth(-2, -34, d) * lerp(0.14, 1, smooth(1960, 2140, z)); for (const [a, b] of CALMES) f *= smooth(78, 116, Math.hypot(x - a, z - b)); return f; };
export const onde = (x, z, t) => { let y = 0; for (const [kx, kz, a, w] of ONDES) y += a * Math.sin(kx * x + kz * z + w * t); return y; };
export const houle = (x, z, t) => { const f = forceHoule(x, z); return f > 0.002 ? f * onde(x, z, t) : 0; };
// au bord de la carte, un courant ramène vers la côte
export const retour = (x, z, c) => c ? -2.4 * smooth(2262, 2296, z) : 2.4 * (smooth(44, 10, x) - smooth(1108, 1142, x)) * smooth(2010, 2060, z);
