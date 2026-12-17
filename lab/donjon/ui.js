import { DECK, FACES, REGLES, OBJETS, CHEMINS, CONTENUS, BOSS, FORMES, SAC, scene, utiliserDeck, deckActif, DECKS } from './decks.js';
import { creerPartie, actionsDispo, jouer, retourner, utiliserObjet, modificateur, LIGNES, STRATEGIES, simuler, face, rotations, cases, tient, placer, jeter } from './moteur.js';
import { feuilleHTML, nouvelleTrace, noter, formeSVG, ABREV } from './feuille.js';
import { creerDe } from './de.js';

const $ = s => document.querySelector(s);
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const NOM_OBJ = new Proxy({}, { get: (_, k) => (OBJETS[k]?.nom || String(k)).toLowerCase() });

// ───── Effets en notation compacte ─────
function effets(e) {
  const b = [];
  const sg = n => (n > 0 ? '+' : '−') + Math.abs(n);
  if (e.pv) b.push(`<span class="${e.pv < 0 ? 'fx-m' : ''}">${sg(e.pv)}&nbsp;PV</span>`);
  if (e.torche) b.push(`<span class="${e.torche < 0 ? 'fx-m' : ''}">${sg(e.torche)}&nbsp;lum</span>`);
  if (e.or) b.push(`${sg(e.or)}&nbsp;or`);
  for (const g of [].concat(e.gain || [])) b.push(`+${NOM_OBJ[g]}`);
  if (e.bonus) b.push(`+${e.bonus}&nbsp;dé`);
  if (e.boss) b.push(`${sg(e.boss)}&nbsp;G`);
  if (e.skip) b.push(`saute&nbsp;${e.skip}`);
  if (e.flip) b.push('<span class="sym">⇄</span>');
  else if (e.go) b.push('<span class="sym">→</span>');
  return b.join(' ') || '–';
}

function carteHTML(carte, cote, { dispo = null, hit = null, statique = false } = {}) {
  const f = face(carte, cote);
  const lieu = [CHEMINS[f.chemin], CONTENUS[f.contenu]].filter(Boolean).join(' · ');
  const rows = f.actions.map((a, i) => {
    const d = dispo ? dispo[i] : { ok: false };
    const note = (d.raison && d.raison !== '') ? d.raison
      : [a.once && 'une fois', a.use && `utilise ${NOM_OBJ[a.use]}`, a.need && `il faut ${NOM_OBJ[a.need]}`, a.prix && `${a.prix} or`].filter(Boolean).join(' · ');
    const cl = statique ? '' : d.ok ? 'on' : 'off';
    const h = hit && hit.i === i ? hit.l : -1;
    const cells = a.auto ? `<div class="c auto ${h >= 0 ? 'hit' : ''}">${effets(a.auto)}</div>`
      : a.table.map((r, l) => `<div class="c ${h === l ? 'hit' : ''}" title="${esc(r.t)}">${effets(r)}</div>`).join('');
    return `<div class="act ${cl}" data-i="${i}"><div class="nom">${esc(a.label)}${note ? `<small>${esc(note)}</small>` : ''}</div>${cells}</div>`;
  }).join('');
  return `<article class="carte ${cote}${f.noire ? ' noire' : ''}">
    <div class="coin">${carte.num}<span>${cote === 'recto' ? 'A' : 'B'}</span></div>
    <div class="vision">${scene(f)}</div>
    <h2>${esc(f.titre)}</h2><p class="lieu">${lieu}</p>
    <p class="recit">${esc(f.texte)}</p>
    <div class="acts"><div class="h">d6</div>${LIGNES.map(l => `<div class="h">${l}</div>`).join('')}${rows}</div>
  </article>`;
}

// ───── Partie ─────
let S, T, phase = 'choix', dernier = null, De;

function nouvellePartie() {
  S = creerPartie({ manuel: true, regles: { longueur: +$('#longueur').value } });
  T = nouvelleTrace(S);
  noter(T, `départ : ${S.pv} PV, lumière ${S.torche}`);
  phase = 'choix'; dernier = null;
  $('#resultat').innerHTML = '';
  rendreCarte(); rendreFeuille();
}

