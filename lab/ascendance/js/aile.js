// Physique du parapente, sans affichage : marche, course d'envol, vol (masse ponctuelle portée par une aile qui s'incline et se balance), figures, posé
// La portance est toujours perpendiculaire au vent relatif : arrondi, ressource, spirale, wing-over et looping en découlent. SAT, hélico et décrochage sont des états à part.
import { clamp, lerp, smooth, damp, wrap } from './util.js?v=23'; import * as R from './relief.js?v=23'; import { voisins, remontees, highlines } from './monde.js?v=23'; import { surSangle } from './sangle.js?v=23'; import { air, secousse, AIR } from './air.js?v=23'; import { ADM } from './adm.js?v=23';
export const PI = Math.PI, TAU = 2 * PI, G = 9.81, SUSP = 7.2;   // SUSP : hauteur de l'aile au-dessus des pieds
// v0 : vitesse bras hauts (m/s), fin : finesse, vir : inclinaison obtenue, viv : vivacité, dec : tolérance au décrochage (s), acc : accélérateur
export const AILES = {
  ecole: { n: 'Mésange', d: 'Aile école. Lente, stable, elle pardonne tout.', v0: 10.2, fin: 8.6, vir: 0.88, viv: 0.92, dec: 2.2, acc: 0.4, env: 1.06 },
  cross: { n: 'Milan', d: 'Aile de distance. Plane loin et file vite, moins agile.', v0: 11.4, fin: 11.2, vir: 0.84, viv: 0.82, dec: 1.3, acc: 0.5, env: 1.16 },
  voltige: { n: 'Martinet', d: 'Aile de voltige. Petite et vive, elle descend plus vite.', v0: 11.9, fin: 7.2, vir: 1.1, viv: 1.3, dec: 0.9, acc: 0.4, env: 0.9 },
  mini: { n: 'Faucon', d: 'Mini-voile. Très rapide, pour raser les pentes.', v0: 15.2, fin: 6.2, vir: 1.06, viv: 1.45, dec: 1.1, acc: 0.34, env: 0.68 } };
// voile de saut : rectangulaire, à caissons. Elle descend deux fois plus vite qu'un parapente et s'arrondit fort au ras du sol
export const PARA = { n: 'Parachute', d: 'Voile rectangulaire. Elle descend vite, tourne court et freine fort juste avant de toucher.', v0: 11.6, fin: 3.1, vir: 0.98, viv: 1.5, dec: 1.4, acc: 0.22, env: 1 };
const n = { x: 0, y: 1, z: 0 }, w = { x: 0, y: 0, z: 0, th: 0, dyn: 0 }, dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
// saut depuis une falaise : v0 = vitesse de plané (m/s), fin = finesse, inc = inclinaison en virage. La wingsuit suit la pente (2 pour 1), la chute en dérive demande une vraie paroi
export const COMBIS = {
  wing: { n: 'Wingsuit', d: 'Des ailes entre les bras et les jambes. Plane à près de 3 pour 1, pour suivre les pentes.', v0: 33, fin: 2.9, inc: 1.05, viv: 2.8, ex: 1.15 },
  base: { n: 'Base jump', d: 'Sans ailes : une vraie chute, bras écartés pour s’éloigner de la paroi. Il faut ouvrir tôt.', v0: 44, fin: 1.15, inc: 0.8, viv: 3.4, ex: 1.5 } };
// saut d'avion à plat ventre : v0 = vitesse de chute, pique et cabre = ce qu'on y gagne ou y perd, av, ar, lat = dérives (m/s). La sécurité ouvre toute seule sous SECU mètres
export const LIBRE = { n: 'Chute libre', d: 'À plat ventre. Tu dérives dans tous les sens, tu piques, tu freines.', v0: 53, pique: 27, cabre: 9, av: 25, ar: 13, lat: 17, viv: 4 };
export const SECU = 190;
// figures du saut : nom, durée en wingsuit, en base jump et en chute libre (s), points, sens du salto (1 : tête en avant)
export const FIGS = { vrille: { n: 'Vrille', d: [0.8, 0.7, 0.75], pts: 180, sa: 0 }, avant: { n: 'Salto avant', d: [1.05, 0.85, 0.9], pts: 260, sa: 1 }, arriere: { n: 'Salto arrière', d: [1.05, 0.85, 0.9], pts: 300, sa: -1 } };
const ELAN = 0.6, OUV = 1.5, PROFIL = {};   // OUV : durée d'ouverture de la voile (s), environ 35 m de chute
export const FLOTTE = 1.4;   // hauteur du corps sous l'eau quand on nage
export const HMIN = 60;   // hauteur sous laquelle les figures ne comptent plus, sauf en saut de falaise où la paroi est toujours proche

