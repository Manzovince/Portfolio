// Premier plan fixe : un pin d'Alep et des rochers, dessinés une fois par format d'écran.
// Rend { sol, feu } : `sol` porte tout ce qui est rigide, `feu` les aiguilles (rouge/vert = avant : clarté et présence ; bleu/alpha = arrière), que le vent déplace à part.
// Rouge = clarté, vert = matière (0 aiguilles, ~128 écorce, 255 rocher), alpha = présence.
export default function premierPlan(W, H, photo, S) {
  let s = 41; const r = () => ((s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0) >>> 0) / 2 ** 32, e = (a, b) => a + (b - a) * r();
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.lineCap = g.lineJoin = 'round';
  const col = (l, m) => `rgb(${Math.max(0, Math.min(255, l)) | 0},${m},0)`;
  const X = (x, y) => photo(x, y), m = (q) => q * S; // m : longueur en largeurs de photo
  const ligne = (P, w, l, mat, w1 = w) => { for (let i = 1; i < P.length; i++) { g.strokeStyle = typeof l === 'function' ? l() : col(l, mat); g.lineWidth = Math.max(.8, w + (w1 - w) * i / P.length); g.beginPath(); g.moveTo(...P[i - 1]); g.lineTo(...P[i]); g.stroke(); } };
  const courbe = (P, n = 26, jeu = 0) => { const R_ = []; for (let i = 0; i < P.length - 1; i++) { const a = P[Math.max(0, i - 1)], b = P[i], c2 = P[i + 1], d = P[Math.min(P.length - 1, i + 2)], k = Math.ceil(n / (P.length - 1)); for (let j = 0; j < k; j++) { const t = j / k, f = (q) => .5 * (2 * b[q] + (c2[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c2[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c2[q] + d[q]) * t ** 3); R_.push(X(f(0) + e(-jeu, jeu), f(1) + e(-jeu, jeu))); } } R_.push(X(...P[P.length - 1])); return R_; };
  const effile = (C, w, l0, l1, bout = .15) => { const N = C.length - 1, ph = r() * 9, larg = (t) => w * (.35 + .65 * Math.min(1, t * 9)) * (1 - (1 - bout) * t) * (1 + .16 * Math.sin(t * 19 + ph) + .10 * Math.sin(t * 47 + ph));
    const bord = (i, q) => { const a = C[Math.max(0, i - 1)], b = C[Math.min(N, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, k = larg(i / N) * q; return [C[i][0] - (b[1] - a[1]) / l * k, C[i][1] + (b[0] - a[0]) / l * k]; };
    const sens = C[N][0] > C[0][0] ? 1 : -1, forme = (q0, q1, c) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i <= N; i++) g.lineTo(...bord(i, q0 * sens)); for (let i = N; i >= 0; i--) g.lineTo(...bord(i, q1 * sens)); g.fill(); };
    g.save(); g.translate(0, w * .28); forme(-.5, .62, terre(20, .55)); g.restore();
    forme(-.5, .5, col(l0, 128)); forme(-.5, .12, col(l0 + (l1 - l0) * .45, 128)); forme(-.47, -.12, col(l0 + (l1 - l0) * .8, 128));
    for (let k = 0; k < 26; k++) { const q = e(-.45, .42), i0 = r() * N * .85 | 0, n = 3 + r() * N * .3 | 0; g.strokeStyle = col(q < 0 ? e(l0, l1 * 1.15) : e(l0 * .4, l0 * 1.3), 128); g.lineWidth = Math.max(.5, w * e(.03, .09)); g.beginPath(); for (let i = i0; i <= Math.min(N, i0 + n); i++) g.lineTo(...bord(i, q * sens)); g.stroke(); } };
  const terre = (l, a = 1) => `rgba(${Math.max(0, Math.min(255, l)) | 0},0,255,${a})`;
  // ---- talus de terre à droite, fondu dans la plage
  { const haut = [[.648, .672], [.675, .640], [.71, .622], [.77, .604], [.84, .586], [.90, .562], [.95, .540], [1.0, .522], [1.15, .50]], B = courbe(haut, 60, .0012), d = g.createLinearGradient(0, X(0, .60)[1], 0, X(0, .80)[1]); d.addColorStop(0, terre(120)); d.addColorStop(.45, terre(112, .9)); d.addColorStop(1, terre(105, 0));
    g.fillStyle = d; g.beginPath(); B.forEach((p) => g.lineTo(...p)); g.lineTo(...X(1.15, .82)); g.lineTo(...X(.70, .82)); g.lineTo(...X(.60, .73)); g.fill();
  }
  // rocher : bloc taillé par des plans, strates penchées, fissures. Rouge = éclairé de gauche, vert (200 à 255) = éclairé de droite.
  const hz = (x, y, k) => { let h = Math.imul(x * 374761393 + y * 668265263 + k * 69069 | 0, 1274126177); h = Math.imul(h ^ h >>> 13, 1103515245); return ((h ^ h >>> 16) >>> 0) / 2 ** 32; };
  const vb = (x, y, k) => { const i = Math.floor(x), j = Math.floor(y), l = (t) => t * t * (3 - 2 * t), a = l(x - i), b = l(y - j); return (hz(i, j, k) * (1 - a) + hz(i + 1, j, k) * a) * (1 - b) + (hz(i, j + 1, k) * (1 - a) + hz(i + 1, j + 1, k) * a) * b; };
  const fb = (x, y, k) => vb(x, y, k) * .5 + vb(x * 2.1, y * 2.1, k + 1) * .27 + vb(x * 4.3, y * 4.3, k + 2) * .15 + vb(x * 8.7, y * 8.7, k + 3) * .08;
  const caillou = (cx, cy, L, h, eau = true) => { const k = r() * 1e4 | 0, w = Math.ceil(L * 2.4), H2 = Math.ceil(h * 1.6), t = document.createElement('canvas'); t.width = w; t.height = H2; const o = t.getContext('2d'), D = o.createImageData(w, H2);
    const P = []; for (let i = 0; i < 15; i++) { const a = i / 15 * 6.283 + e(-.25, .25), c = e(.05, .75), s1 = Math.sqrt(1 - c * c); P.push([Math.cos(a) * s1, Math.sin(a) * s1, c, e(.60, .92) * (Math.sin(a) > .6 ? e(.75, 1.15) : 1)]); } P.push([e(-.2, .2), .3, .93, .62]);
    const pente = e(-.5, .5), ec = L / 26, z = (u, v) => { let b = 9; const g1 = (fb(u * 2.2 + 3, v * 2.2, k) - .5) * .34; for (const p of P) { const q = (p[3] + g1 * .5 - p[0] * u - p[1] * v) / p[2]; if (q < b) b = q; }
      const st = v * 9 + u * pente * 9 + fb(u * 3, v * 3, k + 9) * 2.2, f = st - Math.floor(st); return b + g1 * .35 + (f < .16 ? -.05 * (1 - f / .16) : 0) + (fb(u * 9, v * 9, k + 5) - .5) * .13 + (vb(u * 34, v * 34, k + 6) - .5) * .028; };
    const q = Math.max(.012, 1 / L), Z = new Float32Array(w * H2), U = (i) => (i + .5 - w / 2) / L, V = (j) => (H2 * .84 - j - .5) / h * .92; for (let j = 0; j < H2; j++) for (let i = 0; i < w; i++) Z[j * w + i] = z(U(i), V(j));
    for (let j = 1; j < H2 - 1; j++) for (let i = 1; i < w - 1; i++) { const u = U(i), v = V(j), c = j * w + i, z0 = Z[c], bas = -.07 * Math.sqrt(Math.max(0, 1 - u * u)) + (vb(u * 6, 1, k + 70) - .5) * .07, al = Math.min(1, Math.max(0, z0 * L * .55 + .5)) * Math.min(1, Math.max(0, (v - bas) * h + .5)); if (!al) continue;
      const nx = -(Z[c + 1] - Z[c - 1]) * L / 2, ny = (Z[c + w] - Z[c - w]) * -h / 2 / .92 * -1, n = 1 / Math.hypot(nx, ny, 1); let creux = 0; for (const s2 of [2, 5]) for (const [a, b] of [[s2, 0], [-s2, 0], [0, s2], [0, -s2]]) { const I = i + a, J = j + b; if (I >= 0 && I < w && J >= 0 && J < H2) creux += Math.max(-.02, Math.min(.12, Z[J * w + I] - z0)); }
      const ao = Math.max(.25, 1 - Math.max(0, creux) * 1.5), mou = eau ? .30 + .70 * Math.min(1, Math.max(0, (v - .08 - .10 * vb(u * 7, 2, k)) / .10)) : .55 + .45 * Math.min(1, Math.max(0, v / .15)), tch = .72 + .5 * fb(u * 5, v * 5, k + 80), ecl = (lx) => Math.max(0, (lx * nx + .58 * ny + .52) * n) ** 1.15, e4 = c * 4;
      D.data[e4] = Math.min(255, (14 + 205 * ecl(-.62)) * ao * mou * tch); D.data[e4 + 1] = 200 + Math.min(55, (3 + 47 * ecl(.62)) * ao * mou * tch); D.data[e4 + 3] = al * 255; }
    o.putImageData(D, 0, 0);
    for (let i = 7; i > 0; i--) { g.fillStyle = `rgba(0,0,${eau ? 0 : 255},.075)`; g.beginPath(); g.ellipse(cx + L * .06, cy + h * .05, L * (.80 + i * .05), h * (.05 + i * .03), 0, 0, 7); g.fill(); }
    g.drawImage(t, cx - w / 2, cy - H2 * .84); };
  // ---- rochers au bord de l'eau : place et largeur relevées sur la photo
  for (const [x, y, w, q] of [[.057, .775, .050, .6], [.122, .742, .052, .62], [.168, .735, .036, .6], [.200, .765, .022, .5], [.280, .768, .046, .45], [.338, .692, .016, .4], [.402, .683, .018, .4], [.470, .690, .024, .4], [.495, .742, .026, .4], [.525, .735, .020, .45], [.500, .81, .022, .3], [.45, .83, .012, .4], [.325, 1.0, .11, .32]]) {
    const [cx, cy] = X(x, y); caillou(cx, cy, m(w) / 2, m(w) * q); }
  // ---- racines qui courent sur le talus
  for (const [P, w] of [[[[.95, .60], [.88, .635], [.80, .655], [.72, .685], [.63, .715], [.565, .735]], .011], [[[.93, .61], [.86, .66], [.79, .69], [.70, .72], [.66, .75]], .009], [[[.90, .60], [.82, .625], [.74, .655], [.66, .70], [.60, .72]], .010], [[[.96, .61], [.93, .66], [.87, .69], [.83, .73]], .009], [[[.98, .61], [.985, .66], [.95, .71], [.94, .74]], .009], [[[.72, .73], [.64, .765], [.56, .775], [.49, .765]], .010], [[[.68, .765], [.60, .775], [.54, .79]], .006], [[[.50, .765], [.42, .785], [.36, .79], [.31, .785]], .007], [[[.42, .775], [.37, .80], [.33, .815]], .005]]) {
    effile(courbe(P, 34, .0011), m(w) * .8, 30, 125); }
  // ---- bois flotté clair
  effile(courbe([[.925, .562], [.885, .566], [.84, .578], [.78, .588], [.715, .600]], 34, .0008), m(.017), 85, 235, .45); effile(courbe([[.80, .584], [.775, .572], [.762, .556]], 14, .0008), m(.007), 80, 220, .3);
  // ---- petit pin tordu au bord du talus
  // Touffes d'aiguilles fines, rangées par couche puis peintes de l'arrière vers l'avant ; chacune ombre celles qu'elle recouvre.
  const toile = () => { const o = document.createElement('canvas'); o.width = W; o.height = H; const q = o.getContext('2d'); q.lineCap = 'round'; return q; }, derriere = toile(), devant = toile();
  const peindreTouffes = (q, L, trous = 0) => { if (trous) L = L.filter((p) => fb(p.x / (S * .034), p.y / (S * .026), 31) > trous + e(-.05, .05)); const pas = m(.03), grille = new Map(), cle = (x, y) => Math.floor(x / pas) + ',' + Math.floor(y / pas);
    for (const p of L) { const k = cle(p.x, p.y); grille.has(k) ? grille.get(k).push(p) : grille.set(k, [p]); }
    for (const p of L) { let n = 0; for (let j = -2; j <= 0; j++) for (let i = -2; i <= 1; i++) for (const v of grille.get(cle(p.x + i * pas, p.y + j * pas)) || []) { const dx = v.x - p.x + p.t * .8, dy = p.y - v.y; if (dy > p.t * .3 && dy < pas * 1.7 && Math.abs(dx) < dy * .75 + p.t * .5) n++; } const c = 1 / (S * .042), X1 = p.x * c, Y1 = p.y * c, jour = (fb(X1, Y1, 7) - fb(X1 - .35, Y1 - .6, 7)) * 2.6; p.l = Math.max(44, Math.min(215, (88 + 80 * Math.exp(-n * .05)) * (.95 + jour))); }
    // couche par couche : d'abord l'ombre portée sur les couches du dessous, puis des aiguilles nettes, qu'aucune ombre ne vient voiler ensuite
    L.sort((a, b) => a.z - b.z); const NL = 5; for (let c = 0; c < NL; c++) { const C = L.slice(L.length * c / NL | 0, L.length * (c + 1) / NL | 0), prof = .50 + .55 * c / (NL - 1);
      q.globalCompositeOperation = 'source-atop'; for (const { x, y, t } of C) { const R = t * 1.15, sx = x + t * .25, sy = y + t * .5, d = q.createRadialGradient(sx, sy, 0, sx, sy, R); d.addColorStop(0, 'rgba(6,0,0,.30)'); d.addColorStop(.6, 'rgba(6,0,0,.17)'); d.addColorStop(1, 'rgba(6,0,0,0)'); q.fillStyle = d; q.fillRect(sx - R, sy - R, R * 2, R * 2); } q.globalCompositeOperation = 'source-over';
      for (const p of C) { const { x, y, a, t } = p, cx = Math.cos(a), cy = Math.sin(a), N = 8, voies = Array.from({ length: N }, () => []), n = 46 + r() * 16 | 0;
        for (let i = 0; i < n; i++) { // direction dans l'espace : u le long de la pousse, v en travers, w vers nous
          const u = e(-.2, 1), f = r() * 6.283, h = Math.sqrt(Math.max(0, 1 - u * u)), v = Math.cos(f) * h, w = Math.sin(f) * h, s0 = e(-.5, .35) * t, l = t * e(.72, 1.08), X0 = x + cx * s0, Y0 = y + cy * s0, dx = cx * u - cy * v, dy = cy * u + cx * v;
          const lu = prof * (p.l * (.46 + .55 * w - .55 * dy + e(-.3, .35)) + (r() < .16 ? e(25, 80) : 0)), k = Math.max(0, Math.min(N - 1, (lu / 230 * N) | 0)); voies[k].push(X0, Y0, X0 + dx * l * .5, Y0 + dy * l * .5 - l * .02, X0 + dx * l, Y0 + dy * l + l * .09); }
        voies.forEach((V, k) => { if (!V.length) return; const c0 = (k + .4) / N * 230;
          q.lineWidth = Math.max(.7, S * .00052); q.strokeStyle = `rgb(${c0 * .5 | 0},0,0)`; q.beginPath(); for (let i = 0; i < V.length; i += 6) { q.moveTo(V[i], V[i + 1]); q.lineTo(V[i + 2], V[i + 3]); } q.stroke();
          q.lineWidth = Math.max(.6, S * .00044); q.strokeStyle = `rgb(${Math.min(255, c0 * 1.25) | 0},0,0)`; q.beginPath(); for (let i = 0; i < V.length; i += 6) { q.moveTo(V[i + 2], V[i + 3]); q.lineTo(V[i + 4], V[i + 5]); } q.stroke(); }); } } };
  const T = S * .0145, bosquet = (x, y, rx, ry, n, zz) => { const L = []; for (let i = 0; i < n; i++) { const a = r() * 6.283, d = Math.sqrt(r()), [A, B] = X(x + Math.cos(a) * d * rx, y + Math.sin(a) * d * ry); L.push({ x: A, y: B, a: Math.atan2(Math.sin(a) * d * .7 - .45, Math.cos(a) * d) + e(-.5, .5), t: T * e(.75, 1.05), z: r() + zz }); } return L; };
  { for (const [x, y, w, q] of [[.700, .664, .118, .36], [.655, .672, .050, .42], [.742, .660, .044, .40]]) { const [a, b] = X(x, y); caillou(a, b, m(w) / 2, m(w) * q, false); }
    const masses = (k) => [[.545, .548, .040, .020], [.578, .520, .045, .026], [.622, .500, .046, .024], [.590, .556, .040, .018], [.655, .506, .032, .022], [.700, .478, .018, .012], [.655, .474, .020, .012]].flatMap(([x, y, a, b]) => bosquet(x, y, a, b, k * a / .04 | 0, 0));
    peindreTouffes(derriere, masses(13));
    for (const [P, w] of [[[[.700, .628], [.682, .585], [.688, .55], [.655, .525], [.62, .51]], .013], [[[.688, .56], [.66, .56], [.62, .565], [.57, .555]], .007], [[[.655, .527], [.61, .54], [.55, .535]], .005], [[[.690, .575], [.700, .53], [.692, .49], [.712, .468]], .006], [[[.698, .52], [.715, .505], [.72, .48]], .003], [[[.692, .49], [.67, .47], [.655, .468]], .003]]) { const C = courbe(P, 22, .002); ligne(C, m(w), () => col(e(28, 60), 128), 128, m(w) * .4); ligne(C.map(([a, b]) => [a - m(w) * .22, b]), m(w) * .3, () => col(e(90, 160), 128), 128, .8); }
    peindreTouffes(devant, masses(24));
    effile(courbe([[.962, .50], [.92, .478], [.87, .492], [.82, .505], [.765, .515]], 24, .001), m(.007), 40, 130);
    peindreTouffes(devant, [[.775, .515, .030, .017], [.812, .500, .034, .018], [.838, .518, .028, .015], [.795, .535, .024, .012]].flatMap(([x, y, a, b]) => bosquet(x, y, a, b, 26, 0))); }
  // ---- grand pin d'Alep, sur la droite seulement. Trois couches : feuillage arrière, bois, feuillage avant.
  const arriere = [], bois = [], avant = [], pommes = [], portee = X(.36, 0)[0], bord = (y) => portee + S * (.035 * Math.sin(y / S * 21 + 1) + .022 * Math.sin(y / S * 47)); let plancher = X(0, .30)[1];
  const trait = (ou, P, w, l, m) => ou.push(() => { g.strokeStyle = col(l, m); g.lineWidth = w; g.beginPath(); P.forEach((p) => g.lineTo(p[0], p[1])); g.stroke(); });
  const bouquet = (x, y, a, f = 1) => { const n = 4 + r() * 4 | 0; for (let i = 0; i < n; i++) { const b = a + (i - (n - 1) / 2) * .42 + e(-.25, .25), d = T * e(.2, 1.9); (r() < .42 ? arriere : avant).push({ x: x + Math.cos(b) * d, y: y + Math.sin(b) * d * .8, a: b * .75 + (a > 1.6 || a < -1.6 ? -2.4 : -.8) * .25 + e(-.2, .2), t: T * f * e(.8, 1.12), z: r() }); } };
  const pomme = (x, y) => pommes.push(() => { const t = S * .0062; for (let i = 0; i < 6; i++) { g.fillStyle = col(150 - i * 17, 128); g.beginPath(); g.ellipse(x + (i % 2 - .5) * t * .2, y + i * t * .38, t * (.62 - Math.abs(i - 2) * .09), t * .42, .1, 0, 7); g.fill(); } });
  // branche tordue qui s'affine d'un bout à l'autre, éclairée par le dessus
  const branche = (x, y, a, l, w, n) => { const k = n ? 14 : 8, P = [[x, y, w]], cou = a; let der = 0;
    for (let i = 1; i <= k; i++) { a += e(-.2, .2) + (cou + .10 * i / k - a) * .3; x += Math.cos(a) * l / k; y += Math.sin(a) * l / k; if (x < bord(y) || y > plancher || (i > 3 && x > W * 1.02)) break; const v = w * (1 - .78 * i / k); P.push([x, y, v]);
      if (n && i > 2 && i < k) { if (r() < .62) { const c = der > 0 ? -1 : 1; der = c; branche(x, y, a + c * e(.45, .95), l * e(.26, .46) * (1.15 - .5 * i / k), v * .55, n - 1); } }
      else if (!n && i > 3 && r() < .42) bouquet(x, y, a + (i % 2 ? .8 : -.8), .85); }
    for (let i = 1; i < P.length; i++) { const [a0, b0] = P[i - 1], [a1, b1, v] = P[i]; trait(bois, [[a0, b0], [a1, b1]], Math.max(.9, v), 48 + e(-8, 8), 128); }
    for (let i = 1; i < P.length; i++) { const [a0, b0] = P[i - 1], [a1, b1, v] = P[i]; if (v > 2) trait(bois, [[a0 - v * .05, b0 - v * .2], [a1 - v * .05, b1 - v * .2]], v * .38, 104 + e(-22, 22), 128); }
    bouquet(x, y, a); if (!n && r() < .03) pomme(x, y + T * .3); };
  // axe et largeur du tronc, relevés sur la photo ; prolongé vers le haut pour les écrans verticaux
  const faireTronc = (B, w0, w1, nl, nc) => { const N = B.length - 1, axe = (t) => { const v = Math.max(0, Math.min(.9999, t)) * N, i = v | 0, f = v - i, a = B[Math.max(0, i - 1)], b = B[i], c2 = B[i + 1], d = B[Math.min(N, i + 2)]; return X(...[0, 1].map((k) => .5 * (2 * b[k] + (c2[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c2[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c2[k] + d[k]) * f ** 3))); };
    const larg = (t) => S * (w0 + (w1 - w0) * t + w0 * .5 * Math.exp(-t * 26)) * Math.min(1, (1.02 - t) / .22) * (1 + .05 * Math.sin(t * 23 + 1) + .03 * Math.sin(t * 51));
    const sur = (t, q) => { const [x, y] = axe(t), [x0, y0] = axe(t - .012), [x1, y1] = axe(t + .012), l = Math.hypot(x1 - x0, y1 - y0) || 1, w = larg(t) * q; return [x - (y1 - y0) / l * w * -1, y + (x1 - x0) / l * w * -1]; };
    const peindre = () => { const cote = sur(.5, -.5)[0] < sur(.5, .5)[0] ? 1 : -1, lum = (q) => { const z = q * 2 * cote; return 16 + 58 * Math.max(0, 1 - (z + .55) ** 2) + 40 * Math.exp(-(((z + .98) / .12) ** 2)); };
      for (let i = 0; i < 40; i++) { const q0 = i / 40 - .5, q1 = q0 + .031; g.fillStyle = col(lum(q0) * .5, 128); g.beginPath(); for (let t = 0; t <= 1.0001; t += .01) g.lineTo(...sur(t, q0)); for (let t = 1; t >= -.0001; t -= .01) g.lineTo(...sur(t, Math.min(.5, q1))); g.fill(); }
  for (let i = 0; i < nl; i++) for (let j = 0; j < nc; j++) { const th = ((j + .5 + (i % 2 ? .28 : -.22) + e(-.2, .2)) / nc - .5) * Math.PI, t = (i + e(-.35, .35)) / nl, dt = e(.55, 1.15) / nl, da = e(.30, .47) * Math.PI / nc, P = [];
    for (let k = 0; k < 10; k++) { const b = k / 10 * 2 * Math.PI, f = e(.78, 1.12); P.push(sur(Math.max(-.02, t + Math.sin(b) * dt * f * .82), Math.max(-.5, Math.min(.5, Math.sin(Math.max(-1.57, Math.min(1.57, th + Math.cos(b) * da * f))) * .5)))); }
    const L = lum(Math.sin(th) * .5), v = e(.72, 1.22); g.fillStyle = col(L * 1.28 * v, 128); g.beginPath(); P.forEach((p) => g.lineTo(...p)); g.closePath(); g.fill();
    for (let k = 0; k < 3; k++) { const q = Math.sin(th + e(-.6, .6) * da) * .5, t1 = t + e(-.6, .1) * dt; g.strokeStyle = col(L * v * e(.8, 1.75), 128); g.lineWidth = Math.max(.6, S * .0011); g.beginPath(); g.moveTo(...sur(t1, q)); g.lineTo(...sur(t1 + dt * e(.25, .5), q + e(-.008, .008))); g.stroke(); } } };
    return { sur, peindre }; };
  const T1 = faireTronc([[.965, .64], [.955, .56], [.925, .42], [.885, .29], [.825, .15], [.755, .02], [.70, -.12], [.66, -.32], [.65, -.60]], .044, .022, 120, 7), T2 = faireTronc([[1.03, .74], [1.0, .62], [.985, .45], [.955, .25], [.915, .08], [.89, -.05], [.88, -.25], [.90, -.6]], .022, .012, 110, 5);
  const depart = (T_, t, q = 0) => T_.sur(t, q);
  for (const [T_, t, a, l, w, y] of [[T1, .52, -.05, .34, .013, .30], [T1, .60, .10, .40, .014, .20], [T1, .66, -.22, .30, .011, .33], [T1, .74, -.05, .36, .012, .22], [T1, .82, .0, .36, .011, .16], [T1, .90, .1, .34, .010, .10], [T1, .97, .1, .32, .010, 0], [T2, .38, -.35, .15, .007, .47], [T2, .50, -.25, .20, .008, .36], [T2, .60, -.1, .26, .009, .26], [T2, .72, .1, .26, .009, .16], [T2, .85, .1, .26, .008, .05]]) { plancher = X(0, y)[1]; const [x, b] = depart(T_, t); branche(x, b, Math.PI + a, m(l), m(w), 2); }
  for (const [T_, t, a, l, y] of [[T1, .55, .35, .22, .30], [T1, .70, .2, .26, .18], [T2, .45, -.1, .16, .40], [T2, .65, -.2, .2, .2], [T1, .85, -.3, .3, .1]]) { plancher = X(0, y)[1]; const [x, b] = depart(T_, t); branche(x, b, -a, m(l), m(.009), 1); }
  plancher = X(0, -.2)[1];
  for (const [T_, k] of [[T1, .22], [T2, .15]]) for (const [t, a] of [[.90, -2.7], [.90, -.4], [.95, -2.3], [.95, -.7], [.99, -1.9], [.99, -1.2]]) { const [x, b] = depart(T_, t); branche(x, b, a, m(k), m(.008), 1); }
  peindreTouffes(derriere, arriere, .40); bois.forEach((f) => f());
  T2.peindre(); T1.peindre();
  for (const [P, w] of [[[[.962, .585], [.945, .622], [.905, .642], [.86, .655]], .026], [[[.972, .60], [.968, .640], [.945, .665], [.925, .69]], .026], [[[.980, .59], [.992, .635], [1.02, .66], [1.06, .67]], .026]]) effile(courbe(P, 26, .001), m(w), 22, 88, .12);
  pommes.forEach((f) => f()); peindreTouffes(devant, avant, .43);
  const A = devant.getImageData(0, 0, W, H).data, D = derriere.getImageData(0, 0, W, H).data, feu = new Uint8Array(W * H * 4);
  for (let i = 0; i < feu.length; i += 4) { const a = A[i + 3], b = D[i + 3]; feu[i] = A[i] * a / 255; feu[i + 1] = a; feu[i + 2] = D[i] * b / 255; feu[i + 3] = b; }
  return { sol: c, feu };
}
