// Formes des dés. Chaque dé est une intersection de demi-espaces { n, d } ; la même description sert
// au maillage arrondi, au collisionneur et à la lecture du résultat.
const V = {
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  add: (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]),
  norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
};
export { V };
const slerp = (a, b, t) => {
  const c = Math.min(1, Math.max(-1, V.dot(a, b))), w = Math.acos(c);
  if (w < 1e-4) return a.slice();
  const s = Math.sin(w), ka = Math.sin((1 - t) * w) / s, kb = Math.sin(t * w) / s;
  return [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb];
};

const PHI = (1 + Math.sqrt(5)) / 2;
const signs = (v) => {
  const out = [];
  for (let m = 0; m < 8; m++) {
    const w = v.map((x, i) => (m >> i & 1) ? -x : x);
    if (v.some((x, i) => x === 0 && (m >> i & 1))) continue;
    out.push(V.norm(w));
  }
  return out;
};
const cyc = v => [v, [v[2], v[0], v[1]], [v[1], v[2], v[0]]];
const cycS = v => cyc(v).flatMap(signs);

// Double pyramide (k pair) ou trapézoèdre (k impair) : chaque face a son opposée exacte, donc une face est toujours dessus.
const fuseau = (k, el) => {
  const top = [];
  for (let i = 0; i < k; i++) { const a = 2 * Math.PI * i / k; top.push([Math.cos(el) * Math.cos(a), Math.cos(el) * Math.sin(a), Math.sin(el)]); }
  return [...top, ...top.map(n => V.mul(n, -1))];
};

const RAYON = { 4: .5, 6: .8, 8: .74, 10: .78, 12: .92, 14: .88, 16: .92, 18: .98, 20: 1.0, 22: 1.08, 24: 1.1, 26: 1.18, 28: 1.22, 30: 1.16 };

// Renvoie { planes:[{n,d}], slots:[{dir, value}], labels(face)->[...], long }
function forme(n) {
  const P = (ns, d) => ns.map(m => ({ n: m, d }));
  if (n === 2) {
    const R = 1.15, h = .13, k = 40, planes = [{ n: [0, 0, 1], d: h }, { n: [0, 0, -1], d: h }];
    for (let i = 0; i < k; i++) { const a = 2 * Math.PI * i / k; planes.push({ n: [Math.cos(a), Math.sin(a), 0], d: R }); }
    return { planes, marked: 2, slots: [0, 1].map(i => ({ dir: planes[i].n, value: i })), rmax: .05 };
  }
  if (n === 4) {
    const ns = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map(V.norm);
    return { planes: P(ns, RAYON[4]), marked: 4, slots: ns.map((m, i) => ({ dir: V.mul(m, -1), value: i })), sommet: true };
  }
  if (n === 3 || (n >= 17 && n % 2)) return barillet(n);
  const doublon = n % 2 === 1, N = doublon ? 2 * n : n;
  let ns;
  if (N === 6) ns = [[0, 0, 1], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, -1]];
  else if (N === 12) ns = cycS([0, 1, PHI]);
  else if (N === 20) ns = [...signs([1, 1, 1]), ...cycS([0, 1 / PHI, PHI])];
  else if (N === 24) ns = cycS([1, 1, 1 + Math.SQRT2]);
  else if (N === 30) ns = [...cycS([0, 0, 1]), ...cycS([.5, PHI / 2, PHI * PHI / 2])];
  else ns = fuseau(N / 2, N === 8 ? Math.asin(1 / Math.sqrt(3)) : .74);
  // range les faces par paires opposées : la somme de deux faces opposées reste constante, comme sur un vrai dé
  const order = [], used = new Set();
  const opp = i => ns.findIndex(m => V.dot(m, ns[i]) < -.9999);
  const lo = [];
  for (let i = 0; i < N; i++) if (!used.has(i)) { const j = opp(i); used.add(i); used.add(j); lo.push([i, j]); }
  // alterne haut et bas pour bien répartir les petites et les grandes valeurs
  const val = new Array(N), M = lo.length;
  lo.forEach(([a, b], q) => {
    if (doublon) { val[a] = val[b] = q; return; }
    const v = (q * coprime(M)) % M, up = v % 2 === 0;
    val[up ? a : b] = v; val[up ? b : a] = N - 1 - v;
  });
  return { planes: P(ns, RAYON[N]), marked: N, slots: ns.map((m, i) => ({ dir: m, value: val[i] })) };
}
const pgcd = (a, b) => b ? pgcd(b, a % b) : a;
const coprime = M => { for (let k = Math.max(1, Math.round(M * .38)); k < M; k++) if (pgcd(k, M) === 1) return k; return 1; };

