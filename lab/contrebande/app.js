'use strict';
const $ = s => document.querySelector(s), app = $('#app'), dlg = $('#dlg'), R0 = Math.random;
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const COL = ['#f2725c', '#ffc145', '#5fc48a', '#7db4f5', '#c59af0', '#f59ac0'];
const KEY = 'contrebande-v1', G = CB.GOODS;
// Pouvoirs de la douane
const PW = {
  lourd: { ev: 'La ligne de flottaison', txt: 'Vise un bateau : combien de caisses lourdes. Ou demande à tous : juste oui ou non.', mot: 'lourd' },
  odorant: { ev: 'Le chien', txt: 'Vise un bateau : combien de caisses odorantes. Ou demande à tous : juste oui ou non.', mot: 'odorant' },
  bruyant: { ev: 'Le grand silence', txt: 'Vise un bateau : combien de caisses bruyantes. Ou demande à tous : juste oui ou non.', mot: 'bruyant' },
  fragile: { ev: 'La houle', txt: 'Vise un bateau : combien de caisses fragiles. Ou demande à tous : juste oui ou non.', mot: 'fragile' },
  loupe: { ev: 'La loupe', txt: 'Choisis deux traits. Chaque bateau dit s’il a une caisse qui les réunit, sans donner de nombre.' },
  encre: { ev: 'L’encre fraîche', txt: 'Montre une étiquette fausse, au hasard. La caisse peut quand même être légale.' },
  rumeur: { ev: 'La rumeur', txt: 'Choisis deux bateaux. Elle dit lequel cache le plus de caisses interdites.' },
  lettre: { ev: 'La lettre anonyme', txt: 'Donne le total des caisses interdites.' },
};
const TR = PW, elles = t => (t === 'fragile' ? t : PW[t].mot + 'e') + 's', elle = t => PW[t].mot.replace(/([dt])$/, '$1e'); // lourd → lourde
const AC = {
  tempete: { ev: 'La tempête', txt: '' },
  troc: { ev: 'Le troc', txt: 'Touchez la caisse à donner au bateau du dessous. Le dernier donne au premier.', act: 'Échanger' },
  pirates: { ev: 'Les pirates', txt: 'Touchez la caisse volée sur chaque bateau. Le bateau du dessus choisit, et le dernier choisit pour le premier.', act: 'Livrer les caisses' },
  tresor: { ev: 'Le trésor', txt: 'Une caisse surprise flotte ! Le premier qui touche son bateau l’embarque, sans l’ouvrir.', act: 'Embarquer' },
  mouette: { ev: 'La mouette', txt: '' },
  passager: { ev: 'Le passager clandestin', txt: '' },
  maree: { ev: 'La marée noire', txt: '' },
  phare: { ev: 'Le phare', txt: '', act: 'Allumer le phare' },
  chat: { ev: 'Le chat', txt: '' },
  piege: { ev: 'Le colis piégé', txt: '' },
};
let S; try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { }
if (!S || !Array.isArray(S.names)) S = { names: ['', '', '', ''], tours: 0, preset: 'reco', cfg: {}, son: true, g: null };
let L = { goods: [], decl: [] }, sel = [], fresh = '', ticking = null;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } };
// Règles envoyées par le simulateur
if (location.hash.startsWith('#r=')) { try { S.cfg = CB.clean(JSON.parse(decodeURIComponent(location.hash.slice(3)))); S.preset = 'perso'; S.caisses = S.cfg.caisses; S.evts = S.pouv = null; } catch (e) { } history.replaceState(null, '', location.pathname); save(); }
if (S.g && ['load', 'declare'].includes(S.g.phase)) S.g.phase = 'pass'; // un rechargement ne montre jamais une cale

if (S.g && S.g.cfg.evenements == null) { // partie enregistrée avant les pouvoirs de la douane
  const g = S.g, R = g.R; g.cfg = CB.clean(g.cfg); R.used = []; R.powers = g.cfg.pouvoirs;
  if (['intro', 'pass'].includes(g.phase)) { R.events = CB.drawEvents(g.cfg, R0); R.ev = 0; } else { R.ev = R.events.length; if (g.phase === 'dog') g.phase = 'sea'; }
}
if (['discrete', 'zelee'].includes(S.preset)) { S.pouv = S.preset === 'zelee' ? 3 : 1; S.preset = 'reco'; } // remplacés par le choix du nombre de pouvoirs
if (!(S.v >= 4) && S.g) { // le double fond n'existe plus : dans une partie en cours, il devient du sel, lourd lui aussi
  S.g.R = JSON.parse(JSON.stringify(S.g.R).replaceAll('"fond"', '"sel"')); { const o = S.g.cfg.objets || []; S.g.cfg.objets = o.length === 8 ? CB.PLUS.slice() : o.filter(k => k !== 'fond'); } // tout était permis : les nouveaux objets aussi
}
if (S.preset !== 'perso') { const p = CBots.PRESETS.find(p => p.id === S.preset) || CBots.PRESETS[0]; S.preset = p.id === 'reco' ? 'reco' : 'perso'; S.cfg = Object.assign({}, p.c); } // les modèles n'existent plus que dans le simulateur
{ // « zéro » se règle maintenant en éteignant toute la liste
  const c = S.cfg = Object.assign({}, S.cfg), e = S.evts != null ? S.evts : c.evenements, p = S.pouv != null ? S.pouv : c.pouvoirs;
  if (e === 0) c.mer = []; if (p === 0) c.douane = []; delete c.evenements; delete c.pouvoirs; S.evts = e ? Math.min(5, e) : null; S.pouv = p ? Math.min(5, p) : null;
  if ((e === 0 || p === 0) && S.preset === 'reco') S.preset = 'perso';
}
const poolMer = CB.poolMer;
// Jamais plus d'événements ou de pouvoirs que la liste n'en contient
const regles = () => { const c = CB.clean(Object.assign({}, S.cfg, { caisses: S.caisses || 3 }, S.evts ? { evenements: S.evts } : {}, S.pouv ? { pouvoirs: S.pouv } : {})); c.evenements = Math.min(c.evenements, poolMer(c).length); c.pouvoirs = Math.min(c.pouvoirs, CB.pouvoirs(c, S.names.length - 1).length); return c; };
if (S.cfg.mer && S.cfg.mer.length === 8 && !(S.v >= 6)) delete S.cfg.mer; // tout était permis : le chat et le colis aussi
const TEMPS = [30, 60, 120, 180, 300, 0], temps = x => x.chrono == null ? 120 : x.chrono; // secondes de la douane au quai, 0 : sans limite
const ECLAIR = 5; // secondes de lumière du phare
let duo = []; // les deux traits de la loupe, les deux bateaux de la rumeur, ou le bateau dont on compte les caisses
let cible = null; // bateau touché au quai, avant de choisir l'action
let phare = 0; // fin de l'éclairage ; jamais enregistré, un rechargement ne remontre donc rien
const AVANT = S.v || 0; S.v = 6;
if (AVANT < 6 && S.g) { // le chat et le colis piégé ne sont plus des marchandises : dans une partie en cours, ils s'ajoutent au bateau et à la caisse
  const R = S.g.R, sub = k => ({ chat: 'poules', piege: 'vaisselle' })[k] || k;
  if (S.g.cfg.mer && S.g.cfg.mer.length === 8) S.g.cfg.mer = CB.MER.slice(); S.g.cfg = CB.clean(S.g.cfg);
  R.boats.forEach(b => { b.hand = b.hand.map(sub); b.crates.forEach(c => { if (c.g === 'chat' && c.st === 'bord') b.chat = true; if (c.g === 'piege') c.piege = true; c.g = sub(c.g); }); });
}
if (AVANT < 5 && S.g) { // la vedette n'existe plus : une partie en cours reçoit les nouveaux pouvoirs
  const R = S.g.R; S.g.cfg = CB.clean(S.g.cfg); R.pick = ''; R.used = R.used || []; R.powers = Math.min(R.powers, CB.pouvoirs(S.g.cfg, R.boats.length).length); if (R.used[R.used.length - 1] === 'vedette') R.note = ''; R.used = R.used.filter(k => k !== 'vedette');
}
if (AVANT < 3) { // enregistré avant les derniers événements : on les ajoute, y compris à la partie en cours
  for (const c of [S.cfg, S.g && S.g.cfg]) if (c && Array.isArray(c.mer) && ['tempete,troc', 'tempete,troc,pirates,tresor,mouette'].includes(c.mer.join())) c.mer = CB.MER.slice();
  if (S.g && ['intro', 'pass'].includes(S.g.phase)) { S.g.R.events = CB.drawEvents(S.g.cfg, R0); S.g.R.ev = 0; }
}
const nom = p => esc(S.g.names[p]), pl = (n, s, p) => n + ' ' + (n > 1 ? p || s + 's' : s), ecus = n => pl(n, 'écu');
const sgn = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
const badge = t => `<i class="bdg ${t}">${icon(t)}</i>`;
// Carte d'une marchandise. Coin gauche : ses traits, plus une étoile si elle a un pouvoir. Coin droit : son prix ou son numéro.
const card = (k, o = {}) => {
  const T = CB.TRAITS.filter((t, i) => G[k].t[i]), tag = o.attrs ? 'button' : 'div';
  const dit = `${G[k].nom}, ${G[k].legal ? 'légal' : 'interdit'}, ${T.join(', ') || 'aucun trait'}${o.prix != null ? `, ${ecus(o.prix)}` : ''}`;
  return `<${tag} class="card${G[k].legal ? '' : ' bad'}${o.cls || ''}" ${o.attrs || 'role="img"'} aria-label="${dit}"><span class="tr">${T.map(badge).join('')}</span>${o.prix != null ? `<span class="coin">${o.prix}</span>` : o.n ? `<em>${o.n}</em>` : ''}<span class="art">${icon(k)}</span><span class="nm"><span>${G[k].nom}</span></span>${o.plus || ''}</${tag}>`;
};

