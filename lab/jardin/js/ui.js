import * as E from './engine.js?v=22';
import { botMove } from './bot.js?v=22';
import { faceSVG, backSVG, isDark } from './art.js?v=22';

const { FACES, WEATHERS, DECK } = E;
const app = document.getElementById('app');
const toasts = document.getElementById('toasts');

const LS = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* idem */ } },
};
const BOT_NAMES = ['Capucine', 'Basile', 'Ortie', 'Sauge', 'Hysope', 'Thym', 'Pervenche'];
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

let setup = LS.get('pbt-setup') || { players: [{ name: 'Toi', bot: false }, { name: 'Capucine', bot: true }], hitMode: 'tour' };
let S = null;
const ui = { zoom: null, sel: null, viewer: 0, seen: 0, timer: null, handoff: false, modal: null, forecast: null, discard: new Set(), lastPile: null, looking: false, animated: new Set() };

// ---------- cartes ----------
function faceHTML(c, cls = '') {
  return `<div class="card face ${cls}">${faceSVG(c)}</div>`;
}
function backHTML(w, { text = true, cls = '' } = {}) {
  return `<div class="card back ${isDark(w) ? 'dark' : ''} ${text ? '' : 'mini'} ${cls}">${backSVG(w, { text })}</div>`;
}

// L'animation d'apparition ne se joue qu'une fois par carte, pas à chaque redessin de la table.
function freshOnce(c, isNew) {
  if (!isNew || ui.animated.has(c.id)) return '';
  ui.animated.add(c.id);
  return 'fresh';
}

// Hauteur (en demi-cartes) et présence d'une branche, pour la mise en page.
const BR_OFF = 0.62; // décalage de la branche, en largeurs de carte
function plantDims(pl, ghost = false) {
  const n = [pl.seed, ...pl.stack].filter(Boolean).length, b = pl.branch;
  const at = b ? Math.max(1, Math.min(b.at, n)) : n;
  return { n, at, wide: !!b || ghost, N: Math.max(n, b ? at - 1 + b.stack.length : 0) };
}
function plantHTML(pl, ghost = false) {
  const cards = [pl.seed, ...pl.stack].filter(Boolean), n = cards.length, b = pl.branch;
  const d = plantDims(pl, ghost);
  // la branche pousse derrière la tige principale, décalée sur la droite, au niveau de la carte du haut au moment où elle est née
  const br = b ? `<div class="branch">${b.stack.map((c, j) =>
    `<div class="pos" data-b="1" style="--i:${d.at - 1 + j};z-index:${j + 1}">${faceHTML(c, freshOnce(c, j === b.stack.length - 1 && b.topAt === S?.turnNo))}</div>`).join('')}</div>` : '';
  const gh = ghost && !b ? `<div class="pos ghost" data-b="1" style="--i:${n - 1}"><div class="bspot"></div></div>` : '';
  return `<div class="plant${d.wide ? ' wide' : ''}" style="--n:${d.N}">${br}${gh}${cards.map((c, i) =>
    `<div class="pos" style="--i:${i};z-index:${i + 20}">${faceHTML(c, freshOnce(c, i === n - 1 && i > 0 && pl.topAt === S.turnNo))}</div>`).join('')}</div>`;
}

function slotHTML(p, pi, i, targets) {
  const pl = p.garden[i];
  const tgs = targets.filter(x => x.slot === i);
  const tTrunk = tgs.some(x => !x.b && x.t !== 'branch'), tBranch = tgs.some(x => x.b), tNew = tgs.some(x => x.t === 'branch');
  const mine = pi === ui.viewer;
  let val = '';
  if (pl && pl.stack.length) {
    const vd = E.tiges(pl, i).filter(t => t.st.length).map(t => `${t.st.length}×${FACES[t.st[t.st.length - 1].face].mult}`).join('+');
    val = `<div class="val"><span class="vd">${vd}</span> <b>${E.plantValue(pl)}</b></div>`;
  }
  const act = mine ? 'slot' : pl ? 'zoom' : '';
  const cls = (tgs.length ? ' target' : '') + (tTrunk ? ' tt' : '') + (tBranch ? ' tb' : '') + (tNew ? ' tn' : '') + (pl ? ' has' : '');
  return `<div class="slot${cls}" ${act ? `data-act="${act}" data-p="${pi}" data-slot="${i}"` : ''}>
    ${pl ? plantHTML(pl) : '<div class="spot"></div>'}${val}</div>`;
}

