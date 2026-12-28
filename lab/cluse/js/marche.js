// Commandes au doigt pour marcher, les mêmes dans Lisière, Escale et Ascendance.
// Moitié gauche : glisser fait marcher, un anneau très léger apparaît sous le pouce et montre la direction. Moitié droite : glisser tourne la caméra, à deux doigts on zoome.
// Toucher : aller à cet endroit. Toucher deux fois : sauter. La souris n'est pas concernée.
export function marcheTactile(o) {   // o : vue(dx, dy), pince(k), toucher(x, y), saut()
  const MORT = 8, R = 52, D = new Map(), M = { x: 0, y: 0, l: 0, manche: null, vues: 0 };
  let an, ecart = 0, dernier = null;
  function anneau(d) {
    if (!d) { if (an) an.style.opacity = 0; return; }
    if (!an) {
      an = document.createElement('div'); an.id = 'manche'; an.setAttribute('aria-hidden', 'true'); an.innerHTML = '<svg viewBox="-60 -60 120 120" width="120" height="120"><circle r="52" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.5"/><path d="M-14.3 -50A52 52 0 0 1 14.3 -50" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/></svg>';
      an.style.cssText = 'position:fixed;left:0;top:0;width:120px;height:120px;margin:-60px 0 0 -60px;pointer-events:none;z-index:3;opacity:0;transition:opacity .2s;filter:drop-shadow(0 0 2px rgba(20,24,28,.6))'; document.body.append(an);
    }
    an.style.opacity = 1; an.style.transform = `translate(${d.x0}px,${d.y0}px)`; an.lastChild.style.transform = `rotate(${Math.atan2(M.x, -M.y)}rad)`; an.lastChild.style.display = 'block'; an.querySelector('path').style.opacity = 0.25 + M.l * 0.65;
  }
  const compter = () => { M.vues = [...D.values()].filter(d => d.r === 'vue').length; ecart = 0; }, lacher = () => { M.manche = null; M.x = M.y = M.l = 0; anneau(null); };
  M.pose = (id, x, y, r) => { D.set(id, { x, y, x0: x, y0: y, t: performance.now(), bouge: false, r }); if (r === 'manche') M.manche = id; compter(); };
  M.bas = e => {
    const x = e.clientX, y = e.clientY, t = performance.now(), m = D.get(M.manche);
    // deux doigts posés ensemble, même à cheval sur les deux moitiés : c'est un pincement
    const pince = m && !m.bouge && t - m.t < 250; if (pince) { m.r = 'vue'; m.bouge = true; lacher(); }
    M.pose(e.pointerId, x, y, M.manche === null && !pince && x < innerWidth / 2 ? 'manche' : 'vue'); const d = D.get(e.pointerId); if (pince) d.bouge = true;
    if (dernier && t - dernier.t < 320 && Math.hypot(x - dernier.x, y - dernier.y) < 60) { d.saut = true; dernier = null; o.saut(); }
  };
  M.glisse = e => {
    const d = D.get(e.pointerId); if (!d) return false; const x = e.clientX, y = e.clientY; let dx = x - d.x, dy = y - d.y;
    if (!d.bouge) { if (Math.hypot(x - d.x0, y - d.y0) < MORT) return true; d.bouge = true; if (d.r === 'vue') { d.x = x; d.y = y; return true; } }
    d.x = x; d.y = y;
    if (d.r === 'manche') {   // l'anneau suit le pouce quand il s'éloigne trop
      let ex = x - d.x0, ey = y - d.y0; const l = Math.hypot(ex, ey) || 1; if (l > R) { d.x0 = x - ex / l * R; d.y0 = y - ey / l * R; }
      M.l = Math.max(0, Math.min(1, (l - MORT) / (R - MORT - 6))); M.x = ex / l * M.l; M.y = ey / l * M.l; anneau(d); return true;
    }
    const V = [...D.values()].filter(v => v.r === 'vue'); if (V.length > 1) { const k = Math.hypot(V[0].x - V[1].x, V[0].y - V[1].y) || 1; if (ecart) o.pince(ecart / k); ecart = k; dx /= V.length; dy /= V.length; }
    o.vue(dx, dy); return true;
  };
  M.haut = e => {
    const d = D.get(e.pointerId); if (!d) return false; D.delete(e.pointerId); if (M.manche === e.pointerId) lacher(); compter();
    if (e.type === 'pointerup' && !d.bouge && !d.saut && performance.now() - d.t < 400) { dernier = { x: d.x0, y: d.y0, t: performance.now() }; if (M.manche === null || !D.get(M.manche).bouge) o.toucher(d.x0, d.y0); }
    return true;
  };
  M.vider = () => { D.clear(); dernier = null; lacher(); compter(); };
  M.doigts = () => [...D].map(([id, d]) => ({ id, x: d.x, y: d.y, r: d.r }));
  return M;
}
// Élan : on part en marchant, puis on accélère jusqu'à courir. Rend 0 (marche) à 1 (course) ; vite : courir tout de suite (Maj) ; max : plafond (intérieurs, pontons) ; duree : secondes pour passer de la marche à la course
export function elan(e, dt, marche, vite = false, max = 1, duree = 1.7) {
  e.t = marche ? Math.min(1.3 + duree, (e.t || 0) + dt) : Math.max(0, (e.t || 0) - dt * 8);
  const u = Math.max(0, Math.min(1, (e.t - 0.5) / duree)), but = !marche ? 0 : vite ? 1 : u * u * (3 - 2 * u) * max;
  return e.k = (e.k || 0) + (but - (e.k || 0)) * Math.min(1, dt * (but > (e.k || 0) ? 7 * 1.7 / duree : 7));
}
