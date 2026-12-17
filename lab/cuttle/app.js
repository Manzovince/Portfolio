import * as E from './engine.js';
import { choose, LEVELS } from './bot.js';
import * as geo from './themes/geo.js';
import * as mer from './themes/mer.js';
import * as astre from './themes/astre.js';
import * as nat from './themes/nat.js';

const THEMES = { geo, mer, astre, nat };
const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } },
};

let cfg = Object.assign({ mode: 'bot', level: 'normal', theme: 'geo' }, store.get('cuttle.cfg', {}));
let T = geo, backSvg = '';
const faceCache = new Map();
let G = null;
const ui = { sel: null, targets: null, forced: false, busy: false, last: new Set(), zones: new Map(), msgs: [] };
let botTimer = null;
const DEBUG = new URLSearchParams(location.search).has('debug');

// ---------- textes ----------
const ONE = {
  1: 'Défausse tous les points en jeu',
  2: 'Détruit un permanent adverse',
  3: 'Reprend une carte de la défausse',
  4: "L'adversaire défausse 2 cartes",
  5: 'Piochez 2 cartes',
  6: 'Détruit tous les permanents (V, D, R, 8)',
  7: 'Révèle la carte du dessus et la joue aussitôt',
  9: 'Renvoie une carte adverse dans la main de son propriétaire',
};
const PERM = {
  8: 'Lunettes : la main adverse est visible',
  12: 'Protège vos autres cartes des 2, 9 et V',
  13: 'Réduit votre objectif : 21 → 14 → 10 → 5 → 0',
};
const JACK = 'Vole un tas de points adverse';

const names = () => G.mode === 'bot' ? ['Vous', 'Le bot'] : ['Joueur 1', 'Joueur 2'];
const mini = su => `<svg class="mg" viewBox="-12 -12 24 24">${T.mini(su)}</svg>`;
const cn = id => `<span class="cn" style="color:${T.textColors[E.suit(id)]}">${T.labels[E.rank(id)]}${mini(E.suit(id))}</span>`;
const fullName = id => { const r = E.rank(id); return `${r > 10 ? T.figureNames[r] : r} · ${T.suitNames[E.suit(id)]}`; };

function cardHelp(id) {
  const r = E.rank(id), L = [];
  if (r <= 10) L.push(`Points : +${r} (ou sabote un tas adverse plus faible)`);
  if (ONE[r]) L.push(`Effet : ${ONE[r]}${r === 2 ? ' — ou contre un effet adverse' : ''}`);
  if (PERM[r]) L.push(`Permanent : ${PERM[r]}`);
  if (r === 11) L.push(`Permanent : ${JACK}`);
  return L.join('<br>');
}

function describe(ev) {
  const N = names()[ev.p];
  switch (ev.t) {
    case 'draw': return ev.n === 2 ? `${N} pioche 2 cartes.` : ev.n === 1 ? `${N} pioche.` : ev.n ? `${N} pioche ${ev.n} carte.` : `${N} ne peut plus piocher (main pleine).`;
    case 'pass': return `${N} passe.`;
    case 'points': return `${N} pose ${cn(ev.card)} en points.`;
    case 'scuttle': return `${N} sabote ${cn(ev.target)} avec ${cn(ev.card)}.`;
    case 'effect': return `${N} pose ${cn(ev.card)} — ${PERM[E.rank(ev.card)]}.`;
    case 'jack': return `${N} vole ${cn(ev.target)} avec ${cn(ev.card)}.`;
    case 'oneoff': return `${N} joue ${cn(ev.card)} — ${ONE[E.rank(ev.card)]}${ev.target != null ? ` : ${cn(ev.target)}` : ''}.`;
    case 'counter': return `${N} contre avec ${cn(ev.card)} !`;
    case 'fizzle': return `L'effet de ${cn(ev.card)} est annulé.`;
    case 'reveal': return `${N} révèle ${cn(ev.card)} et doit la jouer.`;
    case 'unplayable': return `${cn(ev.card)} ne peut pas être jouée : défaussée.`;
    case 'pick': return `${N} reprend ${cn(ev.card)} de la défausse.`;
    case 'discard': return `${N} défausse ${cn(ev.card)}.`;
    case 'win': return `<b>${G.mode === 'bot' ? (ev.p === 0 ? 'Vous gagnez !' : 'Le bot gagne.') : N + ' gagne !'}</b>`;
    case 'stalemate': return 'Trois passes de suite : match nul.';
  }
  return '';
}

