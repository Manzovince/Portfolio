// Les routes goudronnées : la montée du Grand Adret, les lacets du Vallon, le tour du lac. Tracé, profil, terrain, ponts, glissières. Sans dépendance graphique (modèles : chaussee.js)
// Posées après tout le reste : la forêt, les cachettes et les sentiers ne bougent pas. Un sentier traverse la route de plain-pied.
import { lerp, clamp, smooth, noise } from './util.js?v=23';
import * as R from './relief.js?v=23';
const A = { c: 'route', g: 'route', l: 5.8, b: 0.3 };
export const ROUTES = [
  { ...A, id: 'grandadret', nom: 'Route du Grand Adret', tunnel: 'Tunnel de l’Adret', max: 0.1, pts: [[506, 295], [490, 302], [473, 311], [456, 320], [442, 327], [428, 335], [417, 346], [409, 359], [400, 372], [388, 381], [373, 385], [359, 389], [346, 398], [335, 410], [326, 422], [324, 436], [329, 450], [334, 465], [334, 480], [328, 494], [318, 506], [307, 517], [295, 529], [286, 541], [277, 554], [264, 563], [251, 571], [236, 576], [220, 580], [204, 582], [188, 581], [173, 576], [161, 568], [151, 558], [143, 549], [134, 537], [123, 532], [111, 538], [101, 550], [92, 563], [80, 572], [70, 583], [65, 598], [64, 613], [65, 629], [70, 642], [82, 647], [97, 649], [112, 653], [127, 659], [141, 667], [154, 676], [163, 688], [170, 702], [173, 716], [166, 725], [152, 726], [137, 721], [123, 715], [111, 718], [106, 729], [109, 744], [114, 758], [116, 772], [116, 786], [120, 801], [127, 815], [135, 829], [145, 841], [158, 850], [172, 855], [188, 856], [204, 856], [220, 856], [235, 853], [250, 849], [266, 848], [281, 846], [296, 840], [310, 834], [326, 833], [341, 836], [353, 844], [361, 858], [368, 872], [376, 885], [389, 893], [404, 896], [420, 896], [435, 899], [449, 905], [462, 913], [469, 925], [467, 939], [464, 954], [462, 969], [459, 984], [461, 998], [461, 1013], [457, 1028], [451, 1044], [447, 1060], [446, 1076], [446, 1092]] },
  { ...A, id: 'lacets', nom: 'Les Lacets du Vallon', tunnel: 'Tunnel du Vallon', max: 0.1, pts: [[1107, 545], [1098, 551], [1086, 560], [1072, 566], [1058, 571], [1047, 581], [1041, 596], [1038, 612], [1034, 627], [1025, 638], [1012, 646], [997, 653], [983, 661], [970, 670], [959, 681], [948, 692], [936, 703], [922, 710], [908, 714], [899, 723], [901, 736], [911, 746], [925, 748], [939, 743], [953, 739], [963, 744], [962, 755], [953, 767], [942, 778], [930, 789], [917, 797], [904, 804], [900, 814], [908, 824], [921, 830], [936, 827], [950, 821], [965, 814], [979, 810], [995, 811], [1009, 816], [1019, 824], [1018, 834], [1006, 840], [992, 845], [979, 854], [967, 864], [955, 874], [942, 883], [930, 894], [919, 905], [908, 917], [900, 930], [901, 944], [909, 956], [921, 967], [934, 976], [944, 987], [952, 1001], [956, 1015], [957, 1030], [956, 1045], [955, 1060], [955, 1075], [955, 1089]] },
  { ...A, id: 'tourlac', nom: 'Tour du lac des Aulnes', parking: { bout: 0, cote: -1, pris: [[0, 1, 0], [1, 0, 3], [3, 0, 1], [4, 2, 2], [6, 0, 4]] }, max: 0.07, pts: [[396, 1089], [410, 1090], [424, 1091], [446, 1092], [480, 1096], [520, 1100], [600, 1102], [680, 1097], [760, 1092], [830, 1087], [868, 1083], [892, 1070], [905, 1048], [908, 1022], [903, 994], [890, 966], [868, 946], [838, 935], [800, 932], [762, 935], [728, 945], [703, 963], [689, 988], [683, 1016], [682, 1044], [677, 1070], [662, 1089], [640, 1099.5]] },
  { ...A, id: 'gare', nom: 'Route de la gare', court: true, parking: { bout: 1, cote: 1, pris: [[1, 0, 2], [2, 1, 1], [5, 0, 0], [6, 0, 5]] }, max: 0.07, pts: [[872, 1082], [892, 1087], [920, 1089], [955, 1089], [990, 1087], [1022, 1080], [1048, 1068], [1070, 1052]] },
];
// les bouts de route : tunnels { r, nom, x, z, y, dx, dz (vers la route) }, voitures garées { x, z, y, a, t (modèle), c (couleur) }
export const tunnels = [], garees = [], BAIE = 2.75, PROF = 5.4, LONG = 23;
export const croisements = [], ponceaux = [], glissieres = [], lacets = [];   // sentiers traversés, torrents franchis, bords à protéger, virages en épingle
const dR = new Float32Array(R.NN).fill(99);   // distance à l'axe de la route la plus proche
export const loin = (x, z) => R.bil(dR, x, z);
// profil en long : suit le terrain, pente limitée, passe à la hauteur des sentiers traversés et au-dessus des torrents
function profil(p) {
  return pts => {
    const n = pts.length, g = p.max * R.PP, fixe = new Map(), sol = pts.map(q => { let s = 0; for (let k = -4; k <= 4; k += 2) s += R.hauteurBrute(q.x - q.dz * k, q.z + q.dx * k); return s / 5; });
    pts.forEach((q, i) => { let m = 6, o = null; for (const s of R.pistes) for (const a of s.pts) { const ex = a.x - q.x, ez = a.z - q.z; if (ex > 6 || ex < -6 || ez > 6 || ez < -6) continue; const d = Math.hypot(ex, ez); if (d < m) { m = d; o = { s, a }; } } q.pres = m; q.o = o; });
    for (let i = 0; i < n; i++) { const q = pts[i]; if (q.pres < 1.45 && (i === 0 || q.pres <= pts[i - 1].pres) && (i === n - 1 || q.pres < pts[i + 1].pres)) { const h = R.hauteurBrute(q.o.a.x, q.o.a.z); fixe.set(i, h); if (q.o.s.g !== 'route') croisements.push({ r: p.id, s: i * R.PP, p: q.o.s, sp: q.o.a.s, x: q.x, z: q.z, dx: q.dx, dz: q.dz, ax: q.o.a.dx, az: q.o.a.dz }); } }
    for (const t of R.torrents) { const D = pts.map(q => { let m = 1e9, e = null; for (const o of t.pts) { const d = Math.hypot(q.x - o.x, q.z - o.z); if (d < m) { m = d; e = o; } } return [m, e]; }); for (let b = 0; b < n; b++) { const [m, e] = D[b]; if (m > 2.2 || D[b - 1]?.[0] < m || D[b + 1]?.[0] <= m || ponceaux.some(c => c.r === p.id && Math.abs(c.s - b * R.PP) < 24)) continue; fixe.set(b, Math.max(sol[Math.max(0, b - 4)], sol[Math.min(n - 1, b + 4)], e.y + 1.5)); ponceaux.push({ r: p.id, s: b * R.PP, t, o: e, x: pts[b].x, z: pts[b].z, dx: pts[b].dx, dz: pts[b].dz }); } }
    let y = sol.slice(); const lisse = r => { const a = y.slice(); for (let i = 0; i < n; i++) { let s = 0, w = 0; for (let k = -r; k <= r; k++) { const c = 1 - Math.abs(k) / (r + 1); s += a[clamp(i + k, 0, n - 1)] * c; w += c; } y[i] = s / w; } };
    lisse(10); const F = [...fixe], P = []; pts.forEach((q, i) => { let m = 7, b = -1; for (let j = 0; j < i - 40; j++) { const d = Math.hypot(pts[j].x - q.x, pts[j].z - q.z); if (d < m) { m = d; b = j; } } if (b >= 0) P.push([i, b, smooth(7, 5, m)]); });   // là où une route se rejoint elle-même, une seule hauteur
    for (let it = 0; it < 240; it++) {
      for (const [i, h] of F) { const e = h - y[i]; for (let k = -14; k <= 14; k++) if (y[i + k] !== undefined) y[i + k] += e * smooth(15, 0, Math.abs(k)); }
      for (let i = 1; i < n; i++) { const d = y[i] - y[i - 1], c = clamp(d, -g, g); if (c !== d) { const e = (d - c) / 2; y[i] -= e; y[i - 1] += e; } } for (let i = n - 1; i > 0; i--) { const d = y[i] - y[i - 1], c = clamp(d, -g, g); if (c !== d) { const e = (d - c) / 2; y[i] -= e; y[i - 1] += e; } }
      for (const [i, j, w] of P) { const e = (y[j] - y[i]) * w; y[i] += e * 0.9; y[j] -= e * 0.1; }
      if (it % 6 === 0 && it < 220) { for (let i = 0; i < n; i++) y[i] += (sol[i] - y[i]) * 0.02; lisse(3); }
    } lisse(2); for (const [i, j, w] of P) y[i] = lerp(y[i], y[j], w); return y;
  };
}
export function tracerRoutes({ arbres, buissons, rochers, cailloux, racines, clarines, remontees, chalets, sauts, retirer, poser, surPiste, quadriller }) {
  const { H, SENT, LAT, EAU, ROUTE, BOIS, N } = R, H0 = H.slice(), S0 = SENT.slice(), anciens = R.pistes.length, dL = new Float32Array(R.NN).fill(99);
  for (const r of ROUTES) {
    const avant = SENT.slice(); R.tailler({ ...r, profil: profil(r) }, 0); const p = R.pistes[R.pistes.length - 1], W = r.l / 2; SENT.set(avant);
    p.pts.forEach((q, i) => { const b = p.pts[Math.min(i + 1, p.pts.length - 1)]; if (b === q) return; for (let j = Math.max(0, q.z - 33 | 0); j <= Math.min(N - 1, q.z + 33); j++) for (let a = Math.max(0, q.x - 33 | 0); a <= Math.min(N - 1, q.x + 33); a++) {
      const ux = b.x - q.x, uz = b.z - q.z, u = clamp(((a - q.x) * ux + (j - q.z) * uz) / (ux * ux + uz * uz)), ex = a - q.x - ux * u, ez = j - q.z - uz * u, d = Math.hypot(ex, ez), k = j * N + a; if (d < dL[k]) dL[k] = d; } });
    for (let k = 0; k < N * N; k++) { const d = dL[k]; if (d < 90) { if (d < dR[k]) dR[k] = d; dL[k] = 99; } }
  }
  const W = A.l / 2;
  // marquage : écart à l'axe et tirets, la route prioritaire d'abord, pour que ses lignes ne soient pas coupées aux embranchements
  const pris = new Uint8Array(R.NN); for (const [id, i0, i1] of [['tourlac', 0, 476], ['tourlac', 476, 9999], ['gare', 0, 9999], ['lacets', 0, 9999], ['grandadret', 0, 9999]]) {
    const pts = R.pistes.find(p => p.id === id).pts, m = new Map(), e = Math.min(i1, pts.length - 1); for (let i = i0; i < e; i++) { const q = pts[i], b = pts[i + 1]; for (let j = q.z - 7 | 0; j <= q.z + 8; j++) for (let a = q.x - 7 | 0; a <= q.x + 8; a++) { const ux = b.x - q.x, uz = b.z - q.z, u = clamp(((a - q.x) * ux + (j - q.z) * uz) / (ux * ux + uz * uz)), ex = a - q.x - ux * u, ez = j - q.z - uz * u, d = Math.hypot(ex, ez), k = j * N + a; if (d > W + 2.5 || pris[k] || d >= (m.get(k)?.[0] ?? 9)) continue; const bout = i === i0 && u === 0 || i === e - 1 && u === 1; m.set(k, [d, bout && d > 0.7 ? 1 : ex * -q.dz + ez * q.dx > 0 ? d : -d, bout ? 0 : 0.5 + 0.5 * Math.cos((i + u) * R.PP / 7 * 6.2832)]); } }
    // contre une route déjà marquée, la peinture s'arrête net
    const bord = k => pris[k - 1] || pris[k + 1] || pris[k - N] || pris[k + N]; for (const [k, v] of m) if (bord(k)) { v[1] = Math.sign(v[1]) || 1; v[2] = 0; }
    for (const [k, [d, l, t]] of m) { LAT[k] = l; R.TIRET[k] = d < 1.3 ? t : 0; if (d < W + 0.3) pris[k] = 1; }
  }
  // le lit des torrents et les sentiers reprennent leur forme dès qu'on s'éloigne de la chaussée
  for (const c of ponceaux) for (let j = c.z - 34 | 0; j < c.z + 34; j++) for (let i = c.x - 34 | 0; i < c.x + 34; i++) { let m = 1e9; for (const q of c.t.pts) if (Math.abs(q.x - i) < 16) m = Math.min(m, Math.hypot(q.x - i, q.z - j) - q.w); const k = j * N + i; if (m < 7) H[k] = lerp(H[k], H0[k], smooth(7, 3, m) * smooth(W + 1.2, W + 3.2, dR[k])); }
  for (const p of R.pistes.slice(anciens)) {
    const q0 = p.pts[0], zone = (q, r, f) => { for (let j = Math.max(0, q.z - r | 0); j <= Math.min(N - 1, q.z + r); j++) for (let i = Math.max(0, q.x - r | 0); i <= Math.min(N - 1, q.x + r); i++) f(i, j, j * N + i); };
    if (p.tunnel) { const y = H[Math.round(q0.z) * N + Math.round(q0.x)], T = { r: p.id, nom: p.tunnel, x: q0.x, z: q0.z, y, dx: q0.dx, dz: q0.dz }; tunnels.push(T);   // la montagne reprend juste derrière le portail
      zone(q0, 22, (i, j, k) => { const a = -(i - q0.x) * q0.dx - (j - q0.z) * q0.dz, l = Math.abs(-(i - q0.x) * q0.dz + (j - q0.z) * q0.dx); if (a < 0.3) return; H[k] = Math.max(H[k], y + 6.5 * smooth(9.5, 4.2, l) * smooth(20, 11, a)); if (dR[k] < W + 5 && a > 0.6) dR[k] = W + 3 + a * 0.3; });
      for (const c of [-1, 1]) for (let l = 3.7; l < 7; l += 0.9) poser({ x: q0.x + q0.dx * 2 - q0.dz * l * c, z: q0.z + q0.dz * 2 + q0.dx * l * c, r: 0.6, t: 'mur' }); }
    if (p.parking) { const { bout, cote, pris } = p.parking, e = bout ? p.pts[p.pts.length - 1] : q0, s = bout ? -1 : 1, ici = (a, l) => surPiste(p, bout ? p.len - a : a, l * cote), Y = []; for (let a = 0; a <= LONG + 10; a++) { const q = ici(a, 0); Y.push(R.bil(H, q.x, q.z)); }
      zone(e, 40, (i, j, k) => { const a = ((i - e.x) * e.dx + (j - e.z) * e.dz) * s, l = (-(i - e.x) * e.dz + (j - e.z) * e.dx) * cote, d = Math.max(-1 - a, a - LONG, l - W - PROF, -W - l), y = Y[clamp(Math.round(a), 0, LONG + 9)]; if (d > 9 || l < -W && a > 0) return; H[k] = lerp(H[k], y, smooth(9, 0.6, d)); if (W + d < dR[k]) dR[k] = Math.max(0, W + d); if (d < 1 && l > 1.7 || a < 0.5 && d < 2) { LAT[k] = 1; R.TIRET[k] = 0; } });
      for (const [i, t, c] of pris) { const q = ici(2.2 + i * BAIE, W + 2.75), v = { x: q.x, z: q.z, y: 0, a: Math.atan2(-q.dz * cote, q.dx * cote) + (i % 3 ? Math.PI : 0), t, c }; garees.push(v); for (const u of [-1.1, 0, 1.1]) poser({ x: q.x + Math.sin(v.a) * u, z: q.z + Math.cos(v.a) * u, r: 0.95, t: 'mur' }); } }
  }
  for (let k = 0; k < N * N; k++) { const d = dR[k]; if (S0[k] > 0 && d > W) H[k] = lerp(H[k], H0[k], S0[k] * smooth(W + 0.4, W + 5, d)); if (d > W + 3) continue; ROUTE[k] = clamp(W - d + 0.5); if (d < W + 1.3 && EAU[k] > -3) EAU[k] = -9; const v = smooth(W + 1.05, W + 0.25, d + noise((k % N) * 0.5, (k / N | 0) * 0.5) * 0.5); if (v > SENT[k]) SENT[k] = v; BOIS[k] *= smooth(W, W + 5, d) * 0.6 + 0.4; }
  for (const p of R.pistes) for (const q of p.pts) if (R.pistes.indexOf(p) >= anciens || loin(q.x, q.z) < W + 10) q.y = R.hauteurBrute(q.x, q.z);
  R.normales(); for (const p of R.pistes.slice(anciens)) quadriller(p);
  // ce qui pousse sur le passage
  for (const L of [arbres, buissons, rochers]) { let n = 0; for (const o of L) { const d = loin(o.x, o.z); if (d < W + (L === rochers ? o.r + 1.1 : L === arbres ? 2.6 : 1.7)) { if (L !== buissons) retirer(o); continue; } if (d < 32) o.y = R.sol(o.x, o.z); L[n++] = o; } L.length = n; }
  for (const L of [cailloux, racines]) { let n = 0; for (const o of L) if (loin(o.x, o.z) > W + 0.7) L[n++] = o; L.length = n; }
  for (const c of clarines) if (loin(c.x, c.z) < 32) c.y = R.sol(c.x, c.z); for (const L of remontees) for (const q of L.pyl) if (loin(q.x, q.z) < 32) q.y0 = R.sol(q.x, q.z); for (const c of chalets) if (loin(c.x, c.z) < 32) c.y = R.sol(c.x, c.z);
  // parapets des ponts ; glissières là où le bas-côté plonge ; épingles
  for (const c of ponceaux) for (const k of [-1, 1]) for (let u = -6; u <= 6; u += 1.2) { const p = R.pistes.find(p => p.id === c.r), q = surPiste(p, c.s + u, k * (W + 0.55)); poser({ x: q.x, z: q.z, r: 0.35, t: 'glissiere', nx: k * q.dz, nz: -k * q.dx }); }
  for (const p of R.pistes.slice(anciens)) {
    const D = p.pts.map(q => q.k), libre = (q, s) => !croisements.some(c => Math.hypot(c.x - q.x, c.z - q.z) < 9) && !ponceaux.some(c => Math.hypot(c.x - q.x, c.z - q.z) < 8.5) && !R.pistes.slice(anciens).some(o => o !== p && o.pts.some(a => Math.hypot(a.x - q.x, a.z - q.z) < 9)) && !p.pts.some(a => Math.abs(a.s - s) > 26 && Math.hypot(a.x - q.x, a.z - q.z) < 7.5) && s > 6 && s < p.len - 6;
    for (const k of [-1, 1]) { let L = null; const fin = () => { if (L && L.length > 5) { glissieres.push({ r: p.id, k, pts: L }); for (const q of L) poser({ x: q.x, z: q.z, r: 0.3, t: 'glissiere', nx: q.nx, nz: q.nz }); } L = null; };
      for (let s = 0; s < p.len; s += 2) { const q = surPiste(p, s, k * (W + 0.75)), y = R.sol(q.x, q.z), b = surPiste(p, s, k * (W + 6)), ch = y - R.sol(b.x, b.z); if (ch > 1.75 && libre(q, s)) (L ||= []).push({ x: q.x, z: q.z, y, s, nx: k * q.dz, nz: -k * q.dx }); else fin(); } fin(); }
    for (let i = 0, a = 0; i < D.length; i++) { if (Math.abs(D[i]) > 0.035) { a += D[i] * R.PP; } else { if (Math.abs(a) > 1.55) lacets.push({ r: p.id, s: (i - Math.abs(a) / 0.13) * R.PP, c: Math.sign(a), a }); a = 0; } }
  }
}
