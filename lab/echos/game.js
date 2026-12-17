import { ATTRS, DEPTHS, DIVERS, ITEMS, CONDS, SPECIES, PINGS, INTRO, MISSIONS, STARTS, SOLO_AIR, SCENES, ENTRIES, PARA } from './data.js?v=1';
import { sceneArt } from './art.js?v=1';

const KEY = 'echos-save-v1';
const app = document.getElementById('app');
let S = null;      // persisted game state
let chain = [];    // story blocks of the current action (not persisted)

// ---------- storage ----------
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const wipe = () => { try { localStorage.removeItem(KEY); } catch {} };

// ---------- helpers ----------
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const cur = () => S.players[S.cur];
const active = () => S.players.filter(p => !p.out);
const diver = p => DIVERS.find(d => d.id === p.id);

function check(conds = [], p = cur()) {
  return conds.every(c => {
    const neg = c[0] === '!', t = neg ? c.slice(1) : c;
    let ok;
    if (t.startsWith('docs>=')) ok = S.docs.length >= +t.slice(6);
    else {
      const [k, v] = t.split(':');
      ok = k === 'item' ? p.items.includes(v)
        : k === 'flag' ? S.flags.includes(v)
        : k === 'pflag' ? p.pflags.includes(v)
        : k === 'doc' ? S.docs.includes(v)
        : k === 'cond' ? p.conds.includes(v)
        : k === 'mission' ? S.mission === v
        : k === 'anyitem' ? v.split(',').some(i => p.items.includes(i))
        : false;
    }
    return neg ? !ok : ok;
  });
}

const cost = p => 1 + (SCENES[p.scene].depth >= 3 ? 1 : 0) + (p.conds.includes('froid') ? 1 : 0);

// ---------- setup ----------
function newGame(ids, mission) {
  const starts = shuffle(STARTS), solo = ids.length === 1;
  const m = mission === 'rand' ? shuffle(Object.keys(MISSIONS))[0] : mission;
  S = {
    mission: m, round: 1, maxRounds: MISSIONS[m].rounds[ids.length - 1], cur: 0, phase: 'brief',
    flags: [], docs: [], pings: {}, journal: [], over: null,
    players: ids.map((id, i) => {
      const d = DIVERS.find(x => x.id === id), max = d.air + (solo ? SOLO_AIR : 0);
      return { id, name: d.name, a: d.a, air: max, maxAir: max, items: [...d.items], conds: [], pflags: [], scene: starts[i], out: false, fusee: false };
    }),
  };
  save();
  render();
}

// ---------- effects ----------
function applyFx(fx = {}, p = cur()) {
  const chips = [], after = [];
  if (fx.air) {
    const before = p.air;
    p.air = Math.min(p.maxAir, p.air + fx.air);
    if (p.air !== before) chips.push([fx.air > 0 ? 'good' : 'bad', `${p.air - before > 0 ? '+' : ''}${p.air - before} air`]);
  }
  (fx.gain || []).forEach(i => { p.items.push(i); chips.push(['good', `+ ${ITEMS[i].n}`]); });
  (fx.lose || []).forEach(i => { const k = p.items.indexOf(i); if (k >= 0) { p.items.splice(k, 1); chips.push(['', `− ${ITEMS[i].n}`]); } });
  (fx.cond || []).forEach(c => {
    const on = c[0] === '+', id = c.slice(1), has = p.conds.includes(id);
    if (on && !has) { p.conds.push(id); chips.push(['bad', CONDS[id].n]); }
    if (!on && has) { p.conds = p.conds.filter(x => x !== id); chips.push(['good', `Plus ${CONDS[id].n.toLowerCase()}`]); }
  });
  (fx.flag || []).forEach(f => S.flags.includes(f) || S.flags.push(f));
  (fx.pflag || []).forEach(f => p.pflags.includes(f) || p.pflags.push(f));
  if (fx.doc && !S.docs.includes(fx.doc)) {
    S.docs.push(fx.doc);
    chips.push(['doc', `Espèce : ${SPECIES[fx.doc]} (${S.docs.length})`]);
    if (p.id === 'maia') { p.air = Math.min(p.maxAir, p.air + 1); chips.push(['good', '+1 air (biologiste)']); }
  }
  if (fx.deposit) {
    ['antenne', 'boitier', 'batterie'].forEach(i => {
      const k = p.items.indexOf(i);
      if (k >= 0) { p.items.splice(k, 1); S.flags.push('pose_' + i); chips.push(['good', `Sur l’établi : ${ITEMS[i].n}`]); }
    });
  }
  let go = fx.go;
  if (fx.goAny) go = shuffle(fx.goAny.filter(s => s !== p.scene))[0];
  if (go) { p.scene = go; after.push({ kind: 'arrive', scene: go }); }
  if (fx.win) S.over = { win: true };
  if (fx.special === 'cloche') {
    const missing = active().filter(x => x.scene !== 'S06').length;
    if (!missing) S.over = { win: true };
    else after.push({ kind: 'note', t: `Il manque ${missing === 1 ? 'quelqu’un' : missing + ' plongeurs'}. Tu ne partiras pas sans les autres : tu ressors attendre au pied du portique.` });
  }
  return { chips, after };
}

