import { ZONES, nodeOf } from './data/zones.js';
import { BY_ID } from './data/species.js';
import { SYSTEMES, OUTILS, COUT, TOLERANCE_CAP } from './config.js';
import { nouvellePartie, K, horloge, refaitLePlein, nodeCourant } from './core/state.js';
import { cap, aligne, voyage, transit, blocage } from './core/nav.js';
import { sondeTopo, sondeBio, signaturesVisibles } from './core/scan.js';
import { preleve, analyse, convertit, utilise } from './core/samples.js';
import { declencheurs, scenesDe, repli, estBloque, nbFiches, totalEspeces } from './core/story.js';
import { sauve, charge, efface } from './core/save.js';
import { dessineCarte, dessineCadran } from './render/map.js';
import { creeJournal } from './ui/journal.js';
import { dessineJauges, dessineSoute, dessineSystemes, dessineProgres, dessineLecture, dessineActions } from './ui/panels.js';
import { dessineCatalogue } from './ui/catalogue.js';
import { dessineCarteGenerale } from './ui/carte.js';
import { ouvreEchantillon, ouvreAide, ouvreMenu, ouvreFin, ferme } from './ui/modal.js';

const $ = (id) => document.getElementById(id);
const elMap = $('map'), elDial = $('dial'), elLog = $('log'), elReply = $('reply');

const app = {
  s: null,
  journal: null,
  ouvert: new Set(),
  onglet: 'journal',
  sweep: 0,
};

/* ============================================================== rendu ==== */

function rendu() {
  const s = app.s;
  const z = ZONES[s.zone];
  document.body.dataset.biome = z.biome;

  $('tb-zone').textContent = z.nom;
  $('tb-node').textContent = nodeCourant(s).nom;
  $('tb-clock').textContent = horloge(s);
  $('d-zone').textContent = z.nom;

  dessineJauges(app);
  dessineSoute(app, $('hold'));
  dessineSystemes(app, $('systems'));
  dessineProgres(app, $('progress'));
  dessineLecture(app, $('readout'));
  dessineActions(app, $('actions'));

  elMap.setAttribute('viewBox', '0 0 1000 640');
  elMap.innerHTML = dessineCarte(s, { sweep: app.sweep });
  elMap.querySelectorAll('.nd').forEach((g) => {
    g.onclick = () => { s.cible = s.cible === g.dataset.node ? null : g.dataset.node; rendu(); };
  });

  majCadran();

  const gel = app.journal.actif || !!s.fin;
  document.querySelectorAll('[data-scan]').forEach((b) => { b.disabled = gel; });

  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('is-on', t.dataset.tab === app.onglet));
  document.querySelectorAll('.tabview').forEach((v) => { v.hidden = v.dataset.view !== app.onglet; });
  if (app.onglet === 'taxo') dessineCatalogue(app, $('taxo'));
  if (app.onglet === 'carte') dessineCarteGenerale(app, $('carte'));
}

function majCadran() {
  const s = app.s;
  const ici = nodeCourant(s);
  const t = s.cible && s.cible !== s.node ? nodeOf(s.zone, s.cible) : null;
  const b = t ? cap(ici, t) : null;
  elDial.innerHTML = dessineCadran(s, b, t ? aligne(s, ici, t) : false);
}

app.rendu = rendu;
app.majActions = () => { dessineActions(app, $('actions')); dessineJauges(app); };
app.ouvreEchantillon = (uid) => ouvreEchantillon(app, uid);

/* ============================================================ scènes ===== */

function verifieBeats() {
  for (const id of declencheurs(app.s)) {
    app.s.beats[id] = true;
    app.journal.joue(scenesDe(id));
  }
}

function joueBeat(id) {
  if (!id || app.s.beats[id]) return;
  app.s.beats[id] = true;
  const sc = scenesDe(id);
  if (sc) app.journal.joue(sc);
}

app.apresChoix = (opt) => {
  if (opt.eff && opt.eff.fin) {
    const cle = 'fin-' + opt.eff.fin;
    app.s.beats[cle] = true;
    app.journal.joue(scenesDe(cle), () => { sauve(app.s); ouvreFin(app, opt.eff.fin); });
  }
  sauve(app.s);
  rendu();
};

/* =========================================================== actions ===== */

/**
 * Le repli est le filet de sécurité du jeu : il doit se déclencher dès que la
 * partie ne peut plus avancer, pas seulement quand une jauge touche le fond.
 */
