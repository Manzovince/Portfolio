// Ce qui passe devant la vue, dessiné une fois dans un atlas de 2048 x 1024. Chaque dessin garde un bord vide dans sa case, sinon un cadre apparaît autour.
// Cases : [x, y, largeur, hauteur]. Tous regardent vers la droite.
export const NG = 16, ND = 14;
export const ATLAS = { voilier: [16, 680, 256, 320], ferry: [304, 760, 768, 192] };
for (let i = 0; i < NG; i++) ATLAS['goeland' + i] = [8 + i % 8 * 208, 8 + (i >> 3) * 176, 192, 160];
for (let i = 0; i < ND; i++) ATLAS['dauphin' + i] = [8 + i % 7 * 256, 368 + (i / 7 | 0) * 152, 232, 136];
const { sin, cos, PI, max, min, hypot } = Math, rgb = (v, a = 1) => `rgba(${v.map((q) => max(0, min(255, q)) | 0).join()},${a})`;

// Goéland leucophée : petit modèle en volume, vu de trois quarts et un peu par-dessous
function goeland(g, cx, cy, phi) {
  const k = 112, psi = .62, el = .24, P = (x, y, z) => [cx + k * (x * cos(psi) + y * sin(psi)), cy - k * (z * .97 + (y * cos(psi) - x * sin(psi)) * el)];
  const poly = (pts, c) => { g.fillStyle = c; g.strokeStyle = c; g.lineWidth = .7; g.beginPath(); pts.forEach((p) => g.lineTo(...p)); g.closePath(); g.fill(); g.stroke(); };
  const croix = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const aile = (cote) => { const N = 30, L = []; let y = .035, z = .03; const plie = 1 - .16 * max(0, cos(phi));
    for (let i = 0; i <= N; i++) { const s = i / N, o = max(0, (s - .42) / .58), av = s < .42 ? .08 + .10 * s / .42 : .18 - .34 * o ** 1.35 * (1 + .5 * max(0, cos(phi))), co = s < .42 ? .185 - .015 * s : .178 * (1 - o ** 2) + .010;
      L.push([av, y, z, co]); const a = s < .42 ? .16 + .60 * sin(phi) : .02 + .74 * sin(phi - .95), ds = .69 / N * (s < .42 ? 1 : plie); y += cos(a) * ds; z += sin(a) * ds; }
    const plat = croix(P(.1, 0, 0), P(.1, cote * .1, 0), P(0, 0, 0));
    for (let i = 0; i < N; i++) { const [a, y0, z0, c0] = L[i], [b, y1, z1, c1] = L[i + 1], s = i / N, A = P(a, cote * y0, z0), Bb = P(b, cote * y1, z1), q = (f) => [P(a - c0 * f, cote * y0, z0 - .02 * f), P(b - c1 * f, cote * y1, z1 - .02 * f)], [D, C] = q(1);
      const dessous = croix(A, Bb, D) * plat > 0, pente = (z1 - z0) / (hypot(y1 - y0, z1 - z0) || 1), jour = dessous ? .86 - .16 * pente * cote : 1 + .12 * pente * cote, noir = s > (dessous ? .84 : .76);
      const base = noir ? [44, 46, 52] : dessous ? [226, 230, 234] : [150, 160, 171]; poly([A, Bb, C, D], rgb(base.map((v) => v * jour)));
      const [E, F] = q(.80); if (!noir) poly([E, F, C, D], rgb([250, 250, 248].map((v) => v * (dessous ? .93 : 1)))); if (!noir && dessous) { const [G, H] = q(.22); poly([A, Bb, H, G], rgb([246, 247, 248].map((v) => v * jour))); }
      if (s > .92 && s < .97) poly([A, Bb, C, D], rgb([235, 235, 235])); } };
  aile(-1);
  poly([P(-.17, -.02, .012), P(-.17, .02, .012), P(-.37, .075, .0), P(-.385, 0, -.003), P(-.37, -.075, .0)], rgb([238, 240, 241]));
  const r = (x) => .078 * Math.sqrt(max(0, 1 - ((x - .02) / .30) ** 2)) + (x < -.1 ? .010 : 0), haut = [], bas = []; for (let i = 0; i <= 24; i++) { const x = -.27 + .54 * i / 24; haut.push(P(x, 0, .012 + r(x) * .8 + (x > .15 ? (x - .15) * .22 : 0))); bas.push(P(x, 0, .012 - r(x) + (x > .15 ? (x - .15) * .30 : 0))); }
  const [, yh] = P(0, 0, .09), [, yb] = P(0, 0, -.075), d = g.createLinearGradient(0, yh, 0, yb); d.addColorStop(0, '#fbfbf9'); d.addColorStop(.5, '#eceff1'); d.addColorStop(1, '#aab4bf'); g.fillStyle = d; g.beginPath(); [...haut, ...bas.reverse()].forEach((p) => g.lineTo(...p)); g.fill();
  const [tx, ty] = P(.275, 0, .050); g.fillStyle = '#f6f7f6'; g.beginPath(); g.ellipse(tx, ty, k * .052, k * .045, -.1, 0, 7); g.fill();
  poly([P(.315, 0, .062), P(.385, 0, .042), P(.392, 0, .026), P(.315, 0, .032)], '#e3b23c'); poly([P(.372, 0, .036), P(.388, 0, .032), P(.386, 0, .026), P(.368, 0, .029)], '#c4502e'); g.fillStyle = '#33343a'; g.beginPath(); g.arc(tx + k * .018, ty - k * .012, 1.2, 0, 7); g.fill();
  aile(1);
}

