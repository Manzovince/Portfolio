// Les fiches du carnet, les mêmes dans les six jeux : une petite image, un nom, une ligne. Fichier partagé : l'original est dans commun/js/, les jeux n'en ont qu'une copie
// Les images sont des fichiers, carnet/<nom>.jpg dans chaque jeu : voir commun/outils/vignettes.mjs pour les refaire quand un modèle change.
// Une entrée : { vu, n: nom, t: texte, img: nom du fichier ou tracé [[x, z], …], n0: titre tant qu'on ne l'a pas vue, t0: indice }
export const rienCarnet = '<svg viewBox="0 0 60 40"><text x="30" y="21" text-anchor="middle" dominant-baseline="central">?</text></svg>';
function traceCarnet(P) {
  let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, z] of P) { a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, z); d = Math.max(d, z); }
  const k = Math.min(46 / (c - a || 1), 28 / (d - b || 1)), X = x => (30 + (x - (a + c) / 2) * k).toFixed(1), Y = z => (20 + (z - (b + d) / 2) * k).toFixed(1), n = P.length - 1;
  return `<svg class="tr" viewBox="0 0 60 40"><polyline points="${P.map(([x, z]) => X(x) + ',' + Y(z)).join(' ')}"/><circle cx="${X(P[0][0])}" cy="${Y(P[0][1])}" r="1.8"/><circle class="fin" cx="${X(P[n][0])}" cy="${Y(P[n][1])}" r="1.8"/></svg>`;
}
export const fichesCarnet = L => `<div class="fiches">${[...L].sort((a, b) => !!b.vu - !!a.vu).map(e => `<figure class="${e.vu ? 'vu' : 'manque'}"><div class="im photo">${!e.vu || !e.img ? rienCarnet : typeof e.img === 'string' ? `<img src="carnet/${e.img}.jpg" alt="" loading="lazy" decoding="async">` : traceCarnet(e.img)}</div><figcaption><b>${e.vu ? e.n : e.n0 || 'Pas encore vu'}</b><span>${(e.vu ? e.t : e.t0 ?? e.t) || ''}</span></figcaption></figure>`).join('')}</div>`;
// une image qui manque laisse la place au « ? » (l'erreur d'une image ne remonte pas : on l'écoute en descendant)
document.addEventListener('error', e => { const i = e.target; if (i?.matches?.('.fiches img')) i.outerHTML = rienCarnet; }, true);
