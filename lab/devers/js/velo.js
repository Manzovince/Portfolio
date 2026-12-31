// Physique du VTT : roule, appuis, pompage, sauts, figures, passerelles, chutes. Sans dépendance graphique (voir tools/sim.mjs).
import { clamp, smooth, damp, wrap, lerp } from './util.js?v=23'; import * as R from './relief.js?v=23'; import { hauteur, hSaut, normaleSol, voisins, rails, proche, yRail } from './monde.js?v=23'; import { tube, AXE, PAROI, surParoi, courbeParoi, base } from './freestyle.js?v=23'; import { ADM } from './adm.js?v=23';
export const PI = Math.PI, TAU = 2 * PI, MET = { mouille: 0 }; let G = 9.81; const n = { x: 0, y: 1, z: 0 }, DEG = 180 / PI;
// ped : pédalage, air : résistance, grip : adhérence, susp : encaisse, rot : rotations en l'air, pop : détente
export const VELOS = {
  enduro: { n: 'Enduro', d: 'À l’aise partout : grimpe, descend, saute.', ped: 1, air: 1, grip: 1, susp: 1, rot: 1, pop: 1 },
  descente: { n: 'Descente', d: 'Colle au sol et avale les pierres. Lourd à pédaler et à faire tourner.', ped: 0.72, air: 0.9, grip: 1.14, susp: 1.5, rot: 0.8, pop: 0.88 },
  dirt: { n: 'Dirt', d: 'Léger et vif pour les figures. Secoue dans les pierres, glisse plus vite.', ped: 1.08, air: 1, grip: 0.9, susp: 0.7, rot: 1.28, pop: 1.2 },
  // route : ne va vite que sur le goudron ; hors de la chaussée les pneus fins glissent et tout secoue
  route: { n: 'Route', d: 'File sur le goudron, penché sur le guidon. À éviter sur les sentiers : pneus fins et aucun amorti.', ped: 1.15, air: 0.72, grip: 1.12, susp: 0.5, rot: 0.75, pop: 0.7, route: 1 } };
export const FIGS = { '': 'No-hander', haut: 'Superman', bas: 'No-foot can', gauche: 'Tailwhip', droite: 'Barspin' };
const wrap2 = (a, p) => a - Math.round(a / p) * p, MULT = ['', '', 'Double ', 'Triple ', 'Quadruple '];

