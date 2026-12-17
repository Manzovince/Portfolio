// Printable edition: builds every sheet from data.js.
import { ATTRS, DEPTHS, DIVERS, ITEMS, CONDS, SPECIES, PINGS, INTRO, MISSIONS, STARTS, SOLO_AIR, SCENES, ENTRIES, PARA, LIEU, FLAGS, PFLAGS } from './data.js?v=1';
import { sceneArt } from './art.js?v=1';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const box = '<span class="box"></span>';
const lieu = s => `Lieu ${LIEU[s]}`;

function cond(c) {
  const neg = c[0] === '!', t = neg ? c.slice(1) : c;
  if (t.startsWith('docs>=')) return `${t.slice(6)} espèces cochées ou plus`;
  const [k, v] = t.split(':');
  switch (k) {
    case 'item': return neg ? `sans ${ITEMS[v].n.toLowerCase()}` : `avec ${ITEMS[v].n.toLowerCase()}`;
    case 'flag': return neg ? `${box}${FLAGS[v]} non cochée` : `${box}${FLAGS[v]} cochée`;
    case 'pflag': return neg ? `${PFLAGS[v]} non cochée sur ta fiche` : `${PFLAGS[v]} cochée sur ta fiche`;
    case 'doc': return neg ? `${SPECIES[v]} pas encore photographiée` : `${SPECIES[v]} photographiée`;
    case 'cond': return neg ? `si tu n’es pas ${CONDS[v].n.toLowerCase()}` : `si tu es ${CONDS[v].n.toLowerCase()}`;
    case 'mission': return `mission ${MISSIONS[v].name}`;
    case 'anyitem': return 'si tu portes une pièce de balise';
  }
  return t;
}
const conds = list => list?.length ? `<span class="cond">${list.map(cond).join(' · ')}</span>` : '';

function effects(fx = {}) {
  const out = [];
  if (fx.air) out.push(`Air ${fx.air > 0 ? '+' : ''}${fx.air}.`);
  (fx.gain || []).forEach(i => out.push(`Prends : ${ITEMS[i].n}.`));
  (fx.lose || []).forEach(i => out.push(`Défausse : ${ITEMS[i].n}.`));
  (fx.cond || []).forEach(c => out.push(c[0] === '+' ? `Tu es ${CONDS[c.slice(1)].n.toLowerCase()}.` : `Tu n’es plus ${CONDS[c.slice(1)].n.toLowerCase()}.`));
  (fx.flag || []).forEach(f => out.push(`Coche ${box}${FLAGS[f]}.`));
  (fx.pflag || []).forEach(f => out.push(`Coche sur ta fiche : ${PFLAGS[f]}.`));
  if (fx.doc) out.push(`Coche l’espèce : ${SPECIES[fx.doc]}.`);
  if (fx.deposit) out.push('Défausse tes pièces de balise et coche-les sur l’établi.');
  if (fx.go) out.push(`Va au <b>${lieu(fx.go)}</b>.`);
  if (fx.goAny) out.push(`Lance un dé : ${fx.goAny.map((s, i) => `${i * 2 + 1}–${i * 2 + 2} <b>${lieu(s)}</b>`).join(', ')}.`);
  if (fx.win) out.push('<b>Victoire !</b>');
  if (fx.special === 'cloche') out.push(`Si tous les plongeurs encore en jeu sont au <b>${lieu('S06')}</b> : <b>victoire !</b> Sinon, rien ne se passe.`);
  return out.length ? `<p class="fx">${out.join(' ')}</p>` : '';
}

const target = c => c.go ? `<b>→ ${lieu(c.go)}</b>` : `<b>§ ${PARA[c.to]}</b>`;