// Colonnes du jardin : une plante avec branche (ou qui peut en recevoir une) prend plus de place.
function colsOf(p) { return p.garden.map(pl => (pl && pl.branch ? 1 + BR_OFF : 1)); }
const colSum = pls => Math.max(...pls.map(p => colsOf(p).reduce((a, b) => a + b, 0)));
function gardenStyle(p) { return `style="grid-template-columns:${colsOf(p).map(f => `minmax(0,${f}fr)`).join(' ')}"`; }

function scoreTxt(p) {
  const g = E.gardenScore(p, S.rules);
  return g.n ? `${g.sum} × ${g.n} = <b>${g.total}</b>` : '<b>0</b>';
}

// ---------- écran de départ ----------
function renderSetup() {
  const saved = LS.get('pbt-save');
  app.innerHTML = `<div class="setup">
    <div class="hero">
      <div class="hero-plant plant" style="--n:3">
        <div class="pos" style="--i:0">${faceHTML({ id: 0, face: 'feuille' })}</div>
        <div class="pos" style="--i:1">${faceHTML({ id: 5, face: 'feuille' })}</div>
        <div class="pos" style="--i:2">${faceHTML({ id: 3, face: 'fruit' })}</div>
      </div>
      ${backHTML('soleil', { cls: 'hero-back' })}
    </div>
    <h1>La pluie<br>et le beau temps</h1>
    <p class="sub">Fais pousser ton jardin… si la météo le veut bien.</p>
    <div class="players">${setup.players.map((p, i) => `
      <div class="prow">
        <input data-name="${i}" value="${esc(p.name)}" maxlength="14" aria-label="Nom du joueur ${i + 1}">
        <button class="type" data-act="type" data-i="${i}">${p.bot ? '🤖 Bot' : '🧑 Humain'}</button>
        ${setup.players.length > 2 ? `<button class="rm" data-act="rm" data-i="${i}" aria-label="Retirer">✕</button>` : ''}
      </div>`).join('')}
    </div>
    ${setup.players.length < 4 ? '<button class="btn" data-act="add">＋ Ajouter un joueur</button>' : ''}
    <div class="stack">
      <label class="opt">Les tempêtes & co frappent…
        <select data-act="hitmode">
          <option value="tour"${setup.hitMode !== 'tous' ? ' selected' : ''}>le joueur qui les subit</option>
          <option value="tous"${setup.hitMode === 'tous' ? ' selected' : ''}>tous les jardins</option>
        </select>
      </label>
      <button class="btn primary" data-act="start">Jouer</button>
      ${saved && saved.S && !saved.S.over ? '<button class="btn" data-act="resume">Reprendre la partie en cours</button>' : ''}
      <button class="btn ghost" data-act="rules">Règles du jeu</button>
    </div>
  </div>`;
}

// ---------- la table ----------
function viewerIsActive() { return S && !S.over && S.cur === ui.viewer && !E.cur(S).bot && !ui.handoff; }

function chipsHTML() {
  const A = S.turn.actions, out = [];
  if (A.grow) out.push(`<span class="chip">☀️ grandir ×${A.grow}</span>`);
  const seeds = S.rules.seeds !== false;
  if (A.sprout) out.push(`<span class="chip">🌧️ ${seeds ? 'émerger' : 'planter'} ${A.sprout >= E.SPROUT_ALL ? (seeds ? 'sur tes graines' : 'sur tes emplacements vides') : '×' + A.sprout}</span>`);
  if (A.any) out.push(`<span class="chip">🌈 au choix ×${A.any}</span>`);
  if (A.pollinate) out.push('<span class="chip">💨 polliniser</span>');
  if (A.forecast) out.push('<span class="chip">☁️ prévisions</span>');
  if (!out.length) out.push('<span class="chip off">rien ne pousse</span>');
  return out.join('');
}

function hintHTML() {
  const p = E.cur(S);
  if (S.over) return 'Partie terminée.';
  if (p.bot) return `🤖 ${esc(p.name)} jardine…`;
  if (!viewerIsActive()) return `Au tour de ${esc(p.name)}.`;
  const card = p.hand.find(c => c.id === ui.sel);
  if (card) {
    const t = E.cardTargets(S, card);
    const W = WEATHERS[card.weather];
    const comp = !S.impose || S.turn.composted ? '' : ` Ou pose-la sur la pioche : ${W.emoji} ${W.name}.`;
    return (t.length ? 'Touche un emplacement qui brille.' : 'Pas jouable sous cette météo.') + comp;
  }
  return S.turn.placed ? 'Pose encore, ou finis ton tour.' : 'Choisis une carte de ta main.';
}