function verifieRepli() {
  const s = app.s;
  if (s.fin) return false;
  const sec = s.ox <= 0 || s.en <= 0;
  if (!sec && !estBloque(s)) return false;
  app.journal.ligne('sys', sec
    ? 'RÉSERVE ÉPUISÉE — DÉCLENCHEMENT AUTOMATIQUE'
    : 'IMMOBILISATION — PLUS AUCUNE MANŒUVRE PAYABLE — DÉCLENCHEMENT AUTOMATIQUE');
  const r = repli(s);
  app.journal.joue(scenesDe('panne'));
  app.journal.ligne('sys', `REPLI ACHEVÉ — ${r.cible.nom.toUpperCase()} — RÉSERVES AU PLEIN`);
  return true;
}

/** Prévenir avant l'accident : une seule fois par descente sous le seuil. */
function alerteReserve() {
  const s = app.s;
  if (s.fin) return;
  if (s.en > 30) { s.flags['alerte-en'] = false; return; }
  if (s.en > 14 || s.flags['alerte-en']) return;
  s.flags['alerte-en'] = true;
  app.journal.ligne('solene', s.soute.length
    ? 'La batterie descend. Brûle un échantillon avant que je ne puisse plus rien payer — même un trajet.'
    : 'La batterie descend et la soute est vide. Rentre au relais tant qu’un trajet est encore payable.');
}

function apresAction() {
  const s = app.s;
  if (!verifieRepli()) alerteReserve();
  verifieBeats();
  sauve(s);
  rendu();
}

app.action = (act, arg) => {
  const s = app.s;
  if (app.journal.actif || s.fin) return;
  const z = ZONES[s.zone];
  const ici = nodeCourant(s);

  if (act === 'engager') {
    const to = nodeOf(s.zone, s.cible);
    if (!to || blocage(s, to) || !aligne(s, ici, to)) return;
    const premiere = !s.visites[K(s.zone, to.id)];
    voyage(s, to.id);
    if (premiere && to.arrivee) app.journal.ligne('solene', to.arrivee);
  }

  else if (act === 'transit') {
    const dest = ici.lien;
    const premiere = !s.visites[K(dest.zone, dest.node)];
    const nz = transit(s);
    app.journal.ligne('sys', `TRANSIT — ${nz.nom.toUpperCase()} — RECONFIGURATION DES CAPTEURS`);
    const nd = nodeCourant(s);
    if (premiere && nd.arrivee) app.journal.ligne('solene', nd.arrivee);
  }

  else if (act === 'recharge') {
    refaitLePlein(s);
    s.t += 90;
    app.journal.ligne('sys', 'RELAIS — RÉSERVES AU PLEIN — 1 h 30');
  }

  else if (act === 'carter') {
    s.systemes.carter = true;
    s.en = Math.max(0, s.en - 25);
    s.t += 360;
    app.journal.ligne('solene', 'Six heures à limer des coques de loge mère. J’ai les mains en sang et un carter doublé.');
    app.journal.ligne('sys', 'CARTER RENFORCÉ — INSTALLÉ — PROFONDEUR ADMISSIBLE 900 m');
  }

  else if (act === 'preleve') {
    const sg = (ici.sig || []).find((x) => x.id === arg);
    if (!sg) return;
    const r = preleve(s, sg);
    if (r.err) return app.journal.ligne('sys', 'REFUS — ' + r.err.toUpperCase());
    app.journal.ligne('sys', `PRÉLÈVEMENT — ${s.fiches[sg.sp] ? BY_ID[sg.sp].nom.toUpperCase() : 'ÉCHANTILLON NON IDENTIFIÉ'} — SOUTE ${s.soute.length}`);
    joueBeat('premier-prelevement');
  }

  else if (act === 'analyse') {
    const r = analyse(s, arg);
    if (r.err) return app.journal.ligne('sys', 'REFUS — ' + r.err.toUpperCase());
    app.journal.ligne('sys', `ANALYSE — ${r.sp.nom.toUpperCase()} — ${r.sp.binom}`);
    if (r.deja) app.journal.ligne('solene', 'Rien de neuf. La fiche était déjà écrite, l’échantillon est perdu.');
    if (r.debloque) app.journal.ligne('sys', `SYSTÈME DISPONIBLE — ${SYSTEMES[r.debloque].nom.toUpperCase()}`);
    joueBeat('premiere-analyse');
    if (r.cle) joueBeat(r.cle);
    if (!s.fiches.noyau && s.visites[K('canopee', 'c5')]) joueBeat('cime-tot');
  }

  else if (act === 'convertit') {
    const [uid, vers] = arg.split('|');
    const r = convertit(s, uid, vers);
    if (r.err) return app.journal.ligne('sys', 'REFUS — ' + r.err.toUpperCase());
    app.journal.ligne('sys', `COMBUSTION — ${r.sp.nom.toUpperCase()} — +${r.gain} ${vers === 'ox' ? 'OXYGÈNE' : 'ÉNERGIE'}`);
  }

  else if (act === 'outil') {
    const [uid, cibleId] = arg.split('|');
    const r = utilise(s, uid, cibleId);
    if (r.err) return app.journal.ligne('sys', 'REFUS — ' + r.err.toUpperCase());
    app.journal.ligne('solene', r.txt);
    if (r.effet === 'systeme') app.journal.ligne('sys', 'SYSTÈME INSTALLÉ — CRAMPONS RHIZOÏDES');
    if (r.effet === 'ouvre') app.journal.ligne('sys', `PASSAGE OUVERT — ${r.cible.nom.toUpperCase()}`);
    if (r.effet === 'eclaire') app.journal.ligne('sys', `NŒUD ÉCLAIRÉ — ${r.cible.nom.toUpperCase()} — SONDE BIO POSSIBLE`);
  }

  else if (act === 'sondeTopo' || act === 'sondeBio') {
    if (s.en < COUT[act === 'sondeTopo' ? 'sondeTopo' : 'sondeBio'].en) {
      return app.journal.ligne('sys', 'REFUS — ÉNERGIE INSUFFISANTE');
    }
    if (act === 'sondeTopo') {
      const neufs = sondeTopo(s);
      app.journal.ligne('sys', `SONDE TOPO — ${neufs.length} RÉFLECTEUR(S) NOUVEAU(X)`);
      joueBeat('premiere-sonde');
    } else {
      const { neuves, aveugles } = sondeBio(s);
      app.journal.ligne('sys', `SONDE BIO — ${neuves.length} SIGNATURE(S) ORGANIQUE(S)`);
      if (aveugles.length) app.journal.ligne('sys', `${aveugles.length} NŒUD(S) SANS RETOUR — LUMIÈRE REQUISE`);
      if (!neuves.length && !aveugles.length) app.journal.ligne('solene', 'Rien. Enfin — rien de nouveau. Ce n’est pas la même chose et je préfère l’écrire correctement.');
    }
    balaye();
  }

  apresAction();
};