function sceneCard(id) {
  const s = SCENES[id];
  const n = s.choices.length + (s.extra || []).length;
  return `<div class="card scene ${n > 10 ? 'tall' : n >= 7 ? 'dense' : ''}"><div class="art">${sceneArt(s, id)}<span class="num">${LIEU[id]}</span></div>
    <div class="body"><div class="depth">${DEPTHS[s.depth].name} · ${DEPTHS[s.depth].m}</div><h2>${esc(s.name)}</h2>
    <p class="txt">${esc(s.t)}</p>
    ${(s.extra || []).map(x => `<p class="extra">${conds(x.if)} ${esc(x.t)}</p>`).join('')}
    <ol class="opts">${s.choices.map(c => `<li>${conds(c.if)}<span class="t">${esc(c.t)}</span>${target(c)}</li>`).join('')}
    <li><span class="t">Attendre ici</span><b>—</b></li></ol></div></div>`;
}

function diverCard(d) {
  return `<div class="card diver"><h2>${d.name} <small>${d.role}</small></h2>
    <table class="attrs">${Object.entries(ATTRS).map(([k, n]) => `<tr><td>${n}</td><td>${'⚀'.repeat(d.a[k])}</td></tr>`).join('')}</table>
    <p class="perk">${esc(d.perk)}</p>
    <h3>Air <small>(départ ${d.air}, ${d.air + SOLO_AIR} en solo)</small></h3>
    <div class="track">${Array.from({ length: d.air + SOLO_AIR + 1 }, (_, i) => `<span class="${i === d.air ? 'start' : ''}">${i}</span>`).join('')}</div>
    <h3>État</h3><p>${Object.values(CONDS).map(c => `${box}<b>${c.n}</b> <small>${c.d}</small>`).join('<br>')}</p>
    <h3>Déjà fait</h3><p class="pflags">${Object.values(PFLAGS).map(f => `${box}${f}`).join(' ')}</p>
    <h3>Sac</h3><div class="bag">${d.items.map(i => ITEMS[i].n).join(', ')}</div></div>`;
}

const ITEM_CARDS = ['fusee', 'fusee', 'bouteille', 'bouteille', 'bouteille', 'bouteille', 'bouteille', 'bouteille', 'trousse', 'corde', 'corde', 'badge', 'badge', 'chalumeau', 'antenne', 'boitier', 'batterie'];

function rules() {
  return `<section class="page rules"><h1>Échos</h1><p class="sub">Exploration sous-marine coopérative · 1 à 4 plongeurs · 45 min</p>
  <p class="intro">${esc(INTRO)}</p>
  <div class="two">
  <div><h3>Matériel</h3><ul><li>${Object.keys(SCENES).length} cartes Lieu, numérotées</li><li>le livret des paragraphes (§)</li><li>4 fiches de plongeur et un trombone ou un pion par fiche pour l’air</li>
  <li>la feuille d’expédition (heures, cases, espèces)</li><li>les petites cartes Objet</li><li>3 dés à six faces</li></ul>
  <h3>Mise en place</h3><p>Choisissez une mission et ses heures selon le nombre de plongeurs. Chaque joueur prend une fiche et y place son pion d’air sur la case de départ. Mélangez les quatre lieux de départ (${STARTS.map(lieu).join(', ')}) et distribuez-en un à chaque plongeur, face cachée. Ne regardez que le vôtre.</p>
  <h3>Un tour</h3><p>À ton tour, regarde la carte de ton lieu et choisis <b>une</b> option. Paie d’abord l’air : <b>1</b>, ou <b>2</b> dans la zone de minuit et les abysses, <b>+1</b> si tu es transi. Une option avec <b>→ Lieu n</b> te déplace : prends cette carte. Une option avec <b>§ n</b> se lit dans le livret. Les options précédées d’une condition ne sont permises que si elle est remplie.</p>
  <p>Avant d’agir, c’est gratuit : utiliser une bouteille (+6 air), une trousse (soigne la blessure), une fusée (réussite automatique au prochain test d’Œil), et, si un coéquipier est sur le même lieu, lui donner 2 air ou un objet.</p></div>
  <div><h3>Tests</h3><p>Lance autant de dés que ton score (−1 si tu es blessé, au moins 1). Chaque 4, 5 ou 6 est une réussite. Suis le § indiqué selon le résultat.</p>
  <h3>Le sonar</h3><p>À la fin de ton tour, tu peux annoncer à voix haute un seul écho, avec ta zone de profondeur : ${PINGS.map(p => `<b>${p.s}</b> ${p.t}`).join(', ')}. <b>Rien d’autre.</b> On ne décrit pas ce qu’on voit.</p>
  <h3>Les heures</h3><p>Quand tout le monde a joué, cochez une heure. Un plongeur à 0 air est remonté d’office et ne joue plus.</p>
  <h3>Fin de partie</h3><p>Victoire dès que la mission est accomplie. Défaite si la dernière heure passe, ou si plus personne ne respire au fond.</p>
  <h3>Missions</h3>${Object.values(MISSIONS).map(m => `<p><b>${m.name}</b> <small>(heures : ${m.rounds.map((r, i) => `${r} à ${i + 1}`).join(', ')})</small> — ${esc(m.brief)}</p>`).join('')}
  <p><small>En solo, le plongeur part avec ${SOLO_AIR} air de plus.</small></p></div></div></section>`;
}

