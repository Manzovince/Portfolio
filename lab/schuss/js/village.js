// Village des Arolles, rivière gelée et sentier des traîneaux : plan, terrain et obstacles. Sans dépendance graphique (modèles : bourg.js et traineau.js, conduite : attelage.js)
import { lerp, smooth, clamp, spline, mulberry32 } from './util.js?v=20';
import * as R from './relief.js?v=20';
import { LACS } from './domaine.js?v=20';

// ── la rivière des Aulnes sort du lac, traverse le village et finit dans un étang au bout de la vallée
export const RIVIERE = { nom: 'Rivière des Aulnes', l: 4.8, pts: [[944, 1238], [918, 1245], [890, 1246], [862, 1238], [812, 1235], [765, 1238], [715, 1239], [676, 1246], [648, 1270], [622, 1300], [590, 1318], [556, 1314], [537, 1290], [528, 1262], [500, 1244], [468, 1238], [442, 1244], [412, 1272], [385, 1300], [350, 1318], [318, 1306], [292, 1290]] };
export const PATINOIRE = { x: 814, z: 1235, r: 9.5 }, ETANG = { nom: 'Étang des Castors', x: 286, z: 1287, r: 23 };
// ── le sentier des traîneaux : une boucle qui part du chenil, descend la vallée et revient par l'autre rive
export const SENTE = { nom: 'Sentier des traîneaux', l: 4.4, pts: [[690, 1276], [668, 1296], [640, 1326], [600, 1346], [540, 1358], [478, 1362], [430, 1348], [388, 1334], [350, 1348], [306, 1334], [268, 1322], [246, 1296], [256, 1262], [290, 1246], [326, 1258], [366, 1250], [400, 1228], [444, 1210], [496, 1212], [552, 1218], [606, 1233], [640, 1220], [667, 1206], [688, 1204], [699, 1213], [700, 1227]] };
// ponts : on passe dessus à skis, dessous en patinant sur la rivière. L : longueur, h : hauteur ajoutée au milieu
export const PONTS = [{ id: 'place', x: 770, z: 1237.5, L: 28, w: 4.6, h: 2.75, pierre: true }, { id: 'chenil', x: 700, z: 1240, L: 28, w: 3.8, h: 2.75 }];
export const PLACE = { x: 770, z: 1271, r: 17 }, CHENIL = { id: 'chenil', nom: 'Le chenil', x: 690, z: 1268, dep: [700, 1264, -0.83] };
// maisons : a = orientation de la façade ; g : grande maison à étage ; ens : enseigne ; store : couleurs de l'auvent
export const MAISONS = [
  { x: 812, z: 1297, a: -2.25, s: 1.42, v: 3, hotel: 1, ens: 'HÔTEL DES AROLLES' },
  { x: 736, z: 1262, a: 1.57, s: 1.3, v: 0, ens: 'BOULANGERIE', store: ['#c9382c', '#f4ede0'] }, { x: 733, z: 1283, a: 1.85, s: 1.34, v: 2, g: 1, ens: 'SKIS ET PATINS', store: ['#2f5f8e', '#f4ede0'] }, { x: 742, z: 1303, a: 2.5, s: 1.28, v: 5, ens: 'ÉPICERIE', store: ['#3f7a5a', '#f4ede0'] },
  { x: 806, z: 1262, a: -1.6, s: 1.36, v: 6, g: 1, ens: 'CAFÉ DE LA PLACE', store: ['#d0913a', '#f4ede0'] }, { x: 791, z: 1210, a: 3.14, s: 1.2, v: 4, ens: 'ÉCOLE DE SKI' },
  { x: 716, z: 1306, a: 2.0, s: 1.22, v: 1 }, { x: 722, z: 1329, a: 2.6, s: 1.36, v: 7, g: 1 }, { x: 796, z: 1329, a: 3.5, s: 1.26, v: 8 }, { x: 822, z: 1322, a: -2.6, s: 1.2, v: 9 }, { x: 838, z: 1302, a: -2.2, s: 1.4, v: 10, g: 1 }, { x: 834, z: 1267, a: -1.75, s: 1.3, v: 11 }, { x: 846, z: 1284, a: -1.9, s: 1.2, v: 12 }, { x: 864, z: 1266, a: -1.9, s: 1.34, v: 13, g: 1 }, { x: 878, z: 1287, a: -2.0, s: 1.25, v: 14 },
];
export const EGLISE = { x: 770, z: 1317, a: 3.1416, s: 1.5 }, GRANGE = { x: 680, z: 1262, a: 1.35, s: 1.25 };
export const MAZOTS = [[696, 1296, 0.6, 1.1], [856, 1311, -1.2, 1.15], [752, 1337, 0.3, 1], [893, 1268, -0.6, 1.05], [560, 1336, 0.9, 1.2], [470, 1256, 2.6, 1.15]];   // greniers sur pilotis, au village et le long de la rivière
export const NICHES = [[697, 1277.5, -2.7], [702, 1280.5, -2.9], [707.5, 1281.5, 3.1]];
export const ETALS = [[787, 1262, -1.95, 0], [789.5, 1268, -1.65, 1], [789, 1274.5, -1.4, 2], [785.5, 1280.5, -1.05, 3]], FONTAINE = { x: 757, z: 1262, r: 2.1 }, SAPIN = { x: 770, z: 1274, r: 1.5 }, KIOSQUE = { x: 822, z: 1253.5 };
export const LAMPES = [[764, 1254], [776, 1254], [751, 1255], [789, 1254], [748, 1270], [751, 1290], [764, 1295], [777, 1295], [794, 1289], [764, 1221], [776, 1221], [798, 1249.5], [830, 1222], [798, 1222], [848, 1250], [853, 1273], [830, 1286], [727, 1294], [712, 1262], [694, 1250], [735, 1249], [731, 1315], [809, 1314], [786, 1312]];
export const BANCS = [[757, 1267, 0], [778, 1282, -2.4], [762, 1281, 2.5], [783, 1255.5, 3.14], [746, 1256, 2.6], [806, 1251, 3.14], [828, 1221.5, 0], [764, 1306, 1.9]];
export const CLOTURES = [[[686, 1284], [694, 1287], [704, 1288], [712, 1286]], [[712, 1286], [713, 1278], [710, 1272]], [[806, 1335], [812, 1330], [832, 1328]], [[850, 1276], [856, 1279], [860, 1278]], [[741, 1322], [736, 1336], [724, 1340]], [[668, 1254], [672, 1251], [682, 1250]]];
// rues de neige tassée : [points, largeur]
const RUES = [[[[770, 1204], [770, 1224]], 5], [[[770, 1251], [768, 1262], [759, 1270], [757, 1281], [764, 1291], [770, 1301]], 5], [[[770, 1254], [780, 1264], [783, 1276], [777, 1288], [770, 1296]], 5], [[[759, 1270], [748, 1272], [726, 1271], [706, 1262], [696, 1258]], 4.4], [[[781, 1272], [797, 1276], [818, 1279], [846, 1274], [868, 1276]], 4], [[[757, 1281], [750, 1294], [733, 1300], [726, 1314]], 3.6], [[[777, 1288], [790, 1305], [806, 1312], [826, 1310]], 3.6], [[[700, 1251], [698, 1262], [690, 1276]], 4.4]];

