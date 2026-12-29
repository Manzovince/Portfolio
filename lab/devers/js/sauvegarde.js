// Sauvegarde dans un fichier, la même dans les six jeux : toutes les clés « jeu. » du localStorage, avec les réglages. Importer remplace tout, puis recharge la page.
const clesSauvegarde = jeu => { const L = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith(jeu + '.')) L.push(k); } } catch {} return L; };
// plus rien ne s'écrit jusqu'au rechargement : sinon le jeu, en partant, remettrait l'ancienne partie. L'adresse perd ses paramètres (graine, lieu), sauf ?admin.
function rechargerSauvegarde(ms = 900) { try { Storage.prototype.setItem = () => {}; } catch {} setTimeout(() => location.replace(location.pathname + (/[?&]admin\b/.test(location.search) ? '?admin' : '')), ms); }
export function exporterSauvegarde(jeu) {
  const data = {}; for (const k of clesSauvegarde(jeu)) data[k] = localStorage.getItem(k);
  const d = new Date(), jour = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ jeu, v: 1, date: d.toISOString(), data }, null, 1)], { type: 'application/json' })); a.download = `${jeu}-sauvegarde-${jour}.json`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export function importerSauvegarde(jeu, nom, fichier, dire) {
  fichier.text().then(t => {
    let o = null; try { o = JSON.parse(t); } catch {} const L = o?.jeu === jeu && o.data && typeof o.data === 'object' ? Object.entries(o.data).filter(([k, v]) => k.startsWith(jeu + '.') && typeof v === 'string') : [];
    if (!L.length) return dire(`Ce fichier n’est pas une sauvegarde ${/^[AEIOUÉ]/.test(nom) ? 'd’' : 'de '}${nom}`);
    const j = o.date ? new Date(o.date) : null, quand = j && !isNaN(j) ? ' du ' + j.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    if (!confirm(`Importer la sauvegarde${quand} ? Elle remplace la progression et les réglages de ce navigateur.`)) return;
    const avant = clesSauvegarde(jeu).map(k => [k, localStorage.getItem(k)]);
    try { for (const [k] of avant) localStorage.removeItem(k); for (const [k, v] of L) localStorage.setItem(k, v); }
    catch { try { for (const k of clesSauvegarde(jeu)) localStorage.removeItem(k); for (const [k, v] of avant) localStorage.setItem(k, v); } catch {} return dire('Import impossible : le navigateur refuse d’écrire'); }
    dire('Sauvegarde importée, la page se recharge'); rechargerSauvegarde();
  }).catch(() => dire('Ce fichier ne peut pas être lu'));
}
// tout effacer, sauf les réglages : garde rend vrai pour une clé à garder (sans le préfixe du jeu)
export function effacerSauvegarde(jeu, garde, dire) { for (const k of clesSauvegarde(jeu)) if (!garde(k.slice(jeu.length + 1))) try { localStorage.removeItem(k); } catch {} dire('Progression effacée, la page se recharge'); rechargerSauvegarde(); }
// les trois boutons de la section Sauvegarde ; effacer demande un deuxième appui
export const htmlSauvegarde = '<div class="rg"><span>Fichier<small>Pour garder une copie, ou changer d’appareil</small></span><div class="sd"><button class="bt sec" data-sv="ex">Exporter</button><button class="bt sec" data-sv="im">Importer</button><input type="file" accept=".json,application/json" hidden></div></div><div class="rg"><span>Progression<small>Les réglages sont gardés</small></span><button class="bt sec" data-sv="raz">Tout effacer</button></div>';
export function brancherSauvegarde(el, jeu, nom, dire, raz) {
  const b = k => el.querySelector(`[data-sv=${k}]`), f = el.querySelector('input[type=file]'); let t = 0;
  b('ex').onclick = () => { exporterSauvegarde(jeu); dire('Sauvegarde exportée'); }; b('im').onclick = () => f.click(); f.onchange = () => { if (f.files[0]) importerSauvegarde(jeu, nom, f.files[0], dire); f.value = ''; };
  b('raz').onclick = e => { const c = e.currentTarget; clearTimeout(t); if (c.dataset.s) { delete c.dataset.s; c.textContent = 'Tout effacer'; raz(); } else { c.dataset.s = 1; c.textContent = 'Confirmer l’effacement'; t = setTimeout(() => { delete c.dataset.s; c.textContent = 'Tout effacer'; }, 5000); } };
}