function oppHTML(p, pi) {
  const active = S.cur === pi && !S.over;
  return `<div class="side opp${active ? ' active' : ''}">
    <div class="ohead">
      <div class="oname"><b>${esc(p.name)}</b> ${p.bot ? '🤖' : '🧑'} <span class="oscore">${scoreTxt(p)}</span></div>
      <div class="ohand">${p.hand.map(c => backHTML(c.weather, { text: false })).join('')}</div>
    </div>
    <div class="garden rot" ${gardenStyle(p)}>${p.garden.map((_, i) => slotHTML(p, pi, i, [])).join('')}</div>
  </div>`;
}

// Plusieurs humains : tous les jardins côte à côte, à l'endroit, toujours à la même place.
function duoSideHTML(p, pi, targets) {
  const active = S.cur === pi && !S.over, mine = pi === ui.viewer;
  return `<div class="side duo${active ? ' active' : ''}${mine ? ' mine' : ''}">
    <div class="ohead">
      <div class="oname"><b>${esc(p.name)}</b> ${p.bot ? '🤖' : '🧑'} <span class="oscore">${scoreTxt(p)}</span></div>
      ${mine ? '' : `<div class="ohand">${p.hand.map(c => backHTML(c.weather, { text: false })).join('')}</div>`}
    </div>
    <div class="garden" ${gardenStyle(p)}>${p.garden.map((_, i) => slotHTML(p, pi, i, mine ? targets : [])).join('')}</div>
  </div>`;
}

function renderGame() {
  const me = S.players[ui.viewer];
  const active = viewerIsActive();
  const w = E.weather(S);
  const selCard = active ? me.hand.find(c => c.id === ui.sel) : null;
  const targets = selCard ? E.cardTargets(S, selCard) : [];
  const canCompost = S.impose && !!selCard && !S.turn.composted;
  const N = S.players.length;
  const others = S.players.map((p, i) => i).filter(i => i !== ui.viewer)
    .sort((a, b) => ((a - ui.viewer + N) % N) - ((b - ui.viewer + N) % N));
  const disc = S.discard[S.discard.length - 1];
  const pileChanged = ui.lastPile !== (S.deck[0] && S.deck[0].id);
  ui.lastPile = S.deck[0] && S.deck[0].id;

  const duo = humans() > 1;
  app.innerHTML = `<div class="table n${N}${duo ? ' duo-mode' : ''}">
    ${duo
      ? `<div class="gardens" style="--k:${N}">${S.players.map((p, i) => duoSideHTML(p, i, targets)).join('')}</div>`
      : `<div class="opps" style="--k:${others.length}">${others.map(i => oppHTML(S.players[i], i)).join('')}</div>`}

    <div class="center">
      <div class="disc" aria-label="Défausse">${disc ? faceHTML(disc) : '<div class="card ghost"></div>'}<span class="lab">défausse</span></div>
      <button class="pile${canCompost ? ' target' : ''}" data-act="pile" aria-label="Pioche : ${w ? WEATHERS[w].name : 'vide'}">
        <span class="under"></span><span class="under u2"></span>
        ${w ? backHTML(w, { cls: pileChanged ? 'flip' : '' }) : '<div class="card ghost"></div>'}
        <span class="count">${S.deck.length}</span>
      </button>
      <div class="info">
        ${duo ? `<div class="ibar"><span>Main de <b>${esc(me.name)}</b></span><button class="icon-btn" data-act="menu" aria-label="Menu">☰</button><button class="icon-btn" data-act="rules" aria-label="Règles">?</button></div>` : ''}
        ${S.seasons > 1 ? `<div class="season">Saison ${S.season}/${S.seasons}</div>` : ''}
        ${w ? `<div class="wfx"><b>${WEATHERS[w].emoji} ${WEATHERS[w].name}</b> · ${E.weatherText(w, S.rules)}</div>` : ''}
        <div class="chips">${chipsHTML()}${S.turn.composted ? '<span class="chip gold">météo imposée</span>' : ''}</div>
        <div class="hint">${hintHTML()}</div>
        <div class="btns">
          ${active && S.turn.actions.forecast && S.deck.length > 1 ? '<button class="btn sm" data-act="forecast">☁️ Prévisions</button>' : ''}
          ${active && !S.pendingDiscard ? `<button class="btn sm primary end" data-act="end">Fin du tour <small>pioche ${E.drawCount(S)}</small></button>` : ''}
        </div>
      </div>
    </div>

    ${duo ? '' : `<div class="side me${S.cur === ui.viewer && !S.over ? ' active' : ''}">
      <div class="mybar">
        <div class="myname"><b>${esc(me.name)}</b> <span>${scoreTxt(me)}</span></div>
        <button class="icon-btn" data-act="menu" aria-label="Menu">☰</button>
        <button class="icon-btn" data-act="rules" aria-label="Règles">?</button>
      </div>
      <div class="garden" ${gardenStyle(me)}>${me.garden.map((_, i) => slotHTML(me, ui.viewer, i, targets)).join('')}</div>
    </div>`}

    <div class="hand${active ? '' : ' locked'}">${me.hand.map((c, i, h) => {
      const playable = active && E.cardTargets(S, c).length > 0;
      const W = WEATHERS[c.weather];
      const d = i - (h.length - 1) / 2; // éventail : rotation et arc
      return `<button class="hc${c.id === ui.sel ? ' sel' : ''}${active && playable ? ' ok' : ''}${active && !playable ? ' dim' : ''}" style="--r:${(d * 3).toFixed(1)}deg;--y:${((d * d - ((h.length - 1) / 2) ** 2) * 2).toFixed(1)}px" data-act="card" data-id="${c.id}" aria-label="${FACES[c.face].name}, dos ${W.name}">
        ${faceHTML(c)}<span class="peek" title="Dos : ${W.name}">${W.emoji}</span></button>`;
    }).join('')}</div>
  </div>`;
  layout();
}