/* ---------- son ---------- */
let AX; const ac = () => { if (!S.son) return null; try { AX = AX || new (window.AudioContext || window.webkitAudioContext)(); AX.resume(); } catch (e) { } return AX; };
function tone(f, t, d, v, type, f2) { const a = ac(); if (!a) return; const o = a.createOscillator(), g = a.createGain(), n = a.currentTime + t; o.type = type || 'sine'; o.frequency.setValueAtTime(f, n); if (f2) o.frequency.exponentialRampToValueAtTime(f2, n + d); g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(v, n + .01); g.gain.exponentialRampToValueAtTime(.0001, n + d); o.connect(g).connect(a.destination); o.start(n); o.stop(n + d); }
function noise(t, d, v, f) { const a = ac(); if (!a) return; const b = a.createBuffer(1, a.sampleRate * d, a.sampleRate), x = b.getChannelData(0); for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / x.length) ** 2; const s = a.createBufferSource(), q = a.createBiquadFilter(), g = a.createGain(); s.buffer = b; q.type = 'lowpass'; q.frequency.value = f; g.gain.value = v; s.connect(q).connect(g).connect(a.destination); s.start(a.currentTime + t); }
const SFX = {
  tap: () => tone(320, 0, .07, .08, 'triangle'), odorant: () => { for (let i = 0; i < 9; i++) tone(75 + (i % 2) * 14, i * .07, .1, .13, 'sawtooth'); },
  fragile: () => { noise(0, .9, .25, 500); [2100, 2700, 1900, 3100, 2400].forEach((f, i) => tone(f, .3 + i * .09, .4, .05)); },
  bruyant: () => [700, 900, 650, 1000].forEach((f, i) => tone(f, i * .13, .12, .07, 'square', f * 1.5)), lourd: () => tone(150, 0, .9, .2, 'sine', 45),
  tempete: () => noise(0, 1.8, .7, 260), chat: () => { tone(620, 0, .16, .1, 'triangle', 980); tone(980, .15, .34, .1, 'triangle', 520); }, piege: () => { [0, .2, .4, .6].forEach(t => tone(1500, t, .05, .09, 'square')); }, passager: () => { noise(0, .12, .3, 500); noise(.25, .12, .3, 500); }, maree: () => tone(160, 0, 1, .2, 'sine', 60), phare: () => { tone(180, 0, .9, .16, 'triangle', 170); }, pirates: () => { noise(0, .5, .6, 180); tone(140, .15, .5, .2, 'sawtooth', 70); }, tresor: () => { tone(660, 0, .15, .1, 'triangle'); tone(880, .13, .15, .1, 'triangle'); tone(1320, .26, .4, .1, 'triangle'); }, mouette: () => { tone(1100, 0, .25, .09, 'sawtooth', 700); tone(1200, .3, .3, .09, 'sawtooth', 650); }, troc: () => { tone(300, 0, .2, .1, 'triangle', 500); tone(500, .2, .2, .1, 'triangle', 300); }, lettre: () => noise(0, .3, .2, 3500),
  loupe: () => { tone(900, 0, .15, .08, 'triangle'); tone(1200, .12, .2, .08, 'triangle'); }, encre: () => noise(0, .35, .3, 1800), rumeur: () => [0, .14, .28].forEach(t => noise(t, .1, .2, 2600)), bad: () => { tone(220, 0, .5, .15, 'sawtooth', 90); }, ok: () => { tone(523, 0, .2, .1); tone(784, .12, .3, .1); }, coin: () => { tone(1300, 0, .08, .08); tone(1750, .07, .25, .08); },
};
let wl; const wake = async () => { try { if (S.g && document.visibilityState === 'visible') wl = await navigator.wakeLock.request('screen'); } catch (e) { } };
document.addEventListener('visibilitychange', wake);