function rendreCarte() {
  const dispo = phase === 'choix' ? actionsDispo(S) : null;
  const hit = dernier && dernier.num === S.carte.num && dernier.cote === S.cote ? { i: dernier.i, l: dernier.ligne ?? 0 } : null;
  $('#emplacement').innerHTML = carteHTML(S.carte, S.cote, { dispo, hit });
  $('#emplacement').querySelectorAll('.act.on').forEach(el => el.onclick = () => agir(+el.dataset.i));
}

let placement = null;     // { obj, rot, apercu, fin }
function rendreFeuille() {
  $('#feuille').innerHTML = feuilleHTML(S, T, placement);
  if (placement) {
    $('#feuille').querySelectorAll('.z').forEach(z => {
      const cs = () => cases(rotations(placement.obj)[placement.rot], +z.dataset.r, +z.dataset.c);
      z.onmouseenter = () => {          // aperçu sans redessiner la feuille (sinon le clic se perd)
        const svg = z.closest('svg'), ok = tient(S, cs());
        svg.querySelector('.apercu')?.remove();
        svg.insertAdjacentHTML('afterbegin', `<g class="apercu">${cs().map(([i, j]) => `<rect x="${j * 20 + 3}" y="${i * 20 + 3}" width="14" height="14" rx="3" fill="${ok ? '#3d3d3d' : '#b8402f'}" opacity=".3"/>`).join('')}</g>`);
      };
      z.onclick = () => {
        if (!placer(S, placement.obj, cs())) return;
        noter(T, `dessine : ${placement.obj}`);
        S.aPlacer.shift(); etapePlacement();
      };
    });
    return;
  }
  $('#feuille').querySelectorAll('.inst.usable').forEach(g => g.onclick = () => {
    if (phase === 'lancer') return;
    const t = utiliserObjet(S, S.inst[g.dataset.inst].obj);
    if (t) { noter(T, t); rendreFeuille(); if (phase === 'choix') rendreCarte(); }
  });
}

// Chaque objet gagné doit être dessiné dans le sac (5×6) ; sinon on le laisse.
function placerObjets(fin) {
  placement = { obj: null, rot: 0, apercu: null, fin, phase };
  phase = 'placement';
  etapePlacement();
}
function etapePlacement() {
  const zone = $('#placement');
  if (!S.aPlacer.length) {
    const fin = placement.fin; phase = placement.phase; placement = null;
    zone?.remove(); rendreFeuille(); if (phase === 'choix') rendreCarte(); fin(); return;
  }
  const obj = S.aPlacer[0];
  if (placement.obj !== obj) { placement.obj = obj; placement.rot = 0; }
  placement.apercu = null;
  const formes = rotations(obj);
  const html = `<p>Dessine <b>${NOM_OBJ[obj]}</b> dans ton sac (clique une case) :</p>
    <div class="forme">${formeSVG(formes[placement.rot], obj)}</div>
    <div class="pl-btn">${formes.length > 1 ? '<button class="lien" id="tourner">tourner ↻</button>' : ''}
    <button class="lien" id="laisser">laisser l’objet</button></div>
    ${Object.keys(S.inst).length ? `<p class="intro">ou gommer un objet pour faire de la place : ${Object.entries(S.inst).map(([id, it]) => `<button class="lien" data-jeter="${id}">${ABREV[it.obj]}</button>`).join(' ')}</p>` : ''}`;
  if (zone) zone.innerHTML = html;
  else $('#resultat').insertAdjacentHTML('beforeend', `<div id="placement">${html}</div>`);
  $('#tourner') && ($('#tourner').onclick = () => { placement.rot = (placement.rot + 1) % formes.length; etapePlacement(); });
  $('#laisser').onclick = () => { noter(T, `laissé : ${NOM_OBJ[obj]}`); S.aPlacer.shift(); etapePlacement(); };
  document.querySelectorAll('[data-jeter]').forEach(b => b.onclick = () => { noter(T, `gommé : ${NOM_OBJ[S.inst[b.dataset.jeter].obj]}`); jeter(S, b.dataset.jeter); etapePlacement(); });
  rendreFeuille();
}

