// La course à pied : allure, souffle, appuis, sauts. Pur calcul (testable dans Node). Le corps : 1 unité = 1 m, forces par kilo.
// Principe : l'allure choisie donne une vitesse de croisière, la pente la change ; l'énergie dépensée (coût réel de la course en pente) use ou rend le souffle.
import * as R from './relief.js?v=2'; import * as M from './monde.js?v=2'; import { clamp, lerp, smooth, wrap, damp } from './util.js?v=2'; import { pave } from './ville.js?v=2';
export const MET = { mouille: 0 };
export const REG = { vitesse: 1, souffle: 1, virage: 1 };   // réglages d'essai du panneau
export const ALLURES = [[0, 0, ''], [0.34, 2.15, 'Marche'], [0.67, 3.95, 'Trot'], [1, 5.7, 'Course'], [1.25, 7.2, 'Course vive'], [1.5, 8.9, 'Sprint']];   // [cran, m/s à plat, nom]
export const SEUIL = 18.75, RESERVE = 246;   // puissance tenable (W/kg) et réserve de souffle (J/kg)
const C0 = 3.6;
// coût d'un mètre de course selon la pente (Minetti 2002), en J/kg/m
export const cout = i => { i = clamp(i, -0.45, 0.45); return 155.4 * i ** 5 - 30.4 * i ** 4 - 43.3 * i ** 3 + 46.3 * i * i + 19.5 * i + C0; };
export const vPlat = a => { for (let i = 1; i < ALLURES.length; i++) if (a <= ALLURES[i][0]) return lerp(ALLURES[i - 1][1], ALLURES[i][1], (a - ALLURES[i - 1][0]) / (ALLURES[i][0] - ALLURES[i - 1][0])); return ALLURES.at(-1)[1]; };
export const nomAllure = v => v < 0.25 ? '' : v < 2.5 ? 'Marche' : v < 4.6 ? 'Trot' : v < 6.4 ? 'Course' : v < 8 ? 'Course vive' : 'Sprint';
export const effetPente = i => Math.min(1.42, Math.pow(C0 / cout(i), 0.62)) * (i > 0.45 ? smooth(1.2, 0.45, i) : 1);
// le terrain : [vitesse, appui (m/s tenables), coût], nom
export function terrain(x, z) {
  const se = R.sentier(x, z), eau = R.eau(x, z), pont = M.hSaut(x, z) > 0; if (pont) return { v: 1, app: 7.4, n: 'pont', se: 1, eau: -9 };
  if (eau > 0.08) return { v: lerp(0.75, 0.4, clamp(eau / 0.7)), app: 3.6, n: 'eau', se: 0, eau };
  if (pave(x, z)) return { v: 1, app: 7.6 * (1 - 0.1 * MET.mouille), n: 'pavé', se: 1, eau, pierre: 0, bois: 0 };
  const bois = R.bois(x, z), haut = smooth(200, 250, R.sol(x, z)), pierre = Math.max(R.rugosite(x, z), (1 - se) * haut * 0.8), br = se < 0.4 ? M.broussaille(x, z) : 0;
  const v = lerp(lerp(0.88, 0.76, bois), 1, se) * lerp(1, 0.84, pierre) * (br ? 0.55 : 1), app = lerp(lerp(5.6, 4.7, bois), 7.4, se) * lerp(1, 0.62, pierre) * (1 - 0.12 * MET.mouille) * (br ? 0.8 : 1);
  return { v, app, n: br ? 'broussaille' : pierre > 0.5 ? 'pierrier' : se > 0.5 ? 'sentier' : bois > 0.35 ? 'forêt' : 'herbe', se, eau, pierre, bois };
}
export class Coureur {
  constructor() { this.ev = []; this.poser(0, 0, 0); }
  poser(x, z, cap) { Object.assign(this, { x, z, cap, y: M.hauteur(x, z), v: 0, vy: 0, air: false, souffle: 1, vide: false, eq: 0, treb: 0, ph: 0, pente: 0, P: 0, allure: 0, vire: 0, dist: 0, dplus: 0, yMin: M.hauteur(x, z), T: terrain(x, z), tAir: 0 }); }
  // cmd : { dir: cap voulu ou null, allure: 0…1,5 (1 : course, 1,5 : sprint), saut }
  pas(cmd, dt) {
    const fx = Math.sin(this.cap), fz = Math.cos(this.cap), e = 0.8, T = this.T = terrain(this.x, this.z);
    const i = (M.hauteur(this.x + fx * e, this.z + fz * e) - M.hauteur(this.x - fx * e, this.z - fz * e)) / (2 * e); this.pente = damp(this.pente, i, 9, dt);
    this.treb = Math.max(0, this.treb - dt);
    // allure demandée, bornée quand on n'a plus de souffle
    let a = cmd.dir === null ? 0 : clamp(cmd.allure, 0, 1.5); if (this.vide) a = Math.min(a, 0.28); this.allure = a;
    const p = this.pente, vv = Math.min(10.5, vPlat(a) * REG.vitesse * effetPente(p) * T.v * (this.treb > 0 ? 0.35 : 1) * lerp(0.86, 1, smooth(0, 0.3, this.souffle)) * (cmd.dir === null ? 1 : lerp(1, 0.45, smooth(0.9, 2.2, Math.abs(wrap(cmd.dir - this.cap))))));
    // virage : on tourne d'autant moins vite qu'on court vite
    let tour = 0; if (cmd.dir !== null) { const d = wrap(cmd.dir - this.cap), m = (this.v < 0.6 ? 7 : lerp(5.2, 2.3, smooth(1, 6, this.v))) * REG.virage * (this.air ? 0.25 : 1); tour = clamp(d * 6, -m, m); this.cap = wrap(this.cap + tour * dt); } this.vire = damp(this.vire, tour, 8, dt);
    if (!this.air) this.v += clamp(vv - this.v, -(cmd.dir === null ? 4.6 : 3) * dt, (p < -0.05 ? 3.1 : a > 1 ? 2.9 : 2.3) * dt);
    // souffle
    this.P = this.air ? SEUIL * 0.6 : 1.2 + cout(p) * this.v * (2 - T.v) * 0.95; this.souffle = clamp(this.souffle + (SEUIL - this.P) / RESERVE * dt * (this.P > SEUIL ? 1 / REG.souffle : 0.8));
    if (this.souffle <= 0 && !this.vide) { this.vide = true; this.ev.push(['vide']); } else if (this.vide && this.souffle > 0.36) { this.vide = false; this.ev.push(['repris']); }
    // appuis : trop vite pour le terrain, la pente ou le virage, on finit par trébucher
    // sur du plat, un bon sol tient le sprint : le sentier longtemps, l'herbe rase quelques secondes
    const plat = smooth(-0.14, -0.02, p) * (T.app >= 5 ? lerp(1.4 * (1 - (T.bois || 0)), 1.7, T.se) * (1 - (T.pierre || 0)) : 0);
    const lim = this.lim = (T.app + plat) * 1.07 * (1 - 0.95 * Math.max(0, -p - 0.18)) * (1 - 0.12 * Math.min(1, Math.abs(this.vire) * this.v / 9)) * lerp(0.86, 1, smooth(0, 0.35, this.souffle)), ex = this.v / Math.max(2.2, lim) - 1;
    if (!this.air) this.eq = clamp(this.eq + (ex > 0 ? ex * 2.6 + 0.12 : -0.55) * dt, 0, 1); if (this.eq >= 1) { this.eq = 0.25; this.treb = 1; this.v *= 0.4; this.souffle = Math.max(0, this.souffle - 0.05); this.ev.push(['trebuche']); }
    if (cmd.saut && !this.air && this.treb <= 0) { this.air = true; this.vy = 3.4; this.souffle = Math.max(0, this.souffle - 0.012); this.tAir = 0; this.ev.push(['saut']); }
    // déplacement
    const gx = Math.sin(this.cap), gz = Math.cos(this.cap); let X = this.x + gx * this.v * dt, Z = this.z + gz * this.v * dt; X = clamp(X, 6, R.TAILLE - 6); Z = clamp(Z, 6, R.PROF - 6);
    const h0 = M.hauteur(this.x, this.z), h1 = M.hauteur(X + gx * 0.8, Z + gz * 0.8), mur = this.v > 0 && (h1 - h0) / (this.v * dt + 0.8) > 1.35; if (R.eau(X, Z) > 0.95 && M.hSaut(X, Z) <= 0 || mur && !this.air) { this.v = Math.min(this.v, 0.4) * 0.9; if (R.eau(X, Z) > 0.95) { X = this.x; Z = this.z; this.ev.push(['profond']); } else { const nx = R.bil(R.NX, X, Z), nz = R.bil(R.NZ, X, Z); X = this.x + nx * dt * 1.2; Z = this.z + nz * dt * 1.2; } }
    for (const o of M.voisins(X, Z, 3.4)) { if (!o.r || this.air && o.t === 'roc' && this.y > R.sol(o.x, o.z) + o.h * 0.8) continue; const dx = X - o.x, dz = Z - o.z, d = Math.hypot(dx, dz), m = o.r * (o.t === 'roc' ? 0.82 : 1) + 0.28; if (d < m && d > 1e-4) { const face = -(dx * gx + dz * gz) / d; if (o.t === 'roc' && o.s < 0.5) { continue; } X = o.x + dx / d * m; Z = o.z + dz / d * m; if (face > 0.8 && this.v > 3.4) { this.ev.push(['choc', o.t]); this.v *= 0.45; this.eq = Math.min(0.9, this.eq + 0.4); } else if (face > 0.3) this.v *= 1 - 2.4 * face * dt; } }
    // murs : maisons, remparts, parapets. On glisse le long, on s'arrête de face
    for (let tour = 0; tour < 2; tour++) for (const o of M.mursPres(X, Z)) { const dx = X - o.x, dz = Z - o.z, u = dx * o.ca - dz * o.sa, w = dx * o.sa + dz * o.ca, r = 0.3, du = Math.abs(u) - o.hw, dw = Math.abs(w) - o.hd; if (du >= r || dw >= r) continue; let nu = 0, nw = 0, e; if (du > 0 && dw > 0) { const l = Math.hypot(du, dw); if (l >= r) continue; nu = du / l * Math.sign(u); nw = dw / l * Math.sign(w); e = r - l; } else if (du > dw) { nu = Math.sign(u) || 1; e = r - du; } else { nw = Math.sign(w) || 1; e = r - dw; }
      const nx = nu * o.ca + nw * o.sa, nz = -nu * o.sa + nw * o.ca, face = -(nx * gx + nz * gz); X += nx * e; Z += nz * e; if (tour) continue; if (face > 0.8 && this.v > 3.4) { this.ev.push(['choc', 'mur']); this.v *= 0.45; this.eq = Math.min(0.9, this.eq + 0.3); } else if (face > 0.25) this.v *= 1 - Math.min(0.5, 2 * face * dt); }
    const d = Math.hypot(X - this.x, Z - this.z); this.x = X; this.z = Z; this.dist += d; const y = M.hauteur(X, Z);
    if (this.air) { this.tAir += dt; this.vy -= 9.81 * dt; this.y += this.vy * dt; if (this.y <= y) { this.y = y; this.air = false; this.eq = clamp(this.eq + Math.max(0, -this.vy - 3.6) * 0.16); this.ev.push(['pose', -this.vy]); this.vy = 0; } } else this.y = y;
    if (y > this.yMin + 1.5) { this.dplus += y - this.yMin; this.yMin = y; } else if (y < this.yMin) this.yMin = y;
    // foulée : la phase avance avec la distance, un pas par demi-tour
    const pasL = (0.42 + 0.25 * clamp(this.v, 0.8, 5.7) + 0.11 * Math.max(0, this.v - 5.7)) * lerp(1, 0.72, smooth(0.1, 0.45, p)); const a0 = Math.floor(this.ph / Math.PI); if (!this.air) this.ph += d / pasL * Math.PI; if (Math.floor(this.ph / Math.PI) !== a0) this.ev.push(['pas', T.n, this.v]);
  }
}
// suivre le sentier : cap à prendre pour rester dessus, dans le sens où l'on court (null hors sentier)
export function suivreSentier(S) { const q = M.proche(S.x, S.z, 5); if (!q) return null; const a = Math.atan2(q.q.dx, q.q.dz), k = Math.abs(wrap(a - S.cap)) < Math.PI / 2 ? 1 : -1, s = q.s + k * (3 + S.v * 0.7); if (s < 1 || s > q.p.len - 1) return null; const b = M.surPiste(q.p, s); return Math.atan2(b.x - S.x, b.z - S.z); }