// Dé long qui roule sur ses côtés. À 3 : six pans, chaque valeur sur deux pans opposés. Impair à partir de 17 :
// le dessus est une arête, donc la valeur est écrite à cheval sur l'arête.
function barillet(n) {
  const hexa = n === 3, k = hexa ? 6 : n, R = hexa ? .72 : .98 + n * .017, h = R * (hexa ? .85 : .72), planes = [];
  for (let i = 0; i < k; i++) { const a = 2 * Math.PI * i / k; planes.push({ n: [Math.cos(a), Math.sin(a), 0], d: R }); }
  const cap = (el, d) => { for (const s of [1, -1]) for (let i = 0; i < k; i++) { const a = 2 * Math.PI * i / k; planes.push({ n: [Math.cos(el) * Math.cos(a), Math.cos(el) * Math.sin(a), s * Math.sin(el)], d }); } };
  if (hexa) cap(.6, R * Math.cos(.6) + h * Math.sin(.6));
  else { const c = .2 * R, rho = Math.hypot(R, h - c); for (const el of [.68, 1.2]) cap(el, rho * .985 + c * Math.sin(el)); }
  const slots = [];
  for (let i = 0; i < k; i++) {
    const a = 2 * Math.PI * (hexa ? i : i + .5) / k;
    slots.push({ dir: [Math.cos(a), Math.sin(a), 0], value: hexa ? i % 3 : (i * coprime(n)) % n });
  }
  return { planes, marked: k, slots, arete: !hexa, long: true, hexa, rmax: hexa ? .1 : .03 };
}

const base = n => {
  const a = Math.abs(n[2]) > .9 ? [0, 1, 0] : [0, 0, 1];
  const v = V.norm(V.add(a, n, -V.dot(a, n))), u = V.cross(v, n);
  return { u, v };
};
function polygone(planes, i, dec) {
  const { n } = planes[i], d = planes[i].d - dec, { u, v } = base(n), o = V.mul(n, d);
  let pts = [[-9, -9], [9, -9], [9, 9], [-9, 9]];
  for (let j = 0; j < planes.length && pts.length; j++) {
    if (j === i) continue;
    const m = planes[j].n, a = V.dot(m, u), b = V.dot(m, v), c = planes[j].d - dec - V.dot(m, o);
    if (Math.hypot(a, b) < 1e-9) continue;
    const out = [];
    for (let k = 0; k < pts.length; k++) {
      const p = pts[k], q = pts[(k + 1) % pts.length], sp = a * p[0] + b * p[1] - c, sq = a * q[0] + b * q[1] - c;
      if (sp <= 1e-9) out.push(p);
      if ((sp < -1e-9 && sq > 1e-9) || (sp > 1e-9 && sq < -1e-9)) { const t = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    }
    pts = out;
  }
  const f = [];
  for (const p of pts) if (!f.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-5)) f.push(p);
  return { pts: f, u, v, o, n };
}
const inscrit = pts => { // centre du plus grand cercle inscrit, par descente simple
  const dist = c => { let m = 1e9; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); m = Math.min(m, ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / l); } return m; };
  let c = [0, 0]; for (const p of pts) { c[0] += p[0] / pts.length; c[1] += p[1] / pts.length; }
  let r = dist(c), st = Math.max(r, .01);
  while (st > 1e-5) { let ok = false; for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8, q = [c[0] + Math.cos(a) * st, c[1] + Math.sin(a) * st], d = dist(q); if (d > r + 1e-9) { c = q; r = d; ok = true; break; } } if (!ok) st /= 2; }
  return { c, r, dist };
};