export class Volant {
  constructor(o = {}) { this.aile = AILES[o.aile] || AILES.ecole; this.ia = !!o.ia; this.fant = !!o.fant;   // fant : traverse arbres et câbles (figurants)
    this.F = { x: 0, y: 0, z: 1 }; this.U = { x: 0, y: 1, z: 0 }; this.n = { x: 0, y: 1, z: 0 }; this.ev = []; this.combo = []; this.vent = { x: 0, y: 0, z: 0, th: 0, dyn: 0 }; this.placer(o.x || 0, o.z || 0, o.cap || 0); }
  placer(x, z, cap) { Object.assign(this, { x, z, y: R.sol(x, z), cap, vx: 0, vy: 0, vz: 0, etat: 'sol', gonfle: 0, fg: 0, fd: 0, acc: 0, p: 0, phi: 0, v: 0, va: 0, vario: 0, h: 0, t: 0, tvol: 0, tdec: 0, dec: 0, sat: 0, hel: 0, boucle: 0, tcombo: 0, pas: 0, envol: 0, ouv: 0, tsaut: 0, assis: false, prox: 99, tprox: 0, ch: 0, choc: 0, bond: 0, vb: 0, hl: null, lache: false, avion: false, secu: false, fig: null, froul: 0, ftang: 0 }); this.ini(); this.combo = []; this.finVol(); }
  ini() { this.F = { x: Math.sin(this.cap), y: 0, z: Math.cos(this.cap) }; this.U = { x: 0, y: 1, z: 0 }; }
  finVol() { this.tr = { a: 0, s: 0, n: 0, pic: 0, sg: 0, avant: 0, lp: 0, t: 0 }; }
  larguer(x, y, z, cap) { this.placer(x, z, cap); this.y = y; this.etat = 'vol'; this.gonfle = 1; this.tvol = 0; const v = this.aile.v0; this.vx = Math.sin(cap) * v; this.vz = Math.cos(cap) * v; this.vy = -1.5; this.F = { x: Math.sin(cap), y: -0.12, z: Math.cos(cap) }; }
  get enVol() { return this.etat === 'vol'; }
  // peut-on décoller ici ? renvoie { ok, pente, face } (face : vent de face en m/s)
  terrain() { const a = this.cap, sx = Math.sin(a), sz = Math.cos(a), y = R.sol(this.x, this.z), d1 = (y - R.sol(this.x + sx * 14, this.z + sz * 14)) / 14, d2 = (y - R.sol(this.x + sx * 45, this.z + sz * 45)) / 45; air(this.x, y + 3, this.z, w); const face = -(w.x * sx + w.z * sz); return { pente: d1, face, ok: d1 > 0.02 && d2 > 0.16 && face > -2.6, d2 }; }
  // cap de la pente descendante, pour s'y tourner avant de courir
  versPente() { let b = this.cap, m = -9; for (let i = 0; i < 24; i++) { const a = i / 24 * TAU, d = (this.y - R.sol(this.x + Math.sin(a) * 45, this.z + Math.cos(a) * 45)) / 45 + Math.cos(wrap(a - this.cap)) * 0.12; if (d > m) { m = d; b = a; } } return b; }
  decoller() { if (this.etat !== 'sol') return false; this.etat = 'course'; this.courir = true; this.bond = this.vb = 0; this.gonfle = 0.02; this.envol = 0; this.v = 0; this.ini(); this.ev.push({ t: 'gonfle' }); return true; }
  total() { const c = this.combo; if (!c.length) return 0; const v = new Set(c.map(f => f.k)).size; return Math.round(c.reduce((a, f) => a + f.pts, 0) * (1 + 0.25 * (v - 1))); }
  encaisser() { const p = this.total(), m = this.combo.length; this.combo = []; if (p) this.ev.push({ t: 'combo', pts: p, n: m }); return p; }
  perdre() { const p = this.total(); this.combo = []; return p; }
  figure(k, nom, pts) { if (this.h < HMIN && this.etat !== 'saut') { if (!this.basDit || this.t - this.basDit > 6) { this.basDit = this.t; this.ev.push({ t: 'bas' }); } return; } const d = this.combo.filter(f => f.k === k).length; pts = Math.round(pts * Math.pow(0.82, d) / 10) * 10; this.combo.push({ k, nom, pts }); this.tcombo = 5; this.ev.push({ t: 'figure', nom, pts, q: pts > 700 ? 'parfait' : '' }); }

