// Lieux spéciaux et secrets : données, terrain et obstacles. Sans dépendance graphique (modèles : bijoux.js, règles : secrets.js)
import { lerp, smooth, clamp } from './util.js?v=18'; import { LACS } from './domaine.js?v=18';
import * as R from './relief.js?v=18';
// a : sens de passage (cap), u : mètres devant, v : mètres sur le côté ; r : distance de découverte ; dep : départ quand on y revient depuis le plan ; plat : [rayon, raccord] ; axe : [u0, u1, demi-largeur, raccord] couloir aplani en travers
// indice : lu avant d'avoir trouvé le lieu ; s : son secret (nom, indice lu une fois sur place, phrase de réussite)
export const LIEUX = [
  { id: 'ruches', nom: 'Le rucher', x: 796, z: 620, a: 0.21, r: 20, dep: [-22, 0], clair: 13, indice: 'Ça bourdonne au-dessus du Tour du lac.', s: ['À pas de loup', 'Traverse l’allée sans réveiller les abeilles : jamais plus de 14 km/h.', 'Pas une abeille n’a bougé'] },
  { id: 'arbre', nom: 'L’arbre à vélos', x: 444, z: 796, a: 0.13, r: 21, dep: [-24, 3], clair: 8, indice: 'Un vieux chêne collectionneur, au-dessus des Marmottes.', s: ['La collection', 'Il garde les vélos des maladroits. Il lui manque le tien.', 'Ton vélo rejoint la collection'] },
  { id: 'dino', nom: 'La dalle aux géants', x: 172, z: 348, a: -0.53, r: 24, dep: [-30, 0], axe: [-28, 23, 6, 9], clair: 8, indice: 'Quelqu’un de très lourd est passé sous la crête des Moutons.', s: ['Sur ses pas', 'Roule dans chacune de ses six empreintes, d’une seule traite.', 'Tu as marché dans ses pas'] },
  { id: 'creux', nom: 'L’arbre creux', x: 156, z: 796, a: -1.45, r: 20, dep: [-22, 0], axe: [-22, 14, 5, 8], clair: 7, indice: 'Une porte sans maison, loin à l’ouest du bois.', s: ['Les lucioles', 'Traverse-le sans toucher le sol.', 'Les lucioles dansent pour toi'] },
  { id: 'mine', nom: 'La mine du Roc', x: 924, z: 332, a: 2.462, r: 21, dep: [-10.5, 2.2], plat: [12, 8], clair: 14, indice: 'Un trou dans la montagne, à l’ouest du Roc noir.', s: ['Dernier chargement', 'Un wagonnet est resté dehors. Pousse-le au fond.', 'La mine a retrouvé son trésor'] },
  { id: 'foin', nom: 'La meule', x: 236, z: 892, a: -0.48, r: 22, dep: [-34, 0], axe: [-34, 14, 5, 9], clair: 12, indice: 'Un épouvantail garde le pré, tout à l’ouest.', s: ['Atterrissage en douceur', 'Un tremplin, une meule de foin : tu as compris.', 'Quel moelleux'] },
  { id: 'etoiles', nom: 'L’observatoire', x: 524, z: 172, a: -0.1, r: 22, dep: [-7, 2], plat: [10, 13], clair: 12, indice: 'Une coupole blanche sous le Grand Adret.', s: ['Pluie d’étoiles', 'Arrête-toi sur la terrasse quand il fait nuit.', 'Une étoile est tombée ici'] },
  { id: 'ponton', nom: 'Le ponton des Aulnes', x: 767, z: 970, a: 0, r: 20, dep: [-20, 0], clair: 0, indice: 'Un plongeoir pour vélo, au nord du lac des Aulnes.', s: ['La bête du lac', 'Jette-toi à l’eau. Quelqu’un voudrait te voir.', 'La bête du lac existe'] },
  { id: 'geant', nom: 'Le géant endormi', x: 604, z: 492, a: -1.08, r: 24, dep: [-15, 1], plat: [10, 12], clair: 12, indice: 'Il ronfle dans la forêt, entre le Couloir et la Gentiane.', s: ['Dans sa main', 'Il dort, la main ouverte. Viens te poser dedans.', 'Le géant t’a fait un clin d’œil'] },
  { id: 'ballon', nom: 'La montgolfière', x: 1052, z: 540, a: 1.13, r: 28, dep: [-34, 0], axe: [-34, 12, 5, 9], clair: 14, indice: 'Un drôle de fruit rayé, tout à l’est.', s: ['Lâchez tout', 'Le pilote s’ennuie. Montre-lui une figure depuis le tremplin.', 'Conquis, il s’envole'] },
];
export const lieu = id => LIEUX.find(l => l.id === id);
export const place = (l, u, v = 0) => { const s = Math.sin(l.a), c = Math.cos(l.a); return { x: l.x + s * u + c * v, z: l.z + c * u - s * v }; };
export const local = (l, x, z) => { const s = Math.sin(l.a), c = Math.cos(l.a), dx = x - l.x, dz = z - l.z; return { u: dx * s + dz * c, v: dx * c - dz * s }; };
// ce que les modèles et les règles partagent : positions [u, v…] dans le repère de chaque lieu
export const RUCHES = [[-7.5, -2.5], [-5, 2.5], [-2.5, -2.5], [0, 2.5], [2.5, -2.5], [5, 2.5], [7.5, -2.5]];
export const EMPREINTES = [[-23, -1.3], [-18.6, 1.3], [-14.2, -1.3], [-9.8, 1.3], [-5.4, -1.3], [-1, 1.3]], COTES = [6, 7.7, 9.4, 11.1, 12.8, 14.5], CRANE = [19.5, 3.6];
export const VOIE = [-5, 12.6], MEULE = { u: 5, r: 3.6, h: 2.5 }, COUPOLE = [1.5, -6.2], PONT = { u: -3, L: 15, w: 2.8, h: 0.9 }, PAUME = [-3.4, 2.7], NACELLE = [3, -9.5];

