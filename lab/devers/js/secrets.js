// Règles des secrets. Sans dépendance graphique : bijoux.js lit l'état, tools/secrets.mjs les vérifie
import { LIEUX, RUCHES, EMPREINTES, VOIE, MEULE, PONT, PAUME, local, place } from './lieux.js?v=14';
import * as R from './relief.js?v=14'; import { clamp } from './util.js?v=14';
export const ETAT = {}, LENT = 14 / 3.6; const av = new Map(); let nc = 0;
export function raz() { Object.assign(ETAT, { colere: 0, lent: null, pas: new Set(), lucioles: 0, wagon: { u: VOIE[0] + 1.2, vu: 0, fini: 0 }, foin: 0, pluie: 0, pause: 0, plonge: false, bete: 0, reveil: 0, envol: 0 }); av.clear(); nc = 0; } raz();
// passage de la ligne u = u0 : 1 vers l'avant, -1 vers l'arrière
const passe = (k, u) => { const a = av.get(k); av.set(k, u); return a !== undefined && a < 0 && u >= 0 && u - a < 4 ? 1 : a !== undefined && a > 0 && u <= 0 && a - u < 4 ? -1 : 0; };
// wagonnet : on le pousse, il roule sur sa voie jusqu'au fond de la mine
function wagonnet(dt, l, S, u, v, s, c, dit) {
  const w = ETAT.wagon; w.vu *= Math.exp(-0.55 * dt); w.u += w.vu * dt; if (w.u < VOIE[0]) { w.u = VOIE[0]; w.vu = 0; } if (w.fini) { w.fini += dt; w.u = Math.min(w.u + dt * 1.5, 17); return; }
  if (w.u > VOIE[1]) { w.fini = dt; w.vu = Math.max(w.vu, 2); dit('mine'); dit('trouve', l.id); return; }
  const du = w.u - u, dv = -v, d = Math.hypot(du, dv) || 1, m = 1.75; if (d > m || S.etat === 'chute' || S.y > l.y + 1.6) return; const nu = du / d, nv = dv / d, vu = S.vx * s + S.vz * c, vv = S.vx * c - S.vz * s, vn = vu * nu + vv * nv, q = d - m;
  const p = place(l, u + nu * q, v + nv * q); S.x = p.x; S.z = p.z; if (vn <= 0) return; if (Math.abs(nu) > 0.6) { if (Math.abs(w.vu) < Math.abs(vn * nu)) { if (Math.abs(w.vu) < 0.3) dit('pousse'); w.vu = vn * nu; } } const f = Math.max(0, vn - w.vu * nu); S.vx -= (s * nu + c * nv) * f; S.vz -= (c * nu - s * nv) * f;
}
// dit(quoi, valeur) : 'trouve' (id du lieu), 'abeilles', 'pas', 'pousse', 'mine', 'foin', 'plouf'
export function regles(dt, S, ciel, E, dit) {
  for (const k of ['colere', 'lucioles', 'foin', 'pluie', 'bete', 'envol']) ETAT[k] = Math.max(0, ETAT[k] - dt); let pose = false; const figure = S.combo.length > nc ? S.combo[S.combo.length - 1].nom : ''; nc = S.combo.length;
  if (S.assis) { av.clear(); return; } const nuit = ciel.nuit > 0.5, debout = S.etat !== 'chute', sol = S.etat === 'sol';
  for (const l of LIEUX) {
    if (Math.abs(S.x - l.x) > 75 || Math.abs(S.z - l.z) > 75) { av.delete(l.id); if (l.id === 'ruches') ETAT.lent = null; if (l.id === 'dino') ETAT.pas.clear(); if (l.id === 'mine') ETAT.wagon = { u: VOIE[0] + 1.2, vu: 0, fini: 0 }; continue; }
    const { u, v } = local(l, S.x, S.z), d = Math.hypot(u, v), sin = Math.sin(l.a), cos = Math.cos(l.a);
    if (l.id === 'ruches') { const p = passe(l.id, u + 9); if (p === 1 && Math.abs(v) < 2.5) ETAT.lent = 0; if (Math.abs(u) < 9 && Math.abs(v) < 6 && S.v > LENT && debout) { if (!ETAT.colere) dit('abeilles'); ETAT.colere = 6; } if (ETAT.lent !== null) { ETAT.lent = Math.max(ETAT.lent, S.v); if (!debout || u < -9.5 || Math.abs(v) > 4) ETAT.lent = null; else if (u > 9) { if (ETAT.lent <= LENT) dit('trouve', l.id); ETAT.lent = null; } } }
    else if (l.id === 'arbre') { if (!debout && S.raison !== 'eau' && d < 9) dit('trouve', l.id); }
    else if (l.id === 'dino') { if (d > 45 || !debout) ETAT.pas.clear(); else if (sol) EMPREINTES.forEach((q, i) => { if (!ETAT.pas.has(i) && Math.hypot(q[0] - u, q[1] - v) < 1.15) { ETAT.pas.add(i); dit('pas', ETAT.pas.size); if (ETAT.pas.size === EMPREINTES.length) dit('trouve', l.id); } }); }
    else if (l.id === 'creux') { if (passe(l.id, u) && Math.abs(v) < 2 && S.etat === 'air' && S.y > l.y + 0.15) { ETAT.lucioles = 20; dit('trouve', l.id); } }
    else if (l.id === 'mine') wagonnet(dt, l, S, u, v, sin, cos, dit);
    else if (l.id === 'foin') { const e = Math.hypot(u - MEULE.u, v) / MEULE.r; if (e < 1 && debout) { const h = l.y + MEULE.h * (1 - e * e) - Math.max(0, u) * 0.06; if (S.etat === 'air' && S.y < h) { if (S.tair > 0.45 && S.vy < 0) { ETAT.foin = 1.2; dit('foin', S.v); dit('trouve', l.id); } S.salto = S.lacet = S.wy = S.wp = S.tw = S.bs = 0; S.grab = null; S.grabs = {}; const f = Math.exp(-9 * dt); S.vx *= f; S.vz *= f; S.vy = Math.max(S.vy * f, -4); } else if (sol && S.v > 1.2) { const f = Math.exp(-2.4 * dt); S.vx *= f; S.vy *= f; S.vz *= f; if (!ETAT.foin) { ETAT.foin = 0.7; dit('foin', 2); } } } }
    else if (l.id === 'etoiles') { if (nuit && d < 9 && S.v < 0.6 && sol) { pose = true; if ((ETAT.pause += dt) > 1.6 && !ETAT.pluie) { ETAT.pluie = 14; ETAT.pause = -8; dit('trouve', l.id); } } }
    else if (l.id === 'ponton') { if (sol) ETAT.plonge = u > 1 && u < PONT.u + PONT.L + 1 && Math.abs(v) < PONT.w / 2 + 0.4; else if (ETAT.plonge && S.etat === 'air' && S.y < l.lac + 0.1 && R.eau(S.x, S.z) > 0.85) { ETAT.plonge = false; ETAT.bete = 40; dit('plouf'); S.emit('plouf'); S.tomber('eau'); dit('trouve', l.id); } }
    else if (l.id === 'geant') { const e = Math.hypot(u - PAUME[0], v - PAUME[1]); if (e < 1.7 && S.v < 0.6 && sol) { pose = true; if ((ETAT.pause += dt) > 1.1) dit('trouve', l.id); } ETAT.reveil = d < 34 && E.trouves.includes(l.id) ? 1 : 0; }
    else if (l.id === 'ballon') { if (figure && !/^(Grand s|S)aut$/.test(figure) && d < 30) { if (!ETAT.envol) dit('envol'); ETAT.envol = 60; dit('trouve', l.id); } }
  }
  if (!pose) ETAT.pause = clamp(ETAT.pause < 0 ? ETAT.pause + dt : 0, -8, 0);
}
export { RUCHES };
