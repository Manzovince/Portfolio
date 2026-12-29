// Skieurs : un squelette calculé à la main, des pièces instanciées partagées par tout le monde (joueur et figurants)
import { THREE, V, col, teinte, fusion, facettes, boite, tube, loft } from './geo.js?v=17';
import { scene, lam } from './gl.js?v=17';
import { clamp, lerp, smooth, damp, wrap } from './util.js?v=17';

const cyl = (r0, r1, c, s = 7) => teinte(new THREE.CylinderGeometry(r1, r0, 1, s).translate(0, 0.5, 0), c), ico = (x, y, z, c, d = 1) => teinte(new THREE.IcosahedronGeometry(1, d).scale(x, y, z), c);
const GEO = {
  torse: () => { const g = loft([{ z: 0, w: 0.17, h: 0.12, y: 0 }, { z: 0.12, w: 0.2, h: 0.14, y: 0 }, { z: 0.34, w: 0.24, h: 0.155, y: 0.01 }, { z: 0.48, w: 0.215, h: 0.13, y: 0 }, { z: 0.55, w: 0.09, h: 0.08, y: 0 }], 8, '#ffffff'); return fusion([g.rotateX(-Math.PI / 2), boite(0.4, 0.05, 0.27, '#d9d4c8', 0, 0.03, 0)]); },   // l'axe z du loft devient la verticale
  bassin: () => ico(0.19, 0.15, 0.15, '#ffffff'),
  tete: () => fusion([ico(0.125, 0.145, 0.135, '#e8b792', 2), boite(0.215, 0.085, 0.06, '#20262e', 0, 0.02, 0.105), boite(0.185, 0.06, 0.02, '#f0a63a', 0, 0.02, 0.138), boite(0.268, 0.045, 0.24, '#20262e', 0, 0.02, -0.01)].map(facettes)),
  bonnet: () => fusion([teinte(new THREE.SphereGeometry(0.152, 10, 5, 0, 6.2832, 0, 1.45).scale(1, 1.08, 1).translate(0, 0.055, -0.008), '#ffffff'), teinte(new THREE.CylinderGeometry(0.158, 0.158, 0.06, 10).translate(0, 0.07, -0.008), '#d8d8d8'), ico(0.062, 0.062, 0.062, '#fffaf0', 0).translate(0, 0.25, -0.01)]),
  bras: () => cyl(0.066, 0.055, '#ffffff'), gant: () => ico(0.062, 0.062, 0.07, '#ffffff', 1), cuisse: () => cyl(0.098, 0.076, '#ffffff'), tibia: () => cyl(0.075, 0.085, '#ffffff'),
  botte: () => fusion([boite(0.12, 0.2, 0.17, '#ffffff', 0, 0.1, -0.01), boite(0.12, 0.09, 0.3, '#ffffff', 0, 0.045, 0.05), boite(0.13, 0.03, 0.06, '#e8e4da', 0, 0.12, 0.08)]),
  ski: () => { const P = [], n = 9; for (let i = 0; i < n; i++) { const u = i / (n - 1), z0 = lerp(-0.82, 0.92, u), z1 = lerp(-0.82, 0.92, (i + 1) / (n - 1)); if (i === n - 1) break; const up = z => z > 0.62 ? Math.pow((z - 0.62) / 0.3, 1.7) * 0.15 : z < -0.72 ? 0.02 : 0, w = z => z > 0.8 ? 0.075 : 0.105; const a = V(0, up(z0), z0), b = V(0, up(z1), z1), L = a.distanceTo(b); P.push(boite(w((z0 + z1) / 2), 0.026, L * 1.04, i % 4 === 1 ? '#f5f1e6' : '#ffffff', 0, (a.y + b.y) / 2 + 0.015, (z0 + z1) / 2, 0, -Math.atan2(b.y - a.y, z1 - z0))); } return fusion(P); },
  baton: () => fusion([teinte(new THREE.CylinderGeometry(0.012, 0.012, 1.12, 5).translate(0, -0.46, 0), '#c9ced4'), teinte(new THREE.CylinderGeometry(0.02, 0.02, 0.14, 5).translate(0, 0.04, 0), '#20262e'), teinte(new THREE.CylinderGeometry(0.055, 0.055, 0.014, 8).translate(0, -0.93, 0), '#20262e')]),
  sac: () => fusion([boite(0.26, 0.34, 0.13, '#ffffff', 0, 0, 0), boite(0.2, 0.13, 0.05, '#e0ddd4', 0, -0.05, -0.08)]),
};
const MAXS = 46, P = {}, nb = {}, PAR = { torse: 1, bassin: 1, tete: 1, bonnet: 1, bras: 4, gant: 2, cuisse: 2, tibia: 2, botte: 2, ski: 2, baton: 2, sac: 1 };
export function creerPersos() { const mat = lam({}, { depot: 1 }); for (const k in GEO) { const g = GEO[k](), m = new THREE.InstancedMesh(g, mat, MAXS * PAR[k]); g.setAttribute('aDep', m.dep = new THREE.InstancedBufferAttribute(new Float32Array(MAXS * PAR[k] * 2), 2)); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXS * PAR[k] * 3), 3); scene.add(m); P[k] = m; nb[k] = 0; } }
export const debut = () => { for (const k in nb) nb[k] = 0; };
export const finir = () => { for (const k in P) { P[k].count = nb[k]; P[k].instanceMatrix.needsUpdate = true; P[k].instanceColor.needsUpdate = P[k].dep.needsUpdate = true; } };
const ROOT = new THREE.Matrix4(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), un = V(1, 1, 1), eu = new THREE.Euler(), YY = V(0, 1, 0), tv = V(), sv = V(1, 1, 1);
// neige accrochée après une chute (A.neige, de 0 à 0,6) : moins sur le visage et les skis, rien sur les bâtons
let depot = 0; const PRISE = { tete: 0.5, ski: 0.75, baton: 0 };
function met(k, m, c) { const i = nb[k]++; if (i >= P[k].instanceMatrix.count) return; P[k].setMatrixAt(i, m4.multiplyMatrices(ROOT, m)); P[k].instanceColor.setXYZ(i, c.r, c.g, c.b); P[k].dep.setXY(i, depot * (PRISE[k] ?? 1), 0); }
const mm = new THREE.Matrix4(); const os = (k, a, b, c) => { tv.copy(b).sub(a); const L = tv.length(); q.setFromUnitVectors(YY, tv.divideScalar(L || 1)); met(k, mm.compose(a, q, sv.set(1, L, 1)), c); }, pose = (k, p, rx, ry, rz, c) => met(k, mm.compose(p, q.setFromEuler(eu.set(rx, ry, rz, 'YXZ')), un), c);
function coude(a, b, l1, l2, vers) { const d = b.clone().sub(a); let L = d.length(); const mx = l1 + l2 - 0.005; if (L > mx) { b.copy(a).addScaledVector(d.normalize(), mx); L = mx; d.multiplyScalar(L); } const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), u = d.normalize(), n = vers.clone().addScaledVector(u, -vers.dot(u)).normalize(); return a.clone().addScaledVector(u, x).addScaledVector(n, h); }
const BL = col('#ffffff'), GANT = col('#2a3038'), BOTTE = col('#39424c');
export const TENUES = [['#d8402f', '#23405c', '#f2b632', '#f2b632', '#23405c'], ['#2f7fb8', '#39424c', '#f0ede2', '#d8402f', null], ['#f2b632', '#4a3b52', '#2f7fb8', '#2a3038', null], ['#3f9a6c', '#2f3b46', '#d8402f', '#f0ede2', '#7a4a34'], ['#8e4f9e', '#e8e4da', '#f2b632', '#3f9a6c', null], ['#e8743b', '#28536e', '#e8e4da', '#28536e', '#c9382c'], ['#f0ede2', '#b3423a', '#23405c', '#b3423a', null], ['#24506e', '#c98a2e', '#c9382c', '#e8e4da', '#3c3f45'], ['#eef4fa', '#c9d8e8', '#7f9fc0', '#8fb0cf', '#e9f0f7'], ['#f4f8fd', '#eef3fa', '#20242b', '#e87722', '#c9342a']].map(t => t.map(c => c && col(c)));
const f3 = V(), r3 = V(), u3 = V(), bas = new THREE.Matrix4();
// S : état du skieur (voir ski.js) ; A : { tenue, anim (mémoire), t, ech }
export function dessiner(S, A, dt, t) {
  depot = A.neige || 0; const a = A.a || (A.a = { fl: 0, br: 0, tk: 0, g: 0, sk: 0, air: 0, tom: 0, tr: 0 }), T = A.tenue, air = S.etat === 'air', chute = S.etat === 'chute', rail = S.etat === 'rail', assis = !!S.assis, hs = Math.hypot(S.vx, S.vz);
  a.fl = damp(a.fl, chute ? 0.7 : S.grab ? 0.95 : air ? (S.libre ? 0.34 + 0.58 * smooth(1, 5, Math.max(Math.abs(S.wp), Math.abs(S.wy) * 0.6)) : 0.28) : rail ? 0.45 : clamp(0.16 + S.fl * 0.72 + S.schuss * 0.42 + Math.min(0.2, hs * 0.008) + S.frein * 0.2), 13, dt); a.tk = damp(a.tk, air || chute || rail ? 0 : S.schuss * smooth(5, 12, S.v), 7, dt); a.g = damp(a.g, S.grab ? 1 : 0, 14, dt); a.br = damp(a.br, air ? 0 : S.frein * smooth(0.5, 5, hs), 9, dt); a.sk = damp(a.sk, S.pousse ? 1 : 0, 8, dt); a.air = damp(a.air, air ? 1 : 0, 9, dt); a.lisse = a.lisse || V(0, 1, 0);
  // repère : normale du sol + cap, puis salto et vrille autour du centre de gravité
  u3.set(S.n.x, S.n.y, S.n.z); if (air || assis) u3.lerp(YY, assis ? 1 : 0.55).normalize(); a.lisse.lerp(u3, 1 - Math.exp(-14 * dt)).normalize(); u3.copy(a.lisse); f3.set(Math.sin(S.cap), 0, Math.cos(S.cap)); f3.addScaledVector(u3, -f3.dot(u3)).normalize(); r3.crossVectors(u3, f3); bas.makeBasis(r3, u3, f3); q2.setFromRotationMatrix(bas);
  const cg = 0.82; let tum = 0; if (chute) { a.tom += dt * (4 + S.cv * 0.35) * Math.max(0, 1 - S.tchute / 1.5); tum = a.tom; } else a.tom = 0;
  const e = A.ech || 1.12, sw = S.sw ? Math.PI : 0; 
  // réception : la physique remet la vrille à zéro, le corps repart de l'orientation qu'il a vraiment (sinon il refait un demi-tour)
  if ((a.et0 === 'air' || a.et0 === 'rail') && (S.etat === 'sol' || S.etat === 'rail') && a.et0 !== S.etat) { a.sal = wrap(a.sal0 || 0); a.sw = sw + wrap((a.sw || 0) + a.lac0 + a.cap0 - S.cap - (S.lacet || 0) - sw); }
  if (a.sw === undefined || S.arret || a.et0 === 'chute' && S.etat !== 'chute') a.sw = sw; a.et0 = S.etat; a.sal = chute || S.arret ? 0 : damp(a.sal || 0, 0, 10, dt); a.sal0 = S.salto || 0; a.lac0 = S.lacet || 0; a.cap0 = S.cap; a.sw = damp(a.sw, sw, 9, dt); a.lacetVu = S.cap + a.lac0 + a.sw;
  const hock = a.br * 1.15 * (S.carre < 0 ? -1 : 1); const lev = chute ? 0.35 - cg * 0.6 * smooth(0, 0.4, S.tchute) + 0.35 : 0;
  q.setFromEuler(eu.set((S.salto || 0) + a.sal + tum, 0, chute ? tum * 0.4 : 0)); q2.multiply(q); q.setFromAxisAngle(YY, (S.lacet || 0) + a.sw - hock); q2.multiply(q);
  tv.set(0, cg, 0).multiplyScalar(e); const piv = V(S.x, S.y + 0.04, S.z).addScaledVector(u3, cg * e + lev), c2 = V(0, -cg * e, 0).applyQuaternion(q2); ROOT.compose(piv.add(c2), q2, sv.set(e, e, e));
  const debout = S.pied || S.musher; const ro = clamp((S.roulis || 0) * (S.sw ? -1 : 1), -0.8, 0.8), k = a.fl, wd = 0.15 + a.air * 0.03, hy = assis ? 0.62 : debout ? 1.0 - 0.05 * (S.marche || 0) - (S.musher ? 0.09 + 0.05 * Math.sin(t * 6) * Math.min(1, S.v * 0.1) + S.frein * 0.12 : 0) : lerp(0.9, 0.42, k), hx = ro * -0.62 * (1 - a.br * 0.7), hz = assis ? -0.25 : -0.12 * k - 0.05 * a.tk, hip = V(hx, hy - Math.abs(ro) * 0.12, hz), av = assis ? -0.05 : debout ? 0.05 + 0.1 * (S.marche || 0) + (S.musher ? 0.24 : 0) : 0.2 + k * 0.55 + a.tk * 0.5 - a.br * 0.15 + a.sk * 0.25 * (0.5 + 0.5 * Math.sin(t * 7));
  const tilt = ro * -0.35, ep = V(Math.sin(-tilt) * -0.52 * -1, Math.cos(av) * 0.5, Math.sin(av) * 0.5), tors = q.setFromEuler(eu.set(av, S.carre * -0.25, tilt, 'YXZ')).clone(), at = (x, y, z) => V(x, y, z).applyQuaternion(tors).add(hip);
  met('bassin', mm.compose(hip, tors, un), T[1]); met('torse', mm.compose(at(0, 0.03, 0), tors, un), T[0]); if (T[4]) met('sac', mm.compose(at(0, 0.33, -0.2), tors, un), T[4]);
  const cou = at(0, 0.7, 0.03), qt = q.setFromEuler(eu.set(av * 0.25 + (S.salto ? 0.25 : 0), S.carre * -0.5, tilt * 0.3, 'YXZ')).clone(); met('tete', mm.compose(cou, qt, un), BL); met('bonnet', mm.compose(cou, qt, un), T[2]);
  const pas = a.sk * Math.sin(t * 7), W = a.w || (a.w = { '': 0, haut: 0, bas: 0, gauche: 0, droite: 0 }); for (const c in W) W[c] = damp(W[c], S.grab === c ? 1 : 0, 13, dt);
  for (const s of [-1, 1]) {
    const tuck = a.air * k * 0.32 * (S.etat === 'air' ? 1 : 0), dz = a.sk * 0; let sx = s * wd, sy = tuck, sz = dz, ry = 0, rx = 0; const rz = ro * -0.85;   // les deux skis basculent sur la même carre
    if (assis) { sy = 0.02 + Math.sin(t * 1.4 + s) * 0.02; sz = 0.22; rx = 0.12; } sz -= s * 0.12 * W.droite; ry = s * -0.22 * W.haut; rx += 0.45 * W.gauche - 0.35 * W.bas; if (chute) { ry = s * 0.5; sy += 0.12 * s; rx = s * 0.4; } if (a.br > 0.02) { sz += s * 0.05; }
    if (debout) { const f = S.pas + (s > 0 ? 0 : Math.PI), k = S.marche || 0; if (S.musher) { sx = s * 0.21; sy = 0.05; sz = -0.02 * s; } else { sx = s * 0.11 + (S.glisse ? s * 0.09 * Math.max(0, Math.sin(f)) : 0); sz = Math.sin(f) * 0.36 * k; sy = Math.max(0, Math.cos(f)) * (S.glisse ? 0.05 : 0.13) * k; rx = -Math.sin(f) * 0.35 * k; } ry = s * 0.12; }
    const pied = V(sx, sy + 0.02, sz); if (!debout) pose('ski', pied, rx, ry, rz, T[3]); pose('botte', pied.clone().add(V(0, 0.04, 0)), rx, ry, rz, BOTTE);
    const chev = pied.clone().add(V(-rz * 0.16, 0.2, 0.02)), han = V(hip.x + s * 0.09, hip.y - 0.03, hip.z), gen = coude(han, chev, 0.44, 0.44, V(s * 0.15 - ro * 0.3, 0.1, 1)); os('cuisse', han, gen, T[1]); os('tibia', gen, chev, T[1]);
    const ep = at(s * 0.21, 0.47, 0); let m; const w = a.air * (1 - a.g);
    if (assis) m = at(s * 0.2, 0.12, 0.36); else { m = at(s * lerp(0.36, 0.12, a.tk), lerp(0.12, 0.22, a.tk), lerp(0.36, 0.44, a.tk)); m.lerp(at(s * (0.56 + 0.1 * Math.sin(t * 5 + s)), 0.42 + 0.14 * Math.sin(t * 6 + s * 2) * w, 0.16), w * 0.8); if (rail) m.lerp(at(s * 0.62, 0.46, 0.05), 0.85); m.y += Math.abs(ro) * (s * ro > 0 ? 0.12 : -0.1); m.lerp(at(s * 0.3, 0.3 - 0.35 * (0.5 - 0.5 * Math.sin(t * 7)), 0.42 - 0.5 * (0.5 - 0.5 * Math.sin(t * 7))), a.sk); }
    { let k = 0; const g = V(0, 0, 0), plus = (c, x, y, z) => { const w = W[c]; if (w > 0.01) { g.x += x * w; g.y += y * w; g.z += z * w; k += w; } };
      if (s > 0) { plus('haut', -s * 0.05, sy + 0.12, sz + 0.34); plus('gauche', sx * 1.5, sy + 0.1, sz + 0.2); } else { plus('', sx * 1.6, sy + 0.14, sz - 0.02); plus('bas', sx * 1.2, sy + 0.16, sz - 0.6); plus('droite', sx, sy + 0.1, sz + 0.4); }
      if (k) m.lerp(g.multiplyScalar(1 / k), Math.min(1, k)); }
    if (debout) { const f = Math.sin(S.pas + (s > 0 ? Math.PI : 0)) * (S.marche || 0); if (S.musher) m = V(s * 0.2, 0.98, 0.33); else { m = at(s * 0.3, 0.02 + Math.abs(f) * 0.04, 0.1 + f * 0.24); if (S.geste === 'boire') m = s > 0 ? at(0.1, lerp(0.34, 0.6, smooth(0.2, 0.8, Math.sin(t * 0.9))), 0.3) : at(-0.24, 0.12, 0.2); if (S.geste === 'salut' && s > 0) m = at(0.38 + Math.sin(t * 7) * 0.09, 0.92, 0.12); if (S.geste === 'ailes') m = at(s * 0.62, 0.42, 0.08); } }
    if (chute) m = at(s * 0.6, 0.5 + 0.2 * Math.sin(tum * 2 + s), 0.1);
    const cd = coude(ep, m, 0.29, 0.29, V(s * 0.8, -0.5, -0.6)); os('bras', ep, cd, T[0]); os('bras', cd, m, T[0]); met('gant', mm.compose(m, tors, un), GANT);
    const plante = a.sk * (0.5 + 0.5 * Math.sin(t * 7)); if (!debout && (!chute || S.tchute < 0.3)) pose('baton', m, assis ? 0.9 : lerp(lerp(0.85, 1.35, a.tk), 0.25, plante) + a.air * 0.25, s * 0.12, s * -0.15 * a.air, BL);
  }
}
export const CHOIX = TENUES.length; export { smooth };
export { P as pools };