// Tailles des cartes selon la place disponible : la main et le jardin du joueur passent en premier.
function layout() {
  const t = app.querySelector('.table');
  if (!t || !S) return;
  // En paysage, pioche et infos passent dans une colonne à droite : toute la hauteur va aux jardins.
  const wide = window.innerWidth >= 820 && window.innerWidth > window.innerHeight * 1.15;
  t.classList.toggle('wide', wide);
  const H = window.innerHeight, WT = Math.min(window.innerWidth, wide ? 1240 : 1000) - 28;
  const W = wide ? WT - 270 : WT;
  const N = S.players.length, k = N - 1;
  const n = S.players[ui.viewer].hand.length;
  const hch = Math.floor(clamp(Math.min(H * (wide ? 0.22 : 0.19), (WT - 30) / (Math.max(n, 5) * 0.714 * 0.8)), 100, 210)); // main
  const bch = Math.floor(wide ? clamp(H * 0.27, 140, 196) : clamp(H * 0.16, 104, 200));                                      // pioche
  t.style.setProperty('--hch', `${hch}px`);
  t.style.setProperty('--bch', `${bch}px`);
  // ce qui reste, mesuré pour de vrai, va aux jardins (58 % pour le sien)
  const h = sel => { const e = t.querySelector(sel); return e ? e.getBoundingClientRect().height : 0; };
  const pad = parseFloat(getComputedStyle(t).paddingTop) + parseFloat(getComputedStyle(t).paddingBottom);
  const avail = Math.max(200, H - pad - (wide ? 0 : h('.center')) - h('.mybar') - h('.ohead') - (hch + 40) - 4 * 3);
  const tallest = pls => Math.max(3, ...pls.flatMap(p => p.garden.map(pl => pl ? (pl.seed ? 0 : 1) + plantDims(pl).N : 0)));
  const fit = (g, m) => (g - 28) / (1 + (m - 1) / 2);
  if (t.classList.contains('duo-mode')) {
    // jardins côte à côte : même hauteur et même taille de carte pour tous
    const gh = Math.floor(avail);
    const ch = Math.min(fit(gh, tallest(S.players)), ((W - (N - 1) * 8) / N / colSum(S.players) - 6) / 0.714, 210);
    for (const [v, x] of Object.entries({ pch: ch, och: ch, gall: gh })) t.style.setProperty('--' + v, `${Math.floor(x)}px`);
  } else {
  const gMe = Math.floor(avail * (N === 2 ? 0.6 : 0.56)), gOpp = Math.floor(avail - gMe);
  const others = S.players.filter((_, i) => i !== ui.viewer);
  const pch = Math.min(fit(gMe, tallest([S.players[ui.viewer]])), (W / colSum([S.players[ui.viewer]]) - 10) / 0.714, 210);
  const och = Math.min(fit(gOpp, tallest(others)), (W / k / colSum(others) - 6) / 0.714, pch);
  for (const [v, x] of Object.entries({ pch, och, gme: gMe, gopp: gOpp })) t.style.setProperty('--' + v, `${Math.floor(x)}px`);
  }
  // éventail de la main : marge pour l'inclinaison des cartes du bord (proportionnelle à leur taille)
  const hand = t.querySelector('.hand');
  const hcw = hch * 0.714;
  const ov = n > 1 ? Math.max(hcw * 0.1, (n * hcw - (WT - 12 - hch * 0.45)) / (n - 1)) : 0;
  hand.style.setProperty('--ov', `${Math.ceil(ov)}px`);
}
window.addEventListener('resize', () => { if (S) layout(); });

