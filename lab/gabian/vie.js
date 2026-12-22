// La vie du gabian quand on ne touche à rien : il plane, suit les ascendances, pêche, se pose, marche, picore, se lisse les plumes.
import { solide, plafond, degage, clamp, ecart } from './vol.js?v=1';
import { ILES, THERMIQUES, BANCS, GROTTES } from './scene.js?v=1';
import { COUR, LIEUX, TEMPLE, TETE, MARIN, ABRIS as AUTRES } from './lieux.js?v=1';
const R = (a, b) => a + Math.random() * (b - a), un = l => l[Math.floor(Math.random() * l.length)];
export function creeVie(S, crie) {
  let fait = null, reste = 0, attente = 0, but = null, essais = 0, tourne = 0; const V = { ordre: null };
  const plat = (x, z) => { const y = solide(x, z); return y > .25 && [[.45, 0], [-.45, 0], [0, .45], [0, -.45]].every(([a, b]) => Math.abs(solide(x + a, z + b) - y) < .3); };
  const perchoir = r => { for (let k = 0; k < 60; k++) { const a = R(0, 6.28), d = R(12, r), x = S.p.x + Math.sin(a) * d, z = S.p.z + Math.cos(a) * d; if (plat(x, z)) return { x, z }; } return null; };
  const proche = () => ILES.reduce((a, b) => Math.hypot(a.x - S.p.x, a.z - S.p.z) < Math.hypot(b.x - S.p.x, b.z - S.p.z) ? a : b);
  // sous un plafond (grotte, cour) : le prochain point du chemin qui mène dehors
  const I0 = ILES[COUR.ile], ABRIS = [...GROTTES.map(g => ({ pts: g.pts, ouvert: g.ouvert, dans: (x, z) => g.dans(x, z) > -.5 })), { pts: [[I0.x + COUR.x, I0.z + COUR.z + 9], [I0.x + COUR.x, I0.z + COUR.z + 3], [I0.x + COUR.x + 2.2, I0.z + COUR.z]], petit: true, dans: (x, z) => Math.abs(x - I0.x - COUR.x) < 5 && Math.abs(z - I0.z - COUR.z) < 5.6 }, { pts: [16, 9, 0, -9, -16].map(q => [ILES[9].x + TEMPLE[0], ILES[9].z + TEMPLE[1] + q]), ouvert: 1, dans: (x, z) => Math.abs(x - ILES[9].x - TEMPLE[0]) < 2.6 && Math.abs(z - ILES[9].z - TEMPLE[1]) < 10.6 }, { pts: [[7, 0], [3, 0], [1, 0]].map(([a, b]) => [ILES[9].x + TETE[0] + a, ILES[9].z + TETE[1] + b]), petit: true, dans: (x, z) => Math.abs(x - ILES[9].x - TETE[0] - 1) < 3 && Math.abs(z - ILES[9].z - TETE[1]) < 1.6 }, ...MARIN, ...AUTRES];
  V.dehors = () => { const p = S.p; for (const a of ABRIS) if (a.dans(p.x, p.z) && (plafond(p.x, p.z) < 900 ? p.y < plafond(p.x, p.z) + .2 : !a.ouvert && !a.petit && p.y < 6 && Math.hypot(p.x - a.pts.at(-1)[0], p.z - a.pts.at(-1)[1]) < a.pts.at(-1)[2])) { let i = a.pts.length - 1, m = 1e9; a.pts.forEach(([x, z], k) => { const d = Math.hypot(p.x - x, p.z - z); if (d < m) { m = d; i = k; } }); const P = a.ouvert && i > 1 ? [...a.pts].reverse() : a.pts; if (P !== a.pts) i = P.length - 1 - i;   // un tunnel : on sort par le bout le plus proche
    const q = P[i], b = P[Math.max(0, i - 1)]; const avance = (p.x - q[0]) * (b[0] - q[0]) + (p.z - q[1]) * (b[1] - q[1]); V.petit = !!a.petit; return avance > -1 || m < 2.5 ? b : q; } return null; };
  // cap et altitude vers un point, en passant au-dessus de ce qui dépasse
  function pilote(x, y, z) { const D = V.sort; if (D) { const e = ecart(Math.atan2(D[0] - S.p.x, D[1] - S.p.z) - S.cap), h = Math.max(solide(S.p.x, S.p.z, S.p.y), 0) + 1.7; return { x: -clamp(e * 2, -1, 1), y: clamp((h - S.p.y) * .4, -.4, .5) || .001, bat: false }; } const e = ecart(Math.atan2(x - S.p.x, z - S.p.z) - S.cap); let h = y; for (const d of [8, 18, 32, 50]) h = Math.max(h, solide(S.p.x + Math.sin(S.cap) * d, S.p.z + Math.cos(S.cap) * d) + 5); return { x: -clamp(e * 1.5, -1, 1), y: clamp((h - S.p.y) * .16, -.6, 1) || .001, bat: false }; }
  // aller se poser en un point précis ; vrai quand c'est fini
  function vaSePoser(c, dt) {
    const y = Math.max(solide(c.x, c.z, c.y), 0), couvert = plafond(c.x, c.z) < 900 && y < plafond(c.x, c.z) - .5, d = Math.hypot(c.x - S.p.x, c.z - S.p.z), h = S.p.y - y; c.t = (c.t || 0) + dt; if (c.loin > 0) { c.loin -= dt; return { x: .15, y: h < 9 ? .6 : 0, bat: false }; }
    const e = Math.abs(ecart(Math.atan2(c.x - S.p.x, c.z - S.p.z) - S.cap)); if (d < 17 && d > 3 && e < 1.1 && h > .3 && S.poseSur(c.x, c.z, c.y)) return null; if (d < 10 && (e > 1.1 || d < 4)) { c.loin = 1.8; essais++; }
    if (couvert && d < 24) return { x: -clamp(ecart(Math.atan2(c.x - S.p.x, c.z - S.p.z) - S.cap) * 1.8, -1, 1), y: clamp((Math.min(y + clamp(d * .3, 1, 4), plafond(c.x, c.z) - 1) - S.p.y) * .25, -.5, .8) || .001, bat: false };
    return pilote(c.x, y + clamp(d * .3, 4 + (essais % 3) * 3, 30), c.z);
  }
  function choisit() {
    const q = Math.random(); essais = 0;
    if (q < .10) { for (let k = 0; k < 30; k++) { const a = R(0, 6.28), d = R(20, 90), x = S.p.x + Math.sin(a) * d, z = S.p.z + Math.cos(a) * d; if (solide(x, z) < -1.5 && plafond(x, z) > 900) { fait = 'pose'; but = { x, z }; reste = 60; return; } } }
    if (q < .2) { const l = LIEUX.map(([k, a, b]) => ({ x: ILES[k].x + a, z: ILES[k].z + b })).filter(p => Math.hypot(p.x - S.p.x, p.z - S.p.z) < 170); if (l.length) { but = un(l); fait = 'pose'; reste = 60; return; } }
    if (q < .46) { const c = perchoir(95); if (c) { fait = 'pose'; but = c; reste = 60; return; } }
    if (q < .52) { const t = [...THERMIQUES].sort((a, b) => Math.hypot(a[0] - S.p.x, a[1] - S.p.z) - Math.hypot(b[0] - S.p.x, b[1] - S.p.z))[0]; fait = 'spirale'; but = { x: t[0], z: t[1], haut: t[4] }; reste = t[4] ? 45 : 26; return; }
    if (q < .68) { const b = [...BANCS].sort((a, b) => Math.hypot(a[0] - S.p.x, a[1] - S.p.z) - Math.hypot(b[0] - S.p.x, b[1] - S.p.z))[Math.random() < .7 ? 0 : 1]; fait = 'peche'; but = { x: b[0], z: b[1] }; reste = 45; return; }
    const I = Math.random() < .6 ? proche() : un(ILES), a = R(0, 6.28), d = I.r * R(.2, .95); fait = 'plane'; but = { x: I.x + Math.sin(a) * d, z: I.z + Math.cos(a) * d + (I.foyers ? 70 : 0), y: R(12, 40) }; reste = R(18, 45);
  }
  V.oublie = () => { fait = null; but = null; V.ordre = null; attente = 0; };
  V.vaVers = (x, z, y = 999) => { V.ordre = { x, z, y }; essais = 0; };
  V.commande = (t, dt) => {
    reste -= dt; V.sort = V.ordre ? null : V.dehors(); tourne = V.sort && S.mode === 'vol' ? tourne + dt : 0;
    if (V.ordre) {   // un clic dans le décor
      const o = V.ordre, d = Math.hypot(o.x - S.p.x, o.z - S.p.z), y = solide(o.x, o.z, o.y); o.t = (o.t || 0) + dt; if (o.t > 70) { V.ordre = null; return {}; }
      if (S.mode === 'sol' || S.mode === 'eau') { if (d < .35) { V.ordre = null; return {}; } const pres = d < 9 && Math.abs(y - (S.p.y - .35)) < 1.2 && (y < 0) === (S.mode === 'eau') && !o.vol && !(S.bute && (o.b = (o.b || 0) + dt) > .8); if (pres) return { marche: 1, cap: Math.atan2(o.x - S.p.x, o.z - S.p.z) }; if (o.vol && d < 1.5) { V.ordre = null; return {}; } o.vol = true; return { bat: true }; }
      if (S.mode === 'atterrit') return {}; o.vol = true; return vaSePoser(o, dt) || {};
    }
    if (S.mode === 'atterrit') { fait = 'repos'; reste = R(9, 22); attente = 1.5; return {}; }
    if (S.mode === 'sol' || S.mode === 'eau') {
      if (fait !== 'repos') { fait = 'repos'; reste = R(8, 20); attente = 1; but = null; } if (reste < 0) { if (V.sort) { if (!S.bute || Math.random() > dt) return { marche: 1, cap: Math.atan2(V.sort[0] - S.p.x, V.sort[1] - S.p.z) }; } fait = null; return { bat: true }; }
      if (but) { const d = Math.hypot(but.x - S.p.x, but.z - S.p.z); but.t -= dt; if (d < .3 || but.t < 0 || S.bute) { but = null; attente = R(.8, 2.5); return {}; } return { marche: .55, cap: Math.atan2(but.x - S.p.x, but.z - S.p.z) }; }
      attente -= dt; if (attente < 0 && !S.geste) { const q = Math.random(); attente = R(1, 3); if (q < .42) { const a = S.cap + R(-1.6, 1.6), d = R(1.2, 5), x = S.p.x + Math.sin(a) * d, z = S.p.z + Math.cos(a) * d, h = solide(x, z, S.p.y + .5) - (S.p.y - .35); if (S.mode === 'eau' || Math.abs(h) < .9) but = { x, z, t: 6 }; } else if (q < .64) S.geste = { nom: 'pique', k: 0, T: 1.3 }; else if (q < .8) S.geste = { nom: 'lisse', k: 0, T: 2.6 }; else if (q < .9) S.geste = { nom: 'etire', k: 0, T: 2 }; else { S.geste = { nom: 'crie', k: 0, T: 1.8 }; crie(); } } return {};
    }
    if (V.sort && (V.petit || tourne > 9) && S.mode === 'vol') for (const [a, b] of [[.3, 0], [-.3, 0], [0, .3], [0, -.3]]) if (S.poseSur(S.p.x + a, S.p.z + b, S.p.y)) return {};
    if (V.sort) return V.petit || tourne > 14 ? { x: .9, y: -1, bat: false } : pilote(0, 0, 0);   // dans la cour, trop petite pour voler : il se pose et sort à pied
    if (!fait || reste < 0) choisit();
    if (fait === 'pose') return vaSePoser(but, dt) || {};
    if (fait === 'spirale') { const d = Math.hypot(but.x - S.p.x, but.z - S.p.z); if (S.p.y > (but.haut || 78) - 10) reste = -1; return d > 11 ? pilote(but.x, Math.max(S.p.y, 18), but.z) : { x: .85, y: 0, bat: false }; }
    if (fait === 'peche') { const d = Math.hypot(but.x - S.p.x, but.z - S.p.z); if (d < 4 && S.p.y < 1.4) { reste = R(3, 6); fait = 'plane'; but = { x: S.p.x + Math.sin(S.cap) * 60, z: S.p.z + Math.cos(S.cap) * 60, y: 16 }; } const c = pilote(but.x, 14, but.z); if (d < 26 && Math.abs(c.x) < .5) c.y = clamp((.4 - S.p.y) / Math.max(d, 2) * 1.4, -1, .2) || -.01; return c; }
    if (Math.hypot(but.x - S.p.x, but.z - S.p.z) < 12) reste = -1; if (Math.random() < dt * .03) crie(); return pilote(but.x, but.y, but.z);
  };
  return V;
}