/* ---------- vues ---------- */
const cours = R => R && R.cours ? `<span class="cours" role="img" aria-label="${G[R.cours].nom} : vendu le double">${icon(R.cours)}×2</span>` : '';
const bar = (t, R) => `<div class="bar"><b>${t}</b>${cours(R)}<button class="mini" data-a="rules">Règles</button><button class="mini" data-a="menu">Menu</button></div>`;
// Page de départ : boutons pleine largeur, puis une feuille par liste pour choisir ce qui est en jeu
const ECO = ['fouilles', 'legal', 'contre', 'amende', 'prime', 'erreur', 'bourse'], MINI = 4; // il faut au moins quatre interdites pour bluffer
const DIT_MER = { tempete: 'Une caisse tombe à la mer, d’un bateau au hasard. Jamais la dernière.', troc: 'Chacun donne une caisse au voisin.', pirates: 'Chacun perd une caisse choisie par son voisin, sauf si c’est la dernière.', tresor: 'Le premier qui touche son bateau embarque une caisse surprise.', mouette: 'Elle arrache une étiquette, sur un bateau au hasard.', passager: `Caché dans un bateau, sans qu’on sache lequel. Il paie ${ecus(CB.PASSAGE)} au bateau s’il passe sans fouille, à la douane sinon.`, maree: 'Une marchandise interdite se vend le double cette manche.', phare: `La douane ferme les yeux. Les autres voient toutes les vraies cargaisons pendant ${ECLAIR} secondes.`, chat: 'On le découvre caché sur un bateau au hasard. Le chien de la douane ne peut plus rien dire de ce bateau. Il ne vient que si le chien est en jeu.', piege: 'Il s’accroche à une caisse au hasard, sans qu’on sache laquelle. Si la douane l’ouvre, elle paie le bateau comme pour une fouille à tort.' };
const LISTES = {
  objets: { titre: 'Marchandises', tous: 'Toutes les marchandises', nb: ['marchandise', 'marchandises'], all: () => CB.goods(CB.DEFAULTS), on: c => CB.goods(c), ic: k => icon(k) },
  mer: { titre: 'Événements en mer', tous: 'Tous les événements', nb: ['événement', 'événements'], all: () => CB.MER, on: c => c.mer, ic: k => icon(k), nom: k => AC[k].ev, dit: k => DIT_MER[k] },
  douane: { titre: 'Pouvoirs de la douane', tous: 'Tous les pouvoirs', nb: ['pouvoir', 'pouvoirs'], all: () => CB.DOUANE, on: c => c.douane, ic: k => iconP(k), nom: k => PW[k].ev, dit: k => PW[k].txt + (k === 'rumeur' ? ' À partir de 4 joueurs.' : '') },
};
let feuille = '';
const perso = x => { S.cfg = Object.assign({}, S.cfg, x); S.preset = 'perso'; draw(1); };
const seg = (a, L, v, dit, max) => `<div class="seg plein" style="--n:${L.length > 5 ? 3 : L.length}">${L.map(t => `<button data-a="${a}" data-i="${t}" aria-pressed="${v === t}" ${max != null && t > max ? 'disabled' : ''}>${dit ? dit(t) : t}</button>`).join('')}</div>`;
const inter = (a, i, on, txt, ic) => `<button class="inter" role="switch" aria-checked="${!!on}" data-a="${a}" data-i="${i}">${ic || ''}<span>${txt}</span><i></i></button>`;
const choix = (k, c) => {
  const D = LISTES[k], A = D.all(), O = D.on(c), n = A.filter(x => O.includes(x)).length;
  return `<button class="choix" data-a="choisir" data-i="${k}"><span><b>${n === A.length ? D.tous : n ? `${n} ${D.nb[1]} sur ${A.length}` : `Aucun ${D.nb[0]}`}</b><u>Choisir</u></span><span class="pics${A.length > 10 ? '' : A.length > 8 ? ' huit dix' : ' huit'}">${A.map(x => `<i class="${O.includes(x) ? '' : 'off'}">${D.ic(x)}</i>`).join('')}</span></button>`;
};
function drawChoix(refus) {
  const k = feuille, D = LISTES[k], c = regles(), A = D.all(), O = D.on(c), y = dlg.scrollTop, f = document.activeElement && document.activeElement.dataset, vu = dlg.open && f && f.a ? `[data-a="${f.a}"][data-i="${f.i}"]` : '';
  const corps = k === 'objets'
    ? `<p>Touche une marchandise pour l’enlever ou la remettre. Le sel, le fromage, les poules et la vaisselle restent toujours en jeu.</p>${[true, false].map(ok => { const T = A.filter(x => !!G[x].legal === ok); return `<h3 class="tri${ok ? '' : ' ko'}">${ok ? 'Légal' : 'Interdit'} <small>${T.filter(x => O.includes(x)).length} sur ${T.length}</small></h3>${!ok && refus ? `<p class="refus" role="alert">Garde au moins ${MINI} marchandises interdites.</p>` : ''}<div class="kit au-choix">${T.map(x => card(x, { prix: CB.prix(c, x), attrs: CB.LEGAL.includes(x) ? '' : `data-a="bascule" data-i="${x}" aria-pressed="${O.includes(x)}"` })).join('')}</div>`; }).join('')}`
    : `<p>${k === 'mer' ? 'Les événements de chaque manche sont tirés parmi ceux-ci.' : 'La douane choisit parmi ceux-ci à chaque manche.'}</p><div class="inters">${A.map(x => inter('bascule', x, O.includes(x), `<b>${D.nom(x)}</b>${D.dit(x)}`, D.ic(x))).join('')}</div>`;
  const plein = O.length === A.length, vide = k === 'objets' ? !c.objets.length && c.contra.length === CB.CONTRA.length : !O.length;
  show(`<div class="tete"><h2>${D.titre}</h2><div class="row"><button class="cta alt" data-a="tout" data-i="${k}" ${plein ? 'disabled' : ''}>Tout</button><button class="cta alt" data-a="rien" data-i="${k}" ${vide ? 'disabled' : ''}>${k === 'objets' ? 'Les 8 de base' : 'Aucun'}</button></div></div>${corps}<button class="cta fini" data-a="close">Terminé</button>`);
  dlg.scrollTop = y; const e = vu && dlg.querySelector(vu); if (e) e.focus({ preventScroll: true });
}
const V = {
  setup() {
    const n = S.names.length, tours = S.tours || (n === 3 ? 2 : 1), cfg = regles();
    const min = Math.round((CB.duree(cfg, n - 1) + ((temps(S) || 120) - 120) * .8 / 60) * n * tours), stk = (k, a) => `<span class="stk" style="--a:${a}deg">${icon(k)}</span>`;
    const change = JSON.stringify(cfg) !== JSON.stringify(CB.clean({})) || temps(S) !== 120 || S.tours;
    return ['nuit', `<div class="page depart">
      <header class="accueil"><div class="titre"><h1>Contrebande</h1><p>Chargez vos cales en cachette, passez la mer, puis mentez à la douane.</p><button class="mini" data-a="rules">Lire les règles</button></div>
        <div class="mer" style="--n:3" aria-hidden="true"><div class="lune"></div>${FLOTS}<div class="reflet"></div>${PONTON}<div class="boat" style="--c:${COL[0]}"><div class="deck"><div class="crate">${stk('sel', -5)}</div><div class="crate open bad">${icon('rhum')}${stk('fromage', 4)}</div><div class="crate">${stk('poules', -3)}</div></div><div class="hull">${COQUE}<b></b></div></div></div></header>
      <section class="equipage"><h2>L’équipage</h2>${S.names.map((x, i) => `<div class="marin" style="--c:${COL[i]}"><div class="hull">${COQUE}<input data-n="${i}" maxlength="12" value="${esc(x)}" placeholder="Joueur ${i + 1}" aria-label="Nom du joueur ${i + 1}" autocomplete="off">${n > 3 ? `<button data-a="del" data-i="${i}" aria-label="Retirer le joueur ${i + 1}">×</button>` : ''}</div></div>`).join('')}
        ${n < 6 ? '<button class="plus" data-a="add">Ajouter un joueur</button>' : ''}
        <div class="field"><span>Chacun tient la douane</span>${seg('tours', [1, 2], tours, t => t + ' fois')}</div></section>
      <section class="phase nuit"><h2>La nuit, on charge</h2>
        <div class="field"><span>Caisses par bateau</span>${seg('caisses', [1, 2, 3, 4, 5], cfg.caisses)}</div>
        <div class="field"><span>Marchandises</span>${choix('objets', cfg)}</div>
        ${inter('variante', 'libre', cfg.main === 'libre', '<b>Choix libre</b>On charge ce qu’on veut, au lieu de piocher ses marchandises.')}</section>
      <section class="phase aube"><h2>À l’aube, on prend la mer</h2>
        <div class="field"><span>Événements par traversée</span>${seg('evts', [1, 2, 3, 4, 5], cfg.evenements, null, poolMer(cfg).length)}${choix('mer', cfg)}</div></section>
      <section class="phase jour"><h2>Le jour, la douane fouille</h2>
        <div class="field"><span>Pouvoirs de la douane</span>${seg('pouv', [1, 2, 3, 4, 5], cfg.pouvoirs, null, CB.pouvoirs(cfg, n - 1).length)}${choix('douane', cfg)}</div>
        <div class="field"><span>Temps au quai</span>${seg('chrono', TEMPS, temps(S), t => !t ? 'Sans limite' : t < 60 ? t + ' s' : t / 60 + ' min')}</div>
        ${inter('variante', 'pots', cfg.pots, '<b>Pots-de-vin</b>On peut payer la douane pour éviter la fouille.')}
        ${ECO.some(k => cfg[k] !== CB.DEFAULTS[k]) ? '<p>Les prix et les amendes viennent du simulateur.</p>' : ''}
        ${change ? '<button class="cta alt" data-a="defaut">Remettre les réglages conseillés</button>' : ''}
        <a href="simulateur.html">Tester des règles dans le simulateur</a></section></div>
      <button class="cta lancer" data-a="start">Commencer<small>environ ${min} min</small></button>`];
  },
  intro(g) {
    const o = g.R.officer;
    return tourDouane(g, `Manche ${g.round + 1} sur ${g.rounds}`, 'tient la douane', `${nom(o)} ne regarde pas l’écran pendant que les autres chargent leur bateau.`, 'Charger les bateaux', 'pass');
  },
  pass(g) {
    const b = g.R.boats[g.b], n = g.R.boats.length;
    if (!b) return ['nuit', bar('Tout est chargé') + `<div class="tour fraude"><div class="dit"><h2>Posez le téléphone au milieu</h2><p>Tout le monde peut regarder, ${nom(g.R.officer)} aussi. Retenez bien l’ordre de vos caisses.</p></div><div class="mer flotte" style="--n:${g.cfg.caisses};--b:${n}"><div class="lune"></div><div class="rade">${FLOTS}${g.R.boats.map(x => barque(g, x.p, true, nom(x.p))).join('')}</div></div></div><button class="cta" data-a="go" data-i="sea">Prendre la mer</button>`];
    return ['nuit', bar(`Bateau ${g.b + 1} sur ${n}`) + `<div class="tour fraude" style="--c:${COL[b.p]}"><div class="dit"><p>Passe le téléphone à</p>${grand(b.p)}<p>Charge ta cale en secret, à l’abri des regards.</p></div>
      <div class="mer" style="--n:${g.cfg.caisses}"><div class="lune"></div>${FLOTS}<div class="reflet"></div>${PONTON}${barque(g, b.p, false, '')}</div></div><button class="cta" style="background:${COL[b.p]};color:#14202e" data-a="open">C’est moi, ${nom(b.p)}</button>`];
  },
  load(g) {
    const b = g.R.boats[g.b], n = g.cfg.caisses, libre = g.cfg.main === 'libre', pris = L.goods.filter(Boolean), reste = n - pris.length, suite = trou(L.goods, n);
    const M = b.hand.map((k, i) => [k, i]), une = ([k, i]) => {
      const j = libre && CB.multiple(k) ? -1 : L.goods.findIndex(x => x && x.h === i); // déjà à bord : la toucher la repose à quai
      return card(k, { prix: CB.prix(g.cfg, k), cls: j < 0 ? '' : ' abord', plus: j < 0 ? '' : `<span class="tampon">Caisse ${j + 1}</span>`, attrs: j < 0 ? `data-a="load" data-i="${i}" ${reste ? '' : 'disabled'}` : `data-a="unload" data-i="${j}" aria-pressed="true"` });
    };
    const [ok, ko] = [true, false].map(x => M.filter(([k]) => !!G[k].legal === x)), paire = ok.length === ko.length; // légal à gauche, interdit à droite
    const tete = x => `<b class="${x ? '' : 'ko'}">${x ? 'Légal' : 'Interdit'}</b>`;
    return ['nuit', bar(`Choisis ${pl(n, 'caisse')}`) + `<div class="cale" style="--n:${n};--c:${COL[b.p]}">${FLOTS}<div class="boat"><div class="deck">${Array.from({ length: n }, (x, i) => { const c = L.goods[i]; return c ? `<button class="crate open${G[c.g].legal ? '' : ' bad'}${fresh === 'cale' + i ? ' pop' : ''}" data-a="unload" data-i="${i}" aria-label="Retirer ${G[c.g].nom} de la caisse ${i + 1}"><em>${i + 1}</em>${icon(c.g)}</button>` : `<div class="crate gone${i === suite ? ' suivante' : ''}"><em>${i + 1}</em></div>`; }).join('')}</div>
      <div class="hull">${COQUE}<b>${nom(b.p)}</b>${pris.length ? `<span class="sou" role="img" aria-label="Valeur de la cale : ${ecus(pris.reduce((t, x) => t + CB.prix(g.cfg, x.g), 0))}">${pris.reduce((t, x) => t + CB.prix(g.cfg, x.g), 0)}</span>` : ''}</div></div></div>
      <div class="entrepot"><div class="page">${paire ? `<div class="rayons">${tete(true)}${tete(false)}</div><div class="goods main paire">${ok.concat(ko).map(une).join('')}</div>` : [ok, ko].map((T, i) => T.length ? `<div class="rayons">${tete(!i)}</div><div class="goods main">${T.map(une).join('')}</div>` : '').join('')}</div>
      <button class="cta" data-a="go" data-i="declare" ${reste ? 'disabled' : ''}>${reste ? `Encore ${pl(reste, 'caisse')}` : 'Remplir la déclaration'}</button></div>`];
  },
  declare(g) {
    const a = CB.count(L.goods.map(x => x.g)), d = CB.count(L.decl.filter(Boolean)), full = L.decl.filter(Boolean).length === g.cfg.caisses;
    return ['nuit', bar(nom(g.R.boats[g.b].p)) + `<div class="page"><h2>Que déclares-tu ?</h2>
      <div class="vrai"><b>Dans ta cale</b><div class="reel" style="--n:${g.cfg.caisses}">${L.goods.map((x, i) => card(x.g, { n: i + 1 })).join('')}</div><b>Ta déclaration</b></div>${slots(L.decl, 'undecl', g.cfg.caisses)}
      <div class="goods ${CB.declarables(g.cfg).length % 4 ? 'five' : 'four'}">${CB.declarables(g.cfg).map(k => card(k, { attrs: `data-a="decl" data-i="${k}" ${full ? 'disabled' : ''}` })).join('')}</div>
      <div class="cmp">${CB.TRAITS.map((t, i) => `<div class="${full && a[i] !== d[i] ? 'off' : ''}">${badge(t)}<b>${TR[t].mot[0].toUpperCase() + TR[t].mot.slice(1)}</b><span>${a[i]} à bord</span><span>${d[i]} déclaré</span></div>`).join('')}</div>
      <p class="soft">Un écart peut te trahir à quai. Chaque étiquette sera collée sur la caisse du même numéro. Mentir sur du légal n’est pas puni.</p></div>
      <div class="row"><button class="cta alt" style="flex:.5" data-a="go" data-i="load">Retour</button><button class="cta" data-a="seal" ${full ? '' : 'disabled'}>Sceller la cale</button></div>`];
  },
  sea(g) {
    const R = g.R, e = R.events[R.ev];
    if (!e) return tourDouane(g, 'La côte est en vue', 'à toi de juger', `Prends le téléphone. Tu as ${[R.powers && pl(R.powers, 'pouvoir'), pl(R.searches, 'fouille')].filter(Boolean).join(' et ')}${temps(g) ? `, et ${temps(g) < 60 ? pl(temps(g), 'seconde') : pl(temps(g) / 60, 'minute')} pour trancher` : '. Prends ton temps'}.`, 'Ouvrir le quai', 'quay');
    const D = AC[e.type], ok = e.type === 'troc' ? R.boats.every((b, i) => sel[i] != null || !CB.aboard(b).length) : e.type === 'pirates' ? R.boats.every((b, i) => sel[i] != null || !CB.pillable(b)) : e.type === 'tresor' ? sel.some(x => x != null) : true;
    return ['aube', bar('En mer', R) + sea(g, e.done ? null : e.type) + `<div class="panel"><div class="dots" role="img" aria-label="Événement ${R.ev + 1} sur ${R.events.length}">${R.events.map((x, i) => `<i class="${i <= R.ev ? 'on' : ''}"></i>`).join('')}</div>
      <div class="ev" aria-live="polite">${icon(e.type)}<div><h3>${D.ev}${phare ? ' : <span id="eclair"></span>' : ''}</h3><p>${phare ? 'Retenez ce que cachent les autres !' : e.done ? e.msg : e.type === 'phare' ? `${nom(R.officer)}, ferme les yeux ! Les autres verront toutes les vraies cargaisons pendant ${ECLAIR} secondes.` : e.type === 'tresor' && sel.some(x => x != null) ? `${nom(R.boats[sel.findIndex(x => x != null)].p)} a touché en premier. La caisse monte à bord ?` : D.txt}</p></div></div>
      ${phare ? '<button class="cta" data-a="eteindre">Éteindre maintenant</button>' : e.done ? '<button class="cta" data-a="next">Continuer</button>' : `<div class="row">${e.type === 'tresor' ? sel.some(x => x != null) ? '<button class="cta alt" data-a="lache">Annuler</button>' : '<button class="cta alt" data-a="laisse">Personne</button>' : ''}<button class="cta" data-a="play" ${ok ? '' : 'disabled'}>${D.act}</button></div>`}</div>`];
  },
  quay(g) {
    const R = g.R, any = R.boats.some(b => CB.auQuai(b) && CB.aboard(b).length), fin = !R.searches || !any;
    const top = `<div class="bar"><b>Au quai</b>${cours(R)}<span class="clock" id="clock"></span><button class="mini" data-a="rules">Règles</button><button class="mini" data-a="menu">Menu</button></div>`;
    if (R.pick === 'rumeur' && !fin) return ['jour', top + sea(g, 'rumeur') + `<div class="panel"><div class="ev" aria-live="polite">${icon('rumeur')}<div><h3>La rumeur</h3><p>${duo.length === 2 ? `Comparer ${duo.map(i => nom(R.boats[i].p)).join(' et ')} ?` : `Touche ${duo.length ? 'un deuxième bateau' : 'deux bateaux'} pour savoir lequel cache le plus de caisses interdites.`}</p></div></div><div class="row"><button class="cta alt" style="flex:.6" data-a="nopick">Annuler</button><button class="cta" data-a="rumeur" ${duo.length === 2 ? '' : 'disabled'}>Écouter</button></div></div>`];
    if (CB.TRAITS.includes(R.pick) && !fin) { // compter sur un bateau, ou demander à tous
      const x = duo.length ? R.boats[duo[0]] : null, k = R.pick;
      return ['jour', top + sea(g, 'rumeur') + `<div class="panel"><div class="ev" aria-live="polite">${iconP(k)}<div><h3>${PW[k].ev}</h3><p>${x && x.chat && k === 'odorant' ? `Un chat est à bord chez ${nom(x.p)} : le chien ne pourra rien y compter.` : x ? `Compter les caisses ${elles(k)} chez ${nom(x.p)} ?` : `Touche un bateau pour compter ses caisses ${elles(k)}. Ou demande à tous, qui répondent juste oui ou non.`}</p></div></div><div class="row"><button class="cta alt" style="flex:.6" data-a="nopick">Annuler</button><button class="cta" data-a="compter">${x ? 'Compter' : 'Demander à tous'}</button></div></div>`];
    }
    const b = !fin && cible != null && R.boats[cible];
    if (b && CB.auQuai(b)) return ['jour', top + sea(g, null, true) + `<div class="panel"><div class="ev" aria-live="polite"><div><h3>Bateau de ${nom(b.p)}</h3><p>Fouille : ${g.cfg.amende + g.cfg.prime} écus par caisse interdite, ou ${g.cfg.erreur} à payer si tout est légal.</p></div><button class="mini lacher" data-a="cible" data-i="${cible}">Annuler</button></div>
      <div class="row">${g.cfg.pots ? `<button class="cta alt" data-a="bribe" data-i="${cible}" ${g.scores[b.p] + R.delta[b.p] > 0 ? '' : 'disabled'}>Pot-de-vin</button>` : ''}<button class="cta" data-a="search" data-i="${cible}">Fouiller</button></div></div>`];
    cible = null;
    const txt = fin ? 'Il ne reste plus rien à fouiller. On ouvre toutes les cales.' : R.note || `Touche un bateau pour le fouiller${g.cfg.pots ? ' ou négocier' : ''}. Il te reste ${pl(R.searches, 'fouille')}.`;
    return ['jour', top + sea(g, null, true) + `<div class="panel"><div class="ev" aria-live="polite">${!fin && R.note ? iconP(R.used[R.used.length - 1]) : ''}<div><h3>${fin ? 'Le quai se vide' : R.note ? PW[R.used[R.used.length - 1]].ev : `${nom(R.officer)}, à toi de juger`}</h3><p>${txt}</p></div></div>
      ${fin ? '<button class="cta" data-a="finish">Voir la vérité</button>' : `<div class="row">${R.powers ? `<button class="cta" data-a="powers">Pouvoirs (${R.powers})</button>` : ''}<button class="cta alt" data-a="finish">Laisser passer${R.powers ? '' : ' les autres'}</button></div>`}</div>`];
  },
  count(g) {
    const R = g.R, last = g.round + 1 >= g.rounds, off = nom(R.officer);
    const F = R.boats.filter(b => CB.contraCount(b)), titre = F.length > 2 ? `${F.length} bateaux ont berné la douane` : F.length ? `${F.map(b => nom(b.p)).join(' et ')} ${F.length > 1 ? 'ont' : 'a'} berné la douane` : R.boats.some(b => b.searched) ? `Rien n’échappe à ${off}` : 'Aucune fraude cette fois';
    return ['jour', bar(`Manche ${g.round + 1} sur ${g.rounds}`, R) + sea(g, null, false, true) + `<div class="panel"><div class="ev">${CASQUETTE(COL[R.officer])}<div><h3>${titre}</h3><p>${off}, à la douane : ${sgn(R.delta[R.officer])} ${Math.abs(R.delta[R.officer]) > 1 ? 'écus' : 'écu'}.</p></div></div>${tally(g)}<button class="cta" data-a="nextround">${last ? 'Voir le classement' : 'Manche suivante'}</button></div>`];
  },
  end(g) {
    const m = Math.max(...g.scores), W = g.scores.map((s, i) => i).filter(i => g.scores[i] === m), T = titres(g), long = Math.max(4, ...W.map(i => g.names[i].length), W.length > 1 ? W.map(i => g.names[i]).join(' et ').length * .62 : 0);
    const barques = W.map(i => `<div class="boat" style="--c:${COL[i]}"><div class="deck">${(W.length > 1 ? ['tresor'] : ['or', 'tresor', 'or']).map(k => `<div class="crate open">${icon(k)}</div>`).join('')}</div><div class="hull">${COQUE}<b>${W.length > 1 ? m : ecus(m)}</b></div></div>`).join('');
    return ['aube', `<div class="sacre" style="--n:${W.length > 1 ? 1 : 3}"><div class="pluie" aria-hidden="true">${Array.from({ length: 14 }, (x, i) => `<i style="left:${(i * 37 + 6) % 96}%;animation-delay:${(i * 7 % 10) * .13}s"></i>`).join('')}</div><div class="dit"><p>${W.length > 1 ? 'Égalité ! La fortune du port se partage' : 'La fortune du port revient à'}</p><div class="who" style="--l:${long}">${W.map(nom).join(' et ')}</div></div><div class="port">${barques}${FLOTS}</div></div>
      <div class="panel palmares"><ol class="rangs">${rangs(g.scores).map(({ s, i, r }) => `<li style="--c:${COL[i]};--p:${m > 0 ? Math.max(0, s) / m : 0}"><em>${r}</em><span><b>${nom(i)}</b>${T[i] ? `<small><strong>${T[i][0]}</strong>${T[i][1] ? ' · ' + T[i][1] : ''}</small>` : ''}</span><i class="piece" aria-label="${ecus(s)}">${s}</i></li>`).join('')}</ol><div class="row"><button class="cta alt" data-a="quit">Joueurs et règles</button><button class="cta" data-a="again">Rejouer</button></div></div>`];
  },
};
const trou = (a, n) => Array.from({ length: n }, (x, i) => !a[i]).indexOf(true);
const slots = (a, act, n) => `<div class="hold" style="--n:${n}">${Array.from({ length: n }, (x, i) => a[i] ? `<button class="slot full" data-a="${act}" data-i="${i}" aria-label="Retirer ${G[a[i]].nom} de la caisse ${i + 1}"><em>${i + 1}</em>${icon(a[i])}</button>` : `<div class="slot${act === 'undecl' && i === trou(a, n) ? ' suivante' : ''}"><em>${i + 1}</em></div>`).join('')}</div>`;
// Classement, avec les ex æquo au même rang
const rangs = S => S.map((s, i) => ({ s, i, r: 1 + S.filter(x => x > s).length })).sort((a, b) => b.s - a.s);
const tally = g => {
  const avant = rangs(g.scores.map((s, i) => s - g.R.delta[i])), R = rangs(g.scores), h = Math.ceil(R.length / 2);
  return `<div class="tally" style="--r:${h}">${R.map(({ s, i, r }) => { const d = g.round ? avant.find(x => x.i === i).r - r : 0; return `<div style="--c:${COL[i]}"><em>${r}</em><span>${nom(i)}${d ? `<i class="${d > 0 ? 'monte' : 'baisse'}" role="img" aria-label="${d > 0 ? 'gagne' : 'perd'} ${pl(Math.abs(d), 'place')}">${d > 0 ? '▲' : '▼'}</i>` : ''}</span><b>${s}</b></div>`; }).join('')}</div>`;
};
// Ce que chacun a fait pendant la partie, pour les titres de fin
function noter(g) {
  const R = g.R, T = g.stats || (g.stats = g.names.map(() => ({}))), add = (p, k, v) => { T[p][k] = (T[p][k] || 0) + v; };
  for (const b of R.boats) {
    const n = CB.contraCount(b);
    add(b.p, 'passe', n); add(b.p, 'saisi', b.searched || 0); add(b.p, 'pots', b.bribe || 0); add(b.p, 'honnete', !n && !b.searched ? 1 : 0);
    add(b.p, 'menti', b.crates.filter((c, j) => !c.troc && !c.tresor && b.decl[j] && b.decl[j] !== c.g).length);
    add(R.officer, 'prises', b.searched || 0); add(R.officer, 'erreurs', b.searched === 0 ? 1 : 0); add(R.officer, 'touche', b.bribe || 0);
  }
}
const TITRES = [
  ['passe', 'Fantôme du port', n => pl(n, 'caisse') + ' de fraude'], ['prises', 'Flair redoutable', n => pl(n, 'prise')],
  ['touche', 'Poche profonde', n => 'pots-de-vin : +' + n], ['saisi', 'Main dans le sac', n => pl(n, 'caisse saisie', 'caisses saisies')],
  ['menti', 'Langue bien pendue', n => pl(n, 'mensonge')], ['pots', 'Main généreuse', n => 'pots-de-vin : −' + n],
  ['erreurs', 'Fouille à côté', n => pl(n, 'fouille', 'fouilles') + ' pour rien'], ['honnete', 'Cœur honnête', n => pl(n, 'manche') + ' sans fraude'],
];
// Un titre différent par personne : d'abord les records de la partie, puis ce qui reste
function titres(g) {
  const T = g.stats, out = {}; if (!T) return out; // partie commencée avant les titres
  const pris = new Set(), val = (i, k) => T[i][k] || 0, libres = () => T.map((x, i) => i).filter(i => !out[i]);
  for (const record of [true, false]) for (const [k, nomT, dit] of TITRES) {
    if (pris.has(k)) continue; const m = Math.max(...(record ? T.map((x, i) => i) : libres()).map(i => val(i, k)), 0), i = libres().find(i => val(i, k) === m); if (!m || i == null) continue;
    out[i] = [nomT, dit(m)]; pris.add(k);
  }
  for (const i of libres()) out[i] = ['Traversée tranquille', ''];
  return out;
}
// Les bateaux. mode : événement où l'on touche des caisses. quay : boutons de la douane. all : tout est révélé.
// Écrans de tour : la douane en bleu d'uniforme derrière sa barrière, la contrebande de nuit sur son bateau
const CASQUETTE = c => `<svg class="casq" viewBox="0 0 200 124" aria-hidden="true"><g stroke="#14202e" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"><path d="M38 76L10 50Q24 12 100 8Q176 12 190 50L162 76Q100 62 38 76Z" fill="#fff"/><path d="M38 76Q100 62 162 76V96Q100 82 38 96Z" fill="${c}"/><path d="M38 96Q100 82 162 96Q158 120 100 120Q42 120 38 96Z" fill="#14202e"/><circle cx="100" cy="44" r="21" fill="#ffc145"/><path d="M100 37V57M89 48Q90 57 100 57Q110 57 111 48M94 41H106" fill="none" stroke-width="4"/><circle cx="100" cy="33.5" r="3" fill="none" stroke-width="3.5"/></g></svg>`;
const FLOTS = '<div class="flots"><i></i><i></i><i></i></div>';
const PONTON = `<div class="ponton"><svg viewBox="0 0 84 130" aria-hidden="true"><g stroke="#0b1420" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"><circle cx="60" cy="34" r="30" fill="#ffc145" opacity=".16" stroke="none"/><path d="M40 129V16H60" fill="none" stroke="#0b1420" stroke-width="8"/><path d="M40 129V16H60" fill="none" stroke="#8c5c31" stroke-width="4"/><path d="M60 16V22" fill="none"/><path d="M53 24H67L69 42H51Z" fill="#ffd97a"/><path d="M50 42H70V46H50ZM54 20H66V24H54Z" fill="#4a5568"/><path d="M3 97H35V129H3Z" fill="#b9814c"/><path d="M3 107H35M3 119H35" fill="none"/><path d="M8 73H30V97H8Z" fill="#b9814c"/><path d="M8 85H30" fill="none"/><path d="M66 129V117H62V111H78V117H74V129Z" fill="#4a5568"/><path d="M70 120Q86 146 103 131" fill="none" stroke="#0b1420" stroke-width="6"/><path d="M70 120Q86 146 103 131" fill="none" stroke="#e9dcc0" stroke-width="2.5"/></g></svg></div>`;
const grand = p => `<div class="who" style="--l:${Math.max(4, ...S.g.names[p].split(' ').map(w => w.length))}">${nom(p)}</div>`;
const barque = (g, p, plein, txt) => `<div class="boat" style="--c:${COL[p]};--n:${g.cfg.caisses}"><div class="deck">${Array.from({ length: g.cfg.caisses }, () => `<div class="crate${plein ? '' : ' gone'}"></div>`).join('')}</div><div class="hull">${COQUE}<b>${txt}</b></div></div>`;
const tourDouane = (g, titre, role, txt, act, vers) => ['douane', bar(titre) + `<div class="tour garde"><div class="mur">${CASQUETTE(COL[g.R.officer])}</div><div class="barriere"></div><div class="dit">${grand(g.R.officer)}<h3>${role}</h3><p>${txt}</p></div></div><button class="cta" data-a="go" data-i="${vers}">${act}</button>`];
// Coque en trois morceaux : poupe avec hublot, milieu extensible, proue relevée avec ancre
const COQUE = `<svg class="poupe" viewBox="0 0 32 38" aria-hidden="true"><path class="c" d="M1.5 4H33V38H13Q4 30 1.5 4Z"/><path class="b" d="M4 28.500H33V38H13Q7 34 4 28.500Z"/><path class="l" d="M1.5 4H33V10H2.300Z"/><path class="o" d="M33 4H1.500Q4 30 13 38M2.3 10H33"/><circle class="h" cx="19" cy="19.5" r="4.7"/></svg><i class="mil"></i><svg class="proue" viewBox="0 0 40 38" aria-hidden="true"><path class="c" d="M-1 4H12Q29 3 38.5 -9Q37 22 20 38H-1Z"/><path class="b" d="M-1 28.500H28Q25 34 20 38H-1Z"/><path class="l" d="M-1 4H12Q29 3 38.5 -9L37.3 0Q29 9 12 10H-1Z"/><path class="o" d="M-1 4H12Q29 3 38.5 -9Q37 22 20 38M-1 10H12Q29 9 37.3 0"/><path class="o" d="M17 16V25M13 21.500Q13.5 25.5 17 25.500Q20.5 25.5 21 21.500M14.5 18H19.5"/><circle class="o" cx="17" cy="14.5" r="1.5"/></svg>`;
function sea(g, mode, quay, all) {
  const R = g.R;
  const e = g.phase === 'sea' && R.events[R.ev];
  // La taille des caisses se déduit de la place : nombre de bateaux en hauteur, nombre de caisses en largeur.
  const large = Math.max(g.cfg.caisses, ...R.boats.map(b => Math.max(b.crates.length, b.decl.length))); // un trésor allonge la rangée
  return `<div class="sea${large > 3 ? ' plein' : ''}${all ? ' bilan' : ''}${all ? ' quai' : ''}${e && e.type === 'tempete' ? ' gros' : ''}" style="--n:${large};--b:${R.boats.length}"><div class="sky"></div>${R.boats.map((b, i) => {
    const crates = b.crates.map((c, j) => {
      const show = all || c.vu || (phare && c.st === 'bord'), bad = !G[c.g].legal, id = i + '-' + j, pop = (fresh === id || fresh === 'b' + i || (all && fresh === 'all')) ? ' pop' : '';
      const dit = b.decl[j], stk = dit ? `<span class="stk${c.faux ? ' faux' : ''}" style="--a:${[-5, 4, -2, 6, -4][(i + j) % 5]}deg">${icon(dit)}<small>${G[dit].nom}</small></span>` : c.tresor ? `<span class="stk or" style="--a:-4deg">${icon('tresor')}</span>` : '<span class="stk nu" style="--a:5deg"></span>', lu = dit ? `, étiquette ${G[dit].nom}${c.faux ? ', fausse' : ''}` : c.tresor ? ', trésor sans étiquette' : ', sans étiquette';
      const libre = ['troc', 'pirates'].includes(mode) && (mode !== 'pirates' || CB.pillable(b)) && CB.auQuai(b), etat = c.vol ? 'volée' : c.st === 'mer' ? 'à la mer' : c.st === 'saisi' ? 'saisie' : '';
      if (c.st === 'mer' && !all) return `<div class="crate gone" role="img" aria-label="Caisse ${j + 1} ${etat}${lu}">${stk}</div>`;
      if (show) return `<div class="crate open${bad ? ' bad' : ''}${c.st === 'saisi' ? ' saisi' : etat ? ' perdu' : ''}${pop}" style="animation-delay:${j * .35}s" title="${G[c.g].nom}${etat ? ', ' + etat : ''}" role="img" aria-label="${G[c.g].nom}${etat ? ', ' + etat : ''}${lu}${all && c.st === 'bord' ? ', vendu ' + ecus(CB.vente(g.cfg, R, c.g)) : ''}${c.piege ? ', colis piégé' : ''}">${icon(c.g)}${stk}${c.piege ? `<i class="colis">${icon('piege')}</i>` : ''}${all && c.st === 'bord' ? `<i class="piece">${CB.vente(g.cfg, R, c.g)}</i>` : ''}</div>`;
      return `<button class="crate${libre ? ' can' : ''}${sel[i] === j && mode !== 'tresor' ? ' sel' : ''}" data-a="crate" data-i="${i}" data-j="${j}" ${libre ? '' : 'disabled'} aria-label="Caisse ${j + 1} de ${nom(b.p)}${lu}" aria-pressed="${sel[i] === j && mode !== 'tresor'}">${stk}</button>`;
    }).join('') + b.decl.slice(b.crates.length).filter(Boolean).map(k => `<div class="crate gone" role="img" aria-label="Place vide, étiquette ${G[k].nom}"><span class="stk" style="--a:-4deg">${icon(k)}<small>${G[k].nom}</small></span></div>`).join('');
    const reads = Object.keys(b.read).map(t => {
      const v = b.read[t], d = (b.att && b.att[t]) || CB.attendu(b, t), k = CB.TRAITS[t], pres = b.ouiNon && b.ouiNon[t], ON = x => pres ? (x ? 'oui' : 'non') : x;
      return `<span class="read${CB.ecart(b, t) ? ' off' : ''}${fresh === 't' + t ? ' new' : ''}" role="img" aria-label="${TR[k].mot} : relevé ${v === null ? 'inconnu' : ON(v)}, étiquettes ${ON(d[0])}${d[1] > d[0] ? (pres ? ' ou ' : ' à ') + ON(d[1]) : ''}">${icon(k)}${v === null ? '?' : ON(v)}</span>`;
    }).join('');
    const done = b.searched != null ? (b.searched ? pl(b.searched, 'saisie') : 'En règle') + (b.piege ? ', piégé' : '') : b.passed ? `Payé ${b.bribe}` : '';
    const choix = quay && !done && R.searches > 0 && CB.aboard(b).length > 0;
    return `<div class="lane" style="--c:${COL[b.p]};--i:${i}">${mode === 'tresor' && !sel.some(x => x != null) ? `<button class="prise" data-a="prise" data-i="${i}" aria-label="${nom(b.p)} embarque le trésor"></button>` : ''}${mode === 'rumeur' && CB.auQuai(b) ? `<button class="prise" data-a="duo" data-i="${i}" aria-pressed="${duo.includes(i)}" aria-label="Bateau de ${nom(b.p)}"></button>` : ''}${choix ? `<button class="prise" data-a="cible" data-i="${i}" aria-pressed="${cible === i}" aria-label="Choisir le bateau de ${nom(b.p)}"></button>` : ''}<div class="in"><div class="boat${mode === 'tresor' ? sel[i] != null ? ' pris' : sel.some(x => x != null) ? '' : ' vise' : mode === 'rumeur' ? duo.includes(i) ? ' pris' : CB.auQuai(b) ? ' vise' : '' : choix ? cible === i ? ' pris' : cible == null ? ' vise' : '' : ''}"><div class="deck">${crates}</div><div class="hull${!all && !done && Object.keys(b.read).length + (b.combo ? 1.5 : 0) + (b.chat ? 1 : 0) > 2 ? ' serre' : ''}">${COQUE}<b>${nom(b.p)}</b>${!all && b.combo && !done ? `<span class="read combo${b.combo.off ? ' off' : ''}${fresh === 'combo' ? ' new' : ''}" role="img" aria-label="une caisse à la fois ${elle(CB.TRAITS[b.combo.t])} et ${elle(CB.TRAITS[b.combo.u])} : ${b.combo.v ? 'oui' : 'non'}">${icon(CB.TRAITS[b.combo.t])}${icon(CB.TRAITS[b.combo.u])}${b.combo.v ? '✓' : '✗'}</span>` : ''}${b.chat && !all && !done ? `<span class="read pass chat${fresh === 'chat' + i ? ' new' : ''}" role="img" aria-label="un chat à bord, le chien ne dira rien">${icon('chat')}</span>` : ''}${b.passager && (all || b.searched != null) ? `<span class="read pass" role="img" aria-label="passager clandestin, ${CB.PASSAGE} écus">${icon('passager')}${CB.PASSAGE * b.passager}</span>` : ''}${all ? '' : done ? `<span class="fait">${done}</span>` : reads}</div></div>${all ? `<div class="log"><div class="stamp${b.searched ? ' ko' : ''}">${done || (CB.contraCount(b) ? 'Ni vu ni connu' : 'Sans fraude')}</div><b class="gain">${sgn(R.delta[b.p])}</b></div>` : ''}</div></div>`;
  }).join('')}</div>`;
}
function draw(keep) {
  if (phare && (!S.g || S.g.phase !== 'sea' || Date.now() >= phare)) phare = 0;
  const g = S.g, ph = g ? g.phase : 'setup', y = keep && $('.page,.sea') ? $('.page,.sea').scrollTop : 0;
  const [light, html] = V[ph](g); document.body.dataset.light = light; app.innerHTML = html; fresh = '';
  const p = $('.page,.sea'); if (p) p.scrollTop = y;
  clearInterval(ticking);
  if (phare) { const f = () => { const s = Math.ceil((phare - Date.now()) / 1000), c = $('#eclair'); if (s <= 0) { phare = 0; return draw(1); } if (c) c.textContent = s; }; ticking = setInterval(f, 100); f(); }
  if (ph === 'quay' && g.until) { const f = () => { const c = $('#clock'); if (!c) return; const s = Math.ceil((g.until - Date.now()) / 1000); c.textContent = s > 0 ? `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}` : 'Tranche !'; c.classList.toggle('late', s <= 15); }; f(); ticking = setInterval(f, 500); }
  save();
}
const show = html => { dlg.className = ''; dlg.innerHTML = `<div class="stack">${html}</div>`; if (!dlg.open) dlg.showModal(); };
// Ces événements agissent dès leur arrivée : personne n'a le temps de lire l'étiquette que la mouette emporte
const PASSAGER = () => `Il est monté à bord d’un bateau, mais personne ne sait lequel. Sans fouille, il paie ${ecus(CB.PASSAGE)} au bateau. En cas de fouille, c’est la douane qui les touche.`;
function arrive() {
  const R = S.g.R, e = R.events[R.ev]; if (!e || e.done || !['tempete', 'mouette', 'passager', 'maree', 'chat', 'piege'].includes(e.type)) return;
  e.done = true; SFX[e.type]();
  if (e.type === 'passager') { CB.passager(R, R0); e.msg = PASSAGER(); return; }
  if (e.type === 'chat') { const i = CB.chat(R, R0); fresh = 'chat' + i; e.msg = `Miaou ! Un chat se cachait sur le bateau de ${nom(R.boats[i].p)}. Il distrait le chien, qui ne pourra rien dire de ce bateau.`; return; }
  if (e.type === 'piege') { e.msg = CB.piege(R, R0) ? `Il s’est accroché à une caisse, mais personne ne sait laquelle. Si la douane l’ouvre, elle paie ${ecus(S.g.cfg.erreur)} au bateau.` : 'Il ne trouve aucune caisse où s’accrocher.'; return; }
  if (e.type === 'maree') { const k = CB.maree(S.g.cfg, R, R0); e.msg = `${G[k].nom} : une caisse se vend ${ecus(2 * CB.prix(S.g.cfg, k))} au lieu de ${CB.prix(S.g.cfg, k)} cette manche. Quelqu’un en a peut-être à bord.`; return; }
  if (e.type === 'tempete') { const m = CB.tempete(R, R0); e.msg = m ? `${nom(R.boats[m.i].p)} perd une caisse, tombée à la mer. Contenu révélé au bilan.` : 'Rien ne tombe : chaque bateau garde toujours sa dernière caisse.'; return; }
  const m = CB.mouette(R, R0);
  e.msg = m ? `Elle a arraché une étiquette chez ${nom(R.boats[m.i].p)}. On ne sait plus ce qui était déclaré sur cette caisse.` : 'Elle ne trouve aucune étiquette à arracher.';
}
function startRound() { const g = S.g; g.R = CB.newRound(g.cfg, g.names.length, (g.first + g.round) % g.names.length, R0); g.b = 0; g.phase = 'intro'; }
function drawLoupe() {
  show(`<h2>La loupe</h2><p>Choisis deux traits. Chaque bateau dira s’il a une caisse qui réunit les deux.</p><div class="seg deux">${CB.TRAITS.map((t, i) => `<button data-a="trait" data-i="${i}" aria-pressed="${duo.includes(i)}">${badge(t)}${PW[t].mot[0].toUpperCase() + PW[t].mot.slice(1)}</button>`).join('')}</div><button class="cta" data-a="loupe" ${duo.length === 2 ? '' : 'disabled'}>Regarder</button><button class="cta alt" data-a="close">Annuler</button>`);
}
let bribe = { i: 0, v: 1, max: 1 };
const drawBribe = () => show(`<h2>Pot-de-vin</h2><p>${nom(S.g.R.boats[bribe.i].p)} paie la douane et passe sans fouille. Les autres promesses n’engagent personne.</p><div class="step"><button data-a="less" aria-label="Moins">−</button><span aria-live="polite">${bribe.v}</span><button data-a="more" aria-label="Plus">+</button></div><button class="cta" data-a="payok">Accepter ${ecus(bribe.v)}</button><button class="cta alt" data-a="close">Refuser</button>`);