// ---------- modales ----------
function rulesHTML() {
  const wrows = Object.entries(WEATHERS).map(([k, W]) =>
    `<div class="rw">${backHTML(k)}<div><b>${W.emoji} ${W.name}</b> <small>${W.n} cartes${W.event ? ' · événement' : ''}</small><p>${E.weatherText(k, S && S.rules)}</p></div></div>`).join('');
  const R = (S && S.rules) || E.DEFAULT_RULES, counts = E.faceCounts(R);
  const faceKeys = Object.keys(FACES).filter(k => counts[k]);
  const frows = faceKeys.map((k, i) => `<div class="rf">${faceHTML({ id: i * 3 + 1, face: k })}<b>${FACES[k].name}</b><small>${counts[k]} cartes · ${FACES[k].mult !== undefined ? '×' + FACES[k].mult : 'base'}</small></div>`).join('');
  const drows = Object.entries(E.deckTable(R)).map(([w, f]) =>
    `<tr><td>${WEATHERS[w].emoji} ${WEATHERS[w].name}</td>${faceKeys.map(k => `<td>${f[k] || ''}</td>`).join('')}</tr>`).join('');
  return `<div class="modal">
    <h2>Règles</h2>
    <p>Chaque carte a une <b>face</b> (une tige surmontée d’un sommet) et un <b>dos</b> (une météo). Le dos de la carte du dessus de la pioche donne la <b>météo du tour</b>.</p>
    <h3>Faire pousser</h3>
    <ul>
      <li><b>Planter</b> : sous la <b>Pluie</b>, pose 1 carte sur chaque emplacement vide que tu veux (4 par jardin). C’est la seule façon de démarrer une plante.</li>
      <li>On pose une carte <b>à moitié sur la précédente</b> : la tige se prolonge et recouvre l’ancien sommet. Seul le <b>sommet du haut</b> compte.</li>
      <li><b>Valeur d’une plante</b> = hauteur (nombre de cartes) × multiplicateur du sommet. Une plante qui perd toutes ses cartes disparaît.</li>
      <li><b>Branche</b> 🌿 : avec une action qui fait grandir, pose-la sur le côté d’une plante d’au moins 2 cartes (une branche par plante). Elle démarre une tige latérale qui grandit comme une plante ; sa valeur (hauteur × sommet) s’ajoute à celle de la plante. Ce n’est pas une nouvelle plante.</li>
      <li><b>Score final</b> = somme des valeurs × nombre de plantes. Garde tes gros sommets pour la fin !</li>
    </ul>
    <h3>Ton tour</h3>
    <ol>
      <li>Fais l’action de la météo.</li>
      ${S && S.impose ? '<li><b>Imposer la météo</b> (1×/tour) : pose une carte de ta main sur la pioche. Sa météo vaut pour toi <i>et</i> le joueur suivant ; en fin de tour tu pioches la carte du dessous.</li>' : ''}
      <li><b>Pioche 1</b> carte. Si tu n’as rien posé, tu bêches : pioche 2. Main max 7.</li>
    </ol>
    <p>Les météos <b>⚡ événement</b> frappent ${S && S.hitMode === 'tous' ? 'tous les jardins dès qu’elles apparaissent' : 'le jardin du joueur qui commence son tour sous elles'}. Fin quand la pioche est vide (à 3–4 joueurs la défausse est remélangée une fois).</p>
    <h3>Les faces</h3><div class="rfaces">${frows}</div>
    <h3>Les dos</h3><div class="rbacks">${wrows}</div>
    <h3>Ce que cachent les dos</h3>
    <p>Le dos trahit souvent la face… pas toujours : un Soleil cache souvent un Fruit ou un Tournesol, parfois une Branche.</p>
    <div class="tscroll"><table><tr><th></th>${faceKeys.map(k => `<th>${FACES[k].emoji}</th>`).join('')}</tr>${drows}</table></div>
    <div class="row"><button class="btn primary" data-act="close">Compris</button></div>
  </div>`;
}

function menuHTML() {
  return `<div class="modal">
    <h2>Menu</h2>
    <div class="logl">${S.log.slice(-40).reverse().map(l => `<div>${esc(l.txt)}</div>`).join('')}</div>
    <div class="row">
      <button class="btn primary" data-act="close">Reprendre</button>
      <button class="btn" data-act="rules">Règles</button>
      <button class="btn" data-act="quit">Quitter (sauvegardé)</button>
      <button class="btn" data-act="restart">Nouvelle partie</button>
    </div>
  </div>`;
}

