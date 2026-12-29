// Heure du jour et temps qu'il fait : images-clés de lumière d'hiver, puis assombries, voilées ou noyées selon la météo
import { THREE } from './geo.js?v=15'; import { sun, hemi, sunDir, U, G, scene } from './gl.js?v=15'; import { clamp, lerp, smooth, damp } from './util.js?v=15'; import { FL, lum } from './effets.js?v=15'; import { fenetres } from './decor.js?v=15';
const J = [ // h, soleil (couleur, force), ciel de l'hémisphère (couleur, force), zénith, horizon, brume, densité, exposition, teinte des ombres / hautes lumières
  { h: 0, sc: '#9db4ff', si: 0.62, hc: '#5f78b4', hi: 0.6, z: '#0a1330', o: '#22345e', b: '#1b2a4e', d: 0.0011, e: 1.12, to: [0, 0.01, 0.05], th: [0, 0, 0.03], n: 1 },
  { h: 6.6, sc: '#9db4ff', si: 0.4, hc: '#5f74ac', hi: 0.6, z: '#121d42', o: '#43507e', b: '#303c64', d: 0.0012, e: 1.12, to: [0, 0.01, 0.05], th: [0.01, 0, 0.02], n: 1 },
  { h: 7.7, sc: '#ff9a6a', si: 1.1, hc: '#8294d6', hi: 0.86, z: '#4a65a8', o: '#f0b49a', b: '#b9a5bd', d: 0.0011, e: 1.06, to: [0.0, -0.01, 0.05], th: [0.05, 0.01, -0.02], n: 0.45 },
  { h: 9.2, sc: '#ffe2c0', si: 2.9, hc: '#a2c0f0', hi: 1.02, z: '#3f7cc8', o: '#cfe0ef', b: '#c3d5ea', d: 0.00045, e: 1.06, to: [-0.015, 0.005, 0.05], th: [0.022, 0.014, 0.0], n: 0 },
  { h: 12, sc: '#fff4e4', si: 3.3, hc: '#a6c8f6', hi: 1.08, z: '#2f74cc', o: '#c6dff5', b: '#bcd6f0', d: 0.00036, e: 1.02, to: [-0.02, 0.005, 0.045], th: [0.012, 0.014, 0.012], n: 0 },
  { h: 15, sc: '#ffe4b8', si: 2.95, hc: '#a0c0f0', hi: 1.04, z: '#3a78c6', o: '#d6e2ea', b: '#c6d6e6', d: 0.0004, e: 1.03, to: [-0.015, 0, 0.05], th: [0.035, 0.02, -0.02], n: 0 },
  { h: 16.8, sc: '#ffae62', si: 2.9, hc: '#8ea2e2', hi: 0.95, z: '#4a6cb4', o: '#f5c794', b: '#d9b9a6', d: 0.00055, e: 1.0, to: [0, -0.01, 0.06], th: [0.06, 0.02, -0.035], n: 0.06 },
  { h: 17.9, sc: '#ff6f4c', si: 1.35, hc: '#7a80cc', hi: 0.85, z: '#3b4a90', o: '#ee9a80', b: '#9c86a8', d: 0.001, e: 1.08, to: [0.01, -0.01, 0.06], th: [0.06, 0.01, -0.02], n: 0.5 },
  { h: 19, sc: '#9db4ff', si: 0.35, hc: '#6476b0', hi: 0.66, z: '#141f48', o: '#4c4f80', b: '#343c66', d: 0.0012, e: 1.12, to: [0, 0.01, 0.05], th: [0.01, 0, 0.02], n: 1 },
  { h: 24, sc: '#9db4ff', si: 0.62, hc: '#5f78b4', hi: 0.6, z: '#0a1330', o: '#22345e', b: '#1b2a4e', d: 0.0011, e: 1.12, to: [0, 0.01, 0.05], th: [0, 0, 0.03], n: 1 },
]; const cJ = {}; for (const k of J) for (const c of ['sc', 'hc', 'z', 'o', 'b']) k[c] = new THREE.Color(k[c]);
export const TEMPS = { // couv : ciel couvert, neige : flocons, brume, nappe : mer de nuages (altitude, force)
  clair: { n: 'Grand soleil', i: 'soleil', couv: 0, neige: 0, brume: 0, nuage: 0.12, vent: 0.4, nappe: 0 }, voile: { n: 'Éclaircies', i: 'voile', couv: 0.25, neige: 0, brume: 0.03, nuage: 0.42, vent: 0.7, nappe: 0 },
  neige: { n: 'Il neige', i: 'neige', couv: 0.8, neige: 0.65, brume: 0.42, nuage: 0, vent: 0.8, nappe: 0 }, tempete: { n: 'Tempête', i: 'tempete', couv: 1, neige: 1, brume: 0.95, nuage: 0, vent: 2.6, nappe: 0 },
  nappe: { n: 'Mer de nuages', i: 'nappe', couv: 0.05, neige: 0, brume: 0.04, nuage: 0.05, vent: 0.3, nappe: 1 }, brouillard: { n: 'Brouillard', i: 'brume', couv: 0.6, neige: 0.04, brume: 1.25, nuage: 0, vent: 0.2, nappe: 0 } };