// Grand dauphin : saut complet, déjà coupé à la surface de l'eau (bas de la case)
function dauphin(g, x0, y0, w, h, c) {
  const k = 60, sol = y0 + h, tan = cos(PI * c) * .80, X = x0 + w / 2, Y = sol - k * (-.62 + 1.42 * sin(PI * c)), ca = cos(tan), sa = sin(tan), arc = .55 * sin(PI * c) + .10;
  const P = (u, v) => { const z = v - arc * u * u; return [X + k * (u * ca - z * sa), Y - k * (u * sa + z * ca)]; };
  const ray = (u) => { const t = (u + 1.15) / 2.3; return t < .16 ? .035 + .055 * t / .16 : t < .84 ? .09 + .15 * sin((t - .16) / .68 * PI * .62 + .0) ** .9 * (t > .62 ? 1 - .28 * ((t - .62) / .22) ** 2 : 1) : max(.022, .162 - .9 * (t - .84)); };
  g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip();
  const bande = (f0, f1, col) => { const A = [], Bb = []; for (let i = 0; i <= 50; i++) { const u = -1.15 + 2.3 * i / 50, r = ray(u); A.push(P(u, r * f0)); Bb.push(P(u, r * f1)); } g.fillStyle = col; g.beginPath(); [...A, ...Bb.reverse()].forEach((p) => g.lineTo(...p)); g.fill(); };
  const forme = (pts, col) => { g.fillStyle = col; g.beginPath(); const Q = pts.map((p) => P(...p)); g.moveTo(...Q[0]); for (let i = 1; i < Q.length - 1; i += 2) g.quadraticCurveTo(...Q[i], ...Q[i + 1]); g.closePath(); g.fill(); };
  forme([[-1.10, .02], [-1.28, .16], [-1.46, .15], [-1.36, .02], [-1.40, -.13], [-1.24, -.09], [-1.10, -.03]], '#2c353e');
  bande(1, -1, '#38434d'); bande(.95, .50, '#28313a'); bande(.05, -.98, '#66727d'); bande(-.50, -.98, '#a4adb3');
  g.strokeStyle = 'rgba(225,235,242,.40)'; g.lineWidth = 2; g.beginPath(); for (let i = 8; i <= 40; i++) g.lineTo(...P(-1.15 + 2.3 * i / 50, ray(-1.15 + 2.3 * i / 50) * .74)); g.stroke();
  forme([[.10, .20], [-.02, .40], [-.22, .46], [-.14, .30], [-.20, .19]], '#262f38'); forme([[.42, -.10], [.30, -.30], [.12, -.40], [.18, -.22], [.24, -.12]], '#2f3943');
  g.fillStyle = '#20262c'; g.beginPath(); g.arc(...P(.82, .035), 1.6, 0, 7); g.fill(); g.strokeStyle = '#59656f'; g.lineWidth = 1; g.beginPath(); g.moveTo(...P(1.14, -.004)); g.lineTo(...P(.88, -.03)); g.stroke();
  // gerbes : à la sortie sous la queue, à l'entrée autour du museau
  let s = 5 + c * 99 | 0; const al = () => ((s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0) >>> 0) / 2 ** 32, gerbe = (cx, f) => { if (f <= 0) return; for (let i = 0; i < 90; i++) { const a = -PI / 2 + (al() + al() - 1) * 1.3, d = al() ** .7 * 44 * f, R = 1 + 2.6 * al() * (1 - d / 60); g.fillStyle = `rgba(250,253,255,${.35 + .6 * al()})`; g.beginPath(); g.arc(cx + cos(a) * d * 1.3, sol + sin(a) * d - 1, R, 0, 7); g.fill(); } g.fillStyle = `rgba(250,253,255,${.8 * min(1, f)})`; g.beginPath(); g.ellipse(cx, sol, 40 * f + 10, 5, 0, 0, 7); g.fill(); };
  gerbe(X - 28 * ca, 1.05 - c * 2.6); gerbe(X + 34, (c - .55) * 2.6);
  g.restore();
}