function forecastHTML() {
  const cards = ui.forecast.map(id => S.deck.find(c => c.id === id));
  return `<div class="modal">
    <h2>☁️ Prévisions</h2>
    <p>Les prochaines météos, de la plus proche (à gauche) à la plus lointaine. Réordonne-les.</p>
    <div class="fc">${cards.map((c, i) => `<div class="slotf"><small>${i === 0 ? 'Prochaine' : `+${i + 1}`}</small>${backHTML(c.weather)}
      <div class="arrows"><button data-act="fmove" data-i="${i}" data-d="-1" ${i === 0 ? 'disabled' : ''}>◀</button><button data-act="fmove" data-i="${i}" data-d="1" ${i === cards.length - 1 ? 'disabled' : ''}>▶</button></div></div>`).join('')}</div>
    <div class="row"><button class="btn" data-act="close">Annuler</button><button class="btn primary" data-act="fok">Valider</button></div>
  </div>`;
}

function discardHTML() {
  const p = E.cur(S), n = S.pendingDiscard;
  return `<div class="modal">
    <h2>Main trop pleine</h2>
    <p>Défausse <b>${n}</b> carte${n > 1 ? 's' : ''} (main max ${E.HAND_MAX}).</p>
    <div class="dc">${p.hand.map(c => `<button class="hc${ui.discard.has(c.id) ? ' sel' : ''}" data-act="dsel" data-id="${c.id}">${faceHTML(c)}<span class="peek">${WEATHERS[c.weather].emoji}</span></button>`).join('')}</div>
    <div class="row"><button class="btn primary" data-act="dok" ${ui.discard.size === n ? '' : 'disabled'}>Défausser</button></div>
  </div>`;
}

function endHTML() {
  return `<div class="modal">
    <h2>🏆 ${esc(S.final[0].name)} gagne !</h2>
    <ol class="rank">${S.final.map(f => `<li><span>${esc(f.name)} <small>${f.sum} × ${f.n} plante${f.n > 1 ? 's' : ''}</small></span><b>${f.total}</b></li>`).join('')}</ol>
    <div class="row"><button class="btn" data-act="look">Voir la table</button><button class="btn primary" data-act="again">Rejouer</button><button class="btn" data-act="home">Menu</button></div>
  </div>`;
}

function zoomHTML() {
  const p = S.players[ui.zoom.p], pl = p.garden[ui.zoom.slot];
  if (!pl) { ui.zoom = null; ui.modal = null; return null; }
  const d = plantDims(pl), n = d.N + 1, wf = d.wide ? 1 + BR_OFF : 1;
  const ch = Math.floor(Math.min((window.innerHeight * 0.66) / (1 + (n - 1) / 2), (window.innerWidth - 80) / 0.714 / wf, 320));
  const part = (st, label) => { const F = FACES[st[st.length - 1].face]; return `${label}hauteur <b>${st.length}</b> × ${F.name} <b>×${F.mult}</b>`; };
  const val = !pl.stack.length ? 'Pas encore sortie de terre.'
    : (pl.branch ? `${part(pl.stack, 'Tige : ')} · ${part(pl.branch.stack, 'branche : ')}` : part(pl.stack, 'H').replace('Hhauteur', 'Hauteur')) + ` = <b>${E.plantValue(pl)}</b>`;
  return `<div class="modal zoom" data-act="close">
    <div class="zplant" style="--ch:${ch}px">${plantHTML(pl)}</div>
    <p class="zval"><span>${esc(p.name)}</span> · ${val}</p>
  </div>`;
}

function handoffHTML() {
  return `<div class="modal handoff"><div class="big">🌱</div><h2>Au tour de ${esc(E.cur(S).name)}</h2>
    <p>Passe-lui l’appareil : sa main va s’afficher.</p>
    <div class="row"><button class="btn primary" data-act="ready">C’est moi !</button></div></div>`;
}

function renderModal() {
  document.querySelector('.overlay')?.remove();
  let html = null;
  if (S && S.over && !ui.looking) html = endHTML();
  else if (S && ui.handoff) html = handoffHTML();
  else if (S && S.pendingDiscard && viewerIsActive()) html = discardHTML();
  else if (ui.modal === 'rules') html = rulesHTML();
  else if (ui.modal === 'menu' && S) html = menuHTML();
  else if (ui.modal === 'forecast' && S) html = forecastHTML();
  else if (ui.modal === 'zoom' && S && ui.zoom) html = zoomHTML();
  if (!html) return;
  const o = document.createElement('div');
  o.className = 'overlay';
  o.innerHTML = html;
  document.body.appendChild(o);
}