async function agir(i) {
  if (phase !== 'choix') return;
  const a = S.courante.actions[i];
  if (a.auto) return resoudre(i, null);
  const mod = modificateur(S);
  if ($('#dePhysique').checked) {
    phase = 'lancer'; rendreCarte();
    $('#resultat').innerHTML = `<div class="choixde"><p>« ${esc(a.label)} » : lance ton dé${mod ? ` (${mod > 0 ? '+' : ''}${mod})` : ''} et indique le résultat.</p>
      ${[1, 2, 3, 4, 5, 6].map(n => `<button data-n="${n}">${n}</button>`).join('')}</div>`;
    $('#resultat').querySelectorAll('[data-n]').forEach(b => b.onclick = () => resoudre(i, +b.dataset.n));
    return;
  }
  phase = 'lancer'; rendreCarte();
  $('#resultat').innerHTML = `<div class="res calc">${esc(a.label)}…</div>`;
  const v = 1 + Math.floor(Math.random() * 6);
  await De.lancer(v);
  resoudre(i, v);
}

function resoudre(i, v) {
  const avant = S.carte, coteAvant = S.cote;
  const r = jouer(S, i, v, true);
  dernier = r;
  const de = r.brut != null ? ` · dé ${r.brut}${r.mod ? (r.mod > 0 ? '+' : '') + r.mod : ''}` : '';
  noter(T, `${r.num}${r.cote === 'recto' ? 'A' : 'B'} ${r.action}${de} ${r.res.flip ? '⇄' : r.res.go ? '→' : ''}`);
  const calc = r.brut == null ? 'sans jet' : `dé ${r.brut}${r.mod ? ` ${r.mod > 0 ? '+' : '−'} ${Math.abs(r.mod)} = ${r.eff}` : ''} → colonne ${LIGNES[r.ligne]}`;
  let html = `<div class="res">${esc(r.res.t)}<span class="calc">${calc} · ${effets(r.res)}</span></div>`;

  if (S.fini) {
    phase = 'fin';
    const v = S.fini === 'victoire';
    html += `<div class="fin"><h2>${v ? 'Victoire' : 'Mort'}</h2><p class="intro">${v ? `Le Gardien tombe. ${S.or} or, ${S.pv} PV.` : `Tombé à « ${esc(S.cause)} », carte ${S.profondeur + 1} sur ${S.total}.`}</p></div>
      <button class="suite" id="suite">Nouvelle partie</button>`;
    noter(T, v ? 'VICTOIRE' : `mort (${S.cause})`);
  } else if (r.res.flip) {
    phase = 'attente';
    html += `<button class="suite flip" id="suite">Retourner la carte ⇄</button>`;
  } else if (S.carte !== avant) {
    phase = 'attente';
    html += `<button class="suite" id="suite">Carte suivante →</button>`;
  } else phase = 'choix';

  // on garde la carte jouée affichée jusqu'au clic
  const vraie = { carte: S.carte, cote: S.cote };
  if (phase === 'attente' && !r.res.flip) { S.carte = avant; S.cote = coteAvant; }
  rendreCarte();
  if (phase === 'attente' && !r.res.flip) { S.carte = vraie.carte; S.cote = vraie.cote; }
  rendreFeuille();
  $('#resultat').innerHTML = html;
  const b = $('#suite');
  if (b) b.onclick = () => {
    if (phase === 'fin') return nouvellePartie();
    if (r.res.flip) animRetourner(); else animSuivante();
  };
  if (S.aPlacer.length && !S.fini) {
    if (b) b.style.display = 'none';
    placerObjets(() => { if (b) b.style.display = ''; });
  }
}

function animRetourner() {
  const el = $('#emplacement .carte');
  $('#resultat').innerHTML = '';
  el.animate([{ transform: 'perspective(900px) rotateY(0)' }, { transform: 'perspective(900px) rotateY(90deg)' }], { duration: 180, easing: 'ease-in' }).finished.then(() => {
    retourner(S); phase = 'choix'; dernier = null;
    noter(T, `→ ${S.carte.num}B : ${S.courante.titre}`);
    rendreCarte(); rendreFeuille();
    $('#emplacement .carte').animate([{ transform: 'perspective(900px) rotateY(-90deg)' }, { transform: 'perspective(900px) rotateY(0)' }], { duration: 220, easing: 'ease-out' });
  });
}