function checkAir(p = cur()) {
  if (p.air <= 0 && !p.out) {
    p.out = true; p.air = 0;
    chain.push({ kind: 'note', bad: true, t: 'Ta vue se rétrécit. Le détendeur ne donne plus rien. Ton gilet se gonfle tout seul et t’arrache vers la surface. Pour toi, l’expédition est finie.' });
    if (!active().length) S.over = { win: false, why: 'Plus personne ne respire au fond.' };
  }
}

// ---------- actions ----------
function choose(c) {
  const p = cur();
  p.air -= cost(p);
  S.phase = 'story';
  chain = [];
  S.journal.push({ r: S.round, who: p.name, t: c.t });
  if (c.go) {
    p.scene = c.go;
    chain.push({ kind: 'arrive', scene: c.go });
  } else if (c.wait) {
    chain.push({ kind: 'note', t: 'Tu restes immobile, à écouter ta propre respiration.' });
  } else {
    openEntry(c.to, false);
  }
  checkAir(p);
  save();
  render();
}

function openEntry(key, rerender = true) {
  const e = ENTRIES[key], p = cur();
  const block = { kind: 'entry', key, t: e.t };
  chain.push(block);
  S.journal.push({ r: S.round, who: p.name, t: e.t });
  if (e.test) {
    const dice = Math.max(1, p.a[e.test.a] - (p.conds.includes('blesse') ? 1 : 0));
    block.test = { ...e.test, dice, auto: e.test.a === 'oeil' && p.fusee };
  } else {
    const { chips, after } = applyFx(e.fx, p);
    block.chips = chips;
    if (e.then) block.then = e.then.filter(c => check(c.if, p));
    chain.push(...after);
  }
  checkAir(p);
  if (rerender) { save(); render(); }
}

function roll(block) {
  const t = block.test, p = cur();
  let ok;
  if (t.auto) { p.fusee = false; t.result = { dice: [], ok: ok = true, fusee: true }; }
  else {
    const dice = Array.from({ length: t.dice }, () => 1 + Math.floor(Math.random() * 6));
    ok = dice.filter(d => d >= 4).length >= t.n;
    t.result = { dice, ok };
  }
  openEntry(ok ? t.ok : t.ko);
}

function useItem(i) {
  const p = cur(), k = p.items.indexOf(i);
  if (k < 0) return;
  if (i === 'bouteille') { p.items.splice(k, 1); p.air = Math.min(p.maxAir, p.air + 6); }
  if (i === 'trousse' && p.conds.includes('blesse')) { p.items.splice(k, 1); p.conds = p.conds.filter(c => c !== 'blesse'); }
  if (i === 'fusee' && !p.fusee) { p.items.splice(k, 1); p.fusee = true; }
  save(); render();
}

function give(to, what) {
  const p = cur(), q = S.players.find(x => x.id === to);
  if (what === 'air') { if (p.air <= 2) return; p.air -= 2; q.air = Math.min(q.maxAir, q.air + 2); }
  else { const k = p.items.indexOf(what); if (k < 0) return; p.items.splice(k, 1); q.items.push(what); }
  save(); render();
}

function ping(sym) {
  const p = cur();
  if (sym != null) S.pings[p.id] = { s: sym, depth: SCENES[p.scene].depth, r: S.round };
  nextPlayer();
}

function nextPlayer() {
  chain = [];
  if (S.over) return render();
  const n = S.players.length;
  let i = S.cur;
  for (let k = 0; k < n; k++) {
    i = (i + 1) % n;
    if (i === 0) S.round++;
    if (!S.players[i].out) break;
  }
  S.cur = i;
  if (S.round > S.maxRounds) S.over = { win: false, why: 'Les heures sont écoulées. Là-haut, les secours ont levé le camp.' };
  S.phase = active().length === 1 ? 'act' : 'pass';
  save(); render();
}