function voilier(g, x0, y0) { // 17,7 px par mètre : coque de 12,4 m
  g.save(); g.translate(x0, y0); const p = (d, c) => { g.fillStyle = c; g.fill(new Path2D(d)); }, deg = (xa, ya, xb, yb, ...c) => { const d = g.createLinearGradient(xa, ya, xb, yb); c.forEach((q, i) => d.addColorStop(i / (c.length - 1), q)); return d; }, tr = (d, c, w) => { g.strokeStyle = c; g.lineWidth = w; g.stroke(new Path2D(d)); };
  // grand-voile derrière le mât, génois devant ; le creux se lit dans le dégradé
  p('M126 22 C112 90 84 190 34 262 Q80 270 128 268Z', deg(50, 200, 130, 214, '#cfcbc0', '#f1eee6', '#fbf9f3', '#dcd8cd'));
  for (const [a, b] of [[74, 113], [122, 99], [168, 79], [212, 57]]) tr(`M${b} ${a} Q${(b + 126) / 2} ${a + 7} 126 ${a + 3}`, 'rgba(120,115,105,.35)', 1);
  p('M133 30 C158 110 196 210 238 276 Q170 284 116 272 C132 200 136 110 133 30Z', deg(125, 200, 225, 236, '#d6d2c7', '#f7f5ee', '#fffdf8', '#e2ded3'));
  for (const [a, b, c] of [[86, 134, 157], [140, 133, 180], [196, 128, 205]]) tr(`M${b} ${a} Q${(b + c) / 2} ${a + 9} ${c} ${a + 4}`, 'rgba(120,115,105,.30)', 1);
  tr('M129 14 L129 284', '#6d7176', 3); tr('M128 14 L128 284', '#c9ccd0', 1.2); tr('M129 16 L243 284 M129 16 L16 284 M129 90 L100 286 M112 104 L146 104 M110 180 L148 180', 'rgba(70,74,80,.6)', .9); tr('M128 268 L36 266', '#8a8d92', 3);
  p('M120 8 L131 11 L120 14Z', '#b5402f');
  // rouf, équipage, coque
  p('M84 276 Q96 268 118 268 L164 270 Q178 272 188 282 L78 283Z', deg(0, 266, 0, 284, '#ffffff', '#cfd4d8')); for (const [a, b] of [[100, 20], [126, 16], [148, 16]]) { g.fillStyle = '#2d3a45'; g.fillRect(a, 273, b, 4); }
  for (const [x, c, h] of [[50, '#b8432f', 0], [64, '#2f4d6e', 2]]) { p(`M${x} ${284} L${x + 1} ${270 + h} Q${x + 5} ${266 + h} ${x + 9} ${270 + h} L${x + 10} 284Z`, c); g.fillStyle = '#caa07f'; g.beginPath(); g.arc(x + 5, 264 + h, 3.6, 0, 7); g.fill(); }
  tr('M14 276 L14 285 M30 275 L30 285 M200 273 L200 283 M222 272 L222 282 M242 270 L242 281 M14 277 L30 275 M200 273 L242 270', 'rgba(110,114,120,.8)', 1);
  p('M8 284 Q120 288 250 280 Q240 302 214 314 L30 316 Q14 306 8 284Z', deg(0, 280, 0, 316, '#fdfdfd', '#eceef0', '#a9b4be')); p('M10 289 Q120 294 247 286 L245 290 Q120 298 12 293Z', '#24476a'); p('M27 312 L218 310 L212 316 L30 317Z', '#7b3029');
  // moustache d'étrave et sillage
  p('M250 320 Q236 306 214 312 Q196 318 180 316 Q90 314 6 318 L0 320Z', 'rgba(248,252,255,.88)');
  g.restore();
}

