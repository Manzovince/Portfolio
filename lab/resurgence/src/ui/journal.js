import { VOIX } from '../data/story.js';
import { esc } from '../render/svg.js';
import { horloge } from '../core/state.js';
import { choixDisponible, applique } from '../core/story.js';

/**
 * Le fil du journal. Les répliques tombent l'une après l'autre ; un choix
 * arrête tout et attend. Un clic dans le fil précipite ce qui reste.
 */
export function creeJournal(app, elLog, elReply) {
  let file = [];
  let timer = null;
  let attente = null;

  const j = {
    /** Bloquant : uniquement quand une question attend une réponse. */
    get actif() { return !!attente; },
    /** Le fil débite encore, mais rien n'empêche d'agir pendant ce temps. */
    get occupe() { return file.length > 0 || !!timer; },

    joue(scenes, apres) {
      file = file.concat(scenes.map((sc) => ({ ...sc })));
      if (apres) file.push({ fin: apres });
      if (!timer && !attente) suite();
    },

    ligne(qui, txt) { pousse({ qui, txt }); },

    vide() {
      file = []; attente = null;
      if (timer) { clearTimeout(timer); timer = null; }
      elReply.innerHTML = '';
    },
  };

  function suite() {
    timer = null;
    if (attente) return;
    const sc = file.shift();
    if (!sc) { app.majActions(); return; }

    if (sc.fin) { sc.fin(); return suite(); }

    if (sc.choix) { demande(sc.choix); return; }

    pousse(sc);
    const delai = sc.qui === 'sys' ? 340 : Math.min(1500, 380 + sc.txt.length * 5);
    timer = setTimeout(suite, delai);
    app.majActions();
  }

  function pousse({ qui, txt }) {
    const d = document.createElement('div');
    d.className = `entry ${qui}`;
    d.innerHTML =
      `<span class="stamp">${esc(horloge(app.s))}</span>` +
      `<div class="who">${esc(VOIX[qui] || qui)}</div><p>${esc(txt)}</p>`;
    elLog.append(d);
    elLog.scrollTop = elLog.scrollHeight;
  }

  function demande(choix) {
    attente = choix;
    pousse({ qui: 'unite', txt: '?' });
    elLog.lastElementChild.querySelector('p').textContent = choix.q;
    elReply.innerHTML = '';
    for (const opt of choix.opts) {
      const ok = choixDisponible(app.s, opt);
      const b = document.createElement('button');
      // au-delà de deux branches, aucune n'est mise en avant : c'est un choix,
      // pas une recommandation
      b.className = 'btn' + (ok && choix.opts.length <= 2 ? ' btn-hot' : '');
      b.disabled = !ok;
      b.innerHTML = esc(opt.label) + (ok ? '' : `<small>${esc(opt.verrouTxt || 'indisponible')}</small>`);
      b.onclick = () => repond(opt);
      elReply.append(b);
    }
    if (choix.opts.length > 2) elReply.style.flexDirection = 'column';
    else elReply.style.flexDirection = '';
    app.majActions();
  }

  function repond(opt) {
    attente = null;
    elReply.innerHTML = '';
    elReply.style.flexDirection = '';
    if (opt.txt) pousse({ qui: 'unite', txt: opt.txt });
    if (opt.eff) applique(app.s, opt.eff);
    if (opt.rep) file = opt.rep.map((x) => ({ ...x })).concat(file);
    app.apresChoix(opt);
    timer = setTimeout(suite, 420);
  }

  // un clic dans le fil précipite le débit
  elLog.addEventListener('click', () => {
    if (!timer || attente) return;
    clearTimeout(timer); timer = null;
    while (file.length && !file[0].choix && !file[0].fin) pousse(file.shift());
    suite();
  });

  return j;
}