const RAMPE = [[284, 1289], [270, 1284], [260, 1275], [255, 1264], [262, 1257]];   // de l'étang au sentier
export const riviere = [], sente = [], rampe = [];
const proche = (P, x, z) => { let b = null, m = 1e9; for (const p of P) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < m) { m = d; b = p; } } return [b, Math.sqrt(m)]; };
export const demi = (x, z) => Math.max(RIVIERE.l, 0) + (PATINOIRE.r - RIVIERE.l) * smooth(20, 6, Math.abs(x - PATINOIRE.x)) * (z < 1260 ? 1 : 0);
// parcourt la grille autour d'une ligne et donne à chaque case son point le plus proche
function long(P, T, f) { const { N, PAS } = R, vus = new Map(); P.forEach((p, i) => { for (let b = Math.max(0, Math.floor((p.z - T) / PAS)); b <= Math.min(N - 1, (p.z + T) / PAS); b++) for (let a = Math.max(0, Math.floor((p.x - T) / PAS)); a <= Math.min(N - 1, (p.x + T) / PAS); a++) { const k = b * N + a, d = Math.hypot(a * PAS - p.x, b * PAS - p.z), v = vus.get(k); if (d < T && (!v || d < v[0])) vus.set(k, [d, i, a * PAS, b * PAS]); } }); for (const [k, [d, i, x, z]] of vus) f(k, d, P[i], x, z); }
const lisser = (y, r) => y.map((_, i) => { let s = 0, w = 0; for (let k = -r; k <= r; k++) { const g = r + 1 - Math.abs(k); s += y[clamp(i + k, 0, y.length - 1)] * g; w += g; } return s / w; });

