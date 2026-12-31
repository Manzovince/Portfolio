// Vol de l'avion largueur, sans affichage : au parking, roulage, montée en virage à droite, attente en rond tout en haut, puis il s'en va quand on a sauté
import { AERO } from './domaine.js?v=23'; import { surAero } from './monde.js?v=23'; import * as R from './relief.js?v=23'; import { clamp, damp, wrap, smooth } from './util.js?v=23';
const G = 9.81, VC = 38, MONTE = 10, OUEST = AERO.a + Math.PI, T = AERO.tour;
// porte : sur le flanc droit, à l'intérieur du virage. Repère de l'avion : x vers sa gauche, y vers le haut, z vers le nez ; origine au sol sous les roues
export const PORTE = [-0.72, 1.05, -0.5], GARDE = 0;
export class Avion {
  constructor() { this.garer(); }
  garer() { const [x, z] = surAero(...AERO.avion); Object.assign(this, { ph: 'gare', x, z, y: R.sol(x, z), cap: Math.atan2(-Math.cos(AERO.a), Math.sin(AERO.a)), v: 0, vy: 0, roul: 0, tang: 0, gaz: 0, t: 0, w: 0 }); }
  partir() { const [x, z] = surAero(AERO.l / 2 - 8, 0); Object.assign(this, { ph: 'roule', x, z, y: R.sol(x, z), cap: OUEST, v: 0, vy: 0, roul: 0, tang: 0, gaz: 0.4, t: 0, w: 0 }); }
  // en haut, déjà sur son cercle ; a : où sur le cercle
  enHaut(a = 2.2, y = AERO.haut) { Object.assign(this, { ph: 'vole', x: T.x + Math.sin(a) * T.r, z: T.z + Math.cos(a) * T.r, y, v: VC, vy: 0, tang: 0, gaz: 0.6, t: 99, w: -VC / T.r }); this.cap = this.tangente(); this.roul = Math.atan(VC * VC / T.r / G); }
  tangente() { const ex = T.x - this.x, ez = T.z - this.z, l = Math.hypot(ex, ez) || 1; return wrap(Math.atan2(ez / l, -ex / l) - clamp((l - T.r) / 160, -1.2, 1.2)); }
  quitter() { this.ph = 'part'; this.t = 0; }
  pas(dt) { for (let n = Math.max(1, Math.ceil(dt / 0.05)), k = 0; k < n; k++) this.un(dt / n); }
  un(dt) {
    if (this.ph === 'gare') { this.gaz = Math.max(0, this.gaz - dt); return; } this.t += dt; const sol = R.sol(this.x, this.z), h = this.y - sol;
    if (this.ph === 'roule') { this.gaz = Math.min(1, this.gaz + dt * 0.5); this.v += 4.4 * this.gaz * dt; this.y = sol; this.tang = damp(this.tang, clamp((R.sol(this.x + Math.sin(this.cap) * 3, this.z + Math.cos(this.cap) * 3) - sol) / 3, -0.1, 0.1) + smooth(24, 29, this.v) * 0.12, 4, dt); if (this.v > 29) this.ph = 'vole'; }
    else { this.v = damp(this.v, VC, 0.35, dt); const reste = AERO.haut - this.y, but = this.ph === 'part' ? -3 : clamp(reste / 5, -2, MONTE); this.vy = damp(this.vy, but, 0.7, dt); this.y += this.vy * dt; this.gaz = damp(this.gaz, but > 4 ? 1 : 0.6, 0.6, dt);
      const w = this.ph === 'part' ? 0 : h < 45 && this.t < 30 ? 0 : clamp(wrap(this.tangente() - this.cap) * 0.9 - VC / T.r * smooth(500, 380, Math.hypot(this.x - T.x, this.z - T.z)), -0.21, 0.21); this.w = damp(this.w, w, 1.1, dt); this.cap = wrap(this.cap + this.w * dt); this.roul = Math.atan(-this.w * this.v / G); this.tang = damp(this.tang, Math.atan2(this.vy, this.v) * 0.75 + 0.02, 1.6, dt); if (this.ph === 'part' && this.t > 45) { this.garer(); return; } }
    this.x += Math.sin(this.cap) * this.v * dt; this.z += Math.cos(this.cap) * this.v * dt;
  }
  // un point de l'avion dans le monde (même ordre de rotations que le dessin : cap, tangage, roulis)
  point(px, py, pz) { const cr = Math.cos(this.roul), sr = Math.sin(this.roul), ct = Math.cos(this.tang), st = Math.sin(this.tang), sc = Math.sin(this.cap), cc = Math.cos(this.cap), x = px * cr - py * sr, y0 = px * sr + py * cr, y = y0 * ct + pz * st, z = pz * ct - y0 * st; return [this.x + x * cc + z * sc, this.y + y, this.z - x * sc + z * cc]; }
}
