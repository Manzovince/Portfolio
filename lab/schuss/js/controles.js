// Commandes : tactile en deux moitiés d'écran (voir toucher), clavier, manette
const $ = id => document.getElementById(id);
export const I = { x: 0, y: 0, saut: false, rx: 0, ry: 0, grab: null, coup: false, annule: false, tape: false, cote: false, frappe: 0 }, glisse = { dx: 0, dy: 0, pince: 0, tenu: 0, vite: false }; const vues = new Set(); let ecart0 = 0;
const T = new Map(), K = new Set(), doigts = new Set();
export const actions = { carte() {}, reglages() {}, pause() {}, refaire() {}, quitter() {}, vue() {}, valider() {}, libre: () => true, enAir: () => false, rattrape: () => false, resteVol: () => 9, lift: () => false };
const c = $('c'), zones = [$('zg'), $('zd')];
// double tape du même côté (écran, flèche) : un coup d'épaule de ce côté. Sans voisin à portée, il ne se passe rien
const tap = { c: 0, t: 0 }; function doubler(c) { const t = performance.now(); if (tap.c === c && t - tap.t < 320) { I.frappe = c; tap.c = 0; } else { tap.c = c; tap.t = t; } }
function debut(e) {
  if (e.pointerType === 'mouse' && e.button) return; document.body.classList.toggle('clavier', e.pointerType === 'mouse'); c.setPointerCapture?.(e.pointerId); const x = e.clientX, y = e.clientY, o = { x0: x, y0: y, x, y }; T.set(e.pointerId, o);
  // la vue : souris, remontée, ou bandeau du haut quand on est au sol
  if (!actions.libre() || e.pointerType === 'mouse' || y < innerHeight * 0.24 && !actions.enAir() && !doigts.size) { o.r = 'vue'; vues.add(o); o.im = 0; glisse.tenu = vues.size; ecart0 = 0; return; }
  Object.assign(o, { r: 'cote', c: x < innerWidth / 2 ? -1 : 1, t: 0, vol: actions.enAir(), sol: !actions.enAir(), salto: 0, vr: 0, yh: y, fr: 0, n: 0 }); doigts.add(o); if ([...doigts].some(f => f.c !== o.c)) M.dd = 0.25; if (doigts.size === 1) doubler(o.c); else tap.c = 0;
}
// ── tactile. Au sol : un côté = tourner, les deux = coup de bâton puis schuss, glisser les deux pouces vers le haut = sauter, glisser vers le bas = freiner.
//    En l'air : un côté = vrille (un tapotement suffit pour un 180), glisser haut ou bas = salto, en biais = les deux, les deux côtés = grab
const M = { saut: false, deux: false, arme: false, t2: 0, ec: 0, vr: 0, sr: 0, vf: 0, sf: 0, hg: 0, hd: 0, dd: 0, att: false, actif: false };   // hg, hd : pouce gauche ou droit qui vient de glisser vers le haut ; dd : les deux pouces étaient posés ; att : en l'air, geste gardé pour un saut
const MONTE = 28; function haut(f) { if (f.n <= 0 && f.fr <= 0 && f.yh - f.y > MONTE) M[f.c < 0 ? 'hg' : 'hd'] = 0.25; }
function monter(f, dt, air) { // yh : hauteur de départ du pouce, qui le rejoint peu à peu (une dérive lente ne compte pas). Remonter après un freinage ne compte pas non plus
  f.fr = !air && f.y - f.y0 > 34 ? 0.3 : f.fr - dt; if (f.n > 0 || f.fr > 0 || f.y > f.yh) f.yh = f.y; else f.yh += (f.y - f.yh) * Math.min(1, dt * 4); haut(f);
}
function geste(f) { // sens du salto et de la vrille d'un doigt en l'air ; le point de repère suit le doigt pour pouvoir inverser
  f.y0 = Math.max(f.y - 46, Math.min(f.y + 46, f.y0)); f.x0 = Math.max(f.x - 60, Math.min(f.x + 60, f.x0)); const dy = f.y0 - f.y, dx = f.x - f.x0;
  if (Math.abs(dy) > 24 && Math.abs(dy) > Math.abs(dx) * 0.5) { f.salto = Math.sign(dy); f.vr = Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy) * 0.55 ? Math.sign(dx) : 0; }
  if (f.salto) { M.sf = f.salto; M.vf = 0.5; if (f.vr) { M.sr = f.vr; M.vr = 0.3; } }
}
function toucher(dt) {
  const air = actions.enAir(), F = [...doigts]; I.annule = I.coup = I.cote = false; let x = 0, y = 0;
  for (const f of F) { f.t += dt; if (air && !f.vol) { f.vol = true; f.x0 = f.x; f.y0 = f.y; f.t = 0; } else if (!air && f.vol) { f.vol = f.sol = false; f.n = 0; f.air = true; f.x0 = f.x; f.y0 = f.y; f.salto = f.vr = 0; } if (f.reste && f.t > 0.15) { f.reste = false; if (air) f.sol = false; } if (!air) f.n -= dt; monter(f, dt, air); }
  const g = F.some(f => f.c < 0), d = F.some(f => f.c > 0), deux = g && d;
  // saut : les deux pouces glissent vers le haut, à peu près ensemble. Demandé juste avant de toucher le sol, il part à l'atterrissage ; juste après une bosse, il compte encore
  if (deux) M.dd = 0.25; const tard = actions.rattrape(); M.att = air && deux && (tard || actions.resteVol() < 0.3);
  if ((!air || tard) && M.hg > 0 && M.hd > 0 && M.dd > 0) { I.tape = true; M.saut = M.arme = false; M.hg = M.hd = M.dd = 0; for (const f of F) { f.n = 0.3; f.yh = f.y; } }   // n : pouce qui vient de sauter, sans effet jusqu'à ce qu'il se relève ou que le skieur se pose
  M.hg -= dt; M.hd -= dt; M.dd -= dt; const neutre = F.some(f => f.n > 0);
  if (air) {
    M.vr -= dt; M.vf -= dt; let rx = 0, grab = null; const L = F.filter(f => !f.sol && f.n <= 0); if (!M.att) for (const f of F) if (!f.reste && f.n <= 0) geste(f);
    if (L.length) { const f = L[0]; if (!f.salto && f.t > 0.09) { rx = f.c; M.sr = rx; M.vr = Math.max(M.vr, 0.24 - f.t); } } if (L.some(f => f.c < 0) && L.some(f => f.c > 0)) { const f = L[L.length - 1], dx = f.x - f.x0; if (!f.salto && f.t > 0.06) grab = dx > 28 ? 'droite' : dx < -28 ? 'gauche' : ''; if (Math.abs(L[0].t - f.t) < 0.2 && !f.salto) { rx = 0; M.vr = 0; } }   // les deux ensemble : grab seul ; un côté déjà tenu garde sa vrille
    I.rx = rx || (M.vr > 0 ? M.sr : 0); I.ry = M.vf > 0 ? M.sf : 0; I.grab = grab; if (F.length === 1 && F[0].sol && F[0].n <= 0 && !F[0].reste && !F[0].salto) x = F[0].c; if (M.saut && !deux) { M.saut = false; I.annule = true; F.forEach(f => { f.reste = true; f.t = 0; }); }
  } else {
    M.vr = M.vf = 0; I.rx = I.ry = 0; I.grab = null; for (const f of F) f.y0 = Math.max(f.y - 80, Math.min(f.y, f.y0)); const frein = F.some(f => f.y - f.y0 > 34);
    // un pouce qui prend le relais de l'autre chevauche un instant : c'est un changement de carre, pas un saut
    if (neutre) M.arme = false;
    else if (deux) {
      if (!M.deux) { M.t2 = 0; M.arme = false; M.ec = Math.abs(F.find(f => f.c < 0).t - F.find(f => f.c > 0).t); } else M.t2 += dt; const pose = F.some(f => f.air);
      if (!M.arme && M.ec > 0.15 && M.t2 < 0.22) x = F[F.length - 1].c;
      else { y = frein ? -1 : 1; if (frein) { if (M.saut) I.annule = true; M.saut = false; } else { if (!M.arme && !pose) I.coup = true; M.saut = true; } M.arme = true; }
    }
    else { for (const f of F) f.air = false; if (M.saut) { M.saut = false; I.annule = true; }   // lever les pouces ne fait pas sauter
      if (F.length && !F[0].reste) x = F[0].c; if (frein) { y = -1; I.cote = !!x; } }   // glisser vers le bas d'un seul côté : arrêt en dérapage de ce côté
  }
  M.deux = deux; if (!deux) M.arme = false; I.saut = M.saut; I.y = y; I.x += (x - I.x) * Math.min(1, dt * (x ? 16 : 18)); if (!x && Math.abs(I.x) < 0.01) I.x = 0;
  zones[0].classList.toggle('on', g); zones[1].classList.toggle('on', d); M.actif = F.length > 0 || M.saut || M.vr > 0 || M.vf > 0 || M.hg > 0 || M.hd > 0; if (!M.actif) { I.rx = I.ry = 0; I.grab = null; }
}
const courbe = (v, m = 0.08) => { const a = Math.abs(v); return a < m ? 0 : Math.sign(v) * Math.pow((a - m) / (1 - m), 1.25); };
function fin(e) { const o = T.get(e.pointerId); if (!o) return; T.delete(e.pointerId); if (vues.delete(o)) { glisse.tenu = vues.size; ecart0 = 0; } if (doigts.has(o)) { haut(o); if (actions.enAir() && !o.reste && o.n <= 0 && !M.att) { geste(o); if (!o.salto && !o.sol && o.t < 0.24) { M.sr = o.c; M.vr = 0.24 - o.t; } } doigts.delete(o); M.actif = true; } }
c.addEventListener('pointerdown', e => { e.preventDefault(); debut(e); });
c.addEventListener('pointermove', e => { const o = T.get(e.pointerId); if (!o) return; const n = vues.size; if (o.r === 'vue') { if (Math.hypot(e.clientX - o.x, e.clientY - o.y) > 1.5) o.im = 0; glisse.dx += (e.clientX - o.x) / n; glisse.dy += (e.clientY - o.y) / n; } o.x = e.clientX; o.y = e.clientY; if (o.r === 'vue' && n === 2) { const [a, b] = [...vues], d = Math.hypot(a.x - b.x, a.y - b.y) || 1; if (ecart0) glisse.pince += ecart0 / d - 1; ecart0 = d; } }); for (const t of ['pointerup', 'pointercancel']) c.addEventListener(t, fin);
c.addEventListener('contextmenu', e => e.preventDefault()); c.addEventListener('wheel', e => { glisse.pince += e.deltaY * 0.001; }, { passive: true }); document.addEventListener('gesturestart', e => e.preventDefault()); document.addEventListener('touchmove', e => { if (e.target === c || e.target.id === 'carte') e.preventDefault(); }, { passive: false });
export function relacher() { T.clear(); K.clear(); vues.clear(); glisse.tenu = 0; glisse.vite = false; doigts.clear(); Object.assign(M, { saut: false, deux: false, arme: false, hg: 0, hd: 0, dd: 0, att: false, vr: 0, vf: 0, actif: false }); zones.forEach(z => z.classList.remove('on')); Object.assign(I, { x: 0, y: 0, saut: false, rx: 0, ry: 0, grab: null, coup: false, annule: false, tape: false, cote: false, frappe: 0 }); }
addEventListener('keydown', e => { if (e.target.type === 'range' && e.code !== 'Escape') return; if (e.repeat || e.metaKey || e.ctrlKey) { if (e.code === 'Space') e.preventDefault(); return; } document.body.classList.add('clavier'); fige = true; if (pad) { pad = false; I.rx = I.ry = 0; } const k = e.code; if (k.startsWith('Arrow') || k === 'Space') { if (!(e.target instanceof HTMLButtonElement) || k !== 'Space') e.preventDefault(); } if (k === 'ArrowLeft') doubler(-1); if (k === 'ArrowRight') doubler(1); K.add(k); K.add('=' + e.key.toLowerCase()); if (k === 'Enter' && actions.lift()) { e.preventDefault(); return; } if (e.key.toLowerCase() === 'm') actions.carte(); if (e.key.toLowerCase() === 'o') actions.reglages(); if (k === 'Escape') actions.pause(); if (e.key.toLowerCase() === 'r') actions.refaire(); if (e.key.toLowerCase() === 'x') actions.quitter(); if (e.key.toLowerCase() === 'c') actions.vue(); if (k === 'Enter' && !(e.target instanceof HTMLButtonElement)) actions.valider(); clavier(); });
addEventListener('keyup', e => { K.delete(e.code); K.delete('=' + e.key.toLowerCase()); clavier(); }); addEventListener('blur', relacher);
const h = (...k) => k.some(x => K.has(x)); let cx = 0, cy = 0, pad = false, fige = false, lb = 0; const repos = [0, 0];   // repos : position du stick quand le clavier a pris la main (un stick usé ne revient pas à zéro)
function clavier() { cx = (h('ArrowRight', '=d') ? 1 : 0) - (h('ArrowLeft', '=q', '=a') ? 1 : 0); cy = (h('ArrowUp', '=z', '=w') ? 1 : 0) - (h('ArrowDown', '=s') ? 1 : 0); if (M.actif) return; I.saut = h('Space'); I.grab = h('=g', 'ShiftLeft', 'ShiftRight') ? '' : h('=h') ? 'haut' : h('=j') ? 'gauche' : h('=k') ? 'bas' : h('=l') ? 'droite' : null; }
export function majCommandes(dt) { // clavier : montée progressive de la carre, plus douce qu'un tout ou rien
  // sur une remontée : Entrée, ou un doigt posé sans bouger, accélère le trajet
  if (!actions.lift()) { glisse.vite = false; } else { for (const o of vues) if (!o.vite && (o.im += dt) > 0.28) o.vite = true; glisse.vite = h('Enter', 'NumpadEnter') || pad && I.saut || [...vues].some(o => o.vite); }
  I.tape = I.annule = I.cote = false;
  if (M.actif || doigts.size) toucher(dt); else { const g = [...(navigator.getGamepads?.() || [])].find(Boolean); if (fige) { fige = false; repos[0] = g?.axes[0] || 0; repos[1] = g?.axes[1] || 0; } if (g && (Math.hypot(g.axes[0] - repos[0], g.axes[1] - repos[1]) > 0.15 || g.buttons.some(b => b.pressed) || pad)) { pad = true; const b = i => g.buttons[i]?.pressed; I.x = courbe(g.axes[0], 0.12); I.y = b(7) ? 1 : b(6) ? -1 : courbe(-g.axes[1], 0.4); I.rx = courbe(g.axes[2] || 0, 0.2); I.ry = courbe(-(g.axes[3] || 0), 0.3); I.saut = !!b(0); { const l = b(4) ? -1 : b(5) ? 1 : 0; if (l && !lb) I.frappe = l; lb = l; } I.grab = b(2) ? '' : b(3) ? 'haut' : b(1) ? 'droite' : null; if (![...g.buttons].some(z => z.pressed) && Math.hypot(...g.axes) < 0.1) pad = false; } else { const k = Math.min(1, dt * (actions.enAir() ? 16 : cx ? 14 : 16)); I.x += (cx - I.x) * k; I.y = cy; if (Math.abs(I.x) < 0.01) I.x = 0; } }}
export const tactile = () => !document.body.classList.contains('clavier');