const cache = new Map();
/** Géométrie complète d'un dé à n faces. `arrondi` : 0 (arêtes vives) à 1 (galet). */
export function geometrie(n, arrondi = .4) {
  const key = n + '|' + arrondi;
  if (cache.has(key)) return cache.get(key);
  const F = forme(n), planes = F.planes, dmin = Math.min(...planes.map(p => p.d));
  const plein = planes.map((_, i) => polygone(planes, i, 0));
  const infos = plein.map(f => f.pts.length > 2 ? inscrit(f.pts) : null);
  const rin = Math.min(...infos.slice(0, F.marked).map(x => x.r));
  const r = Math.max(.012, Math.min(F.rmax ?? 1, arrondi * .55 * Math.min(dmin, rin)));
  const dedans = planes.map((_, i) => polygone(planes, i, r));

  // sommets communs
  const verts = [], vid = p => { for (let i = 0; i < verts.length; i++) if (Math.hypot(verts[i].p[0] - p[0], verts[i].p[1] - p[1], verts[i].p[2] - p[2]) < 2e-4) return i; verts.push({ p, f: [] }); return verts.length - 1; };
  const loops = dedans.map((f, i) => f.pts.length < 3 ? [] : f.pts.map(p => { const id = vid(V.add(V.add(f.o, f.u, p[0]), f.v, p[1])); if (!verts[id].f.includes(i)) verts[id].f.push(i); return id; }));

  // orientation des marques
  const faces = plein.map((f, i) => {
    if (!infos[i]) return null;
    const { c, r: rho } = infos[i];
    let haut = [0, 1];
    if (i < F.marked && !F.long && n !== 2 && planes.length !== 6) { // vers un sommet (le plus lointain)
      let b = -1; for (const p of f.pts) { const d = Math.hypot(p[0] - c[0], p[1] - c[1]); if (d > b + 1e-4) { b = d; haut = [(p[0] - c[0]) / d, (p[1] - c[1]) / d]; } }
    }
    if (F.long) haut = [1, 0];
    return { c, rho, haut, circ: Math.max(...f.pts.map(p => Math.hypot(p[0] - c[0], p[1] - c[1]))), pts: f.pts, u: f.u, v: f.v, o: f.o, n: f.n };
  });
  const labels = []; // par face : [{ value, x, y, a (angle du haut), r, l (largeur dispo) }]
  for (let i = 0; i < F.marked; i++) {
    const f = faces[i], a = Math.atan2(f.haut[1], f.haut[0]) - Math.PI / 2;
    if (F.sommet) {
      labels.push(f.pts.map(p => {
        const d = Math.hypot(p[0] - f.c[0], p[1] - f.c[1]), e = [(p[0] - f.c[0]) / d, (p[1] - f.c[1]) / d];
        const w = V.norm(V.add(V.add(f.o, f.u, p[0]), f.v, p[1]));
        let s = 0; F.slots.forEach((q, k) => { if (V.dot(q.dir, w) > V.dot(F.slots[s].dir, w)) s = k; });
        return { value: F.slots[s].value, x: f.c[0] + e[0] * f.rho * .86, y: f.c[1] + e[1] * f.rho * .86, a: Math.atan2(e[1], e[0]) - Math.PI / 2, r: f.rho * .5 };
      }));
    } else if (F.arete) {
      const w = f.rho; // demi-largeur du pan
      const k = F.marked, g = F.slots[(i + k - 1) % k].value, d = F.slots[i].value;
      // u = v × n : pour un pan latéral v est l'axe, u pointe vers l'arête suivante ou précédente
      const suiv = V.dot(f.u, F.slots[i].dir) > 0 ? 1 : -1;
      // trois rangées le long du dé : deux voisins ne se touchent jamais, donc on peut écrire plus gros
      const L = 2 * Math.max(...f.pts.map(p => Math.abs(p[1]))) / 3, rg = j => (j === k - 1 && k % 3 === 1 ? 1 : j % 3) - 1;
      const m = (value, x, j) => ({ value, x, y: rg(j) * L, a: -Math.PI / 2, r: w * 1.7, l: L * .92 });
      labels.push([m(d, suiv * w, i), m(g, -suiv * w, (i + k - 1) % k)]);
    } else labels.push([{ value: F.slots[i].value, x: f.c[0], y: f.c[1], a, r: f.rho, l: F.hexa ? f.circ * 1.4 : 0 }]);
  }

  // grille d'atlas : une case par face marquée + une case vide
  const circ = Math.max(...faces.slice(0, F.marked).map(f => f.circ)) * 1.04, cols = Math.ceil(Math.sqrt(F.marked + 1)), rows = Math.ceil((F.marked + 1) / cols);
  const uvOf = (f, x, y) => {
    if (f >= F.marked) { const q = F.marked; return [(q % cols + .5) / cols, 1 - (Math.floor(q / cols) + .5) / rows]; }
    const cx = (f % cols + .5), cy = (Math.floor(f / cols) + .5), c = faces[f].c;
    return [(cx + (x - c[0]) / circ / 2) / cols, 1 - (cy - (y - c[1]) / circ / 2) / rows];
  };

  const pos = [], nor = [], uv = [], ed = [], fa = [];
  const tri = (pts, own) => { // pts : [[p, n] x3]
    const [a, b, c] = pts.map(q => q[0]), g = V.cross(V.add(b, a, -1), V.add(c, a, -1));
    if (V.len(g) < 1e-9) return;
    if (V.dot(g, V.add(V.add(pts[0][1], pts[1][1]), pts[2][1])) < 0) pts = [pts[0], pts[2], pts[1]];
    if (own === undefined) {
      const m = V.norm(V.add(V.add(pts[0][1], pts[1][1]), pts[2][1])), cen = V.mul(V.add(V.add(a, b), c), 1 / 3); let best = -9;
      planes.forEach((p, i) => { if (!faces[i]) return; const s = V.dot(p.n, m) - (V.dot(p.n, cen) < p.d - 2 * r ? 1 : 0); if (s > best + 1e-6) { best = s; own = i; } });
    }
    const f = faces[own];
    for (const [p, nn] of pts) {
      const w = V.add(p, f.o, -1), x = V.dot(w, f.u), y = V.dot(w, f.v);
      pos.push(...p); nor.push(...nn); uv.push(...uvOf(own, x, y)); ed.push(Math.max(0, infos[own].dist([x, y]))); fa.push(own);
    }
  };
  const E = planes.length > 40 ? 2 : 4;
  loops.forEach((lp, i) => {
    if (lp.length < 3) return;
    const n0 = planes[i].n, f = faces[i], cen = V.add(V.add(V.add(f.o, f.u, f.c[0]), f.v, f.c[1]), n0, 0), at = id => V.add(verts[id].p, n0, r);
    for (let k = 0; k < lp.length; k++) {
      const a = lp[k], b = lp[(k + 1) % lp.length];
      tri([[cen, n0], [at(a), n0], [at(b), n0]], i);
      // arête partagée
      const j = verts[a].f.find(q => q > i && verts[b].f.includes(q) && voisin(loops[q], a, b));
      if (j === undefined) continue;
      const n1 = planes[j].n;
      for (let s = 0; s < E; s++) {
        const m0 = slerp(n0, n1, s / E), m1 = slerp(n0, n1, (s + 1) / E), A = verts[a].p, B = verts[b].p, own = s < E / 2 ? i : j;
        const q = [[V.add(A, m0, r), m0], [V.add(B, m0, r), m0], [V.add(B, m1, r), m1], [V.add(A, m1, r), m1]];
        tri([q[0], q[1], q[2]], own); tri([q[0], q[2], q[3]], own);
      }
    }
  });
  for (const v of verts) {
    if (v.f.length < 3) continue;
    const c = V.norm(v.f.reduce((s, f) => V.add(s, planes[f].n), [0, 0, 0])), b = base(c);
    const o = v.f.slice().sort((x, y) => Math.atan2(V.dot(planes[x].n, b.v), V.dot(planes[x].n, b.u)) - Math.atan2(V.dot(planes[y].n, b.v), V.dot(planes[y].n, b.u)));
    const bord = [];
    o.forEach((f, k) => { const g = o[(k + 1) % o.length]; for (let s = 0; s < E; s++) bord.push(slerp(planes[f].n, planes[g].n, s / E)); });
    const RG = E > 2 ? 2 : 1;
    for (let q = 0; q < bord.length; q++) for (let s = 0; s < RG; s++) {
      const b0 = bord[q], b1 = bord[(q + 1) % bord.length];
      const w = [slerp(c, b0, s / RG), slerp(c, b0, (s + 1) / RG), slerp(c, b1, (s + 1) / RG), slerp(c, b1, s / RG)].map(m => [V.add(v.p, m, r), m]);
      tri([w[0], w[1], w[2]]); if (s) tri([w[0], w[2], w[3]]);
    }
  }

  const hull = [];
  if (n === 2) { // pièce : 24 pans suffisent, avec un petit chanfrein
    const h = planes[0].d, R = planes[2].d; for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, x = Math.cos(a), y = Math.sin(a); for (const s of [1, -1]) { hull.push(x * (R - .06), y * (R - .06), s * h, x * R, y * R, s * h * .5); } }
  } else for (const v of verts) { // points posés exactement sur les faces, sinon le dé s'enfonce ou flotte
    const m = v.f.filter(f => f < F.marked); if (m.length) for (const f of m) hull.push(...V.add(v.p, planes[f].n, r)); else hull.push(...V.add(v.p, V.norm(v.p), r));
  }
  const rayon = Math.max(...verts.map(v => V.len(v.p) + r));
  const g = {
    n, position: new Float32Array(pos), normal: new Float32Array(nor), uv: new Float32Array(uv), edge: new Float32Array(ed), face: new Float32Array(fa),
    hull: new Float32Array(hull), slots: F.slots, labels, faces, marked: F.marked, cols, rows, circ, rayon, hauteur: n === 4 ? RAYON[4] : F.slots[0] && F.long ? planes[0].d : planes[0].d, rin,
  };
  cache.set(key, g);
  return g;
}
const voisin = (lp, a, b) => { const i = lp.indexOf(a), L = lp.length; return i >= 0 && (lp[(i + 1) % L] === b || lp[(i + L - 1) % L] === b); };

/** Fente du dessus pour une orientation donnée (quaternion {x,y,z,w}) : { slot, value, dot } */
export function lire(g, q) {
  // direction « haut » du monde ramenée dans le repère du dé
  const ux = 2 * (q.x * q.z - q.w * q.y), uy = 2 * (q.y * q.z + q.w * q.x), uz = 1 - 2 * (q.x * q.x + q.y * q.y);
  let s = 0, m = -9;
  g.slots.forEach((k, i) => { const d = k.dir[0] * ux + k.dir[1] * uy + k.dir[2] * uz; if (d > m) { m = d; s = i; } });
  return { slot: s, value: g.slots[s].value, dot: m };
}