// ---------- thème ----------
function applyTheme() {
  T = THEMES[cfg.theme] || geo;
  faceCache.clear(); backSvg = T.back();
  for (const [k, v] of Object.entries(T.tableCss)) document.documentElement.style.setProperty(k, v);
}
function faceSvg(id) { let s = faceCache.get(id); if (!s) { s = T.face(id); faceCache.set(id, s); } return s; }

function cardEl(id, zone, extra = '') {
  const d = document.createElement('div');
  d.className = 'card ' + extra;
  if (id === null) { d.innerHTML = backSvg; return d; }
  d.dataset.id = id; d.innerHTML = faceSvg(id);
  if (zone) { if (ui.zones.get(id) !== zone) d.classList.add('enter'); ui.nextZones.set(id, zone); }
  if (ui.last.has(id)) d.classList.add('last');
  if (ui.targets && ui.targets.has(id)) d.classList.add('target');
  return d;
}

// ---------- partie ----------
function newGame() {
  clearTimeout(botTimer);
  const starter = G ? 1 - G.starter : (cfg.mode === 'bot' ? (Math.random() < .5 ? 0 : 1) : 0);
  G = { S: E.newGame({ first: starter }), mode: cfg.mode, level: cfg.level, viewer: -1, starter, log: [] };
  ui.sel = null; ui.targets = null; ui.busy = false; ui.last = new Set(); ui.msgs = [];
  ui.zones = new Map();
  hideModal(); closeSheet(); $('handoff').hidden = true;
  pushMsg(G.mode === 'bot' ? (starter === 0 ? 'Nouvelle partie : vous commencez.' : 'Nouvelle partie : le bot commence.') : `Nouvelle partie : ${names()[starter]} commence.`);
  step();
}

const viewer = () => G.mode === 'bot' ? 0 : (G.viewer < 0 ? G.S.turn : G.viewer);
const humanTurn = () => { const a = E.actor(G.S); return a !== null && !ui.busy && (G.mode === 'bot' ? a === 0 : a === G.viewer); };

function save() { if (DEBUG) return; G.log = G.log.slice(-200); store.set('cuttle.game', G); }

function pushMsg(m) { ui.msgs.push(m); ui.msgs = ui.msgs.slice(-2); }

function step() {
  const S = G.S;
  if (S.events.length) {
    ui.last = new Set();
    for (const ev of S.events) {
      const m = describe(ev);
      if (m) { G.log.push(m); pushMsg(m); }
      if (ev.card !== undefined && ev.t !== 'pick' && ev.t !== 'discard') ui.last.add(ev.card);
    }
    S.events = [];
  }
  save();
  render();
  if (S.winner !== null) { setTimeout(showEnd, 700); return; }
  const a = E.actor(S);
  if (G.mode === 'bot' && a === 1) {
    ui.busy = true; render();
    clearTimeout(botTimer);
    botTimer = setTimeout(() => {
      const act = choose(S, G.level);
      E.apply(S, act); ui.busy = false; step();
    }, DEBUG ? 5 : S.phase === 'counter' ? 700 : 900);
    return;
  }
  const A = E.legal(S);
  if (S.phase === 'counter' && A.length === 1) { // personne ne peut contrer : on enchaîne
    ui.busy = true; render();
    botTimer = setTimeout(() => { E.apply(S, A[0]); ui.busy = false; step(); }, 900);
    return;
  }
  if (G.mode === 'duo' && a !== G.viewer) { showHandoff(a); return; }
  if (S.phase === 'counter') promptCounter();
  else if (S.phase === 'discard') promptDiscard();
  else if (S.phase === 'pick3') promptPick();
  else if (S.phase === 'seven') openSheet(S.pending.revealed);
}

function doAct(a) {
  ui.sel = null; ui.targets = null; ui.forced = false;
  closeSheet(); hideModal();
  E.apply(G.S, a);
  step();
}

