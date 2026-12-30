// Lieux spéciaux, secrets et bonshommes de neige : données, terrain et obstacles. Sans dépendance graphique (modèles : bijoux.js, règles : secrets.js)
import { lerp, smooth, clamp } from './util.js?v=21';
import * as R from './relief.js?v=21';
// a : sens de passage (cap), u : mètres vers l'aval, v : mètres sur le côté ; r : distance de découverte ; dep : départ quand on y revient depuis le plan ; plat : [rayon, raccord] ; axe : [u0, u1, demi-largeur, raccord] couloir aplani en travers
// indice : lu avant d'avoir trouvé le lieu ; s : son secret (nom, indice lu une fois sur place, phrase de réussite)
export const LIEUX = [
  { id: 'bowling', nom: 'La bande de neige', x: 622, z: 990, a: 0.9, r: 20, dep: [-22, 0], axe: [-26, 22, 9, 9], clair: 15, indice: 'Dix copains bien rangés, dans la forêt des Perdrix.', s: ['Strike', 'Dix quilles, un seul passage.', 'Strike !'] },
  { id: 'source', nom: 'La source chaude', x: 348, z: 892, a: 0.6, r: 18, dep: [-20, 1], plat: [9, 12], clair: 11, indice: 'Une fumée sans feu, dans les bois sous le Lagopède.', s: ['Le bain', 'L’eau est bonne. Prends le temps de t’y arrêter.', 'Trente-huit degrés, parfait'] },
  { id: 'teleski', nom: 'Le téléski oublié', x: 1338, z: 846, a: -0.55, r: 26, dep: [-24, 1.5], clair: 0, indice: 'La toute première remontée des Arolles rouille à l’est des Chamois.', s: ['Dernier tour', 'Un poteau est tombé. Il glisse encore très bien.', 'Le vieux téléski a repris du service'] },
  { id: 'igloos', nom: 'Le village d’igloos', x: 540, z: 428, a: 0.55, r: 26, dep: [-26, 0], plat: [15, 16], clair: 18, indice: 'Quatre toits ronds entre l’Edelweiss et le Bouquetin.', s: ['Nuit sous la glace', 'Le village s’éveille quand le soleil se couche.', 'Les lanternes brillent pour toi'] },
  { id: 'avion', nom: 'L’avion du courrier', x: 172, z: 432, a: 0.1, r: 28, dep: [-34, 1.5], axe: [-30, 24, 10, 10], clair: 18, indice: 'Il n’a jamais livré ses lettres. Cherche à l’ouest du Lagopède.', s: ['Par avion', 'Une congère, une carlingue : à toi de décoller.', 'Courrier distribué'] },
  { id: 'tunnel', nom: 'Le tunnel de glace', x: 1006, z: 496, a: 0.02, r: 20, dep: [-26, 0], axe: [-26, 58, 7.5, 9], clair: 0, long: 44, indice: 'Une gorge bleue au-dessus du lac du Cirque.', s: ['D’une traite', 'Traverse-le de bout en bout à plus de 50 km/h.', 'Traversé d’une traite'] },
  { id: 'cercle', nom: 'Le cercle de pierres', x: 1404, z: 618, a: 0.4, r: 24, dep: [-18, 0], plat: [16, 16], clair: 18, indice: 'Sept sœurs debout, à l’est des Chamois.', s: ['Les sept sœurs', 'Frôle chaque pierre sans quitter le cercle.', 'Les sept sœurs sont réveillées'] },
  { id: 'arche', nom: 'L’arche du Gypaète', x: 700, z: 568, a: 0, r: 26, dep: [-24, 0], axe: [-24, 24, 6, 9], clair: 11, indice: 'Une porte de roche entre deux faces noires.', s: ['À reculons', 'Passe dessous sans regarder où tu vas.', 'Passée à reculons'] },
  { id: 'cloche', nom: 'La cloche des vents', x: 846, z: 318, a: 0.4, r: 20, dep: [-14, 0], plat: [6, 9], clair: 9, indice: 'Sur l’épaule du Pic, elle attend qu’on la réveille.', s: ['Sonner l’heure', 'Passe sous le portique.', 'Toute la vallée l’a entendue'] },
  { id: 'taniere', nom: 'La tanière', x: 1244, z: 652, a: 0.2, r: 22, dep: [-24, 0], plat: [9, 13], clair: 13, indice: 'Des traces trop grandes entre l’Aiguille et les Chamois.', s: ['Le yéti', 'Il ne sort que la nuit, ou quand il neige.', 'Tu as vu le yéti'] },
];
export const BONSHOMMES = [];
export const lieu = id => LIEUX.find(l => l.id === id);
export const place = (l, u, v = 0) => { const s = Math.sin(l.a), c = Math.cos(l.a); return { x: l.x + s * u + c * v, z: l.z + c * u - s * v }; };
export const local = (l, x, z) => { const s = Math.sin(l.a), c = Math.cos(l.a), dx = x - l.x, dz = z - l.z; return { u: dx * s + dz * c, v: dx * c - dz * s }; };
// ce que les modèles et les règles partagent : positions dans le repère de chaque lieu
export const QUILLES = []; for (let i = 0; i < 4; i++) for (let j = 0; j <= i; j++) QUILLES.push([i * 1.9 - 2, (j - i / 2) * 2.1]);
export const PIERRES = Array.from({ length: 7 }, (_, i) => { const a = (i + 0.5) / 7 * 6.2832; return { u: Math.cos(a) * 10.5, v: Math.sin(a) * 10.5, a, h: [3.1, 2.7, 3.5, 2.9, 3.8, 2.6, 3.3][i] }; });
export const IGLOOS = [[-7, -6.5, 0.5, 1.1], [-5, 7.5, -0.7, 0.92], [6.5, -7.5, 2.2, 0.95], [7.5, 6, -2.5, 1.18]];   // u, v, orientation, échelle
export const POTEAUX = [-44, -22, 0, 22, 44];   // le poteau du milieu est tombé
export const BASSIN = 3.9, TUNNEL = 4.3, TANIERE = { u: 5.5, v: -5 };

