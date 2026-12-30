// Constructeurs de géométries (cartes de feuillage, sapins, rochers, animaux par sections) — repris et allégés de Lisière
import { V, GB, teinte, fusion, boite, tube, toile, carte, col, Rn, rnd, graine } from './formes.js?v=21'; export { rnd, graine, Rn, col, V, GB, teinte, fusion, facettes, boite, tube, toile, loft } from './formes.js?v=21';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, noise, clamp, lerp, smooth } from './util.js?v=21';


export const aiguilles = toile(128, 128, (g, w) => { const r = mulberry32(51); g.lineCap = 'round';
  for (let k = 0; k < 11; k++) { const a = k / 11 * 6.283 + r() * 0.5, L = 38 + r() * 22, x0 = w / 2, v = 150 + r() * 100 | 0; g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, x0); g.lineTo(x0 + Math.cos(a) * L, x0 + Math.sin(a) * L); g.stroke(); g.lineWidth = 3.4;
    for (let t = 5; t < L; t += 4) { const X = x0 + Math.cos(a) * t, Y = x0 + Math.sin(a) * t, n = 13 * (1 - t / L * 0.45); for (const s of [-1, 1]) { g.beginPath(); g.moveTo(X, Y); g.lineTo(X + Math.cos(a + s * 0.9) * n, Y + Math.sin(a + s * 0.9) * n); g.stroke(); } } } });
