// Page Réglages de Schuss, Dévers, Ascendance et Cluse : cinq sections, dans le même ordre que Lisière et Escale (leurs index.html). Chaque jeu donne ses vues, ses distances et ce qui lui est propre.
// L'heure et la météo se règlent dans le panneau admin : construireTemps.
import { htmlSauvegarde, brancherSauvegarde } from './sauvegarde.js?v=14';
export const QUAL_TXT = { auto: 'S’ajuste toute seule si l’image saccade', haute: 'Image nette, ombres fines', moyenne: 'Image un peu plus douce', basse: 'Pour les téléphones et les vieux portables' };
export const seg = (k, L) => `<div class="seg" data-k="${k}">${L.map(([v, n]) => `<button data-v="${v}">${n}</button>`).join('')}</div>`, rang = (n, c, aide = '') => `<div class="rg"><span>${n}${aide ? `<small>${aide}</small>` : ''}</span>${c}</div>`;
export const OUI = [[true, 'Activé'], [false, 'Coupé']];
const heureTxt = h => `${h | 0} h ${String(Math.round(h % 1 * 60)).padStart(2, '0')}`, curseur = (k, a, b, p, n) => `<div class="hr"><input type="range" data-c="${k}" min="${a}" max="${b}" step="${p}" aria-label="${n}"><span></span></div>`;
// « Loin » donne à peu près le même cadre dans les six jeux (23 m de haut autour du personnage) : c'est la vue de départ
const DISTANCES = [[0.78, 'Proche'], [1, 'Normale'], [1.35, 'Loin'], [2.1, 'Très loin']];
const TXT = { heure: heureTxt, duree: v => v + ' min', vol: v => Math.round(v * 100) + ' %' };
// relie les rangées d'un bloc aux choix gardés (E.reg) et au jeu ; rend la mise à jour de l'affichage
function brancher({ el, E, J, SON, sauver }, fin = () => {}) {
  const g = E.reg;
  const maj = () => { for (const b of el.querySelectorAll('.seg button')) { const on = String(g[b.parentNode.dataset.k]) === b.dataset.v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
    for (const c of el.querySelectorAll('[data-c]')) { const v = c.dataset.c === 'heure' ? J.heure() : g[c.dataset.c]; c.value = v; c.nextSibling.textContent = TXT[c.dataset.c](v); } fin(); };
  const poser = (k, v) => { g[k] = v; J.regler(k, v); maj(); };
  for (const b of el.querySelectorAll('.seg button')) b.onclick = () => { const v = b.dataset.v; poser(b.parentNode.dataset.k, v === 'true' ? true : v === 'false' ? false : isNaN(v) ? v : +v); sauver(); SON.clic(); };
  for (const c of el.querySelectorAll('[data-c]')) { c.oninput = () => { const v = +c.value; if (c.dataset.c === 'vol' && !g.son && v > 0) poser('son', true); poser(c.dataset.c, v); }; c.onchange = () => { sauver(); if (c.dataset.c === 'vol') SON.clic(); }; }
  return maj;
}
// section Temps, dans le panneau admin ; heures : matin, midi, soir, nuit
export function construireTemps(o) {
  const { el, TEMPS, heures = [9, 13, 18.5, 22.5] } = o;
  el.innerHTML = rang('Heure', seg('heure', [['defile', 'Défile'], ...['Matin', 'Midi', 'Soir', 'Nuit'].map((n, i) => [heures[i], n])])) + rang('Heure précise', curseur('heure', 0, 23.75, 0.25, 'Heure précise'), 'Le temps s’arrête à cette heure') + rang('Durée d’un jour', curseur('duree', 1, 60, 1, 'Durée d’un jour')) + rang('Météo', seg('temps', [['auto', 'Changeante'], ...Object.entries(TEMPS).map(([k, v]) => [k, v.n])]));
  brancher(o)();
}
// propre : les rangées de la section Le jeu ; raz : remet la partie à zéro
export function construireReglages(o) {
  const { el, jeu, nom, E, J, SON, TEMPS, sauver, annonce, vues = null, aideVue = '', distances = DISTANCES, propre = '', raz } = o, g = E.reg;
  el.innerHTML = '<div class="rgs">' + (J.enDefi() ? rang('Défi en cours', '<button class="bt sec" data-r="aband">Abandonner</button>') : '')
    + '<h2>Vue</h2>' + (vues ? rang('Vue', seg('vue', vues), aideVue) : '') + rang('Distance', seg('cam', distances), 'Aussi à deux doigts ou à la molette')
    + '<h2>Son</h2>' + rang('Son', seg('son', OUI)) + rang('Volume', curseur('vol', 0, 1, 0.05, 'Volume'))
    + '<h2>Image</h2>' + rang('Flou maquette', seg('tilt', OUI)) + rang('Qualité', seg('qual', [['auto', 'Automatique'], ['haute', 'Haute'], ['moyenne', 'Moyenne'], ['basse', 'Basse']]), ' ')
    + '<h2>Le jeu</h2>' + propre + rang('Conseils du début', '<button class="bt sec" data-r="conseils">Revoir</button>')
    + '<h2>Sauvegarde</h2>' + htmlSauvegarde + '</div>';
  const aide = el.querySelector('[data-k=qual]').parentNode.querySelector('small');
  const maj = brancher(o, () => { aide.textContent = QUAL_TXT[g.qual]; });
  const r = k => el.querySelector(`[data-r=${k}]`); r('conseils').onclick = e => { J.revoir(); e.currentTarget.textContent = 'Relancés'; }; if (r('aband')) r('aband').onclick = () => { J.quitterDefi(); J.reprendre(); };
  brancherSauvegarde(el, jeu, nom, annonce, () => { raz(); annonce('Progression effacée'); SON.clic(); construireReglages(o); }); maj();
}