/* ---------- actions ---------- */
const A = {
  add() { S.names.push(''); draw(1); }, del(i) { S.names.splice(i, 1); draw(1); }, tours(i) { S.tours = +i; draw(1); },
  caisses(i) { S.caisses = +i; draw(1); },
  evts(i) { S.evts = +i; draw(1); },
  pouv(i) { S.pouv = +i; draw(1); }, chrono(i) { S.chrono = +i; draw(1); },
  defaut() { S.cfg = {}; S.preset = 'reco'; S.evts = S.pouv = S.caisses = S.chrono = null; S.tours = 0; draw(1); },
  variante(k) { const c = regles(); perso(k === 'pots' ? { pots: !c.pots } : { main: c.main === 'libre' ? 'pioche' : 'libre' }); },
  choisir(k) { feuille = k; drawChoix(''); dlg.scrollTop = 0; },
  tout(k) { perso(k === 'objets' ? { objets: CB.PLUS.slice(), contra: CB.CONTRA.slice() } : { [k]: CB[k === 'mer' ? 'MER' : 'DOUANE'].slice() }); drawChoix(''); },
  rien(k) { perso(k === 'objets' ? { objets: [], contra: CB.CONTRA.slice() } : { [k]: [] }); drawChoix(''); },
  bascule(k) {
    const c = regles(), champ = feuille === 'objets' ? CB.CONTRA.includes(k) ? 'contra' : 'objets' : feuille, on = c[champ].includes(k);
    if (feuille === 'objets' && on && !G[k].legal && CB.goods(c).filter(x => !G[x].legal).length <= MINI) return drawChoix(k);
    perso({ [champ]: on ? c[champ].filter(x => x !== k) : c[champ].concat(k) }); drawChoix('');
  },
  start() {
    const names = S.names.map((x, i) => x.trim() || `Joueur ${i + 1}`), cfg = regles();
    S.g = { names, cfg, scores: names.map(() => cfg.bourse), chrono: temps(S), round: 0, rounds: names.length * (S.tours || (names.length === 3 ? 2 : 1)), first: Math.floor(R0() * names.length) };
    startRound(); wake(); draw();
  },
  cible(i) { cible = cible === +i ? null : +i; draw(1); },
  go(p) { const g = S.g; g.phase = p; sel = []; cible = null; if (p === 'quay') g.until = temps(g) ? Date.now() + temps(g) * 1000 : 0; if (p === 'sea') arrive(); draw(); },
  open() { L = { goods: [], decl: [] }; const b = S.g.R.boats[S.g.b]; if (!b.hand.length) CB.deal(S.g.cfg, S.g.R, b, R0); S.g.phase = 'load'; draw(); },
  load(i) { const h = +i, j = trou(L.goods, S.g.cfg.caisses); if (j < 0) return; L.goods[j] = { g: S.g.R.boats[S.g.b].hand[h], h }; fresh = 'cale' + j; L.decl = []; draw(1); }, unload(i) { L.goods[+i] = null; /* les autres caisses gardent leur numéro */ L.decl = []; draw(1); },
  // Chaque étiquette reste sur la caisse du même numéro : en retirer une laisse un trou, que la suivante remplit
  decl(k) { const i = trou(L.decl, S.g.cfg.caisses); if (i >= 0) L.decl[i] = k; draw(1); }, undecl(i) { L.decl[+i] = null; draw(1); },
  seal() { const g = S.g; CB.load(g.R.boats[g.b], L.goods.map(x => x.g), L.decl); L = { goods: [], decl: [] }; g.b++; g.phase = 'pass'; draw(); },
  crate(i, j) { i = +i; j = +j; if (sel[i] === j) sel[i] = null; else { if (S.g.phase === 'quay') sel = []; sel[i] = j; } draw(1); },
  play() {
    const R = S.g.R, e = R.events[R.ev]; if (e.done) return;
    SFX[e.type]();
    if (e.type === 'phare') { e.done = true; e.msg = `C’est éteint, ${nom(R.officer)} peut regarder. Au quai, chacun pourra dénoncer, mentir ou se taire.`; phare = Date.now() + ECLAIR * 1000; return draw(); }
    if (e.type === 'pirates') { const n = sel.filter(x => x != null).length; CB.pirates(R, R.boats.map((b, i) => sel[i] == null ? null : sel[i])); e.msg = n ? `${pl(n, 'caisse volée', 'caisses volées')}. Contenu révélé au bilan.` : 'Rien à voler : ils laissent toujours la dernière caisse.'; }
    else if (e.type === 'tresor') { const i = sel.findIndex(x => x != null), b = R.boats[i]; if (!b) return; CB.tresor(S.g.cfg, R, b, R0); fresh = i + '-' + (b.crates.length - 1); e.msg = `${nom(b.p)} embarque la caisse. Légale ou interdite, personne ne le sait.`; }
    else { CB.troc(R, R.boats.map((b, i) => sel[i] == null ? null : sel[i])); e.msg = 'C’est échangé. La caisse reçue porte l’étiquette de celle donnée.'; }
    e.done = true; sel = []; draw();
  },
  powers() {
    const g = S.g, R = g.R;
    show(`<h2>Pouvoirs</h2><p>${nom(R.officer)}, il t’en reste ${R.powers}. Chacun sert une fois par manche.</p><div class="pws">${CB.pouvoirs(g.cfg, R.boats.length).map(k => `<button data-a="power" data-i="${k}" ${R.used.includes(k) || (k === 'rumeur' && R.boats.filter(CB.auQuai).length < 2) ? 'disabled' : ''}>${iconP(k)}<span><b>${PW[k].ev}</b>${R.used.includes(k) ? 'Déjà utilisé.' : PW[k].txt}</span></button>`).join('')}</div><button class="cta alt" data-a="close">Garder pour plus tard</button>`);
  },
  power(k) {
    const g = S.g, R = g.R; dlg.close();
    duo = [];
    if (k === 'rumeur' || CB.TRAITS.includes(k)) { R.pick = k; cible = null; return draw(1); }
    if (k === 'loupe') return drawLoupe();
    const v = CB.power(g.cfg, R, k, R0); if (v === null) return; SFX[k]();
    if (k === 'encre') { if (v) fresh = v.i + '-' + v.j; R.note = v ? `Une étiquette de ${nom(R.boats[v.i].p)} est fausse : elle est barrée. Reste à savoir si la caisse est interdite.` : '« Toutes les étiquettes à quai disent vrai. »'; }
    else if (k === 'lettre') R.note = v ? `« Il y a ${pl(v, 'caisse interdite', 'caisses interdites')} à quai. »` : '« Ce soir, tout le monde à quai est honnête. »';
    draw(1);
  },
  // Annuler : d'abord le bateau touché, puis le pouvoir
  nopick() { const R = S.g.R; if (R.pick === 'rumeur' || !duo.length) R.pick = ''; duo = []; draw(1); },
  compter() {
    const g = S.g, R = g.R, k = R.pick, t = CB.TRAITS.indexOf(k), b = duo.length ? R.boats[duo[0]] : null; if (t < 0 || CB.power(g.cfg, R, k, b) === null) return;
    SFX[k](); R.pick = ''; duo = []; fresh = 't' + t;
    if (!b) R.note = `Des caisses ${elles(k)} à bord ? Chaque coque répond oui ou non. En jaune : ne colle pas aux étiquettes.` + (R.boats.some(x => x.read[t] === null) ? ' « ? » : un chat distrait le chien.' : '');
    else { const v = b.read[t]; R.note = v === null ? `Un chat distrait le chien. Impossible de compter chez ${nom(b.p)}.` : `${nom(b.p)} a ${v ? pl(v, 'caisse ' + elles(k).slice(0, -1), 'caisses ' + elles(k)) : 'zéro caisse ' + elles(k).slice(0, -1)}. ${CB.ecart(b, t) ? 'Ça ne colle pas aux étiquettes !' : 'Ça colle aux étiquettes.'}`; }
    draw(1);
  },
  // Loupe : deux traits au choix, le troisième touché remplace le premier
  trait(i) { i = +i; duo = duo.includes(i) ? duo.filter(x => x !== i) : duo.concat(i).slice(-2); drawLoupe(); },
  loupe() {
    const g = S.g, R = g.R; if (duo.length < 2 || CB.power(g.cfg, R, 'loupe', ...duo) === null) return;
    const [t, u] = duo.map(i => elle(CB.TRAITS[i])); dlg.close(); duo = []; SFX.loupe(); fresh = 'combo';
    R.note = `Une même caisse à la fois ${t} et ${u} ? Chaque coque répond ✓ ou ✗. En jaune : ne colle pas aux étiquettes.`; draw(1);
  },
  // On touche deux bateaux pour la rumeur, un seul pour compter
  duo(i) { i = +i; duo = duo.includes(i) ? duo.filter(x => x !== i) : duo.concat(i).slice(S.g.R.pick === 'rumeur' ? -2 : -1); draw(1); },
  rumeur() {
    const g = S.g, R = g.R; if (duo.length < 2) return; const [a, b] = duo.map(i => R.boats[i]), v = CB.power(g.cfg, R, 'rumeur', a, b); if (v === null) return;
    const [x, y] = v < 0 ? [b, a] : [a, b]; SFX.rumeur(); R.pick = ''; duo = [];
    R.note = v ? `« ${nom(x.p)} cache plus de caisses interdites que ${nom(y.p)}. »` : `« ${nom(x.p)} et ${nom(y.p)} en cachent autant l’un que l’autre. »`; draw(1);
  },
  next() { S.g.R.ev++; sel = []; arrive(); draw(); },
  prise(i) { if (sel.some(x => x != null)) return; sel = []; sel[+i] = 0; draw(1); }, // le premier toucher bloque les autres bateaux
  eteindre() { phare = 0; draw(1); },
  lache() { sel = []; draw(1); },
  laisse() { const R = S.g.R, e = R.events[R.ev]; e.msg = 'Personne n’en veut. La caisse dérive au loin.'; e.done = true; sel = []; draw(); },
  bribe(i) { const g = S.g, p = g.R.boats[i].p; bribe = { i: +i, max: g.scores[p] + g.R.delta[p] }; bribe.v = Math.min(3, bribe.max); drawBribe(); },
  less() { bribe.v = Math.max(1, bribe.v - 1); drawBribe(); }, more() { bribe.v = Math.min(bribe.max, bribe.v + 1); drawBribe(); },
  payok() { CB.acceptBribe(S.g.R, S.g.R.boats[bribe.i], bribe.v); dlg.close(); SFX.coin(); draw(1); },
  search(i) { show(`<h2>Fouiller ${nom(S.g.R.boats[i].p)} ?</h2><p>Toutes les caisses seront ouvertes. Dernière chance de négocier.</p><button class="cta" data-a="searchok" data-i="${i}">Ouvrir les caisses</button><button class="cta alt" data-a="close">Pas encore</button>`); },
  searchok(i) { const g = S.g, n = CB.search(g.cfg, g.R, g.R.boats[i]); cible = null; dlg.close(); fresh = 'b' + i; draw(1); const nb = g.R.boats[i].crates.length; for (let k = 0; k < nb; k++) setTimeout(SFX.tap, k * 350); setTimeout(n ? SFX.bad : SFX.ok, 150 + nb * 350); },
  finish() { const g = S.g; if (g.phase !== 'quay') return; CB.settle(g.cfg, g.R); g.R.delta.forEach((d, i) => g.scores[i] += d); noter(g); g.phase = 'count'; fresh = 'all'; SFX.coin(); draw(); },
  nextround() { const g = S.g; if (++g.round >= g.rounds) { g.phase = 'end'; SFX.coin(); } else startRound(); draw(); },
  again() { A.start(); }, quit() { S.g = null; if (dlg.open) dlg.close(); draw(); }, close() { dlg.close(); },
  menu() { show(`<h2>Menu</h2><button class="cta" data-a="close">Reprendre</button><button class="cta alt" data-a="son">${S.son ? 'Couper le son' : 'Remettre le son'}</button><button class="cta alt" data-a="quit">Arrêter la partie</button>`); },
  son() { S.son = !S.son; save(); A.menu(); },
  rules() {
    const g = S.g, c = g ? g.cfg : regles(), n = (g ? g.names : S.names).length, L = CB.goods(c), t = temps(g || S), f = c.fouilles || (n > 5 ? 2 : 1), mer = c.evenements ? poolMer(c) : [], pv = c.pouvoirs ? CB.pouvoirs(c, n - 1) : [];
    // exemple : une vraie caisse interdite de cette partie, sous une étiquette qui ne partage pas tous ses traits
    const ko = L.includes('rhum') ? 'rhum' : L.find(k => !G[k].legal), faux = 'fromage', tr = k => CB.TRAITS.filter((x, i) => G[k].t[i]).map(x => `<span>${badge(x)}${TR[x].mot}</span>`).join('');
    const caisse = (k, d, bad) => `<div class="crate open${bad ? ' bad' : ''}">${icon(k)}${d ? `<span class="stk" style="--a:4deg">${icon(d)}</span>` : ''}</div>`;
    const liste = (T, ic, nom, dit) => `<ul class="pv">${T.map(k => `<li>${ic(k)}<span><b>${nom(k)}</b>${dit(k)}</span></li>`).join('')}</ul>`;
    const piegeux = L.some(k => G[k].legal && CB.count([k]).reduce((x, y) => x + y) > 1);
    show(`<nav class="onglets" aria-label="Parties des règles">${[['nuit', 'Nuit'], ['mer', 'Mer'], ['quai', 'Quai'], ['objets', 'Objets']].map(([i, x]) => `<button data-a="saut" data-i="${i}">${x}</button>`).join('')}</nav>
      <section class="phase nuit" id="r-nuit"><h2>La nuit, on charge</h2>
        <p>Chacun son tour, on charge ${pl(c.caisses, 'caisse')} en secret${c.main === 'libre' ? ' avec ce qu’on veut' : `, parmi ${Math.max(4, 2 * c.caisses)} marchandises piochées`}, puis on colle ${c.caisses > 1 ? 'une étiquette sur chacune' : 'une étiquette dessus'}. L’étiquette annonce toujours une marchandise légale, vraie ou fausse.</p>
        <div class="exemple">${caisse(ko, faux, 1)}<dl><div><dt>Dans la caisse : ${G[ko].nom.toLowerCase()}</dt><dd>${tr(ko)}</dd></div><div><dt>Sur l’étiquette : ${G[faux].nom.toLowerCase()}</dt><dd>${tr(faux)}</dd></div></dl></div>
        <p>Les traits trahissent les mensonges : une marchandise interdite en a souvent un de trop.${piegeux ? ' Mais quelques objets légaux en ont aussi deux ou trois.' : ''}</p></section>
      <section class="phase aube" id="r-mer"><h2>À l’aube, on prend la mer</h2>
        ${mer.length ? `<p>Pose le téléphone au milieu. ${c.evenements > 1 ? `${c.evenements} événements arrivent` : 'Un événement arrive'} au hasard${mer.length > 1 ? ' parmi ceux-ci' : ''}.</p>${liste(mer, k => icon(k), k => AC[k].ev, k => DIT_MER[k])}` : '<p>La mer est calme : il n’y a aucun événement dans cette partie.</p>'}</section>
      <section class="phase jour" id="r-quai"><h2>Le jour, la douane fouille</h2>
        <p>La douane interroge${c.pots ? ', négocie des pots-de-vin' : ''} et fouille ${f > 1 ? `jusqu’à ${f} bateaux` : 'un seul bateau'}. ${t ? `Elle a ${t < 60 ? t + ' secondes' : pl(t / 60, 'minute')}.` : 'Elle prend le temps qu’elle veut.'}</p>
        <div class="issues"><div class="bad">${caisse(ko, faux, 1)}<h3>De l’interdit</h3><p>Par caisse saisie, le bateau paie <b>${c.amende}</b> à la douane, qui touche aussi <b>${c.prime}</b> de prime.</p></div><div>${caisse(faux, faux)}<h3>Tout est légal</h3><p>La douane s’est trompée : elle paie <b>${c.erreur}</b> au bateau.</p></div></div>
        <p>Mentir sur une marchandise légale n’est pas puni. C’est même un bon piège pour la douane.</p>
        <p>Ensuite, chaque bateau vend les caisses qui lui restent. À la fin de la partie, la plus grosse bourse gagne.</p>
        ${pv.length ? `<h3>Les pouvoirs de la douane</h3><p>Elle peut en utiliser ${c.pouvoirs}, quand elle veut. Les réponses sont toujours vraies.</p>${liste(pv, k => iconP(k), k => PW[k].ev, k => PW[k].txt)}` : ''}</section>
      <section class="phase objets" id="r-objets"><h2>Les marchandises</h2>
        <div class="leg">${CB.TRAITS.map(x => `<span>${badge(x)}${TR[x].mot}</span>`).join('')}<span><i class="sou">2</i>prix de vente</span></div>
        ${[true, false].map(ok => `<h3 class="tri${ok ? '' : ' ko'}">${ok ? 'Légal' : 'Interdit'}</h3><div class="kit">${L.filter(k => !!G[k].legal === ok).map(k => card(k, { prix: CB.prix(c, k) })).join('')}</div>`).join('')}
        <p>Le sel, le fromage, les poules et la vaisselle existent en plusieurs exemplaires. Tout le reste est unique : une fois embarqué, plus personne ne peut le prendre.</p></section>
      <div class="bas"><button class="cta" data-a="close">Compris</button></div>`);
    dlg.className = 'regles'; dlg.scrollTop = 0; onglet();
    const ici = g && { sea: 'mer', quay: 'quai' }[g.phase]; if (ici) { A.saut(ici, true); onglet(); } // en cours de partie, on ouvre au bon moment
  },
  saut(i, net) { dlg.querySelector('#r-' + i).scrollIntoView({ behavior: net === true || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); },
};
// Règles : l'onglet suit la lecture
function onglet() {
  if (!dlg.classList.contains('regles')) return;
  const T = [...dlg.querySelectorAll('.phase')], bas = dlg.scrollTop + dlg.clientHeight >= dlg.scrollHeight - 4, k = bas ? T.length - 1 : Math.max(0, T.findLastIndex(e => e.offsetTop <= dlg.scrollTop + 130));
  dlg.querySelectorAll('.onglets button').forEach((b, i) => i === k ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'));
}
dlg.addEventListener('scroll', onglet, { passive: true });
// Trésor : on compte le contact du doigt, pas son relâchement, et même si plusieurs mains touchent l'écran
document.addEventListener('pointerdown', e => { const b = e.target.closest('.prise[data-a=prise]'); if (b) { e.preventDefault(); SFX.tap(); A.prise(b.dataset.i); } });
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || b.disabled || (b.dataset.a === 'prise' && e.detail)) return; if (['load', 'decl', 'unload', 'undecl', 'crate', 'less', 'more', 'bascule', 'variante'].includes(b.dataset.a)) SFX.tap(); A[b.dataset.a](b.dataset.i, b.dataset.j); });
document.addEventListener('input', e => { if (e.target.dataset.n != null) { S.names[e.target.dataset.n] = e.target.value; save(); } });
if ('serviceWorker' in navigator && !['localhost', '127.0.0.1'].includes(location.hostname)) navigator.serviceWorker.register('sw.js');
if (S.g) S.g.R.events.forEach(e => { if (e.type === 'passager' && e.done) e.msg = PASSAGER(); }); // d'anciennes parties nommaient le bateau
if (S.g && S.g.phase === 'sea') arrive(); // un événement devenu automatique peut attendre dans une partie enregistrée
wake(); draw();
