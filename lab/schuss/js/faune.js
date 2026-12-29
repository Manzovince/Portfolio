// Animaux d'hiver : modèles taillés par sections (d'après Lisière), corps et pattes instanciés, fuite à l'approche du skieur
import { quadru, arc, bois, oiseau } from './betes.js?v=16';
import { THREE, V } from './geo.js?v=16'; import { scene, lam } from './gl.js?v=16'; import { mulberry32, clamp, damp, smooth, wrap } from './util.js?v=16'; import * as R from './relief.js?v=16'; import { voisins } from './monde.js?v=16'; import { gerbe } from './effets.js?v=16';
export const ESP = {
  chamois: { n: 'Chamois', d: 'En harde sur les pentes raides.', e: 1.15, vit: 9.5, m: () => quadru({ L: 0.9, R: 0.27, W: 0.2, p: 0.48, rp: 0.034, co: 0.3, rc: 0.1, ac: 0.7, tw: 0.08, th: 0.1, tl: 0.24, c: '#4a3426', cv: '#5a4434', cc: '#3e2b20', ct: '#efe4d0', cm: '#e6d6bc', masque: '#2a1e18', or: [0.03, 0.09], cornes: arc(0.09, 2.7, 0.03), rk: 0.018, ck: '#1c1816', cp: '#2a1e18' }) },
  bouquetin: { n: 'Bouquetin', d: 'Près des crêtes, peu farouche.', e: 1.25, vit: 6.5, m: () => quadru({ L: 1.05, R: 0.33, W: 0.25, p: 0.46, rp: 0.045, co: 0.28, rc: 0.13, ac: 0.75, tw: 0.095, th: 0.11, tl: 0.26, c: '#8a7460', cv: '#cfc0a8', cc: '#7e6854', cm: '#6a5646', or: [0.03, 0.08], cornes: arc(0.42, 1.75, 0.14, 9), rk: 0.045, ck: '#6e5e4a', cp: '#4a3a2e' }) },
  cerf: { n: 'Cerf élaphe', d: 'Dans la forêt basse, tôt ou tard.', e: 1.25, vit: 10.5, m: () => quadru({ L: 1.15, R: 0.33, W: 0.24, p: 0.72, rp: 0.04, co: 0.5, rc: 0.12, ac: 0.6, tw: 0.09, th: 0.11, tl: 0.32, c: '#7a5236', cv: '#a88a68', cc: '#5e3e28', cm: '#5a4030', or: [0.045, 0.13], cornes: bois, rk: 0.026, ck: '#c8b08a', cp: '#4e3626' }) },
  renard: { n: 'Renard roux', d: 'Il mulote dans les clairières.', e: 1.35, vit: 8, m: () => quadru({ L: 0.62, R: 0.13, W: 0.11, p: 0.24, rp: 0.022, co: 0.13, rc: 0.065, ac: 0.95, tw: 0.075, th: 0.075, tl: 0.21, c: '#d06a26', cv: '#f2ebe0', cm: '#f2e6d8', or: [0.04, 0.11], oe: 0.3, coO: '#2a2020', cp: '#221a18', qt: [0.5, 0.085, '#d06a26', '#f6f0e6'] }) },
  lievre: { n: 'Lièvre variable', d: 'Blanc sur blanc : regarde ses oreilles.', e: 1.5, vit: 9.5, bond: 1, m: () => quadru({ L: 0.4, R: 0.13, W: 0.11, p: 0.13, rp: 0.03, co: 0.07, rc: 0.06, ac: 0.6, tw: 0.06, th: 0.07, tl: 0.13, c: '#eef1f4', cv: '#ffffff', cm: '#dfe2e6', or: [0.028, 0.2], oe: 0.18, coO: '#8a8686', cp: '#f4f6f8', qt: [0.09, 0.05, '#ffffff', '#ffffff'] }) },
  lagopede: { n: 'Lagopède', d: 'Il s’envole au dernier moment.', e: 1.5, vit: 10, vol: 1, m: () => oiseau(0.13, '#f4f6f8', '#ffffff', '#1c1c20', '#2a2a2e') },
  aigle: { n: 'Aigle royal', d: 'Il tourne au-dessus des sommets.', e: 1.9, vit: 11, plane: 1, m: () => oiseau(0.3, '#4a3426', '#3a281e', '#221812', '#c8963c') },
};
const L = [], IM = {}; export { L as animaux }; export const vus = new Set();
export function creerFaune() {
  const r = mulberry32(88), T = R.TAILLE, mat = lam({}, {}), ok = (e, x, z) => { const h = R.sol(x, z), p = R.pente(x, z); if (x < 60 || z < 60 || x > T - 60 || z > T - 90 || R.dame(x, z) > 0 || R.glace(x, z) > 0) return 0; return e === 'chamois' ? h > 170 && h < 330 && p < 0.9 : e === 'bouquetin' ? h > 235 && p < 0.8 : e === 'cerf' ? h < 130 && h > 25 && p < 0.4 : e === 'renard' ? h < 200 && p < 0.5 : e === 'lievre' ? h > 60 && h < 290 && p < 0.55 : h > 200 && p < 0.6; };
  const pres = (x, z) => R.pistes.some(p => p.pts.some((q, i) => i % 6 === 0 && Math.hypot(q.x - x, q.z - z) < 85));   // assez près des pistes pour être croisés
  const semer = (e, G, n) => { for (let g = 0, k = 0; g < G && k < 4000; k++) { const x = r() * T, z = r() * T; if (!ok(e, x, z) || !pres(x, z)) continue; g++; for (let i = 0; i < n; i++) { const X = x + (r() - 0.5) * n * 4, Z = z + (r() - 0.5) * n * 4; L.push({ e, x: X, z: Z, y: R.sol(X, Z), a: r() * 6.28, v: 0, ph: r() * 9, t: r() * 5, s: 0.86 + r() * 0.28, etat: 'calme', hx: x, hz: z }); } } };
  semer('chamois', 6, 4); semer('bouquetin', 4, 3); semer('cerf', 4, 3); semer('renard', 8, 1); semer('lievre', 26, 1); semer('lagopede', 9, 4);
  for (const [x, z] of [[360, 330], [760, 260], [1180, 340], [985, 600]]) L.push({ e: 'aigle', hx: x, hz: z, x, z, y: 0, a: r() * 6, ph: r() * 9, s: 1, etat: 'plane', ray: 45 + r() * 30, t: 0 });
  for (const e in ESP) { const m = ESP[e].m(), n = L.filter(a => a.e === e).length, mk = (g, k) => { const i = new THREE.InstancedMesh(g, mat, n * k); i.castShadow = true; i.frustumCulled = false; i.count = 0; scene.add(i); return i; }; IM[e] = { m, corps: mk(m.corps, 1), patte: m.patte && mk(m.patte, 4), aile: m.aile && mk(m.aile, 2) }; }
}
const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), q = new THREE.Quaternion(), e3 = new THREE.Euler(), p = V(), s3 = V();
export function majFaune(dt, t, J, cam, quand) {
  const nb = {}; for (const e in IM) nb[e] = [0, 0, 0];
  for (const a of L) {
    const E = ESP[a.e], d2c = Math.hypot(a.x - cam.x, a.z - cam.z); if (d2c > 260 && !E.plane) { continue; } const dx = a.x - J.x, dz = a.z - J.z, d = Math.hypot(dx, dz);
    if (d < 21 && d2c < 80 && !vus.has(a.e) && !J.assis) { vus.add(a.e); quand(a.e); } if (E.plane && d < 42 && !vus.has(a.e)) { vus.add(a.e); quand(a.e); }
    let air = 0, cour = 0;
    if (E.plane) { a.a += dt * 0.16; a.x = a.hx + Math.sin(a.a) * a.ray; a.z = a.hz + Math.cos(a.a) * a.ray; a.y = R.sol(a.hx, a.hz) + 24 + Math.sin(t * 0.2 + a.ph) * 5; a.cap = a.a + Math.PI / 2; air = 1; }
    else {
      const peur = (a.e === 'bouquetin' ? 9 : a.e === 'lagopede' ? 11 : 17) + J.v * 0.55; if (d < peur && !J.assis && a.etat !== 'fuite') { a.etat = 'fuite'; a.t = 3.5 + Math.random() * 3; a.dir = Math.atan2(dx, dz) + (Math.random() - 0.5) * 0.9; a.t0 = a.t; }
      a.t -= dt; a.cap ??= a.a;
      if (a.etat === 'fuite') { if (a.t < 0) { a.etat = 'calme'; a.t = 3; a.hx = a.x; a.hz = a.z; } a.v = damp(a.v, E.vit * clamp(a.t), 4, dt); cour = 1; }
      else if (a.etat === 'marche') { a.v = damp(a.v, 0.8, 3, dt); if (a.t < 0) { a.etat = 'calme'; a.t = 2 + Math.random() * 7; } } else { a.v = damp(a.v, 0, 5, dt); if (a.t < 0) { a.etat = 'marche'; a.t = 1.5 + Math.random() * 3; a.dir = Math.hypot(a.x - a.hx, a.z - a.hz) > 16 ? Math.atan2(a.hx - a.x, a.hz - a.z) : a.cap + (Math.random() - 0.5) * 2.4; } }
      if (a.v > 0.05) { a.cap += clamp(wrap(a.dir - a.cap), -1, 1) * 6 * dt; const X = a.x + Math.sin(a.cap) * a.v * dt, Z = a.z + Math.cos(a.cap) * a.v * dt; let bl = R.pente(X, Z) > 1.25 || X < 20 || Z < 20 || X > R.TAILLE - 20 || Z > R.TAILLE - 20; if (!E.vol) for (const o of voisins(X, Z, 2)) if (Math.hypot(o.x - X, o.z - Z) < o.r + 0.3) bl = true; if (bl) a.dir += 1.4 * (a.ph > 4 ? 1 : -1); else { a.x = X; a.z = Z; } a.ph += a.v * dt * (E.bond ? 2.2 : 3.4) / (IM[a.e].m.h + 0.25); }
      const g = R.sol(a.x, a.z); if (E.vol) { const h = a.etat === 'fuite' ? Math.sin(clamp(1 - a.t / a.t0) * Math.PI) * 9 : 0; a.y = g + h; air = h > 0.15 ? 1 : 0; } else a.y = g + (E.bond && a.v > 0.3 ? Math.abs(Math.sin(a.ph)) * 0.09 * Math.min(4, a.v) : cour ? Math.abs(Math.sin(a.ph)) * 0.05 * Math.min(3, a.v) : 0);
      if (cour && a.v > 4 && !air && Math.random() < 0.35) gerbe(a.x, g + 0.05, a.z, 0, 0.7, 0, 0.16, 0.5, 0.5);
    }
    const I = IM[a.e], es = E.e * a.s, n = nb[a.e]; const pi = E.plane ? 0 : Math.atan(R.sol(a.x + Math.sin(a.cap) * 0.6, a.z + Math.cos(a.cap) * 0.6) - R.sol(a.x - Math.sin(a.cap) * 0.6, a.z - Math.cos(a.cap) * 0.6)) * 0.7, broute = a.etat === 'calme' && !E.vol && !E.plane ? 0.1 + 0.08 * Math.sin(t * 0.7 + a.ph) : 0, gal = cour ? Math.sin(a.ph) * 0.16 : 0;
    q.setFromEuler(e3.set(air ? -0.05 : -pi + broute + gal, a.cap, E.plane ? -0.35 : 0, 'YXZ')); m1.compose(p.set(a.x, a.y + (I.aile ? I.m.h * es : 0), a.z), q, s3.set(es, es, es)); I.corps.setMatrixAt(n[0]++, m1);
    if (I.patte) for (let k = 0; k < 4; k++) { const sx = k & 1 ? 1 : -1, sz = k & 2 ? 1 : -1, w = Math.min(1, a.v * 0.5), f = cour ? Math.sin(a.ph + (sz > 0 ? 0 : 2.4)) * 0.85 : Math.sin(a.ph + (sx * sz > 0 ? 0 : Math.PI)) * 0.4; m2.compose(p.set(sx * I.m.px, I.m.h, sz * I.m.pz), q.setFromEuler(e3.set(f * w, 0, 0)), s3.set(1, 1, 1)); I.patte.setMatrixAt(n[1]++, m2.premultiply(m1)); }
    if (I.aile && air) for (const s of [-1, 1]) { const bat = E.plane ? 0.12 + Math.max(0, Math.sin(t * 0.5 + a.ph) - 0.75) * Math.sin(t * 9) * 2 : Math.sin(t * 26 + a.ph) * 0.8; m2.compose(p.set(s * I.m.s * 0.3, I.m.s * 0.2, 0), q.setFromEuler(e3.set(0, 0, s * bat)), s3.set(s, 1, 1)); I.aile.setMatrixAt(n[2]++, m2.premultiply(m1)); }
  }
  for (const e in IM) { const I = IM[e], n = nb[e]; [[I.corps, n[0]], [I.patte, n[1]], [I.aile, n[2]]].forEach(([m, k]) => { if (m) { m.count = k; m.visible = k > 0; m.instanceMatrix.needsUpdate = true; } }); }
}
export { smooth };