// ---------- rendu ----------
function render() {
  const S = G.S, v = viewer(), o = 1 - v, N = names();
  ui.nextZones = new Map();
  document.body.classList.toggle('targeting', !!ui.targets);

  // statut
  let st;
  if (S.winner !== null) st = 'Partie terminée';
  else if (ui.targets) st = `<b>Choisissez une cible</b><button class="cancel" data-cancel>Annuler</button>`;
  else if (G.mode === 'bot' && E.actor(S) === 1) st = 'Le bot réfléchit…';
  else if (ui.busy) st = '…';
  else {
    const who = G.mode === 'bot' ? 'À vous' : `${N[E.actor(S)]}, à vous`;
    st = { main: `<b>${who}</b> : piochez ou jouez une carte`, seven: `<b>${who}</b> : jouez la carte révélée`, counter: `<b>${who}</b> : contrer ?`, discard: `<b>${who}</b> : défaussez`, pick3: `<b>${who}</b> : reprenez une carte` }[S.phase] || who;
  }
  $('status').innerHTML = st;

  // adversaire
  $('oppName').textContent = N[o] + (G.mode === 'bot' ? ` · ${LEVELS[G.level]}` : '');
  $('oppCount').textContent = `${S.hands[o].length} carte${S.hands[o].length > 1 ? 's' : ''} · pioche ${S.deck.length}`;
  const oh = $('oppHand'); oh.innerHTML = '';
  const open = E.hasGlasses(S, v);
  oh.classList.toggle('open', open);
  for (const c of S.hands[o]) oh.appendChild(open ? cardEl(c, 'oh') : cardEl(null));
  fitHand(oh, open ? 'cw' : 'sw', open ? .9 : 1);

  for (const [p, el, sc, ef] of [[o, 'oppPoints', 'oppScore', 'oppEffects'], [v, 'myPoints', 'myScore', 'myEffects']]) {
    const box = $(el); box.innerHTML = '';
    for (const e of S.points) {
      if (E.controller(e) !== p) continue;
      const st = document.createElement('div'); st.className = 'stack';
      for (const j of e.jacks) st.appendChild(cardEl(j.id, 'j' + p, 'jack'));
      st.appendChild(cardEl(e.card, 'p' + p));
      box.appendChild(st);
    }
    const pt = E.pts(S, p), gl = E.goal(S, p);
    $(sc).innerHTML = `<span class="n">${pt}</span> <span class="g">/ ${gl}</span><div class="track"><i style="width:${Math.min(100, gl ? pt / gl * 100 : 100)}%"></i></div>`;
    const eb = $(ef); eb.innerHTML = '';
    for (const e of S.effects) if (e.owner === p) eb.appendChild(cardEl(e.card, 'e' + p));
  }

  // pioche / défausse
  const A = humanTurn() && !ui.targets ? E.legal(S) : [];
  const deck = $('deck'); deck.innerHTML = '';
  deck.classList.toggle('can', A.some(a => a.type === 'draw'));
  if (S.deck.length) { deck.appendChild(cardEl(null)); }
  else if (A.some(a => a.type === 'pass')) { const b = document.createElement('button'); b.className = 'pass'; b.textContent = 'Passer'; b.dataset.pass = 1; deck.appendChild(b); }
  else deck.innerHTML = '<div class="empty">vide</div>';
  deck.insertAdjacentHTML('beforeend', `<div class="cnt">pioche ${S.deck.length}</div>`);
  if (S.deck.length && !A.some(a => a.type === 'draw') && A.some(a => a.type === 'pass')) {
    deck.insertAdjacentHTML('beforeend', '<button class="opt ghost" data-pass="1" style="padding:4px;margin-top:4px;font-size:11px">Passer</button>');
  }

  const scrap = $('scrap'); scrap.innerHTML = '';
  if (S.scrap.length) scrap.appendChild(cardEl(S.scrap[S.scrap.length - 1], 's'));
  else scrap.innerHTML = '<div class="empty">défausse</div>';
  scrap.insertAdjacentHTML('beforeend', `<div class="cnt">défausse ${S.scrap.length}</div>`);

  // message (+ carte révélée par un 7)
  const msg = $('msg');
  msg.innerHTML = ui.msgs.map(m => `<div>${m}</div>`).join('');

  // ma main
  const mh = $('myHand'); mh.innerHTML = '';
  const showMine = !(G.mode === 'duo' && G.viewer < 0);
  for (const c of S.hands[v]) {
    if (!showMine) { mh.appendChild(cardEl(null)); continue; }
    let x = '';
    if (E.isFrozen(S, c)) x += ' frozen';
    if (ui.sel === c) x += ' sel';
    mh.appendChild(cardEl(c, 'h' + v, x));
  }
  if (S.phase === 'seven' && E.actor(S) === v && showMine) mh.appendChild(cardEl(S.pending.revealed, 'h' + v, 'sel'));
  fitHand(mh, 'hw', 1);

  ui.zones = ui.nextZones;
}