function creuser() {
  const { H, GLACE, DAME, N, PAS } = R, P = spline(RIVIERE.pts, 2), L = LACS.find(l => l.id === 'vallee'), h = lisser(P.map(p => R.hauteurBrute(p.x, p.z)), 6);
  // le niveau part de celui du lac et ne remonte jamais : petite chute gelée à la sortie, puis une pente à peine sensible
  let y = L.y; P.forEach((p, i) => { const but = Math.min(h[i] - 0.75, 14.15); y = p.x > 912 ? L.y : Math.max(Math.min(y - 0.006, but), y - 0.22, 11.35); p.y = y; }); const yp = P[P.length - 1].y; riviere.push(...P);
  const pose = (k, d, l, y, x, z) => { const cut = Math.max(0, H[k] - y), b = 3.2 + cut * 2.1, w = smooth(l + b, l + 0.4, d); if (d < l) H[k] = y; else if (H[k] > y) H[k] = lerp(H[k], y + 0.25 * Math.min(1, d - l), w); else H[k] = lerp(H[k], y + 0.35, w); const g = smooth(l + 0.7, l - 0.9, d); if (g > GLACE[k]) { GLACE[k] = g; DAME[k] *= 1 - g; } };
  long(P, 24, (k, d, p, x, z) => { if (GLACE[k] > 0.5 && p.x > 905) return; if (p.s > P.len - 14) return; pose(k, d, demi(p.x, p.z) * (0.94 + 0.12 * Math.sin(p.s * 0.11)), p.y, x, z); });
  const E = ETANG, r = E.r; E.y = yp; for (let j = (E.z - 60) / PAS | 0; j <= (E.z + 60) / PAS; j++) for (let i = (E.x - 60) / PAS | 0; i <= (E.x + 60) / PAS; i++) { const x = i * PAS, z = j * PAS, a = Math.atan2(z - E.z, x - E.x), l = r * (1 + 0.14 * Math.sin(a * 2 + 1) + 0.07 * Math.sin(a * 5)); pose(j * N + i, Math.hypot(x - E.x, z - E.z), l, yp, x, z); }
}
// tasse la neige le long d'une ligne (DAME va jusqu'à 2 : le terrain y dessine une rue, voir gl.js) ; lis : aplanit aussi le terrain, c'est le sentier des traîneaux
function tasser(pts, l, lis) {
  const { H, DAME, LAT, GLACE } = R, P = spline(pts, 2); let y = P.map(p => R.hauteurBrute(p.x, p.z)); if (lis) y = lisser(lisser(y, 6), 4); P.forEach((p, i) => { p.y = y[i] - 0.14; });
  long(P, l / 2 + 7, (k, d, p, x, z) => { if (GLACE[k] > 0.05) return; const g = smooth(l / 2 + 1, l / 2 - 1, d); if (lis) H[k] = lerp(H[k], p.y, smooth(l / 2 + 6, l / 2 + 0.4, d)); else H[k] -= g * 0.12; if (g * 2 > DAME[k]) { DAME[k] = g * 2; LAT[k] = lis ? (x - p.x) * -p.dz + (z - p.z) * p.dx : 50; } }); return P;
}
// hauteur du tablier d'un pont, u : mètres depuis le milieu vers le sud
export const tablier = (p, u) => { const c = Math.cos(Math.PI * clamp(u / p.L, -0.5, 0.5)); return lerp(p.y0, p.y1, u / p.L + 0.5) + p.h * c * c; };

