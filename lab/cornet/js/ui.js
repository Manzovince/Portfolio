// Interface : barre, feuille à cinq panneaux, atelier de création de dés.
import * as VUE from './view.js?v=1';
import { STYLES, PAR_ID as STY, FAMILLES } from './styles.js?v=1';
import { TABLES, PAR_ID as TAB, SENS, uniLibre, degradeLibre, couleurDe, barreDe } from './tables.js?v=1';
import { vignette, SYMBOLES, trace, nomFace } from './faces.js?v=1';
import { MAX, BASE, JEUX, E, sauve, type, valide } from './store.js?v=1';
import { capteurs, demande } from './motion.js?v=1';
import { son, tic } from './audio.js?v=1';


const $ = s => document.querySelector(s);
const el = (tag, attrs = {}, ...enf) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v); } n.append(...enf.flat().filter(x => x != null && x !== false)); return n; };
const ico = d => { const s = document.createElement('span'); s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`; return s.firstChild; };
const I = { plus: 'M12 4v16M4 12h16', crayon: 'M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19z', x: 'M5 5l14 14M19 5L5 19' };
let jeu, panneau = null, sel = null, vue = 'ajout';

// ————— Vignettes : une par image, puis gardées en mémoire
const file = [], cache = new Map();
function image(cle, w, h, fab) {
  const c = el('canvas', { width: w, height: h }), pose = src => { c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0); };
  if (cache.has(cle)) pose(cache.get(cle)); else file.push({ c, cle, fab, pose });
  return c;
}
export function travaille() {
  if (atelier) atelier.anime();
  let n = 0; const t = performance.now();
  while (file.length && performance.now() - t < 9) {
    const j = file.shift(); if (!j.c.isConnected && !j.garde) continue; n++;
    if (!cache.has(j.cle)) { if (cache.size > 260) cache.delete(cache.keys().next().value); cache.set(j.cle, j.fab()); } j.pose(cache.get(j.cle));
  }
  return n > 0 || !!atelier;
}
const imDe = (t, s, c) => image(`d|${t.id}|${t.rev || 0}|${s}|${c}`, 132, 132, () => VUE.vignetteDe(t, s, c, 132));
const imTable = (id, c, w = 180, h = 225) => image(`t|${id}|${JSON.stringify(c)}|${w}`, w, h, () => VUE.vignetteTable(id, c, w, h));

// ————— Barre
export function init(j) {
  jeu = j; son.actif = E.reg.son;
  document.querySelectorAll('#barre [data-p]').forEach(b => b.addEventListener('click', () => { fermeMenu(); panneau === b.dataset.p ? ferme() : ouvre(b.dataset.p); }));
  $('#feuille .fermer').addEventListener('click', ferme); $('#lancer').addEventListener('click', () => jeu.secoue());
  $('#indice').addEventListener('click', () => { if (capteurs.etat !== 'a-demander') $('#indice').hidden = true; });
}
export function couleurs(T, c) {
  const [b, f] = barreDe(T, c); document.documentElement.style.setProperty('--b', b); document.documentElement.style.setProperty('--f', f); document.querySelector('meta[name=theme-color]').content = b; if (dern) total(...dern);
}
let dern = null, enRoule = false;
export function total(r, som) {
  dern = [r, som]; const t = $('#total'), f = getComputedStyle(document.documentElement).getPropertyValue('--f').trim() || '#fff'; t.replaceChildren();
  if (!E.reg.total || !r.length) { t.append(el('small', {}, 'Lancers')); return; }
  const autres = r.filter(x => x.v === null);
  if (som !== null) t.append(String(som));
  const nb = som === null ? 4 : 2, vus = autres.length === nb + 1 && som === null ? nb + 1 : Math.min(nb, autres.length);
  autres.slice(0, vus).forEach(x => t.append(vignette(x.f, vus > 3 || som !== null ? 24 : 32, f)));
  if (autres.length > vus) t.append(el('small', {}, '+' + (autres.length - vus)));
  t.setAttribute('aria-label', 'Résultat ' + [som, ...autres.map(x => nomFace(x.f))].filter(x => x !== null).join(', ') + '. Voir l’historique');
}
export function roule(on) { if (on !== enRoule) { enRoule = on; $('#total').classList.toggle('roule', on); } }
export function indice() {
  const b = $('#indice'), e = capteurs.etat; $('#lancer').hidden = !(e === 'absent' || e === 'refuse');
  b.textContent = e === 'a-demander' ? 'Touche l’écran pour activer la secousse' : e === 'ok' || e === 'inconnu' ? 'Secoue le téléphone' : e === 'refuse' ? 'Accès aux capteurs refusé : lance au doigt' : 'Glisse un dé, ou appuie sur Espace';
  b.hidden = false; clearTimeout(indice.t); if (e !== 'a-demander') indice.t = setTimeout(() => b.hidden = true, 5000);
}
export function secoue() { $('#indice').hidden = true; }

// ————— Feuille
const TITRE = { des: 'Dés', table: 'Table', histo: 'Lancers', jeux: 'Jeux de dés', reglages: 'Réglages' };
export const ouverte = () => !!panneau;
export function ouvre(p) { panneau = p; file.length = 0; $('#feuille').classList.add('on'); $('#feuille').setAttribute('aria-hidden', 'false'); $('#feuille h2').textContent = TITRE[p]; $('#corps').scrollTop = 0; $('#corps').className = p; const h = innerHeight, f = $('#feuille').offsetHeight; document.documentElement.style.setProperty('--ech', Math.max(.25, (h - f - 22) / (h - $('#barre').offsetHeight)).toFixed(3)); document.body.classList.toggle('reduit', innerWidth < 900); marque(); rends(); }
export function ferme() { if (!panneau) return; panneau = null; sel = null; document.body.classList.remove('reduit'); $('#feuille').classList.remove('on'); $('#feuille').setAttribute('aria-hidden', 'true'); marque(); }
const marque = () => document.querySelectorAll('#barre [data-p]').forEach(b => b.classList.toggle('on', b.dataset.p === panneau));
export function maj(seul) { if (sel && !jeu.des.includes(sel)) sel = null; if (panneau && (!seul || seul === panneau)) rends(); }
function rends() { const c = $('#corps'), y = c.scrollTop; c.replaceChildren(...PAN[panneau]().filter(Boolean)); c.scrollTop = y; }
const seg = (opts, val, f) => el('div', { class: 'seg' }, opts.map(([v, n]) => el('button', { class: v === val ? 'on' : '', 'aria-pressed': String(v === val), onclick: () => f(v) }, n)));
const pastilles = (cs, i, f) => el('div', { class: 'sws' }, cs.map((c, k) => el('button', { class: 'sw' + (k === i ? ' on' : ''), title: c.nom, 'aria-label': c.nom, style: `background:linear-gradient(135deg,${c.a} 50%,${c.c || c.i || c.b} 50%)`, onclick: () => f(k) })));
const carte = (im, nom, sous, on, f) => el('button', { class: 'carte' + (on ? ' on' : ''), onclick: f }, el('span', { class: 'im' }, im), nom, sous && el('small', {}, sous));

const PAN = {
  des() {
    const des = jeu.des, cibles = sel ? [sel] : des, sty = sel ? [sel.s, sel.c] : E.sty;
    const out = [el('div', { class: 'rang' }, el('button', { class: 'puce' + (sel ? '' : ' on'), onclick: () => { sel = null; rends(); } }, 'Tous'), des.map(d => el('button', { class: 'puce' + (sel === d ? ' on' : ''), 'aria-label': type(d.t).nom, onclick: () => { sel = d; rends(); } }, imDe(type(d.t), d.s, d.c))), des.length > 1 && !sel && el('button', { class: 'puce txt', onclick: () => { const av = des.map(d => ({ ...d })); jeu.vide(); toast('Table vidée', 'Annuler', () => av.forEach(d => jeu.ajoute(d.t, d.s, d.c))); } }, 'Tout retirer'))];
    if (sel) out.push(el('div', { class: 'actions compact' }, el('button', { class: 'btn', onclick: () => { const d = jeu.ajoute(sel.t, sel.s, sel.c); if (!d) plein(); } }, 'Dupliquer'), el('button', { class: 'btn rouge', onclick: () => jeu.retire(sel) }, 'Retirer')));
    out.push(seg([['ajout', 'Ajouter un dé'], ['style', sel ? 'Style de ce dé' : 'Style des dés']], vue, v => { vue = v; rends(); }));
    if (vue === 'ajout') {
      const g = el('div', { class: 'grille' }, carte(ico(I.plus), 'Créer un dé', '2 à 30 faces', false, () => ouvreAtelier()));
      for (const t of [...E.types, ...BASE]) {
        const c = carte(imDe(t, ...E.sty), t.nom, t.n + ' faces', false, () => { if (!jeu.ajoute(t.id)) plein(); else tic(1.2); });
        if (!BASE.includes(t)) c.append(el('span', { class: 'crayon', role: 'button', 'aria-label': 'Modifier ' + t.nom, onclick: e => { e.stopPropagation(); ouvreAtelier(t); } }, ico(I.crayon)));
        g.append(c);
      }
      out.push(g);
    } else {
      const S = STY[sty[0]], met = (s, c) => { jeu.style(cibles, s, c); if (sel) { sel.s = s; sel.c = c; } rends(); }, ref = sel ? type(sel.t) : BASE[0];
      out.push(el('div', { class: 'collant' }, el('p', {}, `${S.nom} · ${S.coul[sty[1]]?.nom || ''}`), pastilles(S.coul, sty[1], k => met(sty[0], k))));
      FAMILLES.forEach((f, i) => out.push(el('h3', {}, f), el('div', { class: 'grille' }, STYLES.filter(s => s.fam === i).map(s => carte(imDe(ref, s.id, s.id === sty[0] ? sty[1] : 0), s.nom, null, s.id === sty[0], () => met(s.id, s.id === sty[0] ? sty[1] : 0))))));
    }
    return out;
  },
  table() {
    const [id, c] = E.table, T = TAB[id], met = (i, k) => { jeu.change(i, k); rends(); }, LIBRES = ['uni', 'degrade'];
    const cartes = ts => el('div', { class: 'grille t' }, ts.map(t => carte(imTable(t.id, t.id === id ? c : E.perso[t.id] || 0), t.nom, null, t.id === id, () => met(t.id, t.id === id ? c : E.perso[t.id] || 0))));
    return [el('div', { class: 'collant' }, el('p', {}, `${T.nom} · ${couleurDe(T, c).nom}`), pastilles(T.coul, c, k => met(id, k))),
      LIBRES.includes(id) && libre(id, couleurDe(T, c)),
      el('h3', {}, 'À tes couleurs'), cartes(LIBRES.map(i => TAB[i])),
      ...FAMILLES.flatMap((f, i) => [el('h3', {}, f), cartes(TABLES.filter(t => t.fam === i && !LIBRES.includes(t.id)))])];
  },
  jeux() {
    const nom = el('input', { type: 'text', placeholder: 'Nom de ce jeu', maxlength: 24, 'aria-label': 'Nom du jeu' });
    const enr = () => { if (!jeu.des.length) return toast('Pose d’abord des dés sur la table'); E.jeux.unshift({ nom: nom.value.trim() || jeu.des.length + (jeu.des.length > 1 ? ' dés' : ' dé'), des: jeu.des.map(({ t, s, c }) => ({ t, s, c })), table: [...E.table] }); sauve(); nom.blur(); rends(); toast('Jeu enregistré'); };
    const ligne = (j, perso) => el('div', { class: 'ligne' },
      el('button', { class: 'l', style: 'display:flex;align-items:center;gap:12px;text-align:left', onclick: () => { jeu.charge(j); ferme(); } }, el('span', { class: 'tb' }, imTable(j.table[0], j.table[1], 96, 96)), el('span', { class: 'l' }, el('b', {}, j.nom), el('small', {}, compte(j)))),
      el('span', { class: 'mini' }, j.des.filter(valide).slice(0, 4).map(d => imDe(type(d.t), d.s, d.c))),
      perso && el('button', { class: 'fermer', 'aria-label': 'Supprimer ' + j.nom, onclick: () => { const i = E.jeux.indexOf(j); E.jeux.splice(i, 1); sauve(); rends(); toast('Jeu supprimé', 'Annuler', () => { E.jeux.splice(i, 0, j); sauve(); maj('jeux'); }); } }, ico(I.x)));
    return [el('h3', {}, 'Enregistrer la table actuelle'), el('div', { class: 'champ' }, nom, el('button', { class: 'btn fort', onclick: enr }, 'Enregistrer')),
      E.jeux.length && el('h3', {}, 'Mes jeux'), ...E.jeux.map(j => ligne(j, true)), el('h3', {}, 'Pour commencer'), ...JEUX.map(j => ligne(j))];
  },
  histo() {
    if (!E.histo.length) return [el('p', { class: 'vide' }, 'Aucun lancer pour l’instant. Secoue le téléphone et les résultats s’ajouteront ici.')];
    const h = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    return [...E.histo.map(x => el('div', { class: 'ligne' }, el('small', {}, h(x.t)), el('span', { class: 'l faces' }, x.f.map(f => el('span', { class: f.g ? 'garde' : '', title: nomFace(f) + (f.g ? ' (gardé)' : '') }, vignette(f, 24, '#17181b')))), x.s !== null && x.s !== undefined && el('span', { class: 'som' }, String(x.s)))),
      el('div', { class: 'actions' }, el('button', { class: 'btn', onclick: () => { const v = E.histo; E.histo = []; sauve(); rends(); toast('Historique effacé', 'Annuler', () => { E.histo = v; sauve(); maj('histo'); }); } }, 'Effacer l’historique'))];
  },
  reglages() {
    const inter = (nom, aide, k, f) => { const b = el('button', { class: 'ligne', role: 'switch', 'aria-checked': String(E.reg[k]) }, el('span', { class: 'l' }, el('b', {}, nom), aide && el('small', {}, aide)), el('i', { class: 'inter', 'aria-checked': String(E.reg[k]) })); b.addEventListener('click', () => { E.reg[k] = !E.reg[k]; sauve(); f?.(); rends(); }); return b; };
    const etat = { ok: 'Actifs', inconnu: 'En attente du premier mouvement', 'a-demander': 'Touche ici pour autoriser', refuse: 'Refusés. Ferme et rouvre la page pour réessayer', absent: 'Pas de capteur sur cet appareil : bouton Lancer ou touche Espace' }[capteurs.etat];
    return [inter('Son', null, 'son', () => { son.actif = E.reg.son; }), inter('Afficher le total', 'Masqué, il reste dans l’historique', 'total', () => dern && total(...dern)),
      el('h3', {}, 'Taille des dés'), seg([[.78, 'Petits'], [1, 'Réels'], [1.25, 'Gros']], E.reg.taille, v => { E.reg.taille = v; jeu.taille(); rends(); }),
      el('h3', {}, 'Force de la secousse'), seg([[.6, 'Douce'], [1, 'Normale'], [1.6, 'Forte']], E.reg.force, v => { E.reg.force = v; sauve(); rends(); }),
      el('button', { class: 'ligne', onclick: async () => { await demande(); indice(); rends(); } }, el('span', { class: 'l' }, el('b', {}, 'Capteurs de mouvement'), el('small', {}, etat))),
      el('h3', {}, 'Gestes'), el('p', {}, 'Touche un dé pour le garder : il ne bouge plus au lancer suivant. Fais-le glisser pour le lancer seul. Balaie la table pour tout lancer. Appui long pour les autres actions.')];
  },
};
// Couleurs libres : on applique en direct sans reconstruire le panneau, sinon le sélecteur du téléphone se fermerait
function libre(id, c) {
  let cs = id === 'uni' ? [c.a] : c.cs ? [...c.cs] : [c.a, c.b, c.c], sens = c.sens || 0;
  const pose = refait => { const k = id === 'uni' ? uniLibre(cs[0]) : degradeLibre([...cs], sens); E.perso[id] = k; jeu.change(id, k); if (refait) return rends(); const p = $('#corps .collant'); p.querySelector('p').textContent = `${TAB[id].nom} · ${k.nom}`; p.querySelectorAll('.on').forEach(x => x.classList.remove('on')); $('#corps .carte.on .im')?.replaceChildren(imTable(id, k)); };
  const puits = i => { const n = el('input', { type: 'color', value: cs[i], 'aria-label': id === 'uni' ? 'Couleur de la table' : `Couleur ${i + 1} du dégradé` }); n.addEventListener('input', () => { cs[i] = n.value; pose(); }); return n; };
  if (id === 'uni') return el('label', { class: 'puits' }, puits(0), 'Choisir une autre couleur');
  return el('div', {}, el('div', { class: 'puits' }, cs.map((_, i) => puits(i)),
    el('button', { class: 'btn', onclick: () => { cs = cs.length === 3 ? [cs[0], cs[2]] : [cs[0], couleurDe(TAB[id], degradeLibre(cs)).b, cs[1]]; pose(true); } }, cs.length === 3 ? '2 couleurs' : '3 couleurs'),
    el('button', { class: 'btn', onclick: () => { cs.reverse(); pose(true); } }, 'Inverser')),
    seg(SENS.map((n, i) => [i, n]), c.libre ? sens : -1, v => { sens = v; pose(true); }));
}
const compte = j => { const m = new Map(); for (const d of j.des.filter(valide)) m.set(d.t, (m.get(d.t) || 0) + 1); return [...m].map(([t, n]) => (n > 1 ? n + ' × ' : '') + type(t).nom).join(', '); };
const plein = () => toast(`La table est pleine (${MAX} dés)`);

// ————— Menu d'un dé
export function menu(d, x, y) {
  const m = $('#menu'), f = (n, g, cl) => el('button', { class: cl || '', onclick: () => { fermeMenu(); g(); } }, n);
  m.replaceChildren(f('Relancer ce dé', () => jeu.relance(d)), f(d.garde ? 'Libérer' : 'Garder', () => jeu.garde(d)), f('Changer de style', () => { vue = 'style'; ouvre('des'); sel = d; rends(); }), f('Dupliquer', () => jeu.ajoute(d.t, d.s, d.c) || plein()), f('Retirer', () => jeu.retire(d), 'rouge'));
  m.hidden = false; const h = m.offsetHeight; m.style.left = Math.max(10, Math.min(innerWidth - 220, x - 105)) + 'px'; m.style.top = (y - h - 50 > 10 ? y - h - 50 : Math.min(innerHeight - h - 70, y + 50)) + 'px';
}
export const fermeMenu = () => { $('#menu').hidden = true; };
export function toast(txt, act, f) { const t = $('#toast'); t.replaceChildren(txt, act ? el('button', { onclick: () => { t.classList.remove('on'); f(); } }, act) : ''); t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), act ? 5000 : 2200); }

// ————— Atelier : créer un dé
let atelier = null;
const REMPLIR = { num: ['Nombres', i => ({ k: 'num', v: i + 1 })], pts: ['Points', i => ({ k: 'pts', v: i + 1 })], rom: ['Romains', i => ({ k: 'rom', v: i + 1 })], sym: ['Symboles', i => ({ k: 'sym', v: Object.keys(SYMBOLES)[i % Object.keys(SYMBOLES).length] })], vide: ['Vides', () => ({ k: 'vide' })] };
function ouvreAtelier(orig) {
  const A = $('#atelier'), t = orig ? JSON.parse(JSON.stringify(orig)) : { id: 'u' + Date.now().toString(36), nom: '', n: 6, faces: Array.from({ length: 6 }, (_, i) => REMPLIR.num[1](i)) };
  let sty = [...E.sty], cur = 0, mesh = null, cible = null, q = null, rebat = true, tRebat = 0, manuel = 0, onglet = 'face';
  const reserve = t.faces.slice(); // garde les faces effacées si on remonte le nombre de côtés
  const ap = el('canvas', { id: 'apercu', width: 380, height: 380, 'aria-label': 'Aperçu du dé' }), Q = VUE.THREE.Quaternion;
  const vise = () => { const g = VUE.geoDe(t.n, sty[0]), s = Math.max(0, g.slots.findIndex(x => x.value === cur)); cible = VUE.pose(g, s, -.3, .3); };
  const refait = () => { if (mesh) { mesh.userData.M.dispose(); mesh.userData.e.n--; } mesh = VUE.creeMesh(t, sty[0], sty[1]); vise(); q = q || cible.clone(); };
  atelier = { anime() { if (rebat && performance.now() - tRebat > 70) { rebat = false; refait(); } if (!mesh) return; if (performance.now() - manuel > 1200) q.slerp(cible, .16); const c = VUE.portrait(mesh, 380, q), x = ap.getContext('2d'); x.clearRect(0, 0, 380, 380); x.drawImage(c, 0, 0); } };
  const change = () => { rebat = true; tRebat = performance.now(); };
  ap.style.touchAction = 'none'; let pr = null; // on peut faire tourner l'aperçu au doigt
  ap.addEventListener('pointerdown', e => { pr = [e.clientX, e.clientY]; ap.setPointerCapture(e.pointerId); }); ap.addEventListener('pointerup', () => pr = null); ap.addEventListener('pointercancel', () => pr = null);
  ap.addEventListener('pointermove', e => { if (!pr || !q) return; const a = new VUE.THREE.Euler((e.clientY - pr[1]) * .012, (e.clientX - pr[0]) * .012, 0); q.premultiply(new Q().setFromEuler(a)); pr = [e.clientX, e.clientY]; manuel = performance.now(); });

  const nom = el('input', { type: 'text', placeholder: 'Nom du dé', maxlength: 20, value: t.nom, 'aria-label': 'Nom du dé' });
  const sortie = el('output', {}, String(t.n)), curseur = el('input', { type: 'range', min: 2, max: 30, value: t.n, 'aria-label': 'Nombre de faces' });
  const cotes = n => { n = Math.max(2, Math.min(30, n)); while (t.faces.length < n) { const i = t.faces.length, k = t.faces[0]?.k; t.faces.push(reserve[i] || (REMPLIR[k] && k !== 'vide' ? REMPLIR[k][1](i) : { k: 'num', v: i + 1 })); } t.faces.forEach((f, i) => reserve[i] = f); t.faces.length = n; t.n = n; cur = Math.min(cur, n - 1); sortie.value = n; curseur.value = n; q = null; change(); grilleF(); editeur(); };
  curseur.addEventListener('input', () => cotes(+curseur.value));
  const gf = el('div', { class: 'gf' }), ed = el('div'), zone = el('div');
  const grilleF = () => gf.replaceChildren(...t.faces.map((f, i) => el('button', { class: i === cur ? 'on' : '', 'aria-label': `Face ${i + 1} : ${nomFace(f)}`, onclick: () => { cur = i; vise(); manuel = 0; grilleF(); editeur(); } }, vignette(f, 38, '#17181b', STY[sty[0]].look))));
  const met = f => { t.faces[cur] = f; reserve[cur] = f; change(); grilleF(); };
  let mode = null;
  function editeur() {
    const f = t.faces[cur]; mode = f.k === 'rom' ? 'num' : f.k; ed.replaceChildren(el('h3', {}, `Face ${cur + 1}`), seg([['pts', 'Points'], ['num', 'Nombre'], ['sym', 'Symbole'], ['txt', 'Texte'], ['des', 'Dessin'], ['vide', 'Vide']], mode, m => { const v = +t.faces[cur].v || cur + 1; met(m === 'pts' ? { k: 'pts', v: Math.min(30, Math.max(1, v)) } : m === 'num' ? { k: 'num', v } : m === 'sym' ? { k: 'sym', v: 'etoile' } : m === 'txt' ? { k: 'txt', v: '' } : m === 'des' ? { k: 'des', v: [] } : { k: 'vide' }); editeur(); }), corps());
    ed.querySelector('.seg').style.fontSize = '13px';
  }
  function corps() {
    const f = t.faces[cur], g = el('div', { class: 'gf pt' });
    if (f.k === 'pts') { for (let i = 1; i <= 30; i++) g.append(el('button', { class: f.v === i ? 'on' : '', 'aria-label': i + ' points', onclick: () => { met({ k: 'pts', v: i }); editeur(); } }, vignette({ k: 'pts', v: i }, 32, '#17181b'))); return g; }
    if (f.k === 'num' || f.k === 'rom') {
      const i = el('input', { type: 'text', inputmode: 'numeric', maxlength: 4, value: f.v, 'aria-label': 'Nombre' }); i.addEventListener('input', () => { const v = parseInt(i.value.replace(/[^\d-]/g, ''), 10); if (!isNaN(v)) met({ k: t.faces[cur].k === 'rom' && v > 0 && v < 40 ? 'rom' : 'num', v }); });
      return el('div', { class: 'champ' }, i, el('button', { class: 'btn', onclick: () => { const v = t.faces[cur]; met({ k: v.k === 'rom' ? 'num' : 'rom', v: Math.max(1, Math.min(39, +v.v || 1)) }); editeur(); } }, f.k === 'rom' ? 'En chiffres' : 'En romain'));
    }
    if (f.k === 'sym') { for (const [k, d] of Object.entries(SYMBOLES)) g.append(el('button', { class: f.v === k ? 'on' : '', title: d[0], 'aria-label': d[0], onclick: () => { met({ k: 'sym', v: k }); editeur(); } }, vignette({ k: 'sym', v: k }, 34, '#17181b'))); return g; }
    if (f.k === 'txt') { const i = el('input', { type: 'text', maxlength: 24, value: f.v, placeholder: 'Un mot, une lettre ou un émoji', 'aria-label': 'Texte de la face' }); i.addEventListener('input', () => met({ k: 'txt', v: i.value })); return i; }
    if (f.k === 'des') return dessin(f);
    return el('p', { class: 'vide' }, 'Cette face reste nue.');
  }
  function dessin(f) {
    let traits = f.v.slice(), w = .13, enc = null; const cv = el('canvas', { id: 'toile', width: 560, height: 560 }), x = cv.getContext('2d');
    const peint = () => { x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, 560, 560); x.translate(280, 280); trace(x, { k: 'des', v: enc ? [...traits, enc] : traits }, 280, {}, '#17181b'); };
    const pt = e => { const r = cv.getBoundingClientRect(); return [+(((e.clientX - r.left) / r.width * 2 - 1)).toFixed(3), +(((e.clientY - r.top) / r.height * 2 - 1)).toFixed(3)]; };
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); enc = { w, p: pt(e) }; peint(); });
    cv.addEventListener('pointermove', e => { if (!enc) return; const p = pt(e), n = enc.p.length; if (Math.hypot(p[0] - enc.p[n - 2], p[1] - enc.p[n - 1]) > .025) { enc.p.push(...p); peint(); } });
    const fin = () => { if (!enc) return; traits.push(enc); enc = null; met({ k: 'des', v: traits.slice() }); peint(); }; cv.addEventListener('pointerup', fin); cv.addEventListener('pointercancel', fin);
    const ep = el('div', { class: 'seg' }); const eps = () => ep.replaceChildren(...[[.07, 'Fin'], [.13, 'Moyen'], [.24, 'Épais']].map(([v, n]) => el('button', { class: v === w ? 'on' : '', onclick: () => { w = v; eps(); } }, n))); eps(); peint();
    return el('div', {}, cv, ep, el('div', { class: 'actions compact' }, el('button', { class: 'btn', onclick: () => { traits.pop(); met({ k: 'des', v: traits.slice() }); peint(); } }, 'Annuler le trait'), el('button', { class: 'btn', onclick: () => { traits = []; met({ k: 'des', v: [] }); peint(); } }, 'Effacer')));
  }
  const zoneF = () => {
    if (onglet === 'face') zone.replaceChildren(el('h3', {}, 'Tout remplir'), el('div', { class: 'actions compact', style: 'margin-top:0' }, Object.values(REMPLIR).map(([n, f]) => el('button', { class: 'btn', onclick: () => { t.faces = t.faces.map((_, i) => f(i)); t.faces.forEach((x, i) => reserve[i] = x); change(); grilleF(); editeur(); } }, n))), el('h3', {}, 'Faces'), gf, ed);
    else {
      const S = STY[sty[0]], m = (s, c) => { sty = [s, c]; change(); grilleF(); zoneF(); };
      zone.replaceChildren(el('p', {}, `${S.nom} · ${S.coul[sty[1]].nom}`), pastilles(S.coul, sty[1], k => m(sty[0], k)), ...FAMILLES.flatMap((f, i) => [el('h3', {}, f), el('div', { class: 'grille' }, STYLES.filter(s => s.fam === i).map(s => carte(imDe(BASE[0], s.id, s.id === sty[0] ? sty[1] : 0), s.nom, null, s.id === sty[0], () => m(s.id, s.id === sty[0] ? sty[1] : 0))))]));
    }
  };
  const segs = el('div'); const segF = () => segs.replaceChildren(seg([['face', 'Faces'], ['style', 'Style']], onglet, v => { onglet = v; segF(); zoneF(); }));
  const quitte = () => { document.activeElement?.blur(); if (mesh) { mesh.userData.M.dispose(); mesh.userData.e.n--; } atelier = null; A.hidden = true; A.replaceChildren(); maj(); };
  const garde = pose => { t.nom = nom.value.trim() || `Dé à ${t.n} faces`; t.rev = (t.rev || 0) + 1; const i = E.types.findIndex(x => x.id === t.id); if (i >= 0) { E.types[i] = t; jeu.rafraichit(t.id); } else E.types.unshift(t); E.sty = sty; sauve(); quitte(); if (pose && !jeu.ajoute(t.id, ...sty)) plein(); };
  A.replaceChildren(el('header', {}, el('h2', {}, orig ? 'Modifier le dé' : 'Créer un dé'), el('button', { class: 'fermer', 'aria-label': 'Fermer sans enregistrer', onclick: quitte }, ico(I.x))),
    ap, el('div', { class: 'defile' }, el('div', { class: 'champ' }, nom), el('h3', {}, 'Nombre de faces'), el('div', { class: 'cotes' }, el('button', { 'aria-label': 'Une face de moins', onclick: () => cotes(t.n - 1) }, '−'), curseur, el('button', { 'aria-label': 'Une face de plus', onclick: () => cotes(t.n + 1) }, '+'), sortie), segs, zone),
    el('footer', {}, orig && el('button', { class: 'btn rouge', onclick: () => { const i = E.types.findIndex(x => x.id === t.id), o = E.types[i], sur = jeu.des.filter(d => d.t === t.id).map(d => [d.t, d.s, d.c]); jeu.des.filter(d => d.t === t.id).forEach(d => jeu.retire(d)); E.types.splice(i, 1); sauve(); quitte(); toast('Dé supprimé', 'Annuler', () => { E.types.splice(i, 0, o); sauve(); sur.forEach(x => jeu.ajoute(...x)); maj(); }); } }, 'Supprimer'), el('button', { class: 'btn', onclick: () => garde(false) }, 'Enregistrer'), !orig && el('button', { class: 'btn fort', onclick: () => garde(true) }, 'Poser sur la table')));
  A.hidden = false; grilleF(); editeur(); segF(); zoneF(); change();
}