function fitHand(el, varName, k) {
  const n = el.children.length;
  if (n < 2) return;
  const w = parseFloat(getComputedStyle(el.firstElementChild).width) || 60;
  const avail = el.clientWidth - 4;
  const ov = Math.min(5, (avail - n * w) / (n - 1));
  el.style.setProperty('--ov', ov + 'px');
}

// ---------- feuille d'actions ----------
function openSheet(card) {
  const S = G.S, A = E.legal(S).filter(a => a.card === card);
  const r = E.rank(card), forced = S.phase === 'seven';
  ui.sel = card; ui.forced = forced; render();
  const opts = [];
  const pt = A.find(a => a.type === 'points');
  if (pt) opts.push({ label: 'Points', sub: `+${r}`, act: pt, main: true });
  const sc = A.filter(a => a.type === 'scuttle');
  if (sc.length) opts.push({ label: 'Saboter', sub: 'détruit un tas adverse plus faible', targets: sc });
  const oo = A.filter(a => a.type === 'oneoff');
  if (oo.length) opts.push(oo[0].target == null ? { label: 'Effet', sub: ONE[r], act: oo[0] } : { label: 'Effet', sub: ONE[r] + ' — choisir la cible', targets: oo });
  const ef = A.find(a => a.type === 'effect');
  if (ef) opts.push({ label: 'Permanent', sub: PERM[r], act: ef, main: !pt });
  const jk = A.filter(a => a.type === 'jack');
  if (jk.length) opts.push({ label: 'Voler', sub: JACK + ' — choisir la cible', targets: jk, main: true });

  let why = '';
  if (!opts.length) {
    if (E.isFrozen(S, card)) why = 'Carte gelée par un 9 : jouable au tour suivant.';
    else if (r === 11) why = 'Aucun tas adverse à voler (ou tous protégés par une D).';
    else why = 'Aucun coup possible avec cette carte pour l’instant.';
  }
  const sh = $('sheet');
  sh.innerHTML = `<div class="head"><div class="card">${faceSvg(card)}</div><div><h3>${fullName(card)}${forced ? ' — révélée' : ''}</h3><p>${cardHelp(card)}</p></div></div>`
    + opts.map((o, i) => `<button class="opt${o.main ? ' main' : ''}" data-o="${i}"><span>${o.label}</span><small>${o.sub}</small></button>`).join('')
    + (why ? `<p class="note">${why}</p>` : '')
    + (forced ? '' : '<button class="opt ghost" data-o="x">Annuler</button>');
  sh.hidden = false;
  sh.onclick = e => {
    const b = e.target.closest('[data-o]'); if (!b) return;
    if (b.dataset.o === 'x') { ui.sel = null; closeSheet(); render(); return; }
    const o = opts[+b.dataset.o];
    if (o.act) return doAct(o.act);
    closeSheet();
    ui.targets = new Map(o.targets.map(a => [a.target, a]));
    render();
  };
}
function closeSheet() { $('sheet').hidden = true; }

function cancelTargets() {
  ui.targets = null;
  if (ui.forced) { openSheet(G.S.pending.revealed); return; }
  ui.sel = null; render();
}

// ---------- modales ----------
let mHandlers = [];
function showModal(html, handlers = [], dismiss = true) {
  mHandlers = handlers; closeSheet();
  $('modalBox').innerHTML = html;
  $('modal').hidden = false;
  $('modal').dataset.dismiss = dismiss ? '1' : '';
}
function hideModal() { $('modal').hidden = true; }
$('modal').addEventListener('click', e => {
  const b = e.target.closest('[data-h]');
  if (b) { const h = mHandlers[+b.dataset.h]; hideModal(); if (h) h(); return; }
  if (e.target === $('modal') && $('modal').dataset.dismiss) hideModal();
});

const btn = (i, label, cls = '') => `<button class="opt ${cls}" data-h="${i}">${label}</button>`;
const gridOf = (cards, base) => `<div class="grid">${cards.map((c, i) => `<div class="card" data-h="${base + i}">${faceSvg(c)}</div>`).join('')}</div>`;

