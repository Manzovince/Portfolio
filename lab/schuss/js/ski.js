// Physique du skieur : glisse, carres, sauts, figures, rails, chutes. Sans dépendance graphique (voir tools/sim.mjs).
import { clamp, smooth, damp, wrap, lerp } from './util.js?v=22';
import * as R from './relief.js?v=22';
import { hauteur, hSaut, normaleSol, voisins, rails, niveau, yRail } from './monde.js?v=22';
import { tube, AXE } from './freestyle.js?v=22'; import * as TR from './tremplin.js?v=22'; import { glisser, situer, entrer, coupe } from './bob.js?v=22';

import { ADM } from './adm.js?v=22';
export const PI = Math.PI; let G = 9.81;   // G : allégée en l'air par l'option admin
const PORTANCE = 0.4;   // part du poids que l'air soutient, corps couché et skis en V (grand tremplin)
const PATIN = 0.5;   // m/s gagnés par changement de côté bien rythmé, à basse vitesse
const n = { x: 0, y: 1, z: 0 }, DEG = 180 / PI;
export const GRABS = { '': 'Safety', haut: 'Mute', bas: 'Tail', gauche: 'Japan', droite: 'Lead' };
// matériel. rot : vivacité en virage ; carre : rapidité à passer d'une carre à l'autre ; grip : tenue sur neige damée ; kd : frein de l'air et de la neige damée ; poudre : le même en poudreuse
// pousse : élan sur le plat ; patin : pas de patineur ; pop : détente ; vrille : vitesse des figures. forme : largeur et longueur du modèle 3D ; c : sa couleur (sinon celle de la tenue)
// Les chronos sont réglés sur les skis polyvalents
const SKI = { rot: 1, carre: 17, grip: 1, kd: 0.0049, poudre: 0.0066, pousse: 1, patin: 1, pop: 1, vrille: 1, grabs: GRABS, forme: [1, 1] };
const SNOW = { snow: 1, rot: 0.93, carre: 11, grip: 1.12, kd: 0.0053, poudre: 0.0054, pousse: 0.75, patin: 0, pop: 1.12, vrille: 1.1, grabs: { '': 'Indy', haut: 'Nose', bas: 'Tail', gauche: 'Melon', droite: 'Mute' }, forme: [1, 1] };
// luge : on dirige en se penchant et en posant un pied, donc virages amples et peu d'accroche. geo : modèle 3D (luges.js) ; repos : à quel point on roule couché sans accélérer
const LUGE = { luge: 1, rot: 0.86, carre: 8.5, grip: 0.95, kd: 0.0049, poudre: 0.0062, pousse: 0.8, patin: 0, pop: 0.88, vrille: 0.92, grabs: { '': 'Sans les mains', haut: 'Nose', bas: 'Tail', gauche: 'Rodéo', droite: 'Étoile' }, forme: [1, 1], geo: 'lugebois', repos: 0.25 };
export const MATERIEL = {
  skis: { ...SKI, n: 'Polyvalents', d: 'À l’aise partout, sans point faible.' },
  slalom: { ...SKI, n: 'Slalom', d: 'Courts et nerveux, pour les portes serrées. Ils peinent en poudreuse.', rot: 1.12, carre: 22, grip: 1.25, kd: 0.0052, poudre: 0.0073, pousse: 1.1, pop: 0.95, vrille: 0.95, forme: [0.9, 0.9], c: '#d8402f' },
  geant: { ...SKI, n: 'Géant', d: 'Longs et stables, les plus rapides sur neige damée. Lents à tourner.', rot: 0.84, carre: 12.5, grip: 1.35, kd: 0.0042, poudre: 0.0068, pop: 0.9, vrille: 0.88, forme: [0.95, 1.1], c: '#2f7fb8' },
  large: { ...SKI, n: 'Poudreuse', d: 'Très larges, ils flottent hors piste. Moins précis sur neige damée.', rot: 0.93, carre: 12, grip: 0.85, kd: 0.0055, poudre: 0.0049, pop: 1.05, forme: [1.4, 1.06], c: '#3f9a6c' },
  libre: { ...SKI, n: 'Freestyle', d: 'Légers et souples : ils sautent haut et tournent vite en l’air.', rot: 1.03, carre: 16, grip: 0.9, kd: 0.0054, poudre: 0.0064, pop: 1.17, vrille: 1.17, forme: [1.1, 0.95], c: '#8e4f9e' },
  snow: { ...SNOW, n: 'Polyvalente', d: 'De longues courbes, à l’aise en poudreuse comme sur les sauts.' },
  park: { ...SNOW, n: 'Freestyle', d: 'Courte et souple, la meilleure pour les figures. Lente en ligne droite.', rot: 1, carre: 13, grip: 0.98, kd: 0.0057, poudre: 0.0058, pop: 1.24, vrille: 1.24, forme: [1, 0.93], c: '#e8743b' },
  alpin: { ...SNOW, n: 'Carving', d: 'Étroite et rigide : elle accroche fort et file sur neige damée.', rot: 0.84, carre: 14, grip: 1.42, kd: 0.0045, poudre: 0.0066, pop: 0.95, vrille: 0.92, forme: [0.85, 1.07], c: '#d8402f' },
  surf: { ...SNOW, n: 'Poudreuse', d: 'Large et longue, elle surfe sur la neige fraîche. Paresseuse sur piste.', rot: 0.88, carre: 9, grip: 0.98, kd: 0.0057, poudre: 0.0047, pop: 1.1, vrille: 1.02, forme: [1.14, 1.08], c: '#3f9a6c' },
  luge: { ...LUGE, n: 'Bois', d: 'La luge de toujours. Elle va partout, en larges virages.' },
  course: { ...LUGE, n: 'Course', d: 'Couché au ras de la neige, sur deux patins d’acier. Très rapide sur piste, elle s’enlise en poudreuse.', geo: 'lugecourse', repos: 0.8, rot: 0.78, carre: 9.5, grip: 1.3, kd: 0.0041, poudre: 0.0074, pop: 0.82, vrille: 0.82, c: '#2f7fb8' },
  bob: { ...LUGE, n: 'Bob', d: 'Un baquet en plastique, léger et joueur. Il flotte en poudreuse et dérape sur neige damée.', geo: 'lugebob', repos: 0.1, rot: 0.98, carre: 11, grip: 0.76, kd: 0.0058, poudre: 0.0053, pop: 1.08, vrille: 1.12, c: '#f2b632' },
  // prêté au départ de la Couleuvre à ceux qui n'ont pas de luge : absent de l'onglet Matériel
  bobsleigh: { ...LUGE, pret: 1, n: 'Bobsleigh', d: 'Prêté au départ de la piste de glace.', geo: 'bobsleigh', repos: 0.1, c: '#d8402f' },
};
// jauges de l'onglet Matériel, tirées des réglages ci-dessus
const j01 = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a)));
export const JAUGES = { 'Maniabilité': m => (j01(m.rot, 0.75, 1.15) + j01(m.carre, 6, 23)) / 2, Vitesse: m => j01(m.kd, 0.0062, 0.004), Accroche: m => j01(m.grip, 0.75, 1.45), Poudreuse: m => j01(m.poudre, 0.0076, 0.0046), Figures: m => (j01(m.pop, 0.82, 1.26) + j01(m.vrille, 0.8, 1.26)) / 2 };