  step(dt, I) {
    this.t += dt; if (this.assis) return;
    // suspentes : la main tire vite, l'aile répond avec un léger retard
    const g = clamp(I.g || 0), d = clamp(I.d || 0); this.fg = damp(this.fg, g, g > this.fg ? 7 : 9, dt); this.fd = damp(this.fd, d, d > this.fd ? 7 : 9, dt); this.acc = damp(this.acc, clamp(I.acc || 0) * (this.fg + this.fd < 0.5 ? 1 : 0), 3.5, dt);
    if (this.etat === 'vol') this.voler(dt); else if (this.etat === 'course') this.courser(dt, I); else if (this.etat === 'sol') this.marcher(dt, I); else if (this.etat === 'saut') this.chuter(dt); else if (this.etat === 'highline') surSangle(this, dt, I, R.sol); else this.tomber(dt);
  }
  // ── au sol ; I.cours : de 0 (marche) à 1 (course)
  bondir() { if (this.etat === 'sol' && !this.bond && !this.vb) this.vb = 5; }
  marcher(dt, I) {
    const m = Math.min(1, Math.hypot(I.mx || 0, I.mz || 0)), p = R.pente(this.x, this.z); R.normale(this.x, this.z, n); if (m > 0.05) { const a = Math.atan2(I.mx, I.mz); this.cap = wrap(this.cap + clamp(wrap(a - this.cap), -1, 1) * Math.min(1, 9 * dt)); }
    const mont = -(n.x * Math.sin(this.cap) + n.z * Math.cos(this.cap)) / n.y, vm = m * lerp(5.4, 11, +I.cours || 0) / (1 + Math.max(0, mont) * 2.2 + Math.max(0, -mont - 0.35) * 0.9); this.v = damp(this.v, vm, 8, dt); let x = this.x + Math.sin(this.cap) * this.v * dt, z = this.z + Math.cos(this.cap) * this.v * dt;
    for (const o of voisins(x, z, 5)) { const ex = x - o.x, ez = z - o.z, d = Math.hypot(ex, ez), r = o.r * (o.t === 'arbre' ? 0.7 : 0.9) + 0.35; if (d < r && d > 1e-4) { x = o.x + ex / d * r; z = o.z + ez / d * r; } }
    if (R.eau(x, z) > 0.7 || mont > 1.25 && m > 0.05 || p > 1.9 && R.pente(x, z) > p) { this.v *= 0.5; this.bloque = true; } else { this.x = clamp(x, 12, R.TAILLE - 12); this.z = clamp(z, 12, R.TAILLE - 12); this.bloque = false; }
    if (this.vb || this.bond) { this.vb -= 14 * dt; this.bond = Math.max(0, this.bond + this.vb * dt); if (!this.bond) this.vb = 0; }
    this.y = R.sol(this.x, this.z) + this.bond; if (!this.bond) this.pas += this.v * dt; this.vx = Math.sin(this.cap) * this.v; this.vz = Math.cos(this.cap) * this.v; this.vy = 0; this.n = { ...n }; this.gonfle = damp(this.gonfle, 0, 2.2, dt); this.phi = damp(this.phi, 0, 6, dt); this.p = 0; this.h = 0; this.vario = damp(this.vario, 0, 4, dt); this.va = this.v; air(this.x, this.y + 2, this.z, this.vent);
  }
  courser(dt, I) {
    const A = this.aile; air(this.x, this.y + 5, this.z, this.vent); R.normale(this.x, this.z, n); const sx = Math.sin(this.cap), sz = Math.cos(this.cap), pt = (n.x * sx + n.z * sz) / n.y, face = -(this.vent.x * sx + this.vent.z * sz), dif = this.fd - this.fg, bm = (this.fd + this.fg) / 2;
    if (this.courir) { this.envol += dt; this.gonfle = Math.min(1, this.gonfle + dt / 1.15); if (bm > 0.6 && this.envol > 0.5) this.courir = false; if (this.envol > 9 || this.envol > 4 && pt < 0.02) { this.courir = false; this.ev.push({ t: 'rate' }); } }
    const vx = (5.4 + clamp(pt, -0.1, 0.6) * 11) * A.v0 / 10.2, vm = this.courir ? vx * lerp(0.28, 1, smooth(0.55, 1, this.gonfle)) : 0; this.v = this.v < vm ? Math.min(vm, this.v + (this.courir ? 4.6 : 0) * dt) : Math.max(vm, this.v - (2.6 + bm * 5 - Math.max(0, pt) * 3) * dt);
    this.cap = wrap(this.cap - dif * 0.9 * dt); this.phi = damp(this.phi, dif * 0.2, 4, dt); this.va = Math.max(0, this.v + face); const q = Math.pow(this.va / A.v0, 2) * (1.22 + bm * 0.5) * smooth(0.8, 1, this.gonfle); this.leger = clamp(q);
    let x = this.x + sx * this.v * dt, z = this.z + sz * this.v * dt; const y = R.sol(x, z); for (const o of voisins(x, z, 5)) if (Math.hypot(x - o.x, z - o.z) < o.r + 0.4 && this.y < o.top) { this.accident('choc'); return; } if (R.eau(x, z) > 0.8) { this.accident('eau'); return; }
    this.vario = (y - this.y) / dt; this.vx = sx * this.v; this.vz = sz * this.v; this.vy = clamp((y - this.y) / dt, -9, 6); this.x = x; this.z = z; this.y = y; this.pas += this.v * dt * (1 - this.leger * 0.5); this.n = { ...n }; this.h = 0;
    if (q > 0.97 && this.courir && pt > 0.03 || q > 1.02 && bm < 0.5 && pt > 0.12) { this.etat = 'vol'; this.courir = false; this.gonfle = 1; this.tvol = 0; this.y += 0.06; this.vy = Math.max(this.vy, -pt * this.v * 0.55); this.F = { x: sx, y: -0.08, z: sz }; this.U = { x: 0, y: 1, z: 0 }; this.finVol(); this.depart = { x: this.x, z: this.z, y: this.y }; this.ev.push({ t: 'decolle' }); return; }
    if (this.v < 0.7 && !this.courir) { this.etat = 'sol'; this.ev.push({ t: 'arrete' }); }
  }
  // ── saut : chute libre, puis plané dès que l'air porte ; la voile se déplie quand on veut
  sauter(combi = 'wing', cap = this.cap) { if (this.etat !== 'sol') return false; this.combi = COMBIS[combi] ? combi : 'wing'; this.cap = cap; this.etat = 'saut'; this.lache = false; this.fig = null; this.froul = this.ftang = 0; this.ouv = 0; this.tsaut = 0; this.gonfle = 0; this.phi = this.p = 0; this.sat = this.hel = this.dec = this.boucle = 0; this.vx = Math.sin(cap) * 8; this.vz = Math.cos(cap) * 8; this.vy = 2.6; this.y += 0.3; this.h = 0.3; this.ini(); this.finVol(); this.saut0 = { x: this.x, y: this.y, z: this.z }; this.ev.push({ t: 'saute' }); return true; }
  // sauter de l'avion : o = { x, y, z, cap, vx, vy, vz } à la porte
  larguage(o, combi = 'libre') { this.placer(o.x, o.z, o.cap); this.y = o.y; Object.assign(this, { etat: 'saut', combi, avion: true, vx: o.vx, vy: o.vy, vz: o.vz, gonfle: 0, ouv: 0, tsaut: 0 }); this.h = this.y - R.sol(this.x, this.z); this.ini(); this.saut0 = { x: this.x, y: this.y, z: this.z }; this.ev.push({ t: 'saute', avion: true }); return true; }
  // pendu sous une highline : un élan, on défait la longe, et c'est un saut ordinaire
  lacher(combi = 'wing', cap = this.cap) { if (!this.hl) return false; this.hl = null; this.etat = 'sol'; this.sauter(combi, cap); this.y -= 0.3; this.vx *= ELAN; this.vz *= ELAN; this.vy = 0; this.lache = true; return true; }
  // figure : un tour complet sur soi-même, k : 'vrille', 'avant', 'arriere' ; c : -1 à gauche, 1 à droite. Demandée pendant un tour, elle s'enchaîne juste après
  figurer(k, c) { if (this.etat !== 'saut' || this.ouv || this.tsaut < 0.15 || !FIGS[k]) return false; const f = this.fig; if (f) { if (f.p < 0.3) return false; f.suite = { k, c }; return true; } this.fig = { k, c, p: 0, n: 1 }; this.ev.push({ t: 'tourne', k, c }); return true; }
  // le tour part vite et s'amortit ; pendant ce temps le corps porte moins et une vrille décale de côté. Voile sortie : le tour se termine vite, sans points
  tourner(dt) { const f = this.fig, K = FIGS[f.k]; f.p += dt / (this.ouv ? 0.3 : K.d[this.combi === 'wing' ? 0 : this.combi === 'libre' ? 2 : 1]); if (f.p >= 1) { if (!this.ouv) this.figure(f.k + (f.n > 1 ? f.n : ''), K.n + (f.n > 1 ? ` ×${f.n}` : ''), K.pts + 60 * Math.min(4, f.n - 1)); const s = this.ouv ? null : f.suite; this.fig = s ? { ...s, p: 0, n: s.k === f.k && (K.sa || s.c === f.c) ? f.n + 1 : 1 } : null; if (s) this.ev.push({ t: 'tourne', ...s }); }
    const g = this.fig, a = g ? TAU * lerp(g.p, smooth(0, 1, g.p), 0.55) : 0; this.froul = g && !FIGS[g.k].sa ? a * g.c : 0; this.ftang = g ? a * FIGS[g.k].sa : 0; if (this.froul) { this.vx += -Math.cos(this.cap) * g.c * 2.5 * dt; this.vz += Math.sin(this.cap) * g.c * 2.5 * dt; } }
  deplier() { if (this.etat !== 'saut' || this.ouv || this.tsaut < 0.6) return false; this.ouv = 1e-3; this.ev.push({ t: 'deplie', h: this.h }); return true; }
  // chute libre à plat ventre. Un pouce vers le bas : on glisse de ce côté en pivotant un peu ; les deux : on recule et on freine ; vers le haut : on pique, plus vite et vers l'avant
  aplat(dt) {
    const L = LIBRE, W = this.vent, { F, U } = this; this.tsaut += dt; air(this.x, this.y + 2, this.z, W); if (this.fig) this.tourner(dt); const bm = Math.min(this.fd, this.fg), dif = this.fd - this.fg, ac = this.acc, c0 = this.cap; this.cap = wrap(this.cap - dif * 0.6 * dt); this.lacet = wrap(this.cap - c0);
    const sx = Math.sin(this.cap), sz = Math.cos(this.cap), vt = L.v0 + L.pique * ac - L.cabre * bm, ry = this.vy - W.y * 0.5, q = Math.min(3, ry * ry / (vt * vt)), prise = 1 - Math.exp(-1.25 * Math.min(1, Math.pow(this.va / 40, 2)) * dt), av = L.av * ac - L.ar * bm, la = L.lat * dif;
    this.vy += (-G * (ADM.grav ?? 1) - Math.sign(ry) * q * G) * dt; this.vx += (W.x + sx * av - sz * la - this.vx) * prise; this.vz += (W.z + sz * av + sx * la - this.vz) * prise; this.phi = damp(this.phi, clamp(dif, -1, 1) * 0.42, 4, dt); this.charge = q;
    const rx = this.vx - W.x, rz = this.vz - W.z, va = this.va = Math.hypot(rx, ry, rz) || 0.01; F.x = rx / va; F.y = ry / va; F.z = rz / va; this.gam = Math.asin(clamp(F.y, -1, 1)); U.x = 0; U.y = 1; U.z = 0;
    if (this.vy < -20 && this.y - R.sol(this.x, this.z) < SECU && this.deplier()) { this.secu = true; this.ev.push({ t: 'secu' }); }
    this.bord(dt); this.x = clamp(this.x + this.vx * dt, 3, R.TAILLE - 3); this.y += this.vy * dt; this.z = clamp(this.z + this.vz * dt, 3, R.TAILLE - 3); this.sol(dt);
  }
  chuter(dt) {
    if (this.combi === 'libre' && !this.ouv) return this.aplat(dt);
    const C = COMBIS[this.combi] || LIBRE, { F, U } = this; this.tsaut += dt; air(this.x, this.y + 2, this.z, this.vent); const W = this.vent, rx = this.vx - W.x * 0.6, ry = this.vy - W.y * 0.5, rz = this.vz - W.z * 0.6, va = Math.hypot(rx, ry, rz) || 0.01; F.x = rx / va; F.y = ry / va; F.z = rz / va; this.va = va; const c0 = this.cap; if (Math.hypot(F.x, F.z) > 0.12 && this.combi !== 'libre') this.cap = Math.atan2(F.x, F.z); this.lacet = wrap(this.cap - c0); if (this.fig) this.tourner(dt);
    const gam = this.gam = Math.asin(clamp(F.y, -1, 1)), sx = Math.sin(this.cap), sz = Math.cos(this.cap), q0 = va / C.v0, q = q0 < 1 ? Math.pow(q0, C.ex) * smooth(0.2, 1.3, this.tsaut) : Math.min(4, q0 * q0), dif = this.fd - this.fg, bm = Math.min(this.fd, this.fg);
    this.phi = damp(this.phi, this.ouv ? 0 : clamp(dif, -1, 1) * C.inc * smooth(0.15, 0.6, q0), C.viv, dt); const sg = Math.sin(gam), cg = Math.cos(gam), cp = Math.cos(this.phi), sp = Math.sin(this.phi); U.x = -sz * sp - sx * sg * cp; U.y = cg * cp; U.z = sx * sp - sz * sg * cp;
    if (!this.ouv) { // bras hauts (accélérer) : on pique ; les deux freins : on cabre, la vitesse se change en hauteur
      const cl = Math.max(0.2, 1 + 0.9 * bm - 0.62 * this.acc + 1.1 * clamp(-Math.atan(1 / C.fin) - gam, -0.45, 0.5) * (1 - this.acc * 0.7) * (1 - bm)), cd = (0.5 + 0.5 * cl * cl) / C.fin, L = Math.min(3.2, cl * q) * G * (this.fig ? 0.72 : 1), D = Math.min(3, cd * q) * G; this.charge = L / G; this.vx += (U.x * L - F.x * D) * dt; this.vy += (U.y * L - F.y * D - G * (ADM.grav ?? 1)) * dt; this.vz += (U.z * L - F.z * D) * dt;
    } else { // la voile sort, se remplit, freine d'un coup et ramène à sa vitesse de vol
      this.ouv += dt; const k = this.ouv / OUV; this.gonfle = clamp(smooth(0.05, 0.95, k)); const a = 1 - Math.exp(-4.6 * smooth(0.1, 0.55, k) * dt), v0 = this.aile.v0; this.charge = 1 + 2.4 * smooth(0.1, 0.4, k) * smooth(1, 0.5, k); this.vy -= G * (1 - smooth(0.1, 0.5, k)) * dt; this.vx += (sx * v0 + W.x - this.vx) * a; this.vz += (sz * v0 + W.z - this.vz) * a; this.vy += (-1.6 + W.y - this.vy) * a;
      if (k >= 1) { this.etat = 'vol'; this.ouv = 0; this.gonfle = 1; this.tvol = 0; this.tdec = 0; this.F = { x: sx, y: -0.12, z: sz }; this.U = { x: 0, y: 1, z: 0 }; this.phi = this.p = 0; this.finVol(); this.depart = { x: this.x, z: this.z, y: this.y }; this.ev.push({ t: 'ouvert', d: Math.hypot(this.x - this.saut0.x, this.z - this.saut0.z), dy: this.saut0.y - this.y, t0: this.tsaut }); }
    }
    this.bord(dt); this.x = clamp(this.x + this.vx * dt, 3, R.TAILLE - 3); this.y += this.vy * dt; this.z = clamp(this.z + this.vz * dt, 3, R.TAILLE - 3); this.sol(dt);
  }
  // peut-on sauter d'ici ? on suit la chute type dans seize directions, au plus près du cap ; renvoie { cap, vide } ou null
  // sous une highline le vide est moins profond qu'au bord d'une falaise : on essaie vraiment chaque direction, voile sortie tôt (0,8 s) puis tard (2 s), et on garde celle qui laisse le plus de marge
  largage(combi) {
    let m = null; for (let i = 0; i < 16; i++) { const cap = i / 16 * TAU; let marge = 1e9; for (const att of [2, 0.8]) { const S = new Volant({ combi }); S.aile = this.aile; S.x = this.x; S.y = this.y; S.z = this.z; S.hl = {}; S.lacher(combi, cap); let tv = 0; for (let t = 0; t < 9 && tv < 4; t += 1 / 30) { if (t > att && !S.ouv && S.etat === 'saut') S.deplier(); S.step(1 / 30, {}); if (S.etat === 'vol') tv += 1 / 30; else if (S.etat !== 'saut') { marge = -1; break; } if (S.ev.some(e => e.t === 'accident')) { marge = -1; break; } if (S.ouv || tv) marge = Math.min(marge, S.y - R.sol(S.x, S.z)); } if (marge < 9) break; } if (marge >= 9 && (!m || marge > m.marge)) m = { cap, marge }; } return m;
  }
  falaise(combi) {
    const P = PROFIL[combi] ||= profil(combi); let m = null, s = -9; for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, sc = Math.cos(wrap(a - this.cap)); if (sc <= s) continue; const x = Math.sin(a), z = Math.cos(a); let ok = true, haut = 0, vide = 0; for (const [t, d, b] of P) { const px = this.x + x * d, pz = this.z + z * d; if (px < 60 || pz < 60 || px > R.TAILLE - 60 || pz > R.TAILLE - 60) { ok = false; break; } const g = R.sol(px, pz), c = this.y - b - g; if (c < Math.min(4, t * 1.6 - 0.5)) { ok = false; break; } haut = Math.max(haut, c); if (d < 45) vide = this.y - g; if (haut > 46) { ok = true; break; } if (c < 30) for (const o of voisins(px, pz, 6)) if (o.top > this.y - b - 2 && Math.hypot(o.x - px, o.z - pz) < o.r + 2.2) { ok = false; break; } if (!ok) break; } if (ok && haut > 46) { s = sc; m = { cap: a, vide, haut }; } } return m;
  }
  // ── en vol
  voler(dt) {
    const A = this.aile, { F, U } = this; this.tvol += dt; air(this.x, this.y + 5, this.z, this.vent); const s = this.ia ? 0 : secousse(this.x, this.y, this.z, this.t, this.vent); let W = this.vent, rx = this.vx - W.x, ry = this.vy - (W.y + s * 0.8), rz = this.vz - W.z, va = Math.hypot(rx, ry, rz) || 0.01;
    if (this.sat || this.hel) { this.special(dt); return this.sol(dt); }
    F.x = rx / va; F.y = ry / va; F.z = rz / va; let k = dot(U, F); U.x -= F.x * k; U.y -= F.y * k; U.z -= F.z * k; let l = Math.hypot(U.x, U.y, U.z) || 1; U.x /= l; U.y /= l; U.z /= l;
    const Rx = F.y * U.z - F.z * U.y, Ry = F.z * U.x - F.x * U.z, Rz = F.x * U.y - F.y * U.x;   // droite du pilote
    const q0 = va / A.v0, q = q0 * q0, dif = this.fd - this.fg, bm = (this.fd + this.fg) / 2, phi = Math.atan2(-Ry, U.y), gam = Math.asin(clamp(F.y, -1, 1)); this.phi = phi; this.gam = gam; this.va = va;
    // looping : passé la verticale, le rappel ne sait plus où est le haut
    if (!this.boucle && gam > 1.05 && va > 6 && bm > 0.5) { this.boucle = 1; this.tr.lp = 0; } else if (this.boucle === 1 && U.y < -0.2) this.boucle = 2; else if (this.boucle && U.y > 0.35 && gam < 0.6) { if (this.boucle === 2 && gam < -0.1) { this.figure('loop', 'Looping', 950); } if (gam < -0.1 || this.boucle === 1) this.boucle = 0; }
    if (Math.abs(dif) > 0.72 && Math.sign(dif) === Math.sign(phi)) this.spi = Math.min(1, (this.spi || 0) + dt / 4.2); else this.spi = damp(this.spi || 0, 0, 2.2, dt);   // virage tenu : la spirale s'engage
    const lim = lerp(0.8, 1.2, smooth(1, 2.1, q)) * A.vir + 0.5 * this.spi, mx = 1.16 + 0.17 * (A.vir - 0.84) / 0.26, cible = clamp(dif * lim * 1.08, -mx, mx), K = 2.7 * A.viv, C = 1.12 * Math.sqrt(A.viv), rap = this.boucle ? 0 : clamp(q, 0.25, 1.3) * smooth(0, 0.35, Math.cos(gam)); let e = cible - phi; e = clamp(e, -1.6, 1.6); if (this.cab) this.p -= this.p * Math.min(1, 6 * dt);
    this.p += (K * e * rap - C * this.p + s * 1.5 * (this.vent.th > 0.3 ? 1 : 0.6)) * dt; this.p = clamp(this.p, -3.4, 3.4); const dp = this.p * dt; U.x += Rx * dp; U.y += Ry * dp; U.z += Rz * dp; l = Math.hypot(U.x, U.y, U.z); U.x /= l; U.y /= l; U.z /= l;
    // décrochage : freins au fond trop longtemps, à basse vitesse
    if (!this.dec) { this.tdec = bm > 0.88 && q0 < 0.78 && !this.boucle && !this.cab && this.h > 5 ? this.tdec + dt : Math.max(0, this.tdec - dt * 2); if (this.tdec > A.dec) { this.dec = 1e-3; this.ev.push({ t: 'decroche' }); } } else { this.dec += dt; if (bm < 0.4 && this.dec > 0.5) { if (this.dec > 0.9) this.tr.dec = this.t; this.dec = 0; this.tdec = 0; } }
    // portance et traînée, en unités de poids ; le pilote pendu sous l'aile amortit le tangage
    const sym = Math.min(this.fg, this.fd) + 0.26 * Math.abs(dif); let cl = 1 + 0.98 * Math.min(sym, 0.92) - A.acc * 0.95 * this.acc; const pend = smooth(1.05, 0.45, Math.abs(gam)) * Math.max(0, U.y); const cab = sym > 0.55 && (q > 1.42 || this.boucle); this.cab = cab || this.cab && sym > 0.55 && gam > 0.1; cl += this.cab ? 1.15 : 1.25 * clamp(-1 / A.fin - gam, -0.4, 0.55) * pend; let cd = (0.55 + 0.45 * cl * cl + 0.95 * sym * sym * (this.cab ? 0.1 : 1) + 0.22 * dif * dif) / A.fin; if (this.dec) { cl = 0.3; cd = 0.95; } cl = Math.max(0.12, cl);
    const L = Math.min(5.6, cl * q) * G, D = Math.min(3, cd * q) * G; this.charge = L / G; const po = this.boucle ? 2.6 - D : -D; this.vx += (U.x * L + F.x * po) * dt; this.vy += (U.y * L + F.y * po - G * (ADM.grav ?? 1)) * dt; this.vz += (U.z * L + F.z * po) * dt;
    // bord du domaine : le vent ramène vers l'intérieur
    const T = R.TAILLE; this.bord(dt);
    this.x = clamp(this.x + this.vx * dt, 3, T - 3); this.y += this.vy * dt; this.z = clamp(this.z + this.vz * dt, 3, T - 3); const c0 = this.cap; if (Math.hypot(F.x, F.z) > 0.25) { if (this.boucle) { /* le cap reste celui de l'entrée */ } else this.cap = Math.atan2(F.x, F.z); } this.lacet = wrap(this.cap - c0); this.suivi(dt, phi, dif, bm, q0); this.sol(dt);
  }
  bord(dt) { const B = 130, T = R.TAILLE, k = this.etat === 'saut' ? 0.3 : 0.075, bx = Math.max(0, B - this.x) - Math.max(0, this.x - T + B), bz = Math.max(0, B - this.z) - Math.max(0, this.z - T + B); this.hors = Math.max(Math.abs(bx), Math.abs(bz)) / B; if (this.hors > 0) { this.vx += bx * k * dt; this.vz += bz * k * dt; } }
  // figures reconnues d'après la trajectoire
  suivi(dt, phi, dif, bm, q0) {
    const T = this.tr, ap = Math.abs(phi), sg = Math.sign(phi); if (this.boucle) return;
    // 360 engagés : tours complets fortement inclinés
    if (ap > 0.92 && (!T.s || T.s === sg)) { T.s = sg; T.a += Math.abs(this.lacet); if (T.a > TAU) { T.a -= TAU; T.n++; this.figure('360', T.n > 1 ? `360 engagé ×${T.n}` : '360 engagé', 170 + 45 * Math.min(4, T.n)); } } else if (ap < 0.7) { T.a = 0; T.n = 0; T.s = 0; }
    // wing-over : on passe d'un côté à l'autre, chaque fois bien incliné
    if (sg !== T.sg) { if (T.pic > 0.95 && T.avant > 0.8 && T.tour < 3.6 && this.t - T.t < 6) { const g = Math.min(T.pic, T.avant + 0.15); this.figure('wo', g > 1.5 ? 'Wing-over parfait' : g > 1.22 ? 'Grand wing-over' : 'Wing-over', 160 + (g - 0.95) * 620); } T.avant = T.pic; T.t = this.t; T.sg = sg; T.pic = 0; T.tour = 0; } T.pic = Math.max(T.pic, ap); T.tour = (T.tour || 0) + Math.abs(this.lacet);
    if (T.dec && this.t - T.dec > 1.6 && this.vy > -6) { T.dec = 0; this.figure('dec', 'Décrochage maîtrisé', 420); }
    // entrée en SAT : spirale rapide, commande intérieure au fond, puis l'autre à moitié ; en hélico : très lent, puis on relâche un seul côté
    const int = phi > 0 ? this.fd : this.fg, ext = phi > 0 ? this.fg : this.fd; this.ts = ap > 0.85 && q0 > 1.18 && int > 0.86 && ext > 0.42 && ext < 0.9 ? (this.ts || 0) + dt : 0; if (this.ts > 0.22) { this.sat = sg; this.tours = 0; this.ts = 0; this.ev.push({ t: 'sat' }); }
    if (this.fg > 0.72 && this.fd > 0.72 && q0 < 0.86) this.lent = this.t; const un = Math.max(this.fg, this.fd), autre = Math.min(this.fg, this.fd); if (!this.dec && this.t - (this.lent ?? -9) < 0.75 && un > 0.72 && autre < 0.3 && q0 < 0.95) { this.hel = this.fd > this.fg ? 1 : -1; this.tours = 0; this.lent = -9; this.ev.push({ t: 'helico' }); }
  }
  special(dt) { // rotations sur place : trajectoire imposée, sortie en relâchant
    const W = this.vent, sat = !!this.sat, k = this.sat || this.hel, om = -k * (sat ? 2.7 : 3.5) * Math.sqrt(this.aile.viv), c = this.cap = wrap(this.cap + om * dt); this.tours += Math.abs(om) * dt / TAU; this.lacet = om * dt; const ra = sat ? 4.2 : 1.2, vt = Math.abs(om) * ra; const v = { x: Math.sin(c) * vt + W.x, y: (sat ? -7.6 : -4.6) + W.y, z: Math.cos(c) * vt + W.z }, a = Math.min(1, 5 * dt); this.vx += (v.x - this.vx) * a; this.vy += (v.y - this.vy) * a; this.vz += (v.z - this.vz) * a; this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt;
    const phi = this.phi = damp(this.phi, k * (sat ? 1.75 : 0.22), 5, dt), F = this.F, U = this.U, dx = -Math.cos(c), dz = Math.sin(c); F.x = Math.sin(c); F.y = sat ? -0.35 : -0.05; F.z = Math.cos(c); const l = Math.hypot(1, F.y); F.x /= l; F.y /= l; F.z /= l; U.x = dx * Math.sin(phi); U.y = Math.cos(phi); U.z = dz * Math.sin(phi); this.va = Math.hypot(vt, 6); this.charge = sat ? 2.4 : 1.1; this.p = 0;
    const int = k > 0 ? this.fd : this.fg, ext = k > 0 ? this.fg : this.fd, tenu = sat ? int > 0.62 && ext > 0.22 : int > 0.5 && ext < 0.5; if (!tenu || this.h < 14) { const T = this.tours; if (T >= 0.9) this.figure(sat ? 'sat' : 'helico', `${sat ? 'SAT' : 'Hélico'}${T >= 1.9 ? ` ×${Math.floor(T + 0.1)}` : ''}`, (sat ? 380 : 420) + 210 * Math.min(6, T - 1)); this.sat = this.hel = 0; this.tours = 0; this.finVol(); const v1 = this.aile.v0 * (sat ? 1.15 : 0.7); this.vx = Math.sin(c) * v1 + W.x; this.vz = Math.cos(c) * v1 + W.z; this.phi = clamp(this.phi, -0.9, 0.9); U.x = dx * Math.sin(this.phi); U.y = Math.cos(this.phi); U.z = dz * Math.sin(this.phi); }
  }
  sol(dt) { // proximité, obstacles, contact
    const sa = this.etat === 'saut', ea = R.eau(this.x, this.z), y = R.sol(this.x, this.z) + (ea > 0.55 ? ea : 0); this.h = this.y - y; this.v = Math.hypot(this.vx, this.vz); this.vario = damp(this.vario, this.vy, 3, dt); if (this.combo.length && (this.tcombo -= dt) <= 0) this.encaisser();
    if (this.h < 60) { let m = this.h; for (const [a, d] of [[0, 1], [0.9, 1], [-0.9, 1], [1.57, 1], [-1.57, 1]]) { const r = 9 * d, g = R.sol(this.x + Math.sin(this.cap + a) * r, this.z + Math.cos(this.cap + a) * r); if (g > this.y - 3) m = Math.min(m, r * clamp((this.y + 4 - g) / 6 + 0.4, 0.15, 1)); } for (const o of voisins(this.x, this.z, 12)) if (o.top > this.y - 6) m = Math.min(m, Math.max(1, Math.hypot(o.x - this.x, o.z - this.z, Math.max(0, this.y - o.top)) - o.r)); this.prox = m; } else this.prox = this.h;
    if (ADM.inv) { if (this.h < 0) { this.y = y; this.vy = Math.max(this.vy, 0); } return; }
    if (this.h < 40 && !this.fant) for (const o of voisins(this.x, this.z, 6)) { const d = Math.hypot(o.x - this.x, o.z - this.z), ar = o.t === 'arbre'; if (this.y > o.top - (ar ? 1.6 : 0) || d > (ar ? clamp((o.top - this.y) * 0.24, 0.5, 2) : o.r + 0.35)) continue; if (ar && this.h > 2.5 && !sa) { this.accident('arbre', o); return; } this.accident('choc'); return; }
    if (this.h < 70 && !this.fant) for (const L of remontees) { const ex = this.x - L.bas[0], ez = this.z - L.bas[1], s = ex * L.dx + ez * L.dz, l = -ex * L.dz + ez * L.dx; if (s < 6 || s > L.len - 6 || Math.abs(Math.abs(l) - (L.larg || 2.4)) > 0.9) continue; const c = L.cable(s, 0).y; if (sa ? Math.abs(c - this.y - 0.4) < 1.3 : c > this.y + 0.3 && c < this.y + 6.5) { this.accident('cable'); return; } }
    if (this.h < 90 && !this.fant && !(this.lache && this.tsaut < 3)) for (const L of highlines) { const ex = this.x - L.ax, ez = this.z - L.az, s = ex * L.dx + ez * L.dz; if (s < 1 || s > L.len - 1 || Math.abs(-ex * L.dz + ez * L.dx) > 0.7) continue; const c = L.vide0(s); if (sa ? Math.abs(c - this.y - 0.4) < 1.3 : c > this.y + 0.3 && c < this.y + 6.5) { this.accident('cable'); return; } }
    if (this.y > y) return; if (sa) { if (this.tsaut < 0.7) { this.y = y; this.etat = 'sol'; this.v = 3; return; } this.accident(R.eau(this.x, this.z) > 0.55 ? 'eau' : 'sol'); return; } R.normale(this.x, this.z, n); const vn = -(this.vx * n.x + this.vy * n.y + this.vz * n.z), choc = vn + Math.max(0, Math.abs(this.phi) - 0.6) * 5 + ((this.dec > 0.3 || this.sat || this.hel) ? 4 : 0) + Math.max(0, this.v - 13.5) * 0.35, pt = R.pente(this.x, this.z);
    this.choc = choc; if (R.eau(this.x, this.z) > 0.55) { this.accident('eau'); return; } this.y = y; if (choc > 6.4 || pt > 1.35 && vn > 2.2) { this.accident('sol'); return; }
    this.perdu = this.perdre(); this.etat = 'course'; this.courir = false; this.n = { ...n }; this.ini(); this.v = Math.min(this.v, 14); this.ev.push({ t: 'pose', choc, v: this.v, tvol: this.tvol, perdu: this.perdu }); this.sat = this.hel = this.dec = this.boucle = 0; this.acc = 0;
  }
  accident(raison, o = null) { this.fig = null; this.froul = this.ftang = 0; if (this.etat === 'saut' && !this.ouv) this.gonfle = 0; const v = Math.hypot(this.vx, this.vy, this.vz), perdu = this.perdre(); this.etat = raison === 'arbre' ? 'arbre' : raison === 'eau' ? 'eau' : 'chute'; this.raison = raison; this.tch = 0; this.sat = this.hel = this.dec = this.boucle = 0; this.obst = o; this.courir = false; if (raison === 'arbre') this.vx = this.vz = this.vy = 0; else if (raison === 'eau') { const h = Math.hypot(this.vx, this.vz), k = Math.min(1, 11 / (h || 1)); this.vy = -clamp(2.2 - this.vy * 0.5 + h * 0.16, 2.5, 7.5); this.vx *= k; this.vz *= k; this.gonfle0 = this.gonfle; this.tp = 0; } else { this.vx *= -0.12; this.vz *= -0.12; this.vy = Math.min(this.vy, 0) * 0.3; } this.ev.push({ t: 'accident', raison, v, perdu, tvol: this.tvol }); }
  tomber(dt) { this.tch += dt; this.phi = damp(this.phi, 0, 2, dt); this.vario = 0; if (this.etat === 'arbre') { this.v = 0; return; } if (this.etat === 'eau') { this.tp += dt;   // glissade à la surface, plongeon, remontée comme un bouchon ; on ne sort jamais du plan d'eau
      const f = Math.exp(-1.7 * dt), nx = this.x + this.vx * dt, nz = this.z + this.vz * dt; if (R.eau(nx, nz) > 0.8) { this.x = nx; this.z = nz; } else this.vx = this.vz = 0; this.vx *= f; this.vz *= f; this.v = Math.hypot(this.vx, this.vz); this.gonfle = damp(this.gonfle, 0, this.tch < 0.5 ? 0.3 : 1.5, dt);
      const fond = R.sol(this.x, this.z), s = this.surf = fond + Math.max(0, R.eau(this.x, this.z)), c = Math.max(s - FLOTTE, fond); this.vy += (this.y > s ? -G : (c - this.y) * 15 - this.vy * 3) * dt; this.y += this.vy * dt; if (this.y < fond) { this.y = fond; this.vy = Math.max(0, this.vy); } this.h = 0; return; }
    const y = R.sol(this.x, this.z); this.vy = Math.max(this.vy - G * dt, -9); this.x += this.vx * dt; this.z += this.vz * dt; this.y += this.vy * dt; if (this.y <= y) { this.y = y; this.vy = 0; const f = Math.exp(-3 * dt); this.vx *= f; this.vz *= f; } this.h = this.y - y; this.v = Math.hypot(this.vx, this.vz); this.gonfle = damp(this.gonfle, 0, 1.6, dt); if (this.tch > 2.4 && this.y <= y + 0.01) { this.etat = 'sol'; this.v = 0; this.ini(); this.ev.push({ t: 'releve' }); } }
}
// chute type, bras neutres : [temps, distance, perte de hauteur] tous les quarts de seconde
function profil(combi) { const S = new Volant({ fant: true }), P = []; S.placer(1280, 1280, 0); S.sauter(combi, 0); S.y += 4000; const x0 = S.x, z0 = S.z, y0 = S.y; for (let i = 1; i <= 600; i++) { S.chuter(0.01); if (i % 25 === 0) P.push([i / 100, Math.hypot(S.x - x0, S.z - z0), y0 - S.y]); } return P; }
export { AIR };