/** Le balayage : un anneau qui s'ouvre, le temps d'un retour de sonde. */
function balaye() {
  const t0 = performance.now();
  const pas = (t) => {
    app.sweep = Math.min(1, (t - t0) / 900);
    elMap.innerHTML = dessineCarte(app.s, { sweep: app.sweep });
    elMap.querySelectorAll('.nd').forEach((g) => {
      g.onclick = () => { app.s.cible = app.s.cible === g.dataset.node ? null : g.dataset.node; rendu(); };
    });
    if (app.sweep < 1) requestAnimationFrame(pas);
    else { app.sweep = 0; rendu(); }
  };
  requestAnimationFrame(pas);
}

/* ============================================================ cadran ===== */

let glisse = false;
function capDepuis(ev) {
  const r = elDial.getBoundingClientRect();
  const dx = ev.clientX - (r.left + r.width / 2);
  const dy = ev.clientY - (r.top + r.height / 2);
  if (Math.hypot(dx, dy) < 8) return;
  app.s.cap = (Math.round((Math.atan2(dx, -dy) * 180) / Math.PI) + 360) % 360;
  majCadran();
  dessineActions(app, $('actions'));
}
elDial.addEventListener('pointerdown', (e) => {
  if (app.journal.actif || app.s.fin) return;
  glisse = true; elDial.classList.add('is-drag');
  elDial.setPointerCapture(e.pointerId); capDepuis(e);
});
elDial.addEventListener('pointermove', (e) => { if (glisse) capDepuis(e); });
elDial.addEventListener('pointerup', () => { glisse = false; elDial.classList.remove('is-drag'); });
elDial.addEventListener('pointercancel', () => { glisse = false; elDial.classList.remove('is-drag'); });

/* ========================================================= commandes ===== */

