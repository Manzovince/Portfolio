// Physique du kayak : cinq points de coque poussés par l'eau, coups de pagaie, gîte, dessalage. Sans affichage.
import { clamp, damp, smooth, wrap } from './util.js?v=14';
import { lit, surface, lire, vitesse } from './riviere.js?v=14'; import { BATEAUX } from './flotte.js?v=14';
const POINTS = [-1.25, -0.65, 0, 0.65, 1.25], G = 9.81, COUP = 0.4;   // COUP : durée d'un coup de pagaie, en secondes
// force : poussée d'un coup ; vire : rotation d'un coup, multipliée selon l'enchaînement (alterne : après un coup de l'autre côté, seul : après une pause, repete : même côté)
export const REG = { force: 2.4, vire: 2.8, alterne: 0.5, seul: 0.75, repete: 1.05, plante: 2.6, gite: 0.54, seuil: 0.98, secours: 4, cadence: 0.46, elan: 0.32 };   // cadence : temps entre deux coups quand on tient les deux côtés
// élan : à force d'alterner, chaque coup pousse davantage. Il monte du 5e au 16e coup enchaîné, jusqu'à force × (1 + REG.elan) ; deux coups du même côté en retirent les deux tiers, une pause le laisse retomber, un coup arrière l'annule. La rotation n'en dépend pas
const RYTHME = 0.9, elanDe = n => clamp((n - 4) / 12);   // RYTHME : au-delà de ce temps entre deux coups, en secondes, la série se perd
export const LEASH = 2.3;   // longueur du leash du paddle, en mètres
const GA = 0, DR = 1, sens = c => c === GA ? 1 : -1;   // côté gauche = +1 (x positifs quand on descend)
export class Kayak {
  constructor() { this.bruit = []; this.genoux = false; this.m = BATEAUX.riviere; this.reset(); }   // m : le bateau choisi, ses multiples s'appliquent aux réglages de REG
  reset(x = 0, z = 0, cap = 0) {
    Object.assign(this, { x, z, y: surface(x, z, 0), vy: 0, cap, vx: lire(x, z, 0), vz: lire(x, z, 1), r: 0, gite: 0, vg: 0, tang: 0, vt: 0, tenu: [false, false], auto: false, depuis: [0, 0], coup: null, suivant: null, dernier: 1, tCoup: -9, serie: 0, t: 0,
      etat: 'droit', tE: 0, abri: 0, coince: 0, pousse: 0, prises: 0, prx: 0, prz: 0, dx: 1e6, dz: 1e6, essais: [], px: 0, pz: 0, touche: 0, rel: 0, relav: 0, ecume: 0, choc: 0, coups: 0, dessalages: 0, esquimautages: 0, fort: 0, bord: 0, nage: null }); this.eau = { u: 0, v: 0 }; }
  // ── gestes : appuyer donne un coup tout de suite ; rester appuyé d'un côté laisse la pagaie plantée, des deux côtés (ou auto, la flèche du haut) enchaîne les coups gauche-droite ; glisser vers le bas pendant le coup le transforme en coup arrière
  appui(c, type = 1) {
    this.tenu[c] = true; this.depuis[c] = this.t; if (this.etat !== 'droit') return;
    if (this.coup && this.coup.t < COUP * 0.72) { this.suivant = { c, type }; return; } this.frappe(c, type);
  }
  relache(c) { this.tenu[c] = false; this.depuis[1 - c] = this.t; }   // l'autre pagaie ne se plante pas aussitôt
  alterne() { return this.etat === 'droit' && (this.auto || (this.tenu[0] && this.tenu[1])); }
  arriere(c) { if (this.coup && this.coup.c === c && this.coup.t < 0.3) { this.coup.type = -1; this.coup.elan = 1; this.serie = 0; this.coup.tour = 0.9; this.coup.t = Math.min(this.coup.t, 0.06); } else if (this.suivant && this.suivant.c === c) this.suivant.type = -1; }
  get elan() { return elanDe(this.serie); }
  // ── paddle : debout ou à genoux, au choix ; on ne tombe que dans le fort (écume, ou courant très rapide)
  get pose() { return this.m[this.genoux ? 'genoux' : 'debout']; }
  tomber(sens, face = 0) {
    this.etat = 'retourne'; this.tE = this.bord = 0; this.dessalages++; this.sensG = sens; this.coup = this.suivant = null; const sx = Math.sin(this.cap), cz = Math.cos(this.cap), l = face ? 0.5 * sens : 1.9 * sens, a = face * 1.9;
    this.nage = { x: this.x, z: this.z, y: this.y, vx: this.vx + cz * l + sx * a, vz: this.vz - sx * l + cz * a, face, plouf: false, monte: false };
  }
  // le nageur : emporté par l'eau, retenu par le leash, puis il tire dessus pour revenir à la planche
  nager(dt, t, gx, gz) {
    const N = this.nage, w = vitesse(N.x, N.z, {}), dx = this.x - N.x, dz = this.z - N.z, d = Math.hypot(dx, dz) || 1e-3, tire = this.etat === 'releve';
    if (!N.plouf && this.tE > 0.36) { N.plouf = true; this.bruit.push({ n: 'plouf', f: 1 }); }
    if (tire) { const c = 1 - Math.exp(-7 * dt); N.vx += (this.vx + dx / d * 2.6 - N.vx) * c; N.vz += (this.vz + dz / d * 2.6 - N.vz) * c; } else { const c = 1 - Math.exp(-(N.plouf ? 2.6 : 0.6) * dt); N.vx += (w.u - N.vx) * c; N.vz += (w.v - N.vz) * c; }
    N.x += N.vx * dt; N.z += N.vz * dt;
    if (!tire && N.plouf && d < 0.75) { const s = (0.75 - d) * 3 * dt; N.x += gx * this.sensG * s; N.z += gz * this.sensG * s; }   // il ne reste pas sous la planche
    // leash tendu : le nageur et la planche se tirent l'un l'autre
    { const ex = N.x - this.x, ez = N.z - this.z, e = Math.hypot(ex, ez); if (e > LEASH) { const u = ex / e, v = ez / e, o = e - LEASH, r = (N.vx - this.vx) * u + (N.vz - this.vz) * v; N.x -= u * o; N.z -= v * o; if (r > 0) { N.vx -= u * r * 0.6; N.vz -= v * r * 0.6; this.vx += u * r * 0.3; this.vz += v * r * 0.3; } } }
    // rive et rochers : il faut un peu d'eau pour flotter, sinon il glisse vers le creux
    const ff = (a, b) => { const h = surface(a, b, t); return (h < -50 ? this.y - 0.05 : h) - lit(a, b); }, p = 0.5 - ff(N.x, N.z); if (p > 0) { const a = ff(N.x + 0.25, N.z) - ff(N.x - 0.25, N.z), b = ff(N.x, N.z + 0.25) - ff(N.x, N.z - 0.25), n = Math.hypot(a, b); if (n > 1e-4) { const e = Math.min(p / (n * 2), 3 * dt); N.x += a / n * e; N.z += b / n * e; } }
    const h = surface(N.x, N.z, t); N.y = damp(N.y, h < -50 ? this.y : h, 12, dt); N.d = Math.hypot(N.x - this.x, N.z - this.z);
  }
  frappe(c, type) { this.serie = type < 0 ? 0 : c === this.dernier ? this.serie / 2 : Math.min(16, this.serie + 1); this.coup = { c, elan: 1 + REG.elan * this.elan, t: 0, type, rend: c === this.dernier && type > 0 && this.t - this.tCoup < 1.1 ? 0.88 : 1, tour: type < 0 ? 0.9 : this.t - this.tCoup > 1.1 ? REG.seul : c === this.dernier ? REG.repete : REG.alterne }; this.tCoup = this.t; this.dernier = c; this.coups++; this.suivant = null; this.bruit.push({ n: 'pagaie', c, f: 1 }); }
  plantee(c) { return this.etat === 'droit' && !this.alterne() && this.tenu[c] && this.t - this.depuis[c] > COUP && !(this.coup && this.coup.c === c); }
  pas(dt, t) { let n = Math.max(1, Math.ceil(dt * 120)); for (const h = dt / n; n--; t += h) this.sous(h, t); }
  sous(dt, t) {
    this.t += dt; this.tE += dt; this.abri = Math.max(0, this.abri - dt); this.choc = Math.max(0, this.choc - dt * 2); this.touche = Math.max(0, this.touche - dt);
    if (this.etat !== 'droit') this.serie = 0; else if (this.t - this.tCoup > RYTHME) this.serie = Math.max(0, this.serie - dt * 6);
    const sx = Math.sin(this.cap), cz = Math.cos(this.cap), gx = cz, gz = -sx;   // avant (sx, cz) ; gauche du bateau (gx, gz)
    let ax = 0, az = 0, cr = 0, rl = 0, ra = 0, hs = 0, hav = 0, har = 0; const w = this.eau, droit = this.etat === 'droit';
    const H = [], m = this.m, L = m.long;
    for (const s0 of POINTS) { const s = s0 * L;
      const px = this.x + sx * s, pz = this.z + cz * s; vitesse(px, pz, w);
      const du = w.u - (this.vx + gx * this.r * s), dv = w.v - (this.vz + gz * this.r * s), av = du * sx + dv * cz, la = du * gx + dv * gz;
      const fa = av * m.av * (droit ? 0.42 + 0.16 * Math.abs(av) : 1.4), fl = la * m.lat * (1.5 + 0.55 * Math.abs(la)) * (droit ? 1 : 0.8);
      ax += (sx * fa + gx * fl) / 5; az += (cz * fa + gz * fl) / 5; cr += fl * s0 / L / 5; rl += la / 5; ra += av / 5;
      let h = surface(px, pz, t); if (h < -50) h = this.y - 0.05; H.push(h); hs += h / 5; if (s0 > 1) hav = h; if (s0 < -1) har = h;
    }
    // au-dessus du vide (grandes chutes) : l'eau n'a plus de prise, la coque file sur son élan et tombe
    const vole = this.y - hs > 2.7; if (vole) { this.air = (this.air || 0) + dt; ax = az = cr = rl = 0; } else if (this.air) { if (this.air > 0.15) this.bruit.push({ n: 'amerri', f: clamp(-this.vy / 11) }); this.air = 0; }
    this.rel = rl; this.relav = -ra;   // relav : vitesse du bateau par rapport à l'eau, vers l'avant
    // pente de l'eau : on glisse vers le bas
    const pa = (hav - har) / (2.5 * L), hg = surface(this.x + gx * 0.5, this.z + gz * 0.5, t), hd = surface(this.x - gx * 0.5, this.z - gz * 0.5, t), pl = hg < -50 || hd < -50 ? 0 : clamp(hg - hd, -0.7, 0.7);
    const g1 = -G * clamp(pa, -0.35, 0.35) * 0.8, g2 = -G * clamp(pl, -0.3, 0.3) * 0.5; if (!vole) { ax += sx * g1 + gx * g2; az += cz * g1 + gz * g2; }
    this.ecume = lire(this.x, this.z, 3);
    // pagaie
    const prise = 1 - 0.3 * smooth(0.5, 1, this.ecume); let appuiG = 0;
    if (this.coup) { const c = this.coup; c.t += dt; const e = Math.sin(Math.PI * clamp(c.t / COUP)) * Math.PI / 2 * prise * c.rend, f = REG.force * m.force * (m.sup ? this.pose[2] : 1) * e * (c.type > 0 ? c.elan : -0.85); ax += sx * f; az += cz * f; cr += -sens(c.c) * REG.vire * m.vire * e * c.type * c.tour; appuiG += sens(c.c) * 0.5;
      if (c.t >= COUP) { this.coup = null; if (this.suivant) this.frappe(this.suivant.c, this.suivant.type); } }
    if (this.alterne() && !this.coup && !this.suivant && this.t - this.tCoup >= REG.cadence) this.frappe(1 - this.dernier, 1);
    const P = [this.plantee(GA), this.plantee(DR)];
    if (P[0] || P[1]) { const f = -this.relav * 0.55, s = P[0] ? 1 : -1; ax += sx * f; az += cz * f; cr += s * REG.plante * m.vire * (0.55 + 0.5 * Math.min(2.4, Math.abs(this.relav))); appuiG += s; }
    const franc = droit && this.pousse > 0 && this.prises > 1; if (franc) { ax *= 0.3; az *= 0.3; cr *= 0.5; }   // appuyé sur la roche : l'eau a moins de prise, et on ne dessale pas
    this.vx += ax * dt; this.vz += az * dt; this.r += (cr * 1.25 - this.r * (droit ? 1.5 * m.axe : 1.1)) * dt; this.r = clamp(this.r, -3.2, 3.2);
    this.x += this.vx * dt; this.z += this.vz * dt; this.cap = wrap(this.cap + this.r * dt);
    // berges et rochers : chaque point de coque qui manque d'eau est repoussé vers l'eau profonde
    for (let k = 0; k < 5; k++) { const s = POINTS[k] * L, px = this.x + sx * s, pz = this.z + cz * s, f = (a, b) => H[k] - lit(a, b), p = m.tir - f(px, pz); if (p <= 0) continue; this.touche = 0.4;
      let nx = f(px + 0.25, pz) - f(px - 0.25, pz), nz = f(px, pz + 0.25) - f(px, pz - 0.25), n = Math.hypot(nx, nz); if (n < 1e-4) continue; nx /= n; nz /= n;
      const e = Math.min(p / (n * 2), 0.12); this.x += nx * e; this.z += nz * e; const vn = (this.vx + gx * this.r * s) * nx + (this.vz + gz * this.r * s) * nz;
      if (vn < 0) { const j = -vn * 1.25 * 0.6 * m.rebond, l = nx * gx + nz * gz; this.vx += nx * j; this.vz += nz * j; this.r += l * s * j * 0.55; if (m.sup && droit && s > 0 && this.fort > 0.3 && -vn > this.pose[3] && !franc && this.abri <= 0 && !this.nage) this.tomber(l > 0 ? 1 : -1, 1); if (vn < -0.8) { this.vg += -l * Math.min(1.6, -vn * 0.5); if (this.choc < 0.2) this.bruit.push({ n: 'choc', f: clamp(-vn / 4) }); this.choc = 1; } }
      const fr = Math.exp(-dt * 1.2); this.vx *= fr; this.vz *= fr; }
    if (droit) this.degager(dt, sx, cz);
    this.x = clamp(this.x, 4, 1148); this.z = clamp(this.z, 4, 2300);
    // hauteur et assiette : le bateau flotte, retombe après une bosse
    if (vole) this.vy -= G * dt; else this.vy += ((hs - this.y) * (this.y < hs ? 95 : 42) - this.vy * 9) * dt; this.y += this.vy * dt;
    this.vt += (((vole ? 0.75 * Math.atan2(this.vy, 3 + Math.hypot(this.vx, this.vz)) : Math.atan(pa)) - this.tang) * 70 - this.vt * 11) * dt; this.tang += this.vt * dt;
    // gîte : l'eau qui arrive par le côté mord la coque et fait pencher vers elle ; le pagayeur compense, la pagaie posée du bon côté aide
    if (m.sup) { const U = Math.hypot(this.eau.u, this.eau.v); this.fort = damp(this.fort, Math.max(smooth(0.1, 0.4, this.ecume), smooth(4.2, 5.6, U)), 3, dt); }
    if (this.nage) this.surLeash(dt, t, sx, cz);
    else if (droit && m.sup) {
      // sur la planche, chaque coup de pagaie et la pagaie posée rattrapent l'équilibre ; hors du fort, on vacille sans tomber
      const [gi, se] = this.pose, c = REG.gite * gi * -rl * (0.75 + 0.18 * Math.abs(rl)) * (this.pousse > 0 && this.prises > 1 ? 0.12 : this.abri > 0 ? 0.35 : 1), aide = appuiG * c > 0 ? 0.66 : appuiG || this.t - this.tCoup < 0.7 ? 0.82 : 1, rem = this.fort * gi * 0.14 * (Math.sin(this.t * 3.1) + 0.7 * Math.sin(this.t * 5.3 + 1)), lim = REG.seuil * se;
      this.vg += (((c + rem) * aide - Math.atan(pl) * 0.75 - this.gite) * 26 - this.vg * 5) * dt; this.gite += this.vg * dt; const g = franc ? 0.55 : this.fort < 0.3 ? 0.75 * lim : 9;
      if (Math.abs(this.gite) > g) { this.gite = clamp(this.gite, -g, g); this.vg *= 0.5; } else if (Math.abs(this.gite) > lim) { this.bord += dt; if (this.bord > 0.3 || Math.abs(this.gite) > lim * 1.45) this.tomber(Math.sign(this.gite)); }
      if (Math.abs(this.gite) <= lim) this.bord = Math.max(0, this.bord - dt * 2);   // bord : temps passé au-delà de la limite ; un à-coup bref se rattrape
    } else if (droit) {
      const c = REG.gite * m.gite * -rl * (0.75 + 0.18 * Math.abs(rl)) * (this.pousse > 0 && this.prises > 1 ? 0.12 : this.abri > 0 ? 0.4 : 1), aide = appuiG * c > 0 ? 0.68 : 1, but = c * aide - Math.atan(pl) * 0.75;
      this.vg += ((but - this.gite) * 26 - this.vg * 5) * dt; this.gite += this.vg * dt;
      if (franc) this.gite = clamp(this.gite, -0.6, 0.6); else if (Math.abs(this.gite) > REG.seuil * m.seuil) { this.etat = 'retourne'; this.tE = 0; this.dessalages++; this.sensG = Math.sign(this.gite); this.coup = this.suivant = null; this.bruit.push({ n: 'plouf', f: 1 }); }
    } else if (this.etat === 'retourne') { this.gite = damp(this.gite, this.sensG * Math.PI, 7, dt); this.vg = 0; if (this.tE > 0.7 && this.tenu[0] && this.tenu[1] || this.tE > REG.secours) { if (this.tE <= REG.secours) this.esquimautages++; this.etat = 'releve'; this.tE = 0; this.bruit.push({ n: 'releve', f: 1 }); } }
    else { const u = clamp(this.tE * m.roule / 0.75); this.gite = this.sensG * Math.PI * (1 - u * u * (3 - 2 * u)); if (u >= 1) { this.etat = 'droit'; this.gite = this.vg = 0; this.abri = 2; this.tenu = [false, false]; this.surPlace(sx, cz); } }
  }
  // après la chute : la planche se remet à plat, les deux côtés appuyés (ou quatre secondes) ramènent le nageur, qui se hisse dessus
  surLeash(dt, t, sx, cz) {
    const N = this.nage; this.gite = damp(this.gite, 0, 3.5, dt); this.vg = 0; this.nager(dt, t, cz, -sx);
    if (this.etat === 'retourne') { if (this.tE > 0.7 && this.tenu[0] && this.tenu[1] || this.tE > REG.secours) { this.etat = 'releve'; this.tE = 0; } return; }
    if (!N.monte) { if (N.d < 0.62 || this.tE > 2.2) { N.monte = true; N.x0 = N.x - this.x; N.z0 = N.z - this.z; this.tE = 0; this.bruit.push({ n: 'releve', f: 1 }); } return; }
    if (this.tE < 1) return; this.etat = 'droit'; this.nage = null; this.gite = this.vg = this.fort = 0; this.abri = 2.5; this.tenu = [false, false]; this.surPlace(sx, cz);
  }
  // redressé au même endroit que la fois d'avant, contre la roche : on se repousse
  surPlace(sx, cz) { if (this.touche > 0 && Math.hypot(this.x - this.dx, this.z - this.dz) < 2.5) { this.prises ||= 0; if (!this.prises) this.repousse(sx, cz); this.repousse(sx, cz); } this.dx = this.x; this.dz = this.z; }
  // collé contre un rocher ou la pointe d'une île par le courant : après trois secondes sans bouger, le pagayeur se repousse vers le côté où l'eau passe
  degager(dt, sx, cz) {
    if (this.prises && Math.hypot(this.x - this.prx, this.z - this.prz) > 4) { this.prises = 0; this.pousse = 0; }
    if (this.pousse > 0) { this.pousse -= dt; if (this.prises > 1) { if ((this.vise -= dt) < 0) { this.vise = 0.35; let m = -99; for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, X = Math.sin(a), Z = Math.cos(a), n = this.derive(X, Z, sx, cz) + 0.8 * (X * this.px + Z * this.pz); if (n > m) { m = n; this.nx = X; this.nz = Z; } } this.px = this.nx; this.pz = this.nz; } const e = 1 - Math.exp(-14 * dt); this.vx += (this.px * 3.2 - this.vx) * e; this.vz += (this.pz * 3.2 - this.vz) * e; } else { this.vx += this.px * 3.4 * dt; this.vz += this.pz * 3.4 * dt; } return; }
    const fort = Math.hypot(this.eau.u, this.eau.v) > 0.45 || Math.hypot(lire(this.x + sx, this.z + cz, 0), lire(this.x + sx, this.z + cz, 1)) > 0.45;
    this.coince = this.touche > 0 && fort && Math.hypot(this.vx, this.vz) < 0.45 ? this.coince + dt : Math.max(0, this.coince - dt * 2); if (this.coince < (this.prises ? 1.5 : 3)) return; this.repousse(sx, cz);
  }
  // où mène une poussée vers (X, Z), le courant reprenant ensuite la main : distance gagnée en quatre secondes, moins le temps passé contre la roche
  derive(X, Z, sx, cz) {
    let x = this.x, z = this.z, n = 0; const L = this.m.long, sec = (a, b) => surface(a, b, 0) - lit(a, b) < this.m.tir + 0.03, pas = 0.1;
    for (let i = 0; i < 40; i++) { const f = i < 15 ? 1 : 0, u = X * 2.4 * f + lire(x, z, 0) * (f ? 0.3 : 0.9), v = Z * 2.4 * f + lire(x, z, 1) * (f ? 0.3 : 0.9), a = x + u * pas, b = z + v * pas; let s = 0; for (const p of [-1, -0.5, 0.5, 1]) if (sec(a + sx * p * L, b + cz * p * L)) s++; n -= s * (f ? 0.12 : 0.04); if (sec(a, b)) { n -= 0.3; continue; } x = a; z = b; }
    return n + Math.min(8, Math.hypot(x - this.x, z - this.z)); }
  // toujours pris au même endroit (ou dessalé deux fois de suite sur place) : la poussée devient franche, et change de côté à chaque essai
  repousse(sx, cz) {
    if (!this.prises) { this.prises = 0; this.prx = this.x; this.prz = this.z; this.essais = []; } this.prises++;
    let m = -99; for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, X = Math.sin(a), Z = Math.cos(a); let n = 0, ok = 0; for (const r of [1.2, 2.2, 3.4, 5]) { const x = this.x + X * r, z = this.z + Z * r, p = surface(x, z, 0) - lit(x, z); if (p > 0.25) { ok++; n += Math.hypot(lire(x, z, 0), lire(x, z, 1)) + 0.35 * (lire(x, z, 0) * X + lire(x, z, 1) * Z); } else n -= 1; } if (this.prises > 1) { n = this.derive(X, Z, sx, cz); ok = 2; } for (const [u, v] of this.essais) n -= 6 * Math.max(0, u * X + v * Z); if (ok > 1 && n > m) { m = n; this.px = X; this.pz = Z; } }
    this.coince = 0; if (this.prises > 1) this.abri = 3.5; if (m > -99) { this.essais.push([this.px, this.pz]); this.pousse = this.prises > 1 ? 3 : 1.5; this.vise = 0.35; this.r += (this.px * cz - this.pz * sx) > 0 ? 0.8 : -0.8; this.abri = Math.max(2, this.abri); }
  }
}