// ---------- views ----------
const depthLabel = d => `${DEPTHS[d].name} · ${DEPTHS[d].m}`;

function sceneCard(id, p) {
  const sc = SCENES[id];
  const extra = (sc.extra || []).filter(x => check(x.if, p)).map(x => `<p class="extra">${esc(x.t)}</p>`).join('');
  return `<article class="card d${sc.depth}"><div class="art">${sceneArt(sc, id)}</div>
    <div class="card-body"><div class="depth">${depthLabel(sc.depth)}</div><h2>${esc(sc.name)}</h2>
    <p>${esc(sc.t)}</p>${extra}</div></article>`;
}

function progress() {
  if (S.mission === 'M1') {
    const got = ['antenne', 'boitier', 'batterie'].map(i => {
      const placed = S.flags.includes('pose_' + i), carried = S.players.some(p => p.items.includes(i));
      return `<span class="piece ${placed ? 'on' : carried ? 'half' : ''}">${ITEMS[i].n.split(' ')[0]}</span>`;
    }).join('');
    return got;
  }
  if (S.mission === 'M2') return `Espèces photographiées : <b>${S.docs.length}</b> / ${MISSIONS.M2.docs}`;
  return `Cloche : <b>${S.flags.includes('cloche_on') ? 'alimentée' : 'sans courant'}</b>`;
}

function hud(p) {
  const pct = Math.max(0, p.air / p.maxAir * 100);
  const items = p.items.map(i => {
    const it = ITEMS[i], usable = it.use && S.phase === 'act' && !(i === 'trousse' && !p.conds.includes('blesse')) && !(i === 'fusee' && p.fusee);
    return `<button class="chip item ${usable ? 'usable' : ''}" ${usable ? `data-use="${i}"` : 'disabled'} title="${esc(it.d)}">${esc(it.n)}${usable ? ' ·&nbsp;utiliser' : ''}</button>`;
  }).join('');
  const conds = p.conds.map(c => `<span class="chip bad" title="${esc(CONDS[c].d)}">${CONDS[c].n} <small>${esc(CONDS[c].d)}</small></span>`).join('');
  const attrs = Object.entries(ATTRS).map(([k, n]) => `<span>${n} <b>${'●'.repeat(p.a[k])}</b></span>`).join('');
  return `<header class="hud">
    <div class="hud-top"><div><div class="who">${esc(p.name)} <small>${esc(diver(p).role)}</small></div><div class="attrs">${attrs}</div></div>
    <div class="clock">Heure <b>${S.round}</b>/${S.maxRounds}</div></div>
    <div class="air ${pct <= 25 ? 'low' : ''}"><div class="air-bar" style="width:${pct}%"></div><span>Air ${p.air} / ${p.maxAir}</span></div>
    <div class="chips">${conds}${p.fusee ? '<span class="chip good">Fusée allumée</span>' : ''}${items}</div>
    <div class="mission">${MISSIONS[S.mission].name} — ${progress()}</div>
  </header>`;
}

function echoes(p) {
  const rows = S.players.filter(q => q.id !== p.id && S.pings[q.id]).map(q => {
    const g = S.pings[q.id], pg = PINGS.find(x => x.s === g.s), ago = S.round - g.r;
    return `<li class="${q.out ? 'gone' : ''}"><span class="sym">${g.s}</span><b>${esc(q.name)}</b> ${esc(pg.t)}
      <small>${DEPTHS[g.depth].name}${ago ? ` · il y a ${ago} h` : ''}${q.out ? ' · signal perdu' : ''}</small></li>`;
  }).join('');
  const lost = S.players.filter(q => q.id !== p.id && q.out && !S.pings[q.id]).map(q => `<li class="gone"><span class="sym">×</span><b>${esc(q.name)}</b> <small>signal perdu</small></li>`).join('');
  if (!rows && !lost) return S.players.length > 1 ? `<section class="echoes empty">Sonar : aucun écho pour l’instant.</section>` : '';
  return `<section class="echoes"><h3>Échos reçus</h3><ul>${rows}${lost}</ul></section>`;
}

