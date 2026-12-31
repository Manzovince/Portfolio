// Commandes. En vol : chaque pouce tire son frein en glissant vers le bas, vers le haut c'est l'accélérateur. Au sol : marche.js (gauche : marcher, droite : regarder, toucher : y aller, deux fois : sauter). Clavier, manette, souris pour la vue.
import { marcheTactile } from './marche.js?v=23';
const $ = id => document.getElementById(id), lim = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const I = { g: 0, d: 0, acc: 0, mx: 0, my: 0, cours: false }, glisse = { dx: 0, dy: 0, pince: 0, tenu: 0, vite: false }; const vues = new Set(); let ecart0 = 0;
const T = new Map(), K = new Set(), doigts = new Set(), COURSE = 115, zones = [$('zg'), $('zd')], c = $('c');
export const actions = { carte() {}, reglages() {}, pause() {}, refaire() {}, quitter() {}, vue() {}, valider() {}, sauter: () => false, toucher() {}, touche() {}, libre: () => true, vol: () => false, sangle: () => false, chute: () => false, figure() {}, lift: () => false };
let vol0 = false;
const M = marcheTactile({ vue: (dx, dy) => { glisse.dx += dx; glisse.dy += dy; }, pince: k => { glisse.pince += k - 1; }, toucher: (x, y) => { actions.touche(); actions.toucher(x, y); }, saut: () => actions.sauter(true) });
// en chute, avant d'ouvrir : deux appuis rapprochés du même côté font une figure. Seul : vrille ; l'autre pouce (ou une flèche) vers le haut : salto avant, vers le bas : salto arrière
const tape = { c: 0, t: 0 }; function doubler(c, inc) { const t = performance.now(); if (tape.c === c && t - tape.t < 320 && actions.chute()) { tape.c = 0; actions.figure(c, inc); } else { tape.c = c; tape.t = t; } }
const penche = () => { for (const f of doigts) { const d = f.y0 - f.y; if (Math.abs(d) > 30) return Math.sign(d); } return 0; };
const tenir = () => { glisse.tenu = vues.size + M.vues; };
function debut(e) {
  if (e.pointerType === 'mouse' && e.button) return; document.body.classList.toggle('clavier', e.pointerType === 'mouse'); c.setPointerCapture?.(e.pointerId); const x = e.clientX, y = e.clientY, o = { x0: x, y0: y, x, y, im: 0, xd: x, yd: y, t: performance.now() };
  if (e.pointerType !== 'mouse' && actions.libre() && !actions.vol()) { M.bas(e); tenir(); return; }
  T.set(e.pointerId, o); if (e.pointerType === 'mouse') o.clic = true;
  // la vue : souris, remontée, bandeau du haut, ou troisième doigt
  if (!actions.libre() || e.pointerType === 'mouse' || y < innerHeight * 0.2 || doigts.size > 1) { o.r = 'vue'; vues.add(o); tenir(); ecart0 = 0; return; }
  doubler(x < innerWidth / 2 ? -1 : 1, penche()); o.c = x < innerWidth / 2 ? 0 : 1; if ([...doigts].some(f => f.c === o.c)) o.c = 1 - o.c; doigts.add(o);
}
function fin(e) { if (M.haut(e)) { tenir(); return; } const o = T.get(e.pointerId); if (!o) return; if (o.clic && e.type === 'pointerup' && performance.now() - o.t < 400) actions.toucher(o.xd, o.yd); T.delete(e.pointerId); if (vues.delete(o)) { tenir(); ecart0 = 0; } doigts.delete(o); }
c.addEventListener('pointerdown', e => { e.preventDefault(); debut(e); });
c.addEventListener('pointermove', e => { if (M.glisse(e)) return; const o = T.get(e.pointerId); if (!o) return; if (o.clic && Math.hypot(e.clientX - o.xd, e.clientY - o.yd) > 5) o.clic = false; const n = vues.size; if (o.r === 'vue') { if (Math.hypot(e.clientX - o.x, e.clientY - o.y) > 1.5) o.im = 0; glisse.dx += (e.clientX - o.x) / n; glisse.dy += (e.clientY - o.y) / n; } o.x = e.clientX; o.y = e.clientY; if (o.r === 'vue' && n === 2) { const [a, b] = [...vues], d = Math.hypot(a.x - b.x, a.y - b.y) || 1; if (ecart0) glisse.pince += ecart0 / d - 1; ecart0 = d; } }); for (const t of ['pointerup', 'pointercancel']) c.addEventListener(t, fin);
c.addEventListener('contextmenu', e => e.preventDefault()); c.addEventListener('wheel', e => { glisse.pince += e.deltaY * 0.001; }, { passive: true }); document.addEventListener('gesturestart', e => e.preventDefault()); document.addEventListener('touchmove', e => { if (e.target === c || e.target.id === 'carte') e.preventDefault(); }, { passive: false });
export function relacher() { T.clear(); K.clear(); vues.clear(); doigts.clear(); M.vider(); glisse.tenu = 0; glisse.vite = false; Object.assign(I, { g: 0, d: 0, acc: 0, mx: 0, my: 0, cours: false }); }
const h = (...k) => k.some(x => K.has(x));
addEventListener('keydown', e => { if (e.target.type === 'range' && e.code !== 'Escape') return; if (e.repeat || e.metaKey || e.ctrlKey) { if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); return; } document.body.classList.add('clavier'); fige = true; pad = false; const k = e.code, l = e.key.toLowerCase(), bt = e.target instanceof HTMLButtonElement; if (k.startsWith('Arrow') || k === 'Space' && !bt) e.preventDefault(); K.add(k); K.add('=' + l); if (k === 'Enter' && actions.lift()) { e.preventDefault(); return; } if (actions.chute()) { const c = k === 'ArrowLeft' || l === 'q' || l === 'a' ? -1 : k === 'ArrowRight' || l === 'd' ? 1 : 0; if (c) doubler(c, h('ArrowDown', '=s') ? -1 : h('ArrowUp', '=z', '=w') ? 1 : 0); } if (l === 'm') actions.carte(); if (l === 'o') actions.reglages(); if (k === 'Escape') actions.pause(); if (l === 'r') actions.refaire(); if (l === 'x') actions.quitter(); if (l === 'c') actions.vue(); if (k === 'Space' && !bt && actions.sauter()) return; if ((k === 'Enter' || k === 'Space') && !bt) actions.valider(); });
addEventListener('keyup', e => { K.delete(e.code); K.delete('=' + e.key.toLowerCase()); }); addEventListener('blur', relacher);
const epaule = {}; let pad = false, pv = false, fige = false; const repos = [0, 0];   // repos : position du stick quand le clavier a pris la main (un stick usé ne revient pas à zéro)
export function majCommandes(dt) {
  I.cours = h('ShiftLeft', 'ShiftRight');   // au sol : courir
  const vol = actions.vol(); if (vol !== vol0) { vol0 = vol; if (vol) { for (const f of M.doigts()) { const o = { x0: f.x, y0: f.y, x: f.x, y: f.y, im: 0, c: f.r === 'manche' ? 0 : 1 }; if ([...doigts].some(q => q.c === o.c)) continue; T.set(f.id, o); doigts.add(o); } M.vider(); }
    else { for (const [id, o] of T) if (doigts.has(o)) { T.delete(id); M.pose(id, o.x, o.y, o.c ? 'vue' : 'manche'); } doigts.clear(); } tenir(); I.g = I.d = I.acc = I.mx = I.my = 0; }   // en décollant ou en se posant, les pouces repartent bras hauts
  if (!actions.lift()) glisse.vite = false; else { for (const o of vues) if (!o.vite && (o.im += dt) > 0.28) o.vite = true; glisse.vite = h('Enter', 'NumpadEnter', 'Space') || [...vues].some(o => o.vite); }
  zones.forEach((z, i) => z.classList.toggle('on', vol && [...doigts].some(f => f.c === i)));
  if (doigts.size) { I.mx = I.my = 0;
    if (vol) { const F = [0, 0]; let a = 0, n = 0; for (const f of doigts) { f.y0 = lim(f.y0, f.y - COURSE * 1.12, f.y + 95); F[f.c] = lim((f.y - f.y0 - 6) / COURSE); a += lim((f.y0 - f.y - 26) / 60); n++; } I.g = F[0]; I.d = F[1]; I.acc = a / n; }
    return; }
  if (!vol && M.l) { I.g = I.d = I.acc = 0; I.mx = M.x; I.my = -M.y; return; }
  const g = [...(navigator.getGamepads?.() || [])].find(Boolean), ax = i => { const v = g.axes[i] || 0; return Math.abs(v) < 0.14 ? 0 : v; }; if (fige) { fige = false; repos[0] = g?.axes[0] || 0; repos[1] = g?.axes[1] || 0; } if (g && (pad || g.buttons.some(b => b.pressed) || Math.hypot(g.axes[0] - repos[0], g.axes[1] - repos[1]) > 0.25)) { pad = true; document.body.classList.add('clavier'); const x = ax(0), y = ax(1), b = i => g.buttons[i]?.value || 0; if (vol) { I.g = lim(Math.max(b(6), -x, y)); I.d = lim(Math.max(b(7), x, y)); I.acc = lim(-y); } else { I.mx = x; I.my = -y; } glisse.dx += ax(2) * 420 * dt; glisse.dy += ax(3) * 300 * dt; const v = g.buttons[0]?.pressed; if (v && !pv && !actions.sauter()) actions.valider(); pv = v; for (const i of [4, 5]) { const p = !!g.buttons[i]?.pressed; if (p && !epaule[i] && actions.chute()) actions.figure(i === 4 ? -1 : 1, y < -0.4 ? 1 : y > 0.4 ? -1 : 0); epaule[i] = p; } if (actions.lift()) glisse.vite = v; if (!g.buttons.some(z => z.pressed) && Math.hypot(...g.axes) < 0.1) pad = false; return; }
  const G = h('ArrowLeft', '=q', '=a'), D = h('ArrowRight', '=d'), B = h('ArrowDown', '=s'), H = h('ArrowUp', '=z', '=w');
  if (vol) { // une flèche : son côté ; bas : les deux ; côté + bas : l'intérieur au fond, l'extérieur aux deux tiers (SAT) ; majuscule : à moitié ; sur une highline, une touche tire toujours à moitié
    const m = (h('ShiftLeft', 'ShiftRight') ? 0.45 : 1) * (actions.sangle() ? 0.55 : 1), cg = (B ? G ? 1 : D ? 0.62 : 1 : G ? 1 : 0) * m, cd = (B ? D ? 1 : G ? 0.62 : 1 : D ? 1 : 0) * m, va = (v, t) => t > v ? Math.min(t, v + dt * (v < 0.35 ? 2.6 : 1.7)) : Math.max(t, v - dt * 3.4); I.g = va(I.g, cg); I.d = va(I.d, cd); I.acc = va(I.acc, H && !B ? 1 : 0); I.mx = I.my = 0; }
  else { const x = (D ? 1 : 0) - (G ? 1 : 0), y = (H ? 1 : 0) - (B ? 1 : 0), l = Math.hypot(x, y) || 1; I.g = I.d = I.acc = 0; I.mx = x / l; I.my = y / l; }
}
export const tactile = () => !document.body.classList.contains('clavier');
