// Le plan du bourg de Port-Sauge : maisons, place, rue du port, quai, pontons, lampes, habitants. Sans dépendance graphique (utilisable dans Node) ; les volumes sont dans village.js.
// Il est posé en dernier, avec ses propres tirages : le reste du monde ne change pas quand on y touche
import { clamp, lerp, smooth } from './util.js?v=11';
import * as R from './relief.js?v=11';
export const PLACE = { x: 514, z: 986, rx: 11.6, rz: 9.2 }, NIV = 2.7;   // NIV : dessus du quai (le lac est à 2)
// a : cap de la façade ; W, D : largeur et profondeur ; e : niveaux ; rez, haut : matières ; faite : 'z' pignon en façade, 'x' long pan en façade
export const MAISONS = [
  { id: 'hotel', x: 524, z: 961.3, a: 0, W: 11, D: 8.6, e: 3, rez: 'crepi', mur: '#ecdfc4', haut: 'crepi', bois: '#8a5a38', toit: '#7f858b', volet: '#2f6b5c', faite: 'x', balcon: [1, 2], nom: 'HÔTEL DU LAC', lucarnes: 3, fume: 1 },
  { id: 'four', x: 500.6, z: 971, a: 1.25, W: 7, D: 6.4, e: 2, rez: 'pierre', mur: '#b9ae9c', haut: 'planches', bois: '#a56f42', toit: '#8d7c6a', volet: '#b3423a', faite: 'z', balcon: [1], nom: 'BOULANGERIE', store: '#c9483a', fume: 1 },
  { id: 'cafe', x: 531.6, z: 984.6, a: -Math.PI / 2, W: 8, D: 6.2, e: 2, rez: 'crepi', mur: '#e4b98a', haut: 'rondins', bois: '#9a683c', toit: '#8a6a55', volet: '#3f7a5a', faite: 'x', nom: 'CAFÉ', store: '#2f7f78', lucarnes: 2 },
  { id: 'port', x: 503.4, z: 1001.2, a: 0.06, W: 8.4, D: 7, e: 3, rez: 'pierre', mur: '#b3a999', haut: 'planches', bois: '#a3703f', toit: '#7f858b', volet: '#e0ddd0', faite: 'z', balcon: [1, 2], fume: 1 },
  { id: 'rose', x: 525.2, z: 1000.4, a: -0.06, W: 7.4, D: 6.4, e: 2, rez: 'crepi', mur: '#e0a996', haut: 'crepi', bois: '#8a5a38', toit: '#8d7c6a', volet: '#2f5f8e', faite: 'z', balcon: [1] },
  { id: 'coin', x: 509.4, z: 956.6, a: -0.785, W: 7.2, D: 6.2, e: 2, rez: 'crepi', mur: '#efe6d2', haut: 'planches', bois: '#b27a48', toit: '#8a6a55', volet: '#d0913a', faite: 'x', lucarnes: 1 },
  { id: 'entree', x: 498, z: 946.6, a: -0.785, W: 6.6, D: 6, e: 2, rez: 'pierre', mur: '#a9a092', haut: 'rondins', bois: '#8a5a38', toit: '#7f858b', volet: '#3f7a5a', faite: 'z', balcon: [1], fume: 1 },
  { id: 'verger', x: 488.4, z: 960.6, a: 2.356, W: 6.4, D: 5.8, e: 2, rez: 'crepi', mur: '#d9d3c4', haut: 'planches', bois: '#6f4a30', toit: '#8d7c6a', volet: '#b3423a', faite: 'z' },
  { id: 'est', x: 538, z: 961.6, a: -0.12, W: 7, D: 6, e: 2, rez: 'pierre', mur: '#b9ae9c', haut: 'rondins', bois: '#b07a46', toit: '#8a6a55', volet: '#2f5f8e', faite: 'z', balcon: [1] },
  { id: 'haute', x: 552.4, z: 964.2, a: 0.1, W: 6.6, D: 6, e: 1, rez: 'pierre', mur: '#a9a092', haut: 'rondins', bois: '#74503a', toit: '#7f858b', volet: '#d0913a', faite: 'x', fume: 1 },
  { id: 'jardin', x: 490.2, z: 1001.4, a: 0.22, W: 6.8, D: 6, e: 2, rez: 'crepi', mur: '#e6cf9c', haut: 'planches', bois: '#9a683c', toit: '#8d7c6a', volet: '#3f7a5a', faite: 'x', lucarnes: 1 },
];
export const EGLISE = { x: 493.8, z: 986, a: Math.PI / 2, W: 7.6, D: 13 }, BASE = { x: 536.4, z: 1005.6, a: 0.16, W: 8.4, D: 6.6 }, LAVOIR = { x: 498.4, z: 1012.6, a: 0.1, W: 5.4, D: 3.2 };
const loc = (o, u, v) => [o.x + Math.cos(o.a) * u + Math.sin(o.a) * v, o.z - Math.sin(o.a) * u + Math.cos(o.a) * v];
export const TOUR = (([x, z]) => ({ x, z, a: EGLISE.a, W: 3.6, D: 3.6 }))(loc(EGLISE, 5.2, 4.4));
// bord du quai, d'ouest en est : il suit la rive (niveau de l'eau) ; chaque pan est un tablier où l'on marche
const BORD = [[495.5, 1018.5], [505, 1017.1], [515, 1015.9], [525, 1015], [533, 1014], [541, 1011.7]], LQ = 3.8;
export const QUAI = BORD.slice(1).map((b, i) => { const a = BORD[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L; return { a, b, L, tx, tz, nx: -tz, nz: tx }; });   // n : vers l'eau
const bordEn = x => { for (const q of QUAI) if (x <= q.b[0]) return q.a[1] + (x - q.a[0]) / (q.b[0] - q.a[0]) * (q.b[1] - q.a[1]); return BORD.at(-1)[1]; };
export { bordEn, LQ };
export const RUE = [[514.2, 993], [514.6, 999], [515.2, 1005], [515.4, 1013.4]], LARGE = 4.6;
export const PONTONS = [{ x: 509.5, L: 12 }, { x: 528.5, L: 9.5 }].map(p => ({ t: 'ponton', x: p.x, z: bordEn(p.x) - 0.5, dx: 0, dz: 1, L: p.L, w: 2, y: () => NIV + 0.02 }));
export const BARQUES = [{ x: 507.2, z: 1022.5, a: 0.1, c: '#2f6f78', l: '#efe6d2' }, { x: 511.8, z: 1024.4, a: 3.05, c: '#b3423a', l: '#efe6d2' }, { x: 526.3, z: 1020.4, a: -0.08, c: '#efe6d2', l: '#2f5f8e' }, { x: 531.3, z: 1020.6, a: 0.12, c: '#3f7a5a', l: '#e8c86a', voile: 1 }];
export const FONTAINE = { x: 514, z: 986 }, TILLEULS = [[506.6, 991.2], [521.4, 991.4]];
const suit = (x, d) => [x, bordEn(x) - d];
export const LAMPES = [[505.2, 981.2], [522.8, 979.6], [524.2, 994.6], [504.2, 995], [511.6, 1003.6], [518.3, 1008], [506.2, 968.2], [531, 971.2], [492.6, 947.8], ...[500, 512.6, 521.5, 531].map(x => suit(x, 0.7))];
// cordées de lampions au-dessus de la place : d'une lampe à l'autre
export const LAMPIONS = [[0, 1], [1, 2], [2, 3], [3, 0]];
export const ETALS = [{ x: 509.4, z: 980.6, a: 0.5, c: '#d0913a', q: 0 }, { x: 519.3, z: 980.3, a: -0.55, c: '#3f7a5a', q: 1 }];
export const TERRASSE = [[526.2, 982], [526.4, 985.2], [525.9, 988.3]], TABLES_HOTEL = [[519.6, 968.4], [523, 968.8], [527.6, 968.6]];
export const BANCS = [[509.8, 995.2, 0], [518.8, 995.2, 0], [507.4, 986.6, 1.57], [...suit(503.6, 3.1), 0.12], [...suit(519, 3.1), 0.1], [...suit(533, 3.1), 0.2]];
export const POTAGERS = [{ x: 505.4, z: 944.8, a: -0.785, W: 5.4, D: 4 }, { x: 484.6, z: 993.6, a: 0.2, W: 6, D: 4.2 }];
export const LINGE = [[532.4, 955], [537.4, 954.2]];
export const LISIERE_MUR = [[[506.4, 995.9], [512, 996.7]], [[517, 996.7], [521.4, 996.2]], [[512.1, 997.4], [512.9, 1005], [513, 1009.6]], [[517, 997.4], [517.8, 1005], [517.9, 1009.6]]];   // murets : parapet de la place, puis les deux bords de la rue
// habitants : [x, z, cap, tenue, peau] ; T : va-et-vient le long d'un trajet
export const GENS = [
  { x: 511.3, z: 988.8, cap: 1.7, k: 1, peau: 0 }, { x: 512.7, z: 988.5, cap: -1.4, k: 5, peau: 2 }, { x: 509, z: 979.5, cap: 0.5, k: 6, peau: 0 }, { x: 510.2, z: 982.3, cap: -2.5, k: 3, peau: 1 },
  { x: 524.7, z: 983.5, cap: -1.3, k: 7, peau: 2 }, { x: 509.7, z: 1027.5, cap: 0.35, k: 8, peau: 0, peche: 1 }, { x: 534.6, z: 1010.3, cap: 0.3, k: 0, peau: 1 },
  { T: [[500, 1015.7], [507, 1014.6], [515.4, 1013.6], [525, 1012.9], [535, 1011.4]], k: 2, peau: 0, vit: 1.05 }, { T: [[520, 973.4], [518.6, 978.4], [517.4, 988], [514.6, 996], [515, 1004], [515.5, 1012.6]], k: 4, peau: 2, vit: 1.2 },
];
export const BETES = [['chat', 517.8, 994.2], ['chat', 503.6, 1007.4], ['chat', 529, 969.6], ['chien', 512, 990.4]];
export const VERDURE = [[508.9, 998.4, 0.6, 1], [509.2, 1003.2, 0.7, 0], [508.8, 1006.6, 0.55, 1], [519.8, 998.2, 0.55, 0], [520.2, 1003.8, 0.7, 1], [521, 1007, 0.5, 0], [529.8, 1003, 0.6, 1], [497.6, 1005.6, 0.65, 0], [495, 1008.6, 0.6, 1], [503.4, 976.4, 0.5, 0], [507.2, 962, 0.5, 1], [516.4, 962.4, 0.6, 0], [531.6, 961, 0.7, 1], [533.2, 966.4, 0.45, 0], [542.6, 963.4, 0.6, 1], [536.2, 980.4, 0.7, 1], [535.6, 989.6, 0.5, 0], [485.4, 988.6, 0.8, 1], [487.2, 981, 0.7, 0], [493.8, 965, 0.6, 1], [503, 950.6, 0.6, 0], [493.4, 942.6, 0.7, 1]], VERGER = [[482.4, 1000.6, 0.62, 7], [496.6, 995.2, 0.55, 7], [543.2, 978.6, 0.7, 6], [513.6, 947.8, 0.6, 7], [518.4, 944.6, 0.55, 7], [480.8, 986, 0.75, 6], [545.8, 966.6, 0.6, 7]];
// peut-on poser le pied ici ? Le quai et les pontons sont des pierres et des planches au-dessus de l'eau
export const surQuai = (x, z) => QUAI.some(q => { const X = x - q.a[0], Z = z - q.a[1], u = X * q.tx + Z * q.tz, v = -(X * q.nx + Z * q.nz); return u > 0 && u < q.L && v > 0.5 && v < LQ; }) || PONTONS.some(p => { const X = x - p.x, Z = z - p.z, u = X * p.dx + Z * p.dz; return u > 1 && u < p.L - 0.4 && Math.abs(X * p.dz - Z * p.dx) < p.w / 2 - 0.3; });
export const maisons = [], occupe = (x, z, m = 0) => {
  if (Math.hypot((x - PLACE.x) / (PLACE.rx + m), (z - PLACE.z) / (PLACE.rz + m)) < 1) return true;
  for (const o of [...MAISONS, EGLISE, TOUR, BASE, LAVOIR, ...POTAGERS]) { const ex = x - o.x, ez = z - o.z, u = ex * Math.cos(o.a) - ez * Math.sin(o.a), v = ex * Math.sin(o.a) + ez * Math.cos(o.a); if (Math.abs(u) < o.W / 2 + 0.9 + m && Math.abs(v) < o.D / 2 + 1.2 + m) return true; }
  if (x > 494.5 && x < 542 && z > bordEn(x) - LQ - 0.4 - m && z < bordEn(x) + 2.6 + m) return true; for (const p of PONTONS) if (Math.abs(x - p.x) < 4.5 && z > p.z && z < p.z + p.L + 2) return true;
  for (let i = 0; i < RUE.length - 1; i++) if (z >= RUE[i][1] - 1 && z <= RUE[i + 1][1] + 1 && Math.abs(x - lerp(RUE[i][0], RUE[i + 1][0], clamp((z - RUE[i][1]) / (RUE[i + 1][1] - RUE[i][1])))) < LARGE / 2 + 0.7 + m) return true;
  return false; };
// cercles d'arrêt le long d'un rectangle (murs), d'un muret, ou autour d'un objet
function murs(poser, o, r = 1.05) { const U = Math.max(0, o.W / 2 - r + 0.12), V = Math.max(0, o.D / 2 - r + 0.12), n = Math.max(1, Math.ceil(U * 2 / 1.5)), m = Math.max(1, Math.ceil(V * 2 / 1.5)), p = (u, v) => { const [x, z] = loc(o, u, v); poser({ x, z, r, t: 'mur' }); }; for (let i = 0; i <= n; i++) for (const s of [-1, 1]) p(lerp(-U, U, i / n), s * V); for (let j = 1; j < m; j++) for (const s of [-1, 1]) p(s * U, lerp(-V, V, j / m)); }
// M : le monde déjà semé. On y retire ce qui gêne, puis on ajoute maisons, tabliers, arbres de la place, arrêts et lampes
export function poserBourg(M) {
  const { poser, retirer, tabliers, arbres } = M; for (const k of ['arbres', 'buissons', 'rochers', 'cailloux', 'roseaux', 'flottes', 'racines']) { const L = M[k], G = L.filter(o => { if (Math.abs(o.x - 514) > 60 || Math.abs(o.z - 980) > 60 || !occupe(o.x, o.z, k === 'arbres' ? 1.6 : 0)) return true; retirer(o); return false; }); if (G.length < L.length) { L.length = 0; for (const o of G) L.push(o); } }
  for (const o of MAISONS) { const f = loc(o, 0, o.D / 2 + 0.6); maisons.push({ ...o, y: R.sol(...f) }); murs(poser, o); }
  for (const o of [EGLISE, BASE, LAVOIR]) o.y = R.sol(...loc(o, 0, o.D / 2 + 0.4)); BASE.y = Math.max(BASE.y, NIV + 0.02); R.creuser(BASE, BASE.y - 0.25); LAVOIR.y = Math.max(LAVOIR.y, NIV + 0.05); TOUR.y = EGLISE.y; murs(poser, EGLISE, 1.3); murs(poser, TOUR); 
  // la remise est ouverte : on y entre entre les râteliers
  { const p = (u, v, r) => { const [x, z] = loc(BASE, u, v); poser({ x, z, r, t: 'mur' }); }, d = BASE.D / 2; for (const s of [-1, 1]) { for (let v = -d + 0.5; v < d - 0.6; v += 0.7) p(s * 3.45, v, 0.95); p(s * (BASE.W / 2 - 0.68), d - 0.06, 0.55); p(s * 3.85, -d + 0.15, 0.68); } for (let u = -2.6; u <= 2.6; u += 0.4) { p(u, -d + 0.15, 0.25); p(u, -d - 0.1, 0.4); } p(-4.9, d - 1.9, 0.45); p(-4.9, d - 0.5, 0.45); const [x, z] = loc(BASE, 0, -d); tabliers.push({ t: 'remise', x, z, dx: Math.sin(BASE.a), dz: Math.cos(BASE.a), L: BASE.D + 1.7, w: BASE.W, y: u => u < BASE.D ? BASE.y + 0.06 : NIV }); }
  for (const s of [-1, 1]) for (const v of [-1.3, 1.3]) { const [x, z] = loc(LAVOIR, s * 2.4, v); poser({ x, z, r: 0.2, t: 'mur' }); } for (const u of [-1.3, 0, 1.3]) { const [x, z] = loc(LAVOIR, u, 0); poser({ x, z, r: 0.85, t: 'mur' }); }
  for (const q of QUAI) tabliers.push({ t: 'quai', x: (q.a[0] + q.b[0]) / 2 - q.nx * LQ, z: (q.a[1] + q.b[1]) / 2 - q.nz * LQ, dx: q.nx, dz: q.nz, L: LQ, w: q.L + 0.5, y: u => NIV - 0.25 * (1 - smooth(0, 1, u / 0.45)) });
  for (const p of PONTONS) { tabliers.push(p); for (let u = 1.6; u < p.L; u += 1.3) R.ajouterBloc({ x: p.x, z: p.z + u, c: 1, s: 0, rx: 1, rz: 1.1, y: 0, h: 2.5 }); }
  for (const b of BARQUES) for (const u of [-1.1, 0, 1.1]) R.ajouterBloc({ x: b.x + Math.sin(b.a) * u, z: b.z + Math.cos(b.a) * u, c: Math.cos(b.a), s: -Math.sin(b.a), rx: 0.75, rz: 1.1, y: 0, h: 2.4 });
  for (const [x, z] of TILLEULS) { const q = { x, z, y: R.sol(x, z) - 0.05, s: 0.92, a: x, v: 7, r: 0.95, t: 'arbre' }; arbres.push(q); poser(q); }
  // haies, arbustes et petits vergers entre les maisons ; aucun ne gêne un passage
  for (const [x, z, s, v] of VERDURE) M.buissons.push({ x, z, y: R.sol(x, z), s, a: x * 3 % 6.28, v }); for (const [x, z, s, v] of VERGER) { const q = { x, z, y: R.sol(x, z), s, a: z % 6.28, v, r: 0.3, t: 'arbre' }; arbres.push(q); poser(q); }
  const rond = (x, z, r) => poser({ x, z, r, t: 'mur' }); rond(FONTAINE.x, FONTAINE.z, 1.95); for (const e of ETALS) for (const u of [-0.8, 0, 0.8]) rond(...loc(e, u, 0), 0.6); for (const p of [...TERRASSE, ...TABLES_HOTEL]) rond(...p, 0.5); for (const p of LAMPES) rond(...p, 0.12); for (const [x, z] of BANCS) rond(x, z, 0.5); for (const p of POTAGERS) for (const u of [-1.6, 0, 1.6]) rond(...loc(p, u, 0), 1.5);
  for (const L of LISIERE_MUR) for (let i = 0; i < L.length - 1; i++) { const [a, b] = [L[i], L[i + 1]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.4); for (let k = 0; k <= n; k++) rond(lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n), 0.2); }
  // sol tassé : sous les pavés, devant les portes et le long du quai (l'herbe n'y pousse pas)
  R.tasser(PLACE.x, PLACE.z, PLACE.rx + 0.5, PLACE.rz + 0.5); R.tasser(BASE.x, BASE.z, 6.4, 5.4); R.tasser(LAVOIR.x, LAVOIR.z, 3.8, 2.6); for (const q of maisons) { const p = loc(q, 0, q.D / 2 + 0.2), d = loc(q, 0, q.D / 2 + 3); if (!['hotel', 'cafe', 'port', 'rose'].includes(q.id)) R.sentierPieton([p, d, loc(q, 0, q.D / 2 + 5)], 0.7); } R.sentierPieton(RUE, 1.9); R.sentierPieton([[519.8, 968.4], [528.4, 968.4]], 1.8); R.sentierPieton([[503.4, 1006.4], [503.8, 1012.4]], 0.8); R.sentierPieton([[525.4, 1005], [525.2, 1010.4]], 0.8); for (const d of [1.2, 2.6]) R.sentierPieton(BORD.map(([x, z]) => [x, z - LQ + d - 0.6]), 1.1); R.sentierPieton([[533.5, 994.5], [530.6, 999], [530.4, 1009.6]], 0.8);
  R.eclairer([...LAMPES.map(([x, z]) => [x, z, 10]), ...maisons.map(q => [...loc(q, 0, q.D / 2 + 2), 8]), [EGLISE.x + 8, EGLISE.z, 9]]);
}