function together(p) {
  const here = active().filter(q => q.id !== p.id && q.scene === p.scene);
  if (!here.length) return '';
  return `<section class="together">${here.map(q => `<div class="mate"><p><b>${esc(q.name)}</b> est là. Sa lampe balaie la tienne. <small>Air ${q.air}/${q.maxAir}</small></p>
    <div class="row"><button class="btn small" data-give="${q.id}" data-what="air" ${p.air <= 2 ? 'disabled' : ''}>Donner 2 air</button>
    ${p.items.map(i => `<button class="btn small" data-give="${q.id}" data-what="${i}">Donner : ${esc(ITEMS[i].n)}</button>`).join('')}</div></div>`).join('')}</section>`;
}

const arrow = d => d === 'down' ? '↓' : d === 'up' ? '↑' : '→';

function viewAct() {
  const p = cur(), c = cost(p);
  const choices = SCENES[p.scene].choices.filter(x => check(x.if, p));
  return hud(p) + echoes(p) + sceneCard(p.scene, p) + together(p) +
    `<section class="choices"><h3>Que fais-tu ? <small>chaque action coûte ${c} air${c > 1 ? (p.conds.includes('froid') ? ' (profondeur, froid)' : ' (pression)') : ''}</small></h3>
    ${p.air <= c ? '<p class="warn">Ta prochaine action sera la dernière : il ne te reste presque plus d’air.</p>' : ''}
    ${choices.map((x, i) => `<button class="choice ${x.go ? 'move' : ''}" data-choice="${i}"><span class="ico">${x.go || x.dir ? arrow(x.dir) : '◆'}</span>${esc(x.t)}</button>`).join('')}
    <button class="choice wait" data-wait><span class="ico">…</span>Attendre ici</button></section>`;
}

function blockHtml(b, i) {
  if (b.kind === 'arrive') {
    return `<div class="block arrive"><div class="lbl">Tu arrives</div>${sceneCard(b.scene, cur())}</div>`;
  }
  if (b.kind === 'note') return `<div class="block note ${b.bad ? 'bad' : ''}"><p>${esc(b.t)}</p></div>`;
  let h = `<div class="block entry"><div class="para">§ ${PARA[b.key]}</div><p>${esc(b.t)}</p>`;
  if (b.test) {
    const t = b.test;
    h += `<div class="test"><div>Test de <b>${ATTRS[t.a]}</b> : ${t.n} réussite${t.n > 1 ? 's' : ''} (4+) avec ${t.dice} dé${t.dice > 1 ? 's' : ''}</div>`;
    if (t.result) {
      h += t.result.fusee ? `<div class="dice"><span class="die hit">✷</span> La fusée éclaire tout.</div>`
        : `<div class="dice">${t.result.dice.map(d => `<span class="die ${d >= 4 ? 'hit' : ''}">${d}</span>`).join('')}<b class="${t.result.ok ? 'ok' : 'ko'}">${t.result.ok ? 'Réussi' : 'Raté'}</b></div>`;
    } else h += `<button class="btn" data-roll="${i}">${t.auto ? 'Allumer la fusée' : 'Lancer les dés'}</button>`;
    h += '</div>';
  }
  if (b.chips?.length) h += `<div class="chips">${b.chips.map(([k, t]) => `<span class="chip ${k}">${esc(t)}</span>`).join('')}</div>`;
  if (b.then && b.chosen == null) h += `<div class="then">${b.then.map((c, k) => `<button class="choice" data-then="${i}:${k}"><span class="ico">◆</span>${esc(c.t)}</button>`).join('')}</div>`;
  return h + '</div>';
}

function viewStory() {
  const p = cur();
  const pending = chain.some(b => (b.test && !b.test.result) || (b.then && b.chosen == null));
  let end = '';
  if (!pending) {
    if (S.over) end = `<button class="btn primary" data-over>Continuer</button>`;
    else if (p.out) end = `<button class="btn primary" data-next>Passer la main</button>`;
    else end = `<button class="btn primary" data-sonar>Fin du tour</button>`;
  }
  return hud(p) + `<section class="story">${chain.map(blockHtml).join('')}</section>${end}`;
}

function viewSonar() {
  const p = cur();
  return hud(p) + `<section class="sonar"><h3>Sonar</h3><p>Tu peux émettre un seul écho. Les autres recevront ton signal et ta zone de profondeur, rien de plus.</p>
    <div class="pings">${PINGS.map(g => `<button class="ping" data-ping="${g.s}"><span>${g.s}</span>${esc(g.t)}</button>`).join('')}</div>
    <button class="btn" data-ping="">Rester silencieux</button></section>`;
}