export class Pilote {
  constructor(o = {}) { this.ia = !!o.ia; this.ev = []; this.velo = VELOS[o.velo] || VELOS.enduro; this.force = 1; this.placer(o.x || 0, o.z || 0, o.cap || 0); }
  // sin(cap), cos(cap) = direction ; cap 0 = plein sud
  placer(x, z, cap) {
    Object.assign(this, { x, z, y: hauteur(x, z), vx: 0, vy: 0, vz: 0, cap, etat: 'sol', arret: true, carre: 0, fl: 0, lacet: 0, salto: 0, wy: 0, wp: 0, tw: 0, bs: 0, tair: 0, tpred: 0, reste: 0, libre: false, nx: false, ny: false, grab: null, tgrab: 0, grabs: {}, rail: null, u: 0, tchute: 0, grace: 1, sautAv: false, tsaut: 0, coyote: 9, frein: 0, schuss: 0, v: 0,
      combo: [], tcombo: 0, hmax: 0, roulis: 0, tourne: 0, hors: 0, derape: 0, equil: 1, fen: 0, serie: 0, tserie: 0, tpompe: 0, imp: 0, pompeOk: 0, sent: 1, rug: 0, prof: 0, pedale: 0, elan: 0, tflux: 0, roue: this.roue || 0, tix: 0, tiy: 0, tcoup: 0, memo: 0 }); normaleSol(x, z, n); this.n = { ...n }; return this;
  }
  emit(t, d = {}) { this.ev.push({ t, ...d }); }
  step(dt, I) {
    G = this.etat === 'air' && !this.ia ? 9.81 * ADM.grav : 9.81; this.tix = Math.abs(I.x || 0) > 0.3 ? this.tix + dt : 0; this.tiy = Math.abs(I.y || 0) > 0.35 ? this.tiy + dt : 0; this.tsaut = I.saut ? this.tsaut + dt : this.tsaut;
    this.grace = Math.max(0, this.grace - dt); this.coyote += dt; const e = this.etat; this.v = Math.hypot(this.vx, this.vy, this.vz); if ((this.tserie -= dt) < 0) this.serie = 0; this.tpompe -= dt; this.memo -= dt; this.pompeOk = Math.max(0, this.pompeOk - dt);
    if (e === 'sol') this.auSol(dt, I); else if (e === 'air') this.enAir(dt, I); else if (e === 'rail') this.surRail(dt, I); else if (e === 'paroi') this.enParoi(dt, I); else this.enChute(dt, I); if (this.etat === 'sol' || this.etat === 'air') this.obstacles();
    this.v = Math.hypot(this.vx, this.vy, this.vz); if (I.saut && !this.sautAv) this.tsaut = 0; this.sautAv = !!I.saut; if (this.etat !== 'chute') this.roue += (this.etat === 'air' ? this.v * 0.7 : this.v) * dt / 0.36;
    if (this.etat === 'sol' && this.combo.length) { this.tcombo -= dt; if (this.tcombo <= 0) this.encaisser(); }
    const m = 14, X = clamp(this.x, m, R.TAILLE - m), Z = clamp(this.z, m, R.TAILLE - m); this.hors = X !== this.x || Z !== this.z ? this.hors + dt : 0; if (this.hors) { this.x = X; this.z = Z; this.vx *= 0.9; this.vz *= 0.9; }
  }
  auSol(dt, I) {
    const V = this.velo, ix = clamp(I.x || 0, -1, 1), iy = clamp(I.y || 0, -1, 1); normaleSol(this.x, this.z, n); const N = this.n, kn = 1 - Math.exp(-15 * dt); N.x += (n.x - N.x) * kn; N.y += (n.y - N.y) * kn; N.z += (n.z - N.z) * kn;
    const hs0 = hSaut(this.x, this.z), se = this.sent = hs0 > 0.02 ? 1 : R.sentier(this.x, this.z), ru = this.rug = hs0 > 0.02 ? 0 : R.rugosite(this.x, this.z), pr = this.prof = hs0 > 0.1 ? 0 : Math.max(0, R.eau(this.x, this.z)), mo = MET.mouille, go = this.gou = hs0 > 0.02 ? 0 : R.route(this.x, this.z), ro = V.route ? go : 0, mal = V.route ? 1 - go : 0;   // go : goudron ; ro : vélo de route à sa place, mal : vélo de route dans la terre
    this.carre = damp(this.carre, ix, 8, dt); this.frein = damp(this.frein, Math.max(0, -iy), 9, dt); this.schuss = damp(this.schuss, Math.max(0, iy), 7, dt); this.fl = damp(this.fl, I.saut ? 1 : 0, I.saut ? 9 : 14, dt); let sp = Math.hypot(this.vx, this.vy, this.vz);
    // élan : tant qu'on reste appuyé, la poussée et la vitesse possible augmentent ; tourner le garde, lâcher le laisse retomber, freiner ou déraper le casse
    const pousse = iy > 0.2; this.elan = clamp(this.elan + (pousse ? iy * (1 - 0.6 * Math.abs(this.carre)) / 6 : Math.abs(ix) > 0.2 ? -0.06 : -0.28) * dt - this.frein * 1.6 * dt - smooth(2.5, 6, Math.abs(this.derape) / 1.6) * 0.5 * dt); const el = this.elan;
    // direction : vive à basse vitesse ; quand le pneu glisse trop, le vélo élargit au lieu de partir en toupie
    const fx0 = Math.sin(this.cap), fz0 = Math.cos(this.cap), gl = sp > 2 ? Math.abs(wrap(Math.atan2(this.vx, this.vz) - this.cap)) : 0, w = this.carre * lerp(2.7, 0.92, smooth(3, 20, sp)) * (1 + this.frein * 0.4) * clamp(1.35 - gl * 2.6, 0.15, 1); this.cap = wrap(this.cap - w * dt); this.tourne = w;
    let fx = Math.sin(this.cap), fz = Math.cos(this.cap); const dn = fx * n.x + fz * n.z; let fy = -n.y * dn; fx -= n.x * dn; fz -= n.z * dn; const fl = 1 / Math.hypot(fx, fy, fz); fx *= fl; fy *= fl; fz *= fl; const sx = n.y * fz - n.z * fy, sy = n.z * fx - n.x * fz, sz = n.x * fy - n.y * fx;   // côté = n × f
    const presse = I.pompe || I.saut && !this.sautAv;
    if (this.arret) { // pied à terre : on pivote sur place, on repart en pédalant
      this.vx = this.vy = this.vz = 0; this.y = hauteur(this.x, this.z); this.derape = 0; this.fen = 0; if (iy > 0.2 || Math.abs(ix) > 0.75 && iy > -0.3 && (this._tq = (this._tq || 0) + dt) > 0.9) { this.arret = false; this._tq = 0; } else { if (Math.abs(ix) < 0.3) this._tq = 0; if (this.sautAv && !I.saut && !I.annule) this.sauter(); return; } }
    let vf = this.vx * fx + this.vy * fy + this.vz * fz, vs = this.vx * sx + this.vy * sy + this.vz * sz; const gf = -G * fy, sw = Math.sign(-w) || 1;
    // adhérence : le virage relevé (sol penché vers l'intérieur) l'augmente, le dévers la retire
    const inc = clamp((n.x * Math.sin(this.cap + sw * PI / 2) + n.z * Math.cos(this.cap + sw * PI / 2)), -0.6, 0.7), dem = Math.abs(w) * sp, mu = lerp(0.74, 1.08, se) * (1 + 0.3 * el * se) * V.grip * (1 - 0.34 * mal) * (1 - 0.32 * mo) * (1 - 0.25 * this.frein * Math.min(1, Math.abs(this.carre) * 2)); this.releve = inc;
    const amax = Math.max(1.6, mu * (G * n.y + dem * Math.max(0, inc)) + G * inc * 0.9), v1 = Math.sign(vs) * Math.max(0, Math.abs(vs) - (amax + 2.6) * dt); vf = (vf < 0 ? -1 : 1) * Math.sqrt(vf * vf + (vs * vs - v1 * v1) * 0.965); vs = v1; if (Math.abs(vs) > 0.4) vf -= Math.sign(vf) * Math.min(Math.abs(vf), Math.abs(vs) * 0.9 * dt);
    const roul = lerp(lerp(0.05, 0.015, se), 0.006, ro) + mal * 0.016 + mo * 0.011 + ru * 0.022 / V.susp + (pr > 0.02 ? 0.07 + pr * 0.5 : 0), kd = lerp(0.0125, 0.0071, se) * V.air * (1 - 0.32 * (this.abri || 0)) * (1 - 0.13 * this.schuss) * (1 - 0.3 * el); vf += gf * dt; const fr = (roul * G * n.y + kd * vf * vf) * dt; vf = Math.abs(vf) <= fr ? 0 : vf - Math.sign(vf) * fr;
    if (this.frein > 0.05) { const b = this.frein * lerp(5.6, 8.4, se) * (1 - 0.3 * mo) * dt, l = Math.hypot(vf, vs), k = Math.max(0, l - b) / (l || 1); vf *= k; vs *= k; this.pedale = 0; }
    else { // pédalage : puissance limitée, on n'est jamais bloqué
      const P = pousse ? (7.8 + 24 * el) * V.ped * (1 - 0.42 * ro) * this.force * (1 - 0.6 * Math.abs(this.carre)) : 0, a = P ? Math.min(2.9, P / Math.max(1.5, vf)) * clamp((15.5 + 7.5 * el + 4.5 * ro - 4 * mal - vf) / 3) : vf < 2.6 && gf < 1 ? 2.4 : 0; vf += a * dt; if (iy > 0.2 && vf < 1.6 && gf < 0) vf = Math.min(1.6, vf + (1.2 - gf) * dt); this.pedale = damp(this.pedale, a > 0.05 ? 1 : 0, 8, dt); }
    if (I.coup && this.tcoup <= 0) { this.tcoup = 0.8; this.emit('coup'); } this.tcoup = Math.max(0, this.tcoup - dt); if (this.tcoup > 0.35) vf += 2.6 * V.ped * dt * clamp((13 - vf) / 5);
    // pompage : appuyer dans le dos d'une bosse, ou dans l'appui d'un virage relevé, relance le vélo ; à contretemps il freine
    let db = 0; if (sp > 2.5) { const e = 0.5, X = this.x + this.vx / sp * e, Z = this.z + this.vz / sp * e; db = (R.bosse(X, Z) + hSaut(X, Z) - R.bosse(this.x, this.z) - hs0) / e; } const fb = sp > 3 && db > -1.2 ? clamp((-db - 0.05) / 0.13) : 0, fv = sp > 4 && dem > 3.4 ? clamp((inc - 0.12) / 0.16) : 0; this.fen = Math.max(fb, fv); this.fenB = fb >= fv;
    if (presse && this.tpompe <= 0 && sp > 2.5) { if (this.fen > 0.15) { const q = this.fen > 0.72 ? 'parfait' : 'bon'; this.serie++; this.tserie = 5; this.imp = (q === 'parfait' ? 1.75 : 1.05) * (1 + Math.min(6, this.serie - 1) * 0.06) * clamp((22 - sp) / 7); this.elan = clamp(this.elan + (q === 'parfait' ? 0.1 : 0.05)); this.tpompe = this.fenB ? 0.32 : 0.95; this.pompeOk = 0.42; this.emit('pompe', { q, serie: this.serie, b: this.fenB }); } else if (db > 0.1 && hs0 < 0.02) { vf = Math.max(1, vf - 0.2); this.serie = 0; this.tpompe = 0.3; this.pompeOk = 0.3; this.emit('contre'); } }
    // rester appuyé suffit pour profiter un peu des bosses et des appuis ; bien placé, l'appui donne trois fois plus
    if ((this.tflux -= dt) < 0 && pousse && !presse && this.tpompe <= 0 && this.fen > 0.5 && sp > 4) { this.tflux = this.fenB ? 0.4 : 1; this.imp += 0.5 * clamp((22 - sp) / 7); }
    if (this.imp > 0) { const d = Math.min(this.imp, 7 * dt); this.imp -= d; vf += d; }
    // racines et pierres : garder de l'équilibre, c'est aller droit, ne pas freiner, amortir en compressant
    const dur = 0.82 * ru * Math.pow(sp / 12, 1.5) * (0.36 + 0.55 * Math.abs(this.carre) + 0.6 * this.frein) * (1 - 0.45 * this.fl) / V.susp + (1 - se) * smooth(9, 17, sp) * 0.16 / V.susp + mal * smooth(6, 14, sp) * 0.22 + smooth(2.6, 6, Math.abs(vs)) * 0.3; this.equil = clamp(this.equil + (dur > 0.05 ? -dur : 0.6) * dt, -0.1, 1); this.secousse = clamp(ru * sp / 9 + (1 - se) * sp / 26 + mal * se * sp / 34); if (this.equil <= 0 && this.grace <= 0) { this.equil = 0.6; this.tomber('equilibre'); if (this.etat === 'chute') return; }
    if (vf < -0.3) { const a = Math.atan2(n.x, n.z); this.cap = wrap(this.cap + clamp(wrap(a - this.cap), -1, 1) * 2.6 * dt); } if (this.frein > 0.5 && Math.hypot(vf, vs) < 0.45) { this.arret = true; this.emit('arret'); return; }
    if (pr > 0.85 && !this.ia) { this.emit('plouf'); this.tomber('eau'); return; }
    this.vx = fx * vf + sx * vs; this.vy = fy * vf + sy * vs; this.vz = fz * vf + sz * vs; sp = Math.hypot(this.vx, this.vy, this.vz); this.derape = Math.max(0, Math.abs(vs) - 0.5) * 1.6 + this.frein * sp * (0.25 + 0.5 * Math.abs(this.carre)); this.roulis = damp(this.roulis, clamp(Math.atan(this.tourne * sp / G) * 0.95, -0.95, 0.95), 9, dt);
    if (I.bond || this.memo > 0) { this.memo = 0; this.fl = Math.max(this.fl, I.bond ? 0.85 : 0.6); this.sauter(); return; }
    if (this.sautAv && !I.saut && !I.annule && !(this.pompeOk > 0 && this.tsaut < 0.34)) { this.sauter(); return; }
    if (!this.ia && (this.levre(I) || this.monterParoi(I))) return;
    const x2 = this.x + this.vx * dt, z2 = this.z + this.vz * dt, yb = this.y + this.vy * dt - 0.5 * G * dt * dt, h2 = hauteur(x2, z2); let env = yb - h2 > 0.3;
    if (!env && hs0 < 0.05) { const T = 0.24; env = this.y + this.vy * T - 0.5 * G * T * T - hauteur(this.x + this.vx * T, this.z + this.vz * T) > 0.4 + se * 0.22 + this.frein * 0.4 + this.fl * 0.4; }
    // lèvre d'un module : la pente se casse, le vélo garde son élan vers le haut
    if (!env && hs0 > 0.3 && sp > 5) { const q = 1 / (Math.hypot(this.vx, this.vz) || 1), a = 0.42 * q, b = 0.32 * q; env = this.vy - (hauteur(x2 + this.vx * a, z2 + this.vz * a) - hauteur(x2 + this.vx * b, z2 + this.vz * b)) / (a - b) > 1.5; }
    this.x = x2; this.z = z2; if (env) { this.y = Math.max(yb, h2) + (hs0 > 0.3 ? 0.07 : 0); this.vy -= G * dt; this.decoller(I, false); return; }
    this.y = h2; normaleSol(x2, z2, n); const vn = this.vx * n.x + this.vy * n.y + this.vz * n.z; this.vx -= n.x * vn; this.vy -= n.y * vn; this.vz -= n.z * vn; const s2 = Math.hypot(this.vx, this.vy, this.vz); if (s2 > 0.01) { const k = lerp(1, sp / s2, clamp(1.25 - Math.abs(vn) / (sp * 0.5 + 1))); this.vx *= k; this.vy *= k; this.vz *= k; } this.chercherRail(I);
  }
  // half-pipe : arrivé à la lèvre avec assez d'élan, on part à la verticale et on retombe dans la courbe
  levre(I) {
    const q = this.tube = tube(this.x, this.z); if (!q || q.k < 0.45) return false; const c = Math.sign(q.d), a = Math.abs(q.d), va = this.vx * c; if (va < 0.8 || a < q.T.l - 0.75 || a > q.T.l + 0.6) return false;
    let vm = Math.min(5.8, Math.hypot(va, this.vy) * 0.8); if (vm < 2.2) return false; vm = Math.max(2.2, Math.min(vm, G * (q.T.z1 - 4 - this.z) / Math.max(3, this.vz) / 2.6));   // près de la sortie on saute moins haut, pour retomber encore dans la courbe
    const T = 2 * vm / G + 0.1; this.vx = -c * (a - q.T.l + 1.8) / T; this.vy = vm; this.x = AXE + c * Math.min(a, q.T.l - 0.2); this.y = Math.max(this.y, hauteur(this.x, this.z)) + 0.05;
    this.decoller(I, false); this.libre = true; this.mur = Math.atan2(-c * vm * 0.6, Math.max(2, this.vz)); this.emit('levre', { v: vm }); return true;
  }
  // wall-ride : la paroi prolonge le sol par une courbe ; on y glisse en deux dimensions, us le long du mur, pa vers le haut
  monterParoi() {
    const e = surParoi(this.x, this.z), P = PAROI; if (e < 0 || e > 1.6) return false; if (this.vz < 4.5 || this.z > P.z1 - 3) { this.x = P.x; if (this.vx * P.c > 0) this.vx = 0; return false; }
    this.etat = 'paroi'; this.pa = e; this.vpa = Math.max(0, this.vx * P.c); this.tparoi = this.hparoi = 0; this.derape = this.fen = this.imp = 0; this.frein = 0; this.emit('rail', { r: P }); return true;
  }
  enParoi(dt, I) {
    const P = PAROI, ix = clamp(I.x || 0, -1, 1); this.tparoi += dt; let k = courbeParoi(this.pa); this.vpa += (-G * Math.sin(k.a) * 0.72 - ix * P.c * 6.5 * smooth(1.3, 0.2, this.pa / P.haut)) * dt; this.vz += (G * (base(this.z) - base(this.z + 1)) - 0.25) * dt; this.pa += this.vpa * dt; this.z += this.vz * dt; if (this.pa > P.haut) { this.pa = P.haut; this.vpa = Math.min(0, this.vpa); }
    k = courbeParoi(Math.max(0, this.pa)); this.hparoi = Math.max(this.hparoi, k.y); this.x = P.x + P.c * k.q; this.y = R.sol(P.x, this.z) + k.y; this.vx = P.c * this.vpa * Math.cos(k.a); this.vy = this.vpa * Math.sin(k.a) + (base(this.z + 0.5) - base(this.z - 0.5)) * this.vz; this.n = { x: -P.c * Math.sin(k.a), y: Math.cos(k.a), z: 0 };
    this.cap = wrap(this.cap + wrap(Math.atan2(P.c * this.vpa, this.vz) - this.cap) * (1 - Math.exp(-9 * dt))); this.fl = damp(this.fl, I.saut ? 1 : 0.35, 9, dt); this.carre = damp(this.carre, 0, 6, dt); this.roulis = damp(this.roulis, 0, 8, dt); this.pedale = damp(this.pedale, 0, 8, dt); this.sent = 1; this.rug = this.prof = 0;
    const saute = this.sautAv && !I.saut && !I.annule || !!I.bond, bout = this.z >= P.z1; if (this.pa > 0 && !saute && !bout) return;
    if (this.tparoi > 0.4 && this.hparoi > 0.5) this.ajouter('Wall-ride', 80 + this.tparoi * 130 + this.hparoi * 45); this.vy = this.vpa * Math.sin(k.a) + (base(this.z + 0.5) - base(this.z - 0.5)) * this.vz;
    if (this.pa <= 0 && !saute && !bout) { this.etat = 'sol'; this.x = P.x - P.c * 0.05; this.y = hauteur(this.x, this.z); this.vx = P.c * this.vpa; this.cap = Math.atan2(this.vx, this.vz); return; }
    const po = saute ? 2.2 + 1.8 * this.fl : 1; this.vx += this.n.x * po; this.vy += (saute ? 2.4 : 0.6) + this.n.y * po * 0.5; this.y += 0.05; this.x += this.n.x * 0.1; this.decoller(I, saute); this.mur = Math.atan2(this.vx, this.vz);
  }
  sauter() { const p = (1.9 + 2.5 * this.fl) * this.velo.pop; this.arret = false; this.vx += this.n.x * p * 0.3; this.vz += this.n.z * p * 0.3; this.vy += p; this.y += 0.05; this.decoller({}, true); }
  decoller(I, voulu) {
    if (!this.ia) G = 9.81 * ADM.grav; this.etat = 'air'; this.mur = null; this.tair = 0; this.lacet = this.salto = this.wy = this.wp = this.tw = this.bs = 0; this.grab = null; this.tgrab = 0; this.grabs = {}; this.coyote = voulu ? 9 : 0; this.hmax = 0; this.voulu = voulu; this.imp = 0; this.fen = 0; this.derape = 0; this.butY = this.butP = null;
    this.ix0 = I.x || 0; this.iy0 = I.y || 0; this.nx = voulu || this.tix < 0.3; this.ny = voulu ? this.tiy < 0.3 : !this.tiy; this.tpred = this.prevoir(); this.libre = voulu && this.tpred > 0.45 || this.tpred > 0.42; this.emit('decolle', { voulu, tpred: this.tpred });
  }
  prevoir() { let x = this.x, y = this.y, z = this.z, vy = this.vy, t = 0; const d = 0.05; for (; t < 5; t += d) { x += this.vx * d; z += this.vz * d; y += vy * d - 0.5 * G * d * d; vy -= G * d; if (y <= hauteur(x, z)) break; } return t; }
  enAir(dt, I) {
    this.tair += dt; const ix = clamp(I.x || 0, -1, 1), iy = clamp(I.y || 0, -1, 1), V = this.velo;
    if ((this.sautAv && !I.saut || I.bond) && this.coyote < 0.17) { this.coyote = 9; if (I.bond) this.fl = Math.max(this.fl, 0.85); this.vy += (1.5 + 2.1 * this.fl) * V.pop; this.tpred = this.prevoir(); this.libre = this.voulu = this.nx = true; this.emit('pop'); }
    else if (this.sautAv && !I.saut && !I.annule && this.tsaut >= 0.34 && !this.ia) this.memo = 0.12;   // relâché juste avant de toucher le sol : le saut part à la réception
    this.fl = damp(this.fl, 0, 6, dt); this.carre = damp(this.carre, 0, 5, dt); this.roulis = damp(this.roulis, this.libre ? 0 : -ix * 0.12, 5, dt); this.frein = damp(this.frein, 0, 8, dt); this.schuss = damp(this.schuss, 0, 5, dt); this.pedale = damp(this.pedale, 0, 8, dt); this.equil = Math.min(1, this.equil + dt * 0.4);
    this.x += this.vx * dt; this.z += this.vz * dt; this.y += this.vy * dt - 0.5 * G * dt * dt; this.vy -= G * dt; const dr = 1 - 0.0012 * dt * this.v; this.vx *= dr; this.vz *= dr; if ((this.tprev -= dt) < 0 || isNaN(this.tprev)) { this.tprev = 0.08; this.tpred = this.tair + this.prevoir(); if (this.tpred > 0.42) this.libre = true; }
    if (this.mur != null) this.cap = wrap(this.cap + wrap(this.mur - this.cap) * (1 - Math.exp(-(2 + 3 / Math.max(0.4, this.tpred)) * dt)));   // demi-tour naturel d'un mur à l'autre
    const tr = Math.max(0, this.tpred - this.tair); this.reste = tr; const h = hauteur(this.x, this.z); this.hmax = Math.max(this.hmax, this.y - h);
    // une direction tenue depuis le sol sans intention de figure est ignorée jusqu'à ce qu'elle change
    if (Math.abs(ix) < 0.3 || Math.abs(ix - this.ix0) > 0.4 || this.tair > 0.25 && this.tpred > 0.8 && Math.abs(ix) > 0.6) this.nx = true; if (Math.abs(iy) < 0.35 || Math.abs(iy - this.iy0) > 0.4) this.ny = true;
    let ry = I.rx || 0, rp = I.ry || 0; if (this.nx && Math.abs(ix) > 0.15 && Math.abs(ix) > Math.abs(ry)) ry = ix; if (this.ny && Math.abs(iy) > 0.3 && Math.abs(iy) > Math.abs(rp)) rp = iy; if (!this.libre) ry = rp = 0;
    this.wy = this.axe('butY', this.lacet, this.wy, Math.abs(ry) > 0.1 ? -ry * 7.6 * V.rot : 0, TAU, tr, 0.5, dt); this.wp = this.axe('butP', this.salto, this.wp, Math.abs(rp) > 0.12 ? rp * 7.2 * V.rot : 0, TAU, tr, 0.55, dt); this.lacet += this.wy * dt; this.salto += this.wp * dt;
    const g = this.libre && this.tair > 0.05 && I.grab != null && I.grab !== false ? I.grab : null;
    // tailwhip et barspin : tour complet, terminé tout seul une fois lancé ; les autres figures se tiennent
    for (const [k, c, vit] of [['tw', 'gauche', 11.5], ['bs', 'droite', 14]]) { const a = this[k], f = a % TAU, v = vit * V.rot; if (g === c && (f > 0.3 || tr > TAU / v * 0.85)) this[k] = a + v * dt; else if (f > 0.02) this[k] = Math.min(Math.ceil(a / TAU - 1e-6) * TAU, a + clamp((TAU - f) / Math.max(tr - 0.06, 0.03), v, v * 1.7) * dt); }
    if (g !== null) { this.grab = g; this.tgrab += dt; if (g !== 'gauche' && g !== 'droite' && tr > 0.05) this.grabs[g] = (this.grabs[g] || 0) + dt; } else this.grab = null; if (this.chercherRail(I)) return; if (this.y <= h) { this.y = h; this.atterrir(); }
  }
  // vitesse de rotation d'un axe : commande suivie, puis ajustée juste avant le sol pour finir aligné ; relâchée, retour à l'axe le plus proche
  axe(but, a, w, cmd, P, tr, fen, dt) {
    const e = wrap2(a, P); if (cmd * w < 0 && Math.abs(w) > 3 && tr < Math.abs(w) * 0.055) cmd = 0;
    if (cmd) { this[but] = null; if (tr > fen) return damp(w, cmd, 11, dt); const s = Math.sign(cmd), b = (Math.round((a + cmd * tr) / P) * P - a) / Math.max(tr, 0.04); if (b * s > 0 && b * s < 11 || Math.abs(cmd) < 4.5 && Math.abs(b) < 9) return damp(w, b, 16, dt);
      if (Math.abs(e) < 0.9) return damp(w, s * Math.max(0, 0.42 - e * s) * 5, 18, dt); const c = -e / Math.max(tr, 0.04); if (tr < 0.25 && Math.abs(c) < 10) return damp(w, c, 16, dt); return damp(w, cmd, 11, dt); }
    if (this[but] == null) this[but] = Math.round((a + w * 0.15) / P) * P; const r = this[but] - a; if (tr > Math.abs(r) / 5.5 + 0.4 && Math.abs(r) > 0.35) { this[but] = null; return damp(w, 0, 6, dt); } return damp(w, clamp(r / clamp(tr * 0.45, 0.09, 0.3), -8.5, 8.5), 11, dt);
  }
  atterrir() {
    normaleSol(this.x, this.z, n); this.n = { ...n }; const vn = this.vx * n.x + this.vy * n.y + this.vz * n.z, eY = Math.abs(wrap2(this.lacet, TAU)) * DEG, eP = Math.abs(wrap2(this.salto, TAU)) * DEG, eT = Math.max(Math.abs(wrap2(this.tw, TAU)), Math.abs(wrap2(this.bs, TAU))) * DEG, choc = Math.max(0, -vn), k = Math.pow(this.velo.susp, 0.55), gros = this.tair > 0.55; this.etat = 'sol'; this.arret = false;
    if (!ADM.inv && !this.ia && (gros && (eY > 65 || eP > 58 || eT > 75) || choc > 12.5 * k)) { this.tomber(choc > 12.5 * k ? 'choc' : 'figure'); return; }
    const tenu = this.grab === '' || this.grab === 'haut' || this.grab === 'bas', limite = gros && (eY > 30 || eP > 30 || eT > 35 || tenu && this.reste < 0.05) || choc > 8.8 * k, parfait = gros && !limite && eY < 13 && eP < 15 && eT < 12 && choc < 6 * k;
    this.vx -= n.x * vn; this.vy -= n.y * vn; this.vz -= n.z * vn; if (limite) { this.vx *= 0.87; this.vy *= 0.87; this.vz *= 0.87; this.elan *= 0.6; } const hv = Math.hypot(this.vx, this.vz); if (hv > 1.5) this.cap = Math.atan2(this.vx, this.vz);
    const f = gros ? this.figure(limite, parfait) : null; this.lacet = this.salto = this.tw = this.bs = 0; this.grab = null; this.fl = clamp(choc / 7); this.equil = Math.max(0.35, this.equil - (limite ? 0.3 : 0)); this.emit('pose', { choc, limite, parfait, gros, tair: this.tair, fig: f });
  }
  figure(limite, parfait) {
    const tours = Math.round(this.salto / TAU), vr = Math.abs(Math.round(this.lacet / TAU)), tw = Math.round(this.tw / TAU), bs = Math.round(this.bs / TAU), nom = []; let pts = Math.max(0, this.tair - 0.5) * 70, nb = 0;
    if (tours) { const a = Math.min(4, Math.abs(tours)); nom.push(MULT[a] + (tours > 0 ? 'Frontflip' : 'Backflip')); pts += [0, 400, 1150, 2300, 3800][a] * (tours > 0 ? 1.15 : 1); nb++; } if (vr) { nom.push(String(vr * 360)); pts += [0, 320, 900, 1800, 3000][Math.min(4, vr)]; nb++; }
    if (tw) { nom.push(MULT[Math.min(4, tw)] + 'Tailwhip'); pts += [0, 300, 760, 1400, 2200][Math.min(4, tw)]; nb++; } if (bs) { nom.push(MULT[Math.min(4, bs)] + 'Barspin'); pts += [0, 200, 480, 900, 1500][Math.min(4, bs)]; nb++; }
    const g = Object.entries(this.grabs).filter(e => e[1] > 0.2).sort((a, b) => b[1] - a[1]); if (g.length) { nom.push(g.map(e => FIGS[e[0]]).join(' + ')); for (const [, t] of g) pts += 70 + t * 210; nb++; }
    if (nb > 1) pts *= 1 + 0.2 * (nb - 1); if (limite) pts *= 0.5; if (parfait) pts *= 1.25; if (!nom.length) { if (this.tair < 0.85) return null; nom.push(this.mur != null ? 'Air' : this.tair > 1.5 ? 'Grand saut' : 'Saut'); } return this.ajouter(nom.join(' '), Math.round(pts / 5) * 5, parfait ? 'parfait' : limite ? 'limite' : '');
  }
  ajouter(nom, pts, q = '') { const deja = this.combo.filter(c => c.nom === nom).length, f = { nom, pts: Math.round(pts * Math.pow(0.6, deja) / 5) * 5, q }; this.combo.push(f); this.tcombo = 3.4; this.emit('figure', f); return f; }
  total() { return Math.round(this.combo.reduce((a, c) => a + c.pts, 0) * (1 + 0.25 * Math.max(0, this.combo.length - 1))); }
  encaisser() { if (!this.combo.length) return 0; const pts = this.total(); this.emit('combo', { pts, n: this.combo.length, fig: this.combo }); this.combo = []; return pts; }
  chercherRail() {
    if (this.v < 2.2) return false; for (const r of rails) { const ex = this.x - r.x, ez = this.z - r.z; if (Math.abs(ex) > 18 || Math.abs(ez) > 18) continue; const u = ex * r.dx + ez * r.dz, l = -ex * r.dz + ez * r.dx; if (u < -0.5 || u > r.L - 1 || Math.abs(l) > (r.t === 'box' ? 0.95 : 0.72)) continue;
      const y = yRail(r, u); if (this.y < y - 0.3 || this.y > y + 0.38 || this.vy > 2.5) continue; const hv = Math.hypot(this.vx, this.vz); if ((this.vx * r.dx + this.vz * r.dz) / hv < 0.72) continue; if (!ADM.inv && !this.ia && this.etat === 'air' && this.tair > 0.7 && Math.abs(wrap2(this.salto, TAU)) > 0.8) { this.tomber('poutre'); return true; }
      this.etat = 'rail'; this.rail = r; this.u = Math.max(0, u); this.vr = hv; this.cap = Math.atan2(r.dx, r.dz); this.lacet = this.salto = this.tw = this.bs = 0; this.trail = 0; this.derape = 0; this.fen = 0; this.emit('rail', { r }); return true; } return false;
  }
  surRail(dt, I) {
    const r = this.rail; this.trail += dt; const pr = (yRail(r, this.u + 0.3) - yRail(r, this.u - 0.3)) / 0.6; this.vr += (-G * pr - 0.2) * dt; this.vr = Math.max(3, this.vr); this.u += this.vr * dt; this.fl = damp(this.fl, I.saut ? 1 : 0.2, 9, dt); this.roulis = damp(this.roulis, Math.sin(this.trail * 5) * 0.05, 6, dt); this.carre = damp(this.carre, 0, 6, dt); this.frein = damp(this.frein, 0, 6, dt); this.sent = 1; this.rug = 0; this.prof = 0;
    this.x = r.x + r.dx * this.u; this.z = r.z + r.dz * this.u; this.y = yRail(r, this.u); this.vx = r.dx * this.vr; this.vz = r.dz * this.vr; this.vy = pr * this.vr; this.n = { x: 0, y: 1, z: 0 }; const saute = this.sautAv && !I.saut || !!I.bond; if (I.bond) this.fl = Math.max(this.fl, 0.85); if (this.u < r.L && !saute) return;
    this.ajouter(({ tronc: 'Tronc', box: 'Box', rail: 'Rail' }[r.t] || 'Passerelle') + (r.f === 'arc' ? ' arc-en-ciel' : ''), 60 + this.trail * 130); this.rail = null; this.vy = Math.max(this.vy, 0) + (saute ? 2.4 + 1.8 * this.fl : 0.7); this.y += 0.05; this.decoller(I, saute);
  }
  tomber(raison) { if (this.etat === 'chute' || ADM.inv && !this.ia && raison !== 'eau') return; this.cv = this.v; this.etat = 'chute'; this.tchute = 0; this.raison = raison; this.rail = null; this.grab = null; this.serie = 0; this.imp = 0; this.elan = 0; this.fen = 0; this.equil = 1; this.derape = 0; const p = this.combo.length ? this.total() : 0; this.combo = []; this.emit('chute', { raison, v: this.v, perdu: p }); if (this.vy > 2) this.vy = 2; }
  enChute(dt, I) {
    this.tchute += dt; const sp = Math.hypot(this.vx, this.vz); normaleSol(this.x, this.z, n); const eau = R.eau(this.x, this.z) > 0.6, a = Math.max(0, sp - (6 + sp * (eau ? 3 : 1)) * dt) / (sp || 1); this.vx = this.vx * a + n.x * G * 0.2 * dt; this.vz = this.vz * a + n.z * G * 0.2 * dt; this.x += this.vx * dt; this.z += this.vz * dt; const h = hauteur(this.x, this.z); this.vy -= G * dt; this.y += this.vy * dt; if (this.y < h) { this.y = h; this.vy = Math.max(0, -this.vy * 0.25); if (this.vy < 1) this.vy = 0; }
    for (const o of voisins(this.x, this.z, 3)) { const dx = this.x - o.x, dz = this.z - o.z, d = Math.hypot(dx, dz), m = o.r + 0.5; if (d < m) { this.x = o.x + dx / (d || 1) * m; this.z = o.z + dz / (d || 1) * m; this.vx *= 0.3; this.vz *= 0.3; } }
    const tot = 1.35 + clamp(this.cv / 18) * 0.5; if (this.raison !== 'eau' && (this.tchute > tot || this.tchute > 0.65 && (I.saut && !this.sautAv || I.leve) || !this.ia && this.tchute > 0.95 && (I.y || 0) > 0.3)) this.relever();
  }
  relever() { const q = proche(this.x, this.z, 9); normaleSol(this.x, this.z, n); this.n = { ...n }; this.vx = this.vy = this.vz = 0; this.etat = 'sol'; this.arret = !this.ia; this.grace = 1.6; this.roulis = this.carre = this.frein = this.lacet = this.salto = 0; if (q) this.cap = Math.atan2(q.q.dx, q.q.dz); else if (Math.hypot(n.x, n.z) > 0.05) this.cap = Math.atan2(n.x, n.z); this.emit('releve'); }
  obstacles() {
    for (const o of voisins(this.x, this.z, 4)) {
      // glissière ou parapet : une ligne, pas un poteau ; on la frotte et on repart, sauf en la prenant de face
      if (o.t === 'glissiere') { const l = (this.x - o.x) * o.nx + (this.z - o.z) * o.nz; if (Math.abs(l) > 0.45 || Math.abs((this.x - o.x) * o.nz - (this.z - o.z) * o.nx) > 1.05 || this.y > hauteur(o.x, o.z) + 0.75) continue; const c = l < 0 ? -1 : 1, va = -(this.vx * o.nx + this.vz * o.nz) * c; this.x += o.nx * (c * 0.45 - l); this.z += o.nz * (c * 0.45 - l); if (va <= 0) continue; if (va > 6.5 && this.grace <= 0) { this.vx *= 0.35; this.vz *= 0.35; this.emit('choc', { o }); this.tomber('obstacle'); return; } this.vx = (this.vx + o.nx * c * va * 1.15) * 0.985; this.vz = (this.vz + o.nz * c * va * 1.15) * 0.985; if (va > 1) this.emit('coup'); if (this.etat === 'sol' && Math.hypot(this.vx, this.vz) > 0.5) this.cap = Math.atan2(this.vx, this.vz); continue; }
      const dx = this.x - o.x, dz = this.z - o.z, m = o.r + 0.3, d2 = dx * dx + dz * dz; if (d2 > m * m) continue; if (o.h !== undefined && this.y > o.y + o.h) continue; if (o.t === 'arbre' && this.y > o.y + 6 * o.s) continue;
      const d = Math.sqrt(d2) || 0.01, nx = dx / d, nz = dz / d, v = -(this.vx * nx + this.vz * nz), sp = Math.hypot(this.vx, this.vz); this.x = o.x + nx * m; this.z = o.z + nz * m; if (v <= 0) continue; this.vx += nx * v * 1.12; this.vz += nz * v * 1.12;
      if (v > 4.6 && this.grace <= 0) { this.vx *= 0.35; this.vz *= 0.35; this.emit('choc', { o }); this.tomber('obstacle'); return; } this.vx *= 0.8; this.vz *= 0.8; if (v > 1) this.emit('frole', { o }); if (this.etat === 'sol' && sp > 1.5 && Math.hypot(this.vx, this.vz) > 0.5) this.cap = Math.atan2(this.vx, this.vz); }
  }
}