const K = ['couv', 'neige', 'brume', 'nuage', 'vent', 'nappe'];
export const ciel = { heure: 10.2, duree: 24, type: 'clair', auto: true, defile: true, reste: 150, w: { ...TEMPS.clair }, nuit: 0, acc: 0.35 };   // duree : minutes réelles pour 24 h
const SUITE = { clair: ['voile', 'voile', 'nappe', 'neige'], voile: ['clair', 'neige', 'neige', 'nappe'], neige: ['voile', 'tempete', 'brouillard', 'clair'], tempete: ['neige', 'neige'], nappe: ['clair', 'clair', 'voile'], brouillard: ['voile', 'nappe', 'neige'] };
const c = {}, col = () => new THREE.Color(); for (const k of ['sc', 'hc', 'z', 'o', 'b']) c[k] = col(); const gris = col(), lune = new THREE.Vector3();
export function changerTemps(t, brusque) { ciel.type = t; ciel.reste = 110 + Math.random() * 130; if (brusque) for (const k of K) ciel.w[k] = TEMPS[t][k]; }
export function majCiel(dt, y = 0) {
  if (ciel.defile) ciel.heure = (ciel.heure + dt * 24 / (ciel.duree * 60) * (ciel.heure > 19.2 || ciel.heure < 6 ? 1.8 : 1)) % 24;
  if (ciel.auto && (ciel.reste -= dt) < 0) { const L = SUITE[ciel.type]; changerTemps(L[Math.random() * L.length | 0]); }
  const w = ciel.w, T = TEMPS[ciel.type]; for (const k of K) w[k] = damp(w[k], T[k], 0.16, dt); const h = ciel.heure; let i = 0; while (J[i + 1].h < h) i++; const A = J[i], B = J[i + 1], t = smooth(0, 1, (h - A.h) / (B.h - A.h)), L = k => lerp(A[k], B[k], t); for (const k in c) c[k].copy(A[k]).lerp(B[k], t);
  // soleil au sud à midi, bas en hiver ; la lune prend le relais
  const jour = h > 7.05 && h < 18.35; let az, el; if (jour) { const s = (h - 7.05) / 11.3; az = lerp(1.65, -1.65, s); el = 0.045 + Math.sin(Math.PI * s) * 0.62; } else { const s = ((h - 18.35 + 24) % 24) / 12.7; az = lerp(1.2, -1.2, s); el = 0.3 + Math.sin(Math.PI * s) * 0.5; }
  sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)); const fond = jour ? smooth(0, 0.05, Math.min(h - 7.05, 18.35 - h) / 11.3 * 1.4) : smooth(0, 0.04, Math.min((h - 18.35 + 24) % 24, (7.05 - h + 24) % 24) / 12.7);
  const o = w.couv, br = w.brume, lm = (x) => x.r * 0.3 + x.g * 0.59 + x.b * 0.11, g = (x, k, m = 1) => { const l = lm(x) * m; x.lerp(gris.setRGB(l * 0.96, l, l * 1.06), k); };
  g(c.z, o * 0.85, 1.7); g(c.o, o * 0.8, 0.96); g(c.b, o * 0.8, 1); g(c.hc, o * 0.6, 1.05); c.z.lerp(c.o, o * 0.55);
  sun.color.copy(c.sc); sun.intensity = L('si') * fond * (1 - o * 0.82) * (1 - Math.min(br, 1) * 0.35); hemi.color.copy(c.hc); hemi.groundColor.copy(c.b).lerp(c.hc, 0.4); hemi.intensity = L('hi') * (1 + o * 0.42);
  const n = ciel.nuit = L('n'); U.uNuit.value = clamp(Math.max(n, o * 0.55 - 0.15)); fenetres.emissiveIntensity = 1.9 * smooth(0.1, 0.6, Math.max(n, o * 0.5)); U.uNuage.value = w.nuage * (1 - n); U.uVent.value = 0.5 + w.vent; U.uSoleil.value.copy(sunDir); U.uSoleilC.value.copy(c.sc).multiplyScalar(sun.intensity * 0.5); U.uCiel.value.copy(c.hc).multiplyScalar(hemi.intensity * 0.55);
  ciel.acc = clamp(ciel.acc + dt * (w.neige > 0.3 ? 1 / 70 : -1 / 260), 0.3, 1); U.uNeige.value = ciel.acc;
  G.sunC.value.copy(c.sc).multiplyScalar(jour ? fond * (1 - o * 0.92) * 1.15 : 0); G.zenith.value.copy(c.z).multiplyScalar(0.95); G.horizon.value.copy(c.o).multiplyScalar(0.95); G.brume.value.copy(c.b).multiplyScalar(0.9); G.brumeD.value = L('d') + br * 0.0062 + o * 0.0006; G.nuages.value = clamp(0.12 + w.nuage * 0.7 + o * 0.8); G.etoiles.value = n * (1 - o); lune.copy(sunDir); if (!jour) G.lune.value.copy(lune); else G.lune.value.set(0, -1, 0);
  G.nappeY.value = 118 + Math.sin(U.uT.value * 0.03) * 8; G.nappeA.value = w.nappe * 1.5; G.expo.value = L('e'); const v = (k) => A[k].map((a, j) => lerp(a, B[k][j], t)); G.tOmb.value.set(...v('to')); G.tHaut.value.set(...v('th')).multiplyScalar(1 - o * 0.7); G.sat.value = 1.1 - o * 0.2; G.contraste.value = 1.06 - o * 0.08; G.bloom.value = lerp(0.28, 0.85, n); G.trait.value = 0.55 * (1 - Math.min(1, br) * 0.5);
  lum.value.copy(c.hc).multiplyScalar(hemi.intensity * 0.42).add(gris.copy(c.sc).multiplyScalar(sun.intensity * 0.17)); FL.uA.value = w.neige; if (FL.mesh) FL.mesh.visible = w.neige > 0.01; FL.uV.value.set(1.2 + w.vent * 2.4, 0.5 + w.vent);
}
export const libelle = () => TEMPS[ciel.type].n; export const heureTexte = () => { const h = ciel.heure | 0, m = (ciel.heure % 1) * 60 | 0; return `${h} h ${String(m - m % 10).padStart(2, '0')}`; };