function promptCounter() {
  const S = G.S, P = S.pending, N = names(), A = E.legal(S);
  const r = E.rank(P.card), odd = P.chain.length % 2 === 1;
  let html = `<h2>${P.chain.length ? 'Recontrer ?' : 'Contrer ?'}</h2>`
    + `<p>${N[P.by]} joue ${cn(P.card)} — ${ONE[r]}${P.target != null ? ` : ${cn(P.target)}` : ''}.</p>`;
  if (P.chain.length) html += `<p>${P.chain.map(c => `${N[c.by]} contre avec ${cn(c.card)}`).join('<br>')}</p>`;
  html += `<p class="note">${odd ? 'En l’état, l’effet est annulé. Un 2 de plus le rétablit.' : 'En l’état, l’effet s’applique. Un 2 l’annule.'}</p>`;
  const H = [];
  A.forEach(a => { if (a.type === 'counter') { H.push(() => doAct(a)); } });
  html += A.filter(a => a.type === 'counter').map((a, i) => btn(i, `Contrer avec ${cn(a.card)}`, 'main')).join('');
  H.push(() => doAct({ type: 'decline' }));
  html += btn(H.length - 1, odd ? 'Laisser l’effet annulé' : 'Laisser passer');
  showModal(html, H, false);
}

function promptDiscard() {
  const S = G.S, me = E.actor(S), hand = S.hands[me];
  showModal(`<h2>Défaussez ${S.pending.left} carte${S.pending.left > 1 ? 's' : ''}</h2><p>${names()[S.turn]} a joué un 4.</p>` + gridOf(hand, 0),
    hand.map(c => () => doAct({ type: 'discard', card: c })), false);
}

function promptPick() {
  const S = G.S;
  showModal(`<h2>Reprendre une carte</h2><p>Choisissez une carte de la défausse.</p>` + gridOf(S.scrap, 0),
    S.scrap.map(c => () => doAct({ type: 'pick', card: c })), false);
}

function showScrap() {
  const S = G.S;
  showModal(`<h2>Défausse (${S.scrap.length})</h2>` + (S.scrap.length ? gridOf(S.scrap.slice().reverse(), 999) : '<p>Vide.</p>') + btn(0, 'Fermer', 'ghost'), [null]);
}

function showLog() {
  showModal(`<h2>Journal</h2><ul class="log">${G.log.slice().reverse().map(m => `<li>${m}</li>`).join('') || '<li>Rien encore.</li>'}</ul>` + btn(0, 'Fermer', 'ghost'), [null]);
}

function showEnd() {
  const S = G.S, N = names();
  let t;
  if (S.winner === 'draw') t = 'Match nul';
  else if (G.mode === 'bot') t = S.winner === 0 ? 'Victoire !' : 'Défaite';
  else t = `${N[S.winner]} gagne !`;
  const sc = [0, 1].map(p => `${N[p]} : ${E.pts(S, p)} / ${E.goal(S, p)}`).join('<br>');
  showModal(`<h2>${t}</h2><p>${sc}</p>` + btn(0, 'Revanche', 'main') + btn(1, 'Voir la table', 'ghost'), [newGame, null]);
}

function showHandoff(a) {
  const S = G.S, N = names(), h = $('handoff');
  const why = { counter: 'Un effet vient d’être joué : contrer ou non ?', discard: 'Vous devez défausser.', main: 'C’est votre tour.' }[S.phase] || '';
  h.innerHTML = `<h2>Passez l’appareil</h2><p>${ui.msgs.map(m => m).join('<br>')}</p><p><b>${N[a]}</b> — ${why}</p><button>Je suis ${N[a]}</button>`;
  h.hidden = false;
  h.querySelector('button').onclick = () => { h.hidden = true; G.viewer = a; step(); };
}

// ---------- réglages & règles ----------
function openSettings() {
  const H = [];
  const seg = (items, cur, set, dis = []) => '<div class="seg">' + items.map(([k, l]) => {
    H.push(() => { set(k); store.set('cuttle.cfg', cfg); openSettings(); });
    return `<button data-h="${H.length - 1}" class="${k === cur ? 'on' : ''}" ${dis.includes(k) ? 'disabled' : ''}>${l}</button>`;
  }).join('') + '</div>';
  let html = '<h2>Réglages</h2>';
  html += '<h3>Mode</h3>' + seg([['bot', 'Contre le bot'], ['duo', '2 joueurs, même écran']], cfg.mode, k => { cfg.mode = k; });
  if (cfg.mode !== G.mode) html += '<p class="note">Le mode change à la prochaine partie.</p>';
  html += '<h3>Difficulté du bot</h3>' + seg(Object.entries(LEVELS), cfg.level, k => { cfg.level = k; if (G.mode === 'bot') { G.level = k; save(); render(); } });
  html += '<h3>Thème des cartes</h3>' + seg(Object.values(THEMES).map(t => [t.id, t.name]), cfg.theme, k => { cfg.theme = k; applyTheme(); render(); });
  H.push(newGame); html += btn(H.length - 1, 'Nouvelle partie', 'main');
  H.push(showRules); html += btn(H.length - 1, 'Règles');
  H.push(() => { location.href = 'cartes.html?t=' + cfg.theme; }); html += btn(H.length - 1, 'Voir les 52 cartes');
  H.push(null); html += btn(H.length - 1, 'Fermer', 'ghost');
  showModal(html, H);
}