function remodeler(l) {
  const { H, N, PAS } = R, T = (l.plat ? l.plat[0] + l.plat[1] : Math.max(-l.axe[0], l.axe[1]) + l.axe[3]) + 4, y0 = R.hauteurBrute(l.x, l.z);
  let prof = null; if (l.axe) { const [u0, u1] = l.axe, n = Math.ceil((u1 - u0) / 2) + 1, y = []; for (let i = 0; i < n; i++) { const p = place(l, u0 + i * 2); y.push(R.hauteurBrute(p.x, p.z)); } prof = y.map((_, i) => { let s = 0, w = 0; for (let k = -4; k <= 4; k++) { const j = clamp(i + k, 0, n - 1), g = 5 - Math.abs(k); s += y[j] * g; w += g; } return s / w; }); for (let i = 1; i < n; i++) prof[i] = Math.min(prof[i], prof[i - 1] - 0.06); }
  const M = []; for (let j = Math.max(0, (l.z - T) / PAS | 0); j <= Math.min(N - 1, (l.z + T) / PAS); j++) for (let i = Math.max(0, (l.x - T) / PAS | 0); i <= Math.min(N - 1, (l.x + T) / PAS); i++) {
    const { u, v } = local(l, i * PAS, j * PAS), k = j * N + i; let y, w;
    if (l.plat) { const d = Math.hypot(u, v); w = smooth(l.plat[0] + l.plat[1], l.plat[0], d); y = y0; if (l.id === 'source') y -= 0.75 * smooth(BASSIN + 0.5, BASSIN - 1.6, d); }
    else { const [u0, u1, dl, b] = l.axe, f = clamp((u - u0) / 2, 0, prof.length - 1.001); w = smooth(dl + b, dl, Math.abs(v)) * smooth(u0 - b, u0 + 4, u) * smooth(u1 + b, u1 - 4, u); y = lerp(prof[f | 0], prof[(f | 0) + 1], f % 1); }
    if (w > 0) M.push([k, lerp(H[k], y, w)]);
  }
  for (const [k, y] of M) H[k] = y;
}
// appelé à la fin de construireMonde : le tirage au sort de la forêt est terminé, rien d'autre ne bouge sur la montagne
export function amenager({ arbres, rochers, retirer, poser, rails, saut }) {
  for (const l of LIEUX) if (l.plat || l.axe) remodeler(l);
  R.normales();
  const gene = o => LIEUX.some(l => { const { u, v } = local(l, o.x, o.z), d = Math.hypot(u, v); if (d > 90) return false; const m = o.t === 'roc' ? o.r + 1 : 1.5; if (d < l.clair + m) return true; if (l.axe && u > l.axe[0] - 6 && u < l.axe[1] + 4 && Math.abs(v) < l.axe[2] + m + (l.id === 'tunnel' ? 2 : -1)) return true; return l.id === 'teleski' && Math.abs(u) < 52 && Math.abs(v) < 4 + m; });
  for (const L of [arbres, rochers]) { let n = 0; for (const o of L) { if (gene(o)) { retirer(o); continue; } if (LIEUX.some(l => Math.abs(l.x - o.x) < 95 && Math.abs(l.z - o.z) < 95)) o.y = R.sol(o.x, o.z); L[n++] = o; } L.length = n; }
  for (const l of LIEUX) { const p = l.pose = place(l, 0); l.y = R.sol(p.x, p.z); }
  const mur = (l, u, v, r, h) => { const p = place(l, u, v), o = { ...p, r, t: 'mur' }; if (h !== undefined) { o.h = h; o.y = R.sol(p.x, p.z); } poser(o); };
  { const l = lieu('igloos'); for (const [u, v, , s] of IGLOOS) mur(l, u, v, 2.3 * s, 2.1 * s); }
  { const l = lieu('avion'), q = -10.5; for (let v = -1.2; v <= 6.2; v += 1.2) mur(l, 0, v, 0.85, 1.5); const p = place(l, q), dx = Math.sin(l.a), dz = Math.cos(l.a); saut({ t: 'rampe', w: 7, L: 7.5, h: 1.75, x: p.x, z: p.z, dx, dz }); }
  { const l = lieu('tunnel'); for (let u = 0; u <= l.long; u += 1.3) for (const s of [-1, 1]) mur(l, u, s * (TUNNEL + 0.75), 0.8); }
  { const l = lieu('cercle'); for (const p of PIERRES) mur(l, p.u, p.v, 0.62); }
  { const l = lieu('arche'); for (const s of [-1, 1]) for (const [du, r] of [[0, 1.5], [-1.2, 1], [1.2, 1]]) mur(l, du, s * 5.6, r); }
  { const l = lieu('cloche'); for (const s of [-1, 1]) mur(l, 0, s * 2.7, 0.25); }
  { const l = lieu('taniere'); for (const [du, dv, r] of [[0, -2.6, 1.5], [0, 2.6, 1.5], [2.2, 0, 2], [2, -2, 1.6], [2, 2, 1.6]]) mur(l, TANIERE.u + du, TANIERE.v + dv, r); mur(l, 1, 6.5, 0.9, 1.1); }
  { const l = lieu('source'); for (const [u, v] of [[0, 6.2], [1.2, 6.2], [-1.2, 6.2]]) mur(l, u, v, 0.6, 0.7); }
  { const l = lieu('teleski'), dx = Math.sin(l.a), dz = Math.cos(l.a); for (const u of POTEAUX) if (u) mur(l, u, 0, 0.28); mur(l, 52, 5.5, 2, 2.6); const a = place(l, -6, 1.5), b = place(l, 6, 1.5); rails.push({ t: 'tronc', L: 12, h: 0.55, x: a.x, z: a.z, x2: b.x, z2: b.z, dx, dz, y: R.sol(a.x, a.z) + 0.55, y2: R.sol(b.x, b.z) + 0.6, secret: 'teleski' }); saut({ t: 'rampe', w: 2.4, L: 3.2, h: 0.67, x: a.x - dx * 3.5, z: a.z - dz * 3.5, dx, dz }); }
  R.eclairer([...IGLOOS.map(([u, v]) => { const p = place(lieu('igloos'), u * 0.6, v * 0.6); return [p.x, p.z, 11]; }), (p => [p.x, p.z, 13])(place(lieu('source'), 0, 3))]);
  // bonshommes de neige : cachés hors des pistes, la place est dégagée autour
  for (const [x, z] of SEMEES) BONSHOMMES.push({ x, z, y: R.sol(x, z) }); for (const c of BONSHOMMES) for (const o of [...arbres, ...rochers]) if (Math.hypot(o.x - c.x, o.z - c.z) < o.r + 1.6) { retirer(o); const L = o.t === 'roc' ? rochers : arbres; L.splice(L.indexOf(o), 1); }
}
const SEMEES = [[1004, 876], [540, 1160], [236, 736], [796, 1116], [1340, 476], [1244, 956], [796, 782], [332, 492], [444, 1128], [1164, 798], [380, 574], [1356, 736], [908, 846], [652, 748], [1020, 350]];