function viewPass() {
  const p = cur();
  return `<section class="pass"><div class="clock big">Heure ${S.round} / ${S.maxRounds}</div>
    <p>Passe l’appareil à</p><h1>${esc(p.name)}</h1><p class="muted">${esc(diver(p).role)}</p>
    <button class="btn primary" data-go>Je suis ${esc(p.name)}</button>
    <p class="muted small">Pendant ton tour, ne dis rien de ce que tu vois.</p>
    <button class="link" data-menu>Menu</button></section>`;
}

function viewBrief() {
  const m = MISSIONS[S.mission];
  return `<section class="brief"><div class="eyebrow">Mission</div><h1>${m.name}</h1><p class="lead">${esc(m.brief)}</p>
    <p class="intro">${esc(INTRO)}</p>
    <ul class="rules-short"><li>Chaque action coûte de l’air, et davantage sous 200 m.</li>
    <li>Vous avez <b>${S.maxRounds} heures</b>. Chaque plongeur joue une action par heure.</li>
    <li>Ne parlez pas de ce que vous voyez. Seul le sonar compte.</li>
    <li>Plus d’air : on est remonté d’office. Si plus personne ne respire au fond, c’est perdu.</li></ul>
    <button class="btn primary" data-start>Plonger</button></section>`;
}

function viewEnd() {
  const w = S.over.win, m = MISSIONS[S.mission];
  const docs = S.docs.map(d => `<li>${esc(SPECIES[d])}</li>`).join('') || '<li class="muted">aucune</li>';
  const log = S.journal.map(j => `<li><small>${j.r} h · ${esc(j.who)}</small> ${esc(j.t)}</li>`).join('');
  return `<section class="end ${w ? 'win' : 'lose'}"><div class="eyebrow">${m.name}</div><h1>${w ? 'Mission accomplie' : 'Échec'}</h1>
    <p class="lead">${w ? `Vous avez réussi en ${S.round} heure${S.round > 1 ? 's' : ''}.` : esc(S.over.why || '')}</p>
    <div class="cols"><div><h3>Espèces photographiées (${S.docs.length})</h3><ul>${docs}</ul></div>
    <div><h3>Plongeurs</h3><ul>${S.players.map(p => `<li>${esc(p.name)} : ${p.out ? 'remonté d’office' : `${p.air} air, ${esc(SCENES[p.scene].name)}`}</li>`).join('')}</ul></div></div>
    <details><summary>Le carnet de bord</summary><ol class="log">${log}</ol></details>
    <button class="btn primary" data-home>Nouvelle partie</button></section>`;
}

let sel = [], mis = 'M1';
function viewSetup() {
  return `<section class="setup"><h1>Équipe</h1><p class="muted">Choisis de 1 à 4 plongeurs, dans l’ordre du tour.</p>
    <div class="divers">${DIVERS.map(d => {
      const k = sel.indexOf(d.id);
      return `<button class="diver ${k >= 0 ? 'on' : ''}" data-diver="${d.id}">${k >= 0 ? `<span class="ord">${k + 1}</span>` : ''}
        <b>${d.name}</b><small>${d.role}</small>
        <span class="attrs">${Object.entries(ATTRS).map(([a, n]) => `<span>${n} <b>${'●'.repeat(d.a[a])}</b></span>`).join('')}</span>
        <span class="perk">${esc(d.perk)}</span></button>`;
    }).join('')}</div>
    <h1>Mission</h1><div class="missions">${[...Object.entries(MISSIONS), ['rand', { name: 'Au hasard', brief: 'Vous la découvrirez au moment de plonger.' }]].map(([k, m]) =>
      `<button class="mis ${mis === k ? 'on' : ''}" data-mis="${k}"><b>${m.name}</b><small>${esc(m.brief)}</small></button>`).join('')}</div>
    ${sel.length === 1 ? `<p class="muted small">En solo, ton plongeur part avec ${SOLO_AIR} air de plus et la partie dure plus longtemps.</p>` : ''}
    <div class="row"><button class="btn" data-home>Retour</button><button class="btn primary" data-new ${sel.length ? '' : 'disabled'}>Continuer</button></div></section>`;
}