function render() {
  if (!S) renderSetup(); else renderGame();
  renderModal();
  showToasts();
}

function showToasts() {
  if (!S) return;
  const fresh = S.log.slice(ui.seen);
  ui.seen = S.log.length;
  const botNames = S.players.filter(p => p.bot).map(p => p.name);
  fresh.filter(l => l.kind === 'event' || (l.kind === 'info' && botNames.some(n => l.txt.startsWith(n + ' ')) && !/pioche|défausse/.test(l.txt)))
    .slice(-3).forEach(l => {
      const t = document.createElement('div');
      t.className = `toast ${l.kind}`;
      t.textContent = l.txt;
      toasts.appendChild(t);
      setTimeout(() => t.remove(), 2700);
    });
}

// ---------- déroulement ----------
const humans = () => S.players.filter(p => !p.bot).length;

// ?demo=N : partie de démonstration à N joueurs, avancée par les bots, jamais sauvegardée.
const DEMO = +new URLSearchParams(location.search).get('demo') || 0;

function save() {
  if (!S || DEMO) return;
  if (S.over) LS.del('pbt-save'); else LS.set('pbt-save', { S, viewer: ui.viewer });
}

function checkHandoff() {
  const p = E.cur(S);
  if (!S.over && !p.bot && S.cur !== ui.viewer) {
    if (humans() > 1) ui.handoff = true; else ui.viewer = S.cur;
  }
}

function after() {
  ui.sel = null;
  checkHandoff();
  save();
  render();
  schedule();
}

function schedule() {
  clearTimeout(ui.timer);
  if (!S || S.over || !E.cur(S).bot || ui.modal) return;
  ui.timer = setTimeout(() => {
    const p = E.cur(S);
    const m = botMove(S);
    if (!E.apply(S, m) && !E.apply(S, { t: 'end' }) && S.pendingDiscard) {
      E.apply(S, { t: 'discard', cards: p.hand.slice(0, S.pendingDiscard).map(c => c.id) });
    }
    after();
  }, 850);
}

function startGame(fromSave) {
  if (fromSave) {
    S = fromSave.S; ui.viewer = fromSave.viewer;
  } else {
    setup.players.forEach((p, i) => { p.name = (p.name || '').trim() || (p.bot ? BOT_NAMES[i] : `Joueur ${i + 1}`); });
    LS.set('pbt-setup', setup);
    S = E.newGame(setup.players, undefined, { hitMode: setup.hitMode });
    const firstHuman = S.players.findIndex(p => !p.bot);
    ui.viewer = firstHuman >= 0 ? firstHuman : 0;
  }
  ui.seen = S.log.length; ui.modal = null; ui.looking = false; ui.lastPile = null; ui.animated = new Set();
  ui.handoff = humans() > 1 && !E.cur(S).bot && !fromSave;
  checkHandoff();
  save(); render(); schedule();
}

function act(m) {
  if (!viewerIsActive()) return;
  if (E.apply(S, m)) after();
}

// ---------- événements ----------
app.addEventListener('input', e => {
  const i = e.target.dataset.name;
  if (i !== undefined) setup.players[+i].name = e.target.value;
});
document.addEventListener('change', e => {
  if (e.target.dataset.act === 'hitmode') { setup.hitMode = e.target.value; LS.set('pbt-setup', setup); }
});

