// Highline : tenir l'équilibre sur une sangle tendue au-dessus du vide, tomber, rester pendu à la longe, remonter. Sans affichage, testable avec Node (tools/highlines.mjs robots)
// Le corps est un pendule à l'envers : il s'écarte tout seul, de plus en plus vite, et chaque main le ramène de son côté. th : inclinaison, de -1 (gauche) à 1 (droite) ; au-delà, on tombe
import { clamp, lerp, smooth, damp, wrap } from './util.js?v=20'; import { air } from './air.js?v=20';
export const LONGE = 1.35, HANCHE = 1.04, HAUT = 0.95;   // longueur de la longe sous la sangle, hanches au-dessus des pieds, hauteur du chevalet (m)
const PLI = 0.012, CHARGE = 0.03, PI = Math.PI;   // creux de la sangle à vide, et creux ajouté par le marcheur au milieu, en part de la longueur
export function tendre(H, sol) {   // A et B : pieds des deux chevalets
  const [ax, az] = H.A, [bx, bz] = H.B, len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len, ya = sol(ax, az) + HAUT, yb = sol(bx, bz) + HAUT, L = { ...H, len, dx, dz, ax, az, ya, yb, cap: Math.atan2(dx, dz), vide: 0 };
  L.vide0 = s => lerp(ya, yb, s / len) - 4 * PLI * len * (s / len) * (1 - s / len); for (let s = 0; s < len; s += 1) L.vide = Math.max(L.vide, L.vide0(s) - sol(ax + dx * s, az + dz * s));
  L.bout = (e, r = 1.3) => e ? { x: bx + dx * r, z: bz + dz * r, cap: wrap(L.cap + PI) } : { x: ax - dx * r, z: az - dz * r, cap: L.cap };   // derrière chaque chevalet, tourné vers le vide
  return L;
}
// hauteur de la sangle en s, avec quelqu'un en sp qui pèse e (0 : personne, 1 : à l'équilibre)
export const creux = (L, sp) => 4 * CHARGE * L.len * (sp / L.len) * (1 - sp / L.len);
export function hauteur(L, s, sp, e) { if (sp === undefined) return L.vide0(s); const c = creux(L, sp) * e, k = s < sp ? s / Math.max(0.01, sp) : (L.len - s) / Math.max(0.01, L.len - sp), u = clamp(e); return lerp(L.ya, L.yb, s / L.len) - (lerp(L.ya, L.yb, s / L.len) - L.vide0(s)) * (1 - 0.6 * u) - c * k; }

