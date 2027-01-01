// Boussole du haut de l'écran et onglets du panneau de pause, les mêmes dans les cinq jeux Grand Air. Le style du panneau est dans commun/panneau.css.
const CARDS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'], CREME = '#f7f1e3', JAUNE = '#f2b632';
// symboles d'une dizaine de pixels, dessinés autour de (0, 0)
const SYMB = {
  but: g => { g.fillStyle = JAUNE; g.beginPath(); g.moveTo(0, -5); g.lineTo(4.5, 0); g.lineTo(0, 5); g.lineTo(-4.5, 0); g.closePath(); g.fill(); },
  vent: g => { g.strokeStyle = JAUNE; g.beginPath(); g.moveTo(0, -4.5); g.lineTo(0, 4.5); g.moveTo(-2.7, 1.5); g.lineTo(0, 4.5); g.lineTo(2.7, 1.5); g.stroke(); },
  lieu: g => { g.beginPath(); g.arc(0, 0, 2.3, 0, 7); g.fill(); },
  inconnu: g => { g.beginPath(); g.arc(0, 0, 2.6, 0, 7); g.stroke(); },
  repere: g => { g.beginPath(); g.moveTo(-2.5, 5); g.lineTo(-2.5, -5); g.stroke(); g.beginPath(); g.moveTo(-2.5, -5); g.lineTo(4, -2.4); g.lineTo(-2.5, 0.4); g.closePath(); g.fill(); },
  remontee: g => { g.beginPath(); g.moveTo(-5, -2.8); g.lineTo(5, -5); g.moveTo(0, -4); g.lineTo(0, -1); g.stroke(); g.fillRect(-3, -1, 6, 5.5); },
  pose: g => { g.beginPath(); g.arc(0, 0, 4.2, 0, 7); g.stroke(); g.beginPath(); g.arc(0, 0, 1.3, 0, 7); g.fill(); },
  bateau: g => { g.beginPath(); g.moveTo(0.7, -5.5); g.lineTo(5, 1.5); g.lineTo(0.7, 1.5); g.closePath(); g.moveTo(-0.7, -3.5); g.lineTo(-4, 1.5); g.lineTo(-0.7, 1.5); g.closePath(); g.moveTo(-5, 2.7); g.lineTo(5.6, 2.7); g.lineTo(4, 5.3); g.lineTo(-3.2, 5.3); g.closePath(); g.fill(); },
};
let bousV = '';
export const versCap = (dx, dz) => Math.atan2(dx, -dz) * 180 / Math.PI;   // le nord est vers z négatif
export function boussole(cv, cap, L = []) {   // cap : le haut de la vue, en degrés ; L : [symbole, direction en degrés]
  const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(2, devicePixelRatio || 1); if (!w) return;
  const v = w + '|' + cap.toFixed(1) + L.map(([s, a]) => s + a.toFixed(1)).join(); if (v === bousV) return; bousV = v;
  if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d'), k = w / (w > 240 ? 150 : 120), X = a => w / 2 + (((a - cap) % 360 + 540) % 360 - 180) * k, bord = x => Math.max(0, Math.min(1, x / 40, (w - x) / 40));
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = g.lineCap = 'round';
  for (let a = 0; a < 360; a += 15) {
    const x = X(a); if (x < 4 || x > w - 4) continue; g.globalAlpha = bord(x) * (a % 45 ? 0.45 : 1);
    if (a % 45 === 0) { g.fillStyle = a ? CREME : JAUNE; g.font = `500 ${a % 90 ? 9 : 12}px Futura, 'Trebuchet MS', sans-serif`; g.fillText(CARDS[a / 45], x, h - 9); }
    else { g.strokeStyle = CREME; g.lineWidth = 1; g.beginPath(); g.moveTo(x, h - 7); g.lineTo(x, h - 11); g.stroke(); }
  }
  for (const [s, a] of L) { const x = X(a); if (x < 7 || x > w - 7) continue; g.save(); g.globalAlpha = bord(x); g.translate(x, 6.5); g.fillStyle = g.strokeStyle = CREME; g.lineWidth = 1.3; SYMB[s](g); g.restore(); }
  g.globalAlpha = 1; g.fillStyle = JAUNE; g.beginPath(); g.moveTo(w / 2 - 3, h); g.lineTo(w / 2 + 3, h); g.lineTo(w / 2, h - 3.5); g.closePath(); g.fill();
}
// un dessin par onglet ; sur téléphone tenu droit, la barre du haut rappelle le nom de l'onglet ouvert
const ONG = {
  plan: 'M9 4 3 6.5v13L9 17l6 2.5 6-2.5V4l-6 2.5zM9 4v13M15 6.5v13', defis: 'M6 21V4M6 4.5h12l-3 4 3 4H6', objectifs: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', histoire: 'M4 5c3-1 6-.5 8 1.5 2-2 5-2.5 8-1.5v13c-3-1-6-.5-8 1.5-2-2-5-2.5-8-1.5zM12 6.5v13',
  plongees: 'M3 7h18v6a4 4 0 0 1-4 4c-2.5 0-3-2.5-5-2.5S9.5 17 7 17a4 4 0 0 1-4-4z', sac: 'M6 9a6 6 0 0 1 12 0v11H6zM9.5 3.5h5M9 14h6v6M9 14v6', carnet: 'M6 3h12v18H6zM9 3v18M12 8h3M12 12h3', voile: 'M3 11c2-8 16-8 18 0-3-2-5-2-6 0-1.5-1.5-4.5-1.5-6 0-1-2-3-2-6 0zM4 11.5l8 9 8-9', velo: 'M6 18a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM18 18a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM6 14.5 9.5 8h6l2.5 6.5M9.5 8l3 6.5 3-6.5M8 6.5h3M14.5 5.5h2.5',
  bateau: 'M2 13c5 1.200 15 1.200 20 0-1.500 4-5 5.500-10 5.500S3.500 17 2 13zM9 13.500c0-2.500 6-2.500 6 0M5 4l14 6M4 3l2.500 2M18 9.500l3 1.500',
  materiel: 'M8 21V6c0-2 .6-3 1.500-3S11 4 11 6v15zM8 12h3M15 21c-1.200 0-2-.8-2-2V5c0-1.200.8-2 2-2h2c1.200 0 2 .8 2 2v14c0 1.200-.8 2-2 2zM13 9h6M13 15h6',
  reglages: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', commandes: 'M7 7h10a4 4 0 0 1 4 4v3a3 3 0 0 1-5.5 1.5h-7A3 3 0 0 1 3 14v-3a4 4 0 0 1 4-4zM8 9.5v3M6.5 11h3M15.5 11h.01M17.5 11h.01', admin: 'M14 6a4.5 4.5 0 0 1 6-1l-3 3 .5 2 2 .5 1-1.5a4.5 4.5 0 0 1-6 4.5L8 20l-4-4 6.5-6.5A4.5 4.5 0 0 1 14 6z', assets: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
};
export function onglets() {
  const P = document.getElementById('panneau'), B = [...P.querySelectorAll('nav [data-o]')], titre = () => { const b = B.find(q => q.classList.contains('on')); if (b && P.dataset.titre !== b.textContent) P.dataset.titre = b.textContent; };
  for (const b of B) { const n = b.textContent; b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ONG[b.dataset.o] || ONG.plan}"/></svg><span>${n}</span>`; new MutationObserver(() => { titre(); if (b.classList.contains('on')) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }).observe(b, { attributes: true, attributeFilter: ['class'] }); }
}