function expedition() {
  const max = Math.max(...Object.values(MISSIONS).flatMap(m => m.rounds));
  return `<section class="page sheet"><h1>Feuille d’expédition</h1>
  <h3>Mission</h3><p>${Object.values(MISSIONS).map(m => `${box}${m.name}`).join(' ')}</p>
  <h3>Heures</h3><div class="track hours">${Array.from({ length: max }, (_, i) => `<span>${i + 1}</span>`).join('')}</div>
  <div class="two"><div><h3>Cases</h3><ul class="flags">${Object.values(FLAGS).map(f => `<li>${box}${f}</li>`).join('')}</ul></div>
  <div><h3>Espèces photographiées</h3><ul class="flags">${Object.values(SPECIES).map(s => `<li>${box}${s}</li>`).join('')}</ul>
  <h3>Échos</h3><table class="pings">${PINGS.map(p => `<tr><td>${p.s}</td><td>${p.t}</td></tr>`).join('')}</table></div></div></section>`;
}

function booklet() {
  const keys = Object.keys(ENTRIES).sort((a, b) => PARA[a] - PARA[b]);
  return `<section class="page booklet"><h1>Livret des paragraphes</h1><div class="cols">${keys.map(k => {
    const e = ENTRIES[k];
    let h = `<div class="para"><b class="n">§ ${PARA[k]}</b> ${esc(e.t)}`;
    if (e.test) h += `<p class="test">Test de <b>${ATTRS[e.test.a]}</b>, ${e.test.n} réussite${e.test.n > 1 ? 's' : ''} : réussi <b>§ ${PARA[e.test.ok]}</b> · raté <b>§ ${PARA[e.test.ko]}</b></p>`;
    h += effects(e.fx);
    if (e.then) h += `<ul class="then">${e.then.map(c => `<li>${conds(c.if)} ${esc(c.t)} ${target(c)}</li>`).join('')}</ul>`;
    return h + '</div>';
  }).join('')}</div></section>`;
}

const ids = Object.keys(SCENES).sort((a, b) => LIEU[a] - LIEU[b]);
// Four cells per page; a tall card (the station) takes two.
const pages = [];
for (let page = [], used = 0, i = 0; i < ids.length; i++) {
  const cells = SCENES[ids[i]].choices.length + (SCENES[ids[i]].extra || []).length > 10 ? 2 : 1;
  if (used + cells > 4) { pages.push(page); page = []; used = 0; }
  page.push(ids[i]); used += cells;
  if (i === ids.length - 1) pages.push(page);
}

document.getElementById('sheets').innerHTML =
  rules() + expedition() +
  pages.map(g => `<section class="page grid">${g.map(sceneCard).join('')}</section>`).join('') +
  `<section class="page grid">${DIVERS.map(diverCard).join('')}</section>` +
  `<section class="page items">${ITEM_CARDS.map(i => `<div class="card item"><b>${ITEMS[i].n}</b><small>${ITEMS[i].d}</small></div>`).join('')}</section>` +
  booklet();