export function monter(S, L, sens = 1) {
  const s = sens > 0 ? 0.4 : L.len - 0.4; Object.assign(S, { etat: 'highline', cap: sens > 0 ? L.cap : wrap(L.cap + PI), gonfle: 0, phi: 0, p: 0, bond: 0, vb: 0, vario: 0, va: 0, v: 0, fg: 0, fd: 0, acc: 0, prox: 99, tdec: 0, dec: 0 });
  S.hl = { L, sens, s, th: 0, om: 0, lat: 0, e: 0.4, ve: 0, t: 0, n: 0, ph: 'marche', gr: 1.6, g0: 1.6, a: Math.random() * 9, pas: 0, tr: 3 + Math.random() * 4, raf: null, d0: { x: S.x, y: S.y, z: S.z }, q: HANCHE, vq: 0, ps: 0, vps: 0, lx: 0, tp: 0, m: 0 }; placerSur(S); S.ev.push({ t: 'sangle', L, sens });
}
const droite = c => [-Math.cos(c), Math.sin(c)];
function placerSur(S) {   // du repère de la sangle au monde ; S.y : les pieds
  const h = S.hl, L = h.L, [rx, rz] = droite(S.cap), y = hauteur(L, h.s, h.s, h.e), lx = h.ph === 'marche' ? h.lat : h.lx, k = smooth(0, 0.55, h.t); let x = L.ax + L.dx * h.s + rx * lx, z = L.az + L.dz * h.s + rz * lx, f = h.ph === 'marche' ? y : y + h.q - HANCHE; h.y = y;
  if (k < 1) { x = lerp(h.d0.x, x, k); z = lerp(h.d0.z, z, k); f = lerp(h.d0.y, f, k); } S.x = x; S.y = f; S.z = z;
}
export function surSangle(S, dt, I, sol) {
  const h = S.hl, L = h.L, dif = S.fd - S.fg, bm = Math.min(S.fg, S.fd), [rx, rz] = droite(S.cap); h.t += dt; air(S.x, S.y + 1.5, S.z, S.vent); const lat = S.vent.x * rx + S.vent.z * rz, w = 9 * Math.sqrt(48 / L.len);
  h.ve += ((1 - h.e) * w * w - h.ve * 2.4) * dt; h.e += h.ve * dt;
  if (h.ph === 'marche') {
    h.gr = Math.max(0, h.gr - dt); const pret = 1 - h.gr / h.g0, t = h.t + h.a, ac = S.acc;
    // rafale : elle monte en une demi-seconde, pousse d'un côté, puis lâche
    if (h.raf) { h.raf.t += dt; if (h.raf.t > h.raf.d) { h.raf = null; h.tr = lerp(6, 11, Math.random()) / L.rafales; } } else if (L.rafales && (h.tr -= dt) < 0 && h.s > 6 && h.s < L.len - 6) { const c = Math.abs(lat) > 0.6 && Math.random() < 0.7 ? Math.sign(lat) : Math.random() < 0.5 ? -1 : 1; h.raf = { t: 0, d: 1.7, f: c * lerp(0.7, 1.15, Math.random()) }; S.ev.push({ t: 'rafale', cote: c }); }
    const rf = h.raf ? h.raf.f * smooth(0, 0.5, h.raf.t) * smooth(h.raf.d, h.raf.d - 0.6, h.raf.t) * 1.5 : 0, trouble = L.trouble * (0.5 * Math.sin(t * 0.83) + 0.4 * Math.sin(t * 1.9 + 1) + 0.25 * Math.sin(t * 3.7 + 2)) * (1 + ac * 0.6) + clamp(lat * 0.09, -0.3, 0.3) * L.vent + rf;
    h.om += (L.k * (1 - 0.4 * bm) * h.th - 1.15 * h.om + 3.3 * dif + trouble * pret * (1 - 0.35 * bm)) * dt; h.om = clamp(h.om, -2.6, 2.6); h.th += h.om * dt; if (h.gr > 0) h.th = clamp(h.th, -0.6, 0.6); const p = Math.abs(h.th);
    // on avance tout seul ; penché on ralentit, les deux mains basses on s'arrête, vers le haut on presse le pas
    const v = L.v * (1 - 0.8 * smooth(0.12, 0.85, p)) * (1 - 0.92 * bm) * (1 + 0.45 * ac) * smooth(0.3, 1.2, h.t); S.v = damp(S.v, v, 4, dt); h.s = clamp(h.s + h.sens * S.v * dt, 0.3, L.len - 0.3); S.pas += S.v * dt; h.lat = damp(h.lat, -h.th * 0.16 + 0.03 * Math.sin(t * 2.6) * p, 6, dt);
    if (Math.floor(S.pas / 0.62) !== h.pas) { h.pas = Math.floor(S.pas / 0.62); h.ve += 0.55; h.om += (h.pas % 2 ? 1 : -1) * L.trouble * 0.16 * pret; S.ev.push({ t: 'pasSangle' }); }
    if (p >= 1) { const c = Math.sign(h.th); h.n++; Object.assign(h, { ph: 'longe', cote: c, q: HANCHE, vq: 0.3, lx: c * 0.3, ps: c * 0.42, vps: c * 1.1, tp: 0, m: 0, raf: null, retenu: false, issue: undefined }); S.v = 0; S.ev.push({ t: 'tombeSangle' }); }
    else if (h.sens > 0 ? h.s >= L.len - 0.35 : h.s <= 0.35) { const b = L.bout(h.sens > 0 ? 1 : 0), n = h.n, t = h.t; S.placer(b.x, b.z, S.cap); S.v = 1; S.ev.push({ t: 'traverse', L, n, d: t }); return; }
  } else {   // pendu : chute libre, la longe se tend, puis on se balance
    h.tp += dt; S.v = 0; h.vq -= 9.81 * dt; if (h.q < -LONGE) { if (!h.retenu) { h.retenu = true; h.ve += clamp(-h.vq * 0.7, 0, 5); S.ev.push({ t: 'retenu' }); } h.vq += (-(h.q + LONGE) * 95 - h.vq * 9) * dt; } h.q += h.vq * dt;
    h.vps += (-9.81 / 2.2 * Math.sin(h.ps) - 0.42 * h.vps + clamp(lat * 0.02, -0.1, 0.1) + dif * 0.7) * dt; h.ps = clamp(h.ps + h.vps * dt, -1.1, 1.1); const cible = h.q < 0 ? Math.sin(h.ps) * -h.q : h.cote * (0.3 + 0.25 * (HANCHE - h.q)); h.lx = damp(h.lx, cible, h.retenu ? 14 : 6, dt);
    if (h.ph === 'monte') { h.m += dt / 2.3; const a = smooth(0, 0.5, h.m); h.q = lerp(h.q0, 0.5, a); h.vq = 0; h.lx = h.lx0 * (1 - a); h.ps *= Math.exp(-4 * dt); h.th *= Math.exp(-5 * dt); h.om = 0; if (h.m > 0.5) h.q = lerp(0.5, HANCHE, smooth(0.5, 1, h.m)); if (h.m >= 1) Object.assign(h, { ph: 'marche', th: 0, om: 0, lat: 0, gr: 1.4, g0: 1.4, tr: 4, q: HANCHE }); }
  }
  placerSur(S); S.h = Math.max(0, S.y - sol(S.x, S.z)); S.va = 0; S.vario = 0; S.vx = L.dx * h.sens * S.v; S.vz = L.dz * h.sens * S.v; S.vy = 0;
}
export function remonter(S) { const h = S.hl; if (h?.ph !== 'longe' || h.tp < 1.3) return false; h.ph = 'monte'; h.m = 0; h.q0 = h.q; h.lx0 = h.lx; S.ev.push({ t: 'remonte' }); return true; }