// là où l'herbe ne pousse pas
const NU = { dino: (u, v) => u > -27 && u < 23 && Math.abs(v) < 3.3, creux: (u, v) => Math.hypot(u, v) < 3, mine: (u, v) => u > -6 && u < 14 && Math.abs(v) < 1.3, foin: (u, v) => Math.hypot(u - MEULE.u, v) < MEULE.r, etoiles: (u, v) => Math.hypot(u + 0.4, v + 0.6) < 4.8 || Math.hypot(u - COUPOLE[0], v - COUPOLE[1]) < 2.9, geant: (u, v) => Math.hypot(u - PAUME[0] + 0.6, v - PAUME[1]) < 2.3 || Math.abs(v) < 1.9 && u > -2 && u < 4 };
export const nu = (x, z) => { for (const l of LIEUX) if (NU[l.id] && Math.abs(l.x - x) < 30 && Math.abs(l.z - z) < 30) { const { u, v } = local(l, x, z); if (NU[l.id](u, v)) return true; } return false; };

function remodeler(l) {
  const { H, N, PAS } = R, T = (l.plat ? l.plat[0] + l.plat[1] : Math.max(-l.axe[0], l.axe[1]) + l.axe[3]) + 4, y0 = R.hauteurBrute(l.x, l.z);
  let prof = null; if (l.axe) { const [u0, u1] = l.axe, n = Math.ceil((u1 - u0) / 2) + 1, y = []; for (let i = 0; i < n; i++) { const p = place(l, u0 + i * 2); y.push(R.hauteurBrute(p.x, p.z)); } prof = y.map((_, i) => { let s = 0, w = 0; for (let k = -4; k <= 4; k++) { const j = clamp(i + k, 0, n - 1), g = 5 - Math.abs(k); s += y[j] * g; w += g; } return s / w; }); for (let i = 1; i < n; i++) prof[i] = Math.min(prof[i], prof[i - 1] - 0.05); }
  const M = []; for (let j = Math.max(0, (l.z - T) / PAS | 0); j <= Math.min(N - 1, (l.z + T) / PAS); j++) for (let i = Math.max(0, (l.x - T) / PAS | 0); i <= Math.min(N - 1, (l.x + T) / PAS); i++) {
    const { u, v } = local(l, i * PAS, j * PAS), k = j * N + i; let y, w;
    if (l.plat) { w = smooth(l.plat[0] + l.plat[1], l.plat[0], Math.hypot(u, v)); y = y0; }
    else { const [u0, u1, dl, b] = l.axe, f = clamp((u - u0) / 2, 0, prof.length - 1.001); w = smooth(dl + b, dl, Math.abs(v)) * smooth(u0 - b, u0 + 4, u) * smooth(u1 + b, u1 - 4, u); y = lerp(prof[f | 0], prof[(f | 0) + 1], f % 1); }
    w *= smooth(6, 11, Math.abs(R.LAT[k])) * (R.EAU[k] > -1 ? 0 : 1); if (w > 0) M.push([k, lerp(H[k], y, w)]);   // les sentiers et l'eau ne bougent pas
  }
  for (const [k, y] of M) H[k] = y;
}
// appelé à la fin de construireMonde : le tirage au sort de la forêt est terminé, rien d'autre ne bouge sur la montagne
export function amenager({ arbres, buissons, rochers, clarines, retirer, poser, saut }) {
  for (const l of LIEUX) if (l.plat || l.axe) remodeler(l);
  R.normales(); const pres = (o, m) => LIEUX.some(l => Math.abs(l.x - o.x) < m && Math.abs(l.z - o.z) < m);
  const gene = o => LIEUX.some(l => { const { u, v } = local(l, o.x, o.z), d = Math.hypot(u, v); if (d > 60) return false; const m = o.t === 'roc' ? o.r + 1 : 1.4; if (d < l.clair + m) return true; if (l.id === 'ponton') return u > -32 && u < 6 && Math.abs(v) < 4 + m; return l.axe && u > l.axe[0] - 5 && u < l.axe[1] + 5 && Math.abs(v) < l.axe[2] + m - 1; });
  for (const L of [arbres, buissons, rochers]) { let n = 0; for (const o of L) { if (gene(o)) { if (L !== buissons) retirer(o); continue; } if (pres(o, 60)) o.y = R.sol(o.x, o.z); L[n++] = o; } L.length = n; }
  for (const c of clarines) c.y = R.sol(c.x, c.z);
  for (const l of LIEUX) l.y = R.sol(l.x, l.z);
  const mur = (l, u, v, r, h) => { const p = place(l, u, v), o = { ...p, r, t: 'mur' }; if (h !== undefined) { o.h = h; o.y = R.sol(p.x, p.z); } poser(o); }, rampe = (l, u, k) => { const p = place(l, u); saut({ t: 'rampe', bois: true, x: p.x, z: p.z, dx: Math.sin(l.a), dz: Math.cos(l.a), ...k }); };
  { const l = lieu('ruches'); for (const [u, v] of RUCHES) mur(l, u, v, 0.5, 1.3); }
  { const l = lieu('arbre'), o = { x: l.x, z: l.z, y: l.y, s: 2.15, a: 0.7, v: 7, r: 0.95, t: 'arbre' }; arbres.push(o); poser(o); }
  { const l = lieu('dino'); for (const u of COTES) for (const s of [-1, 1]) mur(l, u, s * 2.5, 0.25); mur(l, ...CRANE, 1.5); mur(l, 2, -3.6, 0.4, 0.8); }
  { const l = lieu('creux'); for (const s of [-1, 1]) for (const u of [-1.9, -0.7, 0.7, 1.9]) mur(l, u, s * (2.75 - Math.abs(u) * 0.12), 0.8); }
  { const l = lieu('mine'); for (const s of [-1, 1]) { mur(l, 12.8, s * 2.3, 0.7); mur(l, 14, s * 3.8, 1.8); } mur(l, 15, 0, 1.6); mur(l, 3, 6.5, 1.2, 1); }
  { const l = lieu('foin'); rampe(l, -11.5, { w: 3, L: 5, h: 1.5 }); mur(l, 3, 7.5, 0.9, 1.3); mur(l, 6, 8.2, 0.9, 1.3); mur(l, 0, -6.5, 0.3); }
  { const l = lieu('etoiles'); mur(l, ...COUPOLE, 2.8); }
  { const l = lieu('ponton'), p = place(l, PONT.u); l.lac = LACS.find(L => L.id === 'aulnes').y; const y0 = R.sol(p.x, p.z) + 0.03; l.bout = y0 + PONT.h; saut({ t: 'pont', bois: true, L: PONT.L, w: PONT.w, x: p.x, z: p.z, dx: Math.sin(l.a), dz: Math.cos(l.a), y0, y1: l.bout }); }
  { const l = lieu('geant'); mur(l, 2.6, 0, 1.9); for (const s of [-1, 1]) { mur(l, 1, s * 1.1, 0.7, 1.1); mur(l, -0.6, s * 1.25, 0.6, 1); } }
  { const l = lieu('ballon'); rampe(l, -13, { w: 3.2, L: 6, h: 1.9 }); mur(l, ...NACELLE, 1.1, 1.4); }
  R.eclairer([['ruches', 0, 0, 0], ['creux', 0, 0, 9], ['mine', 11, 0, 11], ['etoiles', 0, -3, 12], ['ponton', -3, 0, 9], ['geant', -3, 0, 11]].filter(q => q[3]).map(([id, u, v, r]) => { const p = place(lieu(id), u, v); return [p.x, p.z, r]; }));
}
