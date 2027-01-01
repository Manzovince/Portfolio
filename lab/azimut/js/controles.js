// Commandes : un pouce (manche flottant : direction et allure), clavier, manette. Rien ne dépend du jeu.
const $ = id => document.getElementById(id), c = $('c');
// x, y : direction voulue dans le repère de l'écran (y vers le haut), a : allure 0…1,5 (1 : course, 1,5 : sprint), tient : la main est posée, file : il court tout seul
export const I = { x: 0, y: 0, a: 0, tient: false, file: false, saut: false }, glisse = { dx: 0, dy: 0, pince: 0, tenu: 0 };
export const actions = { carte() {}, camp() {}, reglages() {}, pause() {}, refaire() {}, quitter() {}, vue() {}, valider() {}, geste() {}, libre: () => true };
const T = new Map(), K = new Set(), vues = new Set(), RAY = 62, CRANS = [0, 0.34, 0.67, 1, 1.25, 1.5]; let pouce = null, ecart0 = 0, cran = 2, sautT = 0, courir = null;
const man = $('manche'), bout = man.firstElementChild;
const dessiner = () => { man.hidden = !pouce; if (!pouce) return; const dx = pouce.x - pouce.x0, dy = pouce.y - pouce.y0, d = Math.hypot(dx, dy), k = d > RAY ? RAY / d : 1; man.style.transform = `translate(${pouce.x0}px,${pouce.y0}px)`; bout.style.transform = `translate(${dx * k}px,${dy * k}px)`; man.classList.toggle('fond', d > RAY * 1.35); man.classList.toggle('sprint', I.a > 1.4); };
function lire() { if (!pouce) return; const dx = pouce.x - pouce.x0, dy = pouce.y0 - pouce.y, d = Math.hypot(dx, dy); I.tient = d > 9; if (!I.tient) { I.a = 0; return; } I.file = false; I.x = dx / d; I.y = dy / d; I.a = d < RAY * 1.35 ? Math.min(1, Math.max(0.2, (d - 6) / (RAY - 8))) : Math.min(1.5, 1 + (d - RAY * 1.35) / 64);   // au-delà du cercle : course vive, puis sprint
  pouce.fort = d > RAY * 1.35; }
c.addEventListener('pointerdown', e => {
  e.preventDefault(); if (e.pointerType === 'mouse' && e.button) return; document.body.classList.toggle('clavier', e.pointerType === 'mouse'); try { c.setPointerCapture(e.pointerId); } catch {} actions.geste(); const o = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t: performance.now() }; T.set(e.pointerId, o);
  if (e.pointerType !== 'mouse' && !pouce && actions.libre() && e.clientY > innerHeight * 0.36) { pouce = o; o.manche = true; dessiner(); return; }
  if (pouce && e.pointerType !== 'mouse') o.saut = true; vues.add(o); glisse.tenu = vues.size; ecart0 = 0;
});
c.addEventListener('pointermove', e => { const o = T.get(e.pointerId); if (!o) return; const n = vues.size; if (!o.manche) { glisse.dx += (e.clientX - o.x) / n; glisse.dy += (e.clientY - o.y) / n; } o.x = e.clientX; o.y = e.clientY; if (Math.hypot(o.x - o.x0, o.y - o.y0) > 12) o.saut = false; if (o.manche) { lire(); dessiner(); } else if (n === 2) { const [a, b] = [...vues], d = Math.hypot(a.x - b.x, a.y - b.y) || 1; if (ecart0) glisse.pince += ecart0 / d - 1; ecart0 = d; } });
const fin = e => { const o = T.get(e.pointerId); if (!o) return; T.delete(e.pointerId); vues.delete(o); glisse.tenu = vues.size; ecart0 = 0;
  if (o.manche) { pouce = null; I.tient = false; if (o.fort && e.type === 'pointerup') { I.file = true; I.a = 1; } else I.a = 0; dessiner(); } else if (o.saut && performance.now() - o.t < 260) sautT = 0.12; };   // lâcher au-delà du cercle : il continue seul ; second doigt tapé : saut
for (const t of ['pointerup', 'pointercancel']) c.addEventListener(t, fin);
c.addEventListener('contextmenu', e => e.preventDefault()); c.addEventListener('wheel', e => { glisse.pince += Math.max(-60, Math.min(60, e.deltaY)) * 0.0016; }, { passive: true }); document.addEventListener('gesturestart', e => e.preventDefault()); document.addEventListener('touchmove', e => { if (e.target.tagName === 'CANVAS') e.preventDefault(); }, { passive: false });
export function relacher() { T.clear(); K.clear(); vues.clear(); pouce = null; glisse.tenu = 0; Object.assign(I, { x: 0, y: 0, a: 0, tient: false, file: false, saut: false }); sautT = 0; dessiner(); }
const h = (...k) => k.some(x => K.has(x));
addEventListener('keydown', e => { if (e.target.type === 'range' && e.code !== 'Escape') return; const k = e.code, l = e.key.toLowerCase(); if (e.repeat || e.metaKey || e.ctrlKey) { if (k === 'Space' || k.startsWith('Arrow')) e.preventDefault(); return; } document.body.classList.add('clavier'); if (k.startsWith('Arrow') || k === 'Space' && !(e.target instanceof HTMLButtonElement)) e.preventDefault(); K.add(k); K.add('=' + l);
  if (/^Digit[1-5]$/.test(k)) cran = +k[5]; else if (/^[1-5]$/.test(l)) cran = +l; if (l === 'm') actions.carte(); if (l === 'b') actions.camp(); if (l === 'o') actions.reglages(); if (k === 'Escape') actions.pause(); if (l === 'r') actions.refaire(); if (l === 'x') actions.quitter(); if (l === 'c') actions.vue(); if (l === 'f') { I.file = !I.file; } if (k === 'Enter' && !(e.target instanceof HTMLButtonElement)) actions.valider(); if (k === 'Space') sautT = 0.12; });
addEventListener('keyup', e => { K.delete(e.code); K.delete('=' + e.key.toLowerCase()); }); addEventListener('blur', relacher);
export const crans = () => cran;
export function majCommandes(dt) {
  sautT -= dt; I.saut = sautT > 0; if (pouce) { lire(); return; }
  const x = (h('ArrowRight', '=d') ? 1 : 0) - (h('ArrowLeft', '=q', '=a') ? 1 : 0), y = (h('ArrowUp', '=z', '=w') ? 1 : 0) - (h('ArrowDown', '=s') ? 1 : 0), g = [...(navigator.getGamepads?.() || [])].find(Boolean);
  if (g && Math.hypot(g.axes[0], g.axes[1]) > 0.18) { const d = Math.hypot(g.axes[0], g.axes[1]); I.x = g.axes[0] / d; I.y = -g.axes[1] / d; I.a = Math.min(1, d) * (0.67 + 0.83 * (g.buttons[7]?.value || 0)); I.tient = true; I.file = false; if (g.buttons[0]?.pressed) I.saut = true; glisse.dx -= (g.axes[2] || 0) * 6; return; } if (g?.buttons[0]?.pressed) I.saut = true;
  if (x || y) { const d = Math.hypot(x, y); I.x = x / d; I.y = y / d; I.tient = true; I.file = false; I.a = h('ShiftLeft', 'ShiftRight') ? 1.5 : CRANS[cran]; } else { I.tient = false; if (!I.file) I.a = 0; else if (document.body.classList.contains('clavier')) I.a = h('ShiftLeft', 'ShiftRight') ? 1.5 : CRANS[cran]; }
}
export const tactile = () => !document.body.classList.contains('clavier');