// sapin enneigé : étages de cartes tombantes ; q = niveau de détail (0 près … 2 loin)
export function sapin(graineV, q, o = {}) {
  graine(900 + graineV * 13); const gb = new GB(), H = (o.H || Rn(8.4, 11.5)), larg = (o.l || 1.0) * Rn(0.92, 1.1), charge = o.neige ?? 0.55, tiers = [15, 10, 6][q] + (o.t || 0), dk = col(o.c0 || '#0f231c'), md = col(o.c1 || '#1f3f30'), lt = col(o.c2 || '#456a4e'), nv = col('#e9eff7');
  for (let k = 0; k < tiers; k++) { const f = k / (tiers - 1), y = 1.1 + f * (H - 1.2), rad = (2.05 * Math.pow(1 - f, 0.92) * (0.86 + 0.2 * ((k % 2) ? 1 : 0.4)) + 0.16) * larg, n = Math.max(3, Math.round(([6, 3.4, 2][q] + rad * [11, 6, 3.2][q])));
    for (let i = 0; i < n; i++) { const a = i / n * 6.283 + k * 2.4 + Rn(-0.3, 0.3), rr = rad * Math.sqrt(Rn(q === 2 ? 0.3 : 0.16, 1)), p = V(Math.cos(a) * rr, y + Rn(-0.14, 0.1) - rr * 0.42, Math.sin(a) * rr), nr = V(Math.cos(a) * 0.62, 0.78, Math.sin(a) * 0.62).normalize(), cn = V(Math.cos(a) * 0.5 + Rn(-.2, .2), 1, Math.sin(a) * 0.5 + Rn(-.2, .2)).normalize();
      const t = 0.1 + 0.45 * (rr / rad) + 0.22 * f + Rn(-0.1, 0.1); let c = t < 0.5 ? dk.clone().lerp(md, t * 2) : md.clone().lerp(lt, clamp((t - 0.5) * 2)); if (rr / rad > 0.4 && rnd() < charge + f * 0.2) c.lerp(nv, Rn(0.55, 0.92)); carte(gb, p, cn, nr, [0.72, 1.0, 1.45][q] * Rn(0.85, 1.2), c); } }
  const f = gb.build(), tr = teinte(new THREE.CylinderGeometry(0.05, 0.27, H * 0.92, q ? 4 : 7, 1, true).translate(0, H * 0.46 - 0.35, 0), '#4a3a30'); return { f, tr, H };
}
export function melezeNu(g0) {   // mélèze d'hiver / arbre sec : branches fines, un peu de neige
  graine(500 + g0); const P = [], H = Rn(8, 10); P.push(tube(V(0, -0.4, 0), V(Rn(-.2, .2), H, Rn(-.2, .2)), 0.24, 0.03, '#6b5546', 6));
  for (let i = 0; i < 26; i++) { const f = i / 26, y = 1.6 + f * (H - 2), a = i * 2.4, L = (1.9 * (1 - f) + 0.25) * Rn(0.8, 1.15), b = V(Math.cos(a) * L, y + L * 0.12, Math.sin(a) * L); P.push(tube(V(0, y, 0), b, 0.05 * (1 - f) + 0.02, 0.01, '#7a6350', 3)); P.push(boite(0.05, 0.035, L * 0.8, '#e9eff7', Math.cos(a) * L * 0.5, y + L * 0.06 + 0.05, Math.sin(a) * L * 0.5, -a + Math.PI / 2)); }
  return fusion(P);
}
// rocher : réunion de lobes, fissurée puis taillée par des plans de fracture ; pied enterré, creux sombres, arêtes usées plus claires
export function rocher(g0, forme, detail = 7) {
  graine(300 + g0 * 7); let g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g); const pos = g.attributes.position, I = g.index.array, n = pos.count, o = Rn(0, 100), S = { bloc: [1.12, 0.84, 1], dalle: [1.5, 0.52, 1.15], aiguille: [0.82, 1.5, 0.76] }[forme];
  const ru = () => { const z = Rn(-1, 1), a = Rn(0, 6.283), s = Math.sqrt(1 - z * z); return V(s * Math.cos(a), z, s * Math.sin(a)); }, lobes = [[V(), 1]]; for (let k = 0, m = 1 + (rnd() * 2 | 0); k < m; k++) { const d = ru(); d.y = Math.abs(d.y) * 0.4; lobes.push([d.normalize().multiplyScalar(Rn(0.3, 0.5)), Rn(0.55, 0.78)]); }
  const cuts = [], ob = ru(); ob.y = Math.abs(ob.y) + 0.4; ob.normalize(); for (let k = 0; k < 11; k++) { const v = ru(); if (v.y < -0.2) v.y *= -0.4; if (k < 3) v.lerp(ob, 0.5); cuts.push([v.normalize(), Rn(0.58, 0.84)]); }   // quelques plans parallèles au litage
  const plan = new Int8Array(n).fill(-1), fis = new Float32Array(n), p = V();
  for (let i = 0; i < n; i++) { const d = V().fromBufferAttribute(pos, i).normalize(); let r = 0.3; for (const [c, R] of lobes) { const b = d.dot(c), q = b * b - c.lengthSq() + R * R; if (q > 0) r = Math.max(r, b + Math.sqrt(q)); }
    const nz = 0.13 * noise(d.x * 1.5 + o, d.y * 1.5 + d.z) + 0.07 * noise(d.y * 2.7 - d.x, d.z * 2.7 + o) + 0.03 * noise(d.z * 6 + d.y, d.x * 6 - o); fis[i] = 1 - smooth(0, 0.07, Math.abs(noise(d.x * 3 + d.z * 1.7 + o, d.y * 3.3 - o))); p.copy(d).multiplyScalar(r * (1 + nz));
    let be = 0.03; cuts.forEach(([v, c], k) => { const e = p.dot(v) - c; if (e > 0) { p.addScaledVector(v, -e); if (e > be) { be = e; plan[i] = k; } } }); const lit = p.dot(ob) * 7 + noise(d.x * 2, d.z * 2 + o) * 0.6; p.multiplyScalar(1 - fis[i] * 0.05 - 0.022 * smooth(0.75, 1, Math.sin(lit) * 0.5 + 0.5)); pos.setXYZ(i, p.x * S[0], p.y * S[1], p.z * S[2]); }
  g.computeVertexNormals(); const N = g.attributes.normal, acc = new Float32Array(n * 3), nb = new Uint16Array(n), bord = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (plan[i] >= 0) { const v = cuts[plan[i]][0]; p.set(v.x / S[0], v.y / S[1], v.z / S[2]).normalize(); const q = V().fromBufferAttribute(N, i).lerp(p, 0.96).normalize(); N.setXYZ(i, q.x, q.y, q.z); }
  for (let t = 0; t < I.length; t += 3) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (a !== b) { const u = I[t + a], v = I[t + b]; if (plan[u] !== plan[v]) bord[u] = 1; acc[u * 3] += pos.getX(v); acc[u * 3 + 1] += pos.getY(v); acc[u * 3 + 2] += pos.getZ(v); nb[u]++; }
  const C = new Float32Array(n * 3), base = col(['#8f8983', '#837f7e', '#978d82'][g0 % 3]), froid = base.clone().lerp(col('#6d7683'), 0.4), dk = col('#3b383d'), lich = [col('#b9b48c'), col('#a98f4c'), col('#97a08c')], c = new THREE.Color();
  for (let i = 0; i < n; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ny = N.getY(i), cv = clamp(((acc[i * 3] / nb[i] - x) * N.getX(i) + (acc[i * 3 + 1] / nb[i] - y) * ny + (acc[i * 3 + 2] / nb[i] - z) * N.getZ(i)) * 7 * detail / 3);
    c.copy(froid).lerp(base, clamp(ny * 0.8 + 0.4)).multiplyScalar(0.9 + 0.2 * noise(x * 1.3 + o, z * 1.3 + y)).lerp(dk, clamp(0.42 - (y / S[1]) * 0.75) * 0.7).multiplyScalar((1 - cv * 0.5 - fis[i] * 0.34) * (noise((x * ob.x + y * ob.y + z * ob.z) * 6 + o, x * 0.4) > 0.25 ? 0.88 : 1)); if (bord[i] && plan[i] >= 0 && cv < 0.2) c.multiplyScalar(1.16);
    const li = noise(x * 4.3 - o, z * 4.3 + y * 2); if (li > 0.3 && cv < 0.4) c.lerp(lich[Math.floor(li * 9) % 3], smooth(0.3, 0.42, li) * 0.45); C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); return g;
}
export { THREE, mergeGeometries, lerp };
