// Heure du jour et temps qu'il fait : images-clés de lumière d'été, puis assombries, voilées ou noyées selon la météo. La pluie mouille le sol, qui sèche ensuite.
import { THREE } from './geo.js?v=1'; import { sun, hemi, sunDir, U, G } from './gl.js?v=1'; import { clamp, lerp, smooth, damp } from './util.js?v=1'; import { PL, lum } from './effets.js?v=1'; import { fenetres } from './decor.js?v=1'; import { MET } from './course.js?v=1';
const J = [ // h, soleil (couleur, force), ciel de l'hémisphère (couleur, force), zénith, horizon, brume, densité, exposition, teinte des ombres / hautes lumières
  { h: 0, sc: '#9db4ff', si: 0.6, hc: '#5f78b4', hi: 0.62, z: '#0a1330', o: '#22345e', b: '#1b2a4e', d: 0.001, e: 1.14, to: [0, 0.01, 0.05], th: [0, 0, 0.03], n: 1 },
  { h: 5, sc: '#9db4ff', si: 0.4, hc: '#5f74ac', hi: 0.62, z: '#121d42', o: '#43507e', b: '#303c64', d: 0.0011, e: 1.14, to: [0, 0.01, 0.05], th: [0.01, 0, 0.02], n: 1 },
  { h: 6.2, sc: '#ff9c64', si: 1.3, hc: '#8a94cc', hi: 0.88, z: '#5270b0', o: '#f4b994', b: '#c0a8b4', d: 0.0012, e: 1.06, to: [0, -0.01, 0.045], th: [0.05, 0.01, -0.02], n: 0.45 },
  { h: 8, sc: '#ffd9a6', si: 2.7, hc: '#a4c0ea', hi: 1.0, z: '#4584cc', o: '#dbe4e6', b: '#c6d6de', d: 0.0006, e: 1.04, to: [-0.012, 0.004, 0.035], th: [0.035, 0.018, -0.02], n: 0 },
  { h: 12.5, sc: '#fff2d6', si: 3.2, hc: '#a8c8f4', hi: 1.05, z: '#2f78cc', o: '#c4def2', b: '#b8d2e6', d: 0.00042, e: 1.0, to: [-0.012, 0.006, 0.03], th: [0.02, 0.014, -0.006], n: 0 },
  { h: 17, sc: '#ffe0aa', si: 3.0, hc: '#a2c0ec', hi: 1.02, z: '#3a7cc4', o: '#d8e2e2', b: '#c8d6da', d: 0.0005, e: 1.02, to: [-0.01, 0, 0.035], th: [0.04, 0.022, -0.024], n: 0 },
  { h: 19.4, sc: '#ffb060', si: 2.8, hc: '#98a4dc', hi: 0.94, z: '#4e72b6', o: '#f8cb90', b: '#dcbc9e', d: 0.0007, e: 1.0, to: [0, -0.01, 0.05], th: [0.065, 0.022, -0.04], n: 0.05 },
  { h: 20.7, sc: '#ff704a', si: 1.4, hc: '#8084cc', hi: 0.85, z: '#3f4d94', o: '#f09a7c', b: '#a288a4', d: 0.001, e: 1.08, to: [0.01, -0.01, 0.06], th: [0.06, 0.01, -0.02], n: 0.5 },
  { h: 21.9, sc: '#9db4ff', si: 0.35, hc: '#6476b0', hi: 0.68, z: '#141f48', o: '#4c4f80', b: '#343c66', d: 0.0011, e: 1.14, to: [0, 0.01, 0.05], th: [0.01, 0, 0.02], n: 1 },
  { h: 24, sc: '#9db4ff', si: 0.6, hc: '#5f78b4', hi: 0.62, z: '#0a1330', o: '#22345e', b: '#1b2a4e', d: 0.001, e: 1.14, to: [0, 0.01, 0.05], th: [0, 0, 0.03], n: 1 },
]; for (const k of J) for (const c of ['sc', 'hc', 'z', 'o', 'b']) k[c] = new THREE.Color(k[c]);
export const TEMPS = { // couv : ciel couvert, pluie, brume, nappe : mer de nuages (altitude, force), foudre
  clair: { n: 'Grand soleil', couv: 0, pluie: 0, brume: 0, nuage: 0.16, vent: 0.4, nappe: 0, foudre: 0 }, voile: { n: 'Éclaircies', couv: 0.22, pluie: 0, brume: 0.03, nuage: 0.45, vent: 0.7, nappe: 0, foudre: 0 },
  averse: { n: 'Averse', couv: 0.75, pluie: 0.6, brume: 0.28, nuage: 0, vent: 1, nappe: 0, foudre: 0 }, orage: { n: 'Orage', couv: 1, pluie: 1, brume: 0.5, nuage: 0, vent: 2.2, nappe: 0, foudre: 1 },
  nappe: { n: 'Mer de nuages', couv: 0.05, pluie: 0, brume: 0.04, nuage: 0.05, vent: 0.3, nappe: 1, foudre: 0 }, brume: { n: 'Brouillard', couv: 0.5, pluie: 0, brume: 1.05, nuage: 0, vent: 0.2, nappe: 0, foudre: 0 } };