document.addEventListener('click', e => {
  if (e.target.classList?.contains('overlay') && ['rules', 'menu', 'forecast', 'zoom'].includes(ui.modal)) { ui.modal = null; render(); schedule(); return; }
  const el = e.target.closest('[data-act]');
  if (!el || el.tagName === 'SELECT') return;
  const a = el.dataset.act;
  const me = S && S.players[ui.viewer];
  switch (a) {
    case 'type': { const p = setup.players[+el.dataset.i]; p.bot = !p.bot; if (p.bot && /^(Toi|Joueur \d)$/.test(p.name)) p.name = BOT_NAMES[+el.dataset.i]; render(); break; }
    case 'rm': setup.players.splice(+el.dataset.i, 1); render(); break;
    case 'add': setup.players.push({ name: BOT_NAMES[setup.players.length], bot: true }); render(); break;
    case 'start': startGame(); break;
    case 'resume': startGame(LS.get('pbt-save')); break;
    case 'rules': ui.modal = 'rules'; clearTimeout(ui.timer); render(); break;
    case 'menu': ui.modal = 'menu'; clearTimeout(ui.timer); render(); break;
    case 'close': ui.modal = null; ui.zoom = null; render(); schedule(); break;
    case 'quit': clearTimeout(ui.timer); save(); S = null; ui.modal = null; render(); break;
    case 'restart': clearTimeout(ui.timer); LS.del('pbt-save'); S = null; ui.modal = null; render(); break;
    case 'again': startGame(); break;
    case 'home': S = null; render(); break;
    case 'look': ui.looking = true; render(); break;
    case 'ready': ui.handoff = false; ui.viewer = S.cur; render(); break;
    case 'card': {
      if (!viewerIsActive()) break;
      const id = +el.dataset.id;
      ui.sel = ui.sel === id ? null : id;
      render();
      break;
    }
    case 'zoom': ui.zoom = { p: +el.dataset.p, slot: +el.dataset.slot }; ui.modal = 'zoom'; clearTimeout(ui.timer); render(); break;
    case 'slot': {
      if (!viewerIsActive() || ui.sel === null) {
        // sans carte choisie, toucher une plante l'agrandit
        if (me.garden[+el.dataset.slot]) { ui.zoom = { p: ui.viewer, slot: +el.dataset.slot }; ui.modal = 'zoom'; clearTimeout(ui.timer); render(); }
        break;
      }
      const card = me.hand.find(c => c.id === ui.sel);
      // toucher la branche vise la branche, sinon la tige principale (ou ce qui est possible)
      const onB = !!e.target.closest('[data-b]');
      const ts = E.cardTargets(S, card).filter(x => x.slot === +el.dataset.slot);
      const t = ts.find(x => !!x.b === onB) || ts[0];
      if (t) act({ t: t.t, card: card.id, slot: t.slot, b: t.b || 0 });
      break;
    }
    case 'pile':
      if (S && S.over) { ui.looking = false; render(); break; }
      if (ui.sel !== null && !S.turn.composted) act({ t: 'compost', card: ui.sel });
      break;
    case 'end': act({ t: 'end' }); break;
    case 'forecast': ui.forecast = S.deck.slice(1, 4).map(c => c.id); ui.modal = 'forecast'; render(); break;
    case 'fmove': {
      const i = +el.dataset.i, j = i + +el.dataset.d;
      [ui.forecast[i], ui.forecast[j]] = [ui.forecast[j], ui.forecast[i]];
      render(); break;
    }
    case 'fok': ui.modal = null; act({ t: 'forecast', order: ui.forecast }); break;
    case 'dsel': {
      const id = +el.dataset.id;
      if (ui.discard.has(id)) ui.discard.delete(id); else if (ui.discard.size < S.pendingDiscard) ui.discard.add(id);
      render(); break;
    }
    case 'dok': { const cards = [...ui.discard]; ui.discard.clear(); act({ t: 'discard', cards }); break; }
  }
});

// ---------- nouvelle version disponible ----------
// La page compare sa version de ui.js à celle de index.html sur le serveur ;
// si elle a changé, un bandeau propose de recharger, et la partie reprend toute seule.
const MY_VERSION = new URL(import.meta.url).searchParams.get('v');
async function checkVersion() {
  try {
    const html = await (await fetch('index.html', { cache: 'no-store' })).text();
    const v = (html.match(/ui\.js\?v=(\w+)/) || [])[1];
    if (v && MY_VERSION && v !== MY_VERSION && !document.querySelector('.update')) {
      const b = document.createElement('button');
      b.className = 'update';
      b.textContent = '🔄 Nouvelle version : recharger';
      b.onclick = () => {
        try { sessionStorage.setItem('pbt-autoresume', '1'); } catch { /* idem */ }
        location.reload();
      };
      document.body.appendChild(b);
    }
  } catch { /* hors ligne */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });
setInterval(checkVersion, 20000);

let autoResume = false;
try { autoResume = sessionStorage.getItem('pbt-autoresume') === '1'; sessionStorage.removeItem('pbt-autoresume'); } catch { /* idem */ }
const savedAtStart = LS.get('pbt-save');

if (DEMO >= 2 && DEMO <= 4) {
  const duoDemo = new URLSearchParams(location.search).has('duo');
  S = E.newGame(Array.from({ length: DEMO }, (_, i) => ({ name: duoDemo ? ['Alice', 'Bruno', 'Chloé', 'Denis'][i] : i ? BOT_NAMES[i - 1] : 'Toi', bot: !duoDemo && i > 0 })), 11);
  let g = 0;
  while (!S.over && S.turnNo < 12 * DEMO && g++ < 3000) E.apply(S, botMove(S));
  while (S.cur !== 0 && g++ < 4000) E.apply(S, botMove(S));
  ui.viewer = 0; ui.seen = S.log.length;
}
if (!S && autoResume && savedAtStart && savedAtStart.S && !savedAtStart.S.over) startGame(savedAtStart);
else render();