// appelé en tout dernier : rien d'autre ne bouge sur la montagne
export function batirVillage({ arbres, rochers, retirer, poser, chalets, pont }) {
  creuser(); sente.push(...tasser(SENTE.pts, SENTE.l, true)); for (const [p, l] of RUES) tasser(p, l); rampe.push(...tasser(RAMPE, 5, true)); R.normales();
  const gene = o => { const m = o.t === 'roc' ? o.r + 0.6 : 1.2, [p, d] = proche(riviere, o.x, o.z); if (d < demi(p.x, p.z) + m + 0.6 || Math.hypot(o.x - ETANG.x, o.z - ETANG.z) < ETANG.r * 1.2 + m) return true; if (Math.min(proche(sente, o.x, o.z)[1], proche(rampe, o.x, o.z)[1]) < SENTE.l / 2 + m + 0.5) return true;
    const pr = (x, z, r) => Math.hypot(o.x - x, o.z - z) < r + m; return MAISONS.some(c => pr(c.x, c.z, (c.hotel || c.g ? 5.6 : 4.4) * c.s)) || pr(EGLISE.x, EGLISE.z, 13) || pr(GRANGE.x, GRANGE.z, 7) || pr(CHENIL.x, 1274, 13) || pr(702, 1259, 9) || MAZOTS.some(c => pr(c[0], c[1], 3.6)) || CLOTURES.some(P => proche(spline(P, 1), o.x, o.z)[1] < m + 0.4) || LAMPES.some(l => pr(l[0], l[1], 1)) || RUES.some(([P, l]) => proche(spline(P, 3), o.x, o.z)[1] < l / 2 + m); };
  const Z = o => o.z > 1140 && o.x < 960 && o.x > 200 && o.z < 1420; for (const L of [arbres, rochers]) { let n = 0; for (const o of L) { if (Z(o)) { if (gene(o)) { retirer(o); continue; } o.y = R.sol(o.x, o.z); } L[n++] = o; } L.length = n; }
  // bâtiments : murs en cercles, comme les autres chalets
  const cercle = (x, z, r, h) => { const o = { x, z, r, t: 'mur' }; if (h !== undefined) { o.h = h; o.y = R.sol(x, z); } poser(o); return o; }, bloc = (c, U, r) => { const ca = Math.cos(c.a), sa = Math.sin(c.a); for (const [u, v] of U) cercle(c.x + (u * ca + v * sa) * c.s, c.z + (-u * sa + v * ca) * c.s, r * c.s); };
  for (const m of MAISONS) { const c = { ...m, y: R.sol(m.x, m.z), village: true }, k = m.hotel ? 1.55 : m.g ? 1.3 : 1; chalets.push(c); bloc(c, [[-1.3, -1.6], [1.3, -1.6], [-1.3, 0], [1.3, 0], [-1.3, 1.6], [1.3, 1.6]].map(q => q.map(e => e * k)), 1.55 * (k > 1 ? 1.12 : 1)); }
  EGLISE.y = R.sol(EGLISE.x, EGLISE.z); bloc(EGLISE, [[-1.4, 3], [1.4, 3], [-1.4, 0.8], [1.4, 0.8], [-1.4, -1.4], [1.4, -1.4], [-1.2, -3.4], [1.2, -3.4], [0, -4.6]], 1.6); GRANGE.y = R.sol(GRANGE.x, GRANGE.z); bloc(GRANGE, [[-1.4, 1.4], [1.4, 1.4], [-1.4, -1.4], [1.4, -1.4], [0, 0]], 1.6);
  for (const [x, z, , s] of MAZOTS) cercle(x, z, 1.9 * s); for (const [x, z] of LAMPES) cercle(x, z, 0.16); for (const [x, z] of NICHES) cercle(x, z, 0.75, 1.1); for (const [x, z, a] of ETALS) for (const k of [-0.9, 0.9]) cercle(x + Math.cos(a) * k, z - Math.sin(a) * k, 1);
  for (const P of CLOTURES) for (let i = 1; i < P.length; i++) { const [a, b] = [P[i - 1], P[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])); for (let k = 0; k <= n; k++) cercle(lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n), 0.2, 0.95); } for (const [x, z, a] of BANCS) for (const k of [-0.5, 0.5]) cercle(x + Math.cos(a) * k, z - Math.sin(a) * k, 0.4, 0.6);
  cercle(FONTAINE.x, FONTAINE.z, FONTAINE.r); cercle(SAPIN.x, SAPIN.z, SAPIN.r); cercle(KIOSQUE.x, KIOSQUE.z, 1.7);
  for (const p of PONTS) {
    p.y0 = R.sol(p.x, p.z - p.L / 2); p.y1 = R.sol(p.x, p.z + p.L / 2); pont(p); const e = p.w / 2 + 0.14;
    for (let u = -p.L / 2 + 1.2; u <= p.L / 2 - 1.2; u += 0.62) { const y = tablier(p, u); for (const s of [-1, 1]) poser({ x: p.x + s * e, z: p.z + u, r: 0.16, t: 'mur', y, h: 1, bas: y - 0.7 }); const g = R.sol(p.x, p.z + u); if (y - g > 0.8 && Math.abs(u) > RIVIERE.l + 1.6) for (let v = -e + 0.5; v < e; v += 0.9) poser({ x: p.x + v, z: p.z + u, r: 0.5, t: 'mur', y: g, h: y - g - 0.45, pile: true }); }
  }
  R.eclairer([...LAMPES.map(([x, z]) => [x, z, 13]), ...MAISONS.map(c => [c.x + Math.sin(c.a) * 6, c.z + Math.cos(c.a) * 6, 11]), [PLACE.x, PLACE.z, 26], [EGLISE.x, EGLISE.z - 9, 14], [CHENIL.x + 3, CHENIL.z + 2, 14], [PATINOIRE.x, PATINOIRE.z, 20]]);
}
export { mulberry32 };