const K = ['couv', 'pluie', 'brume', 'nuage', 'vent', 'nappe', 'foudre'];
export const ciel = { heure: 9.4, duree: 26, type: 'clair', auto: true, defile: true, reste: 170, w: { ...TEMPS.clair }, nuit: 0, mouille: 0, eclair: 0, tE: 6, tonnerre: null, base: 99 };   // duree : minutes réelles pour 24 h ; base : altitude du coureur, la mer de nuages reste dessous
const SUITE = { clair: ['voile', 'voile', 'clair', 'averse'], voile: ['clair', 'clair', 'averse', 'orage'], averse: ['voile', 'orage', 'brume', 'clair'], orage: ['averse', 'voile'], nappe: ['clair', 'clair', 'voile'], brume: ['voile', 'nappe', 'clair'] };
const c = {}, col = () => new THREE.Color(); for (const k of ['sc', 'hc', 'z', 'o', 'b']) c[k] = col(); const gris = col(), A0 = 5.5, A1 = 21.3;
export function changerTemps(t, brusque) { ciel.type = t; ciel.reste = (t === 'averse' || t === 'orage' || t === 'brume' ? 70 : 140) + Math.random() * 110; if (brusque) { for (const k of K) ciel.w[k] = TEMPS[t][k]; ciel.mouille = TEMPS[t].pluie ? 0.85 : 0; } }
export function majCiel(dt) {
  if (ciel.defile) ciel.heure = (ciel.heure + dt * 24 / (ciel.duree * 60) * (ciel.heure > 22 || ciel.heure < 4.8 ? 2 : 1)) % 24;
  if (ciel.auto && (ciel.reste -= dt) < 0) { const L = SUITE[ciel.type]; changerTemps(ciel.heure > 4 && ciel.heure < 8 && Math.random() < 0.4 ? 'nappe' : L[Math.random() * L.length | 0]); }
  const w = ciel.w, T = TEMPS[ciel.type]; for (const k of K) w[k] = damp(w[k], T[k], k === 'pluie' && w.couv < 0.45 && T.pluie ? 0.05 : 0.2, dt); const h = ciel.heure; let i = 0; while (J[i + 1].h < h) i++; const A = J[i], B = J[i + 1], t = smooth(0, 1, (h - A.h) / (B.h - A.h)), L = k => lerp(A[k], B[k], t); for (const k in c) c[k].copy(A[k]).lerp(B[k], t);
  // soleil haut en été, au sud à midi ; la lune prend le relais
  const jour = h > A0 && h < A1, nuitD = 24 - A1 + A0; let az, el; if (jour) { const s = (h - A0) / (A1 - A0); az = lerp(2.0, -2.0, s); el = 0.03 + Math.sin(Math.PI * s) * 1.04; } else { const s = ((h - A1 + 24) % 24) / nuitD; az = lerp(1.2, -1.2, s); el = 0.3 + Math.sin(Math.PI * s) * 0.5; }
  sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)); const fond = jour ? smooth(0, 0.6, Math.min(h - A0, A1 - h)) : smooth(0, 0.5, Math.min((h - A1 + 24) % 24, (A0 - h + 24) % 24));
  const o = w.couv, br = w.brume, g = (x, k, m = 1) => { const l = (x.r * 0.3 + x.g * 0.59 + x.b * 0.11) * m; x.lerp(gris.setRGB(l * 0.96, l, l * 1.05), k); };
  g(c.z, o * 0.88, 1.35); g(c.o, o * 0.82, 0.8); g(c.b, o * 0.8, 0.84); g(c.hc, o * 0.6, 1.0); c.z.lerp(c.o, o * 0.5);
  // foudre : deux ou trois éclats brefs, le tonnerre suit
  ciel.eclair = Math.max(0, ciel.eclair - dt * 5); if (w.foudre > 0.5 && (ciel.tE -= dt) < 0) { ciel.tE = 5 + Math.random() * 11; ciel.eclair = 1; ciel.re = 0.12 + Math.random() * 0.1; ciel.tonnerre?.(0.4 + Math.random() * 2.6); } if (ciel.re > 0 && (ciel.re -= dt) <= 0) ciel.eclair = 0.8;
  const ec = ciel.eclair * ciel.eclair; sun.color.copy(c.sc); sun.intensity = L('si') * fond * (1 - o * 0.85) * (1 - Math.min(br, 1) * 0.35); hemi.color.copy(c.hc); hemi.groundColor.copy(c.hc).lerp(gris.set('#7f8f4e'), 0.55); hemi.intensity = L('hi') * 1.38 * (1 + o * 0.24) + ec * 2.6;
  const n = ciel.nuit = L('n'); U.uNuit.value = clamp(Math.max(n, o * 0.5 - 0.15)); fenetres.emissiveIntensity = 1.9 * smooth(0.1, 0.6, Math.max(n, o * 0.5)); U.uNuage.value = w.nuage * (1 - n); U.uVent.value = 0.5 + w.vent; U.uSoleil.value.copy(sunDir); U.uSoleilC.value.copy(c.sc).multiplyScalar(sun.intensity * 0.5); U.uCiel.value.copy(c.hc).multiplyScalar(hemi.intensity * 0.55);
  ciel.mouille = clamp(ciel.mouille + dt * (w.pluie > 0.15 ? w.pluie / 38 : -1 / (o > 0.5 ? 320 : 190))); U.uMouille.value = smooth(0, 1, ciel.mouille); MET.mouille = ciel.mouille; U.uPluie.value = w.pluie;
  G.sunC.value.copy(c.sc).multiplyScalar(jour ? fond * (1 - o * 0.92) * 1.15 : 0); G.zenith.value.copy(c.z).multiplyScalar(0.95 + ec); G.horizon.value.copy(c.o).multiplyScalar(0.95 + ec); G.brume.value.copy(c.b).multiplyScalar(0.9 + ec * 0.6); G.brumeD.value = L('d') + br * 0.0058 + o * 0.0005; G.nuages.value = clamp(0.16 + w.nuage * 0.7 + o * 0.8); G.etoiles.value = n * (1 - o); if (!jour) G.lune.value.copy(sunDir); else G.lune.value.set(0, -1, 0);
  G.nappeY.value = Math.min(62 + Math.sin(U.uT.value * 0.03) * 6, ciel.base - 12); G.nappeA.value = w.nappe * 1.5;
  G.expo.value = L('e') * 0.97; const v = k => A[k].map((a, j) => lerp(a, B[k][j], t)); G.tOmb.value.set(...v('to')); G.tHaut.value.set(...v('th')).multiplyScalar(1 - o * 0.7); G.sat.value = 1.02 - o * 0.16; G.contraste.value = 1.01 - o * 0.06; G.bloom.value = lerp(0.22, 0.8, n); G.trait.value = 0.55 * (1 - Math.min(1, br) * 0.5);
  lum.value.copy(c.hc).multiplyScalar(hemi.intensity * 0.42).add(gris.copy(c.sc).multiplyScalar(sun.intensity * 0.2)); PL.uA.value = w.pluie; if (PL.mesh) PL.mesh.visible = w.pluie > 0.03; PL.uV.value.set(1 + w.vent * 2.2, 0.5 + w.vent);
}
export const libelle = () => TEMPS[ciel.type].n + (ciel.mouille > 0.35 && !TEMPS[ciel.type].pluie ? ', sol mouillé' : ''); export const heureTexte = () => { const h = ciel.heure | 0, m = (ciel.heure % 1) * 60 | 0; return `${h} h ${String(m - m % 10).padStart(2, '0')}`; };
