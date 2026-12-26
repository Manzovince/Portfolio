// Écran de chargement, le même dans les cinq jeux Grand Air : fond uni, nom du jeu, une phrase qui change, une barre fine. Puis le jeu apparaît en fondu.
// Page : <div id="loading"><b>Nom</b><span id="loadmsg"></span><i id="loadbar"></i></div>. Les phrases changent au rythme de la lecture, pas à celui des étapes.
export function chargement(phrases, total) {
  const D = document, el = D.getElementById('loading'), msg = D.getElementById('loadmsg'), bar = D.getElementById('loadbar'), DUREE = 3200; let n = 0, i = 0, t = performance.now(), on = true, horloge = 0;
  const dire = () => { msg.textContent = phrases[i % phrases.length]; t = performance.now(); }, p = v => bar.style.setProperty('--p', Math.max(0, Math.min(1, v)));
  const tourner = () => { clearInterval(horloge); horloge = setInterval(() => { if (performance.now() - t < DUREE) return; i++; t = performance.now(); msg.style.opacity = 0; setTimeout(() => { if (on) dire(); msg.style.opacity = 1; }, 250); }, 200); };
  if (msg && bar) { dire(); tourner(); }
  return {
    avance(v) { if (bar) p(v ?? ++n / total); },   // sans valeur : une étape de plus sur le total
    montrer() { if (on || !bar) return; on = true; el.classList.remove('gone'); bar.classList.add('net'); p(0); void bar.offsetWidth; bar.classList.remove('net'); i++; dire(); tourner(); },   // nouveau chargement en cours de partie
    fin(debut) { if (!on) return; on = false; clearInterval(horloge); if (bar) p(1); let k = 4; const f = () => { if (on) return; if (k--) requestAnimationFrame(f); else { el.classList.add('gone'); debut?.(); } }; f(); },   // quelques images sont dessinées avant le fondu ; debut() est appelé quand il commence
    rate(e) { clearInterval(horloge); on = true; msg.style.opacity = 1; msg.textContent = 'Erreur au chargement : ' + e.message; },
  };
}