function viewTitle() {
  const saved = load();
  return `<section class="title"><div class="logo">${sceneArt(SCENES.S10, 'title')}</div>
    <h1>Échos</h1><p class="lead">Exploration sous-marine coopérative, de 1 à 4 plongeurs, sur un seul appareil.</p>
    <button class="btn primary" data-setup>Nouvelle partie</button>
    ${saved && !saved.over ? `<button class="btn" data-resume>Reprendre (${MISSIONS[saved.mission].name}, heure ${saved.round})</button>` : ''}
    <button class="btn" data-rules>Règles</button>
    <a class="btn" href="print.html">Version imprimable</a></section>`;
}

function viewRules() {
  return `<section class="rules"><h1>Règles</h1>
  <p>La station Thétis s’est effondrée. Chaque plongeur se réveille seul, quelque part au-dessus d’elle. Ensemble, mais chacun de son côté, vous devez accomplir une mission avant la fin du temps imparti.</p>
  <h3>Un tour</h3><p>À ton tour, tu choisis <b>une action</b> dans le lieu où tu te trouves : explorer, photographier, fouiller, ou partir vers un autre lieu. Chaque action coûte <b>1 air</b>, <b>2 air</b> dans la zone de minuit et les abysses, et <b>+1</b> si tu es transi. « Attendre ici » coûte aussi de l’air.</p>
  <p>Avant d’agir, tu peux utiliser tes objets (bouteille, trousse, fusée) et, si un coéquipier est dans le même lieu, lui donner 2 air ou un objet. C’est gratuit.</p>
  <h3>Les tests</h3><p>Certaines actions demandent un test de Souffle, d’Œil, de Main ou de Calme. Tu lances autant de dés que ton score (−1 si tu es blessé, minimum 1). Chaque 4, 5 ou 6 est une réussite.</p>
  <h3>Le sonar</h3><p>À la fin de ton tour, tu peux émettre un écho : un symbole parmi sept. Les autres le reçoivent avec ta zone de profondeur. <b>C’est votre seul moyen de communiquer</b> : pendant la partie, ne parlez pas de ce que vous voyez.</p>
  <h3>Fin de partie</h3><p>Vous gagnez dès que la mission est accomplie. Vous perdez si les heures sont écoulées, ou si plus personne ne respire au fond. Un plongeur à court d’air est remonté d’office et ne joue plus.</p>
  <button class="btn primary" data-home>Retour</button></section>`;
}

function render() {
  let h;
  if (!S) h = render.screen === 'setup' ? viewSetup() : render.screen === 'rules' ? viewRules() : viewTitle();
  else if (S.over && S.phase !== 'story') h = viewEnd();
  else h = { brief: viewBrief, pass: viewPass, act: viewAct, story: viewStory, sonar: viewSonar }[S.phase]();
  app.innerHTML = h;
  window.scrollTo(0, S && S.phase === 'story' ? document.body.scrollHeight : 0);
}

app.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  const d = b.dataset;
  if ('setup' in d) { S = null; sel = []; render.screen = 'setup'; render(); }
  else if ('rules' in d) { render.screen = 'rules'; render(); }
  else if ('home' in d || 'menu' in d) { if ('home' in d && S?.over) wipe(); S = null; render.screen = 'title'; render(); }
  else if ('resume' in d) { S = load(); if (S.phase === 'story') S.phase = 'sonar'; render(); }
  else if (d.diver) { const k = sel.indexOf(d.diver); k >= 0 ? sel.splice(k, 1) : sel.length < 4 && sel.push(d.diver); render(); }
  else if (d.mis) { mis = d.mis; render(); }
  else if ('new' in d) newGame(sel, mis);
  else if ('start' in d) { S.phase = S.players.length === 1 ? 'act' : 'pass'; save(); render(); }
  else if ('go' in d) { S.phase = 'act'; save(); render(); }
  else if (d.choice) choose(SCENES[cur().scene].choices.filter(x => check(x.if))[+d.choice]);
  else if ('wait' in d) choose({ t: 'Attendre', wait: true });
  else if (d.roll) roll(chain[+d.roll]);
  else if (d.then) { const [i, k] = d.then.split(':').map(Number); chain[i].chosen = k; openEntry(chain[i].then[k].to); }
  else if (d.use) useItem(d.use);
  else if (d.give) give(d.give, d.what);
  else if ('sonar' in d) { S.phase = 'sonar'; save(); render(); }
  else if (d.ping != null) ping(d.ping || null);
  else if ('next' in d) nextPlayer();
  else if ('over' in d) { S.phase = 'end'; save(); render(); }
});

render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