function ferry(g, x0, y0) { // 768 px pour 100 m, 192 px pour 25 m
  g.save(); g.translate(x0, y0); const p = (d, c) => { g.fillStyle = c; g.fill(new Path2D(d)); }, deg = (ya, yb, ...c) => { const d = g.createLinearGradient(0, ya, 0, yb); c.forEach((q, i) => d.addColorStop(i / (c.length - 1), q)); return d; };
  p('M20 112 L742 104 Q762 104 754 112 Q730 142 716 192 L34 192 Q22 160 20 112Z', deg(104, 192, '#2f5d8c', '#234a74', '#142c47')); p('M22 122 L748 114 L744 119 L22 128Z', '#eef1f3');
  p('M34 84 L664 80 Q700 84 724 106 L30 113Z', deg(80, 112, '#fbfbfb', '#dfe4e8')); p('M52 60 L632 58 L652 82 L48 86Z', deg(58, 86, '#ffffff', '#e2e7ea')); p('M96 40 L604 38 L618 60 L92 62Z', deg(38, 62, '#ffffff', '#dde3e7')); p('M520 20 L590 20 L606 40 L512 41Z', deg(20, 40, '#ffffff', '#d9dfe3'));
  for (const [y, a, b] of [[61, 52, 640], [84, 40, 668], [40.5, 96, 608]]) { g.fillStyle = 'rgba(90,105,120,.45)'; g.fillRect(a, y, b - a, 2); }
  p('M536 25 L592 25 L597 31 L533 31Z', '#2b3945'); // passerelle
  p('M168 0 L226 0 L236 41 L158 41Z', deg(0, 41, '#3a6ba0', '#234a74')); p('M166 0 L227 0 L228 7 L165 7Z', '#1c2430'); p('M163 18 L231 18 L232 25 L161 25Z', '#f2f4f5');
  g.strokeStyle = '#8d979f'; g.lineWidth = 2.4; g.stroke(new Path2D('M556 20 L556 4 M548 9 L564 9 M640 80 L640 62 M320 38 L320 24'));
  for (let i = 0; i < 8; i++) { g.fillStyle = '#d9722e'; g.beginPath(); g.ellipse(268 + i * 34, 68, 11, 4.2, 0, 0, 7); g.fill(); g.fillStyle = '#f4f4f2'; g.fillRect(258 + i * 34, 64, 20, 2.4); }
  g.fillStyle = '#ffdf74'; for (const [y, n, a, pas] of [[48, 78, 104, 6.2], [74, 30, 60, 6.2], [74, 14, 545, 6.2], [92, 96, 46, 6.4], [101, 98, 44, 6.4]]) for (let i = 0; i < n; i++) g.fillRect(a + i * pas, y, 3.4, 3.6);
  p('M734 192 Q716 176 700 188 L30 188 Q12 184 4 192Z', 'rgba(246,250,253,.85)');
  g.restore();
}

export function dessiner() {
  const a = document.createElement('canvas'); a.width = 2048; a.height = 1024; const g = a.getContext('2d'); g.lineJoin = g.lineCap = 'round';
  for (let i = 0; i < NG; i++) { const [x, y, w, h] = ATLAS['goeland' + i]; goeland(g, x + w / 2 - 4, y + h / 2 + 6, i / NG * 2 * PI); }
  for (let i = 0; i < ND; i++) dauphin(g, ...ATLAS['dauphin' + i], i / (ND - 1));
  voilier(g, ATLAS.voilier[0], ATLAS.voilier[1]); ferry(g, ATLAS.ferry[0], ATLAS.ferry[1]); return a;
}