export class Skieur {
  constructor(o = {}) { this.fantome = !!o.fantome; this.mat = MATERIEL[o.mat] || MATERIEL.skis; this.ev = []; this.placer(o.x || 0, o.z || 0, o.cap || 0); }
  // sin(cap), cos(cap) = direction ; cap 0 = plein sud
  placer(x, z, cap) { niveau.y = 1e9;
    this.bob = null; Object.assign(this, { x, z, y: hauteur(x, z), vx: 0, vy: 0, vz: 0, cap, etat: 'sol', arret: true, carre: 0, fl: 0, sw: false, lacet: 0, salto: 0, wy: 0, wp: 0, tair: 0, tpred: 0, libre: false, nx: false, ny: false,
      grab: null, tgrab: 0, grabs: {}, rail: null, u: 0, tchute: 0, grace: 1, sautAv: false, coyote: 9, frein: 0, schuss: 0, v: 0, sol: 1, combo: [], tcombo: 0, tsw: 0, hmax: 0, roulis: 0, tourne: 0, hors: 0, imm: 0, memo: 0, cote: 0, tcote: 9, patin: 0 });
    normaleSol(x, z, n); this.n = { ...n }; return this;
  }
  emit(t, d = {}) { this.ev.push({ t, ...d }); }
  step(dt, I) { niveau.y = this.y; this.pas(dt, I); niveau.y = 1e9; }
  pas(dt, I) { G = this.etat === 'air' && !this.fantome ? 9.81 * ADM.grav * (1 - PORTANCE * (this.plane ? this.plane.k * clamp(this.v / 22) : 0)) : 9.81;
    this.tix = Math.abs(I.x || 0) > 0.3 ? (this.tix || 0) + dt : 0; this.tiy = Math.abs(I.y || 0) > 0.35 ? (this.tiy || 0) + dt : 0;   // depuis quand la direction est tenue
    this.grace = Math.max(0, this.grace - dt); this.coyote += dt; this.memo -= dt; this.tcote += dt;
    const e = this.etat; this.v = Math.hypot(this.vx, this.vy, this.vz);
    if (this.bob) { this.surGlace(dt, I); return; }
    if (e === 'sol') this.auSol(dt, I); else if (e === 'air') this.enAir(dt, I); else if (e === 'rail') this.surRail(dt, I); else if (e === 'chute') this.enChute(dt, I);
    if (this.etat !== 'chute' && this.etat !== 'rail') this.obstacles();
    this.v = Math.hypot(this.vx, this.vy, this.vz); this.sautAv = !!I.saut;
    if (this.etat === 'sol' && this.combo.length) { this.tcombo -= dt; if (this.tcombo <= 0) this.encaisser(); }
    if (!this.fantome) this.gouttiere();
    // bord du domaine
    const m = 16, X = clamp(this.x, m, R.TAILLE - m), Z = clamp(this.z, m, R.TAILLE - m); this.hors = X !== this.x || Z !== this.z ? this.hors + dt : 0;
    if (this.hors) { this.x = X; this.z = Z; this.vx *= 0.9; this.vz *= 0.9; }
  }
  // piste de bobsleigh : dans la gouttière, la physique est celle de bob.js
  gouttiere() { const p = situer(this.x, this.z); if (!p || p.d > 2.4 || p.fin || p.t < -0.8 && p.s === 0 || p.t > 1) return; const y = p.q.y + coupe(p.l).y; if (this.y > y + 0.9 || this.y < p.q.y - 1.2) return; const v = this.vx * p.q.dx + this.vz * p.q.dz; if (p.s < 6 && v < 0.5) return; if (this.etat === 'chute') return; this.encaisser(); entrer(this, p.s, Math.max(2, v), p.l); this.emit('glace'); }
  surGlace(dt, I) { const B = this.bob; if (this.etat === 'chute') { this.tchute += dt; if (this.tchute > 1.9) { this.etat = 'sol'; this.lacet = this.salto = 0; this.emit('debout'); } }
    const fin = glisser(this, dt, I); this.v = this.arret ? 0 : B.v; this.sautAv = !!I.saut; if (fin) { this.bob = null; this.y = hauteur(this.x, this.z); this.cv = 0; if (this.etat === 'chute') this.etat = 'sol'; this.vy = 0; this.emit('sortie'); } }
  auSol(dt, I) {
    const ix = clamp(I.x || 0, -1, 1), iy = clamp(I.y || 0, -1, 1);
    normaleSol(this.x, this.z, n); const N = this.n; const kn = 1 - Math.exp(-16 * dt); N.x += (n.x - N.x) * kn; N.y += (n.y - N.y) * kn; N.z += (n.z - N.z) * kn;
    const da = R.dame(this.x, this.z), gl = R.glace(this.x, this.z);
    this.carre = damp(this.carre, ix, this.mat.carre, dt); this.frein = damp(this.frein, Math.max(0, -iy), 9, dt); this.schuss = damp(this.schuss, Math.max(0, iy), 7, dt);
    this.fl = damp(this.fl, I.saut ? 1 : 0, I.saut ? 9 : 14, dt);
    if (this.memo > 0 || I.tape) { this.memo = 0; if (!I.annule) { this.fl = Math.max(this.fl, 0.6); this.sauter(I); return; } }   // saut tactile, ou demandé juste avant de toucher le sol
    let sp = Math.hypot(this.vx, this.vy, this.vz);
    // frein d'un seul côté au tactile : les skis se mettent en travers et dérapent, sans partir en toupie
    const trav = I.cote && sp > 0.6 ? this.frein * Math.min(1, Math.abs(this.carre) * 1.5) : 0;
    // rotation des skis : vive à basse vitesse, ample à haute vitesse
    const w = this.carre * this.mat.rot * lerp(2.5, 1.18, smooth(4, 27, sp)) * (1 + this.frein * 0.45) * (gl > 0.5 ? 0.7 : 1) * (I.cote ? smooth(0.3, 2.2, sp) : 1) * (1 - trav * smooth(0.9, 1.3, -Math.sign(this.carre) * wrap(this.cap - Math.atan2(this.vx, this.vz))));
    this.cap = wrap(this.cap - w * dt); this.tourne = w;
    let fx = Math.sin(this.cap), fz = Math.cos(this.cap); const dn = fx * n.x + fz * n.z; let fy = -n.y * dn; fx -= n.x * dn; fz -= n.z * dn; const fl = 1 / Math.hypot(fx, fy, fz); fx *= fl; fy *= fl; fz *= fl;
    const sx = n.y * fz - n.z * fy, sy = n.z * fx - n.x * fz, sz = n.x * fy - n.y * fx;   // côté = n × f
    if (this.arret) {   // immobile : on pivote sur place, on repart en poussant vers l'avant
      this.vx = this.vy = this.vz = 0; this.y = hauteur(this.x, this.z);
      if (iy > 0.2 || (Math.abs(ix) > 0.75 && iy > -0.3 && (this._tq = (this._tq || 0) + dt) > 0.9)) { this.arret = false; this._tq = 0; } else { if (Math.abs(ix) < 0.3) this._tq = 0; if (this.sautAv && !I.saut && !I.annule) this.sauter(I); return; }
    }
    let vf = this.vx * fx + this.vy * fy + this.vz * fz, vs = this.vx * sx + this.vy * sy + this.vz * sz;
    const gf = -G * fy, gs = -G * sy, mu = lerp(lerp(0.075, 0.045, da), 0.012, gl) + Math.abs(this.carre) * 0.012, kd = lerp(this.mat.poudre, this.mat.kd, da) * (1 - 0.3 * this.schuss);
    // la carre retient le dérapage : la vitesse latérale est en grande partie renvoyée vers l'avant
    const grip = lerp(lerp(3.4, 5.6, da) * this.mat.grip, 0.7, gl) * (1 - 0.95 * trav), v1 = vs * Math.exp(-grip * dt), rend = Math.max(0, vs * vs - v1 * v1) * 0.84;
    vf = (vf < 0 ? -1 : 1) * Math.sqrt(vf * vf + rend); vs = v1 + gs * dt * lerp(0.16, 0.8, gl);
    vf += gf * dt; const fr = (mu * G * n.y + kd * vf * vs * 0 + kd * vf * vf) * dt; vf = Math.abs(vf) <= fr ? 0 : vf - Math.sign(vf) * fr;
    if (this.frein > 0.05) { const b = this.frein * lerp(11, 3.5, gl) * dt, l = Math.hypot(vf, vs), k = Math.max(0, l - b) / (l || 1); vf *= k; vs *= k; }
    else { // poussée de bâtons : on n'est jamais bloqué sur le plat, et on remonte doucement en canard
      const mont = Math.max(0, -gf), lim = iy > 0.2 ? (mont > 1.4 ? 2 : 6) : mont > 0.9 ? 0 : 2.6; if (vf < lim) vf += (3 * this.mat.pousse + mont * (iy > 0.2 ? 1.08 : 1)) * dt * clamp((lim - vf) * 1.4);
      this.pousse = vf < lim - 0.4 && vf > -0.5 && gf < 1.4;
    }
    if (I.coup && (this.tcoup || 0) <= 0) { this.tcoup = 0.75; this.emit('coup'); } this.tcoup = Math.max(0, (this.tcoup || 0) - dt); if (this.tcoup > 0.4) { vf += 5.5 * this.mat.pousse * dt * clamp((19 - vf) / 8); this.pousse = true; }   // coup de bâton : une poussée brève, sans effet à grande vitesse
    // pas de patineur : changer franchement de côté en rythme donne une petite poussée. Rien si on martèle, rien à grande vitesse
    if (this.mat.patin && Math.abs(ix) > 0.5 && Math.sign(ix) !== this.cote) { const T = this.tcote, k = this.cote ? smooth(0.3, 0.5, T) * (1 - smooth(1, 1.6, T)) * (1 - smooth(6, 15, vf)) : 0; this.cote = Math.sign(ix); this.tcote = 0; this.patin = vf > 0.5 ? k : 0; if (this.patin > 0.3) this.emit('coup'); }
    if (this.patin > 0 && this.tcote < 0.25 && this.frein < 0.05) { vf += this.patin * PATIN / 0.25 * dt; this.pousse = true; }
    if (!this.fantome && vf > TR.VMAX && TR.elan(this.x, this.z)) vf = damp(vf, TR.VMAX, 1.6, dt);   // les traces d'élan freinent au-delà : on s'envole à la même allure, d'où qu'on arrive
    if (this.frein > 0.05) this.pousse = false;
    if (vf < -0.3) { const a = Math.atan2(-n.x * -1, n.z); this.cap = wrap(this.cap + clamp(wrap(a - this.cap), -1, 1) * 2.6 * dt); }
    if (this.frein > 0.5 && Math.hypot(vf, vs) < 0.5) { this.arret = true; this.emit('arret'); return; }
    this.vx = fx * vf + sx * vs; this.vy = fy * vf + sy * vs; this.vz = fz * vf + sz * vs; sp = Math.hypot(this.vx, this.vy, this.vz);
    this.derape = Math.abs(vs) + this.frein * sp * 0.6; this.roulis = damp(this.roulis, clamp(this.tourne * sp / 24, -0.75, 0.75), 15, dt);
    if (this.sw) { this.tsw += dt; if (this.frein > 0.4 || this.tsw > 6) { this.sw = false; } }
    if (this.sautAv && !I.saut && !I.annule) { this.sauter(I); return; }
    if (this.levre(I)) return;
    const sautAvant = hSaut(this.x, this.z), x2 = this.x + this.vx * dt, z2 = this.z + this.vz * dt, yb = this.y + this.vy * dt - 0.5 * G * dt * dt, h2 = hauteur(x2, z2);
    let env = yb - h2 > 0.3;
    if (!env && sautAvant < 0.05) { const T = 0.24; env = this.y + this.vy * T - 0.5 * G * T * T - hauteur(this.x + this.vx * T, this.z + this.vz * T) > 0.34 + this.frein * 0.4; }
    this.x = x2; this.z = z2;
    if (env) { this.y = Math.max(yb, h2); this.vy -= G * dt; this.decoller(I, false); return; }
    // colle au sol : la vitesse suit la pente ; un choc frontal contre un mur de neige freine
    this.y = h2; normaleSol(x2, z2, n); const vn = this.vx * n.x + this.vy * n.y + this.vz * n.z; this.vx -= n.x * vn; this.vy -= n.y * vn; this.vz -= n.z * vn;
    const s2 = Math.hypot(this.vx, this.vy, this.vz); if (s2 > 0.01) { const k = lerp(1, sp / s2, clamp(1.25 - Math.abs(vn) / (sp * 0.5 + 1))); this.vx *= k; this.vy *= k; this.vz *= k; }
    this.chercherRail(I);
  }
  // half-pipe et quarts : arrivé à la lèvre avec assez d'élan, on part à la verticale et on retombe dans la courbe
  levre(I) {
    const q = this.tube = this.fantome ? null : tube(this.x, this.z); if (!q || q.k < 0.45) return false; const c = Math.sign(q.d), a = Math.abs(q.d), va = this.vx * c; if (va < 1 || a < q.T.l - 0.75 || a > q.T.l + 0.6) return false;
    const vm = Math.min(9.5, Math.hypot(va, this.vy) * 0.98); if (vm < 2.6) return false; const T = 2 * vm / G + 0.1; this.vx = -c * (a - q.T.l + 1.9) / T; this.vy = vm; this.x = AXE + c * Math.min(a, q.T.l - 0.2); this.y = Math.max(this.y, hauteur(this.x, this.z)) + 0.05;
    this.decoller(I, false); this.libre = true; this.mur = Math.atan2(-c * vm * 0.45, Math.max(2, this.vz)); this.emit('levre', { v: vm }); return true;
  }
  sauter(I) { const c = this.fl, p = (2.5 + 2.7 * c) * this.mat.pop; this.arret = false; this.vx += this.n.x * p * 0.35; this.vz += this.n.z * p * 0.35; this.vy += p; this.y += 0.05; this.decoller(I, true); }
  decoller(I, voulu) {
    if (!this.fantome) G = 9.81 * ADM.grav;
    this.etat = 'air'; this.plane = !this.fantome && TR.surTable(this.x, this.z, this.vz) ? { k: 0, m: 0, tenu: false } : null; this.mur = null; this.tair = 0; this.lacet = this.salto = this.wy = this.wp = 0; this.grab = null; this.tgrab = 0; this.grabs = {}; this.coyote = voulu ? 9 : 0; this.swDep = this.sw; this.hmax = 0; this.voulu = voulu; this.y0 = this.y; this.butY = this.butP = null; this.tprev = 0.08;
    this.ix0 = I.x || 0; this.iy0 = I.y || 0; this.nx = voulu || this.tix < 0.3; this.ny = voulu ? this.tiy < 0.3 : !this.tiy; if (voulu) this.wy = -this.tourne * 0.8;   // la rotation de la carre se prolonge en l'air
    this.tpred = this.prevoir(); this.libre = voulu || this.tpred > 0.35; this.emit('decolle', { voulu, tpred: this.tpred });
  }
  prevoir() { let x = this.x, y = this.y, z = this.z, vy = this.vy, t = 0; const d = 0.05; for (; t < 5; t += d) { x += this.vx * d; z += this.vz * d; y += vy * d - 0.5 * G * d * d; vy -= G * d; if (y <= hauteur(x, z)) break; } return t; }
  enAir(dt, I) {
    this.tair += dt; const ix = clamp(I.x || 0, -1, 1), iy = clamp(I.y || 0, -1, 1);
    const veut = this.sautAv && !I.saut && !I.annule || I.tape; if (veut && this.coyote < 0.16) { this.coyote = 9; this.vy += 2 + 2.4 * this.fl; this.tpred = this.prevoir(); this.libre = this.voulu = this.nx = true; this.emit('pop'); }
    else if (veut) this.memo = 0.12;
    this.fl = damp(this.fl, 0, 6, dt); this.carre = damp(this.carre, 0, 5, dt); this.roulis = damp(this.roulis, 0, 5, dt); this.frein = damp(this.frein, 0, 8, dt); this.schuss = damp(this.schuss, 0, 5, dt);
    this.x += this.vx * dt; this.z += this.vz * dt; this.y += this.vy * dt - 0.5 * G * dt * dt; this.vy -= G * dt; const dr = 1 - 0.012 * dt * this.v * 0.1; this.vx *= dr; this.vz *= dr;
    if ((this.tprev -= dt) < 0) { this.tprev = 0.08; this.tpred = this.tair + this.prevoir(); if (this.tpred > 0.35) this.libre = true; }   // réestimé en vol : le relief sous le saut change
    if (this.mur !== null && this.mur !== undefined) this.cap = wrap(this.cap + wrap(this.mur - this.cap) * (1 - Math.exp(-(2 + 3 / Math.max(0.4, this.tpred)) * dt)));   // le demi-tour naturel d'un mur à l'autre
    const tr = Math.max(0, this.tpred - this.tair); this.reste = tr; const h = hauteur(this.x, this.z); this.hmax = Math.max(this.hmax, this.y - h);
    // rotations : pouce droit, ou gauche. Seule une direction tenue depuis la piste sans intention de figure est ignorée, jusqu'à ce qu'elle change
    if (Math.abs(ix) < 0.3 || Math.abs(ix - this.ix0) > 0.4 || this.tair > 0.25 && this.tpred > 0.7 && Math.abs(ix) > 0.6) this.nx = true; if (Math.abs(iy) < 0.35 || Math.abs(iy - this.iy0) > 0.4) this.ny = true;
    let ry = I.rx || 0, rp = I.ry || 0; if (this.nx && Math.abs(ix) > 0.15 && Math.abs(ix) > Math.abs(ry)) ry = ix; if (this.ny && Math.abs(iy) > 0.3 && Math.abs(iy) > Math.abs(rp)) rp = iy;
    if (!this.libre) ry = rp = 0;
    this.wy = this.axe('butY', this.lacet, this.wy, Math.abs(ry) > 0.1 ? -ry * 8 * this.mat.vrille : 0, PI, tr, 0.35, dt);
    this.wp = this.axe('butP', this.salto, this.wp, Math.abs(rp) > 0.12 ? rp * 7.4 * this.mat.vrille : 0, 2 * PI, tr, 0.6, dt);
    this.lacet += this.wy * dt; this.salto += this.wp * dt;
    // grand tremplin : les deux côtés tenus couchent le skieur sur l'air. Il faut se redresser avant la réception
    const P = this.plane; if (P) { P.tenu = I.grab != null && I.grab !== false && this.tair > 0.05 && Math.abs(wrap2(this.salto, 2 * PI)) < 0.6 && Math.abs(wrap2(this.lacet, 2 * PI)) < 0.6; P.k = damp(P.k, P.tenu ? 1 : 0, P.tenu ? 5 : 7, dt); P.m = this.z > TR.LEVRE ? TR.mesure(this.x, this.y, this.z) : 0; }
    if (P && !this.mat.snow && !this.mat.luge) this.grab = null;
    else if (I.grab != null && I.grab !== false && this.tair > 0.05 && this.libre) { this.grab = I.grab; this.tgrab += dt; this.grabs[I.grab] = (this.grabs[I.grab] || 0) + dt; } else this.grab = null;
    if (this.chercherRail(I)) return;
    if (this.y <= h) { this.y = h; this.atterrir(); }
  }
  // vitesse de rotation d'un axe. Commande tenue : elle est toujours suivie, et la vitesse s'ajuste juste avant le sol pour finir aligné.
  // Commande relâchée : le skieur garde sa position s'il a le temps, puis se remet doucement dans l'axe le plus proche.
  axe(but, a, w, cmd, P, tr, fen, dt) {
    const e = wrap2(a, P); if (cmd * w < 0 && Math.abs(w) > 3 && tr < Math.abs(w) * 0.055) cmd = 0;   // inversion juste avant le sol : c'est la carre d'après, pas une figure
    if (cmd) {
      this[but] = null; if (tr > fen) return damp(w, cmd, 11, dt); const s = Math.sign(cmd), b = (Math.round((a + cmd * tr) / P) * P - a) / Math.max(tr, 0.04);
      if (b * s > 0 && b * s < 11 || Math.abs(cmd) < 4.5 && Math.abs(b) < 9) return damp(w, b, 16, dt);
      if (Math.abs(e) < 0.6) return damp(w, s * Math.max(0, 0.5 - e * s) * 5, 18, dt);   // plus le temps d'un tour : on se penche seulement
      const c = -e / Math.max(tr, 0.04); if (tr < 0.25 && Math.abs(c) < 10) return damp(w, c, 16, dt);
      return damp(w, cmd, 11, dt);
    }
    if (this[but] === null) this[but] = Math.round((a + w * 0.15) / P) * P; const r = this[but] - a;
    if (tr > Math.abs(r) / 5.5 + 0.4 && Math.abs(r) > 0.35) { this[but] = null; return damp(w, 0, 6, dt); }
    return damp(w, clamp(r / clamp(tr * 0.45, 0.09, 0.3), -8.5, 8.5), 11, dt);
  }
  atterrir() {
    normaleSol(this.x, this.z, n); this.n = { ...n }; const vn = this.vx * n.x + this.vy * n.y + this.vz * n.z, demi = Math.round(this.lacet / PI), eY = Math.abs(this.lacet - demi * PI) * DEG, eP = Math.abs(wrap2(this.salto, 2 * PI)) * DEG, choc = -vn;
    const gros = this.tair > 0.55; this.etat = 'sol'; this.arret = false; const P = this.plane; this.plane = null; const vol = P && this.z > TR.LEVRE + 6 ? { m: Math.round(TR.mesure(this.x, this.y, this.z) * 2) / 2, couche: P.k > 0.55 } : null;
    if (!ADM.inv && (gros && (eY > 70 || eP > 62) || choc > 17 || this.grab && eP > 42 || vol?.couche && choc > 7)) { this.tomber(choc > 17 ? 'choc' : 'figure'); return; }
    const limite = gros && (eY > 32 || eP > 32 || vol?.couche) || choc > 12.5, parfait = gros && !limite && eY < 13 && eP < 14 && choc < 10;
    this.vx -= n.x * vn; this.vy -= n.y * vn; this.vz -= n.z * vn; if (limite) { this.vx *= 0.7; this.vy *= 0.7; this.vz *= 0.7; }
    if (demi % 2) { this.sw = !this.sw; this.tsw = 0; }
    const hv = Math.hypot(this.vx, this.vz); if (hv > 1.5) this.cap = Math.atan2(this.vx, this.vz);
    const f = gros || demi ? this.figure(demi, limite, parfait, vol) : null; this.lacet = this.salto = 0; this.grab = null; this.fl = clamp(choc / 9); this.emit('pose', { choc, limite, parfait, gros, tair: this.tair, fig: f, vol });
  }
  figure(demi, limite, parfait, vol) {
    const tours = Math.round(this.salto / (2 * PI)), deg = Math.abs(demi) * 180, nom = []; let pts = Math.max(0, this.tair - 0.5) * 70;
    if (this.swDep && (deg || tours)) nom.push('Switch');
    if (tours) { nom.push((Math.abs(tours) > 1 ? ['', '', 'Double ', 'Triple ', 'Quadruple '][Math.min(4, Math.abs(tours))] : '') + (tours > 0 ? 'Frontflip' : 'Backflip')); pts += [0, 400, 1100, 2200, 3600][Math.min(4, Math.abs(tours))]; }
    if (deg) { nom.push(String(deg)); pts += (deg / 180) * 90 + Math.pow(deg / 360, 2) * 110; }
    if (tours && deg) pts *= 1.2; if (this.swDep) pts *= 1.2;
    let g = Object.entries(this.grabs).filter(e => e[1] > 0.22).sort((a, b) => b[1] - a[1]); if (g.length) { nom.push(g.map(e => this.mat.grabs[e[0]] || this.mat.grabs['']).join(' + ')); for (const [, t] of g) pts += 60 + t * 190; }
    if (vol) { nom.push(`${nom.length ? 'à' : 'Vol de'} ${String(vol.m).replace('.', ',')} m`); pts += vol.m * 3; }
    if (limite) pts *= 0.5; if (parfait) pts *= 1.25;
    if (!nom.length) { if (this.tair < 0.9) return null; nom.push(this.mur != null ? 'Air' : this.tair > 1.7 ? 'Grand saut' : 'Saut'); } else if (this.mur != null) nom.push('en pipe');
    return this.ajouter(nom.join(' '), Math.round(pts / 5) * 5, parfait ? 'parfait' : limite ? 'limite' : '');
  }
  ajouter(nom, pts, q = '') { const deja = this.combo.filter(c => c.nom === nom).length; const f = { nom, pts: Math.round(pts * Math.pow(0.6, deja) / 5) * 5, q }; this.combo.push(f); this.tcombo = 2.6; this.emit('figure', f); return f; }
  total() { return Math.round(this.combo.reduce((a, c) => a + c.pts, 0) * (1 + 0.25 * (this.combo.length - 1))); }
  encaisser() { if (!this.combo.length) return 0; const pts = this.total(); this.emit('combo', { pts, n: this.combo.length, fig: this.combo }); this.combo = []; return pts; }
  chercherRail(I) {
    if (this.v < 2.5 || this.fantome) return false;
    for (const r of rails) {
      const ex = this.x - r.x, ez = this.z - r.z; if (Math.abs(ex) > 20 || Math.abs(ez) > 20) continue; const u = ex * r.dx + ez * r.dz, l = -ex * r.dz + ez * r.dx; if (u < -0.5 || u > r.L - 1 || Math.abs(l) > (r.t === 'box' ? 0.95 : 0.75)) continue;
      const y = yRail(r, u); if (this.y < y - 0.25 || this.y > y + (this.etat === 'air' ? 0.35 : 0.3) || this.vy > 2.5) continue;
      const hv = Math.hypot(this.vx, this.vz); if ((this.vx * r.dx + this.vz * r.dz) / hv < 0.72) continue;
      if (!ADM.inv && this.etat === 'air' && this.tair > 0.7 && Math.abs(wrap2(this.salto, 2 * PI)) > 0.8) { this.tomber('rail'); return true; }
      if (this.etat === 'air' && this.libre && (Math.abs(this.lacet) > 2 || Math.abs(this.salto) > 4)) this.figure(Math.round(this.lacet / PI), false, false);
      if (this.etat === 'air' && Math.round(this.lacet / PI) % 2) { this.sw = !this.sw; this.tsw = 0; }
      this.etat = 'rail'; this.rail = r; this.u = Math.max(0, u); this.vr = hv; this.cap = Math.atan2(r.dx, r.dz); this.travers = 0; this.lacet = this.salto = 0; this.trail = 0; this.emit('rail', { r }); return true;
    }
    return false;
  }
  surRail(dt, I) {
    const r = this.rail; this.trail += dt; const pr = (yRail(r, this.u + 0.3) - yRail(r, this.u - 0.3)) / 0.6; this.vr += (-G * pr - 0.35) * dt; this.vr = Math.max(3, this.vr); this.u += this.vr * dt; this.fl = damp(this.fl, I.saut ? 1 : 0.25, 9, dt);
    const ix = Math.abs(I.x || 0) > Math.abs(I.rx || 0) ? I.x : I.rx || 0; this.travers = damp(this.travers, Math.abs(ix) > 0.35 ? -Math.sign(ix) : 0, 9, dt); this.lacet = this.travers * PI / 2; if (Math.abs(this.travers) > 0.7) this.tslide = (this.tslide || 0) + dt;
    const t = clamp(this.u / r.L); this.x = r.x + r.dx * this.u; this.z = r.z + r.dz * this.u; this.y = yRail(r, this.u); this.vx = r.dx * this.vr; this.vz = r.dz * this.vr; this.vy = pr * this.vr; this.carre = damp(this.carre, 0, 5, dt); this.roulis = damp(this.roulis, 0, 6, dt);
    const saute = this.sautAv && !I.saut && !I.annule || I.tape; if (this.u < r.L && !saute) return;
    const slide = (this.tslide || 0) > 0.25; this.tslide = 0; const la = this.lacet; this.ajouter((slide ? (this.mat.snow ? 'Boardslide ' : 'Slide ') : this.mat.luge ? 'Glisse ' : '50-50 ') + ({ rail: 'rail', box: 'box', tronc: 'tronc', tuyau: 'tuyau' }[r.t]) + (r.f === 'arc' ? ' arc-en-ciel' : ''), 60 + this.trail * 190 * (slide ? 1.5 : 1)); this.rail = null;
    this.vy = Math.max(this.vy, 0) + (saute ? 3.2 + 2 * this.fl : 1.4); this.y += 0.05; this.decoller(I, saute); this.lacet = la; if (!saute) this.libre = this.libre && this.tpred > 0.75;
  }
  tomber(raison) { if (this.etat === 'chute' || ADM.inv) return; this.etat = 'chute'; this.tchute = 0; this.rail = null; this.grab = this.plane = null; const p = this.combo.length ? this.total() : 0; this.combo = []; this.emit('chute', { raison, v: this.v, perdu: p }); this.cv = this.v; this.dirc = Math.atan2(this.vx, this.vz); }
  enChute(dt, I) {
    this.tchute += dt; const sp = Math.hypot(this.vx, this.vz); normaleSol(this.x, this.z, n); const a = Math.max(0, sp - (5 + sp * 0.9) * dt) / (sp || 1); this.vx = this.vx * a + n.x * G * 0.25 * dt; this.vz = this.vz * a + n.z * G * 0.25 * dt;
    this.x += this.vx * dt; this.z += this.vz * dt; const h = hauteur(this.x, this.z); this.vy -= G * dt; this.y += this.vy * dt; if (this.y < h) { this.y = h; this.vy = Math.max(0, -this.vy * 0.3); if (this.vy < 1) this.vy = 0; }
    for (const o of voisins(this.x, this.z, 3)) { if (o.bas !== undefined && (this.y < o.bas || this.y > o.y + o.h)) continue; const dx = this.x - o.x, dz = this.z - o.z, d = Math.hypot(dx, dz), m = o.r + 0.5; if (d < m) { this.x = o.x + dx / (d || 1) * m; this.z = o.z + dz / (d || 1) * m; this.vx *= 0.3; this.vz *= 0.3; } }
    const tot = 1.5 + clamp(this.cv / 25) * 0.6; if (this.tchute > tot || this.tchute > 0.7 && (I.saut && !this.sautAv || I.tape) || this.tchute > 1 && (I.y || 0) > 0.3) { normaleSol(this.x, this.z, n); this.n = { ...n }; this.vx = this.vy = this.vz = 0; this.etat = 'sol'; this.sw = false; this.arret = true; this.grace = 1.2; this.lacet = this.salto = 0; this.fl = this.frein = this.carre = 0; if (Math.hypot(n.x, n.z) > 0.05) this.cap = Math.atan2(n.x, n.z); this.y = hauteur(this.x, this.z); this.emit('debout'); }
  }
  obstacles() {
    for (const o of voisins(this.x, this.z, 4)) {
      const dx = this.x - o.x, dz = this.z - o.z, m = o.r + 0.32, d2 = dx * dx + dz * dz; if (d2 > m * m) continue; if (o.h !== undefined && this.y > o.y + o.h || o.bas !== undefined && this.y < o.bas) continue; if (o.t === 'arbre' && this.y > o.y + 6 * o.s) continue;
      const d = Math.sqrt(d2) || 0.01, nx = dx / d, nz = dz / d, v = -(this.vx * nx + this.vz * nz), sp = Math.hypot(this.vx, this.vz);
      this.x = o.x + nx * m; this.z = o.z + nz * m; if (v <= 0) continue;
      this.vx += nx * v * 1.15; this.vz += nz * v * 1.15; if (v > 5 && this.grace <= 0) { this.vx *= 0.35; this.vz *= 0.35; this.emit('choc', { o }); this.tomber('arbre'); return; }
      this.vx *= 0.8; this.vz *= 0.8; if (v > 1) this.emit('frole', { o }); if (this.etat === 'sol' && sp > 1.5 && Math.hypot(this.vx, this.vz) > 0.5) this.cap = Math.atan2(this.vx, this.vz);
    }
  }
}
const wrap2 = (a, p) => a - Math.round(a / p) * p;