document.querySelectorAll('[data-scan]').forEach((b) => {
  b.onclick = () => app.action(b.dataset.scan === 'topo' ? 'sondeTopo' : 'sondeBio');
});
document.querySelectorAll('.tab').forEach((t) => {
  t.onclick = () => { app.onglet = t.dataset.tab; rendu(); };
});
$('btn-menu').onclick = () => ouvreMenu(app);

function tourne(d) {
  app.s.cap = (app.s.cap + d + 360) % 360;
  majCadran();
  app.majActions();
}

addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea')) return;
  if (e.key === 'Escape') return ferme();
  if (!app.s || app.s.fin || app.journal.actif) return;
  const pas = e.shiftKey ? 5 : 1;
  // on accepte `key` comme `code` : les pilotes d'automatisation ne remplissent
  // pas toujours les deux, et la barre d'espace arrive parfois vide
  const k = (e.key || '').toLowerCase(), c = e.code || '';
  if (k === 'arrowleft' || c === 'ArrowLeft') { e.preventDefault(); tourne(-pas); }
  else if (k === 'arrowright' || c === 'ArrowRight') { e.preventDefault(); tourne(pas); }
  else if (k === ' ' || c === 'Space' || (k === '' && c === '')) { e.preventDefault(); app.action('sondeTopo'); }
  else if (k === 'b' || c === 'KeyB') app.action('sondeBio');
  else if (k === 'enter' || c === 'Enter') app.action('engager');
  else if (k === '?') ouvreAide(app);
});

/* ========================================================== amorçage ===== */

function demarre(s, reprise) {
  app.s = s;
  app.ouvert = new Set();
  elLog.innerHTML = '';
  app.journal = creeJournal(app, elLog, elReply);
  rendu();
  // le fil ne se conserve pas d'une session à l'autre : on le rouvre par un point
  if (reprise) {
    const z = ZONES[s.zone];
    app.journal.ligne('sys', `REPRISE — ${z.nom.toUpperCase()} — ${nodeCourant(s).nom.toUpperCase()}`);
    app.journal.ligne('sys',
      `${nbFiches(s)}/${totalEspeces} FICHES · SOUTE ${s.soute.length} · O₂ ${Math.round(s.ox)} % · ÉNERGIE ${Math.round(s.en)} %`);
    app.journal.ligne('solene', reprises[Math.floor(Math.random() * reprises.length)]);
  }
  if (s.fin) { rendu(); setTimeout(() => ouvreFin(app, s.fin), 400); return; }
  verifieRepli();   // une partie sauvegardée en position bloquée se dénoue ici
  verifieBeats();
  rendu();
}

const reprises = [
  'Te revoilà. J’ai tenu le journal à jour en t’attendant, ce qui veut dire que je n’ai rien écrit du tout.',
  'Bien dormi ? Moi non. Reprenons où on en était.',
  'J’ai vérifié les jauges trois fois pendant ton absence. C’était ton travail, je sais.',
  'On reprend. J’ai relu mes notes et je ne les trouve toujours pas rassurantes.',
];

app.recommence = () => { efface(); demarre(nouvellePartie()); $('boot').hidden = true; };

const LIGNES = [
  'contrôle de coque .................. <b>nominal</b>',
  'réserves O₂ / batterie ............. <b>100 % / 100 %</b>',
  'sondeur topographique .............. <b>en ligne</b>',
  'sondeur biologique ................. <b>en ligne</b>',
  'liaison orbitale ................... perdue depuis 212 j',
  'porteuse ........................... <b>VAURY S.</b> — stable',
];

(function boot() {
  const zone = $('boot-lines');
  let i = 0;
  const tic = () => {
    if (i < LIGNES.length) {
      const d = document.createElement('div');
      d.innerHTML = LIGNES[i++];
      zone.append(d);
      setTimeout(tic, 260);
    }
  };
  tic();

  const sauvegarde = charge();
  if (sauvegarde) {
    const b = $('boot-cont');
    b.hidden = false;
    b.classList.add('btn-hot');
    $('boot-new').classList.remove('btn-hot');
    b.onclick = () => { demarre(sauvegarde, true); sors(); };
  }
  $('boot-new').onclick = () => { efface(); demarre(nouvellePartie()); sors(); };

  function sors() {
    const el = $('boot');
    el.classList.add('is-out');
    setTimeout(() => { el.hidden = true; }, 700);
  }
})();
