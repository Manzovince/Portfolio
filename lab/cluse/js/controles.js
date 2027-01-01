// Commandes. Dans le kayak : un appui à gauche ou à droite donne un coup de pagaie, les deux côtés tenus enchaînent les coups, glisser vers le bas les donne en arrière. À pied : marche.js. Clavier, manette, souris.
import { marcheTactile } from './marche.js?v=13';
const c = document.getElementById('c');
export const I = { mx: 0, my: 0, cours: false }, glisse = { dx: 0, dy: 0, pince: 0, tenu: 0 };
export const actions = { carte() {}, reglages() {}, pause() {}, refaire() {}, quitter() {}, valider() {}, sauter() {}, toucher() {}, touche() {}, libre: () => true, kayak: () => false, appui() {}, relache() {}, arriere() {}, auto() {}, roule() {}, passer() {}, posture() {} };
const T = new Map(), K = new Set(), vues = new Set(); let ecart = 0, kay0 = false;
const M = marcheTactile({ vue: (dx, dy) => { glisse.dx += dx; glisse.dy += dy; }, pince: k => { glisse.pince += k - 1; }, toucher: (x, y) => { actions.touche(); actions.toucher(x, y); }, saut: () => actions.sauter(true) });
const tenir = () => { glisse.tenu = vues.size + M.vues; }, encore = s => [...T.values()].some(o => o.c === s);
function debut(e) {
  const souris = e.pointerType === 'mouse'; document.body.classList.toggle('clavier', souris); try { c.setPointerCapture(e.pointerId); } catch {} if (!actions.libre()) { actions.passer(); return; } const x = e.clientX, y = e.clientY;
  if (!actions.kayak() && !souris) { M.bas(e); tenir(); return; }
  const o = { x, y, x0: x, y0: y, t: performance.now() }; T.set(e.pointerId, o);
  // la vue : la souris qui glisse, ou le bandeau du haut dans le kayak ; un simple clic de souris dans le kayak donne un coup de pagaie de ce côté
  if (!actions.kayak() || souris || y < innerHeight * 0.16) { o.vue = true; o.clic = souris && e.button === 0; if (souris) document.body.classList.add('tourne'); vues.add(o); ecart = 0; tenir(); return; }
  o.c = x < innerWidth / 2 ? 0 : 1; actions.appui(o.c, 1);
}
function bouge(e) {
  if (M.glisse(e)) return; const o = T.get(e.pointerId); if (!o) return;
  if (o.vue) { if (Math.hypot(e.clientX - o.x0, e.clientY - o.y0) > 5) o.clic = false; const n = vues.size; glisse.dx += (e.clientX - o.x) / n; glisse.dy += (e.clientY - o.y) / n; }
  else if (!o.ar && e.clientY - o.y0 > 24) { o.ar = true; actions.arriere(o.c); }
  o.x = e.clientX; o.y = e.clientY; if (o.vue && vues.size === 2) { const [a, b] = [...vues], d = Math.hypot(a.x - b.x, a.y - b.y) || 1; if (ecart) glisse.pince += ecart / d - 1; ecart = d; }
}
function fin(e) { if (M.haut(e)) { tenir(); return; } const o = T.get(e.pointerId); if (!o) return; T.delete(e.pointerId); if (vues.delete(o)) { ecart = 0; tenir(); if (o.clic && e.type === 'pointerup' && performance.now() - o.t < 400) { if (actions.kayak()) { const s = o.x0 < innerWidth / 2 ? 0 : 1; actions.appui(s, 1); setTimeout(() => actions.relache(s), 60); } else actions.toucher(o.x0, o.y0); } if (!vues.size) document.body.classList.remove('tourne'); } else if (!encore(o.c)) actions.relache(o.c); }
c.addEventListener('pointerdown', e => { e.preventDefault(); debut(e); }); c.addEventListener('pointermove', bouge); for (const t of ['pointerup', 'pointercancel']) c.addEventListener(t, fin);
c.addEventListener('contextmenu', e => e.preventDefault()); c.addEventListener('wheel', e => { glisse.pince += e.deltaY * 0.001; }, { passive: true }); document.addEventListener('gesturestart', e => e.preventDefault()); document.addEventListener('touchmove', e => { if (e.target === c || e.target.id === 'carte') e.preventDefault(); }, { passive: false });
export function relacher() { T.clear(); K.clear(); vues.clear(); document.body.classList.remove('tourne'); M.vider(); glisse.tenu = 0; I.mx = I.my = 0; I.cours = false; actions.relache(0); actions.relache(1); actions.auto(false); actions.roule(false); }
const COTE = { ArrowLeft: 0, KeyA: 0, ArrowRight: 1, KeyD: 1 }, HAUT = new Set(['ArrowUp', 'KeyW']), BAS = new Set(['ArrowDown', 'KeyS']), h = (...k) => k.some(x => K.has(x));
addEventListener('keydown', e => { if (e.target.type === 'range' && e.code !== 'Escape') return;
  const k = e.code, bt = e.target instanceof HTMLButtonElement; if (e.metaKey || e.ctrlKey || e.target.tagName === 'INPUT') return; if (k.startsWith('Arrow') || k === 'Space' && !bt) e.preventDefault(); if (e.repeat) return;
  document.body.classList.add('clavier'); K.add(k); const l = e.key.toLowerCase();
  if (l === 'm') return actions.carte(); if (l === 'o') return actions.reglages(); if (k === 'Escape') return actions.pause(); if (l === 'r') return actions.refaire(); if (l === 'x') return actions.quitter(); if (k === 'Enter' && !bt) return actions.libre() ? actions.valider() : actions.passer(); if (!actions.libre()) return;
  if (!actions.kayak()) { if (k === 'Space' && !bt) actions.sauter(); return; }
  if (k in COTE) actions.appui(COTE[k], 1); else if (HAUT.has(k)) actions.auto(true); else if (BAS.has(k)) actions.appui(-1, -1); else if (k === 'Space' && !bt) actions.roule(true); else if (l === 'g') actions.posture();
});
addEventListener('keyup', e => { const k = e.code; K.delete(k); if (!actions.kayak()) return; if (k in COTE) { if (!Object.keys(COTE).some(q => COTE[q] === COTE[k] && K.has(q))) actions.relache(COTE[k]); } else if (HAUT.has(k) && !h('ArrowUp', 'KeyW')) actions.auto(false); else if (k === 'Space') actions.roule(false); });
addEventListener('blur', relacher);
const av = {}; export function majCommandes(dt) {
  const kay = actions.kayak(); if (kay !== kay0) { kay0 = kay; for (const [id, o] of T) if (!o.vue) T.delete(id); M.vider(); tenir(); }
  I.cours = h('ShiftLeft', 'ShiftRight'); const g = [...(navigator.getGamepads?.() || [])].find(Boolean);
  if (g) { const b = i => g.buttons[i]?.pressed, ax = i => Math.abs(g.axes[i] || 0) < 0.16 ? 0 : g.axes[i], bord = (n, v, f, r) => { if (v && !av[n]) f(); if (!v && av[n]) r?.(); av[n] = v; }; glisse.dx += ax(2) * 420 * dt; glisse.dy += ax(3) * 300 * dt;
    if (g.buttons.some(q => q.pressed)) document.body.classList.add('clavier'); bord('a', b(0), () => actions.libre() ? actions.valider() : actions.passer()); bord('s', b(9), () => actions.pause());
    if (kay) { for (const s of [0, 1]) bord('p' + s, b(4 + s) || b(6 + s), () => { actions.appui(s, 1); }, () => actions.relache(s)); bord('ar', b(2), () => actions.appui(-1, -1)); bord('po', b(3), () => actions.posture()); } else { bord('j', b(3), () => actions.sauter()); if (ax(0) || ax(1)) { I.mx = ax(0); I.my = -ax(1); return; } } }
  if (kay) { I.mx = I.my = 0; return; } if (M.l) { I.mx = M.x; I.my = -M.y; return; }
  const x = (h('ArrowRight', 'KeyD') ? 1 : 0) - (h('ArrowLeft', 'KeyA') ? 1 : 0), y = (h('ArrowUp', 'KeyW') ? 1 : 0) - (h('ArrowDown', 'KeyS') ? 1 : 0), l = Math.hypot(x, y) || 1; I.mx = x / l; I.my = y / l;
}
export const tactile = () => !document.body.classList.contains('clavier') && matchMedia('(pointer:coarse)').matches;