function animSuivante() {
  const el = $('#emplacement .carte');
  $('#resultat').innerHTML = '';
  el.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateX(-60px) rotate(-4deg)', opacity: 0 }], { duration: 200, easing: 'ease-in' }).finished.then(() => {
    phase = 'choix'; dernier = null;
    rendreCarte(); rendreFeuille();
    $('#emplacement .carte').animate([{ transform: 'translateY(-30px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 240, easing: 'ease-out' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
}

// ───── Deck ─────
function vueDeck() {
  const R = REGLES;
  const b0 = FACES[BOSS.recto].titre, b1 = FACES[BOSS.verso].titre, N = NOM_OBJ;
  const taille = o => `${N[o]} ${FORMES[o].length}`;
  $('#regles').innerHTML = `<b>52 cartes, recto (A) / verso (B).</b> On pioche ${R.longueur} cartes côté recto, puis la carte 52 (${b0} / ${b1}).
    Une action donne un résultat selon le d6 : <b>1</b> · <b>2-3</b> · <b>4-5</b> · <b>6</b>.
    <b>→</b> carte suivante, <b>⇄</b> retourner la carte, sinon on reste.
    <ul><li>Départ : ${R.pv} PV (max ${R.pvMax}), lumière ${R.torche} (max ${R.torcheMax}), ${Object.entries(R.objets).filter(([, n]) => n).map(([o, n]) => `${n} ${N[o]}`).join(', ')}.</li>
    <li>Chaque carte passée : −${R.usureTorche} lumière. À 0 : −1 aux dés et −${R.noirPv} PV par carte.</li>
    <li>${OBJETS.potion.nom} +${R.potionSoin} PV, ${N.torche} +${R.torcheRecharge} lumière, à tout moment.</li>
    <li>Sac de ${SAC.cols}×${SAC.lignes} cases : pour garder un objet, il faut dessiner sa forme dans le sac (${Object.keys(FORMES).map(taille).join(', ')} cases). Un objet utilisé est gommé.</li>
    <li>Objets : ${Object.values(OBJETS).map(o => `<b>${o.nom}</b> ${o.aide}`).join(' · ')}.</li></ul>`;
  $('#grille').innerHTML = DECK.map(c => `<div class="paire">${carteHTML(c, 'recto', { statique: true })}${carteHTML(c, 'verso', { statique: true })}</div>`).join('');
}

// ───── Simulation ─────
let simData = null, simStrat = 'equilibre';
function lancerSim() {
  const n = +$('#simN').value, L = +$('#simL').value;
  $('#simRes').innerHTML = '<p class="intro">Simulation en cours…</p>';
  setTimeout(() => {
    const t0 = performance.now();
    simData = Object.fromEntries(Object.entries(STRATEGIES).map(([k, W]) => [k, simuler(n, W, { seed: 1 + n, regles: { longueur: L } })]));
    simData._ms = performance.now() - t0;
    vueSim();
  }, 30);
}
const pc = (a, b) => (b ? (a / b * 100).toFixed(1) : '0') + ' %';
function vueSim() {
  const D = simData;
  const lignes = Object.entries(STRATEGIES).map(([k, W]) => {
    const A = D[k];
    return `<tr><td>${W.nom}</td><td><b>${pc(A.victoires, A.n)}</b></td><td>${(A.profondeur / A.n).toFixed(1)}</td><td>${(A.flips / A.n).toFixed(1)}</td>
      <td>${(A.pvFin / Math.max(1, A.victoires)).toFixed(1)}</td><td>${(A.or / Math.max(1, A.victoires)).toFixed(1)}</td>
      <td>${pc(A.jetsNoir, A.jets)}</td><td>${(A.potions / A.n).toFixed(2)}</td><td>${(A.torches / A.n).toFixed(2)}</td></tr>`;
  }).join('');
  const A = D[simStrat];
  const causes = Object.entries(A.causes).sort((a, b) => b[1] - a[1]);
  const maxC = causes[0]?.[1] || 1;
  const morts = A.mortA.slice(0, +$('#simL').value + 2);
  const maxM = Math.max(1, ...morts);
  const faces = Object.entries(A.faces).map(([t, c]) => ({ t, ...c, taux: c.morts / c.vues, pvm: c.pv / c.vues }))
    .sort((a, b) => b.taux - a.taux || a.pvm - b.pvm);
  $('#simRes').innerHTML = `
    <div class="bloc" style="margin-top:14px"><h3>Stratégies <small class="intro">(${A.n} parties chacune, ${D._ms.toFixed(0)} ms)</small></h3>
      <table><tr><th></th><th>Victoires</th><th>Profondeur</th><th>Cartes retournées</th><th>PV restants*</th><th>Or*</th><th>Jets dans le noir</th><th>Potions</th><th>Torches</th></tr>${lignes}</table>
      <p class="intro">* moyenne sur les parties gagnées.</p></div>
    <div class="strat-sel">${Object.entries(STRATEGIES).map(([k, W]) => `<button data-s="${k}" class="${k === simStrat ? 'actif' : ''}">${W.nom}</button>`).join('')}</div>
    <div class="blocs">
      <div class="bloc"><h3>Causes de mort</h3><div class="barres">
        ${causes.map(([c, m]) => `<div class="r"><span>${esc(c)}</span><i style="width:${m / maxC * 100}%"></i><span>${pc(m, A.n)}</span></div>`).join('') || '<p>Aucune.</p>'}</div></div>
      <div class="bloc"><h3>Profondeur à la mort</h3>
        <div class="histo">${morts.map((m, i) => `<i style="height:${m / maxM * 100}%" title="carte ${i + 1} : ${m}"></i>`).join('')}</div>
        <div class="ax"><span>1</span><span>Gardien →</span></div></div>
      <div class="bloc" style="grid-column:1/-1"><h3>Faces</h3>
        <table><tr><th>Face</th><th>Vue</th><th>dont au verso</th><th>Mort ici</th><th>PV moyens</th></tr>
        ${faces.map(c => `<tr><td>${esc(c.t)}</td><td>${c.vues}</td><td>${pc(c.verso, c.vues)}</td><td class="${c.taux > .05 ? 'danger' : ''}">${pc(c.morts, c.vues)}</td><td>${c.pvm >= 0 ? '+' : ''}${c.pvm.toFixed(2)}</td></tr>`).join('')}</table></div>
    </div>`;
  $('#simRes').querySelectorAll('[data-s]').forEach(b => b.onclick = () => { simStrat = b.dataset.s; vueSim(); });
}

// ───── Onglets ─────
document.querySelectorAll('[data-onglet]').forEach(b => b.onclick = () => {
  document.querySelectorAll('[data-onglet]').forEach(x => x.classList.toggle('actif', x === b));
  document.querySelectorAll('.vue').forEach(v => v.classList.toggle('actif', v.id === b.dataset.onglet));
  if (b.dataset.onglet === 'deck' && !$('#grille').innerHTML) vueDeck();
  if (b.dataset.onglet === 'sim' && !simData) lancerSim();
});
$('#rejouer').onclick = nouvellePartie;
$('#longueur').onchange = nouvellePartie;
$('#simGo').onclick = lancerSim;
// choix du deck (gardé dans l'URL : ?deck=foret)
const sel = $('#deckSel');
sel.innerHTML = Object.entries(DECKS).map(([k, d]) => `<option value="${k}">${d.NOM}</option>`).join('');
function changerDeck(k) {
  utiliserDeck(k); sel.value = deckActif;
  document.documentElement.dataset.deck = deckActif;
  history.replaceState(null, '', deckActif === 'donjon' ? location.pathname : `?deck=${deckActif}`);
  $('#grille').innerHTML = ''; simData = null; $('#simRes').innerHTML = '';
  const v = document.querySelector('[data-onglet].actif')?.dataset.onglet;
  if (v === 'deck') vueDeck(); if (v === 'sim') lancerSim();
}
sel.onchange = () => { changerDeck(sel.value); nouvellePartie(); };
changerDeck(new URLSearchParams(location.search).get('deck') || 'donjon');
De = creerDe($('#zoneDe'));
nouvellePartie();
