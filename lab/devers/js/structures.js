// Outils de construction : tôles arrondies, tuyaux, treillis, lettrage, arches gonflables. Fichier partagé : l’original est dans commun/js/, les jeux n’en ont qu’une copie
import { THREE, V, teinte, col, tube, toile, mergeGeometries, fusion } from './geo.js?v=20';
import { lerp, clamp } from './util.js?v=20';
// boîte aux arêtes adoucies ; c : une couleur, ou [bas, haut]
function doux(w, h, d, b, c, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
  const g = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3), p = g.attributes.position, n = g.attributes.normal, H = [w / 2, h / 2, d / 2], v = V(); b = Math.min(b, H[0], H[1], H[2]);
  for (let i = 0; i < p.count; i++) { const u = [p.getX(i), p.getY(i), p.getZ(i)]; v.set(...u.map(a => Math.abs(a) > 0.4 ? Math.sign(a) : 0)).normalize(); p.setXYZ(i, ...u.map((a, k) => Math.sign(a) * (H[k] - b) + v.getComponent(k) * b)); n.setXYZ(i, v.x, v.y, v.z); }
  degrade(g, c); if (rz) g.rotateZ(rz); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); return g.translate(x, y, z);
}
function degrade(g, c) { if (!Array.isArray(c)) return teinte(g, c); teinte(g, c[0]); const a = col(c[0]), b = col(c[1]), p = g.attributes.position, k = g.attributes.color, q = col(c[0]); g.computeBoundingBox(); const y0 = g.boundingBox.min.y, dy = g.boundingBox.max.y - y0 || 1; for (let i = 0; i < p.count; i++) { q.copy(a).lerp(b, (p.getY(i) - y0) / dy); k.setXYZ(i, q.r, q.g, q.b); } return g; }
const tuyau = (pts, r, c, n = 16, s = 6, tens = 0.4) => teinte(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p)), false, 'catmullrom', tens), n, r, s), c);
const roue = (r, w, c, x, y, z, s = 10) => teinte(new THREE.CylinderGeometry(r, r, w, s).rotateZ(Math.PI / 2).translate(x, y, z), c);
// coque à plan rectangulaire arrondi, montée par niveaux [hauteur, retrait, couleur] : cabines, toits de gare, piles
function coque(w, d, r, N, s = 4) {
  const cont = k => { const o = [], a = w / 2 - k, b = d / 2 - k, q = Math.max(0.02, Math.min(r - k * 0.5, a, b)); for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= s; i++) { const t = (a0 + i / s) * Math.PI / 2, x = Math.cos(t), z = Math.sin(t); o.push([sx * (a - q) + x * q, sz * (b - q) + z * q, x, z]); } return o; };
  const P = [], M = [], K = [], pt = (q, y, ny, k) => { const l = Math.hypot(1, ny); P.push(q[0], y, q[1]); M.push(q[2] / l, ny / l, q[3] / l); K.push(k.r, k.g, k.b); };
  for (let i = 0; i < N.length - 1; i++) { const [y0, k0, c0] = N[i], [y1, k1, c1] = N[i + 1]; if (y1 - y0 < 1e-4) continue; const A = cont(k0), B = cont(k1), n = A.length, ca = col(c0), cb = col(N[i][3] || c1), ny = (k1 - k0) / (y1 - y0); for (let j = 0; j < n; j++) { const e = (j + 1) % n; pt(A[j], y0, ny, ca); pt(B[j], y1, ny, cb); pt(A[e], y0, ny, ca); pt(A[e], y0, ny, ca); pt(B[j], y1, ny, cb); pt(B[e], y1, ny, cb); } }
  for (const [i, sg] of [[0, -1], [N.length - 1, 1]]) { const [y, k, c] = N[i], A = cont(k), q = col(c); for (let j = 0; j < A.length; j++) { const e = (j + 1) % A.length, T = sg > 0 ? [A[e], A[j]] : [A[j], A[e]]; for (const v of [[0, 0], ...T]) { P.push(v[0], y, v[1]); M.push(0, sg, 0); K.push(q.r, q.g, q.b); } } }
  const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', P], ['normal', M], ['color', K]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)); return g;
}
// poutre en treillis entre deux points : quatre membrures et des diagonales
function treillis(a, b, e, c, pas = 0.8, r = 0.032) {
  const P = [], d = b.clone().sub(a), L = d.length(), u = d.normalize(), v = Math.abs(u.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0), w = u.clone().cross(v).normalize(); v.crossVectors(w, u); const at = (s, i) => a.clone().addScaledVector(u, s).addScaledVector(v, (i === 0 || i === 1 ? 1 : -1) * e).addScaledVector(w, (i === 0 || i === 3 ? 1 : -1) * e), n = Math.max(2, Math.round(L / pas));
  for (let i = 0; i < 4; i++) { P.push(tube(at(0, i), at(L, i), r, r, c, 5)); for (let k = 0; k < n; k++) { const s0 = k * L / n, s1 = (k + 1) * L / n, f = k % 2; P.push(tube(at(f ? s1 : s0, i), at(f ? s0 : s1, (i + 1) % 4), r * 0.6, r * 0.6, c, 3)); } }
  return P;
}
// ── panneaux : toutes les inscriptions dans une seule texture
const TX = [];
let atlas = null, mes = null;
const POL = 'Futura, "Jost", "Avenir Next", "Century Gothic", sans-serif', large = t => { mes ||= document.createElement('canvas').getContext('2d'); mes.font = `700 38px ${POL}`; return Math.min(1000, mes.measureText(t).width + 16); };
const LG = 84, HL = 48; // 84 lignes de texte au plus (texture de 4032 px)
const ligne = t => { let i = TX.indexOf(t); if (i < 0) i = TX.push(t) - 1; return i; };
function texture() { if (atlas) return atlas; return atlas = toile(1024, LG * HL, (g, w) => { g.clearRect(0, 0, w, LG * HL); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; TX.forEach((t, i) => { let s = 38; const police = () => { g.font = `700 ${s}px ${POL}`; }; police(); while (g.measureText(t).width > w - 24) { s -= 2; police(); } g.fillText(t, w / 2, i * HL + 26); }); }); }
function ecriteau(t, h, x, y, z, ry = 0, c = '#ffffff', larg = 0) { const i = ligne(t), px = large(t); if (larg) h = Math.min(h, larg * HL / px); const W = h * px / HL, k = px / 1024, g = teinte(new THREE.PlaneGeometry(W, h), c), u = g.attributes.uv; for (let j = 0; j < u.count; j++) u.setXY(j, 0.5 + (u.getX(j) - 0.5) * k, 1 - (i + 1 - u.getY(j)) / LG); return g.rotateY(ry).translate(x, y, z); }
const reunir = L => mergeGeometries(L.map(g => g.index ? g.toNonIndexed() : g));
// ── défis : arche gonflable de départ, oriflammes, portique d'arrivée, portes
const ARC = [[-3.35, -0.5, 0], [-3.35, 1.2, 0], [-3.35, 2.9, 0], [-3.05, 3.95, 0], [-2.1, 4.4, 0], [0, 4.45, 0], [2.1, 4.4, 0], [3.05, 3.95, 0], [3.35, 2.9, 0], [3.35, 1.2, 0], [3.35, -0.5, 0]];
function boudin(r, c, u0 = 0, u1 = 1, n = 72, bosses = 26) { // toile gonflée : la section se pince à chaque couture
  const k = new THREE.CatmullRomCurve3(ARC.map(p => V(...p)), false, 'catmullrom', 0.5), g = new THREE.BufferGeometry(), P = [], N = [], I = [], m = 12; for (let i = 0; i <= n; i++) { const u = lerp(u0, u1, i / n), p = k.getPointAt(u), t = k.getTangentAt(u), a = V(-t.y, t.x, 0), R = r * (0.955 + 0.045 * Math.abs(Math.sin(u * bosses * Math.PI))); for (let j = 0; j <= m; j++) { const h = j / m * 6.28318, ca = Math.cos(h), sa = Math.sin(h); P.push(p.x + a.x * ca * R, p.y + a.y * ca * R, sa * R); N.push(a.x * ca, a.y * ca, sa); } }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j; I.push(a, a + 1, a + m + 1, a + 1, a + m + 2, a + m + 1); } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return teinte(g, c);
}
const arche = () => fusion([boudin(0.44, '#ffffff')]);
function oriflammes(x0, h = 5) { // voile en aile de part et d'autre
  const P = []; for (const s of [-1, 1]) { const n = 12, V0 = [], I = [], bx = x0 * s; for (let i = 0; i <= n; i++) { const f = i / n, y = 1 + f * (h - 1), w = 0.92 * Math.pow(Math.sin(Math.PI * clamp(0.14 + f * 0.84)), 0.6), z = Math.sin(f * 5) * 0.06; V0.push(bx + s * Math.pow(f, 3) * 0.5, y, 0, bx + s * (0.05 + w), y - 0.16, z); if (i < n) { const a = i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V0, 3)); g.setIndex([...I, ...I.slice().reverse()]); P.push(teinte(versPlat(g), '#ffffff')); P.push(tuyau([[bx, -0.4, 0], [bx, 2.5, 0], [bx + s * 0.1, 4, 0], [bx + s * 0.55, h + 0.02, 0]], 0.03, '#8a8f94', 10, 5)); } return fusion(P);
}
const versPlat = g => { g = g.toNonIndexed(); g.computeVertexNormals(); return g; };
// ── snowpark : fanions, rails, box, troncs (axe +z, dessus à y = 0)
function fanion(H, s) { const g = new THREE.PlaneGeometry(0.5, 0.34, 6, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = p.getX(i) / 0.5 + 0.5; p.setXYZ(i, s * (0.03 + f * 0.5), H - 0.2 + p.getY(i) * (1 - f * 0.85) - f * 0.05, Math.sin(f * 5) * 0.05); } const a = teinte(versPlat(g), '#d9562b'), b = a.clone(); const q = b.attributes.position; for (let i = 0; i < q.count; i += 3) { const v = [q.getX(i), q.getY(i), q.getZ(i)]; q.setXYZ(i, q.getX(i + 1), q.getY(i + 1), q.getZ(i + 1)); q.setXYZ(i + 1, ...v); } b.computeVertexNormals(); return [a, b, tube(V(0, -0.4, 0), V(s * 0.03, H, 0), 0.028, 0.02, '#c9a366', 6), ...[0.35, 0.8, 1.25].map(y => teinte(new THREE.CylinderGeometry(0.031, 0.031, 0.025, 6).translate(s * 0.012, y, 0), '#8f6f3e'))]; }
function ballon() { // ballon captif au-dessus d'une arche : se repère de loin
  const pr = []; for (let i = 0; i <= 18; i++) { const a = i / 18 * Math.PI, r = Math.sin(a), y = -Math.cos(a); pr.push(new THREE.Vector2(0.72 * r * (y < 0 ? 1 - 0.22 * y * y : 1) + 0.001, y * 0.86)); } const g = new THREE.LatheGeometry(pr, 24).translate(0, 2.6, 0), p = g.attributes.position; teinte(g, '#ffffff'); const k = g.attributes.color; for (let i = 0; i < p.count; i++) { const s = 1 - 0.1 * Math.pow(Math.abs(Math.cos(Math.atan2(p.getZ(i), p.getX(i)) * 4)), 6); k.setXYZ(i, s, s, s); }
  return fusion([g, teinte(new THREE.CylinderGeometry(0.1, 0.06, 0.16, 8).translate(0, 1.72, 0), '#8a8f94'), tube(V(0, 1.7, 0), V(-0.9, 0, 0), 0.012, 0.012, '#d8d4ca', 3), tube(V(0, 1.7, 0), V(0.9, 0, 0), 0.012, 0.012, '#d8d4ca', 3)]);
}
export { doux, degrade, tuyau, roue, coque, treillis, POL, large, ligne, texture, ecriteau, reunir, ARC, boudin, arche, oriflammes, versPlat, fanion, ballon, mes, TX, atlas, LG, HL };