function showRules() {
  const F = T.figureNames;
  const r = (k, t) => `<li><span class="rk">${k}</span>${t}</li>`;
  showModal(`<h2>Règles du Cuttle</h2>
  <p><b>But :</b> atteindre 21 points avec ses cartes posées en points. Chaque ${F[13]} (R) réduit votre objectif : 14, 10, 5, puis 0.</p>
  <p><b>À votre tour</b>, une seule action : piocher (main limitée à 8), poser une carte 1–10 en points, saboter, jouer un effet, ou poser un permanent. Pioche vide : on peut passer ; trois passes de suite = nul.</p>
  <p><b>Saboter :</b> détruire un tas adverse avec une carte de rang supérieur, ou de même rang et de couleur supérieure : ${T.suitNames.map((n, i) => mini(i) + '&nbsp;' + n).join(' &lt; ')} (${T.orderNote}). Les deux cartes vont à la défausse.</p>
  <h3>Effets (carte défaussée après usage)</h3><ul>
  ${r('1', ONE[1])}${r('2', ONE[2] + ', ou annule un effet qui vient d’être joué (les 2 peuvent se contrer en chaîne)')}
  ${r('3', ONE[3])}${r('4', ONE[4] + ' (de son choix)')}${r('5', ONE[5])}${r('6', ONE[6])}${r('7', ONE[7])}
  ${r('9', ONE[9] + ' ; elle ne pourra pas être rejouée au tour suivant')}${r('10', 'Points uniquement')}</ul>
  <h3>Permanents</h3><ul>
  ${r('8', 'En points, ou en lunettes : la main adverse est visible')}
  ${r('V', F[11] + ' — vole un tas de points adverse (il change de camp avec lui)')}
  ${r('D', F[12] + ' — vos autres cartes ne peuvent pas être ciblées par 2, 9 ou V. Deux D se protègent entre elles')}
  ${r('R', F[13] + ' — réduit votre objectif')}</ul>
  <p class="note">Le premier joueur reçoit 6 cartes, l’autre 5.</p>` + btn(0, 'Fermer', 'ghost'), [null]);
}

// ---------- entrées ----------
$('app').addEventListener('click', e => {
  if (!G) return;
  if (e.target.closest('[data-cancel]')) return cancelTargets();
  if (e.target.closest('[data-pass]')) { if (humanTurn()) doAct({ type: 'pass' }); return; }
  const c = e.target.closest('.card[data-id]');
  if (ui.targets) {
    if (c && ui.targets.has(+c.dataset.id)) doAct(ui.targets.get(+c.dataset.id));
    return;
  }
  if (e.target.closest('#deck')) {
    if (humanTurn() && E.legal(G.S).some(a => a.type === 'draw')) doAct({ type: 'draw' });
    return;
  }
  if (e.target.closest('#scrap')) return showScrap();
  if (c && c.closest('#myHand') && humanTurn() && (G.S.phase === 'main' || G.S.phase === 'seven')) openSheet(+c.dataset.id);
});
$('bMenu').onclick = openSettings;
$('bLog').onclick = showLog;
addEventListener('resize', () => G && render());
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (ui.targets) cancelTargets(); else if (!ui.forced) { closeSheet(); ui.sel = null; render(); } } });

if (DEBUG) window.__cuttle = { cfg, get G() { return G; }, doAct, newGame, E, choose, humanTurn };

// ---------- démarrage ----------
applyTheme();
const saved = DEBUG ? null : store.get('cuttle.game', null);
if (saved && saved.S && saved.S.winner === null && saved.S.deck) {
  G = saved;
  if (G.mode === 'duo') G.viewer = -1;
  pushMsg('Partie reprise.');
  step();
} else newGame();
